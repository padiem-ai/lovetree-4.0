import { bottomLinkContrast } from './helpers/bottom-link-contrast.mjs';
import { closeAll, closeServer } from './helpers/close-all.mjs';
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
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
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
const NOTICE_LINK_NAMES = ['새 소식', '공지', '의견 보내기', '개인정보 처리방침', '이용약관'];
test('#1488 바닥 링크: 안쪽 다섯 화면에서 빠지고 계정 메뉴·휴대폰 메뉴에 네 항목, 넓은 첫 화면·공개 감상은 남고 겹침 0', { skip: skip || !REQUIRE ? skip || 'LT_BOTTOM_LINKS_REQUIRE=1 일 때 실행' : false, timeout: 420000 }, async () => {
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
          const item = items.find((i) => i.t === (name === '새 소식' ? '러브트리 새 소식' : name));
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
        for (const name of NOTICE_LINK_NAMES) {
          const item = items.find((i) => i.t === (name === '새 소식' ? '러브트리 새 소식' : name));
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
        assert.deepEqual(names, NOTICE_LINK_NAMES, kind + ' 첫 화면 바닥 링크 다섯 개');
      } finally { await ctx.close(); }
    }
    // 공개 감상: 좁은 화면은 바닥 링크를 접고 넓은 화면은 영역과 안전 여백을 확인한다.
    for (const [width, height] of [[844, 390], [1440, 900]]) for (const screen of ['book', 'map']) {
      const { ctx, page } = await openShellState(browser, origin, { kind: 'share', screen, width, height });
      try {
        const links = await page.evaluate(BOX_FN, '.home-links');
        assert.equal(!!links,width===1440,`공개 감상 ${screen} ${width}: 넓은 화면에서만 바닥 링크 표시`);
        const frame = await page.evaluate(BOX_FN, '#view');
        const hit = (items) => items.filter((e) => links && overlapArea(e, links) > 0).map((e) => e.t || e.tag);
        const first = hit(await page.evaluate(FRAME_ITEMS_FN));
        await page.evaluate(() => { const d = document.querySelector('#view')?.contentDocument; if (!d) return; d.scrollingElement && (d.scrollingElement.scrollTop = d.scrollingElement.scrollHeight); for (const el of d.querySelectorAll('*')) if (el.scrollHeight > el.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(el).overflowY)) el.scrollTop = el.scrollHeight; });
        await page.waitForTimeout(300);
        const bottom = hit(await page.evaluate(FRAME_ITEMS_FN));
        rows.push({ case: 'public', screen, width, links, frame, first, bottom });
        assert.deepEqual(first, [], `공개 감상 ${screen} ${width}: 바닥 링크와 화면 내용 겹침 0`);
        assert.deepEqual(bottom, [], `공개 감상 ${screen} ${width}: 맨 아래까지 굴려도 겹침 0`);
        assert.equal(frame.b, height, `공개 감상 ${screen} ${width}: 화면 틀이 화면 끝까지 이어진다(아래 ${frame.b})`);
        if(links){
         assert.ok(links.y >= frame.b - 54, `공개 감상 ${screen} ${width}: 링크 줄이 stage 아래 54px 안전 여백에 있다(링크 위 ${links.y})`);
         assert.ok(links.h >= 44, '링크 줄 높이 44px 이상(' + links.h + ')');
        }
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
          return {
            header: rect(header), stage: rect(stage), frame: rect(frame), caption: caption ? { hidden: caption.hidden, y: cr.y, h: cr.height, position: getComputedStyle(caption).position, pointer: getComputedStyle(caption).pointerEvents } : null,
            links: visible ? { ...rect(links), pointer: ls.pointerEvents, items } : null,
            padding: fs ? [fs.paddingTop, fs.paddingRight, fs.paddingBottom, fs.paddingLeft] : null,
            safe: [root.getPropertyValue('--lt-safe-top').trim(), root.getPropertyValue('--lt-safe-bottom').trim()],
            bar: (() => { const b = document.querySelector('.visit-tree-save-actions'); return b && !b.hidden && b.getClientRects().length ? { top: b.getBoundingClientRect().top } : null; })()
          };
        });
        // #1929: 공유 감상 안내 줄은 방문 화면처럼 '댓글·반응' 단추 줄이라 높이가 50px 이다(예전 23px).
        const expectedTop = screen === 'home' ? 0 : 50;
        // #2243: 방문 책은 담기 막대가 보이는 동안 막대 윗변까지 안전 여백이 늘어난다(넓은 화면 54+18).
        // 세로로 충분한 화면(높이 600 이상)에만이다. 휴대폰 세로(폭 600 이하·세로가 김)는 막대를 우하단 단추 하나로 접어 0,
        // 짧은 가로 화면(844×390)은 #1805가 빈틈없이 잰 자리라 그대로 둔다.
        const bookStrip = screen === 'book' && kind === 'share' && height >= 600 && !(width <= 600 && height > width) ? 72 : 0;
        const expectedBottom = Math.max(m.links ? 54 : 0, bookStrip);
        const contrast = await bottomLinkContrast(page);
        assert.deepEqual(errors, [], `${screen}/${width}/${theme} 화면 오류`);
        assert.equal(m.header.x, 0); assert.equal(m.header.y, 0); assert.equal(m.header.r, width);
        assert.equal(m.stage.x, 0); assert.ok(Math.abs(m.stage.y - m.header.b) <= .5, `${screen}/${width}/${theme} stage y`);
        assert.equal(m.stage.r, width); assert.equal(m.stage.b, height);
        assert.deepEqual({ x: m.frame.x, y: m.frame.y, r: m.frame.r, b: m.frame.b }, { x: m.stage.x, y: m.stage.y, r: m.stage.r, b: m.stage.b }, `${screen}/${width}/${theme} iframe`);
        assert.deepEqual(m.safe, [`${expectedTop}px`, `${expectedBottom}px`], `${screen}/${width}/${theme} 안전 여백`);
        assert.deepEqual(m.padding, [`${expectedTop}px`, '0px', `${expectedBottom}px`, '0px'], `${screen}/${width}/${theme} iframe padding`);
        if (screen !== 'home') {
          assert.equal(m.caption.hidden, false); assert.equal(m.caption.position, 'fixed'); assert.equal(m.caption.pointer, 'none');
          assert.ok(Math.abs(m.caption.y - m.stage.y) <= .5); assert.equal(m.caption.h, 50);
        }
        if (m.links) {
          assert.equal(m.links.pointer, 'none'); assert.ok(m.links.h >= 44);
          assert.ok(m.links.items.length > 0 && m.links.items.every(item => item.h >= 44 && item.pointer === 'auto' && item.hit), `${screen}/${width}/${theme} 링크 누름 영역·hit-test`);
          assert.ok(contrast >= 4.5, `${screen}/${width}/${theme} 링크 대비 ${contrast}`);
          const overlaps = (await page.evaluate(FRAME_ITEMS_FN)).filter(item => overlapArea(item, m.links) > 0).map(item => item.t || item.tag);
          assert.deepEqual(overlaps, [], `${screen}/${width}/${theme} 링크와 내용 겹침`);
        }
        rows.push({ screen, width, height, theme, header: m.header.h, stage: m.stage.h, frame: m.frame.h, safeTop: expectedTop, safeBottom: expectedBottom, links: m.links?.y ?? null, contrast, overlap: 0 });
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
          const a=items[0]?.getBoundingClientRect(),b=items[1]?.getBoundingClientRect();
          const gap=a?{x:(a.right+b.left)/2,y:a.y+a.height/2}:{x:28,y:innerHeight-32};
          const first=a?{x:a.x+a.width/2,y:a.y+a.height/2}:{x:80,y:innerHeight-32};
          const hit = document.elementFromPoint(gap.x, gap.y);
          const frame = [...document.querySelectorAll('#view,#view-next')].find(f => !f.hidden && f.getClientRects().length);
          const readView = () => screen === 'map' ? JSON.stringify(frame.contentWindow.__lt.dots()[0]) : frame.contentDocument.getElementById('world').style.transform + '|' + frame.contentDocument.getElementById('viewport').scrollTop;
          window.__linkClicks = 0; window.__framePointerDowns = 0;
          frame.contentWindow.addEventListener('pointerdown', () => window.__framePointerDowns++, {capture:true});
          for (const item of items) item.addEventListener('click', () => window.__linkClicks++);
          return { gap, first, links:items.length, gapTag: hit?.tagName, gapLink: !!hit?.closest?.('.home-links'), before: readView() };
        }, screen);
        assert.equal(points.links>0,width!==390);
        assert.equal(points.gapLink, false, `${screen}/${width} 링크 줄 빈 간격이 링크를 받지 않는다`);
        const readView = () => page.evaluate(screen => {
          const frame = document.querySelector('#view');
          return screen === 'map' ? JSON.stringify(frame.contentWindow.__lt.dots()[0]) :
            frame.contentDocument.querySelector('#world').style.transform + '|' + frame.contentDocument.querySelector('#viewport').scrollTop;
        }, screen);
        for (const [part, point] of Object.entries({gap:points.gap, link:points.first})) {
          const before = await readView();
          await page.mouse.move(point.x, point.y);
          await page.mouse.down();
          await page.mouse.move(point.x + 28, point.y - 20, {steps:5});
          await page.mouse.up();
          assert.equal(await page.evaluate(() => window.__linkClicks), 0, part + ' drag click');
          if (width > 390) assert.notEqual(await readView(), before, screen + '/' + part + ' drag');
          const previous = await readView();
          await page.mouse.move(point.x, point.y);
          await page.mouse.wheel(0, 120);
          await page.waitForFunction(({screen, previous}) => {
            const frame = document.querySelector('#view');
            const now = screen === 'map' ? JSON.stringify(frame.contentWindow.__lt.dots()[0]) :
              frame.contentDocument.querySelector('#world').style.transform + '|' + frame.contentDocument.querySelector('#viewport').scrollTop;
            return innerWidth === 390 ? Number(now.split('|').at(-1)) > Number(previous.split('|').at(-1)) : now !== previous;
          }, {screen, previous}, {timeout:4000});
          rows.push({screen,width,part,previous,afterWheel:await readView()});
        }
        assert.ok(await page.evaluate(() => window.__framePointerDowns >= 2));
        await page.mouse.click(points.first.x, points.first.y);
        assert.equal(await page.evaluate(() => window.__linkClicks),Number(points.links>0));
      } finally { await ctx.close(); }
    }
  } finally {
    console.log('#1365 링크 포인터', JSON.stringify(rows));
    await browser.close(); await new Promise(ok => server.close(ok));
  }
});

test('#1743 방문 안내 줄의 댓글·반응 단추는 44px 누름 영역을 갖고 다른 단추·링크와 겹치지 않는다', { skip: skip || !REQUIRE ? skip || 'LT_BOTTOM_LINKS_REQUIRE=1 일 때 실행' : false, timeout: 180000 }, async () => {
  const { fixtureTree, SHARE_ID, FRAME_ITEMS_FN, overlapArea } = await import('./helpers/shell-states.mjs');
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  let browser;
  const rows = [];
  const hasCommunityStyle = () => [...document.styleSheets].some(sheet => sheet.href
    && new URL(sheet.href).pathname === '/v41/community.css');
  try {
    browser = await chromium.launch({ headless: true });
    for (const [width, height] of [[390, 844], [844, 390], [1440, 900]]) for (const theme of ['night', 'garden']) {
      const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', locale: 'ko-KR' });
      const showLoading = (width === 1440 && theme === 'night') || (width === 390 && theme === 'garden');
      const delayStyle = theme === 'night' && (width === 1440 || width === 390);
      let resumeStyle = () => {};
      const styleGate = delayStyle ? new Promise(resolve => { resumeStyle = resolve; }) : Promise.resolve();
      let resumeStats = () => {};
      const statsGate = showLoading ? new Promise(resolve => { resumeStats = resolve; }) : Promise.resolve();
      let styleRequests = 0;
      await ctx.route('**/v41/community.css', async route => {
        styleRequests++;
        await styleGate;
        return route.continue();
      });
      await ctx.addInitScript(value => { try { localStorage.setItem('lt41.theme', value); } catch {} }, theme);
      const tree = fixtureTree();
      await ctx.route('**://i.ytimg.com/**', route => route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYI=', 'base64') }));
      await ctx.route('**/api/**', async route => {
        const url = new URL(route.request().url());
        const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
        if (showLoading && url.pathname === '/api/community/shares/' + SHARE_ID + '/stats' && !route.request().frame().parentFrame()) {
          await statsGate;
          return json(200, { ok: true, stats: {} });
        }
        if (url.pathname === '/api/public/visits/' + SHARE_ID) return json(200, {
          ok: true,
          visit: { shareId: SHARE_ID, view: 'book', entryMomentId: tree.moments[0].id, momentCount: tree.moments.length, prefs: {} },
          tree: { ...tree, id: SHARE_ID },
          shelf: [],
          stats: {}
        });
        if (url.pathname === '/api/public/shares/' + SHARE_ID) return json(200, { ok: true, share: { id: SHARE_ID, view: 'book', entryMomentId: tree.moments[0].id }, tree });
        if (url.pathname === '/api/account' || url.pathname === '/api/workspace') return json(401, { ok: false, error: { code: 'not_logged_in' } });
        return json(200, { ok: true, items: [], shares: [] });
      });
      const page = await ctx.newPage();
      try {
        await page.goto(`${origin}/v41/#visit/${SHARE_ID}/book`, { waitUntil: 'domcontentloaded' });
        await page.locator('link[rel="stylesheet"][href="/v41/community.css"]').waitFor({ state: 'attached', timeout: 10000 });
        const social = page.locator('#lt-visitor-social');
        await social.waitFor({ state: 'visible', timeout: 20000 });
        await page.waitForFunction(() => {
          const frame = document.getElementById('view');
          return frame && !frame.hidden && frame.contentDocument?.documentElement?.getAttribute('data-v41-screen') === 'book';
        }, null, { timeout: 20000 });
        const metrics = await page.evaluate(() => {
          const caption = document.getElementById('lt-visitor-caption');
          const button = caption.querySelector('#lt-visitor-social');
          const rect = element => element?.getBoundingClientRect();
          const buttonRect = rect(button);
          const captionRect = rect(caption);
          const center = buttonRect && { x: buttonRect.left + buttonRect.width / 2, y: buttonRect.top + buttonRect.height / 2 };
          const hit = center && document.elementFromPoint(center.x, center.y);
          const others = [...document.querySelectorAll('.app-header button,.app-header a,.home-links button,.home-links a')]
            .filter(element => element.getClientRects().length && getComputedStyle(element).visibility !== 'hidden')
            .map(element => ({ text: (element.innerText || element.textContent || '').trim().slice(0, 40), rect: rect(element) }));
          const overlaps = others.filter(item => buttonRect && item.rect.left < buttonRect.right && item.rect.right > buttonRect.left && item.rect.top < buttonRect.bottom && item.rect.bottom > buttonRect.top);
          return {
            caption: captionRect,
            button: buttonRect,
            captionPointer: getComputedStyle(caption).pointerEvents,
            buttonPointer: getComputedStyle(button).pointerEvents,
            hitInside: !!hit && button.contains(hit),
            overlaps,
            safeTop: getComputedStyle(document.documentElement).getPropertyValue('--lt-safe-top').trim(),
            theme: document.documentElement.getAttribute('data-lt-theme') || 'night'
          };
        });
        const captionBox = metrics.caption && { x: metrics.caption.left, y: metrics.caption.top, r: metrics.caption.right, b: metrics.caption.bottom };
        const frameOverlaps = (await page.evaluate(FRAME_ITEMS_FN)).filter(item => overlapArea(item, captionBox) > 0).map(item => item.t || item.tag);
        assert.ok(metrics.button.width >= 44 && metrics.button.height >= 44, `${width}×${height} ${theme}: 단추 누름 영역 ${JSON.stringify(metrics.button)}`);
        assert.ok(metrics.caption.height >= 50, `${width}×${height} ${theme}: 안내 줄이 단추를 담을 만큼 높아야 함`);
        assert.equal(metrics.safeTop, '50px');
        assert.equal(metrics.captionPointer, 'none');
        assert.equal(metrics.buttonPointer, 'auto');
        assert.equal(metrics.hitInside, true);
        assert.deepEqual(metrics.overlaps, [], `${width}×${height} ${theme}: 다른 단추·링크와 겹침`);
        assert.deepEqual(frameOverlaps, [], `${width}×${height} ${theme}: 안쪽 화면과 겹침`);
        assert.equal(metrics.theme, theme);
        if (!delayStyle) await page.waitForFunction(hasCommunityStyle, null, { timeout: 10000 });
        await social.click();
        const preview = page.locator('#community-preview[open]');
        if (delayStyle) {
          assert.equal(await page.evaluate(hasCommunityStyle), false, '방문 중 미리 요청한 스타일 응답을 기다린다');
          assert.equal(await preview.count(), 0, '스타일이 붙기 전에는 댓글 창이 열리지 않는다');
          resumeStyle();
        }
        await preview.waitFor({ state: 'visible', timeout: 10000 });
        assert.equal(await page.evaluate(hasCommunityStyle), true, '열린 댓글 창에 스타일이 붙어 있다');
        assert.equal(styleRequests, 1, '방문 중의 스타일 요청을 댓글 창에서도 쓴다');
        let loading = null;
        if (showLoading) {
          await preview.getByText('댓글과 반응을 불러오는 중이에요.', { exact: true }).waitFor({ state: 'visible', timeout: 10000 });
          loading = await preview.evaluate(dialog => {
            const style = getComputedStyle(dialog);
            const backdrop = getComputedStyle(dialog, '::backdrop');
            return {
              paddingTop: parseFloat(style.paddingTop),
              paddingLeft: parseFloat(style.paddingLeft),
              height: dialog.getBoundingClientRect().height,
              blur: backdrop.backdropFilter,
              background: backdrop.backgroundColor
            };
          });
          assert.ok(loading.paddingTop > 0 && loading.paddingLeft > 0, '댓글 대기 창 안쪽에 여백이 있다');
          assert.ok(loading.height >= 120, '댓글 대기 창은 최소 높이를 지킨다');
          assert.equal(loading.blur, 'none', '댓글 대기 창 뒤를 흐리게 하지 않는다');
          if (CAPTURE_DIR) {
            mkdirSync(CAPTURE_DIR, { recursive: true });
            await page.screenshot({ path: path.join(CAPTURE_DIR, ['visit-loading', width, theme].join('-') + '.png') });
          }
        }
        rows.push({ width, height, theme, button: metrics.button, overlap: 0, clicked: true, styleRequests, delayStyle, loading });
        if (CAPTURE_DIR && theme === 'night' && width !== 844) {
          mkdirSync(CAPTURE_DIR, { recursive: true });
          await page.screenshot({ path: path.join(CAPTURE_DIR, `visit-comments-${width}.png`) });
        }
        if (showLoading) {
          resumeStats();
          await preview.locator('.community-preview-body').waitFor({ state: 'visible', timeout: 10000 });
        }
      } finally {
        resumeStyle();
        resumeStats();
        await ctx.close();
      }
    }
  } finally {
    console.log('#1743 방문 안내 단추', JSON.stringify(rows));
    await closeAll(() => browser?.close(), () => closeServer(server));
  }
});

// 보드·서재·책은 화면 끝까지 스크롤하고, 내용 끝에서만 ＋ 단추를 비킨다.
test('#1488 휴대폰 ＋ 단추: 다섯 화면에 보이고 목록 끝을 가리지 않는다(390·360)', { skip: skip || !REQUIRE ? skip || 'LT_BOTTOM_LINKS_REQUIRE=1 일 때 실행' : false, timeout: 300000 }, async () => {
  const { openShellState, BOX_FN, FRAME_ITEMS_FN, gapBetween, INNER_SCREENS } = await import('./helpers/shell-states.mjs');
  const server = await serve();
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[390, 844], [360, 740]]) for (const theme of ['night', 'garden']) for (const screen of INNER_SCREENS) {
      const { ctx, page } = await openShellState(browser, origin, { kind: 'member', screen, width, height, theme });
      const label = screen + ' ' + width + '×' + height + ' ' + theme;
      try {
        if (screen === 'book') {
          await page.waitForFunction(() => {
            const doc = document.getElementById('view')?.contentDocument;
            const nav = doc?.querySelector('.nav-pill'), play = doc?.getElementById('playAllBtn');
            const add = document.getElementById('mobile-add');
            return !!nav?.getClientRects().length && !!play?.getClientRects().length &&
              !!add?.getClientRects().length && nav.querySelectorAll('button').length >= 3 &&
              doc.fonts.status === 'loaded';
          }, null, { timeout: 10000 });
        }

        if (screen === 'tree' || screen === 'map') {
          const fab = await page.evaluate(BOX_FN, '#mobile-add');
          assert.ok(fab && fab.w >= 44 && fab.h >= 44 && fab.b <= height, label + ' ＋ 누름 44px 이상·화면 안');
          const items = (await page.evaluate(FRAME_ITEMS_FN, true)).filter(e => !e.scroll);
          // #2241: 지도 아래 줄에는 묶음 단추만 남는다(휴대폰은 '…' 묶음 선택 메뉴 단추) — 전체 맞춤은 위 도구 줄로 갔다.
          const name = screen === 'tree' ? '순간 4/4' : '…';
          assert.ok(items.some(e => e.t.includes(name)), label + ' 아래 조작부가 검사 대상에 들어 있다');
          const close = items.map(e => ({ t: e.t || e.tag, gap: gapBetween(e, fab) })).filter(e => e.gap < 12);
          assert.deepEqual(close, [], label + ' ＋와 고정 요소 사이 12px 이상 ' + JSON.stringify(close));
          continue;
        }

        // ＋ 자리는 스크롤 뷰포트를 줄이지 않는다.
        const first = await page.evaluate(kind => {
          const frame = document.getElementById('view');
          const child = frame.contentWindow;
          const y = frame.getBoundingClientRect().top + parseFloat(getComputedStyle(frame).paddingTop);
          const board = kind === 'board' ? child.document.querySelector('#viewport.board-scroll') : null;
          const fab = document.getElementById('mobile-add').getBoundingClientRect();
          return { bottom: y + (board?.getBoundingClientRect().bottom ?? child.innerHeight), fab: {w:fab.width, h:fab.height, b:fab.bottom} };
        }, screen);
        assert.ok(first.fab.w >= 44 && first.fab.h >= 44 && first.fab.b <= height, label + ' ＋ 누름 44px 이상·화면 안');
        assert.ok(Math.abs(first.bottom - height) <= 1, label + ' 스크롤 영역이 화면 끝까지 닿는다');

        if (screen === 'book') {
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
          assert.ok(lane.gap >= 12, label + ' 이동 줄과 ＋ 가로 간격 12px 이상 ' + JSON.stringify(lane));
          assert.ok(lane.overflow <= 1, '이동 줄 가로 넘침 없음');
          assert.ok(lane.buttons.every(b => b.w >= 44 && b.h >= 44), '이동 줄 단추 누름 44px 이상');
          // #1939 17: 처음 한 번 뜨는 안내('알겠어요')의 오른쪽 끝이 떠 있는 ＋ 왼쪽에서 8px 이상 떨어져 있다 — 스크롤 위치와 상관없이 겹치지 않는다.
          // (예전: 안내 오른쪽 끝이 ＋ 안쪽으로 들어가 390에서 594px², 360에서 1386px²가 맨 위에서 가려졌다.)
          const tipGeo = await page.evaluate(() => {
            const view = document.getElementById('view'), doc = view.contentDocument, fr = view.getBoundingClientRect();
            const tip = doc.querySelector('.story-tip'), button = doc.querySelector('[data-story-tip-dismiss]'), fab = document.getElementById('mobile-add');
            if (!tip || !button || !fab) return null;
            const t = tip.getBoundingClientRect(), b = button.getBoundingClientRect(), f = fab.getBoundingClientRect();
            // 안내 글의 마지막 줄 폭 — 한 글자('요.')만 둘째·셋째 줄에 홀로 남지 않는다.
            const sp = tip.querySelector('span');
            let lastLine = null;
            if (sp) {
              const rg = doc.createRange(); rg.selectNodeContents(sp);
              const rects = [...rg.getClientRects()].filter(r => r.width > 0);
              const bottom = Math.max(...rects.map(r => r.top));
              lastLine = rects.filter(r => Math.abs(r.top - bottom) < 4).reduce((s, r) => s + r.width, 0);
            }
            return { tipRight: fr.left + t.right, buttonRight: fr.left + b.right, buttonW: b.width, buttonH: b.height, fabLeft: f.left, lastLine };
          });
          assert.ok(tipGeo, label + ' 처음 안내와 ＋ 가 모두 있다');
          assert.ok(tipGeo.buttonW >= 44 && tipGeo.buttonH >= 44, label + ' 알겠어요 누름 44px 이상 ' + JSON.stringify(tipGeo));
          assert.ok(tipGeo.lastLine === null || tipGeo.lastLine >= 30, label + ' 안내 글 마지막 줄에 한 글자만 홀로 남지 않는다 ' + JSON.stringify(tipGeo));
          assert.ok(tipGeo.tipRight <= tipGeo.fabLeft - 8, label + ' 안내 오른쪽 끝이 ＋ 왼쪽에서 8px 이상 떨어져 있다 ' + JSON.stringify(tipGeo));
        }

        await page.evaluate(kind => {
          const doc = document.getElementById('view').contentDocument;
          const scroll = kind === 'board' ? doc.querySelector('#viewport.board-scroll') : doc.scrollingElement;
          scroll.scrollTop = scroll.scrollHeight;
          if (kind === 'book') {
            const page = doc.getElementById('mobileContent');
            page.scrollTop = page.scrollHeight;
          }
        }, screen);
        await page.waitForFunction(kind => {
          const doc = document.getElementById('view')?.contentDocument;
          const scroll = kind === 'board' ? doc?.querySelector('#viewport.board-scroll') : doc?.scrollingElement;
          const add = document.getElementById('mobile-add');
          if (!scroll || !add?.getClientRects().length) return false;
          const atEnd = el => Math.abs(el.scrollTop - Math.max(0, el.scrollHeight - el.clientHeight)) <= 1.5;
          return atEnd(scroll) && (kind !== 'book' || atEnd(doc.getElementById('mobileContent'))) &&
            getComputedStyle(add).visibility === 'visible' && add.getAnimations().every(animation => animation.playState !== 'running');
        }, screen, { timeout: 10000 });
        const fab = await page.evaluate(BOX_FN, '#mobile-add');
        assert.ok(fab.w >= 44 && fab.h >= 44, label + ' 목록 끝에서도 ＋ 누름 44px 이상');
        const tail = await page.evaluate(kind => {
          const view = document.getElementById('view'), doc = view.contentDocument, win = view.contentWindow;
          const y = view.getBoundingClientRect().top + parseFloat(getComputedStyle(view).paddingTop);
          const visible = el => el.getClientRects().length && win.getComputedStyle(el).visibility !== 'hidden';
          const selectors = {
            board: '.card[data-id]:not(.filteredOut)',
            shelf: '#shelfRail .book-card, #shelfRecent:not([hidden])',
            book: '#bookWrap, #bookWrap .book-cover'
          };
          const cards = [...doc.querySelectorAll(selectors[kind])].filter(visible)
            .sort((a,b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom);
          const last = cards[0];
          if (!last) return null;
          const controls = (kind === 'book' ? doc.getElementById('bookWrap') : last).querySelectorAll('button,a');
          const bounds = [...controls].filter(visible).map(el => el.getBoundingClientRect())
            .filter(rect => rect.bottom > 0 && rect.top < win.innerHeight);
          return {
            lastBottom: y + last.getBoundingClientRect().bottom,
            controlBottom: bounds.length ? y + Math.max(...bounds.map(rect => rect.bottom)) : null
          };
        }, screen);
        assert.ok(tail && tail.controlBottom !== null, label + ' 실제 마지막 내용과 단추를 찾았다');
        assert.ok(fab.y - Math.max(tail.lastBottom, tail.controlBottom) >= 16,
          label + ' 마지막 내용과 단추를 ＋ 위로 16px 이상 올린다 ' + JSON.stringify({ ...tail, fabTop:fab.y }));

        if (screen === 'book') {
          const items = (await page.evaluate(FRAME_ITEMS_FN, true)).filter(e => !e.scroll);
          for (const name of ['이어 보기', '알겠어요']) {
            assert.ok(items.some(e => e.t.includes(name) && e.b - e.y >= 44), label + ' 끝에서 ' + name + ' 누름 44px 이상');
          }
        }
      } finally { await ctx.close(); }
    }
  } finally {
    await browser.close();
    await new Promise(ok => server.close(ok));
  }
});

test('#1761 공통 아래 줄: 네 링크 간격·왼쪽 여백이 위쪽 내용과 같다', { skip: REQUIRE ? false : skip || '빌드 결과가 필요하다', timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve({}, { port: 0 });
  const browser = await chromium.launch({ headless: true });
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    for (const [width, height] of [[390, 844], [844, 390], [1440, 900]]) for (const theme of ['night', 'garden']) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height } });
      await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
      const page = await ctx.newPage();
      await page.goto(base + '/v41/', { waitUntil: 'load' });
      await page.waitForTimeout(900);
      const m = await page.evaluate(() => {
        const links = document.querySelector('.home-links'), header = document.querySelector('.app-header');
        const rects = [...links.children].filter(e => e.getClientRects().length && getComputedStyle(e).display !== 'none').map(e => {
          const r = e.getBoundingClientRect(), cs = getComputedStyle(e), cv = document.createElement('canvas').getContext('2d');
          cv.font = cs.font;
          return { y: Math.round(r.y), x: Math.round(r.x), right: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height), textW: Math.round(cv.measureText(e.textContent.trim()).width), pad: parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) };
        });
        return {
          left: Math.round(links.getBoundingClientRect().left),
          headerLeft: Math.round(header.getBoundingClientRect().left + parseFloat(getComputedStyle(header).paddingLeft)),
          rects, gaps: rects.slice(1).map((r, i) => rects[i].y === r.y ? r.x - rects[i].right : null)
        };
      });
      const tag = `${width}x${height}/${theme}`;
      assert.equal(m.rects.length,width===1440?5:0,tag+' 바닥 링크 수');
      if (width !== 390 && height > 520) assert.equal(m.left, m.headerLeft, `${tag}: 아래 줄 왼쪽 여백이 위쪽 내용과 같다 ${JSON.stringify(m)}`);
      assert.deepEqual(new Set(m.gaps.filter(g => g !== null)).size <= 1, true, `${tag}: 같은 줄의 링크 간격이 같다 ${JSON.stringify(m.gaps)}`);
      for (const r of m.rects) {
        assert.ok(r.h >= 44, `${tag}: 누름 영역-height 44 이상 ${JSON.stringify(r)}`);
        assert.ok(r.w - r.textW - r.pad <= 8, `${tag}: 고정폭으로 글자 사이가 벌어지지 않음 ${JSON.stringify(r)}`);
      }
      await ctx.close();
    }
  } finally { await browser.close(); await new Promise(ok => server.close(ok)); }
});

test('아래 줄 빈 간격에서 시작한 터치는 공지 띠 유무와 관계없이 첫 화면 끝까지 간다', { skip: skip || !REQUIRE ? skip || 'LT_BOTTOM_LINKS_REQUIRE=1 일 때 실행' : false, timeout: 300000 }, async () => {
  const { openShellState } = await import('./helpers/shell-states.mjs');
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const rows = [];
  const notice = {
    id: 'notice-scroll', kind: 'service', priority: 'important', title: '서비스 안내', body: '공지 내용',
    channels: ['list', 'banner'], pinned: false, dismissible: true, publishedAt: '2026-11-30T00:00:00.000Z', seen: false
  };
  try {
    for (const [width, height] of [[390, 844], [844, 390], [1440, 900]]) for (const theme of ['night', 'garden']) for (const banner of [false, true]) {
      const { ctx, page, errors } = await openShellState(browser, origin, {
        kind: 'member', screen: 'home', width, height, theme, touch: true,
        notices: banner ? { items: [notice], active: [notice] } : { items: [], active: [] }
      });
      try {
        await page.waitForFunction(visible => document.getElementById('notice-banner').hidden !== visible, banner);
        await page.evaluate(async () => { const f = document.getElementById('view'); await f.contentDocument.fonts.ready; });
        const frame = await page.locator('#view').boundingBox();
        const start = await page.evaluate(() => {
          const row = document.querySelector('.home-links').getBoundingClientRect();
          const links = [...document.querySelectorAll('.home-links > .feedback-link')].filter(e => e.getClientRects().length && getComputedStyle(e).display !== 'none');
          const x = Math.max(1,row.left-16), y = row.height?row.top+row.height/2:innerHeight-32;
          return { x, y, target: document.elementFromPoint(x, y)?.id, links: links.map(e => ({ name: e.textContent.trim(), height: e.getBoundingClientRect().height })) };
        });
        assert.equal(start.target, width===1440?'stage':'view', `${width}x${height}/${theme}/${banner}: 아래 줄 왼쪽 빈 간격에서 시작한다`);
        assert.equal(start.links.length,width===1440?5:0);
        assert.ok(start.links.every(link=>link.height>=44),'보이는 링크 누름 높이 44px 이상');
        await page.evaluate(() => {
          const doc = document.getElementById('view').contentDocument;
          doc.scrollingElement.scrollTop = 0;
          window.__noticeTouchCancels = 0;
          document.addEventListener('pointercancel', () => window.__noticeTouchCancels++, { once: true });
        });
        const cdp = await ctx.newCDPSession(page);
        try {
          for (let i = 0; i < 5; i++) {
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: start.x, y: start.y, id: 1, radiusX: 4, radiusY: 4, force: 1 }] });
            for (let step = 1; step <= 8; step++) await cdp.send('Input.dispatchTouchEvent', {
              type: 'touchMove', touchPoints: [{ x: start.x, y: start.y + (frame.y + 32 - start.y) * step / 8, id: 1, radiusX: 4, radiusY: 4, force: 1 }]
            });
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
            await page.waitForTimeout(250);
            const state = await page.evaluate(() => {
              const doc = document.getElementById('view').contentDocument, scroller = doc.scrollingElement;
              return { top: scroller.scrollTop, max: scroller.scrollHeight - scroller.clientHeight, cancels: window.__noticeTouchCancels };
            });
            if (state.top >= state.max - 1) break;
          }
          const state = await page.evaluate(() => {
            const doc = document.getElementById('view').contentDocument, scroller = doc.scrollingElement;
            return { top: scroller.scrollTop, max: scroller.scrollHeight - scroller.clientHeight, cancels: window.__noticeTouchCancels };
          });
          rows.push({ width, height, theme, banner, links: start.links.length, ...state });
          if (state.max > 1) assert.ok(state.top >= state.max - 1, `${width}x${height}/${theme}/${banner}: 문서 끝까지 간다 (${state.top}/${state.max})`);
          else assert.equal(state.top, 0, `${width}x${height}/${theme}/${banner}: 넘칠 내용이 없으면 스크롤하지 않는다`);
        } finally { await cdp.detach(); }
        assert.deepEqual(errors, [], `${width}x${height}/${theme}/${banner}: 화면 스크립트 오류 없음`);
      } finally { await ctx.close(); }
    }
  } finally {
    console.log('#1800 링크 터치', JSON.stringify(rows));
    await browser.close();
    await new Promise((ok) => server.close(ok));
  }
});

test('공지 띠는 무대를 밀고, 닫아도 목록에는 남으며 안 읽음 점이 사라진다(390)', { skip: skip || !REQUIRE ? skip || 'LT_BOTTOM_LINKS_REQUIRE=1 일 때 실행' : false, timeout: 180000 }, async () => {
  const { openShellState } = await import('./helpers/shell-states.mjs');
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const notice = {
    id: 'notice-1', kind: 'service', priority: 'critical', title: '긴급 점검 안내', body: '오늘 밤 점검이 있어요.',
    link: { label: '자세히 보기', path: '/v41/#settings/handle' }, channels: ['list', 'banner', 'inbox'],
    pinned: false, dismissible: true, endsAt: '2026-12-01T00:00:00.000Z', publishedAt: '2026-11-30T00:00:00.000Z', seen: false
  };
  try {
    const { ctx, page, errors } = await openShellState(browser, origin, { kind: 'member', screen: 'home', width: 390, height: 844, notices: { items: [notice], active: [notice] } });
    try {
      await page.waitForFunction(() => !document.getElementById('notice-banner').hidden);
      const before = await page.evaluate(() => {
        const banner = document.getElementById('notice-banner'), frame = document.getElementById('view'), root = document.documentElement;
        const rect = banner.getBoundingClientRect(), fr = frame.getBoundingClientRect();
        const close = document.getElementById('notice-banner-close').getBoundingClientRect();
        const link = document.getElementById('notice-banner-link').getBoundingClientRect();
        return { role: banner.getAttribute('role'), bannerTop: rect.top, bannerBottom: rect.bottom, height: rect.height, stageTop: fr.top, paddingTop: parseFloat(getComputedStyle(frame).paddingTop), safeTop: parseFloat(getComputedStyle(root).getPropertyValue('--lt-safe-top')), close: { w: close.width, h: close.height }, link: { w: link.width, h: link.height }, dot: !!document.getElementById('notices-link').classList.contains('has-dot') };
      });
      assert.equal(before.role, 'alert', 'critical 띠는 경고 역할');
      assert.ok(Math.abs(before.bannerTop - before.stageTop) <= 1, '띠는 머리줄 아래 무대 위에 있다');
      assert.ok(Math.abs(before.safeTop - before.height) <= 1, '띠 높이가 안전 여백에 더해진다' + JSON.stringify(before));
      assert.ok(Math.abs(before.paddingTop - before.safeTop) <= 1, '안전 여백만큼 내용이 밀린다' + JSON.stringify(before));
      assert.ok(before.bannerBottom <= before.stageTop + before.paddingTop + 1, '띠가 내용을 덮지 않는다');
      assert.ok(before.close.w >= 44 && before.close.h >= 44, '닫기 44px 이상');
      assert.ok(before.link.w > 0 && before.link.h >= 44, '링크 44px 이상');
      assert.equal(before.dot, true, '안 읽은 공지 점이 있다');
      await page.locator('#notice-banner-close').click();
      await page.waitForFunction(() => document.getElementById('notice-banner').hidden && parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--lt-safe-top')) === 0);
      await page.locator('#mobile-more').click();
      await page.locator('#header-overflow').getByRole('menuitem',{name:/^공지/}).click();
      await page.waitForFunction(() => document.getElementById('notices-panel').open);
      assert.equal(await page.locator('.notice-item').count(), 1, '닫은 공지도 목록에는 남는다');
      await page.locator('.notice-item-head').click();
      await page.waitForFunction(() => !document.querySelector('.notice-body').hidden);
      assert.equal(await page.locator('.notice-dot').count(), 0, '펼치면 안 읽음 점이 사라진다');
      assert.deepEqual(errors, [], '화면 스크립트 오류 없음');
    } finally { await ctx.close(); }
  } finally { await browser.close(); await new Promise(ok => server.close(ok)); }
});

test('공지 띠 닫기·링크 단추는 짧은 가로 화면에서 보기 단추와 겹치지 않고 실제로 닫힌다(844·740)', { skip: skip || !REQUIRE ? skip || 'LT_BOTTOM_LINKS_REQUIRE=1 일 때 실행' : false, timeout: 180000 }, async () => {
  const { openShellState } = await import('./helpers/shell-states.mjs');
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const notice = {
    id: 'notice-1', kind: 'service', priority: 'critical', title: '긴급 점검 안내', body: '오늘 밤 점검이 있어요.',
    link: { label: '자세히 보기', path: '/v41/#settings/handle' }, channels: ['list', 'banner', 'inbox'],
    pinned: false, dismissible: true, endsAt: '2026-12-01T00:00:00.000Z', publishedAt: '2026-11-30T00:00:00.000Z', seen: false
  };
  try {
    for (const [width, height] of [[844, 390], [740, 360]]) {
      const { ctx, page, errors } = await openShellState(browser, origin, { kind: 'member', screen: 'home', width, height, notices: { items: [notice], active: [notice] } });
      try {
        await page.waitForFunction(() => !document.getElementById('notice-banner').hidden);
        const measured = await page.evaluate(() => {
          const rect = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
          const view = rect(document.getElementById('updates-view'));
          const close = rect(document.getElementById('notice-banner-close'));
          const linkEl = document.getElementById('notice-banner-link');
          const link = linkEl ? rect(linkEl) : null;
          const area = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
          return { view, close, link, overlapClose: area(view, close), overlapLink: link ? area(view, link) : 0 };
        });
        const tag = `${width}x${height}`;
        assert.equal(measured.overlapClose, 0, `${tag}: 닫기 단추와 보기 단추 겹침 0px² (${measured.overlapClose})`);
        assert.equal(measured.overlapLink, 0, `${tag}: 링크 단추와 보기 단추 겹침 0px² (${measured.overlapLink})`);
        await page.locator('#notice-banner-close').click();
        await page.waitForFunction(() => document.getElementById('notice-banner').hidden);
        assert.deepEqual(errors, [], '화면 스크립트 오류 없음');
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); await new Promise(ok => server.close(ok)); }
});


// #1940 31번: 공지가 비었을 때 빈 안내가 있고, 못 받았을 때는 비었다고 하지 않고 실패와 '다시 시도'를 보인다.
test('#1940 31번 공지 창: 빈 안내·읽기 실패 안내와 다시 시도(44px 이상), 글자 대비 4.5:1 이상(1440·390 밤·정원)', { skip: skip || !REQUIRE ? skip || 'LT_BOTTOM_LINKS_REQUIRE=1 일 때 실행' : false, timeout: 300000 }, async () => {
  const { openShellState, CONTRAST_FN } = await import('./helpers/shell-states.mjs');
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const rows = [];
  try {
    for (const [width, height, theme] of [[1440, 900, 'night'], [390, 844, 'garden']]) {
      const open = async (options) => {
        const opened = await openShellState(browser, origin, { kind: 'member', screen: 'book', width, height, theme, ...options });
        await opened.page.evaluate(() => document.getElementById('notices-link').click());
        await opened.page.waitForFunction(() => document.getElementById('notices-panel')?.open, null, { timeout: 15000 });
        return opened;
      };
      const label = `${width}×${height} ${theme}`;
      // 비었을 때
      const empty = await open({ notices: { items: [], active: [] } });
      try {
        await empty.page.waitForSelector('#notices-list .lt-state[data-kind=empty]', { timeout: 10000 });
        const m = await empty.page.evaluate(() => { const list = document.getElementById('notices-list'); const r = list.getBoundingClientRect(); return { text: list.innerText.replace(/\s+/g, ' '), h: r.height, w: r.width }; });
        rows.push({ label, empty: m });
        assert.match(m.text, /공지가 아직 없어요/, label + ': 빈 안내 제목(' + m.text + ')');
        assert.match(m.text, /새 공지가 올라오면/, label + ': 앞으로 어떻게 되는지');
        assert.ok(m.h >= 60, label + ': 빈 안내가 자리를 차지한다(높이 ' + Math.round(m.h) + ')');
        for (const sel of ['#notices-list .lt-state-title', '#notices-list .lt-state-detail']) {
          const c = await empty.page.evaluate(CONTRAST_FN, sel);
          assert.ok(c.ratio >= 4.5, label + ': ' + sel + ' 글자 대비 ' + c.ratio);
        }
        assert.deepEqual(empty.errors, [], label + ': 화면 오류 없음');
      } finally { await empty.ctx.close(); }
      // 못 받았을 때
      const failed = await open({ fail: { notices: 500 } });
      try {
        await failed.page.waitForSelector('#notices-list .lt-state[data-kind=failed]', { timeout: 10000 });
        const m = await failed.page.evaluate(() => { const list = document.getElementById('notices-list'); const b = list.querySelector('button').getBoundingClientRect(); return { text: list.innerText.replace(/\s+/g, ' '), button: list.querySelector('button').textContent.trim(), w: b.width, h: b.height }; });
        rows.push({ label, failed: m });
        assert.match(m.text, /공지를 불러오지 못했어요/, label + ': 실패 안내(' + m.text + ')');
        assert.doesNotMatch(m.text, /공지가 아직 없어요/, label + ': 못 받은 것을 비었다고 하지 않는다');
        assert.equal(m.button, '다시 시도', label + ': 다시 시도 단추');
        assert.ok(m.w >= 44 && m.h >= 44, label + ': 누름 영역 44×44 이상');
        failed.fail.notices = 0;
        await failed.page.locator('#notices-list button').click();
        await failed.page.waitForSelector('#notices-list .lt-state[data-kind=empty]', { timeout: 10000 });
      } finally { await failed.ctx.close(); }
    }
  } finally {
    console.log('#1940 31번 공지 빈 화면·실패', JSON.stringify(rows));
    await browser.close();
    await new Promise((ok) => server.close(ok));
  }
});
