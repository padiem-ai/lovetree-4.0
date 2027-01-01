// #3063 러브트리 5.1 리모네(/v51/limo.js): 구석의 내 친구, 말풍선 창과 옆 칸, 말로 순간 찾기, AI 대화와 한 창. 처음 안내와 화면 안내는 limo-guide 파일이 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { REQUIRE, page, device } from './helpers/v5-server-2840.mjs';
import { launchBrowser, skip, share, HANDLES, start, mine, up, ballUp, box } from './helpers/v51-limo.mjs';
import { ask, rows, more, audit, onlySeeded } from './helpers/v5-aihub-3184.mjs';
import { split, rank, cut } from '../public/v51/limo-find.mjs';
import { settle, settleRects } from './helpers/v5-steady-2840.mjs';
import { askFriend51 } from './helpers/v5-server-2840-tree.mjs';

// ---------- 찾기 규칙(화면 없이) ----------
const PEOPLE = { woni: [/원이/, '리센느 원이'], rm: [/알엠|\(RM\)/, 'RM'] };
const opt = { people: (s) => Object.keys(PEOPLE).filter((k) => PEOPLE[k][0].test(s)), nameOf: (k) => PEOPLE[k][1] };
const row = (id, fields, extra = {}) => ({ m: { id: 'video-' + id, start: 0 }, t: { key: id }, mine: false, fields, ...extra });
const ids = (text, rows) => rank(split(text, opt), rows, opt).map((r) => r.t.key);

test('#3063 리모네 찾기 규칙: 조사와 흔한 말을 떼고, 띄어쓰기·대소문자가 달라도, 낱말 일부만 맞아도 보이며 많이 맞은 것이 위로 온다', () => {
  const rows = [row('a', { note: '윙크하는 원이' }), row('b', { note: '원이가 걷는다' }), row('c', { title: '바다에서 노래' }), row('d', { memo: '비 오는 날의 바다' }, { mine: true }), row('e', { title: 'harmony training' }), row('f', { title: '주간아 (RM)' })];
  assert.deepEqual(ids('원이가 윙크하는 장면 찾아줘', rows), ['a', 'b'], '둘 다 맞은 것이 먼저, 이름만 맞은 것도 함께');
  assert.deepEqual(ids('바다를 보여줘', rows), ['d', 'c'], '내 속마음에 적은 것이 제목보다 먼저');
  assert.deepEqual(ids('원이 우주선', rows), ['a', 'b'], '하나만 맞아도 나온다');
  assert.deepEqual(ids('우주선 잠수함', rows), [], '아무것도 안 맞으면 없다');
  assert.deepEqual(ids('rm', rows), ['f'], 'rm 이 harmony 속 글자로 걸리지 않는다');
  assert.deepEqual(split('그 영상 찾아줘', opt).words, [], '찾을 말이 없으면 없다고 안다');
  assert.deepEqual(ids('smile', [row('g', { note: '웃는 얼굴' })]), ['g'], '뜻이 같은 말');
  assert.deepEqual(ids('파도소리', [row('h', { note: '파도 소리 하나' })]), ['h'], '띄어쓰기가 달라도 찾는다');
  assert.deepEqual(ids('파도 소리', [row('i', { note: '파도 하나' }), row('h', { note: '파도 소리 하나' })]), ['h', 'i'], '일부만 맞아도 나오고 많이 맞은 것이 먼저');
  assert.deepEqual(ids('PADO', [row('j', { note: 'pado one' })]), ['j'], '대소문자가 달라도 찾는다');
  assert.deepEqual(ids('파도 우주선', [row('k', { title: '파도' }), row('h', { note: '파도 소리 하나' })]), ['h', 'k'], '같이 맞았으면 한마디에서 맞은 것이 제목보다 먼저');
  assert.deepEqual(cut('비 오는 날의 바다', split('바다', opt)), ['비 오는 날의 ', '바다', '']);
});

test('#3376 짧은 이름(뷔 · 산 · 진 · RM): 다른 낱말 속 글자에 걸리지 않고 이름으로 쓰인 것만 찾는다', () => {
  const NAMES = { v: [/뷔|\bV\b/, '방탄소년단 뷔'], rm: [/알엠|\bRM\b/i, '방탄소년단 RM'] }, ONE = { 산: ['san', '에이티즈 산'], 진: ['jin', '방탄소년단 진'] }, all = { v: '방탄소년단 뷔', rm: '방탄소년단 RM', san: '에이티즈 산', jin: '방탄소년단 진' };
  const short = { people: (s) => Object.keys(NAMES).filter((k) => NAMES[k][0].test(s)), nameOf: (k) => all[k], one: (w) => ONE[w]?.[0] || '' }, find = (text) => rank(split(text, short), rows, short).map((r) => r.t.key).sort();
  const rows = [row('부산', { note: '부산 콘서트' }), row('산책', { note: '산책하는 날' }), row('산', { note: '산이 웃는다' }), row('산이랑', { note: '산이랑 여상' }), row('산직캠', { title: '에이티즈 산 직캠' }), row('사진', { note: '사진 찍는 날' }), row('진짜', { note: '진짜 좋아' }), row('진', { note: '진은 천재' }),
    row('VVV', { title: 'VVV devil dance' }), row('V', { title: 'V Slow Dancing' }), row('뷔페', { note: '뷔페 가자' }), row('뷔나무', { title: '무대', tree: '뷔 모음' }), row('RM', { title: 'RM focus' }), row('harmony', { title: 'harmony form' }), row('적음', { title: '이름 없는 무대' }, { m: { id: 'video-tagged', start: 0, people: ['san'] } })];
  assert.deepEqual(find('산 직캠 찾아 줘'), ['산', '산이랑', '산직캠'].sort()); assert.equal(rank(split('산 직캠 찾아 줘', short), rows, short)[0].t.key, '산직캠');
  assert.deepEqual(find('진이 나오는 장면'), ['진']); assert.deepEqual(find('뷔 보여 줘'), ['V', '뷔나무'].sort()); assert.deepEqual(find('RM'), ['RM']);
  assert.deepEqual([find('사진'), find('부산'), find('산책')], [['사진'], ['부산'], ['산책']], '이름이 아닌 낱말은 전과 같다');
});

// ---------- 화면 ----------
// 서버 찾기(POST /api/public/moment-search)는 실제 공개 트리를 읽는다 — 공개 트리 다섯 순간을 세 사람으로 나눠 심는다.
const seedSearch = async (browser, server) => {
  const put = async (as, name, notes, shareId, base) => {
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce' });
    await ctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { asked: true }, tester_b: { asked: true }, tester_c: { asked: true }, tester_d: { asked: true } })); } catch {} });
    const p = await ctx.newPage();
    await p.goto(server.origin + '/auth/login?next=%2Fv5%2F&as=' + encodeURIComponent(as), { waitUntil: 'load' });
    await p.waitForFunction((n) => typeof Store === 'object' && Store.nick === n, HANDLES[as], { timeout: 20000 });
    const key = await mine(p, name, notes, base); await ctx.close();      // 같은 영상의 같은 자리는 한 줄로 합쳐지므로 자리를 다르게 심는다
    await server.publish({ subjectId: as, treeId: key, shareId, discoverable: true });
    return key;
  };
  await put('subject-b', 'B 공개', [['파도 소리 하나'], ['파도 소리 둘']], share('B'), 200);
  await put('subject-c', 'C 공개', [['파도 소리 셋'], ['파도 소리 다섯']], share('C'), 300);
  await put('subject-d', 'D 공개', [['파도 소리 넷'], ['바닷바람']], share('D'), 400);
};
const treeOf = async (server, subjectId, title) => (await server.workspace(subjectId))?.doc?.trees?.find((t) => t.title === title) || null;
const openBall = async (dev) => { await onlySeeded(dev.p); await up(dev, '/v51/'); await ballUp(dev.p); await dev.p.locator('#limoBall').click(); await dev.p.locator('#askLog .hub').waitFor({ timeout: 8000 }); };
const say = ask;
// 물어서 마지막 답에 나온 카드의 글을 모두 읽는다.
const find = async (p, text) => { const turn = await ask(p, text); await more(turn); return (await rows(turn)).map((x) => x[0]); };

test('#3063 #3213 리모네 찾기: 비공개 · 가린 순간과 트리 · 차단한 사람은 나오지 않고, 담기는 고른 트리로만', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  // #3213 답이 묶음 셋에서 한 답의 카드로 바뀌어, 묶음 대신 카드의 글을 센다. 실패와 다시 시도 · 없는 것은 limofind 시험이 본다.
  const server = await start(), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const b = await device(browser, server.origin, { width: 1366, as: 'subject-b' });
  await mine(b.p, '나만 보는 트리', [['파도 소리 비밀']]); await b.ctx.close();
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  const key = await mine(p, '내 바다', [['파도 소리 내 것', '나만의 조개 메모'], ['파도 소리 뺀 것', '', true]]);
  await server.publish({ subjectId: 'subject-a', treeId: key, shareId: share('A') });      // 내 공개 트리는 내가 찾을 때 서버가 뺀다
  await seedSearch(browser, server);
  const bTree = await treeOf(server, 'subject-b', 'B 공개'), bFirst = bTree.moments.find((m) => m.note === '파도 소리 하나'), bSecond = bTree.moments.find((m) => m.note === '파도 소리 둘');
  const api = (method, path, body) => p.evaluate(async ({ method, path, body }) => (await fetch(path, { method, headers: { 'content-type': 'application/json', 'idempotency-key': 'limo-' + Math.random().toString(36).slice(2) + '-key' }, ...(body ? { body: JSON.stringify(body) } : {}) })).status, { method, path, body });
  await openBall(dev);
  let got = await find(p, '파도 소리'); assert.equal(got[0], '파도 소리 내 것', '내 순간이 먼저');
  assert.deepEqual([...got].sort(), ['파도 소리 내 것', '파도 소리 넷', '파도 소리 다섯', '파도 소리 둘', '파도 소리 셋', '파도 소리 하나'], '뺀 순간 · 남의 비공개 트리는 없고 내 공개 트리는 한 번만');
  assert.equal(server.calls.some((c) => c.path.includes('/ai-assist/ask')), false, '찾기는 AI 를 부르지 않는다');
  // 순간 하나와 트리 하나를 가린다.
  assert.equal(await api('PUT', '/api/community/me/viewer-hides/moment/' + encodeURIComponent(bFirst.id), { title: '', at: 1 }), 200);
  assert.equal(await api('PUT', '/api/community/me/viewer-hides/tree/' + share('D'), { title: '', at: 1 }), 200);
  await openBall(dev); got = await find(p, '파도 소리');
  assert.deepEqual([...got].sort(), ['파도 소리 내 것', '파도 소리 다섯', '파도 소리 둘', '파도 소리 셋'], '가린 순간과 트리는 없다');
  // 보이는 동안 차단하면 그 줄이 바로 빠지고, 다시 찾아도 없다.
  await p.evaluate(() => { const send = window.fetch; window.fetch = (u, o) => (String(u).endsWith('/people/tester_c/block') ? Promise.resolve(new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } })) : send(u, o)); Safe.open({ kind: 'lovee', shareId: '', who: 'tester_c', text: 'tester_c' }); });
  await p.locator('#safe .sfRow.stop').click(); await p.locator('#askYes').click();
  await p.waitForFunction(() => !document.getElementById('askLog').innerText.includes('파도 소리 셋'), null, { timeout: 5000 });
  got = await find(p, '파도 소리'); assert.deepEqual([...got].sort(), ['파도 소리 내 것', '파도 소리 둘'], '차단한 사람은 없다');
  // 바로 가기: 그 공개 트리의 그 순간이 열린다.
  await p.locator('#askLog .akTurn.assistant').last().locator('.akCards button', { hasText: '파도 소리 둘' }).click();
  await p.waitForFunction(({ shareId, id }) => new URLSearchParams(location.search).get('t') === shareId && TreePage.now?.momentKey === id && TreePage.now?.note === '파도 소리 둘', { shareId: share('B'), id: bSecond.id }, { timeout: 10000 });
  assert.deepEqual(dev.errors, []);
});

test('#3063 #3376 리모네 손님: 구석의 친구를 누르면 로그인 안내가 뜨고, 회원의 목록이나 AI 를 부르지 않는다', { skip: REQUIRE ? false : skip, timeout: 60000 }, async (t) => {
  // 디자인 11판: AI 가 켜져 있으면 손님에게는 창 대신 로그인 안내가 먼저 뜬다. AI 가 꺼져 있을 때의 손님 찾기는 limofind 시험이 본다.
  const server = await start(), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); }); server.assist.enabled = true;
  const dev = await page(browser, server.origin, { width: 390 }), { p } = dev; await up(dev, '/v51/'); await ballUp(p); const n = server.calls.length;
  await p.locator('#limoBall').click(); await p.locator('#join[open]').waitFor(); assert.match(await p.locator('#joinSay').textContent(), /^“.+”$/); assert.equal(await p.locator('#askBox').isVisible(), false);
  assert.deepEqual(server.calls.slice(n).filter((c) => /public\/moments$|workspace|ai-assist\/ask/.test(c.path)), []); assert.deepEqual(dev.errors, []);
});

test('#3063 리모네와 묻기는 한 대화: 어디서 열어도 이어지고 함께 뜨지 않으며, 나가거나 회원이 바뀌면 화면에서 사라진다', { skip: REQUIRE ? false : skip, timeout: 90000 }, async (t) => {
  const server = await start(), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  Object.assign(server.assist, { enabled: true, mode: 'ok', chunks: ['<b>첫</b> 대답'], gap: 5 });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await mine(p, '내 바다', [['파도 소리 내 것', '나만의 조개 메모']]);
  await openBall(dev); assert.deepEqual(await find(p, '조개 보여 줘'), ['파도 소리 내 것'], '내 속마음에서도 찾는다');
  // 같은 칸에 적는다. 읽고 써야 하는 부탁만 AI 로 간다.
  await say(p, '첫 물음에 글 써 줘'); const talk = () => p.locator('#askLog .akTurn .akText').allTextContents();
  assert.equal((await talk()).at(-1), '<b>첫</b> 대답', '글자로만'); assert.equal(JSON.stringify(server.assist.asked.at(-1)).includes('나만의'), false, '메모는 AI 에게 가지 않는다');
  // 머리줄의 [AI]: 같은 창이 크게 되고 대화가 이어진다. 한 번 더 누르면 닫힌다.
  const had = await p.locator('#askLog .akTurn').count(); await p.locator('#aiGo').click(); assert.deepEqual(await p.evaluate(() => [Ask51.on, Ask51.size, document.getElementById('askBox').classList.contains('ak-right')]), [true, 'big', true]);
  assert.equal(await p.locator('#askLog .akTurn').count(), had, '크게 해도 같은 대화');
  await say(p, '둘째 물음에 글 써 줘'); const hist = server.assist.asked.at(-1).history; assert.ok(hist.some((x) => /첫 물음/.test(x.content)), '앞 문답을 이어 보낸다'); assert.equal(JSON.stringify(server.assist.asked.at(-1)).includes('나만의'), false);
  await p.locator('#aiGo').click(); assert.equal(await p.evaluate(() => Ask51.on), false);
  // 다시 열면 첫 화면이고, 하던 대화는 [아까 대화 이어서] 로 돌아간다.
  await ballUp(p); await p.locator('#limoBall').click(); await p.locator('.hub').waitFor(); assert.deepEqual([await p.evaluate(() => Ask51.size), await p.locator('#askLog .akTurn').count()], ['small', 0]);
  const back = p.locator('#askLog button', { hasText: '아까 대화 이어서' }); await back.click(); assert.equal(await p.locator('#askLog .akTurn').count(), had + 2);
  await p.locator('#askHome').click(); await p.locator('.hub').waitFor(); await back.click(); assert.equal(await p.locator('#askLog .akTurn').count(), had + 2);
  // 나가기: 지난 대화는 이 기기에 그 회원 몫으로만 남고(#3213) 화면에서는 사라진다.
  await p.locator('#askClose').click(); await p.evaluate(() => Store.leave());
  assert.equal(await p.locator('#askLog .akTurn').count(), 0);
  // 다른 회원으로 바뀐 채 이 창에서 찾으면: 앞사람의 것은 보이지 않는다.
  await up(dev, '/auth/login?next=%2Fv51%2F'); await ballUp(p); await p.locator('#limoBall').click(); assert.equal((await find(p, '조개 보여 줘')).length, 1);
  await dev.ctx.addCookies([{ name: 'lt5test', value: 'subject-b', url: server.origin }]);
  await p.locator('#askInput').fill('조개 보여 줘'); await p.locator('#askInput').press('Enter');
  await p.waitForFunction(() => !document.getElementById('askLog').innerText.includes('파도 소리 내 것'), null, { timeout: 8000 });
  assert.deepEqual(dev.errors, []);
});

test('#3063 #3213 리모네 친구: 끌면 가장자리에 붙어 기억하고, 자판으로 여닫고, 재생기와 아래 메뉴 위에는 없다', { skip: REQUIRE ? false : skip, timeout: 150000 }, async (t) => {
  const server = await start(), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  await seedSearch(browser, server);
  const seed = await device(browser, server.origin, { width: 1366 }), key = await mine(seed.p, '내 바다', [['파도 하나'], ['파도 둘'], ['파도 셋']]); await seed.ctx.close();
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await up(dev, '/v51/space'); await ballUp(p);
  // 끌기: 왼쪽 가운데쯤에 놓으면 왼쪽 가장자리에 붙고, 새로 열어도 그 자리다.
  const a = await box(p, '#limoBall'); await p.mouse.move(a.x + 30, a.y + 30); await p.mouse.down(); await p.mouse.move(500, 500, { steps: 6 }); await p.mouse.move(200, 560, { steps: 4 }); await p.mouse.up();
  const l = await box(p, '#limoBall'); assert.equal(Math.round(l.x), 12); assert.ok(Math.abs(l.y - 530) < 100, '놓은 가장자리의 가까운 안전한 높이 ' + l.y); assert.equal(await p.evaluate(()=>{const r=document.getElementById('limoBall').getBoundingClientRect();return [...document.querySelectorAll('button,a[href],input,textarea,select')].filter(e=>e.id!=='limoBall'&&e.getClientRects().length).some(e=>{const b=e.getBoundingClientRect();return Math.min(b.width,b.height)<88&&b.width&&b.height&&r.left<b.right&&r.right>b.left&&r.top<b.bottom&&r.bottom>b.top})}),false,'내 트리 등 작은 단추를 덮지 않는다'); assert.equal(await p.evaluate(() => Ask51.on), false, '끌고 놓은 것은 누른 것이 아니다');
  await up(dev, '/v51/space'); await ballUp(p); const again = await box(p, '#limoBall'); assert.ok(Math.abs(again.x - l.x) < 2 && Math.abs(again.y - l.y) < 20, '자리를 기억한다');
  // 자판: Enter 로 열고 Esc 로 닫으면 친구에게 돌아온다.
  await p.locator('#limoBall').focus(); await p.keyboard.press('Enter'); await p.locator('#askBox:not([hidden])').waitFor(); assert.equal(await p.evaluate(() => document.getElementById('askBox').contains(document.activeElement)), true);
  await p.keyboard.press('Escape'); await p.waitForFunction(() => document.getElementById('askBox').hidden && document.activeElement.id === 'limoBall', null, { timeout: 3000 });
  // 크게: 러브트리가 비켜서고, 양쪽으로 옮기고, 작게 돌아온다. 넘침 0.
  await up(dev, '/v51/tree?t=' + key); await p.waitForTimeout(900); assert.equal(await p.evaluate(() => !!document.getElementById('limoBall').getClientRects().length), false, '옮긴 자리가 재생기와 겹치는 화면에서만 숨는다');
  await p.evaluate(() => localStorage.removeItem('lt72.limoSpot')); await up(dev, '/v51/tree?t=' + key); await p.waitForFunction(()=>!!globalThis.Pal51?.layer?.isConnected&&!Pal51.layer.hidden&&getComputedStyle(Pal51.layer.querySelector('.palMe')).opacity==='1'); assert.equal(await p.locator('#limoBall').isVisible(), false); await p.evaluate(()=>{if(!Pal51.layer.querySelector('.palTalk').hidden)Pal51.poke();Pal51.poke()}); await p.getByRole('button',{name:'덕질친구에게 묻기',exact:true}).click(); await p.locator('#askBox:not([hidden])').waitFor();
  for (const [side, id] of [['right', '#askBig'], ['left', '#askSide']]) {
    await p.locator(id).click();
    await settleRects(p, ['#askBox', '#myhome', '#homeTop'], { label: side + ' 묻기 창 자리' });
    const got = await p.evaluate(() => { const b = document.getElementById('askBox').getBoundingClientRect(), m = document.getElementById('myhome').getBoundingClientRect(); return { gap: Math.max(b.left, m.left) >= Math.min(b.right, m.right) - 1, all: Math.round(b.width + m.width), wide: document.documentElement.scrollWidth, out: [...document.querySelectorAll('#homeTop button,#treePage button')].filter((e) => e.getClientRects().length).filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.left < m.left - 1 || r.right > m.right + 1); }).map((e) => e.id || e.textContent) }; });
    assert.deepEqual(got, { gap: true, all: 1366, wide: 1366, out: [] }, side);
  }
  await p.locator('#askBig').click(); assert.equal(await p.evaluate(() => document.documentElement.dataset.limoSide || ''), ''); await p.keyboard.press('Escape');
  assert.deepEqual(dev.errors, []);

  // 크기마다: 넓은 화면의 친구는 디자인의 자리(오른쪽 아래)에 있고 스스로 비키지 않는다(#3213). 휴대폰에서는 단추를 덮지 않는 빈자리에 제 크기나 44px 로 앉는다(corner). 재생기 위에는 없다 — 겹치는 화면에서는 숨는다. 아래 메뉴도 덮지 않는다.
  for (const [w, h] of [[360, 740], [390, 844], [768, 1024], [1366, 768], [740, 360], [844, 390]]) {
    const d = await device(browser, server.origin, { width: w }), q = d.p, tag = w + '×' + h; await q.setViewportSize({ width: w, height: h });
    // 11판의 나의 공간은 메뉴와 빠진 사람이 첫 화면을 채운다. 가장 좁은 폭(360)에는 단추를 덮지 않는 빈자리가 없어, 정한 규칙대로 친구가 나오지 않는다
    for (const path of ['/v51/', '/v51/moments', '/v51/space', '/v51/tree?t=' + key]) {
      await up(d, path);
      const alone = path.includes('tree'), full = w === 360 && path.includes('space'), mustShow = h > 500 && !alone && !full, frames = w <= 760 ? 48 : 9;      // 휴대폰은 limoseat 이 고른 뒤 settle() 타이머(최대 0.4초)까지 기다린다
      await settle(q, (must) => { const b = document.getElementById('limoBall'); if (!b) return null; if (must && (b.hidden || !b.getClientRects().length)) return null; const r = b.getBoundingClientRect(), m = document.getElementById('menu'); return [b.hidden ? 1 : 0, r.left, r.top, r.width, r.height, ...(m ? [m.getBoundingClientRect().top, m.getBoundingClientRect().height] : [])]; }, mustShow, { label: tag + ' ' + path + ' 친구 자리', frames });
      if (path.includes('tree')) {
        await q.evaluate(() => { document.getElementById('seePlay').click(); });
        await q.waitForFunction(() => !!document.querySelector(':is(#seeStage,#pkCard) iframe'), null, { timeout: 8000 });
        await settle(q, (must) => { const b = document.getElementById('limoBall'); if (!b) return null; if (must && (b.hidden || !b.getClientRects().length)) return null; const r = b.getBoundingClientRect(), f = document.querySelector(':is(#seeStage,#pkCard) iframe')?.getBoundingClientRect(); return [b.hidden ? 1 : 0, r.left, r.top, r.width, r.height, ...(f ? [f.left, f.top, f.width, f.height] : [])]; }, mustShow, { label: tag + ' ' + path + ' 재생기와 친구 자리', frames });
      }
      const at = () => q.evaluate(() => { const b = document.getElementById('limoBall'), r = b.getBoundingClientRect(); if (!b.getClientRects().length) return null; const hit = [...document.querySelectorAll('iframe,#seeStage,#menu')].filter((e) => e.getClientRects().length).filter((e) => { const x = e.getBoundingClientRect(); return x.width > 1 && x.height > 1 && x.left < r.right && x.right > r.left && x.top < r.bottom && x.bottom > r.top; }).map((e) => e.id || e.tagName); return { spot: [r.width, innerWidth - r.right, innerHeight - r.bottom].map(Math.round), hit }; });
      const got = await at(), small = w <= 760, tree = path.includes('tree');
      if (mustShow) assert.ok(got, tag + ' ' + path + ' 보인다'); if (alone && h > 500) { assert.equal(got, null, tag + ' 휴대폰의 트리 화면에는 안내하는 친구만 있다'); if(w<=760){assert.ok(await q.locator('#pkPal').isVisible()); await askFriend51(q);}else{await q.waitForFunction(()=>!!globalThis.Pal51?.layer?.isConnected&&!Pal51.layer.hidden&&getComputedStyle(Pal51.layer.querySelector('.palMe')).opacity==='1'); await q.evaluate(()=>{if(!Pal51.layer.querySelector('.palTalk').hidden)Pal51.poke();Pal51.poke()}); await q.getByRole('button',{name:'덕질친구에게 묻기',exact:true}).click();} await q.locator('#askBox:not([hidden])').waitFor(); await q.locator('#askClose').click(); } if (got) { if (small) { assert.deepEqual(got.hit, [], tag + ' ' + path); assert.ok([tree || path === '/v51/' ? 52 : 60, 44].includes(got.spot[0]) && Math.min(...got.spot.slice(1)) >= 6, tag + ' ' + path + ' 친구 ' + got.spot); } else assert.deepEqual(got, { spot: [tree ? 56 : path === '/v51/' ? 62 : 70, tree ? 10 : 18, 16], hit: [] }, tag + ' ' + path + ' 친구'); }
      // 굴려서 재생기가 친구 자리로 와도 그 위에 얹히지 않는다.
      if (tree) for (let y = 0; y <= 900; y += 90) { await q.evaluate((y) => { for (const e of [document.scrollingElement, document.getElementById('treePage'), document.getElementById('myhome')]) if (e) e.scrollTop = y; }, y); await q.waitForTimeout(60); const g = await at(); assert.deepEqual(g?.hit || [], [], tag + ' 굴림 ' + y); }
    }
    await q.evaluate(() => Ask51.open('small')); await q.locator('#askLog .hub').waitFor(); assert.ok((await find(q, '파도 소리')).length >= 5);      // #3213 재생기 위로 떠도 되고 그동안 영상을 멈춘다(aihub-b)
    for (const which of ['찾은 것', '첫 화면', '크게']) {
      if (which === '첫 화면') { await q.locator('#askHome').click(); await q.locator('#askLog .hub').waitFor(); await q.waitForTimeout(300); }
      if (which === '크게') { if (!await q.locator('#askBig').isVisible()) continue; await q.locator('#askBig').click(); await q.waitForTimeout(300); }
      await audit(q, which);
    }
    assert.deepEqual(d.errors, [], tag); await d.ctx.close();
  }
});

test('#3213 함께 보내기: 처음은 꺼짐이고 켠 것은 이 기기에 회원마다 기억하며, 켜도 메모는 어떤 요청에도 없다', { skip: REQUIRE ? false : skip, timeout: 90000 }, async (t) => {
  const server = await start(), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); }); Object.assign(server.assist, { enabled: true, screen: true, mode: 'ok', chunks: ['답'], gap: 5 });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, sent = []; const key = await mine(p, '내 바다', [['파도 하나', '숨긴조개말'], ['파도 둘', '숨긴조개말 둘']]); p.on('request', (r) => sent.push(decodeURIComponent(r.url()) + ' ' + (r.postData() || '')));
  const open = async (path) => { await up(dev, path); await p.evaluate(() => Ask51.open('big')); await p.locator('#askLog .hub').waitFor({ timeout: 8000 }); await p.waitForFunction(() => Ask51.engine); await p.locator('#askInput').fill('설명해 줘'); await p.locator('#askTaste').waitFor(); }, on = () => p.evaluate(() => ['askSee', 'askTaste'].map((id) => document.getElementById(id).getAttribute('aria-pressed')));
  await open('/v51/tree?t=' + key); assert.deepEqual(await on(), ['false', 'false'], '처음은 꺼짐'); await p.locator('#askSee').click(); await p.locator('#askTaste').click(); await p.waitForFunction(() => localStorage.getItem('lt72.askWith.subject-a'));
  await open('/v51/tree?t=' + key); await p.waitForFunction(() => document.getElementById('askTaste').getAttribute('aria-pressed') === 'true', null, { timeout: 5000 }); assert.deepEqual(await on(), ['true', 'true'], '새로 열어도 켜져 있다');
  await say(p, '이 장면이 왜 좋은지 설명해 줘'); assert.equal(server.assist.asked.length, 1); await p.evaluate(() => Ask51.front()); await say(p, '조개 찾아 줘'); await p.waitForTimeout(400);
  assert.deepEqual(sent.filter((x) => x.includes('숨긴조개말') && !/\/api\/v5\/tree-extras/.test(x)), [], '내 트리에 메모를 저장하는 길 말고는 어떤 요청에도 없다');
  // 다른 회원은 꺼진 채로 시작하고, 앞사람이 켠 것은 그대로 남는다.
  await dev.ctx.addCookies([{ name: 'lt5test', value: 'subject-b', url: server.origin }]); await open('/v51/'); await p.waitForTimeout(600); assert.deepEqual(await on(), ['false', 'false'], '회원마다 따로'); assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('lt72.askWith.subject-a'))), { see: true, tell: true });
  assert.deepEqual(dev.errors, []);
});

test('#3063 리모네 글자 대비 4.5 이상: 두 밝기 × 일곱 친구', { skip: REQUIRE ? false : skip, timeout: 60000 }, async (t) => {
  const server = await start(), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  await seedSearch(browser, server);
  const dev = await device(browser, server.origin, { width: 390 }), { p } = dev; await mine(p, '내 바다', [['파도 하나']]);
  await up(dev, '/v51/'); await p.evaluate(() => Ask51.open('small')); await p.locator('.hub').waitFor(); assert.ok((await find(p, '파도')).length > 0);
  const low = await p.evaluate(() => {
    const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), rgb = (v) => { c.clearRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); const d = c.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
    const mix = (a, b) => a.slice(0, 3).map((v, i) => v * a[3] + b[i] * (1 - a[3])), lum = (v) => { const [r, g, b] = v.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const out = [], root = document.documentElement;
    for (const theme of ['dark', 'light']) for (const id of Brand.ids) {
      root.dataset.theme = theme; Brand.fix(id);
      for (const e of document.querySelectorAll('#askBox *')) {
        if (!e.getClientRects().length || e.closest('svg') || ![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
        const up = []; for (let n = e; n && n.nodeType === 1; n = n.parentElement) { up.push(rgb(getComputedStyle(n).backgroundColor)); if (up.at(-1)[3] === 1) break; }
        const back = up.reverse().reduce((b, a) => mix(a, b), [0, 0, 0]), text = mix(rgb(getComputedStyle(e).color), back), [a, b] = [lum(text), lum(back)].sort((x, y) => y - x), r = (a + 0.05) / (b + 0.05);
        if (r < 4.5) out.push([theme, id, e.className || e.tagName, e.textContent.slice(0, 12), r.toFixed(2)].join(' '));
      }
    }
    return [...new Set(out)];
  });
  assert.deepEqual(low, []); assert.deepEqual(dev.errors, []);
});

test('#3063 리모네 찾기는 앞 찾기가 늦게 와도 섞이지 않고, 찾은 말을 주소·기록에 남기지 않는다', { skip: REQUIRE ? false : skip, timeout: 60000 }, async (t) => {
  // #3213 대화처럼 쌓이는 답으로 바뀌어 앞 물음도 남는다. 새 대화로 비운 뒤에 온 답은 붙지 않아야 한다.
  const server = await start(), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  await seedSearch(browser, server);
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await openBall(dev);
  const seen = [], gate = Promise.withResolvers();
  let slow = 0;
  await p.route('**/api/public/moment-search', async (route) => {
    const r = route.request(), url = new URL(r.url());
    seen.push([r.method(), url.pathname + url.search]);
    if (r.postData()?.includes('우주선')) {
      slow++;
      await gate.promise;
    }
    await route.continue();
  });
  const before = await p.evaluate(() => [location.href, history.length]);
  // 회원 확인에 걸린 시간이 아니라 첫 요청 자체를 기다린다. 새 답이 보일 때까지 앞 요청은 놓지 않는다.
  let first;
  try {
    await p.locator('#askInput').fill('우주선 잠수함');
    [first] = await Promise.all([
      p.waitForRequest((r) => r.url().endsWith('/api/public/moment-search') && r.postData()?.includes('우주선')),
      p.locator('#askInput').press('Enter'),
    ]);
    await p.locator('#askNew').click();
    await p.locator('.hub').waitFor();
    const got = await find(p, '파도 소리');
    assert.equal(got.length, 5);
    assert.equal(slow, 1);
  } finally { gate.resolve(); }
  const late = await first.response();
  assert.equal(late?.status(), 200, '기대값: 앞 찾기도 실제로 답을 받는다');
  await late.finished();
  await p.waitForTimeout(1000);
  assert.equal(slow, 1);
  assert.equal(await p.locator('#askLog .akTurn.assistant').count(), 1, '늦게 온 앞 답은 붙지 않는다');
  assert.equal((await p.locator('#askLog').innerText()).includes('우주선'), false);
  assert.ok(seen.length >= 2 && seen.every(([m, u]) => m === 'POST' && u === '/api/public/moment-search'), '찾기는 POST 본문으로만 보낸다');
  assert.deepEqual(await p.evaluate(() => [location.href, history.length]), before); assert.equal(await p.locator('#askInput').inputValue(), '', '보낸 뒤 입력 칸을 비운다'); assert.deepEqual(dev.errors, []);
});

test('#3063 리모네 찾기 390·768·1366: 결과와 빈 결과, 누름 칸 44px·넘침 0', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  // #3213 창이 재생기를 덮는 동안은 영상을 멈추기로 정해져 덮는지 대신 aihub-b 시험이 멈춤과 이어짐을 본다. 보이는 크기는 디자인대로 두어 누름 칸은 넓힌 칸까지 잰다.
  const server = await start(), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  await seedSearch(browser, server);
  for (const [width, height] of [[390, 844], [768, 1024], [1366, 768]]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev; await p.setViewportSize({ width, height }); await openBall(dev);
    assert.equal((await find(p, '파도 소리')).length, 5); await audit(p, '결과'); assert.deepEqual(await find(p, '우주선 잠수함'), [], '없는 것은 지어내지 않는다'); await audit(p, '빈 결과'); assert.deepEqual(dev.errors, [], width + ' 화면·콘솔 오류 0'); await dev.ctx.close();
  }
});
