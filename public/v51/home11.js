// 회원 홈의 쇼츠 칸(디자인 11판 home.js). 홈을 그릴 때 받는다.
//   컴퓨터는 [이어 보기] 줄의 맨 앞 한 칸, 휴대폰은 취향 칩 위의 한 줄. 그림은 내 취향에 맞는 세로 영상 셋이고, 셋이 안 되면 칸이 없다.
//   어디서 볼지는 설정의 [쇼츠]가 정한다: home 홈에서 보기(처음 값) · first 들어오면 바로 · hide 숨기기
const { el, button } = LT, KO = { show: '쇼츠 보기', keep: '쇼츠 이어 보기', say: '내 취향의 순간을 이어서 봐요' };
export const keys = Object.keys(KO);
const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: import.meta.resolve('/v51/home11.css') });
export const ready = new Promise((ok) => { css.onload = css.onerror = ok; document.head.append(css); });
const go = () => LT.go('/reel?shorts', { range: { kind: Taste.keys().length ? 'taste' : 'all', short: true, fromGrid: true } });
let was = '', picks = [];
function three(pool) {
  const top = Taste.keys(), all = pool.flatMap((t) => t.moments.filter((m) => m.vertical && !m.out && !Taste.forgets(m, t)).map((m) => ({ m, t }))), near = all.filter((x) => top.some((k) => k[0] === 'p' && Taste.fits(k, x.m, x.t))), from = near.length > 2 ? near : all, sign = [Store.nick, top.join(), from.length].join('|');
  if (sign !== was) { was = sign; picks = []; const l = from.slice(); while (picks.length < 3 && l.length) { const [x] = l.splice(Math.floor(Math.random() * l.length), 1); if (!picks.some((y) => y.m.id === x.m.id)) picks.push(x); } }
  return picks.length > 2 ? picks : [];
}
const pics = (l) => l.map((x) => Object.assign(LT.pic(el('img'), { ...x.m, thumb: true }), { alt: '' }));
export function shorts(pool) {
  const l = document.documentElement.dataset.shorts === 'hide' ? [] : three(pool), name = KO[readLocal('shortsSeen') === '1' ? 'keep' : 'show'], rail = document.querySelector('#laneKeep .rail');
  rail.querySelector('.keepShorts')?.remove(); document.getElementById('goShorts')?.remove(); if (!l.length) { document.getElementById('laneKeep').hidden = !rail.childElementCount; return; }
  const card = button('vCard keepShorts in', '', go), pic = el('span', 'vPic'); pic.append(...pics(l), el('i', '', '▶')); card.append(pic, el('strong', '', name), el('small', '', KO.say)); rail.prepend(card); if (rail.scrollLeft < 300) rail.scrollLeft = 0;      // 넘치는 줄에서는 앞에 끼운 만큼 밀려 이 칸이 가려진다
  const bar = button('', '', go), row = el('span', 'gsPics'), say = el('span', 'gsSay'); bar.id = 'goShorts'; row.append(...pics(l)); say.append(el('b', '', name), el('small', '', KO.say)); bar.append(row, say, el('i', '', '▶')); document.getElementById('likesBar').before(bar);
  document.getElementById('laneKeep').hidden = false;      // 컴퓨터에서는 이 칸만 있어도 줄이 선다. 휴대폰에서 볼 것이 없으면 home11.css 가 줄을 숨긴다
}
