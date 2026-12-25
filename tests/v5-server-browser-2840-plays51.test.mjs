// #3213 5.1 놀이판: 놀이마다 처음부터 끝까지 · 결과 저장 · 온 화면 · 재생기 위에 아무것도 없음 · 닫으면 멈춤 · 나라 동의. 유튜브는 대역이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, page, device, auditHitOwners } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';

const opts = { skip: REQUIRE ? false : skip, timeout: 150000 };
const start = async (t) => { const server = await startV5Server({ root: SITE }), browser = await launchBrowser(); t.after(async () => { await browser.close(); await server.close(); }); return { server, browser }; };
const GAMES = ['laugh', 'cup', 'v', 'yeo', 'stop', 'first', 'past', 'binge'];
const seen = (p) => p.addInitScript(() => { for (const g of ['laugh', 'cup', 'v', 'yeo', 'stop', 'first', 'past', 'binge', 'whothis', 'relay', 'talk']) localStorage.setItem('lt72.how.tpl.' + g, '1'); });
const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 12000 });
const board = (p) => p.locator('#arcade #panel');
const rows = (server, id = 'subject-a') => server.playRepo.list({ productId: 'lovetree', subjectId: id });
// 판이 화면을 다 쓰는지 · 넘치는지 · 재생기가 200×200 이상이고 그 위에 다른 것이 없는지
const look = (p) => p.evaluate(() => {
  const r = document.getElementById('arcade').shadowRoot, m = r.querySelector('#modal'), b = m.getBoundingClientRect(), f = r.querySelector('.sc-film').getBoundingClientRect(), over = new Set();
  for (let i = 1; i < 10; i += 1) for (let j = 1; j < 10; j += 1) { const x = f.left + f.width * i / 10, y = f.top + f.height * j / 10, top = r.elementFromPoint(x, y); if (!top?.closest('.sc-film')) over.add(String(top?.className || top?.tagName)); }
  const out = [...r.querySelectorAll('.bar button,.answers button,.sc-line p,.exit')].filter((e) => e.getClientRects().length).filter((e) => { const q = e.getBoundingClientRect(); return q.left < -1 || q.right > innerWidth + 1 || q.bottom > innerHeight + 1; }).map((e) => e.className || e.textContent);
  return { full: [b.left, b.top, Math.round(b.width) - innerWidth, Math.round(b.height) - innerHeight], wide: [m.scrollWidth - m.clientWidth, document.documentElement.scrollWidth - innerWidth], small: f.width < 200 || f.height < 200, over: [...over], out, bad: /undefined|\bnull\b|NaN/.test(r.querySelector('#panel').textContent) };
});
const CLEAN = { full: [0, 0, 0, 0], wide: [0, 0], small: false, over: [], out: [], bad: false };
const live = (p) => p.evaluate(() => window.__yt.players.filter((x) => !x.destroyed).length);

test('#3213 놀이 여덟: 온 화면에서 처음부터 끝까지 가고, 세 폭에서 넘치지 않으며, 재생기 위에 아무것도 없고, 결과가 저장된다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await seen(p);
  for (const g of GAMES) {
    await p.setViewportSize({ width: 1366, height: 900 }); await dev.go('/v51/door'); await until(p, () => typeof Packs51 === 'object' && !!Store.nick);
    await p.evaluate((id) => Packs51.start(id), g + '-bts'); await board(p).locator('.sc-film iframe').waitFor();
    for (const [width, height] of [[390, 844], [768, 1024], [1366, 900]]) { await p.setViewportSize({ width, height }); await p.waitForTimeout(80); assert.deepEqual(await look(p), CLEAN, g + ' ' + width); }
    // 노란 단추는 하나이고, 월드컵과 퀴즈의 보기에는 없다
    assert.equal(await board(p).locator('.answers .main').count(), ['cup', 'v'].includes(g) ? 0 : 1, g + ' 노란 단추');
    if (g === 'first' || g === 'stop') { await until(p, () => window.__yt.players.at(-1).getCurrentTime() > window.__yt.loads.at(-1).start + 0.3); await board(p).locator('.answers .main').click(); await board(p).getByRole('button', { name: '결과 보기', exact: true }).click(); }
    else for (let i = 0; i < 40 && !(await p.evaluate(() => /\/result$/.test(location.pathname))); i += 1) { const main = board(p).locator('.answers .main:not(:disabled)'); await ((await main.count()) ? main : board(p).locator('.answers button:not(:disabled)').first()).click({ timeout: 3000 }).catch(() => {}); await p.waitForTimeout(60); }
    await until(p, () => /\/result$/.test(location.pathname) && !Arcade.on); assert.equal(await live(p) <= 1, true, g + ' 놀이의 재생기는 거뒀다');
    for (let i = 0; i < 50 && (await rows(server))[0]?.game !== g + '-bts'; i += 1) await p.waitForTimeout(80);
    const [row] = await rows(server); assert.equal(row.game, g + '-bts'); assert.ok(row.result, g + ' 결과');
  }
  assert.deepEqual(dev.errors, []);
});

test('#3213 놀이판: 닫으면 바로 멈추고, 배경과 첫 안내도 재생기를 덮지 않으며, 친구를 누르면 말을 하고, 움직임 줄이기에서는 그림판이 멈춰 있다', opts, async (t) => {
  const { server, browser } = await start(t), got = await page(browser, server.origin, { width: 390, theme: 'light' }), { p } = got;
  await got.go('/v51/door?play=laugh'); await board(p).locator('.sc-film iframe').waitFor();
  await p.locator('#arcade .gtour').waitFor(); // 첫 안내: 막은 재생기 자리를 비켜 간다
  const hole = () => p.evaluate(() => { const r = document.getElementById('arcade').shadowRoot, f = r.querySelector('.sc-film').getBoundingClientRect(), dim = r.querySelector('.gdim'); dim.style.pointerEvents = 'auto'; const hit = [[f.left + 9, f.top + 9], [f.left + f.width / 2, f.top + f.height / 2], [f.right - 9, f.bottom - 9]].map(([x, y]) => !!r.elementFromPoint(x, y)?.closest('.sc-film')), low = ['.gcap', '.gskip'].every((s) => r.querySelector(s).getBoundingClientRect().top >= f.bottom); dim.style.pointerEvents = ''; return [hit, low]; });
  for (const [width, height] of [[390, 844], [1366, 900]]) { await p.setViewportSize({ width, height }); await p.waitForTimeout(100); assert.deepEqual(await hole(), [[true, true, true], true], width + ' 첫 안내'); }
  await p.locator('#arcade .gskip').click();
  for (const [width, height] of [[390, 844], [768, 1024], [1366, 900]]) {
    await p.setViewportSize({ width, height }); await board(p).locator('#mood').click(); await p.waitForTimeout(80);
    assert.deepEqual((await look(p)).over, [], width + ' 배경을 고르는 동안'); await board(p).locator('[data-mood=comedy]').click(); assert.equal(await board(p).locator('.sc.g-comedy').count() > 0, true);
    await board(p).locator('#mood').click();
  }
  assert.deepEqual(await p.evaluate(() => { const r = document.getElementById('arcade').shadowRoot; return [r.querySelectorAll('.sc-hop').length > 5, r.getAnimations().filter((a) => a.playState === 'running').length]; }), [true, 0], '움직임 줄이기');
  await board(p).locator('.bar .guide').click(); assert.equal(await board(p).locator('.lt84-say').innerText(), '방금 입꼬리 봤어!'); assert.equal(await p.evaluate(() => Arcade.on), true);
  assert.equal(await live(p), 1); await p.keyboard.press('Escape'); await until(p, () => !Arcade.on); assert.equal(await live(p), 0, '닫으면 재생기가 없다');
  assert.deepEqual(got.errors, []);
});

test('#3213 세계 첫눈: 나라를 고르지 않아도 하고, 동의하지 않은 사람의 나라는 어떤 요청에도 없으며, 동의한 사람의 나라만 결과에 남는다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 390 }), { p } = dev, sent = []; await seen(p);
  p.on('request', (r) => sent.push(decodeURIComponent(r.url()) + ' ' + (r.postData() || '')));
  const play = async (pick) => {
    const before = (await rows(server)).length; await dev.go('/v51/door'); await until(p, () => typeof Packs51 === 'object' && !!Store.nick); await p.evaluate(() => Packs51.start('first-bts'));
    await board(p).locator('.sc-film iframe').waitFor(); if (pick) await board(p).locator('.lands').selectOption(pick);
    await until(p, () => window.__yt.players.at(-1).getCurrentTime() > window.__yt.loads.at(-1).start + 0.3); await board(p).getByRole('button', { name: '반했어', exact: true }).click();
    await board(p).locator('.sc-two').waitFor(); const lights = await board(p).locator('.sc-light').count(); await board(p).getByRole('button', { name: '결과 보기', exact: true }).click(); await until(p, () => /\/result$/.test(location.pathname));
    for (let i = 0; i < 50 && (await rows(server)).length === before; i += 1) await p.waitForTimeout(80); return [lights, (await rows(server))[0].data];
  };
  const [none, a] = await play(''); assert.equal(none, 0, '아무도 지어내지 않는다'); assert.equal('mine' in a, false);
  const [mine, b] = await play('BR'); assert.equal(mine, 1, '내 자리 하나만'); assert.equal('mine' in b, false);
  assert.deepEqual(sent.filter((s) => /"BR"|"br"|=br\b|=BR\b|brazil|브라질/.test(s)), [], '동의하지 않은 나라는 보내지 않는다');
  await p.evaluate(() => account.saveCountryConsent(true)); const [, c] = await play('BR'); assert.equal(c.mine, 'BR'); assert.equal(await p.evaluate(() => account.myCountry()), 'br');
  assert.deepEqual(dev.errors, []);
});

test('#3213 전에 만든 놀이 결과와 놀이 주소가 그대로 열리고, 다시 하면 새 판에서 한다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await seen(p);
  const moment = (i) => ({ momentKey: 'old-play-0' + i, id: 'dQw4w9WgXcQ', start: i * 10, hit: i * 10 + 2, end: i * 10 + 6, whole: false, out: false, note: '전에 고른 ' + i, memo: '', shape: '하트', vertical: false, videoTitle: '영상' });
  for (const [play, count] of [[{ id: 'laugh', name: '웃으면 짐', version: 1, mode: 'solo', turns: [{ at: 0, choice: '참았다' }], score: 0, result: '2번째에 웃었다!', big: 1, custom: true, made: true }, /1 \/ 3/], [{ id: 'past', name: '추억 역주행', version: 1, mode: 'solo', turns: [], score: 0, result: '9년을 거슬러', big: null, custom: true, made: true }, null], [{ id: 'cup', name: '취향 월드컵', version: 1, mode: 'solo', turns: [], score: 0, result: '내 이상형 · 전에 고른 1', big: null, custom: true, made: true, data: { order: [0, 1], wins: [[0]] } }, /결승/]]) {
    const key = await p.evaluate(({ play, moments }) => account.save({ name: '전에 한 ' + play.id, kind: 'play', skin: 'love', characterId: 'wave', moments, play }).then((x) => x.key), { play, moments: [1, 2, 3].map(moment) });
    await dev.go('/v51/tree?t=' + key); await until(p, (id) => TreePage.tree?.play?.id === id, play.id); assert.match(await p.locator('#treeOutcome').textContent(), new RegExp(play.result.slice(0, 5)));
    await p.locator('#treeAgain').click(); await until(p, () => Arcade.on); if (count) { await board(p).locator('.host .sc').waitFor(); assert.match(await board(p).locator('.count').innerText(), count); } else assert.equal(await board(p).locator('.yearRow').count(), 3, '해가 빠진 순간은 먼저 고른다');
  }
  // 768 과 낮은 화면: 단추 줄이 [같이 하기]와 놀이 이름을 덮지 않는다
  await dev.go('/v51/door?play=relay'); await board(p).locator('.sc-film iframe').waitFor();
  for (const [width, height] of [[768, 1024], [844, 390], [740, 360]]) { await p.setViewportSize({ width, height }); await p.waitForTimeout(80); assert.deepEqual(await p.evaluate(() => { const r = document.getElementById('arcade').shadowRoot; return ['.backTo', '.guide', '#dialogTitle', '.count'].filter((s) => { const q = r.querySelector(s).getBoundingClientRect(); return [q.left + 3, q.left + q.width / 2, q.right - 3].some((x) => !r.elementFromPoint(x, q.top + q.height / 2)?.closest(s)); }); }), [], '머리줄 ' + width); assert.equal((await look(p)).small, false, '재생기 ' + width); }
  // 함께 키우는 트리: 앞사람의 글은 실제 러비의 것이 아니므로 장면마다 '러브트리 추천'이라고 밝힌다(#3063). 다른 글이나 재생기를 덮지 않는다
  await dev.go('/v51/door?play=relay'); await board(p).locator('.sc-film iframe').waitFor();
  for (const at of [1, 2]) {
    await until(p, (at) => document.getElementById('arcade').shadowRoot.querySelector('.bar .count')?.textContent === at + ' / 6', at);
    for (const [width, height] of [[390, 844], [768, 1024], [1366, 768]]) { await p.setViewportSize({ width, height }); await p.waitForTimeout(80); assert.deepEqual(await look(p), CLEAN, 'relay ' + width); const tag = board(p).locator('.sc-line .byPick'); assert.equal(await tag.innerText(), '러브트리 추천'); assert.deepEqual(await tag.evaluate((e) => { const a = e.getBoundingClientRect(), hit = (q) => { const b = q.getBoundingClientRect(); return b.width && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; }; return [parseFloat(getComputedStyle(e).fontSize) >= 12, a.left >= 0 && a.right <= innerWidth && a.bottom <= innerHeight, [...e.getRootNode().querySelectorAll('.sc-film,.sc-bud,.stRule,.answers button,.chip')].filter(hit).map((q) => q.className)]; }), [true, true, []], 'relay ' + width); }
    if (at < 2) await board(p).locator('.answers .main').click();
  }
  for (const id of GAMES.concat('whothis', 'relay')) { await dev.go('/v51/door?play=' + id); await until(p, () => !!document.getElementById('arcade')?.shadowRoot?.querySelector('#modal[open] #dialogTitle')); }
  assert.deepEqual(dev.errors, []);
});

test('#3213 러비톡과 둘의 방: 새 초대 주소와 전에 보낸 주소로 들어와 여섯 번을 주고받고, 기다릴 때 말을 하며, 닫았다가 주소로 돌아온다', opts, async (t) => {
  const { server, browser } = await start(t), a = await device(browser, server.origin, { width: 1366 }), b = await device(browser, server.origin, { width: 390, as: 'subject-b' }); await seen(a.p); await seen(b.p);
  const turn = (p, n) => until(p, (n) => document.getElementById('arcade').shadowRoot?.querySelector('.bar .count')?.textContent.endsWith(n + ' / 6'), n), next = (p) => board(p).locator('#send').click();
  await a.go('/v51/door'); await until(a.p, () => typeof Packs51 === 'object' && !!Store.nick); await a.p.evaluate(() => Arcade.open('talk')); await board(a.p).locator('#send').waitFor();
  assert.deepEqual(await look(a.p), CLEAN); assert.equal(await board(a.p).locator('#dialogTitle').innerText(), '러비톡'); assert.equal(await board(a.p).locator('.answers button').last().innerText(), '답장하기'); assert.match(await a.p.evaluate(() => location.pathname + location.search), /^\/v51\/room\?k=./);
  const key = await a.p.evaluate(() => new URLSearchParams(location.search).get('k'));
  await b.go('/v51/room?k=' + key); await board(b.p).locator('.waitFirst').waitFor(); assert.match(await board(b.p).locator('.waitFirst').innerText(), /친구가 고르는 중/); assert.equal(await board(b.p).locator('#dialogTitle').innerText(), '러비톡'); assert.equal(await board(b.p).locator('.sc-film').isVisible(), false);
  await next(a.p); await turn(b.p, 1); assert.deepEqual(await look(b.p), CLEAN); await board(b.p).locator('input[type=text]').fill('나도 여기!'); await next(b.p); await turn(a.p, 2); assert.match(await board(a.p).locator('.sc-board').innerText(), /나도 여기!/);
  await a.p.keyboard.press('Escape'); await until(a.p, () => !Arcade.on); assert.equal(await live(a.p), 0); await a.go('/v51/room?k=' + key); await turn(a.p, 2);
  await next(a.p); await turn(b.p, 3); await next(b.p); await turn(a.p, 4); await next(a.p); await turn(b.p, 5); await next(b.p);
  for (const x of [a, b]) await until(x.p, () => location.pathname === '/v51/result' && !Arcade.on); assert.equal(await a.p.evaluate(() => TreePage.tree.moments.length), 6);
  // 전에 보낸 5 의 초대 주소도 계속 열린다
  await a.go('/v51/door'); await until(a.p, () => typeof Packs51 === 'object' && !!Store.nick); await a.p.evaluate(() => Arcade.open('talk')); await board(a.p).locator('#send').waitFor(); const old = await a.p.evaluate(() => new URLSearchParams(location.search).get('k'));
  await b.go('/v5/room?k=' + old); await until(b.p, () => !!document.getElementById('arcade').shadowRoot?.querySelector('#modal[open] #invite'));
  // 내 트리의 순간으로 답장한다
  await a.p.evaluate(() => account.save({ name: '방에 가져갈 트리', skin: 'love', moments: [{ momentKey: 'room-own-01', id: 'dQw4w9WgXcQ', start: 3, hit: 5, end: 9, note: '내 순간', memo: '나만 볼 글', shape: '하트', whole: false, out: false, vertical: false, videoTitle: '' }] }).then(() => Store.load()));
  await board(a.p).locator('#alter').click(); await board(a.p).getByRole('button', { name: '방에 가져갈 트리' }).click(); await board(a.p).locator('#send').waitFor(); assert.equal(await board(a.p).locator('[data-option]').count(), 1); await next(a.p); await until(b.p, () => /내 순간/.test(document.getElementById('arcade').shadowRoot.querySelector('.bubbles')?.textContent || '')); assert.equal((await b.p.evaluate(() => document.getElementById('arcade').shadowRoot.textContent)).includes('나만 볼 글'), false);
  assert.deepEqual([a.errors, b.errors], [[], []]);
});

test('#3213 친구가 보낸 놀이: 첫 화면에서 친구의 결과를 말하고, 끝나면 누가 이겼는지와 [내 결과 돌려주기]가 나온다', opts, async (t) => {
  const { server, browser } = await start(t), { ROWS } = await import('../public/v51/limone/packs-data.mjs'), a = await device(browser, server.origin, { width: 1366 }); await seen(a.p); await a.go('/v51/door'); await until(a.p, () => !!Store.nick);
  const send = async (game, play) => { const moments = ROWS[game + '-bts'].map((m, i) => ({ momentKey: game + '-sent-0' + i, id: m.id, start: m.start, hit: m.hit, end: m.end, note: m.note || '', memo: '', shape: '하트', whole: false, out: false, vertical: false, videoTitle: '' }));
    const key = await a.p.evaluate((tree) => account.save(tree).then((x) => x.key), { name: '방탄소년단 · ' + game, kind: 'play', skin: 'love', moments, play: { id: game, name: '방탄소년단 · ' + game, pack: game + '-bts', version: 1, mode: 'solo', turns: [], score: 0, big: null, custom: false, made: true, ...play } }); await a.p.evaluate(({ key, game, play }) => account.savePlayFull({ clientKey: 'sent-' + game, treeId: key, game: game + '-bts', version: 1, mode: 'solo', visibility: 'link', made: true, turns: [], score: 0, ...play }), { key, game, play }); return (await server.publish({ subjectId: 'subject-a', treeId: key })).shareId; };
  const sid = await send('laugh', { result: '3번째에 웃었다!', big: 2 }), b = await device(browser, server.origin, { width: 390, as: 'subject-b' }), { p } = b; await seen(p);
  await b.go('/v51/tree?t=' + sid); await until(p, () => TreePage.tree?.play?.pack === 'laugh-bts'); await p.locator('#treeAgain').click(); await board(p).locator('#gotGo').waitFor();
  assert.match(await board(p).innerText(), /친구가 보냈어요[\s\S]*친구는 3번째에서 웃었어요\. 이길 수 있어요\?/); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  await board(p).locator('#gotGo').click(); for (let i = 1; i <= 8; i += 1) { await until(p, (i) => document.getElementById('arcade').shadowRoot.querySelector('.bar .count')?.textContent === i + ' / 8', i); await board(p).getByRole('button', { name: '참았다', exact: true }).click(); }
  await until(p, () => location.pathname === '/v51/result' && !!document.getElementById('packEnd')); assert.match(await p.locator('#packEnd .pkPal').innerText(), /네가 이겼어! 친구보다 더 버텼어/);
  await p.locator('#packEnd .pkBack').click(); await until(p, () => document.getElementById('share').open);
  assert.deepEqual([a.errors, b.errors], [[], []]);
});

test('#3213 끝 화면: 놀이의 끝 그림과 바탕이 이어지고, 단추는 셋과 조용한 심기뿐이며, 고르지 않은 느낌은 비고, [처음부터 보기]가 돈다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await seen(p);
  const KINDS = { laugh: 'face', cup: 'cup', v: 'quiz', past: 'years', binge: 'night' };
  const finish = async (g) => { await p.setViewportSize({ width: 1366, height: 900 }); await dev.go('/v51/play'); await until(p, () => typeof Packs51 === 'object' && !!Store.nick); await p.evaluate((id) => Packs51.start(id, { many: 8 }), g + '-bts'); await board(p).locator('.sc-film iframe').waitFor();
    for (let i = 0; i < 40 && !(await p.evaluate(() => /\/result$/.test(location.pathname))); i += 1) { await board(p).locator('.answers button:not(:disabled)').first().click({ timeout: 3000 }).catch(() => {}); await p.waitForTimeout(60); }
    await until(p, () => /\/result$/.test(location.pathname) && !Arcade.on && !!document.getElementById('packEnd')); };
  const look = () => p.evaluate(() => { const q = (s) => document.querySelector(s), on = (e) => !!e && e.getClientRects().length > 0, sc = q('#treeShape .endBox')?.shadowRoot.querySelector('.sc'), film = q('#seeStage').getBoundingClientRect(), end = q('#packEnd').getBoundingClientRect(), tree = q('#seeTree').getBoundingClientRect();
    return { shape: q('#treeShape').dataset.shape, kind: /k-(\w+)/.exec(sc?.className || '')?.[1], ended: !!sc?.classList.contains('ended'), art: (sc?.querySelectorAll('.sc-bud,.sc-ink *').length || 0) > 2, sky: on(q('#endSky')), gone: ['#treeTop .to41', '#treeAgainNote', '#nameGo', '#strip', '#say', '#seeAdd', '.pkRemake'].filter((s) => on(q(s))), acts: ['#treeAgain', '#treeMake', '#treeSend', '#treePlant'].filter((s) => on(q(s))).map((s) => q(s).textContent), loud: [...document.querySelectorAll('#treePage.ended :is(#treeTop,#seeTree>#treePlant).yes,#treePage.ended #treeTop .yes')].filter((e) => on(e) && getComputedStyle(e).textDecorationLine === 'none').map((e) => e.id), rows: new Set(['#treeBack', '#treeAgain', '#treeMake', '#treeSend'].map((s) => q(s)).map((e) => { const r = e.getBoundingClientRect(); return Math.round((r.top + r.height / 2) / 12); })).size <= (innerWidth > 760 ? 1 : 2), under: end.top >= Math.max(film.bottom, 0) && end.top >= Math.min(tree.bottom, end.top), wide: document.documentElement.scrollWidth - innerWidth, bad: /undefined|\bnull\b|NaN/.test(q('#treePage').innerText + sc?.textContent) }; });
  for (const g of Object.keys(KINDS)) {
    await finish(g);
    for (const [width, height] of [[1366, 900], [768, 1024], [390, 844]]) {
      await p.setViewportSize({ width, height }); await p.waitForTimeout(150);
      assert.deepEqual(await look(), { shape: 'play', kind: KINDS[g], ended: true, art: true, sky: true, gone: [], acts: ['다시 하기', width > 760 ? '내가 직접 만들어 보기' : '직접 만들기', '공유', '내 공간에 심기'], loud: ['treeMake'], rows: true, under: true, wide: 0, bad: false }, g + ' ' + width);
      assert.deepEqual((await p.evaluate(auditHitOwners, { within: '#treeTop' })).small, [], g + ' 누름 칸 ' + width);
    }
    // 친구의 말 셋은 자료에 있는 말이고, 얼굴은 모두 리모네 친구다
    const said = await p.evaluate(() => [...document.querySelectorAll('#packEnd .pkTalk p')].map((e) => [e.querySelector('span').textContent, /\/lemon\//.test(e.querySelector('img').src)])), { ROWS } = await import('../public/v51/limone/packs-data.mjs'), lines = new Set(ROWS[g + '-bts'].map((m) => m.talk).filter(Boolean));
    assert.ok(said.length <= 3 && said.every(([text, pal]) => lines.has(text) && pal), g + ' ' + JSON.stringify(said)); if (g === 'cup') assert.equal(said.length, 3);
    // 느낌: 자료에 적힌 것만 있고, 없는 것은 비어 있다
    const kept = await p.evaluate(() => TreePage.tree.moments.map((m) => [m.id, Math.round(m.start), m.shape])); assert.deepEqual(kept.map(([id, at, shape]) => shape === (ROWS[g + '-bts'].find((m) => m.id === id && Math.round(m.start) === at)?.shape || '')), kept.map(() => true), g + ' 느낌');
  }
  // 느낌이 빈 채로 심긴다. 심은 트리도 그 놀이의 그림으로 열린다
  assert.equal(await p.evaluate(() => TreePage.tree.moments.some((m) => m.shape === '')), true);
  await p.setViewportSize({ width: 1366, height: 900 }); await p.locator('#sceneStart').click(); await until(p, () => Result51.walking && !document.querySelector('#treeShape .endBox').shadowRoot.querySelector('.sc').classList.contains('ended')); assert.equal(await p.locator('#sceneStart').isVisible(), false);
  for (let i = 0; i < 12 && await p.evaluate(() => Result51.walking); i += 1) { await p.evaluate(() => { const m = TreePage.now; TreePage.seek(m.end - 0.2); }); await p.waitForTimeout(700); }
  await until(p, () => !Result51.walking && document.querySelector('#treeShape .endBox').shadowRoot.querySelector('.sc').classList.contains('ended'));
  await p.locator('#seeGenre').click(); await p.locator('#endMoods button').nth(4).click(); await until(p, () => document.querySelector('#treeShape .endBox').shadowRoot.querySelector('.sc').classList.contains('g-comedy')); assert.equal(await p.evaluate(() => Store.result().play.genre), 'comedy');
  const before = await p.evaluate(() => TreePage.tree.moments.map((m) => m.shape)); await p.locator('#treePlant').click(); await p.waitForSelector('#plantActs button'); const key = (await rows(server))[0].treeId; assert.ok(key); await dev.go('/v51/tree?t=' + key); await until(p, () => TreePage.tree?.play?.pack === 'binge-bts' && !!document.querySelector('#treeShape .endBox'));
  assert.deepEqual(await p.evaluate(() => [TreePage.tree.moments.map((m) => m.shape), document.getElementById('treePage').classList.contains('ended')]), [before, false], '느낌이 빈 채로 심긴다');
  await p.evaluate(() => LT.go('/space')); await until(p, () => document.getElementById('treePage').hidden); assert.equal(await p.evaluate(() => Result51.on), false, '나가면 그림도 멈춘다');
  assert.deepEqual(dev.errors, []);
});

test('#3213 가로로 눕힌 휴대폰: 모든 놀이의 재생기가 200×200 이상이고 그 위에 아무것도 없으며, 고르는 단추가 화면 안에 있다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await seen(p);
  for (const g of GAMES.concat('relay', 'talk')) {
    await p.setViewportSize({ width: 740, height: 360 }); await dev.go('/v51/play'); await until(p, () => typeof Packs51 === 'object' && !!Store.nick); await p.evaluate((g) => (g === 'relay' || g === 'talk' ? Arcade.open(g) : Packs51.start(g + '-bts')), g); await board(p).locator('.sc-film iframe').waitFor();
    for (const [width, height] of [[740, 360], [844, 390], [667, 375], [932, 430]]) { await p.setViewportSize({ width, height }); await p.waitForTimeout(120); assert.deepEqual(await look(p), CLEAN, g + ' ' + width + '×' + height); }
  }
  assert.deepEqual(dev.errors, []);
});
