// 러브트리 친구들이 심은 트리(디자인 11판 content/). 친구는 모두 러브트리가 만든 캐릭터이고, 사람인 척하지 않는다. 회원도 계정도 아니며 서버에 없다.
//   [순간] · [트리] · 찾기를 처음 열 때, 또는 그 트리의 주소(/tree?g=s1000 부터)를 열 때 받는다. 글이 한국어뿐이라 목록에는 한국어 화면에서만 넣는다(flow11.js).
//   자료는 tools/make-crew51.mjs 로 다시 뽑는다. 번호는 나눈 주소가 가리키므로 그 도구가 지킨다.
import { crewKey } from './shelf-star.js';
const FIRST = 1000, CHUNK = 32, SHAPES = ['하트', '멋짐', '귀여움', '별', '물방울'];
let got = null, list = null, by = null;
const json = (name) => fetch('/v51/crew/' + name + '.json').then((r) => { if (!r.ok) throw new Error('crew ' + r.status); return r.json(); });
// 순간의 열쇠: 트리의 이름표와 영상으로 정해, 트리 안의 차례가 바뀌어도 같은 순간을 가리킨다
const keyOf = (s) => { let a = 0x811c9dc5, b = 0x1000193; for (const c of s) { const n = c.charCodeAt(0); a = Math.imul(a ^ n, 0x01000193) >>> 0; b = Math.imul(b ^ n, 0x85ebca6b) >>> 0; } return 's-' + (a.toString(36) + b.toString(36)).slice(0, 9).padEnd(9, '0'); };
// 트리 하나: head = 찾는 글 [이름, [[영상 제목, 속마음, 한마디]]], rest = 나머지 [이름표, 친구, 모양, 꼬리표, [[영상, 시작, 쿵, 길이, 느낌, 모양값]]]
function tree(i, head, rest, d) {
  const [name, said] = head, [id, who, skin, tags, ms] = rest, [friend, face] = d.crew[who], key = 's' + (FIRST + i);
  return { key, given: key, shelf: true, starKey: crewKey(id), crew: friend, room: friend.includes('의 '), name, who: '', kind: 'basic', skin: d.skins[skin], characterId: face, tags, mine: false, loose: [], moments: ms.map(([v, start, hit, len, shape, flag], j) => { const [title = '', memo = '', note = ''] = said[j]; return { id: v, start, hit: start + hit, end: Math.round((start + len) * 10) / 10, whole: !!(flag & 2), vertical: !!(flag & 1), out: false, shape: SHAPES[shape], note, memo, videoTitle: title, momentKey: keyOf(id + v) }; }) };
}
function build(d, rest) {
  by = new Map(); list = [];
  d.trees.forEach((h, i) => { if (!h) return; const t = tree(i, h, rest.trees[i], d); list.push(t); by.set(t.key, t); });
  crew = d.crew; return list;
}
let crew = [];
export const isCrew = (key) => /^s\d{4,}$/.test(String(key || ''));
let head = null; const texts = () => (head ??= json('trees').catch((e) => { head = null; throw e; }));
export const load = () => (got ??= Promise.all([texts(), json('rest')]).then(([d, r]) => build(d, r)).catch((e) => { got = null; throw e; }));
// AI 창의 찾기: 찾는 글만 먼저 받는다. 줄의 at(트리 차례, 순간 차례)으로 나머지를 채운다. 그 전의 id 는 줄을 가르는 자리 표시일 뿐이다. 이미 모두 받았으면 그것을 쓴다
export async function lines() {
  if (list) return list.flatMap((t) => t.moments.map((m) => ({ m, t })));
  const d = await texts();
  return d.trees.flatMap((h, i) => { if (!h) return []; const t = { key: 's' + (FIRST + i), name: h[0], who: '', shelf: true }; return h[1].map(([title = '', memo = '', note = ''], j) => ({ m: { id: i + '.' + j, videoTitle: title, memo, note, momentKey: '' }, t, at: [i, j] })); });
}
// 결과에 들 줄만 온전하게: 그 트리가 든 묶음(32그루씩)만 받는다. 차례는 그대로다
const parts = new Map(), made = new Map();
const part = (c) => { if (!parts.has(c)) parts.set(c, json('rest-' + String(c).padStart(2, '0')).catch((e) => { parts.delete(c); throw e; })); return parts.get(c); };
export async function fill(rows) {
  const d = await texts();
  return Promise.all(rows.map(async (r) => {
    if (!r.at) return r; const [i, j] = r.at;
    if (!made.has(i)) made.set(i, tree(i, d.trees[i], (await part(Math.floor(i / CHUNK)))[i % CHUNK], d));
    const t = made.get(i); return { m: t.moments[j], t };
  }));
}
export const trees = () => list || [];
// 친구 자신의 소개 한 줄은 이미 담긴 고정 자료에서 읽는다. 회원 글이나 서버 자료가 아니다.
export const word = (name) => crew.find(([who]) => who === name)?.[2] || '';
export const one = (key) => by?.get(String(key)) || null;
// 트리 화면이 여는 것: 추천 트리와 같은 모양(번호는 given 에만 있다)
export async function open(key) { await load(); const t = one(key); return t && { ...t, key: '' }; }
// 친구들이 주고받은 말. 댓글이 아니라 화면 자료라 수에 세지 않는다(words.js)
const kept = new Map();
export async function says(key) {
  await load(); const n = Number(String(key).slice(1)) - FIRST, c = Math.floor(n / CHUNK), t = one(key); if (!t) return [];
  if (!kept.has(c)) kept.set(c, json('says-' + String(c).padStart(2, '0')).catch((e) => { kept.delete(c); throw e; }));
  return ((await kept.get(c))[n % CHUNK] || []).flatMap((l, i) => l.map(([w, text]) => [key, t.moments[i].momentKey, 'crew:' + crew[w][1] + ':' + crew[w][0], text]));
}
