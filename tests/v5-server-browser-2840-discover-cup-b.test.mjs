// #2840 (2 연결) 러브트리 5 화면 시험 — 발견·취향 월드컵 주제.
// 공통 준비(서버·화면 열기·공용 도움 함수)는 tests/helpers/v5-server-2840.mjs 에 있다.
// 원래 tests/v5-server-browser-2840.test.mjs 한 파일이던 시험을 CI 파일 시간 초과를 막기 위해 주제별로 옮겼다(시험 내용·기대값은 그대로).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, ROOT, SITE, VIDEO, REQUIRE, page, nick, device, LANGS5, hangulLeft, langPage, MOMENTS, saveTree, openTree, tightOn, PLAY7, arcade, playMe, skipTour, arcadeAudit, F_MOMENTS, fOpenTree, fGuest, heroGuest, heroHead, V4, shapeAudit, V15, shapeAudit15, cupAudit, cupLangAudit, langSurfaceAudit, wideFont, launchV5BrowserWithYouTubeFake, auditHitOwners, auditOverlapOwners, laySize, layBad, layWide, layTree, layOpen } from './helpers/v5-server-2840.mjs';
import { validateState } from '../public/v41/domain.mjs';
import { installFakeYouTube } from './helpers/tree-2237.mjs';
import { chromium, skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';
import { tapOpen, press51 } from './helpers/v5-server-2840-tree.mjs';
import { settleRects } from './helpers/v5-steady-2840.mjs';

// ================= #3063 M4b: 러브트리 5.1(/v51/) 보드 · 달력 · 길 =================
// 트리 화면 시험 파일은 시간이 한도에 가까워, 시간이 남는 이 파일에 둔다. 도구 · 저장 · 되돌리기 · 끌어 바꾸기(휴대폰 꾹 눌러 끌기) · 비공개 · 여섯 말 · 44px 를 본다.
const day4b = (d, m = 11, y = 2026) => new Date(y, m, d, 12).getTime();
const save4b = (dev, skin, { n = 6, pre = 'm4b', name = 'M4b tree', memo = '' } = {}) => dev.p.evaluate(async ({ skin, name, ms }) => (await account.save({ name, skin, moments: ms })).key, { skin, name,
  ms: Array.from({ length: n }, (_, i) => ({ ...MOMENTS[i % 3], momentKey: pre + '-moment-' + String(i + 1).padStart(4, '0'), note: 'M' + (i + 1), videoTitle: 'V' + (i + 1), memo: i === 1 ? memo : '', shape: ['하트', '별', '', '물방울', '멋짐', '귀여움'][i % 6], at: day4b(i === 0 ? 2 : 3 + i * 2) })) });
const open4b = async (dev, key) => {
  await dev.go('/v51/tree?t=' + encodeURIComponent(key));
  await dev.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && !!document.getElementById('treeShape').dataset.shape, null, { timeout: 20000 });
  await dev.p.waitForTimeout(250);
};
const wear4b = async (dev, id) => {
  await dev.p.evaluate((id) => { document.getElementById('seeShape').click(); const name = SHAPES[id].name; [...document.querySelectorAll('#shapeMenu button')].find((b) => b.textContent === name).click(); }, id);
  await dev.p.waitForFunction((id) => document.getElementById('treeShape').dataset.shape === id, id, { timeout: 5000 });
  await dev.p.waitForTimeout(120);
};
const clean4b = async (dev, label, within = '#treePage') => {
  const a = await dev.p.evaluate(auditOverlapOwners, { within }), b = await dev.p.evaluate(auditHitOwners, { within });
  assert.deepEqual([a.padSteal.map((x) => x.name), a.blocked.map((x) => x.name), a.unreachable, a.smallFront, b.small], [[], [], [], [], []], label + ': 누름 칸 44px · 가로채기 0');
  assert.ok(b.overflowX <= 1, label + ': 가로 넘침 0');
};
const saved4b = (dev, key) => dev.p.evaluate(async (k) => (await (await fetch('/api/v5/tree-extras?treeId=' + encodeURIComponent(k))).json()).extras, key);
const until4b = async (read, ok, label) => { let v; for (let i = 0; i < 60; i += 1) { v = await read(); if (ok(v)) return v; await new Promise((r) => setTimeout(r, 100)); } assert.fail(label + ': ' + JSON.stringify(v)); };
const mid4b = async (loc) => { const r = await loc.boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
const drag4b = async (dev, a, b) => { await dev.p.mouse.move(...a); await dev.p.mouse.down(); await dev.p.mouse.move(a[0] + 9, a[1] + 4); await dev.p.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 4 }); await dev.p.mouse.move(...b, { steps: 4 }); await dev.p.mouse.up(); };
// 손가락 끌기: wait 만큼 꾹 누른 뒤 끈다(진짜 터치 사건 — 브라우저가 화면을 굴리려 하면 여기서 걸린다).
const touch4b = async (cdp, a, b, wait = 0) => {
  const at = (x, y) => [{ x, y, id: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(...a) });
  if (wait) await new Promise((r) => setTimeout(r, wait));
  for (let i = 1; i <= 8; i += 1) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(a[0] + (b[0] - a[0]) * i / 8, a[1] + (b[1] - a[1]) * i / 8) }); await new Promise((r) => setTimeout(r, 16)); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
const order4b = (dev) => dev.p.evaluate(() => TreePage.tree.moments.map((m) => m.note).join(''));
const serverOrder4b = async (server, key) => (await server.workspace('subject-a')).doc.trees.find((x) => x.id === key).moments.map((m) => m.note).join('');
const undo4b = async (dev) => { await dev.p.waitForFunction(() => /순서를 바꿨어요/.test(document.getElementById('toast')?.textContent || ''), null, { timeout: 5000 }); await dev.p.locator('#toast button').click(); };

test('#3063 M4b /v51/ 보드 · 달력 · 길(1366): 도구 · 끌어 차례 바꾸기와 되돌리기 · 보드와 달력을 잇달아 고쳐도 서로 지우지 않음 · 다시 열어도 그대로', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  const key = await save4b(dev, 'board'), other = await save4b(dev, 'board', { pre: 'm4o', name: 'Other board' });
  await open4b(dev, key);
  const shape = p.locator('#treeShape'), tool = (id) => shape.locator('[data-tool=' + id + ']');
  assert.deepEqual(await shape.locator('[data-tool]').evaluateAll((l) => l.map((b) => b.dataset.tool)), ['memo', 'text', 'paper', 'pin', 'yarn', 'feel', 'undo', 'order'], '내 보드의 도구 줄');
  assert.equal(await tool('undo').isDisabled(), true, '고친 것이 없으면 되돌리기는 잠겨 있다');
  await press51(p, '#seeBig'); await p.waitForTimeout(200);
  await clean4b(dev, '1366 보드(전체 보기)');
  // 바탕 9색 · 줄 / 민무늬 / 모눈
  await tool('paper').click();
  assert.deepEqual([await shape.locator('.fit [data-paper]').count(), await shape.locator('.fit [data-lines]').count()], [9, 3], '바탕 9색과 종이 셋');
  await clean4b(dev, '1366 보드 바탕 창');
  await shape.locator('.fit [data-paper="8"]').click(); await shape.locator('.fit [data-lines="2"]').click(); await tool('paper').click();
  assert.equal(await shape.locator('.fit').count(), 0, '같은 도구를 다시 누르면 창이 닫힌다');
  assert.deepEqual(await shape.locator('.pinboard').evaluate((b) => [getComputedStyle(b).backgroundColor, b.dataset.lines]), ['rgb(229, 221, 248)', 'grid'], '라벤더 모눈');
  // 메모지 · 글(크기 · 색 · 지우기) · 되돌리기
  await tool('memo').click(); await p.keyboard.type('stick'); await p.keyboard.press('Enter');
  await tool('text').click(); await p.keyboard.type('words'); await p.keyboard.press('Enter');
  assert.deepEqual(await shape.locator('.word').allTextContents(), ['stick', 'words']);
  await shape.locator('.word.ink').click(); await shape.locator('.wordBar .wordSize').click(); await shape.locator('.wordBar .wordInk').click();
  assert.deepEqual(await shape.locator('.word.ink').evaluate((e) => [e.style.fontSize, e.style.color]), ['1.4em', 'rgb(217, 70, 111)'], '글자 크기와 색');
  await shape.locator('.wordBar .wordX').click();
  assert.deepEqual(await shape.locator('.word').allTextContents(), ['stick'], '✕ 로 지운다');
  await tool('undo').click();
  assert.deepEqual(await shape.locator('.word').allTextContents(), ['stick', 'words'], '되돌리기로 돌아온다');
  // 핀에서 핀으로 끌면 실, 까닭 적기 · 실 색
  await drag4b(dev, await mid4b(shape.locator('.card[data-key] .pin').nth(0)), await mid4b(shape.locator('.card[data-key] .pin').nth(2)));
  await shape.locator('.why.editing').waitFor({ timeout: 4000 }); await p.keyboard.type('because'); await p.keyboard.press('Enter');
  await tool('yarn').click(); await shape.locator('.fit [data-c="2"]').click(); await shape.locator('.fit [data-dash]').click(); await tool('yarn').click();
  assert.equal(await shape.locator('.ties .tie').count(), 1, '이은 실만 보인다(저절로 거는 실 없음)');
  // 감정 거르기는 보는 동안만
  await tool('feel').click(); await shape.locator('.fit [data-feel="0"]').click();
  assert.equal(await shape.locator('.card.filteredOut').count(), 5, '설렘이 아닌 카드 다섯이 흐려진다');
  await shape.locator('.fit [data-feel="-1"]').click(); await tool('feel').click();
  // 넓은 화면: 사진을 끌면 자리만 바뀌고, 차례는 [자리대로 차례]로 바뀐다 → 알림의 되돌리기
  const nums = shape.locator('.card[data-key] .node u');
  const hidden4b = () => shape.locator('.pinboard').evaluate((b) => [...b.querySelectorAll('.card[data-key] .node u')].filter((u) => { const r = u.getBoundingClientRect(); return b.getRootNode().elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) !== u; }).length);
  assert.equal(await hidden4b(), 0, '번호(차례 손잡이)가 다른 카드에 가려지지 않는다');
  await drag4b(dev, await mid4b(nums.nth(0)), await mid4b(nums.nth(3)));
  assert.equal(await order4b(dev), 'M1M2M3M4M5M6', '다른 사진의 번호 위에 놓아도 차례는 그대로다');
  await until4b(() => saved4b(dev, key), (v) => !!v.looks?.board?.spots?.['m4b-moment-0001'], '놓은 자리가 남는다');
  await tool('order').click();
  // 1번 사진은 4번 사진의 번호 위, 곧 아랫줄 맨 왼쪽에 놓였다(4번보다 4px 쯤 왼쪽). 왼쪽 위에서 오른쪽 아래로 읽으면 윗줄 2 · 3, 아랫줄 1 · 4 · 5 · 6 이다.
  assert.equal(await order4b(dev), 'M2M3M1M4M5M6', '놓은 자리대로 차례가 바뀐다');
  await until4b(() => serverOrder4b(server, key), (v) => v === 'M2M3M1M4M5M6', '서버 차례');
  await undo4b(dev);
  assert.equal(await order4b(dev), 'M1M2M3M4M5M6', '되돌리기');
  await until4b(() => serverOrder4b(server, key), (v) => v === 'M1M2M3M4M5M6', '서버 차례 되돌림');
  // 보드를 고치고 바로 달력을 고친다: looks 는 통째로 가는 값이라 서로 지우지 않아야 한다.
  await tool('paper').click(); await shape.locator('.fit [data-paper="7"]').click(); await tool('paper').click();
  await wear4b(dev, 'calendar');
  await shape.locator('.tear').click();
  await p.waitForFunction(() => TreePage.at === 1, null, { timeout: 5000 });
  const shut = async () => { await p.waitForTimeout(150); if (await p.locator('#bigPop:not([hidden]) .bpX').count()) await p.locator('#bigPop .bpX').click(); };      // [전체 보기] 에서 순간이 넘어가면 가운데 작은 창이 열린다(M4a)
  await shut();
  let ex = await until4b(() => saved4b(dev, key), (v) => v?.looks?.torn?.length === 1 && v.looks.board?.tone === 7, '보드와 달력이 함께 남는다');
  assert.deepEqual([ex.looks.board.words.map((w) => w.text), ex.looks.board.ties.map((x) => x.why), ex.looks.board.paper, ex.looks.board.lines, ex.looks.board.yarn], [['stick', 'words'], ['because'], 2, 2, { c: 2, w: 1, dash: true }], '보드의 글 · 실 · 바탕 · 종이 (새 바탕은 /v5/ 에서 가까운 색)');
  // 달력: 달 칸 · 날 정하기 → D+n → 바꾸기 → 지우기 · 다시 붙이기
  await clean4b(dev, '1366 달력(전체 보기)');
  assert.deepEqual([await shape.locator('.cd.has').count(), await shape.locator('.cmNav b').textContent()], [6, '2026.12'], '담은 날 여섯 칸');
  assert.equal(await shape.locator('.leafday.top .calHead').textContent(), await p.evaluate(() => T('calSince', 4)), '날을 정하기 전에는 처음 담은 날(12월 2일)부터 센다');
  await shape.locator('.setLove').click(); await shape.locator('.loveIn').fill('2026-12-02');
  await shape.locator('strong.dday, button.dday').waitFor({ timeout: 4000 });
  assert.equal(await shape.locator('.leafday.top .calHead').textContent(), await p.evaluate(() => T('calSince', 4)), '12월 2일이 첫날 → 12월 5일은 4일째');
  assert.deepEqual(await shape.locator('.cd.love em').evaluate((e) => [e.textContent, e.getAttribute('aria-label')]), ['♥', '그날']);
  await until4b(() => saved4b(dev, key), (v) => v.anniversaryDate === '2026-12-02', '날은 이미 있는 기념일 칸에 남는다');
  await shape.locator('.dday').click(); await clean4b(dev, '1366 달력 날 메뉴');
  await shape.locator('[data-love=fix]').click(); await shape.locator('.loveIn').fill('2026-12-01');
  await p.waitForFunction(() => document.querySelector('#treeShape .limeBox').shadowRoot.querySelector('.leafday.top .calHead')?.textContent === T('calSince', 5), null, { timeout: 4000 });
  await shape.locator('.dday').click(); await shape.locator('[data-love=off]').click(); await shape.locator('.setLove').waitFor({ timeout: 4000 });
  ex = await until4b(() => saved4b(dev, key), (v) => v.anniversaryDate === null, '지우면 비운다');
  assert.ok(!('loveDay' in ex.looks), '날을 looks 에 또 적지 않는다');
  await shape.locator('.untear').click();
  await until4b(() => saved4b(dev, key), (v) => v.looks.torn.length === 0 && v.looks.board.words.length === 2, '다시 붙이기 · 보드는 그대로');
  assert.equal(await p.evaluate(() => TreePage.at), 0, '붙인 장으로 돌아온다'); await shut();
  await shape.locator('.cmPrev').click(); assert.equal(await shape.locator('.cmNav b').textContent(), '2026.11');
  await shape.locator('.cmNext').click();
  await drag4b(dev, await mid4b(shape.locator('.cd.has').nth(0)), await mid4b(shape.locator('.cd.has').nth(2)));
  assert.equal(await order4b(dev), 'M3M2M1M4M5M6', '달 칸에서 끌어 차례 바꾸기');
  await undo4b(dev); assert.equal(await order4b(dev), 'M1M2M3M4M5M6');
  // 길: 길 위에서 감정 고르기 · 길 색 · 끌어 바꾸기 · 되돌리기
  await wear4b(dev, 'path');
  await clean4b(dev, '1366 길(전체 보기)');
  const ink = () => p.evaluate(() => [...document.querySelectorAll('#treeShape .roadLand linearGradient')].slice(0, 1).flatMap((g) => [...g.children].map((s) => s.getAttribute('stop-color'))));
  assert.deepEqual(await ink(), ['#ff98be', '#ffb454'], '설렘에서 웃음으로 물든다');
  await p.locator('.roadFeel').nth(2).click();
  assert.deepEqual([(await ink())[0], await p.locator('.roadFeel[aria-pressed=true]').textContent()], ['#8aceff', '뭉클'], '고른 감정으로 길 색이 바뀐다');
  await p.locator('.roadFeel').nth(4).click();
  await until4b(() => saved4b(dev, key), (v) => v.moments['m4b-moment-0001'].shape === '귀여움', '잇달아 골라도 마지막 감정이 남는다');
  await p.locator('.roadFeel').nth(4).click();
  assert.equal(await p.locator('.roadFeel[aria-pressed=true]').count(), 0, '다시 누르면 지운다');
  await drag4b(dev, await mid4b(p.locator('.roadOne').nth(1)), await mid4b(p.locator('.roadOne').nth(4)));
  assert.equal(await order4b(dev), 'M1M5M3M4M2M6', '길에서 끌어 차례 바꾸기');
  await undo4b(dev); await until4b(() => serverOrder4b(server, key), (v) => v === 'M1M2M3M4M5M6', '길 되돌리기');
  // 새로 열어도 그대로 · 다른 트리의 보드는 제 것만
  await p.waitForTimeout(500);
  await open4b(dev, key); await wear4b(dev, 'board');
  assert.deepEqual([await shape.locator('.word').allTextContents(), await shape.locator('.ties .tie').count(), await shape.locator('.pinboard').evaluate((b) => [getComputedStyle(b).backgroundColor, b.dataset.lines])], [['stick', 'words'], 1, ['rgb(216, 232, 246)', 'grid']], '다시 열어도 보드 그대로');
  await open4b(dev, other);
  assert.deepEqual([await shape.locator('.word').count(), await shape.locator('.ties .tie').count(), await shape.locator('.pinboard').evaluate((b) => b.dataset.lines), await tool('undo').isDisabled()], [0, 0, 'lined', true], '보드는 트리마다 따로');
  assert.deepEqual(dev.errors, [], '1366 화면 오류 0');
});

test('#3063 M4b /v51/ 보드 · 달력 · 길(390): 꾹 눌러 끌기로 차례 바꾸기 · 굴리기는 그대로 · 44px · 넘침 0', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 390 }), { p } = dev, cdp = await dev.ctx.newCDPSession(p), shape = p.locator('#treeShape');
  const key = await save4b(dev, 'board', { n: 18 }), first = Array.from({ length: 18 }, (_, i) => 'M' + (i + 1)), swapped = (i, j) => { const a = [...first]; [a[i], a[j]] = [a[j], a[i]]; return a.join(''); };
  await open4b(dev, key);
  for (const id of ['board', 'calendar', 'path']) { if (id !== 'board') await wear4b(dev, id); await clean4b(dev, '390 ' + id); }
  await press51(p, '#seeBig'); await p.waitForTimeout(250);
  // 길: 그냥 밀면 굴러가고(차례 그대로), 꾹 눌러 끌면 바뀐다.
  await clean4b(dev, '390 길(전체 보기)');
  const road = p.locator('.roadOne');
  await touch4b(cdp, await mid4b(road.nth(7)), await mid4b(road.nth(1)));
  await p.waitForTimeout(200);
  assert.equal(await order4b(dev), first.join(''), '그냥 밀면 차례는 그대로');
  // 11판의 맞춤 배치에서는 열여덟 순간이 한 화면에 들어간다. 굴릴 길이 없는 경우에도 끌어 바꾸지 않는다.
  const fit=await p.evaluate(()=>{const r=document.querySelector('.roadRoll'),b=r.getBoundingClientRect();return {top:r.scrollTop,space:r.scrollHeight-r.clientHeight,all:[...r.querySelectorAll('.roadOne')].every(e=>{const a=e.getBoundingClientRect();return a.top>=b.top-1&&a.bottom<=b.bottom+1})}});
  assert.deepEqual(fit,{top:0,space:0,all:true},'한 화면에 맞으면 밀어도 모든 순간과 차례가 그대로');
  await p.evaluate(() => { document.querySelector('.roadRoll').scrollTop = 0; });
  await touch4b(cdp, await mid4b(road.nth(1)), await mid4b(road.nth(3)), 520);
  assert.equal(await order4b(dev), swapped(1, 3), '꾹 눌러 끌면 2번과 4번이 바뀐다');
  await undo4b(dev); assert.equal(await order4b(dev), first.join(''), '되돌리기');
  // 실제로 넘치는 길: 같은 390 너비의 낮은 화면과 서른 순간에서도 그냥 밀면 굴러가고 차례는 그대로다.
  const long=await save4b(dev,'path',{n:30,pre:'m4bscroll',name:'M4b 긴 길'});await p.setViewportSize({width:390,height:520});await open4b(dev,long);
  await p.waitForFunction(()=>{const r=document.querySelector('.roadRoll');return r&&r.scrollHeight-r.clientHeight>20});
  const longOrder=await order4b(dev),points=await p.evaluate(()=>{const r=document.querySelector('.roadRoll'),b=r.getBoundingClientRect(),nodes=[...r.querySelectorAll('.roadOne')],first=nodes[0],mid=e=>{const z=e.getBoundingClientRect();return [z.x+z.width/2,z.y+z.height/2]},to=mid(first),last=nodes.filter(e=>e.style.left===first.style.left&&mid(e)[1]<b.bottom-24&&mid(e)[1]>to[1]+50).at(-1);return last?[mid(last),to]:null});
  assert.ok(points,'위아래로 민 실제 길의 자리');await touch4b(cdp,...points);await p.waitForFunction(()=>document.querySelector('.roadRoll').scrollTop>20);
  assert.equal(await order4b(dev),longOrder,'넘치는 길에서 그냥 밀면 차례는 그대로');
  await p.setViewportSize({width:390,height:844});await open4b(dev,key);
  // 달력: 달 칸에서 꾹 눌러 끌기
  await wear4b(dev, 'calendar'); await clean4b(dev, '390 달력(전체 보기)');
  const cells = shape.locator('.cd.has'); await cells.nth(2).scrollIntoViewIfNeeded();
  await touch4b(cdp, await mid4b(cells.nth(1)), await mid4b(cells.nth(2)), 520);
  assert.equal(await order4b(dev), swapped(1, 2), '달 칸에서 꾹 눌러 끌기');
  await undo4b(dev); assert.equal(await order4b(dev), first.join(''));
  // 보드: 카드는 손가락을 그대로 따라오고, 번호를 번호에 놓으면 바뀐다. 꾹 누른 뒤 끌어도 끊기지 않는다.
  await wear4b(dev, 'board'); await clean4b(dev, '390 보드(전체 보기)');
  const card = shape.locator('.card[data-key]').nth(4), a = await mid4b(card.locator('.node'));
  await touch4b(cdp, a, [a[0] + 26, a[1] + 14], 700);
  await p.waitForTimeout(480);
  const b = await mid4b(card.locator('.node'));
  assert.ok(Math.abs(b[0] - a[0] - 26) < 8 && Math.abs(b[1] - a[1] - 14) < 8, '꾹 눌렀다 끌어도 카드가 따라온다: ' + [a, b]);
  const nums = shape.locator('.card[data-key] .node u');
  await touch4b(cdp, await mid4b(nums.nth(0)), await mid4b(nums.nth(2)), 520);
  assert.equal(await order4b(dev), swapped(0, 2), '보드에서 번호끼리 바꾸기');
  await undo4b(dev); await until4b(() => serverOrder4b(server, key), (v) => v === first.join(''), '서버 차례도 되돌아온다');
  assert.deepEqual(dev.errors, [], '390 화면 오류 0');
});

test('#3063 M4b /v51/ 비공개: 메모를 공개하지 않은 트리를 남·손님이 열면 보드의 글 · 실의 까닭 · 메모가 화면에도 서버 응답에도 없다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const owner = await device(browser, server.origin, { width: 1366 }), shareId = 'share' + 'P'.repeat(20);
  const key = await save4b(owner, 'board', { memo: 'SECRETMEMO' }), secrets = ['SECRETWORD', 'SECRETNOTE', 'SECRETWHY', 'SECRETMEMO', 'SECRETLOOSE'];
  await owner.p.evaluate(async (k) => {
    const id = (i) => 'm4b-moment-000' + i;
    await account.saveTreeExtras(k, { memoOpen: false, anniversaryDate: '2026-12-01', loose: [{ memoKey: 'loose-note-0001', text: 'SECRETLOOSE', from: id(3) }], moments: { [id(2)]: { memo: 'SECRETMEMO', ticks: [{ line: 0, t: 2 }] } },
      looks: { torn: [id(2)], pins: { 'loose-note-0001': { m: 'board', x: 5, y: 5 } }, board: { spots: {}, words: [{ text: 'SECRETWORD', x: 50, y: 60, z: 1 }, { text: 'SECRETNOTE', x: 30, y: 60, z: 2, k: 1, of: id(1), ox: 0, oy: 0 }], pins: {}, kinds: {}, ties: [{ a: id(1), b: id(2), why: 'SECRETWHY' }], cut: [], paper: 2, tone: 7, lines: 2, yarn: { c: 2, w: 1, dash: false } } } });
  }, key);
  await server.publish({ subjectId: 'subject-a', treeId: key, shareId });
  const visit = async (who, views = ['board', 'calendar', 'path']) => {
    const v = who === 'guest' ? await page(browser, server.origin, { width: 390 }) : await device(browser, server.origin, { width: 1366, as: who });
    let wire = ''; const reads = [];
    v.p.on('response', (r) => { if (/\/api\//.test(r.url()) && !/event-stream/.test(r.headers()['content-type'] || '')) reads.push(r.text().then((x) => { wire += r.url() + ' ' + x + '\n'; }).catch(() => {})); });
    await open4b(v, shareId);
    const seen = {};
    for (const id of views) {
      await wear4b(v, id); if (id === 'calendar' && v.p.viewportSize().width <= 760) await v.p.waitForFunction(() => document.getElementById('treeShape').lime?.el.classList.contains('ph11'), null, { timeout: 10000 });      // 휴대폰의 달력은 디자인 11판의 보기를 받아 그린다
      await v.p.evaluate(() => document.getElementById('treeShape').scrollIntoView({ block: 'center' })); await v.p.evaluate(() => TreePage.play(TreePage.tree.moments[1].momentKey)); await v.p.waitForTimeout(150);
      seen[id] = await v.p.evaluate(() => { const all = (r) => r.innerHTML + [...r.querySelectorAll('*')].map((e) => e.shadowRoot ? all(e.shadowRoot) : '').join(''); const el = document.getElementById('treeShape'), root = el.querySelector('.limeBox')?.shadowRoot || el; return { html: all(document.body), tools: root.querySelectorAll('[data-tool]').length, own: root.querySelectorAll('.setLove,button.dday,.loveIn,button.roadFeel,.slip.blank').length, dday: root.querySelector('.dday')?.textContent || '', walk: root.querySelector('.roadWalk')?.textContent || '', bg: root.querySelector('.pinboard') ? getComputedStyle(root.querySelector('.pinboard')).backgroundColor : '', ties: root.querySelectorAll('.tie').length }; });
      if (who === 'guest') { if (await v.p.locator('#pkCine').isVisible()) { await v.p.locator('#pkBar [data-k=shut]').click(); await v.p.waitForTimeout(400); } await clean4b(v, who + ' ' + id, '#treeShape'); }      // 휴대폰은 보기를 닫고 모양을 잰다
    }
    await Promise.race([Promise.all(reads), v.p.waitForTimeout(2000)]);      // 끝나지 않는 응답은 기다리지 않는다
    const memory = await v.p.evaluate(() => JSON.stringify(TreePage.tree) + JSON.stringify({ ...localStorage }));
    return { v, wire, seen, memory };
  };
  for (const who of ['subject-b', 'guest']) {
    const { v, wire, seen, memory } = await visit(who);
    assert.ok(wire.includes('m4b-moment-0002'), who + ': 트리 응답을 실제로 읽었다');
    for (const s of secrets) {
      assert.ok(!wire.includes(s), who + ': 서버 응답에 ' + s + ' 없음'); assert.ok(!memory.includes(s), who + ': 화면 자료에 ' + s + ' 없음');
      for (const [id, x] of Object.entries(seen)) assert.ok(!x.html.includes(s), who + ' ' + id + ': 화면에 ' + s + ' 없음');
    }
    // #3063 남의 트리에서도 해 본다: 보드 도구는 보이지만, 날 정하기 · 느낌 고르기 · 속마음 쓰기는 주인만이다.
    assert.deepEqual([seen.board.tools > 0, seen.board.own, seen.calendar.own, seen.path.own], [true, 0, 0, 0], who + ': 보드 도구는 있고 주인만의 칸은 없다');
    assert.deepEqual([seen.board.bg, seen.board.ties], ['rgb(216, 232, 246)', 1], who + ': 바탕과 실은 보인다(까닭만 없음)');
    assert.match(seen.calendar.dday, /사랑에 빠진 지 \d+일/); if (v.p.viewportSize().width > 760) {      // 휴대폰의 달력도 디자인 11판처럼 같은 글이다(전에는 D+n)      // #3213 컴퓨터 화면: [감정길 걷기] 하나. 전체 보기로 커져 걷고, 어디까지 걸었는지 이 기기에만 남는다
      await v.p.locator('.roadGo').click(); await v.p.waitForFunction(() => document.getElementById('treePage').classList.contains('bigStage') && !!document.querySelector('.roadPal'), null, { timeout: 6000 });
      assert.deepEqual(await v.p.evaluate(() => [TreePage.playing, Object.values(JSON.parse(localStorage.getItem('lt72.walks') || '{}'))]), [false, [1]], who + ': 감정길 걷기'); await v.p.locator('.roadGo').click(); await press51(v.p, '#seeBig'); await v.p.waitForTimeout(150);
    } else {
      assert.equal(seen.path.walk, '이 길 따라 걷기'); await press51(v.p, '.roadWalk'); await v.p.waitForTimeout(150);
      assert.deepEqual([await v.p.evaluate(() => TreePage.at), await v.p.locator('.roadWalk').textContent()], [0, '이어 걷기'], who + ': 따라 걷기'); await v.p.locator('#pkBar [data-k=shut]').click(); await v.p.waitForTimeout(400);      // 이어 보기로 다음 순간에 가지 않게 끈다
    }
    // 해 보기: 나만 보이고 저장되지 않는다고 적혀 있고, 저장 요청이 없으며, 도구를 하나씩 열어도 주인이 가린 것이 드러나지 않고, 다시 열면 원래대로다.
    const wrote = [], shape = v.p.locator('#treeShape'), all = () => v.p.evaluate(() => { const text = (r) => r.innerHTML + [...r.querySelectorAll('textarea,input')].map((e) => e.value).join(' ') + [...r.querySelectorAll('*')].map((e) => e.shadowRoot ? text(e.shadowRoot) : '').join(''); return text(document.body) + JSON.stringify(TreePage.tree); });
    v.p.on('request', (r) => { if (!['GET', 'HEAD'].includes(r.method()) && new URL(r.url()).origin === server.origin) wrote.push(r.method() + ' ' + new URL(r.url()).pathname); });
    const hidden = async (when) => { const html = await all(); for (const s of secrets) assert.ok(!html.includes(s), who + ' ' + when + ': ' + s + ' 없음'); };
    await wear4b(v, 'board'); await v.p.evaluate(() => document.getElementById('treeShape').scrollIntoView({ block: 'center' })); assert.equal(await v.p.locator('.odNote').isVisible(), false, who + ': 바꾸기 전에는 안내가 없다');
    const was = await v.p.evaluate(() => JSON.stringify([TreePage.tree.looks.board, TreePage.tree.moments.map((m) => m.momentKey)]));
    for (const id of await shape.locator('[data-tool]').evaluateAll((x) => x.map((b) => b.dataset.tool))) {
      await v.p.evaluate((id) => document.getElementById('treeShape').lime.el.querySelector('[data-tool="' + id + '"]').click(), id); await v.p.waitForTimeout(60); await hidden('도구 ' + id); await v.p.keyboard.press('Escape'); await wear4b(v, 'calendar'); await wear4b(v, 'board');
    }
    // 까닭이 있던 실을 눌러 까닭 쓰는 칸을 열어도 비어 있다
    await v.p.evaluate(() => document.getElementById('treeShape').lime.el.querySelector('.ties .hit')?.dispatchEvent(new MouseEvent('click', { bubbles: true }))); await v.p.waitForTimeout(80); await hidden('실 까닭 칸'); await wear4b(v, 'calendar'); await wear4b(v, 'board');
    await shape.locator('[data-tool=paper]').click(); await shape.locator('.fit [data-paper="8"]').click(); await shape.locator('[data-tool=paper]').click();
    await shape.locator('[data-tool=text]').click(); await v.p.keyboard.type('visitor'); await v.p.keyboard.press('Enter');
    assert.match(await v.p.locator('.odNote').textContent(), /나만 보이고 저장되지 않아요/, who); assert.notEqual(await v.p.evaluate(() => JSON.stringify([TreePage.tree.looks.board, TreePage.tree.moments.map((m) => m.momentKey)])), was, who + ': 화면에서는 바뀐다');
    await hidden('바꾼 뒤'); await v.p.waitForTimeout(600); assert.deepEqual(wrote, [], who + ': 저장 요청이 없다');
    await open4b(v, shareId); assert.equal(await v.p.evaluate(() => JSON.stringify([TreePage.tree.looks.board, TreePage.tree.moments.map((m) => m.momentKey)])), was, who + ': 다시 열면 원래대로'); assert.ok(!(await all()).includes('visitor')); await hidden('다시 연 뒤');
    assert.deepEqual(v.errors, [], who + ': 화면 오류 0'); await v.ctx.close();
  }
  // 견줌: 주인이 메모를 공개하면 같은 방법으로 찾아진다(시험이 헛돌지 않는다는 확인).
  await owner.p.evaluate((k) => account.saveTreeExtras(k, { memoOpen: true }), key);
  const open = await visit('subject-b', ['board']);
  for (const s of ['SECRETWORD', 'SECRETNOTE', 'SECRETWHY', 'SECRETMEMO']) assert.ok(open.wire.includes(s) && open.seen.board.html.includes(s), '공개하면 보인다: ' + s);
  assert.ok(!open.wire.includes('SECRETLOOSE'), '떼어 둔 속마음은 공개해도 나가지 않는다');
  assert.deepEqual([...owner.errors, ...open.v.errors], [], '화면 오류 0');
});

test('#3063 M4b /v51/ 보드 · 달력 · 길: 여섯 말에서 빈 값 · 코드에 박힌 한글 · 넘침 0', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const waiting = new Set(); let key = '';
  for (const lang of LANGS5) {
    const dev = await langPage(browser, server.origin, lang); await dev.p.setViewportSize({ width: 390, height: 844 });
    key ||= await save4b(dev, 'board');
    await open4b(dev, key); await press51(dev.p, '#seeBig'); await dev.p.waitForTimeout(200);
    for (const id of ['board', 'calendar', 'path']) {
      await wear4b(dev, id);
      if (id === 'board') await dev.p.locator('#treeShape [data-tool=paper]').click();
      await clean4b(dev, lang + ' ' + id);
      const words = await dev.p.evaluate(() => { const el = document.getElementById('treeShape'), root = el.querySelector('.limeBox')?.shadowRoot || el; return [...root.querySelectorAll('*')].flatMap((e) => [e.getAttribute('aria-label') || '', e.getAttribute('title') || '', ...[...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent)]).join(' '); });
      assert.doesNotMatch(words, /undefined|NaN|Invalid Date/, lang + ' ' + id + ': 빈 값 없음');
      if (lang !== 'ko') { const left = await hangulLeft(dev.p); assert.deepEqual(left.left, [], lang + ' ' + id + ': 코드에 박힌 한글'); left.pending.forEach((w) => waiting.add(w)); }
      if (id === 'board') await dev.p.locator('#treeShape [data-tool=paper]').click();
    }
    assert.deepEqual(dev.errors, [], lang + ': 화면 오류 0'); await dev.ctx.close();
  }
  if (waiting.size) console.log('[v51 M4b] 번역 대기(ko 로 보임): ' + [...waiting].join(', '));
});

// #3063 M3 러브트리 5.1 러비(/v51/lovees) · 사람(/v51/p/이름) · 팔로우.
test('#3063 M3 5.1 러비·사람 화면: 바로 부르기·팔로우 왕복·모으기·하루 한 번 빠졌다·차단 제외·손님 잠금·여섯 말(1366·390)', { skip: REQUIRE ? false : skip, timeout: 150000 }, async (t) => {
  const key = (c) => 'share' + c.repeat(20);
  const people = { a: '에스파 카리나 무대', b: '에스파 카리나 리센느 원이', c: '아이유 무대' };
  const server = await startV5Server({
    root: SITE,
    handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b', 'subject-c': 'tester_c' },
    moments: Object.entries(people).map(([c, title]) => ({ id: 'm3' + c, videoId: VIDEO, shareId: key(c.toUpperCase()), treeTitle: 'tree ' + c, title, note: 'note ' + c, startSeconds: 4, endSeconds: 12, owner: { handle: 'tester_' + c } })),
    people: Object.keys(people).map((c) => ({ owner: { handle: 'tester_' + c }, card: { shareId: key(c.toUpperCase()), title: 'tree ' + c } }))
  });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const stamp = '2026-12-20T00:00:00.000Z';
  for (const [c, title] of Object.entries(people)) {
    const id = 'tree' + c, subjectId = 'subject-' + c;
    const saved = await server.repo.commit({ productId: 'lovetree', subjectId, doc: { version: 1, prefs: {}, trees: [{ id, subject: 'x', title: 'tree ' + c, createdAt: stamp, updatedAt: stamp, coverMomentId: id + '-m1', moments: [{ id: id + '-m1', url: 'https://www.youtube.com/watch?v=' + VIDEO, title, note: 'note ' + c, emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: stamp, parentId: null }, { id: id + '-m2', url: 'https://www.youtube.com/watch?v=' + VIDEO, title: '둘째 영상', note: 'second ' + c, emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: stamp, parentId: id + '-m1' }] }] }, expectedRevision: 0, clientKey: 'm3-' + id, requestHash: 'h-' + id });
    assert.equal(saved.status, 'saved');
    await server.publish({ subjectId, treeId: id, shareId: key(c.toUpperCase()) });
  }
  await server.peopleService.setCollect({ subjectId: 'subject-b', body: { person: 'karina', on: true } });

  // 가로 넘침 0 · 누름 칸 44px · 빈 값 글자 0 · 내부 번호와 이메일 0
  const fits = async (p, scope, at) => {
    await p.evaluate((s) => { document.querySelector(s).scrollTop = 0; }, scope);
    const hits = await p.evaluate(auditHitOwners, { within: scope, skip: '.railGo' });      // 옆으로 넘기는 화살표는 디자인대로 카드 끝에 얹혀 있다(순위 화면의 시험과 같은 규칙)
    assert.ok(hits.count > 3, at + ': 잰 단추 ' + hits.count);
    assert.ok(hits.overflowX <= 0, at + ': 가로 넘침 ' + hits.overflowX);
    assert.deepEqual(hits.small, [], at + ': 누름 칸 44px');
    assert.deepEqual(hits.misses, [], at + ': 누름 칸을 가리는 것 0');
    assert.deepEqual(hits.overlaps, [], at + ': 누름 칸 겹침 0');
    const seen = await p.evaluate((s) => { const e = document.querySelector(s); return { over: e.scrollWidth - e.clientWidth, html: e.outerHTML, text: e.innerText }; }, scope);
    assert.ok(seen.over <= 0, at + ': 화면 칸 넘침 ' + seen.over);
    assert.doesNotMatch(seen.text, /undefined|\bnull\b|NaN/, at + ': 빈 값 글자');
    assert.doesNotMatch(seen.html, /subject-[abc]|[\w.]+@[\w-]+\.\w/, at + ': 공개 아이디만');
  };
  const follow = (who) => '#lvBody .lvOne[data-lovee="' + who + '"] .cardFollow';
  const pressed = (p, who, on) => p.waitForFunction(({ s, on }) => { const b = document.querySelector(s); return b && getComputedStyle(b).visibility === 'visible' && b.getAttribute('aria-pressed') === String(on); }, { s: follow(who), on }, { timeout: 10000 });
  const personReady = (p) => p.waitForFunction(() => document.querySelectorAll('#pnRail .pnCard').length > 0 && document.getElementById('pnCollect').hasAttribute('aria-pressed') && document.getElementById('personPage').getAttribute('aria-busy') === 'false', null, { timeout: 20000 });

  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width });
    const { p, go, errors } = dev;
    p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text() + ' ' + m.location().url); });
    // 가로로 담은 순간을 담기 창에서 열면 장면 후보를 묻는다(시험 서버에는 없는 길이라 빈 답을 준다)
    await p.route('**/api/youtube/scene-candidates**', (r) => r.fulfill({ json: { items: [], candidates: [], chapters: [] } }));
    // 1) 열자마자 '불러오는 중' + 러비 목록을 바로 부른다: 공개 트리 목록을 붙잡아 두어도 카드가 먼저 나온다.
    let openLovees, openTrees; const lovees = new Promise((r) => { openLovees = r; }), trees = new Promise((r) => { openTrees = r; });
    await p.route('**/api/v5/lovees', async (r) => { await lovees; await r.continue(); });
    await p.route('**/api/public/moments**', async (r) => { await trees; await r.continue(); });
    const asked = p.waitForRequest('**/api/v5/lovees', { timeout: 20000 });
    await go('/v51/lovees');
    await p.locator('#lvBody .lvLoading').waitFor({ timeout: 20000 });
    await asked;
    assert.equal(await p.locator('#lvBody .lvLoading').getAttribute('role'), 'status', width + ': 불러오는 중을 읽어 준다');
    openLovees();
    await p.locator('#lvBody .lvOne').first().waitFor({ timeout: 10000 });
    assert.equal(await p.locator('#lvBody .loveeCovers').count(), 0, width + ': 공개 트리보다 러비 카드가 먼저');
    openTrees();
    await p.locator('#lvBody .loveeCovers').first().waitFor({ timeout: 10000 });
    await p.unroute('**/api/v5/lovees'); await p.unroute('**/api/public/moments**');
    // 2) 카드: 내 카드에는 단추가 없고, 순위 숫자가 없고, 단추는 이름 옆 28px
    await pressed(p, 'tester_b', false);
    assert.equal(await p.locator(follow('tester_a')).count(), 0, width + ': 내 카드에는 팔로우 단추가 없다');
    assert.equal(await p.locator('#lvBody em, #lvBody.lvRank').count(), 0, width + ': 순위 숫자 없음');
    const look = () => p.evaluate((s) => { const b = document.querySelector(s), r = b.getBoundingClientRect(), h = b.closest('.lvOne').querySelector('.lvName').getBoundingClientRect(); return { h: r.height, bg: getComputedStyle(b).backgroundColor, beside: r.left >= h.right - 1 && r.top < h.bottom && r.bottom > h.top }; }, follow('tester_b'));
    const off = await look();
    assert.ok(Math.abs(off.h - 26) <= 0.6 && off.beside, width + ': 이름 옆 밑줄 글자 26px(확정 디자인) ' + JSON.stringify(off));
    await fits(p, '#loveesPage', width + ' 러비');
    // 3) 팔로우 → 새로 고침 → 취소 → 새로 고침
    const fans = () => p.locator('#lvBody .lvOne[data-lovee="tester_b"] p').textContent();
    await p.locator(follow('tester_b')).click();
    await pressed(p, 'tester_b', true);
    assert.match(await fans(), /팔로워 1/, width + ': 팔로워 수가 따라간다');
    await p.mouse.move(0, 0);
    await p.waitForFunction(({ s }) => getComputedStyle(document.querySelector(s)).boxShadow === 'none', { s: follow('tester_b') }, { timeout: 5000 });
    await p.reload({ waitUntil: 'load' });
    await pressed(p, 'tester_b', true);
    assert.match(await fans(), /팔로워 1/, width + ': 새로 고쳐도 팔로워 수가 같다');
    assert.deepEqual(await p.locator('#lvFollowing .lfDot').allTextContents().then((l) => l.map((x) => x.replace(/^T(?=tester)/, ''))), ['tester_b'], width + ': 맨 위에 팔로우한 러비');
    await fits(p, '#loveesPage', width + ' 러비(팔로우 뒤)');
    await p.locator('#lvSort button[data-k="mine"]').click();
    assert.equal(await p.locator('#lvBody .lvOne').count(), 1, width + ': 팔로우 중만');
    await p.locator('#lvSort button[data-k="followers"]').click();
    await p.locator(follow('tester_b')).click();
    await pressed(p, 'tester_b', false);
    await p.reload({ waitUntil: 'load' });
    await pressed(p, 'tester_b', false);
    assert.equal(await p.locator('#lvFollowing').isHidden(), true, width + ': 팔로우한 러비가 없으면 줄도 없다');
    // 4) 찾기: 이름으로, 좋아하는 사람으로
    await p.locator('#lvBody .lvOne p button').first().waitFor({ timeout: 10000 });
    for (const [word, want] of [['TESTER_C', ['tester_c']], ['아이유', ['tester_c']], ['zzz', []]]) {
      await p.locator('#lvWords').fill(word);
      assert.deepEqual(await p.locator('#lvBody .lvName').allTextContents(), want, width + ': 찾기 ' + word);
    }
    await p.locator('#lvWords').fill('');
    // 5) 좋아하는 사람 → 사람 화면
    await p.locator('#lvBody .lvOne[data-lovee="tester_b"] p button', { hasText: '에스파 카리나' }).click();
    await p.waitForFunction(() => location.pathname === '/v51/p/karina', null, { timeout: 10000 });
    await personReady(p);
    assert.equal(await p.locator('#pnName').textContent(), '에스파 카리나');
    assert.ok(await p.locator('#pnRail .pnCard').count() >= 1, width + ': 그 사람 순간');
    // 회원의 트리에 함께 나온 사람이 먼저이고, 그 뒤에 추천 트리와 친구들의 트리에서 함께 나온 사람이 이어진다. 함께 나온 적 없는 이름은 없다
    const beside = await p.evaluate(async () => { const rows = await (await import('/v51/flow11.js')).shelf(); return [...new Set(rows.flatMap((t) => t.moments.filter((m) => !m.out).map((m) => People.here(m, t)).filter((w) => Folks.hit('karina', w)).flat()))].filter((x) => x !== 'karina').map((x) => People.name(x)); });
    assert.deepEqual(await p.locator('#pnWith .pnFace').allTextContents(), ['리센느 원이', ...beside.filter((x) => x !== '리센느 원이')], width + ': 같이 나온 사람');
    assert.ok((await p.locator('#pnLovees b').allTextContents()).includes('tester_b'), width + ': 모으는 러비');
    await p.locator('#pnSlot iframe').waitFor({ timeout: 10000 });
    await fits(p, '#personPage', width + ' 사람');
    // 6) 모으기. 사람 화면의 [빠졌어]는 뺐다(디자인 물음의 답 46)
    assert.equal(await p.locator('#pnCollect').getAttribute('aria-pressed'), 'false');
    await p.locator('#pnCollect').click();
    await p.waitForFunction(() => document.getElementById('pnCollect').getAttribute('aria-pressed') === 'true', null, { timeout: 10000 });
    assert.equal(await p.locator('#pnFall').count(), 0, width + ': [빠졌어] 단추가 없다');
    await p.reload({ waitUntil: 'load' }); await personReady(p);
    assert.equal(await p.locator('#pnCollect').getAttribute('aria-pressed'), 'true', width + ': 새로 고쳐도 모으는 중');
    await p.locator('#pnCollect').click();
    await p.waitForFunction(() => document.getElementById('pnCollect').getAttribute('aria-pressed') === 'false', null, { timeout: 10000 });
    // 7) 담기 창을 열면 재생이 쉬고, 닫고 돌아오면 그 화면이 그대로다. 다른 화면으로 가면 재생기를 거둔다.
    await p.locator('#pnRail .pnSave').first().click();
    await p.locator('#composer').waitFor({ state: 'visible', timeout: 10000 });
    await p.locator('#close').click();
    await p.locator('#composer').waitFor({ state: 'hidden', timeout: 10000 });
    await personReady(p);
    assert.equal(await p.locator('#pnWait').isHidden(), true, width + ': 담기 창 뒤에 불러오는 중이 남지 않는다');
    await p.locator('#pnBack').click();
    await p.locator('#loveesPage').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await p.locator('#pnSlot iframe').count(), 0, width + ': 떠나면 재생기를 거둔다');
    // 8) 못 불러오면 '아직 러비가 없어요' 대신 다시 시도
    if (width === 1366) {
      assert.deepEqual(errors, [], width + ': 화면·콘솔 오류 0');
      await p.route('**/api/v5/lovees', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
      await go('/v51/lovees');
      await p.locator('#lvBody .lvTrouble button').waitFor({ timeout: 20000 });
      await p.unroute('**/api/v5/lovees');
      await p.locator('#lvBody .lvTrouble button').click();
      await p.locator('#lvBody .lvOne').first().waitFor({ timeout: 10000 });
      // 9) 차단한 회원은 러비 목록에서도, 모으는 러비에서도 빠진다
      const block = { productId: 'lovetree', blockerSubjectId: 'subject-a', blockedSubjectId: 'subject-b' };
      await server.communityRepo.blockOwner(block);
      await go('/v51/lovees');
      await p.locator('#lvBody .loveeCovers').first().waitFor({ timeout: 20000 });
      assert.equal((await p.locator('#lvBody .lvName').allTextContents()).includes('tester_b'), false, '차단한 러비 제외');
      await go('/v51/p/karina'); await personReady(p);
      assert.equal((await p.locator('#pnLovees b').allTextContents()).includes('tester_b'), false, '차단한 수집가 제외');
      await server.communityRepo.unblockOwner(block);
    } else assert.deepEqual(errors, [], width + ': 화면·콘솔 오류 0');
    await dev.ctx.close();
  }

  // 손님: 러비 목록은 주소로 열어도 첫 화면에 두고 로그인 창을 띄운다. 러비 자료는 부르지 않는다. 사람 화면은 손님도 본다(browse51 시험).
  for (const path of ['/v51/lovees']) {
    const g = await page(browser, server.origin, { width: 390 });
    const calls = []; g.p.on('request', (r) => { if (/\/api\/v5\/(lovees|people)/.test(r.url())) calls.push(r.url()); });
    await g.go(path);
    await g.p.locator('#join[open]').waitFor({ timeout: 20000 });
    assert.equal(await g.p.evaluate(() => location.pathname), '/v51/', path + ': 손님은 첫 화면');
    assert.ok(await g.p.locator('#loveesPage').isHidden() && await g.p.locator('#personPage').isHidden(), path + ': 잠긴 화면은 숨는다');
    assert.deepEqual(calls, [], path + ': 손님은 자료를 부르지 않는다');
    assert.deepEqual(g.errors, []);
    await g.ctx.close();
  }

  // 여섯 말: 글이 그 말로 나오고(코드에 박힌 한글 0) 넘치지 않는다.
  // 로그인은 한 번만 하고 주소의 ?lang= 으로 말을 바꾼다.
  const dev = await langPage(browser, server.origin, 'ko');
  const { p } = dev;
  for (const lang of LANGS5) {
    for (const [path, scope] of [['/v51/lovees', '#loveesPage'], ['/v51/p/karina', '#personPage']]) {
      await dev.go(path + '?lang=' + lang);
      if (scope === '#loveesPage') { await pressed(p, 'tester_b', false); await p.locator('#lvBody .lvOne p button').first().waitFor({ timeout: 10000 }); } else await personReady(p);
      for (const width of [1366, 390]) {
        await p.setViewportSize({ width, height: width === 390 ? 844 : 900 });
        await fits(p, scope, lang + ' ' + width + ' ' + path);
      }
      if (lang !== 'ko') {
        const text = await p.evaluate((s) => document.querySelector(s).innerText, scope);
        assert.doesNotMatch(text, /[가-힣]/, lang + ' ' + path + ': 한글이 남지 않는다');
      }
    }
    assert.deepEqual(dev.errors, [], lang + ': 화면 오류 0');
  }
  await dev.ctx.close();
});

// #3063 v51 배치 1: 768×1024 태블릿 사람 화면에서 영상 칸이 옆 칸을 밀어 내지 않게 — 글·단추가 화면 안에 있고 누름 칸 44px.
test('#3063 v51 배치 1: 768×1024 사람 화면의 글 칸과 담기·소리·트리 단추가 화면 안에 있다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const SHARE = 'share' + 'A'.repeat(20), stamp = '2026-12-20T00:00:00.000Z', id = 'treea';
  const server = await startV5Server({
    root: SITE,
    handles: { 'subject-a': 'tester_a' },
    moments: [{ id: 'm3a', videoId: VIDEO, shareId: SHARE, treeTitle: 'tree a', title: '에스파 카리나 무대', note: 'note a', startSeconds: 4, endSeconds: 12, owner: { handle: 'tester_a' } }],
    people: [{ owner: { handle: 'tester_a' }, card: { shareId: SHARE, title: 'tree a' } }]
  });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const moments = [
    { id: id + '-m1', url: 'https://www.youtube.com/watch?v=' + VIDEO, title: '에스파 카리나 무대', note: 'note a', emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: stamp, parentId: null },
    { id: id + '-m2', url: 'https://www.youtube.com/watch?v=' + VIDEO, title: '둘째 영상', note: 'note b', emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: stamp, parentId: id + '-m1' }
  ];
  assert.equal((await server.repo.commit({ productId: 'lovetree', subjectId: 'subject-a', doc: { version: 1, prefs: {}, trees: [{ id, subject: 'x', title: 'tree a', createdAt: stamp, updatedAt: stamp, coverMomentId: id + '-m1', moments }] }, expectedRevision: 0, clientKey: 'm3-' + id, requestHash: 'h-' + id })).status, 'saved');
  await server.publish({ subjectId: 'subject-a', treeId: id, shareId: SHARE });
  const dev = await device(browser, server.origin, { width: 768 });
  const { p } = dev;
  await p.setViewportSize({ width: 768, height: 1024 });
  await dev.go('/v51/p/karina');
  await p.waitForFunction(() => !document.getElementById('personPage').hidden && document.querySelectorAll('#pnRail .pnCard').length > 0 && document.getElementById('pnCollect').hasAttribute('aria-pressed') && document.getElementById('personPage').getAttribute('aria-busy') === 'false', null, { timeout: 20000 });
  await settleRects(p, ['#pnNow', '#pnLine', '#pnKeep', '#pnSound', '#pnTree'], { label: '768 사람 화면 자리' });
  const got = await p.evaluate(() => {
    const box = (sel) => { const e = document.querySelector(sel), r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; };
    const ids = ['pnNow', 'pnLine', 'pnKeep', 'pnSound', 'pnTree'];
    const boxes = Object.fromEntries(ids.map((id) => [id, box('#' + id)]));
    const page = document.getElementById('personPage');
    const overlaps = [];
    for (const a of ['pnKeep', 'pnSound', 'pnTree']) for (const b of ['pnKeep', 'pnSound', 'pnTree']) if (a < b) {
      const x = boxes[a], y = boxes[b], ox = Math.min(x.right, y.right) - Math.max(x.x, y.x), oy = Math.min(x.bottom, y.bottom) - Math.max(x.y, y.y);
      if (ox > 0.5 && oy > 0.5) overlaps.push(a + '/' + b);
    }
    return { boxes, overlaps, overflow: page.scrollWidth - page.clientWidth };
  });
  assert.ok(got.boxes.pnNow.w >= 200 && got.boxes.pnLine.w >= 100, '768: 글 칸과 제목 줄에 폭이 있다 ' + JSON.stringify(got.boxes));
  for (const id of ['pnKeep', 'pnSound', 'pnTree']) {
    const b = got.boxes[id];
    assert.ok(b.w >= 44 && b.h >= 44, '768: ' + id + ' 누름 칸 44px 이상 ' + b.w.toFixed(1) + '×' + b.h.toFixed(1));
    assert.ok(b.x >= 0 && b.right <= 768.5, '768: ' + id + ' 화면 안 ' + b.x.toFixed(1) + '~' + b.right.toFixed(1));
  }
  assert.deepEqual(got.overlaps, [], '768: 사람 화면 단추 겹침 0');
  assert.ok(got.overflow <= 0, '768: 사람 화면 가로 넘침 0 (' + got.overflow + ')');
  assert.deepEqual(dev.errors, [], '768: 화면 오류 0');
  await dev.ctx.close();
});

const layBrowser = async (t, opts = {}) => {
  const server = await startV5Server({ root: SITE, ...opts });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
};

test('#3063 v51 배치 3: 릴 머리 단추가 잘리지 않고 재생 단추와 겹치지 않는다(가로·세로 영상)', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const { server, browser } = await layBrowser(t);
  for (const lang of LANGS5) {
    const dev = await langPage(browser, server.origin, lang), { p } = dev;
    await dev.go('/v51/reel?lang=' + lang);
    await p.waitForFunction(() => document.documentElement.classList.contains('up') && document.getElementById('rlEnd').textContent, null, { timeout: 20000 });
    for (const tall of [true, false]) for (const [w, h] of [[320, 640], [360, 640], [390, 844], [768, 1024], [1366, 768]]) {
      await p.evaluate((tall) => document.getElementById('rlCard').classList.toggle('tall', tall), tall);
      await laySize(p, w, h);
      assert.deepEqual(await layBad(p, '#rlCard'), [], lang + ' ' + w + (tall ? ' 세로' : ' 가로'));
    }
    // 첫 카드는 실행마다 달라 트리 이름의 폭도 다르다(태국어 이름은 실행기의 글꼴에 따라 더 넓게 그려진다). 이름이 길어 말줄임이 되는 경우를 늘 본다:
    // 말줄임으로 가린 글은 잘림이 아니고, 말줄임 없이 가리기만 했거나 가리지 않아 단추 밖으로 나온 글은 잘림이다.
    // 11판: 휴대폰은 이름 줄 아래의 트리 단추(#rlTreeGo)에, 그보다 넓으면 올린 사람 옆(#rlTree)에 트리 이름이 있다.
    for (const [w, h, at] of [[320, 640, '#rlTreeGo span'], [844, 390, '#rlTree'], [768, 1024, '#rlTree'], [1366, 768, '#rlTree']]) {
      await laySize(p, w, h); await p.evaluate(() => { for (const at of ['#rlTree', '#rlTreeGo span']) document.querySelector(at).textContent = '아주 길고 긴 트리 이름 '.repeat(8); });
      assert.equal(await p.evaluate((at) => { const name = document.querySelector(at), s = getComputedStyle(name); return s.textOverflow === 'ellipsis' && s.overflowX === 'hidden' && name.scrollWidth > name.clientWidth; }, at), true, lang + ' ' + w + ': 긴 이름은 말줄임이 된다');
      assert.deepEqual(await layBad(p, '#rlCard'), [], lang + ' ' + w + ' 긴 이름');
      // 글꼴이 더 넓은 기기: 단추가 한 줄에 못 서면 글을 자르지 않고 아랫줄로 내려간다
      if (w === 844) { await p.evaluate(() => { for (const at of ['rlEnd', 'rlInfo']) document.getElementById(at).style.letterSpacing = '6px'; }); assert.deepEqual(await layBad(p, '#rlCard'), [], lang + ' ' + w + ' 넓은 글꼴'); await p.evaluate(() => { for (const at of ['rlEnd', 'rlInfo']) document.getElementById(at).style.letterSpacing = ''; }); }
    }
    await p.evaluate(() => { document.getElementById('rlTree').style.textOverflow = 'clip'; });
    assert.match((await layBad(p, '#rlCard')).join(' | '), /잘림 rlWho 글 /, lang + ': 말줄임 없이 가리기만 한 글은 잡는다');
    await p.evaluate(() => { const name = document.getElementById('rlTree'); name.style.textOverflow = ''; name.style.overflow = 'visible'; });
    assert.match((await layBad(p, '#rlCard')).join(' | '), /잘림 rlWho 글 /, lang + ': 가리지 않고 나온 글은 잡는다');
    assert.deepEqual(dev.errors, []);
    await dev.ctx.close();
  }
});

test('#3063 v51 배치 18: 대문 머리줄이 넘치지 않고 계정 단추가 화면 안에 있다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const { server, browser } = await layBrowser(t);
  for (const lang of LANGS5) {
    const dev = await langPage(browser, server.origin, lang), { p } = dev;
    await dev.go('/v51/door?lang=' + lang);
    await p.waitForFunction(() => document.documentElement.classList.contains('up') && document.getElementById('door').shadowRoot?.querySelector('#styles footer [data-to41]') && ['homeLogin', 'meGo'].some((id) => document.getElementById(id).getClientRects().length), null, { timeout: 20000 });
    for (const wide of [false, true]) {
      if (wide) await layWide(p);
      for (const w of wide ? [360, 640, 768] : [360, 640, 768, 844, 1366]) {
        await laySize(p, w, 900);
        assert.deepEqual(await layBad(p, '#homeTop'), [], lang + ' ' + w + (wide ? ' 넓은 글꼴' : ''));
        assert.equal(await p.evaluate(() => [...document.getElementById('door').shadowRoot.querySelectorAll('#styles footer [data-to41]')].some((e) => e.getClientRects().length > 0)), true, lang + ' ' + w + ': 4.1 로 가는 길이 남는다');
      }
    }
    await dev.ctx.close();
  }
});

test('#3063 v51 배치 머리줄: 글꼴이 늦게 넓어져도 761~1024 에서 메뉴가 오른쪽 단추를 덮지 않는다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const { server, browser } = await layBrowser(t);
  for (const lang of LANGS5) {
    const dev = await langPage(browser, server.origin, lang), { p } = dev;
    await dev.go('/v51/?lang=' + lang);
    await p.waitForFunction(() => document.documentElement.classList.contains('up') && document.getElementById('aiGo'), null, { timeout: 20000 });
    for (const w of [761, 768, 1024]) {
      await p.evaluate(() => document.getElementById('layWide')?.remove());
      await laySize(p, w, 900);
      assert.deepEqual(await layBad(p, '#homeTop'), [], lang + ' ' + w);
      await layWide(p, 'home');
      await p.waitForTimeout(150);
      assert.deepEqual(await layBad(p, '#homeTop'), [], lang + ' ' + w + ' 넓은 글꼴');
    }
    await dev.ctx.close();
  }
});

// #3063: 목록이 실패를 '정말 없음'으로 속이지 않는다 — 연결 끊김·3초 지연·500·다시 시도, 보이던 목록은 유지.
test('#3063 목록 오류: 연결 끊김·3초 지연·500·4초 뒤 늦은 응답/실패에서 불러오는 중·다시 시도가 보이고, 다시 시도하면 그 자리에서 되살아난다(390·1366)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const SHARE = 'share' + 'L'.repeat(20), STALE = 'share' + 'O'.repeat(20);
  const server = await startV5Server({
    root: SITE,
    handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b' },
    moments: [{ id: 'lf-m1', videoId: VIDEO, shareId: SHARE, treeTitle: '공개 트리', title: '공개 영상', note: '첫 순간', startSeconds: 4, endSeconds: 12, owner: { handle: 'tester_b' } }]
  });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });

  // 1) 390: /v51/trees — 연결 끊김 → 다시 시도 성공 → 보이던 목록에서 500 → 목록 유지 + 다시 시도
  const dev = await device(browser, server.origin, { width: 390 });
  const { p, errors, go } = dev;
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console ' + m.text()); });
  let mode = 'ok';
  await p.route('**/api/public/moments**', (r) => {
    if (mode === 'abort') return r.abort('failed');
    if (mode === '500') return r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'test_failure' } }) });
    return r.continue();
  });
  mode = 'abort';
  await go('/v51/trees');
  await p.locator('#trBody .lvTrouble button').waitFor({ timeout: 15000 });
  let st = await p.evaluate(() => ({
    text: document.getElementById('trBody').innerText, cards: document.querySelectorAll('#trBody .cover').length,
    none: document.getElementById('trNone').textContent, noneHidden: document.getElementById('trNone').hidden
  }));
  assert.ok(st.text.includes('목록을 불러오지 못했어요') && st.text.includes('다시 시도'), '390 트리 연결 끊김: 쉬운 말과 다시 시도 — ' + st.text);
  assert.equal(st.text.includes('아직 공개한 트리가 없어요'), false, '390 트리 연결 끊김: 정말 없음이라고 하지 않는다');
  assert.equal(st.cards, 0);
  mode = 'ok';
  await p.locator('#trBody .lvTrouble button').click();
  await p.waitForFunction(() => document.querySelectorAll('#trBody .cover').length > 0 && !document.querySelector('#trBody .lvTrouble'), null, { timeout: 15000 });
  assert.equal(await p.evaluate(() => document.getElementById('trNone').hidden), true, '390 트리 다시 시도 성공');
  // 500: 이미 보이던 목록은 남기고, 그 위에 다시 시도
  mode = '500';
  await p.evaluate(() => Browse.trees());
  await p.locator('#trBody .lvTrouble button').waitFor({ timeout: 15000 });
  st = await p.evaluate(() => ({ cards: document.querySelectorAll('#trBody .cover').length, text: document.getElementById('trBody').innerText }));
  assert.ok(st.cards > 0, '390 트리 500: 이미 보이던 카드를 비우지 않는다');
  assert.ok(st.text.includes('목록을 불러오지 못했어요') && st.text.includes('다시 시도'), '390 트리 500: 다시 시도 안내');
  mode = 'ok';
  await p.locator('#trBody .lvTrouble button').click();
  await p.waitForFunction(() => !document.querySelector('#trBody .lvTrouble') && document.querySelectorAll('#trBody .cover').length > 0, null, { timeout: 15000 });
  assert.deepEqual(errors, [], '390 목록 시험 화면·콘솔 오류 0');
  await dev.ctx.close();

  // 2) 1366: /v51/moments — 3초 지연 동안 '불러오는 중', 도착하면 카드, 500 에서 보이던 카드 유지 + 다시 시도
  const wide = await device(browser, server.origin, { width: 1366 });
  const w = wide.p;
  w.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) wide.errors.push('console ' + m.text()); });
  let modeW = 'ok', delayW = 3000, gatesW = [];
  const feedW = (u) => u.pathname === '/api/public/moments' && !u.searchParams.has('shareId') && !u.searchParams.has('shareIds');
  const gateW = (mode = 'ok') => { let open; const p = new Promise((res) => { open = res; }); return { p, mode, open }; };
  await w.route('**/api/public/moments**', async (r) => {
    const u = new URL(r.request().url()), g = feedW(u) ? gatesW.shift() : null, m = g?.mode || modeW;
    if (g) await g.p;
    if (delayW) await new Promise((res) => setTimeout(res, delayW));
    if (m === '500') return r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'test_failure' } }) });
    if (m === 'stale') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [{ id: 'stale-m1', videoId: VIDEO, shareId: STALE, treeTitle: '오래된 트리', title: '오래된 영상', note: '오래된 응답', startSeconds: 4, endSeconds: 12, owner: { handle: 'tester_b' } }] }) });
    return r.continue();
  });
  // 사람이 보는 것을 잰다: 계정을 읽는 동안에는 첫 문서의 부팅 화면이, 그 뒤에는 목록 자리가 '불러오는 중'이라고 한다. 둘 사이에 빈 화면이 없어야 한다
  await w.addInitScript(() => {
    const seen = window.__wait = { first: 0, blank: 0 }, says = (id) => { const e = document.getElementById(id); return !!e && e.checkVisibility() && /불러오는 중/.test(e.textContent); };
    const look = () => { if (says('boot') || says('mmNone') || document.querySelector('#mmGrid .mCard')) seen.first ||= performance.now(); else if (seen.first) seen.blank += 1; requestAnimationFrame(look); };
    requestAnimationFrame(look);
  });
  const nav = wide.go('/v51/moments');
  await w.waitForFunction(() => { const n = document.getElementById('mmNone'); return n && !n.hidden && /불러오는 중/.test(n.textContent); }, null, { timeout: 2500, polling: 'raf' });
  const seen = await w.evaluate(() => window.__wait);
  assert.ok(seen.first > 0 && seen.first < 1400, '1366 순간 3초 지연: 빈 화면 대신 불러오는 중 — ' + Math.round(seen.first) + 'ms');
  assert.equal(seen.blank, 0, '1366 순간: 불러오는 중이 뜬 뒤 빈 화면이 끼지 않는다');
  assert.equal(await w.evaluate(() => /아직 순간이 없어요/.test(document.getElementById('mmNone').textContent)), false, '1366 순간: 지연 중 정말 없음이라고 하지 않는다');
  await nav;
  const serverCardW = '#mmGrid .mmCell [data-k="' + SHARE + ' lf-m1"]';
  await w.waitForFunction(() => document.querySelectorAll('#mmGrid .mCard').length > 0, null, { timeout: 10000 });
  assert.equal(await w.locator(serverCardW).count(), 1, '1366 순간 3초 지연 성공: 실제 서버 자료가 보인다');
  assert.equal(await w.evaluate(() => document.getElementById('mmNone').hidden), true, '1366 순간: 도착하면 카드');
  delayW = 0; modeW = '500';
  await w.evaluate(() => Moments.draw(true));
  await w.waitForFunction(() => { const n = document.getElementById('mmNone'); return n && !n.hidden && /목록을 불러오지 못했어요/.test(n.textContent) && !!n.querySelector('button'); }, null, { timeout: 10000 });
  assert.equal(await w.evaluate(() => /아직 순간이 없어요/.test(document.getElementById('mmNone').textContent)), false, '1366 순간 500: 빈 목록으로 속이지 않는다');
  assert.ok(await w.locator('#mmGrid .mCard').count() > 0, '1366 순간 500: 보이던 카드 유지');
  modeW = 'ok';
  await w.locator('#mmNone button').click();
  await w.waitForFunction(() => document.querySelectorAll('#mmGrid .mCard').length > 0 && document.getElementById('mmNone').hidden, null, { timeout: 10000 });
  assert.equal(await w.locator(serverCardW).count(), 1, '1366 순간 500 다시 시도: 실제 서버 자료가 돌아온다');
  // 2b) 1366: /v51/moments — 추천 목록이 먼저 뜬 뒤(4초) 실제 요청이 늦게 실패/성공하는 경우와, 이전 요청이 새 화면을 덮지 않는 경우
  const cellsW = () => w.evaluate(() => [...document.querySelectorAll('#mmGrid .mmCell .mCard')].map((b) => b.dataset.k));
  const waitShelf = () => w.waitForFunction((s) => { const c = [...document.querySelectorAll('#mmGrid .mmCell .mCard')]; return c.length > 0 && c.every((b) => !b.dataset.k.startsWith(s + ' ')); }, SHARE, { timeout: 12000 });
  const waitServer = () => w.waitForFunction((k) => !!document.querySelector('#mmGrid .mmCell [data-k="' + k + '"]'), SHARE + ' lf-m1', { timeout: 15000 });
  const failShown = () => w.waitForFunction(() => { const n = document.getElementById('mmNone'); return n && !n.hidden && /목록을 불러오지 못했어요/.test(n.textContent) && !!n.querySelector('button'); }, null, { timeout: 10000 });
  let g = gateW('500'); gatesW.push(g);
  await wide.go('/v51/moments'); await waitShelf();
  const shelf = await cellsW();
  g.open(); await failShown();
  assert.deepEqual(await cellsW(), shelf, '4초 뒤 늦은 실패: 보던 추천 카드 유지');
  assert.equal(await w.evaluate(() => /아직 순간이 없어요/.test(document.getElementById('mmNone').textContent)), false, '4초 뒤 늦은 실패: 정상 빈 목록으로 표시하지 않는다');
  await w.locator('#mmNone button').click(); await waitServer();
  assert.equal(await w.evaluate(() => document.getElementById('mmNone').hidden), true, '늦은 실패 뒤 다시 시도 성공: 실패 안내 제거');
  assert.equal(await w.locator(serverCardW).count(), 1, '늦은 실패 뒤 다시 시도 성공: 실제 서버 자료 복원');
  g = gateW('ok'); gatesW.push(g); await wide.go('/v51/moments'); await waitShelf();
  await w.evaluate(() => { const e = document.getElementById('moments'); e.scrollTop = Math.min(320, e.scrollHeight - e.clientHeight); }); await w.waitForTimeout(350);
  const orderW = await cellsW(), posW = await w.evaluate(() => document.getElementById('moments').scrollTop); assert.ok(posW > 0, '추천 카드가 스크롤될 만큼 있다');
  const lateW = w.waitForResponse((r) => { try { return feedW(new URL(r.url())) && r.status() === 200; } catch { return false; } });
  g.open(); await lateW; await w.waitForTimeout(250);
  assert.deepEqual(await cellsW(), orderW, '늦은 정상 응답: 기존 카드 순서 유지');
  assert.equal(await w.evaluate(() => document.getElementById('moments').scrollTop), posW, '늦은 정상 응답: 스크롤 유지');
  assert.equal(await w.locator(serverCardW).count(), 0, '늦은 정상 응답: 화면을 다시 그리지 않는다');
  await w.locator('#mmChips [data-k="new"]').click(); await w.locator('#mmChips [data-k=""]').click(); await waitServer();
  for (const staleMode of ['stale', '500']) {
    delayW = 0; modeW = 'ok'; gatesW.length = 0;
    const g0 = gateW(staleMode); gatesW.push(g0);
    const req = w.waitForRequest((r) => { try { return feedW(new URL(r.url())); } catch { return false; } });
    await wide.go('/v51/moments'); await req;
    await w.evaluate(() => LT.go('/')); await w.waitForFunction(() => document.getElementById('moments').hidden);
    await w.evaluate(() => LT.go('/moments')); await waitServer();
    await w.waitForTimeout(4300);
    assert.equal(await w.locator(serverCardW).count(), 1, staleMode + ': 이전 요청 시간 초과 뒤에도 새 화면 유지');
    const oldW = w.waitForResponse((r) => { try { const u = new URL(r.url()); return feedW(u) && r.status() === (staleMode === '500' ? 500 : 200); } catch { return false; } });
    g0.open(); await oldW; await w.waitForTimeout(250);
    assert.equal(await w.locator(serverCardW).count(), 1, staleMode + ': 이전 요청 늦은 응답 뒤 새 화면 유지');
    assert.equal(await w.locator('#mmGrid .mmCell [data-k^="' + STALE + ' "]').count(), 0, staleMode + ': 이전 요청 자료가 새 화면에 섞이지 않는다');
    assert.equal(await w.evaluate(() => document.getElementById('mmNone').innerText.includes(T('listLoadFailed'))), false, staleMode + ': 이전 요청 실패가 새 화면에 실패 안내를 띄우지 않는다');
    await w.locator('#mmChips [data-k="new"]').click(); await w.locator('#mmChips [data-k=""]').click(); await waitServer();
    assert.equal(await w.locator('#mmGrid .mmCell [data-k^="' + STALE + ' "]').count(), 0, staleMode + ': 목록을 다시 구성해도 이전 요청 자료가 없다');
  }
  delayW = 0; modeW = 'ok'; gatesW.length = 0;
  // 3) 릴: 첫 불러오기 실패는 빈 화면이 아니라 다시 시도, 다시 시도하면 순간이 나온다.
  modeW = '500';
  await wide.go('/v51/reel');
  await w.waitForFunction(() => { const d = document.getElementById('rlDone'); return d && !d.hidden && /목록을 불러오지 못했어요/.test(d.textContent) && !!d.querySelector('button'); }, null, { timeout: 15000 });
  assert.equal(await w.evaluate(() => /다 본 것처럼|모두 봤/.test(document.getElementById('rlDone').textContent)), false, '릴: 실패를 끝으로 속이지 않는다');
  modeW = 'ok';
  await w.locator('#rlDone button').click();
  await w.waitForFunction(() => document.getElementById('rlDone').hidden && !!document.getElementById('rlLine').textContent, null, { timeout: 15000 });
  // 4) 소식: 실패하면 목록 대신 다시 시도 안내(빈 목록이라고 하지 않는다)
  let newsMode = 'fail';
  await w.route('**/api/community/my-news', (r) => {
    const path = new URL(r.request().url()).pathname;
    if (path === '/api/community/my-news' && newsMode === 'fail') return r.fulfill({ status: 500, contentType: 'application/json', body: '{}' });
    return r.continue();
  });
  await wide.go('/v5/');
  await w.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  await w.locator('#homeTop #bell').click();
  await w.waitForFunction(() => { const pop = document.getElementById('bellPop'); return pop && !pop.hidden && /목록을 불러오지 못했어요/.test(pop.textContent) && !!pop.querySelector('button'); }, null, { timeout: 10000 });
  assert.equal(await w.evaluate(() => /아직 소식이 없어요/.test(document.getElementById('bellPop').textContent)), false, '소식: 실패를 없음으로 속이지 않는다');
  newsMode = 'ok';
  await w.locator('#bellPop button', { hasText: '다시 시도' }).click();
  await w.waitForFunction(() => !/목록을 불러오지 못했어요/.test(document.getElementById('bellPop').textContent), null, { timeout: 10000 });
  // 5) v5 트리 목록도 실패를 없음으로 속이지 않는다.
  modeW = '500';
  await wide.go('/v5/trees');
  await w.waitForFunction(() => !!document.querySelector('#trBody .lvTrouble button'), null, { timeout: 15000 });
  assert.equal(await w.evaluate(() => document.getElementById('trBody').innerText.includes('아직 공개한 트리가 없어요')), false, 'v5 트리 연결 실패: 없음이라고 하지 않는다');
  modeW = 'ok';
  await w.locator('#trBody .lvTrouble button').click();
  await w.waitForFunction(() => document.querySelectorAll('#trBody .cover').length > 0 && !document.querySelector('#trBody .lvTrouble'), null, { timeout: 15000 });
  assert.deepEqual(wide.errors, [], '1366 목록 시험 화면·콘솔 오류 0');
  await wide.ctx.close();
});

// #3063: 쓰기 거절(제재) 신호 — 다섯 제재에서 안내는 한 번만, 쓰던 글 유지, 낙관 변경 되돌림, 조용한 요청 침묵, 5 안내와 5.1 길.
test('#3063 제재 거절: 다섯 제재 안내 한 번·쓰던 댓글 유지·마음/공개 표시 되돌림·조용한 놀이 수 침묵·5 알림과 5.1 내 권리 길(390)', { skip: REQUIRE ? false : skip, timeout: 300000 }, async (t) => {
  const SHARE_B = 'share' + 'T'.repeat(20);
  let failRule = null;
  const server = await startV5Server({
    root: SITE,
    handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b' },
    moments: [{ id: 'san-m1', videoId: VIDEO, shareId: SHARE_B, treeTitle: '남의 공개 트리', title: '공개 영상', note: '한마디', startSeconds: 4, endSeconds: 12, owner: { handle: 'tester_b' } }],
    fail: (path, method) => { const rule = failRule && failRule(path, method); return rule || 0; }
  });
  const stamp = '2026-12-20T00:00:00.000Z';
  const seeded = await server.repo.commit({ productId: 'lovetree', subjectId: 'subject-b', doc: { version: 1, prefs: {}, trees: [{ id: 'treeB', subject: '남의 공개 트리', title: '남의 공개 트리', createdAt: stamp, updatedAt: stamp, coverMomentId: 'san-m1', moments: [1, 2].map((n) => ({ id: 'san-m' + n, parentId: n > 1 ? 'san-m1' : null, title: '순간 ' + n, note: '한마디', emotion: '', date: '2026-12-20', url: 'https://www.youtube.com/watch?v=' + VIDEO, relation: '', links: [], createdAt: stamp })) }] }, expectedRevision: 0, clientKey: 'seed-sb', requestHash: 'h-sb' });
  assert.equal(seeded.status, 'saved');
  await server.publish({ subjectId: 'subject-b', treeId: 'treeB', shareId: SHARE_B });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const P = 'lovetree', S = 'subject-a', repo = server.communityRepo;
  const nowIso = () => new Date().toISOString();
  const lift = () => repo.applySanction({ productId: P, subjectId: S, kind: 'lift', actorSubjectId: 'admin', at: nowIso() });
  const apply = async (kind, reason = '시험 사유') => {
    await lift();
    return repo.applySanction({ productId: P, subjectId: S, kind, reason, endsAt: kind === 'warn' ? null : '2099-01-02T03:04:00.000Z', actorSubjectId: 'admin', at: nowIso() });
  };
  const sanctionReads = () => server.calls.filter((c) => c.path === '/api/community/me/sanction').length;
  const openRights = () => document.getElementById('rightsDialog')?.open === true && document.getElementById('rightsDialog').dataset.view === 'sanction';
  const closeRights = async (p) => {
    const open = await p.evaluate(() => document.getElementById('rightsDialog')?.open === true);
    if (!open) return;
    if (await p.locator('#rtClose').count()) await p.locator('#rtClose').click();
    else await p.evaluate(() => document.getElementById('rightsDialog').close());
    await p.waitForFunction(() => !document.getElementById('rightsDialog')?.open, null, { timeout: 5000 });
  };

  const dev = await device(browser, server.origin, { width: 390 });
  const { p, errors } = dev;
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console ' + m.text()); });
  await dev.go('/v51/tree?t=' + SHARE_B);
  await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && !!document.querySelector('#pkBar [data-k=like]')?.getClientRects().length, null, { timeout: 20000 });
  await p.waitForTimeout(600);
  const momentKey = await p.evaluate(() => TreePage.tree.moments[0].momentKey);
  assert.equal(await p.evaluate(openRights), false, '처음에는 제재 안내가 없다');

  // 1) 다섯 제재: 두 요청을 동시에 거절해도 안내 창은 하나, 제재 읽기도 한 번만.
  const EXPECT = {
    warn: ['경고', '경고를 받았어요'],
    restrict_write: ['쓰기 제한', '쓰기가 잠시 제한되어 있어요'],
    suspend: ['정지', '계정이 정지되어 있어요'],
    suspend_permanent: ['영구 정지', '계정이 영구 정지되었어요'],
    force_withdraw: ['강제 탈퇴', '운영 정책에 따라 탈퇴 처리되었어요']
  };
  failRule = (path, method) => method === 'PUT' && /\/reaction$/.test(path) ? { status: 403, code: 'member_write_restricted' } : 0;
  for (const [kind, [label, title]] of Object.entries(EXPECT)) {
    const reason = '사유-' + kind;
    await apply(kind, reason);
    const beforeReads = sanctionReads();
    await p.evaluate(({ share, key }) => Promise.allSettled([account.like(share, key, true), account.like(share, key, false)]), { share: SHARE_B, key: momentKey });
    await p.waitForFunction(openRights, null, { timeout: 10000 });
    await p.waitForTimeout(150);
    assert.equal(await p.evaluate(() => document.querySelectorAll('#rightsDialog').length), 1, kind + ': 안내 창은 하나');
    assert.equal(await p.evaluate(() => document.querySelectorAll('dialog[open]').length), 1, kind + ': 동시에 열린 창도 하나');
    assert.equal(sanctionReads() - beforeReads, 1, kind + ': 한 거절에 제재 확인 한 번');
    const info = await p.evaluate(() => {
      const d = document.getElementById('rightsDialog');
      return { kind: d.querySelector('.rtKind')?.textContent || '', title: document.getElementById('rtTitle')?.textContent || '', text: d.innerText, appeal: !!document.getElementById('rtAppealBody') };
    });
    assert.deepEqual([info.kind, info.title], [label, title], kind + ': 제재 종류와 제목');
    assert.ok(info.text.includes(reason), kind + ': 까닭이 보인다');
    assert.ok(info.appeal, kind + ': 이의 신청 칸이 있다');
    if (kind === 'restrict_write' || kind === 'suspend') assert.ok(info.text.includes('2099'), kind + ': 기간이 보인다');
    else if (kind === 'suspend_permanent') assert.ok(info.text.includes('끝나는 날 없음'), kind + ': 끝나는 날이 없다');
    else if (kind === 'force_withdraw') assert.ok(info.text.includes('보관'), kind + ': 보관 기간 안내가 보인다');
    await closeRights(p);
  }

  // 2) 마음 되돌림: 거절되면 화면이 먼저 올린 마음 수와 눌림을 되돌리고, 요청은 한 번만 간다.
  await apply('restrict_write', '마음 되돌림 시험');
  const reactionBefore = server.calls.filter((c) => c.method === 'PUT' && /\/reaction$/.test(c.path)).length;
  const likedBefore = await p.evaluate(() => ({ text: document.getElementById('seeLike').textContent, pressed: document.getElementById('seeLike').getAttribute('aria-pressed'), liked: TreePage.now.liked, likes: TreePage.now.likes }));
  await press51(p, '#seeLike');
  await p.waitForFunction(openRights, null, { timeout: 10000 });
  await p.waitForFunction(() => !document.getElementById('seeLike').hasAttribute('aria-busy'), null, { timeout: 5000 });
  const likedAfter = await p.evaluate(() => ({ text: document.getElementById('seeLike').textContent, pressed: document.getElementById('seeLike').getAttribute('aria-pressed'), liked: TreePage.now.liked, likes: TreePage.now.likes }));
  assert.deepEqual(likedAfter, likedBefore, '마음 거절: 숫자와 눌림을 되돌린다');
  assert.equal(server.calls.filter((c) => c.method === 'PUT' && /\/reaction$/.test(c.path)).length - reactionBefore, 1, '마음 거절: 다시 보내지 않는다(1번)');
  await closeRights(p);
  await lift();

  // 3) 공개 표시 되돌림/유지: 공개로 바꾸는 요청이 거절되면 '나만 보기' 그대로다.
  const ownKey = await p.evaluate(async (m0) => (await account.save({ name: '내 공개 시험', skin: 'mind', moments: [{ ...m0 }] })).key, MOMENTS[0]);
  await dev.go('/v51/tree?t=' + ownKey);
  await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('treeOpen')?.hidden === false, null, { timeout: 20000 });
  await p.waitForTimeout(600);
  await apply('restrict_write', '공개 표시 시험');
  failRule = (path, method) => method === 'PUT' && /\/api\/trees\/[^/]+\/visibility$/.test(path) ? { status: 403, code: 'member_write_restricted' } : 0;
  const pubBefore = await p.evaluate(() => ({ text: document.getElementById('treeOpen').textContent, pressed: document.getElementById('treeOpen').getAttribute('aria-pressed'), open: TreePage.tree.open }));
  await tapOpen(p);
  await p.locator('#treeRanges [data-range="public"]').click(); await p.locator('.tbAsk .yes').click();
  await p.waitForFunction(openRights, null, { timeout: 10000 });
  assert.deepEqual(await p.evaluate(() => ({ text: document.getElementById('treeOpen').textContent, pressed: document.getElementById('treeOpen').getAttribute('aria-pressed'), open: TreePage.tree.open })), pubBefore, '공개 거절: 공개 표시를 바꾸지 않는다');
  await closeRights(p);
  await lift();

  // 4) share.js: 공유창이 거절되면 공유창을 닫고 제재 안내 하나만 남긴다.
  await apply('restrict_write', '공유 거절 시험');
  // #3135: 공유 창은 여는 것만으로는 쓰지 않는다. [링크 복사]를 눌러 링크를 만들 때 거절된다.
  await p.evaluate(() => { Share.open(TreePage.tree); });
  await p.waitForFunction(() => document.getElementById('share').open && !document.getElementById('share').classList.contains('busy'), null, { timeout: 10000 });
  await p.locator('#share [data-share=link]').click();
  await p.waitForFunction(openRights, null, { timeout: 10000 });
  await p.waitForFunction(() => !document.getElementById('share').open, null, { timeout: 5000 });
  assert.equal(await p.evaluate(() => document.querySelectorAll('dialog[open]').length), 1, '공유 거절: 열린 창은 제재 안내 하나');
  await closeRights(p);
  await lift();

  // 5) 쓰던 댓글 유지 + 자동 재전송 없음: 릴 댓글 칸에 쓴 글이 거절 뒤에도 남는다.
  failRule = (path, method) => method === 'POST' && /\/comments$/.test(path) ? { status: 403, code: 'member_write_restricted' } : 0;
  await dev.go('/v51/reel');
  await p.waitForFunction(() => typeof Reel === 'object' && Reel.list.length > 0, null, { timeout: 20000 });
  await p.waitForTimeout(600);
  await p.locator('#rl_talk').click();
  await p.locator('#rlSay').waitFor({ timeout: 10000 });
  await p.locator('#rlSay').fill('쓰던 댓글');
  await apply('restrict_write', '댓글 거절 시험');
  const commentBefore = server.calls.filter((c) => c.method === 'POST' && /\/comments$/.test(c.path)).length;
  await p.locator('#rlPanel form button.yes').click();
  await p.waitForFunction(openRights, null, { timeout: 10000 });
  assert.equal(await p.locator('#rlSay').inputValue(), '쓰던 댓글', '댓글 거절: 쓰던 글이 남는다');
  await p.waitForTimeout(450);
  assert.equal(server.calls.filter((c) => c.method === 'POST' && /\/comments$/.test(c.path)).length - commentBefore, 1, '댓글 거절: 자동으로 다시 보내지 않는다');
  await closeRights(p);
  await p.locator('#rlPanel header .plain').click();

  // 6) 직접 요청: safe.js send · arcade 방 저장 · 놀이 저장이 같은 신호를 쓴다 / 놀이 수는 조용하다.
  await apply('restrict_write', '직접 요청 시험');
  failRule = (path) => path.startsWith('/api/community/me/viewer-hides/') ? { status: 403, code: 'member_write_restricted' } : 0;
  let beforeReads = sanctionReads();
  await p.evaluate(() => Safe.showTree('x').catch(() => null));
  await p.waitForFunction(openRights, null, { timeout: 10000 });
  assert.equal(sanctionReads() - beforeReads, 1, 'safe.js send 거절: 같은 신호 한 번');
  await closeRights(p);

  failRule = (path) => path === '/api/v5/rooms' ? { status: 403, code: 'member_write_restricted' } : 0;
  beforeReads = sanctionReads();
  await p.evaluate(() => account.room({ game: 'whothis' }).catch(() => null));
  await p.waitForFunction(openRights, null, { timeout: 10000 });
  assert.equal(sanctionReads() - beforeReads, 1, 'arcade 방 저장 거절: 같은 신호 한 번');
  await closeRights(p);

  await p.evaluate((m0) => {
    Store.setResult({ kind: 'play', name: '놀이 저장 시험', skin: 'love', characterId: 'laugh', moments: [m0],
      play: { id: 'laugh', name: '놀이 저장 시험', version: 1, mode: '중계', turns: [{ at: 0, choice: '참았다' }], score: 0, result: '끝까지 참았다!', big: null, custom: false }, dare: '', versus: '' });
  }, MOMENTS[0]);
  failRule = (path, method) => method === 'POST' && path === '/api/v5/plays' ? { status: 403, code: 'member_write_restricted' } : 0;
  const playBefore = server.calls.filter((c) => c.method === 'POST' && c.path === '/api/v5/plays').length;
  beforeReads = sanctionReads();
  await p.evaluate(() => Store.saveResult());
  await p.waitForFunction(openRights, null, { timeout: 10000 });
  assert.equal(await p.evaluate(() => localStorage.getItem('lt72.pendingPlay')), null, '놀이 저장 거절: 다시 보낼 칸에 넣지 않는다');
  assert.equal(server.calls.filter((c) => c.method === 'POST' && c.path === '/api/v5/plays').length - playBefore, 1, '놀이 저장 거절: 한 번만 보낸다');
  await closeRights(p);

  // 조용한 놀이 수 세기: 거절되어도 창을 띄우지 않는다.
  await apply('restrict_write', '놀이 수 시험');
  failRule = (path, method) => method === 'POST' && path === '/api/v5/play-counts' ? { status: 403, code: 'member_write_restricted' } : 0;
  beforeReads = sanctionReads();
  await p.evaluate(() => account.countPlay('laugh').catch(() => null));
  await p.waitForTimeout(500);
  assert.equal(await p.evaluate(openRights), false, '놀이 수 거절: 안내 창을 띄우지 않는다');
  assert.equal(sanctionReads() - beforeReads, 0, '놀이 수 거절: 제재 확인도 하지 않는다');
  assert.deepEqual(errors, [], '5.1 제재 시험 화면·콘솔 오류 0');
  await dev.ctx.close();

  // 7) 5: 안내 창이 없으므로 쉬운 말 알림 + 5.1 '내 권리'로 가는 길을 두고, 링크를 누르면 5.1 안내가 열린다.
  const v5dev = await device(browser, server.origin, { width: 390 });
  const q = v5dev.p;
  q.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) v5dev.errors.push('console ' + m.text()); });
  await apply('restrict_write', '5 알림 시험');
  failRule = (path, method) => method === 'PUT' && /\/reaction$/.test(path) ? { status: 403, code: 'member_write_restricted' } : 0;
  await q.evaluate(({ share, key }) => Promise.allSettled([account.like(share, key, true), account.like(share, key, false)]), { share: SHARE_B, key: 'san-m1' });
  await q.waitForFunction(() => document.getElementById('sanctionNotice')?.open === true, null, { timeout: 10000 });
  const notice = await q.evaluate(() => ({
    title: document.getElementById('sanctionNoticeTitle').textContent, body: document.getElementById('sanctionNoticeBody').textContent,
    href: document.getElementById('sanctionNoticeRights').getAttribute('href'), text: document.getElementById('sanctionNoticeRights').textContent,
    dialogs: document.querySelectorAll('dialog[open]').length
  }));
  assert.ok(notice.title.length > 0 && /제한/.test(notice.body), '5 알림: 쉬운 말로 알린다 — ' + notice.body);
  assert.ok(notice.href.startsWith('/v51/') && notice.text.includes('내 권리'), '5 알림: 5.1 내 권리로 가는 길 — ' + JSON.stringify([notice.href, notice.text]));
  assert.equal(notice.dialogs, 1, '5 알림: 두 번 거절해도 창 하나');
  await q.locator('#sanctionNoticeClose').click();
  await q.waitForFunction(() => !document.getElementById('sanctionNotice')?.open, null, { timeout: 5000 });
  // 계정 정지는 다른 쉬운 말을 쓴다.
  await apply('suspend', '5 정지 시험');
  failRule = (path) => path === '/api/v5/rooms' ? { status: 403, code: 'account_suspended' } : 0;
  await q.evaluate(() => account.room({ game: 'whothis' }).catch(() => null));
  await q.waitForFunction(() => document.getElementById('sanctionNotice')?.open === true && document.getElementById('sanctionNotice').dataset.kind === 'account_suspended', null, { timeout: 10000 });
  assert.ok(/정지/.test(await q.locator('#sanctionNoticeBody').textContent()), '5 정지 알림: 정지되었다고 알린다');
  assert.equal(await q.evaluate(() => document.querySelectorAll('dialog[open]').length), 1, '5 정지 알림: 창 하나');
  // 링크를 누르면 5.1 로 가서 제재 안내가 열린다.
  await Promise.all([q.waitForURL(/\/v51\//), q.locator('#sanctionNoticeRights').click()]);
  await q.waitForFunction(openRights, null, { timeout: 15000 });
  await closeRights(q);
  assert.deepEqual(v5dev.errors, [], '5 제재 시험 화면·콘솔 오류 0');
  await v5dev.ctx.close();
});

test('#3063 v51 배치 12: 회전 카드의 제목이 잘리지 않고 넘기는 단추가 카드 안에 다 보인다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const { server, browser } = await layBrowser(t);
  const dev = await langPage(browser, server.origin, 'ko'), { p } = dev, key = await layTree(p, 'index');      // 넓은 화면의 제목은 확정 디자인대로 한 줄이다
  for (const [w, h] of [[360, 640], [390, 844], [768, 1024], [1366, 768]]) {
    await p.setViewportSize({ width: w, height: h });
    await layOpen(dev, key);
    // 휴대폰의 트리 화면은 디자인 11판처럼 카드에 제목과 넘기는 단추가 없고 발치가 띠다(phone31-card 시험이 본다). 제목과 단추가 있는 너비에서만 잰다
    await p.waitForFunction(() => document.getElementById('treeShape').lime?.el.querySelector('.index .page.front b,.index .page.front .ixBand'), null, { timeout: 10000 });
    const bad = await p.evaluate(() => {
      const el = document.getElementById('treeShape').lime.el, bad = [], canvas = el.querySelector('.canvas').getBoundingClientRect();
      if (innerWidth <= 760) for (const b of el.querySelectorAll('.words b')) if (b.scrollHeight > b.clientHeight + 2) bad.push('제목 ' + b.scrollHeight + '>' + b.clientHeight);
      const title = el.querySelector('.page.front .words b')?.getBoundingClientRect(); if (!title) return el.querySelector('.page.front .ixBand') && innerWidth <= 760 ? bad : ['제목 없음'];
      for (const b of el.querySelectorAll('.turns button')) { const r = b.getBoundingClientRect(); if (r.bottom > canvas.bottom + 0.5 || r.right > canvas.right + 0.5) bad.push('단추 밖'); if (r.left < title.right && r.top < title.bottom && r.bottom > title.top) bad.push('단추가 제목을 덮음'); }
      return bad;
    });
    assert.deepEqual(bad, [], String(w));
  }
  assert.deepEqual(dev.errors, []);
});

test('#3063 v51 배치 14: 전체 지도 카드의 제목이 잘리지 않는다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const { server, browser } = await layBrowser(t);
  for (const lang of ['ko']) {      // 넓은 화면의 카드 제목은 확정 디자인대로 두 줄이고, 누르면 큰 창에 다 나온다
    const dev = await langPage(browser, server.origin, lang), { p } = dev;
    await layOpen(dev, await layTree(p), lang);
    await p.evaluate(() => document.getElementById('treeShape').lime.el.querySelector('.heart,.core,[data-full]').click());
    await p.waitForFunction(() => Detail.open, null, { timeout: 5000 });
    for (const [w, h] of [[360, 640], [390, 844], [768, 1024]]) for (const kind of ['ring', 'bundle', 'story']) {
      await laySize(p, w, h);
      await p.locator('.mapKinds [data-kind=' + kind + ']').click();
      await settleRects(p, ['.dc'], { label: lang + ' ' + w + ' ' + kind + ' 지도 카드 자리' });
      assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('.dc .wd b')].filter((b) => innerWidth <= 760 && b.getClientRects().length && b.getBoundingClientRect().left < innerWidth && b.scrollHeight > b.clientHeight + 2).map((b) => b.textContent + ' ' + b.scrollHeight + '>' + b.clientHeight)), [], lang + ' ' + w + ' ' + kind);
    }
    assert.deepEqual(dev.errors, []);
    await dev.ctx.close();
  }
});
