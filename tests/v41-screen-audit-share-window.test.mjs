// 공유 링크 창·설정 창 배치와 대비
// #1961: v41-screen-audit.test.mjs 를 주제별로 나눈 파일이다 — 시험 본문·단정·기준값은 그대로다.

import { test, assert, existsSync, mkdirSync, readFileSync, writeFileSync, join, fileURLToPath, serve, auditPage, failuresOf, roleStyleFn, assertRolePair, assertOutlinePair, createTree, addMoment, observeFrameMatrix, observationTree, observationRoutes, EventEmitter, listenOnSafePort, openHeaderSettings, clickToolbarTreeChoice, treeChoiceExpanded, treeChoiceFocused, chromium, skip, REQUIRE, SCREEN_AUDIT_CAPTURE_DIR, screenAuditCapture, relL, pairContrast, KNOWN, MINE_POSTS, COMMUNITY_CARDS, knownHit, THUMB, VIDEO_TITLE, tree, shareHost, homeHost, graphHost, raiseToast, lowerToast, firstTree, twoMomentTree, fiveMomentTree, graphTree, thumbTree, frameOf, frameUrls, readyFrame, headerEdges, fakeServer } from './helpers/screen-audit-fixtures.mjs';
import {closeAll,closeServer} from './helpers/close-all.mjs';


// #987: 공유·설정 창은 실제로 열린 상태에서 폭, 위치, 대비와 선택 표시를 잰다.
test('#987 공유 창 폭·단추·대비와 설정 정렬·동그라미·배치', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve(), base = 'http://127.0.0.1:' + server.address().port;
  let browser;
  const dest = process.env.LT_VISUAL_987_CAPTURE;
  if (dest) mkdirSync(dest, { recursive: true });
  const failures = [];
  const check = (condition, reason) => { if (!condition) failures.push(reason); };
  const make = (title, count) => {
    const input = i => ({subject:title,title:'화면 검사 순간 ' + (i+1),date:'2026-11-' + String(i+1).padStart(2,'0'),emotion:'설렘',note:'가짜 화면 검사 기록입니다.',url:i%3===0?'https://audit.invalid/photo.jpg':i%3===1?'https://www.youtube.com/watch?v=dQw4w9WgXcQ':''});
    let t = createTree(input(0));
    for (let i=1;i<count;i++) t=addMoment(t,input(i),t.moments[0].id);
    return t;
  };
  const trees=[make('좋아하는 무대의 길고 긴 순간들',8),make('여름',3),make('함께 부른 노래',3)];
  const workspace={revision:1,state:{version:1,trees,prefs:{displayName:'화면검사 시험계정'}},subject:'visual-audit-fake',writeSubjectBound:true,savedAt:'2026-11-20T00:00:00.000Z'};
  const share={id:'audit-share-000000000001',treeId:trees[0].id,view:'book',status:'active',origin:'manual',createdAt:'2026-11-20T00:00:00.000Z'};
  const sizes=[[390,844],[1440,900],[2560,1440]], layoutRatios=new Map();
  try {
    browser=await chromium.launch({headless:true});
    for (const theme of ['night','garden']) for (const [width,height] of sizes) {
      const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width,height},reducedMotion:'reduce'});
      try {
        await ctx.addInitScript(t=>localStorage.setItem('lt41.theme',t),theme);
        await ctx.route('**/*',route=>{
          const u=new URL(route.request().url());
          if(u.origin!==base) return u.hostname==='i.ytimg.com'||u.hostname==='audit.invalid'?THUMB(route):route.abort();
          if(u.pathname==='/api/workspace')return route.fulfill({status:200,json:workspace});
          if(u.pathname==='/api/account')return route.fulfill({status:200,json:{ok:true,email:'audit@example.invalid',subject:workspace.subject}});
          if(u.pathname==='/api/shares')return route.fulfill({status:200,json:{ok:true,items:[share],shares:[share]}});
          if(u.pathname.startsWith('/api/'))return route.fulfill({status:200,json:{ok:true,items:[]}});
          return route.continue();
        });
        const page=await ctx.newPage();
        await page.goto(base+'/v41/?account=1#shelf');
        await page.waitForFunction(()=>window.LT41?.trees?.length===3&&!document.querySelector('#account-avatar')?.hidden);
        const shareStyle=page.locator('link[rel=stylesheet][href$="share-screen.css"]');
        const settingsStyle=page.locator('link[rel=stylesheet][href$="settings-screen.css"]');
        const accountStyle=page.locator('link[rel=stylesheet][href$="account-menu.css"]');
        assert.equal(await shareStyle.count(),0);
        assert.equal(await settingsStyle.count(),0);
        assert.equal(await accountStyle.count(),0);
        // #1367: the tree picker now lives in the shelf; avoid reopening the same shelf frame.
        await clickToolbarTreeChoice(page);
        await page.locator('[data-tree-action="share"]').click();
        await page.locator('#share-panel[open] .share-item-actions button').first().waitFor();
        assert.ok(await shareStyle.evaluate(link=>!!link.sheet));
        assert.equal(await settingsStyle.count(),0);
        const snap=async(label,id)=>{
          if(!dest)return;
          const name=label+'-'+width+'-'+theme;
          await page.screenshot({path:join(dest,name+'.png'),animations:'disabled'});
          const dialog=page.locator(id);
          const scroll=await dialog.evaluate(e=>e.scrollHeight>e.clientHeight+20);
          if(scroll){
            await dialog.evaluate(e=>e.scrollTop=e.scrollHeight);
            await page.screenshot({path:join(dest,name+'-bottom.png'),animations:'disabled'});
            await dialog.evaluate(e=>e.scrollTop=0);
          }
        };
        const shared=await page.evaluate(()=>{
          const $=s=>document.querySelector(s), rect=e=>e.getBoundingClientRect(), css=e=>getComputedStyle(e);
          const panel=$('#share-panel'), form=$('#share-form'), active=$('#share-current')&&!$('#share-current').hidden, r=rect(panel), fr=rect(active?$('#share-current'):form), preview=$('#share-preview');
          const rgb=s=>(s.match(/[\d.]+/g)||[]).map(Number);
          const mix=(front,back)=>{const a=front[3]??1;return front.slice(0,3).map((v,i)=>v*a+back[i]*(1-a));};
          const l=c=>c.map(v=>v/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[0.2126,0.7152,0.0722][i],0);
          const ratio=(a,b)=>(Math.max(l(a),l(b))+0.05)/(Math.min(l(a),l(b))+0.05);
          const bg=mix(rgb(css(panel).backgroundColor),rgb(css(document.documentElement).backgroundColor));
          const outline=e=>{const s=css(e),surface=mix(rgb(s.backgroundColor),bg);const stroke=mix(rgb(s.borderTopColor),surface);return Math.min(ratio(stroke,surface),ratio(stroke,bg));};
          const look=e=>{const s=css(e);return {radius:s.borderTopLeftRadius,bg:s.backgroundColor,border:s.borderTopColor,color:s.color,height:rect(e).height}};
          const buttons=[...panel.querySelectorAll('.share-item-actions button')].map(look), ref=look(preview);
          const section=panel.querySelector(':scope > section:last-of-type');
          // 공유 제목의 실제 글자 아래끝과 선택 상자 위끝 사이를 잰다.
          const labelGaps=active?[]:['#share-moment','#share-view'].map(id=>{const select=$(id),range=document.createRange();range.selectNode(select.parentElement.firstChild);return rect(select).top-range.getBoundingClientRect().bottom});
          return {labelGaps,formWidth:fr.width,centerOffset:Math.abs((fr.left+fr.right-r.left-r.right)/2),otherWidths:[...panel.querySelectorAll(':scope > .share-steps,:scope > .share-visibility,:scope > .panel-note,:scope > section:not([hidden])')].map(e=>rect(e).width),buttons,ref,contrast:[outline($('#share-moment')),outline($('#share-view')),outline(preview)],topGap:rect(panel.querySelector('.panel-heading')).top-r.top,bottomGap:r.bottom-rect(section).bottom,overflow:panel.scrollWidth-panel.clientWidth};
        });
        console.log('#987 share',width,theme,JSON.stringify(shared));
        await snap('share','#share-panel');
        if(width===390||width===1440)check(shared.labelGaps.every(gap=>gap>=6),'공유 제목과 선택 상자 간격 '+width+' '+theme+' '+JSON.stringify(shared.labelGaps));
        check(shared.formWidth<=960.5&&shared.otherWidths.every(w=>w<=960.5)&&shared.centerOffset<=2&&shared.overflow<=1,'공유 폭 '+width+' '+theme);
        check(shared.buttons.length===2&&shared.buttons.every(b=>b.radius===shared.ref.radius&&b.bg===shared.ref.bg&&b.border===shared.ref.border&&b.color===shared.ref.color&&b.height>=44),'공유 단추 '+width+' '+theme);
        if(theme==='garden')check(shared.contrast.every(n=>n>=3),'공유 정원 대비 '+width+' '+JSON.stringify(shared.contrast));
        if(width===2560)check(Math.abs(shared.topGap-shared.bottomGap)<=70,'공유 세로 배치 '+theme+' '+JSON.stringify([shared.topGap,shared.bottomGap]));
        await page.locator('#share-panel [data-close]').click();
        await openHeaderSettings(page);
        await page.locator('#account-settings[open]').waitFor();
        assert.ok(await settingsStyle.evaluate(link=>!!link.sheet));
        if(width>780)assert.ok(await accountStyle.evaluate(link=>!!link.sheet));
        else assert.ok(await accountStyle.count()>=1,'휴대폰에서도 동그라미 계정 메뉴를 열면 메뉴 스타일을 불러온다(#2542)');
        // #1942 15번: 넓은 화면에서 탭을 바꿔도 창 자리가 같다 — 첫 탭 단추의 세로 자리를 탭마다 잰다(195 → 약 400으로 옮겨 갔다).
        const tabTops=[];
        for(const tab of ['records','profile','account','screen']){
          await page.locator('#settings-tab-'+tab).click();
          await page.locator('#account-settings-'+tab+':not([hidden])').waitFor();
          if(tab==='records')await page.locator('#settings-tree-visibility-list .settings-row').first().waitFor();
          const m=await page.evaluate(tab=>{
            const $=s=>document.querySelector(s),r=e=>e.getBoundingClientRect(), panel=$('#account-settings'), p=r(panel), layout=r($('.settings-layout')), title=r(panel.querySelector('.panel-heading')), page=r($('#account-settings-'+tab));
            const rows=[...document.querySelectorAll('#settings-tree-visibility-list .settings-row')].map(e=>{const a=e.querySelector('[data-tree-visibility-value="public"]'),b=e.querySelector('[data-tree-visibility-value="private"]');return [r(a).x,r(b).x]});
            const circles=[...document.querySelectorAll('#profile-color button')].map(e=>({w:r(e).width,h:r(e).height,y:r(e).y}));
            return {layoutWidth:layout.width,widthRatio:layout.width/p.width,topGap:title.top-p.top,bottomGap:p.bottom-layout.bottom,centerRatio:(title.top+layout.bottom-2*p.top)/(2*p.height),overflow:panel.scrollWidth-panel.clientWidth,rows,circles,pageWidth:page.width,firstTabTop:r($('#settings-tab-screen')).top-p.top,surfaceTop:r(panel.querySelector('.account-settings-surface')).top-p.top};
          },tab);
          console.log('#987 settings',tab,width,theme,JSON.stringify(m));
          tabTops.push({tab,first:Math.round(m.firstTabTop),surface:Math.round(m.surfaceTop)});
          await snap('settings-'+tab,'#account-settings');
          check(m.overflow<=1,'설정 가로 넘침 '+tab+' '+width+' '+theme);
          if(tab==='records'){
            const spread=i=>Math.max(...m.rows.map(r=>r[i]))-Math.min(...m.rows.map(r=>r[i]));
            check(m.rows.length===3&&spread(0)<=2&&spread(1)<=2,'기록 버튼 열 '+width+' '+theme+' '+JSON.stringify(m.rows));
          }
          if(tab==='profile'){
            check(m.circles.length===8&&m.circles.every(c=>c.h>=44&&Math.abs(c.w/c.h-1)<=0.05),'프로필 원 '+width+' '+theme);
            if(width===390)check([...new Set(m.circles.map(c=>c.y))].every(y=>m.circles.filter(c=>c.y===y).length===4),'프로필 색상 두 줄 '+theme);
          }
          if(width===1440)layoutRatios.set(theme+tab,m);
          if(width===2560&&(tab==='profile'||tab==='account')){
            const prev=layoutRatios.get(theme+tab);
            check(Math.abs(prev.widthRatio-m.widthRatio)<=0.03&&Math.abs(prev.centerRatio-m.centerRatio)<=0.05&&Math.abs(m.topGap-m.bottomGap)<=50,'설정 큰 화면 비율 '+tab+' '+theme);
          }
        }
        if(width>=900){
          const spread=k=>Math.max(...tabTops.map(t=>t[k]))-Math.min(...tabTops.map(t=>t[k]));
          check(tabTops.length===4&&spread('first')<=1&&spread('surface')<=1,'#1942 15번 설정 탭마다 창 자리 같음 '+width+' '+theme+' '+JSON.stringify(tabTops));
        }
      } finally {await ctx.close();}
    }
  } finally {await closeAll(()=>browser?.close(),()=>closeServer(server));}
  assert.deepEqual(failures,[]);
});

// #1942 9번(CTO 확정 나안): 값을 고르는 곳(설정 칩·트리 고르기·트리 관리 표지·공개)의 고른 것은 '진주 채움 알약' 한 벌이다
// — 바탕 --lt-primary·글자 --lt-primary-ink·알약 모서리. 설정은 네모 9px, 트리 고르기는 금색 채움 모서리 10, 표지는 금테였다.
test('#1942 9번 값 고르기의 고른 것은 진주 채움 알약(설정·트리 고르기·트리 관리, 1440·390 × 밤·정원)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve(), base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  const failures = [], check = (ok, why) => { if (!ok) failures.push(why); };
  const input = (i) => ({ subject: '값 고르기', title: '값 고르기 순간 ' + (i + 1), date: '2026-11-0' + (i + 1), emotion: '설렘', note: '가짜 화면 검사 기록입니다.', url: '' });
  let first = createTree(input(0));
  for (let i = 1; i < 3; i++) first = addMoment(first, input(i), first.moments[0].id);
  const trees = [first, createTree({ ...input(0), subject: '둘째', title: '둘째 트리' })];
  const workspace = { revision: 1, state: { version: 1, trees, prefs: {} }, subject: 'pick-audit-fake', writeSubjectBound: true, savedAt: '2026-11-20T00:00:00.000Z' };
  const LOOK = (sel) => { const e = document.querySelector(sel); if (!e) return null; const s = getComputedStyle(e), r = e.getBoundingClientRect(); const span = e.querySelector('span'); const lines = span ? Math.round(span.getBoundingClientRect().height / parseFloat(getComputedStyle(span).lineHeight)) : 1; return { bg: s.backgroundColor, color: s.color, border: s.borderTopColor, radius: parseFloat(s.borderTopLeftRadius), h: Math.round(r.height), lines }; };
  try {
    for (const theme of ['night', 'garden']) for (const [width, height] of [[1440, 900], [390, 844]]) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
      try {
        await ctx.addInitScript((t) => localStorage.setItem('lt41.theme', t), theme);
        await ctx.route('**/*', (route) => {
          const u = new URL(route.request().url());
          if (u.origin !== base) return route.abort();
          if (u.pathname === '/api/workspace') return route.fulfill({ status: 200, json: workspace });
          if (u.pathname.startsWith('/api/')) return route.fulfill({ status: 200, json: { ok: true, items: [] } });
          return route.continue();
        });
        const page = await ctx.newPage();
        await page.goto(base + '/v41/?account=1#shelf');
        await page.waitForFunction(() => window.LT41?.trees?.length === 2 && !document.querySelector('#account-avatar')?.hidden);
        const key = width + ' ' + theme;
        const want = await page.evaluate(() => { const p = document.createElement('i'); p.style.cssText = 'position:absolute;background:var(--lt-primary);color:var(--lt-primary-ink)'; document.body.append(p); const s = getComputedStyle(p), out = { bg: s.backgroundColor, color: s.color }; p.remove(); return out; });
        const pill = (look, name) => {
          check(!!look, key + ' ' + name + ' 찾음');
          if (!look) return;
          check(look.bg === want.bg && look.color === want.color, key + ' ' + name + ' 진주 채움 ' + JSON.stringify({ look, want }));
          check(look.radius >= look.h / 2, key + ' ' + name + ' 알약 모서리 ' + look.radius + '/' + look.h);
        };
        await openHeaderSettings(page);
        await page.locator('#account-settings[open]').waitFor();
        pill(await page.evaluate(LOOK, '#account-settings-screen .settings-choice button[aria-checked="true"]'), '설정 고른 칩');
        const idle = await page.evaluate(LOOK, '#account-settings-screen .settings-choice button[aria-checked="false"]');
        check(!!idle && idle.radius >= idle.h / 2 && idle.bg !== want.bg, key + ' 설정 쉬는 칩은 같은 알약·채움 없음 ' + JSON.stringify(idle));
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => !document.getElementById('account-settings')?.open);
        await clickToolbarTreeChoice(page);
        await page.locator('#tree-popover .tree-item[aria-checked="true"]').waitFor();
        // #2234: 고른 줄은 진주 채움 알약이 아니라 옅은 바탕 + 왼쪽 세로줄 + 오른쪽 ✓다. 올린 줄은 더 옅다.
        const selectedRow = await page.evaluate(() => {
          const row = document.querySelector('#tree-popover .tree-item[aria-checked="true"]');
          const s = getComputedStyle(row), cs = getComputedStyle(row, '::before');
          const check = row.querySelector('.tree-check');
          return { bg: s.backgroundColor, barW: parseFloat(cs.width) || 0, barBg: cs.backgroundColor, check: !!check && check.getClientRects().length > 0 };
        });
        check(selectedRow.bg !== want.bg, key + ' 트리 고른 줄은 진주 채움 아님 ' + JSON.stringify(selectedRow));
        check(selectedRow.barW >= 2 && selectedRow.barBg !== 'rgba(0, 0, 0, 0)', key + ' 고른 줄 왼쪽 세로줄 ' + JSON.stringify(selectedRow));
        check(selectedRow.check, key + ' 고른 줄 오른쪽 ✓');
        const other = await page.evaluate(() => {
          const row = document.querySelector('#tree-popover .tree-item[aria-checked="false"]');
          if (!row) return null;
          const r = row.getBoundingClientRect();
          return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
        });
        let hoverBg = null;
        if (other) {
          await page.mouse.move(other.x, other.y);
          await page.waitForTimeout(80);
          hoverBg = await page.evaluate(() => getComputedStyle(document.querySelector('#tree-popover .tree-item[aria-checked="false"]')).backgroundColor);
          await page.mouse.move(8, 8);
        }
        check(!!hoverBg && hoverBg !== 'rgba(0, 0, 0, 0)' && hoverBg !== selectedRow.bg, key + ' 올린 줄은 고른 줄과 다른 옅은 바탕 ' + hoverBg + ' / ' + selectedRow.bg);
        await page.locator('#tree-popover [data-tree-action="manage"]').first().click();
        await page.locator('#tree-manager[open]').waitFor();
        const cover = await page.evaluate(LOOK, '#tree-cover-method .cover-method-option:has(input:checked)');
        pill(cover, '트리 관리 표지 고른 칩');
        if (width === 1440 && cover) check(cover.lines === 1, key + ' 표지 칩 글자 한 줄(' + cover.lines + '줄)');
        const vis = await page.evaluate(() => [...document.querySelectorAll('#tree-manager .tree-visibility .settings-choice button')].map((b) => { const s = getComputedStyle(b); return parseFloat(s.borderTopLeftRadius) >= b.getBoundingClientRect().height / 2; }));
        check(vis.length === 2 && vis.every(Boolean), key + ' 트리 관리 공개 칩 알약 ' + JSON.stringify(vis));
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); await new Promise((r) => server.close(r)); }
  assert.deepEqual(failures, []);
});


test('#2129 서재·책 공유 진입과 기존 주소 우선 표시(1440·390 밤·정원)', {timeout: 180000}, async t => {
  const {existsSync} = await import('node:fs');
  const {chromium} = await import('playwright');
  if (!existsSync(chromium.executablePath())) {t.skip('브라우저 실행 파일 없음');return;}
  const {serve} = await import('./helpers/screen-audit.mjs');
  const {closeAll,closeServer} = await import('./helpers/close-all.mjs');
  const {createTree} = await import('../public/v41/domain.mjs');
  const {CONTRAST_FN} = await import('./helpers/shell-states.mjs');
  const captureDir=process.env.LT_2129_CAPTURE_DIR;
  const measurements=[];
  if(captureDir)mkdirSync(captureDir,{recursive:true});
  const tree = createTree({subject:'시험',title:'가짜 트리',emotion:'설렘',date:'2026-12-01',url:'',note:''},'2026-12-01T00:00:00Z');
  const data = {revision:1,state:{version:1,trees:[tree],prefs:{}},subject:'share-qa-2129',writeSubjectBound:true,savedAt:'2026-12-01T00:00:00Z'};
  const shared={id:'share-qa-2129-existing',treeId:tree.id,status:'active',origin:'manual',view:'book',createdAt:'2026-12-01T00:00:00Z'};
  const server=await serve({}, {port:0});
  let browser;
  try {
    browser=await chromium.launch({headless:true,args:['--lt-share-2140']});
    const base='http://127.0.0.1:'+server.address().port;
    for (const [width,theme] of [[1440,'night'],[390,'garden'],[1440,'garden'],[390,'night']]) {
      const context=await browser.newContext({ locale: 'ko-KR',viewport:{width,height:width===390?844:900},colorScheme:theme==='night'?'dark':'light',reducedMotion:'reduce'});
      let active=true;
      const themedData={...data,state:{...data.state,prefs:{theme}}};
      try {
        await context.addInitScript(value=>{try{localStorage.setItem('lt41.theme',value);localStorage.setItem('lt41.tips.firstTree','1')}catch{}},theme);
        await context.route('**/*',route=>{
          const req=route.request(),url=new URL(req.url());
          if(url.origin!==base)return route.abort();
          if(url.pathname==='/api/workspace')return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(themedData)});
          if(url.pathname==='/api/account')return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,email:'qa-share@example.invalid',subject:data.subject})});
          if(url.pathname==='/api/shares')return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({shares:active?[shared]:[],nextCursor:null})});
          if(url.pathname.startsWith('/api/trees/')&&url.pathname.endsWith('/visibility'))return route.fulfill({status:200,contentType:'application/json',body:'{"visibility":"public"}'});
          if(url.pathname.startsWith('/api/trees/')&&url.pathname.endsWith('/discover'))return route.fulfill({status:200,contentType:'application/json',body:'{"discover":false}'});
          if(url.pathname.startsWith('/api/'))return route.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"items":[]}'});
          return route.continue();
        });
        const page=await context.newPage();
        const pageErrors=[];
        const snap=async name=>{if(!captureDir)return;await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:join(captureDir,name+'-'+width+'-'+theme+'.jpg'),type:'jpeg',quality:70,animations:'disabled'});};
        const contrast=async (target,label)=>{let result;for(let attempt=0;attempt<20;attempt++){result=await target.evaluate(CONTRAST_FN).catch(()=>null);if(Number.isFinite(result?.ratio))break;await page.waitForTimeout(100);}assert.ok(result?.ratio>=4.5,label+' '+width+' '+theme+' 대비 '+JSON.stringify(result));return result.ratio;};
        // #2140: 서재는 카드가 그려질 때 공유 단추 요소가 다시 만들어질 수 있다.
        // 붙어 있고 보이는 단추를 다시 찾아 쓰고, 다시 그린 뒤에는 새 단추가 실제로 붙고 보이기를 기다린다.
        // #2711: 서재에서 공유하기는 ⋯ 메뉴 맨 위 — 입구는 가운데 책 ⋯ 단추다.
        const findEntry=()=>page.frameLocator('#view').locator('.book-card .book-manage:visible').first();
        const openShareFromShelf=async(entry)=>{await entry.click({timeout:5000});await page.frameLocator('#view').locator('#bookManageMenu [data-share-tree]').waitFor({state:'visible',timeout:5000});await page.frameLocator('#view').locator('#bookManageMenu [data-share-tree]').click({timeout:5000});};
        const waitAttachedVisible=async(target,label)=>{for(let attempt=0;attempt<20;attempt++){try{await target.waitFor({state:'visible',timeout:500});return;}catch{}await page.waitForTimeout(100);}assert.fail(label+' '+width+' '+theme+' 단추가 붙어 보이지 않음');};
        page.on('pageerror',error=>pageErrors.push(error.message.slice(0,180)));
        await page.goto(base+'/v41/?account=1#shelf',{waitUntil:'load',timeout:20000});
        await page.waitForFunction(()=>!!window.LT41?.trees?.length&&!document.querySelector('#account-avatar')?.hidden,null,{timeout:20000});
        // #2140: 서재는 뜬 뒤 내 트리들의 소개 값을 확인하고 한 번 더 그린다 — 배치가 끝나 그리기가 끝난 표시를 기다린다(고정 시간 없음).
        // 서버 소스가 아니면 확인 자체가 없어 표시도 없다 — 그런 경우는 기다리지 않고 넘어간다.
        await page.frameLocator('#view').locator('#shelfRail[data-lt-discover-batch="done"]').waitFor({timeout:9000}).catch(()=>{});
        // 서재는 마지막 책 카드가 그려진 뒤에 바뀔 수 있으므로 현재 보이는 단추를 다시 찾는다.
        let entry=findEntry();
        await waitAttachedVisible(entry,'서재 공유 단추');
        let size={w:0,h:0};
        for(let attempt=0;attempt<20;attempt++){
          size=await entry.evaluate(el=>{const r=el.getBoundingClientRect();return {w:r.width,h:r.height};}).catch(()=>({w:0,h:0}));
          if(size.w>=44&&size.h>=44)break;
          await page.waitForTimeout(100);
        }
        assert.ok(size.h>=44&&size.h<=48&&size.w>=44&&size.w<=72,theme+' '+width+' 서재 공유 누름 영역 '+JSON.stringify(size));
        await page.evaluate(() => {window.__shareMessages=[];window.addEventListener('message',event=>{if(event.origin===location.origin)window.__shareMessages.push(event.data?.type || '')});});
        const shelfContrast=await contrast(entry,'서재 공유');
        let geometry;
        let geometryPrev='',geometryStable=0;
        for(let attempt=0;attempt<20;attempt++){
          geometry=await entry.evaluate(e=>{const a=e.getBoundingClientRect(),card=e.closest('.book-card'),cover=card.querySelector('.book-cover'),meta=card.querySelector('.book-card-meta'),intersects=b=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;return {coverOverlap:!!cover&&intersects(cover.getBoundingClientRect()),metaOverlap:!!meta&&intersects(meta.getBoundingClientRect()),height:a.height,width:a.width};}).catch(()=>null);
          const geometryKey=JSON.stringify(geometry);
          if(geometry?.width>=44&&geometry?.height>=44){geometryStable=geometryKey===geometryPrev?geometryStable+1:0;if(geometryStable>=2)break;}else geometryStable=0;
          geometryPrev=geometryKey;
          await page.waitForTimeout(100);
        }
        assert.ok(geometry?.width>=44&&geometry?.height>=44,'현재 책 공유 단추의 실제 누름 영역 '+JSON.stringify(geometry));
        // #2410: 겹침 단정이 실패할 때만 두 요소의 사각형과 글꼴 상태를 출력한다 — 통과할 때는 아무것도 내지 않는다.
        if(geometry.coverOverlap!==false||geometry.metaOverlap!==false){
          const overlapDiag=await entry.evaluate((entryEl)=>{
            const doc=entryEl.ownerDocument;
            const rectOf=e=>{if(!e)return null;const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,left:r.left,top:r.top,right:r.right,bottom:r.bottom};};
            const nameOf=e=>e?(e.id?'#'+e.id:'')+(e.className&&typeof e.className==='string'?'.'+e.className.trim().split(/\s+/).join('.'):''):null;
            const card=entryEl.closest('.book-card');
            const cover=card?.querySelector('.book-cover');
            const meta=card?.querySelector('.book-card-meta');
            let fontsStatus=null;
            try{fontsStatus=doc.fonts?.status||null;}catch{fontsStatus=null;}
            return {
              viewport:{width:doc.defaultView.innerWidth,height:doc.defaultView.innerHeight},
              fontsStatus,
              entry:nameOf(entryEl),entryRect:rectOf(entryEl),
              cover:nameOf(cover),coverRect:rectOf(cover),
              meta:nameOf(meta),metaRect:rectOf(meta)
            };
          }).catch(()=>null);
          console.log('SHARE_OVERLAP_DIAG '+JSON.stringify({width,theme,geometry,diag:overlapDiag}));
        }
        assert.equal(geometry.coverOverlap,false,'표지 위 공유 겹침');assert.equal(geometry.metaOverlap,false,'책 이름·날짜 위 공유 겹침');
        entry=findEntry();
        await waitAttachedVisible(entry,'서재 공유 단추(첫 누름 전)');
        await entry.scrollIntoViewIfNeeded();
        await snap('shelf-shared');
        await openShareFromShelf(entry);
        await page.locator('#share-current:not([hidden])').waitFor({timeout:9000}).catch(async error => {
          await page.evaluate(() => document.getElementById('share-menu')?.click());
          await page.waitForTimeout(250);
          const state = await page.evaluate(() => ({open:document.getElementById('share-panel')?.open,currentHidden:document.getElementById('share-current')?.hidden,treeId:window.LT41?.tree?.id,source:window.LT41?.source,member:document.body.dataset.member,avatarHidden:document.getElementById('account-avatar')?.hidden,journalHidden:document.getElementById('account-journal')?.hidden,writable:window.LT41?.writable,writeMenu:document.getElementById('write-menu')?.textContent,saveFeedback:document.getElementById('save-feedback')?.textContent?.slice(0,100),modelKeys:Object.keys(window.LT41||{}).slice(0,18),shareMenuHandler:typeof document.getElementById('share-menu')?.onclick,activeCopyHandler:typeof document.getElementById('share-current-copy')?.onclick,ownerVerified:window.LT41?.ownerVerified,messages:window.__shareMessages,authPhase:document.documentElement.dataset.ltAuthPhase,readOnly:window.LT41?.readOnly,hash:location.hash,toast:document.getElementById('toast')?.textContent?.slice(0,180),list:document.getElementById('share-list')?.textContent?.slice(0,160),feedback:document.getElementById('share-feedback')?.textContent}));
          throw new Error('공유 중 화면 대기 실패: '+JSON.stringify({...state,pageErrors})+' / '+error.message);
        });
        const address=(await page.locator('#share-current-url').textContent()).trim();
        assert.ok(address.includes(shared.id),'공유 중 주소 글자가 보임');
        assert.equal(await page.locator('#share-steps').isVisible(),false,'기존 주소가 있으면 단계 숨김');
        // #2962: 기존 주소가 있어도 공개 여부·둘러보기 소개 칸은 첫 화면에 바로 보인다.
        assert.equal(await page.locator('#share-visibility').isVisible(),true,'기존 주소가 있어도 공개·둘러보기 소개 칸이 보인다');
        assert.equal(await page.locator('#share-disc-on').isVisible(),true,'둘러보기 소개 단추가 보인다');
        assert.equal(await page.locator('#share-vis-public').isVisible(),true,'공개 여부 단추가 보인다');
        assert.ok(await page.locator('#share-current-copy').isVisible(),'복사 가능');
        assert.ok(await page.locator('#share-current-open').isVisible(),'열어 보기 가능');
        assert.ok(await page.locator('#share-new-note').isVisible(),'새 주소 안내는 누르기 전에 표시');
        const noteOrder=await page.locator('#share-new-note').evaluate(e=>!!(e.compareDocumentPosition(document.getElementById('share-start-new'))&Node.DOCUMENT_POSITION_FOLLOWING));
        assert.equal(noteOrder,true,'안내가 새 주소 단추보다 앞에 있다');
        // #2140: 공유 중일 때 주 단추는 '복사'다 — 주소 바로 아래 가장 진한 칠로 두고,
        // '새 주소 만들기'는 테두리만 있는 보조 단추로 낮춘다.
        const weight=await page.evaluate(()=>{const $=s=>document.getElementById(s),copy=$('share-current-copy'),open=$('share-current-open'),startNew=$('share-start-new'),url=$('share-current-url');const probe=document.createElement('i');probe.style.cssText='position:absolute;background:var(--lt-primary)';document.body.append(probe);const primary=getComputedStyle(probe).backgroundColor;probe.remove();const bg=e=>getComputedStyle(e).backgroundColor;return {copyFilled:bg(copy)===primary,openOutlined:bg(open)!==primary,startNewOutlined:bg(startNew)!==primary,copyDirectlyBelowUrl:Math.abs(copy.parentElement.getBoundingClientRect().top-url.getBoundingClientRect().bottom)<=16};});
        assert.equal(weight.copyFilled,true,theme+' '+width+' 공유 중 주 단추는 복사(진한 칠)');
        assert.equal(weight.openOutlined,true,theme+' '+width+' 열어 보기는 테두리 단추');
        assert.equal(weight.startNewOutlined,true,theme+' '+width+' 새 주소 만들기는 보조 단추');
        assert.equal(weight.copyDirectlyBelowUrl,true,theme+' '+width+' 복사는 주소 바로 아래');
        const panelMeasures={};
        for(const id of ['share-current-url','share-current-copy','share-current-open','share-new-note','share-start-new']){
          const el=page.locator('#'+id);panelMeasures[id]=await contrast(el,id);if(['share-current-copy','share-current-open','share-start-new'].includes(id)){const r=await el.boundingBox();assert.ok(r&&r.height>=44&&r.width>=44,id+' 누름 영역');}
        }
        await snap('share-active');
        await page.locator('#share-start-new').click();
        assert.ok(await page.locator('#share-new-note').isVisible(),'새 주소 안내');
        assert.match(await page.locator('#share-new-note').innerText(),/전에 보낸 주소는 그대로/);
        assert.ok(await page.locator('#share-steps').isVisible(),'새 주소를 만들 때 단계가 나타남');

        await snap('share-new');
        // 아직 공유하지 않은 트리에서도 이전의 세 단계가 남는다.
        active=false;
        await page.locator('[data-close="share-panel"]').click();
        entry=findEntry();
        await waitAttachedVisible(entry,'서재 공유 단추(두 번째 누름 전)');
        await entry.scrollIntoViewIfNeeded();
        await snap('shelf-unshared');
        await page.evaluate(() => {window.__shareMessages=[];window.addEventListener('message',event=>{if(event.origin===location.origin)window.__shareMessages.push(event.data?.type || '')});});
        await openShareFromShelf(entry);
        await page.waitForFunction(()=>document.getElementById('share-list')?.textContent?.includes('아직 만든 공유 주소가 없어요.'),null,{timeout:9000});
        assert.equal(await page.locator('#share-current').isVisible(),false);
        assert.ok(await page.locator('#share-steps').isVisible());
        assert.equal(await page.locator('#share-steps li').count(),3);
        await snap('share-unshared');
        await page.locator('[data-close="share-panel"]').click();

        // 책 머리줄에서도 기존 공유 창을 직접 연다(한 번 누름).
        active=true;
        await page.goto(base+'/v41/?account=1#book',{waitUntil:'load',timeout:20000});
        await page.waitForFunction(()=>!!window.LT41?.trees?.length,null,{timeout:15000});
        const bookEntry=page.frameLocator('#view').locator('#book-share-direct');
        // #2567: AI 입구가 들어간 뒤 390 책 줄에서는 공유가 ⋯ 메뉴 맨 위에 접힐 수 있다 — 접혔으면 메뉴를 열어 본다.
        const bookInMenu=await bookEntry.evaluate(el=>!!el.closest('.lt-toolbar-menu')).catch(()=>false);
        if(bookInMenu)await page.frameLocator('#view').locator('.lt-toolbar-more').click();
        await bookEntry.waitFor({state:'visible',timeout:16000});
        assert.ok((await bookEntry.evaluate(el=>el.getBoundingClientRect().height))>=(bookInMenu?36:44),'책 공유 누름 영역');
        const bookContrast=await contrast(bookEntry,'책 공유');
        await snap('book-shared');
        measurements.push({width,theme,shelfContrast,bookContrast,panelMeasures,geometry});
        console.log('SHARE_2129',JSON.stringify(measurements.at(-1)));
        await bookEntry.click({timeout:5000});
        await page.locator('#share-current:not([hidden])').waitFor({timeout:9000}).catch(async error => {
          await page.evaluate(() => document.getElementById('share-menu')?.click());
          await page.waitForTimeout(250);
          const state = await page.evaluate(() => ({open:document.getElementById('share-panel')?.open,currentHidden:document.getElementById('share-current')?.hidden,treeId:window.LT41?.tree?.id,source:window.LT41?.source,member:document.body.dataset.member,avatarHidden:document.getElementById('account-avatar')?.hidden,journalHidden:document.getElementById('account-journal')?.hidden,writable:window.LT41?.writable,writeMenu:document.getElementById('write-menu')?.textContent,saveFeedback:document.getElementById('save-feedback')?.textContent?.slice(0,100),modelKeys:Object.keys(window.LT41||{}).slice(0,18),shareMenuHandler:typeof document.getElementById('share-menu')?.onclick,activeCopyHandler:typeof document.getElementById('share-current-copy')?.onclick,ownerVerified:window.LT41?.ownerVerified,messages:window.__shareMessages,authPhase:document.documentElement.dataset.ltAuthPhase,readOnly:window.LT41?.readOnly,hash:location.hash,toast:document.getElementById('toast')?.textContent?.slice(0,180),list:document.getElementById('share-list')?.textContent?.slice(0,160),feedback:document.getElementById('share-feedback')?.textContent}));
          throw new Error('공유 중 화면 대기 실패: '+JSON.stringify({...state,pageErrors})+' / '+error.message);
        });
      } finally {await context.close();}
    }
  } finally {if(captureDir)writeFileSync(join(captureDir,'metrics.json'),JSON.stringify(measurements,null,2)+'\n');await closeAll(()=>browser?browser.close():Promise.resolve(),()=>closeServer(server));}
});
