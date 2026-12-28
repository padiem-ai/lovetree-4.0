// #3213 93-1 내 영상으로 만들기: 네 걸음 창. 서버 규칙은 실제 코드와 메모리 저장소가 답하고, 유튜브는 대역이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, device, page, auditHitOwners, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';
import { mineRow, setAt, turnTo } from './helpers/v51-mine.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 화면 시험을 건너뜀'; }
const OPT = { skip: REQUIRE ? false : skip, timeout: 120000 };
const start = async (t) => { const server = await startV5Server({ root: SITE, people: [] }), browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true })); t.after(async () => { await browser.close(); await server.close(); }); return { server, browser }; };
const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 15000 });
const cut = (p, sel) => p.locator('#cutEdit .cutHost').locator(sel), box = (p) => p.locator('#arcade #panel'), next = (p) => box(p).locator('[data-go="1"]'), make = async (p, id) => { await until(p, () => !!globalThis.Arcade && document.documentElement.classList.contains('up')); await p.evaluate((id) => Arcade.make(id), id); await box(p).locator('.makeTop').waitFor({ timeout: 10000 }); };
const MINE = ['내 순간 하나', '내 순간 둘', '내 순간 셋'].map((note, i) => ({ momentKey: 'mk-moment-0' + i, id: 'mineAAAAAA' + i, start: 10 + i, hit: 12 + i, end: 20 + i, whole: false, out: false, note, memo: i ? '' : '비밀 메모', shape: '하트', vertical: false, videoTitle: '' }));
const seen = (p) => p.addInitScript(() => { for (const g of ['laugh', 'cup', 'v', 'whothis', 'binge']) localStorage.setItem('lt72.how.tpl.' + g, '1'); });
const drag = async (p, from, to) => { const a = await box(p).locator(from).boundingBox(), b = await box(p).locator(to).boundingBox(); await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await p.mouse.down(); await p.mouse.move(a.x + a.width / 2 + 30, a.y + a.height / 2, { steps: 4 }); await p.mouse.move(b.x + b.width / 2 + 8, b.y + b.height / 2, { steps: 12 }); await p.waitForTimeout(150); await p.mouse.move(b.x + b.width / 2 + 10, b.y + b.height / 2 + 1); await p.mouse.up(); };

test('#3213 93-1 네 걸음: 내 순간과 담기 창으로 채우고, 끌어서 옮기고, 빼고 되돌리며, 심으면 나만 보기 트리 하나가 되고 메모는 가지 않는다', OPT, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, asked = []; await seen(p);
  p.on('request', (r) => { const u = new URL(r.url()); if (/youtube\/(search|playlist)|\/api\/ai/.test(u.pathname)) asked.push(u.pathname); });
  await p.evaluate(async (moments) => { await account.save({ name: '내 무대', skin: 'mind', moments }); }, MINE);
  await dev.go('/v51/play'); await make(p, 'laugh');
  assert.deepEqual(await box(p).locator('.makeSteps li').allInnerTexts(), ['영상 붙이기', '여기 누르기', '한마디', '심기']); assert.equal(await next(p).isDisabled(), true);
  await box(p).locator('.makeWho').fill('카리나'); assert.equal(await box(p).locator('.makeTitle').innerText(), '카리나 보고 웃으면 짐'); await next(p).click();
  const n = await box(p).locator('.makeSlot').count(); assert.ok(n > 2); assert.equal(await box(p).locator('.makeSlot.was').count(), n, '처음에는 원래 영상이 흐리게 있다'); assert.equal(await box(p).locator('.makeCut').isDisabled(), true, '내가 넣은 것이 없으면 자를 것도 없다');
  for (const i of [0, 1, 2]) await box(p).locator('[data-own="' + i + '"]').click(); assert.match(await next(p).innerText(), new RegExp('^3 / ' + n)); const notes = () => box(p).locator('.slotNote').evaluateAll((l) => l.map((e) => e.value));
  assert.deepEqual(await notes(), ['내 순간 하나', '내 순간 둘', '내 순간 셋']);
  await drag(p, '[data-slot="0"]', '[data-slot="2"]'); assert.deepEqual(await notes(), ['내 순간 둘', '내 순간 셋', '내 순간 하나']);
  await box(p).locator('[data-cut="1"]').click(); assert.deepEqual(await notes(), ['내 순간 둘', '내 순간 하나']); await box(p).locator('.undo').click(); assert.deepEqual(await notes(), ['내 순간 둘', '내 순간 셋', '내 순간 하나']);
  // 가위: 내가 넣은 셋만 나온다. 저장하면 만드는 중인 칸만 바뀌고, 저장하지 않고 닫으면 그대로다
  await box(p).locator('.makeCut').click(); await cut(p, '.cph iframe').waitFor(); assert.equal(await cut(p, '.sb').count(), 3);
  const type = async (n, v) => { await cut(p, '.tb .tv').nth(n).click(); await cut(p, '.tin').fill(v); await cut(p, '.tin').press('Enter'); }; await type(0, '13.5'); await cut(p, '.save').click(); await cut(p, '.mark.ok').waitFor(); await type(0, '15'); await cut(p, '.xb').click(); await cut(p, '.xb').click(); await until(p, () => !document.getElementById('cutEdit').open);
  assert.deepEqual(await notes(), ['내 순간 둘', '내 순간 셋', '내 순간 하나']); await until(p, () => document.getElementById('arcade').shadowRoot.activeElement?.className === 'makeCut'); const source = async () => (await server.workspace('subject-a')).doc.trees[0].moments.map((m) => m.startSeconds); assert.deepEqual(await source(), [10, 11, 12], '내 트리의 원래 순간은 그대로다');
  // 영상을 붙이는 것은 담기 창 그대로다. 걸음이 거기에서도 켜지고, 닫으면 고르던 것이 그대로다
  await box(p).locator('[data-paste]').click(); await p.locator('#composer').waitFor(); assert.equal(await p.locator('#composerTop .makeDots [aria-current]').innerText(), '영상 붙이기');
  await p.locator('#address').fill('https://youtu.be/pasteAAAAA1?t=30'); await until(p, () => document.querySelector('.makeDots [aria-current]')?.textContent === '여기 누르기' && !document.getElementById('tap').disabled); await p.locator('#tap').click(); await until(p, () => document.querySelector('.makeDots [aria-current]')?.textContent === '한마디'); await p.locator('#save').click();
  await box(p).locator('.makeSlots').waitFor(); assert.match(await next(p).innerText(), new RegExp('^4 / ' + n)); assert.equal(await p.locator('.makeDots').count(), 0);
  await box(p).locator('[data-slot="0"]').click(); await p.locator('#composer').waitFor(); await p.locator('#close').click(); await box(p).locator('.makeSlots').waitFor(); assert.match(await next(p).innerText(), /^4 \//); assert.deepEqual(asked, [], '찾기는 누를 때만 부른다');
  await next(p).click(); assert.equal(await box(p).locator('.makeSteps [aria-current]').innerText(), '심기'); await box(p).locator('.makeName').fill('내가 만든 웃참');
  // 심다가 실패하면 적은 것이 남고, 다시 누르면 트리는 하나만 생긴다
  const count = async () => (await server.workspace('subject-a')).doc.trees.length, was = await count(); let broken = true; await dev.ctx.route('**/api/v5/plays', (r) => broken && r.request().method() === 'POST' ? r.fulfill({ status: 503, json: { error: { code: 'test_failure' } } }) : r.fallback());
  await next(p).click(); await until(p, () => /심지 못했어요/.test(document.getElementById('arcade').shadowRoot.querySelector('.makeWarn')?.textContent || '')); assert.equal(await box(p).locator('.makeName').inputValue(), '내가 만든 웃참'); assert.equal(await count(), was + 1);
  broken = false; await next(p).click(); await until(p, () => location.pathname.endsWith('/tree') && !Arcade.on); assert.equal(await count(), was + 1, '트리를 또 만들지 않는다');
  const tree = (await server.workspace('subject-a')).doc.trees.at(-1); assert.deepEqual([tree.title, tree.moments.length], ['내가 만든 웃참', n]); assert.deepEqual([tree.moments[0].startSeconds, tree.moments[1].startSeconds, await source()], [13, 12, [10, 11, 12]], '자른 것만 새 놀이에 들어간다'); assert.equal(JSON.stringify(tree).includes('비밀 메모'), false, '메모는 따라가지 않는다');
  assert.equal((await server.visibilityRepo.get({ productId: 'lovetree', subjectId: 'subject-a', treeId: tree.id })).visibility, 'private', '처음 값은 나만 보기');
  const [play] = await server.playRepo.list({ productId: 'lovetree', subjectId: 'subject-a' }); assert.deepEqual([play.game, play.sourceKind, play.custom], ['laugh', 'made', true]); assert.equal(await p.evaluate(() => sessionStorage.getItem('lt72.make51')), null); assert.deepEqual(dev.errors, []);
});

test('#3213 93-1 문제 내기와 월드컵: 답 걸음에서 문제와 다른 보기 둘을 다 적어야 하고, 해 보고 돌아와도 남으며, 심으면 공유 창이 열리되 링크는 만들지 않는다', OPT, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, shared = []; await seen(p); p.on('request', (r) => { if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/shares') shared.push(1); });
  await dev.go('/v51/play'); await make(p, 'cup'); await box(p).locator('.makeWho').fill('카리나'); await next(p).click(); for (const v of [4, 16, 8]) { await box(p).locator('[data-size="' + v + '"]').click(); assert.equal(await box(p).locator('.makeSlot').count(), v); } await p.keyboard.press('Escape'); await until(p, () => !Arcade.on);
  await make(p, 'v'); assert.deepEqual(await box(p).locator('.makeSteps li').allInnerTexts(), ['누구?', '순간', '답']); await box(p).locator('.makeWho').fill('카리나'); await next(p).click(); await next(p).click();
  const q = (k, i = 0) => box(p).locator('[data-quiz=' + k + '][data-i="' + i + '"]'), rows = await box(p).locator('.quizRow').count(); for (let i = 0; i < rows; i += 1) { await q('q', i).fill('문제 ' + i); await q('right', i).fill('맞음 ' + i); await q('wrong', i).fill('아님 ' + i); } assert.equal(await next(p).isDisabled(), false);
  await q('wrong').fill('맞음 0'); assert.equal(await next(p).isDisabled(), true, '같은 보기 둘은 안 된다'); await q('wrong').fill('<b>아님</b>');
  await box(p).locator('.try').click(); await until(p, () => /문제 0/.test(document.getElementById('arcade').shadowRoot.querySelector('.sc-line')?.textContent || '')); await p.evaluate(() => Arcade.shut()); await make(p, 'v'); assert.equal(await q('wrong').inputValue(), '<b>아님</b>', '해 보고 돌아와도 남는다');
  await next(p).click(); await until(p, () => document.getElementById('share').open && !document.getElementById('share').classList.contains('busy')); assert.deepEqual(shared, []); const [play] = await server.playRepo.list({ productId: 'lovetree', subjectId: 'subject-a' }); assert.deepEqual(play.data.quiz[0], { q: '문제 0', right: '맞음 0', wrong: '<b>아님</b>' }); assert.deepEqual(dev.errors, []);
});

test('#3213 직접 만들기의 첫 안내: 놀이의 친구가 셋을 차례로 짚고, [다음] · [건너뛰기]가 되며, 재생기와 단추를 막지 않고, 한 번만 나오되 [사용법 다시 보기] 뒤에는 다시 나온다(390 · 1366 · 844×390)', OPT, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await seen(p); await p.addInitScript(() => localStorage.removeItem('lt72.how.all'));
  const walk = () => p.evaluate(() => { const h = document.getElementById('arcade').shadowRoot.querySelector('.ltWalk'), r = h?.shadowRoot; return r ? [r.querySelector('p').textContent.slice(0, 8), r.querySelector('.nx').textContent, r.querySelector('.sk').hidden, /laugh/.test(r.querySelector('img').src)] : null; }), shown = (yes) => until(p, (yes) => !!document.getElementById('arcade').shadowRoot.querySelector('.ltWalk') === yes, yes);
  const press = (cls) => p.evaluate((cls) => document.getElementById('arcade').shadowRoot.querySelector('.ltWalk').shadowRoot.querySelector(cls).click(), cls), open = async () => { await dev.go('/v51/door?p=laugh-bts'); await box(p).locator('.pkHello .answers .main').click(); await box(p).locator('#alter').click(); await box(p).locator('.rmTile').first().waitFor(); };
  // 말풍선의 두 단추 말고는 아무것도 가로막지 않는다
  const free = () => p.evaluate(() => { const s = document.getElementById('arcade').shadowRoot, w = s.querySelector('.ltWalk').shadowRoot, says = w.querySelector('.say').getBoundingClientRect(), hit = (e) => { const r = e.getBoundingClientRect(), n = s.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return n === e || e.contains(n); }; return [says.left >= 0 && says.right <= innerWidth && says.top >= 0 && says.bottom <= innerHeight + 1, ['#rmTry', '#rmSend', '.exit'].filter((q) => !hit(s.querySelector(q))), s.querySelectorAll('iframe').length]; });
  await open(); await shown(true); assert.deepEqual(await walk(), ['이 장면들로 놀', '다음', false, true]);
  for (const [width, height] of [[390, 844], [844, 390], [1366, 900]]) { await p.setViewportSize({ width, height }); await p.waitForTimeout(700); assert.deepEqual(await free(), [true, [], 0], width + '×' + height); assert.equal(await p.evaluate(() => getComputedStyle(document.getElementById('arcade').shadowRoot.querySelector('.ltWalk').shadowRoot.querySelector('.say')).visibility), 'visible', width + ' 말이 보인다'); }
  await press('.nx'); assert.deepEqual(await walk(), ['다 바꿨으면 먼', '다음', false, true]); await press('.nx'); assert.deepEqual(await walk(), ['주소가 하나 생', '알겠어', true, true]); for (const [width, height] of [[390, 844], [844, 390], [1366, 900]]) { await p.setViewportSize({ width, height }); await p.waitForTimeout(700); assert.deepEqual(await free(), [true, [], 0], '셋째 ' + width + '×' + height); }
  await press('.nx'); await shown(false); await open(); await p.waitForTimeout(1300); assert.equal(await walk(), null, '한 번 본 사람에게는 나오지 않는다');
  // 설정의 [사용법 다시 보기]
  await dev.go('/v51/'); await until(p, () => document.documentElement.classList.contains('up')); await mineRow(p, '.mnAgain'); await p.locator('#mine .mnAgain').click(); await open(); await shown(true); await press('.sk'); await shown(false);
  await dev.go('/v51/'); await until(p, () => document.documentElement.classList.contains('up')); await mineRow(p, '.mnAgain'); await p.locator('#mine .mnAgain').click(); await open(); await shown(true); await p.evaluate(() => Arcade.shut()); await shown(false); assert.deepEqual(dev.errors, []);
});

test('#3213 직접 만들기에서 연 가위: 가위의 안내가 창이 열려 있는 동안 남고 닫으면 꺼지며, 뒤로 가면 가위, 직접 만들기의 차례로 하나씩 닫히고 다시 열리지 않는다', OPT, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await seen(p); await p.addInitScript(() => { localStorage.removeItem('lt72.how.all'); localStorage.setItem('lt72.walk.remake', '1'); });
  const said = () => p.evaluate(() => document.querySelector('#cutEdit .ltWalk')?.shadowRoot.querySelector('p').textContent.slice(0, 6) || ''), open = async () => { await dev.go('/v51/door?p=laugh-bts'); await box(p).locator('.pkHello .answers .main').click(); await box(p).locator('#alter').click(); await box(p).locator('[data-i="0"]').click(); await box(p).locator('[data-act=cut]').click(); await cut(p, '.cph iframe').waitFor(); };
  await open(); await until(p, () => !!document.querySelector('#cutEdit .ltWalk')); await p.waitForTimeout(3000); assert.equal(await said(), '가운데 색칠'); await cut(p, '.xb').click(); assert.equal(await p.locator('.ltWalk').count(), 0); assert.equal(await box(p).locator('.rmTile.on').count(), 1, '고르던 장면으로 돌아온다');
  await open(); await p.goBack(); await until(p, () => !document.getElementById('cutEdit').open); assert.equal(await p.evaluate(() => Arcade.on), true, '첫 [뒤로]는 가위만 닫는다(#3376)'); await p.goBack(); await until(p, () => !Arcade.on); await p.waitForTimeout(400); assert.equal(await p.evaluate(() => Arcade.on || Cut51.on || (window.__yt?.players || []).some((x) => !x.destroyed && x.slot?.isConnected)), false); assert.deepEqual(dev.errors, []);
});

test('#3213 93-1 손님은 만들어 보고 심을 때 로그인하며, 돌아오면 이어진다. 네 크기에서 넘치지 않고 누름 칸이 44다', OPT, async (t) => {
  const { server, browser } = await start(t), g = await page(browser, server.origin, { width: 390 }), { p } = g; await seen(p); await g.go('/v51/play'); await make(p, 'laugh');
  const look = async (tag) => { await p.waitForTimeout(80); const hit = await p.evaluate(auditHitOwners, { within: '#arcade' }), over = await p.evaluate(() => { const d = document.getElementById('arcade').shadowRoot.querySelector('dialog'), b = d.getBoundingClientRect(); return [document.documentElement.scrollWidth > innerWidth, b.bottom > innerHeight + 1, ...[...d.querySelectorAll('.answers button')].filter((e) => { const r = e.getBoundingClientRect(); return r.left < b.left - 1 || r.right > b.right + 1 || r.bottom > innerHeight + 1; }).map((e) => e.textContent)]; }); assert.deepEqual([hit.small, over], [[], [false, false]], tag); };
  const sizes = async (tag) => { for (const [width, height] of [[390, 844], [768, 1024], [1366, 768], [844, 390]]) for (const theme of ['light', 'dark']) { await p.setViewportSize({ width, height }); await p.evaluate((v) => { document.documentElement.dataset.theme = v; }, theme); await look(tag + ' ' + width + ' ' + theme); } };
  await sizes('누구'); await box(p).locator('.makeWho').fill('카리나'); await next(p).click(); await sizes('영상');
  // 담기 창의 머리줄: 걸음이 있어도 닫기와 재생이 화면 안에 있다
  await box(p).locator('[data-paste]').click(); await p.locator('#composer').waitFor(); const head = async (tag) => { for (const width of [320, 360, 390, 768]) { await p.setViewportSize({ width, height: 844 }); const out = await p.evaluate(() => { const l = [...document.querySelectorAll('#composerTop > *')].filter((e) => e.getClientRects().length && e.getBoundingClientRect().width > 0 && getComputedStyle(e).opacity !== '0').map((e) => e.getBoundingClientRect()); const x = document.getElementById('close'), r = x.getBoundingClientRect(), a = getComputedStyle(x, '::after'), grown = a.content !== 'none' && a.position === 'absolute', hit = r.width + (grown ? 2 * Math.abs(parseFloat(a.top) || 0) : 0);      // 62-7: 넓은 화면은 보이는 38 · 누름 칸 44, 좁은 화면은 보이는 44
 return [l.some((q) => q.left < -0.5 || q.right > innerWidth + 0.5), l.some((q, i) => i && q.left < l[i - 1].right - 0.5), hit >= 43.5 && Math.round(r.width) === (innerWidth > 760 ? 38 : 34)]; }); assert.deepEqual(out, [false, false, true], tag + ' ' + width); } };
  await head('빈 담기 창'); await p.locator('#address').fill('https://youtu.be/pasteAAAAA1?t=30'); await until(p, () => !document.getElementById('tap').disabled); await head('영상이 붙은 담기 창'); await p.locator('#close').click(); await box(p).locator('.makeSlots').waitFor(); await next(p).click(); await sizes('심기'); await box(p).locator('.makeName').fill('손님이 만든 것');
  await next(p).click(); await p.locator('#askYes').click(); await until(p, () => document.getElementById('join').open); await p.goto(server.origin + '/auth/login?next=' + encodeURIComponent('/v51/door?make=laugh'), { waitUntil: 'load' });
  await box(p).locator('.makeName').waitFor({ timeout: 15000 }); assert.equal(await box(p).locator('.makeName').inputValue(), '손님이 만든 것'); await next(p).click(); await until(p, () => location.pathname.endsWith('/tree') && !Arcade.on); assert.equal((await server.workspace('subject-a')).doc.trees.at(-1).title, '손님이 만든 것'); assert.deepEqual(g.errors, []);
});
