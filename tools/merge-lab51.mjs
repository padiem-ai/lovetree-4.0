// #3376: 디자인 11판의 새 자료를 5.1 에 합친다. 앞 판과 새 판, 지금 우리 자료를 셋이 견주어, 우리가 고쳐 둔 것은 디자인이 그 뒤에 다시 고쳤을 때만 바꾼다.
//   public/v51/vip/data.json · sync.json · count.json · says-N.json — 다가가기의 공연. 이해하기의 새 묶음과 늘어난 자리도 가져온다
//   public/v51/know/vN.json — 영상마다의 설명(디자인이 고치거나 뺀 것만)
//   public/v51/know/who.json — 가수와 팀의 소개      public/v51/guess/songs.js — 뮤비 맞히기의 노래      public/v51/pal/says.js — 이 말 누가 했을까의 말(뒤에만 더한다)
// 실행: 저장소 루트에서 node tools/merge-lab51.mjs <앞 판 실행본 폴더> <새 판 실행본 폴더>
import { readFileSync, writeFileSync } from 'node:fs';
import { YEAR_FIX, NAME_FIX } from './odd-years51.mjs';

const [A, B] = process.argv.slice(2); if (!A || !B) { console.error('앞 판과 새 판의 실행본 폴더를 적어 주세요'); process.exit(2); }
const O = 'public/v51/', S = JSON.stringify, text = (p) => readFileSync(p, 'utf8'), json = (p) => JSON.parse(text(p)), three = (f, mine = f) => [json(A + '/' + f), json(B + '/' + f), json(O + mine)];
// 앞 판 a, 새 판 b, 우리 것 o: 디자인이 바꾸지 않았으면 우리 것, 바꿨으면 디자인 것
const both = [], pick = (k, a, b, o) => { if (o === undefined) return b; if (S(a) === S(b)) return o; if (S(a) !== S(o) && S(b) !== S(o)) both.push(k); return b; };

// ---- 공연 ----
{
  const [a, b, o] = three('vip/data.json'), names = new Map(), key = (m) => names.get(m);
  // 같은 무대를 묶음만 달리해 두 번 싣는 공연이 있어, 같은 이름이면 몇 번째인지를 붙인다
  const at = (j) => { const n = {}; return new Map(j.무대.map((m) => { const k = S([m.종류 || '', m.누구, m.이름, m.곳, m.날, m.묶음 || '']), i = n[k] = (n[k] || 0) + 1; names.set(m, k + i); return [k + i, m]; })); }, was = at(a), fresh = at(b), mine = at(o);
  const sport = b.무대.filter((m) => m.종류).map((m) => { const k = key(m), o1 = mine.get(k); if (!o1) return m; const r = pick(k, was.get(k), m, o1), in9 = new Set(m.자리들.map((x) => x.id)), r9 = m.자리들.length > r.자리들.length && r.자리들.every((x) => in9.has(x.id)) ? m : r; names.set(r9, k); return r9; }), shows = b.무대.filter((m) => !m.종류).map((m) => pick(key(m), was.get(key(m)), m, mine.get(key(m)))), gone = o.무대.filter((m) => !fresh.has(key(m)));
  // 차례는 디자인의 것. 이해하기는 우리에게 있는 것만 제자리에 둔다
  const next = new Map([...b.무대.filter((m) => !m.종류).map((m, i) => [key(m), shows[i]]), ...sport.map((m) => [key(m), m])]), all = b.무대.map((m) => next.get(key(m))).filter(Boolean); if (all.length !== next.size) throw new Error('자리를 잃은 공연이 있다');
  writeFileSync(O + 'vip/data.json', out({ ...b, 무대: all }, text(O + 'vip/data.json')));
  writeFileSync(O + 'vip/count.json', S({ 다가가기: shows.length, 이해하기: sport.length }));
  const ids = new Set(all.flatMap((m) => m.자리들.map((x) => x.id))), [sa, sb, so] = three('vip/sync.json'), seats = {};
  for (const [id, v] of Object.entries(sb.자리)) if (ids.has(id) || so.자리[id]) seats[id] = pick('sync ' + id, sa.자리[id], v, so.자리[id]);
  writeFileSync(O + 'vip/sync.json', out({ ...sb, 자리: seats }, text(O + 'vip/sync.json')));
  // 친구들의 말: 열여섯 묶음. 화면에 있는 공연의 것만
  const titles = new Set(shows.map((m) => [m.이름, m.곳, m.날, ...(m.팀 ? [m.누구] : [])].join('|'))); let said = 0;
  for (let i = 0; i < 16; i += 1) { const f = 'vip/says-' + i + '.json', [x, y, z] = three(f), r = {}; for (const [k, l] of Object.entries(y)) if (titles.has(k)) { r[k] = pick('says ' + k, x[k], l, z[k]); said += r[k].length; } writeFileSync(O + f, out(r, text(O + f))); }
  console.log('공연', shows.length, '(더함', shows.filter((m) => !mine.has(key(m))).length + ', 뺌', gone.length + ')', '이해하기', sport.length, '싱크', Object.keys(seats).length, '친구들의 말', said);
}
// 지금 파일의 줄 모양을 따른다(한 줄이면 한 줄로)
function out(j, was) { const m = was.match(/^[[{]\r?\n( +)/), tail = /\n$/.test(was) ? '\n' : ''; return (m ? JSON.stringify(j, null, m[1].length) : S(j)) + tail; }

// ---- 영상마다의 설명 ----
for (let i = 0, n = 0; i < 64; i += 1) {
  const f = 'know/v' + i + '.json', [a, b, o] = three(f); let touched = 0;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (S(a[k]) !== S(b[k]) && (o[k] || a[k] === undefined)) { if (b[k]) o[k] = pick('설명 ' + k, a[k], b[k], o[k]); else delete o[k]; touched += 1; }
  if (touched) writeFileSync(O + f, out(o, text(O + f))); n += touched; if (i === 63) console.log('고친 설명', n);
}

// ---- 소개 ----
{
  const [a, b, o] = three('know/who.json'), p = {}; let mine = 0; for (const [k, v] of Object.entries(b.p)) { p[k] = pick('소개 ' + k, a.p[k], v, o.p[k]); if (S(p[k]) !== S(v)) mine += 1; }
  const alias = {}; for (const [k, v] of Object.entries(b.alias)) if (p[v]) alias[k] = pick('이름 ' + k, a.alias[k], v, o.alias[k]);
  writeFileSync(O + 'know/who.json', out({ ...b, p, alias }, text(O + 'know/who.json'))); console.log('소개', Object.keys(p).length, '우리 글을 남긴 것', mine, '찾는 이름', Object.keys(alias).length);
}

// ---- 뮤비 맞히기의 노래 ----
// 사실과 다른 해와 이름은 바로잡아 적는다(odd-years51.mjs)
{
  const b = json(B + '/guess/mv.json'), old = text(O + 'guess/songs.js'), head = old.slice(0, old.indexOf('export const SONGS'));
  const fix = (r, table, at, what) => { const x = table.find((t) => t[0] === r[0]); if (!x) return r; if (r[at] !== x[1]) throw new Error('디자인이 ' + what + '를 바꿨다. 목록에서 삭제한다: ' + r); return r.map((v, i) => (i === at ? x[2] : v)); };
  for (const [id] of [...YEAR_FIX, ...NAME_FIX]) if (!b.some((r) => r[0] === id)) throw new Error('목록에만 있는 노래 ' + id);
  const rows = b.map((r) => fix(fix(r, YEAR_FIX, 3, '해'), NAME_FIX, 1, '이름'));
  writeFileSync(O + 'guess/songs.js', head + 'export const SONGS = [\n' + rows.map((r) => '  ' + S(r)).join(',\n') + '\n];\n'); console.log('노래', rows.length, '바로잡은 것', YEAR_FIX.length + NAME_FIX.length);
}

// ---- 이 말, 누가 했을까? ----
{
  const [a, b] = [json(A + '/pal/says.json'), json(B + '/pal/says.json')], f = O + 'pal/says.js', old = text(f), had = new Set(a.map((x) => x.n)); for (const x of a) if (!b.some((y) => S(y) === S(x))) throw new Error('있던 말이 바뀌었다. 손으로 본다: ' + S(x));
  const add = b.filter((x) => !had.has(x.n) && !new RegExp('^  \\[' + x.n + ',', 'm').test(old)), end = old.indexOf('\n];', old.indexOf('export const SAYS'));
  writeFileSync(f, old.slice(0, end).replace(/,?$/, '') + add.map((x) => ',\n  ' + S([x.n, x.q, x.w, x.i, x.s, x.k])).join('') + old.slice(end)); console.log('말', b.length, '더함', add.length);
}
if (both.length) console.log('우리도 디자인도 바꾼 것(디자인 것을 썼다):', both.join(' / '));
