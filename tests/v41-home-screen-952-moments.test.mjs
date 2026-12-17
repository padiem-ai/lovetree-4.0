// #952 첫 화면 시험의 순간 목록·상세·크게 보기 묶음 — 2026-12-12에 v41-home-screen-952.test.mjs에서 나눴다.
// 첫 화면 잡의 단계가 9분을 넘던 것을, 이 묶음을 screen-home-detail 잡으로 옮겨 두 잡 모두 9분 아래로 맞춘다.
// 공용 준비는 ./helpers/home-952-boot.mjs에 있고, 실행 환경값(LT_HOME_952_REQUIRE)은 원래 단계와 같다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './helpers/screen-audit.mjs';
import { createTree, addMoment } from '../public/v41/domain.mjs';
import { REQUIRE952, skip952, chromium952, boot952, close952, openList1887 } from './helpers/home-952-boot.mjs';

test('#1378 첫 화면 YouTube 크게 보기 390·1440 × 밤·정원과 닫기', {skip: REQUIRE952 ? false : skip952,timeout:180000},async()=>{
  if(skip952)assert.fail(skip952);
  const {inspectYoutubeIframe,countYoutubeAutoplay}=await import('./helpers/youtube-embed-audit.mjs');
  const browser=await chromium952.launch({headless:true});
  try{
    for(const width of [390,1440])for(const theme of ['night','garden']){
      const tree=createTree({subject:'기억',title:'첫 번째 영상',date:'2026-11-20',emotion:'설렘',note:'기록',url:'https://www.youtube.com/watch?v=dQw4w9WgXcQ'},'2026-11-20T00:00:00Z');
      tree.moments[0].image='https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg';
      tree.moments[0].youtubeThumb=true;
      const workspace={revision:1,state:{version:1,trees:[tree],prefs:{}},subject:'visual-audit-fake',writeSubjectBound:true,savedAt:'2026-11-20T00:00:00Z'};
      const h=await boot952(browser,{member:true,width,initStorage:{'lt41.theme':theme,'lt41.boardTheme':theme==='night'?'night':'paper'},routes:{
        '/api/workspace':r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(workspace)}),
        '/api/youtube/oembed':r=>r.fulfill({status:200,contentType:'application/json',body:'{"title":"Test"}'})
      }});
      try{
        const frame=h.frame;
        await frame.locator('.recent-card').waitFor({state:'visible',timeout:15000});
        const capture=process.env.LT_HOME_YT_CAPTURE_DIR;
        if(capture){const fs=await import('node:fs');fs.mkdirSync(capture,{recursive:true});await h.page.screenshot({path:`${capture}/before-${width}-${theme}.png`});}
        assert.equal(await frame.locator('#mediaVisualHome iframe').count(),0,'카드 상태에서 iframe 없음');
        await frame.locator('.recent-meta strong').click();
        await frame.locator('#mediaViewerHome.open').waitFor({state:'visible'});
        const play=frame.locator('#mediaPlayHome');
        await play.waitFor({state:'visible',timeout:10000});
        await play.click();
        const iframe=frame.locator('#mediaVisualHome iframe');
        await iframe.waitFor({state:'visible'});
        await h.page.locator('body.lt-viewer-open').waitFor({state:'attached'});
        const m=await inspectYoutubeIframe(iframe);
        const outerBlockers=await h.page.evaluate(()=>{
          const host=document.querySelector('#view'),root=host.contentDocument.querySelector('#orbit').shadowRoot;
          const video=root.querySelector('#mediaVisualHome iframe');
          const a=host.getBoundingClientRect(),b=video.getBoundingClientRect();
          return [0.1,0.5,0.9].flatMap(y=>[0.1,0.5,0.9].filter(x=>document.elementFromPoint(a.left+b.left+b.width*x,a.top+b.top+b.height*y)!==host)).length;
        });
        console.log('HOME_PLAYER',JSON.stringify({width,theme,w:m.width,h:m.height,blocked:m.blocked,outerBlockers}));
          assert.equal(m.minimum200,true,`${width} ${theme} player ${m.width}x${m.height}`);
          assert.equal(m.blocked,0,`${width} ${theme} blockers ${m.blockers}`);
          assert.equal(outerBlockers,0,`${width} ${theme} shell overlays on player`);
          assert.ok(await countYoutubeAutoplay(frame)<=1,'autoplay <=1');
          if(capture)await h.page.screenshot({path:`${capture}/after-${width}-${theme}.png`});
          await frame.locator('#mediaCloseHome').evaluate(button=>button.click());
          assert.equal(await frame.locator('#mediaVisualHome iframe').count(),0,'닫은 후 iframe 0');
          assert.equal(await frame.locator('#mediaViewerHome.open').count(),0,'뷰어 닫힘');
      }finally{await close952(h);}
    }
  }finally{await browser.close();}
});

test('#1378 첫 화면 YouTube 재생 불가 시 iframe 제거·원본 링크', {skip: REQUIRE952 ? false : skip952,timeout:120000},async()=>{
  if(skip952)assert.fail(skip952);
  const browser=await chromium952.launch({headless:true});
  try{
    for(const status of [401,404]){
      const tree=createTree({subject:'기억',title:'재생 불가 순간',date:'2026-11-20',emotion:'설렘',note:'기록',url:'https://www.youtube.com/watch?v=dQw4w9WgXcQ'},'2026-11-20T00:00:00Z');
      tree.moments[0].image='https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg';
      tree.moments[0].youtubeThumb=true;
      const workspace={revision:1,state:{version:1,trees:[tree],prefs:{}},subject:'visual-audit-fake',writeSubjectBound:true,savedAt:'2026-11-20T00:00:00Z'};
      const h=await boot952(browser,{member:true,width:390,routes:{
        '/api/workspace':r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(workspace)}),
        '/api/youtube/oembed':r=>r.fulfill({status,contentType:'application/json',body:'{}'})
      }});
      try{
        await h.frame.locator('.recent-meta strong').click();
        await h.frame.locator('#mediaViewerHome.open').waitFor({state:'visible'});
        await h.frame.locator('#mediaExternalHome').waitFor({state:'attached',timeout:15000});
        assert.equal(await h.frame.locator('#mediaVisualHome iframe').count(),0,'재생 불가에서 iframe 0');
        assert.equal(await h.frame.locator('#mediaPlayHome').isVisible(),false,'재생 단추 숨김');
        assert.match(await h.frame.locator('#mediaExternalHome').getAttribute('href'),/youtube\.com\/watch\?v=dQw4w9WgXcQ/,'원본 링크');
        // #2333: 390에서는 외부 링크가 더 보기 메뉴 첫 항목에 있다 — 메뉴를 열어 문구와 동작을 확인한다.
        await h.frame.locator('#mediaMoreHome').click();
        await h.frame.locator('#mediaMoreMenuHome').waitFor({state:'visible',timeout:15000});
        assert.match(await h.frame.locator('#mediaMoreMenuHome button').first().innerText(),/YouTube에서 보기/,'390에서는 더 보기 메뉴 첫 항목이 YouTube 링크다');
        const menuPopup=h.page.waitForEvent('popup',{timeout:10000}).catch(()=>null);
        await h.frame.locator('#mediaMoreMenuHome button').first().click();
        const opened=await menuPopup;
        assert.ok(opened,'390 메뉴의 YouTube 항목이 새 창을 연다');
        await opened.waitForLoadState('domcontentloaded',{timeout:10000}).catch(()=>{});
        const openedUrl=opened.url();
        assert.ok(openedUrl.includes('youtube.com')||openedUrl.startsWith('chrome-error:'),'390 메뉴의 YouTube 항목이 원본 링크를 연다: '+openedUrl);
        await h.frame.locator('#mediaCloseHome').evaluate(el=>el.click());
        assert.equal(await h.frame.locator('#mediaVisualHome iframe').count(),0,'닫기 후 iframe 0');
      }finally{await close952(h);}
    }
  }finally{await browser.close();}
});

test('#1449 첫 화면 순간 상세 창 정보·출처·테마·누름 영역을 실제 화면에서 검증한다', {skip:REQUIRE952?false:skip952,timeout:600000},async()=>{
  if(skip952)assert.fail(skip952);
  const {mkdirSync}=await import('node:fs');
  const {join}=await import('node:path');
  const capture=process.env.LT_1449_CAPTURE_DIR||'';
  const phase=process.env.LT_1449_PHASE||'after';
  const only=process.env.LT_1449_ONLY||'';
  const debug=process.env.LT_1449_DEBUG==='1';
  if(capture)mkdirSync(capture,{recursive:true});
  const port=Number(process.env.LT_TEST_PORT||0);
  const server=await serve({}, {port});
  const base=`http://127.0.0.1:${server.address().port}`;
  const at=i=>'2026-11-'+String(i+1).padStart(2,'0')+'T00:00:00.000Z';
  const scenes=[
    {key:'vertical',label:'세로 영상',url:'https://www.youtube.com/shorts/a1111111111',vertical:true,external:'YouTube에서 보기 ↗'},
    {key:'landscape',label:'가로 영상',url:'https://www.youtube.com/watch?v=b2222222222',vertical:false,external:'YouTube에서 보기 ↗'},
    {key:'photo',label:'사진',url:`${base}/api/media/00000000-0000-4000-8000-000000000003.png`,vertical:false,external:null},
    {key:'memo',label:'메모',url:'',vertical:false,external:null},
    {key:'instagram',label:'인스타그램',url:'https://www.instagram.com/p/test1449/',vertical:false,external:'Instagram에서 보기 ↗',capture:false},
    {key:'tiktok',label:'틱톡',url:'https://www.tiktok.com/@test/video/1449',vertical:false,external:'TikTok에서 보기 ↗',capture:false},
    {key:'site',label:'일반 사이트',url:'https://example.com/moment/1449',vertical:false,external:'사이트에서 보기 ↗',capture:false}
  ];
  function fixture(scene){
    const mediaMetadata=scene.key==='memo'||scene.key==='photo'?null:{vertical:scene.vertical,width:scene.vertical?1080:1600,height:scene.vertical?1920:900,thumbnail:'https://i.ytimg.com/vi/a1111111111/hqdefault.jpg'};
    let tree=createTree({subject:'시험 대상',title:'시험 트리',date:'2026-11-20',emotion:'설렘',note:'가짜 기록 메모',url:scene.url,mediaMetadata},at(0));
    tree.moments[0].title='첫 번째 순간';
    const root=tree.moments[0].id;
    tree=addMoment(tree,{title:'다음 순간',note:'다음 순간 메모',emotion:'고마움',date:'2026-11-21',url:'https://www.youtube.com/watch?v=c3333333333',mediaMetadata:{thumbnail:'https://i.ytimg.com/vi/c3333333333/hqdefault.jpg'},relation:'첫 번째 길로 이어졌어요'},root,at(1));
    tree=addMoment(tree,{title:'갈림길 순간',note:'갈림길 메모',emotion:'즐거움',date:'2026-11-22',url:'https://www.youtube.com/watch?v=d4444444444',mediaMetadata:{thumbnail:'https://i.ytimg.com/vi/d4444444444/hqdefault.jpg'},relation:'다른 길로도 이어졌어요'},root,at(2));
    tree.coverMomentId=root;tree.coverMode='moment';tree.openView='board';
    return tree;
  }
  const image=(scene)=>`<svg xmlns="http://www.w3.org/2000/svg" width="${scene.vertical?900:1600}" height="${scene.vertical?1600:900}"><rect width="100%" height="100%" fill="${scene.vertical?'#67506f':'#496778'}"/><circle cx="30%" cy="35%" r="18%" fill="#e7c79a"/><path d="M0 75% L45% 42% L72% 66% L100% 38% V100% H0Z" fill="#263846"/></svg>`;
  const failures=[],seen=new Set();
  const check=(condition,message)=>{if(!condition&&!seen.has(message)){seen.add(message);failures.push(message);}};
  const step=(tag,name)=>{if(debug)console.log('#1449 STEP',tag,name);};
  const browser=await chromium952.launch({headless:true});
  try{
    for(const width of (only?[390]:[390,844,1440]))for(const theme of (only?[process.env.LT_1449_THEME||'night']:['night','garden']))for(const scene of scenes.filter(s=>s.capture!==false&&(!only||s.key===only))){
      const tree=fixture(scene);
      const workspace={revision:1,state:{version:1,trees:[tree],prefs:{homeMoment:{mode:'pin',treeId:tree.id,momentId:tree.moments[0].id}}},subject:'visual-audit-fake',writeSubjectBound:true,savedAt:at(3)};
      const h=await boot952(browser,{member:true,width,height:width===390?844:900,port,touch:width===390,server,initStorage:{'lt41.theme':theme},routes:{
        '/api/workspace':r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(workspace)}),
        '/api/media/':r=>r.fulfill({status:200,contentType:'image/svg+xml',body:image(scene)}),
        '/api/youtube/oembed':r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({title:'가짜 영상 제목',authorName:'시험 채널'})})
      },thumb:r=>r.fulfill({status:200,contentType:'image/svg+xml',body:image(scene)})});
      const tag=`${width}·${theme}·${scene.key}`;
      try{
        step(tag,'boot');
        await h.frame.locator('.recent-card').waitFor({state:'visible',timeout:15000});
        step(tag,'card');
        await h.page.evaluate(()=>document.getElementById('tree-tips')?.remove());
        const cardBase=`첫화면-가운데카드-${scene.key}-${width}-${theme}-${phase}.png`;
        const detailBase=`첫화면-가운데카드-순간상세창-${scene.key}-${width}-${theme}-${phase}.png`;
        await h.frame.waitForFunction(()=>{const root=document.querySelector('#orbit')?.shadowRoot;return !!root&&[...root.querySelectorAll('.recent-thumb')].every(image=>image.complete&&image.naturalWidth>0)&&!root.querySelector('dialog[open]');},null,{timeout:5000});
        if(capture)await h.page.screenshot({path:join(capture,cardBase),animations:'disabled'});
        step(tag,'card-capture');
        const meta=await h.frame.locator('.recent-meta').boundingBox();
        if(meta){
          await h.page.mouse.move(0,0);
          await h.page.waitForTimeout(50);
          const before=await h.frame.locator('.recent-meta').evaluate(el=>getComputedStyle(el).backgroundColor);
          await h.frame.locator('.recent-meta small').hover();
          await h.frame.waitForFunction(previous=>getComputedStyle(document.querySelector('#orbit').shadowRoot.querySelector('.recent-meta')).backgroundColor!==previous,before,{timeout:5000});
          const after=await h.frame.locator('.recent-meta').evaluate(el=>getComputedStyle(el).backgroundColor);
          if(debug){const hover=await h.frame.locator('.recent-meta').evaluate(el=>{const r=el.getBoundingClientRect(),root=el.getRootNode(),hit=root.elementFromPoint(r.left+24,r.bottom-12);return {hit:hit?.className||hit?.tagName,small:el.querySelector('small')?.matches(':hover'),strong:el.querySelector('strong')?.matches(':hover'),open:root.querySelector('.recent-open')?.matches(':hover'),has:el.matches(':has(small:hover)'),background:getComputedStyle(el).backgroundColor};});console.log('#1449 HOVER',tag,JSON.stringify({before,after,hover}));}
          check(after!==before,`${tag}: 설명 영역 마우스 올림 배경 변화`);
        }
        const cue=await h.frame.locator('.recent-detail-cue').evaluateAll(els=>els.map(el=>({text:el.textContent,opacity:getComputedStyle(el).opacity}))).catch(()=>[]);
        check(cue.length===1&&cue[0].text.includes('자세히'),`${tag}: 제목 옆 자세히 안내`);
        if(width===390)check(cue[0]?.opacity==='1',`${tag}: 터치에서 자세히 안내 상시 표시`);
        // #1939 27: 터치(390)에서는 제목 옆 '자세히 ›' 하나만 보인다. 아래 줄의 '자세히 보기 →'까지 함께 보이던 중복을 막는다(글자는 남아 있어 아래 문구 시험은 그대로).
        if(width===390){const shown=await h.frame.locator('.recent-meta').evaluate(el=>[...el.querySelectorAll('*')].filter(node=>node.children.length===0&&/자세히/.test(node.textContent||'')&&node.getClientRects().length>0).length);check(shown===1,`${tag}: 카드 안 '자세히' 안내는 하나만 보인다(${shown}개)`);}
        const copy=await h.frame.locator('.recent-meta').textContent();
        check(copy.includes('자세히 보기')&&!copy.includes('이어 보기'),`${tag}: 설명 줄 문구는 자세히 보기`);
        await h.frame.locator('.recent-head').click();
        await h.frame.locator('.recent-menu[open]').waitFor({state:'visible',timeout:5000});
        check(!(await h.frame.locator('#mediaViewerHome').getAttribute('aria-hidden')==='false'),`${tag}: 카드 고르기만 열고 상세는 닫음`);
        await h.page.keyboard.press('Escape');
        step(tag,'controls');
        await h.frame.locator('.recent-meta strong').click();
        await h.frame.locator('#mediaViewerHome.open').waitFor({state:'visible',timeout:5000});
        step(tag,'detail');
        if(capture)await h.page.screenshot({path:join(capture,detailBase),animations:'disabled'});
        step(tag,'detail-capture');
        const facts=await h.frame.locator('#mediaViewerHome').evaluate(el=>{
          const shell=el.querySelector('.mediaShell'),close=el.querySelector('#mediaCloseHome'),body=el.querySelector('#mediaBodyHome'),why=el.querySelector('#mediaWhyHome'),tree=el.querySelector('#mediaTreeChipHome'),external=el.querySelector('#mediaExternalHome');
          const rect=n=>{const r=n?.getBoundingClientRect();return r?{left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height}:null;};
          const visible=n=>!!n&&getComputedStyle(n).display!=='none'&&getComputedStyle(n).visibility!=='hidden'&&Number(getComputedStyle(n).opacity)>.05;
          return {title:el.querySelector('#mediaTitleHome')?.textContent||'',body:body?.textContent||'',bodyVisible:visible(body),why:why?.textContent||'',whyVisible:visible(why?.closest('.mediaWhy')),tree:tree?.textContent||'',external:external?.textContent||'',externalVisible:visible(external),shell:rect(shell),close:rect(close),background:shell?getComputedStyle(shell).backgroundColor:'',color:shell?getComputedStyle(shell).color:'',primary:shell?getComputedStyle(shell.querySelector('#mediaBookHome')).backgroundColor:'',connected:[...el.querySelectorAll('[data-connected-dir]')].map(n=>({dir:n.dataset.connectedDir,text:n.textContent,thumb:!!n.querySelector('img')})),overflow:el.scrollWidth-el.clientWidth,docOverflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,small:[...el.querySelectorAll('button,a')].filter(visible).map(n=>({text:n.textContent.trim(),aria:n.getAttribute('aria-label'),...rect(n)})).filter(r=>r.width>0&&r.height>0&&(r.width<44||r.height<44))};
        });
        if(debug)console.log('#1449 FACTS',tag,JSON.stringify(facts));
        check(facts.title==='첫 번째 순간',`${tag}: 순간 제목 표시`);
        check(facts.bodyVisible&&facts.body.includes('가짜 기록 메모'),`${tag}: 메모 표시`);
        check(facts.whyVisible&&facts.why.includes('첫 번째 길')&&facts.why.includes('다른 길'),`${tag}: 다음으로 간 이유 표시`);
        check(facts.tree.includes('시험 대상'),`${tag}: 트리 칩 표시`);
        // #2333: 390에서는 외부 링크 단추를 단추 줄에서 숨기고 더 보기 메뉴에 둔다 — 보이는 것은 너비로 판정한다.
        check(width>519?facts.externalVisible===(scene.external!==null):facts.externalVisible===false,`${tag}: 출처 없음일 때 바깥 보기 단추 숨김`);
        if(scene.external)check(facts.external===scene.external,`${tag}: 출처별 단추 문구 ${scene.external}`);
        check(facts.shell&&facts.close&&facts.close.width>=44&&facts.close.height>=44&&facts.shell.right-facts.close.right<=18&&facts.shell.top-facts.close.top<=18,`${tag}: ×는 창 오른쪽 위 안쪽`);
        const colors=theme==='night'?{background:'rgba(7, 7, 12, 0.9)',color:'rgb(245, 241, 233)',primary:'rgb(238, 233, 224)'}:{background:'rgba(255, 253, 248, 0.98)',color:'rgb(64, 53, 54)',primary:'rgb(64, 53, 54)'};
        check(facts.background===colors.background&&facts.color===colors.color&&facts.primary===colors.primary,`${tag}: ${theme} 테마 토큰 색`);
        check(facts.overflow<=1&&facts.docOverflow<=1,`${tag}: 가로 넘침 0`);
        check(facts.small.length===0,`${tag}: 보이는 단추 누름 영역 44px`);
        check(facts.connected.some(x=>x.dir==='next'&&x.text.includes('갈림길 2'))&&!facts.connected.some(x=>x.dir==='prev')&&facts.connected.every(x=>x.thumb),`${tag}: 이어진 순간 썸네일·갈림길`);
        step(tag,'facts');
        const next=h.frame.locator('[data-connected-dir="next"]');
        if(await next.count()){
          await next.click();
          step(tag,'next-clicked');
          await h.frame.waitForFunction(()=>document.querySelector('#orbit').shadowRoot.querySelector('#mediaTitleHome')?.textContent==='다음 순간');
          step(tag,'next-title');
          await h.frame.locator('#mediaCloseHome').focus();
          await h.frame.locator('#mediaCloseHome').press('ArrowLeft');
          step(tag,'arrow-pressed');
          await h.frame.waitForFunction(()=>document.querySelector('#orbit').shadowRoot.querySelector('#mediaTitleHome')?.textContent==='첫 번째 순간');
          step(tag,'arrow-title');
          const prev=h.frame.locator('[data-connected-dir="prev"]');
          await next.click();
          check(await prev.count()===1,`${tag}: 이어진 순간 누르기·화살표`);
        }
        step(tag,'navigation');
        await h.page.keyboard.press('Escape');
        check(await h.frame.locator('#mediaViewerHome').getAttribute('aria-hidden')==='true',`${tag}: Esc 닫기`);
        step(tag,'closed');
        let focused='';
        try{await h.frame.waitForFunction(()=>/recent-open|recent-card/.test(document.querySelector('#orbit')?.shadowRoot?.activeElement?.className||''),null,{timeout:5000});}
        catch(error){const state=await h.frame.evaluate(()=>{const root=document.querySelector('#orbit')?.shadowRoot;return {active:root?.activeElement?.outerHTML?.slice(0,180)||'',doc:document.activeElement?.tagName||'',card:!!root?.querySelector('.recent-open')};});check(false,`${tag}: 닫은 뒤 설명 영역으로 초점 복귀 ${JSON.stringify(state)}`);}
        focused=await h.frame.evaluate(()=>document.querySelector('#orbit').shadowRoot.activeElement?.className||'');
        check(/recent-open|recent-card/.test(focused),`${tag}: 닫은 뒤 설명 영역으로 초점 복귀(실제 ${focused||'없음'})`);
        // ↻ 다른 순간: 상세 창을 열지 않고 카드만 바뀐다(이 시험은 뒤에서 카드 순간을 쓰지 않는다).
        await h.frame.locator('.recent-change').click();
        await h.frame.locator('.recent-menu[open]').waitFor({state:'hidden',timeout:1000}).catch(()=>{});
        check(await h.frame.locator('.recent-menu[open]').count()===0&&await h.frame.locator('#mediaViewerHome').getAttribute('aria-hidden')!=='false',`${tag}: 다른 순간은 창을 열지 않음`);
        console.log('#1449',tag,JSON.stringify({phase,title:facts.title,external:facts.external,background:facts.background,overflow:facts.overflow,small:facts.small.length,connected:facts.connected.length}));
      }catch(error){check(false,`${tag}: ${error.message}${h.errors?.length?` · ${h.errors.join(' | ')}`:''}`);}
      finally{step(tag,'close-context');await close952(h);step(tag,'context-closed');}
    }
    for(const scene of scenes.filter(s=>!only&&s.capture===false)){
      const tree=fixture(scene);
      const workspace={revision:1,state:{version:1,trees:[tree],prefs:{homeMoment:{mode:'pin',treeId:tree.id,momentId:tree.moments[0].id}}},subject:'visual-audit-fake',writeSubjectBound:true,savedAt:at(3)};
      const h=await boot952(browser,{member:true,width:1440,height:900,port,server,routes:{
        '/api/workspace':r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(workspace)}),
        '/api/youtube/oembed':r=>r.fulfill({status:200,contentType:'application/json',body:'{}'})
      },thumb:r=>r.fulfill({status:200,contentType:'image/svg+xml',body:image(scene)})});
      try{
        await h.frame.locator('.recent-meta strong').click();
        await h.frame.locator('#mediaViewerHome.open').waitFor({state:'visible'});
        const label=await h.frame.locator('#mediaExternalHome').textContent();
        check(label===scene.external,`1440·night·${scene.key}: 출처별 단추 문구 ${scene.external}`);
      }catch(error){check(false,`1440·night·${scene.key}: ${error.message}`);}
      finally{await close952(h);}
    }
    if(!only){
    const actionTree=fixture(scenes[1]);
    const actionWorkspace={revision:1,state:{version:1,trees:[actionTree],prefs:{homeMoment:{mode:'pin',treeId:actionTree.id,momentId:actionTree.moments[0].id}}},subject:'visual-audit-fake',writeSubjectBound:true,savedAt:at(3)};
    const bootAction=()=>boot952(browser,{member:true,width:1440,height:900,port,server,routes:{
      '/api/workspace':r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(actionWorkspace)}),
      '/api/youtube/oembed':r=>r.fulfill({status:200,contentType:'application/json',body:'{}'})
    },thumb:r=>r.fulfill({status:200,contentType:'image/svg+xml',body:image(scenes[1])})});
    const openAction=async h=>{await h.frame.locator('.recent-meta strong').click();await h.frame.locator('#mediaViewerHome.open').waitFor({state:'visible'});await h.page.evaluate(()=>{window.__1449Messages=[];addEventListener('message',event=>window.__1449Messages.push(event.data));});};
    {
      const h=await bootAction();
      try{
        await openAction(h);
        await h.frame.locator('#mediaTreeChipHome').click();
        await h.page.waitForFunction(()=>window.__1449Messages?.some(message=>message?.type==='lt41-open-tree'));
        const message=await h.page.evaluate(()=>window.__1449Messages.find(message=>message?.type==='lt41-open-tree'));
        check(message.treeId===actionTree.id&&message.id===actionTree.moments[0].id,'트리 칩은 그 트리의 순간으로 이동한다');
      }catch(error){check(false,`트리 칩 이동: ${error.message}`);}
      finally{await close952(h);}
    }
    {
      const h=await bootAction();
      try{
        await openAction(h);
        await h.frame.locator('#mediaMoreHome').click();
        const labels=await h.frame.locator('#mediaMoreMenuHome button').allTextContents();
        check(labels.includes('고치기')&&labels.includes('공유')&&labels.some(label=>label==='첫 화면에 걸기'||label==='내리기'),'⋯ 메뉴는 고치기·첫 화면에 걸기·공유를 보여 준다');
        await h.frame.locator('#mediaMoreMenuHome button').filter({hasText:'고치기'}).click();
        await h.page.waitForFunction(()=>window.__1449Messages?.some(message=>message?.type==='lt41-write'&&message?.mode==='edit'));
        check(await h.frame.locator('#mediaViewerHome').getAttribute('aria-hidden')==='true','고치기는 상세 창을 닫고 편집기로 간다');
      }catch(error){check(false,`⋯ 고치기: ${error.message}`);}
      finally{await close952(h);}
    }
    {
      const h=await bootAction();
      try{
        await openAction(h);
        await h.frame.locator('#mediaMoreHome').click();
        await h.frame.locator('#mediaMoreMenuHome button').filter({hasText:'공유'}).click();
        await h.page.waitForFunction(()=>window.__1449Messages?.some(message=>message?.type==='lt41-share'));
        await h.page.locator('#share-panel[open]').waitFor({state:'visible',timeout:5000});
        check(true,'공유는 기존 공유 판을 연다');
      }catch(error){check(false,`⋯ 공유: ${error.message}`);}
      finally{await close952(h);}
    }
    {
      const h=await bootAction();
      try{
        await openAction(h);
        await h.frame.locator('#mediaMoreHome').click();
        await h.frame.locator('#mediaMoreMenuHome button').filter({hasText:'내리기'}).click();
        await h.page.waitForFunction(()=>window.__1449Messages?.some(message=>message?.type==='lt41-home-moment'&&message?.value?.mode==='last'));
        check(await h.frame.locator('#mediaViewerHome').getAttribute('aria-hidden')==='false','첫 화면에 걸기 상태를 바꿔도 상세 창은 유지한다');
      }catch(error){check(false,`⋯ 걸기: ${error.message}`);}
      finally{await close952(h);}
    }
    }
    assert.equal(failures.length,0,`#1449 수정 ${phase} 실패 ${failures.length}건\n${failures.slice(0,24).join('\n')}${failures.length>24?'\n…':''}`);
  }finally{await browser.close();await new Promise(ok=>server.close(ok));}
});

// #1887: 휴대폰 순간 목록 — 고르기를 눌러도 가로로 넘치지 않고, 칩은 한 줄, 제목은 두 줄,
// 위 빈 띠 없이 제목·칩 줄이 위에 붙는다. 고르기 확인은 카드 안 작은 원형 체크, 동작은 아래 띠.
// 넓은 화면(1440)은 고치기 전 수치 그대로다.
// 순간 목록 시험용 가짜 작업공간 — extra 만큼 순간을 더 붙여 목록이 길게 스크롤되게 한다.
function workspace1887(extra = 0) {
  const at = i => '2026-11-' + String((i % 28) + 1).padStart(2, '0') + 'T00:00:00.000Z';
  const LONG = '무대에서본그순간을정말오래기억하고싶어서적어두는아주긴제목입니다정말깁니다';
  const trees = [];
  for (let t = 0; t < 4; t++) {
    let tree = createTree({ subject: '순간 목록 ' + t, title: t === 0 ? '아이유와 함께한 계절들' : '트리 ' + t, date: '2026-11-01', emotion: '설렘', note: 'n', url: '' }, at(0));
    tree.moments[0].title = LONG;
    tree.moments[0].image = 'https://i.ytimg.com/vi/m001111111a/oardefault.jpg';
    tree.moments[0].youtubeThumb = true;
    tree = addMoment(tree, { title: '짧은 제목', note: '', emotion: '평온', date: '2026-11-02', url: '' }, tree.moments[0].id, at(1));
    tree.moments[1].image = 'https://i.ytimg.com/vi/m001111111a/oardefault.jpg';
    tree.moments[1].youtubeThumb = true;
    tree = addMoment(tree, { title: '#태그 #태그 #태그 #태그 #태그 #태그가 붙은 긴 제목입니다', note: '', emotion: '그리움', date: '2026-11-03', url: '' }, tree.moments[0].id, at(2));
    for (let i = 0; i < extra; i++) tree = addMoment(tree, { title: '이어지는 순간 ' + (i + 1), note: '', emotion: '평온', date: '2026-11-' + String((i % 20) + 4).padStart(2, '0'), url: '' }, tree.moments[0].id, at(i + 3));
    trees.push(tree);
  }
  return { revision: 1, state: { version: 1, trees, prefs: {} }, subject: 'visual-audit-fake', writeSubjectBound: true, savedAt: at(4) };
}
test('#1887 휴대폰 순간 목록: 한 줄 칩·두 줄 제목·카드 안 체크·붙는 머리, 넓은 화면은 그대로', { skip: REQUIRE952 ? false : skip952, timeout: 300000 }, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({ headless: true });
  const workspace = workspace1887();
  const openList = openList1887;
  const read = (frame) => frame.evaluate(() => {
    const sr = document.getElementById('orbit').shadowRoot;
    const dialog = sr.querySelector('dialog[open]');
    const list = dialog.querySelector('.index-list');
    const chipRow = list.querySelector('.index-filters');
    const chips = [...list.querySelectorAll('.indexFilter')];
    const titles = [...list.querySelectorAll('.index-row-title')];
    const box = el => { const r = el.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; };
    const dialogBox = dialog.getBoundingClientRect(), h2 = list.querySelector('h2');
    const pickButton = list.querySelector('.indexPick');
    return {
      docOverflow: Math.round(document.documentElement.scrollWidth - innerWidth),
      dialogOverflow: dialog.scrollWidth - dialog.clientWidth,
      listOverflow: list.scrollWidth - list.clientWidth,
      dialogWidth: Math.round(dialogBox.width),
      dialogBottom: Math.round(dialogBox.bottom),
      paddingLeft: Math.round(parseFloat(getComputedStyle(list).paddingLeft)),
      gapAboveTitle: Math.round(h2.getBoundingClientRect().top - dialogBox.top),
      chipRows: chipRow && chips.length ? Math.round(chipRow.getBoundingClientRect().height / chips[0].getBoundingClientRect().height) : 0,
      chipHeight: chips.length ? Math.round(chips[0].getBoundingClientRect().height) : 0,
      chipScroll: chipRow ? { scrollW: chipRow.scrollWidth, clientW: chipRow.clientWidth } : null,
      titleHeights: titles.map(t => Math.round(t.getBoundingClientRect().height)),
      titleFont: titles.length ? parseFloat(getComputedStyle(titles[0]).fontSize) : 0,
      titleClamp: titles.length ? getComputedStyle(titles[0]).webkitLineClamp : '',
      pick: pickButton ? box(pickButton) : null,
      pickOffsetInRow: pickButton ? box(pickButton).x - box(pickButton.closest('.index-row-line')).x : null,
      moveOneVisible: (() => { const b = list.querySelector('.indexMoveOne'); return b ? b.getBoundingClientRect().width > 0 : false; })(),
      pickBar: (() => {
        const bar = dialog.querySelector('.index-pick-bar');
        if (!bar || !bar.getBoundingClientRect().width) return null;
        return { text: bar.textContent.trim(), button: box(bar.querySelector('button')), bar: box(bar) };
      })(),
      stickyAfterScroll: (() => {
        list.scrollTop = 700;
        const r = h2.getBoundingClientRect(), cr = chipRow ? chipRow.getBoundingClientRect() : null;
        const after = { top: Math.round(r.top - dialog.getBoundingClientRect().top), chips: cr ? Math.round(cr.top - dialog.getBoundingClientRect().top) : null, scroll: Math.round(list.scrollTop) };
        list.scrollTop = 0;
        return after;
      })(),
      lastChip: chips.length ? box(chips[chips.length - 1]) : null,
      chipRowBox: chipRow ? box(chipRow) : null
    };
  });
  try {
    for (const [width, height] of [[390, 844], [360, 800]]) for (const theme of ['night', 'garden']) {
      const h = await boot952(browser, { member: true, width, height, touch: true, initStorage: { 'lt41.theme': theme }, routes: {
        '/api/workspace': route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) })
      } });
      try {
        const frame = await openList(h);
        const all = await read(frame);
        const shellState = await h.page.evaluate(() => ({
          active: document.body.classList.contains('lt-moment-index-open'),
          headerVisibility: getComputedStyle(document.querySelector('.app-header')).visibility,
          frameTop: document.querySelector('#stage').getBoundingClientRect().top
        }));
        assert.equal(shellState.active, true, '휴대폰 순간 목록이 열린 상태를 셸에 알린다');
        assert.equal(shellState.headerVisibility, 'hidden', '목록 뒤의 셸 머리줄은 가려짐 검사에 남지 않는다');
        assert.ok(Math.abs(shellState.frameTop) <= 1, '휴대폰 순간 목록 창은 화면 맨 위에서 시작한다');
        const tail = `${width}·${theme}`;
        assert.equal(all.docOverflow, 0, `${tail}: 화면 가로 넘침 0`);
        assert.equal(all.dialogOverflow, 0, `${tail}: 목록 창 가로 넘침 0`);
        assert.equal(all.listOverflow, 0, `${tail}: 목록 가로 넘침 0`);
        assert.equal(all.chipRows, 1, `${tail}: 칩은 한 줄 — 실측 ${JSON.stringify(all.chipScroll)}`);
        assert.ok(all.chipHeight >= 44, `${tail}: 칩 높이 44px 이상 (${all.chipHeight})`);
        assert.ok(all.chipScroll.scrollW > all.chipScroll.clientW, `${tail}: 칩 줄은 가로로 넘긴다 ${JSON.stringify(all.chipScroll)}`);
        assert.ok(all.gapAboveTitle <= 24, `${tail}: 위 빈 띠 없이 제목이 창 위에 붙는다 (${all.gapAboveTitle})`);
        assert.ok(all.titleClamp === '1' || all.titleClamp === 'none' || all.titleClamp === '', `${tail}: 제목은 한 줄로만 보인다 (clamp=${all.titleClamp})`);
        const single = all.titleFont * 1.45;
        assert.ok(Math.max(...all.titleHeights) <= single + 4, `${tail}: 어떤 제목도 한 줄을 넘지 않는다 ${JSON.stringify(all.titleHeights)}`);
        assert.ok(all.stickyAfterScroll.scroll > 0, `${tail}: 목록 창이 실제로 스크롤된다`);
        assert.ok(all.stickyAfterScroll.top <= 24 && all.stickyAfterScroll.chips !== null && all.stickyAfterScroll.chips <= 140,
          `${tail}: 스크롤해도 제목 줄·칩 줄이 위에 붙어 있다 ${JSON.stringify(all.stickyAfterScroll)}`);
        await frame.evaluate(() => { const sr = document.getElementById('orbit').shadowRoot; const chips = [...sr.querySelectorAll('dialog[open] .indexFilter')]; chips[chips.length - 1].click(); });
        await h.page.waitForTimeout(350);
        const moved = await read(frame);
        assert.ok(moved.lastChip.x >= moved.chipRowBox.x - 1 && moved.lastChip.x + moved.lastChip.w <= moved.chipRowBox.x + moved.chipRowBox.w + 1,
          `${tail}: 고른 칩이 칩 줄 안에 보인다 ${JSON.stringify({ last: moved.lastChip, row: moved.chipRowBox })}`);
        await frame.evaluate(() => { const sr = document.getElementById('orbit').shadowRoot; sr.querySelector('dialog[open] [data-pick-toggle]').click(); });
        await h.page.waitForTimeout(300);
        await frame.evaluate(() => { const sr = document.getElementById('orbit').shadowRoot; const b = sr.querySelectorAll('dialog[open] [data-pick]'); b[0].click(); b[1].click(); });
        await h.page.waitForTimeout(350);
        const picking = await read(frame);
        assert.equal(picking.docOverflow, 0, `${tail}: 고르기에서도 화면 가로 넘침 0`);
        assert.equal(picking.dialogOverflow, 0, `${tail}: 고르기에서도 목록 창 가로 넘침 0`);
        assert.ok(picking.pick && picking.pick.w >= 44 && picking.pick.h >= 44, `${tail}: 체크 누름 영역 44px 이상 ${JSON.stringify(picking.pick)}`);
        assert.ok(picking.pickOffsetInRow >= 0 && picking.pickOffsetInRow < 8, `${tail}: 체크는 카드 안 왼쪽에 있다(따로 열을 만들지 않는다) ${picking.pickOffsetInRow}`);
        assert.equal(picking.moveOneVisible, false, `${tail}: 행마다 붙던 옮기기는 아래 띠로 옮긴다`);
        assert.ok(picking.pickBar, `${tail}: 고르면 아래 띠가 뜬다`);
        assert.match(picking.pickBar.text, /2개 선택/, `${tail}: 고른 수가 띠에 보인다 — ${picking.pickBar.text}`);
        assert.ok(picking.pickBar.button.h >= 44 && picking.pickBar.button.w >= 44, `${tail}: 띠 단추 44px 이상 ${JSON.stringify(picking.pickBar)}`);
        assert.ok(Math.abs(picking.pickBar.bar.y + picking.pickBar.bar.h - picking.dialogBottom) <= 1,
          `${tail}: 띠는 목록 창 아래에 붙어 있다 ${JSON.stringify({ bar: picking.pickBar.bar, bottom: picking.dialogBottom })}`);
        await frame.locator('.index-pick-bar button').click();
        await frame.locator('.index-move-menu [data-move-to]').first().waitFor({ state: 'visible', timeout: 5000 });
        assert.ok(await frame.locator('.index-move-menu [data-move-to]').count() >= 1, `${tail}: 띠의 옮기기가 옮길 트리 메뉴를 연다`);
        await frame.evaluate(() => document.getElementById('orbit').shadowRoot.querySelector('dialog[open]')?.close());
        await h.page.waitForFunction(() => !document.body.classList.contains('lt-moment-index-open'));
        const restoredHeader = await h.page.evaluate(() => getComputedStyle(document.querySelector('.app-header')).visibility);
        assert.equal(restoredHeader, 'visible', `${tail}: 순간 목록을 닫으면 셸 머리줄이 돌아온다`);
        assert.deepEqual(h.errors, [], `${tail}: 페이지 오류 없음`);
      } finally { await close952(h); }
    }
    const wide = await boot952(browser, { member: true, width: 1440, height: 900, routes: {
      '/api/workspace': route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) })
    } });
    try {
      const frame = await openList(wide);
      const plain = await read(frame);
      assert.equal(plain.dialogWidth, 900, '1440: 창 폭 900 그대로');
      assert.equal(plain.paddingLeft, 35, '1440: 목록 여백 35px 그대로');
      assert.equal(plain.chipScroll.scrollW, plain.chipScroll.clientW, `1440: 칩이 넘치지 않으면 한 줄로 그대로 보인다 ${JSON.stringify(plain.chipScroll)}`);
      assert.equal(plain.gapAboveTitle, 65, `1440: 제목 위 여백 그대로 (${plain.gapAboveTitle})`);
      assert.ok(plain.titleHeights.every(h => h <= plain.titleFont * 1.45 + 4), '1440: 제목은 한 줄로만 보인다');
      await frame.evaluate(() => { const sr = document.getElementById('orbit').shadowRoot; sr.querySelector('dialog[open] [data-pick-toggle]').click(); });
      await wide.page.waitForTimeout(300);
      const widePick = await read(frame);
      assert.equal(widePick.moveOneVisible, false, '1440: 고르기에서는 행마다 옮기기 단추가 숨는다(#2630)');
      assert.equal(widePick.pickBar, null, '1440: 아래 띠는 뜨지 않는다');
      assert.equal(widePick.pick.w, 44, '1440: 체크 누름 영역 44 그대로');
      assert.ok(widePick.pickOffsetInRow >= 0 && widePick.pickOffsetInRow < 8, `1440: 체크는 카드 안 왼쪽에 있다(따로 열을 만들지 않는다) ${widePick.pickOffsetInRow}`);
      assert.deepEqual(wide.errors, [], '1440: 페이지 오류 없음');
    } finally { await close952(wide); }
  } finally { await browser.close(); }
});

// #1887: 휴대폰 순간 목록을 아래로 내려도 닫기 단추(✕)는 붙는 머리 안에서 오른쪽 위에 보이고 눌린다.
// 정원 테마의 ✕도 밤 테마처럼 테두리 단추이고 글자 대비는 4.5:1 이상(색은 테마 토큰). 목록이 화면을 덮는 동안
// 창 아래에 빈 띠가 없다(짧은 화면의 숫자판 아래 여유가 남지 않는다). 넓은 화면의 ✕ 자리는 그대로다.
test('#1887 휴대폰 순간 목록: 어디서나 닫기 단추가 보이고 눌리며 정원 닫기 글자 대비 4.5:1 이상, 넓은 화면은 그대로', { skip: REQUIRE952 ? false : skip952, timeout: 300000 }, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({ headless: true });
  const workspace = workspace1887(6);
  const routes = { '/api/workspace': route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) }) };
  const scrollTo = (frame, state) => frame.evaluate((state) => {
    const list = document.getElementById('orbit').shadowRoot.querySelector('dialog[open] .index-list');
    const max = list.scrollHeight - list.clientHeight;
    list.scrollTop = state === 'mid' ? Math.round(max / 2) : state === 'end' ? max : 0;
    return { scrollTop: Math.round(list.scrollTop), max };
  }, state);
  const readClose = (frame) => frame.evaluate(() => {
    const sr = document.getElementById('orbit').shadowRoot;
    const dialog = sr.querySelector('dialog[open]');
    const list = dialog.querySelector('.index-list');
    const close = dialog.querySelector('.close');
    const parse = s => {
      let m = s.match(/rgba?\(([^)]+)\)/);
      if (m) { const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; }
      m = s.match(/color\(srgb ([^)]+)\)/);
      if (m) { const p = m[1].split(/[ /]+/).filter(Boolean).map(Number); return { r: p[0] * 255, g: p[1] * 255, b: p[2] * 255, a: p.length > 3 ? p[3] : 1 }; }
      return { r: 0, g: 0, b: 0, a: 0 };
    };
    const over = (top, bot) => {
      const a = top.a + bot.a * (1 - top.a);
      if (!a) return { r: 0, g: 0, b: 0, a: 0 };
      const mix = k => (top[k] * top.a + bot[k] * bot.a * (1 - top.a)) / a;
      return { r: mix('r'), g: mix('g'), b: mix('b'), a };
    };
    const effectiveBg = el => {
      const layers = [];
      for (let n = el; n; n = n.parentElement || n.getRootNode().host || null) layers.push(parse(getComputedStyle(n).backgroundColor));
      let acc = { r: 255, g: 255, b: 255, a: 1 };
      for (let i = layers.length - 1; i >= 0; i--) acc = over(layers[i], acc);
      return acc;
    };
    const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
    const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const rect = el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, left: r.left, right: r.right, top: r.top, bottom: r.bottom }; };
    const cs = getComputedStyle(close), cr = close.getBoundingClientRect(), dr = dialog.getBoundingClientRect();
    const h2 = list.querySelector('h2'), toggle = list.querySelector('.indexPickToggle'), sticky = close.closest('.index-sticky');
    const titleNode = [...h2.childNodes].find(n => n.nodeType === 3 && n.textContent.trim());
    const range = document.createRange();
    range.selectNodeContents(titleNode);
    const titleRects = [...range.getClientRects()].filter(r => r.width > 0 && r.height > 0);
    const hit = sr.elementFromPoint(cr.left + cr.width / 2, cr.top + cr.height / 2);
    const probe = document.createElement('i');
    probe.style.color = 'var(--lt-ink)';
    probe.style.backgroundColor = 'var(--lt-paper)';
    document.body.append(probe);
    const token = { ink: getComputedStyle(probe).color, paper: getComputedStyle(probe).backgroundColor };
    probe.remove();
    const parts = [['제목', ...titleRects.map(r => rect({ getBoundingClientRect: () => r }))], ['고르기', rect(toggle)], ['닫기', rect(close)]];
    const overlaps = [];
    for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
      for (const a of parts[i].slice(1)) for (const b of parts[j].slice(1)) {
        if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5) overlaps.push(parts[i][0] + '×' + parts[j][0]);
      }
    }
    const bg = effectiveBg(close);
    return {
      close: rect(close), dialog: rect(dialog), sticky: sticky ? rect(sticky) : null,
      inViewport: cr.width > 0 && cr.left >= 0 && cr.top >= 0 && cr.right <= innerWidth && cr.bottom <= innerHeight,
      hit: !!(hit && hit.closest('.close')),
      glyph: close.textContent.trim(),
      contrast: ratio(parse(cs.color), bg),
      bgVsHead: ratio(bg, effectiveBg(close.parentElement)),
      border: { width: cs.borderTopWidth, style: cs.borderTopStyle, radius: cs.borderTopLeftRadius },
      position: cs.position, color: cs.color, token, overlaps,
      frameHeight: innerHeight, pageHeight: window.parent.innerHeight, dialogHeight: dr.height,
      scrollMax: list.scrollHeight - list.clientHeight, scrollTop: list.scrollTop
    };
  });
  try {
    for (const [width, height] of [[390, 844], [390, 740], [360, 800]]) for (const theme of ['night', 'garden']) {
      const h = await boot952(browser, { member: true, width, height, touch: true, initStorage: { 'lt41.theme': theme }, routes });
      try {
        for (const state of ['top', 'mid', 'end', 'pick-top', 'pick-end']) {
          const tail = `${width}×${height}·${theme}·${state}`;
          const frame = await openList1887(h);
          if (state.startsWith('pick')) {
            await frame.evaluate(() => { document.getElementById('orbit').shadowRoot.querySelector('dialog[open] [data-pick-toggle]').click(); });
            await h.page.waitForTimeout(250);
            await frame.evaluate(() => { const b = document.getElementById('orbit').shadowRoot.querySelectorAll('dialog[open] [data-pick]'); b[0].click(); b[1].click(); });
            await h.page.waitForTimeout(300);
          }
          const moved = await scrollTo(frame, state.endsWith('end') ? 'end' : state === 'mid' ? 'mid' : 'top');
          await h.page.waitForTimeout(200);
          if (state !== 'top' && state !== 'pick-top') assert.ok(moved.max > 0 && moved.scrollTop > 0, `${tail}: 목록이 실제로 스크롤된다 ${JSON.stringify(moved)}`);
          const m = await readClose(frame);
          assert.equal(m.glyph, '×', `${tail}: 닫기 단추 글자`);
          assert.ok(m.close.w >= 44 && m.close.h >= 44, `${tail}: 닫기 누름 영역 44px 이상 ${m.close.w}×${m.close.h}`);
          assert.ok(m.inViewport, `${tail}: 스크롤 뒤에도 닫기 단추가 화면 안에 있다 ${JSON.stringify(m.close)}`);
          assert.ok(m.hit, `${tail}: 닫기 단추 자리를 누르면 닫기 단추가 받는다`);
          assert.ok(m.sticky && m.close.top >= m.sticky.top - 1 && m.close.bottom <= m.sticky.bottom + 1 && m.sticky.top <= 24,
            `${tail}: 닫기 단추는 위에 붙는 머리 안에 있다 ${JSON.stringify({ close: m.close, sticky: m.sticky })}`);
          assert.ok(m.close.right <= m.sticky.right + 1 && m.sticky.right - m.close.right <= 16, `${tail}: 닫기 단추는 머리 오른쪽 끝에 있다`);
          assert.deepEqual(m.overlaps, [], `${tail}: 제목·고르기·닫기 단추가 겹치지 않는다`);
          assert.ok(m.contrast >= 4.5, `${tail}: ✕ 글자 대비 4.5:1 이상 (${m.contrast.toFixed(2)})`);
          assert.equal(m.border.width, '1px', `${tail}: 닫기는 테두리 단추`);
          assert.equal(m.border.radius, '50%', `${tail}: 닫기는 동그란 단추`);
          assert.ok(m.bgVsHead < 1.3, `${tail}: 닫기 단추는 머리 바탕과 같은 바탕의 테두리 단추다(어두운 채움 원이 아니다) (${m.bgVsHead.toFixed(2)})`);
          if (theme === 'garden') assert.equal(m.color, m.token.ink, `${tail}: 정원 ✕ 글자색은 테마 글자 토큰`);
          assert.ok(Math.abs(m.frameHeight - m.pageHeight) <= 1 && Math.abs(m.dialogHeight - m.pageHeight) <= 1,
            `${tail}: 목록이 화면 높이를 다 채워 아래 빈 띠가 없다 ${JSON.stringify({ frame: m.frameHeight, page: m.pageHeight, dialog: m.dialogHeight })}`);
          const stage = await h.page.evaluate(() => { const r = document.querySelector('#stage').getBoundingClientRect(); return { x: r.left, y: r.top }; });
          await h.page.touchscreen.tap(stage.x + m.close.x + m.close.w / 2, stage.y + m.close.y + m.close.h / 2);
          await h.page.waitForFunction(() => !document.body.classList.contains('lt-moment-index-open'), null, { timeout: 5000 });
          const after = await h.page.evaluate(() => {
            const sr = document.getElementById('view').contentDocument.getElementById('orbit').shadowRoot;
            const header = document.querySelector('.app-header'), r = header.getBoundingClientRect(), s = getComputedStyle(header);
            return { open: !!sr.querySelector('dialog[open]'), visibility: s.visibility, pointer: s.pointerEvents, inView: r.height > 0 && r.top >= 0 && r.bottom <= innerHeight };
          });
          assert.equal(after.open, false, `${tail}: 닫기 단추를 누르면 창이 닫힌다`);
          assert.deepEqual({ v: after.visibility, p: after.pointer, i: after.inView }, { v: 'visible', p: 'auto', i: true }, `${tail}: 닫은 뒤 뒤쪽 위 메뉴가 돌아와 눌린다`);
        }
        assert.deepEqual(h.errors, [], `${width}×${height}·${theme}: 페이지 오류 없음`);
      } finally { await close952(h); }
    }
    for (const theme of ['night', 'garden']) {
      const wide = await boot952(browser, { member: true, width: 1440, height: 900, initStorage: { 'lt41.theme': theme }, routes });
      try {
        const frame = await openList1887(wide);
        const m = await readClose(frame);
        assert.equal(m.position, 'absolute', `1440·${theme}: 닫기 단추는 처음 자리에서 창 모서리에 얹혀 있다`);
        assert.ok(m.close.w === 44 && m.close.h === 44, `1440·${theme}: 닫기 단추 크기 44×44 그대로`);
        assert.ok(Math.abs((m.close.top - m.dialog.top) - 11) <= 1 && Math.abs((m.dialog.right - m.close.right) - 13) <= 1,
          `1440·${theme}: 닫기 단추 자리는 창 오른쪽 위 그대로 ${JSON.stringify({ close: m.close, dialog: m.dialog })}`);
        assert.ok(m.contrast >= 4.5, `1440·${theme}: ✕ 글자 대비 4.5:1 이상 (${m.contrast.toFixed(2)})`);
        const moved = await scrollTo(frame, 'end');
        await wide.page.waitForTimeout(200);
        assert.ok(moved.max > 0 && moved.scrollTop > 0, `1440·${theme}: 목록 본문이 창 안에서 실제로 스크롤된다 ${JSON.stringify(moved)}`);
        const after = await readClose(frame);
        assert.ok(Math.abs(after.close.top - m.close.top) <= 1 && Math.abs(after.close.right - m.close.right) <= 1,
          `1440·${theme}: 내려도 닫기 단추 상자가 처음 자리에 남는다 ${JSON.stringify({ before: m.close, after: after.close })}`);
        assert.ok(after.sticky && after.close.top >= after.sticky.top - 1 && after.close.bottom <= after.sticky.bottom + 1,
          `1440·${theme}: 닫기 단추는 붙는 머리 안에 있다 ${JSON.stringify({ head: after.sticky, close: after.close })}`);
        assert.ok(after.inViewport && after.hit, `1440·${theme}: 내려도 닫기 단추가 화면 안에서 눌린다`);
        assert.ok(after.contrast >= 4.5, `1440·${theme}: 내려도 닫기 글자 대비 4.5:1 이상 (${after.contrast.toFixed(2)})`);
        assert.deepEqual(wide.errors, [], `1440·${theme}: 페이지 오류 없음`);
      } finally { await close952(wide); }
    }
  } finally { await browser.close(); }
});

// #1887 후속: 꽉 찬 휴대폰 순간 상세 창도 내용을 내려도 닫기 단추가 화면 오른쪽 위에 남아 눌리고, 정원 테마에서는
// 목록 닫기와 같은 토큰(종이 바탕·글자색)이라 글자 대비가 4.5:1 이상이다. 쇼츠 상세는 영상 위에 단추를 올리지 않고
// 넓은 화면의 상세 닫기 단추 자리는 그대로다.
const DETAIL_VARIANTS_1887 = {
  글만: { title: '글만 있는 순간', url: '' },
  사진: { title: '사진 순간', url: '', image: 'https://audit.invalid/photo.png' },
  가로영상: { title: '가로 영상 순간', url: 'https://youtu.be/abc123DEF45' },
  쇼츠: { title: '쇼츠 순간', url: 'https://www.youtube.com/shorts/abc123DEF46' }
};
function detailWorkspace1887() {
  const at = i => '2026-11-' + String(i + 1).padStart(2, '0') + 'T00:00:00.000Z';
  const note = '오래 기억하고 싶은 순간이라 길게 적어 둡니다. '.repeat(18);
  const list = Object.values(DETAIL_VARIANTS_1887);
  let tree = createTree({ subject: '상세 확인', title: '상세 확인 트리', date: '2026-11-01', emotion: '설렘', note, url: list[0].url }, at(0));
  tree.moments[0].title = list[0].title;
  for (let i = 1; i < list.length; i++) {
    tree = addMoment(tree, { title: list[i].title, note, emotion: '평온', date: '2026-11-0' + (i + 1), url: list[i].url }, tree.moments[0].id, at(i));
    if (list[i].image) tree.moments[i].image = list[i].image;
  }
  // 뒤로 가기 복원 시험이 목록을 실제로 내려야 하므로 행을 더 붙인다(상세 종류 시험과 무관한 제목).
  for (let i = 0; i < 16; i++) tree = addMoment(tree, { title: '이어지는 기억 ' + (i + 1), note: '가볍게 적어 둔 기억입니다.', emotion: '평온', date: '2026-11-' + String((i % 25) + 2).padStart(2, '0'), url: '' }, tree.moments[0].id, at(i + 5));
  return { revision: 1, state: { version: 1, trees: [tree], prefs: {} }, subject: 'visual-audit-fake', writeSubjectBound: true, savedAt: at(4) };
}
const detailThumb1887 = (route, u) => {
  const shorts = u.pathname.includes('abc123DEF46');
  const [w, h] = u.hostname === 'i.ytimg.com' ? (shorts ? [180, 320] : [480, 360]) : [800, 600];
  return route.fulfill({ contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#1d2a44"/><rect x="10%" y="10%" width="80%" height="80%" fill="#e18b42"/></svg>` });
};
test('#1887 휴대폰 순간 상세: 내려도 닫기 단추가 화면 안에서 눌리고 정원 닫기 글자 대비 4.5:1 이상, 쇼츠·넓은 화면은 그대로', { skip: REQUIRE952 ? false : skip952, timeout: 420000 }, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({ headless: true });
  const workspace = detailWorkspace1887();
  const routes = { '/api/workspace': route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) }) };
  const openDetail = async (h, title) => {
    const frame = await openList1887(h);
    const found = await frame.evaluate((title) => {
      const row = [...document.getElementById('orbit').shadowRoot.querySelectorAll('dialog[open] [data-lt-moment-row]')].find(r => r.textContent.includes(title));
      if (row) row.click();
      return !!row;
    }, title);
    assert.ok(found, `순간 목록에서 '${title}' 행을 찾았다`);
    await frame.locator('dialog[open] .detail-grid').waitFor({ state: 'visible', timeout: 8000 });
    await h.page.waitForTimeout(600);
    return frame;
  };
  const scrollTo = (frame, state) => frame.evaluate((state) => {
    const scroll = document.getElementById('orbit').shadowRoot.querySelector('dialog[open] .detail-scroll');
    const max = scroll.scrollHeight - scroll.clientHeight;
    scroll.scrollTop = state === 'mid' ? Math.round(max / 2) : state === 'end' ? max : 0;
    return { scrollTop: Math.round(scroll.scrollTop), max };
  }, state);
  const readDetailClose = (frame) => frame.evaluate(() => {
    const sr = document.getElementById('orbit').shadowRoot;
    const dialog = sr.querySelector('dialog[open]');
    const close = dialog.querySelector('.detail-head .close');
    const parse = s => {
      let m = s.match(/rgba?\(([^)]+)\)/);
      if (m) { const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; }
      m = s.match(/color\(srgb ([^)]+)\)/);
      if (m) { const p = m[1].split(/[ /]+/).filter(Boolean).map(Number); return { r: p[0] * 255, g: p[1] * 255, b: p[2] * 255, a: p.length > 3 ? p[3] : 1 }; }
      return { r: 0, g: 0, b: 0, a: 0 };
    };
    const over = (top, bot) => {
      const a = top.a + bot.a * (1 - top.a);
      if (!a) return { r: 0, g: 0, b: 0, a: 0 };
      const mix = k => (top[k] * top.a + bot[k] * bot.a * (1 - top.a)) / a;
      return { r: mix('r'), g: mix('g'), b: mix('b'), a };
    };
    const effectiveBg = el => {
      const layers = [];
      for (let n = el; n; n = n.parentElement || n.getRootNode().host || null) layers.push(parse(getComputedStyle(n).backgroundColor));
      let acc = { r: 255, g: 255, b: 255, a: 1 };
      for (let i = layers.length - 1; i >= 0; i--) acc = over(layers[i], acc);
      return acc;
    };
    const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
    const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const box = el => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height }; };
    const cs = getComputedStyle(close), c = box(close), d = box(dialog);
    const head = box(dialog.querySelector('.detail-head'));
    const scroll = dialog.querySelector('.detail-scroll');
    const mediaEl = dialog.querySelector('.detail-vertical-stage') || dialog.querySelector('.detail-image');
    const m = mediaEl ? box(mediaEl) : null;
    const s = box(scroll);
    const visibleMedia = m ? {
      left: Math.max(m.left, s.left), right: Math.min(m.right, s.right),
      top: Math.max(m.top, s.top), bottom: Math.min(m.bottom, s.bottom)
    } : null;
    const overlap = visibleMedia ? Math.max(0, Math.min(c.right, visibleMedia.right) - Math.max(c.left, visibleMedia.left)) * Math.max(0, Math.min(c.bottom, visibleMedia.bottom) - Math.max(c.top, visibleMedia.top)) : null;
    const hit = sr.elementFromPoint(c.left + c.w / 2, c.top + c.h / 2);
    const probe = document.createElement('i');
    probe.style.color = 'var(--lt-ink)';
    probe.style.backgroundColor = 'var(--lt-paper)';
    document.body.append(probe);
    const token = { ink: getComputedStyle(probe).color, paper: getComputedStyle(probe).backgroundColor };
    probe.remove();
    return {
      close: c, dialog: d, head, media: m, visibleMedia, mediaOverlap: overlap, glyph: close.textContent.trim(), position: cs.position, color: cs.color, background: cs.backgroundColor, token,
      inViewport: c.w > 0 && c.left >= 0 && c.top >= 0 && c.right <= innerWidth && c.bottom <= innerHeight,
      hit: !!(hit && hit.closest('.close') === close),
      contrast: ratio(parse(cs.color), effectiveBg(close)),
      overShorts: !!(m && Math.min(c.right, m.right) - Math.max(c.left, m.left) > 0.5 && Math.min(c.bottom, m.bottom) - Math.max(c.top, m.top) > 0.5),
      scroller: { top: Math.round(scroll.scrollTop), max: scroll.scrollHeight - scroll.clientHeight },
      viewportWidth: innerWidth
    };
  });
  const closeByTouch = async (h, m, tail) => {
    const stage = await h.page.evaluate(() => { const r = document.querySelector('#stage').getBoundingClientRect(); return { x: r.left, y: r.top }; });
    await h.page.touchscreen.tap(stage.x + m.close.left + m.close.w / 2, stage.y + m.close.top + m.close.h / 2);
    await h.page.waitForFunction(() => !document.body.classList.contains('lt-frame-dialog-open'), null, { timeout: 5000 });
    await h.page.waitForTimeout(80);
    const after = await h.page.evaluate(() => {
      const sr = document.getElementById('view').contentDocument.getElementById('orbit').shadowRoot;
      const s = getComputedStyle(document.querySelector('.app-header'));
      return { open: !!sr.querySelector('dialog[open]'), visibility: s.visibility, pointer: s.pointerEvents, focus: sr.activeElement?.getAttribute('data-do') || null };
    });
    assert.equal(after.open, false, `${tail}: 닫기 단추를 누르면 창이 닫힌다`);
    assert.deepEqual({ visibility: after.visibility, pointer: after.pointer }, { visibility: 'visible', pointer: 'auto' }, `${tail}: 닫은 뒤 위 메뉴가 돌아온다`);
    assert.ok(after.focus === 'moments' || after.focus === 'index', `${tail}: 닫은 뒤 초점이 목록 여는 단추로 돌아온다 (${after.focus})`);
  };
  try {
    for (const [width, height] of [[390, 844], [390, 740], [360, 800]]) for (const theme of ['night', 'garden']) {
      const h = await boot952(browser, { member: true, width, height, touch: true, initStorage: { 'lt41.theme': theme }, routes, thumb: detailThumb1887 });
      try {
        for (const [name, variant] of Object.entries(DETAIL_VARIANTS_1887)) for (const state of ['top', 'mid', 'end']) {
          const tail = `${width}×${height}·${theme}·${name}·${state}`;
          const frame = await openDetail(h, variant.title);
          const moved = await scrollTo(frame, state);
          await h.page.waitForTimeout(200);
          if (state !== 'top') assert.ok(moved.max > 0 && moved.scrollTop > 0, `${tail}: 상세 창이 실제로 스크롤된다 ${JSON.stringify(moved)}`);
          const m = await readDetailClose(frame);
          assert.ok(m.close.top >= m.head.top - 1 && m.close.bottom <= m.head.bottom + 1,
            `${tail}: 닫기 단추는 스크롤되지 않는 머리 안에 있다 ${JSON.stringify({ close: m.close, head: m.head })}`);
          if (m.media) assert.equal(m.mediaOverlap, 0, `${tail}: 닫기 단추와 영상·사진의 겹침 면적은 0이다 ${JSON.stringify({ close: m.close, media: m.media, overlap: m.mediaOverlap })}`);
          if (name === '쇼츠') {
            assert.equal(m.overShorts, false, `${tail}: 쇼츠 상세의 닫기 단추는 영상 위에 올라가지 않는다`);
            assert.equal(m.position, 'absolute', `${tail}: 쇼츠 상세 닫기 단추는 머리 오른쪽 위에 얹힌다`);
            assert.ok(m.media && Math.abs(m.media.h - 220) <= 1, `${tail}: 쇼츠 휴대폰 높이는 220px(±1)를 유지한다 ${JSON.stringify(m.media)}`);
            if (width === 390 && height === 844 && theme === 'night') await closeByTouch(h, m, tail);
            else {
              await frame.evaluate(() => document.getElementById('orbit').shadowRoot.querySelector('dialog[open]')?.close());
              await h.page.waitForTimeout(200);
            }
            continue;
          }
          assert.equal(m.glyph, '×', `${tail}: 닫기 단추 글자`);
          assert.ok(m.close.w >= 44 && m.close.h >= 44, `${tail}: 닫기 누름 영역 44px 이상 ${m.close.w}×${m.close.h}`);
          assert.ok(m.inViewport, `${tail}: 내려도 닫기 단추가 화면 안에 있다 ${JSON.stringify(m.close)}`);
          assert.ok(m.close.top <= 16 && m.viewportWidth - m.close.right <= 16, `${tail}: 닫기 단추는 화면 오른쪽 위에 있다 ${JSON.stringify(m.close)}`);
          assert.ok(m.hit, `${tail}: 닫기 단추 자리를 누르면 닫기 단추가 받는다`);
          assert.ok(m.contrast >= 4.5, `${tail}: ✕ 글자 대비 4.5:1 이상 (${m.contrast.toFixed(2)})`);
          if (theme === 'garden') {
            assert.equal(m.color, m.token.ink, `${tail}: 정원 ✕ 글자색은 테마 글자 토큰`);
            assert.equal(m.background, m.token.paper, `${tail}: 정원 ✕ 바탕은 테마 종이 토큰`);
          }
          await closeByTouch(h, m, tail);
        }
        assert.deepEqual(h.errors, [], `${width}×${height}·${theme}: 페이지 오류 없음`);
      } finally { await close952(h); }
    }
    for (const [width, height, theme] of [[390, 844, 'night'], [1440, 900, 'garden']]) {
      const h = await boot952(browser, { member: true, width, height, touch: width < 650, initStorage: { 'lt41.theme': theme }, routes, thumb: detailThumb1887 });
      try {
        const frame = await openList1887(h);
        const before = await frame.evaluate(() => {
          const list = document.getElementById('orbit').shadowRoot.querySelector('dialog[open] .index-list');
          list.scrollTop = Math.round((list.scrollHeight - list.clientHeight) / 2);
          return Math.round(list.scrollTop);
        });
        assert.ok(before > 0, `${width}×${height}·${theme}: 복원 시험 전 목록이 실제로 스크롤된다 (${before})`);
        await frame.evaluate(() => document.getElementById('orbit').shadowRoot.querySelector('dialog[open] [data-lt-moment-row]').click());
        await frame.locator('dialog[open] .detail-scroll').waitFor({ state: 'visible', timeout: 8000 });
        assert.equal(await frame.evaluate(() => history.state?.ltHomeOverlay), 'detail', `${width}×${height}·${theme}: 상세 열기가 뒤로 가기 기록을 쌓는다`);
        await frame.evaluate(() => history.back());
        await frame.locator('dialog[open] .index-list').waitFor({ state: 'visible', timeout: 8000 });
        await h.page.waitForTimeout(300);
        const after = await frame.evaluate(() => ({
          open: !!document.getElementById('orbit').shadowRoot.querySelector('dialog[open] .detail-scroll'),
          history: history.state?.ltHomeOverlay,
          top: Math.round(document.getElementById('orbit').shadowRoot.querySelector('dialog[open] .index-list').scrollTop)
        }));
        assert.equal(after.open, false, `${width}×${height}·${theme}: 뒤로 가기는 상세에서 목록으로 돌아온다`);
        assert.equal(after.history, 'index', `${width}×${height}·${theme}: 뒤로 가기 기록은 목록 상태를 가리킨다`);
        assert.ok(Math.abs(after.top - before) <= 1, `${width}×${height}·${theme}: 목록 스크롤이 복원된다 (${before}→${after.top})`);
        assert.deepEqual(h.errors, [], `${width}×${height}·${theme}: 복원 시험 페이지 오류 없음`);
      } finally { await close952(h); }
    }
    for (const theme of ['night', 'garden']) {
      const wide = await boot952(browser, { member: true, width: 1440, height: 900, initStorage: { 'lt41.theme': theme }, routes, thumb: detailThumb1887 });
      try {
        const m = await readDetailClose(await openDetail(wide, DETAIL_VARIANTS_1887.글만.title));
        assert.equal(m.position, 'absolute', `1440·${theme}: 상세 닫기 단추는 창 모서리에 얹힌 그대로`);
        assert.ok(m.close.w === 44 && m.close.h === 44, `1440·${theme}: 상세 닫기 단추 크기 44×44 그대로`);
        assert.ok(Math.abs((m.close.top - m.dialog.top) - 11) <= 1 && Math.abs((m.dialog.right - m.close.right) - 13) <= 1,
          `1440·${theme}: 상세 닫기 단추 자리는 창 오른쪽 위 그대로 ${JSON.stringify({ close: m.close, dialog: m.dialog })}`);
        assert.ok(m.contrast >= 4.5, `1440·${theme}: ✕ 글자 대비 4.5:1 이상 (${m.contrast.toFixed(2)})`);
        assert.deepEqual(wide.errors, [], `1440·${theme}: 페이지 오류 없음`);
      } finally { await close952(wide); }
    }
  } finally { await browser.close(); }
});

// #2630: 나의 순간 목록 — 모든 줄 같은 높이·단추 크기, 고르기 중 줄 단추 숨김, N개 한 번에 옮기기·되돌리기,
// 끌어 칩에 놓아 옮기기(지금 보는 트리·출발 트리 칩은 못 놓음), 칩 줄 한 줄 가로 스크롤.
test('#2630 나의 순간 목록: 줄 높이 통일·고르기 중 숨김·N개 옮기기 되돌리기·끌어 놓기·칩 한 줄', { skip: REQUIRE952 ? false : skip952, timeout: 300000 }, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({ headless: true });
  const at = i => '2026-11-' + String((i % 28) + 1).padStart(2, '0') + 'T00:00:00.000Z';
  const LONG = '무대에서본그순간을정말오래기억하고싶어서적어두는아주긴제목입니다정말깁니다';
  const trees = [];
  for (let t = 0; t < 8; t++) {
    let tree = createTree({ subject: '아주 긴 이름의 트리 ' + t + ' 번째 기록', title: '아주 긴 이름의 트리 ' + t + ' 번째 기록', date: '2026-11-01', emotion: '설렘', note: 'n', url: '' }, at(0));
    tree.moments[0].title = LONG;
    tree.moments[0].image = 'https://i.ytimg.com/vi/m001111111a/oardefault.jpg';
    tree.moments[0].youtubeThumb = true;
    tree = addMoment(tree, { title: '짧은 제목 ' + t, note: '', emotion: '평온', date: '2026-11-02', url: '' }, tree.moments[0].id, at(1));
    tree.moments[1].image = 'https://i.ytimg.com/vi/m001111111a/oardefault.jpg';
    tree.moments[1].youtubeThumb = true;
    trees.push(tree);
  }
  const workspace = { revision: 1, state: { version: 1, trees, prefs: {} }, subject: 'visual-audit-fake', writeSubjectBound: true, savedAt: at(4) };
  const routes = { '/api/workspace': route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) }) };
  const read2630 = (frame) => frame.evaluate(() => {
    const sr = document.getElementById('orbit').shadowRoot;
    const list = sr.querySelector('dialog[open] .index-list');
    const rows = [...list.querySelectorAll('[data-lt-moment-row]')];
    const moveOnes = [...list.querySelectorAll('.indexMoveOne')];
    const chipRow = list.querySelector('.index-filters');
    const chips = [...list.querySelectorAll('.indexFilter')];
    const box = el => { const r = el.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; };
    const menu = list.querySelector('.index-move-menu');
    return {
      rowHeights: rows.map(r => Math.round(r.getBoundingClientRect().height)),
      moveOneBoxes: moveOnes.map(b => ({ ...box(b), wrap: getComputedStyle(b).whiteSpace })),
      chipRows: chipRow && chips.length ? Math.round(chipRow.getBoundingClientRect().height / chips[0].getBoundingClientRect().height) : 0,
      chipOverflow: chipRow ? chipRow.scrollWidth > chipRow.clientWidth + 1 : false,
      arrows: [...list.querySelectorAll('.index-filter-arrow')].filter(a => !a.hidden).length,
      arrowPrevHidden: list.querySelector('[data-filter-scroll="-1"]')?.hidden ?? null,
      arrowNextHidden: list.querySelector('[data-filter-scroll="1"]')?.hidden ?? null,
      prevArrowBox: (() => { const a = list.querySelector('[data-filter-scroll="-1"]'); return a ? box(a) : null; })(),
      chipRowBox: chipRow ? box(chipRow) : null,
      secondChipBox: (() => { const c = list.querySelectorAll('.indexFilter')[1]; return c ? box(c) : null; })(),
      tools: (() => { const t2 = list.querySelector('.index-pick-tools'); return t2 ? { top: Math.round(t2.getBoundingClientRect().top), text: t2.textContent.trim() } : null; })(),
      heading: (() => { const h = list.querySelector('h2'); return h ? { text: h.textContent.trim() } : null; })(),
      pickedCards: list.querySelectorAll('[data-picked="1"]').length,
      menuTop: menu ? Math.round(menu.getBoundingClientRect().top) : null,
      menuBg: menu ? getComputedStyle(menu).backgroundColor : null,
      firstRowTop: rows.length ? Math.round(rows[0].getBoundingClientRect().top) : null,
      feedback: (() => { const f = list.querySelector('.index-move-feedback'); return f ? f.textContent.trim() : null; })()
    };
  }, undefined, { timeout: 5000 });
  try {
    const h = await boot952(browser, { member: true, width: 1440, height: 900, routes });
    // 옮기면 셸이 첫 화면을 다시 띄우므로 프레임 참조를 새로 잡는다.
    const liveFrame = async () => {
      for (let i = 0; i < 40; i++) {
        try {
          const handle = await h.page.evaluateHandle(() => document.getElementById('view'));
          const el = handle.asElement();
          const f = el ? el.contentFrame() : null;
          if (f && await f.evaluate(() => !!document.querySelector('#orbit')?.shadowRoot, undefined, { timeout: 3000 }).catch(() => false)) return f;
        } catch { /* 다시 잰다 */ }
        await h.page.waitForTimeout(200);
      }
      return h.frame;
    };
    const orbitLoc = () => h.page.frameLocator('#view');
    // 옮길 때마다 셸이 다시 띄우므로, 이전 안내와 달라질 때까지 기다린다(낡은 안내를 집지 않게).
    const waitFeedbackChanged = async (prev) => {
      const end = Date.now() + 25000;
      for (;;) {
        const t = await orbitLoc().locator('.index-move-feedback').innerText({ timeout: 1500 }).catch(() => null);
        if (t && t.replace(/\s+/g, ' ') !== prev.replace(/\s+/g, ' ')) return t;
        if (Date.now() > end) throw new Error('안내가 바뀌지 않았다: ' + prev);
        await h.page.waitForTimeout(300);
      }
    };
    try {
      const frame = await openList1887(h);
      const plain = await read2630(frame);
      assert.ok(new Set(plain.rowHeights).size === 1, `모든 줄 높이가 같다 ${JSON.stringify(plain.rowHeights)}`);
      assert.ok(plain.moveOneBoxes.length > 1 && new Set(plain.moveOneBoxes.map(b => b.w + 'x' + b.h)).size === 1, `행별 옮기기 단추 크기가 모두 같다 ${JSON.stringify(plain.moveOneBoxes.slice(0, 3))}`);
      assert.ok(plain.moveOneBoxes.every(b => b.wrap === 'nowrap'), '옮기기 단추는 줄을 바꾸지 않는다');
      assert.equal(plain.chipRows, 1, `칩 줄은 한 줄이다 ${JSON.stringify(plain.chipOverflow)}`);
      assert.equal(plain.chipOverflow, true, '칩 줄이 옆으로 넘친다');
      assert.equal(plain.arrowPrevHidden, true, "맨 왼쪽에서는 '‹' 화살표가 숨는다");
      assert.equal(plain.arrowNextHidden, false, '오른쪽으로 넘길 것이 있어 ' + "'›'" + ' 화살표가 보인다');
      assert.equal(plain.arrows, 1, '처음에는 오른쪽 화살표 하나만 보인다');
      // 오른쪽으로 넘긴 뒤에는 '‹'가 보이고, 화살표가 칩을 덮지 않는다.
      await frame.evaluate(() => { const row = document.getElementById('orbit').shadowRoot.querySelector('dialog[open] .index-filters'); row.scrollLeft = 320; row.dispatchEvent(new Event('scroll')); });
      await h.page.waitForTimeout(400);
      const scrolled = await read2630(frame);
      assert.equal(scrolled.arrowPrevHidden, false, "넘긴 뒤에는 '‹' 화살표가 보인다");
      assert.ok(scrolled.prevArrowBox && scrolled.chipRowBox && scrolled.prevArrowBox.x + scrolled.prevArrowBox.w <= scrolled.chipRowBox.x + 1, `화살표가 칩 줄을 덮지 않는다 ${JSON.stringify({ prev: scrolled.prevArrowBox, row: scrolled.chipRowBox })}`);
      await frame.evaluate(() => { const row = document.getElementById('orbit').shadowRoot.querySelector('dialog[open] .index-filters'); row.scrollLeft = 0; row.dispatchEvent(new Event('scroll')); });
      await h.page.waitForTimeout(300);
      assert.ok(plain.tools && plain.heading && !plain.heading.text.includes(plain.tools.text.split(' ')[0]), `고르기 도구는 제목 옆이 아니다 ${JSON.stringify(plain.heading)} ${JSON.stringify(plain.tools)}`);
      await frame.locator('[data-pick-toggle]').click();
      await frame.locator('[data-pick]').first().click();
      await frame.locator('[data-pick]').nth(1).click();
      const pickingState = await read2630(frame);
      assert.equal(pickingState.moveOneBoxes.length, 0, '고르기 중에는 줄마다 옮기기가 숨는다');
      assert.equal(pickingState.pickedCards, 2, '고른 카드는 테두리로 표시된다');
      assert.match(pickingState.tools.text, /옮기기\(2\)/, `도구 줄에 옮기기(2) ${pickingState.tools.text}`);
      assert.ok(new Set(pickingState.rowHeights).size === 1, `고르기 중에도 줄 높이가 같다 ${JSON.stringify(pickingState.rowHeights)}`);
      await frame.locator('.indexMovePicked').click();
      await frame.locator('.index-move-menu [data-move-to]').first().waitFor({ state: 'visible', timeout: 5000 });
      const menuState = await read2630(frame);
      assert.ok(menuState.menuTop !== null && menuState.firstRowTop !== null && menuState.menuTop < menuState.firstRowTop, `옮기기 메뉴가 목록 위에 뜬다 menu=${menuState.menuTop} firstRow=${menuState.firstRowTop}`);
      await frame.locator('.index-move-menu [data-move-to]').first().click();
      await orbitLoc().locator('.index-move-feedback').waitFor({ state: 'visible', timeout: 20000 });
      const moveFeedback = await orbitLoc().locator('.index-move-feedback').innerText({ timeout: 20000 });
      assert.match(moveFeedback.replace(/\s+/g, ' '), /2개를 .*로 옮겼어요.*되돌리기/, `옮긴 뒤 안내 ${moveFeedback}`);
      await orbitLoc().locator('[data-move-undo]').click();
      const undoFeedback = await waitFeedbackChanged(moveFeedback);
      assert.match(undoFeedback.replace(/\s+/g, ' '), /^원래 트리로 되돌렸어요\.?$/, `되돌린 뒤 안내 ${undoFeedback}`);
      assert.equal(await orbitLoc().locator('[data-move-undo]').count(), 0, '되돌린 뒤 되돌리기 단추가 없다');
      let drag = null;
      for (let attempt = 0; attempt < 10 && !drag; attempt++) {
        try { drag = await (await liveFrame()).evaluate(() => {
        const sr = document.getElementById('orbit').shadowRoot;
        const dialog = sr.querySelector('dialog[open]');
        const row = dialog.querySelector('[data-lt-moment-row]');
        const chips = [...dialog.querySelectorAll('[data-tree-filter]')];
        const rr = row.getBoundingClientRect();
        const fire = (type, x, y) => dialog.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 9, button: 0, pointerType: 'mouse', clientX: x, clientY: y }));
        const sx = Math.round(rr.left + rr.width / 2), sy = Math.round(rr.top + rr.height / 2);
        row.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 9, button: 0, pointerType: 'mouse', clientX: sx, clientY: sy }));
        fire('pointermove', sx + 40, sy);
        const tag = row.querySelector('.lt-tree-tag')?.textContent?.trim() || '';
        const srcByTag = chips.find(c => c.textContent.trim() === tag);
        let hotOnSource = -1;
        if (srcByTag) {
          const cr = srcByTag.getBoundingClientRect();
          fire('pointermove', Math.round(cr.left + cr.width / 2), Math.round(cr.top + cr.height / 2));
          hotOnSource = srcByTag.classList.contains('drop-ok') ? 1 : 0;
        }
        const target = chips.find(c => c.dataset.treeFilter && c.dataset.treeFilter !== 'all' && c !== srcByTag && !c.classList.contains('active'));
        let hotOnTarget = 0, targetLabel = '';
        if (target) {
          const cr = target.getBoundingClientRect();
          targetLabel = target.textContent.trim();
          fire('pointermove', Math.round(cr.left + cr.width / 2), Math.round(cr.top + cr.height / 2));
          hotOnTarget = target.classList.contains('drop-ok') ? 1 : 0;
          fire('pointerup', Math.round(cr.left + cr.width / 2), Math.round(cr.top + cr.height / 2));
        }
        return { hotOnSource, hotOnTarget, targetLabel, tag };
        }); } catch { await h.page.waitForTimeout(300); } }
      assert.ok(drag, '끌기 시험을 실행할 프레임을 찾지 못했다');
      assert.equal(drag.hotOnSource, 0, `출발 트리 칩은 강조되지 않는다 ${JSON.stringify(drag)}`);
      assert.equal(drag.hotOnTarget, 1, `놓을 수 있는 칩이 강조된다 ${JSON.stringify(drag)}`);
      const dragFeedback = await waitFeedbackChanged(undoFeedback);
      assert.match(dragFeedback.replace(/\s+/g, ' '), /1개를 .*로 옮겼어요/, `끌어 옮긴 뒤 안내 ${dragFeedback}`);
      assert.deepEqual(h.errors, [], '페이지 오류 없음');
    } finally { await close952(h); }
  } finally { await browser.close(); }
});

// #2635 복귀: 정원 테마에서 옮기기 메뉴 바탕은 테마 바탕색(밝은 판)이어야 한다(밤 색 #1b1520이 아님).
test('#2630 정원 옮기기 메뉴 바탕은 테마 색', { skip: REQUIRE952 ? false : skip952, timeout: 180000 }, async () => {
  const browser = await chromium952.launch({ headless: true });
  const at = i => '2026-11-' + String((i % 28) + 1).padStart(2, '0') + 'T00:00:00.000Z';
  const trees = [];
  for (let t = 0; t < 3; t++) {
    let tree = createTree({ subject: `정원 시험 트리 ${t}`, title: `정원 시험 트리 ${t}`, date: '2026-11-01', emotion: '설렘', note: 'n', url: '' }, at(0));
    tree = addMoment(tree, { title: `정원 시험 순간 ${t}`, note: '', emotion: '설렘', date: '2026-11-02', url: '' }, tree.moments[0].id, at(1));
    trees.push(tree);
  }
  const workspace = { revision: 1, state: { version: 1, trees, prefs: {} }, subject: 'visual-audit-fake', writeSubjectBound: true, savedAt: at(4) };
  const routes = { '/api/workspace': route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) }) };
  const h = await boot952(browser, { member: true, width: 1440, initStorage: { 'lt41.theme': 'garden' }, routes });
  try { try {
    const frame = await openList1887(h);
    await frame.locator('[data-pick-toggle]').click();
    await frame.locator('[data-pick]').first().click();
    await frame.locator('.indexMovePicked').click();
    await frame.locator('.index-move-menu [data-move-to]').first().waitFor({ state: 'visible', timeout: 5000 });
    const bg = await frame.evaluate(() => {
      const sr = document.getElementById('orbit').shadowRoot;
      const menu = sr.querySelector('dialog[open] .index-move-menu');
      const host = document.getElementById('orbit');
      return { bg: menu ? getComputedStyle(menu).backgroundColor : null, paper: getComputedStyle(host).getPropertyValue('--lt-paper').trim() };
    });
    const rgb = (bg.bg || '').match(/\d+/g)?.map(Number) || [];
    assert.ok(rgb.length >= 3 && rgb[0] > 200 && rgb[1] > 200 && rgb[2] > 200, `정원 옮기기 메뉴 바탕이 밝은 판 ${JSON.stringify(bg)}`);
    assert.notEqual(bg.bg, 'rgb(27, 21, 32)', '밤 메뉴 바탕(#1b1520)이 아니다');
    assert.deepEqual(h.errors, [], '페이지 오류 없음');
  } finally { await close952(h); } } finally { await browser.close(); }
});

test('#2688후속 나의 순간 옮기기: 줄 옮기기는 목록을 열고 골라야 옮기며 되돌리기는 원래 트리·자리로 돌아간다', { skip: REQUIRE952 ? false : skip952, timeout: 240000 }, async (t) => {
  const browser = await chromium952.launch({ headless: true });
  t.after(async () => { await browser.close().catch(() => {}); });
  const at = i => '2026-11-' + String((i % 28) + 1).padStart(2, '0') + 'T00:00:00.000Z';
  const makeTree = (name, titles) => {
    let tree = createTree({ subject: name, title: name, date: '2026-11-01', emotion: '설렘', note: 'n', url: '' }, at(0));
    tree.moments[0].title = titles[0];
    for (const title of titles.slice(1)) tree = addMoment(tree, { title, note: '', emotion: '평온', date: '2026-11-02', url: '' }, tree.moments[0].id, at(1));
    return tree;
  };
  const trees = [makeTree('남돌', ['표적 순간', '남돌 둘째']), makeTree('NMIXX', ['엔믹스 순간']), makeTree('빌리 하루나', ['빌리 순간'])];
  const workspace = { revision: 1, state: { version: 1, trees, prefs: {} }, subject: 'visual-audit-fake', writeSubjectBound: true, savedAt: at(4) };
  const routes = { '/api/workspace': route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) }) };
  const h = await boot952(browser, { member: true, width: 1440, routes });
  const frameLoc = () => h.page.frameLocator('#view');
  const momentOf = (title) => h.page.evaluate((t) => {
    for (const tree of window.LT41?.trees || []) {
      const m = tree.moments.find(x => x.title === t);
      if (m) return { treeId: tree.id, treeTitle: tree.title || tree.subject, parentId: m.parentId ?? null };
    }
    return null;
  }, title);
  const waitFeedback = async (re) => {
    const end = Date.now() + 20000;
    for (;;) {
      const text = await frameLoc().locator('.index-move-feedback').innerText({ timeout: 1500 }).catch(() => '');
      if (text && re.test(text.replace(/\s+/g, ' '))) return text;
      if (Date.now() > end) throw new Error('안내가 오지 않았다: ' + re);
      await h.page.waitForTimeout(300);
    }
  };
  try {
    await openList1887(h);
    const before = await momentOf('표적 순간');
    assert.ok(before && before.treeTitle === '남돌', '처음에는 남돌에 있다 ' + JSON.stringify(before));
    // 줄 오른쪽 '옮기기'만 눌러서는 옮겨지지 않는다 — 그 줄 아래에 고를 목록이 열린다.
    await frameLoc().locator('.index-row-line', { hasText: '표적 순간' }).locator('.indexMoveOne').click();
    await frameLoc().locator('.index-move-menu [data-move-to]').first().waitFor({ state: 'visible', timeout: 8000 });
    assert.equal(await frameLoc().locator('.index-move-feedback').count(), 0, '목록을 연 것만으로 안내가 없다');
    assert.deepEqual(await momentOf('표적 순간'), before, '고르기 전에는 트리가 그대로다');
    const menuGeom = await frameLoc().locator('.index-move-menu').evaluate((menu) => {
      const list = menu.closest('.index-list');
      const rows = [...list.querySelectorAll('[data-lt-moment-row]')];
      const row = rows.find(r => r.textContent.includes('표적 순간'));
      return { menuTop: Math.round(menu.getBoundingClientRect().top), rowBottom: row ? Math.round(row.getBoundingClientRect().bottom) : null,
        targets: [...menu.querySelectorAll('[data-move-to]')].map(b => b.textContent.trim()) };
    });
    assert.ok(menuGeom.rowBottom !== null && menuGeom.menuTop >= menuGeom.rowBottom - 4, '메뉴가 그 줄 아래에 뜬다 ' + JSON.stringify(menuGeom));
    assert.ok(!menuGeom.targets.some(t => t.includes('남돌')), '지금 트리는 목록에 없다 ' + JSON.stringify(menuGeom.targets));
    // 트리를 눌러야 옮겨진다.
    await frameLoc().locator('.index-move-menu [data-move-to]', { hasText: 'NMIXX' }).click();
    await waitFeedback(/1개를 NMIXX로 옮겼어요/);
    assert.equal((await momentOf('표적 순간')).treeTitle, 'NMIXX', '고른 트리로 옮겨졌다');
    // 되돌리기: 원래 트리·원래 자리로, 안내는 한 번, 단추는 사라진다.
    await frameLoc().locator('[data-move-undo]').click();
    await waitFeedback(/^원래 트리로 되돌렸어요\.?$/);
    assert.equal(await frameLoc().locator('[data-move-undo]').count(), 0, '되돌린 뒤 되돌리기 단추가 없다');
    assert.deepEqual(await momentOf('표적 순간'), before, '원래 트리·원래 자리로 돌아갔다');
    // 도구 줄은 칩 줄과 구분된다.
    const toolStyle = await frameLoc().locator('.index-pick-tools').evaluate((tools) => {
      const cs = getComputedStyle(tools);
      const btn = tools.querySelector('.indexPickToggle');
      const chip = tools.closest('.index-list').querySelector('.indexFilter');
      return { borderTop: cs.borderTopWidth, toggleRadius: btn ? getComputedStyle(btn).borderRadius : null, chipRadius: chip ? getComputedStyle(chip).borderRadius : null };
    });
    assert.ok(parseFloat(toolStyle.borderTop) >= 1, '도구 줄에 구분선이 있다 ' + JSON.stringify(toolStyle));
    assert.notEqual(toolStyle.toggleRadius, toolStyle.chipRadius, '도구 단추 모양이 칩과 다르다 ' + JSON.stringify(toolStyle));
    // 고르기: 서로 다른 트리 두 개를 골라 옮기고 되돌리면 각자 원래 트리로 간다.
    await frameLoc().locator('[data-pick-toggle]').click();
    const pickByTitle = async (title) => {
      const box = frameLoc().locator('[data-lt-moment-row]', { hasText: title });
      const key = await box.getAttribute('data-next');
      await frameLoc().locator(`[data-pick="${key}"]`).click();
    };
    await pickByTitle('표적 순간');
    await pickByTitle('빌리 순간');
    const movePicked = frameLoc().locator('.indexMovePicked');
    assert.match(await movePicked.innerText(), /옮기기\(2\)/, '고른 수만큼 옮기기 단추');
    // 옮기기(2)를 두 번 누르면 목록이 닫힌다(aria-expanded 맞춤).
    await movePicked.click();
    await frameLoc().locator('.index-move-menu [data-move-to]').first().waitFor({ state: 'visible', timeout: 8000 });
    assert.equal(await movePicked.getAttribute('aria-expanded'), 'true', '열리면 aria-expanded=true');
    await movePicked.click();
    await h.page.waitForTimeout(600);
    assert.equal(await frameLoc().locator('.index-move-menu [data-move-to]').count(), 0, '한 번 더 누르면 목록이 닫힌다');
    assert.equal(await movePicked.getAttribute('aria-expanded'), 'false', '닫히면 aria-expanded=false');
    // 다시 열고 그만두기로도 닫힌다.
    await movePicked.click();
    await frameLoc().locator('.index-move-menu [data-move-to]').first().waitFor({ state: 'visible', timeout: 8000 });
    const pickedTargets = await frameLoc().locator('.index-move-menu [data-move-to]').allTextContents();
    assert.deepEqual(pickedTargets.map(t => t.trim()), ['NMIXX'], '출발 트리 둘은 빠지고 남은 트리만 보인다');
    await frameLoc().locator('[data-move-cancel]').click();
    await h.page.waitForTimeout(600);
    assert.equal(await frameLoc().locator('.index-move-menu [data-move-to]').count(), 0, '그만두면 목록이 닫힌다');
    assert.equal(await movePicked.getAttribute('aria-expanded'), 'false', '그만두면 aria-expanded=false');
    const billyBefore = await momentOf('빌리 순간');
    await movePicked.click();
    await frameLoc().locator('.index-move-menu [data-move-to]', { hasText: 'NMIXX' }).click();
    await waitFeedback(/2개를 NMIXX로 옮겼어요/);
    assert.equal((await momentOf('표적 순간')).treeTitle, 'NMIXX', '첫째가 옮겨졌다');
    assert.equal((await momentOf('빌리 순간')).treeTitle, 'NMIXX', '둘째도 옮겨졌다');
    await frameLoc().locator('[data-move-undo]').click();
    await waitFeedback(/^원래 트리로 되돌렸어요\.?$/);
    assert.deepEqual(await momentOf('표적 순간'), before, '첫째가 원래 트리·자리로 돌아갔다');
    assert.deepEqual(await momentOf('빌리 순간'), billyBefore, '둘째가 원래 트리·자리로 돌아갔다');
    assert.equal(await frameLoc().locator('[data-move-undo]').count(), 0, '되돌린 뒤 단추가 없다');
    assert.deepEqual(h.errors, [], '페이지 오류 없음');
  } finally { await close952(h); }
  // 390에서도 도구 줄 구분이 보인다.
  const h390 = await boot952(browser, { member: true, width: 390, touch: true, routes });
  try {
    await openList1887(h390);
    const style390 = await h390.page.frameLocator('#view').locator('.index-pick-tools').evaluate((tools) => {
      const btn = tools.querySelector('.indexPickToggle');
      const chip = tools.closest('.index-list').querySelector('.indexFilter');
      return { borderTop: getComputedStyle(tools).borderTopWidth, toggleRadius: btn ? getComputedStyle(btn).borderRadius : null, chipRadius: chip ? getComputedStyle(chip).borderRadius : null };
    });
    assert.ok(parseFloat(style390.borderTop) >= 1, '390 도구 줄에 구분선이 있다 ' + JSON.stringify(style390));
    assert.notEqual(style390.toggleRadius, style390.chipRadius, '390 도구 단추 모양이 칩과 다르다 ' + JSON.stringify(style390));
  } finally { await close952(h390); }
});

test('#2714후속 옮기기 되돌리기 안내는 10초·마우스·초점·새 옮기기·화면 갱신을 지킨다', { skip: REQUIRE952 ? false : skip952, timeout: 90000 }, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({ headless: true });
  try {
  const at = '2026-12-14T00:00:00.000Z';
  let source = createTree({ subject:'원본', title:'안내 하나', date:'2026-12-14', emotion:'설렘', note:'', url:'' }, at);
  source = addMoment(source, { title:'안내 둘', note:'', emotion:'평온', date:'2026-12-14', url:'' }, source.moments[0].id, at);
  const trees = [source,
    createTree({ subject:'첫 대상', title:'첫 대상 순간', date:'2026-12-14', emotion:'설렘', note:'', url:'' }, at),
    createTree({ subject:'둘째 대상', title:'둘째 대상 순간', date:'2026-12-14', emotion:'설렘', note:'', url:'' }, at)];
  const workspace = { revision:1, state:{ version:1, trees, prefs:{} }, subject:'visual-audit-fake', writeSubjectBound:true, savedAt:at };
  const routes = { '/api/workspace': route => route.fulfill({ json:workspace }) };
  // #2817: 10초를 실제로 기다리지 않는다 — 페이지 시계를 가짜 시계(Playwright clock)로 두고 10초를 앞당겨 확인한다.
  // product 타이머(toast-timer)는 Date.now·setTimeout을 쓰므로 가짜 시계가 그대로 흐른다. 실제 대기는 0초.
  const h = await boot952(browser, { member:true, width:1440, routes, clock:true });
  const feedback = () => h.page.frameLocator('#view').locator('.index-move-feedback');
  const move = async (title, target, previous = '') => {
    const frame = h.page.frameLocator('#view');
    await frame.locator('.index-row-line', { hasText:title }).locator('.indexMoveOne').click();
    await frame.locator('.index-move-menu [data-move-to]', { hasText:target }).click();
    const end = Date.now() + 20000;
    for (;;) {
      const text = await feedback().innerText({ timeout:1500 }).catch(() => '');
      if (text && text.includes(target) && text.replace(/\s+/g,' ') !== previous.replace(/\s+/g,' ')) return text;
      if (Date.now() > end) throw new Error('새 옮기기 안내가 오지 않았습니다: ' + target);
      await h.page.waitForTimeout(200);
    }
  };
  try {
    await openList1887(h);
    const first = await move('안내 하나', '첫 대상');
    assert.match(first.replace(/\s+/g,' '), /안내.*되돌리기|되돌리기/);
    await feedback().hover();
    await h.page.clock.fastForward(10500);
    assert.equal(await feedback().isVisible(), true, '마우스를 올려 두면 10초가 지나도 안내가 남는다');

    const second = await move('안내 둘', '둘째 대상', first);
    assert.notEqual(second.replace(/\s+/g,' '), first.replace(/\s+/g,' '), '다른 순간을 옮기면 새 안내로 바뀐다');

    // 첫 momentsOpened 뒤에도 안내 요청을 지켜, 다른 화면을 거쳐 홈을 다시 그려도 복원한다.
    // #2817: 셸은 두 장(#view·#view-next)을 교대로 띄운다 — 장 교체가 끝나기 전에 돌아오면
    // 옛 홈 장(#view)의 안내를 새 홈 장의 안내로 착각하고, 가짜 시계로 앞당길 때 남은 교체 타이머가
    // 함께 울려 초점이 풀린다. 서재로 넘어간 것과 홈으로 돌아온 것을 보이는 장의 문서 주소로 확인한다.
    const viewOnHome = want => h.page.waitForFunction(home => {
      try {
        const path = document.getElementById('view').contentWindow.location.pathname;
        return path.endsWith('.html') && path.endsWith('/home.html') === home;
      } catch { return false; }
    }, want, { timeout: 20000 });
    await h.page.evaluate(() => { location.hash = '#my/shelf'; });
    await viewOnHome(false);
    await h.page.evaluate(() => { location.hash = '#home'; });
    await viewOnHome(true);
    await feedback().waitFor({ state:'visible', timeout:20000 });
    assert.equal((await feedback().innerText()).replace(/\s+/g,' '), second.replace(/\s+/g,' '), '화면 갱신 뒤에도 같은 안내·되돌리기가 남는다');
    assert.equal(await feedback().locator('[data-move-undo]').count(), 1, '화면 갱신 뒤에도 되돌리기 단추가 남는다');

    await feedback().locator('[data-move-undo]').focus();
    await h.page.clock.fastForward(10500);
    assert.equal(await feedback().isVisible(), true, '초점이 안내 안에 있으면 10초가 지나도 남는다');
    await feedback().locator('[data-move-undo]').evaluate(button => button.blur());
    await h.page.mouse.move(0, 0);
    // 손을 떼면 남은 시간이 다시 흐른다 — 가짜 시계로 남은 10초를 채워 안내가 거둬지는지 본다.
    await h.page.clock.fastForward(10500);
    await feedback().waitFor({ state:'detached', timeout:5000 });
    assert.deepEqual(h.errors, [], '페이지 오류 없음');
  } finally { await close952(h); }
  } finally { await browser.close(); }
});
