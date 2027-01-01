import test from 'node:test';
import assert from 'node:assert/strict';
import { POCKET_MOMENTS, until, pocketSave, pocketOpen, opts, start, phone, one } from './helpers/v51-pocket.mjs';

test('휴대폰 보드는 사진 안의 속마음과 사진 밑의 순간 번호를 함께 보여 준다', opts(120000), async t => {
  const { server, browser } = await start(t);
  for (const [w,h] of [[390,844],[360,780]]) {
    const d=await phone(browser,server,[w,h]), p=d.p, key=await pocketSave(p,POCKET_MOMENTS(3),'board');
    await pocketOpen(d,key);
    await until(p,()=>!!document.getElementById('treeShape').lime?.el.querySelector('.card .node .slip'));
    const r=await p.evaluate(()=>{
      const n=document.getElementById('treeShape').lime.el.querySelector('.card .node:has(.slip)');
      const box=e=>e.getBoundingClientRect().toJSON();
      return {n:box(n),memo:box(n.querySelector('.slip')),num:box(n.querySelector('u')),visible:getComputedStyle(n.querySelector('u')).display};
    });
    assert.notEqual(r.visible,'none',w+' 순간 번호');
    assert.ok(r.memo.bottom<r.n.bottom && r.memo.top>r.n.top,w+' 속마음은 사진 안쪽 '+JSON.stringify(r));
    assert.ok(r.num.width>0 && r.num.y>=r.n.y+r.n.height-10,w+' 순간 번호가 사진 아래');
    await d.ctx.close();
  }
});

test('휴대폰 속마음 큰 쓰기와 더 보기의 가위는 원래 동작에 잇는다', opts(120000), async t => {
  const {server,browser}=await start(t), d=await phone(browser,server,[390,844]), p=d.p,key=await pocketSave(p,POCKET_MOMENTS(3),'board');
  await pocketOpen(d,key);
  await p.locator('#pkBar [data-k=memo]').click(); await p.locator('#pkNote .mkShapes button').first().waitFor();
  const color=await p.locator('#pkNote').evaluate(n=>[getComputedStyle(n.querySelector('.pkWide')).backgroundColor,getComputedStyle(n.querySelector('.pkDone')).backgroundColor]);
  assert.notEqual(color[0],color[1],'크게 쓰기는 가벼운 단추');
  await p.locator('#pkNote textarea').fill('쓰던 속마음');
  await p.locator('#pkNote .pkWide').click();await p.locator('#memoPad').waitFor();assert.match(await p.locator('#memoPad textarea').inputValue(),/쓰던 속마음/);
  await p.locator('#memoPad .padDone').click();await p.locator('#memoPad').waitFor({state:'detached'});
  // 저장이 실패하면 원래 쓰던 칸과 글이 남고 알림이 나온다. 다시 저장되면 닫는다.
  const reject=r=>r.request().method()==='GET'?r.continue():r.fulfill({status:503,json:{error:{code:'test_failure'}}});
  await p.route('**/api/**',reject);
  await p.locator('#pkNote textarea').fill('쓰던 속마음 더');
  await until(p,()=>document.getElementById('toast')?.innerText.includes('저장하지 못했어'));
  assert.equal(await p.locator('#pkNote textarea').inputValue(),'쓰던 속마음 더');
  await p.unroute('**/api/**',reject);
  await p.locator('#pkNote .pkDone').click();await p.locator('#pkNote').waitFor({state:'hidden'});
  await pocketOpen(d,key);assert.equal(await p.evaluate(()=>TreePage.now.memo),'쓰던 속마음 더');
  await p.locator('#pkMore').click();
  await p.getByRole('menuitem',{name:'가위로 자르기'}).waitFor();await p.getByRole('menuitem',{name:'가위로 자르기'}).click();
  await p.locator('#cutEdit[open]').waitFor(); assert.equal(await p.locator('#tdMenu').count(),0);
  await d.ctx.close();
});
test('일곱 휴대폰 트리 모양에서 속마음을 열고 남의 비공개 속마음은 어디에도 보이지 않는다',opts(165000),async t=>{
  const {server,browser}=await start(t), owner=await phone(browser,server,[390,844],'subject-a'), guest=await phone(browser,server,[360,780],'subject-b');
  for(const [i,kind] of ['index','calendar','book','shelf','statue','lp','wall'].entries()){
    const rows=POCKET_MOMENTS(2,{k:'heart'+i,tall:i%2===1}), secret='private-heart-'+kind;
    rows[0].memo=secret;
    const key=await pocketSave(owner.p,rows,kind,'시험 트리 '+kind);await pocketOpen(owner,key);
    await owner.p.locator('#pkBar [data-k=memo]').click();await owner.p.locator('#pkNote textarea').waitFor();
    assert.equal(await owner.p.locator('#pkNote textarea').inputValue(),secret,kind);
    await owner.p.locator('#pkNote .pkDone').click();
    const sid='heart32'+i+'H'.repeat(16);await server.publish({subjectId:'subject-a',treeId:key,shareId:sid});await pocketOpen(guest,sid);
    const privateSeen=await guest.p.evaluate(secret=>{
      const scan=r=>[...r.querySelectorAll('*')].some(e=>e.value?.includes?.(secret)||[...e.attributes].some(a=>a.value.includes(secret))||e.shadowRoot&&scan(e.shadowRoot)||[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.includes(secret)));
      return scan(document);
    },secret);
    assert.equal(privateSeen,false,kind+' 남의 비공개 속마음');
    assert.equal(await guest.p.locator('#pkBar [data-k=memo]').isVisible(),false,kind+' 남의 쓰기 단추');
  }
  await owner.ctx.close();await guest.ctx.close();
});