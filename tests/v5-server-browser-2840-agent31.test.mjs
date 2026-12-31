import test from 'node:test';
import assert from 'node:assert/strict';
import { opts, start, visitor, until } from './helpers/v51-vip.mjs';

test('#3376 에이전트 마당: 말할 수 있으면 말하거나 적어 줘, 가져온 수는 11판의 자리에서 보인다', opts(150000), async t=>{
  const {browser,origin}=await start(t);
  for(const [width,height] of [[1366,900],[390,844]]){
    const {ctx,p}=await visitor(browser,origin,{as:'subject-a',width,height});
    await p.addInitScript(()=>{class Speech {start(){} stop(){} abort(){}} window.SpeechRecognition=window.webkitSpeechRecognition=Speech});
    await p.goto(origin+'/v51/agent/?who=heart&mode=light');
    await until(p,()=>/\d/.test(document.querySelector('.crate small')?.textContent||''));
    assert.equal(await p.locator('#mic').isVisible(),true);
    assert.equal(await p.locator('#i').getAttribute('placeholder'),'말하거나 적어 줘');
    await p.locator('#i').fill('에이티즈 산 직캠');await p.locator('#go').click();
    await until(p,()=>!!document.querySelector('#cnt')?.textContent.trim());
    const r=await p.evaluate(()=>{const q=id=>document.getElementById(id).getBoundingClientRect(),h=document.querySelector('header'),c=getComputedStyle(h),n=q('cnt'),j=q('job');return {left:n.left,right:n.right,w:n.width,title:j.right,pad:parseFloat(c.paddingRight),gap:parseFloat(c.gap),vw:innerWidth};});
    const expected=(r.title+r.gap+r.vw-r.pad-59-r.gap-r.w)/2;
    assert.ok(Math.abs(r.left-expected)<2,JSON.stringify(r)+' expected '+expected);
    await ctx.close();
    const b=await visitor(browser,origin,{as:'subject-b',width,height});await b.p.addInitScript(()=>{window.SpeechRecognition=window.webkitSpeechRecognition=undefined});
    await b.p.goto(origin+'/v51/agent/?who=heart&mode=light');await until(b.p,()=>/\d/.test(document.querySelector('.crate small')?.textContent||''));
    assert.equal(await b.p.locator('#mic').isVisible(),false);assert.equal(await b.p.locator('#i').getAttribute('placeholder'),'적어 줘');await b.ctx.close();
  }
});
