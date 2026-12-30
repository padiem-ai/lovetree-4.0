// #3194 작업 3: 디자인 v7.9(3ae52a9b) 추출본에서 5.1 전용 자료 3개를 뽑는다.
//   public/v51/limone/data51.js  — 목록 자료(46트리 설명 + 새 35의 처음 세 순간)
//   public/v51/limone/boards51.js — 트리 열 때 자료(새 35의 순간 전체 + 영상 제목)
//   public/v51/words.json         — 디자인 words 157줄을 대응표로 다시 키운 것
// 실행: 저장소 루트에서 node tools/make-data51.mjs [디자인 폴더]   (읽기 전제: 디자인 폴더에 picks2.js·words.json 사본)
import { readFileSync, writeFileSync } from 'node:fs';

const D = process.argv[2] || 'E:/lt-work/_3194-design/';
const OUT = 'public/v51/';      // 저장소 루트에서 실행한다
const src = readFileSync(D + 'picks2.js', 'utf8');
const boards2 = new Function('return ' + src.match(/export const boards2=(\{[\s\S]*?\});\nexport const titles2/)[1])();
const titles2 = new Function('return ' + src.match(/export const titles2=(\{[\s\S]*?\});\n/)[1])();
const picks2 = new Function('return ' + src.match(/export const picks2=(\[[\s\S]*?\]);\n/)[1])();
const words = JSON.parse(readFileSync(D + 'words.json', 'utf8'));

// 드라마 트리의 첫 순간은 디자인이 뒤에 바꿨다(data.js). 다른 순간이므로 열쇠도 다르다
if (boards2.p2_drama?.[0]?.id === 'nFrDcFg4m7M') { boards2.p2_drama[0] = { ...boards2.p2_drama[0], id: 'YXYdH60kmws', start: 66, end: 76, hit: 68, note: '다시 우산이 되어준 날' }; titles2.YXYdH60kmws = '선재 업고 튀어 · 우산 엔딩 (tvN DRAMA)'; }

// ---- 새 35 트리의 차례(우리 s11…s45): 분야 보드 26 → 틱톡·섞기 4 → 나무 5 ----
const EXCL = new Set(['sc_shA', 'sc_shB', 'sc_mnA', 'sc_mnB', 'sc_brd', 'sc_cal', 'sc_lp', 'sc_book', 'sc_wall']);
const p2 = picks2.filter((p) => !p[0].startsWith('sc_') && !/^(tt|mx)_/.test(p[0]));
const tt = picks2.filter((p) => /^(tt|mx)_/.test(p[0]));
const sc = picks2.filter((p) => p[0].startsWith('sc_') && !EXCL.has(p[0]));
const NEW = [...p2, ...tt, ...sc];
if (NEW.length !== 35) throw new Error('새 트리 ' + NEW.length + '개 — 35 이어야 한다');
// 한 그루 칸의 예시로만 쓰는 나머지 아홉은 맨 뒤(s46…s54)에 붙인다. 앞의 번호는 이미 나눈 주소와 댓글이 가리키므로 바꾸지 않는다.
const LATE = picks2.filter((p) => EXCL.has(p[0]));
if (LATE.length !== 9) throw new Error('뒤에 붙는 트리 ' + LATE.length + '개 — 9 이어야 한다');
if (p2.length !== 26 || tt.length !== 4 || sc.length !== 5) throw new Error('갈래 개수:', p2.length, tt.length, sc.length);

// ---- 대응표: 디자인 words 트리 번호 → 우리 트리 번호 ----
// 디자인 picks(46) = 분야 26(번호 0…25) + 디카프리오(26) + 재혼황후(27) + 틱톡·섞기 4(28…31) + sc 14(32…45).
const MAP = {};
for (let i = 0; i < 26; i++) MAP['s' + i] = 's' + (11 + i);
MAP.s26 = 's1'; MAP.s27 = 's3';                       // deny·binge 는 옛 11 에 이미 있다(그 자리 그대로)
for (let i = 0; i < 4; i++) MAP['s' + (28 + i)] = 's' + (37 + i);
const SC_ORDER = ['sc_shA', 'sc_shB', 'sc_lime', 'sc_sun', 'sc_flw', 'sc_blm', 'sc_vin', 'sc_mnA', 'sc_mnB', 'sc_brd', 'sc_cal', 'sc_lp', 'sc_book', 'sc_wall'];
const SC_KEEP = ['sc_lime', 'sc_sun', 'sc_flw', 'sc_blm', 'sc_vin'];
SC_KEEP.forEach((id, i) => { MAP['s' + (32 + SC_ORDER.indexOf(id))] = 's' + (41 + i); });

// ---- boards2 행 → 짧은 배열 [영상 번호, 시작, 끝, 쿵, 한마디, 모양, 세로?] ----
const rowArr = (r) => { const a = [r.id, r.start, r.end, r.hit, r.note || '', r.shape || '']; if (r.vertical) a.push(1); return a; };

// ---- data51.js 의 목록 자료 ----
const desc = [...NEW, ...LATE].map((p) => [p[0], p[1], p[2], p[3], boards2[p[0]].length, new Set(boards2[p[0]].map((r) => r.id)).size, boards2[p[0]].slice(0, 3).map(rowArr)]);
const peekVids = new Set();
for (const d of desc) for (const r of d[6]) peekVids.add(r[0]);
const PT51 = {};
for (const v of peekVids) if (titles2[v]) PT51[v] = titles2[v];
const TT51 = {};
const allVids = new Set();
for (const p of [...NEW, ...LATE]) for (const r of boards2[p[0]]) allVids.add(r.id);
for (const v of allVids) if (titles2[v]) TT51[v] = titles2[v];

const data51 = `// #3194: 러브트리 5.1 추천 트리 55 — 옛 11(s0…s10, /v5/limone/data.js 가 채운 자리 그대로) + 새 35(s11…s45) + 한 그루 칸의 예시 9(s46…s54).
// 대문에 서는 차례는 picks51.js 가 따로 정한다. 여기의 번호는 나눈 주소(/tree?g=s번호)와 댓글이 가리키므로 바꾸지 않는다.
// 디자인 v7.9(3ae52a9b) picks2.js 에서 뽑았다 — 손으로 고치지 말고 tools/make-data51.mjs 를 다시 돌린다.
// 이 파일 = 목록 자료: 이름 · 주인 · 캐릭터 · 순간 수 · 처음 세 순간(미리보기). 첫 화면은 이 자료만 받는다.
// boards51.js = 트리 열 때 자료: 순간 전체 · 영상 제목 — 트리를 열 때(Data51.full) 또는 넘겨 보는 화면이 전부를 필요로 할 때(Data51.all) 불러 온다.
// 새 35 의 나중 순간은 미리보기 자리에 처음 세 순간이 들어 있고, 트리를 열 때 전체로 채워진다(같은 자리 배열을 그대로 둔다).
import '/v5/limone/data.js';
const L51 = [...LEMONS, 'rewind'];      // 일곱 번째 친구 토리(rewind) — 디자인 buddies 일곱 번째와 같은 자리
// 미리보기 순간의 영상 제목(첫 화면이 쓰는 것만).
const PT51 = ${JSON.stringify(PT51, null, 1)};
// [보드, 이름, 누구, 레몬 친구, 순간 수, 서로 다른 영상 수, 미리보기 세 순간(=[영상 번호, 시작, 끝, 쿵, 한마디, 모양, 세로?])]
const N51 = [
${desc.map((d) => ' ' + JSON.stringify(d)).join(',\n')}
];
const GL = (typeof Feel51 === 'object' && Feel51.glyphs) || glyphs;
// 틱톡 순간은 5.1 의 틱톡 재생기(tiktok.js)가 알아보는 칸을 함께 적는다.
const tik51 = (id) => { const v = /^tt(\\d{19})$/.exec(id)?.[1]; if (!v) return {}; const url = 'https://www.tiktok.com/@x/video/' + v; return { kind: 'tiktok', platform: 'tiktok', videoId: v, url, openUrl: url, site: 'TikTok', poster: '' } };
const mk51 = (id, r, i, ti) => ({ id: r[0], start: r[1], end: r[2], hit: r[3], note: r[4], shape: GL.includes(r[5]) ? r[5] : GL[0], vertical: !!r[6], memo: '', whole: false, out: false, momentKey: r[0] === 'YXYdH60kmws' ? 's-p2_sunj00' : 's-' + (id + '0000000').slice(0, 7) + String(i).padStart(2, '0'), videoTitle: ti[r[0]] || '', ...tik51(r[0]) });
const fillOne = (t, B) => { const rows = B.B51[t.boardId] || []; t.moments.length = 0; for (let j = 0; j < rows.length; j++) t.moments.push(mk51(t.boardId, rows[j], j, B.TT51)); t.full = true };
let bp = null;
const boards51 = () => (bp ??= import('./boards51.js'));
for (const t of SITE.trees) t.n = t.moments.length;      // 순간 수 — 대문 쌓기와 갤러리가 쓴다(지어낸 수 없음)
for (const [id, name, who, c, n, rich, rows] of N51) SITE.trees.push({ name, who, kind: 'basic', skin: 'mind', characterId: L51[c], boardId: id, n, rich, moments: rows.map((r, i) => mk51(id, r, i, PT51)) });
const Data51 = {
  // 트리 하나: 그 트리의 순간 전체를 제 자리 배열에 채운다(번호는 그대로 — 댓글·마음이 가리키는 자리가 바뀌지 않는다).
  async full(key) { const t = SITE.trees[+String(key).replace(/^s/, '')]; if (!t || t.full || !t.boardId) return t; fillOne(t, await boards51()); return t },
  // 모든 트리: 넘겨 보는 화면·찾기가 추천 트리 순간 전부를 필요로 할 때 한 번만 불러 온다.
  async all() { const B = await boards51(); for (const t of SITE.trees) if (t.boardId && !t.full) fillOne(t, B); return SITE.trees },
  loaded: () => !!bp
};
globalThis.Data51 = Data51;
// 대문 그림에만 쓸 사본. 트리의 실제 순간·전체 읽음 표시는 건드리지 않는다.
export function pictured(tree, art) {
  const key = tree.boardId;
  if (!key || tree.full) return tree;
  const rest = art[key].map(([id, note, shape, vertical, at, start, end, hit], i) =>
    mk51(key, [id, start, end, hit, note, shape, vertical, at], i + 3, {}));
  return { ...tree, moments: tree.moments.concat(rest) };
}
`;

const boards51 = `// #3194: 트리 열 때 자료 — 새 35 트리의 순간 전체 · 영상 제목. 디자인 v7.9(3ae52a9b) boards2·titles2 에서 뽑았다.
// 첫 화면에는 이 파일이 없다: data51.js 가 트리를 열 때(전체) 또는 넘겨 보는 화면이 전부를 필요로 할 때 불러 온다.
// B51[보드] = 순간 배열. 한 순간 = [영상 번호, 시작, 끝, 쿵, 한마디, 모양, 세로(있을 때만)]. TT51 = 영상 번호 → 제목.
export const B51 = {
${[...NEW, ...LATE].map((p) => ' ' + p[0] + ':' + JSON.stringify(boards2[p[0]].map(rowArr))).join(',\n')}
};
export const TT51 = ${JSON.stringify(TT51, null, 1)};
`;

// ---- words.json 다시 키우기 ----
const keyOf = (id, i) => 's-' + (id + '0000000').slice(0, 7) + String(i).padStart(2, '0');
const ourBoard = {};                                  // 우리 트리 번호 → 보드
NEW.forEach((p, i) => { ourBoard['s' + (11 + i)] = p[0]; });
ourBoard.s1 = 'deny'; ourBoard.s2 = 'woni'; ourBoard.s3 = 'binge';
const remapped = [], dropped = [];
for (const r of words) {
  const k = MAP[r[0]];
  if (!k || r[1] === 's-p2_dram00') { dropped.push(r); continue; }      // 드라마 트리의 첫 순간이 다른 영상으로 바뀌어 그 말은 맞지 않는다
  remapped.push([k, r[1], r[2], r[3]]);
}
// #3194: 옛 11 의 woni 행은 남긴다 — 디자인에 woni 트리가 없어 대응표에 없다(p2_rsc0 행, 즉 woni 와 같은 영상의 말은 s14 로 갔다).
//        옛 행의 주소(s2 · s-woni00000) 그대로 두어 옛 트리 댓글 칸이 비지 않게 한다.
const KEEP_OLD = [['s2', 's-woni00000', 'lemon:wave', '손끝까지 보라더니 진짜였어']];
const at3 = remapped.findIndex((r) => r[0] === 's3');
remapped.splice(at3 < 0 ? remapped.length : at3, 0, ...KEEP_OLD);
// 맞췄는지 검사: 행의 momentKey = 그 트리 보드의 공식 + 순번이고, 새 35 는 그 보드의 행 수 안에 있는가
const bad = [];
const boardLen = {};
for (const p of NEW) boardLen[p[0]] = boards2[p[0]].length;
for (const r of remapped) {
  const id = ourBoard[r[0]], m = r[1].match(/(\d\d)$/), i = m ? +m[1] : -1;
  if (!id || !m || r[1] !== keyOf(id, i) || (boardLen[id] && !(i < boardLen[id]))) bad.push(r);
}
const wordsOut = '[\n' + remapped.map((r) => ' ' + JSON.stringify(r)).join(',\n') + '\n]\n';

const wordsPrev = readFileSync(OUT + 'words.json', 'utf8');   // 크기 보고 전에 옛 것을 읽는다
writeFileSync(OUT + 'limone/data51.js', data51);
writeFileSync(OUT + 'limone/boards51.js', boards51);
writeFileSync(OUT + 'words.json', wordsOut);

// ---- 보고서 ----
const kb = (s) => (Buffer.byteLength(s, 'utf8') / 1024).toFixed(1) + 'KB';
console.log('== 파일 크기 ==');
console.log('data51.js', kb(data51), '(첫 화면에 더 들어옴)');
console.log('boards51.js', kb(boards51), '(트리 열 때)');
console.log('words.json', kb(wordsOut), '(이전', kb(wordsPrev) + ')');
console.log('== words ==');
console.log('디자인 157줄 → 맞음', remapped.length - KEEP_OLD.length, '줄 + 옛 woni 1줄 =', remapped.length, '줄 / 뺌', dropped.length, '줄');
const byTree = {};
for (const r of remapped) byTree[r[0]] = (byTree[r[0]] || 0) + 1;
console.log('트리별 줄:', Object.entries(byTree).map(([k, v]) => k + ':' + v).join(' '));
console.log('뺀 트리( designs key ):', dropped.map((r) => r[0]).filter((v, i, a) => a.indexOf(v) === i).join(' '));
console.log('안 맞은 행:', bad.length, bad.slice(0, 5).map((r) => JSON.stringify(r)).join(' '));
console.log('s1(s deny):', remapped.filter((r) => r[0] === 's1').map((r) => JSON.stringify(r)).join(' '));
console.log('s3(s binge):', remapped.filter((r) => r[0] === 's3').map((r) => JSON.stringify(r)).join(' '));
console.log('s14(p2_rsc0):', remapped.filter((r) => r[0] === 's14').map((r) => JSON.stringify(r)).join(' '));
console.log('s16(p2_atz4):', remapped.filter((r) => r[0] === 's16').map((r) => JSON.stringify(r)).join(' '));
console.log('s41(sc_lime):', remapped.filter((r) => r[0] === 's41').map((r) => JSON.stringify(r)).join(' '));
console.log('s2(woni):', remapped.filter((r) => r[0] === 's2').map((r) => JSON.stringify(r)).join(' '));
console.log('토리(rewind) 새 트리:', NEW.filter((p) => p[3] === 6).length, '개 —', NEW.filter((p) => p[3] === 6).map((p) => p[0]).join(' '));
console.log('== 새 자료 글자 검사 ==');
const names = NEW.map((p) => p[1] + p[2]).join('');
const notes = NEW.flatMap((p) => boards2[p[0]].map((r) => r.note || '')).join('');
const titlesAll = Object.values(TT51).join('');
const han = (s) => [...new Set((s.match(/[\u4e00-\u9fff]/g) || []))].join('');
const kana = (s) => [...new Set((s.match(/[\u3040-\u30ff]/g) || []))].join('');
console.log('이름·주인 한자:', han(names) || '없음', '가나:', kana(names) || '없음');
console.log('한마디 한자:', han(notes) || '없음', '가나:', kana(notes) || '없음');
console.log('제목 한자:', han(titlesAll) || '없음', '가나:', kana(titlesAll) || '없음');
console.log('일본어 제목(유튜브 원제목 그대로):', Object.entries(TT51).filter(([, v]) => han(v) || kana(v)).map(([k]) => k).join(' ') || '없음');
console.log('== 미리보기 · 제목 자료 ==');
console.log('미리보기 순간:', desc.reduce((n, d) => n + d[6].length, 0), '개 / 미리보기 영상', peekVids.size, '개 / PT51', Object.keys(PT51).length + '개');
console.log('전체 순간:', NEW.reduce((n, p) => n + boards2[p[0]].length, 0), '개 / 영상', allVids.size, '개 / TT51', Object.keys(TT51).length + '개');
console.log('== 새 35 차례(우리 번호) ==');
NEW.forEach((p, i) => console.log('s' + (11 + i), p[0], p[1], '|', p[2], '| c=' + p[3], '| 순간', boards2[p[0]].length));