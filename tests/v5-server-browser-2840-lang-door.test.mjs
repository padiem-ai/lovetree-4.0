// #2840 (2 연결) 러브트리 5 화면 시험 — 언어·대문 주제.
// 공통 준비(서버·화면 열기·공용 도움 함수)는 tests/helpers/v5-server-2840.mjs 에 있다.
// 원래 tests/v5-server-browser-2840.test.mjs 한 파일이던 시험을 CI 파일 시간 초과를 막기 위해 주제별로 옮겼다(시험 내용·기대값은 그대로).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, ROOT, SITE, VIDEO, REQUIRE, page, nick, device, LANGS5, hangulLeft, langPage, MOMENTS, saveTree, openTree, tightOn, PLAY7, arcade, playMe, skipTour, arcadeAudit, F_MOMENTS, fOpenTree, fGuest, heroGuest, heroHead, V4, shapeAudit, V15, shapeAudit15, cupAudit, auditHitOwners , launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';
import { validateState } from '../public/v41/domain.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #2840 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #2840 화면 시험을 건너뜀'; }
const launchBrowser = () => launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));

test('#3000 언어 잇기: 4.1 에서 고른 언어(lt41.lang)를 v5 가 따르고, v5 에서 고르면 4.1 저장값도 바뀌며, 4.1 링크는 ?lang 을 단다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', locale: 'ko-KR' });
  // 4.1 에서 English 를 골라 둔 사람(lt41.lang=en), 브라우저는 한국어.
  await ctx.addInitScript(() => { try { if (!localStorage.getItem('lt41.lang')) localStorage.setItem('lt41.lang', 'en'); } catch {} });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(server.origin + '/auth/login?next=%2Fv5%2F', { waitUntil: 'load' });
  await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
  assert.equal(await p.evaluate(() => document.documentElement.lang), 'en', '4.1 에서 고른 English 를 v5 가 따른다');
  assert.equal(await p.evaluate(() => document.querySelector('#menu button').textContent), 'Home', '홈 머리줄이 영어');
  assert.equal(await p.evaluate(() => document.querySelector('#homeTop a[data-to41]').getAttribute('href')), '/v41/?lang=en', '4.1 단추가 지금 언어를 주소에 단다');
  // v5 에서 日本語를 고르면: v5 저장(lt72.lang)과 4.1 저장(lt41.lang)이 함께 바뀌고 화면이 다시 열린다.
  await p.evaluate(() => { const b = (document.getElementById('myhome').hidden ? document.getElementById('door').shadowRoot : document).querySelector('[data-lang-go]'); b.click(); });
  await p.waitForFunction(() => document.getElementById('langPop').matches(':popover-open'), null, { timeout: 10000 });
  const rows = await p.evaluate(() => [...document.querySelectorAll('#langPop button')].map((b) => b.getAttribute('lang')));
  assert.deepEqual(rows, LANGS5, '언어 고르기 판에 여섯 언어');
  await p.evaluate(() => document.querySelector('#langPop button[lang=ja]').click());
  await p.waitForFunction(() => document.documentElement.lang === 'ja' && typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
  assert.deepEqual(await p.evaluate(() => [localStorage.getItem('lt72.lang'), localStorage.getItem('lt41.lang')]), ['ja', 'ja'], 'v5 와 4.1 저장값이 함께 바뀐다');
  assert.equal(await p.evaluate(() => document.querySelector('#homeTop a[data-to41]').getAttribute('href')), '/v41/?lang=ja', '바꾼 언어가 4.1 링크에 붙는다');
  // #790: 4.1 도 이제 태국어·포르투갈어를 안다 — 고르면 4.1 저장값과 4.1 링크 주소에도 붙는다.
  for (const code of ['th', 'pt']) {
    await p.evaluate(() => localStorage.setItem('lt41.lang', 'ja'));
    await p.evaluate(() => { const b = (document.getElementById('myhome').hidden ? document.getElementById('door').shadowRoot : document).querySelector('[data-lang-go]'); b.click(); });
    await p.waitForFunction(() => document.getElementById('langPop').matches(':popover-open'), null, { timeout: 10000 });
    await p.evaluate((c) => document.querySelector('#langPop button[lang=' + c + ']').click(), code);
    const want = code === 'pt' ? 'pt-BR' : code;
    await p.waitForFunction((w) => document.documentElement.lang === w && typeof Store === 'object' && Store.nick === 'tester_a', want, { timeout: 20000 });
    assert.deepEqual(await p.evaluate(() => [localStorage.getItem('lt72.lang'), localStorage.getItem('lt41.lang'), document.querySelector('#homeTop a[data-to41]').getAttribute('href')]), [code, code, '/v41/?lang=' + code], code + ' 는 4.1 저장값과 주소에도 붙는다');
  }
  // 번역 보기는 화면 언어로 번역을 청한다 — pt 도 서버가 받는 대상 언어다(4.1 은 pt 를 모르므로 ko 로 두지 않는다).
  const asked = [];
  await p.route('**/api/text-translations', (route) => { asked.push(route.request().postDataJSON().target_lang); return route.fulfill({ json: { status: 'ok', source_language: 'ko', target_lang: 'pt', translated_text: 'olá', detected_lang: 'ko' } }); });
  await p.evaluate(() => account.translateComment('cmt-lang-0001', 'share-lang-0000000001'));
  assert.deepEqual(asked, ['pt'], '화면 언어 pt 로 번역을 청한다');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('#3000 묶음 B 게스트 홈 hero: 로그인 안 한 첫 화면 · ?font=a·b 글자 크기 · 실제 놀이 예시에 러브트리 추천 표시 · 44px · 대문 가는 길 · 로그인하면 기존 홈 (1366·390)', { skip: REQUIRE ? false : skip, timeout: 280000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [1366, 390]) {
    // 기본(주소에 font 없음) = 2판 기본값 b: 1366 50.54px/320 · 390 29.25px/320
    const g = await heroGuest(browser, server.origin, width, '/v5/');
    const b0 = await heroHead(g.p);
    assert.equal(b0.fontB, true, width + ': 기본은 글꼴 판 b');
    assert.ok(Math.abs(b0.size - (width === 1366 ? 50.54 : 29.25)) < 1, width + ': font b 큰 제목 ' + b0.size.toFixed(2) + 'px');
    assert.equal(b0.weight, 320, width + ': font b 제목 굵기 320');
    assert.equal(b0.pick, '러브트리 추천', width + ': 예시에 러브트리 추천 표시');
    assert.equal(b0.door, '대문 구경하기', width + ': 대문으로 가는 길');
    assert.ok(b0.primary.includes('바로 해 보기'), width + ': 바로 해 보기 단추');
    assert.equal(b0.digits, false, width + ': hero 에 지어낸 숫자 없음 — ' + b0.text);
    assert.equal(b0.dots.length, 5, width + ': 장 다섯');
    assert.equal(b0.dots[0].sel, 'true', width + ': 첫 장이 골라져 있다');
    assert.deepEqual(b0.tight, [], width + ': hero 누름 칸 44px 미만 0');
    assert.ok(b0.overflow <= 1, width + ': 가로 넘침 0');
    if (b0.nextTop != null) assert.ok(b0.nextTop >= b0.heroBottom - 1, width + ': hero 와 아래 줄이 겹치지 않는다 ' + b0.heroBottom.toFixed(0) + ' / ' + b0.nextTop.toFixed(0));
    // 예시 자료는 실제 것: 장 이름·순간이 Arcade.examples(놀이 판 data.js)와 같다.
    assert.ok(Array.isArray(b0.examples) && b0.examples.length >= 5, width + ': 실제 놀이 예시가 있다');
    const titles = b0.examples.map((x) => x.title);
    assert.ok(b0.dots.every((d) => titles.includes(d.label)), width + ': 장마다 실제 놀이 이름');
    // 놀이 목록 줄: 실제 SITE.plays 다섯 + 러브트리 추천 머리글
    assert.equal(b0.lanePlayHead, '러브트리 추천', width + ': 놀이 목록 줄 머리글');
    assert.equal(b0.plays.length, 5, width + ': 실제 놀이 목록 다섯');
    // 장을 바꾸면 제목이 바뀐다. [바로 해 보기] 로 그 놀이가 열린다.
    await g.p.locator('#todayHero .heroDots button').nth(1).click();
    await g.p.waitForTimeout(250);
    const b1 = await heroHead(g.p);
    assert.equal(b1.dots[1].sel, 'true', width + ': 둘째 장이 골라져 있다');
    assert.equal(b1.kicker, b1.dots[1].label, width + ': 둘째 장 이름');
    assert.notEqual(b1.h1, b0.h1, width + ': 장을 바꾸면 제목이 바뀐다');
    await g.p.locator('#todayHero .primary').click();
    await g.p.waitForFunction(() => !!document.getElementById('arcade')?.shadowRoot?.querySelector('#modal[open]'), null, { timeout: 15000 });
    const opened = await g.p.evaluate(() => document.getElementById('arcade').shadowRoot.querySelector('#dialogTitle')?.textContent || '');
    assert.equal(opened, b1.dots[1].label, width + ': 바로 해 보기로 그 놀이가 열린다');
    await g.p.evaluate(() => Arcade.shut());
    await g.p.waitForTimeout(200);
    // 대문 가는 길: hero 의 [대문 구경하기] → 대문, 다시 '/' → hero
    await g.p.locator('#todayHero .heroDoor').click();
    await g.p.waitForFunction(() => location.pathname === '/v5/door' && !document.getElementById('door').hidden, null, { timeout: 10000 });
    assert.deepEqual(await g.p.evaluate(() => ({ path: location.pathname, door: !document.getElementById('door').hidden, myhome: !document.getElementById('myhome').hidden })), { path: '/v5/door', door: true, myhome: false }, width + ': hero 에서 대문으로 간다');
    await g.p.goto(server.origin + '/v5/', { waitUntil: 'load' });
    await g.p.waitForFunction(() => { const h = document.querySelector('#todayHero h1'); return h && h.textContent.trim() && !document.getElementById('heroSlot').hidden; }, null, { timeout: 25000 });
    assert.deepEqual(g.errors, [], width + ': hero 화면 오류 0');
    await g.ctx.close();
    // ?font=a = 2판 a: 1366 75.13px/700 · 390 44px/700
    const ga = await heroGuest(browser, server.origin, width, '/v5/?font=a');
    const fa = await heroHead(ga.p);
    assert.equal(fa.fontB, false, width + ': ?font=a 는 글꼴 판 a');
    assert.ok(Math.abs(fa.size - (width === 1366 ? 75.13 : 44)) < 1.2, width + ': font a 큰 제목 ' + fa.size.toFixed(2) + 'px');
    assert.equal(fa.weight, 700, width + ': font a 제목 굵기 700');
    assert.ok([], width + ': font a 누름 칸 이상 없음');
    assert.deepEqual(fa.tight, [], width + ': font a 누름 칸 44px 미만 0');
    assert.equal(fa.fontB === false && fa.h1.length > 0, true, width + ': font a 제목 글');
    assert.deepEqual(ga.errors, [], width + ': font a 화면 오류 0');
    await ga.ctx.close();
    // ?font=b 도 기본과 같다
    const gb = await heroGuest(browser, server.origin, width, '/v5/?font=b');
    const fb = await heroHead(gb.p);
    assert.equal(fb.fontB, true, width + ': ?font=b 는 글꼴 판 b');
    assert.ok(Math.abs(fb.size - (width === 1366 ? 50.54 : 29.25)) < 1, width + ': font b 큰 제목 ' + fb.size.toFixed(2) + 'px');
    assert.deepEqual(gb.errors, [], width + ': font b 화면 오류 0');
    await gb.ctx.close();
    // 로그인하면 홈은 지금 그대로(hero 없음)
    const me = await device(browser, server.origin, { width });
    await me.go('/v5/');
    await me.p.waitForFunction(() => document.documentElement.classList.contains('up') && !document.getElementById('flow').hidden, null, { timeout: 20000 });
    await me.p.waitForTimeout(300);
    const home = await me.p.evaluate(() => ({ myhome: !document.getElementById('myhome').hidden, door: !document.getElementById('door').hidden, heroSlot: document.getElementById('heroSlot').hidden, hero: document.querySelector('#todayHero')?.hidden ?? true, flow: !document.getElementById('flow').hidden, empty: !document.getElementById('empty').hidden }));
    assert.deepEqual(home, { myhome: true, door: false, heroSlot: true, hero: true, flow: true, empty: true }, width + ': 로그인 홈은 hero 없이 그대로');
    assert.deepEqual(me.errors, [], width + ': 로그인 홈 화면 오류 0');
    await me.ctx.close();
  }
});

// #3022: v5 메뉴 읽기 이름은 고른 말의 사전 열쇠(menu)를 쓰고, 대문의 영문 장식·지어낸 한글 샘플 문장은 빼며 예시에는 러브트리 추천 표시를 단다.

test('#3022 대문: 메뉴 읽기 이름이 일본어이고 예시는 러브트리 추천 표시이며 영문 장식·지어낸 한글 문장이 없다(390)', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const { p, errors, go } = await page(browser, server.origin, { width: 390, theme: 'light', lang: 'ja' });
  await go('/v5/door');
  await p.waitForFunction(() => !!document.getElementById('door')?.shadowRoot?.querySelector('#piles .pile'), null, { timeout: 20000 });
  const got = await p.evaluate(() => {
    const root = document.getElementById('door').shadowRoot;
    const nav = document.getElementById('menu');
    const poster = root.querySelector('.poster h2.pick');
    const piles = [...root.querySelectorAll('#piles .pile')];
    const text = root.textContent;
    return {
      navLabel: nav.getAttribute('aria-label'),
      navKey: nav.getAttribute('data-tl'),
      pick: poster?.textContent.trim(),
      expected: globalThis.T('lovetreePick'),
      hasEnglish: /EVERY\s*MOMENT\s*MOVES/i.test(text),
      sampleNotes: ['주유소에서 눈이 마주친 순간', '다시 한 번 보고 싶어서', '결국 다섯 명 이름을 외웠다'].filter(s => text.includes(s)),
      piles: piles.length,
      examples: piles.filter(el => el.dataset.example === '1').length,
      hangulPileTitles: piles.map(el => el.querySelector('b')?.textContent || '').filter(s => /[가-힣]/.test(s))
    };
  });
  assert.equal(got.navKey, 'menu', '메뉴 읽기 이름은 사전 열쇠');
  assert.equal(got.navLabel, 'メニュー', '일본어 메뉴 읽기 이름');
  assert.ok(got.expected && got.expected !== 'lovetreePick', '러브트리 추천 열쇠가 사전에 있다');
  assert.equal(got.pick, got.expected + '.', '대문 표시 문구');
  assert.equal(got.hasEnglish, false, '영문 장식 문장 없음');
  assert.deepEqual(got.sampleNotes, [], '지어낸 한글 샘플 문장 없음');
  assert.ok(got.piles > 0 && got.examples === got.piles, '대문 예시 트리 모두 예시 표시');
  assert.deepEqual(got.hangulPileTitles, [], '일본어 대문 예시 트리 이름에 한글 없음');
  assert.deepEqual(errors, [], '화면 오류 없음');
});

// #3031: v5 처음 방문 언어 — ko-KR 이면 ko, 그 밖(en-US·ja-JP·th-TH)은 en. ?lang=ja·저장 ja 는 일본어 유지.
// 4.1 단추는 지금 화면 언어 ?lang 을 늘 달고, 실제 누름 칸이 44px 이상이다(1280·1366·390).
test('#3031 v5 처음 방문 언어·러브트리 4.1 단추 ?lang·44px', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const openV5 = async ({ locale, width = 1280, query = '', store = null }) => {
    const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, locale, reducedMotion: 'reduce', deviceScaleFactor: 1, isMobile: width === 390, hasTouch: width === 390 });
    if (store) await ctx.addInitScript(({ k, v }) => { try { localStorage.setItem(k, v); } catch {} }, store);
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(String(e)));
    await p.goto(server.origin + '/v5/' + query, { waitUntil: 'load' });
    await p.waitForFunction(() => {
      if (typeof LT !== 'object') return false;
      const home = document.querySelector('#homeTop a[data-to41]');
      if (home && home.getClientRects().length && home.getBoundingClientRect().width > 0) return true;
      const door = document.getElementById('door')?.shadowRoot?.querySelector('a.to41');
      return !!door && door.getClientRects().length > 0 && door.getBoundingClientRect().width > 0;
    }, null, { timeout: 20000 });
    return { ctx, p, errors };
  };
  const readV5 = (p) => p.evaluate(() => {
    const shown = (a) => !!a && a.getClientRects().length > 0 && a.getBoundingClientRect().width > 0;
    const a = shown(document.querySelector('#homeTop a[data-to41]')) ? document.querySelector('#homeTop a[data-to41]')
      : document.getElementById('door')?.shadowRoot?.querySelector('a.to41');
    const r = a.getBoundingClientRect();
    return {
      lang: document.documentElement.lang, text: a.textContent.trim(), href: a.getAttribute('href'),
      where: a.closest ? (a.closest('#door') ? 'door' : 'homeTop') : 'doorShadow',
      w: r.width, h: r.height, right: r.right,
      stored: (() => { try { return localStorage.getItem('lt72.lang'); } catch { return null; } })(),
      overflow: document.documentElement.scrollWidth - innerWidth
    };
  });
  try {
    const TEXT = { ko: '러브트리 4.1', en: 'LoveTree 4.1', ja: 'ラブツリー 4.1' };
    // 브라우저 첫 언어만 있을 때(저장값·주소 없음)
    for (const [locale, want] of [['ko-KR', 'ko'], ['en-US', 'en'], ['ja-JP', 'en'], ['th-TH', 'en']]) {
      for (const width of [1280, 1366, 390]) {
        const { ctx, p, errors } = await openV5({ locale, width });
        try {
          const got = await readV5(p);
          const tag = `${locale}/${width}`;
          assert.equal(got.lang, want, tag + ' 처음 방문 문서 언어');
          assert.equal(got.href, '/v41/?lang=' + want, tag + ' 4.1 단추 주소');
          assert.equal(got.text, TEXT[want], tag + ' 4.1 단추 글자(지금 언어)');
          assert.ok(got.w >= 44 && got.h >= 44, tag + ' 4.1 단추 누름 칸 44px 이상 ' + JSON.stringify({ w: got.w, h: got.h }));
          assert.ok(got.right <= width + 1, tag + ' 4.1 단추 화면 안');
          assert.ok(got.overflow <= 0, tag + ' 가로 넘침 ' + got.overflow);
          assert.equal(got.stored, null, tag + ' 브라우저 자동 선택은 저장하지 않는다');
          assert.deepEqual(errors, [], tag + ' 화면 오류 없음');
        } finally { await ctx.close(); }
      }
    }
    // ?lang=ja — en-US 브라우저에서도 일본어, 기기 저장 없음
    {
      const { ctx, p } = await openV5({ locale: 'en-US', query: '?lang=ja' });
      try {
        const got = await readV5(p);
        assert.equal(got.lang, 'ja', '?lang=ja v5 문서 언어');
        assert.equal(got.href, '/v41/?lang=ja', '?lang=ja v5 4.1 단추 주소');
        assert.equal(got.text, 'ラブツリー 4.1', '?lang=ja v5 4.1 단추 글자');
        assert.equal(got.stored, null, '?lang=ja 는 v5 기기 저장값(lt72.lang)을 만들지 않는다');
        assert.ok(got.w >= 44 && got.h >= 44, '?lang=ja v5 4.1 단추 44px 이상');
      } finally { await ctx.close(); }
    }
    // 저장값 ja — ko-KR·en-US 브라우저에서도 일본어 유지(lt72.lang·lt41.lang 둘 다)
    for (const [key, locale] of [['lt72.lang', 'ko-KR'], ['lt41.lang', 'en-US']]) {
      const { ctx, p } = await openV5({ locale, store: { k: key, v: 'ja' } });
      try {
        const got = await readV5(p);
        assert.equal(got.lang, 'ja', key + ' 저장 ja v5 문서 언어');
        assert.equal(got.href, '/v41/?lang=ja', key + ' 저장 ja v5 4.1 단추 주소');
        assert.equal(got.text, 'ラブツリー 4.1', key + ' 저장 ja v5 4.1 단추 글자');
        assert.ok(got.w >= 44 && got.h >= 44, key + ' 저장 ja v5 4.1 단추 44px 이상');
      } finally { await ctx.close(); }
    }
  } finally {
    await browser.close();
    await server.close();
  }
});

// #3045 (1) 누름 칸 주인 확인: 화면에 보이는 단추·링크·입력마다 가운데와 누름 칸 네 가장자리 안쪽을
// document.elementFromPoint(그림자 뿌리까지) 로 찍어 그 요소(또는 그 안)가 잡히는지, 누름 칸이 44px 이상인지,
// 이웃 누름 칸과 겹치지 않는지, 가로로 넘치지 않는지 본다. 숨은 것·잘려 안 보이는 것은 빼고 본다(auditHitOwners).
// 겹쳐 그리는 보기(나무 부채꼴·카드 위 핀 등)는 '보이는 대로 눌림' 검사(auditOverlapOwners)로 본다.
const HIT_MOMENTS = Array.from({ length: 7 }, (_, i) => ({
  momentKey: 'hito-moment-0000' + (i + 1), id: VIDEO, start: 1 + i * 2, hit: 2 + i * 2, end: 5 + i * 2, whole: false, out: false,
  note: '순간 ' + (i + 1), memo: i < 2 ? '메모 ' + (i + 1) : '', shape: '하트', vertical: false, videoTitle: '영상 ' + (i + 1),
  ...(i < 2 ? { ticks: [] } : {})
}));
const HIT_DOOR_SECTIONS = ['hello', 'trees', 'moment', 'friends', 'styles'];

async function hitAuditScreens(browser, server, width, themes) {
  const rows = []; const fails = [];
  const run = async (p, label, opts = {}) => {
    const a = await p.evaluate(auditHitOwners, opts);
    rows.push({ label, count: a.count });
    if (!a.count) fails.push([label, 'count', 0]);
    if (a.misses.length) fails.push([label, 'misses', a.misses.length, a.misses.slice(0, 4).map((m) => m.name + ' <- ' + m.miss.map((x) => x.at + ':' + x.cover).join(' | '))]);
    if (a.small.length) fails.push([label, 'small', a.small.length, a.small.slice(0, 6)]);
    if (a.overlaps.length) fails.push([label, 'overlaps', a.overlaps.length, a.overlaps.slice(0, 6).map((o) => o.a + ' x ' + o.b + ' ' + o.w + 'x' + o.h)]);
    if (a.overflowX > 0) fails.push([label, 'overflowX', a.overflowX]);
  };
  for (const theme of themes) {
    const tag = width + '-' + theme;
    // --- 로그인 전: 첫 화면(게스트 홈) · 대문 다섯 마당 ---
    const g = await page(browser, server.origin, { width, theme, lang: 'ko' });
    await g.go('/v5/');
    await g.p.waitForFunction(() => typeof Store === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    await g.p.waitForTimeout(700);
    await run(g.p, tag + ' guest-home');
    await g.go('/v5/door');
    await g.p.waitForFunction(() => typeof Door === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    await g.p.waitForTimeout(800);
    for (const sec of HIT_DOOR_SECTIONS) {
      await g.p.evaluate((id) => { const r = document.getElementById('door').shadowRoot; r.getElementById(id)?.scrollIntoView({ block: 'start', behavior: 'instant' }); }, sec);
      await g.p.waitForTimeout(250);
      await run(g.p, tag + ' door-' + sec);
    }
    if (g.errors.length) fails.push([tag + ' guest-errors', g.errors.slice(0, 3)]);
    await g.ctx.close();
    // --- 로그인 뒤: 홈 · 트리(보기 메뉴·댓글 자리·쪽지) · 프로필 두 칸 메뉴 · 내 러비 창 · 나의 공간 · 놀이(입구·한 판·발견 올리기·보기·결과) · 도전 ---
    const { ctx, p, errors, go } = await page(browser, server.origin, { width, theme, lang: 'ko' });
    await go('/auth/login?next=%2Fv5%2F');
    await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
    await p.waitForFunction(() => document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    await p.waitForTimeout(700);
    await run(p, tag + ' home');
    const key = await p.evaluate(async (M) => (await account.save({ name: '누름 칸 시험 트리', skin: 'mind', moments: M })).key, HIT_MOMENTS);
    await go('/v5/tree?t=' + encodeURIComponent(key));
    await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
    await p.waitForTimeout(600);
    await run(p, tag + ' tree');
    await p.locator('#seeShape').click();
    await p.waitForFunction(() => !document.getElementById('shapeMenu').hidden, null, { timeout: 5000 });
    await p.waitForTimeout(250);
    await run(p, tag + ' shape-menu', { within: '#shapeMenu' });
    await p.locator('#seeShape').click();
    await p.waitForTimeout(200);
    await p.locator('#seeTalk').click();
    await p.waitForFunction(() => !document.getElementById('sidePanel').hidden, null, { timeout: 8000 });
    await p.waitForTimeout(700);
    await run(p, tag + ' talk-panel', { within: '#sidePanel' });
    await p.locator('#seeTalk').click();
    await p.waitForTimeout(300);
    await p.locator('#say [data-strip=memo]').click();
    await p.waitForTimeout(500);
    await run(p, tag + ' memo', { within: '#paperSlot' });
    await p.locator('#say [data-strip=flow]').click();
    await p.waitForTimeout(200);
    // #3060 A-6: 프로필 → [내 러비] · [나가기] 두 칸 메뉴 → 계정 창
    await p.locator('#meGo').click();
    await p.waitForFunction(() => !document.getElementById('quickOut').hidden, null, { timeout: 5000 });
    await p.waitForTimeout(200);
    await run(p, tag + ' quick-menu', { within: '#quickOut' });
    const qmenu = await p.evaluate(() => [...document.querySelectorAll('#quickOut button')].map((b) => b.textContent));
    if (!(qmenu.length === 2 && qmenu[0] === '내 러비' && qmenu[1] === '나가기')) fails.push([tag + ' quick-menu-text', qmenu]);
    await p.keyboard.press('Escape');
    if (!(await p.evaluate(() => document.getElementById('quickOut').hidden))) fails.push([tag + ' quick-menu-esc', 'still open']);
    await p.locator('#meGo').click();
    await p.waitForFunction(() => !document.getElementById('quickOut').hidden, null, { timeout: 5000 });
    await p.locator('#quickMe').click();
    await p.waitForFunction(() => document.getElementById('me').open, null, { timeout: 5000 });
    await p.waitForTimeout(300);
    await run(p, tag + ' me-dialog');
    await p.evaluate(() => document.getElementById('me').close());
    await go('/v5/space');
    await p.waitForFunction(() => document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    await p.waitForTimeout(700);
    await run(p, tag + ' space');
    await go('/v5/');
    await p.waitForFunction(() => document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    await p.waitForTimeout(500);
    await p.evaluate(() => { Arcade.shut(); Arcade.open('whothis'); });
    await p.waitForFunction(() => document.getElementById('arcade')?.shadowRoot?.querySelector('#panel .askBox, #panel [data-a]'), null, { timeout: 15000 });
    await p.waitForTimeout(700);
    const skipTour = async () => { const b = p.locator('#arcade').locator('.gtour .gskip'); if (await b.count()) await b.first().click({ timeout: 3000 }).catch(() => { }); };
    await skipTour();
    await p.waitForTimeout(200);
    await run(p, tag + ' play-entry');
    await p.locator('#arcade').locator('.askPlay').click();
    await p.locator('#arcade').locator('[data-a="3"]').waitFor({ timeout: 10000 });
    await skipTour();
    await p.waitForTimeout(400);
    await run(p, tag + ' play-round');
    await p.locator('#arcade').locator('[data-a="3"]').click();
    await p.locator('#arcade').locator('#discTitle').waitFor({ timeout: 10000 });
    await p.waitForTimeout(300);
    await run(p, tag + ' discovery-publish');
    await p.locator('#arcade').locator('#discCancel').click();
    await p.waitForTimeout(200);
    await p.evaluate(() => { Arcade.shut(); Arcade.open('whothis'); });
    await p.locator('#arcade').locator('.askPlay').waitFor({ timeout: 10000 });
    await skipTour();
    await p.locator('#arcade').locator('.askPlay').click();
    await p.locator('#arcade').locator('[data-a="4"]').click();
    await p.locator('#arcade').locator('#discFell, .discPick').first().waitFor({ timeout: 10000 });
    await p.waitForTimeout(400);
    await run(p, tag + ' discovery-view');
    await p.locator('#arcade').locator('#discClose').click().catch(() => { });
    await p.waitForTimeout(200);
    await p.evaluate(async () => {
      Arcade.shut();
      const m = { momentKey: 'hitres00000001', id: 'dQw4w9WgXcQ', start: 3, hit: 4.5, end: 9, whole: false, out: false, note: '빠졌어', memo: '', shape: '하트', vertical: false, videoTitle: '영상' };
      Store.setResult({ kind: 'play', name: '뭐야, 이 사람?', skin: 'love', characterId: 'laugh', moments: [m], play: { id: 'whothis', name: '뭐야, 이 사람?', version: 1, mode: 'solo', turns: [{ at: 0, choice: '빠졌어' }], score: 0, result: '빠졌어 · 뭐야, 이 사람?', big: null, custom: false }, dare: '', versus: '' });
      await Store.saveResult();
      LT.swap('/result');
    });
    await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
    await p.waitForTimeout(700);
    await run(p, tag + ' play-result');
    const playKey = await p.evaluate(async (M) => (await account.save({
      name: '도전 놀이 트리', kind: 'play', skin: 'love',
      play: { name: '뭐야, 이 사람?', version: 1, turns: [{ at: 0, choice: '빠졌어' }] },
      moments: [M[0], M[1]]
    })).key, HIT_MOMENTS);
    await go('/v5/tree?t=' + encodeURIComponent(playKey) + '&play=1');
    await p.waitForFunction(() => document.getElementById('arcade')?.shadowRoot?.querySelector('#modal[open]'), null, { timeout: 15000 });
    await p.waitForTimeout(800);
    await skipTour();
    await p.waitForTimeout(200);
    await run(p, tag + ' dare');
    if (errors.length) fails.push([tag + ' errors', errors.slice(0, 3)]);
    await ctx.close();
  }
  return { rows, fails };
}

test('#3045 누름 칸 주인 390: 홈·대문·트리·댓글·쪽지·러비 창·공간·놀이·발견·결과·도전 (밤·정원)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const out = await hitAuditScreens(browser, server, 390, ['dark', 'light']);
  assert.equal(out.rows.length, 40, '화면 20곳 × 두 테마');
  assert.deepEqual(out.fails, [], '390 누름 칸 주인: 걸림 0 — ' + JSON.stringify(out.fails));
});

test('#3045 누름 칸 주인 1366: 홈·대문·트리·댓글·쪽지·러비 창·공간·놀이·발견·결과·도전 (밤·정원)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const out = await hitAuditScreens(browser, server, 1366, ['dark', 'light']);
  assert.equal(out.rows.length, 40, '화면 20곳 × 두 테마');
  assert.deepEqual(out.fails, [], '1366 누름 칸 주인: 걸림 0 — ' + JSON.stringify(out.fails));
});

test('#3063 M0 5.1 미리 보기: /v51/ 껍데기·판 알약 셋·640 이하 판 시트·?lang 유지·390/1366 넘침 0·콘솔 오류 0', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });

  // 1) 넓은 화면(1366): /v51/?lang=ja — 알약 셋, 현재 5.1, 링크 모두 ?lang=ja 유지, 5→5.1 이동도 유지
  const wide = await page(browser, server.origin, { width: 1366, lang: 'ko' });
  await wide.go('/v51/?lang=ja');
  await wide.p.waitForFunction(() => document.documentElement.classList.contains('up') && document.querySelectorAll('#homeTop .verSwitch a[data-ver]').length === 3, null, { timeout: 20000 });
  const w = await wide.p.evaluate(() => {
    const nav = document.querySelector('#homeTop .verSwitch');
    const vis = (el) => { const cs = getComputedStyle(el); return el.getClientRects().length > 0 && cs.display !== 'none' && cs.visibility !== 'hidden'; };
    const hit = (el) => {
      const r = el.getBoundingClientRect(); let l = r.left, tp = r.top, rt = r.right, bt = r.bottom;
      for (const ps of ['::before', '::after']) {
        const a = getComputedStyle(el, ps); if (!a || a.content === 'none' || a.position !== 'absolute') continue;
        const off = (v, dim) => (v === 'auto' || v === '' ? NaN : String(v).endsWith('%') ? (dim * parseFloat(v)) / 100 : parseFloat(v));
        const L = off(a.left, r.width), R = off(a.right, r.width), T = off(a.top, r.height), B = off(a.bottom, r.height);
        if (!isNaN(L)) l = Math.min(l, r.left + L); if (!isNaN(R)) rt = Math.max(rt, r.right - R);
        if (!isNaN(T)) tp = Math.min(tp, r.top + T); if (!isNaN(B)) bt = Math.max(bt, r.bottom - B);
      }
      return { w: rt - l, h: bt - tp, left: l, right: rt, top: tp, bottom: bt };
    };
    const links = [...nav.querySelectorAll('a[data-ver]')];
    return {
      lang: document.documentElement.lang,
      navLabel: nav.getAttribute('aria-label'),
      openShown: vis(nav.querySelector('.verOpen')),
      items: links.map(a => ({ ver: a.dataset.ver, href: a.getAttribute('href'), current: a.getAttribute('aria-current'), text: a.textContent.trim(), label: a.getAttribute('aria-label'), shown: vis(a), hit: hit(a) })),
      overflow: document.documentElement.scrollWidth - innerWidth,
      headerOverflow: document.getElementById('homeTop').scrollWidth - document.getElementById('homeTop').clientWidth
    };
  });
  assert.equal(w.lang, 'ja', '?lang=ja 로 열면 화면 말이 ja');
  assert.equal(w.navLabel, '판 고르기');
  assert.equal(w.items.map(x => x.ver).join(','), '41,5,51', '알약 셋(4.1·5·5.1)');
  assert.equal(w.items.filter(x => x.shown).length, 3, '넓은 화면은 알약 셋이 보인다');
  assert.equal(w.openShown, false, "넓은 화면은 '판' 단추를 숨긴다");
  assert.deepEqual(w.items.map(x => x.current), [null, null, 'page'], '현재 판 5.1 에만 aria-current=page');
  assert.deepEqual(w.items.map(x => x.href), ['/v41/?lang=ja', '/v5/?lang=ja', '/v51/?lang=ja'], '모든 판 링크가 ?lang=ja 를 지킨다');
  for (const it of w.items) {
    assert.ok(it.hit.w >= 43.6 && it.hit.h >= 43.6, '알약 누름 칸 44px: ' + it.ver + ' ' + it.hit.w.toFixed(1) + 'x' + it.hit.h.toFixed(1));
    assert.ok(it.hit.left >= 0 && it.hit.right <= 1366, '알약이 화면 안: ' + it.ver);
  }
  assert.ok(w.overflow <= 0 && w.headerOverflow <= 0, '1366 넘침 0 — ' + JSON.stringify([w.overflow, w.headerOverflow]));

  await Promise.all([wide.p.waitForURL(/\/v5\/\?lang=ja$/, { timeout: 15000 }), wide.p.locator('#homeTop .verSwitch a[data-ver="5"]').click()]);
  await wide.p.waitForFunction(() => document.documentElement.classList.contains('up') && document.querySelectorAll('#homeTop .verSwitch a[data-ver]').length === 3, null, { timeout: 20000 });
  const on5 = await wide.p.evaluate(() => ({
    lang: document.documentElement.lang,
    path: location.pathname + location.search,
    cur: [...document.querySelectorAll('#homeTop .verSwitch a[data-ver]')].map(a => [a.dataset.ver, a.getAttribute('aria-current'), a.getAttribute('href')]),
    overflow: document.documentElement.scrollWidth - innerWidth
  }));
  assert.equal(on5.lang, 'ja');
  assert.equal(on5.path, '/v5/?lang=ja');
  assert.deepEqual(on5.cur, [['41', null, '/v41/?lang=ja'], ['5', 'page', '/v5/?lang=ja'], ['51', null, '/v51/?lang=ja']], '/v5/ 에서는 5 가 현재이고 링크 셋 다 ja 유지');
  assert.ok(on5.overflow <= 0, '/v5/ 1366 넘침 0');
  await Promise.all([wide.p.waitForURL(/\/v51\/\?lang=ja$/, { timeout: 15000 }), wide.p.locator('#homeTop .verSwitch a[data-ver="51"]').click()]);
  await wide.p.waitForFunction(() => document.documentElement.classList.contains('up') && document.querySelectorAll('#homeTop .verSwitch a[data-ver]').length === 3, null, { timeout: 20000 });
  assert.equal(await wide.p.evaluate(() => [location.pathname + location.search, document.documentElement.lang, document.querySelector('#homeTop .verSwitch a[data-ver="51"]').getAttribute('aria-current')].join('|')), '/v51/?lang=ja|ja|page', '5.1 로 돌아와도 ja 유지');
  assert.deepEqual(wide.errors, [], '넓은 화면 콘솔 오류 0: ' + wide.errors.join(' / '));
  await wide.ctx.close();

  // 1-2) 대문(/v51/door, 그림자 안): 넓은 화면 알약 셋·현재 5.1·로고도 /v51/ 로
  const doorG = await page(browser, server.origin, { width: 1366, lang: 'ko' });
  await doorG.go('/v51/door');
  // 알약은 대문이 펼쳐지기 직전에 먼저 만들어진다 — 화면에 보일 때까지 기다린 뒤 잰다.
  await doorG.p.waitForFunction(() => [...(document.getElementById('door')?.shadowRoot?.querySelectorAll('#mast .verSwitch a[data-ver]') ?? [])].some((a) => a.getClientRects().length > 0), null, { timeout: 20000 });
  const doorW = await doorG.p.evaluate(() => {
    const root = document.getElementById('door').shadowRoot;
    const links = [...root.querySelectorAll('#mast .verSwitch a[data-ver]')];
    return {
      logo: root.querySelector('#mast .logo')?.getAttribute('href'),
      items: links.map(a => ({ ver: a.dataset.ver, href: a.getAttribute('href'), current: a.getAttribute('aria-current'), shown: a.getClientRects().length > 0 })),
      overflow: document.documentElement.scrollWidth - innerWidth
    };
  });
  assert.equal(doorW.logo, '/v51/', '대문 로고도 /v51/ 로 돌아온다');
  assert.equal(doorW.items.map(x => x.ver).join(','), '41,5,51');
  assert.equal(doorW.items.filter(x => x.shown).length, 3, '대문 넓은 화면 알약 셋');
  assert.deepEqual(doorW.items.map(x => x.current), [null, null, 'page'], '대문에서도 5.1 이 현재');
  assert.deepEqual(doorW.items.map(x => x.href), ['/v41/?lang=ko', '/v5/?lang=ko', '/v51/?lang=ko']);
  assert.ok(doorW.overflow <= 0, '대문 1366 넘침 0');
  assert.deepEqual(doorG.errors, [], '대문 콘솔 오류 0: ' + doorG.errors.join(' / '));
  await doorG.ctx.close();

  // 2) 좁은 화면(390): '판' 단추 44px → 시트 44px 행 셋(현재 5.1), 넘침 0 · 콘솔 오류 0
  const narrow = await page(browser, server.origin, { width: 390, lang: 'ko' });
  await narrow.go('/v51/');
  await narrow.p.waitForFunction(() => document.documentElement.classList.contains('up') && document.querySelectorAll('#homeTop .verSwitch a[data-ver]').length === 3, null, { timeout: 20000 });
  const n0 = await narrow.p.evaluate(() => {
    const nav = document.querySelector('#homeTop .verSwitch');
    const btn = nav.querySelector('.verOpen');
    const pills = [...nav.querySelectorAll('a[data-ver]')];
    const r = btn.getBoundingClientRect();
    return {
      pillsShown: pills.filter(a => a.getClientRects().length > 0 && getComputedStyle(a).display !== 'none').length,
      btn: { shown: btn.getClientRects().length > 0, w: r.width, h: r.height, left: r.left, right: r.right, top: r.top, bottom: r.bottom, text: btn.textContent.trim(), label: btn.getAttribute('aria-label'), expanded: btn.getAttribute('aria-expanded') },
      overflow: document.documentElement.scrollWidth - innerWidth,
      headerOverflow: document.getElementById('homeTop').scrollWidth - document.getElementById('homeTop').clientWidth
    };
  });
  assert.equal(n0.pillsShown, 0, '640 이하에서는 알약 셋을 숨긴다');
  assert.ok(n0.btn.shown && n0.btn.w >= 44 && n0.btn.h >= 44 && n0.btn.left >= 0 && n0.btn.right <= 390, '판 단추 44px·화면 안 — ' + JSON.stringify(n0.btn));
  assert.equal(n0.btn.text, '판');
  assert.equal(n0.btn.label, '판 고르기');
  assert.equal(n0.btn.expanded, 'false');
  assert.ok(n0.overflow <= 0 && n0.headerOverflow <= 0, '390 첫 화면 넘침 0 — ' + JSON.stringify([n0.overflow, n0.headerOverflow]));
  await narrow.p.locator('#homeTop .verOpen').click();
  await narrow.p.waitForFunction(() => { const d = document.getElementById('verSheet'); return d && d.open; }, null, { timeout: 10000 });
  await narrow.p.waitForFunction(() => { const d = document.getElementById('verSheet'); return d && d.getAnimations().every(a => a.playState === 'finished'); }, null, { timeout: 5000 }).catch(() => {});
  const sheet = await narrow.p.evaluate(() => {
    const d = document.getElementById('verSheet');
    const rows = [...d.querySelectorAll('.verRows a')];
    const shut = d.querySelector('.verShut');
    const sr = shut.getBoundingClientRect(), dr = d.getBoundingClientRect();
    return {
      label: d.getAttribute('aria-label'),
      head: d.querySelector('.verSheetHead strong')?.textContent.trim(),
      rows: rows.map(a => ({ ver: a.dataset.ver, text: a.textContent.trim(), current: a.getAttribute('aria-current'), href: a.getAttribute('href'), w: a.getBoundingClientRect().width, h: a.getBoundingClientRect().height })),
      shut: { w: sr.width, h: sr.height, label: shut.getAttribute('aria-label') },
      box: { left: dr.left, right: dr.right, bottom: dr.bottom, vw: innerWidth, vh: innerHeight },
      expanded: document.querySelector('#homeTop .verOpen').getAttribute('aria-expanded')
    };
  });
  assert.equal(sheet.label, '판 고르기');
  assert.equal(sheet.head, '판 고르기');
  assert.equal(sheet.rows.length, 3, '시트 행 셋');
  assert.deepEqual(sheet.rows.map(r => r.current), [null, null, 'page'], '시트에서도 현재 5.1 에만 aria-current=page');
  assert.deepEqual(sheet.rows.map(r => r.href), ['/v41/?lang=ko', '/v5/?lang=ko', '/v51/?lang=ko'], '시트 링크도 ?lang=ko 유지');
  for (const r of sheet.rows) {
    assert.ok(r.h >= 44 && r.w >= 200, '시트 행 44px 이상 — ' + r.ver + ' ' + r.w + 'x' + r.h);
    assert.ok(r.w <= 390, '시트 행이 화면 안');
  }
  assert.ok(sheet.shut.w >= 44 && sheet.shut.h >= 44 && sheet.shut.label === '닫기', '닫기 단추 44px');
  assert.ok(sheet.box.left >= 0 && sheet.box.right <= sheet.box.vw + 0.5 && sheet.box.bottom <= sheet.box.vh + 0.5, '시트가 화면 안 — ' + JSON.stringify(sheet.box));
  assert.equal(sheet.expanded, 'true');
  await narrow.p.locator('#verSheet .verShut').click();
  await narrow.p.waitForFunction(() => !document.getElementById('verSheet').open && document.querySelector('#homeTop .verOpen').getAttribute('aria-expanded') === 'false', null, { timeout: 5000 });
  assert.equal(await narrow.p.evaluate(() => document.querySelector('#homeTop .verOpen').getAttribute('aria-expanded')), 'false', '닫으면 aria-expanded=false');
  assert.deepEqual(narrow.errors, [], '좁은 화면 콘솔 오류 0: ' + narrow.errors.join(' / '));
  await narrow.ctx.close();

  // 3) 좁은 화면(390·360) 로그인 상태: 넘침 0, 판 단추·프로필 단추가 서로 겹치지 않고, 프로필 두 칸 메뉴도 판 단추와 겹치지 않는다
  const dev = await device(browser, server.origin, { width: 390 });
  await dev.go('/v51/');
  await dev.p.waitForFunction(() => document.documentElement.classList.contains('up') && document.querySelectorAll('#homeTop .verSwitch a[data-ver]').length === 3 && typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
  for (const width of [390, 360]) {
    if (width === 360) { await dev.p.setViewportSize({ width, height: 844 }); await dev.p.waitForTimeout(200); }
    const login = await dev.p.evaluate(() => {
      const hit = (el) => {
        const r = el.getBoundingClientRect(); let l = r.left, tp = r.top, rt = r.right, bt = r.bottom;
        for (const ps of ['::before', '::after']) {
          const a = getComputedStyle(el, ps); if (!a || a.content === 'none' || a.position !== 'absolute') continue;
          const off = (v, dim) => (v === 'auto' || v === '' ? NaN : String(v).endsWith('%') ? (dim * parseFloat(v)) / 100 : parseFloat(v));
          const L = off(a.left, r.width), R = off(a.right, r.width), T = off(a.top, r.height), B = off(a.bottom, r.height);
          if (!isNaN(L)) l = Math.min(l, r.left + L); if (!isNaN(R)) rt = Math.max(rt, r.right - R);
          if (!isNaN(T)) tp = Math.min(tp, r.top + T); if (!isNaN(B)) bt = Math.max(bt, r.bottom - B);
        }
        return { left: l, right: rt, top: tp, bottom: bt, width: rt - l, height: bt - tp };
      };
      const btn = document.querySelector('#homeTop .verOpen');
      const me = document.getElementById('meGo');
      const mr = me.getBoundingClientRect();
      return {
        nick: Store.nick,
        openShown: btn.getClientRects().length > 0,
        cur: document.querySelector('#homeTop .verSwitch a[data-ver="51"]').getAttribute('aria-current'),
        overflow: document.documentElement.scrollWidth - innerWidth,
        headerOverflow: document.getElementById('homeTop').scrollWidth - document.getElementById('homeTop').clientWidth,
        meShown: getComputedStyle(me).display !== 'none',
        verHit: hit(btn),
        meRect: { left: mr.left, right: mr.right, top: mr.top, bottom: mr.bottom }
      };
    });
    assert.equal(login.nick, 'tester_a');
    assert.equal(login.openShown, true, width + ' 판 단추 보임');
    assert.equal(login.cur, 'page');
    assert.equal(login.meShown, true, width + ' 로그인 상태 프로필 단추 보임');
    assert.ok(login.overflow <= 0 && login.headerOverflow <= 0, width + ' 로그인 머리줄 넘침 0 — ' + JSON.stringify([login.overflow, login.headerOverflow]));
    const sep = login.verHit.right <= login.meRect.left || login.verHit.left >= login.meRect.right || login.verHit.bottom <= login.meRect.top || login.verHit.top >= login.meRect.bottom;
    assert.ok(sep, width + ' 판 단추와 프로필 단추 누름 칸이 겹치지 않는다 — ' + JSON.stringify([login.verHit, login.meRect]));
    await dev.p.locator('#meGo').click();
    await dev.p.waitForFunction(() => document.getElementById('quickOut') && !document.getElementById('quickOut').hidden, null, { timeout: 5000 });
    const menu = await dev.p.evaluate(() => {
      const q = document.getElementById('quickOut').getBoundingClientRect();
      const v = document.querySelector('#homeTop .verOpen').getBoundingClientRect();
      return {
        q: { left: q.left, right: q.right, top: q.top, bottom: q.bottom, width: q.width, height: q.height },
        v: { left: v.left, right: v.right, top: v.top, bottom: v.bottom },
        overlapX: Math.min(q.right, v.right) - Math.max(q.left, v.left),
        overlapY: Math.min(q.bottom, v.bottom) - Math.max(q.top, v.top),
        buttons: [...document.querySelectorAll('#quickOut button')].map(b => ({ text: b.textContent, w: b.getBoundingClientRect().width, h: b.getBoundingClientRect().height }))
      };
    });
    assert.equal(menu.buttons.map(b => b.text).join('|'), '내 러비|나가기', width + ' 프로필 두 칸 메뉴');
    assert.ok(menu.buttons.every(b => b.h >= 44 && b.w >= 120), width + ' 프로필 메뉴 칸 44px 높이·넓이');
    assert.ok(menu.q.left >= 0 && menu.q.right <= width, width + ' 프로필 메뉴가 화면 안');
    assert.ok(!(menu.overlapX > 0 && menu.overlapY > 0), width + ' 프로필 메뉴가 판 단추와 겹치지 않는다 — ' + JSON.stringify(menu));
    await dev.p.keyboard.press('Escape');
    await dev.p.waitForFunction(() => document.getElementById('quickOut').hidden, null, { timeout: 5000 });
    assert.deepEqual(dev.errors, [], width + ' 오류 0: ' + dev.errors.join(' / '));
  }
  await dev.ctx.close();

  // 4) /v51/ 에서 로그인: 돌아올 자리를 /v51/ 로 적어 두고, 로그인 뒤 /v51/ 로 돌아온다(back() 이 /v51/ 도 받는다)
  const g = await page(browser, server.origin, { width: 390, lang: 'ko' });
  await g.go('/v51/');
  await g.p.waitForFunction(() => document.documentElement.classList.contains('up') && typeof Store === 'object' && Store.nick === '' && getComputedStyle(document.getElementById('homeLogin')).display !== 'none', null, { timeout: 20000 });
  await g.p.locator('#homeLogin').click();
  await g.p.waitForFunction(() => document.getElementById('join')?.open, null, { timeout: 10000 });
  await g.p.locator('#join [data-who]').first().click();
  await g.p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && location.pathname === '/v51/' && document.documentElement.classList.contains('up') && document.querySelectorAll('#homeTop .verSwitch a[data-ver]').length === 3, null, { timeout: 20000 });
  const loginBack = await g.p.evaluate(() => ({
    path: location.pathname + location.search,
    cur: document.querySelector('#homeTop .verSwitch a[data-ver="51"]').getAttribute('aria-current'),
    overflow: document.documentElement.scrollWidth - innerWidth,
    headerOverflow: document.getElementById('homeTop').scrollWidth - document.getElementById('homeTop').clientWidth,
    next: sessionStorage.getItem('lt5.next')
  }));
  assert.ok(server.calls.some(c => c.path === '/auth/login' && c.next === '/v5/'), '로그인 주소의 next 는 /v5/ 그대로');
  assert.equal(loginBack.path, '/v51/', '로그인 뒤 /v51/ 로 돌아온다');
  assert.equal(loginBack.cur, 'page', '돌아온 화면에서 5.1 이 현재');
  assert.equal(loginBack.next, null, '돌아온 자리 표시는 한 번 쓰고 지운다');
  assert.ok(loginBack.overflow <= 0 && loginBack.headerOverflow <= 0, '390 로그인 뒤 넘침 0 — ' + JSON.stringify([loginBack.overflow, loginBack.headerOverflow]));
  assert.deepEqual(g.errors, [], '로그인 왕복 콘솔 오류 0: ' + g.errors.join(' / '));
  await g.ctx.close();
});

// #3060 A-2·A-3(혜림 확정 1차): 놀이 메뉴는 열두 놀이만 — 분류 여섯(입덕 순간·명장면·웃참·덕력 테스트·다시 피어난 순간·같이 하기),
// 카드 제목만 새 이름. 12장을 한 판에(컴퓨터 네 칸·폰 두 칸), 카드 오른쪽 위 ＋(보이는 28px·누름 칸 44px)는 내 영상으로 만들기이고
// 손님은 그때만 로그인 창이 뜬다. 카드를 누르면 손님도 바로 그 놀이를 한다(놀이 안 제목은 그대로).
test('#3060 A-2·A-3 놀이 메뉴 열두 놀이·여섯 분류·한 판(1366 넷·390 둘)·카드 ＋: 손님은 로그인 창·카드 누르면 바로 놀이', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  const MENU = ['whothis', 'first', 'cup', 'kin', 'binge', 'yeo', 'laugh', 'v', 'past', 'talk', 'stop', 'relay'];
  const NAMES = ['뭐야, 이 사람?', '세계 첫눈', '세계 이상형 월드컵', '취향 닮은 러비 찾기', '어느새 밤샘', '빠져든 하루', '어디까지 버텨?', '영상 퀴즈', '추억 역주행', '러비톡', '어디서 멈출래?', '함께 키우는 트리'];
  const CHIPS = ['전체', '입덕 순간', '명장면', '웃참', '덕력 테스트', '다시 피어난 순간', '같이 하기'];
  const openDoor = async (p) => {
    await p.waitForFunction(() => typeof Door === 'object' && typeof Arcade === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    await p.waitForFunction(() => !!document.getElementById('door')?.shadowRoot?.querySelector('#choices .choice'), null, { timeout: 15000 });
  };
  for (const width of [1366, 390]) {
    const tag = width + '';
    const { ctx, p, errors, go } = await page(browser, server.origin, { width, theme: 'light', lang: 'ko' });
    await go('/v5/door');
    await openDoor(p);
    const got = await p.evaluate(() => {
      const r = document.getElementById('door').shadowRoot;
      const box = r.getElementById('choices');
      const cards = [...box.querySelectorAll('.choice')];
      return {
        ids: cards.map((b) => b.dataset.game),
        names: cards.map((b) => b.querySelector('b').textContent),
        plus: cards.map((b) => { const q = b.parentElement.querySelector('.makePlus'); const rc = q.getBoundingClientRect(); return { aria: q.getAttribute('aria-label'), text: q.textContent, w: Math.round(rc.width), h: Math.round(rc.height) }; }),
        chips: [...r.querySelectorAll('#filters button')].map((b) => b.textContent),
        cols: getComputedStyle(box).gridTemplateColumns.split(' ').length,
        scrollX: box.scrollWidth - box.clientWidth,
        docX: document.documentElement.scrollWidth - innerWidth,
        lists: r.querySelectorAll('#friends .look2, #friends .pile, #friends .vCard').length
      };
    });
    assert.deepEqual(got.ids, MENU, tag + ': 놀이 메뉴는 열두 놀이만(#3060 A-2)');
    assert.deepEqual(got.names, NAMES, tag + ': 메뉴 카드 제목만 새 이름');
    assert.deepEqual(got.chips, CHIPS, tag + ': 분류 칩은 전체 + 여섯');
    assert.equal(got.cols, width === 390 ? 2 : 4, tag + ': 놀이 한 판 ' + (width === 390 ? '두 칸' : '네 칸') + ' (' + got.cols + ')');
    assert.ok(got.scrollX <= 1, tag + ': 놀이 판 가로 스크롤 0 (' + got.scrollX + ')');
    assert.ok(got.docX <= 1, tag + ': 대문 가로 넘침 0 (' + got.docX + ')');
    assert.equal(got.lists, 0, tag + ': 분류 화면에 [트리|순간] 영상 목록 없음');
    assert.equal(got.plus.length, 12, tag + ': 놀이 카드마다 ＋ 하나');
    for (const q of got.plus) {
      assert.equal(q.aria, '내 영상으로 만들기', tag + ': ＋ 읽기 이름');
      assert.equal(q.text, '+', tag + ': ＋ 글자');
      assert.ok(q.w >= 27 && q.w <= 29 && q.h >= 27 && q.h <= 29, tag + ': ＋ 보이는 크기 28 (' + q.w + 'x' + q.h + ')');
    }
    // 누름 칸: ＋ 44px, 걸림·겹침·넘침 0
    await p.evaluate(() => { document.getElementById('door').shadowRoot.getElementById('friends').scrollIntoView({ block: 'start', behavior: 'instant' }); });
    await p.waitForTimeout(400);
    const audit = await p.evaluate(auditHitOwners, {});
    const plusRows = audit.rows.filter((x) => /내 영상으로 만들기/.test(x.name));
    assert.ok(plusRows.length >= (width === 390 ? 4 : 12), tag + ': ＋ 누름 칸 검사 줄 ' + plusRows.length);
    for (const x of plusRows) assert.ok(x.hitW >= 43.5 && x.hitH >= 43.5, tag + ': ＋ 누름 칸 44px 이상 ' + x.hitW + 'x' + x.hitH);
    assert.deepEqual([audit.misses, audit.small, audit.overlaps], [[], [], []], tag + ': 누름 칸 걸림·작음·겹침 0 — ' + JSON.stringify([audit.misses.length, audit.small.length, audit.overlaps.length]));
    assert.ok(audit.overflowX <= 1, tag + ': 대문 가로 넘침 0 (' + audit.overflowX + ')');
    // 분류 화면: 명장면 → 두 장만
    await p.evaluate(() => { document.getElementById('door').shadowRoot.querySelector('#filters .chip[data-kind="scene"]').click(); });
    const scene = await p.evaluate(() => { const r = document.getElementById('door').shadowRoot; return [...r.querySelectorAll('#choices .choice b')].map((b) => b.textContent); });
    assert.deepEqual(scene, ['어느새 밤샘', '빠져든 하루'], tag + ': 분류 화면에는 그 분류 놀이만');
    // 손님: 카드를 누르면 바로 그 놀이(놀이 안 제목은 그대로), ＋를 누르면 로그인 창
    await p.evaluate(() => { document.getElementById('door').shadowRoot.querySelector('#filters .chip[data-kind="전체"]').click(); });
    await p.evaluate(() => { document.getElementById('door').shadowRoot.querySelector('#choices .choice[data-game="laugh"]').click(); });
    await p.waitForFunction(() => !!document.getElementById('arcade')?.shadowRoot?.querySelector('#modal[open] #dialogTitle'), null, { timeout: 15000 });
    const carded = await p.evaluate(() => { const r = document.getElementById('arcade').shadowRoot; return { title: r.querySelector('#dialogTitle')?.textContent || '', join: document.getElementById('join').open, gate: !!r.querySelector('#goLogin') }; });
    assert.equal(carded.title, '웃으면 짐', tag + ': 카드를 누르면 바로 그 놀이(놀이 안 제목은 그대로)');
    assert.equal(carded.join, false, tag + ': 카드 누르기엔 로그인 창 0');
    assert.equal(carded.gate, false, tag + ': 카드 누르기엔 로그인 안내 0');
    await p.evaluate(() => Arcade.shut());
    await p.waitForTimeout(250);
    await p.evaluate(() => { document.getElementById('door').shadowRoot.querySelector('#choices .makePlus[data-make="laugh"]').click(); });
    await p.waitForFunction(() => document.getElementById('join')?.open === true, null, { timeout: 10000 });
    const plusLogin = await p.evaluate(() => ({ step: document.getElementById('join').dataset.step, name: document.getElementById('joinName').textContent, arcade: !!document.getElementById('arcade').shadowRoot.querySelector('#modal[open]') }));
    assert.equal(plusLogin.name, '로그인', tag + ': 손님이 ＋를 누르면 로그인 창');
    assert.equal(plusLogin.step, 'who', tag + ': 로그인 창 고르기 단계');
    assert.equal(plusLogin.arcade, false, tag + ': ＋를 누르면 놀이는 열리지 않는다');
    assert.deepEqual(errors, [], tag + ': 대문 놀이 화면 오류 0');
    await ctx.close();
  }
  // 로그인한 사람: ＋ → 내 영상으로 만들기 창 → 내 트리를 고르면 그 놀이를 내 순간으로 한다
  {
    const { ctx, p, errors, go } = await page(browser, server.origin, { width: 1366, theme: 'dark', lang: 'ko' });
    await go('/auth/login?next=%2Fv5%2Fdoor');
    await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
    await p.evaluate(async (M) => { await account.save({ name: '내 첫 트리', skin: 'mind', moments: M }); await Store.load(); }, MOMENTS);
    await go('/v5/door');
    await openDoor(p);
    await p.evaluate(() => { document.getElementById('door').shadowRoot.querySelector('#choices .makePlus[data-make="laugh"]').click(); });
    await p.waitForFunction(() => !!document.getElementById('arcade')?.shadowRoot?.querySelector('#modal[open] [data-own-tree]'), null, { timeout: 10000 });
    const pick = await p.evaluate(() => { const r = document.getElementById('arcade').shadowRoot; return { title: r.querySelector('#dialogTitle')?.textContent || '', rows: [...r.querySelectorAll('[data-own-tree]')].map((b) => b.textContent), fresh: r.querySelector('[data-fresh]')?.textContent || '' }; });
    assert.equal(pick.title, '내 영상으로 만들기', '로그인한 사람이 ＋를 누르면 내 영상으로 만들기 창');
    assert.deepEqual(pick.rows, ['내 첫 트리'], '내 트리 고르기');
    assert.equal(pick.fresh, '새로 담기', '새로 담기 줄');
    await p.evaluate(() => { document.getElementById('arcade').shadowRoot.querySelector('[data-own-tree]').click(); });
    await p.waitForFunction(() => { const r = document.getElementById('arcade').shadowRoot; const t = r.querySelector('#dialogTitle')?.textContent || ''; return !!t && t !== '내 영상으로 만들기' && r.querySelectorAll('#panel [data-answer]').length > 0; }, null, { timeout: 15000 });
    const own = await p.evaluate(() => { const r = document.getElementById('arcade').shadowRoot; return { title: r.querySelector('#dialogTitle')?.textContent || '', maker: r.querySelector('#maker')?.textContent || '', gate: !!r.querySelector('#goLogin'), text: r.querySelector('#panel')?.textContent || '' }; });
    assert.equal(own.title, '웃으면 짐', '내 트리를 고르면 그 놀이를 내 순간으로 시작한다');
    assert.equal(own.maker, '내 순간', '내 순간으로 하는 판 표시');
    assert.equal(own.gate, false, '로그인 안내 0');
    assert.ok(!/undefined|\bnull\b|NaN/.test(own.text), '글자 이상 없음');
    assert.deepEqual(errors, [], '로그인한 사람 대문 놀이 화면 오류 0');
    await ctx.close();
  }

});

// #3073: (1) 로그인 주소에 지금 화면 언어(lang=)를 싣고 돌아와도 같은 언어다.
// (2) v5 언어 단추는 지구본 그림 + 지금 언어 이름(자기 말)이고, 목록은 여섯 언어를 제 이름으로 적는다(한국어·English·日本語·Español·Português·ไทย).
// 360·390·1366 머리줄(홈·대문) 가로 넘침 0, 누름 칸 44px 이상.
test('#3073 v5 로그인 주소의 lang=·돌아온 뒤 같은 언어·언어 단추(지구본+지금 언어·여섯 이름·360·390 넘침 0)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  const OWN = { ko: '한국어', en: 'English', ja: '日本語', es: 'Español', pt: 'Português', th: 'ไทย' };
  // 1) 언어 단추 모양·머리줄 넘침·누름 칸·목록 (한국어 화면, 1366·390·360)
  const { ctx, p, errors, go } = await page(browser, server.origin, { width: 1366, theme: 'light', lang: 'ko' });
  t.after(() => ctx.close());
  await go('/v5/');
  await p.waitForFunction(() => typeof Store === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  for (const width of [1366, 390, 360]) {
    const tag = width + '';
    await p.setViewportSize({ width, height: width === 1366 ? 900 : 844 });
    await p.waitForTimeout(250);
    const head = await p.evaluate(() => {
      const b = document.querySelector('#homeTop [data-lang-go]');
      const r = b.getBoundingClientRect();
      const lab = b.querySelector('.langName');
      const top = document.getElementById('homeTop');
      return { globe: !!b.querySelector('svg.langGlobe'), name: lab ? lab.textContent : '', shown: lab ? getComputedStyle(lab).display !== 'none' : false, aria: b.getAttribute('aria-label') || '', w: Math.round(r.width), h: Math.round(r.height), mast: top.scrollWidth - top.clientWidth, doc: document.documentElement.scrollWidth - innerWidth };
    });
    assert.equal(head.globe, true, tag + ': 언어 단추에 지구본 그림');
    assert.equal(head.name, '한국어', tag + ': 단추는 지금 언어를 자기 말로 적는다');
    assert.ok(head.aria.includes('한국어') && head.aria.includes('언어'), tag + ': 읽기 이름에 언어임과 지금 말 — ' + head.aria);
    assert.equal(head.shown, width === 1366, tag + ': 넓은 머리줄은 이름까지, 좁은 머리줄(600px 이하)은 지구본만');
    assert.ok(head.w >= 44 && head.h >= 44, tag + ': 언어 단추 누름 칸 44px 이상 ' + head.w + 'x' + head.h);
    assert.ok(head.mast <= 1 && head.doc <= 1, tag + ': 홈 머리줄 가로 넘침 0 (' + head.mast + '/' + head.doc + ')');
    const audit = await p.evaluate(auditHitOwners, { within: '#homeTop' });
    assert.deepEqual([audit.misses, audit.small, audit.overlaps], [[], [], []], tag + ': 홈 머리줄 누름 칸 걸림·작음·겹침 0 — ' + JSON.stringify([audit.misses.length, audit.small.length, audit.overlaps.length]));
    await go('/v5/door');
    await p.waitForFunction(() => typeof Door === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    await p.waitForTimeout(300);
    const mast = await p.evaluate(() => {
      const r = document.getElementById('door').shadowRoot, b = r.querySelector('[data-lang-go]'), m = r.getElementById('mast');
      const lab = b.querySelector('.langName');
      return { globe: !!b.querySelector('svg.langGlobe'), name: lab ? lab.textContent : '', aria: b.getAttribute('aria-label') || '', over: m.scrollWidth - m.clientWidth, doc: document.documentElement.scrollWidth - innerWidth };
    });
    assert.equal(mast.globe, true, tag + ': 대문 머리줄 언어 단추에도 지구본 그림');
    assert.equal(mast.name, '한국어', tag + ': 대문 단추도 지금 언어를 자기 말로');
    assert.ok(mast.aria.includes('한국어'), tag + ': 대문 단추 읽기 이름 — ' + mast.aria);
    assert.ok(mast.over <= 1 && mast.doc <= 1, tag + ': 대문 머리줄 가로 넘침 0 (' + mast.over + '/' + mast.doc + ')');
    const daudit = await p.evaluate(auditHitOwners, { within: '#mast' });
    assert.deepEqual([daudit.misses, daudit.small, daudit.overlaps], [[], [], []], tag + ': 대문 머리줄 누름 칸 걸림·작음·겹침 0 — ' + JSON.stringify([daudit.misses, daudit.small, daudit.overlaps]));
    await go('/v5/');
    await p.waitForFunction(() => typeof Store === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  }
  // 목록: 여섯 언어를 제 이름으로, 지금 말에 표시. 좁은 화면에서도 판이 화면 안에 있다.
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(200);
  await p.evaluate(() => document.querySelector('#homeTop [data-lang-go]').click());
  await p.waitForFunction(() => document.getElementById('langPop').matches(':popover-open'), null, { timeout: 10000 });
  const pop = await p.evaluate(() => {
    const box = document.getElementById('langPop'), r = box.getBoundingClientRect();
    return { rows: [...box.querySelectorAll('button')].map((b) => ({ lang: b.getAttribute('lang'), text: b.textContent, pressed: b.getAttribute('aria-pressed'), h: Math.round(b.getBoundingClientRect().height) })), left: Math.round(r.left), right: Math.round(r.right), innerW: innerWidth };
  });
  assert.deepEqual(pop.rows.map((x) => [x.lang, x.text]), Object.entries(OWN), '목록은 여섯 언어를 제 이름으로');
  assert.deepEqual(pop.rows.map((x) => x.lang), LANGS5, '언어 차례 그대로');
  assert.deepEqual(pop.rows.filter((x) => x.pressed === 'true').map((x) => x.text), ['한국어'], '지금 고른 말에 표시');
  assert.ok(pop.rows.every((x) => x.h >= 44), '목록 단추 높이 44px 이상');
  assert.ok(pop.left >= 0 && pop.right <= pop.innerW, '390: 언어 판이 화면 안 (' + pop.left + '~' + pop.right + ')');
  await ctx.close();
  // 2) 일본어 화면: 단추는 日本語, 로그인 주소에 lang=ja, 돌아와도 일본어
  const jp = await page(browser, server.origin, { width: 390, theme: 'dark', lang: 'ja' });
  t.after(() => jp.ctx.close());
  await jp.go('/v5/');
  await jp.p.waitForFunction(() => typeof Store === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  await jp.p.waitForTimeout(400);
  const japan = await jp.p.evaluate(() => {
    const b = document.querySelector('#homeTop [data-lang-go]');
    const r = b.getBoundingClientRect();
    return { globe: !!b.querySelector('svg.langGlobe'), name: b.querySelector('.langName')?.textContent || '', aria: b.getAttribute('aria-label') || '', w: Math.round(r.width), h: Math.round(r.height), docX: document.documentElement.scrollWidth - innerWidth };
  });
  assert.equal(japan.globe, true, 'ja: 지구본 그림');
  assert.equal(japan.name, '日本語', 'ja: 지금 언어를 자기 말로');
  assert.ok(japan.aria.includes('日本語') && japan.aria.length > japan.name.length, 'ja: 읽기 이름 — ' + japan.aria);
  assert.ok(japan.w >= 44 && japan.h >= 44 && japan.docX <= 1, 'ja: 390 누름 칸 44px·홈 머리줄 넘침 0 ' + japan.w + 'x' + japan.h + ' / ' + japan.docX);
  // 로그인 주소에 lang= — 실제 공용 로그인으로 나가지 않게 요청을 막고 주소만 본다.
  const asked = [];
  await jp.p.route('**/auth/login**', (route) => { asked.push(route.request().url()); return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>login</title>' }); });
  await jp.p.evaluate(() => { account.enter(); });
  await jp.p.waitForTimeout(500);
  assert.equal(asked.length, 1, 'v5 로그인 주소로 한 번 간다');
  const loginUrl = new URL(asked[0]);
  assert.equal(loginUrl.pathname, '/auth/login', '공용 로그인 길');
  assert.equal(loginUrl.searchParams.get('next'), '/v5/', 'next 는 /v5/');
  assert.equal(loginUrl.searchParams.get('lang'), 'ja', '#3073: v5 로그인 주소에 지금 화면 언어');
  assert.equal(loginUrl.searchParams.getAll('lang').length, 1, 'lang 은 하나만');
  await jp.p.unroute('**/auth/login**');
  // 로그인하고 돌아온 뒤에도 화면 언어가 떠나기 전과 같다.
  await jp.go('/auth/login?next=%2Fv5%2F&lang=ja');
  await jp.p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  const back = await jp.p.evaluate(() => ({ lang: document.documentElement.lang, name: document.querySelector('#homeTop [data-lang-go] .langName')?.textContent || '', to41: document.querySelector('#homeTop a[data-to41]')?.getAttribute('href') || '' }));
  assert.equal(back.lang, 'ja', '돌아온 뒤 화면 언어 그대로 ja');
  assert.equal(back.name, '日本語', '돌아온 뒤 언어 단추 그대로');
  assert.equal(back.to41, '/v41/?lang=ja', '4.1 링크에도 그 말');
  assert.deepEqual(jp.errors, [], 'v5 언어·로그인 화면 오류 0');
  assert.deepEqual(errors, [], 'v5 언어 단추 화면 오류 0');
});

// #3094 묶음 ㄹ: 신고·차단. 다시 보기는 가림만 풀고 신고는 남는다. 공개 트리가 없으면 그 길을 못 쓴다고 말한다.
test('#3094 신고·차단: 트리·댓글·순간·러비, 여섯 이유, 가림과 신고가 다르고, 차단은 팔로우를 풀며 손님은 로그인(1366·390)', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const share = (c) => 'share' + c.repeat(20);
  const stamp = '2026-12-20T00:00:00.000Z';
  const moment = (id, title) => ({ id, url: 'https://www.youtube.com/watch?v=' + VIDEO, title, note: title, emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: stamp, parentId: null });
  const server = await startV5Server({
    root: SITE,
    handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b' },
    roles: { 'subject-a': 'admin' },
    moments: ['a', 'b'].map((c) => ({ id: 'm' + c, videoId: VIDEO, shareId: share(c.toUpperCase()), treeTitle: 'tree ' + c, title: 'tree ' + c, note: 'note ' + c, startSeconds: 4, endSeconds: 12, owner: { handle: 'tester_' + c } }))
  });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const c of ['a', 'b']) {
    const id = 'tree' + c, subjectId = 'subject-' + c;
    const saved = await server.repo.commit({ productId: 'lovetree', subjectId, doc: { version: 1, prefs: {}, trees: [{ id, subject: 'x', title: 'tree ' + c, createdAt: stamp, updatedAt: stamp, coverMomentId: id + '-m1', moments: [moment(id + '-m1', 'one ' + c), { ...moment(id + '-m2', 'two ' + c), parentId: id + '-m1' }] }] }, expectedRevision: 0, clientKey: 'sf-' + id, requestHash: 'h-' + id });
    assert.equal(saved.status, 'saved');
    await server.publish({ subjectId, treeId: id, shareId: share(c.toUpperCase()) });
  }
  const shot = 'E:/lt-work/v51-safe-shots';
  const api = (p, path, method, body) => p.evaluate(async ({ path, method, body }) => {
    const headers = { accept: 'application/json' };
    if (body) headers['content-type'] = 'application/json';
    if (method === 'POST') headers['idempotency-key'] = 't-' + Date.now().toString(36) + Math.random().toString(36).slice(2);
    const res = await fetch(path, { method, credentials: 'same-origin', headers, ...(body ? { body: JSON.stringify(body) } : {}) });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  }, { path, method, body });
  const reports = () => server.communityRepo.inspect().reports;
  const dialogHangul = (p) => p.evaluate(() => {
    const root = document.getElementById('safe').open ? document.getElementById('safe') : document.getElementById('ask');
    const nodes = [];
    const visit = (n) => { if (n.nodeType === 3) nodes.push(String(n.nodeValue || '')); else if (n.nodeType === 1) for (const c of n.childNodes) visit(c); };
    visit(root);
    const used = new Set((globalThis.LT_LANG_FALLBACK_USED || []).map((x) => String(x).trim()));
    const left = [];
    for (const raw of nodes) {
      const text = raw.trim();
      if (!/[가-힣]/.test(text) || used.has(text)) continue;
      left.push(text);
    }
    return left;
  });
  const a = await device(browser, server.origin, { width: 1366 });
  const b = await device(browser, server.origin, { width: 1366, as: 'subject-b' });
  await a.go('/v51/tree?t=' + share('B'));
  await a.p.waitForFunction(() => document.getElementById('safeTree') && !document.getElementById('safeTree').hidden && document.getElementById('safeMoment') && !document.getElementById('safeMoment').hidden, null, { timeout: 20000 });
  assert.equal(await a.p.locator('#seeMenu').isHidden(), true, '남의 트리에는 주인 모양 메뉴가 없다');
  await a.p.locator('#safeTree').click();
  await a.p.locator('#safe .sfRow').first().waitFor({ timeout: 10000 });
  await a.p.screenshot({ path: shot + '/1366-safe.png' });
  const wide = await a.p.evaluate(auditHitOwners, { within: '#safe' });
  assert.equal(await a.p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, '1366 넘침 0');
  assert.deepEqual(wide.small, [], '1366 신고 칸 44px ' + JSON.stringify(wide.small));
  assert.deepEqual(wide.overlaps, [], '1366 신고 칸 겹침 0');
  await a.p.locator('#safe .sfRow').first().click();
  await a.p.locator('#safe .sfWhy button').nth(5).waitFor({ timeout: 5000 });
  assert.equal(await a.p.locator('#safe .sfWhy button').count(), 6, '이유 여섯');
  assert.deepEqual(await a.p.locator('#safe .sfWhy button').allTextContents(), ['저작권', '혐오', '음란', '스팸', '사생활', '기타']);
  await a.p.screenshot({ path: shot + '/1366-why.png' });
  await a.p.locator('#safe .sfWhy button').first().click();
  await a.p.locator('#safe .sfGo').click();
  await a.p.waitForFunction(() => document.getElementById('toast').textContent.includes('취소되지 않아요'), null, { timeout: 10000 });
  assert.equal(reports().length, 1, '운영 신고 목록에 들어온다');
  assert.equal(reports()[0].reason, 'copyright');
  const hid = await api(a.p, '/api/community/me/viewer-hides', 'GET');
  assert.ok((hid.data.items || []).some((it) => it.kind === 'tree' && it.id === share('B')), '신고한 트리를 신고한 사람에게 가린다');
  await a.p.locator('#toast button').click();
  await a.p.waitForFunction((id) => location.pathname.endsWith('/tree') && new URLSearchParams(location.search).get('t') === id, share('B'), { timeout: 10000 });
  const hid2 = await api(a.p, '/api/community/me/viewer-hides', 'GET');
  assert.equal((hid2.data.items || []).length, 0, '다시 보기는 가림만 푼다');
  assert.equal(reports().length, 1, '다시 봐도 신고는 취소되지 않는다');
  const posted = await api(a.p, '/api/community/shares/' + share('B') + '/moments/treeb-m1/comments', 'POST', { body: 'secret-note' });
  assert.equal(posted.status, 201, '댓글 ' + posted.status);
  await b.go('/v51/tree?t=' + share('B'));
  await b.p.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree && TreePage.tree.moments.some((m) => m.momentKey === 'treeb-m1'), null, { timeout: 20000 });
  await b.p.evaluate(() => TreePage.play('treeb-m1'));
  await b.p.locator('#seeTalk').click();
  await b.p.waitForFunction(() => document.body.innerText.includes('secret-note'), null, { timeout: 10000 });
  await b.p.locator('.talks .sfDots').waitFor({ timeout: 10000 });
  await b.p.locator('.talks .sfDots').click();
  await b.p.locator('#safe .sfRow').first().click();
  await b.p.locator('#safe .sfWhy button', { hasText: '스팸' }).click();
  await b.p.locator('#safe .sfGo').click();
  await b.p.waitForFunction(() => !document.body.innerText.includes('secret-note') && document.getElementById('toast').textContent.includes('취소되지 않아요'), null, { timeout: 10000 });
  await b.p.locator('#toast button').click();
  await b.p.waitForFunction(() => document.body.innerText.includes('secret-note'), null, { timeout: 10000 });
  assert.ok(reports().some((r) => r.reason === 'spam' && r.commentId), '댓글 신고가 남고 다시 보기와 따로다');
  await a.go('/v51/tree?t=' + share('B'));
  await a.p.locator('#safeMoment').click();
  await a.p.locator('#safe .sfRow').first().click();
  await a.p.locator('#safe .sfWhy button', { hasText: '혐오' }).click();
  await a.p.locator('#safe .sfGo').click();
  await a.p.waitForFunction(() => document.getElementById('toast').textContent.includes('취소되지 않아요'), null, { timeout: 10000 });
  assert.ok(reports().some((r) => String(r.reason || '').includes('hate')), '순간 신고');
  await a.go('/v51/tree?t=treea');
  await a.p.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree && TreePage.tree.mine === true, null, { timeout: 20000 });
  assert.equal(await a.p.locator('#safeTree').isHidden(), true, '내 트리에는 신고 단추가 없다');
  assert.equal(await a.p.locator('#safeMoment').isHidden(), true, '내 순간에는 신고 단추가 없다');
  const ownMoment = await api(a.p, '/api/community/shares/' + share('A') + '/moments/treea-m1/report', 'POST', { reason: { code: 'spam' } });
  const ownBlock = await api(a.p, '/api/community/shares/' + share('A') + '/block', 'POST');
  assert.equal(ownMoment.data.error.code, 'cannot_report_own_moment');
  assert.equal(ownBlock.data.error.code, 'cannot_block_self');
  const guest = await browser.newContext({ locale: 'ko-KR', viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const gp = await guest.newPage();
  await gp.goto(server.origin + '/v51/tree?t=' + share('B'), { waitUntil: 'load' });
  await gp.locator('#safeTree').click();
  await gp.waitForFunction(() => document.getElementById('join').open, null, { timeout: 10000 });
  await guest.close();
  await a.p.evaluate(() => Safe.open({ kind: 'lovee', who: 'lonely_one', shareId: '', text: 'lonely_one' }));
  await a.p.waitForFunction(() => document.getElementById('safe').open && document.getElementById('safe').innerText.includes('공개 트리가 없어서'), null, { timeout: 5000 });
  assert.equal(await a.p.locator('#safe .sfRow').count(), 0, '공개 트리가 없으면 누르는 신고·차단이 없다');
  const missing = await api(a.p, '/api/community/shares/' + 'n'.repeat(24) + '/block', 'POST');
  assert.ok(missing.status === 404 || missing.status === 400, 'shareId 없는 차단 길 ' + missing.status);
  await a.p.locator('#safe .mnX').click();
  await a.go('/v51/lovees');
  await a.p.locator('.loveeCard2[data-lovee="tester_b"] .sfDots').waitFor({ timeout: 20000 });
  await a.p.locator('.loveeCard2[data-lovee="tester_b"] .sfDots').click();
  await a.p.locator('#safe .sfRow.stop').waitFor({ timeout: 5000 });
  await a.p.locator('#safe .mnX').click();
  const followed = await api(a.p, '/api/community/follows/tester_b', 'PUT');
  assert.equal(followed.data.following, true, '팔로우');
  const listBefore = await api(a.p, '/api/community/shares?limit=12', 'GET');
  assert.equal((listBefore.data.items || []).some((it) => it.shareId === share('B')), true, '차단 전에는 목록에 있다');
  assert.equal((await api(a.p, '/api/public/people/tester_b', 'GET')).status, 200, '차단 전에는 사람 화면 길이 열린다');
  await a.go('/v51/tree?t=' + share('B'));
  await a.p.locator('#safeTree').click();
  await a.p.locator('#safe .sfRow.stop').click();
  await a.p.waitForFunction(() => document.getElementById('ask').open && document.getElementById('askText').textContent.includes('팔로우는 풀려요'), null, { timeout: 5000 });
  await a.p.locator('#askNo').click();
  assert.equal((await api(a.p, '/api/community/follows/tester_b', 'GET')).data.following, true, '취소하면 팔로우가 그대로다');
  await a.p.locator('#safe .sfRow.stop').click();
  await a.p.locator('#askYes').click();
  await a.p.waitForFunction(() => document.getElementById('toast').textContent.includes('알리지 않아요'), null, { timeout: 10000 });
  const follows = await api(a.p, '/api/community/me/follows', 'GET');
  assert.equal((follows.data.items || []).some((it) => it.handle === 'tester_b'), false, '차단하면 팔로우가 풀린다');
  const blocks = await api(a.p, '/api/community/me/blocks', 'GET');
  assert.ok((blocks.data.items || []).some((it) => it.handle === 'tester_b'), '차단 목록');
  const seen = await api(a.p, '/api/community/shares?limit=12&q=' + encodeURIComponent('tree'), 'GET');
  assert.equal((seen.data.items || []).some((it) => it.shareId === share('B')), false, '검색·목록에서 빠진다');
  const person = await api(a.p, '/api/public/people/tester_b', 'GET');
  assert.equal(person.status, 404, '사람 화면 길에서 빠진다');
  const talk = await api(a.p, '/api/community/shares/' + share('B') + '/moments/treeb-m1/comments', 'GET');
  assert.equal((talk.data.comments || []).some((c) => c.body === 'secret-note'), false, '댓글에서 빠진다');
  const feed = await api(a.p, '/api/community/shares/' + share('B') + '/moments', 'GET');
  assert.notEqual(feed.status, 200, '순간 목록 길에서 빠진다 ' + feed.status);
  const back = await api(b.p, '/api/public/people/tester_a', 'GET');
  assert.equal(back.status, 404, '상대도 나를 사람 화면에서 못 본다');
  await a.p.evaluate(() => LT.me());
  await a.p.waitForFunction(() => document.getElementById('safeBlocks') && document.getElementById('safeBlocks').innerText.includes('tester_b'), null, { timeout: 10000 });
  await a.p.screenshot({ path: shot + '/1366-blocked.png' });
  await a.p.locator('#safeBlocks .line').click();
  await a.p.waitForFunction(() => document.getElementById('safeBlocks').innerText.includes('차단한 러비가 없어요'), null, { timeout: 10000 });
  const { readFileSync } = await import('node:fs');
  const pg = readFileSync(new URL('./../server/db/community-postgres.js', import.meta.url), 'utf8');
  const blockFn = pg.slice(pg.indexOf('async blockOwner'), pg.indexOf('async unblockOwner'));
  const unblockFn = pg.slice(pg.indexOf('async unblockOwner'), pg.indexOf('async listBlockedSubjects'));
  assert.match(blockFn, /DELETE FROM lovetree_community_follows/, '운영 저장소는 차단할 때 양쪽 팔로우를 지운다');
  assert.doesNotMatch(unblockFn, /INSERT INTO lovetree_community_follows/, '차단을 풀어도 팔로우를 되살리지 않는다');
  const rev = await api(b.p, '/api/community/shares/' + share('A') + '/block', 'POST');
  assert.equal(rev.status, 200, '4.1 과 같은 차단 길');
  assert.equal((await api(a.p, '/api/public/people/tester_b', 'GET')).status, 404, '그 차단이 5.1 읽기에도 통한다');
  assert.equal((await api(b.p, '/api/community/shares?limit=12', 'GET')).data.items.some((it) => it.shareId === share('A')), false, '5.1 에서 막은 것과 같은 표다');
  await a.p.setViewportSize({ width: 390, height: 844 });
  await a.go('/v51/tree?t=' + share('B'));
  await a.p.locator('#safeTree').click();
  await a.p.locator('#safe .sfRow').first().waitFor({ timeout: 10000 });
  await a.p.screenshot({ path: shot + '/390-safe.png' });
  const narrow = await a.p.evaluate(auditHitOwners, { within: '#safe' });
  assert.equal(await a.p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, '390 넘침 0');
  assert.deepEqual(narrow.small, [], '390 신고 칸 44px ' + JSON.stringify(narrow.small));
  for (const lang of LANGS5) {
    await a.go('/v51/?lang=' + lang);
    await a.p.waitForFunction((code) => typeof Store === 'object' && Store.nick === 'tester_a' && typeof Safe === 'object' && document.documentElement.lang.slice(0, 2) === (code === 'pt' ? 'pt' : code), lang, { timeout: 20000 });
    await a.p.evaluate(() => Safe.open({ kind: 'tree', shareId: 'share' + 'B'.repeat(20), who: 'tester_b', text: 'tree b' }));
    await a.p.waitForFunction(() => document.getElementById('safe').open, null, { timeout: 10000 });
    await a.p.locator('#safe .sfRow').first().click();
    await a.p.locator('#safe .sfWhy button').nth(5).waitFor({ timeout: 5000 });
    if (lang === 'ko') assert.deepEqual(await a.p.locator('#safe .sfWhy button').allTextContents(), ['저작권', '혐오', '음란', '스팸', '사생활', '기타'], 'ko 이유 여섯');
    else assert.deepEqual(await dialogHangul(a.p), [], lang + ' 창에 박힌 한글 0');
    await a.p.locator('#safe .mnX').click();
  }
  assert.deepEqual(a.errors, [], '화면 오류 0 ' + a.errors.join(' | '));
});
