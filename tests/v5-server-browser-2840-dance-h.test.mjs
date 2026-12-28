// 따라 하기의 받기(#3404): 받은 만큼 막대를 채우고, 끊기면 다시 받고, [그만하기]로 멈추며, 휴대폰 데이터에서는 묻고 받는다. 영상은 이 화면의 캐릭터가 춤추는 것을 찍은 짧은 것이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { opts, until, start, visitor, ready, moves } from './helpers/v51-dance.mjs';

const CLIP = fileURLToPath(new URL('./fixtures/dance-one.webm', import.meta.url)), FIRST = '처음 한 번만 받아요. 다음부터는 바로 시작해요';
// 캐릭터를 1초에 다섯 번만 그린다(그림 장치가 없는 CI 에서 가볍게). 가장 가벼운 자세 모델을 쓴다
const calm = () => { localStorage.setItem('lt72.dance.lv2', '0'); const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => setTimeout(() => raf(f), 200); };
const see = async (browser, origin, more) => { const v = await visitor(browser, origin, { width: 390, height: 844, before: calm, ...more }), asked = []; v.p.on('response', (r) => { if (r.url().includes('/_pose1/') && r.status() === 200) asked.push(r.url().split('/').pop()); }); /* '저장돼 있나' 확인(only-if-cached)은 밖으로 나가지 않아 성공한 응답만 센다 */ await v.open(); await ready(v.p); return { ...v, asked }; };
const pose = (l) => l.filter((n) => n !== 'files.json');
const wp = (p) => p.locator('#wP').innerText();

test('#3404 받는 동안: 막대가 받은 만큼 차고, [그만하기]를 누르면 받는 것도 멈추며, 끊기면 [다시 받기]로 이어 받는다', opts(170000), async (t) => {
  const { browser, origin } = await start(t), { p, errors, asked } = await see(browser, origin);
  // 파일 하나를 붙들어 두고 그 앞까지 찬 막대를 본다
  let free = () => {}; const held = new Promise((ok) => { free = ok; }); await p.route('**/_pose1/find.data', async (r) => { await held; await r.abort().catch(() => {}); });
  await p.locator('#file').setInputFiles(CLIP); await until(p, (w) => document.getElementById('wP').textContent === w, FIRST);
  await until(p, () => parseFloat(document.querySelector('#work u').style.width) > 40 && !document.querySelector('#work i').classList.contains('go')); const half = await p.evaluate(() => [parseFloat(document.querySelector('#work u').style.width), +document.querySelector('#work i').getAttribute('aria-valuenow')]); assert.ok(half[0] < 100 && half[1] === half[0], JSON.stringify(half));
  await until(p, () => true); await p.waitForTimeout(300); await p.locator('#wX').click(); assert.equal(await p.locator('#work').isVisible(), false); await moves(p); free(); const stopped = asked.length; await p.waitForTimeout(2500); assert.equal(asked.length, stopped, '그만한 뒤에는 더 받지 않고 다시 해 보지도 않는다');
  // 끊긴 것: 까닭을 말하고 그 자리에서 다시 받는다
  await p.unroute('**/_pose1/find.data'); await p.route('**/_pose1/find.data', (r) => r.abort()); await p.locator('#file').setInputFiles(CLIP); await until(p, () => !document.getElementById('wR').hidden); assert.equal(await wp(p), '인터넷 연결을 확인하고 다시 해 주세요'); assert.equal(await p.locator('#wR').innerText(), '다시 받기'); assert.equal(await p.locator('#wX').innerText(), '닫기');
  await p.unroute('**/_pose1/find.data'); await p.locator('#wR').click(); await p.waitForFunction(() => document.getElementById('sub').textContent === 'dance-one', null, { timeout: 140000 }); assert.deepEqual(errors, []);
});

test('#3404 휴대폰 데이터를 쓰는 중이면 크기를 알리고 [받기]를 눌러야 받는다. 안 받으면 아무것도 받지 않는다', opts(170000), async (t) => {
  const { browser, origin } = await start(t), cellular = () => { Object.defineProperty(Navigator.prototype, 'connection', { configurable: true, get: () => ({ type: 'cellular', saveData: false }) }); };
  const { ctx, p, errors, asked, open } = await see(browser, origin); await ctx.addInitScript(cellular); await open(); await ready(p); asked.length = 0;
  await p.evaluate(() => document.getElementById('pick').click()); await p.waitForTimeout(1500); assert.deepEqual(pose(asked), [], '창을 여는 것만으로는 받지 않는다'); await p.locator('#addX').click();
  await p.locator('#file').setInputFiles(CLIP); await until(p, () => !document.getElementById('wR').hidden); assert.match(await wp(p), /^휴대폰 데이터를 쓰고 있어요\. 받는 크기는 최대 \d+MB 예요$/); assert.equal(await p.locator('#wR').innerText(), '받기'); assert.deepEqual(pose(asked), []);
  await p.locator('#wX').click(); assert.equal(await p.locator('#work').isVisible(), false); assert.deepEqual(pose(asked), []);
  await p.locator('#file').setInputFiles(CLIP); await until(p, () => !document.getElementById('wR').hidden); await p.locator('#wR').click(); await p.waitForFunction(() => document.getElementById('sub').textContent === 'dance-one', null, { timeout: 140000 }); assert.ok(pose(asked).length > 5);
  assert.deepEqual(errors, []);      // 받아 둔 뒤에 묻지 않는 것은 여기서 볼 수 없다(시험이 요청을 가로채면 브라우저가 저장해 두지 않는다)
});
