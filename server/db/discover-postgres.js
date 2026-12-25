import { createHash } from 'node:crypto';
import { ROLE_SUBJECT_PATTERN, isAiTesterRole } from '../admin-roles.js';
import { buildDiscoverViews, DISCOVER_SHELF_LIMIT, discoverGroupLists, discoverViewFields, encodeDiscoverSearch } from '../discover-card.js';
import { readStoredDocument } from '../workspace-service.js';
import { projectPublicStats } from '../public-projection.js';
import { treeSummaryStatsSql } from './community-postgres.js';
import { rankingOwnerSql } from './ranking-policy-sql.js';
import { DISCOVER_MIN_MOMENTS, discoverShareCandidateSql, hiddenTreeKeysSql, pendingDeletionOwnerSql, suspendedOwnerSql } from './social-visibility-sql.js';
import { primeShareModeOrder, shareModeOrderSql } from './share-mode-sql.js';

function likePattern(query) {
  return '%' + encodeDiscoverSearch(query).replace(/[\\%_]/g, '\\$&') + '%';
}

function textFilters(bind, alias, query, emotion) {
  const clauses = [];
  if (query) clauses.push(query.includes('\0') ? 'FALSE' : `${alias}.search_text LIKE ${bind(likePattern(query))}`);
  if (emotion) clauses.push(arrayFilter(bind, alias+'.emotions', emotion));
  return clauses;
}

function arrayFilter(bind, column, value) {
  // 저장 문서의 배열은 PostgreSQL에서 표현할 수 있는 값만 담는다.
  if (value.includes('\0') || !value.isWellFormed()) return 'FALSE';
  return `${column} @> ARRAY[${bind(value)}]::text[]`;
}

// 페이지는 정렬 인덱스가 찾은 후보만 확인한다. 넓은 집계는 같은 조건을 집합으로 준비한다.
function filters(input, { artist = true, text = true, bulk = false, includeWeek = true } = {}) {
  const values = [input.productId, input.viewerSubjectId ?? null];
  if (includeWeek) values.push(input.weekSince);
  const bind = value => '$' + values.push(value);
  const { ownerHandle, query, emotion, artistKey, sort, hasRealCustomers, followOnly, countryCode } = input;
  const role = `(SELECT role FROM lovetree_product_roles WHERE product_id=$1 AND subject_id=p.subject_id)`;
  const rankOwners = sort === 'popular' && hasRealCustomers;
  const where = `p.product_id=$1 AND p.subject_id COLLATE "C" ~ '${ROLE_SUBJECT_PATTERN.source}'
    ${ownerHandle ? `AND p.subject_id=(SELECT subject_id FROM lovetree_account_handles
      WHERE product_id=$1 AND lower(handle)=${bind(ownerHandle)})` : ''}
    ${followOnly ? `AND (p.subject_id IN (SELECT followee_subject_id FROM lovetree_community_follows
      WHERE product_id=$1 AND follower_subject_id=$2::text)) IS TRUE` : ''}
    ${text ? textFilters(bind,'p',query,emotion).map(clause => 'AND '+clause).join(' ') : ''}
    ${artist && artistKey ? 'AND '+arrayFilter(bind,'p.artist_keys',artistKey) : ''}
    ${input.view ? `AND (p.card_json::jsonb->>'momentCount')::int >= ${DISCOVER_MIN_MOMENTS}` : ''}
    ${bulk ? `AND ((p.subject_id,p.workspace_revision) IN (
      SELECT subject_id,revision FROM lovetree_workspaces WHERE product_id=$1)) IS TRUE
    AND ((p.subject_id,p.tree_id,p.discover_at) IN (
      SELECT subject_id,tree_id,updated_at FROM lovetree_tree_discover WHERE product_id=$1 AND discover)) IS TRUE
    AND ((p.subject_id,p.tree_id,p.visibility_at) IN (
      SELECT subject_id,tree_id,updated_at FROM lovetree_tree_visibility WHERE product_id=$1 AND visibility='public')) IS TRUE
    AND p.subject_id NOT IN (SELECT subject_id FROM lovetree_product_roles WHERE product_id=$1
      AND NOT (${rankingOwnerSql(rankOwners,'role')}))
    AND p.share_id=(SELECT s.share_id FROM lovetree_shares s
      WHERE s.product_id=$1 AND s.subject_id=p.subject_id AND s.tree_id=p.tree_id
        AND ${discoverShareCandidateSql}${countryCode ? ` AND s.owner_country_code=${bind(countryCode)}` : ''}
      ORDER BY ${shareModeOrderSql()}s.created_at DESC, s.share_id DESC LIMIT 1)`
      : `AND p.workspace_revision=(SELECT revision FROM lovetree_workspaces WHERE product_id=$1 AND subject_id=p.subject_id)
    AND p.discover_at=(SELECT updated_at FROM lovetree_tree_discover
      WHERE product_id=$1 AND subject_id=p.subject_id AND tree_id=p.tree_id AND discover)
    AND p.visibility_at=(SELECT updated_at FROM lovetree_tree_visibility
      WHERE product_id=$1 AND subject_id=p.subject_id AND tree_id=p.tree_id AND visibility='public')
    AND ${rankingOwnerSql(rankOwners,role)}
    AND p.share_id=(SELECT share_id FROM lovetree_shares s
      WHERE s.product_id=$1 AND s.subject_id=p.subject_id AND s.tree_id=p.tree_id AND ${discoverShareCandidateSql}${countryCode ? ` AND s.owner_country_code=${bind(countryCode)}` : ''}
      ORDER BY ${shareModeOrderSql()}created_at DESC, share_id DESC LIMIT 1)`}
    AND (p.subject_id,p.tree_id) NOT IN (${hiddenTreeKeysSql('$1')})
    AND NOT ${suspendedOwnerSql('p.product_id', 'p.subject_id')} AND NOT ${pendingDeletionOwnerSql('p.product_id', 'p.subject_id')}
    AND p.subject_id NOT IN (
      SELECT blocked_subject_id FROM lovetree_community_blocks WHERE product_id=$1 AND blocker_subject_id=$2::text
      UNION ALL
      SELECT blocker_subject_id FROM lovetree_community_blocks WHERE product_id=$1 AND blocked_subject_id=$2::text)`;
  return { values, bind, where };
}

const orderKeys = alias => `${alias}.activity_at, ${alias}.created_at, ${alias}.share_id`;
const byActivity = alias => `${alias}.activity_at DESC, ${alias}.created_at DESC, ${alias}.share_id DESC`;
const weekMatch = `(r.product_id,r.share_id)=(p.product_id,p.share_id) AND r.week_start=$3`;
const anchorValue = col => `(SELECT ${col} FROM anchor)`;

function pageQuery(input) {
  const { values, bind, where } = filters(input);
  const { hasRealCustomers, cursor, sort, limit } = input;
  const voteColumn = hasRealCustomers ? 'votes_without_ai' : 'votes';
  const size = bind(limit + 1);
  const popular = sort === 'popular';
  const readVotes = `LEFT JOIN lovetree_discover_week_rank r ON ${weekMatch}`;
  const ctes = ['ready AS (SELECT EXISTS (SELECT 1 FROM lovetree_discover_ready WHERE product_id=$1) AS enabled)'];
  const enabled = '(SELECT enabled FROM ready)';
  if (cursor) {
    const rank = popular ? `, COALESCE(r.${voteColumn},0) AS votes` : '';
    ctes.push(`anchor AS (
      SELECT ${orderKeys('p')}${rank} FROM lovetree_discover_projection p
      ${popular ? readVotes : ''} WHERE ${enabled} AND p.share_id=${bind(cursor)} AND ${where}
    )`);
  }
  const afterTime = (zeroRank = false) => ['activity_at', 'created_at', 'share_id'].map((column) => {
    const value = zeroRank ? `(SELECT ${column} FROM anchor WHERE votes=0)` : anchorValue(column);
    return `COALESCE(${value}, ${column === 'share_id' ? "''" : "'infinity'::timestamptz"})`;
  }).join(', ');
  const less = (alias, zeroRank = false) => cursor ? `AND (${orderKeys(alias)}) < (${afterTime(zeroRank)})` : '';
  const cols = `p.share_id, p.product_id, p.subject_id, p.tree_id, p.activity_at, p.created_at, p.card_json`;
  // 한 주인의 후보는 주인 색인에서 읽고, 전체 인기순은 표가 있는 쪽과 0표인 쪽을 이어 읽는다.
  if (Array.isArray(input.shareIds)) {
    // #2824 A: 이미 골라 둔 공유만 카드로 읽는다(사람 목록·좁힌 목록). 공개 조건은 같은 where를 다시 지난다.
    const pickedVotes = popular
      ? `, COALESCE((SELECT r.${voteColumn} FROM lovetree_discover_week_rank r WHERE ${weekMatch}),0) AS order_votes`
      : '';
    ctes.push(`page AS (
      SELECT ${cols}${pickedVotes}
      FROM lovetree_discover_projection p
      WHERE ${enabled} AND ${where} AND p.share_id=ANY(${bind(input.shareIds)}::text[])
      ORDER BY ${byActivity('p')} LIMIT ${size}
    )`);
  } else if (popular && input.ownerHandle) {
    const votes = `COALESCE(r.${voteColumn},0)`;
    const after = cursor ? `AND (${votes}, ${orderKeys('p')}) <
      (COALESCE(${anchorValue('votes')}, 2147483647), ${afterTime()})` : '';
    ctes.push(`page AS (
      SELECT ${cols}, ${votes} AS order_votes
      FROM lovetree_discover_projection p ${readVotes}
      WHERE ${enabled} AND ${where} ${after}
      ORDER BY order_votes DESC, ${byActivity('p')} LIMIT ${size}
    )`);
  } else if (popular) {
    const lessRank = cursor ? `AND (r.${voteColumn}, ${orderKeys('r')}) <
        (COALESCE(${anchorValue('votes')}, 2147483647), ${afterTime()})` : '';
    // 부분 일치 검색은 검색 색인이 먼저 좁힐 수 있다. 나머지는 인기순 색인에서 읽는다.
    const sources = input.query
      ? `JOIN lovetree_discover_projection p USING (product_id,share_id)`
      : `JOIN LATERAL (SELECT * FROM lovetree_discover_projection p
           WHERE p.share_id=r.share_id AND ${where} OFFSET 0) p ON TRUE`;
    ctes.push(`ranked AS (
      SELECT ${cols}, r.${voteColumn} AS order_votes
      FROM lovetree_discover_week_rank r ${sources}
      WHERE ${enabled} AND r.product_id=$1 AND r.week_start=$3 AND r.${voteColumn}>0
        ${input.query ? 'AND '+where : ''} ${lessRank}
      ORDER BY r.${voteColumn} DESC, ${byActivity('r')} LIMIT ${size}
    )`);
    const rankedVotes = `(SELECT r.${voteColumn} FROM lovetree_discover_week_rank r WHERE ${weekMatch})`;
    ctes.push(`unranked AS (
      SELECT ${cols}, 0 AS order_votes FROM lovetree_discover_projection p
      WHERE ${enabled} AND ${where} ${less('p', true)} AND COALESCE(${rankedVotes},0)=0
      ORDER BY ${byActivity('p')} LIMIT (${size} - (SELECT count(*) FROM ranked))
    )`);
    ctes.push('page AS (SELECT * FROM ranked UNION ALL SELECT * FROM unranked)');
  } else {
    ctes.push(`page AS (
      SELECT ${cols}
      FROM lovetree_discover_projection p
      WHERE ${enabled} AND ${where} ${less('p')}
      ORDER BY ${byActivity('p')} LIMIT ${size}
    )`);
  }
  const latestVotes = `COALESCE((SELECT r.${voteColumn} FROM lovetree_discover_week_rank r
    WHERE (r.product_id,r.share_id)=(s.product_id,s.share_id) AND r.week_start=$3),0)`;
  const text = `WITH ${ctes.join(',\n')}
    SELECT ready.enabled, s.*, h.handle, owner_role.role, ${popular ? 's.order_votes' : latestVotes} AS votes,
      -- 담긴 횟수(#1323): 목록 질의 한 번에 내려 보낸다 — 트리마다 따로 묻지 않는다.
      COALESCE((SELECT c.save_count FROM lovetree_tree_save_counts c
        WHERE (c.product_id,c.subject_id,c.tree_id)=(s.product_id,s.subject_id,s.tree_id)),0) AS save_count,
      ${treeSummaryStatsSql}
    FROM ready LEFT JOIN page s ON ready.enabled
    LEFT JOIN lovetree_account_handles h ON (h.product_id,h.subject_id)=(s.product_id,s.subject_id)
    LEFT JOIN lovetree_product_roles owner_role ON (owner_role.product_id,owner_role.subject_id)=(s.product_id,s.subject_id)
    ORDER BY ${popular ? 's.order_votes DESC, ' : ''}${byActivity('s')}`;
  return { text, values };
}

// #2824 A: 보이는 트리 줄 전체 — 사람으로 묶고 섞는 재료다. 카드 본문은 읽지 않고 순서 키와 주인만 읽는다.
// 공개 조건은 목록·집계와 같은 filters 한 벌을 쓴다. 최근 활동순으로 TREE_ROWS_MAX개까지만 본다.
const TREE_ROWS_MAX = 5000;
const MAX_ROW_SCOPES = 48;
const toMs = value => (value instanceof Date ? value.getTime() : Date.parse(value) || 0);

function rowsQuery(input) {
  const { values, where } = filters(input, { bulk: !input.ownerHandle && !input.query });
  const voteColumn = input.hasRealCustomers ? 'votes_without_ai' : 'votes';
  return {
    values,
    text: `WITH ready AS (SELECT EXISTS (SELECT 1 FROM lovetree_discover_ready WHERE product_id=$1) AS enabled),
    found AS (
      SELECT p.product_id, p.share_id, p.subject_id, p.activity_at, p.created_at, p.discover_at
      FROM lovetree_discover_projection p
      WHERE (SELECT enabled FROM ready) AND ${where}
      ORDER BY ${byActivity('p')} LIMIT ${TREE_ROWS_MAX}
    )
    SELECT ready.enabled, s.share_id, s.subject_id, s.activity_at, s.created_at, s.discover_at, h.handle, owner_role.role,
      COALESCE((SELECT r.${voteColumn} FROM lovetree_discover_week_rank r
        WHERE (r.product_id,r.share_id)=(s.product_id,s.share_id) AND r.week_start=$3),0) AS votes
    FROM ready LEFT JOIN found s ON ready.enabled
    LEFT JOIN lovetree_account_handles h ON (h.product_id,h.subject_id)=(s.product_id,s.subject_id)
    LEFT JOIN lovetree_product_roles owner_role ON (owner_role.product_id,owner_role.subject_id)=(s.product_id,s.subject_id)
    ORDER BY ${byActivity('s')}`
  };
}

function inPickedOrder(items, shareIds) {
  const place = new Map(shareIds.map((id, index) => [id, index]));
  return [...items].sort((a, b) => (place.get(a.shareId) ?? shareIds.length) - (place.get(b.shareId) ?? shareIds.length));
}

function countsQuery(input) {
  const { sort, ownerHandle, query, emotion, artistKey, hasRealCustomers } = input;
  const { values, bind, where } = filters(input, { artist: false, text: !ownerHandle, bulk: !ownerHandle && !query, includeWeek: sort === 'popular' });
  const popular = sort === 'popular';
  const voteColumn = hasRealCustomers ? 'votes_without_ai' : 'votes';
  const baseFilters = ownerHandle ? textFilters(bind,'eligible',query,emotion) : [];
  const aggregation = `SELECT count(*)::int FROM matched${artistKey ? ' WHERE '+arrayFilter(bind,'artist_keys',artistKey) : ''}`;
  const selectVotes = popular
    ? `, COALESCE((SELECT r.${voteColumn} FROM lovetree_discover_week_rank r WHERE ${weekMatch}),0) AS votes`
    : '';
  return {
    values,
    text: `WITH eligible AS (
      SELECT ${orderKeys('p')}, p.search_text, p.emotions, p.artist_keys, p.artist_names${selectVotes}
      FROM lovetree_discover_projection p
      WHERE ${where}
    ), matched AS (
      SELECT * FROM eligible ${baseFilters.length ? 'WHERE ' + baseFilters.join(' AND ') : ''}
    ), names AS (
      SELECT DISTINCT ON (key) key,value,count(*) OVER (PARTITION BY key)::int AS count
      FROM matched p CROSS JOIN LATERAL jsonb_each_text(p.artist_names)
      ORDER BY key, ${popular ? 'p.votes DESC, ' : ''}${byActivity('p')}
    )
    SELECT (${aggregation}) AS total_visible,
      ${ownerHandle ? '(SELECT count(*)::int FROM eligible)' : '0'} AS owner_count,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('value',value,'count',count)) FROM names),'[]'::jsonb) AS groups`
  };
}

function previewSourcesQuery(input, page) {
  const { values, bind, where } = filters({ ...input, ownerHandle: '', followOnly: false },
    { artist: false, text: false, includeWeek: false });
  const find = `SELECT p.share_id, p.subject_id, p.tree_id, p.activity_at, p.created_at, p.card_json
    FROM lovetree_discover_projection p WHERE ${where}`;
  const ids = bind(page.map(row => row.share_id));
  const ctes = [`selected AS (${find} AND p.share_id=ANY(${ids}::text[]))`];
  if (input.view === 'shelf' || input.viewBundle) {
    // 요청 페이지의 주인만 읽고, 주인별 정렬 색인에서 공개 트리 최대 네 개를 고른다.
    ctes.push(`shelves AS (
      SELECT sibling.* FROM (SELECT DISTINCT subject_id FROM selected) owners
      CROSS JOIN LATERAL (${find} AND p.subject_id=owners.subject_id
        ORDER BY ${byActivity('p')} LIMIT ${bind(DISCOVER_SHELF_LIMIT)}) sibling
    )`);
  }
  ctes.push(`wanted AS (
    SELECT *, false AS on_shelf FROM selected
    ${input.view === 'shelf' || input.viewBundle ? 'UNION ALL SELECT *, true AS on_shelf FROM shelves' : ''}
  )`);
  const sceneNeeded = input.view === 'shelf' || input.viewBundle;
  const needsSource = sceneNeeded
    ? "(NOT (card_json::jsonb ? 'viewData') OR card_json::jsonb #> '{viewData,previews,shelf,scene}' IS NULL)"
    : "NOT (card_json::jsonb ? 'viewData')";
  return {
    values,
    text: `WITH ${ctes.join(',\n')},
    owners AS (SELECT subject_id, array_agg(DISTINCT tree_id) AS tree_ids FROM wanted
      WHERE ${needsSource} GROUP BY subject_id),
    sources AS (
      SELECT o.subject_id, t.data->>'id' AS tree_id, jsonb_agg(t.data ORDER BY t.ordinality) AS trees
      FROM owners o JOIN lovetree_workspaces w ON w.product_id=$1 AND w.subject_id=o.subject_id
      CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN w.doc->'version'='1'::jsonb
        AND jsonb_typeof(w.doc->'trees')='array' THEN w.doc->'trees' ELSE '[]'::jsonb END)
        WITH ORDINALITY AS t(data, ordinality)
      WHERE t.data->>'id'=ANY(o.tree_ids) GROUP BY o.subject_id, t.data->>'id'
    )
    SELECT p.share_id, p.subject_id, p.tree_id, p.on_shelf, p.card_json, s.entry_moment_id, s.initial_view, sources.trees
    FROM wanted p LEFT JOIN sources USING (subject_id, tree_id)
    JOIN lovetree_shares s ON s.product_id=$1 AND s.share_id=p.share_id
    ORDER BY ${byActivity('p')}`
  };
}

// #2351 후속: 옛 행 폴백도 숨긴 순간을 빼고 미리보기를 만든다. 판정 표가 없는 배포 구간에서는 빈 집합.
// 질의 모양은 공유 행 목록과 같은 동적 자리($1·$2)로 두어 가짜 저장소 시험까지 같은 길을 탄다.
async function legacyHiddenByTree(pool, input, page) {
  const owners = [...new Set(page.map(row => row.subject_id))];
  const byTree = new Map();
  if (!owners.length) return byTree;
  try {
    const { rows } = await pool.query({
      text: `SELECT subject_id,tree_id,moment_id FROM lovetree_community_hidden_moments WHERE product_id=$1 AND subject_id=ANY($2::text[])`,
      values: [input.productId, owners]
    });
    for (const row of rows) {
      const key = `${row.subject_id}\0${row.tree_id}`;
      if (!byTree.has(key)) byTree.set(key, new Set());
      byTree.get(key).add(row.moment_id);
    }
  } catch (error) {
    if (!(error && (error.code === '42P01' || error.code === '42703'))) throw error;
  }
  return byTree;
}

function previewItem(row, view, data, shelf, viewBundle = false) {
  if (!data) return [];
  const trees = viewBundle
    ? [data.previews?.shelf, ...(shelf ?? []).filter(entry => entry.shareId !== row.share_id).map(entry => entry.preview)].filter(Boolean).slice(0, DISCOVER_SHELF_LIMIT)
    : (shelf ?? []).map(entry => entry.preview);
  const preview = view === 'shelf' ? { trees } : data.previews[view];
  const item = discoverItem(row, { ...data.card, ...discoverViewFields(row.share_id, view, preview) });
  // #2318 보충: 트리 보기 응답에도 순환 재료(보드·지도 미리보기)를 싣는다 — 색인 경로에서도 카드 순환이 돌게.
  if (view === 'tree' && data.previews?.board && data.previews?.map) item.previews = { board: data.previews.board, map: data.previews.map, ...(viewBundle ? {shelf: {trees}} : {}) };
  return [item];
}

// #2318: 트리 보기 카드의 미리보기 순환(트리→보드→지도)에 쓸 보드·지도 미리보기를 싣는다.
// 트리 보기(view 없음) 응답에서는 색인 카드에 viewData가 실려 있지 않으므로, 저장된 viewData가 있을 때만 더한다.
function cyclePreviews(row) {
  try {
    const parsed = JSON.parse(row.card_json);
    const previews = parsed?.viewData?.previews;
    if (!previews?.board || !previews?.map) return null;
    return { board: previews.board, map: previews.map };
  } catch { return null; }
}

async function previewItems(pool, input, page) {
  if (!page.length) return [];
  const { view } = input;
  if (view !== 'shelf' && !input.viewBundle) {
    const summaries = page.map(row => JSON.parse(row.card_json));
    if (summaries.every(summary => Object.hasOwn(summary, 'viewData'))) {
      return page.flatMap((row, i) => previewItem(row, view, summaries[i].viewData));
    }
  }
  const { rows } = await pool.query(previewSourcesQuery(input, page));
  const selected = new Map(), shelves = new Map(), legacy = new Map();
  // #2351 후속: 옛 행을 다시 만들 때 숨긴 순간 집합을 함께 넘긴다(판정 표 한 번 조회).
  const needsRefresh = row => {
    const summary = JSON.parse(row.card_json);
    return !Object.hasOwn(summary, 'viewData') || ((view === 'shelf' || input.viewBundle) && !Object.hasOwn(summary.viewData?.previews?.shelf || {}, 'scene'));
  };
  const hiddenByTree = await legacyHiddenByTree(pool, input, rows.filter(needsRefresh));
  for (const row of rows) {
    const summary = JSON.parse(row.card_json);
    let data = summary.viewData;
    if (needsRefresh(row)) {
      // 예전 공개 목록은 보기에 필요한 자료를 갖고 있지 않다. 이번 요청에서 선택한 트리만 읽는다.
      if (!legacy.has(row.share_id)) {
        const scan = readStoredDocument({ version: 1, trees: row.trees });
        legacy.set(row.share_id, buildDiscoverViews(scan, {
          treeId: row.tree_id, entryMomentId: row.entry_moment_id, view: row.initial_view
        }, view === 'tree' ? null : view, hiddenByTree.get(`${row.subject_id}\0${row.tree_id}`) || null));
      }
      data = legacy.get(row.share_id);
    }
    if (row.on_shelf) {
      if (!data) continue;
      const trees = shelves.get(row.subject_id) ?? [];
      trees.push({shareId:row.share_id,preview:data.previews.shelf});
      shelves.set(row.subject_id, trees);
    } else selected.set(row.share_id, data);
  }
  return page.flatMap(row => previewItem(row, view, selected.get(row.share_id), shelves.get(row.subject_id), input.viewBundle));
}

const COUNTS_TTL_MS = 60_000;
const MAX_COUNT_SCOPES = 256;

// #3135: 사이트맵이 쓰는 공개 트리 목록 — 번호와 고친 때만 준다. 들어가고 빠지는 조건은 둘러보기 목록(filters) 한 벌 그대로다.
// 감정·가수 묶음과 전체 개수는 세지 않는다. 고친 때는 기록을 마지막으로 저장한 시각(lovetree_workspaces.saved_at)과 공유를 만든 때 가운데 늦은 쪽이다.
// 쪽 넘김은 목록과 같은 차례(활동 · 만든 때 · 번호)의 열쇠를 쓴다. 열쇠 글이 없으면 처음부터 준다.
function sitemapQuery(input) {
  const { values, bind, where } = filters({ ...input, sort: 'latest', hasRealCustomers: false, viewerSubjectId: null },
    { artist: false, text: false, bulk: true, includeWeek: false });
  const size = bind(input.limit + 1);
  const anchor = input.cursor
    ? `AND (${orderKeys('p')}) < (SELECT ${orderKeys('p2')} FROM lovetree_discover_projection p2
      WHERE p2.product_id=$1 AND p2.share_id=${bind(input.cursor)})`
    : '';
  return {
    values,
    text: `WITH ready AS (SELECT EXISTS (SELECT 1 FROM lovetree_discover_ready WHERE product_id=$1) AS enabled),
    page AS (
      SELECT p.share_id, p.activity_at, p.created_at, GREATEST(p.created_at, w.saved_at) AS updated_at
      FROM lovetree_discover_projection p
      JOIN lovetree_workspaces w ON w.product_id=p.product_id AND w.subject_id=p.subject_id
      WHERE ${where} ${anchor}
      ORDER BY ${byActivity('p')} LIMIT ${size}
    )
    SELECT ready.enabled, page.* FROM ready LEFT JOIN page ON ready.enabled
    ORDER BY page.activity_at DESC, page.created_at DESC, page.share_id DESC`
  };
}

function missingDiscoverTable(error) {
  return error?.code === '42P01'
    && /\blovetree_discover_(projection|ready|week_rank)\b/.test(error.message || '');
}

function discoverItem(row, card) {
  if (!card) {
    const { viewData: _preview, ...original } = JSON.parse(row.card_json);
    card = original;
  }
  return {
    shareId: row.share_id,
    ...card,
    createdAt: row.created_at.toISOString(),
    lastActivityAt: row.activity_at.toISOString(),
    stats: projectPublicStats({
      favorites: row.fav_count, comments: row.comment_count, hearts: row.heart_count,
      favored: row.favored, hearted: row.hearted, weeklyFavorites: row.votes,
      reactions: row.reactions_json, mine: row.mine_kinds
    }),
    saveCount: Number(row.save_count||0),
    ...(isAiTesterRole(row.role) ? { aiTester: true } : {}),
    ...(row.handle ? { owner: { handle: row.handle } } : {})
  };
}

export function createDiscoverListing(pool, { hasRealCustomers = false, now = Date.now } = {}) {
  const counts = new Map();
  const rowSets = new Map();
  const pageSets = new Map();
  const PAGE_TTL_MS = 10_000;
  const MAX_PAGE_SCOPES = 256;
  function getCounts(input) {
    const { productId, viewerSubjectId, sort, weekSince, ownerHandle, query, emotion, artistKey, followOnly } = input;
    const key = JSON.stringify([productId, viewerSubjectId, sort, weekSince, ownerHandle, query, emotion, artistKey, followOnly, Boolean(input.view), input.countryCode || '']);
    const at = now();
    const cached = counts.get(key);
    if (cached && at < cached.until) return cached.pending;
    counts.delete(key);
    const pending = primeShareModeOrder(pool).then(() => pool.query(countsQuery(input))).then(({ rows: [row] }) => ({
      totalVisible: row.total_visible,
      ownerTreeCount: row.owner_count,
      ...discoverGroupLists(row.groups)
    })).catch(error => {
      if (counts.get(key)?.pending === pending) counts.delete(key);
      throw error;
    });
    counts.set(key, { until: at + COUNTS_TTL_MS, pending });
    if (counts.size > MAX_COUNT_SCOPES) counts.delete(counts.keys().next().value);
    return pending;
  }
  return {
    invalidateCounts() { counts.clear(); rowSets.clear(); pageSets.clear(); },
    // #2824 A: 보이는 트리 줄(묶기·섞기 재료). 집계처럼 같은 범위의 답을 60초 동안 다시 쓴다.
    // 색인 목록을 못 쓰는 구간에서는 null을 돌려 서비스가 기존 길로 넘어가게 한다.
    treeRows(scope) {
      const input = { ...scope, hasRealCustomers };
      const key = JSON.stringify([input.productId, input.viewerSubjectId, input.sort === 'popular', input.weekSince, input.ownerHandle,
        input.query, input.emotion, input.artistKey, input.followOnly, Boolean(input.view), input.countryCode || '']);
      const at = now();
      const cached = rowSets.get(key);
      if (cached && at < cached.until) return cached.pending;
      rowSets.delete(key);
      const forget = () => { if (rowSets.get(key)?.pending === pending) rowSets.delete(key); };
      const pending = primeShareModeOrder(pool).then(() => pool.query(rowsQuery(input))).then(({ rows }) => {
        if (!rows[0]?.enabled) { forget(); return null; }
        return rows.filter(row => row.share_id).map(row => ({
          subjectId: row.subject_id, handle: row.handle || '', shareId: row.share_id,
          activityAt: toMs(row.activity_at), createdAt: toMs(row.created_at), discoverAt: toMs(row.discover_at),
          votes: Number(row.votes) || 0, ai: isAiTesterRole(row.role)
        }));
      }).catch(error => {
        forget();
        if (missingDiscoverTable(error)) return null;
        throw error;
      });
      rowSets.set(key, { until: at + COUNTS_TTL_MS, pending });
      if (rowSets.size > MAX_ROW_SCOPES) rowSets.delete(rowSets.keys().next().value);
      return pending;
    },
    // #2440 2단계: 나라별 공개 트리 수 — 둘러보기 후보와 같은 조건으로 서버가 센다(코드·개수만).
    // #3135: 사이트맵 — 공개 트리 번호와 고친 때만 준다. 목록과 같은 filters 한 벌을 쓰고, 묶음·개수는 세지 않는다.
    // 색인 표(lovetree_discover_ready)가 없거나 준비 전이면 null 을 돌려 서비스가 옛 길로 간다.
    async sitemap({ productId, limit = 1000, cursor = '' } = {}) {
      try {
        const { text, values } = sitemapQuery({ productId, limit, cursor });
        const { rows } = await pool.query({ text, values });
        if (!rows[0]) return null;
        if (!rows[0].enabled) return null;
        const all = rows.filter(row => row.share_id);
        const items = all.slice(0, limit).map(row => ({ shareId: row.share_id, updatedAt: new Date(row.updated_at).toISOString() }));
        return { items, nextCursor: all.length > limit ? items.at(-1).shareId : null };
      } catch (error) {
        if (missingDiscoverTable(error)) return null;
        throw error;
      }
    },
    async countByCountry({ productId }) {
      try {
        const { rows } = await pool.query(
          `SELECT s.owner_country_code AS code, count(*)::int AS count FROM lovetree_shares s
           WHERE s.product_id=$1 AND s.owner_country_code IS NOT NULL AND ${discoverShareCandidateSql}
           GROUP BY 1 ORDER BY count DESC, code ASC`,
          [productId]
        );
        return rows;
      } catch (error) {
        // 나라 칸이 없는 구간(migration 전)에는 빈 목록으로 둔다 — 목록이 죽지 않게.
        if (error?.code === '42703' || error?.code === '42P01') return [];
        throw error;
      }
    },
    async list(scope) {
      const input = { ...scope, hasRealCustomers };
      // #2846: 사람 목록·좁힌 목록은 고른 공유(shareIds)만 읽는다. 같은 사람·보기·정렬의 페이지를 짧게 재사용하되
      // 키에 보는 사람·shareIds·보기·개수를 모두 넣어 로그인별 차이를 섞지 않는다. 쓰기가 오면 invalidateCounts가 비운다.
      const cacheable = Array.isArray(input.shareIds);
      const key = cacheable ? JSON.stringify([
        input.productId, input.viewerSubjectId ?? null, input.sort || 'latest', input.weekSince ?? null,
        input.ownerHandle || '', input.query || '', input.emotion || '', input.artistKey || '',
        input.followOnly ? 1 : 0, input.view || '', input.viewBundle ? 1 : 0, input.countryCode || '',
        input.limit ?? null, input.cursor || '', input.shareIds, input.counts === false ? 0 : 1
      ]) : '';
      if (cacheable) {
        const hit = pageSets.get(key);
        if (hit && now() < hit.until) return hit.pending;
        pageSets.delete(key);
      }
      const pending = (async () => {
        try {
          await primeShareModeOrder(pool);
          const pageSql = pageQuery(input);
          // 주인별 쿼리는 후보 범위가 작아서 같은 계획을 재사용해 첫 쪽 준비 비용을 줄인다.
          if (input.ownerHandle) pageSql.name = 'lt-discover-owner-' + createHash('sha256').update(pageSql.text).digest('hex').slice(0,32);
          const { rows } = await pool.query(pageSql);
          if (!rows[0]?.enabled) {
            counts.clear();
            return null;
          }
          const page = rows[0].share_id ? rows.slice(0, input.limit) : [];
          // 사람 목록은 사람 수를 줄에서 직접 세므로 트리 집계를 건너뛴다(counts:false).
          const meta = input.counts === false ? {} : await getCounts(input);
          const items = input.view ? await previewItems(pool, input, page) : page.map(row => {
            const item = discoverItem(row);
            const previews = cyclePreviews(row);
            if (previews) item.previews = previews;
            return item;
          });
          return {
            ...meta,
            items,
            ...(input.shareIds ? { items: inPickedOrder(items, input.shareIds) } : {}),
            nextCursor: !input.shareIds && rows.length > input.limit ? page.at(-1).share_id : null
          };
        } catch (error) {
          if (missingDiscoverTable(error)) {
            counts.clear();
            return null;
          }
          throw error;
        }
      })();
      if (cacheable) {
        pageSets.set(key, { until: now() + PAGE_TTL_MS, pending });
        if (pageSets.size > MAX_PAGE_SCOPES) pageSets.delete(pageSets.keys().next().value);
        const forget = () => { if (pageSets.get(key)?.pending === pending) pageSets.delete(key); };
        pending.then(result => { if (result === null) forget(); }, forget);
      }
      return pending;
    }
  };
}
