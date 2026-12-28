import { settle, settleRects } from './helpers/v5-steady-2840.mjs';
import { oldHome } from './helpers/v51-mine.mjs';
// #3215 러브트리 5.1 의 처음 안내와 화면 안내(/v51/guide.js · tips.js · pal.js): 말풍선과 손가락, 돌아다니는 친구. 친구와 찾기는 limo 파일이 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { REQUIRE, device } from './helpers/v5-server-2840.mjs';
import { listData, mockLists } from './helpers/v51-lists.mjs';
import { tapPlay, press51, askFriend51 } from './helpers/v5-server-2840-tree.mjs';
import { launchBrowser, skip, share, start, mine, up, ballUp } from './helpers/v51-limo.mjs';

// ---------- 처음 안내와 화면 안내(guide.js · tips.js · pal.js) ----------
const fresh = (p) => p.evaluate(() => { for (const k of Object.keys(localStorage)) if (/^lt72\.(how|tip|pal2|walk)\./.test(k)) localStorage.removeItem(k); localStorage.setItem('lt72.how.all', '0'); localStorage.setItem('lt72.brandHintSeen', '1'); });      // 아직 아무것도 안 본 사람
const shapes = ['blossom', 'starry', 'love', 'bloom', 'vine', 'list', 'mind', 'index', 'cells', 'board', 'calendar', 'lp', 'book', 'shelf', 'statue', 'wall', 'path'];
const palUp = (p) => p.waitForFunction(() => !!globalThis.Pal51?.layer?.isConnected && !Pal51.layer.hidden && getComputedStyle(Pal51.layer.querySelector('.palMe')).opacity === '1', null, { timeout: 15000 });

test('#3213 15-4 넓은 화면에서 내 트리의 메모 입력 칸을 한 번 가리킨다', { skip: REQUIRE ? false : skip, timeout: 90000 }, async (t) => {
  const server = await start();
  const browser = await launchBrowser();
  t.after(async () => {
    await browser.close();
    await server.close();
  });
  const dev = await device(browser, server.origin, { width: 1366 });
  const { p } = dev;
  const key = await mine(p, '내 바다', [['파도 하나', '저녁 바다'], ['파도 둘', '아침 바다']]);
  await fresh(p);
  await p.evaluate(() => {
    for (const k of ['tip.feel', 'tip.order', 'tip.ball', 'how.shape']) localStorage.setItem('lt72.' + k, '1');
  });
  await up(dev, '/v51/tree?t=' + key);
  const input = p.locator('#letter .ltWrite input');
  await input.waitFor({ state: 'visible' });
  const word = p.locator('.hwTip.on .hwSay');
  assert.ok(await word.waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false), '메모 안내가 보여야 한다');
  assert.equal(await word.innerText(), '메모');
  const a = await input.boundingBox();
  const b = await word.boundingBox();
  assert.ok(Math.abs((a.x + a.width / 2) - (b.x + b.width / 2)) < 1, '입력 칸의 가운데를 가리킨다');
  await input.click();
  await word.waitFor({ state: 'hidden' });
  assert.equal(await input.evaluate((e) => e === document.activeElement), true);
  assert.equal(await p.evaluate(() => localStorage.getItem('lt72.how.memo')), '1');
});

test('#3215 처음 한 번의 말풍선과 손가락: 트리를 열 때마다 하나씩, 초점을 빼앗지 않고 다시 나오지 않는다 · 화면 안내는 내 메뉴와 AI 창에서 열고 Esc 로 연 자리에 돌아온다', { skip: REQUIRE ? false : skip, timeout: 90000 }, async (t) => {
  const server = await start(), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, key = await mine(p, '내 바다', [['파도 하나'], ['파도 둘'], ['파도 셋']]), tip = p.locator('.tipOnce'), hint = p.locator('.hwTip.on .hwSay');
  await fresh(p); await up(dev, '/v51/tree?t=' + key); await tip.waitFor({ timeout: 15000 }); assert.equal(await tip.innerText(), '이 순간의 느낌이에요. 누르면 바꿀 수 있어요.'); assert.equal(await p.evaluate(() => document.activeElement === document.body), true, '초점을 가져가지 않는다');
  await p.mouse.click(700, 5); await tip.waitFor({ state: 'detached' }); await hint.waitFor({ timeout: 15000 }); assert.equal(await hint.innerText(), '모양'); assert.equal(await p.locator('.hwTip').evaluate((e) => getComputedStyle(e).pointerEvents), 'none', '아래 화면은 그대로 눌린다');
  await up(dev, '/v51/tree?t=' + key); await tip.waitFor({ timeout: 15000 }); assert.equal(await tip.innerText(), '보는 순서를 고를 수 있어요.', '다음에 열면 다음 것');
  await up(dev, '/v51/tree?t=' + key); await p.waitForTimeout(2500); assert.equal(await tip.count(), 0, '다 본 것은 다시 나오지 않는다');
  // 내 메뉴 → 사용법. 말풍선과 화면 안내는 함께 나오지 않는다.
  await p.evaluate(() => { localStorage.setItem('lt72.how.all', '1'); localStorage.removeItem('lt72.brandHintSeen'); }); await up(dev, '/v51/'); await oldHome(p); await p.locator('#brandHint').waitFor({ timeout: 5000 });
  await p.locator('#meGo').click(); await p.locator('#mine [data-to=help]').click(); await p.locator('#mine [data-to=use]').click(); await p.locator('#mine .mnGuide').click(); await p.locator('#learnPick .c').first().click(); await p.locator('#learn .lnMean').waitFor({ timeout: 8000 });
  assert.deepEqual(await p.evaluate(() => [document.activeElement.classList.contains('yes'), !!document.getElementById('brandHint')?.getClientRects().length]), [true, false], '불러서 열면 초점이 안으로');
  await p.locator('#learn .yes').click(); await p.locator('#learn .lnSpot:not(.out)').waitFor({ state: 'attached' }); assert.match(await p.locator('#learn .lnBar b').textContent(), /^1 \/ \d+$/);
  await p.keyboard.press('Escape'); await p.waitForFunction(() => !Guide51.on && !document.getElementById('learn') && document.activeElement !== document.body, null, { timeout: 3000 });
  // AI 창에서도 연다(손님의 AI 창은 로그인 안내다).
  const g = await device(browser, server.origin, { width: 390 }); await mine(g.p, '내 바다', [['파도 하나']]); await up(g, '/v51/tree?g=s2'); await askFriend51(g.p); await g.p.locator('.hbFoot button', { hasText: '이 화면 배우기' }).click(); await g.p.locator('#learn .lnMean', { hasText: '트리' }).waitFor({ timeout: 8000 });
  assert.deepEqual([dev.errors, g.errors], [[], []]);
});

test('#3215 안내: 열일곱 모양의 친구와 모든 화면에서 있는 단추만 짚고, 대신 누르지 않는다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await start(), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, key = await mine(p, '내 바다', [['파도 하나'], ['파도 둘'], ['파도 셋'], ['파도 넷'], ['파도 다섯'], ['파도 여섯']]);
  const wear = async (id) => { await p.evaluate(async ([k, s]) => { await account.look(k, s); await Store.load(); LT.go('/tree?t=' + k); }, [key, id]); await p.waitForFunction((s) => document.getElementById('treeShape').dataset.shape === s, id, { timeout: 8000 }); await p.waitForTimeout(350); };
  await up(dev, '/v51/tree?t=' + key); await palUp(p);
  for (const id of shapes) {
    await wear(id); await palUp(p);
    const got = await p.evaluate(async (id) => {
      const G = Pal51.GUIDE, kinds = Object.keys(G).filter((k) => k === id || id === 'love' && /^love/.test(k)), same = kinds.every((k) => T('gp_' + k).split('|').length === G[k][2].filter((x) => !x[0]).length), say = Pal51.layer.querySelector('.palTalk'), host = document.getElementById('treeShape').getBoundingClientRect(), was = TreePage.at, seen = [], out = [];
      let clicks = 0; const count = (e) => { if (!e.composedPath().includes(Pal51.layer)) clicks++; }; document.addEventListener('click', count, true);
      for (let i = 0; i < 16; i++) { Pal51.poke(); for (let n = 0; n < 40 && say.hidden; n++) await new Promise((ok) => setTimeout(ok, 25)); const s = say.querySelector('span')?.textContent; if (seen.includes(s)) break; seen.push(s); const r = say.getBoundingClientRect(); if (r.left < host.left - 1 || r.right > host.right + 1 || r.top < host.top - 1 || r.bottom > host.bottom + 1) out.push(s); Pal51.poke(); }
      document.removeEventListener('click', count, true); const old = document.querySelector('#treeShape .limeBox')?.shadowRoot; const extra = old ? [...old.querySelectorAll('.resident,.stuck,.figure,.wtPal')].filter((e) => e.getClientRects().length).length : 0;
      return { same, n: seen.length, share: seen.some((s) => s.startsWith('[공유]')), out, clicks, still: TreePage.at === was, extra };
    }, id);
    assert.ok(got.n >= 4, id + ' ' + got.n); assert.deepEqual([got.same, got.share, got.out, got.clicks, got.still, got.extra], [true, true, [], 0, true, 0], id);
  }
  // 남의 트리: 내 화면에서만 바뀐다고 말하고, 주인만의 말은 하지 않는다.
  await p.evaluate((k) => account.look(k, 'mind'), key); await server.publish({ subjectId: 'subject-a', treeId: key, shareId: share('A') });
  const b = await device(browser, server.origin, { width: 1366, as: 'subject-b' }); await up(b, '/v51/tree?t=' + share('A')); await palUp(b.p); await b.p.evaluate(() => Pal51.poke()); await b.p.locator('.palTalk:visible').waitFor(); assert.match(await b.p.locator('.palTalk').innerText(), /남의 트리도 마음껏 만져 봐/);
  await b.p.emulateMedia({ reducedMotion: 'no-preference' }); const rev = await b.p.evaluate(async () => { const before = TreePage.tree.moments.map((m) => m.momentKey).join(), end = Pal51.demo(); await new Promise((ok) => setTimeout(ok, 2600)); const ghosts = document.querySelectorAll('.palGhost').length; await end; return [ghosts, TreePage.tree.moments.map((m) => m.momentKey).join() === before, document.querySelectorAll('.palGhost,.palNote').length, document.querySelector('.palTalk').innerText.split('\n')[0]]; });
  assert.deepEqual(rev, [2, true, 0, '이제 네가 해 봐. 남의 트리라 네 화면에서만 바뀌어'], '시범은 그림만 움직인다'); await b.ctx.close();
  // 다른 화면: 짚는 곳이 모두 있고, 한 바퀴 돌아도 화면은 그대로다.
  //   짚기만 하는 화면 안내는 한국어가 아닌 화면의 것이다(한국어는 즐기는 법이 맡는다)
  await mockLists(dev.ctx, listData({ trees: 12 })); await dev.ctx.addInitScript(() => localStorage.setItem('lt72.lang', 'en'));
  const tour = () => p.evaluate(async () => {
    const out = [], was = LT.here() + ' ' + (TreePage.tree ? TreePage.at : ''); let clicks = 0; await Guide51.open(); const box = document.getElementById('tutor'), count = (e) => { if (!e.composedPath().includes(box)) clicks++; }; document.addEventListener('click', count, true); const nums = box.querySelector('.ttBar b'), n = +nums.textContent.split('/')[1];
    for (let i = 0; i < n; i++) {
      const r = box.querySelector('.ttSpot').getBoundingClientRect(), s = box.querySelector('.ttSay').getBoundingClientRect(), bar = box.querySelector('.ttBar').getBoundingClientRect(), e = document.elementFromPoint(Math.max(1, Math.min(innerWidth - 2, (r.left + r.right) / 2)), Math.max(1, Math.min(innerHeight - 2, (r.top + r.bottom) / 2)));
      out.push([box.querySelector('.ttSay').textContent, r.width > 8 && !!e && !box.contains(e), s.left >= 0 && s.right <= innerWidth && s.top >= 0 && s.bottom <= innerHeight, bar.left >= 0 && bar.right <= innerWidth]); if (i < n - 1) box.querySelectorAll('.ttBar>button')[2].click();
    }
    const small = [...box.querySelectorAll('button')].filter((b) => { const r = b.getBoundingClientRect(), a = getComputedStyle(b, '::after'); return Math.max(r.width, parseFloat(a.width) || 0) < 43.5 || Math.max(r.height, parseFloat(a.height) || 0) < 43.5; }).map((b) => b.textContent || b.title);
    document.removeEventListener('click', count, true); Guide51.close(); return { out, clicks, small, same: was === LT.here() + ' ' + (TreePage.tree ? TreePage.at : '') };
  });
  for (const [path, k] of [['', 'home'], ['moments', 'moments'], ['trees', 'trees'], ['lovees', 'lovees'], ['rank', 'rank'], ['space', 'space'], ['tree?t=' + key, 'tree']]) {
    await up(dev, '/v51/' + path); await p.waitForTimeout(1100);
    const [all, got] = [await p.evaluate((s) => T('tt_' + s).split('|'), k), await tour()];
    assert.equal(all.length, await p.evaluate((s) => Guide51.SCREEN[s].length, k), k + ': 말과 짚을 곳의 수가 같다'); assert.deepEqual(got.out.map((x) => x[0]), all.filter((w) => got.out.some((x) => x[0] === w)), k); assert.ok(got.out.length >= all.length - 1, k + ': 지금 화면에 없는 단추만 건너뛴다'); assert.deepEqual([got.out.filter((x) => x.includes(false)), got.clicks, got.small, got.same], [[], 0, [], true], k);
  }
  await p.evaluate(() => Guide51.open()); await p.locator('#tutor .ttTabs [data-k=menu]').click(); assert.equal(await p.locator('#tutor .ttBar b').textContent(), '1 / 7', '메뉴 일곱 줄'); await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(700); await p.evaluate(() => Guide51.close()); await up(dev, '/v51/'); await p.waitForTimeout(700); assert.deepEqual((await tour()).small, [], '390 의 누름 칸');
  assert.deepEqual(dev.errors, []);
});

test('#3215 안내: 가만히 두면 돌아다니고, 영상이 나오거나 움직임을 줄이면 서 있으며, 재생기를 덮지 않는다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await start(), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const seed = await device(browser, server.origin, { width: 1366 }), key = await mine(seed.p, '내 바다', [['파도 하나'], ['파도 둘'], ['파도 셋']]); await seed.ctx.close();
  const walk = async (motion, play) => {
    const d = await device(browser, server.origin, { width: 1366 }), q = d.p; await q.emulateMedia({ reducedMotion: motion }); await up(d, '/v51/tree?t=' + key); await palUp(q); await q.waitForTimeout(700);
    if (play) { await tapPlay(q); await q.waitForFunction(() => TreePage.playing, null, { timeout: 8000 }); await q.waitForTimeout(1600); }
    const places = new Set(); for (let i = 0; i < 34; i++) { places.add(await q.evaluate(() => Pal51.at.slice(0, 2).map(Math.round).join())); await q.waitForTimeout(500); }
    assert.deepEqual(d.errors, []); await d.ctx.close(); return places.size;
  };
  const [free, film, still] = await Promise.all([walk('no-preference', false), walk('no-preference', true), walk('reduce', false)]);
  assert.ok(free >= 2, '가만히 두면 자리를 옮긴다 ' + free); assert.equal(film, 1, '영상이 나올 때는 서 있는다'); assert.equal(still, 1, '움직임을 줄이면 서 있는다');
  // 화면 안내의 어두운 막은 재생기도 덮는다. 여는 동안 영상을 쉬게 했다가 닫으면 잇는다.
  const d = await device(browser, server.origin, { width: 1366 }), q = d.p; await up(d, '/v51/tree?t=' + key); await palUp(q); await tapPlay(q); await q.waitForFunction(() => TreePage.playing, null, { timeout: 8000 });
  await q.evaluate(() => Guide51.open()); await q.waitForFunction(() => !TreePage.playing, null, { timeout: 4000 }); await q.keyboard.press('Escape'); await q.waitForFunction(() => TreePage.playing, null, { timeout: 6000 });
  // 재생기가 모양 안으로 들어오는 보기에서는 친구가 숨는다.
  for (const s of ['wall', 'index', 'book']) {
    await q.evaluate(async ([k, s]) => { await account.look(k, s); await Store.load(); LT.go('/tree?t=' + k); }, [key, s]); await q.waitForFunction((s) => document.getElementById('treeShape').dataset.shape === s, s, { timeout: 8000 });
    await settle(q, () => { const l = Pal51.layer, r = l?.isConnected && !l.hidden ? l.querySelector('.palMe')?.getBoundingClientRect() : null; return r ? [r.left, r.top, r.width, r.height] : null; }, null, { label: s + ' 친구 자리' });
    await press51(q, '#seeBig');
    await settle(q, () => { const l = Pal51.layer, f = Limo51.films() || []; const els = l ? [...l.querySelectorAll('.palMe,.palTalk')].filter((e) => e.getClientRects().length) : []; return [els.length, ...els.flatMap((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }), ...f.flatMap((x) => [x.left, x.top, x.width, x.height])]; }, null, { label: s + ' 친구·재생기 자리' });
    const bad = await q.evaluate(() => { const l = Pal51.layer; if (!l?.isConnected || l.hidden) return []; const hit = (a, b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1, frames = Limo51.films(); return [...l.querySelectorAll('.palMe,.palTalk:not([hidden])')].filter((e) => frames.some((f) => hit(e.getBoundingClientRect(), f))).map((e) => e.className); }); assert.deepEqual(bad, [], s); await press51(q, '#seeBig'); await q.waitForTimeout(300);
  }
  assert.deepEqual(d.errors, []); await d.ctx.close();
});

test('#3376 처음 배우기: 책 단추로 목록을 열고, 손가락이 눌러 보이는 동안 재생기를 가리지 않으며, 보여 주기만 할 뿐 아무것도 저장하지 않는다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const server = await start(), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  await Promise.all([1366, 390].map(async (width) => {
    const dev = await device(browser, server.origin, { width }), { p } = dev, sent = [], got = []; await p.setViewportSize({ width, height: width < 500 ? 844 : 900 }); await p.emulateMedia({ reducedMotion: 'no-preference' });
    await p.addInitScript(() => localStorage.setItem('lt72.learn.speed', '2')); p.on('request', (r) => got.push(new URL(r.url()).pathname)); await up(dev, '/v51/'); await p.waitForTimeout(1200);
    assert.deepEqual(got.filter((x) => /learn\/(learn|lessons|practice)|\/docs\//.test(x)), [], width + ': 처음 여는 화면에서는 받지 않는다');
    if (width > 1000) await p.locator('#learnGo').click(); else await p.evaluate(() => Guide51.pick());
    await p.locator('#learnPick[open]').waitFor({ timeout: 8000 });
    const list = await p.evaluate(async () => { const { ORDER } = await import('/v51/learn/lessons.js'), d = document.getElementById('learnPick'), small = [...d.querySelectorAll('button')].filter((b) => { const r = b.getBoundingClientRect(), a = getComputedStyle(b, '::after'); return Math.max(r.width, parseFloat(a.width) || 0) < 43.5 || Math.max(r.height, parseFloat(a.height) || 0) < 43.5; }).map((b) => b.textContent); return [d.querySelectorAll('.c').length === ORDER.length, d.querySelector('.ev9 small').textContent.includes('메뉴 ' + ORDER.length + '개'), small, d.scrollWidth <= d.clientWidth + 1]; });
    assert.deepEqual(list, [true, true, [], true], width + ': 단원 수는 센 것이고 누름 칸은 44px'); await p.locator('#learnPick .x').click();
    // 속마음과 댓글 단원: 연습 트리에 적어 보이지만 서버로는 아무것도 가지 않는다
    p.on('request', (r) => { if (new URL(r.url()).origin === server.origin && r.method() !== 'GET') sent.push(r.method() + ' ' + new URL(r.url()).pathname); });
    await p.evaluate(async () => (await import('/v51/learn/learn.js')).start('note', 0, true)); const seen = new Set(), over = []; let end = '';
    for (const till = Date.now() + 150000; Date.now() < till && !end;) {
      const s = await p.evaluate(() => {
        const b = document.getElementById('learn'), e = b?.querySelector('.lnEnd'); if (!b || e) return { end: e?.querySelector('h2')?.textContent || '닫힘' }; if (b.querySelector('.lnSpot').classList.contains('out')) return {};
        const hit = (x, y) => x.left < y.right - 1 && x.right > y.left + 1 && x.top < y.bottom - 1 && x.bottom > y.top + 1, films = [...document.querySelectorAll('iframe')].filter((n) => n.offsetWidth > 120 && n.getClientRects().length && getComputedStyle(n).visibility !== 'hidden').map((n) => n.getBoundingClientRect());
        return { say: b.querySelector('.lnSay b')?.textContent, over: ['.lnBar', '.lnSay'].some((q) => films.some((f) => hit(f, b.querySelector(q).getBoundingClientRect()))) };
      });
      if (s.end) end = s.end; if (s.say) { seen.add(s.say); over.push(s.over); } await p.waitForTimeout(150);
    }
    let run = 0, most = 0; for (const x of over) { run = x ? run + 1 : 0; most = Math.max(most, run); }      // 재생기가 막 뜬 순간의 한 번(0.25초)은 바로 비켜선다
    assert.match(end, /속마음과 댓글.*다 봤어요/); assert.ok(seen.size >= (width < 500 ? 8 : 15), width + ': 걸음 ' + seen.size); assert.ok(most <= 3, width + ': 재생기에 이어서 걸친 수 ' + most); assert.deepEqual(sent, [], width + ': 저장 0');
    await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.getElementById('learn')); assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }));
});

test('#3376 사용 설명서: 모든 쪽이 열리고 끊긴 길이 없으며, 찾기와 목차가 되고, [해 보기]는 그 창을 바로 연다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await start(), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev; await dev.go('/v51/docs/'); await p.locator('#dMain h1').waitFor();
    const all = await p.evaluate(async () => {
      const ids = DOCS.flatMap((g) => g.pages.map((x) => x.id)), bad = [];
      for (const id of ids) { location.hash = id; await new Promise((ok) => setTimeout(ok, 25)); const m = document.getElementById('dMain'); if (!m.querySelector('h1')?.textContent || document.documentElement.scrollWidth > innerWidth) bad.push(id); for (const a of m.querySelectorAll('a[href^="#"]')) if (!ids.includes(a.getAttribute('href').slice(1))) bad.push(id + ' → ' + a.getAttribute('href')); }
      return [new Set(ids).size === ids.length, bad];
    });
    assert.deepEqual(all, [true, []], String(width));
    if (width < 500) { await p.locator('#dMenu').click(); assert.equal(await p.locator('#dNav').isVisible(), true); }
    await p.locator('#dFind input').fill('티켓'); await p.waitForFunction(() => /티켓/.test(document.getElementById('dMain').textContent)); assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
  const dev = await device(browser, server.origin, { width: 1366 }); await up(dev, '/v51/?do=add'); await dev.p.waitForFunction(() => Composer.on, null, { timeout: 8000 }); assert.deepEqual(dev.errors, []);
});
