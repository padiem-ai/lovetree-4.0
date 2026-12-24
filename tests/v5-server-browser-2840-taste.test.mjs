// #3183 러브트리 5.1 내 취향(/v51/taste.js): 처음 고르기 · 건너뛰기 · 다른 기기 · 저장 실패 · 잊어 줘 · 책 차례 · AI 와 메모 · 본인만.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, VIDEO, device } from './helpers/v5-server-2840.mjs';
import { launchBrowser, skip } from './helpers/v5-server-2840-browser.mjs';

const opt = { skip: REQUIRE ? false : skip, timeout: 120000 };
const SHOTS = process.env.LT_TASTE_SHOTS || '', SECRET = '나만보기-비밀-메모';
const shot = async (p, name) => { if (SHOTS) { await p.waitForTimeout(400); await p.screenshot({ path: SHOTS + '/' + name + '.png' }); } };
async function start(t, more = {}) {
  const server = await startV5Server({ root: SITE, people: [], ...more }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  // fresh: 이 기기에서 아직 아무것도 고르지 않은 사람
  const open = async ({ width = 1366, as = 'subject-a', fresh = true } = {}) => {
    const dev = await device(browser, server.origin, { width, as }), p = dev.p;
    if (fresh) await p.evaluate(() => localStorage.setItem('lt72.taste51', '{}'));
    const up = async (path = '/v51/') => { await dev.go(path); await p.waitForFunction(() => document.documentElement.classList.contains('up') && !!Store.nick, null, { timeout: 20000 }); };
    return { dev, p, up, box: p.locator('dialog.tasteBox') };
  };
  const prefs = async (id = 'subject-a') => (await server.workspace(id))?.doc?.prefs || {};
  return { server, open, prefs };
}
const plant = (p, names, memo = '') => p.evaluate(async ({ names, id, memo }) => { for (const [n, name] of names.entries()) await account.save({ name, skin: 'mind', moments: [{ momentKey: 'taste-tree-000' + n, id, start: 1, hit: 2, end: 9, whole: false, out: false, note: '카리나 직캠', memo, shape: '별', vertical: false, videoTitle: '카리나 직캠' }] }); await Store.load(); }, { names, id: VIDEO, memo });
const audit = (p) => p.evaluate(() => {
  const d = document.querySelector('dialog.tasteBox'), b = d.getBoundingClientRect(), m = d.querySelector('.tasteMain'), bad = [];
  const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const over = (c, under) => { pen.fillStyle = under; pen.fillRect(0, 0, 1, 1); pen.fillStyle = c; pen.fillRect(0, 0, 1, 1); const [r, g, l] = pen.getImageData(0, 0, 1, 1).data; return 'rgb(' + r + ',' + g + ',' + l + ')'; };
  const lum = (c) => { const [r, g, l] = c.match(/\d+/g).map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * l; };
  const back = (e) => { const list = []; for (let n = e; n; n = n.parentElement) list.unshift(getComputedStyle(n).backgroundColor); return list.reduce((u, c) => over(c, u), 'rgb(0,0,0)'); };
  for (const e of d.querySelectorAll('button,input,select')) { const r = e.getBoundingClientRect(); if (r.width < 21.5 || (e.type === 'checkbox' ? e.closest('label').getBoundingClientRect().height : r.height) < 43.5) bad.push('작음 ' + (e.name || e.textContent) + ' ' + r.width.toFixed(0) + 'x' + r.height.toFixed(0)); }
  for (const e of d.querySelectorAll('h2,h3,small,b,span,p,button')) { if (!e.textContent.trim() || e.hidden) continue; const under = back(e), x = lum(over(getComputedStyle(e).color, under)), y = lum(under), ratio = (Math.max(x, y) + .05) / (Math.min(x, y) + .05); if (ratio < 4.5) bad.push('대비 ' + ratio.toFixed(2) + ' ' + e.textContent.slice(0, 20)); }
  if (b.left < 0 || b.right > innerWidth || b.top < 0 || b.bottom > innerHeight || m.scrollWidth > m.clientWidth) bad.push('넘침');
  if (/taste_|undefined|\{x\}/.test(d.innerText)) bad.push('글 ' + d.innerText);
  return bad;
});

for (const width of [390, 768, 1366]) {
  test('#3183 처음 고르기 ' + width + ': 모두 건너뛸 수 있고 한 번만 나오고, 고른 것이 계정에 남는다', opt, async (t) => {
    const s = await start(t), a = await s.open({ width }), { p, box } = a;
    await a.up(); await box.waitFor();
    assert.equal(await box.locator('.tasteCheck input').isChecked(), false, '메모의 처음 값은 안 됨');
    assert.equal(await box.locator('.tone input:checked').count(), 0);
    const titles = await box.locator('.tasteMain h3').evaluateAll((l) => l.map((h) => h.firstChild.textContent));
    assert.deepEqual(titles, ['같이 덕질할 친구', '사람', '분야', '느낌', '내 나라', '말투', '나만 보기 메모'], '차례는 taste-data.js 를 따르고 비어 있는 저절로·잊은 것 칸은 나오지 않는다');
    assert.deepEqual(await audit(p), []); await shot(p, 'first-' + width);
    await box.locator('.tasteMain').evaluate((m) => { m.scrollTop = m.scrollHeight; }); await shot(p, 'first-end-' + width);
    if (width === 1366) { await p.evaluate(() => LT.light('light')); assert.deepEqual(await audit(p), []); await shot(p, 'first-light'); await p.evaluate(() => LT.light('dark')); }
    // 건너뛰기: 아무것도 저장하지 않고, 다시 묻지 않는다.
    await box.getByText('다음에').click(); await box.waitFor({ state: 'detached' });
    assert.equal((await s.prefs()).taste, undefined);
    await a.up(); await p.waitForFunction(() => !document.getElementById('laneTaste').hidden); await p.waitForTimeout(600); assert.equal(await box.count(), 0);
    // 내 메뉴에서 언제든 다시 연다.
    await p.evaluate(() => Mine.open()); await p.locator('#mine').getByRole('button', { name: '취향 고치기' }).click(); await box.waitFor();
    await box.locator('.friend input[value=heart]').check(); await box.locator('[data-k="f:kpop"]').click(); await box.locator('[data-k="m:2"]').click(); await box.locator('.tone input[value=chic]').check();
    await p.waitForFunction(() => !document.querySelector('dialog.tasteBox select').disabled); await box.locator('select').selectOption('kr');
    await box.getByText('다 골랐어요').click(); await box.waitFor({ state: 'detached' });
    const saved = await s.prefs();
    assert.deepEqual(saved.taste, { friend: 'heart', tone: 'chic', on: ['f:kpop', 'm:2'], asked: true });
    assert.equal(saved.country, 'kr', '나라는 지금 있는 내 나라 칸에 남는다');
    assert.equal(await p.evaluate(() => account.countryConsent()), false, '나라 공개 동의는 켜지지 않는다');
    assert.equal(await p.evaluate(() => Brand.pin), 'heart');
    assert.deepEqual(a.dev.errors, []);
  });
}

test('#3183 하던 일이 있으면 끼어들지 않고, 그 일이 끝난 뒤 홈에서 한 번 나온다', opt, async (t) => {
  const s = await start(t), a = await s.open(), { p, box } = a;
  await a.up('/v51/'); await p.evaluate(() => Composer.open()); await p.locator('#composer').waitFor({ state: 'visible' }); await p.waitForTimeout(400);
  await p.evaluate(() => { document.activeElement?.blur?.(); Home.draw(); }); await p.waitForTimeout(300);
  assert.equal(await box.count(), 0, '담기 창 위에 처음 고르기 창이 겹치지 않는다');
  await p.locator('#findAdd').click(); await p.locator('#findAddPanel').waitFor({ state: 'visible' });
  await p.evaluate(() => { document.activeElement?.blur?.(); Home.draw(); }); await p.waitForTimeout(300);
  assert.equal(await box.count(), 0, '찾기 창 위에 처음 고르기 창이 겹치지 않는다'); assert.equal(await p.locator('#composer').isVisible(), true);
  await p.evaluate(() => LT.leave('/')); await box.waitFor();
});

test('#3183 다른 기기에서도 같고, 이 기기에만 있던 취향은 계정으로 옮겨 온다', opt, async (t) => {
  const s = await start(t), a = await s.open();
  await a.p.evaluate(() => localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { on: ['f:sport'], off: ['m:1'], asked: true } })));
  await a.up(); await a.p.waitForFunction(() => !!account.tasteNow());
  assert.deepEqual((await s.prefs()).taste, { on: ['f:sport'], off: ['m:1'], asked: true });
  await a.p.evaluate(() => Brand.fix('sleep')); await a.p.waitForFunction(() => account.tasteNow().friend === 'sleep');
  const b = await s.open({ width: 390 }); await b.up();
  assert.deepEqual(await b.p.evaluate(() => [Taste.keys(), Brand.pin]), [['f:sport'], 'sleep']);
  await b.p.waitForTimeout(600); assert.equal(await b.box.count(), 0, '다른 기기에서 이미 고른 사람에게 다시 묻지 않는다');
  // 두 기기가 따로 고쳐도 서로의 것을 지키고, 재생목록과 나라도 그대로다.
  await b.p.evaluate(() => account.saveMyCountry('jp'));
  await a.p.evaluate(() => Taste.put((v) => ({ ...v, on: [...v.on, 'f:music'] })));
  await b.p.evaluate(() => Taste.put((v) => ({ ...v, tone: 'chat' })));
  const last = await s.prefs(); assert.deepEqual([last.taste.on, last.taste.tone, last.country], [['f:sport', 'f:music'], 'chat', 'jp']);
  assert.equal((await s.prefs('subject-b')).taste, undefined);
});

test('#3183 저장 실패: 까닭을 알리고 고른 것을 지키고, 다시 누르면 저장된다', opt, async (t) => {
  let broken = false;
  const s = await start(t, { fail: (path, method) => (broken && path === '/api/workspace' && method === 'PATCH' ? 500 : 0) }), a = await s.open({ width: 390 }), { p, box } = a;
  await a.up(); await box.waitFor(); await box.locator('[data-k="f:sport"]').click(); await box.locator('.tasteCheck input').check(); broken = true;
  await box.locator('footer .yes').click(); await box.getByText('저장하지 못했어요. 고른 것은 그대로').waitFor(); assert.deepEqual(await audit(p), []); await shot(p, 'fail-390');
  assert.deepEqual(await p.evaluate(() => Taste.saved().on), [], '저장하지 못한 것을 저장한 것처럼 두지 않는다');
  broken = false; await box.locator('footer .yes').click(); await box.waitFor({ state: 'detached' });
  assert.deepEqual((await s.prefs()).taste, { on: ['f:sport'], memo: true, asked: true });
});

test('#3183 이건 잊어 줘: 추천에서 빠지고, 되돌릴 수 있다', opt, async (t) => {
  const open = [['p', '카리나 직캠'], ['q', '바다 산책']].map(([k, title], i) => ({ id: 'open-' + k, videoId: 'aaaaaaaaaa' + i, title, note: '', startSeconds: 1, endSeconds: 9, shareId: ('open' + k).padEnd(24, 'x'), treeTitle: '남의 트리 ' + k, owner: { handle: 'tester_b' } }));
  const s = await start(t, { moments: open, people: null }), a = await s.open({ fresh: false }), { p, box } = a;
  await a.up('/v51/'); await p.evaluate(() => Taste.put((v) => ({ ...v, on: ['p:karina', 'f:nature'] }))); await a.up();
  await p.locator('#laneTaste [data-k="p:karina"]').click(); await shot(p, 'lane-1366');
  assert.match(await p.locator('#laneForYou').innerText(), /카리나 직캠/);
  await p.locator('.tasteForget').click(); await p.locator('#toast').getByText('잊을게요').waitFor();
  await p.waitForFunction(() => !document.getElementById('laneForYou').innerText.includes('카리나 직캠') && document.getElementById('laneForYou').innerText.includes('바다 산책'));
  assert.deepEqual([(await s.prefs()).taste.forget, (await s.prefs()).taste.on, await p.evaluate(() => Taste.keys())], [['p:karina'], ['f:nature'], ['f:nature']]);
  await a.up(); await p.waitForFunction(() => !document.getElementById('laneTaste').hidden); await p.locator('.tasteEdit').click();
  assert.equal(await box.locator('[data-k="p:karina"]').count(), 0); await box.getByRole('button', { name: /다시 추천받기/ }).click(); await shot(p, 'forgot-1366');
  await box.getByText('다 골랐어요').click(); await box.waitFor({ state: 'detached' }); assert.equal((await s.prefs()).taste.forget, undefined);
});

test('#3183 책장: 끌거나 키보드로 바꾼 차례가 4.1 과 같은 트리 차례로 남고 다른 기기에서도 같다', opt, async (t) => {
  const s = await start(t), a = await s.open({ fresh: false }), { p } = a;
  await a.up('/v51/space'); await plant(p, ['가 트리', '나 트리', '다 트리']);
  await p.evaluate(() => localStorage.setItem('lt72.spaceView', 'books')); await a.up('/v51/space');
  const names = (q) => q.locator('.spBook strong').allTextContents(), was = await names(p);
  const [x, y] = await Promise.all([0, 2].map((i) => p.locator('.spBook .spCover').nth(i).boundingBox()));
  await p.mouse.move(x.x + 40, x.y + 40); await p.mouse.down(); await p.mouse.move(x.x + 80, x.y + 44, { steps: 4 }); await p.mouse.move(y.x + 70, y.y + 50, { steps: 14 }); await p.waitForTimeout(150); await p.mouse.move(y.x + 74, y.y + 52, { steps: 3 }); await p.mouse.up();
  const want = [was[1], was[2], was[0]]; await p.waitForFunction((w) => [...document.querySelectorAll('.spBook strong')].map((e) => e.textContent).join() === w.join(), want);
  await p.waitForFunction(() => account.tasteNow()?.shelf === 'mine'); await shot(p, 'shelf-1366');
  const order = async () => (await s.server.workspace('subject-a')).doc.trees.map((t) => t.title); assert.deepEqual(await order(), want);
  await p.locator('.spBook').first().focus(); await p.keyboard.press('Alt+ArrowRight'); const last = [want[1], want[0], want[2]];
  await p.waitForFunction((w) => [...document.querySelectorAll('.spBook strong')].map((e) => e.textContent).join() === w.join(), last); assert.deepEqual(await order(), last);
  assert.equal(await p.evaluate(() => document.activeElement.querySelector('strong')?.textContent), want[0], '초점이 옮긴 책에 남는다');
  const b = await s.open({ width: 390, fresh: false }); await b.p.evaluate(() => localStorage.setItem('lt72.spaceView', 'books')); await b.up('/v51/space');
  await b.p.waitForFunction((w) => [...document.querySelectorAll('.spBook strong')].map((e) => e.textContent).join() === w.join(), last); await shot(b.p, 'shelf-390');
  assert.equal(await b.p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
});

test('#3183 본인만: 공개한 트리 · 공유 링크 · 다른 회원의 응답 어디에도 취향이 없다', opt, async (t) => {
  const s = await start(t), a = await s.open({ fresh: false }), { p } = a;
  await a.up('/v51/space'); await plant(p, ['공개 트리'], SECRET); await p.evaluate(() => Taste.put((v) => ({ ...v, friend: 'heart', tone: 'chic', on: ['p:taste-secret'], forget: ['p:forget-secret'], memo: true })));
  const treeId = await p.evaluate(() => Store.trees[0].key), shareId = 'share' + 'E'.repeat(20); await s.server.publish({ treeId, shareId });
  const b = await s.open({ as: 'subject-b', fresh: false }), seen = []; b.p.on('response', async (r) => { if (r.url().includes('/api/')) seen.push(await r.text().catch(() => '')); });
  await b.up('/v51/tree?t=' + shareId); await b.up('/v51/lovees'); await b.up('/v51/lovee?who=tester_a'); await b.p.waitForTimeout(500);
  seen.push(...await b.p.evaluate(async (id) => Promise.all(['/api/public/shares/' + id, '/api/public/visits/' + id, '/api/v5/tree-extras?shareId=' + id, '/api/workspace', '/api/community/people', '/api/public/people/tester_a'].map(async (u) => (await fetch(u)).text())), shareId));
  assert.ok(seen.some((x) => x.includes('공개 트리')), '공개 응답을 실제로 받았다');
  for (const text of seen) assert.equal(/taste-secret|forget-secret|"taste"/.test(text) || text.includes(SECRET), false, text.slice(0, 200));
});

test('#3183 AI 에게 묻기: 메모를 허락하지 않았을 때도 허락했을 때도 나만 보기 메모는 나가지 않는다', opt, async (t) => {
  const s = await start(t), a = await s.open({ fresh: false }), { p } = a; s.server.assist.screen = true; s.server.assist.chunks = ['응'];
  await a.up('/v51/space'); await plant(p, ['트리'], SECRET); const key = await p.evaluate(() => Store.trees[0].key); await s.server.publish({ treeId: key, shareId: 'share' + 'F'.repeat(20) });
  for (const [n, memo] of [undefined, false, true].entries()) {
    await p.evaluate((memo) => Taste.put((v) => ({ ...v, memo })), memo); await a.up('/v51/tree?t=' + encodeURIComponent(key)); await p.waitForFunction(() => !!TreePage.tree);
    await p.evaluate(() => Ask51.open()); const field = p.locator('#askBox textarea, #askBox input[type=text]').first(); await field.fill('이 트리 어때?'); await field.press('Enter');
    await p.locator('#askLog .lmAsk').click();      // 헷갈리는 말은 먼저 찾고, 누르면 묻는다(#3184)
    for (let i = 0; i < 100 && s.server.assist.asked.length <= n; i += 1) await p.waitForTimeout(100);
    assert.equal(s.server.assist.asked.length, n + 1);
  }
  assert.equal(JSON.stringify(s.server.assist.asked).includes(SECRET), false);
  assert.equal(/"taste"|"forget"/.test(JSON.stringify(s.server.assist.asked)), false);
});
