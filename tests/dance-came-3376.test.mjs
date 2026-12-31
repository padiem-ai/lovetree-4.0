// 따라 하기를 연 주소를 읽는 규칙(#3376): 주소에 실린 값은 믿지 않고, 적어 둔 자리나 우리 공연 목록과 맞을 때만 쓴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { find, many, read, second, way } from '../public/v51/dance/came.js';

const data = JSON.parse(readFileSync(new URL('../public/v51/vip/data.json', import.meta.url), 'utf8')), show = data.무대.find((m) => !m.종류), one = show.자리들[0], game = data.무대.find((m) => m.종류 && !data.무대.some((n) => !n.종류 && n.자리들.some((s) => s.id === m.자리들[0].id)));

test('#3376 적어 둔 자리의 그 영상일 때만 보던 것으로 여긴다', () => {
  const view = { state: 'seat', seat: 'f0', v: one.id }, q = '?from=vip&v=' + one.id + '&t=61';
  assert.deepEqual(read(q, view), { vip: true, asked: true, v: one.id, t: 61, blind: false, put: false, stage: '', seat: '', same: true });
  for (const other of [null, {}, { ...view, state: 'hall' }, { ...view, v: 'abcdefghijk' }]) assert.equal(read(q, other).same, false);
});
test('#3376 모양이 틀린 영상과 초는 쓰지 않는다', () => {
  for (const v of ['', 'short', 'https://youtu.be/abcdefghijk', '<img src=x>', one.id + 'x']) assert.equal(read('?from=vip&v=' + encodeURIComponent(v), null).v, '', v);
  for (const t of ['-3', '1e9', 'NaN', '1.5', '', '999999']) assert.equal(read('?v=' + one.id + '&t=' + t, null).t, 0, t);
  assert.equal(read('?v=' + one.id, null).t, null); assert.equal(read('', null).asked, false);
});
test('#3376 우리 공연 목록에 있는 영상만 찾고, 경기의 영상은 찾지 않는다', () => {
  assert.equal(find(data, one.id), one.길이초); assert.equal(find(data, 'abcdefghijk'), null); assert.equal(find(null, one.id), null); assert.equal(find(data, game.자리들[0].id), null);
});
test('#3376 주소의 공연 · 자리가 적어 둔 것과 다르거나 가린 공연이 아니면 보던 자리로 여기지 않는다', () => {
  const view = { state: 'seat', show: '노래|곳|날', seat: 'f3', v: one.id }, q = (s, seat) => '?from=vip&v=' + one.id + '&t=61&stage=' + encodeURIComponent(s) + '&seat=' + seat;
  assert.equal(read(q('노래|곳|날', 'f3'), view).same, true);
  for (const [s, seat] of [['노래|다른 곳|날', 'f3'], ['노래|곳|날', 'f2'], ['', 'f3']]) assert.equal(read(q(s, seat), view).same, false);
  assert.equal(read(q('노래|곳|날', 'f3'), { ...view, blind: ['f3'] }).same, false);
  assert.equal(read('?v=' + one.id + '&b=1', view).same, false); assert.equal(read('?v=' + one.id + '&b=1', { ...view, blind: ['f3'] }).same, true);
  assert.equal(read(q('가'.repeat(201), '<b>'), null).stage, ''); assert.equal(read(q('노래', '<b>'), null).seat, '');
});
test('#3376 초는 적어 둔 초이거나 영상 길이보다 짧을 때만 쓰고, 길이를 모르면 처음부터다', () => {
  assert.equal(second(61, 245, undefined), 61); assert.equal(second(245, 245, undefined), 0); assert.equal(second(99999, 245, 61.4), 0); assert.equal(second(30, 0, undefined), 0); assert.equal(second(30, 0, 30.6), 30); assert.equal(second(null, 245, undefined), null);
});
test('#3376 돌아갈 곳: 공연과 자리를 함께 보내고, 어디였는지 알 수 없으면 목록이다', () => {
  const v = one.id, list = '/v51/vip/?list=1';
  assert.equal(way({ v, t: 61, put: true, stage: 'a|b & c', seat: 'f3', shows: 2 }), '/v51/vip/?v=' + v + '&t=61&stage=a%7Cb%20%26%20c&seat=f3');
  for (const c of [null, { v: '' }, { v, blind: true, shows: 1 }, { v, put: true, stage: '', seat: 'f3', shows: 1 }, { v, put: true, stage: 'a', seat: '', shows: 1 }, { v, shows: 2 }, { v }]) assert.equal(way(c), list);
  assert.equal(way({ v, t: 5, shows: 1 }), '/v51/vip/?v=' + v + '&t=5'); assert.equal(many(data, 'XVGi-iDfFNY'), 2);
});
