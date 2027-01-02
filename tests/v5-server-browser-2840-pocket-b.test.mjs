// 러브트리 5.1 휴대폰 트리 화면(디자인 11판) 두 번째 — 있던 일의 새 자리 · 댓글 · 눕힌 화면 · 큰 지도 · 여섯 언어. 묶음의 시간 때문에 둘로 나누었다(#3213)
import test from 'node:test';
import assert from 'node:assert/strict';
import { LANGS5, page, Down } from './helpers/v5-server-2840.mjs';
import { clean51 } from './helpers/v5-server-2840-tree.mjs';
import { POCKET_MOMENTS, until, pocketSave, pocketOpen, pocketPlay, settled, rects, markFilm, sameFilm, KEPT, opts, start, phone, bar, near, one } from './helpers/v51-pocket.mjs';
Down.show = true;      // 이 파일은 화면에서 내린 단추의 기능을 본다(코드는 그대로 있다)

test('11판 휴대폰: 있던 일이 모두 새 자리에 있다 — 내 트리의 ⋯ · 남의 트리 · 서른 순간이 넘는 트리', opts(180000), async (t) => {
  const { server, browser } = await start(t), dev = await phone(browser, server), { p } = dev, key = await pocketSave(p, POCKET_MOMENTS(40, { k: 'many' })); await pocketOpen(dev, key);
  await p.locator('#pkMore').click(); const menu = p.locator('#momentMenu'); await menu.waitFor(); const rows = (await menu.innerText()).replace(/\s+/g, ' ');
  for (const s of ['언제 · 누구', '원본', '다른 트리로 옮기기', '지우기', '이야기책', '나만 보기', '트리 고치기']) assert.ok(rows.includes(s), '⋯ 안에 ' + s + ': ' + rows); await clean51(dev, '⋯', '#momentMenu');
  await menu.getByRole('button', { name: /^나만 보기/ }).click(); await p.locator('#treeRanges').waitFor(); await p.keyboard.press('Escape');
  await p.locator('#pkMore').click(); await menu.getByRole('button', { name: /^이야기책/ }).click(); await until(p, () => !!document.querySelector('dialog[open]')); await p.keyboard.press('Escape'); await pocketOpen(dev, key);
  assert.equal(await p.locator('#treeSend').isVisible(), true, '공유는 머리줄'); assert.equal(await p.locator('#pkPack').innerText().then((s) => s.replace(/\s+/g, '')), '1/2'); await p.locator('#pkPack [data-k=next]').click(); await until(p, () => TreePage.at === 30); assert.equal(await p.locator('#pkFilm .pfOne[aria-pressed=true]').innerText(), '31');
  await p.locator('#pkPack button').nth(1).click(); assert.equal(await p.locator('#pkFeelBox.packs nav button').count(), 2); await p.locator('#pkFeelBox.packs nav button').first().click(); await until(p, () => TreePage.at === 0);
  const shareId = 'sharepocket1100000000'; await server.publish({ subjectId: 'subject-a', treeId: key, shareId });
  const other = await phone(browser, server, [390, 844], 'subject-b'), q = other.p; await q.emulateMedia({ reducedMotion: 'no-preference' }); await pocketOpen(other, shareId); await q.waitForTimeout(3200); assert.equal(await q.evaluate(() => TreePage.playing), false, '남의 트리는 처음에 기다린다'); await pocketPlay(q);
  assert.deepEqual(await bar(q), ['like', 'talk', 'shape', 'prev', 'next', 'sound', 'full', 'shut'], '남의 트리의 단추'); await one(q, '누르고 다가간 첫 순간'); assert.equal(await q.evaluate(() => window.__yt.players.filter((x) => !x.destroyed).every((x) => x.opts.playerVars.mute === 0)), true, '누르면 소리와 함께');
  await q.locator('#pkBar [data-k=like]').click(); await until(q, () => TreePage.now.liked === true); await q.locator('#pkMore').click(); const om = (await q.locator('#momentMenu').innerText()).replace(/\s+/g, ' '); for (const s of ['신고', '원본']) assert.ok(om.includes(s), '남의 트리 ⋯ 안에 ' + s + ': ' + om); await q.keyboard.press('Escape');
  await q.locator('#pkTake').click(); await until(q, () => Planting.on);
  const guest = await page(browser, server.origin, { width: 390 }); await pocketOpen(guest, shareId); assert.ok(await guest.p.locator('#pkTake').isVisible());
  assert.deepEqual([...dev.errors, ...other.errors, ...guest.errors], []);
});

test('11판 휴대폰: 댓글 — 안 보기 · 쌓이게 · 흐르게 · 전체 보기, 쓰면 바로 올라오고 신고와 차단이 그 줄에 있다', opts(120000), async (t) => {
  const { server, browser } = await start(t), dev = await phone(browser, server), key = await pocketSave(dev.p, POCKET_MOMENTS(3)), shareId = 'sharepocket1100000001'; await server.publish({ subjectId: 'subject-a', treeId: key, shareId });
  const other = await phone(browser, server, [390, 844], 'subject-b'), q = other.p; await pocketOpen(other, shareId); await pocketPlay(q);
  await q.locator('#pkBar [data-k=talk]').click(); assert.deepEqual(await q.locator('#pkPop button').evaluateAll((l) => l.map((e) => e.dataset.k)), ['off', 'chat', 'line', 'all', 'open']); await clean51(other, '댓글 고르기', '#pkPop'); await q.locator('#pkPop [data-k=open]').click();
  assert.equal(await q.locator('#pkNote').isVisible(), false, '남의 트리에는 속마음 칸이 없다'); await q.locator('#sayText').fill('여기 진짜 좋다'); await q.locator('#say .yes').click(); await q.locator('#sidePanel .talks', { hasText: '여기 진짜 좋다' }).waitFor(); await one(q, '댓글 화면');
  await q.locator('#pkShut').click(); await settled(q); await q.locator('#pkFeed .pcSay', { hasText: '여기 진짜 좋다' }).waitFor(); await one(q, '흐르는 댓글');
  await q.locator('#pkBar [data-k=talk]').click(); await q.locator('#pkPop [data-k=off]').click(); await until(q, () => document.getElementById('pkFeed').hidden);
  const { p } = dev; await pocketOpen(dev, key); await p.locator('#pkBar [data-k=talk]').click(); await p.locator('#pkPop [data-k=open]').click(); const row = p.locator('#sidePanel .talks li', { hasText: '여기 진짜 좋다' }); await row.waitFor(); await row.locator('.sfDots').click(); const said = await p.evaluate(() => document.body.innerText); assert.ok(/신고/.test(said) && /차단/.test(said), '받은 댓글을 신고하고 차단할 수 있다');
  assert.deepEqual([...dev.errors, ...other.errors], []);
});

test('11판 눕힌 휴대폰: 왼쪽 영상 · 오른쪽 모양, 세로 영상도 200×200 이상(844×390 · 667×375 · 740×360)', opts(150000), async (t) => {
  const { server, browser } = await start(t);
  for (const [w, h] of [[844, 390], [740, 360], [667, 375]]) {
    const dev = await phone(browser, server, [w, h]), { p } = dev;
    for (const tall of [false, true]) {
      const say = w + 'x' + h + (tall ? ' 세로' : ' 가로'); await dev.go('/v51/tree?t=' + await pocketSave(p, POCKET_MOMENTS(8, { tall, k: tall ? 'lt' : 'lf' }))); await until(p, () => typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('treePage').classList.contains('pkLie'));
      await p.evaluate(() => TreePage.play(TreePage.now.momentKey)); await until(p, () => TreePage.playing); await one(p, say); const r = await rects(p, ['#seeStage', '#seeTree', '#treeShape', '#pkTabs', '#treeTop']);
      if (w === 844) { near(r['#seeStage'], [14, 48, 418, 240], 2, say + ' 영상'); near(r['#seeTree'], [444, 48, 387, 334], 2, say + ' 모양 칸'); near(r['#treeShape'], [450, 94, 375, 282], 3, say + ' 모양'); }
      assert.ok(r['#seeStage'][0] + r['#seeStage'][2] <= r['#seeTree'][0], say + ': 나란히'); for (const q of ['#treeTop', '#see', '#seeTop']) await clean51(dev, say + ' ' + q, q);
      assert.equal(await markFilm(p), 1); await p.locator('#pkTabs [data-k=memo]').click(); await p.locator('#pkNote').waitFor(); await one(p, say + ' 속마음'); assert.deepEqual(await sameFilm(p), KEPT, say + ': 탭을 바꿔도 이어진다');
    }
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('11판 휴대폰: 큰 지도의 느낌 줄은 넓은 화면과 한 벌이다', opts(90000), async (t) => {
  const { server, browser } = await start(t), dev = await phone(browser, server), { p } = dev; await pocketOpen(dev, await pocketSave(p, POCKET_MOMENTS(8)));
  await p.locator('#treeShape').locator('.core').click(); await p.locator('#mapAll').waitFor(); assert.equal(await p.locator('#mapAll .feelBar').count(), 1); assert.deepEqual([await p.locator('#mapAll .mapFeels').count(), await p.locator('#mapAll .feelBar .ordGo').isVisible()], [0, true]);
  assert.match((await p.locator('#mapAll .feelBar').innerText()).replace(/\s+/g, ' '), /모두 8 설렘 2 웃음 2/); await clean51(dev, '큰 지도', '#mapAll .mapFoot'); assert.deepEqual(dev.errors, []);
});

test('11판 휴대폰: 여섯 언어에서 아래 줄과 머리줄의 글이 잘리지 않는다(320 · 360)', opts(180000), async (t) => {
  const { server, browser } = await start(t), dev = await phone(browser, server, [360, 640]), { p } = dev, key = await pocketSave(p, POCKET_MOMENTS(40, { k: 'lang' }));
  for (const lang of LANGS5) for (const w of [360, 320]) {
    await p.setViewportSize({ width: w, height: 640 }); await dev.go('/v51/tree?t=' + key + '&lang=' + lang); await until(p, () => typeof TreePage === 'object' && !!TreePage.tree && !!document.querySelector('#pkBar')?.getClientRects().length);
    const cut = () => p.evaluate(() => [...document.querySelectorAll('#pkBar b,#pkFilm b,#pkTake,#treeSend,.pcBack,.pcFeel')].filter((e) => e.getClientRects().length && (() => { const g = document.createRange(); g.selectNodeContents(e); const a = g.getBoundingClientRect(), b = e.getBoundingClientRect(); return a.width > 0 && (a.left < b.left - 1 || a.right > b.right + 1) || b.right > innerWidth; })()).map((e) => (e.parentElement.dataset.k || e.className || e.id) + ':' + e.textContent)); assert.deepEqual(await cut(), [], lang + ' ' + w);
    await pocketPlay(p); assert.deepEqual(await cut(), [], lang + ' ' + w + ' 이야기'); if (lang !== 'ko') assert.equal(await p.evaluate(() => /[가-힣]/.test([...document.querySelectorAll('#pkBar,#pkFilm,.pcBack')].map((e) => e.innerText).join(''))), false, lang + ': 한글이 남지 않는다');
  }
  assert.deepEqual(dev.errors, []);
});

test('11판 휴대폰: 그림책은 한 장에서 틀고, 넘기면 이어서 나오며, 이 트리 전체의 댓글과 쓰던 댓글 · 보는 순서가 남는다', opts(120000), async (t) => {
  const { server, browser } = await start(t), own = await phone(browser, server), key = await pocketSave(own.p, POCKET_MOMENTS(5), 'book'), sid = 'share' + 'B'.repeat(20); await server.publish({ subjectId: 'subject-a', treeId: key, shareId: sid });
  await server.communityRepo.createMomentComment({ productId: 'lovetree', shareId: sid, commentId: 'said-one', subjectId: 'subject-a', clientKey: 'said-one', body: '이 순간의 댓글', momentId: 'pocket-00001', targetKind: 'moment' });
  await server.communityRepo.createComment({ productId: 'lovetree', shareId: sid, commentId: 'said-tree', subjectId: 'subject-a', clientKey: 'said-tree', body: '트리의 댓글', targetKind: 'tree' });
  const dev = await phone(browser, server, [390, 844], 'subject-b'), { p } = dev; await dev.go('/v51/tree?t=' + sid); await until(p, () => !!TreePage.tree && !!document.querySelector('#pkBar')?.getClientRects().length && !!document.getElementById('treeShape').lime?.el.querySelector('.volume'));
  const page = (i) => until(p, (i) => TreePage.at === i && document.getElementById('treeShape').lime.el.querySelector('.scNo')?.textContent === String(i+1), i), book = (s) => p.locator('#treeShape').locator(s);await book('.ph11 .scr').waitFor();
  if (await p.evaluate(() => TreePage.playing)) { await p.locator('#pkBar [data-k=shut]').click(); await until(p, () => !TreePage.playing); }
  await book('.scCurl').click(); await page(1); await p.locator('#pkBar [data-k=go]').click(); await until(p, () => TreePage.playing && document.getElementById('pkCard').getBoundingClientRect().width > 199); await p.waitForTimeout(300); await one(p, '그림책'); await book('.scCurl').click(); await page(2); await until(p, () => { const f = document.querySelector('#pkCard iframe'); return TreePage.playing && f?.checkVisibility({ visibilityProperty: true }) && f.getBoundingClientRect().width >= 200; }); await one(p, '넘긴 그림책'); await p.locator('#pkBar [data-k=shut]').click(); await until(p, () => !TreePage.playing); await p.evaluate(() => TreePage.show(TreePage.tree.moments[0].momentKey)); await page(0); await p.locator('#pkBar [data-k=go]').click(); await until(p, () => TreePage.playing && !!document.querySelector('#pkCard iframe')?.checkVisibility({ visibilityProperty: true }));
  // 댓글: [이 순간]과 [이 트리 전체]. 쓰던 댓글은 닫고 같은 순간을 틀어도 남는다
  await p.locator('#pkBar [data-k=talk]').click(); await p.locator('#pkPop [data-k=open]').click(); await p.locator('#sidePanel [data-comment-id=said-one]').waitFor(); assert.equal(await p.locator('#sidePanel [data-comment-id=said-tree]').count(), 0);
  await p.locator('#sidePanel [data-chip=all]').click(); await p.locator('#sidePanel [data-comment-id=said-tree]').waitFor(); assert.equal(await p.locator('#sidePanel [data-chip=all]').getAttribute('aria-pressed'), 'true');
  await p.locator('#sayText').fill('쓰던 댓글'); await p.locator('#sayText').blur(); await p.locator('#pkShut').click(); await until(p, () => !document.getElementById('treePage').classList.contains('pocket')); await p.locator('#pkBar [data-k=shut]').click(); await p.locator('#pkBar [data-k=go]').click(); await until(p, () => TreePage.playing); assert.equal(await p.locator('#sayText').inputValue(), '쓰던 댓글');
  // 보는 순서는 ⋯ 안에 있다
  await p.locator('#pkMore').click(); await p.locator('#momentMenu').getByRole('button', { name: /^보는 순서/ }).click(); await p.locator('.odMenu button', { hasText: '느낌끼리' }).click(); await until(p, () => Order51.way(TreePage.tree) === 'feel'); assert.equal(await p.locator('.odMenu').count(), 0);
  assert.deepEqual(dev.errors, []);
});

test('11판 휴대폰: 화면을 돌리거나 폭이 760 을 넘나들어도 보던 영상이 끊기지 않고, 떠나면 재생기가 남지 않는다', opts(90000), async (t) => {
  const { server, browser } = await start(t), dev = await phone(browser, server), { p } = dev; await pocketOpen(dev, await pocketSave(p, POCKET_MOMENTS(5).map((m) => ({ ...m, end: 90 }))));
  await pocketPlay(p); assert.equal(await markFilm(p), 1);
  for (const [w, h] of [[844, 390], [390, 844], [768, 1024], [390, 844], [1366, 900], [390, 844]]) { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(500); await one(p, w + 'x' + h); assert.deepEqual(await sameFilm(p), KEPT, w + 'x' + h); }
  await p.evaluate(() => LT.go('/space')); await until(p, () => !window.__yt.players.some((x) => !x.destroyed) && !document.querySelector('iframe')); assert.deepEqual(dev.errors, []);
});

test('11판 휴대폰: ⋯ 에서도 다른 트리로 옮기고, 메뉴는 바깥 · 재생기 자리 · Esc · 뒤로 가기로 닫히며, 메뉴에서 연 창과 재생은 그대로 이어진다', opts(150000), async (t) => {
  const { server, browser } = await start(t), dev = await phone(browser, server), { p } = dev, key = await pocketSave(p, POCKET_MOMENTS(4)), menu = p.locator('#momentMenu'), more = p.locator('#pkMore');
  await p.evaluate(async (ms) => { for (let n = 1; n <= 13; n += 1) await account.save({ name: '옮길 트리 ' + String(n).padStart(2, '0'), skin: 'mind', moments: ms.map((m) => ({ ...m, momentKey: 'mv' + n + '-' + m.momentKey })) }); }, POCKET_MOMENTS(1));
  const shut = () => until(p, () => document.getElementById('momentMenu').hidden && !history.state?.momentMenu), fits = async (say) => { const r = await menu.evaluate((e) => { const b = e.getBoundingClientRect(); return [b.height / innerHeight, b.left, b.top, innerWidth - b.right, innerHeight - b.bottom]; }); assert.ok(r[0] <= 0.701 && r.slice(1).every((v) => v >= 0), say + ' ' + r); };
  await pocketOpen(dev, key); const depth = await p.evaluate(() => history.length);
  // 닫는 길 넷
  await more.click(); await fits('⋯'); await p.mouse.click(60, 400); await shut(); assert.equal(await p.evaluate(() => TreePage.at), 0);
  await more.click(); await p.keyboard.press('Escape'); await shut(); await more.click(); await p.goBack(); await shut(); assert.equal(await p.evaluate((k) => TreePage.tree?.key === k, key), true, '뒤로 가기는 메뉴만 닫는다');
  // 메뉴에서 연 창은 메뉴가 쓰던 기록 한 칸을 거두는 동안에도 열려 있다
  await more.click(); await menu.getByRole('button', { name: /^나만 보기/ }).click(); await shut(); await p.waitForTimeout(400); assert.equal(await p.locator('#treeRanges').isVisible(), true, '공개 범위 창이 남아 있다'); await p.keyboard.press('Escape');
  // 보는 동안: 재생기 자리를 누르면 메뉴만 닫히고 영상은 이어진다. 뒤로 가기 한 번이면 트리다
  await pocketPlay(p); assert.equal(await markFilm(p), 1); const spot = await p.locator('#pkCard').boundingBox(); await more.click(); await fits('보는 동안의 ⋯'); await p.mouse.click(spot.x + 24, spot.y + spot.height - 24); await shut(); await settled(p); await one(p, '메뉴를 닫은 뒤'); assert.deepEqual(await sameFilm(p), KEPT);
  await p.goBack(); await until(p, () => document.getElementById('pkCine').hidden); assert.equal(await p.evaluate((k) => TreePage.tree?.key === k, key), true);
  // 옮기기: [+ 새 트리]가 맨 위, 열두 개가 넘으면 찾기, 적던 이름은 바깥 누름으로 잃지 않는다
  await more.click(); await menu.getByRole('button', { name: '다른 트리로 옮기기' }).click(); await menu.locator('.menuScroll [data-tree]').first().waitFor(); await fits('옮기기'); await clean51(dev, '옮기기', '#momentMenu');
  assert.equal(await menu.locator('button').first().innerText(), '+ 새 트리'); assert.equal(await menu.locator('[data-tree]').count(), 13); assert.equal(await menu.locator('.menuScroll').evaluate((e) => e.scrollHeight > e.clientHeight), true, '목록만 안에서 내려간다');
  await menu.locator('.menuFind').fill('13'); assert.equal(await menu.locator('[data-tree]:visible').count(), 1); await menu.getByRole('button', { name: '+ 새 트리' }).click(); const name = menu.locator('.menuName'); await name.fill('휴대폰 새 트리'); await p.mouse.click(60, 700); await p.waitForTimeout(150); assert.equal(await name.inputValue(), '휴대폰 새 트리');
  await menu.getByRole('button', { name: '만들기' }).click(); await until(p, () => TreePage.tree.moments.length === 3 && Store.trees.some((x) => x.name === '휴대폰 새 트리' && x.moments.length === 1)); await shut();
  await p.locator('#toast button', { hasText: '되돌리기' }).click(); await until(p, () => TreePage.tree.moments.length === 4 && TreePage.tree.moments[0].momentKey === 'pocket-00001');
  assert.ok(await p.evaluate(() => history.length) <= depth + 1, '메뉴가 기록을 쌓지 않는다'); assert.deepEqual(dev.errors, []);
});

test('11판 휴대폰: 처음 쓴 속마음은 마지막에 고른 모양으로 남고, 이미 고른 모양은 고쳐 써도 그대로다', opts(90000), async (t) => {
  const { server, browser } = await start(t), dev = await phone(browser, server), { p } = dev, key = await pocketSave(p, POCKET_MOMENTS(3)); await p.evaluate(async (k) => { await account.looks(k, { mv: { 'pocket-00001': ['tv', 'retro'] } }); localStorage.setItem('lt72.memoLast', 'sub|ice'); }, key); await pocketOpen(dev, key);
  const write = async (text) => { await p.locator('#pkBar [data-k=memo]').click(); await p.locator('#pkNote textarea').fill(text); await p.locator('#pkNote .pkDone').click(); await until(p, () => !document.querySelector('#pkNote')?.getClientRects().length); };
  await write('고쳐 쓴 속마음'); await p.evaluate(() => TreePage.show('pocket-00002')); await until(p, () => TreePage.at === 1); await write('처음 쓴 속마음');
  const saved = async () => (await server.extrasRepo.get({ productId: 'lovetree', subjectId: 'subject-a', treeId: key })); for (let i = 0; i < 60 && !(await saved())?.looks?.mv?.['pocket-00002']; i += 1) await p.waitForTimeout(150);
  const got = await saved(); assert.deepEqual(got.looks.mv, { 'pocket-00001': ['tv', 'retro'], 'pocket-00002': ['sub', 'ice'] }); assert.deepEqual([got.moments['pocket-00001'].memo, got.moments['pocket-00002'].memo], ['고쳐 쓴 속마음', '처음 쓴 속마음']); assert.deepEqual(dev.errors, []);
});
