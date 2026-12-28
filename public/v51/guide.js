// 화면 안내(22). 확정 디자인 v7.12 의 tutor.js 그대로다: 화면을 어둡게 하고 빨간 손가락이 지금 화면의 단추를 차례로 짚으며 한 줄로 말한다. 저절로 넘어가고, 멈추고, 앞뒤로 넘기고, 다시 볼 수 있다.
//   짚기만 한다. 대신 눌러 화면을 바꾸지 않고, 짚는 동안에도 아래 화면은 그대로 눌린다. 지금 화면에 없는 단추는 건너뛴다.
//   디자인과 다른 것: 어두운 막이 재생기를 덮으므로 여는 동안 영상을 쉬게 했다가 닫으면 잇는다 · 움직임을 줄인 설정에서는 저절로 넘기지 않는다 · 순위와 놀이 결과 화면의 줄은 디자인에 없어 전부터 있던 말을 쓴다.
//   모양마다의 쓰는 법은 모양 안의 친구(pal.js)가, 처음 한 번의 말풍선은 tips.js 가 맡는다.
import { Tip, Walk } from '/v51/tips.js';
const { el, button } = LT;
// 화면마다 짚을 곳. 말은 사전의 tt_<화면> 에 같은 차례로 있다.
const SCREEN = {
  home: ['#menu [data-do=browse]', '#menu [data-do=near]', '#menu .add'],
  moments: ['#moments .chips11', '#mmGrid .mmCell .vCard', '#moments .short11'],
  trees: ['#treesPage .chips11', '#trBody .cover', '#treesPage .pick11', '#trBody .trStar'],
  lovees: ['#lvBody .lvStrip button', '#lvBody .lvName', '#lvBody .cardFollow'],
  tree: ['#seeNext', '#feelNow:not(:disabled)', '#say [data-strip=memo]', '#seeShape', '#seeBig', '#treeSend', '#seeLike'],
  plays: ['#plChips', '#plBody button'],
  space: ['#spaceBar .swap', '#plots :is(.plot[data-key],.vCard,.spBook),#byDays .dayShot', '#menu .add'],
  rank: ['.rkTabs', '.rkChip', '.rkTopOne,.rkLine'],
  result: ['#treePlant', '#treeSend', '#treeAgain', '#seeShape'],
  menu: ['#menu [data-do=top]', '#menu [data-do=browse],#lookTabs [data-k=browse]', '#menu [data-do=trees],#lookTabs [data-k=trees]', '#menu [data-do=games]', Lang.now === 'ko' ? '#menu [data-do=near]' : '', '#menu .add', '#menu [data-do=space]', '#aiGo']
};
const page = () => ({ '/': 'home', '/moments': 'moments', '/trees': 'trees', '/lovees': 'lovees', '/rank': 'rank', '/space': 'space', '/tree': 'tree', '/mix': 'tree', '/result': 'result', '/play': 'plays' }[LT.here().split('?')[0]] || 'menu');
const FG = '<svg viewBox="0 0 44 54" aria-hidden="true"><path d="M10 26V9a6 6 0 0 1 12 0v13l10 2a7 7 0 0 1 6 7v9a10 10 0 0 1-10 10h-8a10 10 0 0 1-8-4L4 37a4.500 4.500 0 0 1 6-6z"/></svg>';
const IC = { play: 'M7 4.500v15l12-7.500Z', stop: 'M7 5v14M17 5v14', again: 'M4.500 12a7.500 7.500 0 1 0 2.400-5.500M4.500 4v4.500H9' }, ic = (k) => '<svg viewBox="0 0 24 24" aria-hidden="true" fill="' + (k === 'play' ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"><path d="' + IC[k] + '"/></svg>';
let box = null, kind = '', rows = [], at = 0, run = true, timer = 0, watch = 0, spot, hand, say, nums, go, tabs, path = '', home = null, wake = null, turn = 0;
const show = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden' && n.getBoundingClientRect().width > 4;
const find = (q) => q && [...document.querySelectorAll(q)].find(show) || null;
const word = (k) => T(k);      // 이어 붙인 열쇠
const stepsOf = (k) => { const said = word('tt_' + k).split('|'); return SCREEN[k].map((q, i) => [q, said[i]]); };
function put() {
  if (!box) return; if (LT.here() !== path || Ask51.on || document.querySelector('dialog[open]')) { close(); return; }
  const n = find(rows[at][0]); if (!n) { next(1); return; }
  const r = n.getBoundingClientRect(), x = Math.max(6, r.left - 6), y = Math.max(6, r.top - 6), w = Math.min(innerWidth - 6, r.right + 6) - x, h = Math.min(innerHeight - 6, r.bottom + 6) - y;
  spot.style.cssText = 'left:' + x + 'px;top:' + y + 'px;width:' + w + 'px;height:' + h + 'px';
  const tall = 54, cx = Math.max(20, Math.min(innerWidth - 40, r.left + Math.min(r.width / 2, 170))), mid = r.top + Math.min(r.height / 2, 90), down = mid + tall + 4 > innerHeight - 8; hand.classList.toggle('flip', down);
  hand.style.transform = 'translate(' + (cx - 16) + 'px,' + (down ? mid - tall : mid) + 'px)';
  const bar = box.querySelector('.ttBar'); bar.classList.toggle('top', r.top > innerHeight - 190);
  // 말은 짚은 곳 아래, 자리가 없으면 위. 아래 조작 줄과 겹치지 않는다
  const sw = say.offsetWidth, sh = say.offsetHeight, floor = bar.getBoundingClientRect(), low = Math.max(y + h, mid + tall) + 12, over = low + sh > (floor.top > innerHeight / 2 ? floor.top : innerHeight) - 8, ty = over ? Math.max(8, Math.min(y, down ? mid - tall : y) - sh - 12) : low;
  say.style.left = Math.max(12, Math.min(innerWidth - sw - 12, cx - sw / 2)) + 'px'; say.style.top = ty + 'px';
}
function step() {
  clearTimeout(timer); const n = find(rows[at][0]); if (!n) { next(1); return; }
  const r = n.getBoundingClientRect(); if (r.top < 70 || r.bottom > innerHeight - 90) n.scrollIntoView({ block: r.height > innerHeight * 0.6 ? 'start' : 'center', behavior: 'auto' });
  say.textContent = rows[at][1]; nums.textContent = (at + 1) + ' / ' + rows.length; put(); if (!box) return;
  for (const e of [hand, spot]) { e.classList.remove('tap'); void e.offsetWidth; e.classList.add('tap'); }
  if (run) timer = setTimeout(() => { if (at < rows.length - 1) next(1); else pause(); }, 2400 + rows[at][1].length * 75);
}
function next(d) { const from = at; for (let i = at + d; i >= 0 && i < rows.length; i += d) if (find(rows[i][0])) { at = i; step(); return; } at = from; pause(); }
function face() { go.innerHTML = ic(run ? 'stop' : 'play'); go.ariaLabel = go.title = T(run ? 'tt_pause' : 'tt_go'); }
function pause() { run = false; clearTimeout(timer); if (box) face(); }
function load(k) {
  kind = k; rows = stepsOf(k).filter((s) => find(s[0])); at = 0; run = !reduced(); tabs.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.k === 'menu') === (k === 'menu'))));
  if (!rows.length) { if (k !== 'menu') load('menu'); else close(); return; } face(); step();
}
// 한국어 화면은 즐기는 법(learn/)이 맡는다: 손가락이 진짜 단추를 눌러 보인다. 부른 때 처음 받는다.
const learn = (act) => void import('/v51/learn/learn.js').then((m) => { Tip.shut(); Walk.stop(); act(m); }, () => LT.toast(T('pleaseTryAgain')));
function open() {
  if (Lang.now === 'ko') { learn(() => Learn51.here()); return; }
  close(); Tip.shut(); Walk.stop(); if (Ask51.on) Ask51.close(); if (typeof Sift === 'object') Sift.close(); if (page() === 'tree' && TreePage.learn?.()) return; path = LT.here(); home = Reach.mark(() => document.getElementById('limoBall'), () => document.getElementById('meGo'), () => document.getElementById('brandToggle')); wake = Limo51.hush();
  box = el('div'); box.id = 'tutor'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', T('gd_title')); spot = el('i', 'ttSpot'); hand = el('i', 'ttHand'); hand.innerHTML = FG; say = el('p', 'ttSay'); say.setAttribute('aria-live', 'polite'); nums = el('b'); tabs = el('span', 'ttTabs');
  const here = page(), bar = el('div', 'ttBar'), one = (t, x) => { const b = button('', T(t), () => load(x === 'menu' ? 'menu' : here)); b.dataset.k = x; return b; }; tabs.append(...(here === 'menu' ? [] : [one('gd_here', 'here')]), one('gd_menu', 'menu'));
  go = button('ttGo', '', () => { if (run) pause(); else { if (at >= rows.length - 1) at = 0; run = true; face(); step(); } }); const again = button('', '', () => { at = 0; run = !reduced(); face(); step(); }, T('tt_again')); again.innerHTML = ic('again'); again.title = T('tt_again');
  bar.append(tabs, button('', '‹', () => { pause(); next(-1); }, T('gd_back')), go, button('', '›', () => { pause(); next(1); }, T('gd_next1')), nums, again, button('', '✕', () => close(), T('close'))); box.append(spot, hand, say, bar); document.documentElement.append(box);
  addEventListener('resize', put); document.addEventListener('scroll', put, true); document.addEventListener('keydown', keys, true); watch = setInterval(put, 500); load(here); if (box) go.focus({ preventScroll: true });
}
const keys = (e) => { if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); e.stopImmediatePropagation(); close(); } };
function close() {
  if (!box) return; const had = box.contains(document.activeElement), back = home, on = wake; clearTimeout(timer); clearInterval(watch); removeEventListener('resize', put); document.removeEventListener('scroll', put, true); document.removeEventListener('keydown', keys, true); box.remove(); box = home = wake = null;
  if (had && back) Reach.back(back); if (LT.here() === path) on?.();
}
addEventListener('popstate', () => close());
// 아래에서 쉬는 친구를 누르면(limo.js): 이 화면의 말을 한 줄만 단추 옆에서 해 준다. 누를 때마다 다음 줄이다.
function peek() { const list = stepsOf(page()), ok = (list.some((s) => find(s[0])) ? list : stepsOf('menu')).filter((s) => find(s[0])); for (let i = 0; i < ok.length; i++) { const [q, text] = ok[turn++ % ok.length]; if (Tip.say(find(q), text)) return true; } return false; }
globalThis.Guide51 = { open, close, peek, page, SCREEN, pick: () => learn((m) => m.pick()), get on() { return !!box || !!globalThis.Learn51?.on; }, get kind() { return kind; } };

if (Lang.now === 'ko') {
  // 머리줄의 펼친 책 [사용법]. 휴대폰에서는 자리가 없어 AI 창과 내 메뉴에 있다
  const b = button('round', '', Guide51.pick, '사용법'); b.id = 'learnGo'; b.title = '사용법'; b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round"><path d="M12 6.600C10.400 5.300 7.800 4.700 4 4.800v13c3.800-.1 6.400.5 8 1.800 1.600-1.300 4.200-1.900 8-1.800v-13c-3.800-.1-6.400.5-8 1.800Zm0 0v13"/></svg>'; document.getElementById('langGo').after(b, document.getElementById('bell'));
  setTimeout(() => void import('/v51/learn/greet.js').then((m) => m.begin(), () => {}), 2500);      // 처음 온 메뉴에서 한 번만 나오는 작은 줄
}

// 모양 안의 친구는 트리 화면을 처음 열 때 받는다.
let pal = null;
const wait = setInterval(() => { if (pal || $('treePage').hidden || !TreePage.tree) return; clearInterval(wait); pal = import('/v51/pal.js').catch(() => { pal = null; }); }, 200);
