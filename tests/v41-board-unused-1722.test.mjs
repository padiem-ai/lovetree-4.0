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

for(const width of [390,1440]) {
  test('board shows stacked cards and selected routes ('+width+')', {skip:!canRun}, async t=>{
    await withBoard(t,async(page,frame)=>{
      const result=await frame.evaluate(()=>{
        const cards=[...document.querySelectorAll('#cardLayer .card[data-id]')];
        const before=cards.map(el=>({id:el.dataset.id,x:el.getBoundingClientRect().x,y:el.getBoundingClientRect().y}));
        if(typeof window.highlightPath !== 'function') throw new Error('path selection is not wired');
        window.highlightPath('m1');
        const marked=cards.filter(el=>el.classList.contains('pathMember')).map(el=>el.dataset.id);
        return {before,marked};
      });
      assert.ok(result.before.length>=2,'the two moments render as actual visible cards');
      assert.ok(result.before.every(card=>Number.isFinite(card.x)&&Number.isFinite(card.y)));
      assert.ok(result.marked.includes('m1'),'route selection visibly highlights its starting card');
      assert.ok(result.marked.includes('m2'),'route selection visibly highlights the connected card');
    },width);
  });
  test('board pin decoration pauses during movement ('+width+')', {skip:!canRun}, async t=>{
    await withBoard(t,async(page,frame)=>{
      const state=await frame.evaluate(()=>{
        const pin=document.querySelector('#cardLayer .card .pin');
        if(!pin)throw new Error('visible card pin missing');
        const get=()=>getComputedStyle(pin,'::after').animationPlayState;
        const normal=get();
        document.body.classList.add('decor-paused');
        const paused=get();
        document.body.classList.remove('decor-paused');
        return {normal,paused,resumed:get(),drawnWaves:document.querySelectorAll('.threadWave').length};
      });
      assert.equal(state.normal,'running','the existing pin animation is active at rest');
      assert.equal(state.paused,'paused','moving stops the actual pin pulse');
      assert.equal(state.resumed,'running','the pin animation resumes');
      assert.equal(state.drawnWaves,0,'the board does not render obsolete thread-wave lines');
    },width);
  });
}
