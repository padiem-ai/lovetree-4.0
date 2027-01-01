// #3213 07·01-1 찾기: 머리줄의 돋보기와 /v51/find. 화면은 확정 디자인(v7.12)의 찾기 그대로이고, 찾는 말과 내 속마음가 새지 않는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, VIDEO, REQUIRE, page, device, auditHitOwners } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';

const OPT = { skip: REQUIRE ? false : skip, timeout: 120000 };
const SHARE = 'share' + 'S'.repeat(20), SECRET = '아무도 모르는 메모 등대';
const HANDLES = { 'subject-a': 'tester_a', 'subject-b': 'tester_b', 'subject-c': 'tester_c' };
const row = (key, note, memo = '') => ({ momentKey: key, id: VIDEO, start: 1, hit: 2, end: 6, whole: false, out: false, note, memo, shape: '하트', vertical: false, videoTitle: '영상 제목' });
const save = (p, name, moments) => p.evaluate(async ({ name, moments }) => (await account.save({ name, skin: 'mind', moments })).key, { name, moments });
const ready = (p, nick) => p.waitForFunction((nick) => document.documentElement.classList.contains('up') && Store.nick === nick && !!document.getElementById('aiGo'), nick, { timeout: 20000 });
// 화면에 나온 것: 묶음 이름 → 카드의 이름
const seen = (p) => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#brBody .finds')].map((s) => [s.querySelector('h2').textContent, [...s.querySelectorAll('.findPic > b,.lvName')].map((b) => b.textContent)])));
async function start(t, opt = {}) {
  const server = await startV5Server({ root: SITE, handles: HANDLES, realFeed: true, ...opt }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  // 여기서는 회원의 것이 어떻게 찾아지는지 본다. 러브트리 친구들의 트리(crew51.js)는 list11 이 따로 본다
  const open = browser.newContext.bind(browser); browser.newContext = async (o) => { const c = await open(o); await c.route('**/v51/crew/trees*.json', (r) => r.fulfill({ json: { crew: [], skins: [], trees: [] } })); return c; };
  const b = await device(browser, server.origin, { as: 'subject-b' });
  const key = await save(b.p, '밤바다 친구', [row('b-find-0001', '등대 앞에서'), row('b-find-0002', '파도 소리')]);
  await server.publish({ subjectId: 'subject-b', treeId: key, shareId: SHARE }); await b.ctx.close();
  return { server, browser };
}

test('#3213 07 찾기: 돋보기를 누르면 바로 쓸 수 있고, 내 것은 바로·공개된 것은 뒤에 나오며, 찾는 말은 주소와 기록에 없고 내 속마음는 어떤 요청에도 없다(390·768·1366)', OPT, async (t) => {
  const { server, browser } = await start(t);
  const me = await device(browser, server.origin, { width: 390 }), { p } = me;
  await save(p, '내 바다', [row('a-find-0001', '모래사장', SECRET), row('a-find-0002', '갈매기')]);
  const sent = []; p.on('request', (r) => { if (/\/api\//.test(r.url())) sent.push({ url: decodeURIComponent(r.url()), body: r.postData() || '' }); });
  for (const [width, height] of [[390, 844], [768, 1024], [1366, 768]]) {
    await p.setViewportSize({ width, height }); await me.go('/v51/trees'); await ready(p, 'tester_a'); await p.locator('#homeTop #bell').waitFor();
    const order = await p.evaluate(() => [...document.querySelectorAll('#homeTop>button')].filter((e) => e.getClientRects().length && e.id !== 'brandHint').map((e) => [e.id || e.dataset.do, Math.round(e.getBoundingClientRect().width)]));
    const phone = width === 390, r = phone ? 38 : 40; assert.deepEqual(order.map(([k, w]) => [k, k === 'agentGo' && Math.abs(w - 63.5) < 2 ? 64 : w]), [['aiGo', phone ? 40 : 44], ...(phone ? [['agentGo', 64]] : []), ['findGo', r], ...(width > 1080 ? [['learnGo', r]] : []), ['bell', r], ...(phone ? [] : [['light', r]]), ['meGo', r]], width + ': 디자인의 차례와 크기');
    const from = await p.evaluate(() => history.length); await p.locator('#findGo').click(); await p.locator('#findWords').waitFor();
    assert.deepEqual(await p.evaluate(() => [location.pathname + location.search, document.activeElement.id, document.getElementById('findGo').classList.contains('now')]), ['/v51/find', 'findWords', true], width + ': 바로 쓸 수 있다');
    // 아직 적지 않았을 때(디자인 11판): 기분을 고르는 칸이 있고, 내 트리는 늘어놓지 않는다
    await p.locator('#brBody .feels9 button').first().waitFor({ timeout: 8000 }); assert.deepEqual([await seen(p), await p.locator('#brBody .feels9 button').count()], [{}, 5], width + ': 아직 적지 않았을 때'); await p.evaluate(() => localStorage.removeItem('lt72.finds.tester_a'));
    sent.length = 0; await p.keyboard.type('등대');
    await p.waitForFunction(() => document.querySelector('#brBody .finds b')?.textContent === '모래사장', null, { timeout: 5000 });
    await p.waitForFunction(() => [...document.querySelectorAll('#brBody .findPic b')].some((b) => b.textContent === '등대 앞에서'), null, { timeout: 8000 });
    assert.deepEqual((await seen(p))['순간'].slice(0, 2), ['모래사장', '등대 앞에서'], width + ': 내 속마음에서 찾은 것이 먼저, 공개된 것은 뒤');
    await p.waitForTimeout(500);
    const ask = sent.filter((x) => x.url.includes('/api/public/moment-search')); assert.deepEqual(ask.map((x) => JSON.parse(x.body)), [{ words: ['등대'] }], width + ': 치는 동안에는 보내지 않고 본문으로 한 번');
    for (const x of sent) { assert.equal((x.url + x.body).includes(SECRET), false, width + ': 내 속마음가 요청에 없다 ' + x.url); assert.equal(x.url.includes('등대'), false, width + ': 찾는 말이 주소에 없다'); }
    assert.deepEqual(await p.evaluate((from) => [location.href.includes('%'), location.search, history.length - from, JSON.stringify(history.state).includes('등대'), Object.entries({ ...localStorage, ...sessionStorage }).some(([k, v]) => k !== 'lt72.finds.tester_a' && v.includes('"등대"'))], from), [false, '', 2, false, false], width + ': 주소와 기록에 찾는 말이 없고, 저장은 이 회원의 최근 찾은 말 하나뿐이다');
    await p.waitForFunction(() => localStorage.getItem('lt72.finds.tester_a') === '["등대"]', null, { timeout: 5000 });
    for (const within of ['#homeTop', '#browse']) { const a = await p.evaluate(auditHitOwners, { within }); assert.deepEqual([a.misses, a.small, a.overlaps, a.overflowX > 0], [[], [], [], false], width + ' ' + within + ': 누름 칸·넘침'); }
    await p.locator('#findWords').fill('친구'); await p.waitForFunction(() => document.querySelector('#brBody .findPic b')?.textContent === '밤바다 친구', null, { timeout: 8000 }); assert.deepEqual(await seen(p), { 트리: ['밤바다 친구'] }, width + ': 트리 이름만 맞으면 트리로 나온다'); await p.locator('#findWords').fill('등대'); await p.waitForFunction(() => [...document.querySelectorAll('#brBody .findPic b')].some((b) => b.textContent === '등대 앞에서'), null, { timeout: 8000 });
    // 고르면 그 순간이 열리고, 돌아오면 찾던 것이 그대로다
    await p.locator('#brBody .findPic', { hasText: '등대 앞에서' }).first().click(); await p.waitForFunction((k) => location.pathname === '/v51/tree' && TreePage.now?.momentKey === 'b-find-0001' && TreePage.tree.key === k, SHARE, { timeout: 15000 });
    await p.goBack(); await p.locator('#findWords').waitFor(); assert.equal(await p.locator('#findWords').inputValue(), '등대', width + ': 돌아오면 그대로');
    // 한 번 더 뒤로 가면 찾기 첫 화면이고, 최근 찾은 말을 누르면 다시 찾는다. 지우면 없어진다
    await p.goBack(); await p.waitForFunction(() => location.pathname === '/v51/find' && document.getElementById('findWords')?.value === '', null, { timeout: 5000 });
    const again = p.locator('#brBody .findStart .chips11 button', { hasText: '등대' }); await again.click(); await p.waitForFunction(() => document.querySelector('#brBody .findPic b')?.textContent === '모래사장', null, { timeout: 5000 });
    await p.locator('#browse .brBack').click(); await p.locator('#brBody .findWipe').click(); assert.deepEqual([await again.count(), await p.evaluate(() => localStorage.getItem('lt72.finds.tester_a'))], [0, null], width + ': 최근 찾은 말을 지운다');
  }
  // 유튜브 주소를 붙이면 바로 담기 창
  await p.locator('#findWords').fill('https://youtu.be/' + VIDEO); await p.locator('#composer:not([hidden])').waitFor({ timeout: 5000 });
  assert.deepEqual(me.errors, [], '화면 오류 0');
});

test('#3213 07 찾기: 차단하거나 가린 것은 나오지 않고, 없음과 실패를 가르며, 다시 시도하면 되살아난다', OPT, async (t) => {
  let down = false;
  const { server, browser } = await start(t, { fail: (path) => (down && path === '/api/public/moment-search' ? 500 : 0) });
  const me = await device(browser, server.origin, { width: 390 }), { p } = me;
  await save(p, '내 바다', [row('a-find-0001', '모래사장')]);
  const look = async (q) => { await p.locator('#findWords').fill(q); await p.waitForTimeout(200); };
  await me.go('/v51/find'); await ready(p, 'tester_a');
  await look('없는말없는말'); await p.locator('#brBody .brNone strong').waitFor({ timeout: 8000 });
  assert.deepEqual(await p.evaluate(() => [document.querySelector('#brBody .brNone strong').textContent, document.querySelectorAll('#brBody .findFail').length]), ['찾은 것이 없어요', 0], '없음');
  down = true; await look('모래'); await p.locator('#brBody .findFail button').waitFor({ timeout: 8000 });
  assert.deepEqual(await seen(p), { 순간: ['모래사장'] }, '실패해도 내 것은 남는다'); assert.equal(await p.locator('#brBody .brNone strong').count(), 0, '실패를 없음이라고 하지 않는다');
  await look('등대'); await p.locator('#brBody .findFail button').waitFor({ timeout: 8000 }); down = false; await p.locator('#brBody .findFail button').click();
  await p.waitForFunction(() => [...document.querySelectorAll('#brBody .findPic b')].some((b) => b.textContent === '등대 앞에서') && !document.querySelector('#brBody .findFail'), null, { timeout: 10000 });
  // 가린 트리: 서버와 화면이 함께 뺀다. 차단한 러비의 것도 마찬가지다.
  const gone = async (tag) => { await me.go('/v51/find'); await ready(p, 'tester_a'); for (const q of ['등대', '밤바다', 'tester_b']) { await look(q); await p.locator('#brBody .brNone strong').waitFor({ timeout: 10000 }).catch(() => {}); assert.deepEqual(await seen(p), {}, tag + ': ' + q); } };
  await p.evaluate(async (s) => { const r = await fetch('/api/community/shares/' + s + '/block', { method: 'POST', credentials: 'same-origin' }); if (!r.ok) throw new Error('block ' + r.status); }, SHARE);
  await gone('차단한 러비');
  assert.deepEqual(me.errors, [], '화면 오류 0');
});

test('#3213 07 찾기: 손님은 로그인 창이 뜨고(휴대폰 손님에게는 돋보기가 없다), 나가거나 회원이 바뀌면 찾던 것을 비운다', OPT, async (t) => {
  const { server, browser } = await start(t);
  const g = await page(browser, server.origin, { width: 390 }); await g.go('/v51/'); await ready(g.p, '');
  assert.equal(await g.p.locator('#findGo').isVisible(), false, '휴대폰 손님에게는 없다');
  for (const width of [768, 1366]) { await g.p.setViewportSize({ width, height: 900 }); await g.p.locator('#findGo').click(); await g.p.locator('#join[open]').waitFor({ timeout: 5000 }); assert.equal(await g.p.evaluate(() => location.pathname), '/v51/'); await g.p.evaluate(() => document.getElementById('join').close()); }
  await g.go('/v51/find'); await g.p.locator('#join[open]').waitFor({ timeout: 10000 }); assert.equal(await g.p.evaluate(() => location.pathname), '/v51/', '주소로 열어도 첫 화면과 로그인 창');
  assert.deepEqual(g.errors, []); await g.ctx.close();
  const me = await device(browser, server.origin, { width: 1366 }), { p } = me; await save(p, '내 바다', [row('a-find-0001', '모래사장', SECRET)]);
  await me.go('/v51/find'); await ready(p, 'tester_a'); await p.locator('#findWords').fill('등대'); await p.waitForFunction(() => document.querySelector('#brBody .findPic'), null, { timeout: 8000 });
  // 다른 탭에서 나갔다
  await p.evaluate(() => window.dispatchEvent(new StorageEvent('storage', { key: 'lt51.left', newValue: '1', storageArea: localStorage })));
  assert.deepEqual(await p.evaluate(() => [document.getElementById('brBody').children.length, document.getElementById('brTools').children.length]), [0, 0], '다른 탭에서 나가면 비운다');
  // 이 탭에서 나가고 다른 회원으로 들어온다
  await me.go('/v51/find'); await ready(p, 'tester_a'); await p.locator('#findWords').fill('등대'); await p.waitForFunction(() => document.querySelector('#brBody .findPic'), null, { timeout: 8000 });
  await p.evaluate(async () => { await Store.leave(); LT.swap('/'); }); assert.equal(await p.evaluate(() => document.getElementById('browse').textContent), '', '나가면 비운다');
  await me.go('/auth/login?as=subject-c&next=%2Fv51%2F'); await ready(p, 'tester_c'); await me.go('/v51/trees'); await ready(p, 'tester_c'); await p.locator('#findGo').click(); await p.locator('#findWords').waitFor();
  assert.deepEqual([await p.locator('#findWords').inputValue(), await seen(p), (await p.evaluate(() => document.body.innerText)).includes('모래사장')], ['', {}, false], '다음 회원에게 앞사람의 것이 없다'); assert.equal(await p.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('lt72.finds.'))), false, '최근 찾은 말도 나가면 없다');
  assert.deepEqual(me.errors, [], '화면 오류 0');
});

test('찾기에서 나가면 트리 사본과 쓰던 검색어가 정리되고 같은 탭에서 다음 회원의 트리가 열린다', OPT, async (t) => {
  const server = await startV5Server({ root: SITE, handles: HANDLES, realFeed: true });
  t.after(() => server.close());
  const browser = await launchBrowser();
  try {
    const me = await device(browser, server.origin);
    const { p } = me;
    await save(p, '초록 화분', [row('first-find-0001', '창가의 새싹', '오전 햇살')]);
    await me.go('/v51/find');
    await ready(p, 'tester_a');
    const words = p.locator('#findWords');
    const cards = p.locator('#brBody .findPic > b');
    await words.fill('화분'); await p.locator('#brBody').getByText('초록 화분', { exact: true }).waitFor();
    await words.fill('햇살');
    await p.locator('#brBody').getByText('창가의 새싹', { exact: true }).waitFor();
    assert.equal(await words.inputValue(), '햇살');

    // 예전에 저장한 사본과 복귀 위치도 함께 정리한다. 다른 환경 설정은 그대로 둔다.
    const names = ['lt5.keep.subject-a', 'lovetree.v41.workspace-cache:subject-a'];
    await p.evaluate((keys) => {
      for (const key of keys) localStorage.setItem(key, JSON.stringify({ trees: [{ name: '초록 화분' }] }));
      sessionStorage.setItem('lt5.next', '/v51/find');
    }, names);
    const saved = () => p.evaluate((keys) => [
      ...keys.map((key) => localStorage.getItem(key) !== null),
      sessionStorage.getItem('lt5.next') !== null,
      localStorage.getItem('lt72.lang')
    ], names);
    assert.deepEqual(await saved(), [true, true, true, 'ko']);
    const out = p.waitForResponse((r) => new URL(r.url()).pathname === '/auth/logout' && r.request().method() === 'POST');
    await p.evaluate(async () => {
      await Store.leave();
      LT.swap('/');
    });
    assert.ok((await out).ok());
    assert.deepEqual(await saved(), [false, false, false, 'ko']);
    assert.equal(await p.locator('#browse').textContent(), '');

    await me.go('/auth/login?as=subject-b&next=%2Fv5%2F');
    await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_b');
    await save(p, '작은 연못', [row('other-find-0001', '잔잔한 물결')]);
    await me.go('/v51/find');
    await ready(p, 'tester_b');
    assert.equal(await words.inputValue(), '');
    await words.fill('연못'); await p.locator('#brBody').getByText('작은 연못', { exact: true }).waitFor();
    assert.deepEqual(await cards.allTextContents(), ['작은 연못']); await words.fill('');
    assert.doesNotMatch(await p.locator('body').innerText(), /초록 화분|창가의 새싹|오전 햇살/);
    assert.deepEqual(await saved(), [false, false, false, 'ko']);
    assert.deepEqual(me.errors, []);
  } finally {
    await browser.close();
  }
});

// 디자인 11판: [사람] 칸에 처음부터 있던 21명뿐 아니라 이름 책의 사람과 그룹까지 나온다. 누르면 그 사람 화면이 열리고 모을 수 있다
test('찾기의 [사람]: 그룹 이름으로 이름 책의 멤버까지 나오고, 그 사람 화면에서 모으면 다시 열어도 그대로다', OPT, async (t) => {
  const { server, browser } = await start(t); const me = await device(browser, server.origin, { width: 1366 }), { p } = me;
  const one = (key, title) => ({ ...row(key, title), videoTitle: title });
  await save(p, '무대', [one('a-folk-0001', '에이티즈 여상 직캠'), one('a-folk-0002', '에이티즈 홍중 직캠'), one('a-folk-0003', '에이티즈 우영 직캠')]);
  await me.go('/v51/find'); await ready(p, 'tester_a');
  const names = () => p.locator('#brBody .findFolk .pnFace span').allTextContents();
  await p.locator('#brBody .findFolk .pnFace').first().waitFor({ timeout: 8000 }); assert.ok((await names()).includes('여상'), '아직 적지 않았을 때는 부르는 이름으로');
  await p.locator('#findWords').fill('에이티즈'); await p.locator('#brBody .pnFace', { hasText: '에이티즈 홍중' }).waitFor({ timeout: 8000 });
  for (const name of ['에이티즈 여상', '에이티즈 우영', '에이티즈 홍중']) assert.equal((await names()).filter((x) => x === name).length, 1, name);
  await p.locator('#brBody .pnFace', { hasText: '홍중' }).click(); await p.locator('#personPage:not([hidden]) #pnName', { hasText: '에이티즈 홍중' }).waitFor({ timeout: 8000 });
  await p.waitForFunction(() => document.getElementById('pnCollect').hasAttribute('aria-pressed'), null, { timeout: 8000 }); await p.locator('#pnCollect').click(); await p.locator('#pnCollect[aria-pressed=true]').waitFor({ timeout: 8000 });
  await p.reload(); await ready(p, 'tester_a'); await p.locator('#pnCollect[aria-pressed=true]').waitFor({ timeout: 10000 }); await p.locator('#pnRail .pnCard').first().waitFor({ timeout: 10000 });
  assert.deepEqual(await p.evaluate(() => account.collects()), ['u:에이티즈 홍중'], '화면의 번호 그대로 돌아온다'); assert.deepEqual(me.errors, [], '화면 오류 0');
});

test('#3376 찾기: 찾는 말이 든 주소로 바로 들어오면 ‹ 와 브라우저의 뒤로가 앞 화면으로 간다', OPT, async (t) => {
  const { server, browser } = await start(t);
  const me = await device(browser, server.origin, { width: 390 }), { p } = me;
  await save(p, '내 바다', [row('a-find-0001', '모래사장')]);
  const enter = async () => { await me.go('/v51/trees'); await ready(p, 'tester_a'); await me.go('/v51/find?q=' + encodeURIComponent('모래')); await p.waitForFunction(() => document.querySelector('#brBody .finds b')?.textContent === '모래사장', null, { timeout: 8000 }); };
  const out = () => p.waitForFunction(() => location.pathname === '/v51/trees', null, { timeout: 5000 });
  await enter(); await p.locator('#browse .brBack').click(); await out();
  await enter(); await p.locator('#findWords').fill('모래사'); await p.waitForTimeout(200); await p.goBack(); await out();
  assert.deepEqual(me.errors, [], '화면 오류 0');
});
