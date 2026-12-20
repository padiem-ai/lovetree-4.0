// #790: 언어 런타임 코어. local-date.js·theme-registry.js 선례처럼 한 벌만 둔다.
// 규칙: 기본 ko, 수동 고르기만(브라우저 자동 선택은 영어 완성 뒤), 없는 키는 ko로 대체,
// 복수형은 Intl.PluralRules로 .one/.other(라틴은 그 밖의 범주도 그대로 쓴다).
(function (root) {
  if (root.LT41_I18N) return;
  var STORAGE_KEY = 'lt41.lang';
  var DEFAULT_LANG = 'ko';
  var SUPPORTED = Object.freeze(['ko', 'en', 'ja', 'es', 'pt', 'th']);
  var dictionaries = { ko: Object.freeze({}), en: Object.freeze({}), ja: Object.freeze({}), es: Object.freeze({}), pt: Object.freeze({}), th: Object.freeze({}) };
  var listeners = [];
  var pluralCache = {};
  var currentCache = null;

  function normalize(value) {
    var v = typeof value === 'string' ? value.trim().toLowerCase().split('-')[0] : '';
    return SUPPORTED.indexOf(v) >= 0 ? v : DEFAULT_LANG;
  }
  // #2535 A3: ?lang= 으로 고른 언어는 이 탭의 세션에만 남겨 모든 프레임(보드·책·지도)이 같은 언어로 뜨게 한다.
  // 저장된 언어(기기·계정 설정)는 바꾸지 않고, 주소에 ?lang= 이 있을 때만 그 화면에서 앞선다.
  var QUERY_KEY = 'lt41.lang.query';
  function readQueryLang() {
    try {
      var s = typeof sessionStorage !== 'undefined' ? sessionStorage : null;
      var v = s ? s.getItem(QUERY_KEY) : '';
      return v ? normalize(v) : '';
    } catch (e) { return ''; }
  }
  // #3031: 주소·세션·저장값이 없을 때만 브라우저 첫 언어를 본다 — ko* 면 ko, 그 밖은 en.
  // 실제 브라우저 문맥에서만 켠다 — Node 단위 시험의 가짜 window·document·navigator 로는 화면 말을 바꾸지 않는다.
  function browserLang() {
    if (typeof window === 'undefined' || typeof document === 'undefined' || window !== globalThis || document.defaultView !== window) return '';
    try {
      var nav = typeof navigator !== 'undefined' ? navigator : null;
      var list = nav && Array.isArray(nav.languages) && nav.languages.length ? nav.languages : (nav && nav.language ? [nav.language] : []);
      var first = list.length ? String(list[0] || '').trim().toLowerCase().split('-')[0] : '';
      return first === 'ko' ? 'ko' : 'en';
    } catch (e) { return ''; }
  }
  function readStored(storage) {
    try {
      if (!storage) {
        var q = readQueryLang();
        if (q) return q;
      }
      var s = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
      var saved = s ? s.getItem(STORAGE_KEY) : null;
      if (saved) return normalize(saved);
      if (!storage) {
        var auto = browserLang();
        if (auto) return auto;
      }
      return DEFAULT_LANG;
    } catch (e) { return DEFAULT_LANG; }
  }
  function writeStored(storage, value) {
    try {
      var s = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
      if (s) s.setItem(STORAGE_KEY, value);
      return true;
    } catch (e) { return false; }
  }
  function pluralRule(lang) {
    if (!pluralCache[lang]) {
      try { pluralCache[lang] = new Intl.PluralRules(lang); } catch (e) { pluralCache[lang] = null; }
    }
    return pluralCache[lang];
  }
  function resolve(lang, key, vars) {
    var dict = dictionaries[lang] || {};
    var base = key;
    if (vars && typeof vars.count === 'number') {
      var rules = pluralRule(lang);
      var cat = rules ? rules.select(vars.count) : 'other';
      var cand = key + '.' + cat;
      if (Object.prototype.hasOwnProperty.call(dict, cand)) return dict[cand];
      var other = key + '.other';
      if (cat !== 'other' && Object.prototype.hasOwnProperty.call(dict, other)) return dict[other];
    }
    if (Object.prototype.hasOwnProperty.call(dict, base)) return dict[base];
    // ko/en 모두에 없는 키는 키 문자열을 돌려 빈 화면을 막는다(시험이 잡는다).
    return undefined;
  }
  function fill(template, vars) {
    if (!vars) return template;
    return template.replace(/\{(\w+)\}/g, function (_, name) {
      return Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : '{' + name + '}';
    });
  }
  // #790(12-20 규칙): 새 문구는 ko 에만 먼저 들어온다. 고른 말 사전에 없어 ko 로 대신 낸 글은
  // LT41_I18N_FALLBACK_USED 에 남긴다 — 화면 시험이 '번역 대기 글'과 '코드에 박힌 한국어'를 가른다.
  function noteFallback(text) {
    try {
      var g = typeof globalThis !== 'undefined' ? globalThis : root;
      var used = g.LT41_I18N_FALLBACK_USED || (g.LT41_I18N_FALLBACK_USED = []);
      if (used.indexOf(text) < 0) used.push(text);
    } catch (e) {}
  }
  function t(key, vars) {
    var lang = api.getLang();
    var text = resolve(lang, key, vars);
    var fellBack = false;
    if (text === undefined && lang !== DEFAULT_LANG) { text = resolve(DEFAULT_LANG, key, vars); fellBack = text !== undefined; }
    if (text === undefined) return String(key);
    var out = fill(String(text), vars);
    if (fellBack) noteFallback(out);
    return out;
  }
  function register(lang, dict) {
    var id = normalize(lang);
    dictionaries[id] = Object.freeze(Object.assign({}, dict || {}));
    currentCache = null;
  }
  var api = {
    STORAGE_KEY: STORAGE_KEY,
    QUERY_KEY: QUERY_KEY,
    readQueryLang: readQueryLang,
    DEFAULT_LANG: DEFAULT_LANG,
    SUPPORTED: SUPPORTED,
    normalize: normalize,
    readStored: readStored,
    writeStored: writeStored,
    register: register,
    getLang: function () {
      if (currentCache) return currentCache;
      return readStored();
    },
    setLang: function (value, persist) {
      var next = normalize(value);
      var prev = api.getLang();
      currentCache = next;
      if (persist !== false) writeStored(null, next);
      if (prev !== next) {
        listeners.slice().forEach(function (fn) { try { fn(next, prev); } catch (e) {} });
      }
      return next;
    },
    onLangChange: function (fn) {
      if (typeof fn !== 'function') return function () {};
      listeners.push(fn);
      return function () {
        var i = listeners.indexOf(fn);
        if (i >= 0) listeners.splice(i, 1);
      };
    },
    t: t
  };
  root.LT41_I18N = api;
})(typeof window !== 'undefined' ? window : globalThis);
