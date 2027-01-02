import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server,SITE,REQUIRE,device,page } from './helpers/v5-server-2840.mjs';
import { skip,launchBrowser } from './helpers/v5-server-2840-browser.mjs';

const opts={skip:REQUIRE?false:skip,timeout:170000};
const wait=(p,fn,arg)=>p.waitForFunction(fn,arg,{timeout:15000});
const board=p=>p.locator('#arcade #panel');
const sameCount=(p,i,n)=>wait(p,({i,n})=>document.getElementById('arcade').shadowRoot.querySelector('.bar .count')?.textContent===i+' / '+n,{i,n});
const prep=async p=>p.addInitScript(()=>{localStorage.setItem('lt72.how.tpl.relay','1');localStorage.setItem('lt72.how.all','1');localStorage.setItem('lt72.walk.playEnd','1');Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>{window.__clip=t},write:async()=>{}}});});
async function relayToEnd(p,n){
  for(let i=1;i<n;i++){await sameCount(p,i,n);await board(p).locator('.answers .main').click();}
  await sameCount(p,n,n);
}
async function addMoment(p,id,note){
  await board(p).getByRole('button',{name:'내 순간 잇기',exact:true}).click();
  await p.locator('#composer:not([hidden]) #address').waitFor();
  await p.locator('#address').fill('https://www.youtube.com/watch?v='+id+'&t=10');await p.locator('#address').press('Enter');
  await wait(p,()=>!!document.querySelector('#screen iframe')&&!document.getElementById('tap').disabled);
  await p.locator('#tap').click();await p.locator('#detail:not([hidden]) #memo').fill(note);
  await p.locator('#save').click();
  await wait(p,()=>location.pathname==='/v51/result'&&!Arcade.on&&!!TreePage.tree?.play);
  return p.evaluate(()=>({ids:TreePage.tree.moments.map(m=>m.id),notes:TreePage.tree.moments.map(m=>m.note),result:TreePage.tree.play.result}));
}
async function plant(p,note){
  await p.locator('#treePlant').click();
  await p.locator('#plantActs').getByRole('button',{name:'나의 공간으로',exact:true}).click();
  await wait(p,note=>location.pathname==='/v51/space'&&Store.trees.some(t=>t.play?.id==='relay'&&t.moments.some(m=>m.note===note)),note);
  return p.evaluate(note=>Store.trees.find(t=>t.play?.id==='relay'&&t.moments.some(m=>m.note===note)).key,note);
}
async function share(dev,key){
  const p=dev.p;await dev.go('/v51/tree?t='+key);
  await wait(p,key=>TreePage.tree?.key===key&&TreePage.tree?.mine,key);
  await p.locator('#treeSend').click();await wait(p,()=>document.querySelector('#share').open&&!document.querySelector('#share').classList.contains('busy'));
  await p.locator('#share [data-share=link]').click();
  await wait(p,()=>!!Share.shareId&&!!window.__clip);
  const sid=await p.evaluate(()=>Share.shareId);await p.locator('#share[open] [data-shut]').click();return sid;
}
test('#3376 함께 키우는 트리: 공유 받은 앞 주자의 순간을 지우지 않고 다음 주자가 이어 붙인다',opts,async t=>{
  const server=await startV5Server({root:SITE}),browser=await launchBrowser();t.after(async()=>{await browser.close();await server.close()});
  const a=await device(browser,server.origin,{width:1366}),b=await device(browser,server.origin,{width:390,as:'subject-b'}),guest=await page(browser,server.origin,{width:390,theme:'light'});
  await prep(a.p);await prep(b.p);
  const first='첫 주자의 합성 순간',second='다음 주자의 합성 순간';
  await a.go('/v51/play?lab=1');await wait(a.p,()=>!!Store.nick&&!!document.querySelector('#plBody [data-game=relay]'));
  await a.p.locator('#plBody [data-game=relay]').first().click();
  await board(a.p).locator('.sc-film iframe').waitFor();
  await relayToEnd(a.p,6);
  const ar=await addMoment(a.p,'relayA00001',first);
  assert.equal(ar.ids.length,7);assert.equal(ar.ids.at(-1),'relayA00001');assert.equal(ar.notes.at(-1),first);
  const key=await plant(a.p,first);
  // 심은 것만으로는 비공개 트리가 손님에게 드러나지 않는다.
  await guest.go('/v51/tree?t='+key);
  await wait(guest.p,()=>document.documentElement.classList.contains('up')&&location.pathname!=='/v51/tree');
  assert.equal(await guest.p.evaluate(note=>!Store.nick&&!TreePage.tree?.moments?.some(m=>m.note===note),first),true);
  const sid=await share(a,key);
  await guest.go('/v51/tree?t='+sid);
  await wait(guest.p,note=>!Store.nick&&TreePage.tree?.moments?.some(m=>m.note===note),first);
  // 회원 B는 실제 A의 공유 주소로 열고 7번째 장면까지 이어받는다.
  await b.go('/v51/tree?t='+sid);await wait(b.p,note=>!!Store.nick&&TreePage.tree?.moments?.some(m=>m.note===note),first);
  assert.equal(await b.p.locator('#treeAgain').isVisible(),false,'일반 공유는 비공개 놀이 기록을 공개하지 않는다');
  // 도전 공유는 주인이 명시적으로 놀이 공개에 동의했을 때만 연다.
  await a.p.evaluate(()=>{window.__clip=''});await a.p.locator('#treeDare').click();await a.p.locator('#ask[open] #askYes').click();
  await wait(a.p,()=>window.__clip?.includes('play=1'));const dare=await a.p.evaluate(()=>window.__clip.match(/https?:\/\/[^\s]+/)[0]);assert.equal(new URL(dare).origin,server.origin);
  await b.p.goto(dare);await board(b.p).locator('.sc-film iframe').waitFor();
  assert.equal(await board(b.p).locator('.bar .count').innerText(),'1 / 7','공유받은 앞 주자의 7개 순간으로 시작해야 한다');
  assert.match(await board(b.p).locator('.byPick').innerText(),/러브트리 추천/);
  await relayToEnd(b.p,7);assert.match(await board(b.p).locator('.sc-line').innerText(),new RegExp(first));assert.equal(await board(b.p).locator('.byPick').count(),0);
  const br=await addMoment(b.p,'relayB00001',second);
  assert.deepEqual(br.ids.slice(0,7),ar.ids);assert.equal(br.ids.at(-1),'relayB00001');assert.deepEqual(br.notes.slice(-2),[first,second]);
  const keyB=await plant(b.p,second);const sidB=await share(b,keyB);
  await a.go('/v51/tree?t='+sidB);await wait(a.p,note=>TreePage.tree?.moments?.some(m=>m.note===note),second);assert.deepEqual(await a.p.evaluate(()=>TreePage.tree.moments.slice(-2).map(m=>m.note)),[first,second]);
  await a.p.reload();await wait(a.p,note=>TreePage.tree?.moments?.some(m=>m.note===note),second);assert.equal(await a.p.evaluate(()=>TreePage.tree.moments.length),8);
  assert.equal(await a.p.evaluate(key=>Store.trees.find(t=>t.key===key)?.moments.length,key),7,'원래 주자의 트리는 몰래 고치지 않는다');
  assert.deepEqual([a.errors,b.errors,guest.errors],[[],[],[]]);
});

async function setup(t,width=1366){
 const server=await startV5Server({root:SITE}),browser=await launchBrowser();t.after(async()=>{await browser.close();await server.close()});
 const d=await device(browser,server.origin,{width});await prep(d.p);
 await d.p.addInitScript(()=>{for(const g of ['v','laugh','past'])localStorage.setItem('lt72.how.tpl.'+g,'1')});
 return {server,d,p:d.p};
}
async function startPack(d,g){
 const p=d.p;await d.go('/v51/play?lab=1');await wait(p,g=>!!Store.nick&&!!document.querySelector('#plBody [data-game="'+g+'"]'),g);
 await p.locator('#plBody [data-game="'+g+'"]').first().click();
 await p.locator('#arcade .pk[data-p="'+g+'-bts"]').first().click();
 await board(p).locator('.sc-film iframe').waitFor();
 const n=+(await board(p).locator('.bar .count').innerText()).split('/').at(-1).trim();assert.ok(n>=2);
 return n;
}
test('#3376 추억 역주행: 마지막 영상이 막혀도 선택하지 않은 빠진 순간을 만들지 않는다',opts,async t=>{
 const {d,p}=await setup(t),n=await startPack(d,'past');
 for(let i=1;i<n-1;i++){await sameCount(p,i,n);await board(p).locator('.answers .main').click()}
 await sameCount(p,n-1,n);
 await p.evaluate(()=>{window.__yt.fail=true;window.__yt.failCode=150});
 await board(p).locator('.answers .main').click();
 await board(p).locator('.pkMissed').waitFor();
 await p.evaluate(()=>{window.__yt.fail=false});
 await wait(p,()=>location.pathname==='/v51/result'&&!Arcade.on&&!!TreePage.tree?.play);
 const play=await p.evaluate(()=>TreePage.tree.play);
 assert.equal(play.id,'past');
 assert.equal(play.turns.length,n-1,'보지 못한 마지막 장면에 이용자 선택을 만들지 않는다');
 assert.equal(play.turns.some(x=>x.at===n-1),false);
 assert.deepEqual(d.errors,[]);
});
test('#3376 추억 역주행: 재생할 수 있는 내 영상이 없으면 공식 영상으로 바꾸지 않는다',opts,async t=>{
 const {d,p}=await setup(t,1366);await d.go('/v51/play?lab=1');await wait(p,()=>!!Store.nick);
 const key=await p.evaluate(()=>account.save({name:'막힌 내 영상',kind:'play',skin:'love',moments:[{momentKey:'badplay001',id:'relayA00001',start:1,hit:2,end:6,whole:false,out:true,note:'막힌 영상',memo:'',shape:'',vertical:false,videoTitle:'2024 시험 영상'}],play:{id:'past',name:'추억 역주행',version:1,mode:'solo',turns:[],score:0,result:'시험 결과',big:null,custom:true,made:true}}).then(x=>x.key));
 await d.go('/v51/tree?t='+key);await wait(p,()=>TreePage.tree?.play?.id==='past');
 assert.equal(await p.evaluate(()=>TreePage.tree.moments.every(m=>m.out||m.kind&&m.kind!=='youtube')),true,'준비한 자료는 재생할 수 없다');
 await p.locator('#treeAgain').click();await wait(p,()=>Arcade.on||!!document.getElementById('toast')?.textContent);
 assert.equal(await p.evaluate(()=>Arcade.on),false,'내 자료가 없을 때 공식 장면을 내 것처럼 열지 않는다');
 assert.match(await p.locator('#toast').innerText(),/순간|영상/);
 assert.deepEqual(d.errors,[]);
});
test('#3376 어디까지 버텨: 막힌 영상을 지나고 중간에 나가면 재생기가 남지 않는다',opts,async t=>{
 const {d,p}=await setup(t,390),n=await startPack(d,'laugh');
 await sameCount(p,1,n);await p.evaluate(()=>{window.__yt.fail=true;window.__yt.failCode=101});
 await board(p).getByRole('button',{name:'참았다',exact:true}).click();
 await board(p).locator('.pkMissed').waitFor();await p.evaluate(()=>{window.__yt.fail=false});
 await wait(p,n=>document.getElementById('arcade').shadowRoot.querySelector('.bar .count')?.textContent==='3 / '+n,n);
 await board(p).locator('.answers .main').waitFor();await p.locator('#arcade .exit').click();await wait(p,()=>!Arcade.on);
 assert.equal(await p.evaluate(()=>window.__yt.players.filter(x=>!x.destroyed).length),0);
 assert.deepEqual(d.errors,[]);
});

test('#3376 영상 퀴즈: 재생하지 못한 문제를 건너가며 중간에 닫으면 영화가 남지 않는다',opts,async t=>{
 const {d,p}=await setup(t,390),n=await startPack(d,'v');
 await p.evaluate(()=>{const x=window.__yt.players.at(-1);x.opts.events.onError({data:150,target:x})});
 await board(p).locator('.pkMissed').waitFor();
 await wait(p,n=>document.getElementById('arcade').shadowRoot.querySelector('.bar .count')?.textContent.endsWith('2 / '+n),n);
 await p.locator('#arcade .exit').click();await wait(p,()=>!Arcade.on);
 assert.equal(await p.evaluate(()=>window.__yt.players.filter(x=>!x.destroyed).length),0);assert.deepEqual(d.errors,[]);
});
test('#3376 함께 키우는 트리: 재생 실패 직후 직접 다음 장면을 눌러도 앞 장면의 예약이 새 장면을 넘기지 않는다',opts,async t=>{
 const {d,p}=await setup(t,1366);await d.go('/v51/play?lab=1');await wait(p,()=>!!Store.nick&&!!document.querySelector('#plBody [data-game=relay]'));
 await p.locator('#plBody [data-game=relay]').first().click();await board(p).locator('.sc-film iframe').waitFor();await sameCount(p,1,6);
 await p.evaluate(()=>{const x=window.__yt.players.at(-1);x.opts.events.onError({data:101,target:x})});
 await board(p).locator('.sc-film a').waitFor();
 await board(p).locator('.answers .main').click();await sameCount(p,2,6);
 // 새 영상 자체가 끝나서 넘어가는 것을 배제하고 앞 영상의 실패 뒤 예약만 확인한다.
 await p.evaluate(()=>window.__yt.players.at(-1).pauseVideo());await p.waitForTimeout(2600);
 assert.equal(await board(p).locator('.bar .count').innerText(),'2 / 6');
 await p.locator('#arcade .exit').click();await wait(p,()=>!Arcade.on);
 assert.equal(await p.evaluate(()=>window.__yt.players.filter(x=>!x.destroyed).length),0);assert.deepEqual(d.errors,[]);
});
test('#3376 휴대폰에서 심은 놀이를 더보기로 다시 하고 도전을 보낼 수 있다',opts,async t=>{
 const {d,p}=await setup(t,390);await d.go('/v51/play?lab=1');await wait(p,()=>!!Store.nick&&!!document.querySelector('#plBody [data-game=relay]'));
 await p.locator('#plBody [data-game=relay]').first().click();await board(p).locator('.sc-film iframe').waitFor();
 await relayToEnd(p,6);const note='휴대폰에서 이어 담은 순간';await addMoment(p,'relayA00001',note);
 const key=await plant(p,note);await d.go('/v51/tree?t='+key);
 await wait(p,key=>TreePage.tree?.mine&&TreePage.tree.key===key,key);
 assert.equal(await p.locator('#treeAgain').isVisible(),false);
 await p.locator('#pkMore').click();
 const menu=p.locator('#tdMenu[role=menu]');await menu.waitFor();
 const again=menu.getByRole('menuitem',{name:'이 놀이 다시 하기',exact:true}),dare=menu.getByRole('menuitem',{name:'도전 보내기',exact:true});
 assert.equal(await again.count(),1,'숨은 기존 다시 하기 기능이 모바일 더보기에서 보여야 한다');
 assert.equal(await dare.count(),1,'숨은 기존 도전 보내기 기능이 모바일 더보기에서 보여야 한다');
 await again.click();await board(p).locator('.sc-film iframe').waitFor();
 await p.locator('#arcade .exit').click();await wait(p,()=>!Arcade.on);
 await d.go('/v51/tree?t='+key);await wait(p,key=>TreePage.tree?.mine&&TreePage.tree.key===key,key);
 await p.locator('#pkMore').click();await dare.click();await p.locator('#ask[open] #askYes').click();
 await wait(p,()=>window.__clip?.includes('play=1'));
 assert.deepEqual(d.errors,[]);
});
