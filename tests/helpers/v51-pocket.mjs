// 휴대폰 트리 화면(디자인 11판) 시험이 함께 쓰는 도움 함수
import assert from 'node:assert/strict';
import { VIDEO, startV5Server, SITE, REQUIRE, device } from './v5-server-2840.mjs';
import { skip, launchBrowser } from './v5-server-2840-browser.mjs';
export const POCKET_MOMENTS = (n, { tall = false, k = 'pocket' } = {}) => Array.from({ length: n }, (_, i) => ({
  momentKey: k + '-' + String(i + 1).padStart(5, '0'), id: VIDEO, start: 2 + i % 5, hit: 3 + i % 5, end: 50, whole: false, out: false,
  note: '순간 ' + (i + 1), memo: i === 0 ? '여기서 처음 빠졌다' : '', shape: ['하트', '별', '물방울', '멋짐', '귀여움', ''][i % 6], vertical: tall, videoTitle: '영상 ' + (i + 1)
}));
export const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 15000 });
export const pocketSave = (p, ms, skin = 'mind', name = '휴대폰 트리') => p.evaluate(async ([ms, skin, name]) => (await account.save({ name, skin, moments: ms })).key, [ms, skin, name]);
export const pocketOpen = async (dev, key) => {
  await dev.go('/v51/tree?t=' + encodeURIComponent(key));
  await until(dev.p, () => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up') && !!document.querySelector('#pkBar')?.getClientRects().length);
};
// 이야기: [보기]를 누르고 카드가 자리에 앉을 때까지
export const settled = (p) => until(p, () => { const c = document.querySelector('.pcCard'), s = document.getElementById('pkCine'); if (!c || s.hidden || s.classList.contains('fly') || !TreePage.playing || !c.classList.contains('lit')) return false; const r = c.getBoundingClientRect(), k = [r.left, r.top, r.width, r.height].join(); const same = window.__card === k; window.__card = k; return same; });
export const pocketPlay = async (p) => { await p.locator('#pkBar [data-k=go]').click(); await settled(p); };
export const rects = (p, qs) => p.evaluate((qs) => Object.fromEntries(qs.map((q) => { const e = document.querySelector(q); if (!e || !e.checkVisibility({ visibilityProperty: true })) return [q, null]; const r = e.getBoundingClientRect(); return [q, [r.left, r.top, r.width, r.height].map((v) => Math.round(v))]; })), qs);
// 보이는 재생기: 크기, 화면 안인가, 위에 얹힌 것(가장자리 안쪽 5×5 점). 그림자 안까지 본다.
export const films = (p) => p.evaluate(() => {
  const all = [], walk = (r) => { for (const e of r.querySelectorAll('*')) { if (e.tagName === 'IFRAME') all.push(e); if (e.shadowRoot) walk(e.shadowRoot); } }; walk(document);
  const deep = (x, y) => { let n = document.elementFromPoint(x, y); while (n?.shadowRoot) { const i = n.shadowRoot.elementFromPoint(x, y); if (!i || i === n) break; n = i; } return n; };
  return all.filter((f) => f.checkVisibility({ visibilityProperty: true }) && f.getBoundingClientRect().right > 0 && f.getBoundingClientRect().width > 1).map((f) => {
    const r = f.getBoundingClientRect(), over = new Set();
    for (let i = 0; i < 5; i += 1) for (let j = 0; j < 5; j += 1) { const n = deep(r.left + 8 + (r.width - 16) * i / 4, r.top + 8 + (r.height - 16) * j / 4); if (n !== f) over.add(n ? n.id || String(n.className) || n.tagName : '화면 밖'); }
    return { w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, in: r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, over: [...over] };
  });
});
// 재생이 이어지는지: 지금 도는 재생기에 표를 달아 두고, 뒤에 같은 틀인지 · 시각이 뒤로 가지 않았는지 · 새로 부른 적이 없는지 본다
export const markFilm = (p) => p.evaluate(() => { const live = window.__yt.players.filter((x) => !x.destroyed && x.state === 1); window.__film = { at: live[0], n: live.length, made: window.__yt.players.length, loads: window.__yt.loads.length, t: TreePage.time }; return live.length; });
export const sameFilm = (p) => p.evaluate(() => { const f = window.__film, live = window.__yt.players.filter((x) => !x.destroyed && x.state === 1); const out = { same: live.length === 1 && live[0] === f.at, back: TreePage.time < f.t - .05, loads: window.__yt.loads.length - f.loads, playing: TreePage.playing }; f.t = TreePage.time; return out; });
export const KEPT = { same: true, back: false, loads: 0, playing: true };
export const opts = (timeout) => ({ skip: REQUIRE ? false : skip, timeout });
export const start = async (t) => { const server = await startV5Server({ root: SITE }), browser = await launchBrowser(); t.after(async () => { await browser.close(); await server.close(); }); return { server, browser }; };
export const phone = async (browser, server, [width, height] = [390, 844], as) => { const dev = await device(browser, server.origin, { width: 390, ...(as ? { as } : {}) }); await dev.p.setViewportSize({ width, height }); return dev; };
export const bar = (p) => p.locator('#pkBar button').evaluateAll((l) => l.filter((e) => e.getClientRects().length).map((e) => e.dataset.k));
export const near = (a, b, d, say) => { assert.ok(a && a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= d), say + ' ' + JSON.stringify(a) + ' ≠ ' + JSON.stringify(b)); };
export const one = async (p, say) => { const l = await films(p); assert.equal(l.length, 1, say + ': 보이는 재생기는 하나 ' + JSON.stringify(l)); const f = l[0]; assert.ok(f.w >= 199.5 && f.h >= 199.5, say + ': 200×200 이상 ' + JSON.stringify(f)); assert.deepEqual([f.in, f.over], [true, []], say + ': 화면 안에 있고 위에 아무것도 없다'); return f; };
