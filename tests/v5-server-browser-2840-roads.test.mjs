// #3376 화면의 뼈대가 바뀐 뒤에도 신고 · 차단 · 이의 신청 · 약관 · 개인정보 · 공지 · 내 자료 · 탈퇴 · 나가기로 가는 길이 모두 화면에서 눌러 닿는지 본다. 바깥으로 나가지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, device, page, saveTree } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';
import { until, mineRow, turnTo } from './helpers/v51-mine.mjs';

const OPT = { skip: REQUIRE ? false : skip, timeout: 150000 };
const up = (p) => until(p, () => typeof Store === 'object' && document.documentElement.classList.contains('up'));
const start = async (t) => { const server = await startV5Server({ root: SITE, realFeed: true }), browser = await launchBrowser(); t.after(async () => { await browser.close(); await server.close(); }); return { server, browser }; };
// 보이고, 화면 안에 있고, 그 자리를 누르면 그것이 눌리는가
const real = async (row, name) => { await row.scrollIntoViewIfNeeded(); assert.deepEqual(await row.evaluate((e) => { const r = e.getBoundingClientRect(), h = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return [r.width >= 44 && r.height >= 43.5, r.left >= 0 && r.right <= innerWidth + .5, h === e || e.contains(h)]; }), [true, true, true], name); return row; };

test('#3376 회원: 사람 단추부터 눌러 신고 · 이의 신청 · 약관 · 공지 · 내 자료 · 탈퇴 · 나가기에 모두 닿는다', OPT, async (t) => {
  const { server, browser } = await start(t), b = await device(browser, server.origin, { width: 390, as: 'subject-b' });
  await b.go('/v51/'); await up(b.p); await server.publish({ subjectId: 'subject-b', treeId: await saveTree(b, { name: '다른 회원의 트리' }), shareId: 'shareB' + 'B'.repeat(18) });
  for (const [width, height] of [[390, 640], [1366, 900]]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev, tag = width + ' '; await p.setViewportSize({ width, height });
    const home = async () => { await dev.go('/v51/'); await up(p); }, shown = (sel) => p.locator(sel).waitFor({ timeout: 10000 });
    await home(); assert.equal(await p.evaluate(() => !document.getElementById('door').hidden), true, '홈은 대문');
    // [안전]: 이의 신청 · 안 보기로 한 것 · 차단 · 의견 · 내보내기 · 가져오기 · 탈퇴
    for (const [sel, open] of [['#rtMenuSanction', '#rightsDialog[open]'], ['#rtMenuHides', '#rightsDialog[open]'], ['#mdFeedbackBtn', '#myFeedback[open]'], ['#mdImport', '#myImport[open]'], ['#mdWithdrawGo', '#myWithdraw[open]'], ['[data-to=blocks]', '#safeBlocks'], ['[data-to=sent]', '#mnSent']]) {
      await home(); await (await real(await mineRow(p, sel, 'click'), tag + sel)).click(); await shown(open);
    }
    await home(); await real(await mineRow(p, '#mdExport', 'click'), tag + '내보내기');
    // [언어와 안내]: 운영 공지 · 내 글
    for (const sel of ['#opNoticeBtn', '#opMyPostsBtn']) { await home(); await (await real(await mineRow(p, sel, 'click'), tag + sel)).click(); await until(p, () => document.querySelector('#mine .mnBack') && !document.querySelector('#opNoticeBtn')); }
    // 도움말: 공지사항 · 약관과 정책
    await home(); await p.locator('#meGo').click(); await (await real(await turnTo(p, '[data-to=help]'), tag + '도움말')).click(); await (await real(await turnTo(p, '[data-to=notice]'), tag + '공지사항')).click(); assert.equal(await p.locator('#mine h2').textContent(), '공지사항');
    await p.locator('#mine .mnBack').click(); await (await real(await turnTo(p, '[data-to=policy]'), tag + '약관과 정책')).click();
    for (const [name, href] of [['이용약관', 'https://auth.padiem.net/terms'], ['개인정보 처리방침', 'https://auth.padiem.net/privacy#lovetree']]) { const a = await real(await turnTo(p, p.locator('#mine a', { hasText: name })), tag + name); assert.equal(await a.getAttribute('href'), href); }
    // 대문 맨 아래의 약관 · 개인정보 · 의견
    await p.locator('#mine .mnX').click(); assert.deepEqual(await p.locator('#myDataFoot :is(a,button)').allTextContents(), ['의견 보내기', '개인정보 처리방침', '이용약관']); for (const row of await p.locator('#myDataFoot :is(a,button)').all()) await real(row, tag + '대문 아래');
    // 신고와 차단: 다른 회원의 순간 카드 모서리의 점
    await dev.go('/v51/moments'); await up(p); await p.locator('#mmChips [data-k=new]').click(); const dot = p.locator('#mmGrid .mmCell .sfSpot').first(); await p.locator('#mmGrid .mmCell').first().waitFor({ timeout: 20000 }); for (let i = 0; i < 40 && !await dot.count(); i += 1) { await p.evaluate(() => { const e = document.getElementById('moments'); e.scrollTop = e.scrollHeight; }); await p.waitForTimeout(100); } await dot.scrollIntoViewIfNeeded(); await dot.click(); await shown('#safe[open]'); assert.match(await p.locator('#safe').innerText(), /신고[\s\S]*차단/);
    // 나가기: 이 기기의 회원 것이 비고 손님의 대문이 된다
    await home(); await p.evaluate(() => { localStorage.setItem('lt72.seen.' + Store.nick, JSON.stringify([['clip', 1]])); localStorage.setItem('lt72.recent.' + Store.nick, JSON.stringify([{ tree: 't', at: 1 }])); }); await p.locator('#meGo').click(); await (await real(await turnTo(p, p.locator('#mine .mnLi', { hasText: '나가기' })), tag + '나가기')).click();
    await until(p, () => !Store.nick && document.documentElement.classList.contains('up') && !document.getElementById('door').hidden); assert.equal(await p.evaluate(() => Object.keys(localStorage).some((k) => /^lt72\.(seen|recent)\./.test(k))), false, '본 것은 남지 않는다');
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('#3376 손님: 대문에서 약관 · 개인정보 · 의견과 로그인에 닿는다', OPT, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [390, 1366]) {
    const g = await page(browser, server.origin, { width }), { p } = g; await g.go('/v51/'); await up(p);
    assert.deepEqual(await p.locator('#myDataFoot :is(a,button)').allTextContents(), ['의견 보내기', '개인정보 처리방침', '이용약관']); for (const row of await p.locator('#myDataFoot :is(a,button)').all()) await real(row, width + ' 대문 아래');
    await p.locator('#homeLogin').click(); await p.locator('#join[open]').waitFor(); assert.deepEqual(g.errors, []); await g.ctx.close();
  }
});
