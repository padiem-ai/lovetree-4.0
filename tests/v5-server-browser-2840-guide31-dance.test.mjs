// #3376 휴대폰 따라 하기: 실제 단추가 든 서랍을 열고 짚는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { REQUIRE,SITE,startV5Server,launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';
import { skip } from './helpers/v5-server-2840-browser.mjs';
import { until } from './helpers/v51-dance.mjs';
test('#3376 폰 안내는 친구 수와 캐릭터 창 닫기를 건너뛰지 않는다',{skip:REQUIRE?false:skip,timeout:150000},async t=>{
 const s=await startV5Server({root:SITE}),b=await launchV5BrowserWithYouTubeFake(()=>chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']}));
 t.after(async()=>{await b.close();await s.close()});
 const c=await b.newContext({viewport:{width:390,height:844},locale:'ko-KR',isMobile:true,hasTouch:true,reducedMotion:'reduce'});
 try{
  await c.addInitScript(()=>{localStorage.setItem('lt72.calm','1');localStorage.setItem('lt72.lang','ko')});
  await c.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
  const p=await c.newPage();await p.goto(s.origin+'/v51/dance/',{waitUntil:'domcontentloaded'});
  await until(p,()=>!!window.dance&&document.body.classList.contains('on9'));
  await p.evaluate(()=>{if(dance.playing)document.querySelector('#play').click()});
  const actual=await p.evaluate(async()=>{const m=await import('/v51/learn/learn.js'),r=await import('/v51/learn/reach.js');m.start('dance',14,true);return {sheet:document.body.dataset.sheet,visible:!!r.vis('#crew')}});
  assert.deepEqual(actual,{sheet:'dance',visible:true});
  await until(p,()=>Learn51.at===14&&!!document.querySelector('#learn .lnSpot:not(.out)'));
  await p.evaluate(()=>Learn51.close());
  const close=await p.evaluate(async()=>{const m=await import('/v51/learn/learn.js'),r=await import('/v51/learn/reach.js');m.start('dance',17,true);return {visible:!!r.vis('#friends .fh .rd'),hidden:document.querySelector('#friends').hidden}});
  assert.deepEqual(close,{visible:true,hidden:false});
  await until(p,()=>Learn51.at===17&&!!document.querySelector('#learn .lnSpot:not(.out)'));
 }finally{await c.close()}
});
