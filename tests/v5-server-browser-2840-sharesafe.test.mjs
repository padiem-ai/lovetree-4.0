// #3135 화면 시험: 공유 창을 여는 것만으로는 공개·링크를 만들지 않는다 · 복사 막힘·저장 실패는 사실대로 ·
//  공유 취소 뒤 [나만 보기] 되돌리기 묻기 · 차단된 공유 링크는 한 가지 말 · 5.1 나의 공간 공개 상태.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, ROOT, SITE, REQUIRE, page, device, saveTree, VIDEO } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';

const installStubs = (p) => p.evaluate(() => {
  window.__copy = '';
  window.__blockCopy = false;
  window.__opened = [];
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async (text) => { if (window.__blockCopy) throw new Error('blocked'); window.__copy = String(text); } }
  });
  window.open = (url) => { window.__opened.push(String(url)); return null; };
});

const serverState = (p, key) => p.evaluate(async (k) => {
  const [vis, list] = await Promise.all([
    fetch('/api/trees/' + encodeURIComponent(k) + '/visibility').then((r) => r.json()),
    fetch('/api/shares').then((r) => r.json())
  ]);
  return { visibility: vis.visibility, active: (list.shares || []).filter((s) => s.treeId === k && s.status === 'active').length };
}, key);

async function waitState(p, key, want) {
  let last = null;
  for (let i = 0; i < 80; i += 1) {
    last = await serverState(p, key);
    if (last.visibility === want.visibility && last.active === want.active) return last;
    await p.waitForTimeout(100);
  }
  assert.fail('서버 상태가 기대와 다르다: ' + JSON.stringify(last) + ' want ' + JSON.stringify(want));
}

const openShare = async (p) => {
  await p.locator('#treeSend').click();
  await p.waitForFunction(() => {
    const d = document.getElementById('share');
    return d.open && !d.classList.contains('busy') && document.getElementById('sharePic').src.startsWith('data:');
  }, null, { timeout: 20000 });
};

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
    assert.match(lazy.note, /이 트리가 모두에게 보여요/);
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
    assert.equal(await p.locator('#treeOpen').textContent(), '모두에게 공개', width + ': 복사하면 공개');
    const sharedUrl = await p.evaluate(() => Share.url);

    // 3) 공유 취소: 되돌릴지 묻고 처음 고른 것은 되돌리기다.
    await p.locator('#shareMore [data-share=revoke]').click();
    await p.waitForFunction(() => document.getElementById('ask').open, null, { timeout: 10000 });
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
    assert.equal(retry.title, '볼 수 없는 트리예요. 잠시 뒤 다시 시도해 주세요.', width + ': 못 읽으면 열지 않는다');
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
    await p.waitForFunction(() => !document.getElementById('space').hidden && document.querySelectorAll('#plots .plot[data-key] .spVis').length >= 2, null, { timeout: 20000 });
    const badges = await p.evaluate(({ priv, pub }) => {
      const read = (key) => { const b = document.querySelector('#plots .plot[data-key="' + key + '"] .spVis'); return b ? { text: b.textContent, vis: b.dataset.vis } : null; };
      return { priv: read(priv), pub: read(pub), overflow: document.documentElement.scrollWidth - innerWidth };
    }, { priv, pub });
    assert.deepEqual(badges.priv, { text: '나만 보기', vis: 'private' }, width + ': 나만 보기 표시');
    assert.deepEqual(badges.pub, { text: '모두에게 공개', vis: 'public' }, width + ': 공개 표시');
    assert.ok(badges.overflow <= 1, width + ': 나의 공간 넘침 0 ' + badges.overflow);
    assert.deepEqual(writes, [], width + ': 나의 공간은 공개 상태를 바꾸지 않는다');
    assert.equal((await server.visibilityRepo.get({ productId: 'lovetree', subjectId: 'subject-a', treeId: priv })).visibility, 'private');
    assert.equal((await server.visibilityRepo.get({ productId: 'lovetree', subjectId: 'subject-a', treeId: pub })).visibility, 'public');
    // 책장 보기에도 같은 표시가 붙는다.
    await p.locator('#spBar button', { hasText: '책장' }).click();
    await p.waitForFunction(() => document.querySelectorAll('#spShelf .spBook[data-key] .spVis').length >= 2, null, { timeout: 10000 });
    const shelf = await p.evaluate(({ priv, pub }) => {
      const read = (key) => { const b = document.querySelector('#spShelf .spBook[data-key="' + key + '"] .spVis'); return b ? { text: b.textContent, vis: b.dataset.vis } : null; };
      return { priv: read(priv), pub: read(pub) };
    }, { priv, pub });
    assert.deepEqual(shelf, { priv: { text: '나만 보기', vis: 'private' }, pub: { text: '모두에게 공개', vis: 'public' } }, width + ': 책장에도 표시');
    // 공개 상태를 읽지 못하면 나만 보기라고 하지 않고 '모른다'고 한다.
    const down = (route) => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'unavailable', message: '잠시 뒤 다시 시도해 주세요.' } }) });
    const matchesVisibility = (url) => url.pathname === '/api/trees/visibility';
    await p.route(matchesVisibility, down);
    await dev.go('/v51/space');
    await p.waitForFunction(() => !document.getElementById('space').hidden && document.querySelectorAll('#plots .plot[data-key] .spVis').length >= 2, null, { timeout: 20000 });
    const unknown = await p.evaluate(({ priv, pub }) => {
      const read = (key) => { const b = document.querySelector('#plots .plot[data-key="' + key + '"] .spVis'); return b ? { text: b.textContent, vis: b.dataset.vis } : null; };
      return { priv: read(priv), pub: read(pub) };
    }, { priv, pub });
    assert.deepEqual(unknown, { priv: { text: '공개 상태 모른다', vis: 'unknown' }, pub: { text: '공개 상태 모른다', vis: 'unknown' } }, width + ': 못 읽으면 모른다');
    await p.unroute(matchesVisibility, down);
    assert.deepEqual(writes, [], width + ': 못 읽어도 공개 상태를 바꾸지 않는다');
    assert.deepEqual(dev.errors, [], width + ': 화면 오류 0');
    await dev.ctx.close();
  }
  server.visibilityRepo.set = baseSet;
});
