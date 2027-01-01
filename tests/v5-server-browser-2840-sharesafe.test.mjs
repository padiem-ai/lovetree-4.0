// #3135 화면 시험: 공유 창을 여는 것만으로는 공개·링크를 만들지 않는다 · 복사 막힘·저장 실패는 사실대로 ·
//  공유 취소 뒤 [나만 보기] 되돌리기 묻기 · 차단된 공유 링크는 한 가지 말 · 5.1 나의 공간 공개 상태.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, page, device, saveTree, VIDEO, Down } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';

import { installStubs, serverState, waitState, cutShare, openShare } from './helpers/v5-server-2840-share.mjs';
import { tapOpen, press51 } from './helpers/v5-server-2840-tree.mjs';
Down.show = true;      // 이 파일은 화면에서 내린 단추의 기능을 본다(코드는 그대로 있다)

test('#3213 5 공개 끄기: 응답만 잃으면 다시 읽고 공유 주소도 모두 닫는다', { skip: REQUIRE ? false : skip, timeout: 60000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1280 });
  const { p } = dev;
  const key = await saveTree(dev, { name: '공개 끄기' });
  await dev.go('/v5/tree?t=' + encodeURIComponent(key));
  await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up'));
  const button = p.locator('#treeOpen');
  await button.click();
  await p.waitForFunction(() => document.getElementById('treeOpen').textContent === '모두에게 공개');
  assert.deepEqual(await serverState(p, key), { visibility: 'public', active: 1 });
  // 기대값: 응답만 잃어도 서버 값을 다시 읽고, 주소와 소개를 닫는 쓰기는 한 번만 보낸다.
  const writes = [];
  let reread = false;
  await p.route('**/api/trees/' + key + '/*', async route => {
    const req = route.request(), path = new URL(req.url()).pathname.split('/').at(-1);
    if (req.method() === 'GET' && path === 'visibility' && writes.length) reread = true;
    if (req.method() !== 'PUT') return route.fallback();
    writes.push([path, req.postDataJSON()]);
    if (path !== 'visibility') return route.fallback();
    assert.equal((await route.fetch()).status(), 200);
    return route.abort();
  });
  await tapOpen(p);
  await p.waitForFunction(() => document.getElementById('treeOpen').textContent === '나만 보기' && document.getElementById('treeOpen').getAttribute('aria-pressed') === 'false', null, { timeout: 20000 });
  assert.deepEqual(writes, [['visibility', { visibility: 'private', closeLinks: true }]]);
  assert.equal(reread, true);
  assert.deepEqual(await serverState(p, key), { visibility: 'private', active: 0 });
  assert.equal((await p.request.get(server.origin + '/api/trees/' + key + '/discover').then(r => r.json())).discover, false);
  assert.deepEqual(dev.errors, []);
  await dev.ctx.close();
});

test('#3135 공유 창: 열고 닫기만 하면 나만 보기 그대로, 복사해야 공개, 취소는 되돌리기 묻기, 복사 막힘·저장 실패는 사실대로(390·1366)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [390, 1366]) {
    const dev = await device(browser, server.origin, { width });
    const { p } = dev;
    const key = await saveTree(dev, { name: '공유 창 시험' });
    await dev.go('/v51/tree?t=' + encodeURIComponent(key));
    await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    await installStubs(p);
    assert.equal(await p.locator('#treeOpen').textContent(), '나만 보기');
    assert.deepEqual(await serverState(p, key), { visibility: 'private', active: 0 });

    // 1) 창만 열고 닫기 → 여전히 나만 보기, 링크 없음. 누르기 전에 공개된다는 것을 알린다.
    await openShare(p);
    const lazy = await p.evaluate(() => ({
      id: Share.shareId, url: Share.url,
      noteShown: !document.getElementById('shareOpenNote').hidden,
      note: document.getElementById('shareOpenNote').innerText
    }));
    assert.deepEqual([lazy.id, lazy.url], ['', ''], width + ': 여는 것만으로는 링크가 없다');
    assert.equal(lazy.noteShown, true, width + ': 누르기 전에 알린다');
    assert.match(lazy.note, /링크로만 공유해요. 주소를 아는 사람은 누구나 볼 수 있어요/);
    assert.deepEqual(await serverState(p, key), { visibility: 'private', active: 0 }, width + ': 여는 것만으로는 공개되지 않는다');
    await p.locator('#share [data-shut]').click();
    await p.waitForFunction(() => !document.getElementById('share').open, null, { timeout: 8000 });
    assert.equal(await p.locator('#treeOpen').textContent(), '나만 보기', width + ': 열고 닫아도 나만 보기');
    assert.deepEqual(await serverState(p, key), { visibility: 'private', active: 0 });

    // 2) [링크 복사]를 누른 때에만 공개로 바뀌고 링크가 생긴다.
    await openShare(p);
    await p.locator('#share [data-share=link]').click();
    await p.waitForFunction(() => !!Share.shareId && !!Share.url && (window.__copy || '').includes(Share.url), null, { timeout: 15000 });
    await waitState(p, key, { visibility: 'public', active: 1 });
    assert.equal(await p.locator('#treeOpen').textContent(), '링크로만 공유', width + ': 복사하면 링크로만 공유');
    const sharedUrl = await p.evaluate(() => Share.url);

    // 3) 공유 취소: 되돌릴지 묻고 처음 고른 것은 되돌리기다.
    await cutShare(p);
    await p.waitForFunction(() => document.getElementById('ask').open && !/취소할까요/.test(document.getElementById('askText').textContent), null, { timeout: 10000 });
    const ask = await p.evaluate(() => ({
      text: document.getElementById('askText').textContent,
      active: document.activeElement && document.activeElement.id,
      yes: document.getElementById('askYes').textContent,
      no: document.getElementById('askNo').textContent
    }));
    assert.equal(ask.text, '나만 보기로 되돌릴까요?', width + ': 되돌리기 묻기');
    assert.equal(ask.active, 'askYes', width + ': 처음 고른 것은 되돌리기');
    assert.equal(ask.yes, '나만 보기로 되돌리기');
    assert.equal(ask.no, '공개로 두기');
    await p.locator('#askYes').click();
    await p.waitForFunction(() => !document.getElementById('ask').open && !document.getElementById('share').open && document.getElementById('treeOpen').textContent === '나만 보기', null, { timeout: 10000 });
    await waitState(p, key, { visibility: 'private', active: 0 });
    await p.waitForFunction(() => document.getElementById('toast').textContent === '이 공유는 취소됐어요', null, { timeout: 8000 });

    // 4) 복사 막힘: 링크를 보여 주고 한 번 더 누르게 하며, 성공한 것처럼 알리지 않는다.
    await openShare(p);
    await p.locator('#share [data-share=link]').click();
    await p.waitForFunction(() => !!Share.shareId && !!Share.url && (window.__copy || '').includes(Share.url), null, { timeout: 15000 });
    const linkUrl = await p.evaluate(() => Share.url);
    const linkId = await p.evaluate(() => Share.shareId);
    await p.evaluate(() => { window.__blockCopy = true; window.__copy = ''; });
    await p.locator('#share [data-share=link]').click();
    await p.waitForFunction(() => !document.getElementById('shareLinkBox').hidden && !document.getElementById('shareFail').hidden, null, { timeout: 8000 });
    const blockedCopy = await p.evaluate(() => ({
      copy: window.__copy, fail: document.getElementById('shareFail').innerText,
      shown: document.getElementById('shareLinkUrl').value, id: Share.shareId
    }));
    assert.equal(blockedCopy.copy, '', width + ': 막히면 복사된 척하지 않는다');
    assert.match(blockedCopy.fail, /한 번 더/, width + ': 한 번 더 누르게 한다');
    assert.equal(blockedCopy.shown, linkUrl, width + ': 링크를 보여 준다');
    assert.equal(blockedCopy.id, linkId);
    await p.evaluate(() => { window.__blockCopy = false; window.__copy = ''; });
    await p.locator('#share [data-share=link]').click();
    await p.waitForFunction(() => document.getElementById('shareFail').hidden && document.getElementById('shareLinkBox').hidden && (window.__copy || '').includes(Share.url), null, { timeout: 8000 });
    assert.equal(await p.locator('#toast').textContent(), '링크를 복사했어요', width + ': 다시 누르면 복사된다');
    // 앱 창 열기가 막히면 같은 안내와 링크를 보여 준다.
    await p.locator('#shareActs [data-share=x]').click();
    await p.waitForFunction(() => !document.getElementById('shareLinkBox').hidden && /앱 창 열기가 막혔/.test(document.getElementById('shareFail').innerText), null, { timeout: 8000 });
    const opened = await p.evaluate(() => window.__opened);
    assert.ok(opened.some((u) => u.includes(encodeURIComponent(linkId))), width + ': 앱 주소는 공유 링크다');
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.getElementById('share').open, null, { timeout: 5000 });

    // 5) 저장 실패: 링크를 만들지 못하면 공개하지 않고 복사하지도 않으며 까닭을 창 안에 남긴다.
    const failKey = await saveTree(dev, { name: '저장 실패 트리' });
    await dev.go('/v51/tree?t=' + encodeURIComponent(failKey));
    await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    await installStubs(p);
    const failCreate = (route) => route.request().method() === 'POST'
      ? route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'share_unavailable', message: '잠시 뒤 다시 시도해 주세요.' } }) })
      : route.continue();
    const matchesShares = (url) => url.pathname === '/api/shares';
    await p.route(matchesShares, failCreate);
    await openShare(p);
    await p.locator('#share [data-share=link]').click();
    await p.waitForFunction(() => !document.getElementById('shareFail').hidden, null, { timeout: 10000 });
    const failed = await p.evaluate(() => ({
      fail: document.getElementById('shareFail').innerText, id: Share.shareId, url: Share.url,
      copy: window.__copy, open: document.getElementById('share').open,
      treeOpen: document.getElementById('treeOpen').textContent
    }));
    assert.match(failed.fail, /공유를 준비하지 못했어요/, width + ': 저장 실패를 알린다');
    assert.deepEqual([failed.id, failed.url, failed.copy, failed.treeOpen], ['', '', '', '나만 보기'], width + ': 실패를 성공처럼 보이지 않는다');
    assert.equal(failed.open, true, width + ': 다시 누를 수 있게 창을 닫지 않는다');
    assert.deepEqual(await serverState(p, failKey), { visibility: 'private', active: 0 }, width + ': 실패하면 공개·링크가 생기지 않는다');
    await p.unroute(matchesShares, failCreate);
    await p.keyboard.press('Escape');
    assert.deepEqual(dev.errors, [], width + ': 화면 오류 0');
    await dev.ctx.close();
  }
});

test('#3135 5 공유 창도 여는 것만으로는 공개하지 않고, 복사·취소 되돌리기를 같게 한다(390·1366)', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [390, 1366]) {
    const dev = await device(browser, server.origin, { width });
    const { p } = dev;
    const key = await saveTree(dev, { name: '5 공유 창 시험' });
    await dev.go('/v5/tree?t=' + encodeURIComponent(key));
    await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    await installStubs(p);
    await openShare(p);
    const lazy = await p.evaluate(() => ({
      id: Share.shareId, url: Share.url,
      note: document.getElementById('shareOpenNote').hidden ? '' : document.getElementById('shareOpenNote').innerText
    }));
    assert.deepEqual([lazy.id, lazy.url], ['', ''], width + ': 5 공유 창도 여는 것만으로는 링크가 없다');
    assert.match(lazy.note, /이 트리가 모두에게 보여요/);
    assert.deepEqual(await serverState(p, key), { visibility: 'private', active: 0 });
    await p.locator('#share [data-share=link]').click();
    await p.waitForFunction(() => !!Share.shareId && !!Share.url && (window.__copy || '').includes(Share.url), null, { timeout: 15000 });
    await waitState(p, key, { visibility: 'public', active: 1 });
    await p.locator('#share [data-share=more]').click();
    await p.locator('#shareMore [data-share=revoke]').click();
    await p.waitForFunction(() => document.getElementById('ask').open, null, { timeout: 10000 });
    const ask = await p.evaluate(() => ({ text: document.getElementById('askText').textContent, active: document.activeElement && document.activeElement.id }));
    assert.deepEqual(ask, { text: '나만 보기로 되돌릴까요?', active: 'askYes' }, width + ': 5 도 되돌리기가 처음 고른 것');
    await p.locator('#askYes').click();
    await p.waitForFunction(() => !document.getElementById('ask').open && document.getElementById('treeOpen').textContent === '나만 보기', null, { timeout: 10000 });
    await waitState(p, key, { visibility: 'private', active: 0 });
    assert.deepEqual(dev.errors, [], width + ': 5 화면 오류 0');
    await dev.ctx.close();
  }
});

test('#3135 차단된 공유 링크 화면: 양쪽 모두 한 가지 말, 못 읽으면 [다시 시도], 손님은 연다(390·1366)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const owner = await device(browser, server.origin, { width: 1366 });
  const key = await saveTree(owner, { name: '차단 시험 트리' });
  await owner.ctx.close();
  const { shareId } = await server.publish({ subjectId: 'subject-a', treeId: key });
  const bookId = 'sb.' + 'b'.repeat(43);
  await server.storyRepo.insert({
    productId: 'lovetree', bookId, subjectId: 'subject-a', treeId: key,
    book: { title: '차단 시험 책', moments: [{ id: 'm1', links: ['https://www.youtube.com/watch?v=' + VIDEO] }] }
  });
  const originalIsBlocked = server.communityRepo.isBlocked;
  for (const width of [390, 1366]) {
    // 1) 내가 차단한 사람(로그인한 사람이 링크를 연다): 응답·화면 모두 한 가지 말, 내용 없음.
    await server.communityRepo.blockOwner({ productId: 'lovetree', blockerSubjectId: 'subject-b', blockedSubjectId: 'subject-a' });
    const b = await device(browser, server.origin, { width, as: 'subject-b' });
    await b.go('/v51/tree?t=' + encodeURIComponent(shareId));
    await b.p.waitForFunction(() => document.getElementById('shareDead').open, null, { timeout: 20000 });
    const one = await b.p.evaluate(() => ({
      title: document.querySelector('#shareDead b').textContent,
      noteHidden: document.querySelector('#shareDead p').hidden,
      retryHidden: document.getElementById('shareDeadRetry').hidden,
      text: document.getElementById('shareDead').innerText,
      tree: typeof TreePage === 'object' && TreePage.tree ? TreePage.tree.key : null,
      body: document.body.innerText
    }));
    assert.equal(one.title, '볼 수 없는 트리예요', width + ': 한 가지 말');
    assert.equal(one.noteHidden, true, width + ': 다른 줄은 숨긴다');
    assert.equal(one.retryHidden, true, width + ': 차단일 때는 다시 시도 단추가 없다');
    assert.equal(/차단/.test(one.text), false, width + ': 누가 차단했는지 말하지 않는다');
    assert.equal(one.tree, null, width + ': 내용을 주지 않는다');
    assert.equal(/첫 순간/.test(one.body), false, width + ': 트리 내용이 화면에 없다');
    await b.ctx.close();

    // 2) 나를 차단한 사람(반대 방향)도 같은 답이다.
    await server.communityRepo.unblockOwner({ productId: 'lovetree', blockerSubjectId: 'subject-b', blockedSubjectId: 'subject-a' });
    await server.communityRepo.blockOwner({ productId: 'lovetree', blockerSubjectId: 'subject-a', blockedSubjectId: 'subject-b' });
    const b2 = await device(browser, server.origin, { width, as: 'subject-b' });
    await b2.go('/v51/tree?t=' + encodeURIComponent(shareId));
    await b2.p.waitForFunction(() => document.getElementById('shareDead').open, null, { timeout: 20000 });
    assert.equal(await b2.p.evaluate(() => document.querySelector('#shareDead b').textContent), '볼 수 없는 트리예요', width + ': 반대 방향도 같은 말');
    assert.equal(await b2.p.evaluate(() => typeof TreePage === 'object' && TreePage.tree ? 1 : 0), 0);
    // 이야기책도 같은 한 가지 말로 막힌다.
    await b2.go('/v51/story?b=' + encodeURIComponent(bookId));
    await b2.p.waitForFunction(() => document.getElementById('storyRead').open && document.getElementById('storyRead').innerText.length > 0, null, { timeout: 20000 });
    await b2.p.waitForFunction(() => document.getElementById('storyRead').innerText.includes('볼 수 없는 트리예요'), null, { timeout: 10000 });
    assert.equal(await b2.p.evaluate(() => /찾을 수 없어요/.test(document.getElementById('storyRead').innerText)), false, width + ': 이야기책도 같은 말');
    await b2.ctx.close();

    // 3) 차단 여부를 읽지 못하면 로그인한 사람에게는 열지 않고 [다시 시도]를 보인다. 손님은 그대로 연다.
    server.communityRepo.isBlocked = async () => { throw new Error('block store down'); };
    const down = await device(browser, server.origin, { width, as: 'subject-b' });
    await down.go('/v51/tree?t=' + encodeURIComponent(shareId));
    await down.p.waitForFunction(() => document.getElementById('shareDead').open, null, { timeout: 20000 });
    const retry = await down.p.evaluate(() => {
      const btn = document.getElementById('shareDeadRetry');
      const r = btn.getBoundingClientRect();
      return {
        title: document.querySelector('#shareDead b').textContent, hidden: btn.hidden,
        text: btn.textContent, h: r.height, w: r.width, active: document.activeElement && document.activeElement.id,
        tree: typeof TreePage === 'object' && TreePage.tree ? TreePage.tree.key : null
      };
    });
    assert.equal(retry.title, '트리를 열 수 없어요', width + ': 못 읽은 것은 볼 수 없는 트리라고 하지 않는다');
    assert.equal(retry.hidden, false, width + ': [다시 시도]를 보인다');
    assert.equal(retry.text, '다시 시도');
    assert.ok(retry.h >= 43.6 && retry.w >= 43.6, width + ': 다시 시도 칸 44px ' + retry.w + 'x' + retry.h);
    assert.equal(retry.tree, null, width + ': 못 읽으면 내용을 주지 않는다');
    // 손님은 차단 조회를 하지 않고 그대로 연다.
    const guest = await page(browser, server.origin, { width });
    await guest.go('/v51/tree?t=' + encodeURIComponent(shareId));
    await guest.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
    assert.equal(await guest.p.evaluate(() => document.getElementById('shareDead').open), false, width + ': 손님은 열린다');
    await guest.ctx.close();
    // 다시 시도하면 차단 판정이 돌아온 뒤 그대로 열린다.
    await server.communityRepo.unblockOwner({ productId: 'lovetree', blockerSubjectId: 'subject-a', blockedSubjectId: 'subject-b' });
    server.communityRepo.isBlocked = originalIsBlocked;
    await down.p.locator('#shareDeadRetry').click();
    await down.p.waitForFunction(() => !document.getElementById('shareDead').open && typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
    assert.equal(await down.p.evaluate(() => TreePage.tree.key), shareId, width + ': 다시 시도하면 열린다');
    assert.deepEqual(down.errors, [], width + ': 화면 오류 0');
    await down.ctx.close();
  }
  server.communityRepo.isBlocked = originalIsBlocked;
  await server.communityRepo.unblockOwner({ productId: 'lovetree', blockerSubjectId: 'subject-a', blockedSubjectId: 'subject-b' }).catch(() => {});
});

test('#3135 5.1 나의 공간: 내 트리마다 공개·나만 보기, 못 읽으면 모른다, 공개 상태를 바꾸지 않는다(390·1366)', { skip: REQUIRE ? false : skip, timeout: 150000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const baseSet = server.visibilityRepo.set.bind(server.visibilityRepo);
  for (const width of [390, 1366]) {
    const dev = await device(browser, server.origin, { width });
    const { p } = dev;
    const priv = await saveTree(dev, { name: '나만 트리' });
    const pub = await saveTree(dev, { name: '공개 트리' });
    await baseSet({ productId: 'lovetree', subjectId: 'subject-a', treeId: pub, visibility: 'public' });
    // 공개 상태 저장소에 쓰기가 없는지 지켜본다(읽기만 한다).
    const writes = [];
    server.visibilityRepo.set = async (...args) => { writes.push(args); return baseSet(...args); };
    await dev.go('/v51/space');
    await p.waitForFunction(() => !document.getElementById('space').hidden && document.querySelectorAll('#plots .plot[data-key][data-vis]').length >= 2, null, { timeout: 20000 });
    const badges = await p.evaluate(({ priv, pub }) => {
      const read = (key) => { const b = document.querySelector('#plots .plot[data-key="' + key + '"]'); return b ? { lock: b.querySelector('strong > .lockMark')?.getAttribute('aria-label') || '', text: b.querySelector('.spVis')?.textContent || '', vis: b.dataset.vis } : null; };
      return { priv: read(priv), pub: read(pub), overflow: document.documentElement.scrollWidth - innerWidth };
    }, { priv, pub });
    assert.deepEqual(badges.priv, { lock: '나만 보기', text: '나만 보기', vis: 'private' }, width + ': 나만 보는 트리는 이름 앞에 자물쇠');
    assert.deepEqual(badges.pub, { lock: '', text: '링크로만 공유', vis: 'link' }, width + ': 소개를 켜지 않은 트리는 링크로만 공유');
    assert.ok(badges.overflow <= 1, width + ': 나의 공간 넘침 0 ' + badges.overflow);
    assert.deepEqual(writes, [], width + ': 나의 공간은 공개 상태를 바꾸지 않는다');
    assert.equal((await server.visibilityRepo.get({ productId: 'lovetree', subjectId: 'subject-a', treeId: priv })).visibility, 'private');
    assert.equal((await server.visibilityRepo.get({ productId: 'lovetree', subjectId: 'subject-a', treeId: pub })).visibility, 'public');
    // 공개 상태를 읽지 못하면 나만 보기라고 하지 않고 '모른다'고 한다.
    const down = (route) => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'unavailable', message: '잠시 뒤 다시 시도해 주세요.' } }) });
    const matchesVisibility = (url) => url.pathname === '/api/trees/visibility';
    await p.route(matchesVisibility, down);
    await dev.go('/v51/space');
    await p.waitForFunction(() => !document.getElementById('space').hidden && document.querySelectorAll('#plots .plot[data-key][data-vis]').length >= 2, null, { timeout: 20000 });
    const unknown = await p.evaluate(({ priv, pub }) => {
      const read = (key) => { const b = document.querySelector('#plots .plot[data-key="' + key + '"]'); return b ? { lock: b.querySelector('strong > .lockMark')?.getAttribute('aria-label') || '', text: b.querySelector('.spVis')?.textContent || '', vis: b.dataset.vis } : null; };
      return { priv: read(priv), pub: read(pub) };
    }, { priv, pub });
    assert.deepEqual(unknown, { priv: { lock: '', text: '공개 상태 모른다', vis: 'unknown' }, pub: { lock: '', text: '공개 상태 모른다', vis: 'unknown' } }, width + ': 못 읽으면 모른다');
    await p.unroute(matchesVisibility, down);
    assert.deepEqual(writes, [], width + ': 못 읽어도 공개 상태를 바꾸지 않는다');
    assert.deepEqual(dev.errors, [], width + ': 화면 오류 0');
    await dev.ctx.close();
  }
  server.visibilityRepo.set = baseSet;
});

test('#3213 공유 창과 받은 링크: 차례는 그림 · 글 · 메모 한 줄 · 앱이고, 그림은 영상 사진과 보드 글 없이 모양대로 그리며, 받은 트리는 누른 뒤 돌고 누구의 메모인지 적는다(390·1366)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [390, 1366]) {
    const a = await device(browser, server.origin, { width }), { p } = a, key = await saveTree(a, { name: '받는 트리 ' + width, memo: '함께 보낼 메모' }), asked = [];
    await a.go('/v51/tree?t=' + encodeURIComponent(key)); await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
    await installStubs(p); await openShare(p);
    const look = await p.evaluate(() => { const at = (s) => document.querySelector(s).getBoundingClientRect(), y = ['#shareView', '#shareLine', '#shareMemo', '#shareOpenNote', '#shareActs', '#shareSave'].map((s) => at(s).top), say = at('#shareMemoSay'), seg = at('#shareBare'), i = at('#shareActs i'); return { order: y.every((v, k) => !k || v > y[k - 1]), line: Math.abs(say.top + say.height / 2 - seg.top - seg.height / 2) < 4, round: [i.width, i.height], rows: new Set([...document.querySelectorAll('#shareActs button')].map((b) => b.getBoundingClientRect().top)).size, over: document.documentElement.scrollWidth - innerWidth }; });
    assert.deepEqual(look, { order: true, line: true, round: [46, 46], rows: 2, over: 0 }, width + ' 공유 창');
    // 그림: 모양마다 다르고, 유튜브의 사진을 부르지 않으며, 보드에 쓴 글은 넘겨도 그리지 않는다
    p.on('request', (r) => { if (/ytimg/.test(r.url())) asked.push(r.url()); });
    const art = await p.evaluate(async () => { const one = async (template, looks) => (await ShareArt.draw({ template, title: '이름', items: TreePage.tree.moments, looks })).toDataURL(), all = []; for (const n of ShareArt.names) all.push(await one(n)); for (const n of ShareArt.names) for (const count of [0, 1, 2]) await ShareArt.draw({ template: n, title: '이름', items: TreePage.tree.moments.slice(0, count) }, ...(count ? [1080, 1920] : [])); return { kinds: new Set(all).size === ShareArt.names.length, board: await one('board') === await one('board', { board: { words: [{ text: '보드 비밀', x: 50, y: 50 }] } }) }; });
    assert.deepEqual([art, asked], [{ kinds: true, board: true }, []], width + ' 공유 그림');
    const copied = async () => { await p.locator('#share [data-share=link]').click(); await p.waitForFunction(() => /\/t\//.test(window.__copy), null, { timeout: 15000 }); const [, id, hash] = /\/t\/([\w-]+)[^#\s]*(#\S*)?/.exec(await p.evaluate(() => window.__copy)); return '/v51/tree?t=' + id + (hash || ''); };
    const plain = await copied(); await p.evaluate(() => { window.__copy = ''; });
    await p.locator('#shareBare button[value=memo]').click(); await p.waitForFunction(() => !document.getElementById('share').classList.contains('busy') && document.querySelector('#shareBare [value=memo]').getAttribute('aria-pressed') === 'true', null, { timeout: 15000 });
    const memo = await copied();
    // 받은 사람: 처음에는 멈춘 그림이고 누르면 소리와 함께 돈다. 움직임 줄이기와 내 트리에서도 멈춘 그림이다
    const b = await device(browser, server.origin, { width, as: 'subject-b' }), q = b.p, up = () => q.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 }), tab = () => q.locator('#say [data-strip=memo]').innerText();
    await b.go(plain); await up(); await q.waitForTimeout(500); assert.equal(await q.evaluate(() => TreePage.playing), false, width + ' 움직임 줄이기'); assert.equal(await tab(), '속마음');
    await q.emulateMedia({ reducedMotion: 'no-preference' }); await b.go('/v51/'); await b.go(memo); await up(); await q.waitForTimeout(3200); assert.equal(await q.evaluate(() => TreePage.playing), false, width + ' 받은 트리도 누르기를 기다린다');
    assert.equal(await tab(), 'tester…의 속마음'); await press51(q, '#seeStill'); await q.waitForFunction(() => TreePage.playing && !TreePage.quiet, null, { timeout: 10000 });
    // 소리와 함께 시작하면 [소리 켜기] 단추는 없다
    assert.deepEqual([await q.locator('#seeSound').isVisible() && await q.locator('#seeSound').innerText(), await q.evaluate(() => TreePage.playing)], [false, true]);
    await q.addInitScript(() => Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: true } })); await b.go('/v51/'); await b.go(plain); await up(); await q.waitForTimeout(500); assert.equal(await q.evaluate(() => TreePage.playing), false, width + ' 자료 아끼기');
    await p.emulateMedia({ reducedMotion: 'no-preference' }); await a.go('/v51/tree?t=' + encodeURIComponent(key)); await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 }); await p.waitForTimeout(500); assert.equal(await p.evaluate(() => TreePage.playing), false, width + ' 내 트리');
    assert.deepEqual([a.errors, b.errors], [[], []]); await a.ctx.close(); await b.ctx.close();
  }
});

test('#3209 공유 창을 열고 고르고 닫는 동안 공개와 소개를 바꾸는 요청이 없고, [공유 취소]는 확인한 뒤에만 거두며 그만두면 그대로다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, key = await saveTree(dev, { name: '소개를 끈 트리', memo: '메모' }), sent = [];
  const state = () => p.evaluate(async (k) => { const v = await fetch('/api/trees/' + encodeURIComponent(k) + '/visibility').then((r) => r.json()), l = await fetch('/api/shares').then((r) => r.json()); return [v.visibility, v.discover === true, (l.shares || []).filter((s) => s.treeId === k && s.status === 'active').length]; }, key);
  const go = async () => { await dev.go('/v51/tree?t=' + encodeURIComponent(key)); await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 }); await installStubs(p); };
  p.on('request', (r) => { const path = new URL(r.url()).pathname; if (r.method() !== 'GET' && /^\/api\//.test(path)) sent.push(r.method() + ' ' + path); });
  const wrote = () => sent.filter((x) => /shares|visibility|discover/.test(x));
  // 공개했지만 소개는 끈 트리: 링크를 복사해도, 창을 열고 고르고 닫아도 소개가 켜지지 않는다
  await go(); await openShare(p); await p.locator('#share [data-share=link]').click(); await p.waitForFunction(() => !!Share.shareId && !!window.__copy, null, { timeout: 15000 }); assert.deepEqual(await state(), ['public', false, 1]);
  await go(); sent.length = 0; await openShare(p); await p.locator('#shareTurn').click(); await p.locator('#shareBare [value=memo]').click(); await p.waitForFunction(() => !document.getElementById('share').classList.contains('busy'), null, { timeout: 15000 }); await p.locator('#shareBare [value=bare]').click(); await p.waitForFunction(() => !document.getElementById('share').classList.contains('busy'), null, { timeout: 15000 }); await p.keyboard.press('Escape'); await p.waitForTimeout(1500);
  assert.deepEqual([wrote(), await state()], [[], ['public', false, 1]], '여는 동안 나간 쓰기: ' + sent.join(', '));
  // 소개까지 켠 트리에서 [공유 취소]
  await p.evaluate((k) => fetch('/api/trees/' + encodeURIComponent(k) + '/discover', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ discover: true }) }), key); assert.deepEqual(await state(), ['public', true, 1]);
  await openShare(p); sent.length = 0; const cut = p.locator('#shareMore [data-share=revoke]');
  for (const stop of [() => p.locator('#askNo').click(), () => p.keyboard.press('Escape')]) {
    await cut.click(); await p.waitForFunction(() => document.getElementById('ask').open, null, { timeout: 10000 }); assert.equal(await p.locator('#askText').textContent(), '공유를 취소할까요? 보낸 링크로는 더 열 수 없고, 둘러보기 소개도 함께 꺼져요.'); assert.equal(await p.evaluate(() => document.activeElement.id), 'askNo');
    await stop(); await p.waitForFunction(() => !document.getElementById('ask').open); await p.waitForTimeout(300); assert.deepEqual([wrote(), await state(), await p.evaluate(() => document.getElementById('share').open)], [[], ['public', true, 1], true], '그만두면 아무것도 바뀌지 않는다');
  }
  await cutShare(p); await p.waitForFunction(() => document.getElementById('ask').open && /되돌릴까요/.test(document.getElementById('askText').textContent), null, { timeout: 10000 }); await p.locator('#askNo').click(); assert.deepEqual(await state(), ['public', false, 0]); assert.deepEqual(dev.errors, []);
});
// #3213 (15) 공개 주소는 그대로 두고 소개 여부만 바꾼다. 화면과 실제 읽기 응답을 함께 확인한다.
const ranges = { private: '나만 보기', link: '링크로만 공유', public: '모두에게 공개' };
const hint = '주소를 아는 사람은 누구나 볼 수 있어요';
const directions = ['link', 'public', 'link', 'private', 'public', 'private'];
async function chooseRange(p, to) {
  await tapOpen(p);
  const option = p.locator('#treeRanges [data-range="' + to + '"]');
  assert.equal(await option.innerText(), ranges[to]);
  assert.ok(await option.evaluate((b) => {
    const r = b.getBoundingClientRect();
    return r.width >= 44 && r.height >= 44 && b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  }));
  assert.equal(await p.locator('#treeRanges small').innerText(), hint);
  assert.ok(await p.locator('#treeRanges').evaluate((e) => {
    const r = e.getBoundingClientRect();
    return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight;
  }));
  assert.equal(await p.locator('#treeRanges [aria-pressed=true]').innerText(), await p.locator('#treeOpen').innerText());
  await option.click();
  if (to === 'public' && await p.evaluate(() => localStorage.getItem('lt72.openAsked') !== '1')) await p.locator('.tbAsk .yes').click();      // 처음 한 번만 묻는다
  if (to === 'private') {
    const ask = p.locator('#ask[open]');
    await ask.waitFor({ timeout: 4000 });
    assert.equal(await ask.locator('#askText').innerText(), '나만 보기로 바꾸면 지금까지 보낸 링크가 모두 닫혀요. 다시 공유하면 새 링크가 만들어져요.');
    await ask.locator('#askYes').click();
  }
}
async function checkRange(p, key, state) {
  await p.waitForFunction((name) => document.getElementById('treeOpen').textContent === name && document.getElementById('treeOpen').getAttribute('aria-busy') !== 'true', ranges[state], { timeout: 8000 });
  const got = await p.evaluate((k) => account.treeVisibility(k), key);
  assert.deepEqual([got.visibility, got.discover], [state === 'private' ? 'private' : 'public', state === 'public']);
  assert.equal(await p.locator('#ask').isVisible(), false);
}

test('#3213 공개 범위 여섯 방향: 실패하면 원래 상태, 성공하면 같은 주소와 목록을 세 방문자에게 확인한다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  // 전환 간에는 시험 서버의 시계만 옮긴다. 한 전환 안의 연속 요청과 실패 복구는 같은 시각에 센다.
  let clock = Date.now();
  const server = await startV5Server({ root: SITE, realFeed: true, checkDiscover: true, now: () => new Date(clock), handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b', 'subject-c': 'tester_c' } });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const owner = await device(browser, server.origin, { width: 390 });
  const { p } = owner;
  await p.route('**/*', (r) => new URL(r.request().url()).origin === server.origin ? r.continue() : r.abort());
  const key = await saveTree(owner, { name: '세 가지 공개 범위' });
  const ready = (tab) => tab.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up'), null, { timeout: 15000 });
  const path = '/v51/tree?t=' + encodeURIComponent(key);
  await owner.go(path);
  await ready(p);
  assert.equal(await p.locator('#treeOpen').getAttribute('aria-controls'), 'treeRanges');
  const follows = { productId: 'lovetree', followerSubjectId: 'subject-b', followeeSubjectId: 'subject-a' };
  server.followRepo.seed(follows);
  const sizes = [[390, 844], [844, 390], [768, 1024], [1366, 900]];
  const visitors = [];
  for (const as of ['subject-b', 'subject-c', '']) {
    const ctx = await browser.newContext({ locale: 'ko-KR', reducedMotion: 'reduce' });
    if (as) await ctx.request.get(server.origin + '/auth/login?as=' + as, { maxRedirects: 0 });
    const tab = await ctx.newPage();
    await tab.route('**/*', (r) => new URL(r.request().url()).origin === server.origin ? r.continue() : r.abort());
    const who = await ctx.request.get(server.origin + '/api/subject');
    assert.equal(as ? (await who.json()).subject : who.status(), as || 401);
    if (as) assert.equal(await server.followRepo.isFollowing({ ...follows, followerSubjectId: as }), as === 'subject-b');
    visitors.push(tab);
  }
  let from = 'private';
  let id;
  const retired = new Set();
  const matrix = new Set();
  const checked = new Set();
  const verify = async (state, screens = false) => {
    await checkRange(p, key, state);
    const rows = await server.shareRepo.list({ productId: 'lovetree', subjectId: 'subject-a', activeOnly: true });
    if (state === 'private') {
      assert.deepEqual(rows, [], '나만 보기에는 살아 있는 주소가 없다');
      if (!id) return;
      retired.add(id);
    } else {
      if (!id || retired.has(id)) id = rows[0].shareId;
      assert.ok(!retired.has(id), '새 주소가 거둔 주소와 다르다');
      assert.deepEqual(rows.map((r) => r.shareId), [id], from + ' → ' + state + ': 같은 주소');
    }
    server.communityRepo.seedShares(rows);
    for (const [idx, tab] of visitors.entries()) {
      const feed = await tab.request.get(server.origin + '/api/community/shares?limit=12');
      assert.equal(feed.status(), 200);
      assert.equal((await feed.json()).items.some((it) => it.shareId === id), state === 'public', state + ': 둘러보기');
      const { width, height } = p.viewportSize();
      await tab.setViewportSize({ width, height });
      for (const kind of ['shares', 'visits']) {
        const read = await tab.request.get(server.origin + '/api/public/' + kind + '/' + id);
        const body = await read.json();
        if (state !== 'private') {
          assert.equal(read.status(), 200);
          assert.equal(body.tree.id, id);
          assert.ok(body.tree.moments.length > 0);
        } else {
          assert.deepEqual([read.status(), body.error.code, 'tree' in body], [410, 'share_revoked', false]);
          if (screens) {
            const cell = [width, height, from, ['follower', 'member', 'guest'][idx], kind].join(':');
            assert.ok(!matrix.has(cell));
            matrix.add(cell);
            t.diagnostic('closed ' + cell);
          }
        }
      }
    }
    if (!screens || checked.has(state)) return;
    checked.add(state);
    await owner.go(path);
    await ready(p);
    await checkRange(p, key, state);
    assert.equal(await p.evaluate((k) => TreePage.tree.mine && TreePage.tree.key === k && TreePage.tree.moments.length > 0, key), true);
    for (const tab of visitors) {
      await tab.goto(server.origin + '/v51/tree?t=' + id);
      if (state === 'private') await tab.locator('#shareDead').waitFor({ state: 'visible' });
      else await ready(tab);
      for (const [width, height] of sizes) {
        await tab.setViewportSize({ width, height });
        const result = await tab.evaluate((id) => [innerWidth, innerHeight, TreePage.tree?.key === id, document.getElementById('shareDead').open,
          !!document.getElementById('treeOpen').getClientRects().length, document.body.innerText.includes('세 가지 공개 범위')], id);
        assert.deepEqual(result, [width, height, state !== 'private', state === 'private', false, state !== 'private'], width + ': ' + state);
      }
    }
    await openShare(p);
    for (const [width, height] of sizes) {
      await p.setViewportSize({ width, height });
      assert.equal(await p.locator('#shareRange').innerText(), ranges[state] + (state === 'link' ? ' · ' + hint : ''));
    }
    await p.locator('#share [data-shut]').click();
    await owner.go('/v51/space');
    const card = p.locator('#plots .plot[data-key="' + key + '"] .spVis');
    await card.waitFor();
    for (const [width, height] of sizes) {
      await p.setViewportSize({ width, height });
      assert.equal(await card.innerText(), ranges[state]);
      if (state === 'link') assert.equal(await card.getAttribute('title'), hint);
    }
    await owner.go(path);
    await ready(p);
    await checkRange(p, key, state);
  };
  const reject = async (to, mode, expected) => {
    const writes = [];
    let denied = 0;
    const failAt = to === 'private' || from === 'private' && to === 'link' ? 'visibility' : 'discover';
    const url = '**/api/trees/*/*';
    const deny = async (route) => {
      const req = route.request();
      const field = new URL(req.url()).pathname.split('/').at(-1);
      if (req.method() !== 'PUT' || !['discover', 'visibility'].includes(field)) return route.fallback();
      const value = req.postDataJSON()[field];
      writes.push([field, value]);
      if (to === 'private') assert.deepEqual(req.postDataJSON(), { visibility: 'private', closeLinks: true });
      if (!denied && field === failAt) {
        denied += 1;
        if (mode === 'lost') await route.fetch();
        return route.fulfill({ status: 500, json: { error: { code: 'server_error' } } });
      }
      return route.fallback();
    };
    await p.route(url, deny);
    await chooseRange(p, to);
    await verify(expected);
    await p.unroute(url, deny);
    assert.equal(denied, 1, from + ' → ' + to + ': ' + mode);
    if (to === 'private') {
      assert.deepEqual(writes, [['visibility', 'private']], '소개와 주소를 따로 쓰거나 다시 열지 않는다');
    }
    if (mode !== 'lost') assert.equal(await p.locator('#toast').textContent(), '다시 시도해 주세요');
  };
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height });
    await p.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));      // 창 크기가 바뀌면 열린 범위 칸을 닫는다. 그 신호가 지난 뒤에 연다
    const phone = !await p.locator('#treeOpen').isVisible();      // 휴대폰은 트리 메뉴 ⋯ 안에서 고른다
    const pocket = width <= 760;
    if (pocket) { await p.locator('#pkMore').press('Enter'); await p.locator('#momentMenu').getByRole('button', { name: ranges.private, exact: true }).press('Enter'); await p.waitForFunction(() => document.activeElement?.dataset.range === 'private'); } else if (phone) { await p.locator('#treeCare').press('Enter'); await p.locator('#care').getByRole('button', { name: ranges.private, exact: true }).press('Enter'); await p.waitForFunction(() => document.activeElement?.dataset.range === 'private'); } else await p.locator('#treeOpen').press('Enter');
    await p.keyboard.press('ArrowDown');
    assert.equal(await p.evaluate(() => document.activeElement.dataset.range), 'link');
    await p.keyboard.press('Escape');
    assert.equal(await p.evaluate(() => document.activeElement.id), pocket ? 'pkMore' : phone ? 'treeCare' : 'treeOpen');
    await checkRange(p, key, 'private');
    for (const to of directions) {
      clock += 60_001;
      await p.setViewportSize({ width, height });
      assert.deepEqual(await p.evaluate(() => [innerWidth, innerHeight]), [width, height]);
      await reject(to, 'once', from);
      await chooseRange(p, to);
      await verify(to, true);
      from = to;
    }
    clock += 60_001;
    await chooseRange(p, 'public');
    await verify('public');
    from = 'public';
    await tapOpen(p);
    await p.locator('#treeRanges [data-range=private]').click();
    await p.locator('#askNo').click();
    await verify('public');
    await reject('private', 'lost', 'private');
    from = 'private';
  }
  assert.equal(checked.size, 3);
  assert.equal(matrix.size, 48);
  // 응답 유실 뒤 다시 요청해도 옛 주소는 다시 쓰지 않는다.
  const repeated = await p.request.put(server.origin + '/api/trees/' + key + '/visibility', { data: { visibility: 'private', closeLinks: true } });
  assert.equal(repeated.status(), 200);
  assert.equal((await repeated.json()).closedLinks, 0);
  await installStubs(p);
  await openShare(p);
  await verify('private');
  await p.locator('#shareOpenNote').waitFor();
  await p.locator('#share [data-share=link]').click();
  await p.waitForFunction(() => Share.shareId && window.__copy?.includes('/t/' + Share.shareId));
  await verify('link');
  assert.equal(await p.evaluate(() => Share.shareId), id);
  for (const old of retired) {
    // 재공유 후 확인은 각 전환과 다른 시간대에 한다. 거둔 주소도 공개 읽기 횟수에 들어간다.
    clock += 60_001;
    for (const kind of ['shares', 'visits']) assert.equal((await fetch(server.origin + '/api/public/' + kind + '/' + old)).status, 410);
  }
  assert.deepEqual(owner.errors, []);
});

test('#3213 5.1 이전 요청에서 만든 링크도 표시하고, 나만 보기를 직접 선택할 때만 닫는다', { skip: REQUIRE ? false : skip, timeout: 60000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 390 });
  const { p } = dev;
  const key = await saveTree(dev, { name: '링크가 있는 트리' });
  const path = '/v51/tree?t=' + key;
  const url = server.origin + '/api/trees/' + key + '/visibility';
  const { shareId } = await server.publish({ treeId: key, discoverable: false });
  const old = await p.request.put(url, { data: { visibility: 'private' } });
  assert.equal(old.status(), 200);
  const link = server.origin + '/api/public/shares/' + shareId;
  await dev.go('/v51/space');
  const badge = p.locator('#plots .plot[data-key="' + key + '"] .spVis');
  await badge.waitFor({ timeout: 10000 });      // 맨 위 메뉴가 정해질 때까지(길어도 2초) 나의 공간의 아래는 자리만 잡고 보이지 않는다(space51.js 의 settle)
  assert.equal(await badge.innerText(), ranges.link);
  await dev.go(path);
  await p.waitForFunction(() => !document.getElementById('treeOpen').hidden && !!document.getElementById('treeOpen').textContent);
  assert.equal(await p.locator('#treeOpen').innerText(), ranges.link);
  await installStubs(p);
  await openShare(p);
  await p.locator('#shareRange').waitFor();
  assert.equal(await p.locator('#shareRange').innerText(), ranges.link + ' · ' + hint);
  await p.locator('#share [data-share=link]').click();
  await p.waitForFunction(id => window.__copy.includes(id), shareId);
  assert.deepEqual(await serverState(p, key), { visibility: 'private', active: 1 });
  assert.equal((await fetch(link)).status, 200);
  await p.locator('#share [data-shut]').click();
  await chooseRange(p, 'public');
  await checkRange(p, key, 'public');
  await chooseRange(p, 'link');
  await checkRange(p, key, 'link');
  assert.equal((await fetch(link)).status, 200);
  await chooseRange(p, 'private');
  await checkRange(p, key, 'private');
  assert.equal((await fetch(link)).status, 410);
  // 공개이지만 활성 주소가 없는 경우에는 묻지 않는다.
  assert.equal((await p.request.put(url, { data: { visibility: 'public' } })).status(), 200);
  await dev.go(path);
  await tapOpen(p);
  await p.locator('#treeRanges [data-range=private]').click();
  await checkRange(p, key, 'private');
  assert.deepEqual(dev.errors, []);
});
