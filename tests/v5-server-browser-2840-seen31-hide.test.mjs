// #3376 본 것 기록: 창을 가렸다 돌아오면 보고 있는 순간의 6초를 처음부터 다시 센다. 순간 화면과 트리 화면.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, device } from './helpers/v5-server-2840.mjs';
import { launchBrowser, skip } from './helpers/v5-server-2840-browser.mjs';
import { setAt, turnTo } from './helpers/v51-mine.mjs';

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

test('#3376(tag) 본 것: 창을 가렸다 돌아오면 보고 있는 순간의 6초를 처음부터 다시 세어 한 번만 적고, 가린 사이에 떠났으면 적지 않는다', opt(240000), async (t) => {
  const { server, browser } = await begin(t), boot = await fresh(browser, server.origin);
  const key = await boot.p.evaluate(async (ms) => (await account.save({ name: '가림 시험', skin: 'mind', moments: ms })).key, [1, 2].map((n) => ({ ...moment(n, 'guardhide0' + n, 1, '순간 ' + n), end: 300 })));
  await boot.ctx.close();
  const hide = (p, v) => p.evaluate((v) => { window.__guardHidden = v; Object.defineProperty(document, 'hidden', { configurable: true, get: () => !!window.__guardHidden }); document.dispatchEvent(new Event('visibilitychange', { bubbles: true })); }, v);
  const writes = (p) => p.evaluate(() => window.__wrote);
  const watch = async (width, where, act) => {
    const dev = await fresh(browser, server.origin, width), { p } = dev, name = width + ' ' + where;
    try {
      if (where === '트리') {
        await dev.go('/v51/tree?t=' + encodeURIComponent(key));
        await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && !!TreePage.now, null, { timeout: 20000 });
      } else await openReel(p, key);
      await p.evaluate(() => { window.__wrote = 0; const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (String(k).startsWith('lt72.seenTaste.')) window.__wrote++; return set.call(this, k, v); }; });
      await p.waitForTimeout(2000);
      await act(p, name, dev);
      assert.deepEqual(dev.errors, [], name);
    } finally { await dev.ctx.close(); }
  };
  const none = { has: false, raw: null, ids: [] };
  const back = async (p, name) => {      // 2초 보고, 1초 가리고, 돌아와 7초
    await hide(p, true); await p.waitForTimeout(1000); await hide(p, false);
    await p.waitForTimeout(4500); assert.deepEqual(await seen(p), none, name + ': 돌아온 뒤 6초가 되기 전에는 적지 않는다');
    await p.waitForTimeout(2500); assert.deepEqual([(await seen(p)).ids, await writes(p)], [['guardhide01'], 1], name + ': 돌아와 7초 보면 한 번 적힌다');
    await hide(p, true); await p.waitForTimeout(300); await hide(p, false);
    await p.waitForTimeout(6800); assert.equal(await writes(p), 1, name + ': 이미 적힌 순간은 다시 적지 않는다');
  };
  const many = async (p, name) => {      // 여러 번 오가도 기다림은 하나, 가린 동안은 세지 않는다
    for (let i = 0; i < 3; i++) { await hide(p, true); await p.waitForTimeout(i ? 300 : 6500); assert.deepEqual(await seen(p), none, name + ': 가린 동안은 적지 않는다'); await hide(p, false); await p.waitForTimeout(1500); }
    assert.deepEqual(await seen(p), none, name + ': 오갈 때마다 처음부터 센다');
    await p.waitForTimeout(8000); assert.deepEqual([(await seen(p)).ids, await writes(p)], [['guardhide01'], 1], name + ': 한 번만 적힌다');
  };
  const gone = (what, leave) => async (p, name, dev) => {
    await hide(p, true); await p.waitForTimeout(300); await leave(p, dev); await p.waitForTimeout(700); await hide(p, false);
    await p.waitForTimeout(7000); assert.deepEqual([await seen(p), await writes(p)], [none, 0], name + ': 가린 사이에 ' + what + ' 다시 세지 않는다');
  };
  const close = gone('닫았으면', async (p) => { await p.evaluate(() => { if (document.getElementById('reel').hidden) LT.go('/moments'); else document.getElementById('rlGrid').click(); }); await p.waitForFunction(() => location.pathname === '/v51/moments', null, { timeout: 10000 }); });
  const off = gone('스위치를 껐으면', async (p, dev) => { const q = await dev.ctx.newPage(); await q.goto(server.origin + '/v51/'); await up(q); await setAt(q, 'record'); const sw = await turnTo(q, '.mnSw'); await sw.click(); await q.waitForTimeout(200); await sw.click(); await q.close(); });
  const out = gone('로그아웃했으면', async (p, dev) => {
    await p.evaluate(() => Store.out()); await p.waitForFunction(() => !Store.nick, null, { timeout: 10000 });
    await dev.ctx.addCookies([{ name: 'lt5test', value: 'subject-a', url: server.origin }]);
    await p.evaluate(() => { ServerApi.resetSession(); ServerApi.setBlocked(false); return Store.load(); }); await up(p);
  });
  // 가린 사이에 다음 순간으로 넘어갔으면 돌아온 때부터 그 순간을 센다
  const next = async (p, name) => {
    await hide(p, true); await p.keyboard.press('ArrowDown'); await p.waitForFunction(() => Reel.now?.m?.id === 'guardhide02', null, { timeout: 10000 });
    await p.waitForTimeout(4000); await hide(p, false); await p.waitForTimeout(4500); assert.deepEqual(await seen(p), none, name + ': 가린 동안은 새 순간도 세지 않는다');
    await p.waitForTimeout(2500); assert.deepEqual([(await seen(p)).ids, await writes(p)], [['guardhide02'], 1], name + ': 돌아와서 본 순간만 적힌다');
  };
  for (const width of [1366, 390]) {
    await Promise.all([watch(width, '순간', back), watch(width, '트리', back)]);
    await Promise.all([watch(width, '순간', close), watch(width, '트리', close)]);
  }
  await Promise.all([watch(1366, '순간', many), watch(390, '트리', many)]);
  await Promise.all([watch(1366, '순간', off), watch(390, '트리', off)]);
  await Promise.all([watch(1366, '순간', out), watch(1366, '순간', next)]);
});
