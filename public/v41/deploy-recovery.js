// #1535: recover a missing deployment chunk before the entry module can run.
(function () {
  const key = 'lt41.deployRecovery.v1';
  let host = window;
  try { if (top.location.origin === location.origin) host = top; } catch {}
  if (host !== window && host.LT41DeployRecovery) {
    window.LT41DeployRecovery = host.LT41DeployRecovery;
  } else {
    let recovering = false;
    const marker = () => { try { return host.sessionStorage.getItem(key); } catch { return null; } };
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
      button.addEventListener('click', () => host.location.reload());
      actions.append(button); card.append(title, detail, actions); box.append(card); doc.body.append(box);
    };
    const recover = () => {
      if (recovering) return;
      recovering = true;
      if (marker()) { show(); return; }
      try { host.sessionStorage.setItem(key, '1'); }
      catch { show(); return; }
      host.location.reload();
    };
    // Reset only when the complete shell and its home frame have loaded successfully.
    const ready = () => { if (!recovering) { try { host.sessionStorage.removeItem(key); } catch {} } };
    window.LT41DeployRecovery = { recover, ready };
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
