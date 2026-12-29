// #3180 5.1 놀이의 편: 편 고르기 · 주소 · 손님 · 막힌 영상 · 한 장면 퀴즈 · 끝 화면 · 공유 · 순위. 서버 규칙은 실제 코드와 메모리 저장소가 답하고, 유튜브는 대역이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, device, auditHitOwners, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';
import { PACKS } from '../public/v51/limone/packs-index.mjs';
import { ROWS } from '../public/v51/limone/packs-data.mjs';
import { settle } from './helpers/v5-steady-2840.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #3180 편 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #3180 편 시험을 건너뜀'; }
const opts = { skip: REQUIRE ? false : skip, timeout: 200000 }, SHOTS = process.env.LT_PACK_SHOTS;
const start = async (t, more = {}) => { const server = await startV5Server({ root: SITE, people: [], ...more }), browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true })); t.after(async () => { await browser.close(); await server.close(); }); return { server, browser }; };
// 가입하지 않은 사람
const guest = async (browser, origin) => { const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', isMobile: true, hasTouch: true }), errors = []; await ctx.addInitScript(() => { localStorage.setItem('lt72.lang', 'ko'); }); const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(String(e))); return { ctx, p, errors, go: (path) => p.goto(origin + path, { waitUntil: 'load' }) }; };
const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 12000 });
// #3135: 공유 창은 열기만 해서는 링크를 만들지 않는다. [링크 복사]를 눌러야 생긴다.
const sendLink = async (p) => { await p.locator('#share [data-share=link]').click(); await until(p, () => /\/t\//.test(Share.url)); };
const cut = (p, sel) => p.locator('#cutEdit .cutHost').locator(sel), box = (p) => p.locator('#arcade #panel'), press = (p, name) => box(p).getByRole('button', { name, exact: true }).click();
// 놀이별 첫 안내가 단추를 가리지 않게, 이미 본 사람으로 둔다.
const seen = (p) => p.addInitScript(() => { for (const g of ['laugh', 'cup', 'v', 'yeo', 'stop', 'first', 'past', 'binge']) localStorage.setItem('lt72.how.tpl.' + g, '1'); });
const ended = (p) => until(p, () => location.pathname.endsWith('/result') && !Arcade.on && !!document.getElementById('packEnd'));
const plays = async (server, id = 'subject-a') => (await server.playRepo.list({ productId: 'lovetree', subjectId: id }));

test('#3180 편 고르기: 놀이를 누르면 편부터, 갈래를 거르고, 장면 자료는 그때 받으며, 끝까지 하면 편 이름으로 기록되고 다음 놀이가 나온다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, asked = []; await seen(p);
  p.on('request', (r) => { if (/packs-data/.test(r.url())) asked.push(r.url()); });
  await dev.go('/v51/'); await until(p, () => typeof Packs51 === 'object'); await dev.go('/v51/play'); await until(p, () => !!document.querySelector('#plays .plWho .pkWho')); assert.equal(await p.locator('#plays .pkWho').count(), 222); assert.deepEqual(asked, [], '메뉴까지는 장면 자료를 받지 않는다');
  await p.evaluate(() => Arcade.open('laugh')); await box(p).locator('.pk').first().waitFor(); assert.equal(await box(p).locator('.pk[data-p]').count(), PACKS.filter((x) => x.g === 'laugh').length);
  await box(p).locator('[data-kind=one]').click(); assert.equal(await box(p).locator('.pk[data-p]').count(), 7); assert.equal(await box(p).locator('[data-kind=one]').getAttribute('aria-pressed'), 'true'); assert.equal(await p.evaluate(() => document.getElementById('arcade').shadowRoot?.activeElement?.dataset.kind), 'one');
  await box(p).locator('[data-p=laugh-jk]').click(); await until(p, () => /정국/.test(document.getElementById('arcade').shadowRoot?.querySelector('#dialogTitle')?.textContent) && /1 \/ 8/.test(document.getElementById('arcade').shadowRoot?.querySelector('.bar .count')?.textContent)); assert.equal(asked.length, 1); assert.equal(await box(p).locator('#sound').innerText(), '소리 끄기', '편을 누르면 첫 화면 없이 소리와 함께 바로 시작한다');
  assert.equal(await box(p).locator('.sc-line').innerText(), ROWS['laugh-jk'][0].note); await press(p, '참았다'); await until(p, () => /2 \/ 8/.test(document.getElementById('arcade').shadowRoot?.querySelector('.bar .count')?.textContent)); await press(p, '웃었다!'); await ended(p);
  const [row] = await plays(server); assert.deepEqual([row.game, row.big, row.data.rows], ['laugh-jk', 1, [0, 1, 2, 3, 4, 5, 6, 7]]);
  assert.equal(await p.locator('#treeName').innerText(), '정국 · 어디까지 버텨?'); assert.match(await p.locator('#packEnd .pkDare').innerText(), /내 최애 영상이면 넌 첫 번째에서 끝나[\s\S]*직접 만들기/); assert.match(await p.locator('#packEnd .pkPal:not(.pkDare)').innerText(), /팡이[\s\S]*솔직해서|팡이[\s\S]*버텼어/); assert.equal(await p.locator('#packEnd .pkTold').isVisible(), false, '다른 사람 결과는 다섯 명이 안 되면 없다');
  // 공유: 결과 그림과 편 주소
  await p.locator('#treeSend').click(); await until(p, () => !document.getElementById('share').classList.contains('busy') && !!document.getElementById('sharePic').src); assert.equal(await p.evaluate(() => Share.url), server.origin + '/v51/door?p=laugh-jk'); assert.match(await p.locator('#shareText').inputValue(), /2번째에서 웃었어/); await p.keyboard.press('Escape');
  // 심어도 편이 남고, 다시 하기는 같은 편이다
  await p.locator('#treePlant').click(); await p.waitForSelector('#plantActs button'); let key = ''; for (let i = 0; i < 100 && !key; i += 1) { key = (await plays(server))[0].treeId; if (!key) await p.waitForTimeout(100); }      // 놀이 기록에 트리를 잇는 것은 심은 뒤에 따로 저장된다
  assert.ok(key); await dev.go('/v51/tree?t=' + key); await until(p, () => TreePage.tree?.play?.pack === 'laugh-jk' && !!document.getElementById('packEnd'));
  await p.locator('#treeAgain').click(); await until(p, () => /정국/.test(document.getElementById('arcade').shadowRoot?.querySelector('#dialogTitle')?.textContent) && /1 \/ 8/.test(document.getElementById('arcade').shadowRoot?.querySelector('.bar .count')?.textContent)); assert.deepEqual(dev.errors, []);
});

test('#3180 주소: ?p= ?g= ?who= 를 손님도 열고, 월드컵을 끝까지 하며, 전부터 있던 ?play= 는 그 놀이를 바로 연다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await guest(browser, server.origin), { p } = dev; await seen(p);
  await dev.go('/v51/door?who=bts'); await box(p).locator('.pk').first().waitFor(); assert.match(await box(p).locator('h2').innerText(), /방탄소년단/); assert.ok(await box(p).locator('.pk[data-p]').count() > 9);
  await dev.go('/v51/door?g=cup'); await box(p).locator('.pk').first().waitFor(); assert.equal(await box(p).locator('.pk[data-p]').count(), PACKS.filter((x) => x.g === 'cup').length);
  // 휴대폰에서 칩은 한 줄로 밀리고, 끝 칸은 만들기 하나이며, 8강과 16강을 고르는 월드컵만 첫 화면이 나온다
  assert.deepEqual(await box(p).evaluate((e) => { const l = [...e.querySelectorAll('.fbKinds button')], r = e.querySelector('.fbKinds'); return [l.length, new Set(l.map((b) => b.getBoundingClientRect().top)).size, r.scrollWidth > r.clientWidth, r.scrollHeight - r.clientHeight, [...e.querySelectorAll('.pk:not([data-p])')].map((b) => b.querySelector('b').textContent)]; }), [10, 1, true, 0, ['내 영상으로 만들기']]);
  await box(p).locator('[data-p=cup-bts]').click(); await box(p).locator('.pkHello').waitFor(); await until(p, () => document.getElementById('arcade').shadowRoot.querySelectorAll('.pkPile .frame').length === 5); assert.deepEqual(await box(p).locator('.answers button').allInnerTexts(), ['8강', '16강']); await box(p).locator('.pkOther').click(); await box(p).locator('.pkGrid').waitFor();
  await dev.go('/v51/door?play=laugh'); await until(p, () => /1 \/ /.test(document.getElementById('arcade').shadowRoot?.querySelector('.bar .count')?.textContent)); assert.equal(await box(p).locator('.pkBy').count(), 0);
  await dev.go('/v51/door?p=nope'); await until(p, () => /찾을 수 없|없어요/.test(document.getElementById('toast').textContent)); assert.equal(await p.evaluate(() => Arcade.on), false);
  await dev.go('/v51/door?p=cup-bts'); await press(p, '8강'); for (let i = 0; i < 7; i += 1) await box(p).locator('[data-pick]').first().click(); await ended(p);
  assert.match(await p.locator('#treeOutcome').innerText(), /^내 우승 · /); assert.equal(await p.evaluate(() => TreePage.tree.moments.length), 8); assert.deepEqual(await plays(server), [], '손님의 판은 서버에 남기지 않는다');
  const next = p.locator('#packEnd .pkNext').first(), id = await next.getAttribute('data-p'); await next.click(); await until(p, () => !!document.getElementById('arcade').shadowRoot?.querySelector('.pkHello')); assert.equal(id, 'laugh-bts', '같은 사람의 다른 놀이부터'); assert.deepEqual(dev.errors, []);
});

test('#3180 막힌 영상: 알리고 다음 장면으로, 모두 막히면 다음 편으로 가고, 퀴즈는 막힌 문제를 세지 않는다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await seen(p); const step = () => p.evaluate(() => document.getElementById('arcade').shadowRoot?.querySelector('.bar .count')?.textContent || '');
  await dev.go('/v51/door?p=laugh-bts'); await p.evaluate((id) => { window.__yt.fail = [id]; }, ROWS['laugh-bts'][0].id); await press(p, '시작'); await box(p).locator('.pkMissed').waitFor(); await until(p, () => /2 \/ 8/.test(document.getElementById('arcade').shadowRoot?.querySelector('.bar .count')?.textContent)); await press(p, '웃었다!'); await ended(p); assert.equal((await plays(server))[0].big, 1);
  await dev.go('/v51/door?p=first-bts'); await p.evaluate((id) => { window.__yt.fail = [id]; }, ROWS['first-bts'][0].id); await press(p, '시작'); await until(p, () => /스트레이 키즈/.test(document.getElementById('arcade').shadowRoot?.querySelector('.pkBy')?.textContent)); assert.equal(await step(), ''); assert.equal(await box(p).getByRole('button', { name: '반했어', exact: true }).count(), 1);
  await dev.go('/v51/door?p=first-bts'); await p.evaluate(() => { window.__yt.fail = '*'; }); await press(p, '시작'); await box(p).locator('.pk').first().waitFor({ timeout: 20000 }); assert.match(await p.locator('#toast').innerText(), /다른 편을 골라/);
  await dev.go('/v51/door?p=v-bts'); await p.evaluate(() => { window.__yt.fail = '*'; }); await press(p, '시작'); await until(p, () => /2 \/ 8/.test(document.getElementById('arcade').shadowRoot?.querySelector('.bar .count')?.textContent)); await p.evaluate(() => { window.__yt.fail = null; });
  for (let i = 0; i < 40 && !(await p.evaluate(() => location.pathname.endsWith('/result'))); i += 1) { await box(p).locator('.answers button').first().click({ timeout: 4000 }).catch(() => {}); await p.waitForTimeout(150); }
  await ended(p); const [row] = await plays(server); assert.equal(row.game, 'v-bts'); assert.ok(row.turns.length < 8 && row.turns.length >= 5, String(row.turns.length)); assert.ok(row.result.endsWith('/ ' + row.turns.length), row.result); assert.deepEqual(dev.errors, []);
});

test('#3180 한 장면 퀴즈: 답하기 전에는 그 장면의 그림만 있고 재생기가 없으며, 고르면 그 자리부터 나온다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 390 }), { p } = dev; await seen(p); await dev.go('/v51/door?p=scene-atz'); await press(p, '시작'); await box(p).locator('.sc-film img').waitFor();
  assert.match(await box(p).locator('.sc-film img').getAttribute('src'), /\/hq[123]\.jpg$/); assert.equal(await box(p).locator('iframe').count(), 0); const q = await p.evaluate(() => [...document.getElementById('arcade').shadowRoot?.querySelectorAll('.answers button')].map((b) => b.textContent)); assert.equal(q.length, 4);
  await box(p).locator('.answers button').first().click(); await box(p).locator('.sc-film iframe').waitFor(); assert.equal(await box(p).locator('.sc-film img').count(), 0); const at = await p.evaluate(() => { const l = window.__yt.players.filter((x) => !x.destroyed).at(-1); return [l.video, l.opts?.playerVars?.start]; }); assert.ok(ROWS['scene-atz'].some((m) => m.id === at[0]), String(at)); assert.deepEqual(dev.errors, []);
});

test('#3180 다른 사람들과 순위: 진짜 다섯 명부터 끝 화면과 [놀이] 칸에 나오고, 넷이면 없다', opts, async (t) => {
  const { server, browser } = await start(t, { roles: { 'subject-t': 'tester' } }), post = async (id, big) => { for (const [path, body] of [['/api/v5/plays', { clientKey: 'pk-' + id, game: 'laugh-bts', result: '결과', big, data: { rows: [0, 1, 2, 3, 4, 5, 6, 7] } }], ['/api/v5/play-counts', { game: 'laugh-bts' }]]) { const r = await fetch(server.origin + path, { method: 'POST', headers: { cookie: 'lt5test=' + id, origin: server.origin, 'content-type': 'application/json' }, body: JSON.stringify(body) }); assert.ok(r.status < 300, path + ' ' + r.status + ' ' + await r.text()); } };
  for (const id of ['subject-t', 'subject-c', 'subject-d', 'subject-e']) await post(id, 3);
  const get = async (q) => (await fetch(server.origin + '/api/v5/play-counts?' + q)).json(); assert.deepEqual([await get('packs=1'), await get('pack=laugh-bts')], [{ packs: [] }, { pack: 'laugh-bts', result: null }]);
  const one = await device(browser, server.origin, { width: 1366 }); await one.go('/v51/rank'); await one.p.locator('.rkTabs [data-k=plays]').click(); await one.p.locator('.rkNone').waitFor(); assert.match(await one.p.locator('.rkNone').innerText(), /아직 해 본 놀이가 없어요/);
  await one.ctx.close(); const more = await start(t); for (const id of ['subject-c', 'subject-d', 'subject-e', 'subject-f']) { const r = await fetch(more.server.origin + '/api/v5/plays', { method: 'POST', headers: { cookie: 'lt5test=' + id, origin: more.server.origin, 'content-type': 'application/json' }, body: JSON.stringify({ clientKey: 'pk-' + id, game: 'laugh-bts', result: '결과', big: 3, data: { rows: [0, 1, 2, 3, 4, 5, 6, 7] } }) }); assert.equal(r.status, 201); await fetch(more.server.origin + '/api/v5/play-counts', { method: 'POST', headers: { cookie: 'lt5test=' + id, origin: more.server.origin, 'content-type': 'application/json' }, body: JSON.stringify({ game: 'laugh-bts' }) }); }
  const dev = await device(more.browser, more.server.origin, { width: 1366 }), { p } = dev; await seen(p); await dev.go('/v51/door?p=laugh-bts'); await press(p, '시작'); await press(p, '웃었다!'); await ended(p); await until(p, () => !document.querySelector('#packEnd .pkTold').hidden); assert.equal(await p.locator('#packEnd .pkTold').innerText(), '끝까지 버틴 사람 0% · 가장 많이 웃은 곳은 4번째');
  await dev.go('/v51/rank'); await p.locator('.rkTabs [data-k=plays]').click(); await p.locator('.rkTopOne').waitFor(); assert.match(await p.locator('.rkTopOne').innerText(), /방탄소년단 · 어디까지 버텨\?[\s\S]*5명이 했어요/); await p.locator('.rkTopOne').click(); await until(p, () => !!document.getElementById('arcade').shadowRoot?.querySelector('.pkHello')); assert.deepEqual([one.errors, dev.errors], [[], []]);
});

test('#3180 직접 만들기: 장면을 빼고 자르고 옮기고 되돌리며, 보내면 새 놀이가 되고, 받은 사람이 하면 보낸 사람의 놀이 메뉴에 수가 나온다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await seen(p); const say = () => box(p).locator('.rmSay').innerText(), tiles = () => box(p).locator('.rmTile:not(.rmAdd) b').allInnerTexts(), act = (name) => box(p).locator('.rmBar').getByRole('button', { name, exact: true }).click(), rows = ROWS['laugh-bts'];
  await dev.go('/v51/door?p=laugh-bts'); await press(p, '시작'); await box(p).locator('#alter').click(); await box(p).locator('.rmTile').first().waitFor(); assert.equal((await tiles()).length, 8); assert.match(await say(), /이대로 네 놀이가 돼/); assert.equal(await box(p).locator('.rmNote').innerText(), '이 트리가 모두에게 보여요');
  await box(p).locator('[data-i="1"]').click(); await act('빼기'); assert.equal((await tiles()).length, 7); assert.match(await box(p).locator('.rmUndo').innerText(), /2번째 장면을 뺐어요/); await box(p).locator('#rmBack').click(); assert.deepEqual(await tiles(), rows.map((m) => m.note)); assert.equal(await box(p).locator('.rmUndo').count(), 0);
  assert.deepEqual(await box(p).locator('.rmSteps li').allInnerTexts(), ['1 장면 고르기', '2 해 보기', '3 친구에게 보내기']); assert.deepEqual(await box(p).locator('.rmGo button').allInnerTexts(), ['해 보기', '공유']);
  // 끌어서 차례를 바꾼다. 글쇠로는 [앞으로] · [뒤로]
  { const a = await box(p).locator('[data-i="0"]').boundingBox(), b = await box(p).locator('[data-i="2"]').boundingBox(); await p.mouse.move(a.x + 40, a.y + 30); await p.mouse.down(); await p.mouse.move(a.x + 80, a.y + 30, { steps: 4 }); await p.mouse.move(b.x + 60, b.y + 30, { steps: 12 }); await p.waitForTimeout(150); await p.mouse.move(b.x + 62, b.y + 31); await p.mouse.up(); }
  assert.deepEqual((await tiles()).slice(0, 3), [rows[1].note, rows[2].note, rows[0].note]); assert.match(await say(), /차례를 바꿨어/); await box(p).locator('[data-i="2"]').click(); for (let i = 0; i < 2; i += 1) { await box(p).locator('[data-act=left]').focus(); await p.keyboard.press('Enter'); } assert.deepEqual(await tiles(), rows.map((m) => m.note)); await act('닫기');
  await box(p).locator('[data-i="0"]').click(); await box(p).locator('[data-act=right]').focus(); await p.keyboard.press('Enter'); assert.equal((await tiles())[1], rows[0].note); await act('부분 자르기'); await cut(p, '.cph iframe').waitFor(); assert.equal(await cut(p, '.sb[aria-current=true]').innerText(), 'S2'); await cut(p, '.tb .tv').first().click(); await cut(p, '.tin').fill('4:13'); await cut(p, '.tin').press('Enter'); await cut(p, '.save').click(); await cut(p, '.mark.ok').waitFor(); await cut(p, '.xb').click(); assert.match(await say(), /2번째만 4:13 ~ 4:22/); assert.equal(await box(p).locator('.rmTile').nth(1).locator('small').innerText(), '4:13 ~ 4:22'); await box(p).locator('[data-note]').fill('<img src=x onerror="window.__rmX=1">'); assert.equal((await tiles())[1], '<img src=x onerror="window.__rmX=1">'); assert.equal(await p.evaluate(() => window.__rmX), undefined); await box(p).locator('[data-note]').fill('내 한마디'); assert.equal((await tiles())[1], '내 한마디');
  for (let i = 0; i < 6; i += 1) { await box(p).locator('.rmTile [data-i]').last().click(); await act('빼기'); } assert.equal(await box(p).locator('#rmSend').isDisabled(), true); assert.match(await say(), /1개 더 넣어 줘/); await box(p).locator('#rmBack').click(); await box(p).locator('#rmName').fill('내가 고른 웃음');
  // 해 보기 → 끝 화면이 아니라 만든 놀이의 판이고, 다시 직접 만들기로 돌아오면 그대로다
  await box(p).locator('#rmTry').click(); await until(p, () => /1 \/ 3/.test(document.getElementById('arcade').shadowRoot?.querySelector('.bar .count')?.textContent)); assert.equal(await box(p).locator('#dialogTitle').innerText(), '내가 고른 웃음'); await box(p).locator('#alter').click(); await box(p).locator('.rmTile').first().waitFor(); assert.equal((await tiles()).length, 3);
  await box(p).locator('#rmSend').click(); await until(p, () => location.pathname.endsWith('/tree') && document.getElementById('share').open && !document.getElementById('share').classList.contains('busy')); await sendLink(p); const url = await p.evaluate(() => Share.url), sid = /\/t\/([\w-]+)/.exec(url)[1];
  const [made] = await plays(server); assert.deepEqual([made.game, made.sourceKind, made.visibility, made.custom], ['laugh', 'made', 'link', true]); const saved = (await server.workspace('subject-a')).doc.trees.at(-1); assert.deepEqual([saved.title, saved.moments.length, saved.moments[1].note], ['내가 고른 웃음', 3, '내 한마디']); assert.equal((await plays(server)).length, 1);
  // 내가 만든 놀이도 트리에서 다시 한다: 만든 차례와 한마디 그대로
  await p.keyboard.press('Escape'); await until(p, () => !document.getElementById('share').open); await p.locator('#treeAgain').click(); await until(p, () => /1 \/ 3/.test(document.getElementById('arcade').shadowRoot?.querySelector('.bar .count')?.textContent || '') && /내가 고른 웃음/.test(document.getElementById('arcade').shadowRoot?.querySelector('#dialogTitle')?.textContent || '')); await p.evaluate(() => Arcade.shut());
  // 받은 사람: 공유 주소에서 [이 놀이로 도전하기]
  const b = await device(browser, server.origin, { width: 390, as: 'subject-b' }); await seen(b.p); await b.go('/v51/tree?t=' + sid); await until(b.p, () => TreePage.tree?.play?.byHand === true); await b.p.locator('#treeAgain').click(); await b.p.locator('#arcade #gotGo').waitFor(); assert.match(await box(b.p).innerText(), /친구가 보냈어요[\s\S]*내가 고른 웃음[\s\S]*친구가 직접 고른 장면이에요/); await press(b.p, '시작'); await until(b.p, () => /1 \/ 3/.test(document.getElementById('arcade').shadowRoot?.querySelector('.bar .count')?.textContent)); await press(b.p, '참았다'); await until(b.p, () => /2 \/ 3/.test(document.getElementById('arcade').shadowRoot?.querySelector('.bar .count')?.textContent)); assert.equal(await box(b.p).locator('.sc-line').innerText(), '내 한마디'); await press(b.p, '웃었다!'); await until(b.p, () => location.pathname.endsWith('/result')); assert.equal(await b.p.locator('#treeOutcome').innerText(), '2번째에 웃었다!'); const [friend] = await plays(server, 'subject-b'); assert.deepEqual([friend.sourceKind, friend.sourceShareId, friend.big], ['dare', sid, 1]);
  const g2 = await guest(browser, server.origin); await seen(g2.p); await g2.go('/v51/tree?t=' + sid); await until(g2.p, () => TreePage.tree?.play?.byHand === true); await g2.p.locator('#treeAgain').click(); await press(g2.p, '시작'); await until(g2.p, () => /1 \/ 3/.test(document.getElementById('arcade').shadowRoot?.querySelector('.bar .count')?.textContent)); await press(g2.p, '참았다'); await until(g2.p, () => /2 \/ 3/.test(document.getElementById('arcade').shadowRoot?.querySelector('.bar .count')?.textContent)); await press(g2.p, '웃었다!'); await until(g2.p, () => location.pathname.endsWith('/result')); assert.equal(await g2.p.locator('#treeOutcome').innerText(), '2번째에 웃었다!'); assert.deepEqual(g2.errors, []); await g2.ctx.close();
  await dev.go('/v51/play'); await p.locator('#plays .pkEcho').waitFor(); const row = await p.locator('#plays .pkEcho').innerText(); assert.match(row, /1명이 해 봤어요[\s\S]*내가 고른 웃음[\s\S]*2번째에서 1명이 웃었어요/); assert.equal(/tester_b/.test(row), false);
  assert.deepEqual([dev.errors, b.errors], [[], []]);
});

test('#3180 직접 만들기: 손님은 해 보고, 보내려 하면 로그인한 뒤 만들던 것이 이어지며, 퀴즈는 문제와 보기 둘로 고치고, 네 폭에서 넘치지 않는다', opts, async (t) => {
  const { server, browser } = await start(t), g = await guest(browser, server.origin), { p } = g; await seen(p); await g.go('/v51/door?p=scene-bts'); await press(p, '시작'); await box(p).locator('#alter').click(); await box(p).locator('.rmTile').first().waitFor();
  await box(p).locator('[data-i="0"]').click(); await box(p).locator('[data-q=q]').fill(''); assert.equal(await box(p).locator('#rmSend').isDisabled(), true); assert.match(await box(p).locator('.rmSay').innerText(), /1번째 영상의 문제/); await box(p).locator('[data-q=q]').fill('이 노래 뭐게?'); await box(p).locator('[data-q=right]').fill('맞는 답'); await box(p).locator('[data-q=wrong]').fill('아닌 답');
  for (const [width, height] of [[390, 844], [768, 1024], [1366, 768], [844, 390]]) for (const theme of ['dark', 'light']) {
    await p.setViewportSize({ width, height }); await p.evaluate((v) => { document.documentElement.dataset.theme = v; }, theme); await box(p).locator('[data-i="0"]').click().then(() => box(p).locator('[data-i="0"]').click());
    await settle(p, () => {
      const r = document.getElementById('arcade')?.shadowRoot, d = r?.querySelector('dialog'); if (!d || !d.open || d.getBoundingClientRect().width < 1) return null;
      const out = []; for (const e of [d, ...d.querySelectorAll('button,input')]) { const q = e.getBoundingClientRect(); out.push(q.left, q.top, q.width, q.height); } return out;
    }, null, { label: width + '-' + theme + ' 만들기 판 자리' });
    const tag = width + '-' + theme + '-make'; if (SHOTS) await p.screenshot({ path: SHOTS + '/' + tag + '.png' });
    const bad = await p.evaluate(() => { const d = document.getElementById('arcade').shadowRoot.querySelector('dialog'), b = d.getBoundingClientRect(); return [document.documentElement.scrollWidth > innerWidth, ...[...d.querySelectorAll('button,input')].filter((e) => { const q = e.getBoundingClientRect(); return q.width && ((!e.matches('.exit') && (q.width < 43.5 || q.height < 43.5)) || q.right > b.right + 1 || q.left < b.left - 1); }).map((e) => [e.className, e.id, Math.round(e.getBoundingClientRect().width), Math.round(e.getBoundingClientRect().height)])]; }); assert.deepEqual(bad, [false], tag); assert.ok(await p.evaluate(() => { const s = document.getElementById('arcade').shadowRoot, d = s.querySelector('dialog').getBoundingClientRect(); return [...s.querySelectorAll('.rmGo button')].every((e) => { const r = e.getBoundingClientRect(); return r.bottom <= Math.min(d.bottom, innerHeight) + 0.5; }); }), tag + ' 아래 단추가 창 안에 있다'); assert.deepEqual((await p.evaluate(auditHitOwners, { within: '#arcade' })).small, [], tag + ' 누름 칸');
  }
  await box(p).locator('#rmTry').click(); await until(p, () => /이 노래 뭐게/.test(document.getElementById('arcade').shadowRoot?.querySelector('.sc-line')?.textContent)); await box(p).locator('#alter').click(); await box(p).locator('#rmSend').click(); await p.locator('#askYes').click(); await until(p, () => document.getElementById('join').open || /auth/.test(location.href) || !!Store.nick);
  assert.match(await p.evaluate(() => sessionStorage.getItem('lt72.remake') || ''), /이 노래 뭐게/); await p.goto(server.origin + '/auth/login?next=' + encodeURIComponent('/v51/door?made=1'), { waitUntil: 'load' }); await box(p).locator('.rmTile').first().waitFor(); await box(p).locator('[data-i="0"]').click(); assert.equal(await box(p).locator('[data-q=right]').inputValue(), '맞는 답');
  await box(p).locator('#rmSend').click(); await until(p, () => document.getElementById('share').open && !document.getElementById('share').classList.contains('busy')); await sendLink(p); assert.deepEqual((await plays(server))[0].data.quiz[0], { q: '이 노래 뭐게?', right: '맞는 답', wrong: '아닌 답' });
  const url = await p.evaluate(() => Share.url), sid = /\/t\/([\w-]+)/.exec(url)[1]; await p.keyboard.press('Escape'); await until(p, () => !document.getElementById('share').open);
  // 받은 손님도 문제와 보기 그대로 끝까지 한다
  const q = await guest(browser, server.origin); await seen(q.p); await q.go('/v51/tree?t=' + sid); await until(q.p, () => TreePage.tree?.play?.byHand === true); await q.p.locator('#treeAgain').click(); await press(q.p, '시작'); await until(q.p, () => /1 \/ 8/.test(document.getElementById('arcade').shadowRoot?.querySelector('.bar .count')?.textContent || '')); assert.match(await box(q.p).locator('.sc-line').innerText(), /이 노래 뭐게/); for (let i = 0; i < 8; i += 1) { await box(q.p).locator('.answers button').first().click(); await until(q.p, () => /다음 문제|성적표/.test(document.getElementById('arcade').shadowRoot?.querySelector('.answers button')?.textContent || '')); await box(q.p).locator('.answers button').first().click(); } await until(q.p, () => location.pathname.endsWith('/result')); assert.match(await q.p.locator('#treeOutcome').innerText(), /8개 가운데 \d+개 맞혔어요/); assert.deepEqual(q.errors, []); await q.ctx.close();
  assert.deepEqual(g.errors, []);
});

test('#3180 편 화면: 390·768·1366·844×390, 밝고 어두운 화면에서 누름 칸 44px · 넘침 0 · Escape', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await seen(p);
  const look = async (tag) => { await p.mouse.move(0, 0); await settle(p, () => [document.documentElement.scrollWidth - innerWidth, document.getAnimations().filter((a) => a.constructor.name === 'CSSTransition' && a.playState === 'running').length], null, { label: tag + ' 화면 자리' }); if (SHOTS) await p.screenshot({ path: SHOTS + '/' + tag + '.png' }); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), tag + ' 넘침'); };
  const panel = async (tag) => { await look(tag); const bad = await p.evaluate(() => { const r = document.getElementById('arcade').shadowRoot, d = r.querySelector('dialog'), b = d.getBoundingClientRect(); return [...d.querySelectorAll('button,a')].filter((e) => { const q = e.getBoundingClientRect(); return q.width && !e.closest('.fbKinds') && (q.right > b.right + 1 || q.left < b.left - 1); }).map((e) => [e.className, e.textContent.slice(0, 12), Math.round(e.getBoundingClientRect().width), Math.round(e.getBoundingClientRect().height)]); }); assert.deepEqual([bad, (await p.evaluate(auditHitOwners, { within: '#modal' })).small], [[], []], tag); };
  for (const [width, height] of [[390, 844], [768, 1024], [1366, 768], [844, 390]]) for (const theme of ['dark', 'light']) {
    const tag = width + '-' + theme, set = () => p.evaluate((v) => { document.documentElement.dataset.theme = v; }, theme); await p.setViewportSize({ width, height });
    await p.addInitScript((v) => localStorage.setItem('lt72.theme', v), theme); await dev.go('/v51/door?g=laugh'); await set(); await box(p).locator('.pk').first().waitFor(); await panel(tag + '-lobby'); await p.evaluate(() => Packs51.hello('laugh-bts')); await box(p).locator('.pkHello').waitFor(); await panel(tag + '-hello');
    await press(p, '시작'); await until(p, () => /1 \/ 8/.test(document.getElementById('arcade').shadowRoot?.querySelector('.bar .count')?.textContent)); await look(tag + '-round'); await press(p, '웃었다!'); await ended(p); await set(); await p.locator('#packEnd').scrollIntoViewIfNeeded(); await look(tag + '-end'); const hits = await p.evaluate(auditHitOwners, { within: '#packEnd' }); assert.deepEqual([hits.count > 2, hits.small], [true, []], tag);
    if (theme === 'dark') { await dev.go('/v51/play'); await p.locator('#plays .pkWho').first().waitFor(); await p.evaluate(() => document.querySelector('#plays .plWho').scrollIntoView({ block: 'center' })); await look(tag + '-who'); await p.locator('#plays .pkWho').first().click(); await box(p).locator('.pk').first().waitFor(); await panel(tag + '-group'); await p.keyboard.press('Escape'); await until(p, () => !Arcade.on); }
  }
  assert.deepEqual(dev.errors, []);
});

// ---------- #3213 디자인 11판 답: 직접 만들기 · 퀴즈 결과 ----------
test('#3213 93-5 직접 만들기 [되돌리기]는 아래 단추 위에 있고 누름 칸이 44다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await seen(p);
  await dev.go('/v51/door?p=laugh-bts'); await press(p, '시작'); await box(p).locator('#alter').click(); await box(p).locator('.rmTile').first().waitFor();
  await box(p).locator('[data-i="1"]').click(); await box(p).locator('.rmBar').getByRole('button', { name: '빼기', exact: true }).click(); await box(p).locator('.rmUndo').waitFor();
  for (const [width, height] of [[1366, 900], [768, 1024], [390, 844]]) {
    await p.setViewportSize({ width, height }); await p.waitForTimeout(180);
    const r = await p.evaluate(() => { const root = document.getElementById('arcade').shadowRoot, rect = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; }, undo = rect(root.querySelector('.rmUndo')), back = rect(root.querySelector('#rmBack')), go = rect(root.querySelector('.rmGo')), note = rect(root.querySelector('.rmNote')); return { undo, back, go, note }; });
    assert.ok(r.undo.h >= 43.5, width + ' 알림 높이 44'); assert.ok(r.back.h >= 43.5 && r.back.w >= 43.5, width + ' 되돌리기 누름 칸 44');
    assert.ok(r.undo.b <= r.go.t + 0.5, width + ' 알림말은 아래 단추 위에 있다 ' + JSON.stringify(r)); assert.ok(r.undo.b <= r.note.t + 0.5, width + ' 알림말이 안내 글도 가리지 않는다');
    assert.ok(r.undo.t >= 0 && r.undo.l >= 0 && r.undo.r <= width + 0.5, width + ' 알림말이 화면 안에 있다');
  }
  assert.deepEqual(dev.errors, []);
});

test('#3213 끝난 퀴즈는 맞힌 개수를 몇 개 가운데 몇 개로 알린다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await seen(p);
  await dev.go('/v51/door?p=v-bts'); await press(p, '시작'); await box(p).locator('.sc-film iframe, .bar .count').first().waitFor().catch(() => {});
  for (let i = 0; i < 80 && !(await p.evaluate(() => location.pathname.endsWith('/result'))); i += 1) { await box(p).locator('.answers button').first().click({ timeout: 4000 }).catch(() => {}); await p.waitForTimeout(140); }
  await ended(p); await p.waitForFunction(() => { const r = document.querySelector('#treeShape .endBox')?.shadowRoot; return !!r?.querySelector('.sc-cap')?.textContent.trim(); }, null, { timeout: 12000 });
  const got = await p.evaluate(() => { const play = TreePage.tree.play, turns = (play.turns || []).filter((x) => typeof x.correct === 'boolean'), a = turns.filter((x) => x.correct).length, b = turns.length; return { outcome: document.getElementById('treeOutcome').textContent, cap: document.querySelector('#treeShape .endBox').shadowRoot.querySelector('.sc-cap').textContent.trim(), stored: play.result, expect: b + '개 가운데 ' + a + '개 맞혔어요' }; });
  assert.equal(got.expect, got.outcome, '맞힌 개수를 몇 개 가운데 몇 개로'); assert.equal(got.cap, got.expect, '끝 그림에도 같은 말'); assert.match(got.stored, /^정답 \d+ \/ 8$/);
  assert.deepEqual(dev.errors, []);
});

test('#3376 편 결과 화면: 시각 핀의 누름 칸은 44px 이고 재생기 · 재생 줄과 겹치지 않으며, [원본 보기] 줄은 아래 칸에 덮이지 않는다', opts, async (t) => {
  const { server, browser } = await start(t);
  for (const [width, height] of [[1366, 900], [768, 1024]]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev; await seen(p); await p.setViewportSize({ width, height });
    await dev.go('/v51/door'); await until(p, () => typeof Packs51 === 'object'); await p.evaluate(() => Packs51.start('stop-g21'));      // 유튜브 대역의 영상은 60초라, 핀이 막대 안에 놓이는 편을 쓴다
    await box(p).locator('.sc-film iframe').waitFor(); await until(p, () => window.__yt.players.at(-1).getCurrentTime() > window.__yt.loads.at(-1).start + 0.3);
    await box(p).locator('.answers .main').click(); await press(p, '결과 보기'); await ended(p); await p.locator('#segTrack .hitPin').first().waitFor(); await p.waitForTimeout(1200);
    const pin = await p.evaluate(() => {
      const b = document.querySelector('#segTrack .hitPin'), r = b.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
      return [[-21, 0], [21, 0], [0, -21], [0, 21]].map(([dx, dy]) => { const e = document.elementFromPoint(x + dx, y + dy); return e === b || b.contains(e); });
    });
    assert.deepEqual(pin, [true, true, true, true], width + ': 핀 누름 칸 44');
    const found = await p.evaluate(auditHitOwners, { within: '#treePage' }), mine = (name) => /부터 재생|원본 보기|이어 보기|소리|더 보기|5초|구간 반복/.test(name);
    assert.deepEqual([found.small.filter(mine), found.misses.filter((m) => mine(m.name)).map((m) => m.name), found.overlaps.filter((o) => mine(o.a) || mine(o.b))], [[], [], []], width + ': 덮이거나 겹치는 누름 칸이 없다');
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('#3376 놀이 결과 화면의 [‹ 이전]은 넓은 화면에서 글자가 들어가는 65px 이고 제목·다른 단추와 겹치지 않는다', opts, async (t) => {
  const { server, browser } = await start(t);
  for (const [width, height] of [[1366, 900], [1024, 768], [768, 1024]]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev; await seen(p); await p.setViewportSize({ width, height });
    await dev.go('/v51/door'); await until(p, () => typeof Packs51 === 'object'); await p.evaluate(() => Packs51.start('laugh-bts'));
    await box(p).locator('.sc-film, .answers, .bar .count').first().waitFor({ timeout: 12000 }).catch(() => {});
    for (let i = 0; i < 40 && !(await p.evaluate(() => location.pathname.endsWith('/result'))); i += 1) { await box(p).locator('.answers button').first().click({ timeout: 3000 }).catch(() => {}); await p.waitForTimeout(120); }
    await ended(p); await p.waitForTimeout(300);
    const got = await p.evaluate(() => {
      const b = document.getElementById('treeBack'), bb = b.getBoundingClientRect(), range = document.createRange(); range.selectNodeContents(b); const tr = range.getBoundingClientRect();
      const hits = (a, z) => a.left < z.right - 1 && z.left < a.right - 1 && a.top < z.bottom - 1 && z.top < a.bottom - 1;
      const others = [...document.querySelectorAll('#treeTop > *')].filter((e) => e.getClientRects().length && e !== b).map((e) => [e.id || e.className, e.getBoundingClientRect()]);
      return { text: b.textContent.trim(), w: bb.width, h: bb.height, inside: tr.left >= bb.left - 1 && tr.right <= bb.right + 1 && tr.top >= bb.top - 1 && tr.bottom <= bb.bottom + 1, overlap: others.filter(([, r]) => hits(bb, r)).map(([n]) => n) };
    });
    assert.equal(got.text, '‹ 이전', width + ' 글자'); assert.ok(got.w >= 64.5 && got.h >= 43.5, width + ' 폭 65 · 높이 44: ' + JSON.stringify([got.w, got.h]));
    assert.equal(got.inside, true, width + ' 글자가 단추 안에'); assert.deepEqual(got.overlap, [], width + ' 다른 단추와 겹침 0');
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

// 11판 월드컵: 첫 판의 안내는 편을 고를 때 읽는다. 재생기와 두 선택지는 가리지 않는다.
test('#3376 월드컵 첫 판은 안내 막 없이 바로 고르고, 오른쪽으로 넘어간 뒤에도 다시 비교한다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await guest(browser, server.origin), { p } = dev;
  await p.setViewportSize({ width: 390, height: 640 });
  await dev.go('/v51/door?g=cup');
  await box(p).locator('[data-p=cup-bts]').click();
  assert.equal(await box(p).locator('.pkHello p').innerText(), '둘 중 더 끌리는 쪽을 고르세요. 최근 무대부터 옛날로 가요');
  await press(p, '16강');
  const active = box(p).locator('.rival.on');
  await active.waitFor();
  const pics = box(p).locator('.rival img');
  await until(p, () => [...document.getElementById('arcade').shadowRoot.querySelectorAll('.rival img')].every((img) => img.naturalWidth > 0));
  assert.equal(await pics.count(), 2, '기대값: 두 선택지에 모두 그림이 그려진다');
  const names = await box(p).locator('.rival').allInnerTexts();
  assert.equal(names.length, 2);
  assert.equal(await active.innerText(), names[0]);
  await until(p, () => document.getElementById('arcade').shadowRoot.querySelector('.gtour .gskip') || window.__yt.players.some((x) => !x.destroyed && x.state === 1 && x.getCurrentTime() - x.offset > .6));
  assert.equal(await p.locator('#arcade .gtour .gskip').isVisible(), false, '기대값: 시작 안내가 끝나면 판을 다시 덮지 않는다');
  await p.evaluate(() => window.__yt.players.find((x) => !x.destroyed && x.state === 1)._set(0));
  await box(p).locator('.rival.on[data-pick="1"]').waitFor();
  assert.equal(await active.innerText(), names[1]);
  await press(p, '다시 비교');
  assert.equal(await active.innerText(), names[0]);
  await box(p).locator('.rival').first().click();
  assert.match(await box(p).locator('.count').innerText(), /^16강 2 \/ 8/);
  await box(p).locator('.backTo').click();
  await box(p).locator('[data-p=cup-bts]').waitFor();
  assert.equal(await box(p).locator('.sc-film iframe').count(), 0);
  assert.deepEqual(dev.errors, []);
});

const ownCup = (p, count) => p.evaluate((moments) => {
  Arcade.open('cup', { own: { kind: 'play', name: '내가 고른 무대', skin: 'play', moments, play: { id: 'cup', custom: true } } });
}, ROWS['cup-bts'].slice(0, count));

test('#3376 월드컵에 담은 순간이 없거나 넷보다 적으면 다른 영상이나 결승으로 바꾸지 않는다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await guest(browser, server.origin), { p } = dev;
  await seen(p);
  await dev.go('/v51/play');
  await p.locator('#plays .pkWho').first().waitFor();
  const states = [];
  for (const n of [0, 3]) {
    await ownCup(p, n);
    states.push(await p.evaluate(() => [Arcade.on, document.getElementById('toast').textContent]));
    await p.evaluate(() => Arcade.shut());
  }
  assert.deepEqual(states, [[false, '담은 순간이 없어요'], [false, '순간이 넷은 있어야 해요']], '기대값: 빈 판과 순간이 모자란 판의 안내를 구분한다');
  assert.deepEqual(dev.errors, []);
});

test('#3376 내 영상 열여섯 개로 연 월드컵은 열여섯 자리에서 시작하고 내 영상으로 다시 만들 수 있다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await guest(browser, server.origin), { p } = dev;
  await seen(p);
  await dev.go('/v51/play');
  await p.locator('#plays .pkWho').first().waitFor();
  await ownCup(p, 16);
  await box(p).locator('.rival').first().waitFor();
  assert.equal(await box(p).locator('.sc-bud').count(), 16, '기대값: 직접 고른 뒤 여덟 장면도 빠지지 않는다');
  assert.match(await box(p).locator('.count').innerText(), /^16강 1 \/ 8/);
  assert.equal(await box(p).locator('.stRule').innerText(), '둘 중에 더 끌리는 쪽을 고르세요. 마지막에 한 명만 남아요');
  assert.deepEqual(await box(p).locator('.after button').allInnerTexts(), [...await box(p).locator('.rival').allInnerTexts(), '다시 비교']);
  assert.equal(await box(p).locator('#alter').innerText(), '+ 내 영상으로 만들기');
  await box(p).locator('#alter').click();
  await box(p).locator('.makeWho').waitFor();
  assert.equal(await box(p).locator('.sc-film iframe').count(), 0);
  assert.deepEqual(dev.errors, []);
});

// 순위대로 저장한 장면에서 원래 대진을 찾는다. 자료의 차례와 다르게, 앞의 두 쌍과 좌우를 바꿨다.
test('#3376 친구가 보낸 월드컵은 같은 대진으로 겨루고, 우승 하나 대신 함께 올린 네 자리를 견준다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await guest(browser, server.origin), { p } = dev;
  await seen(p);
  const rows = ROWS['cup-bts'].slice(0, 8), order = [5, 1, 4, 0, 6, 2, 7, 3];
  const wins = [[1, 0, 2, 3], [0, 2], [0]];
  for (const shared of [0, 3]) {
    await dev.go('/v51/play');
    await p.locator('#plays .pkWho').first().waitFor();
    await p.evaluate((incoming) => Arcade.open('cup', { incoming }), {
      name: '방탄소년단 · 취향 월드컵', moments: rows, kind: 'play', skin: 'play', mine: false,
      play: { id: 'cup', pack: 'cup-bts', result: '내 우승 · ' + rows[0].note, data: { order, wins } },
    });
    await press(p, '시작');
    const choices = box(p).locator('.rival');
    await choices.first().waitFor();
    assert.equal(await box(p).locator('.backTo').innerText(), '다른 편');
    assert.equal(await box(p).locator('.count').innerText(), '8강 1 / 4', '기대값: 받은 대진의 차례에 편 자료에서 다시 찾은 해를 덧붙이지 않는다');
    for (let i = 0; i < 4; i++) {
      assert.deepEqual(await choices.allInnerTexts(), order.slice(i * 2, i * 2 + 2).map((j) => rows[j].note), '기대값: 친구와 같은 두 장면을 같은 쪽에 놓는다');
      await choices.nth(i < shared ? 1 : 0).click();
    }
    for (let i = 0; i < 3; i++) await choices.first().click();
    await ended(p);
    const result = await p.evaluate(() => TreePage.tree.play);
    assert.equal(result.result, '친구랑 ' + shared + '개 같음', '기대값: 준결승에 함께 올린 장면 수를 알린다');
    assert.equal(await p.locator('#treeOutcome').textContent(), result.result);
    assert.equal(new Set(result.data.order).size, 8);
    assert.deepEqual(result.data.wins.map((w) => w.length), [4, 2, 1]);
    assert.equal(await p.locator('#packEnd .pkPal:not(.pkDare) span').first().innerText(), shared ? '위로 올린 것 가운데 3개가 친구랑 같아. 취향이 통하네' : '친구랑 하나도 안 겹치네. 그것도 신기하다');
  }
  assert.deepEqual(await plays(server), []);
  assert.deepEqual(dev.errors, []);
});

// 그림보다 큰 누름 칸도 있다. 그림 자체가 아니라 양쪽 끝까지 실제로 같은 단추가 눌리는지 본다.
function cupHits() {
  const root = document.getElementById('arcade').shadowRoot;
  const hit = (el, x, y) => el.contains(root.elementFromPoint(x, y));
  const buttons = root.querySelectorAll('.k-cup .sc-bud:not(.rest):not([hidden]),.rival,.cupAgain,.backTo,#alter,#sound,.more9');
  return [...buttons].map((el) => {
    const r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
    const run = (dx, dy) => {
      let length = 0;
      for (const dir of [-1, 1]) {
        for (let i = .5; i < 44 && hit(el, x + dir * dx * i, y + dir * dy * i); i++) length++;
      }
      return length;
    };
    return [el.id || el.className, run(1, 0), run(0, 1)];
  });
}

test('#3376 월드컵의 두 선택지와 대진표의 두 얼굴, 아래 도구를 44px로 누르고 영상은 가리지 않는다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await guest(browser, server.origin), { p } = dev;
  await seen(p);
  const small = [];
  for (const [width, height, size] of [[390, 640, 16], [390, 640, 8], [768, 1024, 16]]) {
    await p.setViewportSize({ width, height });
    await dev.go('/v51/door?p=cup-bts');
    await press(p, size + '강');
    const film = box(p).locator('.sc-film iframe');
    await film.waitFor();
    const area = await film.evaluate((el) => {
      const r = el.getBoundingClientRect(), root = el.getRootNode();
      return [r.width, r.height, [r.left + 2, r.left + r.width / 2, r.right - 2].every((x) =>
        [r.top + 2, r.top + r.height / 2, r.bottom - 2].every((y) => root.elementFromPoint(x, y) === el))];
    });
    assert.ok(area[0] >= 200 && area[1] >= 200 && area[2], '기대값: 공식 재생기 200×200 이상, 가림 없음');
    const hits = await p.evaluate(cupHits);
    assert.equal(hits.filter(([name]) => name.includes('sc-bud')).length, 2);
    assert.equal(hits.filter(([name]) => name.includes('rival')).length, 2);
    small.push(...hits.filter(([, w, h]) => w < 44 || h < 44).map((b) => [width, size, ...b]));
    await box(p).locator('.sc-bud:not(.rest):visible').first().click();
    assert.match(await box(p).locator('.count').innerText(), /강 2 \//);
  }
  assert.deepEqual(small, [], '기대값: 월드컵의 누름 칸 가로·세로 44px 이상');
  assert.deepEqual(dev.errors, []);
});

async function checkCupTiles(tiles) {
  const separate = await tiles.evaluateAll((list) => {
    const boxes = list.map((el) => el.getBoundingClientRect());
    return boxes.every((a, i) => boxes.slice(i + 1).every((b) =>
      a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top));
  });
  assert.ok(separate, '기대값: 올라간 두 얼굴과 아래에 남은 얼굴들이 서로 겹치지 않는다');
}

// [다시 비교]가 들어가기 전의 높이로 대진표를 그리면 짧은 화면에서 결승의 두 얼굴이 잘린다.
test('#3376 짧은 월드컵은 16강부터 결승까지 두 얼굴이 판 안에 있고 44px씩 눌린다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await guest(browser, server.origin), { p } = dev;
  await seen(p);
  await p.setViewportSize({ width: 390, height: 640 });
  await dev.go('/v51/door?p=cup-bts');
  await press(p, '16강');
  const small = [];
  for (let left = 15; left; left--) {
    const two = box(p).locator('.sc-bud:not(.rest):visible');
    await two.nth(1).waitFor();
    const tiles = box(p).locator('.k-cup .sc-bud:visible');
    await tiles.evaluateAll((list) => Promise.all(list.flatMap((el) => el.getAnimations().map((a) => a.finished))));
    const hits = (await p.evaluate(cupHits)).filter(([name]) => name.includes('sc-bud'));
    assert.equal(hits.length, 2);
    assert.equal(await tiles.count(), 16);
    await checkCupTiles(tiles);
    const inside = await two.evaluateAll((list) => list.every((el) => {
      const host = el.closest('.host').getBoundingClientRect(), rect = el.getBoundingClientRect();
      return rect.top >= host.top && rect.bottom <= host.bottom && rect.left >= host.left && rect.right <= host.right;
    }));
    if (!inside || hits.some(([, w, h]) => w < 44 || h < 44)) small.push([left, inside, hits]);
    await box(p).locator('.rival').first().click();
  }
  await ended(p);
  assert.deepEqual(small, [], '기대값: 네 단계 모두 잘림 없이 두 얼굴을 따로 누를 수 있다');
  assert.deepEqual(dev.errors, []);
});

test('#3376 겹친 시각: 같은 영상에서 시작이 같아도 끝이 다른 두 장면은 친구가 보낸 대진 그대로 겨룬다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await guest(browser, server.origin), { p } = dev;
  await seen(p);
  await dev.go('/v51/play');
  await p.locator('#plays .pkWho').first().waitFor();
  await p.setViewportSize({ width: 390, height: 640 });
  const notes = ['처음 웃던 장면', '무대 끝 인사', '눈이 마주친 순간', '후렴 첫 소절'];
  const rows = ROWS['cup-bts'].slice(0, 4).map((m, i) => ({ ...m, note: notes[i], videoTitle: notes[i] }));
  rows[1] = { ...rows[1], id: rows[0].id, start: rows[0].start, end: rows[0].end + 2 };
  await p.evaluate((incoming) => Arcade.open('cup', { incoming }), {
    name: '네 장면', moments: rows, kind: 'play', skin: 'play', mine: false,
    play: { id: 'cup', custom: true, result: '내 이상형 · ' + notes[0], data: { order: [2, 0, 3, 1], wins: [[0, 1], [0]] } },
  });
  const choices = box(p).locator('.rival'), pairs = [];
  await choices.first().waitFor();
  for (let i = 0; i < 2; i++) {
    const hits = (await p.evaluate(cupHits)).filter(([name]) => name.includes('sc-bud'));
    assert.equal(hits.length, 2);
    assert.deepEqual(hits.filter(([, w, h]) => w < 44 || h < 44), [], '기대값: 4강에서 시작해도 두 장면을 각각 44px 이상 누른다');
    pairs.push(await choices.allInnerTexts());
    await choices.first().click();
  }
  await choices.first().click();
  await until(p, () => location.pathname.endsWith('/result') && !Arcade.on && !!TreePage.tree?.play);
  const result = await p.evaluate(() => TreePage.tree.play);
  assert.equal(result.result, '우리 이상형 0개 겹침', '기대값: 4강에서 시작하면 결승에 함께 올린 장면을 센다');
  assert.equal(await p.locator('#treeOutcome').textContent(), result.result);
  assert.deepEqual(pairs, [[notes[2], notes[0]], [notes[3], notes[1]]]);
  assert.deepEqual(result.data.order, [0, 2, 1, 3]);
  assert.deepEqual(result.data.wins, [[0, 1], [0]]);
  assert.deepEqual(dev.errors, []);
});

test('#3376 세로 영상으로 겨룰 때 대진표와 두 누름 칸이 재생기를 덮지 않는다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await guest(browser, server.origin), { p } = dev;
  await seen(p);
  // 768에서는 두 제목의 길이에 따라 다시 비교 단추가 다음 줄로 내려가면서 판의 방향이 바뀐다.
  const cases = [
    [390, 640, 4], [390, 640, 8], [390, 640, 16], [390, 844, 16],
    [768, 1024, 16, [0, 1], '아래'], [768, 1024, 16, [7, 8], '오른쪽'],
  ];
  for (const [width, height, size, pair, side = '아래'] of cases) {
    await p.setViewportSize({ width, height });
    await dev.go('/v51/play');
    await p.locator('#plays .pkWho').first().waitFor();
    const moments = ROWS['cup-bts'].slice(0, size).map((m) => ({ ...m, vertical: true }));
    const data = pair ? { order: [...pair, ...moments.map((_, i) => i).filter((i) => !pair.includes(i))] } : null;
    const tree = { kind: 'play', name: '세로로 본 무대', skin: 'play', moments, play: { id: 'cup', custom: true, data } };
    await p.evaluate((options) => Arcade.open('cup', options), pair ? { incoming: tree } : { own: tree });
    const film = box(p).locator('.sc-film iframe');
    await film.waitFor();
    if (pair) assert.deepEqual(await box(p).locator('.rival').allInnerTexts(), pair.map((i) => moments[i].note));
    const tiles = box(p).locator('.k-cup .sc-bud:visible');
    await tiles.evaluateAll((list) => Promise.all(list.flatMap((el) => el.getAnimations().map((a) => a.finished))));
    assert.equal(await tiles.count(), size);
    await checkCupTiles(tiles);
    const hits = (await p.evaluate(cupHits)).filter(([name]) => name.includes('sc-bud'));
    assert.equal(hits.length, 2);
    assert.deepEqual(hits.filter(([, w, h]) => w < 44 || h < 44), [], '기대값: 세로 영상의 두 장면을 따로 누른다');
    const clear = await film.evaluate((el, side) => {
      const r = el.getBoundingClientRect(), root = el.getRootNode();
      const visible = [r.left + 2, r.left + r.width / 2, r.right - 2].every((x) =>
        [r.top + 2, r.top + r.height / 2, r.bottom - 2].every((y) => root.elementFromPoint(x, y) === el));
      return r.width >= 200 && r.height >= 200 && visible && [...root.querySelectorAll('.k-cup .sc-bud')].every((tile) => {
        const rect = tile.getBoundingClientRect();
        return side === '아래' ? rect.top >= r.bottom : rect.left >= r.right;
      });
    }, side);
    assert.ok(clear, '기대값: 세로 재생기는 200×200 이상이고 대진표가 덮지 않는다');
  }
  assert.deepEqual(dev.errors, []);
});

test('#3376 두 자리로 끝난 예전 월드컵만 결승을 다시 열고, 새 판이나 잘못된 기록은 열지 않는다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await guest(browser, server.origin), { p } = dev;
  await seen(p);
  await dev.go('/v51/play');
  await p.locator('#plays .pkWho').first().waitFor();
  const moments = ROWS['cup-bts'].slice(0, 3).map((m, i) => ({ ...m, note: '장면 ' + i }));
  const play = { id: 'cup', version: 1, custom: true, made: true, result: '내 이상형 · 장면 0' };
  const data = { order: [1, 0], wins: [[0]] };
  const tree = { name: '예전 결승', kind: 'play', skin: 'play', moments, play: { ...play, data } };
  for (const own of [
    { ...tree, moments: moments.slice(0, 2), play },
    { ...tree, play: { ...play, data: { ...data, order: [1, 1] } } },
    { ...tree, play: { ...play, data: { ...data, wins: [[2]] } } },
    { ...tree, moments: [{ ...moments[0], out: true }, ...moments.slice(1)] },
  ]) {
    const state = await p.evaluate((own) => {
      Arcade.open('cup', { own });
      return [Arcade.on, document.getElementById('toast').textContent];
    }, own);
    assert.deepEqual(state, [false, '순간이 넷은 있어야 해요'], '기대값: 불완전한 기록을 결승으로 바꾸지 않는다');
  }
  await p.evaluate((tree) => Arcade.again(tree), tree);
  const choices = box(p).locator('.rival');
  assert.equal(await p.evaluate(() => Arcade.on), true, '기대값: 예전 두 자리 결승은 다시 할 수 있다');
  assert.equal(await box(p).locator('.count').innerText(), '결승');
  assert.deepEqual((await choices.allInnerTexts()).sort(), ['장면 0', '장면 1']);
  await p.evaluate(() => Arcade.shut());
  await p.evaluate((tree) => Arcade.dare(tree), { ...tree, moments: moments.slice(0, 2), mine: false });
  assert.deepEqual(await choices.allInnerTexts(), ['장면 1', '장면 0'], '기대값: 받은 결승은 두 자리의 차례를 지킨다');
  await choices.first().click();
  await until(p, () => location.pathname.endsWith('/result') && !Arcade.on && !!TreePage.tree?.play);
  const result = await p.evaluate(() => TreePage.tree.play);
  assert.equal(result.result, '내 이상형 · 장면 1');
  assert.deepEqual(result.data.wins, [[0]]);
  assert.deepEqual(dev.errors, []);
});

test('#3376 받은 편의 일부 장면을 찾지 못하면 월드컵을 시작하지 않고 다른 편을 고르거나 닫을 수 있다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await guest(browser, server.origin), { p } = dev;
  await seen(p);
  await dev.go('/v51/play');
  await p.locator('#plays .pkWho').first().waitFor();
  const rows = ROWS['cup-bts'].slice(0, 8), order = [5, 1, 4, 0, 6, 2, 7, 3];
  const other = box(p).locator('[data-p=cup-skz]'), close = box(p).getByRole('button', { name: '닫기', exact: true });
  for (const found of [2, 4, 0, 8]) {
    const moments = rows.map((m, i) => i < found ? m : { ...m, id: 'oldScene00' + i });
    await p.evaluate((incoming) => Arcade.open('cup', { incoming }), {
      key: 'cup-' + found, name: '방탄소년단 · 취향 월드컵', moments, kind: 'play', skin: 'play', mine: false,
      play: { id: 'cup', pack: 'cup-bts', result: '내 우승 · ' + rows[0].note, data: { order, wins: [[1, 0, 2, 3], [0, 2], [0]] } },
    });
    await press(p, '시작');
    await box(p).locator('#gotGo').waitFor({ state: 'detached', timeout: 5000 });
    const pair = await box(p).locator('.rival:visible').allInnerTexts();
    if (found === 8) {
      assert.deepEqual(pair, [rows[5].note, rows[1].note], '기대값: 여덟 장면을 모두 찾으면 받은 첫 대진을 연다');
    } else {
      assert.deepEqual({ 닫기: await close.isVisible(), 다른편: await other.isVisible(), 대진: pair },
        { 닫기: true, 다른편: true, 대진: [] }, `기대값: 여덟 장 중 ${found}장만 찾으면 편 고르기로 돌아간다`);
      if (found === 4) {
        await other.click();
        assert.deepEqual(await box(p).locator('.answers button:visible').allInnerTexts(), ['8강', '16강'], '기대값: 다른 편의 대진 크기를 고를 수 있다');
      }
    }
    await close.click();
    await p.locator('#arcade dialog').waitFor({ state: 'hidden', timeout: 5000 });
  }
});
