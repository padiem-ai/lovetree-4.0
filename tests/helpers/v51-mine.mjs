// 내 메뉴(11판)에서 줄을 찾아가는 시험 도움. 설정은 갈래 열하나를 먼저 고르고, 길면 [다음]으로 장을 넘긴다.
export const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 15000 });
// 갈래: screen open play pal memo record near land news safe lang
const WHERE = [[/to41|data-ver|installApp|mnAgain|opNotice|opMyPosts|opHandle|opProfile|to=lang/, 'lang'], [/rtMenu|mdFeedback|mdExport|mdImport|mdWithdraw|to=blocks|to=sent/, 'safe']];
// 늦게 온 줄이 생기면 다음 그림에서 장을 다시 나눈다. 다 나뉜 뒤에 본다
const still = (p) => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
// 지금 열린 화면에서 sel 이 있는 장까지 넘긴다. 돌려주는 것은 그 줄이다
export async function turnTo(p, sel) {
  const row = typeof sel === 'string' ? p.locator('#mine ' + sel).first() : sel.first(); await row.waitFor({ state: 'attached' }); await still(p);
  for (let i = 0; i < 12 && !await row.isVisible(); i += 1) { const next = p.locator('#mine .mnFoot .mnNext'), prev = p.locator('#mine .mnFoot .mnPrev'); if (await next.isVisible()) await next.click(); else { for (let k = 0; k < 12 && await p.locator('#mine .mnDots [aria-pressed=true]').evaluate((b) => !!b.previousElementSibling); k += 1) await prev.click(); if (await row.isVisible()) break; } }
  return row;
}
// 내 메뉴 → 설정 → 갈래. how 가 'click' 이면 머리줄의 사람 단추부터 누른다
export async function setAt(p, k, how = '') {
  if (!await p.locator('#mine[open]').count()) { if (how === 'click') await p.locator('#meGo').click(); else await p.evaluate(() => Mine.open()); }
  await p.locator('#mine[open]').waitFor(); const back = p.locator('#mine .mnBack');
  for (let i = 0; i < 3 && await back.count(); i += 1) await back.click();
  await (await turnTo(p, '[data-to=set]')).click(); await (await turnTo(p, '[data-set=' + k + ']')).click(); await until(p, () => !document.querySelector('#mine .mnLate'));
}
// 설정 안의 줄까지 간다
export async function mineRow(p, sel, how = '') { const k = WHERE.find(([re]) => re.test(sel))?.[1]; await setAt(p, k, how); return turnTo(p, sel); }
// 전의 회원 홈(11판부터 홈은 대문이다): 화면에서는 부르지 않고 코드만 남아 있다. 그 줄들이 그대로 도는지 볼 때 직접 그린다
export const oldHome = (p) => p.evaluate(() => { const d = document.getElementById('door'); Door.drop(); d.hidden = true; d.classList.remove('front'); document.getElementById('flow').hidden = false; return Home.draw(); });
// 순간과 트리에 함께 나오는 러브트리 추천을 빼고, 시험이 심은 것만 보이게 한다. 화면을 열기 전에 부른다
export const noShelf = (p) => p.route(/\/v51\/(_[0-9a-f]{8}\.)?flow11\.js/, async (r) => { const res = await r.fetch(), body = (await res.text()).replace('SITE.trees.map(', '[].map(').replace('...crew,', ''); await r.fulfill({ response: res, body }); });
