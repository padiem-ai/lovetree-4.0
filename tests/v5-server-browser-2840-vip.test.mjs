// #3213 다가가기. 이름 있는 주소(localhost)에서 티켓, 같은 노래 초, 재생기 두 칸을 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REQUIRE, SITE, startV5Server } from './helpers/v5-server-2840.mjs';
import { launchBrowser, skip } from './helpers/v5-server-2840-browser.mjs';

const root = fileURLToPath(new URL('../public', import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png' };

function start() {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://localhost');
    let path = decodeURIComponent(url.pathname);
    if (path === '/v51/play' || path === '/v51/play/') path = '/v51/index.html';
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(root, path));
    if (!file.startsWith(normalize(root))) { res.writeHead(403); res.end(); return; }
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404); res.end();
    }
  });
  return new Promise((ok) => server.listen(0, 'localhost', () => ok({
    origin: 'http://localhost:' + server.address().port,
    close: () => new Promise((done) => server.close(() => done()))
  })));
}

test('#3213 다가가기: 이름 주소에서 티켓, 같은 노래 초, 보이는 재생기', { skip: REQUIRE ? false : (skip || '화면 시험은 이름 있는 주소 잡에서만'), timeout: 120000 }, async (t) => {
  const server = await start();
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', locale: 'ko-KR' });
  await ctx.addInitScript(() => {
    window.__yt = [];
    class Player {
      constructor(el, opts) {
        this.opts = opts;
        this.t = opts.playerVars?.start || 0;
        this.id = opts.videoId || '';
        this.state = -1;
        const frame = document.createElement('iframe');
        frame.title = 'player';
        frame.style.cssText = 'width:100%;height:100%;border:0;display:block';
        el.replaceWith(frame);
        this.frame = frame;
        window.__yt.push({ host: opts.host, videoId: this.id, start: this.t });
        queueMicrotask(() => {
          this.state = 1;
          opts.events?.onReady?.({ target: this });
          opts.events?.onStateChange?.({ target: this, data: 1 });
        });
      }
      getCurrentTime() { return this.t; }
      getPlayerState() { return this.state; }
      getVideoData() { return { video_id: this.id }; }
      getDuration() { return 240; }
      playVideo() { this.state = 1; }
      pauseVideo() { this.state = 2; }
      mute() {}
      unMute() {}
      setVolume() {}
      seekTo(t) { this.t = t; window.__yt.push({ seek: t, videoId: this.id }); }
      loadVideoById(o) { this.id = o.videoId; this.t = o.startSeconds || 0; this.state = 1; window.__yt.push({ load: this.id, start: this.t }); }
      cueVideoById(o) { this.loadVideoById(o); }
      destroy() { this.frame?.remove(); }
    }
    window.YT = { Player };
    try { localStorage.setItem('lt72.lang', 'ko'); } catch { /* 시험 */ }
  });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== 'localhost') return route.abort();
    if (url.pathname.endsWith('/keep11.js')) return route.fulfill({
      status: 200, contentType: 'text/javascript',
      body: 'export async function sync(fresh){ window.__sync = window.__sync || []; window.__sync.push(!!fresh); }'
    });
    return route.continue();
  });
  assert.match(server.origin, /^http:\/\/localhost:\d+$/);
  await p.goto(server.origin + '/v51/vip/?list=1', { waitUntil: 'load' });
  await p.locator('#tkList .tk:visible').first().waitFor({ timeout: 20000 });
  assert.equal(await p.locator('.blB').count(), 0);
  await p.locator('#tkList .tk:visible').first().click();
  await p.locator('.hFoot .btn.big').click();
  await p.waitForFunction(() => window.vip && vip.s.state === 'hall' && !vip.s.busy, null, { timeout: 20000 });
  await p.locator('#sbs .sb').first().click();
  await p.waitForFunction(() => window.vip && vip.s.state === 'seat' && vip.s.ready, null, { timeout: 20000 });
  await p.waitForFunction(() => document.querySelectorAll('#screen iframe').length >= 2, null, { timeout: 8000 });
  const player = await p.evaluate(() => {
    const slots = [...document.querySelectorAll('#screen .slot')];
    const vis = slots.find((s) => !s.classList.contains('wait') && getComputedStyle(s).opacity !== '0') || slots[0];
    const frame = vis.querySelector('iframe');
    const box = frame.getBoundingClientRect();
    const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return {
      w: box.width, h: box.height, n: document.querySelectorAll('#screen iframe').length,
      host: window.__yt[0] && window.__yt[0].host,
      clear: top === frame
    };
  });
  assert.ok(player.w >= 200 && player.h >= 200, '재생기 ' + player.w + 'x' + player.h);
  assert.equal(player.n >= 2, true);
  assert.equal(player.host, 'https://www.youtube-nocookie.com');
  assert.equal(player.clear, true);
  await p.evaluate(() => vip.p.seekTo(400));
  const before = await p.evaluate(() => vip.s.song);
  assert.ok(before > 5, '노래 초 ' + before);
  const next = await p.evaluate(() => vip.seats().find((s) => s.v && s.id !== vip.s.at).id);
  await p.evaluate((id) => vip.go(id, false), next);
  await p.waitForFunction(([id, song]) => {
    const seat = vip.seats().find((s) => s.id === id);
    return vip.s.at === id && vip.p && vip.p.getVideoData().video_id === seat.v && Math.abs(vip.s.song - song) < 1.2;
  }, [next, before], { timeout: 20000 });
  const after = await p.evaluate(() => vip.s.song);
  assert.ok(Math.abs(after - before) < 1.2, '노래 ' + before + ' → ' + after);
  const third = await p.evaluate(() => vip.seats().find((s) => s.v && s.id !== vip.s.at).id);
  // 앉아 있는 시간은 0.5초마다 더해진다. 카메라에게 맡기는 그 순간의 값을 같은 자리에서 읽어야 사이에 더해진 것이 섞이지 않는다
  const stays = await p.evaluate((id) => { void vip.go(id, true); return JSON.stringify(vip.stays()); }, third);
  await p.waitForFunction((id) => vip.s.at === id && !vip.s.busy, third, { timeout: 20000 });
  assert.equal(await p.evaluate(() => JSON.stringify(vip.stays())), stays);
  const kept = await p.evaluate(() => {
    const stub = JSON.parse(localStorage.getItem('vip1633.stubs') || '{}');
    const row = Object.values(stub)[0];
    return { n: row && row.n, at: typeof (row && row.at), last: typeof (row && row.last), sync: window.__sync || [] };
  });
  assert.ok(kept.n >= 1);
  assert.equal(kept.at, 'number');
  assert.equal(kept.last, 'number');
  assert.deepEqual(kept.sync, [], '손님은 계정에 맞추지 않는다(회원은 vip-keep 시험이 본다)');
  const ink = await p.evaluate(() => {
    const cv = document.getElementById('rec');
    const show = vip.show;
    window.VIPRecord.draw(cv, {
      who: show.who, song: show.song, where: show.where, day: show.day,
      col: show.look.col, col2: show.look.col2, shape: show.look.shape || '하트', name: '',
      seats: vip.seats().map((s) => ({ id: s.id, short: s.short, name: s.name, x: s.x || 0, y: s.y || 0 })),
      path: [vip.s.at], moments: []
    });
    return cv.getContext('2d').getImageData(140, 180, 1, 1).data[3];
  });
  assert.ok(ink > 0, '기록 그림');
  assert.deepEqual(errors, []);
});

test('#3213 다가가기: 메뉴의 [체험]에서 이름 주소로 들어간다', { skip: REQUIRE ? false : (skip || '화면 시험은 이름 있는 주소 잡에서만'), timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', locale: 'ko-KR' });
  const p = await ctx.newPage();
  const named = server.origin.replace('127.0.0.1', 'localhost');
  await p.goto(named + '/v51/play', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => document.documentElement.classList.contains('up'), null, { timeout: 30000 });
  await p.locator('#menu [data-do=near]').click();
  await p.locator('.nrTabs [aria-pressed=true]').waitFor({ timeout: 30000 });
  assert.equal(await p.locator('.nrTabs [aria-pressed=true]').innerText(), '다가가기');
  await p.locator('.nrMore', { hasText: '모든 공연' }).click();
  await p.waitForURL(/\/v51\/vip\/\?list=1/, { timeout: 15000 });
  assert.match(p.url(), /^http:\/\/localhost:\d+\/v51\/vip\/\?list=1$/);
});
