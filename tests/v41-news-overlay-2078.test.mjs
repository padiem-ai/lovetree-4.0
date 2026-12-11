import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {serve} from './helpers/screen-audit.mjs';
import {openShellState,CONTRAST_FN} from './helpers/shell-states.mjs';
import {closeAll,closeServer} from './helpers/close-all.mjs';
import {existsSync} from 'node:fs';
const available=existsSync(chromium.executablePath());
test('#2078 소식 카드: 모달·바깥 누름·Esc·초점 복귀·고정 닫기', {skip:!available,timeout:180000}, async()=>{
 const server=await serve({}, {port:0}),origin='http://127.0.0.1:'+server.address().port;
 let browser;
 try{
 browser=await chromium.launch({headless:true,args:['--lt-news-overlay-2078']});
 for(const [width,height] of [[1440,900],[1920,1080],[390,844]])for(const theme of ['night','garden']){
 const {ctx,page,tree,errors}=await openShellState(browser,origin,{kind:'member',screen:'board',width,height,theme,notices:{items:[{id:'fixture',kind:'general',title:'공지 시험',body:'안내 내용',publishedAt:'2026-12-04T00:00:00Z',seen:false}]}});
 try{
 await ctx.route('**/api/community/my-news',r=>r.fulfill({json:{ok:true,lines:[{day:'2026-12-04',kind:'heart',count:5,treeId:tree.id}]}}));
 await page.locator('#account-avatar:visible, #mobile-more:visible').first().waitFor();
 const trigger=await page.locator('#account-avatar').isVisible()?'#account-avatar':'#mobile-more';
 const menu=trigger==='#account-avatar'?'#account-popover':'#header-overflow';
 const enter=async(id,label)=>{
  await page.locator(trigger).click();
  let entry=page.locator(menu).getByRole('menuitem',{name:label,exact:false});
  // #2175: 계정 메뉴는 모양을 늦게 받고 나서 펼친다 — 누르기 전에 펼침을 기다린다. 계정 메뉴를
  // 펼치지 않는 자리(좁은 화면)에서는 원래 길인 더보기 메뉴로 넘어간다.
  if(menu==='#account-popover'&&!await entry.waitFor({state:'visible',timeout:5000}).then(()=>true).catch(()=>false)){
   await page.locator(trigger).click();await page.locator('#mobile-more').click();entry=page.locator('#header-overflow').getByRole('menuitem',{name:label,exact:false});
  }
  await entry.click();
  const d=page.locator('#'+id);
  await d.waitFor({state:'visible'});
  return d;
 };
 for(const [id,label] of [['updates-panel','러브트리 새 소식'],['my-news-panel','내 글 반응']]){
  let d=await enter(id,label);
  const m=await d.evaluate(d=>{const r=d.getBoundingClientRect(),s=getComputedStyle(d,'::backdrop');return {modal:d.matches(':modal'),card:d.dataset.ltPanel,x:r.x,y:r.y,w:r.width,h:r.height,back:s.backgroundColor,overflow:d.scrollWidth-d.clientWidth}});
  assert.equal(m.card,'card');assert.equal(m.modal,true);
  assert.equal(m.back,'rgba(3, 3, 7, 0.85)');
  assert.ok(Math.abs(m.x-(width-m.w)/2)<2&&Math.abs(m.y-(height-m.h)/2)<2,JSON.stringify(m));
  assert.ok(m.overflow<=1);
  if(id==='my-news-panel'&&width>=761){
   const gap=await d.evaluate(el=>el.getBoundingClientRect().bottom-el.querySelector('.updates-foot button').getBoundingClientRect().bottom);
   assert.ok(gap>=16,`내 소식 닫기 아래 ${gap}px`);
  }
  // #972 치수 기준(카드 900~960) — 테두리 1px씩을 빼면 카드가 900이다.
  if(width>520){assert.ok(m.w>=900&&m.w<=904,JSON.stringify(m));await page.mouse.click(4,Math.floor(height/2));await d.waitFor({state:'hidden'});await page.waitForFunction(s=>document.activeElement?.matches(s),trigger);d=await enter(id,label);}
  await d.evaluate(d=>{const s=d.querySelector('.updates-surface,.notices-surface,#my-news-list,#myposts-list,#feedback-form')||d;s.scrollTop=s.scrollHeight});
  const close=await d.locator('.close').boundingBox(),box=await d.boundingBox();
  assert.ok(close&&close.width>=44&&close.height>=44&&close.y>=box.y-1&&close.y+close.height<=box.y+box.height+1,JSON.stringify({close,box}));
  await page.keyboard.press('Escape');await d.waitFor({state:'hidden'});await page.waitForFunction(s=>document.activeElement?.matches(s),trigger);
 }
 // 공지·의견의 실제 요소도 같은 카드이며 내용과 닫기 단추가 보인다.
 for(const [id,opener] of [['notices-panel','notices-link'],['feedback-panel','feedback-link']]){
 await page.evaluate(id=>document.getElementById(id).click(),opener);
 const d=page.locator('#'+id);await d.waitFor({state:'visible'});
 assert.equal(await d.getAttribute('data-lt-panel'),'card');assert.equal(await d.evaluate(d=>d.matches(':modal')),true);
 await page.keyboard.press('Escape');await d.waitFor({state:'hidden'});
 }
 assert.deepEqual(errors,[]);
 console.log('NEWS_OVERLAY',width,theme,'PASS');
 }finally{await ctx.close();}
 }
 }finally{await closeAll(()=>browser?.close(),()=>closeServer(server));}
});
