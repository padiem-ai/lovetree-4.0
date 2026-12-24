#!/usr/bin/env node
// #3135: 가짜 자료를 이 컴퓨터의 DB 에 넣는다.
//   node tools/load/seed.mjs --db postgres://postgres@127.0.0.1:55439 --members 100,1000,5000 [--seed lovetree] [--base 2026-12-24]
// DB 이름은 lt_load_<인원> 이다. 이미 있으면 그대로 두고, --again 을 주면 새로 만든다.
import { pathToFileURL } from 'node:url';
import { createPool, applySchema } from '../../server/db/postgres.js';
import { createDiscoverProjectionRepo } from '../../server/db/discover-projection-postgres.js';
import { stageKeyForMoment } from '../../src/stage-key.js';
import { databaseUrl, lockToThisComputer } from './local.mjs';
import { PRODUCT_ID, memberOf, socialOf } from './data.mjs';

const BATCH_BYTES = 12_000_000;
const STAGE_COLUMNS = ['stage_id text', 'key_version int', 'platform text', 'video_id text', 'kind text', 'start_seconds int', 'end_seconds int'];
async function insert(client, table, columns, rows, { chunk = 5000 } = {}) {
  const names = columns.map(column => column.split(' ')[0]).join(',');
  for (let i = 0; i < rows.length; i += chunk) {
    const part = rows.slice(i, i + chunk).map(row => Object.fromEntries(columns.map((column, at) => [column.split(' ')[0], row[at]])));
    await client.query(`INSERT INTO ${table} (product_id,${names}) SELECT $1,${names} FROM jsonb_to_recordset($2::jsonb) AS x(${columns.join(',')})`, [PRODUCT_ID, JSON.stringify(part)]);
  }
}

export async function seedDatabase({ base, name, members, seed = 'lovetree', baseDate, again = false, log = console.log }) {
  const admin = await createPool(databaseUrl(base, 'lt_load_admin'));
  try {
    const { rowCount } = await admin.query('SELECT 1 FROM pg_database WHERE datname=$1', [name]);
    if (rowCount && !again) { log(name + ' 은 이미 있어요. 그대로 씁니다.'); return false; }
    if (rowCount) await admin.query(`DROP DATABASE ${name}`);
    await admin.query(`CREATE DATABASE ${name}`);
  } finally { await admin.end(); }
  const pool = await createPool(databaseUrl(base, name), { max: 2 });
  try {
    await applySchema(pool);
    const people = [];
    let docs = [], bytes = 0, moments = 0;
    const flush = async () => {
      if (!docs.length) return;
      await pool.query('INSERT INTO lovetree_workspaces (product_id,subject_id,doc) SELECT $1,s,d::jsonb FROM unnest($2::text[],$3::text[]) AS x(s,d)', [PRODUCT_ID, docs.map(row => row[0]), docs.map(row => row[1])]);
      docs = []; bytes = 0;
    };
    const rows = { handles: [], seen: [], emails: [], roles: [], shares: [], visibility: [], discover: [], extras: [] };
    const stages = new Map(), stageMoments = [];
    for (let index = 0; index < members; index += 1) {
      const one = memberOf(index, { seed, baseDate }), text = JSON.stringify(one.doc), joined = new Date(one.joinedAt).toISOString();
      docs.push([one.subjectId, text]); bytes += text.length;
      if (bytes > BATCH_BYTES) await flush();
      const size = new Map(one.trees.map(tree => [tree.id, tree.moments.map(moment => moment.id)]));
      moments += one.trees.reduce((sum, tree) => sum + tree.moments.length, 0);
      people.push({ subjectId: one.subjectId, handle: one.handle, shares: one.shares.map(share => ({ shareId: share.shareId, treeId: share.treeId, open: share.open, momentIds: size.get(share.treeId).slice(0, 60) })) });
      rows.handles.push([one.subjectId, one.handle, 'chosen', joined]);
      rows.seen.push([one.subjectId, joined, joined]);
      if (one.role) rows.roles.push([one.subjectId, one.role]);
      for (const share of one.shares) rows.shares.push([share.shareId, one.subjectId, share.treeId, share.entry, share.view, share.mode, share.count, one.country || null, new Date(share.at).toISOString()]);
      for (const open of one.opened) {
        rows.visibility.push([one.subjectId, open.treeId, 'public', new Date(open.at).toISOString()]);
        if (!open.discover) continue;
        rows.discover.push([one.subjectId, open.treeId, true, new Date(open.at).toISOString()]);
        for (const moment of one.trees.find(tree => tree.id === open.treeId).moments) {
          const key = stageKeyForMoment(moment), id = JSON.stringify([key.videoId, key.kind, key.startSeconds, key.endSeconds]);
          if (!stages.has(id)) stages.set(id, ['stage-' + stages.size, key.version, key.platform, key.videoId, key.kind, key.startSeconds, key.endSeconds]);
          stageMoments.push([one.subjectId, open.treeId, moment.id, stages.get(id)[0], 1]);
        }
      }
      for (const extra of one.extras) rows.extras.push([one.subjectId, extra.treeId, false, { moments: extra.memos }]);
    }
    await flush();
    const social = socialOf(people, { seed, baseDate });
    await insert(pool, 'lovetree_account_handles', ['subject_id text', 'handle text', 'source text', 'created_at timestamptz'], rows.handles);
    await insert(pool, 'lovetree_account_seen', ['subject_id text', 'first_seen_at timestamptz', 'last_seen_at timestamptz'], rows.seen);
    await insert(pool, 'lovetree_product_roles', ['subject_id text', 'role text'], rows.roles);
    await insert(pool, 'lovetree_shares', ['share_id text', 'subject_id text', 'tree_id text', 'entry_moment_id text', 'initial_view text', 'mode text', 'moment_count int', 'owner_country_code text', 'created_at timestamptz'], rows.shares);
    await insert(pool, 'lovetree_tree_visibility', ['subject_id text', 'tree_id text', 'visibility text', 'updated_at timestamptz'], rows.visibility);
    await insert(pool, 'lovetree_tree_discover', ['subject_id text', 'tree_id text', 'discover boolean', 'updated_at timestamptz'], rows.discover);
    await insert(pool, 'lovetree_v5_tree_extras', ['subject_id text', 'tree_id text', 'memo_open boolean', 'extra jsonb'], rows.extras);
    // 무대 배정: 실제 회원은 공개할 때 이미 끝나 있다. 비워 두면 첫 저장마다 순간 수만큼 질의가 나가 저장이 실제보다 느리게 재진다.
    await insert(pool, 'lovetree_stages', STAGE_COLUMNS, [...stages.values()]);
    await insert(pool, 'lovetree_stage_assignments', STAGE_COLUMNS, [...stages.values()]);
    await insert(pool, 'lovetree_stage_moments', ['subject_id text', 'tree_id text', 'moment_id text', 'stage_id text', 'source_revision bigint'], stageMoments);
    await insert(pool, 'lovetree_community_reactions', ['share_id text', 'subject_id text', 'moment_id text', 'created_at timestamptz', 'kind text', 'target_kind text'], social.hearts.map(row => [...row, 'heart', 'moment']));
    await insert(pool, 'lovetree_community_comments', ['comment_id text', 'share_id text', 'subject_id text', 'body text', 'moment_id text', 'created_at timestamptz', 'client_key text', 'target_kind text'], social.comments.map(row => [...row, 'seed-' + row[0], 'moment']));
    await insert(pool, 'lovetree_community_votes', ['target_id text', 'subject_id text', 'voted_at timestamptz', 'target_kind text'], social.votes.map(row => [...row, 'tree']));
    await insert(pool, 'lovetree_community_favorites', ['share_id text', 'subject_id text', 'created_at timestamptz'], social.favorites);
    await insert(pool, 'lovetree_community_follows', ['follower_subject_id text', 'followee_subject_id text', 'created_at timestamptz'], social.follows);
    await insert(pool, 'lovetree_community_blocks', ['blocker_subject_id text', 'blocked_subject_id text'], social.blocks);
    await insert(pool, 'lovetree_viewer_hides', ['subject_id text', 'kind text', 'item_id text'], social.hides);
    await insert(pool, 'lovetree_community_hidden_shares', ['share_id text', 'hidden_by text'], social.hiddenShares.map(row => [...row, 'load']));
    await insert(pool, 'lovetree_community_hidden_moments', ['subject_id text', 'tree_id text', 'moment_id text', 'hidden_by text'], social.hiddenMoments.map(row => [...row, 'load']));
    // 둘러보기 요약표는 서버의 채우기를 그대로 부른다.
    const listed = await createDiscoverProjectionRepo(pool).backfill({ productId: PRODUCT_ID, apply: true });
    await pool.query('CREATE EXTENSION IF NOT EXISTS pg_stat_statements');
    await pool.query('VACUUM ANALYZE');
    const { rows: [size] } = await pool.query('SELECT pg_size_pretty(pg_database_size(current_database())) AS total, pg_size_pretty(max(length(doc::text))::bigint) AS biggest, pg_size_pretty(avg(length(doc::text))::bigint) AS average FROM lovetree_workspaces');
    log(`${name}: 회원 ${members} · 순간 ${moments} · 공유 ${rows.shares.length} · 둘러보기 ${listed.indexed} · 마음 ${social.hearts.length} · 댓글 ${social.comments.length} · DB ${size.total} · 가장 큰 기록 ${size.biggest} · 평균 기록 ${size.average}`);
    return true;
  } finally { await pool.end(); }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  lockToThisComputer();
  const arg = (name, fallback) => { const at = process.argv.indexOf('--' + name); return at > 0 ? process.argv[at + 1] : fallback; };
  for (const members of String(arg('members', '100,1000,5000')).split(',').map(Number)) {
    if (!Number.isSafeInteger(members) || members < 3 || members > 20_000) throw new Error('회원 수는 3~20000 이에요.');
    await seedDatabase({ base: arg('db', ''), name: 'lt_load_' + members, members, seed: arg('seed', 'lovetree'), baseDate: arg('base', new Date().toISOString().slice(0, 10)), again: process.argv.includes('--again') });
  }
}
