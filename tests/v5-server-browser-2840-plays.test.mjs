// #3213 78 놀이 화면: [놀이]와 /v51/play. 차례 · 그림 · 분야는 확정 디자인(v7.12) 그대로이고, 전에 쓰던 놀이 주소와 놀이판은 전처럼 열린다. 유튜브는 대역이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, page, device, auditHitOwners } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';

const OPT = { skip: REQUIRE ? false : skip, timeout: 150000 };
const NAMES = ['뭐야, 이 사람?', '세계 첫눈', '취향 월드컵', '취향 닮은 러비 찾기', '어느새 밤샘', '빠져든 하루', '어디까지 버텨?', '영상 퀴즈', '추억 역주행', '러비톡', '어디서 멈출래?', '함께 키우는 트리'];
const SAYS = ['이름 모르고 먼저 보기. 궁금하면 눌러서 누구인지 봐요', '몇 초 만에 반했나? 다른 나라 팬과 견줘요', '둘 중 하나씩 골라 내 우승을 뽑아요', '나와 같은 초에 멈춘 사람을 찾아요', '딱 한 편만… 몇 편까지 보게 될까?', '이름도 몰랐다가 팬이 되는 다섯 장면', '웃으면 져요. 몇 번째까지 버틸까?', '영상을 보고 연도와 순서를 맞혀요', '요즘 무대에서 데뷔 때로 되감아요', '말 대신 영상 장면으로 답장해요', '사람들이 제일 많이 돌려 본 순간 맞히기', '친구와 한 장면씩 번갈아 이어요'];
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
  const plain = await rows(f.p); assert.equal(plain.length, 222); assert.deepEqual(plain.slice(0, 3), [['bts', ''], ['skz', ''], ['atz', '']], '넷이면 자료의 차례이고 표가 없다'); assert.equal(plain.some((x) => x[1]), false);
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

test('#3376 단짝 결과의 첫 줄에서 그 친구가 심은 트리를 연다', OPT, async (t) => {
  const { server, browser } = await start(t), g = await page(browser, server.origin, { width: 390 }), { p } = g;
  await g.go('/v51/pal/');
  for (let i = 1; i <= 10; i += 1) {
    await until(p, (i) => document.querySelector('.no')?.textContent === i + ' / 10', i);
    await p.locator('.say').first().click();
  }
  const name = await p.locator('.end h1').innerText(), first = p.locator('.end .act > :first-child');
  // 기대값: 내 친구 바꾸기보다 먼저, 단짝의 이름을 붙인 한 줄이 나온다.
  assert.equal(await first.innerText(), name + '의 트리 보러 가기');
  for (const [width, height, line] of [[390, 844, 310], [1366, 900, 516]]) {
    await p.setViewportSize({ width, height });
    const look = await first.evaluate((e) => {
      const c = getComputedStyle(e), r = e.getBoundingClientRect();
      return [r.width, r.height, c.fontSize, c.borderRadius, c.backgroundColor, c.color];
    });
    assert.deepEqual(look, [line, 54, '17px', '18px', 'rgb(34, 29, 20)', 'rgb(255, 255, 255)']);
  }
  await first.click();
  await until(p, () => typeof TreePage === 'object' && !!TreePage.tree?.crew);
  assert.equal(await p.evaluate(() => TreePage.tree.crew), name);
  assert.deepEqual(g.errors, []);
});

test('#3376 말 놀이 둘: 열 번 고르면 단짝이 나오고 내 친구로 바꾼다. 일곱 번 맞히면 결과가 나온다. 손님은 단짝의 수만 읽고 적지 않으며 나온 질문은 다 돌 때까지 다시 나오지 않는다', OPT, async (t) => {
  const { server, browser } = await start(t), g = await page(browser, server.origin, { width: 390 }), { p } = g, asked = [], titles = [];
  p.on('request', (r) => { if (/\/api\//.test(r.url())) asked.push(r.method() + ' ' + new URL(r.url()).pathname); });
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
  for (let i = 1; i <= 7; i += 1) { await until(p, (i) => document.querySelector('.no')?.textContent === i + ' / 7', i); assert.equal(await p.locator('.say').count(), 4); await p.locator('.say').first().click(); assert.equal(await p.locator('.say.right').count(), 1); assert.match(await p.locator('.see9').first().getAttribute('href'), /^\/v51\/\?link=https%3A%2F%2Fyoutu\.be%2F[\w-]{11}/); assert.match(await p.locator('.see9').nth(1).getAttribute('href'), /^\/v51\/find\?q=/); await p.locator('.who9 .big').click(); }
  assert.match(await p.locator('.end h1').innerText(), /^[0-7]개 맞혔어$/); await p.locator('#out').click(); await p.waitForURL('**/v51/play'); await up(p); await onPlay(p);
  assert.deepEqual([[...new Set(asked.filter((u) => /pal/.test(u)))], g.errors], [['GET /api/v5/pals'], []]);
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

// ---------- #3376 12-28 낮의 판 ----------
const noShare = (p) => p.addInitScript(() => { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true }); Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (s) => { window.sent = s; } }, configurable: true }); });
test('#3376 이 말, 누가 했을까?: 갈래를 고르고, 고르면 그 자리에서 공식 재생기로 나오며 200×200 이상이고 위에 아무것도 없다. 보낸 링크는 같은 문제로 견주고, 결과는 그림으로 저장된다', OPT, async (t) => {
  const { SAYS } = await import('../public/v51/pal/says.js'), { server, browser } = await start(t), asked = [];
  for (const width of [390, 1366]) {
    const g = await page(browser, server.origin, { width }), { p } = g; await noShare(p); p.on('request', (r) => { if (/\/api\//.test(r.url())) asked.push(r.url()); });
    await g.go('/v51/pal/?m=who'); await p.locator('.tabs9').waitFor(); assert.deepEqual(await texts(p, '.tabs9 button'), ['모두', '방탄소년단', '여러 스타', '드라마 대사']);
    await p.getByRole('button', { name: '드라마 대사' }).click(); assert.equal(await p.locator('.on').innerText(), '이 대사, 어느 드라마?'); assert.equal(new URL(p.url()).search, '?m=who&k=drama');
    const said = [];
    for (let i = 1; i <= 7; i += 1) {
      await until(p, (i) => document.querySelector('.no')?.textContent === i + ' / 7', i); const q = (await p.locator('.ask h1').innerText()).slice(1, -1), row = SAYS.find((x) => x[1] === q && x[5] === 'drama'); assert.ok(row, q); said.push(row[0]);
      assert.equal(await p.locator('iframe').count(), 0, '고르기 전에는 재생기가 없다'); await p.locator('.say').filter({ hasText: new RegExp('^' + row[2].replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') }).click(); await p.locator('.mv9 iframe').waitFor();
      if (i > 2) { await p.locator('.who9 .big').click(); continue; }
      const see = await p.evaluate(() => { const f = document.querySelector('.mv9 iframe'), on = (r) => [[.03, .03], [.5, .5], [.97, .97], [.03, .97]].every(([x, y]) => { const a = r.left + r.width * x, b = r.top + r.height * y; return b < 0 || b >= innerHeight || document.elementFromPoint(a, b) === f; }), r = f.getBoundingClientRect(), top = on(r); scrollTo(0, 9999); const low = on(f.getBoundingClientRect()); scrollTo(0, 0); return [r.width >= 200, r.height >= 200, top, low, document.documentElement.scrollWidth <= innerWidth]; });
      assert.deepEqual(see, [true, true, true, true, true], width + ''); const l = await p.evaluate(() => { const y = window.__yt.players.filter((x) => !x.destroyed); return [y.length, y.at(-1).video, y.at(-1).opts?.playerVars?.start]; }); assert.deepEqual(l, [1, row[3], Math.floor(row[4])]);
      const hit = await p.evaluate(auditHitOwners, { within: 'body' }); assert.deepEqual([hit.misses, hit.small], [[], []]); await p.locator('.who9 .big').click();
    }
    assert.equal(await p.locator('.end h1').innerText(), '7개 맞혔어'); assert.equal(await p.locator('iframe').count(), 0);
    if (width === 1366) { const [file] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: '그림으로 저장' }).click()]); assert.equal(file.suggestedFilename(), '이 말 누가 했을까.png'); await until(p, () => /저장했어요/.test(document.getElementById('msg9').textContent)); }
    else { await p.getByRole('button', { name: '그림으로 저장' }).click(); await p.locator('dialog.savePic img').waitFor(); assert.deepEqual(await p.locator('dialog.savePic img').evaluate(async (i) => { await i.decode(); return [i.naturalWidth, i.naturalHeight]; }), [1080, 1350]); await p.keyboard.press('Escape'); assert.equal(await p.locator('dialog.savePic').count(), 0); }
    await p.getByRole('button', { name: '공유하기' }).click(); await until(p, () => window.sent); const url = new URL((await p.evaluate(() => window.sent)).split('\n').at(-1));
    assert.equal(url.pathname + url.search, '/v51/pal/?m=who&k=drama&h=7&l=' + said.join('.'));
    // 받은 사람: 같은 문제, 갈래 고르기는 없다
    const f = await page(browser, server.origin, { width }); await f.go(url.pathname + url.search); assert.equal(await f.p.locator('.from9').innerText(), '친구는 7개 가운데 7개 맞혔어요. 이길 수 있어요?'); assert.equal(await f.p.locator('.tabs9').count(), 0); const got = [];
    for (let i = 1; i <= 7; i += 1) { await until(f.p, (i) => document.querySelector('.no')?.textContent === i + ' / 7', i); const q = (await f.p.locator('.ask h1').innerText()).slice(1, -1), row = SAYS.find((x) => x[1] === q && x[5] === 'drama'); got.push(row[0]); await f.p.locator('.say').filter({ hasNotText: row[2] }).first().click(); await f.p.locator('.who9 .big').click(); }
    assert.deepEqual(got, said); assert.equal(await f.p.locator('.vs9').innerText(), '친구가 더 맞혔네. 다시 해 볼래?'); assert.deepEqual([g.errors, f.errors], [[], []]); await g.ctx.close(); await f.ctx.close();
  }
  const bad = await page(browser, server.origin, { width: 390 }); await bad.go('/v51/pal/?m=who&h=99&l=1.1.1.x.99999'); await bad.p.locator('.tabs9').waitFor(); assert.equal(await bad.p.locator('.from9').count(), 0, '셋이 안 되는 링크는 보통 첫 화면이다'); assert.deepEqual(bad.errors, []); assert.deepEqual(asked, []);
});

test('#3376 최애 이름으로 찾기: 누구랑 놀까요와 편 고르기, 어디서 멈출래?는 몇 초 차이인지 알리고 친구와 견준다', OPT, async (t) => {
  const { server, browser } = await start(t), g = await page(browser, server.origin, { width: 1366 }), { p } = g; await p.addInitScript(() => { for (const x of ['stop', 'laugh']) localStorage.setItem('lt72.how.tpl.' + x, '1'); });
  await g.go('/v51/play'); await onPlay(p); const names = () => p.locator('#plays .pkWho b').allInnerTexts(); assert.ok((await names()).length > 130); await p.locator('#plays .plSeek').fill('소녀 시대'); assert.deepEqual(await names(), ['소녀시대']); await p.locator('#plays .plSeek').fill(''); assert.ok((await names()).length > 130);
  await p.evaluate(() => Arcade.open('stop')); await box(p).locator('.pkSeek').waitFor(); assert.equal(await box(p).locator('.findBox > p').innerText(), '사람들이 제일 많이 돌려 본 순간은 언제일까요? 거기다 싶을 때 [여기]를 눌러요');
  await box(p).locator('.pkSeek').fill('빅뱅'); assert.deepEqual(await box(p).locator('.pk[data-p]:visible b').allInnerTexts(), ['빅뱅']); await box(p).locator('.pk[data-p]:visible').click();
  const at = async (sec) => { await box(p).getByRole('button', { name: '여기', exact: true }).waitFor(); await until(p, () => window.__yt?.players.some((x) => !x.destroyed)); await p.evaluate((s) => { const y = window.__yt.players.filter((x) => !x.destroyed).at(-1); y.seekTo(s); }, sec); await box(p).getByRole('button', { name: '여기', exact: true }).click(); };
  const hit = await p.evaluate(() => Packs51.rows('stop-h02')[0].hit); await at(hit); await until(p, () => /초 차이/.test(document.getElementById('arcade').shadowRoot.querySelector('.bang')?.textContent || '')); const said = await box(p).locator('.hush').innerText(); assert.match(said, /초 차이/); assert.match(said, /제일 많이 본 순간 \d+:\d\d · 나 \d+:\d\d/);
  await box(p).getByRole('button', { name: '결과 보기', exact: true }).click(); await p.waitForURL('**/result'); assert.match(await p.locator('#treeOutcome').innerText(), /^[\d.]+초 차이$/); assert.deepEqual(g.errors, []);
});

async function guestFace(browser, origin, width) {
  const g = await page(browser, origin, { width, height: width === 390 ? 844 : 900 });
  const { p } = g;
  await p.addInitScript(() => localStorage.setItem('lt72.how.tpl.whothis', '1'));
  await g.go('/v51/play');
  await onPlay(p);
  await revealRose(p);
  return g;
}

async function revealRose(p) {
  await revealFace(p, 237);
  assert.equal(await box(p).locator('.face9 b').innerText(), '로제');
}

async function revealFace(p, order) {
  await p.evaluate(() => Arcade.open('whothis'));
  const board = box(p);
  await board.locator('.fbMore').waitFor();
  // 같은 소개를 견주도록 이번 한 번만 정해진 차례로 섞는다.
  await board.locator('.fbMore').evaluate((button, seed) => {
    const random = Math.random;
    try {
      Math.random = () => ((seed = seed * 16807 % 2147483647) - 1) / 2147483646;
      button.click();
    } finally { Math.random = random; }
  }, order);
  await board.locator('[data-find="0"]').click();
  await board.getByRole('button', { name: '누군지 보기' }).click();
}

async function checkRosePage(p) {
  const more = box(p).getByRole('button', { name: '이 사람 더 보기' });
  // 기대값: 단추가 하나 있고, 누르면 그룹이 아닌 로제의 주소와 이름이 나온다.
  assert.equal(await more.count(), 1);
  await more.click();
  await until(p, () => location.pathname.startsWith('/v51/p/') && !document.getElementById('personPage').hidden);
  assert.equal(decodeURIComponent(new URL(p.url()).pathname), '/v51/p/u:블랙핑크 로제');
  assert.equal(await p.locator('#pnName').innerText(), '블랙핑크 로제');
}

test('#3376 발견 결과에서 블랙핑크를 좋아하는 회원이 로제를 고르면 로제 화면을 연다', OPT, async (t) => {
  const { server, browser } = await start(t), me = await device(browser, server.origin, { width: 1366 }), { p } = me;
  await p.addInitScript(() => localStorage.setItem('lt72.how.tpl.whothis', '1'));
  await me.go('/v51/play'); await onPlay(p);
  await p.evaluate(async () => { await Store.ready(); await Taste.put((v) => ({ ...v, on: ['p:u:블랙핑크'] })); });
  // 기대값: 멤버가 아니라 그룹만 좋아요로 등록한 회원이다.
  assert.deepEqual(await p.evaluate(() => [!!Store.nick, Taste.saved().on]), [true, ['p:u:블랙핑크']]);
  await revealRose(p);
  await checkRosePage(p);
  assert.deepEqual(me.errors, []);
});

test('#3376 발견 결과에서 캣츠아이를 좋아해도 라라의 인물 단추를 그룹에 연결하지 않는다', OPT, async (t) => {
  const { server, browser } = await start(t);
  const me = await device(browser, server.origin, { width: 390, height: 844 });
  const { p } = me;
  await p.addInitScript(() => localStorage.setItem('lt72.how.tpl.whothis', '1'));
  await me.go('/v51/play');
  await onPlay(p);
  await p.evaluate(async () => {
    await Store.ready();
    await Taste.put((v) => ({ ...v, on: ['p:u:캣츠아이'] }));
  });
  await revealFace(p, 17);
  // 기대값: 그룹을 좋아하는 회원이더라도 개인 화면이 없으면 인물 단추를 보이지 않는다.
  assert.deepEqual(await p.evaluate(() => [!!Store.nick, Taste.saved().on]), [true, ['p:u:캣츠아이']]);
  assert.equal(await box(p).locator('.face9 b').innerText(), '라라');
  assert.equal(await box(p).getByRole('button', { name: '이 사람 더 보기' }).count(), 0);
  assert.deepEqual(me.errors, []);
});

test('#3376 공개 발견에서 회원이 블랙핑크 로제를 더 보고 손님에게는 목록을 주지 않는다', OPT, async (t) => {
  const { server, browser } = await start(t);
  const add = (videoId, subjectType, subjectName, title) => server.discoveryService.create({ subjectId: 'subject-b', body: {
    source: 'link', videoId, start: 3, end: 9, title, subjectName, subjectType, visibility: 'public'
  } });
  const { discovery } = await add('padiem00001', 'person', '블랙핑크 로제', '눈길이 머문 무대');
  await add('padiem00002', 'etc', '블랙핑크 로제', '블랙핑크 로제의 소품');
  await add('padiem00003', 'person', '트레저 준규', '두 번째 무대');
  // 기대값: 손님은 공개 발견 목록 대신 고정된 얼굴만 본다.
  const guest = await page(browser, server.origin, { width: 390 });
  await guest.p.addInitScript(() => localStorage.setItem('lt72.how.tpl.whothis', '1'));
  await guest.go('/v51/play'); await onPlay(guest.p);
  const empty = guest.p.waitForResponse(server.origin + '/api/v5/discoveries');
  await guest.p.evaluate(() => Arcade.open('whothis'));
  assert.deepEqual(await (await empty).json(), { discoveries: [] });
  assert.equal(await guest.p.evaluate(() => !!Store.nick), false);
  assert.deepEqual(guest.errors, []);
  await guest.ctx.close();
  const g = await device(browser, server.origin, { width: 390 }), { p } = g;
  await p.addInitScript(() => localStorage.setItem('lt72.how.tpl.whothis', '1'));
  await g.go('/v51/play'); await onPlay(p);
  const response = p.waitForResponse(server.origin + '/api/v5/discoveries');
  await p.evaluate(() => Arcade.open('whothis'));
  const { discoveries } = await (await response).json();
  // 기대값: 공개 목록의 대상 이름과 종류가 그대로 오고, 목록과 재생 중에는 이름이 보이지 않는다.
  const row = discoveries.find((d) => d.discoveryId === discovery.discoveryId);
  assert.ok(row, '회원에게 실제 공개 발견이 온다');
  assert.deepEqual([row.subjectName, row.subjectType], ['블랙핑크 로제', 'person']);
  const board = box(p), card = (id) => board.locator('[data-find]:has(img[src*="/' + id + '/"])');
  await card(row.videoId).waitFor();
  assert.doesNotMatch(await board.locator('.fbList').innerText(), /블랙핑크|로제/);
  // 기대값: 기타 주제나 이름 책에 멤버가 없는 그룹으로는 새 인물 단추가 생기지 않는다.
  for (const id of ['padiem00002', 'padiem00003']) {
    await card(id).click(); await board.locator('[data-do=who]').click();
    assert.equal(await board.locator('[data-do=more]').count(), 0);
    await board.locator('[data-do=list]').click();
  }
  await card(row.videoId).click();
  assert.doesNotMatch(await board.innerText(), /블랙핑크|로제/);
  await board.locator('[data-do=who]').click();
  // 기대값: 이름은 누군지 보기에서 처음 나오고, 그 사람의 화면으로 간다.
  assert.match(await board.innerText(), /블랙핑크 로제/);
  await checkRosePage(p);
  assert.equal(await p.evaluate(() => !!Store.nick), true);
  assert.deepEqual(g.errors, []);
});

test('#3376 발견 결과에서 손님이 로그인 없이 그 사람을 더 본다', OPT, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [1366, 390]) {
    const { p, ctx, errors } = await guestFace(browser, server.origin, width);
    const board = box(p);
    const more = board.getByRole('button', { name: '이 사람 더 보기' });
    // 기대값: 공개 인물로 가는 단추는 목록과 나도 빠졌어 사이에 있다.
    assert.deepEqual(await board.locator('.answers button').evaluateAll((bs) => bs.slice(0, 3).map((b) => b.dataset.do)), ['list', 'more', 'fell']);
    await more.click();
    await until(p, () => location.pathname.startsWith('/v51/p/') && !document.getElementById('personPage').hidden);
    assert.match(await p.locator('#pnName').innerText(), /로제/);
    assert.equal(await p.evaluate(() => !!Store.nick), false);
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test('#3376 발견 결과의 공유 창에서 블로그와 이미지 저장을 한 줄에 놓는다', OPT, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [1366, 390]) {
    const { p, ctx, errors } = await guestFace(browser, server.origin, width);
    const board = box(p);
    if (width === 1366) {
      assert.equal(await board.locator('#vol').evaluate((e) => e.getBoundingClientRect().height), 44, '소리 조절의 누르는 높이');
    }
    await board.locator('[data-do=share]').click();
    await p.locator('#share[open]:not(.busy)').waitFor();
    const look = await p.locator('#shareMore').evaluate((e) => {
      const [a, b] = [...e.querySelectorAll('button:not([hidden])')].map((q) => q.getBoundingClientRect());
      return [e.offsetHeight, a.height, b.height, b.top - a.top, b.left - a.right, e.querySelector('i').offsetWidth];
    });
    // 기대값: 두 단추가 48픽셀 한 줄, 사이 8픽셀, 그림 22픽셀이다.
    assert.deepEqual(look, [48, 48, 48, 0, 8, 22]);
    assert.equal(await p.locator('#share').evaluate((e) => Math.round(e.getBoundingClientRect().x * 2 + e.offsetWidth)), width);
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test('#3376 뭐야, 이 사람?: 얼굴 여덟을 볼 때마다 다르게 놓고, 이름과 소개는 [누군지 보기]에서만 나온다', OPT, async (t) => {
  const { FACES } = await import('../public/v51/limone/faces51.mjs'), { server, browser } = await start(t);
  for (const width of [390, 1366]) {
    const g = await page(browser, server.origin, { width }), { p } = g; await p.addInitScript(() => localStorage.setItem('lt72.how.tpl.whothis', '1')); await g.go('/v51/play'); await onPlay(p); await p.evaluate(() => Arcade.open('whothis')); await box(p).locator('[data-find]').nth(7).waitFor();
    const ids = () => box(p).locator('[data-find] img').evaluateAll((l) => l.map((i) => i.src.split('/')[4])), first = await ids(); assert.equal(first.length, 8); assert.ok(first.every((i) => FACES.some((f) => f[0] === i)));
    const text = await box(p).locator('.findBox').innerText(); for (const i of first) assert.equal(text.includes(FACES.find((f) => f[0] === i)[4].slice(0, 12)), false, '목록에 소개가 없다'); assert.match(text, /궁금한 얼굴을 골라 보세요/); assert.equal(await box(p).locator('.fbKinds').isVisible(), false);
    await box(p).getByRole('button', { name: '다른 얼굴 보기' }).click(); assert.notDeepEqual(await ids(), first); const now = await ids(); await box(p).locator('[data-find="0"]').click(); await box(p).getByRole('button', { name: '누군지 보기' }).waitFor(); assert.equal(await box(p).locator('.face9').count(), 0); await box(p).getByRole('button', { name: '누군지 보기' }).click();
    const f = FACES.find((x) => x[0] === now[0]); assert.deepEqual(await box(p).locator('.face9 > *').allInnerTexts(), [f[2], f[3], f[4]]);
    assert.ok(await p.evaluate(() => { const r = document.getElementById('arcade').shadowRoot, a = r.querySelector('.face9').getBoundingClientRect(), b = r.querySelector('.sc-film').getBoundingClientRect(), c = r.querySelector('.after').getBoundingClientRect(); const cross = (x, y) => x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1; return !cross(a, b) && !cross(a, c) && b.width >= 200 && b.height >= 200; }), '소개가 재생기와 단추를 덮지 않는다 ' + width);
    assert.deepEqual(g.errors, []); await g.ctx.close();
  }
});

test('#3376 러비톡의 첫 화면: 시연이 돌고, 이름으로 찾아 고르면 그 사람의 장면으로 시작한다. 손님은 예시 판, 회원은 방이 열리고 다시 들어와도 같은 장면이다', OPT, async (t) => {
  const { server, browser } = await start(t);
  for (const user of [null, 'subject-a']) for (const width of [390, 1366]) {
    const g = await (user ? device : page)(browser, server.origin, { width }), { p } = g; await p.addInitScript(() => { localStorage.setItem('lt72.how.tpl.talk', '1'); localStorage.setItem('lt72.how.room', '1'); });
    await g.go('/v51/play'); await onPlay(p); await p.evaluate(() => Arcade.open('talk')); await box(p).locator('.tkBox .pk[data-k]').first().waitFor(); assert.ok(await box(p).locator('.pk[data-k]').count() >= 95); assert.equal(await box(p).locator('.tkSteps li').count(), 3);
    await box(p).locator('.pkSeek').fill('뉴진스'); assert.deepEqual(await box(p).locator('.pk[data-k]:visible b').allInnerTexts(), ['뉴진스']); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await box(p).locator('.pk[data-k]:visible').click();
    if (!user) { await box(p).locator('.sc-film iframe').waitFor(); assert.equal(new URL(p.url()).pathname, '/v51/play'); assert.deepEqual(g.errors, []); await g.ctx.close(); continue; }
    await p.waitForURL('**/v51/room?k=*'); await box(p).locator('#send').waitFor(); assert.equal(await box(p).locator('#send').innerText(), '보내기'); assert.match(await box(p).locator('.after .stRule').innerText(), /장면을 하나 골라/);
    const pics = () => box(p).locator('.picker img').evaluateAll((l) => l.map((i) => i.src)), was = await pics(); assert.ok(was.length >= 4); await box(p).locator('#send').click(); await until(p, () => /친구 초대/.test(document.getElementById('arcade').shadowRoot.querySelector('.after .stRule')?.textContent || ''));
    assert.ok(await box(p).locator('#invite').evaluate((e) => e.classList.contains('yes'))); assert.deepEqual(g.errors, []); await g.ctx.close();
  }
});
