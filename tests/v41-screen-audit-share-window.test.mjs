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
      const ctx=await browser.newContext({viewport:{width,height},reducedMotion:'reduce'});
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
          const panel=$('#share-panel'), form=$('#share-form'), r=rect(panel), fr=rect(form), preview=$('#share-preview');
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
          const labelGaps=['#share-moment','#share-view'].map(id=>{const select=$(id),range=document.createRange();range.selectNode(select.parentElement.firstChild);return rect(select).top-range.getBoundingClientRect().bottom});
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
        else assert.equal(await accountStyle.count(),0);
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
      const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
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
        pill(await page.evaluate(LOOK, '#tree-popover .tree-item[aria-checked="true"]'), '트리 고르기 지금 트리');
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
