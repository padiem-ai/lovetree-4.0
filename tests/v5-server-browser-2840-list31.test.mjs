// 재생목록 통째로 창(list31): 11판의 비공개 안내 상자(자물쇠 · 제목 한 줄 · 설명 두 줄)를
// 주소 칸과 방법 목록 사이에 넣고, 1366x900 · 390x844 · 360x640 에서 잘림·넘침 없이
// 주소 칸과 [가져오기]가 바로 보이는지 본다. 다른 언어에서는 새 글이 없으므로 상자를 숨긴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, device, langPage, LANGS5, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 list31 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 list31 화면 시험을 건너뜀'; }
const launchBrowser = () => launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
const LOCK = { title: 'pl_lockTitle', one: 'pl_lock1', two: 'pl_lock2' };
const HOW = ['pl_how1', 'pl_how2', 'pl_how4'];

const openAsk = async (p) => {
  await p.evaluate(() => document.getElementById('listGo').click());
  await p.locator('#playlistImport[open] #pliUrl').waitFor({ timeout: 15000 });
  await p.evaluate(() => document.fonts.ready);
};

const measure = (p) => p.evaluate(() => {
  const d = document.getElementById('playlistImport');
  const box = d.getBoundingClientRect();
  const rect = (e) => { const q = e.getBoundingClientRect(); return { top: q.top, bottom: q.bottom, left: q.left, right: q.right, width: q.width, height: q.height }; };
  const body = d.querySelector('.pliBody'), form = d.querySelector('.pliForm'), lock = d.querySelector('.mkLock'), how = d.querySelector('.mkHow');
  const url = d.querySelector('#pliUrl'), go = d.querySelector('.pliForm .pliPrimary');
  const svg = lock ? lock.querySelector('svg') : null;
  const bg = lock ? getComputedStyle(lock) : null;
  return {
    open: d.open, box: rect(d), body: rect(body), form: rect(form), lock: lock ? rect(lock) : null, how: rect(how), url: rect(url), go: rect(go),
    svg: svg ? rect(svg) : null,
    lockStyle: bg ? { display: bg.display, background: bg.backgroundColor, radius: bg.borderTopLeftRadius, color: bg.color } : null,
    lockParts: lock ? [...lock.querySelectorAll('b,span')].map((e) => ({ tag: e.tagName.toLowerCase(), text: e.textContent, size: getComputedStyle(e).fontSize, weight: getComputedStyle(e).fontWeight })) : [],
    howItems: how ? [...how.querySelectorAll('li')].map((li) => li.textContent) : [],
    bodyOver: { x: body.scrollWidth - body.clientWidth, y: body.scrollHeight - body.clientHeight },
    boxOver: { x: d.scrollWidth - d.clientWidth, y: d.scrollHeight - d.clientHeight },
    docOverX: document.documentElement.scrollWidth - innerWidth,
    text: d.innerText
  };
});

test('list31 비공개 안내 상자: 1366x900·390x844·360x640 에서 11판 자리·모양, 주소 칸과 [가져오기]가 바로 보이고 넘침·중복 없음', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const [w, h] of [[1366, 900], [390, 844], [360, 640]]) {
    const dev = await device(browser, server.origin, { width: w }), { p } = dev;
    await p.setViewportSize({ width: w, height: h });
    p.on('console', (m) => { if (m.type() === 'error') dev.errors.push('console ' + m.text()); });
    await dev.go('/v51/space');
    await p.waitForFunction(() => document.documentElement.classList.contains('up') && !!Store.nick && !document.getElementById('space').hidden, null, { timeout: 20000 });
    await openAsk(p);
    const want = await p.evaluate(({ LOCK, HOW }) => ({
      title: T(LOCK.title), lines: [T(LOCK.one), T(LOCK.two)], how: HOW.map((k) => T(k))
    }), { LOCK, HOW });
    const m = await measure(p);
    const at = w + 'x' + h + ': ';
    assert.equal(m.open, true, at + '창이 열렸다');
    assert.ok(m.lock, at + '비공개 안내 상자가 있다');
    // 11판과 같은 자리: 주소 칸(폼) 아래, 방법 목록 위
    assert.ok(m.form.bottom <= m.lock.top + 1, at + '상자는 주소 칸 아래 ' + JSON.stringify([m.form.bottom, m.lock.top]));
    assert.ok(m.lock.bottom <= m.how.top + 1, at + '상자는 방법 목록 위 ' + JSON.stringify([m.lock.bottom, m.how.top]));
    // 11판과 같은 모양: 자물쇠 그림 + 굵은 제목 한 줄 + 설명 두 줄
    assert.ok(m.svg && m.svg.width >= 29 && m.svg.height >= 29, at + '자물쇠 그림 30px ' + JSON.stringify(m.svg));
    assert.deepEqual(m.lockParts.map((x) => x.tag), ['b', 'span', 'span'], at + '제목 한 줄, 설명 두 줄');
    assert.deepEqual(m.lockParts.map((x) => x.text), [want.title, ...want.lines], at + '11판과 같은 뜻의 우리 글이 그대로');
    assert.ok(parseFloat(m.lockParts[0].size) >= 17 && Number(m.lockParts[0].weight) >= 800, at + '제목은 굵고 크게 ' + JSON.stringify(m.lockParts[0]));
    assert.ok(m.lockParts.slice(1).every((x) => parseFloat(x.size) >= 14 && parseFloat(x.size) < parseFloat(m.lockParts[0].size)), at + '설명은 본문 크기');
    assert.notEqual(m.lockStyle.background, 'rgba(0, 0, 0, 0)', at + '상자 바탕색이 비어 있지 않다');
    assert.equal(m.lockStyle.display, 'flex', at + '자물쇠와 글을 옆으로 놓는다');
    assert.equal(m.lockStyle.radius, '18px', at + '11판 모서리 둥글기');
    // 같은 말이 두 번 나오지 않는다: 비공개 설명은 상자에만, 방법 목록은 11판 기능 안내 3줄
    assert.deepEqual(m.howItems, want.how, at + '방법 목록 3줄(11판 안내 그대로)');
    assert.equal((m.text.match(/일부 공개/g) || []).length, 1, at + '비공개 안내는 한 번만');
    assert.equal(m.howItems.some((x) => /비공개|일부 공개/.test(x)), false, at + '방법 목록에 같은 말이 없다');
    assert.match(m.howItems[2], /한 번에 하나씩 가져와/, at + '11판과 같은 한 번에 하나씩 안내');
    // 넘침·잘림 없음
    assert.equal(m.docOverX <= 0, true, at + '문서 가로 넘침 ' + m.docOverX);
    assert.ok(m.boxOver.x <= 0, at + '창 가로 넘침 ' + JSON.stringify(m.boxOver));
    assert.ok(m.bodyOver.x <= 0, at + '본문 가로 넘침 ' + JSON.stringify(m.bodyOver));
    for (const [name, r] of [['lock', m.lock], ['form', m.form], ['how', m.how]]) {
      assert.ok(r.left >= m.box.left - 1 && r.right <= m.box.right + 1, at + name + ' 가로로 잘리지 않는다');
    }
    // 주소 칸과 [가져오기]가 스크롤 없이 바로 보인다
    assert.ok(m.url.top >= Math.max(0, m.box.top) - 1 && m.url.bottom <= Math.min(h, m.box.bottom) + 1, at + '주소 칸이 바로 보인다 ' + JSON.stringify(m.url));
    assert.ok(m.go.top >= Math.max(0, m.box.top) - 1 && m.go.bottom <= Math.min(h, m.box.bottom) + 1, at + '[가져오기]가 바로 보인다 ' + JSON.stringify(m.go));
    assert.ok(m.url.right <= m.box.right + 1 && m.go.left >= m.box.left - 1 && m.go.right <= m.box.right + 1, at + '주소 칸·[가져오기] 가로 자리');
    assert.equal(await p.locator('#playlistImport .pliForm .pliPrimary').isVisible(), true, at + '[가져오기] 보임');
    assert.equal(await p.locator('#playlistImport #pliUrl').isVisible(), true, at + '주소 칸 보임');
    assert.equal(m.box.top >= -1 && m.box.bottom <= h + 1, true, at + '창이 화면 밖으로 넘치지 않는다 ' + JSON.stringify(m.box));
    assert.ok(m.bodyOver.y <= 0, at + '본문이 세로로 넘치지 않는다 ' + JSON.stringify(m.bodyOver));
    assert.doesNotMatch(m.text, /pl_lock|pl_how|undefined|\bnull\b|NaN/, at + '빈 값·열쇠 글자 없음');
    assert.deepEqual(dev.errors, [], at + '콘솔 오류 0');
    await dev.ctx.close();
  }
});

test('list31 새 글은 한국어에만: 다른 다섯 언어에서는 빈 상자를 보여 주지 않고 상자를 숨긴다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const lang of LANGS5.filter((x) => x !== 'ko')) {
    const dev = await langPage(browser, server.origin, lang), { p } = dev;
    await dev.go('/v51/space');
    await p.waitForFunction(() => document.documentElement.classList.contains('up') && !!Store.nick && !document.getElementById('space').hidden, null, { timeout: 20000 });
    await openAsk(p);
    const m = await p.evaluate(() => ({
      lang: document.documentElement.lang,
      hasKey: ['pl_lockTitle', 'pl_lock1', 'pl_lock2'].map((k) => typeof LANG[k] === 'string' && !!LANG[k]),
      locks: document.querySelectorAll('#playlistImport .mkLock').length,
      box: (() => { const d = document.getElementById('playlistImport'); const r = d.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, height: r.height }; })(),
      how: [...document.querySelectorAll('#playlistImport .mkHow li')].map((li) => li.textContent),
      text: document.getElementById('playlistImport').innerText,
      over: document.getElementById('playlistImport').scrollWidth - document.getElementById('playlistImport').clientWidth
    }));
    assert.equal(lang === 'pt' ? m.lang : m.lang, lang === 'pt' ? 'pt-BR' : lang, lang + ': 화면 언어');
    assert.deepEqual(m.hasKey, [false, false, false], lang + ': 새 글은 이 언어 사전에 없다');
    assert.equal(m.locks, 0, lang + ': 비공개 안내 상자를 숨긴다');
    assert.equal(m.text.includes('비공개 목록은 가져올 수 없어'), false, lang + ': 한국어 상자 글이 새지 않는다');
    assert.equal(m.how.length, 3, lang + ': 방법 목록은 그대로');
    assert.ok(m.how.every((x) => x.trim().length > 0), lang + ': 빈 줄이 없다');
    assert.equal(m.box.height > 0, true, lang + ': 창이 비어 보이지 않는다');
    assert.ok(m.over <= 0, lang + ': 가로 넘침 없음');
    assert.deepEqual(dev.errors, [], lang + ': 오류 0');
    await dev.ctx.close();
  }
});

test('list31 한국어 사전에는 새 상자 글이 있고 중복되던 예전 방법 줄은 없다', () => {
  const ko = readFileSync(new URL('../public/v5/limone/lang/ko.js', import.meta.url), 'utf8');
  for (const k of ['pl_lockTitle', 'pl_lock1', 'pl_lock2']) assert.match(ko, new RegExp('"' + k + '"\\s*:\\s*"[^"]+"'), k);
  assert.doesNotMatch(ko, /"pl_how3"\s*:/, '상자와 겹치던 예전 셋째 방법 줄은 뺀다');
  assert.match(ko, /"pl_how4"\s*:/, '11판 셋째 방법 줄은 남긴다');
});
