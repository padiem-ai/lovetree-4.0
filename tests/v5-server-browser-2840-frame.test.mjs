// #3213 5.1 의 머리줄 · 휴대폰 아래 메뉴 · 함께 쓰는 것이 확정 디자인(v7.12)과 같은지 본다. 크기와 글은 디자인 실행본을 같은 화면에서 잰 값이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, VIDEO, REQUIRE, page, device, auditHitOwners, Down } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';
import { press51 } from './helpers/v5-server-2840-tree.mjs';
import { mineRow, setAt, turnTo } from './helpers/v51-mine.mjs';
Down.show = true;      // 이 파일은 화면에서 내린 단추의 기능을 본다(코드는 그대로 있다)

const OPT = { skip: REQUIRE ? false : skip, timeout: 120000 };
const SIZES = [[390, 844], [768, 1024], [1366, 768]];
const ready = (p, nick) => p.waitForFunction((nick) => document.documentElement.classList.contains('up') && typeof Store === 'object' && Store.nick === nick && !!document.getElementById('aiGo'), nick, { timeout: 20000 });
const start = async (t, opt = {}) => { const server = await startV5Server({ root: SITE, ...opt }), browser = await launchBrowser(); t.after(async () => { await browser.close(); await server.close(); }); return { server, browser }; };
// 보이는 단추를 왼쪽부터: [이름, 글, 너비, 높이]
const line = (p, sel) => p.evaluate((sel, near = (want, w) => (want && Math.abs(w - want) < 2 ? want : Math.round(w))) => [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length).map((e) => [e, e.getBoundingClientRect()]).sort((a, b) => a[1].left - b[1].left).map(([e, r]) => [e.id || e.dataset.do, e.innerText.trim(), near(e.id === 'agentGo' ? 64 : e.id === 'homeLogin' && innerWidth === 768 ? 70 : 0, r.width), Math.round(r.height)]), sel);      // 글 단추는 컴퓨터의 글꼴에 따라 1px 안팎으로 다르다

test('#3213 01·02 머리줄과 아래 메뉴: 390·768·1366 에서 단추의 차례·글·크기가 디자인과 같고, 누름 칸은 겹치지 않으며 높이 44, 넘침 0', OPT, async (t) => {
  const { server, browser } = await start(t);
  const guest = await page(browser, server.origin, { width: 390 }), me = await device(browser, server.origin, { width: 390 });
  await guest.go('/v51/'); await ready(guest.p, ''); await me.go('/v51/trees'); await ready(me.p, 'tester_a');
  const HEAD = '#homeTop>button:not(#brandHint)', fails = [];
  for (const [width, height] of SIZES) {
    const phone = width === 390, ai = phone ? [40, 40] : [44, 40], round = phone ? [38, 40] : [40, 40], agent = phone ? [['agentGo', '에이전트', 64, 40]] : [], how = width > 1080 ? [['learnGo', '', ...round]] : [];
    for (const [p, who] of [[guest.p, '손님'], [me.p, '회원']]) {
      await p.setViewportSize({ width, height }); await p.evaluate(() => { document.getElementById('brandHint')?.remove(); Calm.fit(); }); await p.waitForTimeout(150);
      const tag = who + ' ' + width;
      assert.deepEqual(await line(p, HEAD), who === '손님'
        ? [['aiGo', 'AI', ...ai], ...agent, ...(phone ? [] : [['findGo', '', ...round]]), ['langGo', 'KO', ...round], ...how, ...(phone ? [] : [['light', '', ...round]]), ['homeLogin', '로그인', width === 768 ? 70 : 79, 40]]
        : [['aiGo', 'AI', ...ai], ...agent, ['findGo', '', ...round], ...how, ['bell', '', ...round], ...(phone ? [] : [['light', '', ...round]]), ['meGo', '', ...round]], tag + ': 머리줄 단추');
      const menu = await line(p, '#menu button');
      assert.deepEqual(menu.map((x) => x[1]), phone ? ['홈', '순간', '체험', '놀이', '담기', '나의 공간'] : ['홈', '순간', '트리', '놀이', '체험', '에이전트', '담기', '나의 공간'], tag + ': 메뉴의 차례와 글');
      assert.ok(menu.every((x) => x[3] === (phone ? 56 : 42)), tag + ': 메뉴 높이 ' + JSON.stringify(menu));
      const look = await p.evaluate(() => { const s = (q, k) => getComputedStyle(document.querySelector(q))[k], a = document.querySelector('#homeTop .logo>a'); return { logo: a.getClientRects().length ? a.textContent + ' ' + s('#homeTop .logo>a', 'fontSize') : '', menu: s('#menu button', 'fontSize'), old: document.querySelectorAll('#homeTop .verSwitch,#homeTop [data-to41]').length, me: [document.querySelectorAll('#meGo svg').length, document.querySelectorAll('#meGo img').length], tight: document.getElementById('homeTop').dataset.tight || '' }; });
      assert.deepEqual(look, { logo: phone ? 'LoveTree 22px' : width === 768 ? '' : 'LoveTree 26px', menu: phone ? '12px' : width === 768 ? '15px' : '16px', old: 0, me: [1, 0], tight: '' }, tag + ': 글자 로고 · 메뉴 글자 · 판 고르기 없음 · 사람 그림');
      for (const within of ['#homeTop', '#menu']) {
        const a = await p.evaluate(auditHitOwners, { within });
        if (a.misses.length + a.small.length + a.overlaps.length || a.overflowX > 0) fails.push([tag, within, a.misses, a.small, a.overlaps, a.overflowX]);
        const over = await p.evaluate((w) => { const b = document.querySelector(w); return b.scrollWidth - b.clientWidth; }, within);
        if (over > 0) fails.push([tag, within, '넘침', over]);
      }
    }
  }
  assert.deepEqual(fails, [], '누름 칸 걸림·작음·겹침·넘침 0');

  // 휴대폰: 담기 50×36, 지금 화면의 밑줄 없음, 큰 글씨 탭 22px, 알림말은 아래에서 92px
  // 고르지 않은 탭(pale)은 디자인의 30% 가 아니라 65%: 디자인 물음의 답 19 '글자는 잘 읽히게, 대비 4.5 이상으로'. 아래 메뉴(rest)도 62% 에서 65% 로: 옅은 글자 네 곳을 4.5 이상으로 올려 달라는 디자인 담당의 답(12-29)
  const { p } = me; await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(150);
  const low = await p.evaluate(() => {
    const box = (q) => { const r = document.querySelector(q).getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }, css = (q, k) => getComputedStyle(document.querySelector(q))[k], alpha = (c) => +(/\/ ([\d.]+)\)/.exec(c)?.[1] || 1);
    LT.toast('알림말'); const t = document.getElementById('toast').getBoundingClientRect();
    return { add: box('#menu .add i'), now: css('#menu [aria-current=page] span', 'boxShadow'), tab: css('#lookTabs [aria-current=page]', 'boxShadow'), size: css('#lookTabs button', 'fontSize'), tabs: box('#lookTabs')[1],
      pale: alpha(css('#lookTabs button:not([aria-current])', 'color')), rest: alpha(css('#menu [data-do=space]', 'color')), addInk: css('#menu .add', 'color') === css('body', 'color'), toast: Math.round(innerHeight - t.bottom) };
  });
  assert.deepEqual(low, { add: [50, 36], now: 'none', tab: 'none', size: '22px', tabs: 54, pale: 0.65, rest: 0.65, addInk: true, toast: 92 });
  assert.deepEqual([guest.errors, me.errors], [[], []], '화면 오류 0');
});

test('#3213 01-2 예전 판: 손님은 대문 맨 끝 줄, 회원은 내 메뉴에서 4.1 로 가고, 보던 트리가 이어지며 고른 판을 기억한다', OPT, async (t) => {
  const SHARE = 'share' + 'F'.repeat(20), at = '2026-12-18T00:00:00.000Z';
  const { server, browser } = await start(t, { shares: { [SHARE]: { tree: { title: '공개 트리', createdAt: at, moments: [{ id: 'b-m-1', url: 'https://www.youtube.com/watch?v=' + VIDEO, title: '순간', startSeconds: 2, endSeconds: 8, createdAt: at }] }, share: { owner: { handle: 'tester_b' } } } } });
  const guest = await page(browser, server.origin, { width: 390 }), me = await device(browser, server.origin, { width: 390 });
  for (const d of [guest, me]) await d.p.route((u) => u.pathname === '/v41/', (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>41</title>' }));
  const where = (p) => p.evaluate(() => [location.pathname + location.search + location.hash, localStorage.getItem('lt72.ver')]);
  const leave = async (p, act) => { await p.evaluate(() => localStorage.removeItem('lt72.ver')); await Promise.all([p.waitForURL(/\/v41\//, { timeout: 15000 }), act()]); return where(p); };
  // 손님: 대문 맨 끝 줄에 글 하나
  await guest.go('/v51/'); await ready(guest.p, '');
  const old = guest.p.locator('#door #styles footer [data-to41]');
  assert.equal(await old.count(), 1); assert.equal(await guest.p.locator('#door #styles .verSwitch').count(), 0, '글 하나뿐이다'); await old.scrollIntoViewIfNeeded();
  assert.deepEqual(await old.evaluate((e) => [e.textContent, e.getAttribute('aria-label'), e.getBoundingClientRect().height >= 44, e.closest('footer').scrollWidth <= e.closest('footer').clientWidth]), ['러브트리 4.1', '러브트리 4.1 화면으로 가기', true, true]);
  assert.deepEqual(await leave(guest.p, () => old.click()), ['/v41/?lang=ko', '41']);
  // 손님이 보던 공개 트리는 4.1 의 방문 책으로 이어진다
  await guest.go('/v51/tree?t=' + SHARE); await guest.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  await press51(guest.p, '#seeMenu');
  assert.ok(await guest.p.locator('#momentMenu [data-go41]').isVisible());
  assert.deepEqual(await leave(guest.p, () => guest.p.locator('#momentMenu [data-go41]').click()), ['/v41/?lang=ko#visit/' + SHARE + '/book?moment=b-m-1', '41']);
  // 회원: 내 트리를 보다가 사람 단추 → 내 메뉴의 줄
  const key = await me.p.evaluate(async (id) => (await account.save({ name: '이어 볼 트리', skin: 'mind', moments: [{ momentKey: 'frame-moment-01', id, start: 1, hit: 2, end: 5, whole: false, out: false, note: '순간', memo: '', shape: '하트', vertical: false, videoTitle: '영상' }] })).key, VIDEO);
  await me.p.setViewportSize({ width: 1366, height: 768 });
  await me.go('/v51/tree?t=' + key); await ready(me.p, 'tester_a'); await me.p.waitForFunction(() => !!TreePage.tree, null, { timeout: 20000 });
  await me.p.locator('#meGo').click(); await me.p.locator('#mine[open]').waitFor(); await mineRow(me.p, 'a[data-to41]');
  assert.deepEqual(await leave(me.p, () => me.p.locator('#mine [data-to41]').click()), ['/v41/?account=1&lang=ko#my/tree?tree=' + key + '&moment=frame-moment-01', '41']);
  assert.deepEqual([guest.errors, me.errors], [[], []], '화면 오류 0');
});

test('#3213 가 더함 1 불러오는 화면: 스크립트보다 먼저 보이고, 다 열리면 사라지고, 불러오지 못하면 다시 시도 화면으로 이어진다', OPT, async (t) => {
  const { server, browser } = await start(t);
  const boot = (p) => p.evaluate(() => { const b = document.getElementById('boot'), r = b.querySelector('b').getBoundingClientRect(); return { shown: b.getClientRects().length > 0, text: b.textContent.trim(), middle: r.width > 0 && Math.abs(r.left + r.width / 2 - innerWidth / 2) < 2, script: typeof T, img: b.querySelector('img').getAttribute('src') }; });
  for (const width of [390, 1366]) {
    const { p, ctx, errors } = await page(browser, server.origin, { width }), held = [];
    let hold = true; await p.route((u) => /\.m?js$/.test(u.pathname), (r) => (hold ? new Promise((go) => held.push(() => go(r.continue()))) : r.continue()));
    await p.goto(server.origin + '/v51/', { waitUntil: 'commit' }); await p.waitForFunction(() => document.getElementById('boot')?.getClientRects().length > 0, null, { timeout: 15000 });
    assert.deepEqual(await boot(p), { shown: true, text: '불러오는 중이에요', middle: true, script: 'undefined', img: '/v5/lemon/wave.png' }, width + ': 받은 스크립트가 하나도 없을 때');
    hold = false; held.splice(0).forEach((f) => f());
    await ready(p, ''); assert.equal((await boot(p)).shown, false, width + ': 다 열리면 사라진다');
    await p.route('**/api/account', (r) => r.fulfill({ status: 502, json: { error: { code: 'upstream_invalid_response' } } }));
    await p.goto(server.origin + '/v51/', { waitUntil: 'load' }); await p.locator('#loadFail:not([hidden])').waitFor({ timeout: 20000 });
    assert.equal((await boot(p)).shown, false, width + ': 실패 화면과 겹치지 않는다'); assert.equal(await p.locator('#loadFail h1').textContent(), '화면을 불러오지 못했어요');
    assert.deepEqual(errors, [], '화면 오류 0'); await ctx.close();
  }
});

test('#3213 09-1·12-2 --ring 은 디자인의 옅은 테두리이고, 자판으로 옮긴 초점에는 뚜렷한 테두리가 보인다', OPT, async (t) => {
  const { server, browser } = await start(t);
  for (const [theme, ring, focus] of [['dark', '#ffffff12', 'rgb(255, 224, 77)'], ['light', '#29173514', 'rgb(21, 22, 15)']]) for (const width of [390, 1366]) {
    const { p, ctx, errors } = await page(browser, server.origin, { width, theme }), tag = theme + ' ' + width;
    await p.goto(server.origin + '/v51/'); await ready(p, ''); await p.evaluate(() => Brand.fix('wave'));
    assert.equal(await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--ring').trim()), ring, tag + ': --ring');
    for (const id of ['aiGo', 'homeLogin']) {
      await p.evaluate((id) => { const all = [...document.querySelectorAll('#homeTop button,#homeTop a')].filter((e) => e.getClientRects().length); all[all.findIndex((e) => e.id === id) - 1].focus(); }, id);
      await p.keyboard.press('Tab');
      assert.deepEqual(await p.evaluate(() => { const e = document.activeElement, c = getComputedStyle(e); return [e.id, c.outlineStyle, parseFloat(c.outlineWidth) >= 2, c.outlineColor]; }), [id, 'solid', true, focus], tag + ': 초점 테두리');
    }
    await p.keyboard.press('Enter'); await p.locator('#join[open]').waitFor();
    const edge = await p.evaluate(() => { const c = getComputedStyle(document.getElementById('join')); return [c.borderTopWidth, +(/, ([\d.]+)\)$/.exec(c.borderTopColor)?.[1] || 1) < 0.1]; });
    assert.deepEqual(edge, ['1px', true], tag + ': 로그인 창의 테두리는 거의 보이지 않는다');
    assert.deepEqual(errors, [], tag + ': 화면 오류 0'); await ctx.close();
  }
});

// 4.1 로 가는 줄은 회원에게는 내 메뉴의 설정에만 둔다. 화면 머리줄에는 보이지 않는다(손님의 트리 [⋯] 와 내 메뉴 안의 줄은 그대로).
// 한 시험이 화면 66곳과 메뉴 여섯 크기를 다 돌아 CI 에서 시간 제한에 걸려, 손님 · 회원 · 손님의 [⋯] 로 나눈다.
const SHARE41 = 'share' + 'F'.repeat(20);
const screens = (key) => ['/v51/', '/v51/play', '/v51/moments', '/v51/reel', '/v51/trees', '/v51/lovees', '/v51/rank', '/v51/space', '/v51/tree?t=' + encodeURIComponent(key), '/v51/tree?t=' + SHARE41, '/v51/mix'];
const shown41 = (p) => p.evaluate(() => [...document.querySelectorAll('header .to41, header [data-to41], header a[href^="/v41"]')].filter((e) => e.getClientRects().length > 0).map((e) => (e.closest('header').id || '') + ' ' + (e.textContent || '').slice(0, 20)));
// 공개 트리 하나와 회원의 트리 하나, 4.1 화면의 대역
async function world41(t) {
  const at = '2026-12-18T00:00:00.000Z';
  const { server, browser } = await start(t, { shares: { [SHARE41]: { tree: { title: '공개 트리', createdAt: at, moments: [{ id: 'b-m-1', url: 'https://www.youtube.com/watch?v=' + VIDEO, title: '순간', startSeconds: 2, endSeconds: 8, createdAt: at }] }, share: { owner: { handle: 'tester_b' } } } } });
  const stub = async (d) => { await d.p.route((u) => u.pathname === '/v41/', (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>41</title>' })); return d; };
  const member = async () => { const me = await stub(await device(browser, server.origin, { width: 390 })); const key = await me.p.evaluate(async (id) => (await account.save({ name: '4.1 줄 시험', skin: 'mind', moments: [{ momentKey: 'link-moment-01', id, start: 1, hit: 2, end: 5, whole: false, out: false, note: '순간', memo: '', shape: '하트', vertical: false, videoTitle: '영상' }] })).key, VIDEO); return { me, key }; };
  return { server, browser, member, visitor: async () => stub(await page(browser, server.origin, { width: 390 })) };
}

test('5.1 머리줄의 4.1 줄을 뺀다(손님): 390·768·1366 의 모든 화면에서 보이는 4.1 줄 0', OPT, async (t) => {
  const w = await world41(t), { me, key } = await w.member(); await me.ctx.close();
  const guest = await w.visitor(); await guest.go('/v51/'); await ready(guest.p, '');
  for (const [width, height] of SIZES) {
    await guest.p.setViewportSize({ width, height });
    for (const r of screens(key)) {
      await guest.go(r); await guest.p.waitForTimeout(350);
      assert.deepEqual(await shown41(guest.p), [], '손님 ' + width + ' ' + r + ': 머리줄에 보이는 4.1 줄 0');
    }
  }
  assert.deepEqual(guest.errors, [], '화면 오류 0');
});

test('5.1 머리줄의 4.1 줄을 뺀다(회원): 390·768·1366 의 모든 화면에서 0 이고, 내 메뉴 설정의 4.1 줄로 간다', OPT, async (t) => {
  const w = await world41(t), { me, key } = await w.member();
  for (const [width, height] of SIZES) {
    await me.p.setViewportSize({ width, height });
    for (const r of screens(key)) {
      await me.go(r); await me.p.waitForTimeout(350);
      assert.deepEqual(await shown41(me.p), [], '회원 ' + width + ' ' + r + ': 머리줄에 보이는 4.1 줄 0');
    }
  }
  // 회원: 내 메뉴 → 설정의 4.1 줄로 간다
  await me.p.setViewportSize({ width: 1366, height: 768 });
  await me.go('/v51/tree?t=' + encodeURIComponent(key)); await ready(me.p, 'tester_a');
  await me.p.locator('#meGo').click(); await me.p.locator('#mine[open]').waitFor(); await mineRow(me.p, 'a[data-to41]');
  assert.equal(await me.p.locator('#mine [data-to41]').isVisible(), true, '회원: 내 메뉴 설정에 4.1 줄이 보인다');
  await Promise.all([me.p.waitForURL(/\/v41\//, { timeout: 15000 }), me.p.locator('#mine [data-to41]').click()]);
  assert.match(me.p.url(), /\/v41\/\?account=1&lang=ko#my\/tree\?tree=/);
  assert.deepEqual(me.errors, [], '화면 오류 0');
});

test('5.1 머리줄의 4.1 줄을 뺀다(손님의 트리 [⋯]): 눕힌 화면까지 더 보기의 4.1 줄로 같은 순간에 간다', OPT, async (t) => {
  const w = await world41(t), guest = await w.visitor(), { server } = w; await guest.go('/v51/'); await ready(guest.p, '');
  // 손님은 가로로 돌렸을 때도 화면에 보이는 두 단추로 같은 순간에 간다.
  for (const [width, height] of [[844, 390], [740, 360], [360, 800], ...SIZES]) {
    const p = guest.p;
    await p.setViewportSize({ width, height });
    await guest.go('/v51/tree?t=' + SHARE41);
    await ready(p, '');
    await p.waitForFunction(() => !!TreePage.tree, null, { timeout: 20000 });
    assert.deepEqual(await shown41(p), [], width + ': 머리줄에 4.1 줄 없음');
    const menu = p.locator('#seeMenu:visible,#pkMore:visible').first();
    assert.ok(await menu.isVisible(), width + ': 손님에게 더 보기 단추가 보인다');
    await menu.click();
    const go41 = p.locator('#momentMenu [data-go41]');
    assert.ok(await go41.isVisible(), width + ': 손님의 더 보기에 4.1 줄이 보인다');
    if (width <= 760) {
      assert.ok(await go41.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }), width + ': 안내가 4.1 줄을 가리지 않는다');
      const linkBox = await go41.boundingBox();
      const navBox = await p.locator('#menu').boundingBox() || { y: p.viewportSize().height };      // 휴대폰의 트리 화면에는 아래 메뉴가 없다
      assert.ok(linkBox.y >= 0 && linkBox.y + linkBox.height <= navBox.y, width + ': 아래 메뉴 위로 온전히 보인다');
    }
    await Promise.all([p.waitForURL(/\/v41\//, { timeout: 15000 }), go41.click()]);
    assert.equal(p.url(), server.origin + '/v41/?lang=ko#visit/' + SHARE41 + '/book?moment=b-m-1');
  }
  assert.deepEqual(guest.errors, [], '화면 오류 0');
});
