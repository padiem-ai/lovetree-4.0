// #3180 5.1 놀이의 편: 편 고르기 · 주소 · 손님 · 막힌 영상 · 한 장면 퀴즈 · 끝 화면 · 공유 · 순위. 서버 규칙은 실제 코드와 메모리 저장소가 답하고, 유튜브는 대역이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, device, auditHitOwners, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';
import { PACKS } from '../public/v51/limone/packs-index.mjs';
import { ROWS } from '../public/v51/limone/packs-data.mjs';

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
const box = (p) => p.locator('#arcade #panel'), press = (p, name) => box(p).getByRole('button', { name, exact: true }).click();
// 놀이별 첫 안내가 단추를 가리지 않게, 이미 본 사람으로 둔다.
const seen = (p) => p.addInitScript(() => { for (const g of ['laugh', 'cup', 'v', 'yeo', 'stop', 'first', 'past', 'binge']) localStorage.setItem('lt72.how.tpl.' + g, '1'); });
const ended = (p) => until(p, () => location.pathname.endsWith('/result') && !Arcade.on && !!document.getElementById('packEnd'));
const plays = async (server, id = 'subject-a') => (await server.playRepo.list({ productId: 'lovetree', subjectId: id }));

test('#3180 편 고르기: 놀이를 누르면 편부터, 갈래를 거르고, 장면 자료는 그때 받으며, 끝까지 하면 편 이름으로 기록되고 다음 놀이가 나온다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, asked = []; await seen(p);
  p.on('request', (r) => { if (/packs-data/.test(r.url())) asked.push(r.url()); });
  await dev.go('/v51/'); await until(p, () => typeof Packs51 === 'object'); await dev.go('/v51/door'); await until(p, () => !!document.getElementById('door').shadowRoot?.querySelector('.plWho .pkWho')); assert.equal(await p.locator('#door .pkWho').count(), 14); assert.deepEqual(asked, [], '메뉴까지는 장면 자료를 받지 않는다');
  await p.locator('#door .pboxes [data-box=laugh]').click(); await box(p).locator('.pk').first().waitFor(); assert.equal(await box(p).locator('.pk[data-p]').count(), 23);
  await box(p).locator('[data-kind=one]').click(); assert.equal(await box(p).locator('.pk[data-p]').count(), 7); assert.equal(await box(p).locator('[data-kind=one]').getAttribute('aria-pressed'), 'true'); assert.equal(await p.evaluate(() => document.getElementById('arcade').shadowRoot?.activeElement?.dataset.kind), 'one');
  await box(p).locator('[data-p=laugh-jk]').click(); await until(p, () => /정국/.test(document.getElementById('arcade').shadowRoot?.querySelector('#dialogTitle')?.textContent)); await press(p, '시작'); await until(p, () => /1 \/ 8/.test(document.getElementById('arcade').shadowRoot?.querySelector('.roundMeta')?.textContent)); assert.equal(asked.length, 1);
  assert.equal(await box(p).locator('.after h3').innerText(), ROWS['laugh-jk'][0].note); await press(p, '참았다'); await until(p, () => /2 \/ 8/.test(document.getElementById('arcade').shadowRoot?.querySelector('.roundMeta')?.textContent)); await press(p, '웃었다!'); await ended(p);
  const [row] = await plays(server); assert.deepEqual([row.game, row.big, row.data.rows], ['laugh-jk', 1, [0, 1, 2, 3, 4, 5, 6, 7]]);
  assert.equal(await p.locator('#treeName').innerText(), '정국 · 어디까지 버텨?'); assert.match(await p.locator('#packEnd .pkPal').innerText(), /팡이[\s\S]*솔직해서|팡이[\s\S]*버텼어/); assert.equal(await p.locator('#packEnd .pkTold').isVisible(), false, '다른 사람 결과는 다섯 명이 안 되면 없다');
  // 공유: 결과 그림과 편 주소
  await p.locator('#treeSend').click(); await until(p, () => !document.getElementById('share').classList.contains('busy') && !!document.getElementById('sharePic').src); assert.equal(await p.evaluate(() => Share.url), server.origin + '/v51/door?p=laugh-jk'); assert.match(await p.locator('#shareText').inputValue(), /2번째에서 웃었어/); await p.keyboard.press('Escape');
  // 심어도 편이 남고, 다시 하기는 같은 편이다
  await p.locator('#treePlant').click(); await p.waitForSelector('#plantActs button'); const key = (await plays(server))[0].treeId; assert.ok(key); await dev.go('/v51/tree?t=' + key); await until(p, () => TreePage.tree?.play?.pack === 'laugh-jk' && !!document.getElementById('packEnd'));
  await p.locator('#treeAgain').click(); await until(p, () => /정국/.test(document.getElementById('arcade').shadowRoot?.querySelector('#dialogTitle')?.textContent) && /1 \/ 8/.test(document.getElementById('arcade').shadowRoot?.querySelector('.roundMeta')?.textContent)); assert.deepEqual(dev.errors, []);
});

test('#3180 주소: ?p= ?g= ?who= 를 손님도 열고, 월드컵을 끝까지 하며, 전부터 있던 ?play= 는 그 놀이를 바로 연다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await guest(browser, server.origin), { p } = dev; await seen(p);
  await dev.go('/v51/door?who=bts'); await box(p).locator('.pk').first().waitFor(); assert.match(await box(p).locator('h2').innerText(), /방탄소년단/); assert.ok(await box(p).locator('.pk[data-p]').count() > 9);
  await dev.go('/v51/door?g=cup'); await box(p).locator('.pk').first().waitFor(); assert.equal(await box(p).locator('.pk[data-p]').count(), PACKS.filter((x) => x.g === 'cup').length);
  await dev.go('/v51/door?play=laugh'); await until(p, () => /1 \/ /.test(document.getElementById('arcade').shadowRoot?.querySelector('.roundMeta')?.textContent)); assert.equal(await box(p).locator('.pkBy').count(), 0);
  await dev.go('/v51/door?p=nope'); await until(p, () => /찾을 수 없|없어요/.test(document.getElementById('toast').textContent)); assert.equal(await p.evaluate(() => Arcade.on), false);
  await dev.go('/v51/door?p=cup-bts'); await press(p, '8강'); for (let i = 0; i < 7; i += 1) await box(p).locator('[data-pick]').first().click(); await ended(p);
  assert.match(await p.locator('#treeOutcome').innerText(), /^내 우승 · /); assert.equal(await p.evaluate(() => TreePage.tree.moments.length), 8); assert.deepEqual(await plays(server), [], '손님의 판은 서버에 남기지 않는다');
  const next = p.locator('#packEnd .pkNext').first(), id = await next.getAttribute('data-p'); await next.click(); await until(p, () => !!document.getElementById('arcade').shadowRoot?.querySelector('.pkHello')); assert.equal(id, 'laugh-bts', '같은 사람의 다른 놀이부터'); assert.deepEqual(dev.errors, []);
});

test('#3180 막힌 영상: 알리고 다음 장면으로, 모두 막히면 다음 편으로 가고, 퀴즈는 막힌 문제를 세지 않는다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await seen(p); const step = () => p.evaluate(() => document.getElementById('arcade').shadowRoot?.querySelector('.roundMeta')?.textContent || '');
  await dev.go('/v51/door?p=laugh-bts'); await p.evaluate((id) => { window.__yt.fail = [id]; }, ROWS['laugh-bts'][0].id); await press(p, '시작'); await box(p).locator('.pkMissed').waitFor(); await until(p, () => /2 \/ 8/.test(document.getElementById('arcade').shadowRoot?.querySelector('.roundMeta')?.textContent)); await press(p, '웃었다!'); await ended(p); assert.equal((await plays(server))[0].big, 1);
  await dev.go('/v51/door?p=first-bts'); await p.evaluate((id) => { window.__yt.fail = [id]; }, ROWS['first-bts'][0].id); await press(p, '시작'); await until(p, () => /스트레이 키즈/.test(document.getElementById('arcade').shadowRoot?.querySelector('.pkBy')?.textContent)); assert.match(await step(), /1 \/ 1/);
  await dev.go('/v51/door?p=first-bts'); await p.evaluate(() => { window.__yt.fail = '*'; }); await press(p, '시작'); await box(p).locator('.pk').first().waitFor({ timeout: 20000 }); assert.match(await p.locator('#toast').innerText(), /다른 편을 골라/);
  await dev.go('/v51/door?p=v-bts'); await p.evaluate(() => { window.__yt.fail = '*'; }); await press(p, '시작'); await until(p, () => /2 \/ 8/.test(document.getElementById('arcade').shadowRoot?.querySelector('.roundMeta')?.textContent)); await p.evaluate(() => { window.__yt.fail = null; });
  for (let i = 0; i < 40 && !(await p.evaluate(() => location.pathname.endsWith('/result'))); i += 1) { await box(p).locator('.answers button').first().click({ timeout: 4000 }).catch(() => {}); await p.waitForTimeout(150); }
  await ended(p); const [row] = await plays(server); assert.equal(row.game, 'v-bts'); assert.ok(row.turns.length < 8 && row.turns.length >= 5, String(row.turns.length)); assert.ok(row.result.endsWith('/ ' + row.turns.length), row.result); assert.deepEqual(dev.errors, []);
});

test('#3180 한 장면 퀴즈: 답하기 전에는 그 장면의 그림만 있고 재생기가 없으며, 고르면 그 자리부터 나온다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 390 }), { p } = dev; await seen(p); await dev.go('/v51/door?p=scene-atz'); await press(p, '시작'); await box(p).locator('.pkShot img').waitFor();
  assert.match(await box(p).locator('.pkShot img').getAttribute('src'), /\/hq[123]\.jpg$/); assert.equal(await box(p).locator('.film').isVisible(), false); assert.equal(await box(p).locator('iframe').count(), 0); const q = await p.evaluate(() => [...document.getElementById('arcade').shadowRoot?.querySelectorAll('.answers button')].map((b) => b.textContent)); assert.equal(q.length, 4);
  await box(p).locator('.answers button').first().click(); await box(p).locator('.film').waitFor(); assert.equal(await box(p).locator('.pkShot').count(), 0); const at = await p.evaluate(() => { const l = window.__yt.players.filter((x) => !x.destroyed).at(-1); return [l.video, l.opts?.playerVars?.start]; }); assert.ok(ROWS['scene-atz'].some((m) => m.id === at[0]), String(at)); assert.deepEqual(dev.errors, []);
});

test('#3180 다른 사람들과 순위: 진짜 다섯 명부터 끝 화면과 [놀이] 칸에 나오고, 넷이면 없다', opts, async (t) => {
  const { server, browser } = await start(t, { roles: { 'subject-t': 'tester' } }), post = async (id, big) => { for (const [path, body] of [['/api/v5/plays', { clientKey: 'pk-' + id, game: 'laugh-bts', result: '결과', big, data: { rows: [0, 1, 2, 3, 4, 5, 6, 7] } }], ['/api/v5/play-counts', { game: 'laugh-bts' }]]) { const r = await fetch(server.origin + path, { method: 'POST', headers: { cookie: 'lt5test=' + id, origin: server.origin, 'content-type': 'application/json' }, body: JSON.stringify(body) }); assert.ok(r.status < 300, path + ' ' + r.status + ' ' + await r.text()); } };
  for (const id of ['subject-t', 'subject-c', 'subject-d', 'subject-e']) await post(id, 3);
  const get = async (q) => (await fetch(server.origin + '/api/v5/play-counts?' + q)).json(); assert.deepEqual([await get('packs=1'), await get('pack=laugh-bts')], [{ packs: [] }, { pack: 'laugh-bts', result: null }]);
  const one = await device(browser, server.origin, { width: 1366 }); await one.go('/v51/rank'); await one.p.locator('.rkTabs [data-k=plays]').click(); await one.p.locator('.rkNone').waitFor(); assert.match(await one.p.locator('.rkNone').innerText(), /다섯 명이 넘게/);
  await one.ctx.close(); const more = await start(t); for (const id of ['subject-c', 'subject-d', 'subject-e', 'subject-f']) { const r = await fetch(more.server.origin + '/api/v5/plays', { method: 'POST', headers: { cookie: 'lt5test=' + id, origin: more.server.origin, 'content-type': 'application/json' }, body: JSON.stringify({ clientKey: 'pk-' + id, game: 'laugh-bts', result: '결과', big: 3, data: { rows: [0, 1, 2, 3, 4, 5, 6, 7] } }) }); assert.equal(r.status, 201); await fetch(more.server.origin + '/api/v5/play-counts', { method: 'POST', headers: { cookie: 'lt5test=' + id, origin: more.server.origin, 'content-type': 'application/json' }, body: JSON.stringify({ game: 'laugh-bts' }) }); }
  const dev = await device(more.browser, more.server.origin, { width: 1366 }), { p } = dev; await seen(p); await dev.go('/v51/door?p=laugh-bts'); await press(p, '시작'); await press(p, '웃었다!'); await ended(p); await until(p, () => !document.querySelector('#packEnd .pkTold').hidden); assert.equal(await p.locator('#packEnd .pkTold').innerText(), '5명 가운데 0%가 끝까지 버텼어요. 가장 많이 웃은 곳은 4번째예요.');
  await dev.go('/v51/rank'); await p.locator('.rkTabs [data-k=plays]').click(); await p.locator('.rkTopOne').waitFor(); assert.match(await p.locator('.rkTopOne').innerText(), /방탄소년단 · 어디까지 버텨\?[\s\S]*5명이 해 봤어요/); await p.locator('.rkTopOne').click(); await until(p, () => !!document.getElementById('arcade').shadowRoot?.querySelector('.pkHello')); assert.deepEqual([one.errors, dev.errors], [[], []]);
});

test('#3180 직접 만들기: 장면을 빼고 자르고 옮기고 되돌리며, 보내면 새 놀이가 되고, 받은 사람이 하면 보낸 사람의 놀이 메뉴에 수가 나온다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await seen(p); const say = () => box(p).locator('.rmSay').innerText(), tiles = () => box(p).locator('.rmTile[data-i] b').allInnerTexts(), act = (name) => box(p).locator('.rmBar').getByRole('button', { name, exact: true }).click(), rows = ROWS['laugh-bts'];
  await dev.go('/v51/door?p=laugh-bts'); await press(p, '시작'); await box(p).locator('.pkMake').click(); await box(p).locator('.rmTile').first().waitFor(); assert.equal((await tiles()).length, 8); assert.match(await say(), /이대로 네 놀이가 돼/);
  await box(p).locator('[data-i="1"]').click(); await act('빼기'); assert.equal((await tiles()).length, 7); await box(p).locator('#rmBack').click(); assert.deepEqual(await tiles(), rows.map((m) => m.note)); assert.equal(await box(p).locator('#rmBack').isDisabled(), true);
  await box(p).locator('[data-i="0"]').click(); await act('뒤로'); assert.equal((await tiles())[1], rows[0].note); await act('자르기'); await box(p).locator('[data-c=start][data-d="5"]').click(); await box(p).locator('[data-c=play]').click(); await box(p).locator('.rmFilm iframe').waitFor(); await act('이대로 자르기'); assert.match(await say(), /2번째만 4:13 ~ 4:22/); await box(p).locator('[data-note]').fill('내 한마디'); assert.equal((await tiles())[1], '내 한마디');
  for (let i = 0; i < 6; i += 1) { await box(p).locator('.rmTile[data-i]').last().click(); await act('빼기'); } assert.equal(await box(p).locator('#rmSend').isDisabled(), true); assert.match(await say(), /1개 더 넣어 줘/); await box(p).locator('#rmBack').click(); await box(p).locator('#rmName').fill('내가 고른 웃음');
  // 해 보기 → 끝 화면이 아니라 만든 놀이의 판이고, 다시 직접 만들기로 돌아오면 그대로다
  await box(p).locator('#rmTry').click(); await until(p, () => /1 \/ 3/.test(document.getElementById('arcade').shadowRoot?.querySelector('.roundMeta')?.textContent)); assert.match(await box(p).locator('.pkBy').innerText(), /직접 만든 놀이/); await box(p).locator('.pkMake').click(); await box(p).locator('.rmTile').first().waitFor(); assert.equal((await tiles()).length, 3);
  await box(p).locator('#rmSend').click(); await until(p, () => location.pathname.endsWith('/tree') && document.getElementById('share').open && !document.getElementById('share').classList.contains('busy') && /\/t\//.test(Share.url)); const url = await p.evaluate(() => Share.url), sid = /\/t\/([\w-]+)/.exec(url)[1];
  const [made] = await plays(server); assert.deepEqual([made.game, made.sourceKind, made.visibility, made.custom], ['laugh', 'made', 'link', true]); const saved = (await server.workspace('subject-a')).doc.trees.at(-1); assert.deepEqual([saved.title, saved.moments.length, saved.moments[1].note], ['내가 고른 웃음', 3, '내 한마디']); assert.equal((await plays(server)).length, 1);
  // 받은 사람: 공유 주소에서 [이 놀이로 도전하기]
  const b = await device(browser, server.origin, { width: 390, as: 'subject-b' }); await seen(b.p); await b.go('/v51/tree?t=' + sid); await until(b.p, () => TreePage.tree?.play?.byHand === true); await b.p.locator('#treeAgain').click(); await until(b.p, () => /1 \/ 3/.test(document.getElementById('arcade').shadowRoot?.querySelector('.roundMeta')?.textContent)); await press(b.p, '참았다'); await until(b.p, () => /2 \/ 3/.test(document.getElementById('arcade').shadowRoot?.querySelector('.roundMeta')?.textContent)); assert.equal(await box(b.p).locator('.after h3').innerText(), '내 한마디'); await press(b.p, '웃었다!'); await until(b.p, () => location.pathname.endsWith('/result')); assert.equal(await b.p.locator('#treeOutcome').innerText(), '2번째에 웃었다!'); const [friend] = await plays(server, 'subject-b'); assert.deepEqual([friend.sourceKind, friend.sourceShareId, friend.big], ['dare', sid, 1]);
  await dev.go('/v51/door'); await until(p, () => !!document.getElementById('door').shadowRoot?.querySelector('.plEcho .pkEcho')); const row = await p.locator('#door .pkEcho').innerText(); assert.match(row, /1명이 해 봤어요[\s\S]*내가 고른 웃음[\s\S]*2번째에서 1명이 웃었어요/); assert.equal(/tester_b/.test(row), false); assert.deepEqual([dev.errors, b.errors], [[], []]);
});

test('#3180 직접 만들기: 손님은 해 보고, 보내려 하면 로그인한 뒤 만들던 것이 이어지며, 퀴즈는 문제와 보기 둘로 고치고, 네 폭에서 넘치지 않는다', opts, async (t) => {
  const { server, browser } = await start(t), g = await guest(browser, server.origin), { p } = g; await seen(p); await g.go('/v51/door?p=scene-bts'); await press(p, '시작'); await box(p).locator('.pkMake').click(); await box(p).locator('.rmTile').first().waitFor();
  await box(p).locator('[data-i="0"]').click(); await box(p).locator('[data-q=q]').fill(''); assert.equal(await box(p).locator('#rmSend').isDisabled(), true); assert.match(await box(p).locator('.rmSay').innerText(), /1번째 영상의 문제/); await box(p).locator('[data-q=q]').fill('이 노래 뭐게?'); await box(p).locator('[data-q=right]').fill('맞는 답'); await box(p).locator('[data-q=wrong]').fill('아닌 답');
  for (const [width, height] of [[390, 844], [768, 1024], [1366, 768], [844, 390]]) for (const theme of ['dark', 'light']) for (const cut of [false, true]) {
    await p.setViewportSize({ width, height }); await p.evaluate((v) => { document.documentElement.dataset.theme = v; }, theme); if (cut) await box(p).locator('.rmBar').getByRole('button', { name: '자르기', exact: true }).click(); else await box(p).locator('[data-i="0"]').click().then(() => box(p).locator('[data-i="0"]').click());
    await p.waitForTimeout(100); const tag = width + '-' + theme + (cut ? '-cut' : '-make'); if (SHOTS) await p.screenshot({ path: SHOTS + '/' + tag + '.png' });
    const bad = await p.evaluate(() => { const d = document.getElementById('arcade').shadowRoot.querySelector('dialog'), b = d.getBoundingClientRect(); return [document.documentElement.scrollWidth > innerWidth, ...[...d.querySelectorAll('button,input')].filter((e) => { const q = e.getBoundingClientRect(); return q.width && (q.width < 43.5 || q.height < 43.5 || q.right > b.right + 1 || q.left < b.left - 1); }).map((e) => [e.className, e.id, Math.round(e.getBoundingClientRect().width), Math.round(e.getBoundingClientRect().height)])]; }); assert.deepEqual(bad, [false], tag); if (cut) await box(p).locator('[data-c=no]').click();
  }
  await box(p).locator('#rmTry').click(); await until(p, () => /이 노래 뭐게/.test(document.getElementById('arcade').shadowRoot?.querySelector('.after h3')?.textContent)); await box(p).locator('.pkMake').click(); await box(p).locator('#rmSend').click(); await p.locator('#askYes').click(); await until(p, () => document.getElementById('join').open || /auth/.test(location.href) || !!Store.nick);
  assert.match(await p.evaluate(() => sessionStorage.getItem('lt72.remake') || ''), /이 노래 뭐게/); await p.goto(server.origin + '/auth/login?next=' + encodeURIComponent('/v51/door?made=1'), { waitUntil: 'load' }); await box(p).locator('.rmTile').first().waitFor(); await box(p).locator('[data-i="0"]').click(); assert.equal(await box(p).locator('[data-q=right]').inputValue(), '맞는 답');
  await box(p).locator('#rmSend').click(); await until(p, () => document.getElementById('share').open && /\/t\//.test(Share.url)); assert.deepEqual((await plays(server))[0].data.quiz[0], { q: '이 노래 뭐게?', right: '맞는 답', wrong: '아닌 답' }); assert.deepEqual(g.errors, []);
});

test('#3180 편 화면: 390·768·1366·844×390, 밝고 어두운 화면에서 누름 칸 44px · 넘침 0 · Escape', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await seen(p);
  const look = async (tag) => { await p.mouse.move(0, 0); await p.waitForTimeout(120); if (SHOTS) await p.screenshot({ path: SHOTS + '/' + tag + '.png' }); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), tag + ' 넘침'); };
  const panel = async (tag) => { await look(tag); const bad = await p.evaluate(() => { const r = document.getElementById('arcade').shadowRoot, d = r.querySelector('dialog'), b = d.getBoundingClientRect(); return [...d.querySelectorAll('button,a')].filter((e) => { const q = e.getBoundingClientRect(); return q.width && (q.width < 43.5 || q.height < 43.5 || q.right > b.right + 1 || q.left < b.left - 1); }).map((e) => [e.className, e.textContent.slice(0, 12), Math.round(e.getBoundingClientRect().width), Math.round(e.getBoundingClientRect().height)]); }); assert.deepEqual(bad, [], tag); };
  for (const [width, height] of [[390, 844], [768, 1024], [1366, 768], [844, 390]]) for (const theme of ['dark', 'light']) {
    const tag = width + '-' + theme, set = () => p.evaluate((v) => { document.documentElement.dataset.theme = v; }, theme); await p.setViewportSize({ width, height });
    await p.addInitScript((v) => localStorage.setItem('lt72.theme', v), theme); await dev.go('/v51/door?g=laugh'); await set(); await box(p).locator('.pk').first().waitFor(); await panel(tag + '-lobby'); await box(p).locator('[data-p=laugh-bts]').click(); await box(p).locator('.pkHello').waitFor(); await panel(tag + '-hello');
    await press(p, '시작'); await until(p, () => /1 \/ 8/.test(document.getElementById('arcade').shadowRoot?.querySelector('.roundMeta')?.textContent)); await look(tag + '-round'); await press(p, '웃었다!'); await ended(p); await set(); await p.locator('#packEnd').scrollIntoViewIfNeeded(); await look(tag + '-end'); const hits = await p.evaluate(auditHitOwners, { within: '#packEnd' }); assert.deepEqual([hits.count > 2, hits.small], [true, []], tag);
    if (theme === 'dark') { await dev.go('/v51/door'); await until(p, () => !!document.getElementById('door').shadowRoot?.querySelector('.plWho')); await p.evaluate(() => LT.go('/door', { part: 'friends' })); await p.waitForTimeout(400); await p.evaluate(() => document.getElementById('door').shadowRoot.querySelector('.plWho').scrollIntoView({ block: 'center' })); await look(tag + '-who'); await p.locator('#door .pkWho').first().click(); await box(p).locator('.pk').first().waitFor(); await panel(tag + '-group'); await p.keyboard.press('Escape'); await until(p, () => !Arcade.on); }
  }
  assert.deepEqual(dev.errors, []);
});
