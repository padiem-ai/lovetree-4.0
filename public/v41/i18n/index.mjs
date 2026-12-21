// #790: 모듈 래퍼. core.js 한 벌을 쓰고 사전(ko 원본·en·ja·es·pt·th)을 등록한다.
// 개발용 ?lang=en 쿼리로 언어를 고를 수 있게 한다(단추 노출은 다음 단계에서 CTO 확인 후).
import './core.js';
import ko from './ko.mjs';
import en from './en.mjs';
import ja from './ja.mjs';
import es from './es.mjs';
import pt from './pt.mjs';
import th from './th.mjs';

const api = globalThis.LT41_I18N;
api.register('ko', ko);
api.register('en', en);
api.register('ja', ja);
api.register('es', es);
api.register('pt', pt);
api.register('th', th);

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

// #2535 A3: 셸 정적 문구(머리줄·계정 메뉴)는 data-i18n 표기로 그린다. ?lang= 세션 언어도 처음부터 함께 바뀐다.
export function applyStaticLang(root = globalThis.document) {
  try {
    if (!root) return;
    const lang = api.getLang();
    if (root.documentElement) root.documentElement.lang = lang;
    const put = (selector, attr, apply) => {
      root.querySelectorAll(selector).forEach((el) => {
        const key = el.getAttribute(attr);
        const text = key ? api.t(key) : '';
        if (text && text !== key) apply(el, text);
      });
    };
    put('[data-i18n]', 'data-i18n', (el, text) => { el.textContent = text; });
    put('[data-i18n-aria]', 'data-i18n-aria', (el, text) => { el.setAttribute('aria-label', text); });
    put('[data-i18n-description]', 'data-i18n-description', (el, text) => { el.setAttribute('aria-description', text); });
    put('[data-i18n-title]', 'data-i18n-title', (el, text) => { el.setAttribute('title', text); });
    put('[data-i18n-placeholder]', 'data-i18n-placeholder', (el, text) => { el.setAttribute('placeholder', text); });
    put('[data-i18n-tip]', 'data-i18n-tip', (el, text) => { el.setAttribute('data-lt-tip', text); });
  } catch {}
}
applyStaticLang();
api.onLangChange(() => applyStaticLang());

export const LT_I18N = api;
export const SUPPORTED_LANGS = api.SUPPORTED;
export const DEFAULT_LANG = api.DEFAULT_LANG;
export function normalizeLang(value) { return api.normalize(value); }
export function getLang() { return api.getLang(); }
export function setLang(value) { return api.setLang(value); }
export function onLangChange(fn) { return api.onLangChange(fn); }
export function t(key, vars) { return api.t(key, vars); }
// #790: 날짜·숫자 형식(Intl)에 넘기는 로케일. 사전에 없는 언어는 ko로 돌아간다.
// #790: 설정에서 화면 언어를 고른다. 기기에 저장하고(lt41.lang) v5 고르기(lt72.lang)도 함께 맞춰 두 판의 말이 같게 둔다.
export function setDisplayLang(value) {
  const next = api.setLang(value);
  try { globalThis.sessionStorage?.removeItem(api.QUERY_KEY || 'lt41.lang.query'); } catch {}
  try { globalThis.localStorage?.setItem('lt72.lang', next); } catch {}
  try { globalThis.sessionStorage?.removeItem('lt72.lang'); } catch {}
  // #3039 4번: 주소 ?lang= 이 저장값보다 먼저 읽히므로, 설정에서 직접 고른 언어가 새로고침 뒤에도 이기게 주소에서 lang을 뺀다.
  try {
    const loc = globalThis.location;
    if (loc && typeof URL !== 'undefined') {
      const url = new URL(loc.href);
      if (url.searchParams.has('lang')) {
        url.searchParams.delete('lang');
        globalThis.history?.replaceState?.(globalThis.history.state ?? null, '', url.pathname + url.search + url.hash);
      }
    }
  } catch {}
  try { if (typeof document !== 'undefined' && document.documentElement) document.documentElement.lang = next; } catch {}
  return next;
}
export function intlLocale(value = api.getLang()) {
  const lang = api.normalize(value);
  if (lang === 'en') return 'en-US';
  if (lang === 'ja') return 'ja-JP';
  if (lang === 'es') return 'es-ES';
  if (lang === 'pt') return 'pt-BR';
  if (lang === 'th') return 'th-TH';
  return 'ko-KR';
}
export function readStoredLang(storage) { return api.readStored(storage); }
export function writeStoredLang(storage, value) {
  const next = api.normalize(value);
  const ok = api.writeStored(storage, next);
  if (ok) api.setLang(next);
  return next;
}
