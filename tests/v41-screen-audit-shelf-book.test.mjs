// 서재·책·목록 겹침과 도구 줄 계산값
// #1961: v41-screen-audit.test.mjs 를 주제별로 나눈 파일이다 — 시험 본문·단정·기준값은 그대로다.

import { test, assert, existsSync, mkdirSync, readFileSync, writeFileSync, join, fileURLToPath, serve, auditPage, failuresOf, roleStyleFn, assertRolePair, assertOutlinePair, createTree, addMoment, observeFrameMatrix, observationTree, observationRoutes, EventEmitter, listenOnSafePort, openHeaderSettings, clickToolbarTreeChoice, treeChoiceExpanded, treeChoiceFocused, chromium, skip, REQUIRE, SCREEN_AUDIT_CAPTURE_DIR, screenAuditCapture, relL, pairContrast, KNOWN, MINE_POSTS, COMMUNITY_CARDS, knownHit, THUMB, VIDEO_TITLE, tree, shareHost, homeHost, graphHost, raiseToast, lowerToast, firstTree, twoMomentTree, fiveMomentTree, graphTree, thumbTree, frameOf, frameUrls, readyFrame, headerEdges, fakeServer } from './helpers/screen-audit-fixtures.mjs';


// #972: 눈검사에서 찾은 다섯 가지를 화면의 실제 위치와 크기로 검사한다.
test('#972 서재·책 상세·둘러보기·새 소식 화면 치수', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(`화면 시험을 건너뛸 수 없다: ${skip}`);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  try {
    for (const theme of ['night', 'garden']) for (const [width, height] of [[390, 844], [1440, 900], [2560, 1440]]) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
      try {
        await ctx.addInitScript((value) => localStorage.setItem('lt41.theme', value), theme);
        // #1366: 이 시험은 선반 그리드의 치수를 지킨다. 회전 기본 변경과 무관하게 선반으로 고정한다.
        await ctx.addInitScript(() => localStorage.setItem('lt41.shelfView', 'shelf'));
        const groups = ['BTS', 'Hearts2Hearts', 'RIIZE'].map(value => ({ value, count: 2 }));
        await ctx.route('**/api/community/**', route => {
          const body = route.request().url().includes('/shares')
            ? { items: [], nextCursor: null, totalVisible: 0, groups, groupsAll: groups }
            : { items: [] };
          return route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
        });
        const page = await ctx.newPage();
        await page.goto(`${base}/v41/#shelf`);
        await page.waitForFunction(() => document.querySelector('#view')?.contentDocument?.querySelector('.book-card')?.getBoundingClientRect().width > 0);
        const shelf = await page.frameLocator('#view').locator('.shelf-screen').evaluate(async el => {
          // 레일 크기 재계산과 책의 이동 효과가 끝난 실제 배치에서 측정한다.
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          await Promise.allSettled(el.getAnimations({ subtree: true })
            .filter(a => Number.isFinite(a.effect.getComputedTiming().endTime))
            .map(a => a.finished));
          const rect = sel => el.querySelector(sel).getBoundingClientRect();
          const s = rect('.shelf-viewport'), c = rect('.shelf-controls'), h = rect('.resume-strip');
          const card = rect('.book-card'), cover = rect('.book-cover'), rail = rect('.shelf-rail'), base = rect('.shelf-base'), reflect = rect('.book-reflect'), name = rect('.book-card-meta-title');
          const bar = document.querySelector('.lt-screen-toolbar')?.getBoundingClientRect();
          return { count: el.querySelectorAll('.book-card').length, upper: c.top - h.bottom, lower: s.top - c.bottom,
            barGap: bar ? Math.round(h.top - bar.bottom) : null,
            innerGap: cover.top - s.top,
            barHidden: base.width===0 && base.height===0, reflectBelow: reflect.top>=cover.bottom-1, nameBelow: name.top>=reflect.bottom-1, firstLeft: card.left - rail.left,
            arrows: [...el.querySelectorAll('.shelf-arrow')].filter(n => !n.hidden).length,
            overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
        });
        assert.equal(shelf.count, 1);
        assert.ok(shelf.upper >= 0 && shelf.upper <= 48, `${theme}/${width}: 펼쳐 보기 아래 여백 ${shelf.upper}px`);
        assert.ok(shelf.lower >= 0 && shelf.lower <= 24, `${theme}/${width}: 검색 아래 여백 ${shelf.lower}px`);
        assert.ok(shelf.barGap !== null && shelf.barGap >= 0 && shelf.barGap <= 24, `${theme}/${width}: 이어 보기 띠는 도구 줄 아래에 붙는다(${shelf.barGap}px)`);
        assert.ok(shelf.innerGap >= 0 && shelf.innerGap <= 65, `${theme}/${width}: 책장 안 표지 위 여백 ${shelf.innerGap}px`);
        assert.equal(shelf.barHidden,true,`${theme}/${width}: 선반 막대 없음`);
        assert.ok(shelf.reflectBelow&&shelf.nameBelow,`${theme}/${width}: 반사와 이름은 표지 아래`);
        assert.ok(Math.abs(shelf.firstLeft) <= 4, `${theme}/${width}: 첫 책 왼쪽 오차 ${shelf.firstLeft}px`);
        assert.equal(shelf.arrows, 0, `${theme}/${width}: 한 권이면 화살표 숨김`);
        assert.ok(shelf.overflow <= 1, `${theme}/${width}: 서재 가로 넘침 ${shelf.overflow}px`);

        await page.goto(`${base}/v41/#book`);
        await page.waitForFunction(() => document.querySelector('#view')?.contentWindow?.__TRACK59__?.pageSteps?.().length > 0);
        const frame = page.frames().find(f => f.url().includes('track59-sketchbook'));
        await frame.waitForSelector('.moment[data-moment]');
        await frame.evaluate(() => {
          const card = [...document.querySelectorAll('.moment[data-moment]')].find(el => el.getBoundingClientRect().width > 0);
          showDetail(card.dataset.moment);
        });
        await frame.waitForSelector('#detailSide:not([hidden])');
        const meta = await frame.locator('#detailSide').evaluate(el => ({
          lines: [...el.querySelectorAll('.detail-kicker')].map(n => n.textContent.trim()),
          close: el.querySelector('[data-detail-close]').getBoundingClientRect().height
        }));
        assert.equal(meta.lines.length, 1, `${theme}/${width}: 상세 메타 줄 수`);
        assert.match(meta.lines[0], /사진 · 2026\. 01\. 01 · 끌림/);
        assert.ok(meta.close > 0, '상세 닫기 단추가 남는다');

        if (width === 390 || width === 2560) {
          await page.goto(`${base}/v41/#shelf`);
          await page.waitForFunction(() => typeof document.querySelector('#community-menu')?.onclick === 'function');
          await page.evaluate(() => document.getElementById('community-menu').click());
          await page.waitForSelector('#community-panel[open] .community-favorites-toggle');
          // 테마·글꼴·패널 배치가 끝난 뒤에 잼다 — 자리를 잡는 동안 재면 정렬이 1px 넘게 어긋난다(#1961).
          // 자리를 두 번 재어(프레임 두 번 간격) 같아질 때까지 기다린다(최대 3초).
          await page.evaluate(async () => {
            const rects = () => [...document.querySelectorAll('.community-top-row,#community-popular-stages,#community-panel .panel-heading,.community-results,.community-tabs button,.community-search-toggle,.community-sort-trigger,.community-favorites-toggle')]
              .map(el => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(v => Math.round(v * 10) / 10); });
            const same = (a, b) => a.length === b.length && a.every((r, i) => r.every((v, k) => Math.abs(v - b[i][k]) <= .5));
            const settle = (async () => {
              await document.fonts.ready;
              await Promise.allSettled(document.getAnimations().filter(a => Number.isFinite(a.effect?.getComputedTiming().endTime)).map(a => a.finished));
              let prev = rects();
              for (let n = 0; n < 20; n++) {
                await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
                const next = rects();
                if (same(prev, next)) return;
                prev = next;
              }
            })();
            await Promise.race([settle, new Promise(done => setTimeout(done, 3000))]);
          });
          const discover=await page.evaluate(screenWidth=>{
            const rect=sel=>document.querySelector(sel).getBoundingClientRect();
            const row=rect('.community-top-row'),popular=rect('#community-popular-stages');
            const head=rect('#community-panel .panel-heading'),list=rect('.community-results');
            // #2543 보충: 휴대폰에서는 탭 단추 대신 접은 단추 하나가 보인다.
            const controls=[...document.querySelectorAll('.community-tabs button,.community-mobile-tabs-button,.community-search-toggle,.community-sort-trigger,.community-favorites-toggle')].filter(el=>el.getClientRects().length).map(el=>el.getBoundingClientRect());
            const alignment=document.querySelector('#community-popular-stages').hidden?0:
              Math.max(...(screenWidth===390?[row,list]:[row,head,list]).flatMap(r=>[Math.abs(popular.left-r.left),Math.abs(popular.width-r.width)]));
            return {clip:Math.max(0,...controls.map(r=>r.right-innerWidth)),overlap:Math.max(0,...controls.slice(1).map((r,i)=>controls[i].right-r.left)),
              height:Math.min(...controls.map(r=>r.height)),alignment,rail:!!document.querySelector('.community-group-rail')};
          },width);
          assert.equal(discover.clip,0);
          assert.equal(discover.overlap,0);
          assert.ok(discover.height>=44);
          assert.equal(discover.rail,false);
          assert.ok(discover.alignment<=1,theme+'/'+width+': 인기 무대 제목·도구·목록 정렬');
        }

        if (width !== 390) {
          await page.goto(`${base}/v41/#shelf`);
          await page.waitForFunction(() => typeof document.querySelector('#updates-link')?.onclick === 'function');
          await page.evaluate(() => document.querySelector('#updates-link').click());
          await page.waitForSelector('#updates-panel[open] .updates-version');
          const updates = await page.evaluate(() => {
            const head = document.querySelector('#updates-panel .panel-heading').getBoundingClientRect();
            const cards = [...document.querySelectorAll('#updates-panel .updates-version')].map(el => el.getBoundingClientRect());
            return { count: cards.length, maxWidth: Math.max(...cards.map(r => r.width)),
              alignment: Math.max(...cards.map(r => Math.abs(r.left - head.left))) };
          });
          assert.ok(updates.count > 0);
          assert.ok(updates.maxWidth <= 960 && updates.maxWidth >= 900, `${theme}/${width}: 새 소식 카드 폭 ${updates.maxWidth}px`);
          assert.ok(updates.alignment <= 1, `${theme}/${width}: 새 소식 제목과 카드 정렬`);
        }
      } finally { await ctx.close(); }
    }
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});


// #1094 후속: 390 서재 목록 첫 화면(스크롤 전)에서 화면에 붙은 아래 링크 줄이
// '책 속의 트리' 상자 위에 포개지지 않는다(겹침 넓이 0, 상자는 끝까지 보인다).
test('#1094 390 목록 첫 화면 아래 링크 × 책 속의 트리 겹침 0', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  const input = (title, date) => ({ subject: '겹침 시험', title, note: '화면 확인용 가짜 기록', emotion: '설렘', date, url: '' });
  let tree = createTree(input('겹침 시험 책', '2026-11-22'), '2026-11-22T00:00:00.000Z');
  tree = addMoment(tree, input('둘째 순간', '2026-11-21'), tree.moments[0].id, '2026-11-21T00:00:00.000Z');
  const workspace = { revision: 1, state: { version: 1, trees: [tree], prefs: { bookDisplay: 'list' } }, subject: 'visual-audit-fake', writeSubjectBound: true, savedAt: '2026-11-22T00:00:00.000Z' };
  try {
    for (const theme of ['night', 'garden']) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 390, height: 900 }, reducedMotion: 'reduce' });
      try {
        await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); localStorage.setItem('lt41.updatesCardDay', 'audit'); } catch {} }, theme);
        await ctx.route('**/*', (route) => {
          const u = new URL(route.request().url());
          if (u.origin !== base) return u.hostname === 'i.ytimg.com' || u.hostname === 'audit.invalid' ? THUMB(route) : route.abort();
          if (u.pathname === '/api/workspace') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) });
          if (u.pathname === '/api/account') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, email: 'audit@example.invalid', subject: 'visual-audit-fake' }) });
          if (u.pathname.startsWith('/api/')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' });
          return route.continue();
        });
        const page = await ctx.newPage();
        await page.goto(base + '/v41/?account=1', { waitUntil: 'domcontentloaded' });
        await page.goto(base + '/v41/?account=1#my/shelf', { waitUntil: 'load' });
        await page.waitForFunction(() => window.LT41?.trees?.length === 1 && !document.querySelector('#account-avatar')?.hidden, null, { timeout: 20000 });
        await page.waitForTimeout(1200);
        const frame = page.frames().find((f) => /track32-bookshelf/.test(f.url()));
        assert.ok(frame, '책장 화면이 열린다');
        await frame.waitForSelector('.book-card', { timeout: 10000 });
        await frame.evaluate(() => localStorage.setItem('lt41.bookDisplay', 'list'));
        await frame.locator('.book-card').first().click();
        await frame.waitForFunction(() => document.querySelector('#readerScreen')?.classList.contains('active'));
        await frame.locator('.info-rule').waitFor();
        await page.waitForTimeout(700);
        const m = await page.evaluate(() => {
          const f = document.getElementById('view'), fr = f.getBoundingClientRect(), d = f.contentDocument;
          const links = document.querySelector('.home-links'), ls = getComputedStyle(links), lr = links.getBoundingClientRect();
          const linksShown = ls.display !== 'none' && ls.visibility !== 'hidden' && lr.width > 0 && lr.height > 0;
          const box = d.querySelector('.info-rule'), br = box.getBoundingClientRect();
          const screen = d.querySelector('#readerScreen'), sr = screen.getBoundingClientRect();
          const clip = { left: Math.max(fr.left, fr.left + sr.left), right: Math.min(fr.right, fr.left + sr.right), top: Math.max(fr.top, fr.top + sr.top), bottom: Math.min(fr.bottom, fr.top + sr.bottom) };
          const shown = { left: Math.max(fr.left + br.left, clip.left), right: Math.min(fr.left + br.right, clip.right), top: Math.max(fr.top + br.top, clip.top), bottom: Math.min(fr.top + br.bottom, clip.bottom) };
          const overlap = linksShown
            ? Math.max(0, Math.min(lr.right, shown.right) - Math.max(lr.left, shown.left)) * Math.max(0, Math.min(lr.bottom, shown.bottom) - Math.max(lr.top, shown.top))
            : 0;
          return {
            text: box.textContent.trim(), scrollTop: screen.scrollTop, linksDisplay: ls.display,
            box: { x: Math.round(fr.left + br.left), y: Math.round(fr.top + br.top), width: Math.round(br.width), height: Math.round(br.height) },
            visible: { width: Math.round(Math.max(0, shown.right - shown.left)), height: Math.round(Math.max(0, shown.bottom - shown.top)), bottom: Math.round(shown.bottom) },
            viewportHeight: innerHeight, overlap: Math.round(overlap)
          };
        });
        console.log('#1094 list', theme, JSON.stringify(m));
        assert.match(m.text, /책 속의 트리/, theme + ': ' + m.text);
        assert.equal(m.scrollTop, 0, theme + ': 스크롤 전 첫 화면에서 잰다');
        assert.equal(m.overlap, 0, theme + ': 아래 링크 × 책 속의 트리 겹침 넓이 0 — ' + JSON.stringify(m));
        assert.equal(m.visible.width, m.box.width, theme + ': 트리 상자 가로가 잘리지 않는다 — ' + JSON.stringify(m));
        assert.equal(m.visible.height, m.box.height, theme + ': 트리 상자 세로가 잘리지 않는다 — ' + JSON.stringify(m));
        assert.ok(m.visible.bottom <= m.viewportHeight, theme + ': 트리 상자가 화면 안에 있다 — ' + JSON.stringify(m));
        assert.equal(m.linksDisplay, 'none', theme + ': 390 서재에서는 바닥 링크 줄이 내용 위에 뜨지 않는다 — ' + JSON.stringify(m));
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); await new Promise((r) => server.close(r)); }
});


// #1093: 40권 선반에서 화면에 붙은 바닥 링크가 어떤 책도 덮지 않는다(겹침 넓이 0).
test('#1093 선반 40권 아래 링크와 책 겹침 0', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  const trees = Array.from({ length: 40 }, (_, i) => createTree({ subject: '겹침 시험', title: '책 ' + i, note: '가짜 기록', emotion: '설렘', date: '2026-11-22', url: '' }, '2026-11-22T00:00:00.000Z'));
  try {
    for (const width of [1440, 390]) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
      try {
        await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [] }) }));
        await ctx.route('**/api/community/shares**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [], groups: [] }) }));
        await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees, prefs: { shelfView: 'shelf' } }, subject: 'visual-audit-fake', writeSubjectBound: true, savedAt: '2026-11-22T00:00:00.000Z' }) }));
        const page = await ctx.newPage();
        await page.goto(base + '/v41/?account=1#my/shelf', { waitUntil: 'load' });
        await page.waitForFunction(() => window.LT41?.trees?.length === 40, null, { timeout: 20000 });
        const frame = await (await page.locator('#view').elementHandle()).contentFrame();
        await frame.waitForSelector('.book-card', { timeout: 10000 });
        await page.waitForTimeout(500);
        const m = await page.evaluate(() => {
          const links = document.querySelector('.home-links');
          const ls = getComputedStyle(links);
          const f = document.getElementById('view'), fr = f.getBoundingClientRect(), d = f.contentDocument;
          const lr = links.getBoundingClientRect();
          let overlap = 0, cards = 0;
          for (const card of d.querySelectorAll('#shelfRail .book-card')) {
            const r = card.getBoundingClientRect();
            if (r.width < 1 || r.height < 1) continue;
            cards++;
            if (ls.display !== 'none' && lr.width > 0 && lr.height > 0) {
              overlap += Math.max(0, Math.min(lr.right, fr.left + r.right) - Math.max(lr.left, fr.left + r.left))
                * Math.max(0, Math.min(lr.bottom, fr.top + r.bottom) - Math.max(lr.top, fr.top + r.top));
            }
          }
          return { cards, linksDisplay: ls.display, overlap: Math.round(overlap), view: d.getElementById('shelfViewport')?.dataset.shelfView };
        });
        console.log('#1093 links', width, JSON.stringify(m));
        assert.equal(m.view, 'shelf', width + ': 선반 보기다');
        assert.equal(m.cards, 40, width + ': 책 40권이 모두 그려진다');
        assert.equal(m.overlap, 0, width + ': 바닥 링크와 책 겹침 넓이 0 — ' + JSON.stringify(m));
        assert.equal(m.linksDisplay, 'none', width + ': 서재에서 바닥 링크 줄이 내용 위에 뜨지 않는다');
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); await new Promise((r) => server.close(r)); }
});

test('#1091: 서재·책·보드 화면 도구 줄의 계산값이 같고 390 머리줄은 한 줄이다', { skip: !!skip, timeout: 180000 }, async () => {
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const files = { book: 'track59-sketchbook.html', board: 'track58-pinboard.html', shelf: 'track32-bookshelf.html' };
  const content = { book: '.stage', board: '.boardFrame', shelf: '.shelf-screen' };
  try {
    const measure = async (screen, width, theme) => {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: 900 } });
      await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
      const page = await ctx.newPage();
      await page.goto(`${base}/v41/views/${files[screen]}`, { waitUntil: 'load' });
      await page.waitForSelector('.lt-screen-toolbar', { timeout: 15000 });
      const value = await page.evaluate((name) => {
        const bar = document.querySelector('.lt-screen-toolbar');
        // 제목 선택과 새 트리는 고유 단추이므로 공통 도구 단추의 기본 규격을 별도로 실측한다.
        const button = document.createElement('button');
        bar.querySelector('.lt-toolbar-tools').append(button);
        const barStyle = getComputedStyle(bar);
        const buttonStyle = getComputedStyle(button);
        const body = document.querySelector(name === 'book' ? '.stage' : name === 'board' ? '.boardFrame' : '.shelf-screen');
        return {
          height: barStyle.height,
          background: barStyle.backgroundColor,
          buttonHeight: buttonStyle.height,
          fontSize: buttonStyle.fontSize,
          shelfBack: !!document.getElementById('shelfBackBtn'),
          covered: !!body && bar.getBoundingClientRect().bottom > body.getBoundingClientRect().top
        };
      }, screen);
      await ctx.close();
      return value;
    };
    for (const [width, theme] of [[1440, 'night'], [1440, 'garden'], [390, 'night'], [390, 'garden']]) {
      const values = {};
      for (const screen of ['book', 'board', 'shelf']) values[screen] = await measure(screen, width, theme);
      assert.deepEqual({ ...values.book, shelfBack: undefined }, { ...values.board, shelfBack: undefined }, `${width}·${theme}에서 책·보드 줄 계산값이 다르다`);
      assert.deepEqual({ ...values.book, shelfBack: undefined }, { ...values.shelf, shelfBack: undefined }, `${width}·${theme}에서 책·서재 줄 계산값이 다르다`);
      for (const [screen, value] of Object.entries(values)) {
        assert.equal(value.height, width === 390 ? '48px' : '52px');
        assert.equal(value.buttonHeight, '36px');
        assert.equal(value.shelfBack, false, '공통 줄에 중복 서재 단추 없음');
        assert.equal(value.covered, false, '화면 본문이 도구 줄에 가려졌다');
      }
    }
    // #1093: 390에서 셸 머리줄이 두 줄로 접히지 않고 62px 한 줄이다.
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    await page.goto(base + '/v41/', { waitUntil: 'load' });
    const headerHeight = await page.evaluate(() => getComputedStyle(document.querySelector('.app-header')).height);
    await ctx.close();
    assert.ok(parseFloat(headerHeight) <= 62, '390 머리줄이 한 줄(62px 이하)이 아니다: ' + headerHeight);
  } finally {
    await browser.close();
    await new Promise((ok) => server.close(ok));
  }
});

// #2047(4차): 서재의 도구 줄 — 도구 줄 모듈(screen-toolbar.mjs)이 늦게 돌아도 첫 그림이 마지막 모양이다.
// 예전에는 줄이 모듈이 돈 뒤에야 생기며 본문이 56px 내려갔다 올라오고, 위쪽 띠(.topbar)도 문서를 다 읽은 뒤에야 걷혀 본문이 또 움직였으며,
// 검색·진열 방식 단추가 본문 줄에서 줄 안으로 옮겨졌다(1440 서재 CLS 0.11, 390은 0.19). 모듈 응답을 붙잡고 '모듈이 돌기 전'과 '돈 뒤'의 자리를 견준다.
test('#2047 서재: 도구 줄 모듈이 늦게 돌아도 본문·도구의 자리가 처음부터 마지막과 같다(1440·390)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(`화면 시험을 건너뛸 수 없다: ${skip}`);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  const snapshot = () => {
    const box = (selector) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      if (!r.width && !r.height) return 'hidden';
      return { x: Math.round(r.x * 10) / 10, y: Math.round(r.y * 10) / 10, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 };
    };
    return {
      boxes: {
        toolbar: box('.lt-screen-toolbar'), page: box('main.page'), controls: box('.shelf-controls'), viewport: box('#shelfViewport'),
        search: box('.search'), view: box('#shelf-view-inline'), add: box('#shelfNewTree'), more: box('.lt-toolbar-more'), topbar: box('.app > .topbar')
      },
      searchIn: document.getElementById('searchInput')?.closest('.search')?.parentElement?.className.split(' ')[0] || ''
    };
  };
  try {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
      try {
        await ctx.addInitScript(() => { localStorage.setItem('lt41.theme', 'night'); localStorage.setItem('lt41.shelfView', 'shelf'); });
        const groups = ['BTS'].map((value) => ({ value, count: 2 }));
        await ctx.route('**/api/community/**', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(route.request().url().includes('/shares') ? { items: [], nextCursor: null, totalVisible: 0, groups, groupsAll: groups } : { items: [] }) }));
        let released = false;
        await ctx.route('**/v41/screen-toolbar.mjs', async (route) => { await new Promise((ok) => setTimeout(ok, 3500)); released = true; await route.continue(); });
        const page = await ctx.newPage();
        await page.goto(`${base}/v41/#shelf`, { waitUntil: 'domcontentloaded' });
        let frame = null;
        for (let i = 0; i < 200 && !frame; i++) {
          frame = page.frames().find((f) => f !== page.mainFrame() && f.url().includes('track32-bookshelf'));
          if (!frame) await page.waitForTimeout(100);
        }
        assert.ok(frame, `${width}: 서재 프레임이 열린다`);
        await frame.waitForSelector('#shelfViewport', { state: 'attached', timeout: 30000 });
        await frame.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(500);
        const before = await frame.evaluate(snapshot);
        assert.equal(released, false, `${width}: 시험 조건 — 이때는 도구 줄 모듈을 아직 받지 못했다`);
        for (let i = 0; i < 100 && !released; i++) await page.waitForTimeout(100);
        assert.equal(released, true, `${width}: 도구 줄 모듈이 풀렸다`);
        await page.waitForTimeout(1800);
        const after = await frame.evaluate(snapshot);
        for (const name of Object.keys(after.boxes)) {
          const a = before.boxes[name], b = after.boxes[name];
          assert.ok(b !== null, `${width}: 모듈이 돈 뒤에 ${name} 이(가) 있다`);
          assert.equal(a === null ? 'none' : a === 'hidden' ? 'hidden' : 'box', b === 'hidden' ? 'hidden' : 'box', `${width}: ${name} 이(가) 모듈 전에도 같은 모양으로 있다 — ${JSON.stringify(a)} → ${JSON.stringify(b)}`);
          // 본문 줄·책장·본문 틀은 책이 그려지며 높이가 달라지므로 위치와 폭만 견준다(도구 줄·도구 단추는 높이도 견준다).
          // 좁은 화면의 검색 칸 폭은 결과 수 글자가 채워지며 줄어든다(자료가 오는 몫이라 이 시험 밖). 그 칸은 위치와 높이만 견준다.
          const keys = name === 'search' ? ['x', 'y', 'h'] : ['page', 'controls', 'viewport'].includes(name) ? ['x', 'y', 'w'] : ['x', 'y', 'w', 'h'];
          if (a && a !== 'hidden') for (const key of keys) assert.ok(Math.abs(a[key] - b[key]) <= 0.5, `${width}: ${name} 의 ${key} 가 모듈 전후로 같다 — ${JSON.stringify(a)} → ${JSON.stringify(b)}`);
        }
        assert.equal(before.searchIn, after.searchIn, `${width}: 검색 칸이 모듈 전후로 같은 줄에 있다 — ${before.searchIn} → ${after.searchIn}`);
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); await new Promise((resolve) => server.close(resolve)); }
});


// #2081: 방문 서재의 응답과 도구 모듈이 늦어도 빈 칸과 도구의 자리가 바뀌지 않는다.
test('#2081 방문 서재 첫 그림의 자리 유지', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const { closeAll, closeServer } = await import('./helpers/close-all.mjs');
  const server = await serve();
  let browser;
  try {
    browser = await chromium.launch({headless:true});
    const base = 'http://127.0.0.1:' + server.address().port;
    for (const width of [1440, 390]) {
      const ctx = await browser.newContext({ locale: 'ko-KR',viewport:{width,height:width===390?844:900},reducedMotion:'reduce'});
      let releaseVisit, releaseToolbar;
      const visitGate = new Promise(resolve => {releaseVisit=resolve;});
      const toolbarGate = new Promise(resolve => {releaseToolbar=resolve;});
      try {
        const tree = createTree({subject:'공개 시험',title:'공개 시험',note:'공개 순간',emotion:'기쁨',date:'2026-11-22',url:''},'2026-11-22T00:00:00.000Z');
        const shareId = 'visit-fixture-0000000001';
        await ctx.route('**/api/**', async route => {
          const url = new URL(route.request().url());
          if (url.pathname.startsWith('/api/public/visits/')) {
            await visitGate;
            return route.fulfill({json:{ok:true,visit:{shareId,view:'shelf',entryMomentId:tree.moments[0].id,prefs:{shelfView:'shelf'},owner:{handle:'fixture_owner'}},tree,shelf:[{shareId,title:tree.title}]}});
          }
          if (/workspace|account|session|\/me$/.test(url.pathname)) return route.fulfill({status:401,json:{ok:false}});
          return route.fulfill({json:{ok:true,items:[],shares:[],groups:[],owner:{handle:'fixture_owner',treeCount:1}}});
        });
        await ctx.route('**/v41/screen-toolbar.mjs',async route=>{await toolbarGate;await route.continue();});
        const page=await ctx.newPage();
        await page.goto(base+'/v41/#visit/'+shareId+'/shelf',{waitUntil:'domcontentloaded'});
        await page.locator('#empty').waitFor({state:'visible'});
        await page.evaluate(()=>document.fonts.ready);
        const shell=await page.evaluate(()=>{
          const box=s=>{const r=document.querySelector(s).getBoundingClientRect();return [r.x,r.y,r.width,r.height];};
          return {stage:box('#stage'),empty:box('#empty'),toolbar:document.querySelector('.lt-visit-shelf-loading-tools')?box('.lt-visit-shelf-loading-tools'):null};
        });
        assert.deepEqual(shell.empty,shell.stage,width+': 공개 응답 전부터 평면 무대와 같은 자리');
        assert.ok(shell.toolbar&&shell.toolbar[2]===width&&shell.toolbar[3]===(width===390?48:52),'공개 응답 전에 도구 줄 자리 확보');
        releaseVisit();
        let frame;
        for(let i=0;i<200&&!frame;i++){
          frame=page.frames().find(f=>f!==page.mainFrame()&&f.url().includes('track32-bookshelf'));
          if(!frame)await page.waitForTimeout(100);
        }
        assert.ok(frame,'방문 서재 프레임');
        await frame.waitForSelector('#shelfViewport',{state:'attached'});
        await frame.evaluate(()=>document.fonts.ready);
        const snap=()=> {
          const box=s=>{const e=document.querySelector(s);const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(x=>Math.round(x*10)/10);};
          return {bar:box('.lt-screen-toolbar'),page:box('main.page').slice(0,3),tools:box('.lt-toolbar-tools').slice(0,1),search:box('.search').slice(0,2),choice:box('.lt-toolbar-tree-choice'),view:box('#shelf-view-inline'),add:box('#shelfNewTree')};
        };
        const before=await frame.evaluate(snap);
        releaseToolbar();
        await frame.waitForSelector('.book-card');
        await page.waitForTimeout(1200);
        const after=await frame.evaluate(snap);
        assert.deepEqual(before,after,width+': 도구 모듈 전후 위치');
      } finally {releaseVisit();releaseToolbar();await ctx.close();}
    }
  } finally {await closeAll(()=>browser?.close(),()=>closeServer(server));}
});


// #2081: 공개 트리 수를 알 수 없는 응답에서도 읽기 전용 서재는 열린다.
test('#2081 공개 소유자 수 없는 응답의 방문 서재', {skip:REQUIRE?false:skip,timeout:60000}, async()=>{
  if(skip)assert.fail(skip);
  const {closeAll,closeServer}=await import('./helpers/close-all.mjs');
  const server=await serve();
  let browser;
  try{
    browser=await chromium.launch({headless:true});
    const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width:1440,height:900},reducedMotion:'reduce'});
    try{
      const tree=createTree({subject:'공개 시험',title:'공개 시험',note:'공개 순간',emotion:'기쁨',date:'2026-11-22',url:''},'2026-11-22T00:00:00.000Z');
      const shareId='visit-fixture-0000000001';
      await ctx.route('**/api/**',async route=>{
        const url=new URL(route.request().url());
        if(url.pathname.startsWith('/api/public/visits/'))return route.fulfill({json:{ok:true,visit:{shareId,view:'shelf',entryMomentId:tree.moments[0].id,prefs:{shelfView:'shelf'},owner:{handle:'fixture_owner'}},tree,shelf:[{shareId,title:tree.title}]}});
        if(/workspace|account|session|\/me$/.test(url.pathname))return route.fulfill({status:401,json:{ok:false}});
        return route.fulfill({json:{ok:true,items:[],shares:[],groups:[]}});
      });
      const page=await ctx.newPage();
      await page.goto('http://127.0.0.1:'+server.address().port+'/v41/#visit/'+shareId+'/shelf',{waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>window.LT41?.source==='share',null,{timeout:15000});
      const frame=page.frameLocator('#view');
      await frame.locator('.book-card').first().waitFor({state:'visible'});
      assert.equal(await frame.locator('#shelfNewTree').isVisible(),false);
    }finally{await ctx.close();}
  }finally{await closeAll(()=>browser?.close(),()=>closeServer(server));}
});

test('#2017 기본 표지: 첫 그림 CLS와 같은 대상의 책 이름 구분', {skip:REQUIRE?false:skip,timeout:300000}, async()=>{
  if(skip)assert.fail(skip);
  const {closeAll,closeServer}=await import('./helpers/close-all.mjs');
  const server=await serve(),base='http://127.0.0.1:'+server.address().port;
  const count=Number(process.env.LT_2017_REPEAT||1),phase=process.env.LT_2017_PHASE||'after',dir=process.env.LT_2017_CAPTURE_DIR;
  const labels=['첫 무대','겨울 공연','연습 기록','여름 무대','다시 만난 날','글로 남긴 순간'];
  const trees=labels.map((title,i)=>({...createTree({subject:'같은 가수',title,note:'시험 기록',emotion:'설렘',date:'2026-12-01',url:i===5?'':'https://www.youtube.com/watch?v='+String.fromCharCode(65+i).repeat(11)},'2026-12-01T00:0'+i+':00.000Z'),title}));
  const shares=trees.map((tree,i)=>({...tree,id:'visit-fixture-000000000'+i}));
  const shelf=shares.map((tree,i)=>({shareId:tree.id,title:tree.title,subject:tree.subject,momentCount:1,lastDate:'2026-12-01',...(i===5?{}:{videoCover:{thumbnailUrl:'https://i.ytimg.com/vi/'+String.fromCharCode(65+i).repeat(11)+'/mqdefault.jpg'}})}));
  // 같은 가수·같은 사진 구도로 차이를 제목에서 읽는다. 실제 인물 자료가 아닌 시험용 그림이다.
  const thumb='<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180"><defs><linearGradient id="b" x2="1" y2="1"><stop stop-color="#31234f"/><stop offset="1" stop-color="#ae759f"/></linearGradient></defs><path fill="url(#b)" d="M0 0h320v180H0z"/><circle cx="160" cy="58" r="34" fill="#e5b5a3"/><path d="M126 57q-10-52 36-48 47 3 32 54l-13-26-26-13-20 24z" fill="#241b2a"/><path d="M90 180q4-88 70-86t70 86" fill="#23263d"/><path d="M151 103l9 25 9-25" fill="#eee"/><path d="M190 91l33 53" stroke="#b8b7ce" stroke-width="7" stroke-linecap="round"/></svg>';
  const results=[];
  // #2203: outer 소스 목록은 실패 메시지에만 붙인다. 통과할 때는 로그를 늘리지 않는다.
  const outerTop=new Map();
  let browser;
  try{
    browser=await chromium.launch({headless:true,args:['--lt-cover-thumb-2017']});
    for(const owner of ['own','visit'])for(const [width,height] of [[1440,900],[390,844]])for(const theme of ['night','garden']){
      for(let i=0;i<count;i++){
        const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width,height},reducedMotion:'reduce'});
        try{
          await ctx.addInitScript(theme=>{
            localStorage.setItem('lt41.theme',theme);localStorage.setItem('lt41.shelfView','shelf');localStorage.setItem('lt41.tips.firstTree','1');
            window.__shifts=[];new PerformanceObserver(list=>{for(const e of list.getEntries())if(!e.hadRecentInput)window.__shifts.push({value:e.value,time:e.startTime,src:(e.sources||[]).slice(0,3).map(s=>({node:s.node?s.node.nodeName+(typeof s.node.className==='string'&&s.node.className.trim()?'.'+s.node.className.trim().split(/\s+/)[0]:'')+(s.node.textContent&&s.node.textContent.trim()?':'+s.node.textContent.trim().slice(0,20):''):'?',from:[s.previousRect.x,s.previousRect.y,s.previousRect.width,s.previousRect.height],to:[s.currentRect.x,s.currentRect.y,s.currentRect.width,s.currentRect.height]}))});}).observe({type:'layout-shift',buffered:true});
          },theme);
          await ctx.route('**/*',async route=>{
            const u=new URL(route.request().url());
            if(u.hostname==='i.ytimg.com'){await new Promise(r=>setTimeout(r,600));return route.fulfill({contentType:'image/svg+xml',body:thumb});}
            // #2017 늦은 글꼴 조건: UI 글꼴(Pretendard Variable)은 font-display:swap이라 첫 그림 뒤에 온다.
            // 그 전에는 대체 글꼴로 그려져 '트리 N개'·'책 열기' 같은 글자 폭이 조금 넓다. 글꼴이 늦게 와도
            // 검색칸·도구 줄이 밀리지 않는지 보려고 글꼴 파일을 900ms 늦춘다(운영의 느린 회선과 같은 조건).
            if(/\.woff2$/.test(u.pathname)){await new Promise(r=>setTimeout(r,900));return route.continue();}
            if(u.origin!==base)return route.abort();
            if(u.pathname.startsWith('/api/public/visits/')){await new Promise(r=>setTimeout(r,250));return route.fulfill({json:{ok:true,visit:{shareId:shares[0].id,view:'shelf',entryMomentId:shares[0].moments[0].id,prefs:{shelfView:'shelf'},owner:{handle:'fixture_owner'}},tree:shares[0],shelf}});}
            if(u.pathname.startsWith('/api/workspace'))return route.fulfill(owner==='own'?{json:{revision:1,state:{version:1,trees,prefs:{theme,shelfView:'shelf'}},subject:'fixture',writeSubjectBound:true,savedAt:'2026-12-01T00:00:00.000Z'}}:{status:401,json:{ok:false}});
            if(u.pathname==='/api/account')return route.fulfill(owner==='own'?{json:{ok:true,subject:'fixture'}}:{status:401,json:{ok:false}});
            if(u.pathname.startsWith('/api/'))return route.fulfill({json:{ok:true,items:[],shares:[],groups:[],owner:{handle:'fixture_owner',treeCount:6}}});
            return route.continue();
          });
          const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
          await page.goto(base+'/v41/'+(owner==='own'?'?account=1#my/shelf':'#visit/'+shares[0].id+'/shelf'),{waitUntil:'domcontentloaded'});
          await page.waitForFunction(()=>[...document.querySelectorAll('#view,#view-next')].some(f=>!f.hidden&&f.contentDocument?.querySelectorAll('#shelfRail .book-card').length===6),null,{timeout:15000});
          const frame=page.frames().find(f=>f.url().includes('track32-bookshelf')&&f!==page.mainFrame());
          await frame.evaluate(()=>document.fonts.ready);
          await frame.waitForFunction(()=>[...document.querySelectorAll('#shelfRail .book-cover-media')].every(img=>(img.complete&&img.naturalWidth>0)||!img.getBoundingClientRect().width),null,{timeout:12000});
          await page.waitForFunction(()=>performance.now()>=5000,null,{timeout:10000});
          // 기준과 재는 범위(0~5초 페이지 전체)는 그대로다. 소스는 움직인 큰 순 여덟 개만 남긴다.
          const shift=await page.evaluate(()=>{const xs=window.__shifts.filter(e=>e.time<=5000);return {outer:xs.reduce((n,e)=>n+e.value,0),top:xs.slice().sort((a,b)=>b.value-a.value).slice(0,8).map(e=>({value:+e.value.toPrecision(2),time:Math.round(e.time),nodes:e.src.map(s=>s.node)}))};});
          const outer=shift.outer;outerTop.set([owner,width,theme,i].join('|'),shift.top);
          // #2140: 서재를 맨 위로 올린 첫 화면(390)에서는 ＋ 단추가 보인다 — 카드가 ＋ 자리에 있어도
          // 이름·단추 줄이 겹치지 않으면 숨지 않는다(표지 위에 뜨는 것은 그대로 둔다).
          if(owner==='own'&&width===390&&i===0){
            const fabShown=await page.evaluate(()=>{const fab=document.getElementById('mobile-add');if(!fab)return false;const cs=getComputedStyle(fab);return cs.display!=='none'&&cs.visibility==='visible'&&fab.getClientRects().length>0;});
            assert.equal(fabShown,true,theme+' 390 서재 맨 위에서는 떠 있는 ＋ 단추가 보인다');
          }
          const shape=await frame.evaluate(()=>{
            const luminance=rgb=>{const c=rgb.slice(0,3).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4});return .2126*c[0]+.7152*c[1]+.0722*c[2];};
            const rgba=s=>{const a=s.match(/[\d.]+/g)?.map(Number)||[];const k=s.startsWith('color(srgb')?255:1;return [(a[0]||0)*k,(a[1]||0)*k,(a[2]||0)*k,a[3]??1];};
            const blend=(a,b)=>[...a.slice(0,3).map((v,i)=>v*a[3]+b[i]*(1-a[3])),1];
            const ratio=(a,b)=>{const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
            const cards=[...document.querySelectorAll('#shelfRail .book-card')].map(c=>{
              const cover=c.querySelector('.book-cover'),im=cover.querySelector('img'),name=c.querySelector('.book-card-meta-title'),r=name.getBoundingClientRect();
              const stage=getComputedStyle(document.documentElement).getPropertyValue('--lt-stage').trim();const hex=stage.match(/^#([0-9a-f]{6})$/i);let bg=hex?[...hex[1].match(/../g).map(x=>parseInt(x,16)),1]:rgba(stage);const chain=[];for(let p=name;p;p=p.parentElement)chain.unshift(p);for(const p of chain)bg=blend(rgba(getComputedStyle(p).backgroundColor),bg);
              const fg=rgba(getComputedStyle(name).color);
              return {name:name.textContent.trim(),rect:[r.x,r.y,r.width,r.height],width:r.width,visible:r.width>0&&r.height>0&&r.right>0&&r.left<innerWidth,clipped:name.scrollWidth>name.clientWidth+1,fg:getComputedStyle(name).color,bg:bg.slice(0,3).map(Math.round),contrast:ratio(blend(fg,bg),bg),video:cover.classList.contains('is-video-cover'),loaded:!!im&&im.naturalWidth>0,fit:im?getComputedStyle(im).objectFit:null,media:!!im,reflection:!!c.querySelector('.book-reflect'),coverText:cover.textContent.trim(),color:getComputedStyle(cover).backgroundColor};
            });
            return {cls:window.__shifts.filter(e=>e.time<=5000).reduce((n,e)=>n+e.value,0),sources:window.__shifts.filter(e=>e.time<=5000&&e.value>0.001).slice(0,4).map(e=>({v:+e.value.toFixed(4),t:Math.round(e.time),src:e.src})),cards,flag:document.documentElement.hasAttribute('data-lt-try-cover-thumb')};
          });
          // #2017 글꼴 조건: UI 글꼴이 늦게 와도(위 900ms 지연) '검색참 폭·같은 줄 단추 위치'가 글꼴에 따라 달라지지 않아야 한다.
          // 대체 글꼴로 그린 상태와 UI 글꼴로 그린 상태의 같은 상자를 두 번 재서 흔들림을 숫자로 본다.
          const fontStability=await frame.evaluate(async()=>{
            const box=sel=>{const e=document.querySelector(sel);if(!e||!e.getClientRects().length)return null;const r=e.getBoundingClientRect();return [Math.round(r.x*100)/100,Math.round(r.y*100)/100,Math.round(r.width*100)/100];};
            const take=()=>({search:box('.shelf-controls .search'),input:box('#searchInput'),count:box('#resultCount'),filter:box('.shelf-filter-inline'),open:box('.shelf-open-choice'),newTree:box('#shelfNewTree')});
            await document.fonts.ready;const withUI=take();
            const style=document.createElement('style');style.textContent='html{--lt-ui:system-ui,sans-serif!important;--body:system-ui,sans-serif!important}';document.head.append(style);
            await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const withFallback=take();style.remove();
            await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
            const delta={};for(const key of Object.keys(withUI))if(withUI[key]&&withFallback[key])delta[key]=Math.max(...withUI[key].map((v,n)=>Math.abs(v-withFallback[key][n])));
            return {withUI,withFallback,delta};
          });
          // #2283: 바깥 문서의 로고 칸(.brand)과 아래 링크 줄(.home-links)은 글꼴이 늦게 와도 폭·높이가 그대로여야 한다.
          // #3056: 로고 칸은 최소 폭(넓은 화면 101·좁은 화면 50)을 지키고 내용만큼 넓어지므로, UI 글꼴과 대체 글꼴의
          // 로고 칸 위치·폭을 두 번 재어 흔들림 0을 확인한다(옛 고정 폭 101/50 단정 대신 실제 흔들림을 잰다).
          const outerBoxes=await page.evaluate(async()=>{
            const box=sel=>{const e=document.querySelector(sel);if(!e)return null;const r=e.getBoundingClientRect();return [Math.round(r.x*100)/100,Math.round(r.y*100)/100,Math.round(r.width*100)/100,Math.round(r.height*100)/100];};
            const before={brand:box('.app-header .brand'),links:box('.home-links')};
            const style=document.createElement('style');
            style.textContent=".app-header .brand>span{font-family:'LT UI Metric Fallback KR','LT UI Metric Fallback Noto','LT UI Metric Fallback Apple','Noto Sans KR',system-ui,sans-serif!important}";
            document.head.append(style);
            await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
            const fallback={brand:box('.app-header .brand'),links:box('.home-links')};
            style.remove();
            await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
            return {...before,fallback};
          });
          const item={owner,width,theme,i,outer,inner:shape.cls,innerSources:shape.sources,flag:shape.flag,cards:shape.cards,fontStability,outerBoxes,errors};
          if(dir&&i===0){mkdirSync(dir,{recursive:true});await page.screenshot({path:join(dir,phase+'-'+owner+'-'+width+'-'+theme+'.jpg'),type:'jpeg',quality:70});}
          if(i===0){
            // 요소 자체를 찍어 iframe의 좌표 변환과 스크롤 위치를 브라우저에 맡긴다.
            // 글자만 투명하게 한 무대의 실제 모든 픽셀과 계산된 글자 색을 비교한다.
            const names=frame.locator('#shelfRail .book-card-meta-title');
            item.pixelContrast=[];
            const style=await frame.addStyleTag({content:'#shelfRail .book-card .book-card-meta-title{color:transparent}'});
            try{
              for(let j=0;j<shape.cards.length;j++){
                const name=names.nth(j);
                // #2140: 이름을 화면 가운데로 스크롤해 잰다. 화면 아래 끝에 붙여 재면 셸의 ＋ 단추 자리와
                // 겹쳐 '글자 대비'와 '가림'이 섞인다. ＋가 목록 끝을 가리지 않는지는 #1488 스크롤 끝 여백이 맡는다.
                await name.evaluate(el=>el.scrollIntoView({block:'center',inline:'nearest'}));
                await frame.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
                assert.equal(await name.evaluate(el=>getComputedStyle(el).color),'rgba(0, 0, 0, 0)');
                const png=await name.screenshot({type:'png',animations:'disabled'});
                const card=shape.cards[j];
                const ratio=await page.evaluate(async({src,fg})=>{
                  const im=new Image();im.src=src;await im.decode();
                  const cv=document.createElement('canvas');cv.width=im.width;cv.height=im.height;
                  const cx=cv.getContext('2d');cx.drawImage(im,0,0);
                  const lum=rgb=>rgb.slice(0,3).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((n,v,i)=>n+v*[.2126,.7152,.0722][i],0);
                  const a=lum(fg.match(/[\d.]+/g).map(Number)),p=cx.getImageData(0,0,im.width,im.height).data;
                  let min=Infinity;for(let k=0;k<p.length;k+=4){const bg=lum([p[k],p[k+1],p[k+2]]);min=Math.min(min,(Math.max(a,bg)+.05)/(Math.min(a,bg)+.05));}
                  return min;
                },{src:'data:image/png;base64,'+png.toString('base64'),fg:card.fg});
                item.pixelContrast.push({name:card.name,ratio,fg:card.fg,bg:card.bg,t:await page.evaluate(()=>Math.round(performance.now()))});
              }
            }finally{await style.evaluate(e=>e.remove());}
            if(dir&&width===390)await page.screenshot({path:join(dir,phase+'-'+owner+'-'+width+'-'+theme+'-lower.jpg'),type:'jpeg',quality:70});
          }
          results.push(item);console.log('COVER_2017 '+JSON.stringify(item));console.log("FONT_2017",owner,width,theme,JSON.stringify(fontStability.delta),JSON.stringify(fontStability.withUI),JSON.stringify(fontStability.withFallback));
        }finally{await ctx.close();}
      }
    }
    if(dir)writeFileSync(join(dir,phase+'-metrics.json'),JSON.stringify(results,null,2));
    for(const r of results){
      assert.equal(r.flag,true,'기본 표지 적용');assert.equal(r.cards.length,6);assert.deepEqual(r.cards.map(c=>c.name).sort(),labels.slice().sort(),'여섯 책 이름 구분');
      assert.equal(r.cards.filter(c=>c.video&&c.loaded&&c.fit==='cover').length,5,'영상 표지 다섯 개가 실제로 그려짐');
      assert.equal(r.cards.filter(c=>!c.media&&c.reflection).length,1,'글 표지는 색 블록');
      assert.ok(r.cards.every(c=>c.coverText===''),'표지 위 글자 없음');
      assert.ok(r.cards.every(c=>c.contrast>=4.5&&!c.clipped),JSON.stringify(r.cards));
      // #2017: 글꼴이 늦게 와도 검색칸 폭이 바뀌지 않는다. 남은 자리 단추의 흔들림은 위 FONT_2017 줄에 숫자로 남긴다.
      for(const key of ['search','input'])if(r.fontStability.delta[key]!=null)assert.ok(r.fontStability.delta[key]<=0.5,`${r.owner} ${r.width} ${r.theme}: 글꼴이 바뀔 때 ${key} 폭이 ${r.fontStability.delta[key]}px 움직인다 `+JSON.stringify(r.fontStability));
      if(r.pixelContrast)assert.ok(r.pixelContrast.every(c=>c.ratio!==null&&c.ratio>=4.5),JSON.stringify(r.pixelContrast));
      const top=r.outer<.01?'':'\n움직임 큰 순 (0~5초, 최대 8개):\n'+(outerTop.get([r.owner,r.width,r.theme,r.i].join('|'))||[]).map(e=>`  ${e.value} @${e.time}ms ${e.nodes.join(' | ')||'(소스 없음)'}`).join('\n')||'  (움직임 없음)';
      assert.ok(r.outer<.01&&r.inner<.01,JSON.stringify({owner:r.owner,width:r.width,theme:r.theme,i:r.i,outer:r.outer,inner:r.inner,innerSources:r.innerSources||[]})+top);
      // #2283·#3031: 바깥 로고 칸은 넓은 화면 최소 101px, 좁은 화면 최소 50px를 지키고, 아래 링크 줄은 방문 서재에서도 높이 44px여야 한다.
      // #3056: 글꼴이 바뀔 때 로고 칸이 흔들리지 않는지(위치·폭 차이 0.5px 이하)를 숫자로 확인한다.
      if(r.outerBoxes?.brand){const minBrand=r.width===1440?101:50;assert.ok(r.outerBoxes.brand[2]>=minBrand-0.01,'로고 칸 최소 폭 '+minBrand+' '+JSON.stringify(r.outerBoxes));}
      if(r.outerBoxes?.brand&&r.outerBoxes?.fallback?.brand){const a=r.outerBoxes.brand,b=r.outerBoxes.fallback.brand;const delta=Math.max(Math.abs(a[0]-b[0]),Math.abs(a[2]-b[2]));assert.ok(delta<=0.5,`${r.owner} ${r.width} ${r.theme}: 글꼴이 바뀔 때 로고 칸이 ${delta}px 흔들린다 `+JSON.stringify(r.outerBoxes));}
      if(r.owner==='visit'&&r.outerBoxes?.links&&r.outerBoxes.links[2]>0)assert.equal(r.outerBoxes.links[3],44,'방문 서재 아래 링크 줄 높이 '+JSON.stringify(r.outerBoxes));
      assert.deepEqual(r.errors,[]);
    }
  }finally{await closeAll(()=>browser?.close(),()=>closeServer(server));}
});

// #2269: 좁은 화면 회전 보기(카드 아래로 내민 공유 단추)가 아래 '최근 본 순간' 줄을 덮지 않는다.
// 로그아웃 상태로 서재를 열고, 조작 요소끼리 겹치는 쌍이 0인지 실제 rect로 잰다.
test('#2269 서재 회전 보기 390·360 로그아웃: 조작 요소 겹침 0, 책 아래 쌍 44px과 최근 줄이 떨어진다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[390, 844], [360, 800]]) for (const theme of ['night', 'garden']) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce', serviceWorkers: 'block' });
      try {
        await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.shelfView', 'carousel'); localStorage.setItem('lt41.theme', t); } catch {} }, theme);
        const page = await ctx.newPage();
        await page.goto(base + '/v41/#shelf', { waitUntil: 'load' });
        const frame = await frameOf(page, /track32-bookshelf/);
        assert.ok(frame, `${width}/${theme}: 서재 프레임이 열린다`);
        await frame.waitForFunction(() => !!document.querySelector('.book-card') && !!document.querySelector('#shelfRecentRow'), null, { timeout: 20000 });
        await page.waitForTimeout(900);
        const row = await frame.evaluate(() => {
          const nodes = [...document.querySelectorAll('button,a,[role="button"],input,select,textarea')]
            .map((el) => ({ el, r: el.getBoundingClientRect(), s: getComputedStyle(el) }))
            .filter(({ r, s }) => r.width > 2 && r.height > 2 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05);
          const pairs = [];
          for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
            const a = nodes[i], b = nodes[j];
            if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
            const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
            const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
            if (w > 0 && h > 0 && w * h > 4) pairs.push({ a: a.el.className, b: b.el.className, area: Math.round(w * h) });
          }
          const share = document.querySelector('.book-card.is-center .book-actions')?.getBoundingClientRect();
          const recent = document.querySelector('#shelfRecent')?.getBoundingClientRect();
          return {
            view: document.querySelector('.shelf-viewport')?.dataset.shelfView,
            pairs,
            share: share ? { h: share.height, bottom: share.bottom } : null,
            recentTop: recent ? recent.top : null,
          };
        });
        assert.equal(row.view, 'carousel', `${width}/${theme}: 회전 보기`);
        assert.ok(row.share && row.share.h >= 44, `${width}/${theme}: 책 아래 쌍 44px 이상(${row.share && row.share.h})`);
        assert.deepEqual(row.pairs, [], `${width}/${theme}: 조작 요소 겹침 0 ${JSON.stringify(row.pairs)}`);
        assert.ok(row.recentTop >= row.share.bottom, `${width}/${theme}: 최근 줄이 책 아래 쌍 아래에서 시작(${row.recentTop} vs ${row.share && row.share.bottom})`);
      } finally { await ctx.close(); }
    }
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
  }
});
