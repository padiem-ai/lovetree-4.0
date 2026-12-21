// #2441 사용자 글 AI 번역 — 화면 쪽 한 벌. 공개 글(순간 제목·댓글·트리 제목) 옆에 '번역 보기' 단추를 두고,
// 누르면 번역문과 '원문 보기'로 바꿔 보이며 'AI 번역' 표시를 곁들인다. 원문은 바뀌지 않는다(번역문은 화면에서만 바꿔 보인다).
// · 단추는 글 언어가 내 화면 언어와 다를 때만 보인다 — 글자 종류로 확실히 아는 경우만(영어는 글자 모양만으로 알 수 없어 영어 화면의 라틴 글은 숨긴다).
// · 번역문은 사용자가 단추를 누를 때만 요청한다. 같은 글·같은 언어의 저장된 번역은 서버가 모두에게 같이 주고 횟수를 세지 않는다.
// · 모든 글자는 textContent 로만 넣는다(innerHTML 없음). 새 문구는 t() 사전 키로만 쓴다.
// 구조: 순수 판별(글자 종류) → 컨트롤러(켜짐·저장 캐시·오류 매핑, DOM 없음) → 화면 부품(createTextTranslation).
import { getLang, onLangChange, t } from './i18n/index.mjs';
import { normalizeTranslationLang } from './domain.mjs';
import { readViewPreference, writeViewPreference } from './shell/view-preference-cache.mjs';
import { isVisitMode } from './visit-mode.mjs';

// #2614: 4자 미만은 글자 종류만으로 언어를 단정하기 어렵고(예: '봄날'·'BTS') 번역 왕복만 늘어난다 — 기준은 그대로 둔다.
export const TRANSLATION_MIN_LETTERS = 4;
export const TRANSLATION_DOMINANT = 0.7;
// #2532 작은 고침: 한글 글자가 이 비율 이상 섞인 글은 한국어 화면(또는 한국어 대상)에서는 단추를 보이지 않는다.
// 영어가 섞인 한국어 제목에 번역 단추가 떴다가 서버가 '같은 언어'로 돌려주며 사라지는 일을 막는다.
export const TRANSLATION_KO_HANGUL_HIDE_SHARE = 0.25;
/** 'same' 답을 보인 뒤 단추 줄을 접을 때까지의 시간(ms). */
export const TRANSLATION_SAME_NOTE_MS = 3000;
const URL_OR_EMAIL = /https?:\/\/\S+|[\w.+-]+@[\w-]+\.[\w.-]+/gu;

/** 글자(문자 종류)별 개수. 주소·이메일·숫자·공백·문장 부호·이모지는 세지 않는다. */
export function scriptProfile(text) {
  const counts = { total: 0, hangul: 0, kana: 0, han: 0, thai: 0, latin: 0, other: 0 };
  const clean = String(text ?? '').normalize('NFC').replace(URL_OR_EMAIL, ' ');
  for (const ch of clean) {
    if (!/\p{L}/u.test(ch)) continue;
    counts.total += 1;
    if (/\p{Script=Hangul}/u.test(ch)) counts.hangul += 1;
    else if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(ch)) counts.kana += 1;
    else if (/\p{Script=Han}/u.test(ch)) counts.han += 1;
    else if (/\p{Script=Thai}/u.test(ch)) counts.thai += 1;
    else if (/\p{Script=Latin}/u.test(ch)) counts.latin += 1;
    else counts.other += 1;
  }
  return counts;
}

/** 'short' | 'ko' | 'ja' | 'zh' | 'th' | 'latin' | 'other' | 'mixed' — 글자 종류로 확실할 때만 한 가지를 고른다. */
export function detectScriptLanguage(text) {
  const c = scriptProfile(text);
  if (c.total < TRANSLATION_MIN_LETTERS) return 'short';
  const share = (n) => n / c.total;
  if (share(c.hangul) >= TRANSLATION_DOMINANT) return 'ko';
  // #2614: 가나 한 자라도 있으면 일본어 쪽으로 본다(한자 위주 일본어 문장).
  if (c.kana >= 1 && share(c.kana + c.han) >= TRANSLATION_DOMINANT) return 'ja';
  if (share(c.han) >= TRANSLATION_DOMINANT) return 'zh';
  if (share(c.thai) >= TRANSLATION_DOMINANT) return 'th';
  if (share(c.latin) >= TRANSLATION_DOMINANT) return 'latin';
  if (share(c.other) >= TRANSLATION_DOMINANT) return 'other';
  return 'mixed';
}

/**
 * 이 글에 '번역 보기'를 보일까. 글 언어가 화면 언어와 다르다고 확실할 때만 true.
 * · 화면 ko: 한글 위주 글만 숨긴다(라틴·가나·태국·그 밖은 한국어가 아님이 확실하다).
 * · 화면 en: 라틴 글은 영어인지 프랑스어인지 알 수 없어 숨기고(AI 언어 판별은 다음 단계), 한글·가나·한자·태국 글은 보인다.
 * · 너무 짧은 글·여러 글자가 섞인 글은 단정하지 않으므로 숨긴다.
 */
/** 글자 중 한글 비율(주소·숫자 등은 세지 않는다). */
export function hangulShare(text) {
  const c = scriptProfile(text);
  return c.total ? c.hangul / c.total : 0;
}

/**
 * #2614: 우세 판정(70%)에 못 미쳐 'mixed'로 떨어져도 외국 글자가 분명한 글.
 * · 일본어 섞임: 가나가 있고 가나+한자가 2자 이상이며 한글·태국이 없고 라틴이 우세(70%)가 아닐 때 — 'TWICEの瞬間'처럼 고유명사 라틴+일본어가 섞인 트리 제목.
 * · 한국어 섞임: 한글이 4자 이상(넓이 15% 이상)이고 가나·태국이 없을 때 — '카리나 직캠 - Jingle Bell Rock…'처럼 한국어+영어 노래 제목이 섞인 순간 제목.
 * 어느 쪽도 서버가 원문 언어를 다시 판정하므로, 빗나간 글은 '같은 언어' 안내로 접힌다.
 */
function foreignScriptMixedIn(text) {
  const c = scriptProfile(text);
  if (!c.total) return { jaMixed: false, koPresent: false };
  const jaMixed = c.kana >= 1 && c.kana + c.han >= 2 && c.hangul === 0 && c.thai === 0 && c.latin / c.total < TRANSLATION_DOMINANT;
  const koPresent = c.hangul >= 4 && c.kana === 0 && c.thai === 0 && c.hangul / c.total >= 0.15;
  return { jaMixed, koPresent };
}

export function offersTranslation(text, screenLang) {
  const kind = detectScriptLanguage(text);
  if (kind === 'short') return false;
  if (screenLang === 'ko') {
    if (hangulShare(text) >= TRANSLATION_KO_HANGUL_HIDE_SHARE) return false;
    if (kind === 'mixed') return foreignScriptMixedIn(text).jaMixed;
    return kind !== 'ko';
  }
  if (screenLang === 'en') {
    if (kind === 'mixed') { const { jaMixed, koPresent } = foreignScriptMixedIn(text); return jaMixed || koPresent; }
    if (kind === 'latin') return foreignScriptMixedIn(text).koPresent;
    return true;
  }
  // #790: 画面が日本語のときは日本語の文を隠し、韓国語・その他の文にだけ翻訳ボタンを出す。
  if (screenLang === 'ja') {
    if (kind === 'ja') return false;
    if (kind === 'mixed') return foreignScriptMixedIn(text).koPresent;
    return true;
  }
  // #790: 스페인어·포르투갈어 화면은 라틴 글을 그 언어인지 다른 말인지 알 수 없어 영어 화면과 같은 규칙으로 숨긴다.
  if (screenLang === 'es' || screenLang === 'pt') {
    if (kind === 'mixed') { const { jaMixed, koPresent } = foreignScriptMixedIn(text); return jaMixed || koPresent; }
    if (kind === 'latin') return foreignScriptMixedIn(text).koPresent;
    return true;
  }
  // #790: 태국어 화면은 태국어 글을 숨기고, 한국어·일본어·그 밖의 글에만 번역 단추를 보인다.
  if (screenLang === 'th') {
    if (kind === 'th') return false;
    if (kind === 'mixed') return foreignScriptMixedIn(text).koPresent;
    return true;
  }
  return false;
}

// #2530: 고른 번역 언어가 코드면 그 언어와 글자 종류가 다를 때만 단추를 보인다.
// 영어 대상은 라틴 글을 숨긴다(영어인지 다른 유럽 말인지 모름). 다른 코드는 라틴 글도 보인다(영어→그 언어 번역이 맞으므로).
export function offersTranslationForTarget(text, target) {
  const kind = detectScriptLanguage(text);
  if (kind === 'short') return false;
  if (!/^[a-z]{2,3}$/.test(String(target ?? ''))) return offersTranslation(text, getLang());
  // #2614: 섞인 글도 대상 언어와 다름이 분명하면 보인다(위 foreignScriptMixedIn 설명).
  const mixedOffer = (allowJa, allowKo) => { const { jaMixed, koPresent } = foreignScriptMixedIn(text); return (allowJa && jaMixed) || (allowKo && koPresent); };
  if (target === 'ko') {
    if (hangulShare(text) >= TRANSLATION_KO_HANGUL_HIDE_SHARE) return false;
    if (kind === 'mixed') return mixedOffer(true, false);
    return kind !== 'ko';
  }
  if (target === 'en') {
    if (kind === 'mixed') return mixedOffer(true, true);
    if (kind === 'latin') return mixedOffer(false, true);
    return true;
  }
  if (target === 'ja') {
    if (kind === 'mixed') return mixedOffer(false, true);
    return kind !== 'ja';
  }
  if (target === 'zh') {
    if (kind === 'mixed') return mixedOffer(true, true);
    return kind !== 'zh' && kind !== 'ja';
  }
  if (target === 'th') {
    if (kind === 'mixed') return mixedOffer(true, true);
    return kind !== 'th';
  }
  if (kind === 'mixed') return mixedOffer(true, true);
  return true;
}

// #2530: 번역 언어 고르기 — 자주 쓰는 여섯과 직접 쓴 이름. 회원은 계정 설정, 손님은 이 기기에 저장한다(기존 보기 설정 한 벌).
export const TRANSLATION_LANG_PRESETS = Object.freeze([
  { code: 'ko', key: 'translation.langKo' },
  { code: 'en', key: 'translation.langEn' },
  { code: 'ja', key: 'translation.langJa' },
  { code: 'th', key: 'translation.langTh' },
  { code: 'zh', key: 'translation.langZh' },
  { code: 'es', key: 'translation.langEs' },
  { code: 'pt', key: 'translation.langPt' }
]);
const TRANSLATION_LANG_KEY = 'translationLang';
let translationMemberSource = () => null;
/** 셸이 회원 세션을 넘겨 주는 다리(설치되지 않으면 손님 저장만 쓴다). */
export function setTranslationMemberSource(fn) { if (typeof fn === 'function') translationMemberSource = fn; }
function translationStorage() {
  try { return globalThis.localStorage || null; } catch { return null; }
}
function currentTranslationMember() {
  try { return translationMemberSource(); } catch { return null; }
}
// #2640: 방문 중에는 기기 저장(lt41.*) 읽기와 계정 저장(apply)이 모두 막힌다.
// 그래서 언어 고름을 이 순간의 메모리 기기 값으로 남긴다 — 방문을 나가면 사라지지만,
// 이 방문 안에서는 고른 언어가 다음 읽기에 그대로 반영된다(기기·계정 저장본은 건드리지 않는다).
let visitTranslationLang = null;
function translationAccountPref(member) {
  if (!member || member.snapshot?.().owned !== true) return null;
  if (isVisitMode()) return null;
  try {
    const prefs = typeof member.prefs === 'function' ? member.prefs() : member.state?.()?.prefs;
    return prefs && Object.hasOwn(prefs, TRANSLATION_LANG_KEY) ? normalizeTranslationLang(prefs[TRANSLATION_LANG_KEY]) : null;
  } catch { return null; }
}
export function readTranslationLangPref(storage = translationStorage()) {
  try {
    if (isVisitMode()) return visitTranslationLang;
    const fromAccount = translationAccountPref(currentTranslationMember());
    if (fromAccount) return fromAccount;
    return readViewPreference(currentTranslationMember(), storage, TRANSLATION_LANG_KEY);
  } catch { return null; }
}
export function writeTranslationLangPref(value, storage = translationStorage()) {
  const next = normalizeTranslationLang(value);
  const member = currentTranslationMember();
  // #2640: 방문 중에는 기기·계정 저장을 건드리지 않고 메모리 값만 남긴다.
  if (isVisitMode()) { visitTranslationLang = next; return next; }
  try { writeViewPreference(member, storage, TRANSLATION_LANG_KEY, next); } catch { return next; }
  try {
    const win = globalThis.window;
    if (win?.LT41 && member) {
      const prefs = typeof member.prefs === 'function' ? member.prefs() : member.state?.().prefs;
      if (prefs) win.LT41.prefs = prefs;
    }
  } catch { /* 거울은 없어도 저장 자체는 끝났다 */ }
  return next;
}
/** 지금 써야 할 대상 언어: 저장된 고름, 없으면 화면 언어. */
export function currentTranslationTarget(screenLang = getLang(), storage) {
  return readTranslationLangPref(storage) || screenLang;
}
export function translationLangLabel(value) {
  const clean = normalizeTranslationLang(value);
  if (!clean) return '';
  const preset = TRANSLATION_LANG_PRESETS.find((p) => p.code === clean);
  return preset ? t(preset.key) : clean;
}

const FAILURE_NOTE = Object.freeze({
  off: 'translation.unavailable',
  unavailable: 'translation.unavailable',
  pending: 'translation.pending',
  limit: 'translation.limit',
  rate: 'translation.rate',
  changed: 'translation.sourceChanged',
  same: 'translation.sameLanguage',
  unknown: 'translation.unknownLanguage'
});
const RETRY_REASONS = new Set(['unavailable', 'pending', 'rate', 'changed']);
const HIDE_REASONS = new Set(['off']);

/** 서버 응답을 화면이 다루는 이유 하나로 줄인다. */
export function failureReason(answer) {
  const code = String(answer?.code || '');
  if (code === 'login_required' || answer?.status === 401) return 'login';
  if (code === 'translate_off') return 'off';
  if (code === 'translation_limit') return 'limit';
  if (code === 'rate_limited') return 'rate';
  if (code === 'translation_source_changed') return 'changed';
  if (code === 'translation_same_language') return 'same';
  if (code === 'translation_unknown_language') return 'unknown';
  return 'unavailable';
}

const isPending = (answer) => answer?.ok === true && !answer.translated_text && (answer.code === 'translation_pending' || answer.status === 'pending');

/**
 * DOM 없는 컨트롤러 — 기능이 켜져 있는지(한 번만 묻는다)·저장 캐시·같은 글 동시 요청 합치기·오류 매핑을 맡는다.
 * api: { translationStatus(), translateText({kind,id,shareId,lang}) } (community-api.mjs)
 */
export function createTranslationController({ api, getScreenLang = getLang, requireLogin = null, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), pendingRetryMs = 3000, statusTtlMs = 5 * 60 * 1000, now = () => Date.now() } = {}) {
  let status = null;
  const cache = new Map();
  const inflight = new Map();
  const keyOf = (source, lang) => [source.kind, source.shareId, source.id, lang, source.text].join('\u0000');

  async function enabled() {
    if (status && now() - status.at < statusTtlMs) return status.value;
    const answer = await api.translationStatus().catch(() => null);
    // 네트워크 실패는 기억하지 않는다(다음 글에서 다시 묻는다) — 그 사이는 단추를 숨긴다.
    if (!answer || answer.ok !== true) return false;
    status = { value: answer.enabled === true, at: now() };
    return status.value;
  }

  async function ask(source, lang) {
    const call = () => api.translateText({ kind: source.kind, id: source.id, shareId: source.shareId, lang });
    let answer = await call();
    if (isPending(answer)) {
      await sleep(pendingRetryMs);
      answer = await call();
      if (isPending(answer)) return { ok: false, reason: 'pending' };
    }
    if (answer?.ok === true && typeof answer.translated_text === 'string' && answer.translated_text) {
      // 원문 언어가 대상 언어와 같으면 창구가 원문을 그대로 돌려준다(서버는 그것도 저장한다) — 번역된 것처럼 보이지 않게 안내만 한다.
      if (answer.source_language && (answer.source_language === lang || (answer.target_lang && answer.source_language === answer.target_lang))) return { ok: false, reason: 'same' };
      return { ok: true, text: answer.translated_text, sourceLanguage: answer.source_language || '', targetLang: /^[a-z]{2,3}$/.test(String(answer.target_lang ?? '')) ? answer.target_lang : lang, cached: answer.cached === true };
    }
    const reason = answer?.ok === true ? 'unavailable' : failureReason(answer);
    // 공통 로그인 안내는 api 가 이미 띄웠으면(login_required) 다시 띄우지 않는다.
    if (reason === 'login' && answer?.code !== 'login_required') requireLogin?.();
    return { ok: false, reason };
  }

  return {
    /** 이 글 옆에 단추를 보일까(글자 규칙 + 기능 켜짐). 고른 번역 언어가 있으면 그 기준으로 본다. */
    async eligible(source) {
      const text = String(source?.text ?? '');
      if (!source?.id || !source.shareId || !text.trim()) return false;
      if (!offersTranslationForTarget(text, currentTranslationTarget(getScreenLang()))) return false;
      return enabled();
    },
    async translate(source, targetOverride) {
      const lang = normalizeTranslationLang(targetOverride) || currentTranslationTarget(getScreenLang());
      const key = keyOf(source, lang);
      if (cache.has(key)) return cache.get(key);
      if (inflight.has(key)) return inflight.get(key);
      pendingTranslations += 1;
      const pending = ask(source, lang).then((result) => {
        if (result.ok) cache.set(key, result);
        return result;
      }).finally(() => { inflight.delete(key); pendingTranslations -= 1; });
      inflight.set(key, pending);
      return pending;
    }
  };
}

// #2614: 지금 진행 중인 번역 요청 수 — 무대 자동 넘김처럼 읽던 흐름을 멈춰야 하는 곳이 묻는다(실패로 끝나도 줄어든다).
let pendingTranslations = 0;
export function translationPending() { return pendingTranslations > 0; }

const controllers = new WeakMap();
function controllerFor(api, requireLogin) {
  let controller = controllers.get(api);
  if (!controller) {
    controller = createTranslationController({ api, requireLogin });
    controllers.set(api, controller);
  }
  return controller;
}

const liveControls = new Set();
let langHooked = false;
function hookLanguage() {
  if (langHooked) return;
  langHooked = true;
  // 화면 언어가 바뀌면 열린 번역을 원문으로 되돌리고 새 언어로 단추 노출을 다시 계산한다. 화면에서 사라진 부품은 버린다.
  onLangChange(() => {
    for (const control of [...liveControls]) {
      if (!control.connected()) liveControls.delete(control);
      else control.rebind();
    }
  });
}

/**
 * 번역 언어 목록 부품 — 글 옆 목록과 설정 화면이 함께 쓴다(같은 모양·키보드·바깥 누름 규칙).
 * trigger(여는 단추)와 container(목록을 넣을 자리)를 받고, 고른 값은 getCurrent()로 읽어 ✓를 찍는다.
 * 직접 쓰기 입력 줄 자체는 만들지 않는다 — customTrigger를 누르면 onCustom으로 맡기고, 입력 줄은 부르는 쪽이 둔다.
 * insideOf를 주면 그 안의 누름은 바깥 누름으로 치지 않는다(기본은 container).
 */
export function createTranslationLangPicker({ trigger, container, getCurrent, onChoose, onCustom, onOpen, insideOf, customMode = 'input' } = {}) {
  const doc = trigger?.ownerDocument || globalThis.document;
  const make = (tag, className) => { const node = doc.createElement(tag); node.className = className; return node; };
  const langCodeOf = (item) => item.attrs?.get('data-translation-lang-code') ?? item.getAttribute?.('data-translation-lang-code');
  const menu = make('div', 'lt-translate-menu');
  menu.setAttribute('role', 'menu');
  menu.hidden = true;
  const presetButtons = TRANSLATION_LANG_PRESETS.map((preset) => {
    const item = make('button', 'lt-translate-menu-item');
    item.type = 'button';
    item.setAttribute('data-translation-lang-code', preset.code);
    item.setAttribute('lang', preset.code);
    item.setAttribute('role', 'menuitemradio');
    item.tabIndex = -1;
    item.addEventListener('click', () => { close(true); onChoose?.(preset.code); });
    return item;
  });
  const customTrigger = make('button', 'lt-translate-menu-item lt-translate-custom-trigger');
  customTrigger.type = 'button';
  // assist 모드(글 번역 목록)는 직접 쓰기가 아니라 AI 부탁 단추라 라디오가 아니다.
  customTrigger.setAttribute('role', customMode === 'assist' ? 'menuitem' : 'menuitemradio');
  customTrigger.tabIndex = -1;
  customTrigger.addEventListener('click', () => { onCustom?.(); bringIntoView(); });
  menu.append(...presetButtons, customTrigger);
  container.append(menu);
  const items = [...presetButtons, customTrigger];
  function paint() {
    const current = String(getCurrent?.() ?? '');
    menu.setAttribute('aria-label', t('translation.pickLanguage'));
    customTrigger.textContent = t(customMode === 'assist' ? 'translation.askAi' : 'translation.customOther');
    if (customMode === 'assist') customTrigger.removeAttribute?.('aria-checked');
    else customTrigger.setAttribute('aria-checked', String(Boolean(current) && !TRANSLATION_LANG_PRESETS.some((preset) => preset.code === current)));
    for (const [index, item] of presetButtons.entries()) {
      item.setAttribute('aria-checked', String(langCodeOf(item) === current));
      item.textContent = t(TRANSLATION_LANG_PRESETS[index].key);
    }
  }
  function focusItem(index) {
    const next = (index + items.length) % items.length;
    for (const [itemIndex, item] of items.entries()) item.tabIndex = itemIndex === next ? 0 : -1;
    try { items[next].focus?.(); } catch { /* 가짜 DOM·제거된 화면에서도 목록은 연다 */ }
  }
  function bringIntoView() {
    try { menu.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); } catch { /* 가짜 DOM에서는 위치 이동이 없다 */ }
  }
  function close(restoreFocus = false) {
    if (menu.hidden) return;
    menu.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus) {
      try { trigger.focus?.(); } catch { /* 화면에서 사라진 단추에는 초점을 주지 않는다 */ }
    }
  }
  function open() {
    paint();
    onOpen?.();
    menu.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    const current = String(getCurrent?.() ?? '');
    const found = presetButtons.findIndex((item) => langCodeOf(item) === current);
    focusItem(found >= 0 ? found : items.length - 1);
    bringIntoView();
  }
  trigger.addEventListener('click', () => { if (menu.hidden) open(); else close(); });
  menu.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation?.();
      close(true);
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    if (event.target?.matches?.('input,textarea')) return;
    event.preventDefault();
    event.stopPropagation?.();
    const active = items.indexOf(doc.activeElement);
    const fallback = items.findIndex((item) => (item.attrs?.get('aria-checked') ?? item.getAttribute?.('aria-checked')) === 'true');
    const current = active >= 0 ? active : Math.max(0, fallback);
    focusItem(current + (event.key === 'ArrowDown' ? 1 : -1));
  });
  const onDocPointerDown = (event) => {
    if (menu.hidden) return;
    const scope = insideOf || container;
    const inside = typeof scope?.contains === 'function' ? scope.contains(event.target) : true;
    if (!inside && event.target !== trigger) close();
  };
  doc.addEventListener?.('pointerdown', onDocPointerDown, true);
  return {
    menu, presetButtons, customTrigger, items, paint, open, close,
    isOpen: () => !menu.hidden,
    destroy() { doc.removeEventListener?.('pointerdown', onDocPointerDown, true); }
  };
}

/** 화면 부품 하나 — textNode(원문이 보이는 요소) 옆에 단추 줄을 두고, 번역문은 같은 요소의 글자를 바꿔 보인다. */
export function createTextTranslation({ controller, textNode, delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) }) {
  const doc = textNode.ownerDocument || globalThis.document;
  const make = (tag, className) => { const node = doc.createElement(tag); node.className = className; return node; };
  const box = make('div', 'lt-translate');
  const badge = make('span', 'lt-translate-badge');
  const toggle = make('button', 'lt-translate-toggle');
  const picker = make('button', 'lt-translate-picker');
  const note = make('span', 'lt-translate-note');
  toggle.type = 'button';
  picker.type = 'button';
  picker.setAttribute('aria-haspopup', 'menu');
  picker.setAttribute('aria-expanded', 'false');
  note.setAttribute('role', 'status');
  // 글 번역 목록 맨 아래는 직접 쓰기가 아니라 '✦ AI에게 부탁하기…' — 고르면 목록을 닫고 도우미 판을 이 글을 담아 연다.
  function askAi() {
    langPicker.close();
    if (!source) return;
    const view = doc.defaultView || globalThis;
    view.dispatchEvent?.(new CustomEvent('lt41-assist-open', { detail: {
      from: picker,
      // #2794: 화면 문맥용 - 원문이 어디서 왔는지(순간 제목·트리 제목·댓글)와 그 공개 항목을 잇는다.
      initialContent: { type: 'translate', id: String(source.id || ''), title: t('translation.askTitle'), text: String(original || source.text || '').slice(0, 2000), kind: String(source.kind || ''), shareId: String(source.shareId || '') },
    } }));
  }
  const langPicker = createTranslationLangPicker({
    trigger: picker,
    container: box,
    customMode: 'assist',
    getCurrent: () => currentTranslationTarget(getLang()),
    onChoose: (code) => chooseLang(code),
    onCustom: () => askAi(),
  });
  box.hidden = true; badge.hidden = true; note.hidden = true;
  box.append(toggle, picker, note, langPicker.menu);
  textNode.before(badge);
  textNode.after(box);

  let source = null;
  let original = '';
  let token = 0;
  let phase = 'idle';
  let translated = null;
  let showing = false;
  let retry = false;
  let sameNotice = false;

  const targetNow = () => currentTranslationTarget(getLang());
  const paint = () => {
    badge.textContent = t('translation.badge');
    badge.title = t('translation.disclosure');
    badge.hidden = !showing;
    const label = translationLangLabel(targetNow()) || targetNow();
    toggle.textContent = phase === 'busy' ? t('translation.loading') : showing ? t('translation.original') : retry ? t('translation.retry') : `${t('translation.show')} · ${label}`;
    if (phase === 'busy') toggle.setAttribute('aria-busy', 'true'); else toggle.removeAttribute('aria-busy');
    toggle.disabled = phase === 'busy';
    toggle.hidden = sameNotice;
    picker.hidden = sameNotice;
    const targetCode = /^[a-z]{2,3}$/.test(targetNow()) ? targetNow() : '';
    if (targetCode) toggle.setAttribute('lang', targetCode); else toggle.removeAttribute?.('lang');
    picker.textContent = '▾';
    picker.setAttribute('aria-label', t('translation.pickLanguage'));
    langPicker.paint();
  };
  const restore = () => {
    if (!showing) return;
    textNode.textContent = original;
    textNode.removeAttribute('lang');
    showing = false;
  };
  const show = () => {
    textNode.textContent = translated.text;
    // #2530: 번역문 요소에 언어를 붙여 맞는 글꼴이 고르게 한다(코드일 때만).
    const code = /^[a-z]{2,3}$/.test(String(translated.targetLang ?? '')) ? translated.targetLang : '';
    if (code) { textNode.setAttribute?.('lang', code); textNode.lang = code; }
    else textNode.removeAttribute?.('lang');
    showing = true;
  };
  const say = (key) => { note.textContent = key ? t(key) : ''; note.hidden = !key; };

  function bind(next) {
    restore();
    langPicker.close();
    token += 1;
    const mine = token;
    source = next && next.id && next.shareId ? { ...next } : null;
    original = String(source?.text ?? '');
    phase = 'idle'; translated = null; retry = false; sameNotice = false;
    say('');
    box.hidden = true;
    paint();
    if (!source) return;
    controller.eligible(source).then((ok) => { if (mine === token) box.hidden = !ok; }).catch(() => {});
  }

  // 지금 대상 언어로 번역해 보인다(단추를 눌렀을 때와 언어를 고른 직후가 함께 쓴다).
  async function runTranslation(mine) {
    phase = 'busy'; say(''); paint();
    const result = await controller.translate(source, targetNow());
    if (mine !== token) return; // 그 사이 글이 바뀌었거나 화면 언어가 바뀌었다 — 옛 응답은 그리지 않는다
    phase = 'idle';
    if (result.ok) {
      translated = result;
      show();
    } else {
      retry = RETRY_REASONS.has(result.reason);
      say(FAILURE_NOTE[result.reason] || '');
      if (HIDE_REASONS.has(result.reason)) box.hidden = true;
      if (result.reason === 'same') {
        // #2532 작은 고침: 말없이 없애지 말고 '이미 내 언어예요'를 잠깐 보인 뒤 접는다.
        sameNotice = true;
        paint();
        delay(TRANSLATION_SAME_NOTE_MS).then(() => {
          if (mine !== token) return;
          sameNotice = false;
          box.hidden = true;
          say('');
          paint();
        }).catch(() => {});
        return;
      }
    }
    paint();
  }

  // 언어를 바꾸면 열린 번역은 원문으로 되돌리고 단추 노출을 새 대상으로 다시 본 뒤, 바로 그 언어로 번역한다(#2614).
  function chooseLang(value) {
    const next = writeTranslationLangPref(value);
    if (!next) { say('translation.unknownLanguage'); return; }
    langPicker.close(true);
    restore();
    token += 1;
    const mine = token;
    phase = 'idle'; translated = null; retry = false; sameNotice = false;
    say('');
    box.hidden = true;
    paint();
    if (!source) return;
    controller.eligible(source).then((ok) => {
      if (mine !== token) return;
      box.hidden = !ok;
      if (ok) void runTranslation(mine);
    }).catch(() => {});
  }
  toggle.addEventListener('click', async () => {
    if (!source || phase === 'busy') return;
    if (translated) {
      if (showing) restore(); else show();
      paint();
      return;
    }
    await runTranslation(token);
  });

  const control = {
    element: box,
    bind,
    rebind: () => bind(source),
    connected: () => box.isConnected,
    destroy() { restore(); langPicker.destroy(); liveControls.delete(control); badge.remove(); box.remove(); }
  };
  liveControls.add(control);
  hookLanguage();
  return control;
}

/** 화면 한 곳에서 부르는 한 줄: 글자 요소와 원문 정보를 주면 단추 줄을 붙인다(api 에 번역 메서드가 없으면 아무것도 하지 않는다). */
export function attachTextTranslation({ api, requireLogin = null, textNode, source, delay }) {
  if (!api || typeof api.translateText !== 'function' || typeof api.translationStatus !== 'function' || !textNode) return null;
  // 번역은 곁들이는 기능이다 — 요소를 붙일 수 없는 환경이거나 어떤 이유로든 실패해도 원래 화면(댓글·순간 보기)을 막지 않는다.
  if (!(textNode.ownerDocument || globalThis.document)?.createElement || typeof textNode.before !== 'function' || typeof textNode.after !== 'function') return null;
  try {
    const control = createTextTranslation({ controller: controllerFor(api, requireLogin), textNode, delay });
    control.bind(source);
    return control;
  } catch {
    return null;
  }
}
