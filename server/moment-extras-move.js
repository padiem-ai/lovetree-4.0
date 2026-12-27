// 작업 기록 저장에서 순간이 다른 트리로 옮겨졌는지 가리고, 그 순간의 5 값만 옮길 계획을 만든다.
// 순간 번호는 트리 안에서만 유일하다. 번호가 한 트리에서 빠지고 다른 트리에 생긴 것만으로는
// 삭제하고 같은 번호로 다시 만든 것과 가리지 못한다. 만든 시각까지 같을 때만 옮긴 것으로 본다.
// looseItems·memoChars 한도는 server/v5-tree-extras-service.js 와 같다.
const TREE_ID = /^[A-Za-z0-9_-]{1,80}$/;
const LOOSE_MOST = 200;
const MEMO_MOST = 2000;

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

function copyLoose(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    out.push({ memoKey: item.memoKey, text: item.text, from: item.from });
  }
  return out;
}

function readStored(value, present) {
  if (!present) return { moments: {}, memoOpen: false, loose: [], looks: {} };
  if (isPlain(value) && (typeof value.memoOpen === 'boolean' || Array.isArray(value.loose))) {
    return {
      moments: isPlain(value.moments) ? { ...value.moments } : {},
      memoOpen: value.memoOpen === true,
      loose: copyLoose(value.loose),
      looks: isPlain(value.looks) ? structuredClone(value.looks) : {}
    };
  }
  return { moments: isPlain(value) ? { ...value } : {}, memoOpen: false, loose: [], looks: {} };
}

function withoutPrivate(value) {
  const copy = structuredClone(value);
  delete copy.memo;
  delete copy.ticks;
  return copy;
}

function freshKey(loose, id) {
  const used = new Set(loose.map((item) => item && item.memoKey).filter((key) => typeof key === 'string'));
  if (!used.has(id)) return id;
  for (let n = 0; n < 1000; n += 1) {
    const key = (`k${n.toString(36)}${id}`).slice(0, 80);
    if (TREE_ID.test(key) && !used.has(key)) return key;
  }
  return '';
}

function parkMemo(home, id, text) {
  if (home.loose.some((item) => item && item.from === id && item.text === text)) return true;
  if (home.loose.length >= LOOSE_MOST) return false;
  const memoKey = freshKey(home.loose, id);
  if (!memoKey) return false;
  home.loose.push({ memoKey, text, from: id });
  home.looseDirty = true;
  return true;
}

// rows: 트리 번호 → { moments, memoOpen, loose }. 예전처럼 moments 객체만 있으면 메모는 닫힌 것으로 본다.
// 받는 트리에 그 번호가 이미 있으면 덮지 않는다.
// 원래 트리가 메모를 열지 않았고 받는 트리가 열었으면 메모와 ticks 는 받는 트리로 가지 않는다.
// 메모는 원래 트리의 loose 에 from 과 함께 남긴다. 원래 트리가 이 저장에서 사라지면 받는 트리의 loose 에 남긴다.
// 한도를 넘으면 메모를 버리지 않고 원래 순간 값에 그대로 둔다. 같은 글을 두 번 넣지 않는다.
// liveTreeIds 가 있으면 그 목록에 없는 원래 트리는 이 저장 뒤에 사라지는 트리로 본다.
// 원래 트리가 이 저장에서 사라지고 메모를 남길 곳이 없으면 계획은 거절만 돌려주고 아무것도 쓰지 않는다.
export function planMomentValueMoves(rows, moves, { liveTreeIds = null } = {}) {
  const next = new Map();
  const refused = [];
  const live = liveTreeIds instanceof Set ? liveTreeIds : Array.isArray(liveTreeIds) ? new Set(liveTreeIds) : null;
  const bag = (treeId) => {
    if (!next.has(treeId)) {
      const present = rows.has(treeId);
      const read = readStored(rows.get(treeId), present);
      next.set(treeId, { ...read, present, inserted: !present, dirty: false, looseDirty: false, looksDirty: false });
    }
    return next.get(treeId);
  };
  const list = (Array.isArray(moves) ? moves : []).filter((move) => move && move.from !== move.to
    && typeof move.id === 'string' && TREE_ID.test(move.id) && TREE_ID.test(move.from) && TREE_ID.test(move.to));
  list.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : a.to < b.to ? -1 : a.to > b.to ? 1 : 0));
  for (const move of list) {
    const source = bag(move.from);
    if (!source.present || !Object.hasOwn(source.moments, move.id) || !isPlain(source.moments[move.id])) continue;
    let dest = bag(move.to);
    if (!dest.present) {
      dest = { moments: {}, memoOpen: false, loose: [], looks: {}, present: true, inserted: true, dirty: false, looseDirty: false, looksDirty: false };
      next.set(move.to, dest);
    }
    const raw = source.moments[move.id];
    const strip = source.memoOpen !== true && dest.memoOpen === true;
    const text = typeof raw.memo === 'string' ? raw.memo : '';
    const keepable = text.trim().length > 0 && Array.from(text).length <= MEMO_MOST;
    const sourceLive = !live || live.has(move.from);
    let parked = false;
    if (strip && keepable) parked = parkMemo(sourceLive ? source : dest, move.id, text);
    if (strip && text.trim().length > 0 && !parked && !sourceLive) {
      refused.push({ from: move.from, to: move.to, id: move.id });
      continue;
    }
    const hold = strip && text.trim().length > 0 && !parked;
    if (!Object.hasOwn(dest.moments, move.id)) {
      dest.moments[move.id] = strip ? withoutPrivate(raw) : structuredClone(raw);
      dest.dirty = true;
    }
    if (!hold) {
      delete source.moments[move.id];
      source.dirty = true;
    }
    // #3379: 순간마다 고른 속마음 모양(looks.mv)도 그 순간을 따라간다. 받는 트리에 이미 있으면 덮지 않는다.
    if (isPlain(source.looks?.mv) && Object.hasOwn(source.looks.mv, move.id)) {
      const value = source.looks.mv[move.id];
      const destLooks = isPlain(dest.looks) ? dest.looks : {};
      const destMv = isPlain(destLooks.mv) ? { ...destLooks.mv } : {};
      if (!Object.hasOwn(destMv, move.id)) {
        destMv[move.id] = structuredClone(value);
        dest.looks = { ...destLooks, mv: destMv };
        dest.looksDirty = true;
      }
      const sourceLooks = isPlain(source.looks) ? source.looks : {};
      const sourceMv = isPlain(sourceLooks.mv) ? { ...sourceLooks.mv } : {};
      delete sourceMv[move.id];
      source.looks = { ...sourceLooks, mv: sourceMv };
      source.looksDirty = true;
    }
  }
  const updates = [];
  const inserts = [];
  for (const treeId of [...next.keys()].filter((id) => next.get(id).dirty || next.get(id).looseDirty || next.get(id).looksDirty).sort()) {
    const row = next.get(treeId);
    const loose = row.looseDirty ? row.loose : undefined;
    const hasLooks = isPlain(row.looks) && Object.keys(row.looks).length > 0;
    const looks = row.looksDirty && hasLooks ? row.looks : undefined;
    if (row.inserted) inserts.push({ treeId, moments: row.moments, ...(loose ? { loose } : {}), ...(hasLooks ? { looks: row.looks } : {}) });
    else updates.push({ treeId, moments: row.moments, ...(loose ? { loose } : {}), ...(looks ? { looks } : {}) });
  }
  if (refused.length) return { updates: [], inserts: [], refused };
  return { updates, inserts, refused };
}
