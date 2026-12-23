// #3063 안내 친구(디자인 v7.3 의 palguide.js · tutor.js): 지금 화면의 단추를 하나씩 짚고 한 줄로 말해 준다.
//   짚기만 한다. 대신 눌러 화면을 바꾸지 않고, 짚는 동안에도 아래 화면은 그대로 눌린다. 지금 화면에 없는 단추는 건너뛴다.
//   모양의 말은 [내 메뉴 → 사용법 → 트리 모양]과 같은 글(pal_<모양>)이다. 여기에는 그 줄마다 짚을 곳만 둔다.
//   처음 트리를 열었을 때 한 번만 저절로 나온다. 다시 보려면 [내 메뉴 → 사용법]이나 리모네 창에서 연다.
const { el, button } = LT;
// 보는 순서(order.js)가 실려 있으면 앞 · 뒤는 넘기기만 하고, 남의 트리에서도 순서와 꾸밈을 내 화면에서 바꿔 볼 수 있다.
const ORDER = typeof Order51 !== 'undefined', TRIED = 'triedNote';      // 문구는 order.js 와 함께 사전에 들어온다. 없을 때는 읽지 않는다
// 모양마다: pal_<모양> 의 줄 차례대로 [짚을 곳, 누구에게]. 1 = 내 트리에서만, 2 = 남의 트리에서도 해 볼 수 있을 때. 짚을 곳이 # 으로 시작하면 화면에서, 아니면 모양 안에서 찾는다.
const SHAPE = {
  blossom: [['.sc-bud'], ['#seeAdd', 1]], starry: [['.sc-bud'], ['#seeAdd', 1]],
  love: [['.node'], ['.node', 2]], bloom: [['.node'], ['.node', 2]], vine: [['.node'], ['.node', 2], ['[data-tone]']],
  index: [['[data-go="1"]'], ['#seeBig']], book: [['.jacket,.pbShut'], ['.pbTurn'], ['.pbPic'], ['.pbSpines button', 2]], shelf: [['.book-slot.is-selected,.obPlay'], ['#seeBig']],
  lp: [['.lpMain'], ['#seeBig']], calendar: [['.tear'], ['.untear'], ['.setLove', 1]],
  mind: [['.node'], ['.node', 2]], board: [['[data-tool=memo]', 2], ['.node', 2], ['[data-tool=paper]', 2], ['[data-tool=undo]', 2]],
  wall: [['.node'], ['.wtOpen'], ['.wtOpen'], ['.wtOpen'], ['.node'], ['#seeBig']], statue: [['.stop'], ['#seeBig']], path: [['.roadOne'], ['.roadFeel', 1]], list: [['[data-pick]'], ['[data-add]', 1]], cells: [['.cell'], ['.cell', 2]]
};
// 화면마다: [짚을 곳, 할 말의 열쇠]
const SCREEN = {
  home: [['#laneTaste .tasteEdit', 'gd_taste'], ['#laneForYou .cardGrid button', 'gd_play'], ['#laneTrees .treeCard', 'gd_mine'], ['#homeMode [data-view=mine]', 'gd_videos'], ['#menu [data-do=add]', 'gd_add']],
  moments: [['#moments .siftSort', 'gd_sort'], ['#mmWho', 'gd_who'], ['#mmFind', 'gd_find'], ['#mmGrid .mCard', 'gd_play'], ['#mmRandom', 'gd_random']],
  trees: [['#treesPage .siftSort', 'gd_sort'], ['#trWho', 'gd_who'], ['#treesPage .siftLooks', 'gd_looks'], ['#trBody .trStar', 'gd_star'], ['#trBody .vCard', 'gd_open2']],
  lovees: [['#lvWords', 'gd_lvFind'], ['.loveeCovers button', 'gd_play'], ['.loveeTop .cardFollow', 'gd_follow']],
  rank: [['.rkTabs', 'gd_rkTabs'], ['.rkChip', 'gd_rkChip'], ['.rkTopOne,.rkLine', 'gd_rkOpen']],
  space: [['#plots .plot[data-key]', 'gd_open2'], ['#bringGo', 'gd_bring'], ['#mixGo', 'gd_mix']],
  tree: [['#seePlay', 'gd_playGo'], ['#seeNext', ORDER ? 'gd_nextOnly' : 'gd_next'], ['#orderGo', 'gd_order'], ['#seeLike', 'gd_like'], ['#seeTalk', 'gd_talk'], ['#seeShape', 'gd_shape'], ['#seeBig', 'gd_big'], ['#treeSend', 'gd_send'], ['#treeBook', 'gd_story']],
  menu: [['#menu [data-do=top]', 'gd_mHome'], ['#menu [data-do=browse],#lookTabs [data-k=browse]', 'gd_mMoments'], ['#menu [data-do=trees]', 'gd_mTrees'], ['#menu [data-do=games]', 'gd_mPlays'], ['#menu [data-do=lovees],#lookTabs [data-k=lovees]', 'gd_mLovees'], ['#menu [data-do=rank],#lookTabs [data-k=rank]', 'gd_mRank'], ['#menu [data-do=add]', 'gd_add'], ['#menu [data-do=space]', 'gd_mSpace'], ['#aiGo', 'gd_mAsk']]
};
const page = () => ({ '/': 'home', '/moments': 'moments', '/trees': 'trees', '/lovees': 'lovees', '/rank': 'rank', '/space': 'space', '/tree': 'tree' }[LT.here().split('?')[0]] || 'menu');
const seen = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' && e.getBoundingClientRect().width > 4;
// 다른 것 뒤에 가려지지 않은 것(돌아가는 벽 · 겹친 카드에서 앞에 있는 것)을 먼저 짚는다.
function front(e) {
  const r = e.getBoundingClientRect(), px = (r.left + r.right) / 2, py = (r.top + r.bottom) / 2;
  let n = document.elementFromPoint(px, py); while (n?.shadowRoot) { const i = n.shadowRoot.elementFromPoint(px, py); if (!i || i === n) break; n = i; }
  return !!n && (n === e || e.contains(n) || box.contains(n));
}
const spotOf = (q, inShape) => { const host = $('treeShape'), root = inShape ? host.querySelector('.limeBox')?.shadowRoot || host : document; const all = [...root.querySelectorAll(q)].filter(seen); return all.find(front) || all[0] || null; };
function rowsOf(kind) {
  if (kind !== 'tree') return kind === 'home' && !Store.nick ? [] : SCREEN[kind].map(([q, k]) => ({ find: () => spotOf(q), text: T(k) }));
  const t = TreePage.tree, id = $('treeShape').dataset.shape, how = 'pal_' + id, said = String(T(how) || '').split('|'), own = !!t && (t.mine || t.mix);
  const shape = (SHAPE[id] || []).flatMap(([q, mine], i) => (said[i] && (own || !mine || mine === 2 && ORDER) ? [{ find: () => spotOf(q, q[0] !== '#'), text: said[i] }] : []));
  // 남의 트리: 바꿔 볼 수 있지만 남지 않는다. 바꿔 본 뒤에 나오는 말(order.js)과 같은 글을 쓴다.
  const tried = !own && ORDER ? [{ find: () => spotOf('#orderGo') || spotOf('#seeOrder') || spotOf('#seeShape'), text: T(TRIED) }] : [];
  return [...shape, ...tried, ...SCREEN.tree.map(([q, k]) => ({ find: () => spotOf(q), text: T(k) }))];
}

// ---------- 뼈대: 말 카드 하나, 짚는 테, 걸어다니는 친구(누르지 못하는 그림) ----------
const box = el('section'), ring = el('i'), pal = el('img'), say = el('p'), count = el('small'), tabs = el('div', 'gdTabs');
box.id = 'guide'; box.hidden = true; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', T('gd_title'));
ring.id = 'guideRing'; pal.id = 'guidePal'; pal.alt = ''; ring.hidden = pal.hidden = true;
// 짚는 동안에만 읽히지 않는 그림으로 표시한다. 닫혀 있을 때도 남겨 두면, 다른 창이 닫힌 뒤 가려 둔 것이 다 풀렸는지 알 수 없다.
const veil = (yes) => { for (const e of [ring, pal]) yes ? e.setAttribute('aria-hidden', 'true') : e.removeAttribute('aria-hidden'); };
const back = button('', '‹', () => step(-1), T('gd_back')), next = button('gdNext', '', () => (last() ? close() : step(1))), quit = button('gdQuit', '✕', () => close(), T('close'));
tabs.setAttribute('role', 'group'); tabs.setAttribute('aria-label', T('gd_title'));
const tab = (k, text) => { const b = button('', T(text), () => load(k)); b.dataset.k = k; return b; };
const top = el('div', 'gdTop'), foot = el('div', 'gdFoot'); top.append(tabs, quit); foot.append(back, count, next); box.append(top, say, foot);
document.body.append(ring, pal, box);

let on = false, rows = [], at = 0, kind = '', path = '', timer = 0, idle = 0, x = 0, y = 0;
const ahead = (d) => { for (let i = at + d; i >= 0 && i < rows.length; i += d) if (rows[i].find()) return i; return -1; };
const last = () => ahead(1) < 0;
const calm = () => reduced() || films().length > 0 && playing();
const films = () => Limo51.films(), playing = () => !!(TreePage.playing || Reel.film?.playing?.());
const hits = (a, b, gap = 0) => a.left < b.right + gap && a.right > b.left - gap && a.top < b.bottom + gap && a.bottom > b.top - gap;
const footOf = () => { const m = $('menu'); return m.parentNode === document.body && seen(m) ? m.getBoundingClientRect().height : 0; };
const headOf = () => (seen($('homeTop')) ? $('homeTop').getBoundingClientRect().bottom : 0);
// 말 카드의 자리: 재생기와 짚은 곳을 덮지 않는 가장 가까운 곳. 넓은 카드가 들어갈 데가 없으면 폭을 줄여 다시 찾는다.
function seat(target) {
  const f = films(), small = innerHeight <= 500, top0 = small ? 6 : headOf() + 8, r = ([a, b, w, h]) => ({ left: a, top: b, right: a + w, bottom: b + h });
  let any = null, clear = null; box.classList.toggle('low', small); (small ? foot : top).append(quit);
  for (const most of [340, 290, 240]) {
    const w = Math.min(most, innerWidth - 20); box.style.width = w + 'px';
    const h = box.offsetHeight, low = Math.max(4, innerHeight - footOf() - h - 8), xs = [], ys = [];
    for (let a = innerWidth - w - 10; a >= 10; a -= 24) xs.push(a); xs.push(10); for (let b = low; b >= Math.min(top0, low); b -= 14) ys.push(b);
    let best = null, near = 1e9;
    for (const b of ys) for (const a of xs) {
      const c = [a, b, w, h], me = r(c); any ||= c;
      if (f.some((v) => hits(me, v, 4))) continue; clear ||= c;
      if (target && hits(me, target, 8)) continue;
      const far = target ? Math.hypot(a + w / 2 - (target.left + target.right) / 2, b + h / 2 - (target.top + target.bottom) / 2) : low - b + (innerWidth - a) / 50;
      if (far < near) { near = far; best = c; }
    }
    if (best) { clear = best; break; }
  }
  const go = clear || any; box.style.width = go[2] + 'px'; box.style.left = go[0] + 'px'; box.style.top = go[1] + 'px'; return r(go);
}
// 친구의 자리: 말 카드 · 짚은 곳 · 재생기 · 다른 단추에 겹치지 않는 가까운 곳. stroll 이면 조금 떨어진 곳으로 산책한다.
function walk(target, card, stroll = false) {
  const s = innerWidth <= 760 ? 48 : 60, f = films(), to = target || card, best = [];
  for (let i = 0; i <= 14; i++) for (let j = 0; j <= 14; j++) {
    const a = 6 + (innerWidth - s - 12) * i / 14, b = headOf() + 4 + (innerHeight - footOf() - headOf() - s - 8) * j / 14, me = { left: a, top: b, right: a + s, bottom: b + s };
    if (stroll && !pal.hidden && Math.hypot(a - x, b - y) < s) continue;      // 산책은 지금 자리와 다른 곳으로
    if (hits(me, card, 4) || target && hits(me, target, 6) || f.some((v) => hits(me, v, 6))) continue;
    const far = Math.hypot(a + s / 2 - (to.left + to.right) / 2, b + s / 2 - (to.top + to.bottom) / 2);
    best.push([stroll ? Math.abs(far - 170) + Math.random() * 90 : far, a, b]);
  }
  best.sort((p, q) => p[0] - q[0]);
  const spot = best.slice(0, 90).find(([, a, b]) => Limo51.fits(a, b, s)); if (!spot) { if (!stroll) pal.hidden = true; return; }      // 가까이에 빈 데가 없으면 서지 않는다
  const [, a, b] = spot, far = pal.hidden ? 0 : Math.hypot(a - x, b - y); x = a; y = b; pal.hidden = false;
  pal.style.width = pal.style.height = s + 'px';
  // 재생기를 가로질러 걷지 않는다: 가는 길에 재생기가 있으면 그 자리로 바로 옮긴다.
  const over = f.some((v) => [0.2, 0.4, 0.6, 0.8].some((k) => { const r = pal.getBoundingClientRect(), px = r.left + (a - r.left) * k, py = r.top + (b - r.top) * k; return hits({ left: px, top: py, right: px + s, bottom: py + s }, v, 4); }));
  pal.style.transition = calm() || !far || over ? 'none' : 'transform ' + Math.round(Math.max(350, Math.min(1200, far * 2.2))) + 'ms cubic-bezier(.45,.05,.3,1)';
  pal.style.transform = 'translate(' + a.toFixed(0) + 'px,' + b.toFixed(0) + 'px)';
}
function put(stroll = false) {
  const n = rows[at]?.find(), r = n?.getBoundingClientRect(), t = r && { left: Math.max(4, r.left - 5), top: Math.max(4, r.top - 5), right: Math.min(innerWidth - 4, r.right + 5), bottom: Math.min(innerHeight - 4, r.bottom + 5) };
  ring.hidden = !t; if (t) ring.style.cssText = 'left:' + t.left + 'px;top:' + t.top + 'px;width:' + (t.right - t.left) + 'px;height:' + (t.bottom - t.top) + 'px';
  walk(t, seat(t), stroll);
}
function show(first = false) {
  const n = rows[at].find(), r = n.getBoundingClientRect();
  if (r.top < headOf() || r.bottom > innerHeight - footOf()) n.scrollIntoView({ block: r.height > innerHeight * 0.6 ? 'start' : 'center', behavior: 'auto' });
  const all = rows.filter((x) => x.find()), k = all.indexOf(rows[at]);
  say.textContent = rows[at].text; count.textContent = (k + 1) + ' / ' + all.length; back.disabled = ahead(-1) < 0; next.textContent = T(last() ? 'gd_done' : 'gd_next1');
  tabs.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === kind)));
  put();
  // 재생기와 짚은 곳 사이에 카드가 설 자리가 없으면, 짚은 곳을 위 · 아래로 굴려 자리를 낸다.
  for (const block of ['start', 'end']) { if (!hits(box.getBoundingClientRect(), ring.getBoundingClientRect())) break; n.scrollIntoView({ block, behavior: 'auto' }); put(); }
  idle = performance.now(); ring.classList.remove('tap'); void ring.offsetWidth; ring.classList.add('tap');
  if (!first) { const p = pal.getBoundingClientRect(); if (!pal.hidden) Limo51.boing(p); }
  Reach.say(rows[at].text);
}
function step(d) { const i = ahead(d); if (i < 0) return; at = i; show(); }
function load(k, first = false) {
  const list = rowsOf(k); if (!list.some((r) => r.find())) { if (k !== 'menu') return load('menu', first); return false; }
  kind = k; rows = list; at = rows.findIndex((r) => r.find()); show(first); return true;
}
// auto: 처음 한 번 저절로 나올 때. 하던 일의 초점을 빼앗지 않는다.
function open(auto = false) {
  if (on) return; if (Limo51.on) Limo51.close(); if (Ask51.on) Ask51.close();
  const here = page(), home = auto ? null : Reach.mark(() => document.getElementById('limoBall'), () => document.getElementById('meGo'), () => document.getElementById('brandToggle'));
  tabs.replaceChildren(...(here === 'menu' ? [] : [tab(here, 'gd_here')]), tab('menu', 'gd_menu'));
  pal.src = Brand.src(Brand.now); pal.hidden = true; box.hidden = false; on = true; veil(true); path = LT.here();
  if (!load(here, true)) { on = false; box.hidden = true; veil(false); return; }
  store(); Limo51.settle(); find = home; if (!auto) { next.focus({ preventScroll: true }); }
  clearInterval(timer); timer = setInterval(watch, 400);
}
let find = null;
const KEY = 'guide51', store = () => storeLocal(KEY, '1'), shown = () => !!readLocal(KEY);
function close() {
  if (!on) return; const inside = box.contains(document.activeElement), home = find; on = false; find = null; clearInterval(timer); box.hidden = ring.hidden = pal.hidden = true; veil(false);
  Limo51.settle(); if (inside && home) Reach.back(home);
}
const busy = () => !!document.querySelector('dialog[open]') || Limo51.on || Ask51.on || Limo51.full();
function watch() {
  if (!on) return; if (LT.here() !== path || busy()) { close(); return; }
  if (!rows[at].find()) { const i = ahead(1) >= 0 ? ahead(1) : ahead(-1); if (i < 0) { close(); return; } at = i; show(); return; }
  // 가만히 두면 가까운 데를 슬슬 돌아다닌다. 영상이 나오거나 움직임을 줄인 설정이면 서 있는다.
  const stroll = !calm() && !document.hidden && performance.now() - idle > 6000; if (stroll) idle = performance.now();
  const n = rows[at].find().getBoundingClientRect(), r = ring.getBoundingClientRect(), stale = Math.abs(Math.max(4, n.left - 5) - r.left) > 2 || Math.abs(Math.max(4, n.top - 5) - r.top) > 2, p = pal.getBoundingClientRect(), c = box.getBoundingClientRect();
  if (stroll || stale || films().some((f) => hits(p, f, 2) || hits(c, f, 0))) put(stroll);
}
addEventListener('resize', () => { if (on) put(); }); document.addEventListener('scroll', () => { if (on) put(); }, { capture: true, passive: true });
addEventListener('popstate', close);
document.addEventListener('keydown', (e) => { if (!on || e.key !== 'Escape' || e.isComposing || document.querySelector('dialog[open]')) return; e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); close(); }, true);
new MutationObserver(() => { if (on) pal.src = Brand.src(Brand.now); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-brand'] });

// 처음 한 번: 트리를 열어 놓고 잠깐 가만히 있을 때. 무엇을 쓰거나 다른 창이 떠 있으면 다음에 나온다.
let still = 0;
const first = setInterval(() => {
  if (shown() || on) { clearInterval(first); return; }
  const a = document.activeElement, quiet = page() === 'tree' && !$('treePage').hidden && !!TreePage.tree && !document.hidden && document.documentElement.classList.contains('up') && !busy() && !playing() && !seen(document.getElementById('brandHint')) && !document.querySelector('.odMenu') && !(a && a.matches('input,textarea,[contenteditable=true]'));
  still = quiet ? still + 1 : 0; if (still >= 4) { clearInterval(first); open(true); }
}, 500);
globalThis.Guide51 = { open: () => open(false), close, get on() { return on; }, SHAPE, SCREEN };
