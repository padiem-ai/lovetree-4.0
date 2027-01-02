import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {device,page,startV5Server,SITE} from './helpers/v5-server-2840.mjs';
import {opts,until,one} from './helpers/v51-pocket.mjs';
import {launchBrowser} from './helpers/v5-server-2840-browser.mjs';
const read=async f=>JSON.parse(await readFile(new URL('../public/v51/music12/'+f,import.meta.url)));
const fileFor=(k,f)=>String(f).includes('/')?k+'/bundle-'+f.split('/')[0]+'.json':k+'/'+f+'.json';
const begin=async t=>{const server=await startV5Server({root:SITE,realFeed:true}),browser=await launchBrowser();t.after(async()=>{await browser.close();await server.close()});return {server,browser}};
const observe=p=>{const l=[];p.on('request',r=>{const u=new URL(r.url());if(u.pathname.startsWith('/v51/music12/'))l.push(u.pathname.replace('/v51/music12/',''))});return l};
const start=async d=>{await d.go('/v51/moments');await until(d.p,()=>document.querySelectorAll('#mmGrid .mmCell').length>0)};
const musicGroup=p=>p.locator('#mmChips [data-g=song]').click();
const enter=(p,k)=>until(p,k=>TreePage.tree?.workKey===k,k);
const active=async(p,width)=>{await until(p,()=>TreePage.playing&&(window.__yt?.players||[]).some(x=>!x.destroyed&&x.state===1&&x.iframe.getBoundingClientRect().width>=199.5));const f=await one(p,'음악 임시 트리 '+width);console.log('음악 재생기 '+width+': '+JSON.stringify(f))};
const closeStory=async p=>{if(await p.evaluate(()=>history.state?.pk==='story'||history.state?.pk==='film')){await p.goBack();await until(p,()=>!history.state?.pk&&!TreePage.playing)}};
const back=async p=>{await closeStory(p);await p.goBack();await until(p,()=>location.pathname==='/v51/moments'&&!document.getElementById('moments').hidden)};
test('#3376 음악 무대 목록은 선택한 갈래와 해당 가수·멤버·방송만 받고 저장하지 않는다',opts(180000),async t=>{
 const {server,browser}=await begin(t);
 for(const width of [1366,390]){
  const d=await device(browser,server.origin,{width}),{p}=d,requests=observe(p);await start(d);assert.deepEqual(requests,[]);
  const before=(await server.workspace('subject-a'))?.doc?.trees.length||0;
  await musicGroup(p);await p.locator('.music12 .muGrid button[title]').first().waitFor();assert.deepEqual(requests,['stage.json']);
  const first=p.locator('.music12 .muGrid button[title]').first(),name=await first.getAttribute('title'),x=(await read('stage.json')).find(v=>v[0]===name);assert.ok(x);
  await first.click();await enter(p,'stage:'+name);assert.equal(await p.evaluate(()=>TreePage.tree.moments.length),x[1]);assert.deepEqual(requests,['stage.json',fileFor('stage',x[6])]);
  await active(p,width);await closeStory(p);
  assert.equal(await p.evaluate(()=>document.getElementById('treeSend').hidden),false);assert.deepEqual(await p.evaluate(()=>['seeLike','seeTalk','nameGo'].map(k=>document.getElementById(k).hidden)),[true,true,true]);
  await p.evaluate(()=>{navigator.clipboard.writeText=async u=>{window.copied=u};if(typeof navigator.share==='function')navigator.share=async x=>{window.copied=x.url}});await p.locator('#treeSend').click();await until(p,()=>!!window.copied);assert.equal(await p.evaluate(()=>window.copied),p.url());
  await back(p);assert.equal(await p.locator('#mmChips [data-k=stage9]').getAttribute('aria-pressed'),'true');
  await p.goForward();await enter(p,'stage:'+name);const url=p.url();await p.reload();await enter(p,'stage:'+name);assert.equal(p.url(),url);assert.equal(await p.evaluate(()=>TreePage.tree.moments.length),x[1]);
  await back(p);await musicGroup(p);
  await p.getByRole('button',{name:'멤버 직캠',exact:true}).click();await p.locator('.music12 .muBody .rail button[title]').first().waitFor();assert.equal(requests.at(-1),'cam.json');
  const cam=await read('cam.json'),card=p.locator('.music12 .muBody .rail button[title]').first(),title=await card.getAttribute('title'),m=cam.flatMap(([g,ms])=>ms.map(v=>[g,v])).find(([g,v])=>g+' '+v[0]===title);assert.ok(m);await card.click();await enter(p,'cam:'+m[0]+'/'+m[1][0]);assert.equal(requests.at(-1),fileFor('cam',m[1][6]));assert.equal(await p.evaluate(()=>TreePage.tree.moments.length),m[1][1]);
  await back(p);await p.getByRole('button',{name:'방송마다',exact:true}).click();await p.locator('.music12 .muGrid button[title]').first().waitFor();assert.equal(requests.at(-1),'show.json');
  const b=p.locator('.music12 .muGrid button[title]').first(),showTitle=await b.getAttribute('title'),row=(await read('show.json')).find(x=>x[0]===showTitle);assert.ok(row);await b.click();await enter(p,'show:'+row[0]);assert.equal(requests.at(-1),fileFor('show',row[6]));assert.equal(await p.evaluate(()=>TreePage.tree.moments.length),row[1]);
  assert.equal((await server.workspace('subject-a'))?.doc?.trees.length||0,before,'자동 저장 없음');assert.deepEqual(d.errors,[]);await d.ctx.close()
 }
});
test('#3376 실제 년월과 자료 수를 보이고 순위 칩을 빠르게 바꿔도 앞 자료가 섞이지 않는다',opts(180000),async t=>{
 const {server,browser}=await begin(t);
 for(const width of [1366,390]){
  const d=await device(browser,server.origin,{width}),{p}=d,requests=observe(p);await start(d);await musicGroup(p);await p.locator('#mmChips [data-k=song9]').click();
  await p.locator('.music12 .muSongCard>button').first().waitFor();assert.ok(requests.includes('year.json'));assert.ok(!requests.some(x=>x.startsWith('month')||x.startsWith('us')));
  assert.match(await p.locator('.music12 .muSay').innerText(),/1위 횟수/);
  await p.getByRole('button',{name:'우리나라 달마다',exact:true}).click();await until(p,()=>document.querySelector('.music12 .muSay')?.textContent.includes('그 달'));await p.locator('.music12 .muSongCard').first().waitFor();assert.ok(requests.includes('month.json'));assert.ok(!requests.some(x=>x.startsWith('us')));
  await p.getByRole('button',{name:'빌보드 연말 순위',exact:true}).click();await p.locator('.music12 .muSongCard').first().waitFor();await until(p,()=>document.querySelector('.music12 .muSecond h2')?.textContent.includes('자료'));assert.match(await p.locator('.music12 .muSay').innerText(),/공식 제휴가 아니며/);assert.ok(requests.includes('us.json'));
  const ydata=await read('us.json'),y=Object.keys(ydata).sort().at(-1),card=p.locator('.music12 .muSongCard>button').first();assert.match(await p.locator('.music12 .muSecond h2').innerText(),new RegExp(y+'.*'+ydata[y][0]+'곡'));await card.click();await enter(p,'us:'+y);assert.equal(await p.evaluate(()=>TreePage.tree.moments.length),ydata[y][0]);assert.ok(requests.includes('us/'+y+'.json'));
  await back(p);assert.equal(await p.locator('#mmChips [data-k=song9]').getAttribute('aria-pressed'),'true');
  assert.deepEqual(d.errors,[]);await d.ctx.close()
 }
});
