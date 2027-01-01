// #3183 러브트리 5.1 내 취향(/v51/taste.js): 처음 고르기 · 건너뛰기 · 다른 기기 · 저장 실패 · 잊어 줘 · 책 차례 · AI 와 메모 · 본인만.
import test from 'node:test';
import { checkCardFrame, useFourThreePicture } from './helpers/v51-card-frame.mjs';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, VIDEO, device } from './helpers/v5-server-2840.mjs';
import { launchBrowser, skip } from './helpers/v5-server-2840-browser.mjs';
import { oldHome } from './helpers/v51-mine.mjs';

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
  for (const e of d.querySelectorAll('button,input,select')) { if (e.closest('[hidden]')) continue; const r = e.getBoundingClientRect(), wide = getComputedStyle(e, '::after'), tall = Math.max(r.height, wide.position === 'absolute' ? parseFloat(wide.height) || 0 : 0); if (r.width < 21.5 || tall < (e.matches('.tasteSeek') ? 41.5 : 43.5)) bad.push('작음 ' + (e.name || e.textContent) + ' ' + r.width.toFixed(0) + 'x' + r.height.toFixed(0)); }
  for (const e of d.querySelectorAll('h2,h3,small,b,span,p,button')) { if (!e.textContent.trim() || e.hidden) continue; const under = back(e), x = lum(over(getComputedStyle(e).color, under)), y = lum(under), ratio = (Math.max(x, y) + .05) / (Math.min(x, y) + .05); if (ratio < 4.5) bad.push('대비 ' + ratio.toFixed(2) + ' ' + e.textContent.slice(0, 20)); }
  if (b.left < 0 || b.right > innerWidth || b.top < 0 || b.bottom > innerHeight || m.scrollWidth > m.clientWidth) bad.push('넘침');
  if (/taste_|undefined|\{x\}/.test(d.innerText)) bad.push('글 ' + d.innerText);
  return bad;
});

for (const width of [390, 768, 1366]) {
  // #3213 처음 고르기는 여섯 물음의 창(folks 시험)으로 바뀌었다. 여기서는 홈의 [취향 고치기]가 여는 한 장짜리 창을 본다.
  test('#3183 취향 고치기 ' + width + ': 분야 · 느낌 · 사람만 있고, 고른 것이 계정에 남는다', opt, async (t) => {
    const s = await start(t), a = await s.open({ width, fresh: false }), { p, box } = a;
    await a.up('/v51/space'); await plant(p, ['가', '나', '다']); await a.up(); await oldHome(p); await p.locator('#likesEdit').click(); await box.waitFor();
    assert.deepEqual(await box.locator('.tasteMain h3').evaluateAll((l) => l.map((h) => h.firstChild.textContent)), ['많이 담아서 들어온 것', '분야', '느낌', '사람']);
    assert.deepEqual(await audit(p), []); await shot(p, 'first-' + width);
    if (width === 1366) { await p.evaluate(() => LT.light('light')); assert.deepEqual(await audit(p), []); await shot(p, 'first-light'); await p.evaluate(() => LT.light('dark')); }
    await box.locator('[data-k="f:sport"]').click(); await box.locator('[data-k="p:karina"]').first().click();
    await box.getByText('다 골랐어요').click(); await box.waitFor({ state: 'detached' });
    assert.deepEqual((await s.prefs()).taste, { on: ['f:sport'], off: ['p:karina'], asked: true }); assert.deepEqual(a.dev.errors, []);
  });
}

test('#3213 17개 분야 판별과 직접 입력 저장 범위', opt, async (t) => {
  const s = await start(t), a = await s.open({ fresh: false }), { p, box } = a;
  await a.up();
  const cases = [
    ['kpop','BTS 직캠','고양이 산책'], ['music','피아노 연주','오늘의 요리'],
    ['drama','영화 명장면','야구 하이라이트'], ['fun','웃긴 브이로그','주식 투자'],
    ['react','reaction to trailer','여행 브이로그'], ['sport','야구 선수','메이크업 룩북'],
    ['beauty','오늘의 메이크업','게임 공략'], ['food','먹방 레시피','예능 웃참'],
    ['nature','고양이와 강아지','게임 플레이'], ['asmr','빗소리 ASMR','영화 리뷰'],
    ['anime','애니 명장면','게임 공략'], ['game','게임 플레이','애니 리뷰'],
    ['travel','여행 브이로그','피아노 연주'], ['tech','아이폰 언박싱','요리 레시피'],
    ['hobby','레고 만들기','주식 투자'], ['study','영어 공부','축구 경기'],
    ['money','주식 투자','강아지 산책']
  ];
  assert.deepEqual(await p.evaluate((cases) => cases.map(([k, yes, no]) => [Taste.fits('f:'+k,{videoTitle:yes},{}), Taste.fits('f:'+k,{videoTitle:no},{})]), cases), cases.map(() => [true,false]));
  await p.evaluate(() => localStorage.setItem('lt72.taste51', JSON.stringify({[Store.nick]:{on:['f:anime','f:nature'],off:[],asked:true}})));
  await a.up(); await p.evaluate(() => Taste.open()); await box.waitFor();
  await box.locator('[data-k="f:food"]').click();
  await box.locator('section:has([data-k="f:kpop"]) .tastePlus').last().click();
  assert.equal(await box.locator('.tasteOwn').isVisible(),true);
  const input = box.locator('.tasteOwn input'); await input.fill('여행'); await input.press('Enter');
  assert.equal(await box.locator('section:has([data-k="f:kpop"]) [data-k="f:travel"]').count(), 1, '이미 있는 분야는 하나 더 만들지 않는다');
  assert.equal(await box.locator('[data-k="f:travel"]').getAttribute('aria-pressed'),'true');
  await box.locator('section:has([data-k="f:kpop"]) .tastePlus').last().click(); await input.fill('뮤지컬'); await input.press('Enter');
  await box.locator('footer .yes').click(); await box.waitFor({state:'detached'});
  const saved = (await s.prefs()).taste;
  assert.ok(saved.on.includes('f:food')); assert.ok(saved.on.includes('f:anime')); assert.ok(saved.on.includes('f:nature'));
  assert.ok(saved.on.includes('f:travel')); assert.equal(saved.on.some((k) => k.startsWith('f:x:')), false, '직접 적은 분야는 계정으로 보내지 않는다');
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('lt72.taste51'))[Store.nick].on.includes('f:x:뮤지컬')),true);
  await a.up(); await p.evaluate(() => Taste.open()); await box.waitFor();
  assert.equal(await box.locator('[data-k="f:food"]').getAttribute('aria-pressed'),'true');
  assert.equal(await box.locator('[data-k="f:anime"]').getAttribute('aria-pressed'),'true');
  assert.equal(await box.locator('[data-k="f:nature"]').getAttribute('aria-pressed'),'true');
  assert.equal(await box.locator('[data-k="f:travel"]').getAttribute('aria-pressed'),'true');
});

test('#3183 하던 일이 있으면 끼어들지 않고, 그 일이 끝난 뒤 홈에서 한 번 나온다', opt, async (t) => {
  const s = await start(t), a = await s.open(), { p } = a, box = p.locator('#welcome[open]');
  // 두 창의 파일을 붙들어, 처음 고르기를 다 받은 때에 담기 창은 아직 여는 중이게 한다
  const hold = async (name) => { let free; const gate = new Promise((ok) => { free = ok; }); await p.route('**/v51/{,_*.}' + name + '.js*', async (r) => { await gate; await r.continue(); }); return free; };
  const welcome = await hold('welcome'), composer = await hold('compose-view'), asked = p.waitForRequest(/\/v51\/(?:_[0-9a-f]{8}\.)?welcome\.js/);
  await a.up('/v51/'); await asked; await p.evaluate(() => { void Composer.open(); }); assert.equal(await p.locator('#composer').isVisible(), false, '담기 창은 아직 받는 중이다');
  welcome(); await p.evaluate(async () => { await (await import('/v51/welcome.js')).ready; }); await p.waitForTimeout(300);
  assert.equal(await box.count(), 0, '담기 창이 열리는 중이면 처음 고르기 창이 먼저 뜨지 않는다');
  composer(); await p.locator('#composer').waitFor({ state: 'visible' }); await p.waitForTimeout(1200);
  await p.evaluate(() => { document.activeElement?.blur?.(); Home.again(); }); await p.waitForTimeout(300);
  assert.equal(await box.count(), 0, '담기 창 위에 처음 고르기 창이 겹치지 않는다');
  // 62-2: 넓은 화면에는 찾아서 담기 단추가 없다. 판은 FindAdd.open() 으로 연다.
  if (await p.locator('#findAdd').isVisible()) await p.locator('#findAdd').click(); else await p.evaluate(() => FindAdd.open('')); await p.locator('#findAddPanel').waitFor({ state: 'visible' });
  await p.evaluate(() => { document.activeElement?.blur?.(); Home.again(); }); await p.waitForTimeout(300);
  assert.equal(await box.count(), 0, '찾기 창 위에 처음 고르기 창이 겹치지 않는다'); assert.equal(await p.locator('#composer').isVisible(), true);
  await p.evaluate(() => LT.leave('/')); await box.waitFor();
});

test('#3183 다른 기기에서도 같고, 이 기기에만 있던 취향은 계정으로 옮겨 온다', opt, async (t) => {
  const s = await start(t), a = await s.open();
  await a.p.evaluate(() => localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { on: ['f:sport'], off: ['m:1'], asked: true } })));
  await a.up(); await a.p.waitForFunction(() => !!account.tasteNow());
  assert.deepEqual((await s.prefs()).taste, { on: ['f:sport'], off: ['m:1'], asked: true });
  await a.p.evaluate(() => Brand.fix('sleep')); await a.p.waitForFunction(() => account.tasteNow().friend === 'sleep');
  const b = await s.open({ width: 390 }); await b.up('/v51/');
  assert.deepEqual(await b.p.evaluate(() => [Taste.keys(), Brand.pin]), [['f:sport'], 'sleep']);
  await b.p.waitForTimeout(2500); assert.equal(await b.p.locator('#welcome[open]').count(), 0, '다른 기기에서 이미 고른 사람에게 다시 묻지 않는다');
  // 두 기기가 따로 고쳐도 서로의 것을 지키고, 재생목록과 나라도 그대로다.
  await b.p.evaluate(() => account.saveMyCountry('jp'));
  await a.p.evaluate(() => Taste.put((v) => ({ ...v, on: [...v.on, 'f:music'] })));
  await b.p.evaluate(() => Taste.put((v) => ({ ...v, tone: 'chat' })));
  const last = await s.prefs(); assert.deepEqual([last.taste.on, last.taste.tone, last.country], [['f:sport', 'f:music'], 'chat', 'jp']);
  assert.equal((await s.prefs('subject-b')).taste, undefined);
});

test('#3183 저장 실패: 까닭을 알리고 고른 것을 지키고, 다시 누르면 저장된다', opt, async (t) => {
  let broken = false;
  const s = await start(t, { fail: (path, method) => (broken && path === '/api/workspace' && method === 'PATCH' ? 500 : 0) }), a = await s.open({ width: 390, fresh: false }), { p, box } = a;
  await a.up(); await oldHome(p); await p.locator('#likesEdit').click(); await box.waitFor(); await box.locator('[data-k="f:sport"]').click(); broken = true;
  await box.locator('footer .yes').click(); await box.getByText('저장하지 못했어요. 고른 것은 그대로').waitFor(); assert.deepEqual(await audit(p), []); await shot(p, 'fail-390');
  assert.deepEqual(await p.evaluate(() => Taste.saved().on), [], '저장하지 못한 것을 저장한 것처럼 두지 않는다');
  broken = false; await box.locator('footer .yes').click(); await box.waitFor({ state: 'detached' });
  assert.deepEqual((await s.prefs()).taste, { on: ['f:sport'], asked: true });
});

test('#3183 이건 잊어 줘: 추천에서 빠지고, 되돌릴 수 있다', opt, async (t) => {
  const open = [['p', '카리나 직캠'], ['q', '바다 산책']].map(([k, title], i) => ({ id: 'open-' + k, videoId: 'aaaaaaaaaa' + i, title, note: '', startSeconds: 1, endSeconds: 9, shareId: ('open' + k).padEnd(24, 'x'), treeTitle: '남의 트리 ' + k, owner: { handle: 'tester_b' } }));
  const s = await start(t, { moments: open, people: null }), a = await s.open({ fresh: false }), { p, box } = a;
  await a.up('/v51/'); await p.evaluate(() => Taste.put((v) => ({ ...v, on: ['p:karina', 'f:nature'] }))); await a.up(); await oldHome(p);
  await p.locator('#likes [data-k="p:karina"]').click(); await shot(p, 'lane-1366');
  // 홈의 [나를 위한 순간]은 여덟 개뿐이라, 추천 트리를 비워 공개된 둘만 남기고 본다
  const every = async () => { await p.evaluate(() => { SITE.trees.splice(0); return Home.draw(); }); return p.evaluate(() => document.getElementById('laneForYou').innerText); };
  assert.match(await every(), /카리나 직캠/);
  assert.equal(await p.locator('.tasteForget').count(), 0, '디자인에 없는 단추는 화면에 없다'); await p.evaluate(() => { void Taste.forget(document.querySelector('#likes [aria-pressed=true]').dataset.k); }); await p.locator('#toast').getByText('잊을게요').waitFor(); await p.evaluate(() => Home.draw());
  await p.waitForFunction(() => { const s = document.getElementById('laneForYou').innerText; return !s.includes('카리나 직캠') && s.includes('바다 산책'); });
  assert.deepEqual([(await s.prefs()).taste.forget, (await s.prefs()).taste.on, await p.evaluate(() => Taste.keys())], [['p:karina'], ['f:nature'], ['f:nature']]);
  await a.up(); await oldHome(p); await p.waitForFunction(() => !document.getElementById('likesBar').hidden); await p.locator('#likesEdit').click();
  assert.equal(await box.locator('[data-k="p:karina"]').count(), 0); await box.getByRole('button', { name: /다시 추천받기/ }).click(); await shot(p, 'forgot-1366');
  await box.getByText('다 골랐어요').click(); await box.waitFor({ state: 'detached' }); assert.equal((await s.prefs()).taste.forget, undefined);
});

test('#3183 책장: 끌거나 키보드로 바꾼 차례가 4.1 과 같은 트리 차례로 남고 다른 기기에서도 같다', opt, async (t) => {
  const s = await start(t), a = await s.open({ fresh: false }), { p } = a;
  await a.up('/v51/space'); await plant(p, ['가 트리', '나 트리', '다 트리']);
  await p.evaluate(() => localStorage.setItem('lt72.plotSort', 'shelf')); await a.up('/v51/space');
  const names = (q) => q.locator('.spBook .spCover b').allTextContents(), was = await names(p);
  // 맨 위 메뉴가 늦게 와서 책장이 내려갈 수 있다. 자리가 멎은 뒤에 잰다
  await p.evaluate(async () => { const at = () => document.querySelector('.spBook .spCover').getBoundingClientRect().top; let was = at(), same = 0; for (let i = 0; i < 40 && same < 4; i += 1) { await new Promise((r) => setTimeout(r, 120)); const now = at(); same = now === was ? same + 1 : 0; was = now; } });
  await p.locator('.spBook .spCover').first().scrollIntoViewIfNeeded();      // 책장은 메뉴와 빠진 사람 아래라 첫 화면 밖일 수 있다. 화면 밖의 책은 마우스로 끌 수 없다
  const [x, y] = await Promise.all([0, 2].map((i) => p.locator('.spBook .spCover').nth(i).boundingBox()));
  await p.mouse.move(x.x + 40, x.y + 40); await p.mouse.down(); await p.mouse.move(x.x + 80, x.y + 44, { steps: 4 }); await p.mouse.move(y.x + 70, y.y + 50, { steps: 14 }); await p.waitForTimeout(150); await p.mouse.move(y.x + 74, y.y + 52, { steps: 3 }); await p.mouse.up();
  const want = [was[1], was[2], was[0]]; await p.waitForFunction((w) => [...document.querySelectorAll('.spBook .spCover b')].map((e) => e.textContent).join() === w.join(), want);
  await p.waitForFunction(() => account.tasteNow()?.shelf === 'mine'); await shot(p, 'shelf-1366');
  const order = async () => (await s.server.workspace('subject-a')).doc.trees.map((t) => t.title); assert.deepEqual(await order(), want);
  await p.locator('.spBook').first().focus(); await p.keyboard.press('Alt+ArrowRight'); const last = [want[1], want[0], want[2]];
  await p.waitForFunction((w) => [...document.querySelectorAll('.spBook .spCover b')].map((e) => e.textContent).join() === w.join(), last); assert.deepEqual(await order(), last);
  assert.equal(await p.evaluate(() => document.activeElement.querySelector('.spCover b')?.textContent), want[0], '초점이 옮긴 책에 남는다');
  const b = await s.open({ width: 390, fresh: false }); await b.p.evaluate(() => localStorage.setItem('lt72.plotSort', 'shelf')); await b.up('/v51/space');
  await b.p.waitForFunction((w) => [...document.querySelectorAll('.spBook .spCover b')].map((e) => e.textContent).join() === w.join(), last); await shot(b.p, 'shelf-390');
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
    for (let i = 0; i < 100 && s.server.assist.asked.length <= n; i += 1) await p.waitForTimeout(100);
    assert.equal(s.server.assist.asked.length, n + 1);
  }
  assert.equal(JSON.stringify(s.server.assist.asked).includes(SECRET), false);
  assert.equal(/"taste"|"forget"/.test(JSON.stringify(s.server.assist.asked)), false);
});

test('#3213 16-7 홈의 순간 그림은 원본이 4:3이어도 16:9 안에 들어간다', opt, async (t) => {
  const s = await start(t);
  const { p, up } = await s.open({ fresh: false });
  await useFourThreePicture(p);
  await up();
  await oldHome(p); await checkCardFrame(p, '#laneForYou .mCard .vPic');
});
