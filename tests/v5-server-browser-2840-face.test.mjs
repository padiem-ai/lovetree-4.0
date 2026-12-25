// #3213 5.1 에서 고른 캐릭터: 서버에 저장되고, 기기를 바꿔도 같고, 다른 러비에게는 서버가 알려 준 것만 보인다. /v5/ 는 전과 같다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, device } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';

const opts = { skip: REQUIRE ? false : skip, timeout: 120000 }, P = 'lovetree';
const HANDLES = Object.fromEntries('abcde'.split('').map((x) => ['subject-' + x, 'tester_' + x]));
const begin = async (t, more = {}) => { const server = await startV5Server({ root: SITE, handles: { ...HANDLES }, ...more }), browser = await launchBrowser(); t.after(async () => { await browser.close(); await server.close(); }); return { server, browser }; };
const up = async (dev, path = '/v51/') => { await dev.go(path); await dev.p.waitForFunction(() => typeof Store === 'object' && !!Store.nick && document.documentElement.classList.contains('up') && typeof Lovee === 'object', null, { timeout: 20000 }); };
const puts = (p) => { const sent = []; p.on('request', (r) => { if (/\/api\/v5\/character/.test(r.url()) && r.method() === 'PUT') sent.push(r.postData()); }); return sent; };
const mine = (p) => p.evaluate(() => [Store.me.characterId, localStorage.getItem('lt5.lemon')]);
const until = async (read, want) => { for (let i = 0; i < 80; i += 1) { if (await read() === want) return; await new Promise((ok) => setTimeout(ok, 100)); } assert.equal(await read(), want); };
const as = (dev, server, id) => dev.ctx.addCookies([{ name: 'lt5test', value: id, url: server.origin }]);

test('#3213 고른 캐릭터는 서버에 저장되어 기기를 바꿔도 같고, 고르는 자리에 남에게도 보인다고 적혀 있다', opts, async (t) => {
  const { server, browser } = await begin(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, sent = puts(p);
  await up(dev); assert.deepEqual(await mine(p), ['wave', null], '처음에는 고른 것이 없다'); assert.deepEqual(server.characters, {});
  await p.evaluate(() => LT.me()); await p.locator('#me[open] #meLemons button').nth(1).waitFor();
  assert.equal(await p.locator('#meFaceSay').innerText(), '고른 얼굴은 다른 러비에게도 보여요'); assert.equal(await p.locator('#meFaceSay').count(), 1);
  await p.locator('#meLemons button').nth(1).click(); await until(() => server.characters['subject-a'], 'heart');
  await p.waitForFunction(() => document.querySelector('#meLemons button[aria-pressed=true]')?.getAttribute('aria-label') === 'heart');
  assert.deepEqual([sent, await mine(p), await p.locator('#meFaceSay').count()], [['{"characterId":"heart"}'], ['heart', 'heart'], 1]);
  for (const [width, height] of [[390, 844], [768, 1024], [1366, 900]]) {
    await p.setViewportSize({ width, height }); await p.waitForTimeout(60);
    assert.deepEqual(await p.evaluate(() => { const d = document.getElementById('me').getBoundingClientRect(), s = document.getElementById('meFaceSay').getBoundingClientRect(); return [s.left >= d.left - 1 && s.right <= d.right + 1, s.height > 10, document.documentElement.scrollWidth - innerWidth <= 0]; }), [true, true, true], '한 줄이 창 안에 있다 ' + width);
  }
  // 저장하지 못하면 바꾸지 않고 알린다
  await p.setViewportSize({ width: 1366, height: 900 }); await p.route('**/api/v5/character', (r) => r.fulfill({ status: 500, json: { error: { code: 'internal_error' } } }));
  await p.locator('#meLemons button').nth(4).click(); await p.waitForFunction(() => /다시/.test(document.getElementById('toast')?.textContent || ''));
  assert.deepEqual([await mine(p), server.characters['subject-a']], [['heart', 'heart'], 'heart']); await p.unroute('**/api/v5/character');
  // 다른 기기(빈 저장소)에서 들어오면 서버의 것이 온다. 올리는 일은 없다.
  const other = await device(browser, server.origin, { width: 390 }), sent2 = puts(other.p); await up(other);
  assert.deepEqual([await mine(other.p), sent2], [['heart', 'heart'], []]);
  await up(other, '/v51/space'); await other.p.waitForFunction(() => /heart\.png$/.test(document.querySelector('#space img')?.src || '') || [...document.querySelectorAll('#space img')].some((i) => /heart\.png$/.test(i.src)));
  assert.deepEqual([dev.errors, other.errors], [[], []]);
});

test('#3213 이 기기에만 있던 전의 고른 값은 5.1 에 들어올 때 한 번 올리고, 다른 회원이 고른 값은 올리지도 보이지도 않으며, /v5/ 는 서버에 묻지 않는다', opts, async (t) => {
  const { server, browser } = await begin(t), dev = await device(browser, server.origin, { width: 1366, as: 'subject-b' }), { p } = dev, sent = puts(p);
  // /v5/ 에서 고른다: 전처럼 이 기기에만 둔다
  await p.evaluate(() => Store.lemon('glasses')); assert.deepEqual([await mine(p), sent, server.characters], [['glasses', 'glasses'], [], {}], '/v5/ 는 서버에 저장하지 않는다');
  await up(dev); await until(() => server.characters['subject-b'], 'glasses'); await up(dev); await up(dev, '/v51/space');
  assert.deepEqual([sent, await mine(p)], [['{"characterId":"glasses"}'], ['glasses', 'glasses']], '한 번만 올린다');
  // 같은 기기에 다른 회원이 들어온다: 고르지 않은 얼굴을 고른 것처럼 보이지 않고 올리지도 않는다
  await as(dev, server, 'subject-d'); await up(dev); await p.waitForFunction(() => Store.nick === 'tester_d');
  assert.deepEqual([(await mine(p))[0], sent.length, server.characters['subject-d']], ['wave', 1, undefined]);
  await p.evaluate(() => LT.me()); await p.locator('#me[open] #meLemons button').nth(3).click(); await until(() => server.characters['subject-d'], 'laugh');
  await as(dev, server, 'subject-b'); await up(dev); await p.waitForFunction(() => Store.nick === 'tester_b'); assert.deepEqual([await mine(p), sent.length], [['glasses', 'glasses'], 2], '돌아오면 서버의 내 것이다');
  assert.deepEqual(server.characters, { 'subject-b': 'glasses', 'subject-d': 'laugh' }); assert.deepEqual(dev.errors, []);
});

test('#3213 다른 러비의 얼굴: 서버가 별명과 함께 알려 준 캐릭터만 그리고, 고르지 않은 러비는 이름 첫 글자다', opts, async (t) => {
  const { server, browser } = await begin(t, { characters: { 'subject-c': 'sleep' } });
  for (const x of ['b', 'c']) {      // 공개 트리가 있어야 팔로우 목록에 나온다
    const id = 'subject-' + x, moments = [0, 1, 2].map((i) => ({ id: x + 'm' + i, url: 'https://www.youtube.com/watch?v=' + ('v' + x + i).padEnd(11, 'a'), title: '영상', startSeconds: 1, endSeconds: 9, note: '', emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: '2026-12-20T00:00:00.000Z', parentId: i ? x + 'm0' : null }));
    const res = await fetch(server.origin + '/api/workspace', { method: 'PATCH', headers: { cookie: 'lt5test=' + id, origin: server.origin, 'content-type': 'application/json' }, body: JSON.stringify({ expectedRevision: 0, clientKey: 'seed-' + x, expectedSubject: id, trees: { upsert: [{ id: 'tree-' + x, subject: '나', title: '트리', openView: 'book', coverMomentId: '', coverDesign: '', inbox: false, createdAt: '2026-12-20T00:00:00.000Z', updatedAt: '2026-12-20T00:00:00.000Z', moments }], remove: [] } }) });
    assert.equal(res.status, 200); await server.publish({ subjectId: id, treeId: 'tree-' + x, shareId: 'share' + x.repeat(20) });
    server.followRepo.seed({ productId: P, followerSubjectId: 'subject-a', followeeSubjectId: id });
  }
  const dev = await device(browser, server.origin, { width: 390 }), { p } = dev; await up(dev, '/v51/space');
  assert.equal(await p.evaluate(() => Lovee.avatar('tester_e').className.includes('faced')), false, '모르는 러비는 첫 글자');
  await p.evaluate(() => account.follows());
  const look = () => p.evaluate(() => ['tester_b', 'tester_c'].map((who) => { const i = Lovee.avatar(who); document.body.append(i); const c = getComputedStyle(i), out = [i.textContent, i.dataset.face || '', /\/v5\/lemon\/(\w+)\.png/.exec(c.backgroundImage)?.[1] || '', c.fontSize === '0px' && c.backgroundSize.startsWith('86%') && c.backgroundRepeat === 'no-repeat']; i.remove(); return out; }));
  assert.deepEqual(await look(), [['T', '', '', false], ['T', 'sleep', 'sleep', true]], '고른 c 만 얼굴이고, 고르지 않은 b 는 첫 글자다');
  // b 가 고른 뒤 다시 읽으면 바뀐다. 서버에 없는 값은 받지 않는다.
  server.characters['subject-b'] = 'rewind'; await p.evaluate(() => { ServerApi.learnFaces({ handle: 'tester_e', characterId: 'tori' }); ServerApi.learnFaces({ handle: 'tester_e' }); });
  await up(dev, '/v51/space'); await p.evaluate(() => account.follows());
  assert.deepEqual([(await look())[0], await p.evaluate(() => ServerApi.face('tester_e'))], [['T', 'rewind', 'rewind', true], '']);
  assert.deepEqual(dev.errors, []);
});

test('#3213 저장할 칸이 아직 없는 서버: 고르면 전처럼 이 기기에 남고 오류가 없다', opts, async (t) => {
  const { server, browser } = await begin(t, { characterColumn: false }), dev = await device(browser, server.origin, { width: 390 }), { p } = dev, sent = puts(p); await up(dev);
  await p.evaluate(() => LT.me()); await p.locator('#me[open] #meLemons button').nth(2).click();
  await p.waitForFunction(() => document.querySelector('#meLemons button[aria-pressed=true]')?.getAttribute('aria-label') === 'sleep');
  assert.deepEqual([await mine(p), sent.length, server.characters], [['sleep', 'sleep'], 1, {}]); await up(dev); assert.deepEqual([(await mine(p))[0], dev.errors], ['sleep', []]);
});

test('#3213 차단한 러비: 고른 러비는 그 얼굴, 고르지 않은 러비와 캐릭터를 주지 않는 서버에서는 첫 글자다', opts, async (t) => {
  const { server, browser } = await begin(t, { characters: { 'subject-c': 'heart' } });
  for (const x of 'bc') await server.communityRepo.blockOwner({ productId: P, blockerSubjectId: 'subject-a', blockedSubjectId: 'subject-' + x });
  const dev = await device(browser, server.origin, { width: 390 }), { p } = dev;
  const list = async () => { await up(dev, '/v51/space'); await p.evaluate(() => Mine.open('blocks')); await p.locator('#safeBlocks .sfLine').nth(1).waitFor(); return p.locator('#safeBlocks .sfLine').evaluateAll((l) => l.map((x) => [x.querySelector('b').textContent, x.querySelector('.avatar').dataset.face || x.querySelector('.avatar').textContent]).sort()); };
  assert.deepEqual(await list(), [['tester_b', 'T'], ['tester_c', 'heart']]);
  // 앞서 배포된 서버: 별명만 온다
  await p.route('**/api/community/me/blocks', (r) => r.fulfill({ json: { items: [{ handle: 'tester_b' }, { handle: 'tester_c' }] } }));
  assert.deepEqual(await list(), [['tester_b', 'T'], ['tester_c', 'T']]); assert.deepEqual(dev.errors, []);
});
