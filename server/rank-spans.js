// #3063: 순위 기간 경계 — 한국 시각(UTC+9, 서머타임 없음).
// 하루는 한국 자정부터 다음 자정 전까지, 주는 월요일 0시부터 다음 주 월요일 0시 전까지다.
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

function epochOf(at) {
  const value = at instanceof Date ? at.getTime() : typeof at === 'number' ? at : Date.parse(String(at ?? ''));
  if (!Number.isFinite(value)) throw new TypeError('Invalid rank span time');
  return value;
}

export function koreaDay(at = Date.now()) {
  const value = epochOf(at);
  const kstDay = Math.floor((value + KST_OFFSET_MS) / DAY_MS);
  const since = kstDay * DAY_MS - KST_OFFSET_MS;
  return { since: new Date(since).toISOString(), until: new Date(since + DAY_MS).toISOString() };
}

export function koreaWeek(at = Date.now()) {
  const value = epochOf(at);
  const kstDay = Math.floor((value + KST_OFFSET_MS) / DAY_MS);
  // 1970-01-01 은 목요일 — 월요일을 0으로 맞추는 이동값은 3이다.
  const monday = kstDay - ((kstDay + 3) % 7);
  const since = monday * DAY_MS - KST_OFFSET_MS;
  return { since: new Date(since).toISOString(), until: new Date(since + WEEK_MS).toISOString() };
}
