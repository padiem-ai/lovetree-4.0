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

test('#3213 고르는 화면은 디자인과 같이 일곱이고, 일곱째도 서버에 저장되어 내 트리의 친구가 되며, /v5/ 는 여섯 그대로다', opts, async (t) => {
  const { server, browser } = await begin(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await up(dev);
  await p.evaluate(() => LT.me()); await p.locator('#me[open] #meLemons button').nth(6).waitFor(); await p.locator('#me .meTaste span').first().waitFor();
  assert.deepEqual(await p.locator('#meLemons button').evaluateAll((l) => l.map((b) => b.getAttribute('aria-label'))), ['wave', 'heart', 'sleep', 'laugh', 'glasses', 'phones', 'rewind']);
  for (const [width, height, cols] of [[390, 844, 7], [760, 1024, 7], [768, 1024, 7], [1366, 900, 7]]) { await p.setViewportSize({ width, height }); assert.equal(await p.evaluate(() => getComputedStyle(document.getElementById('meLemons')).gridTemplateColumns.split(' ').length), cols, '한 줄의 수 ' + width); }
  await p.locator('#meLemons button').nth(6).click(); await until(() => server.characters['subject-a'], 'rewind');
  await p.waitForFunction(() => document.querySelector('#meLemons button[aria-pressed=true]')?.getAttribute('aria-label') === 'rewind'); assert.deepEqual(await mine(p), ['rewind', 'rewind']); assert.match(await p.locator('#mePic').getAttribute('src'), /rewind\.png$/);
  const other = await device(browser, server.origin, { width: 390 }); await up(other); assert.deepEqual(await mine(other.p), ['rewind', 'rewind'], '다른 기기');
  assert.deepEqual(await p.evaluate(async () => { const { lemon } = await import('/v51/limone/pals51.js'), tree = { name: '내 트리', characterId: Store.me.characterId, moments: [] }; return [asTree(tree).who, /rewind/.test(lemon(asTree(tree).who))]; }), [6, true], '내 트리의 친구가 다른 얼굴로 바뀌지 않는다');
  // /v5/: 일곱째를 받지 않고, 고르는 화면도 여섯이다
  await dev.go('/v5/'); await p.waitForFunction(() => typeof Store === 'object' && !!Store.nick); await p.evaluate(() => LT.me()); await p.locator('#me[open] #meLemons button').first().waitFor();
  assert.deepEqual([await p.locator('#meLemons button').count(), await p.evaluate(() => Store.me.characterId), await p.evaluate(() => Store.lemon('rewind').then(() => 'ok', () => 'no')), server.characters['subject-a']], [6, 'wave', 'no', 'rewind']);
  assert.deepEqual([dev.errors, other.errors], [[], []]);
});

test('#3213 러비의 얼굴이 나오는 자리: 고른 러비는 그 얼굴, 고르지 않은 러비는 첫 글자이고, 러비 한 명의 머리와 [팔로우 중]은 늘 첫 글자다', opts, async (t) => {
  const { server, browser } = await begin(t, { realFeed: true, characters: { 'subject-c': 'rewind', 'subject-d': 'heart' } });
  const ask = async (who, path, method, body, ok = 200) => { const res = await fetch(server.origin + path, { method, headers: { cookie: 'lt5test=subject-' + who, origin: server.origin, 'idempotency-key': ('face-' + who + path).replace(/\W/g, '-').slice(0, 60), ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); assert.equal(res.status, ok, who + ' ' + path); };
  for (const x of 'abcde') {
    const id = 'subject-' + x, moments = Array.from({ length: { b: 5, c: 4 }[x] || 3 }, (_, i) => ({ id: x + 'm' + i, url: 'https://www.youtube.com/watch?v=' + (['dQw4w9WgXcQ', 'abcdef12345', 'zyxwv987654'][i] || ('v' + x + i).padEnd(11, 'a')), title: '에이티즈 여상 직캠', startSeconds: 10 * (i + 1), endSeconds: 10 * (i + 1) + 8, note: '', emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: '2026-12-20T00:00:00.000Z', parentId: i ? x + 'm0' : null }));
    await ask(x, '/api/workspace', 'PATCH', { expectedRevision: 0, clientKey: 'seed-' + x, expectedSubject: id, trees: { upsert: [{ id: 'tree-' + x, subject: '에이티즈', title: x + ' 트리', openView: 'book', coverMomentId: '', coverDesign: '', inbox: false, createdAt: '2026-12-20T00:00:00.000Z', updatedAt: '2026-12-20T00:00:00.000Z', moments }], remove: [] } });
    await server.publish({ subjectId: id, treeId: 'tree-' + x, shareId: 'share' + x.repeat(20) }); await server.consentsRepo.saveMatchPrefs({ productId: P, subjectId: id, matchOn: true, treeIds: ['tree-' + x] });
  }
  for (const x of 'bcd') { await ask('a', '/api/community/follows/tester_' + x, 'PUT'); await ask(x, '/api/community/follows/tester_a', 'PUT'); await ask(x, '/api/v5/collects', 'PUT', { person: 'yeosang', on: true }); }
  for (const x of 'bc') await ask(x, '/api/community/shares/share' + 'a'.repeat(20) + '/moments/am0/comments', 'POST', { body: x + ' 의 댓글' }, 201);
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await p.addInitScript(() => { localStorage.setItem('lt72.how.tpl.kin', '1'); localStorage.setItem('lt72.how.all', '1'); });
  // 보이는 얼굴마다 [별명, 캐릭터(없으면 첫 글자)]
  const faces = async (sel, n) => {
    const read = () => p.evaluate((sel) => [document, document.getElementById('arcade')?.shadowRoot].filter(Boolean).flatMap((r) => [...r.querySelectorAll(sel)]).filter((e) => e.offsetWidth).map((e) => { const c = getComputedStyle(e), pic = /\/lemon\/(\w+)\.png/.exec(c.backgroundImage)?.[1]; return [/tester_\w/.exec(e.parentElement.innerText)?.[0], pic && c.fontSize === '0px' && c.backgroundSize.startsWith('86%') ? pic : parseFloat(c.fontSize) > 8 ? e.textContent : '빈칸']; }), sel);
    for (let i = 0; i < 80 && (await read()).length < n; i += 1) await p.waitForTimeout(100);
    return Object.fromEntries((await read()).sort());
  };
  const BCD = { tester_b: 'T', tester_c: 'rewind', tester_d: 'heart' };
  await up(dev, '/v51/space'); await p.evaluate(() => document.getElementById('bell').click()); assert.deepEqual(await faces('#bellPop .news .avatar', 3), BCD, '종의 [나에게] 팔로우 소식');
  await up(dev, '/v51/space'); await p.evaluate(() => document.getElementById('bell').click()); await p.locator('#bellPop .bellTabs button').nth(1).click(); assert.deepEqual(await faces('#bellPop .story .avatar', 3), BCD, '종의 [팔로우]');
  await up(dev, '/v51/space'); await p.evaluate(() => Mine.open('fans')); assert.deepEqual(await faces('.sfLine .avatar', 3), BCD, '나를 팔로우한 러비');
  await up(dev, '/v51/space'); await p.evaluate(() => Mine.open('follow')); assert.deepEqual(await faces('.mnRow .avatar', 3), BCD, '내가 팔로우한 러비');
  await up(dev, '/v51/space'); await p.locator('#jnRow .jnFace').first().waitFor(); await p.evaluate(() => import('/v51/journey.js').then(async (j) => { await j.ready; j.open(Space51.crowd()[0][0]); })); assert.deepEqual(await faces('#journey .rvTop .avatar', 4), { ...BCD, tester_e: 'T' }, '기록 창의 넷');
  await up(dev, '/v51/trees'); assert.deepEqual(await faces('#treesPage .coverFoot .avatar', 5), { tester_a: 'T', ...BCD, tester_e: 'T' }, '트리 카드의 주인');
  await up(dev, '/v51/p/yeosang'); assert.deepEqual(await faces('.pnLovee .avatar', 3), BCD, '사람을 모으는 러비');
  await up(dev);
  // 대문이 보여도 놀이판은 아직 등록 중일 수 있다. 여기서는 목록을 거치지 않고 직접 부른다.
  await p.waitForFunction(() => typeof globalThis.Arcade?.open === 'function');
  await p.evaluate(() => Arcade.open('kin', { plain: true })); assert.deepEqual(await faces('.lovees .avatar', 4), { ...BCD, tester_e: 'T' }, '닮은 러비');
  // 넘겨 보기: 트리마다의 주인과 댓글
  await up(dev, '/v51/reel'); const met = {};
  for (const x of 'abcde') { await p.evaluate((who) => LT.go('/reel', { range: { kind: 'who', key: who, label: who } }), 'tester_' + x); await p.waitForFunction((who) => document.getElementById('rlPerson').textContent === who, 'tester_' + x); Object.assign(met, await faces('#rlFace', 1)); }
  assert.deepEqual(met, { tester_a: 'T', ...BCD, tester_e: 'T' }, '넘겨 보기의 트리 주인');
  await p.evaluate(() => LT.go('/reel', { range: { kind: 'who', key: 'tester_a', label: 'tester_a' } })); await p.waitForFunction(() => document.getElementById('rlPerson').textContent === 'tester_a');
  for (let i = 0; i < 6 && !(await p.evaluate(() => Number(document.querySelector('#rl_talk small')?.textContent) > 0)); i += 1) { await p.locator('#rlDown').click(); await p.waitForTimeout(60); }
  await p.locator('#rl_talk').click(); await p.locator('#rlPanel .talks li').nth(1).waitFor();
  assert.deepEqual(await p.locator('#rlPanel .talks li').evaluateAll((l) => l.map((x) => [/tester_\w/.exec(x.innerText)[0], /(\w+)\.png/.exec(x.querySelector('.face').src || '')?.[1] || x.querySelector('.face').className]).sort()), [['tester_b', 'face dotFace'], ['tester_c', 'rewind']], '댓글: 고르지 않은 러비는 전처럼 빛깔 동그라미');
  // 늘 첫 글자인 두 자리: 앞에서 캐릭터를 기억했어도 같다. [팔로우 중]은 멈춘 장면을 못 읽을 때만 첫 글자가 나온다.
  await p.route('**/api/public/moments**', (r) => r.fulfill({ json: { items: [] } })); await up(dev, '/v51/lovees'); await p.evaluate(() => account.follows());
  assert.equal(await p.evaluate(() => ServerApi.face('tester_c')), 'rewind'); assert.deepEqual(await faces('#lvFollowing .lfDot .avatar', 3), { tester_b: 'T', tester_c: 'T', tester_d: 'T' }, '[팔로우 중]'); await p.unroute('**/api/public/moments**');
  await p.evaluate(() => LT.go('/lovee?n=tester_c')); assert.deepEqual(await faces('#loveePage .lvTop .avatar', 1), { tester_c: 't' }, '러비 한 명의 머리'); assert.equal(await p.evaluate(() => ServerApi.face('tester_c')), 'rewind');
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

test('#3213 캐릭터를 저장하는 동안 메뉴를 닫거나 다른 화면으로 가도 메뉴를 다시 열지 않고, 고른 얼굴은 화면에 남는다', opts, async (t) => {
  const { server, browser } = await begin(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await up(dev, '/v51/space');
  const gates = [];
  const hold = async (route) => { if (route.request().method() !== 'PUT') return route.continue(); await new Promise((ok) => gates.push(ok)); await route.continue(); };
  await p.route('**/api/v5/character', hold);
  const release = () => { const ok = gates.shift(); assert.ok(ok, '붙잡은 저장 요청이 있다'); ok(); };
  const open = async () => { await p.evaluate(() => LT.me()); await p.locator('#me[open] #meLemons button').first().waitFor(); };
  const onSpace = () => p.waitForFunction(() => [...document.querySelectorAll('#space img')].some((i) => /heart\.png$/.test(i.src) || /sleep\.png$/.test(i.src) || /laugh\.png$/.test(i.src)));

  // 1) 저장하는 동안 메뉴를 닫는다: 저장이 끝나도 메뉴는 닫힌 채고, 고른 얼굴은 화면에 반영된다
  await open();
  await p.locator('#meLemons button').nth(1).click();
  await until(() => gates.length, 1);
  await p.evaluate(() => document.getElementById('me').close());
  release();
  await p.waitForFunction(() => Store.me.characterId === 'heart');
  assert.equal(await p.evaluate(() => document.getElementById('me').open), false, '닫은 메뉴는 저장이 끝나도 다시 열지 않는다');
  await onSpace();

  // 2) 열어 둔 때: 지금처럼 메뉴를 새로 그린다
  await open();
  await p.locator('#meLemons button').nth(2).click();
  await until(() => gates.length, 1);
  release();
  await p.waitForFunction(() => document.querySelector('#meLemons button[aria-pressed=true]')?.getAttribute('aria-label') === 'sleep');
  assert.equal(await p.evaluate(() => document.getElementById('me').open), true, '열어 둔 메뉴는 그대로 새로 그린다');
  await p.evaluate(() => document.getElementById('me').close());

  // 3) 저장하는 동안 다른 화면으로 간다: 돌아오거나 메뉴를 다시 열지 않는다
  await open();
  await p.locator('#meLemons button').nth(3).click();
  await until(() => gates.length, 1);
  await p.evaluate(() => { document.getElementById('me').close(); LT.go('/v51/trees'); });
  release();
  await p.waitForFunction(() => Store.me.characterId === 'laugh');
  await p.waitForTimeout(120);
  assert.equal(await p.evaluate(() => document.getElementById('me').open), false, '다른 화면으로 갔으면 메뉴를 열지 않는다');
  assert.match(await p.evaluate(() => location.pathname), /\/v51\/trees/, '보던 화면은 그대로다');

  // 4) 저장에 실패: 메뉴를 닫아 둔 채여도 다시 열지 않고, 지금처럼 알리며, 고른 얼굴은 그대로다
  await p.unroute('**/api/v5/character');
  await p.route('**/api/v5/character', (route) => route.request().method() === 'PUT' ? route.fulfill({ status: 500, json: { error: { code: 'internal_error' } } }) : route.continue());
  await open();
  await p.locator('#meLemons button').nth(4).click();
  await p.evaluate(() => document.getElementById('me').close());
  await p.waitForFunction(() => /다시/.test(document.getElementById('toast')?.textContent || ''));
  assert.equal(await p.evaluate(() => document.getElementById('me').open), false, '실패해도 닫은 메뉴를 열지 않는다');
  assert.deepEqual(await mine(p), ['laugh', 'laugh'], '실패하면 고른 얼굴은 바뀌지 않는다');
  await p.unroute('**/api/v5/character');
  assert.deepEqual(dev.errors, []);
});
