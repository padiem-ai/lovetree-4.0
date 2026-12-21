// #627 1단계: 꼬리표(재료)의 한 벌 규칙 — 종류·저장 형식·검사·제목 해석·재사용 제안.
// 꼬리표는 순간의 keywords 칸에 담는다. 도메인(public/v41/domain.mjs)과 서버(src/domain.js)가 정한
// 규칙은 '문자열 1~24자, 제어문자 없음, 중복 없음, 최대 20개'다 — 이 모듈은 그 규칙 안에서 종류를
// 구분해 담는 형식을 정하고, 읽기·쓰기·검사를 한 곳에 모은다. 서버는 바꾸지 않는다.
//
// 저장 형식: '종류:값' — 종류 표시는 짧게(콜론 포함 3~4자)라 값이 20~21자 남는다.
//   예) '노래:Super Shy' · '멤버:카리나' · '활동기:2024 여름' · '무대:인기가요 240524' · '감정:설렘'
// 종류 표시가 없는 기존 keywords('무대', '여행' 같은 평범한 낱말)는 그대로 읽힌다(뒤로 호환) —
// 종류 없는 꼬리표로 취급하며 데이터를 잃지 않는다.
// 종류 목록은 이 파일 한 곳에서 정의한다. 가수(그룹·솔로 가수)·노래·멤버·활동기·무대(방송·공연)·감정이 목록이고,
// 강의·요리 같은 다른 대상으로 넓힐 때는 TAG_KINDS에 한 줄만 더한다.
// '가수:' 표시도 3자라 값이 21자 남는다(노래·멤버·감정과 같고, 활동기 4자만 20자).

// 도메인·서버의 keywords 규칙과 같은 수(한 벌) — 이 두 값을 바꾸면 안 된다.
export const TAG_MAX_LENGTH = 24;
export const TAG_MAX_COUNT = 20;

export const TAG_KINDS = [
  { id: 'artist', label: '가수', prefix: '가수:' },
  { id: 'song', label: '노래', prefix: '노래:' },
  { id: 'member', label: '멤버', prefix: '멤버:' },
  { id: 'era', label: '활동기', prefix: '활동기:' },
  { id: 'stage', label: '무대', prefix: '무대:' },
  { id: 'emotion', label: '감정', prefix: '감정:' },
];

const kindById = new Map(TAG_KINDS.map((k) => [k.id, k]));
const kindByPrefix = new Map(TAG_KINDS.map((k) => [k.prefix, k]));
const kindPrefixes = TAG_KINDS.map((k) => k.prefix).sort((a, b) => b.length - a.length);

// 제어문자·양끝 공백을 벗긴 낱말(후보를 만들 때 쓴다 — 저장 검사는 normalizeTags가 서버 규칙 그대로 거른다).
const cleanText = (v) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();

// 종류가 정해진 꼬리표를 만든다. 24자를 넘거나 값이 비면 만들지 않는다(null) — 조용히 잘라 내지 않는다.
export function makeTag(kindId, value) {
  const kind = kindById.get(kindId);
  if (!kind) return null;
  const v = cleanText(value);
  if (!v) return null;
  const raw = kind.prefix + v;
  return raw.length <= TAG_MAX_LENGTH ? raw : null;
}

// 저장된 문자열을 읽는다. 종류 표시로 시작하면 그 종류의 꼬리표, 아니면 종류 없는(기존) 꼬리표다.
export function parseTag(raw) {
  const s = cleanText(raw);
  if (!s) return null;
  const prefix = kindPrefixes.find((p) => s.startsWith(p) && s.length > p.length);
  if (prefix) {
    const kind = kindByPrefix.get(prefix);
    return { kindId: kind.id, label: kind.label, value: s.slice(prefix.length), raw: s };
  }
  return { kindId: null, label: null, value: s, raw: s };
}

// 꼬리표 목록을 서버 규칙에 맞게 정리한다. 잃어버린 것은 이유와 함께 돌려준다(조용히 지나가지 않게).
export function normalizeTags(list) {
  const tags = [];
  const dropped = [];
  const seen = new Set();
  for (const item of Array.isArray(list) ? list : []) {
    const drop = (value, reason) => dropped.push({ value: String(value), reason });
    if (typeof item !== 'string') { drop(item, 'type'); continue; }
    if (/[\u0000-\u001f\u007f]/.test(item)) { drop(item, 'control'); continue; } // 서버가 거르는 제어문자
    const s = item.trim().replace(/\s+/g, ' ');
    if (!s) { drop(item, 'empty'); continue; }
    if (s.length > TAG_MAX_LENGTH) { drop(s, 'length'); continue; }
    const key = s.normalize('NFKC').toLowerCase();
    if (seen.has(key)) { drop(s, 'duplicate'); continue; }
    seen.add(key);
    tags.push(s);
  }
  if (tags.length > TAG_MAX_COUNT) {
    for (const v of tags.splice(TAG_MAX_COUNT)) dropped.push({ value: v, reason: 'count' });
  }
  return { tags, dropped };
}

// 꼬리표 목록에서 한 종류의 값만 뽑아 쓸 때(그래프 묶음 등 다음 단계용).
export function tagValues(tags, kindId) {
  return (Array.isArray(tags) ? tags : []).map(parseTag).filter((t) => t && t.kindId === kindId).map((t) => t.value);
}

// 표기 차이를 묶어 보는 열쇠(NFKC + 소문자 + 공백 한 칸 + 따옴표·마침표 제거) — 재사용 제안·중복 판정에 쓴다.
export function tagKey(text) {
  return cleanText(text).normalize('NFKC').toLowerCase().replace(/['’"“”.]/g, '').replace(/\s+/g, ' ').trim();
}

// ── 제목 해석(제안일 뿐이다 — 이 모듈은 저장하지 않는다) ──────────────────────────────

// 무대(방송·시상식·공연) 이름의 한 벌 목록. 별칭을 함께 적고, 꼬리표 값은 label로 통일한다.
const STAGE_LABELS = [
  { label: '인기가요', alias: ['인기가요', 'inkigayo', 'sbs inkigayo'] },
  { label: '뮤직뱅크', alias: ['뮤직뱅크', 'music bank'] },
  { label: '음악중심', alias: ['음악중심', 'music core', 'show! music core', 'show music core'] },
  { label: '엠카운트다운', alias: ['엠카운트다운', 'm countdown', 'mcountdown'] },
  { label: '쇼챔피언', alias: ['쇼챔피언', '쇼챔', 'show champion'] },
  { label: '더쇼', alias: ['더쇼', 'the show'] },
  { label: '팩트스타', alias: ['팩트스타', 'fact in star'] },
  { label: '가요대축제', alias: ['가요대축제'] },
  { label: '가요대제전', alias: ['가요대제전'] },
  { label: '가요대전', alias: ['가요대전'] },
  { label: 'MAMA', alias: ['mama awards', 'mama'] },
  // '멜뮤'는 실제 제목이 쓰는 줄임말이다(2026-12-05 수집: '반응 터진 멜뮤 아일릿').
  { label: '멜론뮤직어워드', alias: ['멜론뮤직어워드', '멜뮤', 'melon music awards', 'mma'] },
  { label: '골든디스크', alias: ['골든디스크', 'golden disc'] },
  { label: '서울가요대상', alias: ['서울가요대상'] },
  { label: '더팩트뮤직어워즈', alias: ['더팩트뮤직어워즈', 'the fact music awards'] },
  // 일본 방송·음악 프로그램(2026-12-04 제보): 방송 이름은 가수가 아니라 무대다.
  { label: 'FNS', alias: ['fns', 'fns歌謡祭', 'fns music festival'] },
  { label: '뮤직스테이션', alias: ['뮤직스테이션', '뮤직 스테이션', 'music station'] },
  { label: 'CDTV', alias: ['cdtv', 'cdtv live live'] },
  // KGMA(코리아 그랜드 뮤직 어워드) — 실제 제목에서 시상식 이름이 가수 후보로 잡혔다(2026-12-05 수집).
  { label: 'KGMA', alias: ['kgma', 'korea grand music awards'] },
  // #2988: '투어'·'콘서트'·'팬미팅' 같은 일반 낱말은 무대 이름이 아니다 — 구체 이름(음악중심·KGMA 등)만 무대로 낸다.
];

const STAGE_LABEL_KEYS = new Set(STAGE_LABELS.flatMap((s) => [s.label, ...s.alias].map((a) => tagKey(a))));

// 제목에서 흔히 잡동사니로 섞이는 표시 — 꼬리표 값에서 벗긴다.
const NOISE = /#shorts|쇼츠|\b4k\b|\b60fps\b|\b2160p\b|\b1080p\b|\b60p\b/gi;
const TAIL_MARKS = /\s*(M\/V|MV|Official (Music )?Video|Official MV|Performance Video|Dance Practice|Special Clip|Practice Video)\s*$/i;

// 곡명 뒤에 붙은 편집용 괄호는 곡명이 아니다('(Official Video)'·'(4K Remaster)'·'(Full Album)').
// 실제 제목에서 곡명이 24자를 넘어 '너무 길다'로만 남았다(2026-12-05 점검).
const EDIT_PAREN = /\(([^()]*)\)\s*$/;
const EDIT_PAREN_WORDS = /official|remaster|\bver\.?\b|lyrics|color coded|full album|가사|해석|\baudio\b|\bmv\b|m\/v|\bvideo\b/i;
function stripEditParens(value) {
  let s = String(value ?? '').trim();
  for (let i = 0; i < 3; i++) {
    const m = s.match(EDIT_PAREN);
    if (!m || !EDIT_PAREN_WORDS.test(m[1].trim())) break;
    s = s.slice(0, m.index).trim();
  }
  return s;
}

// '가수 - 곡명' 모양의 곡명 덩어리(붙임표 뒤, 구분선 앞). 가수 후보를 볼 때 이 안의 낱말은 곡명·그 표기다.
// 실제 제목에서 곡명('ZAP'·'Inside Out')과 그 한글 표기가 가수·멤버로 잡혔다(2026-12-05 수집).
function dashChunks(text) {
  const out = [];
  // 구분선은 앞뒤에 띄어쓰기가 있는 붙임표다('15-LOVE' 같은 붙인 낱말의 붙임표는 곡명 덩어리가 아니다).
  for (const m of String(text ?? '').matchAll(/(?<=\s)[-–—]\s+([^@|#]+?)(?=\s*@|\s*\||\s*$)/g)) {
    out.push([m.index + m[0].lastIndexOf(m[1]), m.index + m[0].length]);
  }
  return out;
}
const inChunks = (chunks, from, to) => chunks.some(([a, b]) => from >= a && to <= b);
// 낱말 바로 뒤(한글 곡명 괄호를 건너뛴 뒤)에만 꼬리 표시가 올 때 그 낱말은 곡명이다.
// 'BTS (방탄소년단) FIRE (불타오르네) Official MV'에서 BTS는 가수, FIRE는 곡명으로 가른다.
const SONG_TAIL_RIGHT_AFTER = /^\s*(?:\([^()]*\)\s*)?(?:M\/V|MV|Official (Music )?Video|Official MV|Performance Video|Dance Practice|Special Clip|Practice Video)\s*$/i;
const followsSongTail = (text, at) => SONG_TAIL_RIGHT_AFTER.test(String(text ?? '').slice(at));
// 곡명으로 오해하면 안 되는 흔한 한글 낱말(무대·영상 종류).
const KOREAN_NON_SONG = new Set(['무대', '직캠', '팬캠', '뮤직뱅크', '인기가요', '쇼', '공연', '하이라이트', '모음', '영상', '커버', '라이브', '퍼포먼스', '방송', '음악', '프로그램', '쇼츠', '티저', '인터뷰', '비하인드', '예능', '라디오']);
// 곡명 뒤에 붙는 일반 꼬리말 — 곡명에 섞지 않는다('마그네틱 챌린지' → '마그네틱', #2450 쇼츠).
const SONG_TAIL_GENERIC = new Set([
  '챌린지', 'challenge', '커버', 'cover', '라이브', 'live', '모음', '실황', '편집',
  '하이라이트', '공연', '무대', '콘서트', 'concert', '퍼포먼스', 'performance'
]);
function stripSongTailGeneric(value) {
  const words = String(value ?? '').trim().split(/\s+/).filter(Boolean);
  while (words.length > 1 && SONG_TAIL_GENERIC.has(tagKey(words.at(-1)))) words.pop();
  return words.join(' ');
}

// 해시태그에서 노래 후보를 뽑을 때 곡으로 치지 않는 일반 해시태그(#2450 쇼츠).
// 장르 단어(POP·K-POP 등)는 #2433의 거름과 같은 뜻으로 여기서도 빼고, 가수·무대 해시태그는 호출 쪽에서 거른다.
const HASHTAG_GENERIC = new Set([
  'shorts', '쇼츠', '직캠', '팬캠', 'fancam', '챌린지', 'challenge', '댄스', 'dance',
  'live', '라이브', 'mv', 'm/v', 'official', 'pop', 'k-pop', 'kpop', '케이팝', '팝',
  'music', '뮤직', 'video', '비디오', '뮤직비디오', 'song', '노래', '음악',
  'cover', '커버', 'concert', '콘서트', 'stage', '무대', '공연', '퍼포먼스', 'performance',
  '하이라이트', '모음', '영상', '편집', '실황', '클립', '안무', '연습', 'practice', 'choreography'
]);

// #2988: 가수·노래 후보에서 빼는 일반 낱말(영문 소문자)과 곡명이 되면 안 되는 값 판정.
const GENERIC_SONG_WORDS = new Set([
  'music', 'global', 'log', 'vlog', 'hot', 'live', 'stage', 'show', 'broadcast', 'song',
  'video', 'mv', 'm/v', 'official', 'shorts', 'challenge', 'kpop', 'k-pop', 'pop', 'cover',
  'concert', 'performance', 'practice', 'dance', 'choreography', 'fancam', 'fan cam', 'cam',
  '방송', '음악', '무대', '공연', '라이브', '영상', '프로그램', '하이라이트', '모음', '직캠', '팬캠', '쇼츠',
  '투어', '월드투어', 'tour', 'world tour', '팬미팅', 'fanmeeting', 'fan meeting'
]);
const NON_SONG_FOLDED = new Set([...HASHTAG_GENERIC, ...KOREAN_NON_SONG, ...SONG_TAIL_GENERIC, ...GENERIC_SONG_WORDS].map((w) => tagKey(w)));
const isGenericSongName = (value) => {
  const s = cleanText(value);
  if (!s) return true;
  const key = tagKey(s);
  if (NON_SONG_FOLDED.has(key)) return true;
  // #2988: 해시태그 코너 이름([#최애직캠]·#shorts 등)은 노래 이름이 아니다.
  if (/(?:직캠|팬캠|원픽캠|fancam|fan\s*cam|shorts|쇼츠)/i.test(s)) return true;
  if (STAGE_LABEL_KEYS.has(key) || stageOfToken(s)) return true;
  return false;
};

// 제목의 해시태그 중 노래 후보 첫 번째를 돌려준다(없으면 빈 값).
// 소문자만으로 된 영문 해시태그(#aespa 같은 가수 이름)는 단정하지 않는다 — 이미 쓴 노래 태그의 재사용과
// 사이트 노래 태그 후보가 맞는 경우를 맡기고, 여기서는 대문자·한글 해시태그만 본다.
// 한글 해시태그 양옆에 가수 해시태그가 붙으면 한글 쪽은 가수 이름 표기로 본다('#아일릿 #ILLIT'·'#ILLIT #아일릿').
function hashtagSongValue(t, skipKeys, titleArtistKeys = new Set()) {
  const text = String(t ?? '');
  const plainFolded = ' ' + tagKey(text.replace(/#[^\s#]+/g, ' ')).replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';
  // #2988: 해시태그는 낱말 글자만 본다 — '…'·문장부호 뒤 글자까지 해시태그 이름으로 삼키지 않는다('#shorts…현진' → 'shorts').
  const tags = [...text.matchAll(/#([\p{L}\p{N}_/'’&-]+)/gu)]
    .map((m) => {
      const value = cleanText(m[1]).replace(/^[^A-Za-z0-9가-힣]+/, '').replace(/[^A-Za-z0-9가-힣&'’-]+$/, '');
      return { value, folded: tagKey(value), index: m.index, end: m.index + m[0].length };
    })
    .filter((x) => x.value);
  for (let i = 0; i < tags.length; i++) {
    const tag = tags[i];
    if (tag.value.length < 2 || tag.value.length > TAG_MAX_LENGTH) continue;
    if (!/[A-Za-z가-힣]/.test(tag.value)) continue;
    if (HASHTAG_GENERIC.has(tag.folded) || skipKeys.has(tag.folded)) continue;
    if (stageOfToken(tag.value) || findStage('#' + tag.value) || isGenericSongName(tag.value)) continue;
    if (/^[a-z][a-z0-9&'’-]*$/.test(tag.value)) continue;
    if (/[가-힣]/.test(tag.value)) {
      const next = tags[i + 1];
      const prev = tags[i - 1];
      if (next && /^\s*$/.test(text.slice(tag.end, next.index)) && skipKeys.has(next.folded)) continue;
      if (prev && /^\s*$/.test(text.slice(prev.end, tag.index)) && skipKeys.has(prev.folded)) continue;
    }
    // 바로 뒤 해시태그가 제목 본문에도 가수로 나온 단어면 이쪽도 가수 이름 해시태그로 본다('#Billlie #EUNOIA' — 본문에 EUNOIA).
    const after = tags[i + 1];
    if (after && /^\s*$/.test(text.slice(tag.end, after.index)) && titleArtistKeys.has(after.folded)
      && plainFolded.includes(' ' + after.folded + ' ')) continue;
    return tag.value;
  }
  return '';
}
// 직캠 표시는 노래 제목 뒤에 붙는 대상이 아니라 찍은 대상의 표시라 값에서 벗긴다.
const CAM_MARKS = /\s*(세로직캠|가로직캠|직캠|팬캠|fancam|fan cam)\s*$/gi;

// 따옴표 묶음(노래 제목이 가장 흔히 쓰는 모양). 낱말 속 어퍼스트로피에서 일찍 닫히지 않게 본다:
// 'Girls' Capitalism'·'don't care'처럼 안쪽에 따옴표가 또 있으면 다음 따옴표까지 잇는다(2026-12-05 점검).
function quotedSpans(t) {
  const text = String(t ?? '');
  const spans = [];
  const re = /['‘“"]([^'’“”"]{1,60})['’”"]/g;
  let m;
  while ((m = re.exec(text))) {
    const start = m.index;
    let end = re.lastIndex;
    let innerEnd = end - 1; // 닫는 따옴표 앞까지
    for (let guard = 0; guard < 3; guard++) {
      const tail = text.slice(end);
      // 닫는 따옴표 바로 뒤가 글자면 그건 낱말 속 표시다('don't') — 다음 따옴표까지 잇는다.
      // 뒤가 '대문자로 시작하는 낱말'이고 따옴표가 더 있으면 그쪽이 진짜 끝이다('Girls' Capitalism').
      // 낱말 속 표시 뒤에 곱은 글자(𝘵 같은 수학 문자)가 와도 글자로 본다 — 서로게이트 한 쌍을 풀어 읽는다.
      const code = text.codePointAt(end);
      const nextChar = code === undefined ? '' : String.fromCodePoint(code);
      const joinNext = /[\p{L}\p{N}]/u.test(nextChar) || /^\s+[A-Z]/.test(tail);
      if (!joinNext) break;
      const nextAt = tail.search(/['’”"]/);
      if (nextAt < 0) {
        // 닫는 따옴표가 아예 없는 제목('Cause I don't care) — 따옴표 바로 뒤가 글자면 곡명은 경계까지다.
        if (/[\p{L}\p{N}]/u.test(nextChar)) {
          const stop = text.slice(end).search(/[|@#]/);
          end = stop < 0 ? text.length : end + stop;
          innerEnd = end;
        }
        break;
      }
      end += nextAt + 1;
      innerEnd = end - 1;
    }
    spans.push({ index: start, end, inner: text.slice(start + 1, innerEnd) });
    re.lastIndex = end;
  }
  return spans;
}
const QUOTED = /['‘“"]([^'’“”"]{1,60})['’”"]/; // 모양 확인용(값은 quotedSpans가 정한다)

// 따옴표 안을 자리수 그대로 빈칸으로 바꾼 제목 — 이름 후보를 볼 때 쓴다.
function blankQuoted(t) {
  const text = String(t ?? '');
  let out = '';
  let at = 0;
  for (const span of quotedSpans(text)) {
    out += text.slice(at, span.index) + ' '.repeat(span.end - span.index);
    at = span.end;
  }
  return out + text.slice(at);
}

// 6자리(YYMMDD)·8자리(YYYYMMDD) 날짜 — 노래 덩어리에 섞인 날짜를 걸러 낼 때 쓴다(무대 꼬리표 값에는
// 날짜를 붙이지 않는다 — 2차 규칙: 무대는 방송 이름만 남긴다).
const DATE6 = /(?<!\d)(\d{6})(?!\d)/;
const DATE8 = /(?<!\d)(\d{8})(?!\d)/;

// 단어 경계가 있는 부분 일치 — 'MAMA'가 'MAMAMOO' 안에서 잘못 걸리지 않게 한다.
const containsWord = (hay, needle) => {
  if (!needle) return false;
  let at = hay.indexOf(needle);
  while (at !== -1) {
    const after = hay.charAt(at + needle.length);
    if (!after || !/[a-z0-9가-힣]/.test(after)) return true;
    at = hay.indexOf(needle, at + 1);
  }
  return false;
};

const foldTitle = (t) => ' ' + tagKey(t) + ' ';

// ── 가수 후보(#627 2차) ─────────────────────────────────────────────────────────────
// 가수는 영문 표기로 통일한다(영문+한글이 같이 나오면 영문만 남기고 한글은 버린다 — 같은 그룹에
// 꼬리표 두 개가 생기지 않게). 두 모양만 본다: '영문(한글)' 괄호 꼬꼬와, 홀로 선 대문자 영문 이름.
// 멤버 이름·방송국·무대 이름까지 가수로 잘못 부르지 않게 걸러 낸다. 불확실하면 제안하지 않는다.

// 가수 후보에서 걸러 낸 낱말(대문자로 비교한다): 방송국·무대·잡동사니 표시.
const ARTIST_NOISE = new Set([
  'EP', 'MV', 'OFFICIAL', 'VIDEO', 'PERFORMANCE', 'DANCE', 'PRACTICE', 'SPECIAL', 'CLIP', 'STAGE',
  'SHORTS', 'AWARD', 'AWARDS', 'KBS', 'MBC', 'SBS', 'MNET', 'JTBC', 'THE', 'AND', 'OF',
  'COUNTDOWN', 'CHAMPION', 'BANK', 'CORE', 'FANCAM', 'CAM', 'VER', 'CHAN', 'M', 'V',
  'CHOREOGRAPHY', 'CHOREO', // 무용·연습 영상 채널 이름 — 가수가 아니다(AI 고객 회차 지적)
  // #2988: 제목에 흔히 섞이는 일반 낱말·방송 표시 — 가수 이름이 아니다.
  'MUSIC', 'GLOBAL', 'LOG', 'VLOG', 'HOT', 'LIVE', 'SHOW', 'SONG', 'BROADCAST', 'NEWS',
  'INTERVIEW', 'BEHIND', 'TEASER', 'MUSICBANK', 'MCOUNTDOWN', 'INKIGAYO', 'CHAMPION', 'CORE'
]);

// #2988: 제목 규칙에서 가수 후보로 확정하는 잘 알려진 가수 목록(표시 이름과 영문 별칭).
// 제목에 우연히 선 대문자 낱말(BOOMPALA·EUNOIA·MUSIC 같은 것)을 가수로 제안하지 않기 위한 기준이다.
// 이미 계정에 쓴 꼬리표(재사용)는 이 목록과 무관하게 먼저 제안된다.
const KNOWN_ARTIST_ROWS = [
  ['LE SSERAFIM', ['LE SSERAFIM']],
  ['Stray Kids', ['Stray Kids', 'StrayKids']],
  ['NewJeans', ['NewJeans', 'New Jeans']],
  ['BTS', ['BTS']],
  ['BLACKPINK', ['BLACKPINK']],
  ['TWICE', ['TWICE']],
  ['IVE', ['IVE']],
  ['aespa', ['aespa']],
  ['ILLIT', ['ILLIT']],
  ['RIIZE', ['RIIZE']],
  ['RESCENE', ['RESCENE']],
  ['Hearts2Hearts', ['Hearts2Hearts']],
  ['H1-KEY', ['H1-KEY']],
  ['Billlie', ['Billlie']],
  ['tripleS', ['tripleS']],
  ['NMIXX', ['NMIXX']],
  ['ITZY', ['ITZY']],
  ['ATEEZ', ['ATEEZ']],
  ['SEVENTEEN', ['SEVENTEEN']],
  ['ENHYPEN', ['ENHYPEN']],
  ['EXO', ['EXO']],
  ['SHINee', ['SHINee']],
  ['Red Velvet', ['Red Velvet']],
  ['MAMAMOO', ['MAMAMOO']],
  ['BABYMONSTER', ['BABYMONSTER']],
  ['AKMU', ['AKMU']],
  ['IU', ['IU']],
  ['TAEYEON', ['TAEYEON']],
  ['ZICO', ['ZICO']],
  ['PSY', ['PSY']],
  ['HWASA', ['HWASA']],
  ['CHUNGHA', ['CHUNGHA']],
  ['SUNMI', ['SUNMI']],
  ['KATSEYE', ['KATSEYE']],
  ['CORTIS', ['CORTIS']],
  ['NCT', ['NCT']],
  ['NCT 127', ['NCT 127']],
  ['NCT DREAM', ['NCT DREAM']],
  ['THE BOYZ', ['THE BOYZ']],
  ['OH MY GIRL', ['OH MY GIRL']],
  ['Apink', ['Apink']],
  ['T-ara', ['T-ara']],
  ["Girls' Generation", ["Girls' Generation"]],
  ['Kep1er', ['Kep1er']],
  ['ZEROBASEONE', ['ZEROBASEONE']],
  ['BOYNEXTDOOR', ['BOYNEXTDOOR']],
  ['TWS', ['TWS']]
];
const KNOWN_ARTIST_ALIASES = new Map();
for (const [canonical, aliases] of KNOWN_ARTIST_ROWS) {
  for (const alias of aliases) {
    const key = tagKey(alias);
    // 전부 대문자 표기(IVE·TWICE·BTS 같은)는 제목에서도 대문자일 때만 알아본다 — 'ive'·'twice' 같은 보통 영문과 섞이지 않게.
    const upperOnly = /^[A-Z0-9&'’ \-]+$/.test(alias) && /[A-Z]/.test(alias);
    if (key && !KNOWN_ARTIST_ALIASES.has(key)) KNOWN_ARTIST_ALIASES.set(key, { canonical, upperOnly });
  }
}
const KNOWN_ARTIST_KEYS = new Set(KNOWN_ARTIST_ALIASES.keys());
export function isKnownArtistName(value) {
  const key = tagKey(value);
  return !!key && KNOWN_ARTIST_KEYS.has(key);
}

// #2988: 잘 알려진 그룹 멤버 이름. 멤버 이름을 노래(Song · LISA)로 권하지 않고,
// 제목 규칙이 멤버 이름을 가수(Artist · HARUNA)로 올리려 하면 멤버(Member) 종류로 돌린다.
const KNOWN_MEMBER_ROWS = [
  ['LISA', ['LISA']], ['JENNIE', ['JENNIE']], ['JISOO', ['JISOO']], ['ROSÉ', ['ROSÉ', 'ROSIE']],
  ['HARUNA', ['HARUNA']], ['SUHYEON', ['SUHYEON']], ['HARAM', ['HARAM']], ['TSUKI', ['TSUKI']],
  ['SHEON', ['SHEON']], ['SIYOON', ['SIYOON']], ['MOON SUA', ['MOON SUA', 'SUA']],
  ['FELIX', ['FELIX']], ['HYUNJIN', ['HYUNJIN']], ['SEUNGMIN', ['SEUNGMIN']], ['CHANGBIN', ['CHANGBIN']],
  ['LEE KNOW', ['LEE KNOW']], ['BANG CHAN', ['BANG CHAN']], ['I.N', ['I.N']],
  ['MINJI', ['MINJI']], ['HANNI', ['HANNI']], ['DANIELLE', ['DANIELLE']], ['HAERIN', ['HAERIN']], ['HYEIN', ['HYEIN']],
  ['KARINA', ['KARINA']], ['GISELLE', ['GISELLE']], ['WINTER', ['WINTER']], ['NINGNING', ['NINGNING']],
  ['YUJIN', ['YUJIN']], ['GAEUL', ['GAEUL']], ['WONYOUNG', ['WONYOUNG']], ['LEESEO', ['LEESEO']],
  ['SAKURA', ['SAKURA']], ['CHAEWON', ['CHAEWON']], ['YUNJIN', ['YUNJIN']], ['KAZUHA', ['KAZUHA']], ['EUNCHAE', ['EUNCHAE']],
  ['MINJU', ['MINJU']], ['MOKA', ['MOKA']], ['WONHEE', ['WONHEE']], ['IROHA', ['IROHA']],
  ['SHOTARO', ['SHOTARO']], ['EUNSEOK', ['EUNSEOK']], ['SUNGCHAN', ['SUNGCHAN']], ['WONBIN', ['WONBIN']], ['SOHEE', ['SOHEE']], ['ANTON', ['ANTON']]
];
const KNOWN_MEMBER_ALIASES = new Map();
for (const [canonical, aliases] of KNOWN_MEMBER_ROWS) {
  for (const alias of aliases) {
    const key = tagKey(alias);
    const upperOnly = /^[A-Z0-9&'’ .-]+$/.test(alias) && /[A-Z]/.test(alias);
    if (key && !KNOWN_MEMBER_ALIASES.has(key)) KNOWN_MEMBER_ALIASES.set(key, { canonical, upperOnly });
  }
}
const KNOWN_MEMBER_KEYS = new Set(KNOWN_MEMBER_ALIASES.keys());
export function isKnownMemberName(value) {
  const key = tagKey(value);
  if (!key || !KNOWN_MEMBER_KEYS.has(key)) return false;
  const info = KNOWN_MEMBER_ALIASES.get(key);
  const raw = String(value ?? '').trim();
  return !info.upperOnly || /^[A-Z0-9&'’ .-]+$/.test(raw);
}

// #935: 칩 집계에서만 거르는 채널 이름 판정 — 저장된 꼬리표는 고치지 않는다.
// 'XX Choreography'·'XX Official'처럼 채널 표시가 붙으면 가수가 아니라 칩에서 뺀다.
// 방송국·무대 낱말(EP·THE 등)까지 걸으면 진짜 가수가 빠질 수 있어 채널 표시만 좁게 본다.
const CHANNEL_WORDS = new Set(['CHOREOGRAPHY', 'CHOREO', 'OFFICIAL', 'CHANNEL', '직캠', '팬캠', 'FANCAM']);
export function isChannelLikeArtist(value) {
  const name = String(value ?? '').trim();
  if (!name) return true;
  return name.split(/[\s()\[\]{}·|/]+/).some((word) => CHANNEL_WORDS.has(word.toUpperCase()));
}

// 낱말이 온전히 대문자 영문(가운데 숫자·& 허용)인지 — 적어도 글자 2개. 한 낱말짜리 대문자(M 같은)도
// 잡동사니 걸름에서 같이 본다.
const isCapsName = (w) => /^[A-Z][A-Z0-9&'’-]*$/.test(w) && (w.replace(/[^A-Z]/g, '').length >= 2);
const isCapsish = (w) => /^[A-Z]$/.test(w) || isCapsName(w);

// 글자로 시작해 가운데에 숫자가 박힌 영문 이름(Hearts2Hearts 같은 모양) — 짧은 표기(RUN2U)는 제외.
// 숫자 뒤에 대문자가 이어져야 이름 꼴이다. 'Shorts10'·'Shorts14'처럼 숫자로 끝나는 낱말은 편집 표시다.
const isDigitName = (w) => w.length >= 6 && /^[A-Za-z][A-Za-z0-9]*\d[A-Za-z0-9]*[A-Z][A-Za-z0-9]*$/.test(w) && w.replace(/[^A-Za-z]/g, '').length >= 4;

// 낱말 바로 뒤에 편집 말(무대·직캠 등)이 오면 그 낱말은 무대 코너 이름이지 가수가 아니다.
// 실제 제목 '음악중심 STYLE 무대'와 '[MTN 직캠]'에서 STYLE·MTN이 가수로 잡혔다(2026-12-05 수집).
const EDIT_WORD_AFTER = /^\s*(?:무대|직캠|팬캠|원픽캠|직찍|코너|댓글|모음|영상|라이브|인터뷰|비하인드)/;
const followedByEditWord = (text, at) => EDIT_WORD_AFTER.test(String(text ?? '').slice(at));

// 낱말 바로 뒤에 화질 표시가 오면 그 낱말은 곡명이다('하츠투하츠 RUDE! 4K 직캠').
// '가수 Fancam'처럼 뒤에 오는 직캠 크레딧은 가수 이름을 지우지 않도록 여기서 보지 않는다.
const CAM_TAIL_AFTER = /^\s*(?:\d+K|\d+p|\d+fps)\b/i;
const followedByCamTail = (text, at) => CAM_TAIL_AFTER.test(String(text ?? '').slice(at));

// #2988: 이름 낱말은 온전한 토큰일 때만 본다 — @·_·.(날짜 구분)이나 한글에 붙은 조각을 중간에서 자르지 않는다.
const nameTokens = (t) => [...String(t ?? '').matchAll(/[A-Za-z0-9&'’-]+/g)].map((m) => ({ w: m[0], i: m.index, end: m.index + m[0].length }));
const NAME_EDGE_BAD = /[A-Za-z0-9@_.]/;
function isWholeNameToken(t, i, end) {
  const before = t.charAt(i - 1);
  const after = t.charAt(end);
  if (before && NAME_EDGE_BAD.test(before)) return false;
  if (after && NAME_EDGE_BAD.test(after)) return false;
  if (before && /[가-힣]/.test(before)) return false;
  if (after && /[가-힣]/.test(after)) return false;
  return true;
}
function knownArtistPhrase(tokens, s, e, t = '') {
  const phrase = tokens.slice(s, e + 1).map((tk) => tk.w).join(' ');
  const info = KNOWN_ARTIST_ALIASES.get(tagKey(phrase));
  if (!info) return '';
  if (info.upperOnly && !/^[A-Z0-9&'’-]+(?:\s+[A-Z0-9&'’-]+)*$/.test(phrase)) return '';
  // #2988: 해시태그 가수(#straykids)는 알려진 가수 이름 표기로 맞춘다(Stray Kids).
  if (t && t.charAt(tokens[s].i - 1) === '#') return info.canonical;
  return phrase;
}
// 여러 낱말 가수 이름(LE SSERAFIM·Stray Kids·NewJeans)을 토큰 사이 공백만 둔 한 덩어리로 찾는다.
function knownArtistsFromWords(t, tokens, inParens, chunks) {
  const out = [];
  const consumed = new Set();
  const usable = tokens.map((tk) => !inParens(tk) && !inChunks(chunks, tk.i, tk.end) && isWholeNameToken(t, tk.i, tk.end));
  for (let k = 0; k < tokens.length; k++) {
    if (!usable[k]) continue;
    const phrase3 = k + 2 < tokens.length && usable[k + 1] && usable[k + 2]
      && /^\s*$/.test(t.slice(tokens[k].end, tokens[k + 1].i)) && /^\s*$/.test(t.slice(tokens[k + 1].end, tokens[k + 2].i))
      ? knownArtistPhrase(tokens, k, k + 2, t) : '';
    if (phrase3) {
      out.push(phrase3);
      for (let j = k; j < k + 3; j++) consumed.add(tokens[j]);
      k += 2;
      continue;
    }
    if (k + 1 < tokens.length && usable[k + 1] && /^\s*$/.test(t.slice(tokens[k].end, tokens[k + 1].i))) {
      const phrase2 = knownArtistPhrase(tokens, k, k + 1, t);
      if (phrase2) {
        out.push(phrase2);
        consumed.add(tokens[k]); consumed.add(tokens[k + 1]);
        k += 1;
        continue;
      }
    }
    const phrase1 = knownArtistPhrase(tokens, k, k, t);
    if (phrase1) { out.push(phrase1); consumed.add(tokens[k]); }
  }
  return { out, consumed };
}

// 위치 at 바로 앞(공백만 사이에 둔) 대문자 영문 낱말 이음을 거꾸로 모은다 — 꼬꼬 짝('RESCENE ZENA (리센느 제나)')
// 과 따옴표 노래 제목 앞 모양('STRAY KIDS "특"')을 볼 때 쓴다. 괄호 안 낱말·잡동사니·무대 이름은 이음에서 뺀다.
function capsRunBefore(t, at) {
  const ranges = [...t.matchAll(/\([^()]*\)/g)].map((m) => [m.index, m.index + m[0].length]);
  const inParens = (i) => ranges.some(([a, b]) => i >= a && i < b);
  const tokens = nameTokens(t);
  // 따옴표에 붙은 낱말은 곡명이다('H1-KEY YEL ‘Unbelievable’'에서 Unbelievable을 멤버로 읽지 않는다).
  const quotedAt = (i) => /['‘’“”"]/.test(t.charAt(i));
  const capsish = (tk) => isCapsish(tk.w.toUpperCase()) && !ARTIST_NOISE.has(tk.w.toUpperCase()) && !stageOfToken(tk.w)
    && isWholeNameToken(t, tk.i, tk.end) && !quotedAt(tk.i - 1) && !quotedAt(tk.end);
  // 이음의 끝은 '공백 사이에 있고 이름 꼴인' 마지막 낱말이다. 곡명 따옴표에 붙은 낱말은 건너뛰고 그 앞을 본다.
  let e = -1;
  for (let k = tokens.length - 1; k >= 0; k--) {
    if (tokens[k].i < at && /^\s*$/.test(t.slice(tokens[k].end, at)) && capsish(tokens[k])) { e = k; break; }
  }
  if (e < 0 || inParens(tokens[e].i)) return [];
  let s = e;
  while (s - 1 >= 0 && !inParens(tokens[s - 1].i) && /^\s*$/.test(t.slice(tokens[s - 1].end, tokens[s].i)) && capsish(tokens[s - 1])) s--;
  const run = tokens.slice(s, e + 1).map((tk) => tk.w);
  // 여러 낱말로 된 잘 알려진 가수 이름은 꼬꼬 짝의 '앞 낱말'로 쪼개지 않는다 — 통째로 가수 후보 하나다.
  if (KNOWN_ARTIST_KEYS.has(tagKey(run.join(' ')))) return [];
  return run;
}

// 괄호 안팎이 영문·한글로 갈라진 꼬꼬에서 가수 이름을 찾는다. 영문이 괄호 밖이든 안이든 영문 쪽을 쓴다.
//   'RESCENE(리센느)' → RESCENE · '뉴진스 (NewJeans)' → NewJeans · '르세라핌(LE SSERAFIM)' → LE SSERAFIM
// 한글 괄호 앞에 대문자 이음이 붙으면 낱말 수가 꼬꼬 안 한글 낱말 수와 같을 때만(두 낱말까지) 첫 낱말을
// 가수로 고른다('RESCENE ZENA (리센느 제나)' → RESCENE — ZENA는 membersFromParens가 멤버로 찾는다).
// 수가 다르면 어디까지가 그룹 이름인지 알 수 없어 제안하지 않는다(틀린 제안보다 안 하는 게 낫다).
function artistFromParens(t, original = t) {
  const out = [];
  const chunks = dashChunks(t);
  for (const m of t.matchAll(/\(([^()]*)\)/g)) {
    const inner = m[1].trim();
    if (!inner) continue;
    if (inChunks(chunks, m.index, m.index + m[0].length)) continue; // '가수 - 곡명 (한글 표기)'의 곡명 표기
    const latinOf = (s) => (/^[A-Za-z][A-Za-z0-9 .&+'’-]*$/.test(s) ? s.trim() : '');
    let name = '';
    if (/[가-힣]/.test(inner)) { // '영문(한글)' — 영문은 괄호 밖, 낱말 수가 맞는 꼬꼬 짝만
      const koWords = inner.match(/[가-힣]+/g) || [];
      // 괄호가 곡명의 한글 표기이고 바로 뒤에 'Official MV' 같은 꼬리가 붙으면 앞 낱말도 곡명이다.
      if (followsSongTail(t, m.index + m[0].length)) continue;
      const run = capsRunBefore(t, m.index);
      if (run.length >= 1 && run.length === koWords.length && run.length <= 2) name = run[0];
    } else if (!/[가-힣]/.test(inner) && /(?:^|[^A-Za-z0-9])[가-힣]\s*$/.test(t.slice(0, m.index))) {
      // '한글(영문)'. 다만 괄호 바로 앞 한국어가 직캠 표시로 끝나면('라이즈 직캠 (RIIZE Choreography)')
      // 괄호는 찍은 곳(채널) 크레딧이다 — 가수로 읽지 않는다(틀린 제안보다 안 하는 게 낫다).
      const lastKo = (t.slice(0, m.index).match(/[가-힣]+/g) || []).slice(-1)[0] ?? '';
      // #2988: 괄호가 곡명의 영문 표기이고 바로 뒤에 'MV' 같은 꼬리가 붙으면 가수 이름이 아니다
      // ('BTS 작은 것들을 위한 시 (Boy With Luv) MV'의 Boy With Luv는 곡명).
      // 따옴표 곡명은 blankQuoted로 빈칸이 된 rest가 아니라 원래 제목으로 본다('뉴진스 (NewJeans) ‘Super Shy’ Official MV').
      if (followsSongTail(original, m.index + m[0].length)) continue;
      if (!/(?:직캠|팬캠)$/.test(lastKo)) name = latinOf(inner);
    }
    if (!name || looksLikeCamCredit(name) || stageOfToken(name) || hasYearSuffix(name)) continue;
    out.push(name);
  }
  return out;
}

// 이름 후보에 직캠 크레딧·잡동사니가 섞였으면 가수 이름이 아니다.
function looksLikeCamCredit(name) {
  const words = name.split(/\s+/);
  if (words.length > 4) return true;
  return words.some((w) => ARTIST_NOISE.has(w.toUpperCase()) || /직캠|팬캠|fancam/i.test(w));
}

// 괄호를 덜어 낸 제목에서 홀로 선 가수 이름(모두 대문자, 또는 Hearts2Hearts 모양)을 찾는다.
// parens: 괄호 구간의 [시작, 끝] 목록 — 괄호 안의 낱말(직캠 크레딧 등)은 이름 후보에서 뺀다.
// 대문자 낱말이 연달아 오면(STRAY KIDS·RESCENE ZENA) 어디까지가 이름인지 사전 없이는 알 수 없어
// 제안하지 않는다. 다만 두 낱말 이음 바로 뒤에 한글 괄호 표기가 붙으면('RESCENE ZENA (리센느 제나)')
// 첫 낱말은 그룹 이름이다 — 첫 낱말만 가수로 제안한다(멤버는 membersFromParens가 꼬꼬 짝의 낱말 수가
// 맞을 때 찾는다). 세 낱말 이상 이음(STRAY KIDS FELIX 같은 모양)은 그대로 제안하지 않는다.
function artistFromWords(t, parens = [], original = t) {
  const inParens = (tok) => parens.some(([a, b]) => tok.i >= a && tok.end <= b);
  const chunks = dashChunks(t);
  const tokens = nameTokens(t);
  // #2988: 잘 알려진 가수 이름만 이름으로 확정한다(재사용 꼬리표·괄호 병기 같은 확실한 모양은 다른 규칙이 맡는다).
  return knownArtistsFromWords(t, tokens, inParens, chunks).out;
}

// 꼬꼬 짝(한글 괄호 ↔ 바로 앞 대문자 이음)에서 멤버를 찾는다(#627 2단계 — 그래프 보기에서 가수와 멤버는
// 다른 큰 점이다). 'RESCENE ZENA (리센느 제나)': 바로 앞 대문자 낱말 2와 괄호 안 한글 낱말 2가 같으면
// 낱말끼리 짝이고 첫 낱말은 그룹(가수), 다음 낱말은 개인(멤버)다. 한 낱말 뒤에 '그룹 멤버' 한글 괄호가
// 붙으면('ZENA (리센느 제나)') 그 낱말은 멤버다. 수가 다르면('RESCENE ZENA (리센느)') 그룹 이름이 한
// 낱말일 수도 두 낱말일 수도 있어 멤버를 추측하지 않는다(틀린 제안보다 안 하는 게 낫다).
function membersFromParens(t) {
  const out = [];
  const chunks = dashChunks(t);
  for (const m of t.matchAll(/\(([^()]*)\)/g)) {
    const inner = m[1].trim();
    if (!/[가-힣]/.test(inner)) continue;
    if (inChunks(chunks, m.index, m.index + m[0].length)) continue; // '가수 - 곡명 (한글 표기)'의 곡명 표기
    const koWords = inner.match(/[가-힣]+/g) || [];
    if (koWords.length < 2) continue;
    const run = capsRunBefore(t, m.index);
    if (run.length === 2 && koWords.length === 2) out.push(run[1]);
    else if (run.length === 1) out.push(run[0]);
  }
  return out;
}

// 직캠·원픽캠·fancam 문맥의 '가수 멤버' 두 낱말 — 가수가 이미 확실할 때(재사용·꼬꼬 짝으로 가수로 골라졌을
// 때)만 그다음 대문자 낱말을 멤버로 제안한다. 세 낱말 이상이면(STRAY KIDS FELIX 같은 모양) 어디까지가
// 그룹 이름인지 알 수 없어 제안하지 않는다.
function membersFromCamRun(rest, parens, artistKeys) {
  if (!/직캠|원픽캠|팬캠|fancam|fan\s*cam/i.test(rest)) return [];
  const inParens = (tok) => parens.some(([a, b]) => tok.i >= a && tok.end <= b);
  const out = [];
  const tokens = nameTokens(rest);
  const gapIsSpace = (a, b) => /^\s*$/.test(rest.slice(a.end, b.i));
  const capsish = (tok) => tok && isCapsish(tok.w.toUpperCase()) && !ARTIST_NOISE.has(tok.w.toUpperCase()) && !stageOfToken(tok.w);
  for (let k = 1; k < tokens.length; k++) {
    const prev = tokens[k - 1], tok = tokens[k];
    if (inParens(prev) || inParens(tok)) continue;
    if (!isWholeNameToken(rest, prev.i, prev.end) || !isWholeNameToken(rest, tok.i, tok.end)) continue;
    if (!gapIsSpace(prev, tok)) continue;
    if (!capsish(prev) || !capsish(tok)) continue;
    if (isKnownArtistName(prev.w + ' ' + tok.w)) continue; // 여러 낱말 가수 이름의 뒤 낱말은 멤버가 아니다
    const next = tokens[k + 1];
    if (next && !inParens(next) && gapIsSpace(tok, next) && capsish(next)) continue; // 세 낱말 이음 — 불확실
    const before = tokens[k - 2];
    if (before && !inParens(before) && gapIsSpace(before, prev) && capsish(before)) continue; // 이음의 중간 — 불확실
    if (artistKeys.has(tagKey(prev.w)) && !artistKeys.has(tagKey(tok.w))) out.push(tok.w);
  }
  return out;
}

// 여러 단어 대문자 그룹명(STRAY KIDS)은 바로 뒤에 따옴표 노래 제목이 붙는 모양일 때만 가수로 제안한다
// — 이음 전체가 그룹 이름 하나다. 다른 모양은 지금처럼 제안하지 않는다(끝을 사전 없이는 알 수 없다).
function artistFromQuotedRun(t) {
  const out = [];
  const ranges = [...t.matchAll(/\([^()]*\)/g)].map((m) => [m.index, m.index + m[0].length]);
  const inParens = (i) => ranges.some(([a, b]) => i >= a && i < b);
  const tokens = nameTokens(t);
  const capsish = (tk) => isCapsish(tk.w.toUpperCase()) && !ARTIST_NOISE.has(tk.w.toUpperCase()) && !stageOfToken(tk.w);
  // 뒤에 같은 대문자 이음이 붙은 한글 괄호가 있으면 꼬꼬짝 규칙이 가수·멤버를 가른다 — 여기서 이음을 합치지 않는다.
  const quotedBlank = blankQuoted(t); // 자리수는 그대로 둔 빈칸
  const pairedRuns = [...t.matchAll(/\(([^()]*)\)/g)].filter((m) => /[가-힣]/.test(m[1])).map((m) => capsRunBefore(quotedBlank, m.index).join(' ')).filter(Boolean);
  for (const q of quotedSpans(t)) {
    let e = -1;
    for (let k = tokens.length - 1; k >= 0; k--) {
      if (tokens[k].i < q.index && /^\s*$/.test(t.slice(tokens[k].end, q.index))) { e = k; break; }
    }
    if (e < 0 || inParens(tokens[e].i) || !capsish(tokens[e])) continue;
    let s = e;
    while (s - 1 >= 0 && !inParens(tokens[s - 1].i) && /^\s*$/.test(t.slice(tokens[s - 1].end, tokens[s].i)) && capsish(tokens[s - 1])) s--;
    if (e - s + 1 < 2) continue; // 한 낱말은 기존 홀로 이름 경로가 맡는다
    const joined = tokens.slice(s, e + 1).map((tk) => tk.w).join(' ');
    if (pairedRuns.includes(joined)) continue; // 꼬꼬짝이 가수·멤버를 가른다
    if (!isKnownArtistName(joined)) continue; // #2988: 모르는 여러 낱말 이음은 가수로 단정하지 않는다
    out.push(joined);
  }
  return out;
}

// 무대 이름의 모든 별칭(대문자) — 가수 후보에서 무대 이름을 걸러 낼 때 쓴다.
const STAGE_ALIAS_LABEL = new Map(STAGE_LABELS.flatMap((s) => s.alias.map((a) => [tagKey(a).toUpperCase().replace(/[^A-Z0-9 ]/g, ''), s.label])));
const STAGE_ALIASES = new Set(STAGE_ALIAS_LABEL.keys());

// 영문+숫자 4자리 연도 꼴(MMA2026·MAMA2025) — 가수 이름이 아니라 시상식·방송 이름에 연도가 붙은 모양이다.
// 해시태그로 흔히 붙는다('#아일릿 #ILLIT #MMA2026 퍼포먼스' — 2026-11-16 하은 1회차 제보).
const YEAR_SUFFIX_NAME = /^[A-Z][A-Z0-9&'. ]*?(?:19|20)\d{2}$/;
const hasYearSuffix = (word) => YEAR_SUFFIX_NAME.test(String(word ?? '').toUpperCase().trim());

// 낱말이 무대 이름인가 — 연도가 붙은 꼴(MMA2026)이면 그 무대 이름(label)을 돌려준다. 아니면 null.
const stageOfToken = (word) => {
  const up = String(word ?? '').toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim();
  if (!up) return null;
  if (STAGE_ALIAS_LABEL.has(up)) return STAGE_ALIAS_LABEL.get(up);
  const base = up.replace(/(?:19|20)\d{2}$/, '').trim();
  if (base !== up && STAGE_ALIAS_LABEL.has(base)) return STAGE_ALIAS_LABEL.get(base);
  return null;
};

// 따옴표 묶음(노래 제목)과 붙임표 노래 덩어리를 덜어 낸 제목 — 이름 후보를 볼 때 쓴다
// (괄호 안 노래 제목·노래 이름을 가수·멤버로 읽지 않게).
function titleRest(t) {
  let rest = blankQuoted(t); // 따옴표 안은 노래 제목이다
  const songChunk = findSong(t);
  // 꼬리 표시가 있는 제목은 songChunk를 빼지 않는다 — 빼면 곡명 바로 뒤의 가수가 곡명 자리로 읽힌다.
  // #2988: 낱말 중간을 자르지 않도록 온전한 낱말 경계일 때만 덜어 낸다('FIM-LOG'에서 'LOG'만 빼 'FIM-'을 남기지 않게).
  if (songChunk && !quotedSpans(t).length && !TAIL_MARKS.test(t)) {
    const needle = songChunk.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    rest = rest.replace(new RegExp(`(?<![A-Za-z0-9가-힣@_.-])${needle}(?![A-Za-z0-9가-힣@_.-])`, 'giu'), ' ');
  }
  return rest;
}

// 제목에서 가수 후보를 모은다.
function findArtists(t) {
  // A lone uppercase word is ambiguous: it may be a song title, not an artist.
  // #2988: 다만 잘 알려진 가수 목록에 있는 이름(ILLIT·TWICE·IVE 등)은 홀로 와도 가수다.
  if (/^[A-Z][A-Z0-9&'’-]+$/.test(t.trim()) && !isKnownArtistName(t.trim())) return [];
  const rest = titleRest(t);
  const out = [];
  const seen = new Set();
  const add = (name) => { const k = tagKey(name); if (k && !seen.has(k)) { seen.add(k); out.push(name); } };
  for (const name of artistFromParens(rest, t)) add(name);
  const parens = [...rest.matchAll(/\([^()]*\)/g)].map((m) => [m.index, m.index + m[0].length]);
  for (const name of artistFromWords(rest, parens, t)) add(name);
  for (const name of artistFromQuotedRun(t)) add(name); // 'STRAY KIDS "특"' 모양 — 원본 제목에서 본다
  return out;
}

// 제목에서 멤버 후보를 모은다. 확실한 모양(꼬꼬 짝의 낱말 짝, 직캠 문맥에서 가수가 확실한 두 낱말 이음)만
// 제안하고 나머지는 제안하지 않는다 — 그룹 이름이 두 낱말일 수도 있어(STRAY KIDS) 사전 없이는 구별할 수 없다.
function findMembers(t, artistKeys) {
  const out = [];
  const seen = new Set();
  const add = (name) => { const k = tagKey(name); if (k && !seen.has(k)) { seen.add(k); out.push(name); } };
  for (const name of membersFromParens(t)) add(name);
  const rest = titleRest(t);
  const parens = [...rest.matchAll(/\([^()]*\)/g)].map((m) => [m.index, m.index + m[0].length]);
  for (const name of membersFromCamRun(rest, parens, artistKeys)) add(name);
  return out;
}

function findStage(t) {
  // #2988: 밑줄로 이은 표기(@MCOUNTDOWN_2026.9.17)도 낱말 경계로 본다.
  const hay = ' ' + tagKey(t).replace(/[_]+/g, ' ') + ' ';
  // 방송·시상식 이름은 세 모양을 함께 본다:
  // ① 붙여 쓴 표기('MusicCore'↔'music core') ② 바로 뒤가 편집 말('쇼챔직캠') ③ 연도가 붙은 꼴('MMA2026').
  const head = '(?<![a-z0-9\u3131-\uD7A3])';
  const containsStage = (needle) => {
    if (containsWord(hay, needle)) return true;
    const base = needle.replace(/[^a-z0-9 \u3131-\uD7A3]/g, ' ').trim().split(' ').join('\\s*');
    if (!base) return false;
    if (new RegExp(head + base + '(?![a-z0-9\u3131-\uD7A3])').test(hay)) return true;
    if (new RegExp(head + base + '(?=\\s*(?:직캠|팬캠|무대|캠|방송|stage|fancam|ep\\b|live\\b))', 'i').test(hay)) return true;
    return new RegExp(head + base + '(?:19|20)[0-9]{2}(?![0-9])').test(hay);
  };
  for (const stage of STAGE_LABELS) {
    for (const alias of stage.alias) {
      if (containsStage(tagKey(alias))) return stage.label;
    }
  }
  return null;
}

// #2988: 노래 후보로 인정하기 전에 일반 낱말·방송 이름·날짜·잘린 조각을 거른다.
function isRejectedSong(value) {
  const v = cleanText(value);
  if (!v) return true;
  if (isGenericSongName(v)) return true;
  // #2988: 가수·그룹 멤버의 사람 이름은 노래 제목이 아니다(Song · LISA / Song · HARUNA 금지).
  if (isKnownArtistName(v) || isKnownMemberName(v)) return true;
  if (/^[\-–—_@|.]+$/.test(v)) return true;
  if (/^[\-–—_@]|[\-–—_@]$/.test(v)) return true; // 'FIM-'처럼 잘린 조각
  if (DATE6.test(v) || DATE8.test(v)) return true;
  if (/^\d{4}[.\-/]\d{1,2}[.\-/]\d{1,2}$/.test(v)) return true;
  if (/^[A-Za-z]$/.test(v)) return true;
  return false;
}

// #2988: Tour·Concert·콘서트·투어 같은 공연 낱말 바로 뒤의 따옴표는 노래가 아니라 공연(무대) 이름이다.
const PERFORMANCE_BEFORE_QUOTE = /(?:\b(?:world\s+)?tour|\bconcert|\bfan\s*meeting|fanmeeting|투어|콘서트|공연|팬미팅|팬콘)\s*$/i;
const isPerformanceQuote = (t, span) => PERFORMANCE_BEFORE_QUOTE.test(String(t ?? '').slice(0, span.index));

function findSong(t) {
  // 1) 따옴표 묶음이 노래 제목이다(공식 뮤직비디오·직캠 모두 이 모양을 쓴다) — 따옴표는 믿는다.
  // 다만 공연 낱말 바로 뒤의 따옴표는 공연 이름이라 노래로 보지 않고, 그런 따옴표뿐이면 다른 규칙으로도 노래를 만들지 않는다.
  const quotes = quotedSpans(t);
  const q = quotes.find((span) => !isPerformanceQuote(t, span));
  if (quotes.length && !q) return null;
  if (q) {
    let value = stripEditParens(cleanText(q.inner).replace(NOISE, '').replace(CAM_MARKS, '').trim())
      .replace(/[\p{Extended_Pictographic}\uFE0F\s]+$/gu, '');
    if (/[가-힣]/.test(value)) value = value.replace(/\(([^()]*)\)/g, (whole, inner) => {
      const words = inner.trim().split(/\s+/).filter(Boolean);
      return words.length >= 2 && !/^(feat\.|with\s)/i.test(inner.trim()) ? ' ' : whole;
    }).replace(/\s+/g, ' ').trim();
    return isRejectedSong(value) ? null : value;
  }
  // #2167: 뮤직비디오 머리, 영문 가수(한글 이름), 구분 표시, 대문자 곡명인 형태만 따로 읽는다.
  // 마지막 한글 괄호는 곡명의 다른 표기라 가수 후보로 다시 읽지 않는다.
  const pairedVideo = t.match(/^\s*\[(?:M\/V|MV|Special Video)\]\s+([A-Z][A-Z0-9&'’-]*)\s*\(\s*[가-힣]+(?:\s+[가-힣]+)*\s*\)\s*[_|–—-]\s*([A-Z][A-Z0-9&'’-]*)(?:\s*\([^()]*\))?\s*$/i);
  if (pairedVideo) return isRejectedSong(pairedVideo[2]) ? null : pairedVideo[2];
  // 2) '가수 - 노래 @무대' 모양(방송·공연 클립이 이 모양을 쓴다) — 붙임표 덩어리는 의심한다:
  //    직캠·화질·날짜·무대 이름·구분선이 섞인 덩어리는 노래라고 단정할 수 없어 제안하지 않는다.
  // #2988: 붙임표는 낱말 사이 구분선('- ')일 때만 본다 — 'FIM-LOG'의 붙임표를 낱말 경계로 잘라 'LOG'를 노래로 만들지 않고,
  // 줄표(—)는 문장 구분이라 노래 구분선으로 보지 않는다.
  const dash = t.match(/(?<![A-Za-z0-9])-\s*([^@|#]+?)(?=\s*@|\s*$)/);
  if (dash) {
    const v = stripEditParens(cleanText(dash[1]).replace(NOISE, '').replace(CAM_MARKS, '').replace(TAIL_MARKS, '').trim());
    if (!v) return null;
    if (/[|@]/.test(v)) return null;
    if (/직캠|팬캠|fancam/i.test(v)) return null;
    if (/#shorts|쇼츠|\b4k\b|\b60fps\b|\b2160p\b|\b1080p\b|\b60p\b/i.test(v)) return null;
    if (DATE6.test(v) || DATE8.test(v)) return null;
    const dashSong = stripSongTailGeneric(v);
    if (findStage(dashSong)) return null;
    return isRejectedSong(dashSong) ? null : dashSong;
  }
  // 3) 따옴표·붙임표가 없어도 '곡명 + Official MV' 모양은 곡명이다. 괄호는 곡명의 한글 표기로 보고
  //    덜어 낸 뒤, 남은 마지막 낱말이 홀로 선 대문자 영문 또는 한글 실행일 때만 곡명으로 삼는다.
  const tail = TAIL_MARKS.exec(t);
  if (tail) {
    const before = t.slice(0, tail.index).replace(/\([^()]*\)/g, ' ').replace(NOISE, '').trim();
    const last = before.split(/\s+/).filter(Boolean).at(-1) || '';
    if (isCapsName(last)) return isRejectedSong(last) ? null : last; // FIRE
    const koRun = before.match(/[가-힣]+(?:\s+[가-힣]+)*$/)?.[0]?.trim() || '';
    const koSong = stripSongTailGeneric(koRun);
    if (koSong && koSong.length <= TAG_MAX_LENGTH && !isGenericSongName(koSong)) return koSong; // 봄날·피 땀 눈물
    // 첫 글자만 대문자인 영문 곡명(Dynamite·How Sweet)은 뒤쪽 낱말 이음까지 곡명으로 본다.
    const parts = before.split(/\s+/).filter(Boolean);
    const titleWords = [];
    for (let i = parts.length - 1; i >= 0 && titleWords.length < 5; i -= 1) {
      if (/^[A-Z][a-z][A-Za-z0-9'’-]*$/.test(parts[i])) { titleWords.unshift(parts[i]); continue; }
      // #2988: 곡명 안의 '&'는 그대로 두고 앞뒤 대문자 낱말을 함께 읽는다('This & That').
      if (parts[i] === '&' && titleWords.length && /^[A-Z][a-z]/.test(parts[i - 1] || '')) { titleWords.unshift(parts[i]); continue; }
      break;
    }
    if (titleWords.length && titleWords.length <= 5 && titleWords[0] !== '&') {
      const titleSong = stripSongTailGeneric(titleWords.join(' '));
      return isRejectedSong(titleSong) ? null : titleSong;
    }
  }
  // An unquoted performance clip can place one song word after a confirmed
  // artist alias, before its broadcast stage label.
  const stageCaps = t.match(/\([^()]*[가-힣][^()]*\)\s+([A-Z][A-Z0-9&'’-]+)(?:\s+\([^()]*\))?\s*@/);
  if (stageCaps && findStage(t)) return isRejectedSong(stageCaps[1]) ? null : stageCaps[1];
  // 화질·직캠 표시 바로 앞에 홀로 선 대문자 영문은 곡명이다('하츠투하츠 RUDE! 4K 직캠').
  const capsBeforeCam = t.match(/(?<![A-Za-z0-9-])([A-Z][A-Z0-9&'’!?-]+)\s+(?:(?:\d+K|\d+p|\d+fps|직캠|팬캠|fan\s*cam|fancam)\b)/i);
  if (capsBeforeCam && isCapsName(capsBeforeCam[1].replace(/[’!?]+$/, ''))) {
    const camSong = capsBeforeCam[1].replace(/[’!?]+$/, '');
    if (!isRejectedSong(camSong)) return camSong;
  }
  // 4) '가수 (한글 별칭) 한글 곡명'처럼 꼬리 표시가 없어도, 앞에 가수 자리가 있고 끝에 한글 실행이
  //    남으면 그것은 곡명이다. 직캠 문맥에서는 곡명으로 단정하지 않는다.
  const rest = t.replace(/\([^()]*\)/g, ' ').replace(NOISE, '').trim();
  const koTail = rest.match(/(?:^|\s)([가-힣]+(?:\s+[가-힣]+)*)$/)?.[1]?.trim() || '';
  const head = koTail ? rest.slice(0, rest.length - koTail.length) : '';
  const koSong = stripSongTailGeneric(koTail);
  if (koSong && head.trim() && /[A-Z]{2,}/.test(head) && !findStage(koSong) && !isGenericSongName(koSong) && !/직캠|팬캠|fancam/i.test(rest) && koSong.length <= TAG_MAX_LENGTH) return koSong;
  return null;
}

// #2988: 가수·멤버·노래 후보에서 방송 이름·일반 낱말을 거르는 판정(화면·서버 공용).
export function isGenericTagCandidate(kindId, value) {
  const s = cleanText(value);
  if (!s) return true;
  if (isKnownArtistName(s)) return false;
  if (kindId === 'artist' || kindId === 'member') {
    if (NON_SONG_FOLDED.has(tagKey(s))) return true;
    if (ARTIST_NOISE.has(s.toUpperCase()) || stageOfToken(s)) return true;
    const words = s.toUpperCase().split(/\s+/).filter(Boolean);
    return words.length > 1 && words.every((w) => ARTIST_NOISE.has(w));
  }
  if (kindId === 'song') return isGenericSongName(s) || (!isKnownArtistName(s) && isKnownMemberName(s));
  return false;
}

// 제목에서 꼬리표 후보를 제안한다. 결과는 '제안'일 뿐 — 사용자가 확인하기 전에는 저장하지 않는다.
// options.knownTags: 사용자가 이미 쓴 꼬리표(순서대로 앞에 제안한다 — 재사용이 제목 규칙보다 앞선다).
// 멤버는 확실한 모양(꼬꼬 짝의 낱말 짝·직캠 문맥에서 가수가 확실한 두 낱말 이음·이미 쓴 꼬리표)에서만
// 찾는다 — 그룹 이름이 두 낱말일 수도 있어(STRAY KIDS) 불확실한 모양은 제안하지 않는다.
export function suggestTagsFromTitle(title, options = {}) {
  const known = Array.isArray(options.knownTags) ? options.knownTags : [];
  const t = String(title ?? '');
  const proposals = [];
  const push = (kindId, value, how) => {
    const raw = kindId ? makeTag(kindId, value) : (() => { const s = cleanText(value); return s && s.length <= TAG_MAX_LENGTH ? s : null; })();
    if (!raw) { proposals.push({ kindId, label: kindId ? kindById.get(kindId).label : null, value: cleanText(value), how, tooLong: true }); return; }
    proposals.push({ kindId, label: kindId ? kindById.get(kindId).label : null, value: parseTag(raw).value, raw, how });
  };

  // 1) 내가 쓴 꼬리표 가운데 제목에 맞는 것부터(표기 차이·대소문자 정도는 tagKey로 맞춘다).
  const hay = foldTitle(t);
  const outsideParens = foldTitle(t.replace(/\([^()]*\)/g, ' '));
  for (const k of known) {
    const p = parseTag(k);
    if (!p) continue;
    const needle = tagKey(p.value);
    const matches = p.kindId === 'member' ? outsideParens.includes(needle) : hay.includes(needle);
    if (needle.length >= 2 && matches) push(p.kindId, p.value, 'reuse');
  }

  // 2) 제목 규칙: 가수 → 멤버(확실한 모양만) → 노래 → 무대(방송·시상식·공연 이름 — 날짜 숫자는 값에 섞지 않는다).
  const song = findSong(t);
  const songKey = tagKey(song);
  const foundArtists = findArtists(t).filter((name) => tagKey(name) !== songKey);
  // #2988: 그룹 멤버 이름이 가수 후보로 올라오면 가수(Artist)가 아니라 멤버(Member) 종류로 돌린다.
  const artists = [];
  const memberFromArtist = [];
  for (const name of foundArtists) {
    if (isKnownMemberName(name) && !isKnownArtistName(name)) { if (!memberFromArtist.includes(name)) memberFromArtist.push(name); }
    else if (!artists.includes(name)) artists.push(name);
  }
  // 멤버 제안의 '가수 확신' 재료 — 제목 규칙이 고른 가수에 재사용으로 정해진 가수를 더한다.
  const artistKeys = new Set([
    ...artists.map((name) => tagKey(name)),
    ...proposals.filter((p) => p.how === 'reuse' && p.kindId === 'artist').map((p) => tagKey(p.value)),
  ]);
  // #2450 쇼츠: 제목 규칙으로 곡명을 못 찾았고 이미 쓴 노래 태그도 없으면 해시태그 곡명을 노래 후보로 본다.
  const reuseNonSongKeys = proposals.filter((p) => p.how === 'reuse' && p.kindId !== 'song').map((p) => tagKey(p.value));
  const hashtagSkipKeys = new Set([...artistKeys, ...reuseNonSongKeys]);
  const hashtagSong = !song && !proposals.some((p) => p.kindId === 'song' && !p.tooLong)
    ? hashtagSongValue(t, hashtagSkipKeys, new Set(artists.map((name) => tagKey(name))))
    : '';
  for (const name of artists) push('artist', name, 'title');
  for (const name of new Set([...findMembers(t, artistKeys), ...memberFromArtist])) push('member', name, 'title');
  if (song) push('song', song, 'title');
  else if (hashtagSong) push('song', hashtagSong, 'title');
  const stage = findStage(t);
  if (stage) push('stage', stage, 'title'); // 261111·240524 같은 날짜는 무대 꼬리표에 붙이지 않는다

  // 같은 값(표기 차이 포함)은 하나만 — 앞에 온 것(재사용)이 이긴다. 사용자가 이미 쓴 값(종류까지)과 같은
  // 값을 제목 규칙이 다시 제안하지 않는다: '멤버:ZENA'를 쓴 적 있으면 제목이 그 값을 가수로 권하지 않는다.
  const reuseKeys = new Set(proposals.filter((p) => p.how === 'reuse').map((p) => tagKey(p.value)));
  const seen = new Set();
  const out = [];
  for (const p of proposals) {
    const vk = tagKey(p.value);
    const key = (p.kindId || 'plain') + '|' + vk;
    if (seen.has(key)) continue;
    if (p.kindId === 'artist' && vk === songKey) continue;
    if (p.how === 'title' && reuseKeys.has(vk)) continue;
    if (isGenericTagCandidate(p.kindId, p.value)) continue;
    seen.add(key);
    out.push(p);
  }
  return { proposals: out };
}

// ── 여러 순간 한꺼번에 제안(#627 후속 — 그래프·정리 화면용 재료. 저장은 하지 않는다) ──────────────
// 각 순간 제목에 suggestTagsFromTitle 규칙을 그대로 쓴다. 재사용 재료는 트리 안에서 이미 쓰인 꼬리표
// 전부(처음 본 순서) — 제목 규칙만으로 못 찾는 값(짧은 노래 제목 같은)도 제목과 맞으면 권한다.
// 이미 이 순간이 가진 값은 다시 권하지 않고, 종류가 정해진 꼬리표가 없는 종류만 권한다 — 이미 확정된
// 종류를 다른 값으로 다시 권하면 고민만 늘어난다('AI는 제안만' — 결과는 제안이고 사용자가 확인해야 저장된다).
// 종류 없는 옛 꼬리표는 어떤 종류도 차지하지 않는다(뒤로 호환) — 그 순간의 빈 종류는 여전히 빈 칸이지만,
// 새 제안은 '종류:값' 한 벌 형식으로만 낸다(종류 없는 옛 값은 읽을 때만 지원한다). 24자를 넘는 제안과
// 20개 한도에 닿은 뒤의 제안은 내지 않는다. 종류별로는 첫 제안 하나만(1차 소속의 '첫 꼬리표'와 같은 셈).
export function suggestForMoments(moments) {
  const list = Array.isArray(moments) ? moments : [];
  const used = [];
  const seenUsed = new Set();
  for (const m of list) {
    for (const raw of Array.isArray(m?.keywords) ? m.keywords : []) {
      const p = parseTag(raw);
      if (!p) continue;
      const key = (p.kindId || 'plain') + '|' + tagKey(p.value);
      if (!seenUsed.has(key)) { seenUsed.add(key); used.push(p.raw); }
    }
  }
  const out = [];
  for (const m of list) {
    if (!m || typeof m.id !== 'string' || !m.id) continue;
    const owned = (Array.isArray(m.keywords) ? m.keywords : []).map(parseTag).filter(Boolean);
    const ownedValues = new Set(owned.map((p) => tagKey(p.value)));
    // #2548: 이 순간에서 지운 제안(dismissedTagSuggestions)은 지도 선반 제안에서도 다시 내지 않는다.
    const dismissedKeys = new Set((Array.isArray(m.dismissedTagSuggestions) ? m.dismissedTagSuggestions : [])
      .map((raw) => { const p = parseTag(raw); return p ? `${p.kindId || 'plain'}|${tagKey(p.value)}` : ''; }).filter(Boolean));
    const ownedKinds = new Set(owned.map((p) => p.kindId).filter(Boolean));
    const budget = TAG_MAX_COUNT - owned.length;
    if (budget <= 0) continue;
    const { proposals } = suggestTagsFromTitle(String(m?.title ?? ''), { knownTags: used });
    const suggestions = [];
    const suggestedValues = new Set();
    const perKind = new Set();
    for (const p of proposals) {
      if (suggestions.length >= budget) break;
      if (p.tooLong || !p.kindId) continue; // 24자 넘는 제안·종류 없는 제안은 내지 않는다
      if (ownedKinds.has(p.kindId)) continue; // 이미 정해진 종류는 다시 권하지 않는다
      const valueKey = tagKey(p.value);
      if (ownedValues.has(valueKey) || suggestedValues.has(valueKey)) continue; // 이미 있는 값·이미 권한 값
      if (dismissedKeys.has(`${p.kindId || 'plain'}|${valueKey}`)) continue; // #2548: 이 순간에서 지운 제안
      if (perKind.has(p.kindId)) continue; // 종류별 하나
      perKind.add(p.kindId);
      suggestedValues.add(valueKey);
      suggestions.push(p.raw);
    }
    if (suggestions.length) out.push({ momentId: m.id, suggestions });
  }
  return out;
}

// #2932: 첫 화면 추천에 쓸 가수·태그·최근 담은 것 요약. 순간 제목·메모·비공개 순간은 담지 않는다.
function signalTag(raw) {
  const tag = cleanText(raw);
  if (!tag) return '';
  const probe = tag.normalize('NFKC').replace(/\s+/g, ' ');
  if (/@|:\/\/|\/\/|(?:https?|mailto|tel|data|file):|(?:[\p{L}\d-]+\.)+[a-z]{2,}\b|\b(?:\d{1,3}\.){3}\d{1,3}\b/iu.test(probe)) return '';
  if (/[\p{L}\d._%+-]+@[\p{L}\d-]+\.[a-z]{2,}\b/iu.test(probe)) return '';
  if (/(?:계정|이메일|아이디|email|account)\s*[:=]|\b\d{2,3}[- ]\d{3,4}[- ]\d{4}\b/iu.test(probe)) return '';
  return tag;
}
export function treeSignals(moments) {
  const isPrivate = (card) => card?.private === true || card?.visibility === 'private' || card?.public === false || card?.isPublic === false;
  const list = (Array.isArray(moments) ? moments : []).filter((moment) => moment && typeof moment === 'object' && !isPrivate(moment));
  const counts = new Map();
  const artists = new Map();
  for (const moment of list) {
    for (const raw of Array.isArray(moment.keywords) ? moment.keywords : []) {
      if (typeof raw !== 'string') continue;
      const tag = signalTag(raw);
      if (!tag) continue;
      counts.set(tag, (counts.get(tag) || 0) + 1);
      const parsed = parseTag(tag);
      if (parsed?.kindId === 'artist' && parsed.value) artists.set(parsed.value, (artists.get(parsed.value) || 0) + 1);
    }
  }
  const top = (map, limit) => [...map.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit).map(([value]) => value);
  const sorted = [...list].sort((a, b) => {
    const ta = String(a.createdAt || a.date || '');
    const tb = String(b.createdAt || b.date || '');
    return ta.localeCompare(tb) || (Number(a.createdOrder) || 0) - (Number(b.createdOrder) || 0);
  });
  const recent = sorted.slice(-3).reverse().map((moment) => {
    const tags = [];
    for (const raw of Array.isArray(moment.keywords) ? moment.keywords : []) {
      if (typeof raw !== 'string') continue;
      const tag = signalTag(raw);
      if (tag && !tags.includes(tag)) tags.push(tag);
    }
    const emotion = typeof moment.emotion === 'string' ? signalTag(moment.emotion) : '';
    const date = typeof moment.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(moment.date) ? moment.date : '';
    return { ...(tags.length ? { tags: tags.slice(0, 3) } : {}), ...(emotion ? { emotion } : {}), ...(date ? { date } : {}) };
  }).filter((item) => Object.keys(item).length);
  return { artists: top(artists, 5), tags: top(counts, 8), recent };
}
