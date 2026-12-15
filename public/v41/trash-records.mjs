// 최근 삭제의 실제 저장 형식을 서버와 사전 확인 카드가 함께 사용한다.
export const MAX_TRASH_BYTES = 16 * 1024 * 1024;
export const MAX_TRASH_ITEM_BYTES = 4 * 1024 * 1024;

export function pathRecord(tree, treeIndex, index) {
  const { moments: _moments, paths, ...shell } = tree;
  const path = paths[index];
  return { kind: 'path', treeId: tree.id, treeIndex, tree: shell, title: path.title ?? '', pathId: path.id, path: { ...path }, index };
}

export function momentRecords(tree, next, treeIndex, deletedIds) {
  const { moments, paths, ...shell } = tree;
  const index = new Map(moments.map((moment, i) => [moment.id, i]));
  const nextById = new Map(next.moments.map(m => [m.id, m]));
  const records = new Map([...deletedIds].map(id => [id, {
    kind: 'moment', treeId: tree.id, treeIndex, tree: shell, title: moments[index.get(id)].title,
    momentId: id, moment: moments[index.get(id)], index: index.get(id), children: [], linkedFrom: [], paths: []
  }]));
  for (const m of moments) {
    const after = nextById.get(m.id);
    records.get(m.parentId)?.children.push({ id: m.id, relation: m.relation, ...(after ? { afterParentId: after.parentId, afterRelation: after.relation } : {}) });
    for (const [linkIndex, id] of m.links.entries()) records.get(id)?.linkedFrom.push({ id: m.id, index: linkIndex });
  }
  const livePaths = new Set((next.paths ?? []).map(path => path.id));
  for (const [pathIndex, path] of (paths ?? []).entries()) {
    for (const [index, id] of path.momentIds.entries()) {
      records.get(id)?.paths.push({ id: path.id, index, pathIndex, ...(!livePaths.has(path.id) ? { path } : {}) });
    }
  }
  return [...records.values()];
}
