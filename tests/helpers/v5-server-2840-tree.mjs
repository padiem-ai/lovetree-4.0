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

// 휴대폰의 트리 화면(디자인 11판)은 단추가 아래 두 줄과 ⋯ 로 옮겨 갔다. 전의 단추가 보이지 않으면 같은 일을 하는 새 자리를 누른다.
export const onPocket = (p) => p.evaluate(() => document.documentElement.classList.contains('pkOnly') && !document.getElementById('treePage').classList.contains('pkLie'));
const IN_MORE = { '#nameGo': '이름 바꾸기', '#treeCare': '트리 고치기 · 삭제', '#treeBook': '', '#treeOwn': '', '#treeOpen': '', '#safeTree': '', '#safeMoment': '', '#seeOut': '', '.roadWalk': '', '#orderGo': '' }, ON_BAR = { '#seeShape': 'shape', '#seePrev': 'prev', '#seeNext': 'next', '#seeLike': 'like' };
// 휴대폰 화면은 늦게 받는다: 새 화면이 섰거나 전의 단추가 보일 때까지 기다린다
const arrived = (p, sel) => p.waitForFunction((s) => {
  if (document.querySelector('#pkBar')?.getClientRects().length || document.querySelector('#treePage.pocket:not([hidden]) #pkHead')?.getClientRects().length) return true;
  const page = document.getElementById('treePage'), tree = typeof TreePage === 'object' && TreePage.tree; if (page && !page.hidden && !tree) return false;
  if (location.pathname.startsWith('/v51/') && page && !page.hidden && tree.key && innerWidth <= 760 && !(typeof Clean !== 'undefined' && Clean.on())) return false;
  return [...document.querySelectorAll(s)].some((e) => e.checkVisibility({ visibilityProperty: true }));
}, sel, { timeout: 15000 }).catch(() => {});
export const pocketTalk = async (p) => { if (await p.locator('#treePage.pocket').count()) return; await p.locator('#pkBar [data-k=talk]').click(); await p.locator('#pkPop [data-k=open]').click(); await p.locator('#treePage.pocket').waitFor(); };
export const press51 = async (p, sel) => {
  await arrived(p, sel);
  if (sel === '#seeBig' && await p.locator('#pkWide').isVisible()) return p.locator('#pkWide').click();      // 눕힌 휴대폰
  if (await p.locator(sel).first().isVisible() || !await onPocket(p)) return p.locator(sel).first().click();
  if (ON_BAR[sel]) return p.locator((/Prev|Next/.test(sel) && await p.locator('#treePage.pocket').count() ? '#pkNav' : '#pkBar') + ' [data-k=' + ON_BAR[sel] + ']').click();
  if (sel === '#seeMenu') return p.locator('#pkMore').click();
  if (sel === '#seeAdd') { if (!await p.locator('#pkPlus').isVisible()) await p.locator('#pkBar [data-k=shut]').click(); return p.locator('#pkPlus').click(); }
  if (sel === '#seePlay' || sel === '#seeStill') { const go = p.locator('#pkBar [data-k=go]'); if (await go.isVisible()) return go.click(); return p.evaluate(() => (TreePage.playing ? TreePage.rest() : TreePage.resume())); }
  if (sel === '#seeTalk' || sel.includes('data-strip')) return pocketTalk(p);
  if (sel === '#seeBig') return undefined;      // 모양은 이미 화면 가득이다
  if (sel === '#seeSound') { await p.locator('#pkBar [data-k=sound]').click(); await p.locator('#pkPop [data-k=sound]').click(); return p.keyboard.press('Escape'); }
  if (sel in IN_MORE) { const name = IN_MORE[sel] || await p.locator(sel).evaluate((e) => (e.id.startsWith('safe') || e.id === 'orderGo' ? e.ariaLabel : e.textContent.trim())); await p.locator('#pkMore').click(); return p.locator('#tdMenu button, #momentMenu button').filter({ hasText: new RegExp('^\\s*' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$') }).first().click(); }      // 디자인 11판의 ⋯(#tdMenu)와 스위치를 켠 전의 ⋯(#momentMenu)
  throw new Error('휴대폰의 새 자리를 모른다: ' + sel);
};

// 메모(속마음)를 펼쳐 그 글을 기다린다. 휴대폰은 [속마음] 화면의 쓰는 칸, 넓은 화면은 영상 아래 메모지다.
export const seeMemo51 = async (p, text) => {
  await arrived(p, '#say [data-strip=memo]'); if (!await onPocket(p)) { await p.locator('#say [data-strip=memo]').click(); return p.locator('#paperSlot').getByText(text, { exact: true }).first().waitFor(); }
  await p.locator('#pkBar [data-k=memo]').click(); await p.waitForFunction((t) => { const e = document.querySelector('#pkNote textarea'); return !!e?.getClientRects().length && e.value === t; }, text, { timeout: 15000 });
};
// 덕질친구에게 묻는 창을 연다. 휴대폰의 트리 화면에서는 안내하는 친구를 눌러 고른다.
export const askFriend51 = async (p) => {
  await arrived(p, '#limoBall'); if (!await onPocket(p)) return p.locator('#limoBall').click();
  if (await p.locator('#pkPal').isVisible()) { await p.locator('#pkPal').click(); return p.locator('#pkPop nav button', { hasText: '덕질친구에게 묻기' }).click(); }
  await p.locator('#pkMore').click(); await p.locator('#momentMenu').getByRole('button', { name: '덕질친구에게 묻기', exact: true }).click();      // 보고 있지 않을 때는 ⋯ 안에 있다
};

// 넓은 화면(761px 이상)의 5.1 트리는 자리가 다르다(#3213 의 32 · 34 · 38). 폭에 맞는 길로 같은 일을 한다.
// 댓글 목록: 좁은 화면은 [댓글] 단추, 넓은 화면은 [댓글] 칸을 한 번 더
export const tapTalk = async (p) => {
  await arrived(p, '#seeTalk,#say [data-strip=flow]'); if (await onPocket(p)) return pocketTalk(p);
  if (await p.locator('#seeTalk').isVisible()) return p.locator('#seeTalk').click();
  const tab = p.locator('#say [data-strip=flow]'), on = await tab.getAttribute('aria-pressed') === 'true';
  await tab.click(); if (!on) await tab.click();
};
// 재생 · 멈춤 단추는 넓은 화면에서 글쇠로 온 사람에게만 보인다
export const tapPlay = async (p) => { await arrived(p, '#seePlay'); if (await onPocket(p)) return press51(p, '#seePlay'); const b = p.locator('#seePlay'); if (await b.evaluate((e) => getComputedStyle(e).pointerEvents === 'none')) { await b.focus(); await p.keyboard.press('Enter'); } else await b.click(); };
// 나만 보기 · 모두에게 공개: 넓은 화면은 머리줄의 단추, 휴대폰은 트리 메뉴 ⋯ 안(#3213 의 32-5)
export const tapOpen = async (p) => {
  await p.waitForFunction(() => { const b = document.getElementById('treeOpen'); return !!b && !b.hidden && !!b.textContent && !document.getElementById('treePage').hidden; }, null, { timeout: 20000 });
  await arrived(p, '#treeOpen'); if (await onPocket(p)) { await press51(p, '#treeOpen'); await p.locator('#treeRanges').waitFor(); return; }
  if (await p.locator('#treeOpen').isVisible()) return p.locator('#treeOpen').click();
  const name = await p.locator('#treeOpen').textContent(); await p.locator('#treeCare').click(); await p.locator('#care').getByRole('button', { name, exact: true }).click(); await p.locator('#treeRanges').waitFor();
};
// 이야기책: 눕힌 휴대폰은 머리줄의 단추, 휴대폰과 넓은 화면은 트리 메뉴 ⋯ 안
export const tapBook = async (p) => {
  await arrived(p, '#treeBook'); if (await onPocket(p)) return press51(p, '#treeBook');
  if (await p.locator('#treeBook').isVisible()) return p.locator('#treeBook').click();
  await p.locator('#treeCare').click(); await p.locator('#care .careRow', { hasText: /^이야기책$/ }).click();
};
// 순간 단추 줄의 ⋯ 안에서 고른다
// [언제 · 누구]와 [지우기]는 넓은 화면에서 단추 줄에 바로 나와 있다(39)
const SHOWN = { '언제 · 누구': '#seeJot', 지우기: '#seeCut' };
export const pickMore = async (p, name) => {
  if (SHOWN[name] && await p.locator(SHOWN[name]).isVisible()) return p.locator(SHOWN[name]).click();
  await press51(p, '#seeMenu'); await p.locator('#momentMenu button', { hasText: name }).first().click(); };
// 넓은 화면의 댓글 목록은 답글이 [답글 n] 안에 접혀 있다(37). 모두 편다
export const openReplies = async (p) => { if (!await p.evaluate(() => innerWidth > 760 && innerHeight > 550 || document.documentElement.classList.contains('pkOnly'))) return; await p.locator('#sidePanel .talks > li').first().waitFor({ timeout: 15000 }); const shut = p.locator('#sidePanel .talkMoreBtn[aria-expanded=false]'); while (await shut.count()) await shut.first().click(); };
// 보이는 크기는 작고 누름 칸만 ::after 로 넓힌 단추의 누름 칸 [너비, 높이]. page.evaluate 안에서 쓰도록 글로도 넘길 수 있다
export const reach = (b) => { const r = b.getBoundingClientRect(), a = getComputedStyle(b, '::after'), k = getComputedStyle(b), on = a.content !== 'none' && a.position === 'absolute', out = (v, e) => on ? Math.max(0, -(parseFloat(v) || 0) - (parseFloat(e) || 0)) : 0; return [r.width + out(a.left, k.borderLeftWidth) + out(a.right, k.borderRightWidth), r.height + out(a.top, k.borderTopWidth) + out(a.bottom, k.borderBottomWidth)]; };

// 심기 전 트리로 연다. 저장한 트리는 휴대폰에서 디자인 11판의 화면(모양이 화면 가득)으로 열리고, 작은 판 · [전체 보기] · 가운데 창은 심기 전 트리에 그대로 남아 있다.
export const draftTree51 = async (p, { name = '심기 전', skin = 'mind', moments, looks = {}, guest = true }) => {
  // 회원이 심기 전에 둔 것은 다시 불러올 때 저절로 심긴다. 심기 전 화면에 머무는 것은 손님이라 손님으로 연다
  const origin = new URL(p.url()).origin; if (guest) await p.context().clearCookies(); await p.goto(origin + '/v51/', { waitUntil: 'load' });
  // 회원은 새로 열 때 앞 초안을 자동으로 심는다. 그 초안이 남아 있을 때 다음 시험 자료로 덮으면 대신 심겨 버린다.
  await p.waitForFunction((guest) => document.documentElement.classList.contains('up') && typeof Store === 'object' && !Store.nick === guest && typeof Door !== 'undefined' && (guest || !Store.draft()), guest, { timeout: 20000 });
  await p.evaluate((d) => { Store.setDraft(d); LT.go('/new'); }, { name, skin, moments: moments.map((m, i) => ({ ...m, momentKey: 'draft-' + String(i + 1).padStart(5, '0') })), looks, loose: [] });      // 심기 전 순간의 번호는 열한 글자다
  await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree?.draft && !!document.getElementById('treeShape').childElementCount && document.documentElement.classList.contains('up'), null, { timeout: 20000 }); await p.waitForTimeout(280);
};

// #3376 영상이 실제로 움직인 것을 한 번 본 뒤에 끝낸다(player.js 는 last>0 이어야 끝남을 받아들인다). 부르기 전의 순간 번호를 돌려준다
export const finishYt = async (p) => {
  const was = await p.evaluate(() => { document.getElementById('treeShape').style.removeProperty('--groove'); return TreePage.at; });
  await p.waitForFunction(() => TreePage.playing && document.getElementById('treeShape').style.getPropertyValue('--groove') !== '', null, { timeout: 15000 });
  await p.evaluate(() => { const x = (window.__yt.players || []).filter((v) => !v.destroyed && v.iframe?.closest('#seeSlot')).pop() || (window.__yt.players || []).filter((v) => !v.destroyed).pop(); if (x) x._set(0); });
  return was;
};
