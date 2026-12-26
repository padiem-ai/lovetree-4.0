// #3213 공개 목록을 채널 영상에 반영한다. 유튜브를 읽는 일과 자료를 잠그는 일을 나누기 위해 순수 함수로 둔다.

const CAP = 300;
const DAY = 86400;

export function applyKeep(videos, rows, nowSec) {
  const list = (videos || []).map((row) => ({ ...row }));
  if (rows == null) return { videos: [], wipe: true, ok: false, resetFails: true };
  const live = list.some((row) => !row.gone);
  if (!rows.length && live) return { videos: list, wipe: false, ok: true, softFail: true };
  const byId = new Map(list.map((row) => [row.id, row]));
  for (const row of rows) {
    const prev = byId.get(row.id);
    if (prev) {
      prev.title = row.title;
      prev.up = row.up;
      prev.last = nowSec;
      prev.gone = false;
      prev.tall = !!row.tall;
    } else {
      const next = { id: row.id, title: row.title, up: row.up, first: nowSec, last: nowSec, gone: false, tall: !!row.tall };
      list.push(next);
      byId.set(row.id, next);
    }
  }
  const here = new Set(rows.map((row) => row.id));
  const newest = rows.reduce((max, row) => Math.max(max, row.up), Number.NEGATIVE_INFINITY);
  const oldest = rows.length >= 15 ? rows.reduce((min, row) => Math.min(min, row.up), Number.POSITIVE_INFINITY) : Number.NEGATIVE_INFINITY;
  for (const row of list) {
    if (row.gone || here.has(row.id)) continue;
    if (row.up >= oldest && nowSec - row.last >= (row.up > newest ? 3600 : 1000)) row.gone = true;
  }
  let kept = list.filter((row) => !(row.gone && row.last < nowSec - DAY));
  kept.sort((a, b) => b.up - a.up || a.id.localeCompare(b.id));
  if (kept.length > CAP) kept = kept.slice(0, CAP);
  return { videos: kept, wipe: false, ok: true, resetFails: true };
}
