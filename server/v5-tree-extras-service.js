// #3000 묶음 C — 러브트리 5(/v5/) 트리 전용 값(표 lovetree_v5_tree_extras)의 서버 규칙과 핸들러.
// · 정해진 칸(skin·genre·memoOpen·memoTake·anniversaryDate·stayMomentKey) + 확장 json(extra: kind·play·looks·loose·moments).
// · 쓰기는 트리 주인만(로그인 필수·Origin 검사·허용 값 목록·크기 상한). 남의 트리 번호로 쓰거나 읽으면 403.
// · 읽기는 4.x 공개 규칙 그대로: 비공개(403)·숨김/제재/없는 공유(404)·차단(403)·탈퇴/지운 트리(404)를 막는다.
//   공개 읽기에서는 메모 기본 비공개: loose·stayMomentKey 제거, memoOpen 이 아니면 순간 memo/ticks 와 메모성 looks(보드 글·실 까닭) 제거.
// · 기기에만 있던 값을 처음 올릴 때(import)는 서버 값이 있으면 바꾸지 않는다(서버 우선).
// · 트리나 순간이 최근 삭제에 있는 동안은 값을 그대로 두고 가리기만 한다(kept-values.js). 완전히 삭제하거나 기한이 지나면
//   워크스페이스 저장 뒤처리(workspace-after-commit)가 함께 없앤다.
// · 표가 아직 없는 구간에는 읽기는 null, 쓰기는 503으로 알린다.
import { randomBytes } from 'node:crypto';
import { ApiError } from './errors.js';
import { firstSaveError } from './first-save.js';
import { readStoredDocument } from './workspace-service.js';
import { loadPublicShare } from './public-share-access.js';
import { hiddenMomentIds } from './hidden-moments.js';
import { closedMemos, isAnyMemoHead, memoHeadFields } from './memo-heads.js';
import { holdsMemoKey } from './v5-share-state-service.js';
import { parsePrincipal } from './principal.js';
import { rateRequest, retryAfterHeaders, REQUEST_RATE_LIMITS, trustedClientIp } from './rate-limit.js';
import { assertCanWrite } from './member-sanctions.js';
import { EXTRA_ROOM, keptPlan, publicLooks, spentValues, storedBytes } from './kept-values.js';

export const V5_TREE_EXTRAS_TABLE = 'lovetree_v5_tree_extras';
export const V5_TREE_SKINS = Object.freeze([
  'love', 'bloom', 'vine', 'list', 'mind', 'index', 'cells', 'board',
  'calendar', 'lp', 'book', 'shelf', 'statue', 'wall', 'path', 'play', 'shorts',
  // #3063 러브트리 5.1 벚꽃·별밤(마이그레이션 v5-tree-extras-skin-scenes-261222)
  'blossom', 'starry'
]);
export const V5_TREE_GENRES = Object.freeze(['night', 'romance', 'thriller', 'comedy', 'fantasy', 'music']);
export const V5_TREE_KINDS = Object.freeze(['basic', 'play', 'mix']);
export const V5_MOMENT_SHAPES = Object.freeze(['하트', '별', '물방울', '멋짐', '귀여움', '마음']);      // 마음: 다섯 색 밖의 '다른 마음'
export const V5_TREE_EXTRAS_LIMITS = Object.freeze({
  extraBytes: 512 * 1024,
  looksChars: 120000,
  playChars: 20000,
  looseItems: 200,
  memoChars: 2000,
  ticks: 60,
  people: 6,
  peopleChars: 24,
  feelChars: 8,
  momentEntries: 1000,
  importTrees: 200,
  importBytes: 1024 * 1024,
  putBodyBytes: 600 * 1024
});

const TREE_ID = /^[A-Za-z0-9_-]{1,80}$/;
const DATE_SHAPE = /^(\d{4})-(\d{2})-(\d{2})$/;
const NO_STORE = { 'cache-control': 'no-store, max-age=0', pragma: 'no-cache', 'x-content-type-options': 'nosniff' };
const UNPRINTABLE = /[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Cs}\p{Zl}\p{Zp}]|(?! )\p{Zs}/u;
const TOP_KEYS = ['skin', 'genre', 'memoOpen', 'memoTake', 'anniversaryDate', 'stayMomentKey', 'kind', 'play', 'looks', 'lookCells', 'loose', 'moments'];
const MOMENT_KEYS = ['start', 'hit', 'end', 'whole', 'out', 'memo', 'ticks', 'shape', 'feel', 'vertical', 'people', 'year', 'at', 'put'];
const PUT_OLDEST = 1500000000000;
const PUT_NEWEST = 4102444800000;
const PUT_FUTURE_SKEW_MS = 120000;

const invalid = (message = '트리 설정을 확인해 주세요.') => new ApiError(400, 'invalid_extras', message);
const tooLarge = () => new ApiError(413, 'tree_extras_too_large', '트리 설정이 너무 커요.');
const unavailable = () => new ApiError(503, 'v5_tree_extras_unavailable', '트리 설정을 잠시 저장할 수 없어요.');

const isPlainObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
const clone = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const byteLength = value => Buffer.byteLength(JSON.stringify(value), 'utf8');

function tidyLine(value, most) {
  if (typeof value !== 'string') return '';
  const kept = Array.from(value).filter(ch => ch === '\u200d' || !UNPRINTABLE.test(ch)).join('').trim();
  return Array.from(kept).slice(0, most).join('');
}
function tidyMemo(value, most = V5_TREE_EXTRAS_LIMITS.memoChars) {
  if (typeof value !== 'string') return '';
  const lines = value.split(/\r?\n/).map(line => tidyLine(line, most));
  const merged = lines.join('\n').replace(/\n{3,}/g, '\n\n');
  return Array.from(merged).slice(0, most).join('').trim();
}
function checkKeys(obj, allowed) {
  for (const key of Object.keys(obj)) if (!allowed.includes(key)) throw invalid();
}
function cleanSkin(value) {
  if (typeof value !== 'string') throw invalid();
  if (value === '' || V5_TREE_SKINS.includes(value)) return value;
  throw invalid();
}
function cleanGenre(value) {
  if (typeof value !== 'string') throw invalid();
  if (value === '' || V5_TREE_GENRES.includes(value)) return value;
  throw invalid();
}
function cleanKind(value) {
  if (typeof value !== 'string') throw invalid();
  if (value === '' || V5_TREE_KINDS.includes(value)) return value;
  throw invalid();
}
function cleanBool(value) {
  if (typeof value !== 'boolean') throw invalid();
  return value;
}
function cleanAnniversary(value) {
  if (value === null || value === '') return null;
  if (typeof value !== 'string') throw invalid();
  const match = DATE_SHAPE.exec(value);
  if (!match) throw invalid();
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) throw invalid();
  if (value < '1900-01-01' || value > '2100-12-31') throw invalid();
  return value;
}
function cleanStay(value) {
  if (typeof value !== 'string') throw invalid();
  if (value === '') return '';
  if (!TREE_ID.test(value)) throw invalid();
  return value;
}
function cleanPlay(value) {
  if (value === null) return null;
  if (!isPlainObject(value)) throw invalid();
  const name = tidyLine(value.name, 40);
  if (!name) throw invalid();
  if (has(value, 'genre') && value.genre !== undefined) {
    if (typeof value.genre !== 'string' || (value.genre !== '' && !V5_TREE_GENRES.includes(value.genre))) throw invalid();
  }
  if (JSON.stringify(value).length > V5_TREE_EXTRAS_LIMITS.playChars) throw tooLarge();
  return { ...clone(value), name };
}
function cleanDayNotes(value) {
  if (!isPlainObject(value)) throw invalid();
  const out = {};
  let total = 0;
  for (const [day, list] of Object.entries(value)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Array.isArray(list) || list.length > 5) throw invalid();
    const notes = [];
    for (const raw of list) {
      if (!isPlainObject(raw) || typeof raw.t !== 'string') throw invalid();
      const text = tidyLine(raw.t, 201);
      if (!text || Array.from(text).length > 200) throw invalid();
      if (has(raw, 'c') && (!Number.isInteger(raw.c) || raw.c < 0 || raw.c > 3)) throw invalid();
      notes.push({ t: text, c: Number.isInteger(raw.c) ? raw.c : 0 });
      total += 1;
      if (total > 400) throw invalid();
    }
    if (notes.length) out[day] = notes;
  }
  return out;
}
function cleanLooks(value) {
  if (value === null) return {};
  if (!isPlainObject(value)) throw invalid();
  if (JSON.stringify(value).length > V5_TREE_EXTRAS_LIMITS.looksChars) throw tooLarge();
  const out = clone(value);
  delete out.keptOrder;      // 서버만 적는 칸
  if (has(out, 'dayNotes')) out.dayNotes = cleanDayNotes(out.dayNotes);
  return out;
}

// ---------- 꾸미기의 칸만 바꾸기(#3376) ----------
// 통째 저장(looks)은 한 기기가 알던 옛 꾸미기로 다른 기기가 그사이 바꾼 칸을 덮는다. lookCells 는 보낸 칸만 바꾼다.
//   { set: { 칸: 값 | null }, was: { 칸: 값 | null } }
//  · 칸 이름은 꾸미기의 칸 이름 그대로다. 순간의 모양은 'mv ' + 순간 번호이고, 'mv' 하나는 순간의 모양 전부다. null 은 그 칸을 지운다.
//  · was 에 적은 칸은 서버의 그 칸이 아직 그 값일 때만 바꾼다(null 은 없던 칸). 지난번에 못 보낸 옛 값이, 그 뒤에 다른 기기가 고른 것을 덮지 않게 한다.
//    was 에 적지 않은 칸은 언제나 바꾼다. 'mv' 를 was 와 함께 보내면 순간마다 견주어, 그사이 바뀐 순간의 모양은 그대로 둔다.
//  · 날짜 메모지(dayNotes)는 자기 칸으로만 다니고 keptOrder 는 서버만 적으므로 여기서는 받지 않는다.
const MV = 'mv ';
const NOT_CELLS = ['dayNotes', 'keptOrder', '__proto__'];
const own = (obj, key) => (has(obj, key) ? obj[key] : undefined);
// 열쇠의 차례가 달라도 같은 값으로 본다(PostgreSQL jsonb 는 열쇠의 차례를 지키지 않는다).
const sorted = (_, item) => (isPlainObject(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : item);
const sameCell = (a, b) => JSON.stringify(a ?? null, sorted) === JSON.stringify(b ?? null, sorted);
function cleanLookCells(value) {
  if (!isPlainObject(value)) throw invalid();
  checkKeys(value, ['set', 'was']);
  const set = value.set, was = has(value, 'was') ? value.was : {};
  if (!isPlainObject(set) || !isPlainObject(was)) throw invalid();
  const names = Object.keys(set);
  if (!names.length || names.length > V5_TREE_EXTRAS_LIMITS.momentEntries) throw invalid();
  for (const name of names) {
    const moment = name.startsWith(MV) ? name.slice(MV.length) : null;
    if (!name || NOT_CELLS.includes(moment ?? name) || (moment !== null && !TREE_ID.test(moment))) throw invalid();
  }
  for (const name of Object.keys(was)) if (!has(set, name)) throw invalid();
  for (const all of [own(set, 'mv'), own(was, 'mv')]) if (all != null && (!isPlainObject(all) || has(all, '__proto__'))) throw invalid();
  if (JSON.stringify(value).length > V5_TREE_EXTRAS_LIMITS.looksChars * 2) throw tooLarge();
  return { set: clone(set), was: clone(was) };
}
// 지금 서버의 꾸미기에 보낸 칸만 얹은 것. 날짜 메모지와 서버만 적는 칸은 빼고 돌려준다(mergeExtras 가 있던 것을 그대로 잇는다).
function laidLooks(base, { set, was }) {
  const { dayNotes, keptOrder, ...looks } = isPlainObject(base) ? base : {};
  const had = isPlainObject(looks.mv) ? looks.mv : {};
  const mv = { ...had };
  if (has(set, 'mv')) {
    const next = set.mv || {}, old = was.mv || {};
    for (const key of new Set([...Object.keys(had), ...Object.keys(next)])) {
      if (has(was, 'mv') && !sameCell(own(had, key), own(old, key))) continue;      // 그사이 바뀐 순간
      if (has(next, key)) mv[key] = next[key]; else delete mv[key];
    }
  }
  for (const [name, value] of Object.entries(set)) {
    if (name === 'mv') continue;
    const box = name.startsWith(MV) ? mv : looks, key = name.startsWith(MV) ? name.slice(MV.length) : name;
    if (has(was, name) && !sameCell(own(box, key), was[name])) continue;      // 그사이 바뀐 칸
    if (value === null) delete box[key]; else box[key] = value;
  }
  if (has(looks, 'mv') || Object.keys(mv).length) looks.mv = mv;
  return cleanLooks(looks);
}
function cleanLoose(value, makeKey) {
  if (!Array.isArray(value) || value.length > V5_TREE_EXTRAS_LIMITS.looseItems) throw invalid();
  const out = [], used = new Set();
  for (const raw of value) {
    if (!isPlainObject(raw)) throw invalid();
    const text = tidyMemo(raw.text);
    if (!text) continue;
    let memoKey = typeof raw.memoKey === 'string' && TREE_ID.test(raw.memoKey) && !used.has(raw.memoKey) ? raw.memoKey : '';
    while (!memoKey || used.has(memoKey)) memoKey = makeKey();
    used.add(memoKey);
    const from = typeof raw.from === 'string' && TREE_ID.test(raw.from) ? raw.from : '';
    out.push({ memoKey, text, from });
  }
  return out;
}
function cleanTicks(rows, memo) {
  if (rows === undefined || rows === null) return [];
  if (!Array.isArray(rows) || rows.length > V5_TREE_EXTRAS_LIMITS.ticks) throw invalid();
  const most = memo ? memo.split('\n').length : 0;
  const out = [], used = new Set();
  for (const raw of rows) {
    if (!isPlainObject(raw)) continue;
    if (!Number.isInteger(raw.line) || raw.line < 0 || raw.line >= most || used.has(raw.line)) continue;
    if (typeof raw.t !== 'number' || !Number.isFinite(raw.t) || raw.t < 0 || raw.t > 360000) throw invalid();
    used.add(raw.line);
    const tick = { line: raw.line, t: Math.round(raw.t * 10) / 10 };
    const who = tidyLine(raw.who, V5_TREE_EXTRAS_LIMITS.peopleChars);
    if (who) tick.who = who;
    out.push(tick);
  }
  return out.sort((a, b) => a.line - b.line);
}
function cleanPut(value, at) {
  if (!Number.isSafeInteger(value) || value <= PUT_OLDEST || value > PUT_NEWEST || value > at + PUT_FUTURE_SKEW_MS) throw invalid();
  return value;
}
// 요청과 저장에 put 이 없을 때만 쓴다. 범위 밖이면 null 이고, 지금 시각으로 바꾸지 않는다.
function putFromCreatedAt(value, at) {
  if (!Number.isSafeInteger(value) || value <= PUT_OLDEST || value > PUT_NEWEST || value > at + PUT_FUTURE_SKEW_MS) return null;
  return value;
}
function createdAtMs(value) {
  if (Number.isSafeInteger(value)) return value;
  if (typeof value !== 'string' || !value) return null;
  const parsed = Date.parse(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}
function momentIndex(tree) {
  const ids = new Set();
  const createdAts = new Map();
  for (const item of (Array.isArray(tree?.moments) ? tree.moments : [])) {
    if (!item || typeof item.id !== 'string' || !item.id) continue;
    ids.add(item.id);
    createdAts.set(item.id, createdAtMs(item.createdAt));
  }
  return { ids, createdAts };
}
function cleanMomentPatch(raw, at) {
  if (!isPlainObject(raw)) throw invalid();
  checkKeys(raw, MOMENT_KEYS);
  const out = {};
  for (const key of ['start', 'hit', 'end']) {
    if (!has(raw, key)) continue;
    if (typeof raw[key] !== 'number' || !Number.isFinite(raw[key])) throw invalid();
    out[key] = Math.round(raw[key] * 100) / 100;
  }
  for (const key of ['whole', 'out', 'vertical']) if (has(raw, key)) out[key] = cleanBool(raw[key]);
  if (has(raw, 'memo')) {
    if (typeof raw.memo !== 'string') throw invalid();
    out.memo = tidyMemo(raw.memo);
  }
  if (has(raw, 'shape')) {
    if (typeof raw.shape !== 'string') throw invalid();
    if (raw.shape !== '' && !V5_MOMENT_SHAPES.includes(raw.shape)) throw invalid();
    out.shape = raw.shape;
  }
  // '다른 마음'의 낱말. 색(shape)과 함께 순간의 값에 둔다. 빈 글이나 null 은 낱말을 비운다.
  if (has(raw, 'feel')) {
    if (raw.feel !== null && typeof raw.feel !== 'string') throw invalid();
    out.feel = tidyLine((raw.feel || '').replace(/[<>|]/g, ' ').replace(/\s+/g, ' '), V5_TREE_EXTRAS_LIMITS.feelChars);
  }
  if (has(raw, 'people')) {
    if (raw.people === null) out.people = null;
    else {
      if (!Array.isArray(raw.people) || raw.people.length > V5_TREE_EXTRAS_LIMITS.people) throw invalid();
      const people = [];
      for (const person of raw.people) {
        if (typeof person !== 'string') throw invalid();
        const name = tidyLine(person, V5_TREE_EXTRAS_LIMITS.peopleChars);
        if (name) people.push(name);
      }
      out.people = people;
    }
  }
  if (has(raw, 'year')) {
    if (raw.year === null) out.year = null;
    else {
      if (!Number.isInteger(raw.year) || raw.year < 1900 || raw.year > 2100) throw invalid();
      out.year = raw.year;
    }
  }
  if (has(raw, 'at')) {
    if (raw.at === null) out.at = null;
    else {
      if (!Number.isSafeInteger(raw.at) || raw.at <= PUT_OLDEST || raw.at > PUT_NEWEST) throw invalid();
      out.at = raw.at;
    }
  }
  if (has(raw, 'put')) out.put = cleanPut(raw.put, at);
  if (has(raw, 'ticks')) {
    if (raw.ticks !== null) {
      if (!Array.isArray(raw.ticks) || raw.ticks.length > V5_TREE_EXTRAS_LIMITS.ticks) throw invalid();
      out.ticks = clone(raw.ticks);
    } else out.ticks = null;
  }
  return out;
}
function mergeMoment(existing, patch, at, createdAt) {
  const creating = !isPlainObject(existing) || Object.keys(existing).length === 0;
  const base = creating ? {} : clone(existing);
  const next = { ...base };
  for (const key of ['start', 'hit', 'end', 'whole', 'out', 'shape', 'vertical']) {
    if (has(patch, key)) next[key] = patch[key];
  }
  // 낱말을 모르는 화면(4.1 · 5 · 전에 열어 둔 화면)이 색만 바꾸면 앞 색의 낱말은 남기지 않는다. 색이 그대로면 낱말도 그대로다.
  if (has(patch, 'feel')) { if (patch.feel) next.feel = patch.feel; else delete next.feel; }
  else if (has(patch, 'shape') && patch.shape !== (base.shape || '')) delete next.feel;
  if (!next.shape) delete next.feel;
  for (const key of ['people', 'year', 'at']) {
    if (!has(patch, key)) continue;
    if (patch[key] === null) delete next[key];
    else next[key] = clone(patch[key]);
  }
  if (has(patch, 'put')) next.put = patch.put;
  else if (creating) {
    const stamped = putFromCreatedAt(createdAt, at);
    if (stamped !== null) next.put = stamped;
  }
  if (has(patch, 'memo')) next.memo = patch.memo;
  if (has(patch, 'memo') || has(patch, 'ticks')) {
    const sourceTicks = has(patch, 'ticks') ? patch.ticks : (Array.isArray(base.ticks) ? base.ticks : []);
    next.ticks = cleanTicks(sourceTicks, typeof next.memo === 'string' ? next.memo : '');
  }
  if (Number.isFinite(next.start) && Number.isFinite(next.hit) && Number.isFinite(next.end)) {
    const whole = next.whole === true;
    if (!(next.start >= 0 && next.start <= next.hit) || next.end > 360000
      || !(next.hit < next.end || (whole && next.start === 0 && next.hit === 0 && next.end === 0))) {
      throw invalid();
    }
  }
  return next;
}

// held: 최근 삭제에 있는 순간. 다른 화면이 아직 모르고 보낸 값도 받아 두어, 되돌리면 새것이 돌아온다.
function normalizeExtrasInput(raw, treeMomentIds, at, held = NONE) {
  if (!isPlainObject(raw)) throw invalid();
  checkKeys(raw, TOP_KEYS);
  const patch = {};
  if (has(raw, 'skin')) patch.skin = cleanSkin(raw.skin);
  if (has(raw, 'genre')) patch.genre = cleanGenre(raw.genre);
  if (has(raw, 'memoOpen')) patch.memoOpen = cleanBool(raw.memoOpen);
  if (has(raw, 'memoTake')) patch.memoTake = cleanBool(raw.memoTake);
  if (has(raw, 'anniversaryDate')) patch.anniversaryDate = cleanAnniversary(raw.anniversaryDate);
  if (has(raw, 'stayMomentKey')) {
    patch.stayMomentKey = cleanStay(raw.stayMomentKey);
    if (patch.stayMomentKey && !treeMomentIds.has(patch.stayMomentKey)) throw invalid();
  }
  if (has(raw, 'kind')) patch.kind = cleanKind(raw.kind);
  if (has(raw, 'play')) patch.play = cleanPlay(raw.play);
  if (has(raw, 'looks')) patch.looks = cleanLooks(raw.looks);
  if (has(raw, 'lookCells')) {
    if (has(raw, 'looks')) throw invalid();      // 통째와 칸만을 한 번에 보내지 않는다
    patch.lookCells = cleanLookCells(raw.lookCells);
  }
  if (has(raw, 'loose')) patch.loose = cleanLoose(raw.loose, () => randomBytes(8).toString('base64url'));
  if (has(raw, 'moments')) {
    if (!isPlainObject(raw.moments)) throw invalid();
    const entries = Object.entries(raw.moments);
    if (entries.length > V5_TREE_EXTRAS_LIMITS.momentEntries) throw invalid();
    const moments = {};
    for (const [key, value] of entries) {
      if (!TREE_ID.test(key) || (!treeMomentIds.has(key) && !held.has(key))) throw invalid();
      if (value === null && !treeMomentIds.has(key)) continue;      // 삭제한 순간의 값은 완전히 삭제할 때 없앤다
      if (value === null) { moments[key] = null; continue; }
      if (!isPlainObject(value)) throw invalid();
      moments[key] = cleanMomentPatch(value, at);
    }
    patch.moments = moments;
  }
  return patch;
}

const EMPTY_EXTRAS = Object.freeze({
  skin: '', genre: '', memoOpen: false, memoTake: false, anniversaryDate: null, stayMomentKey: '',
  kind: 'basic', play: null, looks: {}, loose: [], moments: {}
});

const NONE = new Map();
// held: 최근 삭제에 있는 순간 번호 → 만든 때. null 이면 최근 삭제를 읽지 못한 것이므로 아무 값도 덜어 내지 않는다.
function mergeExtras(existing, patch, treeMomentIds, at, createdAts, held = NONE) {
  const keep = id => !held || treeMomentIds.has(id) || held.has(id);
  const base = isPlainObject(existing) ? existing : EMPTY_EXTRAS;
  const skin = has(patch, 'skin') ? patch.skin : (base.skin || '');
  const genre = has(patch, 'genre') ? patch.genre : (base.genre || '');
  const memoOpen = has(patch, 'memoOpen') ? patch.memoOpen : base.memoOpen === true;
  const requestedTake = has(patch, 'memoTake') ? patch.memoTake : base.memoTake === true;
  const anniversaryDate = has(patch, 'anniversaryDate') ? patch.anniversaryDate : (base.anniversaryDate || null);
  const kind = has(patch, 'kind') ? (patch.kind || 'basic') : (base.kind || 'basic');
  const play = has(patch, 'play') ? patch.play : (base.play || null);
  const baseLooks = isPlainObject(base.looks) ? base.looks : {};
  let looks;
  if (has(patch, 'looks') || has(patch, 'lookCells')) {
    // 칸만 바꾸기는 방금 읽은 줄 위에 얹는다. 읽은 뒤에 줄이 바뀌었으면 저장이 거절되어, 새로 읽은 것 위에 다시 얹는다(writeOnce).
    const incoming = has(patch, 'lookCells') ? laidLooks(baseLooks, patch.lookCells) : patch.looks;
    const keys = Object.keys(incoming);
    if (keys.length === 1 && keys[0] === 'dayNotes') {
      // 날짜 메모지는 자기 칸만 보낸다 — 다른 기기가 바꾼 꾸미기(looks)를 덮지 않는다.
      looks = { ...baseLooks, dayNotes: incoming.dayNotes };
    } else {
      // 꾸미기 저장은 날짜 메모지를 보내지 않는다 — 다른 기기가 붙인 날짜 메모지를 지우지 않는다.
      looks = { ...incoming };
      if (!has(incoming, 'dayNotes') && has(baseLooks, 'dayNotes')) looks.dayNotes = baseLooks.dayNotes;
    }
  } else looks = baseLooks;
  if (has(baseLooks, 'keptOrder') && !has(looks, 'keptOrder')) looks = { ...looks, keptOrder: baseLooks.keptOrder };
  const loose = has(patch, 'loose') ? patch.loose : (Array.isArray(base.loose) ? base.loose : []);
  let stayMomentKey = has(patch, 'stayMomentKey') ? patch.stayMomentKey : (base.stayMomentKey || '');
  if (stayMomentKey && !keep(stayMomentKey)) stayMomentKey = '';

  const moments = {};
  const sourceMoments = isPlainObject(base.moments) ? base.moments : {};
  for (const [key, value] of Object.entries(sourceMoments)) {
    if (keep(key) && isPlainObject(value)) moments[key] = value;
  }
  if (has(patch, 'moments')) {
    for (const [key, value] of Object.entries(patch.moments)) {
      if (value === null) { delete moments[key]; continue; }
      moments[key] = mergeMoment(moments[key], value, at, createdAts instanceof Map ? createdAts.get(key) ?? createdAtMs(held?.get(key)) : null);
    }
  }
  const extra = { kind, looks, loose, moments };
  if (play) extra.play = play;
  // 회원의 한도는 지금 보이는 값으로만 잰다. 최근 삭제에 남은 값까지 더해 표의 한도를 넘으면 까닭을 알리고 멈춘다.
  const { keptOrder, ...seenLooks } = looks;
  const seen = { ...extra, looks: seenLooks, moments: Object.fromEntries(Object.entries(moments).filter(([key]) => treeMomentIds.has(key))) };
  if (byteLength(seen) > V5_TREE_EXTRAS_LIMITS.extraBytes) throw tooLarge();
  if (storedBytes(extra) > EXTRA_ROOM) throw new ApiError(413, 'tree_extras_too_large', '최근 삭제에 있는 메모까지 더하면 너무 커요. 최근 삭제를 비우고 다시 해 주세요.');
  return { skin, genre, memoOpen, memoTake: memoOpen && requestedTake, anniversaryDate, stayMomentKey, extra };
}

function withoutDayNotes(looks) {
  if (!isPlainObject(looks)) return {};
  const out = clone(looks);
  delete out.dayNotes;
  return out;
}

function bareLooks(looks) {
  if (!isPlainObject(looks)) return {};
  const out = withoutDayNotes(looks);
  delete out.fold; delete out.pins; delete out.whys; delete out.mv;      // mv: 순간마다 고른 속마음의 모양. 어느 순간에 속마음이 있는지도 알리지 않는다
  if (isPlainObject(out.board)) {
    const board = { ...out.board, words: [] };
    if (Array.isArray(board.ties)) board.ties = board.ties.filter(isPlainObject).map(tie => ({ ...tie, why: '' }));
    out.board = board;
  }
  return out;
}

// #3192: 놀이 기록 안의 글 가운데 메모에서 옮겨 간 것을 비운다.
const PLAY_WORDS = new Set(['note', 'label', 'result', 'title', 'say']);
function openPlay(value, memos) {
  if (Array.isArray(value)) return value.map(item => openPlay(item, memos));
  if (!isPlainObject(value)) return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key,
    typeof item === 'string' ? (PLAY_WORDS.has(key) && isAnyMemoHead(item, memos) ? '' : item) : openPlay(item, memos)]));
}

// linkMemo: 메모를 담은 링크의 열쇠를 가지고 왔다. 이 트리의 메모 공개(memoOpen)와는 따로다. 날짜 메모지는 주인만 보는 것이라 어느 링크로도 나가지 않는다.
function viewOf(row, momentIds, { publicView = false, hiddenIds = null, videoOnly = false, linkMemo = false, gone = NONE } = {}) {
  // 최근 삭제에 있는 순간의 값과 서버만 보는 차례는 주인에게도 내보내지 않는다. 남에게는 그 순간에 붙은 꾸미기도 뺀다.
  const { keptOrder, ...ownLooks } = isPlainObject(row.looks) ? row.looks : {};
  const looks = publicView ? publicLooks(ownLooks, gone) : ownLooks;
  const memoOpen = row.memoOpen === true;
  const memoTake = memoOpen && row.memoTake === true;
  const hideMemo = videoOnly || (publicView && !memoOpen && !linkMemo);
  const play = row.play ? clone(row.play) : null;
  const moments = {};
  const source = isPlainObject(row.moments) ? row.moments : {};
  for (const [key, value] of Object.entries(source)) {
    if (!isPlainObject(value) || !momentIds.has(key)) continue;
    if (publicView && hiddenIds && hiddenIds.has(key)) continue;
    const entry = clone(value);
    if (publicView && !memoOpen && !linkMemo) { delete entry.memo; delete entry.ticks; delete entry.feel; }      // 직접 적은 낱말(feel)은 회원의 글이라 메모와 같이 다룬다
    if (videoOnly) { delete entry.memo; delete entry.ticks; delete entry.feel; delete entry.at; }
    if (publicView) delete entry.put;
    moments[key] = entry;
  }
  const view = {
    treeId: row.treeId,
    skin: row.skin || '',
    genre: row.genre || '',
    memoOpen,
    memoTake,
    anniversaryDate: row.anniversaryDate || null,
    stayMomentKey: momentIds.has(row.stayMomentKey) ? row.stayMomentKey : '',
    kind: row.kind || 'basic',
    play: publicView && play ? openPlay(play, [...closedMemos(row).values()].flat()) : play,
    looks: hideMemo ? bareLooks(looks) : publicView ? withoutDayNotes(looks) : clone(looks),
    loose: Array.isArray(row.loose) ? clone(row.loose) : [],
    moments,
    updatedAt: row.updatedAt || null
  };
  if (publicView || videoOnly) {
    delete view.loose;
    delete view.stayMomentKey;
  }
  if (linkMemo) view.linkMemo = true;
  return view;
}

function storedState(stored) {
  if (!stored) return null;
  try { return readStoredDocument(stored.doc)?.state || null; } catch { return null; }
}

export function createV5TreeExtrasService({
  repo, workspaceRepo, shareRepo = null, visibilityRepo = null, communityRepo = null, shareStateRepo = null, productId, now = () => Date.now(),
  onMemoHeads = null, openTrees = null
}) {
  const notOwner = () => new ApiError(403, 'tree_not_owner', '이 트리의 주인만 할 수 있어요.');

  async function ownTree({ subjectId, treeId, missingError = null }) {
    if (typeof treeId !== 'string' || !TREE_ID.test(treeId)) throw new ApiError(400, 'invalid_request', '요청을 확인해 주세요.');
    const stored = workspaceRepo && typeof workspaceRepo.load === 'function'
      ? await workspaceRepo.load({ productId, subjectId }) : null;
    const state = storedState(stored);
    const tree = state && Array.isArray(state.trees) ? state.trees.find(item => item && item.id === treeId) : null;
    if (!tree) throw (missingError || notOwner());
    const index = momentIndex(tree);
    const plan = keptPlan(stored.doc, now());
    return { tree, momentIds: index.ids, createdAts: index.createdAts, held: plan ? plan.trashed.get(treeId)?.moments ?? NONE : null };
  }
  // 지금 다른 사람이 공개 읽기로 볼 수 있는 트리인가 — 공개 상태이고 활성 공유가 있어야 한다.
  async function isPublicTree({ subjectId, treeId }) {
    if (!visibilityRepo || typeof visibilityRepo.get !== 'function') return false;
    const seen = await visibilityRepo.get({ productId, subjectId, treeId });
    if (!seen || seen.visibility !== 'public') return false;
    if (!shareRepo || typeof shareRepo.list !== 'function') return true;
    const active = await shareRepo.list({ productId, subjectId, activeOnly: true });
    return (Array.isArray(active) ? active : []).some(row => row && row.treeId === treeId && row.status === 'active');
  }
  // #3192: 메모를 담아 보낸 살아 있는 링크가 이 트리에 있는가.
  async function hasMemoLink({ subjectId, treeId }) {
    if (typeof shareStateRepo?.memoShareIds !== 'function' || typeof shareRepo?.list !== 'function') return false;
    const ids = await shareStateRepo.memoShareIds({ productId, subjectId });
    if (!ids.size) return false;
    const active = await shareRepo.list({ productId, subjectId, activeOnly: true });
    return (Array.isArray(active) ? active : []).some(row => row && row.treeId === treeId && row.status === 'active' && ids.has(row.shareId));
  }
  // 메모에서 옮겨 간 한마디·제목이 달라졌으면 저장해 둔 공개 요약(둘러보기·찾기)을 다시 만들게 알린다.
  const memoHeads = (tree, row) => {
    const memos = closedMemos(row);
    return (Array.isArray(tree?.moments) ? tree.moments : []).flatMap(moment => memoHeadFields(moment, memos.get(moment?.id)).map(key => moment.id + ' ' + key)).join('\n');
  };
  // 공개된 트리에서 메모 공개를 새로 켜거나(memoOpen), 이미 공개된 메모·보드 글을 바꾸면 제재 경계에서 막는다.
  function exposesPublicMemo(existing, patch, extras) {
    const wasOpen = isPlainObject(existing) && existing.memoOpen === true;
    const willOpen = extras.memoOpen === true;
    if (!willOpen) return false;
    if (!wasOpen) return true;
    return has(patch, 'memoOpen') || has(patch, 'moments') || has(patch, 'looks') || has(patch, 'lookCells');
  }

  // 읽고 고쳐 저장하는 사이에 다른 화면이 같은 줄을 저장했거나 순간이 옮겨졌으면, 새로 읽은 것 위에 다시 한다.
  async function writeOnce({ subjectId, treeId, raw }) {
    const { tree, momentIds, createdAts, held } = await ownTree({ subjectId, treeId });
    const at = now();
    const patch = normalizeExtrasInput(raw, momentIds, at, held ?? NONE);
    const existing = await repo.get({ productId, subjectId, treeId });
    const extras = mergeExtras(existing, patch, momentIds, at, createdAts, held);
    if (await isPublicTree({ subjectId, treeId }) && (exposesPublicMemo(existing, patch, extras)
      || ((has(patch, 'moments') || has(patch, 'looks') || has(patch, 'lookCells')) && await hasMemoLink({ subjectId, treeId })))) {
      await assertCanWrite(communityRepo, { productId, subjectId, at: now() });
    }
    const saved = await repo.save({ productId, subjectId, treeId, extras, seen: existing ? existing.version : null });
    if (saved.missing) throw unavailable();
    if (saved.conflict) return null;
    if (typeof onMemoHeads === 'function' && memoHeads(tree, existing) !== memoHeads(tree, saved.extras)) await onMemoHeads({ subjectId, treeId });
    return viewOf(saved.extras, momentIds);
  }

  return {
    // 주인 읽기: 내 트리 번호로만. 내 트리에 없는 번호면 403(남의 트리 포함).
    async readOwn({ subjectId, treeId }) {
      const { momentIds } = await ownTree({ subjectId, treeId });
      const row = await repo.get({ productId, subjectId, treeId });
      return row ? viewOf(row, momentIds) : null;
    },

    // 주인 쓰기: 부분 패치(보낸 칸만 바뀐다). 순간 값은 키별로 합치고 null 이면 지운다. 꾸미기는 looks 면 통째로, lookCells 면 보낸 칸만 바뀐다.
    async write({ subjectId, body }) {
      if (!isPlainObject(body)) throw new ApiError(400, 'invalid_request', '요청을 확인해 주세요.');
      checkKeys(body, ['treeId', 'extras']);
      const treeId = body.treeId;
      for (let turn = 0; turn < 5; turn += 1) {
        const view = await writeOnce({ subjectId, treeId, raw: body.extras });
        if (view) return view;
      }
      throw new ApiError(409, 'extras_busy', '다른 화면이 같은 트리를 저장하고 있어요. 잠시 뒤 다시 해 주세요.');
    },

    // 공개 읽기: 4.x 공개 규칙(활성·비숨김·비제재·공개 상태) + 차단 + 탈퇴/지운 트리 확인.
    // memoKey: 메모를 담은 링크의 열쇠(#3192). 맞지 않거나 없으면 메모를 뺀 답을 준다.
    async readPublic({ shareId, viewerSubjectId = null, memoKey = '' }) {
      if (!shareRepo) throw unavailable();
      const share = await loadPublicShare({ shareRepo, communityRepo, visibilityRepo, productId }, String(shareId || ''), { viewerSubjectId });
      const owner = viewerSubjectId === share.subjectId;
      // #3135: 따로 저장한 값이 없는 트리면 트리가 있는지만 확인하고 끝낸다. 주인의 문서를 다시 읽지 않는다.
      if (openTrees && !owner && !await repo.get({ productId, subjectId: share.subjectId, treeId: share.treeId })
        && await openTrees.one(share, await hiddenMomentIds(communityRepo, { productId, subjectId: share.subjectId, treeId: share.treeId }))) return { owner: false, extras: null };
      const stored = workspaceRepo && typeof workspaceRepo.load === 'function'
        ? await workspaceRepo.load({ productId, subjectId: share.subjectId }) : null;
      const state = storedState(stored);
      const tree = state && Array.isArray(state.trees) ? state.trees.find(item => item && item.id === share.treeId) : null;
      if (!tree) throw new ApiError(404, 'tree_not_found', '트리를 찾을 수 없어요.');
      const moments = Array.isArray(tree.moments) ? tree.moments : [];
      const momentIds = new Set(moments.map(m => m && m.id).filter(id => typeof id === 'string' && id));
      const row = await repo.get({ productId, subjectId: share.subjectId, treeId: share.treeId });
      const videoOnly = share.mode === 'video';
      if (owner) return { owner: true, extras: row ? viewOf(row, momentIds, { videoOnly }) : null };
      if (!row) return { owner: false, extras: null };
      let hiddenIds = new Set();
      if (communityRepo) {
        hiddenIds = await hiddenMomentIds(communityRepo, { productId, subjectId: share.subjectId, treeId: share.treeId });
      }
      // 최근 삭제를 읽지 못했으면 지금 트리에 없는 것은 모두 삭제된 것으로 본다.
      const plan = keptPlan(stored.doc, now());
      const gone = plan ? plan.trashed.get(share.treeId)?.moments ?? NONE : { has: id => typeof id === 'string' && !momentIds.has(id) };
      const linkMemo = !videoOnly && await holdsMemoKey(shareStateRepo, { productId, shareId: share.shareId, memoKey });
      return { owner: false, extras: viewOf(row, momentIds, { publicView: true, hiddenIds, videoOnly, linkMemo, gone }) };
    },

    // 기기에만 있던 값을 처음 로그인 때 한 번 올린다. 이미 서버 값이 있는 트리는 건드리지 않는다(서버 우선).
    async import({ subjectId, body }) {
      if (!isPlainObject(body)) throw new ApiError(400, 'invalid_request', '요청을 확인해 주세요.');
      checkKeys(body, ['trees']);
      const trees = body.trees;
      if (!isPlainObject(trees)) throw invalid();
      const entries = Object.entries(trees);
      if (entries.length > V5_TREE_EXTRAS_LIMITS.importTrees) throw invalid();
      const out = { imported: [], skipped: [], ignored: [], invalid: [] };
      const at = now();
      if (!entries.length) return out;
      const stored = workspaceRepo && typeof workspaceRepo.load === 'function'
        ? await workspaceRepo.load({ productId, subjectId }) : null;
      const state = storedState(stored);
      const treeMap = new Map((Array.isArray(state?.trees) ? state.trees : [])
        .filter(tree => tree && typeof tree.id === 'string')
        .map(tree => [tree.id, momentIndex(tree)]));
      for (const [treeId, raw] of entries) {
        if (!TREE_ID.test(treeId) || !treeMap.has(treeId)) { out.ignored.push(treeId); continue; }
        const index = treeMap.get(treeId);
        let extras;
        try {
          const patch = normalizeExtrasInput(raw, index.ids, at);
          extras = mergeExtras(null, patch, index.ids, at, index.createdAts);
        } catch (error) {
          if (error instanceof ApiError && (error.status === 400 || error.status === 413)) { out.invalid.push(treeId); continue; }
          throw error;
        }
        if (extras.memoOpen === true) {
          const existing = await repo.get({ productId, subjectId, treeId });
          if (!existing && await isPublicTree({ subjectId, treeId })) {
            await assertCanWrite(communityRepo, { productId, subjectId, at: now() });
          }
        }
        const saved = await repo.insertIfAbsent({ productId, subjectId, treeId, extras });
        if (saved.missing) throw unavailable();
        if (saved.created) out.imported.push(treeId); else out.skipped.push(treeId);
      }
      return out;
    },

    // 워크스페이스 저장 뒤 훅: 문서에도 최근 삭제에도 없는 트리의 줄을 없앤다.
    // deep: 최근 삭제에서 빠진 것이 있을 때(완전히 삭제 · 기한 지남 · 되돌림) — 남은 줄에서도 이제 없는 순간의 값을 뺀다.
    // 문서나 최근 삭제를 읽지 못하면 아무것도 없애지 않는다.
    async afterWorkspaceCommit({ subjectId, doc, deep = true }) {
      if (!workspaceRepo || typeof workspaceRepo.load !== 'function') {
        if (!Array.isArray(doc?.trees) || doc.partial === true) return 0;
        const plan = keptPlan({ version: 1, ...doc }, now());
        return plan ? repo.deleteForMissingTrees({ productId, subjectId, treeIds: plan.valueTrees }) : 0;
      }
      if (typeof repo.hasAny === 'function' && !(await repo.hasAny({ productId, subjectId }))) return 0;
      let removed = 0;
      for (let turn = 0; turn < 4; turn += 1) {
        const stored = await workspaceRepo.load({ productId, subjectId });
        const plan = stored ? keptPlan(stored.doc, now()) : null;
        if (!plan) return removed;
        // 읽은 뒤에 다른 저장이 끝났으면 저장소가 건너뛴다(revision). 새로 읽어 다시 한다.
        const revision = stored.revision;
        let skipped = false;
        removed += await repo.deleteForMissingTrees({ productId, subjectId, treeIds: plan.valueTrees, revision });
        if (!deep || typeof repo.valueKeys !== 'function') return removed;
        for (const row of await repo.valueKeys({ productId, subjectId })) {
          const spent = spentValues(plan, row);
          if (spent && !(await repo.dropValues({ productId, subjectId, treeId: row.treeId, ...spent, revision }))) skipped = true;
        }
        if (!skipped) return removed;
      }
      throw new Error('extras cleanup is behind newer saves');
    }
  };
}

function jsonBody(request, maxBytes) {
  if (!String(request?.headers?.['content-type'] || '').toLowerCase().startsWith('application/json')) {
    throw new ApiError(415, 'unsupported_media_type', 'JSON 요청만 사용할 수 있어요.');
  }
  const raw = typeof request.body === 'string' ? request.body : String(request.body || '');
  if (Buffer.byteLength(raw, 'utf8') > maxBytes) throw tooLarge();
  try { return JSON.parse(raw); }
  catch { throw new ApiError(400, 'invalid_json', '요청 형식을 읽을 수 없어요.'); }
}

// /api/v5/tree-extras · /api/v5/tree-extras/import 만 맡는 핸들러. 다른 경로는 null 을 돌려 준다.
export function createV5TreeExtrasHandler({
  authenticate, service, productId, rateLimiter = null, allowedOrigins = [], clientIpTrusted = false
}) {
  async function principal(request, required = true) {
    try { return parsePrincipal(await authenticate(request), productId); }
    catch (error) {
      if (!required && error instanceof ApiError && error.status === 401) return null;
      if (error instanceof ApiError) throw error;
      throw new ApiError(503, 'auth_unavailable', '로그인 연결에 문제가 생겼어요.');
    }
  }
  function requireOrigin(request) {
    const origin = String(request?.headers?.origin || '');
    const allowed = typeof allowedOrigins === 'function'
      ? allowedOrigins(origin) === true
      : Array.isArray(allowedOrigins) && allowedOrigins.includes(origin);
    if (!origin || !allowed) throw new ApiError(403, 'origin_forbidden', '허용되지 않은 요청 출처예요.');
  }
  const ipOf = request => trustedClientIp(request, clientIpTrusted);
  async function handle(request) {
    const path = String(request?.path || '');
    const method = String(request?.method || 'GET').toUpperCase();
    if (path !== '/api/v5/tree-extras' && path !== '/api/v5/tree-extras/import') return null;
    if (path === '/api/v5/tree-extras/import') {
      if (method !== 'POST') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      const who = await principal(request);
      requireOrigin(request);
      await rateRequest(rateLimiter, {
        productId, scope: 'v5ExtrasSave', subjectId: who.subjectId, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5ExtrasSave
      });
      const body = jsonBody(request, V5_TREE_EXTRAS_LIMITS.importBytes);
      const out = await service.import({ subjectId: who.subjectId, body });
      return { status: 200, body: out, headers: NO_STORE };
    }
    if (method === 'GET') {
      const query = request?.query;
      const treeId = String(query?.get?.('treeId') ?? '').trim();
      const shareId = String(query?.get?.('shareId') ?? '').trim();
      if ((treeId && shareId) || (!treeId && !shareId)) throw new ApiError(400, 'invalid_request', '요청을 확인해 주세요.');
      if (shareId) {
        const who = await principal(request, false);
        await rateRequest(rateLimiter, {
          productId, scope: 'v5ExtrasRead', subjectId: who?.subjectId ?? null, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5ExtrasRead
        });
        const out = await service.readPublic({ shareId, viewerSubjectId: who?.subjectId ?? null, memoKey: String(request?.headers?.['x-lt-memo-key'] || '') });
        return { status: 200, body: out, headers: NO_STORE };
      }
      const who = await principal(request);
      await rateRequest(rateLimiter, {
        productId, scope: 'v5ExtrasRead', subjectId: who.subjectId, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5ExtrasRead
      });
      const extras = await service.readOwn({ subjectId: who.subjectId, treeId });
      return { status: 200, body: { owner: true, extras }, headers: NO_STORE };
    }
    if (method === 'PUT') {
      const who = await principal(request);
      requireOrigin(request);
      await rateRequest(rateLimiter, {
        productId, scope: 'v5ExtrasSave', subjectId: who.subjectId, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5ExtrasSave
      });
      const body = jsonBody(request, V5_TREE_EXTRAS_LIMITS.putBodyBytes);
      const extras = await service.write({ subjectId: who.subjectId, body });
      return { status: 200, body: { owner: true, extras }, headers: NO_STORE };
    }
    throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
  }
  return async (request) => {
    try {
      const mine = await handle(request);
      if (mine) return mine;
      return { status: 404, body: { error: { code: 'not_found', message: '요청을 찾을 수 없어요.' } }, headers: NO_STORE };
    } catch (caught) {
      const error = firstSaveError(caught);
      if (error instanceof ApiError) {
        return {
          status: error.status,
          body: { error: { code: error.code, message: error.message, ...(error.details || {}) } },
          headers: retryAfterHeaders(NO_STORE, error)
        };
      }
      console.error('[lovetree-v5-tree-extras] request failed', { path: request?.path, method: request?.method });
      return { status: 500, body: { error: { code: 'internal_error', message: '서버에서 처리하지 못했어요.' } }, headers: NO_STORE };
    }
  };
}
