// #3376: 러브트리 친구들이 심은 트리(디자인 11판 content/trees.json · crew.json)를 5.1 의 고정 자료로 뽑는다. 서버와 표는 쓰지 않는다.
//   public/v51/crew/trees.json   — 친구들과, 찾는 데 드는 글(트리 이름 · 영상 제목 · 속마음 · 한마디). AI 창은 이것만 먼저 받는다
//   public/v51/crew/rest.json    — 나머지(영상 번호 · 구간 · 꼬리표). [순간]이나 [트리], 찾기를 처음 열 때 위의 것과 함께 받는다
//   public/v51/crew/rest-NN.json — rest.json 을 32그루씩 나눈 것. AI 창이 답에 낼 순간의 묶음만 받는다
//   public/v51/crew/says-NN.json — 친구들이 주고받은 말. 그 트리를 열 때 그 묶음 하나만 받는다
// 실행: 저장소 루트에서 node tools/make-crew51.mjs [디자인 content 폴더]
// 트리의 번호(s1000 부터)는 나눈 주소가 가리키므로, 이미 뽑아 둔 파일의 차례를 지키고 새 트리는 맨 뒤에 붙인다. 빠진 트리의 자리는 비워 둔다.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';

const D = process.argv[2]; if (!D) { console.error('디자인의 content 폴더를 적어 주세요'); process.exit(2); }
const OUT = 'public/v51/crew/', CHUNK = 32, SHAPES = ['하트', '멋짐', '귀여움', '별', '물방울'], SKINS = [];
const crew = JSON.parse(readFileSync(D + '/crew.json', 'utf8')), trees = JSON.parse(readFileSync(D + '/trees.json', 'utf8'));
const who = new Map(crew.map((c, i) => [c.who, i])), by = new Map(trees.map((t) => [t.key, t]));
const old = existsSync(OUT + 'rest.json') ? JSON.parse(readFileSync(OUT + 'rest.json', 'utf8')).trees.map((t) => t?.[0] ?? null) : [];
const order = [...old, ...trees.map((t) => t.key).filter((k) => !old.includes(k))];
const at = (list, x) => { let i = list.indexOf(x); if (i < 0) i = list.push(x) - 1; return i; }, n1 = (x) => Math.round((Number(x) || 0) * 10) / 10;
const row = (m) => {
  if (!/^[\w-]{11}$/.test(m.id)) throw new Error('유튜브 번호가 아닙니다: ' + m.id); const start = n1(m.start), hit = n1(m.hit ?? m.start), end = n1(m.end);
  const r = [m.id, start, n1(hit - start), n1(end - start), Math.max(0, SHAPES.indexOf(m.shape)), (m.vertical ? 1 : 0) + (m.whole ? 2 : 0), String(m.title || '').slice(0, 64), m.memo || '', m.note || '']; while (r.at(-1) === '') r.pop(); return r;
};
const rows = order.map((k) => { const t = by.get(k); if (!t) return null; if (!who.has(t.who)) throw new Error('모르는 친구: ' + t.who); return [k, t.name, who.get(t.who), at(SKINS, t.skin || 'mind'), t.tags || [], t.moments.map(row)]; });
mkdirSync(OUT, { recursive: true });
const lines = (l) => '[\n' + l.map((r) => JSON.stringify(r)).join(',\n') + '\n]';
const texts = rows.map((r) => r && [r[1], r[5].map((m) => { const t = [m[6] || '', m[7] || '', m[8] || '']; while (t.at(-1) === '') t.pop(); return t; })]);
const rest = rows.map((r) => r && [r[0], r[2], r[3], r[4], r[5].map((m) => m.slice(0, 6))]);
writeFileSync(OUT + 'trees.json', '{"crew":' + JSON.stringify(crew.map((c) => [c.name, c.face, c.word])) + ',"skins":' + JSON.stringify(SKINS) + ',"trees":' + lines(texts) + '}\n');
writeFileSync(OUT + 'rest.json', '{"trees":' + lines(rest) + '}\n');
for (let c = 0; c * CHUNK < rest.length; c += 1) writeFileSync(OUT + 'rest-' + String(c).padStart(2, '0') + '.json', lines(rest.slice(c * CHUNK, (c + 1) * CHUNK)) + '\n');
let said = 0;
for (let c = 0; c * CHUNK < order.length; c += 1) {
  const part = order.slice(c * CHUNK, (c + 1) * CHUNK).map((k) => (by.get(k)?.moments || []).map((m) => (m.says || []).map(([w, text]) => { if (!who.has(w)) throw new Error('모르는 친구: ' + w); said += 1; return [who.get(w), text]; })));
  writeFileSync(OUT + 'says-' + String(c).padStart(2, '0') + '.json', '[\n' + part.map((x) => JSON.stringify(x)).join(',\n') + '\n]\n');
}
console.log('친구', crew.length, '트리', rows.filter(Boolean).length, '순간', rows.reduce((n, r) => n + (r ? r[5].length : 0), 0), '말', said);
