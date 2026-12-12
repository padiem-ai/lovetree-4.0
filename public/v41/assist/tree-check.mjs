// #2521 앞부분: 트리 점검 — AI 없이 있는 자료만으로 규칙 검사(서버 호출 없음).
// 태그 없는 순간(→tree_tidy 길), 같은 노래가 다른 가지에 흩어진 곳(→옮기기 길),
// 너무 긴 가지(→정리 판 길), 같은 영상·같은 구간 중복(→열어 보기만). 제안만 하고 반영은 각 길에서 사용자가 한다.
import {playableMomentVideoId} from '../community-moments-media.mjs';
import {cachedVideoAutoTags, groupableAutoTags} from '../video-auto-tags.mjs';
import {A2UI_VERSION, BASIC_CATALOG_ID} from './a2ui-model.mjs';

const comp = (id, component, props = {}) => ({id, component, ...props});
const createMessages = (id, components, dataModel) => [{version: A2UI_VERSION, createSurface: {surfaceId: id, catalogId: BASIC_CATALOG_ID, components, dataModel}}];

export const BRANCH_LIMIT = 12; // 가지 하나에 들 수 있는 순간 수 기준(초과하면 긴 가지로 짚는다)
export const DUPLICATE_TOLERANCE_SEC = 3; // 같은 구간 판정: 시작 시간 차가 이 안이면 같은 구간으로 본다
const MAX_ROWS = 12; // 카드에 한 번에 보여 줄 발견 수(더 있으면 개수만 알린다)

const validMoments = (tree) => (Array.isArray(tree?.moments) ? tree.moments : [])
  .filter((moment) => moment && typeof moment === 'object' && typeof moment.id === 'string' && moment.id);
const hasTags = (moment) => (Array.isArray(moment.keywords) ? moment.keywords : []).some((tag) => typeof tag === 'string' && tag.trim());
const startOf = (moment) => {
  const value = Number(moment?.startSeconds);
  return Number.isFinite(value) && value >= 0 ? value : 0;
};

/** 가지 구조: 시작 순간(부모 없음) 아래 자식들을 가지로 본다. moment → 가지 시작 순간 아이디. */
function branchIndex(moments) {
  const byId = new Map(moments.map((moment) => [moment.id, moment]));
  const roots = new Set(moments.filter((m) => !m.parentId || !byId.has(m.parentId)).map((m) => m.id));
  const branchRootOf = new Map();
  const resolve = (moment) => {
    if (branchRootOf.has(moment.id)) return branchRootOf.get(moment.id);
    const chain = [];
    let node = moment;
    let rootId = moment.id;
    while (node) {
      if (branchRootOf.has(node.id)) { rootId = branchRootOf.get(node.id); break; }
      chain.push(node);
      if (roots.has(node.id)) { rootId = node.id; break; }
      const parent = byId.get(node.parentId);
      if (!parent || roots.has(parent.id)) { rootId = node.id; break; }
      node = parent;
    }
    for (const item of chain) branchRootOf.set(item.id, rootId);
    return rootId;
  };
  // 부분 트리 크기(자기 자신 포함) — 긴 가지 판정용.
  const children = new Map();
  for (const moment of moments) {
    if (moment.parentId && byId.has(moment.parentId)) {
      if (!children.has(moment.parentId)) children.set(moment.parentId, []);
      children.get(moment.parentId).push(moment.id);
    }
  }
  const sizes = new Map();
  const sizeOf = (id) => {
    if (sizes.has(id)) return sizes.get(id);
    let total = 1;
    const stack = (children.get(id) || []).map((childId) => childId);
    const seen = new Set([id]);
    while (stack.length) {
      const current = stack.pop();
      if (seen.has(current)) continue;
      seen.add(current);
      total += 1;
      for (const childId of children.get(current) || []) stack.push(childId);
    }
    sizes.set(id, total);
    return total;
  };
  return {byId, roots, resolve, sizeOf};
}

/**
 * 점검 결과. autoTagsFor(videoId, moment)는 이미 받은 자동 태그만 돌려준다(없으면 null — 서버를 부르지 않는다).
 * finding: {kind:'untagged'|'scattered'|'longBranch'|'duplicate', count, momentIds, ...}
 */
export function checkTreeMoments(tree, {autoTagsFor = (videoId) => cachedVideoAutoTags(videoId)} = {}) {
  const moments = validMoments(tree);
  if (!moments.length) return [];
  const {roots, resolve, sizeOf} = branchIndex(moments);
  const findings = [];

  const untagged = moments.filter((moment) => !hasTags(moment));
  if (untagged.length) findings.push({kind: 'untagged', count: untagged.length, momentIds: untagged.map((m) => m.id)});

  const songs = new Map();
  for (const moment of moments) {
    const videoId = playableMomentVideoId(moment);
    if (!videoId) continue;
    const tags = autoTagsFor(videoId, moment);
    if (!tags) continue;
    for (const tag of groupableAutoTags(tags, moment.mediaMetadata?.title || '')) {
      if (tag.type !== 'song') continue;
      if (!songs.has(tag.key)) songs.set(tag.key, {songLabel: tag.label, momentIds: [], branches: new Set()});
      const group = songs.get(tag.key);
      if (!group.momentIds.includes(moment.id)) group.momentIds.push(moment.id);
      group.branches.add(resolve(moment));
    }
  }
  for (const group of songs.values()) {
    if (group.branches.size < 2) continue;
    findings.push({
      kind: 'scattered', count: group.momentIds.length, momentIds: group.momentIds,
      branchMomentIds: [...group.branches], songLabel: group.songLabel, firstMomentId: group.momentIds[0]
    });
  }

  for (const moment of moments) {
    if (!roots.has(moment.parentId)) continue;
    const size = sizeOf(moment.id);
    if (size > BRANCH_LIMIT) findings.push({kind: 'longBranch', count: size, momentIds: moment.id ? [moment.id] : [], branchMomentId: moment.id});
  }

  const byVideo = new Map();
  for (const moment of moments) {
    const videoId = playableMomentVideoId(moment);
    if (!videoId) continue;
    if (!byVideo.has(videoId)) byVideo.set(videoId, []);
    byVideo.get(videoId).push(moment);
  }
  for (const [videoId, group] of byVideo) {
    const sorted = [...group].sort((a, b) => startOf(a) - startOf(b));
    let cluster = [];
    const flush = () => {
      if (cluster.length > 1) {
        findings.push({
          kind: 'duplicate', count: cluster.length, momentIds: cluster.map((m) => m.id),
          videoId, startSeconds: startOf(cluster[0]), firstMomentId: cluster[0].id
        });
      }
      cluster = [];
    };
    for (const moment of sorted) {
      if (cluster.length && startOf(moment) - startOf(cluster[cluster.length - 1]) > DUPLICATE_TOLERANCE_SEC) flush();
      cluster.push(moment);
    }
    flush();
  }

  const rank = {untagged: 0, scattered: 1, longBranch: 2, duplicate: 3};
  findings.sort((a, b) => (rank[a.kind] ?? 9) - (rank[b.kind] ?? 9) || b.count - a.count);
  return findings;
}

function findingRow(finding, t) {
  if (finding.kind === 'untagged') return {
    title: t('assist.check.untagged', {count: finding.count}),
    action: {name: 'runFeature', context: {featureId: 'tree_tidy'}}, button: t('assist.check.fillTags')
  };
  if (finding.kind === 'scattered') return {
    title: t('assist.check.scattered', {song: finding.songLabel || ''}),
    count: t('assist.check.scatteredCount', {count: finding.count, branches: finding.branchMomentIds?.length || 0}),
    action: {name: 'openMove', context: {momentId: finding.firstMomentId || finding.momentIds?.[0] || ''}}, button: t('assist.check.gather')
  };
  if (finding.kind === 'longBranch') return {
    title: t('assist.check.longBranch'),
    count: t('assist.check.longBranchCount', {count: finding.count}),
    action: {name: 'openCleanup', context: {momentId: finding.branchMomentId || ''}}, button: t('assist.check.splitBranch')
  };
  return {
    title: t('assist.check.duplicate'),
    count: t('assist.check.duplicateCount', {count: finding.count}),
    action: {name: 'openMoment', context: {momentId: finding.firstMomentId || finding.momentIds?.[0] || ''}}, button: t('assist.check.open')
  };
}

/** 도우미 기능: 점검해 줘(규칙 검사만 — 창구를 부르지 않는다). 고칠 단추는 기존 길(tree_tidy·옮기기·정리 판·열기)로 넘긴다. */
export function createTreeCheckFeature({t}) {
  return {
    id: 'tree_check',
    type: 'tree',
    order: 15,
    label: () => t('assist.suggest.tree.check'),
    title: t('assist.suggest.tree.check'),
    userText: () => t('assist.suggest.tree.check'),
    available(ctx) {
      return ctx.treeId && ctx.owned ? {ok: true} : {ok: false, reason: t('assist.check.needTree')};
    },
    request(ctx) {
      const tree = ctx.treeOf?.(ctx.treeId);
      const findings = checkTreeMoments(tree);
      return {status: 'ok', data: {findings, treeId: ctx.treeId}};
    },
    card(outcome, ctx, serial) {
      const findings = Array.isArray(outcome?.data?.findings) ? outcome.data.findings : [];
      const shown = findings.slice(0, MAX_ROWS);
      const id = 'tree_check_' + serial;
      const text = (cid, value) => comp(cid, 'Text', {text: value});
      const rows = shown.flatMap((finding, i) => {
        const row = findingRow(finding, t);
        return [
          text('check_title_' + i, row.title),
          ...(row.count ? [text('check_count_' + i, row.count)] : []),
          comp('check_btn_label_' + i, 'Text', {text: row.button}),
          comp('check_btn_' + i, 'Button', {variant: 'borderless', child: 'check_btn_label_' + i, action: {event: row.action}}),
          comp('check_row_col_' + i, 'Column', {children: ['check_title_' + i, ...(row.count ? ['check_count_' + i] : []), 'check_btn_' + i]}),
          comp('check_row_' + i, 'Card', {child: 'check_row_col_' + i})
        ];
      });
      const components = [
        text('check_head', findings.length ? t('assist.check.head') : t('assist.check.clean')),
        ...rows,
        ...(findings.length > shown.length ? [text('check_more', t('assist.check.more', {count: findings.length - shown.length}))] : []),
        comp('check_list', 'Column', {children: ['check_head', ...shown.map((_, i) => 'check_row_' + i), ...(findings.length > shown.length ? ['check_more'] : [])]}),
        comp('root', 'Card', {child: 'check_list'})
      ];
      return {surfaceId: id, messages: createMessages(id, components, {}), payload: {treeId: ctx.treeId}};
    },
    async apply() { return {status: 'ok'}; }
  };
}
