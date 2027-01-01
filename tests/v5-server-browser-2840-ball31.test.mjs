// 11판의 휴대폰 가장자리 친구: 옆으로 비킬 때도 영상·단추를 가리지 않고 누름 칸을 남긴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { opts, start, until } from './helpers/v51-vip.mjs';
import { page } from './helpers/v5-server-2840.mjs';

test('좁은 화면에서 친구가 반쯤 숨어도 44px 누름 칸을 남기고 빈 자리가 되면 다시 나온다', opts(90000), async t => {
  const { browser, origin } = await start(t);
  const a = await page(browser, origin, { width:390, height:844 }); t.after(()=>a.ctx.close());
  await a.ctx.addInitScript(()=>{localStorage.setItem('lt72.calm','1');localStorage.setItem('lt72.how.all','1');localStorage.setItem('lt72.brandHintSeen','1');localStorage.setItem('lt72.tip.ball','1')});
  const p=a.p; await a.go('/v51/');
  await until(p,()=>!!window.Limo51&&!!document.querySelector('#limoBall:not([hidden])')?.getClientRects().length);
  await p.evaluate(()=>{
    const layer=document.createElement('div');layer.id='ballFixture';layer.style.cssText='position:fixed;inset:0;z-index:44;background:white;';document.body.append(layer);
    Limo51.settle();
    const b=document.querySelector('#limoBall'),r=b.getBoundingClientRect(),text=document.createElement('b');text.id='ballWords';text.textContent='빈자리 아님';text.style.cssText='position:fixed;left:'+Math.max(0,r.left+2)+'px;top:'+r.top+'px;width:18px;font-size:12px;';layer.append(text);
    Limo51.settle();
  });
  await until(p,()=>document.querySelector('#limoBall.peek9:not([hidden])')?.getClientRects().length);
  const peek=await p.evaluate(()=>{const r=document.querySelector('#limoBall').getBoundingClientRect();return {width:Math.min(innerWidth,r.right)-Math.max(0,r.left),height:r.height,calm:Motion.calm}});
  assert.ok(peek.width>=43.6&&peek.height>=43.6,JSON.stringify(peek)); assert.equal(peek.calm,true);
  await p.evaluate(()=>{document.getElementById('ballWords').remove();Limo51.settle()});
  await until(p,()=>!!document.querySelector('#limoBall:not(.peek9):not([hidden])')?.getClientRects().length);
  assert.deepEqual(a.errors,[]);
});

test('거닐 때 재생기와 누르는 단추를 피하고, 움직임을 끄면 멈춘다', opts(90000), async t=>{
  const {browser,origin}=await start(t);const a=await page(browser,origin,{width:390,height:844});t.after(()=>a.ctx.close());
  await a.ctx.addInitScript(()=>{localStorage.setItem('lt72.calm','0');localStorage.setItem('lt72.how.all','1');localStorage.setItem('lt72.brandHintSeen','1');localStorage.setItem('lt72.tip.ball','1')});
  const p=a.p;await a.go('/v51/');await until(p,()=>!!window.Limo51&&!!document.querySelector('#limoBall:not([hidden])')?.getClientRects().length);
  await p.evaluate(()=>{
    // 정상 속도와 느린 기기 상태를 시험이 직접 나눈다. 실제 시험 기계의 순간 부하에 따라 거닐기 검사가 바뀌지 않게 한다.
    const root=document.documentElement,normal=()=>{if(root.hasAttribute('data-slow'))root.removeAttribute('data-slow')};normal();window.ballNormal=new MutationObserver(normal);ballNormal.observe(root,{attributeFilter:['data-slow']});
    const l=document.createElement('div');l.id='ballFixture';l.style.cssText='position:fixed;inset:0;z-index:44;background:white;';document.body.append(l);
    const f=document.createElement('iframe');f.id='ballFilm';f.style.cssText='position:fixed;left:0;top:100px;width:180px;height:220px;border:0';l.append(f);
    const b=document.createElement('button');b.id='ballButton';b.textContent='단추';b.style.cssText='position:fixed;left:0;top:350px;width:80px;height:44px';l.append(b);
    Limo51.settle();
    const ball=document.querySelector('#limoBall'),r=ball.getBoundingClientRect();window.ballStart=[ball.offsetLeft,ball.offsetTop];window.ballHits=[];window.ballSample=setInterval(()=>{if(ball.hidden||!ball.getClientRects().length)return;const c=ball.getBoundingClientRect();for(const x of [f,b]){const y=x.getBoundingClientRect();if(c.left<y.right&&c.right>y.left&&c.top<y.bottom&&c.bottom>y.top)ballHits.push(x.id)}},35);
  });
  await p.waitForFunction(()=>{const b=document.querySelector('#limoBall');return Math.abs(b.offsetLeft-ballStart[0])+Math.abs(b.offsetTop-ballStart[1])>10},null,{timeout:23000});
  await p.evaluate(()=>Motion.set(true));
  const spot=await p.evaluate(()=>{const b=document.querySelector('#limoBall');return [b.offsetLeft,b.offsetTop]});
  await p.waitForTimeout(9600);
  assert.deepEqual(await p.evaluate(()=>{clearInterval(ballSample);return ballHits}),[],'움직이는 동안 재생기와 단추가 겹치지 않음');
  assert.deepEqual(await p.evaluate(()=>{const b=document.querySelector('#limoBall');return [b.offsetLeft,b.offsetTop]}),spot,'설정에서 움직임을 끈 뒤 거닐지 않음');
  await p.evaluate(()=>{ballNormal.disconnect();document.documentElement.dataset.slow='1';Motion.set(false);Limo51.settle()});
  const slow=await p.evaluate(()=>{const b=document.querySelector('#limoBall');return [b.offsetLeft,b.offsetTop]});
  await p.waitForTimeout(9600);
  assert.deepEqual(await p.evaluate(()=>{const b=document.querySelector('#limoBall');return [b.offsetLeft,b.offsetTop]}),slow,'느린 기기는 움직임을 켜도 거닐지 않음');
  assert.deepEqual(a.errors,[]);
});
test('넓은 화면에서 작은 누름 칸이 친구의 자리에 들어오면 비키고 없어지면 돌아온다', opts(60000), async t=>{
  const {browser,origin}=await start(t);const a=await page(browser,origin,{width:1366});t.after(()=>a.ctx.close());
  await a.ctx.addInitScript(()=>{localStorage.setItem('lt72.calm','1');localStorage.setItem('lt72.tip.ball','1')});
  const p=a.p;await a.go('/v51/');await until(p,()=>!!window.Limo51&&!!document.querySelector('#limoBall:not([hidden])')?.getClientRects().length);
  const initial=await p.locator('#limoBall').boundingBox();
  await p.evaluate(()=>{const r=document.querySelector('#limoBall').getBoundingClientRect(),b=document.createElement('button');b.id='ballDesktopControl';b.textContent='누름';b.style.cssText='position:fixed;left:'+(r.left+10)+'px;top:'+(r.top+10)+'px;width:44px;height:44px;z-index:44';document.body.append(b);Limo51.settle()});
  const next=await p.locator('#limoBall').boundingBox(), ctl=await p.locator('#ballDesktopControl').boundingBox();
  assert.ok(next,'작은 단추가 생겨도 공은 그대로 보인다'); assert.equal(next.x,initial.x);
  assert.ok(next.y<initial.y&&initial.y-next.y<=96,'같은 가장자리 가까운 빈 높이');
  assert.ok(next.y+next.height<=ctl.y||next.y>=ctl.y+ctl.height,'단추를 덮지 않는다');
  await p.evaluate(()=>{document.getElementById('ballDesktopControl').remove();Limo51.settle()});
  assert.deepEqual(await p.locator('#limoBall').boundingBox(),initial);
  // 그 가장자리에 빈 높이가 전혀 없으면 11판의 원래 자리, 재생기 위에서는 숨는다.
  await p.evaluate(()=>{const b=document.createElement('button');b.id='ballDesktopWall';b.style.cssText='position:fixed;right:0;top:0;width:80px;height:100vh;z-index:44';document.body.append(b);Limo51.settle()});
  assert.deepEqual(await p.locator('#limoBall').boundingBox(),initial,'가까운 빈 높이가 없을 때 원래 자리');
  await p.evaluate(()=>{const f=document.createElement('iframe');f.id='ballDesktopFilm';f.style.cssText='position:fixed;left:calc(100vw - 250px);top:calc(100vh - 250px);width:250px;height:250px;border:0;z-index:44';document.body.append(f);Limo51.settle()});
  const film=await p.locator('#ballDesktopFilm').boundingBox();assert.ok(film.x<initial.x+initial.width&&film.x+film.width>initial.x&&film.y<initial.y+initial.height&&film.y+film.height>initial.y,'재생기가 원래 자리를 덮는다');
  await until(p,()=>!document.querySelector('#limoBall').getClientRects().length);
  await p.evaluate(()=>{document.getElementById('ballDesktopWall').remove();document.getElementById('ballDesktopFilm').remove();Limo51.settle()});
  assert.deepEqual(await p.locator('#limoBall').boundingBox(),initial);
  assert.deepEqual(a.errors,[]);
});