import { closeAll, closeServer } from './close-all.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, mkdirSync} from 'node:fs';
import path from 'node:path';
import {serve} from './screen-audit.mjs';
import {clickToolbarTreeChoice} from './tree-picker-pr3.mjs';
import {createTree} from '../../public/v41/domain.mjs';

let chromium, unavailable='';
try {
  ({chromium}=await import('playwright'));
  if(!existsSync(chromium.executablePath())) unavailable='Chromium 없음';
} catch { unavailable='Playwright 없음'; }
const required=process.env.LT_1700_REQUIRE==='1'||process.env.LT_970_REQUIRE==='1';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=','base64');

for(const failure of [false,true]) test(`#1700 실제 트리 관리: 사진 표지 저장 ${failure?'실패':'성공'} 후 닫기 확인 ${failure?'있음':'없음'}`, {
  skip: unavailable && !required ? unavailable : false, timeout:120000
},async(t)=>{
  if(unavailable) assert.fail(unavailable);
  const server=await serve();
  const origin='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({headless:true});
  t.after(async()=>{await closeAll(()=>browser.close(),()=>closeServer(server));});
  const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width:1440,height:900},reducedMotion:'reduce'});
  const errors=[],writes=[],uploads=[];
  let state={version:1,trees:[createTree({subject:'사진 표지 점검',title:'사진 표지 점검',note:'',emotion:'설렘',date:'2026-11-29',url:''},'2026-11-29T00:00:00Z')],prefs:{theme:'night'}},revision=1;
  // #2022: 기본은 올리기 꺼짐이다. 이 시험은 사진 표지를 올려 만드는 길을 보므로 켬 플래그를 준다.
  await ctx.addInitScript(()=>{localStorage.setItem('lt41.theme','night');localStorage.setItem('lt41.tips.firstTree','1');globalThis.LT41_UPLOADS_ENABLED=true;});
  // Playwright는 나중에 등록한 route가 먼저 처리되므로 기본 응답을 가장 먼저 둔다.
  await ctx.route('**/api/**',route=>route.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"items":[]}'}));
  await ctx.route('**/api/workspace**',route=>{
    if(route.request().method()==='PUT'){
      const data=route.request().postDataJSON();
      writes.push(data);
      if(failure)return route.fulfill({status:500,contentType:'application/json',body:JSON.stringify({error:{code:'storage_failure',message:'서버에 저장하지 못했어요'}})});
      state=data.state;
      return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,revision:++revision})});
    }
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({revision,state,subject:'audit1700',writeSubjectBound:true,savedAt:'2026-11-29T00:00:00Z'})});
  });
  await ctx.route('**/api/media',route=>{
    if(route.request().method()!=='POST')
      return route.fulfill({status:200,contentType:'application/json',body:'{"items":[]}'});
    uploads.push(route.request().method());
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({name:'cover-test.png',url:origin+'/api/media/cover-test.png'})});
  });
  await ctx.route('**/api/media/*',route=>route.fulfill({status:200,contentType:'image/png',body:png}));
  const page=await ctx.newPage();
  page.on('pageerror',e=>errors.push(String(e)));
  try{
    await page.goto(origin+'/v41/?account=1#my/shelf',{waitUntil:'load'});
    await page.waitForFunction(()=>window.LT41?.source==='server'&&window.LT41?.tree?.id,null,{timeout:20000});
    await clickToolbarTreeChoice(page);
    await page.locator('[data-tree-action="manage"]').click();
    await page.locator('#tree-manager[open]').waitFor({timeout:10000});
    await page.locator('#tree-form input[name="coverMode"][value="photo"]').check({force:true});
    const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/workspace'&&r.request().method()==='PUT',{timeout:20000});
    await page.locator('#tree-form [data-media-file]').setInputFiles({name:'cover-test.png',mimeType:'image/png',buffer:png});
    await page.waitForFunction(()=>document.querySelector('#tree-form [data-upload-status]')?.textContent?.includes('새 사진 순간을 표지로 만들었어요'),null,{timeout:20000});
    assert.equal(uploads.length,1,'사진 업로드');
    const actual=await response;
    assert.equal(actual.status(),failure?500:200,'서버 저장 응답까지 확인한다');
    const before=await page.evaluate(()=>({
      mode:document.querySelector('#tree-form').elements.coverMode.value,
      cover:document.querySelector('#tree-cover').value,
      open:document.querySelector('#tree-manager').open,
      status:document.querySelector('#tree-form [data-upload-status]').textContent
    }));
    assert.equal(before.mode,'photo');
    assert.ok(before.cover,'사진으로 만든 순간 선택됨');
    if(process.env.LT_1700_SHOTS) {
      mkdirSync(process.env.LT_1700_SHOTS,{recursive:true});
      await page.screenshot({path:path.join(process.env.LT_1700_SHOTS,`cover-${failure?'failure':'success'}-before-close.png`)});
    }
    await page.locator('#tree-manager [data-close="tree-manager"]').click();
    const closed=await page.evaluate(()=>({
      manager:document.querySelector('#tree-manager').open,
      confirm:document.querySelector('#lt-close-confirm')?.open||false,
      title:document.querySelector('#lt-close-confirm-title')?.textContent
    }));
    if(process.env.LT_1700_SHOTS)await page.screenshot({path:path.join(process.env.LT_1700_SHOTS,`cover-${failure?'failure':'success'}-after-close.png`)});
    assert.equal(closed.confirm,failure,'저장 성공이면 확인 없음, 실패이면 확인해야 한다');
    assert.equal(closed.manager,failure,'성공이면 관리 창이 닫히고 실패면 유지');
    assert.deepEqual(errors,[],'화면 오류 없음');
  }finally{await ctx.close();}
});
