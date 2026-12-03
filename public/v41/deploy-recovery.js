// #1535: recover a missing deployment chunk before the entry module can run.
// #1907: 열어 둔 화면이 새 배포를 알아채는 두 번째 길 — 문서에 적힌 자기 판 번호(meta lt-build-revision)를
// /v41/build-revision.json 과 견준다. 옛 해시 파일이 캐시에서 200으로 나와 오류가 없을 때(#1907 b)와
// 옛 셸에 새 안쪽 화면이 붙는 때(#1907 a)를 이 길이 잡는다. 다시 불러오기 전에는 셸이 맡긴 보관(keep)을 먼저 하고,
// 기기에 담지 못한 입력이 있으면 자동으로 다시 불러오지 않는다.
(function () {
  const key = 'lt41.deployRecovery.v1';
  // 새 판 번호로 한 번 다시 불러왔는데도 같은 옛 판이 오면(캐시 등) 같은 번호로 다시 되풀이하지 않는다.
  const revisionKey = 'lt41.deployRevision.v1';
  let host = window;
  try { if (top.location.origin === location.origin) host = top; } catch {}
  if (host !== window && host.LT41DeployRecovery) {
    window.LT41DeployRecovery = host.LT41DeployRecovery;
  } else {
    const SHA = /^[0-9a-f]{40}$/;
    // 열고 1분 안에는 판 번호를 묻지 않는다(방금 받은 문서다). 그 뒤로는 1분에 한 번까지만 묻는다.
    const CHECK_GAP_MS = 60000;
    // 화면을 옮긴 뒤 이 시간 안에 새 판을 알게 되면 그 이동의 끝으로 보고 바로 새 판으로 다시 연다.
    const NAVIGATION_WINDOW_MS = 5000;
    let recovering = false, leaving = false, waiting = '', staleSha = '', stuck = false;
    let checking = false, lastCheck = Date.now(), navigatedAt = 0;
    let keeper = null, teller = null;
    const store = () => { try { return host.sessionStorage; } catch { return null; } };
    const marker = () => { try { return store()?.getItem(key) ?? null; } catch { return null; } };
    const ownRevision = () => {
      try { return String(host.document.querySelector('meta[name="lt-build-revision"]')?.content || '').trim().toLowerCase(); }
      catch { return ''; }
    };
    // 셸이 맡긴 보관. 셸이 없으면(아직 못 떴거나 깨졌으면) 쓰던 입력도 없다.
    const keep = () => {
      if (!keeper) return { ok: true, kept: false };
      try { const held = keeper(); return held && typeof held.ok === 'boolean' ? held : { ok: false, kept: false }; }
      catch { return { ok: false, kept: false }; }
    };
    const tell = kind => { try { return !!teller?.(kind); } catch { return false; } };
    // 지금 실행 중인 일(주소 적기 등)이 끝난 뒤 다시 불러온다. 보관을 마친 다시 불러오기는 나가기 확인을 띄우지 않는다.
    const go = () => { leaving = true; host.setTimeout(() => host.location.reload(), 0); };
    // 보관을 마치면 새 판으로 다시 연다. 기기에 담지 못한 입력이 있으면 열지 않고 false.
    const reloadKept = reason => {
      const held = keep();
      if (!held.ok) return false;
      try {
        if (reason === 'chunk') store()?.setItem(key, '1');
        else if (SHA.test(staleSha)) store()?.setItem(revisionKey, staleSha);
      } catch { if (reason === 'chunk') return false; }
      go();
      return true;
    };
    // 사용자가 '다시 불러오기'를 눌렀다. 보관이 되면 바로, 안 되면 브라우저의 나가기 확인에 맡긴다.
    const reloadByUser = () => {
      if (leaving) return;
      if (reloadKept(waiting || 'revision')) return;
      host.location.reload();
    };
    const show = () => {
      const doc = host.document;
      if (!doc.body) { doc.addEventListener('DOMContentLoaded', show, { once: true }); return; }
      if (doc.getElementById('lt-deploy-recovery')) return;
      // #1940 21번: 검은 화면에 단추만 두지 않고 무슨 일인지(새 버전)와 다음에 할 일(다시 불러오기)을 상태 부품(.lt-state)으로 보인다.
      // 이 파일은 모듈이 아닌 일반 스크립트라 글을 state-notice.mjs 에서 가져오지 못한다 — 같은 모양·같은 클래스를 쓴다.
      // 옛 화면(새 배포 전에 열어 둔 탭)에는 부품 CSS 연결이 없으므로 없으면 붙인다.
      if (!doc.querySelector('link[href$="state-notice.css"]')) {
        const link = doc.createElement('link'); link.rel = 'stylesheet'; link.href = '/v41/state-notice.css';
        (doc.head || doc.documentElement).append(link);
      }
      const box = doc.createElement('div');
      box.id = 'lt-deploy-recovery'; box.setAttribute('role', 'alert');
      const card = doc.createElement('div'); card.className = 'lt-state'; card.dataset.kind = 'notice';
      const title = doc.createElement('p'); title.className = 'lt-state-title'; title.textContent = '새 버전이 나왔어요';
      const detail = doc.createElement('p'); detail.className = 'lt-state-detail'; detail.textContent = '화면을 새로 불러오면 새 모습으로 열려요.';
      const actions = doc.createElement('div'); actions.className = 'lt-state-actions';
      const button = doc.createElement('button');
      button.type = 'button'; button.className = 'primary'; button.textContent = '다시 불러오기';
      // #1907: 단추로 다시 불러올 때도 쓰던 내용을 먼저 기기에 담는다.
      button.addEventListener('click', reloadByUser);
      actions.append(button); card.append(title, detail, actions); box.append(card); doc.body.append(box);
    };
    const recover = () => {
      if (recovering || leaving || waiting === 'chunk') return;
      recovering = true;
      if (marker()) { show(); return; }
      // #1907: 기기에 담지 못한 입력이 있으면 지금 다시 불러오지 않는다 — 알리고, 다음 화면 이동이나 단추를 기다린다.
      if (!keep().ok) {
        recovering = false; waiting = 'chunk';
        if (!tell('unsaved')) show();
        return;
      }
      try { host.sessionStorage.setItem(key, '1'); }
      catch { show(); return; }
      go();
    };
    const stale = sha => {
      staleSha = sha;
      let tried = '';
      try { tried = store()?.getItem(revisionKey) || ''; } catch {}
      // 이 번호로 이미 한 번 다시 불러왔는데 또 옛 판이다 — 되풀이하지 않고 지금 화면을 그대로 둔다.
      stuck = tried === sha;
      if (stuck) return;
      if (Date.now() - navigatedAt < NAVIGATION_WINDOW_MS && reloadKept('revision')) return;
      waiting = waiting || 'revision';
      tell('stale');
    };
    const check = async ({ force = false } = {}) => {
      const own = ownRevision();
      if (!SHA.test(own) || staleSha || checking || leaving) return staleSha;
      if (!force && Date.now() - lastCheck < CHECK_GAP_MS) return '';
      checking = true; lastCheck = Date.now();
      try {
        const answer = await host.fetch('/v41/build-revision.json?at=' + Date.now(), { cache: 'no-store', credentials: 'same-origin' });
        const sha = answer.ok ? String((await answer.json())?.sha || '').trim().toLowerCase() : '';
        if (SHA.test(sha) && sha !== own) stale(sha);
      } catch { /* 연결이 없으면 다음 기회에 다시 묻는다 */ }
      finally { checking = false; }
      return staleSha;
    };
    // 셸이 안쪽 화면을 새로 열기 직전에 부른다. 새 판을 이미 알면 옛 셸에 새 화면을 붙이지 않고 다시 연다(참).
    const navigate = () => {
      navigatedAt = Date.now();
      if (leaving) return true;
      if (waiting && !stuck) {
        if (reloadKept(waiting)) return true;
        tell('unsaved');
        return false;
      }
      void check();
      return false;
    };
    // Reset only when the complete shell and its home frame have loaded successfully.
    // #1907: 첫 화면이 아닌 화면(서재·책·보드…)도 셸이 그 화면을 다 띄우면 부른다.
    const ready = () => {
      if (!recovering) { try { store()?.removeItem(key); } catch {} }
      try { if (store()?.getItem(revisionKey) === ownRevision()) store().removeItem(revisionKey); } catch {}
    };
    const connect = ({ keep: keepFn = null, tell: tellFn = null } = {}) => { keeper = keepFn; teller = tellFn; };
    window.LT41DeployRecovery = { recover, ready, check, navigate, connect, reload: reloadByUser, leaving: () => leaving, waiting: () => waiting };
    const look = () => { if (host.document.visibilityState !== 'hidden') void check(); };
    host.addEventListener('focus', look);
    host.addEventListener('online', look);
    host.addEventListener('pageshow', event => { if (event.persisted) void check({ force: true }); });
    host.document.addEventListener('visibilitychange', look);
    host.setInterval(look, 5 * 60000);
  }
  const recover = window.LT41DeployRecovery.recover;
  const chunkError = error => /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS/i.test(String(error?.message || error || ''));
  addEventListener('vite:preloadError', e => { e.preventDefault(); recover(); });
  addEventListener('unhandledrejection', e => { if (chunkError(e.reason)) recover(); });
  addEventListener('error', e => {
    const el = e.target;
    if (!el || !el.tagName) { if (chunkError(e.error)) recover(); return; }
    const url = el.src || el.href;
    if (!url) return;
    const u = new URL(url, location.href);
    if (u.origin !== location.origin || !/^\/assets\/[^/]+\.(?:js|css)$/.test(u.pathname)) return;
    if (el.tagName === 'SCRIPT' && el.type === 'module' || el.tagName === 'LINK' && ['modulepreload', 'stylesheet'].includes(el.rel)) recover();
  }, true);
})();
