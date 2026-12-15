const VIEWS = new Set(['home','shelf','tree','book','board','network','graph']); // graph: 그래프 보기(#627 3단계) — 지금은 주소(#my/graph)로만 연다
// #map 도 지도다 — 'network' 의 별칭(#book·#board·#graph 처럼 주소로 지도를 열게)
const VIEW_ALIASES = new Map([['map','network']]);
const VISIT_VIEWS = new Set(['shelf','tree','book','board','network']);
const POSITION_KEY = 'lovetree.v41.account-positions.v1';
const PENDING_KEY = 'lovetree.v41.pending-owner-route.v1';

const safe = value => {
  const text = typeof value === 'string' ? value.trim() : '';
  return text && text.length <= 256 && !/[\u0000-\u001f\u007f]/.test(text) ? text : null;
};
const viewName = value => {
  value = VIEW_ALIASES.get(value) || value;
  return VIEWS.has(value) ? value : 'home';
};
const rootMoment = tree => tree?.moments.find(moment => moment.parentId === null) || tree?.moments[0] || null;

export function parseSelectionRoute(hash = '') {
  const raw = String(hash).replace(/^#/, '');
  const [path, query = ''] = raw.split('?', 2);
  if (path.startsWith('my/')) {
    const treeId = safe(new URLSearchParams(query).get('tree'));
    const momentId = safe(new URLSearchParams(query).get('moment'));
    const detail = new URLSearchParams(query).get('detail') === '1';
    const reel = new URLSearchParams(query).get('reel') === '1';
    return {scope:'owner', view:viewName(path.slice(3)), treeId, momentId, ...(detail ? {detail:true} : {}), ...(reel ? {reel:true} : {}), explicit:true};
  }
  if (path.startsWith('share/')) {
    const parts = path.split('/');
    const reel = new URLSearchParams(query).get('reel') === '1';
    return {scope:'public', shareId:safe(parts[1]), view:viewName(parts[2] || 'book'), ...(reel ? {reel:true} : {}), explicit:true};
  }
  if (path.startsWith('visit/')) {
    const parts = path.split('/');
    // #1443 3단계(11-27 결정 6): 보기가 없는 #visit/<id>는 주인이 정한 첫 보기(openView)로 연다 — 빈 값을 넘긴다.
    const requested = VIEW_ALIASES.get(parts[2]) || parts[2] || '';
    const view = VISIT_VIEWS.has(requested) ? requested : requested ? 'book' : '';
    const reel = new URLSearchParams(query).get('reel') === '1';
    return {scope:'public', kind:'visit', shareId:safe(parts[1]), view, ...(reel ? {reel:true} : {}), explicit:true};
  }
  const screenReel = new URLSearchParams(query).get('reel') === '1';
  return {scope:'screen', view:viewName(path), treeId:null, momentId:null, ...(screenReel ? {reel:true} : {}), explicit:VIEWS.has(VIEW_ALIASES.get(path) || path)};
}

// A bare domain is an intentional visit to the landing page. A pending
// owner route only wins when returning from authentication.
export function memberStartupView(active, pending, saved, fallback='home') {
  if (active?.scope === 'owner') return viewName(active.view);
  if (active?.scope === 'screen' && active.explicit) return viewName(active.view);
  if (pending?.scope === 'owner') return viewName(pending.view);
  return active?.scope === 'screen' ? viewName(active.view) : viewName(saved?.view || fallback);
}

export function ownerSelectionRoute({view='home', treeId, momentId, detail=false} = {}) {
  const params = new URLSearchParams();
  const tree = safe(treeId), moment = safe(momentId);
  if (tree) params.set('tree', tree);
  if (moment) params.set('moment', moment);
  if (detail && moment) params.set('detail', '1');
  const query = params.toString();
  return `#my/${viewName(view)}${query ? `?${query}` : ''}`;
}

export function visitSelectionRoute(shareId, view) {
  const screen = viewName(view);
  return `#visit/${encodeURIComponent(shareId)}/${screen === 'network' ? 'map' : VISIT_VIEWS.has(screen) ? screen : 'book'}`;
}

// #1443 3단계: 방문 화면으로 들어가는 주소 한 벌. 보기를 비우면 주인이 정한 첫 보기, 순간을 주면 그 순간을 골라 연다.
export function visitEntryRoute(shareId, {view = '', momentId = '', reel = false} = {}) {
  const id = safe(shareId);
  if (!id) return '';
  const screen = VIEW_ALIASES.get(view) || view;
  const moment = safe(momentId);
  const query = [moment ? 'moment=' + encodeURIComponent(moment) : '', reel ? 'reel=1' : ''].filter(Boolean).join('&');
  return `#visit/${encodeURIComponent(id)}${VISIT_VIEWS.has(screen) ? '/' + (screen === 'network' ? 'map' : screen) : ''}${query ? '?' + query : ''}`;
}

export const isOwnerSelectionRoute = hash => parseSelectionRoute(hash).scope === 'owner';
export const isPublicSelectionRoute = hash => parseSelectionRoute(hash).scope === 'public';
export const isVisitSelectionRoute = hash => parseSelectionRoute(hash).kind === 'visit';

function readPositions(storage) {
  try {
    const value = JSON.parse(storage?.getItem(POSITION_KEY));
    return value?.version === 1 && Array.isArray(value.entries) ? value.entries : [];
  } catch { return []; }
}

export function accountPosition(storage, subject) {
  const id = safe(subject);
  if (!id) return null;
  const entry = readPositions(storage).find(item => item?.subject === id);
  if (!entry) return null;
  return {treeId:safe(entry.treeId), momentId:safe(entry.momentId), view:viewName(entry.view)};
}

export function rememberAccountPosition(storage, subject, position = {}) {
  const id = safe(subject), treeId = safe(position.treeId), momentId = safe(position.momentId);
  if (!id || !treeId || !momentId) return false;
  try {
    const entries = readPositions(storage).filter(item => item?.subject !== id).slice(-19);
    entries.push({subject:id, treeId, momentId, view:viewName(position.view)});
    storage.setItem(POSITION_KEY, JSON.stringify({version:1, entries}));
    return true;
  } catch { return false; }
}

export function resolveAccountPosition(trees = [], requested = {}, fallback = {}) {
  const wantedTree = safe(requested.treeId);
  const requestedTree = trees.find(tree => tree.id === wantedTree);
  const fallbackTree = trees.find(tree => tree.id === safe(fallback.treeId));
  const tree = requestedTree || fallbackTree || trees[0] || null;
  const requestedMoment = requestedTree?.moments.find(moment => moment.id === safe(requested.momentId));
  const fallbackMoment = tree?.moments.find(moment => moment.id === safe(fallback.momentId));
  const moment = requestedMoment || fallbackMoment || rootMoment(tree);
  return {
    position:{treeId:tree?.id || null, momentId:moment?.id || null,
      view:viewName(requested.view || fallback.view)},
    treeMissing:Boolean(wantedTree && !requestedTree),
    momentMissing:Boolean(requestedTree && safe(requested.momentId) && !requestedMoment)
  };
}

export function stashPendingOwnerRoute(storage, hash) {
  if (!isOwnerSelectionRoute(hash)) return false;
  try { storage.setItem(PENDING_KEY, String(hash)); return true; } catch { return false; }
}

export function pendingOwnerRoute(storage) {
  try {
    const route = parseSelectionRoute(storage.getItem(PENDING_KEY) || '');
    return route.scope === 'owner' ? route : null;
  } catch { return null; }
}

export function takePendingOwnerRoute(storage) {
  const route = pendingOwnerRoute(storage);
  try { storage.removeItem(PENDING_KEY); } catch {}
  return route;
}

export const selectionStorageKeys = Object.freeze({position:POSITION_KEY, pending:PENDING_KEY});
