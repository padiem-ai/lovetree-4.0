// 따라 하기를 연 주소(?from=vip&v=영상&t=초)를 읽는다. 주소에 실린 값은 믿지 않는다:
//   다가가기에서 방금 누른 것이면 그쪽이 적어 둔 자리(vip1633.view)와 맞는지 보고, 아니면 우리 공연 목록에 있는 영상인지 본다.
const ID = /^[\w-]{11}$/;

// 주소와 적어 둔 자리만 보고 아는 것. same: 다가가기에서 보던 바로 그 영상
export function read(search, view) {
  const q = new URLSearchParams(search), v = q.get('v') || '', t = q.get('t');
  const id = ID.test(v) ? v : '';
  return { vip: q.get('from') === 'vip', asked: q.has('v'), v: id, t: t === null ? null : /^\d{1,5}$/.test(t) ? +t : 0, same: !!id && view?.state === 'seat' && view.v === id };
}
// 우리 공연 목록에서 찾는다(경기에는 따라 하기가 없다). 있으면 그 영상의 길이(모르면 0), 없으면 null
export function find(data, id) {
  for (const show of data?.무대 || []) if (!show.종류) for (const seat of show.자리들 || []) if (seat.id === id) return seat.길이초 || 0;
  return null;
}
const seen = () => { try { return JSON.parse(sessionStorage.getItem('vip1633.view')); } catch { return null; } };

// 열어도 되는 영상과 초. 목록에 없으면 v 가 비어 있다
export async function came() {
  const c = read(location.search, seen()); if (!c.v || c.same) return c;
  const data = await fetch('/v51/vip/data.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null), long = find(data, c.v);
  if (long === null) return { ...c, v: '' };
  return { ...c, t: long && c.t >= long ? 0 : c.t };
}
// 다가가기로 돌아가기: 보던 자리가 그대로 있으면 지나온 길을 거슬러 가고(뒤로를 또 눌러도 여기로 오지 않는다), 없으면 그 영상의 자리를 연다
export function toSeat(known) {
  const c = read(location.search, seen()), plain = '/v51/vip/';
  if (!c.same) { location.href = known?.v ? plain + '?v=' + known.v + '&t=' + (known.t || 0) : plain; return; }
  try {
    const l = navigation.entries(), here = navigation.currentEntry.index;
    for (let i = here - 1; i >= 0; i -= 1) {
      const u = new URL(l[i].url), path = u.origin === location.origin ? u.pathname : '';
      if (path === '/v51/dance/') continue;
      if (path !== plain) break;
      const r = navigation.traverseTo(l[i].key); r.committed.catch(() => { location.href = plain; }); r.finished.catch(() => {}); return;
    }
  } catch { /* 지나온 길을 알 수 없는 브라우저 */ }
  location.href = plain;
}
