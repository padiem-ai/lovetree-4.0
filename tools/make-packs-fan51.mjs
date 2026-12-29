// 놀이의 편을 디자인 11판의 packs_fan.js 에서 다시 뽑는다(#3376).
//   public/v51/limone/packs-fan.mjs   — 장면 자료(편을 열 때만 받는다)
//   public/v51/limone/packs-index.mjs — 이름표 가운데 'FAN 시작 … FAN 끝' 사이
//   server/v5-play-packs.js           — 서버가 받는 편 목록 가운데 'FAN 시작 … FAN 끝' 사이
// 실행: 저장소 루트에서 node tools/make-packs-fan51.mjs <디자인 실행본 폴더>
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { YEAR_FIX, NAME_FIX, PACK_FIX, SCENE_FIX } from './odd-years51.mjs';

const D = process.argv[2]; if (!D) throw new Error('디자인 실행본 폴더를 적어 주세요');
const src = (f) => import(pathToFileURL(D.replace(/\/?$/, '/') + 'limone/' + f));
const { FAN, WHO3 } = await src('packs_fan.js'), { WHO2 } = await src('packs_more.js'), { WHO } = await src('packs_data.js');
const names = { ...WHO, ...WHO2, ...WHO3 };
// 이름이 자료에 없는 편은 넣지 않는다. 편 이름(t)이 따로 있으면 그것으로 넣는다.
// 사실과 다른 것은 바로잡아 넣는다(odd-years51.mjs). 해를 고친 노래의 문제가 생기면 답과 보기를 손으로 봐야 하므로 멈춘다
for (const p of FAN.filter((x) => x.g === 'v')) for (const r of p.rows) if (YEAR_FIX.some((x) => x[0] === r.id)) throw new Error('해를 고친 노래의 문제가 생겼다. 답을 손으로 본다: ' + p.p + ' ' + r.note);
for (const [id, was, name] of NAME_FIX) { let n = 0; for (const p of FAN.filter((x) => x.g === 'v')) for (const r of p.rows.filter((x) => x.id === id)) { if (r.note !== was) throw new Error('디자인이 이름을 바꿨다. 목록에서 삭제한다: ' + r.note); r.note = name; r.tell = r.tell.replace('‘' + was + '’', () => '‘' + name + '’'); r.q = r.q.map((s) => s.replace('‘' + was + '’', () => '‘' + name + '’')); n += 1; } if (!n) throw new Error('고칠 문제가 없다 ' + id); }
for (const [p, id, scene] of PACK_FIX) { const x = FAN.find((f) => f.p === p); if (x?.rows.length !== 1 || x.rows[0].id !== id) throw new Error('디자인이 이 편을 바꿨다. 목록에서 삭제한다: ' + p); x.rows = [scene]; }
for (const [p, id, was, now, note] of SCENE_FIX) { const x = FAN.find((f) => f.p === p), r = x?.rows.find((r) => r.id === id); if (!r || r.note !== note) throw new Error('디자인이 이 장면을 바꿨다. 목록에서 삭제한다: ' + p + ' ' + id); for (const k of Object.keys(was)) if (r[k] !== was[k]) throw new Error('디자인 값이 달라졌다: ' + p + ' ' + id + ' ' + k + ' ' + r[k]); Object.assign(r, now); }
const list = FAN.filter((p) => p.t || names[p.by]), left = FAN.filter((p) => !(p.t || names[p.by]));
const KEYS = ['id', 'start', 'hit', 'end', 'still', 'note', 'talk', 'shape', 'videoTitle', 'y', 'year', 'pause', 'tell', 'q', 'opts', 'answer'];
const row = (r) => { for (const k of Object.keys(r)) if (!KEYS.includes(k)) throw new Error('모르는 칸 ' + k); return JSON.stringify(Object.fromEntries(KEYS.filter((k) => r[k] !== undefined).map((k) => [k, r[k]]))); };
writeFileSync('public/v51/limone/packs-fan.mjs', `// 11판에서 더한 그룹별 편의 장면(#3376): 유튜브에 있는 영상의 번호와 구간, 한마디만 적는다. tools/make-packs-fan51.mjs 가 만든다. 편을 열 때만 받는다.
export const ROWS={
${list.map((p) => ' ' + JSON.stringify(p.p) + ':[\n' + p.rows.map((r) => '  ' + row(r)).join(',\n') + '\n ]').join(',\n')}
};
`);

// 이름표: 놀이마다 '누구:장면 수:대표 그림[:둘째 그림][:문제 수]'. 해(past)는 장면 자료의 처음과 끝에서 적는다.
const SECOND = { v: 1, yeo: 2, binge: 3 }, games = [...new Set(list.map((p) => p.g))];
const tag = (p) => {
  if (p.p !== p.g + '-' + p.by) throw new Error('번호의 꼴이 다르다 ' + p.p);
  if (p.t && p.g !== 'v') throw new Error('이름이 따로 있는 편 ' + p.p);
  const o = [p.by, p.rows.length, p.rows[0].id]; if (SECOND[p.g]) o.push(p.rows[Math.min(p.rows.length - 1, SECOND[p.g])].id);
  if (p.g === 'v') o.push(p.pool || p.rows.length); if (p.g === 'past') { const y = p.rows.map((r) => r.year); o.push(Math.min(...y), Math.max(...y)); }
  return o.join(':');
};
const own = Object.fromEntries(list.filter((p) => p.t && p.t !== (names[p.by]?.n || '') + ' 연도 맞히기').map((p) => [p.p, p.t]));
const put = (file, body) => { const s = readFileSync(file, 'utf8'), a = s.indexOf('// FAN 시작'), b = s.indexOf('// FAN 끝'); if (a < 0 || b < a) throw new Error(file + ' 에 자리가 없다'); writeFileSync(file, s.slice(0, s.indexOf('\n', a) + 1) + body + s.slice(b)); };
put('public/v51/limone/packs-index.mjs', 'const FAN_WHO=' + JSON.stringify(WHO3).replace(/},/g, '},\n ') + ',FAN_NAME=' + JSON.stringify(own) + ',FAN_LIST={\n'
  + games.map((g) => ' ' + g + ':\'' + list.filter((p) => p.g === g).map(tag).join(' ') + '\'').join(',\n') + '\n};\n');
put('server/v5-play-packs.js', 'const FAN = {\n' + games.map((g) => { const l = list.filter((p) => p.g === g).map((p) => p.p + ':' + p.rows.length), o = []; while (l.length) o.push(l.splice(0, 8).join(' ')); return '  ' + g + ': \'' + o.join(" ' +\n    '") + '\''; }).join(',\n') + '\n};\n');
console.log('편', list.length, '장면', list.reduce((n, p) => n + p.rows.length, 0), '새 그룹', Object.keys(WHO3).length, '| 이름이 없어 뺀 편', left.map((p) => p.p).join(' ') || '없음', '| 바로잡은 이름', NAME_FIX.length, '| 바로잡은 편', PACK_FIX.length, '| 바로잡은 장면', SCENE_FIX.length);
