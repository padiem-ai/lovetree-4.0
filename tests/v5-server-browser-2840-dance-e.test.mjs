// 따라 하기의 안무 담기(#3404): 여러 사람. 영상은 이 화면의 캐릭터 셋이 춤추는 것을 찍은 짧은 것이다(tests/fixtures/dance-three.webm).
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { SLOW, opts, until, start, visitor, ready, moves } from './helpers/v51-dance.mjs';

const CLIP = fileURLToPath(new URL('./fixtures/dance-three.webm', import.meta.url));

test('#3404 여러 사람: 모두 찾아 번호를 붙이고, 고른 사람만 배우며, 사람마다 고른 캐릭터가 춘다. WebGPU 가 없으면 큰 파일 없이 한 사람씩 본다', opts(170000), async (t) => {
  const { browser, origin } = await start(t), { p, errors, out, got, open } = await visitor(browser, origin, { width: SLOW ? 390 : 1366, height: 844, before: SLOW ? () => { localStorage.setItem('lt72.dance.lv2', '0'); Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined }); } : () => { Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined }); } });
  await open(); await ready(p); await p.locator('#file').setInputFiles(CLIP); await p.waitForFunction(() => !document.getElementById('whoBar').hidden || document.getElementById('wX').textContent === '닫기', null, { timeout: 120000 });
  assert.equal(await p.locator('#wT').innerText(), '누구를 배울까요'); const nums = p.locator('#whoBar .nums button'); assert.deepEqual(await nums.allInnerTexts(), ['모두', '1', '2', '3', '3명 배우기', '닫기']); assert.equal(await nums.first().getAttribute('aria-pressed'), 'true');
  // 1번과 3번만. 1번의 캐릭터는 바꾼다
  await nums.nth(1).click(); await nums.nth(3).click(); assert.deepEqual(await nums.evaluateAll((l) => l.slice(0, 4).map((b) => b.getAttribute('aria-pressed'))), ['false', 'true', 'false', 'true']); assert.equal(await nums.nth(4).innerText(), '2명 배우기');
  const who = p.locator('#whoBar .who9'); await who.locator('button').first().click(); assert.match(await who.innerText(), /1번 캐릭터를 골라 주세요/);
  await who.locator('[data-k=varsity]').click(); await nums.nth(4).click();
  await p.waitForFunction(() => window.dance.M.learned || document.getElementById('wX').textContent === '닫기', null, { timeout: 140000 });
  const m = await p.evaluate(() => ({ said: document.getElementById('wT').textContent + (window.__why || ''), who: (dance.M.all || []).map((a) => a.who), cast: dance.M.cast, real: (dance.M.all || []).every((a) => a.q.length === a.T * a.N * 3 && a.q.every(Number.isFinite)), left: (dance.M.all || []).map((a) => a.at[0]) }));
  assert.deepEqual(m.who, [0, 2], JSON.stringify(m)); assert.ok(m.real && m.left[0] < m.left[1], JSON.stringify(m)); assert.deepEqual(Object.keys(m.cast), ['0', '2']); assert.equal(m.cast[0], 'varsity'); assert.notEqual(m.cast[2], 'varsity');
  assert.deepEqual(got.filter((u) => /_pose1\/(many|ortg)/.test(u)), []); assert.deepEqual(out, []); assert.equal(await p.evaluate(() => Object.entries(localStorage).filter(([k, v]) => /dance-three/.test(k + v)).length), 0); await moves(p); assert.deepEqual(errors, []);
});

test('#3404 배울 수 없는 브라우저에서는 받지 않고 까닭을 말한다', opts(90000), async (t) => {
  const { browser, origin } = await start(t), { p, errors, got, open } = await visitor(browser, origin, { width: 390, height: 844, before: () => { WebAssembly.validate = () => false; } });
  await open(); await ready(p); await p.locator('#file').setInputFiles(CLIP); await until(p, () => document.getElementById('wT').textContent === '이 브라우저에서는 춤을 배울 수 없어요'); assert.equal(await p.locator('#wP').innerText(), '브라우저를 새 버전으로 바꾸거나 다른 기기에서 해 주세요');
  assert.deepEqual(got.filter((u) => u.includes('/_pose1/')), []); await p.locator('#wX').click(); assert.equal(await p.locator('#work').isVisible(), false); await moves(p); assert.deepEqual(errors, []);
});
