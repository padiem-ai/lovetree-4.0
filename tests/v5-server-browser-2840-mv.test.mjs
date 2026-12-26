// #3213 러브트리 5.1 뮤비로 보기(74) · 자랑하기(75): 고르는 셈과 화면. 유튜브는 대역이고 AI 를 부르지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, VIDEO, device, auditHitOwners, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';
import { settleRects } from './helpers/v5-steady-2840.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #2840 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #2840 화면 시험을 건너뜀'; }
const opts = { skip: REQUIRE ? false : skip, timeout: 110000 };
// 대역의 그림은 한 칸짜리라 볼 수 없는 영상으로 친다. 여기서는 살아 있는 크기의 그림을 준다
const thumbs = (dev) => dev.ctx.route(/^https?:\/\/([a-z0-9-]+\.)*ytimg\.com\//i, (r) => (dev.gone?.test(r.request().url()) ? r.fulfill({ status: 404, body: '' }) : r.fulfill({ status: 200, contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' }, body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#845"/></svg>' })));
const start = async (t) => { const server = await startV5Server({ root: SITE }), browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true })); t.after(async () => { await browser.close(); await server.close(); }); return { server, browser }; };
const DAY = 864e5, D0 = Date.UTC(2026, 9, 2, 3), GAPS = [0, 1, 1, 3, 40, 95];
const plant = async (dev, more = () => ({})) => {
  await thumbs(dev);
  const key = await dev.p.evaluate(async (moments) => (await account.save({ name: '뷔 모음', skin: 'mind', moments })).key, GAPS.map((n, i) => ({ momentKey: 'mv-moment-000' + i, id: VIDEO.slice(0, 10) + i, start: 4 * i, hit: 4 * i + 2, end: 4 * i + 40, whole: false, out: false, note: '', memo: i % 2 ? '' : '비밀 메모 ' + i, shape: ['하트', '별'][i] || '', vertical: i === 2, videoTitle: '뷔 무대 비밀제목 ' + i, at: D0 + n * DAY, ...more(i) })));
  await dev.go('/v51/space'); await dev.p.waitForFunction(() => typeof Space51 === 'object' && typeof People === 'object' && Store.nick && Store.trees.length, null, { timeout: 20000 }); return key;
};
const who = (p) => p.evaluate(() => People.wide(Store.trees[0].moments[0], Store.trees[0])[0]), text = async (p, s) => (await p.locator(s).innerText()).trim();
const movie = (p, id) => p.evaluate((id) => import('/v51/movie.mjs').then((m) => { window.__mv = m; return m.open(id); }), id), jump = (p, i) => p.evaluate((i) => window.__mv.go(i), i);

test('#3213 74 뮤비: 내 순간에서 골라 날짜 차례로 잇고, 재생기는 하나이며 아무것도 덮지 않고, 볼 수 없으면 넘어가고, 닫으면 멈춘다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, sent = []; await p.emulateMedia({ reducedMotion: 'no-preference' });
  await plant(dev); p.on('request', (r) => { if (r.method() !== 'GET') sent.push(r.url()); }); const id = await who(p); assert.ok(id, '제목에서 사람을 안다');
  // 들어가는 자리: 한 사람의 통계
  await p.locator('#jnRow .jnFace').first().click(); await p.locator('#journey').getByRole('button', { name: '뮤비로 보기' }).click(); await p.locator('#movie .mvGo').waitFor({ timeout: 15000 });
  await p.evaluate(() => import('/v51/movie.mjs').then((m) => { window.__mv = m; }));
  assert.match(await text(p, '#movie h1'), /^뷔에게\s*빠진\s*96일$/); assert.match(await text(p, '.mvOpen>p'), /^순간 6개에서 고른 6장면 · (\d+분( \d+초)?|\d+초)쯤$/); assert.equal(await p.locator('.mvPick button').count(), 4);
  assert.equal(await p.evaluate(() => document.activeElement.textContent), '▶ 틀기'); assert.equal(await text(p, '#movie .mvBy'), '배경 AI 그림');
  await p.keyboard.press('Enter'); await p.locator('.mvBridge').waitFor(); assert.match(await text(p, '.mvBridge'), /10월 2일\s+처음\s*멈춘\s*날/);
  // 재생기: 하나 · 200 이상 · 다섯 자리 모두 재생기. 메모는 옆(아래)에만 있다
  await p.locator('.mvShot iframe').waitFor({ state: 'attached', timeout: 8000 }); assert.equal(await text(p, '.mvSay blockquote'), '비밀 메모 0');
  const film = () => p.evaluate(() => { const f = document.querySelector('.mvShot iframe').getBoundingClientRect(), bad = []; if (f.width < 200 || f.height < 200) bad.push(f.width + 'x' + f.height); for (const [x, y] of [[0.02, 0.02], [0.98, 0.02], [0.5, 0.5], [0.02, 0.98], [0.98, 0.98]]) if (document.elementFromPoint(f.left + f.width * x, f.top + f.height * y)?.tagName !== 'IFRAME') bad.push('덮임 ' + x + ',' + y); return bad; });
  assert.deepEqual(await film(), []); assert.equal(await p.evaluate(() => window.__yt.players.filter((x) => !x.destroyed).length), 1); assert.equal(await p.evaluate(() => window.__yt.players.at(-1).opts.host), 'https://www.youtube-nocookie.com');
  // 정한 만큼 돌면 다음 사이로
  await p.waitForFunction(() => makePlayer.last.playing() && makePlayer.last.time > window.__mv.now().clip.start + 0.2, null, { timeout: 6000 }); await p.evaluate(() => makePlayer.last.seek(window.__mv.now().clip.end - 0.2)); await p.waitForFunction(() => window.__mv.now().k === 'bridge' && window.__mv.now().i === 1, null, { timeout: 6000 }); assert.match(await text(p, '.mvBridge'), /10월 3일 · 2일째\s+다음\s*날/);
  assert.deepEqual(await p.evaluate(() => [3, 5, 7, 9, 11].map((i) => { window.__mv.go(i); return document.querySelector('.mvBridge h2').textContent.trim(); })), ['다음 날', '같은 날, 또', '이틀 뒤', '37일 뒤', '2달 뒤']);
  // 소리: 끄면 0
  await p.locator('.mvBtn').first().click(); assert.deepEqual([await text(p, '.mvBtn >> nth=0'), await p.evaluate(() => Volume.now)], ['소리 켜기', 0]); await p.locator('.mvBtn').first().click();
  // 볼 수 없는 영상은 다음으로
  await p.evaluate(() => { window.__yt.fail = true; window.__mv.go(4); }); await p.waitForFunction(() => window.__mv.now().i > 1, null, { timeout: 6000 }); await p.evaluate(() => { window.__yt.fail = null; });
  // 끝 → 자랑하기
  await jump(p, 13); assert.match(await text(p, '.mvEnd'), /96일\s*빠진 날\s*6번\s*멈춘 순간/); await p.locator('.mvEnd .mvGo').click(); await p.locator('#brag canvas').waitFor(); assert.equal(await p.evaluate(() => document.getElementById('movie').open), false); await p.keyboard.press('Escape');
  // 기록 창의 [자랑하기]도 열린다
  await p.locator('#jnRow .jnFace').first().click(); await p.locator('#journey').getByRole('button', { name: '자랑하기' }).click(); await p.locator('#brag canvas').waitFor(); await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.getElementById('brag').open); if (await p.evaluate(() => document.getElementById('journey').open)) await p.keyboard.press('Escape');
  await movie(p, id); await jump(p, 2); await p.locator('.mvShot iframe').waitFor({ state: 'attached' }); await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.getElementById('movie').open && !window.__yt.players.some((x) => !x.destroyed), null, { timeout: 5000 });
  assert.deepEqual(sent, [], '아무것도 보내지 않는다'); assert.deepEqual(dev.errors, []);
});

test('#3213 74 뮤비: 날짜를 모르면 지어내지 않고, 셋이 안 되면 엮지 않으며, 움직임을 줄이면 배경이 멈춘다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 390 }), { p } = dev; await p.emulateMedia({ reducedMotion: 'reduce' }); await plant(dev, () => ({ at: undefined, memo: '' })); const id = await who(p);
  const none = await p.evaluate(() => Store.trees[0].moments.every((m) => !m.at));
  // 지워진 영상은 뺀다(그림이 없다)
  dev.gone = new RegExp(VIDEO.slice(0, 10) + '3'); assert.equal(await movie(p, id), true); assert.match(await text(p, '.mvOpen>p'), /고른 5장면/); if (none) { assert.match(await text(p, '#movie h1'), /^뷔에게\s*빠진\s*순간$/); await jump(p, 3); assert.match(await text(p, '.mvBridge'), /^2번째\s*순간$/); await jump(p, 13); assert.doesNotMatch(await text(p, '.mvEnd'), /일\s*빠진 날/); }
  await jump(p, 0); await p.locator('.mvPick button[data-k=spring]').click(); assert.equal(await p.locator('.mvPetals i').count(), 0); assert.equal(await p.evaluate(() => document.getElementById('movie').getAnimations({ subtree: true }).filter((a) => a.playState === 'running' && a.constructor.name === 'CSSAnimation').length), 0);
  assert.equal(await p.evaluate(() => { window.__mv.close(); return import('/v51/movie.mjs').then((m) => m.open('nobody-here')); }), false); assert.equal(await p.evaluate(() => document.getElementById('movie').open), false); assert.deepEqual(dev.errors, []);
});

test('#3213 75 자랑하기: 그림은 이 기기에서 그리고, 메모와 영상 사진과 제목이 들어가지 않으며, 모양 셋 · 크기 둘 · 저장이 된다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await plant(dev); const id = await who(p);
  const seen = await p.evaluate(async (id) => {
    const P = CanvasRenderingContext2D.prototype, said = [], drawn = [], t = P.fillText, d = P.drawImage; P.fillText = function (s, ...a) { said.push(String(s)); return t.call(this, s, ...a); }; P.drawImage = function (i, ...a) { drawn.push(new URL(i.src || '', location.href).href); return d.call(this, i, ...a); };
    const m = await import('/v51/brag.mjs'), g = m.facts(id), size = []; for (const [look] of m.LOOKS) for (const [, W, H] of m.SIZES) { const c = await m.draw(g, look, W, H); size.push(c.width + 'x' + c.height); c.toDataURL(); } P.fillText = t; P.drawImage = d; return { said, drawn: [...new Set(drawn)], size, facts: JSON.stringify([...g.by.values(), g.dated]) };
  }, id);
  assert.deepEqual([...new Set(seen.size)], ['1080x1920', '1080x1350']); assert.doesNotMatch(seen.said.join('\n') + seen.facts, /비밀/, '메모와 제목이 없다'); assert.ok(seen.said.includes('뷔에게 빠진') && seen.said.includes('96일') && seen.said.includes('모두 6번 멈췄어') && seen.said.includes('배경은 AI 그림'));
  assert.ok(seen.drawn.length === 3 && seen.drawn.every((u) => u.startsWith(server.origin + '/v5')), '영상 사진이 없다: ' + seen.drawn);
  await p.evaluate(() => void Ask51.open('big')); await p.locator('#askLog [data-k=look]').click(); const go = p.locator('#askLog').getByRole('button', { name: '자랑하기' }).last(); await go.waitFor(); await p.waitForTimeout(600);
  const calls = []; p.on('request', (r) => { if (r.method() !== 'GET') calls.push(r.url()); }); await go.click(); await p.locator('#brag canvas').waitFor(); assert.match(await text(p, '#brag'), /메모와 영상 사진은 들어가지 않아요/);
  await p.locator('#brag button', { hasText: '봄꽃' }).click(); await p.locator('#brag button', { hasText: '게시물 크기' }).click(); await p.waitForFunction(() => document.querySelector('#brag canvas').height === 1350);
  const [file] = await Promise.all([p.waitForEvent('download'), p.locator('#brag button', { hasText: '그림 저장' }).click()]); assert.equal(file.suggestedFilename(), '뷔_96일_러브트리.png'); assert.deepEqual(calls, [], '서버에 아무것도 보내지 않는다');
  await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.getElementById('brag').open); assert.deepEqual(dev.errors, []);
});

test('#3213 뮤비 · 자랑하기 화면: 360·390·768·1366 에서 누름 칸 · 넘침 0 · 네 분위기의 재생기 200 이상에 덮인 것 없음', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await p.emulateMedia({ reducedMotion: 'reduce' }); await plant(dev, (i) => ({ memo: i === 2 ? '아주 길게 적은 메모 '.repeat(12) : i ? '' : '짧은 메모' })); const id = await who(p);
  for (const width of [360, 390, 768, 1366]) {
    await p.setViewportSize({ width, height: width < 768 ? 700 : 900 }); await p.evaluate(() => { window.__mv?.close(); document.querySelector('#brag')?.close(); }); await movie(p, id);
    for (const skin of ['night', 'tape', 'film', 'spring']) {
      const tag = width + ' ' + skin; await jump(p, 0); await p.locator('.mvPick button[data-k=' + skin + ']').click(); const over = await p.evaluate(() => { const o = document.querySelector('.mvOpen').getBoundingClientRect(); return [o.left < -1, o.right > innerWidth + 1, document.documentElement.scrollWidth > innerWidth]; }); assert.deepEqual(over, [false, false, false], tag);
      const hits = await p.evaluate(auditHitOwners, { within: '#movie' }); assert.deepEqual([hits.small, hits.misses], [[], []], tag + ' 처음');
      for (const at of [2, 6]) {
        await jump(p, at); await p.locator('.mvShot iframe').waitFor({ state: 'attached', timeout: 6000 });
        assert.deepEqual(await p.evaluate(() => { const f = document.querySelector('.mvShot iframe').getBoundingClientRect(), bad = []; if (f.width < 200 || f.height < 200) bad.push(f.width + 'x' + f.height); if (f.left < 0 || f.right > innerWidth) bad.push('넘침 ' + f.left); for (const [x, y] of [[0.02, 0.02], [0.98, 0.02], [0.5, 0.5], [0.02, 0.98], [0.98, 0.98]]) if (document.elementFromPoint(f.left + f.width * x, f.top + f.height * y)?.tagName !== 'IFRAME') { const o = document.elementFromPoint(f.left + f.width * x, f.top + f.height * y); bad.push('덮임 ' + x + ',' + y + ' ' + (o?.className || o?.tagName) + ' ' + [f.left, f.top, f.right, f.bottom].map(Math.round)); } return bad; }), [], tag + ' 장면 ' + at);
      }
    }
    await p.evaluate(() => window.__mv.close()); await p.evaluate((id) => import('/v51/brag.mjs').then((m) => m.open(id)), id); await p.locator('#brag canvas').waitFor();
    await settleRects(p, ['#brag', '#brag canvas', '#brag .bgActs'], { label: width + ' 자랑하기 자리' });
    const hits = await p.evaluate(auditHitOwners, { within: '#brag' }); assert.deepEqual([hits.small, hits.misses], [[], []], width + ' 자랑하기'); assert.equal(await p.evaluate(() => { const b = document.getElementById('brag'); return b.scrollWidth <= b.clientWidth; }), true);
  }
  assert.deepEqual(dev.errors, []);
});

test('#3297 뮤비: 그림이 한 장에 300ms 늦게 와도 다음 그림을 미리 받고 제시간에 움직이며 빈 배경이 없다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await plant(dev); const id = await who(p);
  const asked = []; let queue = Promise.resolve();
  await p.route(/\/v51\/mv\/bloom\d+\.webp$/, async (route) => {
    asked.push(route.request().url());
    const wait = new Promise((resolve) => setTimeout(resolve, 300));
    queue = queue.then(() => wait); await queue; await route.continue();
  });
  await p.evaluate(() => {
    window.__mvDraws = [];
    const orig = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (img, ...args) {
      if (this.canvas?.classList?.contains('mvFlower')) window.__mvDraws.push({ t: performance.now(), src: String(img.src || '') });
      return orig.call(this, img, ...args);
    };
  });
  await movie(p, id); await p.locator('#movie .mvGo').waitFor({ timeout: 15000 }); await p.waitForTimeout(500);
  assert.equal(asked.length, 1, '처음 열 때는 그림 한 장만 받는다');
  await p.evaluate(() => { window.__mvDraws = []; window.__t0 = performance.now(); });
  await p.keyboard.press('Enter'); await p.locator('.mvBridge').waitFor();
  await p.waitForTimeout(600);
  const early = await p.evaluate(() => {
    const c = document.querySelector('.mvFlower'), g = c.getContext('2d');
    return { first: window.__mvDraws[0] ? window.__mvDraws[0].t - window.__t0 : null, draws: window.__mvDraws.length,
      px: [...g.getImageData(Math.floor(c.width / 2), Math.floor(c.height / 2), 1, 1).data] };
  });
  assert.ok(early.first !== null && early.first < 250, '그림을 기다리지 않고 제시간에 움직임을 시작한다: ' + early.first);
  assert.ok(early.draws > 1, '움직이는 동안 그림을 계속 그린다: ' + early.draws);
  assert.notDeepEqual(early.px.slice(0, 3), [3, 2, 8], '빈 배경이 보이지 않는다');
  await p.waitForTimeout(2000);
  const target = await p.evaluate(() => { const hit = window.__mvDraws.find((row) => /bloom06\.webp$/.test(row.src)); return hit ? hit.t - window.__t0 : null; });
  assert.ok(target !== null && target < 2600, '목표 그림이 제때 그려진다: ' + target);
  const before = asked.length; await p.evaluate(() => window.__mv.close()); await p.waitForTimeout(500);
  assert.equal(asked.length, before, '닫은 뒤에는 그림을 더 받지 않는다');
  assert.deepEqual(dev.errors, []);
});

test('#3297 뮤비: 움직임이 끝난 뒤 목표 그림이 도착하면 같은 장면을 한 번 다시 그린다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await plant(dev); const id = await who(p);
  let release47; const gate47 = new Promise((resolve) => { release47 = resolve; });
  await p.route(/\/v51\/mv\/bloom47\.webp$/, async (route) => { await gate47; await route.continue(); });
  await p.evaluate(() => {
    window.__mvDraws = [];
    const orig = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (img, ...args) {
      if (this.canvas?.classList?.contains('mvFlower')) window.__mvDraws.push({ t: performance.now(), src: String(img.src || '') });
      return orig.call(this, img, ...args);
    };
  });
  await movie(p, id); await p.locator('#movie .mvGo').waitFor({ timeout: 15000 });
  await p.evaluate(() => window.__mv.go(13)); await p.locator('.mvEnd').waitFor();
  await p.waitForTimeout(3200);
  assert.equal(await p.evaluate(() => window.__mvDraws.some((row) => /bloom47\.webp$/.test(row.src))), false, '도착 전에는 목표 그림이 없다');
  release47(); await p.waitForTimeout(800);
  assert.equal(await p.evaluate(() => window.__mvDraws.some((row) => /bloom47\.webp$/.test(row.src))), true, '늦게 도착한 목표 그림으로 다시 그린다');
  assert.deepEqual(dev.errors, []);
});
