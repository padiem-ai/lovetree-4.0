// #3376 내 프로필 창의 [사진 바꾸기]와 [나라] 칸: 글과 모양은 디자인 11판 그대로, 나라는 설정 메뉴의 나라 줄과 같은 값을 쓴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { until, opts, start } from './helpers/v51-pocket.mjs';
import { device } from './helpers/v5-server-2840.mjs';
import { setAt } from './helpers/v51-mine.mjs';

const SIZES = [1366, 390];
// 1픽셀 그림. 사진으로 고르면 줄여서 이 브라우저에만 둔다
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
const openProfile = async (p) => {
  if (!await p.locator('#me[open]').count()) {
    if (!await p.locator('#mine[open]').count()) await p.locator('#meGo').click();
    await p.locator('#mine .mnLead').first().click();
  }
  await p.locator('#me[open]').waitFor(); await until(p, () => document.querySelector('#meLand')?.disabled === false && document.querySelector('#meLand')?.options.length > 10);
};
const closeProfile = async (p) => { await p.locator('#me .x').click(); await until(p, () => !document.querySelector('#me[open]')); };

test('#3376 내 프로필 창: 11판의 [사진 바꾸기]와 [나라] 칸이 제자리에 있고, 고른 사진은 이 브라우저에만 남는다', opts(150000), async (t) => {
  const { server, browser } = await start(t), origin = server.origin;
  for (const width of SIZES) {
    const dev = await device(browser, origin, { width }), { p } = dev, sent = [];
    p.on('request', (r) => { const b = r.postData(); if (b && b.includes('data:image')) sent.push(r.url()); });
    await dev.go('/v51/'); await openProfile(p);
    assert.deepEqual(await p.locator('#me .meCap').allInnerTexts(), ['내 얼굴', '나라', '내 취향'], width + ': 갈래 글');
    assert.equal(await p.locator('#mePhoto').innerText(), '사진 바꾸기', width + ': 사진 바꾸기 글');
    assert.equal(await p.locator('#meLand').evaluate((e) => e.tagName + ':' + e.options[0].textContent + ':' + e.getAttribute('aria-label')), 'SELECT:모든 나라:나라', width + ': 나라 고르개');
    assert.equal(await p.locator('#meLand').evaluate((e) => e.getBoundingClientRect().height >= 44), true, width + ': 나라 고르개 높이');
    await p.locator('#mePhoto input').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: PNG });
    await until(p, () => String(LT.mePhoto() || '').startsWith('data:image/jpeg'));
    await until(p, () => document.getElementById('mePic').classList.contains('photo') && document.getElementById('mePic').src.startsWith('data:image/jpeg'));
    await closeProfile(p); await openProfile(p);
    assert.equal(await p.locator('#mePic').evaluate((e) => e.classList.contains('photo') && e.src.startsWith('data:image/jpeg')), true, width + ': 다시 열어도 그 사진');
    await closeProfile(p);
    if (!await p.locator('#mine.open, #mine[open]').count()) await p.locator('#meGo').click();
    assert.equal(await p.locator('#mine .mnLead img').evaluate((e) => e.classList.contains('photo') && e.src.startsWith('data:image/jpeg')), true, width + ': 내 메뉴 얼굴도 그 사진');
    assert.deepEqual(sent, [], width + ': 사진을 서버로 보내지 않는다');
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('#3376 나라: 프로필 창과 설정 메뉴가 같은 값을 쓰고, 한쪽에서 바꾸면 다른 쪽에도 바로 보인다', opts(150000), async (t) => {
  const { server, browser } = await start(t);
  for (const width of SIZES) {
    const dev = await device(browser, server.origin, { width }), { p } = dev, country = async () => (await server.workspace('subject-a'))?.doc?.prefs?.country || '';
    await dev.go('/v51/'); await openProfile(p);
    await p.locator('#meLand').selectOption('jp'); await until(p, () => document.body.innerText.includes('나라를 바꿨어요'));
    await until(p, () => document.getElementById('meLand').value === 'jp');
    for (let i = 0; i < 20 && await country() !== 'jp'; i++) await p.waitForTimeout(100);
    assert.equal(await country(), 'jp', width + ': 프로필에서 고른 나라가 저장된다');
    await closeProfile(p);
    await setAt(p, 'land'); const row = p.locator('#mine .mnLand select'); await until(p, () => document.querySelector('#mine .mnLand select')?.disabled === false);
    assert.equal(await row.inputValue(), 'jp', width + ': 설정 메뉴에도 같은 값');
    await row.selectOption('kr'); await until(p, () => document.body.innerText.includes('나라를 바꿨어요'));
    for (let i = 0; i < 20 && await country() !== 'kr'; i++) await p.waitForTimeout(100);
    assert.equal(await country(), 'kr', width + ': 설정에서 고른 나라가 저장된다');
    await p.keyboard.press('Escape'); await until(p, () => !document.querySelector('#mine[open]'));
    await openProfile(p);
    assert.equal(await p.locator('#meLand').inputValue(), 'kr', width + ': 프로필 창에 바로 보인다');
    await closeProfile(p); await openProfile(p);
    assert.equal(await p.locator('#meLand').inputValue(), 'kr', width + ': 새로 고쳐도 그대로');
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('#3376 사진은 계정마다 따로다: 앞사람이 고른 사진이 뒷사람과 손님에게 나오지 않고, 로그아웃하면 기기에서도 사라진다', opts(150000), async (t) => {
  const { server, browser } = await start(t), origin = server.origin;
  const dev = await device(browser, origin, { width: 1366 }), { ctx, p } = dev;
  await dev.go('/v51/'); await openProfile(p);
  await p.locator('#mePhoto input').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: PNG });
  await until(p, () => String(LT.mePhoto() || '').startsWith('data:image/jpeg'));
  await closeProfile(p);
  assert.equal(await p.evaluate(() => Object.keys(localStorage).filter((k) => /photo/.test(k)).length), 1, '기기에 사진은 하나');
  // 가 계정이 나간다
  await p.evaluate(() => account.leave());
  await until(p, () => !document.querySelector('#me[open]'));
  assert.deepEqual(await p.evaluate(() => [LT.mePhoto(), Object.keys(localStorage).filter((k) => /photo/.test(k))]), ['', []], '나가면 기기에 남지 않는다');
  // 손님: 기기에 사진이 없고, 내 메뉴 얼굴에도 사진이 없다
  await dev.go('/v51/');
  assert.equal(await p.evaluate(() => LT.mePhoto()), '', '손님에게 나오지 않는다');
  assert.equal(await p.locator('img.photo').count(), 0, '손님 화면에 사진이 없다');
  // 나 계정으로 들어간다
  await p.goto(origin + '/auth/login?next=%2Fv51%2F&as=subject-b', { waitUntil: 'load' });
  await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_b', null, { timeout: 20000 });
  await p.goto(origin + '/v51/', { waitUntil: 'load' });
  await openProfile(p);
  assert.equal(await p.evaluate(() => LT.mePhoto()), '', '새 사람에게는 앞사람 사진이 없다');
  assert.equal(await p.locator('#mePic').evaluate((e) => e.classList.contains('photo') || e.src.startsWith('data:')), false, '프로필 창');
  await closeProfile(p);
  if (!await p.locator('#mine[open]').count()) await p.locator('#meGo').click();
  assert.equal(await p.locator('#mine .mnLead img').evaluate((e) => e.classList.contains('photo')), false, '내 메뉴');
  await p.keyboard.press('Escape');
  await p.goto(origin + '/v51/space', { waitUntil: 'load' });
  await p.locator('#spMe .spFace img').waitFor({ timeout: 20000 });
  assert.equal(await p.locator('#spMe .spFace img').evaluate((e) => e.classList.contains('photo')), false, '나의 공간');
  assert.deepEqual(dev.errors, []); await ctx.close();
});

test('#3376 나라 목록을 받지 못하면 고르개와 제목과 안내 글이 함께 사라진다', opts(120000), async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await p.route(/world\.js/, (r) => r.abort());
  await dev.go('/v51/'); await p.locator('#meGo').click(); await p.locator('#mine .mnLead').first().click();
  await p.locator('#me[open]').waitFor();
  await until(p, () => !!document.querySelector('#me #mePhoto') && !document.getElementById('meLand'));
  assert.deepEqual(await p.locator('#me .meCap').allInnerTexts(), ['내 얼굴', '내 취향'], '나라 제목도 없다');
  assert.equal((await p.locator('#me').innerText()).includes('우리나라 인기 순간에 쓰여요'), false, '안내 글도 없다');
  assert.deepEqual(dev.errors, []);
  await dev.ctx.close();
});
