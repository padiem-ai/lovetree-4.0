// 따라 하기의 안무 담기(#3404): 내 영상과 유튜브 링크로 배우기. 영상은 이 화면의 캐릭터가 춤추는 것을 찍은 짧은 것이다(tests/fixtures/dance-one.webm).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { SLOW, opts, until, start, visitor, ready, moves } from './helpers/v51-dance.mjs';

const CLIP = fileURLToPath(new URL('./fixtures/dance-one.webm', import.meta.url)), LEARN = /\/(_pose1|(_\w+\.)?(learn|eyes|people|find|solve|frames|many)\.js)/;

// 배우기는 CI 에서 한 번에 1분이 넘는다. 두 번 배우는 것을 한 시험에 두면 170초를 넘겨서, 첫 시험이 배워 둔 화면을 다음 시험이 이어받는다
const closers = []; let kept = null; after(async () => { for (const close of closers) await close(); });

test('#3404 내 영상으로 배우기: 누를 때만 받고, 끊기면 다시 받고, 배우는 동안 밖으로 나가는 것이 없으며, 남는 것은 움직임뿐이다', opts(170000), async (t) => {
  const { browser, origin } = await start({ after: (close) => closers.push(close) }), { ctx, p, errors, out, got, open } = await visitor(browser, origin, { width: SLOW ? 390 : 1366, height: 844, before: SLOW ? () => { localStorage.setItem('lt72.dance.lv2', '0'); } : undefined });
  const sent = []; p.on('request', (r) => { if (r.method() !== 'GET' || r.postData()) sent.push(r.method() + ' ' + r.url()); });
  await open(); await ready(p); assert.deepEqual(got.filter((u) => LEARN.test(u)), [], '열 때는 배우는 것을 받지 않는다');
  // 한 파일이 끊긴다: 까닭을 말하고, 닫으면 추던 춤으로 돌아간다
  await p.route('**/pose_web.binarypb', (r) => r.abort()); await p.locator('#file').setInputFiles(CLIP); await until(p, () => document.getElementById('wP').textContent === '인터넷 연결을 확인하고 다시 해 주세요'); assert.equal(await p.locator('#wT').innerText(), '준비하지 못했어요'); await p.locator('#wX').click(); await moves(p);
  assert.equal(await p.evaluate(() => localStorage.getItem('lt72.dance.lv2')), SLOW ? '0' : null, '끊긴 것을 기계가 느린 것으로 여기지 않는다');
  await p.unroute('**/pose_web.binarypb'); const from = got.length, writes = sent.length; await p.locator('#file').setInputFiles(CLIP); await until(p, () => !document.getElementById('work').hidden);
  await p.waitForFunction(() => document.getElementById('sub').textContent === 'dance-one' || /못|멈/.test(document.getElementById('wT').textContent), null, { timeout: 140000 });
  assert.equal(await p.evaluate(() => document.getElementById('wT').textContent + (window.__why || '')), '춤을 배우는 중' + await p.evaluate(() => window.__why || '')); assert.equal(await p.locator('#sub').textContent(), 'dance-one');
  const m = await p.evaluate(() => ({ dur: dance.M.dur, n: dance.M.q.length === dance.M.T * dance.M.N * 3, real: dance.M.q.every(Number.isFinite), hand: dance.M.h.length === dance.M.T * 42, found: dance.M.score.found, sub: document.getElementById('sub').textContent, say: document.getElementById('say').textContent }));
  assert.ok(m.dur > 1.4 && m.dur < 2.6, String(m.dur)); assert.ok(m.n && m.real && m.hand && m.found > .7, JSON.stringify(m)); assert.equal(m.sub, 'dance-one'); assert.match(m.say, /다 배웠어요|어림이에요/);
  // 배우는 동안: 우리 서버의 배우는 파일(과 화면의 글꼴 · 캐릭터)만 받고, 보낸 것은 없다. 같은 파일을 두 번 받지 않는다
  const asked = got.slice(from); assert.deepEqual(asked.filter((u) => !LEARN.test(u) && !/\.data$|\/face\/|^\/fonts\/.+\.woff2$/.test(u)), []); assert.deepEqual(out, []); assert.deepEqual(sent.slice(writes), []);
  const pose = got.filter((u) => u.includes('/_pose1/') && !u.endsWith('pose_web.binarypb')); assert.ok(pose.length > 10); assert.equal(new Set(pose).size, pose.length, '한 번 받은 것은 다시 받지 않는다');
  // 남는 것: 이 기기의 [내 춤]에 이름과 움직임 숫자만. 영상 · 장면은 없고 서버에는 보내지 않는다
  const left = await p.evaluate(async () => { const all = await new Promise((ok) => { const r = indexedDB.open('lt-dance'); r.onsuccess = () => { const q = r.result.transaction('d').objectStore('d').getAll(); q.onsuccess = () => { r.result.close(); ok(q.result); }; }; }); const [one] = all; return { n: all.length, keys: Object.keys(one).sort(), name: one.name, numbers: one.q instanceof Int16Array, media: Object.values(one).some((v) => v instanceof Blob || v instanceof ImageData || v instanceof HTMLElement), ls: Object.entries(localStorage).filter(([k, v]) => /dance-one/.test(k + v)).map(([k]) => k), peek: document.getElementById('workC').width }; });
  assert.deepEqual(left, { n: 1, keys: ['all', 'at', 'box', 'dur', 'fps', 'h', 'hand', 'J', 'name', 'q', 't0', 'T', 'yt'].sort(), name: 'dance-one', numbers: true, media: false, ls: [], peek: 1 });
  await until(p, () => document.getElementById('mine').textContent === '내 춤 1');
  assert.deepEqual(errors, []); kept = { ctx, p, errors };
});

test('#3404 내 영상으로 배우기 이어서: 다시 열면 마지막에 보던 내 춤으로 열고, 다시 배우면 원본과 나란히 본다', opts(170000), async () => {
  assert.ok(kept, '앞 시험이 배운 것이 있어야 한다'); const { ctx, p, errors } = kept;
  // 다시 열면 마지막에 보던 내 춤으로 연다
  await p.reload(); await ready(p); await until(p, () => document.getElementById('sub').textContent === 'dance-one'); await p.locator('#file').setInputFiles(CLIP); await p.waitForFunction(() => !document.getElementById('side').hidden, null, { timeout: 140000 });
  // 원본과 나란히
  const seen = () => p.locator('#side').isVisible(); assert.equal(await seen(), true); assert.equal(await p.locator('#pair').getAttribute('aria-pressed'), 'true'); await p.locator('#sideX').click(); assert.equal(await seen(), false); await p.locator('#pair').evaluate((b) => b.click()); assert.equal(await seen(), true); await moves(p);
  assert.deepEqual(errors, []); await ctx.close();      // 열어 둔 채로 두면 다음 시험이 느려진다
});

test('#3404 링크로 배우기: 공식 재생기로 틀고, 사용자가 화면을 공유해야 시작하며, 재생기 위에는 아무것도 없다. 휴대폰에서는 까닭을 말한다', opts(170000), async (t) => {
  const { browser, origin } = await start(t), over = (p) => p.evaluate(() => { const a = document.getElementById('ytBox').getBoundingClientRect(), hit = []; for (let x = 1; x < 20; x += 1) for (let y = 1; y < 20; y += 1) { const e = document.elementFromPoint(a.left + a.width * x / 20, a.top + a.height * y / 20); if (e && !e.closest('#ytBox')) hit.push(e.id || e.tagName); } return { hit: [...new Set(hit)], w: a.width, h: a.height }; });
  { const { ctx, p, errors, out, open } = await visitor(browser, origin, { height: 900, youtube: true, before: () => { window.__asked = 0; navigator.mediaDevices.getDisplayMedia = () => { window.__asked += 1; return Promise.reject(new DOMException('x', 'NotAllowedError')); }; } });
    await p.route('**/_pose1/**', (r) => r.abort()); await open(); await ready(p); await p.locator('#pick').click(); assert.equal(await p.locator('#add b').innerText(), '어떤 춤을 배울까요');
    await p.locator('#addL').fill('노래 제목'); await p.locator('#addGo').click(); await until(p, () => document.getElementById('addS').textContent === '유튜브 링크를 붙여 주세요');
    await p.locator('#addL').fill('https://youtu.be/abcdefghijk?t=3'); await p.locator('#addGo').click(); await p.locator('#lkGo').waitFor(); assert.equal(await p.locator('#lkGo').innerText(), '배우기 시작'); assert.equal(await p.evaluate(() => window.__asked), 0, '누르기 전에는 공유를 묻지 않는다');
    let at = await over(p); assert.deepEqual(at.hit, []); assert.ok(at.w >= 200 && at.h >= 200); assert.equal(await p.locator('#ytBox iframe').count(), 1);
    await p.locator('#lkGo').click(); await until(p, () => document.getElementById('say').textContent === '[공유]를 눌러야 댄서가 볼 수 있어요'); assert.equal(await p.evaluate(() => window.__asked), 1); at = await over(p); assert.deepEqual(at.hit, [], '알림도 재생기를 덮지 않는다');
    await p.locator('#lkX').click(); await until(p, () => !document.body.classList.contains('linking') && document.getElementById('side').hidden); await moves(p); assert.deepEqual(errors, []); assert.deepEqual(out, []); await ctx.close(); }
  if (SLOW) return;
  { const { p, errors, open } = await visitor(browser, origin, { width: 390, height: 844, youtube: true, before: () => { navigator.mediaDevices.getDisplayMedia = undefined; } });
    await p.route('**/_pose1/**', (r) => r.abort()); await open(); await ready(p); await p.evaluate(() => document.querySelector('#tabs [data-t=more]').click()); await p.locator('#pick').click(); await p.locator('#addL').fill('https://youtu.be/abcdefghijk'); await p.locator('#addGo').click();
    await until(p, () => document.getElementById('say').textContent === '링크로 배우기는 컴퓨터에서 돼요. 폰에서는 내 영상을 넣어 주세요'); assert.equal(await p.evaluate(() => document.body.classList.contains('linking')), false); await moves(p); assert.deepEqual(errors, []); }
});
