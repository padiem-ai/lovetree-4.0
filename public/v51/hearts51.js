// 러브트리 친구 트리 · 추천 트리 순간의 내 [공감]. 화면 파일에 든 트리라 서버에 그 순간이 없다. 내 체험 기록(/api/v5/keep 의 hearts)에만 남기고
//   수는 적지 않는다(셀 수 없다). 순위와 회원의 공감 수에도 들어가지 않는다. 손님은 누르기 전에 로그인 창이 뜬다(tree.js · reel-view.js).
import {siteKey} from '/v51/shelf-star.js';
const PATH = '/api/v5/keep', SHELF = /^s(\d{1,2}|\d{4,})$/, marked = new Set();
let held = null;
// 트리 번호(s3 · s1000)는 자리라서 차례가 바뀌면 다른 트리다. 즐겨찾기와 같은 이름표 열쇠에 순간 열쇠를 붙인다
async function keyOf(tree, moment) {
  const n = +tree.slice(1);
  if (n >= 1000) { const t = await (await import('/v51/crew51.js')).open(tree); if (!t) throw fail(404); return t.starKey + '|' + moment; }
  if (typeof Data51 === 'object') await Data51.full(tree);
  const t = SITE.trees[n]; if (!t) throw fail(404);
  return siteKey(t) + '|' + moment;
}
const fail = (status, code = '') => Object.assign(new Error(String(status)), {status, code});
async function send(body) {
  if (body && globalThis.Agree?.gate) await Agree.gate(PATH, {method: 'PUT', body});
  const res = await fetch(PATH, {method: body ? 'PUT' : 'GET', credentials: 'same-origin', headers: {accept: 'application/json', ...(body ? {'content-type': 'application/json'} : {})}, ...(body ? {body: JSON.stringify(body)} : {})});
  const got = await res.json().catch(() => null);
  if (!res.ok) { ServerApi.notifySanction?.(got?.error?.code, res.status); throw fail(res.status, got?.error?.code); }
  return got;
}
// 내 것은 30초 동안 한 번만 읽는다. 다른 기기에서 누른 것은 그 뒤에 다시 연 순간부터 보인다
function mine() {
  const who = Store.nick || '';
  if (!held || held.who !== who || performance.now() - held.at > 30000) {
    const job = send().then((got) => new Set(Object.keys(got?.data?.hearts || {})));
    held = {who, at: performance.now(), job}; job.catch(() => { if (held?.job === job) held = null; });
  }
  return held.job;
}
// 그 순간을 그릴 때: 내가 누른 것이면 눌림으로 바꾸고 다시 그리게 한다
export async function fill(tree, m, again) {
  if (!Store.nick || !SHELF.test(tree) || marked.has(m)) return;
  marked.add(m);
  try { const key = await keyOf(tree, m.momentKey), on = (await mine()).has(key); if (marked.has(m) && m.liked === undefined) { m.liked = on; if (on) again(); } }      // 읽는 사이에 누른 것은 덮지 않는다
  catch { marked.delete(m); }
}
export async function flip(tree, moment, on) {
  const key = await keyOf(tree, moment);
  for (let turn = 0, first = false; turn < 4; turn += 1) {
    const {data = {}, rev = 0} = await send(), hearts = {...data.hearts};
    if (on) hearts[key] = {at: Date.now()}; else delete hearts[key];
    try { await send({data: {...data, hearts}, rev}); held = {who: Store.nick || '', at: performance.now(), job: Promise.resolve(new Set(Object.keys(hearts)))}; return {likes: 0}; }
    catch (e) {
      if (e.code === 'keep_conflict') continue;
      // 기록을 한 번도 저장하지 않은 회원: 빈 기록을 먼저 만든다
      if (e.code === 'workspace_required' && !first && await (await import('/v51/first-record.mjs')).firstRecord({silent: true})) { first = true; continue; }
      throw e;
    }
  }
  throw fail(409);
}
addEventListener('lt:left', () => { held = null; for (const m of marked) delete m.liked; marked.clear(); });
