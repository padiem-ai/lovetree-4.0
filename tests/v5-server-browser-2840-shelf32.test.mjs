// #3376: 휴대폰 서재의 실제 책장과 펼친 책을 디자인 11판의 배치로 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { start, opts, phone, pocketSave, pocketOpen, until, one, near } from './helpers/v51-pocket.mjs';
import { MOMENTS31, guestPhone, reopen, memoOpen } from './helpers/v51-phone31.mjs';

const contents = p => p.evaluate(() => {
  const e = document.getElementById('treeShape').lime.el, q = s => e.querySelector(s);
  const rect = n => { if (!n?.checkVisibility()) return null; const r = n.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; };
  return { at: TreePage.at, cols: q('.obBook') && getComputedStyle(q('.obBook')).gridTemplateColumns, pic: rect(q('.obPic')), book: rect(q('.obBook')), left: rect(q('.obPage.left')), right: rect(q('.obPage.right')), back: rect(q('.obBack')), memo: q('.obMemo')?.textContent, memoBox: rect(q('.obMemo')), feed: rect(q('.obFeed')), pot: rect(q('.shPot')), row: rect(q('.shRow')), nums: !!rect(q('.obNums')), go: !!rect(q('.obGo')), text: e.textContent, edit: q('.obMemo')?.getAttribute('role')??null, title:q('.obVid')?.textContent };
});
const L = (p, sel) => p.locator('#treeShape .limeBox').locator(sel);
const open = async p => { await L(p, '.book-slot.is-selected').click(); await L(p, '.obBook').waitFor(); };
const playing = p => until(p, () => { const f = document.querySelector('#pkCard iframe'); return TreePage.playing && f?.checkVisibility({visibilityProperty:true}) && document.getElementById('pkCard').classList.contains('lit') && f.getBoundingClientRect().width >= 200 && f.getBoundingClientRect().height >= 200; });

test('#3376 휴대폰 서재: 한 권도 아래 선반에 꽂히고, 펼치면 위 사진과 아래 속마음 및 댓글 자리', opts(110000), async t => {
  const { server, browser } = await start(t), dev = await phone(browser, server), { p } = dev;
  await dev.go('/v51/'); await p.evaluate(()=>{localStorage.setItem('lt72.walk.ph.tree','1');localStorage.setItem('lt72.auto','1');localStorage.setItem('lt72.calm','0')}); const key = await pocketSave(p, MOMENTS31('shelf32'), 'shelf', '서재 시험'); await pocketOpen(dev,key);
  const c0 = await contents(p); assert.ok(c0.pot && c0.row, '책 한 권이어도 선반과 화분이 나온다');
  assert.equal(await L(p,'.shSpine').evaluate(e=>{const r=e.getBoundingClientRect(),q=e.getRootNode();return [-21.5,21.5].every(d=>q.elementFromPoint(r.left+r.width/2+d,r.top+r.height/2)?.closest('.shSpine')===e)}),true,'보이는 책등이 44px 미만이어도 누름 칸은 44px');
  assert.equal(await p.evaluate(()=>TreePage.playing),false,'서재에 들어가기만 하면 영상이 나오지 않는다');
  await open(p);
  let c = await contents(p); assert.ok(c.left && c.right && c.pic && c.left[1] < c.right[1]);
  assert.ok(!c.nums && !c.go, '순서와 넘기기는 화면 아래 공통 줄을 쓴다');
  near(c.pic.slice(2),[346,194.625],1,'사진 자리의 원본 크기'); near(c.left.slice(2),[370,220.625],1,'위쪽 종이'); near(c.memoBox.slice(2),[330,64],1,'속마음 줄');
  assert.equal(c.memo, '여기서 처음 빠졌다'); assert.ok(c.edit === 'button' && c.feed);
  assert.equal(c.title,'1 · 순간 1');
  assert.equal(await L(p,'.obBack').evaluate(e=>{const r=e.getBoundingClientRect(),q=e.getRootNode();return [r.top-3.5,r.bottom+3.5].every(y=>q.elementFromPoint(r.left+r.width/2,y)?.closest('.obBack')===e)}),true,'서재로 돌아오는 누름 칸은 44px');
  await playing(p); assert.equal(await p.evaluate(()=>TreePage.quiet),true,'책을 직접 펼치면 소리 없이 시작한다'); await one(p,'서재 가로 영상');
  await p.locator('#pkBar [data-k=next]').click(); await until(p,()=>TreePage.at===1);
  await p.evaluate(()=>TreePage.show(TreePage.tree.moments[2].momentKey)); await until(p,()=>TreePage.at===2 && !!document.getElementById('treeShape').lime.el.querySelector('.obBook.up'));
  if(await p.locator('#pkBar [data-k=go]').isVisible())await p.locator('#pkBar [data-k=go]').click(); await playing(p); await one(p,'서재 세로 영상');
  await p.locator('#pkBar [data-k=shut]').click(); await L(p,'.obBack').click(); await L(p,'.sh-stage').waitFor();
  await p.evaluate(()=>Motion.set(true)); await open(p); await p.waitForTimeout(300); assert.equal(await p.evaluate(()=>TreePage.on),false,'움직임을 줄인 경우 자동으로 시작하지 않는다');
  assert.deepEqual(dev.errors,[]);
});

test('#3376 휴대폰 서재: 공개하지 않은 속마음은 남의 책 어디에도 없다',opts(110000),async t=>{
  const { server,browser }=await start(t), a=await phone(browser,server); await a.go('/v51/');
  const key=await pocketSave(a.p,MOMENTS31('shelfprv'),'shelf','공개 서재'); const {shareId}=await server.publish({subjectId:'subject-a',treeId:key});
  const b=await guestPhone(browser,server,shareId); await b.p.evaluate(()=>localStorage.setItem('lt72.walk.ph.tree','1')); await reopen(b,shareId);
  const check=async on=>{await open(b.p); const c=await contents(b.p); assert.equal(c.text.includes('여기서 처음 빠졌다'),on); assert.equal(c.edit,null); assert.equal(await b.p.evaluate(()=>TreePage.tree.mine),false); if(!on){assert.equal(c.memoBox,null);assert.equal(await b.p.evaluate(()=>{const walk=root=>[...root.querySelectorAll('*')].some(e=>[e.textContent,e.value,...[...e.attributes].map(a=>a.value)].some(v=>typeof v==='string'&&v.includes('여기서 처음 빠졌다'))||e.shadowRoot&&walk(e.shadowRoot));return walk(document.getElementById('treePage'))||!!TreePage.tree.moments[0].memo}),false,'비공개 글은 트리 화면 전체와 응답에 없다');}};
  await check(false);
  assert.equal(await memoOpen(a.p,key,true),true); await reopen(b,shareId); await check(true);
  assert.equal(await memoOpen(a.p,key,false),false); await reopen(b,shareId); await check(false);
  assert.deepEqual([...a.errors,...b.errors],[]);
});

test('#3376 360 너비의 서재: 서른한 순간과 세로 영상, 속마음 쓰기 후 다시 열기',opts(90000),async t=>{
  const {server,browser}=await start(t),dev=await phone(browser,server,[360,740]),{p}=dev; await dev.go('/v51/');
  await p.evaluate(()=>{localStorage.setItem('lt72.theme','dark');localStorage.setItem('lt72.walk.ph.tree','1');localStorage.setItem('lt72.auto','0');localStorage.setItem('lt72.calm','0')});
  const moments=Array.from({length:31},(_,i)=>({...MOMENTS31('long')[i%3],momentKey:'shelf32-long-'+String(i+1).padStart(5,'0'),vertical:i===30}));
  const key=await pocketSave(p,moments,'shelf','서른한 순간'); await pocketOpen(dev,key); await open(p); await p.waitForTimeout(300); assert.equal(await p.evaluate(()=>TreePage.on),false,'자동으로 이어 보기를 끈 경우 책만 펼친다');
  await p.evaluate(()=>TreePage.show(TreePage.tree.moments[30].momentKey));
  await until(p,()=>TreePage.at===30&&!!document.getElementById('treeShape').lime.el.querySelector('.obBook.up'));
  const c=await contents(p); assert.ok(c.title.startsWith('31 · ')); assert.equal(await p.evaluate(()=>document.documentElement.dataset.theme),'dark');
  if(await p.locator('#pkBar [data-k=go]').isVisible())await p.locator('#pkBar [data-k=go]').click(); await playing(p); await one(p,'360 세로 영상');
  await p.locator('#pkBar [data-k=shut]').click();
  await p.evaluate(()=>TreePage.show(TreePage.tree.moments[1].momentKey)); await until(p,()=>TreePage.at===1 && !!document.getElementById('treeShape').lime.el.querySelector('.obR.ask'));
  await L(p,'.obPage.right button.obMemo').click(); await p.locator('#pkNote textarea').fill('책에서 남긴 글'); await p.locator('#pkNote .pkDone').click();
  await until(p,()=>!document.querySelector('#pkNote')?.getClientRects().length);
  await until(p,()=>TreePage.tree.moments[1].memo==='책에서 남긴 글');
  await pocketOpen(dev,key); await open(p); await p.evaluate(()=>TreePage.show(TreePage.tree.moments[1].momentKey));
  await until(p,()=>document.getElementById('treeShape').lime.el.querySelector('.obMemo')?.textContent==='책에서 남긴 글');
  assert.deepEqual(dev.errors,[]);
});
