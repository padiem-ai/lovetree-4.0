// 눌러 보는 사용법(learn/lessons.js)의 모든 단원을 [다음]으로 넘기며 걸음마다 점검하는 도움 함수.
//   시험 계정(tester_a)과 가짜 자료만 쓴다. 다가가기 · 이해하기 · 따라 하기 화면 파일은 건드리지 않는다.
import { startV5Server, SITE } from './v5-server-2840.mjs';
import { launchBrowser } from './v5-server-2840-browser.mjs';
import { fakePlayer } from './v51-vip.mjs';
import { listData, mockLists } from './v51-lists.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function fresh(t, browser, { width = 1366, height = 900, server: more = {}, seed = true, lists = false } = {}) {
  const server = await startV5Server({ root: SITE, ...more });
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', locale: 'ko-KR', isMobile: width < 700, hasTouch: width < 700 });
  await ctx.addInitScript(fakePlayer, { respectCue: false });
  if (lists) await mockLists(ctx, lists === true ? listData({ trees: 20 }) : lists);
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('lt72.lang', 'ko');
      localStorage.setItem('lt72.how.all', '1');
      localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { asked: true }, tester_b: { asked: true } }));
      sessionStorage.setItem('lt72.how.all', '1');
    } catch { /* 막힌 저장 */ }
  });
  const p = await ctx.newPage(), errors = [], net = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  p.on('response', (r) => { if (r.status() >= 400) net.push(r.status() + ' ' + r.url().replace(server.origin, '')); });
  await p.goto(server.origin + '/auth/login?next=%2Fv51%2F', { waitUntil: 'load' });
  await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  if (seed === true) await seedOwn(p);
  else if (typeof seed === 'function') await seed({ server, ctx, p, origin: server.origin });
  return { server, ctx, p, errors, net, origin: server.origin, close: async () => { await ctx.close(); await server.close(); } };
}

// 시험 계정의 가짜 내 트리 둘: 화면의 빈 곳을 채우고 내 트리 · 성적표 · 이야기책 단원이 실제 화면을 짚게 한다
export async function seedOwn(p) {
  await p.evaluate(async () => {
    const vid = (n) => 'fakeLearn' + String(n).padStart(2, '0');
    const m = (n, note, title, people) => ({ momentKey: 'learn-seed-' + n, id: vid(n), start: 1, hit: 3, end: 9, whole: false, out: false, note, memo: 'learn memo ' + n, shape: ['하트', '별', '멋짐'][n % 3], vertical: false, videoTitle: title, ...(people ? { people } : {}) });
    // 시험 자료: 첫 트리와 둘째 트리 사람마다 3순간(뮤비 고르기 창) · 느낌은 하트·별·멋짐
    await account.save({ name: '러브트리 연습', skin: 'mind', moments: [m(0, '카리나 직캠', '카리나 직캠', ['카리나']), m(1, '무대 위에서', '카리나 무대', ['카리나']), m(2, '이 순간', '카리나 직캠', ['카리나'])] });
    await account.save({ name: '두 번째 트리', skin: 'love', moments: [m(3, '웃는 얼굴', '장원영 무대', ['장원영']), m(4, '또 보고 싶다', '장원영 직캠', ['장원영']), m(5, '마지막 무대', '장원영 무대', ['장원영'])] });
    await Store.load();
  });
}

// 그림자(shadow) 안까지 #learn 상자를 찾는다(#arcade · #door 등)
const BOX_FN = `(() => {
  const find = (root) => {
    const d = root.querySelector && root.querySelector('#learn'); if (d) return d;
    for (const n of root.querySelectorAll ? root.querySelectorAll('*') : []) if (n.shadowRoot) { const x = find(n.shadowRoot); if (x) return x; }
    return null;
  };
  return find(document);
})()`;

const findBox = () => {
  const find = (root) => {
    const d = root.querySelector && root.querySelector('#learn'); if (d) return d;
    for (const n of root.querySelectorAll ? root.querySelectorAll('*') : []) if (n.shadowRoot) { const x = find(n.shadowRoot); if (x) return x; }
    return null;
  };
  return find(document);
};
const stateOf = (p) => p.evaluate(() => {
  const find = (root) => {
    const d = root.querySelector && root.querySelector('#learn'); if (d) return d;
    for (const n of root.querySelectorAll ? root.querySelectorAll('*') : []) if (n.shadowRoot) { const x = find(n.shadowRoot); if (x) return x; }
    return null;
  };
  const b = find(document);
  if (!b) return { on: false };
  if (typeof Learn51 !== 'object') return { on: true, boot: true };
  const spot = b.querySelector('.lnSpot'), say = b.querySelector('.lnSay'), bar = b.querySelector('.lnBar');
  return {
    on: true, id: Learn51.id, at: Learn51.at, total: Learn51.rows.length,
    ended: !!b.querySelector('.lnEnd'), card: !!document.getElementById('lnCover'),
    spotOut: !spot || spot.classList.contains('out'),
    say: say?.querySelector('b')?.textContent || '', bar: !!bar,
  };
}).catch(() => null);

const measure = (p, i) => p.evaluate(async (i) => {
  const { vis } = await import('/v51/learn/reach.js');
  const find = (root) => {
    const d = root.querySelector && root.querySelector('#learn'); if (d) return d;
    for (const n of root.querySelectorAll ? root.querySelectorAll('*') : []) if (n.shadowRoot) { const x = find(n.shadowRoot); if (x) return x; }
    return null;
  };
  const b = find(document);
  if (!b) return { found: false, err: 'no #learn box' };
  const spot = b.querySelector('.lnSpot'), bar = b.querySelector('.lnBar'), say = b.querySelector('.lnSay');
  const s = Learn51.rows[i], q = s?.q;
  let e = null, err = '';
  try { e = typeof q === 'function' ? q() : q ? vis(q) : null; } catch (x) { err = String(x); }
  const R = (n) => { const r = n.getBoundingClientRect(), cs = getComputedStyle(n); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height, shown: cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0 }; };
  const cross = (a, c) => Math.min(a.r, c.r) - Math.max(a.l, c.l) > 1 && Math.min(a.b, c.b) - Math.max(a.t, c.t) > 1;
  const inside = (x, y, r) => x >= r.l && x <= r.r && y >= r.t && y <= r.b;
  const r = e ? e.getBoundingClientRect() : null, T = r ? { l: r.left, t: r.top, r: r.right, b: r.bottom } : null;
  const B = R(bar), S = R(say), SP = R(spot);
  const cx = r ? r.left + Math.min(r.width / 2, 170) : 0, cy = r ? r.top + Math.min(r.height / 2, 90) : 0;
  const whole = !!r && r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
  const seen = !!r && r.width > 4 && r.height > 4 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
  return {
    found: !!e, err, elem: e ? (e.id ? '#' + e.id : e.tagName.toLowerCase() + '.' + String(e.className || '').split(/\s+/).filter(Boolean).slice(0, 2).join('.')) : '',
    rect: r ? { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) } : null,
    seen, whole,
    barCover: T && B.shown ? cross(T, B) : false, sayCover: T && S.shown ? cross(T, S) : false,
    barCenter: T && B.shown ? inside(cx, cy, B) : false, sayCenter: T && S.shown ? inside(cx, cy, S) : false,
    bar: B.shown ? { l: Math.round(B.l), t: Math.round(B.t), r: Math.round(B.r), b: Math.round(B.b) } : null,
    sayBox: S.shown ? { l: Math.round(S.l), t: Math.round(S.t), r: Math.round(S.r), b: Math.round(S.b) } : null,
    spot: { l: Math.round(SP.l), t: Math.round(SP.t), r: Math.round(SP.r), b: Math.round(SP.b) },
    w: innerWidth, h: innerHeight, vscroll: Math.round(scrollY || 0),
    cardText: document.querySelector('#lnCover')?.innerText.replace(/\s+/g, ' ').slice(0, 80) || '',
    sayText: say?.querySelector('b')?.textContent || '',
  };
}, i).catch((x) => ({ error: String(x) }));

const pressNext = (p) => p.evaluate(`(() => {
  const b = ${BOX_FN};
  const n = b && b.querySelector('.lnBar button[aria-label="다음"]');
  if (n) { n.click(); return true; } return false;
})()`);

// 단원 하나를 0번 걸음부터 [다음]으로 끝까지 넘긴다. 걸음이 없어 건너뛴 것은 at 이 건너뛴 것으로 적는다.
export async function walkLesson(p, id, { limit = 400000, origin = '' } = {}) {
  const t0 = Date.now(), out = [];
  if (origin) await p.goto(origin + '/v51/', { waitUntil: 'load' }).catch(() => {});
  await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && document.documentElement.classList.contains('up'), null, { timeout: 20000 }).catch(() => {});
  await p.evaluate(async () => { if (typeof Learn51 === 'undefined') await import('/v51/learn/learn.js'); if (Learn51.on) Learn51.close(); });
  const meta = await p.evaluate(async (id) => {
    if (typeof Learn51 === 'undefined') await import('/v51/learn/learn.js');
    const rows = Learn51.LESSONS[id].steps();
    return rows.map((s, i) => ({ i, card: !!s.card, go: s.go || '', q: typeof s.q === 'string' ? s.q : typeof s.q === 'function' ? 'fn:' + String(s.q).replace(/\s+/g, ' ').slice(0, 90) : '', wait: s.wait ?? null, tap: !!s.tap, type: typeof s.type === 'string' ? s.type : '', say: typeof s.say === 'string' ? s.say : 'fn' }));
  }, id);
  await p.evaluate((id) => Learn51.start(id, 0, true), id);
  let i = 0, guard = 0;
  while (i < meta.length && guard++ < 1000 && Date.now() - t0 < limit) {
    const start = Date.now();
    let ready = false, skipped = false, ended = false, st = null;
    while (Date.now() - start < 45000) {
      st = await stateOf(p);
      if (st && st.ended) { ended = true; break; }
      if (st && st.on && !st.boot && typeof st.at === 'number') {
        if (st.at > i) { skipped = true; break; }
        if (st.at === i) {
          if (meta[i].card ? st.card : !st.spotOut) { ready = true; break; }
        }
      }
      await sleep(50);
    }
    if (ended) break;
    if (skipped && st && st.at > i) {
      const to = Math.min(st.at, meta.length);
      for (let k = i; k < to; k += 1) out.push({ ...meta[k], status: 'skipped', waited: Date.now() - start, jumpedTo: st.at, lesson: id });
      i = to;
      continue;
    }
    if (!ready) { out.push({ ...meta[i], status: st?.on ? 'timeout' : 'closed', waited: Date.now() - start, st, lesson: id }); break; }
    // 적어 보이기(type)는 글자가 다 들어갈 때까지 기다린다. 빨리 [다음]을 누르면 적기가 멈춘다
    if (meta[i].type && !meta[i].card) {
      const tEnd = Date.now() + Math.min(9000, meta[i].type.length * 80 + 1800);
      while (Date.now() < tEnd) {
        const ok = await p.evaluate(`(() => {
          const b = ${BOX_FN}; if (!b) return false;
          const cur = b.querySelector('.lnSpot'); const node = globalThis.Learn51?.rows?.length ? null : null;
          const q = globalThis.Learn51.rows[Learn51.at]?.q; if (typeof q !== 'function' && typeof q === 'string') {
            const el = document.querySelector(q); return !!el && el.value === Learn51.rows[Learn51.at].type;
          }
          return false;
        })()`).catch(() => false);
        if (ok) break;
        await sleep(80);
      }
      await sleep(50);
    }
    const m = meta[i].card ? await p.evaluate(() => ({ found: !!document.querySelector('#lnCover'), cardText: document.querySelector('#lnCover')?.innerText.replace(/\s+/g, ' ').slice(0, 100) || '', seen: !!document.querySelector('#lnCover'), whole: !!document.querySelector('#lnCover') })).catch(() => ({})) : await measure(p, i);
    out.push({ ...meta[i], status: 'ready', waited: Date.now() - start, ...m, lesson: id });
    await pressNext(p);
    let moved = false;
    const m0 = Date.now();
    while (Date.now() - m0 < 35000) {
      st = await stateOf(p);
      if (st && st.ended) { moved = true; break; }
      if (st && st.on && typeof st.at === 'number' && st.at !== i) { moved = true; break; }
      if (st && !st.on) { moved = true; break; }
      await sleep(50);
    }
    if (!moved) { out.push({ ...meta[i], status: 'stuck', waited: Date.now() - m0, lesson: id }); break; }
    // [다음]을 누른 뒤 안내가 두 걸음 넘게 뛰어넘으면(휴대폰의 '보는 순서'처럼 쉴 틈 없이 지나가는 걸음) 그 사이 걸음도 건너뛴 것으로 센다
    if (st && st.on && typeof st.at === 'number' && st.at > i) {
      const to = Math.min(st.at, meta.length);
      for (let k = i + 1; k < to; k += 1) out.push({ ...meta[k], status: 'skipped', waited: 0, jumpedTo: st.at, lesson: id });
      i = to;
    }
    else if (st && st.on && typeof st.at === 'number' && st.at < i) i = st.at;
    else i += 1;
  }
  const end = await stateOf(p);
  if (!end?.ended) for (let n = 0; n < 40 && !(await stateOf(p))?.ended; n += 1) await sleep(100);
  return { id, meta, steps: out, ended: !!(await stateOf(p))?.ended, ms: Date.now() - t0 };
}

export { launchBrowser };
