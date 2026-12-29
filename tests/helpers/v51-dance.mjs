// 따라 하기(/v51/dance/) 화면 시험 파일들이 함께 쓰는 것. 바깥으로 나가는 요청은 모두 막는다.
import assert from 'node:assert/strict';
import { REQUIRE, SITE, startV5Server } from './v5-server-2840.mjs';
import { launchBrowser, skip } from './v5-server-2840-browser.mjs';

export const SLOW = !!process.env.GITHUB_ACTIONS;      // GitHub 의 컴퓨터에는 그림 장치가 없어 캐릭터 하나에 10초쯤 걸린다. 거기서는 휴대폰 폭에서 셋만 보고, 두 폭과 열둘은 그림 장치가 있는 컴퓨터에서 다 본다
export const opts = (timeout) => ({ skip: REQUIRE ? false : skip, timeout });
export const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 40000 });
export const start = async (t) => { const server = await startV5Server({ root: SITE }), browser = await launchBrowser(); t.after(async () => { await browser.close(); await server.close(); }); return { browser, origin: server.origin }; };
export async function visitor(browser, origin, { width = 1366, height = 820, before, youtube = false, mobile = width < 700 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, locale: 'ko-KR', isMobile: mobile, hasTouch: mobile }), out = [], got = [];
  await ctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); } catch { /* 시험 */ } }); if (before) await ctx.addInitScript(before);
  await ctx.route('**/*', (r) => { const u = new URL(r.request().url()); if (u.hostname === '127.0.0.1') { got.push(u.pathname); return r.continue(); } if (youtube && /(^|\.)(youtube(-nocookie)?|ytimg)\.com$/.test(u.hostname)) return r.fallback(); /* 유튜브 대역 */ out.push(u.href); return r.abort(); });
  const p = await ctx.newPage(), errors = []; p.on('pageerror', (e) => errors.push(String(e)));
  return { ctx, p, errors, out, got, open: async (q = '') => { await p.goto(origin + '/v51/dance/' + q, { waitUntil: 'load' }); } };
}
// 다시 여는 동안에는 아직 document.body 가 없을 수 있다(깨진 파일 안내에서 [다시 받기]를 누르면 새로고침한다). 그때도 predicate 가 던지지 않고 기다린다
export const ready = (p) => until(p, () => document.body?.classList.contains('on9') && !!window.dance?.M && !!dance.dolls[0] && dance.dolls[0].ready !== false);
export const moves = async (p) => { const a = await p.evaluate(() => dance.t); await until(p, (a) => dance.t !== a, a); };
export const still = async (p) => { const a = await p.evaluate(() => [dance.t, dance.raf]); await p.waitForTimeout(500); assert.deepEqual(await p.evaluate(() => [dance.t, dance.raf]), a); assert.equal(a[1], 0); };
export const settings = (p) => p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('lt72.dance.')).sort());
