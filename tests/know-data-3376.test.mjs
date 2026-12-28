// 다가가기 · 이해하기의 미리 모아 둔 설명(#3376): 장면이 밀리지 않았는지, 물음마다 답이 있는지, 틀린 설명을 다시 넣지 않았는지 본다
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => JSON.parse(readFileSync(new URL('../public/v51/' + p, import.meta.url), 'utf8'));
const SHOWS = read('vip/data.json').무대, SONG = read('know/song.json'), WHO = read('know/who.json').p, KNOW = Object.assign({}, ...Array.from({ length: 64 }, (_, i) => read('know/v' + i + '.json')));
const shard = (id) => { let n = 0; for (const c of id) n = (n * 31 + c.charCodeAt(0)) % 64; return n; };
const sport = SHOWS.filter((m) => m.종류), name = (m) => m.누구 + '|' + m.이름;

test('#3376 영상마다 설명 칸이 있고, 찾는 파일에 들어 있다', () => {
  for (let i = 0; i < 64; i += 1) for (const id of Object.keys(read('know/v' + i + '.json'))) assert.equal(shard(id), i, id);
  // 12-28 밤에 더한 "진짜 1인칭" 영상은 디자인에도 설명이 없다. 화면은 없다고 말한다. 다른 갈래는 모두 있어야 하고, 없는 것은 이보다 늘지 않는다
  const bare = sport.flatMap((m) => m.자리들.filter((x) => !KNOW[x.id]).map((x) => [m.종류, x.id]));
  assert.deepEqual(bare.filter(([kind]) => kind !== '진짜 1인칭'), []);
  assert.ok(new Set(bare.map(([, id]) => id)).size <= 147);
  // 12-28 에 더한 공연(밤에 27묶음 더)의 영상은 모아 둔 설명이 아직 없다. 화면은 없다고 말한다. 이보다 늘지 않게 지킨다
  assert.ok(new Set(SHOWS.flatMap((m) => m.자리들).filter((x) => !KNOW[x.id]).map((x) => x.id)).size <= 1525);
});

test('#3376 이해하기의 설명은 제 장면의 것이다: 한 영상이 여러 장면에 있을 때만 다른 장면의 이름이 붙는다', () => {
  const homes = new Map(); for (const m of sport) for (const x of m.자리들) homes.set(x.id, [...(homes.get(x.id) || []), name(m)]);
  const lost = []; for (const [id, l] of homes) if (KNOW[id]?.g && !l.includes(KNOW[id].g)) lost.push([id, KNOW[id].g, l]);
  assert.deepEqual(lost, []);
  // 한 장면의 설명이 다른 장면에 통째로 붙어 있지 않다
  const first = new Map(); for (const m of sport) for (const x of m.자리들) { const k = KNOW[x.id], s = k?.s?.slice(0, 40); if (!s) continue; if (first.has(s)) assert.equal(first.get(s), k.g, k.g); else first.set(s, k.g); }
});

test('#3376 자리마다의 물음에는 그 자리의 답이 있고, 노래의 물음에는 노래 이야기가 있다', () => {
  for (const m of sport) { assert.ok(m.물음, name(m)); for (const x of m.자리들) if (x.물음 && m.종류 !== '진짜 1인칭') assert.ok(KNOW[x.id].a && KNOW[x.id].b, x.id + ' ' + x.물음); }
  for (const m of SHOWS) if (m.곡물음) { const s = SONG[name(m)]; assert.ok(s?.s, name(m)); assert.equal(s.q, m.곡물음); }
  for (const x of [...Object.values(SONG), ...Object.values(WHO), ...Object.values(KNOW)]) assert.doesNotMatch(JSON.stringify(x), /undefined|"null"|NaN/);
});

test('#3376 공연의 수는 자료와 같고, 공연마다 친구들의 말이 있다', () => {
  const shows = SHOWS.filter((m) => !m.종류); assert.deepEqual(read('vip/count.json'), { 다가가기: shows.length, 이해하기: sport.length });
  const says = Array.from({ length: 16 }, (_, i) => read('vip/says-' + i + '.json')), said = Object.assign({}, ...says), at = (k) => { let n = 0; for (let i = 0; i < k.length; i += 1) n = (n * 31 + k.charCodeAt(i)) % 16; return n; };
  says.forEach((j, i) => { for (const [k, l] of Object.entries(j)) { assert.equal(at(k), i, k); for (const [who, , text] of l) assert.ok(['wave', 'heart', 'sleep', 'laugh', 'glasses', 'phones', 'rewind'].includes(who) && text, k); } });
  for (const m of shows) { const k = [m.이름, m.곳, m.날, ...(m.팀 ? [m.누구] : [])].join('|'); assert.ok(said[k]?.length >= 5, k); }
});

test('#3376 가수와 팀의 소개는 말이 겹치지 않고, 찾는 이름마다 소개가 있다', () => {
  const book = read('know/who.json');
  for (const [k, x] of Object.entries(book.p)) assert.doesNotMatch(x.s || '', /(\S+(?: \S+)*[은는]) \1/, k);
  assert.deepEqual(Object.entries(book.alias).filter(([, k]) => !book.p[k]), []);
  for (const n of ['보아', '성시경', '비틀즈', '이영지']) assert.ok(book.p[book.alias['|' + n]]?.s, n);
});

test('#3376 영상 제목과 맞지 않아 비웠던 설명은 고친 것으로 바뀌었고, 나간 사람을 지금 멤버라고 하지 않는다', () => {
  // 다른 경기의 영상 둘은 자료에서 뺐고, 다른 설명이 붙어 있던 넷은 디자인이 그 영상에 맞게 다시 썼다
  const seats = new Set(SHOWS.flatMap((m) => m.자리들.map((x) => x.id))); for (const id of ['DS_ZNHPsmaI', 'L71jctspPyY']) assert.deepEqual([seats.has(id), KNOW[id]], [false, undefined], id);
  for (const [id, word] of [['-gz1rBCHLLY', '예선'], ['H1vnAlIX5fU', '무전'], ['vXGoXsKUSFo', '상대 선수들의 눈'], ['EydArXIsXl4', '첫 아웃']]) for (const k of ['s', 'a', 'b']) assert.ok(KNOW[id][k].includes(word), id + ' ' + k);
  for (const k of ['엔믹스|지니', '프로미스나인|장규리', '프로미스나인|이새롬', '프로미스나인|노지선', '프로미스나인|이서연']) assert.equal(WHO['p:' + k].s, undefined, k);
});
