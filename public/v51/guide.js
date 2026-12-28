// 화면 안내(22): 화면마다 짚을 곳과, 안내를 여는 길. 손가락은 guide-tour.js, 한국어 화면은 learn/ 에 있다.
import { Tip, Walk } from '/v51/tips.js';
const { button } = LT;
// 화면마다 짚을 곳. 말은 사전의 tt_<화면> 에 같은 차례로 있다.
const SCREEN = {
  home: ['#menu [data-do=browse]', '#menu [data-do=near]', '#menu .add'],
  moments: ['#moments .chips11', '#mmGrid .mmCell .vCard', '#moments .short11'],
  trees: ['#treesPage .chips11', '#trBody .cover', '#treesPage .pick11', '#trBody .trStar'],
  lovees: ['#lvBody .lvStrip button', '#lvBody .lvName', '#lvBody .cardFollow'],
  tree: ['#seeNext', '#tdFeels:not([hidden]),#feelNow:not(:disabled)', '#say [data-strip=memo]', '#seeShape', '#seeBig', '#treeSend', '#seeLike'],
  plays: ['#plChips', '#plBody button'],
  space: ['#spaceBar .swap', '#plots :is(.plot[data-key],.vCard,.spBook),#byDays .dayShot', '#menu .add'],
  rank: ['.rkTabs', '.rkChip', '.rkTopOne,.rkLine'],
  result: ['#treePlant', '#treeSend', '#treeAgain', '#seeShape'],
  menu: ['#menu [data-do=top]', '#menu [data-do=browse],#lookTabs [data-k=browse]', '#menu [data-do=trees],#lookTabs [data-k=trees]', '#menu [data-do=games]', Lang.now === 'ko' ? '#menu [data-do=near]' : '', '#menu .add', '#menu [data-do=space]', '#aiGo']
};
let turn = 0, tour = null, asked = 0;
const page = () => ({ '/': 'home', '/moments': 'moments', '/trees': 'trees', '/lovees': 'lovees', '/rank': 'rank', '/space': 'space', '/tree': 'tree', '/mix': 'tree', '/result': 'result', '/play': 'plays' }[LT.here().split('?')[0]] || 'menu');
const show = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden' && n.getBoundingClientRect().width > 4;
const find = (q) => q && [...document.querySelectorAll(q)].find(show) || null;
const word = (k) => T(k);      // 이어 붙인 열쇠
const stepsOf = (k) => { const said = word('tt_' + k).split('|'); return SCREEN[k].map((q, i) => [q, said[i]]); };
const learn = (act) => void import('/v51/learn/learn.js').then((m) => { Tip.shut(); Walk.stop(); act(m); }, () => LT.toast(T('pleaseTryAgain')));
function open() {
  if (Lang.now === 'ko') { learn(() => Learn51.here()); return; }
  const my = ++asked; return import('/v51/guide-tour.js').then((m) => { tour = m; if (my === asked) m.open({ page, find, stepsOf }); }, () => LT.toast(T('pleaseTryAgain')));
}
const close = () => { asked++; tour?.close(); };
// 아래에서 쉬는 친구를 누르면(limo.js): 이 화면의 말을 한 줄만 단추 옆에서 해 준다. 누를 때마다 다음 줄이다.
function peek() { const list = stepsOf(page()), ok = (list.some((s) => find(s[0])) ? list : stepsOf('menu')).filter((s) => find(s[0])); for (let i = 0; i < ok.length; i++) { const [q, text] = ok[turn++ % ok.length]; if (Tip.say(find(q), text)) return true; } return false; }
globalThis.Guide51 = { open, close, peek, page, SCREEN, pick: () => learn((m) => m.pick()), get on() { return !!tour?.state.on || !!globalThis.Learn51?.on; }, get kind() { return tour?.state.kind || ''; } };

if (Lang.now === 'ko') {
  const b = button('round', '', Guide51.pick, '사용법'); b.id = 'learnGo'; b.title = '사용법'; b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6.600C10.400 5.300 7.800 4.700 4 4.800v13c3.800-.1 6.400.5 8 1.800 1.600-1.300 4.200-1.900 8-1.800v-13c-3.800-.1-6.400.5-8 1.800Zm0 0v13"/></svg>'; document.getElementById('langGo').after(b, document.getElementById('bell'));
  setTimeout(() => void import('/v51/learn/greet.js').then((m) => m.begin(), () => {}), 2500);}

// 모양 안의 친구는 트리 화면을 처음 열 때 받는다.
let pal = null;
const wait = setInterval(() => { if (pal || $('treePage').hidden || !TreePage.tree) return; clearInterval(wait); pal = import('/v51/pal.js').catch(() => { pal = null; }); }, 200);
