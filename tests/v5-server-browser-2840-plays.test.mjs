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

test('#3213 78 [놀이]를 누르면 머리줄이 있는 놀이 화면이 열린다: 누구랑 → 놀이(이름 가리기 · 말 놀이 둘 · 열두 장), 손님도 본다(390·768·1366)', OPT, async (t) => {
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
      assert.deepEqual(await p.evaluate(() => [...document.getElementById('plBody').children].map((e) => e.querySelector('h2')?.textContent || e.className)), ['누구랑 놀까요?', '놀이'], tag + '차례');
      assert.deepEqual(await texts(p, '#plBody .plBlindT b'), ['첫눈에 반한 사람은?', '이 말, 누구한테 끌려?', '이 말, 누가 했을까?', '뮤비 한 장면, 몇 초 만에?'], tag + '놀이의 맨 위 넷');
      assert.deepEqual([await texts(p, '#plBody .plCards strong'), await texts(p, '#plBody .gameCard small')], [NAMES, SAYS], tag + '놀이 열두 장과 남는 것');
      await until(p, () => document.querySelectorAll('#plBody .plCards .gameCard.in').length === 12);
      assert.deepEqual(await p.evaluate(() => { const c = [...document.querySelectorAll('#plBody .plCards .gameCard')], shown = (s) => getComputedStyle(s).display !== 'none'; return { art: c.filter((e) => e.querySelector('.vPic.shot img')?.src.endsWith('/v51/limone/play/' + e.dataset.game + '.webp')).length, one: c.every((e) => [...e.querySelectorAll('.vPic img')].filter(shown).length === 1), paper: c.every((e) => getComputedStyle(e.querySelector('.vPic'), '::before').content !== 'none'), photo: document.querySelectorAll('#plBody .plCards image[href*=ytimg]').length }; }),
        { art: 12, one: true, paper: true, photo: 0 }, tag + '놀이마다 제 그림 한 장이고 유명인 사진이 없다');
      const wide = await p.evaluate(() => { const e = document.getElementById('plays'); return [e.scrollWidth - e.clientWidth, document.documentElement.scrollWidth - innerWidth]; });
      assert.deepEqual(wide, [0, 0], tag + '넘침 없음');
      await p.evaluate(() => { document.getElementById('plays').scrollTop = document.querySelector('.plCards').offsetTop - 80; });
      const hit = await p.evaluate(auditHitOwners, { within: '#plays' });
      assert.deepEqual([hit.misses, hit.small], [[], []], tag + '누름 칸');
    }
    assert.deepEqual(dev.errors, [], who + ': 화면 오류 0');
  }
});

test('#3213 78-3 분야로 거른다: 칩, 주소, 뒤로 가기, 놀이가 여는 것과 [+]', OPT, async (t) => {
  const { server, browser } = await start(t);
  const g = await page(browser, server.origin, { width: 390 }), { p } = g;
  await g.go('/v51/play'); await up(p); await onPlay(p);
  await p.evaluate(() => LT.go('/play?c=crush')); await until(p, () => location.search === '?c=crush');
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
  const plain = await rows(f.p); assert.equal(plain.length, 97); assert.deepEqual(plain.slice(0, 3), [['bts', ''], ['skz', ''], ['atz', '']], '넷이면 자료의 차례이고 표가 없다'); assert.equal(plain.some((x) => x[1]), false);
  for (const id of ['subject-a', 'subject-b', 'subject-c', 'subject-d', 'subject-e', 'subject-f']) { await post(server, id, 'laugh-aespa'); if (id !== 'subject-f') await post(server, id, 'laugh-ive'); }
  const g = await page(browser, server.origin, { width: 1366 }), { p } = g, got = counted(p); await g.go('/v51/play'); await got; await until(p, () => !!document.querySelector('.pkWho i'));
  assert.deepEqual((await rows(p)).slice(0, 4), [['aespa', '1'], ['ive', '2'], ['bts', ''], ['skz', '']], '많이 한 그룹부터, 수가 있는 그룹에만 표');
  // 다른 말: 한국어에만 있는 줄과 이름이 새지 않는다
  const en = await page(browser, server.origin, { width: 390, lang: 'en' }); await en.go('/v51/play'); await up(en.p); await onPlay(en.p);
  assert.equal(await en.p.locator('#plays .plWho').count(), 0); assert.equal(/[가-힣]/.test(await en.p.locator('#plBody').innerText()), false, '영어 화면에 한글이 없다');
  assert.deepEqual([f.errors, g.errors, en.errors], [[], [], []]);
});

test('#3376 누구랑 놀까요?를 묶음으로 고르고, 맨 위 넷은 저마다의 화면으로 간다', OPT, async (t) => {
  const { server, browser } = await start(t), g = await page(browser, server.origin, { width: 390 }), { p } = g;
  await g.go('/v51/play'); await up(p); await onPlay(p);
  assert.deepEqual(await texts(p, '#plBody .plLabels button'), ['전체', '신인', '하이브', 'SM', 'JYP', 'YG', '스타쉽', 'KQ', '더블랙레이블', '큐브', '웨이크원', '그 밖', '솔로 · 밴드', '트로트', '드라마 · 스포츠']);
  await p.locator('.plLabels [data-label=신인]').click();
  assert.deepEqual(await p.evaluate(() => [[...document.querySelectorAll('.pkWho')].map((b) => b.dataset.who), document.querySelectorAll('.plLabels [aria-pressed=true]').length]), [['rkm1', 'rkm2', 'rkf1', 'rkf2', 'rkb'], 1]);
  await p.locator('.pkWho[data-who=rkm1]').click(); await box(p).locator('.pk[data-p]').first().waitFor(); assert.deepEqual(await box(p).locator('.pk[data-p]').evaluateAll((l) => l.map((b) => b.dataset.p)), ['cup-rkm1', 'binge-rkm1']); await shut(p);
  for (const [cls, path] of [['.plBlind:not(.plPal,.plSay,.plMv)', '/v51/vip/?list=1&blind=1'], ['.plPal', '/v51/pal/'], ['.plSay', '/v51/pal/?m=who'], ['.plMv', '/v51/guess/']]) {
    await g.go('/v51/play'); await up(p); await onPlay(p); await p.locator(cls).click(); await p.waitForURL((u) => u.pathname + u.search === path);
  }
  assert.deepEqual(g.errors, []);
});

test('#3376 말 놀이 둘: 열 번 고르면 단짝이 나오고 내 친구로 바꾼다. 일곱 번 맞히면 결과가 나온다. 서버를 부르지 않고 나온 질문은 다 돌 때까지 다시 나오지 않는다', OPT, async (t) => {
  const { server, browser } = await start(t), g = await page(browser, server.origin, { width: 390 }), { p } = g, asked = [], titles = [];
  p.on('request', (r) => { if (/\/api\//.test(r.url())) asked.push(r.url()); });
  const round = async () => { for (let i = 1; i <= 10; i += 1) { await until(p, (i) => document.querySelector('.no')?.textContent === i + ' / 10', i); titles.push(await p.locator('.ask h1').innerText()); assert.equal(await p.locator('.say').count(), 3); await p.locator('.say').first().click(); } await p.locator('.end').waitFor(); };
  await g.go('/v51/pal/'); await round();
  assert.equal(new Set(titles).size, 10); const hit = await p.evaluate(auditHitOwners, { within: 'body' }); assert.deepEqual([hit.misses, hit.small], [[], []]);
  await until(p, () => document.querySelector('.end img').naturalWidth > 0);
  const swap = p.locator('.act button').first(); assert.match(await swap.innerText(), /내 친구 바꾸기$/); await swap.click(); assert.match(await swap.innerText(), /^이제 내 친구는 /);
  assert.match(await p.evaluate(() => localStorage.getItem('lt72.brandPin')), /^(wave|heart|sleep|laugh|glasses|phones|rewind)$/);
  await p.getByRole('button', { name: '다시 하기' }).click(); await round();      // 둘째 판은 영상에 단 말
  await p.getByRole('button', { name: '다시 하기' }).click(); const before = titles.slice(0, 10); titles.length = 0; await round(); assert.equal(titles.some((x) => before.includes(x)), false, '한 번 나온 질문은 다시 나오지 않는다');
  await g.go('/v51/pal/?r=rewind'); assert.equal(await p.locator('.end h1').innerText(), '또리'); assert.deepEqual(await texts(p, '.act button'), ['나도 해 보기']);
  await g.go('/v51/pal/?m=who');
  for (let i = 1; i <= 7; i += 1) { await until(p, (i) => document.querySelector('.no')?.textContent === i + ' / 7', i); assert.equal(await p.locator('.say').count(), 4); await p.locator('.say').first().click(); assert.equal(await p.locator('.say.right').count(), 1); assert.match(await p.locator('.see9').getAttribute('href'), /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/); await p.locator('.who9 .big').click(); }
  assert.match(await p.locator('.end h1').innerText(), /^[0-7]개 맞혔어$/); await p.locator('#out').click(); await p.waitForURL('**/v51/play'); await up(p); await onPlay(p);
  assert.deepEqual([asked.filter((u) => /pal/.test(u)), g.errors], [[], []]);
});

test('#3376 휴대폰의 놀이판은 도구를 [··] 안에 접고, 누르면 편다. 넓은 화면에는 [··] 가 없고, 디자인에 없는 멈춤 단추는 자판으로 왔을 때만 보인다', OPT, async (t) => {
  const { server, browser } = await start(t), g = await page(browser, server.origin, { width: 390 }), { p } = g;
  const open = async () => { await g.go('/v51/play?p=binge-old'); await box(p).locator('.pkHello .main').click(); await box(p).locator('.stTools #sound').waitFor(); };
  const shown = () => box(p).locator('.stTools').evaluate((e) => [...e.children].filter((x) => x.getClientRects().length && x.offsetWidth > 2).map((x) => x.id || x.className.split(' ').at(-1)));
  await open(); assert.deepEqual(await shown(), ['alter', 'sound', 'more9']);
  await box(p).locator('.more9').click(); assert.equal(await box(p).locator('.more9').getAttribute('aria-expanded'), 'true'); assert.deepEqual(await shown(), ['alter', 'sound', 'stVol', 'goOn', 'original', 'mood', 'more9']);
  await p.setViewportSize({ width: 1366, height: 900 }); await open(); assert.deepEqual(await shown(), ['alter', 'sound', 'stVol', 'goOn', 'original', 'mood']);
  assert.deepEqual(g.errors, []);
});

test('#3376 뮤비 한 장면: 노래를 적으면 초가 멈추고 정답이 공식 재생기로 나온다. 열 장면을 마치면 도전장을 보내고, 받은 사람은 같은 장면으로 겨룬다', OPT, async (t) => {
  const { SONGS } = await import('../public/v51/guess/songs.js'), { server, browser } = await start(t), g = await page(browser, server.origin, { width: 390 }), { p } = g, asked = [];
  p.on('request', (r) => { if (/\/api\//.test(r.url())) asked.push(r.url()); });
  await p.addInitScript(() => { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (s) => { window.sent = s; } }, configurable: true }); });
  const small = async () => { const hit = await p.evaluate(auditHitOwners, { within: 'body' }); assert.deepEqual([hit.misses, hit.small], [[], []]); };
  const songOf = () => p.evaluate(() => new URL(document.querySelector('.shot img').src).pathname.split('/')[2]);
  await g.go('/v51/play'); await up(p); await onPlay(p); await p.locator('.plMv').click(); await p.waitForURL('**/v51/guess/');
  assert.equal(await p.locator('h1').innerText(), '뮤비 한 장면, 몇 초 만에?'); assert.equal(await p.locator('#out').innerText(), '‹ 이전'); await small();
  await p.getByRole('button', { name: '오늘의 열 장면' }).click();
  for (let i = 1; i <= 10; i += 1) {
    await until(p, (i) => document.querySelector('.no')?.textContent === i + ' / 10' && document.querySelector('.shot img.on'), i);
    assert.equal(await p.locator('iframe').count(), 0, '문제에는 재생기가 없다: 재생기는 노래 제목을 보여 준다');
    if (i === 1) await small();
    const id = await songOf(), row = SONGS.find((x) => x[0] === id); assert.ok(row, '노래 목록에 있는 영상이다');
    if (i === 2) await p.getByRole('button', { name: '모르겠어' }).click();
    else await p.locator('.ask input').fill(row[1]);
    await p.locator('.ans .win').waitFor(); assert.equal(await p.locator('.win strong').innerText(), row[1]);
    assert.match(await p.locator('.win b').innerText(), i === 2 ? /^아쉬워요$/ : /^\d+\.\d초$/);
    if (i === 1) {
      await p.locator('.mv iframe').waitFor(); await small();
      const see = await p.evaluate(() => { const f = document.querySelector('.mv iframe'), r = f.getBoundingClientRect(), at = [[.05, .05], [.5, .5], [.95, .95]].every(([x, y]) => document.elementFromPoint(r.left + r.width * x, r.top + r.height * y) === f); return { w: r.width >= 200, h: r.height >= 200, at, id: f.src + f.dataset.video }; });
      assert.deepEqual([see.w, see.h, see.at, see.id.includes(id)], [true, true, true, true]);
      assert.equal(await p.getByRole('link', { name: '+ 담기' }).getAttribute('href'), '/v51/?link=' + encodeURIComponent('https://youtu.be/' + id));
    }
    await p.locator('.act .big').click();
  }
  assert.equal(await p.locator('.end h1').innerText(), '9장면을 맞혔어요'); assert.equal(await p.locator('.rows > div').count(), 10); await small();
  await p.getByRole('button', { name: '8초' }).click(); await p.getByRole('button', { name: '같은 장면으로 도전장 보내기' }).click(); await until(p, () => window.sent);
  const sent = new URL((await p.evaluate(() => window.sent)).split('\n').at(-1)), q = sent.searchParams.get('q').split('.');
  assert.deepEqual([sent.pathname, q.length, sent.searchParams.get('t').split('.').length, sent.searchParams.get('b'), sent.searchParams.has('n')], ['/v51/guess/', 10, 10, '8', false]);
  await g.go(sent.pathname + sent.search + '&n=' + encodeURIComponent('수아')); assert.match(await p.locator('.dare').innerText(), /^수아의 도전이에요\. 10장면 평균 \d+\.\d초\.\s*나는 8초 걸릴 거래요/);
  await p.getByRole('button', { name: '받아들이기' }).click(); await until(p, () => document.querySelector('.shot img.on')); assert.equal(await songOf(), q[0]);
  // 틀린 노래를 누르면 2초가 더해지고 그대로 남는다
  const row = SONGS.find((x) => x[0] === q[0]), other = SONGS.find((x) => x[2] !== row[2] && /^[가-힣]{3,}$/.test(x[1]) && x[1] !== row[1]);
  const was = Number(await p.locator('.sec span').innerText()); await p.locator('.ask input').fill(other[1].slice(0, -1)); await p.locator('.sug button').filter({ hasText: other[1] }).first().click();
  await until(p, (n) => Number(document.querySelector('.sec span')?.textContent) >= n + 2, was); assert.equal(await p.locator('.ans').count(), 0);
  await g.go('/v51/guess/?q=xxxxxxxxxxx.yyyyyyyyyyy.zzzzzzzzzzz&t=1.2.3'); assert.equal(await p.locator('.dare').count(), 0, '모르는 번호의 도전장은 보통 첫 화면이다');
  assert.deepEqual([asked.filter((u) => /guess/.test(u)), g.errors], [[], []]);
});

test('#3376 체험에서 [이전]은 들어오기 바로 전 자리로 거슬러 가고, 뮤비 맞히기의 [+ 담기]는 그 주소로 담기 창을 연다', OPT, async (t) => {
  const { server, browser } = await start(t), g = await page(browser, server.origin, { width: 1366, height: 900 }), { p } = g;
  await g.go('/v51/play?c=love'); await up(p); const from = p.url(), n = await p.evaluate(() => history.length);
  for (const to of ['/v51/pal/', '/v51/guess/']) {
    await p.evaluate((u) => location.assign(u), to); await p.waitForURL('**' + to); const r = await p.locator('#out').boundingBox(); assert.deepEqual([r.x, r.y, r.height], [24, 14, 44]);
    await p.locator('#out').click(); await p.waitForURL(from); await up(p); assert.equal(await p.evaluate(() => history.length), n + 1, '새로 쌓지 않고 거슬러 간다');
  }
  await g.go('/v51/?link=' + encodeURIComponent('https://youtu.be/hmE9f-TEutc')); await up(p); await until(p, () => Composer.on); assert.equal(new URL(p.url()).search, '');
  assert.deepEqual(g.errors, []);
});
