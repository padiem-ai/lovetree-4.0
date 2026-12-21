import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdtemp,rm,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {serve} from './helpers/screen-audit.mjs';
import {closeAll,closeServer} from './helpers/close-all.mjs';
import {openHeaderSettings} from './helpers/shell-states.mjs';
import {createMediaHandler,createPrivateMediaStore} from '../server/private-media.js';

const principal={productId:'lovetree-4-0',subjectId:'media-test'};
const photo=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jOasAAAAASUVORK5CYII=','base64');
// Synthetic 16×16 black VP8 clip, two frames; no fixture download.
const clip=Buffer.from('GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAILEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHWTbuMU6uEElTDZ1OsggEyTbuMU6uEHFO7a1OsggH17AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsCrXsYMPQkBNgIxMYXZmNjMuMS4xMDFXQYxMYXZmNjMuMS4xMDFEiYhAf0AAAAAAABZUrmvXrgEAAAAAAABO14EBc8WIhIhZGPvprFacgQAitZyDdW5kiIEAhoVWX1ZQOIOBASPjg4QO5rKA4JCwgRC6gRCagQJVsIRVuYEBVe6BAOwBAAAAAAAAAgAAElTDZ/pzc59jwIBnyJlFo4dFTkNPREVSRIeMTGF2ZjYzLjEuMTAxc3PVY8CLY8WIhIhZGPvprFZnyKBFo4dFTkNPREVSRIeTTGF2YzYzLjEuMTAxIGxpYnZweGfIoUWjiERVUkFUSU9ORIeTMDA6MDA6MDAuNTAwMDAwMDAwAB9DtnW/54EAo6OBAACAEAIAnQEqEAAQAABHCIWFiIWEiAICAAwNYAD+/6tQgKOVgQD6ALEBAAUQrAAYABhYL/QACAAAHFO7a5G7j7OBALeK94EB8YIBsfCBAw==','base64');
const dist=new URL('../dist/v41/home.html',import.meta.url);
const ready=await Promise.all([access(dist),access(chromium.executablePath())]).then(()=>true,()=>false);
const required=process.env.LT_MEDIA_TRASH_REQUIRE==='1';

for(const width of [1440,390])test(`최근 삭제 사진·영상 복원과 영구 삭제 (${width}px)`,{
 skip:!required&&!ready,timeout:45000
},async t=>{
 assert.ok(ready,'빌드와 Chromium이 필요하다');
 const directory=await mkdtemp(join(tmpdir(),'lt-media-trash-screen-'));
 const store=createPrivateMediaStore({directory});
 const server=await serve();
 const base=`http://127.0.0.1:${server.address().port}`;
 let browser;
 t.after(()=>closeAll(()=>browser?.close(),()=>closeServer(server),()=>rm(directory,{recursive:true,force:true})));
 const asset=await store.put(principal,{id:randomUUID(),mime:'image/png',bytes:photo,label:encodeURIComponent('공연 사진.png')});
 // 390px 지연 404 보호용: 한 번도 화면에 그리지 않아 캐시에 없는 자산.
 const lateAsset=width===390?await store.put(principal,{id:randomUUID(),mime:'image/png',bytes:photo,label:encodeURIComponent('늦은 응답 사진.png')}):null;
 if(lateAsset)await store.remove(principal,lateAsset.name);
 const video=await store.put(principal,{id:randomUUID(),mime:'video/webm',bytes:clip,label:encodeURIComponent('공연 영상.webm')});
 const discarded=await store.put(principal,{id:randomUUID(),mime:'video/webm',bytes:clip,label:encodeURIComponent('버린 영상.webm')});
 await store.remove(principal,video.name);
 await store.remove(principal,discarded.name);
 const handler=createMediaHandler({authenticate:async()=>principal,productId:principal.productId,store,publicOrigin:base});
 let delayPhoto=false,delayTarget=asset.name;
 const oldPhoto=Promise.withResolvers(), releaseOldPhoto=Promise.withResolvers(), oldPhotoFinished=Promise.withResolvers();
 t.after(()=>releaseOldPhoto.resolve());
 browser=await chromium.launch({headless:true});
 const page=await browser.newPage({ locale: 'ko-KR',viewport:{width,height:width===390?844:900},reducedMotion:'reduce'});
 await page.addInitScript(()=>{
  window.LT41_UPLOADS_ENABLED=true;
  localStorage.setItem('lt41.tips.firstTree','1');
 });
 const workspace=photoWorkspace(base+'/api/media/'+asset.name);
 await page.route('**/*',route=>{
  const request=route.request();
  const url=new URL(request.url());
  if(url.origin!==base)return route.abort();
  if(url.pathname.startsWith('/api/media')){
   if(delayPhoto&&url.pathname==='/api/media/'+delayTarget&&request.method()==='GET'){
    delayPhoto=false;
    return deliverMedia(route,handler,url.pathname,async answer=>{
     oldPhoto.resolve(answer.status);
     await releaseOldPhoto.promise;
    }).catch(()=>{}).finally(()=>oldPhotoFinished.resolve());
   }
   return deliverMedia(route,handler,url.pathname);
  }
  if(url.pathname==='/api/workspace')return route.fulfill({json:workspace});
  if(url.pathname==='/api/account')return route.fulfill({json:{ok:true,subject:principal.subjectId}});
  if(url.pathname.startsWith('/api/'))return route.fulfill({json:{ok:true,items:[]}});
  return route.continue();
 });
 await page.goto(base+'/v41/?account=1#home');
 await page.waitForFunction(()=>document.querySelector('#trash-open')?.disabled===false&&document.body.dataset.member==='in');
 await page.waitForFunction(()=>window.LT41?.tree?.id==='media-tree');
 await page.locator('[data-view="track61-tree.html"]').evaluate(button=>button.click());
 await page.waitForFunction(()=>document.querySelector('#view')?.contentDocument?.querySelector('#cards [data-id="m1"]'),null,{timeout:7000});
 const treeView=await (await page.waitForSelector('#view')).contentFrame();
 await treeView.locator('#cards [data-id="m1"]').click();
 const treePhotos=['#cards [data-id="m1"] img','#cards [data-id="m2"] img','#treeDetailMedia .ts-detail-photo'];
 const photoState=selectors=>selectors.every(selector=>{
  const img=document.querySelector(selector);
  return img?.naturalWidth>0&&!img.hidden;
 });
 await treeView.waitForFunction(photoState,treePhotos);
 await treeView.evaluate(name=>{
  const img=document.createElement('img');
  img.id='other-origin-photo';
  // URL parsing treats the second slash as an authority separator.
  img.setAttribute('src','/'+String.fromCharCode(92)+'other.invalid/api/media/'+name);
  document.body.append(img);
 },asset.name);
 const unrelated=treeView.locator('#other-origin-photo');
 const unrelatedSource=await unrelated.getAttribute('src');
 // 같은 파일을 참조하는 두 미리보기 (실제 미디어 모듈, 실제 저장소 응답).
 await page.evaluate(([url,videoUrl])=>{
  const host=document.createElement('section');
  host.id='media-trash-previews';
  host.innerHTML=['첫 순간','둘째 순간'].map(title=>window.LTMedia.markup(url,title)).join('')+window.LTMedia.markup(videoUrl,'영상 순간');
  document.body.append(host);
  for(const button of host.querySelectorAll('[data-lt-load]'))button.click();
 },[asset.name,video.name].map(name=>base+'/api/media/'+name));
 const loadedPreviews=()=>[...document.querySelectorAll('#media-trash-previews img')].filter(img=>img.naturalWidth>0).length===2;
 await page.waitForFunction(loadedPreviews);
 await openHeaderSettings(page);
 await page.locator('#settings-tab-account').click();
 await page.locator('#settings-assets-open').click();
 const assets=page.locator('#account-assets[open]');
 await assets.getByRole('button',{name:'공연 사진.png 보기'}).click();
 await assets.getByRole('button',{name:'파일 삭제',exact:true}).click();
 await page.locator('#lt-confirm[open] button').filter({hasText:'확인'}).click();
 await page.waitForFunction(()=>document.querySelectorAll('#media-trash-previews .lt-media-fallback').length===3&&
  !document.querySelector('#media-trash-previews img'));
 await assert.rejects(store.get(principal,asset.name),{status:404});
 await treeView.waitForFunction(selectors=>selectors.every(selector=>{
  const img=document.querySelector(selector);
  return !img||!img.getAttribute('src')||img.hidden||!img.naturalWidth;
 }),treePhotos,{timeout:5000});
 assert.equal(await unrelated.getAttribute('src'),unrelatedSource);
 assert.equal(await unrelated.evaluate(img=>img.hidden),false);
 await assets.locator('[data-close]').click();
 // 격리된 동안 다른 순간을 열어도 같은 상세 자리에서 보관 상태여야 한다(#2823).
 // 캐시에 남은 삭제 사진을 다시 요청·표시하지 않으므로 곧바로 hidden·주소 없음이다.
 delayPhoto=width===390;
 // #2817: 앞서 불러 둔 사진은 브라우저 메모리 캐시에 남아, 삭제한 파일을 다시 서버에 묻지 않고
 // 그려질 수 있다(가끔 같은 상세 자리에 삭제한 사진이 그대로 뜸). 기존 시험은 캐시를 비워 둔 채,
 // #2829 제품 고침 뒤에는 삭제한 자산을 새 사진 자리에서 다시 요청하지 않으므로 404 응답을 기다리지 않고
 // 화면이 보관 상태가 되는 신호(제목·hidden·주소 없음)를 차례로 기다린다.
 const cdp=await page.context().newCDPSession(page);
 await cdp.send('Network.clearBrowserCache');
 await cdp.detach();
 const m2Title=treeView.locator('#treeDetailTitle').filter({hasText:'둘째 사진 순간'});
 const detailPhoto=treeView.locator('#treeDetailMedia .ts-detail-photo');
 // #2817: 5초를 재며 폴링하지 않고 화면이 그 상태가 되는 신호를 차례로 기다린다 —
 // ① 제목 요소가 '둘째 사진 순간'으로 바뀌고(요소 나타남) ② 사진 자리가 보관 상태(hidden·주소 없음)가 될 때까지.
 // 트리가 다시 그려지면 누름이 사라질 수 있어, 제목이 바뀌지 않으면 새 카드를 다시 누른다(최대 3번).
 for(let attempt=0;attempt<3;attempt++){
  await treeView.locator('#cards [data-id="m2"]').evaluate(card=>card.click());
  if(await m2Title.waitFor({state:'visible',timeout:2000}).then(()=>true,()=>false))break;
 }
 await m2Title.waitFor({state:'visible'});
 await detailPhoto.waitFor({state:'hidden'});
 assert.equal(await detailPhoto.getAttribute('src'),null,'보관된 사진 자리는 숨김·주소 없음');
 if(width===390){
  // 이미 시작된 404 요청이 복원보다 늦게 돌아오는 경우를 따로 만든다(?lt-restored 보호).
  // 캐시에 없는 자산(lateAsset)을 써서 요청이 브라우저 캐시를 거치지 않고 서버 404를 받게 한다.
  delayTarget=lateAsset.name;
  await treeView.evaluate(name=>{
   const img=document.createElement('img');
   img.id='late-404-photo';
   img.src='/api/media/'+name;
   document.body.append(img);
  },lateAsset.name);
  assert.equal(await oldPhoto.promise,404);
  const lateTrash=(await store.listTrash(principal)).items.find(item=>item.name===lateAsset.name);
  await store.restore(principal,lateTrash.trashId);
  await treeView.evaluate(name=>window.LTThumbFallback.refreshPrivatePhoto(name,true),lateAsset.name);
 }
 await page.locator('#trash-open').click();
 const dialog=page.locator('#trash-dialog[open]');
 const imageRow=dialog.getByRole('listitem').filter({hasText:'공연 사진.png'});
 const videoRow=dialog.getByRole('listitem').filter({hasText:'공연 영상.webm'});
 const discardedRow=dialog.getByRole('listitem').filter({hasText:'버린 영상.webm'});
 await imageRow.waitFor({state:'visible'});
 await videoRow.waitFor({state:'visible'});
 const restore=imageRow.getByRole('button',{name:'되살리기'});
 await restore.evaluate(async()=>{await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));});
 const size=await restore.boundingBox();
 assert.ok(size.height>=44&&size.x>=0&&size.x+size.width<=width,`복원 단추가 화면 안에 있다: ${JSON.stringify(size)}`);
 await restore.click();
 await imageRow.waitFor({state:'detached'});
 assert.deepEqual((await store.get(principal,asset.name)).bytes,photo);
 await page.waitForFunction(loadedPreviews,undefined,{timeout:5000});
 const lateCheck=width===390?[...treePhotos,'#late-404-photo']:treePhotos;
 await treeView.waitForFunction(photoState,lateCheck,{timeout:5000});
 if(width===390){
  releaseOldPhoto.resolve();
  await oldPhotoFinished.promise;
  await treeView.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await treeView.evaluate(photoState,lateCheck),true,'복원에 앞서 시작한 404가 늦게 돌아와도 사진이 남는다');
 }
 await videoRow.getByRole('button',{name:'되살리기'}).click();
 await videoRow.waitFor({state:'detached'});
 await page.waitForFunction(()=>document.querySelector('#media-trash-previews video')?.videoWidth===16);
 assert.deepEqual((await store.get(principal,video.name)).bytes,clip);
 await discardedRow.getByRole('button',{name:'완전히 지우기'}).click();
 await page.locator('#lt-confirm[open] button').filter({hasText:'확인'}).click();
 await discardedRow.waitFor({state:'detached'});
 await assert.rejects(store.get(principal,discarded.name),{status:404});
 assert.equal((await store.listTrash(principal)).items.length,0);
});

test(`캐시에 남은 삭제 사진이 다른 순간에서 보이지 않는다 (1440·390px)`,{
 skip:!required&&!ready,timeout:45000
},async t=>{
 assert.ok(ready,'빌드와 Chromium이 필요하다');
 for(const width of [1440,390])await t.test(`${width}px`,async t=>{
  const directory=await mkdtemp(join(tmpdir(),'lt-media-trash-cache-'));
  const store=createPrivateMediaStore({directory});
  const server=await serve();
  const base=`http://127.0.0.1:${server.address().port}`;
  let browser;
  t.after(()=>closeAll(()=>browser?.close(),()=>closeServer(server),()=>rm(directory,{recursive:true,force:true})));
  const asset=await store.put(principal,{id:randomUUID(),mime:'image/png',bytes:photo,label:encodeURIComponent('캐시 사진.png')});
  const handler=createMediaHandler({authenticate:async()=>principal,productId:principal.productId,store,publicOrigin:base});
  const photoGets=[];
  browser=await chromium.launch({headless:true});
  const page=await browser.newPage({ locale: 'ko-KR',viewport:{width,height:width===390?844:900},reducedMotion:'reduce'});
  await page.addInitScript(()=>{
   window.LT41_UPLOADS_ENABLED=true;
   localStorage.setItem('lt41.tips.firstTree','1');
  });
  const workspace=photoWorkspace(base+'/api/media/'+asset.name);
  await page.route('**/*',route=>{
   const request=route.request();
   const url=new URL(request.url());
   if(url.origin!==base)return route.abort();
   if(url.pathname.startsWith('/api/media')){
    if(url.pathname==='/api/media/'+asset.name&&request.method()==='GET')photoGets.push(Date.now());
    return deliverMedia(route,handler,url.pathname);
   }
   if(url.pathname==='/api/workspace')return route.fulfill({json:workspace});
   if(url.pathname==='/api/account')return route.fulfill({json:{ok:true,subject:principal.subjectId}});
   if(url.pathname.startsWith('/api/'))return route.fulfill({json:{ok:true,items:[]}});
   return route.continue();
  });
  await page.goto(base+'/v41/?account=1#home');
  await page.waitForFunction(()=>document.querySelector('#trash-open')?.disabled===false&&document.body.dataset.member==='in');
  await page.waitForFunction(()=>window.LT41?.tree?.id==='media-tree');
  await page.locator('[data-view="track61-tree.html"]').evaluate(button=>button.click());
  await page.waitForFunction(()=>document.querySelector('#view')?.contentDocument?.querySelector('#cards [data-id="m1"]'),null,{timeout:7000});
  const treeView=await (await page.waitForSelector('#view')).contentFrame();
  const treePhotos=['#cards [data-id="m1"] img','#cards [data-id="m2"] img','#treeDetailMedia .ts-detail-photo'];
  const photoState=selectors=>selectors.every(selector=>{
   const img=document.querySelector(selector);
   return img?.naturalWidth>0&&!img.hidden;
  });
  // 첫 순간 상세를 열어 같은 사진 주소를 문서 메모리 캐시에 올려 둔다(캐시 비우기 없음).
  await treeView.locator('#cards [data-id="m1"]').click();
  await treeView.waitForFunction(photoState,treePhotos);
  assert.ok(photoGets.length>=1,'첫 순간을 열 때 사진을 실제로 불러온다');
  await openHeaderSettings(page);
  await page.locator('#settings-tab-account').click();
  await page.locator('#settings-assets-open').click();
  const assets=page.locator('#account-assets[open]');
  await assets.getByRole('button',{name:'캐시 사진.png 보기'}).click();
  await assets.getByRole('button',{name:'파일 삭제',exact:true}).click();
  await page.locator('#lt-confirm[open] button').filter({hasText:'확인'}).click();
  await assert.rejects(store.get(principal,asset.name),{status:404});
  await treeView.waitForFunction(selectors=>selectors.every(selector=>{
   const img=document.querySelector(selector);
   return !img||!img.getAttribute('src')||img.hidden||!img.naturalWidth;
  }),treePhotos,{timeout:5000});
  await assets.locator('[data-close]').click();
  const requestsBefore=photoGets.length;
  // 다른 순간을 누르는 순간(같은 틱)에 새 사진 자리가 요청도 표시도 없이 보관 상태여야 한다.
  const immediate=await treeView.evaluate(()=>{
   document.querySelector('#cards [data-id="m2"]').click();
   const img=document.querySelector('#treeDetailMedia .ts-detail-photo');
   return {
    title:document.querySelector('#treeDetailTitle')?.textContent||'',
    hidden:img?.hidden,
    src:img?.getAttribute('src')||'',
    loaded:img?.naturalWidth||0
   };
  });
  assert.match(immediate.title,/둘째 사진 순간/);
  assert.deepEqual({hidden:immediate.hidden,src:immediate.src,loaded:immediate.loaded},{hidden:true,src:'',loaded:0},
   '캐시에 남은 삭제 사진이 다른 순간의 상세 자리에 보이지 않는다');
  await treeView.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const after=await treeView.evaluate(()=>{
   const img=document.querySelector('#treeDetailMedia .ts-detail-photo');
   return {hidden:img?.hidden,src:img?.getAttribute('src')||'',loaded:img?.naturalWidth||0};
  });
  assert.deepEqual(after,{hidden:true,src:'',loaded:0});
  assert.equal(photoGets.length,requestsBefore,'삭제한 자산 주소를 새 사진 자리에서 다시 요청하지 않는다');
 });
});

async function deliverMedia(route,handler,path,beforeReply){
 const request=route.request();
 const answer=await handler({method:request.method(),path,headers:request.headers()});
 await beforeReply?.(answer);
 return route.fulfill({status:answer.status,headers:answer.headers,...(answer.binary?{body:answer.binary}:{json:answer.body})});
}

function photoWorkspace(url){
 const createdAt='2026-01-01T00:00:00.000Z';
 const moments=['첫 사진 순간','둘째 사진 순간'].map((title,i)=>({id:`m${i+1}`,title,url,
  parentId:i?'m1':null,date:'2026-01-01',type:'photo',createdAt,createdOrder:i+1,keywords:[],links:[]}));
 return {revision:1,subject:principal.subjectId,writeSubjectBound:true,state:{version:1,prefs:{},trees:[{
  id:'media-tree',title:'미디어 시험',subject:'미디어 시험',coverMomentId:'',inbox:false,createdAt,updatedAt:createdAt,moments
 }]}};
}
