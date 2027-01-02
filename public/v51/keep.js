// 5 · 5.1: 기기에 두는 값의 주인, 다시 심기, 나가기. store.js 가 부르고 kit 을 건넨다.
// 손님으로 담은 것은 이 기기에서 처음 로그인한 회원의 것이 된다. 로그인이 확인되면 그 회원을 주인으로 적고, 주인이 다르면 심지도 보여 주지도 않는다.
// 주인은 바뀌지 않는 계정 값으로 견준다. 그 값을 그대로 두지 않고 되돌릴 수 없는 표시(mark)만 적는다.
//   lt72.draft : 손님이 담은 것({…, guest:true}). guest 가 없으면 이 규칙이 생기기 전의 값이다.
//   lt72.drafts: 회원이 아직 심지 못한 것 [{id, owner, wait, …초안}]. wait 는 손님 화면을 한 번 지나 로그인할 때까지 심지 않는 옛 값이다.
export const markOf = (who) => tagOf(who ? ServerApi.subject?.() || 'name:' + who.name : '');
export async function tagOf(id) {
  if (!id) return '';
  try { const b = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('lt51 ' + id))); return Array.from(b.slice(0, 16), (x) => x.toString(16).padStart(2, '0')).join(''); }
  catch { let h = 0x811c9dc5; for (const c of 'lt51 ' + id) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0; return 'f' + h.toString(36); }
}
// 순간 말고 회원마다 달라야 하는 값. 로그인이 풀리면 따로 치워 두었다가 같은 회원이 돌아오면 되돌리고, 다른 회원이 오면 삭제한다.
const KEPT = [['local', 'lt72.owner', ['lt72.rooms', 'lt72.newOpen', 'lt72.news', 'lt72.newsOff', 'lt72.walks', 'lt72.scenes11', 'lt72.pitch11', 'lt72.firstLook']],
  ['session', 'lt51.owner', ['lt72.make51', 'lt72.remake', 'lt5.hubPlan', 'lt5.askSaid', 'lt5.linkMemo', 'lt51.playlistPending', 'lt51.safeComments', 'lt51.safePending', 'lt51.mine', 'lt72.guest', 'lt51.reelText', 'lt51.noteEdit']]];
function eachStore(work) { for (const [kind, name, keys] of KEPT) try { work(kind === 'local' ? localStorage : sessionStorage, name, keys); } catch {} }
const read = (box, name) => { try { return JSON.parse(box.getItem(name) || '{}') || {}; } catch { return {}; } };
const putAway = (box, keys) => { const out = {}; for (const k of [...keys, ...Object.keys(box).filter((k) => k.startsWith('lt72.host.') || k.startsWith('lt72.own.'))]) { const v = box.getItem(k); if (v !== null) out[k] = v; box.removeItem(k); } return out; };
const put = (key, v) => storeLocal(key, v ? JSON.stringify(v) : null);
// 불러온 직후: 로그인한 회원이면 주인을 적고, 확인된 손님이면 손님 것으로 표시한다.
export function settle(s, guest) {
  const mark = s.mark();
  if (mark) {
    const v = readJson('draft', null), r = readJson('result', null);
    if (s.goodDraft(v)) { const { guest: mine, ...d } = v; s.setHeld([...s.held(), { ...d, id: newKey(), owner: mark, ...(mine ? {} : { wait: true }) }]); put('draft', null); }
    if (r && typeof r === 'object' && !r.owner) { const { guest: mine, ...d } = r; put('result', { ...d, owner: mark, ...(mine ? {} : { wait: true }) }); }
    eachStore((box, name, keys) => {
      const was = read(box, name);
      if (was.owner && was.owner !== mark && !was.away) putAway(box, keys);
      if (was.owner === mark && was.away) for (const [k, x] of Object.entries(was.away)) if (box.getItem(k) === null) box.setItem(k, x);
      box.setItem(name, JSON.stringify({ owner: mark }));
    });
  } else if (guest) {
    for (const k of ['draft', 'result']) { const v = readJson(k, null); if (v && typeof v === 'object' && !v.owner && !v.guest) put(k, { ...v, guest: true }); }
    if (s.held().some((x) => x.wait)) s.setHeld(s.held().map(({ wait, ...x }) => x));
    const r = readJson('result', null); if (r?.wait) { const { wait, ...d } = r; put('result', d); }
    eachStore((box, name, keys) => { const was = read(box, name); if (was.owner && !was.away) box.setItem(name, JSON.stringify({ owner: was.owner, away: putAway(box, keys) })); });
  }
}
// 4.1 이 이 기기에 적어 둔 회원의 선택. 4.1 의 로그아웃도 같은 목록을 비운다(/v41/workspace-cache.mjs).
const CHOICES = ['lt41.myArtists', 'lt41.momentArtist', 'lt41.quickAddTarget', 'lt41.quickAddTreeId',
  'lt41.momentScope', 'lt41.lastAddPlace', 'lt41.lastAddPlaceOrigin', 'lt41.detailedAddTreeId'];
// 따라 하기(/v51/dance/)에서 고른 캐릭터 · 배경 · 조명 · 음악과 주인 표시(lt72.dance.*). 이 회원이 고른 것이라 나가면 함께 삭제한다.
const danceKeys = () => { try { return Object.keys(localStorage).filter((k) => k.startsWith('lt72.dance.')); } catch { return []; } };
const dropKey = (k) => { try { localStorage.removeItem(k); } catch {} };
// 다가가기(/v51/vip/)가 vip1633.* 에 적는 것. 보기 설정 말고는 모두 회원의 것이다: 순간 · 티켓 · 붙인 자리 · 남긴 말 · 공연 기록 · 본 자리 · 부른 이름.
// 치워 둔 것(vip1633.away.<주인>)은 그 회원이 나갈 때만 삭제한다.
const VIP_SET = /^vip1633\.(?:ahead|loop|sort|ticketMat|autoTold|stickTold|howTold|eyeTap|turned|hitVol|walked|entered|enteredT|away\..*)$/;
export const vipKeys = (box) => Object.keys(box).filter((k) => k.startsWith('vip1633.') && !VIP_SET.test(k));
export function dropVip(mark = '') {
  for (const kind of ['localStorage', 'sessionStorage']) try {
    const box = globalThis[kind]; for (const k of [...vipKeys(box), 'lt72.seenVip', 'lt72.vipFrom', 'lt72.at', 'lt72.sel', 'vip1633.away.' + mark]) box.removeItem(k);
  } catch {}
}
// 이 회원의 것을 이 기기에서 삭제한다(나가기 · 탈퇴).
export function forget(s) {
  const mark = s.mark(); s.setHeld(s.held().filter((x) => x.owner !== mark)); if (!readJson('result', null)?.guest) put('result', null); put('pendingPlay', null);
  eachStore((box, name, keys) => { putAway(box, keys); box.removeItem(name); }); for (const k of [...CHOICES, ...danceKeys()]) dropKey(k);
  // #3213: 체험 기록(/v51/keep11.js)도 나가면 이 기기에서 비운다. 체험 화면을 거치지 않고 나가도 지워지게 여기서 함께 지운다.
  try {
    for (const key of [...Object.keys(localStorage)]) if (key.startsWith('lt72.keep11.') || key.startsWith('lt72.seen.') || key.startsWith('lt72.recent.') || key.startsWith('lt72.finds.') || key.startsWith('lt72.feelAsk.') || key.startsWith('lt72.seenTaste.')) localStorage.removeItem(key);
    for (const key of ['lt72.dance.chars', 'lt72.dance.list', 'lt72.me.taste']) localStorage.removeItem(key);
    indexedDB.deleteDatabase('lt-dance');      // 따라 하기의 내 춤(움직임 숫자)
    try { localStorage.removeItem('lt72.ytBad'); localStorage.removeItem('lt72.ytOk'); globalThis.Gone51?.clear?.() } catch {}      // #3376: 볼 수 없는 영상 확인 기록
  } catch {}
  dropVip(mark);
  dispatchEvent(new Event('lt:left'));
}
// 나가기: 아직 심지 못한 순간이 있으면 먼저 한 번 심어 본다. 그래도 남으면 묻고, 머무르면 false 를 돌려준다.
export async function out(s) {
  const race = (job, ms) => Promise.race([job, new Promise((r) => setTimeout(r, ms))]);
  if (s.own().length) await race(s.replant(), 6000);
  const n = s.own(true).reduce((sum, d) => sum + d.moments.length, 0);
  if (n && !await LT.ask(T('out_unsaved', { n }), { okLabel: T('logOut'), cancelLabel: T('out_stay') })) return false;
  await race(s.retry(), 3000); return true;
}

// 한 탭에서만 심는다. 다른 탭이 심고 있으면 저절로 심을 때는 그 탭에 맡기고(ifAvailable), 직접 심을 때는 기다린다.
const oneTab = (work, opt) => (navigator.locks?.request ? navigator.locks.request('lt51-plant', opt, (lock) => (lock ? work() : null)) : work());
// 메모와 느낌은 순간 다음에 따로 간다. 서버가 아직 받지 못한 칸이 남았는지 본다.
const unsent = (key) => { try { return !!JSON.parse(localStorage.getItem('lt5.extra.' + ServerApi.subject()) || '{}')?.unsent?.[key]; } catch { return false; } };

// 서버의 목록을 새로 읽어 이미 심긴 순간은 다시 심지 않는다. 서버가 저장했다고 답한 뒤에만 기기에서 비운다.
async function plantOwn(s) {
  let last = null; await s.load();
  for (const d of s.own()) {
    const at = d.moments.at(-1).momentKey, there = new Map(s.trees().flatMap((t) => t.moments.map((m) => [m.momentKey, { t, m }]))), left = d.moments.filter((m) => !there.has(m.momentKey)), keys = new Set();
    for (const m of d.moments) {
      const had = there.get(m.momentKey); if (!had) continue; keys.add(had.t.key);
      const more = { ...(m.memo && !had.m.memo ? { memo: m.memo } : {}), ...(m.shape && !had.m.shape ? { shape: m.shape } : {}) };
      if (Object.keys(more).length) await account.change(had.t.key, m.momentKey, more);
    }
    let key = [...keys][0] || s.basic(d.name)?.key || '';
    if (left.length) { if (key) await account.add(key, left); else key = (await account.save({ name: d.name, skin: d.skin || '', moments: d.moments, looks: d.looks || {}, loose: d.loose || [] })).key; keys.add(key); }
    await s.load();
    // 순간과 메모가 모두 서버에 간 것만 비운다. 심는 동안 고친 초안은 남겨 두고 다음에 다시 견준다.
    const now = new Map(s.trees().flatMap((t) => t.moments.map((m) => [m.momentKey, m]))), done = d.moments.every((m) => now.has(m.momentKey) && (!m.memo || now.get(m.momentKey).memo));
    if (done && ![...keys].some(unsent)) { const was = JSON.stringify(d); s.setHeld(s.held().filter((x) => x.id !== d.id || JSON.stringify(x) !== was)); }
    last = { path: '/tree?t=' + key, at };
  }
  return last;
}
// 저절로 다시 심기: 약관을 묻는 창은 띄우지 않는다.
export const replant = async (s) => (globalThis.Agree && !await Agree.clear() ? null : oneTab(() => plantOwn(s), { ifAvailable: true }));
// 직접 심기: 약관을 묻고 심는다. 묻는 동안 다른 데서 먼저 심었으면 그 자리로 간다.
export async function plant(s, at) {
  if (globalThis.Agree && !await Agree.ask()) throw Object.assign(Error('503'), { code: 'agreement_needed' });
  const spot = await oneTab(() => plantOwn(s), { signal: AbortSignal.timeout(20000) }), had = !spot && s.trees().find((t) => t.moments.some((m) => m.momentKey === at));
  if (!spot && !had) throw Error('503');
  return spot || { path: '/tree?t=' + had.key, at };
}
