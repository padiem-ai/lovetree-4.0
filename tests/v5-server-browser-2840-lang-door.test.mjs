// #2840 (2 연결) 러브트리 5 화면 시험 — 언어·대문 주제.
// 공통 준비(서버·화면 열기·공용 도움 함수)는 tests/helpers/v5-server-2840.mjs 에 있다.
// 원래 tests/v5-server-browser-2840.test.mjs 한 파일이던 시험을 CI 파일 시간 초과를 막기 위해 주제별로 옮겼다(시험 내용·기대값은 그대로).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import vm from 'node:vm';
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
    // 지어낸 예시 발견은 없다. 다른 러비가 올린 실제 발견 화면을 잰다.
    await server.discoveryService.create({ subjectId: 'subject-b', body: { source: 'link', videoId: 'padiem00001', start: 0, end: 5, title: '누름 칸 발견', visibility: 'public' } });
    await p.evaluate(() => { Arcade.shut(); Arcade.open('whothis'); });
    await p.locator('#arcade').locator('.askPlay').waitFor({ timeout: 10000 });
    await skipTour();
    await p.locator('#arcade').locator('.askPlay').click();
    await p.locator('#arcade').locator('[data-a="4"]').click();
    await p.locator('#arcade').locator('#discFell').waitFor({ timeout: 10000 });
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
  assert.equal(w.navLabel, '版を選ぶ', '#790 번역 묶음: ja 화면의 판 고르기 읽기 이름은 ja 사전(예전에는 없어서 ko 로 대신 보였다)');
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

// #790 번역 묶음: 비어 있던 다섯 말(24키 + 화면 코드에 박힌 한글 자리)을 채우고,
// 여섯 말 × 360·390·1366 에서 놀이 메뉴·놀이 카드·판 고르기·불러오기 실패 안내를 잰다(태국어·긴 포르투갈어 포함).
// 놀이 이름 줄 수: 보통 글꼴은 두 줄까지, 넓은 대체 글꼴은 세 줄까지. 두 글꼴 모두 잘림·겹침·가로 넘침 0, 같은 줄의 카드 높이가 같아야 한다.
test('#790 번역 묶음 여섯 말 × 360·390·1366: 놀이 메뉴·놀이 카드(보통 글꼴 두 줄·넓은 글꼴 세 줄)·판 고르기·불러오기 실패 안내 넘침 0·번역 대기 0', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dict = (code) => { const box = {}; vm.runInNewContext(readFileSync(new URL('../public/v5/limone/lang/' + code + '.js', import.meta.url), 'utf8'), box); return box.LANG; };
  const WIDTHS = [360, 390, 1366];
  const MENUK = ['menuPlay.binge', 'menuPlay.yeo', 'menuPlay.laugh', 'menuPlay.v', 'menuPlay.past', 'menuPlay.talk', 'menuPlay.stop', 'menuPlay.relay'];
  const fails = [];
  // 놀이 카드 열두 장: 이름 줄 수, 글자가 카드 밖으로 나감, 소개 글·＋ 단추와 겹침, 같은 줄 카드 높이 차이, 가로 넘침.
  const measureCards = () => {
    const box = document.getElementById('door').shadowRoot.getElementById('choices');
    const rows = {};
    const cards = [...box.querySelectorAll('.choice')].map((c) => {
      const b = c.querySelector('b'), rg = document.createRange(); rg.selectNodeContents(b);
      const q = [...rg.getClientRects()].filter((x) => x.width > 0.5);
      const cr = c.getBoundingClientRect(), plus = c.parentElement.querySelector('.makePlus').getBoundingClientRect();
      const small = [...c.querySelectorAll('small')].map((x) => x.getBoundingClientRect());
      const top = Math.min(...q.map((x) => x.top)), bottom = Math.max(...q.map((x) => x.bottom)), left = Math.min(...q.map((x) => x.left)), right = Math.max(...q.map((x) => x.right));
      (rows[Math.round(c.parentElement.getBoundingClientRect().top)] ??= []).push(cr.height);
      const bad = [];
      if (b.scrollWidth - b.clientWidth > 1 || left < cr.left - 0.5 || right > cr.right + 0.5) bad.push('이름 잘림');
      if (!small.length || bottom > small[0].top + 0.5) bad.push('소개 글과 겹침');
      if (top < plus.bottom && right > plus.left) bad.push('＋ 단추와 겹침');
      if (c.scrollHeight - c.clientHeight > 1 || small.some((x) => x.bottom > cr.bottom + 0.5)) bad.push('카드 밖으로 나감');
      return { text: b.textContent, lines: new Set(q.map((x) => Math.round(x.top))).size, bad };
    });
    return { cards, uneven: Object.values(rows).filter((a) => Math.max(...a) - Math.min(...a) > 1), boxX: box.scrollWidth - box.clientWidth, docX: document.documentElement.scrollWidth - innerWidth };
  };
  const checkCards = (tag, got, maxLines) => {
    if (got.docX > 1 || got.boxX > 1) fails.push(tag + ' 가로 넘침 ' + got.docX + '/' + got.boxX);
    if (got.uneven.length) fails.push(tag + ' 같은 줄 카드 높이 다름 ' + JSON.stringify(got.uneven));
    for (const x of got.cards) {
      if (!x.text || /undefined|\bnull\b|NaN/.test(x.text)) fails.push(tag + ' 빈 놀이 이름');
      // 0 줄은 카드가 아직 안 보이는 때 잰 것이다(그냥 통과시키지 않는다).
      if (x.lines < 1 || x.lines > maxLines) fails.push(tag + ' 놀이 이름 줄 수 ' + x.text + ' lines=' + x.lines + ' (1~' + maxLines + ')');
      for (const w of x.bad) fails.push(tag + ' ' + w + ' ' + x.text);
    }
  };
  for (const code of LANGS5) {
    const D = dict(code);
    const dev = await langPage(browser, server.origin, code);
    const { p } = dev;
    // 1) 대문 — 놀이 메뉴(분류 칩)와 놀이 카드(12장)
    await dev.go('/v5/door');
    await p.waitForFunction(() => typeof Door === 'object' && document.getElementById('door')?.shadowRoot?.querySelectorAll('#choices .choice').length === 12 && document.getElementById('door').shadowRoot.querySelector('#choices .choice').getBoundingClientRect().height > 0, null, { timeout: 20000 });
    for (const width of WIDTHS) {
      await p.setViewportSize({ width, height: width === 1366 ? 900 : 844 });
      await p.waitForTimeout(140);
      const got = await p.evaluate(() => {
        const r = document.getElementById('door').shadowRoot;
        const box = r.getElementById('choices');
        const fbox = r.getElementById('filters');
        const chips = [...fbox.querySelectorAll('button')].map((b) => ({ text: b.textContent, clip: b.scrollWidth - b.clientWidth, right: b.getBoundingClientRect().right }));
        const plus = [...box.querySelectorAll('.makePlus')].map((b) => b.getAttribute('aria-label'));
        const vs = r.querySelector('.verSwitch');
        return { chips, plus, filtersX: fbox.scrollWidth - fbox.clientWidth, vsRight: vs && vs.getClientRects().length ? vs.getBoundingClientRect().right : 0 };
      });
      const tag = code + ' ' + width + ' 대문';
      const cards = await p.evaluate(measureCards);
      checkCards(tag, cards, 2);
      if (got.filtersX > 1) fails.push(tag + ' 분류 칩 가로 넘침 ' + got.filtersX);
      if (got.vsRight > width + 1) fails.push(tag + ' 판 고르기 오른쪽 넘침 ' + got.vsRight);
      if (got.plus.length !== 12 || got.plus.some((a) => a !== D.makeWithMyVideo)) fails.push(tag + ' ＋ 읽기 이름 ' + JSON.stringify(got.plus.slice(0, 2)));
      const wantMenu = MENUK.map((k) => D[k]);
      for (const w of wantMenu) if (!cards.cards.some((x) => x.text === w)) fails.push(tag + ' 놀이 이름 없음 ' + w);
      for (const c of got.chips) { if (c.clip > 1) fails.push(tag + ' 분류 칩 잘림 ' + c.text); if (c.right > width + 1) fails.push(tag + ' 분류 칩 화면 밖 ' + c.text); }
      // 넓은 대체 글꼴(자간 .18em·낱말 간격 .3em). CI 의 고정폭 글꼴 너비(0.6em)와 같은 Courier New 를 먼저 쓴다.
      await p.evaluate(() => { const st = document.createElement('style'); st.id = 'ltProbeWide'; st.textContent = '#choices .choice b{font-family:"Courier New",monospace !important;letter-spacing:.18em !important;word-spacing:.3em !important}'; document.getElementById('door').shadowRoot.append(st); });
      await p.waitForTimeout(100);
      checkCards(tag + ' 넓은 글꼴', await p.evaluate(measureCards), 3);
      await p.evaluate(() => document.getElementById('door').shadowRoot.getElementById('ltProbeWide').remove());
      if (code !== 'ko') {
        const h = await hangulLeft(p);
        for (const w of h.left) fails.push(tag + ' 코드에 박힌 한글 ' + w);
        for (const w of h.pending) fails.push(tag + ' 번역 대기 ' + w);
      }
    }
    // 2) 홈 머리줄 판 고르기 — 넓은 화면은 알약 셋, 좁은 화면은 판 단추와 시트 + 접근성 이름·브랜드 안내
    await dev.go('/v5/');
    await p.waitForFunction(() => typeof Ver === 'object' && typeof Store === 'object' && Store.nick === 'tester_a' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    const aria = await p.evaluate(() => ({ steps: document.getElementById('cheerSteps')?.getAttribute('aria-label') || '', form: document.getElementById('formPick')?.getAttribute('aria-label') || '', hint: document.getElementById('brandToggle')?.getAttribute('aria-label') || '', random: [...document.querySelectorAll('#brandChoices button')].map((b) => b.textContent).at(-1) || '' }));
    if (aria.steps !== D.cheerStepsLabel) fails.push(code + ' 감정의 길 읽기 이름 "' + aria.steps + '"');
    if (aria.form !== D.formPickLabel) fails.push(code + ' 축하 모양 읽기 이름 "' + aria.form + '"');
    if (!aria.hint.includes(D.brandPickHint)) fails.push(code + ' 친구 바꾸기 안내 "' + aria.hint + '"');
    if (aria.random !== D.brandRandom) fails.push(code + ' 친구 랜덤 "' + aria.random + '"');
    for (const width of WIDTHS) {
      await p.setViewportSize({ width, height: width === 1366 ? 900 : 844 });
      await p.waitForTimeout(140);
      const v = await p.evaluate(() => {
        const box = document.querySelector('#homeTop .verSwitch');
        if (!box) return { none: true };
        const links = [...box.querySelectorAll('a[data-ver]')].map((a) => { const r2 = a.getBoundingClientRect(); return { v: a.dataset.ver, text: a.textContent, aria: a.getAttribute('aria-label'), shown: a.getClientRects().length > 0, clip: a.scrollWidth - a.clientWidth, right: r2.right }; });
        const open = box.querySelector('.verOpen');
        return { links, open: open ? { shown: open.getClientRects().length > 0, text: open.textContent, aria: open.getAttribute('aria-label') } : null, boxRight: box.getBoundingClientRect().right, boxX: box.scrollWidth - box.clientWidth, docX: document.documentElement.scrollWidth - innerWidth };
      });
      const tag = code + ' ' + width + ' 판 고르기';
      if (v.none) { fails.push(tag + ' 없음'); continue; }
      if (v.docX > 1) fails.push(tag + ' 문서 가로 넘침 ' + v.docX);
      if (v.boxX > 1) fails.push(tag + ' 판 고르기 가로 넘침 ' + v.boxX);
      if (v.boxRight > width + 1) fails.push(tag + ' 판 고르기 오른쪽 넘침 ' + v.boxRight);
      if (width === 1366) {
        // 넓은 화면 알약 글자는 판 숫자(4.1·5·5.1)이고, 판 이름은 읽기 이름(aria-label)과 좁은 화면 시트에 보인다.
        const nums = Object.fromEntries(v.links.map((l) => [l.v, l.text]));
        if (nums['41'] !== '4.1' || nums['5'] !== '5' || nums['51'] !== '5.1') fails.push(tag + ' 판 숫자 ' + JSON.stringify(nums));
        for (const l of v.links) { if (!l.shown) fails.push(tag + ' 링크 안 보임 ' + l.v); if (l.clip > 1) fails.push(tag + ' 링크 글자 잘림 ' + l.v + ' ' + l.clip); if (l.right > width + 1) fails.push(tag + ' 링크 넘침 ' + l.v); if (l.aria !== ({ '41': D.to41goLabel, '5': D.ver5Label, '51': D.ver51Label })[l.v]) fails.push(tag + ' 링크 읽기 이름 ' + l.v + ' "' + l.aria + '"'); }
      } else {
        if (!v.open || !v.open.shown) fails.push(tag + ' 판 단추 안 보임');
        else {
          const okText = code === 'ko' ? v.open.text === D.verShort : ['4.1', '5', '5.1'].includes(v.open.text);
          if (!okText) fails.push(tag + ' 판 단추 글자 ' + v.open.text);
          if (v.open.aria !== D.verPick) fails.push(tag + ' 판 단추 읽기 이름 ' + v.open.aria);
          await p.locator('#homeTop .verOpen').click();
          await p.waitForFunction(() => document.getElementById('verSheet')?.open === true, null, { timeout: 5000 });
          const sheet = await p.evaluate(() => {
            const d = document.getElementById('verSheet'), r2 = d.getBoundingClientRect();
            return { title: d.querySelector('strong')?.textContent || '', rows: [...d.querySelectorAll('a[data-ver]')].map((a) => ({ v: a.dataset.ver, text: a.textContent, aria: a.getAttribute('aria-label'), clip: a.scrollWidth - a.clientWidth, right: a.getBoundingClientRect().right })), left: r2.left, right: r2.right, clip: d.scrollWidth - d.clientWidth, docX: document.documentElement.scrollWidth - innerWidth };
          });
          if (sheet.title !== D.verPick) fails.push(tag + ' 시트 제목 ' + sheet.title);
          if (sheet.left < -1 || sheet.right > width + 1) fails.push(tag + ' 시트 화면 밖 ' + JSON.stringify([sheet.left, sheet.right]));
          if (sheet.clip > 1 || sheet.docX > 1) fails.push(tag + ' 시트 넘침 ' + sheet.clip + '/' + sheet.docX);
          const names = Object.fromEntries(sheet.rows.map((r3) => [r3.v, r3.text]));
          if (names['41'] !== D.to41go || names['5'] !== D.ver5Name || names['51'] !== D.ver51Name) fails.push(tag + ' 시트 이름 ' + JSON.stringify(names));
          for (const l of sheet.rows) { if (l.clip > 1) fails.push(tag + ' 시트 글자 잘림 ' + l.v); if (l.right > width + 1) fails.push(tag + ' 시트 링크 넘침 ' + l.v); if (l.aria !== ({ '41': D.to41goLabel, '5': D.ver5Label, '51': D.ver51Label })[l.v]) fails.push(tag + ' 시트 읽기 이름 ' + l.v + ' "' + l.aria + '"'); }
          await p.locator('#verSheet .verShut').click();
          await p.waitForFunction(() => !document.getElementById('verSheet')?.open, null, { timeout: 5000 });
        }
      }
    }
    // 3) 불러오기 실패 안내 — /api/account 502. loadFailed* 네 열쇠가 그 말로 보이고 넘침 0
    await p.route('**/api/account', (route) => route.fulfill({ status: 502, json: { error: { code: 'upstream_invalid_response' } } }));
    await p.goto(server.origin + '/v5/?lang=' + code, { waitUntil: 'load' });
    await p.waitForFunction(() => { const b = document.getElementById('loadFail'); return !!b && b.hidden === false && document.documentElement.classList.contains('up'); }, null, { timeout: 20000 });
    for (const width of WIDTHS) {
      await p.setViewportSize({ width, height: width === 1366 ? 900 : 844 });
      await p.waitForTimeout(120);
      const f = await p.evaluate(() => {
        const box = document.getElementById('loadFail'), card = box.querySelector('.loadFailCard');
        const one = (el) => { const r2 = el.getBoundingClientRect(); return { text: (el.textContent || '').trim(), clip: el.scrollWidth - el.clientWidth, left: r2.left, right: r2.right }; };
        return { title: one(box.querySelector('h1')), body: one(box.querySelector('p')), retry: one(box.querySelector('#loadFailRetry')), login: one(box.querySelector('#loadFailLogin')), cardRight: card.getBoundingClientRect().right, cardLeft: card.getBoundingClientRect().left, cardClip: card.scrollWidth - card.clientWidth, docX: document.documentElement.scrollWidth - innerWidth, bad: /undefined|\bnull\b|NaN/.test(box.textContent || '') };
      });
      const tag = code + ' ' + width + ' 불러오기 실패';
      if (f.title.text !== D.loadFailedTitle) fails.push(tag + ' 제목 "' + f.title.text + '"');
      if (f.body.text !== D.loadFailedBody) fails.push(tag + ' 본문 다름');
      if (f.retry.text !== D.loadFailedRetry) fails.push(tag + ' 다시 시도 "' + f.retry.text + '"');
      if (f.login.text !== D.loadFailedLogin) fails.push(tag + ' 로그인 "' + f.login.text + '"');
      if (f.bad) fails.push(tag + ' undefined/null/NaN');
      if (f.docX > 1) fails.push(tag + ' 문서 가로 넘침 ' + f.docX);
      if (f.cardClip > 1) fails.push(tag + ' 카드 넘침 ' + f.cardClip);
      if (f.cardLeft < -1 || f.cardRight > width + 1) fails.push(tag + ' 카드 화면 밖 ' + JSON.stringify([f.cardLeft, f.cardRight]));
      for (const [name, el] of [['제목', f.title], ['본문', f.body], ['다시 시도', f.retry], ['로그인', f.login]]) {
        if (el.clip > 1) fails.push(tag + ' ' + name + ' 글자 잘림 ' + el.clip);
        if (el.left < -1 || el.right > width + 1) fails.push(tag + ' ' + name + ' 화면 밖 ' + JSON.stringify([el.left, el.right]));
      }
    }
    if (code !== 'ko') {
      const h = await hangulLeft(p);
      for (const w of h.left) fails.push(code + ' 실패 안내 코드 한글 ' + w);
      for (const w of h.pending) fails.push(code + ' 실패 안내 번역 대기 ' + w);
    }
    assert.deepEqual(dev.errors, [], code + ': 화면 오류 0');
    await dev.ctx.close();
  }
  assert.deepEqual(fails, [], '번역 묶음 화면 걸림: ' + JSON.stringify(fails.slice(0, 12)));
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

// #3094 묶음 ㄴ: 5.1 새 머리줄 · 휴대폰 아래 메뉴 다섯 · 내 메뉴. 손님과 회원 모두 여섯 말 × 360·390·1366 × 보통·넓은 글꼴에서 넘침·걸림·작음·겹침 0.
test('#3094 5.1 머리줄·아래 메뉴 다섯·내 메뉴: 여섯 말 × 360·390·1366 × 보통·넓은 글꼴 넘침·겹침 0, 손님·회원, 자판, 깔끔하게 저장값, 첫 방문 말풍선, 담기에서 북마크', { skip: REQUIRE ? false : skip, timeout: 300000 }, async (t) => {
  const server = await startV5Server({ root: SITE, people: [{ owner: { handle: 'karina' }, card: { shareId: 'abc', title: 'K' } }] });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  server.assist.screen = true;
  const fails = [], SIZES = [[360, 640], [390, 844], [1366, 768]], FIVE = ['top', 'trees', 'add', 'games', 'space'];
  const wide = (p, on) => p.evaluate((on) => {
    document.getElementById('ltWide')?.remove(); if (!on) return;
    const s = document.createElement('style'); s.id = 'ltWide';
    s.textContent = ':is(#homeTop,#menu,#lookTabs,#mine,#askBox),:is(#homeTop,#menu,#lookTabs,#mine,#askBox) *{font-family:monospace !important;letter-spacing:.18em !important;word-spacing:.2em}'; document.head.append(s);
  }, on).then(() => p.evaluate(() => Calm.fit()));
  const ready = (p, nick) => p.waitForFunction((nick) => typeof Store === 'object' && Store.nick === nick && document.documentElement.classList.contains('up') && document.querySelectorAll('#homeTop .verSwitch a').length === 3, nick, { timeout: 20000 });
  const seen = (p, sel) => p.evaluate((sel) => [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length).sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left).map((e) => e.dataset.do || e.id || e.className), sel);
  const sound = async (p, within, tag) => {
    const a = await p.evaluate(auditHitOwners, { within });
    if (a.misses.length + a.small.length + a.overlaps.length) fails.push([tag, within, '걸림·작음·겹침', a.misses, a.small, a.overlaps]);
    const over = await p.evaluate((w) => {
      const box = document.querySelector(w), r = box.getBoundingClientRect();
      return { doc: document.documentElement.scrollWidth - innerWidth, box: box.scrollWidth - box.clientWidth, out: r.left < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5, cut: [...box.querySelectorAll('button,a,span,b')].filter((e) => e.textContent.trim() && e.getClientRects().length && e.clientWidth && e.scrollWidth > e.clientWidth + 1).map((e) => e.id || e.textContent) };
    }, within);
    if (over.doc > 0 || over.box > 0 || over.out || over.cut.length) fails.push([tag, within, '넘침·잘림', over]);
  };
  const shell = async (p, tag, width) => {
    for (const on of [false, true]) {
      await wide(p, on);
      const name = tag + ' ' + width + (on ? ' 넓은 글꼴' : '');
      await sound(p, '#homeTop', name); await sound(p, '#menu', name);
      if (width < 761) assert.deepEqual(await seen(p, '#menu button'), FIVE, name + ': 아래 메뉴 다섯');
    }
  };

  const me = await device(browser, server.origin, { width: 390 }), guest = await page(browser, server.origin, { width: 390, lang: 'ko' });
  const { p } = me, g = guest.p;
  for (const lang of LANGS5) {
    await guest.go('/v51/?lang=' + lang); await ready(g, '');
    await me.go('/v51/trees?lang=' + lang); await ready(p, 'tester_a');
    for (const [width, height] of SIZES) {
      await g.setViewportSize({ width, height }); await p.setViewportSize({ width, height });
      await shell(g, lang + ' 손님', width); await shell(p, lang + ' 회원', width);
      // 큰 글씨 탭: 두 글꼴 모두, 누름 칸 44·글자 16px 이상(말줄임 없음)
      if (width < 761) for (const on of [false, true]) {
        await wide(p, on); await sound(p, '#lookTabs', lang + ' 회원 ' + width + (on ? ' 넓은 글꼴' : ''));
        const small = await p.evaluate(() => [...document.querySelectorAll('#lookTabs button')].map((b) => [b.textContent, b.offsetWidth, b.offsetHeight, parseFloat(getComputedStyle(b).fontSize), getComputedStyle(b).textOverflow]).filter(([, w, h, f, o]) => w < 44 || h < 44 || f < 16 || o === 'ellipsis'));
        if (small.length) fails.push([lang, width, on, '탭 누름 칸·글자', small]);
      }
      // 내 메뉴 네 화면
      await p.locator('#meGo').click(); await p.locator('#mine[open]').waitFor();
      await p.evaluate(() => Promise.all(document.getElementById('mine').getAnimations().map((a) => a.finished)));
      for (const at of ['main', 'lang', 'blocks', 'notice', 'use']) {
        if (at !== 'main') await p.locator('#mine [data-to=' + at + ']').click();
        if (at === 'blocks') await p.waitForFunction(() => document.querySelectorAll('#safeBlocks .sfHint').length === 2 && !document.getElementById('safeBlocks').textContent.includes('…'), null, { timeout: 10000 });
        if (at === 'notice') await p.locator('#mine .mnFold').first().waitFor({ timeout: 10000 });
        for (const on of [false, true]) { await wide(p, on); await sound(p, '#mine', lang + ' ' + width + ' 내 메뉴 ' + at + (on ? ' 넓은 글꼴' : '')); }
        await p.evaluate(() => { document.getElementById('mine').scrollTop = 0; });
        if (at !== 'main') { await p.locator('#mine .mnBack').click(); assert.equal(await p.evaluate(() => document.activeElement.dataset.to), at, '뒤로 가면 누른 줄로 초점이 돌아온다'); }
      }
      await p.locator('#mine .mnX').click(); await p.locator('#mine[open]').waitFor({ state: 'detached' });
      // [AI]: 한 번에 묻기 창. 휴대폰에서는 아래 메뉴 바로 위에 서서 서로 가리지 않는다.
      await p.locator('#aiGo').click(); await p.locator('#askSee').waitFor({ timeout: 8000 });
      for (const on of [false, true]) { await wide(p, on); await sound(p, '#askBox', lang + ' ' + width + ' 묻기 창' + (on ? ' 넓은 글꼴' : '')); if (width < 761) await sound(p, '#menu', lang + ' ' + width + ' 묻기 창 아래 메뉴'); }
      await p.locator('#askClose').click();
    }
    if (lang !== 'ko') for (const [q, who] of [[g, '손님'], [p, '회원']]) assert.deepEqual((await hangulLeft(q)).left, [], lang + ' ' + who + ': 코드에 박힌 한글 0');
  }

  // 첫 방문 말풍선: 휴대폰 회원 홈에서 [둘러보기·내 영상]과 머리줄 단추를 가리지 않고, 글이 말풍선 밖으로 넘치지 않는다.
  const first = await device(browser, server.origin, { width: 390 }), f = first.p;
  // 재는 동안 말풍선이 스스로 사라지지 않게 그 시계만 멈춘다.
  await f.addInitScript(() => { const later = window.setTimeout; window.setTimeout = (fn, ms, ...rest) => (ms === 6500 ? 0 : later(fn, ms, ...rest)); });
  for (const lang of LANGS5) {
    await f.evaluate(() => localStorage.removeItem('lt72.brandHintSeen')); await first.go('/v51/?lang=' + lang); await ready(f, 'tester_a');
    await f.locator('#brandHint').waitFor({ timeout: 10000 }); await f.locator('#homeMode button').first().waitFor();
    for (const [width, height] of SIZES.slice(0, 2)) {
      await f.setViewportSize({ width, height });
      for (const on of [false, true]) {
        await wide(f, on);
        const bad = await f.evaluate(() => {
          const tip = document.getElementById('brandHint'), a = tip.getBoundingClientRect();
          const over = [...document.querySelectorAll('#homeMode button,#homeTop :is(button,a):not(#brandHint)')].filter((e) => { const b = e.getBoundingClientRect(); return b.width && getComputedStyle(e).visibility !== 'hidden' && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; }).map((e) => e.id || e.textContent);
          const cut = tip.scrollWidth > tip.clientWidth + 1 || tip.scrollHeight > tip.clientHeight + 1;
          return over.length || cut || a.height < 44 || a.right > innerWidth ? { over, cut, box: [a.left, a.top, a.width, a.height], text: [tip.scrollWidth, tip.scrollHeight] } : null;
        });
        if (bad) fails.push([lang, width, on, '첫 방문 말풍선', bad]);
      }
    }
  }
  // 말풍선이 사라져도 [AI] 가 밀리지 않아, 떠 있을 때 눌러도 한 번에 열린다.
  for (const [width, height] of SIZES.slice(0, 2)) {
    await f.setViewportSize({ width, height }); await f.evaluate(() => localStorage.removeItem('lt72.brandHintSeen')); await first.go('/v51/?lang=ko'); await ready(f, 'tester_a'); await f.locator('#brandHint').waitFor({ timeout: 10000 });
    const at = () => f.evaluate(() => document.getElementById('aiGo').getBoundingClientRect().left), was = await at();
    await f.locator('#aiGo').click(); await f.locator('#askBox:not([hidden])').waitFor({ timeout: 5000 }); await f.evaluate(() => document.getElementById('brandHint')?.remove()); assert.equal(await at(), was, width + ': 말풍선이 사라져도 [AI] 자리는 그대로');
  }
  await f.evaluate(() => localStorage.removeItem('lt72.brandHintSeen')); await first.go('/v51/?lang=ko'); await ready(f, 'tester_a'); await f.locator('#brandHint').waitFor({ timeout: 10000 });
  await f.locator('#brandHint').click(); await f.locator('#brandChoices button').first().waitFor({ timeout: 5000 });
  assert.deepEqual(first.errors, [], '말풍선 화면 오류 0');

  // [담기] → 북마크 가져오기: 아래 메뉴에서도 넓은 머리줄에서도 닿고, 창이 아래 메뉴에 가리지 않으며, 닫으면 담기 창으로 돌아온다.
  for (const [width, height] of SIZES) {
    await f.setViewportSize({ width, height }); await first.go('/v51/?lang=es'); await ready(f, 'tester_a');
    await f.locator('#menu [data-do=add]').click(); await f.locator('#bringAdd').waitFor({ timeout: 5000 }); await sound(f, '#inputs', '담기 ' + width);
    await f.locator('#bringAdd').click(); await f.locator('#bring[open]').waitFor({ timeout: 5000 });
    await f.evaluate(() => Promise.all(document.getElementById('bring').getAnimations().map((a) => a.finished)));
    assert.deepEqual(await f.evaluate(() => { const b = document.getElementById('bring'), r = b.getBoundingClientRect(); return [r.top >= 0 && r.bottom <= innerHeight, b.contains(document.elementFromPoint(innerWidth / 2, r.bottom - 6))]; }), [true, true], width + ': 북마크 창이 맨 앞');
    await f.keyboard.press('Escape'); await f.locator('#bring[open]').waitFor({ state: 'detached' });
    assert.equal(await f.locator('#composer').isVisible(), true, width + ': 닫으면 담기 창');
    await f.locator('#close').click(); await f.locator('#composer').waitFor({ state: 'hidden' });
  }
  await g.locator('#menu [data-do=add]').click(); await g.locator('#bringAdd').click(); await g.locator('#join[open]').waitFor({ timeout: 5000 });
  assert.equal(await g.locator('#bring[open]').count(), 0, '손님은 로그인부터'); await guest.go('/v51/?lang=ko'); await ready(g, '');

  // 손님: 언어와 판은 머리줄에서 한 번에 닿는다.
  await g.setViewportSize({ width: 390, height: 844 });
  await g.locator('#langGo').click(); assert.equal(await g.locator('#langPop button').count(), 6, '손님 언어 여섯'); await g.keyboard.press('Escape');
  await g.locator('#homeTop .verOpen').click(); assert.equal(await g.locator('#verSheet[open] a').count(), 3, '손님 판 셋');

  // 회원: 언어 두 번 안 · 밝게 어둡게 · 키보드 초점
  await me.go('/v51/?lang=ko'); await ready(p, 'tester_a'); await p.setViewportSize({ width: 390, height: 844 });
  await p.locator('#meGo').focus(); await p.keyboard.press('Enter'); await p.locator('#mine[open]').waitFor();
  assert.equal(await p.evaluate(() => document.getElementById('mine').contains(document.activeElement)), true, '열면 초점이 내 메뉴 안');
  await p.locator('#mine .mnSeg button').first().click(); assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), 'light', '밝게');
  await p.locator('#mine .mnCard > button.mnLi').first().click(); assert.deepEqual(await p.locator('#mine .mnPick').evaluateAll((l) => l.map((b) => b.lang)), LANGS5, '두 번 눌러 언어 여섯');
  await p.keyboard.press('Escape'); await p.locator('#mine[open]').waitFor({ state: 'detached' });
  assert.equal(await p.evaluate(() => document.activeElement.id), 'meGo', '닫으면 초점이 얼굴로 돌아온다');

  // 만지는 소리: 얼굴 → 줄, 두 번 안에 바뀌고 기억한다. 내 러비 창에는 같은 것이 또 있지 않다.
  await p.locator('#meGo').click(); const snd = p.locator('#mine .mnSw'), was = await snd.getAttribute('aria-pressed');
  await snd.click(); assert.notEqual(await snd.getAttribute('aria-pressed'), was); assert.equal(await p.evaluate(() => String(Sound.on)), await snd.getAttribute('aria-pressed'), '소리 켜고 끄기');
  await p.locator('#mine .mnX').click(); assert.equal(await p.locator('#me #touchFx, #me #safeBlocks').count(), 0);

  // 지금 화면 표시: 순간·러비는 [트리] 안, 놀이(대문)에서도 메뉴가 남는다.
  const now = () => p.evaluate(() => [document.querySelector('#menu [aria-current]')?.dataset.do || '', document.querySelector('#lookTabs [aria-current]')?.dataset.k || '']);
  for (const [k, tab] of [['trees', 'trees'], ['games', ''], ['space', ''], ['top', '']]) { await p.locator('#menu [data-do=' + k + ']').click(); await p.waitForFunction((k) => document.querySelector('#menu [aria-current]')?.dataset.do === k, k, { timeout: 5000 }); assert.deepEqual(await now(), [k, tab]); await sound(p, '#menu', k); }
  await p.locator('#menu [data-do=trees]').click();
  for (const k of ['browse', 'lovees', 'trees']) {
    await p.locator('#lookTabs [data-k=' + k + ']').click(); await p.waitForFunction((k) => document.querySelector('#lookTabs [aria-current]')?.dataset.k === k, k, { timeout: 5000 });
    assert.deepEqual(await now(), ['trees', k], '[트리] 안 ' + k); await sound(p, '#lookTabs', k);
  }
  // 알림 줄은 아래 메뉴와 겹치지 않고, 종 안의 [공지]는 4.1 새 소식 자료다.
  assert.ok(await p.evaluate(() => { LT.toast('가'.repeat(60)); return document.getElementById('toast').getBoundingClientRect().bottom <= document.getElementById('menu').getBoundingClientRect().top; }), '알림 줄이 메뉴 위');
  await p.locator('#homeTop #bell').click(); await p.locator('#bellPop .bellTabs button').nth(1).click(); await p.locator('#bellPop .mnFold').first().waitFor({ timeout: 10000 });
  const latest = await p.evaluate(async () => { const v = (await (await fetch('/v41/updates.json')).json()).map((x) => x.version.split('.').map(Number)).sort((a, b) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2])[0].join('.'); return [v, document.querySelector('#bellPop .mnFold b').textContent, localStorage.getItem('lt41.updatesSeen')]; });
  assert.deepEqual(latest, [latest[0], latest[0], latest[0]], '최신 판이 맨 위, 본 판을 4.1 과 같은 자리에 적는다');
  await sound(p, '#bellPop', '종'); await p.keyboard.press('Escape');

  // 자판: 글 쓰는 칸에 들어가 화면이 줄면 메뉴를 치우고, 끝나면 돌아온다.
  await p.locator('#menu [data-do=trees]').click(); await p.locator('#lookTabs [data-k=lovees]').click();
  await p.locator('.loveeFind input').focus(); await p.setViewportSize({ width: 390, height: 460 });
  await p.locator('#menu').waitFor({ state: 'hidden', timeout: 5000 });
  await p.setViewportSize({ width: 390, height: 844 }); await p.locator('#menu').waitFor({ state: 'visible', timeout: 5000 });

  // 5 에서 '깔끔하게'를 골라 둔 사람: 5.1 은 보통 모양, 저장값은 그대로, 5 는 계속 깔끔하게.
  await p.evaluate(() => localStorage.setItem('lt72.look', 'clean'));
  await me.go('/v51/space'); await ready(p, 'tester_a');
  assert.deepEqual(await p.evaluate(() => [document.documentElement.dataset.look || '', localStorage.getItem('lt72.look'), document.querySelectorAll('[data-look-swap]').length]), ['', 'clean', 0]);
  await me.go('/v5/'); assert.equal(await p.evaluate(() => document.documentElement.dataset.look), 'clean', '5 는 그대로');
  assert.deepEqual(fails, [], '넘침·잘림·걸림·작음·겹침 0');
  assert.deepEqual([me.errors, guest.errors], [[], []], '콘솔 오류 0');
});

test('#3094 공유창: 여덟 곳·영상만 기본·비공개 메모는 응답에 없음·머리줄 공유·만지는 소리·여섯 말(1366·390)', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const secret = 'qxmemo9private';
  const dev = await device(browser, server.origin, { width: 1366 });
  const key = await dev.p.evaluate(async ({ MOMENTS, secret }) => {
    const saved = await account.save({ name: '공유 트리', skin: 'mind', moments: MOMENTS.map((m) => ({ ...m, memo: secret })) });
    await account.saveTreeExtras(saved.key, { skin: 'blossom', memoOpen: false });
    return saved.key;
  }, { MOMENTS, secret });
  await dev.go('/v51/tree?t=' + encodeURIComponent(key));
  await dev.p.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree && TreePage.tree.moments.some((m) => m.memo), null, { timeout: 20000 });
  const quiet = await dev.p.evaluate(() => ({ on: Sound.on, armed: Sound.armed, made: Sound.made }));
  assert.equal(quiet.on, false, '움직임 줄이기면 만지는 소리는 처음에 꺼져 있다');
  assert.equal(quiet.armed, false, '누르기 전에는 소리를 준비하지 않는다');
  assert.equal(quiet.made, 0, '누르기 전에는 소리를 내지 않는다');
  await dev.p.evaluate(() => {
    window.__texts = [];
    const orig = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) { window.__texts.push(String(text)); return orig.call(this, text, ...rest); };
    window.__pauses = 0;
    const pause = HTMLVideoElement.prototype.pause;
    HTMLVideoElement.prototype.pause = function (...args) { window.__pauses += 1; return pause.apply(this, args); };
    window.__opened = [];
    window.open = (url) => { window.__opened.push(String(url)); return null; };
    navigator.clipboard.writeText = async (text) => { window.__copy = String(text); };
    navigator.share = (data) => { window.__shared = data; return Promise.resolve(); };
  });
  await dev.p.locator('#treeSend').click();
  await dev.p.waitForFunction(() => document.getElementById('share').open && !document.getElementById('share').classList.contains('busy') && document.getElementById('sharePic').src.startsWith('data:'), null, { timeout: 20000 });
  const wide = await dev.p.evaluate((secret) => {
    const box = document.getElementById('share');
    const labels = [...box.querySelectorAll('#shareActs [data-share], #shareMore [data-share]')].map((b) => b.dataset.share);
    const bare = [...document.querySelectorAll('#shareBare button')].map((b) => ({ value: b.value, pressed: b.getAttribute('aria-pressed'), h: b.getBoundingClientRect().height }));
    const send = document.getElementById('treeSend').getBoundingClientRect();
    const hits = [...box.querySelectorAll('button')].filter((b) => b.getClientRects().length && getComputedStyle(b).display !== 'none').map((b) => { const r = b.getBoundingClientRect(); return { id: b.dataset.share || b.id || b.textContent.trim(), w: r.width, h: r.height }; });
    return {
      labels, bare, sendH: send.height, sendW: send.width,
      small: hits.filter((b) => b.w < 43.6 || b.h < 43.6),
      overflow: document.documentElement.scrollWidth - innerWidth,
      texts: window.__texts, secretInText: window.__texts.some((t) => t.includes(secret)),
      bodyHas: document.body.innerText.includes(secret),
      shareId: Share.shareId
    };
  }, secret);
  assert.deepEqual(wide.labels, ['link', 'kakao', 'x', 'telegram', 'facebook', 'threads', 'line', 'email', 'revoke'], '공유 차례');
  assert.equal(wide.bare.find((b) => b.value === 'bare').pressed, 'true', '처음 값은 영상만');
  assert.equal(wide.secretInText, false, '미리보기 글에 메모가 없다');
  assert.equal(wide.bodyHas, false, '공유 창 글에 메모가 없다');
  assert.deepEqual(wide.small, [], '1366 공유 누름 칸 44px — ' + JSON.stringify(wide.small));
  assert.ok(wide.overflow <= 0, '1366 넘침 ' + wide.overflow);
  const extrasText = await fetch(server.origin + '/api/v5/tree-extras?shareId=' + encodeURIComponent(wide.shareId)).then((r) => r.text());
  const stateBody = await fetch(server.origin + '/api/v5/share-state?shareId=' + encodeURIComponent(wide.shareId)).then((r) => r.json());
  const leaked = { extrasHas: extrasText.includes(secret), bare: stateBody.shareState && stateBody.shareState.bare, stateHas: JSON.stringify(stateBody).includes(secret) };
  const pubText = await fetch(server.origin + '/api/public/shares/' + encodeURIComponent(wide.shareId)).then((r) => r.text());
  assert.equal(pubText.includes(secret), false, '공개 트리 응답에 비공개 메모가 없다');
  assert.equal(leaked.extrasHas, false, '비공개 메모는 트리 응답에 없다');
  assert.equal(leaked.bare, true, '공유 상태는 영상만');
  assert.equal(leaked.stateHas, false, '공유 상태 응답에 메모가 없다');
  await dev.p.locator('#shareBare button[value=memo]').click();
  await dev.p.waitForFunction(() => document.getElementById('ask').open && (document.getElementById('askText').textContent || '').includes('모두에게 공개'), null, { timeout: 10000 });
  await dev.p.locator('#askNo').click();
  await dev.p.waitForFunction(() => !document.getElementById('ask').open, null, { timeout: 5000 });
  const afterCancel = await dev.p.evaluate(() => ({
    pressed: document.querySelector('#shareBare button[value=bare]').getAttribute('aria-pressed'),
    toggle: !document.getElementById('shareBare').hidden,
    open: TreePage.tree.memoOpen === true
  }));
  const cancelExtras = await fetch(server.origin + '/api/v5/tree-extras?shareId=' + encodeURIComponent(wide.shareId)).then((r) => r.text());
  assert.equal(afterCancel.pressed, 'true', '취소하면 영상만이 그대로다');
  assert.equal(afterCancel.toggle, true, '취소해도 고르는 칸이 남는다');
  assert.equal(afterCancel.open, false, '취소하면 메모 공개는 켜지지 않는다');
  assert.equal(cancelExtras.includes(secret), false, '취소한 뒤에도 응답에 메모가 없다');
  await dev.p.locator('#shareBare button[value=memo]').click();
  await dev.p.waitForFunction(() => document.getElementById('ask').open, null, { timeout: 10000 });
  await dev.p.locator('#askYes').click();
  await dev.p.waitForFunction(() => !document.getElementById('share').classList.contains('busy') && document.getElementById('shareMemoOpen') && !document.getElementById('shareMemoOpen').hidden && document.getElementById('shareBare').hidden, null, { timeout: 20000 });
  const shown = await dev.p.evaluate(() => ({ id: Share.shareId, url: Share.pack()?.url || '', shownUrl: Share.url, pic: document.getElementById('sharePic').src }));
  assert.ok(shown.id && shown.id !== wide.shareId, '확인하면 메모 링크가 새로 생긴다(처음 영상만 링크와 다르다)');
  const nowShareId = shown.id;
  assert.ok(shown.url.includes(nowShareId) && !shown.url.includes(wide.shareId), '보여 주는 주소가 새 메모 링크다: ' + shown.url);
  assert.equal(shown.shownUrl, shown.url, '공유창이 쓰는 주소도 새 메모 링크다');
  assert.ok(shown.pic.startsWith('data:image/jpeg'), '새 메모 링크의 그림이 있다');
  const videoAfter = await fetch(server.origin + '/api/v5/tree-extras?shareId=' + encodeURIComponent(wide.shareId)).then((r) => r.text());
  assert.equal(videoAfter.includes(secret), false, '처음의 영상만 링크에는 확인 뒤에도 메모가 없다');
  const nowState = await fetch(server.origin + '/api/v5/share-state?shareId=' + encodeURIComponent(nowShareId)).then((r) => r.json());
  assert.equal(nowState.shareState && nowState.shareState.bare, false, '새 메모 링크의 공유 상태는 메모도 함께다');
  const published = await fetch(server.origin + '/api/v5/tree-extras?shareId=' + encodeURIComponent(nowShareId)).then((r) => r.text());
  assert.equal(published.includes(secret), true, '확인하면 받는 사람 응답에 메모가 있다');
  // 확인한 직후 복사·각 앱 링크도 모두 새 메모 링크다.
  await dev.p.evaluate(() => { window.__opened = []; window.__copy = ''; window.__shared = null; });
  for (const kind of ['link', 'kakao', 'x', 'telegram', 'facebook', 'threads', 'line']) await dev.p.locator('[data-share="' + kind + '"]').click();
  const memoOut = await dev.p.evaluate(() => ({ opened: window.__opened, copy: window.__copy, shared: window.__shared, pack: Share.pack(), pic: document.getElementById('sharePic').src }));
  assert.ok(memoOut.pack.url.includes(nowShareId) && !memoOut.pack.url.includes(wide.shareId), '확인 뒤 복사·앱 주소가 새 메모 링크다: ' + memoOut.pack.url);
  assert.ok(memoOut.copy.includes(nowShareId) && !memoOut.copy.includes(wide.shareId), '확인 뒤 복사한 글이 새 메모 링크다');
  assert.ok(memoOut.opened.length >= 5 && memoOut.opened.every((u) => u.includes(encodeURIComponent(nowShareId)) && !u.includes(encodeURIComponent(wide.shareId))), '확인 뒤 각 앱으로 보내는 주소가 새 메모 링크다');
  assert.equal(memoOut.shared, null, '넓은 화면 카카오톡은 기기 공유 창을 열지 않는다');
  assert.ok(memoOut.pic.startsWith('data:image/jpeg'), '확인 뒤 그림도 새 메모 링크 상태로 그려진다');
  await dev.p.evaluate(() => {
    window.__downloads = []; window.__copy = '';
    HTMLAnchorElement.prototype.click = function () { window.__downloads.push({ href: this.href, download: this.download }); };
  });
  await dev.p.locator('#shareSave').click();
  await dev.p.waitForFunction(() => (window.__copy || '').includes(Share.shareId), null, { timeout: 5000 });
  const savedImage = await dev.p.evaluate(() => ({ copy: window.__copy, downloads: window.__downloads }));
  assert.ok(savedImage.downloads.length === 1 && savedImage.downloads[0].href.startsWith('blob:'), '그림 저장이 한 장 내려받는다');
  assert.ok(savedImage.copy.includes(nowShareId) && !savedImage.copy.includes(wide.shareId), '그림 저장이 함께 복사한 주소도 새 메모 링크다');
  await dev.p.evaluate(() => { window.__opened = []; window.__copy = ''; window.__shared = null; });
  const seeMemo = async (p, secret, want) => {
    await p.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree, null, { timeout: 20000 });
    await p.evaluate(() => document.querySelector('#say [data-strip=memo]')?.click());
    await p.waitForFunction(({ secret: word, want: on }) => {
      const shown = (document.body.innerText || '').includes(word);
      const held = (TreePage.tree.moments || []).some((m) => String(m.memo || '').includes(word));
      return on ? shown && held : !shown && !held;
    }, { secret, want }, { timeout: 10000 });
  };
  const other = await device(browser, server.origin, { width: 1366, as: 'subject-b' });
  await other.go('/v51/tree?t=' + encodeURIComponent(nowShareId));
  await seeMemo(other.p, secret, true);
  await other.ctx.close();
  const guest = await page(browser, server.origin, { width: 1366 });
  await guest.go('/v51/tree?t=' + encodeURIComponent(nowShareId));
  await seeMemo(guest.p, secret, true);
  await dev.p.locator('#shareMemoOff').click();
  await dev.p.waitForFunction(() => !document.getElementById('share').classList.contains('busy') && !document.getElementById('shareBare').hidden && document.querySelector('#shareBare button[value=bare]').getAttribute('aria-pressed') === 'true', null, { timeout: 20000 });
  const hiddenAgain = await fetch(server.origin + '/api/v5/tree-extras?shareId=' + encodeURIComponent(nowShareId)).then((r) => r.text());
  assert.equal(hiddenAgain.includes(secret), false, '메모 공개를 끄면 응답에 메모가 없다');
  await guest.go('/v51/tree?t=' + encodeURIComponent(nowShareId));
  await seeMemo(guest.p, secret, false);
  await guest.ctx.close();
  await dev.p.evaluate(() => { window.__opened = []; window.__copy = ''; window.__shared = null; });
  for (const kind of ['link', 'kakao', 'x', 'telegram', 'facebook', 'threads', 'line']) await dev.p.locator('[data-share="' + kind + '"]').click();
  const outs = await dev.p.evaluate(() => ({ opened: window.__opened, copy: window.__copy, shared: window.__shared, pack: Share.pack() }));
  assert.equal(outs.copy, outs.pack.title + '\n' + outs.pack.url, '복사한 것은 한마디와 공유 주소뿐이다');
  assert.ok(outs.pack.url.includes(wide.shareId) && !outs.pack.url.includes(nowShareId), '메모를 끄면 복사·앱 주소가 다시 영상만 링크다: ' + outs.pack.url);
  assert.equal(outs.shared, null, '넓은 화면 카카오톡은 기기 공유 창을 열지 않는다');
  const joined = outs.opened.join('\n');
  assert.ok(joined.includes(encodeURIComponent(wide.shareId)) && !joined.includes(encodeURIComponent(nowShareId)), '메모를 끄면 앱 주소도 다시 영상만 링크다');
  assert.equal(joined.includes(secret), false, '바깥 주소에 메모가 없다');
  assert.ok(outs.opened.some((u) => u.startsWith('https://x.com/intent/post?') && u.includes(encodeURIComponent(outs.pack.url)) && u.includes(encodeURIComponent(outs.pack.title))), '엑스 주소');
  assert.ok(outs.opened.some((u) => u.startsWith('https://t.me/share/url?') && u.includes(encodeURIComponent(outs.pack.url)) && u.includes(encodeURIComponent(outs.pack.title))), '텔레그램 주소');
  assert.ok(outs.opened.some((u) => u.startsWith('https://www.facebook.com/sharer/sharer.php?') && u.includes(encodeURIComponent(outs.pack.url)) && u.includes(encodeURIComponent(outs.pack.title))), '페이스북 주소');
  assert.ok(outs.opened.some((u) => u.startsWith('https://www.threads.net/intent/post?') && u.includes(encodeURIComponent(outs.pack.title)) && u.includes(encodeURIComponent(outs.pack.url))), '스레드 주소');
  assert.ok(outs.opened.some((u) => u.startsWith('https://social-plugins.line.me/lineit/share?url=') && u.includes(encodeURIComponent(outs.pack.url)) && !u.includes(secret)), '라인 주소');
  const mail = await dev.p.evaluate(() => {
    const p = Share.pack(), enc = encodeURIComponent;
    return 'mailto:?subject=' + enc(p.title) + '&body=' + enc(p.title + '\n' + p.url);
  });
  assert.equal(mail.includes(secret), false, '이메일 주소에 메모가 없다');
  assert.ok(mail.startsWith('mailto:?subject='), '이메일 주소');
  const shapes = await dev.p.evaluate(async () => {
    const names = [];
    for (const template of ShareArt.names) {
      const cv = await ShareArt.draw({ template, title: '모양', items: [{ id: 'a', momentKey: 'a' }] }, 1200, 630);
      names.push(template + ':' + cv.width + 'x' + cv.height);
    }
    return names;
  });
  assert.deepEqual(shapes, ['blossom:1200x630', 'starry:1200x630', 'bloom:1200x630', 'vine:1200x630', 'shelf:1200x630'], '공유 그림 다섯');
  const sound = await dev.p.evaluate(() => {
    const before = Sound.made;
    Sound.pop(1, 10); Sound.hit(4, 10); Sound.drop(8, 10);
    Sound.set(true); Sound.pop(2, 10);
    const on = Sound.on;
    Sound.set(false);
    return { before, afterOff: Sound.made, on, pauses: window.__pauses, remembered: localStorage.getItem('lt72.fx') };
  });
  assert.equal(sound.before, 0, '꺼진 동안에는 소리가 늘지 않는다');
  assert.equal(sound.on, true, '켜면 켜진 상태가 된다');
  assert.equal(sound.remembered, 'off', '끄면 기억한다');
  assert.equal(sound.pauses, 0, '만지는 소리가 영상을 멈추지 않는다');
  const narrow = await device(browser, server.origin, { width: 390 });
  await narrow.go('/v51/tree?t=' + encodeURIComponent(key));
  await narrow.p.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree, null, { timeout: 20000 });
  const phone = await narrow.p.evaluate(() => {
    const b = document.getElementById('treeSend'), r = b.getBoundingClientRect(), top = document.getElementById('treeTop').getBoundingClientRect();
    return { text: b.textContent, hidden: b.hidden, display: getComputedStyle(b).display, inHead: r.top < top.bottom && r.bottom > top.top, w: r.width, h: r.height, overflow: document.documentElement.scrollWidth - innerWidth };
  });
  assert.equal(phone.text, '공유', '휴대폰 머리줄 글은 공유');
  assert.equal(phone.hidden, false, '내 트리 공유가 숨지 않는다');
  assert.notEqual(phone.display, 'none', '휴대폰 머리줄에 공유가 보인다');
  assert.equal(phone.inHead, true, '공유는 머리줄 안에 있다');
  assert.ok(phone.w >= 44 && phone.h >= 44, '390 공유 칸 ' + phone.w + 'x' + phone.h);
  assert.ok(phone.overflow <= 0, '390 넘침 ' + phone.overflow);
  await narrow.p.locator('#treeSend').click();
  await narrow.p.waitForFunction(() => document.getElementById('share').open && !document.getElementById('share').classList.contains('busy'), null, { timeout: 20000 });
  const phoneHits = await narrow.p.evaluate(() => [...document.querySelectorAll('#share button')].filter((b) => b.getClientRects().length).map((b) => { const r = b.getBoundingClientRect(); return (b.dataset.share || b.id) + ' ' + r.width.toFixed(0) + 'x' + r.height.toFixed(0); }).filter((s) => { const [w, h] = s.split(' ')[1].split('x').map(Number); return w < 43.6 || h < 43.6; }));
  assert.deepEqual(phoneHits, [], '390 공유 누름 칸 44px — ' + phoneHits.join(','));
  const langs = [];
  for (const lang of LANGS5) {
    await narrow.go('/v51/tree?t=' + encodeURIComponent(key) + '&lang=' + lang);
    await narrow.p.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree, null, { timeout: 20000 });
    await narrow.p.locator('#treeSend').click();
    await narrow.p.waitForFunction(() => document.getElementById('share').open, null, { timeout: 10000 });
    const left = await narrow.p.evaluate(() => {
      const used = new Set((globalThis.LT_LANG_FALLBACK_USED || []).map((x) => String(x).trim()));
      const nodes = [];
      const visit = (n) => {
        if (n.nodeType === 1 && n.id === 'shareName') return;
        if (n.nodeType === 3) nodes.push(String(n.nodeValue || ''));
        else if (n.nodeType === 1) for (const c of n.childNodes) visit(c);
      };
      visit(document.getElementById('share'));
      const found = [];
      for (const raw of nodes) {
        const text = raw.trim();
        if (!/[가-힣]/.test(text) || used.has(text)) continue;
        found.push(...(text.match(/[가-힣]+/g) || []));
      }
      return [...new Set(found)];
    });
    langs.push(lang);
    if (lang !== 'ko') assert.deepEqual(left, [], lang + ' 공유 창에 박힌 한글 — ' + left.join(','));
  }
  assert.equal(langs.length, 6, '여섯 말');
  assert.deepEqual(dev.errors, [], '1366 콘솔 오류 ' + dev.errors.join(' | '));
  assert.deepEqual(narrow.errors, [], '390 콘솔 오류 ' + narrow.errors.join(' | '));
  await dev.ctx.close();
  await narrow.ctx.close();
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
  const wide = await a.p.evaluate(auditHitOwners, { within: '#safe' });
  assert.equal(await a.p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, '1366 넘침 0');
  assert.deepEqual(wide.small, [], '1366 신고 칸 44px ' + JSON.stringify(wide.small));
  assert.deepEqual(wide.overlaps, [], '1366 신고 칸 겹침 0');
  await a.p.locator('#safe .sfRow').first().click();
  await a.p.locator('#safe .sfWhy button').nth(5).waitFor({ timeout: 5000 });
  assert.equal(await a.p.locator('#safe .sfWhy button').count(), 6, '이유 여섯');
  assert.deepEqual(await a.p.locator('#safe .sfWhy button').allTextContents(), ['저작권', '혐오', '음란', '스팸', '사생활', '기타']);
  await a.p.locator('#safe .sfWhy button').first().click();
  await a.p.locator('#safe .sfGo').click();
  await a.p.waitForFunction(() => document.getElementById('toast').textContent.includes('취소되지 않아요'), null, { timeout: 10000 });
  assert.equal(reports().length, 1, '운영 신고 목록에 들어온다');
  assert.equal(reports()[0].reason, 'copyright');
  const hid = await api(a.p, '/api/community/me/viewer-hides', 'GET');
  assert.ok((hid.data.items || []).some((it) => it.kind === 'tree' && it.id === share('B')), '신고한 트리를 신고한 사람에게 가린다');
  assert.equal((hid.data.items || []).find((it) => it.kind === 'tree' && it.id === share('B'))?.title, 'tree b', '안 보기 목록에 트리 제목을 함께 적는다');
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
  await a.p.locator('#meGo').click(); await a.p.locator('#rtMenuHides').click();
  await a.p.waitForFunction(() => document.getElementById('rightsDialog')?.dataset.view === 'hides' && document.querySelectorAll('#rightsDialog .rtHideRow').length === 1, null, { timeout: 8000 });
  assert.equal(await a.p.locator('#rightsDialog .rtHideRow b').first().textContent(), 'one b', '안 보기 목록에 순간 제목이 보인다(제목 없음이 아니다)');
  await a.p.keyboard.press('Escape');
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
  assert.deepEqual(await a.p.locator('#safe .sfRow').evaluateAll((l) => l.map((b) => b.classList.contains('stop'))), [true], '공개 트리가 없으면 신고는 못 하고 차단은 된다');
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
  // 차단한 러비: 얼굴 → 차단한 러비, 두 번 안에 닿는다.
  await a.p.locator('#meGo').click(); await a.p.locator('#mine [data-to=blocks]').click();
  await a.p.waitForFunction(() => document.getElementById('safeBlocks') && document.getElementById('safeBlocks').innerText.includes('tester_b'), null, { timeout: 10000 });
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

// #3094: 공개 트리가 없는 사람·별명 없는 사람의 차단과 풀기, 새 순간 목록 카드와 릴의 ⋯.
test('#3094 신고·차단 2: 순간 목록 카드·릴의 ⋯(내 것에는 없음), 차단하면 바로 빠지고 릴은 다음으로, 댓글·별명으로 차단, 이름 없는 러비 풀기(390)', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const share = (c) => 'share' + c.repeat(20), stamp = '2026-12-20T00:00:00.000Z', mk = (c, n) => 'tree' + c + '-m' + n;
  const feed = (c, n, handle) => ({ id: mk(c, n), videoId: VIDEO, shareId: share(c.toUpperCase()), treeTitle: 'tree ' + c, title: 'clip ' + c + n, note: 'note ' + c + n, startSeconds: 4, endSeconds: 12, owner: { handle } });
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b', 'subject-c': 'tester_c' },
    moments: [feed('a', 1, 'tester_a'), feed('b', 1, 'tester_b'), feed('b', 2, 'tester_b'), feed('d', 1, '')] });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const c of ['a', 'b', 'd']) {
    const id = 'tree' + c, subjectId = 'subject-' + c, m = (n, parentId) => ({ id: mk(c, n), url: 'https://www.youtube.com/watch?v=' + VIDEO, title: 'clip ' + c + n, note: 'note ' + c + n, emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: stamp, parentId });
    assert.equal((await server.repo.commit({ productId: 'lovetree', subjectId, doc: { version: 1, prefs: {}, trees: [{ id, subject: 'x', title: 'tree ' + c, createdAt: stamp, updatedAt: stamp, coverMomentId: mk(c, 1), moments: [m(1, null), m(2, mk(c, 1))] }] }, expectedRevision: 0, clientKey: 's2-' + id, requestHash: 'h2-' + id })).status, 'saved');
    await server.publish({ subjectId, treeId: id, shareId: share(c.toUpperCase()) });
  }
  // 공개 트리가 없는 두 사람(별명 있음 · 없음)이 B 의 순간에 댓글을 단다.
  const say = async (subject, body) => assert.equal((await fetch(server.origin + '/api/community/shares/' + share('B') + '/moments/' + mk('b', 1) + '/comments', { method: 'POST', headers: { cookie: 'lt5test=' + subject, 'content-type': 'application/json', 'idempotency-key': 'say-' + subject }, body: JSON.stringify({ body }) })).status, 201, subject + ' 댓글');
  await say('subject-c', '별명 있는 댓글'); await say('subject-e', '별명 없는 댓글');
  assert.equal((await fetch(server.origin + '/api/community/shares/' + share('B') + '/moments/' + mk('b', 1) + '/comments', { method: 'POST', headers: { cookie: 'lt5test=subject-e', 'content-type': 'application/json', 'idempotency-key': 'say-subject-e-2' }, body: JSON.stringify({ body: '별명 없는 다른 댓글' }) })).status, 201, '같은 이름 없는 사람의 다른 댓글');
  const dev = await device(browser, server.origin, { width: 390 }), { p } = dev;
  const blocks = () => p.evaluate(async () => (await (await fetch('/api/community/me/blocks')).json()).items);
  const posts = (part) => server.calls.filter((c) => c.method === 'POST' && c.path.includes(part)).length;
  const yes = async () => { await p.evaluate(() => { document.getElementById('toast').textContent = ''; }); await p.locator('#safe .sfRow.stop').click(); await p.locator('#askYes').click(); await p.waitForFunction(() => document.getElementById('toast').textContent.includes('차단했어요'), null, { timeout: 8000 }); };
  const cards = () => p.locator('#mmGrid .mCard small').allTextContents(), grid = (n) => p.waitForFunction((n) => !document.getElementById('moments').hidden && document.querySelectorAll('#mmGrid .mCard').length === n, n, { timeout: 15000 });
  const cell = (name) => p.locator('#mmGrid .mmCell', { hasText: name });
  const list = async () => { await p.locator('#meGo').click(); await p.locator('#mine [data-to=blocks]').click(); await p.locator('#safeBlocks .sfLine').first().waitFor({ timeout: 8000 }); };

  // 1) 순간 목록: 남의 것에만 ⋯. 별명 없는 D 를 차단하면 그 카드만 바로 빠진다.
  await dev.go('/v51/moments'); await grid(4);
  assert.equal(await cell('tree a').locator('.sfDots').count(), 0, '내 카드에는 ⋯ 가 없다'); assert.equal(await p.locator('#mmGrid .sfDots').count(), 3, '남의 카드 셋에 ⋯');
  const hit = await p.evaluate(auditHitOwners, { within: '#mmGrid' }); assert.deepEqual(hit.small, [], '⋯ 44px'); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  await p.evaluate(() => { document.querySelector('#mmGrid .mmCell').dataset.kept = '1'; });
  await cell('tree d').locator('.sfDots').click(); await yes(); await grid(3);
  assert.equal((await cards()).includes('tree d'), false, '차단한 사람의 카드가 바로 빠진다'); assert.equal(await p.locator('#mmGrid [data-kept]').count(), 1, '나머지 카드는 다시 그리지 않는다');

  // 2) 차단한 러비: 별명이 없으면 '이름 없는 러비', 서버가 준 열쇠로 푼다. 열쇠는 화면에 없다.
  const [row] = await blocks(); assert.equal(row.unnamed, true);
  await list(); assert.equal(await p.locator('#safeBlocks .sfLine b').textContent(), '이름 없는 러비');
  assert.equal(await p.evaluate((ref) => document.getElementById('mine').outerHTML.includes(ref) || document.getElementById('mine').textContent.includes('undefined'), row.ref), false, '열쇠와 undefined 0');
  await p.locator('#safeBlocks .line').click(); await p.waitForFunction(() => document.getElementById('safeBlocks').textContent.includes('차단한 러비가 없어요'), null, { timeout: 8000 });
  assert.deepEqual(await blocks(), [], '서버에서도 풀렸다'); await p.locator('#mine .mnX').click();
  await p.locator('#menu [data-do=top]').click(); await p.evaluate(() => LT.go('/moments')); await grid(4);

  // 3) 댓글의 ⋯: 공개 트리가 없는 사람도 댓글 번호로 차단한다(별명 있음 · 없음).
  await dev.go('/v51/tree?t=' + share('B')); await p.waitForFunction((k) => TreePage.tree?.moments.some((m) => m.momentKey === k), mk('b', 1), { timeout: 20000 });
  await p.evaluate((k) => TreePage.play(k), mk('b', 1)); await p.locator('#seeTalk').click();
  for (const word of ['별명 있는 댓글', '별명 없는 댓글']) {
    const n = posts('/comments/'); await p.locator('#sidePanel li', { hasText: word }).locator('.sfDots').click(); await yes();
    await p.locator('#sidePanel li', { hasText: word }).waitFor({ state: 'detached', timeout: 8000 }); assert.equal(posts('/comments/'), n + 1, word + ': 댓글 번호의 차단 길');
  }
  await p.waitForFunction(() => ![...document.querySelectorAll('#sidePanel .talks li')].some((li) => li.textContent.includes('별명 없는 다른 댓글')), null, { timeout: 8000 });
  assert.equal(await p.locator('#sidePanel .talks li:not(.nothing)').count(), 0, '이름 없는 같은 사람의 다른 댓글도 함께 가린다');
  assert.deepEqual((await blocks()).map((b) => b.handle || 'unnamed').sort(), ['tester_c', 'unnamed']);
  // 러비의 ⋯: 별명으로 차단한다. 신고는 공개 트리가 없어 못 한다고 말한다.
  await p.evaluate(() => fetch('/api/community/me/blocks/tester_c', { method: 'DELETE' }));
  await server.followRepo.follow({ productId: 'lovetree', followerSubjectId: 'subject-c', followeeSubjectId: 'subject-a' }); // 서버는 팔로우로 이어진 사람만 공개 트리 없이도 알아본다
  await p.evaluate(() => Safe.open({ kind: 'lovee', who: 'tester_c', shareId: '', text: 'tester_c' }));
  assert.match(await p.locator('#safe').textContent(), /공개 트리가 없어서 지금은 신고할 수 없어요/); await yes();
  assert.equal(posts('/people/tester_c/block'), 1, '별명의 차단 길'); assert.ok((await blocks()).some((b) => b.handle === 'tester_c'));

  // 4) 릴의 ⋯: 신고하면 그 순간이, 차단하면 그 사람 것이 모두 빠지고 다음으로 넘어간다. 내 순간에는 없다.
  await dev.go('/v51/moments'); await grid(4); await cell('note b1').locator('.mCard').click();
  const now = () => p.evaluate(() => Reel.now ? Reel.now.t.name : ''), at = (name) => p.waitForFunction((name) => !document.getElementById('reel').hidden && Reel.now?.m.note === name, name, { timeout: 15000 });
  await at('note b1'); await p.locator('#rl_safe').waitFor(); const reelHit = await p.evaluate(auditHitOwners, { within: '#reel' }); assert.deepEqual([reelHit.small, reelHit.misses], [[], []], '릴 단추 44px·가림 0');
  const order = await p.evaluate(() => Reel.list.map((x) => x.t.name)), next = order.slice(order.indexOf('tree b')).find((n) => n !== 'tree b');
  await p.locator('#rl_safe').click(); await yes();
  assert.equal(await p.evaluate(() => Reel.list.some((x) => x.t.who === 'tester_b')), false, '차단한 사람의 순간이 릴에서 모두 빠진다');
  if (next) assert.equal(await now(), next, '다음 순간으로 넘어간다'); else assert.equal(await p.locator('#rlDone').isVisible(), true);
  for (const [name, dots] of [['tree a', 0], ['tree d', 1]]) {
    await p.waitForTimeout(450); // 연달아 넘기기를 막는 사이(0.42초)
    if (await now() !== name) await p.evaluate(() => { const up = document.getElementById('rlUp'); (up.disabled ? document.getElementById('rlDown') : up).click(); });
    await p.waitForFunction((name) => Reel.now?.t.name === name, name, { timeout: 5000 }); assert.equal(await p.locator('#rl_safe').count(), dots, name + ': 내 것에는 ⋯ 가 없다');
  }
  await p.locator('#rl_safe').click(); await p.locator('#safe .sfRow').first().click(); await p.locator('#safe .sfWhy button').first().click(); await p.locator('#safe .sfGo').click();
  await p.waitForFunction(() => Reel.list.length === 1 && Reel.list[0].t.name === 'tree a' && (Reel.now ? true : !document.getElementById('rlDone').hidden), null, { timeout: 8000 });
  await p.evaluate(() => LT.go('/moments')); await grid(1); assert.deepEqual(await cards(), ['tree a'], '목록에도 남지 않는다');
  await dev.go('/v51/trees'); await p.waitForFunction(() => document.querySelectorAll('#trBody .cover').length > 0, null, { timeout: 15000 }); assert.equal((await p.locator('#trBody .cover strong').allTextContents()).includes('tree b'), false, '트리 목록에도 차단한 사람의 트리가 없다');
  assert.deepEqual(dev.errors, [], '화면 오류 0');
});

// #3063 묶음 2: 작은 누름 칸 44px · 토스트·정렬 칩·놀이 제목·월드컵 선택 대비 4.5:1.
// CI 에서 가장 짧은 화면 시험 파일이라 여기에 둔다(새 시험 파일 없음). 측정은 화면의 실제 사각형·효과 바탕으로 잰다.
test('#3063 묶음 2: 누름 칸 44px와 글자 대비 4.5:1 — 담기 트리 이름·작은 단추·보드 핀·토스트·정렬 칩·놀이 제목·월드컵 선택', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const SHARE_B = 'share' + 'B'.repeat(20), stamp = '2026-12-20T00:00:00.000Z';
  const server = await startV5Server({ root: SITE, moments: [{ id: 'b2-pub-moment', videoId: VIDEO, shareId: SHARE_B, treeTitle: '공개 트리', title: '영상', note: '좋아', startSeconds: 4, endSeconds: 12, owner: { handle: 'tester_b' } }] });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const BRANDS = ['#ffe04d', '#ff8fb1', '#b9a8ff', '#ffb35c', '#d6f77a', '#7fe0c8', '#8fb8ff'];
  const installRatio = (p) => p.evaluate(() => {
    const parse = (s) => { const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const q = m[1].split(/[,\s/]+/).map(Number); return { r: q[0], g: q[1], b: q[2], a: q[3] === undefined ? 1 : q[3] }; };
    const lum = ({ r, g, b }) => { const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const mix = (fg, bg) => ({ r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a), a: 1 });
    window.__bg = (el) => { const layers = []; for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) layers.push(c); } let bg = { r: 255, g: 255, b: 255, a: 1 }; for (let i = layers.length - 1; i >= 0; i--) bg = mix(layers[i], bg); return bg; };
    window.__ratio = (el) => { if (!el) return 0; const cs = getComputedStyle(el); const fg = parse(cs.color), bg = window.__bg(el); const f = mix(fg, bg); const a = lum(f), b = lum(bg); return +(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05))).toFixed(2); };
  });
  const MOMENTS3 = (V) => [0, 1, 2].map((i) => ({ momentKey: 'b2-moment-00000' + (i + 1), id: V, start: 1 + i * 4, hit: 2 + i * 4, end: 4 + i * 4, whole: false, out: false, note: '순간 ' + (i + 1), memo: '', shape: '하트', vertical: false, videoTitle: '영상 ' + (i + 1) }));
  const deviceAt = async (width, height, { theme = 'dark', lang = 'ko' } = {}) => {
    const mobile = width <= 844 && height <= 900 && !(width === 768 && height === 1024);
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce', deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
    await ctx.addInitScript(({ theme, lang }) => { try { localStorage.setItem('lt72.theme', theme); localStorage.setItem('lt72.lang', lang); localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { asked: true } })); } catch { } }, { theme, lang });      // 취향 물음(#3063)에 이미 답한 사람
    const q = await ctx.newPage();
    const errors = [];
    q.on('pageerror', (e) => errors.push(String(e)));
    await q.goto(server.origin + '/auth/login?next=%2Fv5%2F', { waitUntil: 'load' });
    await q.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
    return { ctx, p: q, errors, go: (path) => q.goto(server.origin + path, { waitUntil: 'load' }) };
  };

  // 360: 담기 트리 이름 칸(4) · 홈 가지·트리 목록 팔로우(5) · 보드 핀(11) · 결과 쪽지 입력칸(5) · 토스트(10)
  const dev = await deviceAt(360, 640);
  const { p } = dev;
  await installRatio(p);
  const key = await p.evaluate(async ([V, ms]) => (await account.save({ name: '묶음2 트리', skin: 'love', moments: ms })).key, [VIDEO, MOMENTS3(VIDEO)]);
  for (const base of ['/v51/', '/v5/']) {
    await dev.go(base);
    await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    await p.waitForTimeout(200);
    await p.locator('#menu [data-do=add]').click();
    await p.waitForFunction(() => !document.getElementById('composer').hidden, null, { timeout: 5000 });
    await p.waitForTimeout(200);
    const personH = await p.evaluate(() => document.getElementById('person').getBoundingClientRect().height);
    assert.ok(personH >= 43.5, base + ' 360 담기 트리 이름 칸 높이 44px: ' + personH.toFixed(1));
  }
  await dev.go('/v51/');
  await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && document.querySelectorAll('.branch').length > 0, null, { timeout: 15000 });
  await p.waitForTimeout(300);
  const branchHit = await p.evaluate(auditHitOwners, { only: '.branch' });
  assert.ok(branchHit.count >= 1, '홈 가지 단추를 찾았다');
  assert.deepEqual([branchHit.small, branchHit.misses, branchHit.overlaps], [[], [], []], '홈 가지 누름 칸 44px·겹침 0 — ' + JSON.stringify(branchHit.small));
  const savedB = await server.repo.commit({ productId: 'lovetree', subjectId: 'subject-b', doc: { version: 1, prefs: {}, trees: [{ id: 'treeB', subject: '나', title: '공개 트리', createdAt: stamp, updatedAt: stamp, coverMomentId: 'treeB-m1', moments: [{ id: 'treeB-m1', url: 'https://www.youtube.com/watch?v=' + VIDEO, title: '영상', note: '좋아', emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: stamp, parentId: null }] }] }, expectedRevision: 0, clientKey: 'seed-treeB', requestHash: 'h-treeB' });
  assert.equal(savedB.status, 'saved');
  await server.publish({ subjectId: 'subject-b', treeId: 'treeB', shareId: SHARE_B });
  await dev.go('/v51/trees');
  await p.waitForFunction(() => !document.getElementById('treesPage').hidden && document.querySelectorAll('#treesPage .cardFollow').length > 0, null, { timeout: 15000 });
  await p.waitForTimeout(300);
  const followHit = await p.evaluate(auditHitOwners, { only: '#treesPage .cardFollow' });
  assert.ok(followHit.count >= 1, '트리 목록 팔로우 단추를 찾았다');
  assert.deepEqual([followHit.small, followHit.misses, followHit.overlaps], [[], [], []], '트리 목록 팔로우 누름 칸 44px·겹침 0 — ' + JSON.stringify(followHit.small));

  await dev.go('/v51/tree?t=' + encodeURIComponent(key));
  await p.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree && TreePage.tree.key, null, { timeout: 15000 });
  await p.waitForTimeout(400);
  const pickShape = async (q, name) => {
    if (await q.evaluate(() => document.getElementById('shapeMenu').hidden)) { await q.locator('#seeShape').click(); await q.waitForFunction(() => !document.getElementById('shapeMenu').hidden, null, { timeout: 4000 }); }
    await q.locator('#shapeMenu button', { hasText: name }).first().click();
    await q.waitForTimeout(800);
    await q.evaluate(() => document.getElementById('treeShape').again?.());
    await q.waitForTimeout(300);
  };
  await pickShape(p, '보드');
  const boardInfo = await p.evaluate(() => {
    const root = document.getElementById('treeShape').querySelector('.limeBox').shadowRoot;
    const cards = [...root.querySelectorAll('.pinboard .card')].filter((c) => c.querySelector('button.pin')).map((c) => {
      const cr = c.getBoundingClientRect(), pin = c.querySelector('button.pin'), pr = pin.getBoundingClientRect();
      const at = root.elementFromPoint(cr.left + cr.width / 2, cr.top + cr.height / 2);
      const pinAt = root.elementFromPoint(pr.left + pr.width / 2, pr.top + pr.height / 2);
      return { centerIsPin: at === pin || pin.contains(at), pinW: pr.width, pinH: pr.height, pinHit: pinAt === pin || pin.contains(pinAt), cover: pinAt ? (pinAt.className || pinAt.tagName).toString().slice(0, 30) : null, pinY: pr.top, cardY: cr.top };
    });
    return cards;
  });
  assert.ok(boardInfo.length >= 1, '보드 핀 단추가 있다');
  for (const b of boardInfo) {
    assert.equal(b.centerIsPin, false, '360 보드 카드 가운데를 핀 단추가 덮지 않는다');
    assert.ok(b.pinW >= 43.5 && b.pinH >= 43.5 && b.pinHit, '보드 핀 누름 칸 44px·누를 수 있음 ' + JSON.stringify(b));
  }

  // 결과 화면 쪽지 입력칸(한마디 남기기) — 360에서도 44px 이상
  await dev.go('/v51/');
  await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 15000 });
  await p.evaluate(async (V) => {
    const m = { momentKey: 'plMom30630001', id: V, start: 3, hit: 4.5, end: 9, whole: false, out: false, note: '여기', memo: '', shape: '하트', vertical: false, videoTitle: '영상', home: { key: 'b2ResultHome0001' } };
    Store.setResult({ kind: 'play', name: '여기서 멈춰', skin: 'love', characterId: 'laugh', moments: [m], play: { id: 'stop', name: '여기서 멈춰', version: 1, mode: 'solo', turns: [{ at: 0, choice: '여기' }], score: 0, result: '여기', big: null, custom: false }, dare: '', versus: '' });
    await Store.saveResult(); LT.swap('/result');
  }, VIDEO);
  await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
  await p.waitForTimeout(600);
  await p.evaluate(() => document.querySelector('#say [data-strip=memo]')?.click());
  await p.waitForTimeout(400);
  const noteForm = await p.evaluate(() => {
    const inp = document.querySelector('#paperSlot #noteForm input'), btn = document.querySelector('#paperSlot #noteForm button');
    if (!inp || !btn) return null;
    const a = inp.getBoundingClientRect(), b = btn.getBoundingClientRect();
    return { iw: a.width, ih: a.height, bw: b.width, bh: b.height };
  });
  assert.ok(noteForm && noteForm.iw >= 43.5 && noteForm.ih >= 43.5 && noteForm.bw >= 43.5 && noteForm.bh >= 43.5, '360 결과 쪽지 입력칸·남기기 단추 44px: ' + JSON.stringify(noteForm));

  // 토스트 안 단추(10): 두 테마 × 일곱 친구 색 모두 44px·4.5:1 (v51·v5 공용)
  for (const base of ['/v51/', '/v5/']) {
    await dev.go(base);
    await p.waitForFunction(() => typeof LT === 'object' && typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 15000 });
    await installRatio(p);
    await p.waitForTimeout(200);
    for (const theme of ['light', 'dark']) {
      for (const hex of BRANDS) {
        const m = await p.evaluate(([hex, theme]) => {
          document.documentElement.dataset.theme = theme;
          document.documentElement.style.setProperty('--brand', hex);
          LT.toast('안내', ['다시 보기', () => { }], 5000);
          const b = document.getElementById('toast').querySelector('button');
          return { h: b.getBoundingClientRect().height, ratio: window.__ratio(b) };
        }, [hex, theme]);
        assert.ok(m.h >= 43.5, base + ' ' + theme + ' ' + hex + ' 토스트 단추 높이 44px: ' + m.h.toFixed(1));
        assert.ok(m.ratio >= 4.5, base + ' ' + theme + ' ' + hex + ' 토스트 단추 대비 4.5: ' + m.ratio);
      }
      await p.evaluate(() => { try { document.getElementById('toast').hidePopover(); } catch { } });
    }
  }
  await dev.ctx.close();

  // 360 태국어: 순간 목록 랜덤 단추(5) · 댓글 판 닫기(5)
  const th = await deviceAt(360, 640, { lang: 'th' });
  await th.go('/v51/moments');
  await th.p.waitForFunction(() => !document.getElementById('moments').hidden && document.getElementById('mmRandom'), null, { timeout: 15000 });
  await th.p.waitForTimeout(400);
  const randW = await th.p.evaluate(() => { const r = document.getElementById('mmRandom').getBoundingClientRect(); return { w: r.width, h: r.height }; });
  assert.ok(randW.w >= 43.5 && randW.h >= 43.5, '태국어 순간 목록 랜덤 단추 44px: ' + JSON.stringify(randW));
  await th.go('/v51/tree?t=' + encodeURIComponent(key));
  await th.p.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree && TreePage.tree.key, null, { timeout: 15000 });
  await th.p.waitForTimeout(400);
  await th.p.locator('#seeTalk').click();
  await th.p.waitForFunction(() => !document.getElementById('sidePanel').hidden && !!document.querySelector('#sidePanel header .plain'), null, { timeout: 5000 });
  await th.p.waitForTimeout(250);
  const talkClose = await th.p.evaluate(() => { const r = document.querySelector('#sidePanel header .plain').getBoundingClientRect(); return { w: r.width, h: r.height }; });
  assert.ok(talkClose.w >= 43.5 && talkClose.h >= 43.5, '태국어 댓글 판 닫기 단추 44px: ' + JSON.stringify(talkClose));
  assert.deepEqual(th.errors, [], '태국어 화면 오류 0');
  await th.ctx.close();

  // 768: 서른 칸 · 달력 · 마인드맵 빈 가지(5)
  const d768 = await deviceAt(768, 1024);
  const p768 = d768.p;
  await d768.go('/v51/tree?t=' + encodeURIComponent(key));
  await p768.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree && TreePage.tree.key, null, { timeout: 15000 });
  await p768.waitForTimeout(400);
  await pickShape(p768, '서른 칸');
  const cells = await p768.evaluate(() => [...document.querySelectorAll('#treeShape .cells button.cell')].map((e) => { const r = e.getBoundingClientRect(); return { w: r.width, h: r.height }; }));
  assert.ok(cells.length >= 1 && cells.every((c) => c.w >= 43.5 && c.h >= 43.5), '768 서른 칸 단추 44px: ' + JSON.stringify(cells.slice(0, 2)));
  const cellsHit = await p768.evaluate(auditHitOwners, {});
  assert.deepEqual([cellsHit.small, cellsHit.overlaps], [[], []], '768 서른 칸 누름 칸 44px·겹침 0 — ' + JSON.stringify(cellsHit.small));
  await pickShape(p768, '달력');
  const cal = await p768.evaluate(() => { const root = document.getElementById('treeShape').querySelector('.limeBox').shadowRoot; return [...root.querySelectorAll('.calendar .leafday .node')].map((e) => { const r = e.getBoundingClientRect(); return { w: r.width, h: r.height }; }); });
  assert.ok(cal.length >= 1 && cal.every((c) => c.w >= 43.5 && c.h >= 43.5), '768 달력 순간 단추 44px: ' + JSON.stringify(cal));
  const calHit = await p768.evaluate(auditHitOwners, {});
  assert.deepEqual([calHit.small, calHit.overlaps], [[], []], '768 달력 누름 칸 44px·겹침 0 — ' + JSON.stringify(calHit.small));
  await pickShape(p768, '마인드맵');
  const mind = await p768.evaluate(() => { const root = document.getElementById('treeShape').querySelector('.limeBox').shadowRoot; const b = root.querySelector('.mmap .bud'); const r = b.getBoundingClientRect(); const at = root.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { w: r.width, h: r.height, hit: at === b || b.contains(at) }; });
  assert.ok(mind.w >= 43.5 && mind.h >= 43.5 && mind.hit, '768 마인드맵 빈 가지 담기 44px: ' + JSON.stringify(mind));
  const mindHit = await p768.evaluate(auditHitOwners, {});
  assert.deepEqual([mindHit.small, mindHit.overlaps], [[], []], '768 마인드맵 누름 칸 44px·겹침 0 — ' + JSON.stringify(mindHit.small));
  assert.deepEqual(d768.errors, [], '768 화면 오류 0');
  await d768.ctx.close();

  // 정렬 칩 대비(13): 밝게·어둡게 × 일곱 친구 색, 고른 칩은 굵기·바탕으로도 다르다
  const wide = await deviceAt(1366, 768);
  const pw = wide.p;
  await installRatio(pw);
  for (const path of ['/v51/moments', '/v51/trees']) {
    await wide.go(path);
    await pw.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && (document.querySelectorAll('#moments .mmSort button').length > 0 || document.querySelectorAll('#treesPage #trSort .swap button').length > 0), null, { timeout: 15000 });
    await installRatio(pw);
    await pw.waitForTimeout(400);
    for (const theme of ['light', 'dark']) {
      for (const hex of BRANDS) {
        const m = await pw.evaluate(([hex, theme, path]) => {
          document.documentElement.dataset.theme = theme;
          document.documentElement.style.setProperty('--brand', hex);
          const sel = path.includes('moments') ? '#moments .mmSort button' : '#treesPage #trSort .swap button';
          const btns = [...document.querySelectorAll(sel)];
          const cs = (b) => getComputedStyle(b);
          const on = btns.find((b) => b.getAttribute('aria-pressed') === 'true'), off = btns.find((b) => b.getAttribute('aria-pressed') === 'false');
          return {
            n: btns.length, ratios: btns.map((b) => window.__ratio(b)),
            fwOn: on ? Number(cs(on).fontWeight) : 0, fwOff: off ? Number(cs(off).fontWeight) : 0,
            bgOn: on ? cs(on).backgroundColor : '', bgOff: off ? cs(off).backgroundColor : ''
          };
        }, [hex, theme, path]);
        assert.ok(m.n >= 2, path + ' 정렬 칩이 있다');
        for (const r of m.ratios) assert.ok(r >= 4.5, path + ' ' + theme + ' ' + hex + ' 정렬 칩 대비 4.5: ' + r);
        assert.ok(m.fwOn > m.fwOff || m.bgOn !== m.bgOff, path + ' ' + theme + ' 고른 칩이 색 말고도 굵기·바탕으로 구별된다');
      }
    }
  }

  // 놀이 '뭐야, 이 사람?' 밝게 테마 제목 대비(16) — v51·v5 공통
  for (const base of ['/v51/', '/v5/']) {
    for (const theme of ['light', 'dark']) {
      await wide.go(base);
      await pw.waitForFunction(() => typeof Arcade === 'object' && typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 15000 });
      await installRatio(pw);
      await pw.waitForTimeout(300);
      await pw.evaluate((theme) => { document.documentElement.dataset.theme = theme; }, theme);
      await pw.evaluate(() => Arcade.open('whothis'));
      await pw.waitForFunction(() => { const r = document.getElementById('arcade')?.shadowRoot; return r?.querySelector('#modal')?.open && !!r.querySelector('#dialogTitle'); }, null, { timeout: 8000 });
      await pw.waitForTimeout(400);
      await pw.evaluate(() => document.getElementById('arcade').shadowRoot.querySelector('.gskip')?.click());
      await pw.waitForTimeout(150);
      const m = await pw.evaluate(() => {
        const r = document.getElementById('arcade').shadowRoot;
        const modal = r.querySelector('#modal'), h = r.querySelector('#dialogTitle'), cs = getComputedStyle(modal);
        return { bg: cs.backgroundColor, img: cs.backgroundImage, ratio: window.__ratio(modal), tone: getComputedStyle(h).getPropertyValue('--tone') };
      });
      assert.notEqual(m.bg, 'rgba(0, 0, 0, 0)', base + ' ' + theme + ' 뭐야 이 사람 모달 바탕이 비어 있지 않다');
      // 5.1 은 목록에서 고르는 화면으로 바뀌어 바탕이 단색이다 — 그림은 5 의 옛 화면에서만 잰다.
      if (base === '/v5/') assert.notEqual(m.img, 'none', base + ' ' + theme + ' 뭐야 이 사람 모달 바탕 그림이 있다');
      assert.ok(m.ratio >= 4.5, base + ' ' + theme + ' 뭐야 이 사람 제목 대비 4.5: ' + m.ratio);
      await pw.evaluate(() => { try { document.getElementById('arcade').shadowRoot.querySelector('#modal').close(); } catch { } });
    }
  }

  // 세계 이상형 월드컵 고른 칸(17): 밝게·어둡게 × 일곱 친구 색 — 탭·분야 칩·고른 순간
  for (const base of ['/v51/', '/v5/']) {
    await wide.go(base);
    await pw.waitForFunction(() => typeof CupUi === 'object' && typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 15000 });
    await installRatio(pw);
    await pw.waitForTimeout(300);
    await pw.evaluate(() => CupUi.openList());
    await pw.waitForFunction(() => document.getElementById('cupBox')?.open === true, null, { timeout: 10000 });
    await pw.waitForTimeout(400);
    await pw.locator('#cupBox').locator('#cupNew').click();
    await pw.waitForFunction(() => !!document.getElementById('cupBox')?.querySelector('#cupTogglePicker'), null, { timeout: 10000 });
    await pw.locator('#cupBox').locator('#cupTogglePicker').click();
    await pw.waitForFunction(() => document.querySelectorAll('#cupBox .cupPickRow').length > 0, null, { timeout: 10000 });
    await pw.locator('#cupBox').locator('.cupPickRow').first().click();
    await pw.waitForTimeout(150);
    for (const theme of ['light', 'dark']) {
      for (const hex of BRANDS) {
        const m = await pw.evaluate(([hex, theme]) => {
          document.documentElement.dataset.theme = theme;
          document.documentElement.style.setProperty('--brand', hex);
          const q = (s) => document.querySelector(s);
          const row = q('#cupBox .cupPickRow[aria-pressed=true]');
          const rowOff = q('#cupBox .cupPickRow[aria-pressed=false]');
          const sel = [...document.querySelectorAll('#cupBox [aria-pressed=true]')].filter((e) => e.getClientRects().length);
          const un = [...document.querySelectorAll('#cupBox [aria-pressed=false]')].filter((e) => e.getClientRects().length);
          return {
            sel: sel.map((e) => ({ cls: String(e.className).slice(0, 20), ratio: window.__ratio(e) })),
            pick: row ? { ratio: window.__ratio(row), fw: Number(getComputedStyle(row).fontWeight), bg: getComputedStyle(row).backgroundColor } : null,
            pickOff: rowOff ? { fw: Number(getComputedStyle(rowOff).fontWeight), bg: getComputedStyle(rowOff).backgroundColor } : null,
            anyOff: un[0] ? Number(getComputedStyle(un[0]).fontWeight) : 0
          };
        }, [hex, theme]);
        assert.ok(m.sel.length >= 1, base + ' 월드컵 고른 칸이 있다');
        for (const s of m.sel) assert.ok(s.ratio >= 4.5, base + ' ' + theme + ' ' + hex + ' 월드컵 고른 칸 대비 4.5: ' + JSON.stringify(s));
        assert.ok(m.pick && m.pick.ratio >= 4.5, base + ' ' + theme + ' ' + hex + ' 월드컵 고른 순간 대비 4.5: ' + JSON.stringify(m.pick));
        assert.ok(m.pick.fw > m.pickOff.fw || m.pick.bg !== m.pickOff.bg, base + ' ' + theme + ' 고른 순간이 색 말고도 굵기·바탕으로 구별된다');
      }
    }
    await pw.evaluate(() => { try { document.getElementById('cupBox').close(); } catch { } });
  }
  assert.deepEqual(wide.errors, [], '넓은 화면 오류 0');
  await wide.ctx.close();
});

// #3135: 손님이 신고를 누르고 로그인하면 보던 자리(같은 순간·댓글 칸)로 돌아와 신고 창을 다시 연다. 자동으로 보내지 않는다.
test('#3135 손님 신고 뒤 로그인: 같은 자리로 돌아와 신고 창을 다시 열고 자동 전송하지 않는다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const SHARE_B = 'share' + 'B'.repeat(20), stamp = '2026-12-20T00:00:00.000Z';
  const moment = (id, note) => ({ id, url: 'https://www.youtube.com/watch?v=' + VIDEO, title: note, note, emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: stamp, parentId: id === 'treeb-m1' ? null : 'treeb-m1' });
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b' } });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  assert.equal((await server.repo.commit({ productId: 'lovetree', subjectId: 'subject-b', doc: { version: 1, prefs: {}, trees: [{ id: 'treeb', subject: 'x', title: 'tree b', createdAt: stamp, updatedAt: stamp, coverMomentId: 'treeb-m1', moments: [moment('treeb-m1', 'first b'), moment('treeb-m2', 'second b')] }] }, expectedRevision: 0, clientKey: 'safe-resume-treeb', requestHash: 'safe-resume-h-treeb' })).status, 'saved');
  await server.publish({ subjectId: 'subject-b', treeId: 'treeb', shareId: SHARE_B });
  const posted = await fetch(server.origin + '/api/community/shares/' + SHARE_B + '/moments/treeb-m1/comments', { method: 'POST', headers: { cookie: 'lt5test=subject-b', 'content-type': 'application/json', 'idempotency-key': 'resume-comment-1' }, body: JSON.stringify({ body: 'on first b' }) });
  assert.equal(posted.status, 201);
  const g = await page(browser, server.origin, { width: 390, lang: 'ko' });
  const p = g.p;
  await g.go('/v51/tree?t=' + SHARE_B + '&m=treeb-m2');
  await p.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree && TreePage.tree.moments.some((m) => m.momentKey === 'treeb-m2') && TreePage.now?.momentKey === 'treeb-m2' && !document.getElementById('safeMoment').hidden, null, { timeout: 20000 });
  // 1) 순간 신고: 손님은 로그인 창 → 돌아오면 그 순간에서 신고 창이 다시 열린다.
  await p.locator('#safeMoment').click();
  await p.waitForFunction(() => document.getElementById('join')?.open, null, { timeout: 10000 });
  const pendingMoment = await p.evaluate(() => { try { return JSON.parse(sessionStorage.getItem('lt51.safePending') || 'null'); } catch { return null; } });
  assert.equal(pendingMoment?.kind, 'moment', '손님이 누른 신고 대상을 적어 둔다');
  assert.equal(pendingMoment?.momentId, 'treeb-m2');
  await g.ctx.addCookies([{ name: 'lt5test', value: 'subject-a', url: server.origin }]);
  await g.go('/v51/tree?t=' + SHARE_B + '&m=treeb-m2');
  await p.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree && TreePage.now?.momentKey === 'treeb-m2' && document.getElementById('safe').open, null, { timeout: 20000 });
  assert.equal(await p.evaluate(() => document.getElementById('safe').innerText.includes('이 순간 신고')), true, '돌아온 자리에서 순간 신고 창이 열린다');
  await p.locator('#safe .sfRow').first().click();
  await p.locator('#safe .sfWhy button').nth(5).waitFor({ timeout: 5000 });
  assert.equal(await p.locator('#safe .sfWhy button').count(), 6, '이유 여섯이 보이고 아직 보내지 않는다');
  assert.equal(server.communityRepo.inspect().reports.length, 0, '자동으로 신고하지 않는다');
  await p.locator('#safe .mnX').click();
  await p.waitForFunction(() => !document.getElementById('safe').open);
  // 다시 열어도 이미 쓴 신고 안내는 한 번만 — 새로 고쳐도 창이 저절로 뜨지 않는다.
  await g.go('/v51/tree?t=' + SHARE_B + '&m=treeb-m2');
  await p.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree && TreePage.now?.momentKey === 'treeb-m2', null, { timeout: 20000 });
  await p.waitForTimeout(300);
  assert.equal(await p.locator('#safe').evaluate((d) => d.open), false, '돌아온 뒤 한 번만 다시 연다');

  // 2) 댓글 신고: 돌아오면 그 순간의 댓글 칸까지 열고 신고 창이 다시 열린다.
  const g2 = await page(browser, server.origin, { width: 390, lang: 'ko' });
  const q = g2.p;
  await g2.go('/v51/tree?t=' + SHARE_B + '&m=treeb-m1');
  await q.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree && TreePage.now?.momentKey === 'treeb-m1', null, { timeout: 20000 });
  await q.locator('#seeTalk').click();
  await q.waitForFunction(() => document.getElementById('sidePanel')?.textContent.includes('on first b'), null, { timeout: 10000 });
  await q.locator('#sidePanel .talks li', { hasText: 'on first b' }).locator('.sfDots').click();
  await q.waitForFunction(() => document.getElementById('join')?.open, null, { timeout: 10000 });
  const pendingComment = await q.evaluate(() => { try { return JSON.parse(sessionStorage.getItem('lt51.safePending') || 'null'); } catch { return null; } });
  assert.equal(pendingComment?.kind, 'comment', '댓글 신고 대상도 적어 둔다');
  assert.ok(pendingComment?.commentId, '댓글 번호를 적어 둔다');
  await g2.ctx.addCookies([{ name: 'lt5test', value: 'subject-a', url: server.origin }]);
  await g2.go('/v51/tree?t=' + SHARE_B + '&m=treeb-m1');
  await q.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree && TreePage.now?.momentKey === 'treeb-m1' && document.getElementById('safe').open, null, { timeout: 20000 });
  assert.equal(await q.evaluate(() => document.getElementById('sidePanel').hidden), false, '댓글 칸이 열린 채 돌아온다');
  assert.equal(await q.evaluate(() => document.getElementById('safe').innerText.includes('이 댓글 신고')), true, '댓글 신고 창이 다시 열린다');
  await q.locator('#safe .sfRow').first().click();
  await q.locator('#safe .sfWhy button').nth(5).waitFor({ timeout: 5000 });
  assert.equal(server.communityRepo.inspect().reports.length, 0, '댓글 신고도 자동으로 보내지 않는다');
  await g.ctx.close(); await g2.ctx.close();
  assert.deepEqual(g.errors.concat(g2.errors), [], '화면 오류 0');
});

test('#3094 5.1 내 메뉴 유지: 사용법을 다녀와도 보던 자리와 누른 줄로, 언어를 바꿔도 창을 연 채 그 자리로, 팔로우를 처음 보는 사람도 알게 풀어 쓴다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  // 언어를 바꾸면 화면을 다시 그리므로, 말을 지키는 문맥에서 시험한다(device() 는 매번 한국어로 적는다).
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce', locale: 'ko-KR' });
  t.after(() => ctx.close());
  await ctx.addInitScript(() => { try { if (!localStorage.getItem('lt72.taste51')) localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { asked: true } })); } catch {} });
  const p = await ctx.newPage(); const errors = []; p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(server.origin + '/auth/login?next=%2Fv51%2F', { waitUntil: 'load' });
  await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  await p.locator('#meGo').click(); await p.locator('#mine[open]').waitFor({ timeout: 5000 });
  // 사용법: 눌러도 창이 남고, 뒤로 오면 누른 줄이 보이고 초점도 그 줄로
  await p.evaluate(() => { document.getElementById('mine').scrollTop = 320; });
  await p.locator('#mine [data-to=use]').click();
  await p.waitForFunction(() => document.querySelector('#mine h2')?.textContent === '사용법');
  assert.equal(await p.evaluate(() => document.getElementById('mine').open), true, '사용법을 눌러도 창이 남는다');
  const useText = await p.locator('#mine .mnBody').textContent();
  assert.match(useText, /팔로우는 그 러비를 내가 계속 보기로/, '팔로우를 처음 보는 사람도 알게 풀어 쓴다');
  assert.doesNotMatch(useText, /undefined|\{[a-z]\}/, '빈 값 글자 0');
  await p.locator('#mine .mnBack').click();
  await p.waitForFunction(() => document.querySelector('#mine h2')?.textContent === '내 메뉴');
  const back = await p.evaluate(() => { const d = document.getElementById('mine'), f = document.activeElement, r = f?.getBoundingClientRect(), b = d.getBoundingClientRect(); return { open: d.open, focus: f?.dataset?.to, seen: !!r && r.top >= b.top - 0.5 && r.bottom <= b.bottom + 0.5 }; });
  assert.equal(back.open, true, '뒤로 와도 창이 남는다');
  assert.equal(back.focus, 'use', '누른 줄로 돌아온다');
  assert.equal(back.seen, true, '누른 줄이 창 안에 보인다 — ' + JSON.stringify(back));
  // 언어: 바꿔 화면을 다시 그려도 창이 남고, 고르던 화면과 자리로
  await p.locator('#mine [data-to=lang]').click();
  await p.waitForFunction(() => document.querySelector('#mine h2')?.textContent === '언어');
  await p.locator('#mine button[lang=en]').click();
  // 언어를 고르면 화면을 다시 그린다 — 다시 그린 뒤 창이 다시 열릴 때까지 기다린다.
  const read = () => p.evaluate(() => ({ up: document.documentElement.classList.contains('up'), open: !!document.getElementById('mine')?.open, lang: document.documentElement.lang, page: document.querySelector('#mine h2')?.textContent, pressed: document.querySelector('#mine button[aria-pressed=true]')?.textContent, focus: document.activeElement?.getAttribute('lang') })).catch(() => null);
  let lang = null;
  for (let i = 0; i < 80 && !(lang?.up && lang.open && lang.lang === 'en' && lang.pressed === 'English'); i++) { await p.waitForTimeout(250); lang = await read() }
  assert.ok(lang?.up && lang.open && lang.lang === 'en' && lang.pressed === 'English', '언어를 바꿔도 창이 남고 바꾼 말 단추로 돌아온다 — ' + JSON.stringify(lang) + ' ' + JSON.stringify(errors.slice(0, 4)));
  assert.equal(lang.focus, 'en', '바꾼 말 단추에 초점이 돌아온다 — ' + JSON.stringify(lang));
  assert.equal(lang.page, 'Language', '고르던 언어 화면 그대로');
  await p.locator('#mine .mnX').click(); await p.waitForTimeout(200);
  await p.locator('#meGo').click(); await p.locator('#mine[open]').waitFor({ timeout: 5000 });
  assert.deepEqual(await p.evaluate(() => ({ page: document.querySelector('#mine h2')?.textContent, scroll: document.getElementById('mine').scrollTop })), { page: 'My menu', scroll: 0 }, '닫았다 열면 처음 화면 위에서');
  assert.deepEqual(errors, [], '화면 오류 0');
});

// #3135: 신고한 댓글 가림은 서버 안 보기 기록으로 남아 탭을 닫거나 다른 기기에서도 가리고,
// 다시 보기는 가림만 풀며(신고 처리 상태는 그대로), 댓글 수가 화면과 어긋나지 않는다.
test('#3135 신고한 댓글은 서버 안 보기 기록으로 남아 다른 탭·다른 기기에서도 가리고 다시 보기로 가림만 푼다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const SHARE_B = 'share' + 'B'.repeat(20), stamp = '2026-12-20T00:00:00.000Z', MOMENT = 'treeb-m1';
  const moment = { id: MOMENT, url: 'https://www.youtube.com/watch?v=' + VIDEO, title: 'first b', note: 'first b', emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: stamp, parentId: null };
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b', 'subject-c': 'tester_c' } });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  assert.equal((await server.repo.commit({ productId: 'lovetree', subjectId: 'subject-b', doc: { version: 1, prefs: {}, trees: [{ id: 'treeb', subject: 'x', title: 'tree b', createdAt: stamp, updatedAt: stamp, coverMomentId: MOMENT, moments: [moment] }] }, expectedRevision: 0, clientKey: 'hide-comment-treeb', requestHash: 'hide-comment-h-treeb' })).status, 'saved');
  await server.publish({ subjectId: 'subject-b', treeId: 'treeb', shareId: SHARE_B });
  const postComment = async (body, key) => {
    const res = await fetch(server.origin + '/api/community/shares/' + SHARE_B + '/moments/' + MOMENT + '/comments', { method: 'POST', headers: { cookie: 'lt5test=subject-b', 'content-type': 'application/json', 'idempotency-key': key }, body: JSON.stringify({ body }) });
    assert.equal(res.status, 201, '댓글 ' + body);
    return (await res.json()).comment.id;
  };
  const secretId = await postComment('secret-note', 'hide-comment-secret-1');
  await postComment('stay-note', 'hide-comment-stay-1');
  const asSubject = async (subject) => {
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce' });
    await ctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { asked: true }, tester_b: { asked: true } })); } catch {} });
    await ctx.addCookies([{ name: 'lt5test', value: subject, url: server.origin }]);
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(String(e)));
    const go = (path) => p.goto(server.origin + path, { waitUntil: 'load' });
    return { ctx, p, errors, go };
  };
  const openTalk = async (dev) => {
    await dev.go('/v51/tree?t=' + SHARE_B + '&m=' + MOMENT);
    await dev.p.waitForFunction(() => typeof Store === 'object' && !!Store.nick && typeof TreePage === 'object' && TreePage.tree && TreePage.tree.moments.some((m) => m.momentKey === 'treeb-m1'), null, { timeout: 20000 });
    await dev.p.locator('#seeTalk').click();
    await dev.p.waitForFunction(() => !document.getElementById('sidePanel')?.hidden && document.getElementById('sidePanel').innerText.includes('stay-note'), null, { timeout: 15000 });
  };
  const talkText = (dev) => dev.p.locator('#sidePanel').innerText();
  const countText = (dev) => dev.p.locator('#seeTalk').innerText();
  const hidesOf = (dev) => dev.p.evaluate(async () => (await (await fetch('/api/community/me/viewer-hides', { credentials: 'same-origin' })).json()).items || []);
  const a = await asSubject('subject-a');
  await openTalk(a);
  assert.ok((await talkText(a)).includes('secret-note'), '처음에는 신고 전 댓글이 보인다');
  assert.equal((await countText(a)).trim(), '댓글 2', '처음 댓글 수 2');
  const reportSpam = async (dev) => {
    await dev.p.locator('#sidePanel .talks li', { hasText: 'secret-note' }).locator('.sfDots').click();
    await dev.p.locator('#safe .sfRow').first().click();
    await dev.p.locator('#safe .sfWhy button', { hasText: '스팸' }).click();
    await dev.p.locator('#safe .sfGo').click();
    await dev.p.waitForFunction(() => !document.getElementById('sidePanel').innerText.includes('secret-note') && document.getElementById('toast').textContent.includes('취소되지 않아요'), null, { timeout: 15000 });
  };
  await reportSpam(a);
  const firstReport = server.communityRepo.inspect().reports[0];
  assert.equal(firstReport.status, 'open');
  assert.equal(firstReport.commentId, secretId);
  const firstHides = await hidesOf(a);
  const commentHide = firstHides.find((it) => it.kind === 'comment' && it.id === secretId);
  assert.ok(commentHide, '신고한 사람의 서버 안 보기 기록이 생긴다');
  assert.match(commentHide.title, /secret-note/, '안 보기 목록에 무엇을 가렸는지 짧게 보인다');
  assert.ok(commentHide.title.length <= 120, '가림 제목은 짧다');
  assert.equal((await countText(a)).trim(), '댓글 1', '신고한 사람 화면의 댓글 수가 줄어든다');
  // 다시 보기(토스트): 가림 기록만 풀고 신고는 남긴다.
  await a.p.locator('#toast button').click();
  await a.p.waitForFunction(() => document.getElementById('sidePanel').innerText.includes('secret-note'), null, { timeout: 15000 });
  assert.deepEqual((await hidesOf(a)).filter((it) => it.kind === 'comment'), [], '다시 보기는 안 보기 기록만 삭제한다');
  assert.equal(server.communityRepo.inspect().reports.find((r) => r.id === firstReport.id)?.status, 'open', '다시 보기는 신고 행 처리 상태를 바꾸지 않는다');
  assert.equal((await countText(a)).trim(), '댓글 2', '다시 보기 뒤 댓글 수가 돌아온다');
  // 다시 신고하고 탭을 닫았다 연 것처럼 새 탭·다른 기기에서 확인한다.
  await reportSpam(a);
  const reportsAfterSecond = server.communityRepo.inspect().reports;
  assert.ok(reportsAfterSecond.every((r) => r.status === 'open'), '신고 행은 open 그대로다');
  const tab = await a.ctx.newPage();
  const tabErrors = [];
  tab.on('pageerror', (e) => tabErrors.push(String(e)));
  const tabDev = { ctx: a.ctx, p: tab, errors: tabErrors, go: (path) => tab.goto(server.origin + path, { waitUntil: 'load' }) };
  await openTalk(tabDev);
  assert.equal((await talkText(tabDev)).includes('secret-note'), false, '탭을 닫았다 연 새 탭에서는 서버 기록으로 가려진다');
  assert.ok((await talkText(tabDev)).includes('stay-note'), '다른 댓글은 그대로 보인다');
  assert.equal((await countText(tabDev)).trim(), '댓글 1', '새 탭의 댓글 수도 화면과 맞다');
  await tab.close();
  const otherDevice = await asSubject('subject-a');
  await openTalk(otherDevice);
  assert.equal((await talkText(otherDevice)).includes('secret-note'), false, '다른 기기에서도 가려진다');
  assert.equal((await countText(otherDevice)).trim(), '댓글 1', '다른 기기의 댓글 수도 맞다');
  const otherPerson = await asSubject('subject-c');
  await openTalk(otherPerson);
  assert.ok((await talkText(otherPerson)).includes('secret-note'), '다른 사람에게는 그대로 보인다');
  assert.equal((await countText(otherPerson)).trim(), '댓글 2', '다른 사람의 댓글 수는 2');
  const author = await asSubject('subject-b');
  await openTalk(author);
  assert.ok((await talkText(author)).includes('secret-note'), '댓글을 쓴 사람에게는 그대로 보인다');
  // 안 보기 목록에서도 풀 수 있고 무엇을 가렸는지 보인다.
  await otherDevice.p.locator('#meGo').click();
  await otherDevice.p.locator('#rtMenuHides').click();
  await otherDevice.p.waitForFunction(() => document.getElementById('rightsDialog')?.dataset.view === 'hides' && document.querySelectorAll('#rightsDialog li[data-kind="comment"]').length === 1, null, { timeout: 10000 });
  const rowTitle = await otherDevice.p.locator('#rightsDialog li[data-kind="comment"] b').innerText();
  assert.match(rowTitle, /secret-note/, '안 보기 목록에 가린 댓글이 보인다');
  const rightsHit = await otherDevice.p.evaluate(auditHitOwners, { within: '#rightsDialog' });
  assert.deepEqual(rightsHit.small, [], '안 보기 창 누름 칸 44px ' + JSON.stringify(rightsHit.small));
  await otherDevice.p.locator('#rightsDialog li[data-kind="comment"] button').click();
  await otherDevice.p.waitForFunction(() => !document.querySelector('#rightsDialog li[data-kind="comment"]'), null, { timeout: 10000 });
  assert.deepEqual((await hidesOf(otherDevice)).filter((it) => it.kind === 'comment'), [], '안 보기 목록에서 풀면 서버 가림 기록이 삭제된다');
  assert.ok(server.communityRepo.inspect().reports.every((r) => r.status === 'open'), '목록에서 풀어도 신고 처리 상태는 그대로다');
  await openTalk(otherDevice);
  assert.ok((await talkText(otherDevice)).includes('secret-note'), '안 보기 목록에서 푼 뒤 댓글이 다시 보인다');
  assert.equal((await countText(otherDevice)).trim(), '댓글 2', '푼 뒤 댓글 수가 다시 맞는다');
  assert.deepEqual(a.errors.concat(tabErrors, otherDevice.errors, otherPerson.errors, author.errors), [], '화면 오류 0');
  await a.ctx.close(); await otherDevice.ctx.close(); await otherPerson.ctx.close(); await author.ctx.close();
});

// #3135: DB 제약이 아직 comment 를 받지 않는 서버에서도 신고는 성공하고, 지금처럼 이 탭에서만 가린다.
test('#3135 댓글 가림 제약이 옛 상태여도 신고는 성공하고 지금처럼 이 탭에서만 가린다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const SHARE_B = 'share' + 'B'.repeat(20), stamp = '2026-12-20T00:00:00.000Z', MOMENT = 'treeb-m1';
  const moment = { id: MOMENT, url: 'https://www.youtube.com/watch?v=' + VIDEO, title: 'first b', note: 'first b', emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: stamp, parentId: null };
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b' } });
  const originalUpsert = server.communityRepo.upsertViewerHide.bind(server.communityRepo);
  server.communityRepo.upsertViewerHide = async (input) => {
    if (input.kind === 'comment') {
      const error = new Error('lovetree_viewer_hides_kind_check');
      error.code = '23514';
      throw error;
    }
    return originalUpsert(input);
  };
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  assert.equal((await server.repo.commit({ productId: 'lovetree', subjectId: 'subject-b', doc: { version: 1, prefs: {}, trees: [{ id: 'treeb', subject: 'x', title: 'tree b', createdAt: stamp, updatedAt: stamp, coverMomentId: MOMENT, moments: [moment] }] }, expectedRevision: 0, clientKey: 'old-constraint-treeb', requestHash: 'old-constraint-h-treeb' })).status, 'saved');
  await server.publish({ subjectId: 'subject-b', treeId: 'treeb', shareId: SHARE_B });
  const res = await fetch(server.origin + '/api/community/shares/' + SHARE_B + '/moments/' + MOMENT + '/comments', { method: 'POST', headers: { cookie: 'lt5test=subject-b', 'content-type': 'application/json', 'idempotency-key': 'old-constraint-comment-1' }, body: JSON.stringify({ body: 'old-rule-note' }) });
  assert.equal(res.status, 201);
  const commentId = (await res.json()).comment.id;
  const a = await device(browser, server.origin, { width: 1366 });
  const openTalkPage = async (p) => {
    await p.goto(server.origin + '/v51/tree?t=' + SHARE_B + '&m=' + MOMENT, { waitUntil: 'load' });
    await p.waitForFunction(() => typeof Store === 'object' && !!Store.nick && typeof TreePage === 'object' && TreePage.tree, null, { timeout: 20000 });
    await p.locator('#seeTalk').click();
    await p.waitForFunction(() => {
      const side = document.getElementById('sidePanel');
      return side && !side.hidden && !!side.querySelector('.talks') && !side.innerText.includes('불러오는 중');
    }, null, { timeout: 15000 });
  };
  await openTalkPage(a.p);
  await a.p.waitForFunction(() => document.getElementById('sidePanel')?.innerText.includes('old-rule-note'), null, { timeout: 15000 });
  await a.p.locator('#sidePanel .talks li', { hasText: 'old-rule-note' }).locator('.sfDots').click();
  await a.p.locator('#safe .sfRow').first().click();
  await a.p.locator('#safe .sfWhy button', { hasText: '스팸' }).click();
  await a.p.locator('#safe .sfGo').click();
  await a.p.waitForFunction(() => !document.getElementById('sidePanel').innerText.includes('old-rule-note') && document.getElementById('toast').textContent.includes('취소되지 않아요'), null, { timeout: 15000 });
  assert.equal(server.communityRepo.inspect().reports.filter((r) => r.commentId === commentId && r.status === 'open').length, 1, '옛 제약에서도 신고는 성공한다');
  assert.equal((await a.p.evaluate(async () => (await (await fetch('/api/community/me/viewer-hides', { credentials: 'same-origin' })).json()).items || [])).some((it) => it.kind === 'comment'), false, '제약이 거절하면 서버 가림 기록은 없다');
  const local = await a.p.evaluate(() => JSON.parse(sessionStorage.getItem('lt51.safeComments') || '[]'));
  assert.ok(local.includes(commentId), '이 탭에서만 기억해 가린다');
  await openTalkPage(a.p);
  assert.equal((await a.p.locator('#sidePanel').innerText()).includes('old-rule-note'), false, '같은 탭에서는 새로 열어도 가려진다');
  const tab = await a.ctx.newPage();
  await openTalkPage(tab);
  assert.ok((await tab.locator('#sidePanel').innerText()).includes('old-rule-note'), '새 탭에서는 다시 보인다(이 탭에서만 가림)');
  await tab.close();
  assert.deepEqual(a.errors, [], '화면 오류 0');
  await a.ctx.close();
});
