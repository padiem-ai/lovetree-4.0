// #3376: 에이전트가 찾는 상자를 디자인 11판의 agent/crew.json 에서 다시 나눈다. 수와 판(head.json), 찾는 글(text.json), 영상 번호 조각(0.json …).
// 실행: 저장소 루트에서 node tools/make-agentbox51.mjs <디자인 실행본 폴더>
import { readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';

const D = process.argv[2]; if (!D) throw new Error('디자인 실행본 폴더를 적어 주세요');
const OUT = 'public/v51/agent/box/', SIZE = 1024, L = JSON.parse(readFileSync(D + '/agent/crew.json', 'utf8'))['줄'];
for (const r of L) if (!/^[\w-]{11}$/.test(r[0]) || ![0, 1, 2].includes(r[10])) throw new Error('모르는 줄 ' + JSON.stringify(r));
const col = (i) => L.map((r) => r[i]), v = createHash('sha1').update(JSON.stringify(L)).digest('hex').slice(0, 8);
for (const f of readdirSync(OUT)) if (/^\d+\.json$/.test(f)) rmSync(OUT + f);
const count = [0, 1, 2].map((g) => L.filter((r) => r[10] === g).length); writeFileSync(OUT + 'head.json', JSON.stringify({ v, count }));
// 상자에 적힌 수는 자료의 머리에 적힌 것이 아니라 줄을 센 것이다
writeFileSync(OUT + 'text.json', JSON.stringify({ v, size: SIZE, count, who: col(1), title: col(2), seat: col(3), day: col(7), kind: col(8), tall: col(9).map((x) => (x ? 1 : 0)).join(''), group: col(10).join('') }));
let n = 0; for (let i = 0; i < L.length; i += SIZE, n += 1) writeFileSync(OUT + n + '.json', JSON.stringify(L.slice(i, i + SIZE).map((r) => [r[0], r[4], r[5], r[6]])));
console.log('줄', L.length, '조각', n, '판', v);
