// #3022: 4.1에서 러브트리 5로 가는 링크는 지금 화면 언어를 주소(?lang=)로 이어 간다.
// ?lang= 로만 고른 말(저장값 없음)도 getLang()이 읽으므로 그대로 붙는다.
export const V5_LINK_LANGS = Object.freeze(['ko', 'en', 'ja', 'es', 'pt', 'th']);

export function v5Href(href, lang) {
  const raw = String(href || '/v5/');
  try {
    const url = new URL(raw, location.origin);
    if (url.origin !== location.origin || !(url.pathname === '/v5' || url.pathname.startsWith('/v5/'))) return raw;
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
      if (!(url.pathname === '/v5' || url.pathname.startsWith('/v5/'))) continue;
      a.setAttribute('href', v5Href(raw, lang));
    }
  } catch { /* 다른 창·시험 환경에서는 링크를 그대로 둔다 */ }
}
