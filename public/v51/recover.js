// #3135 배포 복구. 사라진 해시 파일을 실제로 받지 못했을 때만 불린다(첫 화면에서 미리 받지 않는다).
// 1) 지금 화면이 쓰던 중(쓰는 글·재생·놀이·열린 창)이면 알림만 띄우고, 아니면 한 번 다시 연다.
// 2) 새 배포가 있다는 것은 기억만 하고, 다른 화면으로 옮길 때만 새 문서로 연다.
const K = 'lt51.hashRecovery';
const KEY = 'lt51.newRev';
let done = false, mem = '';

export const own = () => { try { return String(document.querySelector('meta[name="lt51-asset-rev"]')?.content || ''); } catch { return ''; } };
export const newer = () => { try { return sessionStorage.getItem(KEY) || mem; } catch { return mem; } };
export const remember = rev => { mem = rev; try { sessionStorage.setItem(KEY, rev); } catch { /* 이 창에서만 기억한다 */ } };

const seen = el => { try { const r = el && !el.hidden && el.getBoundingClientRect(); return !!r && r.width > 1 && r.height > 1; } catch { return false; } };
const player = el => seen(el) && /youtube|youtu\.be|tiktok/i.test(String(el.src || ''));

// 쓰는 중이거나 재생·놀이·열린 창이 있으면 화면을 끊지 않는다.
export function busy() {
  try {
    if ([...document.querySelectorAll('video,audio')].some(el => !el.paused && !el.ended)) return true;
    if ([...document.querySelectorAll('iframe')].some(player)) return true;
    if (document.querySelector('dialog[open]') || document.getElementById('arcade')?.shadowRoot?.querySelector('dialog[open]') || history.state?.arcade) return true;
    if ([...document.querySelectorAll('[popover]:popover-open')].some(el => el.id !== 'toast')) return true;
    return [...document.querySelectorAll('textarea,input,select,[contenteditable]')]
      .some(el => !el.readOnly && el.offsetParent !== null && (el.isContentEditable || String(el.value || '').length > 0));
  } catch { return false; }
}

export async function tell() {
  try {
    if (document.getElementById('lt51-new-version') || !document.body) return;
    const lang = String(document.documentElement.lang || 'ko').slice(0, 2);
    const words = await fetch('/v51/recover-words.json', { cache: 'no-store' }).then(r => r.json()).then(j => j[lang] || j.en).catch(() => null);
    if (!words || document.getElementById('lt51-new-version')) return;
    const box = document.createElement('div');
    box.id = 'lt51-new-version';
    box.setAttribute('role', 'alert');
    box.setAttribute('style', 'position:fixed;left:50%;bottom:12px;transform:translateX(-50%);z-index:2147483000;display:flex;gap:12px;align-items:center;max-width:92vw;padding:10px 14px;border-radius:14px;background:#12121a;color:#fff;font:14px/1.4 system-ui,sans-serif;box-shadow:0 6px 24px #0008');
    const word = document.createElement('span');
    word.textContent = words[0];
    const go = document.createElement('button');
    go.type = 'button';
    go.textContent = words[1];
    go.setAttribute('style', 'flex:none;padding:8px 14px;border-radius:999px;border:0;background:#ffe143;color:#151518;font:inherit;cursor:pointer');
    go.addEventListener('click', () => location.reload());
    box.append(word, go);
    document.body.append(box);
    // 재생기 위를 덮지 않는 자리로 옮긴다.
    const rects = [...document.querySelectorAll('video,iframe')].filter(el => seen(el) && (el.tagName === 'VIDEO' || player(el))).map(el => el.getBoundingClientRect());
    const over = () => { const r = box.getBoundingClientRect(); return rects.some(q => r.left < q.right && r.right > q.left && r.top < q.bottom && r.bottom > q.top); };
    if (over()) box.setAttribute('style', box.getAttribute('style').replace('bottom:12px', 'top:12px'));
    if (over()) box.setAttribute('style', box.getAttribute('style').replace('left:50%', 'none').replace('transform:translateX(-50%)', 'none'));
  } catch { /* 알림을 못 띄워도 화면은 그대로 둔다 */ }
}

// 해시 파일을 실제로 받지 못했다. 쓰는 중이면 알림만, 아니면 한 번 다시 연다.
export function hit() {
  if (done) return;
  done = true;
  const rev = own();
  let tried = false;
  try { tried = sessionStorage.getItem(K + '|' + rev) === '1'; } catch { /* 저장을 못 하면 한 번만 열어 본다 */ }
  if (tried || busy()) { void tell(); return; }
  try { sessionStorage.setItem(K + '|' + rev, '1'); } catch { void tell(); return; }
  location.reload();
}

// 새 배포가 있다는 것을 기억한 화면: 다른 화면으로 옮길 때 새 문서로 연다(뒤로 가기와 쓰던 글이 깨지지 않을 때만).
let watching = false;
export function watch() {
  if (watching) return;
  watching = true;
  const push = history.pushState.bind(history);
  history.pushState = function (state, title, url) {
    try {
      const rev = newer();
      if (rev && rev !== own() && url != null && url !== location.pathname + location.search) {
        const to = new URL(String(url), location.href);
        const typing = [...document.querySelectorAll('textarea,input,select,[contenteditable]')]
          .some(el => !el.readOnly && el.offsetParent !== null && (el.isContentEditable || String(el.value || '').length > 0));
        const open = !!document.querySelector('dialog[open]') || [...document.querySelectorAll('[popover]:popover-open')].some(el => el.id !== 'toast');
        if (to.origin === location.origin && !typing && !open && !history.state?.arcade) { location.assign(to.href); return; }
      }
    } catch { /* 그대로 옮긴다 */ }
    return push(state, title, url);
  };
}
