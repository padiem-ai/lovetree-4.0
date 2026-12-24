// #3184 AI 창 시험(aihub · aihub-b)이 함께 쓰는 준비: 서버와 브라우저 켜기, 순간 담기와 공개하기, 창 열기, 나가는 요청 적기, 누름 칸과 대비 재기.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, VIDEO, launchV5BrowserWithYouTubeFake } from './v5-server-2840.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #3184 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #3184 시험을 건너뜀'; }
export const opts = (timeout = 90000) => ({ skip: REQUIRE ? false : skip, timeout });
export const HANDLES = { 'subject-a': 'tester_a', 'subject-b': 'tester_b', 'subject-c': 'tester_c' };
export const start = async (t, more = {}) => {
  const server = await startV5Server({ root: SITE, handles: { ...HANDLES }, ...more }), browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
};
export const share = (c) => 'share' + c.repeat(20);
export const IDS = [VIDEO, 'aihubVid001', 'aihubVid002', 'aihubVid003', 'aihubVid004', 'aihubVid005'];
// [한마디, 메모, 느낌 번호, 영상 번호, 영상 제목]
export const save = (p, name, rows) => p.evaluate(async ({ name, rows, IDS }) => { const s = crypto.randomUUID().slice(0, 8); return (await account.save({ name, skin: 'mind', moments: rows.map(([note, memo = '', feel = -1, v = 0, title = '영상'], i) => ({ momentKey: 'hub-' + s + '-' + i, id: IDS[v], start: 10 + i * 20, hit: 11 + i * 20, end: 18 + i * 20, whole: false, out: false, note, memo, shape: feel < 0 ? '' : glyphs[feel], vertical: false, videoTitle: title })) })).key; }, { name, rows, IDS });
export const up = async (dev, path) => { await dev.go(path); await dev.p.waitForFunction(() => document.documentElement.classList.contains('up') && !!globalThis.Limo51 && !!globalThis.Data51 && (!location.pathname.endsWith('/tree') || !!TreePage.tree), null, { timeout: 20000 }); };
export const publish = async (browser, server, as, name, rows, id) => {
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce' }), p = await ctx.newPage();
  await p.goto(server.origin + '/auth/login?next=%2Fv51%2F&as=' + as, { waitUntil: 'load' });
  await p.waitForFunction((n) => typeof Store === 'object' && Store.nick === n, HANDLES[as], { timeout: 20000 });
  const key = await save(p, name, rows); await ctx.close(); await server.publish({ subjectId: as, treeId: key, shareId: id, discoverable: true }); return key;
};
export const openHub = async (p, how = 'small') => { await p.evaluate((how) => Ask51.open(how), how); await p.locator('#askLog .hub').waitFor({ timeout: 8000 }); };
export const card = async (p, k) => { if (!await p.locator('.hub').count()) await p.locator('#askHome').click(); await p.locator('.hbCards [data-k=' + k + ']').click(); await settled(p); return last(p); };
export const last = (p) => p.locator('#askLog .akLocal').last();
export const settled = (p) => p.waitForFunction(() => { const r = [...document.querySelectorAll('#askLog .akLocal')].at(-1); return !!r && !r.querySelector('.hbWait') && !!r.querySelector('.lmSay'); }, null, { timeout: 12000 });
// 이 화면이 보낸 모든 요청의 주소와 본문
export const spy = (p) => { const sent = []; p.on('request', (r) => sent.push({ url: decodeURIComponent(r.url()), path: new URL(r.url()).pathname, method: r.method(), body: r.postData() || '' })); return sent; };
// 창 안의 누름 칸 44px · 넘침 · 글자 잘림
export const audit = async (p, tag) => { const bad = await p.evaluate(() => { const b = document.getElementById('askBox'), r = b.getBoundingClientRect(), out = []; if (r.left < -0.5 || r.right > innerWidth + 0.5 || r.top < -0.5 || r.bottom > innerHeight + 0.5) out.push('화면 밖'); if (document.documentElement.scrollWidth > innerWidth + 1) out.push('가로 넘침'); for (const e of b.querySelectorAll('button,a,textarea')) { if (!e.getClientRects().length) continue; const x = e.getBoundingClientRect(); if (x.width < 43.6 || x.height < 43.6) out.push('작음 ' + (e.ariaLabel || e.textContent)); if (x.left < r.left - 0.5 || x.right > r.right + 0.5) out.push('넘침 ' + e.textContent); if (e.scrollWidth > e.clientWidth + 1 && !e.matches('textarea')) out.push('글자 잘림 ' + e.textContent); } if (/undefined|\bnull\b|NaN|\{[a-z]\}|hb_|ak_/.test(b.innerText)) out.push('글자'); return out; }); assert.deepEqual(bad, [], p.viewportSize().width + ' ' + tag); };
// 두 밝기 일곱 친구에서 대비 4.5 가 안 되는 글
export const low = (p) => p.evaluate(() => { const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), rgb = (v) => { c.clearRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); const d = c.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; }, mix = (a, b) => a.slice(0, 3).map((v, i) => v * a[3] + b[i] * (1 - a[3])), lum = (v) => { const [r, g, b] = v.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }, out = [], root = document.documentElement, ids = Brand.ids, was = [root.dataset.theme, Brand.now];
      for (const theme of ['dark', 'light']) for (const id of ids) { root.dataset.theme = theme; Brand.fix(id); for (const e of document.querySelectorAll('#askBox *')) { if (!e.getClientRects().length || e.closest('svg') || ![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue; const up = []; for (let n = e; n && n.nodeType === 1; n = n.parentElement) { up.push(rgb(getComputedStyle(n).backgroundColor)); if (up.at(-1)[3] === 1) break; } const back = up.reverse().reduce((b, a) => mix(a, b), [0, 0, 0]), [a, b] = [lum(mix(rgb(getComputedStyle(e).color), back)), lum(back)].sort((x, y) => y - x), r = (a + 0.05) / (b + 0.05); if (r < 4.5) out.push([theme, id, e.className || e.tagName, e.textContent.slice(0, 12), r.toFixed(2)].join(' ')); } } root.dataset.theme = was[0] || 'dark'; Brand.fix(was[1]); return [...new Set(out)]; });
