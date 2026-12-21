// 보드·두 칸 전환·화면 전환 단추·첫 진입 CLS
// #1961: v41-screen-audit.test.mjs 를 주제별로 나눈 파일이다 — 시험 본문·단정·기준값은 그대로다.

import { test, assert, existsSync, mkdirSync, readFileSync, writeFileSync, join, fileURLToPath, serve, auditPage, failuresOf, roleStyleFn, assertRolePair, assertOutlinePair, createTree, addMoment, observeFrameMatrix, observationTree, observationRoutes, EventEmitter, listenOnSafePort, openHeaderSettings, clickToolbarTreeChoice, treeChoiceExpanded, treeChoiceFocused, chromium, skip, REQUIRE, SCREEN_AUDIT_CAPTURE_DIR, screenAuditCapture, relL, pairContrast, KNOWN, MINE_POSTS, COMMUNITY_CARDS, knownHit, THUMB, VIDEO_TITLE, tree, shareHost, homeHost, graphHost, raiseToast, lowerToast, firstTree, twoMomentTree, fiveMomentTree, graphTree, thumbTree, frameOf, frameUrls, readyFrame, headerEdges, fakeServer } from './helpers/screen-audit-fixtures.mjs';

test('#987 보드 첫 줄과 모바일 셸 겹침·현재 표시', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  const base = 'http://127.0.0.1:' + server.address().port;
  const dest = process.env.LT_VISUAL_987_CAPTURE;
  if (dest) mkdirSync(dest, { recursive: true });
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  const makeTree = (count, name) => {
    const input = i => ({ subject: name, title: '화면 검사 순간 ' + (i + 1), note: '가짜 기록을 읽는 화면입니다.', emotion: '설렘', date: '2026-11-' + String(i % 20 + 1).padStart(2, '0'), url: i % 3 === 1 ? 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' : i % 3 === 0 ? 'https://audit.invalid/photo.jpg' : '' });
    let t = createTree(input(0));
    for (let i = 1; i < count; i++) t = addMoment(t, input(i), t.moments[0].id);
    return t;
  };
  async function withPage(width, height, theme, count, run) {
    const trees = [makeTree(count, '좋아하는 무대의 길고 긴 순간들'), makeTree(3, '여름'), makeTree(3, '함께 부른 노래')];
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
    try {
      await ctx.addInitScript(t => localStorage.setItem('lt41.theme', t), theme);
      await ctx.route('**/*', route => {
        const u = new URL(route.request().url());
        if (u.origin !== base) return u.hostname === 'i.ytimg.com' || u.hostname === 'audit.invalid' ? THUMB(route) : route.abort();
        if (u.pathname === '/api/workspace') return route.fulfill({ status: 200, json: { revision: 1, state: { version: 1, trees, prefs: { displayName: '화면검사 시험계정' } }, subject: 'visual-audit-fake', writeSubjectBound: true, savedAt: '2026-11-20T00:00:00.000Z' } });
        if (u.pathname === '/api/account') return route.fulfill({ status: 200, json: { ok: true, email: 'audit@example.invalid', subject: 'visual-audit-fake' } });
        if (u.pathname.startsWith('/api/')) return route.fulfill({ status: 200, json: { ok: true, items: [] } });
        return route.continue();
      });
      const page = await ctx.newPage();
      await page.goto(base + '/v41/?account=1#shelf');
      await page.waitForFunction(() => window.LT41?.trees?.length === 3 && !document.querySelector('#account-avatar')?.hidden);
      await clickToolbarTreeChoice(page);
      await page.locator('[data-tree-action="shelf"]').click();
      await page.frameLocator('#view').locator('#shelfRail [data-book-index]').first().waitFor();
        await page.waitForFunction(() => {
          const frame = document.querySelector('iframe#view');
          return !frame?.hidden && /track32-bookshelf/.test(frame?.contentWindow?.location.pathname || '') &&
            document.getElementById('view-next')?.hidden &&
            document.getElementById('view-next')?.contentWindow?.location.href === 'about:blank' &&
            !!window.LT41?.tree;
        }, null, { timeout: 5000 });
      await page.locator('#toast').waitFor({ state: 'hidden', timeout: 6000 }).catch(() => {});
      const snap = async label => { if (dest) await page.screenshot({ path: join(dest, label + '-' + width + '-' + theme + '.png'), animations: 'disabled' }); };
      await run(page, snap, trees[0]);
    } finally { await ctx.close(); }
  }
  try {
    for (const theme of ['night', 'garden']) {
      for (const width of [360, 375, 390]) await withPage(width, 844, theme, 8, async (page, snap) => {
        await clickToolbarTreeChoice(page);
        await page.waitForFunction(() => !document.getElementById('tree-popover')?.hidden, null, { timeout: 5000 });
        const header = await page.evaluate(() => {
          const frame = document.querySelector('iframe#view');
          const doc = frame?.contentDocument;
          const t = doc?.querySelector('button.lt-toolbar-tree-choice');
          const s = document.querySelector('#theme-toggle'), a = t?.querySelector('.lt-toolbar-tree-caret');
          const b = t.getBoundingClientRect(), c = s.getBoundingClientRect(), d = a.getBoundingClientRect(), fr = frame.getBoundingClientRect();
          const hit = doc.elementFromPoint(d.x + d.width/2, d.y + d.height/2);
          const overlap = Math.max(0, Math.min(b.right+fr.left,c.right)-Math.max(b.left+fr.left,c.left))*
            Math.max(0,Math.min(b.bottom+fr.top,c.bottom)-Math.max(b.top+fr.top,c.top));
          return { overlap, arrowVisible: a.contains(hit) || t.contains(hit), arrowGap: b.right-d.right, arrowWidth: d.width, overflow: document.documentElement.scrollWidth-innerWidth };
        });
        console.log('#987 header', width, theme, JSON.stringify(header));
        await snap('tree-menu');
        check(header.overlap === 0 && header.arrowVisible && header.arrowWidth > 0 && header.arrowGap >= 0 && header.arrowGap <= 16 && header.overflow === 0, '트리 ' + width + ' ' + theme + ' ' + JSON.stringify(header));
        await page.locator('#tree-popover [data-tree-close]').click();
        if (width !== 390) return;
        await page.locator('#mobile-more').click();
        const menu = await page.locator('#header-overflow [aria-current=true]').evaluate(el => {
          const cs = getComputedStyle(el);
          return { underline: cs.textDecorationLine, shadow: cs.boxShadow, border: cs.borderTopWidth, ink:cs.color, borderColor:cs.borderTopColor, others: [...el.parentElement.querySelectorAll('button:not([aria-current=true])')].map(b => getComputedStyle(b).textDecorationLine), othersBorder: [...el.parentElement.querySelectorAll('button:not([aria-current=true])')].map(b => getComputedStyle(b).borderTopWidth), othersColor: [...el.parentElement.querySelectorAll('button:not([aria-current=true])')].map(b => getComputedStyle(b).borderTopColor) };
        });
        console.log('#987 menu', width, theme, JSON.stringify(menu));
        await snap('nav-menu');
        // #2542: 이동판 항목은 모두 같은 진하기이고, 지금 화면에만 테두리가 있다(글자색은 모두 같다).
        check(menu.underline === 'none' && menu.shadow === 'none' && menu.border === '1px' && menu.borderColor !== menu.ink && menu.others.every(x => !x.includes('underline')) && menu.othersColor.slice(1).every(x => x.startsWith('rgba(0, 0, 0, 0)')), '접힌 메뉴 ' + theme + ' ' + JSON.stringify(menu));
        await page.locator('#header-overflow').getByRole('menuitem', { name: '책', exact: true }).click();
        await page.frameLocator('#view').locator('.moment[data-moment]').first().waitFor();
        // #1078: 한마디 줄 오른쪽 끝이 ＋ 단추에 덮이지 않는다(상세 창을 열기 전, 단추가 보이는 자리에서 잰다).
        await page.waitForTimeout(250);
        const story = await page.evaluate(() => {
          const f = document.querySelector('#view'), r = f.getBoundingClientRect();
          const el = f.contentDocument.querySelector('#whyMargin [data-story-open]');
          const fab = document.getElementById('mobile-add');
          if (!el || !fab || !fab.getBoundingClientRect().width) return { skipped: true };
          const d = el.getBoundingClientRect(), a = fab.getBoundingClientRect();
          return {
            area: Math.max(0, Math.min(r.x + d.right, a.right) - Math.max(r.x + d.left, a.left)) * Math.max(0, Math.min(r.y + d.bottom, a.bottom) - Math.max(r.y + d.top, a.top)),
            right: Math.round(r.x + d.right), fabLeft: Math.round(a.left), text: el.textContent.trim()
          };
        });
        console.log('#1078 book', theme, JSON.stringify(story));
        check(story.skipped || (story.area === 0 && story.right <= story.fabLeft), '책 한마디 줄 × ＋ 단추 겹침 0 ' + theme + ' ' + JSON.stringify(story));
        const frame = await (await page.locator('#view').elementHandle()).contentFrame();
        await frame.evaluate(() => { const c = [...document.querySelectorAll('.moment[data-moment]')].find(e => e.getBoundingClientRect().width > 0); showDetail(c.dataset.moment); });
        await frame.locator('#detailSide:not([hidden])').waitFor();
        await page.waitForTimeout(200);
        const detail = await page.evaluate(() => {
          const f = document.querySelector('#view'), r = f.getBoundingClientRect(), d = f.contentDocument.querySelector('#detailSide').getBoundingClientRect(), a = document.querySelector('#mobile-add').getBoundingClientRect();
          return { overlap: Math.max(0,Math.min(r.x+d.right,a.right)-Math.max(r.x+d.left,a.left))*Math.max(0,Math.min(r.y+d.bottom,a.bottom)-Math.max(r.y+d.top,a.top)), fabWidth: a.width, detailWidth: d.width };
        });
        console.log('#987 book', theme, JSON.stringify(detail));
        await snap('book-detail');
        check(detail.detailWidth > 0 && detail.overlap === 0, '책 상세 ' + theme + ' ' + JSON.stringify(detail));
        await frame.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
        await page.waitForTimeout(200);
        check(await page.locator('#mobile-add').isVisible(), '책 상세 닫은 뒤 순간 추가 ' + theme);
      });
      for (const width of [1440, 2560]) for (const count of [8, 40]) await withPage(width, width === 1440 ? 900 : 1440, theme, count, async (page, snap) => {
        await page.locator('[data-view="track58-pinboard.html"]').click();
        await page.frameLocator('#view').locator('.card[data-id]').first().waitFor();
        const frame = await (await page.locator('#view').elementHandle()).contentFrame();
        await frame.waitForFunction(n => document.querySelectorAll('.card[data-id]').length === n, count);
        await frame.evaluate(() => selectMoment(document.querySelector('.card[data-id]').dataset.id,true));
        await frame.locator('#detail.open').waitFor();
        await frame.waitForFunction(expected => {
          const viewport = document.querySelector('#viewport');
          const world = document.querySelector('#world');
          const cards = [...document.querySelectorAll('.card[data-id]')];
          if (!viewport || !world || cards.length !== expected || viewport.getAnimations().some(animation => animation.playState === 'running')) return false;
          const rect = viewport.getBoundingClientRect();
          if (expected === 8 && cards.filter(card => {
            const box = card.getBoundingClientRect();
            return box.left >= rect.left - 1 && box.right <= rect.right + 1;
          }).length !== 8) return false;
          const key = viewport.clientWidth + '|' + world.style.transform;
          if (key !== window.__lt987BoardLayoutKey) {
            window.__lt987BoardLayoutKey = key;
            window.__lt987BoardLayoutFrames = 1;
            return false;
          }
          window.__lt987BoardLayoutFrames = (window.__lt987BoardLayoutFrames || 0) + 1;
          return window.__lt987BoardLayoutFrames >= 2;
        }, count, { timeout: 10000 });
        const m = await frame.evaluate(() => {
          const title = document.querySelector('.lt-screen-toolbar').getBoundingClientRect(), vp = document.querySelector('#viewport').getBoundingClientRect(), btn = document.querySelector('#cinemaBtn').getBoundingClientRect();
          const cards = [...document.querySelectorAll('.card[data-id]')].map(e => e.getBoundingClientRect());
          return { titleBottom: title.bottom, viewportTop: vp.top, firstTop: Math.min(...cards.map(r=>r.top)), overlap: Math.max(...cards.map(r=>Math.max(0,Math.min(r.right,btn.right,vp.right)-Math.max(r.left,btn.left,vp.left))*Math.max(0,Math.min(r.bottom,btn.bottom,vp.bottom)-Math.max(r.top,btn.top,vp.top)))), visible: cards.filter(r=>r.bottom>vp.top&&r.top<vp.bottom&&r.right>vp.left&&r.left<vp.right).length, horizontalFit: cards.filter(r=>r.left>=vp.left-1&&r.right<=vp.right+1).length };
        });
        console.log('#987 board', width, count, theme, JSON.stringify(m));
        await snap('board-detail-' + count);
        check(m.firstTop >= Math.max(m.titleBottom,m.viewportTop)-1 && m.visible>0 && m.overlap===0 && (count!==8 || m.horizontalFit===8), '보드 ' + width + ' ' + count + ' ' + theme + ' ' + JSON.stringify(m));
      });
    }
  } finally { await browser.close(); await new Promise(r => server.close(r)); }
  assert.deepEqual(failures, []);
});


// #1026: 첫 누름부터 카드가 보일 때까지 안내와 자리 밀림을 화면에 그려지는 판마다 잰다.
test('#1026 무대 불러오는 중 표시 — 느림 표시·빠름 비표시·자리 밀림 0', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  const share = COMMUNITY_CARDS[0];
  const workspace = { revision: 1, state: { version: 1, trees: [firstTree], prefs: {} }, subject: 'visual-audit-fake', writeSubjectBound: true, savedAt: '2026-11-22T00:00:00.000Z' };
  const picture = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z5x8AAAAASUVORK5CYII=', 'base64');
  // 지연을 걸 모듈 주소를 정한다 — 소스 경로와, 빌드 결과물 번들 주소(#2304).
  // dist 실행에서는 페이지가 소스 .mjs가 아니라 번들을 불러오므로 번들 주소를 빌드 결과에서 읽는다.
  const manifestFile = new URL('../dist/.vite/manifest.json', import.meta.url);
  const panelBundleUrl = existsSync(manifestFile)
    ? '/' + (Object.values(JSON.parse(readFileSync(manifestFile, 'utf8')))
        .find(entry => entry.src === 'public/v41/community-panel.mjs')?.file ?? '')
    : '';
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

  try {
    for (const [condition, delay, shareDelay] of [['느림', 2000, 2000], ['빠름', 0, 0], ['다시 시도', 0, 11500]]) {
      let intercepted = 0;
      let shareRequests = 0;
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
      try {
        await ctx.route('**/*', async route => {
          const url = new URL(route.request().url());
          if (url.hostname === 'i.ytimg.com' || /\.(webp|png|jpe?g)$/.test(url.pathname)) {
            if (delay) await wait(delay);
            return route.fulfill({ contentType: 'image/png', body: picture });
          }
          if (url.hostname !== '127.0.0.1') return route.abort();
          if (!url.pathname.startsWith('/api/')) {
            // 둘러보기 코드가 늦게 와도 보이는 단추는 한 번만 눌러 열 수 있어야 한다.
            // 지연은 소스 경로와 빌드 결과물 번들 주소 둘 다 걸어야 dist 실행에서도 걸린다(#2304).
            if (url.pathname.endsWith('/community-panel.mjs') || url.pathname === panelBundleUrl) {
              intercepted += 1;
              if (condition === '빠름') await wait(500);
            }
            return route.continue();
          }
          const shares = url.pathname === '/api/community/shares';
          if (shares) shareRequests += 1;
          const hold = shares ? (condition === '다시 시도' && shareRequests > 1 ? 0 : shareDelay) : delay;
          if (hold) await wait(hold);
          const json = shares ? { ok: true, items: [share], totalVisible: 1, nextCursor: '', groups: [], groupsAll: [] }
            : url.pathname === '/api/workspace' ? workspace : { ok: true, items: [] };
          return route.fulfill({ json });
        });

        const page = await ctx.newPage();
        await page.goto(base + '/v41/?account=1', { waitUntil: 'domcontentloaded' });
        await page.evaluate(() => {
          const record = window.stageAudit = {
            loadingAt: null, retryAt: null, before800At: null, before800Visible: null,
            earlyLoading: false, shownAfter800: false, after800Observed: false,
            after800Visible: false, readyAt: null, box: null, cls: 0
          };
          const addShifts = entries => {
            for (const entry of entries) if (!entry.hadRecentInput) record.cls += entry.value;
          };
          const observer = new PerformanceObserver(list => addShifts(list.getEntries()));
          observer.observe({ type: 'layout-shift', buffered: true });
          const visible = el => {
            if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
            const box = el.getBoundingClientRect();
            return box.width > 0 && box.height > 0 && box.right > 0 && box.bottom > 0 && box.left < innerWidth && box.top < innerHeight;
          };
          const notice = () => [...document.querySelectorAll('[role="status"]')].find(el =>
            el.textContent.includes('불러오는 중') && visible(el) && el.innerText.trim() === '불러오는 중'
          );
          const retry = () => [...document.querySelectorAll('button')].find(el =>
            (/느리게 불러오고 있어요.*다시 시도/.test(el.textContent) ||
             (el.closest('#stage-loading-failed') && /다시 시도/.test(el.textContent))) && visible(el));
          // stage-loading의 둘러보기 준비 판정과 같은 화면 상태 기준이다.
          const contentReady = () => {
            const panel = document.querySelector('#community-panel[open]');
            if (!panel) return false;
            if (panel.querySelector('#community-list .community-card')) return true;
            const title = panel.querySelector('.moments-title');
            return !!title && !!(title.textContent || '').trim();
          };
          // 타이머가 끝난 뒤 화면을 그릴 기회 두 번을 준다. 실행기 속도에 맞춰 기준 시간을 늘리지 않는다.
          const afterPaint = (ms, read) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(read)), ms);
          document.addEventListener('click', () => {
            const start = performance.now();
            const sample = () => {
              const time = performance.now() - start;
              const loading = notice();
              // 800ms 이전에 실제로 그려진 모든 프레임을 검사하고 마지막 프레임을 보관한다.
              // 뒤늦은 CI 타이머가 관찰 예약보다 먼저 실행돼도 완료 판정이 뒤집히지 않는다.
              if (time < 800) {
                record.before800At = time;
                record.before800Visible = !!loading;
                if (loading) record.earlyLoading = true;
              } else if (loading) record.shownAfter800 = true;
              if (loading && record.loadingAt === null) {
                record.loadingAt = time;
                const { x, y, width, height } = loading.getBoundingClientRect();
                record.box = { x, y, width, height };
                const fontSize = parseFloat(getComputedStyle(loading).fontSize);
                record.hasFrame = [...loading.querySelectorAll('*')].some(el => {
                  if (el.childElementCount || el.textContent.trim() || !visible(el)) return false;
                  const rect = el.getBoundingClientRect();
                  return rect.width > fontSize && rect.height > fontSize;
                });
              }
              if (record.retryAt === null && retry()) record.retryAt = time;
              if (record.readyAt === null && contentReady()) record.readyAt = time;
              requestAnimationFrame(sample);
            };
            requestAnimationFrame(sample);
            // 늦은 표시 판정은 첫 실제 보임 시각으로 하고, 빠른 응답은 안내가
            // 내용이 준비된 뒤에 새로 보이지 않는지를 확인한다.
            afterPaint(800, () => {
              record.after800Visible = !!notice();
              record.after800Observed = true;
            });
            // 다시 시도 10초 기준은 기존 그대로 유지한다 — 고정 시각 표본 대신 상태로 기다린다(아래).
            // (앱 타이머는 누름 처리 안에서 시작해 시험 시계보다 조금 늦다. 10.000초에 딱 맞춘 표본은
            //  그 전에 읽혀 "다시 시도 단추가 10초부터 보인다"가 흔들렸다.)
          }, { capture: true, once: true });
          window.finishStageAudit = () => {
            addShifts(observer.takeRecords());
            return { ...record, loading: !!notice(), retry: !!retry() };
          };
        });
        await page.getByRole('button', { name: '둘러보기', exact: true }).click();
        const card = page.getByRole('button', { name: new RegExp(share.title) });
        if (condition === '다시 시도') {
          // 다시 시도 단추가 실제로 보일 때까지 기다린다 — 10초 기준은 아래 단언이 잡는다.
          // (고정 10.000초 표본은 앱 타이머보다 먼저 읽혀 흔들렸다.)
          await page.waitForFunction(() => window.stageAudit.retryAt !== null);
          await page.locator('#stage-loading-failed').getByRole('button', { name: '다시 시도', exact: true }).click();
          assert.ok(shareRequests >= 1, '지연된 첫 요청이 실제로 시작되었다');
        }
        await page.getByRole('heading', { name: share.title, exact: true }).waitFor();
        if (condition === '다시 시도') assert.ok(shareRequests >= 2, '다시 시도로 목록을 다시 요청했다');
        const cover = await card.locator('img').elementHandle();
        await page.waitForFunction(img => img.complete && img.naturalWidth > 0 && img.checkVisibility({ opacityProperty: true, visibilityProperty: true }), cover);
        await page.waitForFunction(needsFastCheck => {
          const state = window.finishStageAudit();
          return state.before800At !== null && (!needsFastCheck || state.after800Observed) &&
            !state.loading && !state.retry;
        }, condition === '빠름');
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const result = await page.evaluate(() => window.finishStageAudit());
        console.log('#1026', condition, JSON.stringify(result));
        assert.ok(result.cls <= 0.1, '카드가 보인 뒤 자리 밀림은 0.1 이하다');
        // 800ms 직전까지 실제 관찰한 프레임에서는 안내가 보이면 안 된다.
        assert.ok(result.before800At !== null && result.before800At < 800,
          '0.8초 이전에 불러오는 중 안내의 비표시 상태를 관찰한다');
        assert.equal(result.before800Visible, false, '0.8초 직전 프레임에는 안내가 보이지 않는다');
        assert.equal(result.earlyLoading, false, '0.8초 이전 어느 프레임에서도 안내가 보이지 않는다');
        if (condition === '빠름') {
          assert.equal(result.after800Observed, true, '빠른 응답도 0.8초 이후 두 프레임까지 관찰한다');
          // 안내가 보인 시각은 내용이 준비된 시각보다 늦지 않다. 실행기가 느리면
          // 안내가 보일 수 있지만, 내용이 준비된 뒤에는 안내가 새로 보이지 않는다.
          assert.ok(result.loadingAt === null || result.loadingAt <= result.readyAt, '안내가 보인 시각은 내용이 준비된 시각보다 늦지 않다');
        } else {
          assert.ok(result.loadingAt >= 800 && result.shownAfter800,
            '0.8초가 지난 뒤 실제 화면에 불러오는 중 안내가 보인다');
          assert.equal(result.hasFrame, true, '안내에는 납작한 선보다 폭과 높이가 큰 자리 틀이 보인다');
          const { x, y, width, height } = result.box;
          const stage = await page.getByRole('main').boundingBox();
          assert.ok(x <= stage.x && y <= stage.y && x + width >= stage.x + stage.width && y + height >= stage.y + stage.height, '안내가 내용이 도착할 무대 자리를 차지한다');
        }
        if (condition === '다시 시도') assert.ok(result.retryAt >= 10000, '다시 시도 단추가 10초부터 보인다');
        else assert.equal(result.retryAt, null, '10초 전에 다시 시도 단추가 보이지 않는다');
        // 지연이 실제로 걸렸는지 확인한다 — 가로챈 모듈 요청이 0이면 주소를 잘못 잡아 지연이 걸리지 않은 것이다(#2304).
        assert.ok(intercepted > 0, '둘러보기 모듈 요청을 가로챈다(소스·번들 주소) — 0이면 지연이 걸리지 않는다');
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
});



test('두 칸 전환: 책/목록·선반/회전·보드 같은 크기와 모서리(1440·390)', {skip, timeout:180000}, async()=>{
 const server=await serve();const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true});
 try{
 for(const width of [1440,390])for(const theme of ['night','garden']){
  const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width,height:width===390?844:900}});
  await ctx.addInitScript(t=>localStorage.setItem('lt41.theme',t),theme);
  try{
   const configs=[
    ['/v41/views/track59-sketchbook.html','#book-display-inline',false],
    ['/v41/views/track59-sketchbook.html','#book-view-toggle',false],
    ['/v41/views/track32-bookshelf.html','#shelf-view-inline',false],
    ['/v41/views/track58-pinboard.html','.boardModeSwitch',false]
   ];
   for(const [url,selector,reveal] of configs){
    const page=await ctx.newPage();
    try{
      await page.goto(base+url,{waitUntil:'load',timeout:15000});
      // 공통 줄이 화면 도구를 접어 정리할 때까지 기다린 뒤 잰다(첫 그림 순간의 빈 칸은 화면 값이 아니다).
      await page.waitForFunction((sel)=>{
        const el=document.querySelector(sel);
        if(!el)return false;
        const bs=[...el.children].filter(n=>n.tagName==='BUTTON');
        return bs.length===2&&bs.every(b=>b.getBoundingClientRect().width>0);
      },selector,{timeout:10000});
      const data=await page.evaluate(({selector,reveal})=>{
        const parent=document.querySelector(selector);
        if(!parent)return null;
        if(reveal)parent.hidden=false;
        const buttons=[...parent.children].filter(n=>n.tagName==='BUTTON');
        const measure=(el)=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);return {width:r.width,height:r.height,radius:s.borderRadius}};
        return {group:measure(parent),buttons:buttons.map(measure)};
      },{selector,reveal});
      assert.ok(data,width+'/'+theme+'/'+selector+' 전환 없음');
      assert.equal(data.buttons.length,2);
      assert.ok(data.buttons[0].width>0&&data.buttons[0].height>0,width+'/'+theme+'/'+selector+' 빈 칸');
      assert.deepEqual(data.buttons[0],data.buttons[1],width+'/'+theme+'/'+selector+' 두 칸 치수');
    }finally{await page.close()}
   }
  }finally{await ctx.close()}
 }
 }finally{await browser.close();await new Promise(r=>server.close(r))}
});


// 화면 전체(머리줄 + 현재 보이는 책/서재/보드 iframe)를 함께 보며 같은 전환 두 벌을 금지한다.
test('화면 전환 단추 중복 0: 서재·책·보드 1440·390 밤·정원', {skip, timeout:180000}, async()=>{
 const server=await serve();
 const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true});
 const workspace={revision:1,state:{version:1,trees:[firstTree],prefs:{}},subject:'시험계정',writeSubjectBound:true,savedAt:'2026-11-23T00:00:00.000Z'};
 try{
  for(const [width,height] of [[1440,900],[390,844]])for(const theme of ['night','garden'])for(const screen of ['shelf','book','board']){
   const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width,height},reducedMotion:'reduce'});
   await ctx.addInitScript(t=>{localStorage.setItem('lt41.theme',t);localStorage.setItem('lt41.tips.firstTree','1')},theme);
   await ctx.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"items":[]}'}));
   await ctx.route('**/api/workspace**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(workspace)}));
   const page=await ctx.newPage();
   try{
    await page.goto(base+'/v41/?account=1#my/'+screen,{waitUntil:'load',timeout:20000});
    await page.waitForFunction(screen=>{
      const f=[...document.querySelectorAll('#view,#view-next')].find(f=>!f.hidden&&f.getClientRects().length>0);
      const target={shelf:'track32-bookshelf',book:'track59-sketchbook',board:'track58-pinboard'}[screen];
      try{return f?.contentWindow?.location?.pathname.includes(target)}catch{return false}
    },screen,{timeout:20000});
     // 주소가 바뀐 뒤 줄이 만들어지기 전을 재지 않는다 — 공통 줄과 전환 단추가 생길 때까지 기다린다(원인 대기).
     await page.waitForFunction(()=>{
       const f=[...document.querySelectorAll('#view,#view-next')].find(f=>!f.hidden&&f.getClientRects().length>0);
       try{
         const doc=f?.contentDocument;
         const bar=doc?.querySelector('.lt-screen-toolbar');
         return !!bar&&!!bar.querySelector('.lt-toolbar-tools')&&doc.querySelectorAll('.view-toggle,.boardModeSwitch,.shelf-view-inline').length>0;
       }catch{return false}
     },null,{timeout:20000});
    const result=await page.evaluate(()=>{
      const frame=[...document.querySelectorAll('#view,#view-next')].find(f=>!f.hidden&&f.getClientRects().length>0);
      const inner=frame.contentDocument;
      const visible=el=>{
        if(!el||el.hidden||el.getClientRects().length===0)return false;
        const box=el.getBoundingClientRect();
        if(box.width===0||box.height===0)return false;
        for(let n=el;n;n=n.parentElement){
          const st=n.ownerDocument.defaultView.getComputedStyle(n);
          if(st.display==='none'||st.visibility==='hidden'||st.opacity==='0')return false;
        }
        return true;
      };
      const groups=[...document.querySelectorAll('.view-toggle,.boardModeSwitch,.shelf-view-inline'),
                    ...inner.querySelectorAll('.view-toggle,.boardModeSwitch,.shelf-view-inline')]
        .filter(el=>visible(el))
        .map(el=>[...el.children].filter(x=>x.tagName==='BUTTON').map(x=>x.textContent.trim()).join('|'))
        .filter(Boolean);
      return {
        groups,
        shelfInside:visible(inner.getElementById('shelf-view-inline')),
        bookInside:visible(inner.getElementById('book-display-inline')),
        bookPages:visible(inner.getElementById('book-view-toggle')),
        boardInside:visible(inner.querySelector('.boardModeSwitch'))
      };
    });
    const prefix=width+'/'+theme+'/'+screen;
    assert.equal(new Set(result.groups).size,result.groups.length,prefix+' 같은 전환이 두 곳에 보인다: '+JSON.stringify(result.groups));
    if(screen==='shelf'){
      assert.equal(result.shelfInside,true,prefix+' 도구 줄 전환 보임(머리줄 토글은 걷어냈다)');
      assert.equal(result.groups.filter(s=>s==='선반|회전').length,1,prefix+' 서재 전환 단추는 반드시 한 벌');
    }
    if(screen==='book'){
      assert.equal(result.bookInside,true,prefix+' 책의 책/목록 전환 유지');
      assert.equal(result.groups.filter(s=>s==='1장|2장').length,1,prefix+' 책의 1장/2장 전환 유지');
      assert.equal(result.groups.filter(s=>s==='책|목록').length,1,prefix+' 책/목록 전환 한 벌');
    }
    if(screen==='board')assert.equal(result.boardInside,true,prefix+' 보드 전환 유지');
   }finally{await ctx.close()}
  }
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve))}
});


// #1026: 최초 진입의 셸 머리줄과 빈 화면 자리가 뒤늦게 밀리지 않는지 실제 렌더링으로 검증한다.
test('#1026 서재·책·보드 390 첫 진입 CLS 0.01 이하', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  const base = 'http://127.0.0.1:' + server.address().port;
  try {
    const context = await browser.newContext({ locale: 'ko-KR', viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    await context.addInitScript(() => {
      window.__firstLoadShifts1026 = [];
      try {
        const rect = r => ({ x: r.x, y: r.y, width: r.width, height: r.height });
        new PerformanceObserver(list => {
          for (const e of list.getEntries()) if (!e.hadRecentInput) {
            window.__firstLoadShifts1026.push({
              value: e.value, time: e.startTime,
              sources: (e.sources || []).map(s => ({
                node: s.node?.id || s.node?.className || s.node?.nodeName || '?',
                previousRect: rect(s.previousRect), currentRect: rect(s.currentRect)
              }))
            });
          }
        }).observe({ type: 'layout-shift', buffered: true });
      } catch {}
    });
    await context.route('**/api/**', route => route.fulfill({
      status: 401, contentType: 'application/json', body: '{"error":"unauthorized"}'
    }));
    const page = await context.newPage();
    for (const screen of ['shelf', 'book', 'board']) {
      await page.goto(base + '/v41/?account=1#my/' + screen, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(2500);
      const result = await page.evaluate(() => ({
        screen: document.documentElement.dataset.ltShellEntry,
        cls: (window.__firstLoadShifts1026 || []).reduce((sum, e) => sum + e.value, 0),
        shifts: window.__firstLoadShifts1026 || [],
        header: document.querySelector('.app-header')?.getBoundingClientRect().height,
        stage: document.querySelector('#stage')?.getBoundingClientRect().height
      }));
      assert.equal(result.screen, screen, screen + ': 최초 경로가 첫 스타일에서 확인되어야 합니다');
      assert.ok(result.stage > 0 && result.header > 0, screen + ': 실제 화면이 렌더링되어야 합니다');
      assert.ok(result.cls <= 0.01, screen + ' 390 첫 진입 CLS ' + result.cls.toFixed(6) + ' > 0.01: ' + JSON.stringify(result.shifts.filter(e => e.value > 0.001)));
    }
    await context.close();
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});
