// #3213 컴퓨터 화면에서 모양 안에 앉는 재생기(달력 · 그림책 · LP · 기억조각상)와 눕힌 휴대폰. 유튜브는 대역이다.
// 규칙: 도는 재생기는 늘 보이는 자리(200×200 이상)에 있고, 그 위를 아무것도 덮지 않으며, 저절로 시작하는 재생은 소리 없이 시작한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, device } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';
import { save51, open51, tapPlay, press51 } from './helpers/v5-server-2840-tree.mjs';

const opts = { skip: REQUIRE ? false : skip, timeout: 180000 };
const start = async (t) => { const server = await startV5Server({ root: SITE }), browser = await launchBrowser(); t.after(async () => { await browser.close(); await server.close(); }); return { server, browser }; };
const until = (p, f, arg) => p.waitForFunction(f, arg, { timeout: 10000 });
// 움직임을 줄이지 않은 기기(저절로 시작하는 재생은 여기서 본다). 창 크기를 따로 정할 수 있다.
const lively = async (browser, origin, { width = 1366, height = 900 } = {}) => {
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'no-preference', deviceScaleFactor: 1 });
  await ctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { asked: true }, tester_b: { asked: true } })); } catch {} });
  const p = await ctx.newPage(), errors = []; p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(origin + '/auth/login?next=%2Fv5%2F', { waitUntil: 'load' }); await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
  return { ctx, p, errors, go: (path) => p.goto(origin + path, { waitUntil: 'load' }) };
};
// 모양 안(그림자 뿌리)에서 본다.
const inShape = (p, fn, arg) => p.evaluate(({ fn, arg }) => (new Function('r', 'arg', 'return (' + fn + ')(r, arg)'))(document.querySelector('#treeShape .limeBox').shadowRoot, arg), { fn: fn.toString(), arg });
// 도는 재생기: 몇 개인가, 200×200 이상으로 보이는가, 그 한가운데를 다른 것이 덮지 않는가, 숨은 왼쪽 칸에 있는가, 소리 없이 도는가
const player = (p) => p.evaluate(() => {
  // 미리 걸어 둔 재생기(화면 밖의 #ltWarm, 돌지 않는다)는 세지 않는다.
  const all = (window.__yt?.players || []).filter((x) => !x.destroyed && x.iframe.isConnected && x.iframe.getRootNode().host?.id !== 'ltWarm'), x = all.at(-1), f = x?.iframe; if (!f) return { n: 0, playing: TreePage.playing };
  const r = f.getBoundingClientRect(), hit = f.getRootNode().elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return { n: all.length, playing: TreePage.playing, big: r.width >= 200 && r.height >= 200, seen: getComputedStyle(f).visibility !== 'hidden' && hit === f, left: !!f.closest('#seeSlot'), quiet: x.quiet ?? !!x.opts.playerVars?.mute };
});
// 대역 재생기는 소리를 끄고 켜는 것을 적지 않는다: 여기서 적는다.
const hearing = (p) => p.evaluate(() => { const P = YT.Player.prototype; if (P.heard) return; P.heard = true; const m = P.mute, u = P.unMute; P.mute = function () { this.quiet = true; return m.call(this); }; P.unMute = function () { this.quiet = false; return u.call(this); }; });
// 6초짜리 순간들(서로 다른 자리에서 시작한다). more(i) 로 값을 더한다.
const clips = (n, more = () => ({})) => Array.from({ length: n }, (_, i) => ({ momentKey: 'v51-moment-' + String(i + 1).padStart(5, '0'), id: 'dQw4w9WgXcQ', start: 1 + i * 10, hit: 2 + i * 10, end: 7 + i * 10, whole: false, out: false, note: '순간 ' + (i + 1), memo: '', shape: '하트', vertical: false, videoTitle: '영상 ' + (i + 1), ...more(i) }));
const plant = (dev, skin, ms, name = '5.1 자리') => dev.p.evaluate(async ({ skin, ms, name }) => (await account.save({ name, skin, moments: ms })).key, { skin, ms, name });
// 도는 재생기가 보이지 않는 자리(200×200 보다 작거나 · 숨었거나 · 덮였거나)에 있은 적이 있는지 그림마다 지켜본다.
const watching = (p) => p.evaluate(() => {
  const w = window.__seat = { hid: [], seen: 0 };
  const look = () => {
    for (const x of (window.__yt?.players || [])) {
      if (x.destroyed || x.state !== 1 || !x.iframe.isConnected || x.iframe.getRootNode().host?.id === 'ltWarm') continue;
      const f = x.iframe, r = f.getBoundingClientRect(), top = f.getRootNode().elementFromPoint(r.left + r.width / 2, r.top + r.height / 2), ok = r.width >= 200 && r.height >= 200 && getComputedStyle(f).visibility !== 'hidden' && top === f;
      w.seen += 1; if (!ok && w.hid.length < 6) w.hid.push((f.closest('#seeSlot') ? '왼쪽 칸 ' : '') + Math.round(r.width) + 'x' + Math.round(r.height) + ' 순간 ' + TreePage.at + ' 위에 ' + (top === f ? '없음' : top ? [top, top.parentElement, top.parentElement?.parentElement, top.parentElement?.parentElement?.parentElement].filter(Boolean).map((e) => e.tagName.toLowerCase() + '.' + String(e.className).split(' ').slice(0, 3).join('.')).join(' < ') : '아무것도'));
    }
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
});
const watched = (p) => p.evaluate(() => window.__seat);
// 재생기 한가운데가 그 사진(sel) 한가운데에 있고, 돌고 있다.
const onPhoto = (sel) => { const r = document.querySelector('#treeShape .limeBox').shadowRoot, f = r.querySelector('.bkSeat iframe'), n = r.querySelector(sel); if (!f || !n || !TreePage.playing) return false; const a = f.getBoundingClientRect(), b = n.getBoundingClientRect(); return a.width >= 200 && Math.abs(a.left + a.width / 2 - b.left - b.width / 2) < 3 && Math.abs(a.top + a.height / 2 - b.top - b.height / 2) < 3; };
const inPlace = async (p, sel, label, at) => {
  await until(p, (at) => TreePage.at === at, at); await p.waitForFunction(onPhoto, sel, { timeout: 6000 }).catch(() => {});
  const s = await player(p); assert.deepEqual([s.n, s.playing, s.big, s.seen, s.left, await p.evaluate(onPhoto, sel)], [1, true, true, true, false, true], label + ': 재생기는 하나이고 그 사진 자리에서 보이게 돈다 ' + JSON.stringify(s));
};

test('#3213 42-2 눕힌 휴대폰(폭 844 · 높이 390): 느낌 색은 세운 휴대폰 · 컴퓨터 화면처럼 모든 모양에 붙고(디자인 11판), 축하의 색은 휴대폰과 같다', opts, async (t) => {
  const { server, browser } = await start(t);
  const look = async (width, height) => {
    const dev = await lively(browser, server.origin, { width, height }), { p } = dev;
    const key = await p.evaluate(async (ms) => (await account.save({ name: '느낌 서른', skin: 'mind', moments: ms })).key, Array.from({ length: 30 }, (_, i) => ({ momentKey: 'v51-moment-' + String(i + 1).padStart(5, '0'), id: 'dQw4w9WgXcQ', start: 1 + i, hit: 2 + i, end: 5 + i, whole: false, out: false, note: '순간 ' + (i + 1), memo: '', shape: '멋짐', vertical: false, videoTitle: '영상 ' + (i + 1) })));
    await open51(dev, key);
    const feels = await inShape(p, (r) => [...new Set([...r.querySelectorAll('.leafy')].map((e) => e.dataset.k))].join());
    // 축하 화면이 점에 칠하는 색을 모은다.
    const inks = await p.evaluate(async () => { const seen = new Set(), was = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'fillStyle'); Object.defineProperty(CanvasRenderingContext2D.prototype, 'fillStyle', { configurable: true, get() { return was.get.call(this); }, set(v) { seen.add(String(v)); was.set.call(this, v); } }); Cheer.open(TreePage.tree); for (let i = 0; i < 300 && !seen.size; i += 1) await new Promise(requestAnimationFrame); Object.defineProperty(CanvasRenderingContext2D.prototype, 'fillStyle', was); return [...seen].sort().join(); });
    assert.deepEqual(dev.errors, [], width + '×' + height + ' 화면 오류 0'); await dev.ctx.close(); return { feels, inks };
  };
  const phone = await look(390, 844), lying = await look(844, 390), desk = await look(1366, 900);
  assert.ok(phone.inks, '축하 화면이 점을 칠한다: ' + JSON.stringify(phone));
  assert.deepEqual(lying, phone, '눕힌 휴대폰은 세운 휴대폰과 같다');
  assert.deepEqual([phone.feels, desk.feels, desk.inks !== phone.inks], ['3', '3', true], '느낌 값이 휴대폰과 컴퓨터 화면의 모양에 붙는다');
});

test('#3213 56-1 LP 전체 보기: 창이 높아도 재생 단추가 재생기를 덮지 않고, [영상 크게]에서 창이 좁아도 ‹ › 가 재생기 뒤에 깔리지 않는다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, key = await save51(dev, 'lp', 4);
  const shown = () => { const r = document.querySelector('#treeShape .limeBox').shadowRoot, f = r.querySelector('.lpSlot iframe'); if (!f || !TreePage.playing) return false; const q = f.getBoundingClientRect(); return r.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2) === f; };
  // 재생기를 덮은 단추(덮음)와, 재생기 뒤에 깔려 눌리지 않는 단추(깔림)
  const meets = () => inShape(p, (r) => {
    const frame = r.querySelector('.lpSlot iframe'), f = frame.getBoundingClientRect(), bad = [];
    for (const b of r.querySelectorAll('.lpWide button')) {
      const q = b.getBoundingClientRect(), name = b.className || b.textContent; if (!q.width || b.closest('[inert],[hidden]')) continue;
      const x0 = Math.max(q.left, f.left), x1 = Math.min(q.right, f.right), y0 = Math.max(q.top, f.top), y1 = Math.min(q.bottom, f.bottom), use = b.matches('.lpStep2,.lpShut,.lpKeys button,.lpBigBtn');
      if (x1 - x0 > .5 && y1 - y0 > .5) { if (r.elementFromPoint((x0 + x1) / 2, (y0 + y1) / 2) !== frame) bad.push('덮음 ' + name + ' ' + Math.round(x1 - x0) + 'x' + Math.round(y1 - y0)); else if (use) bad.push('깔림 ' + name + ' ' + Math.round(x1 - x0) + 'x' + Math.round(y1 - y0)); }
      if (use && getComputedStyle(b).visibility !== 'hidden' && (q.left < 0 || q.right > innerWidth || q.top < 0 || q.bottom > innerHeight)) bad.push('밖 ' + name);
    }
    return bad;
  });
  for (const [width, height] of [[1366, 900], [1366, 1300], [1920, 1200], [768, 1024], [1000, 900]]) {
    await p.setViewportSize({ width, height }); await open51(dev, key); await press51(p, '#seeBig'); await until(p, () => !!document.querySelector('#treeShape .limeBox').shadowRoot.querySelector('.lpWide .lpKeys .lpMain'));
    await inShape(p, (r) => r.querySelector('.lpKeys .lpMain').click()); await until(p, shown);      // 판이 올라와 재생기가 보일 때까지
    let at = await player(p); assert.deepEqual([at.n, at.big, at.seen, await meets()], [1, true, true, []], width + '×' + height + ' 전체 보기: 재생기는 하나이고 아무것도 덮지 않는다');
    await inShape(p, (r) => r.querySelector('.lpAside .lpBigBtn:not(.obSound)').click()); await until(p, () => document.querySelector('#treeShape .limeBox').shadowRoot.querySelector('.lpWide').classList.contains('large')); await until(p, shown);
    at = await player(p); assert.deepEqual([at.n, at.big, at.seen, await meets()], [1, true, true, []], width + '×' + height + ' 영상 크게: ‹ › 와 닫기가 재생기 밖에서 보인다');
    await inShape(p, (r) => r.querySelector('.lpShut').click()); await until(p, () => !document.querySelector('#treeShape .limeBox').shadowRoot.querySelector('.lpWide').classList.contains('large'));
  }
  assert.deepEqual(dev.errors, [], '화면 오류 0'); await dev.ctx.close();
});

// #3281 원 안의 그림이 아니라 실제 누름 칸과 그 위에 보이는 요소를 잰다.
function penArea(button) {
  const root = button.getRootNode(), b = button.getBoundingClientRect();
  const x = b.left + b.width / 2, y = b.top + b.height / 2;
  const hit = (u, v) => document.elementFromPoint(u, v) === root.host && button.contains(root.elementFromPoint(u, v));
  const overlap = (el) => {
    const a = el.getBoundingClientRect();
    return Math.min(a.right, b.right) > Math.max(a.left, b.left) && Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top);
  };
  const page = button.closest('.volume');
  return {
    center: hit(x, y), corners: [b.left + 1, b.right - 1].every((u) => [b.top + 1, b.bottom - 1].every((v) => hit(u, v))),
    size: Math.min(b.width, b.height) >= 44, covered: [...page.querySelectorAll('.pad p,.when,.stick,.turn')].some(overlap)
  };
}

test('#3281 그림책 연필은 양쪽 보기에서 44px이고 글을 가리지 않으며 마우스로 고쳐 저장한다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  const long = Array.from({ length: 11 }, (_, i) => `${i + 1}번째 줄에 길게 남긴 그림책의 기억`).join('\n');
  const book = p.locator('#treeShape .book'), pen = book.locator('.volume .pad [data-pen]');
  const failed = [];
  for (const [n, memo] of ['', '한 줄 메모', long].entries()) {
    const key = await plant(dev, 'book', clips(3, () => ({ memo })), '연필 ' + n);
    await open51(dev, key);
    await book.locator('.jacket').click();
    await book.locator('.jacket').waitFor({ state: 'detached' });
    for (const mode of ['small', 'full']) {
      if (mode === 'full') await press51(p, '#seeBig');
      await p.locator('#treeShape .book.' + mode).waitFor();
      for (const width of [768, 1024, 1366, 1920]) {
        await p.setViewportSize({ width, height: 900 });
        for (const i of [0, 1, 2]) {
          await p.evaluate((at) => TreePage.show(TreePage.tree.moments[at].momentKey), i);
          await until(p, (at) => TreePage.at === at, i);
          await book.locator('.volume .sheet').waitFor({ state: 'hidden' });
          await p.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(true)))));
          const area = await pen.evaluate(penArea);
          assert.equal(await book.locator('.volume .pad p').count(), [0, 1, 9][n]);
          if (!area.center || !area.corners || !area.size || area.covered) failed.push({ width, mode, n, i, area });
        }
      }
    }
  }
  assert.deepEqual(failed, []);
  await p.setViewportSize({ width: 1366, height: 900 });
  const key = await plant(dev, 'book', clips(3, () => ({ memo: '앞 글' })), '마우스 연필');
  await open51(dev, key);
  await book.locator('.jacket').click();
  await book.locator('.jacket').waitFor({ state: 'detached' });
  for (const [mode, text] of [['small', '작은 책에서 저장'], ['full', '전체 보기에서 저장']]) {
    await p.locator('#treeShape .book.' + mode).waitFor();
    // 57-2(확정 디자인 v7.12): 연필은 큰 메모장(#memoPad)을 연다. 거기서 고치고 닫는다.
    await pen.click();
    await p.locator('#memoPad textarea').fill(text);
    await p.locator('#memoPad .padDone').click();
    await until(p, (s) => TreePage.now.memo === s, text);
    assert.equal(await p.evaluate(async (k) => (await account.tree(k)).moments[0].memo, key), text);
    const saved = await p.evaluate(async (k) => (await (await fetch('/api/v5/tree-extras?treeId=' + encodeURIComponent(k))).json()).extras, key);
    assert.equal(saved.moments['v51-moment-00001'].memo, text, '서버에도 고친 글이 남는다');
    if (mode === 'small') {
      assert.equal(await book.locator('.volume .left .stick').count(), 1);
      await book.locator('.volume .turn').click();
      await until(p, () => TreePage.at === 1);
      const rect = await book.locator('.volume').boundingBox();
      await p.mouse.move(rect.x + rect.width * .15, rect.y + rect.height * .6);
      await p.mouse.down();
      await p.mouse.move(rect.x + rect.width * .85, rect.y + rect.height * .6, { steps: 12 });
      await p.mouse.up();
      await until(p, () => TreePage.at === 0);
      await press51(p, '#seeBig');
    }
  }
  assert.deepEqual(dev.errors, []);
});

test('#3281 달력 바로 쓰기: 자판으로 열고 취소하거나 저장하면 같은 줄로 돌아오며 남의 트리에는 없다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  const key = await plant(dev, 'calendar', clips(3, () => ({ memo: '원래 글' })), '달력 바로 쓰기');
  await open51(dev, key);
  const top = p.locator('#treeShape .calendar .leafday.top'), line = top.locator('.lines');
  await line.waitFor();
  const focused = (el) => el.getRootNode().activeElement === el;
  assert.equal(await line.evaluate((el) => el.tabIndex), 0);
  assert.equal(await top.locator('.lines[tabindex="0"]').count(), 1);
  await top.locator('.node').focus();
  await p.keyboard.press('Tab');
  assert.ok(await line.evaluate(focused));
  for (const end of ['Escape', 'Enter']) {
    await p.keyboard.press('Enter');
    assert.ok(await line.evaluate((el) => el.isContentEditable));
    await line.fill('고친 글');
    await p.keyboard.press(end);
    const expected = end === 'Escape' ? '원래 글' : '고친 글';
    await until(p, (text) => TreePage.now.memo === text, expected);
    assert.equal(await line.textContent(), expected);
    assert.ok(await line.evaluate(focused));
    assert.equal(await line.evaluate((el) => el.isContentEditable), false);
  }
  await p.evaluate(() => LT.go('/tree?g=s0', { wear: 'calendar' }));
  await until(p, () => TreePage.tree?.mine === false && !!document.querySelector('#treeShape .limeBox')?.shadowRoot.querySelector('.calendar .leafday.top'));
  assert.equal(await top.locator('.lines.can,.lines[tabindex="0"],.lines[contenteditable=true]').count(), 0);
  assert.deepEqual(dev.errors, []);
});

// #3281 실제 저장만 실패시키고, 실패 응답을 처리한 뒤 종이와 원본을 따로 본다.
async function calendarDraft(t) {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 1366 });
  const { p } = dev;
  const plantCalendar = (name) => plant(dev, 'calendar', clips(3, () => ({ memo: '앞 글' })), name);
  const other = await plantCalendar('다른 달력');
  const key = await plantCalendar('보관한 달력');
  await open51(dev, key);
  const line = p.locator('#treeShape .calendar .leafday.top .lines.can');
  const open = async (text) => {
    await line.press('Enter');
    assert.equal(await line.evaluate((el) => el.isContentEditable), true);
    assert.equal(await line.textContent(), text);
  };
  const path = '**/api/v5/tree-extras**', isMemo = (req) => req.method() === 'PUT' && req.url().includes('/api/v5/tree-extras') && (req.postData() || '').includes('"memo"');
  const fail = async (text, { newer, retry = false, outside = false } = {}) => {
    await open(retry ? text : '앞 글');
    if (!retry) await line.fill(text);
    const block = async (route) => {
      if (!isMemo(route.request())) return route.continue();
      if (newer) await p.evaluate((value) => { TreePage.now.memo = value; }, newer);
      await route.fulfill({ status: 500, json: { error: { code: 'internal_error' } } });
    };
    await p.route(path, block);
    // 메모는 트리 전용 값으로 바로 보낸다(#3281). 그 저장을 실패시킨다.
    await p.evaluate(() => {
      const put = Memo.put;
      Memo.put = async (...args) => {
        Memo.put = put;
        const ok = await put(...args);
        window.lastMemo = { text: args[2], ok };
        return ok;
      };
      window.lastMemo = null;
    });
    const response = p.waitForResponse((res) => isMemo(res.request()) && res.status() === 500, { timeout: 6000 });
    if (outside) await press51(p, '#seeShape');
    else await p.keyboard.press('Enter');
    const res = await response;
    await res.finished();
    await until(p, () => window.lastMemo !== null);
    assert.deepEqual(await p.evaluate(() => window.lastMemo), { text, ok: false }, '실제 저장할 글과 실패 여부');
    await p.unroute(path, block);
    await p.locator('#toast').filter({ hasText: /다시/ }).waitFor();
    assert.equal(await p.evaluate(() => TreePage.now.memo), newer ?? '앞 글');
    assert.equal(await line.textContent(), newer ?? '앞 글', '저장 실패 뒤 종이를 원본과 맞춘다');
    assert.equal(await line.evaluate((el) => el.isContentEditable), false);
    if (outside) assert.equal(await p.evaluate(() => document.activeElement.id), 'seeShape');
  };
  t.after(() => assert.deepEqual(dev.errors, []));
  return { p, line, open, fail, key, other };
}

test('#3281 달력 저장 실패: 초점을 옮기지 않고 다시 열어 그대로 저장한다. 성공과 Esc 때 보관한 글을 삭제한다', opts, async (t) => {
  const { p, line, open, fail, key } = await calendarDraft(t);
  await fail('쓰던 글', { outside: true });
  await fail('쓰던 글', { retry: true });
  await open('쓰던 글');
  await p.keyboard.press('Escape');
  await open('앞 글');
  await p.keyboard.press('Escape');
  await fail('다시 저장');
  await open('다시 저장');
  await press51(p, '#seeShape');
  await until(p, () => TreePage.now.memo === '다시 저장');
  const saved = await p.evaluate(async (k) => (await (await fetch('/api/v5/tree-extras?treeId=' + encodeURIComponent(k))).json()).extras, key);
  assert.equal(saved.moments['v51-moment-00001'].memo, '다시 저장');
  await p.evaluate(() => { TreePage.now.memo = '그 뒤의 글'; });
  await open('그 뒤의 글');
  await p.keyboard.press('Escape');
  assert.equal(await line.textContent(), '그 뒤의 글');
});

test('#3281 달력 저장 실패: 다른 곳에서 고친 글은 늦게 온 실패보다 앞선다', opts, async (t) => {
  const { p, open, fail } = await calendarDraft(t);
  await fail('앞선 시도', { newer: '나중에 고친 글' });
  await open('나중에 고친 글');
  await p.keyboard.press('Escape');
});

test('#3281 달력 저장 실패: 순간과 트리별로 보관하고 회원을 바꾸면 삭제한다', opts, async (t) => {
  const { p, open, fail, key, other } = await calendarDraft(t);
  const turn = async (i) => {
    await p.evaluate((n) => TreePage.show(TreePage.tree.moments[n].momentKey), i);
    await until(p, (n) => TreePage.at === n && document.querySelector('#treeShape').lime.el.querySelector('.top .lines')?.dataset.key === TreePage.now.momentKey, i);
  };
  const visit = async (k) => {
    await p.evaluate((v) => LT.go('/tree?t=' + v, { wear: 'calendar' }), k);
    await until(p, (v) => TreePage.tree?.key === v, k);
    await turn(0);
  };
  await fail('첫 글');
  await turn(1);
  await fail('둘째 글');
  await visit(other);
  await open('앞 글');
  await p.keyboard.press('Escape');
  await visit(key);
  await open('첫 글');
  await p.keyboard.press('Escape');
  await turn(1);
  await open('둘째 글');
  await p.keyboard.press('Escape');
  await fail('회원 글');
  const nick = await p.evaluate(() => Store.nick);
  for (const name of ['다른 회원', nick]) {
    await p.evaluate((value) => Object.defineProperty(Store, 'nick', { configurable: true, value }) && true, name);
    await open('앞 글');
    await p.keyboard.press('Escape');
  }
});

test('#3213 57 그림책: 사진을 길게 눌러 돋보기를 보다가 손을 떼어도 오류가 없고, 그 누름으로 영상이 시작되지 않는다(1366)', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, key = await save51(dev, 'book', 4);
  await open51(dev, key); await press51(p, '#seeBig'); await until(p, () => !!document.querySelector('#treeShape .limeBox').shadowRoot.querySelector('.book.full .bkPhoto .node'));
  const c = await inShape(p, (r) => { const q = r.querySelector('.book.full .bkPhoto .node').getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height / 2]; });
  await p.mouse.move(c[0], c[1]); await p.mouse.down(); await until(p, () => !document.querySelector('#treeShape .limeBox').shadowRoot.querySelector('.lens').hidden);
  await p.mouse.up(); await p.waitForTimeout(400);
  const at = await player(p); assert.deepEqual([await inShape(p, (r) => r.querySelector('.lens').hidden), at.n, at.playing, dev.errors], [true, 0, false, []], '돋보기가 사라지고 영상은 시작되지 않으며 오류가 없다');
  await dev.ctx.close();
});

test('#3213 55-7 달력 전체 보기: 사진 자리에서 도는 중에 순간이 바뀌어도(다른 날 · 끝까지 봄 · 뜯긴 더미) 재생기는 새 사진 자리에서 보이게 돈다(1366)', opts, async (t) => {
  const { server, browser } = await start(t), dev = await lively(browser, server.origin), { p } = dev, top = '.top .node';
  const key = await plant(dev, 'calendar', clips(5, (i) => ({ at: Date.UTC(2026, 11, 2 + i * 3, 3) })));
  await open51(dev, key); await press51(p, '#seeBig'); await until(p, () => !!document.querySelector('#treeShape .limeBox').shadowRoot.querySelector('.calendar.full.sized .top .node'));
  await watching(p);
  await inShape(p, (r) => r.querySelector('.top .node').click()); await inPlace(p, top, '사진을 누름', 0);
  await inShape(p, (r) => r.querySelector('.cd.has:not(.on)').click()); await inPlace(p, top, '다른 날을 누름', 1);
  await p.evaluate(() => TreePage.seek(TreePage.now.end - .5)); await inPlace(p, top, '끝까지 봐서 다음으로', 2);
  // 한 장을 뜯으면 자리를 거두고 다음 순간이 가운데 창에서 돈다. 닫고 사진 자리에서 다시 튼 뒤, 뜯긴 더미를 누른다.
  await inShape(p, (r) => r.querySelector('.tear').click()); await until(p, () => TreePage.at === 3 && document.documentElement.classList.contains('popOn') && TreePage.playing, null);
  let s = await player(p); assert.deepEqual([s.n, s.big, s.seen], [1, true, true], '뜯은 뒤: 가운데 창에서 보이게 돈다');
  await p.keyboard.press('Escape'); await until(p, () => !document.documentElement.classList.contains('popOn'));
  await inShape(p, (r) => r.querySelector('.top .node').click()); await inPlace(p, top, '다시 사진을 누름', 3);
  await inShape(p, (r) => r.querySelector('.torn-pile').click()); await inPlace(p, top, '뜯긴 더미를 누름', 2);
  const w = await watched(p); assert.deepEqual([w.hid, w.seen > 0, dev.errors], [[], true, []], '도는 재생기가 숨은 자리에 있은 적이 없다');
  await dev.ctx.close();
});

test('#3213 57-1 그림책 전체 보기: 도는 중에 책이 다시 지어져도(연필로 메모 저장 · 책등 차례 바꾸기) 재생기는 사진 자리에서 이어 돈다(1366)', opts, async (t) => {
  const { server, browser } = await start(t), dev = await lively(browser, server.origin), { p } = dev, photo = '.left .bkPhoto .node', key = await plant(dev, 'book', clips(4));
  await open51(dev, key); await press51(p, '#seeBig'); await until(p, () => !!document.querySelector('#treeShape .limeBox').shadowRoot.querySelector('.book.full .bkPhoto .node'));
  await watching(p); await inPlace(p, photo, '들어옴', 0);
  // 책이 다시 지어졌는지는 앞의 자리(.bkSeat)가 화면에서 떨어졌는지로 안다.
  const mark = () => inShape(p, (r) => { window.__was = r.querySelector('.bkSeat'); }), rebuilt = () => until(p, () => !window.__was.isConnected);
  // 57-2(확정 디자인 v7.12): 연필은 책 안 칸이 아니라 큰 메모장을 연다. 저장하면 책이 다시 지어진다.
  await mark(); await inShape(p, (r) => r.querySelector('.pen').click());
  await p.locator('#memoPad textarea').waitFor({ state: 'visible' }); await p.locator('#memoPad textarea').fill('다시 지어지는 메모'); await p.locator('#memoPad .padDone').click();
  await until(p, () => TreePage.tree.moments[0].memo === '다시 지어지는 메모'); await rebuilt(); await inPlace(p, photo, '메모를 저장함', 0);
  await mark(); await inShape(p, (r) => r.querySelector('.books [data-pick="0"]').focus()); await p.keyboard.press('Shift+ArrowRight');
  await until(p, () => TreePage.tree.moments[1].momentKey.endsWith('00001')); await rebuilt(); await inPlace(p, photo, '책등 차례를 바꿈', 1);
  const w = await watched(p); assert.deepEqual([w.hid, w.seen > 0, dev.errors], [[], true, []], '도는 재생기가 숨은 자리에 있은 적이 없다');
  await dev.ctx.close();
});

test('#3213 57-1 그림책 전체 보기: 끝까지 봐서 다음 순간으로 넘어갈 때, 책장이 넘어가는 동안에는 돌지 않고 자리가 보인 뒤에 돈다(1366)', opts, async (t) => {
  const { server, browser } = await start(t), dev = await lively(browser, server.origin), { p } = dev, photo = '.left .bkPhoto .node';
  const key = await plant(dev, 'book', clips(4, (i) => (i === 1 ? { whole: true, start: 0, hit: 0, end: 0 } : {})));
  await open51(dev, key); await press51(p, '#seeBig'); await until(p, () => !!document.querySelector('#treeShape .limeBox').shadowRoot.querySelector('.book.full .bkPhoto .node'));
  await watching(p); await inPlace(p, photo, '들어옴', 0);
  // 구간의 끝: 다음 순간으로 책장이 넘어간다
  await p.evaluate(() => TreePage.seek(TreePage.now.end - .5));
  assert.equal(await inShape(p, async (r) => { for (let i = 0; i < 600 && TreePage.at !== 1; i += 1) await new Promise(requestAnimationFrame); return TreePage.at === 1 && !r.querySelector('.sheet').hidden; }), true, '다음 순간으로 넘어가며 책장이 넘어간다');
  await until(p, () => document.querySelector('#treeShape .limeBox').shadowRoot.querySelector('.sheet').hidden); await inPlace(p, photo, '구간이 끝나 넘어옴', 1);
  // 통째로 담은 영상이 끝남(끝났다는 알림): 다음 순간으로
  await p.waitForTimeout(400); await p.evaluate(() => (window.__yt.players || []).filter((x) => !x.destroyed && x.state === 1).at(-1)._set(0)); await until(p, () => TreePage.at === 2);
  await until(p, () => document.querySelector('#treeShape .limeBox').shadowRoot.querySelector('.sheet').hidden); await inPlace(p, photo, '영상이 끝나 넘어옴', 2);
  const w = await watched(p); assert.deepEqual([w.hid, w.seen > 0, dev.errors], [[], true, []], '책장이 넘어가는 동안 숨은 자리에서 돈 적이 없다');
  await dev.ctx.close();
});

test('#3213 57-1 · 59-2 저절로 시작하는 재생은 소리 없이 시작한다: 그림책과 기억조각상의 전체 보기, 앞서 소리를 켰어도(움직임을 줄이지 않은 1366)', opts, async (t) => {
  // 회전 카드 · 기억조각상의 재생기는 컴퓨터 화면에서 누름을 받지 않는다(pointer-events:none — 카드를 누르면 커지며 소리가 난다). 그래서 그 위를 덮었는지는 누름으로 가릴 수 없고, 도는지와 크기 · 소리만 본다.
  const { server, browser } = await start(t), still = () => (window.__yt.players || []).filter((x) => !x.destroyed && x.state === 1 && x.iframe.getRootNode().host?.id !== 'ltWarm').length === 1;
  const loud = () => { const x = (window.__yt.players || []).filter((y) => !y.destroyed && y.state === 1 && y.iframe.getRootNode().host?.id !== 'ltWarm').at(-1); return !!x && (x.quiet ?? !!x.opts.playerVars?.mute) === false; };      // 도는 재생기의 소리가 켜졌다
  {
    const dev = await lively(browser, server.origin), { p } = dev, key = await plant(dev, 'book', clips(4)); await open51(dev, key); await until(p, () => !!window.YT); await hearing(p);
    await tapPlay(p); await until(p, () => TreePage.playing); assert.equal((await player(p)).quiet, false, '그림책: 눌러서 튼 영상은 소리가 난다');
    await press51(p, '#seeBig'); await until(p, () => TreePage.playing && !!document.querySelector('#treeShape .limeBox').shadowRoot.querySelector('.bkSeat iframe'));
    const vox = () => inShape(p, (r) => r.querySelector('.bkSeat .bkTools button').textContent), say = await p.evaluate(() => [T('soundOn'), T('mute')]);
    let s = await player(p); assert.deepEqual([s.n, s.quiet, s.seen, await vox()], [1, true, true, say[0]], '그림책: 들어오면 사진 자리에서 소리 없이 돌고, 소리 단추는 [' + say[0] + ']다');
    await inShape(p, (r) => r.querySelector('.bkSeat .bkTools button').click()); await until(p, loud);
    s = await player(p); assert.deepEqual([s.n, s.quiet, s.playing, await vox()], [1, false, true, say[1]], '그림책: 소리 단추를 한 번 누르면 소리가 켜진다');
    assert.deepEqual(dev.errors, [], '그림책 화면 오류 0'); await dev.ctx.close();
  }
  {
    const dev = await lively(browser, server.origin), { p } = dev, key = await plant(dev, 'statue', clips(4)); await open51(dev, key); await until(p, () => !!window.YT); await hearing(p);
    await press51(p, '#seeBig'); await until(p, still); let s = await player(p); assert.deepEqual([s.n, s.quiet, s.big, s.left], [1, true, true, false], '기억조각상: 들어오면 가운데 그림에서 소리 없이 돈다');
    await p.evaluate(() => document.getElementById('seeSound').click()); await until(p, loud); assert.equal((await player(p)).quiet, false, '기억조각상: 소리를 켠다');
    await p.evaluate(() => document.getElementById('seeBig').click()); await until(p, () => !document.getElementById('treePage').classList.contains('held'));
    await p.evaluate(() => document.getElementById('seeNext').click()); await until(p, () => TreePage.at === 1 && TreePage.playing); await p.evaluate(() => TreePage.show(TreePage.tree.moments[1].momentKey));      // 넘기면 이어서 나온다(디자인 11판). 멈춘 상태에서 다시 들어간다
    await until(p, () => !TreePage.playing);
    await p.evaluate(() => document.getElementById('seeBig').click()); await until(p, still); s = await player(p);
    assert.deepEqual([s.n, s.quiet, s.big, s.left], [1, true, true, false], '기억조각상: 앞서 소리를 켰어도 저절로 시작할 때는 소리 없이');
    assert.deepEqual(dev.errors, [], '기억조각상 화면 오류 0'); await dev.ctx.close();
  }
});

test('#3281 그림책: 속마음만 읽기에서 뒤로 가면 열린 창과 낭독 타이머가 함께 사라진다', opts, async (t) => {
  const { server, browser } = await start(t);
  const dev = await lively(browser, server.origin), { p } = dev;
  const key = await plant(dev, 'book', clips(6, i => ({ memo: '낭독 ' + i })));
  await open51(dev, key);
  await press51(p, '#seeBig');
  await p.locator('#treeShape [data-read="flow"]').click();
  await p.evaluate(() => {
    const start = window.setInterval, stop = window.clearInterval;
    const active = new Set();
    window.readTimers = active;
    window.setInterval = (fn, ms, ...args) => {
      const id = start(fn, ms, ...args);
      if (ms === 2600) active.add(id);
      return id;
    };
    window.clearInterval = id => {
      active.delete(id);
      stop(id);
    };
  });
  await p.locator('.memoPages .swap button').last().click();
  const state = () => p.evaluate(() => [reduced(), MemoPages.on, document.querySelectorAll('dialog.memoPages').length, readTimers.size]);
  assert.deepEqual(await state(), [false, true, 1, 1]);
  await until(p, () => document.querySelector('.mpCount')?.textContent === '2 / 6');
  // 첫 [뒤로]는 창만 닫고(#3376), 그다음 [뒤로]가 크게 보기에서 나온다
  await p.goBack();
  await until(p, () => !document.querySelector('dialog.memoPages'));
  assert.deepEqual([await state(), await p.evaluate(() => document.getElementById('treePage').classList.contains('bigStage'))], [[false, false, 0, 0], true]);
  await p.goBack();
  await until(p, () => !document.getElementById('treePage').classList.contains('bigStage'));
  assert.deepEqual(await state(), [false, false, 0, 0]);
  assert.deepEqual(dev.errors, []);
});

test('#3213 56-2: 판 전체 보기의 세 기호와 번호가 재생 상태를 따른다', opts, async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 1366 });
  const { p } = dev;
  const key = await save51(dev, 'lp', 6);
  for (const [width, height] of [[1366, 900], [768, 1024]]) {
    await p.setViewportSize({ width, height });
    await open51(dev, key); await p.evaluate(() => TreePage.show(TreePage.tree.moments[0].momentKey));      // 내 트리는 마지막에 본 순간부터 열리므로 첫 순간으로 간다
    await press51(p, '#seeBig');
    const box = p.locator('#treeShape .lpWide');
    const main = box.locator('.lpKeys .lpMain');
    await main.waitFor();
    const labels = await box.locator('.lpKeys button').allTextContents();
    assert.deepEqual(labels, ['|◀', '▶', '▶|']);
    assert.equal(await main.evaluate(el => getComputedStyle(el).fontSize), '17px');
    assert.equal(await box.locator('.lpCount span').evaluate(el => getComputedStyle(el).fontWeight), '520');
    assert.equal(await box.locator('.lpCount strong').innerText(), '01');
    assert.equal(await box.locator('.lpCount span').innerText(), '/ 06');
    await main.click();
    await until(p, () => TreePage.playing);
    await box.locator('.lpMain', { hasText: 'Ⅱ' }).waitFor();
    await main.click();
    await until(p, () => !TreePage.playing);
    await box.locator('.lpMain', { hasText: '▶' }).waitFor();
    await box.locator('.lpKeys .lpStep').last().click();
    await box.locator('.lpCount strong', { hasText: '02' }).waitFor();
  }
});

test('#3213 55-1 · 55-3: 좁은 화면의 달력은 영상을 조금 좁혀 자리를 두고, 순간과 달을 바꾸는 단추가 모두 44px 로 눌린다', opts, async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 768 });
  const { p } = dev;
  await dev.go('/v51/');
  const key = await plant(dev, 'calendar', clips(6, i => ({ at: new Date(2026, 11, i + 1, 12).getTime(), memo: '달력 메모' })));
  // 디자인의 폭(63%)으로 두면 [한 장 뜯기]의 누름 칸이 쉬는 친구와 겹쳐, 이 폭에서만 영상을 57% 로 둔다.
  for (const [width, height] of [[768, 1024], [761, 1024], [900, 1024]]) {
    await p.setViewportSize({ width, height });
    await open51(dev, key);
    const cal = p.locator('#treeShape .calendar');
    await cal.locator('.leafday.top').waitFor();
    const stage = await p.locator('#see').boundingBox();
    assert.ok(Math.abs(stage.width - width * 0.57) <= 1, JSON.stringify(stage));
    const film = await cal.locator('.leafday.top .node').boundingBox();
    assert.ok(film.width >= 44 && film.height >= 44, JSON.stringify(film));
    await cal.locator('.calSwap').click();
    await cal.locator('.cmGrid').waitFor();
    const box = await cal.boundingBox();
    for (const name of ['.cmPrev', '.cmNext', '.setLove', '.calSwap']) {
      const target = cal.locator(name);
      const r = await target.boundingBox();
      assert.ok(r.x >= box.x - 1 && r.x + r.width <= box.x + box.width + 1, JSON.stringify({ name, r, box }));
      await target.click({ trial: true });
    }
    await cal.locator('.cmPrev').click();
    await cal.locator('.cmNext').click();
    await cal.locator('.calSwap').click();
    await cal.locator('.leafday.top').waitFor();
  }
});
