// #3376 순간과 트리의 목록: 러브트리 친구들이 심은 트리 · 이름 아래의 누구와 무엇 · 다른 이름으로 찾기 · 들어오기 바로 전 자리로 · 뒤로 가기가 갇히지 않는지
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startV5Server, SITE, ROOT, REQUIRE, device } from './helpers/v5-server-2840.mjs';
import { launchBrowser, skip } from './helpers/v5-server-2840-browser.mjs';

const opts = { skip: REQUIRE ? false : skip, timeout: 180000 };
const start = async (t, width = 1366) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width });
  await dev.p.addInitScript(() => { localStorage.setItem('lt72.tasteAsked', '1'); });
  return dev;
};
const until = (p, fn, arg = null) => p.waitForFunction(fn, arg, { timeout: 25000 });
const path = (p) => p.evaluate(() => location.pathname + location.search);
const CARDS = () => document.querySelectorAll('#trBody .cover[data-k^="s1"]').length > 6;

test('#3376 친구들의 트리 자료: 묶음마다 말이 있고, 번호와 순간이 어긋나지 않는다', () => {
  const crew = JSON.parse(readFileSync(ROOT + 'public/v51/crew/trees.json', 'utf8')).crew; assert.equal(crew.length, 38, '친구 서른여덟');
  const read = (n) => JSON.parse(readFileSync(ROOT + 'public/v51/crew/' + n + '.json', 'utf8')), all = JSON.stringify([read('trees').trees, read('rest')]);
  assert.ok(!/undefined|NaN/.test(all.replace(/"[\w-]{11}"/g, '""')), '영상 번호 말고는 빈 값의 글자가 없다');
  assert.ok(!/[\w.]+@[\w-]+\.[a-z]+|[A-Z]:\\/.test(all), '주소나 경로가 들어 있지 않다');
  for (const i of [0, 15, 30]) assert.ok(JSON.stringify(read('says-' + String(i).padStart(2, '0'))).length > 1000);
});

test('#3376 트리: 친구들의 트리가 앞에 서고, 이름 아래의 말을 누르면 그 말로 찾는다. 돌아오면 고른 칩과 높이가 그대로다', opts, async (t) => {
  const dev = await start(t), { p } = dev;
  await dev.go('/v51/trees'); await until(p, CARDS);
  const got = await p.evaluate(async () => {
    const m = await import('/v51/crew51.js'), l = await m.trees(), cards = [...document.querySelectorAll('#trBody .cover[data-k]')], tag = document.querySelector('.tagRow button').getBoundingClientRect();
    return { trees: l.length, names: new Set(l.map((x) => x.crew)).size, keys: new Set(l.map((x) => x.key)).size, dup: cards.length - new Set(cards.map((c) => c.dataset.k)).size, tag: tag.height, text: document.getElementById('trBody').innerText, over: document.documentElement.scrollWidth - innerWidth };
  });
  assert.equal(got.names, 38, '트리를 심은 친구 서른여덟'); assert.equal(got.trees, 1349); assert.equal(got.keys, 1349); assert.equal(got.dup, 0); assert.ok(got.tag >= 44); assert.ok(!/undefined|null|NaN/.test(got.text)); assert.ok(got.over <= 0);
  const look = await p.evaluate(() => {
    const feel = document.querySelector('#trBody .coverInfo .feel'), more = document.querySelector('#trBody .brMore'), probe = document.createElement('span');
    probe.style.color = 'var(--soft)'; document.body.append(probe); const soft = getComputedStyle(probe).color; probe.remove();
    const alpha = (c) => { const m = /\/\s*([\d.]+)\)/.exec(c); return m ? Number(m[1]) : 1; };
    return { feel: feel ? getComputedStyle(feel).color : null, soft, moreA: more ? alpha(getComputedStyle(more).backgroundColor) : null, more: more ? getComputedStyle(more).backgroundColor : null };
  });
  assert.equal(look.feel, look.soft, '느낌표 글자색은 --soft (11판 calm.css)');
  assert.ok(look.moreA !== null && Math.abs(look.moreA - 0.06) < 0.005, '더 보기 배경 6% (11판 feel.css) ' + look.more);
  const word = await p.locator('.tagRow button').first().textContent();
  await p.locator('.tagRow button').first().click(); await until(p, () => !document.getElementById('browse').hidden && document.querySelectorAll('#browse .findPic').length > 1);
  assert.equal(await p.locator('#findWords').inputValue(), word); assert.equal(await path(p), '/v51/find', '찾는 말은 주소에 남지 않는다');
  await p.goBack(); await until(p, () => !document.getElementById('treesPage').hidden);
  // 칩을 고르고 내려간 뒤 다른 문서로 갔다가 돌아온다
  const chip = p.locator('#trTools button', { hasText: 'K팝' }).first(); await chip.click();
  const more = p.locator('#trBody button', { hasText: /더 ?보기/ }).last(), n0 = await p.locator('#trBody .cover[data-k]').count(); await more.click(); await until(p, (n) => document.querySelectorAll('#trBody .cover[data-k]').length > n, n0);
  const down = await p.evaluate(async () => { const box = [document.scrollingElement, ...document.querySelectorAll('#treesPage,#treesPage *')].find((n) => n.scrollHeight > n.clientHeight + 430 && (n === document.scrollingElement || /auto|scroll/.test(getComputedStyle(n).overflowY))); box.scrollTop = 420; await new Promise((r) => setTimeout(r, 600)); window.__id = box.id; return [box.id, box.scrollTop]; });
  assert.ok(down[1] > 300, JSON.stringify(down));
  await p.evaluate(() => { location.href = '/v51/dance/'; }); await until(p, () => location.pathname.startsWith('/v51/dance') && document.readyState === 'complete');
  await p.goBack(); await until(p, () => typeof LT === 'object' && document.querySelectorAll('#trBody .cover[data-k]').length > 3);
  await until(p, ([id, y]) => Math.abs((id ? document.getElementById(id) : document.scrollingElement).scrollTop - y) < 4, down);
  assert.equal(await p.locator('#trTools [aria-pressed=true]').first().textContent(), 'K팝');
  assert.deepEqual(dev.errors, []);
});

test('#3376 친구의 트리를 열면 심은 친구의 이름과 다른 친구들의 말이 보이고, 말은 댓글 수에 섞이지 않는다', opts, async (t) => {
  const dev = await start(t), { p } = dev;
  await dev.go('/v51/tree?g=s1000'); await until(p, () => document.documentElement.classList.contains('up') && !!TreePage.tree && TreePage.tree.moments.length > 1);
  const got = await p.evaluate(async () => { const t = await (await import('/v51/crew51.js')).open('s1000'), rows = await Words.load('s1000'); return { name: TreePage.tree.name, want: t.name, crew: t.crew, who: document.getElementById('treeWho').textContent, says: rows.filter((r) => r[0] === 's1000').length, n: t.moments.reduce((a, m) => a + (m.comments || 0), 0) }; });
  assert.equal(got.name, got.want); assert.match(got.who, /러브트리 친구/); assert.ok(got.who.includes(got.crew), got.who); assert.ok(got.says > 0); assert.equal(got.n, 0);
  await dev.go('/v51/tree?g=s99999'); await until(p, () => document.documentElement.classList.contains('up')); await p.waitForTimeout(600);
  assert.ok(!/undefined|NaN/.test(await p.evaluate(() => document.body.innerText)), '없는 번호로 열어도 깨지지 않는다');
  assert.deepEqual(dev.errors, []);
});

test('#3376 찾기: 다른 이름으로 불러도 같은 것을 찾는다', opts, async (t) => {
  const dev = await start(t, 390), { p } = dev;
  const names = async (q) => { await dev.go('/v51/find?q=' + encodeURIComponent(q)); await until(p, () => document.querySelectorAll('#browse .findPic').length > 0); await p.waitForTimeout(900); return p.evaluate(() => [...document.querySelectorAll('#browse .findPic b')].map((b) => b.textContent)); };
  const a = await names('방탄소년단'), b = await names('BTS'); assert.ok(a.length > 3); assert.deepEqual(b.slice(0, 4), a.slice(0, 4));
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); assert.deepEqual(dev.errors, []);
});

test('#3135 등록이 늦어도 메뉴로 간 트리와 순간을 한 칸씩 돌아온다', opts, async t => {
  const dev = await start(t, 1366), { p } = dev;
  const engine = Promise.withResolvers();
  try {
    await p.route(/\/limone\/(?:_\w+\.)?door\.js/, async route => { await engine.promise; await route.continue(); });
    await dev.go('/v51/');
    await until(p, () => document.documentElement.classList.contains('up'));
    await p.locator('#menu [data-do=trees]').click({ timeout: 3500 });
    const trees = await path(p);
    await p.locator('#menu [data-do=browse]').click({ timeout: 3500 });
    engine.resolve();
    await until(p, () => location.pathname === '/v51/moments' && !document.getElementById('moments').hidden);
    await p.goBack();
    assert.deepEqual([trees, await path(p)], ['/v51/trees', '/v51/trees'], '기대값: 첫 방문을 다음 누름으로 덮지 않는다');
    assert.ok(await p.locator('#treesPage').isVisible());
    await p.goBack();
    assert.equal(await path(p), '/v51/');
    assert.deepEqual(dev.errors, []);
  } finally { engine.resolve(); await dev.ctx.close(); }
});

test('#3135 창 두 겹은 뒤로 한 번에 맨 위 하나만 닫는다', opts, async t => {
  const dev = await start(t, 390), { p } = dev;
  await dev.go('/v51/trees');
  await until(p, () => document.documentElement.classList.contains('up'));
  await p.evaluate(() => {
    const top = document.createElement('dialog'), under = document.createElement('dialog');
    top.id = 'topProbe'; under.id = 'underProbe';
    document.body.append(top, under);
    under.showModal(); top.showModal();
  });
  await p.goBack();
  assert.deepEqual(await p.locator('dialog[open]').evaluateAll(nodes => nodes.map(n => n.id)), ['underProbe'], '기대값: 문서 차례가 아니라 나중에 연 창만 닫는다');
  assert.equal(await path(p), '/v51/trees');
  await p.goBack();
  assert.equal(await p.locator('dialog[open]').count(), 0);
  assert.equal(await path(p), '/v51/trees');
  assert.deepEqual(dev.errors, []);
});

test('#3376 뒤로 가기: 창이 떠 있으면 창만 닫고, 어느 화면에서든 한 번에 하나씩 거슬러 처음 자리까지 간다', opts, async (t) => {
  const dev = await start(t, 390), { p } = dev;
  await dev.go('/v51/'); await until(p, () => document.documentElement.classList.contains('up'));
  const road = ['/trees', '/moments', '/find', '/lovees', '/rank', '/space', '/play', '/tree?g=s1000'];
  for (const r of road) { await p.evaluate((r) => LT.go(r), r); await p.waitForTimeout(500); }
  // 창을 열고 뒤로: 창만 닫히고 자리는 그대로
  const dlg = () => p.evaluate(() => document.querySelectorAll('dialog[open]').length);
  await p.evaluate(() => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); const d = document.createElement('dialog'); d.id = 'probe11'; d.textContent = '창'; document.body.append(d); }); await p.waitForTimeout(400);
  const at = await path(p);
  await p.evaluate(() => document.getElementById('probe11').showModal()); await p.waitForTimeout(200); await p.goBack(); await p.waitForTimeout(300);
  assert.equal(await dlg(), 0); assert.equal(await path(p), at);
  // ✕ 로 닫은 창은 [뒤로]를 한 번 더 누르게 하지 않는다. 여러 번 여닫아도, 새로 고쳐도 같다
  await p.evaluate(() => { const d = document.getElementById('probe11'); for (let i = 0; i < 3; i += 1) { d.showModal(); d.close(); } }); await p.waitForTimeout(200); await p.goBack(); await until(p, (r) => location.pathname === r, '/v51' + road.at(-2));
  await p.evaluate((r) => LT.go(r), road.at(-1)); await p.waitForTimeout(500); assert.equal(await path(p), at);
  // 닫자마자 다른 주소를 열어도 끊기지 않는다
  await p.evaluate(() => { const d = document.getElementById('probe11'); d.showModal(); d.close(); }); await p.goto(new URL('/v51/play', p.url()).href, { waitUntil: 'load' }); await p.waitForTimeout(500); assert.equal(await path(p), '/v51/play');
  await p.goBack(); await until(p, () => typeof LT === 'object' && location.search === '?g=s1000'); await p.waitForTimeout(700); assert.equal(await path(p), at);
  await p.evaluate(() => { for (const id of ['probe11']) { const d = document.createElement('dialog'); d.id = id; document.body.append(d); } });
  // 창 둘이 한꺼번에 닫혀도 한 칸만 거두고, 거두는 사이에 다른 창이 떠도 [뒤로]는 그 창만 닫는다
  await p.evaluate(() => { const d = document.getElementById('probe11'), e = document.createElement('dialog'); e.id = 'probe12'; document.body.append(e); d.showModal(); e.showModal(); e.close(); d.close(); }); await p.waitForTimeout(400); assert.equal(await path(p), at);
  await p.evaluate(() => { document.getElementById('probe11').showModal(); document.getElementById('probe11').close(); setTimeout(() => document.getElementById('probe12').showModal(), 1); }); await p.waitForTimeout(400); assert.equal(await dlg(), 1); await p.goBack(); await p.waitForTimeout(300); assert.equal(await dlg(), 0); assert.equal(await path(p), at);
  // 창을 닫으며 다른 화면으로 간 뒤에도 한 번에 돌아온다
  await p.evaluate(() => { const d = document.getElementById('probe11'); d.showModal(); d.close(); LT.go('/trees'); }); await p.waitForTimeout(400); await p.goBack(); await p.waitForTimeout(500); assert.equal(await path(p), at);
  for (const r of road.slice(0, -1).reverse()) { await p.goBack(); await p.waitForTimeout(400); assert.equal(await path(p), '/v51' + r); }
  await p.goBack(); await p.waitForTimeout(400); assert.equal((await path(p)).replace(/\/$/, ''), '/v51');
  assert.deepEqual(dev.errors, []);
});

test('#3376 체험에서 나가면 들어오기 바로 전 자리로 가고, 뒤로 가기를 또 눌러도 체험으로 되돌아오지 않는다', opts, async (t) => {
  const dev = await start(t), { p } = dev;
  await dev.go('/v51/space'); await until(p, () => document.documentElement.classList.contains('up'));
  await p.evaluate(() => LT.go('/trees')); await until(p, CARDS);
  for (const [url, ready, out] of [['/v51/dance/', () => typeof window.DanceOut === 'function', () => window.DanceOut()], ['/v51/vip/', () => typeof window.GoBack11 === 'function' && !!document.querySelector('#tickets .vx'), () => document.querySelector('#tickets .vx').click()]]) {
    await p.evaluate((u) => { location.href = u; }, url); await until(p, ready); await p.waitForTimeout(500);
    await p.evaluate(out); await until(p, () => location.pathname === '/v51/trees' && typeof LT === 'object' && !document.getElementById('treesPage').hidden);
  }
  await p.goBack(); await until(p, () => location.pathname === '/v51/space');
  // 바로 연 체험에는 지나온 길이 없다: 정해 둔 자리로
  const q = await dev.ctx.newPage(); await q.goto(new URL('/v51/dance/', p.url()).href, { waitUntil: 'load' }); await until(q, () => typeof window.DanceOut === 'function'); await q.evaluate(() => window.DanceOut()); await until(q, () => /^\/v51\/?$/.test(location.pathname));
  assert.deepEqual(dev.errors, []);
});

test('#3376 순간: 길게 펼쳐 내려간 뒤 다른 문서에 다녀와도 같은 차례, 같은 높이다', opts, async (t) => {
  const dev = await start(t, 390), { p } = dev, st = () => p.evaluate(() => { const g = document.getElementById('moments'); return [Math.round(g.scrollTop), [...document.querySelectorAll('#mmGrid .mmCell .vCard')].slice(0, 30).map((b) => b.dataset.k).join()]; });
  await dev.go('/v51/moments'); await until(p, () => document.querySelectorAll('#mmGrid .mmCell').length > 10);
  for (let i = 0; i < 5; i += 1) { await p.evaluate(() => { document.getElementById('moments').scrollTop += 900; }); await p.waitForTimeout(350); }
  await p.waitForTimeout(500); const was = await st(); assert.ok(was[0] > 3000, String(was[0]));
  await p.evaluate(() => { location.href = '/v51/dance/'; }); await until(p, () => location.pathname.startsWith('/v51/dance') && document.readyState === 'complete'); await p.goBack();
  await until(p, (y) => Math.abs((document.getElementById('moments')?.scrollTop || 0) - y) < 4, was[0]); assert.deepEqual(await st(), was); assert.deepEqual(dev.errors, []);
});

test('#3376 나가면 보던 높이와 고른 칩의 기록이 이 탭에 남지 않는다', opts, async (t) => {
  const dev = await start(t), { p } = dev;
  await dev.go('/v51/trees'); await until(p, CARDS);
  await p.evaluate(() => { sessionStorage.setItem('lt72.at', '{"/v51/trees":{"":9}}'); sessionStorage.setItem('lt72.sel', '{"트리 칩":"kpop"}'); });
  const left = await p.evaluate(async () => { const { forget } = await import('/v51/keep.js'); forget({ mark: () => 'm', held: () => [], setHeld() {} }); return [sessionStorage.getItem('lt72.at'), sessionStorage.getItem('lt72.sel')]; });
  assert.deepEqual(left, [null, null]);
});

// 창5 첫 쪽: 열 개 가운데 3 · 6 · 9번째는 회원이 공개한 순간이다. 운영과 같은 커뮤니티 처리기(realFeed)로 공개 범위를 함께 본다.
//   손님은 [순간] 목록에 들어오지 못하므로(로그인 창) 회원만 본다. 트리는 순간이 셋 이상이어야 공개 목록에 선다
const PID = 'lovetree';
const clip = (id, n) => ({ momentKey: 'first-' + id + '-' + n, id, start: n, hit: n + 1, end: n + 3, whole: false, out: false, note: '회원 순간 ' + id, memo: '', shape: '하트', vertical: false, videoTitle: '회원 영상 ' + id });
const vids = (n, count = 3) => Array.from({ length: count }, (_, i) => 'ltFirst' + String(n * 10 + i).padStart(4, '0'));
const world = async (t) => {
  const server = await startV5Server({ root: SITE, realFeed: true, checkDiscover: true }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const b = await device(browser, server.origin, { width: 1366, as: 'subject-b' });
  const a = await device(browser, server.origin, { width: 1366 }); await a.p.addInitScript(() => { localStorage.setItem('lt72.tasteAsked', '1'); });
  const plant = async (name, list, share) => {
    const key = await b.p.evaluate(async ({ name, moments }) => (await account.save({ name, skin: 'mind', moments })).key, { name, moments: list.map((id, i) => clip(id, i + 1)) });
    return share ? { key, ...(await server.publish({ subjectId: 'subject-b', treeId: key, ...share })) } : { key };
  };
  return { server, a, b, plant };
};
const grid = (p) => p.evaluate(() => [...document.querySelectorAll('#mmGrid .mmCell .vCard')].map((c) => c.dataset.k));
// 열 개 가운데 회원 것의 자리(1부터)
const seats = async (p, shareIds) => (await grid(p)).slice(0, 10).flatMap((k, i) => (shareIds.includes(k.split(' ')[0]) ? [i + 1] : []));
const openList = async (dev) => { await dev.go('/v51/moments'); await until(dev.p, () => document.querySelectorAll('#mmGrid .mmCell').length > 10); await dev.p.waitForTimeout(600); };

test('#3376 순간 첫 쪽: 회원이 공개한 순간이 3 · 6 · 9번째에 서고, 나만 보기 · 링크만 · 운영이 가린 것과 차단 · 그만 보기는 나오지 않는다', opts, async (t) => {
  const { server, a, b, plant } = await world(t);
  await openList(a); assert.ok((await grid(a.p)).length > 10, '회원의 것이 하나도 없으면 친구들 것만');
  const one = await plant('공개 하나', Array(3).fill(vids(1)[0]), {});
  await openList(a); assert.deepEqual(await seats(a.p, [one.shareId]), [3], '하나뿐이면 세 번째 자리만');
  const two = await plant('공개 둘', vids(2), {}), three = await plant('공개 셋', vids(3), {});
  const mine = await plant('나만 보기', vids(4), null), link = await plant('링크만', vids(5), { discoverable: false }), veiled = await plant('운영이 가림', vids(6), {});
  await server.communityRepo.setShareHidden({ productId: PID, shareId: veiled.shareId, hidden: true, actorSubjectId: 'subject-z' });
  const open = [one, two, three].map((x) => x.shareId), shut = [...vids(4), ...vids(5), ...vids(6)];
  await openList(a);
  const first = (await grid(a.p)).slice(0, 10);
  assert.deepEqual(await seats(a.p, open), [3, 6, 9], first.join());
  assert.equal(new Set(await a.p.evaluate(() => [...document.querySelectorAll('#mmGrid .mmCell img')].slice(0, 10).map((i) => i.src))).size, 10, '같은 순간이 두 번 나오지 않는다');
  const all = (await grid(a.p)).join(), sheet = await a.p.evaluate(() => document.getElementById('moments').innerHTML);
  for (const x of [mine.key, link.shareId, veiled.shareId]) assert.ok(!all.includes(x), '나오면 안 되는 트리 ' + x);
  for (const id of shut) assert.ok(!sheet.includes(id), '화면 어느 줄에도 없다 ' + id);
  const gone = async (why) => { await openList(a); assert.deepEqual(await seats(a.p, open), [], why); assert.ok(!(await grid(a.p)).join().includes('first-ltFirst'), why); };
  await server.communityRepo.blockOwner({ productId: PID, blockerSubjectId: 'subject-a', blockedSubjectId: 'subject-b' }); await gone('내가 차단한 회원');
  await server.communityRepo.unblockOwner({ productId: PID, blockerSubjectId: 'subject-a', blockedSubjectId: 'subject-b' });
  await server.communityRepo.blockOwner({ productId: PID, blockerSubjectId: 'subject-b', blockedSubjectId: 'subject-a' }); await gone('나를 차단한 회원');
  await server.communityRepo.unblockOwner({ productId: PID, blockerSubjectId: 'subject-b', blockedSubjectId: 'subject-a' });
  await openList(a); assert.deepEqual(await seats(a.p, open), [3, 6, 9], '풀면 다시 선다');
  const put = await a.p.evaluate(async () => (await fetch('/api/community/me/viewer-hides/owner/tester_b', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: 'tester_b', at: Date.now() }) })).status);
  assert.equal(put, 200); await gone('그만 보기 한 회원');
  // 트리 안의 단추 이름(#3380 첫째)
  await b.go('/v51/tree?t=' + encodeURIComponent(two.key)); await until(b.p, () => document.documentElement.classList.contains('up') && !!TreePage.tree && !document.getElementById('seeAdd').hidden);
  assert.equal(await b.p.locator('#seeAdd').textContent(), '이 트리에 담기');
  assert.deepEqual(a.errors, []); assert.deepEqual(b.errors, []);
});

test('#3376 순간 첫 쪽: 다른 러비들의 목록이 답하지 않아도 화면이 서고, 늦게 온 답은 보던 카드를 밀지 않는다', opts, async (t) => {
  const { server, a, plant } = await world(t);
  const open = [(await plant('공개 하나', vids(7), {})).shareId, (await plant('공개 둘', vids(8), {})).shareId, (await plant('공개 셋', vids(9), {})).shareId];
  const LIST = /\/api\/community\/shares\?sort=latest/;
  await a.p.route(LIST, () => {});
  await a.go('/v51/moments'); await a.p.waitForFunction(() => document.querySelectorAll('#mmGrid .mmCell').length > 10, null, { timeout: 15000 });
  assert.deepEqual(await seats(a.p, open), [], '답이 없으면 친구들 것만');
  await a.p.unroute(LIST);
  let answered = false;
  await a.p.route(LIST, async (route) => { await new Promise((ok) => setTimeout(ok, 8000)); await route.continue(); answered = true; });
  await openList(a); assert.equal(answered, false, '답이 오기 전에 화면이 선다'); const before = (await grid(a.p)).slice(0, 10);
  await a.p.waitForTimeout(6000); assert.equal(answered, true); assert.deepEqual((await grid(a.p)).slice(0, 10), before, '늦게 와도 그대로');
  await a.p.locator('#mmChips [data-k="new"]').click(); await a.p.locator('#mmChips [data-k=""]').click();
  await until(a.p, (open) => [...document.querySelectorAll('#mmGrid .mmCell .vCard')].slice(0, 10).some((c) => open.includes(c.dataset.k.split(' ')[0])), open);
  assert.deepEqual(await seats(a.p, open), [3, 6, 9]); assert.deepEqual(a.errors, []);
});

test('#3376 친구 트리와 추천 트리의 [공감]: 회원의 계정에 남아 다른 기기에서도 보이고, 다시 누르면 거두며, 수는 적지 않는다. 손님은 로그인 창', opts, async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const member = async (width) => { const d = await device(browser, server.origin, { width }); await d.p.addInitScript(() => { localStorage.setItem('lt72.tasteAsked', '1'); }); d.sent = []; d.p.on('request', (r) => { if (r.method() !== 'GET') d.sent.push(new URL(r.url()).pathname); }); return d; };
  const like = (p) => p.locator('#seeLike'), pressed = (p) => like(p).getAttribute('aria-pressed');
  const open = async (d, g) => { await d.go('/v51/tree?g=' + g); await until(d.p, () => !!TreePage.tree && !document.getElementById('seeLike').hidden); await d.p.waitForTimeout(700); };
  const hearts = async (d) => Object.keys(await d.p.evaluate(async () => (await (await fetch('/api/v5/keep')).json()).data.hearts || {}));
  const kept = async (d, n) => { for (let i = 0; i < 50 && (await hearts(d)).length !== n; i += 1) await d.p.waitForTimeout(100); return hearts(d); };
  const a = await member(1366);
  for (const g of ['s3', 's1000']) {
    await open(a, g); assert.equal(await pressed(a.p), 'false', g);
    await like(a.p).click(); await kept(a, 1);
    const b = await member(1366); await open(b, g); await until(b.p, () => document.getElementById('seeLike').getAttribute('aria-pressed') === 'true');
    assert.ok(!/\d/.test(await like(b.p).innerText()), g + ' 수는 적지 않는다');
    await like(b.p).click(); assert.deepEqual(await kept(b, 0), [], g + ' 거둔다');
    await open(a, g); assert.equal(await pressed(a.p), 'false', g + ' 거둔 것이 다른 기기에도'); assert.deepEqual(b.errors, []); await b.ctx.close();
  }
  // 순간 하나 보기(친구의 순간)
  await a.go('/v51/moments'); await until(a.p, () => document.querySelectorAll('#mmGrid .mmCell').length > 3); await a.p.locator('#mmGrid .mmCell .vCard').first().click();
  await until(a.p, () => !!Reel.now && !!Reel.now.t.shelf); await a.p.locator('#rl_like').click(); const [one] = await kept(a, 1); assert.match(one, /^(c|g)-[^|]+\|.+/);
  await until(a.p, () => document.getElementById('rl_like').getAttribute('aria-pressed') === 'true'); assert.ok(!/\d/.test(await a.p.locator('#rl_like').innerText()));
  assert.ok(!a.sent.some((x) => x.includes('/reaction')), '회원의 공감 수와 순위에는 들어가지 않는다'); assert.equal(await a.p.locator('#toast').getByText('다시 시도').count(), 0);
  assert.deepEqual(a.errors, []);
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce' }), p = await ctx.newPage(), wrote = []; p.on('request', (r) => { if (r.url().includes('/api/v5/keep')) wrote.push(r.method()); });
  await p.goto(server.origin + '/v51/tree?g=s3'); await until(p, () => typeof TreePage === 'object' && !!TreePage.tree && !document.getElementById('seeLike').hidden); await like(p).click();
  await until(p, () => document.getElementById('join').open); assert.deepEqual(wrote, []);
});
