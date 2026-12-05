import { isDeepStrictEqual } from 'node:util';
import { MAX_TREES, normalizePrefs, validateState } from '../public/v41/domain.mjs';
import { ApiError } from './errors.js';

// #1871: 보관 문서를 트리 하나씩 다루는 읽기·병합 도구. 문서 전체를 검증하지 않고
// 필요한 트리만 읽거나 바뀐 트리만 검증해 합친다. 전체 검증(readStoredDocument)과 같은 보정 규칙을 쓴다.
const timeValue = value => typeof value === 'string' && value.length <= 40 && !Number.isNaN(Date.parse(value));
const lineValue = (value, fallback, max) => typeof value === 'string' && value.trim() && value.length <= max ? value.trim() : fallback;

// 고칠 수 있는 값(시각·이름·표지·끊어진 부모)만 기본값으로 고친다. 순간 내용이 걸린 값은 고치지 않는다.
export function repairTreeValues(tree, now) {
  if (!tree || typeof tree !== 'object' || Array.isArray(tree)) return tree;
  const moments = Array.isArray(tree.moments) ? tree.moments : [];
  const out = { ...tree };
  if (!timeValue(out.updatedAt)) out.updatedAt = timeValue(out.createdAt) ? out.createdAt : now;
  if (!timeValue(out.createdAt)) out.createdAt = out.updatedAt;
  if (typeof out.subject !== 'string' || !out.subject.trim() || out.subject.length > 60) out.subject = lineValue(out.title, '기록', 60);
  if (typeof out.title !== 'string' || !out.title.trim() || out.title.length > 100) out.title = lineValue(out.subject, '제목 없는 트리', 100);
  if (typeof out.coverMomentId !== 'string' || (out.coverMomentId && !moments.some(moment => moment?.id === out.coverMomentId))) out.coverMomentId = '';
  const ids = new Set(moments.map(moment => moment?.id).filter(Boolean));
  const roots = moments.filter(moment => moment?.parentId === null);
  if (roots.length === 1) {
    out.moments = moments.map(moment => {
      if (!moment || typeof moment !== 'object' || Array.isArray(moment) || typeof moment.parentId !== 'string' || ids.has(moment.parentId)) return moment;
      return { ...moment, parentId: roots[0].id, relation: '' };
    });
  }
  return out;
}

// 문서 뼈대(version·trees)가 어긋나면 null이다. 그 밖에는 저장된 트리 원본 배열이다.
export function storedTreesOf(doc) {
  if (!doc || doc.version !== 1 || !Array.isArray(doc.trees)) return null;
  return doc.trees;
}

// 저장 뒤 훅(공유 행 정리)이 쓰는 트리 id 목록. 트리 내용을 검증하지 않는다.
export function storedTreeIds(doc) {
  const trees = storedTreesOf(doc);
  return trees ? trees.map(tree => tree?.id).filter(id => typeof id === 'string') : null;
}

function validateOneTree(raw, now) {
  return validateState({ version: 1, trees: [repairTreeValues(raw, now)], prefs: undefined }).trees[0];
}

// 트리 하나를 전체 읽기와 같은 규칙으로 읽는다. 돌려주는 값:
// { status: 'invalid' }    — 문서 뼈대가 어긋남
// { status: 'missing' }    — 그 id의 트리가 없음
// { status: 'unreadable' } — 도메인 규칙을 어겨 읽을 수 없음(전체 읽기에서는 격리되는 트리)
// { status: 'ok', tree }   — 검증된 트리
// inbox는 문서에서 앞선 트리가 이미 참이면 거짓으로 정리한다(전체 검증과 같은 규칙).
export function readStoredTree(doc, treeId, now = new Date().toISOString()) {
  const raws = storedTreesOf(doc);
  if (!raws) return { status: 'invalid' };
  let inboxTaken = false;
  for (const raw of raws) {
    if (raw?.id === treeId) {
      let tree;
      try { tree = validateOneTree(raw, now); }
      catch { return { status: 'unreadable' }; }
      return { status: 'ok', tree: tree.inbox && inboxTaken ? { ...tree, inbox: false } : tree };
    }
    if (raw?.inbox === true) inboxTaken = true;
  }
  return { status: 'missing' };
}

// 변경하지 않은 트리는 원본의 다른 필드를 유지하되, 미디어 정보는 검증된 허용 키만 다시 저장한다.
export function preserveOriginalTree(original, validatedTree) {
  const validatedMoments = new Map(validatedTree.moments.map(moment => [moment.id, moment]));
  return { ...original, moments: original.moments.map(moment => {
    const checked = validatedMoments.get(moment.id);
    if (!checked) return moment;
    const { mediaMetadata: _discarded, ...preserved } = moment;
    return checked.mediaMetadata === undefined ? preserved : { ...preserved, mediaMetadata: checked.mediaMetadata };
  }) };
}

// PATCH 부분 병합: 바뀐 트리(upsert, 이미 하나씩 검증됨)만 보관 원본에 합치고, 나머지 트리는 원본 그대로 둔다.
// 순서·자리는 유지하고 새 트리는 뒤에 붙인다. 돌려주는 값은 { trees, changedTreeIds }이다.
// 전체를 봐야 하는 경우(합친 트리 수가 상한을 넘거나 inbox가 둘 이상 참이다)는 null을 돌려주고,
// 부른 쪽이 기존 전체 검증 경로로 처리한다. 지울 id가 문서에 없으면 404다.
export function mergeStoredPatch({ doc, upsert, remove }) {
  const raws = storedTreesOf(doc) ?? [];
  const baseIds = new Set(raws.map(tree => tree?.id).filter(id => typeof id === 'string'));
  for (const id of remove) {
    if (!baseIds.has(id)) throw new ApiError(404, 'tree_not_found', '트리를 찾을 수 없어요.');
  }
  const removeIds = new Set(remove);
  const upsertById = new Map(upsert.map(tree => [tree.id, tree]));
  const trees = [];
  const placed = new Set();
  const changedTreeIds = [];
  for (const raw of raws) {
    const id = raw?.id;
    if (typeof id === 'string' && removeIds.has(id)) continue;
    if (typeof id === 'string' && upsertById.has(id)) {
      // 같은 id가 둘 이상 남아 있던 문서라면 나중 것은 새 트리가 대신한다(전체 읽기에서도 나중 것이 격리되는 규칙).
      if (placed.has(id)) continue;
      placed.add(id);
      const next = upsertById.get(id);
      // 저장 원본은 검증된 모양으로 쓰여 있다 — 보낸 트리와 같으면 바뀌지 않은 것이다(보관 트리를 다시 검증하지 않는다).
      // 다르면 바뀐 것으로 센다. 원본에만 있던 낡은 칸이 검증 뒤 같아지는 드문 경우는 바뀐 트리로 저장해도 내용이 같다.
      if (isDeepStrictEqual(raw, next)) trees.push(preserveOriginalTree(raw, next));
      else { trees.push(next); changedTreeIds.push(id); }
      continue;
    }
    trees.push(raw);
  }
  for (const tree of upsert) {
    if (placed.has(tree.id)) continue;
    trees.push(tree);
    changedTreeIds.push(tree.id);
  }
  if (trees.length > MAX_TREES) return null;
  if (trees.filter(tree => tree?.inbox === true).length > 1) return null;
  return { trees, changedTreeIds };
}

// #2159: 담아 온 순간(출처가 있는 순간)의 출처는 보통 저장으로 끌 수 없다. 저장된 문서의 순간 id별
// 출처를 모아, 저장 요청에 같은 id로 온 순간에 다시 붙인다 — 트리 출처를 저장할 때 다시 붙이는 규칙과 같다.
// 저장 문서는 검증을 거쳐 쓰였으므로 모양이 어긋난 값은 붙이지 않고, 붙이는 값은 도메인과 같은 모양으로 맞춘다.
const SHARE_ID = /^[A-Za-z0-9_-]{20,64}$/;
const MOMENT_ID = /^[A-Za-z0-9_-]{1,80}$/;
export function storedMomentSourcesOf(trees) {
  const sources = new Map();
  for (const tree of Array.isArray(trees) ? trees : []) {
    for (const moment of Array.isArray(tree?.moments) ? tree.moments : []) {
      const source = moment?.visitSource;
      if (!source || typeof moment.id !== 'string' || sources.has(moment.id)) continue;
      if (typeof source.shareId === 'string' && SHARE_ID.test(source.shareId) &&
          typeof source.momentId === 'string' && MOMENT_ID.test(source.momentId)) {
        sources.set(moment.id, { shareId: source.shareId, momentId: source.momentId, label: '한 팬의 러브트리' });
      }
    }
  }
  return sources;
}

// 위에서 모은 출처를 저장 요청의 트리들에 다시 붙인다. 요청에 출처가 없거나 다른 값이면 저장된 출처가 이긴다.
export function withStoredMomentSources(trees, sources) {
  if (!sources.size) return trees;
  return trees.map(tree => {
    if (!Array.isArray(tree?.moments) || !tree.moments.some(moment => sources.has(moment?.id))) return tree;
    return { ...tree, moments: tree.moments.map(moment => sources.has(moment?.id) ? { ...moment, visitSource: sources.get(moment.id) } : moment) };
  });
}

// #2159: 트리 출처도 같은 규칙으로 지킨다 — 저장된 트리 id의 출처를 저장 요청의 같은 트리에 다시 붙인다.
// 붙이는 값은 도메인 검증과 같은 모양(handle 형식·title 길이)으로 맞춘다.
export function storedTreeSourcesOf(trees) {
  const sources = new Map();
  for (const tree of Array.isArray(trees) ? trees : []) {
    const source = tree?.visitSource;
    if (!source || typeof tree.id !== 'string' || sources.has(tree.id)) continue;
    if (typeof source.shareId === 'string' && SHARE_ID.test(source.shareId)) {
      const handle = typeof source.handle === 'string' && /^[A-Za-z0-9_]{3,20}$/.test(source.handle) ? source.handle : '';
      const title = typeof source.title === 'string' ? source.title.slice(0, 100) : '';
      sources.set(tree.id, { shareId: source.shareId, handle, title });
    }
  }
  return sources;
}

export function withStoredTreeSources(trees, sources) {
  if (!sources.size) return trees;
  return trees.map(tree => sources.has(tree?.id) ? { ...tree, visitSource: sources.get(tree.id) } : tree);
}

// #2159: 복사한 순간은 화면이 출처를 보내지 않아도 원본(copiedFrom)의 출처를 서버가 찾아 붙인다.
// 원본 id가 저장문서에 없으면 붙이지 않고, 이미 출처가 있는 순간은 건드리지 않는다.
export function withCopiedMomentSources(trees, sources) {
  if (!sources.size) return trees;
  const attach = moment => !moment?.visitSource && typeof moment?.copiedFrom === 'string' && sources.has(moment.copiedFrom);
  return trees.map(tree => {
    if (!Array.isArray(tree?.moments) || !tree.moments.some(attach)) return tree;
    return { ...tree, moments: tree.moments.map(moment => attach(moment) ? { ...moment, visitSource: sources.get(moment.copiedFrom) } : moment) };
  });
}

export const normalizedPrefsOf = doc => normalizePrefs(doc?.prefs);
