// #3376 디자인 11판: 러비 목록의 러브트리 친구 — crew51.js 자료로 넣고, 회원이 아님을 배지로 알리며, 서버 회원으로 만들지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, device } from './helpers/v5-server-2840.mjs';
import { launchBrowser, skip } from './helpers/v5-server-2840-browser.mjs';
import { listData, mockLists } from './helpers/v51-lists.mjs';

test('#3376 러비 목록의 러브트리 친구: 11판처럼 목록에 섞여 나오고 노란 배지로 알리며, 팔로우·신고 단추 없이 트리로 간다. 서버에 쓰지 않는다', { skip: REQUIRE ? false : skip, timeout: 150000 }, async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev, tag = width + ': ', writes = [], errors = dev.errors;
    await mockLists(dev.ctx, listData({ trees: 20 }));
    p.on('request', (r) => { if (r.method() !== 'GET') writes.push(r.method() + ' ' + new URL(r.url()).pathname); });
    await dev.go('/v51/lovees'); await p.locator('#lvBody .lvOne').first().waitFor({ timeout: 20000 });
    // 검색으로 친구 카드 하나: 이름·배지·트리 수·네 컷·트리로 가는 길
    await p.locator('#lvWords').fill('모니의 라디오');
    await p.locator('#lvBody .lvOne .crewOn').waitFor({ timeout: 20000 });
    const card = await p.evaluate(() => {
      const c = document.querySelector('#lvBody .lvOne'), b = c.querySelector('.crewOn'), n = c.querySelector('.lvName'), s = getComputedStyle(b), strip = c.querySelector('.lvStrip');
      return { cards: document.querySelectorAll('#lvBody .lvOne').length, name: n.childNodes[0].textContent, badge: b.textContent, bg: s.backgroundColor, color: s.color, follow: c.querySelectorAll('.cardFollow').length, dots: c.querySelectorAll('.lvDots').length, strip: !!strip && !c.querySelector('.loveeCovers'), shots: [...c.querySelectorAll('.lvStrip button')].length, info: c.querySelector('p')?.textContent || '', wide: document.documentElement.scrollWidth > innerWidth };
    });
    assert.deepEqual(card, { cards: 1, name: '모니의 라디오', badge: '러브트리 친구', bg: 'rgb(255, 224, 77)', color: 'rgb(58, 44, 0)', follow: 0, dots: 0, strip: true, shots: 4, info: '트리 320', wide: false }, tag + '친구 카드 모양');
    // 38명 모두 목록에 있다(쪽을 이어 펼친다)
    await p.locator('#lvWords').fill('');
    for (let i = 0; i < 12; i++) { const more = p.locator('#lvBody .brMore'); if (!(await more.count()) || await more.isHidden()) break; await more.click(); await p.waitForTimeout(60); }
    const all = await p.evaluate(() => ({ crew: [...document.querySelectorAll('#lvBody .lvOne')].filter((c) => c.querySelector('.crewOn')).map((c) => c.querySelector('.lvName').childNodes[0].textContent), badges: document.querySelectorAll('#lvBody .crewOn').length, noFollow: [...document.querySelectorAll('#lvBody .lvOne')].filter((c) => c.querySelector('.crewOn')).every((c) => !c.querySelector('.cardFollow') && !c.querySelector('.lvDots')), like: [...document.querySelectorAll('#lvBody .lvOne')].filter((c) => c.querySelector('.crewOn')).every((c) => !c.querySelector('p button')), wide: document.documentElement.scrollWidth > innerWidth }));
    const crew = await p.evaluate(async () => { const list = await (await import('/v51/crew51.js')).load(); return [...new Set(list.map((t) => t.crew))]; });
    assert.equal(crew.length, 38, tag + 'crew51 친구 38명');
    assert.deepEqual([...all.crew].sort(), [...crew].sort(), tag + '러브트리 친구가 모두 러비 목록에 있다');
    assert.deepEqual([all.badges, all.noFollow, all.like, all.wide], [38, true, true, false], tag + '모두 배지가 있고 팔로우·신고 단추가 없으며 넘침이 없다');
    // 친구 카드의 장면은 친구 트리(/tree?g=s번호)로 간다
    if (width === 1366) {
      await p.locator('#lvWords').fill('모니의 라디오'); await p.locator('#lvBody .lvOne .crewOn').waitFor();
      await p.locator('#lvBody .lvOne .lvStrip button').first().click();
      await p.waitForURL(/\/v51\/tree\?g=s\d{4,}/, { timeout: 20000 });
    }
    // 친구는 회원이 아니다: 서버에 쓰지 않았고, 회원 목록 응답에도 없다
    assert.deepEqual(writes, [], tag + '서버에 회원으로 만들지 않는다');
    assert.deepEqual(errors, [], tag + '브라우저 오류 0');
    await dev.ctx.close();
  }
  // 영어 화면에서는 새 한글 글이 나오지 않는다(친구 없음)
  { const dev = await device(browser, server.origin, { width: 1366 }); await mockLists(dev.ctx, listData({ trees: 20 }));
    await dev.go('/v51/lovees?lang=en'); await dev.p.locator('#lvBody .lvOne').first().waitFor({ timeout: 20000 }); await dev.p.waitForTimeout(500);
    assert.equal(await dev.p.locator('#lvBody .crewOn').count(), 0, '다른 말 화면에는 러브트리 친구가 없다'); assert.deepEqual(dev.errors, []); await dev.ctx.close(); }
});
