// #822 1단계: 브라우저 북마크 파일에서 유튜브 영상을 골라내는 순수 계산.
// 화면(shell/bookmark-import.mjs)은 이 파일의 판정만 쓰고, 이 파일은 DOM을 만지지 않는다(docs/TESTING.md).
// 북마크 파일은 글자로만 읽는다 — 문서로 만들어 실행하지 않고(DOMParser·innerHTML 없음), 어디에도 보내지 않는다.
// 꺼내는 것은 유튜브 영상 주소·북마크 제목·폴더 이름·추가 날짜뿐이고, 나머지 북마크는 읽은 자리에서 버린다.
// 영상 판정은 기존 한 벌(youtube-id.mjs), 같은 영상 판정도 기존 한 벌(quick-intake.mjs #876)을 그대로 쓴다.
import { youtubeIdFrom, YOUTUBE_HOSTS } from './youtube-id.mjs';
import { isSameVideoMoment } from './quick-intake.mjs';
import { localDateOnly } from './local-date.mjs';
import { MAX_MOMENTS, MAX_TREES, suggestMomentTitle } from './domain.mjs';

// 한 번에 담는 수의 상한. 넘는 만큼은 나눠서 담는다(담은 것은 '이미 있음'이 되어 다음 차례에 자동으로 빠진다).
export const BOOKMARK_IMPORT_MAX = 200;
// 파일 크기 상한: 크롬·엣지는 북마크마다 아이콘 그림을 글자로 함께 적어 파일이 몇 MB까지 커진다.
export const BOOKMARK_FILE_MAX_BYTES = 20 * 1024 * 1024;
// 읽는 북마크 수 상한(안전판) — 넘으면 앞에서부터 이만큼만 읽고 알린다.
export const BOOKMARK_SCAN_MAX = 50000;
const FOLDER_DEPTH_MAX = 64;
const TITLE_MAX = 300;
const URL_MAX = 2048;
export const NO_FOLDER_LABEL = '폴더 없음';
export const UNNAMED_FOLDER_LABEL = '이름 없는 폴더';
export const FOLDER_JOIN = ' › ';

// 읽지 못한 까닭(화면 문구는 shell 쪽이 정한다).
export const READ_NOT_BOOKMARK = 'not-bookmark';
export const READ_NO_VIDEO = 'no-video';

// 크롬·엣지·파이어폭스·사파리가 내보내는 북마크 파일은 모두 이 머리말로 시작한다.
const BOOKMARK_MARKER = /<!DOCTYPE\s+NETSCAPE-Bookmark-file-1/i;
export function isBookmarkFile(text) {
  return BOOKMARK_MARKER.test(String(text ?? '').slice(0, 4096));
}

const ENTITY = /&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|amp|lt|gt|quot|apos|nbsp);/gi;
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
function decodeEntities(value) {
  return String(value ?? '').replace(ENTITY, (whole, body) => {
    const name = body.toLowerCase();
    if (name in NAMED) return NAMED[name];
    const point = name.startsWith('#x') ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
    if (!Number.isFinite(point) || point <= 0 || point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff)) return '';
    try { return String.fromCodePoint(point); } catch { return ''; }
  });
}
function plainText(value) {
  const text = decodeEntities(String(value ?? '').replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
  return text.length > TITLE_MAX ? Array.from(text).slice(0, TITLE_MAX).join('') : text;
}

// 필요한 꼬리표(a·h3·dl)만 본다. 속성 값의 따옴표 안에 든 '>'는 꼬리표 끝으로 세지 않는다.
const TAG = /<(\/?)(a|h3|dl)\b((?:"[^"]*"|'[^']*'|[^>"'])*)>/gi;
const ATTR = /([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
function attributesOf(source) {
  const out = {};
  ATTR.lastIndex = 0;
  let found;
  while ((found = ATTR.exec(source))) {
    const name = found[1].toLowerCase();
    if (name in out) continue;
    out[name] = decodeEntities(found[2] ?? found[3] ?? found[4] ?? '');
  }
  return out;
}

/**
 * 북마크 파일 글자에서 북마크를 차례로 꺼낸다. 구조가 조금 어긋나도 멈추지 않고 읽을 수 있는 만큼 읽는다
 * (사파리는 맨 위 목록에 dl이 없고, 파이어폭스는 설명(dd)·구분선(hr)이 섞인다).
 * 돌려주는 값: { entries: [{ href, title, addDate, folderPath }], truncated }
 * folderPath는 바깥 폴더부터 안쪽 폴더까지의 이름 목록이다(폴더 밖이면 빈 목록).
 */
export function parseBookmarkHtml(text) {
  const source = String(text ?? '');
  const entries = [];
  const folders = [];   // 지금 들어와 있는 폴더 이름들
  const frames = [];    // dl마다: 이 목록이 폴더를 하나 열었는가
  let pendingFolder = null;
  let open = null;      // 닫는 꼬리표를 기다리는 a·h3 { tag, attrs, from }
  let truncated = false;
  const closeAnchor = (until) => {
    const attrs = attributesOf(open.attrs);
    entries.push({ href: attrs.href || '', title: plainText(source.slice(open.from, until)), addDate: attrs.add_date || '', folderPath: folders.slice() });
  };
  TAG.lastIndex = 0;
  let found;
  while ((found = TAG.exec(source))) {
    const closing = found[1] === '/';
    const tag = found[2].toLowerCase();
    if (open) {
      // 닫히지 않은 채 다음 꼬리표가 오면 거기까지를 그 이름으로 본다.
      if (open.tag === 'a') closeAnchor(found.index);
      else pendingFolder = plainText(source.slice(open.from, found.index));
      const closedSelf = closing && tag === open.tag;
      open = null;
      if (entries.length >= BOOKMARK_SCAN_MAX) { truncated = true; break; }
      if (closedSelf) continue;
    }
    if (closing) {
      if (tag === 'dl' && frames.length && frames.pop()) folders.pop();
      continue;
    }
    if (tag === 'dl') {
      const opensFolder = pendingFolder !== null && folders.length < FOLDER_DEPTH_MAX;
      if (opensFolder) folders.push(pendingFolder || UNNAMED_FOLDER_LABEL);
      pendingFolder = null;
      frames.push(opensFolder);
      continue;
    }
    // 목록(dl) 없이 끝난 폴더 이름은 버린다 — 다음 북마크가 그 폴더에 든 것으로 읽히지 않게.
    pendingFolder = null;
    open = { tag, attrs: found[3], from: TAG.lastIndex };
  }
  return { entries, truncated };
}

const OTHER = Object.freeze({ kind: 'other', url: '', videoId: '' });
/**
 * 북마크 주소 하나를 가른다: 유튜브 영상(video)·재생목록(playlist)·채널(channel)·그 밖(other).
 * 영상 판정은 기존 한 벌(youtubeIdFrom: watch·youtu.be·shorts·live·embed)을 그대로 쓴다.
 * 재생목록 안의 영상(watch?v=…&list=…)은 영상이다.
 */
export function classifyBookmarkUrl(href) {
  const raw = String(href ?? '').trim();
  if (!raw || raw.length > URL_MAX) return OTHER;
  let parsed;
  try { parsed = new URL(raw); } catch { return OTHER; }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) return OTHER;
  if (!YOUTUBE_HOSTS.has(parsed.hostname.toLowerCase())) return OTHER;
  const videoId = youtubeIdFrom(parsed.href, { allowThumbnail: false });
  if (videoId) return { kind: 'video', url: parsed.href, videoId };
  const path = parsed.pathname || '/';
  if ((path === '/playlist' || path === '/watch') && parsed.searchParams.get('list')) return { kind: 'playlist', url: parsed.href, videoId: '' };
  if (/^\/(?:channel\/|c\/|user\/|@)/.test(path)) return { kind: 'channel', url: parsed.href, videoId: '' };
  return OTHER;
}

/**
 * 북마크 제목 손질: 브라우저 탭 제목에서 온 꼬리 ' - YouTube'를 떼고, 그 꼬리가 있던 제목만 앞의 알림 수 '(3) '도 뗀다
 * (직접 붙인 이름 '(2024) 연말 무대' 같은 것은 건드리지 않는다). 주소뿐인 제목은 빈 값.
 */
const TAB_TAIL = /\s+[-–—|]\s+YouTube(?:\s+Music)?$/i;
export function cleanBookmarkTitle(raw) {
  let text = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (TAB_TAIL.test(text)) text = text.replace(TAB_TAIL, '').replace(/^\(\d{1,3}\+?\)\s+/, '').trim();
  if (!text || /^https?:\/\//i.test(text) || /^youtube(?:\s+music)?$/i.test(text)) return '';
  return text;
}

// 유튜브가 생기기 전 날짜·앞날은 잘못 적힌 값으로 보고 쓰지 않는다.
const EARLIEST_SECONDS = Date.UTC(2005, 0, 1) / 1000;
/**
 * 북마크 추가 날짜(ADD_DATE, 1970년부터의 초)를 순간 날짜(기기 지역 날짜 'YYYY-MM-DD')로 바꾼다.
 * 없거나 쓸 수 없는 값이면 오늘이다. dated는 북마크 날짜를 썼는지.
 */
export function bookmarkDate(addDate, now = new Date()) {
  const clock = now instanceof Date ? now : new Date(now);
  const today = localDateOnly(clock);
  const raw = String(addDate ?? '').trim();
  if (!/^\d{1,17}$/.test(raw)) return { date: today, dated: false };
  let seconds = Number(raw);
  if (seconds > 1e14) seconds /= 1e6;        // 백만분의 일 초로 적는 도구
  else if (seconds > 1e11) seconds /= 1e3;   // 천분의 일 초로 적는 도구
  if (seconds < EARLIEST_SECONDS || seconds > clock.getTime() / 1000 + 86400) return { date: today, dated: false };
  return { date: localDateOnly(new Date(seconds * 1000)), dated: true };
}

export function folderLabel(folderPath) {
  const names = (Array.isArray(folderPath) ? folderPath : []).filter(Boolean);
  return names.length ? names.join(FOLDER_JOIN) : NO_FOLDER_LABEL;
}

/**
 * 북마크 목록에서 유튜브 영상만 고른다. 재생목록·채널 주소는 담지 않고 개수만 센다.
 * 같은 영상·같은 장면(#876 규칙: 영상 id와 구간이 같음)이 여러 번 나오면 처음 것만 남긴다.
 * 돌려주는 값: { videos: [{ id, url, videoId, title, folderPath, folder, date, dated }], playlistCount, channelCount, duplicateCount, bookmarkCount }
 */
export function collectBookmarkVideos(entries, { now = new Date() } = {}) {
  const videos = [];
  const byVideo = new Map();
  let playlistCount = 0, channelCount = 0, duplicateCount = 0;
  const list = Array.isArray(entries) ? entries : [];
  for (const entry of list) {
    const found = classifyBookmarkUrl(entry?.href);
    if (found.kind === 'playlist') { playlistCount += 1; continue; }
    if (found.kind === 'channel') { channelCount += 1; continue; }
    if (found.kind !== 'video') continue;
    const same = byVideo.get(found.videoId) || [];
    if (same.some((video) => isSameVideoMoment({ url: video.url }, found.url))) { duplicateCount += 1; continue; }
    const folderPath = (Array.isArray(entry.folderPath) ? entry.folderPath : []).filter(Boolean);
    const video = {
      id: `b${videos.length}`,
      url: found.url,
      videoId: found.videoId,
      title: cleanBookmarkTitle(entry.title),
      folderPath,
      folder: folderLabel(folderPath),
      ...bookmarkDate(entry.addDate, now),
    };
    videos.push(video);
    same.push(video);
    byVideo.set(found.videoId, same);
  }
  return { videos, playlistCount, channelCount, duplicateCount, bookmarkCount: list.length };
}

/**
 * 붙여넣은 글에서 유튜브 영상 주소를 뽑는다(#2371). 줄바꿈·공백·쉼표로 나뉜 조각마다 기존 classifyBookmarkUrl로 가른다.
 * 같은 영상·같은 장면(#876)은 하나로 합치고, 재생목록·채널 주소는 개수만 센다.
 * 돌려주는 값은 readBookmarkVideos와 같은 모양이다(제목·폴더·날짜 없이 오늘로 담는다).
 */
export function readPastedVideos(text, options = {}) {
  const source = String(text ?? '');
  const entries = source.split(/[\s,]+/).filter(Boolean).map((href) => ({ href, title: '', addDate: '', folderPath: [] }));
  const collected = collectBookmarkVideos(entries, options);
  if (!collected.videos.length) return { ok: false, reason: READ_NO_VIDEO, ...collected, truncated: false };
  return { ok: true, reason: '', ...collected, truncated: false };
}

/**
 * 파일 글자 → 유튜브 영상 목록. 북마크 파일이 아니거나 영상이 없으면 ok:false와 까닭을 돌려준다.
 */
export function readBookmarkVideos(text, options = {}) {
  if (!isBookmarkFile(text)) return { ok: false, reason: READ_NOT_BOOKMARK, videos: [], playlistCount: 0, channelCount: 0, duplicateCount: 0, bookmarkCount: 0, truncated: false };
  const parsed = parseBookmarkHtml(text);
  const collected = collectBookmarkVideos(parsed.entries, options);
  if (!collected.videos.length) return { ok: false, reason: READ_NO_VIDEO, ...collected, truncated: parsed.truncated };
  return { ok: true, reason: '', ...collected, truncated: parsed.truncated };
}

/** 폴더별 묶음 — 파일에서 처음 나온 순서를 지킨다. [{ key, label, videos }] */
export function folderGroups(videos) {
  const groups = new Map();
  for (const video of Array.isArray(videos) ? videos : []) {
    const key = (video.folderPath || []).join('\u001f');
    if (!groups.has(key)) groups.set(key, { key, label: video.folder || folderLabel(video.folderPath), videos: [] });
    groups.get(key).videos.push(video);
  }
  return [...groups.values()];
}

/** 찾은 것 한 줄 요약(화면 안내). 개인 북마크 내용은 넣지 않고 개수만 말한다. */
export function foundSummaryText({ videos = [], playlistCount = 0, channelCount = 0, duplicateCount = 0 } = {}) {
  const parts = [`유튜브 영상 ${videos.length}개를 찾았어요.`];
  const skipped = [];
  if (playlistCount) skipped.push(`재생목록 ${playlistCount}개`);
  if (channelCount) skipped.push(`채널 ${channelCount}개`);
  if (skipped.length) parts.push(`${skipped.join('·')}는 이번에는 담지 않아요.`);
  if (duplicateCount) parts.push(`같은 영상 ${duplicateCount}개는 하나로 모았어요.`);
  return parts.join(' ');
}

// ---- 3단계: 미리보기 목록의 계산(이미 담은 영상·고르기·제목 줄) ----

/**
 * 이미 담은 영상 찾기: 내 트리 어디에든 같은 영상·같은 장면(#876 판정 한 벌)이 있으면 그 트리 이름을 돌려준다.
 * 돌려주는 값: Map(영상 이름표 → 트리 이름). 구간이 다른 같은 영상은 다른 장면이라 '이미 있음'이 아니다.
 */
export function existingVideoTrees(videos, trees, nameOf = (tree) => String(tree?.title || tree?.subject || '')) {
  const index = new Map();
  for (const tree of Array.isArray(trees) ? trees : []) {
    for (const moment of tree?.moments || []) {
      const key = youtubeIdFrom(moment?.url);
      if (!key) continue;
      if (!index.has(key)) index.set(key, []);
      index.get(key).push({ moment, tree });
    }
  }
  const found = new Map();
  for (const video of Array.isArray(videos) ? videos : []) {
    const hit = (index.get(video.videoId) || []).find(({ moment }) => isSameVideoMoment(moment, video.url));
    if (hit) found.set(video.id, nameOf(hit.tree));
  }
  return found;
}

/** 처음 고름: 이미 담은 영상은 빼고, 파일 순서대로 max개까지. */
export function defaultPicked(videos, existing, max = Infinity) {
  const picked = [];
  for (const video of Array.isArray(videos) ? videos : []) {
    if (existing.has(video.id)) continue;
    if (picked.length >= max) break;
    picked.push(video.id);
  }
  return picked;
}

/**
 * 묶음(전체·폴더) 고르기 칸의 모양. 새 영상(이미 있음이 아닌 것)을 기준으로 본다:
 * 모두 골랐으면 checked, 일부만이거나 이미 있음만 손으로 골랐으면 mixed, 새 영상이 없으면 empty.
 */
export function scopeState(videos, existing, picked) {
  let total = 0, on = 0, extra = 0;
  for (const video of Array.isArray(videos) ? videos : []) {
    const chosen = picked.has(video.id);
    if (existing.has(video.id)) { if (chosen) extra += 1; continue; }
    total += 1;
    if (chosen) on += 1;
  }
  return { total, on, checked: total > 0 && on === total, mixed: (on > 0 && on < total) || (on === 0 && extra > 0), empty: total === 0 };
}

/**
 * 묶음 고르기: 켜면 그 묶음의 새 영상을 max개가 찰 때까지 차례로 고르고(못 고른 수는 clipped),
 * 끄면 그 묶음에서 고른 것을 모두 푼다(손으로 고른 이미 있음까지).
 */
export function pickScope(videos, existing, picked, on, max = Infinity) {
  const next = new Set(picked);
  let clipped = 0;
  for (const video of Array.isArray(videos) ? videos : []) {
    if (!on) { next.delete(video.id); continue; }
    if (existing.has(video.id) || next.has(video.id)) continue;
    if (next.size >= max) { clipped += 1; continue; }
    next.add(video.id);
  }
  return { picked: next, clipped };
}

/** 하나 고르기: 상한이 찼으면 더 고르지 않는다(refused). 풀기는 언제나 된다. */
export function pickOne(picked, id, on, max = Infinity) {
  const next = new Set(picked);
  if (!on) { next.delete(id); return { picked: next, refused: false }; }
  if (next.has(id)) return { picked: next, refused: false };
  if (next.size >= max) return { picked: next, refused: true };
  next.add(id);
  return { picked: next, refused: false };
}

/**
 * 영상 제목을 차례로 받는 줄. 조회는 기존 경로(video-title.mjs → 서버 oEmbed 프록시)를 그대로 받아 쓴다(fetchTitle).
 * 한꺼번에 몰아 부르지 않는다 — 한 번에 하나씩, 사이를 gapMs만큼 띄우고, 이 줄이 부르는 횟수는 limit까지다.
 * 받은 제목은 기억해 같은 영상을 다시 부르지 않는다(받지 못한 것도 '' 로 기억한다).
 */
export function createTitleQueue({ fetchTitle, limit = 200, gapMs = 0, onTitle = () => {}, wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) } = {}) {
  const known = new Map();
  const waiting = [];
  const queued = new Set();
  let asked = 0, running = false, stopped = false;
  async function run() {
    if (running) return;
    running = true;
    while (!stopped && waiting.length && asked < limit) {
      const id = waiting.shift();
      queued.delete(id);
      if (known.has(id)) continue;
      asked += 1;
      let title = '';
      try { title = String((await fetchTitle(id)) || '').trim(); } catch { title = ''; }
      known.set(id, title);
      onTitle(id, title);
      if (gapMs > 0 && waiting.length && !stopped && asked < limit) await wait(gapMs);
    }
    running = false;
  }
  return {
    /** 받을 영상 id들을 줄 뒤에 세운다(이미 알거나 줄에 있으면 건너뜀). */
    add(ids) {
      for (const id of Array.isArray(ids) ? ids : []) {
        if (!id || known.has(id) || queued.has(id)) continue;
        queued.add(id);
        waiting.push(id);
      }
      stopped = false;
      return run();
    },
    /** 줄을 비우고 멈춘다(창을 닫을 때). 지금 받고 있는 하나는 끝까지 받는다. */
    stop() { stopped = true; waiting.length = 0; queued.clear(); },
    /** 저장 쪽이 직접 받은 제목도 여기 적어 둔다 — 같은 영상을 두 번 묻지 않게. */
    remember(id, title) { if (id) known.set(id, String(title || '').trim()); },
    title: (id) => known.get(id) || '',
    has: (id) => known.has(id),
    asked: () => asked,
    /** 상한까지 다 불렀는가 — 더는 제목이 오지 않는다. */
    exhausted: () => asked >= limit,
    waiting: () => waiting.length,
    idle: () => !running,
  };
}

/** 고른 수 안내. 상한이 찼으면 그 사실을 함께 말한다. */
export function pickedCountText(count, max = Infinity) {
  if (count <= 0) return '고른 영상이 없어요';
  return count >= max ? `${count}개 고름 · 한 번에 ${max}개까지` : `${count}개 고름`;
}

// ---- 5단계: 한 번에 담는 수의 상한 ----

/** 새 영상이 상한보다 많을 때 미리보기에 늘 보이는 안내(상한 이하면 ''). */
export function limitNoteText(freshCount, max = BOOKMARK_IMPORT_MAX) {
  if (freshCount <= max) return '';
  return `새 영상이 ${freshCount}개예요. 한 번에 ${max}개까지 담을 수 있어서 먼저 ${max}개를 골라 두었어요. 담고 나면 남은 영상을 이어서 고를 수 있어요.`;
}

/** 상한이 차서 더 고르지 못했을 때의 안내. */
export function limitRefusedText(max = BOOKMARK_IMPORT_MAX) {
  return `한 번에 ${max}개까지 담을 수 있어요. 지금 고른 것을 먼저 담고, 남은 영상은 이어서 담아 주세요.`;
}

// ---- 4단계: 담을 트리 고르기와 한 번에 저장 ----
// 저장은 기존 길 그대로다: 순간 하나마다 member.apply('add' | 'new')를 부른다(새 저장 경로·서버 변경 없음).

export const NEW_TREE_VALUE = '__new__';
// 순간을 하나 더할 때마다 열린 화면을 다시 그리지 않는다 — 모델만 고치는 기존 표시(#1001 한마디 저장과 같은 길)를 쓰고,
// 다 담은 뒤 화면 쪽이 한 번만 다시 그린다. 그래야 200개를 담아도 뒤 화면이 200번 다시 그려지지 않고, 보던 자리도 그대로다.
const MODEL_ONLY = Object.freeze({ moment: true, story: true });
export const TREE_NAME_MAX = 60;
export const SAVE_FAILED_TEXT = '담지 못했어요.';

/** 담는 순서: 북마크한 날이 이른 것부터, 같은 날은 파일 순서. 날짜가 없어 오늘로 담는 것은 자연히 뒤에 온다. */
export function importOrder(videos) {
  return (Array.isArray(videos) ? videos : [])
    .map((video, index) => ({ video, index }))
    .sort((a, b) => String(a.video.date).localeCompare(String(b.video.date)) || a.index - b.index)
    .map((entry) => entry.video);
}

/**
 * 담기 전에 막아야 할 까닭(없으면 ''). 한도 문구는 기존 도메인 한도(MAX_MOMENTS·MAX_TREES)를 그대로 쓴다.
 * target: 트리 id 또는 NEW_TREE_VALUE, newName: 새 트리 이름.
 */
export function saveBlockText({ count = 0, target = '', trees = [], newName = '', max = BOOKMARK_IMPORT_MAX } = {}) {
  if (count <= 0) return '담을 영상을 골라 주세요.';
  if (count > max) return limitRefusedText(max);
  if (target === NEW_TREE_VALUE) {
    const name = String(newName ?? '').trim();
    if (!name) return '새 트리 이름을 적어 주세요.';
    if (name.length > TREE_NAME_MAX) return `트리 이름은 ${TREE_NAME_MAX}자까지 적을 수 있어요.`;
    if (trees.length >= MAX_TREES) return `트리는 ${MAX_TREES}개까지 만들 수 있어요.`;
    return '';
  }
  const tree = trees.find((item) => item?.id === target);
  if (!tree) return '담을 트리를 골라 주세요.';
  const room = MAX_MOMENTS - (tree.moments?.length || 0);
  if (room <= 0) return `이 트리는 가득 찼어요(한 트리에 ${MAX_MOMENTS}개까지). 다른 트리를 골라 주세요.`;
  if (count > room) return `이 트리에는 ${room}개만 더 담을 수 있어요(한 트리에 ${MAX_MOMENTS}개까지). 고른 영상을 줄이거나 다른 트리를 골라 주세요.`;
  return '';
}

/**
 * 순간 하나의 저장 입력. 쉬운 추가와 같은 모양(주소 + 받아 둔 영상 제목)에 북마크한 날을 더한다.
 * 영상 제목을 받지 못했으면 북마크 제목을 순간 제목으로 쓴다(80자 자르기는 도메인 규칙 suggestMomentTitle 그대로).
 * 둘 다 없으면 주소만 넘겨 기존 자동 제목 규칙에 맡긴다.
 */
export function momentInputFor(video, videoTitle = '') {
  const input = { url: video.url, date: video.date, importedFrom: 'bookmark' };
  const fetched = String(videoTitle || '').trim();
  if (fetched) return { ...input, mediaMetadata: { title: fetched } };
  const own = video.title ? suggestMomentTitle({ mediaMetadata: { title: video.title } }) : '';
  return own ? { ...input, title: own } : input;
}

/**
 * 고른 영상을 한 트리에 차례로 담는다.
 * - target: { treeId, afterMomentId }(이미 있는 트리 — afterMomentId는 기존 규칙의 '가장 최근 순간') 또는 { newName }(새 트리).
 * - 날짜순으로 담고, 방금 담은 순간 다음에 이어 붙인다(쉬운 추가를 하나씩 한 것과 같은 한 줄).
 * - 새 트리는 첫 영상으로 만들고(apply('new')), 나머지는 그 트리에 잇는다. 하나가 실패해도 멈추지 않고 실패 목록에 적는다.
 * - titleFor(video)는 영상 제목(없으면 '')을 돌려준다. onProgress({ done, total, video })는 하나 담기 전후에 불린다.
 * - momentInput(video, videoTitle)로 저장 입력을 만든다(기본값은 북마크 입력; 재생목록은 playlist-import.mjs가 맡는다).
 */
export async function saveBookmarkVideos({ videos, target = {}, apply, titleFor = async () => '', momentInput = momentInputFor, onProgress = () => {}, pause = () => Promise.resolve() } = {}) {
  const ordered = importOrder(videos);
  let treeId = target.treeId || '';
  let parentId = treeId ? (target.afterMomentId || '') : '';
  const saved = [];
  const failed = [];
  for (let index = 0; index < ordered.length; index += 1) {
    const video = ordered[index];
    onProgress({ done: index, total: ordered.length, video });
    await pause();
    let videoTitle = '';
    try { videoTitle = String((await titleFor(video)) || ''); } catch { videoTitle = ''; }
    const input = momentInput(video, videoTitle);
    try {
      const result = treeId
        ? apply('add', input, { treeId, momentId: parentId }, MODEL_ONLY)
        : apply('new', { subject: String(target.newName ?? '').trim(), ...input });
      treeId = result.treeId;
      parentId = result.momentId;
      saved.push({ video, momentId: result.momentId });
    } catch (error) {
      failed.push({ video, reason: typeof error?.message === 'string' && error.message ? error.message : SAVE_FAILED_TEXT });
    }
  }
  onProgress({ done: ordered.length, total: ordered.length, video: null });
  return { treeId, lastMomentId: parentId, saved, failed };
}

// #2520 1단계: 규칙으로 묶는다. 묶음 자료 모양은 하나로 고정한다(2단계 AI 결과도 같은 모양으로 들어온다):
// { trees: [{ name, branches: [{ name, keys: [] }] }] } — keys는 영상 이름표(id)다.
// 트리의 key는 미리보기에서 고칠 때 쓰는 묶음 신원이며 저장할 때는 쓰지 않는다.
export const BOOKMARK_PER_TREE_DEFAULT = 50;
export const BOOKMARK_CHANNEL_PENDING_LABEL = '채널 확인 중';
export const BOOKMARK_GROUP_DEFAULT_NAME = '가져온 북마크';
export const BOOKMARK_GROUP_MODES = ['single', 'count', 'folder'];

function groupBranch(name, keys) {
  return { name, keys };
}

/** 담을 방식 셋으로 묶는다. 한 트리(지금 방식) · 트리당 개수씩 나누기(기본 50) · 폴더별 트리+채널별 가지. */
export function buildBookmarkGroups(videos, { mode = 'single', perTree = BOOKMARK_PER_TREE_DEFAULT, baseName = '', channelOf = null, channelPendingLabel = BOOKMARK_CHANNEL_PENDING_LABEL } = {}) {
  const ordered = importOrder(Array.isArray(videos) ? videos : []);
  const base = String(baseName || '').trim() || BOOKMARK_GROUP_DEFAULT_NAME;
  if (mode === 'count') {
    let size = Math.floor(Number(perTree));
    if (!Number.isFinite(size) || size < 1) size = BOOKMARK_PER_TREE_DEFAULT;
    const trees = [];
    for (let i = 0; i < ordered.length; i += size) {
      const index = trees.length;
      const name = ordered.length > size ? `${base} ${index + 1}` : base;
      trees.push({ key: `count:${index}`, name, branches: [groupBranch(name, ordered.slice(i, i + size).map((video) => video.id))] });
    }
    return { trees };
  }
  if (mode === 'folder') {
    const channelName = (video) => {
      let channel = '';
      try { channel = String((typeof channelOf === 'function' ? channelOf(video) : '') || video?.channel || '').trim(); } catch { channel = ''; }
      return channel || channelPendingLabel;
    };
    return {
      trees: folderGroups(ordered).map((group) => {
        const branches = [];
        const byChannel = new Map();
        for (const video of group.videos) {
          const name = channelName(video);
          if (!byChannel.has(name)) {
            const branch = groupBranch(name, []);
            byChannel.set(name, branch);
            branches.push(branch);
          }
          byChannel.get(name).keys.push(video.id);
        }
        return { key: `folder:${group.key}`, name: group.label, branches };
      }),
    };
  }
  return { trees: ordered.length ? [{ key: 'single', name: base, branches: [groupBranch(base, ordered.map((video) => video.id))] }] : [] };
}

/** 미리보기에서 고친 것(이름 바꾸기·두 묶음 합치기)을 묶음 모양에 반영한다. 합친 묶음은 첫 묶음 이름·신원을 살리고 가지는 이름별로 합친다. */
export function applyGroupEdits(groups, { renames = {}, merges = [] } = {}) {
  const source = Array.isArray(groups?.trees) ? groups.trees : [];
  const cloned = source.map((tree, index) => ({
    key: tree?.key || `tree:${index}`,
    name: String(tree?.name || ''),
    branches: (Array.isArray(tree?.branches) ? tree.branches : []).map((branch) => ({ name: String(branch?.name || ''), keys: [...(Array.isArray(branch?.keys) ? branch.keys : [])] })),
  }));
  const rootOf = new Map(cloned.map((tree) => [tree.key, tree.key]));
  const find = (key) => {
    let root = key;
    while (rootOf.get(root) !== root) root = rootOf.get(root);
    return root;
  };
  for (const pair of Array.isArray(merges) ? merges : []) {
    const [a, b] = Array.isArray(pair) ? pair : [];
    if (!rootOf.has(a) || !rootOf.has(b)) continue;
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) rootOf.set(rb, ra);
  }
  const order = [];
  const byRoot = new Map();
  for (const tree of cloned) {
    const root = find(tree.key);
    if (!byRoot.has(root)) {
      byRoot.set(root, []);
      order.push(root);
    }
    byRoot.get(root).push(tree);
  }
  const trees = order.map((root) => {
    const members = byRoot.get(root);
    const branches = [];
    const byName = new Map();
    for (const member of members) {
      for (const branch of member.branches) {
        if (!byName.has(branch.name)) {
          const merged = { name: branch.name, keys: [] };
          byName.set(branch.name, merged);
          branches.push(merged);
        }
        const target = byName.get(branch.name);
        for (const key of branch.keys) if (!target.keys.includes(key)) target.keys.push(key);
      }
    }
    const renamed = String(renames?.[root] ?? '').trim();
    return { key: root, name: renamed || members[0].name, branches };
  });
  return { trees };
}

/** 묶음 모양대로 기존 저장 길(apply)로만 담는다. 트리마다 새로 만들고, 가지는 트리의 첫 순간에서 갈라지며, 가지는 앞 순간에 잇는다. 실패해도 나머지는 계속 담고 실패 목록에 남긴다. */
export async function saveBookmarkGroups({ groups, videos, apply, titleFor = null, momentInput = momentInputFor, onProgress = null, pause = () => Promise.resolve() } = {}) {
  const byId = new Map((Array.isArray(videos) ? videos : []).map((video) => [video.id, video]));
  const treesIn = Array.isArray(groups?.trees) ? groups.trees : [];
  const total = treesIn.reduce((sum, tree) => sum + (Array.isArray(tree?.branches) ? tree.branches : []).reduce((branchSum, branch) => branchSum + (Array.isArray(branch?.keys) ? branch.keys.filter((key) => byId.has(key)).length : 0), 0), 0);
  let done = 0;
  const saved = [];
  const failed = [];
  const trees = [];
  for (const treeIn of treesIn) {
    const name = String(treeIn?.name || '').trim();
    const target = treeIn?.target || null;
    let treeId = target?.treeId || '';
    let rootMomentId = target?.rootMomentId || '';
    const branchLast = { ...(target?.branchLast || {}) };
    const treeSaved = [];
    const treeFailed = [];
    const branches = Array.isArray(treeIn?.branches) ? treeIn.branches : [];
    for (let branchIndex = 0; branchIndex < branches.length; branchIndex += 1) {
      const branch = branches[branchIndex];
      const branchName = String(branch?.name || '');
      let prev = branchIndex === 0 ? (target?.afterMomentId || '') : (branchLast[branchName] || rootMomentId || target?.afterMomentId || '');
      for (const key of Array.isArray(branch?.keys) ? branch.keys : []) {
        const video = byId.get(key);
        if (!video) continue;
        let videoTitle = '';
        try { videoTitle = String((await titleFor?.(video)) || ''); } catch { videoTitle = ''; }
        const input = momentInput(video, videoTitle);
        try {
          let result;
          if (!treeId) {
            result = await apply('new', { subject: name, ...input });
            treeId = result?.treeId || '';
            if (!rootMomentId) rootMomentId = result?.momentId || '';
          } else {
            result = await apply('add', input, { treeId, momentId: prev }, MODEL_ONLY);
          }
          const entry = { video, momentId: result?.momentId || '', treeId, treeName: name, branchName };
          treeSaved.push(entry);
          saved.push(entry);
          prev = entry.momentId;
          if (entry.momentId) branchLast[branchName] = entry.momentId;
        } catch (error) {
          const entry = { video, reason: typeof error?.message === 'string' && error.message ? error.message : SAVE_FAILED_TEXT, treeName: name, branchName };
          treeFailed.push(entry);
          failed.push(entry);
        }
        done += 1;
        onProgress?.({ done, total, video });
        await pause();
      }
    }
    trees.push({ name, treeId, rootMomentId, branchLast, saved: treeSaved, failed: treeFailed });
  }
  return { trees, saved, failed, treeId: trees.find((tree) => tree.saved.length)?.treeId || '' };
}

export const SYNC_DONE = 'synced';
export const SYNC_PENDING = 'pending';
export const SYNC_FAILED = 'failed';
/**
 * 담은 것이 서버에 저장됐는지 기다려 본다(기존 저장 상태 값만 읽는다 — 저장을 따로 보내지 않는다).
 * 저장됨(synced)·아직 보내는 중(pending, 기다림 상한 초과)·저장 실패(failed: offline·rejected·conflict·login).
 */
export async function waitForSync(snapshot, { timeoutMs = 15000, pollMs = 250, wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) } = {}) {
  for (let waited = 0; ; waited += pollMs) {
    let snap = null;
    try { snap = snapshot(); } catch { snap = null; }
    const phase = String(snap?.phase ?? '');
    if (['offline', 'rejected', 'conflict', 'login'].includes(phase)) return SYNC_FAILED;
    if (snap && !snap.dirty && phase === 'synced') return SYNC_DONE;
    if (waited >= timeoutMs) return SYNC_PENDING;
    await wait(pollMs);
  }
}

/** 진행 표시 글자 'N / 전체'. */
export function progressText(done, total) {
  return `${Math.min(done, total)} / ${total}`;
}

/** 마친 뒤 한 줄: 몇 개를 어느 트리에 담았는지(하나도 못 담았으면 그 사실만). */
export function savedSummaryText({ saved = 0, treeName = '' } = {}) {
  if (saved <= 0) return '담지 못했어요.';
  return treeName ? `✓ ${saved}개를 ‘${treeName}’에 담았어요` : `✓ ${saved}개를 담았어요`;
}
