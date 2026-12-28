// 안무 담기(#3404)의 동작 읽기 파일: 나눈 것이 온전한가, 출처가 적혔는가, 받다가 끊기거나 상하면 어떻게 하는가
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, webcrypto } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { HOME, LIMIT, check } from '../tools/dance-pose-files.mjs';

const root = new URL('../public/v51/dance/', import.meta.url), text = (name) => readFile(new URL(name, root), 'utf8');

test('나눈 파일은 이어 붙이면 크기와 해시가 맞고, 25MiB 를 넘는 파일이 없으며, 모두 출처와 라이선스가 있다', async () => {
  const { list, bad } = check(HOME), note = await text('README.md'); assert.deepEqual(bad, []);
  assert.deepEqual(Object.keys(list).filter((n) => list[n].size > LIMIT), ['pose_landmark_heavy.tflite', 'many.data', 'many-h.data']);
  for (const [n, one] of Object.entries(list)) assert.ok(note.includes('| `' + n + '` | ' + one.size.toLocaleString('en-US') + ' |'), 'README 의 표에 없다: ' + n);
  for (const [f, say] of [['mediapipe', /Apache License/], ['yolox', /Apache License/], ['onnxruntime', /MIT License[\s\S]*Microsoft/], ['mp4box', /Telecom ParisTech[\s\S]*Redistributions/]]) { assert.match(await text('LICENSE-' + f + '.txt'), say); assert.ok(note.includes('LICENSE-' + f + '.txt')); }
  assert.ok(note.includes(createHash('sha256').update(await text('frames.js')).digest('hex')), 'frames.js 의 해시');
});

// 지어낸 작은 파일 하나를 둘로 나눠 준다. act 가 요청마다 무엇을 할지 고른다
async function room(act = () => null) {
  const whole = Buffer.from('0123456789'), list = { big: { size: 10, sha256: createHash('sha256').update(whole).digest('hex'), parts: 2 }, one: { size: 3, sha256: '' } };
  const disk = { 'files.json': JSON.stringify(list), 'big.0': '012345', 'big.1': '6789', one: 'abc' }, asked = [], blobs = [];
  const fetch = async (url, o = {}) => { const n = url.split('/').pop(); asked.push(n + (o.cache ? '!' : '')); const x = act(n, asked); if (x === 'cut') throw new TypeError('끊김'); return new Response(x ?? disk[n]); };
  const w = { AbortController, fetch, crypto: webcrypto, setTimeout: (f) => setTimeout(f, 0), TextDecoder, Uint8Array, Array, JSON, Promise, Error, Blob, URL: { createObjectURL: (b) => 'blob:' + blobs.push(b), revokeObjectURL: () => {} } }; w.window = w;
  vm.runInNewContext(await text('eyes.js'), w); return { F: w.DanceFiles, asked, blobs };
}
const said = async (p) => Buffer.from(await p).toString();

test('나눈 파일을 이어 붙이고, 한 번 받은 것은 다시 받지 않는다', async () => {
  const { F, asked, blobs } = await room(); assert.equal(await said(F.data('big')), '0123456789'); assert.deepEqual(asked, ['files.json', 'big.0', 'big.1']);
  await F.need(['one', 'one']); await F.need(['one']); assert.deepEqual(asked.slice(3), ['one']); assert.equal(blobs.length, 1); assert.equal(F.at('one'), 'blob:1'); assert.equal(F.at('모름'), F.home + '모름');
});

test('이어 붙인 내용이 다르면 새로 받고, 그래도 다르면 쓰지 않는다', async () => {
  const once = await room((n, l) => (n === 'big.1' && l.filter((x) => x.startsWith('big.1')).length === 1 ? '67x9' : null)); assert.equal(await said(once.F.data('big')), '0123456789'); assert.deepEqual(once.asked.slice(3), ['big.0!', 'big.1!'], '저장된 것을 믿지 않고 새로 받는다');
  const never = await room((n) => (n === 'big.1' ? '67x9' : null)); await assert.rejects(never.F.data('big'), (e) => e.net === true);
});

test('끊기면 더 해 보고, 안 되면 알리며, 다시 부르면 이어서 받는다', async () => {
  let line = false; const { F, asked } = await room((n) => (n === 'one' && !line ? 'cut' : null));
  await assert.rejects(F.need(['one']), (e) => e.net === true); assert.equal(asked.filter((n) => n.startsWith('one')).length, 3);
  line = true; await F.need(['one']); assert.equal(asked.filter((n) => n === 'files.json').length, 1); assert.equal(F.at('one'), 'blob:1');
});

test('받은 만큼을 알리고, 저장되지 않은 것만 받을 양으로 세며, 멈추면 다시 해 보지 않고 다음에 다시 받는다', async () => {
  const { F, asked } = await room(); const seen = []; await F.watch(['big'], (got, total) => seen.push([got, total])); await F.data('big'); assert.deepEqual(seen.at(-1), [10, 10]); assert.ok(seen.every(([g, t]) => t === 10 && g <= 10)); await F.watch(null);
  const got = []; let hold; const slow = await room((n) => (n === 'one' && !hold ? 'cut' : null)); const job = slow.F.need(['one']); slow.F.stop(); await assert.rejects(job, (e) => e.net === true && e.stopped === true); assert.ok(slow.asked.filter((n) => n.startsWith('one')).length <= 1, got.join()); hold = true; await slow.F.need(['one']); assert.equal(slow.F.at('one'), 'blob:1'); assert.equal(asked.length, 3);
});

