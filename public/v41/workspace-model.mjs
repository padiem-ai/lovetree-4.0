import { validateState } from './domain.mjs';
import {t} from './i18n/index.mjs';

// Read-only projection. No example records, inferred media, or write-back mapping.
// validated: 호출한 쪽이 이미 검증을 마친 상태(회원 세션이 만든 기록)이면 다시 검증하지 않는다.
// 파일·공유·예시처럼 밖에서 온 기록은 기본값대로 검증한다.
export function workspaceModel(document, selection = {}, { validated = false } = {}) {
  if (!document || !Number.isSafeInteger(document.revision) || document.revision < 0)
    throw new Error(t('common.revisionCheckFailed'));
  const state = validated ? document.state : validateState(document.state);
  const trees = state.trees.map(tree => ({
    ...tree,
    moments: tree.moments.map(moment => ({ ...moment, links: [...moment.links] })),
    edges: edgesOf(tree)
  }));
  const tree = trees.find(t => t.id === selection.treeId) || trees[0] || null;
  const moment = tree?.moments.find(m => m.id === selection.momentId)
    || tree?.moments.find(m => m.parentId === null) || null;
  return {revision: document.revision, trees,
    selection: {treeId: tree?.id || null, momentId: moment?.id || null}};
}

// 부모 간선은 순간마다 하나, 관련 간선은 (from,to) 순서와 상관없이 처음 나온 한 쌍만 남긴다.
function edgesOf(tree) {
  const seen = new Set();
  const related = [];
  for (const m of tree.moments) {
    for (const to of m.links) {
      const key = [m.id, to].sort().join('\0');
      if (seen.has(key)) continue;
      seen.add(key);
      related.push({kind: 'related', from: m.id, to});
    }
  }
  return [
    ...tree.moments.filter(m => m.parentId !== null).map(m => ({
      kind: 'parent', from: m.parentId, to: m.id, reason: m.relation
    })),
    ...related
  ];
}
