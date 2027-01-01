// #3376 순간과 놀이 목록에서 큰 카드 위로 반쯤 비켜 앉는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { opts, start, until } from './helpers/v51-vip.mjs';
import { device } from './helpers/v5-server-2840.mjs';
const overlaps=(a,b)=>a.x<b.x+b.width&&a.x+a.width>b.x&&a.y<b.y+b.height&&a.y+a.height>b.y;
for(const path of ['/moments','/play'])test('390 '+path+' 큰 카드는 가장자리에 숨고 작은 단추는 비킨다',opts(60000),async t=>{
 const {browser,origin}=await start(t),a=await device(browser,origin,{width:390});t.after(()=>a.ctx.close());
 await a.ctx.addInitScript(()=>{localStorage.setItem('lt72.calm','1');localStorage.setItem('lt72.tip.ball','1');localStorage.setItem('lt72.how.all','1')});
 const p=a.p;await a.go('/v51'+path);await until(p,()=>!!window.Limo51&&document.documentElement.classList.contains('up'));
 await p.evaluate(()=>{const l=document.createElement('div');l.id='ballFixture';l.style.cssText='position:fixed;inset:0;z-index:44;background:white;';document.body.append(l);const c=document.createElement('button');c.id='largeCard';c.style.cssText='position:fixed;right:0;top:0;bottom:0;width:140px';l.append(c);Limo51.settle()});
 const b=p.locator('#limoBall'),state=async()=>({r:await b.boundingBox(),peek:await b.evaluate(e=>e.classList.contains('peek9'))});
 assert.equal(await p.evaluate(()=>LT.here().split('?')[0]),path);await until(p,()=>!!document.querySelector('#limoBall.peek9:not([hidden])')?.getClientRects().length);
 const first=await state();assert.ok(first.peek&&first.r.width>=44&&first.r.height>=44);assert.ok(overlaps(first.r,await p.locator('#largeCard').boundingBox()),'큰 카드 가장자리에서만 반쯤 숨는다');
 await p.evaluate(()=>{const r=document.getElementById('limoBall').getBoundingClientRect(),c=document.createElement('button');c.id='smallControl';c.style.cssText='position:fixed;right:0;top:'+r.top+'px;width:44px;height:44px';document.getElementById('ballFixture').append(c);Limo51.settle()});
 const next=await state();assert.ok(next.peek&&next.r&&next.r.x===first.r.x&&Math.abs(next.r.y-first.r.y)<=96);assert.ok(!overlaps(next.r,await p.locator('#smallControl').boundingBox()),'작은 단추를 피한다');
 await p.evaluate(()=>{const f=document.createElement('iframe');f.id='film';f.style.cssText='position:fixed;inset:0;width:100vw;height:100vh;border:0';document.getElementById('ballFixture').append(f);Limo51.settle()});
 await until(p,()=>!document.querySelector('#limoBall').getClientRects().length);
 assert.deepEqual(a.errors,[]);
});
