import assert from 'node:assert/strict';
import { MOMENTS, auditHitOwners, auditOverlapOwners } from './v5-server-2840.mjs';

export const save51 = (dev, skin, n = 5, name = '5.1 트리') => dev.p.evaluate(async ({ skin, ms, name }) => (await account.save({ name, skin, moments: ms })).key, { skin, name, ms: Array.from({ length: n }, (_, i) => ({ ...MOMENTS[i % 3], momentKey: 'v51-moment-' + String(i + 1).padStart(5, '0'), note: '순간 ' + (i + 1), videoTitle: '영상 ' + (i + 1) })) });
export const open51 = async (dev, key) => {
  await dev.go('/v51/tree?t=' + encodeURIComponent(key));
  await dev.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
  await dev.p.waitForTimeout(250);
};
export const clean51 = async (dev, label, within = '') => {
  const a = await dev.p.evaluate(auditOverlapOwners, { within }), b = await dev.p.evaluate(auditHitOwners, { within });
  assert.deepEqual(a.padSteal.map((x) => x.name), [], label + ': 투명 누름 칸이 이웃을 덮지 않는다');
  assert.deepEqual(a.blocked.map((x) => x.name), [], label + ': 다른 것이 누름을 가로채지 않는다');
  assert.deepEqual(a.unreachable, [], label + ': 모든 단추가 눌린다');
  assert.deepEqual(a.smallFront, [], label + ': 앞에 놓인 단추 누름 칸 44px');
  assert.deepEqual(b.small, [], label + ': 누름 칸 44px 미만 0');
  assert.ok(b.overflowX <= 1, label + ': 가로 넘침 0');
};

// 넓은 화면(761px 이상)의 5.1 트리는 자리가 다르다(#3213 의 32 · 34 · 38). 폭에 맞는 길로 같은 일을 한다.
// 댓글 목록: 좁은 화면은 [댓글] 단추, 넓은 화면은 [댓글] 칸을 한 번 더
export const tapTalk = async (p) => {
  if (await p.locator('#seeTalk').isVisible()) return p.locator('#seeTalk').click();
  const tab = p.locator('#say [data-strip=flow]'), on = await tab.getAttribute('aria-pressed') === 'true';
  await tab.click(); if (!on) await tab.click();
};
// 재생 · 멈춤 단추는 넓은 화면에서 글쇠로 온 사람에게만 보인다
export const tapPlay = async (p) => { const b = p.locator('#seePlay'); if (await b.evaluate((e) => getComputedStyle(e).pointerEvents === 'none')) { await b.focus(); await p.keyboard.press('Enter'); } else await b.click(); };
// 나만 보기 · 모두에게 공개: 넓은 화면은 머리줄의 단추, 휴대폰은 트리 메뉴 ⋯ 안(#3213 의 32-5)
export const tapOpen = async (p) => {
  await p.waitForFunction(() => { const b = document.getElementById('treeOpen'); return !!b && !b.hidden && !!b.textContent && !document.getElementById('treePage').hidden; }, null, { timeout: 20000 });
  if (await p.locator('#treeOpen').isVisible()) return p.locator('#treeOpen').click();
  const name = await p.locator('#treeOpen').textContent(); await p.locator('#treeCare').click(); await p.locator('#care').getByRole('button', { name, exact: true }).click(); await p.locator('#treeRanges').waitFor();
};
// 이야기책: 눕힌 휴대폰은 머리줄의 단추, 휴대폰과 넓은 화면은 트리 메뉴 ⋯ 안
export const tapBook = async (p) => {
  if (await p.locator('#treeBook').isVisible()) return p.locator('#treeBook').click();
  await p.locator('#treeCare').click(); await p.locator('#care .careRow', { hasText: /^이야기책$/ }).click();
};
// 순간 단추 줄의 ⋯ 안에서 고른다
// [언제 · 누구]와 [지우기]는 넓은 화면에서 단추 줄에 바로 나와 있다(39)
const SHOWN = { '언제 · 누구': '#seeJot', 지우기: '#seeCut' };
export const pickMore = async (p, name) => {
  if (SHOWN[name] && await p.locator(SHOWN[name]).isVisible()) return p.locator(SHOWN[name]).click();
  await p.locator('#seeMenu').click(); await p.locator('#momentMenu button', { hasText: name }).first().click(); };
// 넓은 화면의 댓글 목록은 답글이 [답글 n] 안에 접혀 있다(37). 모두 편다
export const openReplies = async (p) => { if (!await p.evaluate(() => innerWidth > 760 && innerHeight > 550)) return; await p.locator('#sidePanel .talks > li').first().waitFor({ timeout: 15000 }); const shut = p.locator('#sidePanel .talkMoreBtn[aria-expanded=false]'); while (await shut.count()) await shut.first().click(); };
// 보이는 크기는 작고 누름 칸만 ::after 로 넓힌 단추의 누름 칸 [너비, 높이]. page.evaluate 안에서 쓰도록 글로도 넘길 수 있다
export const reach = (b) => { const r = b.getBoundingClientRect(), a = getComputedStyle(b, '::after'), k = getComputedStyle(b), on = a.content !== 'none' && a.position === 'absolute', out = (v, e) => on ? Math.max(0, -(parseFloat(v) || 0) - (parseFloat(e) || 0)) : 0; return [r.width + out(a.left, k.borderLeftWidth) + out(a.right, k.borderRightWidth), r.height + out(a.top, k.borderTopWidth) + out(a.bottom, k.borderBottomWidth)]; };
