import test from 'node:test';
import assert from 'node:assert/strict';
import {POCKET_MOMENTS,pocketSave,pocketOpen,opts,start,phone,until} from './helpers/v51-pocket.mjs';
test('빈 날을 누르면 휴대폰 달력 안에서 붙임쪽지가 열리고 새 달력은 그대로다',opts(120000),async t=>{
  const {server,browser}=await start(t);
  for(const [w,h] of [[390,844],[360,780]]){
    const d=await phone(browser,server,[w,h]), p=d.p;
    const ms=POCKET_MOMENTS(2,{k:'cal'+w});ms.forEach((m,i)=>{m.at=Date.UTC(2026,11,i+1,9)});
    const k=await pocketSave(p,ms,'calendar');await pocketOpen(d,k);
    await until(p,()=>document.getElementById('treeShape').lime?.el.classList.contains('ph11'));
    const swap=p.locator('#treeShape .calSwap:visible');if(await swap.isVisible())await swap.click();
    await p.locator('#treeShape .cmGrid button.cd:not(.has):not([tabindex])').first().click();
    await p.locator('#treeShape .dayMemo').waitFor();
    assert.equal(await p.evaluate(()=>document.getElementById('treeShape').lime.el.classList.contains('ph11')),true,w+' 그대로인 달력');
    await p.locator('#treeShape .dmAdd').click(); await p.locator('#treeShape .dmInput').fill('달력 쪽지');
    const fail=r=>r.request().method()==='PUT'?r.fulfill({status:503,json:{error:{code:'unavailable'}}}):r.continue();
    await d.ctx.route('**/api/v5/tree-extras*',fail);
    await p.locator('#treeShape .dmSave').click();
    await p.locator('#treeShape .dmMsg').filter({hasText:'다시 시도해 주세요'}).waitFor();
    assert.equal(await p.locator('#treeShape .dmInput').inputValue(),'달력 쪽지',w+' 실패해도 글 보존');
    await d.ctx.unroute('**/api/v5/tree-extras*',fail);
    await p.locator('#treeShape .dmSave').click();
    await p.locator('#treeShape .dayMemo .stk').filter({hasText:'달력 쪽지'}).waitFor();
    const size=await p.locator('#treeShape .dayMemo .stk').first().evaluate(e=>[getComputedStyle(e).width,getComputedStyle(e).height]);
    assert.deepEqual(size,['118px','72px'],w+' 붙임쪽지 크기');
    const sid='calnote32'+w+'C'.repeat(16);await server.publish({subjectId:'subject-a',treeId:k,shareId:sid});
    const guest=await phone(browser,server,[w,h],'subject-b');await pocketOpen(guest,sid);
    await until(guest.p,()=>document.getElementById('treeShape').lime?.el.classList.contains('ph11'));
    assert.equal(await guest.p.locator('#treeShape .dayMemo').count(),0,w+' 남의 쪽지 없음');
    assert.equal(await guest.p.evaluate(()=>document.getElementById('treeShape').lime.el.innerText.includes('달력 쪽지')),false,w+' 남의 글 없음');
    await guest.ctx.close();
    await d.ctx.close();
  }
});