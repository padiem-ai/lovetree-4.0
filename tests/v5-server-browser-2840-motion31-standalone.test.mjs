// #3376 ?? ?? ? ???? ?? ??? ???.
import test from 'node:test';
import assert from 'node:assert/strict';
import { opts, start, visitor, sit } from './helpers/v51-vip.mjs';
import { visitor as danceVisitor, ready, moves } from './helpers/v51-dance.mjs';
import { until } from './helpers/v51-mine.mjs';
import { motion, active, count, bare, check } from './helpers/v51-motion31.mjs';
for (const width of [1366,390]) {
  test('#3376 따로 여는 공연장·춤·에이전트·맞히기도 같은 설정을 읽는다 '+width,opts(180000),async t=>{
    const {browser,origin}=await start(t),height=width===390?844:900,dev=await visitor(browser,origin,{width,height}),{p}=dev;
    const settings=async(off,path,readyFn)=>{await motion(p,off);await p.goto(origin+path);await readyFn();assert.equal(await p.evaluate(()=>Motion.calm),off);return active(p)};
    await p.emulateMedia({reducedMotion:'no-preference'}); const vipRows=[];for(const off of [false,true,false]){
      await settings(off,'/v51/vip/?list=1',()=>p.locator('#tkList .tk:visible').first().waitFor());
      await p.locator('#doors button[data-k=seat]').click();
      await p.evaluate(()=>new Promise(r=>requestAnimationFrame(r)));
      vipRows.push(await active(p));
      await sit(p);await bare(p);
    }
    console.log('MOTION',JSON.stringify({name:'공연장',width,on:vipRows[0],off:vipRows[1],again:vipRows[2]}));
    const dance=await danceVisitor(browser,origin,{width,height}),q=dance.p;await dance.open();await ready(q);
    const danceRows=await count(q,'춤',width,async()=>{await moves(q);});
    await dance.ctx.close();
    await dev.ctx.addInitScript(()=>{window.SpeechRecognition=window.webkitSpeechRecognition=class{start(){} stop(){this.onend?.()} abort(){this.onend?.()}}});
    await p.goto(origin+'/v51/agent/'); await p.locator('#mic').waitFor(); await p.locator('#mic').click();
    assert.equal(await p.locator('#mic').getAttribute('aria-pressed'),'true');
    const agentRows=await count(p,'에이전트',width);
    await p.locator('#mic').click();assert.equal(await p.locator('#mic').getAttribute('aria-pressed'),'false');
    await dev.ctx.addInitScript(()=>{
      window.__guessStarts=[];
      addEventListener('animationstart',e=>{if(e.target.matches?.('#g section')&&e.animationName==='in')window.__guessStarts.push(e.animationName)},true);
    });
    await p.goto(origin+'/v51/guess/');await p.locator('#g section').waitFor();
    const guessRows=[];for(const off of [false,true,false]){
      await motion(p,off);await p.reload({waitUntil:'domcontentloaded'});await p.locator('#g section').waitFor();
      if(!off)await until(p,()=>window.__guessStarts.length>0);
      else await p.waitForTimeout(400); // section? ?? 280ms ??? ????? ??
      guessRows.push(await p.evaluate(()=>window.__guessStarts.slice()));
      assert.ok(await p.locator('#g .big').first().isVisible());
    }
    console.log('MOTION',JSON.stringify({name:'캐릭터 맞히기',width,on:guessRows[0],off:guessRows[1],again:guessRows[2]}));
    check(vipRows,'공연장 '+width);check(danceRows,'춤 '+width,false);check(agentRows,'에이전트 '+width);check(guessRows,'맞히기 '+width);
    await dev.ctx.close();
  });
}
