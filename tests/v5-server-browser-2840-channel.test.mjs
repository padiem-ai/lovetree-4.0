// #3213 내 채널 화면. 유튜브는 시험 서버의 가짜 목록만 쓴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, device } from './helpers/v5-server-2840.mjs';
import { chromium, skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';

const CID = 'UC' + 'a'.repeat(22);

test('#3213 내 채널: 칩, 따라가기, 두 칸, 재생기, 자판, 390·768·1366 밝은 화면과 어두운 화면', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce', locale: 'ko-KR' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); localStorage.setItem('lt72.theme', 'dark'); localStorage.setItem('lt72.how.all', '1'); localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { asked: true } })); } catch {} });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(server.origin + '/auth/login?next=' + encodeURIComponent('/v51/moments'), { waitUntil: 'load' });
  await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
  await p.locator('#mmChips [data-k=channel]').waitFor({ timeout: 20000 });
  await p.locator('#mmChips [data-k=channel]').click();
  await p.locator('#fvBox input').waitFor();
  await p.locator('#fvBox input').fill('https://www.youtube.com/@samplechan');
  await p.locator('#fvBox button[type=submit]').click();
  await p.locator('.fvCard strong').first().waitFor({ timeout: 20000 });
  assert.match(await p.locator('.fvCard strong').first().innerText(), /video/i);
  const card = p.locator('.fvPic').first();
  await card.focus();
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => window.__yt && window.__yt.players && window.__yt.players.length > 0, null, { timeout: 10000 });
  const player = await p.evaluate(() => {
    const frame = document.querySelector('#fvBox .fvFrame');
    const box = frame.getBoundingClientRect();
    const host = window.__yt.players.at(-1).opts.host;
    const midX = box.left + box.width / 2, midY = box.top + Math.min(box.height / 2, 80);
    const top = document.elementFromPoint(midX, midY);
    return { w: box.width, h: box.height, host, top: top && (top.tagName === 'IFRAME' || frame.contains(top)) };
  });
  assert.ok(player.w >= 200 && player.h >= 200, '재생기 ' + player.w + 'x' + player.h);
  assert.equal(player.host, 'https://www.youtube-nocookie.com');
  assert.equal(player.top, true);
  const sizes = [390, 768, 1366];
  const themes = ['light', 'dark'];
  for (const width of sizes) for (const theme of themes) {
    await p.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await p.evaluate((name) => document.documentElement.dataset.theme = name === 'light' ? 'light' : '', theme);
    const bad = await p.evaluate(() => {
      const root = document.getElementById('fvBox');
      const out = [];
      if (root.scrollWidth > document.documentElement.clientWidth + 1) out.push('overflow');
      for (const e of root.querySelectorAll('button,input,[role=button]')) {
        if (!e.getClientRects().length || e.closest('[hidden]')) continue;
        const r = e.getBoundingClientRect();
        if (r.width < 43.5 || r.height < 43.5) out.push('hit ' + (e.ariaLabel || e.className));
        const size = parseFloat(getComputedStyle(e).fontSize);
        if (size && size < 12) out.push('font ' + size);
      }
      if (/undefined|\bnull\b|NaN/.test(root.innerText)) out.push('text');
      return out;
    });
    assert.deepEqual(bad, [], width + ' ' + theme + ' ' + bad.join(','));
  }
  await p.locator('.fvX').first().click();
  await p.waitForFunction(() => !document.querySelector('.fvChan:not(.fvPlus)'), null, { timeout: 10000 });
  const other = await p.evaluate(async (id) => {
    const res = await fetch('/api/v5/channels', { credentials: 'same-origin', headers: { accept: 'application/json' } });
    return { status: res.status, mine: (await res.json()).chans.some((c) => c.id === id) };
  }, CID);
  assert.equal(other.mine, false);
  assert.deepEqual(errors, []);
});

// #3509 채널 안의 검색 주소: 세 곳에서 채널 전체를 묻지 않고, 누를 때만 따라간다.
const OPT37 = { skip: REQUIRE ? false : skip, timeout: 180000 };
const start37 = async (t) => { const server = await startV5Server({ root: SITE }), browser = await launchBrowser(); t.after(async () => { await browser.close(); await server.close(); }); return { server, browser }; };
const SEARCH37 = 'https://www.youtube.com/@sample/search?query=%ED%95%9C%EA%B8%80';
const LINE37 = "'한글'로 찾은 영상만 담으려면 유튜브 재생목록에 모은 뒤 가져와 주세요";
const watch37 = async (p) => {
  const calls = [];
  await p.route('**/api/v5/channels', async (route) => {
    if (route.request().method() === 'POST') { try { const b = route.request().postDataJSON(); if (b?.url) calls.push(b.url); } catch {} }
    await route.continue();
  });
  return calls;
};
const calls37 = async (p, calls) => { for (let i = 0; i < 80 && !calls.length; i += 1) await p.waitForTimeout(100); return calls.length; };
const up37 = async (dev) => { await dev.p.waitForFunction(() => document.documentElement.classList.contains('up')); };
const home37 = async (dev) => { await dev.go('/v51/'); await up37(dev); };
const openChan37 = async (p) => {
  await p.locator('#mmChips [data-k=channel]').waitFor({ timeout: 20000 }); await p.locator('#mmChips [data-k=channel]').click(); await p.locator('#fvBox').waitFor({ timeout: 20000 });
  await p.waitForTimeout(200);
  if (!(await p.locator('#fvBox input').isVisible())) await p.locator('#fvBox .fvPlus').click();
  await p.locator('#fvBox input').waitFor();
};

test('#3509 내 채널의 넣는 칸: 검색 주소는 묻고, [채널 통째로]를 누를 때만 따라가며, [재생목록 가져오기]가 열린다', OPT37, async (t) => {
  const { server, browser } = await start37(t);
  for (const width of [390, 1366]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev, calls = await watch37(p);
    await dev.go('/v51/moments'); await openChan37(p);
    await p.locator('#fvBox input').fill(SEARCH37); await p.locator('#fvBox button[type=submit]').click();
    await p.locator('#fvSearch .fvTip', { hasText: LINE37 }).waitFor(); assert.equal(await p.locator('#fvBox input').inputValue(), SEARCH37, width + ': 주소를 지우지 않는다');
    await p.waitForTimeout(300); assert.deepEqual(calls, [], width + ': 따르기를 부르지 않는다');
    const acts = p.locator('#fvSearch .fvMore button'); assert.deepEqual(await acts.allTextContents(), ['재생목록 가져오기', '채널 통째로 따라가기']);
    await acts.nth(1).click(); assert.equal(await calls37(p, calls), 1, width + ': 누를 때 한 번만 부른다'); assert.match(calls[0], /@sample\/search\?query=/);
    assert.deepEqual(dev.errors, []); await dev.ctx.close();

    const b = await device(browser, server.origin, { width, as: 'subject-b' }), q = b.p; await q.goto(server.origin + '/v51/moments'); await openChan37(q);
    await q.locator('#fvBox input').fill(SEARCH37); await q.locator('#fvBox button[type=submit]').click(); await q.locator('#fvSearch .fvMore button', { hasText: '재생목록 가져오기' }).click();
    await q.locator('#playlistImport[open]').waitFor({ timeout: 10000 }); assert.deepEqual(b.errors, []); await b.ctx.close();
  }
});

test('#3509 담기 창: 검색 주소는 알림과 두 단추를 보여 주고, [채널 통째로]를 누를 때만 따라가며, [재생목록 가져오기]가 열린다', OPT37, async (t) => {
  const { server, browser } = await start37(t);
  const openAdd37 = async (width) => {
    const dev = await device(browser, server.origin, { width }), { p } = dev; await home37(dev); await p.evaluate(() => Composer.open()); await p.locator('#composer:not([hidden]) #address').waitFor(); await p.locator('#chanGo').waitFor({ state: 'attached' }); return dev;
  };
  for (const width of [390, 1366]) {
    const dev = await openAdd37(width), { p } = dev, calls = await watch37(p);
    await p.locator('#address').fill(SEARCH37); await p.locator('#address').press('Enter');
    await p.locator('#videoError', { hasText: LINE37 }).waitFor(); assert.equal(await p.locator('#address').inputValue(), SEARCH37, width + ': 주소를 지우지 않는다');
    await p.waitForTimeout(300); assert.deepEqual(calls, [], width + ': 따르기를 부르지 않는다');
    const acts = p.locator('#videoError button'); assert.deepEqual(await acts.allTextContents(), ['재생목록 가져오기', '채널 통째로 따라가기']);
    await acts.nth(1).click(); await p.waitForFunction(() => !Composer.on); assert.equal(await calls37(p, calls), 1, width + ': 누를 때 한 번만 부른다'); assert.match(calls[0], /@sample\/search\?query=/);
    assert.deepEqual(dev.errors, []); await dev.ctx.close();

    const b = await openAdd37(width), q = b.p;
    await q.locator('#address').fill(SEARCH37); await q.locator('#address').press('Enter'); await q.locator('#videoError', { hasText: LINE37 }).waitFor();
    await q.locator('#videoError button', { hasText: '재생목록 가져오기' }).click(); await q.locator('#playlistImport[open]').waitFor({ timeout: 10000 });
    assert.equal(await q.locator('#address').inputValue(), SEARCH37, width + ': 고르기 전에는 주소가 남는다'); assert.deepEqual(b.errors, []); await b.ctx.close();
  }
});

test('#3509 AI 창: 검색 주소이면 두 답 단추를 보여 주고, [채널 통째로]를 누를 때만 따른다', OPT37, async (t) => {
  const { server, browser } = await start37(t);
  for (const width of [390, 1366]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev, calls = await watch37(p); await home37(dev);
    await p.evaluate(() => Ask51.open('small')); await p.locator('#askInput').waitFor(); await p.locator('#askInput').fill(SEARCH37); await p.locator('#askInput').press('Enter');
    const turn = p.locator('#askLog .akTurn.assistant').last(); await turn.waitFor({ timeout: 15000 }); assert.match(await turn.innerText(), /'한글'로 찾은 영상만 담으려면/);
    assert.deepEqual(await turn.locator('.akActs button').allTextContents(), ['재생목록 가져오기', '채널 통째로 따라가기']);
    await p.waitForTimeout(300); assert.deepEqual(calls, [], width + ': 따르기를 부르지 않는다');
    await turn.locator('.akActs button', { hasText: '채널 통째로 따라가기' }).click(); assert.equal(await calls37(p, calls), 1, width + ': 누를 때 한 번만 부른다'); assert.match(calls[0], /@sample\/search\?query=/);
    assert.deepEqual(dev.errors, []); await dev.ctx.close();

    const b = await device(browser, server.origin, { width, as: 'subject-b' }), q = b.p; await home37(b); await q.evaluate(() => Ask51.open('small')); await q.locator('#askInput').waitFor();
    await q.locator('#askInput').fill(SEARCH37); await q.locator('#askInput').press('Enter'); const t2 = q.locator('#askLog .akTurn.assistant').last(); await t2.waitFor({ timeout: 15000 });
    await t2.locator('.akActs button', { hasText: '재생목록 가져오기' }).click(); await q.locator('#playlistImport[open]').waitFor({ timeout: 10000 });
    assert.deepEqual(b.errors, []); await b.ctx.close();
  }
});

test('#3509 손님: 검색 주소를 붙이면 로그인을 먼저 묻고 채널을 따르지 않는다', OPT37, async (t) => {
  const { server, browser } = await start37(t);
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const p = await ctx.newPage(), errors = []; p.on('pageerror', (e) => errors.push(String(e))); const calls = await watch37(p);
  await p.goto(server.origin + '/v51/', { waitUntil: 'load' }); await p.waitForFunction(() => document.documentElement.classList.contains('up'));
  await p.evaluate(() => Composer.open()); await p.locator('#composer:not([hidden]) #address').waitFor(); await p.locator('#chanGo').waitFor({ state: 'attached' });
  await p.locator('#address').fill(SEARCH37); await p.locator('#address').press('Enter');
  await p.locator('#join[open]').waitFor({ timeout: 10000 }); assert.equal(await p.locator('#videoError', { hasText: LINE37 }).count(), 0, '손님에게는 검색 안내를 먼저 보여 주지 않는다'); assert.deepEqual(calls, []); assert.deepEqual(errors, []);
  await ctx.close();
});

test('#3509 그냥 채널 주소는 전처럼 따르고, 깨진 검색 주소도 멈추지 않는다', OPT37, async (t) => {
  const { server, browser } = await start37(t);
  for (const width of [390, 1366]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev, calls = await watch37(p);
    await dev.go('/v51/moments'); await openChan37(p);
    await p.locator('#fvBox input').fill('https://www.youtube.com/@samplechan'); await p.locator('#fvBox button[type=submit]').click();
    assert.equal(await calls37(p, calls), 1, width + ': 그냥 채널 주소는 전처럼 따른다'); assert.match(calls[0], /@samplechan$/);
    assert.deepEqual(dev.errors, []); await dev.ctx.close();

    const b = await device(browser, server.origin, { width, as: 'subject-b' }), q = b.p, bc = await watch37(q);
    await q.goto(server.origin + '/v51/moments'); await openChan37(q);
    const broken = 'https://www.youtube.com/@sample/search?query=%E0%A4%A';
    await q.locator('#fvBox input').fill(broken); await q.locator('#fvBox button[type=submit]').click();
    await q.locator('#fvSearch .fvTip').waitFor(); assert.match(await q.locator('#fvSearch .fvTip').innerText(), /%E0%A4%A/);
    await q.waitForTimeout(200); assert.deepEqual(bc, [], width + ': 깨진 검색어도 따르지 않는다'); assert.deepEqual(b.errors, []); await b.ctx.close();
  }
});
