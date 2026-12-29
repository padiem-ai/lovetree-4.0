// #3376 다가가기의 창 셋(티켓 · 요청 · 직캠 올리기): 열려 있는 동안 탭 키는 창 안을 돌고, 닫으면 연 단추로 돌아간다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { opts, until, start, visitor, sit } from './helpers/v51-vip.mjs';

const inside = (p, box) => p.evaluate((box) => !!document.activeElement.closest(box), box);
// 앞으로도 뒤로도 모든 칸을 한 바퀴 넘게 돌아 본다
const round = async (p, box, least) => {
  for (const key of ['Tab', 'Shift+Tab']) {
    const seen = new Set();
    for (let i = 0; i < 14; i++) { await p.keyboard.press(key); assert.equal(await inside(p, box), true, box + ' ' + key + ' ' + i); seen.add(await p.evaluate(() => { const a = document.activeElement; a.dataset.n9 ??= String(window.n9 = (window.n9 || 0) + 1); return a.dataset.n9; })); }
    assert.ok(seen.size >= least, box + ': 누를 수 있는 것을 모두 돈다 ' + seen.size);
  }
  // 초점이 아무 데도 없어도(빈 곳을 눌렀을 때) 창 안에서 시작한다
  await p.evaluate(() => document.activeElement.blur()); await p.keyboard.press('Tab'); assert.equal(await inside(p, box), true, box + ' 빈 곳에서');
};
const home = (p, sel, why) => until(p, (sel) => document.activeElement?.matches(sel), sel).catch(async () => assert.fail(why + ': ' + await p.evaluate(() => document.activeElement?.outerHTML.slice(0, 120))));

// 끊은 티켓은 계정에 남아 다음에는 티켓 창이 뜨지 않는다. 그래서 폭마다 새 서버로 나눈다
for (const width of [1366, 390]) test('#3376 창이 열려 있는 동안 자판 초점이 창 안에 머물고, 닫으면 연 단추로 돌아간다 ' + width, opts(200000), async (t) => {
  const { browser, origin } = await start(t);
  const { ctx, p, errors } = await visitor(browser, origin, { as: 'subject-a', width, height: width < 700 ? 844 : 900 });
  const ask = p.locator('#askB'); await ask.waitFor();    const card = p.locator('#tkList .tk:visible').first(); await card.evaluate((e) => { e.id = 'card9'; });
  for (const shut of ['Escape', 'back']) {
    await card.focus(); await p.keyboard.press('Enter'); await p.locator('.tkHold').waitFor(); await round(p, '.tkHold', 6);
    if (shut === 'back') await p.locator('.tkHold .hBack').click(); else await p.keyboard.press(shut);
    await p.locator('.tkHold').waitFor({ state: 'detached' }); await home(p, '#card9', '티켓 ' + shut);
  }
  for (const shut of ['Escape', 'x', 'out', 'sent']) {
    await ask.focus(); await p.keyboard.press('Enter'); await p.locator('.ask9').waitFor(); await round(p, '.ask9', 3);
    if (shut === 'x') await p.locator('.ask9 .x9').click(); else if (shut === 'out') await p.locator('.ask9').click({ position: { x: 3, y: 3 } });
    else if (shut === 'sent') { await p.locator('.ask9 input').fill('봄 공연'); await p.keyboard.press('Enter'); await p.locator('.ask9 input').waitFor({ state: 'detached' }); await round(p, '.ask9', 1); await p.locator('.ask9 .big').click(); } else await p.keyboard.press(shut);
    await p.locator('.ask9').waitFor({ state: 'detached' }); await home(p, '#askB', '요청 ' + shut);
  }
  // 골라 담기: 같은 틀의 창. 다 담고 나면 [담기]가 꺼지므로 그 옆의 단추로 간다
  const gather = async () => { await p.locator('#gatherBar .go').focus(); await p.keyboard.press('Enter'); await p.locator('.ask9 input').waitFor(); await round(p, '.ask9', 3); };
  await p.locator('#gatherB').click(); await card.click(); assert.equal(await p.locator('.tkHold').count(), 0);
  for (const shut of ['Escape', 'x']) { await gather(); if (shut === 'x') await p.locator('.ask9 .x9').click(); else await p.keyboard.press(shut); await p.locator('.ask9').waitFor({ state: 'detached' }); await home(p, '#gatherBar .go', '골라 담기 ' + shut); }
  await gather(); await p.locator('.ask9 .big').first().click(); await p.locator('.ask9 a.big').waitFor(); await round(p, '.ask9', 3); await p.locator('.ask9 button:not(.x9)').click(); await home(p, '#gatherBar .all', '골라 담기 다 담음');
  await p.locator('#gatherBar .gx9').click(); await home(p, '#gatherB', '골라 담기 끝'); await ask.focus();
  // 닫힌 뒤에는 탭 키가 전처럼 다음 단추로 간다
  await p.keyboard.press('Shift+Tab'); assert.equal(await p.evaluate(() => document.activeElement.id === 'askB'), false);
  await sit(p); await p.locator('#seat .vx').click(); await until(p, () => vip.s.state === 'hall' && !vip.s.busy);
  for (const shut of ['Escape', 'pNo']) {
    await p.locator('#addMy').focus(); await p.keyboard.press('Enter'); await until(p, () => document.activeElement.id === 'pUrl'); await round(p, '#paste', 4);
    if (shut === 'pNo') await p.locator('#pNo').click(); else { await p.locator('#pUrl').focus(); await p.keyboard.press(shut); }
    await until(p, () => !document.getElementById('paste').classList.contains('on')); await home(p, '#addMy', '직캠 ' + shut); assert.equal(await p.evaluate(() => vip.s.state), 'hall');
  }
  assert.deepEqual(errors, []); await ctx.close();
});
