// 탭·빈 상태·소수 카드 리본(#657 후속 상태)
// #1961: v41-screen-audit.test.mjs 를 주제별로 나눈 파일이다 — 시험 본문·단정·기준값은 그대로다.

import { test, assert, existsSync, mkdirSync, readFileSync, writeFileSync, join, fileURLToPath, serve, auditPage, failuresOf, roleStyleFn, assertRolePair, assertOutlinePair, createTree, addMoment, observeFrameMatrix, observationTree, observationRoutes, EventEmitter, listenOnSafePort, openHeaderSettings, clickToolbarTreeChoice, treeChoiceExpanded, treeChoiceFocused, chromium, skip, REQUIRE, SCREEN_AUDIT_CAPTURE_DIR, screenAuditCapture, relL, pairContrast, KNOWN, MINE_POSTS, COMMUNITY_CARDS, knownHit, THUMB, VIDEO_TITLE, tree, shareHost, homeHost, graphHost, raiseToast, lowerToast, firstTree, twoMomentTree, fiveMomentTree, graphTree, thumbTree, frameOf, frameUrls, readyFrame, headerEdges, fakeServer } from './helpers/screen-audit-fixtures.mjs';


// #1309: 좁은 화면은 소수 카드도 8장 리본으로 유지한다. 카드는 가운데·바닥 보호 구역 위에 둔다.
test('#1309 후속: 좁은 화면 소수 카드 계정은 있는 카드로 리본을 유지한다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async () => {
  const { createTree, addMoment } = await import('../public/v41/domain.mjs');
  let t = createTree({ subject: '시험', title: '카드 적은 트리', note: '기록', emotion: '설렘', date: '2026-11-11', url: '' }, '2026-11-16T00:00:00.000Z');
  t = addMoment(t, { subject: '시험', title: '사진 순간', note: '기록', emotion: '즐거움', date: '2026-11-11', url: '' }, t.moments[0].id, '2026-11-16T00:01:00.000Z');
  t.moments[1].mediaMetadata = { thumbnail: 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="#8a5a6e"/></svg>').toString('base64') };
  t = addMoment(t, { subject: '시험', title: '메모 순간', note: '기록', emotion: '그리움', date: '2026-11-12', url: '' }, t.moments[1].id, '2026-11-16T00:02:00.000Z');
  const fewTrees = [t];
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ locale: 'ko-KR', viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    await context.addInitScript((theme) => {
      try {
        localStorage.setItem('lt41.theme', theme);
        localStorage.setItem('lt41.dateStyle', 'dot');
        localStorage.setItem('lt41.titleDisplay', 'both');
        localStorage.setItem('lt41.homeCards', 'mine');
      } catch {}
    }, 'night');
    await context.route('**://i.ytimg.com/**', THUMB);
    await context.route('**/api/**', (r) => {
      if (/api\/workspace/.test(r.request().url())) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: fewTrees, prefs: {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-16T00:00:00.000Z' }) });
      return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' });
    });
    const page = await context.newPage();
    await page.goto(`${base}/v41/?account=1`, { waitUntil: 'load', timeout: 30000 });
    await page.waitForTimeout(6000);
    const visible = await page.evaluate(() => {
      // 셸이 프레임을 갈아끼운다(#view·#view-next) — 지금 보이는 쪽의 궤도를 본다(예전 프레임의 예시 궤도와 섞이지 않게).
      const els = [...document.querySelectorAll('#view,#view-next')].filter((e) => e.getClientRects().length > 0 && !e.hidden);
      const sh = (els[0] || document.getElementById('view'))?.contentDocument?.getElementById('orbit')?.shadowRoot;
      if (!sh) return null;
      return [...sh.querySelectorAll('button.card')].filter((c) => getComputedStyle(c).display !== 'none').length;
    });
    assert.ok(visible > 0 && visible <= 8, `390 소수 카드 계정: 있는 카드로 리본을 유지한다(실제 ${visible}장)`);
    await context.close();
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});


// #1309: 390의 리본도 다른 층 카드와 마찬가지로 바닥 링크 줄 위에서 자른다.
// 눈이 아니라 수치로 판정한다 — 보이는 카드 수, 카드↔링크 겹침 쌍 0, 카드 아래끝 ≤ 링크 줄 top−8(1440도 겹침 0).
test('#657 후속 261117: 카드 층은 바닥 링크 줄 위에서 자른다(390 few·many, 1440)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  const { createTree, addMoment } = await import('../public/v41/domain.mjs');
  const treeWith = (n) => {
    let t = createTree({ subject: '시험', title: '카드 계정', note: '기록', emotion: '설렘', date: '2026-11-11', url: '' }, '2026-11-16T00:00:00.000Z');
    for (let i = 1; i < n; i++) {
      t = addMoment(t, { subject: '시험', title: `순간 ${i}`, note: '기록', emotion: '설렘', date: '2026-11-11', url: '' }, t.moments[i - 1].id, `2026-11-16T00:0${i % 10}:00.000Z`);
      t.moments[i].mediaMetadata = { thumbnail: 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="#8a5a6e"/></svg>').toString('base64') };
    }
    return t;
  };
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  try {
    for (const [label, width, count] of [['few-390', 390, 3], ['many-390', 390, 12], ['many-1440', 1440, 12]]) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
      await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); localStorage.setItem('lt41.homeCards', 'mine'); } catch {} });
      await ctx.route('**://i.ytimg.com/**', THUMB);
      await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
      await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [treeWith(count)], prefs: {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-16T00:00:00.000Z' }) }));
      const page = await ctx.newPage();
      await page.goto(`${base}/v41/?account=1`, { waitUntil: 'load', timeout: 30000 });
      await page.waitForTimeout(6000);
      const measured = await page.evaluate(() => {
        const frames = [...document.querySelectorAll('#view,#view-next')].filter((f) => f.getClientRects().length > 0 && !f.hidden);
        const sh = (frames[0] || document.getElementById('view'))?.contentDocument?.getElementById('orbit')?.shadowRoot;
        const cards = sh ? [...sh.querySelectorAll('button.card')].filter((c) => getComputedStyle(c).display !== 'none') : [];
        const rects = cards.map((c) => {
          const a = c.getBoundingClientRect(), s = c.querySelector('.surface')?.getBoundingClientRect() || a;
          return { l: Math.min(a.left, s.left), r: Math.max(a.right, s.right), t: Math.min(a.top, s.top), b: Math.max(a.bottom, s.bottom) };
        });
        const allLinks = [...document.querySelectorAll('.home-links a,.home-links button')].map((e) => { const r = e.getBoundingClientRect(); return { text: e.textContent.trim().slice(0, 8), l: r.left, r: r.right, t: r.top, b: r.bottom, shown: r.r > r.l && r.b > r.t }; });
        const links = allLinks.filter((l) => l.shown);
        const overlaps = rects.reduce((n, c) => n + links.filter((l) => Math.min(c.r, l.r) - Math.max(c.l, l.l) > 0 && Math.min(c.b, l.b) - Math.max(c.t, l.t) > 0).length, 0);
        const lr = document.querySelector('.home-links')?.getBoundingClientRect();
        window.scrollTo(0, document.documentElement.scrollHeight);
        const scroll = { scrollHeight: document.documentElement.scrollHeight, clientHeight: document.documentElement.clientHeight, links: allLinks.map((l) => ({ text: l.text, shown: l.shown, top: Math.round(l.t), bottom: Math.round(l.b), inView: !l.shown || (l.t >= -1 && l.b <= globalThis.innerHeight + 1) })) };
        return { count: cards.length, overlaps, ceiling: lr ? Math.round(lr.top) - 8 : null, lowest: rects.length ? Math.round(Math.max(...rects.map((c) => c.b))) : null, scroll };
      });
      assert.equal(measured.overlaps, 0, `${label}: 카드↔바닥 링크 겹침 ${measured.overlaps}쌍`);
      if (label === 'few-390') assert.ok(measured.count > 0 && measured.count <= 8, `390 소수 카드 계정: 보이는 리본 카드 ${measured.count}장`);
      if (measured.ceiling > 0 && measured.lowest !== null) assert.ok(measured.lowest <= measured.ceiling, `${label}: 카드 아래끝 ${measured.lowest} > 링크 줄 위 ${measured.ceiling}`);
      assert.equal(measured.scroll.links.length, 5, `${label}: 바닥 링크 5개를 잰다`);
      assert.ok(measured.scroll.links.every((l) => l.inView), `${label}: 맨 아래 스크롤 뒤 링크가 화면 밖 — ${JSON.stringify(measured.scroll.links)}`);
      await ctx.close();
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});


// 2026-11-17 11:28 대표 지적: 같은 탭 줄이니 글자 크기·굵기를 맞추고, 고른 칸은 묶음 안쪽을 꽉 채운다.
test('#657 후속 261117: 상단 탭 글자 통일과 고른 탭 칸 높이(390·1440 × 정원·밤)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  const { createTree } = await import('../public/v41/domain.mjs');
  const oneTree = [createTree({ subject: '시험', title: '모아둔 순간', note: '기억', emotion: '설렘', date: '2026-11-17', url: '' }, '2026-11-17T00:00:00.000Z')];
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  try {
    for (const theme of ['night', 'garden']) {
      for (const width of [1440, 390]) {
        const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
        await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
        await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
        await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: oneTree, prefs: {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-17T00:00:00.000Z' }) }));
        const page = await ctx.newPage();
        await page.goto(`${base}/v41/?account=1`, { waitUntil: 'load', timeout: 30000 });
        await page.waitForFunction(() => !document.getElementById('tree-views')?.hidden, null, { timeout: 10000 });
        const fonts = await page.evaluate(() => {
          const style = (sel) => { const s = getComputedStyle(document.querySelector(sel)); return { size: s.fontSize, weight: s.fontWeight, color: s.color }; };
          const topViews = ['track32-bookshelf.html', 'track59-sketchbook.html', 'track58-pinboard.html', 'track56-network.html'];
          return { browse: style('#community-menu'), picker: style('#record-menu'), tabs: [...document.querySelectorAll('#tree-views button[data-view]')].filter((b) => topViews.includes(b.dataset.view)).map((b) => ({ view: b.dataset.view, size: getComputedStyle(b).fontSize, weight: getComputedStyle(b).fontWeight, color: getComputedStyle(b).color, current: b.getAttribute('aria-current') === 'true' })) };
        });
        assert.equal(fonts.tabs.length, 4, `${width}/${theme}: 탭 4개`);
        // 261118 대표 결정 2차 5: 묶음(서재·책·보드·지도)은 글자 14px·같은 굵기로 통일한다 — 둘러보기·트리 고르기는 묶음 밖 13px다.
        // 390에서는 묶음이 접혀 보이지 않으므로(접기 메뉴가 대신 열린다) 글자 크기는 펼친 폭에서만 잰다.
        if (width !== 390) {
          for (const tab of fonts.tabs) {
            assert.equal(tab.size, '14px', `${width}/${theme}/${tab.view}: 묶음 탭 글자 14px`);
            // #1802 디자인 기준 ⑤(대표 결정 11-30): 위쪽 메뉴 여섯 탭은 모두 14px/500으로 같다(이전 400).
            assert.equal(tab.weight, '500', `${width}/${theme}/${tab.view}: 묶음 탭 굵기 500으로 같음`);
          }
        }
        const unselected = fonts.tabs.filter((t) => !t.current);
        assert.ok(unselected.length >= 3, `${width}/${theme}: 고르지 않은 탭 3개 이상`);
        for (const tab of unselected) assert.equal(tab.color, unselected[0].color, `${width}/${theme}/${tab.view}: 탭 글자색 RGB ${tab.color} = ${unselected[0].color}`);
        const labels = { 'track32-bookshelf.html': '서재', 'track59-sketchbook.html': '책', 'track58-pinboard.html': '보드', 'track56-network.html': '지도' };
        for (const view of ['track32-bookshelf.html', 'track59-sketchbook.html', 'track58-pinboard.html', 'track56-network.html']) {
          if (width === 390) {
            await page.locator('#mobile-more').click();
            await page.locator('#header-overflow button').filter({ hasText: new RegExp('^' + labels[view] + '$') }).evaluate((el) => el.click());
          } else {
            await page.locator(`#tree-views button[data-view="${view}"]`).click();
          }
          await page.waitForTimeout(250);
          // 누른 탭 위에 마우스가 남아 있으면 hover 바탕이 섞인다 — 바탕0 계약은 마우스를 치운 뒤에 잰다.
          await page.mouse.move(2, 300);
          if (width === 1440) {
            // 261119 대표 결정: 탭은 판 안 칸이 아니라 글자 링크다 — 감싸는 판 배경·테두리 0,
            // 고른 탭은 채움 대신 '밑줄 2px + 진한 글자', 누름 영역은 44px 이상, 고른 탭은 1개.
            const box = await page.evaluate(() => {
              const frame = document.querySelector('.tree-frame');
              const fcs = getComputedStyle(frame);
              const btn = document.querySelector('#tree-views button[aria-current="true"]');
              const cs = getComputedStyle(btn);
              const others = [...document.querySelectorAll('#tree-views button[data-view]')].filter((b) => b !== btn);
              const r = btn.getBoundingClientRect();
              return {
                frameBg: fcs.backgroundColor, frameBorder: parseFloat(fcs.borderTopWidth) || 0,
                bg: cs.backgroundColor, deco: cs.textDecorationLine, thickness: cs.textDecorationThickness, color: cs.color,
                height: Math.round(r.height), border:cs.borderTopWidth, borderColor:cs.borderTopColor, surface:getComputedStyle(document.body).backgroundColor,
                otherBg: others.map((b) => getComputedStyle(b).backgroundColor),
                otherDeco: others.map((b) => getComputedStyle(b).textDecorationLine),
                current: document.querySelectorAll('#tree-views button[aria-current="true"]').length
              };
            });
            assert.equal(box.frameBg, 'rgba(0, 0, 0, 0)', `${width}/${theme}/${view}: 탭을 감싸는 판 배경 없음`);
            assert.equal(box.frameBorder, 0, `${width}/${theme}/${view}: 탭을 감싸는 판 테두리 없음`);
            assert.equal(box.bg, 'rgba(0, 0, 0, 0)', `${width}/${theme}/${view}: 고른 탭 배경 투명`);
            assert.ok(pairContrast(box.color,box.surface)>=4.5, `${width}/${theme}/${view}: 고른 탭 글자 대비 4.5:1 이상`);
            assert.equal(box.deco, 'none', `${width}/${theme}/${view}: 고른 탭은 밑줄 대신 테두리로 표시한다`);
            assert.equal(box.border, '1px'); assert.equal(box.borderColor,box.color); assert.ok(pairContrast(box.borderColor,box.surface)>=3);
            assert.ok(box.height >= 44, `${width}/${theme}/${view}: 탭 누름 영역 ${box.height}px ≥ 44`);
            assert.equal(box.current, 1, `${width}/${theme}/${view}: 현재 화면 표시는 1개`);
            assert.notEqual(box.color, unselected[0].color, `${width}/${theme}/${view}: 고른 탭 글자가 더 진하다`);
            for (const d of box.otherDeco) assert.equal(d, 'none', `${width}/${theme}/${view}: 고르지 않은 탭에 밑줄 없음`);
            for (const b of box.otherBg) assert.equal(b, 'rgba(0, 0, 0, 0)', `${width}/${theme}/${view}: 고르지 않은 탭 배경 투명`);
          }
        }
        await ctx.close();
      }
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

// 2026-11-17 대표 결정: 트리 0개 계정에서도 서재·책·보드·지도 탭이 보이고 각 화면의 빈 상태가 뜬다.
test('#657 후속 261117: 트리 0개 계정의 탭 5개와 화면별 빈 상태(390·1440 × 정원·밤)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  try {
    for (const theme of ['night', 'garden']) {
      for (const width of [1440, 390]) {
        const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
        await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
        await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
        const slowTabs=process.env.LT_EMPTY_TABS_SLOW==='1';
        await ctx.route('**/api/workspace**', async (r) => {
          if(slowTabs)await new Promise(resolve=>setTimeout(resolve,600));
          return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [], prefs: {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-17T00:00:00.000Z' }) });
        });
        const page = await ctx.newPage();
        if(slowTabs){const cdp=await ctx.newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});}
        await page.goto(`${base}/v41/?account=1`, { waitUntil: 'load', timeout: 30000 });
        if(slowTabs)console.log('# 탭 상태',JSON.stringify(await page.evaluate(()=>{
          const chain=[];for(let e=document.querySelector('#tree-views button[data-view]');e;e=e.parentElement){const s=getComputedStyle(e),r=e.getBoundingClientRect();chain.push({id:e.id,tag:e.tagName,cls:e.className,hidden:e.hidden,display:s.display,visibility:s.visibility,w:r.width,h:r.height,data:{...e.dataset}})}
          return {chain,member:document.body.dataset.member,source:document.body.dataset.recordSource,treeCount:document.body.dataset.treeCount,loading:!document.getElementById('stage-loading')?.hidden};
        })));
        const labels = { 'track32-bookshelf.html': '서재', 'track61-tree.html': '트리', 'track59-sketchbook.html': '책', 'track58-pinboard.html': '보드', 'track56-network.html': '지도' };
        const openMore = async () => {
          if (width !== 390) return;
          const open = await page.locator('#header-overflow').evaluate((el) => el.classList.contains('is-open') && !el.hidden);
          if (!open) await page.locator('#mobile-more').click();
          await page.waitForTimeout(200);
        };
        await openMore();
        const tabs = await page.evaluate((labelList) => {
          const folded = innerWidth <= 780;
          const nodes = folded
            ? [...document.querySelectorAll('#header-overflow button')].filter((b) => labelList.includes(b.textContent.trim()))
            : [...document.querySelectorAll('#tree-views button[data-view]')];
          const buttons = nodes.map((b) => {
            const r = b.getBoundingClientRect();
            return { text: b.textContent.trim(), w: Math.round(r.width), h: Math.round(r.height), color: getComputedStyle(b).color, current: b.getAttribute('aria-current') === 'true' };
          });
          return { buttons, folded, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, themeButtons: document.querySelectorAll('#theme-toggle').length };
        }, Object.values(labels));
        assert.equal(tabs.buttons.length, 5, `${width}/${theme}: 탭 5개 — ${JSON.stringify(tabs.buttons)}`);
        assert.ok(tabs.buttons.every((b) => b.w > 0 && b.h > 0), `${width}/${theme}: 탭 rect>0 — ${JSON.stringify(tabs.buttons)}`);
        assert.ok(tabs.overflow <= 0, `${width}/${theme}: 가로 넘침 ${tabs.overflow}px`);
        assert.equal(tabs.themeButtons, 1, `${width}/${theme}: 머리줄 테마 단추 1개`);
        const unselectedColors = [...new Set(tabs.buttons.filter((b) => !b.current).map((b) => b.color))];
        assert.equal(unselectedColors.length, 1, `${width}/${theme}: 고르지 않은 탭 글자색 RGB 같음 — ${JSON.stringify(tabs.buttons)}`);
        for (const [view, heading, action] of [
          ['track32-bookshelf.html', '아직 서재가 비어 있어요.', '＋ 새 트리'],
          ['track61-tree.html', '아직 트리가 없어요.', '＋ 첫 순간 추가'],
          ['track59-sketchbook.html', '아직 트리가 없어요.', '＋ 첫 순간 추가'],
          ['track58-pinboard.html', '아직 트리가 없어요.', '＋ 첫 순간 추가'],
          ['track56-network.html', '아직 트리가 없어요.', '＋ 첫 순간 추가']
        ]) {
          await openMore();
          if (tabs.folded) await page.locator('#header-overflow button').filter({ hasText: new RegExp('^' + labels[view] + '$') }).click();
          else await page.locator(`#tree-views button[data-view="${view}"]`).click();
          await page.waitForTimeout(350);
          await openMore();
          const state = await page.evaluate((folded) => {
            const rect = (sel) => {
              const el = document.querySelector(sel);
              if (!el || el.hidden) return null;
              const r = el.getBoundingClientRect();
              return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: Math.round(r.width), h: Math.round(r.height) };
            };
            const overlap = (a, b) => !a || !b ? 0 : Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
            const targets = [['h1', rect('#empty h1')], ['p', rect('#empty p')], ['button', rect('#empty-records')]];
            const blockers = [['updates', rect('.updates-card')], ['toast', rect('#toast')], ['plus', rect('#mobile-add')]];
            return {
              hash: location.hash,
              home: document.body.classList.contains('home-screen'),
              emptyShown: !document.getElementById('empty')?.hidden,
              heading: document.querySelector('#empty h1')?.textContent?.trim(),
              action: document.getElementById('empty-records')?.textContent?.trim(),
              rectsOk: targets.every(([, t]) => t && t.w > 0 && t.h > 0),
              overlaps: targets.flatMap(([tn, t]) => blockers.map(([bn, b]) => [tn + '/' + bn, overlap(t, b)])),
              current: folded
              ? Object.keys({ 'track32-bookshelf.html': '서재', 'track61-tree.html': '트리', 'track59-sketchbook.html': '책', 'track58-pinboard.html': '보드', 'track56-network.html': '지도' }).find((v) => { const b = [...document.querySelectorAll('#header-overflow button')].find((x) => x.getAttribute('aria-current') === 'true'); return b && b.textContent.trim() === { 'track32-bookshelf.html': '서재', 'track61-tree.html': '트리', 'track59-sketchbook.html': '책', 'track58-pinboard.html': '보드', 'track56-network.html': '지도' }[v]; }) || ''
              : document.querySelector('#tree-views button[aria-current="true"]')?.dataset.view || ''
            };
          }, tabs.folded);
          assert.equal(state.hash, '#' + { 'track32-bookshelf.html': 'shelf', 'track61-tree.html': 'tree', 'track59-sketchbook.html': 'book', 'track58-pinboard.html': 'board', 'track56-network.html': 'network' }[view], `${width}/${theme}/${view}: 주소가 탭에 남는다`);
          assert.equal(state.home, false, `${width}/${theme}/${view}: 첫 화면으로 튕기지 않는다`);
          assert.ok(state.emptyShown, `${width}/${theme}/${view}: 빈 상태가 보인다`);
          assert.equal(state.heading, heading, `${width}/${theme}/${view}: 빈 상태 문구`);
          assert.equal(state.action, action, `${width}/${theme}/${view}: 빈 상태 단추`);
          assert.equal(state.current, view, `${width}/${theme}/${view}: 탭 표시 유지`);
          assert.ok(state.rectsOk, `${width}/${theme}/${view}: 안내 문장·단추 rect>0`);
          const worst = state.overlaps.reduce((a, b) => (b[1] > a[1] ? b : a), ['none', 0]);
          assert.equal(worst[1], 0, `${width}/${theme}/${view}: 안내·단추와 새 소식·알림·＋ 단추 겹침 ${worst[0]} ${worst[1]}px²`);
        }
        await ctx.close();
      }
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});


// 2026-11-17 대표 지적: 트리가 있는 계정에서도 고르지 않은 탭 글자색이 밤·정원 모두 같아야 한다(빈 상태와 같은 규칙).
test('#657 후속 261117: 트리 있는 계정의 탭 글자색도 같다(정원·밤)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  const { createTree } = await import('../public/v41/domain.mjs');
  const tree = createTree({ subject: '시험', title: '색 확인 트리', note: '기록', emotion: '설렘', date: '2026-11-17', url: '' }, '2026-11-17T00:00:00.000Z');
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  try {
    for (const theme of ['night', 'garden']) for (const width of [1440, 390]) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
      await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
      await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
      await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [tree], prefs: {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-17T00:00:00.000Z' }) }));
      const page = await ctx.newPage();
      await page.goto(`${base}/v41/?account=1`, { waitUntil: 'load', timeout: 30000 });
      await page.waitForFunction(() => !document.getElementById('tree-views')?.hidden, null, { timeout: 10000 });
      if (width === 390) await page.locator('#mobile-more').click();
      await page.waitForTimeout(200);
      const colors = await page.evaluate(() => {
        const nodes = innerWidth <= 780
          ? [...document.querySelectorAll('#header-overflow button')].filter((b) => ['서재', '책', '보드', '지도'].includes(b.textContent.trim()))
          : [...document.querySelectorAll('#tree-views button[data-view]')];
        return nodes.filter((b) => b.getAttribute('aria-current') !== 'true').map((b) => getComputedStyle(b).color);
      });
      assert.equal(new Set(colors).size, 1, `${width}/${theme}: 고르지 않은 탭 글자색 RGB 같음 — ${JSON.stringify(colors)}`);
      await ctx.close();
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
// ─────────────────────────────────────────────────────────────────────────────────────────────
// 이슈 1951: 첫 화면 네 가지를 그려진 화면에서 수치로 잰다(소스 글자 검사 없음 — 동작·치수만).
// 이름을 '#657 후속'으로 시작해 shard c 가 돈다 — shard a 가 600초 제한에 59초 남기고 541초에 끝나(2026-12-02 실측) 더 얹지 않았다.
// ① 강조 단추는 하나(순간 추가·장미)뿐이고, 가운데 보조 단추(순간 목록·둘러보기·서재)는 같은 모양 한 벌이다(#1897 3번·#1942 24번).
// ② 휴대폰 세로 화면(390×740·360×800 등)에서 새 소식 '보기' 단추가 위쪽 사진 띠에 걸치지 않는다. 사진 띠는 그대로다(#1939).
// ③ 떠 있는 궤도 카드는 제목이 같거나 겹치는 순간이 있어도 자기 순간을 연다(#1922 39번).
// ④ 이 기기에서 '사라진 영상'으로 기록된 영상이 카드 후보에 있어도 저장 알림마다 첫 화면이 다시 뜨지 않는다(#1922 39번).
const ROSE1951 = { night: 'rgb(180, 87, 107)', garden: 'rgb(152, 80, 94)' };
const GONE_ID1951 = 'GoneVid0001';
const day1951 = n => '2026-11-' + String(n).padStart(2, '0') + 'T10:00:00.000Z';
// 내 순간(사진 카드). 사진은 이 서버의 같은 출처 경로라 카드가 되고, 경로 끝 표시(?m=)로 카드와 순간을 짝짓는다.
const moment1951 = (id, title, n, extra = {}) => ({ id, parentId: null, title, note: id + ' 순간의 한마디', emotion: '설렘', date: day1951(n).slice(0, 10), links: [], relation: '', url: '', createdAt: day1951(n), mediaMetadata: { thumbnail: '/favicon.svg?m=' + id }, ...extra });
const chain1951 = list => list.map((m, i) => ({ ...m, parentId: list[i + 1]?.id ?? null }));
const treeOf1951 = (moments, id = 't1951') => ({ id, subject: '시험 트리', title: '시험 트리', openView: 'book', coverMomentId: '', coverDesign: '', inbox: false, createdAt: day1951(1), updatedAt: day1951(28), moments: chain1951(moments) });
// 제목이 같거나(같은 제목) 다른 제목을 품은('봄' ⊂ '봄 소풍' ⊂ '다시 봄') 사진 순간 여덟 장.
const OVERLAP_MOMENTS1951 = () => [
  moment1951('m-spring', '봄', 28), moment1951('m-picnic', '봄 소풍', 27), moment1951('m-same-a', '같은 제목', 26), moment1951('m-same-b', '같은 제목', 25),
  moment1951('m-sea', '여름 바다', 24), moment1951('m-road', '가을 길', 23), moment1951('m-night', '겨울 밤', 22), moment1951('m-again', '다시 봄', 21)
];
const THUMB1951 = route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="100%" height="100%" fill="#a54165"/></svg>' });

async function boot1951(browser, { width, height, theme = 'night', member = true, trees = [], updates = false, gone = [], motion = false } = {}) {
  const server = await serve({}, { port: Number(process.env.LT_TEST_PORT) || 0 });
  const base = 'http://127.0.0.1:' + server.address().port;
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: motion ? 'no-preference' : 'reduce' });
  try {
  await ctx.addInitScript(({ t, gone: goneIds }) => {
    try {
      localStorage.setItem('lt41.theme', t);
      localStorage.setItem('lt41.video-consent', '1');
      // #2174: 이 화면 검사들의 기준값(새 소식 '보기' 자리 등)은 다시 온 손님 화면에 박혀 있다.
      // 처음 온 손님에게는 카드가 뜨지 않으므로(그 단언은 #2174 시험이 지킴) 여기서 다시 온 손리로 연다.
      localStorage.setItem('lt41.homeFirstGuide.261213', '1');
      if (goneIds.length) localStorage.setItem('lt41.video-status.v1', JSON.stringify(Object.fromEntries(goneIds.map(id => [id, { s: 'gone', at: Date.now() }]))));
    } catch {}
  }, { t: theme, gone });
  const workspace = { revision: 1, state: { version: 1, trees, prefs: {} }, subject: '시험 계정', writeSubjectBound: true, savedAt: day1951(28) };
  await ctx.route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.origin !== base) return u.hostname === 'i.ytimg.com' ? THUMB1951(route) : route.abort();
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (u.pathname === '/api/workspace') return member ? json(200, workspace) : json(401, { ok: false, error: { code: 'not_logged_in' } });
    if (u.pathname === '/api/account') return member ? json(200, { ok: true, subject: '시험 계정', email: 'test@example.test' }) : json(401, { ok: false, error: { code: 'not_logged_in' } });
    if (u.pathname === '/api/community/stats') return json(200, { trees: 123, moments: 456 });
    if (u.pathname === '/v41/updates.json') return json(200, updates ? [{ version: '99.0.0', date: '2026-11-28', items: [{ kind: 'fix', text: '화면 시험용 새 소식' }] }] : []);
    if (u.pathname.startsWith('/api/')) return json(200, { ok: true, items: [] });
    return route.continue();
  });
  const page = await ctx.newPage();
  await page.goto(base + '/v41/' + (member ? '?account=1' : ''), { waitUntil: 'domcontentloaded' });
  const hasMoments = member && trees.some(t => t.moments?.length);
  // 기록이 0개인 로그인 화면은 숫자 줄이 없다. 나머지는 공개 집계 숫자까지 그려진 뒤에 잰다.
  const withCounts = !member || hasMoments;
  const emptyAccount = member && !hasMoments;
  await page.waitForFunction(({ member: signedIn, hasMoments: withMoments, updates: withUpdates, withCounts: needCounts, emptyAccount: noRecords }) => {
    const f = document.getElementById('view'), root = f?.contentDocument?.getElementById('orbit')?.shadowRoot;
    if (!root?.querySelector('.center .actions')) return false;
    // 기록이 0개인 계정은 셸 기록(LT41)이 비어 있어 source 로는 로그인을 알 수 없다 — 몸통 표시와 '첫 순간 추가' 단추로 본다.
    if (noRecords ? document.body.dataset.member !== 'in' || !root.querySelector('.center .actions [data-do=new]') : signedIn && window.LT41?.source !== 'server') return false;
    if (withMoments && !(root.querySelector('.recent-card') && root.querySelector('.center .actions[data-inline]'))) return false;
    if (!signedIn && document.body.dataset.member !== 'out') return false;
    if (withUpdates && document.getElementById('updates-card')?.hidden) return false;
    return !needCounts || !!root.querySelector('.home-count:not([hidden]) .home-count-line:not(:empty)');
  }, { member, hasMoments, updates, withCounts, emptyAccount }, { timeout: 25000 });
  await page.evaluate(async () => { const d = document.getElementById('view').contentDocument; await document.fonts.ready; await d.fonts.ready; });
  if (await page.locator('#tree-tips').count()) await page.locator('#tree-tips').evaluate(el => el.remove());
  return { server, ctx, page, frame: page.frameLocator('#view') };
  } catch (error) {
    await close1951({ server, ctx });
    throw error;
  }
}
async function close1951({ server, ctx }) {
  await ctx.close();
  await new Promise(r => server.close(r));
}
const withBrowser1951 = async work => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try { await work(browser); } finally { await browser.close(); }
};
const opts1951 = (timeout = 240000) => ({ skip: REQUIRE ? false : skip, timeout });

// ① 강조 단추 수와 보조 단추 모양.
test('#657 후속 261202: #1951 1 강조 단추는 하나(주 단추)이고 가운데 보조 단추는 모양이 같다(로그인·로그아웃·기록 0개 × 1440·390·360 × 밤·정원)', opts1951(300000), async () => {
  await withBrowser1951(async browser => {
    for (const state of ['member', 'guest', 'empty']) for (const [width, height] of [[1440, 900], [390, 844], [360, 800]]) for (const theme of ['night', 'garden']) {
      if (state === 'empty' && width === 1440) continue;
      const tag = [state, width, theme].join('-');
      const h = await boot1951(browser, { width, height, theme, member: state !== 'guest', trees: state === 'member' ? [treeOf1951(OVERLAP_MOMENTS1951())] : [] }).catch(error => { error.message = tag + ': ' + error.message; throw error; });
      try {
        const buttons = await h.frame.locator('#orbit').evaluate(el => {
          const alpha = css => { const m = /rgba?\(([^)]+)\)/.exec(css || ''); if (!m) return 0; const p = m[1].split(/[ ,/]+/).filter(Boolean); return p[3] === undefined ? 1 : Number(p[3]); };
          return [...el.shadowRoot.querySelectorAll('.center .home-add-top, .center .actions button.subtleBtn')]
            .filter(b => !b.hidden && b.checkVisibility())
            .map(b => {
              const s = getComputedStyle(b), r = b.getBoundingClientRect();
              return { text: b.textContent.trim(), key: b.dataset.do || '', primary: b.classList.contains('primary-cta'), filled: alpha(s.backgroundColor) >= .5, bg: s.backgroundColor, border: [s.borderTopWidth, s.borderTopStyle, s.borderTopColor].join(' '), radius: s.borderTopLeftRadius, ink: s.color, font: s.fontSize + '/' + s.fontWeight, height: r.height };
            });
        });
        const expectKeys = { member: ['', 'moments', 'community', 'trees'], guest: ['start', 'community', 'guide'], empty: ['new', 'example'] }[state];
        assert.deepEqual(buttons.map(b => b.key).sort(), [...expectKeys].sort(), tag + ' 가운데 단추 구성 ' + JSON.stringify(buttons.map(b => b.text)));
        const filled = buttons.filter(b => b.filled);
        assert.equal(filled.length, 1, tag + ' 채움(강조) 단추는 하나: ' + JSON.stringify(filled.map(b => b.text)));
        assert.equal(buttons.filter(b => b.primary).length, 1, tag + ' 주 단추 표시(primary-cta)는 하나');
        assert.equal(filled[0].primary, true, tag + ' 채움 단추가 주 단추다');
        assert.equal(filled[0].bg, ROSE1951[theme], tag + ' 주 단추는 장미색');
        assert.equal(filled[0].text, state === 'member' ? '＋ 순간 추가' : state === 'guest' ? '＋ 첫 순간 추가' : '첫 순간 추가', tag + ' 주 단추 이름');
        // 보조 단추(주 단추·글 링크 '어떻게 쓰나요' 빼고)는 채움 없는 같은 모양 한 벌이다.
        const secondary = buttons.filter(b => !b.primary && b.key !== 'guide');
        assert.ok(secondary.length >= (state === 'member' ? 3 : 1), tag + ' 보조 단추 수 ' + secondary.length);
        const look = b => JSON.stringify([b.bg, b.border, b.radius, b.ink, b.font, b.height]);
        for (const b of secondary) {
          assert.equal(b.filled, false, tag + ' 보조 단추는 채우지 않는다: ' + b.text);
          assert.equal(look(b), look(secondary[0]), tag + ' 보조 단추 모양이 같다: ' + b.text + ' ≠ ' + secondary[0].text + ' ' + look(b) + ' / ' + look(secondary[0]));
        }
        assert.ok(secondary.every(b => b.height >= 44), tag + ' 보조 단추 높이 44 이상');
        if (state === 'guest') {
          const guide = buttons.find(b => b.key === 'guide');
          assert.equal(guide.filled, false, tag + " '어떻게 쓰나요'는 글 링크라 채우지 않는다");
        }
      } finally { await close1951(h); }
    }
  });
});

// ② 새 소식 '보기'와 위쪽 사진 띠.
const NEWS_SIZES1951 = [[390, 844], [390, 740], [360, 800], [412, 915], [360, 640]];
test("#657 후속 261202: #1951 2 새 소식 '보기'가 위쪽 사진 띠와 겹치지 않는다(390×844·390×740·360×800·412×915·360×640, 로그인·로그아웃, 움직임 켬)", opts1951(300000), async () => {
  await withBrowser1951(async browser => {
    for (const member of [true, false]) for (const [width, height] of NEWS_SIZES1951) {
      const tag = (member ? '로그인 ' : '로그아웃 ') + width + '×' + height;
      const h = await boot1951(browser, { width, height, member, trees: member ? [treeOf1951(OVERLAP_MOMENTS1951())] : [], updates: true, motion: true });
      try {
        const sample = () => h.page.evaluate(() => {
          const f = document.getElementById('view'), fr = f.getBoundingClientRect(), root = f.contentDocument.getElementById('orbit').shadowRoot;
          const box = e => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
          const shift = r => ({ l: r.l + fr.left, t: r.t + fr.top, r: r.r + fr.left, b: r.b + fr.top });
          const view = document.getElementById('updates-view');
          const strip = [...root.querySelectorAll('.card')].filter(c => {
            const s = getComputedStyle(c);
            return s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > .01 && !c.classList.contains('off');
          }).map(c => shift(box(c)));
          const others = [
            ...[...document.querySelectorAll('.app-header a, .app-header button')].filter(e => e.getBoundingClientRect().width > 0).map(e => ({ name: 'header ' + (e.id || e.textContent.trim().slice(0, 8)), ...box(e) })),
            ...[...root.querySelectorAll('.home-count, .center .actions button, .center .home-add-top')].filter(e => e.getBoundingClientRect().width > 0).map(e => ({ name: 'frame ' + (e.className || e.dataset.do || e.tagName).toString().slice(0, 20), ...shift(box(e)) }))
          ];
          return { view: box(view), shown: !document.getElementById('updates-card').hidden && view.checkVisibility(), strip, others, viewport: { w: innerWidth, h: innerHeight } };
        });
        const overlap = (a, b) => Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t)) * Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l));
        let maxStrip = 0, seen = 0, stripFirst = null;
        for (let i = 0; i < 4; i++) {
          const s = await sample();
          assert.equal(s.shown, true, tag + " '보기' 단추가 보인다");
          assert.ok(s.view.l >= 0 && s.view.t >= 0 && s.view.r <= s.viewport.w && s.view.b <= s.viewport.h, tag + " '보기'가 화면 안에 있다 " + JSON.stringify(s.view));
          for (const c of s.strip) maxStrip = Math.max(maxStrip, overlap(c, s.view));
          seen = Math.max(seen, s.strip.length);
          for (const o of s.others) assert.equal(overlap(o, s.view), 0, tag + " '보기'가 " + o.name + '와 겹친다');
          stripFirst ??= s.strip;
          await h.page.waitForTimeout(450);
        }
        assert.equal(maxStrip, 0, tag + " '보기'와 사진 띠 겹침 넓이 0(보이는 띠 카드 최대 " + seen + '장)');
        // 사진 띠는 '보기' 때문에 줄이지 않는다 — 새 소식 카드를 숨겨도 띠 카드 수·자리가 그대로다(움직임 끈 같은 화면에서 비교).
        await h.page.emulateMedia({ reducedMotion: 'reduce' });
        await h.page.waitForTimeout(300);
        const withNotice = await sample();
        await h.page.evaluate(() => { document.getElementById('updates-card').hidden = true; });
        await h.page.waitForTimeout(300);
        const without = await sample();
        assert.equal(withNotice.strip.length, without.strip.length, tag + " '보기' 때문에 사진 띠 카드 수가 달라지지 않는다");
        withNotice.strip.forEach((c, i) => {
          for (const k of ['l', 't', 'r', 'b']) assert.ok(Math.abs(c[k] - without.strip[i][k]) <= .5, tag + ' 사진 띠 카드 ' + i + ' ' + k + ' 가 달라졌다');
        });
        if (member && height <= 740) {
          await h.page.emulateMedia({ reducedMotion: 'no-preference' });
          await h.page.evaluate(async () => {
            const theme = document.getElementById('theme-toggle');
            const added = theme.cloneNode(false);
            added.id = 'extra-header-button';
            added.classList.add('lt-assist-toggle');
            added.textContent = 'C';
            added.setAttribute('aria-label', '추가 단추');
            theme.after(added);
            document.getElementById('updates-card').hidden = false;
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          });
          const expanded = await sample();
          assert.ok(expanded.shown && expanded.view.l >= 0 && expanded.view.r <= width && expanded.view.t >= 0 && expanded.view.b <= height, tag + ' 오른쪽 단추가 하나 늘어도 보기가 화면 안에 있다');
          assert.ok(expanded.others.some(o => o.name === 'header extra-header-button' && o.r - o.l >= 44), tag + ' 늘어난 단추의 누름 폭 44px');
          for (const o of [...expanded.others, ...expanded.strip]) assert.equal(overlap(o, expanded.view), 0, tag + ' 오른쪽 단추가 하나 늘어도 보기가 겹치지 않는다: ' + (o.name || '사진 띠') + ' ' + JSON.stringify({ view: expanded.view, other: o }));
        }
        if (member && width === 390 && height === 844) {
          await h.page.evaluate(() => { document.getElementById('updates-card').hidden = false; });
          const notice = h.page.locator('#updates-view');
          await notice.waitFor();
          await h.page.locator('#assist-toggle').click();
          await h.page.locator('#assist-panel:not([hidden])').waitFor();
          assert.equal(await notice.isVisible(), false, tag + " 도우미 판이 열리면 새 소식이 판의 단추를 덮지 않는다");
          await h.page.locator('.lt-assist-close').click();
          await notice.waitFor();
        }
      } finally { await close1951(h); }
    }
  });
});

// ③ 카드가 자기 순간을 연다.
test('#657 후속 261202: #1951 3 떠 있는 카드는 제목이 같거나 겹치는 순간이 있어도 자기 순간을 연다(1440)', opts1951(240000), async () => {
  await withBrowser1951(async browser => {
    const h = await boot1951(browser, { width: 1440, height: 900, trees: [treeOf1951(OVERLAP_MOMENTS1951())] });
    try {
      const cards = await h.frame.locator('#orbit').evaluate(el => [...el.shadowRoot.querySelectorAll('.card.mine')].map((c, i) => ({ i, label: c.querySelector('.caption span')?.textContent || '', moment: /[?&]m=([^&"]+)/.exec(c.querySelector('img')?.getAttribute('src') || '')?.[1] || '' })));
      assert.equal(cards.length, 8, '내 카드 여덟 장이 떠 있다: ' + JSON.stringify(cards));
      const frameBox = await h.page.locator('#view').boundingBox();
      // 카드 창을 열고 닫는 동안 궤도 그림이 다시 그려지며 카드가 크게 움직인다 — 그 사이에 누르면 재 두었던 자리에서 옆 카드가 눌린다(#1951).
      // 누르기 전에 카드 자리를 두 번(100ms 간격) 재어 같아질 때까지 기다린다(최대 8초).
      // 궤도가 캔버스에 그려지는 동안에는 제품의 시험 갈고리(canvasSettled)로 그림이 끝났는지도 함께 본다.
      const orbitSnap = () => h.frame.locator('#orbit').evaluate(el => ({
        canvas: !!el.ownerDocument.querySelector('.world.lt-canvas'),
        settled: !!el.ownerDocument.defaultView.__LT_ORBIT_TEST__?.canvasSettled(),
        rects: [...el.shadowRoot.querySelectorAll('.card.mine')].map(c => { const r = c.querySelector('.surface').getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; })
      }));
      const sameRects = (a, b) => a.length === b.length && a.every((r, i) => ['l', 't', 'w', 'h'].every(k => Math.abs(r[k] - b[i][k]) <= .5));
      // 카드가 멈춘 뒤에 잰다. 프레임 두 번 간격으로 재어 같으면 그 자리에서 끝내고, 눌러서 그림이 바뀐
      // 뒤처럼 자리가 달라졌을 때만 다시 기다린다. 기다림은 한 번에 묶는다(#1961: 카드마다 8초씩 기다려
      // 시험 시간이 늘었다) — 오래 걸려도 전체 3초까지만 기다리고, 그 뒤에는 그 순간 잰 자리를 쓴다.
      const nextFrames = () => h.frame.locator('#orbit').evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
      const waitOrbitSettled = async () => {
        let snap = await orbitSnap();
        const until = Date.now() + 3000;
        while (Date.now() < until) {
          await nextFrames();
          const next = await orbitSnap();
          if (sameRects(snap.rects, next.rects) && (next.settled || !next.canvas)) return;
          snap = next;
        }
      };
      const opened = [];
      let real = 0;
      for (const card of cards) {
        await waitOrbitSettled();
        const point = await h.frame.locator('#orbit').evaluate((el, i) => {
          const root = el.shadowRoot, node = [...root.querySelectorAll('.card.mine')][i], r = node.querySelector('.surface').getBoundingClientRect();
          // 궤도가 캔버스에 그려지는 동안에는 카드가 캔버스 밑에 있어(pointer-events도 없다) elementsFromPoint 로 카드를 찾을 수 없다 — 그때는 그 순간 잰 자리에서 위에 겹친 다른 카드가 없는 점을 고른다.
          const onCanvas = !!el.ownerDocument.querySelector('.world.lt-canvas');
          const above = onCanvas ? [...root.querySelectorAll('.card.mine')].filter(c => c !== node && Number(c.style.zIndex) >= Number(node.style.zIndex)) : [];
          const free = (x, y) => !above.some(c => { const o = c.querySelector('.surface').getBoundingClientRect(); return x >= o.left && x <= o.right && y >= o.top && y <= o.bottom; });
          for (let a = 1; a <= 7; a++) for (let b = 1; b <= 7; b++) {
            const x = r.left + r.width * a / 8, y = r.top + r.height * b / 8;
            if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
            // 그 자리에서 정말 이 카드가 맨 위에 있어야 한다 — 가운데 최근 순간 카드처럼 카드 위에 얹힌 요소가 있으면 그 요소가 눌린다.
            if (onCanvas ? free(x, y) : root.elementsFromPoint(x, y)[0]?.closest?.('.card') === node) return { x, y };
          }
          return null;
        }, card.i);
        // 떠 있는 카드는 돌고 있어 화면 밖에 있는 것도 있다. 화면 안에서 맨 위에 보이면 실제 마우스로, 아니면 같은 카드 표면에 클릭을 보낸다.
        if (point) {
          real++;
          await h.page.mouse.click(frameBox.x + point.x, frameBox.y + point.y);
        } else {
          await h.frame.locator('#orbit').evaluate((el, i) => [...el.shadowRoot.querySelectorAll('.card.mine')][i].querySelector('.surface').click(), card.i);
        }
        await h.frame.locator('#mediaViewerHome.open').waitFor({ timeout: 5000 });
        const shown = await h.frame.locator('#mediaViewerHome').evaluate(el => ({ title: el.querySelector('#mediaTitleHome')?.textContent || '', body: el.querySelector('#mediaBodyHome')?.textContent || '' }));
        opened.push({ card: card.moment, label: card.label, ...shown });
        assert.equal(shown.body, card.moment + ' 순간의 한마디', '카드 "' + card.label + '"(' + card.moment + ')가 다른 순간을 열었다: ' + JSON.stringify(shown));
        assert.equal(shown.title, card.label, '창 제목이 카드 제목과 같다: ' + card.moment);
        await h.frame.locator('#mediaCloseHome').click();
        await h.frame.locator('#mediaViewerHome.open').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
      }
      assert.ok(real >= 2, '실제 마우스로 누른 카드가 둘 이상이다: ' + real);
      const names = new Set(opened.map(o => o.label));
      assert.ok(names.has('봄') && names.has('봄 소풍') && names.has('다시 봄') && opened.filter(o => o.label === '같은 제목').length === 2, '겹치는 제목 카드를 모두 눌러 보았다: ' + JSON.stringify(opened.map(o => o.card)));
    } finally { await close1951(h); }
  });
});

// ④ 저장해도 다시 뜨지 않는다.
test("#657 후속 261202: #1951 4 '사라진 영상'이 카드 후보에 있어도 저장 알림마다 첫 화면이 다시 뜨지 않고, 정말 달라질 때만 한 번 다시 뜬다(1440)", opts1951(240000), async () => {
  await withBrowser1951(async browser => {
    const newest = moment1951('m-gone', '사라진 영상 순간', 29, { url: 'https://www.youtube.com/watch?v=' + GONE_ID1951, mediaMetadata: undefined });
    const moments = [newest, ...OVERLAP_MOMENTS1951().slice(0, 4)];
    const h = await boot1951(browser, { width: 1440, height: 900, trees: [treeOf1951(moments)], gone: [GONE_ID1951] });
    try {
      const labels = await h.frame.locator('#orbit').evaluate(el => [...el.shadowRoot.querySelectorAll('.card.mine .caption span')].map(e => e.textContent));
      assert.ok(labels.length >= 3 && !labels.some(t => t.includes('사라진 영상')), '처음 그린 카드에는 사라진 영상이 없다: ' + JSON.stringify(labels));
      const recent = () => h.frame.locator('#orbit').evaluate(el => el.shadowRoot.querySelector('.recent-card')?.textContent || '');
      assert.ok(!(await recent()).includes('사라진 영상'), '가운데 최근 순간 카드는 사라진 영상이 아니다');
      await h.page.evaluate(() => {
        const f = document.getElementById('view');
        window.__lt1951loads = 0;
        f.addEventListener('load', () => { window.__lt1951loads++; });
        f.contentWindow.__lt1951mark = 'same-document';
      });
      for (let n = 1; n <= 3; n++) {
        await h.page.evaluate(() => document.getElementById('view').contentWindow.postMessage({ type: 'lt41-trees-saved' }, location.origin));
        await h.page.waitForTimeout(1500);
        const state = await h.page.evaluate(() => ({ loads: window.__lt1951loads, mark: document.getElementById('view').contentWindow.__lt1951mark }));
        assert.deepEqual(state, { loads: 0, mark: 'same-document' }, '저장 알림 ' + n + '번째에 첫 화면이 다시 뜨지 않는다');
      }
      assert.ok(!(await recent()).includes('사라진 영상'), '저장 알림 뒤에도 가운데 최근 순간 카드는 사라진 영상이 아니다');
      // 대조: 카드 구성이 정말 달라지면(사진 순간이 늘면) 기록이 늦게 온 경우처럼 한 번은 다시 뜬다 — 다시 뜨기를 아예 막지 않았다.
      await h.page.evaluate(({ extra }) => {
        const trees = window.LT41.trees.map(t => ({ ...t, moments: [...t.moments, extra] }));
        window.LT41.trees = trees;
        document.getElementById('view').contentWindow.postMessage({ type: 'lt41-trees-saved' }, location.origin);
      }, { extra: { ...moment1951('m-added', '새로 저장한 순간', 30), parentId: 'm-spring' } });
      await h.page.waitForFunction(() => window.__lt1951loads >= 1, null, { timeout: 8000 });
      assert.equal(await h.page.evaluate(() => window.__lt1951loads), 1, '카드 구성이 달라지면 정확히 한 번 다시 뜬다');
    } finally { await close1951(h); }
  });
});
