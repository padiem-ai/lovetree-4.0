// #3063 리모네: 구석의 내 친구와 순간 찾기. #3184 부터 창은 하나다 — 친구를 누르면 통통 튀고 AI 창(ask.js 의 #askBox)이 작게 열린다.
//   여기서 하는 일은 셋이다: 친구가 앉을 자리, 창이 앉을 자리(재생기를 덮지 않는 곳), 순간 찾기(look)와 찾은 줄 그리기(list).
//   찾는 차례: ① 내 순간(화면이 이미 가진 자료에서 바로 · 내 메모도) ② 추천 트리(회원과 손님 모두) ③ 공개 순간(POST /api/public/moment-search 의 답을 아래에 이어 붙인다) ④ 유튜브(셋 다 없으면 바로, 결과가 있어도 맨 아래에 작게 — 담기 창의 찾아서 담기로 간다). limo-find.mjs 는 낱말 나누기와 맞은 글 자르기.
import { split, rank, cut } from './limo-find.mjs';

const { el, button } = LT;
const root = document.documentElement, WIDE = 1200;
const store = (k, v) => storeLocal(k, v), read = (k) => readLocal(k);
const IC = { add: 'M12 5v14M5 12h14' };
const ic = (k) => '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="' + IC[k] + '"/></svg>';

// ---------- 뼈대 ----------
const host = el('div'), ball = button('', '', (e) => press(e)), face = el('img'), askBox = document.getElementById('askBox');
host.id = 'limo'; ball.id = 'limoBall'; ball.hidden = true; ball.setAttribute('aria-haspopup', 'dialog'); face.alt = ''; face.draggable = false; ball.append(face);
host.append(ball); document.body.append(host);

let over = false, turn = 0;
const friend = () => T(Brand.nameKey(Brand.now)), away = () => read('limoOut') === '0';
// #3181 아래에서 쉬기: 화면 맨 아래에 머리만 내밀고 있다. 누르면 이 화면의 사용법을 한 줄 알려 주고 다시 내려간다(guide.js 의 peek). 이 브라우저가 기억한다.
const resting = () => !away() && read('limoRest') === '1';
function sit(v, x = null) { store('limoRest', v ? '1' : '0'); if (v && x !== null) store('limoRestX', String(Math.max(0, Math.min(1, x / innerWidth)))); if (v) store('limoOut', '1'); cur = null; dress(); settle(); }
function dress() {
  face.src = Brand.src(Brand.now);
  ball.ariaLabel = T(away() ? 'limo_back' : resting() ? 'gd_wake' : 'limo_open', { x: friend() }); ball.title = ball.ariaLabel;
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
  boing(r); Ask51.open('small');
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
const busy = () => !root.classList.contains('up') || Ask51.on || !!globalThis.Guide51?.on || full() || root.classList.contains('typing') || !!document.querySelector('dialog[open]') || shown($('reel')) || shown($('loadFail'));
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
  Ask51.owner();
  prune();
  if (Ask51.on && full()) Ask51.close();
  if (Ask51.on) seat(false);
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
const ours = (n) => host.contains(n) || askBox.contains(n);
new MutationObserver((list) => { if (list.some((m) => !ours(m.target))) { if (!drag && inList() && list.some((m) => m.type === 'childList' && !ours(m.target))) ball.hidden = true; glance(); soon(); } }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden', 'open'] });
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
const side = () => (read('askSide') === 'left' ? 'left' : 'right');
function lay(b, mode) {
  const put = (k, v) => b.style.setProperty(k, v), players = films(), big = mode === 'big';
  b.dataset.seat = big ? 'bub' : mode; b.removeAttribute('data-low'); root.toggleAttribute('data-limo-open', true);
  if (mode === 'left' || mode === 'right') { root.dataset.limoSide = mode; return true; }
  delete root.dataset.limoSide;
  if (narrow() && innerHeight > innerWidth) {      // 아래에서 올라오는 창
    const menu = $('menu'), foot = shown(menu) ? menu.getBoundingClientRect().height : 0, tall = big ? innerHeight * 0.86 - foot : Math.min(innerHeight * 0.66, 620), low = Math.max(0, ...players.map((r) => r.bottom)), room = innerHeight - foot - low - 8;
    const ok = !low || room >= tall || room >= 240; const high = Math.round(ok && low ? Math.min(tall, room) : tall); put('--lm-h', high + 'px'); b.toggleAttribute('data-low', high < 400); return ok;
  }
  const low = innerHeight <= 500, w = Math.min(big ? 460 : 372, innerWidth - 24), h = Math.min(big ? 1200 : 640, innerHeight - (low ? 16 : 96)), gap = low ? 8 : 18, mine = spot().left;
  const menu = $('menu'), foot = narrow() && shown(menu) ? menu.getBoundingClientRect().height : 0, high = Math.min(h, innerHeight - foot - gap * 2);
  const tries = [];
  for (const left of [mine, !mine]) for (const [ww, hh] of [[w, high], [w, 480], [w, 300], [300, high], [300, 300], [300, 240]]) if (ww <= w && hh <= high) tries.push({ left, ww, hh });
  const box = (c) => { const x = c.left ? gap : innerWidth - gap - c.ww, bottom = innerHeight - foot - gap; return { left: x, right: x + c.ww, top: bottom - c.hh, bottom }; };
  const good = tries.find((c) => !players.some((r) => cross(box(c), r, 4))), c = good || tries[0];
  b.toggleAttribute('data-low', c.hh < 400); put('--lm-w', c.ww + 'px'); put('--lm-h', c.hh + 'px'); put('--lm-b', foot + gap + 'px'); b.dataset.left = String(c.left); put('--lm-x', gap + 'px');
  return !!good;
}
const unlay = (b) => { delete b.dataset.seat; b.removeAttribute('data-low'); delete root.dataset.limoSide; root.removeAttribute('data-limo-open'); };
const restFilms = () => { TreePage.rest(); Reel.rest(); Places.rest(); };
// ask.js 가 창을 열거나 크기를 바꿀 때(first), 그리고 화면이 바뀔 때마다 부른다.
// 재생기를 덮을 수밖에 없으면 영상을 쉬게 하고 연다. 연 뒤에 재생기가 새로 나오면 창을 닫아 비킨다.
function seat(first) {
  const ok = lay(askBox, Ask51.size === 'big' ? (canSide() ? side() : 'big') : 'bub');
  if (first) settleSoon();
  if (ok) { over = false; return; }
  // 이 창에서 적는 중이면(휴대폰 자판이 올라와 화면이 낮아진 때) 닫지 않고 영상을 쉬게 한다. 쓰던 글이 사라지지 않는다.
  if (first || askBox.contains(document.activeElement)) { over = true; restFilms(); } else if (!over) Ask51.close();
}
const settleSoon = () => { ball.hidden = true; soon(0); };
function unseat() { over = false; unlay(askBox); settle(); }
function flip() { store('askSide', side() === 'left' ? 'right' : 'left'); seat(true); }
// ---------- 찾기 ----------
const people = (text) => People.of({ videoTitle: text }), opt = { people, nameOf: People.name, also: (w, text) => Topic.query(w)(text) };
const say = (text, ...more) => { const w = el('div', 'lmSay'); w.append(el('p', '', text), ...more.filter(Boolean)); return w; };
const shows = (r) => typeof Safe !== 'object' || Safe.shows(r.t, r.m);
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
  Ask51.close();
  FindAdd.open(text);
}
const ytButton = (text, small) => button('lmOut' + (small ? ' lmOutSmall' : ''), T('limo_ytAdd'), () => toYoutube(text));
const askButton = (text) => button('lmOut lmAsk', T('ak_askThis'), () => { void Ask51.send(text); });
// 추천 트리의 순간 전체는 쓸 때 한 번만 받는다. 받지 못하면 지금 가진 자료만 쓴다.
const shelfReady = async () => { if (typeof Data51 === 'object' && typeof Data51.all === 'function') { try { await Data51.all(); } catch { /* 지금 가진 자료만으로 찾는다 */ } } };
const shelfRows = () => guestRows().filter(shows);
// 공개 순간을 낱말로 찾는다. 찾는 말은 본문으로만 보낸다 — 주소·기록에 남기지 않는다. 내 메모와 내 순간은 보내지 않는다.
// 내 것과 가리거나 차단한 것은 뺀 줄을 돌려주고, 못 읽었으면 던진다. 회원이 바뀌었으면 null.
async function openRows(words, signal) {
  let ownShares = new Set();
  if (Store.nick) {
    // 이 창에 앞사람의 것이 남지 않게, 지금 로그인한 회원이 그대로인지 먼저 본다.
    const nick = Store.nick; await Ask51.confirm(); if (signal?.aborted || Store.nick !== nick || Ask51.stale) return null;
    ownShares = new Set((await Promise.all(Store.trees.map((t) => account.treeShare(t.key).catch(() => '')))).filter(Boolean));      // 별명이 없는 사람의 트리도 내 공개 번호로 뺀다
  }
  const res = await fetch('/api/public/moment-search', {
    method: 'POST', credentials: 'same-origin', signal,
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    body: JSON.stringify({ words })
  });
  if (!res.ok) throw new Error('search');
  const data = await res.json();
  if (!data || !Array.isArray(data.items)) throw new Error('search');
  const mineKeys = new Set(Store.nick ? Store.trees.flatMap((t) => (t.moments || []).map((m) => m.momentKey)) : []);
  return data.items.map(searchRow).filter(Boolean).filter((r) => !mineKeys.has(r.m.momentKey) && !ownShares.has(r.t.key) && shows(r));
}
// ask: 헷갈리는 말이면 찾은 것과 함께 [AI에게 물어보기]를 둔다.
async function look(text, { ask = false } = {}) {
  const mark = ++turn, guest = !Store.nick;
  if (!Ask51.on) Ask51.open('small');
  ctrl?.abort(); const c = ctrl = new AbortController();      // 앞 요청은 끊고, 늦게 온 앞 결과는 버린다
  const room = Ask51.place(text, 'look'), me = room.querySelector('.lmMe');      // 이 창에는 마지막 찾기의 결과만 남긴다
  const block = (node) => { room.append(node); return node; };
  const end = (small) => { if (ask && !guest) block(askButton(text)); block(ytButton(text, small)); };
  const q = split(text, opt), words = [...new Set(q.words.map((w) => String(w.alt[0] || '').trim()).filter(Boolean))];
  if (!words.length) { block(say(T('limo_more'))); if (!guest) block(askButton(text)); me.dataset.limoDone = '1'; Reach.say(T('limo_more')); return; }
  // ① 내 순간 — 화면이 이미 가진 자료에서 바로 그린다. 서버를 기다리지 않는다.
  const mineRows = guest ? [] : rank(q, ownRows(), opt);
  if (mineRows.length) { block(say(T('limo_ownN', { n: mineRows.length }), list(mineRows, q))); Reach.say(T('limo_ownN', { n: mineRows.length })); }
  // ② 추천 트리 — 회원과 손님 모두.
  await shelfReady();
  if (mark !== turn) return;
  const pickRows = rank(q, shelfRows(), opt);
  if (pickRows.length) { block(say(T('limo_pickN', { n: pickRows.length }), list(pickRows, q))); Reach.say(T('limo_pickN', { n: pickRows.length })); }
  // ③ 공개 순간 — 서버 답이 오면 아래에 이어 붙인다. 이미 나온 줄의 자리는 그대로 둔다.
  const wait = block(say(T('limo_wait')));
  let got = [], failed = false;
  try { got = await openRows(words, c.signal); if (got === null) return; } catch { failed = true; }
  if (mark !== turn) return;
  // ④ 유튜브 — 셋 다 없으면 바로 크게, 결과가 있어도 맨 아래에 작게 둔다.
  if (failed) {
    const fail = el('div', 'lmFail'), retry = button('', T('loadFailedRetry'), () => look(text, { ask }));
    fail.append(el('span', '', T('limo_fail')), retry);
    wait.replaceChildren(fail);
    Reach.say(T('limo_fail') + ' ' + T('loadFailedRetry'));
    end(true);
  } else if (got.length) {
    const node = say(T('limo_publicN', { n: got.length }), list(got, q));
    wait.replaceChildren(...node.childNodes);
    Reach.say(T('limo_publicN', { n: got.length }));
    end(true);
  } else if (mineRows.length + pickRows.length) {
    wait.remove();
    end(true);
  } else {
    const node = say(T(guest ? 'limo_noneGuest' : 'limo_none'), ...(ask && !guest ? [askButton(text)] : []), ytButton(text, false));
    wait.replaceChildren(...node.childNodes);
    Reach.say(T(guest ? 'limo_noneGuest' : 'limo_none'));
  }
  me.dataset.limoDone = '1';
}
const live = new Map();      // 보이는 줄 → 그 순간(나중에 가리거나 차단하면 바로 뺀다)
// 순간의 그림. 유튜브가 그림을 주지 않으면(없는 그림은 작은 회색 칸으로 온다) 친구 얼굴을 대신 둔다.
function shot(m) {
  const img = el('img'), bare = () => { if (img.onerror || img.dataset.none || img.src.startsWith('data:')) return; img.dataset.none = '1'; img.src = LT.lemon('wave'); };
  img.alt = ''; LT.pic(img, { ...m, thumb: true });
  img.addEventListener('error', () => queueMicrotask(bare)); img.addEventListener('load', () => { if (!img.dataset.none && img.naturalWidth <= 120) queueMicrotask(bare); });
  return img;
}
// 줄의 글과, 같은 글이 되풀이될 때 구분할 말(영상 제목 → 나오는 사람 → 구간).
const headOf = (r) => (r.text || LT.line(r.m) || r.t.name).replace(/\s+/g, ' ').trim();
function tellApart(rows) {
  const by = new Map(), out = new Map(); for (const r of rows) { const k = headOf(r); by.set(k, [...(by.get(k) || []), r]); }
  for (const same of by.values()) {
    if (same.length < 2) continue;
    const ways = [(r) => (r.m.videoTitle && r.m.videoTitle !== headOf(r) ? r.m.videoTitle : ''), (r) => People.of(r.m).map(People.name).join(' · '), (r) => LT.time(r.m)];
    for (const r of same) out.set(r, ways.map((w) => w(r)).filter(Boolean));
    // 앞의 것만으로 다 갈리면 하나만, 아니면 다음 것까지 보인다.
    const n = [1, 2, 3].find((k) => new Set(same.map((r) => out.get(r).slice(0, k).join(' · '))).size === same.length) || 3;
    for (const r of same) out.set(r, out.get(r).slice(0, n).join(' · '));
  }
  return out;
}
// go: 줄을 눌렀을 때 그 순간으로 가는 대신 할 일(같은 마음의 시작을 고를 때).
function list(rows, q = { words: [] }, { go: act = null, few = 5 } = {}) {
  const w = el('div', 'lmList'), apart = tellApart(rows);
  const row = (r) => {
    const line = el('div', 'lmRow'), go = button('lmGo', '', () => (act ? act(r) : visit(r))), words = el('span'), b = el('b'), from = el('small');
    const [x, y, z] = cut(headOf(r), q); b.append(x, ...(y ? [el('mark', '', y)] : []), z); words.append(b);
    if (apart.get(r)) words.append(el('small', 'lmTell', apart.get(r)));
    if (r.reason) words.append(el('small', 'lmWhy', r.reason));
    from.append(el('i', '', r.mine ? T('limo_mine') : r.t.shelf ? T('lovetreePick') : r.t.who || T('sfUnnamed')), ' ' + r.t.name);
    words.append(from); go.append(shot(r.m), words); line.append(go);
    if (!r.mine) { live.set(line, r); if (!act) { const add = button('lmAdd', '', () => choose(r, line), T('limo_add', { x: headOf(r) })); add.title = T('saveHere'); add.innerHTML = ic('add'); line.append(add); } }
    return line;
  };
  w.append(...rows.slice(0, few).map(row));
  if (rows.length > few) { const more = button('lmMore', T('showMore') + ' ' + (rows.length - few), () => { const next = rows.slice(few).filter((r) => r.mine || shows(r)).map(row); more.replaceWith(...next); next[0]?.querySelector('button').focus({ preventScroll: true }); }); w.append(more); }
  return w;
}
function prune() { for (const [line, r] of live) if (!Ask51.holds(line)) { if (!line.isConnected) live.delete(line); } else if (!r.mine && !shows(r)) { line.remove(); live.delete(line); r.gone?.(); } }
const watch = (line, r, gone) => live.set(line, { ...r, gone });      // 줄이 아닌 것(maker.js 의 그림 칸)도 가리면 바로 뺀다
function visit(r) { if (narrow() || innerHeight <= 500) Ask51.close(); LT.go((r.t.shelf ? '/tree?g=' : '/tree?t=') + encodeURIComponent(r.t.key), { at: r.m.momentKey, play: true }); soon(0); }
// 담기: 넘겨 보는 화면(reel.js)의 담기와 같은 길 — 새 트리나 내 트리를 고르면 뿌리를 내리며 심어진다.
function choose(r, line) {
  if (!Store.nick) { plant(r, null); return; }
  const had = line.nextElementSibling; if (had?.classList.contains('lmWhere')) { had.remove(); return; }
  askBox.querySelectorAll('.lmWhere').forEach((x) => x.remove());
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
  Ask51.close();
  const base = into || { ...t, characterId: Store.me?.characterId || t.characterId };
  Planting.start({ ...base, moments: into ? [...into.moments, m] : [m], draft: false, mine: false }, work);
}
// 회원이 바뀌거나 나가면 찾던 것도 멈추고 남기지 않는다(ask.js 의 wipe 가 부른다).
function forget() { turn++; ctrl?.abort(); ctrl = null; live.clear(); }

// 안내 친구(guide.js)도 같은 자리 규칙을 쓴다: 단추 · 칸 · 재생기를 가리지 않는 곳인가
const fits = (x, y, s) => { host.classList.add('probe'); try { return free(x, y, s, films()); } finally { host.classList.remove('probe'); } };
globalThis.Limo51 = { shot, shows, watch, head: headOf, apart: tellApart, sit, resting, atFoot, fits, look, forget, seat, unseat, flip, canSide, settle, films, boing, full, list, visit, own: ownRows, shelf: shelfRows, shelfReady, openRows, split: (text) => split(text, opt), rank: (q, rows) => rank(q, rows, opt),
  tuck: () => { store('limoOut', '0'); store('limoRest', '0'); Ask51.close(); dress(); settle(); LT.toast(T('limo_tucked')); } };
dress(); soon(0);
document.fonts?.ready.then(() => soon());
