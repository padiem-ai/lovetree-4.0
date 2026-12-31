// #3376 본 것 기록의 대기 취소 · 설정 스위치 두 창 동기화 · 설정 줄 차례(창5).
//   6초 전에 닫기 · 넘기기 · 다른 화면 · 창 가리기 · 지우기 · 스위치 끄기 · 로그아웃 때 기다리던 기록을 없앤다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, VIDEO, device } from './helpers/v5-server-2840.mjs';
import { launchBrowser, skip } from './helpers/v5-server-2840-browser.mjs';
import { setAt, turnTo } from './helpers/v51-mine.mjs';
import { fakePlayer, sit } from './helpers/v51-vip.mjs';

const opt = (ms) => ({ skip: REQUIRE ? false : skip, timeout: ms });
const begin = async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
};
const up = (p, who = 'tester_a') => p.waitForFunction((who) => typeof Store === 'object' && Store.nick === who && document.documentElement.classList.contains('up'), who, { timeout: 20000 });
const fresh = async (browser, origin, width = 1366) => {
  const dev = await device(browser, origin, { width }), { p } = dev;
  await dev.go('/v51/'); await up(p);
  return dev;
};
const moment = (n, id, start, title) => ({ momentKey: 'guard-m-' + n, id, start, hit: start + 1, end: start + 3, whole: false, out: false, note: title, memo: '', shape: '하트', vertical: false, videoTitle: title });
const makeTree = (p) => p.evaluate(async ({ a, b }) => (await account.save({ name: '본 것 지킴 시험', skin: 'mind', moments: [a, b] })).key, {
  a: moment(1, VIDEO, 1, '첫 순간'), b: moment(2, 'aaaaaaaaaaa', 11, '둘째 순간')
});
const openReel = async (p, key) => {
  await p.waitForFunction((key) => typeof Store === 'object' && Store.trees.some((t) => t.key === key), key, { timeout: 20000 });
  await p.evaluate((key) => {
    const t = Store.trees.find((x) => x.key === key), rows = t.moments.filter((m) => !m.out).map((m) => ({ m, t })), keys = rows.map(({ t, m }) => t.key + ' ' + m.momentKey);
    Reel.take(rows);
    LT.go('/reel', { range: { kind: 'cat', label: '본 것 지킴', keys, first: keys[0] } });
  }, key);
  await p.waitForFunction(() => location.pathname === '/v51/reel' && !document.getElementById('reel').hidden && typeof Reel === 'object' && !!Reel.now, null, { timeout: 20000 });
  await p.waitForFunction((key) => Reel.now?.t?.key === key, key, { timeout: 20000 });
};
const seen = (p) => p.evaluate(() => {
  const key = 'lt72.seenTaste.' + (ServerApi.subject() || Store.nick), raw = localStorage.getItem(key);
  return { has: Seen.has(), raw, ids: raw ? (JSON.parse(raw).m || []).map((x) => x[0]) : [] };
});

test('#3376(tag) 본 것: 3초에 닫기 · 넘기기 · 다른 화면 · 창 가리기 · 트리 이탈이면 8초가 지나도 적지 않는다', opt(180000), async (t) => {
  const { server, browser } = await begin(t), boot = await fresh(browser, server.origin);
  const key = await makeTree(boot.p); await boot.ctx.close();
  const leaveAt3 = async (width, how) => {
    const dev = await fresh(browser, server.origin, width), { p } = dev;
    try {
      if (how === 'tree') {
        await dev.go('/v51/tree?t=' + encodeURIComponent(key));
        await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && !!TreePage.now, null, { timeout: 20000 });
        await p.waitForTimeout(3000);
        await p.evaluate(() => LT.go('/moments'));
        await p.waitForFunction(() => location.pathname === '/v51/moments' && !document.getElementById('moments').hidden, null, { timeout: 10000 });
        await p.waitForTimeout(5200);
        assert.deepEqual(await seen(p), { has: false, raw: null, ids: [] }, width + ': 트리를 3초에 떠나면 기록하지 않는다');
        return;
      }
      await openReel(p, key);
      if (how === 'next') await p.waitForFunction(() => Reel.list.length >= 2, null, { timeout: 20000 });
      await p.waitForTimeout(3000);
      if (how === 'close') {
        await p.locator('#rlGrid').click();
        await p.waitForFunction(() => location.pathname === '/v51/moments' && !document.getElementById('moments').hidden, null, { timeout: 10000 });
      } else if (how === 'next') {
        await p.locator('#rlDown').click();
        await p.waitForFunction(() => Reel.now?.m?.momentKey === 'guard-m-2', null, { timeout: 10000 });
      } else if (how === 'screen') {
        await p.evaluate(() => LT.go('/moments'));
        await p.waitForFunction(() => location.pathname === '/v51/moments' && !document.getElementById('moments').hidden, null, { timeout: 10000 });
      } else if (how === 'hidden') {
        await p.evaluate(() => { window.__guardHidden = true; Object.defineProperty(document, 'hidden', { configurable: true, get: () => !!window.__guardHidden }); document.dispatchEvent(new Event('visibilitychange')); });
        await p.waitForTimeout(1000);
        await p.evaluate(() => { window.__guardHidden = false; document.dispatchEvent(new Event('visibilitychange')); });
      }
      await p.waitForTimeout(5200);
      assert.deepEqual(await seen(p), { has: false, raw: null, ids: [] }, width + ': ' + how + ' — 3초에 떠나면 8초 뒤에도 적지 않는다');
    } finally { await dev.ctx.close(); }
  };
  for (const width of [1366, 390]) await leaveAt3(width, 'close');
  await leaveAt3(1366, 'next');
  await leaveAt3(1366, 'screen');
  await leaveAt3(1366, 'hidden');
  await leaveAt3(1366, 'tree');
});

test('#3376(tag) 본 것: 지우기 · 스위치 끄기 · 로그아웃이면 기다리던 기록을 없앤다', opt(150000), async (t) => {
  const { server, browser } = await begin(t), boot = await fresh(browser, server.origin);
  const key = await makeTree(boot.p); await boot.ctx.close();
  // 1) 취향 창 [본 기록 지우기]
  {
    const dev = await fresh(browser, server.origin, 390), { p } = dev;
    try {
      await p.evaluate(() => { const who = ServerApi.subject() || Store.nick; localStorage.setItem('lt72.seenTaste.' + who, JSON.stringify({ n: { 'p:karina': [3, Date.now()] }, m: [['seed-1', Date.now()]] })); });
      assert.equal((await seen(p)).has, true);
      await openReel(p, key);
      await p.evaluate(() => Taste.open());
      const box = p.locator('dialog.tasteBox'); await box.waitFor();
      await box.getByRole('button', { name: '본 기록 지우기' }).click();
      await box.waitFor({ state: 'detached' });
      await p.waitForTimeout(6500);
      assert.deepEqual(await seen(p), { has: false, raw: null, ids: [] }, '본 기록을 지운 뒤에도 기다리던 기록이 다시 생기지 않는다');
    } finally { await dev.ctx.close(); }
  }
  // 2) 설정 스위치 끄기
  {
    const dev = await fresh(browser, server.origin, 390), { p } = dev;
    try {
      await p.evaluate(() => Seen.look({ id: 'guard-switch-off', videoTitle: '카리나 직캠', note: '', people: ['karina'] }, { name: '시험 트리', subject: '' }));
      await p.waitForTimeout(2000);
      await setAt(p, 'record');
      const sw = await turnTo(p, '.mnSw');
      await sw.click();
      assert.equal(await sw.getAttribute('aria-pressed'), 'false');
      assert.equal(await p.evaluate(() => localStorage.getItem('lt72.seenOff')), '1');
      await p.waitForTimeout(1000);
      await sw.click();
      assert.equal(await sw.getAttribute('aria-pressed'), 'true');
      assert.equal(await p.evaluate(() => localStorage.getItem('lt72.seenOff')), '0');
      await p.waitForTimeout(5200);
      assert.deepEqual(await seen(p), { has: false, raw: null, ids: [] }, '스위치를 껐다 켜도 끄기 전에 기다리던 기록을 적지 않는다');
    } finally { await dev.ctx.close(); }
  }
  // 3) 로그아웃 뒤 같은 페이지에서 같은 회원으로 다시 들어와도
  {
    const dev = await fresh(browser, server.origin), { p } = dev;
    try {
      await p.evaluate(() => Seen.look({ id: 'guard-logout', videoTitle: '카리나 직캠', note: '', people: ['karina'] }, { name: '시험 트리', subject: '' }));
      await p.waitForTimeout(2500);
      await p.evaluate(async () => { await Store.out(); });
      await p.waitForFunction(() => !Store.nick, null, { timeout: 10000 });
      await dev.ctx.addCookies([{ name: 'lt5test', value: 'subject-a', url: server.origin }]);
      await p.evaluate(() => { ServerApi.resetSession(); ServerApi.setBlocked(false); return Store.load(); });
      await up(p);
      await p.waitForTimeout(4500);
      assert.deepEqual(await seen(p), { has: false, raw: null, ids: [] }, '로그아웃하면 기다리던 기록을 없앤다');
    } finally { await dev.ctx.close(); }
  }
});

test('#3376(tag) 공연장 [조용히]를 바꾸면 이미 열려 있는 설정의 말풍선 스위치도 바뀐다', opt(90000), async (t) => {
  const { server, browser } = await begin(t);
  for (const width of [1366, 390]) {
    const dev = await fresh(browser, server.origin, width), { p } = dev;
    try {
      await setAt(p, 'near');
      const sw = await turnTo(p, '.mnSw'); await sw.waitFor({ state: 'visible' });
      assert.equal(await sw.getAttribute('aria-pressed'), 'true');
      await dev.ctx.addInitScript(fakePlayer, { respectCue: false });
      const vip = await dev.ctx.newPage(), errs = []; vip.on('pageerror', (e) => errs.push(String(e)));
      await vip.goto(server.origin + '/v51/vip/?list=1', { waitUntil: 'load' });
      await vip.locator('#tkList .tk:visible').first().waitFor({ timeout: 20000 });
      await sit(vip);
      assert.equal(await vip.locator('#pitQ').getAttribute('aria-pressed'), 'false');
      await vip.locator('#pitQ').click();
      await vip.waitForFunction(() => localStorage.getItem('vip1633.pit.quiet') === 'true', null, { timeout: 5000 });
      await p.waitForFunction(() => document.querySelector('#mine .mnSw')?.getAttribute('aria-pressed') === 'false', null, { timeout: 5000, polling: 100 });
      await vip.locator('#pitQ').click();
      await vip.waitForFunction(() => localStorage.getItem('vip1633.pit.quiet') === 'false', null, { timeout: 5000 });
      await p.waitForFunction(() => document.querySelector('#mine .mnSw')?.getAttribute('aria-pressed') === 'true', null, { timeout: 5000, polling: 100 });
      assert.deepEqual([...errs, ...dev.errors], []);
      await vip.close();
    } finally { await dev.ctx.close(); }
  }
});

test('#3376(tag) 설정 [취향과 기록] 줄 차례는 11판처럼 내 취향 고르기 → 본 것에 맞춰 칩과 홈 바꾸기 → 최근 본 것과 찾은 말이다', opt(60000), async (t) => {
  const { server, browser } = await begin(t);
  for (const width of [1366, 390]) {
    const dev = await fresh(browser, server.origin, width), { p } = dev;
    try {
      await setAt(p, 'record');
      const labels = await p.evaluate(() => [...document.querySelectorAll('#mine .mnBody .mnCard > button.mnLi, #mine .mnBody .mnCard > .mnPick')].map((e) => (e.querySelector(':scope > span')?.textContent || '').trim()).filter(Boolean));
      assert.deepEqual(labels, ['내 취향 고르기', '본 것에 맞춰 칩과 홈 바꾸기', '최근 본 것과 찾은 말'], width + ': 11판 차례');
      assert.deepEqual(dev.errors, []);
    } finally { await dev.ctx.close(); }
  }
});
