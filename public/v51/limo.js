// #3063 리모네: 구석의 내 친구와 순간 찾기. #3184 부터 창은 하나다 — 친구를 누르면 통통 튀고 AI 창(ask.js 의 #askBox)이 작게 열린다.
//   여기서 하는 일은 셋이다: 친구가 앉을 자리, 창이 재생기를 덮는 동안 영상을 쉬게 하는 것(cover), 순간 찾기의 재료(내 순간 · 추천 트리 · 공개 순간). 답을 그리는 것은 hub.js 와 ask.js 다.
import { split, rank } from './limo-find.mjs';

const { el, button } = LT;
const root = document.documentElement;
const store = (k, v) => storeLocal(k, v), read = (k) => readLocal(k);

// ---------- 뼈대 ----------
const host = el('div'), ball = button('', '', (e) => press(e)), face = el('img'), askBox = document.getElementById('askBox');
host.id = 'limo'; ball.id = 'limoBall'; ball.hidden = true; ball.setAttribute('aria-haspopup', 'dialog'); face.alt = ''; face.draggable = false; ball.append(face);
host.append(ball); document.body.append(host);

const badge = el('b', '', 'AI'), tip = el('span', ''), moves = el('i', 'lmMove'); badge.setAttribute('aria-hidden', 'true'); tip.setAttribute('aria-hidden', 'true'); ball.append(tip, badge, moves);      // 디자인 v7.12: 친구를 누르면 AI 창이 열린다는 표시와, 올려 두면 나오는 한마디
const friend = () => T(Brand.nameKey(Brand.now));
// 설정의 [구석에 AI 친구 두기]를 끈 사람에게는 보이지 않는다. 전에 숨겨 둔 사람(limoOut)도 그대로다.
const out = () => root.toggleAttribute('data-limo-in', read('limoOut') === '0'); out();
// #3181 아래에서 쉬기(안내 친구의 단추): 화면 맨 아래에 머리만 내밀고 있다. 누르면 이 화면의 사용법을 한 줄 알려 주고 다시 내려간다(guide.js 의 peek). 이 브라우저가 기억한다.
const resting = () => read('limoRest') === '1';
function sit(v, x = null) { store('limoRest', v ? '1' : '0'); if (v && x !== null) store('limoRestX', String(Math.max(0, Math.min(1, x / innerWidth)))); dress(); settle(); }
function dress() { face.src = LT.lemon(Brand.now); const talk = T('lm_talk', { x: friend() }); if (tip.textContent) tip.textContent = talk; ball.ariaLabel = resting() ? T('gd_wake', { x: friend() }) : talk; }
for (const k of ['pointerenter', 'focus']) ball.addEventListener(k, () => { tip.textContent = T('lm_talk', { x: friend() }); tip.hidden=false; tip.toggleAttribute('hidden', !bubbleSafe(tip)); });      // 한마디는 올려 두거나 초점이 왔을 때 채운다
new MutationObserver(dress).observe(root, { attributes: true, attributeFilter: ['data-brand'] });

// ---------- 통통: 친구마다 다른 것이 소리와 함께 오른다 ----------
const BITS = { heart: '♥♥♥♥♥', sleep: '☾✦☾✦☾', phones: '♪♫♪♫♪', rewind: '♫♪✦♪♫', glasses: '★✦★✦★', laugh: '♥★♥★♥', wave: '★♥★♥★' };
const TINT = { '♥': '#ff5d8f', '☾': '#8f7bd8', '✦': '#ffb52e', '★': '#ffb52e', '♪': '#2f9e8f', '♫': '#4f7fe0' };
function boing(r) {
  const x = r.left + r.width / 2, y = r.top + r.height * 0.3;
  Sound.pop(3, x); setTimeout(() => Sound.pop(6, x), 90);
  if (reduced()) return;
  [...(BITS[Brand.now] || BITS.laugh)].forEach((c, i) => {
    const b = el('i', 'popBit', c); b.setAttribute('aria-hidden', 'true');
    const dx = (i - 2) * 26 + Math.random() * 12 - 6, dy = -62 - Math.random() * 46 + Math.abs(i - 2) * 12;
    const path = { left: x + Math.min(dx,0)-24, right: x + Math.max(dx,0)+24, top: y + Math.min(dy,0)-24, bottom: y + Math.max(dy,0)+24 };
    if (films().some(f => cross(path,f))) return;
    b.style.cssText = 'left:' + x + 'px;top:' + y + 'px;color:' + TINT[c] + ';--dx:' + dx + 'px;--dy:' + dy + 'px;--r:' + (i - 2) * 14 + 'deg;animation-delay:' + i * 45 + 'ms';
    host.append(b); setTimeout(() => b.remove(), 1300);
  });
}
function press(e) {
  const r = ball.getBoundingClientRect();
  if (resting() && Guide51.peek(e?.detail === 0)) { boing(r); return; }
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
function hitAt(x,y) {
  let e=document.elementFromPoint(x,y);
  while(e?.shadowRoot){const i=e.shadowRoot.elementFromPoint(x,y);if(!i||i===e)break;e=i}
  return e;
}
function under(x,y) {
  const e=hitAt(x,y);
  for (let p = e; p; p = p.getRootNode().host) { const b = p.closest(TOUCH); if (b) return b; }
  return e && getComputedStyle(e).cursor === 'pointer' ? e : null;
}
// 목록 화면과 좁은 화면의 나의 공간은 누름 칸이 조금도 없는 곳에만 앉는다(안내 친구와 아래에서 쉬는 친구).
const inList = () => ['/trees', '/moments', '/lovees'].includes(LT.here().split('?')[0]);
const tight = () => inList() || innerWidth <= 760 && LT.here().split('?')[0] === '/space';
// 다른 화면의 큰 카드는 귀퉁이만 덮을 수 있다. 가운데와 네 변의 한가운데는 늘 눌린다. 작은 단추 · 글 쓰는 칸 · 재생기는 조금도 덮지 않는다.
// h: 아래에서 쉴 때의 높이. 그때는 바닥에 붙어 있으므로 제 칸 아래는 보지 않는다.
function free(x, y, s, players, h = 0, strict = tight(), edgeOnly = false) {
  const me = { ...rectAt(x, y, s), bottom: y + (h || s) };
  if (players.some((r) => cross(me, r, 6))) return false;
  const seen = new Set(), n = Math.ceil((s + 10) / 11);      // 작은 단추의 넓힌 누름 칸에도 걸치지 않게 사방 5px 을 더 본다
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
    const b = under(x - 5 + (s + 10) * i / n, h ? y - 5 + (h + 4) * j / n : y - 5 + (s + 10) * j / n);
    if (!b || seen.has(b)) continue;
    seen.add(b); if (strict) return false;
    const r = b.getBoundingClientRect(), a = Math.max(0, Math.min(me.right, r.right) - Math.max(x, r.left)) * Math.max(0, Math.min(me.bottom, r.bottom) - Math.max(y, r.top));
    if (b.matches('iframe,video,input,textarea,select') || Math.min(r.width, r.height) < 88) return false;
    if(edgeOnly)continue;
    if(a > r.width * r.height * 0.28) return false;
    const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
    if ([[cx, cy], [r.left, cy], [r.right, cy], [cx, r.top], [cx, r.bottom]].some(([px, py]) => px > x - 6 && px < me.right + 6 && py > y - 6 && py < me.bottom + 6)) return false;
  }
  return true;
}
const FULL = '#composer:not([hidden]),#planting:not([hidden]),#mapAll:not([hidden]),#treePage.bigStage,#treePage.lpFull,#see.fs';
const full = () => !!globalThis.Arcade?.on || root.classList.contains('popOn') || [...document.querySelectorAll(FULL)].some(shown);      // 안내 친구가 나오지 않는 때
const busy = () => !root.classList.contains('up') || Ask51.on || !!document.querySelector('dialog[open]') || (shown($('reel')) && (innerWidth < 1001 || innerHeight < 601)) || shown($('loadFail'));
// #3288: 휴대폰 그림책의 책등 위로만 비킨다. 한 면씩 넘길 때는 책등과 › 사이가 친구보다 좁을 수 있다.
function liftBook() {
  // 끌었거나 쉬는 자리는 top으로 정하며, 그 자리는 건드리지 않는다.
  if (ball.style.top) return;
  if (ball.style.bottom) ball.style.bottom = '';
  if (innerWidth > 760 || !root.matches('html[data-pb-open]')) return;
  const shape = $('treeShape'), book = shape?.lime?.el, row = book?.querySelector('.pbSpines');
  if (!shown(row) || !ball.offsetWidth) return;
  const left = ball.offsetLeft, right = left + ball.offsetWidth, h = ball.offsetHeight;
  // 통통 뛰는 동안에도 같은 자리에서 재고, 위로 뛰는 높이와 기울어지는 너비를 남긴다.
  const gap = 8, hop = 12, tilt = 4, base = ball.offsetTop + h;
  let bottom = Math.min(base, row.getBoundingClientRect().top - gap);
  const avoid = [...book.querySelectorAll('.pbSide, .pbTurn, .pbGo'), shape.querySelector('.palMe')];
  const boxes = avoid.filter(shown).map((e) => e.getBoundingClientRect()).sort((a, b) => b.top - a.top);
  for (const r of boxes) {
    if (r.right <= left - tilt || r.left >= right + tilt) continue;
    if (r.top < bottom + gap && r.bottom > bottom - h - hop) bottom = r.top - gap;
  }
  if (bottom < base) ball.style.bottom = innerHeight - bottom + 'px';
}
const over = () => { const r = ball.getBoundingClientRect(); return r.width > 0 && films().some((f) => cross(r, f, 8)); };
// PC의 고정 자리도 작은 단추·입력 칸을 피한다. 가까운 빈 높이가 없으면 11판의 원래 자리로 돌아온다.
const deskClear = () => {
  const r=rectAt(ball.offsetLeft-5,ball.offsetTop-12,ball.offsetWidth+10); r.bottom+=12;
  return !over()&&!roots().some(root=>[...root.querySelectorAll(TOUCH)].some(n=>{
    if(host.contains(n)||!shown(n))return false;const q=n.getBoundingClientRect();
    if(!cross(r,q)||!q.width||!q.height||!n.matches('input,textarea,select')&&Math.min(q.width,q.height)>=88)return false;
    const st=getComputedStyle(n);return st.visibility==='visible'&&st.pointerEvents!=='none'&&st.opacity!=='0';
  }));
};
function seat() {
  if (resting()) {
    const go = seatRest(); if (!go) return false;
    ball.classList.add('rest'); ball.classList.remove('left','peek9'); ball.style.cssText = 'left:' + go.x + 'px;top:' + go.y + 'px;right:auto;bottom:auto;width:' + go.s + 'px;height:' + go.h + 'px'; return true;
  }
  ball.classList.remove('rest','peek9'); ball.style.cssText = '';
  const p = readJson('limoSpot', null), ok = !!p && typeof p === 'object'; ball.classList.toggle('left', ok && !!p.left);
  if (ok) { const b = ball.offsetHeight || 70, low = innerWidth < 761 ? 74 : 16; ball.style.cssText = 'top:' + Math.max(70, Math.min(innerHeight - b - low, (Number(p.y) || 0) * innerHeight)) + 'px;bottom:auto;' + (p.left ? 'left:12px;right:auto' : 'right:12px;left:auto'); }
  else liftBook();
  if (innerWidth <= 760) return clearSeat();
  if(deskClear())return true;
  // 같은 가장자리에서 가까운 빈 높이를 찾는다. 빈자리가 없으면 재생기 위에서만 숨긴다.
  if(over())return false;
  {
    const top=ball.style.top,bottom=ball.style.bottom,y=ball.offsetTop,low=innerHeight-ball.offsetHeight-16; ball.style.bottom='auto';
    for(let d=8;d<=96;d+=8)for(const v of [y-d,y+d]){
      if(v<70||v>low)continue;ball.style.top=v+'px';if(deskClear())return true;
    }
    ball.style.top=top;ball.style.bottom=bottom;
  }
  return !over();
}
// 휴대폰의 자리는 limoseat.js 가 고른다. 받기 전에는 나오지 않는다.
let phoneSeat = null, phone = null, spot = null, moving = null, scroll9 = false, scrollEnd = 0, spot9 = 0;
const viewBottom = () => { const v = window.visualViewport; return v ? Math.min(innerHeight, v.offsetTop + v.height) : innerHeight; };
const vacant = (x, y, s, players) => y + s <= viewBottom() - 6 && free(x - 4, y - 9, s + 8, players, 0, true);
// 11판 limo.js 33행의 다섯 곳. 글이나 그림이 있는 데에는 온전히 앉지 않는다.
const clear9 = (x,y,s) => [[.5,.5],[.2,.25],[.8,.25],[.2,.8],[.8,.8]].every(([a,b])=>{const n=hitAt(x+s*a,y+s*b);return !n?.closest?.('button,a,input,textarea,iframe,video,img,p,h1,h2,h3,h4,h5,li,label,article,figure,canvas,[role=button]')&&![...(n?.childNodes||[])].some(c=>c.nodeType===3&&c.textContent.trim())});
const edgeCards=()=>['/moments','/play'].includes(LT.here().split('?')[0]);
const edgeFree=(x,y,s,players,left)=>y>=46&&y+s<=viewBottom()-6&&free(left?0:x,y-6,50,players,s+12,!edgeCards(),edgeCards());
function clearSeat(force=false) {
  if (!phoneSeat) { phoneSeat = () => null; import('/v51/limoseat.js').then((m) => { phoneSeat = m.pick; phone=m; settle(); }, () => { phoneSeat = null; }); }
  host.classList.add('probe'); try { const next=phoneSeat({ ball, spot, players: films(), bottom: viewBottom(), vacant, clear9, edgeFree, near:edgeCards(), force, saved: !!readJson('limoSpot',null) });if(next)spot=next;return !!next; } finally { host.classList.remove('probe'); }
}
const stopWalk=()=>{const a=moving;moving=null;if(a)a.cancel()};
function stroll() {
  if (!phone || innerWidth>760 || document.hidden || ball.hidden || !shown(ball) || resting() || readJson('limoSpot',null) || drag || scroll9 || moving || reduced() || root.dataset.slow || root.dataset.show || busy() || full()) return;
  const s=spot?.base||ball.offsetWidth, q=ball.getBoundingClientRect(), players=films(), wide=root.clientWidth;
  host.classList.add('probe');
  try {
    for(let k=0;k<phone.SPOTS.length;k++){
      spot9=(spot9+1)%phone.SPOTS.length;const [r,h]=phone.SPOTS[spot9],x=r?wide-s-10:10,y=Math.min(viewBottom()-s-74,Math.max(70,innerHeight*h));
      if(!vacant(x,y,s,players)||!clear9(x,y,s)||Math.hypot(q.left-x,q.top-y)<8)continue;
      // 같은 1100ms·46px 궤적이라도 누름 칸과 재생기 위로 지나가는 길은 고르지 않는다.
      const dx=q.left-x,dy=q.top-y,safe=Array.from({length:9},(_,i)=>i/8).every(t=>{const a=t<=.5?2*t:2*(1-t),px=x+dx*(1-t),py=y+dy*(1-t)-46*a;return free(px-9,py-9,s+18,players,0,true)});
      if(!safe)continue;
      spot=phone.walkTo(x,y,s);phone.paint(ball,spot);
      const a=moving=ball.animate([{transform:'translate('+dx+'px,'+dy+'px)'},{transform:'translate('+dx*.5+'px,'+(dy*.5-46)+'px) rotate('+(r?9:-9)+'deg)',offset:.5},{transform:'none'}],{duration:1100,easing:'cubic-bezier(.45,.05,.3,1)'});
      unsay(); hushMove(); a.onfinish=()=>{if(moving===a){moving=null;soon(0)}};
      const guard=()=>{if(moving!==a)return;const z=ball.getBoundingClientRect();if(films().some(f=>cross(z,f,3))){stopWalk();ball.hidden=true;soon(0);return}requestAnimationFrame(guard)};requestAnimationFrame(guard);return;
    }
  }finally{host.classList.remove('probe')}
}
setInterval(stroll,9000);
addEventListener('lt-motion',()=>{if(reduced())stopWalk();soon(0)});
function seatRest() {
  const s = 56, h = 44, menu = document.getElementById('menu'), foot = menu.parentNode === document.body && shown(menu) ? menu.getBoundingClientRect().height : 0, y = innerHeight - foot - h, wide = root.clientWidth, players = films();
  const want = Math.max(6, Math.min(wide - s - 6, Number(read('limoRestX') ?? 0.03) * wide || 6)), xs = [want]; for (let x = 6; x <= wide - s - 6; x += 20) xs.push(x);
  const top = innerHeight * 0.6;      // 화면 아래쪽에서만 쉰다. 거기에 빈 데가 없으면 구석의 친구처럼 나오지 않는다
  xs.sort((a, b) => Math.abs(a - want) - Math.abs(b - want)); host.classList.add('probe');
  // 바닥에 단추가 늘어선 화면에서는 그 바로 위, 비어 있는 가장 낮은 데에 앉는다.
  try { for (let at = y; at >= top; at -= 10) for (const x of xs) if (free(x, at, s, players, h)) return { y: at, s, h, x }; } finally { host.classList.remove('probe'); }
  return null;
}
let drag = null, timer = 0, last = 0;
function settle() {
  clearTimeout(timer); timer = 0; last = performance.now();
  Ask51.owner();
  prune();
  askBox.toggleAttribute('data-away', !!globalThis.Arcade?.on || root.classList.contains('popOn') || shown($('planting')) || !!document.querySelector('#see.fs'));      // 놀이판 · 심기 · 영상만 크게 볼 때는 비켜 있다가 돌아온다
  if (Ask51.on) watchCover();
  if (drag) return;
  if(tip.textContent && !tip.hidden && !bubbleSafe(tip))tip.hidden=true; if(ball.classList.contains('moves')&&!bubbleSafe(moves))hushMove(); if(said&&!bubbleSafe(said))unsay();
  if(moving){clear();return}
  ball.hidden = false; if (busy() || !(scroll9 && innerWidth<=760 && !resting()?clearSeat(true):seat())) ball.hidden = true;
  if (ball.hidden || !ball.getClientRects().length) {unsay();hushMove()} else if(performance.now()>=nextTell)tell();
}
// 화면이 바뀌면 다시 본다. 재생기가 친구 밑으로 들어오면 그 순간에 먼저 숨는다.
let peek = 0, more1 = false;
function clear() {
  if (!resting()) {
    if (innerWidth > 760) { liftBook(); if (busy() || over()) {ball.hidden=true;unsay();hushMove()} else if(!deskClear()){unsay();hushMove();if(!seat())ball.hidden=true} return; }
    // 실제 움직인 자리로 본다. 가리는 순간에는 먼저 비켜선다.
    const r=ball.getBoundingClientRect();host.classList.add('probe');
    try {
      const players=films(), safe=ball.classList.contains('peek9') ? edgeFree(ball.offsetLeft,ball.offsetTop,spot?.base||r.height,players,ball.classList.contains('left')) : vacant(r.left,r.top,Math.max(r.width,r.height),players);
      if (busy() || !safe) {stopWalk();ball.hidden=true;unsay();hushMove()}
    } finally {host.classList.remove('probe')}
    return;
  }
  const r = ball.getBoundingClientRect(); host.classList.add('probe');
  try { if (busy() || !free(r.left, r.top, r.width, films(), r.height)) ball.hidden = true; } finally { host.classList.remove('probe'); }
}
const glance = () => { if (!ball.hidden && !drag && !peek) { clear(); peek = requestAnimationFrame(() => { peek = 0; if (more1) { more1 = false; glance(); } }); } else if (peek) more1 = true; };      // 바뀐 바로 그때 한 번, 그다음은 그림 한 장에 한 번만
const soon = (ms = 120) => { if (!timer) timer = setTimeout(settle, Math.max(ms, 400 - (performance.now() - last))); };
const ours = (n) => host.contains(n) || askBox.contains(n);
new MutationObserver((list) => { if (list.some((m) => !ours(m.target))) { glance(); soon(); } }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden', 'open'] });
new MutationObserver(() => soon()).observe(root, { attributes: true, attributeFilter: ['class'] });
new MutationObserver(() => { if (innerWidth <= 760) settle(); }).observe(root, { attributeFilter: ['data-pb-open'] });
addEventListener('resize', () => { glance(); soon(0); }); addEventListener('popstate', () => soon(0)); document.addEventListener('click', () => soon(250), true); document.addEventListener('load', () => soon(), true);
document.addEventListener('scroll', () => {
  stopWalk(); glance();      // 굴러온 재생기 위에 얹히지 않는다
  if(innerWidth<=760&&!drag&&!resting()){
    if(!scroll9){scroll9=true;unsay();hushMove();if(!ball.hidden&&!clearSeat(true))ball.hidden=true}
    clearTimeout(scrollEnd);scrollEnd=setTimeout(()=>{scroll9=false;settle()},900);
  }else{clearTimeout(timer);timer=setTimeout(settle,160)}
}, { capture: true, passive: true });
setInterval(()=>{if(innerWidth<=760&&!document.hidden&&!scroll9&&!drag&&!moving&&!resting())soon(0)},2600);

// 휴대폰: 걸어 다니는 트리의 친구가 오면 비켜 앉는다.
setInterval(() => {
  if (innerWidth > 760 || document.hidden || ball.hidden || drag || resting()) return;
  const pal = $('treeShape')?.querySelector('.palMe'); if (shown(pal) && cross(ball.getBoundingClientRect(), pal.getBoundingClientRect(), 4)) soon(0);
}, 400);

// 끌어서 옮긴다. 놓으면 가까운 쪽 가장자리에 붙고, 그 자리를 기억한다. 재생기 위로는 지나가지도 놓이지도 않는다.
let moved = false;
ball.addEventListener('pointerdown', (e) => { moved = false; if (e.button) return; const q = ball.getBoundingClientRect(); stopWalk();hushMove(); drag = { x: e.clientX - q.left, y: e.clientY - q.top, sx: e.clientX, sy: e.clientY, s: spot?.base || q.width, on: false }; ball.setPointerCapture(e.pointerId); });
ball.addEventListener('pointermove', (e) => {
  if (!drag || !drag.on && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 7) return;
  if (!drag.on) { drag.on = moved = true; unsay(); ball.classList.add('drag'); ball.classList.remove('rest','peek9'); }
  const x = e.clientX - drag.x, y = e.clientY - drag.y; if (films().some((f) => cross(rectAt(x, y, drag.s), f, 4))) return;
  ball.style.cssText = 'left:' + x + 'px;top:' + y + 'px;right:auto;bottom:auto';
});
const atFoot = (y, s) => { const menu = $('menu'); return y > innerHeight - (menu.parentNode === document.body && shown(menu) ? menu.getBoundingClientRect().height : 0) - s * 0.95; };      // 안내 친구를 맨 아래에 놓았는가(guide.js)
const drop = () => {
  const d = drag; drag = null; ball.classList.remove('drag'); if (!d?.on) return;
  const q = ball.getBoundingClientRect(), was = read('limoSpot'); store('limoRest', '0'); spot = null; store('limoSpot', JSON.stringify({ left: q.left + q.width / 2 < innerWidth / 2, y: q.top / innerHeight })); dress();
  if (!seat()) { if (was) store('limoSpot', was); else store('limoSpot', 'null'); } else if(innerWidth>760)store('limoSpot',JSON.stringify({left:ball.classList.contains('left'),y:ball.offsetTop/innerHeight}));      // 붙을 자리가 재생기와 겹치면 전에 앉던 자리로 돌아간다
  settle();
};
ball.addEventListener('pointerup', drop); ball.addEventListener('pointercancel', drop); ball.ondragstart = () => false;
ball.addEventListener('click', (e) => { if (moved) { e.preventDefault(); e.stopImmediatePropagation(); moved = false; } }, true);

// ---------- 처음 한 번의 말풍선(디자인 feel.js 의 Tip) ----------
let said = null, saidTimer = 0, nextTell = Infinity;
let moveTimer=0, moveN=0;
function hushMove(){clearTimeout(moveTimer);ball.classList.remove('moves')}
const bubbleSafe=(e)=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=viewBottom()&&!films().some(f=>cross(r,f))&&!roots().some(root=>[...root.querySelectorAll(TOUCH)].some(n=>!host.contains(n)&&shown(n)&&cross(r,n.getBoundingClientRect(),2)))};
function moveHint(word=(document.documentElement.lang==='ko'?'나 움직일 수 있어':T('tip_ball')),time=3600){
  if(ball.hidden||!shown(ball)||ball.classList.contains('peek9')||resting()||drag||moving||busy()||shown(said)||document.querySelector('.ltWalk')||shown($('reel')))return false;
  moves.textContent=word;ball.classList.add('moves');
  if(!bubbleSafe(moves)){hushMove();return false}
  clearTimeout(moveTimer);moveTimer=setTimeout(hushMove,time);return true
}
const tellMove=()=>{if(readJson('limoSpot',null))return;if(!document.hidden&&moveHint())moveN++;setTimeout(tellMove,moveN<3?15000:45000)};
setTimeout(tellMove,6000);
addEventListener('lt:hint',e=>{hushMove();if(e.detail)moveHint(String(e.detail),7000)});
function unsay() { clearTimeout(saidTimer); said?.remove(); said = null; }
document.addEventListener('pointerdown', unsay, true);
function tell() {
  nextTell=read('tip.ball')==='1'?Infinity:performance.now()+2600;
  if (said || ball.classList.contains('peek9') || ball.classList.contains('moves') || shown($('pointSay')) || read('tip.ball') === '1' || ball.hidden || resting() || !$('treePage').hidden || !ball.getClientRects().length) return;
  const r = ball.getBoundingClientRect(); if (r.top < 0 || r.bottom > innerHeight) return;
  const i = el('img'), t = el('div', 'tipOnce'); i.alt = ''; i.src = LT.lemon(Brand.now); t.append(i, el('span', '', T('tip_ball'))); t.setAttribute('role', 'status'); document.body.append(t);
  const w = t.offsetWidth, h = t.offsetHeight, up = r.bottom + h + 16 > innerHeight, mid = r.left + r.width / 2, x = Math.max(10, Math.min(innerWidth - w - 10, mid - w / 2)), y = up ? r.top - h - 11 : r.bottom + 11;
  if (films().some((f) => cross({ left: x, top: y, right: x + w, bottom: y + h }, f))) { t.remove(); return; }
  t.classList.toggle('up', up); t.style.left = x + 'px'; t.style.top = y + 'px'; t.style.setProperty('--at', Math.max(18, Math.min(w - 18, mid - x)) + 'px'); if(!bubbleSafe(t)){t.remove();return} store('tip.ball', '1'); nextTell=Infinity; said = t; saidTimer = setTimeout(unsay, 8000);
}
setTimeout(()=>{nextTell=0;tell()},5000);

// ---------- 적어 둔 말이 생기면 친구 머리 위에 점 하나. 말은 걸지 않는다 ----------
const mark = (v) => { ball.classList.toggle('new', v); document.getElementById('aiGo')?.classList.toggle('new', v); };
setTimeout(async () => {
  const w = readJson('limoWait.' + (Store.nick || ''), []); if (!Array.isArray(w) || !w.length || Ask51.on) return;
  try { if (await (await import('/v51/hub.js')).came() && !Ask51.on) mark(true); } catch { /* 다음에 열 때 다시 본다 */ }
}, 6000);

// ---------- 창이 재생기를 덮을 때 ----------
// 자리와 크기는 디자인 그대로 둔다(#3213). 창이 재생기에 조금이라도 겹치는 동안에는 영상을 쉬게 하고, 비키면 재생 중이던 것만 보던 자리에서 잇는다.
const narrow = () => innerWidth <= 760, restFilms = () => { TreePage.rest(); Reel.rest(); Places.rest(); };
let covers = null, held = null, watcher = 0;
const spotNow = () => (TreePage.tree && TreePage.now ? TreePage.tree.key + ' ' + TreePage.now.momentKey : '');
function watchCover() {
  const r = covers && shown(covers) ? covers.getBoundingClientRect() : null, hit = !!r && films().some((f) => cross(r, f));
  if (hit) { if (TreePage.playing) held = spotNow(); restFilms(); }
  else if (held !== null) { const at = held; held = null; if (at === spotNow() && !document.querySelector('dialog[open]')) TreePage.resume(); }
}
function cover(e) { if (e) { mark(false); unsay(); } covers = e; clearInterval(watcher); watcher = e ? setInterval(watchCover, 250) : 0; watchCover(); }
// 화면을 덮는 창(골라서 모으기)도 같다: 여는 동안 쉬고, 닫으면 재생 중이던 것만 잇는다.
function hush() { const at = held !== null ? held : TreePage.playing ? spotNow() : null; held = null; LT.quiet(); return () => { if (at === null || at !== spotNow()) return; held = at; watchCover(); }; }
// ---------- 찾기 ----------
const withGroup = (text) => { const ids = [...People.inText(text), ...Folks.called(text)]; return [...ids, ...ids.map(Folks.group).filter(Boolean)]; };      // 그룹을 부르면 멤버의 순간도 나온다
const opt = { people: withGroup, nameOf: People.name, also: (w, text) => Topic.query(w)(text) }, asked = { ...opt, people: People.asked, one: (w) => People.seek(w).find((id) => !Folks.isGroup(id) && People.call(id) === w) || '' };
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
  const res = await ServerApi.patient(() => fetch('/api/public/moment-search', {      // POST 지만 읽기다
    method: 'POST', credentials: 'same-origin', signal,
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    body: JSON.stringify({ words })
  }));
  if (!res.ok) throw new Error('search');
  const data = await res.json();
  if (!data || !Array.isArray(data.items)) throw new Error('search');
  const mineKeys = new Set(Store.nick ? Store.trees.flatMap((t) => (t.moments || []).map((m) => m.momentKey)) : []);
  return data.items.map(searchRow).filter(Boolean).filter((r) => !mineKeys.has(r.m.momentKey) && !ownShares.has(r.t.key) && shows(r));
}
const live = new Map();      // 보이는 줄 → 그 순간(나중에 가리거나 차단하면 바로 뺀다)
const watch = (line, r, gone) => live.set(line, { ...r, gone });
// 순간의 그림. 유튜브가 그림을 주지 않으면(없는 그림은 작은 회색 칸으로 온다) 친구 얼굴을 대신 둔다.
function shot(m) {
  const img = el('img'), bare = () => { if (img.onerror || img.dataset.none || img.src.startsWith('data:')) return; img.dataset.none = '1'; img.src = LT.lemon('wave'); };
  img.alt = ''; LT.pic(img, { ...m, thumb: true });
  img.addEventListener('error', () => queueMicrotask(bare)); img.addEventListener('load', () => { if (!img.dataset.none && img.naturalWidth <= 120) queueMicrotask(bare); });
  return img;
}
function prune() { for (const [line, r] of live) if (!Ask51.holds(line)) { if (!line.isConnected) live.delete(line); } else if (!r.mine && !shows(r)) { line.remove(); live.delete(line); r.gone?.(); } }
function visit(r) { if (narrow() || innerHeight <= 500) Ask51.close(); LT.go((r.t.shelf ? '/tree?g=' : '/tree?t=') + encodeURIComponent(r.t.key), { at: r.m.momentKey, play: true }); soon(0); }
// 회원이 바뀌거나 나가면 찾던 것도 멈추고 남기지 않는다(ask.js 의 wipe 가 부른다).
function forget() { live.clear(); held = null; mark(false); }

// 안내 친구(guide.js)도 같은 자리 규칙을 쓴다: 단추 · 칸 · 재생기를 가리지 않는 곳인가
const fits = (x, y, s) => { host.classList.add('probe'); try { return free(x, y, s, films()); } finally { host.classList.remove('probe'); } };
globalThis.Limo51 = { shot, shows, watch, cover, hush, out, sit, resting, atFoot, fits, forget, settle, films, boing, full, visit, own: ownRows, shelf: shelfRows, shelfReady, openRows, split: (text) => split(text, asked), rank: (q, rows) => rank(q, rows, opt) };
dress(); soon(0);
document.fonts?.ready.then(() => soon());
