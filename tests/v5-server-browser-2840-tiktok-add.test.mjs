// #791 러브트리 5.1 의 틱톡 담기: 주소(긴 것 · 짧은 것) → 구간이나 통째로 → 4.1 과 같은 기록. 북마크로도 담고, 끊긴 그림은 하나씩 다시 묻는다. 가짜 재생기와 가짜 영상 정보만 쓴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, VIDEO, device, launchV5BrowserWithYouTubeFake, bookmarkFile, giveFile, bringText, bringAudit, serverTrees, span } from './helpers/v5-server-2840.mjs';
import { TT, ttUrl, installTikTokFake } from './helpers/tiktok-fake-791.mjs';
import { addMoment, createTree } from '../public/v41/domain.mjs';
import { tiktokSaveFields } from '../public/v41/video-title.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #2840 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #2840 화면 시험을 건너뜀'; }
const SKIP = (timeout) => ({ skip: REQUIRE ? false : skip, timeout });
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const THUMB = 'https://p16-sign.tiktokcdn-us.com/';
// 영상 정보 대역: 짧은 주소 abc 는 영상 1 로 풀린다. asks 에 물은 차례와 겹침을 적는다.
async function info(ctx, plan = {}) {
  const log = { asks: [], live: 0, most: 0 };
  await ctx.route('**/api/tiktok/oembed?**', async (route) => {
    const url = new URL(route.request().url()).searchParams.get('url'); log.asks.push(url); log.live += 1; log.most = Math.max(log.most, log.live);
    await new Promise((r) => setTimeout(r, 60)); log.live -= 1;
    if (plan.limit-- > 0) return route.fulfill({ status: 429, headers: { 'retry-after': '1' }, contentType: 'application/json', body: '{"error":{"code":"rate_limited"}}' });
    const id = /\/abc\/?$/.test(url) ? TT(1) : /video\/(\d{19})/.exec(url)?.[1];
    if (!id) return route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":{"code":"tiktok_not_found"}}' });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ videoId: id, title: '틱톡 무대 ' + Number(id.slice(-4)), authorName: 'artist', thumbnailUrl: THUMB + id + '.jpg', canonicalUrl: ttUrl(id) }) });
  });
  return log;
}
async function open(t, width = 1366, trees = null, plan, more = {}) {
  const server = await startV5Server({ root: SITE, ...more }), browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
  t.after(async () => { await browser.close(); await server.close(); });
  if (trees) assert.equal((await server.repo.commit({ productId: 'lovetree', subjectId: 'subject-a', doc: { version: 1, prefs: {}, trees }, expectedRevision: 0, clientKey: 'tik-seed', requestHash: 'tik-seed' })).status, 'saved');
  const d = await device(browser, server.origin, { width }); d.tt = await installTikTokFake(d.ctx, PNG); d.info = await info(d.ctx, plan); return { server, browser, d, p: d.p };
}
const up = async (d, path) => { await d.go(path); await d.p.waitForFunction(() => document.documentElement.classList.contains('up') && (!/\/tree$/.test(location.pathname) || !!TreePage.tree), null, { timeout: 20000 }); };
const until = (p, fn, arg = null, timeout = 12000) => p.waitForFunction(fn, arg, { timeout });
const paste = async (p, url) => { await p.locator('#address').fill(url); await p.locator('#address').press('Enter'); };
const stamp = '2026-12-01T00:00:00.000Z';
const row = (id, parentId, more) => ({ id, parentId, title: '제목 ' + id, note: '한마디 ' + id, emotion: '설렘', date: '2026-12-01', links: [], createdAt: stamp, relation: '', ...more });

test('#791 담기: 틱톡 주소를 알아보고, 구간과 통째로가 4.1 이 담은 것과 같은 모양으로 남는다', SKIP(180000), async (t) => {
  for (const width of [1366, 768, 390]) await t.test(String(width), async (t2) => {
    const { server, d, p } = await open(t2, width);
    await up(d, '/v51/space'); await p.evaluate(() => Composer.open()); assert.equal(await p.locator('#address').getAttribute('placeholder'), width === 390 ? '링크 붙여넣기' : '링크 붙여넣기 · 썸네일 끌어다 놓기');
    // [틱톡에서 찾기]: 디자인의 자리(유튜브에서 찾기 바로 옆)와 크기. 새 창으로 여는 링크일 뿐이고 우리 서버에 묻지 않는다
    const find = await p.evaluate(() => { const a = document.getElementById('findVideo').getBoundingClientRect(), b = document.getElementById('findTok'), r = b.getBoundingClientRect(); return [b.textContent.trim(), b.href, b.target, b.rel, Math.round(r.left - a.right), Math.round(r.top - a.top), Math.round(r.height), getComputedStyle(b).borderRadius, getComputedStyle(b).fontSize, getComputedStyle(b).padding]; }); assert.deepEqual(find, ['틱톡에서 찾기', 'https://www.tiktok.com/', '_blank', 'noopener noreferrer', 8, 0, 44, '15px', '15px', '0px 15px']);
    await p.waitForLoadState('networkidle');      // 화면이 다 열린 뒤 한 번 나가는 제재 확인이 아래의 세기에 섞이지 않게 한다
    const calls = []; p.on('request', (r) => { if (/\/api\//.test(r.url())) calls.push(r.url()); }); const [tab] = await Promise.all([d.ctx.waitForEvent('page'), p.click('#findTok')]); await tab.close(); await p.bringToFront(); assert.deepEqual(calls, []); assert.equal(d.tt.length, 1); d.tt.length = 0; await p.evaluate(() => dispatchEvent(new Event('focus'))); assert.equal(await p.evaluate(() => document.activeElement.id), 'address', '돌아오면 주소 칸이 기다린다');
    await paste(p, 'https://example.com/a'); assert.match(await p.locator('#videoWhy').textContent(), /유튜브나 틱톡 영상 주소가 아니에요/); assert.equal(d.tt.length, 0);
    // 짧은 주소: 못 푸는 것은 까닭을 말하고, 푸는 것은 튼다
    await paste(p, 'https://vm.tiktok.com/nope/'); await until(p, () => /짧은 주소에서/.test(document.getElementById('videoWhy').textContent)); assert.equal(d.tt.length, 0);
    await paste(p, 'https://vm.tiktok.com/abc/'); await until(p, () => !document.getElementById('tap').disabled); assert.match(d.tt.at(-1), new RegExp(TT(1) + '\\?'));
    assert.equal(await p.evaluate(() => [...document.querySelectorAll('#findVideo,#findAdd,#findAddPanel,#findAddScenes')].some((e) => e.getClientRects().length)), false, '유튜브만 되는 것은 보이지 않는다');
    const box = await p.locator('#screen iframe').boundingBox(); assert.ok(box.width >= 200 && box.height >= 200, JSON.stringify(box));
    await until(p, () => decks[0].time > 6); await p.click('#tap'); await p.locator('#cut').waitFor(); assert.equal(await p.locator('#cutText').isVisible(), true);
    const cut = await p.evaluate(() => [draft.start, draft.end]); await p.locator('#sentence').fill('구간 한마디'); await p.click('#save'); await until(p, () => Store.trees[0]?.moments.length === 1);
    // 통째로: 두 번째는 이미 담았다고 말한다
    await p.evaluate(() => { document.getElementById('address').value = ''; }); await paste(p, 'http://m.tiktok.com/@artist/video/' + TT(2) + '?lang=ko'); await until(p, (id) => decks[0].el.querySelector('iframe')?.src.includes(id) && !document.getElementById('whole').disabled, TT(2));
    await p.click('#whole'); await until(p, () => Store.trees[0]?.moments.length === 2); await p.locator('#capSay:not([hidden])').waitFor(); await p.click('#save'); await until(p, () => document.getElementById('detail').hidden && !document.getElementById('whole').disabled);
    await p.click('#whole'); await until(p, () => /이미/.test(document.getElementById('toast').textContent)); assert.equal(await p.evaluate(() => Store.trees[0].moments.length), 2);
    if (process.env.LT_TIK_SHOTS) await p.screenshot({ path: process.env.LT_TIK_SHOTS + '/add-' + width + '.png' });
    // 4.1 의 도메인 규칙으로 담은 것과 견준다
    const [tree] = await serverTrees(server), want = (n, more = {}) => { const base = createTree({ subject: '견줌', url: 'https://www.youtube.com/watch?v=' + VIDEO, title: 'a' }); return addMoment(base, { title: '틱톡 무대 ' + n, date: tree.moments[0].date, note: '', emotion: '', ...tiktokSaveFields({ videoId: TT(n), title: '틱톡 무대 ' + n, channel: 'artist', thumbnail: THUMB + TT(n) + '.jpg', canonicalUrl: ttUrl(TT(n)) }), ...more }, base.moments[0].id).moments.at(-1); };
    const keys = ['url', 'title', 'platform', 'videoId', 'mediaMetadata', 'startSeconds', 'endSeconds'], pick = (m) => Object.fromEntries(keys.map((k) => [k, m[k]]));
    assert.deepEqual(pick(tree.moments[0]), pick(want(1, { startSeconds: Math.floor(cut[0]), endSeconds: Math.ceil(cut[1]) }))); assert.deepEqual(pick(tree.moments[1]), pick(want(2))); assert.equal(typeof tree.moments[1].videoId, 'string');
    // 담은 자리에서 바로 튼다
    await p.click('#done'); await until(p, () => !!TreePage.tree && document.getElementById('composer').hidden); await p.evaluate(() => TreePage.play(TreePage.tree.moments[0].momentKey)); await p.locator('.ttGo:visible').click(); await until(p, (s) => TreePage.playing && TreePage.time >= s, Math.floor(cut[0]));
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); assert.deepEqual(d.errors, []);
  });
});

test('#791 4.1 과 5.1 을 오가도 기록이 같다: 이름 · 차례 · 한마디를 바꿔도 틱톡 칸은 그대로 · 놀이에는 받지 않는다', SKIP(90000), async (t) => {
  const tk = (id, parent, n, more = {}) => row(id, parent, { url: ttUrl(TT(n)), platform: 'tiktok', videoId: TT(n), startSeconds: 12, endSeconds: 34, mediaMetadata: { title: '긴 제목 '.repeat(20).trim(), channel: 'artist', source: 'www.tiktok.com', thumbnail: THUMB + n + '.jpg', vertical: true }, ...more });
  const moments = [row('yt-a-000001', null, { url: 'https://www.youtube.com/watch?v=' + VIDEO, startSeconds: 5, endSeconds: 25 }), tk('tk-b-000001', 'yt-a-000001', 1), tk('tk-c-000001', 'tk-b-000001', 2, { startSeconds: undefined, endSeconds: undefined }), row('yt-d-000001', 'tk-c-000001', { url: 'https://youtu.be/' + VIDEO })].map((m) => JSON.parse(JSON.stringify(m)));
  const { server, d, p } = await open(t, 1366, [{ id: 'tik-tree-01', subject: '틱톡', title: '틱톡 트리', openView: 'book', coverMomentId: '', coverDesign: '', inbox: false, createdAt: stamp, updatedAt: stamp, moments }]);
  await up(d, '/v51/tree?t=tik-tree-01');
  const plain = ({ parentId, note, ...m }) => m, now = async () => (await serverTrees(server))[0], was = new Map(moments.map((m) => [m.id, plain(m)]));
  await p.evaluate(() => account.rename('tik-tree-01', '바꾼 이름')); let got = await now(); assert.equal(got.title, '바꾼 이름'); assert.deepEqual(got.moments, moments, '이름만 바꾸면 순간은 한 글자도 바뀌지 않는다');
  const order = ['tk-c-000001', 'yt-a-000001', 'yt-d-000001', 'tk-b-000001']; await p.evaluate((k) => account.order('tik-tree-01', k), order); got = await now();
  assert.deepEqual(got.moments.map((m) => m.id), order); assert.deepEqual(got.moments.map((m) => m.parentId), [null, ...order.slice(0, 3)], '틱톡이 섞여도 바꾼 차례대로 이어진다'); for (const m of got.moments) assert.deepEqual(plain(m), was.get(m.id));
  await up(d, '/v51/tree?t=tik-tree-01'); assert.deepEqual(await p.evaluate(() => TreePage.tree.moments.map((m) => m.momentKey)), order);
  await p.evaluate(() => account.change('tik-tree-01', 'tk-b-000001', { note: '새 한마디' })); got = await now(); const b = got.moments.find((m) => m.id === 'tk-b-000001'); assert.equal(b.note, '새 한마디'); assert.deepEqual(plain(b), was.get('tk-b-000001'));
  // 삭제하고 되돌려도 틱톡으로 돌아온다
  const back = await p.evaluate(async () => { const m = (await account.tree('tik-tree-01')).moments[3]; await account.remove('tik-tree-01', m.momentKey); const { comments, likes, liked, put, ...x } = m; await account.restore('tik-tree-01', x, 3); return true; }); assert.ok(back);
  const r = (await now()).moments.find((m) => m.id === 'tk-b-000001'); assert.deepEqual([r.url, r.platform, r.videoId, r.startSeconds, r.endSeconds, r.mediaMetadata], [ttUrl(TT(1)), 'tiktok', TT(1), 12, 34, moments[1].mediaMetadata]);
  // 놀이에 넣을 순간을 고르는 창은 유튜브만 받는다
  await p.evaluate(() => Composer.open({ one: () => {} })); await paste(p, ttUrl(TT(1))); assert.match(await p.locator('#videoWhy').textContent(), /유튜브 주소가 아니에요/); assert.equal(d.tt.length, 0); assert.deepEqual(d.errors, []);
});

test('#791 북마크: 틱톡도 하나씩 차례로 물어 담고, 횟수에 걸리면 기다린다고 알리며, 다시 넣으면 새것만 담는다', SKIP(90000), async (t) => {
  const { server, d, p } = await open(t, 390, null, { limit: 1 }), link = (u, name) => '<DT><A HREF="' + u + '" ADD_DATE="1700000000">' + name + '</A>\n';
  const extra = '<DT><H3>틱톡 모음</H3>\n<DL><p>\n' + link(ttUrl(TT(1)), '첫 틱톡 | TikTok') + link('https://vm.tiktok.com/abc/', '') + link('https://vt.tiktok.com/nope/', '') + link(ttUrl(TT(2)), '') + '</DL><p>\n';
  await up(d, '/v51/space'); await giveFile(p, bookmarkFile('chrome', [[['무대'], ...span(1, 2)]], extra)); assert.match(await bringText(p), /틱톡 4개도 담을 수 있어요/); assert.equal(d.info.asks.length, 0, '고르기 전에는 묻지 않는다');
  for (let i = 0; i < 2; i += 1) await p.locator('#bring .brChk[aria-pressed=false]').first().click(); assert.deepEqual(await bringAudit(p), []); await p.locator('#bring .brGo').click(); await p.locator('#bring .brWays').waitFor(); await p.locator('#bring .brGo').click();
  await until(p, () => /잠깐 쉬었다가/.test(document.getElementById('bring').innerText)); await p.locator('#bring .brDone').waitFor({ timeout: 30000 }); assert.equal(d.info.most, 1, '한 번에 하나만 묻는다'); assert.equal(d.info.asks.length, 5);
  const tree = (await serverTrees(server)).find((x) => x.title === '틱톡 모음'); assert.deepEqual(tree.moments.map((m) => [m.platform, m.videoId, m.title, m.importedFrom, m.mediaMetadata.thumbnail]), [['tiktok', TT(1), '첫 틱톡', 'bookmark', THUMB + TT(1) + '.jpg'], ['tiktok', TT(2), '틱톡 무대 2', 'bookmark', THUMB + TT(2) + '.jpg']]);
  await p.locator('#bring .brGo').click(); await giveFile(p, bookmarkFile('chrome', [[['무대'], ...span(1, 2)]], extra.replace('</DL><p>\n', link(ttUrl(TT(3)), '셋째') + '</DL><p>\n')));
  assert.match(await bringText(p), /틱톡 모음/); assert.deepEqual(d.errors, []);
});

test('#791 둘러보기와 러비 화면: 틱톡만 있는 트리도 빠지지 않고 유튜브 그림 주소로 깨지지 않는다', SKIP(60000), async (t) => {
  const moments = [1, 2].map((n, i) => row('tk-' + n + '-000001', i ? 'tk-1-000001' : null, { url: ttUrl(TT(n)), platform: 'tiktok', videoId: TT(n), mediaMetadata: { title: '틱톡 ' + n, vertical: true, thumbnail: THUMB + n + '.jpg' } }));
  const { server, browser, d, p } = await open(t, 1366, [{ id: 'tik-tree-01', subject: '틱톡', title: '틱톡만 있는 트리', openView: 'book', coverMomentId: 'tk-1-000001', coverDesign: '', inbox: false, createdAt: stamp, updatedAt: stamp, moments: moments.map((m) => ({ ...m, startSeconds: 10, endSeconds: 40 })) }], undefined, { realFeed: true });
  await server.publish({ treeId: 'tik-tree-01' }); const bad = []; p.on('request', (r) => { if (/ytimg\.com\/vi\/(n0|undefined|\/)/.test(r.url())) bad.push(r.url()); });
  await up(d, '/v51/space'); const got = await p.evaluate(async () => { await Safe.ready(); const r = await Pool.shares({ sort: 'latest' }); return r.rows.map((x) => [x.name, x.moments[0].kind, x.moments[0].poster]); }); assert.deepEqual(got, [['틱톡만 있는 트리', 'tiktok', THUMB + '1.jpg']]);
  await up(d, '/v51/trees'); await p.getByText('틱톡만 있는 트리').first().waitFor({ timeout: 15000 }); const e = await device(browser, server.origin, { width: 390, as: 'subject-b' }); await installTikTokFake(e.ctx, PNG); await up(e, '/v51/lovee?n=tester_a'); await until(e.p, (u) => [...document.querySelectorAll('#loveePage img')].some((i) => i.src.startsWith(u)), THUMB);
  // 운영과 같은 공개 순간 목록에서도 빠지지 않고, 넘겨 보기는 그림에서 기다리다 누르면 정한 초부터 튼다
  await up(e, '/v51/moments'); await until(e.p, (u) => [...document.querySelectorAll('#momentsPage img, #moments img, main img')].some((i) => i.src.startsWith(u)), THUMB, 15000);
  const asked = await installTikTokFake(e.ctx, PNG); await up(e, '/v51/reel'); await e.p.locator('#rlSlot .ttGo').waitFor({ timeout: 15000 }); assert.equal(asked.length, 0); await e.p.locator('#rlSlot .ttGo').click(); await until(e.p, () => Reel.film.playing() && Reel.film.time >= 10); assert.equal(asked.length, 1);
  assert.deepEqual([bad, d.tt.length, d.errors, e.errors], [[], 0, [], []]);
});

test('#791 그림: 끊긴 것만 하나씩 다시 묻고, 못 받으면 대신할 그림을 두며, 카드에 디자인에 없는 표시를 달지 않는다', SKIP(60000), async (t) => {
  const moments = [1, 2].map((n, i) => row('tk-' + n + '-000001', i ? 'tk-1-000001' : null, { url: ttUrl(TT(n)), platform: 'tiktok', videoId: TT(n), mediaMetadata: { title: '틱톡 ' + n, vertical: true, thumbnail: THUMB + 'old-' + n + '.jpg' } }));
  const { d, p } = await open(t, 1366, [{ id: 'tik-tree-01', subject: '틱톡', title: '틱톡 트리', openView: 'book', coverMomentId: '', coverDesign: '', inbox: false, createdAt: stamp, updatedAt: stamp, moments }]);
  await d.ctx.route(/tiktokcdn-us\.com\/(old-|730000000000000)/, (route) => (/old-|0002\.jpg/.test(route.request().url()) ? route.fulfill({ status: 403, body: '' }) : route.fulfill({ status: 200, contentType: 'image/png', body: PNG })));
  await up(d, '/v51/tree?t=tik-tree-01'); await until(p, (u) => document.querySelector('#seeStill img').src === u, THUMB + TT(1) + '.jpg'); await p.evaluate(() => TreePage.show('tk-2-000001')); await until(p, () => document.querySelector('#seeStill img').src.startsWith('data:image/svg')); await p.waitForTimeout(700);
  assert.deepEqual([d.info.most, new Set(d.info.asks).size, d.info.asks.length], [1, 2, 2], '같은 그림은 한 번만, 하나씩 묻는다'); assert.equal(d.tt.length, 0, '그림을 물을 때 재생기를 부르지 않는다');
  await p.evaluate(() => { TreePage.tree.skin = 'mind'; delete TreePage.tree.skinFree; TreePage.repaint(); }); await p.waitForTimeout(400);
  const mark = await p.evaluate(() => { let n = 0; (function w(r) { for (const e of r.querySelectorAll('*')) { if (getComputedStyle(e, '::after').content === '"TikTok"') n += 1; if (e.shadowRoot) w(e.shadowRoot); } })(document); return { n, stage: getComputedStyle(document.getElementById('seeStage'), '::after').content }; }); assert.deepEqual(mark, { n: 0, stage: 'none' });
  assert.deepEqual(d.errors, []);
});

// ---- #3222: 저장은 누른 그때의 트리로 간다(5 와 5.1) ----
const PICK = (v) => async (p, name) => { if (v === 'v51') await p.locator('.capTrees button', { hasText: name }).first().click(); else { await p.locator('#person').fill(name); } };
const NAMED = (p) => p.evaluate(() => (document.getElementById('existingName').hidden ? document.getElementById('person').value : document.getElementById('existingName').textContent));
const ready3 = async (p, id) => { await p.locator('#address').fill(/^https/.test(id) ? id : 'https://youtu.be/' + id); await p.locator('#address').press('Enter'); await p.locator('#whole:not([disabled])').waitFor({ timeout: 12000 }); };
const held3 = async (server) => Object.fromEntries((await serverTrees(server)).map((x) => [x.title, x.moments.length]));
const has3 = async (p, server, want, say) => { let got; for (let i = 0; i < 60; i += 1) { got = await held3(server); if (JSON.stringify(got) === JSON.stringify(want)) return; await p.waitForTimeout(100); } assert.deepEqual(got, want, say); };
const compose3 = async (p) => { await p.evaluate(() => Composer.open()); await p.waitForFunction(() => Composer.on && !document.getElementById('composer').hidden); };
const shut3 = async (p) => { await p.locator('#close').click(); await p.waitForFunction(() => !Composer.on, null, { timeout: 8000 }); };
const seed3 = () => ['가트리', '나트리'].map((title, i) => ({ id: 'seed-tree-' + i, title, description: '', parentId: null, coverMode: 'latest', coverMomentId: null, createdAt: stamp, updatedAt: stamp, moments: [row('seed-m-' + i, null, { url: 'https://www.youtube.com/watch?v=' + VIDEO })] }));
const isCommit = (r) => r.method() !== 'GET' && /\/api\/workspace/.test(new URL(r.url()).pathname);
// 담은 뒤 목록을 다시 읽는 일(Store.load)은 놀이 기록까지 받아야 끝난다.
const isList = (r) => r.method() === 'GET' && /\/api\/v5\/plays$/.test(new URL(r.url()).pathname);

for (const v of ['v51', 'v5']) test('#3222 이어 담기 ' + v + ': 앞의 답이 늦게 오거나 저장이 실패해도 누른 그때의 트리에 담기고, 새 트리도 하나만 생긴다', SKIP(100000), async (t) => {
  const { server, d, p } = await open(t, 390, seed3()), pick = PICK(v);
  await up(d, '/' + v + '/space');
  const want = { 가트리: 1, 나트리: 1 };
  // 1) 저장 답 · 트리 목록 답이 다시 연 뒤에 온다. 새로 고른 트리는 그대로이고 다음 순간은 그 트리로 간다.
  for (const [say, match, a, b] of [['저장 답', isCommit, 'aaaaaaaaaa1', 'aaaaaaaaaa2'], ['목록 답', isList, 'aaaaaaaaaa3', 'aaaaaaaaaa4']]) {
    let free, wait = false, caught = 0; const gate = new Promise((r) => { free = r; });
    const slow = async (route) => { if (!wait || !match(route.request())) return route.fallback(); caught += 1; const got = await route.fetch(); await gate; return route.fulfill({ response: got }).catch(() => {}); };
    await p.route('**/api/**', slow);
    await compose3(p); await pick(p, '가트리'); await ready3(p, a);
    wait = true; await p.locator('#whole').click();
    for (let i = 0; i < 80 && !caught; i += 1) await p.waitForTimeout(50);
    assert.ok(caught, say + '을 붙잡았다'); wait = false;
    await shut3(p); await compose3(p); await pick(p, '나트리'); await ready3(p, b);
    free(); want.가트리 += 1; await p.waitForTimeout(900);
    assert.equal(await NAMED(p), '나트리', say + '이 늦게 와도 고른 트리는 그대로');
    await p.locator('#whole:not([disabled])').click(); want.나트리 += 1;
    await has3(p, server, want, say + ': 누른 트리에 담긴다');
    if (v === 'v51') await p.locator('#detail').waitFor({ state: 'visible', timeout: 8000 });
    await shut3(p); await p.unroute('**/api/**', slow);
  }
  // 2) 저장이 실패해 다시 누르면 처음 누른 트리로 간다.
  let broken = 1; const fails = async (route) => (isCommit(route.request()) && broken-- > 0 ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":{"code":"server_error"}}' }) : route.fallback());
  await p.route('**/api/**', fails);
  await compose3(p); await pick(p, '가트리'); await ready3(p, 'aaaaaaaaaa5'); await p.locator('#whole').click();
  if (v === 'v51') {
    await p.locator('#capWhy button').waitFor({ timeout: 8000 }); await pick(p, '나트리'); assert.equal(await NAMED(p), '나트리');
    await p.locator('#capWhy button').click(); want.가트리 += 1; await has3(p, server, want, '[다시 시도]는 처음 누른 트리로');
    assert.equal(await NAMED(p), '가트리', '화면도 담긴 트리를 가리킨다'); await p.locator('#detail').waitFor({ state: 'visible', timeout: 8000 });
  } else {
    await p.waitForFunction(() => document.getElementById('toast').textContent === '다시 시도해 주세요', null, { timeout: 8000 });
    await p.locator('#whole:not([disabled])').click(); want.가트리 += 1; await has3(p, server, want, '다시 눌러도 처음 누른 트리로');
  }
  await shut3(p); await p.unroute('**/api/**', fails);
  // 3) 새 트리를 만드는 답이 늦는 사이 같은 이름으로 또 담아도 트리는 하나다.
  let free, wait = true, caught = 0; const gate = new Promise((r) => { free = r; });
  const slow = async (route) => { if (!wait || !isCommit(route.request())) return route.fallback(); caught += 1; const got = await route.fetch(); await gate; return route.fulfill({ response: got }).catch(() => {}); };
  await p.route('**/api/**', slow);
  await compose3(p); await p.locator('#person').fill('다트리'); await ready3(p, 'aaaaaaaaaa6'); await p.locator('#whole').click();
  for (let i = 0; i < 80 && !caught; i += 1) await p.waitForTimeout(50); wait = false;
  await shut3(p); await compose3(p); await p.locator('#person').fill('다트리'); await ready3(p, 'aaaaaaaaaa7'); await p.locator('#whole').click();
  await p.waitForTimeout(300); free(); want.다트리 = 2;
  let last = null; for (let i = 0; i < 60; i += 1) { last = (await serverTrees(server)).filter((x) => x.title === '다트리').map((x) => x.moments.length); if (last.length === 1 && last[0] === 2) break; await p.waitForTimeout(100); }
  assert.deepEqual(last, [2], '새 트리는 하나이고 둘 다 담겼다');
  await p.unroute('**/api/**', slow); assert.deepEqual(d.errors, []); await d.ctx.close();
});

test('#3222 이어 담기: 틱톡 영상 정보를 기다리는 사이 다른 트리를 눌러도 처음 누른 트리에 담긴다', SKIP(60000), async (t) => {
  const { server, d, p } = await open(t, 390, seed3());
  let free; const gate = new Promise((r) => { free = r; });
  await d.ctx.route('**/api/tiktok/oembed?**', async (route) => { await gate; await route.fallback(); });
  await up(d, '/v51/space'); await compose3(p); await PICK('v51')(p, '가트리'); await ready3(p, ttUrl(TT(1)));
  await p.locator('#whole').click(); await PICK('v51')(p, '나트리'); assert.equal(await NAMED(p), '가트리'); free();
  await has3(p, server, { 가트리: 2, 나트리: 1 }, '누른 그때의 트리'); assert.deepEqual(d.errors, []); await d.ctx.close();
});
