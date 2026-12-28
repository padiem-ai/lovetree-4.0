// #3180 놀이의 편: 서버 목록과 화면 자료가 같은지, 받는 이름, 다른 사람 결과의 다섯 명 규칙과 제외 규칙.
import test from 'node:test';
import assert from 'node:assert/strict';
import { V5_PLAY_PACKS, packOf } from '../server/v5-play-packs.js';
import { cleanPlayInput, createV5PlayService, projectSharePlay, V5_SOLO_GAMES } from '../server/v5-play-service.js';
import { cleanPlayCountInput, createV5PlayCountService, packOutcome } from '../server/v5-play-social-service.js';
import { createV5PlayCountsRepo } from '../server/db/v5-play-counts-postgres.js';
import { createV5PlaysRepo } from '../server/db/v5-plays-postgres.js';
import { createMemoryV5PlayCountsRepo } from '../server/testing/memory-v5-play-counts-repo.js';
import { createMemoryV5PlaysRepo } from '../server/testing/memory-v5-play-repo.js';
import { PACKS, WHO, MORE, FAN } from '../public/v51/limone/packs-index.mjs';
import { ROWS as BASE_ROWS } from '../public/v51/limone/packs-data.mjs';
import { ROWS as MORE_ROWS } from '../public/v51/limone/packs-more.mjs';
import { ROWS as FAN_ROWS } from '../public/v51/limone/packs-fan.mjs';
import { SONGS } from '../public/v51/guess/songs.js';

const P = 'lovetree', bad = (f) => assert.throws(f, (e) => e.status === 400);
const ROWS = { ...BASE_ROWS, ...MORE_ROWS, ...FAN_ROWS };
const play = (game, more = {}) => ({ clientKey: 'k-' + game, game, result: '결과', ...more });

test('#3180 화면의 편과 서버 목록이 같다: 번호 · 놀이 · 장면 수, 그리고 표가 받는 모양', () => {
  assert.equal(PACKS.length, 166 + MORE.length + FAN.length); assert.equal(new Set(PACKS.map((p) => p.p)).size, PACKS.length, '번호가 겹치지 않는다');
  assert.deepEqual([...Object.keys(MORE_ROWS).filter((k) => BASE_ROWS[k]), ...Object.keys(FAN_ROWS).filter((k) => BASE_ROWS[k] || MORE_ROWS[k])], []);
  assert.deepEqual(Object.fromEntries(PACKS.map((p) => [p.p, { game: p.g, rows: p.n }])), JSON.parse(JSON.stringify(V5_PLAY_PACKS)));
  assert.deepEqual(Object.keys(ROWS).sort(), PACKS.map((p) => p.p).sort());
  for (const p of PACKS) {
    assert.match(p.p, /^[a-z0-9-]{1,24}$/); assert.ok(V5_SOLO_GAMES.includes(p.g)); assert.equal(ROWS[p.p].length, p.n, p.p); assert.ok(p.t || WHO[p.by], p.p + ' 이름');
    for (const m of ROWS[p.p]) {
      assert.match(m.id, /^[\w-]{11}$/, p.p); assert.ok(m.start >= 0 && m.start <= m.hit && m.hit < m.end, p.p + ' 구간');
      if (p.g === 'v') assert.ok(m.q?.[0] && m.opts?.[0]?.length >= 2 && Number.isInteger(m.answer) && m.answer >= 0 && m.answer < m.opts[0].length, p.p + ' 문제');
      if (p.g === 'past') assert.ok(Number.isInteger(m.year), p.p + ' 해');
    }
    if (p.g === 'cup') assert.ok(p.n >= 4, p.p);
    // 이름표의 그림과 해는 장면 자료와 같은 것이다(이름표는 따로 줄여 적는다)
    if (FAN.includes(p)) { const r = ROWS[p.p], ids = r.map((m) => m.id); assert.equal(p.pic.id, ids[0], p.p); if (p.pic2) assert.ok(ids.includes(p.pic2.id), p.p); if (p.y) assert.deepEqual(p.y, [Math.min(...r.map((m) => m.year)), Math.max(...r.map((m) => m.year))], p.p); if (p.g === 'v') assert.ok(p.pool <= p.n && p.t, p.p); }
  }
});

test('#3376 해를 맞히는 문제: 정답은 그 노래가 나온 해이고, 올린 해가 정답이 되지 않는다. 먼저 나온 노래는 보기에 하나뿐이다', () => {
  const song = new Map(SONGS.map((x) => [x[0], x])), year = (a, s) => SONGS.find((x) => x[2] === a && x[1] === s)?.[3];
  let asked = 0; for (const p of FAN.filter((x) => x.g === 'v')) for (const m of ROWS[p.p]) {
    const x = song.get(m.id), right = m.opts[0][m.answer]; assert.ok(x?.[3], p.p + ' ' + m.note + ': 해를 아는 노래만 묻는다'); asked += 1;
    if (/나온 해는/.test(m.q[0])) assert.equal(right, x[3] + '년', p.p + ' ' + m.note);
    else assert.deepEqual(m.opts[0].filter((s) => year(x[2], s) < x[3]), [right], p.p + ' ' + m.note);
  }
  assert.ok(asked > 500);
  // 편의 뮤비는 그 편의 가수 것이다(이름을 달리 적는 가수는 여기에)
  const same = { 'NCT 127': ['엔시티 127'], 'NCT 드림': ['엔시티 드림'], 'NCT 위시': ['엔시티 위시'], 하이라이트: ['하이라이트', '비스트'], B1A4: ['비원에이포'] };
  for (const p of FAN) for (const m of ROWS[p.p]) { const a = song.get(m.id)?.[2], n = WHO[p.by].n; if (a) assert.ok((same[n] || [n]).includes(a), p.p + ' ' + n + ' ≠ ' + a); }
  // 유튜브에 올린 해가 적혀 있던 것(12-28 에 바로잡음)과 다른 가수의 뮤비
  for (const [a, s, y] of [['H.O.T.', 'Candy', 1996], ['동방신기', 'Hug', 2004], ['빅뱅', '거짓말', 2007], ['샤이니', '누난 너무 예뻐', 2008], ['Queen', 'Bohemian Rhapsody', 1975], ['NRG', '할 수 있어', 1997]]) assert.equal(year(a, s), y, s);
  for (const id of ['Eo-KmOd3i7s', '4Yp5pFMixeI']) assert.equal(song.has(id), false, id);
});

test('#3180 서버는 목록에 있는 편만 받는다', () => {
  assert.equal(cleanPlayInput(play('laugh-bts', { data: { rows: [0, 1, 2] } })).game, 'laugh-bts'); assert.equal(cleanPlayCountInput({ game: 'scene-atz' }).game, 'scene-atz');
  for (const game of ['laugh-bts#3', 'laugh-nobody', 'LAUGH-BTS', 'x:dQw4w9WgXcQ', 'constructor', '__proto__', 'laugh-', '']) { assert.equal(packOf(game), null, game); bad(() => cleanPlayInput(play(game))); bad(() => cleanPlayCountInput({ game })); }
  bad(() => cleanPlayInput(play('laugh-bts', { data: { who: 'x' } })));
});

test('#3180 결과 읽기: 웃은 장면 · 우승 · 다 맞힘, 읽을 수 없는 것은 세지 않는다', () => {
  const laugh = packOf('laugh-men'), cup = packOf('cup-bts'), v = packOf('v-bts');
  assert.equal(packOutcome(laugh, { big: null, rows: [5, 9] }), -1); assert.equal(packOutcome(laugh, { big: 1, rows: [5, 9] }), 9); assert.equal(packOutcome(laugh, { big: 3, rows: [5, 9] }), null); assert.equal(packOutcome(laugh, { big: 0, rows: [999] }), null);
  assert.equal(packOutcome(cup, { rows: [15, 2] }), 15); assert.equal(packOutcome(cup, { rows: ['1'] }), null);
  assert.equal(packOutcome(v, { turns: [{ correct: true }, { correct: null }, { correct: true }] }), 1); assert.equal(packOutcome(v, { turns: [{ correct: true }, { correct: false }] }), 0); assert.equal(packOutcome(v, { turns: [] }), null);
  assert.equal(packOutcome(packOf('yeo-bts'), { big: 1, rows: [1, 2] }), null);
});

test('#3180 다른 사람 결과: 다섯 명이 안 되면 없고, 한 사람은 한 번, 시험 계정과 AI 고객과 역할을 모르는 계정은 빠지며, 누구인지는 나가지 않는다', async () => {
  let clock = Date.parse('2026-12-23T00:00:00Z'); const now = () => new Date(clock), later = (ms) => { clock += ms; };
  const roles = { t1: 'tester', a1: 'ai_customer', u1: 'unknown' }, admin = { rolesFor: async ({ subjectIds }) => new Map(subjectIds.map((id) => [id, roles[id] || null])) };
  const repo = createMemoryV5PlayCountsRepo({ now }), playRepo = createMemoryV5PlaysRepo({ now }), service = createV5PlayCountService({ repo, playRepo, admin, productId: P, now });
  let n = 0; const finish = async (subjectId, big, game = 'laugh-bts') => { later(1000); await service.record({ subjectId, body: { game } }); await playRepo.save({ productId: P, subjectId, play: { playId: 'p' + (++n), ...cleanPlayInput(play(game, { clientKey: 'c' + n, big, data: { rows: [0, 1, 2, 3, 4, 5, 6, 7] } })) } }); };
  for (const id of ['s1', 's2', 's3', 's4', 't1', 'a1', 'u1']) await finish(id, 2);
  assert.deepEqual([await service.packs(), await service.pack('laugh-bts')], [{ packs: [] }, { pack: 'laugh-bts', result: null }], '진짜 사람은 넷');
  later(24 * 3600 * 1000); await finish('s4', null); await finish('s5', null);      // 다음 날 s4 가 다시 해서 끝까지 갔다: 가장 최근 것 하나만
  assert.deepEqual(await service.packs(), { packs: [{ pack: 'laugh-bts', people: 5 }] }); const out = await service.pack('laugh-bts');
  assert.deepEqual(out, { pack: 'laugh-bts', result: { people: 5, held: 2, top: { row: 2, people: 3 } } }); assert.ok(!/s1|t1|subject/.test(JSON.stringify(out)));
  await finish('s6', null); assert.equal((await service.pack('laugh-bts')).result.people, 5, '1분 동안은 센 것을 다시 쓴다'); later(61_000); assert.equal((await service.pack('laugh-bts')).result.people, 6);
  await assert.rejects(service.pack('laugh-nobody'), (e) => e.status === 400); await assert.rejects(service.list({ game: 'laugh-bts' }), (e) => e.status === 400);
  await service.record({ subjectId: 's1', body: { game: 'laugh' } }); assert.deepEqual((await service.list({})).games.map((g) => g.game), ['laugh'], '놀이 수 목록에 편의 적은 수가 새지 않는다');
});

test('#3180 PostgreSQL 질의: 지금 있는 두 표만 읽고, 표가 없으면 빈 목록', async () => {
  const seen = [], pool = (rows) => ({ query: async (sql, values) => { seen.push([sql, values]); if (rows instanceof Error) throw rows; return { rows }; } });
  assert.deepEqual(await createV5PlayCountsRepo(pool([{ game_id: 'laugh-bts', subject_id: 's1' }])).packPlayers({ productId: P, packs: ['laugh-bts'] }), [{ pack: 'laugh-bts', subjectId: 's1' }]);
  assert.deepEqual(await createV5PlaysRepo(pool([{ subject_id: 's1', big: 2, turns: null, kept: [1] }])).packResults({ productId: P, pack: 'laugh-bts' }), [{ subjectId: 's1', big: 2, turns: [], rows: [1] }]);
  assert.match(seen[0][0], /lovetree_v5_play_counts/); assert.match(seen[1][0], /DISTINCT ON \(subject_id\)[\s\S]*lovetree_v5_plays/); assert.deepEqual(seen[1][1], [P, 'laugh-bts', 5000]);
  const none = Object.assign(new Error('relation "lovetree_v5_plays" does not exist'), { code: '42P01' }); assert.deepEqual(await createV5PlaysRepo(pool(none)).packResults({ productId: P, pack: 'laugh-bts' }), []);
});

test('#3180 친구 결과: 내가 살아 있는 공유로 보낸 것만, 한 사람에 한 번, 나와 시험 계정은 빼고 묶은 수만 준다', async () => {
  let clock = Date.parse('2026-12-23T00:00:00Z'); const S1 = 'a'.repeat(24), S2 = 'b'.repeat(24), S3 = 'c'.repeat(24);
  const repo = createMemoryV5PlaysRepo({ now: () => new Date(clock) }), shares = [{ shareId: S1, treeId: 't1', subjectId: 'me' }, { shareId: S2, treeId: 't2', subjectId: 'me' }, { shareId: S3, treeId: 't3', subjectId: 'other' }];
  const service = createV5PlayService({ repo, productId: P, shareRepo: { list: async ({ subjectId, activeOnly }) => { assert.equal(activeOnly, true); return shares.filter((s) => s.subjectId === subjectId); } }, admin: { rolesFor: async ({ subjectIds }) => new Map(subjectIds.map((id) => [id, id === 'bot' ? 'ai_customer' : null])) } });
  let n = 0; const done = (subjectId, sourceShareId, more = {}, sourceKind = 'dare') => { clock += 1000; n += 1; return repo.save({ productId: P, subjectId, play: { playId: 'p' + n, ...cleanPlayInput(play('laugh', { clientKey: 'c' + n, sourceShareId, sourceKind, ...more })) } }); };
  assert.deepEqual(await service.echo({ subjectId: 'me' }), { echo: [] });
  await done('f1', S1, { big: 2 }); await done('f2', S1, { big: 2 }); await done('f3', S1, { big: null }); await done('f1', S1, { big: null }); await done('me', S1, { big: 0 }); await done('bot', S1, { big: 0 }); await done('f4', S1, { big: 0 }, 'play');
  await done('f5', S2, { game: 'v-bts', score: 6 }); await done('f6', S3, { big: 1 });
  const out = await service.echo({ subjectId: 'me' }); assert.deepEqual(out, { echo: [{ shareId: S2, treeId: 't2', people: 1, game: 'v', best: 6 }, { shareId: S1, treeId: 't1', people: 3, game: 'laugh', held: 2, top: { at: 3, people: 1 } }] });
  assert.ok(!/f1|f2|bot/.test(JSON.stringify(out))); assert.deepEqual((await service.echo({ subjectId: 'f1' })).echo, []);
});

test('#3180 직접 만든 놀이만 문제와 보기를 공유에 싣고, 나만 보기면 아무것도 싣지 않는다', () => {
  const row = { game: 'v', version: 1, result: '직접 만든 놀이', custom: true, sourceKind: 'made', visibility: 'link', data: { quiz: [{ q: '문제', right: '답', wrong: '틀림' }], n: 3 } };
  assert.deepEqual(projectSharePlay(row), { game: 'v', version: 1, mode: '', result: '직접 만든 놀이', custom: true, byHand: true, quiz: [{ q: '문제', right: '답', wrong: '틀림' }] });
  assert.equal(projectSharePlay({ ...row, visibility: 'private' }), null); assert.equal('quiz' in projectSharePlay({ ...row, sourceKind: 'dare' }), false);
});
