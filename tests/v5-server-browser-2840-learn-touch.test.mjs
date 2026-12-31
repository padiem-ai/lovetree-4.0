// 눌러 보는 사용법(shapes · onair) 휴대폰 회귀: 안내가 짚은 곳을 실제로 누르면 그 요소나 그 안의 단추가 눌린다(#3376).
import test from 'node:test';
import assert from 'node:assert/strict';
import { opts } from './helpers/v51-vip.mjs';
import { launchBrowser, fresh } from './helpers/v51-learn-walk.mjs';

const PHONE = { width: 390, height: 844 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const stateOf = (p) => p.evaluate(() => {
  const find = (root) => {
    const d = root.querySelector && root.querySelector('#learn'); if (d) return d;
    for (const n of root.querySelectorAll ? root.querySelectorAll('*') : []) if (n.shadowRoot) { const x = find(n.shadowRoot); if (x) return x; }
    return null;
  };
  const b = find(document);
  if (!b) return { on: false };
  if (typeof Learn51 !== 'object') return { on: true, boot: true };
  const spot = b.querySelector('.lnSpot');
  return { on: true, id: Learn51.id, at: Learn51.at, ended: !!b.querySelector('.lnEnd'), spotOut: !spot || spot.classList.contains('out') };
}).catch(() => null);

const pressNext = (p) => p.evaluate(() => {
  const find = (root) => {
    const d = root.querySelector && root.querySelector('#learn'); if (d) return d;
    for (const n of root.querySelectorAll ? root.querySelectorAll('*') : []) if (n.shadowRoot) { const x = find(n.shadowRoot); if (x) return x; }
    return null;
  };
  const b = find(document);
  const n = b && b.querySelector('.lnBar button[aria-label="다음"]');
  if (n) { n.click(); return true; }
  return false;
});

const waitAt = async (p, at, timeout = 12000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const s = await stateOf(p);
    if (s && s.ended) return s;
    if (s && s.on && !s.boot && typeof s.at === 'number' && s.at >= at && !s.spotOut) return s;
    await sleep(60);
  }
  return null;
};

const measureAt = (p, at) => p.evaluate(async (at) => {
  const { vis } = await import('/v51/learn/reach.js');
  const find = (root) => {
    const d = root.querySelector && root.querySelector('#learn'); if (d) return d;
    for (const n of root.querySelectorAll ? root.querySelectorAll('*') : []) if (n.shadowRoot) { const x = find(n.shadowRoot); if (x) return x; }
    return null;
  };
  const b = find(document);
  const s = Learn51.rows[at];
  let e = null;
  try { e = typeof s?.q === 'function' ? s.q() : s?.q ? vis(s.q) : null; } catch { /* 없음 */ }
  const r = e ? e.getBoundingClientRect() : null;
  const R = (n) => { if (!n) return null; const q = n.getBoundingClientRect(); return { l: q.left, t: q.top, r: q.right, b: q.bottom, w: q.width, h: q.height }; };
  const box = R(b?.querySelector('.lnBar')), say = R(b?.querySelector('.lnSay'));
  const inside = (x, y, q) => !!q && x >= q.l && x <= q.r && y >= q.t && y <= q.b;
  const cross = (a, c) => !!a && !!c && Math.min(a.r, c.r) - Math.max(a.l, c.l) > 1 && Math.min(a.b, c.b) - Math.max(a.t, c.t) > 1;
  const deepHit = (x, y) => { let z = document.elementFromPoint(x, y); while (z && z.shadowRoot) { const q = z.shadowRoot.elementFromPoint(x, y); if (!q || q === z) break; z = q; } return z; };
  const cx = r ? r.left + r.width / 2 : 0, cy = r ? r.top + r.height / 2 : 0;
  const top = r && cx >= 0 && cx < innerWidth && cy >= 0 && cy < innerHeight ? deepHit(cx, cy) : null;
  let inTarget = false;
  if (top && e) for (let x = top; x; x = x.parentNode || (x.getRootNode && x.getRootNode().host)) if (x === e) { inTarget = true; break; }
  if (top && e && e.contains && e.contains(top)) inTarget = true;
  return {
    found: !!e, say: b?.querySelector('.lnSay b')?.textContent || '',
    tag: e ? e.tagName : '', text: e ? ((e.ariaLabel || e.textContent || '') + '').trim().replace(/\s+/g, ' ').slice(0, 40) : '',
    rect: r ? { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) } : null,
    center: r ? { x: Math.round(cx), y: Math.round(cy) } : null,
    whole: !!r && r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1,
    hitInTarget: inTarget, barCenter: inside(cx, cy, box), sayCenter: inside(cx, cy, say),
    barCross: cross(r && { l: r.left, t: r.top, r: r.right, b: r.bottom }, box),
    cine: document.getElementById('treePage')?.classList.contains('pkCine') || false,
  };
}, at);

async function walkTo(p, origin, id, last) {
  await p.goto(origin + '/v51/', { waitUntil: 'load' });
  await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  await p.evaluate(async () => { if (typeof Learn51 === 'undefined') await import('/v51/learn/learn.js'); if (Learn51.on) Learn51.close(); });
  await p.evaluate((id) => Learn51.start(id, 0, true), id);
  const out = {};
  let at = 0, guard = 0;
  while (guard++ < 80) {
    const s = await waitAt(p, at, 15000);
    assert.ok(s && !s.ended, id + ' ' + at + '번 걸음이 나타난다');
    at = s.at;
    if (at <= last) out[at] = await measureAt(p, at);
    if (at >= last) break;
    await pressNext(p);
    let moved = false;
    const t0 = Date.now();
    while (Date.now() - t0 < 15000) {
      const n = await stateOf(p);
      if (n && (n.ended || (n.on && typeof n.at === 'number' && n.at > at))) { moved = true; at = n.ended ? last : n.at; break; }
      await sleep(50);
    }
    assert.ok(moved, id + ' ' + at + '번 걸음 다음으로 넘어간다');
  }
  return out;
}

test('#3376 휴대폰 사용법: 셋 · 별밤 · 트리 배경 · 크게 단추와 레몬 친구들 방송 보기를 누를 수 있다', opts(55000), async (t) => {
  const browser = await launchBrowser(); t.after(() => browser.close());
  const a = await fresh({}, browser, PHONE);
  try {
    const shapes = await walkTo(a.p, a.origin, 'shapes', 5);
    for (const i of [2, 3, 4, 5]) {
      const m = shapes[i];
      assert.ok(m && m.found, 'shapes ' + i + ' 대상이 보인다');
      assert.equal(m.whole, true, 'shapes ' + i + ' 대상이 화면 안에 온전히 보인다: ' + JSON.stringify(m));
      assert.equal(m.hitInTarget, true, 'shapes ' + i + ' 가운데를 누르면 그 대상이 눌린다: ' + JSON.stringify(m));
      assert.equal(m.barCenter, false, 'shapes ' + i + ' 가운데를 조작 줄이 덮지 않는다: ' + JSON.stringify(m));
      assert.equal(m.sayCenter, false, 'shapes ' + i + ' 가운데를 말풍선이 덮지 않는다: ' + JSON.stringify(m));
    }
    assert.equal(shapes[2].cine, false, '둘 · 별밤은 트리 화면으로 돌아와 짚는다');
    assert.equal(shapes[3].text, '해', '셋 · 나무는 해 단추를 짚는다');
    assert.equal(shapes[5].cine, false, '크게 · 작게는 트리 화면에서 짚는다');
    assert.deepEqual(a.errors, []);
  } finally { await a.close(); }

  const b = await fresh({}, browser, PHONE);
  try {
    const onair = await walkTo(b.p, b.origin, 'onair', 6);
    const m = onair[6];
    assert.ok(m && m.found, 'onair 6 대상이 보인다');
    assert.ok(m.text.includes('방송 보기'), '레몬 친구들 방송 보기 단추를 짚는다: ' + JSON.stringify(m));
    assert.equal(m.whole, true, 'onair 6 대상이 화면 안에 온전히 보인다: ' + JSON.stringify(m));
    assert.equal(m.hitInTarget, true, 'onair 6 가운데를 누르면 그 단추가 눌린다: ' + JSON.stringify(m));
    assert.equal(m.barCenter, false, 'onair 6 가운데를 조작 줄이 덮지 않는다: ' + JSON.stringify(m));
    assert.equal(m.sayCenter, false, 'onair 6 가운데를 말풍선이 덮지 않는다: ' + JSON.stringify(m));
    assert.deepEqual(b.errors, []);
  } finally { await b.close(); }
});
