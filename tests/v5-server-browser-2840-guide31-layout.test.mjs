// #3376 안내의 말풍선과 단추 줄은 짚는 곳을 가리지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {opts,start,visitor,sit,until} from './helpers/v51-vip.mjs';

const overlap = async (p,q) => p.evaluate(q=>{
  const r=document.querySelector(q).getBoundingClientRect(),area=(s)=>{const x=document.querySelector(s).getBoundingClientRect();return Math.max(0,Math.min(r.right,x.right)-Math.max(r.left,x.left))*Math.max(0,Math.min(r.bottom,x.bottom)-Math.max(r.top,x.top))};
  return ['#learn .lnSay','#learn .lnSay img','#learn .lnBar'].map(area);
},q);
test('#3376 공연 기록 그림 안내에서 말풍선이 그림을 덮지 않는다',opts(90000),async t=>{
  const {browser,origin}=await start(t),{p,ctx}=await visitor(browser,origin,{width:1366,height:900});
  try{
    await ctx.addInitScript(()=>localStorage.setItem('lt72.calm','1'));
    await p.goto(origin+'/v51/vip/?list=1');
    await sit(p); await p.locator('#seat.on .vx').click();
    await until(p,()=>vip.s.state==='hall'&&!vip.s.busy); // 객석 이동이 끝나야 나가기 단추가 동작한다
    await p.locator('#hall.on #out').click();
    await p.locator('#exit.on #rec').waitFor();
    await until(p,()=>vip.s.state==='exit'&&!vip.s.busy&&document.querySelector('#exit')?.classList.contains('rec'));
    await p.evaluate(async()=>{const m=await import('/v51/learn/learn.js');m.start('vip',59,true)});
    await until(p,()=>Learn51.at===59&&!!document.querySelector('#learn .lnSpot:not(.out)'));
    await p.waitForTimeout(400);
    const areas=await overlap(p,'#rec');console.log('안내 겹침',areas);
    assert.ok(areas.every(n=>n<2),JSON.stringify(areas));
    await p.keyboard.press('Escape');assert.equal(await p.locator('#learn').count(),0);
  }finally{await ctx.close()}
});
