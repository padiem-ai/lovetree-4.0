// #3135 세 판이 함께 쓰는 흐름 모듈. 부르는 줄은 각 첫 화면의 script 한 줄이다.
// 브라우저에만 둔다. 서버에는 사람별 값·토큰을 보내지 않는다.
const SHARE_ID = /^[A-Za-z0-9_-]{20,64}$/;
export const FLOW_KEYS = Object.freeze({
  day: 'lt.flow.day',
  share: 'lt.flow.share',
  sent: 'lt.flow.sent',
  open: 'lt.flow.open',
  signup: 'lt.flow.signup',
  play: 'lt.flow.play'
});

function koreaDay(at) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(at instanceof Date ? at : new Date(at));
}

function civilAge(day, today) {
  const from = Date.parse(`${day}T00:00:00Z`);
  const to = Date.parse(`${today}T00:00:00Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return 0;
  return Math.round((to - from) / 86400000);
}

function surfaceOf(loc) {
  const path = String(loc?.pathname || '');
  if (path === '/v51' || path.startsWith('/v51/')) return 'v51';
  if (path === '/v5' || path.startsWith('/v5/')) return 'v5';
  if (path === '/v41' || path.startsWith('/v41/')) return 'v41';
  return '';
}

function routeOf(loc, surface) {
  if (surface !== 'v5' && surface !== 'v51') return '';
  const path = String(loc?.pathname || '');
  return path.replace(/^\/(?:v5|v51)(?=\/|$)/, '') || '/';
}

function hashShare(loc) {
  const path = String(loc?.hash || '').replace(/^#/, '').split('?')[0];
  const parts = path.split('/');
  if (parts[0] !== 'share' && parts[0] !== 'visit') return '';
  let id = '';
  try { id = decodeURIComponent(parts[1] || ''); } catch { id = ''; }
  return SHARE_ID.test(id) ? id : '';
}

function queryShare(loc) {
  const raw = String(loc?.search || '');
  const id = new URLSearchParams(raw.startsWith('?') ? raw.slice(1) : raw).get('t') || '';
  return SHARE_ID.test(id) ? id : '';
}

export function createShareFlow({
  location = globalThis.location,
  storage = globalThis.localStorage,
  fetchImpl = globalThis.fetch,
  now = () => Date.now(),
  documentRef = globalThis.document,
  historyRef = globalThis.history,
  readTreeMine = null,
  readResult = null,
  readMember = null,
  readPlayDone = null,
  watch = true
} = {}) {
  const read = (key) => { try { return storage?.getItem(key) ?? null; } catch { return null; } };
  const write = (key, value) => { try { storage?.setItem(key, value); } catch { /* 저장이 막혀도 화면은 그대로 */ } };
  const remove = (key) => { try { storage?.removeItem(key); } catch { /* 같음 */ } };

  function treeIsMine() {
    if (typeof readTreeMine === 'function') return readTreeMine();
    try {
      const tree = globalThis.TreePage?.tree;
      if (!tree) return null;
      return tree.mine === true;
    } catch { return null; }
  }

  function resultOf() {
    if (typeof readResult === 'function') return readResult();
    try {
      const value = globalThis.Store?.result?.();
      if (!value || typeof value !== 'object') return null;
      const clientKey = typeof value.clientKey === 'string' ? value.clientKey : '';
      const shareId = typeof value.sourceShareId === 'string' && SHARE_ID.test(value.sourceShareId) ? value.sourceShareId : '';
      return clientKey ? { clientKey, shareId } : null;
    } catch { return null; }
  }

  function memberOf(surface) {
    if (typeof readMember === 'function') return readMember(surface) === true;
    try {
      if (surface === 'v41') return documentRef?.body?.dataset?.member === 'in';
      const nick = globalThis.Store?.nick;
      return typeof nick === 'string' && nick.length > 0;
    } catch { return false; }
  }

  function bookDone() {
    if (typeof readPlayDone === 'function') return readPlayDone() === true;
    try {
      const frame = documentRef?.getElementById?.('view');
      const done = frame?.contentDocument?.getElementById?.('pbDone');
      return !!done && done.hidden === false;
    } catch { return false; }
  }

  function send(surface, step, shareId) {
    try {
      if (!surface || typeof fetchImpl !== 'function') return;
      const body = JSON.stringify({ surface, step, audience: memberOf(surface) ? 'member' : 'guest', shareId: shareId || '' });
      let signal;
      let timer = null;
      try {
        const ctrl = new AbortController();
        signal = ctrl.signal;
        timer = setTimeout(() => { try { ctrl.abort(); } catch { /* 중단 실패도 무시 */ } }, 4000);
      } catch { signal = undefined; }
      Promise.resolve(fetchImpl('/api/share-flow', {
        method: 'POST',
        credentials: 'same-origin',
        keepalive: true,
        headers: { 'content-type': 'application/json' },
        body,
        ...(signal ? { signal } : {})
      })).catch(() => {}).finally(() => { if (timer) clearTimeout(timer); });
    } catch { /* 길이 실패가 화면을 멈추지 않는다 */ }
  }

  function wipe() {
    for (const key of Object.values(FLOW_KEYS)) remove(key);
  }

  function scan() {
    try {
      const today = koreaDay(now());
      const loc = location;
      const surface = surfaceOf(loc);
      const stamp = read(FLOW_KEYS.day) || read(FLOW_KEYS.sent);
      if (stamp && /^\d{4}-\d{2}-\d{2}$/.test(stamp) && civilAge(stamp, today) >= 30) wipe();
      const arrived = read(FLOW_KEYS.day);
      if (arrived && !read(FLOW_KEYS.sent) && civilAge(arrived, today) >= 7 && civilAge(arrived, today) < 30) {
        const shareId = read(FLOW_KEYS.share) || '';
        remove(FLOW_KEYS.day);
        remove(FLOW_KEYS.share);
        write(FLOW_KEYS.sent, arrived);
        if (surface && shareId) send(surface, 'return_7d', shareId);
      }
      if (!surface) return;
      const route = routeOf(loc, surface);
      let openId = '';
      if (surface === 'v41') openId = hashShare(loc);
      else if (route === '/tree') {
        const id = queryShare(loc);
        if (id && treeIsMine() === false) openId = id;
      }
      if (openId) {
        const raw = read(FLOW_KEYS.open) || '';
        const [day, list] = raw.split('|');
        const seen = new Set(day === today ? String(list || '').split(',').filter(Boolean) : []);
        const token = `${surface}:${openId}`;
        if (!seen.has(token)) {
          seen.add(token);
          write(FLOW_KEYS.open, `${today}|${[...seen].join(',')}`);
          if (!read(FLOW_KEYS.day) && !read(FLOW_KEYS.sent)) {
            write(FLOW_KEYS.day, today);
            write(FLOW_KEYS.share, openId);
          }
          send(surface, 'open', openId);
        }
      }
      const notedToday = read(FLOW_KEYS.day) === today ? (read(FLOW_KEYS.share) || '') : '';
      const playShare = (explicit) => (explicit && SHARE_ID.test(explicit) ? explicit : (SHARE_ID.test(notedToday) ? notedToday : ''));
      if (surface === 'v41') {
        if (bookDone()) {
          if (read(FLOW_KEYS.play) !== 'book') {
            const shareId = playShare(hashShare(loc));
            write(FLOW_KEYS.play, 'book');
            if (shareId) send(surface, 'play_done', shareId);
          }
        } else if (read(FLOW_KEYS.play) === 'book') write(FLOW_KEYS.play, '');
      } else if (route === '/result') {
        const result = resultOf();
        if (result && read(FLOW_KEYS.play) !== result.clientKey) {
          const shareId = playShare(result.shareId);
          write(FLOW_KEYS.play, result.clientKey);
          if (shareId) send(surface, 'play_done', shareId);
        }
      }
      const firstShare = read(FLOW_KEYS.share);
      if (firstShare && memberOf(surface) && read(FLOW_KEYS.signup) !== '1') {
        write(FLOW_KEYS.signup, '1');
        send(surface, 'signup', firstShare);
      }
    } catch { /* 저장·읽기 실패가 화면을 멈추지 않는다 */ }
  }

  // 5·5.1 의 일반 화면은 열기·놀이 끝과 무관하다. 날짜 계산과 뒤 검사를 하지 않아 첫 그림을 늦추지 않는다.
  function flowStored() {
    try {
      return !!(storage && (storage.getItem(FLOW_KEYS.day) || storage.getItem(FLOW_KEYS.sent) || storage.getItem(FLOW_KEYS.share)));
    } catch { return false; }
  }

  function mayCount(loc) {
    const surface = surfaceOf(loc);
    if (surface === 'v41') return true;
    if (surface !== 'v5' && surface !== 'v51') return false;
    const route = routeOf(loc, surface);
    if (route === '/tree' || route === '/result') return true;
    return flowStored();
  }

  function schedule() {
    if (!mayCount(location)) return;
    scan();
    if (!watch || typeof setTimeout !== 'function') return;
    setTimeout(() => { try { scan(); } catch { /* 무시 */ } }, 400);
    setTimeout(() => { try { scan(); } catch { /* 무시 */ } }, 1200);
  }

  function start() {
    try {
      const hist = historyRef;
      if (hist && typeof hist.pushState === 'function' && !hist.__ltFlow) {
        for (const name of ['pushState', 'replaceState']) {
          const orig = hist[name];
          if (typeof orig !== 'function') continue;
          hist[name] = function shareFlowHistory(...args) {
            const out = orig.apply(this, args);
            schedule();
            return out;
          };
        }
        try { hist.__ltFlow = true; } catch { /* 표시를 못 남겨도 감싸기는 한 번 */ }
      }
      const view = documentRef?.defaultView;
      if (view?.addEventListener) {
        for (const type of ['hashchange', 'popstate', 'pageshow']) view.addEventListener(type, schedule);
      }
    } catch { /* 갈고리가 없어도 지금 화면은 한 번 본다 */ }
    schedule();
  }

  return { scan, start };
}

if (typeof document !== 'undefined') {
  try {
    const flow = createShareFlow();
    globalThis.ltShareFlow = flow;
    flow.start();
  } catch { /* 모듈이 죽어도 화면은 연다 */ }
}
