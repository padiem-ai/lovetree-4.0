// 처음 한 번의 짧은 안내 셋(확정 디자인 v7.12). 모두 화면을 막지 않고, 한 번 본 것은 이 브라우저가 기억한다. 한 번에 하나만 말한다.
//   Tip  = 단추 옆의 검은 말풍선(feel.js 의 Tip · calm.js 의 tips). 트리를 여는 동안 하나만, 다음에 열면 다음 것이 나온다.
//   Hint = 손가락이 단추 하나를 가리키고 한 낱말만 말한다(how.js 의 HINTS). 누르거나 6초가 지나면 사라진다.
//   Walk = 친구가 단추 옆에서 한 줄씩 말한다(walk.js). 놀이를 막 끝낸 화면과, 창 안(into)에서는 가위 편집(cut51.js) · 직접 만들기(limone/remake.js)가 쓴다.
//     who: 말하는 친구(없으면 지금 친구) · into: 말하는 창. 그 창이 열려 있는 동안 있고 닫으면 꺼진다 · films: 가리지 않을 재생기 자리를 스스로 알려 줄 때
// 담기 창과 대문의 걸음 안내는 여기에 없다. 5.1 에 단추가 없는 것(느낌별 줄 · 퍼가기 · 낭독 …)의 안내도 뺐다.
const { el } = LT, voice = (k) => T(k), all = () => readLocal('how.all') === '1';      // how.all: 시험에서 모두 본 것으로 치는 표시
const seen = (e) => !!e?.isConnected && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
const inside = (r) => r.width > 4 && r.height > 4 && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth;
const cross = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const films = () => Limo51.films(), shapeIn = (q) => { const h = $('treeShape'); return (h.lime?.el || h).querySelector(q); };
const talking = () => !!globalThis.Guide51?.on || Ask51.on || Limo51.full() || document.hidden || !document.documentElement.classList.contains('up') || !!document.querySelector('dialog[open],.tipOnce,.ltWalk,.palTalk:not([hidden]):not(.wink),.odMenu') || seen(document.getElementById('brandHint'));

// ---------- Tip ----------
export const Tip = (() => {
  let box = null, timer = 0, last = '';
  const shut = () => { clearTimeout(timer); box?.remove(); box = null; };
  function put(node, text, long) {
    const r = node.getBoundingClientRect(); if (!inside(r)) return false;
    const i = el('img'), b = el('div', 'tipOnce'); i.alt = ''; i.src = LT.lemon(Brand.now); b.append(i, el('span', '', text)); b.setAttribute('role', 'status'); document.body.append(b);
    const w = b.offsetWidth, h = b.offsetHeight, up = r.bottom + h + 16 > innerHeight, mid = r.left + r.width / 2, y = up ? r.top - h - 11 : r.bottom + 11; let x = Math.max(10, Math.min(innerWidth - w - 10, mid - w / 2));
    const side = films().find((f) => f.right <= r.left && cross({ left: x, right: x + w, top: y, bottom: y + h }, f)); if (innerHeight > 550 && side && side.right + 6 + w <= innerWidth) x = side.right + 6;      // 재생기 오른쪽의 단추면 재생기에 닿지 않게 옆으로 민다
    if (films().some((f) => cross({ left: x, right: x + w, top: y, bottom: y + h }, f))) { b.remove(); return false; }      // 재생기를 덮지 않는다
    shut(); box = b; b.classList.toggle('up', up); b.style.left = x + 'px'; b.style.top = y + 'px'; b.style.setProperty('--at', Math.max(18, Math.min(w - 18, mid - x)) + 'px'); timer = setTimeout(shut, long); return true;
  }
  function once(key, node, room) {
    if (all() || last === room || readLocal('tip.' + key) === '1' || !seen(node) || !put(node, voice('tip_' + key), 8000)) return false;
    last = room; storeLocal('tip.' + key, '1'); return true;
  }
  document.addEventListener('pointerdown', shut, true); addEventListener('popstate', shut);
  return { once, say: (node, text, long = 6500) => seen(node) && put(node, text, long), shut, get on() { return !!box; } };
})();
// 내 트리는 느낌 단추부터, 남의 트리는 보는 순서부터
function tips() {
  const t = TreePage.tree; if (!t || t.play || t.draft) return false; const own = !!t.mine && !t.mix, room = t.key || t.given || t.name;
  return own && Tip.once('feel', document.querySelector('#tdFeels:not([hidden])') || document.getElementById('feelNow'), room) || Tip.once('order', document.getElementById('orderGo'), room) || own && t.moments.length > 1 && $('treeShape').dataset.shape === 'book' && Tip.once('spine', shapeIn('.pbSpines [aria-pressed=true]'), room);
}

// ---------- Hint ----------
const FG = '<svg viewBox="0 0 44 54" aria-hidden="true"><path d="M10 26V9a6 6 0 0 1 12 0v13l10 2a7 7 0 0 1 6 7v9a10 10 0 0 1-10 10h-8a10 10 0 0 1-8-4L4 37a4.500 4.500 0 0 1 6-6z"/></svg>';
const q = (s) => document.querySelector(s), on = (id) => !!document.getElementById(id) && !document.getElementById(id).hidden, tree = () => (on('treePage') && TreePage.tree && !TreePage.tree.play ? TreePage.tree : null), mine = () => { const t = tree(); return !!t?.mine && !t.mix; };
// 넓은 화면은 메모가 이미 펼쳐져 있으면 쓰는 칸을 가리킨다.
function memoTarget() {
  if (!mine()) return null;
  if (matchMedia('(min-width: 761px) and (min-height: 551px)').matches) {
    const input = q('#letter:not([hidden]):not(.read) .ltWrite input');
    if (open(input)) return input;
  }
  return q('#say [data-strip=memo]');
}
// [이름, 누를 곳, 한 낱말]
const HINTS = [
  ['shape', () => mine() && $('seeShape'), 'hintLook'], ['memo', memoTarget, 'note'],
  ['book', () => tree() && $('treeShape').dataset.shape === 'book' && shapeIn('.jacket'), 'hintOpen'], ['path', () => tree() && $('treeShape').dataset.shape === 'path' && shapeIn('.roadOne'), 'hintPress'],
  ['again', () => on('space') && q('#againRow:not([hidden]) .yaCard'), 'thatDay'], ['space', () => on('space') && q('#spaceBar:not([hidden]) button'), 'hintHere'],
  ['moments', () => on('moments') && q('#mmGrid .vCard'), 'hintPress'], ['play', () => on('plays') && q('#plBody button'), 'hintPress'],
  ['rank', () => on('browse') && q('#browse :is(.rkTopOne,.rkLine)'), 'hintPress'], ['browse', () => on('treesPage') && q('#trBody .vCard'), 'hintPress']
];
let hint = null, finger, word, cur = null, treeAt = 0, treeWas = '', tipped = '';
const hintOff = () => { cur = null; if (hint) { hint.classList.remove('on'); try { hint.hidePopover(); } catch { /* 이미 닫혔다 */ } } };
// 다른 것에 가려지지 않은 곳만 가리킨다
function open(n) {
  if (!seen(n)) return false; const r = n.getBoundingClientRect(); if (!inside(r)) return false;
  let e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); while (e?.shadowRoot) { const i = e.shadowRoot.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); if (!i || i === e) break; e = i; }
  return !!e && (e === n || n.contains(e));
}
function seat() {
  const n = cur?.node; if (!n) return; if (Date.now() > cur.until || !open(n) || talking()) { hintOff(); return; }
  const r = n.getBoundingClientRect(), fs = films(), w = word.offsetWidth, h = word.offsetHeight, x = Math.max(6, Math.min(innerWidth - w - 6, r.left + r.width / 2 - w / 2));
  const y = [r.top - h - 2, r.bottom + 8].find((v) => v >= 4 && v + h <= innerHeight - 4 && !fs.some((f) => cross({ left: x, right: x + w, top: v, bottom: v + h }, f)));
  word.style.visibility = y == null ? 'hidden' : ''; if (y != null) word.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
  const s = finger.offsetWidth || 52, a = r.left + r.width / 2, b = r.top + r.height * 0.62, body = { left: a - s * 0.36, right: a + s * 0.64, top: b - s * 0.08, bottom: b + s * 1.15 }, ok = !reduced() && !fs.some((f) => cross(body, f));
  finger.classList.toggle('on', ok); finger.style.transform = 'translate(' + body.left.toFixed(1) + 'px,' + body.top.toFixed(1) + 'px)';
  if (ok && performance.now() - (cur.tap || 0) > 1500) { cur.tap = performance.now(); finger.classList.remove('tap'); void finger.offsetWidth; finger.classList.add('tap'); }
  hint.classList.add('on');
}
function point(node, key) {
  if (!hint) { hint = el('div', 'hwTip'); hint.setAttribute('popover', 'manual'); finger = el('i', 'hwfg'); finger.innerHTML = FG; word = el('p', 'hwSay'); word.setAttribute('role', 'status'); hint.append(word, finger); document.body.append(hint); }
  const i = el('img'); i.alt = ''; i.src = LT.lemon(Brand.now); word.replaceChildren(i, T(key)); cur = { node, until: Date.now() + 6000 }; try { hint.showPopover(); } catch { /* 떠 있다 */ } seat();
}
function scan() {
  if (cur) { seat(); return; } if (all() || !Store.nick || talking()) return;
  // 트리 화면에서는 말풍선이 먼저다. 조금 기다렸다가 손가락 안내를 차례대로 하나씩.
  const room = tree() ? TreePage.tree.key || TreePage.tree.given || TreePage.tree.name : ''; if (room !== treeWas) { treeWas = room; treeAt = performance.now(); }
  if (room) { const age = performance.now() - treeAt; if (age < 900) return; if (tipped !== room) { tipped = room; if (tips()) return; } if (age < 4500 || TreePage.playing) return; }
  for (const [name, find, key] of HINTS) { if (readLocal('how.' + name) === '1') continue; let n = null; try { n = find(); } catch { /* 아직 그 화면이 아니다 */ } if (!n || !open(n)) continue; storeLocal('how.' + name, '1'); point(n, key); return; }
}
setInterval(scan, 300); addEventListener('scroll', () => { if (cur) seat(); }, { passive: true, capture: true }); addEventListener('popstate', hintOff);
addEventListener('pointerdown', (e) => { if (cur && e.composedPath().includes(cur.node)) hintOff(); }, true);

// ---------- Walk ----------
export const Walk = (() => {
  const CSS = ':host{position:fixed;inset:0;z-index:2147483000;pointer-events:none}*{box-sizing:border-box;margin:0}'
  +'.ring{position:fixed;border-radius:18px;box-shadow:0 0 0 4px #ffd21f,0 0 0 9px #ffd21f55;transition:left .3s,top .3s,width .3s,height .3s;animation:r 1.3s ease-in-out infinite}@keyframes r{50%{box-shadow:0 0 0 4px #ffd21f,0 0 0 15px #ffd21f22}}'
  +'.say{position:fixed;display:flex;align-items:flex-end;gap:6px;width:max-content;max-width:min(400px,94vw);transition:left .3s,top .3s;font-family:"Pretendard Variable",Pretendard,sans-serif;animation:i .3s cubic-bezier(.3,1.6,.5,1)}@keyframes i{from{opacity:0;scale:.8}}'
  +'img{flex:none;width:64px;height:64px;object-fit:contain;animation:f 2.4s ease-in-out infinite;filter:drop-shadow(0 4px 8px #0004)}@keyframes f{50%{translate:0 -6px}}'
  +'.b{padding:13px 15px 11px;border-radius:20px 20px 20px 6px;background:#fffdf8;color:#23211c;box-shadow:0 10px 30px #0005}p{font-size:16.5px;font-weight:720;line-height:1.42;letter-spacing:-.04em;word-break:keep-all}.f{display:flex;align-items:center;justify-content:space-between;gap:14px;margin-top:9px}'
  +'button{position:relative;height:36px;border:0;font:inherit;letter-spacing:-.04em;cursor:pointer;pointer-events:auto}.sk{background:none;color:#7b7668;font-size:14.5px;font-weight:700;padding:0 4px}.nx{padding:0 16px;border-radius:18px;background:#ffe04d;color:#1c1a10;font-size:15.5px;font-weight:830}'
  +'button::after{content:"";position:absolute;inset:-4px 0}@media(prefers-reduced-motion:reduce){.ring,.say,img{animation:none;transition:none}}@media(max-width:600px){img{width:50px;height:50px}p{font-size:15.5px}}';
  let host = null, ring, say, rows = [], at = 0, timer = 0, off = null, path = '', home = null, mine = null;
  function stop() { clearInterval(timer); off?.(); off = null; host?.remove(); host = null; }
  function put() {
    if (!host?.isConnected || LT.here() !== path || Ask51.on || [...document.querySelectorAll('dialog[open]')].some((d) => d !== home) || (home && !home.open)) { stop(); return; }
    const n = rows[at]?.[0](); if (!seen(n)) { step(1); return; }
    const r = n.getBoundingClientRect(), W = innerWidth, H = innerHeight, s = ring.style; if (r.bottom < 0 || r.top > H) { n.scrollIntoView({ block: 'center' }); return; }
    s.left = r.left - 5 + 'px'; s.top = r.top - 5 + 'px'; s.width = r.width + 10 + 'px'; s.height = r.height + 10 + 'px'; s.borderRadius = Math.min(30, parseFloat(getComputedStyle(n).borderRadius) || 14) + 5 + 'px';
    const w = say.offsetWidth, h = say.offsetHeight, x = Math.max(8, Math.min(W - w - 8, r.left + r.width / 2 - w * 0.45)), mid = Math.max(8, Math.min(H - h - 8, r.top)), wide = home && !mine;
    // 단추 아래 · 위. 재생기 자리를 따로 알려 주지 않은 창 안에서는 옆까지 찾고 그 창의 단추도 피한다. 영상이 가득 차면 영상 아래에 둔다
    const seats=(mine||films)(), lows=[...new Set(seats.filter((f) => f.width > 4 && f.height > 4).map((f) => Math.round(f.bottom + 14)))].sort((a, b) => a - b);
    const spots = [[x, r.bottom + 14], [x, r.top - h - 14], ...(wide ? [[r.right + 14, mid], [r.left - w - 14, mid], [x, 8]] : []), ...lows.map((y) => [Math.max(8, Math.min(W - w - 8, x)), y])], keep = [...seats, ...(wide ? [...home.querySelectorAll('.answers button,.exit')].map((b) => b.getBoundingClientRect()) : [])];
    const free = spots.find(([a, b]) => a >= 0 && (!wide || a + w <= W) && b >= 8 && b + h < H && !keep.some((f) => cross({ left: a, right: a + w, top: b, bottom: b + h }, f)));
    say.style.visibility = free ? '' : 'hidden'; say.style.left = (free?.[0] ?? x) + 'px'; say.style.top = (free?.[1] ?? 8) + 'px';
  }
  function step(d) {
    at += d; while (at < rows.length && !seen(rows[at][0]())) at++; if (at >= rows.length) { stop(); return; }
    off?.(); const n = rows[at][0](), gone = () => stop(); n.addEventListener('click', gone, { once: true }); off = () => n.removeEventListener('click', gone);
    say.querySelector('p').textContent = rows[at][1]; say.querySelector('.nx').textContent = T(at < rows.length - 1 ? 'gd_next1' : 'gp_ok'); say.querySelector('.sk').hidden = at === rows.length - 1; put();
  }
  function run(key, list, { who = '', into = null, films: seats = null, asked = false } = {}) {
    if (!asked && (all() || readLocal('walk.' + key) === '1')) return false; const ok = list.filter(([f]) => seen(f())); if (!ok.length) return false;
    stop(); storeLocal('walk.' + key, '1'); rows = ok; at = 0; path = LT.here(); home = into; mine = seats; host = el('div', 'ltWalk'); const r = host.attachShadow({ mode: 'open' });
    r.innerHTML = '<style>' + CSS + '</style><i class="ring"></i><div class="say" role="status"><img alt=""><div class="b"><p></p><div class="f"><button type="button" class="sk"></button><button type="button" class="nx"></button></div></div></div>';
    ring = r.querySelector('.ring'); say = r.querySelector('.say'); r.querySelector('img').src = LT.lemon(who || Brand.now); r.querySelector('.sk').textContent = T('gd_skip'); for (const e of ['pointerdown', 'click']) r.addEventListener(e, (v) => v.stopPropagation()); r.querySelector('.sk').onclick = stop; r.querySelector('.nx').onclick = () => step(1);
    (into || document.body).append(host); step(0); timer = setInterval(put, 250); return true;
  }
  return { run, stop, get on() { return !!host; } };
})();
// 놀이를 처음 끝냈을 때: 직접 만들기 · 보내기 · 다른 모습 셋(디자인 packs.js 의 playEnd). 그 놀이의 친구가 말한다. 가만히 있을 때 한 번만 나온다.
let still = 0;
const first = setInterval(() => {
  if (all() || readLocal('walk.playEnd') === '1') { clearInterval(first); return; }
  const a = document.activeElement, calm = LT.here().split('?')[0] === '/result' && on('treePage') && !!TreePage.tree && !talking() && !TreePage.playing && !(a && a.matches('input,textarea,[contenteditable=true]'));
  still = calm ? still + 1 : 0; if (still >= 4) Walk.run('playEnd', Lang.now === 'ko' ? [[() => $('treeMake'), T('re_walkMake')], [() => $('treeSend'), T('re_walkSend')], [() => $('seeShape'), T('re_walkShape')]] : [[() => $('treePlant'), T('gd_rPlant')], [() => $('treeSend'), T('gd_send')], [() => $('treeAgain'), T('gd_rAgain')]], { who: globalThis.Result51?.friend() });
}, 500);
