// 러브트리 친구들이 심은 트리(디자인 11판 content/). 친구는 모두 러브트리가 만든 캐릭터이고, 사람인 척하지 않는다. 회원도 계정도 아니며 서버에 없다.
//   [순간] · [트리] · 찾기를 처음 열 때, 또는 그 트리의 주소(/tree?g=s1000 부터)를 열 때 받는다. 글이 한국어뿐이라 목록에는 한국어 화면에서만 넣는다(flow11.js).
//   자료는 tools/make-crew51.mjs 로 다시 뽑는다. 번호는 나눈 주소가 가리키므로 그 도구가 지킨다.
import { crewKey } from './shelf-star.js';
const FIRST = 1000, CHUNK = 32, SHAPES = ['하트', '멋짐', '귀여움', '별', '물방울'];
let got = null, list = null, by = null;
const json = (name) => fetch('/v51/crew/' + name + '.json').then((r) => { if (!r.ok) throw new Error('crew ' + r.status); return r.json(); });
// 순간의 열쇠: 트리의 이름표와 영상으로 정해, 트리 안의 차례가 바뀌어도 같은 순간을 가리킨다
const keyOf = (s) => { let a = 0x811c9dc5, b = 0x1000193; for (const c of s) { const n = c.charCodeAt(0); a = Math.imul(a ^ n, 0x01000193) >>> 0; b = Math.imul(b ^ n, 0x85ebca6b) >>> 0; } return 's-' + (a.toString(36) + b.toString(36)).slice(0, 9).padEnd(9, '0'); };
function build(d) {
  by = new Map(); list = [];
  d.trees.forEach((r, i) => {
    if (!r) return; const [id, name, who, skin, tags, ms] = r, [friend, face] = d.crew[who], key = 's' + (FIRST + i);
    const t = { key, given: key, shelf: true, starKey: crewKey(id), crew: friend, room: friend.includes('의 '), name, who: '', kind: 'basic', skin: d.skins[skin], characterId: face, tags, mine: false, loose: [], moments: ms.map(([v, start, hit, len, shape, flag, title, memo = '', note = '']) => ({ id: v, start, hit: start + hit, end: Math.round((start + len) * 10) / 10, whole: !!(flag & 2), vertical: !!(flag & 1), out: false, shape: SHAPES[shape], note, memo, videoTitle: title, momentKey: keyOf(id + v) })) };
    list.push(t); by.set(key, t);
  });
  crew = d.crew; return list;
}
let crew = [];
export const isCrew = (key) => /^s\d{4,}$/.test(String(key || ''));
export const load = () => (got ??= json('trees').then(build).catch((e) => { got = null; throw e; }));
export const trees = () => list || [];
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
