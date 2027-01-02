import test from 'node:test';
import assert from 'node:assert/strict';
import {start, phone, pocketSave, POCKET_MOMENTS, until, opts} from './helpers/v51-pocket.mjs';
import {device} from './helpers/v5-server-2840.mjs';

const route = (p, path) => p.evaluate(path => LT.go(path), path);
const path = p => p.evaluate(() => location.pathname);
const tree = key => '/tree?t='+encodeURIComponent(key);
const opened = (p, key) => until(p, key => TreePage.tree?.key===key && !document.getElementById('treePage').hidden, key);
async function list(p){await route(p,'/space'); await until(p,()=>location.pathname==='/v51/space'&&!document.getElementById('space').hidden)}
async function two(p,a,b){await list(p);await route(p,tree(a));await opened(p,a);await route(p,tree(b));await opened(p,b);}
async function back(p,ui){const was=p.url();if(ui)await p.locator('#treeBack').click();else await p.goBack();await until(p,was=>location.href!==was,was);assert.equal(await path(p),'/v51/space','연속 영상의 바로 전 트리가 아니라 들어온 칸');assert.equal(await p.evaluate(()=>document.querySelectorAll('#treePage iframe,#reel iframe').length),0,'나가면 재생기가 남지 않는다')}
for(const width of [1366,390])test('#3376 연속 트리에서 이전과 브라우저 뒤로는 처음 들어온 칸으로 '+width,opts(120000),async(t)=>{
 const {server,browser}=await start(t),d=width===390?await phone(browser,server):await device(browser,server.origin,{width}),{p}=d;
 await d.go('/v51/');const a=await pocketSave(p,POCKET_MOMENTS(2,{k:'back12a'+width}),'mind','뒤로 첫 트리'),b=await pocketSave(p,POCKET_MOMENTS(2,{k:'back12b'+width}),'mind','뒤로 둘째 트리');
 await two(p,a,b);await back(p,true);
 await two(p,a,b);await p.reload({waitUntil:'load'});await opened(p,b);await back(p,false);
 // 앞 화면을 다시 열어도 예전 트리로 돌아가는 고리가 생기지 않는다.
 await route(p,tree(a));await opened(p,a);
 await p.locator('#treeSend').click();await p.locator('#share').waitFor({state:'visible'});
 await p.goBack();await until(p,()=>!document.getElementById('share').open);assert.equal(await path(p),'/v51/tree','창 하나만 닫힌다');await opened(p,a);
 await back(p,true);assert.deepEqual(d.errors,[]);await d.ctx.close();
});

test('#3376 직접 받은 트리의 이전은 받은 주소를 다시 쌓지 않는다',opts(90000),async(t)=>{
 const {server,browser}=await start(t),owner=await device(browser,server.origin,{width:1366}),p=owner.p;
 await owner.go('/v51/');const key=await pocketSave(p,POCKET_MOMENTS(2,{k:'back12share'}),'mind','공유 이전 시험');const share=await server.publish({subjectId:'subject-a',treeId:key});
 await owner.ctx.close();
 const ctx=await browser.newContext({viewport:{width:390,height:844},locale:'ko-KR',isMobile:true,hasTouch:true,reducedMotion:'reduce'});t.after(()=>ctx.close());const guest=await ctx.newPage();
 await guest.goto(server.origin+'/v51/tree?t='+encodeURIComponent(share.shareId),{waitUntil:'load'});
 await until(guest,()=>!!TreePage.tree&&!document.getElementById('treePage').hidden);const n=await guest.evaluate(()=>history.length);
 await guest.locator('#treeBack').click();await until(guest,()=>location.pathname==='/v51/');
 assert.equal(await guest.evaluate(()=>history.length),n,'앞 화면이 없으면 받은 트리로 되돌아갈 기록을 만들지 않는다');
});

import {both, UP, UPS, sitAt, seated, where} from './helpers/v51-dancelink.mjs';
import {visitor} from './helpers/v51-vip.mjs';
both('#3376 나란히 보기 이전 뒤에는 나란히 보던 주소로 다시 돌아가지 않는다', async(browser,origin,size)=>{
 const {p,ctx,errors}=await visitor(browser,origin,{width:size[0],height:size[1]});try{
 await sitAt(p,UP,UPS,false);const was=await where(p);
 await p.locator('#more').click();await p.locator('#tSplit').click();await p.waitForURL(/\/v51\/vip\/split\//);
 await p.locator('#back').click();await p.waitForURL(/\/v51\/vip\/(?:\?|$)/);await seated(p);
 assert.deepEqual(await where(p),was,'나란히 보기 전 같은 공연과 같은 자리를 보존한다');
 for(let i=0;i<5&&new URL(p.url()).pathname==='/v51/vip/';i++){await p.goBack({waitUntil:'domcontentloaded'});await p.waitForTimeout(300);assert.notEqual(new URL(p.url()).pathname,'/v51/vip/split/','나온 화면이 반복 뒤로에서 다시 나타나지 않는다 '+(i+1));}
 assert.deepEqual(errors,[]);
 }finally{await ctx.close()}
});


import {startV5Server,SITE} from './helpers/v5-server-2840.mjs';
import {launchBrowser} from './helpers/v5-server-2840-browser.mjs';
for(const width of [1366,390])test('#3376 쇼츠의 이전은 처음 들어온 칸과 고른 칩을 되찾는다 '+width,opts(120000),async t=>{
 const server=await startV5Server({root:SITE,realFeed:true}),browser=await launchBrowser();t.after(async()=>{await browser.close();await server.close()});
 const b=await device(browser,server.origin,{as:'subject-b',width});await b.go('/v51/');const bk=await pocketSave(b.p,POCKET_MOMENTS(3,{k:'back12reel-public'}),'mind','공개 시험 순간');
 await server.publish({subjectId:'subject-b',treeId:bk});server.communityRepo.seedShares(await server.shareRepo.list({productId:'lovetree',subjectId:'subject-b',activeOnly:true}));await b.ctx.close();
 const a=await device(browser,server.origin,{width}),p=a.p;await a.go('/v51/');const k=await pocketSave(p,POCKET_MOMENTS(2,{k:'back12reel-mine'}),'mind','내 시험 트리');
 await list(p);await route(p,tree(k));await opened(p,k);await p.evaluate(()=>LT.go('/reel',{range:{kind:'all',fromGrid:true}}));await until(p,()=>!!Reel.now&&!document.getElementById('reel').hidden);
 await p.locator('#rlGrid').click();await until(p,()=>location.pathname!=='/v51/reel');assert.equal(await path(p),'/v51/space','순간 화면도 연속 영상에서 처음 들어온 칸으로 간다');
 if(width===390){
  await route(p,'/moments');const grid=p.locator('#mmGrid .mmCell .mCard');await grid.first().waitFor({state:'visible'});const selected=await p.locator('#mmChips [aria-pressed=true]').getAttribute('data-k');
  await grid.first().click();await until(p,()=>!!Reel.now&&!document.getElementById('reel').hidden);await p.locator('#rlTreeGo').click();await until(p,()=>!!TreePage.tree&&!document.getElementById('treePage').hidden);
  await p.locator('#treeBack').click();await until(p,()=>location.pathname!=='/v51/tree');assert.equal(await path(p),'/v51/moments');assert.equal(await p.locator('#mmChips [aria-pressed=true]').getAttribute('data-k'),selected,'보던 칩이 남는다');
 }
 assert.deepEqual(a.errors,[]);await a.ctx.close();
});
