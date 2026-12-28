// 추천 트리의 즐겨찾기. 목록의 번호(s0 · s1000 …)는 자리라서 차례가 바뀌면 다른 트리를 가리킨다. 그래서 자료에 적힌 이름표로 열쇠를 만든다.
//   회원의 것만, 서버(/api/v5/stars)에 둔다. 표가 아직 없으면 별을 보이지 않는다.
import { call } from './vip/post9.js';

// 서버가 받는 글자(영문 · 숫자 · - · _)로 옮긴다. 다른 글자는 번호로 적어 서로 다른 이름표가 같은 열쇠가 되지 않는다
const plain = (id) => String(id).replace(/[^A-Za-z0-9-]/gu, (c) => '_' + c.codePointAt(0).toString(16) + '_');
/** 러브트리 친구들의 트리(crew51.js). */
export const crewKey = (id) => 'c-' + plain(id);
/** 러브트리 추천 트리(data51.js). 이름표(boardId)가 없는 처음 열한 그루는 첫 순간의 열쇠를 쓴다. 묶음 이름에서 나오고 댓글이 가리켜서 바뀌지 않는다. */
export const siteKey = (t) => 'g-' + plain(t.boardId || t.moments[0].momentKey);

let on = false, keys = new Set();
export const live = () => on;
export const has = (t) => on && keys.has(t.starKey);
export async function load(member) {
  const got = member ? await call('GET', '/api/v5/stars').catch(() => null) : null;
  on = got?.on === true; keys = new Set(on ? got.stars : []);
}
export async function flip(t) {
  const to = !keys.has(t.starKey); await call('PUT', '/api/v5/stars', { key: t.starKey, on: to });
  if (to) keys.add(t.starKey); else keys.delete(t.starKey);
}
