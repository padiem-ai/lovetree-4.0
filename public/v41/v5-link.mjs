// #3022: 4.1에서 러브트리 5로 가는 링크는 지금 화면 언어를 주소(?lang=)로 이어 간다.
// #3063 M0: 5.1 미리 보기(/v51/) 링크도 같은 규칙으로 ?lang= 을 붙인다.
// ?lang= 로만 고른 말(저장값 없음)도 getLang()이 읽으므로 그대로 붙는다.
export const V5_LINK_LANGS = Object.freeze(['ko', 'en', 'ja', 'es', 'pt', 'th']);
const isV5Path = pathname => pathname === '/v5' || pathname.startsWith('/v5/') || pathname === '/v51' || pathname.startsWith('/v51/');

// #3115: 판 고르기(4.1 · 5 · 5.1). 보던 트리·순간이 있으면 5·5.1 의 같은 트리로 간다.
// 주소에는 이미 쓰는 번호(내 트리 번호 또는 공개 번호 · 순간 번호)와 언어만 싣는다 — 이름·메모·이메일은 싣지 않는다.
export function versionHref(version, {tree = '', moment = ''} = {}, lang = '') {
  const base = version === '51' ? '/v51/' : '/v5/';
  const query = new URLSearchParams();
  if (tree) { query.set('t', tree); if (moment) query.set('m', moment); }
  return v5Href(base + (tree ? 'tree?' + query : ''), lang);
}

export function v5Href(href, lang) {
  const raw = String(href || '/v5/');
  try {
    const url = new URL(raw, location.origin);
    if (url.origin !== location.origin || !isV5Path(url.pathname)) return raw;
    const code = String(lang || '').trim().toLowerCase().split('-')[0];
    if (V5_LINK_LANGS.includes(code)) url.searchParams.set('lang', code);
    else url.searchParams.delete('lang');
    return url.pathname + url.search + url.hash;
  } catch { return raw; }
}

export function paintV5Links(root, lang) {
  try {
    const doc = root || (typeof document !== 'undefined' ? document : null);
    if (!doc?.querySelectorAll) return;
    for (const a of doc.querySelectorAll('a[href]')) {
      const raw = a.getAttribute('href');
      if (!raw) continue;
      let url;
      try { url = new URL(raw, location.origin); } catch { continue; }
      if (url.origin !== location.origin) continue;
      if (!isV5Path(url.pathname)) continue;
      a.setAttribute('href', v5Href(raw, lang));
    }
  } catch { /* 다른 창·시험 환경에서는 링크를 그대로 둔다 */ }
}
