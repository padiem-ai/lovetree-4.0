// #2824 A: 사람 중심 둘러보기의 순수 계산 한 벌 — 보이는 트리 줄을 사람으로 묶고, 한 쪽을 섞고,
// 좁힌 목록에서 같은 사람이 몰리지 않게 순서를 다시 짠다. 저장소·시계를 직접 읽지 않는다.
// 트리 줄 한 개: {subjectId, handle, shareId, activityAt, createdAt, discoverAt, votes, ai} (시각은 ms 숫자).
// subjectId는 서버 안에서 묶는 데만 쓴다 — 커서와 응답에는 시각과 공개 공유 아이디만 나간다.
export const PEOPLE_PAGE = 12;
export const PEOPLE_PAGE_MAX = 24;
// 새 사람: 둘러보기에 처음 나온 지 14일 이내. 12장 중 1·4·7·10번째(0부터 세면 3칸마다) 자리를 먼저 준다.
export const FRESH_DAYS = 14;
export const FRESH_EVERY = 3;
// AI 명예회원은 한 쪽에 최대 4장. 넘친 사람은 버리지 않고 다음 쪽으로 미룬다.
export const AI_PAGE_MAX = 4;
// 좁힌 목록(검색·가수·감정): 같은 사람 연달아 최대 2장, 한 쪽 최대 3장.
export const OWNER_RUN_MAX = 2;
export const OWNER_PAGE_MAX = 3;
const DAY_MS = 24 * 60 * 60 * 1000;
const CURSOR_MAX = 600;
const STREAMS = ['fh', 'fa', 'rh', 'ra'];

const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
// 키는 [숫자…, 문자열] 배열이고 앞에서부터 견준다. 큰 쪽이 먼저 나온다.
function compareKeys(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = compare(a[i], b[i]);
    if (diff) return diff;
  }
  return 0;
}
const treeKey = row => [row.activityAt, row.createdAt, row.shareId];

// 보이는 트리 줄을 사람별로 묶는다. 대표 트리는 자동: 최신순은 가장 최근 활동한 트리,
// 인기순은 이번 주 표가 가장 많은 트리(같으면 최근 활동).
export function groupPeople(rows, { popular = false } = {}) {
  const people = new Map();
  for (const row of rows || []) {
    let person = people.get(row.subjectId);
    if (!person) {
      person = { subjectId: row.subjectId, handle: row.handle || '', ai: false, treeCount: 0, lastActivityAt: row.activityAt, firstSharedAt: row.createdAt, top: row, first: row };
      people.set(row.subjectId, person);
    }
    person.treeCount += 1;
    if (row.ai) person.ai = true;
    if (!person.handle && row.handle) person.handle = row.handle;
    if (row.activityAt > person.lastActivityAt) person.lastActivityAt = row.activityAt;
    // 가장 먼저 공개한 트리의 때(지금 보이는 트리들 가운데 가장 이른 공유 생성 때).
    if (Number.isFinite(row.createdAt) && row.createdAt < person.firstSharedAt) person.firstSharedAt = row.createdAt;
    const rank = entry => (popular ? [entry.votes || 0, ...treeKey(entry)] : treeKey(entry));
    if (compareKeys(rank(row), rank(person.top)) > 0) person.top = row;
    // 처음 나온 시각 = 보이는 트리 가운데 소개를 켠 때가 가장 이른 것.
    if (compareKeys([row.discoverAt, row.shareId], [person.first.discoverAt, person.first.shareId]) < 0) person.first = row;
  }
  return [...people.values()].map(({ top, first, ...person }) => ({
    ...person,
    shareId: top.shareId,
    activityAt: top.activityAt,
    votes: top.votes || 0,
    firstAt: first.discoverAt,
    firstShareId: first.shareId
  }));
}

const validKey = key => Array.isArray(key) && key.length >= 1 && key.length <= 3
  && key.every(part => (typeof part === 'number' && Number.isFinite(part)) || (typeof part === 'string' && part.length <= 64));

export function encodePeopleCursor(state) {
  return Buffer.from(JSON.stringify(state), 'utf8').toString('base64url');
}

// 모양이 다르거나 다른 정렬에서 온 커서는 버리고 맨 위부터 다시 읽는다(기존 목록의 '없는 커서'와 같은 처리).
export function decodePeopleCursor(cursor, mode) {
  if (typeof cursor !== 'string' || !cursor || cursor.length > CURSOR_MAX || !/^[A-Za-z0-9_-]+$/.test(cursor)) return null;
  try {
    const state = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (!state || state.v !== 1 || state.m !== mode || !Number.isFinite(state.t) || !state.a || typeof state.a !== 'object') return null;
    const anchors = {};
    for (const name of STREAMS) {
      if (state.a[name] === undefined) continue;
      if (!validKey(state.a[name])) return null;
      anchors[name] = state.a[name];
    }
    return { t: state.t, anchors };
  } catch { return null; }
}

// 한 쪽을 고른다. mode: latest(새 사람 자리 + AI 상한) · popular(AI 상한만) · follow(둘 다 없음).
// 흐름은 새 사람/나머지 × 사람/AI 네 줄이고, 커서는 줄마다 마지막으로 낸 자리를 기억한다 —
// 그래서 다음 쪽에 같은 사람이 다시 나오지 않고, 넘친 AI 명예회원과 남은 새 사람은 다음 쪽으로 넘어간다.
export function mixPeople(people, { limit = PEOPLE_PAGE, now = Date.now(), cursor = '', mode = 'latest' } = {}) {
  const state = decodePeopleCursor(cursor, mode);
  // 첫 쪽의 시각을 커서에 실어 '14일' 경계가 쪽을 넘기는 동안 움직이지 않게 한다.
  const t = state ? state.t : now;
  const anchors = state ? state.anchors : {};
  const freshSlots = mode === 'latest';
  const aiCap = mode === 'follow' ? Infinity : AI_PAGE_MAX;
  const streams = { fh: [], fa: [], rh: [], ra: [] };
  for (const person of people || []) {
    const fresh = freshSlots && person.firstAt >= t - FRESH_DAYS * DAY_MS;
    const key = fresh ? [person.firstAt, person.firstShareId]
      : mode === 'popular' ? [person.votes || 0, person.activityAt, person.shareId]
        : mode === 'newest' ? [person.firstSharedAt || 0, person.shareId]
          : [person.activityAt, person.shareId];
    const name = (fresh ? 'f' : 'r') + (person.ai ? 'a' : 'h');
    if (anchors[name] && compareKeys(key, anchors[name]) >= 0) continue;
    streams[name].push({ ...person, fresh, key });
  }
  for (const name of STREAMS) streams[name].sort((a, b) => compareKeys(b.key, a.key));
  const at = { fh: 0, fa: 0, rh: 0, ra: 0 };
  const picked = [];
  let aiCount = 0;
  function take(kind, allowAi) {
    const human = streams[kind + 'h'][at[kind + 'h']];
    const ai = allowAi ? streams[kind + 'a'][at[kind + 'a']] : undefined;
    const person = human && ai ? (compareKeys(ai.key, human.key) > 0 ? ai : human) : human || ai;
    if (!person) return null;
    const name = kind + (person === ai ? 'a' : 'h');
    at[name] += 1;
    anchors[name] = person.key;
    if (person.ai) aiCount += 1;
    return person;
  }
  for (let slot = 0; slot < limit; slot++) {
    const want = freshSlots && slot % FRESH_EVERY === 0 ? 'f' : 'r';
    const other = want === 'f' ? 'r' : 'f';
    const allowAi = aiCount < aiCap;
    // 원하는 줄이 비면 다른 줄이 채운다. AI 명예회원 상한은 넘기지 않는다 — 낼 사람이 없으면 이 쪽은 짧게 끝나고 다음 쪽으로 넘어간다.
    const person = take(want, allowAi) || take(other, allowAi);
    if (!person) break;
    const { key: _key, ...rest } = person;
    picked.push(rest);
  }
  const more = STREAMS.some(name => at[name] < streams[name].length);
  const next = {};
  for (const name of STREAMS) if (anchors[name]) next[name] = anchors[name];
  return {
    people: picked,
    total: (people || []).length,
    nextCursor: more ? encodePeopleCursor({ v: 1, m: mode, t, a: next }) : null
  };
}

// 정렬된 트리 줄을 '연달아 최대 2장·한 쪽 최대 3장'에 맞게 다시 늘어놓는다.
// 넘친 카드는 버리지 않고 미뤄 두었다가 들어갈 수 있는 가장 이른 자리에 낸다. 더 맞는 카드가 없으면 그대로 낸다.
function arrangeOwnerRuns(rows, limit, previous = []) {
  const out = [], held = [], last = [...previous];
  let next = 0, onPage = new Map();
  const fits = row => {
    if (last.length >= OWNER_RUN_MAX && last.slice(-OWNER_RUN_MAX).every(id => id === row.subjectId)) return false;
    return (onPage.get(row.subjectId) || 0) < OWNER_PAGE_MAX;
  };
  while (next < rows.length || held.length) {
    if (out.length % limit === 0) onPage = new Map();
    let pick = null;
    const waiting = held.findIndex(fits);
    if (waiting >= 0) pick = held.splice(waiting, 1)[0];
    while (!pick && next < rows.length) {
      const row = rows[next++];
      if (fits(row)) pick = row;
      else held.push(row);
    }
    if (!pick) pick = held.shift();
    out.push(pick);
    last.push(pick.subjectId);
    onPage.set(pick.subjectId, (onPage.get(pick.subjectId) || 0) + 1);
  }
  return out;
}

// 좁힌 목록의 한 쪽. 커서는 지금처럼 마지막 카드의 공유 아이디 하나다(없는 커서는 맨 위부터).
export function ownerRunPage(rows, { limit = PEOPLE_PAGE, cursor = '' } = {}) {
  const full = arrangeOwnerRuns(rows || [], limit);
  let start = 0;
  if (cursor) start = full.findIndex(row => row.shareId === cursor) + 1;
  // 목록이 그 사이 바뀌어 쪽 경계가 어긋났으면, 남은 줄을 앞 두 장을 기억한 채 다시 늘어놓는다.
  const tail = start % limit === 0 ? full.slice(start)
    : arrangeOwnerRuns(full.slice(start), limit, full.slice(Math.max(0, start - OWNER_RUN_MAX), start).map(row => row.subjectId));
  const page = tail.slice(0, limit);
  return {
    shareIds: page.map(row => row.shareId),
    nextCursor: tail.length > limit ? page.at(-1).shareId : null,
    total: full.length
  };
}
