// #3135 화면 읽기: 이름, 상태, 읽는 순서, 창. 보이는 그림은 바꾸지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, MOMENTS } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';

const OPT = { skip: REQUIRE ? false : skip, timeout: 90000 };
let opened;
async function boot(t, last) {
  if (!opened) {
    const server = await startV5Server({ root: SITE });
    const browser = await launchBrowser();
    opened = { server, browser };
  }
  if (last) t.after(async () => { await opened.browser.close(); await opened.server.close(); opened = null; });
  return opened;
}
async function context(browser, origin, { width, lang, member }) {
  const height = width === 390 ? 844 : 900;
  const ctx = await browser.newContext({ locale: lang === 'en' ? 'en-US' : 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce', deviceScaleFactor: 1, isMobile: width === 390, hasTouch: width === 390 });
  await ctx.addInitScript((lang) => { try { localStorage.setItem('lt72.lang', lang); localStorage.setItem('lt72.theme', 'dark'); localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { asked: true }, tester_b: { asked: true } })); } catch {} }, lang);
  const p = await ctx.newPage();
  if (member) {
    await p.goto(origin + '/auth/login?next=' + encodeURIComponent('/v51/'), { waitUntil: 'load' });
    await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
  } else {
    await p.goto(origin + '/v51/', { waitUntil: 'load' });
  }
  await p.waitForFunction(() => document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  return p;
}
async function ax(p) {
  const client = await p.context().newCDPSession(p);
  await client.send('Accessibility.enable');
  const { nodes } = await client.send('Accessibility.getFullAXTree');
  await client.detach();
  const by = new Map(nodes.map((n) => [n.nodeId, n]));
  const roles = new Set(['button', 'link', 'textbox', 'searchbox', 'combobox', 'slider']);
  const unnamed = [];
  let images = 0;
  const order = [];
  const dialogs = [];
  function prop(n, name) { return (n.properties || []).find((x) => x.name === name)?.value?.value; }
  function walk(n) {
    if (!n) return;
    if (n.ignored) { for (const id of n.childIds || []) walk(by.get(id)); return; }
    const role = n.role?.value || '';
    const name = (n.name?.value || '').replace(/\s+/g, ' ').trim();
    if (['banner', 'main', 'navigation', 'dialog', 'heading'].includes(role)) order.push(role + (name ? ' ' + name.slice(0, 16) : ''));
    if (role === 'dialog') dialogs.push({ name, modal: prop(n, 'modal') });
    if (roles.has(role) && !name) unnamed.push(role);
    if ((role === 'image' || role === 'img') && !name) images += 1;
    for (const id of n.childIds || []) walk(by.get(id));
  }
  walk(nodes.find((n) => n.role?.value === 'RootWebArea') || nodes[0]);
  return { unnamed, images, order, dialogs };
}
const up = (p) => p.waitForFunction(() => document.documentElement.classList.contains('up'), null, { timeout: 20000 });
async function lay(p) {
  return p.evaluate(() => {
    const menu = document.getElementById('menu');
    const mr = menu.getBoundingClientRect();
    const arcade = document.getElementById('arcade')?.shadowRoot?.querySelector('dialog[open]');
    const mine = document.getElementById('mine');
    const composer = document.getElementById('composer');
    const bell = document.getElementById('bellPop');
    const toast = document.getElementById('toast');
    const box = arcade || (mine?.open ? mine : null) || (composer && !composer.hidden ? composer : null) || (bell && !bell.hidden ? bell : null) || (toast?.matches(':popover-open') ? toast : null);
    if (!box || mr.width < 2) return { overlap: false, onMenu: 0, covered: false, hidden: false, modal: false, name: '' };
    const lr = box.getBoundingClientRect();
    const x1 = Math.max(mr.left + 1, lr.left + 1), y1 = Math.max(mr.top + 1, lr.top + 1);
    const x2 = Math.min(mr.right - 1, lr.right - 1), y2 = Math.min(mr.bottom - 1, lr.bottom - 1);
    const overlap = x2 - x1 > 2 && y2 - y1 > 2;
    const pts = overlap ? [[(x1 + x2) / 2, (y1 + y2) / 2], [x1 + 1, y1 + 1], [x2 - 1, y2 - 1]] : [];
    const onMenu = pts.filter(([x, y]) => { const h = document.elementFromPoint(x, y); return !!(h && (h === menu || menu.contains(h))); }).length;
    const samples = [[mr.left + 6, mr.top + 8], [(mr.left + mr.right) / 2, (mr.top + mr.bottom) / 2], [mr.right - 6, mr.bottom - 8]];
    const covered = mr.height > 2 && samples.every(([x, y]) => { const h = document.elementFromPoint(x, y); return h && h !== menu && !menu.contains(h); });
    let hidden = false;
    for (let n = menu; n; n = n.parentElement) if (n.getAttribute?.('aria-hidden') === 'true' || n.inert) hidden = true;
    return { overlap, onMenu, covered, hidden, modal: box.tagName === 'DIALOG' && !!box.open, name: box.id || box.getAttribute('aria-label') || box.tagName };
  });
}
async function tabToMenu(p) {
  await p.evaluate(() => {
    const arcade = document.getElementById('arcade')?.shadowRoot?.querySelector('dialog[open]');
    const mine = document.getElementById('mine');
    const composer = document.getElementById('composer');
    const bell = document.getElementById('bellPop');
    const toast = document.getElementById('toast');
    const box = arcade || (mine?.open ? mine : null) || (composer && !composer.hidden ? composer : null) || (bell && !bell.hidden ? bell : null) || (toast?.matches(':popover-open') ? toast : null);
    if (!box) return;
    const list = [...box.querySelectorAll('button,a,input,textarea,select')].filter((e) => !e.disabled && e.tabIndex >= 0 && e.getClientRects().length);
    (list[list.length - 1] || box).focus();
  });
  await p.keyboard.press('Tab');
  return p.evaluate(() => document.getElementById('menu').contains(document.activeElement));
}
async function menuStaysUnder(p, label) {
  const info = await lay(p);
  if (info.overlap) assert.equal(info.onMenu, 0, label + ' 메뉴가 위로 올라옴');
  if (info.covered || info.hidden || info.modal) assert.equal(await tabToMenu(p), false, label + ' 가려진 메뉴로 Tab');
  return info;
}

test('손님 언어 단추는 보이는 글자를 읽고, 밝기는 상태를 알리며, 휴대폰은 머리 다음 본문 다음 메뉴다', OPT, async (t) => {
  const { server, browser } = await boot(t);
  const p = await context(browser, server.origin, { width: 390, lang: 'ko', member: false });
  t.after(() => p.context().close());
  const lang = p.locator('#langGo');
  const visible = (await lang.innerText()).trim();
  const name = await lang.getAttribute('aria-label');
  assert.equal(visible, 'KO');
  assert.ok(name.includes(visible) && name.includes('한국어'), name);
  const light = p.locator('#homeTop [data-do=light]');
  const was = await light.getAttribute('aria-label');
  assert.equal(await light.getAttribute('aria-pressed'), null);
  await light.click();
  const now = await light.getAttribute('aria-label');
  assert.notEqual(was, now);
  assert.match(was + '\n' + now, /밝게/);
  assert.match(was + '\n' + now, /어둡게/);
  assert.equal(await light.getAttribute('aria-pressed'), null);
  await light.click();
  assert.equal(await light.getAttribute('aria-label'), was);
  const mode = await p.evaluate(() => {
    const b = document.getElementById('door').shadowRoot.getElementById('mode');
    const before = b.getAttribute('aria-label');
    b.click();
    const after = b.getAttribute('aria-label');
    b.click();
    return { before, after, back: b.getAttribute('aria-label'), pressed: b.hasAttribute('aria-pressed') };
  });
  assert.notEqual(mode.before, mode.after);
  assert.equal(mode.back, mode.before);
  assert.equal(mode.pressed, false);
  assert.match(mode.before + '\n' + mode.after, /밝게/);
  assert.match(mode.before + '\n' + mode.after, /어둡게/);
  const home = await ax(p);
  const at = (prefix) => home.order.findIndex((x) => x.startsWith(prefix));
  assert.ok(at('banner') >= 0 && at('banner') < at('navigation 메뉴'), home.order.slice(0, 8).join(' > '));
  const en = await context(browser, server.origin, { width: 390, lang: 'en', member: false });
  t.after(() => en.context().close());
  const enText = (await en.locator('#langGo').innerText()).trim();
  const enName = await en.locator('#langGo').getAttribute('aria-label');
  assert.equal(enText, 'EN');
  assert.ok(enName.includes('EN') && /English|Language/i.test(enName), enName);
  assert.equal(await en.locator('html').getAttribute('lang'), 'en');
});

test('놀이 그림은 이름이 있거나 건너뛰고, 순간 모음에는 제목이 있으며, 담기 창은 뒤 화면을 가린다', OPT, async (t) => {
  const { server, browser } = await boot(t);
  const p = await context(browser, server.origin, { width: 390, lang: 'ko', member: true });
  t.after(() => p.context().close());
  const home = await ax(p);
  const at = (prefix) => home.order.findIndex((x) => x.startsWith(prefix));
  assert.ok(at('banner') >= 0 && at('banner') < at('main') && at('main') < at('navigation 메뉴'), home.order.slice(0, 10).join(' > '));
  await p.evaluate(() => {
    window.__menuMoves = 0;
    const menu = document.getElementById('menu');
    new MutationObserver((recs) => {
      for (const r of recs) for (const n of [...r.addedNodes, ...r.removedNodes]) if (n === menu) window.__menuMoves += 1;
    }).observe(document.body, { childList: true });
  });
  await p.locator('#menu [data-do=top]').focus();
  await p.setViewportSize({ width: 420, height: 844 });
  await p.setViewportSize({ width: 390, height: 844 });
  assert.equal(await p.evaluate(() => window.__menuMoves), 0, '휴대폰 폭 안에서는 메뉴를 다시 옮기지 않는다');
  await p.setViewportSize({ width: 1366, height: 900 });
  await p.waitForFunction(() => document.getElementById('menu').parentElement?.id === 'homeTop');
  assert.equal(await p.evaluate(() => document.activeElement?.getAttribute('data-do')), 'top', '넓은 화면으로 바꿔도 메뉴 초점이 남는다');
  assert.equal(await p.evaluate(() => window.__menuMoves), 1, '넓은 화면으로는 한 번만 돌아간다');
  await p.setViewportSize({ width: 1100, height: 900 });
  assert.equal(await p.evaluate(() => window.__menuMoves), 1, '넓은 폭 사이에서는 메뉴를 다시 옮기지 않는다');
  await p.locator('#homeTop #bell').focus();
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForFunction(() => document.getElementById('menu').parentElement === document.body);
  assert.equal(await p.evaluate(() => document.activeElement?.id), 'bell', '휴대폰 폭으로 바꿔도 종에 초점이 남는다');
  assert.equal(await p.evaluate(() => window.__menuMoves), 2, '휴대폰 폭으로는 한 번만 맨 뒤로 간다');
  await p.locator('#menu [data-do=games]').click();
  await p.waitForFunction(() => document.querySelector('#plBody [data-game=talk]'), null, { timeout: 15000 });
  await p.locator('#plBody [data-game=talk]').click();
  await p.waitForFunction(() => !!document.getElementById('arcade').shadowRoot?.querySelector('dialog[open] h2'), null, { timeout: 15000 });
  const talk = await ax(p);
  assert.equal(talk.images, 0, '이름 없는 그림');
  assert.equal(talk.dialogs[0]?.name, '러비톡');
  assert.equal(talk.unnamed.length, 0);
  assert.ok(talk.order[0]?.startsWith('dialog'), talk.order.join(' > '));
  assert.equal(talk.order.filter((x) => x.startsWith('navigation') || x.startsWith('banner') || x.startsWith('main')).length, 0, talk.order.join(' > '));
  const film = await p.evaluate(() => { const b = document.getElementById('arcade').shadowRoot.querySelector('#filmPlay'); return b ? { pressed: b.hasAttribute('aria-pressed'), label: (b.getAttribute('aria-label') || b.textContent || '').trim() } : null; });
  if (film) { assert.equal(film.pressed, false); assert.match(film.label, /재생|멈추기/); }
  await menuStaysUnder(p, '러비톡');
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => !document.getElementById('arcade').shadowRoot?.querySelector('dialog[open]'), null, { timeout: 8000 });
  await p.locator('#menu [data-do=add]').click();
  await p.waitForFunction(() => !document.getElementById('composer').hidden, null, { timeout: 10000 });
  const save = await ax(p);
  assert.equal(save.dialogs[0]?.name, '담기');
  assert.equal(await p.locator('#composer').getAttribute('aria-modal'), 'true');
  assert.equal(save.unnamed.length, 0);
  assert.equal(await p.locator('#composePlay').getAttribute('aria-pressed'), null);
  await menuStaysUnder(p, '담기');
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => document.getElementById('composer').hidden, null, { timeout: 8000 });
  await p.evaluate(() => Mine.open('help'));
  await p.waitForFunction(() => document.getElementById('mine')?.open, null, { timeout: 8000 });
  await menuStaysUnder(p, '메뉴');
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => !document.getElementById('mine')?.open, null, { timeout: 8000 });
  await p.locator('#homeTop #bell').click();
  await p.waitForFunction(() => !document.getElementById('bellPop').hidden, null, { timeout: 10000 });
  await menuStaysUnder(p, '알림');
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => document.getElementById('bellPop').hidden, null, { timeout: 8000 });
  await p.evaluate(() => LT.toast('읽기 확인'));
  await p.waitForFunction(() => document.getElementById('toast').matches(':popover-open'), null, { timeout: 5000 });
  await menuStaysUnder(p, '짧은 알림');
  await p.goto(server.origin + '/v51/moments', { waitUntil: 'load' });
  await up(p);
  await p.waitForFunction(() => !document.getElementById('moments').hidden && document.querySelector('#moments h1'), null, { timeout: 15000 });
  const moments = await ax(p);
  assert.ok(moments.order.some((x) => x.startsWith('heading') && x.includes('순간')), moments.order.filter((x) => x.startsWith('heading')).join(','));
  const box = await p.locator('#moments h1').boundingBox();
  assert.ok(!box || box.height < 2, '제목은 자리를 차지하지 않는다');
});

test('화면마다 이름 없는 단추가 없다', OPT, async (t) => {
  const { server, browser } = await boot(t, true);
  const guest = await context(browser, server.origin, { width: 390, lang: 'ko', member: false });
  const member = await context(browser, server.origin, { width: 390, lang: 'ko', member: true });
  t.after(async () => { await guest.context().close(); await member.context().close(); });
  const key = await member.evaluate(async (MOMENTS) => (await account.save({ name: 'Reader tree', skin: 'mind', moments: MOMENTS })).key, MOMENTS);
  const book = await member.evaluate(async (treeId) => {
    const r = await fetch('/api/v5/story-books', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ treeId }) });
    const x = await r.json();
    return x.bookId || x.book?.bookId || '';
  }, key);
  const openGuest = async (name, go) => { await go(); const tree = await ax(guest); assert.deepEqual(tree.unnamed, [], name + ' ' + tree.unnamed.join(',')); };
  const openMember = async (name, go) => { await go(); const tree = await ax(member); assert.deepEqual(tree.unnamed, [], name + ' ' + tree.unnamed.join(',')); };
  await openGuest('손님 첫 화면', async () => { await guest.goto(server.origin + '/v51/', { waitUntil: 'load' }); await up(guest); });
  await openGuest('손님 놀이', async () => { await guest.locator('#menu [data-do=games]').click(); await guest.waitForFunction(() => document.querySelector('#plBody .gameCard'), null, { timeout: 15000 }); });
  await openGuest('손님 놀이 하나', async () => { await guest.locator('#plBody .gameCard').first().click(); await guest.waitForFunction(() => !!document.getElementById('arcade').shadowRoot?.querySelector('dialog[open]'), null, { timeout: 15000 }); });
  await guest.keyboard.press('Escape');
  await openGuest('손님 러비톡', async () => { await guest.locator('#plBody [data-game=talk]').click(); await guest.waitForFunction(() => !!document.getElementById('arcade').shadowRoot?.querySelector('dialog[open]'), null, { timeout: 15000 }); });
  await guest.keyboard.press('Escape');
  await guest.waitForFunction(() => !document.getElementById('arcade').shadowRoot?.querySelector('dialog[open]'), null, { timeout: 8000 });
  await openGuest('손님 담기', async () => { await guest.locator('#menu [data-do=add]').click(); await guest.waitForFunction(() => !document.getElementById('composer').hidden, null, { timeout: 10000 }); });
  await guest.keyboard.press('Escape');
  await openGuest('손님 로그인', async () => { await guest.goto(server.origin + '/v51/space', { waitUntil: 'load' }); await guest.waitForFunction(() => document.getElementById('join')?.open, null, { timeout: 10000 }); });
  await guest.evaluate(() => { const d = document.getElementById('join'); if (d?.open) d.close(); });
  await openGuest('손님 메뉴', async () => { await guest.evaluate(() => Mine.open('help')); await guest.waitForFunction(() => document.getElementById('mine')?.open, null, { timeout: 8000 }); });
  await openMember('회원 첫 화면', async () => { await member.goto(server.origin + '/v51/', { waitUntil: 'load' }); await up(member); });
  await openMember('회원 내 공간', async () => { await member.goto(server.origin + '/v51/space', { waitUntil: 'load' }); await member.waitForFunction(() => !document.getElementById('space').hidden, null, { timeout: 10000 }); });
  await openMember('회원 순간', async () => { await member.goto(server.origin + '/v51/moments', { waitUntil: 'load' }); await member.waitForFunction(() => !document.getElementById('moments').hidden, null, { timeout: 10000 }); });
  await openMember('회원 러비', async () => { await member.goto(server.origin + '/v51/lovees', { waitUntil: 'load' }); await member.waitForFunction(() => !document.getElementById('loveesPage').hidden, null, { timeout: 10000 }); });
  if (book) await openMember('회원 이야기책', async () => { await member.goto(server.origin + '/v51/story?b=' + book, { waitUntil: 'load' }); await member.waitForFunction(() => !!document.querySelector('dialog[open]'), null, { timeout: 10000 }); });
  await openMember('회원 알림', async () => { await member.goto(server.origin + '/v51/', { waitUntil: 'load' }); await up(member); await member.locator('#homeTop #bell').click(); await member.waitForFunction(() => !document.getElementById('bellPop').hidden, null, { timeout: 10000 }); });
  await member.keyboard.press('Escape');
  await openMember('회원 설정', async () => { await member.evaluate(() => Mine.open('set')); await member.waitForFunction(() => document.getElementById('mine')?.open && document.querySelector('#mine .mnSw'), null, { timeout: 8000 }); });
  const pressed = await member.locator('#mine .mnSw').first().getAttribute('aria-pressed');
  assert.ok(pressed === 'true' || pressed === 'false');
  await member.keyboard.press('Escape');
  await openMember('회원 트리', async () => { await member.goto(server.origin + '/v51/tree?t=' + key, { waitUntil: 'load' }); await member.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 }); });
  await member.setViewportSize({ width: 1366, height: 900 });
  await openMember('넓은 첫 화면', async () => { await member.goto(server.origin + '/v51/', { waitUntil: 'load' }); await up(member); });
  await guest.setViewportSize({ width: 1366, height: 900 });
  await openGuest('넓은 손님 첫 화면', async () => { await guest.keyboard.press('Escape'); await guest.goto(server.origin + '/v51/', { waitUntil: 'load' }); await up(guest); });
});
