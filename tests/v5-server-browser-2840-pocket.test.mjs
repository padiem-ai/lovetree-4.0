// 러브트리 5.1 휴대폰 트리 화면 — 디자인 11판(#3213)
// 한 화면에 하나만: 트리가 화면 가득이고, 순간을 누르면 그리로 다가가 영상 카드가 핀다. 아래는 순서 줄과 단추 한 줄뿐이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { serverTrees } from './helpers/v5-server-2840.mjs';
import { clean51 } from './helpers/v5-server-2840-tree.mjs';
import { POCKET_MOMENTS, until, pocketSave, pocketOpen, pocketPlay, settled, rects, films, markFilm, sameFilm, KEPT, opts, start, phone, bar, near, one } from './helpers/v51-pocket.mjs';

test('11판 휴대폰: 트리가 화면 가득이고 아래는 순서 줄과 단추 한 줄이다(360 · 390 · 430)', opts(150000), async (t) => {
  const { server, browser } = await start(t);
  for (const [w, h, shape] of [[360, 740, 518], [390, 844, 622], [430, 932, 710]]) {
    const dev = await phone(browser, server, [w, h]), { p } = dev, key = await pocketSave(p, POCKET_MOMENTS(8)); await pocketOpen(dev, key);
    const r = await rects(p, ['#treeTop', '#treeShape', '#pkFilm', '#pkBar', '#pkSort', '#pkPlus', '#seeGauge', '.feelBar', '#seeStage']);
    near(r['#treeTop'], [0, 0, w, 48], 1, w + ' 머리'); near(r['#treeShape'], [0, 48, w, shape], 2, w + ' 트리'); near(r['#pkFilm'], [0, h - 122, w, 60], 1, w + ' 순서 줄'); near(r['#pkBar'], [0, h - 62, w, 54], 1, w + ' 단추 줄');
    assert.ok(r['#pkSort'] && r['#pkPlus'], w + ': 순서 줄 양 끝에 [순서]와 [담기]'); assert.ok(!r['#seeGauge'] && !r['.feelBar'], w + ': 게이지와 느낌 줄은 없다');
    assert.deepEqual(await bar(p), ['memo', 'talk', 'cut', 'shape', 'prev', 'next', 'full', 'go'], w + ': 단추 차례'); assert.equal(await p.locator('#pkBar > span').innerText(), '1 / 8');
    for (const q of ['#treeTop', '#pkBar', '#pkFilm']) await clean51(dev, w + ' ' + q, q);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight), w + ': 굴릴 것이 없다');
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('11판 휴대폰: 순간으로 다가가면 카드가 피고, 낮은 화면에서도 재생기는 200×200 이상이며 가려지지 않는다', opts(240000), async (t) => {
  const { server, browser } = await start(t);
  const WANT = { '360x740': [[8, 60, 344, 200], [71, 60, 218, 388]], '390x844': [[8, 60, 374, 210], [57, 60, 277, 492]], '430x932': [[8, 60, 414, 233], [52, 60, 326, 580]] };
  // 360×560 · 390×664 는 주소줄이 나온 화면이다
  for (const [w, h] of [[360, 740], [390, 844], [430, 932], [360, 640], [360, 560], [390, 664], [320, 568]]) {
    const dev = await phone(browser, server, [w, h]), { p } = dev;
    for (const tall of [false, true]) {
      const say = w + 'x' + h + (tall ? ' 세로' : ' 가로'); await pocketOpen(dev, await pocketSave(p, POCKET_MOMENTS(8, { tall, k: tall ? 'tall' : 'flat' }))); await pocketPlay(p);
      await one(p, say); const r = await rects(p, ['.pcCard', '.pcFeel', '#pkFilm']), want = WANT[w + 'x' + h]; if (want) near(r['.pcCard'], want[+tall], 1, say + ' 카드');
      assert.ok(r['.pcFeel'] && r['.pcFeel'][1] + r['.pcFeel'][3] <= r['#pkFilm'][1], say + ': 느낌 단추가 아래 줄에 가리지 않는다 ' + JSON.stringify(r));
      await p.locator('#pkBar [data-k=full]').click(); await until(p, () => !document.querySelector('#pkBar [data-k=full]')?.getClientRects().length); await one(p, say + ' 크게');
      await p.locator('#pkBar [data-k=shut]').click(); await settled(p); await one(p, say + ' 돌아옴');
    }
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('11판 휴대폰: 이야기 · 크게 · 쓰기를 오가도 재생기는 같은 틀에서 이어진다', opts(120000), async (t) => {
  const { server, browser } = await start(t), dev = await phone(browser, server), { p } = dev;
  for (const motion of ['reduce', 'no-preference']) {
    await p.emulateMedia({ reducedMotion: motion }); await pocketOpen(dev, await pocketSave(p, POCKET_MOMENTS(6, { k: 'keep' + motion.length }))); await pocketPlay(p); await until(p, () => TreePage.time > TreePage.now.start + 1);
    assert.equal(await markFilm(p), 1, '도는 것은 하나');
    await p.locator('#pkBar [data-k=full]').click(); await until(p, () => document.querySelector('#pkBar [data-k=full]')?.getClientRects().length === 0); await one(p, motion + ' 크게'); assert.deepEqual(await sameFilm(p), KEPT, motion + ': 크게');
    await p.goBack(); await settled(p); assert.deepEqual(await sameFilm(p), KEPT, motion + ': 뒤로 가면 이야기로');
    await p.locator('#pkBar [data-k=talk]').click(); await p.locator('#pkPop [data-k=open]').click(); await until(p, () => !!document.querySelector('#pkShut')?.getClientRects().length); await one(p, motion + ' 쓰기'); assert.deepEqual(await sameFilm(p), KEPT, motion + ': 쓰기');
    await p.locator('#pkNote textarea').fill('이 표정'); await one(p, motion + ' 적는 중'); assert.deepEqual(await sameFilm(p), KEPT, motion + ': 적는 중');
    await p.locator('#pkNote .pkDone').click(); await settled(p); assert.deepEqual(await sameFilm(p), KEPT, motion + ': 닫으면 이야기로');
    await p.locator('#pkBar [data-k=shape]').click(); await p.locator('#shapeMenu').waitFor(); await one(p, motion + ' 모양 창'); await p.locator('#shapeMenu button', { hasText: '별밤' }).click(); await settled(p); assert.deepEqual(await sameFilm(p), KEPT, motion + ': 모양을 바꿔도');
  }
  assert.deepEqual(dev.errors, []);
});

test('11판 휴대폰: 모양 안에서 트는 다섯(회전 카드 · 조각상 · 그림책 · 서재 · 달력)과 LP · 영상 벽도 재생기가 온전하고 크게 · 쓰기에서 이어진다', opts(240000), async (t) => {
  const { server, browser } = await start(t);
  for (const [w, h] of [[390, 844], [360, 640]]) {
    const dev = await phone(browser, server, [w, h]), { p } = dev;
    for (const skin of ['index', 'statue', 'book', 'shelf', 'calendar', 'lp', 'wall']) {
      await pocketOpen(dev, await pocketSave(p, POCKET_MOMENTS(6, { k: skin }), skin, skin)); if (await p.locator('#pkBar [data-k=go]').isVisible()) await p.locator('#pkBar [data-k=go]').click();
      await until(p, () => TreePage.playing); await p.waitForFunction(() => { const f = document.querySelector('.pcCard')?.getBoundingClientRect(); const k = JSON.stringify(f) + document.getAnimations().filter((a) => a.playState === 'running' && a.effect.getComputedTiming().iterations !== Infinity).length; const same = window.__k === k; window.__k = k; return same; }, null, { polling: 300, timeout: 15000 });
      await one(p, w + ' ' + skin); const t0 = await p.evaluate(() => TreePage.time);
      await p.locator('#pkBar [data-k=full]').click(); await until(p, () => document.querySelector('#pkBar [data-k=full]')?.getClientRects().length === 0 && TreePage.playing); await one(p, w + ' ' + skin + ' 크게'); assert.ok(await p.evaluate(() => TreePage.time) >= t0 - .3, w + ' ' + skin + ': 처음으로 돌아가지 않는다');
      await p.locator('#pkBar [data-k=shut]').click(); await until(p, () => !!document.querySelector('#pkBar [data-k=full]')?.getClientRects().length && TreePage.playing); assert.ok(await p.evaluate(() => TreePage.time) >= t0 - .3, w + ' ' + skin + ': 돌아와도');
    }
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('11판 휴대폰: 넘기기 — 앞뒤 단추 · 순서 줄 · 밀기, 끝나면 트리 전체로, 뒤로 가기는 한 겹씩', opts(120000), async (t) => {
  const { server, browser } = await start(t), dev = await phone(browser, server), { p } = dev; await pocketOpen(dev, await pocketSave(p, POCKET_MOMENTS(4))); await pocketPlay(p); const at = () => p.evaluate(() => TreePage.at);
  await p.locator('#pkBar [data-k=next]').click(); await until(p, () => TreePage.at === 1); await settled(p); assert.equal((await films(p)).length, 1);
  await p.locator('#pkFilm .pfOne').nth(3).click(); await until(p, () => TreePage.at === 3); await settled(p); assert.equal(await p.locator('#pkFilm .pfOne[aria-pressed=true]').count(), 1); assert.equal(await p.locator('#pkBar [data-k=next]').isDisabled(), true, '끝에서는 다음이 없다');
  const c = await p.locator('.pcCard').boundingBox(), y = c.y + c.height + 260; await p.mouse.move(120, y); await p.mouse.down(); await p.mouse.move(260, y, { steps: 6 }); await p.mouse.up(); await until(p, () => TreePage.at === 2); await settled(p);
  await p.goBack(); await until(p, () => document.getElementById('pkCine').hidden && !TreePage.playing); assert.ok(await p.locator('#pkBar [data-k=go]').isVisible(), '트리로 물러난다'); assert.equal(await p.evaluate(() => getComputedStyle(document.getElementById('treeShape')).transform), 'none');
  await p.locator('#pkFilm .pfOne').nth(3).click(); await settled(p); await p.evaluate(() => TreePage.seek(49.8)); await until(p, () => document.getElementById('pkCine').hidden); assert.equal(await at(), 3, '다 보면 트리 전체');
  assert.deepEqual(dev.errors, []);
});

test('11판 휴대폰: 느낌은 카드 아래 단추로 고르고, 순서 · 담기 · 자르기 · ⋯ 가 저장까지 된다', opts(120000), async (t) => {
  const { server, browser } = await start(t), dev = await phone(browser, server), { p } = dev, key = await pocketSave(p, POCKET_MOMENTS(6)); await pocketOpen(dev, key); await pocketPlay(p);
  const saved = async () => (await serverTrees(server)).find((x) => x.id === key).moments;
  assert.equal(await p.locator('.pcFeel').innerText(), '설렘'); await p.locator('.pcFeel').click(); const box = p.locator('#pkFeelBox'); await box.waitFor(); assert.deepEqual((await box.locator('nav button').allInnerTexts()).slice(0, 5).map((s) => s.trim()), ['설렘', '웃음', '뭉클', '멋짐', '귀여움']); await clean51(dev, '느낌 창', '#pkFeelBox');
  await box.locator('nav button').nth(1).click(); await until(p, () => document.querySelector('.pcFeel').innerText === '웃음'); await p.waitForFunction(async (key) => { const w = await (await fetch('/api/workspace?features=bound-writes,delta-writes')).json(); return JSON.stringify(w.state.trees.find((x) => x.id === key).moments[0]).includes('별'); }, key, { timeout: 10000, polling: 300 });
  await p.locator('#pkSort').click(); const sorter = p.locator('#pkSorter'); await sorter.waitFor(); assert.equal(await p.evaluate(() => TreePage.playing), false, '순서 창이 재생기를 덮는 동안에는 쉰다'); await clean51(dev, '순서 창', '#pkSorter');
  await sorter.locator('.psOne').nth(0).click(); await sorter.locator('.psOne').nth(2).click(); await until(p, () => TreePage.tree.moments[2].momentKey === 'pocket-00001'); await sorter.locator('header button').last().click();
  for (let i = 0; i < 60 && (await saved())[2].id !== 'pocket-00001' && (await saved())[2].momentKey !== 'pocket-00001'; i += 1) await p.waitForTimeout(100); assert.ok(JSON.stringify((await saved())[2]).includes('pocket-00001'), '순서가 저장된다');
  await p.locator('#pkBar [data-k=shut]').click(); await until(p, () => document.getElementById('pkCine').hidden);
  await p.locator('#pkBar [data-k=cut]').click(); await until(p, () => Cut51.on); await p.evaluate(() => Cut51.close()); await until(p, () => !Cut51.on);
  await p.locator('#pkPlus').click(); await until(p, () => Composer.on); assert.deepEqual(dev.errors, []);
});

// #3376 디자인 11판 pocket.js 의 걸음 안내: 트리 · 이야기 · 댓글 · 속마음.
// 5.1 에 단추가 없는 걸음(길게 쓰기 · 느낌 고르기)은 넣지 않고, 숨은 단추의 걸음은 건너뛴다.
const walkSeen = (p) => p.evaluate(() => { const w = document.querySelector('.ltWalk')?.shadowRoot; if (!w) return null; const s = w.querySelector('.say'), r = s.getBoundingClientRect(), f = document.querySelector('#pkCard iframe')?.getBoundingClientRect(), hit = f && r.left < f.right - 1 && r.right > f.left + 1 && r.top < f.bottom - 1 && r.bottom > f.top + 1; return { text: w.querySelector('p').textContent, shown: getComputedStyle(s).visibility === 'visible', last: w.querySelector('.sk').hidden, overlap: !!hit, inView: r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1 }; });
const walkList = async (p) => {
  await until(p, () => !!document.querySelector('.ltWalk')?.shadowRoot);
  const out = [];
  for (let i = 0; i < 40; i += 1) {
    const r = await walkSeen(p); if (!r) break;
    assert.ok(r.shown && r.inView, '말풍선이 화면 안에 보인다: ' + r.text); assert.equal(r.overlap, false, '말풍선이 재생기를 덮지 않는다: ' + r.text);
    out.push(r.text);
    await p.evaluate(() => document.querySelector('.ltWalk').shadowRoot.querySelector('.nx').click());
    await p.waitForTimeout(60);
    if (!(await p.evaluate(() => !!document.querySelector('.ltWalk')))) break;
  }
  await until(p, () => !document.querySelector('.ltWalk'));
  return out;
};
const forgetWalk = (p) => p.evaluate(() => { try { localStorage.setItem('lt72.how.all', '0'); } catch {} for (const k of Object.keys(localStorage)) if (k.startsWith('lt72.walk.')) localStorage.removeItem(k); });

test('11판 휴대폰 안내: 내 트리 걸음은 11판 차례·글로 나오고, 한 번 본 뒤에는 다시 뜨지 않는다', opts(150000), async (t) => {
  const { server, browser } = await start(t), dev = await phone(browser, server), { p } = dev, key = await pocketSave(p, POCKET_MOMENTS(8)); await pocketOpen(dev, key); await forgetWalk(p);
  const own = await walkList(p);
  assert.deepEqual(own, [
    '여기를 누르면 영상이 나와. 끌 때도 이 자리를 눌러',
    '사진을 누르면 그 순간부터 보고, 꾹 눌러 끌면 순서가 바뀌어',
    '순서는 늘 여기에 보여. 누르면 그 순간으로 가',
    '트리 모양은 여기서 바꿔. 나무, 달력, 그림책, LP도 있어',
    '두 손가락으로 벌리거나 여기를 누르면 트리가 커져',
    '왜 멈췄는지 여기에 적어. 숫자는 받은 댓글이야',
    '순서는 여기서 바꿔',
    '순간을 더 담을 때는 여기',
    '친구에게 보낼 때는 여기',
    '앞 화면으로 돌아갈 때는 여기'
  ], '내 트리 걸음 차례');
  await p.waitForTimeout(1500); assert.equal(await p.evaluate(() => !!document.querySelector('.ltWalk')), false, '한 번 본 뒤 다시 뜨지 않는다');
  assert.deepEqual(dev.errors, []);
});

test('11판 휴대폰 안내: 남의 트리 걸음은 자기 것만 보여 주고, 화면 안내로 다시 보며, 눕힌 화면에서는 띄우지 않는다', opts(150000), async (t) => {
  const { server, browser } = await start(t), own = await phone(browser, server), key = await pocketSave(own.p, POCKET_MOMENTS(6)), sid = 'guide' + 'O'.repeat(19); await server.publish({ subjectId: 'subject-a', treeId: key, shareId: sid });
  const dev = await phone(browser, server, [390, 844], 'subject-b'), { p } = dev;
  await dev.go('/v51/tree?t=' + encodeURIComponent(sid)); await until(p, () => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up') && !!document.querySelector('#pkBar')?.getClientRects().length); await forgetWalk(p);
  const list = await walkList(p);
  assert.deepEqual(list, [
    '여기를 누르면 영상이 나와. 끌 때도 이 자리를 눌러',
    '사진을 누르면 그 순간부터 볼 수 있어',
    '순서는 늘 여기에 보여. 누르면 그 순간으로 가',
    '트리 모양은 여기서 바꿔. 나무, 달력, 그림책, LP도 있어',
    '두 손가락으로 벌리거나 여기를 누르면 트리가 커져',
    '이 순간에 달린 댓글은 여기',
    '마음에 들면 눌러 봐. 네 트리로 가져가서 고칠 수 있어',
    '앞 화면으로 돌아갈 때는 여기',
    '궁금한 게 있으면 나를 눌러. 안내도 하고, AI 답도 하고, 설정도 열어 줘'
  ], '남의 트리 걸음 차례');
  await p.waitForTimeout(1500); assert.equal(await p.evaluate(() => !!document.querySelector('.ltWalk')), false, '한 번 본 뒤 다시 뜨지 않는다');
  await p.locator('#pkPal').click(); await p.locator('#pkPop button', { hasText: '이 화면 배우기' }).click();
  assert.deepEqual(await walkList(p), list, '화면 안내로 다시 보기');
  await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(600); await forgetWalk(p); await p.waitForTimeout(1500);
  assert.equal(await p.evaluate(() => !!document.querySelector('.ltWalk')), false, '눕힌 휴대폰은 11판처럼 안내를 띄우지 않는다');
  assert.deepEqual(dev.errors, []);
});

test('11판 휴대폰 안내: 이야기 안내는 재생을 쉬었다가 이어서 하고, 댓글 · 속마음은 talk 안내를 보여 준다', opts(180000), async (t) => {
  const { server, browser } = await start(t), dev = await phone(browser, server), { p } = dev, key = await pocketSave(p, POCKET_MOMENTS(8)); await pocketOpen(dev, key); await forgetWalk(p);
  await p.evaluate(() => localStorage.setItem('lt72.walk.ph.tree', '1')); assert.equal(await p.evaluate(() => TreePage.playing), false, '안내 전에는 재생 중이 아니다');
  await p.locator('#pkBar [data-k=go]').click(); await settled(p); assert.equal(await p.evaluate(() => TreePage.playing), true, '이야기 재생 중');
  await until(p, () => !!document.querySelector('.ltWalk')); assert.equal(await p.evaluate(() => TreePage.playing), false, '안내가 뜨는 동안 재생을 쉰다');
  const story = await walkList(p);
  await until(p, () => TreePage.playing); assert.equal(await p.evaluate(() => TreePage.playing), true, '안내가 끝나면 보던 화면에서 이어서 재생한다');
  assert.deepEqual(story, [
    '순서는 늘 여기에 보여. 누르면 그 순간으로 가',
    '왜 멈췄는지 여기를 눌러 적어. 느낌은 옆의 동그라미',
    '댓글을 흐르게 할지, 모두 볼지, 안 볼지 여기서 골라',
    '영상 소리는 여기서 줄이고 키워',
    '보는 중에도 트리 모양을 바꿀 수 있어',
    '영상만 화면 가득 보고 싶을 때',
    '트리 배경은 여기. 누를 때마다 은은하게, 보이게, 안 보이게로 바뀌어',
    '영상을 끄고 트리로 돌아갈 때',
    '영상 아래를 옆으로 밀면 다음 순간이 나와. 궁금하면 나를 눌러'
  ], '이야기 걸음 차례');
  await forgetWalk(p); await p.evaluate(() => localStorage.setItem('lt72.walk.ph.tree', '1'));
  await p.locator('#pkBar [data-k=talk]').click(); await p.locator('#pkPop [data-k=open]').click(); await until(p, () => document.getElementById('treePage').classList.contains('pocket'));
  const talk = await walkList(p);
  assert.deepEqual(talk, ['왜 여기서 멈췄는지 적어 봐. 적으면 저절로 저장돼', '받은 댓글은 이 아래에 모여', '앞 순간, 다음 순간은 여기', '다 적었으면 눌러. 보던 자리로 돌아가'], '댓글 걸음 차례');
  await p.waitForTimeout(1200); assert.equal(await p.evaluate(() => !!document.querySelector('.ltWalk')), false, '한 번 본 댓글 안내는 다시 뜨지 않는다');
  await p.locator('#pkShut').click(); await settled(p); await p.locator('#pkBar [data-k=shut]').click(); await until(p, () => !TreePage.playing);
  await p.evaluate(() => TreePage.show('pocket-00002')); await until(p, () => TreePage.at === 1); await forgetWalk(p);
  await p.locator('#pkBar [data-k=memo]').click(); await until(p, () => document.getElementById('treePage').classList.contains('pocket')); await p.locator('#pkNote textarea').blur();
  const memo = await walkList(p);
  assert.deepEqual(memo, talk, '휴대폰 내 트리에서는 속마음을 열어도 talk 안내를 보여 준다');
  assert.equal(await p.evaluate(() => localStorage.getItem('lt72.walk.ph.memo')), null, 'memo 안내 저장 이름은 쓰지 않는다');
  assert.equal(await p.evaluate(() => TreePage.playing), false, '재생 중이 아니면 안내가 끝나도 재생하지 않는다');
  assert.deepEqual(dev.errors, []);
});

test('11판 휴대폰 안내: 창 · 모양 메뉴가 열려 있으면 띄우지 않고 본 것으로 저장하지 않는다', opts(120000), async (t) => {
  const { server, browser } = await start(t);
  for (const [name, open] of [['모양 메뉴', (p) => p.locator('#pkBar [data-k=shape]').click()], ['창', (p) => p.locator('#pkSort').click()]]) {
    const dev = await phone(browser, server), { p } = dev, key = await pocketSave(p, POCKET_MOMENTS(8)); await pocketOpen(dev, key); await forgetWalk(p);
    await open(p); await p.waitForTimeout(1600);
    assert.equal(await p.evaluate(() => !!document.querySelector('.ltWalk')), false, name + ': 안내를 띄우지 않는다');
    assert.equal(await p.evaluate(() => localStorage.getItem('lt72.walk.ph.tree')), null, name + ': 본 것으로 저장하지 않는다');
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('11판 휴대폰 안내: 화면을 옮기거나 이야기를 시작하거나 영상을 크게 열면 떠 있던 안내를 닫는다', opts(150000), async (t) => {
  const { server, browser } = await start(t);
  const a = await phone(browser, server), { p } = a, key = await pocketSave(p, POCKET_MOMENTS(8)); await pocketOpen(a, key); await forgetWalk(p);
  await until(p, () => !!document.querySelector('.ltWalk')); await p.locator('#pkBar [data-k=go]').click(); await until(p, () => !document.querySelector('.ltWalk'));
  await until(p, () => !!document.querySelector('.ltWalk')); await p.locator('#pkBar [data-k=full]').click(); await until(p, () => !document.querySelector('.ltWalk'));
  assert.deepEqual(a.errors, []); await a.ctx.close();
  const b = await phone(browser, server), q = b.p, key2 = await pocketSave(q, POCKET_MOMENTS(8)); await pocketOpen(b, key2); await forgetWalk(q);
  await until(q, () => !!document.querySelector('.ltWalk')); await q.locator('#pkBar [data-k=talk]').click(); await q.locator('#pkPop [data-k=open]').click();
  await until(q, () => !document.querySelector('.ltWalk')); assert.equal(await q.evaluate(() => document.getElementById('treePage').classList.contains('pocket')), true, '쓰기 화면으로 옮겼다');
  assert.deepEqual(b.errors, []); await b.ctx.close();
});

test('11판 휴대폰 안내: 다른 말에서는 한국어뿐인 걸음을 빼고, 열쇠 이름을 보여 주지 않는다', opts(120000), async (t) => {
  const { server, browser } = await start(t), dev = await phone(browser, server), { p } = dev, key = await pocketSave(p, POCKET_MOMENTS(6));
  await dev.go('/v51/tree?t=' + encodeURIComponent(key) + '&lang=en'); await until(p, () => typeof TreePage === 'object' && !!TreePage.tree && !!document.querySelector('#pkBar')?.getClientRects().length); await forgetWalk(p);
  const list = await walkList(p);
  assert.ok(list.length > 0 && list.every((s) => !/^pt_g\d+$/.test(s) && !/[가-힣]/.test(s)), '다른 말 걸음: ' + list.join(' / '));
  assert.ok(!list.includes('순간을 더 담을 때는 여기'), '한국어뿐인 걸음은 뺀다');
  assert.deepEqual(dev.errors, []);
});

// #3376 디자인 11판 휴대폰 속마음: 모양과 종류 넷 · 큰 메모장 · 이야기 속마음 모양 · 댓글 초 칩
const openNote37 = async (p, w) => {
  if (w > 760) await p.locator('#pkTabs [data-k=memo]').click();
  else await p.locator('#pkBar [data-k=memo]').click();
  await p.locator('#pkNote').waitFor();
  await p.locator('#pkNote .mkShapes button').first().waitFor({ timeout: 10000 });
};
const reloadTree37 = async (dev, key) => { await dev.go('/v51/tree?t=' + encodeURIComponent(key)); await until(dev.p, () => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up') && (!!document.querySelector('#pkBar')?.getClientRects().length || document.getElementById('treePage').classList.contains('pkLie'))); };

test('11판 휴대폰 속마음: 네 모양을 각각 고르고 새로고침해도 남고, 종류와 큰 메모장도 글을 지우지 않는다', opts(240000), async (t) => {
  const { server, browser } = await start(t);
  for (const [w, h] of [[390, 844], [844, 390]]) {
    const dev = await phone(browser, server, [w, h]), { p } = dev, key = await pocketSave(p, POCKET_MOMENTS(3)); await reloadTree37(dev, key); await openNote37(p, w);
    await p.locator('#pkNote textarea').fill('모양 글');
    for (const v of ['stick', 'letter', 'sub', 'tv']) {
      await p.locator('#pkNote .mkShapes [data-pick="shape:' + v + '"]').click();
      assert.equal(await p.locator('#pkNote').getAttribute('data-view'), v, w + ': ' + v + ' 고름');
      await p.waitForTimeout(450); await reloadTree37(dev, key); await openNote37(p, w);
      assert.equal(await p.locator('#pkNote').getAttribute('data-view'), v, w + ': ' + v + ' 새로고침 뒤에도');
      assert.match(await p.locator('#pkNote textarea').inputValue(), /모양 글/, w + ': ' + v + ' 글도 남는다');
    }
    // 종류 펼치기: 지금 모양을 한 번 더 누르면 펼쳐지고, 고른 종류가 남는다
    await p.locator('#pkNote .mkShapes [data-pick="shape:tv"]').click();
    await p.locator('#pkNote .rmKinds').waitFor();
    await p.locator('#pkNote .rmKinds [data-pick="kind:heart"]').click(); await p.waitForTimeout(450);
    await reloadTree37(dev, key); await openNote37(p, w);
    assert.equal(await p.locator('#pkNote').getAttribute('data-view'), 'tv', w + ': 종류까지 새로고침');
    assert.equal(await p.locator('#pkNote').getAttribute('data-tv'), 'heart', w + ': 고른 종류');
    // 큰 메모장: 열고 닫아도 글이 남는다
    await p.locator('#pkNote .pkWide').click(); await p.locator('#memoPad').waitFor();
    assert.match(await p.locator('#memoPad textarea').inputValue(), /모양 글/);
    await p.locator('#memoPad textarea').press('End'); await p.locator('#memoPad textarea').pressSequentially('\n큰 메모장 글');
    await p.locator('#memoPad .padDone').click(); await p.locator('#memoPad').waitFor({ state: 'detached' });
    await p.waitForTimeout(400); await reloadTree37(dev, key); await openNote37(p, w);
    assert.match(await p.locator('#pkNote textarea').inputValue(), /모양 글\n큰 메모장 글/, w + ': 큰 메모장 글');
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('11판 휴대폰 속마음: 낮은 화면(390×500)에서도 쓰는 칸과 [다 썼어요]가 보인다', opts(120000), async (t) => {
  const { server, browser } = await start(t), dev = await phone(browser, server, [390, 500]), { p } = dev, key = await pocketSave(p, POCKET_MOMENTS(2));
  await pocketOpen(dev, key); await openNote37(p, 390);
  const r = await p.evaluate(() => { const b = (s) => { const e = document.querySelector(s); return e && e.getClientRects().length ? e.getBoundingClientRect().toJSON() : null; }; return { ta: b('#pkNote textarea'), done: b('#pkNote .pkDone'), vh: innerHeight }; });
  assert.ok(r.ta && r.ta.top >= -1 && r.ta.bottom <= r.vh + 1, '쓰는 칸이 보인다 ' + JSON.stringify(r));
  assert.ok(r.done && r.done.top >= -1 && r.done.bottom <= r.vh + 1, '[다 썼어요]가 보인다 ' + JSON.stringify(r));
  assert.deepEqual(dev.errors, []);
});

test('11판 휴대폰 속마음: 남의 트리와 손님에게는 모양 고르는 단추가 없고, 댓글 초 칩이 보인다', opts(180000), async (t) => {
  const { server, browser } = await start(t), own = await phone(browser, server), key = await pocketSave(own.p, POCKET_MOMENTS(2, { k: 'shape' })), sid = 'shape' + 'S'.repeat(19); await server.publish({ subjectId: 'subject-a', treeId: key, shareId: sid });
  const other = await phone(browser, server, [390, 844], 'subject-b'), { p } = other; await pocketOpen(other, sid); await p.locator('#pkBar [data-k=talk]').click(); await p.locator('#pkPop [data-k=open]').click(); await until(p, () => document.getElementById('treePage').classList.contains('pocket'));
  assert.equal(await p.locator('#pkNote .mkShapes button').count(), 0, '남의 트리에는 모양 단추가 없다');
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' }), g = await ctx.newPage(); const errors = []; g.on('pageerror', (e) => errors.push(String(e)));
  await g.goto(server.origin + '/v51/tree?t=' + encodeURIComponent(sid), { waitUntil: 'load' }); await g.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up') && !!document.querySelector('#pkBar')?.getClientRects().length, null, { timeout: 20000 });
  assert.equal(await g.locator('#pkNote .mkShapes button').count(), 0, '손님에게도 모양 단추가 없다');
  await ctx.close();
  // 댓글 초 칩: 재생 중에 댓글 쓰기 화면에서 보이고, 초 빼기를 누르면 사라진다
  await pocketOpen(own, key); await pocketPlay(own.p); await own.p.locator('#pkBar [data-k=talk]').click(); await own.p.locator('#pkPop [data-k=open]').click();
  await own.p.locator('#pkSec').waitFor(); assert.ok(await own.p.locator('#pkSec').isVisible(), '지금 초 칩');
  assert.match(await own.p.locator('#pkSec').innerText(), /\d+:\d\d/);
  await own.p.locator('#pkSec button').click(); await until(own.p, () => !document.getElementById('pkSec')?.getClientRects().length || document.getElementById('pkSec').hidden);
  assert.deepEqual([...own.errors, ...other.errors, ...errors], []);
});

test('11판 휴대폰 이야기: 쪽지와 현재 모양 단추가 같은 판을 열고, 고른 모양이 영상 아래에 남는다', opts(150000), async (t) => {
  const { server, browser } = await start(t), dev = await phone(browser, server, [390, 844]), { p } = dev, key = await pocketSave(p, POCKET_MOMENTS(2));
  await pocketOpen(dev, key); await pocketPlay(p); await p.locator('#pkCine .pcMemo').waitFor();
  await p.locator('#pkCine .pcView:visible').waitFor();
  assert.equal(await p.locator('#pkCine .pcView:visible').count(), 1, '11판처럼 지금 모양을 읽는다');
  await p.locator('#pkCine .pcMemo').click(); await p.locator('#pkMemo .mkShapes button').first().waitFor();
  assert.equal(await p.locator('#pkMemo .mkShapes button').count(), 4);
  await p.locator('#pkMemo .mkShapes [data-pick="shape:sub"]').click(); await p.waitForTimeout(450);
  assert.equal(await p.locator('#pkCine .pcMemo').getAttribute('data-view'), 'sub', '고른 모양이 속마음 단추에 반영된다');
  await p.locator('#pkMemo .mkTop button').last().click();
  await reloadTree37(dev, key); await pocketPlay(p); await p.locator('#pkCine .pcMemo').waitFor();
  await p.locator('#pkCine .pcMemo[data-view=sub]').waitFor({ timeout: 10000 });      // 새로고침 뒤에도 남는다. 모양 파일(look12.js)은 이야기를 연 뒤에 받는다
  assert.equal(await p.locator('#pkCine .pcView').innerText(), '전광판'); await p.locator('#pkCine .pcView').click(); await p.locator('#pkMemo .mkShapes button').first().waitFor(); assert.equal(await p.locator('#pkMemo .mkShapes button').count(), 4);
  assert.deepEqual(dev.errors, []);
});
