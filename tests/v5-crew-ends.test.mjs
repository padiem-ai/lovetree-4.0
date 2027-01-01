// #3376 친구 트리 순간의 끝을 12판처럼 몇 초 더 가게 고친 자료를 읽어 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DIR = fileURLToPath(new URL('../public/v51/crew/', import.meta.url));
const rest = JSON.parse(readFileSync(DIR + 'rest.json', 'utf8')).trees;
const parts = readdirSync(DIR).filter((f) => /^rest-\d+\.json$/.test(f)).sort().flatMap((f) => JSON.parse(readFileSync(DIR + f, 'utf8')));
const moment = (tree, id, start) => rest.find((t) => t[0] === tree)?.[4].find((m) => m[0] === id && Math.abs(m[1] - start) < 0.05);

test('#3376 친구 트리 자료: 바뀐 순간 셋의 끝이 12판 값과 같고, rest 와 나눈 파일이 서로 같다', () => {
  const ends = [[['wave-1-1982', 'IFQYgQ6LEh4', 196.9], 206.9], [['wave-1-1982', 'GIrGDd-G56U', 56], 66], [['heart-방1-8270', 'OcfUKrE9q8s', 4], 14]];
  for (const [[tree, id, start], end] of ends) {
    const m = moment(tree, id, start);
    assert.ok(m, '순간이 있다: ' + tree + ' ' + id);
    assert.equal(Math.round((m[1] + m[3]) * 10) / 10, end, tree + ' ' + id + ' 끝');
  }
  assert.equal(parts.length, rest.length, '나눈 파일의 트리 수가 같다');
  assert.deepEqual(parts, rest, 'rest 와 나눈 파일의 값이 서로 같다');
  assert.equal(rest.length, 1349, '트리 수');
  assert.equal(rest.reduce((n, t) => n + t[4].length, 0), 9361, '순간 수');
  assert.equal(rest.some((t) => t[4].some((m) => !(m[3] > 0))), false, '끝이 시작보다 뒤다');
});
