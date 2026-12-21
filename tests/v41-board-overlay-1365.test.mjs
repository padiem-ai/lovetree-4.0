import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream, existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listenOnSafePort } from './helpers/safe-port.mjs';

const PUB = path.resolve(fileURLToPath(new URL('../public/', import.meta.url)));
const MIME = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2'};
const tree = {
  id:'test-board', title:'기억 보드',
  moments:[
    {id:'m1',title:'첫 순간',date:'2026-01-01',emotion:'기쁨',note:'첫 기록',parentId:null,relation:'',url:'',x:null,y:null,rot:0,color:'rose',keywords:[]},
    {id:'m2',title:'둘째 순간',date:'2026-01-02',emotion:'설렘',note:'이어진 기록',parentId:'m1',relation:'이어서',url:'',x:null,y:null,rot:0,color:'rose',keywords:[]}
  ],
  edges:[{id:'e2',kind:'parent',from:'m1',to:'m2',reason:'이어서'}]
};
function fixture() {
  const state = JSON.stringify({source:'server',writable:true,owned:true,momentId:'m1',prefs:{},tree});
  return '<!doctype html><html lang="ko"><head><meta charset="utf-8"></head><body data-member="in" data-record-source="server"><script>window.LT41='+state+';</script><iframe src="/v41/views/track58-pinboard.html" style="position:fixed;inset:0;width:100vw;height:100vh;border:0"></iframe></body></html>';
}
async function serve() {
  const server = createServer(async(req,res)=>{
    const clean = decodeURIComponent((req.url||'/').split('?')[0]);
    if (clean==='/fixture') {res.writeHead(200,{'content-type':MIME['.html']});res.end(fixture());return;}
    const file = path.resolve(PUB,'.'+clean);
    if (!file.startsWith(PUB+path.sep)) {res.writeHead(404);res.end();return;}
    try {if (!(await stat(file)).isFile()) throw Error('not file');
      res.writeHead(200,{'content-type':MIME[path.extname(file)]||'application/octet-stream'});
      createReadStream(file).pipe(res);
    } catch {res.writeHead(404);res.end('not found');}
  });
  await listenOnSafePort(server,'127.0.0.1',{port:0});
  return server;
}
let chromium;
try { ({chromium} = await import('playwright')); } catch {}
const canRun = Boolean(chromium && existsSync(chromium.executablePath()));
async function withBoard(t,fn,width) {
  const server = await serve();
  const browser = await chromium.launch({headless:true});
  t.after(async()=>{await browser.close();await new Promise(resolve=>server.close(resolve));});
  const page = await browser.newPage({ locale: 'ko-KR',viewport:{width,height:width===390?844:900},reducedMotion:'reduce'});
  await page.goto('http://127.0.0.1:'+server.address().port+'/fixture');
  const frame = page.frames().find(f=>f!==page.mainFrame()&&f.url().includes('track58-pinboard'));
  assert.ok(frame,'board iframe');
  await frame.waitForSelector('#app');
  await frame.waitForFunction(()=>document.querySelectorAll('#cardLayer .card').length>0,null,{timeout:20000});
  await frame.evaluate(async()=>{const {applyViewAccessibility}=await import('/v41/view-a11y.mjs');applyViewAccessibility(document,window);});
  await fn(page,frame);
}
async function tabInside(page,frame,selector) {
  await frame.waitForFunction(sel=>document.querySelector(sel)?.contains(document.activeElement),selector,{timeout:4000});
  assert.equal(await frame.evaluate(()=>document.getElementById('boardMain').inert),true,'overlay background must be inert');
  assert.equal(await frame.evaluate(()=>document.getElementById('boardControls').inert),true,'background toolbar must be inert');
  for (const key of ['Tab','Shift+Tab']) {
    for(let index=0;index<20;index++) {
      await page.keyboard.press(key);
      assert.equal(await frame.evaluate(sel=>Boolean(document.querySelector(sel)?.contains(document.activeElement)),selector),true,key+' #'+index+' escapes '+selector);
    }
  }
}
async function assertBoardHistoryClosed(frame) {
  await frame.waitForFunction(()=>!['add','viewer','cinema'].includes(history.state?.lt58Panel),null,{timeout:4000});
}
async function closedAndReturned(frame,selector,opener) {
  await frame.waitForFunction(sel=>!document.querySelector(sel)||!document.querySelector(sel).getClientRects().length||!document.querySelector(sel).classList.contains('open'),selector,{timeout:4000});
  await frame.waitForFunction(sel=>document.activeElement?.matches(sel),opener,{timeout:4000});
  await assertBoardHistoryClosed(frame);
}
for (const width of [1440,390]) {
test('board add modal: 20 forward/back Tab, Esc, outside and history restore ('+width+')', {skip:!canRun},async t=>{
  await withBoard(t,async(page,frame)=>{
    await frame.locator('#cinemaBtn').focus(); await frame.evaluate(()=>window.openAdd());
    await tabInside(page,frame,'#addModal');
    await page.keyboard.press('Escape');
    await closedAndReturned(frame,'#addModal','#cinemaBtn');
    await frame.locator('#cinemaBtn').focus(); await frame.evaluate(()=>window.openAdd());
    await frame.locator('#addModal').click({position:{x:3,y:3}});
    await closedAndReturned(frame,'#addModal','#cinemaBtn');
    await frame.locator('#cinemaBtn').focus(); await frame.evaluate(()=>window.openAdd());
    await frame.evaluate(()=>history.back());
    await closedAndReturned(frame,'#addModal','#cinemaBtn');
  }, width);
});
test('board media viewer: 20 forward/back Tab, Esc, outside and history restore ('+width+')', {skip:!canRun},async t=>{
  await withBoard(t,async(page,frame)=>{
    await frame.locator('#cinemaBtn').focus();
    const open = async()=>{await frame.evaluate(()=>window.LTMedia.openLightbox('https://youtu.be/aqz-KE-bpKQ','영상 크게 보기'));await frame.waitForSelector('.lt-lightbox');};
    await open();
    await tabInside(page,frame,'.lt-lightbox');
    await page.keyboard.press('Escape');
    await frame.waitForFunction(()=>!document.querySelector('.lt-lightbox'));
    await assertBoardHistoryClosed(frame);
    await frame.waitForFunction(()=>document.activeElement?.id==='cinemaBtn');
    await open();
    await frame.locator('.lt-lightbox').click({position:{x:2,y:2}});
    await frame.waitForFunction(()=>!document.querySelector('.lt-lightbox'));
    await assertBoardHistoryClosed(frame);
    await open();
    await frame.evaluate(()=>history.back());
    await frame.waitForFunction(()=>!document.querySelector('.lt-lightbox'));
    await assertBoardHistoryClosed(frame);
    await frame.waitForFunction(()=>document.activeElement?.id==='cinemaBtn');
  }, width);
});
test('board cinema: 20 forward/back Tab, Esc, outside and history restore ('+width+')', {skip:!canRun},async t=>{
  await withBoard(t,async(page,frame)=>{
    const open=async()=>{await frame.locator('#cinemaBtn').click();await frame.waitForSelector('#cinemaControls.show');};
    await open();
    await tabInside(page,frame,'#cinemaControls');
    await page.keyboard.press('Escape');
    await frame.waitForFunction(()=>!document.querySelector('#cinemaControls').classList.contains('show'));
    await assertBoardHistoryClosed(frame);
    await frame.waitForFunction(()=>document.activeElement?.id==='cinemaBtn');
    await open();
    await frame.locator('#cinemaOverlay').click({position:{x:4,y:4}});
    await frame.waitForFunction(()=>!document.querySelector('#cinemaControls').classList.contains('show'));
    await assertBoardHistoryClosed(frame);
    await open();
    await frame.evaluate(()=>history.back());
    await frame.waitForFunction(()=>!document.querySelector('#cinemaControls').classList.contains('show'));
    await assertBoardHistoryClosed(frame);
    await frame.waitForFunction(()=>document.activeElement?.id==='cinemaBtn');
  }, width);
});

test('board cinema ('+width+'): delayed inert release restores same-role opener', {skip:!canRun},async t=>{
  await withBoard(t,async(page,frame)=>{
    await frame.locator('#cinemaBtn').click();
    await frame.waitForSelector('#cinemaControls.show');
    await frame.evaluate(()=>{
      const bar=document.querySelector('#boardControls');
      window.__holdCinemaInert=true;
      window.__holdCinemaObserver = new MutationObserver(()=>{
        if(window.__holdCinemaInert && !bar.inert) bar.inert=true;
      });
      window.__holdCinemaObserver.observe(bar,{attributes:true,attributeFilter:['inert']});
    });
    await frame.evaluate(()=>history.back());
    await frame.waitForFunction(()=>!document.querySelector('#cinemaControls').classList.contains('show'),null,{timeout:4000});
    await assertBoardHistoryClosed(frame);
    await frame.waitForFunction(()=>document.querySelector('#boardControls').inert,null,{timeout:4000});
    await frame.evaluate(()=>{ document.body.tabIndex=-1; document.body.focus(); });
    await frame.evaluate(()=>{
      window.__holdCinemaInert=false;
      window.__holdCinemaObserver.disconnect();
      document.querySelector('#boardControls').inert=false;
      document.dispatchEvent(new CustomEvent('lt:board-panel-restored',{detail:{wasCinema:true}}));
    });
    await frame.waitForFunction(()=>{
      const button=document.querySelector('#cinemaBtn');
      return document.activeElement===button && button.isConnected && button.getClientRects().length>0 && !button.closest('[inert]');
    },null,{timeout:4000});
  },width);
});
test('board cinema finale ('+width+'): topmost focus trap and escape', {skip:!canRun}, async t=>{
  await withBoard(t,async(page,frame)=>{
    await frame.locator('#cinemaBtn').click();
    await frame.waitForSelector('#cinemaControls.show');
    await frame.evaluate(()=>document.querySelector('#finalCTA').classList.add('show'));
    await tabInside(page,frame,'#finalCTA');
    await page.keyboard.press('Escape');
    await frame.waitForFunction(()=>!document.querySelector('#cinemaControls').classList.contains('show'));
    await assertBoardHistoryClosed(frame);
    await frame.waitForFunction(()=>document.activeElement?.id==='cinemaBtn');
  },width);
});

test('board viewer replacement ('+width+'): single overlay and one history entry', {skip:!canRun}, async t=>{
  await withBoard(t, async(page,frame)=>{
    await frame.locator('#cinemaBtn').focus();
    await frame.evaluate(()=>window.LTMedia.openLightbox('', 'first', null, {head:'FIRST_METADATA_1365', source:'fixture'}));
    await frame.waitForSelector('.lt-lightbox-meta:not([hidden])');
    const historyBefore = await frame.evaluate(()=>history.length);
    await frame.evaluate(()=>window.LTMedia.openLightbox('', 'second', null, {head:'SECOND_METADATA_1365', source:'fixture'}));
    await frame.waitForFunction(()=>document.querySelector('.lt-lightbox-meta')?.textContent?.includes('SECOND_METADATA_1365'),null,{timeout:4000});
    assert.equal(await frame.evaluate(()=>history.length),historyBefore,'replacing viewer must not push a second entry');
    assert.equal(await frame.locator('.lt-lightbox').count(),1,'only the replacement viewer stays open');
    await frame.evaluate(()=>window.LTMedia.closeLightbox());
    await frame.waitForFunction(()=>!document.querySelector('.lt-lightbox'));
    await assertBoardHistoryClosed(frame);
    await frame.waitForFunction(()=>document.activeElement?.id==='cinemaBtn');
  },width);
});


}
