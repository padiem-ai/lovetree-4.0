// 공유 저장과 다시 시도, 받은 주소의 상태를 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, page, device, saveTree, auditHitOwners } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';

import { installStubs, serverState, waitState, cutShare, openShare } from './helpers/v5-server-2840-share.mjs';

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
      assert.deepEqual([half.revoke, half.open, half.copy, half.again], [true, '모두에게 공개', '', '다시 시도'], width + ': 공유 취소·공개 표시');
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
      await p.route(isShares, listDown);
      if (app === 'v5') await p.locator('#share [data-share=more]').click();
      if (app === 'v5') await p.locator('#shareMore [data-share=revoke]').click(); else await cutShare(p);
      await p.waitForFunction(() => document.getElementById('ask').open && !/취소할까요/.test(document.getElementById('askText').textContent), null, { timeout: 10000 });
      const ask = await p.evaluate(() => ({ text: document.getElementById('askText').textContent, active: document.activeElement && document.activeElement.id }));
      assert.match(ask.text, /다른 링크가 있을 수 있어요/, width + ': 못 읽었다고 알린다');
      assert.notEqual(ask.active, 'askYes', width + ': 되돌리기를 권하지 않는다');
      await p.locator('#askNo').click();
      await p.unroute(isShares, listDown);
      await waitState(p, key, { visibility: 'public', active: 0 });
      assert.equal(await p.locator('#treeOpen').textContent(), '모두에게 공개', width + ': 고른 대로 둔다');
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
    await p.waitForFunction(() => document.getElementById('treeOpen').textContent === '모두에게 공개', null, { timeout: 10000 });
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
    await badge(other, 'public');
    await badge(first, 'public');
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

test('#3192 메모를 담은 링크: 담지 못하면 주소를 보이지 않고 저장만 다시, 내가 보낸 링크에서 알아보고 거두면 받은 사람도 바로 못 본다(390·1366)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [390, 1366]) {
    const dev = await device(browser, server.origin, { width });
    const { p } = dev, secret = '링크에만 담는 비밀 ' + width;
    const key = await saveTree(dev, { name: '메모 링크 ' + width, memo: secret });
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
    // 링크는 생겼는데 메모를 못 담았다: 메모 없는 주소를 메모 링크처럼 보이지 않는다.
    const stateDown = failWrite('PUT');
    await p.route(isState, stateDown);
    await p.locator('#share [data-share=link]').click();
    await p.waitForFunction(() => !!document.querySelector('#shareFail button'), null, { timeout: 15000 });
    assert.deepEqual(await p.evaluate(() => [/메모는 아직 담지 못했어요/.test(document.getElementById('shareFail').innerText), !!Share.shareId, Share.url, window.__copy, document.getElementById('shareLinkBox').hidden, document.querySelector('#share [data-share=revoke]').hidden]), [true, true, '', '', true, false], width + ': 사실대로');
    await p.unroute(isState, stateDown);
    await p.locator('#shareFail button').click();
    await p.waitForFunction(() => /#m=[\w-]{43}$/.test(Share.url), null, { timeout: 10000 });
    await p.locator('#share [data-share=link]').click();
    await p.waitForFunction(() => window.__copy.includes(Share.url), null, { timeout: 10000 });
    const sent = await p.evaluate(() => ({ id: Share.shareId, key: Share.url.split('#m=')[1] }));
    assert.deepEqual(await serverState(p, key), { visibility: 'public', active: 1 }, width + ': 링크는 하나');
    // 창을 다시 열어 메모도 함께를 고르면 같은 링크다.
    await p.keyboard.press('Escape');
    await openShare(p);
    await p.locator('#shareBare button[value=memo]').click();
    await p.waitForFunction((k) => Share.url.endsWith('#m=' + k), sent.key, { timeout: 15000 });
    await p.keyboard.press('Escape');

    const got = await device(browser, server.origin, { width, as: 'subject-b' });
    await got.go('/v51/tree?t=' + sent.id + '#m=' + sent.key);
    await treeUp(got.p);
    assert.equal(await got.p.evaluate((word) => TreePage.tree.moments.every((m) => m.memo === word), secret), true, width + ': 받은 사람은 메모를 본다');
    await got.p.reload({ waitUntil: 'load' }); await treeUp(got.p);
    assert.equal(await got.p.evaluate((word) => TreePage.tree.moments[0].memo === word, secret), true, width + ': 새로 고쳐도 이 탭에서는 보인다');

    // 내 메뉴 → 내가 보낸 링크
    await p.evaluate(() => { Mine.open(); Mine.go('sent'); });
    const row = p.locator('#mnSent .mnSentLine[data-share="' + sent.id + '"]');
    await row.waitFor({ timeout: 10000 });
    assert.equal(await row.getAttribute('data-memo'), 'true'); assert.match(await row.innerText(), /메모를 담은 링크/);
    const hit = await row.locator('button.line').evaluate((b) => { const a = getComputedStyle(b, '::after'); return [parseFloat(a.width), parseFloat(a.height)]; });
    assert.ok(hit[0] >= 43.6 && hit[1] >= 43.6, width + ': 링크 없애기 44px'); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1);
    await row.locator('button.line').click();
    await p.waitForFunction((id) => document.querySelector('.mnSentLine[data-share="' + id + '"] button.line').textContent === '없앴어요', sent.id, { timeout: 10000 });
    await got.p.reload({ waitUntil: 'load' });
    await got.p.waitForFunction(() => document.getElementById('shareDead').open, null, { timeout: 20000 });
    assert.equal(await got.p.evaluate((word) => document.body.innerText.includes(word), secret), false, width + ': 거두면 받은 사람도 못 본다');
    assert.deepEqual([dev.errors, got.errors], [[], []], width + ': 화면 오류 0');
    await got.ctx.close();

    // 전에 메모 공개를 켜 둔 트리: 켜는 길은 없고 끄는 단추만 있다.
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
    await p.locator('#seeTalk').evaluate((b) => b.click());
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
