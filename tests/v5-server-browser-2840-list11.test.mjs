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
  const read = (n) => JSON.parse(readFileSync(ROOT + 'public/v51/crew/' + n + '.json', 'utf8')), all = JSON.stringify(read('trees'));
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
