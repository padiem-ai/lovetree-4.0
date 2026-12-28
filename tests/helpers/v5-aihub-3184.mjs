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
// 심은 순간만 세는 시험: 러브트리 친구들의 트리와 에이전트의 상자를 비운다(늘 있는 자료라 흔한 말이 거기에도 걸린다). 그 둘은 ask11 시험이 본다
export const onlySeeded = async (p) => { await p.route('**/v51/crew/trees.json*', (r) => r.fulfill({ json: { crew: [], skins: [], trees: [] } })); await p.route('**/v51/agent/box/text.json*', (r) => r.fulfill({ json: { v: 'x', size: 1024, count: [0, 0, 0], who: [], title: [], seat: [], day: [], kind: [], tall: '', group: '' } })); };
export const openHub = async (p, how = 'small') => { await p.evaluate((how) => Ask51.open(how), how); await p.locator('#askLog .hub').waitFor({ timeout: 8000 }); };
// 마지막 답. 답은 찾는 줄(.crLine.on)이 멎고 보내기 단추가 돌아왔을 때 다 온 것이다.
export const last = (p) => p.locator('#askLog .akTurn.assistant').last();
export const settled = (p, n = 0) => p.waitForFunction((n) => { const l = [...document.querySelectorAll('#askLog .akTurn.assistant')]; return l.length > n && !document.querySelector('#askLog .crLine.on') && !document.querySelector('#askLog .akDots'); }, n, { timeout: 12000 });
export const home = async (p) => { if (!await p.locator('#askLog .hub').count()) await p.locator('#askHome').click(); await p.locator('#askLog .hub').waitFor(); };
export const card = async (p, k) => { await home(p); await p.locator('.hbCards [data-k=' + k + ']').click(); await settled(p); return last(p); };
export const ask = async (p, text) => { const n = await p.locator('#askLog .akTurn.assistant').count(); await p.locator('#askInput').fill(text); await p.locator('#askInput').press('Enter'); await settled(p, n); return last(p); };
// 답에 나온 줄: [위의 글, 아래의 글]
export const rows = (t) => t.locator('.akCards button:not(.akMore)').evaluateAll((l) => l.map((b) => [b.querySelector('b').textContent, b.querySelector('small').textContent]));
export const more = async (t) => { if (await t.locator('.akMore').count()) await t.locator('.akMore').click(); };
// 이 화면이 보낸 모든 요청의 주소와 본문
export const spy = (p) => { const sent = []; p.on('request', (r) => sent.push({ url: decodeURIComponent(r.url()), path: new URL(r.url()).pathname, method: r.method(), body: r.postData() || '' })); return sent; };
// 창 안의 누름 칸 44px(보이는 크기가 작으면 넓힌 칸 ::after 로 잰다) · 넘침 · 화면 밖
export const audit = async (p, tag, box = '#askBox') => { const bad = await p.evaluate((box) => { const b = document.querySelector(box), r = b.getBoundingClientRect(), out = []; if (r.left < -0.5 || r.right > innerWidth + 0.5 || r.top < -0.5 || r.bottom > innerHeight + 0.5) out.push('화면 밖'); if (document.documentElement.scrollWidth > innerWidth + 1) out.push('가로 넘침'); for (const e of b.querySelectorAll('button,a,textarea,input')) { if (!e.getClientRects().length) continue; const x = e.getBoundingClientRect(), a = getComputedStyle(e, '::after'), wide = a.content !== 'none' && a.position === 'absolute', w = Math.max(x.width, wide ? parseFloat(a.width) || 0 : 0), h = Math.max(x.height, wide ? parseFloat(a.height) || 0 : 0); if (w < 43.6 || h < 43.6 && !e.matches('textarea')) out.push('작음 ' + (e.ariaLabel || e.textContent) + ' ' + w.toFixed(0) + '×' + h.toFixed(0)); if (!e.closest('.gtStrip') && (x.left < r.left - 0.5 || x.right > r.right + 0.5)) out.push('넘침 ' + e.textContent); } for (const e of b.querySelectorAll('.akLog,.rcBody')) if (e.scrollWidth > e.clientWidth + 1) out.push('안쪽 가로 넘침'); if (/undefined|\bnull\b|NaN|\{[a-z]\}|hb_|ak_|al_|gt_|mk_/.test(b.innerText)) out.push('글자'); return out; }, box); assert.deepEqual(bad, [], p.viewportSize().width + ' ' + tag); };
// 두 밝기 일곱 친구에서 대비 4.5 가 안 되는 글
export const low = (p) => p.evaluate(() => { const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), rgb = (v) => { c.clearRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); const d = c.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; }, mix = (a, b) => a.slice(0, 3).map((v, i) => v * a[3] + b[i] * (1 - a[3])), lum = (v) => { const [r, g, b] = v.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }, see = (v, e) => { let o = 1; for (let n = e; n && n.id !== 'askBox'; n = n.parentElement) o *= Number(getComputedStyle(n).opacity); return [v[0], v[1], v[2], v[3] * o]; }, out = [], root = document.documentElement, ids = Brand.ids, was = [root.dataset.theme, Brand.now];
      for (const theme of ['dark', 'light']) for (const id of ids) { root.dataset.theme = theme; Brand.fix(id); for (const e of document.querySelectorAll('#askBox *')) { if (!e.getClientRects().length || e.closest('svg') || ![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue; const up = []; for (let n = e; n && n.nodeType === 1; n = n.parentElement) { up.push(rgb(getComputedStyle(n).backgroundColor)); if (up.at(-1)[3] === 1) break; } const back = up.reverse().reduce((b, a) => mix(a, b), [0, 0, 0]), [a, b] = [lum(mix(see(rgb(getComputedStyle(e).color), e), back)), lum(back)].sort((x, y) => y - x), r = (a + 0.05) / (b + 0.05); if (r < 4.5) out.push([theme, id, e.className || e.tagName, e.textContent.slice(0, 12), r.toFixed(2)].join(' ')); } } root.dataset.theme = was[0] || 'dark'; Brand.fix(was[1]); return [...new Set(out)]; });
