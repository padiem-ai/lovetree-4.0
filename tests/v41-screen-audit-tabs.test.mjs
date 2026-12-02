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
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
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
      const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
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
        const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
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
        const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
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
          ['track32-bookshelf.html', '아직 책장이 비어 있어요.', '＋ 새 트리'],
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
      const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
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
