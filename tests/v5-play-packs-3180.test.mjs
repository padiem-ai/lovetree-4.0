// #3180 놀이의 편: 서버 목록과 화면 자료가 같은지, 받는 이름, 다른 사람 결과의 다섯 명 규칙과 제외 규칙.
import test from 'node:test';
import assert from 'node:assert/strict';
import { V5_PLAY_PACKS, packOf } from '../server/v5-play-packs.js';
import { cleanPlayInput, V5_SOLO_GAMES } from '../server/v5-play-service.js';
import { cleanPlayCountInput, createV5PlayCountService, packOutcome } from '../server/v5-play-social-service.js';
import { createV5PlayCountsRepo } from '../server/db/v5-play-counts-postgres.js';
import { createV5PlaysRepo } from '../server/db/v5-plays-postgres.js';
import { createMemoryV5PlayCountsRepo } from '../server/testing/memory-v5-play-counts-repo.js';
import { createMemoryV5PlaysRepo } from '../server/testing/memory-v5-play-repo.js';
import { PACKS, WHO } from '../public/v51/limone/packs-index.mjs';
import { ROWS } from '../public/v51/limone/packs-data.mjs';

const P = 'lovetree', bad = (f) => assert.throws(f, (e) => e.status === 400);
const play = (game, more = {}) => ({ clientKey: 'k-' + game, game, result: '결과', ...more });

test('#3180 화면의 편과 서버 목록이 같다: 번호 · 놀이 · 장면 수, 그리고 표가 받는 모양', () => {
  assert.equal(PACKS.length, 166);
  assert.deepEqual(Object.fromEntries(PACKS.map((p) => [p.p, { game: p.g, rows: p.n }])), JSON.parse(JSON.stringify(V5_PLAY_PACKS)));
  assert.deepEqual(Object.keys(ROWS).sort(), PACKS.map((p) => p.p).sort());
  for (const p of PACKS) {
    assert.match(p.p, /^[a-z0-9-]{1,24}$/); assert.ok(V5_SOLO_GAMES.includes(p.g)); assert.equal(ROWS[p.p].length, p.n, p.p); assert.ok(p.t || WHO[p.by], p.p + ' 이름');
    for (const m of ROWS[p.p]) {
      assert.match(m.id, /^[\w-]{11}$/, p.p); assert.ok(m.start >= 0 && m.start <= m.hit && m.hit < m.end, p.p + ' 구간');
      if (p.g === 'v') assert.ok(m.q?.[0] && m.opts?.[0]?.length >= 2 && Number.isInteger(m.answer) && m.answer >= 0 && m.answer < m.opts[0].length, p.p + ' 문제');
      if (p.g === 'past') assert.ok(Number.isInteger(m.year), p.p + ' 해');
    }
    if (p.g === 'cup') assert.ok(p.n >= 8, p.p);
  }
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
