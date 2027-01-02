// #3376 본 것에 맞춰 칩과 홈 바꾸기 · 설정의 말풍선 스위치(창5).
//   6초 넘게 본 순간만 이 기기에 적고, 끄면 적지도 쓰지도 않으며, 회원마다 따로 적는다.
//   지우기는 설정 [최근 본 것과 찾은 말 지우기] · 취향 창 · 로그아웃 정리에서 된다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, VIDEO, device } from './helpers/v5-server-2840.mjs';
import { launchBrowser, skip } from './helpers/v5-server-2840-browser.mjs';
import { oldHome, setAt, turnTo, until } from './helpers/v51-mine.mjs';
import { open51 } from './helpers/v5-server-2840-tree.mjs';
import { fakePlayer, sit } from './helpers/v51-vip.mjs';

const opt = (ms) => ({ skip: REQUIRE ? false : skip, timeout: ms });
const begin = async (t, more = {}) => {
  const server = await startV5Server({ root: SITE, ...more }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
};
const up = (p, who = 'tester_a') => p.waitForFunction((who) => typeof Store === 'object' && Store.nick === who && document.documentElement.classList.contains('up'), who, { timeout: 20000 });
const oneMoment = (key = 'seen31-m-0001', videoTitle = '카리나 직캠', people = ['karina']) => ({ momentKey: key, id: VIDEO, start: 1, hit: 2, end: 9, whole: false, out: false, note: '', memo: '', shape: '하트', vertical: false, videoTitle, people });
const seedSeen = (p, pairs, ids = ['seed-1']) => p.evaluate(({ pairs, ids }) => {
  const who = ServerApi.subject() || Store.nick;
  localStorage.setItem('lt72.seenTaste.' + who, JSON.stringify({ n: pairs, m: ids.map((id, i) => [id, Date.now() - i]) }));
}, { pairs, ids });
const seenKey = (p) => p.evaluate(() => 'lt72.seenTaste.' + (ServerApi.subject() || Store.nick));

test('#3376(tag) 본 것·말풍선 스위치: 1366 · 390 에서 보이고 새로 고쳐도 남는다', opt(120000), async (t) => {
  const { server, browser } = await begin(t);
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width }), p = dev.p;
    await dev.go('/v51/'); await up(p);
    // 설정 [체험]: 공연장 말풍선 스위치. 처음에는 켜짐(quiet 아님)
    await setAt(p, 'near');
    const quiet = await turnTo(p, '.mnSw');
    await quiet.waitFor({ state: 'visible' });
    assert.match(await quiet.innerText(), /공연장에서 다른 러비의 말풍선 보기/);
    assert.equal(await quiet.getAttribute('aria-pressed'), 'true', width + ': 처음에는 말풍선 보기');
    const box = await quiet.boundingBox();
    assert.ok(box && box.x >= -1 && box.x + box.width <= width + 1 && box.height >= 44, width + ': 스위치가 화면 안에 보인다 ' + JSON.stringify(box));
    await quiet.click();
    assert.equal(await quiet.getAttribute('aria-pressed'), 'false');
    assert.equal(await p.evaluate(() => localStorage.getItem('vip1633.pit.quiet')), 'true', width + ': 말풍선을 끄면 같은 값이 적힌다');
    await p.reload(); await up(p); await setAt(p, 'near');
    const quiet2 = await turnTo(p, '.mnSw');
    assert.equal(await quiet2.getAttribute('aria-pressed'), 'false', width + ': 새로 고쳐도 남는다');
    await quiet2.click();
    assert.equal(await p.evaluate(() => localStorage.getItem('vip1633.pit.quiet')), 'false');
    // 설정 [취향과 기록]: 본 것에 맞춰 칩과 홈 바꾸기. 처음에는 켜짐
    await setAt(p, 'record');
    const seen = await turnTo(p, '.mnSw');
    await seen.waitFor({ state: 'visible' });
    assert.match(await seen.innerText(), /본 것에 맞춰 칩과 홈 바꾸기/);
    assert.equal(await seen.getAttribute('aria-pressed'), 'true', width + ': 처음에는 켜짐');
    await seen.click();
    assert.equal(await seen.getAttribute('aria-pressed'), 'false');
    assert.equal(await p.evaluate(() => localStorage.getItem('lt72.seenOff')), '1', width + ': 끈 값이 적힌다');
    await p.reload(); await up(p); await setAt(p, 'record');
    const seen2 = await turnTo(p, '.mnSw');
    assert.equal(await seen2.getAttribute('aria-pressed'), 'false', width + ': 새로 고쳐도 꺼져 있다');
    await seen2.click();
    assert.equal(await p.evaluate(() => localStorage.getItem('lt72.seenOff')), '0');
    assert.deepEqual(dev.errors, []);
    await dev.ctx.close();
  }
});

test('#3376(tag) 공연장 말풍선: 설정 스위치와 공연장 안 [조용히] 단추가 같은 값(vip1633.pit.quiet)을 쓴다', opt(120000), async (t) => {
  const { server, browser } = await begin(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await dev.go('/v51/'); await up(p);
  await setAt(p, 'near');
  const quiet = await turnTo(p, '.mnSw');
  await quiet.click();      // 말풍선 끄기 = quiet true
  assert.equal(await p.evaluate(() => localStorage.getItem('vip1633.pit.quiet')), 'true');
  await p.evaluate(() => Mine.shut());
  // 같은 기기(같은 출처 저장소)에서 공연장을 연다
  await dev.ctx.addInitScript(fakePlayer, { respectCue: false });
  const vip = await dev.ctx.newPage(); const errs = []; vip.on('pageerror', (e) => errs.push(String(e)));
  await vip.goto(server.origin + '/v51/vip/?list=1', { waitUntil: 'load' });
  await vip.locator('#tkList .tk:visible').first().waitFor({ timeout: 20000 });
  await sit(vip);
  assert.equal(await vip.evaluate(() => window.vipchat?.s.quiet), true, '설정에서 끈 값이 공연장에도 같다');
  assert.equal(await vip.locator('#pitQ').getAttribute('aria-pressed'), 'true');
  await vip.locator('#pitQ').click();
  assert.equal(await vip.evaluate(() => localStorage.getItem('vip1633.pit.quiet')), 'false', '공연장 단추가 같은 값을 바꾼다');
  assert.equal(await vip.evaluate(() => window.vipchat?.s.quiet), false);
  // 설정 쪽도 같은 값을 읽는다
  await dev.go('/v51/'); await up(p); await setAt(p, 'near');
  const again = await turnTo(p, '.mnSw');
  assert.equal(await again.getAttribute('aria-pressed'), 'true', '공연장에서 바꾼 값이 설정에도 보인다');
  assert.equal(await vip.evaluate(() => window.vipchat?.s.quiet), false);
  assert.deepEqual([...errs, ...dev.errors], []);
  await vip.close(); await dev.ctx.close();
});

test('#3376(tag) 본 것: 5초에는 안 적히고 6초 넘게 본 순간만 이 기기에 적는다(서버로 보내지 않음)', opt(60000), async (t) => {
  const { server, browser } = await begin(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await dev.go('/v51/'); await up(p);
  const sent = []; p.on('request', (r) => { if (r.url().includes('/api/')) sent.push(decodeURIComponent(r.url()) + ' ' + (r.postData() || '')); });
  const key = await p.evaluate(async (m) => (await account.save({ name: '본 것 시험', skin: 'mind', moments: [m] })).key, oneMoment());
  await open51(dev, key);
  await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.now, null, { timeout: 20000 });
  await p.waitForTimeout(5000);
  assert.equal(await p.evaluate(() => Seen.has()), false, '5초에는 적지 않는다');
  await p.waitForFunction(() => Seen.has(), null, { timeout: 5000 });
  const got = await p.evaluate(() => {
    const k = 'lt72.seenTaste.' + (ServerApi.subject() || Store.nick), raw = JSON.parse(localStorage.getItem(k) || 'null');
    return { has: Seen.has(), id: raw?.m?.[0]?.[0], p: raw?.n?.['p:karina']?.[0], top: Seen.top('p', 4, 2.5) };
  });
  assert.equal(got.has, true);
  assert.equal(got.id, VIDEO);
  assert.ok(got.p >= 0.99 && got.p <= 1.01, '한 번에 1을 더한다 ' + got.p);
  assert.deepEqual(got.top, [], '한 번은 2.5 비중 아래라 본 기록만으로 추천에 쓰지 않는다');
  assert.equal(sent.some((x) => /seenTaste|me\.seen/.test(x)), false, '본 기록을 서버로 보내지 않는다');
  const doc = JSON.stringify((await server.workspace('subject-a'))?.doc || {});
  assert.equal(doc.includes('seenTaste'), false, '서버 작업 공간에도 넣지 않는다');
  assert.deepEqual(dev.errors, []);
  await dev.ctx.close();
});

test('#3376(tag) 본 것: 끄면 더 적지 않고 추천에도 쓰지 않으며, 비중과 차례는 11판 그대로다', opt(60000), async (t) => {
  const { server, browser } = await begin(t), dev = await device(browser, server.origin, { width: 390 }), { p } = dev;
  await dev.go('/v51/'); await up(p);
  // 비중: 사람 2.5 · 분야 4(11판 Seen.top 그대로). 직접 고른 취향이 본 기록보다 앞선다
  await p.evaluate(() => { const at = Date.now() + 5000, who = ServerApi.subject() || Store.nick; localStorage.setItem('lt72.seenTaste.' + who, JSON.stringify({ n: { 'p:karina': [2.5, at], 'p:wonyoung': [2.49, at], 'f:kpop': [4, at], 'f:music': [3.99, at] }, m: [['seed-1', at]] })); });
  assert.deepEqual(await p.evaluate(() => [Seen.top('p', 4, 2.5), Seen.top('f', 2, 4)]), [['p:karina'], ['f:kpop']]);
  await p.evaluate(() => { localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { on: ['f:nature'], off: [], asked: true } })); });
  const order = await p.evaluate(() => Taste.keys());
  assert.deepEqual(order, ['f:nature', 'p:karina', 'f:kpop'], '직접 고른 취향이 먼저, 그다음 본 기록');
  // 설정 스위치를 끄면 이미 있는 기록도 추천에 쓰지 않는다
  await setAt(p, 'record');
  const sw = await turnTo(p, '.mnSw');
  await sw.click();
  assert.equal(await p.evaluate(() => localStorage.getItem('lt72.seenOff')), '1');
  assert.deepEqual(await p.evaluate(() => [Seen.top('p', 4, 2.5), Seen.top('f', 2, 4), Taste.keys()]), [[], [], ['f:nature']], '끄면 본 기록은 쓰지 않는다');
  // 끈 채로 6초 넘게 봐도 새로 적지 않는다
  await p.evaluate(() => Seen.clear());
  assert.equal(await p.evaluate(() => Seen.has()), false);
  await p.evaluate(() => Seen.look({ id: 'off-moment-1', videoTitle: '카리나 직캠', note: '', people: ['karina'] }, { name: '시험 트리', subject: '' }));
  await p.waitForTimeout(6400);
  assert.equal(await p.evaluate(() => Seen.has()), false, '끄면 적지 않는다');
  assert.equal(await p.evaluate(() => localStorage.getItem('lt72.seenTaste.' + (ServerApi.subject() || Store.nick))), null);
  // 다시 켜면 같은 6초 뒤에 적힌다
  await p.evaluate(() => { localStorage.setItem('lt72.seenOff', '0'); Seen.look({ id: 'on-moment-1', videoTitle: '카리나 직캠', note: '', people: ['karina'] }, { name: '시험 트리', subject: '' }); });
  await p.waitForFunction(() => Seen.has(), null, { timeout: 8000 });
  assert.equal(await p.evaluate(() => Seen.has()), true);
  assert.deepEqual(dev.errors, []);
  await dev.ctx.close();
});

test('#3376(tag) 지우면 추천에서 빠진다: 취향 창 · 설정 지우기 · 로그아웃 기기 정리', opt(150000), async (t) => {
  const open = [['p', '카리나 직캠'], ['q', '바다 산책']].map(([k, title], i) => ({ id: 'open-' + k, videoId: 'aaaaaaaaaa' + i, title, note: '', startSeconds: 1, endSeconds: 9, shareId: ('open' + k).padEnd(24, 'x'), treeTitle: '남의 트리 ' + k, owner: { handle: 'tester_b' } }));
  const { server, browser } = await begin(t, { moments: open, people: null }), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await dev.go('/v51/'); await up(p);
  const who = await p.evaluate(() => Taste.name('p:karina'));
  await seedSeen(p, { 'p:karina': [3, Date.now()], 'f:kpop': [4, Date.now()] }, ['seed-karina']);
  await oldHome(p);
  await p.waitForFunction((w) => { const s = document.getElementById('laneForYou'); return !s.hidden && !!s.querySelector('.laneWhy')?.textContent.includes(w); }, who, { timeout: 15000 });
  assert.ok((await p.evaluate(() => Taste.keys())).includes('p:karina'));
  // 칩에도 본 기록의 사람이 나온다
  await dev.go('/v51/moments');
  await p.locator('#mmChips [data-g=who]').click({ timeout: 20000 });
  await p.locator('#mmChips [data-k="p:karina"]').waitFor({ state: 'visible', timeout: 20000 });
  // 1) 취향 창의 [본 기록 지우기]
  await p.evaluate(() => Taste.open());
  const box = p.locator('dialog.tasteBox'); await box.waitFor();
  await box.getByRole('button', { name: '본 기록 지우기' }).click();
  await box.waitFor({ state: 'detached' });
  assert.equal(await p.evaluate(() => Seen.has()), false);
  assert.equal(await p.evaluate(() => localStorage.getItem('lt72.seenTaste.' + (ServerApi.subject() || Store.nick))), null);
  assert.deepEqual(await p.evaluate(() => Taste.keys()), []);
  assert.match(await p.locator('#toast').innerText(), /본 기록을 지웠어요/);
  // 홈 추천에서 빠진다
  await oldHome(p);
  await p.waitForFunction((w) => { const s = document.getElementById('laneForYou'); return !s.hidden && !!s.querySelector('.laneWhy') && !s.querySelector('.laneWhy').textContent.includes(w); }, who, { timeout: 15000 });
  // 칩에서도 빠진다
  await dev.go('/v51/moments');
  await p.locator('#mmChips .chips11 button').first().waitFor({ state: 'visible', timeout: 20000 });
  assert.equal(await p.locator('#mmChips [data-k="p:karina"]').count(), 0);
  // 2) 설정 [최근 본 것과 찾은 말] 지우기
  await dev.go('/v51/'); await up(p);
  await seedSeen(p, { 'p:karina': [3, Date.now()] }, ['seed-karina-2']);
  await p.evaluate(() => { Recent.note('t=test', ''); localStorage.setItem('lt72.finds.tester_a', JSON.stringify(['찾던 말'])); });
  await setAt(p, 'record');
  const row = await turnTo(p, '.mnPick');
  assert.match(await row.innerText(), /최근 본 것과 찾은 말/);
  const clear = row.locator('button');
  await clear.click(); assert.equal(await clear.innerText(), '정말 지울까요?');
  await clear.click(); await until(p, () => /지웠어요/.test(document.querySelector('#mine .mnPick button')?.textContent || ''));
  assert.deepEqual(await p.evaluate(() => [Seen.has(), Recent.list().length, Object.keys(localStorage).some((k) => k.startsWith('lt72.seenTaste.') || k.startsWith('lt72.finds.'))]), [false, 0, false]);
  await p.evaluate(() => Mine.shut());
  // 3) 로그아웃 때 기기 정리
  await seedSeen(p, { 'p:karina': [3, Date.now()] }, ['seed-karina-3']);
  await p.evaluate(() => Recent.note('t=test', ''));
  assert.equal(await p.evaluate(() => Seen.has()), true);
  await p.evaluate(() => Store.out());
  await p.waitForFunction(() => !Store.nick, null, { timeout: 15000 });
  assert.equal(await p.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('lt72.seenTaste.') || k.startsWith('lt72.recent.') || k.startsWith('lt72.seen.'))), false, '나가면 기기에 남기지 않는다');
  assert.deepEqual(dev.errors, []);
  await dev.ctx.close();
});

test('#3376(tag) 회원마다 따로 적는다: 한 기기에서 다른 회원이 로그인해도 앞사람 기록이 보이거나 추천에 쓰이지 않는다', opt(90000), async (t) => {
  const { server, browser } = await begin(t), dev = await device(browser, server.origin, { width: 390 }), { p } = dev;
  await dev.go('/v51/'); await up(p);
  await seedSeen(p, { 'p:karina': [3, Date.now()] }, ['seed-a']);
  assert.deepEqual(await p.evaluate(() => [Seen.has(), Taste.keys(), Seen.top('p', 4, 2.5)]), [true, ['p:karina'], ['p:karina']]);
  const keyA = await seenKey(p);
  // 로그아웃하지 않고 다른 회원으로 바뀌는 경우에도 앞사람 기록을 읽지 않는다
  await dev.ctx.addCookies([{ name: 'lt5test', value: 'subject-b', url: server.origin }]);
  await dev.go('/v51/'); await up(p, 'tester_b');
  assert.deepEqual(await p.evaluate(() => [Seen.has(), Taste.keys(), Seen.top('p', 4, 2.5)]), [false, [], []], '앞사람 기록을 보거나 쓰지 않는다');
  const keyB = await seenKey(p);
  assert.notEqual(keyA, keyB);
  await seedSeen(p, { 'p:wonyoung': [3, Date.now()] }, ['seed-b']);
  assert.deepEqual(await p.evaluate(() => [Seen.top('p', 4, 2.5), Taste.keys()]), [['p:wonyoung'], ['p:wonyoung']]);
  assert.deepEqual(await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('lt72.seenTaste.')).sort()), ['lt72.seenTaste.subject-a', 'lt72.seenTaste.subject-b']);
  // 첫 회원으로 돌아오면 자기 기록 그대로, 다른 사람 것은 섞이지 않는다
  await dev.ctx.addCookies([{ name: 'lt5test', value: 'subject-a', url: server.origin }]);
  await dev.go('/v51/'); await up(p);
  assert.deepEqual(await p.evaluate(() => [Seen.top('p', 4, 2.5), Taste.keys()]), [['p:karina'], ['p:karina']]);
  assert.deepEqual(dev.errors, []);
  await dev.ctx.close();
});
