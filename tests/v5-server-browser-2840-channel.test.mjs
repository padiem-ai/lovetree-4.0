// #3213 내 채널 화면. 유튜브는 시험 서버의 가짜 목록만 쓴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE } from './helpers/v5-server-2840.mjs';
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
