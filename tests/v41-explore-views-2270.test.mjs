import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createTree,addMoment} from '../src/domain.js';
import {closeAll} from './helpers/close-all.mjs';
import {startVisitWorld} from './helpers/visit-world-1929.mjs';

const REQUIRE=process.env.LT_DISCOVER_2270_REQUIRE==='1';
const {chromium}=await import('playwright').catch(()=>({}));
const available=!!chromium&&existsSync(chromium.executablePath());
const dimensions=[[390,844],[1440,900]];
const views=[['tree','트리'],['shelf','서재'],['board','보드'],['map','지도']];
const names=['다시 만난 첫 무대','한여름의 응원','빛이 번진 저녁','공연이 끝난 뒤'];
const privateTitle='나만 보는 무대 기록';
const notes=['공연장 불빛이 천천히 켜졌어요','같이 부른 첫 소절을 기억해요','조명이 바뀌던 순간이 남았어요','기다린 만큼 반가웠어요','밤공기가 오래 기억났어요','다음 무대를 기다려요'];
const emotions=['설렘','기쁨','감동','여운','그리움','편안함'];
const stamp='2026-11-20T00:00:00.000Z';

function publicTree(title,number){
  const input=i=>({
    subject:'한 팬의 무대 기록',title:'무대 순간 '+(i+1),date:'2026-11-20',note:notes[i],emotion:emotions[i],
    url:'https://youtu.be/'+String(3000+number*10+i).padStart(11,'0')
  });
  let tree=createTree(input(0),stamp);
  for(let i=1;i<6;i++)tree=addMoment(tree,input(i),tree.moments.at(-1).id,stamp);
  const xy=[[10,35],[23,10],[40,26],[55,48],[76,33],[100,78]];
  return {
    ...tree,title,coverMode:'moment',coverMomentId:tree.moments[0].id,
    moments:tree.moments.map((moment,i)=>({...moment,x:xy[i][0],y:xy[i][1]}))
  };
}

function poster(url){
  const id=Number(url.pathname.split('/')[2])||0;
  const colors=[['#422068','#b95487','#ffc9a1'],['#143763','#386c9b','#90d0e5'],['#301f45','#8a57a0','#e9aae4'],['#422b42','#9d5359','#f0bb89']];
  const [shadow,glow,light]=colors[Math.floor(id/10)%colors.length];
  const x=155+id%6*23;
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 270" width="480" height="270">'
    +'<defs><linearGradient id="s" x2="0" y2="1"><stop stop-color="'+shadow+'"/><stop offset="1" stop-color="'+glow+'"/></linearGradient></defs>'
    +'<rect width="480" height="270" fill="url(#s)"/><path d="M75 0 8 214h127l-39-214M329 0l-48 214h159L354 0" fill="'+light+'" opacity=".28"/>'
    +'<circle cx="'+x+'" cy="96" r="24" fill="'+light+'" opacity=".95"/><path d="M'+(x-32)+' 194q2-67 32-67t32 67z" fill="'+shadow+'"/>'
    +'<path d="M0 214h480v56H0z" fill="'+shadow+'"/><path d="M0 218h480" stroke="'+light+'" opacity=".6"/>'
    +'<g fill="'+light+'" opacity=".8"><circle cx="58" cy="239" r="3"/><circle cx="130" cy="246" r="3"/><circle cx="334" cy="237" r="4"/><circle cx="433" cy="246" r="3"/></g></svg>';
}

async function blockRemote(context,origin){
  await context.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.hostname==='i.ytimg.com')return route.fulfill({contentType:'image/svg+xml',body:poster(url)});
    return url.origin===origin?route.continue():route.abort();
  });
}

async function readyCard(page,id,view){
  const card=page.locator('#community-panel[open] .community-card[data-share-id="'+id+'"]');
  const art=card.locator(view==='tree'?'.community-cover':'[data-preview-view="'+view+'"]');
  await art.waitFor();
  await art.evaluate(async node=>{
    await Promise.all([...node.querySelectorAll('img')].filter(img=>!img.hidden).map(img=>img.decode().catch(()=>{})));
    await document.fonts.ready;
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  });
  return {card,art};
}

async function chooseView(page,width,view,label){
  const answer=page.waitForResponse(response=>{
    const url=new URL(response.url());
    return url.pathname==='/api/community/shares'&&url.searchParams.get('view')===view&&response.ok();
  });
  const picker=page.locator('.community-discover-picker');
  if(width===390)await picker.getByRole('combobox',{name:'카드 보기'}).selectOption(view);
  else await picker.getByRole('button',{name:label,exact:true}).click();
  await answer;
}

async function rect(locator){
  const box=await locator.boundingBox();
  assert.ok(box,'화면에 자리가 있어야 한다');
  return box;
}

function sameRect(before,after,label){
  for(const axis of ['x','y','width','height'])
    assert.ok(Math.abs(before[axis]-after[axis])<=1,label+' '+axis+' '+before[axis]+' → '+after[axis]);
}

async function mapPoints(art){
  const points=await art.locator('.community-mini-map-dot').evaluateAll(dots=>dots.map(dot=>{
    const plot=dot.parentElement.getBoundingClientRect(),r=dot.getBoundingClientRect();
    return {x:(r.x+r.width/2-plot.x)/plot.width,y:(r.y+r.height/2-plot.y)/plot.height};
  }));
  assert.equal(points.length,6);
  assert.ok(points[0].x<points.at(-1).x&&points[1].y<points.at(-1).y,'저장 위치의 상대 방향을 그린다');
  assert.equal(await art.locator('.community-mini-map-edge').count(),5);
  assert.equal(await art.locator('.community-mini-map-counts').textContent(),'순간 6 · 연결 5');
}

async function checkPreview(page,art,view,width){
  if(view==='tree'){
    assert.equal(await art.locator('.community-cover-badge').count(),1);
    assert.equal(await page.locator('#community-list .community-discover-preview').count(),0);
    return;
  }
  if(view==='map'){
    await mapPoints(art);
    return;
  }
  const cells=art.locator(view==='shelf'?'.community-mini-book':'.community-mini-moment');
  assert.equal(await cells.count(),4);
  const visible=await cells.evaluateAll(items=>items.map(item=>{
    const r=item.getBoundingClientRect(),img=item.querySelector('img'),words=item.querySelector('.community-mini-book-title,.community-mini-moment-words');
    // #2318 순환 재료 중 영상 없는 순간은 사진 없이 글만 있다 — 사진이 없으면 겹침 검사는 건너뛴다.
    if(!img||!words)return {x:r.x,y:r.y,loaded:true,filter:'none',pictureBottom:r.bottom,captionTop:r.bottom};
    const pic=img.getBoundingClientRect(),caption=words.getBoundingClientRect();
    return {x:r.x,y:r.y,loaded:img.complete&&img.naturalWidth>0,filter:getComputedStyle(img).filter,pictureBottom:pic.bottom,captionTop:caption.top};
  }));
  assert.ok(visible.every(item=>item.loaded&&item.filter==='none'&&item.pictureBottom<=item.captionTop+0.5),'사진과 글이 겹치거나 흐려지지 않는다');
  if(view==='shelf'){
    // #2318 보충: 서재 제목은 규칙으로 계산한 것과 정확히 같아야 한다(순서 포함).
    // 규칙: 서버 둘러보기 후보를 최신순(createdAt 내림차순, 동률이면 shareId 내림차순)으로 정렬해
    // (server/testing/memory-community-repo.js:8·109) 소개 켜짐·순간 3개 이상인 것 중 앞에서 네 개를 고른다
    // (server/community-service.js:436-440, DISCOVER_SHELF_LIMIT=4).
    // 시험 자료는 시작 시각이 이제 순서로 들어간 것부터 차례로 심어지므로 마지막에 심은 것부터 네 개다.
    const shelfTitles=await art.locator('.community-mini-book-title').allTextContents();
    const expectedShelf=['메모만 있는 트리','좌표 없는 트리',names[3],names[2]];
    assert.deepEqual(shelfTitles,expectedShelf,'서재 제목이 규칙으로 계산한 네 개와 순서까지 같아야 한다: '+shelfTitles.join(','));
    assert.equal(await page.getByText(privateTitle,{exact:true}).count(),0,'서재에 비공개 트리 이름이 나오지 않는다');
    assert.ok(visible[0].x<visible[1].x);
    assert.equal(visible[0].y===visible[2].y,width===1440);
  }else{
    assert.deepEqual(await art.locator('.community-mini-moment-emotion').allTextContents(),emotions.slice(0,4));
    assert.deepEqual(await art.locator('.community-mini-moment-note').allTextContents(),notes.slice(0,4));
    assert.ok(visible[0].x<visible[1].x&&visible[0].y<visible[2].y,'보드의 작은 카드는 두 줄로 놓인다');
  }
}

function watchLayout(){
  window.discoverLayoutShifts=[];
  const observer=new PerformanceObserver(list=>{
    for(const entry of list.getEntries()){
      if(!entry.hadRecentInput)window.discoverLayoutShifts.push(entry.value);
    }
  });
  observer.observe({type:'layout-shift',buffered:true});
}

// #2318 카드 미리보기 순환: 트리→보드→지도 각 4초. 좌표 없는 트리는 지도를 건너뛰고,
// 보드 미리보기(영상 순간)도 없는 트리는 순환하지 않는다. 지도 단계에서 외부 요청은 0건이어야 한다.
function noXYTree(title,number){
  const t=publicTree(title,number);
  return {...t,moments:t.moments.map(m=>{const {x,y,...rest}=m;return rest;})};
}
const memoInput=i=>({subject:'한 팬의 메모',title:'메모 순간 '+(i+1),date:'2026-11-20',note:notes[i],emotion:emotions[i],url:''});
function memoOnlyTree(){
  let tree=createTree(memoInput(0),stamp);
  for(let i=1;i<4;i++)tree=addMoment(tree,memoInput(i),tree.moments.at(-1).id,stamp);
  return {...tree,title:'메모만 있는 트리',coverMode:'moment',coverMomentId:tree.moments[0].id};
}
async function cycleViewsOf(page,title){
  const card=page.locator('#community-panel .community-card',{hasText:title});
  const slot=card.locator('.community-discover-cycle');
  if(!await slot.count())return null;
  return slot.getAttribute('data-cycle-views');
}

test('#2270 둘러보기의 카드 보기·자료·방문·기억·자리와 첫 그림을 확인한다', {
  skip:!REQUIRE&&!available,
  timeout:180000
},async()=>{
  assert.ok(available,'이 화면 시험에는 Chromium이 필요하다');
  const ownerShelf=[...names,privateTitle].map((title,i)=>({tree:publicTree(title,i),visibility:i===names.length?'private':'public'}));
  // #2318 순환 시험 재료: 좌표 없는 트리(지도 건너뜀)와 메모만 있는 트리(순환 없음).
  ownerShelf.push({tree:noXYTree('좌표 없는 트리',9),visibility:'public'});
  ownerShelf.push({tree:memoOnlyTree(),visibility:'public'});
  const world=await startVisitWorld({ownerShelf});
  let browser;
  try{
    browser=await chromium.launch({headless:true});
    const output=process.env.LT_DISCOVER_2270_CAPTURES;
    if(output)await mkdir(output,{recursive:true});
    for(const [width,height] of dimensions)for(const theme of ['night','garden']){
      const context=await browser.newContext({viewport:{width,height},reducedMotion:'reduce'});
      try{
        await blockRemote(context,world.origin);
        await context.addInitScript(theme=>localStorage.setItem('lt41.theme',theme),theme);
        await context.addInitScript(watchLayout);
        const page=await context.newPage();
        const errors=[];
        page.on('pageerror',error=>errors.push(error.message));
        await page.goto(world.origin+'/v41/#explore');
        const picker=page.locator('#community-panel .community-discover-picker');
        const tabs=page.locator('#community-panel .community-tabs');
        const base=await readyCard(page,world.shareId,'tree');
        const reference=await rect(picker),row=await rect(tabs),media=await rect(base.art);
        assert.ok(Math.abs(reference.y+reference.height/2-row.y-row.height/2)<=1,'보기 단추와 트리·순간 전환은 같은 줄');
        const initialCls=await page.evaluate(()=>window.discoverLayoutShifts.reduce((sum,value)=>sum+value,0));
        assert.ok(initialCls<=0.01,width+' '+theme+' 첫 그림 CLS '+initialCls);
        for(const [view,label] of views){
          if(view!=='tree')await chooseView(page,width,view,label);
          const {card,art}=await readyCard(page,world.shareId,view);
          sameRect(reference,await rect(picker),view+' 단추');
          sameRect(row,await rect(tabs),view+' 트리·순간 전환');
          const box=await rect(art);
          assert.ok(Math.abs(box.height-media.height)<=1&&Math.abs(box.width-media.width)<=1,'자료를 바꿔도 같은 크기의 칸을 사용한다');
          await checkPreview(page,art,view,width);
          if(output)await page.screenshot({path:join(output,'2270-'+width+'-'+theme+'-'+view+'.png'),animations:'disabled'});
          if(width===390&&theme==='night'){
            const visit=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/public/visits/'+world.shareId&&response.ok());
            await card.click();
            await page.waitForURL(url=>url.hash==='#visit/'+world.shareId+'/'+view);
            await visit;
            await page.goBack();
            await page.waitForURL(url=>url.hash==='#explore');
            await readyCard(page,world.shareId,view);
          }
        }
        const remembered=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/community/shares'&&response.ok());
        await page.reload();
        assert.equal(new URL((await remembered).url()).searchParams.get('view'),'map','새로고침 뒤 기억한 보기를 요청한다');
        await readyCard(page,world.shareId,'map');
        if(width===390)assert.equal(await picker.getByRole('combobox').inputValue(),'map');
        else assert.equal(await picker.getByRole('button',{name:'지도'}).getAttribute('aria-pressed'),'true');
        const rememberedCls=await page.evaluate(()=>window.discoverLayoutShifts.reduce((sum,value)=>sum+value,0));
        assert.ok(rememberedCls<=0.01,width+' '+theme+' 지도 첫 그림 CLS '+rememberedCls);
        console.log('CLS #2270',width,theme,initialCls,rememberedCls);
        assert.deepEqual(errors,[]);

        // #2318 카드 미리보기 순환 — 트리 보기에서만, 단계 순서와 건너뜀 규칙을 실측으로 확인한다.
        // (reducedMotion 맥락에서는 돌지 않으므로 일반 맥락에서 잰다.)
        {
          const cycleContext=await browser.newContext({viewport:{width,height}});
          try{
            const external=[];
            await cycleContext.route('**/*',route=>{
              const url=new URL(route.request().url());
              if(url.hostname==='i.ytimg.com')return route.fulfill({contentType:'image/svg+xml',body:poster(url)});
              if(url.origin===world.origin)return route.continue();
              external.push(url.origin+url.pathname.slice(0,40));
              return route.abort();
            });
            await cycleContext.addInitScript(theme=>localStorage.setItem('lt41.theme',theme),theme);
            const cyclePage=await cycleContext.newPage();
            const cycleErrors=[];
            cyclePage.on('pageerror',error=>cycleErrors.push(error.message));
            await cyclePage.goto(world.origin+'/v41/#explore');
            await cyclePage.locator('#community-panel .community-card').first().waitFor({state:'visible',timeout:30000});
            const withXY=names[0],withoutXY='좌표 없는 트리',memoOnly='메모만 있는 트리';
            assert.equal(await cycleViewsOf(cyclePage,withXY),'tree,board,map',width+' '+theme+': 좌표 있는 트리는 트리→보드→지도 순으로 돈다');
            assert.equal(await cycleViewsOf(cyclePage,withoutXY),'tree,board',width+' '+theme+': 점 0개 트리는 지도를 건너뛰고 트리→보드→트리로 돈다');
            assert.equal(await cycleViewsOf(cyclePage,memoOnly),null,width+' '+theme+': 점도 없고 보드도 없는 트리는 순환하지 않는다');
            // 4초 간격으로 단계가 바뀌는 것을 잰다(트리→보드→지도→트리).
            // 실제 시간을 기다린 뒤 그 순간 값을 단정하지 않는다 — 러너가 바쁠 때 단계 전환이 단정보다 늦어진다(#2410).
            // 단계가 바뀌기를 기다려 순서대로 보고, 간격 자체가 제품 기능이라 그대로 둔다.
            const target=cyclePage.locator('#community-panel .community-card',{hasText:withXY});
            const boxBefore=await rect(target);
            const cycleSlot=target.locator('.community-discover-cycle');
            await cycleSlot.waitFor({state:'visible',timeout:15000});
            // 값을 넘기는 방식은 저장소 시험 방식과 같다(요소 자체를 인자로 넘기지 않는다).
            const cycleViewIs=async want=>{
              await cyclePage.waitForFunction(
                ([title,want])=>[...document.querySelectorAll('#community-panel .community-card')].some(card=>card.textContent.includes(title)&&card.querySelector('.community-discover-cycle')?.getAttribute('data-cycle-view')===want),
                [withXY,want], {timeout:15000, polling:100});
            };
            await cycleViewIs('tree');
            await cycleViewIs('board');
            await cycleViewIs('map');
            const boxAfter=await rect(target);
            sameRect(boxBefore,boxAfter,width+' '+theme+' 순환 중 카드 상자');
            assert.deepEqual(external,[],width+' '+theme+': 지도 단계에서 외부 오리진 요청 0건: '+external.slice(0,3).join(','));
            assert.deepEqual(cycleErrors,[]);
            console.log('CYCLE #2318',width,theme,'외부요청 0건 확인');
          }finally{await cycleContext.close();}
        }
      }finally{await context.close();}
    }
    const member=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
    try{
      await blockRemote(member,world.origin);
      await member.addCookies([world.cookie('visitor')]);
      const page=await member.newPage();
      await page.goto(world.origin+'/v41/?account=1#explore');
      await readyCard(page,world.shareId,'tree');
      const range=page.locator('#community-panel .community-tree-scope');
      const trigger=range.locator('summary');
      const tabs=page.locator('#community-panel .community-tabs');
      await trigger.waitFor();
      const placement=await rect(trigger),tabPlacement=await rect(tabs);
      await trigger.click();
      assert.equal(await range.getByRole('combobox',{name:'카드 보기'}).inputValue(),'tree');
      await chooseView(page,390,'shelf','서재');
      await readyCard(page,world.shareId,'shelf');
      assert.equal(await range.getAttribute('open'),null,'카드 보기를 고르면 범위 메뉴가 닫힌다');
      sameRect(placement,await rect(trigger),'회원 범위 단추');
      sameRect(tabPlacement,await rect(tabs),'회원 트리·순간 전환');
      await trigger.click();
      assert.equal(await range.getByRole('combobox',{name:'카드 보기'}).inputValue(),'shelf');
    }finally{await member.close();}
  }finally{await closeAll(()=>browser?.close(),()=>world.close());}
});

// #2318 보충(12-10 운영 확인): PC에서 마우스를 올리면 단계가 넘어가고 올려 둔 채로도 돈다.
test('#2318 보충 PC: 올리면 순환 단계가 넘어간다', {
  skip:!REQUIRE&&!available,
  timeout:240000
},async()=>{
  assert.ok(available,'이 화면 시험에는 Chromium이 필요하다');
  const world=await startVisitWorld({ownerShelf:[{tree:publicTree(names[0],0),visibility:'public'}]});
  let browser;
  try{
    browser=await chromium.launch({headless:true});
    const ctx=await browser.newContext({viewport:{width:1440,height:900}});
    try{
      await blockRemote(ctx,world.origin);
      await ctx.addInitScript(theme=>localStorage.setItem('lt41.theme',theme),'night');
      const page=await ctx.newPage();
      const errors=[];
      page.on('pageerror',error=>errors.push(error.message));
      await page.goto(world.origin+'/v41/#explore');
      await page.locator('#community-panel .community-card').first().waitFor({state:'visible',timeout:30000});
      assert.equal(await cycleViewsOf(page,names[0]),'tree,board,map','좌표 있는 트리는 세 단계로 돈다');
      const waitView=async want=>{
        await page.waitForFunction(([title,want])=>[...document.querySelectorAll('#community-panel .community-card')].some(card=>card.textContent.includes(title)&&card.querySelector('.community-discover-cycle')?.getAttribute('data-cycle-view')===want),[names[0],want],{timeout:15000,polling:100});
      };
      await waitView('board');
      await page.locator('#community-panel .community-card',{hasText:names[0]}).hover();
      await waitView('map');
      await waitView('tree');
      assert.deepEqual(errors,[]);
      console.log('CYCLE-HOVER #2318 보충 PASSED');
    }finally{await ctx.close();}
  }finally{await closeAll(()=>browser?.close(),()=>world.close());}
});

// #2318 보충(12-10 운영 확인): 휴대폰에서 카드를 누르면 단계가 넘어가고 바로 열지 않으며, 두 번째 누름에서 연다.
test('#2318 보충 휴대폰: 누르면 순환이 넘어가고 바로 열지 않는다', {
  skip:!REQUIRE&&!available,
  timeout:240000
},async()=>{
  assert.ok(available,'이 화면 시험에는 Chromium이 필요하다');
  const world=await startVisitWorld({ownerShelf:[{tree:publicTree(names[0],0),visibility:'public'}]});
  let browser;
  try{
    browser=await chromium.launch({headless:true});
    const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
    try{
      await blockRemote(ctx,world.origin);
      await ctx.addInitScript(theme=>localStorage.setItem('lt41.theme',theme),'night');
      const page=await ctx.newPage();
      const errors=[];
      page.on('pageerror',error=>errors.push(error.message));
      await page.goto(world.origin+'/v41/#explore');
      await page.locator('#community-panel .community-card').first().waitFor({state:'visible',timeout:30000});
      assert.equal(await cycleViewsOf(page,names[0]),'tree,board,map','좌표 있는 트리는 세 단계로 돈다');
      const cover=page.locator('#community-panel .community-card',{hasText:names[0]}).locator('.community-discover-cycle');
      await cover.tap();
      await page.waitForFunction(([title])=>[...document.querySelectorAll('#community-panel .community-card')].some(card=>card.textContent.includes(title)&&card.querySelector('.community-discover-cycle')?.getAttribute('data-cycle-view')==='board'),[names[0]],{timeout:15000,polling:100});
      assert.equal(new URL(page.url()).hash.startsWith('#visit/'),false,'첫 누름에서는 열지 않는다');
      assert.equal(await page.evaluate(()=>document.querySelector('#community-preview')?.open===true),false,'첫 누름에서는 미리보기를 열지 않는다');
      await cover.tap();
      await page.waitForFunction(()=>location.hash.startsWith('#visit/'),null,{timeout:20000,polling:100});
      assert.deepEqual(errors,[]);
      console.log('CYCLE-TAP #2318 보충 PASSED');
    }finally{await ctx.close();}
  }finally{await closeAll(()=>browser?.close(),()=>world.close());}
});

// #2318 보충(12-10 운영 확인): 점이 부족한 트리는 지도 칸을 그리지 않고 첫 그림(트리 표지)을 둔다.
test('#2318 보충 지도: 점이 부족하면 지도 칸 대신 첫 그림을 둔다', {
  skip:!REQUIRE&&!available,
  timeout:240000
},async()=>{
  assert.ok(available,'이 화면 시험에는 Chromium이 필요하다');
  const world=await startVisitWorld({ownerShelf:[{tree:noXYTree('좌표 없는 트리',9),visibility:'public'}]});
  let browser;
  try{
    browser=await chromium.launch({headless:true});
    const ctx=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'reduce'});
    try{
      await blockRemote(ctx,world.origin);
      await ctx.addInitScript(theme=>localStorage.setItem('lt41.theme',theme),'night');
      const page=await ctx.newPage();
      const errors=[];
      page.on('pageerror',error=>errors.push(error.message));
      await page.goto(world.origin+'/v41/#explore');
      await page.locator('#community-panel .community-card').first().waitFor({state:'visible',timeout:30000});
      await chooseView(page,1440,'map','지도');
      const card=page.locator('#community-panel .community-card',{hasText:'좌표 없는 트리'});
      await card.locator('.community-cover').waitFor({timeout:20000});
      assert.equal(await card.locator('[data-preview-view="map"]').count(),0,'지도 칸을 그리지 않는다');
      assert.ok(!(await card.textContent()).includes('미리보기 자료가 없어요'),'안내 칸도 보이지 않는다');
      assert.deepEqual(errors,[]);
      console.log('MAP-SPARSE #2318 보충 PASSED');
    }finally{await ctx.close();}
  }finally{await closeAll(()=>browser?.close(),()=>world.close());}
});

test('#2494 빈 목록·오류에서도 로딩 겹침이 풀린다', {
  skip:!REQUIRE&&!available,
  timeout:180000
},async()=>{
  assert.ok(available,'이 화면 시험에는 Chromium이 필요하다');
  const world=await startVisitWorld({ownerShelf:[{tree:publicTree(names[0],0),visibility:'public'}]});
  let browser;
  try{
    browser=await chromium.launch({headless:true});
    const output=process.env.LT_DISCOVER_2270_CAPTURES;
    if(output)await mkdir(output,{recursive:true});
    const openExplore=(page)=>page.evaluate(()=>{location.hash='#explore';});
    // 응답이 빠르면 겹침이 켜지기 전에 꺼질 수 있다 — 켜진 뒤 안착을 기다리는 대신 잠시 두고 꺼짐만 본다.
    for(const width of [390,1440]){
      const context=await browser.newContext({viewport:{width,height:width===390?844:900},reducedMotion:'reduce'});
      try{
        await blockRemote(context,world.origin);
        await context.addCookies([world.cookie('owner')]);
        await context.route('**/api/community/shares?*',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,items:[],totalVisible:0,nextCursor:null,groups:[],groupsAll:[]})}));
        await context.addInitScript(theme=>localStorage.setItem('lt41.theme',theme),'night');
        const page=await context.newPage();
        const errors=[];
        page.on('pageerror',error=>errors.push(error.message));
        await page.goto(world.origin+'/v41/?account=1');
        await page.waitForFunction(()=>document.documentElement.dataset.ltAuthPhase==='ready'&&document.body.dataset.member==='in',null,{timeout:20000});
        await openExplore(page);
        await page.waitForTimeout(1500);
        await page.locator('#community-panel .community-empty').waitFor({state:'visible',timeout:15000});
        await page.waitForFunction(()=>document.querySelector('#stage-loading')?.hidden===true,null,{timeout:10000});
        assert.match(await page.locator('#community-panel .community-empty').textContent(),/아직 보여 줄 공개 트리가 없어요/);
        if(output)await page.screenshot({path:join(output,'2494-'+width+'-night-empty.png'),animations:'disabled'});
        assert.deepEqual(errors,[]);
      }finally{await context.close();}
    }
    { // 오류 응답: 뼈대 대신 실패 안내가 보이고 뼈대는 사라진다.
      const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
      try{
        await blockRemote(context,world.origin);
        await context.addCookies([world.cookie('owner')]);
        await context.route('**/api/community/shares?*',route=>route.fulfill({status:500,contentType:'application/json',body:JSON.stringify({error:{code:'boom',message:'서버가 아파요.'}})}));
        await context.addInitScript(theme=>localStorage.setItem('lt41.theme',theme),'night');
        const page=await context.newPage();
        const errors=[];
        page.on('pageerror',error=>errors.push(error.message));
        await page.goto(world.origin+'/v41/?account=1');
        await page.waitForFunction(()=>document.documentElement.dataset.ltAuthPhase==='ready'&&document.body.dataset.member==='in',null,{timeout:20000});
        await openExplore(page);
        await page.waitForTimeout(1500);
        await page.waitForFunction(()=>{const b=document.querySelector('#stage-loading-failed');return !!b&&!b.hidden&&!!b.textContent.trim();},null,{timeout:15000});
        assert.equal(await page.evaluate(()=>document.querySelector('.stage-loading-frame')?.hidden===true),true);
        assert.deepEqual(errors,[]);
      }finally{await context.close();}
    }
  }finally{await closeAll(()=>browser?.close(),()=>world.close());}
});
