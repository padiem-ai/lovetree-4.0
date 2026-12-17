// #2251 4·5단계 C·D 시험판: '내 덕질 결산' 세로 영상(C)·그래픽 내보내기(D)의 장면 자료 계산(순수 함수).
// 내 트리(서버 기록·쓰기 가능)의 순간에서 제목·가수·날짜·감정만 읽습니다.
// 영상 주소·썸네일·사진 주소는 통계에 담지도, 돌려주지도 않습니다 — 그리기는 글자와 우리 그림뿐입니다.
// 서버·저장 표·마이그레이션 변경 없음: 모든 계산과 파일 만들기는 브라우저 안에서만 합니다.
import { EMOTIONS } from './domain.mjs';
import { tagValues } from './tags.mjs';
import { displayTreeTitle } from './tree-name.mjs';
import { exportBlueprintAvailable } from './export-blueprint.mjs';
import ko from './i18n/ko.mjs';
import en from './i18n/en.mjs';

// 숨김 스위치 이름 — 주소에 ?try=recap-trial 을 붙인 브라우저에서만 입구가 보인다(?try=off 로 끈다).
export const RECAP_TRIAL_FLAG = 'recap-trial';
// 세로 영상 규격(쇼츠·릴스)과 기본 길이. 7장면 × 3초 = 21초(15~30초 안).
export const RECAP_WIDTH = 1080;
export const RECAP_HEIGHT = 1920;
export const RECAP_SCENE_COUNT = 7;
export const RECAP_SECONDS = 21;
export const RECAP_SCENE_SECONDS = RECAP_SECONDS / RECAP_SCENE_COUNT;
// 감정 색 번호는 책 타임라인·썸네일 대체 카드와 같은 한 벌(thumb-fallback.mjs·book-model.js와 같은 표).
export const RECAP_EMOTION_TONES = Object.freeze({ 설렘: 1, 그리움: 2, 위로: 3, 벅참: 4, 고마움: 5, 즐거움: 6 });

export function recapLang(value) {
  return value === 'en' ? 'en' : 'ko';
}

// 화면에 그릴 장면 문구도 사전(ko·en)에서 고른다. 언어를 인자로 받으므로 화면 언어와 따로 놀 수 있다.
export function recapWord(lang, key, vars) {
  const dict = recapLang(lang) === 'en' ? en : ko;
  const template = Object.prototype.hasOwnProperty.call(dict, key)
    ? dict[key]
    : (Object.prototype.hasOwnProperty.call(ko, key) ? ko[key] : key);
  if (!vars) return String(template);
  return String(template).replace(/\{(\w+)\}/g, (whole, name) => (Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : whole));
}

// 순간 날짜('YYYY-MM-DD' 또는 'YYYY.MM.DD', 뒤에 시각이 붙어도 된다)만 읽는다. 없으면 ''.
export function recapMomentDay(moment) {
  const raw = String(moment?.date || moment?.createdAt || '').trim();
  const match = raw.match(/^(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})(?=$|[ T])/);
  if (!match) return '';
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return '';
  return `${match[1]}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function yearOf(now) {
  const date = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
  return date.getFullYear();
}

function sortedByDay(list) {
  const indexed = list.map((moment, index) => ({ moment, index, day: recapMomentDay(moment) }));
  indexed.sort((a, b) => {
    const dayA = a.day || '9999-99-99', dayB = b.day || '9999-99-99';
    if (dayA !== dayB) return dayA < dayB ? -1 : 1;
    const createdA = String(a.moment?.createdAt || ''), createdB = String(b.moment?.createdAt || '');
    if (createdA !== createdB) return createdA < createdB ? -1 : 1;
    return a.index - b.index;
  });
  return indexed;
}

// 기간에 맞는 순간만 고른다: 'year' = 올해(날짜의 연도가 year), 'all' = 전체.
export function recapMoments(tree, { period = 'all', year, now = new Date() } = {}) {
  const all = Array.isArray(tree?.moments) ? tree.moments.filter((moment) => moment && typeof moment === 'object') : [];
  if (period !== 'year') return all;
  const pickedYear = Number.isSafeInteger(year) ? year : yearOf(now);
  const prefix = `${pickedYear}-`;
  return all.filter((moment) => recapMomentDay(moment).startsWith(prefix));
}

// 순간의 '가수:' 꼬리표 값만 읽는다(같은 순간의 같은 가수는 한 번).
export function recapArtistsOf(moment) {
  const values = tagValues(moment?.keywords, 'artist');
  const out = [];
  const seen = new Set();
  for (const raw of values) {
    const name = String(raw ?? '').trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    out.push(name);
  }
  return out;
}

function momentTitleOf(moment) {
  const title = typeof moment?.title === 'string' ? moment.title.trim() : '';
  if (title) return title;
  const note = typeof moment?.note === 'string' ? moment.note : (typeof moment?.memo === 'string' ? moment.memo : '');
  const firstLine = note.split(/\r?\n/).map((line) => line.trim()).find(Boolean) || '';
  return firstLine;
}

function momentNoteOf(moment) {
  const note = typeof moment?.note === 'string' ? moment.note : (typeof moment?.memo === 'string' ? moment.memo : '');
  return note.trim();
}

export function recapEmotionTone(emotion) {
  const value = String(emotion ?? '').trim();
  if (!value) return 1;
  if (RECAP_EMOTION_TONES[value]) return RECAP_EMOTION_TONES[value];
  let hash = 0;
  for (const ch of value) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
  return (hash % 6) + 1;
}

function topArtistOf(moments) {
  const counts = new Map();
  let order = 0;
  for (const moment of moments) {
    for (const name of recapArtistsOf(moment)) {
      const entry = counts.get(name);
      if (entry) entry.count += 1;
      else counts.set(name, { name, count: 1, order: order++ });
    }
  }
  const ranked = [...counts.values()].sort((a, b) => (b.count - a.count) || (a.order - b.order));
  const top = ranked[0];
  return top ? { name: top.name, count: top.count } : null;
}

function topEmotionOf(moments) {
  const counts = new Map();
  let order = 0;
  for (const moment of moments) {
    const name = typeof moment?.emotion === 'string' ? moment.emotion.trim() : '';
    if (!name) continue;
    const entry = counts.get(name);
    if (entry) entry.count += 1;
    else counts.set(name, { name, count: 1, order: order++ });
  }
  const rankOf = (name) => { const at = EMOTIONS.indexOf(name); return at < 0 ? EMOTIONS.length : at; };
  const ranked = [...counts.values()].sort((a, b) => (b.count - a.count) || (rankOf(a.name) - rankOf(b.name)) || (a.order - b.order));
  const top = ranked[0];
  return top ? { name: top.name, count: top.count, tone: recapEmotionTone(top.name) } : null;
}

// 결산 장면 자료. 돌려주는 값에는 제목·가수·날짜·감정·수만 들어간다(주소·썸네일·사진 없음).
export function recapStats(tree, { period = 'all', year, now = new Date() } = {}) {
  const currentYear = yearOf(now);
  const pickedYear = Number.isSafeInteger(year) ? year : currentYear;
  const allMoments = Array.isArray(tree?.moments) ? tree.moments.filter((moment) => moment && typeof moment === 'object') : [];
  const moments = recapMoments(tree, { period, year: pickedYear, now });
  const ordered = sortedByDay(moments);
  const first = ordered[0]?.moment || null;
  const firstDay = ordered[0]?.day || '';
  const noteCandidate = ordered.find(({ moment }) => momentNoteOf(moment))?.moment || null;
  const rawName = tree ? displayTreeTitle(typeof tree.title === 'string' && tree.title.trim() ? tree.title : (typeof tree.subject === 'string' ? tree.subject : '')) : '';
  const displayName = String(rawName || '').trim();
  let yearLabel = String(pickedYear);
  if (period !== 'year') {
    const years = [];
    for (const moment of moments) {
      const day = recapMomentDay(moment);
      if (/^\d{4}-/.test(day)) years.push(Number(day.slice(0, 4)));
    }
    if (years.length) {
      const min = Math.min(...years), max = Math.max(...years);
      yearLabel = min === max ? String(max) : `${min}–${max}`;
    } else {
      yearLabel = String(currentYear);
    }
  }
  return {
    treeId: typeof tree?.id === 'string' ? tree.id : '',
    treeName: displayName,
    period: period === 'year' ? 'year' : 'all',
    year: pickedYear,
    yearLabel,
    momentCount: moments.length,
    totalCount: allMoments.length,
    topArtist: topArtistOf(moments),
    firstMoment: first ? { title: momentTitleOf(first), date: firstDay } : null,
    topEmotion: topEmotionOf(moments),
    noteMoment: noteCandidate ? { title: momentTitleOf(noteCandidate), note: momentNoteOf(noteCandidate) } : null
  };
}

const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function recapDateLabel(day, lang = 'ko') {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day || ''));
  if (!match) return '';
  const year = Number(match[1]), month = Number(match[2]), date = Number(match[3]);
  if (month < 1 || month > 12 || date < 1 || date > 31) return '';
  if (recapLang(lang) === 'en') return `${EN_MONTHS[month - 1]} ${date}, ${year}`;
  return `${year}년 ${month}월 ${date}일`;
}

// 영상·그래픽에 그릴 7장면의 글자. 장면 순서는 ①제목 ②담은 수 ③최다 가수 ④첫 순간 ⑤감정 ⑥나무 ⑦엔딩.
export function recapScenes(stats, lang = 'ko') {
  const L = recapLang(lang);
  const w = (key, vars) => recapWord(L, key, vars);
  const name = String(stats?.treeName || '').trim();
  const titleLine = name ? w('recap.scene.titleLine', { name }) : w('recap.scene.titleFallback');
  const count = Math.max(0, Number(stats?.momentCount) || 0);
  const unit = count === 1 ? w('recap.scene.countUnitOne') : w('recap.scene.countUnit');
  const artist = stats?.topArtist || null;
  const first = stats?.firstMoment || null;
  const emotion = stats?.topEmotion || null;
  const yearLabel = String(stats?.yearLabel || '');
  return [
    { id: 'title', kicker: w('recap.scene.coverKicker'), big: titleLine, unit: '', sub: yearLabel, tone: 1 },
    { id: 'count', kicker: w('recap.scene.countKicker'), big: String(count), unit, sub: '', tone: 1 },
    {
      id: 'artist', kicker: w('recap.scene.artistKicker'),
      big: artist ? artist.name : w('recap.scene.artistNone'),
      unit: '', sub: artist ? w('recap.scene.artistCount', { count: artist.count }) : '',
      tone: 1
    },
    {
      id: 'first', kicker: w('recap.scene.firstKicker'),
      big: first ? (first.title || w('recap.scene.untitled')) : w('recap.scene.firstNone'),
      unit: '', sub: first ? recapDateLabel(first.date, L) : '',
      tone: 2
    },
    {
      id: 'emotion', kicker: w('recap.scene.emotionKicker'),
      big: emotion ? emotion.name : w('recap.scene.emotionNone'),
      unit: '', sub: emotion ? w('recap.scene.emotionCount', { count: emotion.count }) : '',
      tone: emotion ? emotion.tone : 1
    },
    { id: 'tree', kicker: w('recap.scene.treeKicker'), big: titleLine, unit: '', sub: w('recap.scene.treeCaption'), tone: emotion ? emotion.tone : 1 },
    { id: 'ending', kicker: w('recap.scene.endingKicker'), big: titleLine, unit: '', sub: w('recap.scene.endingNote'), tone: emotion ? emotion.tone : 1 }
  ];
}

// 파일 이름: 트리 이름을 안전한 글자만 남겨 40자까지. 그래픽·영상 종류와 확장자를 붙인다.
const FILE_KINDS = {
  video: { ko: '결산영상', en: 'recap' },
  tree: { ko: '러브트리-나무', en: 'lovetree-tree' },
  title: { ko: '러브트리-순간제목', en: 'lovetree-moment-title' },
  note: { ko: '러브트리-한마디', en: 'lovetree-caption' },
  ending: { ko: '러브트리-엔딩', en: 'lovetree-ending' }
};

export function recapFileName(stats, kind, lang = 'ko', extension = 'png') {
  const rawName = String(stats?.treeName || '').trim() || '트리';
  const badChars = '\\/:*?"<>|';
  const safe = [...rawName].filter((ch) => !badChars.includes(ch) && ch.codePointAt(0) > 31).join('').replace(/\s+/g, ' ').trim().slice(0, 40) || '트리';
  const label = FILE_KINDS[kind]?.[recapLang(lang)] || FILE_KINDS[kind]?.ko || '러브트리';
  const ext = String(extension || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
  return `${safe}-${label}.${ext}`;
}

// 내 트리(서버 기록·쓰기 가능)에서만, 그리고 시험 스위치가 켜져 있을 때만 입구를 연다.
export function recapTrialAvailable({ source, owned, writable, tree, trial } = {}) {
  return trial === true && exportBlueprintAvailable({ source, owned, writable, tree });
}
