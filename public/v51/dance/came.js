// 따라 하기를 연 주소(?from=vip&v=영상&t=초&stage=공연&seat=자리)를 읽는다. 주소에 실린 값은 믿지 않는다:
//   다가가기에서 방금 누른 것이면 그쪽이 적어 둔 자리(vip1633.view)와 맞는지 보고, 아니면 우리 공연 목록에 있는 영상인지 본다.
//   초는 적어 둔 초와 같거나 목록의 영상 길이보다 짧을 때만 쓴다. 길이를 모르면 처음부터.
//   이름을 가린 공연에서는 공연과 자리 대신 b=1 만 온다. 적어 둔 자리가 없으면 어디였는지 알 수 없으니 목록으로 간다.
const ID = /^[\w-]{11}$/, SEAT = /^[a-z]\d{1,2}$/, VIP = '/v51/vip/', LIST = VIP + '?list=1';

// 주소와 적어 둔 자리만 보고 아는 것. same: 다가가기에서 보던 바로 그 자리
export function read(search, view) {
  const q = new URLSearchParams(search), v = q.get('v') || '', t = q.get('t'), stage = q.get('stage') || '', seat = q.get('seat') || '';
  const id = ID.test(v) ? v : '', blind = q.get('b') === '1', put = q.has('stage') || q.has('seat');
  const spot = blind ? Array.isArray(view?.blind) : !put || (view?.show === stage && view?.seat === seat && !view?.blind);
  return { vip: q.get('from') === 'vip', asked: q.has('v'), v: id, t: t === null ? null : /^\d{1,5}$/.test(t) ? +t : 0, blind, put, stage: stage.length <= 200 ? stage : '', seat: SEAT.test(seat) ? seat : '', same: !!id && view?.state === 'seat' && view.v === id && spot };
}
// 우리 공연 목록에서 찾는다(경기에는 따라 하기가 없다). 있으면 그 영상의 길이(모르면 0), 없으면 null
export function find(data, id) {
  let long = null;
  for (const show of data?.무대 || []) if (!show.종류) for (const seat of show.자리들 || []) if (seat.id === id) long ||= seat.길이초 || 0;
  return long;
}
// 그 영상이 든 공연의 수
export const many = (data, id) => (data?.무대 || []).filter((show) => !show.종류 && (show.자리들 || []).some((seat) => seat.id === id)).length;
// 쓸 수 있는 초. known: 다가가기가 적어 둔 초
export const second = (t, long, known) => (t === null || (known >= 0 && t === Math.floor(known)) || t < long ? t : 0);
// 다가가기의 어디로 돌아가나(지나온 길이 없을 때). 공연과 자리가 맞는지는 다가가기가 다시 본다
export function way(c) {
  if (!c?.v || c.blind) return LIST;
  const q = VIP + '?v=' + c.v + '&t=' + (c.t || 0);
  if (c.put) return c.stage && c.seat ? q + '&stage=' + encodeURIComponent(c.stage) + '&seat=' + c.seat : LIST;
  return c.shows === 1 ? q : LIST;
}
const seen = () => { try { return JSON.parse(sessionStorage.getItem('vip1633.view')); } catch { return null; } };

// 열어도 되는 영상과 초. 목록에 없으면 v 가 비어 있다
export async function came() {
  const view = seen(), c = read(location.search, view); if (!c.v) return c;
  if (c.same && c.t !== null && c.t === Math.floor(view.sec)) return c;
  const data = await fetch(VIP + 'data.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null), long = find(data, c.v);
  if (long === null && !c.same) return { ...c, v: '' };      // 적어 둔 자리의 영상은 내가 붙인 것일 수 있다
  return { ...c, t: second(c.t, long || 0, c.same ? view.sec : undefined), shows: many(data, c.v) };
}
// 다가가기로 돌아가기: 보던 자리가 그대로 있으면 지나온 길을 거슬러 가고(뒤로를 또 눌러도 여기로 오지 않는다), 없으면 그 영상의 자리를 연다
export function toSeat(known) {
  const c = read(location.search, seen());
  if (!c.same) { location.href = way(known || c); return; }
  try {
    const l = navigation.entries(), here = navigation.currentEntry.index;
    for (let i = here - 1; i >= 0; i -= 1) {
      const u = new URL(l[i].url), path = u.origin === location.origin ? u.pathname : '';
      if (path === '/v51/dance/') continue;
      if (path !== VIP) break;
      const r = navigation.traverseTo(l[i].key); r.committed.catch(() => { location.href = VIP; }); r.finished.catch(() => {}); return;
    }
  } catch { /* 지나온 길을 알 수 없는 브라우저 */ }
  location.href = VIP;
}
