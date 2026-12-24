// #3094 묶음 ㅂ: 북마크 가져오기의 계산과 저장(화면은 bring.js).
// 파일 읽기 · 유튜브 판정 · 겹침 · 묶기 · 순간 만들기는 4.1 엔진(bookmark-import.mjs)을 그대로 부르고,
// 여기에는 5.1 화면이 더 바라는 것만 둔다: 폴더 이름 앞의 날짜, 남은 말 메모, 책장 폴더 건너뛰기, 이어 담을 트리 찾기, 나눠 보내기.
// 파일 내용은 이 기기 안에서만 다룬다. 서버로 가는 것은 고른 유튜브 순간뿐이다.
import { buildBookmarkGroups, classifyBookmarkUrl, collectBookmarkVideos, isBookmarkFile, parseBookmarkHtml, saveBookmarkGroups, NO_FOLDER_LABEL, UNNAMED_FOLDER_LABEL } from '../v41/bookmark-import.mjs';
export { BOOKMARK_FILE_MAX_BYTES } from '../v41/bookmark-import.mjs';

const DAY = 864e5, SEP = '\u001f';
export const NAME_MAX = 40;
export const STEP = 500;            // 한 번에 보내는 순간 수
const NOTE_TREES = 200;             // 전용 값 올리기 한 번의 트리 수(서버 한도)
const AT_MIN = 1500000000000;       // 전용 값 '담은 날'이 받는 가장 이른 때(서버 한도)
const noon = (date) => { const [y, m, d] = date.split('-').map(Number); return +new Date(y, m - 1, d, 12); };
const dateOf = (ms) => { const d = new Date(ms); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const cut = (text, most) => Array.from(String(text || '')).slice(0, most).join('').trim();

/** 틱톡 주소 → { key, videoId, url }. 짧은 주소는 videoId 가 비고, 담기 직전에 서버가 풀어 준다. 영상 번호는 19자리라 글자로만 다룬다. */
export function tiktokOf(href) {
  try {
    const u = new URL(href);
    if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null;
    if (/^v[mt]\.tiktok\.com$/i.test(u.hostname) && u.pathname.length > 1) { const url = 'https://' + u.hostname + u.pathname; return { key: 'tt:' + url, videoId: '', url }; }
    const id = /^(?:www\.|m\.)?tiktok\.com$/i.test(u.hostname) ? /^\/(@[\w.]{1,64})\/video\/(\d{19})(?:\/|$)/.exec(u.pathname) : null;
    return id ? { key: 'tt:' + id[2], videoId: id[2], url: 'https://www.tiktok.com/' + id[1] + '/video/' + id[2] } : null;
  } catch { return null; }
}
/** 내 순간이 어느 영상인지. 틱톡은 화면 번호가 순간마다 달라 영상 번호로 견준다. */
export const videoKey = (m) => (m.kind === 'tiktok' ? 'tt:' + (m.videoId || m.url) : m.id);
const savedKey = (m) => classifyBookmarkUrl(m.url).videoId || (m.platform === 'tiktok' && m.videoId ? 'tt:' + m.videoId : tiktokOf(m.url)?.key) || '';
const cleanTikTitle = (t) => { const s = String(t || '').replace(/\s*[|·-]\s*TikTok\s*$/i, '').trim(); return /^(tiktok|https?:\/\/.*)$/i.test(s) ? '' : s; };

/** 파일 글자 → { ok, reason, rows, skipped, tiktok, same }. 담을 수 없는 주소는 개수만 남기고 버린다. */
export function readBookmarks(text, { now = new Date() } = {}) {
  if (!isBookmarkFile(text)) return { ok: false, reason: 'not', rows: [], tiktok: 0, skipped: 0, same: 0 };
  // 틱톡 주소는 4.1 엔진이 모른다. 같은 모양의 빈 번호를 빌려 폴더 · 날짜 · 차례를 함께 읽은 뒤 제 주소로 돌려놓는다.
  const tiks = new Map(), spot = new Map();
  const entries = parseBookmarkHtml(text).entries.map((e) => {
    const t = tiktokOf(e.href);
    if (!t) return e;
    if (!spot.has(t.key)) { const fake = 'tt_' + String(spot.size).padStart(8, '0'); spot.set(t.key, fake); tiks.set(fake, t); }
    return { ...e, href: 'https://www.youtube.com/watch?v=' + spot.get(t.key) };
  });
  const got = collectBookmarkVideos(entries, { now });
  const seen = new Set(), rows = [];
  for (const video of got.videos) {
    if (seen.has(video.videoId)) continue;
    seen.add(video.videoId);
    const tik = tiks.get(video.videoId);
    if (tik) {
      const title = cleanTikTitle(video.title);
      rows.push({ id: tik.key, tik: { ...tik }, video: { ...video, url: tik.url, videoId: '', title }, title, path: video.folderPath, short: true, at: video.dated ? noon(video.date) : 0 });
      continue;
    }
    rows.push({ id: video.videoId, video, title: video.title, path: video.folderPath, short: /\/shorts\//.test(video.url), at: video.dated ? noon(video.date) : 0 });
  }
  const tiktok = rows.filter((r) => r.tik).length;
  return { ok: rows.length > 0, reason: rows.length ? '' : 'none', rows, tiktok, skipped: got.playlistCount + got.channelCount, same: got.duplicateCount + got.videos.length - rows.length };
}

/**
 * 붙여넣은 글 → 영상 목록. 한 줄에 하나이거나 글 사이에 섞인 유튜브 주소를 찾는다.
 * 같은 영상은 한 번만 넣고, 영상 주소가 없는 빈 줄이 아닌 줄을 missed 로 센다.
 */
export function readPasted(text, { now = new Date() } = {}) {
  const when = now instanceof Date ? +now : +new Date(now);
  const seen = new Set(), rows = [];
  const urlRe = /(?:https?:\/\/)?(?:[a-z0-9-]+\.)*(?:youtube\.com|youtu\.be|youtube-nocookie\.com|tiktok\.com)\/[^\s<>"')\]]*|[a-z][a-z0-9+.-]*:\/\/[^\s<>"')\]]*/gi;
  let missed = 0, same = 0;
  for (const line of String(text ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    const s = line.trim();
    if (!s) continue;
    let got = false;
    for (const m of s.matchAll(urlRe)) {
      let raw = m[0].replace(/[.,;:!?]+$/, '');
      if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = 'https://' + raw;
      const tik = tiktokOf(raw), found = tik ? { kind: 'video', url: tik.url, videoId: tik.key } : classifyBookmarkUrl(raw);
      if (found.kind !== 'video') continue;
      got = true;
      if (seen.has(found.videoId)) { same += 1; continue; }
      seen.add(found.videoId);
      const video = { id: 'p' + rows.length, url: found.url, videoId: tik ? '' : found.videoId, title: '', folderPath: [], folder: NO_FOLDER_LABEL, date: dateOf(when), dated: false };
      rows.push({ id: found.videoId, video, title: '', path: [], short: !!tik || /\/shorts\//.test(found.url), at: when, ...(tik ? { tik: { ...tik } } : {}) });
    }
    if (!got) missed += 1;
  }
  return { ok: rows.length > 0, reason: rows.length ? '' : 'none', rows, tiktok: rows.filter((r) => r.tik).length, skipped: 0, missed, same };
}

const real = (y, m, d) => { const t = new Date(y, m - 1, d, 12); return t.getMonth() === m - 1 && t.getDate() === d ? +t : 0; };
/**
 * 폴더 이름 앞의 날짜를 뗀다: 261222… · 2026-12-22 … · 1406…(2014년 6월).
 * 네 자리는 날짜를 아는 폴더 안(near)이면 월일로 읽는다(1010 = 그해 10월 10일).
 */
export function splitFolderName(name, near = 0, now = Date.now()) {
  const s = String(name || '').trim(), ok = (t) => t && t < now + DAY;
  const q = near ? /^(\d\d)(\d\d)(?=\D|$)\s*(.*)$/.exec(s) : null;
  if (q) {
    const y = new Date(near).getFullYear();
    let t = real(y, +q[1], +q[2]);
    if (t && t < near - 40 * DAY) t = real(y + 1, +q[1], +q[2]);
    if (ok(t)) return { at: t, text: q[3].trim() || s };
  }
  const m = /^(?:(20\d\d)[-./]?(\d\d)[-./]?(\d\d)|(\d\d)(\d\d)(\d\d)?)(?=\D|$)[\s_.-]*(.*)$/.exec(s);
  if (!m) return { at: 0, text: s };
  const t = real(+(m[1] || '20' + m[4]), +(m[2] || m[5]), +(m[3] || m[6] || 1));
  return ok(t) ? { at: t, text: m[7].trim() || s } : { at: 0, text: s };
}

// 분야별: 제목의 글자로만 나눈다(위에서부터 먼저 맞는 것 하나). AI 가 아니다.
export const FIELD_IDS = ['stage', 'fun', 'drama', 'scene', 'music', 'learn', 'life', 'game'];
const FIELD_RULES = [
  ['stage', /직캠|fan ?cam|focus ?cam|무대|\bstage\b|음악중심|뮤직뱅크|인기가요|엠카|m ?countdown|댄스|안무|dance|choreo|performance|콘서트|concert|\blive\b|라이브/i],
  ['fun', /예능|웃긴|웃음|웃참|레전드|개그|몰카|런닝맨|아는 ?형님|주간아이돌|무한도전|놀면 ?뭐|침착맨|funny|vlog|브이로그|자컨|달려라|먹방|mukbang/i],
  ['drama', /드라마|영화|예고편|애니|명장면|하이라이트|trailer|teaser|movie|netflix|넷플릭스|티빙|disney|scene|episode|\bep\.? ?\d|\d+ ?(화|회)(?!원)/i],
  ['scene', /인터뷰|interview|출근길|퇴근길|공항|포토콜|photocall|시상식|팬 ?미팅|팬 ?사인|fan ?sign|비하인드|behind|현장|직찍/i],
  ['music', /\bm\/?v\b|뮤직 ?비디오|music video|official (video|audio)|lyrics|가사|\bost\b|cover|커버|playlist|플레이 ?리스트|노래|음악|앨범|album|song/i],
  ['learn', /강의|공부|배우|하는 ?법|방법|강연|설명|뉴스|경제|주식|역사|과학|코딩|\bai\b|gpt|클로드|tutorial|how to|\bted\b|lecture|explained|영어|일본어/i],
  ['life', /레시피|요리|recipe|cook|운동|홈트|스트레칭|여행|travel|인테리어|청소|메이크업|makeup|화장|패션|집밥/i],
  ['game', /게임|gameplay|\blck\b|마인크래프트|minecraft|닌텐도|공략/i],
];
const STOP_WORDS = new Set('영상 모음 직캠 무대 레전드 하이라이트 비하인드 클립 순간 공식 오늘 진짜 이유 사람 그냥 너무 하는 있는 없는 되는 나오는 보는 자막 한글 한글자막 the and for you with official video feat full shorts short youtube live stage fancam focus cam ver version teaser trailer music audio lyrics eng sub kor kpop this that from his her they are not what when how was all moments funny edit fmv part episode compilation'.split(' '));
function wordsOf(title) {
  const raw = String(title || '').toLowerCase().match(/[가-힣]{2,}|[a-z][a-z0-9]{2,}/g) || [];
  const out = new Set();
  for (const w of raw) {
    const t = w.length > 2 ? w.replace(/(으로|에서|에게|까지|이랑|은|는|을|를|의|와|과)$/, '') : w;
    if (t.length > 1 && !STOP_WORDS.has(t)) out.add(t);
  }
  return out;
}
/**
 * 나눠 보기: folder(폴더별) · field(분야별) · word(낱말별) · year(해마다).
 * 분야와 낱말은 제목의 글자로만 나눈다. 어디에도 안 들어간 줄은 rest 묶음 하나로 모은다.
 * 모든 줄은 꼭 한 묶음에만 들어가므로 묶음별 줄 수를 다 더하면 처음 수와 같다.
 */
export function splitGroups(rows, { by = 'folder', rest = '', labels = {}, year = (y) => String(y), noName = UNNAMED_FOLDER_LABEL, noFolder = NO_FOLDER_LABEL, now = Date.now() } = {}) {
  if (by === 'folder') return groupRows(rows, { noName, noFolder, now });
  if (!['field', 'word', 'year'].includes(by)) return groupRows(rows, { noName, noFolder, now });
  const list = Array.isArray(rows) ? rows : [];
  const map = new Map(), add = (key, text, r, field) => {
    if (!map.has(key)) map.set(key, { key, text, rows: [], ...(field ? { field } : {}) });
    map.get(key).rows.push(r);
  };
  const restKey = by + ':rest';
  if (by === 'field') {
    for (const r of list) {
      const t = String(r.title || '');
      const hit = FIELD_RULES.find(([, re]) => re.test(t));
      if (hit) add('field:' + hit[0], labels[hit[0]] || hit[0], r, hit[0]);
      else add(restKey, rest, r);
    }
  } else if (by === 'word') {
    const cache = new Map(), counts = new Map();
    for (const r of list) {
      const ws = wordsOf(r.title);
      cache.set(r, ws);
      for (const w of ws) counts.set(w, (counts.get(w) || 0) + 1);
    }
    const min = Math.max(3, list.length * 0.004);
    const top = [...counts].filter(([, n]) => n >= min).sort((a, b) => b[1] - a[1]).slice(0, 30).map(([w]) => w);
    for (const r of list) {
      const w = top.find((x) => cache.get(r).has(x));
      if (w) add('word:' + w, w, r);
      else add(restKey, rest, r);
    }
  } else {
    for (const r of list) {
      if (r.at) { const d = new Date(r.at).getFullYear(); add('year:' + d, year(d), r); }
      else add(restKey, rest, r);
    }
  }
  const groups = [...map.values()];
  groups.sort((a, b) => (a.key === restKey) - (b.key === restKey) || (by === 'year' && a.key !== restKey && b.key !== restKey ? Number(b.key.slice(5)) - Number(a.key.slice(5)) : b.rows.length - a.rows.length));
  return groups.map((g) => dressGroup({ ...g, deep: 0, at: 0 }, now));
}

// 브라우저가 만든 맨 바깥 폴더(북마크바 등)는 사용자가 지은 묶음이 아니다.
const ROOT = /^(북마크 ?바|북마크 도구 모음|북마크 메뉴|즐겨찾기( ?(모음|바))?|기타 ?(북마크|즐겨찾기)|모바일 북마크|bookmarks? (bar|toolbar|menu)|favou?rites( bar)?|other (bookmarks|favou?rites)|mobile bookmarks)$/i;

/** 한 묶음: 날짜순으로 놓고, 안쪽 폴더마다 장으로 나눈다. */
export function dressGroup(g, now = Date.now()) {
  const rows = [...g.rows].sort((a, b) => a.at - b.at), parts = new Map();
  for (const r of rows) {
    const k = r.path.slice(g.deep).join(SEP);
    if (!parts.has(k)) parts.set(k, { key: k, ...(k ? splitFolderName(r.path.at(-1), g.at || r.at, now) : { at: g.at, text: g.text }), rows: [] });
    parts.get(k).rows.push(r);
  }
  const days = rows.map((r) => r.at).filter(Boolean);
  const from = days.reduce((a, b) => Math.min(a, b), now);
  return { ...g, rows, parts: [...parts.values()].sort((a, b) => (a.rows[0].at || a.at) - (b.rows[0].at || b.at)), from };
}

/** 폴더 하나 = 묶음 하나. 폴더를 여럿 담고만 있는 책장 폴더와 브라우저의 맨 바깥 폴더는 건너뛴다. */
export function groupRows(rows, { noName = UNNAMED_FOLDER_LABEL, noFolder = NO_FOLDER_LABEL, now = Date.now() } = {}) {
  const own = new Map(), all = new Map(), kids = new Map(), by = new Map(), up = (m, k) => m.set(k, (m.get(k) || 0) + 1);
  for (const r of rows) {
    up(own, r.path.join(SEP));
    for (let i = 1; i <= r.path.length; i += 1) {
      const k = r.path.slice(0, i).join(SEP);
      up(all, k);
      if (i < r.path.length) { if (!kids.has(k)) kids.set(k, new Set()); kids.get(k).add(r.path[i]); }
    }
  }
  const shelf = (k) => (kids.get(k)?.size || 0) > 2 && all.get(k) > (own.get(k) || 0) * 8;
  for (const r of rows) {
    let n = Math.min(1, r.path.length);
    while (n && n < r.path.length && ((n === 1 && ROOT.test(r.path[0])) || (!splitFolderName(r.path[n - 1], 0, now).at && shelf(r.path.slice(0, n).join(SEP))))) n += 1;
    const p = r.path.slice(0, n), key = p.join(SEP), last = p.at(-1);
    if (!by.has(key)) by.set(key, { key, deep: n, ...splitFolderName(!last ? noFolder : last === UNNAMED_FOLDER_LABEL ? noName : last, 0, now), rows: [] });
    by.get(key).rows.push(r);
  }
  return [...by.values()].map((g) => dressGroup(g, now)).sort((a, b) => !!b.at - !!a.at || (a.at ? b.at - a.at : b.rows.length - a.rows.length));
}

// 이 파일은 화면을 멈추지 않게 읽기만 하는 작업자(Worker)로도 뜬다. 파일은 이 기기 안에서만 오간다.
export const readAndGroup = (text, names) => { const got = readBookmarks(text); return { ...got, groups: got.ok ? groupRows(got.rows, names) : [] }; };
if (typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope) {
  globalThis.onmessage = async ({ data }) => { try { globalThis.postMessage(readAndGroup(await data.file.text(), data.names)); } catch { globalThis.postMessage(null); } };
}
/** 파일 → 묶음. 작업자를 띄울 수 없으면 이 자리에서 읽는다. */
export function readFileAway(file, names) {
  return new Promise((resolve, reject) => {
    const here = () => file.text().then((text) => readAndGroup(text, names)).then(resolve, reject);
    let worker;
    try { worker = new Worker(import.meta.url, { type: 'module' }); } catch { here(); return; }
    worker.onmessage = ({ data }) => { worker.terminate(); if (data) resolve(data); else here(); };
    worker.onerror = () => { worker.terminate(); here(); };
    worker.postMessage({ file, names });
  });
}

/** 내 트리의 영상 번호 → 그 영상이 든 트리들(놀이 트리는 빼고). */
export function indexTrees(trees) {
  const map = new Map();
  for (const t of trees || []) {
    if (t.kind === 'play') continue;
    for (const id of new Set(t.moments.map(videoKey))) { if (!map.has(id)) map.set(id, []); map.get(id).push(t); }
  }
  return map;
}
const plain = (name) => String(name || '').trim().toLowerCase();
const stem = (name) => plain(name).replace(/\s+\d+$/, '');

/**
 * 이 묶음을 이어 담을 내 트리. 영상이 둘 이상 겹치면서 그 트리의 3할이나 이 묶음의 절반을 넘거나,
 * 이름이 같고 하나라도 겹치면 같은 묶음으로 본다. 나눠 담은 트리(이름 1 · 2 · 3)면 가장 나중 것에 잇는다.
 */
export function kinTree(group, index) {
  const hits = new Map();
  group.rows.forEach((r, i) => { for (const t of index.get(r.id) || []) { const h = hits.get(t) || { t, n: 0, last: 0 }; h.n += 1; h.last = i; hits.set(t, h); } });
  const ok = [...hits.values()].filter(({ t, n }) => (n > 1 && (n >= t.moments.length * 0.3 || n >= group.rows.length * 0.5)) || stem(t.name) === stem(group.text));
  if (!ok.length) return null;
  const best = ok.reduce((a, b) => (b.n > a.n ? b : a));
  const row = /\s\d+$/.test(best.t.name) ? ok.filter((h) => stem(h.t.name) === stem(best.t.name)) : [best];
  return row.reduce((a, b) => (b.last > a.last ? b : a)).t;
}

/** 이미 있는 이름이면 뒤에 수를 붙인다(웃음 → 웃음 2). 고른 이름은 taken 에 더한다. */
export function freeName(name, taken) {
  const base = cut(name, NAME_MAX) || '-';
  let out = base;
  for (let n = 2; taken.has(plain(out)); n += 1) out = cut(base, NAME_MAX - String(n).length - 1) + ' ' + n;
  taken.add(plain(out));
  return out;
}

/**
 * 고른 것 → 트리마다 할 일 [{ name, more, items:[{row, memo}] }].
 * picks: [{ group, ids, more }] — more 는 이어 담을 트리(없으면 새 트리). way: one · folder · cut.
 */
export function planJobs({ picks, way = 'folder', per = 50, name = '', names = new Map(), words = true, trees = [] }) {
  const used = new Set(), jobs = [], fresh = [], taken = new Set(trees.map((t) => plain(t.name)));
  for (const { group, ids, more } of [...picks].sort((a, b) => !!b.more - !!a.more)) {
    const had = new Set((more?.moments || []).map(videoKey)), items = [];
    for (const part of group.parts) {
      let first = words && !group.asked && !part.rows.some((r) => had.has(r.id));
      for (const row of part.rows) {
        if (!ids.has(row.id) || used.has(row.id) || had.has(row.id)) continue;
        used.add(row.id);
        items.push({ row, memo: first ? part.text : '', at: row.at || part.at || group.at || 0, said: part.text });
        first = false;
      }
    }
    if (!items.length) continue;
    const same = more && jobs.find((j) => j.more === more);
    if (same) same.items.push(...items);
    else if (more) jobs.push({ name: more.name, more, items });
    else fresh.push({ group, items });
  }
  if (way === 'folder') return [...jobs, ...fresh.map((f) => ({ name: freeName(names.get(f.group.key) || f.group.text, taken), more: null, items: f.items }))];
  // 한 트리로 · 몇 개씩: 4.1 엔진의 묶기(북마크한 날 차례)를 그대로 쓴다.
  const items = fresh.flatMap((f) => f.items), byKey = new Map(items.map((x) => [x.row.video.id, x]));
  const made = buildBookmarkGroups(items.map(videoOf), { mode: way === 'cut' ? 'count' : 'single', perTree: per, baseName: cut(name || fresh[0]?.group.text, NAME_MAX - 5) });
  return [...jobs, ...made.trees.map((t) => ({ name: freeName(t.name, taken), more: null, items: t.branches.flatMap((b) => b.keys).map((k) => byKey.get(k)) }))];
}
// 북마크에 날짜가 없으면 폴더 이름의 날짜로 담는다.
const videoOf = ({ row, at }) => (row.at || !at ? row.video : { ...row.video, date: dateOf(at), dated: true });

/**
 * 고른 틱톡의 정보(번호 · 제목 · 올린 사람 · 그림)를 하나씩 차례로 묻는다. 한꺼번에 묻지 않는다.
 * 횟수 제한(429)이면 서버가 말한 만큼 기다렸다 같은 것을 다시 묻는다. 긴 주소는 못 받아도 번호로 담고, 짧은 주소는 번호를 모르면 뺀다.
 * 돌려주는 값은 뺀 수다.
 */
export async function askTiktok(jobs, { ask, onStep = () => {}, onWait = () => {}, stopped = () => false, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const rows = jobs.flatMap((j) => j.items).map((x) => x.row).filter((r) => r.tik && !r.tik.asked);
  let done = 0;
  for (const r of rows) {
    if (stopped()) return 0;
    for (let tries = 0; tries < 6; tries += 1) {
      const got = await ask(r.tik.url).catch(() => null);
      if (got?.meta) { Object.assign(r.tik, { videoId: got.meta.videoId, url: got.meta.url || r.tik.url, media: got.meta.media }); break; }
      if (got?.status !== 429) break;
      const sec = Math.min(120, Math.max(1, got.wait || 5));
      onWait(sec); await sleep(sec * 1000); onWait(0);
      if (stopped()) return 0;
    }
    r.tik.asked = true;
    onStep(done += 1, rows.length);
  }
  let lost = 0;
  for (const j of jobs) {
    // 짧은 주소를 풀고 보니 같은 영상이면 하나만 담는다.
    const seen = new Set((j.more?.moments || []).map(videoKey));
    j.items = j.items.filter((x) => {
      if (!x.row.tik) return true;
      const key = 'tt:' + x.row.tik.videoId, ok = !!x.row.tik.videoId && !seen.has(key);
      if (ok) seen.add(key); else lost += 1;
      return ok;
    });
  }
  return lost;
}
const tikInput = (input, row) => {
  if (!row?.tik) return input;
  const { videoId, url, media = {} } = row.tik, meta = Object.fromEntries(['title', 'channel', 'thumbnail'].filter((k) => media[k]).map((k) => [k, media[k]]));
  return { ...input, url, platform: 'tiktok', videoId, title: input.title || media.title || undefined, mediaMetadata: { vertical: true, ...meta } };
};

/** 4.1 엔진의 담기를 그대로 돌려 순간을 만든다(아직 보내지 않는다). 순간 검사는 4.1 도메인 규칙이다. */
export async function buildTrees(jobs, { domain, peopleOf = () => [], pause } = {}) {
  const parts = new Map(), stubs = new Map(), byVideo = new Map(), byUrl = new Map(jobs.flatMap((j) => j.items).filter((x) => x.row.tik).map((x) => [x.row.video.url, x.row]));
  const apply = (kind, raw, where) => {
    const input = tikInput(raw, byUrl.get(raw.url));
    let tree, id;
    if (kind === 'new') { tree = domain.createTree(input); id = tree.id; parts.set(id, { treeId: id, more: false, base: { ...tree, moments: [] }, moments: [] }); }
    else {
      id = where.treeId;
      if (!parts.has(id)) parts.set(id, { treeId: id, more: true, base: null, moments: [] });
      tree = domain.addMoment(stubs.get(id) || { id, moments: [{ id: where.momentId }] }, input, where.momentId);
    }
    const moment = tree.moments.at(-1);
    stubs.set(id, { ...tree, moments: [moment] });   // 마지막 순간만 들고 있어 수가 많아도 느려지지 않는다
    parts.get(id).moments.push(moment);
    return { treeId: id, momentId: moment.id };
  };
  const videos = jobs.flatMap((j) => j.items.map((x) => { byVideo.set(x.row.video.id, x); return videoOf(x); }));
  const out = await saveBookmarkGroups({
    videos, apply, pause,
    groups: { trees: jobs.map((j) => ({ name: j.name, target: j.more ? { treeId: j.more.key, afterMomentId: j.more.moments.at(-1).momentKey } : null, branches: [{ name: '', keys: j.items.map((x) => x.row.video.id) }] })) }
  });
  const notes = new Map();
  for (const { video, momentId } of out.saved) {
    const x = byVideo.get(video.id), note = {}, people = peopleOf(x.row.title + ' ' + x.said).slice(0, 6);
    if (x.at > AT_MIN) note.at = x.at;
    if (x.memo) note.memo = cut(x.memo, 2000);
    if (people.length) note.people = people;
    if (x.row.short) note.vertical = true;
    notes.set(momentId, note);
  }
  return { parts: [...parts.values()], notes, lost: out.failed.length };
}

/** 보낼 차례: 순간 STEP 개씩. 큰 트리는 나뉘고, 작은 트리들은 한 번에 함께 간다. */
export function cutSteps(parts, size = STEP) {
  const steps = [];
  let step = null;
  for (const part of parts) {
    for (let i = 0; i < part.moments.length;) {
      if (!step || step.count >= size) { step = { parts: [], count: 0, sent: false, noted: false }; steps.push(step); }
      const moments = part.moments.slice(i, i + size - step.count);
      step.parts.push({ ...part, moments, opens: !part.more && i === 0 });
      step.count += moments.length;
      i += moments.length;
    }
  }
  return steps;
}

// 펼친 순서의 맨 끝 순간(화면에서 마지막으로 보이는 것).
function tail(moments) {
  const kids = new Map();
  for (const m of moments) kids.set(m.parentId ?? null, m.id);
  let id = kids.get(null) || moments.at(-1)?.id || null;
  for (let left = moments.length; left > 0 && kids.has(id); left -= 1) id = kids.get(id);
  return id;
}
/** 서버의 지금 트리에 이 차례의 순간을 붙인다. 이미 들어간 순간과, 이어 담는 트리에 이미 있는 영상은 건너뛴다. */
export function mergePart(tree, part, titles, clock) {
  const base = tree || { ...part.base, title: freeName(part.base.title, titles) };
  const ids = new Set(base.moments.map((m) => m.id)), add = [];
  const videos = part.more ? new Set(base.moments.map(savedKey).filter(Boolean)) : null;
  let prev = '';
  for (const m of part.moments) {
    if (ids.has(m.id)) { prev = m.id; continue; }
    if (videos?.has(savedKey(m))) continue;
    const parentId = prev || (ids.has(m.parentId) ? m.parentId : tail(base.moments));
    add.push({ ...m, parentId });
    ids.add(m.id);
    prev = m.id;
  }
  return add.length ? { ...base, updatedAt: clock, moments: [...base.moments, ...add] } : null;
}

/**
 * 나눠 보내는 일꾼. run() 은 남은 차례를 끝까지 보내고, 끊기면 던진다 — 다시 run() 하면 멈춘 차례부터 잇는다.
 * 요청 한도(429)에 걸리면 서버가 말한 만큼 기다리고, 잠깐의 실패는 세 번까지 다시 보낸다.
 */
export function createSaver({ steps, notes, fetcher = (...a) => fetch(...a), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), onStep = () => {}, onWait = () => {}, onNotes = () => {} }) {
  const total = steps.reduce((n, s) => n + s.count, 0), key = () => 'v51-bring-' + crypto.randomUUID();
  let doc = null, subject = '', next = 0, saved = 0, unnoted = 0, halt = false;
  async function call(path, { method = 'GET', body } = {}) {
    const init = { method, credentials: 'same-origin', headers: { accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) };
    for (let tries = 0, fresh = false; ;) {
      let res = null, data = null;
      try { res = await fetcher(path, init); data = await res.json(); } catch { /* 연결 실패·빈 답은 아래에서 가른다 */ }
      if (res?.ok && data) return data;
      const status = res?.ok ? 0 : res?.status || 0;
      if (status === 401 && !fresh) { fresh = true; if (await fetcher('/auth/refresh', { method: 'POST', credentials: 'same-origin' }).then((r) => r.ok, () => false)) continue; }
      if (status === 429) { const sec = Math.min(120, Math.max(1, Number(res.headers.get('retry-after')) || 5)); onWait(sec); await sleep(sec * 1000); onWait(0); continue; }
      if ((!status || status >= 500) && tries < 3) { await sleep(1000 * 2 ** tries); tries += 1; continue; }
      throw Object.assign(new Error('bring'), { status, code: data?.error?.code || '' });
    }
  }
  async function load() {
    const got = await call('/api/workspace?features=bound-writes,delta-writes');
    if (subject && got.subject !== subject) throw Object.assign(new Error('bring'), { status: 403, code: 'subject_changed' });
    subject = got.subject;
    return { revision: got.revision, trees: new Map((got.state?.trees || []).map((t) => [t.id, t])) };
  }
  async function send(step) {
    for (let again = 0; ; again += 1) {
      doc ??= await load();
      const clock = new Date().toISOString(), titles = new Set([...doc.trees.values()].map((t) => plain(t.title || t.subject)));
      const upsert = step.parts.map((p) => mergePart(doc.trees.get(p.treeId), p, titles, clock)).filter(Boolean);
      if (!upsert.length) return;
      try {
        const got = await call('/api/workspace', { method: 'PATCH', body: { expectedRevision: doc.revision, clientKey: key(), expectedSubject: subject, trees: { upsert, remove: [] } } });
        doc.revision = got.revision;
        for (const t of upsert) doc.trees.set(t.id, t);
        return;
      } catch (error) {
        doc = null;                                   // 다른 기기가 먼저 저장했거나 결과를 모른다: 다시 읽고 빠진 것만 보낸다
        if (error.code !== 'revision_conflict' || again >= 5) throw error;
      }
    }
  }
  // 메모 · 담은 날 · 사람은 5 전용 값 자리에 남긴다. 새 트리는 한꺼번에, 이어 담는 트리는 하나씩.
  async function note(step) {
    const open = [], more = [];
    for (const p of step.parts) {
      const live = new Set((doc?.trees.get(p.treeId)?.moments || p.moments).map((m) => m.id));
      const moments = Object.fromEntries(p.moments.filter((m) => live.has(m.id)).map((m) => [m.id, notes.get(m.id) || {}]).filter(([, v]) => Object.keys(v).length));
      if (Object.keys(moments).length) (p.opens ? open : more).push([p.treeId, moments]);
    }
    for (let i = 0; i < open.length; i += NOTE_TREES) {
      const some = open.slice(i, i + NOTE_TREES), got = await call('/api/v5/tree-extras/import', { method: 'POST', body: { trees: Object.fromEntries(some.map(([id, moments]) => [id, { kind: 'basic', moments }])) } });
      const done = new Set(got.imported || []);
      onNotes(some.filter(([id]) => done.has(id)), subject);
      more.push(...some.filter(([id]) => !done.has(id)));
    }
    for (const [treeId, moments] of more) {
      try { await call('/api/v5/tree-extras', { method: 'PUT', body: { treeId, extras: { moments } } }); onNotes([[treeId, moments]], subject); }
      catch (error) { if (![400, 403, 413].includes(error.status)) throw error; unnoted += Object.values(moments).filter((m) => m.memo).length; }
    }
  }
  return {
    total,
    get saved() { return saved; },
    get unnoted() { return unnoted; },
    get halted() { return halt; },
    stop() { halt = true; },
    async run() {
      halt = false;
      try {
        while (next < steps.length && !halt) {
          const step = steps[next];
          if (!step.sent) { await send(step); step.sent = true; saved += step.count; onStep(saved, total); }
          if (!step.noted) { await note(step); step.noted = true; }
          next += 1;
        }
      } catch (error) { doc = null; throw error; }
    }
  };
}
