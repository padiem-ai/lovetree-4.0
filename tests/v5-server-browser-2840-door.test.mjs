// #2840 (2 연결) 러브트리 5.1 화면 시험 — 대문의 줄마다의 동작과 로그인한 뒤의 홈. 열림과 칸의 모양은 door-b 시험이 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, page, device, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';
import { settle } from './helpers/v5-steady-2840.mjs';
import { front, more, walk, watchFirst } from './helpers/v51-door.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #2840 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #2840 화면 시험을 건너뜀'; }
const launchBrowser = () => launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));

// ================= #3213 10 · 11 대문을 확정 디자인(v7.12)과 같게 =================
const DOOR = { skip: REQUIRE ? false : skip, timeout: 150000 };
const start = async (t, opt = {}) => { const server = await startV5Server({ root: SITE, ...opt }), browser = await launchBrowser(); t.after(async () => { await browser.close(); await server.close(); }); return { server, browser }; };
const inDoor = (p, sel) => p.locator('#door ' + sel);

// #3281 대문을 떠날 때와 대문 안에서 한 칸씩 화면 밖으로 밀릴 때를 구분한다.
test('#3281 대문 LP 칸은 보이는 동안만 소리를 듣고 재생 단추를 맞춘다', DOOR, async (t) => {
  const { server, browser } = await start(t), dev = await page(browser, server.origin, { width: 1366 }), { p } = dev;
  await dev.ctx.addInitScript(() => {
    const add = document.addEventListener.bind(document), remove = document.removeEventListener.bind(document);
    const set = window.setInterval, clear = window.clearInterval;
    const timers = new Set(), listeners = new Set();
    document.addEventListener = (type, fn, opt) => {
      if (type === 'ltvolume') listeners.add(fn);
      return add(type, fn, opt);
    };
    document.removeEventListener = (type, fn, opt) => {
      if (type === 'ltvolume') listeners.delete(fn);
      return remove(type, fn, opt);
    };
    window.setInterval = (fn, ms, ...args) => {
      const id = set(fn, ms, ...args);
      if (ms === 250) timers.add(id);
      return id;
    };
    window.clearInterval = (id) => {
      timers.delete(id);
      return clear(id);
    };
    window.lpCounts = () => [timers.size, listeners.size];
  });
  await dev.go('/v51/');
  await front(p);
  await more(p);
  const card = inDoor(p, '.view[data-view=lp]');
  const settle = () => p.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => ok(true))))));
  const count = async () => {
    await settle();
    return p.evaluate(() => window.lpCounts());
  };
  await card.scrollIntoViewIfNeeded();
  await card.locator('.lpGo').waitFor();
  const move = async (box) => {
    await box.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    return count();
  };
  const [running, heard] = await move(card);
  assert.equal(running, 1, '모양 모음만 보일 때');
  await p.evaluate(() => LT.go('/tree?g=s0', { wear: 'mind' }));
  await p.waitForFunction(() => !!TreePage.tree && document.getElementById('door').hidden);
  assert.deepEqual(await count(), [0, heard - 2], '칸을 숨기면 소리 듣기도 풀린다');
  await p.evaluate(() => {
    Object.defineProperty(TreePage, 'playing', { configurable: true, get: () => true });
    Volume.set(37);
    LT.go('/');
  });
  await front(p);
  for (const box of [card, card]) {
    await p.evaluate(() => document.getElementById('door').scrollTo({ top: 0, behavior: 'instant' }));
    assert.deepEqual(await move(box), [1, heard]);
    assert.ok(await box.locator('.lpGo').evaluate((button) => button.ariaLabel === T('pause')));
    assert.equal(await box.locator('.lpVol').getAttribute('aria-valuenow'), '37');
  }
  await p.evaluate(() => document.getElementById('door').scrollTo({ top: 0, behavior: 'instant' }));
  assert.deepEqual(await count(), [0, heard - 2]);
  assert.deepEqual(dev.errors, []);
});

test('#3213 10-4 대문 링크 칸은 안내를 짧게 보여 줄 때도 같은 이름을 읽고 누름 높이 44를 지킨다', DOOR, async (t) => {
  const { server, browser } = await start(t);
  const g = await page(browser, server.origin, { width: 1366, lang: 'ko' });
  await g.go('/v51/');
  await front(g.p);
  const link = inDoor(g.p, '#first input');
  const hint = await link.getAttribute('placeholder');
  assert.ok(hint);
  assert.equal(await link.getAttribute('aria-label'), hint);
  assert.ok((await link.boundingBox()).height >= 44);
  await link.click();
  assert.ok(await link.evaluate((e) => e.getRootNode().activeElement === e));
  assert.deepEqual(g.errors, []);

  const phone = await page(browser, server.origin, { width: 390, lang: 'ko' });
  await phone.go('/v51/');
  await front(phone.p);
  const short = inDoor(phone.p, '#first input');
  assert.equal(await short.getAttribute('placeholder'), '링크 붙여넣기');
  assert.equal(await short.getAttribute('aria-label'), hint);
  assert.ok((await short.boundingBox()).height >= 44);
  assert.deepEqual(phone.errors, []);
});

test('#3376 대문 첫 줄: 일곱 친구의 차례와 한마디, 누르면 그 친구가 말하고 화면은 그대로, 점 열셋, 휴대폰의 두 단추 자리', DOOR, async (t) => {
  const { server, browser } = await start(t);
  const g = await page(browser, server.origin, { width: 390 }), { p } = g; await g.go('/v51/'); await front(p);
  const look = await p.evaluate(() => { const r = document.getElementById('door').shadowRoot; return { title: r.querySelector('h1').textContent, lead: r.querySelector('.lead').textContent, names: [...r.querySelectorAll('#family .buddy em b')].map((b) => b.textContent), says: [...r.querySelectorAll('#family .buddy em')].map((e) => e.textContent.slice(2)), floats: [...r.querySelectorAll('.sky figure button')].map((b) => b.ariaLabel.split(' · ')[1]).slice(0, 3), n: r.querySelectorAll('.sky figure').length, foot: innerHeight - document.getElementById('menu').getBoundingClientRect().top, low: ['#motion', '#hello .down'].map((s) => Math.round(Math.min(document.getElementById('door').getBoundingClientRect().bottom, document.getElementById('menu').getBoundingClientRect().top) - (s === '#motion' ? r.querySelector(s).getBoundingClientRect().bottom : r.querySelector('#hello').getBoundingClientRect().bottom - parseFloat(getComputedStyle(r.querySelector(s)).bottom)))) }; });
  assert.deepEqual([look.title, look.lead], ['좋아하는 마음이 자라요.', '스쳐 가는 순간의 감정을 붙잡아 쉽고 빠르게 소장하고 즐기기']);
  assert.deepEqual(look.names, ['팡이', '또리', '루나', '라임', '모니', '레미', '로지']);
  assert.deepEqual(look.says, ['방금 입꼬리 봤어!', '아, 나 여기서 반했지.', '한 편만 더… 진짜로.', '잠깐, 왼쪽 눈썹!', '답장은 이 장면으로!', '난 이거! 넌?', '너도 딱 여기서 쿵?']);
  assert.deepEqual([look.floats, look.n], [['산, 무대 위 다른 사람', '원이, 웃는 순간 끝났다', '여상, 어제까지 이름도 몰랐는데'], 12]);
  assert.deepEqual(look.low, [22, 22], '멈춤과 아래 화살표는 메뉴 바로 위 22px'); assert.ok(look.foot >= 60, '아래 메뉴가 있다');
  await inDoor(p, '#family [data-guide="2"]').click();
  await p.waitForFunction(() => document.getElementById('door').shadowRoot.querySelector('#family .hi em')?.textContent.startsWith('루나'), null, { timeout: 5000 });
  assert.equal(await p.evaluate(() => location.pathname), '/v51/', '친구를 눌러도 다른 화면으로 가지 않는다');
  const w = await page(browser, server.origin, { width: 1366 }); await w.go('/v51/'); await front(w.p);
  const dots = () => w.p.evaluate(() => [...document.getElementById('door').shadowRoot.querySelectorAll('#progress button')].map((b) => [b.getAttribute('aria-current') === 'true', Math.round(b.getBoundingClientRect().height)]));
  assert.deepEqual((await dots()).map((x) => x[0]), [true, ...Array(12).fill(false)], '점은 열셋이고 첫 칸부터 켜진다'); assert.deepEqual(new Set((await dots()).map((x) => x[1])), new Set([44]), '누름 칸은 세로 44');
  assert.ok(await w.p.evaluate(() => parseFloat(getComputedStyle(document.getElementById('door').shadowRoot.querySelector('#progress button'), '::after').width) >= 44), '누름 칸은 가로 44');
  await inDoor(w.p, '#progress button').nth(6).click(); await w.p.waitForFunction(() => document.getElementById('door').shadowRoot.querySelectorAll('#progress button')[6].getAttribute('aria-current') === 'true', null, { timeout: 8000 });
  assert.deepEqual([g.errors, w.errors], [[], []]);
});

// ================= #3376 대문을 디자인 11판으로 =================
const tourOf = (p, id) => p.evaluate((id) => { const r = document.getElementById('door').shadowRoot.getElementById(id).shadowRoot, b = r?.querySelector('.tour'); return b ? { live: b.classList.contains('live'), at: b.dataset.k || '', tabs: [...b.querySelectorAll('.tourTabs button')].map((x) => x.firstChild.textContent), ctl: [...b.querySelectorAll('.tourCtl button')].filter((x) => x.offsetWidth).map((x) => x.getAttribute('aria-label') || x.textContent), frames: b.querySelectorAll('iframe').length } : null; }, id);
const toShow = (p, id) => p.evaluate((id) => document.getElementById('door').shadowRoot.getElementById(id).scrollIntoView({ block: 'center', behavior: 'instant' }), id);
const inTour = (p) => p.frames().find((f) => /\/v51\/tree\?.*tour=1/.test(f.url()));
const films = (f) => f.evaluate(() => (window.__yt?.players || []).filter((x) => !x.destroyed && x.iframe?.isConnected).length);
const lively = async (browser, server, { width = 1366, motion = 'no-preference', save = false } = {}) => {
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width < 761 ? 844 : 900 }, reducedMotion: motion, hasTouch: width < 761, isMobile: width < 761 }), p = await ctx.newPage(), errors = [], wrote = [];
  p.on('pageerror', (e) => errors.push(String(e))); p.on('request', (r) => { if (r.method() !== 'GET' && !r.url().endsWith('/auth/refresh')) wrote.push(r.method() + ' ' + new URL(r.url()).pathname); });
  await p.addInitScript((save) => { localStorage.setItem('lt72.lang', 'ko'); localStorage.setItem('lt72.brandPin', 'wave'); if (save) Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: true, addEventListener() {} } }); }, save);
  await p.goto(server.origin + '/v51/', { waitUntil: 'load' }); await front(p); return { ctx, p, errors, wrote };
};

test('#3376 순간의 여러 모습: 가까워질 때 받고, 진짜 트리 화면이 소리 없이 돌며, [다시 보기] · [멈춤]과 이름이 듣고, 떠나면 멈춘다', { ...DOOR, timeout: 240000 }, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [1366, 390]) {
    const a = await lively(browser, server, { width }), { p } = a;
    await p.waitForTimeout(500); assert.equal(p.frames().length, 1, width + ': 첫 화면에서는 시연을 받지 않는다');
    await toShow(p, 'tour'); await p.waitForFunction(() => document.getElementById('door').shadowRoot.getElementById('tour').shadowRoot, null, { timeout: 15000 }); await toShow(p, 'tour');
    await p.waitForFunction(() => { const b = document.getElementById('door').shadowRoot.getElementById('tour').shadowRoot.querySelector('.tour'); return b.classList.contains('live') && b.dataset.k === 'book'; }, null, { timeout: 40000 });
    const first = await tourOf(p, 'tour');
    assert.deepEqual(first.tabs, ['그림책', 'LP', '달력', '밤 덩굴', '놀이', '내 점수표', '발표 자료', '회전 카드', '마인드맵', '감정길', '영상 벽', '서른 개'], width + ': 장면의 차례');
    assert.deepEqual([first.ctl.filter((x) => x && !/소리/.test(x)), first.frames], [['이 장면 다시 보기', '앞 장면', '멈춤', '다음 장면'], 1]);
    const f = inTour(p); await f.waitForFunction(() => TreePage.tree?.skin === 'book' && (window.__yt?.players || []).some((x) => !x.destroyed && x.iframe?.isConnected && x.iframe.checkVisibility({ visibilityProperty: true })), null, { timeout: 15000 });
    const film = await f.evaluate(() => { const at = (r) => [...r.querySelectorAll('iframe')].concat(...[...r.querySelectorAll('*')].filter((n) => n.shadowRoot).map((n) => at(n.shadowRoot))), b = at(document).map((x) => x.getBoundingClientRect()); return { size: b.map((x) => [x.width, x.height]), mute: (window.__yt?.players || []).filter((x) => !x.destroyed).map((x) => x.opts?.playerVars?.mute ?? x.muted ?? x.isMuted?.()) }; });
    assert.ok(film.size.length === 1 && film.size.every(([w, h]) => w >= 200 && h >= 200), width + ': 재생기는 하나이고 200×200 아래로 줄지 않는다 ' + JSON.stringify(film)); assert.ok(film.mute.every((m) => m === true || +m === 1), width + ': 소리 없이 ' + JSON.stringify(film.mute));
    const knob = (name) => inDoor(p, '#tour .tourCtl button[aria-label="' + name + '"]');
    await knob('멈춤').click(); await knob('이어 보기').waitFor(); const was = (await tourOf(p, 'tour')).at; await p.waitForTimeout(8500); assert.equal((await tourOf(p, 'tour')).at, was, width + ': 멈추면 넘어가지 않는다'); await knob('이어 보기').click(); await knob('멈춤').waitFor();
    for (const [name, k, skin] of [['달력', 'calendar', 'calendar'], ['영상 벽', 'wall', 'wall']]) {
      await inDoor(p, '#tour .tourTabs button').filter({ hasText: name }).click(); await p.waitForFunction((k) => { const b = document.getElementById('door').shadowRoot.getElementById('tour').shadowRoot.querySelector('.tour'); return b.dataset.k === k && b.classList.contains('live') && !b.classList.contains('wait'); }, k, { timeout: 15000 });
      assert.equal(await f.evaluate(() => TreePage.tree.skin), skin, width + ': 누른 장면'); assert.ok(await films(f) <= 1, width + ': 재생기는 언제나 하나');
    }
    await inDoor(p, '#tour .tourTabs button').filter({ hasText: '놀이' }).click(); await f.waitForFunction(() => Arcade.on, null, { timeout: 8000 });
    await p.evaluate(() => { document.getElementById('door').scrollTop = 0; }); if (width > 760) await f.waitForFunction(() => !Arcade.on && (window.__yt?.players || []).every((x) => x.destroyed || !x.iframe?.isConnected || x.state !== 1), null, { timeout: 8000 });
    assert.deepEqual(a.wrote, [], width + ': 시연은 서버에 아무것도 쓰지 않는다'); assert.equal(await p.evaluate(() => Object.keys(localStorage).some((k) => /tasteAsked|limoOut|doorDone/.test(k))), false, width + ': 시연 창의 설정이 이 기기에 남지 않는다');
    await p.evaluate(() => LT.go('/play')); await p.waitForFunction(() => document.getElementById('door').hidden); await p.waitForTimeout(400); assert.equal(p.frames().filter((x) => /tour=1/.test(x.url())).length, 0, width + ': 다른 화면으로 가면 시연 창을 거둔다');
    assert.deepEqual(a.errors, [], width + ' 화면 오류 0'); await a.ctx.close();
  }
});

test('#3376 자료 아끼기와 움직임 줄이기: 영상 시연은 받지도 틀지도 않다가 누르면 돈다', { ...DOOR, timeout: 180000 }, async (t) => {
  const { server, browser } = await start(t);
  for (const [tag, opt] of [['자료 아끼기', { save: true }], ['움직임 줄이기', { motion: 'reduce' }]]) {
    const b = await lively(browser, server, opt), { p } = b;
    for (const id of ['vipShow', 'eyeShow', 'followShow', 'tour']) { await toShow(p, id); await p.waitForFunction((id) => document.getElementById('door').shadowRoot.getElementById(id).shadowRoot, id, { timeout: 15000 }); await toShow(p, id); await p.waitForTimeout(1200); }
    assert.equal(p.frames().length, 1, tag + ': 저절로 받지 않는다'); assert.equal((await tourOf(p, 'tour')).live, false);
    await inDoor(p, '#tour .tourPoke').click(); await p.waitForFunction(() => document.getElementById('door').shadowRoot.getElementById('tour').shadowRoot.querySelector('.tour').classList.contains('live'), null, { timeout: 40000 });
    assert.equal(await inDoor(p, '#tour .tourPoke').count(), 0, tag + ': 재생기 위에는 아무것도 없다'); assert.deepEqual(b.errors, [], tag); await b.ctx.close();
  }
});

test('#3376 대문의 체험 셋: 저마다 한 칸이고, 따라 하기는 원본과 나란히 추는 것부터 돌며, 시연 영상은 그 칸이 보일 때만 받고, 재생기 위에는 아무것도 없다', { ...DOOR, timeout: 180000 }, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [1366, 390]) {
    const b = await lively(browser, server, { width }), { p } = b, films = []; p.on('request', (r) => { if (/limone\/show\/.*\.mp4/.test(r.url())) films.push(new URL(r.url()).pathname.split('/').pop()); });
    for (const [id, what] of [['vipShow', 'iframe.ext'], ['eyeShow', '.eyeReel']]) { await toShow(p, id); await p.waitForFunction(([id, what]) => !!document.getElementById('door').shadowRoot.getElementById(id).shadowRoot?.querySelector(what), [id, what], { timeout: 20000 }); }
    assert.deepEqual(films, [], width + ': 다른 칸에서는 시연 영상을 받지 않는다');    await toShow(p, 'followShow'); await p.waitForFunction(() => !!document.getElementById('door').shadowRoot.getElementById('followShow').shadowRoot, null, { timeout: 15000 }); await toShow(p, 'followShow');
    await p.waitForFunction(() => { const r = document.getElementById('door').shadowRoot.getElementById('followShow').shadowRoot, v = r.querySelector('video.dnV'); return v && v.currentTime > .3 && r.querySelector('.dnSrc iframe'); }, null, { timeout: 40000 }); assert.deepEqual(films, ['side.mp4'], width + ': 나란히 추는 것 하나만');
    const seat = await p.evaluate(() => { const r = document.getElementById('door').shadowRoot.getElementById('followShow').shadowRoot, f = r.querySelector('.dnSrc iframe').getBoundingClientRect(), hit = [[.5, .5], [.05, .1], [.95, .9]].map(([x, y]) => r.elementFromPoint(f.left + f.width * x, f.top + f.height * y)?.tagName); return [f.width >= 200 && f.height >= 200, hit]; });
    assert.deepEqual(seat, [true, ['IFRAME', 'IFRAME', 'IFRAME']], width + ': 재생기 ' + JSON.stringify(seat)); await inDoor(p, '#followShow .tourCtl .main').click(); await p.waitForFunction(() => document.getElementById('door').shadowRoot.getElementById('followShow').shadowRoot.querySelector('video.dnV').paused, null, { timeout: 5000 });
    assert.deepEqual(b.errors, [], width + ''); await b.ctx.close();
  }
});

test('#3376 대문의 시연 칸: 다른 창이 떠 있어서 시작하지 못했으면 그 창이 닫힌 뒤에 시작한다', { ...DOOR, timeout: 180000 }, async (t) => {
  const { server, browser } = await start(t), b = await lively(browser, server, { width: 390 }), { p } = b;
  await p.goto(server.origin + '/v51/'); await front(p);
  await toShow(p, 'vipShow'); await p.waitForFunction(() => !!document.getElementById('door').shadowRoot.getElementById('vipShow').shadowRoot, null, { timeout: 20000 });
  // 다른 창이 떠 있는 동안 다음 칸에 닿는다: 그 칸의 파일은 창 아래에서 받고, 시작은 거절된다
  await p.evaluate(() => { const d = document.createElement('dialog'); d.id = 'other9'; document.body.append(d); d.showModal(); });
  await toShow(p, 'eyeShow'); await p.waitForFunction(() => !!document.getElementById('door').shadowRoot.getElementById('eyeShow').shadowRoot, null, { timeout: 20000 }); await p.waitForTimeout(1200);
  const eye = () => !!document.getElementById('door').shadowRoot.getElementById('eyeShow').shadowRoot.querySelector('.eyeReel');
  assert.equal(await p.evaluate(eye), false, '창이 떠 있는 동안에는 시작하지 않는다');
  await p.evaluate(() => document.getElementById('other9').close()); await p.waitForFunction(eye, null, { timeout: 15000 });
  assert.deepEqual(b.errors, []);
});

test('#3376 대문의 단추는 이미 있는 기능으로 간다: 담기 · 내 채널 · 체험 · 북마크 · 재생목록 · 놀이 · 트리, 갈 곳이 없는 단추는 없다', { ...DOOR, timeout: 180000 }, async (t) => {
  const { server, browser } = await start(t), g = await page(browser, server.origin, { width: 1366 }), { p } = g;
  // 처음에는 모양을 모두 펼쳐 대문 전체의 단추를 확인한다. 다시 열 때는 누를 칸으로 가서 그 단추가 뜰 때까지 기다린다.
  const home = async (target) => {
    await g.go('/v51/?lab=1');
    await front(p);
    if (target) await toShow(p, target);
  };
  const dialog = () => p.waitForFunction(() => !!document.querySelector('dialog[open]') || Composer.on, null, { timeout: 8000 });
  await home();
  await walk(p);
  const said = await p.evaluate(() => { const all = [], go = (r) => { for (const e of r.querySelectorAll('*')) { if (e.shadowRoot) go(e.shadowRoot); if (e.matches('button,a') && e.checkVisibility()) all.push(e.textContent.trim() || e.getAttribute('aria-label')); } }; go(document.getElementById('door').shadowRoot); return all; });
  for (const gone of ['맡겨 보기']) assert.equal(said.some((x) => x?.includes(gone)), false, '아직 없는 기능의 단추: ' + gone);
  assert.ok(said.includes('내 성적표 보기'));
  assert.ok(said.includes('나도 시켜 보기'), '실제 에이전트로 옮기는 단추');
  await p.locator('#door #cardShow').getByRole('button', { name: '내 성적표 보기' }).click();
  await p.waitForFunction(() => document.getElementById('join').open, null, { timeout: 8000 });
  await home('chanShow');
  await p.locator('#door #chanShow').getByRole('button', { name: '내 채널 담기' }).click();
  await dialog();
  await home('moveShow');
  await p.locator('#door #shelf button').first().click();
  await dialog();
  await home('moveShow');
  await p.locator('#door #shelf button').nth(1).click();
  await dialog();
  await home('come');
  await inDoor(p, '#come').click();
  await p.waitForFunction(() => document.getElementById('join').open || location.pathname === '/v51/trees', null, { timeout: 5000 });
  await home('playGrid');
  await inDoor(p, '#playGrid').getByRole('button', { name: /해 보기/ }).first().waitFor();
  const names = await p.locator('#door #playGrid').getByRole('button').allTextContents();
  for (const n of ['뭐야, 이 사람?', '취향 월드컵', '러비톡']) assert.ok(names.some((x) => x.includes(n)), n + ' ' + names.join());
  await p.locator('#door #playGrid').getByRole('button', { name: /해 보기/ }).first().click();
  await p.waitForFunction(() => Arcade.on, null, { timeout: 8000 });
  await p.evaluate(() => Arcade.shut());
  await home('piles');
  await inDoor(p, '#piles .pile').nth(1).click();
  await p.waitForFunction(() => location.pathname === '/v51/tree' && TreePage.tree?.given, null, { timeout: 8000 });
  await home();
  for (const [id, to] of [['vip', '/v51/vip/?list=1'], ['eye', '/v51/vip/?list=sport'], ['follow', '/v51/dance/']]) {
    await toShow(p, id);
    await p.locator('#door #' + id).locator('[data-near]').click();
    await p.waitForFunction((to) => location.pathname + location.search === to, to, { timeout: 15000 });
    await home();
  }
  assert.deepEqual(g.errors, []);
});

test('#3376 로그인한 뒤에도 홈은 대문이고, /door 와 같으며, 약관과 의견은 맨 아래에 있고, 전의 회원 홈은 나오지 않는다', DOOR, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await dev.go('/v51/door'); await front(p); await p.waitForFunction(() => Store.nick === 'tester_a');
  assert.deepEqual(await p.evaluate(() => [document.getElementById('door').shadowRoot.querySelectorAll('section').length, document.getElementById('flow').hidden, document.getElementById('homeTop').getClientRects().length > 0]), [13, true, true]);
  await dev.go('/v51/'); await p.waitForFunction(() => document.documentElement.classList.contains('up') && Store.nick === 'tester_a'); await front(p);
  assert.deepEqual(await p.evaluate(() => [document.getElementById('flow').hidden, document.querySelector('#menu .now')?.dataset.do, [...document.querySelectorAll('#door>#myDataFoot :is(a,button)')].map((e) => e.textContent), document.getElementById('door').shadowRoot.querySelector('#come b').textContent.length > 0]), [true, 'top', ['의견 보내기', '개인정보 처리방침', '이용약관'], true]);
  // 다른 화면에 갔다가 [홈]을 누르면 대문이고, 한 번 더 누르면 첫 칸으로 올라간다
  await p.locator('#menu [data-do=browse]').click(); await p.waitForFunction(() => !document.getElementById('moments').hidden); await p.locator('#menu [data-do=top]').click(); await front(p); await p.evaluate(() => { document.getElementById('door').scrollTop = 1500; }); await p.locator('#menu [data-do=top]').click(); await p.waitForFunction(() => document.getElementById('door').scrollTop < 40);
  await p.locator('#meGo').click(); assert.equal(await p.locator('#mine', { hasText: '대문 보기' }).count(), 0, '[대문 보기]는 없앴다');
  assert.deepEqual(dev.errors, []);
});

test('#3376 받은 링크를 끝까지 본 손님에게만 대문을 한 번 이어 준다', DOOR, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [1366, 390]) {
    const g = await page(browser, server.origin, { width }), { p } = g, got = []; p.on('request', (r) => { if (/doorway\.(js|css)/.test(r.url())) got.push(r.url()); });
    // 마지막 순간의 끝까지 틀어 둔다. 끝난 것은 트리 화면이 스스로 알린다
    const watch = async () => {
      const [from, end] = await p.evaluate(() => { const m = TreePage.tree.moments.filter((x) => !x.out).at(-1); window.done9 = 0; document.addEventListener('lt-treedone', () => { window.done9 = 1; }, { once: true }); TreePage.play(m.momentKey); return [m.start, m.end]; }); assert.ok(end > from);
      await p.waitForFunction((from) => (window.__yt?.players || []).some((x) => !x.destroyed && x.state === 1 && x.getCurrentTime() > from + .8), from, { timeout: 15000 });
      await p.evaluate((end) => window.__yt.players.filter((x) => !x.destroyed).at(-1).seekTo(end - .4), end); await p.waitForFunction(() => window.done9, null, { timeout: 15000 });
    };
    await g.go('/v51/tree?g=s3'); await p.waitForFunction(() => TreePage.tree?.given === 's3', null, { timeout: 15000 }); await p.waitForTimeout(500); assert.deepEqual(got, [], '다 보기 전에는 받지 않는다');
    await watch(); const card = p.locator('#doorway'); await card.waitFor({ timeout: 8000 });
    assert.deepEqual([await card.locator('b').innerText(), await card.locator('button').allTextContents()], ['이 나무가 자란 곳, 러브트리', ['구경하기', '다시 보기', '✕']]);
    assert.ok(await card.evaluate((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && [...e.querySelectorAll('button')].every((b) => b.offsetHeight >= 44); }), width + ': 화면 안 · 44px');
    await card.locator('.dwX').click(); assert.equal(await card.count(), 0); await watch(); await p.waitForTimeout(1600); assert.equal(await card.count(), 0, '닫은 링크에서는 다시 나오지 않는다');
    await g.go('/v51/tree?g=s4'); await p.waitForFunction(() => TreePage.tree?.given === 's4', null, { timeout: 15000 }); await watch(); await card.locator('.dwGo').click(); await p.waitForFunction(() => location.pathname === '/v51/door'); await front(p); assert.equal(await card.count(), 0);
    await g.go('/v51/tree?g=s5'); await p.waitForFunction(() => TreePage.tree?.given === 's5', null, { timeout: 15000 }); await watch(); await p.waitForTimeout(1600); assert.equal(await card.count(), 0, '대문을 본 사람에게는 나오지 않는다');
    assert.deepEqual(g.errors, []); await g.ctx.close();
  }
  const me = await device(browser, server.origin, { width: 1366 }); await me.p.evaluate(() => localStorage.removeItem('lt72.doorSeen')); await me.go('/v51/tree?g=s3'); await me.p.waitForFunction(() => TreePage.tree?.given === 's3' && Store.nick === 'tester_a', null, { timeout: 15000 });
  await me.p.evaluate(() => document.dispatchEvent(new Event('lt-treedone'))); await me.p.waitForTimeout(1600); assert.equal(await me.p.locator('#doorway').count(), 0, '회원에게는 나오지 않는다'); assert.deepEqual(me.errors, []);
});

test('#3213 11 손님도 약관과 처리방침 · 공지사항에 닿고, 이미 나눈 추천 트리 주소는 같은 트리를 열며, 처음 열 때의 요청은 늘지 않는다', DOOR, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [390, 1366]) {
    const g = await page(browser, server.origin, { width }), { p } = g, asked = [];
    let boards = 0;
    p.on('request', (r) => {
      const u = new URL(r.url());
      if (/^http/.test(u.protocol)) asked.push(u);
      if (/\/(?:_\w+\.)?boards51\.js$/.test(u.pathname) && r.frame() === p.mainFrame()) boards++;
    });
    await watchFirst(p);
    await g.go('/v51/'); await front(p); await p.waitForTimeout(1500);
    const api = asked.filter((u) => u.pathname.startsWith('/api/')).map((u) => u.pathname), pics = new Set(asked.filter((u) => /ytimg/.test(u.host)).map((u) => u.pathname.split('/')[2])).size;
    assert.ok(api.length <= 4 && !api.includes('/api/v5/play-counts'), width + ': 서버 요청 ' + api.join(' ')); assert.ok(pics <= 47, width + ': 그림 요청 ' + pics); const first = await p.evaluate(() => performance.getEntriesByType('resource').filter(r => r.startTime <= window.firstDoor.time).map(r => new URL(r.name).pathname));
    assert.equal(first.some(path => /playcard|boards51/.test(path)), false, width + ': 아래 칸의 자료는 나중에');
    assert.equal(asked.some(u => /playcard/.test(u.pathname)), false, '기대값: 놀이 목록을 미리 받지 않는다');
    assert.equal(asked.filter(u => /boards51/.test(u.pathname)).length, 0, width + ': 첫 시연은 트리 상세 자료를 미리 받지 않는다');
    await walk(p); await p.evaluate(() => { document.getElementById('door').scrollTop = 1e6; }); await p.waitForTimeout(300);
    const foot = p.locator('#myDataFoot'); for (const name of ['개인정보 처리방침', '이용약관', '의견 보내기']) assert.equal(await foot.getByText(name, { exact: true }).isVisible(), true, width + ': ' + name);
    assert.deepEqual(await p.evaluate(() => [...document.getElementById('door').shadowRoot.querySelectorAll('#styles footer > *')].map((e) => e.textContent.trim())), ['LoveTree by Limone', '사용법사용 설명서공지사항러브트리 4.1', '맨 위로']);
    for (const [name, key] of [['이용약관', 'terms'], ['개인정보 처리방침', 'privacy']]) { const href = await foot.getByText(name, { exact: true }).getAttribute('href'); assert.equal(href, await p.evaluate((k) => MyData.links[k], key)); assert.match(href, /^(https:\/\/|\/)/); await foot.getByText(name, { exact: true }).click({ trial: true }); }
    // 시연 iframe과 구분해, 대문에서 실제로 선택한 트리의 요청을 센다.
    assert.equal(boards, 0, width + ': 모양 그림을 모두 본 뒤에도 상세 자료 요청은 없다');
    assert.ok(await p.evaluate(() => !Data51.loaded() && SITE.trees.filter(t => t.boardId).every(t => !t.full && t.moments.length === 3)), width + ': 목록에는 미리보기 세 순간만 있다');
    await inDoor(p, '#shapeGrid [data-view=blossom].ready > button').click();
    await p.waitForFunction(() => location.pathname === '/v51/tree' && TreePage.tree?.full === true, null, { timeout: 15000 });
    assert.equal(boards, 1, width + ': 실제 트리를 열 때만 상세 자료를 한 번 받는다');
    await g.go('/v51/'); await front(p); await p.evaluate(() => { document.getElementById('door').shadowRoot.querySelector('[data-notice]').click(); }); await p.waitForFunction(() => !!document.querySelector('dialog[open]'), null, { timeout: 6000 }); assert.equal(await p.evaluate(() => document.getElementById('join').open), false, width + ': 공지사항은 로그인 없이');
    assert.deepEqual(g.errors, []); await g.ctx.close();
  }
  const g = await page(browser, server.origin, { width: 390 });
  for (const [key, name] of [['s0', '입덕까지 딱 10초'], ['s2', '웃는 순간 끝났다'], ['s11', '입덕까지 딱 10초'], ['s45', '밤새 자란 덩굴'], ['s54', '빙글빙글 영상 벽']]) { await g.go('/v51/tree?g=' + key); await g.p.waitForFunction((k) => TreePage.tree?.given === k, key, { timeout: 15000 }); assert.equal(await g.p.locator('#treeName').innerText(), name, key); }
  assert.deepEqual(g.errors, []);
});

test('#3281 대문: 세로와 눕힌 휴대폰은 넓은 칸의 전용 꾸밈을 받지 않고, 넓히면 그려 둔 칸도 바뀐다', DOOR, async (t) => {
  const { server, browser } = await start(t);
  const g = await page(browser, server.origin, { width: 390 }), { p } = g;
  const asked = [];
  p.on('request', (req) => {
    const path = new URL(req.url()).pathname;
    if (/\/gallery-cell51\.css$/.test(path)) asked.push(path.split('/').pop());
  });
  await g.go('/v51/');
  await front(p);
  await more(p);
  const book = inDoor(p, '#shapeGrid [data-view="book"]');
  const mind = inDoor(p, '#shapeGrid [data-view="mind:line"]');
  const tinted = mind.locator('.leafy:not([data-k="5"])');
  await mind.scrollIntoViewIfNeeded();
  await mind.locator('.leafy').first().waitFor();
  assert.equal(await tinted.count(), 0);
  await book.scrollIntoViewIfNeeded();
  await book.locator('.pbRoom').waitFor();
  const landscape = { width: 844, height: 390 };
  await p.setViewportSize(landscape);
  await book.locator('.pbRoom').waitFor();
  assert.deepEqual(asked, [], '휴대폰 두 방향에서 전용 CSS 요청 0');

  // 폭은 그대로 두고 높이만 경계를 넘긴다. 이미 그린 칸에 전용 규칙까지 입어야 한다.
  await p.setViewportSize({ width: 844, height: 768 });
  const large = async () => {
    await book.locator('.books.spines').waitFor({ state: 'attached', timeout: 10000 });
    await tinted.first().waitFor({ state: 'attached', timeout: 5000 });
    assert.equal(await book.locator('.canvas').evaluate(e => getComputedStyle(e).pointerEvents), 'none');
    assert.deepEqual(asked.slice().sort(), ['gallery-cell51.css']);
  };
  await large();
  await p.setViewportSize(landscape);
  await book.locator('.pbRoom').waitFor();
  await mind.locator('.leafy').first().waitFor();
  assert.equal(await tinted.count(), 0);
  await p.setViewportSize({ width: 1366, height: 900 });
  await large();
  assert.deepEqual(g.errors, []);
});

test('#3281 갤러리: 이미 그린 축하 그림 두 장도 넓힐 때와 좁힐 때 느낌 색을 바꾼다', DOOR, async (t) => {
  const { server, browser } = await start(t);
  const g = await page(browser, server.origin, { width: 390 }), { p } = g;
  await g.go('/v51/');
  await front(p);
  await more(p);
  const book = inDoor(p, '#shapeGrid [data-view="book"]');
  await book.scrollIntoViewIfNeeded();
  await book.locator('.pbRoom').waitFor();
  const cards = ['love:1', 'love:2'].map(k => inDoor(p, '#shapeGrid [data-view="' + k + '"]'));
  for (const card of cards) {
    await card.scrollIntoViewIfNeeded();
    await card.locator('canvas').waitFor();
  }
  // 두 예시에 있는 귀여움 색은 넓은 화면에서만 쓴다.
  const colors = () => Promise.all(cards.map(card => card.locator('canvas').evaluate(cv => {
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i] === 127 && d[i + 1] === 214 && d[i + 2] === 154) return true;
    }
    return false;
  })));
  assert.deepEqual(await colors(), [false, false]);
  await p.setViewportSize({ width: 1366, height: 900 });
  await book.locator('.books.spines').waitFor({ state: 'attached' });
  assert.deepEqual(await colors(), [true, true]);
  await p.setViewportSize({ width: 844, height: 390 });
  await book.locator('.pbRoom').waitFor({ state: 'attached' });
  assert.deepEqual(await colors(), [false, false]);
  assert.deepEqual(g.errors, []);
});

test('#44 모양 예시는 보이기 전에 자판 초점을 받지 않고 보인 뒤에는 받는다', { skip: REQUIRE ? false : skip, timeout: 90000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const early = [];
  for (const width of [1366, 390]) {
    const dev = await page(browser, server.origin, { width });
    const { p } = dev;
    await dev.go('/v51/');
    const tile = p.locator('#shapeGrid .view').last();
    await tile.waitFor({ state: 'attached' });
    await front(p); await more(p);
    early.push(await tile.evaluate((el) => {
      const b = el.querySelector('button');
      const hidden = getComputedStyle(el).opacity === '0';
      b.focus({ preventScroll: true });
      return [hidden, b.matches(':focus')];
    }));
    await tile.scrollIntoViewIfNeeded();
    await p.waitForFunction((el) => getComputedStyle(el).opacity === '1', await tile.elementHandle(), { timeout: 15000 });
    await tile.locator('button').focus();
    assert.ok(await tile.locator('button').evaluate((b) => b.matches(':focus')));
    assert.deepEqual(dev.errors, []);
    await dev.ctx.close();
  }
  assert.deepEqual(early, [[true, false], [true, false]]);
});
