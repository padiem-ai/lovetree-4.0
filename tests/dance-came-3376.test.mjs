// 따라 하기를 연 주소를 읽는 규칙(#3376): 주소에 실린 값은 믿지 않고, 적어 둔 자리나 우리 공연 목록과 맞을 때만 쓴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { find, read } from '../public/v51/dance/came.js';

const data = JSON.parse(readFileSync(new URL('../public/v51/vip/data.json', import.meta.url), 'utf8')), show = data.무대.find((m) => !m.종류), one = show.자리들[0], game = data.무대.find((m) => m.종류 && !data.무대.some((n) => !n.종류 && n.자리들.some((s) => s.id === m.자리들[0].id)));

test('#3376 적어 둔 자리의 그 영상일 때만 보던 것으로 여긴다', () => {
  const view = { state: 'seat', seat: 'f0', v: one.id }, q = '?from=vip&v=' + one.id + '&t=61';
  assert.deepEqual(read(q, view), { vip: true, asked: true, v: one.id, t: 61, same: true });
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
