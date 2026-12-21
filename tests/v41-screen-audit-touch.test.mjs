// 누름 영역 44px·안전 포트 다시 받기
// #1961: v41-screen-audit.test.mjs 를 주제별로 나눈 파일이다 — 시험 본문·단정·기준값은 그대로다.

import { test, assert, existsSync, mkdirSync, readFileSync, writeFileSync, join, fileURLToPath, serve, auditPage, failuresOf, roleStyleFn, assertRolePair, assertOutlinePair, createTree, addMoment, observeFrameMatrix, observationTree, observationRoutes, EventEmitter, listenOnSafePort, openHeaderSettings, clickToolbarTreeChoice, treeChoiceExpanded, treeChoiceFocused, chromium, skip, REQUIRE, SCREEN_AUDIT_CAPTURE_DIR, screenAuditCapture, relL, pairContrast, KNOWN, MINE_POSTS, COMMUNITY_CARDS, knownHit, THUMB, VIDEO_TITLE, tree, shareHost, homeHost, graphHost, raiseToast, lowerToast, firstTree, twoMomentTree, fiveMomentTree, graphTree, thumbTree, frameOf, frameUrls, readyFrame, headerEdges, fakeServer } from './helpers/screen-audit-fixtures.mjs';
// #2362: 도구 줄 누름 영역 — 같은 입구(CI 화면 잡)에서 함께 잰다.
import './helpers/toolbar-touch-2362.mjs';


test('#1420 막힌 포트를 받으면 닫고 다시 받아 안전한 포트를 쓴다', async () => {
  const { server, stats } = fakeServer([5061, 6668, 4102]);
  const port = await listenOnSafePort(server, '127.0.0.1', { port: 0 });
  assert.equal(port, 4102);
  assert.deepEqual(stats(), { listens: 3, closes: 2 });
});


test('#1420 다시 받는 횟수가 상한을 넘으면 분명한 오류로 끝난다', async () => {
  const { server, stats } = fakeServer([6669, 6669, 6669]);
  await assert.rejects(listenOnSafePort(server, '127.0.0.1', { port: 0, maxTries: 3 }), /다시 받았지만/);
  assert.deepEqual(stats(), { listens: 3, closes: 3 });
});


// #1694: source-only 검사 대신 실제 390·1440 화면에서 누름 영역을 계측한다.
test('#1694 실제 누름 영역 44×44 — 궤도·책·보드·지도·그래프, 밤·정원', {
  skip: skip || !REQUIRE ? skip || 'LT_SCREEN_AUDIT_REQUIRE=1에서 실제 브라우저로 검사' : false,
  timeout: 240000
}, async () => {
  const {auditResults}=await import('../tools/audit-hit-targets-1694.mjs');
  assert.equal(auditResults.length,24,'다섯 화면과 책 상세 창 × 2폭 × 2테마를 모두 측정');
  const failures=[];
  const targets={
    orbit: new Set(['.indexFilter','#mediaTreeChipHome']),
    book: new Set(['.ui-btn','#detailClose','#archiveClose','#viewerClose','#branchClose','.nav-pill button','#book-display-inline button','.lt-toolbar-more']),
    board: new Set(['.modeSwitchBtn','.miniBtn','#detailActions .miniBtn','#boardBgBtn','#fitBtn','#undoBtn','.lt-toolbar-more']),
    network: new Set(['#detailClose','.view-switch .pill','#overviewBtn','#netBgBtn','#mapPlayBtn','.lt-toolbar-more']),
    graph: new Set(['.g-legend-item','.d-nav button','.g-view-switch .pill'])
  };
  const printed=[];
  const cases=new Set(auditResults.map(({kind,width,theme,state})=>[kind,width,theme,state].join('/')));
  for(const width of [390,1440])for(const theme of ['night','garden']){
    for(const kind of Object.keys(targets)){
      assert.ok(cases.has([kind,width,theme,kind==='book'?'archive':'default'].join('/')),'화면 측정 누락: '+kind+'/'+width+'/'+theme);
    }
    assert.ok(cases.has(['book',width,theme,'detail'].join('/')),'책 상세 측정 누락: '+width+'/'+theme);
  }
  for(const {kind,width,theme,state,metric,errors} of auditResults){
    assert.deepEqual(errors,[],kind+'/'+width+'/'+theme+': 화면 오류 0');
    const chosen=state==='detail'?metric.found:metric.found.filter(v=>targets[kind]?.has(v.selector));
    if(kind==='book'){
      const expected=state==='detail'?['#detailClose','#openViewerBtn','#detailIndexBtn']:['#archiveClose','#tocFlowBtn','#tocSpreadBtn'];
      for(const id of expected)assert.ok(chosen.some(v=>v.id===id),'책 '+state+'/'+width+'/'+theme+': 검사 단추 누락 '+id);
    }
    assert.ok(chosen.length>0,kind+'/'+width+'/'+theme+': 실제 누름 영역 검사 대상 없음');
    for(const entry of chosen){
      const w=entry.hit.w,h=entry.hit.h;
      if(w<43.9 || h<43.9)failures.push(kind+'/'+width+'/'+theme+'/'+entry.id+' '+w.toFixed(1)+'x'+h.toFixed(1));
      for(const probe of entry.realHit||[])if(!probe.ok)failures.push(kind+'/'+width+'/'+theme+'/'+entry.id+' 위치 '+probe.x+','+probe.y+' 누름 불가: '+probe.top);
      printed.push({kind,width,theme,state,id:entry.id,visual:[entry.visual.w,entry.visual.h],hit:[w,h]});
    }
    assert.deepEqual(metric.collisions,[],kind+'/'+width+'/'+theme+': 이웃 단추 누름 영역 겹침 0');
    // #1782: 지정 대상뿐 아니라 보이는 단추·링크 전체를 훑어 44px 미만을 찾는다.
    // 장식용 점(계정 상태·새 소식 점)과 카드 안쪽 순서 단추는 예외다.
    // 순서 단추는 누름을 넓히면 옆 꼬리표 칩을 덮어 카드 내용을 가린다(화면 공통 검사 #657).
    const decor = (entry) => /account-avatar|has-updates-dot|updates-dot|orderBtn/.test(entry.id + ' ' + entry.cls);
    const small = (metric.short || []).filter((entry) => !decor(entry));
    assert.deepEqual(small, [], kind+'/'+width+'/'+theme+': 보이는 단추 중 44px 미만 '+small.map((e)=>e.id+' '+e.hit.w.toFixed(0)+'x'+e.hit.h.toFixed(0)).join(' | '));
  }
  assert.deepEqual(failures,[],'44px 미만 대상 '+failures.join(' | '));
  console.log('HIT_TARGETS_1694_PASS',JSON.stringify({screens:auditResults.length,buttons:printed.length,failures:0}));
});



// #1694: the displayed control size stays unchanged while the accessible hit surface
// extends by 4px vertically; touch-only card order controls move below the date.
test('#1694 board order, cinema and map toolbar touch regions are at least 44px without overlaps', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({headless:true});
  const tree = observationTree();
  // #1694: dispatch a real touch outside the visible button box. A temporary
  // capturing listener records the event without changing the screen state.
  const tapExtendedTarget = async (page,id,edge,label) => {
    const pos=await page.evaluate(({id,edge})=>{
      const frame=[...document.querySelectorAll('#view,#view-next')].find(e=>!e.hidden&&e.getClientRects().length);
      const target=frame?.contentDocument?.getElementById(id);
      if(!target)return null;
      const inner=target.getBoundingClientRect(),outer=frame.getBoundingClientRect();
      const sx=outer.width/frame.offsetWidth,sy=outer.height/frame.offsetHeight;
      const token=id+'/'+edge;
      frame.contentWindow.__lt1694Tap=null;
      target.addEventListener('click',event=>{
        frame.contentWindow.__lt1694Tap=token;
        event.preventDefault();
        event.stopImmediatePropagation();
      },{capture:true,once:true});
      const y=edge==='above'?inner.top-2:edge==='below'?inner.bottom+2:inner.top+inner.height/2;
      return {x:outer.left+(inner.left+inner.width/2)*sx,y:outer.top+y*sy,token};
    },{id,edge});
    assert.ok(pos,label+' touch target exists');
    await page.touchscreen.tap(pos.x,pos.y);
    await page.waitForFunction(token=>{
      const frame=[...document.querySelectorAll('#view,#view-next')].find(e=>!e.hidden&&e.getClientRects().length);
      return frame?.contentWindow?.__lt1694Tap===token;
    },pos.token,{timeout:3000});
  };
  try {
    for (const [width,height] of [[390,844],[844,390],[1440,900]])
    for (const theme of ['night','garden']) {
      const ctx = await browser.newContext({ locale: 'ko-KR',viewport:{width,height},hasTouch:true,reducedMotion:'reduce'});
      await ctx.addInitScript(t=>{localStorage.setItem('lt41.theme',t);localStorage.setItem('lt41.tips.firstTree','1');},theme);
      await ctx.route('**/api/**',observationRoutes(tree));
      const page = await ctx.newPage();
      try {
        await page.goto(base+'/v41/?account=1#home',{waitUntil:'load'});
        await page.waitForFunction(()=>window.LT41?.trees?.length===1,null, {timeout:25000});
        const open = async file => {
          await page.evaluate(f=>document.querySelector('[data-view="'+f+'"]')?.click(),file);
          await page.waitForFunction(f=>{
            const v=[...document.querySelectorAll('#view,#view-next')].find(e=>!e.hidden&&e.getClientRects().length);
            return v?.contentWindow?.location?.pathname?.endsWith('/'+f) &&
              !!v.contentDocument?.querySelector('.lt-screen-toolbar[data-screen]');
          },file,{timeout:20000});
        };
        await open('track58-pinboard.html');
        await page.waitForFunction(()=>{
          const v=[...document.querySelectorAll('#view,#view-next')].find(e=>!e.hidden&&e.getClientRects().length);
          return !!v?.contentDocument?.querySelector('.card .cardOrder .orderBtn');
        },null,{timeout:20000});
        const board = await page.evaluate(()=>{
          const v=[...document.querySelectorAll('#view,#view-next')].find(e=>!e.hidden&&e.getClientRects().length);
          const d=v.contentDocument,card=d.querySelector('.card:has(.cardMeta):has(.orderBtn)');
          const meta=card.querySelector('.cardMeta').getBoundingClientRect();
          const row=card.querySelector('.cardOrder'),rr=row.getBoundingClientRect();
          const buttons=[...row.querySelectorAll('.orderBtn')].map(b=>{
            const r=b.getBoundingClientRect();return {width:r.width,height:r.height,top:r.top,bottom:r.bottom};
          });
          const cinema=d.getElementById('cinemaBtn'),cr=cinema.getBoundingClientRect();
          const pseudo=getComputedStyle(cinema,'::before');
          const hit=(x,y)=>d.elementFromPoint(x,y)?.closest('#cinemaBtn')===cinema;
          return {touch:matchMedia('(hover:none)').matches,buttons,metaBottom:meta.bottom,rowTop:rr.top,
            rowPosition:getComputedStyle(row).position,cardHeight:card.getBoundingClientRect().height,
            cinema:{width:cr.width,height:cr.height,pseudoTop:pseudo.top,pseudoBottom:pseudo.bottom,
              pseudoLeft:pseudo.left,pseudoRight:pseudo.right,
              centerHit:hit(cr.left+cr.width/2,cr.top+cr.height/2),
              upperHit:hit(cr.left+cr.width/2,cr.top-2),
              lowerHit:hit(cr.left+cr.width/2,cr.bottom+2)}};
        });
        const label=`${width}x${height}/${theme}`;
        assert.equal(board.touch,true,label+' touch emulation');
        assert.equal(board.rowPosition,'static',label+' order row is in normal flow');
        assert.ok(board.rowTop>=board.metaBottom,label+' order buttons do not cover date');
        for(const b of board.buttons)assert.ok(b.height>=44,label+' order button hit height '+b.height);
        assert.ok(board.cardHeight>=180,label+' card retains its content');
        assert.ok(board.cinema.width>=36&&board.cinema.height===36,label+' cinema visual size unchanged');
        if(width===390){
          assert.equal(board.cinema.centerHit,true,label+' cinema center hit');
          assert.equal(board.cinema.upperHit,true,label+' cinema extended top hit');
          assert.equal(board.cinema.lowerHit,true,label+' cinema extended bottom hit');
          // #2164: 테두리 안쪽 상자에 ::after inset을 더한 실제 누름 영역이 44×44 이상이다.
          const top390=await page.evaluate(()=>{
            const v=[...document.querySelectorAll('#view,#view-next')].find(e=>!e.hidden&&e.getClientRects().length),d=v.contentDocument;
            return ['#cinemaBtn','.lt-toolbar-more'].map(sel=>{const el=d.querySelector(sel),a=getComputedStyle(el,'::after');
              return {sel,w:el.clientWidth+Math.abs(parseFloat(a.left))+Math.abs(parseFloat(a.right)),h:el.clientHeight+Math.abs(parseFloat(a.top))+Math.abs(parseFloat(a.bottom))};});
          });
          for(const hit of top390)assert.ok(hit.w>=44&&hit.h>=44,label+' '+hit.sel+' 누름 영역 '+hit.w.toFixed(1)+'×'+hit.h.toFixed(1)+' ≥ 44');
          await tapExtendedTarget(page,'cinemaBtn','above',label+' cinema upper 4px touch');
          await tapExtendedTarget(page,'cinemaBtn','below',label+' cinema lower 4px touch');
        }
        // #2164: 390 보드는 이어 보기와 더 보기 사이 8px를 지키려고 안쪽만 -4px로 둔다.
        const touchExt=width<=520?{top:'-6px',bottom:'-6px',left:'-6px',right:'-4px'}:{top:'-4px',bottom:'-4px',left:'-4px',right:'-4px'};
        assert.equal(board.cinema.pseudoTop,touchExt.top,label+' cinema upper extension');
        assert.equal(board.cinema.pseudoBottom,touchExt.bottom,label+' cinema lower extension');
        assert.equal(board.cinema.pseudoLeft,touchExt.left,label+' cinema left extension');
        assert.equal(board.cinema.pseudoRight,touchExt.right,label+' cinema right extension');
        await open('track56-network.html');
        const map=await page.evaluate(()=>{
          const v=[...document.querySelectorAll('#view,#view-next')].find(e=>!e.hidden&&e.getClientRects().length);
          const d=v.contentDocument,bar=d.querySelector('.lt-screen-toolbar');
          const ids=['viewNet','viewConc','viewGraph','overviewBtn','netBgBtn','mapPlayBtn'];
          const targets=ids.map(id=>{
            const el=d.getElementById(id),rect=el?.getBoundingClientRect();
            if(!rect?.width||!rect.height)return null;
            const pseudo=getComputedStyle(el,'::after'),x=rect.left+rect.width/2;
            const hit=y=>d.elementFromPoint(x,y)?.closest('#'+id)===el;
            return {id,width:rect.width,height:rect.height,top:pseudo.top,bottom:pseudo.bottom,
              centerHit:hit(rect.top+rect.height/2),
              upperHit:hit(rect.top-2),lowerHit:hit(rect.bottom+2)};
          }).filter(Boolean);
          return {targets,overflow:Math.max(0,bar.scrollWidth-bar.clientWidth),
            viewportOverflow:Math.max(0,d.documentElement.scrollWidth-d.documentElement.clientWidth)};
        });
        assert.equal(map.overflow,0,label+' map toolbar horizontal overflow');
        // On 390px portrait the view tools move into the overflow menu. Inspect
        // the actual 844×390 landscape toolbar rather than requiring hidden buttons.
        if(width===844){
          assert.equal(map.targets.length,6,label+' all six map toolbar controls visible');
          for(const b of map.targets){
            assert.equal(b.top,'-10px',label+' '+b.id+' map touch top');
            assert.equal(b.bottom,'-10px',label+' '+b.id+' map touch bottom');
            assert.ok(b.height===36||b.height>=44,label+' map visible height is not reduced');
            assert.equal(b.centerHit,true,label+' '+b.id+' center hit');
            assert.equal(b.upperHit,true,label+' '+b.id+' upper 4px hit');
            assert.equal(b.lowerHit,true,label+' '+b.id+' lower 4px hit');
            await tapExtendedTarget(page,b.id,'above',label+' '+b.id+' upper 4px touch');
            await tapExtendedTarget(page,b.id,'below',label+' '+b.id+' lower 4px touch');
          }
        } else {
          // The pre-existing top-only extension must not reach into content below.
          for(const b of map.targets){
            assert.equal(b.centerHit,true,label+' '+b.id+' visible center hit');
            if(b.height===36){
              assert.equal(b.top,'-10px',label+' '+b.id+' retains original upward hit extension');
              assert.equal(b.bottom,'0px',label+' '+b.id+' has no lower collision');
            }
          }
        }
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); await new Promise(r=>server.close(r)); }
});

// #2941: 트리 화면·서재 390·1280에서 보이는 단추의 실제 누름 칸(의사 요소 확장 포함)이 44×44px 이상인지 잰다.
// 운영에서 작던 순간 노드(원래 36×34), 넓은 화면 축소 단추, 둘러보기 표시·책 제목 단추를 같은 자료 모양으로 확인한다.
test('#2941 트리 화면·서재 390·1280: 단추 누르는 칸 44px 이상, 겹침 0, 가로 넘침 0', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const T = '2026-11-20T00:00:00.000Z';
  const makeTree = (id, title, count) => {
    let tree = createTree({ subject: title, title, note: '화면 시험', emotion: '설렘', date: '2026-11-01', url: '' }, T);
    for (let i = 1; i < count; i++) tree = addMoment(tree, { subject: title, title: title + ' 순간 ' + (i + 1), note: '', emotion: '설렘', date: '2026-11-' + String((i % 28) + 1).padStart(2, '0'), url: '' }, tree.moments[i - 1].id, T);
    tree.id = id;
    tree.moments = tree.moments.map((m) => ({ ...m, createdAt: T, links: m.links || [] }));
    return tree;
  };
  const trees = [
    makeTree('d0000000-0000-4000-8000-000000000001', '모아둔 순간', 11),
    makeTree('d0000000-0000-4000-8000-000000000002', '화면 시험 트리', 8),
    makeTree('d0000000-0000-4000-8000-000000000003', '썸네일 점검', 5)
  ];
  const state = { version: 1, trees, prefs: { displayName: '시험계정', shelfView: 'carousel' } };
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
  const measureHits = () => {
    const doc = document;
    const round = (n) => Math.round(n * 100) / 100;
    const shown = (el) => {
      const cs = getComputedStyle(el), r = el.getBoundingClientRect();
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
      if (r.width < 0.5 || r.height < 0.5 || r.right <= 0 || r.bottom <= 0 || r.left >= innerWidth || r.top >= innerHeight) return false;
      if (el.closest('[hidden],[inert]')) return false;
      const dlg = doc.querySelector('dialog[open]');
      return !(dlg && !dlg.contains(el));
    };
    const own = (el, x, y) => { const t = doc.elementFromPoint(x, y); return !!t && (t === el || el.contains(t)); };
    const items = [...doc.querySelectorAll('button, a[href], select, [role="button"], [role="radio"], input[type="button"], input[type="submit"], input[type="checkbox"], input[type="radio"]')].filter(shown);
    const rows = [];
    for (const el of items) {
      const r = el.getBoundingClientRect();
      const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
      if (!own(el, cx, cy)) continue;
      let left = cx, right = cx, top = cy, bottom = cy;
      for (let d = 0.25; d <= 60; d += 0.25) { if (own(el, cx - d, cy)) left = cx - d; else break; }
      for (let d = 0.25; d <= 60; d += 0.25) { if (own(el, cx + d, cy)) right = cx + d; else break; }
      for (let d = 0.25; d <= 60; d += 0.25) { if (own(el, cx, cy - d)) top = cy - d; else break; }
      for (let d = 0.25; d <= 60; d += 0.25) { if (own(el, cx, cy + d)) bottom = cy + d; else break; }
      rows.push({
        id: el.id || el.dataset.shelfView || el.dataset.filter || [...el.classList].slice(0, 2).join('.') || el.tagName.toLowerCase(),
        label: (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 30),
        visual: [round(r.width), round(r.height)],
        hit: [round(right - left + 0.25), round(bottom - top + 0.25)],
        rect: [left, top, right + 0.25, bottom + 0.25]
      });
    }
    const short = rows.filter((r) => r.hit[0] < 43.75 || r.hit[1] < 43.75);
    const overlaps = [];
    for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) {
      const a = rows[i].rect, b = rows[j].rect;
      const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
      if (w > 0.6 && h > 0.6) overlaps.push(rows[i].id + '×' + rows[j].id + ' ' + round(w * h));
    }
    return { count: rows.length, short, overlaps, overflowX: doc.documentElement.scrollWidth - doc.documentElement.clientWidth };
  };
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  const failures = [];
  try {
    for (const [width, height] of [[390, 844], [1280, 900]]) {
      for (const screen of ['tree', 'shelf']) {
        const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce', hasTouch: width <= 780, isMobile: width <= 780 });
        try {
          await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); localStorage.setItem('lt41.tips.firstTree', '1'); } catch {} });
          await ctx.route('**://i.ytimg.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
          await ctx.route('**://img.youtube.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
          await ctx.route('**://www.youtube.com/**', (r) => r.abort());
          await ctx.route('**/api/**', (r) => {
            const u = new URL(r.request().url());
            const json = (status, body) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
            if (u.pathname === '/api/account') return json(200, { ok: true, subject: 'fixture-subject', email: 'fixture@example.test' });
            if (u.pathname === '/api/workspace') return json(200, { revision: 1, state, subject: 'fixture-subject', writeSubjectBound: true, savedAt: T });
            if (/^\/api\/trees\/[^/]+\/discover$/.test(u.pathname)) return json(200, { ok: true, treeId: u.pathname.split('/')[3], discover: true });
            if (/^\/api\/trees\/[^/]+\/visibility$/.test(u.pathname)) return json(200, { ok: true, treeId: u.pathname.split('/')[3], visibility: 'public', discover: true });
            if (u.pathname === '/api/shares') return json(200, { ok: true, shares: [{ id: 'share-1', treeId: trees[0].id, status: 'active' }], items: [{ id: 'share-1', treeId: trees[0].id, status: 'active' }], nextCursor: null });
            if (u.pathname === '/api/community/stats') return json(200, { trees: 3, moments: 24 });
            return json(200, { ok: true, items: [], shares: [] });
          });
          const page = await ctx.newPage();
          const errors = [];
          page.on('pageerror', (e) => errors.push(e.message));
          await page.goto(base + '/v41/?account=1#my/' + screen, { waitUntil: 'load' });
          await page.waitForFunction(() => window.LT41?.trees?.length === 3, null, { timeout: 25000 });
          const stem = screen === 'tree' ? 'track61-tree' : 'track32-bookshelf';
          await page.waitForFunction((s) => {
            const v = [...document.querySelectorAll('#view,#view-next')].find((e) => !e.hidden && e.getClientRects().length);
            return v?.contentWindow?.location?.pathname?.includes(s) && v.contentDocument?.querySelector('.lt-screen-toolbar');
          }, stem, { timeout: 25000 });
          await page.waitForTimeout(1200);
          const handle = await page.evaluateHandle(() => [...document.querySelectorAll('#view,#view-next')].find((e) => !e.hidden && e.getClientRects().length));
          const frame = await handle.asElement().contentFrame();
          await frame.evaluate(async () => { await document.fonts.ready; await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); });
          const m = await frame.evaluate(measureHits);
          const label = screen + ' ' + width;
          if (m.count < 5) failures.push(label + ': 누를 수 있는 단추가 너무 적다(' + m.count + ')');
          if (m.short.length) failures.push(label + ': 44px 미만 ' + JSON.stringify(m.short));
          if (m.overlaps.length) failures.push(label + ': 누름 칸 겹침 ' + JSON.stringify(m.overlaps));
          if (m.overflowX > 0) failures.push(label + ': 가로 넘침 ' + m.overflowX);
          if (errors.length) failures.push(label + ': 화면 오류 ' + errors.join(' | '));
        } finally { await ctx.close(); }
      }
    }
  } finally { await browser.close(); await new Promise((r) => server.close(r)); }
  assert.deepEqual(failures, []);
});
