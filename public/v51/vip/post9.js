// 다가가기의 회원 글(방송 · 편집 · 직캠 · 투표 · 요청 · 속마음)이 서버와 말하는 한 곳.
// 표가 아직 없으면 서버가 on: false 로 답한다. 그때와 서버가 없는 미리 보기에서는 단추와 자리를 보이지 않는다.

async function once(method, path, body) {
  const r = await fetch(path, { method, credentials: 'same-origin', cache: 'no-store', headers: { accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const v = (r.headers.get('content-type') || '').includes('json') ? await r.json().catch(() => null) : null;
  if (r.ok && v) return v;
  throw Object.assign(new Error(String(r.ok ? 503 : r.status)), { code: v?.error?.code || '', say: v?.error?.message || '', none: r.ok || r.status === 404 });
}
/** 보낸다. 기록을 한 번도 저장하지 않은 회원이면 빈 기록을 먼저 만들고 한 번만 다시 보낸다. silent: 누른 것이 아니라 뒤에서 적는 것이라 약관 창을 띄우지 않는다. */
export async function call(method, path, body, { silent = false } = {}) {
  try { return await once(method, path, body); } catch (e) {
    if (e.code !== 'workspace_required') throw e;
    if (!silent) await window.VipMember?.me?.().catch(() => null);      // 약관을 묻는 창까지 준비한다
    const { firstRecord } = await import('../first-record.mjs'); if (!await firstRecord({ silent })) throw e;
    return once(method, path, body);
  }
}
// 켜졌는지: 표 묶음마다 하나씩 묻는다. 방송국은 없는 공연을 물어 목록을 받지 않는다. 투표 · 요청 · 직캠은 한 묶음이다
const ASK = { casts: '/api/v5/casts?stage=' + '-'.repeat(11), seats: '/api/v5/fan-seats' }, had = {}, off = {};
/** 켜졌으면 그 답, 꺼졌거나 서버가 없으면 null. */
export const open = (name) => (had[name] ??= once('GET', ASK[name]).then((v) => { off[name] = v.on !== true; return off[name] ? null : v; }).catch((e) => { off[name] = !!e.none; delete had[name]; return null; }));
/** 정말 꺼졌는지. 잠깐 답이 없는 것(끊김 · 너무 많이 부름 · 서버 오류)은 꺼진 것이 아니다. */
export const gone = async (name) => !await open(name) && off[name];
/** 막힌 까닭은 서버가 준 말로(제한 중 · 너무 많이 보냄), 나머지는 화면의 말로 알린다. */
export const why = (e, guest, other) => (e.message === '401' ? guest : (e.message === '403' || e.message === '429') && e.say ? e.say : other);
/** 확인이 끝난 직캠을 그 공연의 자리에 앉힌다. 손님에게는 누가 보냈는지 오지 않는다. */
export function seat(shows, seats) {
  for (const f of seats || []) {
    const m = shows.find((x) => !x.종류 && x.자리들[0].id === f.stage);
    if (!m || m.자리들.some((x) => x.id === f.video)) continue;
    const who = f.handle ? named(f) : '';
    m.자리들.push({ 자리: f.title || window.VW('give1'), id: f.video, '올린 곳': f.own ? (who ? window.VW('give2', { who }) : window.VW('give3')) : who ? window.VW('give4', { who }) : window.VW('give5'), 차이: f.gap });
  }
}
/** 회원의 이름. 시험용 AI 계정이면 그렇다고 밝힌다(다른 화면과 같은 말). */
export const named = (x) => (x.aiTester ? window.VW('air1', { who: x.handle }) : x.handle);
window.VipPost = { call, open, why, seat, named };
