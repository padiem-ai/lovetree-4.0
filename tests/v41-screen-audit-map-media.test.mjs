// 도구 줄·세로 영상·선택 탭 대비
// #1961: v41-screen-audit.test.mjs 를 주제별로 나눈 파일이다 — 시험 본문·단정·기준값은 그대로다.

import { test, assert, existsSync, mkdirSync, readFileSync, writeFileSync, join, fileURLToPath, serve, auditPage, failuresOf, roleStyleFn, assertRolePair, assertOutlinePair, createTree, addMoment, observeFrameMatrix, observationTree, observationRoutes, EventEmitter, listenOnSafePort, openHeaderSettings, clickToolbarTreeChoice, treeChoiceExpanded, treeChoiceFocused, chromium, skip, REQUIRE, SCREEN_AUDIT_CAPTURE_DIR, screenAuditCapture, relL, pairContrast, KNOWN, MINE_POSTS, COMMUNITY_CARDS, knownHit, THUMB, VIDEO_TITLE, tree, shareHost, homeHost, graphHost, raiseToast, lowerToast, firstTree, twoMomentTree, fiveMomentTree, graphTree, thumbTree, frameOf, frameUrls, readyFrame, headerEdges, fakeServer } from './helpers/screen-audit-fixtures.mjs';
import { clickCommunityTab } from './helpers/community-tab.mjs';


// #1489(#1452·#1497 1번): 도구 줄 — 다섯 화면 위끝 같음(트리만 4px 위였다), 단추 누름 영역 44px 이상, 긴 트리 이름이 칸 밖으로 넘치지 않음,
// 고른 트리 고르기의 올림 테두리. 서재·트리·보드·책·지도 × 390·1440 × 밤·정원, 가짜 기록·응답 대체만 쓴다.
test('#1489 도구 줄: 다섯 화면 위끝 차 0px·누름 44px 이상·긴 이름 칸 안·고른 상태 올림 테두리', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve({}, {port:Number(process.env.LT_SESSION_PORT || 0)});
  const browser = await chromium.launch({ headless: true });
  const base = 'http://127.0.0.1:' + server.address().port;
  const LONG = '아주아주아주 길어서 도구 줄 칸과 목록 칸에 다 들어가지 않는 러브트리 이름 시험 열두 글자 더 더 더';
  const make = (title) => {
    let tree = createTree({ subject: title, title, date: '2026-11-01', emotion: '설렘', note: '시험 기록', url: 'https://youtu.be/dQw4w9WgXcQ' }, '2026-11-01T00:00:00.000Z');
    for (let i = 1; i < 4; i++) tree = addMoment(tree, { title: '순간 ' + i, note: '메모', emotion: '기쁨', date: '2026-11-0' + (i + 1), url: 'https://youtu.be/dQw4w9WgXcQ' }, tree.moments[0].id, '2026-11-0' + (i + 1) + 'T00:00:00.000Z');
    return tree;
  };
  const workspace = { revision: 1, state: { version: 1, trees: [make(LONG), make('봄날의 기억'), make('짧은 이름')], prefs: {} }, subject: 'qa-fake', writeSubjectBound: true, savedAt: '2026-11-23T00:00:00.000Z' };
  try {
    for (const width of [1440, 844, 390]) for (const theme of ['night', 'garden']) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
      await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); localStorage.setItem('lt41.discoverAsked', JSON.stringify(['x'])); } catch {} }, theme);
      await ctx.route('**/api/**', async (route) => {
        const p = new URL(route.request().url()).pathname;
        if (p === '/api/workspace') return route.fulfill({ status: 200, json: route.request().method() === 'PUT' ? { ok: true, revision: 2 } : workspace });
        if (p === '/api/account') return route.fulfill({ status: 200, json: { ok: true, email: 'qa@example.invalid', subject: workspace.subject } });
        if (/\/discover$/.test(p)) return route.fulfill({ status: 200, json: { ok: true, discover: true } });
        return route.fulfill({ status: 200, json: { ok: true, items: [] } });
      });
      const page = await ctx.newPage();
      const tops = {};
      let pressedSeen = 0;
      for (const screen of ['shelf', 'tree', 'board', 'book', 'network']) {
        const tag = width + '·' + theme + '·' + screen;
        await page.goto(base + '/v41/?account=1#my/' + screen, { waitUntil: 'load' });
        await page.waitForSelector('iframe#view', { timeout: 15000 });
        await page.waitForTimeout(2500);
        const views={shelf:'track32-bookshelf',tree:'track61-tree',board:'track58-pinboard',book:'track59-sketchbook',network:'track56-network'};
        await page.waitForFunction(v=>document.querySelector('#view')?.contentWindow?.location.href.includes(v),views[screen],{timeout:15000});
        const frame = await (await page.$('#view')).contentFrame();
        await frame.waitForSelector('.lt-toolbar-tree-choice',{state:'visible',timeout:15000});
        const offset = (await page.locator('iframe#view').boundingBox()).y;
        const value = await frame.evaluate(() => {
          const bar = document.querySelector('.lt-screen-toolbar');
          const barRect = bar.getBoundingClientRect();
          const buttons = [...bar.querySelectorAll('button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(b).visibility !== 'hidden'; });
          const hit = buttons.map((b) => {
            const r = b.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
            const on = (y) => { const e = document.elementFromPoint(cx, y); return !!e && (e === b || b.contains(e)); };
            let up = 0, down = 0;
            for (let d = 1; d <= 30 && on(cy - d); d++) up = d;
            for (let d = 1; d <= 30 && on(cy + d); d++) down = d;
            return { name: (b.id || b.className || b.tagName) + ':' + (b.textContent || '').trim().slice(0, 6), px: up + down + 1 };
          });
          const choice = bar.querySelector('.lt-toolbar-tree-choice');
          const name = bar.querySelector('.lt-toolbar-tree-name');
          const cr = choice && choice.getBoundingClientRect();
          return { top: barRect.top, hit, choiceRight: cr && cr.right, barRight: barRect.right, nameText: name ? name.textContent : '',
            pressed: choice && choice.getAttribute('aria-pressed'), overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth };
        });
        // #1526: 공통 선택 표시와 실제 간격을 검증한다.
        const styles = await frame.evaluate(() => {
          const bar = document.querySelector('.lt-screen-toolbar');
          const more = bar.querySelector('.lt-toolbar-more');
          if (more && !more.hidden) more.click();
          const groupSelector = '.view-toggle,.shelf-view-inline,.boardModeSwitch,.view-switch';
          const visible = e => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
          const read = e => {
            const c = getComputedStyle(e), r = e.getBoundingClientRect();
            let bg = e;
            while (bg && getComputedStyle(bg).backgroundColor === 'rgba(0, 0, 0, 0)') bg = bg.parentElement;
            const background = bg ? getComputedStyle(bg).backgroundColor : getComputedStyle(document.documentElement).backgroundColor;
            return { color:c.color, background:c.backgroundColor, effectiveBg:background, border:c.borderTopColor, borderWidth:c.borderTopWidth, height:r.height, x:r.x, right:r.right, group:e.matches(groupSelector) };
          };
          const selected = [...bar.querySelectorAll(groupSelector)].filter(visible).flatMap(g=>[...g.querySelectorAll('button:is([aria-pressed=true],[aria-checked=true])')].filter(visible).map(read));
          const chip = bar.querySelector('button.lt-toolbar-tree-choice[aria-pressed=true]');
          const items = [...bar.querySelector('.lt-toolbar-tools').children].filter(visible).map(read).sort((a,b)=>a.x-b.x);
          const reset = bar.querySelector('#boardResetOrderBtn');
          return {selected,chip:chip && read(chip),items,reset:reset && !reset.hidden ? {group:reset.parentElement.matches('.boardModeSwitch'),border:getComputedStyle(reset).borderLeftColor} : null};
        });
        const accent = theme === 'garden' ? 'rgb(152, 80, 94)' : 'rgb(255, 230, 166)';
        for (const selected of styles.selected) {
          assert.equal(selected.background,'rgba(0, 0, 0, 0)',tag+' 선택 채움');
          assert.equal(selected.color,accent,tag+' 선택 글자');
          assert.equal(selected.border,accent,tag+' 선택 테두리');
          assert.equal(selected.borderWidth,'1px',tag+' 테두리 두께');
          assert.equal(selected.height,36,tag+' 선택 높이');
          assert.ok(pairContrast(selected.color,selected.effectiveBg)>=4.5,tag+' 글자 대비');
          assert.ok(pairContrast(selected.border,selected.effectiveBg)>=3,tag+' 테두리 대비');
        }
        if (styles.chip && theme === 'night') {
          assert.equal(styles.chip.color,accent,tag+' 밤 트리 글자');
          assert.equal(styles.chip.border,accent,tag+' 밤 트리 테두리');
          assert.ok(pairContrast(styles.chip.color,styles.chip.background)>=4.5,tag+' 트리 글자 대비');
          assert.ok(pairContrast(styles.chip.border,styles.chip.background)>=3,tag+' 트리 테두리 대비');
        }
        if (styles.chip && theme === 'garden') assert.equal(styles.chip.background,accent,tag+' 정원 트리 채움');
        for (let i=1;i<styles.items.length;i++) {
          const a=styles.items[i-1], b=styles.items[i];
          // 390 트리 화면은 긴 이름 칩에 폭을 주려고 도구 간격을 4px로 둔다(#2489). 그 밖의 화면은 8px.
          const expectedGap = a.group||b.group ? 16 : (screen==='tree' && width===390 ? 4 : 8);
          assert.ok(Math.abs(b.x-a.right-expectedGap)<=0.6,tag+' 도구 간격 '+(b.x-a.right));
        }
        if(styles.reset) assert.ok(styles.reset.group,tag+' 처음대로 묶음');
        await frame.evaluate(()=>{const menu=document.querySelector('.lt-toolbar-menu');if(menu&&!menu.hidden) document.querySelector('.lt-toolbar-more').click()});
        tops[screen] = value.top + offset;
        assert.ok(value.hit.length > 0, tag + ': 도구 줄 단추가 없다');
        for (const h of value.hit) assert.ok(h.px >= 44, tag + ' 누름 영역 ' + h.px + 'px < 44px: ' + h.name);
        assert.ok(value.choiceRight <= value.barRight + 0.5, tag + ' 트리 고르기가 도구 줄 밖으로 넘친다');
        assert.ok(value.choiceRight - 0 <= (width === 390 ? 260 : 450), tag + ' 긴 이름이 트리 고르기 칸을 넓힌다: 오른쪽 끝 ' + value.choiceRight);
        assert.equal(value.overflowX, 0, tag + ' 가로 넘침');
        // 고른 상태(aria-pressed=true)의 올림 테두리 — 마우스를 올리면 테두리 색이 바뀐다.
        // #2134: 펼친 책(서재 리더) 머리줄에도 같은 클래스 단추가 있으므로 도구 줄 쪽을 가리킨다.
        if (value.pressed === 'true' && await frame.locator('.lt-screen-toolbar button.lt-toolbar-tree-choice').isEnabled()) {
          const pick = frame.locator('.lt-screen-toolbar button.lt-toolbar-tree-choice');
          await page.mouse.move(2, 400);
          await page.waitForTimeout(300);
          const idle = await pick.evaluate((b) => getComputedStyle(b).boxShadow);
          await pick.hover();
          await page.waitForTimeout(300);
          const over = await pick.evaluate((b) => { const s = getComputedStyle(b); const probe = document.createElement('i'); probe.style.borderColor = 'var(--lt-role-hover-border)'; probe.style.borderStyle = 'solid'; document.body.append(probe); const want = getComputedStyle(probe).borderColor; probe.remove(); return { border: s.borderColor, shadow: s.boxShadow, want }; });
          assert.equal(idle, 'none', tag + ' 올리지 않았는데 고리가 있다: ' + idle);
          assert.ok(over.shadow !== 'none' && over.shadow.includes(over.want), tag + ' 고른 트리 고르기에 마우스를 올려도 올림 테두리(고리)가 안 보인다: ' + over.shadow);
          await page.mouse.move(2,400);
          await page.keyboard.press('Tab');
          await pick.focus();
          const focus=await pick.evaluate(async b=>{await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const c=getComputedStyle(b);return {visible:b.matches(':focus-visible'),width:c.outlineWidth,style:c.outlineStyle,color:c.outlineColor,border:c.borderColor}});
          assert.ok(focus.visible && parseFloat(focus.width)>=2 && focus.style!=='none' && focus.color!==focus.border,tag+' 키보드 초점 구분 '+JSON.stringify(focus));
          pressedSeen++;
        }
      }
      const list = Object.values(tops);
      assert.equal(Math.max(...list) - Math.min(...list), 0, width + '·' + theme + ' 다섯 화면 도구 줄 위끝이 다르다: ' + JSON.stringify(tops));
      assert.ok(pressedSeen > 0, width + '·' + theme + ' 고른 상태 트리 고르기를 한 번도 못 봤다');
      // 서재: 트리 고르기 목록 — 긴 이름은 줄임표, 순간 수·✓는 목록 칸 안에 보인다.
      await page.goto(base + '/v41/?account=1#my/shelf', { waitUntil: 'load' });
      await page.waitForSelector('iframe#view', { timeout: 15000 });
      await page.waitForTimeout(2500);
      await clickToolbarTreeChoice(page);
      await page.waitForSelector('.tree-popover.lt-toolbar-picker:not([hidden]) .tree-item[data-tree-id]', { timeout: 10000 });
      const picker = await page.evaluate(() => {
        const pop = document.querySelector('.tree-popover.lt-toolbar-picker'); const pr = pop.getBoundingClientRect();
        return [...pop.querySelectorAll('.tree-item[data-tree-id]')].map((item) => {
          const ir = item.getBoundingClientRect(); const count = item.querySelector('.tree-count').getBoundingClientRect(); const check = item.querySelector('.tree-check');
          const cr = check && check.getBoundingClientRect();
          return { itemOut: ir.right - pr.right, countIn: count.width > 0 && count.left >= pr.left && count.right <= pr.right + 0.5, checkIn: !cr || (cr.right <= pr.right + 0.5), ellipsis: getComputedStyle(item.querySelector('.tree-name')).textOverflow };
        });
      });
      assert.ok(picker.length >= 3, width + '·' + theme + ' 목록에 트리가 ' + picker.length + '개뿐');
      for (const row of picker) {
        assert.ok(row.itemOut <= 0.5, width + '·' + theme + ' 목록 줄이 칸 밖으로 ' + row.itemOut + 'px 넘친다');
        assert.ok(row.countIn && row.checkIn, width + '·' + theme + ' 순간 수·✓가 목록 칸 안에 안 보인다');
        assert.equal(row.ellipsis, 'ellipsis');
      }
      await ctx.close();
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

// #2047: UI 글꼴이 첫 그림 뒤에 와도 도구 줄 안 단추의 폭·자리가 그대로다(서재·트리·책·지도. 보드는 v41-board-pinboard-582 가 본다).
// 글꼴 파일 응답을 붙잡아 '대체 글꼴로 그려진 때'를 만들고, 풀어 준 뒤 글꼴이 다 온 때와 견준다. 가짜 기록·응답 대체만 쓴다.
// 트리의 '전체 보기' 단추(#1903에서 글자가 바뀜)도 같다 — 폭이 글꼴 전후로 같아야 그 왼쪽 '뿌리로'의 자리도 그대로다.
test('#2047 도구 줄: 글꼴이 늦게 와도 서재·트리·책·지도의 줄 안 단추 폭·자리가 그대로다(1440 밤·정원, 390 정원)', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve({}, {port:Number(process.env.LT_SESSION_PORT || 0)});
  const browser = await chromium.launch({ headless: true });
  const base = 'http://127.0.0.1:' + server.address().port;
  let tree = createTree({ subject: '봄날의 기억', title: '봄날의 기억', date: '2026-11-01', emotion: '설렘', note: '시험 기록', url: 'https://youtu.be/dQw4w9WgXcQ' }, '2026-11-01T00:00:00.000Z');
  for (let i = 1; i < 4; i++) tree = addMoment(tree, { title: '순간 ' + i, note: '메모', emotion: '기쁨', date: '2026-11-0' + (i + 1), url: 'https://youtu.be/dQw4w9WgXcQ' }, tree.moments[0].id, '2026-11-0' + (i + 1) + 'T00:00:00.000Z');
  const workspace = { revision: 1, state: { version: 1, trees: [tree], prefs: {} }, subject: 'qa-fake', writeSubjectBound: true, savedAt: '2026-11-23T00:00:00.000Z' };
  const views = { shelf: 'track32-bookshelf', tree: 'track61-tree', book: 'track59-sketchbook', network: 'track56-network' };
  // [줄 바로 아래 자식 고르개, 자리(x)도 보는가]
  const targets = {
    shelf: [['#shelf-view-inline', true], ['#shelfNewTree', true]],
    tree: [['#goRoot', true], ['#goFit', true], ['#zoomOut', true], ['#zoomIn', true], ['#fullscreenBtn', true]],
    book: [['#book-display-inline', true], ['#book-view-toggle', true], ['#lensBtn', true], ['#playAllBtn', true]],
    network: [['.view-switch', true], ['#focusFirst', true], ['#mapPlayBtn', true], ['#mapFlyBtn', true]]
  };
  try {
    for (const [width, theme] of [[1440, 'night'], [1440, 'garden'], [390, 'garden']]) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
      let releaseFonts = () => {};
      let fontsHeld = Promise.resolve();
      try {
        await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); localStorage.setItem('lt41.discoverAsked', JSON.stringify(['x'])); } catch {} }, theme);
        await ctx.route('**/api/**', async (route) => {
          const p = new URL(route.request().url()).pathname;
          if (p === '/api/workspace') return route.fulfill({ status: 200, json: route.request().method() === 'PUT' ? { ok: true, revision: 2 } : workspace });
          if (p === '/api/account') return route.fulfill({ status: 200, json: { ok: true, email: 'qa@example.invalid', subject: workspace.subject } });
          if (/\/discover$/.test(p)) return route.fulfill({ status: 200, json: { ok: true, discover: true } });
          return route.fulfill({ status: 200, json: { ok: true, items: [] } });
        });
        await ctx.route('**/*.woff2', async (route) => { await fontsHeld; await route.continue().catch(() => {}); });
        const page = await ctx.newPage();
        for (const screen of Object.keys(targets)) {
          const tag = width + '·' + theme + '·' + screen;
          releaseFonts();
          fontsHeld = new Promise((ok) => { releaseFonts = ok; });
          await page.goto(base + '/v41/?account=1#my/' + screen, { waitUntil: 'domcontentloaded' });
          await page.waitForSelector('iframe#view', { timeout: 15000 });
          await page.waitForFunction(v => document.querySelector('#view')?.contentWindow?.location.href.includes(v), views[screen], { timeout: 15000 });
          const frame = await (await page.$('#view')).contentFrame();
          await frame.waitForSelector('.lt-toolbar-tree-choice', { state: 'visible', timeout: 15000 });
          const measure = () => frame.evaluate((list) => {
            const out = {};
            for (const [selector] of list) {
              const el = document.querySelector('.lt-screen-toolbar .lt-toolbar-tools>' + selector);
              if (!el) continue;
              const r = el.getBoundingClientRect();
              if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') continue;
              out[selector] = { x: Math.round(r.x * 10) / 10, w: Math.round(r.width * 10) / 10 };
            }
            return { out, uiFont: [...document.fonts].some((face) => /Pretendard/.test(face.family) && face.status === 'loaded') };
          }, targets[screen]);
          // 도구 줄이 다 차려질 때까지 기다린다 — 0.3초 간격으로 세 번 이어 같은 값이면 자리 잡은 것으로 본다.
          let first = await measure(), steady = 0;
          for (let i = 0; i < 40 && steady < 2; i++) {
            await page.waitForTimeout(300);
            const next = await measure();
            steady = Object.keys(next.out).length && JSON.stringify(next.out) === JSON.stringify(first.out) ? steady + 1 : 0;
            first = next;
          }
          assert.ok(steady >= 2 && Object.keys(first.out).length > 0, tag + ' 줄 안 단추가 자리를 잡았다 — ' + JSON.stringify(first.out));
          assert.equal(first.uiFont, false, tag + ' 시험 조건 — 이때는 UI 글꼴이 아직 오지 않아 대체 글꼴로 그려져 있다');
          releaseFonts();
          await frame.waitForFunction(() => [...document.fonts].some((face) => /Pretendard/.test(face.family) && face.status === 'loaded'), null, { timeout: 30000 });
          await frame.evaluate(() => document.fonts.ready);
          await page.waitForTimeout(500);
          const last = await measure();
          for (const [selector, withX] of targets[screen]) {
            const a = first.out[selector], b = last.out[selector];
            assert.equal(!!a, !!b, tag + ' ' + selector + ' 는 글꼴이 오기 전과 뒤에 똑같이 줄 안에 있다(또는 똑같이 없다)');
            if (!a) continue;
            assert.ok(Math.abs(a.w - b.w) <= 0.5, tag + ' ' + selector + ' 폭이 글꼴 전후로 같다 — ' + a.w + ' → ' + b.w);
            if (withX) assert.ok(Math.abs(a.x - b.x) <= 0.5, tag + ' ' + selector + ' 자리가 글꼴 전후로 같다 — ' + a.x + ' → ' + b.x);
          }
        }
      } finally { releaseFonts(); await ctx.close(); }
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});


// #1084: 로그인 첫 화면의 세로 쇼츠는 미디어 칸 양쪽에 원본 썸네일의 회색 여백을 남기면 안 된다.
// 화면 전체 PNG의 실제 픽셀도 검사한다. 화면 크기와 대기 시간은 공통 시험 기준을 그대로 쓴다.
test('#1084 세로 영상 첫 화면의 미디어 칸에는 회색 여백이 없다(정원·밤, 390·1440, 재생 전후)', {skip: REQUIRE ? false : skip, timeout: 90000}, async () => {
  if (skip) assert.fail(skip);
  const input = {subject: '세로 영상 확인', title: '첫 사진', date: '2026-11-20', emotion: '기쁨', note: '기록', url: ''};
  let tree = createTree(input, '2026-11-20T10:00:00.000Z');
  tree = addMoment(tree, {...input, title: '세로 쇼츠 마지막 순간', date: '2026-11-23', url: 'https://www.youtube.com/shorts/9NXOCr-T8LU'}, tree.moments[0].id, '2026-11-23T10:00:00.000Z');
  const workspace = {revision: 1, state: {version: 1, trees: [tree], prefs: {displayName: '시험 계정'}}, subject: 'visual-audit-fake', writeSubjectBound: true, savedAt: '2026-11-23T10:00:00.000Z'};
  // 회청색으로 레터박싱된 가로 썸네일: 가운데에만 세로 영상이 있는 실제 실패 조건.
  const thumb = '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360"><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="#a24e75"/><stop offset=".5" stop-color="#edb24d"/><stop offset="1" stop-color="#783e83"/></linearGradient></defs><rect width="480" height="360" fill="#465267"/><rect x="138.75" width="202.5" height="360" fill="url(#g)"/><circle cx="240" cy="130" r="53" fill="#e4f5ed"/><path d="M170 320 L240 195 L310 320" fill="#e14b60"/></svg>';
  const server = await serve(), base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({headless: true});
  try {
    for (const theme of ['garden', 'night']) for (const width of [1440, 390]) {
      const ctx = await browser.newContext({ locale: 'ko-KR',viewport: {width, height: width === 390 ? 844 : 900}, reducedMotion: 'reduce', deviceScaleFactor: 1});
      try {
        await ctx.addInitScript(t => {
          localStorage.setItem('lt41.theme', t);
          localStorage.setItem('lt41.tips.firstTree', '1');
          localStorage.setItem('lt41.home.cards', 'mine');
          // #1084: 오늘 날짜가 시험 순간의 한 달·1년 전과 겹치면 '다시 만난 순간' 카드가 최근 순간 카드를 대신한다 —
          // 재는 것은 세로 영상 미디어 칸이므로 그 카드는 오늘 닫은 상태로 둔다(시험 기대는 그대로).
          const d = new Date(), pad = n => String(n).padStart(2, '0');
          localStorage.setItem('lt41.memoryDayDismissed', d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()));
        }, theme);
        await ctx.route('**/*', r => {
          const url = new URL(r.request().url());
          if (url.hostname === 'i.ytimg.com') return url.pathname.endsWith('/hqdefault.jpg')
            ? r.fulfill({status: 200, contentType: 'image/svg+xml', body: thumb}) : r.abort();
          if (url.origin !== base) return r.abort();
          if (url.pathname === '/api/workspace') return r.fulfill({status: 200, json: workspace});
          if (url.pathname === '/api/community/stats') return r.fulfill({status: 200, json: {trees: 8, moments: 21}});
          if (url.pathname.startsWith('/api/')) return r.fulfill({status: 200, json: {ok: true, items: []}});
          return r.continue();
        });
        const page = await ctx.newPage();
        await page.goto(base + '/v41/?account=1#home', {waitUntil: 'load'});
        await page.waitForFunction(() => window.LT41?.trees?.length === 1, null, {timeout: 15000});
        const media = page.frameLocator('#view').locator('.recent-media.vertical');
        await media.locator('.recent-thumb').waitFor({state: 'visible', timeout: 15000});
        await page.waitForFunction(() => {
          const m = document.querySelector('#view')?.contentDocument?.getElementById('orbit')?.shadowRoot?.querySelector('.recent-media.vertical');
          return m?.dataset.recentState === 'ready' && m.querySelector('img')?.naturalWidth > 0;
        }, null, {timeout: 15000});
        const geometry = await page.evaluate(() => {
          const m = document.querySelector('#view').contentDocument.getElementById('orbit').shadowRoot.querySelector('.recent-media.vertical');
          const layer = m.querySelector('.lt-video-thumb-backdrop');
          const pre = getComputedStyle(layer), r = m.getBoundingClientRect(), b = layer.getBoundingClientRect();
          return {media: [r.width, r.height], background: {width:b.width,height:b.height,fit:pre.objectFit,hidden:layer.getAttribute('aria-hidden')}};
        });
        assert.equal(geometry.background.fit,'cover','세로 썸네일 배경이 있다');
        assert.equal(geometry.background.hidden,'true','흐림 층은 장식이다');
        assert.ok(geometry.background.width >= geometry.media[0] && geometry.background.height >= geometry.media[1], '흐림 층이 미디어 칸 전체를 덮는다: ' + JSON.stringify(geometry));
        for (const playing of [false, true]) {
          if (playing) {
            await media.locator('[data-recent-play]').click();
            // 첫 화면의 재생 단추는 카드 위에 전체 미디어 뷰어를 연다.
            await media.locator('.recent-frame').waitFor({state: 'attached', timeout: 10000});
            assert.equal(await page.frameLocator('#view').locator('#mediaViewerHome').getAttribute('aria-hidden'), 'true', '재생 뷰어가 열린다');
          }
          if (process.env.LT_1084_CAPTURE_DIR) await page.screenshot({path: join(process.env.LT_1084_CAPTURE_DIR, `${playing ? 'playing' : 'after'}-${width}-${theme}.png`), animations: 'disabled'});
          const snap = await media.screenshot({animations: 'disabled'});
          const pixels = await page.evaluate(async data => {
            const bmp = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob());
            const canvas = new OffscreenCanvas(bmp.width, bmp.height), cx = canvas.getContext('2d');
            cx.drawImage(bmp, 0, 0);
            const rgba = cx.getImageData(0, 0, bmp.width, bmp.height).data;
            let gray = 0; const samples = [];
            for (let y = Math.floor(bmp.height * .4); y < Math.ceil(bmp.height * .6); y++) {
              for (let x = 5; x < bmp.width - 5; x++) {
                const i = (y * bmp.width + x) * 4;
                const [r,g,b] = [rgba[i], rgba[i+1], rgba[i+2]];
                // 재현 썸네일의 회청색 띠 (#465267) 및 흐림·혼합된 회청색.
                if (b > r + 5 && g > r + 2 && b > g + 4) {
                  gray++; if (samples.length < 3) samples.push({x,y,r,g,b});
                }
              }
            }
            return {gray, samples};
          }, snap.toString('base64'));
          console.log('#1084', width, theme, playing ? '재생' : '재생 전', JSON.stringify({geometry, pixels}));
          assert.equal(pixels.gray, 0, width + ' ' + theme + ' ' + (playing ? '재생' : '재생 전') + ': 미디어 칸의 회청색 픽셀 0 (현재 ' + pixels.gray + ', ' + JSON.stringify(pixels.samples) + ')');
        }
        // 공용 책·보드 렌더러도 가로 썸네일의 회색 여백을 다시 노출하지 않는다.
        if (theme === 'night' && width === 1440) {
          await page.keyboard.press('Escape');
          await media.locator('.recent-frame').waitFor({state:'detached', timeout: 3000});

          // 순간 목록과 궤도 카드 상세도 같은 썸네일을 사용한다.
          await page.evaluate(() => {
            const root = document.querySelector('#view').contentDocument.getElementById('orbit').shadowRoot;
            root.querySelector('[data-do=moments]').click();
          });
          for (const slot of ['moment-list', 'orbit-detail']) {
            if (slot === 'orbit-detail') {
              await page.evaluate(() => {
                const root = document.querySelector('#view').contentDocument.getElementById('orbit').shadowRoot;
                root.querySelector('.orbit-dialog[open] [data-next]').click();
              });
            }
            const locator = page.frameLocator('#view').locator(slot === 'moment-list'
              ? '.orbit-dialog[open] .index-row-thumb.is-vertical'
              : '.orbit-dialog[open] .detail-vertical-stage');
            await locator.waitFor({state: 'visible', timeout: 15000});
            // #2631: 상세는 열면 바로 재생이라 세로 순간도 임베드(9:16 틀)가 들어간다 — 썸네일 배경층은 목록 칸에만 남는다.
            const hasFrame = await locator.locator('iframe').count().then(n => n > 0);
            if (!hasFrame) await locator.locator('.lt-video-thumb-backdrop').waitFor({state:'attached'});
            if (process.env.LT_1084_CAPTURE_DIR) await page.screenshot({path: join(process.env.LT_1084_CAPTURE_DIR, `${slot}-after-${width}-${theme}.png`), animations: 'disabled'});
            const info = await locator.evaluate(el => {
              const layer = el.querySelector('.lt-video-thumb-backdrop');
              return {fit:layer&&getComputedStyle(layer).objectFit, hidden:layer?.getAttribute('aria-hidden')};
            });
            if (!hasFrame) assert.deepEqual(info,{fit:'cover',hidden:'true'},slot + ': 장식 배경 사용');
            const png = await locator.screenshot({animations: 'disabled'});
            const count = await page.evaluate(async b64 => {
              const blob = await (await fetch('data:image/png;base64,' + b64)).blob();
              const bmp = await createImageBitmap(blob), cv = new OffscreenCanvas(bmp.width, bmp.height), cx = cv.getContext('2d');
              cx.drawImage(bmp, 0, 0);
              const pix = cx.getImageData(0, 0, bmp.width, bmp.height).data; let gray = 0;
              for(let y=Math.floor(bmp.height*.4);y<Math.ceil(bmp.height*.6);y++)
                for(let x=5;x<bmp.width-5;x++){const i=(y*bmp.width+x)*4, r=pix[i],g=pix[i+1],b=pix[i+2];if(b>r+5&&g>r+2&&b>g+4)gray++}
              return gray;
            }, png.toString('base64'));
            console.log('#1084 공용', slot, JSON.stringify({...info, gray: count}));
            assert.equal(count, 0, slot + ': 미디어 칸 회청색 픽셀 0');
          }
          await page.evaluate(() => {
            const root = document.querySelector('#view').contentDocument.getElementById('orbit').shadowRoot;
            root.querySelector('.orbit-dialog[open] [data-do=close]').click();
          });
          for (const slot of ['book', 'board']) {
            await page.evaluate(({id, slot}) => { location.hash = 'my/' + slot + '?tree=' + id; }, {id: tree.id, slot});
            const screenshotSelector = slot === 'book' ? '#rightPage .yt-play.is-remote-vertical' : '.lt-media[data-lt-vertical="1"] .lt-yt-preview';
            const locator = page.frameLocator('#view').locator(screenshotSelector);
            // 기존 15초 준비 상한 안에서 요소 표시와 이미지 로딩을 함께 확인한다.
            const readyDeadline = Date.now() + 15000;
            await locator.waitFor({state: 'visible', timeout: 15000});
            const ready = await page.waitForFunction(selector => {
              // 판정할 때 iframe 안의 현재 요소를 다시 찾아 오래된 DOM 참조를 피한다.
              const frame = document.getElementById('view'), doc = frame?.contentDocument;
              const el = doc?.querySelector(selector);
              const layer = el?.querySelector('.lt-video-thumb-backdrop');
              const pic = el?.querySelector('img');
              const css = layer ? doc.defaultView.getComputedStyle(layer) : null;
              if (!el?.getClientRects().length || !(pic?.naturalWidth > 0) || css?.objectFit !== 'cover') return false;
              window.__lt1084Tracked = {node: el, frame: frame.contentWindow, document: doc, href: frame.contentWindow.location.href};
              const r = el.getBoundingClientRect();
              return {image: pic.currentSrc || '', loaded: true, fit: css.objectFit, width: r.width, height: r.height};
            }, screenshotSelector, {timeout: Math.max(1, readyDeadline - Date.now())});
            const info = await ready.jsonValue();
            if (process.env.LT_1084_CAPTURE_DIR) await page.screenshot({path: join(process.env.LT_1084_CAPTURE_DIR, `${slot}-after-${width}-${theme}.png`), animations: 'disabled'});
            assert.ok(info.loaded && info.image && info.fit==='cover', slot + ': 세로 썸네일 배경이 이미지로 채워진다');
            // #1084: 화면 이동 후 보드 미디어가 다시 그려질 수 있다.
            // 요소가 스크린샷 도중 분리될 때만 현재 iframe에서 다시 찾아 촬영한다.
            // Playwright 기본 30초 상한을 모든 시도에 합쳐서 적용한다. 고정 대기는 없다.
            const screenshotDeadline = Date.now() + 30000;
            let png;
            for (let attempt = 0; attempt < 3; attempt++) {
              try {
                const remaining = Math.max(1, screenshotDeadline - Date.now());
                png = await page.frameLocator('#view').locator(screenshotSelector).screenshot({animations: 'disabled', timeout: remaining});
                break;
              } catch (error) {
                if (/Element is not attached to the DOM/.test(String(error.message)) && attempt < 2 && Date.now() < screenshotDeadline) {
                  console.log('#1084 요소 재탐색', JSON.stringify({slot, width, theme, nextAttempt: attempt + 2}));
                  continue;
                }
              const diagnostic = await page.evaluate(slot => {
                const before = window.__lt1084Tracked;
                const frame = document.getElementById('view');
                const doc = frame?.contentDocument;
                const selector = slot === 'book' ? '#rightPage .yt-play.is-remote-vertical' : '.lt-media[data-lt-vertical="1"] .lt-yt-preview';
                const matches = doc ? [...doc.querySelectorAll(selector)] : [];
                const node = before?.node;
                const now = matches.find(el => el.getClientRects().length > 0) || matches[0];
                return {
                  hash: location.hash,
                  frameUrl: frame?.contentWindow?.location?.href || null,
                  priorFrameUrl: before?.href || null,
                  previousConnected: node?.isConnected ?? null,
                  previousInDocument: doc?.contains(node) ?? null,
                  previousOwnerIsCurrentDocument: before?.document === doc,
                  previousFrameIsCurrent: before?.frame === frame?.contentWindow,
                  previousIsCurrentMatch: matches.includes(node),
                  matchCount: matches.length,
                  matchedConnected: now?.isConnected ?? null,
                  matchedVisible: now ? now.getClientRects().length > 0 : null,
                  matchedTag: now?.tagName || null,
                  matchedClass: now?.className || null,
                  shellDocumentLoaded: document.readyState,
                  frameDocumentLoaded: doc?.readyState || null
                };
              }, slot).catch(e => ({diagnosticError: String(e)}));
                console.error('#1084 DOM_AT_FAILURE ' + JSON.stringify({slot, width, theme, message: String(error.message).slice(0, 350), ...diagnostic}));
                throw error;
              }
            }
            const count = await page.evaluate(async b64 => {
              const blob = await (await fetch('data:image/png;base64,' + b64)).blob();
              const bmp = await createImageBitmap(blob), cv = new OffscreenCanvas(bmp.width, bmp.height), cx = cv.getContext('2d');
              cx.drawImage(bmp, 0, 0);
              const pix = cx.getImageData(0, 0, bmp.width, bmp.height).data; let gray = 0;
              for(let y=Math.floor(bmp.height*.4);y<Math.ceil(bmp.height*.6);y++)
                for(let x=5;x<bmp.width-5;x++){const i=(y*bmp.width+x)*4, r=pix[i],g=pix[i+1],b=pix[i+2];if(b>r+5&&g>r+2&&b>g+4)gray++}
              return gray;
            }, png.toString('base64'));
            console.log('#1084 공용', slot, JSON.stringify({...info, gray:count}));
            assert.equal(count, 0, slot + ': 미디어 칸 회청색 픽셀 0');
          }
        }
        await page.close();
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); await new Promise(ok => server.close(ok)); }
});



// #1942: 둘러보기 두 칸은 고른 칸만 강조 채움(역할 변수)이고 쉬는 칸은 테두리가 없다. 테두리 한 줄은 바깥 틀이 맡는다.
function assertChipPair(assert, report, label, vars, selected, idle) {
  if (!selected || !idle) return;
  assert.equal(selected.bg, vars['--lt-role-accent-bg'], label + ': 고른 칸은 강조 채움');
  assert.equal(selected.color, vars['--lt-role-accent-ink'], label + ': 고른 칸 글자는 강조 위 색');
  assert.ok(selected.ratio >= 4.5, label + ': 고른 칸 글자 대비 ' + selected.ratio + ':1');
  assert.ok(idle.ratio >= 4.5, label + ': 쉬는 칸 글자 대비 ' + idle.ratio + ':1');
  report.push({ label, selected: selected.ratio, idle: idle.ratio });
}

test('#1362 확장: 여섯 화면 선택 탭 채움·쉬는 테두리 역할 변수·글자 대비 4.5:1(390·1440 × 밤·정원)', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(skip);
  const { closeAll, closeServer } = await import('./helpers/close-all.mjs');
  const server = await serve(), base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  const mk = (i) => ({ subject: '화면 확인', title: '순간 ' + i, note: '기록', emotion: '설렘', date: '2026-11-01', url: '' });
  let data = createTree(mk(1), '2026-11-01T00:00:00.000Z');
  for (let i = 2; i <= 4; i++) data = addMoment(data, mk(i), data.moments[0].id, '2026-11-01T00:00:00.000Z');
  const workspace = { revision: 1, state: { version: 1, trees: [data], prefs: {} }, subject: '화면확인', writeSubjectBound: true, savedAt: '2026-11-25T00:00:00.000Z' };
  const screens = [
    ['서재', '#shelf', 'track32-bookshelf', '#shelf-view-inline button[aria-checked="true"]', '#shelf-view-inline button[aria-checked="false"]'],
    ['책', '#book', 'track59-sketchbook', '#book-view-toggle button[aria-pressed="true"]', '#book-view-toggle button[aria-pressed="false"]'],
    ['보드', '#board', 'track58-pinboard', '.boardModeSwitch .modeSwitchBtn[aria-pressed="true"]', '.boardModeSwitch .modeSwitchBtn:not([aria-pressed="true"])'],
    ['지도', '#network', 'track56-network', '.lt-screen-toolbar .view-switch .pill[aria-pressed="true"]', '.lt-screen-toolbar .view-switch']
  ];
  const roleFn = roleStyleFn.toString();
  const pairs = [];
  try {
    browser = await chromium.launch({ headless: true });
    for (const width of [390, 1440]) for (const theme of ['night', 'garden']) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 } });
      await ctx.addInitScript(({ theme, id }) => {
        localStorage.setItem('lt41.theme', theme);
        try { } catch {}
      }, { theme, id: data.id });
      let releaseStyle = () => {};
      const styleGate = width === 390 && theme === 'night' ? new Promise(resolve => { releaseStyle = resolve; }) : null;
      await ctx.route('**/*', async route => {
        const u = new URL(route.request().url());
        if (styleGate && u.pathname === '/v41/community.css') await styleGate;
        if (u.origin !== base) return route.abort();
        if (u.pathname === '/api/workspace') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) });
        if (u.pathname.startsWith('/api/')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' });
        if (/youtube|ytimg|googlevideo/.test(u.host)) return route.abort();
        return route.continue();
      });
      try {
        const page = await ctx.newPage();
        await page.goto(base + '/v41/?account=1#home', { waitUntil: 'load' });
        await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
        const label = `${width}·${theme}`;
        if (width === 390) {
          const shellLook = await page.evaluate(new Function('selectors', 'return (' + roleFn + ')(selectors);'), ['.tree-frame .tree-views>button[aria-current="true"]', '.tree-frame .tree-views>button[aria-current="false"]']);
          assertOutlinePair(assert, pairs, label + '·머리줄 탭', shellLook.vars, shellLook.looks['.tree-frame .tree-views>button[aria-current="true"]'], shellLook.looks['.tree-frame .tree-views>button[aria-current="false"]'], '--lt-role-line');
        }
        for (const [name, hash, file, selected, idle] of screens) {
          await page.evaluate((h) => { location.hash = h; }, hash);
          await page.waitForFunction((f) => [...document.querySelectorAll('#stage iframe')].some((el) => !el.hidden && el.contentWindow?.location?.href.includes(f)), file, { timeout: 20000 });
          const frame = await (await page.$('#view:not([hidden])')).contentFrame();
          const look = await frame.evaluate(new Function('selectors', 'return (' + roleFn + ')(selectors);'), [selected, idle]);
          assertOutlinePair(assert, pairs, label + '·' + name, look.vars, look.looks[selected], look.looks[idle], '--lt-role-line');
        }
        // #2175: 공유 창 모양은 창을 열 때 늦게 붙는다(share-screen.css). 이 검사는 흐름 밖에서 창을
        // 직접 열므로, 앱이 여는 것과 같은 길(원본 template의 link를 복제해 붙이기)로 먼저 붙인다.
        await page.evaluate(() => new Promise((resolve, reject) => {
          const source = document.querySelector('#lt-share-style-source');
          const link = source?.content?.firstElementChild;
          if (!link) return reject(new Error('공유 창 스타일 원본이 없다'));
          const clone = link.cloneNode();
          clone.onload = () => resolve();
          clone.onerror = () => reject(new Error('공유 창 스타일을 받지 못했다'));
          source.after(clone);
        }));
        await page.evaluate(() => document.getElementById('share-panel').showModal());
        const share = await page.evaluate(new Function('selectors', 'return (' + roleFn + ')(selectors);'), ['#share-steps li[data-state="current"]', '#share-steps li[data-state="todo"]']);
        assertRolePair(assert, pairs, label + '·공유 감상', share.vars, share.looks['#share-steps li[data-state="current"]'], share.looks['#share-steps li[data-state="todo"]'], '--lt-role-line');
        await page.evaluate(() => document.getElementById('share-panel').close());
        if (width === 390) { await page.locator('#mobile-more').click(); await page.locator('#header-overflow button.lt-discover-item').click(); } else await page.locator('#community-menu').click();
        const tabs = ['#community-tab-trees', '#community-tab-moments'];
        const readTabs = () => page.evaluate(new Function('selectors', 'return (' + roleFn + ')(selectors);'), tabs);
        if (styleGate) {
          const stylesheet = page.locator('#lt-community-style');
          await stylesheet.waitFor({ state: 'attached', timeout: 10000 });
          assert.equal(await stylesheet.evaluate(link => !!link.sheet), false, '둘러보기 스타일 응답 대기 중');
          assert.equal(await page.locator('#community-panel[open]').count(), 0, '둘러보기 화면은 스타일이 붙은 뒤 열린다');
          // #1924: 창 내용은 창을 열 때 붙는다 — 탭이 붙기를 기다린 뒤 모양을 잰다(기다리는 값은 그대로다).
          await page.waitForFunction(() => !!document.getElementById('community-tab-trees'), null, { timeout: 10000 });
          const early = await readTabs();
          assert.ok(early.looks[tabs[0]] && early.looks[tabs[1]], '응답 대기 중에도 두 탭의 모양을 확인한다');
          // 스타일이 붙기 전에는 칩 색이 아직 없어 색 검사는 붙은 뒤(아래)에서 한다.
          releaseStyle();
        }
        // #2543 보충: 휴대폰에서는 접은 단추가 보인다.
        if (width === 390) await page.locator('.community-mobile-tabs-button').waitFor({ state: 'visible', timeout: 10000 });
        else await page.locator('#community-panel[open] #community-tab-trees').waitFor({ state: 'visible', timeout: 10000 });
        const explore = await readTabs();
        assertChipPair(assert, pairs, label + '·둘러보기', explore.vars, explore.looks[tabs[0]], explore.looks[tabs[1]]);
        if (styleGate && process.env.LT_SCREEN_AUDIT_1362_SHOT === '1') {
          await page.screenshot({ path: screenAuditCapture('1362-explore-390-night.png'), animations: 'disabled' });
        }
        // #1942 9번(CTO 확정 나안): [순간]을 골라도 같은 '금테 한 줄'·같은 크기다(순간 보기만 금색 채움 88×48이었다).
        const tabSize = () => page.evaluate(() => {
          // #2543 보충: 휴대폰에서는 접은 단추 하나의 크기를 잰다.
          if (innerWidth <= 780) { const r = document.querySelector('.community-mobile-tabs-button').getBoundingClientRect(); return [[Math.round(r.width), Math.round(r.height)]]; }
          return ['community-tab-trees', 'community-tab-moments'].map((id) => { const r = document.getElementById(id).getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
        });
        const treesSize = await tabSize();
        await clickCommunityTab(page,'moments');
        await page.waitForFunction(() => document.getElementById('community-tab-moments')?.getAttribute('aria-selected') === 'true', null, { timeout: 10000 });
        await page.waitForTimeout(400);
        const moments = await page.evaluate(new Function('selectors', 'return (' + roleFn + ')(selectors);'), ['#community-tab-moments', '#community-tab-trees']);
        assertChipPair(assert, pairs, label + '·둘러보기 순간', moments.vars, moments.looks['#community-tab-moments'], moments.looks['#community-tab-trees']);
        const momentsSize = await tabSize();
        assert.deepEqual(momentsSize, treesSize, label + ': 둘러보기 탭 크기는 두 보기에서 같다 ' + JSON.stringify({ treesSize, momentsSize }));
      } finally {
        releaseStyle();
        await closeAll(() => ctx.close());
      }
    }
  } finally { await closeAll(() => browser?.close(), () => closeServer(server)); }
  assert.ok(pairs.length >= 24, `역할 색 검사 24쌓 — 실제 ${pairs.length}`);
});

// #1942(CTO 확인): 둘러보기 [트리][순간]에서 고른 쪽이 또렷하다 — 머리줄 탭처럼 안 고른 탭은 테두리 없이 글자만,
// 고른 탭은 강조색 테두리 한 줄과 강조색 글자. 실제 그려진 색(화면을 찍어 읽은 바탕·테두리 점)으로 잰다.
// 고른 탭과 안 고른 탭의 테두리·글자색이 다르고, 고른 탭 글자 대비가 안 고른 탭보다 낮지 않다(정원 390에서 고른 쪽이 더 흐렸다).
test('#1942 둘러보기 탭 고른 쪽이 또렷하다(실제 그린 테두리·글자 대비, 1440·390 × 밤·정원)', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(skip);
  const { bootMember, scanText } = await import('./helpers/contrast-scan.mjs');
  const { closeAll, closeServer } = await import('./helpers/close-all.mjs');
  const server = await serve(), origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  const rows = [];
  try {
    for (const theme of ['night', 'garden']) for (const width of [1440, 390]) {
      const { ctx, page } = await bootMember(browser, origin, { theme, width });
      try {
        if (width === 390) { await page.locator('#mobile-more').click(); await page.locator('#header-overflow button.lt-discover-item').click(); } else await page.locator('#community-menu').click();
        if (width === 390) await page.locator('.community-mobile-tabs-button').waitFor({ state: 'visible', timeout: 15000 });
        else await page.locator('#community-tab-trees[aria-selected="true"]').waitFor({ timeout: 15000 });
        for (const pick of ['trees', 'moments']) {
          // #2543 보충: 휴대폰에서는 접은 단추의 글자가 고른 보기를 보이고, 탭 테두리 픽셀 검사는 PC에서만 잰다.
          if (width === 390) {
            if (pick === 'moments') await clickCommunityTab(page,'moments');
            await page.waitForTimeout(500);
            const btn = page.locator('.community-mobile-tabs-button');
            const label = await btn.textContent();
            const found = (await scanText(page)).find((r) => r.sel.startsWith('button.community-mobile-tabs-button'));
            rows.push({ key: width + ' ' + theme + ' ' + pick, mobile: true, label: (label || '').trim(), ratio: found?.ratio ?? null });
            continue;
          }
          if (pick === 'moments') { await page.locator('#community-tab-moments').click(); await page.locator('#community-tab-moments[aria-selected="true"]').waitFor({ timeout: 15000 }); }
          await page.waitForTimeout(500);
          const other = pick === 'trees' ? 'moments' : 'trees';
          const text = await scanText(page);
          const ratio = (id) => text.find((r) => r.sel.startsWith('button#community-tab-' + id))?.ratio ?? null;
          // 테두리: 왼쪽 세로 테두리 한 점과 바로 바깥 바탕 한 점을 찍은 화면에서 읽는다.
          const png = await page.screenshot({ type: 'png', animations: 'disabled' });
          const edge = await page.evaluate(async ({ b64 }) => {
            const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
            const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
            const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
            const px = (x, y) => [...g.getImageData(Math.round(x), Math.round(y), 1, 1).data.slice(0, 3)];
            // 위쪽 테두리 가운데(알약의 곧은 부분) 몇 점 가운데 바탕과 가장 다른 점을 테두리 색으로 본다.
            const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
            const at = (id) => { const r = document.getElementById(id).getBoundingClientRect(); const cx = Math.round(r.left + r.width / 2), top = Math.floor(r.top); const fr = document.getElementById(id).closest(".community-tabs").getBoundingClientRect(); const outside = px(Math.max(0, Math.floor(fr.left) - 3), fr.top + fr.height / 2); let line = outside; for (let dx = -3; dx <= 3; dx += 1) for (const y of [top, top + 1]) { const p = px(cx + dx, y); if (dist(p, outside) > dist(line, outside)) line = p; } return { line, outside }; };
            return { trees: at('community-tab-trees'), moments: at('community-tab-moments') };
          }, { b64: png.toString('base64') });
          // 화면을 찍은 뒤의 점 읽기는 같은 문서에서 한다(창 배율 1).
          const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
          const row = { key: width + ' ' + theme + ' ' + pick, selRatio: ratio(pick), idleRatio: ratio(other), selLine: Math.round(gap(edge[pick].line, edge[pick].outside)), idleLine: Math.round(gap(edge[other].line, edge[other].outside)), selFg: text.find((r) => r.sel.startsWith('button#community-tab-' + pick))?.fg, idleFg: text.find((r) => r.sel.startsWith('button#community-tab-' + other))?.fg };
          rows.push(row);
        }
      } finally { await ctx.close(); }
    }
  } finally { await closeAll(() => browser.close(), () => closeServer(server)); }
  console.log('#1942 탭', JSON.stringify(rows));
  for (const r of rows) {
    if (r.mobile) {
      const want = r.key.endsWith('moments') ? '순간 ▾' : '트리 ▾';
      assert.equal(r.label, want, r.key + ': 접은 단추 글자가 고른 보기를 보인다 ' + JSON.stringify(r));
      assert.ok(r.ratio !== null && r.ratio >= 4.5, r.key + ': 접은 단추 글자 대비 ' + r.ratio + ':1 (4.5:1 이상)');
      continue;
    }
    assert.ok(r.selRatio !== null && r.idleRatio !== null, r.key + ': 두 탭 글자를 읽었다 ' + JSON.stringify(r));
    assert.ok(r.selLine >= 60, r.key + ': 고른 탭은 그려진 테두리가 바탕과 다르다(색 거리 ' + r.selLine + ')');
    assert.ok(r.idleLine <= 12, r.key + ': 안 고른 탭은 테두리가 보이지 않는다(색 거리 ' + r.idleLine + ')');
    assert.notEqual(r.selFg, r.idleFg, r.key + ': 고른 탭과 안 고른 탭의 글자색이 다르다');
    // #2235: 고른 칸은 테두리 줄 대신 강조 채움이다. 채움은 위 selLine(채움과 바탕 색 거리)으로 본다.
    // 채움 위 글자는 4.5:1 이상이면 된다(밝은 안 고른 글자보다 낮을 수 있으므로 대비 순서로 재지 않는다).
    assert.ok(r.selRatio >= 4.5, r.key + ': 고른 탭 글자 대비 ' + r.selRatio + ':1 (4.5:1 이상)');
    assert.ok(r.idleRatio >= 4.5, r.key + ': 안 고른 탭 글자도 4.5:1 이상(' + r.idleRatio + ')');
  }
});
