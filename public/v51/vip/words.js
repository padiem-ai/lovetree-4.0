// 다가가기 화면의 말. 한국어 표(words-ko.js)가 바탕이고, 다른 언어는 표가 생기면 READY 에 더한다. 그때까지는 제목 등 몇 개만 그 언어로 나온다.
import KO from './words-ko.js';

const READY = ['ko'];
const SOME = {
  en: { title: 'VIP · the closest seat', lead: 'The song keeps going.', sortNew: 'Newest', sortAbc: 'A to Z', sortMine: 'Shows I entered', tear: 'Tear and enter', wallet: 'Ticket wallet' },
  ja: { title: 'VIP · いちばん近い席', lead: '席を変えても歌はそのまま。', sortNew: '新しい順', sortAbc: '名前順', sortMine: '行った公演', tear: '切って入る', wallet: 'チケット入れ' },
  es: { title: 'VIP · el asiento más cerca', lead: 'La canción sigue.', sortNew: 'Recientes', sortAbc: 'Alfabético', sortMine: 'Shows a los que fui', tear: 'Romper y entrar', wallet: 'Billetera' },
  pt: { title: 'VIP · o lugar mais perto', lead: 'A música continua.', sortNew: 'Recentes', sortAbc: 'Alfabético', sortMine: 'Shows que entrei', tear: 'Rasgar e entrar', wallet: 'Carteira' },
  th: { title: 'VIP · ที่นั่งที่ใกล้ที่สุด', lead: 'เปลี่ยนที่นั่งแล้วเพลงก็ยังต่อ', sortNew: 'ใหม่สุด', sortAbc: 'ตามชื่อ', sortMine: 'โชว์ที่เคยเข้า', tear: 'ฉีกแล้วเข้า', wallet: 'กระเป๋าตั๋ว' }
};
export const LANGS = ['ko', ...Object.keys(SOME)];
export const lang = (() => {
  try { const k = String(new URLSearchParams(location.search).get('lang') || localStorage.getItem('lt72.lang') || 'ko').slice(0, 2).toLowerCase(); return LANGS.includes(k) ? k : 'ko'; } catch { return 'ko'; }
})();
export const ready = READY.includes(lang);
const mine = SOME[lang] || {};

// 받침에 맞는 조사(v5/lang.js 의 josa 와 같은 규칙)
function josa(word, a, b) {
  const c = String(word).replace(/[^0-9A-Za-z\uac00-\ud7a3]+$/, '').at(-1) || '', i = c.charCodeAt(0);
  const end = i >= 0xac00 && i <= 0xd7a3 ? (i - 0xac00) % 28 : { 0: 21, 1: 8, 3: 16, 6: 1, 7: 8, 8: 8 }[c] || 0;
  return end && !(end === 8 && b === '\ub85c') ? a : b;
}
export function VW(key, v = {}) {
  const s = mine[key] ?? KO[key];
  if (s === undefined) return key;
  return s.replace(/\{(\w+)(?:\|([^|}]*)\|([^}]*))?\}/g, (_, k, a, b) => (v[k] ?? '') + (a === undefined ? '' : josa(v[k] ?? '', a, b)));
}
// index.html 의 글: data-w(글) · data-wl(읽어 주는 이름) · data-wp(빈칸의 안내)
export function dress(root = document) {
  for (const [at, put] of [['w', (e, s) => { e.textContent = s; }], ['wl', (e, s) => { e.ariaLabel = s; }], ['wp', (e, s) => { e.placeholder = s; }]]) {
    root.querySelectorAll('[data-' + at + ']').forEach((e) => put(e, VW(e.getAttribute('data-' + at))));
  }
}
