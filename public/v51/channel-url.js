// 유튜브 채널 주소와 채널 안의 검색 주소를 가른다. 화면 없이도 쓸 수 있는 순수 함수다.
const HOST = String.raw`(?:https?:\/\/)?(?:www\.|m\.)?youtube\.com\/`;
const CHAN = String.raw`(?:@[^/?#\s]+|channel\/UC[\w-]{22}|c\/[^/?#\s]+|user\/[^/?#\s]+)`;
const CHAN_RE = new RegExp('^' + HOST + CHAN, 'i');
const SEARCH_RE = new RegExp('^' + HOST + CHAN + String.raw`\/search\/?(?:\?([^#]*))?(?:#.*)?$`, 'i');

export function isChan(s) {
  return CHAN_RE.test(String(s || '').trim());
}

function decode(s) {
  const raw = String(s || '').replace(/\+/g, ' ');
  try { return decodeURIComponent(raw); } catch {
    let out = '';
    for (let i = 0; i < raw.length; i += 1) {
      if (raw[i] === '%' && /^[0-9a-f]{2}$/i.test(raw.slice(i + 1, i + 3))) {
        try { out += decodeURIComponent(raw.slice(i, i + 3)); i += 2; continue; } catch { /* 깨진 %값은 그대로 둔다 */ }
      }
      out += raw[i];
    }
    return out;
  }
}

// 채널 안의 검색 주소이면 검색어를 풀어서 돌려준다. query가 비었거나 채널 주소만 있으면 null.
export function channelSearch(s) {
  const raw = String(s || '').trim();
  const m = SEARCH_RE.exec(raw);
  if (!m) return null;
  for (const part of (m[1] || '').split('&')) {
    const eq = part.indexOf('=');
    const key = eq < 0 ? part : part.slice(0, eq);
    if (key !== 'query') continue;
    const query = decode(eq < 0 ? '' : part.slice(eq + 1)).trim();
    return query ? { query, url: raw } : null;
  }
  return null;
}
