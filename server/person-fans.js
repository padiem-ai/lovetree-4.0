// #3213 한 사람을 담은 러비들(5.1 기록 창의 '러비들 사이에서 나는'): 공개한 순간만 센다.
// 공개 트리 한 벌(public-trees.js)은 기록이 바뀐 사람의 것만 새로 만들어지므로, 트리마다 센 것을 그 트리에 묶어 둔다.
// 그래서 창을 열 때마다 모두 세지 않고, 나만 보기로 돌리거나 고친 트리는 다음 물음부터 바로 다르게 센다.
const DAY = 86_400_000, KST = 9 * 3_600_000, MANY = 30, KEPT = 200;
const dayOf = at => Math.floor((at + KST) / DAY);
const gap = (a, b) => dayOf(b) - dayOf(a) + 1;

export function createPersonFans() {
  const counted = new WeakMap(); // 공개 트리 → Map(사람 → 순간들)
  function rowsOf(entry, person, test) {
    if (!entry) return [];
    let byPerson = counted.get(entry);
    if (!byPerson) counted.set(entry, byPerson = new Map());
    let rows = byPerson.get(person);
    if (!rows) {
      rows = entry.moments.filter(({ moment }) => test(moment.mediaMetadata?.title || moment.title)).map(({ moment, videoId }) => ({
        id: String(moment.id), spot: (videoId || moment.url || moment.id) + ' ' + (moment.startSeconds ?? 0), at: Date.parse(moment.createdAt || '') || 0, said: !!String(moment.note || '').trim()
      }));
      if (byPerson.size >= KEPT) byPerson.delete(byPerson.keys().next().value);
      byPerson.set(person, rows);
    }
    return rows;
  }
  // list: [{ share, entry }] 한 사람(주인)의 공개 트리들. 같은 영상의 같은 자리는 한 번만 센다.
  function sum(list, person, test, hearts, now) {
    const seen = new Set(), all = [];
    let likes = 0;
    for (const { share, entry } of list) for (const row of rowsOf(entry, person, test)) {
      likes += hearts.get(share.shareId + '\0' + row.id) || 0;
      if (!seen.has(row.spot)) { seen.add(row.spot); all.push(row); }
    }
    if (!all.length) return null;
    const at = all.map(row => row.at || now).sort((a, b) => a - b);
    return { n: all.length, days: gap(at[0], now), grow: at.length >= MANY ? gap(at[0], at[MANY - 1]) : 0, notes: all.filter(row => row.said).length, likes };
  }
  return { sum };
}
