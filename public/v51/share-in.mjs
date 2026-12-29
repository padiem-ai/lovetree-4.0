// #789 ①: 유튜브 [공유]로 러브트리 5.1 이 받는 글에서 영상 주소를 찾고, 담을 수 있는 영상 주소인지 가린다.
// 작은 쪽(/v51/share/)이 이 판정으로 주소를 걸러 탭에만 잠깐 두고, 5.1 은 ?do=share 로 담기 창을 연다.
// 받은 글은 글자로만 다룬다(DOM 에 넣지 않는다). 다른 사이트로 넘어가는 데 쓰지 않는다.
export const SHARE_SLOT = 'lt51.share';
export const SHARE_MAX_URL_LENGTH = 2048;
export const SHARE_MAX_VALUE_LENGTH = 4096;
// 잠깐 두는 주소라 오래 남기지 않는다. 담기 창을 열거나 그만두면 바로 지운다.
export const SHARE_SLOT_TTL_MS = 10 * 60 * 1000;

const URL_PATTERN = /https?:\/\/[^\s<>"'`]+/g;
const SCRIPT_PATTERN = /[<>\u0000-\u001f]|javascript:|vbscript:|data:/i;

// share_target params 가 싣고 오는 쿼리 이름(매니페스트와 한 벌).
export const SHARE_PARAM = Object.freeze({ title: 'title', text: 'text', url: 'url' });

export function readShareParams(search) {
  const params = new URLSearchParams(String(search ?? ''));
  const read = (name) => String(params.get(name) ?? '').trim();
  return { title: read(SHARE_PARAM.title), text: read(SHARE_PARAM.text), url: read(SHARE_PARAM.url) };
}

// 제목과 글은 길이만 본다(제목에 "aespa <Drama>" 같은 꺾쇠나 줄바꿈이 흔하다).
export function shareValueProblem(...values) {
  for (const value of values) {
    if (typeof value !== 'string') continue;
    if (value.length > SHARE_MAX_VALUE_LENGTH) return 'long';
  }
  return '';
}

// 꺼낸 주소 하나의 검사: 길이와 스크립트·꺾쇠·제어 문자. 글자 검사는 꺼낸 주소에만 한다.
export function shareUrlProblem(url) {
  const text = String(url ?? '');
  if (text.length > SHARE_MAX_URL_LENGTH) return 'long';
  if (SCRIPT_PATTERN.test(text)) return 'script';
  return '';
}

// url → text → title 순으로 글 안의 모든 http(s) 주소를 꺼낸다(앞뒤 문구·문장부호 제거).
export function candidateShareUrls({ url = '', text = '', title = '' } = {}) {
  const out = [];
  for (const value of [url, text, title]) {
    if (typeof value !== 'string' || !value) continue;
    for (const raw of value.match(URL_PATTERN) ?? []) {
      const candidate = raw.replace(/[.,;:!?…]+$/, '');
      if (!candidate) continue;
      try { if (['http:', 'https:'].includes(new URL(candidate).protocol)) out.push(candidate); } catch { /* 다음 후보 */ }
    }
  }
  return out;
}

// 꺼낸 주소를 차례로 보며 담을 수 있는 영상이 처음 나올 때까지 찾는다.
export function findShareVideo(params = {}) {
  for (const candidate of candidateShareUrls(params)) {
    if (shareUrlProblem(candidate)) continue;
    const video = videoOf(candidate);
    if (video) return video;
  }
  return null;
}

const YT_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be', 'www.youtu.be', 'youtube-nocookie.com', 'www.youtube-nocookie.com']);
const TT_LONG = new Set(['tiktok.com', 'www.tiktok.com', 'm.tiktok.com']);
const TT_SHORT = new Set(['vm.tiktok.com', 'vt.tiktok.com']);
const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const TT_ID = /^\d{19}$/;
const TT_CODE = /^[A-Za-z0-9]{5,32}$/;
const YT_START = /^(?:\d{1,6}|\d{1,2}h|\d{1,3}m|\d{1,3}s|\d{1,2}h\d{1,3}m|\d{1,2}h\d{1,3}s|\d{1,3}m\d{1,3}s|\d{1,2}h\d{1,3}m\d{1,3}s)$/;

// 주소 하나를 담을 수 있는 영상이면 정해진 모양으로 돌려준다. 아니면 null.
// 유튜브(보통·쇼츠·짧은 주소·live·embed, 시작 초 t·start), 틱톡(긴 주소·짧은 주소)만 받는다.
// 돌려주는 주소는 받은 글을 그대로 쓰지 않고 정해진 호스트·번호로 다시 짠다.
export function videoOf(raw) {
  const text = String(raw ?? '').trim();
  if (!text || text.length > SHARE_MAX_URL_LENGTH) return null;
  let parsed;
  try { parsed = new URL(text); } catch { return null; }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) return null;
  const host = parsed.hostname.toLowerCase();
  const parts = parsed.pathname.split('/').filter(Boolean);
  if (YT_HOSTS.has(host)) {
    const short = host === 'youtu.be' || host === 'www.youtu.be';
    const id = short ? parts[0] : parts[0] === 'watch' ? String(parsed.searchParams.get('v') ?? '') : ['shorts', 'live', 'embed'].includes(parts[0]) ? parts[1] : '';
    if (!id || !YT_ID.test(id)) return null;
    const startRaw = String(parsed.searchParams.get('t') || parsed.searchParams.get('start') || '');
    const start = YT_START.test(startRaw) ? startRaw : '';
    const vertical = parts[0] === 'shorts';
    const base = short ? 'https://youtu.be/' + id : vertical ? 'https://www.youtube.com/shorts/' + id : 'https://www.youtube.com/watch?v=' + id;
    const url = base + (start ? (base.includes('?') ? '&t=' : '?t=') + start : '');
    return { kind: 'youtube', id, vertical, url };
  }
  if (TT_SHORT.has(host)) {
    const code = parts[0] || '';
    if (parts.length !== 1 || !TT_CODE.test(code)) return null;
    return { kind: 'tiktok', videoId: '', url: 'https://' + host + '/' + code };
  }
  if (TT_LONG.has(host)) {
    const videoId = parts[1] === 'video' && TT_ID.test(parts[2] || '') ? parts[2] : '';
    if (!videoId) return null;
    const who = /^@[\w.]{1,64}$/.test(parts[0] || '') ? parts[0] : '@x';
    return { kind: 'tiktok', videoId, url: 'https://www.tiktok.com/' + who + '/video/' + videoId };
  }
  return null;
}

// 받은 주소를 이 탭에만 잠깐 둔다. 값은 주소 하나 또는 빈 글(담을 수 있는 영상이 아니라는 표시).
// 저장소를 못 쓰는 환경에서는 아무것도 하지 않는다.
export function createShareSlot(storage = defaultStorage(), now = () => Date.now()) {
  const write = (url) => { try { storage?.setItem(SHARE_SLOT, JSON.stringify({ url: String(url ?? ''), at: now() })); } catch { /* 보관 못 해도 흐름은 간다 */ } };
  const peek = () => {
    try {
      const raw = storage?.getItem(SHARE_SLOT);
      if (raw === null || raw === undefined) return null;
      const got = JSON.parse(raw);
      if (!got || typeof got !== 'object' || typeof got.url !== 'string') { clear(); return null; }
      return got.url;
    } catch { return null; }
  };
  const clear = () => { try { storage?.removeItem(SHARE_SLOT); } catch { /* 같음 */ } };
  const read = () => {
    try {
      const raw = storage?.getItem(SHARE_SLOT);
      if (raw === null || raw === undefined) return null;
      const got = JSON.parse(raw);
      if (!got || typeof got !== 'object' || typeof got.url !== 'string') { clear(); return null; }
      if (!Number.isFinite(got.at) || now() - got.at > SHARE_SLOT_TTL_MS || now() < got.at) { clear(); return null; }
      return got.url;
    } catch { clear(); return null; }
  };
  return { write, read, peek, clear };
}

function defaultStorage() {
  try { return globalThis.sessionStorage || null; } catch { return null; }
}
