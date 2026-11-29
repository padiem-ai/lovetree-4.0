import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { serve } from './helpers/screen-audit.mjs';
import { createTree, addMoment } from '../public/v41/domain.mjs';

const REQUIRE = process.env.LT_BOTTOM_LINKS_REQUIRE === '1';
const CAPTURE_DIR = process.env.LT_BOTTOM_LINKS_SHOT_DIR || '';
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 화면 시험을 건너뜀'; }
if (REQUIRE && !existsSync(new URL('../dist/v41/home.html', import.meta.url))) skip = '빌드 결과가 없어 화면 시험을 건너뜀';

function fixtureTree() {
  let tree = createTree({ subject: '겹침 시험', title: '겹침 시험', note: '', emotion: '설렘', date: '2026-11-18', url: '' }, '2026-11-18T00:00:00Z');
  for (const [title, date] of [['첫 순간', '2026-11-18'], ['둘 순간', '2026-11-17'], ['셋 순간', '2016-10-16']]) {
    tree = addMoment(tree, { title, note: '', emotion: '설렘', date, url: '' }, tree.moments[0].id, '2026-11-18T00:00:01Z');
  }
  return tree;
}

async function openScreen(page, view, file, selector) {
  await page.evaluate((v) => { location.hash = '#my/' + v; }, view);
  let frame = null;
  for (let i = 0; i < 60 && !frame; i++) {
    frame = page.frames().find((f) => new RegExp(file).test(f.url()));
    if (!frame) await page.waitForTimeout(250);
  }
  assert.ok(frame, `${file} 화면이 열린다`);
  await frame.waitForSelector(selector, { state: 'attached', timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(400);
  return frame;
}

function measure(shellPage, file, selector) {
  return shellPage.evaluate(([file, selector]) => {
    const frame = [...document.querySelectorAll('iframe')].find((f) => new RegExp(file).test(f.contentWindow?.location?.href || ''));
    const links = document.querySelector('.home-links');
    const ls = getComputedStyle(links);
    const lr = links.getBoundingClientRect();
    const linksVisible = ls.display !== 'none' && ls.visibility !== 'hidden' && lr.width > 0 && lr.height > 0;
    const target = frame?.contentDocument?.querySelector(selector);
    if (!target) return { file, linksVisible, found: false, overlap: false };
    const fr = frame.getBoundingClientRect(), fs = frame.ownerDocument.defaultView.getComputedStyle(frame);
    const offsetX = fr.left + parseFloat(fs.borderLeftWidth) + parseFloat(fs.paddingLeft);
    const offsetY = fr.top + parseFloat(fs.borderTopWidth) + parseFloat(fs.paddingTop);
    const r = target.getBoundingClientRect();
    const a = { left: offsetX + r.left, top: offsetY + r.top, right: offsetX + r.right, bottom: offsetY + r.bottom };
    const b = { left: lr.left, top: lr.top, right: lr.right, bottom: lr.bottom };
    const overlap = linksVisible && !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
    return { file, linksVisible, found: true, target: { x: Math.round(a.left), y: Math.round(a.top), w: Math.round(a.right - a.left), h: Math.round(a.bottom - a.top) }, links: { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.right - b.left), h: Math.round(b.bottom - b.top) }, overlap };
  }, [file, selector]);
}

test('#850 하단 링크와 지도·그래프 하단 요소 겹침 0(1440·390)', { skip: skip || !REQUIRE ? skip || 'LT_BOTTOM_LINKS_REQUIRE=1 일 때 실행' : false }, async () => {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const results = [];
  try {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
      await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
      await ctx.route('**://i.ytimg.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64') }));
      await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
      const tree = fixtureTree();
      await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [tree], prefs: {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-18T09:00:00.000Z' }) }));
      const page = await ctx.newPage();
      await page.goto(`${origin}/v41/?account=1`, { waitUntil: 'load' });
      await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });

      for (const [file, selector, name, view] of [['track56-network', '.left-rail .controls', 'map', 'network'], ['track60-graph', '.g-shelf', 'graph', 'graph']]) {
        await openScreen(page, view, file, selector);
        const m = await measure(page, file, selector);
        m.viewport = `${width}x${height}`;
        m.name = name;
        results.push(m);
        if (CAPTURE_DIR) { mkdirSync(CAPTURE_DIR, { recursive: true }); await page.screenshot({ path: path.join(CAPTURE_DIR, `${name}-${width}.png`) }); }
      }
      await ctx.close();
    }
    console.log(JSON.stringify(results));
    for (const r of results) assert.equal(r.overlap, false, `${r.name} ${r.viewport} 하단 링크 겹침 0`);
  } finally {
    await browser.close();
    await new Promise((ok) => server.close(ok));
  }
});

// #1488 1번(CTO 결정 #1452): 바닥 링크(새 소식·의견 보내기·개인정보 처리방침·이용약관)는 안쪽 다섯 화면(서재·트리·보드·책·지도)에서
// 빼고, 계정 메뉴(로그인)와 휴대폰 메뉴(☰)에 같은 네 항목을 둔다. 첫 화면·공개 감상에는 남긴다.
// 공개 감상에서는 링크 줄이 화면 내용과 겹치지 않고(겹침 0), 화면 틀은 화면 끝까지 이어진다.
const LINK_NAMES = ['새 소식', '의견 보내기', '개인정보 처리방침', '이용약관'];
test('#1488 바닥 링크: 안쪽 다섯 화면에서 빠지고 계정 메뉴·휴대폰 메뉴에 네 항목, 첫 화면·공개 감상은 남고 겹침 0', { skip: skip || !REQUIRE ? skip || 'LT_BOTTOM_LINKS_REQUIRE=1 일 때 실행' : false, timeout: 420000 }, async () => {
  const { openShellState, BOX_FN, FRAME_ITEMS_FN, overlapArea, INNER_SCREENS } = await import('./helpers/shell-states.mjs');
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const rows = [];
  try {
    for (const [width, height] of [[390, 844], [844, 390], [1440, 900]]) {
      for (const screen of INNER_SCREENS) {
        const { ctx, page, errors } = await openShellState(browser, origin, { kind: 'member', screen, width, height });
        try {
          const links = await page.evaluate(BOX_FN, '.home-links');
          rows.push({ case: 'inner', screen, width, links });
          assert.equal(links, null, `${screen} ${width}: 안쪽 화면에는 바닥 링크가 보이지 않는다(${JSON.stringify(links)})`);
          assert.deepEqual(errors, [], screen + ' 화면 스크립트 오류');
        } finally { await ctx.close(); }
      }
    }
    // 같은 네 항목이 계정 메뉴(넓은 화면)와 휴대폰 메뉴(390)에 있고, 링크 주소는 바닥 링크와 같다.
    const hrefs = async (page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.home-links a')].map((a) => [a.textContent.trim(), a.getAttribute('href')])));
    {
      const { ctx, page } = await openShellState(browser, origin, { kind: 'member', screen: 'book', width: 1440, height: 900 });
      try {
        const bottomHrefs = await hrefs(page);
        await page.locator('#account-avatar').click();
        await page.waitForFunction(() => !document.getElementById('account-popover').hidden);
        const items = await page.evaluate(() => [...document.querySelectorAll('#account-popover [role=menuitem]')].filter((e) => e.getClientRects().length).map((e) => ({ t: e.textContent.replace(/\d+$/, '').trim(), href: e.getAttribute('href'), target: e.getAttribute('target'), h: Math.round(e.getBoundingClientRect().height) })));
        rows.push({ case: 'account-menu', items });
        for (const name of LINK_NAMES) {
          const item = items.find((i) => i.t === name);
          assert.ok(item, '계정 메뉴에 ' + name + ' 항목이 있다: ' + items.map((i) => i.t).join('|'));
          assert.ok(item.h >= 44, name + ' 누름 높이 44px 이상(' + item.h + ')');
          if (bottomHrefs[name]) { assert.equal(item.href, bottomHrefs[name], name + ' 주소가 바닥 링크와 같다'); assert.equal(item.target, '_blank', name + '는 새 창으로 연다'); }
        }
        await page.locator('#account-popover [role=menuitem]', { hasText: '의견 보내기' }).click();
        await page.waitForFunction(() => [...document.querySelectorAll('dialog[open]')].some((d) => /의견/.test(d.textContent || '')), null, { timeout: 5000 });
      } finally { await ctx.close(); }
    }
    {
      const { ctx, page } = await openShellState(browser, origin, { kind: 'member', screen: 'board', width: 390, height: 844 });
      try {
        const bottomHrefs = await hrefs(page);
        await page.locator('#mobile-more').click();
        const items = await page.evaluate(() => [...document.querySelectorAll('#header-overflow [role=menuitem]')].filter((e) => e.getClientRects().length).map((e) => ({ t: e.textContent.trim(), href: e.getAttribute('href'), target: e.getAttribute('target'), h: Math.round(e.getBoundingClientRect().height) })));
        rows.push({ case: 'mobile-menu', items });
        for (const name of LINK_NAMES) {
          const item = items.find((i) => i.t === name);
          assert.ok(item, '휴대폰 메뉴에 ' + name + ' 항목이 있다: ' + items.map((i) => i.t).join('|'));
          assert.ok(item.h >= 44, name + ' 누름 높이 44px 이상(' + item.h + ')');
          if (bottomHrefs[name]) { assert.equal(item.href, bottomHrefs[name], name + ' 주소가 바닥 링크와 같다'); assert.equal(item.target, '_blank', name + '는 새 창으로 연다'); }
        }
        await page.locator('#header-overflow [role=menuitem]', { hasText: '새 소식' }).click();
        await page.waitForFunction(() => [...document.querySelectorAll('dialog[open]')].some((d) => /새 소식/.test(d.textContent || '')), null, { timeout: 5000 });
      } finally { await ctx.close(); }
    }
    // 첫 화면에는 바닥 링크 네 개가 그대로 남는다.
    for (const kind of ['guest', 'member']) {
      const { ctx, page } = await openShellState(browser, origin, { kind, screen: 'home', width: 1440, height: 900 });
      try {
        const names = await page.evaluate(() => [...document.querySelectorAll('.home-links .feedback-link')].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden').map((e) => e.textContent.trim()));
        rows.push({ case: 'home', kind, names });
        assert.deepEqual(names, LINK_NAMES, kind + ' 첫 화면 바닥 링크 네 개');
      } finally { await ctx.close(); }
    }
    // 공개 감상: 링크 줄은 남고, 화면 내용과 겹침 0 — 처음 자리와 맨 아래까지 굴린 자리 모두. 화면 틀은 링크 줄 위에서 끝난다.
    for (const [width, height] of [[844, 390], [1440, 900]]) for (const screen of ['book', 'map']) {
      const { ctx, page } = await openShellState(browser, origin, { kind: 'share', screen, width, height });
      try {
        const links = await page.evaluate(BOX_FN, '.home-links');
        assert.ok(links, `공개 감상 ${screen} ${width}: 바닥 링크가 보인다`);
        const frame = await page.evaluate(BOX_FN, '#view');
        const hit = (items) => items.filter((e) => overlapArea(e, links) > 0).map((e) => e.t || e.tag);
        const first = hit(await page.evaluate(FRAME_ITEMS_FN));
        await page.evaluate(() => { const d = document.querySelector('#view')?.contentDocument; if (!d) return; d.scrollingElement && (d.scrollingElement.scrollTop = d.scrollingElement.scrollHeight); for (const el of d.querySelectorAll('*')) if (el.scrollHeight > el.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(el).overflowY)) el.scrollTop = el.scrollHeight; });
        await page.waitForTimeout(300);
        const bottom = hit(await page.evaluate(FRAME_ITEMS_FN));
        rows.push({ case: 'public', screen, width, links, frame, first, bottom });
        assert.deepEqual(first, [], `공개 감상 ${screen} ${width}: 바닥 링크와 화면 내용 겹침 0`);
        assert.deepEqual(bottom, [], `공개 감상 ${screen} ${width}: 맨 아래까지 굴려도 겹침 0`);
        assert.equal(frame.b, height, `공개 감상 ${screen} ${width}: 화면 틀이 화면 끝까지 이어진다(아래 ${frame.b})`);
        assert.ok(links.y >= frame.b - 54, `공개 감상 ${screen} ${width}: 링크 줄이 stage 아래 54px 안전 여백에 있다(링크 위 ${links.y})`);
        assert.ok(links.h >= 44, '링크 줄 높이 44px 이상(' + links.h + ')');
      } finally { await ctx.close(); }
    }
  } finally {
    console.log('#1488 바닥 링크', JSON.stringify(rows));
    await browser.close();
    await new Promise((ok) => server.close(ok));
  }
});

test('#1365 첫 화면·공유 방문자 32조건: stage는 머리줄 아래 화면 끝까지, iframe 안전 여백·링크 44px·겹침 0', { skip: skip || !REQUIRE ? skip || 'LT_BOTTOM_LINKS_REQUIRE=1 일 때 실행' : false, timeout: 420000 }, async () => {
  const { openShellState, FRAME_ITEMS_FN, overlapArea } = await import('./helpers/shell-states.mjs');
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const rows = [];
  try {
    for (const [width, height] of [[390, 844], [844, 390], [1440, 900], [2560, 1440]]) for (const theme of ['night', 'garden']) for (const screen of ['home', 'book', 'board', 'map']) {
      const kind = screen === 'home' ? 'guest' : 'share';
      const { ctx, page, errors } = await openShellState(browser, origin, { kind, screen, width, height, theme });
      try {
        const m = await page.evaluate(() => {
          const rect = e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
          const frame = [...document.querySelectorAll('#view,#view-next')].find(f => !f.hidden && f.getClientRects().length);
          const header = document.querySelector('.app-header'), stage = document.getElementById('stage');
          const links = document.querySelector('.home-links'), ls = links && getComputedStyle(links), lr = links?.getBoundingClientRect();
          const visible = !!links && ls.display !== 'none' && ls.visibility !== 'hidden' && lr.width > 0 && lr.height > 0;
          const items = visible ? [...links.children].filter(e => e.getClientRects().length && getComputedStyle(e).display !== 'none').map(e => {
            const r = e.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
            return { text: e.textContent.trim(), h: r.height, pointer: getComputedStyle(e).pointerEvents, hit: !!hit && (hit === e || e.contains(hit)) };
          }) : [];
          const caption = document.getElementById('lt-visitor-caption'), cr = caption?.getBoundingClientRect();
          const fs = frame && getComputedStyle(frame), root = getComputedStyle(document.documentElement);
          const stageStyle = getComputedStyle(stage), linkStyle = items.length ? getComputedStyle(links.children[0]) : null;
          const lum = color => (color.match(/[\d.]+/g) || []).slice(0, 3).map(Number).map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((n, v, i) => n + v * [.2126, .7152, .0722][i], 0);
          const contrast = linkStyle ? (Math.max(lum(linkStyle.color), lum(stageStyle.backgroundColor)) + .05) / (Math.min(lum(linkStyle.color), lum(stageStyle.backgroundColor)) + .05) : null;
          return {
            header: rect(header), stage: rect(stage), frame: rect(frame), caption: caption ? { hidden: caption.hidden, y: cr.y, h: cr.height, position: getComputedStyle(caption).position, pointer: getComputedStyle(caption).pointerEvents } : null,
            links: visible ? { ...rect(links), pointer: ls.pointerEvents, items } : null,
            padding: fs ? [fs.paddingTop, fs.paddingRight, fs.paddingBottom, fs.paddingLeft] : null,
            safe: [root.getPropertyValue('--lt-safe-top').trim(), root.getPropertyValue('--lt-safe-bottom').trim()], contrast
          };
        });
        const expectedTop = screen === 'home' ? 0 : 23;
        const expectedBottom = screen === 'home'
          ? ((width <= 650 && height >= 521) || (width <= 900 && height <= 520)) && m.links ? 54 : 0
          : ((width > 520 && ['book', 'board', 'map'].includes(screen)) || (width <= 520 && screen === 'board')) ? 54 : 0;
        assert.deepEqual(errors, [], `${screen}/${width}/${theme} 화면 오류`);
        assert.equal(m.header.x, 0); assert.equal(m.header.y, 0); assert.equal(m.header.r, width);
        assert.equal(m.stage.x, 0); assert.ok(Math.abs(m.stage.y - m.header.b) <= .5, `${screen}/${width}/${theme} stage y`);
        assert.equal(m.stage.r, width); assert.equal(m.stage.b, height);
        assert.deepEqual({ x: m.frame.x, y: m.frame.y, r: m.frame.r, b: m.frame.b }, { x: m.stage.x, y: m.stage.y, r: m.stage.r, b: m.stage.b }, `${screen}/${width}/${theme} iframe`);
        assert.deepEqual(m.safe, [`${expectedTop}px`, `${expectedBottom}px`], `${screen}/${width}/${theme} 안전 여백`);
        assert.deepEqual(m.padding, [`${expectedTop}px`, '0px', `${expectedBottom}px`, '0px'], `${screen}/${width}/${theme} iframe padding`);
        if (screen !== 'home') {
          assert.equal(m.caption.hidden, false); assert.equal(m.caption.position, 'fixed'); assert.equal(m.caption.pointer, 'none');
          assert.ok(Math.abs(m.caption.y - m.stage.y) <= .5); assert.equal(m.caption.h, 23);
        }
        if (m.links) {
          assert.equal(m.links.pointer, 'none'); assert.ok(m.links.h >= 44);
          assert.ok(m.links.items.length > 0 && m.links.items.every(item => item.h >= 44 && item.pointer === 'auto' && item.hit), `${screen}/${width}/${theme} 링크 누름 영역·hit-test`);
          assert.ok(m.contrast >= 4.5, `${screen}/${width}/${theme} 링크 대비 ${m.contrast}`);
          const overlaps = (await page.evaluate(FRAME_ITEMS_FN)).filter(item => overlapArea(item, m.links) > 0).map(item => item.t || item.tag);
          assert.deepEqual(overlaps, [], `${screen}/${width}/${theme} 링크와 내용 겹침`);
        }
        rows.push({ screen, width, height, theme, header: m.header.h, stage: m.stage.h, frame: m.frame.h, safeTop: expectedTop, safeBottom: expectedBottom, links: m.links?.y ?? null, overlap: 0 });
      } finally { await ctx.close(); }
    }
  } finally {
    console.log('#1365 안전 여백', JSON.stringify(rows));
    await browser.close(); await new Promise(ok => server.close(ok));
  }
});

test('#1365 아래 링크 줄: 빈 간격은 화면 조작으로 통과하고 링크 위 끌기는 클릭을 만들지 않는다', { skip: skip || !REQUIRE ? skip || 'LT_BOTTOM_LINKS_REQUIRE=1 일 때 실행' : false, timeout: 240000 }, async () => {
  const { openShellState } = await import('./helpers/shell-states.mjs');
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const rows = [];
  try {
    for (const [width, height, screen] of [[390, 844, 'board'], [1440, 900, 'board'], [1440, 900, 'map']]) {
      const { ctx, page } = await openShellState(browser, origin, { kind: 'share', screen, width, height, theme: 'night' });
      try {
        if (screen === 'board') {
          await page.evaluate(() => {
            const frame = [...document.querySelectorAll('#view,#view-next')].find(f => !f.hidden && f.getClientRects().length);
            const doc = frame?.contentDocument;
            if (doc?.getElementById('detail')?.classList.contains('open')) doc.getElementById('detailClose')?.click();
          });
          await page.waitForFunction(() => {
            const frame = [...document.querySelectorAll('#view,#view-next')].find(f => !f.hidden && f.getClientRects().length);
            return !frame?.contentDocument?.getElementById('detail')?.classList.contains('open') && !document.body.classList.contains('lt-sheet-open');
          }, null, { timeout: 5000 });
        }
        const points = await page.evaluate((screen) => {
          const links = document.querySelector('.home-links'), items = [...links.children].filter(e => e.getClientRects().length && getComputedStyle(e).display !== 'none');
          const a = items[0].getBoundingClientRect(), b = items[1].getBoundingClientRect();
          const gap = { x: (a.right + b.left) / 2, y: a.y + a.height / 2 };
          const first = { x: a.x + a.width / 2, y: a.y + a.height / 2 };
          const hit = document.elementFromPoint(gap.x, gap.y);
          const frame = [...document.querySelectorAll('#view,#view-next')].find(f => !f.hidden && f.getClientRects().length);
          const readView = () => screen === 'map' ? JSON.stringify(frame.contentWindow.__lt.dots()[0]) : frame.contentDocument.getElementById('world').style.transform + '|' + frame.contentDocument.getElementById('viewport').scrollTop;
          window.__linkClicks = 0; window.__framePointerDowns = 0;
          frame.contentWindow.addEventListener('pointerdown', () => window.__framePointerDowns++);
          for (const item of items) item.addEventListener('click', () => window.__linkClicks++);
          return { gap, first, gapTag: hit?.tagName, gapLink: !!hit?.closest?.('.home-links'), before: readView() };
        }, screen);
        assert.equal(points.gapLink, false, `${screen}/${width} 링크 줄 빈 간격이 링크를 받지 않는다`);
        const readView = () => page.evaluate(screen => {
          const frame = [...document.querySelectorAll('#view,#view-next')].find(f => !f.hidden && f.getClientRects().length);
          return screen === 'map' ? JSON.stringify(frame.contentWindow.__lt.dots()[0]) : frame.contentDocument.getElementById('world').style.transform + '|' + frame.contentDocument.getElementById('viewport').scrollTop;
        }, screen);
        await page.evaluate(({ x, y }) => {
          const frame = [...document.querySelectorAll('#view,#view-next')].find(f => !f.hidden && f.getClientRects().length);
          const send = (type, cx, cy, buttons) => frame.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 77, pointerType: 'mouse', isPrimary: true, clientX: cx, clientY: cy, button: 0, buttons }));
          send('pointerdown', x, y, 1); send('pointermove', x + 24, y - 18, 1); send('pointerup', x + 24, y - 18, 0);
        }, points.gap);
        if (screen !== 'board' || width !== 390) await page.waitForFunction(({ screen, previous }) => {
          const frame = [...document.querySelectorAll('#view,#view-next')].find(f => !f.hidden && f.getClientRects().length);
          const now = screen === 'map' ? JSON.stringify(frame.contentWindow.__lt.dots()[0]) : frame.contentDocument.getElementById('world').style.transform + '|' + frame.contentDocument.getElementById('viewport').scrollTop;
          return now !== previous;
        }, { screen, previous: points.before }, { timeout: 3000 });
        const afterDrag = await readView();
        if (screen === 'board' && width === 390) assert.ok(await page.evaluate(() => window.__framePointerDowns > 0), '좁은 보드 링크 줄 끌기 이벤트가 화면 문서로 전달된다');
        else assert.notEqual(afterDrag, points.before, `${screen}/${width} 링크 줄 빈 간격의 끌기가 화면 조작으로 전달된다`);
        await page.mouse.move(points.first.x, points.first.y); await page.mouse.down(); await page.mouse.move(points.first.x + 28, points.first.y - 20, { steps: 5 }); await page.mouse.up();
        assert.equal(await page.evaluate(() => window.__linkClicks), 0, `${screen}/${width} 링크 끌기가 클릭을 만들지 않는다`);
        await page.reload({ waitUntil: 'load' });
        if (screen === 'board') {
          await page.evaluate(() => {
            const frame = [...document.querySelectorAll('#view,#view-next')].find(f => !f.hidden && f.getClientRects().length);
            const doc = frame?.contentDocument;
            if (doc?.getElementById('detail')?.classList.contains('open')) doc.getElementById('detailClose')?.click();
          });
          await page.waitForFunction(() => !document.body.classList.contains('lt-sheet-open'), null, { timeout: 5000 });
        }
        await page.waitForFunction(screen => {
          const frame = [...document.querySelectorAll('#view,#view-next')].find(f => !f.hidden && f.getClientRects().length);
          return screen === 'map' ? !!frame?.contentWindow?.__lt?.dots?.().length : !!frame?.contentDocument?.getElementById('world');
        }, screen, { timeout: 10000 });
        const wheelPoints = await page.evaluate(screen => {
          const links = document.querySelector('.home-links'), items = [...links.children].filter(e => e.getClientRects().length && getComputedStyle(e).display !== 'none');
          const a = items[0].getBoundingClientRect(), b = items[1].getBoundingClientRect(), gap = { x: (a.right + b.left) / 2, y: a.y + a.height / 2 };
          const frame = [...document.querySelectorAll('#view,#view-next')].find(f => !f.hidden && f.getClientRects().length);
          const before = screen === 'map' ? JSON.stringify(frame.contentWindow.__lt.dots()[0]) : frame.contentDocument.getElementById('world').style.transform + '|' + frame.contentDocument.getElementById('viewport').scrollTop;
          return { gap, before };
        }, screen);
        await page.evaluate(({ x, y }) => {
          const frame = [...document.querySelectorAll('#view,#view-next')].find(f => !f.hidden && f.getClientRects().length);
          frame.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: x, clientY: y, deltaY: 120 }));
        }, wheelPoints.gap);
        await page.waitForFunction(({ screen, previous }) => {
          const frame = [...document.querySelectorAll('#view,#view-next')].find(f => !f.hidden && f.getClientRects().length);
          const now = screen === 'map' ? JSON.stringify(frame.contentWindow.__lt.dots()[0]) : frame.contentDocument.getElementById('world').style.transform + '|' + frame.contentDocument.getElementById('viewport').scrollTop;
          return now !== previous;
        }, { screen, previous: wheelPoints.before }, { timeout: 3000 });
        const afterWheel = await readView();
        assert.notEqual(afterWheel, wheelPoints.before, `${screen}/${width} 링크 줄 빈 간격의 휠이 화면 확대로 전달된다`);
        rows.push({ screen, width, ...points, afterDrag, afterWheel });
      } finally { await ctx.close(); }
    }
  } finally {
    console.log('#1365 링크 포인터', JSON.stringify(rows));
    await browser.close(); await new Promise(ok => server.close(ok));
  }
});

// #1488 2번: 휴대폰 ＋ 단추(#mobile-add)는 다섯 화면(서재·트리·보드·책·지도)에 모두 보이고, 화면 안 단추·안내 카드·글자와 12px 이상 떨어진다
// (책 '▶ 이어 보기'·첫 안내 '알겠어요'를 덮던 것 — #1452 점검 shell-my-book-390).
test('#1488 휴대폰 ＋ 단추: 다섯 화면에 보이고 화면 안 단추·안내와 12px 이상 떨어진다(390·360)', { skip: skip || !REQUIRE ? skip || 'LT_BOTTOM_LINKS_REQUIRE=1 일 때 실행' : false, timeout: 300000 }, async () => {
  const { openShellState, BOX_FN, FRAME_ITEMS_FN, gapBetween, INNER_SCREENS } = await import('./helpers/shell-states.mjs');
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const rows = [];
  try {
    for (const [width, height] of [[390, 844], [360, 740]]) for (const theme of ['night', 'garden']) for (const screen of INNER_SCREENS) {
      const { ctx, page } = await openShellState(browser, origin, { kind: 'member', screen, width, height, theme });
      try {
        if (screen === 'book') {
          // 360 높이에서 책 이동 줄·이어 보기·＋ 배치가 끝난 뒤 치수를 잰다.
          await page.waitForFunction(() => {
            const view = document.getElementById('view'), doc = view?.contentDocument;
            const nav = doc?.querySelector('.nav-pill'), play = doc?.getElementById('playAllBtn');
            const add = document.getElementById('mobile-add');
            return !!nav?.getClientRects().length && !!play?.getClientRects().length &&
              !!add?.getClientRects().length && nav.querySelectorAll('button').length >= 3 &&
              doc.fonts.status === 'loaded';
          }, null, { timeout: 10000 });
        }
        const fab = await page.evaluate(BOX_FN, '#mobile-add');
        assert.ok(fab, `${screen} ${width}×${height} ${theme}: ＋ 단추가 보인다`);
        assert.ok(fab.w >= 44 && fab.h >= 44 && fab.b <= height, '＋ 단추 누름 44px 이상·화면 안');
        // 화면에 고정된 단추 줄·안내 카드·상태 줄(굴러가는 내용 밖)과 12px 이상. 굴러가는 카드·목록 위에 뜨는 것은 떠 있는 단추의 원래 동작이다.
        const items = await page.evaluate(FRAME_ITEMS_FN);
        const fixedItems = items.filter((e) => !e.scroll);
        const near = fixedItems.map((e) => ({ t: e.t || e.tag, gap: gapBetween(e, fab) })).sort((a, b) => a.gap - b.gap);
        rows.push({ screen, width, height, theme, fab, near: near.slice(0, 3) });
        // 화면마다 아래에 붙은 조작부가 실제로 검사 대상에 들어 있어야 한다(헛통과 방지).
        const must = { book: ['이어 보기'], tree: ['순간 4/4'], map: ['전체 맞춤'] }[screen] || [];
        for (const name of must) assert.ok(fixedItems.some((e) => e.t.includes(name)), `${screen} ${width}×${height}: 아래 조작부 '${name}'를 고정 요소로 찾았다`);
        const close = near.filter((e) => e.gap < 12);
        assert.deepEqual(close, [], `${screen} ${width}×${height} ${theme}: ＋ 단추와 12px 안에 있는 고정 요소 ${JSON.stringify(close)}`);
        if (screen === 'book') {
          // 스크롤과 단추 크기 전환 중에도 이동 줄 전체가 원래 크기의 ＋ 단추 오른쪽 자리와 겹치지 않아야 한다.
          const lane = await page.evaluate(() => {
            const view = document.querySelector('#view');
            const add = document.querySelector('#mobile-add');
            const nav = view.contentDocument.querySelector('.nav-pill');
            const fullAddLeft = add.getBoundingClientRect().right - add.offsetWidth;
            const navRight = view.getBoundingClientRect().left + nav.getBoundingClientRect().right;
            const buttons = [...nav.querySelectorAll('button')].filter(e => e.getClientRects().length).map(e => {
              const r = e.getBoundingClientRect();
              return { id: e.id, w: r.width, h: r.height };
            });
            return { gap: fullAddLeft - navRight, overflow: nav.scrollWidth - nav.clientWidth, buttons };
          });
          rows.push({ screen: 'book-lane', width, height, theme, ...lane });
          assert.ok(lane.gap >= 12, `book ${width}×${height} ${theme}: 이동 줄과 원래 크기의 ＋ 단추 가로 간격 12px 이상 ${JSON.stringify(lane)}`);
          assert.ok(lane.overflow <= 1, '이동 줄 가로 넘침 없음');
          assert.ok(lane.buttons.every(b => b.w >= 44 && b.h >= 44), '이동 줄 단추 누름 44px 이상');
          // 낮은 화면(360×740)은 책 문서가 굴러간다 — 맨 아래까지 굴린 자리에서도 아래 단추 줄·첫 안내('알겠어요')와 12px 이상.
          await page.evaluate(() => { const d = document.querySelector('#view')?.contentDocument; const s = d?.scrollingElement; if (s) s.scrollTop = s.scrollHeight; });
          // 고정 500ms 대신 실제 문서 스크롤 끝과 ＋ 축소 전환 완료를 확인한다.
          await page.waitForFunction(() => {
            const doc = document.getElementById('view')?.contentDocument;
            const scroll = doc?.scrollingElement, add = document.getElementById('mobile-add');
            if (!scroll || !add?.getClientRects().length) return false;
            const bottom = Math.max(0, scroll.scrollHeight - scroll.clientHeight);
            return Math.abs(scroll.scrollTop - bottom) <= 1.5 &&
              add.getAnimations().every(animation => animation.playState !== 'running');
          }, null, { timeout: 10000 });
          const fab2 = await page.evaluate(BOX_FN, '#mobile-add');
          const items2 = (await page.evaluate(FRAME_ITEMS_FN)).filter((e) => !e.scroll);
          // 첫 안내 카드는 390×844에서 보인다(360×740은 책 화면 아래로 잘려 보이지 않는다 — 책 화면 배치 문제로 따로 적는다).
          for (const name of height >= 844 ? ['이어 보기', '알겠어요'] : ['이어 보기']) assert.ok(items2.some((e) => e.t.includes(name)), `book ${width}×${height}: 맨 아래에서 '${name}'를 찾았다`);
          const close2 = items2.map((e) => ({ t: e.t || e.tag, gap: gapBetween(e, fab2) })).filter((e) => e.gap < 12);
          rows.push({ screen: 'book-bottom', width, height, theme, fab: fab2, close: close2 });
          assert.deepEqual(close2, [], `book ${width}×${height} ${theme}: 맨 아래까지 굴려도 ＋ 단추와 12px 안 고정 요소 없음 ${JSON.stringify(close2)}`);
        }
      } finally { await ctx.close(); }
    }
  } finally {
    console.log('#1488 ＋ 단추', JSON.stringify(rows));
    await browser.close();
    await new Promise((ok) => server.close(ok));
  }
});
