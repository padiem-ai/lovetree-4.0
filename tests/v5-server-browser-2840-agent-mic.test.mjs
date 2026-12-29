// #3376 디자인 11판: 에이전트 들판의 [말로 시키기]. 가짜 말 인식으로 받아 적기·다시 눌러 멈추기·거절·말 없음·없는 브라우저·https 아님·화면 이동·오류 0 을 1366 과 390 에서 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { opts, start, visitor, until } from './helpers/v51-vip.mjs';

const ready = (p) => until(p, () => /\d/.test(document.querySelector('.crate small')?.textContent || ''));
const FAKE = () => {
  window.__sr = []; window.__srStops = 0; window.__srAborts = 0;
  class Fake {
    constructor() { this.lang = ''; this.interimResults = false; this.maxAlternatives = 1; this.started = false; window.__sr.push(this); }
    start() { this.started = true; }
    stop() { this.started = false; window.__srStops++; const me = this; setTimeout(() => { if (me.onend) me.onend({}); }, 0); }
    abort() { this.started = false; window.__srAborts++; const me = this; setTimeout(() => { if (me.onend) me.onend({}); }, 0); }
  }
  window.SpeechRecognition = Fake;
};
const open = async (p, origin) => { await p.goto(origin + '/v51/agent/?who=heart&mode=light', { waitUntil: 'load' }); await ready(p); };
const results = (p, segs) => p.evaluate((segs) => { window.__sr.at(-1).onresult({ results: segs.map((s) => [{ transcript: s }]) }); }, segs);
const err = (p, code) => p.evaluate((code) => { window.__sr.at(-1).onerror({ error: code }); }, code);
const end = (p) => p.evaluate(() => { window.__sr.at(-1).onend({}); });
const fetched = (p) => p.locator('.vd').first().waitFor().then(() => until(p, () => document.body.classList.contains('fin') && document.querySelectorAll('#act .vd').length > 0));
const geo = (p) => p.evaluate(() => {
  const m = document.getElementById('mic'), i = document.getElementById('i'), r = m.getBoundingClientRect(), ri = i.getBoundingClientRect(), s = getComputedStyle(m);
  return { on: !m.hidden && m.getClientRects().length > 0, label: m.getAttribute('aria-label'), pressed: m.getAttribute('aria-pressed'), w: Math.round(r.width), h: Math.round(r.height), round: s.borderTopLeftRadius, gap: Math.round(ri.left - r.right), before: r.right <= ri.left, line: Math.abs((ri.top + ri.bottom) / 2 - (r.top + r.bottom) / 2) < 2, bg: s.backgroundColor, left: Math.round(r.left), right: Math.round(innerWidth - r.right), wide: document.documentElement.scrollWidth > innerWidth };
});

test('#3376 말로 시키기: 11판과 같은 자리·모양, 받아 적은 글만 넣고 저절로 시킨다. 다시 누르면 멈추고, 거절·말 없음·화면 이동에도 쓰던 글이 남으며 오류가 없다', opts(180000), async (t) => {
  const { browser, origin } = await start(t);
  for (const width of [1366, 390]) {
    const { ctx, p, errors } = await visitor(browser, origin, { as: 'subject-a', width }), tag = width + ': ', reqs = [], writes = [];
    await ctx.addInitScript(FAKE);
    p.on('request', (r) => { const u = new URL(r.url()); if (r.method() !== 'GET') writes.push(r.method() + ' ' + u.pathname); if (!/^127\.0\.0\.1$/.test(u.hostname) || /\/api\//.test(u.pathname)) reqs.push(u.pathname); });
    // ① 자리·모양과 받아 적기 → 저절로 시키기
    await open(p, origin);
    const g0 = await geo(p);
    assert.deepEqual([g0.on, g0.label, g0.pressed, g0.w, g0.h, g0.round, g0.before, g0.line, g0.gap, g0.wide], [true, '말로 시키기', 'false', 52, 52, '50%', true, true, 8, false], tag + '글 쓰는 칸 앞 52px 노란 원');
    assert.equal(g0.bg, 'rgb(255, 224, 77)', tag + '누르기 전 노랑');
    await p.locator('#mic').click(); await until(p, () => window.__sr.length === 1);
    assert.deepEqual(await p.evaluate(() => { const r = window.__sr[0]; return { lang: r.lang, interim: r.interimResults, max: r.maxAlternatives, started: r.started }; }), { lang: 'ko-KR', interim: true, max: 1, started: true }, tag + '누를 때만 듣고 말 인식 언어는 지금 화면 말');
    assert.deepEqual(await p.evaluate(() => { const m = document.getElementById('mic'), s = getComputedStyle(m); return { pressed: m.getAttribute('aria-pressed'), bg: s.backgroundColor, hint: document.getElementById('hint').textContent }; }), { pressed: 'true', bg: 'rgb(255, 90, 95)', hint: '듣고 있어요' }, tag + '누르는 중 빨강과 안내');
    reqs.length = 0;
    await results(p, ['에이티즈']); assert.equal(await p.locator('#i').inputValue(), '에이티즈', tag + '받아 적은 동안 칸에 보인다');
    await results(p, ['에이티즈 산 직캠']); assert.equal(await p.locator('#i').inputValue(), '에이티즈 산 직캠', tag + '받아 적은 글이 칸에 들어간다');
    await p.waitForTimeout(120); assert.deepEqual(reqs, [], tag + '듣는 동안 소리를 서버로 보내지 않는다');
    await end(p); assert.equal(await p.locator('#mic').getAttribute('aria-pressed'), 'false', tag + '끝나면 누름 표시가 풀린다');
    await fetched(p); assert.equal(await p.locator('#i').inputValue(), '', tag + '받아 적은 뒤 저절로 시킨다'); assert.deepEqual(writes, [], tag + '서버에 쓰지 않는다');
    // ② 다시 눌러 멈추기: 받아 적은 것이 없으면 쓰던 글이 남는다
    await open(p, origin); await p.locator('#i').fill('쓰던 글'); await p.locator('#mic').click(); await until(p, () => window.__sr.length === 1);
    await p.locator('#mic').click(); await until(p, () => document.getElementById('mic').getAttribute('aria-pressed') === 'false');
    assert.deepEqual(await p.evaluate(() => ({ stops: window.__srStops, val: document.getElementById('i').value, started: window.__sr[0].started })), { stops: 1, val: '쓰던 글', started: false }, tag + '다시 누르면 멈추고 쓰던 글 유지');
    // ③ 거절
    await open(p, origin); await p.locator('#i').fill('쓰던 글'); await p.locator('#mic').click(); await until(p, () => window.__sr.length === 1);
    await err(p, 'not-allowed'); await end(p);
    assert.deepEqual(await p.evaluate(() => ({ pressed: document.getElementById('mic').getAttribute('aria-pressed'), val: document.getElementById('i').value, hint: document.getElementById('hint').textContent })), { pressed: 'false', val: '쓰던 글', hint: '마이크를 쓸 수 있게 허락해 주세요. 글로 적어도 돼요' }, tag + '거절해도 멈추고 글이 남는다');
    // ④ 말 없음
    await open(p, origin); await p.locator('#i').fill('쓰던 글'); await p.locator('#mic').click(); await until(p, () => window.__sr.length === 1);
    await err(p, 'no-speech'); await end(p);
    assert.deepEqual(await p.evaluate(() => ({ pressed: document.getElementById('mic').getAttribute('aria-pressed'), val: document.getElementById('i').value, hint: document.getElementById('hint').textContent })), { pressed: 'false', val: '쓰던 글', hint: '못 들었어요. 한 번 더 말해 주세요' }, tag + '말이 없어도 멈추고 글이 남는다');
    // ⑤ 듣는 중에 화면 옮기기: 멈추고 저절로 시키지 않는다
    await open(p, origin); await p.locator('#i').evaluate((el) => { el.value = '쓰던 글'; }); await p.locator('#mic').click(); await until(p, () => window.__sr.length === 1);
    await results(p, ['에이티즈 산 직캠']); await p.evaluate(() => dispatchEvent(new Event('pagehide')));
    await until(p, () => document.getElementById('mic').getAttribute('aria-pressed') === 'false');
    assert.deepEqual(await p.evaluate(() => ({ val: document.getElementById('i').value, on: document.body.classList.contains('on'), job: document.getElementById('job').textContent })), { val: '에이티즈 산 직캠', on: false, job: '' }, tag + '화면을 옮길 때 듣던 것을 시키지 않는다');
    await open(p, origin); await p.locator('#mic').click(); await until(p, () => window.__sr.length === 1);
    await p.locator('#back').click(); await p.waitForURL('**/v51/play**'); await p.waitForTimeout(200);
    assert.equal(await p.locator('#mic').count(), 0);
    assert.deepEqual(errors, [], tag + '브라우저 오류 0'); await ctx.close();
  }
  // ⑥ 말 인식이 없는 브라우저: 단추를 숨긴다
  { const { ctx, p, errors } = await visitor(browser, origin, { width: 1366 }); await ctx.addInitScript(() => { for (const k of ['SpeechRecognition', 'webkitSpeechRecognition']) try { Object.defineProperty(window, k, { value: undefined, configurable: true }); } catch {} });
    await open(p, origin); assert.deepEqual(await p.evaluate(() => ({ hidden: document.getElementById('mic').hidden, seen: document.getElementById('mic').getClientRects().length, input: !!document.getElementById('i').getClientRects().length })), { hidden: true, seen: 0, input: true }, '말 인식 없는 브라우저'); assert.deepEqual(errors, []); await ctx.close(); }
  // ⑦ https 가 아닌 곳: 단추를 숨긴다
  { const { ctx, p, errors } = await visitor(browser, origin, { width: 1366 }); await ctx.addInitScript(() => { try { Object.defineProperty(window, 'isSecureContext', { value: false, configurable: true }); } catch {} });
    await open(p, origin); assert.equal(await p.evaluate(() => ({ secure: window.isSecureContext, hidden: document.getElementById('mic').hidden, seen: document.getElementById('mic').getClientRects().length }) ).then((x) => x.hidden && !x.seen), true, 'https 아닌 곳'); assert.deepEqual(errors, []); await ctx.close(); }
  // ⑧ 말 인식의 언어는 지금 화면의 말을 따른다
  { const { ctx, p, errors } = await visitor(browser, origin, { as: 'subject-a', width: 1366 }); await ctx.addInitScript(FAKE); await open(p, origin); await p.evaluate(() => { document.documentElement.lang = 'en'; }); await p.locator('#mic').click(); await until(p, () => window.__sr.length === 1); assert.equal(await p.evaluate(() => window.__sr[0].lang), 'en-US', '영어 화면'); assert.deepEqual(errors, []); await ctx.close(); }
});

test('#3376 말로 시키기: 대화 나무 화면(로지) — 44px 단추가 글 쓰는 칸 앞에 있고, 받아 적기·다시 눌러 멈추기·거절·말 없음·화면 이동에 오류가 없으며 쓰던 글이 남는다', opts(150000), async (t) => {
  const { browser, origin } = await start(t);
  const openTree = async (p) => { await p.goto(origin + '/v51/agent/tree/?who=heart&mode=light', { waitUntil: 'load' }); await until(p, () => { const m = document.getElementById('mic'); return !!m && m.getClientRects().length > 0 && !!document.getElementById('f'); }); };
  for (const width of [1366, 390]) {
    const { ctx, p, errors } = await visitor(browser, origin, { as: 'subject-a', width }), tag = width + ': ';
    await ctx.addInitScript(FAKE);
    await openTree(p);
    const g = await p.evaluate(() => { const m = document.getElementById('mic'), i = document.getElementById('i'), r = m.getBoundingClientRect(), ri = i.getBoundingClientRect(), s = getComputedStyle(m); return { label: m.getAttribute('aria-label'), pressed: m.getAttribute('aria-pressed'), w: Math.round(r.width), h: Math.round(r.height), round: s.borderTopLeftRadius, before: r.right <= ri.left + .5, line: Math.abs((ri.top + ri.bottom) / 2 - (r.top + r.bottom) / 2) < 2, bg: s.backgroundColor, wide: document.documentElement.scrollWidth > innerWidth }; });
    assert.deepEqual([g.label, g.pressed, g.w, g.h, g.round, g.before, g.line, g.wide], ['말로 시키기', 'false', 44, 44, '50%', true, true, false], tag + '글 쓰는 칸 앞 44px 둥근 단추');
    await p.locator('#mic').click(); await until(p, () => window.__sr.length === 1);
    assert.deepEqual(await p.evaluate(() => { const r = window.__sr[0], m = document.getElementById('mic'); return { lang: r.lang, interim: r.interimResults, started: r.started, pressed: m.getAttribute('aria-pressed'), bg: getComputedStyle(m).backgroundColor }; }), { lang: 'ko-KR', interim: true, started: true, pressed: 'true', bg: 'rgb(207, 70, 48)' }, tag + '누르는 중 표시와 말 인식 언어');
    assert.notEqual(g.bg, 'rgb(207, 70, 48)', tag + '누르기 전과 누르는 중 색이 다르다');
    await results(p, ['고양이']); assert.equal(await p.locator('#i').inputValue(), '고양이', tag + '받아 적은 동안 칸에 보인다');
    await results(p, ['고양이 좋아']); assert.equal(await p.locator('#i').inputValue(), '고양이 좋아', tag + '받아 적은 글이 칸에 들어간다');
    await end(p); await until(p, () => [...document.querySelectorAll('#log .b.me')].some((b) => b.textContent === '고양이 좋아'));
    assert.deepEqual(await p.evaluate(() => ({ pressed: document.getElementById('mic').getAttribute('aria-pressed'), val: document.getElementById('i').value })), { pressed: 'false', val: '' }, tag + '받아 적은 뒤 저절로 시킨다');
    // 거절·말 없음·다시 눌러 멈추기: 쓰던 글이 사라지지 않는다
    for (const [kind, code] of [['stop', ''], ['not-allowed', 'not-allowed'], ['no-speech', 'no-speech']]) {
      await openTree(p); const said0 = await p.locator('#log .b.me').count(); await p.locator('#i').fill('쓰던 글'); await p.locator('#mic').click(); await until(p, () => window.__sr.length === 1);
      if (kind === 'stop') { await p.locator('#mic').click(); } else { await err(p, code); await end(p); }
      await until(p, () => document.getElementById('mic').getAttribute('aria-pressed') === 'false');
      assert.deepEqual(await p.evaluate(() => ({ val: document.getElementById('i').value, said: document.querySelectorAll('#log .b.me').length })), { val: '쓰던 글', said: said0 }, tag + kind + ' 뒤에도 쓰던 글');
    }
    // 듣는 중에 화면 옮기기
    await openTree(p); await p.locator('#i').fill('쓰던 글'); await p.locator('#mic').click(); await until(p, () => window.__sr.length === 1);
    await p.locator('#back').click(); await p.waitForURL('**/v51/agent/'); await p.waitForTimeout(200);
    assert.deepEqual(errors, [], tag + '브라우저 오류 0'); await ctx.close();
  }
  // 기능 없는 브라우저·https 아님: 대화 나무 단추도 숨긴다
  { const { ctx, p, errors } = await visitor(browser, origin, { width: 1366 }); await ctx.addInitScript(() => { for (const k of ['SpeechRecognition', 'webkitSpeechRecognition']) try { Object.defineProperty(window, k, { value: undefined, configurable: true }); } catch {} });
    await p.goto(origin + '/v51/agent/tree/?who=heart&mode=light', { waitUntil: 'load' }); await until(p, () => !!document.getElementById('mic')); assert.equal(await p.evaluate(() => document.getElementById('mic').hidden && document.getElementById('mic').getClientRects().length === 0), true, '말 인식 없는 브라우저(나무)'); assert.deepEqual(errors, []); await ctx.close(); }
  { const { ctx, p, errors } = await visitor(browser, origin, { width: 1366 }); await ctx.addInitScript(() => { try { Object.defineProperty(window, 'isSecureContext', { value: false, configurable: true }); } catch {} });
    await p.goto(origin + '/v51/agent/tree/?who=heart&mode=light', { waitUntil: 'load' }); await until(p, () => !!document.getElementById('mic')); assert.equal(await p.evaluate(() => document.getElementById('mic').hidden && document.getElementById('mic').getClientRects().length === 0), true, 'https 아닌 곳(나무)'); assert.deepEqual(errors, []); await ctx.close(); }
  // 영어 화면 언어
  { const { ctx, p, errors } = await visitor(browser, origin, { as: 'subject-a', width: 1366 }); await ctx.addInitScript(FAKE); await openTree(p); await p.evaluate(() => { document.documentElement.lang = 'en'; }); await p.locator('#mic').click(); await until(p, () => window.__sr.length === 1); assert.equal(await p.evaluate(() => window.__sr[0].lang), 'en-US', '영어 화면(나무)'); assert.deepEqual(errors, []); await ctx.close(); }
});
