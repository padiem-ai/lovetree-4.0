// 모양 사용법은 현재 화면 안의 실제 단추를 짚고, 연습 트리에서만 시범을 보인다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { opts } from './helpers/v51-vip.mjs';
import { launchBrowser, fresh } from './helpers/v51-learn-walk.mjs';

const snapshot = p => p.evaluate(async () => {
  const { vis } = await import('/v51/learn/reach.js');
  const L = Learn51, s = L.rows[L.at];
  const n = s && (typeof s.q === 'function' ? s.q() : vis(s.q));
  const spot = document.querySelector('#learn .lnSpot');
  const r = n && (s.rect?.(n) || n.getBoundingClientRect()), x = r && r.left+r.width/2, y = r && r.top+r.height/2;
  let hit = r && document.elementFromPoint(x,y);
  while(hit?.shadowRoot){const z=hit.shadowRoot.elementFromPoint(x,y);if(!z||z===hit)break;hit=z}
  return {at:L.at, say:s?.say, done:!!document.querySelector('#learn .lnEnd'), ready:!!spot&&!spot.classList.contains('out')&&document.querySelector('#learn .lnSay b')?.textContent===s?.say, rect:r&&[r.x,r.y,r.width,r.height], whole:!!r&&r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight, hit:!!n&&(hit===n||n.contains(hit)), target:n?.className, element:hit?.className, control:n?.dataset.k||n?.dataset.date||"", moment:TreePage.at, feel:TreePage.now?.shape};
});
const required = s => /그림책\. 표지|그림책\. 종이|연필을 누르면 종이에 바로 속마음|종이를 누르면 바로 속마음|아홉, LP|다음 판으로 넘기면|날마다 메모지도|느낌을 누르면 길이|가운데로 모아|열둘, 보드|글을 누르면 보드|바탕은 아홉|코르크판|사진을 꽂은 핀|핀을 골라요|카드 모양도|핀에서 다른 핀|실은 색과|감정을 고르면|자리대로 차례|잘못했으면|기억이 안 나면/.test(s);

async function walk(p) {
  const meta=await p.evaluate(async()=>{await import('/v51/learn/learn.js');Learn51.start('shapes',0,true);return Learn51.rows.map(s=>s.say)});
  let last=-1; const results=[];
  for(let count=0;count<meta.length+3;count++){
    await p.waitForFunction(last=>{const b=document.querySelector('#learn');return !!b&&(!!b.querySelector('.lnEnd')||Learn51.at>last&&!b.querySelector('.lnSpot').classList.contains('out')&&b.querySelector('.lnSay b')?.textContent===Learn51.rows[Learn51.at]?.say)},last,{timeout:18000});
    const a=await snapshot(p); if(a.done)break;
    last=a.at; results.push(a);
    if(a.say.startsWith('날마다 메모지도')){
      await p.locator('.calendar .cd[data-date="'+a.control+'"]:visible').click();
      await p.locator('.dayMemo.dmInline[data-date="'+a.control+'"]:visible').waitFor();
      assert.ok(await p.locator('.dayMemo.dmInline .dmOnly:visible').isVisible(),'기존 나만 보는 메모지 줄');
    }
    await p.locator('#learn .lnBar [aria-label="다음"]').click();
  }
  return {results,meta};
}
test('모양 사용법: 휴대폰에서 그림책, 마인드맵, 보드와 마지막 친구를 화면 안에서 짚는다',opts(180000),async t=>{
  const browser=await launchBrowser();t.after(()=>browser.close());
  const a=await fresh({},browser,{width:390,height:844});
  t.after(a.close);
  await a.p.evaluate(()=>localStorage.setItem('lt72.calm','1')); await a.p.reload();
  await a.p.waitForFunction(()=>typeof Store==='object'&&Store.nick==='tester_a'&&document.documentElement.classList.contains('up'));
  const writes=[];a.p.on('request',r=>{const path=new URL(r.url()).pathname;if(r.method()!=='GET'&&(path==='/api/workspace'||path.startsWith('/api/v5/tree-extras')))writes.push(path)});
  const {results,meta}=await walk(a.p);
  const expected=meta.filter(required), actual=results.filter(x=>required(x.say));
  assert.equal(expected.length,20); assert.deepEqual(actual.map(x=>x.say),expected);
  for(const x of actual)assert.ok(x.whole&&x.hit,JSON.stringify(x));
  assert.ok(actual[0].target.includes('scCurl'),'그림책 첫 걸음은 실제 넘기는 종이');
  assert.ok(await a.p.locator('#learn .lnEnd').isVisible());
  await a.p.getByRole('button',{name:'이제 직접 해 볼게요'}).click();
  assert.equal(await a.p.locator('#learn').count(),0);
  await a.p.evaluate(()=>Learn51.start('shapes',Learn51.LESSONS.shapes.steps().findIndex(s=>s.say.startsWith('열둘, 보드')),true));
  await a.p.waitForFunction(()=>!!document.querySelector('#learn .lnSpot:not(.out)')&&document.querySelector('#learn .lnSay b')?.textContent.startsWith('열둘, 보드'));
  const again=await snapshot(a.p);assert.ok(again.whole&&again.hit,JSON.stringify(again));
  await a.p.locator('#learn .lnBar [aria-label="닫기"]').click();
  assert.equal(await a.p.locator('#learn').count(),0);
  // 감정길의 실제 느낌 단추를 누를 때도 같은 기존 선택 시범이 이루어진다.
  await a.p.evaluate(()=>Learn51.start('shapes',Learn51.LESSONS.shapes.steps().findIndex(s=>s.say.startsWith('열다섯, 감정길')),true));
  await a.p.waitForFunction(()=>!!document.querySelector('#learn .lnSpot:not(.out)')&&document.querySelector('#learn .lnSay b')?.textContent.startsWith('열다섯, 감정길'));
  await a.p.locator('#learn .lnBar [aria-label="다음"]').click();
  await a.p.waitForFunction(()=>!!document.querySelector('#learn .lnSpot:not(.out)')&&document.querySelector('#learn .lnSay b')?.textContent.startsWith('느낌을 누르면 길이'));
  const before=await snapshot(a.p);
  await a.p.locator('.pcFeel:visible').click();
  await a.p.waitForFunction(at=>Learn51.at>at&&!document.querySelector('#pkFeelBox'),before.at);
  assert.notEqual(await a.p.evaluate(()=>TreePage.now?.shape),before.feel,'연습 순간의 느낌이 실제 바뀐다');
  await a.p.locator('#learn .lnBar [aria-label="닫기"]').click();
  assert.equal(await a.p.locator('#learn').count(),0);
  assert.deepEqual(writes,[],'연습 순간과 메모지에서 회원 자료 저장 요청 없음');
  assert.deepEqual(a.errors,[]);
});
