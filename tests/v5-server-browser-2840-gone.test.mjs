// #3376 볼 수 없는 영상(디자인 11판 dead.js): 트리 화면에서 자리와 속마음을 남기고 알리기 · 남의 트리에서 빼기 · 기기 기록.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, device } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';

// ---------- #3376 볼 수 없는 영상(디자인 11판 dead.js) ----------
const GONE_ID = 'goneVid0001', LIVE1 = 'liveVid0001', LIVE2 = 'liveVid0002';
const goneMoment = (id, key, memo = '') => ({ momentKey: key, id, start: 2, hit: 3, end: 8, whole: false, note: '한마디 ' + key, memo, shape: '하트', vertical: false, videoTitle: '영상 ' + key, at: 1765000000000 });
const fakeOembed = (p, map, seen = []) => p.route(/youtube\.com\/oembed/, (route) => { const u = new URL(route.request().url()), id = new URL(u.searchParams.get('url')).searchParams.get('v'); seen.push(id); const s = map[id] ?? 200; return route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(s === 200 ? { title: 'ok' } : {}) }); });

test('#3376 볼 수 없는 영상: 내 트리는 자리와 속마음을 남기고 알리며, 넘기기에서 건너뛰고, 순서를 저장해도 남는다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await fakeOembed(p, { [GONE_ID]: 404 });
  const key = await p.evaluate(async (ms) => (await account.save({ name: '볼 수 없음 시험', skin: 'mind', moments: ms })).key, [goneMoment(LIVE1, 'v51-gone-00001'), goneMoment(GONE_ID, 'v51-gone-00002', '사라진 영상 메모'), goneMoment(LIVE2, 'v51-gone-00003')]);
  await dev.go('/v51/tree?t=' + key);
  await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && TreePage.tree.moments.some((m) => m.gone), null, { timeout: 9000 });
  await p.waitForFunction((id) => (localStorage.getItem('lt72.ytBad') || '').includes(id), GONE_ID, { timeout: 3000 });
  const got = await p.evaluate((GONE_ID) => { const ms = TreePage.tree.moments; return { n: ms.length, ids: ms.map((m) => m.id), memo: ms.find((m) => m.id === GONE_ID).memo, gone: ms.find((m) => m.id === GONE_ID).gone, keys: Object.keys(ms.find((m) => m.id === GONE_ID)), stored: JSON.parse(localStorage.getItem('lt72.ytBad') || '{}')[GONE_ID] }; }, GONE_ID);
  const fit = await p.evaluate(({ k, bad, live }) => { const make = (key) => ({ key, mine: false, moments: [{ id: live }, { id: bad }] }); return { ours: Gone51.fit(make(k)).moments.length, other: Gone51.fit(make('other-tree-key')).moments.length }; }, { k: key, bad: GONE_ID, live: LIVE1 });
  assert.deepEqual(fit, { ours: 2, other: 1 }, '내 책장에 있는 트리는 mine 이 없어도 순간을 빼지 않는다');
  assert.deepEqual([got.n, got.ids], [3, [LIVE1, GONE_ID, LIVE2]], '내 트리는 순간을 그대로 둔다'); assert.equal(got.memo, '사라진 영상 메모', '속마음은 그대로');
  assert.equal(got.gone, 404); assert.ok(!got.keys.includes('gone') && !got.keys.includes('out'), '표시는 서버로 가지 않는 눈에 안 띄는 값'); assert.equal(got.stored?.[0], 404, '기기에 번호와 확인한 날만 적는다');
  await p.evaluate(() => TreePage.show('v51-gone-00002')); await p.waitForTimeout(200);
  const art = await p.evaluate(() => { const s = document.querySelector('#seeStill img')?.src || ''; return { art: decodeURIComponent(s).includes('지금은 볼 수 없는 영상'), gone: document.getElementById('seeGone').getClientRects().length > 0, text: document.getElementById('seeGone').innerText }; });
  assert.equal(art.art, true, '그림 자리에 지금은 볼 수 없는 영상 그림'); assert.equal(art.gone, true, '남아 있는 것을 알린다'); assert.match(art.text, /이 순간은 남아 있어요/, '그림 자리에 알린다');
  await p.evaluate(() => { TreePage.show('v51-gone-00001'); document.getElementById('seeNext').click(); });
  await p.waitForFunction(() => TreePage.at === 2, null, { timeout: 5000 });
  assert.equal(await p.evaluate(() => TreePage.now.id), LIVE2, '넘기기에서 볼 수 없는 순간을 건너뛴다');
  // 이어 보기(저절로 다음으로): 끝났다는 신호가 오기 전에 재생기가 시각을 한 번 읽어야(player.js 의 last) 끝을 알아본다
  await p.evaluate(() => { TreePage.show('v51-gone-00001'); TreePage.play('v51-gone-00001'); });
  await p.waitForFunction(() => window.__yt.players.some((x) => !x.destroyed), null, { timeout: 6000 });
  await p.waitForFunction(() => TreePage.playing && TreePage.time > TreePage.now.start + 0.3, null, { timeout: 6000 });
  await p.waitForTimeout(400);      // 재생기의 250ms 시계가 시각을 한 번 읽고 last 를 남길 때까지
  await p.evaluate(() => { const pl = window.__yt.players.filter((x) => !x.destroyed).at(-1); pl.seekTo(100); pl._set(0); });      // 영상이 끝난 것을 알린다
  await p.waitForFunction(() => TreePage.at === 2, null, { timeout: 6000 });
  assert.equal(await p.evaluate(() => TreePage.now.id), LIVE2, '이어 보기에서도 볼 수 없는 순간을 건너뛴다');
  await p.evaluate(async (k) => { await account.order(k, ['v51-gone-00003', 'v51-gone-00002', 'v51-gone-00001']); }, key);
  const after = await p.evaluate(async ({ k, id }) => { const d = await account.tree(k), bad = d.moments.find((m) => m.id === id); return { n: d.moments.length, memos: d.moments.map((m) => m.memo || ''), out: bad?.out, gone: bad?.gone, raw: JSON.stringify(d) }; }, { k: key, id: GONE_ID });
  assert.equal(after.n, 3, '순서를 바꿔 저장해도 볼 수 없는 순간이 남는다'); assert.ok(after.memos.includes('사라진 영상 메모'), '속마음도 남는다'); assert.notEqual(after.out, true); assert.ok(!after.raw.includes('"gone"'), '볼 수 없다는 표시는 서버에 없다'); assert.deepEqual(dev.errors, []);
});

test('#3376 볼 수 없는 영상: 남의 트리는 빼고 보여 주며, 모두 볼 수 없으면 그대로 두고, 원래 트리는 서버에서 그대로다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b' } }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const bdev = await device(browser, server.origin, { width: 1366, as: 'subject-b' });
  const mk = (ids) => ids.map((id, i) => goneMoment(id, 'v51-other-' + String(i + 1).padStart(5, '0')));
  const keySome = await bdev.p.evaluate(async (ms) => (await account.save({ name: '남의 트리 하나', skin: 'mind', moments: ms })).key, mk([LIVE1, GONE_ID, LIVE2]));
  const keyAll = await bdev.p.evaluate(async (ms) => (await account.save({ name: '남의 트리 둘', skin: 'mind', moments: ms })).key, mk(['goneVid0003', 'goneVid0004', 'goneVid0005']));
  const SHARE_A = 'share' + 'G'.repeat(20), SHARE_B = 'share' + 'H'.repeat(20);
  await server.publish({ subjectId: 'subject-b', treeId: keySome, shareId: SHARE_A }); await server.publish({ subjectId: 'subject-b', treeId: keyAll, shareId: SHARE_B });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await dev.go('/v51/');
  await p.evaluate((ids) => { const day = Math.floor(Date.now() / 864e5), v = {}; for (const id of ids) v[id] = [404, day]; localStorage.setItem('lt72.ytBad', JSON.stringify(v)); }, [GONE_ID, 'goneVid0003', 'goneVid0004', 'goneVid0005']);
  await dev.go('/v51/tree?t=' + SHARE_A);
  await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
  const one = await p.evaluate(() => ({ mine: TreePage.tree.mine, ids: TreePage.tree.moments.map((m) => m.id) }));
  assert.deepEqual(one, { mine: false, ids: [LIVE1, LIVE2] }, '남의 트리에서 볼 수 없는 순간을 뺀다');
  await dev.go('/v51/tree?t=' + SHARE_B);
  await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && TreePage.tree.moments.length === 3, null, { timeout: 20000 });
  assert.deepEqual(await p.evaluate(() => TreePage.tree.moments.map((m) => m.id)), ['goneVid0003', 'goneVid0004', 'goneVid0005'], '모두 볼 수 없으면 디자인대로 그대로 둔다');
  const orig = await bdev.p.evaluate(async (k) => (await account.tree(k)).moments.map((m) => m.id), keySome);
  assert.deepEqual(orig, [LIVE1, GONE_ID, LIVE2], '남의 트리 원래 순간은 서버에 그대로 있다');
  assert.deepEqual(dev.errors, []);
});

test('#3376 볼 수 없는 영상 확인: 틱톡과 다른 영상은 묻지 않고, 7일이 지난 기록은 버리고, 나가면 기기 기록을 지운다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1366, height: 900 } }), p = await ctx.newPage(), errors = []; p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(server.origin + '/v51/', { waitUntil: 'load' });
  const day = Math.floor(Date.now() / 864e5);
  await p.evaluate((day) => { localStorage.setItem('lt72.ytBad', JSON.stringify({ oldBad00001: [404, day - 8], keepBad0001: [404, day - 2] })); localStorage.setItem('lt72.ytOk', JSON.stringify({ oldOk000001: day - 8 })); }, day);
  await p.reload({ waitUntil: 'load' });
  const seen = []; await fakeOembed(p, { ytVid000001: 404, ytVid000002: 404 }, seen);
  const state = await p.evaluate(async () => { const G = globalThis.Gone51; const res = await G.check([{ id: 'ytVid000001', kind: 'youtube' }, { id: 'tikVid00001', kind: 'tiktok' }, { id: 'phoVid00001', kind: 'photo' }, 'ytVid000002']); return { old: G.has('oldBad00001'), keep: G.has('keepBad0001'), bad: [...res].sort() }; });
  assert.deepEqual(state, { old: false, keep: true, bad: ['ytVid000001', 'ytVid000002'] }, '7일 지난 기록은 버리고 새로 묻는다'); assert.deepEqual(seen.sort(), ['ytVid000001', 'ytVid000002'], '틱톡·다른 영상은 묻지 않는다(유튜브 번호 둘만 물음)');
  const cleared = await p.evaluate(async () => { const m = await import('/v51/keep.js'); m.forget({ mark: () => 'm1', held: () => [], setHeld: () => {} }); return [localStorage.getItem('lt72.ytBad'), localStorage.getItem('lt72.ytOk')]; });
  assert.deepEqual(cleared, [null, null], '나가면 기기 기록을 지운다'); assert.deepEqual(errors, []); await ctx.close();
});

test('#3376 볼 수 없는 영상: 트리를 여는 것을 막지 않고 연 뒤에 확인하며, 유튜브가 답하지 않으면 볼 수 있는 것으로 둔다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  // 답하지 않는 유튜브: 2초 뒤에야 404 로 답한다
  let release = null; const gate = new Promise((r) => { release = r; });
  await p.route(/youtube\.com\/oembed/, async (route) => { await gate; await route.fulfill({ status: 404, contentType: 'application/json', body: '{}' }); });
  const key = await p.evaluate(async (ms) => (await account.save({ name: '느린 확인 시험', skin: 'mind', moments: ms })).key, [goneMoment(GONE_ID, 'v51-slow-00001')]);
  const t0 = Date.now(); await dev.go('/v51/tree?t=' + key);
  await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 9000 });
  const opened = Date.now() - t0;
  assert.ok(opened < 3000, '트리는 확인을 기다리지 않고 열린다: ' + opened + 'ms');
  assert.equal(await p.evaluate(() => !!TreePage.tree.moments[0].gone), false, '답하기 전에는 볼 수 있는 것으로 둔다');
  release(); await p.waitForFunction(() => !!TreePage.tree.moments[0].gone, null, { timeout: 5000 });
  assert.equal(await p.evaluate(() => TreePage.tree.moments[0].gone), 404, '답이 오면 그때 표시한다');
  // 답이 아예 오지 않으면 6초 뒤 끊고 볼 수 있는 것으로 둔다(새 요청)
  const dev2 = await device(browser, server.origin, { width: 1366 }); await dev2.go('/v51/');
  await dev2.p.route(/youtube\.com\/oembed/, () => {});      // 영영 답하지 않는다
  const key2 = await dev2.p.evaluate(async (ms) => (await account.save({ name: '답 없음 시험', skin: 'mind', moments: ms })).key, [goneMoment('hangVid0001', 'v51-hang-00001')]);
  await dev2.go('/v51/tree?t=' + key2); await dev2.p.waitForTimeout(6500);
  assert.equal(await dev2.p.evaluate(() => !!TreePage.tree.moments[0].gone), false, '답하지 않으면 볼 수 있는 것으로 둔다');
  assert.deepEqual(dev.errors, []); await dev.ctx.close(); await dev2.ctx.close();
});

test('#3376 볼 수 없는 영상: 찾기와 순간 목록은 볼 수 없는 순간을 보여 주지 않는다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  const key = await p.evaluate(async (ms) => (await account.save({ name: '목록 시험', skin: 'mind', moments: ms })).key, [
    { ...goneMoment(LIVE1, 'v51-list-00001'), note: '남아있는말', videoTitle: '살아있는 제목' },
    { ...goneMoment(GONE_ID, 'v51-list-00002'), note: '없어진말', videoTitle: '없어진 제목' },
  ]);
  await p.evaluate((id) => { localStorage.setItem('lt72.ytBad', JSON.stringify({ [id]: [404, Math.floor(Date.now() / 864e5)] })); }, GONE_ID);
  await dev.go('/v51/find?q=' + encodeURIComponent('없어진말'));
  await p.waitForTimeout(2500);
  assert.equal(await p.evaluate(() => [...document.querySelectorAll('#brBody .findPic b')].map((b) => b.innerText).includes('없어진말')), false, '찾기에서 볼 수 없는 순간을 뺀다');
  await dev.go('/v51/moments');
  await p.waitForFunction(() => document.getElementById('mmGrid')?.getBoundingClientRect().height > 0, null, { timeout: 20000 });
  await p.waitForTimeout(1200);
  assert.equal(await p.evaluate(() => document.getElementById('mmGrid').innerText.includes('없어진말')), false, '순간 목록에서 볼 수 없는 순간을 뺀다');
  assert.deepEqual(dev.errors, []); await dev.ctx.close();
});

test('#3376 볼 수 없는 영상: 1분에 다섯 개 넘게 막히면 영상 탓이 아니라 유튜브가 쉬게 한 것으로 보고 되돌린다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  // 숫자 주소(127.0.0.1)에서는 규칙이 일부러 안 적는다. 이름 주소로 열어 그 규칙을 잰다
  const origin = server.origin.replace('127.0.0.1', 'lovetree.localhost');
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1366, height: 900 } }), p = await ctx.newPage(), errors = []; p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(origin + '/v51/', { waitUntil: 'load' });
  assert.equal(await p.evaluate(() => location.hostname), 'lovetree.localhost');
  const got = await p.evaluate(() => { const G = window.Gone51, ids = ['aaaaaaaaaa1', 'aaaaaaaaaa2', 'aaaaaaaaaa3', 'aaaaaaaaaa4', 'aaaaaaaaaa5'], out = []; for (const id of ids) { G.failed(id, 101); out.push(G.has(id)); } return out; });
  assert.deepEqual(got, [true, true, true, true, false], '넷까지는 적고, 다섯째에 그 1분 것은 되돌린다');
  assert.deepEqual(errors, []); await ctx.close();
});
