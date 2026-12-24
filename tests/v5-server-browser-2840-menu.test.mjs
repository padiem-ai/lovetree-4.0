// #3213 19 · 20 · 05 · 06 · 21 · 23: 내 메뉴 · 설정 · 종 · 공지사항 · 사용법 · 약관과 정책은 확정 디자인(v7.12)의 차례이고, 설정은 새로 고쳐도 남으며, 있던 기능은 전처럼 된다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, page, device, saveTree, auditHitOwners } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';

const OPT = { skip: REQUIRE ? false : skip, timeout: 120000 };
async function start(t) {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
}
const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 15000 });
const up = (p) => until(p, () => typeof Store === 'object' && document.documentElement.classList.contains('up'));
const go = async (dev, path = '/v51/') => { await dev.go(path); await up(dev.p); };
const open = async (p, ...to) => { await p.evaluate(() => Mine.open()); for (const k of to) await p.locator('#mine [data-to=' + k + ']').click(); };
const sw = (p, name) => p.locator('#mine .mnSw', { hasText: name });
const isOn = async (p, name) => (await sw(p, name).getAttribute('aria-pressed')) === 'true';

test('#3213 19 · 20 내 메뉴와 설정: 디자인의 차례, 화면 친구는 로고와 같은 값, 고른 것은 새로 고쳐도 남고 실제로 바뀐다', OPT, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 390 }), { p } = dev;
  await go(dev); await open(p);
  assert.deepEqual(await p.locator('#mine .mnLi span').allTextContents(), ['나를 팔로우한 러비', '내가 팔로우한 러비', '내 친구와 취향', '설정', '도움말', '나가기']);
  assert.equal(await p.locator('#mine', { hasText: /포인트|출석/ }).count(), 0, '포인트는 숨긴 채로 둔다');
  await p.locator('#mine .mnPals [data-id=laugh]').click();
  assert.deepEqual(await p.evaluate(() => [Brand.pin, Brand.now, localStorage.getItem('lt72.brandPin'), document.querySelector('#brandChoices [data-friend=laugh]').getAttribute('aria-pressed')]), ['laugh', 'laugh', 'laugh', 'true'], '로고 옆 고르기와 같은 값');
  await p.locator('#mine .mnPals [data-id=laugh]').click(); assert.equal(await p.evaluate(() => Brand.pin), '', '다시 누르면 계속 바뀐다');
  await p.locator('#mine [data-to=set]').click();
  assert.deepEqual(await p.locator('#mine .mnG').allTextContents(), ['공개 범위', '재생', '알림', '안전', '도움말', '그 밖에']);
  assert.deepEqual(await p.locator('#mine .mnSw span').allTextContents(), ['이어 보기', '흐르는 댓글', '만지는 소리', '영상 소리', '안내 리모네가 돌아다니게', '구석에 AI 친구 두기', '댓글', '마음', '퍼감', '팔로우'], '기능이 없는 스위치는 두지 않는다');
  assert.equal(await p.locator('#mine .mnPick', { hasText: '새 트리' }).locator('[aria-pressed=true]').textContent(), '나만 보기', '처음 값');
  const flips = ['이어 보기', '흐르는 댓글', '영상 소리', '안내 리모네가 돌아다니게', '마음'], was = {};
  for (const n of flips) { was[n] = await isOn(p, n); await sw(p, n).click(); assert.equal(await isOn(p, n), !was[n], n); }
  assert.deepEqual(await p.evaluate(() => [document.documentElement.dataset.flow, Volume.now, Limo51.resting(), Pal51.resting]), ['off', 0, true, true], '바로 바뀐다');
  await go(dev); await open(p, 'set'); for (const n of flips) assert.equal(await isOn(p, n), !was[n], n + ': 새로 고쳐도 남는다');
  // 사용법 다시 보기: 본 안내의 표시만 걷고 쉬게 한 것은 그대로다
  await p.evaluate(() => { localStorage.setItem('lt72.how.tree', '1'); localStorage.setItem('lt72.tip.feel', '1'); }); await p.locator('#mine .mnAgain').click(); assert.match(await p.locator('#mine .mnAgain').innerText(), /켰어요/);
  assert.deepEqual(await p.evaluate(() => ['how.tree', 'tip.feel', 'pal2.rest'].map((k) => localStorage.getItem('lt72.' + k))), [null, null, '1']);
  await sw(p, '영상 소리').click(); assert.equal(await p.evaluate(() => Volume.now), 100, '끄기 전 크기로 돌아온다');
  await p.locator('#mine .mnX').click();
  // 트리를 보는 중에 바꾸면 그 화면의 이어 보기도 바로 바뀐다
  const key = await saveTree(dev); assert.equal((await p.evaluate((k) => account.treeVisibility(k), key)).visibility, 'private', '나만 보기로 시작한다');
  await go(dev, '/v51/tree?t=' + key); await until(p, () => !!TreePage.tree); assert.equal(await p.evaluate(() => localStorage.getItem('lt72.auto')), '0');
  const loop = await p.locator('#seeLoop').getAttribute('aria-pressed'); await open(p, 'set'); await sw(p, '이어 보기').click(); assert.notEqual(await p.locator('#seeLoop').getAttribute('aria-pressed'), loop); assert.equal(await p.evaluate(() => localStorage.getItem('lt72.auto')), '1');
  // 새 트리를 모두로 두면 그 뒤에 심은 트리만 공개된다. 놀이 결과와 전에 심은 트리는 그대로다.
  await p.locator('#mine .mnPick', { hasText: '새 트리' }).getByRole('button', { name: '모두' }).click(); await go(dev);
  const next = await saveTree(dev, { name: '공개로 심은 트리' }); assert.deepEqual(await p.evaluate((ks) => Promise.all(ks.map(async (k) => (await account.treeVisibility(k)).visibility)), [key, next]), ['private', 'public']);
  // /v5/ 에서 심은 트리는 이 설정을 따르지 않는다
  await dev.go('/v5/'); await up(p); const five = await saveTree(dev, { name: '5 에서 심은 트리' }); assert.equal((await p.evaluate((k) => account.treeVisibility(k), five)).visibility, 'private', '/v5/ 는 전과 같다');
  assert.deepEqual(dev.errors, []);
});

test('#3213 05 · 06 종: 나에게 · 팔로우 · 공지사항, 팔로우 소식이 나오고 같은 순간의 마음은 한 줄, 새 표시는 닫을 때까지, 끈 종류는 빠진다', OPT, async (t) => {
  const { server, browser } = await start(t), a = await device(browser, server.origin, { width: 390 }), b = await device(browser, server.origin, { width: 390, as: 'subject-b' }), { p } = a;
  await go(a); const key = await saveTree(a), first = await p.evaluate(() => Store.load().then(() => Store.trees[0].moments[0].momentKey)), shareId = 'shareN' + 'N'.repeat(18);
  await server.publish({ subjectId: 'subject-a', treeId: key, shareId });
  await go(b); const theirs = await saveTree(b, { name: '<b>친구의</b> 새 트리' }); await server.publish({ subjectId: 'subject-b', treeId: theirs, shareId: 'shareF' + 'F'.repeat(18) });
  await b.p.evaluate(async ([s, m]) => { await account.follow('tester_a', true); await account.like(s, m, true); }, [shareId, first]);
  await p.evaluate(() => account.follow('tester_b', true)); await go(a);
  await until(p, () => document.getElementById('bellCount').textContent === '2');
  const bell = p.locator('#homeTop #bell'), pop = p.locator('#bellPop'); await bell.click();
  await until(p, () => document.querySelectorAll('#bellPop .news.new').length === 2);
  assert.deepEqual(await pop.locator('.bellTabs button').allTextContents(), ['나에게', '팔로우', '공지사항']);
  assert.ok((await pop.locator('.news b').allTextContents()).includes('tester_b님이 나를 팔로우해요'), '팔로우 소식');
  assert.deepEqual([await p.locator('#bellCount').isVisible(), await pop.locator('.plain').textContent(), await pop.locator('footer button').count()], [false, '모두 읽음', 2], '수는 바로 사라지고 새 표시는 남는다');
  await p.evaluate(() => News.look()); await p.waitForTimeout(300); assert.equal(await pop.locator('.news.new').count(), 2, '열어 둔 동안 다시 읽어도 남는다');
  await pop.locator('.bellTabs button').nth(1).click(); await pop.locator('.story').waitFor();
  assert.deepEqual([await pop.locator('.story b').textContent(), await pop.locator('.story b b').count(), await pop.locator('footer').count()], ['‘<b>친구의</b> 새 트리’ 새 트리를 심었어요', 0, 0], '회원이 쓴 글은 글로만, 바로 · 하루 한 번은 나에게 칸에만');
  assert.deepEqual(await pop.evaluate((d) => { const row = d.querySelector('.story').getBoundingClientRect(), pic = d.querySelector('.storyPic').getBoundingClientRect(); return [d.scrollWidth - d.clientWidth, Math.round(pic.width), row.height < 110, d.querySelector('.story small').textContent]; }), [0, 76, true, 'tester_b'], '그림은 줄 안에 작게');
  await pop.locator('.bellTabs button').nth(2).click(); assert.ok(await pop.locator('.mnRow').count() > 5); await p.keyboard.press('Escape'); await bell.click(); await until(p, () => document.querySelectorAll('#bellPop .news').length === 2); assert.deepEqual([await pop.locator('.news.new').count(), await pop.locator('.plain').count(), await pop.locator('.bellTabs .dot').count()], [0, 0, 0], '닫으면 읽은 것이 되고, 본 공지의 점도 사라진다');
  // 같은 순간의 마음은 한 줄(서버는 날마다 한 줄을 준다)
  await p.keyboard.press('Escape');
  await p.route('**/api/community/my-news', (r) => r.fulfill({ json: { lines: [['l1', '2026-12-24'], ['l2', '2026-12-23']].map(([id, d]) => ({ id, kind: 'heart', treeId: key, momentId: first, count: 2, actorHandles: ['tester_b'], lastAt: d + 'T03:00:00Z' })), lastReadAt: null } }));
  await bell.click(); await until(p, () => /4명이/.test(document.querySelector('#bellPop .news b')?.textContent)); assert.equal(await pop.locator('.news').count(), 1); await p.keyboard.press('Escape');
  await p.unroute('**/api/community/my-news');
  await open(p, 'set'); await sw(p, '마음').click(); await p.locator('#mine .mnX').click(); await bell.click(); await until(p, () => document.querySelectorAll('#bellPop .news').length === 1); assert.match(await pop.locator('.news b').textContent(), /팔로우해요/, '끈 종류는 나오지 않는다'); await p.keyboard.press('Escape');
  // 5 의 종은 전과 같다: 팔로우 소식이 없다
  await a.go('/v5/'); await up(p); assert.deepEqual((await p.evaluate(() => account.news())).map((n) => [n.kind, 'nth' in n, 'many' in n]), [['like', false, false]], '/v5/ 의 소식 모양은 그대로');
  assert.deepEqual([a.errors, b.errors], [[], []]);
});

test('#3213 20-5 · 20-7 · 19-4 보낸 링크는 트리와 책이 한 곳에 있고 없애면 더 못 본다, 차단과 풀기, 팔로우 두 목록', OPT, async (t) => {
  const { server, browser } = await start(t), a = await device(browser, server.origin, { width: 390 }), { p } = a;
  await go(a); const key = await saveTree(a), shareId = 'shareS' + 'S'.repeat(18); await server.publish({ subjectId: 'subject-a', treeId: key, shareId });
  const bookId = await p.evaluate(async (treeId) => { const r = await fetch('/api/v5/story-books', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ treeId }) }), x = await r.json(); return x.bookId || x.book?.bookId || JSON.stringify(x); }, key);
  await go(a); await open(p, 'set', 'sent'); await p.locator('#mnSent .mnSentLine').nth(1).waitFor();
  assert.deepEqual((await p.locator('#mnSent small').allTextContents()).map((x) => /이야기책/.test(x)).sort(), [false, true], '트리와 이야기책');
  assert.match(await p.locator('#mine .sfHint').textContent(), /링크를 없애면.*메모를 담은 링크는/);
  for (const id of [bookId, shareId]) { const row = p.locator('#mnSent [data-share="' + id + '"]'); assert.equal(await row.locator('button.line').textContent(), '링크 없애기'); await row.locator('button.line').click(); await until(p, (id) => document.querySelector('#mnSent [data-share="' + id + '"] button.line').textContent === '없앴어요', id); }
  assert.deepEqual(await p.evaluate(async ([s, b]) => [(await fetch('/api/public/shares/' + s)).status, (await fetch('/api/v5/story-books').then((r) => r.json())).books.some((x) => x.bookId === b)], [shareId, bookId]), [410, false], '서버에서도 없다');
  await p.locator('#mine .mnBack').click(); await p.locator('#mine [data-to=sent]').click(); await until(p, () => document.querySelector('#mnSent').textContent === '아직 없어요');
  await p.route('**/api/v5/story-books', (r) => r.abort()); await p.evaluate(() => Mine.go('sent')); await p.locator('#mnSent', { hasText: '목록을 불러오지 못했어요' }).waitFor(); await p.unroute('**/api/v5/story-books');
  // 차단과 풀기
  const b = await device(browser, server.origin, { width: 390, as: 'subject-b' }); await go(b); await server.publish({ subjectId: 'subject-b', treeId: await saveTree(b, { name: '친구의 트리' }), shareId: 'shareB' + 'B'.repeat(18) });
  assert.ok(await p.evaluate(() => fetch('/api/community/people/tester_b/block', { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': 'menu-block-1' }, body: '{}' }).then((r) => r.ok || r.status)) === true, '차단'); await p.evaluate(() => Mine.go('blocks'));
  const line = p.locator('#safeBlocks .sfLine'); await line.waitFor(); assert.match(await line.innerText(), /tester_b/); assert.equal(await p.locator('#mine .sfHint').textContent(), '서로의 트리와 댓글이 안 보여요. 상대에게는 알리지 않아요.');
  await line.getByRole('button', { name: '차단 풀기' }).click(); await until(p, () => /차단한 러비가 없어요/.test(document.getElementById('safeBlocks').textContent));
  // 팔로우: 내가 → 풀기, 나를 → 바로 팔로우
  await p.evaluate(() => account.follow('tester_b', true)); await p.locator('#mine .mnX').click(); await open(p); await until(p, () => document.querySelector('#mine [data-to=follow] em').textContent === '1');
  assert.equal(await p.locator('#mine [data-to=fans] em').textContent(), '', '공개한 트리가 없으면 수를 지어내지 않는다');
  await p.locator('#mine [data-to=follow]').click(); await p.locator('#mine .mnRow', { hasText: 'tester_b' }).waitFor();
  await server.publish({ subjectId: 'subject-a', treeId: key, shareId: 'shareR' + 'R'.repeat(18) });
  await b.p.evaluate(() => account.follow('tester_a', true));
  await go(a); await p.evaluate(() => account.follow('tester_b', false)); await open(p); await until(p, () => document.querySelector('#mine [data-to=fans] em').textContent === '1'); await p.locator('#mine [data-to=fans]').click();
  const fan = p.locator('#mine .sfLine', { hasText: 'tester_b' }).locator('button.small'); assert.equal(await fan.textContent(), '팔로우'); await fan.click(); await until(p, () => document.querySelector('#mine .sfLine button.small').textContent === '팔로우 중'); assert.deepEqual((await p.evaluate(() => account.follows())).map((f) => f.who), ['tester_b']);
  // 나머지 화면: 가장 좁은 화면과 넓은 화면, 긴 말에서도 넘치지 않고 누름 칸이 44
  for (const lang of ['ko', 'es']) for (const [width, height] of [[360, 640], [1366, 768]]) {
    await p.setViewportSize({ width, height }); await go(a, '/v51/?lang=' + lang);
    for (const at of ['blocks', 'sent', 'fans', 'follow', 'help', 'policy', 'notice']) {
      await p.evaluate((k) => Mine.open(k), at); await until(p, () => !document.querySelector('#mine .mnBody').textContent.includes('…')); await p.evaluate(() => Promise.all(document.getElementById('mine').getAnimations().map((x) => x.finished)));
      const hit = await p.evaluate(auditHitOwners, { within: '#mine' }), over = await p.evaluate(() => { const d = document.getElementById('mine'); return [document.documentElement.scrollWidth - innerWidth, d.scrollWidth - d.clientWidth]; });
      assert.deepEqual([hit.misses, hit.small, hit.overlaps, over], [[], [], [], [0, 0]], lang + ' ' + width + ' ' + at);
    }
  }
  assert.deepEqual(b.errors, []); assert.deepEqual(a.errors.filter((e) => !/404|Failed to load|ERR_FAILED/.test(e)), []);
});

test('#3213 21 · 23 손님도 도움말 · 공지사항 · 사용법 · 약관과 정책을 보고, 문의는 있는 의견 창을 연다. 초안 글은 없다', OPT, async (t) => {
  const { server, browser } = await start(t), g = await page(browser, server.origin, { width: 390 }), { p } = g;
  await go(g); await p.evaluate(() => Mine.open('help'));
  assert.deepEqual(await p.locator('#mine .mnLi span').allTextContents(), ['손가락으로 보기', '사용법', '공지사항', '문의', '약관과 정책']);
  await p.locator('#mine [data-to=notice]').click(); assert.equal(await p.locator('#mine h2').textContent(), '공지사항');
  assert.doesNotMatch(await p.locator('#mine').innerText(), /뮤비|통계|종이|초안|4\.1\.\d/, '없는 기능의 소식과 4.1 의 소식은 없다');
  await p.locator('#mine button.mnRow').first().click(); assert.equal(await p.locator('#mine h2').textContent(), '사용법', '소식을 누르면 그 사용법으로');
  await p.locator('#mine .mnBack').click(); await p.locator('#mine [data-to=policy]').click();
  assert.deepEqual(await p.locator('#mine .mnLi span').allTextContents(), ['이용약관', '개인정보 처리방침', '문의']); assert.doesNotMatch(await p.locator('#mine').innerText(), /초안|14세|저작권/);
  await p.locator('#mine [data-ask]').click(); await p.locator('#myFeedback[open]').waitFor(); assert.equal(await p.evaluate(() => Mine.on), false);
  assert.deepEqual(g.errors, []);
});
