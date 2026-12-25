// #3213 78 놀이 화면: [놀이]와 /v51/play. 차례 · 그림 · 분야는 확정 디자인(v7.12) 그대로이고, 전에 쓰던 놀이 주소와 놀이판은 전처럼 열린다. 유튜브는 대역이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, page, device, auditHitOwners } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';

const OPT = { skip: REQUIRE ? false : skip, timeout: 150000 };
const NAMES = ['뭐야, 이 사람?', '세계 첫눈', '취향 월드컵', '취향 닮은 러비 찾기', '어느새 밤샘', '빠져든 하루', '어디까지 버텨?', '영상 퀴즈', '추억 역주행', '러비톡', '어디서 멈출래?', '함께 키우는 트리'];
const SAYS = ['트리', '순간 하나', '트리 · 순간 16', '', '트리 · 순간 5', '트리 · 순간 6', '트리 · 순간 5', '트리 · 순간 6', '트리 · 순간 3', '트리 · 둘이 번갈아', '순간 하나', '트리 · 순간 6'];
async function start(t, opt = {}) {
  const server = await startV5Server({ root: SITE, people: [], ...opt }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
}
const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 15000 });
const up = (p) => until(p, () => document.documentElement.classList.contains('up'));
const onPlay = (p) => until(p, () => location.pathname === '/v51/play' && !document.getElementById('plays').hidden && document.querySelectorAll('#plBody .gameCard.in').length > 0);
const box = (p) => p.locator('#arcade #panel');
const texts = (p, sel) => p.locator(sel).allTextContents();
const shut = async (p) => { await p.evaluate(() => Arcade.shut()); await until(p, () => !Arcade.on); };

test('#3213 78 [놀이]를 누르면 머리줄이 있는 놀이 화면이 열린다: 상자 일곱 → 누구랑 → 놀이 열두 장 → 한 그루, 손님도 본다(390·768·1366)', OPT, async (t) => {
  const { server, browser } = await start(t);
  const guest = await page(browser, server.origin, { width: 390, theme: 'light' }), me = await device(browser, server.origin, { width: 1366 });
  for (const [who, dev] of [['손님', guest], ['회원', me]]) {
    const { p } = dev;
    for (const [width, height] of [[390, 844], [768, 1024], [1366, 900]]) {
      const tag = who + ' ' + width + ': ';
      await p.setViewportSize({ width, height }); await dev.go('/v51/'); await up(p);
      await p.locator('#menu [data-do=games]').click(); await onPlay(p);
      assert.deepEqual(await p.evaluate(() => ({ door: document.getElementById('door').hidden, head: document.getElementById('homeTop').getClientRects().length > 0, now: document.querySelector('#menu [data-do=games]').getAttribute('aria-current'), chips: document.getElementById('plChips').hidden, title: document.title, join: document.getElementById('join').open })),
        { door: true, head: true, now: 'page', chips: true, title: '놀이', join: false }, tag + '대문이 아니라 머리줄이 있는 놀이 화면');
      assert.deepEqual(await p.evaluate(() => [...document.getElementById('plBody').children].map((e) => e.querySelector('h2')?.textContent || e.className)), ['pboxes', '누구랑 놀까요?', '놀이', '한 그루, 여러 모습.'], tag + '차례');
      assert.deepEqual(await texts(p, '#plBody .pboxes button'), ['입덕 순간', '푹 빠진 순간', '어디까지 버텨?', '영상 퀴즈', '추억 역주행', '러비톡', '함께 하기'], tag + '놀이 상자 일곱');
      assert.deepEqual([await texts(p, '#plBody .plCards strong'), await texts(p, '#plBody .plCards small')], [NAMES, SAYS], tag + '놀이 열두 장과 남는 것');
      await until(p, () => document.querySelectorAll('#plBody .plCards .gameCard.in').length === 12);
      assert.deepEqual(await p.evaluate(() => { const c = [...document.querySelectorAll('#plBody .plCards .gameCard')], shown = (s) => getComputedStyle(s).display !== 'none'; return { art: c.filter((e) => e.querySelectorAll('svg').length === 2).map((e) => e.dataset.game), one: c.every((e) => !e.querySelector('svg') || [...e.querySelectorAll('svg')].filter(shown).length === 1), paper: c.every((e) => getComputedStyle(e.querySelector('.vPic'), '::before').content !== 'none'), photo: document.querySelectorAll('#plBody .plCards image[href*=ytimg]').length }; }),
        { art: ['first', 'cup', 'kin', 'v', 'talk'], one: true, paper: true, photo: 0 }, tag + '뜻이 보이는 그림은 한 벌만 보이고, 담은 것이 없으면 유명인 사진이 없다');
      const wide = await p.evaluate(() => { const e = document.getElementById('plays'); return [e.scrollWidth - e.clientWidth, document.documentElement.scrollWidth - innerWidth]; });
      assert.deepEqual(wide, [0, 0], tag + '넘침 없음');
      await p.evaluate(() => { document.getElementById('plays').scrollTop = document.querySelector('.plCards').offsetTop - 80; });
      const hit = await p.evaluate(auditHitOwners, { within: '#plays' });
      assert.deepEqual([hit.misses, hit.small], [[], []], tag + '누름 칸');
    }
    assert.deepEqual(dev.errors, [], who + ': 화면 오류 0');
  }
});

test('#3213 78-3 분야로 거른다: 칩과 상자, 주소, 뒤로 가기, 놀이가 여는 것과 [+]', OPT, async (t) => {
  const { server, browser } = await start(t);
  const g = await page(browser, server.origin, { width: 390 }), { p } = g;
  await g.go('/v51/play'); await up(p); await onPlay(p);
  await p.locator('#plays .pboxes [data-box=crush]').click(); await until(p, () => location.search === '?c=crush');
  const look = () => p.evaluate(() => ({ url: location.pathname + location.search, on: [...document.querySelectorAll('#plChips [aria-pressed=true]')].map((b) => b.textContent), head: document.querySelector('#plBody h2').textContent, games: [...document.querySelectorAll('#plBody .gameCard')].map((b) => b.dataset.game), title: document.title }));
  assert.deepEqual(await look(), { url: '/v51/play?c=crush', on: ['입덕 순간'], head: '입덕 순간', games: ['whothis', 'first', 'cup', 'kin'], title: '입덕 순간' });
  assert.deepEqual(await texts(p, '#plChips button'), ['전체', '입덕 순간', '명장면', '웃참', '덕력 테스트', '다시 피어난 순간', '같이 하기']);
  const audit = await p.evaluate(auditHitOwners, { within: '#plays' }), over = (m) => m.miss.every((x) => /^button\.railGo/.test(x.cover));      // 카드 줄 끝의 [›] 는 디자인대로 카드 가장자리 위에 선다
  assert.deepEqual([audit.misses.filter((m) => !over(m)), audit.small, audit.overflowX > 0], [[], [], false], '분야 화면의 누름 칸');
  for (const [c, games] of [['scene', ['binge', 'yeo']], ['laugh', ['laugh']], ['quiz', ['v']], ['back', ['past']], ['together', ['talk', 'stop', 'relay']]]) {
    await p.locator('#plChips [data-c=' + c + ']').click(); await until(p, (c) => location.search === '?c=' + c, c); assert.deepEqual((await look()).games, games, c);
  }
  await p.goBack(); await until(p, () => location.search === '?c=back'); assert.deepEqual((await look()).games, ['past'], '뒤로 가면 앞의 분야');
  await p.locator('#plChips [data-c=""]').click(); await until(p, () => location.search === '' && !!document.querySelector('.plCards')); assert.equal(await p.locator('#plChips').isVisible(), false);
  await g.go('/v51/play?c=nope'); await up(p); await onPlay(p); assert.equal(await p.locator('#plays .plCards .gameCard').count(), 12, '모르는 분야면 전체');
  // 놀이는 지금의 놀이판 그대로 열리고, [+] 는 네 걸음 창으로 간다(손님도 만들어 보고, 심을 때 로그인)
  await p.locator('#plays .plCards [data-game=laugh]').click(); await box(p).locator('.pk[data-p]').first().waitFor(); assert.equal(await box(p).locator('#dialogTitle').innerText(), '어디까지 버텨?');
  await shut(p); assert.equal(await p.evaluate(() => document.getElementById('plays').hidden), false, '닫으면 놀이 화면 그대로');
  await p.locator('#plays .pkWho[data-who=bts]').click(); await box(p).locator('.pk[data-p]').first().waitFor(); assert.match(await box(p).locator('#dialogTitle').innerText(), /방탄소년단/); await shut(p);
  await p.locator('#plays .plCards [data-make=cup]').click(); await box(p).locator('.makeWho').waitFor(); assert.equal(await p.evaluate(() => document.getElementById('join').open), false);
  const me = await device(browser, server.origin, { width: 1366 });
  await me.p.evaluate(async () => { await account.save({ name: '내 무대', skin: 'mind', moments: [{ momentKey: 'pl-moment-01', id: 'dQw4w9WgXcQ', start: 1, hit: 2, end: 6, whole: false, out: false, note: '앞', memo: '', shape: '하트', vertical: false, videoTitle: '' }] }); });
  await me.go('/v51/play'); await up(me.p); await onPlay(me.p);
  await until(me.p, () => document.querySelectorAll('.plCards image[href*="dQw4w9WgXcQ"]').length > 0);      // 내가 담은 순간은 그림의 빈칸에 들어간다
  await me.p.locator('#plays .plCards [data-make=laugh]').click(); await box(me.p).locator('.makeWho').fill('카리나'); await box(me.p).locator('[data-go="1"]').click(); await box(me.p).locator('[data-own]').first().waitFor(); assert.equal(await box(me.p).locator('[data-own]').count(), 1, '내가 담은 순간');
  assert.deepEqual([g.errors, me.errors], [[], []]);
});

test('#3213 78 전에 쓰던 놀이 주소가 그대로 열린다: 대문의 편 · 놀이 · 그룹 · 바로 하기, 새 주소로도, 예전 놀이 목록 자리는 놀이 화면으로', OPT, async (t) => {
  const { server, browser } = await start(t), g = await page(browser, server.origin, { width: 390 }), { p } = g;
  await p.addInitScript(() => localStorage.setItem('lt72.how.tpl.laugh', '1'));
  for (const base of ['/v51/door', '/v51/play']) {
    await g.go(base + '?p=laugh-bts'); await box(p).locator('.pkHello').waitFor();
    await g.go(base + '?g=cup'); await box(p).locator('.pkGrid').waitFor(); assert.equal(await box(p).locator('#dialogTitle').innerText(), '취향 월드컵');
    await g.go(base + '?who=bts'); await box(p).locator('.pkGrid').waitFor(); assert.match(await box(p).locator('#dialogTitle').innerText(), /방탄소년단/);
    await g.go(base + '?play=laugh'); await until(p, () => /1 \/ /.test(document.getElementById('arcade').shadowRoot?.querySelector('.bar .count')?.textContent || ''));
    assert.equal(await p.evaluate(() => location.pathname), base, base + ': 주소는 그대로');
  }
  await g.go('/v51/door'); await up(p); assert.equal(await p.evaluate(() => !document.getElementById('door').hidden && document.getElementById('plays').hidden), true, '대문 주소는 대문');
  await p.evaluate(() => LT.go('/door', { part: 'friends' })); await onPlay(p);
  assert.deepEqual(g.errors, []);
});

test('#3213 78-5 누구랑 놀까요?: 서버가 센 수로만 차례와 1·2·3 표가 서고, 다섯 사람이 안 되면 표가 없다. 다른 말에서는 줄이 없다', OPT, async (t) => {
  const few = await start(t), { server, browser } = await start(t);      // 서버는 센 수를 잠깐 기억하므로 넷인 서버와 다섯이 넘은 서버를 따로 둔다
  const post = async (server, id, game) => { for (const [path, body] of [['/api/v5/plays', { clientKey: 'pl-' + id + game, game, result: '결과', big: 3, data: { rows: [0, 1, 2, 3, 4] } }], ['/api/v5/play-counts', { game }]]) { const r = await fetch(server.origin + path, { method: 'POST', headers: { cookie: 'lt5test=' + id, origin: server.origin, 'content-type': 'application/json' }, body: JSON.stringify(body) }); assert.ok(r.status < 300, path + ' ' + r.status); } };
  const rows = (p) => p.evaluate(() => [...document.querySelectorAll('.pkWho')].map((b) => [b.dataset.who, b.querySelector('i')?.textContent || '']));
  for (const id of ['subject-a', 'subject-b', 'subject-c', 'subject-d']) await post(few.server, id, 'laugh-aespa');
  const counted = (p) => p.waitForResponse((r) => r.url().includes('/api/v5/play-counts?packs=1'));
  const f = await page(few.browser, few.server.origin, { width: 1366 }), none = counted(f.p); await f.go('/v51/play'); await none; await onPlay(f.p); await f.p.waitForTimeout(200);
  const plain = await rows(f.p); assert.equal(plain.length, 14); assert.deepEqual(plain.slice(0, 3), [['bts', ''], ['skz', ''], ['atz', '']], '넷이면 자료의 차례이고 표가 없다'); assert.equal(plain.some((x) => x[1]), false);
  for (const id of ['subject-a', 'subject-b', 'subject-c', 'subject-d', 'subject-e', 'subject-f']) { await post(server, id, 'laugh-aespa'); if (id !== 'subject-f') await post(server, id, 'laugh-ive'); }
  const g = await page(browser, server.origin, { width: 1366 }), { p } = g, got = counted(p); await g.go('/v51/play'); await got; await until(p, () => !!document.querySelector('.pkWho i'));
  assert.deepEqual((await rows(p)).slice(0, 4), [['aespa', '1'], ['ive', '2'], ['bts', ''], ['skz', '']], '많이 한 그룹부터, 수가 있는 그룹에만 표');
  // 다른 말: 한국어에만 있는 줄과 이름이 새지 않는다
  const en = await page(browser, server.origin, { width: 390, lang: 'en' }); await en.go('/v51/play'); await up(en.p); await onPlay(en.p);
  assert.equal(await en.p.locator('#plays .plWho').count(), 0); assert.equal(/[가-힣]/.test(await en.p.locator('#plBody .pboxes').innerText() + await en.p.locator('#plBody .plCards').innerText()), false, '영어 화면에 한글이 없다');
  assert.deepEqual([f.errors, g.errors, en.errors], [[], [], []]);
});
