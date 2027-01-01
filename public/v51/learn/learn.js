// 즐기는 법(디자인 11판 learn.js): 메뉴마다 하나씩, 빨간 손가락이 진짜 단추를 눌러 보이고 무엇이 나오는지 말해 준다. 앱과 체험 화면(vip · dance · agent · pal · guess)이 이 파일 하나로 돈다.
//   목록에서 하나 고르기 → 한 번에 하나만 → 손가락이 눌러 보이거나 내가 눌러 넘기기 → 끝나면 도장. 말과 걸음은 lessons.js 에 있다.
//   디자인과 다른 것: 어두운 막은 짚은 곳과 재생기 자리를 비우고 선다. 말풍선과 조작 줄도 재생기를 피하고, 피할 자리가 없거나 소개 창이 뜨는 동안에는 영상을 쉬게 했다가 잇는다. 움직임을 줄인 설정에서는 저절로 넘기지 않는다.
import '/v51/learn/cover.js';
import { now, app, ph, $, get, put, flag, guest, all, show, vis, page, here, outside } from '/v51/learn/reach.js';
import { LESSONS, ORDER, pic, ready } from '/v51/learn/lessons.js';
await ready;

const sheet = new CSSStyleSheet(); sheet.replaceSync(await (await fetch('/v51/learn/learn.css')).text());
export const dress = (root = document) => { if (!root.adoptedStyleSheets.includes(sheet)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet]; };
dress();
const el = (t, c, x) => { const n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; };
const btn = (c, x, f, say) => { const b = el('button', c, x); b.type = 'button'; b.onclick = f; if (say) b.ariaLabel = b.title = say; return b; };
const img = (src) => { const i = el('img'); i.src = src; i.alt = ''; return i; };
const nap = (ms) => new Promise((r) => setTimeout(r, ms)), still = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
const find = (s) => (typeof s.q === 'function' ? s.q() : vis(s.q)) || null;
// 창을 여는 동작은 찾기와 분리한다. 늦게 온 창을 다시 누르며 닫지 않는다.
let lastTry = -Infinity, lostAt = 0;
function recover(s) { if (!s?.ensure || performance.now() - lastTry < 700) return; lastTry = performance.now(); try { s.ensure(); } catch (e) { console.warn(e); } }
const SPEED = [['느리게', 1.55], ['보통', 1], ['빠르게', 0.62]]; let sp = Math.min(2, Math.max(0, get('speed', 1))); const T9 = (ms) => ms * SPEED[sp][1];
const FG = '<svg viewBox="0 0 44 54" aria-hidden="true"><path d="M10 26V9a6 6 0 0 1 12 0v13l10 2a7 7 0 0 1 6 7v9a10 10 0 0 1-10 10h-8a10 10 0 0 1-8-4L4 37a4.500 4.500 0 0 1 6-6z"/></svg>';
const IC = { play: 'M7 4.500v15l12-7.500Z', stop: 'M7 5v14M17 5v14', again: 'M4.500 12a7.500 7.500 0 1 0 2.400-5.500M4.500 4v4.500H9' }, ic = (k) => '<svg viewBox="0 0 24 24" aria-hidden="true" fill="' + (k === 'play' ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"><path d="' + IC[k] + '"/></svg>';

let box = null, dim, spot, hand, say, nums, go, bar, spB, rows = [], run = true, tick = 0, mine = 0, self = false, node = null, pressed = false, lost = 0, watch = 0, home = null, films = [], resume = null;
const cover = (c) => globalThis.LnCover?.(c);

// ---------- 재생기: 덮지 않고, 어쩔 수 없을 때만 쉬게 한다 ----------
const beat = new Map(), resting = new Map();      // 재생기가 보낸 마지막 소식의 때 · 우리가 쉬게 한 재생기와 그때 돌고 있었는지
addEventListener('message', (e) => { if (e.source && typeof e.data === 'string' && e.data.includes('"currentTime"')) beat.set(e.source, performance.now()); });
const tell = (f, what) => { try { f.contentWindow.postMessage(JSON.stringify({ event: 'command', func: what, args: '' }), new URL(f.src, location.href).origin); } catch { /* 사라진 재생기 */ } };
function rest(list) {
  for (const f of list) if (!resting.has(f)) { resting.set(f, performance.now() - (beat.get(f.contentWindow) || -1e9) < 1200); tell(f, 'pauseVideo'); f.dataset.lnRest = '1'; }
  for (const [f, was] of resting) if (!list.includes(f)) { resting.delete(f); delete f.dataset.lnRest; if (was && f.isConnected) tell(f, 'playVideo'); }
}
const look = () => { films = all('iframe').filter((n) => (show(n) || resting.has(n)) && n.offsetWidth > 120 && n.offsetHeight > 60); };
const cross = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
const rect = (n) => { const r = n.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
const hole = (a, k = 14) => { const w = a.r - a.l, h = a.b - a.t, q = Math.min(k, w / 2, h / 2), f = (x) => x.toFixed(1); return 'M' + f(a.l + q) + ' ' + f(a.t) + 'H' + f(a.r - q) + 'A' + q + ' ' + q + ' 0 0 1 ' + f(a.r) + ' ' + f(a.t + q) + 'V' + f(a.b - q) + 'A' + q + ' ' + q + ' 0 0 1 ' + f(a.r - q) + ' ' + f(a.b) + 'H' + f(a.l + q) + 'A' + q + ' ' + q + ' 0 0 1 ' + f(a.l) + ' ' + f(a.b - q) + 'V' + f(a.t + q) + 'A' + q + ' ' + q + ' 0 0 1 ' + f(a.l + q) + ' ' + f(a.t) + 'Z'; };

// ---------- 손가락 ----------
// 열린 창(dialog) 위에도 보이고 눌리게: 맨 위 창 안에 들어가 가장 위층(popover)에 선다
function host(again) {
  const m = all('dialog').filter((d) => d.id !== 'learnPick' && d.open && d.matches(':modal')).at(-1), h = m || document.body;
  if (box.parentNode !== h) { h.append(box); dress(box.getRootNode()); again = true; }
  if (again) try { if (box.matches(':popover-open')) box.hidePopover(); box.showPopover(); } catch { /* popover 가 없는 브라우저 */ }
}
const gone = () => { spot?.classList.add('out'); dim?.classList.add('out'); }, back = () => { spot.classList.remove('out'); dim.classList.remove('out'); };
function place() {
  if (!box) return; look();
  // 취소 알림 뒤에야 앞 화면이 숨겨져도, 재시도할 카드를 놓친 걸음으로 세지 않는다.
  if (retryOpen && (here() !== '/play' || !show(node))) {
    node = here() === '/play' ? find(rows[now.at]) : null;
    if (!node) { gone(); return; }
    bring(node); back();
  }
  if (!node) { if (box.querySelector('.lnEnd')) rest(films); return; } host(); if (pressed) { const b = [rect(bar), ...(spot.classList.contains('out') ? [] : [rect(say)])]; rest(films.filter((n) => b.some((r) => cross(r, rect(n))))); return; }
  if (!show(node)) {
    gone(); const s = rows[now.at], n = s && find(s);
    if (n) { node = n; bring(n); back(); if (lostAt && run) auto(mine, s); }
    else { if (s?.ensure) { if (!lostAt) { lostAt = performance.now(); clearTimeout(tick); } recover(s); if (performance.now() - lostAt >= (s.wait || 2600)) void step(now.at + 1); }
      else if (++lost > 6) { lost = 0; void step(now.at + 1); } return; }
  } lost = 0; lostAt = 0;
  const r = rows[now.at]?.rect?.(node) || node.getBoundingClientRect(), x = Math.max(6, r.left - 6), y = Math.max(6, r.top - 6), w = Math.max(20, Math.min(innerWidth - 6, r.right + 6) - x), h = Math.max(20, Math.min(innerHeight - 6, r.bottom + 6) - y), tall = 54;
  spot.style.left = x + 'px'; spot.style.top = y + 'px'; spot.style.width = w + 'px'; spot.style.height = h + 'px';
  const P = films.map(rect), hit = (a) => P.filter((p) => cross(a, p)).length, spotAt = { l: x, t: y, r: x + w, b: y + h }, barBad = (b) => hit(b) || cross(b, spotAt);
  dim.style.clipPath = 'path(evenodd,"M0 0H' + innerWidth + 'V' + innerHeight + 'H0Z' + hole({ l: x, t: y, r: x + w, b: y + h }) + P.map((p) => hole(p, 0.1)).join('') + '")';
  const cx = Math.max(20, Math.min(innerWidth - 40, r.left + Math.min(r.width / 2, 170))), mid = Math.max(8, r.top + Math.min(r.height / 2, 90)), at = (up) => ({ l: cx - 16, r: cx + 28, t: up ? mid - tall : mid, b: up ? mid : mid + tall });
  let up = mid + tall + 4 > innerHeight - 8; if (hit(at(up)) && !hit(at(!up)) && at(!up).t > 4 && at(!up).b < innerHeight) up = !up;
  hand.classList.toggle('flip', up); hand.style.transform = 'translate(' + (cx - 16) + 'px,' + at(up).t + 'px)';
  bar.style.top = bar.style.bottom = ''; bar.classList.toggle('top', y + h > innerHeight - (ph() ? 140 : 84) && y > 190); let f = rect(bar); if (barBad(f)) { bar.classList.toggle('top'); const g = rect(bar); if (barBad(g)) bar.classList.toggle('top'); else f = g;
    // 위아래 두 자리가 다 막히면 재생기 바로 밑이나 짚은 곳 바로 위
    if (barBad(f)) { const tall9 = f.b - f.t, t = [...P.map((p) => p.b + 8), y - tall9 - 10, y + h + 10].find((v) => { const b = { ...f, t: v, b: v + tall9 }; return v > 8 && b.b < innerHeight - 8 && !hit(b) && !cross(b, { l: x, t: y, r: x + w, b: y + h }); }); if (t !== undefined) { bar.style.top = t + 'px'; bar.style.bottom = 'auto'; f = rect(bar); } } }
  // 말풍선: 짚은 곳 아래, 자리가 없으면 위. 재생기에 걸리면 비는 자리를 찾는다
  const sw = say.offsetWidth, sh = say.offsetHeight, side = ph() ? 70 : 92, L = Math.max(side, Math.min(innerWidth - sw - 12, cx - sw / 2)), below = Math.max(y + h, mid + tall) + 12, above = (up ? Math.min(y, mid - tall) : y) - sh - 12, by = f.t > innerHeight / 2 ? f.t - sh - 10 : f.b + 10;
  const box9 = ([l, t]) => ({ l: l - side, t, r: l + sw, b: t + sh }), fits = (p) => { const b = box9(p); return b.t >= 8 && b.b <= innerHeight - 8 && b.l >= 0 && b.r <= innerWidth && !cross(b, { l: f.l, r: f.r, t: f.t - 6, b: f.b + 6 }); };
  const near = [[L, below], [L, above], [L, by]], free = [[x - sw - 14, y], [x + w + 14 + side, y], ...P.flatMap((p) => [[Math.max(side, Math.min(innerWidth - sw - 12, p.l + side)), p.b + 10], [Math.max(side, p.l + side), p.t - sh - 10], [p.r + 10 + side, Math.max(y, 8)], [p.l - sw - 10, Math.max(y, 8)]]), [side, 12], [innerWidth - sw - 12, 12], [side, innerHeight - sh - 12], [innerWidth - sw - 12, innerHeight - sh - 12]];
  const to = [...near, ...free].find((p) => fits(p) && !hit(box9(p)) && !cross(box9(p), spotAt)) || near.find((p) => fits(p) && !hit(box9(p))) || near.find(fits) || near[2];
  say.style.left = to[0] + 'px'; say.style.top = to[1] + 'px';
  const over = [rect(bar), at(up), box9(to)]; rest(films.filter((n, i) => over.some((b) => cross(b, P[i]))));
}
const tap = () => { for (const n of [hand, spot]) { n.classList.remove('hit'); void n.offsetWidth; n.classList.add('hit'); } };
// 손가락이 먼저 콕 누르고, 화면이 바뀌는 바로 그때 빨간 표시도 함께 사라진다
let opening = null, retryOpen = false;
function cancelOpening() {
  if (opening?.task) Plays51.cancelPlay(opening.task);
  opening = null;
  retryOpen = false;
}
function press(after, direct = false) {
  const s = rows[now.at], my = mine, n = node;
  const current = () => my === mine && !!box;
  const advance = () => { tick = setTimeout(() => current() && void step(now.at + 1), after); };
  if (s.waitOpen) {
    // 뒤로 간 뒤에는 사용자가 다시 눌렀을 때만 목록으로 돌아온다.
    if (here() !== '/play' || !show(n)) {
      if (here() !== '/play') LT.go('/play');
      if (retryOpen && !run) place();
      else void step(now.at);
      return;
    }
    retryOpen = false;
    pressed = true;
    tap();
    const request = opening = { paused: false };
    const finish = result => {
      if (!current() || opening !== request) return;
      opening = null;
      if (result === 'opened') {
        if (!request.paused) advance();
        return;
      }
      pressed = false;
      run = false;
      retryOpen = true;
      face();
      node = here() === '/play' ? find(s) : null;
      if (node) back();
    };
    const launch = () => {
      if (!current() || opening !== request) return;
      gone();
      try {
        request.task = s.act(n, current);
        request.task.then(finish, () => finish('failed'));
      } catch { finish('failed'); }
    };
    // 등록 중에는 손가락이 움직이는 사이에 들어오는 다른 선택도 앞의 예약을 취소할 수 있다.
    if (direct || globalThis.Door?.registering) launch();
    else setTimeout(launch, 220);
    return;
  }
  if (!n) return;
  if (!s.ensure) advance();
  pressed = true; tap();
  setTimeout(async () => {
    if (!current()) return;
    // 손가락이 움직이는 사이에 사라진 단추도 이번 누름으로 다시 찾아 누른다.
    let target = show(n) ? n : find(s);
    if (!target && s.ensure) {
      gone(); const till = performance.now() + (s.wait || 2600);
      while (!target && performance.now() < till) { recover(s); await nap(120); if (!current()) return; target = find(s); }
    }
    if (!target) { if (s.ensure) void step(now.at + 1); return; }
    gone(); self = true; try { s.act ? s.act(target, current) : target.click(); } catch (e) { console.warn(e); } self = false; if (s.ensure) advance();
  }, 220);
}
// 짚은 단추를 화면이 그려질 때마다 따라간다. 사라지면 그 순간 같이 사라지고, 밀리면 같이 밀린다
let seen = '', loop = 0, calm = 0; const there = (n) => show(n) && (!n.checkVisibility || n.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
const spotOf = (n) => { const r = rows[now.at]?.rect?.(n) || n.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round).join(); };
const jump = (v) => { spot?.classList.toggle('at9', v); dim?.classList.toggle('at9', v); };
function follow() {
  loop = requestAnimationFrame(follow); if (!box || !node || pressed || spot.classList.contains('out') && seen === '') return;
  if (!there(node)) { if (seen !== 'gone') { seen = 'gone'; gone(); } return; }
  const k = spotOf(node); if (k === seen) return; const was = seen; seen = k; if (was === 'gone') back();
  if (was) { clearTimeout(calm); jump(true); place(); calm = setTimeout(() => jump(false), 120); }
}
async function write(s, my) {
  const n = node; if (!s.type || !n || pressed) return; pressed = true; const v = s.type, set = (x) => { Object.getOwnPropertyDescriptor(n.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set.call(n, x); n.dispatchEvent(new Event('input', { bubbles: true })); };
  if (v.startsWith('http')) { set(v); return; } for (let i = 1; i <= v.length; i++) { if (my !== mine || !box) return; n.value = v.slice(0, i); await nap(T9(60)); } set(v);
}
// 짚을 것이 화면 밖이면 끌어온다. 끌어왔으면 true
function bring(n) {
  const r = n.getBoundingClientRect(), stuck = (() => {
    // 화면에 붙은 칸이라도 그 안에 굴러가는 칸이 있으면 끌어올 수 있다(11판)
    for (let q = n; q && q.nodeType === 1; q = q.parentElement || q.getRootNode()?.host) { const c = getComputedStyle(q); if (q !== n && /auto|scroll/.test(c.overflowY) && q.scrollHeight > q.clientHeight + 8) return false; if (c.position === 'fixed' || ph() && q.id === 'treePage') return true; }
    return false;
  })();
  if ((!stuck && (r.top < 70 || r.bottom > innerHeight - 100)) || r.left < 0 || r.right > innerWidth) { n.scrollIntoView({ block: r.height > innerHeight * 0.6 ? 'start' : 'center', inline: 'nearest', behavior: 'instant' }); return true; } return false;
}
// 체험 화면은 다른 문서다. 거기서 이 걸음부터 이어진다
function leave(to, at, card) {
  flag('learnOn', JSON.stringify({ id: now.id, at, t: Date.now(), ...(card ? { card } : {}) })); if (!flag('vipFrom')) flag('vipFrom', '/v51/play?c=cam');
  location.assign(outside(to) ? to : '/v51' + to);
}
const away = (to) => !app() || outside(to);
async function step(i, prev = false, miss = false) {
  const my = ++mine; cancelOpening(); clearTimeout(tick); if (!box) return; if (i < 0) i = 0; if (i >= rows.length) { end(); return; }
  // 새 걸음 번호와 앞 걸음의 테두리가 동시에 보이지 않게 한다.
  node = null; gone(); seen = ''; lostAt = 0; lastTry = -Infinity;
  let s = rows[i]; if (s.pre && !s.card && !(s.go && here() !== s.go)) try { s.pre(); } catch (e) { console.warn(e); }
  now.at = i; pressed = false; lost = 0; nums.textContent = (i + 1) + ' / ' + rows.length;
  if (s.card) { if (prev && i > 0) void step(i - 1, true); else void chapter(i, my); return; }
  // 먼저 받는 화면 파일의 준비와 실제 단추를 기다리는 시간은 서로 다르다.
  if (s.prepare) { await Promise.race([Promise.resolve(s.prepare()).catch(() => {}), nap(9000)]); if (my !== mine || !box) return; }
  if (s.go && here() !== s.go) { if (away(s.go)) { leave(s.go, i); return; } LT.go(s.go); await nap(350); if (my !== mine) return; if (s.pre) try { s.pre(); } catch (e) { console.warn(e); } }
  let n = null; const till = performance.now() + (prev && !s.ensure ? 300 : s.wait || (miss && !s.ensure ? 350 : 2600)); while (!(n = find(s)) && performance.now() < till) { recover(s); await nap(120); if (my !== mine || !box) return; }
  if (!n) { void step(prev ? i - 1 : i + 1, prev && i > 0, !s.go); return; }
  for (const d of document.querySelectorAll('dialog[open]')) if (d.id !== 'learnPick' && !d.contains(n)) { if (d.contains(box)) document.body.append(box); d.close(); }      // 다른 창이 앞을 막고 있으면 닫는다
  if (typeof s.say === 'function') s = rows[i] = { ...s, say: s.say() };
  while (bring(n)) {
    await nap(90); if (my !== mine) return;
    if (show(n)) break;
    while (!(n = find(s)) && performance.now() < till) { recover(s); await nap(120); if (my !== mine || !box) return; }
    if (!n || performance.now() >= till) { void step(prev ? i - 1 : i + 1, prev && i > 0, !s.go); return; }
  }
  node = n;
  const face = LESSONS[now.id].face || 'wave', mood = i === 0 ? 'hi' : s.type ? 'smile' : s.tap && i % 3 === 1 ? 'wow' : i % 4 === 3 ? 'smile' : '';
  say.replaceChildren(img(mood ? '/v51/agent/pal/' + face + '-' + mood + '.webp' : '/v5/lemon/' + face + '.png'), el('b', '', s.say), ...(s.why ? [el('small', '', s.why)] : [])); say.classList.add('go9'); setTimeout(() => say?.classList.remove('go9'), 620);
  seen = ''; host(true); if (spot.classList.contains('out')) { jump(true); place(); void spot.offsetWidth; back(); requestAnimationFrame(() => jump(false)); } else place(); seen = spotOf(n);
  cover(null); if (!s.tap) setTimeout(() => my === mine && tap(), T9(330)); if (s.type) setTimeout(() => my === mine && void write(s, my), T9(500)); if (run) auto(my, s);
}
// ---------- 이야기 카드: 서 있는 동안 다음 화면을 열어 두고, 다 읽을 때쯤 걷는다 ----------
let skip = false;
async function chapter(i, my, t0 = performance.now()) {
  const s = rows[i], n = rows[i + 1]; node = null; gone(); skip = false; host(true); look(); rest(films); cover({ card: s.card }); await nap(420); if (my !== mine || !box) return;
  if (s.pre) { try { s.pre(); } catch { /* 이미 닫힌 창 */ } await nap(600); if (my !== mine || !box) return; }      // 닫힌 창이 주소를 되돌리고 난 뒤에 간다
  if (n.go && here() !== n.go) { if (away(n.go)) { leave(n.go, i, s.card); return; } LT.go(n.go); } void opened(i, my, t0);
}
async function opened(i, my, t0) {
  const s = rows[i], n = rows[i + 1], read = T9(1500 + s.card.join('').length * 62), till = performance.now() + (n.wait || 6000); let held = 0, last = performance.now(), ready = 0; host(true);
  for (;;) { await nap(90); if (my !== mine || !box) return; const t = performance.now(); if (n.pre && t - ready > 900 && !find(n) && (!n.go || here() === n.go)) { ready = t; try { n.pre(); } catch { /* 아직 다 안 열렸다 */ } } if (!run && !skip) held += t - last; last = t; if ((find(n) || t > till) && (skip || t - t0 - held >= read)) break; }
  if (!find(n)) { const j = rows.findIndex((x, k) => k > i && x.card); void step(j < 0 ? rows.length : j); return; } void step(i + 1);      // 못 연 화면은 그 대목을 통째로 넘긴다
}
function auto(my, s) { tick = setTimeout(() => { if (my !== mine) return; if (s.tap && !pressed) press(T9(Math.max(1500, s.after || 0))); else void step(now.at + 1); }, T9(900 + (s.say.length + (s.why || '').length) * 52)); }
// 내가 직접 눌러도 넘어간다
addEventListener('click', (e) => {
  if (!box || self || !node || !rows[now.at]?.tap || !e.isTrusted || !e.composedPath().includes(node)) return;
  // 연습 화면에서만 쓰는 시범은 실제 단추를 눌렀을 때도 같은 기존 동작을 보여 준다.
  if (rows[now.at].actOnTap) { e.preventDefault(); e.stopImmediatePropagation(); if (!pressed) { clearTimeout(tick); press(Math.max(900, rows[now.at].after || 0), true); } return; }
  if (pressed) {
    if (opening && !opening.task) e.stopPropagation();
    return;
  }
  clearTimeout(tick);
  const after = Math.max(900, rows[now.at].after || 0);
  if (rows[now.at].waitOpen) {
    e.stopPropagation();
    press(after, true);
    return;
  }
  pressed = true;
  gone();
  const my = mine;
  tick = setTimeout(() => my === mine && void step(now.at + 1), after);
}, true);
function face() { go.innerHTML = ic(run ? 'stop' : 'play'); go.ariaLabel = go.title = run ? '잠깐 멈추기' : '이어서 보기'; }
function next() { clearTimeout(tick); const s = rows[now.at]; if (s?.card) { skip = true; return; } if (s?.tap && !pressed) press(Math.max(900, s.after || 0)); else void step(now.at + 1); }
function speed(k) { sp = (k + 3) % 3; put('speed', sp); if (box) { box.style.setProperty('--mv', T9(300) / 1000 + 's'); spB.textContent = SPEED[sp][0]; } }
// 창 한 장: 소개 · 다음 메뉴 · 끝. 떠 있는 동안 영상은 쉰다
function sheetOf(c, shut) { const w = el('div', 'lnEnd'); w.append(c); w.onclick = (e) => { if (e.target === w) shut(); }; node = null; look(); rest(films); return w; }
const shutX = (f = () => close(), t = '닫기') => btn('lnX', '✕', f, t);
// 단추보다 뜻을 먼저. 이 메뉴가 왜 있는지 한 장으로 말하고 시작한다
function intro(k) {
  const [h, p] = LESSONS[k].mean || []; if (!h) { void step(0); return; }
  const my = ++mine, c = el('div', 'lnMean'), w = sheetOf(c, close), begin = () => { if (my !== mine) return; w.remove(); rest([]); bar.style.visibility = ''; void step(0); };
  c.append(shutX(), img(pic(k)), el('em', '', LESSONS[k].name), el('h2', '', h), el('p', '', p), btn('yes', '눌러 보며 배우기', begin), btn('', '다른 메뉴 고르기', () => { close(); pick(); })); box.append(w); bar.style.visibility = 'hidden'; host(true); c.querySelector('.yes').focus({ preventScroll: true });
}
// 손님에게 닫힌 화면은 억지로 열지 않는다. 열린 걸음만 하고, 남는 것이 없으면 무엇이 있는지와 들어오는 곳을 알려 준다
const SHUT = ['/space', '/moments', '/reel', '/shorts', '/trees', '/lovees', '/find', '/lovee'];
function stepsOf(k) {
  const L = LESSONS[k], list = L.steps(); if (!guest()) return list; let shut = false; const open = list.filter((s) => { if (s.go) shut = SHUT.includes(s.go.split('?')[0]); return !shut; }); if (open.length) return open;
  const [h, p] = L.mean || [L.name, L.line]; return [{ go: '/', q: { moments: '#menu [data-do=browse]', space: '#menu [data-do=space]' }[k] || '#menu', wait: 6000, say: h, why: p }, { go: '/', q: '#homeLogin', wait: 4000, say: '여기로 들어와요. 들어오면 이 안내도 끝까지 이어서 볼 수 있어요' }];
}
export function start(k, from = 0, again = false) {
  if (!LESSONS[k]) return; const keep = chain.on; close(again === 'on'); chain.on = keep;
  if (app()) { home = Reach.mark(() => $('limoBall'), () => $('meGo'), () => $('brandToggle')); try { resume = Limo51.hush(); Sift.close(); Ask51.close(); } catch { /* 닫을 것이 없다 */ } }
  now.id = k; rows = stepsOf(k); LESSONS[k].begin?.(); run = !still(); node = null; document.documentElement.dataset.learning = '1';
  box = el('div'); box.id = 'learn'; box.popover = 'manual'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', LESSONS[k].name);
  dim = el('i', 'lnDim out'); spot = el('i', 'lnSpot out'); spot.style.cssText = 'left:50%;top:50%;width:0;height:0'; hand = el('i', 'lnHand'); hand.innerHTML = FG; hand.style.transform = 'translate(' + innerWidth / 2 + 'px,' + innerHeight * 0.6 + 'px)'; say = el('p', 'lnSay'); say.setAttribute('role', 'status'); say.style.cssText = 'left:50%;top:-200px';
  bar = el('div', 'lnBar'); bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', LESSONS[k].name); nums = el('b');
  go = btn('lnGo', '', () => { run = !run; face(); if (rows[now.at]?.card) return; if (opening) { opening.paused = !run; return; } if (run && rows[now.at]) auto(mine, rows[now.at]); else clearTimeout(tick); }); spB = btn('lnSp', '', () => speed(sp + 1), '손가락 빠르기');
  const redo = btn('lnAgain', '', () => { LESSONS[now.id].end?.(); start(now.id, 0, true); }, '처음부터'); redo.innerHTML = ic('again');
  bar.append(btn('lnAll', ph() ? '목록' : '다른 메뉴', () => { close(); pick(); }), btn('', '‹', () => void step(now.at - 1, true), '앞으로'), go, btn('', '›', next, '다음'), nums, spB, redo, btn('', '✕', () => close(), '닫기'));
  box.append(dim, spot, hand, say, bar); for (const e of ['click', 'pointerdown', 'mousedown', 'touchstart', 'pointerup']) box.addEventListener(e, (v) => v.stopPropagation());
  face(); host(true); speed(sp); seen = ''; watch = setInterval(place, 250); cancelAnimationFrame(loop); follow(); addEventListener('resize', place); document.addEventListener('scroll', place, true);
  if (again === 'on' && from && rows[from]?.card) { now.at = from; nums.textContent = (from + 1) + ' / ' + rows.length; void opened(from, ++mine, performance.now() - 1400); } else if (from || again) void step(from); else intro(k);
}
// ---------- 모든 메뉴 이어 보기: 하나가 끝나면 다음 메뉴로 저절로 넘어간다. 멈추면 그 메뉴부터 이어 본다 ----------
const chain = { get on() { return flag('learnChain') === '1'; }, set on(v) { flag('learnChain', v ? '1' : null); }, get at() { return Math.max(0, ORDER.indexOf(get('chain', ''))); } };
function link(k) {
  const i = ORDER.indexOf(k), L = LESSONS[k], [h, p] = L.mean || [L.name, L.line], my = ++mine, c = el('div', 'lnMean'), stop = () => { chain.on = false; close(); }, w = sheetOf(c, stop); let went = false; put('chain', k);
  const on = () => { if (went || my !== mine) return; went = true; chain.on = true; start(k, 0, true); };
  c.append(shutX(stop, '그만 보기'), img(pic(k)), el('em', '', (i + 1) + ' / ' + ORDER.length + ' · ' + L.name), el('h2', '', h), el('p', '', p), btn('yes', '바로 보기', on), btn('', '여기까지 볼게요', stop)); box.replaceChildren(w); cover(null); host(true); if (run) setTimeout(on, T9(2600 + (h + p).length * 55));
}
export function every(from = 0) { start(ORDER[from], 0, true); chain.on = true; clearTimeout(tick); link(ORDER[from]); }
function end() {
  const k = now.id; mine++; clearTimeout(tick); clearInterval(watch); const did = get('did', []); if (!did.includes(k)) put('did', [...did, k]); LESSONS[k].end?.(); node = null; host(true);
  if (chain.on && ORDER.includes(k)) { const i = ORDER.indexOf(k) + 1; if (i < ORDER.length) { link(ORDER[i]); return; } chain.on = false; put('chain', ''); }
  const n = ORDER.slice(ORDER.indexOf(k) + 1).concat(ORDER).find((x) => x !== k && !get('did', []).includes(x)) || '', c = el('div'), w = sheetOf(c, close); cover(null);
  c.append(shutX(), img(pic(k)), el('h2', '', k === 'all' ? '이제 첫 순간을 담아 볼까요?' : LESSONS[k].name + ', 다 봤어요'));
  if (k === 'all') c.append(btn('yes', '첫 순간 담기', () => { close(); if (app()) Composer.open(); }), btn('', '메뉴마다 자세히 배우기', () => { close(); pick(); }), btn('', '혼자 둘러볼게요', () => close()));
  else { if (n) c.append(btn('yes', '다음: ' + LESSONS[n].name, () => start(n))); c.append(btn('', '이제 직접 해 볼게요', () => close()), btn('', '다른 메뉴 고르기', () => { close(); pick(); })); }
  box.replaceChildren(w); setTimeout(() => box && host(true), 400);
}
export function close(keep = false) {
  cancelAnimationFrame(loop); cancelOpening(); if (keep !== true) cover(null); delete document.documentElement.dataset.learning; if (!box) return;
  const live = now.at >= 0 && !box.querySelector('.lnEnd'), had = box.contains(document.activeElement), to = home; mine++; clearTimeout(tick); clearInterval(watch); removeEventListener('resize', place); document.removeEventListener('scroll', place, true); chain.on = false; box.remove(); box = null; node = null; home = null; rest([]);
  if (live) LESSONS[now.id]?.end?.(); if ((had || document.activeElement === document.body) && to) Reach.back(to); const on = resume; resume = null; on?.();      // 보던 영상이 그 자리에 그대로 있으면 잇는다
}
// ---------- 목록 ----------
export function pick() {
  close(); $('learnPick')?.remove(); $('learnHi')?.remove(); const d = el('dialog'), h = el('header'), p = el('div', 'lead'), seg = el('div', 'seg'), g = el('div', 'g'), f = el('footer'), off = () => { d.close(); d.remove(); }, did = get('did', []), cur = page();
  d.id = 'learnPick'; d.setAttribute('aria-label', '즐기는 법'); h.append(el('h2', '', '무엇부터 해 볼까요?'), btn('x', '✕', off, '닫기')); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', '손가락 빠르기');
  const paint = () => [...seg.children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === sp))); seg.append(...SPEED.map(([t], i) => btn('', t, () => { speed(i); paint(); }))); paint();
  p.append(el('span', '', '왜 있는지부터 말하고, 손가락이 하나씩 눌러 보여 줘요. 직접 눌러도 넘어가요'), seg);
  const wide = (c, src, name, line, act, fn) => { const b = btn('all9' + c, '', () => { off(); fn(); }), t = el('span'); t.append(el('b', '', name), el('small', '', line)); b.append(img(src), t, el('em', '', act)); return b; }, c9 = chain.at;
  g.append(wide(did.includes('all') ? ' did' : '', '/v5/lemon/wave.png', '처음부터 끝까지 이어 보기', '홈에서 시작해 러브트리를 이야기로 한 바퀴 돌아요. 가만히 보고만 있어도 돼요', '시작', () => start('all')),
    wide(' ev9', '/v5/lemon/glasses.png', '모든 메뉴 이어 보기', c9 ? LESSONS[ORDER[c9]].name + '부터 이어서 봐요' : '메뉴 ' + ORDER.length + '개의 단추를 하나도 빼지 않고 차례로 눌러 보여 줘요', c9 ? '이어서' : '시작', () => every(c9)),
    ...ORDER.map((k) => { const L = LESSONS[k], b = btn('c' + (did.includes(k) ? ' did' : '') + (k === cur ? ' now' : ''), '', () => { off(); start(k); }), t = el('span'); t.append(el('b', '', L.name), el('small', '', L.line)); b.append(img(pic(k)), t); return b; }));
  if (app()) f.append(btn('', '무엇이 있는지 카드로 보기', () => { off(); void Taste.look(); }), ' ', btn('', '글로 읽을래요', () => { off(); window.open('/v51/docs/', '_blank', 'noopener'); }));
  d.append(h, p, g, f); d.onclick = (e) => { if (e.target === d) off(); }; d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal();
}
// 다른 문서에서 이어 온 것(sessionStorage lt72.learnOn)과 주소의 ?learn=
let woke = false;
export async function wake() {
  if (woke) return; woke = true;
  if (app()) { for (let i = 0; i < 80 && !document.documentElement.classList.contains('up'); i++) await nap(100); await Store.ready?.().catch?.(() => {}); }
  let v = null; try { v = JSON.parse(flag('learnOn') || 'null'); } catch { /* 깨진 값 */ } flag('learnOn', null);
  if (v && Date.now() - v.t < 40000 && LESSONS[v.id]) { start(v.id, v.at, v.card ? 'on' : true); return; }
  const q = new URLSearchParams(location.search).get('learn'); if (LESSONS[q]) setTimeout(() => start(q), 600); else cover(null);
}
addEventListener('keydown', (e) => {
  if (!box || e.isComposing) return; const free = e.target === document.body || box.contains(e.target);
  if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); close(); } else if (free && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.stopImmediatePropagation(); e.preventDefault(); if (e.key === 'ArrowRight') next(); else void step(now.at - 1, true); }
}, true);
globalThis.Learn51 = { start, every, pick, close, here: () => start(page()), get on() { return !!box; }, get at() { return now.at; }, get id() { return now.id; }, get rows() { return rows; }, LESSONS, ORDER };
