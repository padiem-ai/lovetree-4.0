// 따라 하기 화면의 말. 지금은 한국어 표(words-ko.js)뿐이다. 다른 언어는 표가 생기면 여기 LANGS 에 더한다.
import KO from './words-ko.js';

export const LANGS = { ko: KO };
export const lang = (() => {
  try { const k = String(new URLSearchParams(location.search).get('lang') || localStorage.getItem('lt72.lang') || 'ko').slice(0, 2).toLowerCase(); return Object.hasOwn(LANGS, k) ? k : 'ko'; } catch { return 'ko'; }
})();

// 받침에 맞는 조사(v5/lang.js 의 josa 와 같은 규칙)
function josa(word, a, b) {
  const c = String(word).replace(/[^0-9A-Za-z\uac00-\ud7a3]+$/, '').at(-1) || '', i = c.charCodeAt(0);
  const end = i >= 0xac00 && i <= 0xd7a3 ? (i - 0xac00) % 28 : { 0: 21, 1: 8, 3: 16, 6: 1, 7: 8, 8: 8 }[c] || 0;
  return end && !(end === 8 && b === '\ub85c') ? a : b;
}
export function VW(key, v = {}) {
  const s = LANGS[lang][key] ?? KO[key];
  if (s === undefined) return key;
  return s.replace(/\{(\w+)(?:\|([^|}]*)\|([^}]*))?\}/g, (_, k, a, b) => (v[k] ?? '') + (a === undefined ? '' : josa(v[k] ?? '', a, b)));
}
// index.html 의 글: data-w(글) · data-wl(읽어 주는 이름)
export function dress(root = document) {
  document.documentElement.lang = lang;
  root.querySelectorAll('[data-w]').forEach((e) => { e.textContent = VW(e.getAttribute('data-w')); });
  root.querySelectorAll('[data-wl]').forEach((e) => { e.setAttribute('aria-label', VW(e.getAttribute('data-wl'))); });
}
