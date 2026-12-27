// 4.1 백업과 5.1 기록 내보내기가 같이 쓰는 파일 모양.
// 작업 기록 옆에 선택 묶음 v5(트리 번호 → 그 트리의 tree-extras)를 둔다.
// 한도는 server/v5-tree-extras-service.js 의 V5_TREE_EXTRAS_LIMITS 와 같다.
import { newId, validateState } from './domain.mjs';

export const BACKUP_LIMITS = Object.freeze({
  extraBytes: 512 * 1024,
  looksChars: 120000,
  playChars: 20000,
  looseItems: 200,
  memoChars: 2000,
  momentEntries: 1000,
  importTrees: 200,
  importBytes: 1024 * 1024
});

const TREE_ID = /^[A-Za-z0-9_-]{1,80}$/;
const UNSAFE = new Set(['__proto__', 'constructor', 'prototype']);
const FILE_KEYS = ['skin', 'genre', 'anniversaryDate', 'stayMomentKey', 'kind', 'play', 'looks', 'loose', 'moments'];
const MOMENT_KEYS = ['start', 'hit', 'end', 'whole', 'out', 'memo', 'ticks', 'shape', 'feel', 'vertical', 'people', 'year', 'at', 'put'];
const IMPORT_HEADROOM = 2048;

const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

function isPlain(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function stripUnsafe(value) {
  if (Array.isArray(value)) return value.map(stripUnsafe);
  if (!isPlain(value)) return value;
  const out = {};
  for (const key of Object.keys(value)) {
    if (UNSAFE.has(key)) continue;
    out[key] = stripUnsafe(value[key]);
  }
  return out;
}

function fileRoot(value) {
  if (!isPlain(value)) return null;
  if (isPlain(value.state) && !own(value, 'version') && !own(value, 'trees')) return value.state;
  return value;
}

export function backupHasV5(value) {
  const root = fileRoot(value);
  return !!root && own(root, 'v5') && isPlain(root.v5);
}

export function readBackupDocument(value) {
  const root = fileRoot(value);
  if (!root || root.version !== 1 || !Array.isArray(root.trees)) return null;
  const out = { version: 1, trees: stripUnsafe(root.trees) };
  if (own(root, 'prefs')) out.prefs = stripUnsafe(root.prefs);
  if (own(root, 'trash')) out.trash = stripUnsafe(root.trash);
  return out;
}

function copyExtrasForFile(view) {
  if (!isPlain(view)) return null;
  const out = {};
  let any = false;
  for (const key of FILE_KEYS) {
    if (!own(view, key) || view[key] === undefined) continue;
    out[key] = stripUnsafe(view[key]);
    any = true;
  }
  return any ? out : null;
}

export function buildBackupFile(state, extrasByTree) {
  const src = isPlain(state) ? state : {};
  const out = {
    version: src.version === 1 ? 1 : src.version,
    trees: Array.isArray(src.trees) ? stripUnsafe(src.trees) : []
  };
  if (own(src, 'prefs') && src.prefs !== undefined) out.prefs = stripUnsafe(src.prefs);
  if (own(src, 'trash') && src.trash !== undefined) out.trash = stripUnsafe(src.trash);
  const extras = isPlain(extrasByTree) ? extrasByTree : {};
  const bundle = {};
  for (const tree of out.trees) {
    if (!tree || typeof tree.id !== 'string' || !own(extras, tree.id)) continue;
    const copied = copyExtrasForFile(extras[tree.id]);
    if (copied) bundle[tree.id] = copied;
  }
  if (Object.keys(bundle).length) out.v5 = bundle;
  return out;
}

export function fileContainsPrivateMemo(file) {
  const bundle = file && isPlain(file.v5) ? file.v5 : null;
  if (!bundle) return false;
  for (const key of Object.keys(bundle)) {
    const extras = bundle[key];
    if (!isPlain(extras)) continue;
    if (Array.isArray(extras.loose)) {
      for (const item of extras.loose) {
        if (item && typeof item.text === 'string' && item.text.trim()) return true;
      }
    }
    if (isPlain(extras.looks) && isPlain(extras.looks.dayNotes)) {
      for (const list of Object.values(extras.looks.dayNotes)) {
        if (Array.isArray(list) && list.some((note) => note && typeof note.t === 'string' && note.t.trim())) return true;
      }
    }
    if (!isPlain(extras.moments)) continue;
    for (const id of Object.keys(extras.moments)) {
      const moment = extras.moments[id];
      if (!isPlain(moment)) continue;
      if (typeof moment.memo === 'string' && moment.memo.trim()) return true;
      if (Array.isArray(moment.ticks) && moment.ticks.length > 0) return true;
    }
  }
  return false;
}

const MAX_RATE_WAITS = 30;
const MAX_WAIT_SECONDS = 120;

function headerRetryAfter(res) {
  const headers = res?.headers;
  if (!headers) return 0;
  const raw = typeof headers.get === 'function'
    ? headers.get('retry-after')
    : (headers['retry-after'] ?? headers['Retry-After']);
  const seconds = Number(String(raw ?? '').trim());
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  return Math.min(MAX_WAIT_SECONDS, Math.ceil(seconds));
}

async function statedWaitSeconds(res) {
  const fromHeader = headerRetryAfter(res);
  if (fromHeader) return fromHeader;
  if (!res || typeof res.json !== 'function') return 0;
  try {
    const body = await res.json();
    const seconds = Number(body?.error?.retryAfterSeconds);
    if (!Number.isFinite(seconds) || seconds <= 0) return 0;
    return Math.min(MAX_WAIT_SECONDS, Math.ceil(seconds));
  } catch {
    return 0;
  }
}

function delay(ms, signal) {
  return new Promise((resolve) => {
    if (signal?.aborted) { resolve(false); return; }
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearInterval(pulse);
      resolve(value);
    };
    const timer = setTimeout(() => finish(true), ms);
    const pulse = setInterval(() => { if (signal?.aborted) finish(false); }, 100);
  });
}

export async function loadOwnExtras(treeIds, request, options = {}) {
  const byTree = Object.create(null);
  let failed = 0;
  let stopped = false;
  let waits = 0;
  const ids = Array.isArray(treeIds) ? treeIds : [];
  const total = ids.length;
  const signal = options.signal;
  const tell = (done, waiting) => {
    if (typeof options.onProgress !== 'function') return;
    try { options.onProgress({ done, total, waiting: !!waiting }); } catch { /* 진행 표시가 깨져도 읽기는 이어 간다 */ }
  };
  let done = 0;
  tell(0, false);
  for (const id of ids) {
    if (signal?.aborted) { stopped = true; break; }
    if (typeof id !== 'string' || !id) { failed += 1; done += 1; tell(done, false); continue; }
    let stored = false;
    while (!stored && !stopped) {
      if (signal?.aborted) { stopped = true; break; }
      let res;
      try { res = await request(id); } catch { failed += 1; stored = true; break; }
      if (signal?.aborted) { stopped = true; break; }
      if (res && res.status === 429 && waits < MAX_RATE_WAITS) {
        const seconds = await statedWaitSeconds(res);
        if (seconds > 0) {
          waits += 1;
          tell(done, true);
          const keep = typeof options.wait === 'function'
            ? await options.wait(seconds * 1000, signal)
            : await delay(seconds * 1000, signal);
          if (keep === false || signal?.aborted) { stopped = true; break; }
          continue;
        }
      }
      if (!res || res.ok !== true) { failed += 1; stored = true; break; }
      try {
        const body = await res.json();
        if (!body || body.owner !== true) { failed += 1; stored = true; break; }
        byTree[id] = body.extras ?? null;
        stored = true;
      } catch {
        failed += 1;
        stored = true;
      }
    }
    if (stopped) break;
    done += 1;
    tell(done, false);
  }
  return { byTree, failed, stopped };
}

export function backupFileFromRead(state, loaded) {
  if (!loaded || loaded.stopped) return null;
  return buildBackupFile(state, loaded.byTree);
}

export async function fetchOwnExtras(treeIds, fetchImpl = globalThis.fetch, options = {}) {
  const impl = typeof fetchImpl === 'function' ? fetchImpl : globalThis.fetch;
  return loadOwnExtras(treeIds, async (id) => {
    const ask = () => impl('/api/v5/tree-extras?treeId=' + encodeURIComponent(id), {
      credentials: 'same-origin',
      headers: { accept: 'application/json' }
    });
    let res = await ask();
    if (res && res.status === 401) {
      const refreshed = await impl('/auth/refresh', { method: 'POST', credentials: 'same-origin' }).catch(() => null);
      if (refreshed && refreshed.ok) res = await ask();
    }
    return res;
  }, options);
}

function momentSignature(tree) {
  const byId = new Map((tree.moments || []).map((moment) => [moment.id, moment]));
  return (tree.moments || []).map((moment) => {
    const parent = moment.parentId ? byId.get(moment.parentId) : null;
    return [
      moment.createdAt || '',
      moment.title || '',
      moment.note || '',
      moment.date || '',
      moment.emotion || '',
      moment.url || '',
      moment.relation || '',
      parent ? parent.createdAt || '' : '',
      parent ? parent.title || '' : ''
    ].join('\u0001');
  });
}

function treeSignature(tree) {
  return JSON.stringify({
    title: tree.title || '',
    subject: tree.subject || '',
    createdAt: tree.createdAt || '',
    moments: momentSignature(tree)
  });
}

function pairMoments(fromTree, toTree) {
  const map = {};
  const count = Math.min(fromTree.moments.length, toTree.moments.length);
  for (let i = 0; i < count; i += 1) map[fromTree.moments[i].id] = toTree.moments[i].id;
  return map;
}

function stampBackup(tree) {
  return {
    ...tree,
    moments: tree.moments.map((moment) => (moment && moment.importedFrom ? moment : { ...moment, importedFrom: 'backup' }))
  };
}

function remapMapLayout(layout, idMap) {
  if (!isPlain(layout) || !isPlain(layout.views)) return layout;
  const views = {};
  for (const key of Object.keys(layout.views)) {
    if (UNSAFE.has(key)) continue;
    const block = layout.views[key];
    if (!isPlain(block)) { views[key] = block; continue; }
    const next = { ...block };
    if (isPlain(block.points)) next.points = remapIdKeyed(block.points, idMap);
    views[key] = next;
  }
  return { ...layout, views };
}

function remapWorkspaceTree(tree, idMap, treeId) {
  const moments = tree.moments.map((moment) => {
    const next = {
      ...moment,
      id: idMap[moment.id],
      parentId: moment.parentId == null ? null : idMap[moment.parentId],
      links: (Array.isArray(moment.links) ? moment.links : []).map((id) => idMap[id]).filter(Boolean),
      importedFrom: moment.importedFrom || 'backup'
    };
    if (moment.copiedFrom && idMap[moment.copiedFrom]) next.copiedFrom = idMap[moment.copiedFrom];
    if (moment.visitSource && idMap[moment.visitSource.momentId]) {
      next.visitSource = { ...moment.visitSource, momentId: idMap[moment.visitSource.momentId] };
    }
    return next;
  });
  const out = {
    ...tree,
    id: treeId,
    coverMomentId: tree.coverMomentId ? (idMap[tree.coverMomentId] || '') : (tree.coverMomentId || ''),
    moments
  };
  if (Array.isArray(tree.paths)) {
    out.paths = tree.paths.map((path) => ({
      ...path,
      id: newId(),
      momentIds: (Array.isArray(path.momentIds) ? path.momentIds : []).map((id) => idMap[id]).filter(Boolean)
    }));
  }
  if (tree.mapLayout) out.mapLayout = remapMapLayout(tree.mapLayout, idMap);
  return out;
}

export function adoptBackupTrees(current, incoming) {
  const base = isPlain(current) && current.version === 1 && Array.isArray(current.trees) ? current : { version: 1, trees: [], prefs: {} };
  const safe = validateState(incoming);
  const usedTrees = new Set(base.trees.map((tree) => tree.id));
  const usedMoments = new Set(base.trees.flatMap((tree) => (tree.moments || []).map((moment) => moment.id)));
  const signatures = new Map();
  for (const tree of base.trees) {
    const signature = treeSignature(tree);
    if (!signatures.has(signature)) signatures.set(signature, tree);
  }
  const added = [];
  const maps = [];
  for (const tree of safe.trees) {
    const match = signatures.get(treeSignature(tree));
    if (match) {
      maps.push({ from: tree.id, to: match.id, moments: pairMoments(tree, match), skipped: true });
      continue;
    }
    const treeFree = !usedTrees.has(tree.id);
    const momentsFree = tree.moments.every((moment) => !usedMoments.has(moment.id));
    if (treeFree && momentsFree) {
      const identity = {};
      for (const moment of tree.moments) identity[moment.id] = moment.id;
      const stamped = stampBackup(tree);
      added.push(stamped);
      usedTrees.add(stamped.id);
      for (const moment of stamped.moments) usedMoments.add(moment.id);
      maps.push({ from: tree.id, to: stamped.id, moments: identity, skipped: false });
      signatures.set(treeSignature(stamped), stamped);
      continue;
    }
    const idMap = {};
    for (const moment of tree.moments) idMap[moment.id] = newId();
    const treeId = newId();
    const remapped = remapWorkspaceTree(tree, idMap, treeId);
    added.push(remapped);
    usedTrees.add(treeId);
    for (const moment of remapped.moments) usedMoments.add(moment.id);
    maps.push({ from: tree.id, to: treeId, moments: idMap, skipped: false });
    signatures.set(treeSignature(remapped), remapped);
  }
  const empty = base.trees.length === 0;
  const merged = {
    version: 1,
    trees: [...base.trees, ...added],
    prefs: empty ? safe.prefs : base.prefs
  };
  if (empty) {
    if (safe.trash !== undefined) merged.trash = safe.trash;
  } else if (base.trash !== undefined) merged.trash = base.trash;
  return { state: validateState(merged), maps };
}

function remapId(id, map) {
  return typeof id === 'string' && own(map, id) ? map[id] : id;
}

function remapIdList(list, map) {
  return Array.isArray(list) ? list.map((id) => remapId(id, map)) : list;
}

function remapIdKeyed(obj, map) {
  if (!isPlain(obj)) return obj;
  const out = {};
  for (const key of Object.keys(obj)) {
    if (UNSAFE.has(key)) continue;
    const next = remapId(key, map);
    if (UNSAFE.has(next)) continue;
    out[next] = obj[key];
  }
  return out;
}

function remapCut(list, map) {
  if (!Array.isArray(list)) return list;
  return list.map((item) => {
    if (typeof item !== 'string') return item;
    const parts = item.split('>');
    if (parts.length !== 2) return item;
    return `${remapId(parts[0], map)}>${remapId(parts[1], map)}`;
  });
}

function remapTies(list, map) {
  if (!Array.isArray(list)) return list;
  return list.map((tie) => {
    if (!isPlain(tie)) return tie;
    const out = {};
    for (const key of Object.keys(tie)) {
      if (UNSAFE.has(key)) continue;
      out[key] = key === 'a' || key === 'b' ? remapId(tie[key], map) : tie[key];
    }
    return out;
  });
}

function remapLooks(looks, map) {
  if (!isPlain(looks)) return {};
  const out = {};
  for (const key of Object.keys(looks)) {
    if (UNSAFE.has(key)) continue;
    out[key] = looks[key];
  }
  if (Array.isArray(looks.shown)) out.shown = remapIdList(looks.shown, map);
  if (Array.isArray(looks.shownFrom)) out.shownFrom = remapIdList(looks.shownFrom, map);
  for (const key of ['fold', 'pins', 'spots', 'kinds', 'points']) {
    if (isPlain(looks[key])) out[key] = remapIdKeyed(looks[key], map);
  }
  if (isPlain(looks.board)) {
    const board = {};
    for (const key of Object.keys(looks.board)) {
      if (UNSAFE.has(key)) continue;
      board[key] = looks.board[key];
    }
    if (isPlain(looks.board.spots)) board.spots = remapIdKeyed(looks.board.spots, map);
    if (isPlain(looks.board.pins)) board.pins = remapIdKeyed(looks.board.pins, map);
    if (isPlain(looks.board.kinds)) board.kinds = remapIdKeyed(looks.board.kinds, map);
    if (Array.isArray(looks.board.ties)) board.ties = remapTies(looks.board.ties, map);
    if (Array.isArray(looks.board.cut)) board.cut = remapCut(looks.board.cut, map);
    out.board = board;
  }
  return out;
}

function remapLoose(list, map) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const item of list) {
    if (!isPlain(item)) continue;
    const next = {};
    if (typeof item.memoKey === 'string') next.memoKey = item.memoKey;
    if (typeof item.text === 'string') next.text = item.text;
    if (typeof item.from === 'string') next.from = remapId(item.from, map);
    out.push(next);
  }
  return out;
}

function remapMoments(moments, map) {
  if (!isPlain(moments)) return {};
  const out = {};
  for (const key of Object.keys(moments)) {
    if (UNSAFE.has(key) || !isPlain(moments[key])) continue;
    const nextKey = remapId(key, map);
    if (UNSAFE.has(nextKey)) continue;
    const entry = {};
    for (const field of MOMENT_KEYS) {
      if (own(moments[key], field)) entry[field] = moments[key][field];
    }
    out[nextKey] = entry;
  }
  return out;
}

function remapOne(raw, map) {
  if (!isPlain(raw)) return null;
  const out = {};
  for (const key of FILE_KEYS) {
    if (!own(raw, key) || raw[key] === undefined) continue;
    out[key] = raw[key];
  }
  if (typeof out.stayMomentKey === 'string') out.stayMomentKey = remapId(out.stayMomentKey, map);
  if (out.looks) out.looks = remapLooks(out.looks, map);
  if (out.loose) out.loose = remapLoose(out.loose, map);
  if (out.moments) out.moments = remapMoments(out.moments, map);
  return out;
}

export function readV5Bundle(value) {
  const root = fileRoot(value);
  if (!root || !own(root, 'v5') || !isPlain(root.v5)) return {};
  const out = {};
  for (const key of Object.keys(root.v5)) {
    if (UNSAFE.has(key) || !TREE_ID.test(key)) continue;
    const raw = root.v5[key];
    if (!isPlain(raw)) continue;
    const copied = remapOne(stripUnsafe(raw), {});
    if (copied) out[key] = copied;
  }
  return out;
}

export function remapV5Bundle(bundle, maps) {
  const out = {};
  const byFrom = new Map((Array.isArray(maps) ? maps : []).map((item) => [item.from, item]));
  if (!isPlain(bundle)) return out;
  for (const key of Object.keys(bundle)) {
    if (UNSAFE.has(key)) continue;
    const found = byFrom.get(key);
    const to = found ? found.to : key;
    if (!TREE_ID.test(to) || UNSAFE.has(to)) continue;
    const map = found && isPlain(found.moments) ? found.moments : {};
    const remapped = remapOne(bundle[key], map);
    if (remapped) out[to] = remapped;
  }
  return out;
}

function byteLength(value) {
  return new TextEncoder().encode(JSON.stringify(value)).length;
}

function extrasWouldFail(raw, momentIds) {
  if (!isPlain(raw)) return true;
  if (own(raw, 'looks')) {
    if (!isPlain(raw.looks) || JSON.stringify(raw.looks).length > BACKUP_LIMITS.looksChars) return true;
  }
  if (own(raw, 'play') && raw.play != null) {
    if (!isPlain(raw.play) || JSON.stringify(raw.play).length > BACKUP_LIMITS.playChars) return true;
  }
  if (own(raw, 'loose')) {
    if (!Array.isArray(raw.loose) || raw.loose.length > BACKUP_LIMITS.looseItems) return true;
  }
  if (own(raw, 'moments')) {
    if (!isPlain(raw.moments)) return true;
    const keys = Object.keys(raw.moments);
    if (keys.length > BACKUP_LIMITS.momentEntries) return true;
    for (const key of keys) {
      if (!TREE_ID.test(key) || !momentIds.has(key)) return true;
      const value = raw.moments[key];
      if (value !== null && !isPlain(value)) return true;
    }
  }
  if (typeof raw.stayMomentKey === 'string' && raw.stayMomentKey && !momentIds.has(raw.stayMomentKey)) return true;
  const extra = {
    kind: raw.kind || 'basic',
    looks: isPlain(raw.looks) ? raw.looks : {},
    loose: Array.isArray(raw.loose) ? raw.loose : [],
    moments: isPlain(raw.moments) ? raw.moments : {}
  };
  if (raw.play) extra.play = raw.play;
  return byteLength(extra) > BACKUP_LIMITS.extraBytes;
}

export function prepareExtrasImport(bundle, state) {
  const trees = {};
  const invalid = [];
  const momentIds = new Map();
  for (const tree of (state && Array.isArray(state.trees) ? state.trees : [])) {
    if (tree && typeof tree.id === 'string') {
      momentIds.set(tree.id, new Set((tree.moments || []).map((moment) => moment && moment.id).filter((id) => typeof id === 'string')));
    }
  }
  for (const [treeId, raw] of Object.entries(isPlain(bundle) ? bundle : {})) {
    if (!momentIds.has(treeId) || extrasWouldFail(raw, momentIds.get(treeId))) {
      invalid.push(treeId);
      continue;
    }
    const clean = {};
    for (const key of FILE_KEYS) {
      if (isPlain(raw) && own(raw, key) && raw[key] !== undefined) clean[key] = raw[key];
    }
    trees[treeId] = clean;
  }
  return { trees, invalid };
}

export function chunkExtrasPayloads(treesById) {
  const chunks = [];
  const invalid = [];
  const entries = Object.entries(isPlain(treesById) ? treesById : {});
  let current = {};
  let count = 0;
  const sizeOf = (trees) => byteLength({ trees });
  for (const [id, value] of entries) {
    const alone = { [id]: value };
    if (sizeOf(alone) > BACKUP_LIMITS.importBytes - IMPORT_HEADROOM) {
      invalid.push(id);
      continue;
    }
    const next = { ...current, [id]: value };
    if (count > 0 && (count + 1 > BACKUP_LIMITS.importTrees || sizeOf(next) > BACKUP_LIMITS.importBytes - IMPORT_HEADROOM)) {
      chunks.push(current);
      current = alone;
      count = 1;
    } else {
      current = next;
      count += 1;
    }
  }
  if (count) chunks.push(current);
  return { chunks, invalid };
}

export async function importExtrasChunks(chunks, post) {
  const out = { imported: 0, skipped: 0, ignored: 0, invalid: 0, stopped: false, done: 0 };
  for (const trees of (Array.isArray(chunks) ? chunks : [])) {
    let res;
    try { res = await post(trees); } catch { out.stopped = true; break; }
    if (!res || res.ok !== true) { out.stopped = true; break; }
    let body;
    try { body = await res.json(); } catch { out.stopped = true; break; }
    for (const name of ['imported', 'skipped', 'ignored', 'invalid']) {
      out[name] += Array.isArray(body?.[name]) ? body[name].length : 0;
    }
    out.done += 1;
  }
  return out;
}
