// 이야기책 템플릿(디자인 11판 storylook.js, #3376). 책의 내용은 그대로이고 옷만 갈아입는다. 옷은 storylook.css 가 #storyRead[data-look] 로 입힌다.
//   만드는 사람: 표지 아래 [템플릿 입혀 보기] 한 줄. 고른 것은 이 기기에 남고, 보낼 때 책과 함께 간다. 받는 사람: 보낸 옷 그대로 열린다.
//   책을 처음 열 때 받는다. 한국어 말도 여기에 둔다.
const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: import.meta.resolve('/v51/storylook.css') });
export const ready = new Promise((ok) => { css.onload = css.onerror = ok; document.head.append(css); });
export const LOOKS = [['', '기본'], ['letter', '편지 봉투'], ['film', '필름 사진첩'], ['mag', '잡지'], ['cook', '요리 노트'], ['study', '공부 노트']];
export const ok = (k) => (LOOKS.some((l) => l[0] === k) ? k : '');
export const mine = () => ok(readLocal('storyLook') || '');
export const keep = (k) => storeLocal('storyLook', ok(k));
// 책에 옷을 입힌다. 모르는 이름이면 기본
export const wear = (box, k) => { k = ok(k); if (k) box.dataset.look = k; else delete box.dataset.look; return k; };
// 표지 아래 한 줄: 칸마다 내 책의 순간 그림이 그 옷을 입고 있다. 누르면 책 전체가 바로 바뀐다
export function strip(items, thumb, now, pick) {
  const { el, button } = LT, w = el('div', 'slStrip'), row = el('div', 'slRow');
  row.append(...LOOKS.map(([k, name], i) => {
    const b = button('slTile', '', () => { row.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); pick(k); see(b, true); }, name + ' 템플릿 입혀 보기');
    const m = el('span', 'slMini'), x = items[Math.min(items.length - 1, Math.floor(i * items.length / LOOKS.length))];
    m.dataset.mini = k || 'base'; m.append(...(x ? [thumb(x.m)] : []), el('i'), el('i')); b.append(m, el('span', '', name)); b.setAttribute('aria-pressed', String(k === now)); return b;
  }));
  // 폰에서는 줄이 옆으로 넘어간다. 고른 칸이 가운데 보이게 줄만 옮긴다(화면은 움직이지 않는다)
  const see = (b, soft) => row.scrollTo({ left: b.offsetLeft - row.offsetLeft - (row.clientWidth - b.offsetWidth) / 2, behavior: soft ? 'smooth' : 'auto' });
  requestAnimationFrame(() => { const b = row.querySelector('[aria-pressed=true]'); if (b && row.scrollWidth > row.clientWidth) see(b); });
  w.append(el('b', '', '템플릿 입혀 보기'), row); return w;
}
// 지민이를 · 카리나를 · 내 최애를
const end = (s) => { const c = s.charCodeAt(s.length - 1) - 44032; return c >= 0 && c % 28 > 0; };
export const tell = (who) => { const n = String(who || '').split(' ').at(-1); return (/[가-힣]$/.test(n) ? n + (end(n) ? '이를' : '를') : '내 최애를') + ' 친구에게 소개해 봐. 무료로 만들어 둔 책이야. 링크 하나면 그대로 열려'; };
// 공유 창에서 함께 가는 한마디
export const ASK = ['내가 빠진 이야기를 책으로 엮었어. 첫 장부터 넘겨 봐', '처음 멈춘 날부터 지금까지, 한 권이야'];
// 11판에서 바뀐 말. 앞 판의 말은 함께 쓰는 사전에 그대로 있고, 한국어 책에서만 이 말을 쓴다
export const SAY = {
  st_noMemo: '속마음 없이 담은 순간', st_shortSay: '길면 마음이 움직인 곳만 짧게 봐요', st_withMemo: '속마음도 함께',
  st_askSay: '내가 쓴 속마음 {n}개가 책에 들어 있어요. 링크를 받은 사람은 누구나 볼 수 있어요.', sb_tooBig: '글이 너무 많아 책 한 권에 담을 수 없어요. 속마음을 덜 골라 주세요.',
};
