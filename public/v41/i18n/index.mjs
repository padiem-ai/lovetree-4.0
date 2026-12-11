// #790: 모듈 래퍼. core.js 한 벌을 쓰고 사전(ko 원본·en)을 등록한다.
// 개발용 ?lang=en 쿼리로 언어를 고를 수 있게 한다(단추 노출은 다음 단계에서 CTO 확인 후).
import './core.js';
import ko from './ko.mjs';
import en from './en.mjs';

const api = globalThis.LT41_I18N;
api.register('ko', ko);
api.register('en', en);

function langFromQuery(search) {
  try {
    const value = new URLSearchParams(search || '').get('lang');
    return value ? api.normalize(value) : '';
  } catch { return ''; }
}

try {
  const fromQuery = langFromQuery(typeof location !== 'undefined' ? location.search : '');
  // ?lang= 는 개발용 — 기기에 저장하지 않는다(단추가 없어 되돌리기 어려워지지 않게).
  // #2535 A3: 같은 탭의 프레임(보드·책·지도)도 주소 언어를 따르게 세션에만 남긴다(저장 언어는 그대로).
  if (fromQuery) {
    api.setLang(fromQuery, false);
    try { globalThis.sessionStorage?.setItem(api.QUERY_KEY || 'lt41.lang.query', fromQuery); } catch {}
  }
} catch {}

export const LT_I18N = api;
export const SUPPORTED_LANGS = api.SUPPORTED;
export const DEFAULT_LANG = api.DEFAULT_LANG;
export function normalizeLang(value) { return api.normalize(value); }
export function getLang() { return api.getLang(); }
export function setLang(value) { return api.setLang(value); }
export function onLangChange(fn) { return api.onLangChange(fn); }
export function t(key, vars) { return api.t(key, vars); }
export function readStoredLang(storage) { return api.readStored(storage); }
export function writeStoredLang(storage, value) {
  const next = api.normalize(value);
  const ok = api.writeStored(storage, next);
  if (ok) api.setLang(next);
  return next;
}
