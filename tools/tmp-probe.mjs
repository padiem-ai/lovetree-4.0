import {serve} from '../tests/helpers/screen-audit.mjs';
import {chromium} from 'playwright';
const moment=(id,date,extra={})=>({id,parentId:null,title:'순간 '+id,note:'',emotion:'설렘',date,relation:'',links:[],url:'',createdAt:date+'T09:00:00.000Z',...extra});
const trees=[{id:'t1',title:'아이유 기록',subject:'가수',edges:[],moments:[moment('a','2026-10-01',{title:'아이유의 봄'})]}];
const server=await serve({},{port:0});const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true});const ctx=await browser.newContext({viewport:{width:390,height:844}});
await ctx.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"items":[],"shares":[]}'}));
await ctx.route('**/api/workspace**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({revision:1,state:{version:1,trees,prefs:{}},subject:'x',writeSubjectBound:true,savedAt:'2026-11-20T09:00:00.000Z'})}));
const page=await ctx.newPage();
await page.goto(origin+'/v41/?account=1',{waitUntil:'load'});
await page.waitForFunction(()=>!!window.LT41?.trees?.length,null,{timeout:30000});
await page.waitForFunction(()=>document.getElementById('stage-loading')?.hidden===true,null,{timeout:20000});
await page.locator('[data-view="track32-bookshelf.html"]').first().evaluate(b=>b.click());
await page.waitForFunction(()=>{const f=document.querySelector('iframe#view');return !!f&&!f.hidden&&!!f.contentDocument?.querySelector('#shelfMomentSearch');},null,{timeout:30000});
console.log(await page.evaluate(()=>{const d=document.querySelector('#view').contentDocument;const w=document.querySelector('#view').contentWindow;const out=[];
for(const el of d.querySelectorAll('body *')){const r=el.getBoundingClientRect();if(r.right>w.innerWidth+1&&r.width>0)out.push([el.tagName+'.'+(el.className||el.id),Math.round(r.left),Math.round(r.right)]);}
return JSON.stringify({inner:w.innerWidth,scroll:d.documentElement.scrollWidth,bodyScroll:d.body.scrollWidth,off:out.slice(0,8)});}));
await browser.close();await new Promise(d=>server.close(d));
