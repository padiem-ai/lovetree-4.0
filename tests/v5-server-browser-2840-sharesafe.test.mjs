// #3135 화면 시험: 공유 창을 여는 것만으로는 공개·링크를 만들지 않는다 · 복사 막힘·저장 실패는 사실대로 ·
//  공유 취소 뒤 [나만 보기] 되돌리기 묻기 · 차단된 공유 링크는 한 가지 말 · 5.1 나의 공간 공개 상태.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, ROOT, SITE, REQUIRE, page, device, saveTree, VIDEO, auditHitOwners } from './helpers/v5-server-2840.mjs';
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

// 5.1 의 [공유 취소]: 먼저 묻고, 그러겠다고 한 뒤에 거둔다(#3209)
const cutShare = async (p) => { await p.locator('#shareMore [data-share=revoke]').click(); await p.waitForFunction(() => document.getElementById('ask').open && /공유를 취소할까요/.test(document.getElementById('askText').textContent), null, { timeout: 10000 }); await p.locator('#askYes').click(); };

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
    assert.deepEqual(badges.priv, { lock: '나만 보기', text: '', vis: 'private' }, width + ': 나만 보는 트리는 이름 앞에 자물쇠');
    assert.deepEqual(badges.pub, { lock: '', text: '', vis: 'public' }, width + ': 공개인 트리에는 표시가 없다');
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

test('#3213 공유 창과 받은 링크: 차례는 그림 · 글 · 메모 한 줄 · 앱이고, 그림은 영상 사진과 보드 글 없이 모양대로 그리며, 받은 트리는 소리 없이 돌고 누구의 메모인지 적는다(390·1366)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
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
    // 받은 사람: 처음부터 소리 없이 돌고 [소리 켜기]가 있다. 움직임 줄이기와 내 트리에서는 멈춘 그림이다
    const b = await device(browser, server.origin, { width, as: 'subject-b' }), q = b.p, up = () => q.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 }), tab = () => q.locator('#say [data-strip=memo]').innerText();
    await b.go(plain); await up(); await q.waitForTimeout(500); assert.equal(await q.evaluate(() => TreePage.playing), false, width + ' 움직임 줄이기'); assert.equal(await tab(), '메모');
    await q.emulateMedia({ reducedMotion: 'no-preference' }); await b.go('/v51/'); await b.go(memo); await up(); await q.waitForFunction(() => TreePage.playing, null, { timeout: 10000 });
    assert.equal(await q.locator('#seeSound').innerText(), '소리 켜기'); assert.equal(await tab(), 'tester…의 메모'); await q.locator('#seeSound').click();
    // 넓은 화면은 트는 동안 [소리 끄기]가 남는다(확정 디자인 v7.12)
    assert.deepEqual([await q.locator('#seeSound').isVisible() && await q.locator('#seeSound').innerText(), await q.evaluate(() => TreePage.playing)], [width > 760 ? '소리 끄기' : false, true]);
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
