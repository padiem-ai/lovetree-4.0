import { randomUUID } from 'node:crypto';
import { MAX_LINKS, validateState, validateTrash } from '../public/v41/domain.mjs';
import { ApiError } from './errors.js';

const MAX_TRASH_BYTES = 16 * 1024 * 1024;
// 한 건당 상한(#2703 1단계 결정): 새로 휴지통에 넣는 항목은 4 MiB 이하여야 하고,
// 넘으면 그 삭제를 막아 알린다. 이미 들어 있는 항목의 전체 보관 한도(16 MiB)는 그대로라
// 기존에 들어 있던 큰 항목도 되살릴 수 있다.
export const MAX_TRASH_ITEM_BYTES = 4 * 1024 * 1024;
const TRASH_AGE = 30 * 86400000;

export function trashEntryBytes(entry) {
  return Buffer.byteLength(JSON.stringify(entry), 'utf8');
}

// 새 항목만 검사한다. 이미 휴지통에 있는 항목은 이 검사의 대상이 아니다.
export function assertTrashItemsWithinLimit(entries) {
  for (const entry of entries) {
    if (trashEntryBytes(entry) > MAX_TRASH_ITEM_BYTES) {
      throw new ApiError(413, 'trash_item_too_large', '삭제할 항목이 너무 커서 최근 삭제에 넣을 수 없어요. 지우지 않았어요.');
    }
  }
}

export function storedTrash(doc) {
  if (!doc || !Object.hasOwn(doc, 'trash')) return [];
  if (!Array.isArray(doc.trash)) throw new ApiError(500, 'stored_document_invalid', '보관된 기록을 읽을 수 없어요.');
  return doc.trash;
}

export function retainTrash(entries, now) {
  const live = [];
  let total = 2; // square brackets
  for (const entry of entries) {
    const time = typeof entry?.deletedAt === 'string' ? Date.parse(entry.deletedAt) : NaN;
    if (!Number.isFinite(time) || time <= now - TRASH_AGE) continue;
    const bytes = trashEntryBytes(entry);
    total += bytes + (live.length ? 1 : 0);
    live.push({ entry, time, index: live.length, bytes });
  }
  if (total <= MAX_TRASH_BYTES) return live.length === entries.length ? entries : live.map(({ entry }) => entry);
  // Every eviction except the final item removes one comma.
  const sorted = [...live].sort((a, b) => a.time - b.time || a.index - b.index);
  const evicted = new Set();
  for (const item of sorted) {
    if (total <= MAX_TRASH_BYTES) break;
    evicted.add(item.index);
    total -= item.bytes + (evicted.size < live.length ? 1 : 0);
  }
  return live.filter(({ index }) => !evicted.has(index)).map(({ entry }) => entry);
}

export function readableTrash(entries, now) {
  const ids = new Set();
  return retainTrash(entries, now).filter(entry => {
    if (ids.has(entry.id)) return false;
    try { validateTrash([entry]); } catch { return false; }
    ids.add(entry.id);
    return true;
  });
}

const insertAt = (items, index, item) => {
  const result = [...items];
  result.splice(index, 0, item);
  return result;
};

// A tree removed in the same request as a cross-tree move must not contain a second copy of the moved moment.
function withoutMoved(tree, keep) {
  if (keep.size === tree.moments.length) return tree;
  const root = tree.moments.find(m => m.parentId === null && keep.has(m.id)) ?? tree.moments.find(m => keep.has(m.id));
  const parents = new Map(tree.moments.map(m => [m.id, m.parentId]));
  const nearest = new Map();
  function retainedParent(id) {
    const skipped = [];
    while (id !== null && !keep.has(id) && !nearest.has(id)) {
      skipped.push(id);
      id = parents.get(id) ?? null;
    }
    const found = nearest.has(id) ? nearest.get(id) : id;
    for (const child of skipped) nearest.set(child, found);
    return found;
  }
  return { ...tree,
    coverMomentId: keep.has(tree.coverMomentId) ? tree.coverMomentId : '',
    moments: tree.moments.filter(m => keep.has(m.id)).map(m => {
      const parentId = m.id === root.id ? null : retainedParent(m.parentId) ?? root.id;
      return { ...m, parentId, relation: parentId === m.parentId ? m.relation : '', links: m.links.filter(id => keep.has(id)) };
    }),
    ...(tree.paths ? { paths: tree.paths.map(path => ({ ...path, momentIds: path.momentIds.filter(id => keep.has(id)) })).filter(path => path.momentIds.length) } : {})
  };
}

function momentRecords(tree, next, treeIndex, deletedIds) {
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

export function inferredTrash(before, after, now, makeId = randomUUID) {
  if (!before?.trees.length) return [];
  const nextTrees = new Map(after.trees.map(tree => [tree.id, tree]));
  // IDs are unique per tree, not per workspace. Reserve same-tree matches first, then match moves by multiplicity.
  const moved = new Map();
  const missing = new Map();
  const previous = new Map(before.trees.map(tree => [tree.id, new Set(tree.moments.map(m => m.id))]));
  for (const tree of after.trees) for (const m of tree.moments) {
    if (!previous.get(tree.id)?.has(m.id)) moved.set(m.id, (moved.get(m.id) ?? 0) + 1);
  }
  for (const tree of before.trees) {
    const nextIds = new Set(nextTrees.get(tree.id)?.moments.map(m => m.id));
    missing.set(tree.id, tree.moments.filter(m => !nextIds.has(m.id)));
  }
  const deletedAt = new Date(now).toISOString();
  const entries = [];
  for (const [index, tree] of before.trees.entries()) {
    const gone = new Set();
    for (const m of missing.get(tree.id)) {
      if (moved.get(m.id) > 0) moved.set(m.id, moved.get(m.id) - 1);
      else gone.add(m.id);
    }
    const next = nextTrees.get(tree.id);
    if (!next) entries.push({ kind: 'tree', title: tree.title, tree: withoutMoved(tree, gone), index });
    else {
      if (gone.size) entries.push(...momentRecords(tree, next, index, gone));
      // 길이 사라진 것도 삭제다: 트리가 살아 있을 때만 길 항목을 따로 보관한다(트리째 지우면 트리 원본에 길이 포함된다).
      const livePathIds = new Set((next.paths ?? []).map(path => path.id));
      const { moments: _moments, paths: _paths, ...shell } = tree;
      for (const [pathIndex, path] of (tree.paths ?? []).entries()) {
        if (!livePathIds.has(path.id)) {
          entries.push({ kind: 'path', treeId: tree.id, treeIndex: index, tree: shell, title: path.title ?? '', pathId: path.id, path: { ...path }, index: pathIndex });
        }
      }
    }
  }
  return entries.map(entry => ({ id: makeId(), deletedAt, ...entry }));
}

const conflict = () => new ApiError(409, 'trash_restore_conflict', '같은 기록이 이미 있거나 복구할 자리가 없어요.');
const targetMissing = () => new ApiError(404, 'trash_not_found', '지운 항목을 찾을 수 없어요.');

function legacyMomentRecord(entry) {
  const [before] = validateState({ version: 1, trees: [entry.before] }).trees;
  const [after] = validateState({ version: 1, trees: [entry.after] }).trees;
  const afterIds = new Set(after.moments.map(m => m.id));
  const missing = before.moments.filter(m => !afterIds.has(m.id));
  if (missing.length !== 1) return null;
  return { ...entry, ...momentRecords(before, after, Number.MAX_SAFE_INTEGER, new Set([missing[0].id]))[0] };
}

function restoreMoment(tree, entry, now) {
  const byId = new Map(tree.moments.map(m => [m.id, m]));
  const { moment } = entry;
  const root = tree.moments.find(m => m.parentId === null);
  const parentMissing = moment.parentId !== null && !byId.has(moment.parentId);
  const parentId = parentMissing ? root?.id ?? null : moment.parentId;
  const ancestors = new Set();
  for (let id = parentId; id != null && !ancestors.has(id); id = byId.get(id)?.parentId) ancestors.add(id);
  const children = new Map(entry.children.map(child => [child.id, child]));
  const linkedFrom = new Map(entry.linkedFrom.map(link => [link.id, link.index]));
  const newMoment = { ...moment, parentId, relation: parentMissing ? '' : moment.relation, links: moment.links.filter(id => byId.has(id)) };
  const current = tree.moments.map(m => {
    const child = children.get(m.id);
    if (child && !ancestors.has(m.id) && child.afterParentId === m.parentId && child.afterRelation === m.relation) {
      m = { ...m, parentId: moment.id, relation: child.relation };
    } else if (parentId === null && m.parentId === null) {
      m = { ...m, parentId: moment.id, relation: '' };
    }
    if (linkedFrom.has(m.id) && !m.links.includes(moment.id) && m.links.length < MAX_LINKS) {
      m = { ...m, links: insertAt(m.links, linkedFrom.get(m.id), moment.id) };
    }
    return m;
  });
  const paths = [...(tree.paths ?? [])];
  for (const membership of entry.paths) {
    const i = paths.findIndex(path => path.id === membership.id);
    if (i >= 0) {
      const path = paths[i];
      if (!path.momentIds.includes(moment.id)) paths[i] = { ...path, momentIds: insertAt(path.momentIds, membership.index, moment.id) };
    } else if (membership.path) {
      const path = { ...membership.path, momentIds: membership.path.momentIds.filter(id => id === moment.id || byId.has(id)) };
      paths.splice(membership.pathIndex, 0, path);
    }
  }
  return { tree: { ...tree, updatedAt: now,
    coverMomentId: tree.coverMomentId || (entry.tree.coverMomentId === moment.id ? moment.id : ''),
    moments: insertAt(current, parentMissing ? current.length : entry.index, newMoment),
    ...(paths.length || tree.paths ? { paths } : {}) }, parentMissing };
}

export function applyTrashAction({ trees, occupied, trash, action, now }) {
  const entry = trash.find(item => item?.id === action.id);
  if (!entry) throw targetMissing();
  let rest = trash.filter(item => item !== entry);
  if (action.kind === 'purge') return { trees, trash: rest };
  try { validateTrash([entry]); } catch { throw conflict(); }
  const hasTree = id => occupied.has(id) || trees.some(tree => tree.id === id);
  const momentIds = new Set(trees.flatMap(tree => tree.moments.map(m => m.id)));
  if (entry.kind === 'tree' && entry.tree) {
    if (hasTree(entry.tree.id) || entry.tree.moments.some(m => momentIds.has(m.id))) throw conflict();
    const tree = { ...entry.tree, inbox: !trees.some(t => t.inbox) && entry.tree.inbox };
    return { trees: insertAt(trees, entry.index, tree), trash: rest };
  }
  if (entry.kind === 'path' && entry.path) {
    let tree = trees.find(t => t.id === entry.treeId);
    let restoreNotice;
    if (!tree) {
      if (hasTree(entry.treeId)) throw conflict();
      // 순간 복구와 같이: 지워진 트리가 휴지통에 있으면 먼저 되살리고, 없으면 껍데기만 되살린 뒤 길을 넣는다.
      const tombstone = [...rest].reverse().find(item => item?.kind === 'tree' && item.tree?.id === entry.treeId);
      tree = tombstone?.tree ?? { ...entry.tree, moments: [], coverMomentId: '' };
      if (tree.moments.some(m => momentIds.has(m.id))) throw conflict();
      tree = { ...tree, inbox: !trees.some(t => t.inbox) && tree.inbox };
      trees = insertAt(trees, tombstone?.index ?? entry.treeIndex, tree);
      if (tombstone) rest = rest.filter(item => item !== tombstone);
      restoreNotice = 'tree_restored';
    }
    const paths = [...(tree.paths ?? [])];
    if (paths.some(path => path.id === entry.pathId)) throw conflict();
    const alive = new Set(tree.moments.map(m => m.id));
    const kept = entry.path.momentIds.filter(id => alive.has(id));
    if (kept.length !== entry.path.momentIds.length && !restoreNotice) restoreNotice = 'path_moments_missing';
    const restoredTree = { ...tree, updatedAt: new Date(now).toISOString(), paths: insertAt(paths, Math.min(entry.index, paths.length), { ...entry.path, momentIds: kept }) };
    return { trees: trees.map(t => t.id === entry.treeId ? restoredTree : t), trash: rest, ...(restoreNotice ? { restoreNotice } : {}) };
  }
  const record = entry.kind === 'moment' && (entry.moment ? entry : legacyMomentRecord(entry));
  if (!record) throw conflict();
  if (momentIds.has(record.momentId)) throw conflict();
  let tree = trees.find(t => t.id === record.treeId);
  let restoreNotice;
  if (!tree) {
    if (hasTree(record.treeId)) throw conflict();
    // Prefer the separately deleted tree. If already purged, restore only its shell and the requested moment.
    const tombstone = [...rest].reverse().find(item => item?.kind === 'tree' && item.tree?.id === record.treeId);
    tree = tombstone?.tree ?? { ...record.tree, moments: [], coverMomentId: '' };
    if (tree.moments.some(m => momentIds.has(m.id) || m.id === record.momentId)) throw conflict();
    tree = { ...tree, inbox: !trees.some(t => t.inbox) && tree.inbox };
    trees = insertAt(trees, tombstone?.index ?? record.treeIndex, tree);
    if (tombstone) rest = rest.filter(item => item !== tombstone);
    restoreNotice = 'tree_restored';
  }
  const restored = restoreMoment(tree, record, new Date(now).toISOString());
  if (restored.parentMissing && !restoreNotice) restoreNotice = 'parent_missing';
  return { trees: trees.map(t => t.id === record.treeId ? restored.tree : t), trash: rest, restoreNotice };
}
