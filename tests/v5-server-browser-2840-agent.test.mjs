// 에이전트(#3376, 디자인 11판): 머리줄 → 들판에서 시키기 → 일곱 친구가 물어 옴 → 나무와 대화창 → 내 트리에 심기. 유튜브는 대역이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { auditHitOwners } from './helpers/v5-server-2840.mjs';
import { opts, start, visitor, until, trees, local } from './helpers/v51-vip.mjs';

const ready = (p) => until(p, () => /\d/.test(document.querySelector('.crate small')?.textContent || ''));
const field = async (p, origin, search = '?who=heart&mode=light') => { await p.goto(origin + '/v51/agent/' + search, { waitUntil: 'load' }); await ready(p); };
const order = async (p, text) => { await p.locator('#i').fill(text); await p.locator('#go').click(); };
const fetched = (p) => p.locator('.vd').first().waitFor().then(() => until(p, () => document.body.classList.contains('fin') && document.querySelectorAll('#act .vd').length > 0));
const words = (p) => p.locator('#log .b.ro').allTextContents();
const heard = (p, text) => until(p, (text) => [...document.querySelectorAll('#log .b.ro')].some((b) => b.textContent.includes(text)), text);
const asked = (p) => until(p, () => document.querySelectorAll('#quick:not([hidden]) .q').length > 0);
const tap = (p, name) => p.locator('#quick .q').filter({ hasText: name }).click();
// 재생기가 200x200 이상이고 그 위에 아무것도 없는가
const clear = (p) => p.evaluate(() => { const f = document.querySelector('#scr iframe, #screen iframe'), r = f.getBoundingClientRect(), pts = []; for (const x of [.03, .5, .97]) for (const y of [.04, .5, .96]) pts.push(document.elementFromPoint(r.left + r.width * x, r.top + r.height * y) === f); return { big: r.width >= 200 && r.height >= 200, free: pts.every(Boolean), inside: r.left >= -.5 && r.right <= innerWidth + .5 }; });
const OK = { big: true, free: true, inside: true };

test('#3376 머리줄의 [에이전트]: 761 · 900 · 1024 · 1366 에서 옆과 겹치지 않고, 휴대폰은 AI 옆에 있으며, 다른 말에는 없다. [이전]은 보던 자리로', opts(150000), async (t) => {
  const { browser, origin } = await start(t);
  for (const width of [761, 900, 1024, 1366, 390]) {
    const { ctx, p, errors } = await visitor(browser, origin, { as: 'subject-a', width }), tag = width + ': ';
    await p.goto(origin + '/v51/play?c=love', { waitUntil: 'load' }); await until(p, () => document.documentElement.classList.contains('up') && !!document.getElementById('aiGo'));
    const got = await p.evaluate(async () => {
      await document.fonts.ready; await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
      const top = document.getElementById('homeTop'), l = [...document.querySelectorAll('#homeTop #menu button'), ...[...top.children].filter((e) => e.id !== 'menu')].filter((e) => e.getClientRects().length).map((e) => [e.id || e.dataset.do || e.className, e.getBoundingClientRect()]), hit = [];
      for (const [i, [a, x]] of l.entries()) for (const [b, y] of l.slice(i + 1)) if (x.right > y.left + .6 && y.right > x.left + .6) hit.push(a + ' · ' + b);
      return { hit, wide: document.documentElement.scrollWidth > innerWidth, out: l.filter(([, r]) => r.right > innerWidth || r.left < 0).map(([n]) => n), seen: [...document.querySelectorAll('[data-do=agent]')].filter((e) => e.getClientRects().length).map((e) => [e.id, e.textContent]) };
    });
    assert.deepEqual(got, { hit: [], wide: false, out: [], seen: [[width < 761 ? 'agentGo' : '', '에이전트']] }, tag);
    const from = p.url(); await p.locator(width < 761 ? '#agentGo' : '#menu [data-do=agent]').click(); await p.waitForURL('**/v51/agent/?who=*'); await ready(p);
    const hits = await p.evaluate(auditHitOwners, { within: 'body', skip: '.lm' }); assert.deepEqual([hits.misses, hits.small], [[], []], tag + '누름 칸 44');
    await p.locator('#back').click(); await p.waitForURL(from); assert.deepEqual(errors, []); await ctx.close();
  }
  const { ctx, p } = await visitor(browser, origin, { as: 'subject-a' }); await p.evaluate(() => localStorage.setItem('lt72.lang', 'en')); await p.goto(origin + '/v51/play', { waitUntil: 'load' }); await until(p, () => document.documentElement.classList.contains('up')); assert.equal(await p.locator('[data-do=agent]').count(), 0); await ctx.close();
});

test('#3376 에이전트: 자료는 열 때 나눠 받고, 물어 온 것이 그대로 나무에 걸리며, 심으면 서버의 내 트리에 있다. [이전]은 나무 → 들판 → 보던 자리', opts(180000), async (t) => {
  const { server, browser, origin } = await start(t);
  for (const width of [1366, 390]) {
    const { ctx, p, errors } = await visitor(browser, origin, { as: width === 390 ? 'subject-b' : 'subject-a', width }), box = [], out = [];
    p.on('request', (r) => { const u = new URL(r.url()); if (/\/agent\/box\//.test(u.pathname)) box.push(u.pathname.split('/').at(-1)); if (/\/api\//.test(u.pathname) || !/^(127\.0\.0\.1|i\.ytimg\.com|www\.youtube\.com)$/.test(u.hostname)) out.push(u.pathname); });
    await p.goto(origin + '/v51/play', { waitUntil: 'load' }); await until(p, () => document.documentElement.classList.contains('up')); assert.deepEqual(box, [], '에이전트를 열기 전에는 자료를 받지 않는다');
    await p.locator(width < 761 ? '#agentGo' : '#menu [data-do=agent]').click(); await p.waitForURL('**/v51/agent/?who=*'); await ready(p); assert.deepEqual(box, ['head.json'], '열 때는 상자의 수만 받는다'); await p.locator('#i').focus(); await until(p, () => performance.getEntriesByType('resource').some((r) => /box\/text\.json/.test(r.name))); assert.deepEqual(box, ['head.json', 'text.json'], '찾을 글은 적으려 할 때 받는다');
    out.length = 0; await order(p, '에이티즈 산 직캠'); await fetched(p); assert.ok(box.length > 2 && box.length <= 9 && box.filter((x) => x === 'text.json').length === 1, '고른 영상이 든 조각만 받는다: ' + box); assert.deepEqual(out, [], '시키는 말은 어디로도 보내지 않는다');
    // 하나를 눌러 보는 동안에는 넘어가지 않고, 재생기 위에는 아무것도 없다
    await p.locator('.vd').first().click(); await p.locator('#scr iframe').waitFor(); assert.deepEqual(await clear(p), OK, width + ' 들판의 재생기'); await p.locator('#pC').click();
    const picked = await p.locator('#act .vd img').evaluateAll((l) => l.map((i) => i.src.split('/')[4])); await p.locator('#done .big').click(); await p.waitForURL('**/v51/agent/tree/?bag=1*'); await asked(p);
    assert.deepEqual((await p.locator('.mo').evaluateAll((l) => l.map((b) => b.dataset.id))).sort(), [...picked].sort(), '물어 온 것이 그대로 걸린다'); assert.equal((await trees(server, width === 390 ? 'subject-b' : 'subject-a')).length, 0, '심기 전에는 서버에 없다');
    const hits = await p.evaluate(auditHitOwners, { within: 'body', skip: '.mo,.li' });      // 대화창을 밀면 목록의 줄은 손잡이 밑으로 말려 들어간다 assert.deepEqual([hits.misses, hits.small], [[], []], width + ' 나무의 누름 칸');
    await p.locator('.mo').first().click(); await p.locator('#screen iframe').waitFor(); assert.deepEqual(await clear(p), OK, width + ' 나무의 재생기');
    // 언덕은 누름을 받지 않는 그림이라 위의 검사에 걸리지 않는다: 나무 칸 안에서 잘리고 그 칸이 재생기와 겹치지 않아야 한다
    assert.deepEqual(await p.evaluate(() => { const b = document.getElementById('tbox'), t = b.getBoundingClientRect(), s = document.getElementById('screen').getBoundingClientRect(); return [getComputedStyle(b).overflow, !b.getClientRects().length || t.left >= s.right - .5 || t.top >= s.bottom - .5]; }), ['hidden', true], width + ' 언덕이 재생기를 덮지 않는다');
    await p.locator('#dx').click(); assert.equal(await p.locator('#screen iframe').count(), 0);
    await tap(p, '더 찾아와'); await until(p, (n) => document.querySelectorAll('.mo').length === n, picked.length + 3); await asked(p);
    await order(p, '되돌려'); await heard(p, '가지를 내렸어'); assert.equal(await p.locator('.mo').count(), picked.length);
    await order(p, '내 트리에 심어 줘'); await heard(p, "심었어! '에이티즈 산 직캠' 트리가 생겼어."); const mine = await trees(server, width === 390 ? 'subject-b' : 'subject-a'); assert.deepEqual([mine.length, mine[0].moments.length], [1, picked.length]); for (const id of picked) assert.ok(JSON.stringify(mine[0]).includes(id));
    assert.equal(await p.locator('#log a.btn').last().getAttribute('href'), '/v51/tree?t=' + encodeURIComponent(mine[0].id));
    await p.locator('#back').click(); await p.waitForURL('**/v51/agent/'); await ready(p); await p.locator('#back').click(); await p.waitForURL('**/v51/play'); assert.deepEqual(errors, []); await ctx.close();
  }
});

test('#3376 에이전트의 심기: 손님의 것은 초안에 두고, 저장하지 못하면 심었다고 말하지 않는다. 없는 것은 없다고 말한다', opts(150000), async (t) => {
  const { server, browser, origin } = await start(t), G = await visitor(browser, origin), g = G.p;
  await field(g, origin); await order(g, '쀍뛟쒉'); await until(g, () => /아직 러브트리에 없는.*로그인하면/.test(document.getElementById('hint').textContent)); assert.deepEqual([await g.locator('.vd').count(), await g.locator('#done button').allTextContents()], [0, ['다른 걸 시키기']]);
  await order(g, '르세라핌 안무 세 개'); await fetched(g); await g.locator('#done button').filter({ hasText: '내 트리에 심기' }).click(); await g.locator('#done a').filter({ hasText: '들어가서 내 트리로 만들기' }).waitFor();
  const draft = JSON.parse(await local(g, 'lt72.draft')); assert.deepEqual([draft.guest, draft.moments.length], [true, 3]); assert.equal(await g.locator('#done a').getAttribute('href'), '/v51/new'); assert.deepEqual(G.errors, []);
  const { p, errors } = await visitor(browser, origin, { as: 'subject-a' }); await p.goto(origin + '/v51/agent/tree/?q=' + encodeURIComponent('방탄 콘서트 직캠 두 개'), { waitUntil: 'load' }); await asked(p);
  await p.route('**/api/**', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":{"code":"server_busy"}}' })); await tap(p, '내 트리에 심어 줘'); await heard(p, '지금은 심지 못했어'); assert.equal((await words(p)).some((x) => /심었어|심어 뒀어/.test(x)), false); assert.equal((await trees(server, 'subject-a')).length, 0); assert.deepEqual(errors, []);
});

test('#3376 주소를 주면 우리 서버의 찾기로 같은 때의 그 사람만 고른다. 찾기는 한 번이고, 손님과 횟수가 끝난 사람에게는 까닭을 말한다', opts(150000), async (t) => {
  const { browser, origin } = await start(t), ASK = 'https://youtu.be/aaaaaaaaaaa 이때 여상이 다 골라 줘', M = await visitor(browser, origin, { as: 'subject-a' }), { p } = M, asks = [];
  const it = (videoId, title, durationSeconds = 200) => ({ videoId, title, durationSeconds, channelTitle: 'x' }); let limit = false;
  await p.route('**/api/youtube/**', (r) => { const u = new URL(r.request().url()); asks.push(u.pathname + '|' + (u.searchParams.get('q') || u.searchParams.get('v'))); return u.pathname.endsWith('oembed') ? r.fulfill({ json: { title: '261218 에이티즈 여상 WORK 직캠' } }) : limit ? r.fulfill({ status: 429, json: { error: { code: 'youtube_search_limit', message: 'x' } } }) : r.fulfill({ json: { items: [it('bbbbbbbbbbb', '261218 여상 직캠 에이티즈'), it('ccccccccccc', '2026.12.20 에이티즈 여상 출근'), it('ddddddddddd', '250101 에이티즈 여상'), it('eeeeeeeeeee', '261218 에이티즈 산 직캠'), it('fffffffffff', '여상 언제인지 모름'), it('ggggggggggg', '261218 여상 버블 라이브'), it('aaaaaaaaaaa', '261218 에이티즈 여상 WORK 직캠')] } }); });
  await p.goto(origin + '/v51/agent/tree/?q=' + encodeURIComponent(ASK), { waitUntil: 'load' }); await asked(p);
  assert.deepEqual(asks, ['/api/youtube/oembed|aaaaaaaaaaa', '/api/youtube/search|에이티즈 여상 261218 직캠']); assert.deepEqual(await p.locator('.mo').evaluateAll((l) => l.map((b) => b.dataset.id)), ['bbbbbbbbbbb', 'ccccccccccc'], '같은 날부터, 열흘 안의 그 사람만');
  limit = true; await order(p, ASK + ' '); await heard(p, '오늘은 유튜브에서 찾을 수 있는 만큼 다 찾았어'); assert.deepEqual(M.errors, []);
  const G = await visitor(browser, origin); await field(G.p, origin); await order(G.p, ASK); await until(G.p, () => /로그인하면/.test(document.getElementById('hint').textContent)); assert.equal(await G.p.locator('.vd').count(), 0); assert.deepEqual(G.errors, []);
});

test('#3376 에이전트의 기억은 그 회원의 것: 다시 열면 이어지고, 나가면 이 기기에서 비워진다. 힘든 말에는 상담 전화를 먼저 알린다', opts(120000), async (t) => {
  const { browser, origin } = await start(t), { ctx, p, errors } = await visitor(browser, origin, { as: 'subject-a' }), at = origin + '/v51/agent/tree/';
  await p.goto(at + '?q=' + encodeURIComponent('메시 관중석에서 본 골 두 개'), { waitUntil: 'load' }); await asked(p); const n = await p.locator('.mo').count(); assert.ok(n > 0);
  await p.goto(at, { waitUntil: 'load' }); await until(p, (n) => document.querySelectorAll('.mo').length === n, n); assert.equal(await p.locator('#log .b.me').first().innerText(), '메시 관중석에서 본 골 두 개');
  await order(p, '나 요즘 죽고 싶어'); await heard(p, '자살예방 상담전화 109'); await p.locator('#log a[href="tel:109"]').waitFor();
  await order(p, '응원봉 49000원 적어 줘'); await heard(p, '이번 달은 모두 49,000원');
  const q = await ctx.newPage(); await q.goto(origin + '/v51/pal/'); await q.evaluate(() => localStorage.setItem('lt51.left', String(Date.now()))); await p.waitForURL('**/v51/agent/'); await ready(p); assert.equal(await local(p, 'vip1633.agent'), null, '나가면 비워진다');
  await p.goto(at, { waitUntil: 'load' }); await heard(p, '말만 해'); assert.deepEqual([await p.locator('.mo').count(), await p.locator('#log .b.me').count()], [0, 0]); assert.deepEqual(errors, []);
});

test('#3376 여기 없는 것은 유튜브까지 찾는다: 제목에 부탁한 말이 있는 것만, 찾기는 한 번. 못 찾거나 못 다녀오면 그렇다고 말한다', opts(150000), async (t) => {
  const { browser, origin } = await start(t), M = await visitor(browser, origin, { as: 'subject-a' }), { p } = M, asks = []; let mode = 'ok'; const it = (videoId, title, durationSeconds = 100) => ({ videoId, title, durationSeconds, channelTitle: '채널' });
  await p.route('**/api/youtube/**', (r) => { asks.push(new URL(r.request().url()).searchParams.get('q')); return mode === 'limit' ? r.fulfill({ status: 429, json: { error: { code: 'youtube_search_limit', message: 'x' } } }) : mode === 'off' ? r.fulfill({ status: 503, json: { error: { code: 'x' } } }) : r.fulfill({ json: { items: mode === 'none' ? [it('zzzzzzzzzzz', '전혀 다른 것')] : mode === 'two' ? [it('hhhhhhhhhhh', '쀍뛟쒉 새벽')] : [it('aaaaaaaaaaa', '쀍뛟쒉 공연'), it('bbbbbbbbbbb', '쀍뛟쒉 노을 공연'), it('ccccccccccc', '상관없는 영상'), it('ddddddddddd', '쀍뛟쒉 멤버십 유료'), it('eeeeeeeeeee', '쀍뛟쒉 아주 긴 것', 9000)] } }); });
  await field(p, origin); assert.equal(await p.locator('#i').getAttribute('placeholder'), '말하거나 적어 줘'); assert.deepEqual([await p.locator('#mic').getAttribute('aria-label'), await p.locator('#mic').isVisible()], ['말로 시키기', true], '말 인식이 되는 브라우저에는 [말로 시키기]가 보인다');
  await order(p, '쀍뛟쒉 노을 찾아 줘'); await fetched(p); assert.deepEqual(asks, ['쀍뛟쒉 노을']); assert.equal((await p.locator('.vd').count()), 2); assert.deepEqual((await p.locator('.vd img').evaluateAll((l) => l.map((i) => i.src.split('/')[4]))).sort(), ['aaaaaaaaaaa', 'bbbbbbbbbbb']);
  await p.waitForURL('**/v51/agent/tree/**'); await asked(p); assert.equal(await p.locator('.mo').count(), 2); asks.length = 0;
  mode = 'two'; await order(p, '쀍뛟쒉 새벽 모아 줘'); await heard(p, '유튜브에서 지금 찾아온 거라'); assert.deepEqual(asks, ['쀍뛟쒉 새벽']);
  for (const [m, said] of [['none', '유튜브에도 다녀왔는데 못 찾았어'], ['limit', '오늘은 유튜브에서 찾을 수 있는 만큼'], ['off', '지금은 유튜브에서 못 찾았어']]) { mode = m; await order(p, '뷁뷁뷁 쀍' + { none: '뛟', limit: '쒉', off: '쮉' }[m] + '쀍'); await heard(p, said); }
  asks.length = 0; mode = 'ok'; await order(p, '뷁뷁뷁 벗방'); await heard(p, '그건 내가 가진 데 없어. 누구를'); assert.deepEqual(asks, [], '이런 말로는 찾으러 가지 않는다'); assert.deepEqual(M.errors, []);
});

test('#3376 찾아 달라는 말이 아니면 알아듣고 볼 것을 권한다. 많이 힘든 말에는 들판에서도 상담 전화부터 알린다', opts(120000), async (t) => {
  const { browser, origin } = await start(t);
  for (const width of [390, 1366]) {
    const G = await visitor(browser, origin, { width }), { p } = G, asks = []; p.on('request', (r) => { if (/\/api\/youtube/.test(r.url())) asks.push(r.url()); }); const hint = () => p.locator('#hint').innerText(), done = () => p.locator('#done > *').allInnerTexts();
    await field(p, origin); await order(p, '안녕'); assert.equal(await hint(), '안녕! 누구 보러 왔어?'); assert.deepEqual(await done(), ['여상이 웃는 순간', '손흥민 골 여러 눈으로', '고양이']); assert.equal(await p.locator('.vd').count(), 0);
    await order(p, '심심해'); assert.match(await hint(), /웃긴 거지/); await order(p, '너무 힘들어서 죽고 싶어'); assert.match(await hint(), /자살예방 상담전화 109/); assert.deepEqual([await done(), await p.locator('#done a').getAttribute('href')], [['109 에 전화하기'], 'tel:109']);
    assert.ok(await p.evaluate(() => { const a = document.getElementById('hint').getBoundingClientRect(), b = document.getElementById('done').getBoundingClientRect(); return document.documentElement.scrollWidth <= innerWidth && a.left >= 0 && a.right <= innerWidth && a.bottom <= innerHeight && b.top >= 0; }), width + ': 넘치지 않는다');
    await order(p, '뭐 볼까'); await p.locator('#done button').nth(2).click(); await fetched(p); assert.ok(await p.locator('.vd').count() > 0); assert.deepEqual([asks, G.errors], [[], []]); await G.ctx.close();
  }
  const T = await visitor(browser, origin); await T.p.goto(origin + '/v51/agent/tree/', { waitUntil: 'load' }); await heard(T.p, '말만 해'); await order(T.p, '배고파'); await heard(T.p, '먹는 건 나도 못 가져와'); assert.deepEqual(T.errors, []);
});

test('#3376 에이전트 들판: 좁게 선 폭에서도 친구의 가운데를 누르면 그 친구다(768 · 1366 · 390)', opts(150000), async (t) => {
  const { browser, origin } = await start(t);
  for (const width of [768, 1366, 390]) {
    const { ctx, p, errors } = await visitor(browser, origin, { as: 'subject-a', width });
    await p.goto(origin + '/v51/agent/', { waitUntil: 'load' }); await until(p, () => document.querySelectorAll('button.lm').length >= 7); await p.waitForTimeout(2500);
    const lost = () => p.evaluate(() => [...document.querySelectorAll('button.lm')].filter((b) => { const r = b.getBoundingClientRect(), at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return at !== b && !b.contains(at); }).map((b) => b.getAttribute('aria-label')));
    assert.deepEqual(await lost(), [], width + ': 가운데가 옆 친구에게 덮이지 않는다');
    assert.deepEqual(errors, [], width + ': 화면 오류 0'); await ctx.close();
  }
});
