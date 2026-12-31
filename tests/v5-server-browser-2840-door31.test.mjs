// #3376 대문: 친구 선택과 고정 시연. 실제 AI/회원 데이터에 접근하지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, page, device } from './helpers/v5-server-2840.mjs';
import { launchBrowser, skip } from './helpers/v5-server-2840-browser.mjs';
const OPT={skip:REQUIRE?false:skip,timeout:150000};
test('11판 대문: 숨긴 인물 칸은 열지 않고, 맡기기 칸은 이사하기 다음에 오며 가까이 가야 시연을 받는다',OPT,async t=>{
 const server=await startV5Server({root:SITE}),browser=await launchBrowser();
 t.after(async()=>{await browser.close();await server.close()});
 for(const [width,height,member] of [[1366,900,false],[390,844,false],[360,640,false],[390,844,true]]){
  const g=member?await device(browser,server.origin,{width,height}):await page(browser,server.origin,{width});
  const {p}=g;await p.setViewportSize({width,height});await p.emulateMedia({reducedMotion:'no-preference'});
  await g.ctx.addInitScript(()=>{localStorage.setItem('lt72.brandPin','wave');localStorage.setItem('lt72.guide51','x');});
  const requests=[];p.on('request',r=>{const u=new URL(r.url());requests.push({path:u.pathname,method:r.method(),frame:r.frame()?.url()||''})});
  await g.go('/v51/');await p.waitForFunction(()=>document.documentElement.classList.contains('up')&&!!document.querySelector('#door').shadowRoot?.querySelector('#first button'));
  const order=await p.evaluate(()=>{const r=document.querySelector('#door').shadowRoot;return {parts:[...r.querySelectorAll('main>section')].filter(e=>e.checkVisibility()).map(e=>e.id),dots:[...r.querySelectorAll('#progress button')].filter(e=>!e.hidden).map(e=>e.dataset.go),who:r.querySelector('#who')?.checkVisibility()||false}});
  assert.deepEqual(order.parts,['hello','easy','chan','vip','eye','follow','card','move','friend','trees','moment','plays','styles'],width+': 보이는 11판 차례');
  assert.deepEqual(order.dots,order.parts);assert.equal(order.who,false);
  assert.equal(requests.some(r=>r.path.includes('door-friend')),false,width+': 첫 화면에 친구 시연 파일을 받지 않는다');
  await p.locator('#door #friend').scrollIntoViewIfNeeded();await p.locator('#door #friend [data-crew=wave]').waitFor({timeout:20000});
  const choose=p.locator('#door #friend [data-crew=heart]');await choose.click();
  await p.waitForFunction(()=>document.querySelector('#door').shadowRoot.querySelector('[data-crew=heart]').getAttribute('aria-pressed')==='true');
  assert.equal(await p.locator('#door #friend [data-crew]').count(),7);
  assert.match(await p.locator('#door #friend .oneSay').innerText(),/에이전트 로지/);
  await p.locator('#door #friendShow .tourStage').scrollIntoViewIfNeeded();
  await p.waitForFunction(()=>{const r=document.querySelector('#door').shadowRoot.querySelector('#friendShow').shadowRoot;return !!r?.querySelector('iframe')?.contentDocument?.querySelector('#world')},null,{timeout:20000});
  const iframe=p.locator('#door #friendShow iframe');assert.equal(await iframe.getAttribute('sandbox'),'allow-same-origin');
  await p.waitForFunction(()=>document.querySelector('#door').shadowRoot.querySelector('#friendShow').shadowRoot.querySelector('iframe')?.contentDocument?.querySelector('#log')?.innerText.includes('바빠서 여상이 놓쳤어'),null,{timeout:20000});
  assert.equal(requests.some(r=>r.frame.startsWith('about:srcdoc')&&r.path.startsWith('/api/')),false);
  const bounds=await p.locator('#door #friendShow .tourStage').boundingBox();assert.ok(bounds.width<=width+1&&bounds.width>=300&&bounds.height>=420);
  const save=await p.evaluate(()=>({a:localStorage.getItem('vip1633.agent'),b:localStorage.getItem('vip1633.agentBag')}));assert.deepEqual(save,{a:null,b:null});
  await p.route('**/v51/agent/?*',r=>r.fulfill({body:'agent target',contentType:'text/plain'}));
  await p.locator('#door #agentTry').click();await p.waitForURL(/\/v51\/agent\/\?/);
  assert.equal(new URL(p.url()).pathname,'/v51/agent/');assert.deepEqual(g.errors,[]);await g.ctx.close();
 }
});
