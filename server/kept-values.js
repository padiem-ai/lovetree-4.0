// #3115: 최근 삭제에 있는 동안 러브트리 5 의 값(메모·느낌·순서·모양·날짜 메모지·놀이 기록)을 지키는 규칙.
// 값은 있던 줄에 그대로 두고 읽을 때 가린다. 여기서는 '무엇을 아직 지켜야 하는가'와 '되돌린 순간의 차례'만 셈한다(저장하지 않는다).
import { storedTreesOf } from './workspace-stored.js';
import { retainTrash } from './workspace-trash.js';

const isPlain = value => !!value && typeof value === 'object' && !Array.isArray(value);
const isId = value => typeof value === 'string' && value !== '';
const idsOf = tree => (Array.isArray(tree?.moments) ? tree.moments : []).map(m => m?.id).filter(isId);
const YOUTUBE = /(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})(?![\w-])/;
const isVideo = moment => typeof moment?.url === 'string' && YOUTUBE.test(moment.url);

// 최근 삭제의 한 항목이 지키는 것. 읽을 수 없으면 null 이다.
function holdOf(entry) {
  if (!isPlain(entry) || typeof entry.deletedAt !== 'string' || !Number.isFinite(Date.parse(entry.deletedAt))) return null;
  if (entry.kind === 'tree') {
    if (!isId(entry.tree?.id) || !Array.isArray(entry.tree.moments)) return null;
    return { treeId: entry.tree.id, whole: true, moments: entry.tree.moments };
  }
  if (entry.kind === 'path') return isId(entry.treeId) ? { treeId: entry.treeId, whole: false, moments: [] } : null;
  if (entry.kind !== 'moment' || !isId(entry.treeId)) return null;
  if (isPlain(entry.moment) && isId(entry.moment.id)) return { treeId: entry.treeId, whole: false, moments: [entry.moment] };
  // 옛 모양: 앞뒤 트리를 통째로 들고 있다.
  if (!Array.isArray(entry.before?.moments) || !Array.isArray(entry.after?.moments)) return null;
  const left = new Set(idsOf(entry.after));
  return { treeId: entry.treeId, whole: false, moments: entry.before.moments.filter(m => isId(m?.id) && !left.has(m.id)) };
}

// 지금 문서와 최근 삭제가 지키는 것. 문서나 최근 삭제를 읽지 못하면 null — 부르는 쪽은 아무 값도 없애지 않는다.
// live: 트리 번호 → 살아 있는 순간 번호, trashed: 트리 번호 → { whole(트리째), moments: 순간 번호 → 만든 때 }, sealed: 읽지 못해 따로 둔 트리.
export function keptPlan(doc, now) {
  const trees = storedTreesOf(doc);
  if (!trees) return null;
  const trash = doc.trash === undefined ? [] : doc.trash;
  if (!Array.isArray(trash) || trash.some(entry => !holdOf(entry))) return null;
  const live = new Map(), trashed = new Map(), sealed = new Set(), liveMoments = new Set();
  for (const tree of trees) {
    if (!isId(tree?.id)) continue;
    if (!Array.isArray(tree.moments)) { sealed.add(tree.id); continue; }
    const ids = new Set(idsOf(tree));
    live.set(tree.id, ids);
    for (const id of ids) liveMoments.add(id);
  }
  for (const tree of Array.isArray(doc.quarantinedTrees) ? doc.quarantinedTrees : []) if (isId(tree?.id)) sealed.add(tree.id);
  for (const entry of retainTrash(trash, now)) {
    const hold = holdOf(entry);
    if (!hold.moments.length) continue;      // 순간을 모두 옮겨 비운 트리와 재생목록에는 지킬 값이 없다
    const had = trashed.get(hold.treeId) ?? { whole: false, moments: new Map() };
    had.whole ||= hold.whole;
    for (const m of hold.moments) if (isId(m?.id)) had.moments.set(m.id, m.createdAt);
    trashed.set(hold.treeId, had);
  }
  return {
    live, trashed, sealed, liveMoments,
    valueTrees: [...new Set([...live.keys(), ...sealed, ...trashed.keys()])],
    playTrees: [...new Set([...live.keys(), ...sealed, ...[...trashed].filter(([, hold]) => hold.whole).map(([id]) => id)])]
  };
}

// 한 줄의 순간 값 가운데 이제 없앨 것. 다른 트리로 옮겨 살아 있는 번호는 건드리지 않는다
// (옮길 때 메모를 둘 곳이 없으면 원래 줄에 남겨 두기 때문이다: moment-extras-move.js).
// bare: 트리는 완전히 삭제됐고 따로 삭제한 순간만 남았다 — 그 순간의 값 말고는 비운다.
export function spentValues(plan, row) {
  if (plan.sealed.has(row.treeId)) return null;
  const live = plan.live.get(row.treeId), hold = plan.trashed.get(row.treeId);
  if (!live && !hold) return null;
  const momentIds = row.momentIds.filter(id => !live?.has(id) && !hold?.moments.has(id) && !plan.liveMoments.has(id));
  const bare = !live && !hold.whole && !row.plain;
  const clearOrder = row.ordered && !hold;
  return momentIds.length || bare || clearOrder ? { momentIds, bare, clearOrder } : null;
}

// ---------- 보는 차례 ----------
// public/v5/server-api.js 의 walk·branched·shownMoments 와 같은 규칙이다.
export function walkIds(moments) {
  const kids = new Map(), out = [], seen = new Set();
  for (const m of moments) { const key = m.parentId ?? null; if (!kids.has(key)) kids.set(key, []); kids.get(key).push(m); }
  const stack = [...(kids.get(null) || [])].reverse();
  while (stack.length) { const m = stack.pop(); if (seen.has(m.id)) continue; seen.add(m.id); out.push(m); stack.push(...(kids.get(m.id) || []).slice().reverse()); }
  for (const m of moments) if (!seen.has(m.id)) out.push(m);
  return { all: out.map(m => m.id), base: out.filter(isVideo).map(m => m.id) };
}
function branched(moments) {
  const n = new Map();
  for (const m of moments) { const parent = m.parentId ?? null; n.set(parent, (n.get(parent) || 0) + 1); }
  return [...n.values()].some(count => count > 1);
}
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const listOf = value => Array.isArray(value) ? value.filter(isId) : [];
export function viewOrder(tree, looks) {
  const moments = (tree?.moments || []).filter(m => isId(m?.id)), { all, base } = walkIds(moments), shown = listOf(looks?.shown);
  if (!shown.length || !branched(moments) || (Array.isArray(looks.shownFrom) && !same(looks.shownFrom, base))) return all;
  const have = new Set(all), out = [...new Set(shown)].filter(id => have.has(id)), used = new Set(out);
  return [...out, ...all.filter(id => !used.has(id))];
}
// ref 에만 있는 번호를, ref 에서 바로 앞에 있던 것 다음에 끼운다.
function weave(line, ref) {
  const out = [...line], have = new Set(line);
  let before = null;
  for (const id of ref) {
    if (!have.has(id)) { out.splice(before === null ? 0 : out.indexOf(before) + 1, 0, id); have.add(id); }
    before = id;
  }
  return out;
}

const LOOKS_MOST = 120000;
// PostgreSQL 이 jsonb 를 글로 셀 때는 쉼표와 쌍점 뒤에 빈칸이 하나씩 붙는다. 표의 한도(1 MiB)를 넘지 않는지 넉넉히 잰다.
export const EXTRA_ROOM = 1048576;
export function storedBytes(extra) {
  const text = JSON.stringify(extra);
  return Buffer.byteLength(text, 'utf8') + (text.match(/[,:]/g)?.length ?? 0);
}

// 이 저장으로 순간이 최근 삭제에 들어가거나 되돌아온 트리들.
export function orderJobs(beforeDoc, afterDoc) {
  const was = Array.isArray(beforeDoc?.trash) ? beforeDoc.trash : [], now = Array.isArray(afterDoc?.trash) ? afterDoc.trash : [];
  if ((!was.length && !now.length) || !Array.isArray(beforeDoc?.trees)) return [];
  const known = new Set(was.map(entry => entry?.id)), touched = new Set();
  for (const entry of now) if (entry?.kind === 'moment' && !known.has(entry.id)) touched.add(entry.treeId);
  const waiting = new Map();
  for (const entry of was) {
    const hold = holdOf(entry);
    if (!hold || hold.whole) continue;
    const set = waiting.get(hold.treeId) ?? new Set();
    for (const m of hold.moments) set.add(m.id);
    waiting.set(hold.treeId, set);
  }
  const jobs = [];
  for (const after of afterDoc?.trees || []) {
    if (!isId(after?.id) || !Array.isArray(after.moments)) continue;
    const back = waiting.get(after.id);
    if (!touched.has(after.id) && !back) continue;
    // 순간을 되돌리며 트리까지 함께 살아났으면, 되돌리기 전 모습은 최근 삭제에 있던 트리다.
    const before = beforeDoc.trees.find(tree => tree?.id === after.id) ?? [...was].reverse().find(entry => entry?.kind === 'tree' && entry.tree?.id === after.id)?.tree;
    if (!Array.isArray(before?.moments)) continue;
    const had = new Set(idsOf(before)), returned = !!back && idsOf(after).some(id => back.has(id) && !had.has(id));
    if (!touched.has(after.id) && !returned) continue;
    const held = new Set(now.flatMap(entry => { const hold = holdOf(entry); return hold && !hold.whole && hold.treeId === after.id ? hold.moments.map(m => m.id) : []; }));
    jobs.push({ treeId: after.id, before, after, returned, held });
  }
  return jobs;
}

// 한 트리의 꾸미기(looks)에 적을 차례. 바꿀 것이 없으면 null.
// keptOrder 는 서버만 보는 칸이다: { ids: 최근 삭제에 있는 순간까지 넣은 보는 차례, from: 그때 문서의 차례 }. 화면과 공개 읽기에는 내보내지 않는다.
export function orderedLooks(looks, { before, after, returned, held }) {
  const mine = isPlain(looks) ? looks : {}, next = { ...mine };
  const had = before.moments.filter(m => isId(m?.id)), moments = after.moments.filter(m => isId(m?.id));
  const was = walkIds(had), { all, base } = walkIds(moments), alive = new Set(all);
  const kept = listOf(mine.keptOrder?.ids), view = viewOrder(before, mine);
  // 한 줄로 이어진 트리는 고른 차례를 보일 수 없다. 그 뒤로 문서의 차례가 그대로면 보이는 것 대신 지켜 둔 차례를 따른다.
  const forced = !branched(had) && kept.length > 0 && same(listOf(mine.keptOrder.from), was.all);
  const full = forced ? weave(kept, view) : weave(view, kept);
  // 삭제만 한 저장에서는 남은 순간의 차례가 문서에서 그대로일 때만 고른 차례를 잇는다(4.1 이 함께 바꾼 차례를 덮지 않게).
  if (branched(moments) && (returned || same(was.all.filter(id => alive.has(id)), all))) {
    const line = full.filter(id => alive.has(id)), used = new Set(line);
    line.push(...all.filter(id => !used.has(id)));
    if (!same(viewOrder(after, mine), line)) { next.shown = line; next.shownFrom = base; }
  }
  const ids = full.filter(id => alive.has(id) || held.has(id));
  if (ids.length > 1 && ids.some(id => !alive.has(id))) next.keptOrder = { ids, from: all }; else delete next.keptOrder;
  if (JSON.stringify(next).length > LOOKS_MOST || JSON.stringify(next) === JSON.stringify(mine)) return null;
  return next;
}

// ---------- 내보낼 때 ----------
// 남에게 보이는 꾸미기에서, 지금 트리에 없는 순간에 붙은 것을 뺀다.
export function publicLooks(looks, gone) {
  if (!isPlain(looks)) return {};
  const { keptOrder, ...out } = looks;
  const off = map => isPlain(map) ? Object.fromEntries(Object.entries(map).filter(([key]) => !gone.has(key))) : map;
  if ([...listOf(out.shown), ...listOf(out.shownFrom)].some(id => gone.has(id))) { delete out.shown; delete out.shownFrom; }
  for (const key of ['fold', 'pins', 'whys', 'mv']) if (key in out) out[key] = off(out[key]);
  if (isPlain(out.board)) {
    const board = { ...out.board };
    for (const key of ['spots', 'pins', 'kinds']) if (key in board) board[key] = off(board[key]);
    if (Array.isArray(board.ties)) board.ties = board.ties.filter(tie => !isPlain(tie) || (!gone.has(tie.a) && !gone.has(tie.b)));
    if (Array.isArray(board.cut)) board.cut = board.cut.filter(pair => typeof pair !== 'string' || !pair.split('>').some(id => gone.has(id)));
    out.board = board;
  }
  return out;
}
