// #3063 리모네: 구석의 내 친구와 그 창(디자인 v7.3 의 limo.js).
//   친구를 누르면 통통 튀고 창이 열린다. 창은 둘 중 하나다 — 가볍게 여는 말풍선 창, 옆에 붙이는 칸(왼쪽 · 오른쪽). 좁은 화면에서는 아래에서 올라오는 창 하나로 연다.
//   여기서 하는 일은 [순간 찾기] 하나다. 찾는 차례: ① 내 순간(화면이 이미 가진 자료에서 바로 · 내 메모도) ② 추천 트리(회원과 손님 모두) ③ 공개 순간(POST /api/public/moment-search 의 답을 아래에 이어 붙인다) ④ 유튜브(셋 다 없으면 바로, 결과가 있어도 맨 아래에 작게 — 담기 창의 찾아서 담기로 간다). limo-find.mjs 는 낱말 나누기와 맞은 글 자르기.
//   [AI에게 묻기]는 새로 만들지 않는다. ask.js 의 창과 대화 하나를 이 창이 있던 자리에 그대로 연다.
import { split, rank, cut } from './limo-find.mjs';

const { el, button } = LT;
const root = document.documentElement, WIDE = 1200;
const store = (k, v) => storeLocal(k, v), read = (k) => readLocal(k);
const IC = { left: 'M3 4h18v16H3zM10 4v16', right: 'M3 4h18v16H3zM14 4v16', pop: 'M4 5h16v11H11l-5 4v-4H4z', close: 'M5 5l14 14M5 19L19 5', up: 'M12 20V4M5 11l7-7 7 7', add: 'M12 5v14M5 12h14', in: 'M14 5h6v14h-6M4 12h11M11 8l4 4-4 4' };
const ic = (k) => '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="' + IC[k] + '"/></svg>';
const tool = (k, say, act) => { const b = button('', '', act, T(say)); b.title = T(say); b.innerHTML = ic(k); return b; };

// ---------- 뼈대 ----------
const host = el('div'), ball = button('', '', (e) => press(e)), face = el('img'), box = el('section');
host.id = 'limo'; ball.id = 'limoBall'; ball.hidden = true; ball.setAttribute('aria-haspopup', 'dialog'); face.alt = ''; face.draggable = false; ball.append(face);
box.id = 'limoBox'; box.hidden = true; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', T('limo_find'));
const head = el('header'), pic = el('img'), name = el('b');
pic.alt = '';
const toLeft = tool('left', 'limo_left', () => open('left')), toRight = tool('right', 'limo_right', () => open('right')), toPop = tool('pop', 'limo_pop', () => open('bub'));
const tuck = tool('in', 'limo_tuck', () => { store('limoOut', '0'); store('limoRest', '0'); close(); LT.toast(T('limo_tucked')); });
const shutBtn = tool('close', 'close', () => close());
head.append(pic, name, toLeft, toRight, toPop, tuck, shutBtn);
const log = el('div', 'lmLog'), form = el('form', 'lmForm'), inp = el('input'), send = el('button'), note = el('p', 'lmNote');
log.setAttribute('role', 'log'); log.setAttribute('aria-live', 'off');
inp.type = 'text'; inp.maxLength = 120; inp.autocomplete = 'off'; inp.spellcheck = false; inp.enterKeyHint = 'search';
send.type = 'submit'; send.innerHTML = ic('up'); send.ariaLabel = T('limo_find');
form.append(inp, send);
// 두 창에 같은 줄 하나: [순간 찾기 | AI에게 묻기]. 지금 창이 켜져 있다.
function tabs(now) {
  const w = el('div', 'lmTabs'); w.setAttribute('role', 'group'); w.setAttribute('aria-label', T('limo_tabs'));
  for (const [k, say, act] of [['find', 'limo_find', toFind], ['ask', 'ak_title', toAsk]]) { const b = button('', T(say), () => { if (k !== now) act(); }); b.dataset.k = k; b.setAttribute('aria-pressed', String(k === now)); w.append(b); }
  return w;
}
const askBox = document.getElementById('askBox');
box.append(head, tabs('find'), log, form, note);
askBox.querySelector('header').after(tabs('ask'));
host.append(ball, box); document.body.append(host);

let at = '', over = false, gen = 0, turn = 0, owner = null, seat = '';
const friend = () => T(Brand.nameKey(Brand.now)), away = () => read('limoOut') === '0';
// #3181 아래에서 쉬기: 화면 맨 아래에 머리만 내밀고 있다. 누르면 이 화면의 사용법을 한 줄 알려 주고 다시 내려간다(guide.js 의 peek). 이 브라우저가 기억한다.
const resting = () => !away() && read('limoRest') === '1';
function sit(v, x = null) { store('limoRest', v ? '1' : '0'); if (v && x !== null) store('limoRestX', String(Math.max(0, Math.min(1, x / innerWidth)))); if (v) store('limoOut', '1'); cur = null; dress(); settle(); }
function dress() {
  face.src = pic.src = Brand.src(Brand.now); name.textContent = friend();
  ball.ariaLabel = T(away() ? 'limo_back' : resting() ? 'gd_wake' : 'limo_open', { x: friend() }); ball.title = ball.ariaLabel;
  const big = log.querySelector('.lmHi img'); if (big) big.src = face.src;
}
new MutationObserver(dress).observe(root, { attributes: true, attributeFilter: ['data-brand'] });

// ---------- 통통: 친구마다 다른 것이 소리와 함께 오른다 ----------
const BITS = { heart: '♥♥♥♥♥', sleep: '☾✦☾✦☾', phones: '♪♫♪♫♪', rewind: '♫♪✦♪♫', glasses: '★✦★✦★', laugh: '♥★♥★♥', wave: '★♥★♥★' };
const TINT = { '♥': '#ff5d8f', '☾': '#8f7bd8', '✦': '#ffb52e', '★': '#ffb52e', '♪': '#2f9e8f', '♫': '#4f7fe0' };
function boing(r) {
  const x = r.left + r.width / 2, y = r.top + r.height * 0.3;
  Sound.pop(3, x); setTimeout(() => Sound.pop(6, x), 90);
  if (reduced()) return;
  [...(BITS[Brand.now] || BITS.laugh)].forEach((c, i) => {
    const b = el('i', 'lmBit', c); b.setAttribute('aria-hidden', 'true');
    b.style.cssText = 'left:' + x + 'px;top:' + y + 'px;color:' + TINT[c] + ';--dx:' + (i - 2) * 26 + 'px;--dy:' + (-70 - (i % 2) * 34) + 'px;animation-delay:' + i * 45 + 'ms';
    host.append(b); setTimeout(() => b.remove(), 1300);
  });
}
function press(e) {
  const r = ball.getBoundingClientRect();
  if (resting() && Guide51.peek(e?.detail === 0)) { boing(r); return; }
  if (away()) { store('limoOut', '1'); dress(); settle(); boing(r); return; }
  boing(r); open(read('limoMode') || 'bub');
}

// ---------- 자리: 단추 · 메뉴 · 재생기를 가리지 않는 곳 ----------
const shown = (e) => !!e && e.getClientRects().length > 0;
const TOUCH = 'button,a[href],input,textarea,select,summary,label,iframe,video,[role=button],[role=slider],[role=link],[tabindex]:not([tabindex="-1"])';
const roots = () => [document, ...['door', 'arcade'].map((id) => document.getElementById(id)?.shadowRoot).filter(Boolean)];
// 트리의 영상 칸은 틀기 전에도 재생기 자리로 본다.
const films = () => roots().flatMap((r) => [...r.querySelectorAll('iframe,#seeStage')]).filter(shown).map((e) => e.getBoundingClientRect()).filter((r) => r.width > 40 && r.height > 40);
const cross = (a, b, gap = 0) => a.left < b.right + gap && a.right > b.left - gap && a.top < b.bottom + gap && a.bottom > b.top - gap;
const rectAt = (x, y, s) => ({ left: x, top: y, right: x + s, bottom: y + s });
function under(x, y) {
  let e = document.elementFromPoint(x, y);
  while (e?.shadowRoot) { const i = e.shadowRoot.elementFromPoint(x, y); if (!i || i === e) break; e = i; }
  for (let p = e; p; p = p.getRootNode().host) { const b = p.closest(TOUCH); if (b) return b; }
  return e && getComputedStyle(e).cursor === 'pointer' ? e : null;
}
// 목록 화면(트리 · 순간 · 러비 · 순위)은 카드가 빽빽하고 보는 모양이 자주 바뀐다 — 누름 칸이 조금도 없는 곳에만 앉는다.
const inList = () => ['/trees', '/moments', '/lovees', '/rank'].includes(LT.here().split('?')[0]);
// 좁은 화면의 나의 공간도 같다(#3181): [새 트리] 카드의 귀퉁이를 덮지 않는다.
const tight = () => inList() || innerWidth <= 760 && LT.here().split('?')[0] === '/space';
// 다른 화면의 큰 카드는 귀퉁이만 덮을 수 있다. 가운데와 네 변의 한가운데는 늘 눌린다. 작은 단추 · 글 쓰는 칸 · 재생기는 조금도 덮지 않는다.
// h: 아래에서 쉴 때의 높이. 그때는 바닥에 붙어 있으므로 제 칸 아래는 보지 않는다.
function free(x, y, s, players, h = 0) {
  const me = { ...rectAt(x, y, s), bottom: y + (h || s) }, strict = tight();
  if (players.some((r) => cross(me, r, 6))) return false;
  const seen = new Set(), n = Math.ceil((s + 10) / 11);      // 작은 단추의 넓힌 누름 칸에도 걸치지 않게 사방 5px 을 더 본다
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
    const b = under(x - 5 + (s + 10) * i / n, h ? y - 5 + (h + 4) * j / n : y - 5 + (s + 10) * j / n);
    if (!b || seen.has(b)) continue;
    seen.add(b); if (strict) return false;
    const r = b.getBoundingClientRect(), a = Math.max(0, Math.min(me.right, r.right) - Math.max(x, r.left)) * Math.max(0, Math.min(me.bottom, r.bottom) - Math.max(y, r.top));
    if (b.matches('iframe,video,input,textarea,select') || Math.min(r.width, r.height) < 88 || a > r.width * r.height * 0.28) return false;
    const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
    if ([[cx, cy], [r.left, cy], [r.right, cy], [cx, r.top], [cx, r.bottom]].some(([px, py]) => px > x - 6 && px < me.right + 6 && py > y - 6 && py < me.bottom + 6)) return false;
  }
  return true;
}
const spot = () => { const p = readJson('limoSpot', null); return p && typeof p === 'object' ? { left: !!p.left, y: Math.max(0, Math.min(1, Number(p.y) || 0)) } : { left: false, y: 1 }; };
// 이때는 친구가 나오지 않는다: 담기 · 심기 · 놀이판 · 넘겨 보는 화면 · 전체 보기 · 창이 떠 있을 때 · 자판이 올라왔을 때
const FULL = '#composer:not([hidden]),#planting:not([hidden]),#mapAll:not([hidden]),#treePage.bigStage,#treePage.lpFull,#see.fs';
const full = () => !!globalThis.Arcade?.on || root.classList.contains('popOn') || [...document.querySelectorAll(FULL)].some(shown);
const busy = () => !root.classList.contains('up') || !!at || Ask51.on || !!globalThis.Guide51?.on || full() || root.classList.contains('typing') || !!document.querySelector('dialog[open]') || shown($('reel')) || shown($('loadFail'));
let cur = null;      // 지금 앉은 자리 {left, y, view}
const view = () => LT.here() + ' ' + innerWidth + 'x' + innerHeight + (away() ? ' in' : '');
function seatBall() {
  if (resting()) return seatRest();
  const s = away() ? 44 : innerWidth <= 760 || innerHeight <= 500 ? 56 : 64, edge = away() ? 0 : 10;
  const menu = document.getElementById('menu'), foot = menu.parentNode === document.body && shown(menu) ? menu.getBoundingClientRect().height : 0;
  const top = (shown($('homeTop')) ? $('homeTop').getBoundingClientRect().bottom : 0) + 6, end = innerHeight - foot - s - 10;
  if (end < top) return null;
  const want = spot(), players = films(), wide = root.clientWidth, xOf = (left) => (left ? edge : wide - s - edge), y0 = Math.min(end, Math.max(top, want.y * innerHeight));
  host.classList.add('probe');
  try {
    if (cur && cur.view === view() && cur.y <= end && cur.y >= top && free(xOf(cur.left), cur.y, s, players)) return { ...cur, s, x: xOf(cur.left) };
    const rows = [y0]; for (let y = end; y >= top; y -= 16) rows.push(y);
    rows.sort((a, b) => Math.abs(a - y0) - Math.abs(b - y0));
    for (const left of [want.left, !want.left]) for (const y of rows) if (free(xOf(left), y, s, players)) return { left, y, s, x: xOf(left) };
  } finally { host.classList.remove('probe'); }
  return null;
}
function seatRest() {
  const s = 56, h = 44, menu = document.getElementById('menu'), foot = menu.parentNode === document.body && shown(menu) ? menu.getBoundingClientRect().height : 0, y = innerHeight - foot - h, wide = root.clientWidth, players = films();
  const want = Math.max(6, Math.min(wide - s - 6, Number(read('limoRestX') ?? 0.03) * wide || 6)), xs = [want]; for (let x = 6; x <= wide - s - 6; x += 20) xs.push(x);
  const top = innerHeight * 0.6;      // 화면 아래쪽에서만 쉰다. 거기에 빈 데가 없으면 구석의 친구처럼 나오지 않는다
  xs.sort((a, b) => Math.abs(a - want) - Math.abs(b - want)); host.classList.add('probe');
  // 바닥에 단추가 늘어선 화면에서는 그 바로 위, 비어 있는 가장 낮은 데에 앉는다.
  try { for (let at = y; at >= top; at -= 10) for (const x of xs) if (free(x, at, s, players, h)) return { left: false, y: at, s, h, x, rest: true }; } finally { host.classList.remove('probe'); }
  return null;
}
let drag = null, timer = 0, last = 0;
function settle() {
  clearTimeout(timer); timer = 0; last = performance.now();
  if (owner !== null && owner !== (Store.nick || '')) wipe();
  prune();
  if (at && full()) { hideBox(); Reach.uncover(box); }
  if (at) fit(false);
  if (seat && Ask51.on) lay(askBox, seat);
  if (drag) return;
  // 목록의 카드가 자리를 잡는 중이면 멎은 뒤에 앉는다.
  if (inList() && moving()) { ball.hidden = true; soon(200); return; }
  const go = busy() ? null : seatBall();
  if (!go) { ball.hidden = true; return; }
  cur = { left: go.left, y: go.y, view: view() };
  ball.style.cssText = 'left:' + go.x + 'px;top:' + go.y + 'px;width:' + go.s + 'px;height:' + (go.h || go.s) + 'px';
  ball.classList.toggle('rest', !!go.rest);
  ball.classList.toggle('left', go.left); ball.classList.toggle('in', away()); ball.hidden = false;
}
// 화면이 바뀌면 다시 본다. 아무리 자주 바뀌어도 0.4초에 한 번만.
// 그사이 앉은 자리에 단추나 재생기가 새로 나왔으면 먼저 숨고, 그다음에 새 자리를 찾는다.
const moving = () => document.getAnimations().some((a) => a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming().endTime) && !host.contains(a.effect?.target));
let peek = 0, more1 = false;
function clear() {
  const r = ball.getBoundingClientRect(); host.classList.add('probe');
  try { if (busy() || !free(r.left, r.top, r.width, films(), ball.classList.contains('rest') ? r.height : 0)) ball.hidden = true; } finally { host.classList.remove('probe'); }
}
const glance = () => { if (!ball.hidden && !drag && !peek) { clear(); peek = requestAnimationFrame(() => { peek = 0; if (more1) { more1 = false; glance(); } }); } else if (peek) more1 = true; };      // 바뀐 바로 그때 한 번, 그다음은 그림 한 장에 한 번만
const soon = (ms = 120) => { if (!timer) timer = setTimeout(settle, Math.max(ms, 400 - (performance.now() - last))); };
new MutationObserver((list) => { if (list.some((m) => !host.contains(m.target))) { if (!drag && inList() && list.some((m) => m.type === 'childList' && !host.contains(m.target))) ball.hidden = true; glance(); soon(); } }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden', 'open'] });
new MutationObserver(() => soon()).observe(root, { attributes: true, attributeFilter: ['class'] });
addEventListener('resize', () => { if (!drag) ball.hidden = true; soon(0); }); addEventListener('popstate', () => soon(0)); document.addEventListener('click', () => soon(250), true); document.addEventListener('load', () => soon(), true);
document.addEventListener('scroll', () => {
  glance();      // 굴러온 단추나 재생기 위에 얹히지 않는다
  clearTimeout(timer); timer = setTimeout(settle, 160);
}, { capture: true, passive: true });

// 글꼴이나 그림이 늦게 와 카드가 밀려도(요소는 그대로) 목록에서는 먼저 숨고 다시 앉는다.
const shift = () => { if (!drag && inList()) ball.hidden = true; soon(); }, sizes = new ResizeObserver(shift);
for (const id of ['trBody', 'mmGrid', 'lvBody', 'rankPage']) { const e = document.getElementById(id); if (e) sizes.observe(e); }
document.fonts?.addEventListener?.('loadingdone', shift);

// 끌어 옮긴다. 놓으면 가까운 쪽 가장자리에 붙고, 그 자리를 이 기기가 기억한다.
let moved = false;
ball.addEventListener('pointerdown', (e) => { moved = false; if (e.button || away()) return; const r = ball.getBoundingClientRect(); drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, x: e.clientX, y: e.clientY, s: r.width, on: false }; ball.setPointerCapture(e.pointerId); });
ball.addEventListener('pointermove', (e) => {
  if (!drag || !drag.on && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 7) return;
  if (!drag.on) { drag.on = moved = true; ball.classList.add('drag'); ball.classList.remove('rest'); ball.style.height = drag.s + 'px'; }
  const x = Math.max(0, Math.min(innerWidth - drag.s, e.clientX - drag.dx)), y = Math.max(0, Math.min(innerHeight - drag.s * 0.4, e.clientY - drag.dy));
  drag.to = { x, y };
  if (films().some((f) => cross(rectAt(x, y, drag.s), f, 4))) return;      // 끄는 동안에도 재생기 위로는 지나가지 않는다
  ball.style.left = x + 'px'; ball.style.top = y + 'px';
});
const atFoot = (y, s) => { const menu = $('menu'); return y > innerHeight - (menu.parentNode === document.body && shown(menu) ? menu.getBoundingClientRect().height : 0) - s * 0.95; };
const drop = () => {
  const d = drag; drag = null; ball.classList.remove('drag');
  if (!d?.on) return;
  if (atFoot(d.to.y, d.s)) { sit(true, d.to.x); LT.toast(T('gd_rested')); return; }      // 맨 아래에 놓으면 거기서 쉰다
  store('limoRest', '0'); dress();
  store('limoSpot', JSON.stringify({ left: d.to.x + d.s / 2 < innerWidth / 2, y: d.to.y / innerHeight })); cur = null; settle();
};
ball.addEventListener('pointerup', drop); ball.addEventListener('pointercancel', drop); ball.ondragstart = () => false;
ball.addEventListener('click', (e) => { if (moved) { e.preventDefault(); e.stopImmediatePropagation(); moved = false; } }, true);

// ---------- 창의 자리 ----------
const narrow = () => innerWidth <= 760;
const canSide = () => innerWidth >= WIDE && $('door').hidden;
// 창을 놓는다. 재생기를 덮지 않는 쪽을 고르고, 그런 자리가 없으면 거짓을 돌려준다.
function lay(b, mode) {
  const put = (k, v) => b.style.setProperty(k, v), players = films();
  b.dataset.seat = mode; b.removeAttribute('data-low'); root.toggleAttribute('data-limo-open', true);
  if (mode === 'left' || mode === 'right') { root.dataset.limoSide = mode; return true; }
  delete root.dataset.limoSide;
  if (narrow() && innerHeight > innerWidth) {      // 아래에서 올라오는 창
    const menu = $('menu'), foot = shown(menu) ? menu.getBoundingClientRect().height : 0, tall = Math.min(innerHeight * 0.66, 620), low = Math.max(0, ...players.map((r) => r.bottom)), room = innerHeight - foot - low - 8;
    const ok = !low || room >= tall || room >= 300; const high = Math.round(ok && low ? Math.min(tall, room) : tall); put('--lm-h', high + 'px'); b.toggleAttribute('data-low', high < 400); return ok;
  }
  const low = innerHeight <= 500, w = Math.min(372, innerWidth - 24), h = Math.min(560, innerHeight - (low ? 16 : 96)), gap = low ? 8 : 18, mine = spot().left;
  const menu = $('menu'), foot = narrow() && shown(menu) ? menu.getBoundingClientRect().height : 0, high = Math.min(h, innerHeight - foot - gap * 2);
  const tries = [];
  for (const left of [mine, !mine]) for (const [ww, hh] of [[w, high], [w, 300], [300, high], [300, 300]]) if (ww <= w && hh <= high) tries.push({ left, ww, hh });
  const box = (c) => { const x = c.left ? gap : innerWidth - gap - c.ww, bottom = innerHeight - foot - gap; return { left: x, right: x + c.ww, top: bottom - c.hh, bottom }; };
  const good = tries.find((c) => !players.some((r) => cross(box(c), r, 4))), c = good || tries[0];
  b.toggleAttribute('data-low', c.hh < 400); put('--lm-w', c.ww + 'px'); put('--lm-h', c.hh + 'px'); put('--lm-b', foot + gap + 'px'); b.dataset.left = String(c.left); put('--lm-x', gap + 'px');
  return !!good;
}
const unlay = (b) => { delete b.dataset.seat; b.removeAttribute('data-low'); delete root.dataset.limoSide; root.removeAttribute('data-limo-open'); };
const restFilms = () => { TreePage.rest(); Reel.rest(); Places.rest(); };
// first: 막 열 때. 재생기를 덮을 수밖에 없으면 영상을 쉬게 하고 연다. 연 뒤에 재생기가 새로 나오면 창을 닫아 비킨다.
function fit(first) {
  const mode = at === 'bub' || !canSide() ? 'bub' : at, ok = lay(box, mode);
  toLeft.hidden = !canSide() || mode === 'left'; toRight.hidden = !canSide() || mode === 'right'; toPop.hidden = mode === 'bub';
  if (ok) { over = false; return; }
  if (first) { over = true; restFilms(); } else if (!over) close();
}

// ---------- 여닫기 ----------
const toWrite = () => (Reach.quiet() ? shutBtn : inp);
function open(mode = 'bub') {
  if (Ask51.stale) { location.reload(); return; }      // 앞사람의 화면이 남아 있다
  const was = !!at, home = was ? null : Reach.mark(() => ball, () => document.getElementById('aiGo'), () => document.getElementById('brandToggle'));
  if (Ask51.on) Ask51.close();
  at = ['left', 'right'].includes(mode) ? mode : 'bub';
  if (canSide() || at === 'bub') store('limoMode', at);
  owner = Store.nick || ''; box.hidden = false; ball.hidden = true; paint(); fit(true);
  if (!log.firstChild) hello();
  prune();
  if (was) { if (!box.contains(document.activeElement)) Reach.put(shutBtn); return; }
  Reach.cover(box, home, { first: toWrite(), when: narrow });
}
function hideBox() { at = ''; over = false; box.hidden = true; unlay(box); }
function close() { if (!at) return; hideBox(); settle(); Reach.uncover(box); }
function paint() {
  dress(); const guest = !Store.nick;
  inp.placeholder = inp.ariaLabel = T('limo_ph'); note.textContent = T(guest ? 'limo_noteGuest' : 'limo_note');
}
// 같은 대화 하나를 이 창이 있던 자리에 연다. 손님은 로그인 창.
function toAsk() {
  if (!Store.nick) { LT.login(); return; }
  const mode = at && canSide() ? at : 'bub';
  hideBox(); settle(); Reach.uncover(box); seat = mode; Ask51.open();
  if (Ask51.on) { if (!lay(askBox, seat)) restFilms(); } else seat = '';
}
function toFind() { const mode = seat || (canSide() ? 'right' : 'bub'); Ask51.close(); open(mode); }
// ask.js 가 창을 여닫을 때마다 부른다. 두 창이 함께 떠 있는 일은 없다.
function asked(on) {
  if (on) { if (at) { hideBox(); Reach.uncover(box); } } else if (seat) { seat = ''; unlay(askBox); }
  settle();
}
document.addEventListener('keydown', (e) => {
  if (!at || e.key !== 'Escape' || e.isComposing || e.keyCode === 229 || document.querySelector('dialog[open]')) return;
  if (!narrow() && !box.contains(document.activeElement) && document.activeElement !== document.body) return;      // 넓은 화면에서는 뒤 화면의 Esc 를 빼앗지 않는다
  e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); close();
}, true);

// ---------- 찾기 ----------
const people = (text) => People.of({ videoTitle: text }), opt = { people, nameOf: People.name, also: (w, text) => Topic.query(w)(text) };
const put = (...n) => { log.querySelector('.lmHi')?.remove(); log.append(...n); };
const say = (text, ...more) => { const w = el('div', 'lmSay'); w.append(el('p', '', text), ...more.filter(Boolean)); return w; };
// 보여 줄 낱말: 내 순간(손님은 고른 트리)에 실제로 나오는 사람
function ideas() {
  if (Store.nick) return Taste.auto().filter((k) => k[0] === 'p').slice(0, 3).map(Taste.name);
  return [...new Set(SITE.trees.flatMap((t) => t.moments.flatMap((m) => People.of(m))))].slice(0, 3).map(People.name);
}
function hello() {
  const w = el('div', 'lmHi'), img = el('img'), row = el('div', 'lmIdeas'); img.alt = ''; img.src = Brand.src(Brand.now);
  img.onclick = () => boing(img.getBoundingClientRect());
  row.append(...ideas().map((x) => button('', x, () => look(x))));
  row.append(button('lmUse', T('gd_open'), () => { close(); Guide51.open(); }));
  w.append(img, el('b', '', T('limo_hi')), el('p', '', T('limo_hiSay')), row); log.replaceChildren(w);
}
// 찾는 차례: ① 내 순간(화면이 이미 가진 자료, 서버를 기다리지 않는다) ② 추천 트리(회원과 손님 모두) ③ 공개 순간(서버 답을 아래에 이어 붙인다) ④ 유튜브(셋 다 없으면 바로, 결과가 있어도 맨 아래에 작게).
const ownRows = () => (Store.nick ? Store.trees.flatMap((t) => (t.moments || []).filter((m) => !m.out).map((m) => ({ m, t, mine: true, fields: { memo: m.memo, note: m.note, title: m.videoTitle, tree: t.name } }))) : []);
const guestRows = () => (Array.isArray(SITE?.trees) ? SITE.trees.flatMap((t, i) => (t.moments || []).filter((m) => !m.out).map((m) => ({ m, t: { ...t, key: 's' + i, shelf: true }, mine: false, fields: { note: m.note, title: m.videoTitle, tree: LT.list(t.name, t.who) } }))) : []);
// 서버가 이미 공개·숨김·차단·가림을 거른 공개 순간만 돌려준다. 화면은 받은 것만 그리고, 없을 때와 실패를 가른다.
const searchRow = (item) => {
  const id = String(item?.id ?? item?.momentId ?? ''), shareId = String(item?.shareId || ''), videoId = String(item?.videoId || '');
  if (!id || !shareId || !/^[\w-]{11}$/.test(videoId)) return null;
  const s = Number.isInteger(item?.startSeconds) ? item.startSeconds : null, e = Number.isInteger(item?.endSeconds) ? item.endSeconds : null;
  const whole = s === null && e === null, start = whole ? 0 : (s ?? 0), end = whole ? 0 : (e !== null && e > start ? e : start + 60);
  const m = { momentKey: id, id: videoId, start, hit: start, end, whole, out: false, note: String(item.note || ''), memo: '', videoTitle: String(item.title || ''), vertical: false };
  const t = { key: shareId, name: String(item.treeTitle || '') || T('lovetree'), who: String(item.owner?.handle || ''), mine: false, shelf: false };
  const text = m.note.trim() || m.videoTitle.trim() || t.name;
  return { m, t, mine: false, text };
};
let ctrl = null;
// 유튜브로 가는 길: 담기 창의 찾아서 담기(FindAdd.open)에 찾는 말만 채워 연다. 저절로 찾지 않는다 — 사람이 [찾기]를 눌러야 유튜브 찾기가 나간다(하루 허용량이 적다). 손님은 지금의 가입 흐름을 따른다.
function toYoutube(text) {
  if (!Store.nick) { LT.login(); return; }
  if (typeof FindAdd !== 'object') return;
  close();
  FindAdd.open(text);
}
const ytButton = (text, small) => button('lmOut' + (small ? ' lmOutSmall' : ''), T('limo_ytAdd'), () => toYoutube(text));
async function look(text) {
  const mark = ++turn, guest = !Store.nick;
  owner = Store.nick || '';
  ctrl?.abort(); const c = ctrl = new AbortController();      // 앞 요청은 끊고, 늦게 온 앞 결과는 버린다
  log.querySelectorAll('[data-limo-search]').forEach((x) => x.remove());      // 이 창에는 마지막 찾기의 결과만 남긴다
  const block = (node) => { node.dataset.limoSearch = '1'; log.append(node); return node; };
  const me = el('p', 'lmMe', text); me.dataset.limoSearch = '1'; put(me); me.scrollIntoView({ block: 'start' });
  const q = split(text, opt), words = [...new Set(q.words.map((w) => String(w.alt[0] || '').trim()).filter(Boolean))];
  if (!words.length) { block(say(T('limo_more'))); me.dataset.limoDone = '1'; Reach.say(T('limo_more')); return; }
  // ① 내 순간 — 화면이 이미 가진 자료에서 바로 그린다. 서버를 기다리지 않는다. 내 메모도 찾되 내 메모와 내 순간은 서버로 보내지 않는다.
  const mineRows = guest ? [] : rank(q, ownRows(), opt);
  if (mineRows.length) { block(say(T('limo_ownN', { n: mineRows.length }), list(mineRows, q))); Reach.say(T('limo_ownN', { n: mineRows.length })); }
  // ② 추천 트리 — 회원과 손님 모두. 찾을 때 한 번만 추천 트리 순간 전체를 받고 첫 화면에서는 받지 않는다.
  if (typeof Data51 === 'object' && typeof Data51.all === 'function') { try { await Data51.all(); } catch { /* 받지 못하면 지금 가진 자료만으로 찾는다 */ } }
  if (mark !== turn) return;
  const pickRows = rank(q, guestRows().filter((r) => typeof Safe !== 'object' || Safe.shows(r.t, r.m)), opt);
  if (pickRows.length) { block(say(T('limo_pickN', { n: pickRows.length }), list(pickRows, q))); Reach.say(T('limo_pickN', { n: pickRows.length })); }
  // ③ 공개 순간 — 서버 답이 오면 아래에 이어 붙인다. 이미 나온 줄의 자리는 그대로 둔다.
  const wait = block(say(T('limo_wait')));
  let items = [], failed = false, ownShares = new Set();
  try {
    if (!guest) {
      // 이 창에 앞사람의 것이 남지 않게, 지금 로그인한 회원이 그대로인지 먼저 본다(ask.js 와 같은 물음).
      await Ask51.confirm(); if (mark !== turn) return;
      ownShares = new Set((await Promise.all(Store.trees.map((t) => account.treeShare(t.key).catch(() => '')))).filter(Boolean));      // 별명이 없는 사람의 트리도 내 공개 번호로 뺀다
      if (mark !== turn) return;
    }
    // 찾는 말은 본문으로만 보낸다 — 주소·기록에 남기지 않는다. 내 메모와 내 순간은 보내지 않는다.
    const res = await fetch('/api/public/moment-search', {
      method: 'POST', credentials: 'same-origin', signal: c.signal,
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify({ words })
    });
    if (!res.ok) throw new Error('search');
    const data = await res.json();
    if (!data || !Array.isArray(data.items)) throw new Error('search');
    items = data.items;
  } catch { if (mark !== turn) return; failed = true; }
  if (mark !== turn) return;
  const mineKeys = new Set(mineRows.map((r) => r.m.momentKey));
  for (const t of guest ? [] : Store.trees) for (const m of t.moments || []) mineKeys.add(m.momentKey);
  const got = failed ? [] : items.map(searchRow).filter(Boolean).filter((r) => !mineKeys.has(r.m.momentKey) && !ownShares.has(r.t.key)).filter((r) => typeof Safe !== 'object' || Safe.shows(r.t, r.m));
  // ④ 유튜브 — 셋 다 없으면 바로 크게, 결과가 있어도 맨 아래에 작게 둔다.
  if (failed) {
    const fail = el('div', 'lmFail'), retry = button('', T('loadFailedRetry'), () => look(text));
    fail.append(el('span', '', T('limo_fail')), retry);
    wait.replaceChildren(fail);
    Reach.say(T('limo_fail') + ' ' + T('loadFailedRetry'));
    block(ytButton(text, true));
  } else if (got.length) {
    const node = say(T('limo_publicN', { n: got.length }), list(got, q));
    wait.replaceChildren(...node.childNodes);
    Reach.say(T('limo_publicN', { n: got.length }));
    block(ytButton(text, true));
  } else if (mineRows.length + pickRows.length) {
    wait.remove();
    block(ytButton(text, true));
  } else {
    const node = say(T(guest ? 'limo_noneGuest' : 'limo_none'), ytButton(text, false));
    wait.replaceChildren(...node.childNodes);
    Reach.say(T(guest ? 'limo_noneGuest' : 'limo_none'));
  }
  me.dataset.limoDone = '1';
}
const live = new Map();      // 보이는 줄 → 그 순간(나중에 가리거나 차단하면 바로 뺀다)
function list(rows, q) {
  const w = el('div', 'lmList'), few = 5;
  const row = (r) => {
    const line = el('div', 'lmRow'), go = button('lmGo', '', () => visit(r)), img = LT.pic(el('img'), { ...r.m, thumb: true }), words = el('span'), b = el('b'), from = el('small');
    img.alt = ''; const [x, y, z] = cut(r.text || LT.line(r.m) || r.t.name, q); b.append(x, ...(y ? [el('mark', '', y)] : []), z);
    from.append(el('i', '', r.mine ? T('limo_mine') : r.t.shelf ? T('lovetreePick') : r.t.who || T('sfUnnamed')), ' ' + r.t.name);
    words.append(b, from); go.append(img, words); line.append(go);
    if (!r.mine) { const add = button('lmAdd', '', () => choose(r, line), T('limo_add', { x: LT.line(r.m) || r.t.name })); add.title = T('saveHere'); add.innerHTML = ic('add'); line.append(add); live.set(line, r); }
    return line;
  };
  w.append(...rows.slice(0, few).map(row));
  if (rows.length > few) { const more = button('lmMore', T('showMore') + ' ' + (rows.length - few), () => { const next = rows.slice(few).filter((r) => r.mine || r.t.shelf || typeof Safe !== 'object' || Safe.shows(r.t, r.m)).map(row); more.replaceWith(...next); next[0]?.querySelector('button').focus({ preventScroll: true }); }); w.append(more); }
  return w;
}
function prune() { for (const [line, r] of live) if (!line.isConnected) { if (!log.contains(line)) live.delete(line); } else if (!r.mine && !Safe.shows(r.t, r.m)) { line.remove(); live.delete(line); } }
function visit(r) { if (narrow() || innerHeight <= 500) { hideBox(); Reach.uncover(box); } LT.go((r.t.shelf ? '/tree?g=' : '/tree?t=') + encodeURIComponent(r.t.key), { at: r.m.momentKey, play: true }); soon(0); }
// 담기: 넘겨 보는 화면(reel.js)의 담기와 같은 길 — 새 트리나 내 트리를 고르면 뿌리를 내리며 심어진다.
function choose(r, line) {
  if (!Store.nick) { plant(r, null); return; }
  const had = line.nextElementSibling; if (had?.classList.contains('lmWhere')) { had.remove(); return; }
  log.querySelectorAll('.lmWhere').forEach((x) => x.remove());
  const w = el('div', 'lmWhere'); w.setAttribute('role', 'group'); w.setAttribute('aria-label', T('limo_where'));
  w.append(el('small', '', T('limo_where')), button('', T('newTreePlus'), () => plant(r, null)), ...Store.trees.map((t) => button('', t.name, () => plant(r, t))));
  line.after(w); w.querySelector('button').focus({ preventScroll: true }); w.scrollIntoView({ block: 'nearest' });
}
function plant(r, into) {
  const { t, m } = r, one = { ...m, momentKey: newKey(), memo: '' };
  const work = async () => {
    let key;
    if (!t.shelf) key = (await account.take(t.key, { momentKey: m.momentKey, ...(into ? { into: into.key } : {}) })).key;
    else if (into) key = (await account.add(into.key, [one])).key;
    else key = (await account.save({ name: t.name, kind: 'basic', skin: 'mind', moments: [one] })).key;
    await Store.load(); return key;
  };
  hideBox(); Reach.uncover(box);
  const base = into || { ...t, characterId: Store.me?.characterId || t.characterId };
  Planting.start({ ...base, moments: into ? [...into.moments, m] : [m], draft: false, mine: false }, work);
}
form.onsubmit = (e) => { e.preventDefault(); const v = inp.value.trim(); if (!v) return; inp.value = ''; look(v); };
inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.isComposing || e.keyCode === 229)) e.preventDefault(); if (e.key !== 'Escape' && e.key !== 'Tab') e.stopPropagation(); });

// 회원이 바뀌거나 나가면 찾은 것도 남기지 않는다(ask.js 의 wipe 가 함께 부른다).
function wipe() { gen++; turn++; ctrl?.abort(); ctrl = null; owner = null; live.clear(); inp.value = ''; if (at) { owner = Store.nick || ''; paint(); log.replaceChildren(); hello(); } else log.replaceChildren(); }

// 안내 친구(guide.js)도 같은 자리 규칙을 쓴다: 단추 · 칸 · 재생기를 가리지 않는 곳인가
const fits = (x, y, s) => { host.classList.add('probe'); try { return free(x, y, s, films()); } finally { host.classList.remove('probe'); } };
globalThis.Limo51 = { sit, resting, atFoot, fits, open, close, look, wipe, asked, settle, films, boing, full, get on() { return !!at; } };
paint(); soon(0);
document.fonts?.ready.then(() => soon());
