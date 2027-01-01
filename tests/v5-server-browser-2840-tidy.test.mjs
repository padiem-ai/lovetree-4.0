// #3115 한꺼번에 정리하기: 옮기기 · 복사 · 삭제 · 겹친 순간 · 꼬리표와 한 번에 되돌리기. 서버 규칙은 실제 코드와 메모리 저장소가 답하고, 유튜브는 대역이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, device, saveTree, auditHitOwners, launchV5BrowserWithYouTubeFake, Down } from './helpers/v5-server-2840.mjs';
import { pickMore, tapOpen, press51 } from './helpers/v5-server-2840-tree.mjs';
import * as d from '../src/domain.js';
import * as tm from '../public/v41/tag-model.mjs';
import { videoKey } from '../public/v41/same-stage.mjs';
import * as M from '../public/v51/tidy-model.mjs';
Down.show = true;      // 이 파일은 화면에서 내린 단추의 기능을 본다(코드는 그대로 있다)

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #3115 정리 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #3115 정리 시험을 건너뜀'; }
const opts = { skip: REQUIRE ? false : skip, timeout: 240000 }, SHOTS = process.env.LT_TIDY_SHOTS, CLOCK = '2026-12-01T00:00:00.000Z';
const moment = (id, parentId, video, more = {}) => ({ id, parentId, links: [], createdAt: CLOCK, title: '제목 ' + id, note: '말 ' + id, emotion: '', date: '2026-12-01', relation: parentId ? '이어' : '', url: 'https://www.youtube.com/watch?v=' + video, startSeconds: 1, endSeconds: 9, ...more });
const tree = (id, title, moments) => ({ id, subject: title, title, openView: 'tree', coverMomentId: '', coverDesign: '', inbox: false, createdAt: CLOCK, updatedAt: CLOCK, moments });
const V = (n) => 'tidyvid' + String(n).padStart(4, '0');
const TREES = () => [
  tree('tidyTreeA', '첫 트리', [moment('tidy-a1', null, V(1), { keywords: ['가수:뉴진스', '옛말'] }), moment('tidy-a2', 'tidy-a1', V(2), { keywords: ['가수:New Jeans'], links: ['tidy-a4'] }), moment('tidy-a3', 'tidy-a2', V(3)), moment('tidy-a4', 'tidy-a2', V(4), { links: ['tidy-a2'] })]),
  tree('tidyTreeB', '둘째 트리', [moment('tidy-b1', null, V(1), { keywords: ['가수:뉴진스'] }), moment('tidy-b2', 'tidy-b1', V(9))]),
  tree('tidyTreeC', '셋째 트리', [moment('tidy-c1', null, V(9), { startSeconds: 20, endSeconds: 30, keywords: ['노래:Ditto'] })])
];
const S = () => d.validateState({ version: 1, prefs: {}, trees: TREES() });
const at = (tree, id) => ({ tree, id }), A = (n) => at('tidyTreeA', 'tidy-a' + n), B = (n) => at('tidyTreeB', 'tidy-b' + n);
const ask = async (server, path, init = {}) => (await fetch(server.origin + path, { ...init, headers: { cookie: 'lt5test=subject-a', origin: server.origin, 'content-type': 'application/json' } })).json();
const WS = '/api/workspace?features=bound-writes,delta-writes', trees = async (server) => (await ask(server, WS)).state.trees, values = async (server, id) => (await ask(server, '/api/v5/tree-extras?treeId=' + id)).extras;
const plain = (list) => list.map(({ updatedAt, ...t }) => t);
const start = async (t, more = {}) => {
  const server = await startV5Server({ root: SITE, people: [], ...more }), browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 }), was = await ask(server, WS);
  const put = await fetch(server.origin + '/api/workspace', { method: 'PUT', headers: { cookie: 'lt5test=subject-a', origin: server.origin, 'content-type': 'application/json' }, body: JSON.stringify({ state: { version: 1, prefs: was.state?.prefs || {}, trees: TREES() }, expectedRevision: was.revision, expectedSubject: was.subject, clientKey: 'tidy-seed' }) }); assert.equal(put.status, 200, await put.text());
  return { server, browser, dev };
};
const setValues = (server, treeId, extras) => ask(server, '/api/v5/tree-extras', { method: 'PUT', body: JSON.stringify({ treeId, extras }) });
const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 10000 });
const open = async (dev) => {
  await dev.go('/v51/space');
  // 창 크기를 바꾼 바로 뒤에는 크기 바뀜 알림이 늦게 와 열어 둔 메뉴가 스스로 닫힐 수 있다. 새 너비가 되고 두 번 그려질 때까지 기다린 뒤 연다
  const vw = dev.p.viewportSize()?.width;
  if (vw) await dev.p.waitForFunction((w) => innerWidth === w, vw, { timeout: 5000 }).catch(() => {});
  await dev.p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  // 머리줄은 먼저 보인다. 메뉴가 숨겨져 있는 동안이 아니라 나의 공간 배치가 끝난 뒤 연다.
  await dev.p.locator('#space:not(.settling) #spMore').click({ timeout: 20000 });
  await dev.p.locator('#spMenu #spTidy').click();
  await dev.p.locator('.tdTree').first().waitFor();
};
const said = async (p, re) => { await until(p, (s) => new RegExp(s).test(document.querySelector('.tdSaid')?.textContent || ''), re.source).catch(async () => assert.fail(re + ' ← ' + await p.locator('#tdBox').innerText())); return p.locator('.tdSaid').innerText(); };
const pick = async (p, title, words) => {
  const d = p.locator('.tdTree', { has: p.locator('summary b', { hasText: title }) }); if (!await d.evaluate((e) => e.open)) await d.locator('summary').click();
  for (const w of words) await d.locator('.tdPick', { hasText: w }).click();
};
const press = (p, name) => p.locator('#tdBox .sbFoot button', { hasText: name }).click();
const goal = (p, name) => p.locator('.tdGoal', { hasText: name }).click();
const undo = async (p, re = /되돌렸어요/) => { await p.locator('.tdSaid button').click(); return said(p, re); };

test('#3115 정리의 셈: 옮기기 · 복사 · 삭제 · 꼬리표를 하고 되돌리면 전 모습과 똑같고, 안 된 것은 까닭마다 센다', () => {
  const s = S(), exact = (out) => assert.equal(M.print(M.undo(d, out.state, out.record).state.trees), M.print(s.trees));
  const all = M.place(d, s, { mode: 'move', items: [A(1), A(2), A(3), A(4), at('tidyTreeA', 'gone')], to: { id: 'tidyTreeB' } });
  assert.deepEqual([all.done.length, all.last, all.gone, all.wanted], [3, 1, 1, 5]); exact(all);
  const fresh = M.place(d, s, { mode: 'move', items: [A(1), B(2)], to: { id: 'new1', name: '새 트리' } }); assert.deepEqual([fresh.state.trees[3].title, fresh.state.trees[3].moments.map((m) => m.id)], ['새 트리', ['tidy-a1', 'tidy-b2']]); exact(fresh);
  const copy = M.place(d, s, { mode: 'copy', items: [A(1), A(2)], to: { id: 'tidyTreeB' }, isSame: (t, m) => t.moments.some((x) => x.url === m.url) }); assert.deepEqual([copy.done.length, copy.same, copy.state.trees[0].moments.length, copy.state.trees[1].moments.at(-1).copiedFrom], [1, 1, 4, 'tidy-a2']); exact(copy);
  const cut = M.cut(d, s, [A(1), A(2), at('tidyTreeC', 'tidy-c1')]); assert.deepEqual([cut.done.length, cut.last], [2, 1]); exact(cut);
  const small = { ...d, MAX_MOMENTS: 3 }; assert.deepEqual([M.place(small, s, { mode: 'copy', items: [A(2), A(3), A(4)], to: { id: 'tidyTreeB' } })].map((x) => [x.done.length, x.full]), [[1, 2]]);
  assert.deepEqual(M.doubles(s.trees, videoKey).map((g) => [g.key, g.rows.map((r) => r.id), g.exact]), [[V(1), ['tidy-a1', 'tidy-b1'], true], [V(9), ['tidy-b2', 'tidy-c1'], false]]);
  const list = M.tags(tm, s.trees), by = (raw) => list.find((g) => g.raw === raw); assert.deepEqual(list.map((g) => [g.raw, g.count]), [['가수:뉴진스', 2], ['가수:New Jeans', 1], ['노래:Ditto', 1], ['옛말', 1]]);
  const merged = M.retag(d, tm, s, { key: by('가수:New Jeans').key, into: { group: by('가수:뉴진스') } }); assert.deepEqual(merged.state.trees[0].moments[1].keywords, ['가수:뉴진스']); exact(merged);
  const named = M.retag(d, tm, s, { key: by('가수:뉴진스').key, into: { value: '뉴진스 (NJZ)' }, scope: ['tidyTreeA'] }); assert.deepEqual([named.done.length, named.state.trees[0].moments[0].keywords.includes('옛말'), named.state.trees[1].moments[0].keywords], [1, true, ['가수:뉴진스']]); exact(named);
  assert.equal(M.retag(d, tm, s, { key: by('옛말').key, into: { value: '가'.repeat(30) } }).error, 'long');
  // 그사이 다른 기기가 고친 것은 지키고 이 일로 바뀐 것만 거둔다
  const edited = { ...all.state, trees: all.state.trees.map((t) => t.id !== 'tidyTreeB' ? t : { ...t, moments: t.moments.map((m) => m.id === 'tidy-a2' ? { ...m, note: '고친 말' } : m) }) }, back = M.undo(d, edited, all.record);
  assert.deepEqual([back.exact, back.done.length, back.left, back.state.trees[0].moments.find((m) => m.id === 'tidy-a2').note, back.state.trees[1].moments.map((m) => m.id)], [false, 3, 0, '고친 말', ['tidy-b1', 'tidy-b2']]);
  const lost = { ...all.state, trees: all.state.trees.map((t) => t.id !== 'tidyTreeB' ? t : d.removeMoment(t, 'tidy-a2')) }; assert.deepEqual([M.undo(d, lost, all.record)].map((x) => [x.done.length, x.left]), [[2, 1]]);
  const retouched = { ...merged.state, trees: merged.state.trees.map((t) => t.id !== 'tidyTreeA' ? t : { ...t, moments: t.moments.map((m) => m.id === 'tidy-a2' ? { ...m, keywords: ['가수:다른 이'] } : m) }) }; assert.deepEqual([M.undo(d, retouched, merged.record)].map((x) => [x.done.length, x.left, x.state.trees[0].moments[1].keywords]), [[0, 1, ['가수:다른 이']]]);
});

test('#3115 옮기기와 복사: 메모와 느낌이 따라가고, 일부만 되면 몇 개인지 알리며, 한 번에 되돌리면 전과 똑같다', opts, async (t) => {
  const { server, dev } = await start(t), { p } = dev;
  await setValues(server, 'tidyTreeA', { skin: 'board', moments: { 'tidy-a2': { memo: '둘째 메모', shape: '별', at: 1781319600000 }, 'tidy-a3': { shape: '하트' } }, looks: { variety: 2 } });
  const was = plain(await trees(server)), old = await values(server, 'tidyTreeA');
  await open(dev); await pick(p, '첫 트리', ['말 tidy-a2', '말 tidy-a3']); assert.match(await p.locator('#tdBox .sbCount').innerText(), /2개 골랐어요/); await press(p, '옮기기'); assert.equal(await p.locator('.tdGoal', { hasText: '첫 트리' }).count(), 0, '제자리로는 옮기지 않는다');
  await goal(p, '둘째 트리'); assert.doesNotMatch(await said(p, /순간 2개를 옮겼어요/), /가운데/);
  let now = await trees(server); assert.deepEqual(now.map((x) => x.moments.length), [2, 4, 1]); assert.deepEqual([(await values(server, 'tidyTreeB')).moments['tidy-a2'].memo, (await values(server, 'tidyTreeB')).moments['tidy-a3'].shape], ['둘째 메모', '하트']);
  assert.match(await p.evaluate(async () => (await account.tree('tidyTreeB')).moments.find((m) => m.momentKey === 'tidy-a2').memo), /둘째 메모/, '화면에도 바로');
  await undo(p, /순간 2개를 되돌렸어요/); assert.deepEqual(plain(await trees(server)), was); const again = await values(server, 'tidyTreeA'); assert.deepEqual([again.moments['tidy-a2'].memo, again.moments['tidy-a2'].shape, again.moments['tidy-a3'].shape, again.skin, again.looks.variety], ['둘째 메모', '별', '하트', old.skin, 2]);
  // 모두 옮기기: 하나는 남고, 다른 기기가 먼저 삭제한 것과 함께 센다
  await p.locator('.tdTree[open] .tdAll').click(); await press(p, '옮기기');
  const live = await ask(server, WS); await ask(server, '/api/workspace', { method: 'PATCH', body: JSON.stringify({ expectedRevision: live.revision, expectedSubject: live.subject, clientKey: 'other-1', trees: { upsert: [d.removeMoment(live.state.trees[0], 'tidy-a3')], remove: [] } }) });
  await goal(p, '셋째 트리'); const some = await said(p, /고른 4개 가운데 2개만/); assert.match(some, /1개는 그사이 사라졌거나/); assert.match(some, /1개는 트리에 하나 남은 순간/); assert.deepEqual((await trees(server)).map((x) => x.moments.length), [1, 2, 3]);
  await undo(p); assert.deepEqual((await trees(server)).map((x) => x.moments.length), [3, 2, 1]);
  // 복사: 이미 있는 순간은 건너뛰고, 새 트리로도 담는다
  await pick(p, '첫 트리', ['말 tidy-a1', '말 tidy-a2']); await press(p, '복사'); await goal(p, '둘째 트리'); assert.match(await said(p, /2개 가운데 1개만/), /이미 있어 건너뛰었어요/);
  const made = (await trees(server))[1].moments.at(-1); assert.notEqual(made.id, 'tidy-a2'); assert.equal((await values(server, 'tidyTreeB')).moments[made.id].memo, '둘째 메모'); assert.equal((await trees(server))[0].moments.length, 3, '원본은 그대로');
  await undo(p); assert.equal((await trees(server))[1].moments.length, 2);
  await pick(p, '첫 트리', ['말 tidy-a2']); await pick(p, '셋째 트리', ['말 tidy-c1']); await press(p, '복사'); await p.locator('.tdName').fill('  모은  트리 '); await p.locator('.tdNew .line').click(); await said(p, /‘모은 트리’ 트리에 순간 2개를 복사했어요/);
  now = await trees(server); assert.deepEqual([now.length, now[3].title, now[3].moments.length], [4, '모은 트리', 2]); await undo(p); assert.equal((await trees(server)).length, 3); assert.deepEqual(dev.errors, []);
});

test('#3115 가려 둔 메모는 메모를 공개한 트리로 새지 않고, 되돌리면 제자리로 온다', opts, async (t) => {
  const { server, dev } = await start(t), { p } = dev, SHARE = 'tidyShare_0123456789abcdef', SECRET = '아무도 모르는 메모';
  await setValues(server, 'tidyTreeA', { memoOpen: false, moments: { 'tidy-a2': { memo: SECRET, shape: '별', ticks: [{ line: 0, t: 2 }] } } }); await setValues(server, 'tidyTreeB', { memoOpen: true, moments: { 'tidy-b1': { memo: '여는 메모' } } }); await server.publish({ subjectId: 'subject-a', treeId: 'tidyTreeB', shareId: SHARE });
  const outside = async () => JSON.stringify(await (await fetch(server.origin + '/api/v5/tree-extras?shareId=' + SHARE)).json()) + JSON.stringify(await (await fetch(server.origin + '/api/public/shares/' + SHARE)).json());
  assert.ok((await outside()).includes('여는 메모'), '견줌: 공개한 메모는 보인다');
  await open(dev); await pick(p, '첫 트리', ['말 tidy-a2']); await press(p, '복사'); assert.match(await p.locator('.tdGoal', { hasText: '둘째 트리' }).innerText(), /남이 볼 수 있어요/); await goal(p, '둘째 트리'); await said(p, /속마음 1개는 가려 둔 것이라, 속마음을 공개한 트리로 복사하지 않았어요/);
  let there = await values(server, 'tidyTreeB'), id = (await trees(server))[1].moments.at(-1).id; assert.deepEqual([JSON.stringify(there).includes(SECRET), there.moments[id].shape], [false, '별']); assert.equal((await outside()).includes(SECRET), false); await undo(p);
  await pick(p, '첫 트리', ['말 tidy-a2']); await press(p, '옮기기'); await goal(p, '둘째 트리'); await said(p, /원래 트리의 떼어 둔 속마음에 남겼어요/); assert.equal((await outside()).includes(SECRET), false); assert.deepEqual((await values(server, 'tidyTreeA')).loose.map((x) => x.text), [SECRET]);
  await undo(p); const home = await values(server, 'tidyTreeA'); assert.deepEqual([home.moments['tidy-a2'].memo, home.moments['tidy-a2'].ticks, home.loose], [SECRET, [{ line: 0, t: 2 }], []]); assert.equal(JSON.stringify(await values(server, 'tidyTreeB')).includes(SECRET), false); assert.deepEqual(dev.errors, []);
});

test('#3115 겹친 순간과 삭제: 묶음마다 하나는 남기고, 되돌리면 메모까지 돌아오며, 실패하면 기록이 그대로다', opts, async (t) => {
  let broken = 0;
  const { server, dev } = await start(t, { fail: (path, method) => (method === 'PATCH' && path === '/api/workspace' ? broken : 0) }), { p } = dev;
  await setValues(server, 'tidyTreeA', { moments: { 'tidy-a1': { memo: '남길 메모', shape: '하트' } } }); const was = plain(await trees(server));
  await open(dev); await p.locator('.tdTabs button', { hasText: '겹친 순간' }).click(); assert.deepEqual(await p.locator('.tdGroup>b').allInnerTexts(), ['같은 영상 2개 · 구간까지 같은 것이 있어요', '같은 영상 2개 · 구간은 달라요']);
  assert.equal(await p.locator('.tdRow[aria-pressed=true]').count(), 0, '골라 두지 않는다'); assert.equal(await p.locator('#tdBox .sbFoot .yes').isDisabled(), true);
  const group = p.locator('.tdGroup').first(); await group.locator('.tdRow').first().click(); assert.equal(await group.locator('.tdRow').nth(1).isDisabled(), true, '하나는 남는다');
  await press(p, '고른 순간 삭제'); await p.locator('#askNo').click(); assert.deepEqual(plain(await trees(server)), was, '물러서면 그대로');
  broken = 500; await press(p, '고른 순간 삭제'); await p.locator('#askYes').click(); await p.locator('#tdBox .sbTrouble').waitFor(); assert.match(await p.locator('#tdBox .sbTrouble').innerText(), /정리하지 못했어요. 기록은 그대로예요/); assert.equal(await p.locator('.tdRow[aria-pressed=true]').count(), 1, '고른 것은 남는다'); assert.deepEqual(plain(await trees(server)), was);
  broken = 0; await press(p, '고른 순간 삭제'); await p.locator('#askYes').click(); await said(p, /순간 1개를 삭제했어요/); assert.equal((await trees(server))[0].moments.length, 3); assert.equal(await p.locator('.tdGroup').count(), 1);
  // 되돌리기도 실패를 사실대로, 다시 누르면 된다
  broken = 500; await p.locator('.tdSaid button').click(); await said(p, /되돌리지 못했어요/); broken = 0; await undo(p); assert.deepEqual(plain(await trees(server)), was); assert.deepEqual([(await values(server, 'tidyTreeA')).moments['tidy-a1']].map((x) => [x.memo, x.shape]), [['남길 메모', '하트']]);
  // 트리 화면 위에서 열면 그 트리를 펼친 채 열리고, 정리한 뒤 그 화면도 바뀐다
  await dev.go('/v51/tree?t=tidyTreeA'); await until(p, () => !!TreePage.tree?.key); await p.evaluate(() => { document.getElementById('seePlay').focus(); void Tidy.open('tidyTreeA'); }); await p.locator('.tdTree[open] summary b', { hasText: '첫 트리' }).waitFor();
  await pick(p, '첫 트리', ['말 tidy-a3', '말 tidy-a4']); await press(p, '삭제'); await p.locator('#askYes').click(); await said(p, /순간 2개를 삭제했어요/); assert.equal(await p.evaluate(() => TreePage.tree.moments.length), 2); await undo(p); assert.equal(await p.evaluate(() => TreePage.tree.moments.length), 4);
  await p.keyboard.press('Escape'); await until(p, () => !document.getElementById('tdBox').open); assert.deepEqual(dev.errors.filter((e) => !/500/.test(e)), []);
});

test('#3115 꼬리표: 모든 트리에서 이름을 바꾸고 합치며, 다른 꼬리표는 그대로고, 그사이 바뀐 것은 지키면서 되돌린다', opts, async (t) => {
  const { server, dev } = await start(t), { p } = dev, was = plain(await trees(server)), words = async () => (await trees(server)).map((x) => x.moments.map((m) => (m.keywords || []).slice().sort().join('|')));
  await open(dev); await p.locator('.tdTabs button', { hasText: '꼬리표' }).click(); assert.deepEqual((await p.locator('.tdTag').allInnerTexts()).map((s) => s.replace(/\s+/g, ' ')), ['가수 · 뉴진스 순간 2', '가수 · New Jeans 순간 1', '노래 · Ditto 순간 1', '#옛말 순간 1']);
  await p.locator('.tdTag').first().click(); await p.locator('.tdName').fill('가'.repeat(30)); await press(p, '이름 바꾸기'); assert.match(await p.locator('#tdBox .sbTrouble').innerText(), /너무 길어요/);
  await p.locator('.tdName').fill('뉴진스 다섯'); await press(p, '이름 바꾸기'); await said(p, /순간 2개의 꼬리표를 ‘뉴진스 다섯’로 바꿨어요|순간 2개의 꼬리표/); assert.deepEqual((await words()).map((x) => x[0]), ['가수:뉴진스 다섯|옛말', '가수:뉴진스 다섯', '노래:Ditto']); await undo(p); assert.deepEqual(plain(await trees(server)), was);
  // 이미 있는 이름으로 바꾸면 합치는 것이라고 묻는다. 한 트리만 고를 수도 있다
  await p.locator('.tdTag', { hasText: 'New Jeans' }).click(); await p.locator('.tdName').fill('뉴진스'); await press(p, '이름 바꾸기'); assert.match(await p.locator('#askText').innerText(), /‘가수 · New Jeans’를 모두 ‘가수 · 뉴진스’로/); await p.locator('#askYes').click(); await said(p, /합쳤어요/); assert.equal((await words())[0][1], '가수:뉴진스'); await undo(p);
  await p.locator('select.tdName').selectOption('tidyTreeB'); assert.equal(await p.locator('.tdTag').count(), 1); await p.locator('.tdTag').click(); await p.locator('.tdName').fill('둘째만'); await press(p, '이름 바꾸기'); await said(p, /순간 1개/); assert.deepEqual((await words()).map((x) => x[0]), ['가수:뉴진스|옛말', '가수:둘째만', '노래:Ditto']);
  // 그사이 다른 기기가 그 꼬리표를 바꿨다
  const live = await ask(server, WS), b = live.state.trees[1]; b.moments[0].keywords = ['가수:다른 기기']; await ask(server, '/api/workspace', { method: 'PATCH', body: JSON.stringify({ expectedRevision: live.revision, expectedSubject: live.subject, clientKey: 'other-2', trees: { upsert: [b], remove: [] } }) });
  await p.locator('.tdSaid button').click(); await said(p, /1개는 되돌리지 못했어요/); assert.equal((await words())[1][0], '가수:다른 기기'); assert.deepEqual(dev.errors, []);
});

// 최근 삭제는 4.1 과 같은 자리(작업 공간 문서의 trash)다.
const bin = async (server) => (await ask(server, WS)).state.trash || [];
const lists = (names) => ({ id: 'pl-tidy-1', name: '섞은 목록', moments: names });
const seenIn = (p) => p.evaluate(async () => { const { trees } = await Store.load().then(() => Store), M = await import('/v51/playlist-model.mjs'), [l] = M.clean(await account.playlists()); return M.resolve(l, M.index(trees)).map((m) => [m.momentKey, m.home.key]); });

test('#3115 되돌리면 최근 삭제에 같은 것이 남지 않고, 한꺼번에 삭제한 순간도 최근 삭제에서 메모까지 되살아난다', opts, async (t) => {
  let broken = 0;
  const { server, dev } = await start(t, { fail: (path, method) => { if (method === 'PATCH' && path === '/api/workspace' && broken) { if (broken === 1) return 500; broken -= 1; } return 0; } }), { p } = dev;
  // 4.1 재생목록에 든 순간: 삭제하면 빠지고 되돌리면 그 자리로 온다
  const live = await ask(server, WS), first = live.state.trees[0]; first.paths = [{ id: 'path-tidy-1', title: '밤길', reflection: '', momentIds: ['tidy-a3'], createdAt: CLOCK, updatedAt: CLOCK }];
  await ask(server, '/api/workspace', { method: 'PATCH', body: JSON.stringify({ expectedRevision: live.revision, expectedSubject: live.subject, clientKey: 'path-1', trees: { upsert: [first], remove: [] } }) });
  await setValues(server, 'tidyTreeA', { stayMomentKey: 'tidy-a2', moments: { 'tidy-a2': { memo: '둘째 메모', shape: '별' }, 'tidy-a3': { memo: '셋째 메모', shape: '하트' } } });
  const was = plain(await trees(server)), old = await values(server, 'tidyTreeA'); assert.deepEqual(await bin(server), []);
  const same = async (tag) => { assert.deepEqual(plain(await trees(server)), was, tag); assert.deepEqual(await bin(server), [], tag + ': 최근 삭제에 같은 것이 남지 않는다'); const now = await values(server, 'tidyTreeA'); assert.deepEqual([now.moments['tidy-a2'].memo, now.moments['tidy-a3'].shape, now.stayMomentKey], ['둘째 메모', '하트', old.stayMomentKey], tag); };
  const cut2 = async () => { await pick(p, '첫 트리', ['말 tidy-a2', '말 tidy-a3']); await press(p, '삭제'); assert.match(await p.locator('#askText').innerText(), /\[최근 삭제\]로 옮겨지고, 30일 안에/); await p.locator('#askYes').click(); await said(p, /순간 2개를 삭제했어요/); };
  await open(dev); await cut2(); assert.deepEqual((await bin(server)).map((e) => e.kind).sort(), ['moment', 'moment']); const mark = server.calls.length; await undo(p, /순간 2개를 되돌렸어요/); await same('삭제');
  assert.equal(server.calls.slice(mark).filter((c) => c.path === '/api/workspace' && c.method === 'PATCH').length, 2, '되돌리기 한 번, 여러 개를 빼기 한 번');
  // 복사 · 옮기기(있는 트리 · 새 트리)를 되돌린 것도 최근 삭제에 쌓이지 않는다
  for (const [how, name] of [['복사', ''], ['복사', '새 것'], ['옮기기', '둘째 트리'], ['옮기기', '새 것']]) {
    await pick(p, '첫 트리', ['말 tidy-a2', '말 tidy-a3']); await press(p, how);
    if (name === '새 것') { await p.locator('.tdName').fill(name); await p.locator('.tdNew .line').click(); } else await goal(p, name || '둘째 트리');
    await said(p, /순간 2개를/); await undo(p, /순간 2개를 되돌렸어요/); await same(how + ' ' + name);
  }
  // 빼다가 끊기면 남은 것을 기억했다가 나의 공간을 열 때 이어서 뺀다
  await cut2(); broken = 2; await undo(p, /순간 2개를 되돌렸어요/); assert.equal((await bin(server)).length, 2, '되돌리기는 됐고 빼기는 끊겼다'); assert.deepEqual(plain(await trees(server)), was); broken = 0;
  await dev.go('/v51/space'); for (let i = 0; i < 40 && (await bin(server)).length; i += 1) await p.waitForTimeout(250); await same('이어서 빼기');
  // 창을 닫아도 최근 삭제에서 하나씩 되살린다: 하나씩 삭제한 것과 같은 사본을 쓴다
  await open(dev); await cut2(); await p.locator('.tdBin').click(); const rows = p.locator('.careTrash>li'); await rows.first().waitFor(); assert.equal(await rows.count(), 2); assert.equal(await p.evaluate(() => document.getElementById('tdBox').open), false);
  for (const n of [2, 3]) { await rows.filter({ hasText: 'tidy-a' + n }).getByRole('button', { name: /되살리기/ }).click(); await until(p, (n) => /되살렸어요/.test(document.querySelector('.careDone')?.textContent || '') && document.querySelectorAll('.careTrash>li').length === 3 - n, n); }
  const back = await values(server, 'tidyTreeA'); assert.deepEqual([back.moments['tidy-a2'].memo, back.moments['tidy-a2'].shape, back.moments['tidy-a3'].memo, back.stayMomentKey], ['둘째 메모', '별', '셋째 메모', 'tidy-a2']); assert.equal((await trees(server))[0].moments.length, 4);
  assert.deepEqual(dev.errors.filter((e) => !/500/.test(e)), []);
});

test('#3115 트리 메뉴에서 정리를 열고, 하나씩 삭제와 같은 말로 알리며, 내 재생목록이 삭제 · 되돌리기 · 옮기기를 따라간다', opts, async (t) => {
  const { server, dev } = await start(t), { p } = dev, A2 = ['tidy-a2', 'tidyTreeA'], A3 = ['tidy-a3', 'tidyTreeA'], B2 = ['tidy-b2', 'tidyTreeB'];
  // 5.1 이 새로 읽는 순간(유튜브가 아닌 링크)도 하나씩 · 한꺼번에 삭제된다
  const live = await ask(server, WS), first = live.state.trees[0]; first.moments.push({ ...moment('tidy-a5', 'tidy-a1', V(5)), url: 'https://example.com/photo.jpg', startSeconds: undefined, endSeconds: undefined });
  const put = await fetch(server.origin + '/api/workspace', { method: 'PATCH', headers: { cookie: 'lt5test=subject-a', origin: server.origin, 'content-type': 'application/json' }, body: JSON.stringify({ expectedRevision: live.revision, expectedSubject: live.subject, clientKey: 'photo-1', trees: { upsert: [first], remove: [] } }) }); assert.equal(put.status, 200, await put.text());
  await dev.go('/v51/tree?t=tidyTreeA'); await until(p, () => !!TreePage.tree?.key && typeof Care51 === 'object');
  await p.evaluate((l) => account.changePlaylists(() => [l]), lists(['tidy-a2', 'tidy-b2', 'tidy-a3', 'tidy-a5'])); assert.deepEqual((await seenIn(p)).slice(0, 3), [A2, B2, A3]);
  // 하나씩 삭제
  const count = () => p.evaluate(() => TreePage.tree.moments.length), one = async (id) => { await p.evaluate((id) => { document.getElementById('toast').textContent = ''; TreePage.show(id); }, id); await pickMore(p, '지우기'); await until(p, () => /순간 1개를 삭제했어요/.test(document.getElementById('toast').textContent)); };
  await one('tidy-a2'); assert.deepEqual((await seenIn(p)).slice(0, 2), [B2, A3], '삭제한 순간은 목록에서 빠진다'); await p.locator('#toast button').click(); await until(p, () => TreePage.tree.moments.length === 5); assert.deepEqual((await seenIn(p)).slice(0, 3), [A2, B2, A3], '되돌리면 있던 자리로'); assert.deepEqual(await bin(server), []);
  await one('tidy-a5'); assert.equal((await trees(server))[0].moments.some((m) => m.id === 'tidy-a5'), false, '유튜브가 아닌 순간도 삭제된다'); assert.equal((await seenIn(p)).length, 3); await p.locator('#toast button').click(); await until(p, () => TreePage.tree.moments.length === 5); assert.equal((await trees(server))[0].moments.find((m) => m.id === 'tidy-a5').url, 'https://example.com/photo.jpg');
  // 트리 메뉴 → 한꺼번에 정리: 그 트리가 펼쳐진 채 열리고, 닫으면 메뉴 단추로 돌아온다
  await press51(p, '#treeCare'); await p.locator('#care').getByRole('button', { name: '한꺼번에 정리' }).click(); await p.locator('.tdTree[open] summary b', { hasText: '첫 트리' }).waitFor(); assert.equal(await p.evaluate(() => document.getElementById('care').open), false);
  await pick(p, '첫 트리', ['말 tidy-a2', '말 tidy-a3', '말 tidy-a5']); await press(p, '삭제'); await p.locator('#askYes').click(); await said(p, /순간 3개를 삭제했어요/); assert.equal(await count(), 2); assert.deepEqual(await seenIn(p), [B2]);
  await undo(p, /순간 3개를 되돌렸어요/); assert.deepEqual((await seenIn(p)).slice(0, 3), [A2, B2, A3]); assert.deepEqual(await bin(server), []);
  // 옮긴 순간은 번호가 그대로라 새 트리의 것으로 따라가고, 복사본은 목록에 끼어들지 않는다
  await pick(p, '첫 트리', ['말 tidy-a2']); await press(p, '옮기기'); await goal(p, '셋째 트리'); await said(p, /순간 1개를 옮겼어요/); assert.deepEqual((await seenIn(p)).slice(0, 3), [['tidy-a2', 'tidyTreeC'], B2, A3]);
  await undo(p); assert.deepEqual((await seenIn(p))[0], A2); await pick(p, '첫 트리', ['말 tidy-a2']); await press(p, '복사'); await goal(p, '셋째 트리'); await said(p, /복사했어요/); assert.equal((await seenIn(p)).length, 4); await undo(p);
  await p.keyboard.press('Escape'); await until(p, () => !document.getElementById('tdBox').open && document.activeElement?.id === 'treeCare');
  // 하나씩 옮기기(⋯ 메뉴)와 트리 삭제 · 되돌리기
  await p.evaluate(() => account.move('tidyTreeA', 'tidy-a3', 'tidyTreeC')); assert.deepEqual((await seenIn(p)).slice(0, 3), [A2, B2, ['tidy-a3', 'tidyTreeC']]);
  await press51(p, '#treeCare'); await p.locator('#care').getByRole('button', { name: '이 트리 삭제' }).click(); await p.locator('.careBad').click(); await until(p, () => location.pathname.endsWith('/space')); assert.deepEqual(await seenIn(p), [B2, ['tidy-a3', 'tidyTreeC']]);
  await p.locator('#toast button').click(); await until(p, () => location.pathname.endsWith('/tree') && TreePage.tree?.key === 'tidyTreeA'); assert.deepEqual((await seenIn(p)).slice(0, 3), [A2, B2, ['tidy-a3', 'tidyTreeC']]); assert.deepEqual(await bin(server), []); assert.deepEqual(dev.errors, []);
});

test('#3213 공개 표시가 붙은 목록에서 더보기를 열기 전의 스크롤 알림은 새 메뉴를 닫지 않는다', opts, async (t) => {
  const { dev } = await start(t);
  const { p } = dev;
  await p.setViewportSize({ width: 360, height: 844 });
  await dev.go('/v51/space');
  await p.locator('#plots .plot .spVis').first().waitFor();
  // 위치 변경과 메뉴 열기를 한 프레임에 처리하면 앞선 스크롤 알림은 메뉴가 열린 뒤에 도착한다.
  const stayed = await p.evaluate(async () => {
    const space = document.getElementById('space');
    const before = space.scrollTop;
    const scrolled = new Promise((resolve) => space.addEventListener('scroll', resolve, { once: true }));
    space.scrollTop = before ? 0 : 12;
    const at = space.scrollTop;
    if (at === before) return false;
    document.getElementById('spMore').click();
    await scrolled;
    return space.scrollTop === at && !document.getElementById('spMenu').hidden;
  });
  assert.equal(stayed, true);
  assert.equal(await p.locator('#spTidy').isVisible(), true);
  // 조금 밀린 것(40px 까지)은 굴린 것이 아니다. 정말 굴리면 닫힌다
  await p.locator('#space').evaluate((e) => { e.scrollTop += 120; });
  await p.locator('#spMenu').waitFor({ state: 'hidden' });
  assert.deepEqual(dev.errors, []);
});

test('#3115 정리 화면: 360·390·768·1366, 밝고 어두운 화면에서 누름 칸 44px · 넘침 0 · Tab', opts, async (t) => {
  const { dev } = await start(t), { p } = dev;
  const look = async (tag, within = '#tdBox') => {
    await p.mouse.move(0, 0); await p.waitForTimeout(80); if (SHOTS) await p.screenshot({ path: SHOTS + '/' + tag.replaceAll(' ', '-') + '.png' });
    const over = await p.evaluate((s) => { const d = document.querySelector(s), b = d.getBoundingClientRect(); return [...d.querySelectorAll('*')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > b.right + 1 || r.left < b.left - 1); }).map((e) => e.className || e.tagName); }, within);
    assert.deepEqual(over, [], tag + ' 넘침'); const hits = await p.evaluate(auditHitOwners, { within }); assert.deepEqual([hits.count > 0, hits.small, hits.misses], [true, [], []], tag);
  };
  for (const width of [360, 390, 768, 1366]) {
    await p.setViewportSize({ width, height: width < 768 ? 844 : 800 });
    for (const theme of ['dark', 'light']) {
      await open(dev); await p.evaluate((v) => { document.documentElement.dataset.theme = v; }, theme); const tag = width + ' ' + theme;
      await pick(p, '첫 트리', ['말 tidy-a2']).catch(() => {}); await look(tag + ' pick'); await press(p, '복사'); await look(tag + ' goal'); await goal(p, '셋째 트리'); await said(p, /복사했어요/); await look(tag + ' said'); await undo(p);
      await p.locator('.tdTabs button', { hasText: '겹친 순간' }).click(); await p.locator('.tdGroup').first().waitFor(); await look(tag + ' double'); await p.locator('.tdTabs button', { hasText: '꼬리표' }).click(); await look(tag + ' tag'); await p.locator('.tdTag').first().click(); await look(tag + ' fix');
      await p.keyboard.press('Escape'); await until(p, () => !document.getElementById('tdBox').open && document.activeElement?.id === 'spMore'); await look(tag + ' space', '#space header');
    }
  }
  await open(dev); for (let i = 0; i < 12; i += 1) { await p.keyboard.press(i % 5 === 4 ? 'Shift+Tab' : 'Tab'); assert.equal(await p.evaluate(() => document.getElementById('tdBox').contains(document.activeElement)), true); }
  assert.deepEqual(dev.errors, []);
});

// ---- #3222: 공유 창과 공개 단추(시험 시간이 넉넉한 묶음이라 여기에 둔다). 공개 안내는 나만 보기일 때만, 링크만 보내면 소개는 그대로, 공개가 가운데서 실패하면 반만 켜진 채 두지 않는다 ----
const launchBrowser = () => launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
const installStubs = (p) => p.evaluate(() => {
  window.__copy = '';
  window.__blockCopy = false;
  window.__opened = [];
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async (text) => { if (window.__blockCopy) throw new Error('blocked'); window.__copy = String(text); } }
  });
  window.open = (url) => { window.__opened.push(String(url)); return null; };
});

const openShare = async (p) => {
  await p.locator('#treeSend').click();
  await p.waitForFunction(() => {
    const d = document.getElementById('share');
    return d.open && !d.classList.contains('busy') && document.getElementById('sharePic').src.startsWith('data:');
  }, null, { timeout: 20000 });
};
const openState = (p, key) => p.evaluate(async (k) => {
  const read = (tail) => fetch('/api/trees/' + encodeURIComponent(k) + tail).then((r) => r.json());
  return [(await read('/visibility')).visibility, (await read('/discover')).discover === true];
}, key);
const noteShown = (p) => p.evaluate(() => !document.getElementById('shareOpenNote').hidden);
const waitNote = (p, on) => p.waitForFunction((want) => !document.getElementById('shareOpenNote').hidden === want, on, { timeout: 8000 });
const closeShare = async (p) => {
  await p.locator('#share [data-shut]').click();
  await p.waitForFunction(() => !document.getElementById('share').open, null, { timeout: 8000 });
};
const treeReady = (p) => p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
const pressed = (p, on) => p.waitForFunction((want) => document.getElementById('treeOpen').getAttribute('aria-pressed') === String(want), on, { timeout: 10000 });

test('#3222 공유 창 안내: 나만 보기에만 있고, 공개한 트리 · 못 읽었을 때 · 답을 기다릴 때는 없으며, 만들고 거둔 뒤에도 맞다(5.1 과 5, 390·1366)', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const [base, width] of [['v51', 390], ['v51', 1366], ['v5', 390]]) {
    const dev = await device(browser, server.origin, { width });
    const { p } = dev, at = base + ' ' + width;
    const key = await saveTree(dev, { name: '안내 시험' });
    await dev.go('/' + base + '/tree?t=' + encodeURIComponent(key));
    await treeReady(p);
    await installStubs(p);
    const url = '**/api/trees/*/visibility*';
    // 답을 기다리는 동안과 못 읽었을 때는 말하지 않는다.
    let release; const gate = new Promise((r) => { release = r; });
    const slow = async (route) => { await gate; await route.fallback(); };
    await p.route(url, slow);
    await openShare(p);
    assert.equal(await noteShown(p), false, at + ': 답이 오기 전');
    release();
    await waitNote(p, true);
    await closeShare(p);
    await p.unroute(url, slow);
    const down = (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":{"code":"x"}}' });
    await p.route(url, down);
    await openShare(p);
    await p.waitForTimeout(300);
    assert.equal(await noteShown(p), false, at + ': 못 읽었을 때');
    await closeShare(p);
    await p.unroute(url, down);
    // 링크를 만들면 사라지고, 소개는 꺼진 그대로다.
    await openShare(p);
    await waitNote(p, true);
    await p.locator('#share [data-share=link]').click();
    await p.waitForFunction(() => !!Share.shareId && !!window.__copy, null, { timeout: 15000 });
    assert.equal(await noteShown(p), false, at + ': 링크를 만든 뒤');
    assert.deepEqual(await openState(p, key), ['public', false], at + ': 링크만 보내면 소개는 켜지지 않는다');
    await closeShare(p);
    await openShare(p);
    await p.waitForTimeout(300);
    assert.equal(await noteShown(p), false, at + ': 공개한 트리를 다시 열었을 때');
    // 거두고 나만 보기로 되돌리면 다시 보인다.
    if (base === 'v5') await p.locator('#share [data-share=more]').click();
    await p.locator('#share [data-share=revoke]').click();
    if (base === 'v51') { await p.waitForFunction(() => document.getElementById('ask').open && /취소할까요/.test(document.getElementById('askText').textContent), null, { timeout: 10000 }); await p.locator('#askYes').click(); }      // #3209: 거두기 전에 먼저 묻는다
    await p.waitForFunction(() => document.getElementById('ask').open && /되돌릴까요/.test(document.getElementById('askText').textContent), null, { timeout: 10000 });
    await p.locator('#askYes').click();
    await pressed(p, false);
    await openShare(p);
    await waitNote(p, true);
    await closeShare(p);
    assert.deepEqual(dev.errors, [], at + ': 화면 오류 0');
    await dev.ctx.close();
  }
});

test('#3222 [공개]는 공개와 소개를 함께 켜고, 가운데서 실패하면 반만 켜진 채 두지 않으며 성공했다고 하지 않는다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 390 });
  const { p } = dev;
  const start = async (name) => {
    const key = await saveTree(dev, { name });
    await dev.go('/v51/tree?t=' + encodeURIComponent(key));
    await treeReady(p);
    return key;
  };
  const toast = (text) => p.waitForFunction((want) => document.getElementById('toast').textContent === want, text, { timeout: 10000 });
  const first = await start('한 번에 공개');
  await tapOpen(p);
  await p.locator('#treeRanges [data-range="public"]').click();
  // 처음 한 번만 묻는다. [그만]이면 그대로이고, [공개하기]를 누른 뒤로는 다시 묻지 않는다(아래의 여섯 번은 창 없이 간다)
  await p.locator('.tbAsk').waitFor(); assert.match(await p.locator('.tbAsk').innerText(), /모두에게 공개할까요\?[\s\S]*속마음은 나만 봐요/);
  await p.locator('.tbAsk .line').click(); await p.locator('.tbAsk').waitFor({ state: 'detached' }); assert.deepEqual(await openState(p, first), ['private', false], '[그만]은 아무것도 바꾸지 않는다');
  await tapOpen(p); await p.locator('#treeRanges [data-range="public"]').click(); await p.locator('.tbAsk .yes').click();
  await toast('둘러보기에 보여요');
  assert.deepEqual(await openState(p, first), ['public', true], '둘 다 켠다');
  assert.equal(await p.locator('#treeOpen').textContent(), '모두에게 공개');
  const cases = [
    ['PUT', /\/visibility$/, false], ['GET', /\/visibility$/, false], ['POST', /\/api\/shares$/, false],
    ['PUT', /\/discover$/, false], ['PUT', /\/visibility$/, true], ['PUT', /\/discover$/, true]
  ];
  for (const [method, path, lostAnswer] of cases) {
    const name = method + ' ' + path.source + (lostAnswer ? ' 답만 잃음' : ' 실패');
    const key = await start(name);
    let hits = 0;
    let reads = 0;
    const writes = [];
    const once = async (route) => {
      const req = route.request();
      if (req.method() === 'GET' && /\/visibility$/.test(new URL(req.url()).pathname)) reads += 1;
      if (req.method() !== 'GET') writes.push(req.method());
      if (req.method() !== method || !path.test(new URL(req.url()).pathname) || hits) return route.fallback();
      hits += 1;
      if (lostAnswer) await route.fetch();
      return route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":{"code":"server_error"}}' });
    };
    await p.route('**/api/**', once);
    await tapOpen(p);
    await p.locator('#treeRanges [data-range="public"]').click();
    // 소개까지 켜졌는데 마지막 답만 잃은 것은 다 된 것이다. 그 밖에는 나만 보기로 돌아가고 다시 하라고 한다.
    const whole = lostAnswer && /discover/.test(path.source);
    await toast(whole ? '둘러보기에 보여요' : '다시 시도해 주세요');
    assert.equal(hits, 1, name);
    if (method === 'GET') {
      assert.equal(reads, 2, '처음에 못 읽으면 화면에 보여 줄 상태만 다시 읽는다');
      assert.deepEqual(writes, [], '확인하지 못한 상태에서 공개하지 않는다');
    }
    assert.deepEqual(await openState(p, key), whole ? ['public', true] : ['private', false], name + ': 서버');
    assert.deepEqual(await p.evaluate(() => [document.getElementById('treeOpen').textContent, document.getElementById('treeOpen').getAttribute('aria-pressed')]), whole ? ['모두에게 공개', 'true'] : ['나만 보기', 'false'], name + ': 화면');
    await p.unroute('**/api/**', once);
  }
  assert.deepEqual(dev.errors, [], '화면 오류 0');
  await dev.ctx.close();
});
