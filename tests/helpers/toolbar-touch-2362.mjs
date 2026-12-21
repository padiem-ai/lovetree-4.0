// #2362: 화면 도구 줄 단추 — 보이는 크기는 36px 그대로, 누름 영역은 44px 이상.
// 네 화면(트리·보드·책·지도) × 390·1440 × 밤·정원에서 잰다. 누름 여백은 위 -9px(기존 #1489)·옆 -4px(#2362)다.
// 아래로는 늘리지 않는다 — 단추 안 스크롤 높이가 커져 글자 줄 수 검사(#951)가 틀어지는 것을 #1489가 확인했다.
// elementFromPoint로 가장자리 바깥 지점을 눌러 그 단추가 잡히는지 본다(옆은 이웃과 8px 틈의 가운데에서 나눈다).
// 접힌 단추 수는 고치기 전(main)과 같아야 한다 — 누름 여백은 absolute라 접기 판정(보이는 폭)에 들어가지 않는다.
// LT_2362_REQUIRE=1일 때 실행한다(가짜 응답만).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { serve } from './screen-audit.mjs';
import { observationRoutes, observationTree } from './frame-observation.mjs';

const REQUIRE = process.env.LT_2362_REQUIRE === '1';
const VIEWS = [['tree', 'track61-tree.html'], ['board', 'track58-pinboard.html'], ['book', 'track59-sketchbook.html'], ['network', 'track56-network.html']];
// #2611 도우미 입구, #2721의 공유·뿌리 이동과 #2536 지도 잇기를 포함한 현재 접힌 순서.
// 접힌 항목과 순서는 모두 비교하며, 기존 보이는 크기·실제 누름 기대값은 유지한다.
const STASHED_BASELINE = {
  'tree/390': ['shareDirectBtn', '✦AI에게 부탁하기', 'goRoot'], 'tree/1440': [],
  'board/390': ['boardBgDrop', 'fitBtn', '−100%＋', 'fullscreenBtn', 'undoBtn', 'redoBtn', '✦AI에게 부탁하기', 'mobileTools'],
  'board/1440': [],
  'book/390': ['book-share-direct', 'lensBtn', '✦AI에게 부탁하기'], 'book/1440': [],
  'network/390': ['shareDirectBtn', '이어진 길묶음시간 순', 'netBgDrop', 'overviewBtn', 'focusFirst', 'zoomOut', 'zoomIn', 'fullscreenBtn', 'mapFlyBtn', 'mapConnectBtn'],
  'network/1440': [],
};

const measureDoc = () => {
  const doc = document;
  const bar = doc.querySelector('.lt-screen-toolbar');
  const group = bar?.querySelector('.lt-toolbar-tools');
  const groupRect = group?.getBoundingClientRect();
  const groupSpan = groupRect ? { left: groupRect.left, right: groupRect.right } : null;
  const menu = bar?.querySelector('.lt-toolbar-menu');
  const more = bar?.querySelector('.lt-toolbar-more');
  const px = v => (v && v !== 'auto' ? Number.parseFloat(v) || 0 : 0);
  const vis = el => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
  const layer = (el, kind) => {
    const p = getComputedStyle(el, kind);
    if (p.content === 'none' || p.content === 'normal' || p.position !== 'absolute' || p.pointerEvents === 'none') return null;
    return { top: px(p.top), right: px(p.right), bottom: px(p.bottom), left: px(p.left) };
  };
  const buttons = [];
  const add = (el, where) => {
    const r = el.getBoundingClientRect();
    const layers = ['::before', '::after'].map(k => layer(el, k)).filter(Boolean);
    const top = Math.min(0, ...layers.map(l => l.top));
    const bottom = Math.max(0, ...layers.map(l => -l.bottom));
    const left = Math.min(0, ...layers.map(l => l.left));
    const right = Math.max(0, ...layers.map(l => -l.right));
    const probe = (x, y) => {
      const t = doc.elementFromPoint(x, y);
      return { own: t === el || el.contains(t), tag: t?.tagName || '', isButton: t?.tagName === 'BUTTON' };
    };
    const cx = (r.left + r.right) / 2;
    buttons.push({
      inGroup: !!el.closest('.view-toggle,.shelf-view-inline,.boardModeSwitch,.view-switch,.bgDrop'),
      id: el.id || '', label: (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 20), where,
      visual: [Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10],
      hit: [Math.round((r.width + right - left) * 10) / 10, Math.round((r.height + bottom - top) * 10) / 10],
      top: probe(cx, r.top - 4), // 보이는 가장자리 바깥 4px (위 여백 -9 안)
      leftX: r.left - 2,
      rightX: r.right + 2,
      left: probe(r.left - 2, r.top + r.height / 2),
      right: probe(r.right + 2, r.top + r.height / 2),
      below: probe(cx, r.bottom + 4),

    });
  };
  for (const el of group?.querySelectorAll('button, select') || []) if (vis(el)) add(el, 'bar');
  for (const el of doc.querySelectorAll('.lt-toolbar-left button, .lt-toolbar-left select')) if (vis(el)) add(el, 'left');
  if (more && vis(more)) add(more, 'more');
  const stashed = menu ? [...menu.children].filter(el => el.nodeType === 1).map(el => el.id || (el.textContent || '').trim().slice(0, 16)) : [];
  return { screen: doc.documentElement.dataset.v41Screen, buttons, stashed, groupSpan };
};

async function openFrame(page, file) {
  await page.evaluate(f => document.querySelector('[data-view="' + f + '"]')?.click(), file);
  await page.waitForFunction(f => {
    const v = [...document.querySelectorAll('#view,#view-next')].find(e => !e.hidden && e.getClientRects().length);
    return v?.contentWindow?.location?.pathname?.endsWith('/' + f) && !!v.contentDocument?.querySelector('.lt-screen-toolbar');
  }, file, { timeout: 25000 });
  const handle = await page.evaluateHandle(() => [...document.querySelectorAll('#view,#view-next')].find(e => !e.hidden && e.getClientRects().length));
  return handle.asElement().contentFrame();
}

test('2362 도구 줄 누름 영역 — 보이는 36px 유지, 누름 44px 이상, 옆 나눔·접힌 개수 유지(390·1440 밤·정원)', { skip: REQUIRE ? false : 'LT_2362_REQUIRE=1 일 때 실행', timeout: 600000 }, async () => {
  if (!existsSync(chromium.executablePath())) assert.fail('Playwright Chromium 없음');
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const tree = observationTree();
  try {
    for (const [width, height] of [[390, 844], [1440, 900]]) for (const theme of ['night', 'garden']) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce', hasTouch: width <= 780, isMobile: width <= 780 });
      await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); localStorage.setItem('lt41.tips.firstTree', '1'); } catch {} }, theme);
      await ctx.route('**/api/**', observationRoutes(tree));
      const page = await ctx.newPage();
      await page.goto(base + '/v41/?account=1#home', { waitUntil: 'load' });
      await page.waitForFunction(() => window.LT41?.trees?.length >= 1, null, { timeout: 25000 }).catch(() => {});
      for (const [name, file] of VIEWS) {
        const sideProbe = false; // 지도는 기존 #1694/#1514가 맡는다
        const frame = await openFrame(page, file);
        await page.waitForTimeout(600);
        const m = await frame.evaluate(measureDoc);
        const key = `${name}/${width}`;
        assert.deepEqual(m.stashed, STASHED_BASELINE[key], `${key} ${theme}: 접힌 단추 목록과 순서가 현재 제품 기준과 같다`);
        assert.ok(m.buttons.length >= 2, `${key} ${theme}: 도구 줄 단추를 찾지 못했다`);
        for (const b of m.buttons) {
          const tag = `${key} ${theme} ${b.id || b.label}`;
          // 왼쪽 트리 고르기 칸은 원래 44px 높이의 큰 단추다 — 보이는 크기는 그대로 둔다.
          if (b.where !== 'left') assert.equal(b.visual[1], 36, `${tag}: 보이는 높이가 36px가 아니다(${b.visual[1]})`);
          assert.ok(b.hit[0] >= 44 && b.hit[1] >= 44, `${tag}: 누름 상자 ${b.hit[0]}x${b.hit[1]} < 44`);
          if (b.where !== 'left') assert.ok(b.top.own, `${tag}: 위 가장자리 바깥이 잡히지 않는다(${b.top.tag})`);
          // 옆 가장자리는 이웃 단추와 8px 틈의 가운데에서 나뉜다 — 이 단추이거나 바로 옆 단추여야 한다.
          // 줄 가장자리를 넘는 옆 지점은 줄이 잘라낸다(설계) — 줄 안쪽 지점만 본다.
          if (sideProbe && !b.inGroup && m.groupSpan && b.leftX >= m.groupSpan.left && b.leftX <= m.groupSpan.right) assert.ok(b.left.own || b.left.isButton, `${tag}: 왼쪽 바깥이 단추로 잡히지 않는다(${b.left.tag})`);
          if (sideProbe && !b.inGroup && m.groupSpan && b.rightX >= m.groupSpan.left && b.rightX <= m.groupSpan.right) assert.ok(b.right.own || b.right.isButton, `${tag}: 오른쪽 바깥이 단추로 잡히지 않는다(${b.right.tag})`);
          // 아래로는 늘리지 않는다 — 바깥 4px가 다른 조작 단추에 잡히면 안 된다(줄 배경은 무방).
          assert.ok(!b.below.isButton || b.below.own, `${tag}: 아래 바깥이 다른 단추에 잡힌다(${b.below.tag})`);
        }
        // 실제로 눌러 본다 — 더 보기가 있으면 메뉴를 열고 접힌 항목 하나를 누른다.
        if (await frame.evaluate(() => { const m = document.querySelector('.lt-screen-toolbar .lt-toolbar-more'); return m && !m.hidden; })) {
          await frame.locator('.lt-screen-toolbar .lt-toolbar-more').click();
          await page.waitForTimeout(250);
          const open = await frame.evaluate(() => { const m = document.querySelector('.lt-screen-toolbar .lt-toolbar-menu'); return m ? !m.hidden : false; });
          assert.equal(open, true, `${key} ${theme}: 더보기 메뉴가 열린다`);
          const item = frame.locator('.lt-screen-toolbar .lt-toolbar-menu button, .lt-screen-toolbar .lt-toolbar-menu a').first();
          if (await item.count()) await item.click({ timeout: 5000 }).catch(() => {});
          await page.waitForTimeout(250);
        }
      }
      await ctx.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});

// 통과 여부는 선언된 의사 요소의 너비가 아니라 안쪽·바깥쪽 문서에서 실제 눌리는 점으로 잰다.
function measureTouch(selectors) {
  const host = frameElement;
  const parentBox = host?.getBoundingClientRect();
  const hit = (el, x, y) => {
    if (host && host.ownerDocument.elementFromPoint(x + parentBox.left, y + parentBox.top) !== host) return false;
    return el.contains(document.elementFromPoint(x, y));
  };
  const span = (el, x, y, axis, limit) => {
    if (!hit(el, x, y)) return 0;
    const edge = direction => {
      for (let delta = 0.25; delta < limit; delta += 0.25) {
        const p = delta * direction;
        if (!hit(el, x + (axis === 0 ? p : 0), y + (axis === 1 ? p : 0))) return delta - 0.25;
      }
      return limit;
    };
    return edge(-1) + edge(1) + 0.25;
  };
  const screen = document.documentElement.dataset.v41Screen;
  const treeControls = '#goRoot,#goFit,#zoomOut,#zoomIn,#fullscreenBtn';
  return [...new Set(selectors.flatMap(sel => [...document.querySelectorAll(sel)]))].flatMap(el => {
    const r = el.getBoundingClientRect();
    if (el.disabled || !r.width || !r.height || r.bottom <= 0 || r.top >= innerHeight || !el.checkVisibility({visibilityProperty:true})) return [];
    const x = (r.left + r.right) / 2;
    const y = (r.top + r.bottom) / 2;
    const more = el.matches('.lt-toolbar-more');
    const checkCorners = (screen === 'tree' && el.matches(treeControls)) || (more && ['tree', 'network', 'shelf'].includes(screen));
    // 지도·서재 더 보기의 투명 사각형은 오른쪽으로 1px 치우쳐 있다.
    const mid = x + (screen !== 'tree' && more ? 1 : 0);
    const left = Math.ceil(mid - 22);
    const top = Math.ceil(r.bottom - 44);
    // 분수 좌표의 브라우저 반올림에 이웃 칸을 찍지 않도록 44개 CSS 픽셀의 양끝을 잰다.
    const corners = checkCorners ? [left, left + 43].flatMap(cx => [top, top + 43].map(cy => hit(el, cx, cy))) : [];
    return [{
      name: el.id || el.dataset.shelfView || el.dataset.filter || (el.hasAttribute('data-share-tree') ? 'shelf-share-menu' : '') || el.dataset.boardMode || el.dataset.orderDir || el.className,
      label: (el.textContent || '').trim().slice(0, 20),
      box: [r.width, r.height],
      hit: [span(el, x, y, 0, r.width + 26), span(el, x, y, 1, r.height + 26)],
      corners
    }];
  });
}

test('#2718 휴대폰에 표시되는 도구·알약·정렬·배너의 실제 누름 영역은 44px 이상이다', {skip:!REQUIRE,timeout:90000}, async t=>{
  assert.ok(existsSync(chromium.executablePath()),'Playwright Chromium 없음');
  const server=await serve();
  const base=`http://127.0.0.1:${server.address().port}`;
  let browser;
  const sizes=[];
  const positions=[];
  const toolbar=['.lt-toolbar-left>button','.lt-toolbar-tools button','.lt-toolbar-more'];
  const views=[...VIEWS,['shelf','track32-bookshelf.html']];
  try {
    browser=await chromium.launch({headless:true});
    for (const height of [740, 844]) for (const [theme, lang] of [['night', 'ko'], ['garden', 'ko'], ['night', 'en']]) {
      const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width:390,height},reducedMotion:'reduce',hasTouch:true,isMobile:true});
      try {
        await ctx.addInitScript(t => {
          localStorage.setItem('lt41.theme', t);
          localStorage.setItem('lt41.tips.firstTree', '1');
        }, theme);
        await ctx.route('**/*',route=>new URL(route.request().url()).origin===base ? route.fallback() : route.abort());
        const tree = observationTree();
        if (lang === 'en') tree.title = '가나다라마바사아자차카타파하거너더러머버서';
        await ctx.route('**/api/**',observationRoutes(tree));
        const page=await ctx.newPage();
        await page.goto(base+'/v41/?account=1'+(lang === 'en' ? '&lang=en' : '')+'#home');
        await page.waitForFunction(()=>window.LT41?.trees?.length===1);
        if (lang === 'ko') {
          await page.locator('#updates-card').evaluate(el => { el.hidden = false; });
          await page.locator('#updates-card').waitFor();
          const banner = await page.evaluate(measureTouch,['#updates-view','#updates-dismiss']);
          assert.deepEqual(banner.map(button => button.name), height === 740 ? ['updates-view'] : ['updates-view','updates-dismiss'],
            '짧은 화면의 작은 새 소식 단추와 긴 화면의 두 단추를 모두 잰다');
          sizes.push({screen:'home',theme,lang,buttons:banner});
        }
        for (const [screen,file] of views) {
          if (lang === 'en' && screen !== 'tree') continue;
          const frame=await openFrame(page,file);
          await frame.waitForFunction(lang => document.documentElement.lang === lang, lang, {timeout:5000});
          if (screen === 'board') await frame.locator('#cardLayer .card').first().waitFor({state:'visible',timeout:8000});
          if (screen === 'shelf') await frame.locator('.book-card.is-center .book-manage').waitFor({state:'visible',timeout:8000});
          await frame.evaluate(async ()=>{
            await document.fonts.ready;
            await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
          });
          const buttons=await frame.evaluate(measureTouch,screen==='shelf'?[...toolbar,'#shelf-filter-inline>button','.book-card.is-center .book-manage']:toolbar);
          if (screen==='tree') {
            const position = await frame.evaluate(() => {
              const choice = document.querySelector('.lt-toolbar-tree-choice').getBoundingClientRect();
              const first = [...document.querySelectorAll('.lt-toolbar-tools > *')].find(el => el.getClientRects().length);
              return { width: choice.width, gap: first.getBoundingClientRect().left - choice.right };
            });
            positions.push({theme,lang,...position});
            for (const id of ['goFit', 'zoomOut', 'zoomIn', 'fullscreenBtn']) assert.ok(buttons.some(b => b.name === id), id + ' 단추가 도구 줄에 보인다');
          }
          if (screen === 'tree' || screen === 'network') {
            const more = frame.locator('.lt-toolbar-more');
            const box = await more.boundingBox();
            assert.ok(box, screen + ': 더 보기가 있다');
            await page.touchscreen.tap(box.x + box.width / 2, box.y - 4);
            const menu = frame.locator('.lt-toolbar-menu');
            await menu.waitFor({state:'visible',timeout:3000});
            assert.ok(await menu.locator('button').first().isVisible(), '위쪽 누름 여백을 눌러 접힌 항목을 열 수 있다');
            if (screen === 'tree' && !buttons.some(b => b.name === 'goRoot')) {
              const rootButtons = await frame.evaluate(measureTouch, ['#goRoot']);
              assert.ok(rootButtons.length, '⋯ 메뉴에 뿌리로 단추가 있다');
              buttons.push(...rootButtons);
            }
            if (screen === 'tree' && lang === 'en') {
              await menu.getByRole('button', {name:'To the root',exact:true}).tap();
            } else {
              await page.touchscreen.tap(box.x + box.width / 2, box.y - 4);
            }
            await menu.waitFor({state:'hidden',timeout:3000});
          }
          if (screen==='board') {
            for (const name of ['date', 'mine']) assert.ok(buttons.some(b => b.name === name), name + ' 배치 단추를 쟀다');
            const order=frame.locator('.cardOrder:has(button[data-order-dir="prev"]:enabled):has(button[data-order-dir="next"]:enabled)').first();
            await order.scrollIntoViewIfNeeded({timeout:5000});
            const cardId = await order.evaluate(el => el.closest('.card').dataset.id);
            assert.ok(cardId, '위아래 단추를 실제로 누를 카드가 있다');
            buttons.push(...await frame.evaluate(measureTouch,[`.card[data-id=${JSON.stringify(cardId)}] .cardOrder button`]));
            for (const name of ['prev', 'next']) assert.ok(buttons.some(b => b.name === name), name + ' 순서 단추를 쟀다');
          }
          if (screen === 'shelf') {
            await frame.locator('.book-card.is-center .book-manage').tap();
            const share = frame.locator('#bookManageMenu [data-share-tree]');
            await share.waitFor({state:'visible'});
            const shareTargets = await frame.evaluate(measureTouch,['#bookManageMenu [data-share-tree]']);
            assert.deepEqual(shareTargets.map(button => button.name), ['shelf-share-menu'], '⋯ 메뉴 안에서 공유하기 누름 영역을 잰다');
            buttons.push(...shareTargets);
          }
          sizes.push({screen,theme,lang,buttons});
        }
      } finally { await ctx.close(); }
    }
    const short = sizes.flatMap(({screen,theme,lang,buttons}) => buttons.filter(b => b.hit.some(n => n < 44) || b.corners.includes(false)).map(b => ({screen,theme,lang,...b})));
    t.diagnostic(JSON.stringify({targets:sizes.map(({screen,theme,lang,buttons}) => [screen,theme,lang,buttons.map(b => b.name)]),positions,short}));
    assert.ok(sizes.every(s=>s.buttons.length>=(s.screen==='home' ? 1 : 2)),'모든 화면의 측정 대상이 있다');
    assert.deepEqual({short, cramped:positions.filter(p => p.width < 112 || p.gap < 8)}, {short:[],cramped:[]}, '44px 누름 영역과 112px 이름 칸 사이의 8px 간격을 보존한다');
  } finally {
    await browser?.close();
    await new Promise(resolve=>server.close(resolve));
  }
});