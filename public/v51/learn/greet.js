// 메뉴에 처음 왔을 때 한 번만 나오는 작은 줄. 저절로 시작하지 않는다. 체험 화면만 처음 한 번 안내봇이 저절로 나와 눌러 보인다.
//   배우기(learn.js)는 여기서 받지 않는다: 누르거나 저절로 나올 때 받는다.
import { app, ph, get, put, all, page, ko } from '/v51/learn/reach.js';
const AUTO = ['near', 'vip', 'eyes', 'dance', 'onair', 'crew'], QUIET = ['blind', 'say', 'mv', 'split', 'edit'];
const NAME = { menu: '러브트리', moments: '순간', tree: '트리', plays: '놀이', find: '찾기', space: '나의 공간', lovees: '러비' };
let hi = null, seen = '', since = 0;
const learn = () => import('/v51/learn/learn.js');
const off = () => { hi?.remove(); hi = null; };
const busy = () => document.hidden || !!globalThis.Learn51?.on || all('dialog').some((d) => d.open) || (/^\/v51\/vip\/$/.test(location.pathname) && document.body.dataset.scr !== 'tickets');
function look() {
  const k = page(); if (k !== seen) { seen = k; since = Date.now(); off(); return; }
  if (busy() || !ko()) return; const stood = Date.now() - since;
  if (AUTO.includes(k)) {
    if (stood < 1200 || get('auto', []).includes(k) || /[?&](tour|try|cut|learn|blind|v|who|q|mem|door|dance|d|from)=/.test(location.search)) return;
    put('auto', [...get('auto', []), k]); void learn().then((m) => m.start(k, 0, true)); return;
  }
  if (hi || QUIET.includes(k) || stood < 2500 || !NAME[k] || get('hi', []).includes(k) || get('did', []).includes(k) || /[?&](tour|try|cut|learn|blind)=/.test(location.search)) return;
  if (app() && (['/tree', '/reel'].includes(LT.here().split('?')[0]) || Composer.on || Ask51.on)) return;
  void greet(k);
}
async function greet(k) {
  put('hi', [...get('hi', []), k]); await learn().then((m) => m.dress()); if (busy() || page() !== k) return;
  const b = (c, t, f, say) => { const n = document.createElement('button'); n.type = 'button'; n.className = c; n.textContent = t; n.onclick = f; if (say) n.ariaLabel = say; return n; }, s = document.createElement('span');
  const me = hi = document.createElement('div'); me.id = 'learnHi'; s.textContent = NAME[k] + ', 처음이죠?';
  me.append(s, b('y', k === 'menu' ? '처음부터 쭉 보기' : '눌러서 배우기', () => { off(); void learn().then((m) => m.start(k === 'menu' ? 'all' : k)); }), b('n', '✕', off, '닫기')); document.body.append(me);
  // 휴대폰: 단추나 영상 위에 서지 않는 높이를 찾는다
  if (ph()) {
    const free = (y) => { me.style.bottom = y + 'px'; const r = me.getBoundingClientRect(); me.style.visibility = 'hidden'; const under = [0.04, 0.25, 0.5, 0.75, 0.96].flatMap((x) => [0.1, 0.9].map((q) => document.elementFromPoint(r.left + r.width * x, r.top + r.height * q))); me.style.visibility = ''; return !under.some((e) => e?.closest?.('button,a,input,iframe,video')); };
    if (![84, 140, 196, 252, 308].some(free)) { me.style.bottom = ''; me.classList.add('up9'); }
  }
  setTimeout(() => { if (hi === me) off(); }, ph() ? 7000 : 14000);
}
export function begin() { let quiet = navigator.webdriver; try { quiet ||= localStorage.getItem('lt72.how.all') === '1'; } catch { /* 저장이 막힌 브라우저 */ } if (!quiet) setInterval(look, 900); }
