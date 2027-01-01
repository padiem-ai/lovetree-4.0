// 공유 저장과 다시 시도, 받은 주소의 상태를 확인한다.
import test from 'node:test';
import { SHARE_LIST_PAGE_SIZE } from '../server/share-list-pagination.js';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, page, device, saveTree, MOMENTS, auditHitOwners } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';

import { installStubs, serverState, waitState, cutShare, openShare } from './helpers/v5-server-2840-share.mjs';
import { tapOpen, tapTalk } from './helpers/v5-server-2840-tree.mjs';

const treeUp = (p) => p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
const isState = (url) => url.pathname === '/api/v5/share-state';
const isShares = (url) => url.pathname === '/api/shares';
const down503 = (route) => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'unavailable', message: '잠시 뒤 다시 시도해 주세요.' } }) });
const failWrite = (method) => (route) => route.request().method() === method ? down503(route) : route.fallback();

for (const app of ['v51', 'v5']) {
  test('#3135 ' + app + ' 링크는 생겼는데 보던 모양만 못 남기면 링크와 [공유 취소]를 지키고 저장만 다시 한다. 남은 링크를 못 읽으면 사실대로 묻는다(390·1366)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
    const server = await startV5Server({ root: SITE });
    const browser = await launchBrowser();
    t.after(async () => { await browser.close(); await server.close(); });
    for (const width of [390, 1366]) {
      const dev = await device(browser, server.origin, { width });
      const { p } = dev;
      const key = await saveTree(dev, { name: '모양 저장 실패' });
      await dev.go('/' + app + '/tree?t=' + encodeURIComponent(key));
      await treeUp(p);
      await installStubs(p);
      let made = 0;
      p.on('request', (r) => { if (r.method() === 'POST' && isShares(new URL(r.url()))) made += 1; });
      const stateDown = failWrite('PUT');
      await p.route(isState, stateDown);
      await openShare(p);
      await p.locator('#share [data-share=link]').click();
      await p.waitForFunction(() => !!document.querySelector('#shareFail button'), null, { timeout: 15000 });
      const half = await p.evaluate(() => {
        const b = document.querySelector('#shareFail button'), r = b.getBoundingClientRect();
        return {
          say: document.getElementById('shareFail').innerText, id: Share.shareId, url: Share.url, copy: window.__copy,
          link: document.getElementById('shareLinkUrl').value, linkShown: !document.getElementById('shareLinkBox').hidden,
          revoke: !document.querySelector('#share [data-share=revoke]').hidden, open: document.getElementById('treeOpen').textContent,
          again: b.textContent, w: r.width, h: r.height, wide: document.documentElement.scrollWidth - innerWidth
        };
      });
      assert.match(half.say, /트리는 공개됐고 링크도 생겼어요\. 보던 모양은 아직 저장하지 못했어요/, width + ': 사실대로 알린다');
      assert.ok(half.id && half.url.includes(half.id) && half.link === half.url && half.linkShown, width + ': 링크 번호와 주소를 지킨다');
      assert.deepEqual([half.revoke, half.open, half.copy, half.again], [true, app === 'v51' ? '링크로만 공유' : '모두에게 공개', '', '다시 시도'], width + ': 공유 취소·공개 표시');
      assert.ok(half.w >= 43.6 && half.h >= 43.6, width + ': 다시 시도 칸 44px ' + half.w + 'x' + half.h);
      assert.ok(half.wide <= 1, width + ': 넘침 0');
      assert.deepEqual(await serverState(p, key), { visibility: 'public', active: 1 });
      // 아직 막혀 있으면 다시 눌러도 그대로 남고, 풀리면 저장만 다시 한다. 링크는 하나다.
      await p.locator('#shareFail button').click();
      await p.waitForFunction(() => { const b = document.querySelector('#shareFail button'); return b && !b.disabled; }, null, { timeout: 10000 });
      assert.equal(await p.evaluate(() => Share.shareId), half.id);
      await p.unroute(isState, stateDown);
      const saved = p.waitForResponse((r) => isState(new URL(r.url())) && r.request().method() === 'PUT' && r.status() === 200, { timeout: 10000 });
      await p.locator('#shareFail button').click();
      await saved;
      await p.waitForFunction(() => document.getElementById('shareFail').hidden, null, { timeout: 10000 });
      assert.equal(await p.locator('#toast').textContent(), '보던 모양도 저장했어요');
      assert.equal(made, 1, width + ': 링크를 또 만들지 않는다');
      assert.deepEqual(await serverState(p, key), { visibility: 'public', active: 1 }, width + ': 링크는 하나');
      assert.equal(await p.evaluate(async (id) => (await fetch('/api/v5/share-state?shareId=' + id)).status, half.id), 200, width + ': 보던 모양이 남았다');

      // 남은 링크를 읽지 못하면 없다고 여기지 않는다.
      const listDown = failWrite('GET');
      const listRoute = app === 'v5' ? isShares : url => url.pathname === '/api/trees/' + key + '/visibility';
      await p.route(listRoute, listDown);
      if (app === 'v5') await p.locator('#share [data-share=more]').click();
      if (app === 'v5') await p.locator('#shareMore [data-share=revoke]').click(); else await cutShare(p);
      await p.waitForFunction(() => document.getElementById('ask').open && !/취소할까요/.test(document.getElementById('askText').textContent), null, { timeout: 10000 });
      const ask = await p.evaluate(() => ({ text: document.getElementById('askText').textContent, active: document.activeElement && document.activeElement.id }));
      assert.match(ask.text, /다른 링크가 있을 수 있어요/, width + ': 못 읽었다고 알린다');
      assert.notEqual(ask.active, 'askYes', width + ': 되돌리기를 권하지 않는다');
      // 남은 주소 조회만 실패시킨다. 선택 뒤 실제 상태를 읽는 요청은 서버에 보낸다.
      await p.unroute(listRoute, listDown);
      await p.locator('#askNo').click();
      await waitState(p, key, { visibility: 'public', active: 0 });
      assert.equal(await p.locator('#treeOpen').textContent(), app === 'v51' ? '링크로만 공유' : '모두에게 공개', width + ': 고른 대로 둔다');
      assert.deepEqual(dev.errors, [], width + ': 화면 오류 0');
      await dev.ctx.close();
    }
  });
}

test('#3135 만드는 사이 창을 닫거나 다른 트리의 공유를 열어도 공개 표시는 서버와 맞고, 공개로 못 바꾸면 링크도 남기지 않는다(390·1366)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [390, 1366]) {
    const dev = await device(browser, server.origin, { width });
    const { p } = dev;
    const first = await saveTree(dev, { name: '먼저 연 트리' });
    const other = await saveTree(dev, { name: '나중 트리' });
    await dev.go('/v51/tree?t=' + encodeURIComponent(first));
    await treeUp(p);
    await installStubs(p);
    // 1) 만드는 중에 다른 트리의 공유 창을 연다. 두 번 눌러도 링크는 하나다.
    let release; let gate = new Promise((r) => { release = r; });
    const slow = async (route) => { if (route.request().method() === 'POST') await gate; await route.fallback(); };
    await p.route(isShares, slow);
    await openShare(p);
    await p.locator('#share [data-share=link]').click();
    await p.locator('#share [data-share=link]').click();
    await p.evaluate((k) => { void Share.open(Store.trees.find((x) => x.key === k)); }, other);
    await p.waitForFunction(() => !document.getElementById('share').classList.contains('busy') && document.getElementById('shareName').textContent === '나중 트리', null, { timeout: 15000 });
    release();
    await waitState(p, first, { visibility: 'public', active: 1 });
    await p.waitForFunction(() => document.getElementById('treeOpen').textContent === '링크로만 공유', null, { timeout: 10000 });
    assert.deepEqual(await p.evaluate(() => [Share.shareId, Share.url, document.querySelector('#share [data-share=revoke]').hidden]), ['', '', true], width + ': 나중 트리의 창에 앞 트리의 링크가 섞이지 않는다');
    assert.deepEqual(await serverState(p, other), { visibility: 'private', active: 0 });
    // 2) 만드는 중에 창을 닫고 나의 공간으로 간다.
    gate = new Promise((r) => { release = r; });
    await p.locator('#share [data-share=link]').click();
    await p.locator('#share [data-shut]').click();
    await p.evaluate(() => LT.go('/space'));
    const badge = (k, text) => p.waitForFunction(([key, want]) => document.querySelector('#plots .plot[data-key="' + key + '"]')?.dataset.vis === want, [k, text], { timeout: 15000 });
    await badge(other, 'private');
    release();
    await waitState(p, other, { visibility: 'public', active: 1 });
    await badge(other, 'link');
    await badge(first, 'link');
    await p.unroute(isShares, slow);
    // 3) 링크는 만들었는데 공개로 바꾸지 못하면 링크도 거둔다.
    const third = await saveTree(dev, { name: '공개 못 한 트리' });
    await dev.go('/v51/tree?t=' + encodeURIComponent(third));
    await treeUp(p);
    await installStubs(p);
    const isVis = (url) => url.pathname === '/api/trees/' + encodeURIComponent(third) + '/visibility';
    const visDown = failWrite('PUT');
    await p.route(isVis, visDown);
    await openShare(p);
    await p.locator('#share [data-share=link]').click();
    await p.waitForFunction(() => !document.getElementById('shareFail').hidden, null, { timeout: 10000 });
    assert.deepEqual(await p.evaluate(() => [Share.shareId, Share.url, window.__copy, document.getElementById('treeOpen').textContent]), ['', '', '', '나만 보기']);
    await waitState(p, third, { visibility: 'private', active: 0 });
    await p.unroute(isVis, visDown);
    assert.deepEqual(dev.errors, [], width + ': 화면 오류 0');
    await dev.ctx.close();
  }
});

test('#3192 속마음은 담은 링크: 담지 못하면 주소를 보이지 않고 저장만 다시, 내가 보낸 링크에서 알아보고 거두면 받은 사람도 바로 못 본다(390·1366)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [390, 1366]) {
    const dev = await device(browser, server.origin, { width });
    const { p } = dev, secret = '링크에만 담는 비밀 ' + width;
    const key = await saveTree(dev, { name: '속마음 링크 ' + width, memo: secret });
    await dev.go('/v51/tree?t=' + encodeURIComponent(key));
    await treeUp(p);
    await installStubs(p);
    await openShare(p);
    await p.locator('#shareBare button[value=memo]').click();
    await p.waitForFunction(() => !document.getElementById('share').classList.contains('busy') && document.querySelector('#shareBare button[value=memo]').getAttribute('aria-pressed') === 'true', null, { timeout: 15000 });
    const look = await p.evaluate(() => {
      const say = document.getElementById('shareMemoSay'), s = getComputedStyle(say), r = say.getBoundingClientRect(), b = document.querySelector('#shareBare button[value=memo]').getBoundingClientRect();
      const rgb = (v) => (v.match(/[\d.]+/g) || []).slice(0, 3).map(Number), lum = (c) => { const [x, y, z] = c.map((n) => { n /= 255; return n <= 0.03928 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4; }); return 0.2126 * x + 0.7152 * y + 0.0722 * z; };
      let bg = document.getElementById('share'); while (bg && /rgba\(0, 0, 0, 0\)|transparent/.test(getComputedStyle(bg).backgroundColor)) bg = bg.parentElement;
      const a = lum(rgb(s.color)), z = lum(rgb(getComputedStyle(bg || document.body).backgroundColor));
      return { size: parseFloat(s.fontSize), shown: r.width > 0 && r.height > 0, ratio: (Math.max(a, z) + 0.05) / (Math.min(a, z) + 0.05), under: r.top >= b.bottom, over: document.documentElement.scrollWidth - innerWidth };
    });
    assert.ok(look.shown && look.size >= 12 && look.ratio >= 4.5 && look.under && look.over <= 1 && !(await p.evaluate(auditHitOwners, { within: '#share' })).small.length, width + ': 안내 글과 누름 칸 ' + JSON.stringify(look));
    // 링크는 생겼는데 속마음은 못 담았다: 속마음 없는 주소를 속마음 링크처럼 보이지 않는다.
    const stateDown = failWrite('PUT');
    await p.route(isState, stateDown);
    await p.locator('#share [data-share=link]').click();
    await p.waitForFunction(() => !!document.querySelector('#shareFail button'), null, { timeout: 15000 });
    assert.deepEqual(await p.evaluate(() => [/속마음은 아직 담지 못했어요/.test(document.getElementById('shareFail').innerText), !!Share.shareId, Share.url, window.__copy, document.getElementById('shareLinkBox').hidden, document.querySelector('#share [data-share=revoke]').hidden]), [true, true, '', '', true, false], width + ': 사실대로');
    await p.unroute(isState, stateDown);
    await p.locator('#shareFail button').click();
    await p.waitForFunction(() => /#m=[\w-]{43}$/.test(Share.url), null, { timeout: 10000 });
    await p.locator('#share [data-share=link]').click();
    await p.waitForFunction(() => window.__copy.includes(Share.url), null, { timeout: 10000 });
    const sent = await p.evaluate(() => ({ id: Share.shareId, key: Share.url.split('#m=')[1] }));
    assert.deepEqual(await serverState(p, key), { visibility: 'public', active: 1 }, width + ': 링크는 하나');
    // 창을 다시 열어 속마음도 함께를 고르면 같은 링크다.
    await p.keyboard.press('Escape');
    await openShare(p);
    await p.locator('#shareBare button[value=memo]').click();
    await p.waitForFunction((k) => Share.url.endsWith('#m=' + k), sent.key, { timeout: 15000 });
    await p.keyboard.press('Escape');

    const got = await device(browser, server.origin, { width, as: 'subject-b' });
    await got.go('/v51/tree?t=' + sent.id + '#m=' + sent.key);
    await treeUp(got.p);
    assert.equal(await got.p.evaluate((word) => TreePage.tree.moments.every((m) => m.memo === word), secret), true, width + ': 받은 사람은 속마음은 본다');
    await got.p.reload({ waitUntil: 'load' }); await treeUp(got.p);
    assert.equal(await got.p.evaluate((word) => TreePage.tree.moments[0].memo === word, secret), true, width + ': 새로 고쳐도 이 탭에서는 보인다');

    // 내 메뉴 → 내가 보낸 링크
    await p.evaluate(() => { Mine.open(); Mine.go('sent'); });
    const row = p.locator('#mnSent .mnSentLine[data-share="' + sent.id + '"]');
    await row.waitFor({ timeout: 10000 });
    assert.equal(await row.getAttribute('data-memo'), 'true'); assert.match(await row.innerText(), /속마음은 담은 링크/);
    const hit = await row.locator('button.line').evaluate((b) => { const a = getComputedStyle(b, '::after'); return [parseFloat(a.width), parseFloat(a.height)]; });
    assert.ok(hit[0] >= 43.6 && hit[1] >= 43.6, width + ': 링크 없애기 44px'); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1);
    await row.locator('button.line').click();
    await p.waitForFunction((id) => document.querySelector('.mnSentLine[data-share="' + id + '"] button.line').textContent === '없앴어요', sent.id, { timeout: 10000 });
    await got.p.reload({ waitUntil: 'load' });
    await got.p.waitForFunction(() => document.getElementById('shareDead').open, null, { timeout: 20000 });
    assert.equal(await got.p.evaluate((word) => document.body.innerText.includes(word), secret), false, width + ': 거두면 받은 사람도 못 본다');
    assert.deepEqual([dev.errors, got.errors], [[], []], width + ': 화면 오류 0');
    await got.ctx.close();

    // 전에 속마음 공개를 켜 둔 트리: 켜는 길은 없고 끄는 단추만 있다.
    await p.evaluate(async (k) => { Mine.shut(); await account.saveTreeExtras(k, { memoOpen: true }); }, key);
    await dev.go('/v51/tree?t=' + encodeURIComponent(key));
    await treeUp(p); await installStubs(p); await openShare(p);
    assert.deepEqual(await p.evaluate(() => [document.getElementById('shareBare').hidden, document.getElementById('shareMemoOff').hidden, document.getElementById('shareMemoSay').hidden]), [true, false, true]);
    await p.locator('#shareMemoOff').click();
    await p.waitForFunction(() => !document.getElementById('share').classList.contains('busy') && !document.getElementById('shareBare').hidden && document.getElementById('shareMemoOff').hidden, null, { timeout: 15000 });
    assert.equal((await server.extrasRepo.get({ productId: 'lovetree', subjectId: 'subject-a', treeId: key })).memoOpen, false, width + ': 끄면 꺼진다');
    await dev.ctx.close();
  }
});

test('#3135 바쁠 때의 공유 링크: 저절로 한 번 다시 묻고, 그래도 안 되면 볼 수 없는 트리라고 하지 않고 [다시 시도]를 보인다. 댓글을 못 받으면 없다고 하지 않는다(390·1366)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const owner = await device(browser, server.origin, { width: 1366 });
  const key = await saveTree(owner, { name: '바쁜 날의 트리' });
  await owner.ctx.close();
  const { shareId } = await server.publish({ subjectId: 'subject-a', treeId: key });
  const busy = (route) => route.fulfill({ status: 503, contentType: 'application/json', headers: { 'retry-after': '1' }, body: JSON.stringify({ error: { code: 'server_busy', message: '지금 찾는 사람이 많아요.' } }) });
  const dead = (p) => p.evaluate(() => ({ open: document.getElementById('shareDead').open, title: document.querySelector('#shareDead b').textContent, retry: !document.getElementById('shareDeadRetry').hidden, note: !document.querySelector('#shareDead p').hidden }));
  const NOW = { open: true, title: '트리를 열 수 없어요', retry: true, note: false };
  const opened = (p) => p.waitForFunction(() => !document.getElementById('shareDead').open && typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
  for (const width of [390, 1366]) {
    const guest = await page(browser, server.origin, { width }), { p } = guest;
    const target = '**/api/public/shares/' + shareId;
    let asked = 0, mode = 'once';
    await p.route(target, (route) => { asked += 1; return mode === 'once' && asked === 1 || mode === 'busy' ? busy(route) : mode === 'cut' ? route.abort() : mode === 'gone' ? route.fulfill({ status: 410, contentType: 'application/json', body: JSON.stringify({ error: { code: 'share_revoked' } }) }) : route.fallback(); });
    // 한 번 바빴다가 풀리면 아무 말 없이 열린다
    await guest.go('/v51/tree?t=' + shareId); await opened(p);
    assert.equal(asked, 2, width + ': 한 번 다시 묻는다');
    // 계속 바쁘거나 연결이 끊기면 [다시 시도], 풀린 뒤 누르면 열린다
    for (const [way, times] of [['busy', 2], ['cut', 1]]) {
      mode = way; asked = 0;
      await guest.go('/v51/tree?t=' + shareId);
      await p.waitForFunction(() => document.getElementById('shareDead').open, null, { timeout: 20000 });
      assert.deepEqual([await dead(p), asked], [NOW, times], width + ' ' + way);
      mode = ''; await p.locator('#shareDeadRetry').click(); await opened(p);
    }
    mode = 'gone'; await guest.go('/v51/tree?t=' + shareId);
    await p.waitForFunction(() => document.getElementById('shareDead').open, null, { timeout: 20000 });
    assert.deepEqual(await dead(p), { open: true, title: '이 공유는 취소됐어요', retry: false, note: true }, width + ': 취소한 공유의 글은 그대로다');

    // 댓글: 못 받으면 띠에도 판에도 '아직 댓글이 없어요'가 없다. 받으면 전과 같이 보인다.
    const band = () => p.evaluate(() => getComputedStyle(document.getElementById('band'), '::after').content);
    mode = ''; await p.route('**/moments/*/comments*', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{}' }));
    await guest.go('/v51/tree?t=' + shareId); await opened(p);
    await p.waitForTimeout(600);
    assert.equal(await p.locator('#band').getAttribute('class').then((c) => /none/.test(c)), true);
    assert.equal(/아직 댓글/.test(await band()), false, width + ': 못 받은 띠');
    if (width <= 760) await tapTalk(p); else await p.locator('#seeTalk').evaluate((b) => b.click());
    await p.locator('#sidePanel .nothing').first().waitFor();
    assert.match(await p.locator('#sidePanel').innerText(), /목록을 불러오지 못했어요/);
    assert.equal(/아직 댓글이 없어요/.test(await p.locator('#sidePanel').innerText()), false);
    await p.unroute('**/moments/*/comments*');
    await p.locator('#sidePanel .nothing button').click();
    await p.waitForFunction(() => /아직 댓글이 없어요/.test(document.getElementById('sidePanel').innerText), null, { timeout: 10000 });
    assert.match(await band(), /아직 댓글이 없어요/, width + ': 받고 보니 없으면 그렇게 말한다');
    await guest.ctx.close();
  }
});

// 다른 창의 한마디와 이미 잠근 트리는 늦게 끝난 공유가 바꾸지 않는다.
async function sharing(t, memo = '') {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 390 });
  const { p } = dev;
  const key = await saveTree(dev, { name: '먼저 연 트리', memo });
  const other = await saveTree(dev, { name: '나중에 연 트리' });
  const go = async () => {
    await dev.go('/v51/tree?t=' + encodeURIComponent(key));
    await treeUp(p);
    await installStubs(p);
  };
  await go();
  const copy = () => p.locator('#share [data-share=link]').click();
  const vis = '**/api/trees/' + key + '/visibility*';
  const rows = () => server.shareRepo.list({ productId: 'lovetree', subjectId: 'subject-a', activeOnly: true });
  return { server, p, key, other, copy, vis, go, rows };
}
const raceOptions = { skip: REQUIRE ? false : skip, timeout: 60000 };

test('#3213 공유 중에 다른 창으로 옮겨도 나중 창의 한마디는 앞 링크에 남지 않는다', raceOptions, async (t) => {
  const { p, other, copy, vis, rows } = await sharing(t);
  await openShare(p);
  await p.locator('#shareText').fill('먼저 보낼 글');
  const gate = Promise.withResolvers();
  const reached = Promise.withResolvers();
  let wrote = false;
  await p.route(vis, async (r) => {
    if (r.request().method() === 'PUT') wrote = true;
    else if (wrote) { reached.resolve(); await gate.promise; }
    return r.fallback();
  });
  const saved = p.waitForResponse((r) => isState(new URL(r.url())) && r.request().method() === 'PUT');
  await copy();
  try {
    await reached.promise;
    await p.locator('#share [data-shut]').click();
    await p.evaluate((k) => Share.open(Store.trees.find((x) => x.key === k)), other);
    await p.locator('#shareText').fill('나중에 적은 글');
  } finally { gate.resolve(); }
  assert.equal((await saved).ok(), true);
  const [{ shareId }] = await rows();
  assert.equal(await p.evaluate(async (id) => (await account.shareState(id)).playData.about, shareId), '먼저 보낼 글');
  assert.deepEqual(await p.evaluate(() => [Share.shareId, window.__copy]), ['', '']);
});

test('#3213 이미 공유한 트리에서 두 번째 주소를 만드는 동안 잠그면 예전 주소도 열리지 않는다', raceOptions, async (t) => {
  const { p, key, copy, rows, go, server } = await sharing(t, '내 속마음');
  const id = await p.evaluate((k) => account.shareTree(k), key);
  await go();
  await openShare(p);
  assert.equal(await p.evaluate(() => Share.shareId), '');
  const done = Promise.withResolvers();
  await p.route(isShares, async (r) => {
    if (r.request().method() !== 'POST') return r.fallback();
    const response = await r.fetch();
    assert.equal(response.ok(), true);
    const closed = await p.request.put(server.origin + '/api/trees/' + key + '/visibility', { data: { visibility: 'private', closeLinks: true } });
    assert.equal(closed.ok(), true);
    done.resolve();
    await r.fulfill({ response });
  });
  await copy();
  await done.promise;
  await p.waitForFunction(() => !!window.__copy || !document.getElementById('shareFail').hidden);
  assert.equal((await fetch(server.origin + '/api/public/shares/' + id)).status, 410);
  assert.equal(await p.evaluate(() => window.__copy), '');
  assert.deepEqual(await rows(), []);
});

test('#3213 잠긴 주소를 공유하다 공개 응답을 잃으면 앞 상태가 남고 확인 안 된 주소를 복사하지 않는다', raceOptions, async (t) => {
  const { p, key, vis, copy, go, server } = await sharing(t);
  const id = await p.evaluate((k) => account.shareTree(k), key);
  await p.evaluate((k) => account.open(k, false), key);
  await go();
  await openShare(p);
  await p.route(vis, async (r) => {
    if (r.request().method() !== 'PUT' || r.request().postDataJSON().visibility !== 'public') return r.fallback();
    assert.equal((await r.fetch()).ok(), true);
    await down503(r);
  });
  await copy();
  await p.locator('#shareFail').waitFor();
  assert.equal((await fetch(server.origin + '/api/public/shares/' + id)).status, 410);
  assert.equal(await p.evaluate(() => window.__copy), '');
  assert.deepEqual(await serverState(p, key), { visibility: 'private', active: 0 });
});

test('#3213 마지막 주소가 이미 취소된 경우 나만 보기 복구가 새 주소를 만들지 않는다', raceOptions, async (t) => {
  const { p, key, vis, go, server, rows } = await sharing(t);
  await p.evaluate((k) => account.open(k, true), key);
  await go();
  const [{ shareId }] = await rows();
  await p.route(vis, async (r) => {
    if (r.request().method() !== 'PUT') return r.fallback();
    assert.equal((await p.request.delete(server.origin + '/api/shares/' + shareId)).ok(), true);
    await down503(r);
  });
  await tapOpen(p);
  await p.locator('#treeRanges [data-range=private]').click();
  await p.locator('#askYes').click();
  await p.waitForFunction(() => document.getElementById('toast').textContent === '다시 시도해 주세요');
  assert.equal((await rows()).length, 0);
  assert.equal(await p.evaluate(async (k) => (await account.treeVisibility(k)).discover, key), false);
});

test('#3213 열람 범위를 확인하지 못한 주소는 복사하지 않는다', raceOptions, async (t) => {
  const { p, key, vis, copy, go } = await sharing(t);
  await p.evaluate((k) => account.shareTree(k), key);
  await go();
  await p.route(vis, (r) => r.request().method() === 'GET' ? down503(r) : r.fallback());
  await openShare(p);
  await p.waitForFunction(() => document.getElementById('shareRange').textContent === '공개 상태 모른다');
  await copy();
  await p.waitForFunction(() => !!window.__copy || !document.getElementById('shareFail').hidden);
  assert.equal(await p.evaluate(() => window.__copy), '');
  assert.equal(await p.locator('#shareFail').isVisible(), true);
});

test('#3213 기존 주소를 복사하는 동안 공유 취소가 끼어들지 않는다', raceOptions, async (t) => {
  const { p, key, vis, copy, go } = await sharing(t);
  await p.evaluate((k) => account.shareTree(k), key);
  await go();
  await openShare(p);
  await p.waitForFunction(() => document.getElementById('shareRange').textContent.includes('링크로만 공유'));
  const hold = Promise.withResolvers();
  const seen = Promise.withResolvers();
  await p.route(vis, async (r) => {
    if (r.request().method() === 'GET') { seen.resolve(); await hold.promise; }
    return r.fallback();
  }, { times: 1 });
  await copy();
  try {
    await seen.promise;
    const revoke = p.locator('#shareMore [data-share=revoke]');
    assert.equal(await revoke.isDisabled(), true);
    assert.equal(await p.locator('#ask').isVisible(), false);
  } finally { hold.resolve(); }
  await p.waitForFunction(() => !!window.__copy);
  await cutShare(p);
  await p.locator('#askYes').click();
  await waitState(p, key, { visibility: 'private', active: 0 });
});

const settledShare = (p) => p.waitForFunction(() => !!window.__copy || !document.getElementById('shareFail').hidden, null, { timeout: 6000 });
const lockTree = async (p, server, key) => {
  const res = await p.request.put(server.origin + '/api/trees/' + key + '/visibility', { data: { visibility: 'private', closeLinks: true } });
  assert.equal(res.ok(), true);
};

test('#3213 교차: 처음 상태를 읽기 전 누른 복사는 뒤늦게 확인된 나만 보기를 풀지 않는다', raceOptions, async (t) => {
  const { p, key, copy, vis, go, server } = await sharing(t);
  const id = await p.evaluate((k) => account.shareTree(k), key);
  await go();
  await p.waitForFunction(() => document.getElementById('treeOpen').textContent === '링크로만 공유');
  const hold = Promise.withResolvers();
  await p.route(vis, async (r) => { await hold.promise; return r.fallback(); }, { times: 1 });
  try {
    await openShare(p);
    assert.equal(await p.evaluate(() => Share.shareId), id);
    assert.equal(await p.locator('#shareOpenNote').isVisible(), false);
    await copy();
    await lockTree(p, server, key);
  } finally { hold.resolve(); }
  await settledShare(p);
  // 기대값: 비공개 안내를 보기도 전의 클릭으로 열람을 허용하지 않는다.
  assert.equal((await fetch(server.origin + '/api/public/shares/' + id)).status, 410);
  assert.equal(await p.evaluate(() => window.__copy), '');
  await p.locator('#shareOpenNote').waitFor();
  await copy();
  await p.waitForFunction(() => Share.shareId && window.__copy.includes(Share.shareId), null, { timeout: 5000 });
  assert.notEqual(await p.evaluate(() => Share.shareId), id);
  assert.equal((await fetch(server.origin + '/api/public/shares/' + id)).status, 410);
});

for (const phase of ['조회', '쓰기']) {
  test('#3213 교차: 나만 보기 ' + phase + ' 중 취소한 마지막 주소를 새로 만들지 않는다', raceOptions, async (t) => {
    const { p, key, vis, go, server, rows } = await sharing(t);
    await p.evaluate((k) => account.open(k, true), key);
    await go();
    const [{ shareId }] = await rows();
    const writes = [];
    let revoked = false;
    await p.route(vis, async (route) => {
      const req = route.request();
      if (req.method() === 'PUT') writes.push(req.postDataJSON());
      if (!revoked && (phase === '쓰기' ? req.method() === 'PUT' : writes.length && req.method() === 'GET')) {
        assert.equal((await p.request.delete(server.origin + '/api/shares/' + shareId)).status(), 200);
        revoked = true;
      }
      if (req.method() === 'PUT') return down503(route);
      return route.fallback();
    });
    await tapOpen(p);
    await p.locator('#treeRanges [data-range=private]').click();
    await p.locator('#askYes').click();
    await p.waitForFunction(() => document.getElementById('toast').textContent === '다시 시도해 주세요');
    assert.equal(revoked, true);
    assert.deepEqual(writes, [{ visibility: 'private', closeLinks: true }]);
    assert.deepEqual(await rows(), []);
    assert.equal(await p.evaluate(async (k) => (await account.treeVisibility(k)).discover, key), false);
    assert.equal((await fetch(server.origin + '/api/public/shares/' + shareId)).status, 410);
  });
}

test('#3213 교차: 새 주소를 확인한 뒤 범위만 못 읽어도 취소할 번호와 같은 주소로 재시도할 길이 남는다', raceOptions, async (t) => {
  const { p, copy, vis, rows } = await sharing(t, '따로 담을 속마음');
  await openShare(p);
  await p.locator('#shareBare button[value=memo]').click();
  await p.waitForFunction(() => !document.getElementById('share').classList.contains('busy') && !document.getElementById('shareOpenNote').hidden);
  let opened = false, reads = 0;
  await p.route(vis, (r) => {
    if (r.request().method() === 'PUT') opened = true;
    else if (opened && ++reads === 2) return down503(r);
    return r.fallback();
  });
  await copy();
  await settledShare(p);
  assert.ok(reads >= 2);
  const [{ shareId }] = await rows();
  assert.equal(await p.evaluate(() => Share.shareId), shareId);
  assert.equal(await p.locator('[data-share=revoke]').isEnabled(), true);
  assert.equal(await p.evaluate(() => window.__copy), '');
  await copy();
  await p.waitForFunction((id) => window.__copy.includes(id) && window.__copy.includes('#m='), shareId, { timeout: 6000 });
  assert.deepEqual((await rows()).map((r) => r.shareId), [shareId]);
});

for (const old of [false, true]) {
  test('#3213 교차: ' + (old ? '기존' : '새') + ' 주소의 모양을 저장하는 동안 다시 잠그면 복사하지 않는다', raceOptions, async (t) => {
    const { p, key, copy, server, go, rows } = await sharing(t);
    if (old) {
      await p.evaluate(k => account.shareTree(k), key);
      await go();
    }
    await openShare(p);
    if (old) assert.ok(await p.evaluate(() => Share.shareId));
    else await p.locator('#shareOpenNote').waitFor();
    let locked = false, shareId;
    await p.route(isState, async (r) => {
      if (r.request().method() !== 'PUT') return r.fallback();
      const response = await r.fetch();
      assert.equal(response.ok(), true);
      shareId = r.request().postDataJSON().shareId;
      await lockTree(p, server, key);
      locked = true;
      return r.fulfill({ response });
    });
    await copy();
    await settledShare(p);
    assert.equal(locked, true);
    assert.ok(shareId);
    assert.deepEqual(await rows(), []);
    assert.equal((await fetch(server.origin + '/api/public/shares/' + shareId)).status, 410);
    assert.deepEqual(await p.evaluate(() => [window.__copy, Share.url, Share.shareId]), ['', '', '']);
    assert.equal(await p.locator('#treeOpen').textContent(), '나만 보기');
  });
}

test('#3213 교차: 다른 창이 먼저 만든 영상 주소는 재사용한 창의 조회가 실패해도 남는다', raceOptions, async (t) => {
  const { p, key, server, go, rows, vis, copy } = await sharing(t, '속마음');
  await p.evaluate((k) => account.shareTree(k), key);
  await go();
  await openShare(p);
  let first = '', replay = '';
  await p.route(isShares, async (r) => {
    if (r.request().method() !== 'POST') return r.fallback();
    const data = { treeId: key, view: 'book', mode: 'video' };
    const preview = await p.request.post(server.origin + '/api/shares/preview', { data });
    const earlier = await p.request.post(server.origin + '/api/shares', { data: { ...data, previewToken: (await preview.json()).preview.previewToken } });
    first = (await earlier.json()).share.id;
    const response = await r.fetch();
    replay = (await response.json()).share.id;
    await r.fulfill({ response });
  });
  let failed = false;
  await p.route(vis, (r) => {
    if (replay && !failed && r.request().method() === 'GET') { failed = true; return down503(r); }
    return r.fallback();
  });
  await copy();
  await settledShare(p);
  assert.ok(failed && first && first === replay);
  assert.equal((await rows()).some((r) => r.shareId === first), true);
  assert.equal((await fetch(server.origin + '/api/public/shares/' + first)).status, 200);
  assert.equal(await p.evaluate(() => window.__copy), '');
});

test('#3213 교차: 목록 끝을 못 읽어도 첫 쪽에서 확인한 활성 주소는 복사하고 다시 연다', raceOptions, async (t) => {
  const { p, key, copy, go, rows } = await sharing(t);
  const id = await p.evaluate((k) => account.shareTree(k), key);
  await go();
  // 실제 첫 쪽 뒤에도 취소 이력이 계속되는 경우. 한도를 늘리거나 누락을 빈 목록으로 보지 않는다.
  await p.route(isShares, async (r) => {
    if (r.request().method() !== 'GET') return r.fallback();
    const n = Number(new URL(r.request().url()).searchParams.get('cursor'));
    const data = n ? { shares: [] } : await (await r.fetch()).json();
    return r.fulfill({ json: { ...data, nextCursor: String(n + 1) } });
  });
  for (const locked of [false, true]) {
    if (locked) {
      await p.locator('#share [data-shut]').click();
      await p.evaluate((k) => account.setTreeVisibility(k, 'private'), key);
      await p.evaluate(() => { window.__copy = ''; });
    }
    await openShare(p);
      assert.equal(await p.locator('#shareOpenNote').isVisible(), false);
    assert.equal(await p.evaluate(() => Share.shareId), id);
    await copy();
    await settledShare(p);
    assert.equal(await p.evaluate((id) => window.__copy.includes(id), id), true);
    assert.deepEqual((await rows()).map((r) => r.shareId), [id]);
  }
});

async function playForShare(t) {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 });
  const { p } = dev;
  const key = await p.evaluate(async (moments) => {
    const play = { id: 'laugh', name: '웃음 참기', pack: 'laugh-bts', version: 1, mode: 'solo', turns: [], score: 0, made: true, result: '웃었다', big: 2 };
    const tree = await account.save({ name: play.name, kind: 'play', skin: 'love', moments, play });
    await account.savePlayFull({ clientKey: 'dare-scope', game: play.pack, version: 1, mode: 'solo', visibility: 'private', made: true, turns: [], score: 0, result: play.result, big: 2, treeId: tree.key });
    return tree.key;
  }, MOMENTS);
  await dev.go('/v51/tree?t=' + key);
  await treeUp(p);
  await installStubs(p);
  await p.locator('#treeDare').click({ timeout: 5000 });
  await p.locator('#askYes').waitFor({ timeout: 5000 });
  assert.match(await p.locator('#askText').innerText(), /놀이 결과도/);
  return { p, key, server, vis: '**/api/trees/' + key + '/visibility*' };
}

test('#3213 교차: 도전 보내기의 공개 요청이 끝나기 전에는 범위 변경을 받지 않는다', raceOptions, async (t) => {
  const { p, vis } = await playForShare(t);
  const hold = Promise.withResolvers();
  await p.route(vis, async (r) => {
    if (r.request().method() === 'PUT') await hold.promise;
    return r.fallback();
  });
  const pending = p.waitForRequest((r) => r.method() === 'PUT' && r.url().endsWith('/visibility'), { timeout: 6000 });
  try {
    await p.locator('#askYes').click();
    await pending;
    const b = p.locator('#treeOpen');
    const box = await b.boundingBox();
    await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    assert.equal(await p.locator('#treeRanges').isVisible(), false);
    assert.equal(await b.getAttribute('aria-busy'), 'true');
  } finally { hold.resolve(); }
  await p.waitForFunction(() => window.__copy.includes('play=1'), null, { timeout: 6000 });
  await tapOpen(p);
  await p.locator('#treeRanges [data-range=private]').click();
  await p.locator('#askYes').click();
  await p.waitForFunction(() => document.getElementById('treeOpen').textContent === '나만 보기');
});

test('#3213 교차: 도전 주소가 생겨도 놀이를 저장한 뒤 다시 잠기면 전달하지 않는다', raceOptions, async (t) => {
  const { p, key, server } = await playForShare(t);
  let locked = false;
  await p.route('**/api/v5/plays', async (r) => {
    if (r.request().method() !== 'PATCH') return r.fallback();
    const response = await r.fetch();
    assert.equal(response.ok(), true);
    await lockTree(p, server, key);
    locked = true;
    return r.fulfill({ response });
  });
  await p.locator('#askYes').click();
  await p.waitForFunction(() => !!window.__copy || document.getElementById('toast').textContent === '다시 시도해 주세요', null, { timeout: 6000 });
  assert.equal(locked, true);
  assert.equal(await p.evaluate(() => window.__copy), '');
  assert.equal(await p.locator('#treeOpen').textContent(), '나만 보기');
});

test('#3213 소개 복구는 같은 트리의 살아 있는 주소를 읽을 수 있을 때만 허용한다', raceOptions, async (t) => {
  const { p, key, server, other, rows } = await sharing(t);
  const [id, different] = await p.evaluate(async ([k, x]) => [await account.shareTree(k), await account.shareTree(x)], [key, other]);
  const restore = (shareId) => p.request.put(server.origin + '/api/trees/' + key + '/discover', { data: { discover: true, shareId } });
  const before = (await rows()).map((r) => r.shareId).sort();
  const state = () => p.evaluate(async (k) => {
    const v = await account.treeVisibility(k);
    return [v.visibility, v.discover];
  }, key);
  assert.deepEqual(await state(), ['public', false]);
  assert.equal((await restore(different)).ok(), false, '다른 트리 주소를 근거로 소개하지 않는다');
  assert.deepEqual(await state(), ['public', false]);
  assert.equal((await restore(id)).ok(), true);
  assert.deepEqual(await state(), ['public', true]);
  await p.evaluate((k) => account.open(k, false), key);
  assert.equal((await restore(id)).ok(), false, '잠근 트리를 다시 소개하지 않는다');
  assert.deepEqual(await state(), ['private', false]);
  assert.deepEqual((await rows()).map((r) => r.shareId).sort(), before.filter(value => value !== id));
});

test('#3213 소개 복구가 문서 잠금을 기다리는 사이 나만 보기로 바뀌면 소개도 꺼져 있어야 한다', raceOptions, async (t) => {
  const { p, key, server, rows } = await sharing(t);
  const id = await p.evaluate((k) => account.shareTree(k), key);
  const { shareRepo, visibilityRepo, discoverRepo } = server;
  const target = { productId: 'lovetree', subjectId: 'subject-a', treeId: key };
  const restore = () => p.request.put(server.origin + '/api/trees/' + key + '/discover', { data: { discover: true, shareId: id } });
  // 속마음리 저장소에서 문서 잠금을 얻기 직전에 다른 창의 비공개 전환을 끝낸다.
  let acquired = false;
  const change = shareRepo.changeTreeAccess;
  shareRepo.changeTreeAccess = async (input, deps) => {
    await visibilityRepo.set({ ...target, visibility: 'private' });
    acquired = true;
    return change(input, deps);
  };
  const result = await restore();
  assert.equal(acquired, true);
  assert.equal((await visibilityRepo.get(target)).visibility, 'private');
  assert.equal((await discoverRepo.get(target)).discover, false, '잠금 앞에서 읽은 공개 상태로 소개하지 않는다');
  assert.equal(result.status(), 409);
  assert.deepEqual((await rows()).map((r) => r.shareId), [id]);
});

test('#3213 두 창: 저장 뒤 다른 창에서 나만 보기를 선택하면 보내기 직전의 확인에서 멈춘다', raceOptions, async t => {
  const { p, key, copy, server, rows, vis } = await sharing(t);
  const other = await p.context().newPage();
  await other.route('**/*', r => new URL(r.request().url()).origin === server.origin ? r.continue() : r.abort());
  await other.goto(p.url());
  await treeUp(other);
  await openShare(p);
  await p.locator('#shareOpenNote').waitFor();
  let saved = '', closed = false;
  await p.route(isState, async r => {
    if (r.request().method() !== 'PUT') return r.fallback();
    const response = await r.fetch();
    assert.equal(response.status(), 200);
    saved = r.request().postDataJSON().shareId;
    return r.fulfill({ response });
  });
  await p.route(vis, async r => {
    if (!saved || closed || r.request().method() !== 'GET') return r.fallback();
    assert.equal((await fetch(server.origin + '/api/public/shares/' + saved)).status, 200);
    await tapOpen(other);
    await other.locator('#treeRanges [data-range=private]').click();
    const reply = other.waitForResponse(res => res.request().method() === 'PUT' && res.url().endsWith('/visibility'));
    await other.locator('#askYes').click();
    assert.equal((await (await reply).json()).closedLinks, 1);
    closed = true;
    return r.fallback();
  });
  await copy();
  await settledShare(p);
  assert.ok(saved && closed);
  assert.deepEqual(await rows(), []);
  assert.equal((await fetch(server.origin + '/api/public/shares/' + saved)).status, 410);
  assert.deepEqual(await p.evaluate(() => [window.__copy, Share.url, Share.shareId]), ['', '', '']);
  await other.close();
});

test('#3213 두 창: 뒤늦은 조회 실패가 다른 창에서 이미 받은 영상 주소를 지우지 않는다', raceOptions, async t => {
  const { p, key, vis, go, server, rows } = await sharing(t, '속마음');
  await p.evaluate(k => account.shareTree(k), key);
  await go();
  const tab = await p.context().newPage();
  await tab.route('**/*', r => new URL(r.request().url()).origin === server.origin ? r.continue() : r.abort());
  await tab.goto(p.url());
  await treeUp(tab);
  await installStubs(tab);
  let id = '', delivered = false;
  await p.route(isShares, async r => {
    if (r.request().method() !== 'POST') return r.fallback();
    const response = await r.fetch();
    const data = await response.json();
    assert.equal(data.videoCreated, true);
    id = data.share.id;
    return r.fulfill({ response });
  });
  await p.route(vis, async r => {
    if (!id || r.request().method() !== 'GET') return r.fallback();
    if (!delivered) {
      await openShare(tab);
      await tab.locator('#share [data-share=link]').click();
      await settledShare(tab);
      assert.equal(await tab.evaluate(id => window.__copy.includes(id), id), true);
      assert.equal((await fetch(server.origin + '/api/public/visits/' + id)).status, 200);
      delivered = true;
    }
    return down503(r);
  });
  const status = await p.evaluate(async k => {
    try { await account.shareTree(k, 'video'); return 200; } catch (e) { return e.status; }
  }, key);
  assert.equal(status, 503);
  assert.ok(delivered && (await rows()).some(r => r.shareId === id));
  assert.equal((await fetch(server.origin + '/api/public/visits/' + id)).status, 200);
  await tab.close();
});

test('#3213 취소 기록만 열 쪽이 넘는 계정도 첫 공유와 기존 주소 재사용을 할 수 있다', raceOptions, async t => {
  const { p, server, key, other, rows } = await sharing(t);
  const who = { productId: 'lovetree', subjectId: 'subject-a' };
  const old = (await server.workspace('subject-a')).doc.trees.find(x => x.id === other);
  const n = SHARE_LIST_PAGE_SIZE * 10 + 1;
  for (let i = 1; i <= n; i++) {
    const shareId = String(i).padStart(24, 'h');
    await server.shareRepo.create({ ...who, treeId: other, shareId, entryMomentId: old.moments[0].id, view: 'book' });
    assert.equal((await server.shareRepo.revoke({ ...who, shareId })).status, 'revoked');
  }
  assert.deepEqual(await rows(), []);
  const snapshot = await p.evaluate(async k => {
    const links = await account.treeVisibilityAll(), list = await account.listMyShares();
    const id = await account.shareTree(k);
    return { known: links.linked.includes(k), seen: list.length, partial: !!list.partial, id, again: await account.shareTree(k) };
  }, key);
  assert.equal(snapshot.known, false);
  assert.ok(snapshot.partial && snapshot.seen === n - 1);
  assert.ok(snapshot.id && snapshot.id === snapshot.again);
  assert.deepEqual((await rows()).map(r => r.shareId), [snapshot.id]);
});

// 실제 공개 주소를 두 판에서 연다. 첫 로그인부터 같은 문맥의 두 탭 모두 시험 서버 밖으로 나가지 않는다.
async function ownerShare(t, app, kind) {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device({ async newContext(options) {
    const ctx = await browser.newContext({ ...options, serviceWorkers: 'block' });
    await ctx.route('**/*', r => new URL(r.request().url()).origin === server.origin ? r.continue() : r.abort());
    return ctx;
  } }, server.origin, { width: kind === 'kakao' ? 390 : 1366 });
  const { p, errors } = dev;
  const dare = kind === 'dare';
  const key = dare ? await p.evaluate(async moments => {
    const play = { id: 'laugh', name: '웃음 참기', version: 1, mode: 'solo', turns: [], result: '웃었다', score: 0 };
    const tree = await account.save({ name: play.name, kind: 'play', skin: 'love', moments, play });
    await account.savePlayFull({ ...play, clientKey: 'cached-dare', game: play.id, visibility: 'link', treeId: tree.key });
    return tree.key;
  }, MOMENTS) : await saveTree(dev, { name: '두 탭의 공유 주소' });
  const { shareId: id } = await server.publish({ subjectId: 'subject-a', treeId: key });
  const path = '/tree?t=' + encodeURIComponent(key);
  const vis = '/api/trees/' + encodeURIComponent(key) + '/visibility';
  await dev.go('/' + app + path);
  await treeUp(p);
  await installStubs(p);
  await p.evaluate(() => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: async data => { window.__opened.push(data.url); } });
  });
  assert.equal(await p.locator('#treeOpen').textContent(), '모두에게 공개');
  if (dare) assert.equal(await p.evaluate(k => account.treeShare(k), key), id);
  else {
    await openShare(p);
    await p.waitForFunction(id => Share.shareId === id && Share.url.includes(id), id, { timeout: 6000 });
    if (app === 'v5') await p.locator('#share [data-share=more]').click();
  }
  const closeElsewhere = async () => {
    const other = await dev.ctx.newPage();
    other.on('pageerror', e => errors.push(String(e)));
    await other.goto(server.origin + (app === 'v5' ? '/v51' : '/v5') + path);
    await treeUp(other);
    await installStubs(other);
    assert.equal(await other.locator('#treeOpen').textContent(), '모두에게 공개');
    const reply = other.waitForResponse(r => r.request().method() === 'PUT' && r.url() === server.origin + vis);
    await tapOpen(other);
    if (app === 'v5') {
      await other.locator('#treeRanges [data-range=private]').click();
      await other.locator('#askYes').click();
    }
    const res = await reply;
    assert.deepEqual(res.request().postDataJSON(), { visibility: 'private', closeLinks: true });
    assert.equal(res.status(), 200);
    assert.equal((await res.json()).closedLinks, 1);
    await other.waitForFunction(() => document.getElementById('treeOpen').textContent === '나만 보기');
    assert.deepEqual(await serverState(other, key), { visibility: 'private', active: 0 });
    await other.close();
  };
  return { server, p, key, id, vis, closeElsewhere, errors };
}

for (const app of ['v5', 'v51']) {
  for (const kind of ['link', 'x', 'image', 'dare', ...(app === 'v51' ? ['kakao'] : [])]) {
    const delayed = app === 'v51' || kind === 'image';
    test('#3213 두 탭: ' + app + ' ' + kind + (delayed ? ' 마지막 조회 응답이 늦어도' : ' 캐시가 있어도') + ' 닫힌 주소를 전달하지 않는다', raceOptions, async t => {
      const dare = kind === 'dare';
      const { p, server, key, id, vis, closeElsewhere, errors } = await ownerShare(t, app, kind);
      const action = () => p.locator(dare ? '#treeDare' : '#share [data-share=' + kind + ']').click();
      // 정상 전달도 같은 단추에서 확인한다. 5.1 링크는 저장을 거친 마지막 조회도 따로 구분한다.
      if (app === 'v5' || kind !== 'link') {
        await action();
        await p.waitForFunction(([id, app]) => app ? window.__opened.some(url => url.includes(id)) : window.__copy.includes(id),
          [id, kind === 'x' || kind === 'kakao'], { timeout: 6000 });
        await p.evaluate(() => { window.__copy = ''; window.__opened.length = 0; });
      }
      let saved = false, reads = 0, held = false, refreshed = false;
      const writes = [];
      p.on('request', r => {
        const path = new URL(r.url()).pathname;
        if (r.method() === 'PUT' && path === '/api/v5/share-state') saved = true;
        if (r.method() !== 'GET' && (path === vis || path === '/api/shares' || path.endsWith('/discover'))) writes.push(path);
      });
      if (!delayed) await closeElsewhere();
      await p.route(url => url.origin === server.origin && url.pathname === vis && url.searchParams.get('active') === '1', async r => {
        if (r.request().method() !== 'GET') return r.fallback();
        ++reads;
        if (!delayed || held) { refreshed = true; return r.fallback(); }
        if ((kind === 'link' && !saved) || (dare && reads === 1)) return r.fallback();
        const response = await r.fetch();
        assert.equal(response.status(), 200);
        assert.deepEqual((await response.json()).activeShares.map(row => row.id), [id]);
        held = true;
        await closeElsewhere();
        return r.fulfill({ response }); // 서버가 잠그기 전에 만든 본문 그대로 늦게 전달한다.
      });
      await action();
      await p.waitForFunction(() => window.__copy || window.__opened.length ||
        document.getElementById('treeOpen').textContent === '나만 보기' && document.getElementById('treeOpen').getAttribute('aria-busy') !== 'true', null, { timeout: 15000 });
      assert.deepEqual(await p.evaluate(() => [window.__copy, window.__opened]), ['', []]);
      assert.deepEqual([held, refreshed, writes], [delayed, true, []]);
      assert.deepEqual(await p.evaluate(() => [Share.url, Share.shareId, document.getElementById('shareLinkBox').hidden,
        document.getElementById('shareLinkUrl').value, document.getElementById('ask').open]), ['', '', true, '', false]);
      assert.equal(await p.locator('#treeOpen').textContent(), '나만 보기');
      assert.deepEqual(await serverState(p, key), { visibility: 'private', active: 0 });
      assert.equal((await fetch(server.origin + '/api/public/shares/' + id)).status, 410);
      assert.deepEqual(errors, []);
    });
  }

  test('#3213 ' + app + ' 공유 취소가 서버에 도착하지 않았으면 살아 있는 주소와 취소 단추를 유지한다', raceOptions, async t => {
    const { p, server, id, key, vis, errors } = await ownerShare(t, app);
    let cut = 0, checked = false;
    await p.route(url => url.origin === server.origin && (url.pathname === '/api/shares/' + id || url.pathname === vis), r => {
      if (r.request().method() === 'DELETE') { ++cut; return r.abort(); }
      if (cut && r.request().method() === 'GET') checked = true;
      return r.fallback();
    });
    if (app === 'v51') await cutShare(p);
    else await p.locator('#shareMore [data-share=revoke]').click();
    await p.waitForFunction(() => document.getElementById('toast').textContent === '다시 시도해 주세요', null, { timeout: 6000 });
    assert.deepEqual([cut, checked], [1, true]);
    assert.deepEqual(await p.evaluate(() => [Share.shareId, Share.url.includes(Share.shareId), document.getElementById('share').open,
      document.getElementById('ask').open]), [id, true, true, false]);
    assert.equal(await p.locator('#shareMore [data-share=revoke]').isEnabled(), true);
    assert.deepEqual(await serverState(p, key), { visibility: 'public', active: 1 });
    assert.equal((await fetch(server.origin + '/api/public/shares/' + id)).status, 200);
    assert.deepEqual(errors, []);
  });

  for (const lost of ['DELETE', 'PUT']) {
    test('#3213 ' + app + ' 공유 취소 뒤 ' + lost + ' 응답만 잃어도 서버에서 읽은 주소와 공개 상태를 표시한다', raceOptions, async t => {
      const { p, server, key, id, vis, errors } = await ownerShare(t, app);
      const writes = [];
      let dropped = false, reread = false;
      await p.route(url => url.origin === server.origin && (url.pathname === '/api/shares/' + id || url.pathname === vis), async r => {
        const req = r.request(), method = req.method();
        if (method === 'GET') { if (dropped) reread = true; return r.fallback(); }
        writes.push(method);
        if (method === 'PUT') assert.deepEqual(req.postDataJSON(), { visibility: 'private', closeLinks: true });
        if (method !== lost) return r.fallback();
        assert.equal((await r.fetch()).status(), 200);
        dropped = true;
        return r.abort();
      });
      if (app === 'v51') await cutShare(p);
      else await p.locator('#shareMore [data-share=revoke]').click();
      await p.waitForFunction(() => document.getElementById('ask').open && /되돌릴까요/.test(document.getElementById('askText').textContent) ||
        document.getElementById('toast').textContent === '다시 시도해 주세요', null, { timeout: 6000 });
      assert.deepEqual(await p.evaluate(() => [Share.shareId, Share.url, document.getElementById('share').open]), ['', '', false]);
      assert.equal(await p.locator('#askText').innerText(), '나만 보기로 되돌릴까요?');
      await p.locator(lost === 'PUT' ? '#askYes' : '#askNo').click();
      await p.waitForFunction(() => document.getElementById('toast').textContent === T('shareRevoked'), null, { timeout: 6000 });
      assert.deepEqual([dropped, reread, writes], [true, true, lost === 'PUT' ? ['DELETE', 'PUT'] : ['DELETE']]);
      assert.equal(await p.locator('#treeOpen').textContent(), lost === 'PUT' ? '나만 보기' : app === 'v51' ? '링크로만 공유' : '모두에게 공개');
      assert.deepEqual(await serverState(p, key), { visibility: lost === 'PUT' ? 'private' : 'public', active: 0 });
      assert.equal((await fetch(server.origin + '/api/public/shares/' + id)).status, 410);
      assert.deepEqual(errors, []);
    });
  }
}

test('#3213 5.1 범위 변경의 첫 조회가 끊기면 쓰지 않고 화면만 한 번 더 읽는다', raceOptions, async t => {
  const { p, server, vis, id, errors } = await ownerShare(t, 'v51');
  await p.locator('#share [data-shut]').click();
  const calls = [];
  await p.route(url => url.origin === server.origin && (url.pathname === vis || url.pathname.endsWith('/discover') || isShares(url)), r => {
    const req = r.request();
    calls.push([req.method(), new URL(req.url()).pathname]);
    if (calls.length === 1 && req.method() === 'GET') return r.abort();
    return r.fallback();
  });
  await tapOpen(p);
  await p.locator('#treeRanges [data-range=link]').click();
  await p.waitForFunction(() => document.getElementById('toast').textContent === '다시 시도해 주세요', null, { timeout: 6000 });
  assert.deepEqual(calls, [['GET', vis], ['GET', vis]]);
  assert.equal(await p.locator('#treeOpen').textContent(), '모두에게 공개');
  const state = await (await p.request.get(server.origin + vis + '?active=1')).json();
  assert.deepEqual([state.visibility, state.discover, state.activeShares.map(row => row.id)], ['public', true, [id]]);
  assert.deepEqual(errors, []);
});
