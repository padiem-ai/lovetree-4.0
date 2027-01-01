// #3376 디자인 11판: 러브트리 친구가 적어 둔 한 줄을 러비 목록에서 그대로 읽는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, device } from './helpers/v5-server-2840.mjs';
import { launchBrowser, skip } from './helpers/v5-server-2840-browser.mjs';
import { listData, mockLists } from './helpers/v51-lists.mjs';

test('11판 러비 목록: 친구 소개 한 줄은 이름과 트리 수 사이에 있고 회원의 글로 만들지 않는다', { skip: REQUIRE ? false : skip, timeout: 90000 }, async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const [width, height] of [[1366, 900], [390, 844]]) {
    const dev = await device(browser, server.origin, { width, height }), { p } = dev;
    await mockLists(dev.ctx, listData({ trees: 20 }));
    await dev.go('/v51/lovees');
    await p.locator('#lvWords').fill('모니의 라디오');
    const card = p.locator('#lvBody .lvOne').filter({ hasText: '모니의 라디오' }).first();
    await card.locator('.crewOn').waitFor({ timeout: 20000 });
    const seen = await card.evaluate((e) => {
      const a=e.querySelector('.lvName'), b=e.querySelector('.lvWord'), c=e.querySelector('p');
      if(!b)return null;
      const r=b.getBoundingClientRect(), s=getComputedStyle(b);
      return { word:b.textContent, x:r.x-e.getBoundingClientRect().x, w:r.width, cardW:e.getBoundingClientRect().width, h:r.height, font:s.fontSize, line:s.lineHeight, below:r.top>a.getBoundingClientRect().bottom, above:r.bottom<c.getBoundingClientRect().top, count:c.textContent, follow:!!e.querySelector('.cardFollow') };
    });
    assert.ok(seen, width+': 디자인의 친구 소개 한 줄이 보인다');
    assert.deepEqual([seen.word, seen.font, seen.line, seen.h, seen.below, seen.above, seen.count, seen.follow], ['늦은 밤, 신청곡 받아요','15px','22.5px',22.5,true,true,'트리 320 · 영탁, 임영웅',false]);
    assert.ok(Math.abs(seen.w-seen.cardW)<1&&Math.abs(seen.x)<1);
    await p.locator('#lvWords').fill('');
    for(let i=0;i<12;i++){const more=p.locator('#lvBody .brMore');if(!(await more.count())||await more.isHidden())break;await more.click();}
    const words=await p.evaluate(async()=>{const d=await fetch('/v51/crew/trees.json').then(r=>r.json()), map=new Map(d.crew.map(([name,,word])=>[name,word]));return [...document.querySelectorAll('#lvBody .lvOne')].map(e=>({name:e.dataset.lovee,crew:!!e.querySelector('.crewOn'),word:e.querySelector('.lvWord')?.textContent||'',want:map.get(e.dataset.lovee)||''}));});
    assert.ok(words.filter(x=>x.crew).length>=38);
    assert.deepEqual(words.filter(x=>x.crew?x.word!==x.want:!!x.word),[]);
    assert.deepEqual(dev.errors,[]); await dev.ctx.close();
  }
});


test('11판 찾기 결과: 유튜브에서 찾기 단추는 48px와 테두리를 유지한다', { skip: REQUIRE ? false : skip, timeout: 90000 }, async (t) => {
  const server = await startV5Server({ root: SITE, realFeed:true }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for(const [width,height] of [[1366,900],[390,844]]) {
    const dev=await device(browser,server.origin,{width,height}), {p}=dev;
    await dev.go('/v51/find'); await p.locator('#findWords').waitFor();
    await p.locator('#findWords').fill('대조용고유검색말');
    const b=p.locator('#brBody .findStart button.line').filter({hasText:'유튜브에서'}).first();
    await p.locator('#brBody .brNone strong').waitFor({timeout:20000});
    await b.waitFor({timeout:20000});
    const got=await p.evaluate(()=>{const e=document.querySelector('#brBody .findStart button.line');const s=getComputedStyle(e),r=e.getBoundingClientRect(),probe=document.createElement('i');probe.style.color='var(--line)';e.append(probe);const expected=getComputedStyle(probe).color;probe.remove();return {border:s.borderTopColor, expected, h:r.height, radius:s.borderRadius, width:s.borderTopWidth};});
    assert.equal(got.border,got.expected,width+': 디자인 테두리 색');
    assert.deepEqual([got.h,got.radius,got.width],[48,'14px','1px']);
    assert.deepEqual(dev.errors,[]); await dev.ctx.close();
  }
});
