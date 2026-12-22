// 작업 기록 저장에서 순간이 다른 트리로 옮겨졌는지 가리고, 그 순간의 5 값만 옮길 계획을 만든다.
// 순간 번호는 트리 안에서만 유일하다. 번호가 한 트리에서 빠지고 다른 트리에 생긴 것만으로는
// 지우고 같은 번호로 다시 만든 것과 가리지 못한다. 만든 시각까지 같을 때만 옮긴 것으로 본다.
const TREE_ID = /^[A-Za-z0-9_-]{1,80}$/;

function isPlain(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function locate(trees) {
  const map = new Map();
  if (!Array.isArray(trees)) return map;
  for (const tree of trees) {
    if (!tree || typeof tree.id !== 'string' || !Array.isArray(tree.moments)) continue;
    for (const moment of tree.moments) {
      if (!moment || typeof moment.id !== 'string') continue;
      const hit = { treeId: tree.id, createdAt: moment.createdAt };
      const list = map.get(moment.id);
      if (list) list.push(hit);
      else map.set(moment.id, [hit]);
    }
  }
  return map;
}

export function momentMoves(beforeTrees, afterTrees) {
  const before = locate(beforeTrees);
  const after = locate(afterTrees);
  const moves = [];
  for (const [id, prev] of before) {
    if (prev.length !== 1) continue;
    const next = after.get(id);
    if (!next || next.length !== 1) continue;
    const from = prev[0];
    const to = next[0];
    if (from.treeId === to.treeId) continue;
    if (typeof from.createdAt !== 'string' || from.createdAt !== to.createdAt) continue;
    if (!TREE_ID.test(id) || !TREE_ID.test(from.treeId) || !TREE_ID.test(to.treeId)) continue;
    moves.push({ id, from: from.treeId, to: to.treeId });
  }
  return moves;
}

// rows: 트리 번호 → 그 줄의 moments 객체. 키가 없으면 줄이 없는 것이다.
// 보는 방식, 머무는 순간, 떼어 둔 메모는 여기서 다루지 않는다.
// 받는 트리에 그 번호가 이미 있으면 덮지 않고, 원래 트리의 값만 뺀다.
export function planMomentValueMoves(rows, moves) {
  const next = new Map();
  const dirty = new Set();
  const bag = (treeId) => {
    if (!next.has(treeId)) {
      const current = rows.get(treeId);
      next.set(treeId, rows.has(treeId) && isPlain(current) ? { ...current } : (rows.has(treeId) ? {} : null));
    }
    return next.get(treeId);
  };
  for (const move of moves || []) {
    if (!move || move.from === move.to) continue;
    if (typeof move.id !== 'string' || !TREE_ID.test(move.id) || !TREE_ID.test(move.from) || !TREE_ID.test(move.to)) continue;
    const source = bag(move.from);
    if (!source || !Object.hasOwn(source, move.id) || !isPlain(source[move.id])) continue;
    let dest = bag(move.to);
    if (!dest) {
      dest = {};
      next.set(move.to, dest);
    }
    if (!Object.hasOwn(dest, move.id)) {
      dest[move.id] = structuredClone(source[move.id]);
      dirty.add(move.to);
    }
    delete source[move.id];
    dirty.add(move.from);
  }
  const updates = [];
  const inserts = [];
  for (const treeId of [...dirty].sort()) {
    const moments = next.get(treeId) || {};
    if (rows.has(treeId)) updates.push({ treeId, moments });
    else inserts.push({ treeId, moments });
  }
  return { updates, inserts };
}
