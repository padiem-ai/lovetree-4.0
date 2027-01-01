// #3376 화면의 "메모"를 디자인 11판처럼 "속마음"으로 부른다. 한국어 사전에서 속마음 뒤에 붙은 조사가 어색한 곳을 찾는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const KO = readFileSync(new URL('../public/v5/limone/lang/ko.js', import.meta.url), 'utf8');
// 대괄호·별표 같은 화면 장식은 떼고 본다: [속마음]는 → 속마음는
const bare = KO.replace(/[[\]*]/g, '');

test('#3376 한국어 사전: 속마음 뒤에 어색한 조사가 붙은 곳이 없다', () => {
  const bad = [];
  for (const m of bare.matchAll(/속마음(와|는|를|가|로|하)/g)) bad.push(bare.slice(Math.max(0, m.index - 14), m.index + 12).replace(/\s+/g, ' '));
  assert.deepEqual(bad, [], '어색한 조사: ' + bad.length + '곳');
});

test('#3376 한국어 사전: 속마음과 짝이 되는 말이 남아 있지 않다', () => {
  // 11판이 속마음이라 부르는 자리에 "메모"가 섞이면 한 화면에서 두 이름이 된다
  const mixed = [...bare.matchAll(/[^.\n]{0,20}[메][모][가-힣]?/g)].map((m) => m[0].trim()).filter((x) => /메모(쓰기|고치기|지우기)/.test(x));
  assert.deepEqual(mixed, [], '속마음과 섞인 말');
});
