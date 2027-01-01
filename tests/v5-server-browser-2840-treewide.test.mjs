import { settle, settleRects } from './helpers/v5-steady-2840.mjs';
// 러브트리 5.1 트리 화면(넓은 화면): 확정 디자인 v7.12 의 32 · 33 · 34 · 38 · 40 — 머리와 단추 · 영상 칸과 재생바 · 차례 · 모양 고르기 창(#3213 #3215).
// 휴대폰(760px 이하)의 트리 화면도 맨 아래 두 시험이 확정 디자인과 견준다. 눕힌 휴대폰은 바뀌지 않는다. 유튜브는 가짜 재생기로만 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { REQUIRE, SITE, VIDEO, device, launchV5BrowserWithYouTubeFake, page, startV5Server, Down } from './helpers/v5-server-2840.mjs';
import { clean51, open51, pickMore, tapPlay, press51, draftTree51, tapTalk } from './helpers/v5-server-2840-tree.mjs';
import { LEAF_MOMENTS, leafSave, leafIn, leafUntil, phoneShape } from './helpers/v5-server-2840-phone.mjs';
Down.show = true;      // 이 파일은 화면에서 내린 단추의 기능을 본다(코드는 그대로 있다)

const skip = existsSync(chromium.executablePath()) ? false : 'Chromium 이 없어 건너뜁니다', SKIP = (ms) => ({ skip: REQUIRE ? false : skip, timeout: ms });
const SHARE = 'share' + 'W'.repeat(20), FEELS = ['하트', '별', '물방울', '하트', '', '귀여움'], id = (i) => 'wide-moment-' + String(i).padStart(4, '0');
const DAY = (d) => new Date(2026, 5, d, 12).getTime();
const six = FEELS.map((shape, i) => ({ momentKey: id(i), id: 'widevideo' + String(i).padStart(2, '0'), start: 10, hit: 14, end: 22, note: '장면 ' + i, memo: i ? '' : '나만 보는 메모', whole: false, out: false, shape, vertical: false, videoTitle: '영상 ' + i, at: DAY(10 + i) }));
const start = async (t) => {
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b' } }), browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true, args: ['--mute-audio'] }));
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
};
const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 10000 });
const save = (dev, moments = six, more = {}) => dev.p.evaluate(async ({ moments, more }) => (await account.save({ name: '넓은 트리', skin: 'mind', moments, ...more })).key, { moments, more });
const shown = (p, ids) => p.evaluate((ids) => ids.filter((q) => { const e = document.querySelector(q); return !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'; }), ids);
const doc = async (server, key) => (await server.workspace('subject-a')).doc.trees.find((x) => x.id === key);

test('#3213 32 · 34: 내 트리의 머리와 재생바 — 차례 · 재생기 위에 아무것도 없음 · 구간을 끌면 저장 · 영상 전체 · 이어 보기 · 소리', SKIP(120000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await dev.go('/v51/'); const key = await save(dev); await open51(dev, key);
  const NEW = ['#treeRole', '#treeMine', '#segWhole', '#seeAuto', '#dayStamp', '#seeGauge', '.feelBar', '#ghostActs .vLock', '#seeView', '#treeBook', '#treeTop .to41', '#seeTalk', '#seeLoop', '#treeOwn', '#segText', '#treeLike'];
  assert.deepEqual(await shown(p, NEW), ['#treeRole', '#segWhole', '#seeAuto', '#dayStamp', '#seeGauge', '.feelBar'], '나만 보기 트리에는 저장할 곳이 없는 [마음]을 두지 않는다');
  assert.deepEqual(await p.evaluate(() => [document.getElementById('treeRole').textContent, document.getElementById('gaugeText').textContent, document.getElementById('dayStamp').innerText.replace(/\s+/g, ' '), document.getElementById('seeShape').textContent, [...document.querySelectorAll('.feelBar button')].map((b) => b.innerText.replace(/\s+/g, ' ').trim())]),
    ['내 트리', await p.evaluate((ms) => { const d = (x) => new Date(x).setHours(0, 0, 0, 0); return Math.round((d(Date.now()) - d(ms)) / 864e5) + 1 + '일'; }, DAY(10)), '그날 26.06.10', '모양 바꾸기', ['놓은 순서', '모두 6', '설렘 2', '웃음 1', '뭉클 1', '귀여움 1', '느낌 고르기 1']]);
  // 위에서 아래로: 영상 → 재생바 → 댓글과 메모 → 이름과 단추
  assert.deepEqual(await p.evaluate(() => [...document.getElementById('see').children].map((e) => e.id).filter((x) => ['seeStage', 'seg', 'strip', 'say', 'seeFoot'].includes(x))), ['seeStage', 'seg', 'strip', 'say', 'seeFoot']);
  for (const q of ['#treeTop', '#see', '#seeTop', '.feelBar']) await clean51(dev, '1366 내 트리 ' + q, q);
  await tapPlay(p); await until(p, () => TreePage.playing && document.querySelector('#segTrack .grab.end'));
  const over = await p.evaluate(() => { const f = document.getElementById('seeSlot').getBoundingClientRect(), out = []; for (let i = 1; i < 12; i += 1) for (let j = 1; j < 12; j += 1) { const e = document.elementFromPoint(f.left + f.width * i / 12, f.top + f.height * j / 12); if (!e?.closest('#seeSlot')) out.push(e?.id || e?.className); } return [out, f.width >= 200 && f.height >= 200]; });
  assert.deepEqual(over, [[], true], '재생기 위에는 아무것도 없고 200×200 이상이다');
  assert.deepEqual(await p.evaluate(() => [!!document.querySelector('#segTrack .lead'), !!document.querySelector('#segTrack .hitPin svg'), document.querySelectorAll('#segTrack .grab').length]), [true, true, 2], '빗금 · 쿵한 자리 · 두 손잡이');
  // 끝 손잡이를 끌면 저장되고, 새로 고쳐도 4.1 문서에도 남는다
  const drag = async (sel, dx) => { const b = await p.locator(sel).boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2; await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + dx, y, { steps: 6 }); await p.mouse.up(); };
  const loads = await p.evaluate(() => window.__yt.loads.length); await drag('#segTrack .grab.end', 60); await until(p, () => TreePage.now.end > 23);
  const end = await p.evaluate(() => TreePage.now.end); assert.equal(await p.evaluate(() => window.__yt.loads.length), loads, '구간을 바꿔도 보던 영상을 새로 부르지 않는다');
  for (let i = 0; i < 60 && (await doc(server, key)).moments[0].endSeconds !== Math.ceil(end); i += 1) await p.waitForTimeout(100);
  assert.equal((await doc(server, key)).moments[0].endSeconds, Math.ceil(end)); await p.waitForTimeout(400); await open51(dev, key); assert.equal(await p.evaluate(() => TreePage.now.end), end, '새로 고쳐도 남는다');
  // 시작은 쿵한 초를 넘지 않는다
  await tapPlay(p); await until(p, () => TreePage.playing && document.querySelector('#segTrack .grab.start')); await drag('#segTrack .grab.start', 400); await until(p, () => TreePage.now.start !== 10); assert.equal(await p.evaluate(() => TreePage.now.start), 14);
  // 영상 전체: 처음부터, 다시 누르면 구간만
  await p.locator('#segWhole').click(); await until(p, () => TreePage.playing && TreePage.time < 6); assert.equal(await p.locator('#segWhole').getAttribute('aria-pressed'), 'true');
  await p.locator('#segWhole').click(); await until(p, () => TreePage.playing && TreePage.time >= 13); assert.equal(await p.locator('#segWhole').getAttribute('aria-pressed'), 'false');
  // 넓은 화면: 소리가 켜지면 소리 단추가 사라지고, 메뉴에서 끄면 다시 [소리 켜기]가 나온다
  assert.equal(await p.locator('#seeSound').isVisible(), false);
  await press51(p, '#seeMenu'); const offSound = p.locator('#momentMenu .menuItem', { hasText: '소리 켜기' }); assert.equal(await offSound.getAttribute('aria-pressed'), 'true'); await offSound.click();
  assert.equal(await p.locator('#seeSound').isVisible(), true); assert.equal(await p.locator('#seeSound').innerText(), '소리 켜기');
  await press51(p, '#seeSound'); assert.equal(await p.locator('#seeSound').isVisible(), false);
  // 이어 보기를 끄면 구간 끝에서 멈추고, 켜면 다음으로, 마지막에서는 멈춘다
  await p.locator('#seeAuto').click(); assert.match(await p.locator('#seeAuto').innerText(), /끔$/); await p.evaluate((k) => TreePage.play(k), id(1)); await until(p, () => TreePage.playing); await p.evaluate(() => TreePage.seek(21.7)); await until(p, () => !TreePage.playing); assert.equal(await p.evaluate(() => TreePage.at), 1);
  await p.locator('#seeAuto').click(); await p.evaluate((k) => TreePage.play(k), id(4)); await until(p, () => TreePage.playing); await p.evaluate(() => TreePage.seek(21.7)); await until(p, () => TreePage.at === 5 && TreePage.playing); await p.evaluate(() => TreePage.seek(21.7)); await until(p, () => !TreePage.playing); assert.equal(await p.evaluate(() => TreePage.at), 5, '끝에서 처음으로 돌지 않는다');
  assert.match(await p.locator('#seeOut').getAttribute('href'), /^https:\/\/www\.youtube\.com\/watch\?v=widevideo05&t=10s$/); assert.equal(await p.locator('#seeOut').innerText(), '원본 보기');
  // 날짜별 목록 → 그 순간으로, 달력으로
  await p.locator('#seeGauge').click(); assert.equal(await p.locator('.dayShot').count(), 6); await p.locator('.dayShot').last().click(); await until(p, () => TreePage.at === 0); await p.locator('#sidePanel header .plain').click(); assert.equal(await p.locator('#sidePanel').isVisible(), false);
  // 트리의 ⋯ 안: 이야기책 · 내 순간으로 놀기. 도장을 누르면 언제 · 누구
  await press51(p, '#treeCare'); assert.deepEqual(await p.locator('#care .careRow').allInnerTexts(), ['트리 고치기', '이야기책', '내 순간으로 놀기', '한꺼번에 정리', '최근 삭제', '이 트리 삭제'].filter(Boolean)); await p.keyboard.press('Escape');
  await p.locator('#dayStamp').click(); await p.locator('#record[open]').waitFor(); await p.keyboard.press('Escape');
  assert.deepEqual(dev.errors, []);
});

test('#3213 33: 남의 트리와 손님 — 구경 중 · 내 걸로 만들기 · 자물쇠 · 화면에서만 바뀌는 구간 · 트리의 마음 · 메모는 따라오지 않는다', SKIP(120000), async (t) => {
  const { server, browser } = await start(t), owner = await device(browser, server.origin, { width: 1366 }); await owner.go('/v51/'); const key = await save(owner);
  await server.publish({ subjectId: 'subject-a', treeId: key, shareId: SHARE });
  const seen = await device(browser, server.origin, { width: 1366, as: 'subject-b' }), { p } = seen, wrote = [], got = [];
  p.on('request', (r) => { if (!['GET', 'HEAD'].includes(r.method()) && !/youtube|ytimg/.test(r.url())) wrote.push(r.method() + ' ' + new URL(r.url()).pathname); });
  p.on('response', async (r) => { if (/\/api\//.test(r.url())) got.push(await r.text().catch(() => '')); });
  await open51(seen, SHARE); await p.locator('#treeLike').waitFor();
  assert.equal(got.some((x) => x.includes('나만 보는 메모')), false, '나만 보기 메모는 어떤 답에도 실리지 않는다');
  assert.deepEqual([await p.locator('#treeRole').innerText(), await p.locator('#treeMine').innerText(), await p.locator('#ghostActs .vLock').allInnerTexts(), await p.locator('#say [data-strip=memo]').isVisible(), await p.locator('#dayStamp').isVisible(), await p.locator('#seeAdd').isVisible()], ['구경 중', '내 걸로 만들기', ['느낌 고르기', '속마음 쓰기', '가위 편집', '언제 · 누구'], false, false, false]);
  for (const q of ['#treeTop', '#see', '#seeTop']) await clean51(seen, '1366 남의 트리 ' + q, q);
  await p.locator('#ghostActs .vLock').nth(1).click(); assert.match(await p.locator('#visitSay').innerText(), /속마음은 내 트리에만 쓸 수 있어/); assert.equal(await p.locator('#visitSay .yes').innerText(), '내 걸로 만들기'); await p.keyboard.press('Escape'); assert.equal(await p.locator('#visitSay').count(), 0);
  // 구간은 화면에서만 바뀐다
  await tapPlay(p); await until(p, () => TreePage.playing && document.querySelector('#segTrack .grab.end')); wrote.length = 0;
  const b = await p.locator('#segTrack .grab.end').boundingBox(); await p.mouse.move(b.x + 2, b.y + 8); await p.mouse.down(); await p.mouse.move(b.x + 62, b.y + 8, { steps: 6 }); await p.mouse.up(); await until(p, () => TreePage.now.end > 23); await p.waitForTimeout(600);
  assert.deepEqual(wrote, [], '저장 요청이 없다'); assert.match(await p.locator('#toast').innerText(), /구간은 내 화면에서만 바뀌어요/);
  // 받은 트리는 그 순간이 구간 시작과 같아 [시작] 손잡이가 표식을 덮는다: 끌지 않고 누르면 그 초로 간다
  const last = () => p.evaluate(() => window.__yt.players.filter((x) => !x.destroyed).at(-1).getCurrentTime()); await p.evaluate(() => window.__yt.players.filter((x) => !x.destroyed).at(-1).seekTo(16)); await p.waitForTimeout(400);
  const pin = await p.locator('#segTrack .hitPin').boundingBox(); await p.mouse.click(pin.x + pin.width / 2, pin.y + pin.height / 2); await p.waitForTimeout(700); const went = await last(); assert.ok(went >= 10 && went < 13, '표식 자리를 누르면 그 순간부터: ' + went);   // 저절로 구간 끝까지 가서 돌아오기 전에 본다
  const beforeKey = await p.evaluate(() => TreePage.now.end);
  await p.locator('#segTrack .grab.end').focus();
  await p.keyboard.press('ArrowLeft');
  assert.equal(await p.evaluate(() => TreePage.now.end), Math.round((beforeKey - 1) * 10) / 10);
  await p.keyboard.press('Tab');
  assert.deepEqual(wrote, [], '남의 트리에서는 자판으로 바꾸고 초점을 옮겨도 저장하지 않는다');
  // 바꿔 본 뒤의 회전 카드 [전체 보기]에는 [내 걸로 만들기]가 나온다(디자인의 머리줄)
  await press51(p, '#seeShape'); await p.locator('#shapeMenu button', { hasText: '회전 카드' }).click(); await press51(p, '#seeBig'); await until(p, () => document.getElementById('treePage').classList.contains('held')); await settleRects(p, ['#treeMine', '#seeShape'], { visible: true, label: '전체 보기 머리줄 자리' });
  assert.deepEqual(await p.evaluate(() => { const a = document.getElementById('treeMine').getBoundingClientRect(), b = document.getElementById('seeShape').getBoundingClientRect(); return [Math.round(a.height), a.width > 0 && a.right <= b.left, Math.round(innerWidth - document.getElementById('seeBig').getBoundingClientRect().right)]; }), [38, true, 53], '바꿔 본 뒤의 [내 걸로 만들기]. [더 담기]가 없으니 닫기가 오른쪽 끝에 선다'); await press51(p, '#seeBig'); await until(p, () => !document.getElementById('treePage').classList.contains('held'));
  // 트리의 마음: 누르면 하나, 다시 누르면 없던 대로. 새로 고쳐도 남는다
  await p.locator('#treeLike').click(); await until(p, () => document.getElementById('treeLike').getAttribute('aria-pressed') === 'true'); await until(p, () => /1/.test(document.getElementById('treeLike').innerText)); await p.waitForTimeout(300); await open51(seen, SHARE); await until(p, () => document.getElementById('treeLike').getAttribute('aria-pressed') === 'true');
  await p.locator('#treeLike').click(); await until(p, () => document.getElementById('treeLike').getAttribute('aria-pressed') === 'false');
  // 내 걸로 만들기: 메모 없이, 출처를 남기고
  await p.locator('#treeMine').click(); await until(p, () => Planting.on); let mine; for (let i = 0; i < 80 && !mine; i += 1) { await p.waitForTimeout(100); mine = (await server.workspace('subject-b'))?.doc?.trees.at(-1); }
  assert.ok(mine, '내 공간에 심긴다'); await open51(seen, mine.id); assert.equal(mine.moments.length, 6); assert.equal(mine.visitSource?.shareId, SHARE, '어디서 왔는지 남는다'); assert.equal(JSON.stringify(mine).includes('나만 보는 메모'), false); assert.deepEqual(await p.evaluate(() => TreePage.tree.moments.map((m) => m.memo).filter(Boolean)), []);
  assert.deepEqual(seen.errors, []);
  // 손님: 같은 화면이고, 마음과 내 걸로 만들기는 로그인으로 이어진다
  const guest = await page(browser, server.origin, { width: 1366 }); await guest.go('/v51/tree?t=' + SHARE); await until(guest.p, () => typeof TreePage === 'object' && !!TreePage.tree); assert.deepEqual([await guest.p.locator('#treeRole').innerText(), await guest.p.locator('#treeMine').isVisible(), await guest.p.locator('#seeMenu').isVisible()], ['구경 중', true, true]);
  assert.deepEqual(guest.errors, []);
});

test('#3213 38: 느낌 하나만 이어 보기 · 느낌의 차례는 저장되고 4.1 의 차례는 그대로 · 화살표 · 번호', SKIP(120000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await dev.go('/v51/'); const key = await save(dev), base = six.map((m) => m.momentKey); await open51(dev, key);
  const at = () => p.evaluate(() => TreePage.at);
  await p.locator('.feelBar button', { hasText: '설렘' }).click(); assert.equal(await p.locator('#seeAt').innerText(), '1 / 2'); await p.waitForTimeout(400);
  assert.equal(await p.evaluate(() => { const r = document.getElementById('treeShape').lime.el; return r.querySelectorAll('[data-dim]').length; }), 4, '그 느낌이 아닌 순간은 흐려진다');
  await press51(p, '#seeNext'); assert.equal(await at(), 3); await press51(p, '#seeNext'); assert.equal(await at(), 0, '그 느낌 안에서는 돈다'); await p.locator('.feelBar button', { hasText: '모두' }).click();
  await p.waitForTimeout(300); assert.equal(await p.evaluate(() => document.getElementById('treeShape').lime.el.querySelectorAll('[data-dim]').length), 0);
  // 느낌끼리: 누른 차례대로
  await p.locator('#orderGo').click(); assert.deepEqual(await p.locator('.odMenu>button').allInnerTexts(), ['놓은 순서대로', '담은 날짜순', '느낌끼리 이어서']); await p.locator('.odMenu button', { hasText: '느낌끼리' }).click();
  for (const word of ['귀여움', '웃음', '뭉클']) await p.locator('.feelOrd .fo', { hasText: word }).click();
  assert.deepEqual((await p.locator('.feelOrd .fo').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ')), ['4 설렘', '2 웃음', '3 뭉클', '1 귀여움']); await p.keyboard.press('Escape');
  await p.evaluate((k) => TreePage.show(k), id(5)); const walk = [await at()]; for (let i = 0; i < 5; i += 1) { await p.keyboard.press('ArrowRight'); walk.push(await at()); } assert.deepEqual(walk, [5, 1, 2, 0, 3, 4], '→ 로 넘긴다. 느낌이 없는 순간은 맨 뒤');
  assert.equal(await p.locator('#seeNext').isDisabled(), true); await p.waitForTimeout(800); await open51(dev, key); assert.deepEqual(await p.evaluate(() => [Order51.way(TreePage.tree), TreePage.tree.looks.feelOrder.slice(0, 4)]), ['feel', [4, 1, 2, 0]], '새로 고쳐도 남는다');
  assert.deepEqual((await doc(server, key)).moments.map((m) => m.id), base, '저장된 차례는 그대로다');
  // 번호는 글처럼 보이지만 누르면 고를 수 있다. 글 쓰는 칸의 화살표는 순간을 넘기지 않는다
  await p.locator('#seeAt').click(); await p.locator('#atMenu button').nth(2).click(); assert.equal(await at(), 2); if (!await p.locator('#sayText').isVisible()) await p.locator('#see [data-strip=flow]').click(); await p.locator('#sayText').fill('가나다'); await p.keyboard.press('ArrowLeft'); assert.equal(await at(), 2);
  // [목록에 담기]는 ⋯ 안
  await pickMore(p, '목록에 담기'); await p.locator('#plBox[open]').waitFor(); await p.keyboard.press('Escape'); assert.deepEqual(dev.errors, []);
});

test('#3213 32-8: 첫 느낌 줄은 끝까지 보이고 직접 옮긴 뒤에는 되감지 않는다', SKIP(90000), async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 1366 });
  const { p } = dev;
  await dev.go('/v51/');
  const key = await save(dev);
  for (const [width, height] of [[1366, 900], [768, 1024]]) {
    await p.setViewportSize({ width, height });
    await open51(dev, key);
    const bar = p.locator('#treePage .feelBar');
    await bar.locator('.feelMany').waitFor();
    await p.evaluate(() => document.fonts.ready);
    const pos = await bar.evaluate(el => [el.scrollLeft, el.scrollWidth - el.clientWidth]);
    assert.ok(pos[1] > 0 && Math.abs(pos[1] - pos[0]) <= 1, JSON.stringify(pos));
    await p.evaluate(() => TreePage.show(TreePage.tree.moments[0].momentKey));      // 내 트리는 마지막에 본 순간부터 열리므로 첫 순간으로 간다
    await bar.evaluate(el => { el.scrollLeft = 0; });
    await press51(p, '#seeNext');
    await until(p, () => TreePage.at === 1);
    assert.equal(await bar.evaluate(el => el.scrollLeft), 0);
  }
});

test('#3498 느낌 안내: 한 번 뜨고 새 느낌이 늘면 다시 뜨며 360·390·768·1366에서 재생기를 덮지 않는다', SKIP(90000), async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 1366 });
  const { p } = dev;
  await dev.go('/v51/');
  const moments = six.map((m, i) => ({ ...m, shape: i < 3 ? '하트' : '' }));
  for (const width of [360, 390, 768, 1366]) {
    const key = await save(dev, moments, { name: '느낌 알림 ' + width });
    await p.setViewportSize({ width, height: 900 });
    await open51(dev, key);
    await p.waitForTimeout(1150);
    if (width < 761) { assert.equal(await p.locator('#pointSay').count(), 0, width + ': 폰에는 느낌 안내 없음'); continue; }
    const first = p.locator('#pointSay');
    if (width === 768 && !await first.count()) {
      const friend = await p.evaluate(() => { const b=document.querySelector('#limoBall');const r=b.getBoundingClientRect();return {visible:!!b.getClientRects().length,rect:[r.x,r.y,r.width,r.height]}; });
      console.log('768: 말풍선이 자리 부족으로 뜨지 않아 겹침 비교 불가; 구석 친구=' + JSON.stringify(friend));
      assert.equal(await p.evaluate((k) => localStorage.getItem('lt72.feelAsk.' + k), key), null, '768: 자리 없으면 안내를 본 것으로 기록하지 않는다');
      continue;
    }
    await first.waitFor();
    const safe = await p.evaluate(() => {
      const a = document.querySelector('#pointSay').getBoundingClientRect(), v = document.querySelector('#seeSlot').getBoundingClientRect();
      const overlap=a.left<v.right&&a.right>v.left&&a.top<v.bottom&&a.bottom>v.top;
      const b = document.querySelector('#limoBall').getBoundingClientRect(), friendOverlap=a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
      const ball = document.querySelector('#limoBall');
      return {ok:a.right<=innerWidth&&a.left>=0&&!overlap,a:[a.x,a.y,a.width,a.height],v:[v.x,v.y,v.width,v.height],friend:[b.x,b.y,b.width,b.height],friendOverlap,friendVisible:!!ball.getClientRects().length,palVisible:!!document.querySelector('#treeShape>.palLayer:not([hidden]) .palBody')?.getClientRects().length};
    });
    assert.equal(safe.ok, true, width + ': 말풍선은 재생기와 겹치지 않는다 '+JSON.stringify(safe));
    assert.equal(safe.palVisible, true, width + ': 모양 안의 안내 친구가 있다 '+JSON.stringify(safe)); assert.equal(safe.friendVisible,false,width+': 안내 친구가 있을 때 구석 친구는 중복 표시하지 않는다'); assert.equal(safe.friendOverlap,false);
    console.log(width + ': #pointSay / 구석 친구 겹침=' + safe.friendOverlap + '; friend=' + JSON.stringify(safe.friend) + '; point=' + JSON.stringify(safe.a));
    await first.getByRole('button', { name: '나중에' }).click();
    await p.waitForTimeout(1100); assert.equal(await first.count(), 0, width + ': 한 트리에서 한 번만');
  }
  const key = await save(dev, moments, { name: '느낌 늘어남 시험' }); await open51(dev, key); await p.waitForTimeout(1150); await p.locator('#pointSay').waitFor();
  const keyStore = 'lt72.feelAsk.' + key;
  await p.evaluate((k) => localStorage.removeItem(k), keyStore);
  await p.evaluate(() => { const t = TreePage.tree; t.moments[5].shape = '별'; TreePage.repaint(); });
  await p.locator('#pointSay').waitFor();
  assert.equal(await p.locator('#pointSay').count(), 1, '안 고른 느낌이 다시 늘면 안내가 다시 뜬다');
  assert.deepEqual(dev.errors, []);
});

test('#3213 32-11: 그날 도장의 두 줄은 가운데 놓이고 날짜까지 온전히 보인다', SKIP(60000), async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 1366 });
  const { p } = dev;
  await dev.go('/v51/');
  const key = await save(dev);
  await open51(dev, key);
  for (const [width, height] of [[1366, 900], [768, 1024]]) {
    await p.setViewportSize({ width, height });
    await p.evaluate(() => document.fonts.ready);
    const mark = p.locator('#dayStamp');
    const values = await mark.evaluate(el => {
      const box = el.getBoundingClientRect();
      return ['b', 'span'].map(tag => {
        const word = el.querySelector(tag);
        const style = getComputedStyle(word);
        const r = word.getBoundingClientRect();
        return [style.fontWeight, style.lineHeight, r.top - box.top, r.bottom - box.top];
      });
    });
    assert.deepEqual(values.map(row => row.slice(0, 2)), [['700', '14.85px'], ['520', '14.85px']]);
    assert.ok(Math.abs(values[0][2] - 5.46) <= 1, JSON.stringify(values));
    assert.ok(Math.abs(values[1][3] - 42.87) <= 1, JSON.stringify(values));
    const ink = await mark.locator(':scope > i').boundingBox();
    const tap = await mark.boundingBox();
    assert.ok(tap.width >= 44 && tap.height >= 44, JSON.stringify(tap));
    assert.ok(Math.abs(ink.width - 46) <= 1 && Math.abs(ink.height - 46) <= 1, JSON.stringify(ink));
    assert.equal(await mark.locator('em').evaluate(el => getComputedStyle(el).rotate), '-12deg');
    // 둥근 테두리는 기울여도 모양이 같다. 글자만 기울이고, 누르는 칸 밖으로 넘치지 않는다.
    assert.deepEqual(await mark.evaluate(el => [el.scrollWidth <= el.clientWidth, el.scrollHeight <= el.clientHeight, getComputedStyle(el).boxShadow.includes('rgb(229, 72, 77)')]), [true, true, true]);
    await mark.click();
    await p.locator('#record[open]').waitFor();
    await p.keyboard.press('Escape');
  }
});

test('#3213 40 · 폭: 모양 고르기 창은 단추 아래 오른쪽에 붙고, 차례 창과 함께 재생기를 덮지 않는다 · 760 이하와 눕힌 휴대폰은 그대로 · 폭이 바뀌어도 자리가 돌아온다', SKIP(120000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await dev.go('/v51/'); const key = await save(dev);
  // 단추에서 나온 창이 재생기에 걸치는지, 화면 밖으로 나가는지
  const pop = () => p.evaluate(() => { const a = document.querySelector('.odMenu').getBoundingClientRect(), s = document.getElementById('seeStage').getBoundingClientRect(); return { film: a.left < s.right && a.right > s.left && a.top < s.bottom && a.bottom > s.top, inside: a.left >= 0 && a.top >= 0 && a.right <= innerWidth && a.bottom <= innerHeight }; });
  for (const [w, h] of [[1366, 900], [1024, 768], [900, 800], [768, 1024], [761, 1000], [1920, 1080]]) {
    await p.setViewportSize({ width: w, height: h }); await open51(dev, key); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), w + ' 가로 넘침');
    await press51(p, '#seeShape'); const m = await p.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(), a = r('#shapeMenu'), s = r('#seeStage'), b = r('#seeTop'); return { n: document.querySelectorAll('#shapeMenu button').length, last: document.querySelector('#shapeMenu button:last-child').textContent, film: a.left < s.right && a.right > s.left && a.top < s.bottom && a.bottom > s.top, right: Math.abs(a.right - b.right) < 2, below: a.top >= b.bottom, inside: a.right <= innerWidth && a.bottom <= innerHeight }; });
    assert.deepEqual(m, { n: 17, last: '감정길', film: false, right: true, below: true, inside: true }, w + ' 모양 고르기'); await p.keyboard.press('Escape');
    if (h > 500) for (const q of ['#treeTop', '#see', '#seeTop', '.feelBar']) await clean51(dev, w + ' ' + q, q);
    // [차례]와 [느낌끼리 이어서]의 창: 재생기 옆 칸이 좁으면(761 · 768 · 900) 그 칸의 폭 안으로 줄어든다. 재생기 위에는 아무것도 올리지 않는다
    await p.locator('#orderGo').click(); assert.deepEqual(await pop(), { film: false, inside: true }, w + ' 차례 창');
    await p.locator('.odMenu button', { hasText: '느낌끼리' }).click(); await p.locator('.feelOrd').waitFor(); assert.deepEqual(await pop(), { film: false, inside: true }, w + ' 느낌끼리 창');
    assert.equal(await p.locator('.feelOrd .fo').count(), 4); if (h > 500) await clean51(dev, w + ' .odMenu', '.odMenu'); await p.keyboard.press('Escape'); await p.locator('.odMenu').waitFor({ state: 'detached' });
  }
  const old = async () => p.evaluate(() => ({ order: [...document.getElementById('see').children].map((e) => e.id).filter((x) => ['seeStage', 'seg', 'strip', 'say', 'seeFoot'].includes(x)), row: [...document.getElementById('orderRow').children].map((e) => e.id || e.classList[0]).filter((x) => x !== 'putToday').slice(0, 3), tabs: [...document.querySelectorAll('#see .swap button')].map((b) => b.textContent), shape: document.getElementById('seeShape').textContent, say: document.getElementById('sayText').placeholder }));
  // 눕힌 휴대폰(높이 550 이하)은 폭이 761 을 넘어도 넓은 화면이 아니다
  for (const [w, h] of [[390, 844], [760, 844], [844, 390], [932, 430], [1000, 550]]) {
    await p.setViewportSize({ width: w, height: h });
    await until(p, (w) => innerWidth === w && [...document.getElementById('see').children].map((e) => e.id).filter((x) => ['seeStage', 'seg', 'strip', 'say', 'seeFoot'].includes(x)).join() === 'seeStage,seg,seeFoot,strip,say' && !document.querySelector('#treeRole').getClientRects().length, w);
    assert.deepEqual(await old(), { order: ['seeStage', 'seg', 'seeFoot', 'strip', 'say'], row: ['odDay', 'feelNow', 'orderGo'], tabs: ['속마음', '댓글 흘려보내기'], shape: '보기 바꾸기', say: '이 순간에 댓글 남기기' }, w + ' 폭이 바뀌면 제자리로');
    assert.deepEqual(await shown(p, ['#treeRole', '#treeLike', '#treeMine', '#segWhole', '#seeAuto', '#dayStamp', '#seeRow', '.feelBar', '#ghostActs']), [], w + ' 넓은 화면의 것이 보이지 않는다');
  }
  await p.setViewportSize({ width: 1366, height: 900 }); await p.waitForTimeout(150); assert.deepEqual((await old()).tabs, ['댓글', '속마음']);
  // /v5/ 는 이 파일들을 부르지 않는다
  assert.equal(/treewide/.test(readFileSync(new URL('../public/v5/index.html', import.meta.url), 'utf8')), false); assert.deepEqual(dev.errors, []);
});

test('#3213 32 머리줄: 트리 화면에서는 들어온 칸이 켜진 채로 남고, 주소로 바로 열면 켜진 칸이 없다(390 · 1366)', SKIP(120000), async (t) => {
  const { server, browser } = await start(t);
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev; await dev.go('/v51/'); const key = await save(dev);
    const lit = () => p.evaluate(() => [...document.querySelectorAll('#menu .now')].map((b) => b.dataset.do));
    await open51(dev, key); assert.deepEqual(await lit(), [], width + ' 주소로 바로 열면 켜진 칸이 없다');
    for (const [from, want] of [['/', 'top'], ['/trees', 'trees'], ['/space', 'space'], ['/play', 'games']]) {
      await p.evaluate((from) => LT.go(from), from); await until(p, (want) => document.querySelector('#menu .now')?.dataset.do === want, want);
      await p.evaluate((key) => LT.go('/tree?t=' + key), key); await until(p, () => !!TreePage.tree && !document.getElementById('treePage').hidden); await p.waitForTimeout(200);
      assert.deepEqual(await lit(), [want], width + ' 들어온 칸 ' + from);
    }
    // 트리에서 나가면 그 화면의 칸으로 바뀐다
    await p.evaluate(() => LT.go('/')); await until(p, () => document.querySelector('#menu .now')?.dataset.do === 'top'); assert.deepEqual(await lit(), ['top']);
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

// 구간 막대(#segTrack)를 자판으로: 이름 · slider 역할 · 지금 값(분:초) · ← → 5초 · Home · End. 다른 글쇠 길(← → 로 순간 넘기기)과 부딪히지 않는다.
test('5.1 구간 막대 자판: 좁은 화면(390)에서 이름과 slider 역할, 지금 값은 분:초, ← → 5초 · Home · End 로 간다', SKIP(120000), async (t) => {
  const { server, browser } = await start(t);
  for (const width of [390]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev;
    await dev.go('/v51/'); await draftTree51(p, { moments: six });      // 세운 휴대폰의 구간 막대는 심기 전 트리에 있다(저장한 트리는 디자인 11판에서 뺐고, 눕히면 나온다)
    await tapPlay(p); await until(p, () => TreePage.playing && TreePage.time > 9); await p.waitForTimeout(400);
    const ax = () => p.evaluate(() => { const e = document.getElementById('segTrack'); return { role: e.getAttribute('role'), name: e.getAttribute('aria-label'), min: e.getAttribute('aria-valuemin'), max: e.getAttribute('aria-valuemax'), now: e.getAttribute('aria-valuenow'), text: e.getAttribute('aria-valuetext'), tab: e.tabIndex }; });
    let got = await ax();
    assert.deepEqual([got.role, got.name, got.min, got.tab], ['slider', '순간 위치', '0', 0], width + ': slider 역할 · 이름 · 자판으로 갈 수 있다');
    assert.match(got.text, /^\d+:\d\d \/ \d+:\d\d$/, width + ': 값은 분:초로 읽힌다 — ' + got.text);
    assert.ok(+got.max > 10 && +got.now <= +got.max, width + ': 최대와 지금 값');
    const at = await p.evaluate(() => TreePage.at), seekTo = (to) => p.evaluate((to) => TreePage.seek(to), to);
    await seekTo(12); await p.waitForTimeout(300);
    await p.locator('#segTrack').focus();
    // 오른쪽 5초
    // 재생은 그동안에도 흐르므로, 흐른 시간을 뺀 값으로 옮긴 만큼을 잰다(느린 컴에서 0.2초 기다림이 1초를 넘긴다)
    const base = () => p.evaluate(() => TreePage.time - performance.now() / 1000);
    const before = await base();
    await p.keyboard.press('ArrowRight'); await p.waitForTimeout(200);
    const right = await base();
    assert.ok(right - before > 4 && right - before < 6.5, width + ': 오른쪽 5초 (' + (right - before).toFixed(1) + ')');
    await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(200);
    const left = await base();
    assert.ok(right - left < 6.5 && right - left > 3, width + ': 왼쪽 5초 (' + (right - left).toFixed(1) + ')');
    await p.keyboard.press('End'); await p.waitForTimeout(200);
    const end = await p.evaluate(() => TreePage.time), len = await p.evaluate(() => TreePage.time + 0 && document.getElementById('segTrack').getAttribute('aria-valuemax'));
    assert.ok(end > 50, width + ': End 는 끝으로 (' + end.toFixed(1) + ')');
    const pressed = await p.evaluate(() => performance.now());
    await p.keyboard.press('Home'); await p.waitForTimeout(200);
    assert.ok(await p.evaluate((k) => TreePage.time - (performance.now() - k) / 1000, pressed) < 1, width + ': Home 은 처음으로');
    assert.equal(await p.evaluate(() => TreePage.at), at, width + ': 화면의 다른 글쇠 길(순간 넘기기)과 부딪히지 않는다');
    got = await ax(); assert.match(got.text, /^\d+:\d\d \/ \d+:\d\d$/, width + ': 값은 늘 분:초 — ' + got.text);
    // 초점 테두리는 자판으로 왔을 때만
    assert.notEqual(await p.locator('#segTrack').evaluate((e) => getComputedStyle(e).outlineStyle), 'none', width + ': 자판으로 온 초점에는 테두리가 보인다');
    await p.locator('#segTrack').blur();
    const b = await p.locator('#segTrack').boundingBox(); await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await p.waitForTimeout(200);
    assert.equal(await p.locator('#segTrack').evaluate((e) => getComputedStyle(e).outlineStyle), 'none', width + ': 마우스로 누른 때는 초점 테두리가 없다');
    assert.ok(await p.evaluate(() => TreePage.time) > 20, width + ': 마우스로 누르면 그 자리로 간다');
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

// 영상 길이를 아직 모를 때(틀기 전)에는 구간 막대에 초점이 가지 않는다. 길이를 안 뒤에만 tabindex 를 넣는다.
test('5.1 구간 막대 초점: 영상 길이를 알기 전에는 초점이 가지 않고, 길이를 안 뒤에 들어간다(390·1366)', SKIP(120000), async (t) => {
  const { server, browser } = await start(t);
  for (const width of [390, 1366]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev;
    await dev.go('/v51/'); if (width === 390) await draftTree51(p, { moments: six }); else await open51(dev, await save(dev));
    const tab = () => p.evaluate(() => { const e = document.getElementById('segTrack'); return { attr: e.getAttribute('tabindex'), tab: e.tabIndex, role: e.getAttribute('role'), max: e.getAttribute('aria-valuemax'), text: e.getAttribute('aria-valuetext') }; });
    let got = await tab();
    assert.equal(got.attr, null, width + ': 틀기 전에는 tabindex 가 없다');
    assert.equal(await p.evaluate(() => { const e = document.getElementById('segTrack'); e.focus(); return document.activeElement === e; }), false, width + ': 틀기 전에는 초점이 가지 않는다');
    await tapPlay(p); await until(p, () => TreePage.playing && document.getElementById('segTrack').getAttribute('aria-valuemax') !== '0'); await p.waitForTimeout(300);
    got = await tab();
    if (width === 390) {
      assert.equal(got.role, 'slider', width + ': 좁은 화면은 slider');
      assert.equal(got.attr, '0', width + ': 길이를 안 뒤에 tabindex 가 들어간다');
      assert.equal(await p.evaluate(() => { const e = document.getElementById('segTrack'); e.focus(); return document.activeElement === e; }), true, width + ': 길이를 안 뒤에는 초점이 간다');
      assert.match(got.text, /^\d+:\d\d \/ \d+:\d\d$/, width + ': 값이 채워진다 — ' + got.text);
    } else {
      assert.equal(got.role, null, width + ': 넓은 화면은 안의 손잡이·단추 때문에 바깥이 slider 가 아니다');
      assert.equal(got.attr, null, width + ': 넓은 화면 바깥에는 tabindex 가 없다');
      assert.equal(await p.locator('#segTrack .grab').count(), 2, width + ': 손잡이 둘이 있다');
    }
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

// 넓은 화면 TreeWide.seg: #segTrack 안에 누를 수 있는 것(쿵 단추 · 구간 손잡이)이 있으면 바깥 slider 역할과 초점을 뺀다.
// 쿵 단추에 초점이 있을 때 ← → · Home · End 는 재생 자리나 순간을 움직이지 않는다. 손잡이 글쇠는 손잡이 값만 움직인다.
test('5.1 넓은 화면 구간 막대: 안에 누를 수 있는 것이 있으면 바깥 slider 역할과 초점을 빼고, 손잡이 글쇠는 손잡이만 움직인다(1366)', SKIP(120000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await dev.go('/v51/'); const key = await save(dev); await open51(dev, key);
  await tapPlay(p); await until(p, () => TreePage.playing && document.querySelector('#segTrack .grab.end')); await p.waitForTimeout(300);
  const outer = () => p.evaluate(() => { const e = document.getElementById('segTrack'); return { role: e.getAttribute('role'), tab: e.getAttribute('tabindex'), tabIndex: e.tabIndex, now: e.getAttribute('aria-valuenow') }; });
  assert.deepEqual(await outer(), { role: null, tab: null, tabIndex: -1, now: null }, '안에 누를 수 있는 것이 있으면 바깥은 slider 역할도 초점도 없다');
  const pin = p.locator('#segTrack .hitPin');
  assert.equal(await pin.evaluate((e) => e.tagName), 'BUTTON', '쿵 단추가 안에 있다');
  assert.match(await pin.getAttribute('aria-label'), /부터 재생$/, '쿵 단추에 읽을 이름이 있다');
  await p.evaluate(() => TreePage.rest()); await p.waitForTimeout(200);
  const state = () => p.evaluate(() => ({ time: TreePage.time, at: TreePage.at, start: TreePage.now.start, end: TreePage.now.end }));
  const beforePin = await state();
  await pin.focus();
  for (const k of ['ArrowRight', 'ArrowLeft', 'Home', 'End']) { await p.keyboard.press(k); await p.waitForTimeout(120); }
  assert.deepEqual(await state(), beforePin, '쿵 단추에 초점이 있을 때 ← → · Home · End 는 재생 자리도 순간도 움직이지 않는다');
  assert.equal(await p.evaluate(() => document.activeElement.classList.contains('hitPin')), true, '쿵 단추에 초점이 남는다');
  for (const side of ['start', 'end']) {
    const g = await p.locator('#segTrack .grab.' + side).evaluate((e) => ({ tag: e.tagName, role: e.getAttribute('role'), tab: e.tabIndex, name: e.getAttribute('aria-label'), min: e.getAttribute('aria-valuemin'), max: e.getAttribute('aria-valuemax'), now: e.getAttribute('aria-valuenow'), text: e.getAttribute('aria-valuetext') }));
    assert.deepEqual([g.role, g.tab, g.name, g.text], ['slider', 0, side === 'start' ? '시작' : '끝', side === 'start' ? '0:10' : '0:22'], side + ': 손잡이는 이름과 값이 있는 slider 이고 초점이 간다');
    assert.equal(+(g.min), side === 'start' ? 0 : 15, side + ': 최솟값');
    assert.equal(+(g.max), side === 'start' ? 14 : 60, side + ': 최댓값');
  }
  const gStart = p.locator('#segTrack .grab.start');
  const at0 = await state(), len = +(await p.locator('#segTrack .grab.end').getAttribute('aria-valuemax'));
  await gStart.focus();
  await p.keyboard.press('ArrowRight'); await until(p, () => TreePage.now.start === 11);
  assert.deepEqual(await state(), { ...at0, start: 11 }, '시작 손잡이 → 는 시작 값만 1초 옮기고 재생 자리와 순간은 그대로다');
  assert.equal(await p.evaluate(() => document.activeElement.classList.contains('grab') && document.activeElement.classList.contains('start')), true, '옮긴 뒤에도 초점이 그 손잡이에 남는다');
  assert.equal(await p.locator('#segTrack .grab.start').getAttribute('aria-valuenow'), '11', '손잡이의 지금 값이 바뀐다');
  await p.keyboard.press('Home'); await until(p, () => TreePage.now.start === 0);
  assert.equal((await state()).time, at0.time, 'Home 도 재생 자리를 움직이지 않는다');
  await p.keyboard.press('End'); await until(p, () => TreePage.now.start === 14);
  await p.keyboard.press('ArrowLeft'); await until(p, () => TreePage.now.start === 13);
  assert.deepEqual([(await state()).time, (await state()).at], [at0.time, at0.at], '← 도 손잡이만 움직인다');
  const gEnd = p.locator('#segTrack .grab.end');
  await gEnd.focus();
  await p.keyboard.press('ArrowLeft'); await until(p, () => TreePage.now.end === 21);
  await p.keyboard.press('Home'); await until(p, () => TreePage.now.end === 15);
  assert.equal((await state()).time, at0.time, '끝 손잡이 Home 도 재생 자리를 움직이지 않는다');
  await p.keyboard.press('End'); await until(p, (n) => TreePage.now.end === n, len);
  await p.keyboard.press('ArrowRight'); await p.waitForTimeout(200);
  assert.deepEqual([(await state()).time, (await state()).at, await p.evaluate(() => TreePage.now.end)], [at0.time, at0.at, len], '끝 손잡이 → 는 끝을 넘지 않고 재생 자리도 그대로다');
  assert.deepEqual(dev.errors, []); await dev.ctx.close();
});

// 구간을 고친 요청만 세고, 화면 값과 실제로 저장된 문서를 따로 확인한다.
const rangePatch = (r) => r.method() === 'PATCH' && new URL(r.url()).pathname === '/api/workspace';
async function rangeKeys(t, pair = false) {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 1366 });
  const { p } = dev;
  await dev.go('/v51/');
  const key = await save(dev);
  const other = pair ? await save(dev) : null;
  await open51(dev, key);
  await tapPlay(p);
  await until(p, () => TreePage.playing && document.querySelector('#segTrack .grab.end'));
  const end = p.locator('#segTrack .grab.end');
  await end.focus();
  const writes = [];
  p.on('request', (r) => { if (rangePatch(r)) writes.push(Date.now()); });
  const saved = () => p.waitForResponse((r) => rangePatch(r.request()), { timeout: 10000 });
  return { server, dev, key, other, p, end, writes, saved };
}

test('5.1 손잡이 연속 입력: 열 번은 바로 10초 움직이고 마지막 값만 한 번 저장한다', SKIP(60000), async (t) => {
  const { server, key, p, end, writes, saved } = await rangeKeys(t);
  const before = await end.evaluate((e) => parseFloat(e.style.left));
  for (let i = 1; i <= 10; i += 1) {
    await p.keyboard.press('ArrowRight');
    assert.equal(await end.getAttribute('aria-valuenow'), String(22 + i), i + '번째 입력이 바로 보인다');
  }
  const last = Date.now();
  assert.equal(writes.length, 0);
  assert.ok(await end.evaluate((e) => e === document.activeElement && parseFloat(e.style.left) > 0));
  assert.ok(await end.evaluate((e) => parseFloat(e.style.left)) > before);
  assert.equal(await end.getAttribute('aria-valuetext'), '0:32');
  assert.equal((await saved()).ok(), true);
  assert.ok(writes[0] - last >= 350, '손을 멈춘 뒤 저장한다');
  assert.equal((await doc(server, key)).moments[0].endSeconds, 32);
  await p.keyboard.press('Tab');
  assert.equal(writes.length, 1);
});

test('5.1 손잡이 연속 입력: 다음 순간으로 바로 가도 앞 순간에만 저장한다', SKIP(60000), async (t) => {
  const { server, key, p, writes, saved } = await rangeKeys(t);
  await p.keyboard.press('ArrowRight');
  await p.keyboard.press('ArrowRight');
  assert.equal(writes.length, 0);
  const reply = saved();
  await p.evaluate((k) => TreePage.show(k), id(1));
  assert.equal((await reply).ok(), true);
  await until(p, () => TreePage.at === 1);
  assert.equal(await p.evaluate(() => TreePage.now.end), 22);
  assert.deepEqual((await doc(server, key)).moments.slice(0, 2).map((m) => m.endSeconds), [24, 22]);
  assert.equal(writes.length, 1);
});

test('5.1 손잡이 연속 입력: 늦은 성공은 새 값을 덮지 않고 실패하면 마지막 저장 값으로 돌아온다', SKIP(60000), async (t) => {
  const { server, key, p, end, writes } = await rangeKeys(t);
  const first = Promise.withResolvers(), second = Promise.withResolvers();
  const gate = Promise.withResolvers(), reject = Promise.withResolvers();
  await p.route('**/api/workspace', async (route) => {
    if (!rangePatch(route.request())) return route.continue();
    if (writes.length === 1) {
      first.resolve();
      await gate.promise;
      return route.continue();
    }
    second.resolve();
    await reject.promise;
    await route.fulfill({ status: 500, json: { error: 'save_failed' } });
  });
  try {
    await p.keyboard.press('ArrowRight');
    await p.keyboard.press('Tab');
    await first.promise;
    await end.focus();
    await p.keyboard.press('ArrowRight');
    await p.keyboard.press('ArrowRight');
    assert.equal(await end.getAttribute('aria-valuenow'), '25');
    gate.resolve();
    await second.promise;
    assert.equal(await p.evaluate(() => TreePage.now.end), 25, '첫 답이 온 뒤에도 새 값');
    reject.resolve();
    await until(p, () => TreePage.now.end === 23 && document.querySelector('#toast:popover-open')?.textContent === T('pleaseTryAgain'));
    assert.equal(await end.getAttribute('aria-valuenow'), '23');
    assert.equal((await doc(server, key)).moments[0].endSeconds, 23);
    assert.equal(writes.length, 2);
  } finally {
    gate.resolve();
    reject.resolve();
  }
});

test('5.1 손잡이 연속 입력: 초점을 옮기면 타이머 없이 보내고 늦은 실패가 새 값을 덮지 않는다', SKIP(60000), async (t) => {
  const { server, key, p, end, writes } = await rangeKeys(t);
  const release = Promise.withResolvers();
  const second = Promise.withResolvers();
  await p.route('**/api/workspace', async (route) => {
    if (!rangePatch(route.request())) return route.continue();
    if (writes.length === 1) {
      await release.promise;
      return route.fulfill({ status: 500, json: { error: 'save_failed' } });
    }
    await second.promise;
    return route.continue();
  });
  const start = Date.now();
  await p.clock.install({ time: new Date(start) });
  await p.clock.pauseAt(new Date(start + 1000));
  try {
    await p.keyboard.press('ArrowRight');
    assert.equal(writes.length, 0);
    const first = p.waitForRequest(rangePatch, { timeout: 10000 });
    await p.keyboard.press('Tab');
    await first;
    await end.focus();
    await p.keyboard.press('ArrowRight');
    const next = p.waitForRequest(rangePatch, { timeout: 10000 });
    await p.keyboard.press('Tab');
    release.resolve();
    await next;
    assert.equal(await end.getAttribute('aria-valuenow'), '24');
    assert.equal(await p.evaluate(() => TreePage.now.end), 24);
    const reply = p.waitForResponse((r) => rangePatch(r.request()) && r.ok(), { timeout: 10000 });
    second.resolve();
    await reply;
    assert.equal((await doc(server, key)).moments[0].endSeconds, 24);
    assert.equal(writes.length, 2);
  } finally {
    release.resolve();
    second.resolve();
    await p.clock.resume();
  }
});

test('5.1 손잡이 연속 입력: 트리를 바꾸거나 홈으로 나가면 남은 값을 원래 트리에 보낸다', SKIP(60000), async (t) => {
  const { server, key, other, p, writes, saved } = await rangeKeys(t, true);
  assert.notEqual(other, key);
  await p.locator('#segTrack .grab.start').focus();
  await p.keyboard.press('ArrowRight');
  assert.equal(await p.evaluate(() => TreePage.now.start), 11);
  assert.equal(writes.length, 0);
  const reply = saved();
  await p.evaluate((id) => LT.go('/tree?t=' + id), other);
  assert.ok((await reply).ok());
  await until(p, (id) => TreePage.tree?.key === id, other);
  assert.equal((await doc(server, key)).moments[0].startSeconds, 11);
  assert.equal((await doc(server, other)).moments[0].startSeconds, 10);
  await tapPlay(p);
  await until(p, () => TreePage.playing && document.querySelector('#segTrack .grab.end'));
  await p.locator('#segTrack .grab.end').focus();
  await p.keyboard.press('ArrowRight');
  assert.equal(writes.length, 1);
  const leaving = saved();
  await p.evaluate(() => LT.go('/'));
  assert.ok((await leaving).ok());
  assert.equal((await doc(server, other)).moments[0].endSeconds, 23);
  assert.equal((await doc(server, key)).moments[0].endSeconds, 22);
  assert.equal(writes.length, 2);
});

test('5.1 손잡이 연속 입력: 문서를 떠날 때도 기다리지 않고 저장한다', SKIP(60000), async (t) => {
  const { server, dev, key, p, writes } = await rangeKeys(t);
  await p.keyboard.press('ArrowRight');
  assert.equal(writes.length, 0);
  await dev.go('/v51/');
  await until(p, () => document.documentElement.classList.contains('up'));
  assert.equal((await doc(server, key)).moments[0].endSeconds, 23);
});

test('#44 트리 안내 친구는 자리를 잡기 전에는 초점을 받지 않는다', SKIP(90000), async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
  t.after(async () => { await browser.close(); await server.close(); });
  const { save51 } = await import('./helpers/v5-server-2840-tree.mjs');
  const early = [];
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width });
    const { p } = dev;
    const key = await save51(dev, 'love', 5, '친구 ' + width);
    await p.addInitScript(() => {
      const observer = new MutationObserver(() => {
        const b = document.querySelector('#treeShape .palBody');
        if (!b || !b.getClientRects().length || getComputedStyle(b.parentElement).opacity !== '0') return;
        observer.disconnect();
        b.focus({ preventScroll: true });
        window.earlyPalFocus = b.matches(':focus');
      });
      observer.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['style', 'hidden'] });
    });
    await open51(dev, key);
    await p.waitForFunction(() => {
      const b = document.querySelector('#treeShape .palBody');
      return b && getComputedStyle(b.parentElement).opacity === '1';
    }, null, { timeout: 12000 });
    early.push(await p.evaluate(() => window.earlyPalFocus));
    const pal = p.locator('#treeShape .palBody');
    await pal.focus();
    assert.ok(await pal.evaluate((b) => b.matches(':focus')));
    assert.deepEqual(dev.errors, []);
    await dev.ctx.close();
  }
  assert.deepEqual(early, [false, false]);
});

test('#44 속마음과 댓글을 저장하면 기존 상태 영역에서 한 번만 알린다', SKIP(90000), async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
  t.after(async () => { await browser.close(); await server.close(); });
  const { save51 } = await import('./helpers/v5-server-2840-tree.mjs');
  const results = [];
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width });
    const { p } = dev;
    const key = await save51(dev, 'love', 5, '한 줄 ' + width);
    const shareId = 'share' + String(width).padStart(20, 'k');
    await server.publish({ subjectId: 'subject-a', treeId: key, shareId });
    const observe = async (p) => p.evaluate(() => {
      const box = document.querySelector('#said[role=status]');
      window.savedNotices = [];
      new MutationObserver(() => {
        if (box.textContent) window.savedNotices.push(box.textContent);
      }).observe(box, { childList: true, subtree: true, characterData: true });
    });
    const failure = async (p, field, route, method) => {
      const reject = (r) => r.request().method() === method
        ? r.fulfill({ status: 503, json: { error: 'failed' } }) : r.fallback();
      await p.route(route, reject);
      try {
        await field.press(await field.evaluate((e) => e.tagName === 'TEXTAREA') ? 'Control+Enter' : 'Enter');
        const hint = await field.evaluate((e) => e.tagName === 'TEXTAREA') ? '저장하지 못했어' : String(route).includes('comments') ? '저장됐는지 확인하지 못했어요' : '다시 시도';
        await p.locator('#toast:visible').filter({ hasText: hint }).waitFor({ timeout: 5000 });
        await p.waitForTimeout(150);
        assert.deepEqual(await p.evaluate(() => window.savedNotices), []);
      } finally {
        await p.unroute(route, reject);
      }
    };
    const notices = async (p) => {
      await p.waitForFunction(() => window.savedNotices.length > 0, null, { timeout: 2000 }).catch((e) => {
        if (e.name !== 'TimeoutError') throw e;
      });
      await p.waitForTimeout(150);
      return p.evaluate(() => window.savedNotices);
    };
    await open51(dev, key);
    if (width === 390) await p.locator('#pkBar [data-k=memo]').click(); else await p.locator('[data-strip=memo]:visible').first().click();
    const memo = width === 390 ? p.locator('#pkNote textarea') : p.locator('.ltWrite input:visible, #noteForm input:visible, #paperSlot input:visible').first();
    await memo.fill('저장할 한 줄');
    await observe(p);
    await failure(p, memo, '**/api/v5/tree-extras', 'PUT');
    await memo.fill('저장할 한 줄');
    await memo.press(width === 390 ? 'Control+Enter' : 'Enter');      // 휴대폰의 속마음 칸에서 Enter 는 줄바꿈이다
    await p.waitForFunction(() => TreePage.tree.moments.some((m) => m.memo?.includes('저장할 한 줄')));
    results.push(await notices(p));
    const reader = await device(browser, server.origin, { width, as: 'subject-b' });
    await open51(reader, shareId);
    const field = reader.p.locator('#sayText'); if (width === 390) await tapTalk(reader.p);
    await field.fill('저장할 댓글');
    await observe(reader.p);
    await failure(reader.p, field, '**/comments', 'POST');
    await field.fill('저장할 댓글');
    await field.press('Enter');
    await reader.p.waitForFunction(() => !document.getElementById('sayText').value);
    results.push(await notices(reader.p));
    assert.deepEqual([...dev.errors, ...reader.errors], []);
    await reader.ctx.close();
    await dev.ctx.close();
  }
  assert.deepEqual(results, Array.from({ length: 4 }, () => ['저장했어요']));
});

// #3213: 휴대폰 트리 화면의 나머지(32-5 · 33-2 · 34-7 · 41-6 · 50-1 · 52-3 · 54-2 · 59-2). 보이는 모양은 확정 디자인이고, 유튜브 재생기는 200px 이상이며 아무것도 덮지 않는다.
const zone = (s) => { const e = document.querySelector(s), r = e.getBoundingClientRect(), c = getComputedStyle(e, '::after'), k = getComputedStyle(e), n = (v) => parseFloat(v) || 0, on = c.content !== 'none' && c.position === 'absolute'; return { x: r.left, y: r.top, w: r.width, h: r.height, hitW: r.width - (on ? n(k.borderLeftWidth) + n(k.borderRightWidth) + n(c.left) + n(c.right) : 0), hitH: r.height - (on ? n(k.borderTopWidth) + n(k.borderBottomWidth) + n(c.top) + n(c.bottom) : 0) }; };
const playerClear = (p) => p.evaluate(() => {
  const root = document.getElementById('treeShape').lime.box.shadowRoot, f = root.querySelector('iframe'); if (!f) return null;
  // 정면에서 도는 동안에는 누름이 카드로 가게 재생기를 비워 둔다. 덮였는지는 잠깐 받게 하고 본다.
  const passes = [f, f.closest('.live')].filter(Boolean); passes.forEach((e) => { e.style.pointerEvents = 'auto'; });
  const r = f.getBoundingClientRect(), own = (x, y) => { const a = document.elementFromPoint(x, y), b = root.elementFromPoint(x, y); return !!a && (b === f || a === f); };
  const got = { w: r.width, h: r.height, in: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, clear: [[0.5, 0.5], [0.04, 0.06], [0.96, 0.06], [0.04, 0.94], [0.96, 0.94]].every(([x, y]) => own(r.left + r.width * x, r.top + r.height * y)) };
  passes.forEach((e) => { e.style.pointerEvents = ''; }); return got;
});
// 작게 돌아오면 트리를 한 번 더 그린다. 그린 뒤에 다음 모양을 고른다
const shrink = async (p) => { await press51(p, '#seeBig'); await leafUntil(p, () => !history.state?.big && !document.getElementById('treePage').matches('.held,.bigStage')); await p.waitForTimeout(600); };
test('#3213 휴대폰 트리 화면: 머리 한 줄 · 원본 보기 · 내 걸로 만들기 · 큰 지도(디자인 11판) · 심기 전 트리의 재생목록과 보드 · 정면에서 트는 전체 보기(360·390)', SKIP(240000), async (t) => {
  const { server, browser } = await start(t);
  for (const [width, height] of [[390, 844], [360, 640]]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev, shapes = ['하트', '별', '물방울', '하트', '별', '물방울'];
    await p.setViewportSize({ width, height });
    const key = await leafSave(p, '휴대폰 화면 ' + width, LEAF_MOMENTS(6, 'sc' + width).map((m, i) => ({ ...m, vertical: false, shape: shapes[i] })));
    const name = '아주 긴 트리의 이름도 한 줄에서 줄어든다', longKey = await leafSave(p, name, LEAF_MOMENTS(3, 'sl' + width));
    await dev.go('/v51/tree?t=' + longKey); await leafUntil(p, () => typeof TreePage === 'object' && !!TreePage.tree && !!document.querySelector('#pkBar')?.getClientRects().length);
    // 32-5
    const head = await p.evaluate(() => { const b = (id) => document.getElementById(id).getBoundingClientRect(), top = b('treeTop'), ids = ['treeBack', 'treeName', 'pkMore', 'treeSend'], r = ids.map(b); return { h: top.height, role: document.getElementById('treeRole').textContent, line: r.every((x) => x.width > 0 && x.top >= top.top - 1 && x.bottom <= top.bottom + 1), order: r.every((x, i) => !i || x.left >= r[i - 1].right - 1), gone: ['treeOpen', 'treeBook'].map((id) => b(id).width), over: document.documentElement.scrollWidth - innerWidth }; });
    assert.deepEqual([head.line, head.order, head.gone, head.over <= 0], [true, true, [0, 0], true], width + ': 머리는 이름 · ⋯ · 공유 한 줄이다 ' + JSON.stringify(head)); assert.ok(head.h <= 49, width + ': 머리 높이 ' + head.h);
    for (const s of ['#pkMore', '#treeSend', '#treeBack']) { const z = await p.evaluate(zone, s); assert.ok(z.hitW >= 43.5 && z.hitH >= 43.5, width + ' ' + s + ' 누름 칸 ' + JSON.stringify(z)); }
    await press51(p, '#seeMenu'); assert.deepEqual((await p.locator('#momentMenu button').allInnerTexts()).filter((x) => /나만 보기|이야기책|이름 바꾸기|트리 고치기/.test(x)), ['이름 바꾸기', '나만 보기', '이야기책', '트리 고치기 · 삭제'], width + ': 트리의 일은 ⋯ 안에 있다');
    await p.locator('#momentMenu').getByRole('button', { name: '나만 보기', exact: true }).click(); await p.locator('#treeRanges [data-range=public]').click(); if (await p.evaluate(() => localStorage.getItem('lt72.openAsked') !== '1')) await p.locator('.tbAsk .yes').click(); await leafUntil(p, () => document.getElementById('treeOpen').textContent === '모두에게 공개');
    // 34-7
    await dev.go('/v51/tree?t=' + key); await leafUntil(p, () => typeof TreePage === 'object' && !!TreePage.tree && !document.getElementById('seeOut').hidden);
    await press51(p, '#seeMenu'); assert.equal(await p.locator('#momentMenu').getByRole('button', { name: '원본 보기', exact: true }).isVisible(), true); await p.keyboard.press('Escape');
    assert.equal(await p.locator('#seeOut').getAttribute('href'), 'https://www.youtube.com/watch?v=' + VIDEO + '&t=1s', width + ': 원본 보기는 ⋯ 안에 있다');
    // 41-6
    await leafIn(p, '.core').click(); await leafUntil(p, () => Detail.open && document.querySelectorAll('#mapAll .dc').length === 6);
    await p.waitForTimeout(500);
    const map = await p.evaluate(() => { const c = [...document.querySelectorAll('#mapAll .dc')].map((e) => Math.round(new DOMMatrix(e.style.transform).e)), b = (e) => e.getBoundingClientRect(), foot = b(document.querySelector('#mapAll .mapFoot')), menu = { top: innerHeight }; return { cols: new Set(c).size, kinds: [...document.querySelectorAll('#mapAll .mapKinds button')].map((e) => e.innerText.trim()), feels: [...document.querySelectorAll('#mapAll .feelBar button:not(.ordGo,.feelMany)')].map((e) => e.innerText.replace(/\s+/g, ' ')), side: document.querySelector('#mapAll .mapSide').hidden, foot: foot.bottom <= menu.top + 1 && foot.left >= 0 && foot.right <= innerWidth + 1 }; });
    assert.deepEqual([map.cols, map.kinds, map.feels[0], map.feels.length, map.side, map.foot], [2, ['둥글게', '감정별', '차례로'], '모두 6', 4, true, true], width + ': 큰 지도 ' + JSON.stringify(map));
    await p.locator('#mapAll .feelBar button:not(.ordGo,.feelMany)').nth(1).click(); assert.equal(await p.locator('#mapAll .dc.away').count(), 4, width + ': 누른 느낌의 순간만 또렷하다');
    await p.locator('#mapAll .feelBar button:not(.ordGo,.feelMany)').first().click(); assert.equal(await p.locator('#mapAll .dc.away').count(), 0);
    await p.locator('#mapAll .mapShut').click(); await leafUntil(p, () => !Detail.open && !history.state?.big);
    // 50-1 · 54-2: 작은 판과 [전체 보기]는 심기 전 트리에 남아 있다
    await draftTree51(p, { moments: LEAF_MOMENTS(6, 'sc' + width).map((m, i) => ({ ...m, vertical: false, shape: shapes[i] })) });
    await phoneShape(p, 'list'); assert.equal(Math.round(await leafIn(p, '.thumb').first().evaluate((e) => e.offsetWidth)), 104); await press51(p, '#seeBig'); await leafIn(p, '.list.full').waitFor(); await p.waitForTimeout(500);
    const thumb = await leafIn(p, '.thumb').first().evaluate((e) => [Math.round(e.offsetWidth), Math.round(e.offsetHeight)]); assert.deepEqual(thumb, [178, 100], width + ': 전체 보기의 그림');
    await shrink(p);
    await p.waitForTimeout(500); await phoneShape(p, 'board'); await leafIn(p, '.tools button').first().waitFor();
    const tool = await leafIn(p, '.tools button').evaluateAll((l) => l.map((e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e, '::after'), n = parseFloat; return { t: e.innerText.trim(), y: Math.round(r.top), h: r.height, x: r.left + n(c.left), r: r.right - n(c.right), top: r.top + n(c.top), b: r.bottom - n(c.bottom), in: e.querySelector('span').getBoundingClientRect().right <= r.right }; }));
    assert.deepEqual(tool.map((x) => x.t), ['메모지', '글', '바탕', '핀', '실', '감정', '되돌리기', '자리대로 차례'], width + ': 보드 도구의 이름');
    assert.ok(tool.every((x) => x.in && Math.abs(x.h - 30) < 1 && x.r - x.x >= 43.5 && x.b - x.top >= 43.5), width + ': 도구의 누름 칸 ' + JSON.stringify(tool)); if (width === 390) assert.equal(new Set(tool.map((x) => x.y)).size, 2, '두 줄');
    for (let i = 0; i < tool.length; i += 1) for (const b of tool.slice(i + 1)) assert.ok(Math.min(tool[i].r, b.r) - Math.max(tool[i].x, b.x) < 1 || Math.min(tool[i].b, b.b) - Math.max(tool[i].top, b.top) < 1, width + ': 도구의 누름 칸이 겹치지 않는다 ' + tool[i].t + ' ' + b.t);
    // 52-3 · 59-2
    await p.emulateMedia({ reducedMotion: 'no-preference' });
    for (const id of ['index', 'statue']) {
      await phoneShape(p, id); await press51(p, '#seeBig'); await leafUntil(p, () => document.getElementById('treePage').classList.contains('held') && TreePage.playing); await p.waitForTimeout(700);
      const box = await p.evaluate(() => { const r = document.getElementById('treeShape').getBoundingClientRect(), b = document.getElementById('seeTop').getBoundingClientRect(); return { x: r.left, w: r.width, h: r.height, under: b.top >= r.bottom - 1, over: document.documentElement.scrollWidth - innerWidth }; }), film = await playerClear(p);
      assert.deepEqual([box.x, box.w, box.under, box.over <= 0], [0, width, true, true], width + ' ' + id + ': 판이 화면 폭을 다 쓰고 단추는 그 아래다 ' + JSON.stringify(box)); assert.ok(box.h >= height * 0.6, width + ' ' + id + ': 판의 높이 ' + box.h);
      assert.ok(film && film.h >= 199.5 && film.w >= 355 && film.in && film.clear, width + ' ' + id + ': 재생기는 200px 이상이고 아무것도 덮지 않는다 ' + JSON.stringify(film));
      assert.deepEqual(await p.evaluate(() => [(window.__yt?.players || []).filter((x) => !x.destroyed).length, (window.__yt?.players || []).filter((x) => !x.destroyed).every((x) => (x.opts.playerVars || {}).mute === 1)]), [1, true], width + ' ' + id + ': 재생기 하나가 소리 없이 돈다');
      await shrink(p);
    }
    // 33-2: 남의 트리
    const shareId = 'share' + String(width).repeat(7).slice(0, 20); await server.publish({ subjectId: 'subject-a', treeId: key, shareId });
    const other = await device(browser, server.origin, { width, as: 'subject-b' }), q = other.p; await other.go('/v51/tree?t=' + shareId); await leafUntil(q, () => typeof TreePage === 'object' && !!TreePage.tree && !document.getElementById('treeMine').hidden);
    await q.locator('#pkTake').waitFor(); const make = await q.evaluate(() => { const b = (id) => document.getElementById(id).getBoundingClientRect(), m = b('pkTake'), top = b('treeTop'); return [document.getElementById('pkTake').textContent, m.top >= top.top - 1 && m.bottom <= top.bottom + 1, document.getElementById('seeAdd').getClientRects().length, document.getElementById('pkPlus')?.getClientRects().length || 0]; });
    assert.deepEqual(make, ['내 걸로', true, 0, 0], width + ': [내 걸로]는 머리줄에 있다');
    const mk = await q.evaluate(zone, '#pkTake'); assert.ok(mk.hitH >= 43.5, JSON.stringify(mk));
    assert.deepEqual([...dev.errors, ...other.errors], [], width + ' 화면 오류 0'); await other.ctx.close(); await dev.ctx.close();
  }
});

test('#3213 휴대폰의 작은 판: 색 고르는 줄이 순간을 덮지 않는다(나무 · 꽃 나무 · 밤 덩굴, 30개와 300개, 360)', SKIP(150000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 390 }), { p } = dev;
  for (const n of [30, 300]) {
    for (const [width, height] of [[360, 640]]) {
      await p.setViewportSize({ width, height }); await draftTree51(p, { moments: LEAF_MOMENTS(n, 'mn' + n) }); await leafUntil(p, () => typeof TreePage === 'object' && !!TreePage.tree && !!document.getElementById('treeShape').lime);
      for (const id of ['love', 'bloom', 'vine']) {
        await phoneShape(p, id);
        const v = await p.evaluate(() => { const r = document.getElementById('treeShape').lime.box.shadowRoot, b = (e) => e.getBoundingClientRect(), row = b(r.querySelector('.variant')), box = b(r.querySelector('.canvas')), nodes = [...r.querySelectorAll('.node')]; return { n: nodes.length, hit: nodes.filter((e) => { const q = b(e); return Math.min(q.right, row.right) - Math.max(q.left, row.left) > 0.5 && Math.min(q.bottom, row.bottom) - Math.max(q.top, row.top) > 0.5; }).map((e) => e.dataset.pick), out: nodes.filter((e) => b(e).bottom > box.bottom + 1 || b(e).top < box.top - 1).length }; });
        assert.deepEqual(v, { n: 30, hit: [], out: 0 }, width + '×' + height + ' ' + n + '개 ' + id);
      }
    }
  }
  assert.deepEqual(dev.errors, []);
});
