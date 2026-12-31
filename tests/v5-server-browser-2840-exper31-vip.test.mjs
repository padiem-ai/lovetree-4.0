import test from 'node:test';
import assert from 'node:assert/strict';
import {opts,start,visitor,until,list} from './helpers/v51-vip.mjs';

test('11판 티켓북: 처음에는 나만 보며, 공개 범위를 고르는 칸을 유지한다',opts(90000),async t=>{
 const {browser,origin}=await start(t);
 for(const [width,height] of [[1366,900],[390,844]]){
  const {p,ctx,errors}=await visitor(browser,origin,{width,height});
  await p.locator('#tkList .tk:visible').first().click();
  await p.locator('.hFoot .btn.big').click();
  await until(p,()=>vip.s.state==='hall'&&!vip.s.busy);
  await p.goto(origin+'/v51/vip/?list=1');await list(p);
  await p.locator('.walGo').click();
  const guide=p.locator('.wGuide span').nth(1);
  assert.equal(await guide.innerText(),'어땠는지 한 줄 적어요. 처음에는 나만 봐요');
  const privacy=p.locator('.wSay .syOpen button');await privacy.first().waitFor();
  assert.deepEqual(await privacy.evaluateAll(a=>a.map(b=>[b.textContent,b.getAttribute('aria-pressed')])),[['나만 보기','true'],['모두에게 보이기','false']]);
  assert.ok(await p.locator('.wSay textarea').isVisible());
  assert.deepEqual(errors,[]);await ctx.close();
 }
});
