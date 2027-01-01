// #3213 5.1 순간 화면을 확정 디자인 11판으로: 영상의 자리, 속마음(모양 · 고치기 · 모아 보기), 흐르는 댓글과 초, 다음 영상 준비, 열 때만 받는 파일.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { REQUIRE, LANGS5, auditHitOwners } from './helpers/v5-server-2840.mjs';
import { reelWorld, openReel, toMoment, THEIRS, MINE } from './helpers/v51-reel11.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #2840 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #2840 화면 시험을 건너뜀'; }
const opts = { skip: REQUIRE ? false : skip, timeout: 120000 };
const [T1, T2] = THEIRS.map((m) => m.momentKey), [M1, M2, M3] = MINE.map((m) => m.momentKey);
const rect = (p, q) => p.evaluate((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map((v) => Math.round(v)); }, q);
const bare = (p) => p.evaluate(() => { const slot = document.getElementById('rlSlot'), r = slot.getBoundingClientRect(); return [[.02, .02], [.5, .02], [.98, .02], [.02, .5], [.5, .5], [.98, .5], [.02, .98], [.5, .98], [.98, .98]].map(([x, y]) => document.elementFromPoint(r.x + r.width * x, r.y + r.height * y)).filter((e) => !slot.contains(e)).map((e) => (e ? e.id || e.className || e.tagName : '화면 밖')); });
const press = (p, id) => p.evaluate((id) => document.getElementById(id).click(), id);
// 판이 닫히면 영상 칸이 커진다. 새 크기로 한 번 그려진 뒤에 민다
const shut = (p) => p.evaluate(async () => { document.querySelector('#rlPanel header .plain').click(); for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame); });
// 디자인 크기 그대로 둔 것: 종이 위의 작은 단추, 가수 고르기, 휴대폰 한 줄(46px)에 두 줄로 놓인 [속마음] 표시와 트리 이름. 넓힐 자리가 없어 이웃과 겹치지 않는 만큼만 넓혔다
const ASIS = '#rlNote *,.chip,.rlHas,#rlTreeGo';
const REEL_FILES = ['reel-view.js', 'reel12.js', 'look12.js', 'reel-film.js', 'reel-words.js', 'reel12.css'];

test('#3213 11판 새 화면 파일은 순간 화면을 처음 열 때 받고, 못 받으면 다시 시도할 수 있다', opts, async (t) => {
  const w = await reelWorld(t, chromium), { a } = w, { p } = a, got = [];
  p.on('request', (r) => { const f = new URL(r.url()).pathname.split('/').pop().replace(/^_[0-9a-f]{8}\./, ''); if (REEL_FILES.includes(f)) got.push(f); });
  await a.go('/v51/'); await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 }); await p.waitForTimeout(400);
  assert.deepEqual(got, [], '대문에서는 받지 않는다');
  let broken = true; await a.ctx.route('**/v51/{,_*.}reel12.css', (r) => (broken ? r.abort() : r.fallback()));
  await p.evaluate(() => LT.go('/reel')); await p.locator('#rlDone button').waitFor({ timeout: 10000 });
  assert.equal(await p.locator('#rlDone p').getAttribute('role'), 'status'); assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#rlCard :is(a,button)')].filter((n) => n.getClientRects().length && getComputedStyle(n).visibility === 'visible').map((n) => n.id || n.textContent)), ['rlGrid', '다시 시도'], '모양을 받기 전에는 돌아가기와 다시 시도만 보인다'); broken = false;
  await p.locator('#rlDone button').click(); await p.waitForFunction(() => !!Reel.now && getComputedStyle(document.getElementById('rlStage')).visibility === 'visible', null, { timeout: 15000 });
  assert.deepEqual([...new Set(got)].sort(), [...REEL_FILES].sort()); assert.deepEqual(a.errors, []);
});

test('#3213 11판 자리: 재생기는 200×200 이상이고 위에 아무것도 없으며, 판을 열면 비켜 선다. 누르는 자리는 44px', opts, async (t) => {
  const w = await reelWorld(t, chromium), { a } = w, { p } = a;
  await p.evaluate(() => { localStorage.setItem('lt72.rlHint', '1'); localStorage.setItem('lt72.reelMemo', '1'); });
  for (const [W, H] of [[360, 640], [390, 844], [768, 1024], [844, 390], [1024, 768], [1366, 900]]) {
    await p.setViewportSize({ width: W, height: H }); await openReel(a, '/v51/reel?memo=1');
    for (const key of [T1, T2, M1]) {
      await toMoment(p, key); const tag = W + '×' + H + ' ' + key, slot = await rect(p, '#rlSlot');
      assert.ok(slot[2] >= 200 && slot[3] >= 200, tag + ' 재생기 ' + slot); assert.deepEqual(await bare(p), [], tag + ': 재생기 위');
      const hits = await p.evaluate(auditHitOwners, { within: '#reel', skip: ASIS }); assert.deepEqual([hits.small, hits.misses, hits.overlaps], [[], [], []], tag + ': 누름 칸 ');
      const note = await p.evaluate(() => [...document.querySelectorAll('#rlNote button,.rlHas,#rlTreeGo')].filter((b) => b.checkVisibility()).filter((b) => { const r = b.getBoundingClientRect(); return !b.contains(document.elementFromPoint(Math.min(r.x + r.width / 2, r.x + 90), r.y + r.height / 2)); }).map((b) => b.ariaLabel || b.textContent)); assert.deepEqual(note, [], tag + ': 눌리지 않는 단추');
      for (const id of ['rl_talk', 'rlWho', 'rlRange']) {
        await press(p, id); await p.waitForFunction(() => !document.getElementById('rlPanel').hidden); const s = await rect(p, '#rlSlot'), n = await rect(p, '#rlPanel');
        assert.ok(s[2] >= 200 && s[3] >= 200, tag + ' ' + id + ' 재생기 ' + s); assert.deepEqual(await bare(p), [], tag + ' ' + id + ': 판이 재생기를 덮지 않는다');
        assert.ok(n[0] >= 0 && n[0] + n[2] <= W && n[1] + n[3] <= H + 1 && n[3] >= 180, tag + ' ' + id + ' 판 ' + n); await shut(p);
      }
      assert.deepEqual(await rect(p, '#rlSlot'), slot, tag + ': 닫으면 제자리');
      // 눕힌 화면의 트리 줄은 글 아래 20px 까지 눌린다(누름 높이 44)
      if (H < 500 && await p.locator('#rlTreeGo').isVisible()) assert.equal(await p.evaluate(() => { const r = document.getElementById('rlTreeGo').getBoundingClientRect(); return !!document.elementFromPoint(r.x + 10, r.y + 43)?.closest('#rlTreeGo'); }), true, tag + ': 트리 줄 누름 높이');
    }
  }
  // 넓은 화면: 접고 펴도 영상과 단추가 움직이지 않는다
  await toMoment(p, T1); const at = async () => [await rect(p, '#rlSlot'), await rect(p, '#rlActs'), await rect(p, '#rlSteps')], open = await at();
  await p.locator('#rlFold').click(); await p.waitForFunction(() => document.getElementById('rlMemo').hidden); assert.deepEqual(await at(), open); assert.deepEqual(a.errors, []);
});

test('#3213 11판 늦게 온 남의 속마음과 댓글이 영상을 밀지 않는다', opts, async (t) => {
  const w = await reelWorld(t, chromium), { a } = w, { p } = a; let let1; const wait = new Promise((ok) => { let1 = ok; });
  await a.ctx.route('**/api/v5/tree-extras?shareId=*', async (r) => { await wait; await r.fallback(); });
  await a.go('/v51/moments'); await p.waitForFunction(() => typeof Door === 'object' && typeof Reel === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 15000 }); await p.evaluate(({ share }) => LT.go('/reel', { range: { kind: 'tree', key: share } }), { share: w.share });
  await p.waitForFunction(() => !!Reel.now, null, { timeout: 15000 }); await toMoment(p, T2); const before = await rect(p, '#rlSlot'); assert.equal(await p.locator('#rlNote').isVisible(), false);
  let1(); await p.locator('#rlNote').waitFor({ timeout: 8000 }); assert.deepEqual(await rect(p, '#rlSlot'), before); assert.deepEqual(a.errors, []);
});

test('#3213 11판 속마음: 그 자리에서 고치고 삭제하고 적으며, 고른 모양과 종류가 다른 기기에서도 같다', opts, async (t) => {
  const w = await reelWorld(t, chromium), { a } = w, { p } = a;
  await openReel(a, '/v51/reel?memo=1', M1); assert.match(await p.locator('#rlFold').textContent(), /속마음/); assert.doesNotMatch(await p.locator('#reel').innerText(), /메모/);
  assert.equal(await p.locator('#rlFold').getAttribute('aria-expanded'), 'false'); await p.locator('#rlFold').click(); assert.equal(await p.locator('#rlMemo > p').textContent(), MINE[0].memo);
  // 모양과 종류
  await p.locator('#rlMemo [data-pick="shape:letter"]').click(); assert.equal(await p.locator('#rlMemo').getAttribute('data-view'), 'letter');
  await p.locator('#rlMemo [data-pick="shape:letter"]').click(); await p.locator('#rlMemo [data-pick="kind:sky"]').click(); assert.equal(await p.locator('#rlMemo').getAttribute('data-paper'), 'sky');
  await p.waitForFunction(async (k) => JSON.stringify((await ServerApi.extrasNow(Reel.now.t.key))?.looks?.mv?.[k]) === '["letter","sky"]', M1, { timeout: 8000 });
  // 고치기: 저장은 전과 같은 속마음 칸에
  await p.locator('.rnPen:not(.rnBin)').click(); await p.locator('#rlMemo textarea').fill('새로 쓴 속마음'); await p.keyboard.press('Control+Enter');
  await p.waitForFunction(() => document.querySelector('#rlMemo > p')?.textContent === '새로 쓴 속마음');
  // 다른 순간: 전광판으로 바꾸면 글이 영상 아래에 나오고 재생기는 그대로 비어 있다
  await toMoment(p, M2); await p.locator('#rlMemo [data-pick="shape:sub"]').click(); await p.locator('#rlSub b').waitFor(); assert.equal(await p.locator('#rlSub').textContent(), MINE[1].memo); assert.deepEqual(await bare(p), []);
  const [s, q] = [await rect(p, '#rlSub'), await rect(p, '#rlSlot')]; assert.ok(s[1] >= q[1] + q[3], '전광판은 재생기 아래 ' + [s, q]);
  await p.waitForFunction(async (k) => (await ServerApi.extrasNow(Reel.now.t.key))?.looks?.mv?.[k]?.[0] === 'sub', M2, { timeout: 8000 });
  // 다른 기기
  const c = await w.device(); await c.p.evaluate(() => localStorage.setItem('lt72.reelMemo', '1')); await openReel(c, '/v51/reel?memo=1', M1);
  assert.deepEqual(await c.p.evaluate(() => { const m = document.getElementById('rlMemo'); return [m.querySelector('p').textContent, m.dataset.view, m.dataset.paper]; }), ['새로 쓴 속마음', 'letter', 'sky']);
  await toMoment(c.p, M2); assert.equal(await c.p.locator('#rlSub').getAttribute('data-view'), 'sub');
  // 삭제와 되돌리기
  await toMoment(c.p, M1); await c.p.locator('.rnBin').click(); await c.p.waitForFunction(() => document.getElementById('rlNote').classList.contains('blank'));
  await c.p.locator('#toast button').click(); await c.p.waitForFunction(() => document.querySelector('#rlMemo > p')?.textContent === '새로 쓴 속마음');
  assert.deepEqual([a.errors, c.errors], [[], []]);
});

test('#3213 11판 속마음이 없는 내 순간에는 [속마음 적기]가 있고 적으면 다른 기기에도 있다. 긴 댓글은 접혀 있다가 펼친다', opts, async (t) => {
  const w = await reelWorld(t, chromium, { said: ['가나다라마바사 '.repeat(40).trim()] }), { a } = w, { p } = a, share = 'shareM' + 'M'.repeat(20);
  await w.server.publish({ subjectId: 'subject-a', treeId: w.mine, shareId: share }); await a.go('/v51/moments'); await p.waitForFunction(() => typeof Door === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 15000 });
  await p.evaluate((key) => LT.go('/reel', { range: { kind: 'tree', key } }), share); await p.waitForFunction((k) => Reel.list.some((x) => x.m.momentKey === k), M3, { timeout: 15000 }); await toMoment(p, M3);
  assert.equal(await p.locator('#rlFold').textContent(), '속마음 적기'); assert.equal(await p.locator('.rnBin').isVisible(), false); await p.locator('#rlFold').click(); await p.locator('#rlMemo textarea').fill('처음 적은 속마음'); await p.locator('.rmSave').click();
  await p.waitForFunction(() => document.querySelector('#rlMemo > p')?.textContent === '처음 적은 속마음'); await p.waitForFunction(() => sessionStorage.getItem('lt51.reelText') === null);
  const c = await w.device(); assert.equal(await c.p.evaluate((k) => Store.trees.flatMap((x) => x.moments).find((m) => m.momentKey === k).memo, M3), '처음 적은 속마음');
  await openReel(a, '/v51/reel?memo=1', T1); await press(p, 'rl_talk'); const more = p.locator('#rlPanel .talkActs button[aria-expanded]', { hasText: '더 보기' }); await more.waitFor(); const h = () => p.evaluate(() => document.querySelector('#rlPanel .talkBody p').offsetHeight), was = await h(); await more.click(); assert.ok(await h() > was);
  assert.deepEqual([a.errors, c.errors], [[], []]);
});

test('#3213 11판 속마음이 저장되지 않으면 쓴 글이 칸에 남고, 새로 열어도 남아 있다', opts, async (t) => {
  const w = await reelWorld(t, chromium), { a } = w, { p } = a; let cut = false;
  await a.ctx.route('**/api/workspace**', (r) => (cut && r.request().method() !== 'GET' ? r.abort() : r.fallback()));
  await openReel(a, '/v51/reel?memo=1', M1); cut = true;
  await p.locator('.rnPen:not(.rnBin)').click(); await p.locator('#rlMemo textarea').fill('끊긴 사이에 쓴 글'); await p.locator('.rmSave').click();
  await p.locator('#toast').filter({ hasText: /./ }).waitFor(); await p.waitForFunction(() => document.querySelector('#rlMemo textarea')?.value === '끊긴 사이에 쓴 글', null, { timeout: 15000 });
  cut = false; await openReel(a, '/v51/reel?memo=1', M1); assert.equal(await p.locator('#rlMemo > p').textContent(), MINE[0].memo, '저장된 글은 전 그대로다');
  await p.locator('.rnPen:not(.rnBin)').click(); assert.equal(await p.locator('#rlMemo textarea').inputValue(), '끊긴 사이에 쓴 글'); await p.locator('.rmSave').click();
  await p.waitForFunction(() => document.querySelector('#rlMemo > p')?.textContent === '끊긴 사이에 쓴 글'); await p.waitForFunction(() => sessionStorage.getItem('lt51.reelText') === null);
  const c = await w.device(); await openReel(c, '/v51/reel?memo=1', M1); assert.equal(await c.p.evaluate(() => document.getElementById('rlMemo').textContent || Store.trees.flatMap((x) => x.moments).find((m) => m.memo === '끊긴 사이에 쓴 글')?.memo), '끊긴 사이에 쓴 글');
  assert.deepEqual(a.errors, []);
});

test('#3213 11판 남의 속마음은 주인이 보이게 켠 트리에서만: 끈 트리는 표시도 글도 없고 모아 보기에도 없다', opts, async (t) => {
  const on = await reelWorld(t, chromium, { looks: { mv: { [T1]: ['tv', 'heart'] } } });
  await openReel(on.a, '/v51/reel?memo=1'); assert.deepEqual((await on.a.p.evaluate(() => Reel.list.map((x) => x.m.momentKey))).sort(), [T1, T2, M1, M2].sort());
  await toMoment(on.a.p, T1); assert.equal(await on.a.p.locator('.rnPen:visible').count(), 0, '남의 것은 고칠 수 없다'); await on.a.p.locator('#rlFold').click();
  assert.deepEqual(await on.a.p.evaluate(() => { const s = document.getElementById('rlSub'); return [s.dataset.view, s.dataset.tv]; }), ['tv', 'heart'], '주인이 고른 모양 그대로');
  // 보는 범위에서 고르면 주소에도 남는다
  await openReel(on.a, '/v51/reel'); assert.ok(!(await on.a.p.evaluate(() => Reel.list.some((x) => x.t.inner))), '모아 보기가 아니면 나만 보는 트리는 넣지 않는다');
  await press(on.a.p, 'rlRange'); await on.a.p.locator('#rlPanel .row', { hasText: '속마음 있는 순간만' }).click(); await on.a.p.waitForFunction(() => location.search === '?memo=1' && Reel.list.length === 4, null, { timeout: 10000 });
  const off = await reelWorld(t, chromium, { memoOpen: false }), { p } = off.a;
  await openReel(off.a, '/v51/reel?memo=1'); assert.deepEqual((await p.evaluate(() => Reel.list.map((x) => x.m.momentKey))).sort(), [M1, M2].sort());
  await p.evaluate((key) => LT.go('/reel', { range: { kind: 'tree', key } }), off.share); await p.waitForFunction((k) => Reel.list.some((x) => x.m.momentKey === k), T1, { timeout: 10000 }); await toMoment(p, T1); await p.waitForTimeout(500);
  assert.equal(await p.locator('#rlNote').isVisible(), false); assert.ok(!(await p.content()).includes('심장이 멈췄다'), '화면 어디에도 글이 없다');
  assert.ok(!JSON.stringify(await p.evaluate(() => Reel.list.map((x) => [x.m, x.t]))).includes('심장이 멈췄다'), '받은 자료에도 없다'); assert.deepEqual([on.a.errors, off.a.errors], [[], []]);
});

test('#3213 11판 댓글: 쓰기 시작한 초가 함께 저장되고, 그 초를 누르면 그 장면으로 가고, 그 초에 흐른다', opts, async (t) => {
  const w = await reelWorld(t, chromium), { a } = w, { p } = a; await p.evaluate(() => localStorage.setItem('lt72.rlHint', '1'));
  await openReel(a, '/v51/reel?memo=1', T1); await p.waitForFunction(() => Reel.film.on && Reel.film.playing());
  // 흐르기: 초가 있는 말은 그 초가 되기 전에는 나오지 않는다
  await p.waitForFunction(() => [...document.querySelectorAll('.rfSay')].some((n) => n.textContent === '여기 표정 진짜 최고'), null, { timeout: 15000 });
  assert.ok(await p.evaluate(() => Reel.film.time) >= 11.8); assert.equal(await p.evaluate(() => [...document.querySelectorAll('.rfSay')].some((n) => n.textContent.includes('손짓 하나까지'))), false); assert.deepEqual(await bare(p), []);
  await p.evaluate(() => Reel.film.seek(20)); await p.waitForFunction(() => [...document.querySelectorAll('.rfSay')].some((n) => n.textContent === '손짓 하나까지 다 보여'), null, { timeout: 15000 });
  await p.locator('#rlFlowSw button').click(); await p.locator('.rlTwPop [data-k=off]').click(); await p.waitForFunction(() => document.getElementById('rlFlow').hidden); assert.equal(await p.evaluate(() => localStorage.getItem('lt72.flow')), '0', '트리 화면의 흐르는 댓글과 같은 기억');
  // 판: 초가 적힌 것이 차례대로 먼저
  await press(p, 'rl_talk'); await p.waitForFunction(() => document.querySelectorAll('#rlPanel .talkTop').length === 3);
  assert.deepEqual(await p.locator('#rlPanel .talkTop').evaluateAll((l) => l.map((n) => [n.querySelector('.spot')?.textContent || '', n.querySelector('p').textContent])), [['0:12', '여기 표정 진짜 최고'], ['0:20', '손짓 하나까지 다 보여'], ['', '이 장면 보려고 하루를 견뎠다']]);
  await p.locator('#rlPanel .spot').first().click(); await p.waitForFunction(() => Reel.film.time < 14 && Reel.film.time >= 11.6);
  // 쓰던 글은 판을 닫아도 남는다
  await p.locator('#rlSay').fill('초를 찍은 말'); const sec = await p.locator('.tcSec').textContent(); assert.match(sec, /^0:1\d$/); await shut(p); await press(p, 'rl_talk'); assert.equal(await p.locator('#rlSay').inputValue(), '초를 찍은 말');
  await p.locator('#rlSay').press('Enter'); await p.locator('#rlPanel .talkTop', { hasText: '초를 찍은 말' }).locator('.spot').waitFor(); assert.equal(await p.locator('#rlSay').inputValue(), '');
  const readRow = (text) => p.evaluate(async ({ share, key, text }) => { const r = (await account.comments(share, key)).find((x) => x.text === text); return r ? { text: r.text, sec: r.sec } : null; }, { share: w.share, key: T1, text });
  const saved = await readRow('초를 찍은 말'); assert.ok(saved && typeof saved.sec === 'number' && saved.sec >= 10 && saved.sec < 20, '서버에는 초가 글과 따로 남는다 ' + JSON.stringify(saved));
  // 고치기: 글만 바꾸고 초는 그대로다
  const mine = p.locator('#rlPanel .talkTop', { hasText: '초를 찍은 말' }); await mine.locator('.talkEdit').click();
  await p.locator('#rlPanel .talkEditForm textarea').fill('고친 초 말'); await p.locator('#rlPanel .talkEditForm button[type=submit]').click();
  await p.locator('#rlPanel .talkTop', { hasText: '고친 초 말' }).locator('.spot').waitFor();
  const edited = await readRow('고친 초 말'); assert.equal(edited?.sec, saved.sec, '고친 뒤에도 초는 그대로다 ' + JSON.stringify(edited));
  assert.equal(await p.locator('#rlPanel .talkTop', { hasText: '고친 초 말' }).locator('p').textContent(), '고친 초 말');
  // 옛 댓글(글 속 초)은 그대로 보이고 눌러진다
  assert.equal(await p.locator('#rlPanel .talkTop', { hasText: '여기 표정 진짜 최고' }).locator('.spot').count(), 1, '옛 댓글의 초는 글에서 떼어 보인다');
  const legacy = await p.evaluate(async ({ share, key }) => { const r = (await account.comments(share, key)).find((x) => x.text.startsWith('0:12 ')); return r ? { text: r.text, sec: r.sec } : null; }, { share: w.share, key: T1 }); assert.deepEqual(legacy, { text: '0:12 여기 표정 진짜 최고', sec: null }, '옛 댓글은 글 속 초와 빈 초 칸 그대로다');
  // ✕ 를 누르면 초 없이
  await p.locator('.tcOff').click(); await p.locator('#rlSay').fill('영상 전체에 남긴 말'); await p.locator('#rlSay').press('Enter'); const row = p.locator('#rlPanel .talkTop', { hasText: '영상 전체에 남긴 말' }); await row.waitFor(); assert.equal(await row.locator('.spot').count(), 0);
  // 다시 보내기: 첫 요청이 실패해도 같은 열쇠·같은 초로 한 번만 저장한다
  const posts = []; let failOnce = true;
  await a.ctx.route('**/api/community/**/comments', async (route) => {
    const req = route.request(); if (req.method() !== 'POST') return route.fallback();
    posts.push({ key: req.headers()['idempotency-key'], body: req.postDataJSON() });
    if (failOnce) { failOnce = false; return route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }); }
    return route.fallback();
  });
  await p.locator('#rlSay').fill('다시 보낼 초 말'); await p.locator('.tcSec').click(); await p.locator('#rlSay').press('Enter');
  for (let i = 0; i < 100 && posts.length < 1; i++) await p.waitForTimeout(50);
  await p.waitForFunction(() => (document.getElementById('toast')?.textContent || '').includes('저장됐는지'), null, { timeout: 10000 });
  assert.equal(posts.length, 1); await p.locator('#rlSay').press('Enter');
  await p.locator('#rlPanel .talkTop', { hasText: '다시 보낼 초 말' }).locator('.spot').waitFor();
  for (let i = 0; i < 100 && posts.length < 2; i++) await p.waitForTimeout(50);
  assert.equal(posts.length, 2); assert.equal(posts[0].key, posts[1].key, '다시 보내기는 같은 열쇠');
  assert.equal(posts[0].body.body, '다시 보낼 초 말'); assert.deepEqual(posts[1].body, posts[0].body);
  assert.equal(typeof posts[0].body.sec, 'number');
  const retried = await p.evaluate(async ({ share, key }) => (await account.comments(share, key)).filter((x) => x.text === '다시 보낼 초 말'), { share: w.share, key: T1 });
  assert.equal(retried.length, 1, '한 번만 저장된다'); assert.equal(retried[0].sec, posts[0].body.sec);
  assert.deepEqual(a.errors, []);
});

test('#3213 11판 다음 영상을 뒤에서 준비해, 넘길 때 새로 불러오지 않고 바로 이어진다. 못 트는 영상은 건너뛴다', opts, async (t) => {
  const w = await reelWorld(t, chromium), { a } = w, { p } = a; await openReel(a, '/v51/reel?memo=1'); await p.evaluate(() => { while (Reel.list.indexOf(Reel.now) > 0) return; });
  await p.waitForFunction(() => window.__yt.loads.some((x) => x.video === Reel.list[1].m.id), null, { timeout: 15000 });
  assert.deepEqual(await p.evaluate(() => { const n = document.getElementById('rlNext'), s = getComputedStyle(n); return [n.inert, s.opacity, s.pointerEvents, [...document.querySelectorAll('#rlSlot iframe')].length]; }), [true, '0', 'none', 1], '뒤 칸은 보이지 않고 누를 수 없다');
  const next = await p.evaluate(() => Reel.list[1].m.id), count = () => p.evaluate((id) => window.__yt.loads.filter((x) => x.video === id).length, next), before = await count();
  await press(p, 'rlDown'); await p.waitForFunction((id) => Reel.now.m.id === id && document.querySelector('#rlSlot iframe')?.dataset.video === id && Reel.film.playing(), next, { timeout: 6000 }); assert.equal(await count(), before, '넘길 때 다시 부르지 않는다'); assert.deepEqual(await bare(p), []);
  // 준비하다 알게 된 못 트는 영상
  await p.evaluate(() => { window.__yt.fail = [Reel.list[2].m.id]; window.bad = Reel.list[2].m.momentKey; }); await openReel(a, '/v51/reel?memo=1');
  const list = await p.evaluate(() => Reel.list.map((x) => x.m.id)); await p.evaluate((id) => { window.__yt.fail = [id]; }, list[2]); await press(p, 'rlDown'); await p.waitForFunction((id) => !Reel.list.some((x) => x.m.id === id), list[2], { timeout: 15000 });
  assert.equal(await p.evaluate(() => Reel.now.m.id), list[1], '보던 순간은 그대로다');
  // 속마음의 종류를 고르던 채로도, 적던 채로도 준비된 다음 영상으로 넘어간다
  await p.evaluate(() => { window.__yt.fail = []; localStorage.setItem('lt72.reelMemo', '1'); }); const share = 'shareM' + 'M'.repeat(20); await w.server.publish({ subjectId: 'subject-a', treeId: w.mine, shareId: share });
  await openReel(a); await p.evaluate((key) => LT.go('/reel', { range: { kind: 'tree', key } }), share);
  for (const busy of ['#rlMemo [data-pick^="shape:"][aria-pressed=true]', '.rnPen:not(.rnBin)']) {
    await p.waitForFunction(() => Reel.now && Reel.list.length === 4 && Reel.list.every((x) => /0{6}1\d$/.test(x.m.momentKey)), null, { timeout: 15000 }); await toMoment(p, M1); assert.equal(await p.evaluate(() => Reel.list.indexOf(Reel.now)), 0);
    await p.waitForFunction(() => Reel.film.set, null, { timeout: 15000 }); await p.locator(busy).click({ timeout: 5000 }); await press(p, 'rlDown'); await p.waitForFunction((k) => Reel.now?.m.momentKey === k, M2, { timeout: 4000 });
  }
  assert.deepEqual(a.errors, []);
});

test('#3213 11판 자판: 판을 열면 제목으로, 닫으면 연 단추로 돌아오고, 화살표로 넘기며, 재생 단추는 초점이 닿을 때 보인다', opts, async (t) => {
  const w = await reelWorld(t, chromium), { a } = w, { p } = a; await openReel(a, '/v51/reel?memo=1', M1); const active = () => p.evaluate(() => document.activeElement.id || document.activeElement.tagName);
  await p.locator('#rl_talk').focus(); await p.keyboard.press('Enter'); await p.waitForFunction(() => !document.getElementById('rlPanel').hidden); assert.equal(await active(), 'H3'); await p.keyboard.press('Escape'); assert.equal(await active(), 'rl_talk');
  assert.deepEqual(await p.evaluate(() => { const see = () => getComputedStyle(document.getElementById('rlNote')).visibility; const out = [see()]; document.getElementById('rl_talk').click(); out.push(see()); document.querySelector('#rlPanel header .plain').click(); return [...out, see()]; }), ['visible', 'hidden', 'visible'], '속마음 종이는 판을 여닫을 때 바로 따라온다');
  await p.locator('#rlFold').focus(); await p.keyboard.press('Enter'); assert.equal(await p.locator('#rlMemo').isVisible(), true); await p.keyboard.press('Enter'); assert.equal(await p.locator('#rlMemo').isVisible(), false); assert.equal(await active(), 'rlFold');
  await p.locator('.rnPen:not(.rnBin)').focus(); await p.keyboard.press('Enter'); assert.equal(await active(), 'TEXTAREA'); await p.keyboard.press('ArrowDown'); assert.equal(await p.evaluate(() => Reel.now.m.momentKey), M1, '쓰는 동안에는 넘어가지 않는다'); await p.keyboard.press('Escape'); assert.equal(await p.locator('#rlMemo textarea').count(), 0);
  await p.locator('#rl_play').focus(); const r = await rect(p, '#rl_play'); assert.ok(r[2] >= 44 && r[3] >= 34, '재생 단추 ' + r); const on = await p.evaluate(() => Reel.film.playing()); await p.keyboard.press('Enter'); await p.waitForFunction((on) => Reel.film.playing() !== on, on);
  await p.evaluate(() => document.activeElement.blur()); const i = await p.evaluate(() => Reel.list.indexOf(Reel.now)); await p.waitForTimeout(500); await p.keyboard.press(i ? 'ArrowUp' : 'ArrowDown'); await p.waitForFunction((i) => Reel.list.indexOf(Reel.now) === (i ? i - 1 : 1), i, { timeout: 6000 });
  assert.deepEqual(a.errors, []);
});

test('#3213 11판 휴대폰: 밀면 다음 순간이 되고, 속마음은 아래에서 올라와 그 자리에서 고친다', opts, async (t) => {
  const w = await reelWorld(t, chromium, { width: 390 }), { a } = w, { p } = a; await openReel(a, '/v51/reel?memo=1', M1);
  assert.deepEqual(await p.evaluate(() => [document.getElementById('homeTop'), document.getElementById('menu')].map((n) => !!n && getComputedStyle(n).display !== 'none')), [false, false], '영상이 화면을 다 쓴다');
  await p.locator('.rlHas').click(); assert.equal(await p.locator('.rlMemoBig p').textContent(), MINE[0].memo); await p.locator('.rlMemoActs button').first().click(); await p.locator('.rlMemoBig textarea').fill('휴대폰에서 고친 글'); await p.locator('.rlMemoActs .on').click();
  await p.waitForFunction(() => document.querySelector('.rlMemoBig p')?.textContent === '휴대폰에서 고친 글'); assert.deepEqual(await bare(p), []); await shut(p);
  const i = await p.evaluate(() => Reel.list.indexOf(Reel.now)), d = i ? -1 : 1; await p.evaluate((d) => { const r = document.getElementById('rlRoll'); r.scrollTop += d * r.clientHeight; }, d); await p.waitForFunction((k) => Reel.list.indexOf(Reel.now) === k, i + d, { timeout: 6000 });
  assert.equal(await p.evaluate(() => Math.abs(document.getElementById('rlRoll').scrollTop - document.getElementById('rlSlot').offsetTop) < 2), true, '재생기가 제자리에 온다'); assert.deepEqual(a.errors, []);
});

test('#3213 11판 여섯 언어: 한국어가 새어 나오지 않고 단추와 판의 글이 다 있다', opts, async (t) => {
  const w = await reelWorld(t, chromium, { said: ['0:12 nice'] }), { a } = w, { p } = a;
  await p.evaluate(async (key) => { for (const m of Store.trees[0].moments) { m.memo = m.memo && 'my words'; } await account.save({ name: 'summer', skin: 'mind', moments: [{ ...Store.trees[0].moments[0], momentKey: 'reel11-plain-0001', memo: 'my words', note: 'line', videoTitle: 'video' }] }); }, w.mine);
  for (const lang of LANGS5.filter((x) => x !== 'ko')) {
    await a.ctx.addInitScript((lang) => localStorage.setItem('lt72.lang', lang), lang); await p.evaluate((lang) => { localStorage.setItem('lt72.lang', lang); localStorage.setItem('lt72.reelMemo', '1'); }, lang);
    await openReel(a, '/v51/reel?memo=1', 'reel11-plain-0001');
    const look = async (tag) => assert.deepEqual(await p.evaluate(() => { const out = []; for (const n of document.querySelectorAll('#reel *')) { if (!n.checkVisibility()) continue; for (const v of [n.getAttribute('aria-label'), n.title, n.dataset?.w, n.placeholder, ...[...n.childNodes].filter((c) => c.nodeType === 3).map((c) => c.data)]) if (v && (/[가-힣]/.test(v) || /^r12_/.test(v)) ) out.push(v); } return [...new Set(out)]; }), [], lang + ' ' + tag);
    await look('화면'); await p.locator('#rlMemo [data-pick="shape:stick"]').click(); await look('종류'); await p.locator('.rnPen:not(.rnBin)').click(); await look('쓰기'); await p.keyboard.press('Escape');
    for (const id of ['rl_talk', 'rlWho']) { await press(p, id); await p.waitForTimeout(150); await look(id); await shut(p); }
    await press(p, 'rlRange'); assert.doesNotMatch(await p.locator('#rlPanel .rows').innerText(), /[가-힣]|r12_/, lang + ' 범위'); await shut(p);
    await p.evaluate(() => Reel.draw({ kind: 'cat', keys: [], short: true, fromGrid: true }));
    await p.locator('#rlDone strong').waitFor();
    const all = await p.locator('#rlDone .yes').innerText();
    assert.ok(all.trim() && !/[가-힣]|pk_seeAll|seeAll/.test(all), lang + ' 쇼츠가 없을 때');
  }
  assert.deepEqual(a.errors, []);
});

test('#3376 댓글 보기 네 가지: 순간과 트리가 같은 단추와 같은 기억을 쓰고, 고르는 창도 흐르는 말도 재생기를 덮지 않는다(1366 · 390)', opts, async (t) => {
  const w = await reelWorld(t, chromium), NAMES = ['안 보기', '쌓이게', '흐르게', '전체 보기'];
  const over = (p, sel) => p.evaluate((sel) => { const f = document.querySelector('#reel:not([hidden]) #rlSlot,#treePage:not([hidden]) iframe')?.getBoundingClientRect(); return [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length).filter((e) => { const r = e.getBoundingClientRect(); return f && r.left < f.right - 1 && r.right > f.left + 1 && r.top < f.bottom - 1 && r.bottom > f.top + 1; }).length; }, sel);
  const kept = (p) => p.evaluate(() => [localStorage.getItem('lt72.talkWay'), localStorage.getItem('lt72.flow')]);
  // 넓은 화면의 순간
  const { a } = w, { p } = a; await p.evaluate(() => localStorage.setItem('lt72.rlHint', '1')); await openReel(a, '/v51/reel?memo=1', T1); await p.locator('#rlFlowSw button').waitFor();
  assert.equal(await p.locator('#rlFlowSw button').innerText(), '댓글 · 쌓이게');
  await p.locator('#rlFlowSw button').click(); assert.deepEqual(await p.locator('.rlTwPop b').allTextContents(), NAMES); assert.equal(await over(p, '.rlTwPop'), 0); await p.locator('.rlTwPop [data-k=all]').click();
  await p.locator('#rlFlow .twRow').first().waitFor(); assert.equal(await p.locator('#rlFlow .twRow').count(), 3); assert.deepEqual(await kept(p), ['all', '1']); assert.equal(await over(p, '#rlFlow'), 0); assert.equal(await p.locator('.rlTwPop').count(), 0);
  await p.locator('#rlFlowSw button').click(); await p.keyboard.press('Escape'); assert.equal(await p.locator('.rlTwPop').count(), 0); assert.equal(await p.evaluate(() => Reel.on), true, 'Esc 는 고르는 창만 닫는다');
  await p.locator('#rlFlowSw button').click(); await p.locator('.rlTwPop [data-k=line]').click(); await p.locator('#rlFlow .twPill').first().waitFor(); assert.equal(await over(p, '#rlFlow'), 0);
  // 트리도 같은 기억에서 시작한다
  await a.go('/v51/tree?t=' + w.share); await p.waitForFunction(() => !!TreePage.tree); await p.locator('#twGo').click(); assert.deepEqual(await p.locator('#twPop b').allTextContents(), NAMES); assert.equal(await p.locator('#twPop [aria-pressed=true]').getAttribute('data-k'), 'line'); assert.equal(await over(p, '#twPop'), 0);
  await p.locator('#twPop [data-k=chat]').click(); await p.locator('#twChat .twSay').first().waitFor(); assert.equal(await p.locator('#band').isVisible(), false); await p.locator('#sidePanel header .plain').click(); assert.deepEqual(await kept(p), ['off', '0'], '댓글 칸을 닫으면 안 보기'); assert.equal(await p.locator('#sidePanel').isVisible(), false);
  // 설정의 [흐르는 댓글]을 다시 켜면 처음 모양으로 돌아온다
  assert.deepEqual(await p.evaluate(() => { storeLocal('flow', '1'); return [TalkWay.picked, TalkWay.way, TalkWay.wideWay]; }), ['', 'chat', 'line']);
  // 휴대폰의 순간: 고르기 전에는 비워 두고, 고르면 영상이 그만큼 줄어 자리를 낸다
  const b = await w.device({ width: 390 }), q = b.p; await openReel(b, '/v51/reel?memo=1', T1); await q.waitForTimeout(700); assert.equal(await q.locator('#rlFlow').isVisible(), false);
  await press(q, 'rl_talk'); await q.locator('#rlPanel .twMenu [data-k=all]').click(); await q.locator('#rlPanel header .plain').click(); await q.locator('#rlFlow .twRow').first().waitFor(); assert.equal(await over(q, '#rlFlow'), 0);
  const film = await q.locator('#rlSlot').boundingBox(); assert.ok(film.width >= 200 && film.height >= 200, JSON.stringify(film));
  assert.deepEqual([a.errors, b.errors], [[], []]);
});

test('#3376 순간에서 영상 전체 보기: 그 자리에서 처음부터 끝까지 틀고, 다시 누르면 담은 순간만 튼다. 휴대폰은 보는 범위의 맨 위에 있다', opts, async (t) => {
  const w = await reelWorld(t, chromium), { a } = w, { p } = a; await p.evaluate(() => localStorage.setItem('lt72.rlHint', '1')); await openReel(a, '/v51/reel?memo=1', T1); await p.waitForFunction(() => Reel.film.playing());
  const at = () => p.evaluate(() => [document.getElementById('rlFull').dataset.w, document.getElementById('rlFull').getAttribute('aria-pressed'), Reel.now.clip.start]);
  assert.deepEqual(await at(), ['영상 전체', 'false', 10]); await p.locator('#rlFull').click(); await p.waitForFunction(() => Reel.film.playing() && Reel.film.time < 8); assert.deepEqual(await at(), ['이 순간만', 'true', 0]);
  assert.equal(await p.evaluate(() => location.pathname), '/v51/reel'); await p.locator('#rlFull').click(); await p.waitForFunction(() => Reel.film.time >= 9.5); assert.deepEqual(await at(), ['영상 전체', 'false', 10]);
  const b = await w.device({ width: 390 }), q = b.p; await openReel(b, '/v51/reel?memo=1', T1); await q.locator('#rlRange').click(); assert.match(await q.locator('#rlPanel .rows button').first().innerText(), /이거 뭐야\? 누구야\?/); const row = q.locator('#rlPanel .rows button').nth(1); assert.match(await row.innerText(), /이 영상 처음부터 끝까지/); await row.click(); await q.waitForFunction(() => Reel.now.clip.start === 0);
  assert.deepEqual([a.errors, b.errors], [[], []]);
});

test('#3376 쇼츠의 아래 줄과 가수 고르기, 순간 정보와 댓글, 빈 화면', opts, async (t) => {
  const { a } = await reelWorld(t, chromium, { width: 390 });
  const { p } = a;
  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(() => localStorage.setItem('lt72.rlHint', '1'));
  await openReel(a, '/v51/reel?shorts=1', T1);
  const bounds = await p.evaluate(() => {
    const box = id => document.getElementById(id).getBoundingClientRect();
    return [box('rlFace').x, box('rlTreeGo').height, box('rl_like').width, box('rl_talk').left - box('rl_like').right];
  });
  assert.deepEqual(await bare(p), []);
  const hits = await p.evaluate(auditHitOwners, { within: '#reel', skip: ASIS });
  await p.locator('#rlRange').click();
  const picker = p.locator('#rlPanel .rlArtists');
  const closed = [await picker.isVisible(), await p.locator('#rlPanel .chips').isVisible()];
  if (closed[0]) {
    assert.equal(await picker.innerText(), '가수 고르기 ›');
    assert.equal((await rect(p, '#rlPanel .rlArtists'))[3], 44);
    await picker.click();
    assert.equal(await p.locator('#rlPanel .rows').isVisible(), false);
    assert.equal(await p.locator('#rlPanel .chips').isVisible(), true);
    assert.equal(await picker.innerText(), '‹ 돌아가기');
    await picker.click();
    assert.equal(await p.locator('#rlPanel .rows').isVisible(), true);
    assert.equal(await p.locator('#rlPanel .chips').isVisible(), false);
  }
  await shut(p);
  await p.locator('#rlWho').click();
  const rows = await p.locator('#rlPanel .row').allTextContents();
  if (rows.includes('순간 정보')) {
    await p.locator('#rlPanel .row').filter({ hasText: '순간 정보' }).click();
    assert.equal(await p.locator('#rlPanel h3').innerText(), '순간 정보');
    assert.ok(await p.locator('#rlPanel .facts').isVisible());
  }
  await shut(p);
  await p.locator('#rl_talk').click();
  const name = p.locator('#rlPanel .talkHead b').first();
  const author = await name.evaluate(b => [getComputedStyle(b).fontWeight, b.getBoundingClientRect().height]);
  assert.ok(await p.locator('#rlPanel .talkReplyOpen').first().isVisible());
  await shut(p);
  await p.evaluate(() => Reel.draw({ kind: 'cat', keys: [], short: true, fromGrid: true }));
  await p.locator('#rlDone strong').waitFor();
  const all = await p.locator('#rlDone .yes').innerText();
  // 기대값: 재생기를 가리지 않고 정보와 질문, 신고와 답글도 남긴다.
  assert.deepEqual({ bounds, closed, author, all, menu: rows.slice(5, 9) }, {
    bounds: [42, 23, 41.25, 4], closed: [true, false], author: ['720', 28], all: '모두 보기',
    menu: ['신고 · 차단', '보는 범위', '순간 정보', '끝나면: 다음'],
  });
  assert.ok(rows.some(text => text.includes('이거 뭐야')));
  assert.deepEqual([hits.small, hits.misses, hits.overlaps, a.errors], [[], [], [], []]);
});

test('#3376 쇼츠 아래 줄: 속마음 표시가 잘리지 않고, 아래 단추와 트리 이동이 눌리며, 재생기 크기는 그대로다', opts, async (t) => {
  const { a } = await reelWorld(t, chromium, { width: 390 });
  const { p } = a;
  await p.evaluate(() => localStorage.setItem('lt72.rlHint', '1'));
  const box = () => p.evaluate(() => { const b = (s) => document.querySelector(s).getBoundingClientRect(), f = b('#rlFoot'), l = b('#rlLine'), h = b('#rlLine .rlHas'), g = b('#rlTreeGo'), v = b('#rlSlot'); return { foot: [f.top, f.bottom], line: [l.top, l.bottom], has: [h.top, h.bottom], go: [g.top, g.bottom], film: [v.top, v.bottom, v.width, v.height] }; });
  for (const [W, H] of [[390, 844], [360, 640]]) {
    await p.setViewportSize({ width: W, height: H });
    let opened = false;
    for (const k of [T1, T2, M1, M2, M3]) {
      try { await openReel(a, '/v51/reel?shorts=1', k); } catch { continue; }
      if (await p.locator('#rlLine .rlHas').count()) { opened = true; break; }
    }
    assert.equal(opened, true, W + ': 속마음이 있는 세로 영상을 찾는다');
    await p.locator('#rlLine .rlHas').waitFor({ timeout: 15000 });
    const m = await box();
    console.log('REEL341', W, JSON.stringify(m));
    assert.ok(m.has[0] >= m.line[0] - .5 && m.has[1] <= m.line[1] + .5, W + ': 속마음 표시가 속마음 줄 안에 있다 ' + JSON.stringify(m));
    // 아래 칸(46px)이 2px 짧아 속마음 줄의 위 2px 이 잘린다. 속마음 표시는 그 아래에서 시작해 잘리지 않는다
    assert.ok(m.has[0] >= m.foot[0] + 2 - .5, W + ': 속마음 표시가 잘리지 않는 자리에 있다 ' + (m.has[0] - m.foot[0]));
    assert.ok(m.film[2] >= 200 && m.film[3] >= 200, W + ': 재생기 200×200 이상');
    // 아래 줄 단추 셋이 각각 눌린다: 단추 위쪽 끝에서 2px 아래 가운데를 찍어 그 단추가 나오는지 본다
    for (const id of ['rl_like', 'rl_talk', 'rl_add']) {
      const hit = await p.evaluate((id) => { const e = document.getElementById(id), r = e.getBoundingClientRect(), el = document.elementFromPoint(r.left + r.width / 2, r.top + 2); return el ? (el.closest('#' + id) ? id : (el.id || el.className || el.tagName)) : 'none'; }, id);
      assert.equal(hit, id, W + ': ' + id + ' 위쪽을 눌러도 그 단추가 잡힌다');
    }
    assert.deepEqual(await bare(p), [], W + ': 재생기 위에 아무것도 없다');
    // 트리로 간다
    await p.locator('#rlTreeGo').click();
    await p.waitForFunction(() => /\/v51\/tree\?/.test(location.pathname + location.search) || /\/tree/.test(location.pathname), null, { timeout: 15000 });
    assert.ok(/tree/.test(new URL(p.url()).pathname), W + ': 트리로 간다');
  }
  assert.deepEqual(a.errors, []);
});
