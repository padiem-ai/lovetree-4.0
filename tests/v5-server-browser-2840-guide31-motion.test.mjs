// #3376 공연 목록: 움직임을 꺼도 안내가 사라지는 때는 지킨다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { opts, start, visitor } from './helpers/v51-vip.mjs';

test('#3376 공연 목록에 남은 이동 안내의 장식은 멈추고 사라지는 때는 지킨다', opts(60000), async t => {
  const { browser, origin } = await start(t), { ctx, p } = await visitor(browser, origin, {width:1366,height:900});
  try {
    await ctx.addInitScript(() => localStorage.setItem('lt72.calm','1'));
    await p.goto(origin+'/v51/vip/?list=1');
    await p.locator('#tkList .tk:visible').first().waitFor();
    assert.equal(await p.evaluate(()=>Motion.calm),true);
    const tip=p.locator('#walkTip');
    await tip.waitFor({state:'attached'});
    const timing=await tip.evaluate(n=>n.getAnimations().map(a=>({name:a.animationName,duration:a.effect.getTiming().duration,delay:a.effect.getTiming().delay})));
    assert.deepEqual(timing,[{name:'tipOut',duration:1,delay:9000}],'장식 없이 정해진 때에 사라진다');
    const visibility=await tip.evaluate(n=>{const a=n.getAnimations()[0];a.pause();a.currentTime=8999;const before=getComputedStyle(n).visibility;a.currentTime=9002;return [before,getComputedStyle(n).visibility]});
    assert.deepEqual(visibility,['visible','hidden']);
  } finally { await ctx.close(); }
});\n