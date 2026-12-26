// #3213 내 채널이 유튜브를 읽는 한 곳. 공개 목록만 읽고, 유튜브 주소 밖으로는 가지 않는다.
// 나중에 새 영상을 먼저 받는 방식을 붙일 때도 이 모듈의 feed·gone 만 쓰면 된다.

export const CHAN_ID = /^UC[\w-]{22}$/;
export const VIDEO_ID = /^[\w-]{11}$/;
const HOSTS = new Set(['youtube.com', 'youtu.be']);

function httpError(status) {
  const error = new Error('youtube');
  error.status = Number(status) || 0;
  return error;
}

function tidy(value, max) {
  return String(value || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function decodeXml(value) {
  return String(value || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

export function findTarget(text) {
  let raw = String(text || '').trim().slice(0, 300);
  if (CHAN_ID.test(raw)) return { kind: 'id', value: raw };
  if (raw.startsWith('@') && !/\s/.test(raw)) raw = 'https://www.youtube.com/' + raw;
  if (!/^https?:\/\//i.test(raw)) raw = 'https://' + raw;
  let url;
  try { url = new URL(raw); } catch { return null; }
  let host = url.hostname.toLowerCase();
  for (const head of ['www.', 'm.', 'music.']) if (host.startsWith(head)) host = host.slice(head.length);
  if (!HOSTS.has(host)) return null;
  const path = decodeURIComponent(url.pathname);
  if (host === 'youtu.be') {
    const id = path.slice(1, 12);
    return VIDEO_ID.test(id) ? { kind: 'video', value: id } : null;
  }
  const channel = /^\/channel\/(UC[\w-]{22})(?:\/.*)?$/.exec(path);
  if (channel) return { kind: 'id', value: channel[1] };
  const video = /^\/(?:shorts|embed|live|v)\/([\w-]{11})(?:\/.*)?$/.exec(path);
  if (video) return { kind: 'video', value: video[1] };
  if (path === '/watch') {
    const id = url.searchParams.get('v') || '';
    return VIDEO_ID.test(id) ? { kind: 'video', value: id } : null;
  }
  const page = /^\/(@[^/\s]{1,60}|c\/[^/\s]{1,80}|user\/[^/\s]{1,80})(?:\/.*)?$/.exec(path);
  if (page) return { kind: 'page', value: 'https://www.youtube.com/' + encodeURI(page[1]).replace(/%40/g, '@') };
  return null;
}

export function parseFeed(xml) {
  const raw = String(xml || '');
  if (raw.includes('<!DOCTYPE') || raw.includes('<!ENTITY') || !raw.includes('<feed')) throw httpError(0);
  const head = raw.split(/<entry[\s>]/i)[0];
  const title = tidy(decodeXml((head.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || ''), 80);
  const rows = [];
  for (const entry of raw.split(/<entry[\s>]/i).slice(1)) {
    const id = (entry.match(/<(?:yt:)?videoId>([\w-]{11})<\/(?:yt:)?videoId>/) || [])[1] || '';
    if (!VIDEO_ID.test(id)) continue;
    const published = (entry.match(/<published>([^<]+)<\/published>/i) || [])[1] || '';
    const up = Date.parse(published);
    if (!Number.isFinite(up)) continue;
    const link = (entry.match(/<link[^>]*rel=["']alternate["'][^>]*>/i) || [])[0] || '';
    const href = (link.match(/href=["']([^"']+)["']/i) || [])[1] || '';
    const name = tidy(decodeXml((entry.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || ''), 200);
    rows.push({ id, title: name, up: Math.floor(up / 1000), tall: href.includes('/shorts/') });
  }
  return { title, rows };
}

function assertYouTube(raw) {
  const url = new URL(raw);
  if (url.protocol !== 'https:' || url.username || url.password || url.hostname !== 'www.youtube.com') throw httpError(0);
  return url;
}

async function readLimited(res, max) {
  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const chunks = [];
    let used = 0;
    while (used < max) {
      const step = await reader.read();
      if (step.done) break;
      const chunk = Buffer.from(step.value);
      const room = max - used;
      const part = chunk.length > room ? chunk.subarray(0, room) : chunk;
      chunks.push(part);
      used += part.length;
      if (chunk.length > room) { try { await reader.cancel(); } catch { /* 상한 */ } break; }
    }
    return Buffer.concat(chunks);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  return buf.length > max ? buf.subarray(0, max) : buf;
}

export function createYouTubeReader({ fetch: fetchImpl = globalThis.fetch } = {}) {
  if (typeof fetchImpl !== 'function') throw new Error('fetch is required');
  async function get(url, maxBytes, timeoutMs = 8000) {
    let current = url;
    for (let hop = 0; hop < 4; hop += 1) {
      assertYouTube(current);
      const signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(timeoutMs) : undefined;
      const res = await fetchImpl(current, {
        method: 'GET', redirect: 'manual', signal,
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; feed-reader)', 'accept-language': 'ko' }
      });
      const status = Number(res?.status) || 0;
      if (status >= 300 && status < 400) {
        const loc = res.headers?.get?.('location');
        if (!loc) throw httpError(status);
        current = new URL(loc, current).href;
        continue;
      }
      if (status !== 200) throw httpError(status);
      return readLimited(res, maxBytes);
    }
    throw httpError(0);
  }
  function text(buf) { return Buffer.from(buf).toString('utf8'); }
  async function idFromPage(pageUrl) {
    const page = text(await get(pageUrl, 3_000_000));
    for (const pattern of [
      /feeds\/videos\.xml\?channel_id=(UC[\w-]{22})/,
      /<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/,
      /"externalId":"(UC[\w-]{22})"/,
      /"channelId":"(UC[\w-]{22})"/
    ]) {
      const found = pattern.exec(page);
      if (found) return found[1];
    }
    return null;
  }
  return {
    get,
    async idOf(input) {
      const found = findTarget(input);
      if (!found) return null;
      if (found.kind === 'id') return found.value;
      let page = found.value;
      if (found.kind === 'video') {
        let back = null;
        try {
          const body = JSON.parse(text(await get('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + found.value), 60_000)));
          back = findTarget(body?.author_url || '');
        } catch { back = null; }
        if (back?.kind === 'id') return back.value;
        page = back?.kind === 'page' ? back.value : 'https://www.youtube.com/watch?v=' + found.value;
      }
      return idFromPage(page);
    },
    async feed(channelId) {
      if (!CHAN_ID.test(channelId)) throw httpError(0);
      const raw = text(await get('https://www.youtube.com/feeds/videos.xml?channel_id=' + channelId, 600_000));
      return parseFeed(raw);
    },
    async gone(channelId) {
      if (!CHAN_ID.test(channelId)) return false;
      try { await get('https://www.youtube.com/channel/' + channelId, 1000); return false; }
      catch (error) { return error?.status === 404 || error?.status === 410; }
    }
  };
}
