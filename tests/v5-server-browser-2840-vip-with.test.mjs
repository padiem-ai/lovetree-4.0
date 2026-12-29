import test from 'node:test';
import assert from 'node:assert/strict';
import { opts, start, visitor, until, list } from './helpers/v51-vip.mjs';

const NOW = Date.UTC(2026, 11, 29, 12, 0);
const DAY = 86_400_000;
const DATA = { 무대: [
  { 누구: '시험 무대', 이름: '첫 노래', 곳: '시험 공연장', 날: '2026-12-01', 자리들: [{ id: 'testCam0001', 자리: '첫 카메라', 차이: 1, 길이초: 240 }] },
  { 누구: '시험 무대', 이름: '같이 볼 노래', 곳: '시험 공연장', 날: '2026-12-02', 자리들: [
    { id: 'testCam0001', 자리: '첫 카메라', 차이: 8, 길이초: 240 }, { id: 'testCam0002', 자리: '둘째 카메라', 차이: 21, 길이초: 240 },
  ] },
] };
const stage = '같이 볼 노래|시험 공연장|2026-12-02';
const urlOf = (origin, params) => origin + '/v51/vip/?' + new URLSearchParams({ v: 'testCam0001', stage, ...params });
const bar = (p) => p.locator('#with9');
const text = (p, needle) => until(p, (value) => document.querySelector('#with9:not([hidden]) > span').textContent.includes(value), needle);
const song = (p) => p.evaluate(() => vip.s.song);
const advance = (p, step) => p.evaluate((ms) => { window.__now += ms; dispatchEvent(new Event('focus')); }, step);

async function setup(browser, origin, width, height, mode = '', { offset = 0, serverDate = true, delay = 0, time = NOW, serverTime = NOW } = {}) {
  const dev = await visitor(browser, origin, { width, height, respectCue: true });
  const { ctx, p } = dev;
  await ctx.addInitScript(({ time, mode }) => {
    window.__now = time;
    Date.now = () => window.__now;
    window.__hidden = false;
    Object.defineProperty(document, 'hidden', { get: () => window.__hidden });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (url) => {
      if (mode.startsWith('copy')) throw new DOMException('blocked', 'NotAllowedError');
      window.__copied = url;
    } } });
    Object.defineProperty(navigator, 'share', { value: undefined });
    document.execCommand = (command) => {
      if (command !== 'copy' || mode === 'copy-no') return false;
      window.__copied = document.activeElement.value;
      return Boolean(window.__copied);
    };
  }, { time: time + offset, mode });
  await p.route('**/vip/data.json', (route) => route.fulfill({ json: DATA }));
  await p.route('**/v51/vip/index.html', async (route) => {
    if (route.request().method() !== 'HEAD') return route.continue();
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    await route.fulfill({ status: 200, headers: serverDate ? { Date: new Date(serverTime).toUTCString() } : {}, body: '' }).catch(() => {});
  });
  if (mode === 'autoplay' || mode === 'late' || mode === 'missing') {
    // 가짜 재생기의 재생 응답만 늦추거나 막는다.
    await ctx.addInitScript((mode) => document.addEventListener('DOMContentLoaded', () => {
      let gesture = false;
      document.addEventListener('click', (event) => { if (event.isTrusted) gesture = true; }, true);
      const load = YT.Player.prototype.loadVideoById;
      const seek = YT.Player.prototype.seekTo;
      YT.Player.prototype.seekTo = function(time) { this.calls.push(time); seek.call(this, time); };
      YT.Player.prototype.loadVideoById = function(o) {
        if (mode === 'missing') { this.opts.events.onError({target: this, data: 100}); return; }
        if (mode === 'autoplay' && !gesture) { this.opts.events.onAutoplayBlocked({target: this}); return; }
        if (mode === 'late' && !window.__played) { window.__played = true; window.__now += 4000; }
        load.call(this, o);
      };
    }, { once: true }), mode);
  }
  return dev;
}

async function enter(p, url) {
  await p.goto(url, { waitUntil: 'load' });
  await until(p, () => window.vip?.s.state === 'seat' && vip.s.ready && !vip.s.busy);
}

async function open(p) {
  const picker = p.locator('#pitP button[data-c]').first();
  if (await picker.isVisible()) await picker.click();
  await p.locator('#more').click();
  await p.locator('#invite9').click();
  const dialog = p.getByRole('dialog', { name: '친구와 같이 보기' });
  await dialog.waitFor();
  return dialog;
}

async function audit(p) {
  const result = await p.evaluate(() => {
    const bar = document.querySelector('#with9'), r = bar.getBoundingClientRect();
    const player = document.querySelector('#screen .slot:not(.wait) iframe'), f = player.getBoundingClientRect();
    const overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    return { shown: r.width > 0 && r.height > 0, viewport: r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight + 1,
      player: [f.width, f.height], overlap: overlap(r, f), liveCount: bar.querySelectorAll('[role=status]').length };
  });
  assert.equal(result.shown && result.viewport, true, JSON.stringify(result));
  assert.ok(result.player.every((n) => n >= 199.99), JSON.stringify(result));
  assert.equal(result.overlap, false, JSON.stringify(result));
  assert.equal(result.liveCount, 1);
}

test('#3376 옆자리 초대: 손님 두 명이 같은 노래 초, 다른 카메라, 앞뒤 맞추기, 종료', opts(65000), async (t) => {
  const { browser, origin } = await start(t);
  const a = await setup(browser, origin, 1366, 900);
  const b = await setup(browser, origin, 390, 844, 'late');
  await enter(a.p, urlOf(origin, { t: '68', at: '잘못된 시각' }));
  await a.p.evaluate(() => vip.p.seekTo(68));
  const dialog = await open(a.p);
  assert.equal(await a.p.locator('#screen iframe').first().evaluate((el) => getComputedStyle(el).visibility), 'hidden');
  await a.p.keyboard.press('Escape');
  await until(a.p, () => !document.querySelector('.wDlg9').open && vip.s.state === 'seat' && vip.s.ps === 1);
  await (await open(a.p)).getByRole('button', { name: '지금부터 같이 보기' }).click();
  await text(a.p, '친구와 같은 장면이에요');
  const link = new URL(await a.p.evaluate(() => window.__copied));
  assert.deepEqual([...link.searchParams.keys()].sort(), ['at', 'stage', 't', 'v', 'with']);
  assert.equal(link.searchParams.get('stage'), stage);
  assert.equal(link.searchParams.get('t'), '68');
  assert.match(link.searchParams.get('with'), /^(wave|heart|sleep|laugh|glasses|phones|rewind)$/);
  await enter(b.p, link.href + '&lang=en');
  await advance(a.p, 4000);
  await a.p.evaluate(() => vip.p.seekTo(72));
  await text(b.p, '친구와 같은 장면이에요');
  assert.ok(Math.abs(await song(a.p) - await song(b.p)) <= 1.5);
  assert.equal(await b.p.evaluate(() => vip.p.calls.length), 1, '들어올 때 한 번 자동으로 맞춘다');
  assert.equal(await b.p.evaluate(async () => (await VipMember.me()) == null), true);
  await audit(a.p); await audit(b.p);

  await b.p.locator('#seatRow button[data-id=f1]').click();
  await until(b.p, () => vip.p.getVideoData().video_id === 'testCam0002' && Math.abs(vip.s.song - 64) <= 1.5);
  await b.p.evaluate(() => vip.p.seekTo(72));
  await advance(b.p, 0);
  await text(b.p, '뒤예요');
  assert.equal(await song(b.p), 51, '나중에 생긴 차이는 저절로 옮기지 않는다');
  await bar(b.p).getByRole('button', { name: '지금 장면으로' }).click();
  assert.equal(await song(b.p), 64);
  await b.p.evaluate(() => vip.p.seekTo(91));
  await advance(b.p, 0);
  await text(b.p, '앞이에요');
  await bar(b.p).getByRole('button', { name: '지금 장면으로' }).click();
  assert.equal(await song(b.p), 64);
  await advance(b.p, 240_000);
  await text(b.p, '같이 보던 노래가 끝났어요');
  await bar(b.p).getByRole('button', { name: '처음부터 다시' }).click();
  assert.equal(await song(b.p), 0);
  assert.equal(await bar(b.p).isVisible(), false);

  await bar(a.p).getByRole('button', { name: '같이 보기 끝내기' }).click();
  await advance(a.p, 8000);
  assert.equal(await bar(a.p).isVisible(), false);
  await (await open(a.p)).getByRole('button', { name: '지금부터 같이 보기' }).click();
  await a.p.locator('#up').evaluate((button) => button.click());
  await until(a.p, () => vip.s.state === 'hall' && !vip.s.busy);
  await a.p.locator('#toTk').evaluate((button) => button.click());
  await until(a.p, () => vip.s.state === 'tickets' && !vip.s.busy);
  await list(a.p);
  await a.p.locator('#tkList .tk:visible', { hasText: '첫 노래' }).click();
  const tear = a.p.locator('.hFoot .btn.big');
  if (await tear.count()) await tear.click();
  await until(a.p, () => vip.s.state === 'hall' && vip.show.song === '첫 노래' && !vip.s.busy);
  assert.equal(await bar(a.p).isVisible(), false);
  assert.deepEqual([...a.errors, ...b.errors], []);
});

test('#3376 옆자리 초대: 예약, 잠든 탭에서 돌아오기, 지난 예약과 재생 차단', opts(65000), async (t) => {
  const { browser, origin } = await start(t);
  const a = await setup(browser, origin, 844, 390, 'copy-fallback');
  const b = await setup(browser, origin, 1366, 900, 'autoplay');
  await enter(a.p, urlOf(origin, { t: '8', at: '잘못된 시각' }));
  const dialog = await open(a.p);
  const confirm = dialog.locator('.two');
  assert.equal(await confirm.isDisabled(), true);
  for (const name of ['10분 뒤', '30분 뒤', '1시간 뒤']) {
    const choice = dialog.getByRole('button', { name, exact: true });
    await choice.click();
    assert.equal(await choice.getAttribute('aria-pressed'), 'true');
    assert.equal(await confirm.isEnabled(), true);
  }
  const local = await a.p.evaluate(() => { const d = new Date(Date.now() + 600_000); return [d.getHours(), d.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':'); });
  await dialog.getByLabel('시간 직접 고르기').fill(local);
  assert.equal(await dialog.locator('[aria-pressed=true]').count(), 0);
  await confirm.click();
  await text(a.p, '10분 0초 남았어요');
  const link = await a.p.evaluate(() => window.__copied);
  assert.equal(Number(new URL(link).searchParams.get('at')), NOW + 600_000);
  await enter(b.p, link);
  await text(b.p, '10분 0초 남았어요');
  assert.equal(await b.p.evaluate(() => vip.s.ps), 5, '시작 전에는 틀지 않는다');
  await audit(a.p); await audit(b.p);

  const announced = await bar(b.p).locator('[role=status]').textContent();
  await advance(b.p, 1000);
  await text(b.p, '9분 59초 남았어요');
  assert.equal(await bar(b.p).locator('[role=status]').textContent(), announced, '초마다 다시 읽지 않는다');
  await b.p.evaluate(() => { window.__hidden = true; document.dispatchEvent(new Event('visibilitychange')); });
  await advance(b.p, 604_000);
  assert.equal(await b.p.evaluate(() => vip.s.ps), 5);
  await b.p.evaluate(() => { window.__hidden = false; document.dispatchEvent(new Event('visibilitychange')); });
  await bar(b.p).getByRole('button', { name: '같이 보기', exact: true }).waitFor();
  await advance(b.p, 3000);
  await bar(b.p).getByRole('button', { name: '같이 보기', exact: true }).click();
  await text(b.p, '친구와 같은 장면이에요');
  assert.equal(await song(b.p), 8, '누른 때의 노래 초');

  await advance(a.p, 600_000);
  await text(a.p, '친구와 같은 장면이에요');
  assert.equal(await song(a.p), 0);
  await enter(a.p, urlOf(origin, { t: '8', at: NOW - 7000 }));
  await text(a.p, '친구와 같은 장면이에요');
  assert.equal(await song(a.p), 7);
  assert.deepEqual([...a.errors, ...b.errors], []);
});

test('#3376 옆자리 초대: 나쁜 주소와 복사를 허용하지 않는 브라우저', opts(65000), async (t) => {
  const { browser, origin } = await start(t);
  const { p, errors } = await setup(browser, origin, 1366, 900, 'copy-no');
  for (const [at, second] of [['문자', 18], ['-1', 18], [NOW - DAY - 1, 18], [NOW + DAY + 1, 18], [NOW, -3], [NOW, 'NaN'], [NOW, 400], ['9'.repeat(40), 18], [NOW, '8'.repeat(40)]]) {
    await enter(p, urlOf(origin, { at, t: second, with: 'constructor' }));
    assert.equal(await bar(p).isVisible(), false);
    assert.equal(await song(p), 0);
    await until(p, () => document.querySelector('#under .tipB')?.textContent.includes('초대 주소가 잘못돼'));
  }
  await enter(p, urlOf(origin, { at: NOW, t: 43, with: '<b>다른 이름</b>' }));
  await text(p, '친구와 같은 장면이에요');
  assert.equal(await p.locator('#pitP b').textContent(), '같이 볼 친구를 골라 줘');
  assert.equal(await p.evaluate(() => document.body.textContent.includes('<b>')), false, '주소에서 온 글은 글자로만 다룬다');
  for (const bad of ['없는 공연|어디|2026-01-01', 'x'.repeat(3000), '<img src=x onerror="window.__pwn=1">', '<b>공연</b>']) {
    await p.goto(urlOf(origin, { at: NOW, t: 8, stage: bad, v: bad.startsWith('<') ? 'testCam0001' : 'notfound000' }));
    await list(p);
    await until(p, () => document.querySelector('#upSay')?.textContent.includes('초대한 공연을 찾을 수 없어요'));
    assert.equal(await bar(p).isVisible(), false);
    assert.equal(await p.locator('#screen iframe').count(), 0);
    assert.equal(await p.evaluate(() => window.__pwn), undefined);
    assert.equal(await p.locator('img[src="x"]').count(), 0);
  }
  await p.goto(urlOf(origin, { at: NOW, t: 8, v: 'notfound000' }));
  await list(p);
  await until(p, () => document.querySelector('#upSay')?.textContent.includes('초대한 공연을 찾을 수 없어요'));
  assert.equal(await bar(p).isVisible(), false);
  assert.equal(await p.locator('#screen iframe').count(), 0);
  await p.goto(urlOf(origin, { at: NOW, t: 8, stage: 'x'.repeat(3000) }));
  await list(p);
  await until(p, () => document.querySelector('#upSay')?.textContent.includes('초대한 공연을 찾을 수 없어요'));

  await enter(p, urlOf(origin, { at: NOW, t: 8 }));
  await (await open(p)).getByRole('button', { name: '지금부터 같이 보기' }).click();
  await until(p, () => document.querySelector('#under .tipB')?.textContent.includes('주소를 복사하지 못했어'));
  assert.equal(await p.evaluate(() => window.__copied), undefined);

  const missing = await setup(browser, origin, 1366, 900, 'missing');
  await missing.p.goto(urlOf(origin, { at: NOW, t: 8 }));
  await list(missing.p);
  assert.equal(await missing.p.locator('#screen iframe').count(), 0, '공연 자료에 있지만 유튜브가 삭제된 영상');
  assert.deepEqual([...errors, ...missing.errors], []);
});

test('#3376 옆자리 초대: 기기 시계가 30초·5분 달라도 서버 Date로 맞춘다', opts(90000), async (t) => {
  const { browser, origin } = await start(t);
  const url = urlOf(origin, { at: String(NOW), t: '20' });
  for (const offset of [30_000, 300_000]) {
    const a = await setup(browser, origin, 1366, 900);
    const b = await setup(browser, origin, 390, 844, '', { offset });
    let heads = 0;
    b.p.on('request', (request) => { if (request.method() === 'HEAD' && request.url().endsWith('/v51/vip/index.html')) heads += 1; });
    await enter(a.p, url);
    await enter(b.p, url);
    await until(b.p, () => Math.abs(vip.s.song - 12) <= 1.5);
    await text(a.p, '친구와 같은 장면이에요');
    await text(b.p, '친구와 같은 장면이에요');
    const sa = await song(a.p), sb = await song(b.p);
    assert.ok(Math.abs(sa - sb) <= 1.5, offset + 'ms 차이 뒤 어긋남 ' + (sb - sa));
    assert.equal(heads, 1, '초대로 들어왔을 때 한 번만 잰다');
    await a.ctx.close(); await b.ctx.close();
  }
  const late = await setup(browser, origin, 1366, 900, '', { offset: 300_000 });
  await enter(late.p, urlOf(origin, { t: '20', at: '잘못된 시각' }));
  await late.p.evaluate(() => vip.p.seekTo(20));
  const headDone = new Promise((resolve) => late.p.once('response', (response) => {
    if (response.request().method() === 'HEAD' && response.url().endsWith('/v51/vip/index.html')) resolve();
  }));
  const dialog = await open(late.p);
  await headDone;
  await late.p.waitForTimeout(80);
  const expected = await late.p.evaluate((ms) => {
    const d = new Date(ms), h = d.getHours(), m = d.getMinutes();
    return { clock: (h < 12 ? '오전 ' : '오후 ') + (h % 12 || 12) + '시' + (m ? ' ' + m + '분' : '') };
  }, NOW + 600_000);
  await dialog.getByRole('button', { name: '10분 뒤', exact: true }).click();
  assert.equal(await dialog.locator('.two').textContent(), expected.clock + '에 부르기');
  await dialog.locator('.two').click();
  const link = new URL(await late.p.evaluate(() => window.__copied));
  assert.equal(Number(link.searchParams.get('at')), NOW + 600_000);
  await until(late.p, (clock) => document.querySelector('#with9:not([hidden]) [role=status]').textContent.startsWith(clock + '에 같이 시작해요 · 10분 0초 남았어요'), expected.clock);
  await late.ctx.close();
});

test('#3376 옆자리 초대: Date가 없거나 응답이 3초 늦으면 기기 시계를 쓴다', opts(90000), async (t) => {
  const { browser, origin } = await start(t);
  const url = urlOf(origin, { at: String(NOW), t: '20' });
  const a = await setup(browser, origin, 1366, 900);
  const b = await setup(browser, origin, 390, 844, '', { offset: 30_000, serverDate: false });
  await enter(a.p, url);
  await enter(b.p, url);
  await until(b.p, () => Math.abs(vip.s.song - 42) <= 1.5);
  assert.ok(Math.abs((await song(b.p)) - (await song(a.p))) > 25, 'Date가 없으면 기기 시계 그대로');
  await a.ctx.close(); await b.ctx.close();

  const slow = await setup(browser, origin, 390, 844, '', { offset: 30_000, delay: 3000 });
  const began = Date.now();
  await enter(slow.p, url);
  const took = Date.now() - began;
  await until(slow.p, () => Math.abs(vip.s.song - 42) <= 1.5);
  assert.ok(took < 2800, '응답 3초를 기다리지 않는다: ' + took + 'ms');
  await slow.p.waitForTimeout(3200);
  assert.ok(Math.abs((await song(slow.p)) - 42) <= 1.5, '늦게 온 Date는 쓰지 않는다');
  await slow.ctx.close();
});

test('#3376 옆자리 초대: 직접 고른 21:00은 그대로, [10분 뒤]만 지금에서 센다', opts(90000), async (t) => {
  const { browser, origin } = await start(t);
  const BASE = Date.UTC(2026, 11, 29, 10, 0);
  const direct = (p) => p.evaluate((base) => {
    const d = new Date(base);
    d.setHours(21, 0, 0, 0);
    if (+d <= base) d.setDate(d.getDate() + 1);
    return +d;
  }, BASE);
  for (const [offset, delay, kind] of [[300_000, 0, 'direct'], [300_000, 1000, 'rel'], [-300_000, 1000, 'direct'], [-300_000, 0, 'rel']]) {
    const b = await setup(browser, origin, 1366, 900, '', { offset, delay, time: BASE, serverTime: BASE });
    await enter(b.p, urlOf(origin, { t: '20', at: '잘못된 시각' }));
    await b.p.evaluate(() => vip.p.seekTo(20));
    const dialog = await open(b.p);
    if (kind === 'rel') await dialog.getByRole('button', { name: '10분 뒤', exact: true }).click();
    else await dialog.getByLabel('시간 직접 고르기').fill('21:00');
    const wanted = kind === 'rel' ? BASE + 600_000 : await direct(b.p);
    // 시계 응답을 기다리지 않고 바로 보낸다. 보내는 쪽이 결과를 기다렸다가 같은 기준으로 주소를 만든다.
    await dialog.locator('.two').click();
    await until(b.p, () => Boolean(window.__copied));
    const link = new URL(await b.p.evaluate(() => window.__copied));
    assert.equal(Number(link.searchParams.get('at')), wanted, offset + 'ms ' + kind + ' at');
    assert.equal(await b.p.evaluate(() => window.With9.at), wanted, offset + 'ms ' + kind + ' 내 화면 기준');
    await b.ctx.close();
  }
});

test('#3376 옆자리 초대: 시계가 늦게 정해져도 보낸 주소와 내 기준 시각이 어긋나지 않는다', opts(90000), async (t) => {
  const { browser, origin } = await start(t);
  const BASE = Date.UTC(2026, 11, 29, 10, 0);
  const b = await setup(browser, origin, 1366, 900, '', { offset: 300_000, delay: 3000, time: BASE, serverTime: BASE });
  await enter(b.p, urlOf(origin, { t: '20', at: '잘못된 시각' }));
  await b.p.evaluate(() => vip.p.seekTo(20));
  const dialog = await open(b.p);
  await dialog.getByRole('button', { name: '10분 뒤', exact: true }).click();
  await dialog.locator('.two').click();
  await until(b.p, () => Boolean(window.__copied));
  const link = new URL(await b.p.evaluate(() => window.__copied));
  const at = Number(link.searchParams.get('at'));
  await b.p.waitForTimeout(3200);
  assert.equal(await b.p.evaluate(() => window.With9.at), at, '늦게 온 Date가 보낸 기준을 바꾸지 않는다');
  await b.ctx.close();
});
