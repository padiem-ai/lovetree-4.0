// #3213 러브트리 5.1 이름 책과 고르기(/v51/folks.js · folkpick.js · welcome.js): 그룹으로 고르기 · 여섯 물음 · 직접 적은 이름은 이 기기에만 · 순위와 사람 수는 전과 같음.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { device, fGuest, Down } from './helpers/v5-server-2840.mjs';
import { clean51, pickMore } from './helpers/v5-server-2840-tree.mjs';
import { opts, start, save, up, openHub, home, ask, last, settled, rows, more, spy, publish, share, IDS } from './helpers/v5-aihub-3184.mjs';

const book = (on = []) => {
  const kept = {}, box = { queueMicrotask, readJson: (k, d) => kept[k] ?? d, storeLocal: (k, v) => { kept[k] = JSON.parse(v); }, Store: { nick: 'a' }, Taste: { saved: () => ({ on }) } };
  vm.createContext(box); vm.runInContext(readFileSync(new URL('../public/v51/folks.js', import.meta.url), 'utf8') + ';globalThis.F=Folks;', box); return box.F;
};
test('#3213 이름 책: 미성년 멤버가 있는 그룹은 멤버를 적지 않고, 그룹은 고른 것만 제목에서 보며, 멤버가 나와도 그룹에 맞다', () => {
  const f = book(), g = book(['p:u:세븐틴']), kids = (n) => [...f.groups.find((x) => x.name === n).kids];
  assert.equal(f.groups.length, 64); for (const n of ['트레저', '이즈나']) assert.deepEqual(kids(n), [], n + ': 새로 더한 그룹도 멤버를 적지 않는다'); for (const n of ['코르티스', '베이비몬스터', '하츠투하츠', '키키']) assert.deepEqual(kids(n), [], n);
  assert.deepEqual([...f.match('SEVENTEEN 호시 직캠')], ['u:세븐틴 호시']); assert.deepEqual([...g.match('SEVENTEEN 무대')], ['u:세븐틴']); assert.deepEqual([...f.match('SEVENTEEN 무대')], [], '고르지 않은 그룹으로 몰지 않는다');
  assert.equal(f.hit('u:세븐틴', ['u:세븐틴 호시']), true); assert.equal(f.hit('u:에이티즈', ['yeosang']), true); assert.equal(f.hit('u:세븐틴', ['yeosang']), false);
  assert.deepEqual([...f.called('세븐틴 웃는 순간')], ['u:세븐틴']); assert.deepEqual([...f.called('에이티즈 여상 무대')], ['yeosang'], '멤버를 불렀으면 멤버만'); assert.deepEqual([...f.match('가을 하늘과 공유하기')], [], '흔한 말을 사람으로 보지 않는다');
  const id = f.add(' 홍길동 '); assert.deepEqual([id, f.only(id), f.only('u:세븐틴'), f.only('yeosang'), f.add('에이티즈 여상')], ['u:홍길동', true, false, false, 'yeosang']);
});

const FILMS = [['하나', '', 1, 0, 'SEVENTEEN 호시 직캠'], ['둘', '', 1, 1, '세븐틴 민규 무대'], ['셋', '', 0, 2, 'SEVENTEEN 에스쿱스 인터뷰'], ['넷', '', 2, 3, 'SEVENTEEN 정한 브이로그'], ['다른 하나', '', 1, 4, '에이티즈 여상 직캠']];
test('#3213 그룹을 고르면 멤버의 순간도 나온다: 골라서 모으기 · 트리 만들어 줘 · 최애 영업하기 · 찾기. 순위 · 사람 수 · 사람 화면은 전과 같다', opts(120000), async (t) => {
  const { server, browser } = await start(t); server.assist.enabled = false; const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await save(p, '모은 것', FILMS); await up(dev, '/v51/');
  const mine = ['넷', '둘', '셋', '하나'], ones = async (turn) => { await more(turn); return (await rows(turn)).map((x) => x[0]).filter((x) => [...mine, '다른 하나'].includes(x)).sort(); };
  // 순위와 사람 화면이 세는 사람은 이름 책이 생겨도 그대로다(서버의 스물한 사람).
  assert.deepEqual(await p.evaluate(() => [People.all().length, Store.trees[0].moments.map((m) => People.of(m)), People.has('u:세븐틴 호시')]), [21, [[], [], [], [], ['yeosang']], false]);
  await p.evaluate(() => Taste.put((v) => ({ ...v, on: ['p:u:세븐틴'] }))); await up(dev, '/v51/'); assert.deepEqual(await p.evaluate(() => Store.trees[0].moments.map((m) => People.of(m))), [[], [], [], [], ['yeosang']], '그룹을 골라도 세던 수는 그대로');
  await openHub(p, 'big'); await p.locator('.hbStory[data-k=gather]').click(); await p.locator('#gather[open]').waitFor(); const tile = (n) => p.locator('#gather .fpTile', { hasText: n }).first();
  assert.equal(await tile('세븐틴').innerText().then((x) => x.replace(/\s+/g, ' ')), '세븐틴 4', '고른 그룹도 사람 줄에 있다'); await tile('세븐틴').click(); assert.equal(await p.locator('#gather .gtStrip button').count(), 4); await p.locator('#gather footer .yes').click(); await p.waitForFunction(() => TreePage.tree?.moments.length === 4, null, { timeout: 15000 });
  await up(dev, '/v51/'); await openHub(p, 'big'); assert.deepEqual(await ones(await ask(p, '세븐틴 순간 보여 줘')), mine, '찾기'); assert.match(await (await ask(p, '세븐틴 순간 몇 개야?')).innerText(), /세븐틴 순간은 \d+개예요/);
  await home(p); await p.locator('.hbCards [data-k=pitch]').click(); await settled(p); await last(p).locator('.hbPick button', { hasText: /^세븐틴$/ }).click(); await p.waitForFunction(() => document.querySelectorAll('#askLog .akTurn.assistant:last-child .akCards button').length > 0); assert.deepEqual((await ones(last(p))).filter((x) => x === '다른 하나'), []);
  await home(p); await p.locator('.hbMake').click(); await settled(p); await p.locator('#askInput').fill('세븐틴 웃는 순간'); await p.locator('#askInput').press('Enter'); await p.locator('#askBox .mkGrid button').first().waitFor({ timeout: 15000 }); const got = await p.locator('#askBox .mkGrid small').allTextContents(); assert.ok(got.includes('하나') && got.includes('둘') && !got.includes('다른 하나'), got.join());
  await up(dev, '/v51/p/yeosang'); assert.equal(await p.locator('#pnName').textContent(), '에이티즈 여상'); assert.deepEqual(dev.errors, []);
});

for (const width of [390, 1366]) test('#3213 여섯 물음 ' + width + ': 건너뛰어도 되고, 고른 것은 계정에 남아 다시 묻지 않으며, 직접 적은 이름은 이 기기에만 있다', opts(120000), async (t) => {
  const { server, browser } = await start(t), open = async (as = 'subject-a') => { const dev = await device(browser, server.origin, { width, as }); await dev.p.evaluate(() => localStorage.setItem('lt72.taste51', '{}')); return dev; }, dev = await open(), { p } = dev, box = p.locator('#welcome'), sent = spy(p), next = () => box.locator('footer .yes').click(), prefs = async (id = 'subject-a') => (await server.workspace(id))?.doc?.prefs || {};
  await up(dev, '/v51/'); await box.locator('h2').waitFor(); const qs = [];
  const audit = async (tag) => assert.deepEqual(await box.evaluate(async (d) => { await Promise.all(d.getAnimations().map((a) => a.finished.catch(() => {}))); const b = d.getBoundingClientRect(), out = []; if (b.left < -0.5 || b.right > innerWidth + 0.5 || b.top < -0.5 || b.bottom > innerHeight + 0.5 || d.scrollWidth > d.clientWidth + 1) out.push('넘침 ' + [b.left, b.top, b.right, b.bottom, innerWidth, innerHeight, d.scrollWidth, d.clientWidth].join()); for (const e of d.querySelectorAll('button,input,select')) { const r = e.getBoundingClientRect(), a = getComputedStyle(e, '::after'), more = a.content !== 'none' && a.position === 'absolute'; if (Math.max(r.width, more ? parseFloat(a.width) : 0) < 43.5 || Math.max(r.height, more ? parseFloat(a.height) : 0) < 43.5) out.push('작음 ' + (e.ariaLabel || e.textContent)); } if (/wc_|fp_|taste_|undefined|\{x\}/.test(d.innerText)) out.push('글'); return out; }), [], tag);
  for (let i = 0; i < 6; i++) { qs.push(await box.locator('h2').textContent()); await audit(qs[i]); await box.locator('footer .line').click(); } assert.deepEqual(qs, ['같이 덕질할 친구를 골라 줘', '어느 나라에서 보고 있어?', '누구를 좋아해?', '어떤 영상을 자주 봐?', '어떤 순간에 자주 멈춰?', '어떻게 말해 줄까?']);
  await box.locator('.wcFace.big').waitFor(); await audit('끝'); assert.deepEqual(await box.locator('.wcMove button').allTextContents(), ['유튜브 재생목록', '북마크']); await box.locator('footer .line').click(); await p.locator('#firstLook .flX').click(); assert.equal((await prefs()).taste.asked, true); assert.equal((await prefs()).taste.on, undefined, '건너뛰면 고른 것은 없다');
  const again = await open(); await up(again, '/v51/'); await again.p.waitForTimeout(2500); assert.equal(await again.p.locator('#welcome[open]').count(), 0, '다른 기기에서도 다시 묻지 않는다'); await again.ctx.close();
  // 내 메뉴에서 다시 열어 고른다
  await p.evaluate(() => Mine.open()); await p.locator('#mine').getByRole('button', { name: '내 친구와 취향' }).click(); await box.locator('.wcPals [data-id=heart]').click(); assert.match(await box.locator('.wcSay').textContent(), /^로지/); await next();
  await p.waitForFunction(() => !document.querySelector('#welcome select').disabled); await box.locator('select').selectOption('jp'); await next();
  assert.equal(await box.locator('.fpBox h3').first().textContent(), '일본', '고른 나라의 이름이 먼저'); await box.locator('.fpTile.door', { hasText: '세븐틴' }).click(); await box.locator('.fpTile', { hasText: '모두' }).click(); await box.locator('.fpBack').click(); assert.equal(await box.locator('.fpTile.door', { hasText: '코르티스' }).locator('i').count(), 0, '멤버를 적지 않는 그룹은 바로 고른다');
  await box.locator('.fp .wcSeek').fill('나만아는이름'); await box.locator('.fpAdd').click(); assert.deepEqual((await box.locator('.fpGot').allTextContents()).map((x) => x.replace('✕', '')), ['세븐틴', '나만아는이름']); await next();
  await box.locator('.fpTile', { hasText: '스포츠' }).click(); await box.locator('.wcOwn input').fill('나만아는분야'); await box.locator('.wcOwn button').click(); await next(); await box.locator('.wcChips button').nth(2).click(); await next(); await box.locator('.wcTones [data-k=chic]').click(); await next(); await box.locator('.wcFace.big').waitFor();
  assert.deepEqual(await box.locator('.wcTags span').allTextContents(), ['세븐틴', '나만아는이름', '스포츠', '나만아는분야', '뭉클']); await box.locator('footer .line').click(); const p1 = await prefs(); assert.deepEqual([p1.taste, p1.country], [{ friend: 'heart', tone: 'chic', on: ['p:u:세븐틴', 'f:sport', 'm:2'], asked: true }, 'jp']);
  assert.deepEqual(sent.filter((r) => /나만아는/.test(r.url + r.body)), [], '직접 적은 것은 어떤 요청에도 없다'); await up(dev, '/v51/'); assert.deepEqual((await p.evaluate(() => Taste.keys())).sort(), ['f:sport', 'f:x:나만아는분야', 'm:2', 'p:u:나만아는이름', 'p:u:세븐틴']); assert.deepEqual(dev.errors, []);
  // 다른 회원에게는 보이지 않는다
  await dev.ctx.addCookies([{ name: 'lt5test', value: 'subject-b', url: server.origin }]); await up(dev, '/v51/'); assert.deepEqual(await p.evaluate(() => [Folks.own().length, Taste.keys().length]), [0, 0]);
});

test('#3213 언제 · 누구 적기: 날짜와 사람을 고쳐 남기고, 직접 적은 이름은 이 기기에만 둔다', opts(), async (t) => {
  Down.show = true; t.after(() => { Down.show = false; });      // 화면에서 내린 [언제 · 누구] 단추로 연다
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 390 }), { p } = dev; const key = await save(p, '내 바다', [['하나', '', 1, 0, '무대 영상'], ['둘', '', 0, 1, '에이티즈 여상 직캠']]); await up(dev, '/v51/tree?t=' + key); const sent = spy(p), box = p.locator('#record');
  await pickMore(p, '언제 · 누구'); await box.locator('h2').waitFor(); assert.equal(await box.locator('h2').textContent(), '언제, 누구였어?'); assert.equal(await box.locator('.fpTile').first().textContent(), '에이티즈 여상', '이 트리에 나온 사람이 먼저');
  await box.locator('.rcDays input').fill('2026-12-13'); await box.locator('.fpTile', { hasText: '에이티즈 여상' }).first().click(); await box.locator('.wcSeek').fill('나만아는이름'); await box.locator('.fpAdd').click(); await box.locator('footer .yes').click(); await p.locator('#toast', { hasText: '적어 뒀어요' }).waitFor({ timeout: 8000 });
  await up(dev, '/v51/tree?t=' + key); const m = await p.evaluate(() => { const t = TreePage.tree, m = t.moments[0], d = new Date(m.at); return [d.getMonth() + 1, d.getDate(), People.wide(m, t).sort(), t.moments.map((x) => x.note)]; }); assert.deepEqual(m, [12, 13, ['u:나만아는이름', 'yeosang'], ['하나', '둘']], '날짜와 사람이 남고 차례는 그대로'); assert.deepEqual(sent.filter((r) => /나만아는/.test(r.url + r.body)), []); assert.deepEqual(dev.errors, []);
});

// #3213 · #3215 쉽게 고르기(/v51/ease51.js): 트리 화면이 부를 함수를 직접 불러 본다.
const ease = (p, f, at = -1) => p.evaluate(([f, at]) => import('/v51/ease51.js').then((m) => m[f](TreePage.tree, ...(at < 0 ? [] : [TreePage.tree.moments[at]]))), [f, at]);
// 남의 트리 · 손님 · 모아 보기에서는 아무것도 열리지 않는다: [느낌 고르기 · 영상 바꾸기 · 남은 수 · 언제 누구] 를 차례로 불러 본다
const shut = (p, how) => p.evaluate(async (how) => { const e = await import('/v51/ease51.js'), f = await import('/v51/folkpick.js'), t = { ...TreePage.tree, ...how }, m = t.moments[0]; return [await e.feelAll(t), e.swapFilm(t, m), e.feelLeft(t), f.jot(t, m), !!document.querySelector('dialog[open]'), document.getElementById('composer').hidden].join(); }, how);
test('#3215 느낌 한꺼번에 고르기: 느낌을 하나 고르고 영상을 여럿 눌러 한 번에 남기고, 못 남기면 고른 것이 그대로 있으며, 내 트리에서만 열린다', opts(200000), async (t) => {
  const { server, browser } = await start(t); await publish(browser, server, 'subject-b', 'B 공개', [['남의 순간', '', -1, 1]], share('B'));
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, key = await save(p, '느낌 모음', [['하나', '', 0, 0], ['둘', '', -1, 1], ['셋', '', -1, 2], ['넷', '', -1, 3], ['다섯', '메모', -1, 4]]); await up(dev, '/v51/tree?t=' + key);
  const box = p.locator('#feelAll'), tiles = box.locator('.faGrid button'), done = box.locator('footer .yes'), brush = (n) => box.locator('.faBrush button', { hasText: n }).click(), sent = spy(p);
  const feels = () => p.evaluate(() => TreePage.tree.moments.map((m) => m.shape || '-').join(' ')), doc = async () => (await server.workspace('subject-a')).doc.trees.find((x) => x.id === key).moments.map((m) => m.emotion || '-').join(' ');
  assert.equal(await ease(p, 'feelLeft'), 4); assert.equal(await ease(p, 'feelAll'), true); await box.locator('h2').waitFor();
  assert.deepEqual([await box.locator('h2').textContent(), await tiles.count(), await box.locator('.faSay').textContent(), await box.locator('.faRest').textContent(), await box.locator('.faWhich [aria-pressed=true]').textContent()], ['느낌 고르기', 4, '‘설렘’ 느낌인 영상을 눌러 줘 · 아직 4개', '남은 4개 모두 설렘', '안 고른 것']);
  for (const width of [768, 1366]) {
    await p.setViewportSize({ width, height: width === 768 ? 1024 : 900 }); await clean51(dev, '느낌 고르기 ' + width, '#feelAll');
    assert.deepEqual(await box.evaluate((d) => { const b = d.getBoundingClientRect(), g = d.querySelector('.faGrid'); return [b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight, g.scrollWidth <= g.clientWidth + 1, [...d.querySelectorAll('button,p,small,em,h2')].filter((e) => e.getClientRects().length && parseFloat(getComputedStyle(e).fontSize) < 12).length, /undefined|null|NaN/.test(d.innerText)]; }), [true, true, 0, false], width + ' 화면 안 · 옆으로 넘치지 않음 · 글자 12px 이상');
  }
  // 못 남기면 창이 닫히지 않고 고른 것이 그대로 있다. 다시 누르면 여럿이 한 번에 남는다
  await p.route('**/api/workspace', (r) => (r.request().method() === 'GET' ? r.fallback() : r.abort()));
  await brush('웃음'); await tiles.nth(0).click(); await tiles.nth(2).click(); await done.click(); await box.locator('.faSay.faBad').waitFor({ timeout: 15000 });
  assert.deepEqual([await box.evaluate((d) => d.open), await tiles.evaluateAll((l) => l.map((b) => b.getAttribute('aria-pressed')).join()), await doc()], [true, 'true,false,true,false', '설렘 - - - -'], '문서에도 남지 않았다');
  await p.unroute('**/api/workspace'); const n = sent.length; await done.click(); await box.waitFor({ state: 'hidden', timeout: 15000 });
  assert.deepEqual(sent.slice(n).filter((r) => r.method !== 'GET' && /workspace|tree-extras/.test(r.path)).map((r) => r.method + ' ' + r.path), ['PATCH /api/workspace', 'PUT /api/v5/tree-extras'], '순간 둘을 한 번에 남긴다');
  await p.waitForFunction(() => TreePage.tree.moments[1].shape === '별', null, { timeout: 15000 }); assert.deepEqual([await feels(), await doc()], ['하트 별 - 별 -', '설렘 즐거움 - 즐거움 -']); await up(dev, '/v51/tree?t=' + key); assert.equal(await feels(), '하트 별 - 별 -', '다시 열어도 남아 있다');
  // 남은 것 모두 · 모두 보기 · 다시 누르면 빠진다
  await ease(p, 'feelAll'); await box.locator('h2').waitFor(); assert.equal(await tiles.count(), 2); await brush('뭉클'); await box.locator('.faRest').click(); await p.locator('#toast', { hasText: '2개를 골랐어요' }).waitFor(); assert.equal(await box.locator('.faSay').textContent(), '다 골랐어! 다시 누르면 빠져');
  await box.locator('.faWhich button', { hasText: '모두' }).click(); assert.equal(await tiles.count(), 5); await brush('설렘'); await tiles.nth(0).click(); await done.click(); await box.waitFor({ state: 'hidden', timeout: 15000 }); await up(dev, '/v51/tree?t=' + key); assert.deepEqual([await feels(), await doc()], ['- 별 물방울 별 물방울', '- 즐거움 뭉클 즐거움 뭉클'], '느낌을 빼면 그 느낌에서 온 감정도 비운다');
  // 보내는 사이에 다시 눌러 뺀 것도 남는다(늦게 가는 요청으로 본다)
  await p.route('**/api/workspace', async (r) => { if (r.request().method() !== 'GET') await new Promise((ok) => setTimeout(ok, 1500)); await r.fallback(); });
  await ease(p, 'feelAll'); await box.locator('h2').waitFor(); assert.equal(await tiles.count(), 1); await tiles.nth(0).click(); await p.waitForTimeout(1100); await tiles.nth(0).click(); await done.click(); await box.waitFor({ state: 'hidden', timeout: 20000 }); await p.unroute('**/api/workspace');
  await up(dev, '/v51/tree?t=' + key); assert.deepEqual([await feels(), await doc()], ['- 별 물방울 별 물방울', '- 즐거움 뭉클 즐거움 뭉클'], '보내는 사이에 뺀 것도 남는다');
  // 내 트리에서만: 모아 보기 · 남의 트리 · 손님
  const NO = 'false,false,0,false,false,true'; assert.deepEqual([await shut(p, { mix: true }), await shut(p, { mine: false }), await shut(p, { key: '' })], [NO, NO, NO]);
  await dev.go('/v51/tree?t=' + share('B')); await p.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree?.name === 'B 공개', null, { timeout: 20000 }); assert.equal(await shut(p, {}), NO, '남의 트리');
  const g = await fGuest(browser, server.origin, 1366, server.origin + '/v51/tree?t=' + share('B')); await g.p.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree?.name === 'B 공개', null, { timeout: 20000 }); assert.equal(await shut(g.p, {}), NO, '손님'); await g.ctx.close(); assert.deepEqual(dev.errors, []);
});

test('#3213 영상 바꾸기: 고른 영상으로 새 순간을 만들어 그 자리에 갈아 끼우고, 옛 순간의 것은 넘어가지 않으며, 되돌리면 옛 순간이 제자리로 온다', opts(200000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, key = await save(p, '바꿀 트리', [['하나', '', 0, 0, '처음 영상'], ['둘', '둘째 메모 #입덕', 1, 1, '다음 영상'], ['셋', '', -1, 2, '끝 영상']]);
  // 옛 순간(가운데)에 날짜와 사람을 적고, 다른 러비가 댓글과 마음을 남긴다
  const DAY = Date.UTC(2026, 11, 13, 3), oldKey = await p.evaluate(([k, at]) => account.tree(k).then(async (x) => { const m = x.moments[1].momentKey; await account.change(k, m, { at, people: ['yeosang'] }); return m; }), [key, DAY]);
  await server.publish({ subjectId: 'subject-a', treeId: key, shareId: share('A') });
  const b = await device(browser, server.origin, { width: 1366, as: 'subject-b' }); await b.p.evaluate(async ([s, m]) => { await account.like(s, m, true); await account.comment(s, m, '여기 좋아요'); }, [share('A'), oldKey]); await b.ctx.close();
  await up(dev, '/v51/tree?t=' + key);
  // [번호, 영상, 한마디, 메모, 느낌, 담은 날, 사람, 영상 전체, 댓글 수, 마음 수]
  const snap = () => p.evaluate(() => TreePage.tree.moments.map((m) => [m.momentKey, m.id, m.note, m.memo, m.shape, m.at, (m.people || []).join(), !!m.whole, m.comments || 0, m.likes || 0]));
  const was = await snap(), ids = async () => (await server.workspace('subject-a')).doc.trees.find((x) => x.id === key).moments.map((m) => m.id);
  assert.deepEqual(was[1], [oldKey, IDS[1], '둘', '둘째 메모 #입덕', '별', DAY, 'yeosang', false, 1, 1], '옛 순간에는 한마디 · 메모 · 느낌 · 날짜 · 사람 · 댓글 · 마음이 있다');
  // 유튜브 영상인 내 순간만 된다
  assert.deepEqual(await p.evaluate(() => import('/v51/ease51.js').then((f) => { const t = TreePage.tree, m = t.moments[1]; return [f.canSwap(t, m), f.canSwap(t, { ...m, kind: 'tiktok' }), f.canSwap({ ...t, mine: false }, m), f.swapFilm({ ...t, mine: false }, m)]; })), [true, false, false, false]);
  const swap = async (note = '') => {
    assert.equal(await ease(p, 'swapFilm', 1), true); await p.locator('#address').fill('https://www.youtube.com/watch?v=' + IDS[3]); await p.waitForFunction(() => !document.getElementById('whole').disabled, null, { timeout: 30000 });
    if (note) { await p.locator('#tap:not([disabled])').click({ timeout: 15000 }); await p.locator('#memo').fill(note); await p.locator('#save').click(); } else await p.locator('#whole').click();
    await p.locator('#toast', { hasText: '영상을 바꿨어요' }).waitFor({ timeout: 20000 });
  };
  // 바꾼다: 자리와 차례만 그대로이고, 옛 순간의 것은 하나도 넘어오지 않는다
  const t0 = Date.now(); await swap(); const now = await snap(), made = now[1];
  assert.deepEqual([now.length, now[0], now[2]], [3, was[0], was[2]], '자리와 차례는 그대로이고 다른 순간은 그대로다');
  assert.ok(made[0] !== oldKey && /^[\w-]{11}$/.test(made[0]), '순간 번호가 새것이다 ' + made[0]);
  assert.deepEqual([made[1], made[2], made[3], made[4], made[6], made[7], made[8], made[9]], [IDS[3], '', '', '', '', true, 0, 0], '고른 영상만 있다: 한마디 · 메모 · 느낌 · 사람 · 댓글 · 마음은 넘어오지 않는다');
  assert.ok(made[5] !== DAY && made[5] >= t0 - 120000 && made[5] <= Date.now() + 120000, '담은 날은 바꾼 때다 ' + made[5]);
  assert.deepEqual(await ids(), [was[0][0], made[0], was[2][0]], '서버에도 그 자리에 새 순간이 있고 옛 순간은 없다');
  // 되돌린다: 옛 순간이 같은 번호로 제자리에 오고(댓글 · 마음도 그대로) 새 순간은 빠진다
  await p.locator('#toast button').click(); await p.waitForFunction((k) => TreePage.tree.moments.length === 3 && TreePage.tree.moments[1].momentKey === k, oldKey, { timeout: 20000 });
  assert.deepEqual(await snap(), was, '되돌리면 전과 같다'); assert.deepEqual(await ids(), was.map((m) => m[0]));
  // 다시 바꾸고 새로 열어도 그대로다. 옛 순간은 최근 삭제에 남고, 옛 순간의 댓글과 마음은 새 순간에 붙지 않는다
  // 이번에는 한 부분만 고르고 담기 창에서 글을 적는다: 그 글이 새 순간의 한마디가 된다
  await swap('새로 적은 한마디'); const again = (await snap())[1][0]; await up(dev, '/v51/tree?t=' + key); const kept = await snap();
  assert.deepEqual([kept.length, kept[0], kept[2], kept[1][0], kept[1][1], kept[1].slice(2, 5), kept[1].slice(6)], [3, was[0], was[2], again, IDS[3], ['새로 적은 한마디', '', ''], ['', false, 0, 0]], '새로 열어도 같다');
  assert.deepEqual(await p.evaluate(async ([k, one, old]) => { const trash = await ServerApi.trashList(), said = await account.comments(k, one).catch(() => null); return [trash.some((x) => x.kind === 'moment' && x.treeId === k && x.momentId === old), Array.isArray(said) ? said.length : said?.comments?.length ?? said]; }, [key, again, oldKey]), [true, 0], '옛 순간은 최근 삭제에 있고, 새 순간에는 댓글이 없다');
  assert.deepEqual(dev.errors, []);
});
