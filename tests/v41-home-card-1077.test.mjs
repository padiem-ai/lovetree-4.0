// #1077: 390 로그아웃 첫 화면의 떠다니는 예시 카드가 바닥 링크·새 소식 카드를 가리지 않는지 실제 움직임으로 잰다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { serve } from './helpers/screen-audit.mjs';
import { createTree, addMoment } from '../public/v41/domain.mjs';

const REQUIRE = process.env.LT_HOME_CARD_1077_REQUIRE === '1';
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = '화면 시험용 브라우저가 없어 건너뜀';
} catch { skip = '화면 시험용 브라우저가 없어 건너뜀'; }
if (REQUIRE && !existsSync(new URL('../dist/v41/home.html', import.meta.url))) skip = '빌드 결과가 없어 건너뜀';

const THUMB = (route) => route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64') });

// 카드 사각형(이미지 꾸밈 배율 제거)과 바닥 구역, 교차 면적을 한 문장으로 둔다(1018 판정과 같은 계산).
const SAMPLE = () => {
  const root = document.getElementById('orbit')?.shadowRoot;
  const all = root ? [...root.querySelectorAll('.card')] : [];
  // #1086: 숨은 단추의 위치 대신 실제 그림판의 원근 좌표와 투명도를 읽는다.
  const hook = window.__LT_ORBIT_TEST__, poses = hook.poses(), rasters = hook.rasterStats(), ribbon = document.getElementById('orbit').dataset.ltLayout === 'ribbon';
  const origin = root.querySelector('.app').getBoundingClientRect();
  const rectOf = c => {
    const i = all.indexOf(c), p = poses[i], s = rasters[i];
    if (!p) return null;
  if (ribbon) return { l: origin.left + p.box.l, t: origin.top + p.box.t, r: origin.left + p.box.r, b: origin.top + p.box.b };
  if (!s) return null;
    const xs = [], ys = [];
    for (const x of [-s.guardW/2, s.guardW/2]) for (const y of [-s.guardH/2, s.guardH/2]) {
      const u=x+p.fx, v=y+p.fy, q=1-(p.zx*u+p.zy*v)/1200;
      xs.push(origin.left+p.ox+(p.px+p.A*u+p.C*v)/q);
      ys.push(origin.top+p.oy+(p.py+p.B*u+p.D*v)/q);
    }
    return { l: Math.min(...xs), t: Math.min(...ys), r: Math.max(...xs), b: Math.max(...ys) };
  };
  const shell = parent.document, fr = frameElement?.getBoundingClientRect(), ox = fr?.left || 0, oy = fr?.top || 0;
  const zone = (el) => {
    if (!el) return null;
    const cs = parent.getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return null;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 ? { l: r.left - ox - 12, t: r.top - oy - 12, r: r.right - ox + 12, b: r.bottom - oy + 12 } : null;
  };
  const zones = [zone(shell.querySelector('.home-links')), zone(shell.getElementById('updates-card'))].filter(Boolean);
  const hit = (a, b) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
  const visible = all.filter((c) => { const cs = getComputedStyle(c); return cs.display !== 'none' && cs.visibility !== 'hidden' && !c.classList.contains('off'); });
  // 바닥 자리를 지나는 동안 투명해진 카드는 글자를 덮지 않는다 — '가리는 카드'만 교차로 센다.
  const opaque = visible.filter(c => { const i = all.indexOf(c), p = poses[i]; return p && !p.hidden && (ribbon || (rasters[i] && rasters[i].alpha > 0.05)); });
  let pairs = 0;
  for (const box of opaque.map(rectOf)) for (const z of zones) if (hit(box, z) > 1) pairs += 1;
  const first = opaque[0] ? rectOf(opaque[0]) : null;
  return { cards: all.length, visible: visible.length, opaque: opaque.length, zones: zones.length, pairs, firstCenter: first ? [Math.round((first.l + first.r) / 2), Math.round((first.t + first.b) / 2)] : null };
};

test('#1077 390 로그아웃 첫 화면의 떠다니는 카드는 새 소식 알림을 가리지 않는다', { skip: skip || undefined, timeout: 300000 }, async (t) => {
  if (skip) { t.skip(skip); return; }
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const theme of ['night', 'garden']) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 390, height: 844 }, reducedMotion: 'no-preference' });
      try {
        // #2174: 첫 방문 안내가 뜨는 방문에는 새 소식 카드를 띄우지 않는다 — 여기서는 다시 온 손님으로 열어 카드 자리를 잰다.
        await ctx.addInitScript((v) => { try { localStorage.setItem('lt41.theme', v); localStorage.setItem('lt41.homeFirstGuide.261213', '1'); } catch {} }, theme);
        await ctx.route('**://i.ytimg.com/**', THUMB);
        await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
        const page = await ctx.newPage();
        await page.goto(`${base}/v41/#home`, { waitUntil: 'load' });
        await page.waitForFunction(() => { const c = document.getElementById('updates-card'); return c && !c.hidden && c.getBoundingClientRect().width > 0; }, null, { timeout: 15000 });
        await page.waitForTimeout(1500);
        let frame = null;
        for (const f of page.frames()) {
          if (f === page.mainFrame()) continue;
          const ok = await f.evaluate(() => document.documentElement.getBoundingClientRect().width > 0 && !!document.getElementById('orbit')?.shadowRoot?.querySelector('.card')).catch(() => false);
          if (ok) { frame = f; break; }
        }
        assert.ok(frame, `${theme}: 첫 화면 프레임을 찾는다`);
        await frame.waitForFunction(() => { const r = document.getElementById('orbit')?.shadowRoot; return r && window.__LT_ORBIT_TEST__?.canvasReady() && [...r.querySelectorAll('.card')].some((c) => !c.classList.contains('off')); }, null, { timeout: 15000 });

        assert.equal(await page.locator('.home-links').isVisible(),false,theme+' 바닥 링크가 접힌다');
        // 빈손 통과 금지: 카드를 바닥 구역을 가장 많이 지나는 위상에 놓아 경로 자체가 겹치는지 확인한다.
        const crossed = await frame.evaluate(() => {
          const root = document.getElementById('orbit').shadowRoot;
          const all = [...root.querySelectorAll('.card')];
          const zones = [parent.document.querySelector('.home-links'), parent.document.getElementById('updates-card')].map((el) => {
            if (!el?.getClientRects().length) return null; const r = el.getBoundingClientRect(); const fr = frameElement.getBoundingClientRect();
            return { l: r.left - fr.left - 12, t: r.top - fr.top - 12, r: r.right - fr.left + 12, b: r.bottom - fr.top + 12 };
          }).filter(Boolean);
          const hit = (a, b) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
          let max = 0;
          // #1086: 공전은 WAAPI가 아니라 rAF에서 위치를 직접 쓴다 — 실제 그리기 경로로 48위상을 훑는다.
          if (window.__LT_ORBIT_TEST__) {
            for (let k = 0; k < 48; k++) {
              window.__LT_ORBIT_TEST__.seek(k / 48);
              for (const c of all) {
                const el = c.querySelector('.surface img') || c.querySelector('.surface') || c;
                const r = el.getBoundingClientRect(); let scale = 1; const t = getComputedStyle(el).transform;
                if (t && t !== 'none') { const m = t.match(/^matrix\(([^)]+)\)/); if (m) { const v = m[1].split(',').map(Number); scale = Math.hypot(v[0], v[1]) || 1; } }
                const cx = r.left + r.width / 2, cy = r.top + r.height / 2, w = r.width / scale, h = r.height / scale;
                const box = { l: cx - w / 2, t: cy - h / 2, r: cx + w / 2, b: cy + h / 2 };
                max = Math.max(max, zones.reduce((n, z) => n + hit(box, z), 0));
              }
            }
            window.__LT_ORBIT_TEST__.restore();
          }
          return Math.round(max);
        });
        assert.equal(crossed, 0, `${theme}: 리본 경로는 바닥 자리를 지나지 않는다(최대 교차 ${crossed}px²)`);

        // 위상은 위에서 restore()로 되돌렸다. 가드가 클래스를 반영하고 글꼴·그림이 실제로
        // 그려진 다음부터 샘플을 모은다(첫 프레임에 카드가 아직 안 보이던 흔들림, #1191).
        await page.evaluate(() => document.fonts.ready);
        await frame.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

        const samples = [];
        for (let i = 0; i < 7; i += 1) { samples.push(await frame.evaluate(SAMPLE)); if (i < 6) await page.waitForTimeout(500); }
        const total = samples.reduce((n, s) => n + s.pairs, 0);
        const moved = samples[0].firstCenter && samples[6].firstCenter && Math.hypot(samples[0].firstCenter[0] - samples[6].firstCenter[0], samples[0].firstCenter[1] - samples[6].firstCenter[1]) > 3;
        console.log('#1077', theme, JSON.stringify({ crossed, total, samples: samples.map((s) => ({ pairs: s.pairs, visible: s.visible, zones: s.zones })), moved }));
        assert.ok(samples.every((s) => s.zones === 1 && s.visible === 8 && s.opaque > 0), `${theme}: 새 소식 카드가 보이는 자리에서 리본 8장을 유지하고 잰다: ${JSON.stringify(samples[0])}`);
        assert.ok(moved, `${theme}: 3초 동안 카드가 움직인다`);
        assert.equal(total, 0, `${theme}: 3초×0.5초 간격 보이는 카드×바닥 자리 교차 ${total}쌍`);
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); server.close(); }
});
// #1826: 짧은 화면(844×390·740×360)에서 새 소식 카드가 가운데 기록 카드를 가리던 문제.
// 궤도 기록은 캔버스에 그려져 DOM으로는 재지 못하므로, 카드를 숨기고 카드 자리를 찍어
// 그 칸의 최빈 배경색과 크게 다른 픽셀 수를 센다(= 카드 아래 가려진 내용 px). 0이어야 한다.
const CARD_SIZES = [[390, 844], [844, 390], [740, 360], [1440, 900]];
const CARD_THEMES = ['night', 'garden'];
function cardFixtureTree() {
  const at = (i) => `2026-11-${String(i + 1).padStart(2, '0')}T00:00:00.000Z`;
  const input = (i) => ({ subject: '시험', title: `시험 순간 ${i + 1}`, date: `2026-11-${String(i + 1).padStart(2, '0')}`, emotion: '설렘', note: '화면 확인용 가짜 기록', url: '' });
  let tree = createTree(input(0), at(0));
  for (let i = 1; i < 3; i++) tree = addMoment(tree, input(i), tree.moments[0].id, at(i));
  return tree;
}
const COUNT_FN = async (b64) => {
  const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
  const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
  const g = cv.getContext('2d'); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, cv.width, cv.height).data;
  const q = new Map();
  for (let i = 0; i < d.length; i += 4) { const k = (d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4); q.set(k, (q.get(k) || 0) + 1); }
  const mode = [...q.entries()].sort((a, b) => b[1] - a[1])[0][0].split(',').map(v => (+v << 4) + 8);
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (Math.max(Math.abs(d[i] - mode[0]), Math.abs(d[i + 1] - mode[1]), Math.abs(d[i + 2] - mode[2])) > 40) n++;
  return n;
};
async function stubApi(ctx) {
  await ctx.route('**/api/**', (r) => {
    const body = new URL(r.request().url()).pathname === '/api/workspace'
      ? { revision: 1, state: { version: 1, trees: [cardFixtureTree()], prefs: { displayName: '시험 계정' } }, subject: 'visual-audit-fake', writeSubjectBound: true, savedAt: '2026-11-20T00:00:00.000Z' }
      : { ok: true, items: [] };
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
}
async function coveredPx(page, ctx) {
  const rect = await page.evaluate(() => { const c = document.getElementById('updates-card').getBoundingClientRect(); return { x: Math.floor(c.left), y: Math.floor(c.top), w: Math.ceil(c.width), h: Math.ceil(c.height), top: c.top, bottom: c.bottom, left: c.left, right: c.right }; });
  await page.evaluate(() => { document.getElementById('updates-card').style.visibility = 'hidden'; });
  await page.waitForTimeout(150);
  const buf = await page.screenshot({ clip: { x: rect.x, y: rect.y, width: rect.w, height: rect.h } });
  await page.evaluate(() => { document.getElementById('updates-card').style.visibility = ''; });
  const hp = await ctx.newPage();
  try {
    await hp.goto('about:blank');
    return { rect, px: await hp.evaluate(COUNT_FN, buf.toString('base64')) };
  } finally { await hp.close(); }
}

test('#1826 새 소식 카드는 네 크기·두 테마의 첫 화면에서 기록 위에 겹치지 않는다', { skip: skip || undefined, timeout: 400000 }, async (t) => {
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const theme of CARD_THEMES) for (const [w, h] of CARD_SIZES) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
      try {
        await ctx.addInitScript((th) => { try { localStorage.clear(); localStorage.setItem('lt41.theme', th); /* #2255: 다시 온 손님으로 열어 첫 방문 안내의 카드 숨김 없이 잰다 */ localStorage.setItem('lt41.homeFirstGuide.261213', '1'); } catch {} }, theme);
        await ctx.route('**://i.ytimg.com/**', THUMB);
      await stubApi(ctx);
        const page = await ctx.newPage();
        await page.goto(`${base}/v41/?account=1#home`, { waitUntil: 'load' });
        await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
        await page.waitForFunction(() => { const c = document.getElementById('updates-card'); return c && !c.hidden && c.getBoundingClientRect().width > 0; }, null, { timeout: 15000 });
        await page.waitForTimeout(1500);
        const { rect, px } = await coveredPx(page, ctx);
        const label = `${theme} ${w}×${h}`;
        assert.ok(rect.left >= 0 && rect.top >= 0 && rect.right <= w && rect.bottom <= h, `${label}: 카드가 화면 밖으로 나가지 않는다 (${JSON.stringify(rect)})`);
        assert.equal(px, 0, `${label}: 카드 아래 가려진 기록 ${px}px`);
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); server.close(); }
});

test('#1826 새 소식 카드의 닫기(×)·보기 단추는 키보드로 누르고, 닫은 뒤 같은 날 다시 뜨지 않는다', { skip: skip || undefined, timeout: 300000 }, async () => {
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const open = async (viewport) => {
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    await ctx.addInitScript(() => { try { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); sessionStorage.setItem('seeded', '1'); } /* #2255: 다시 온 손님으로 열어 첫 방문 안내의 카드 숨김 없이 잰다 */ localStorage.setItem('lt41.homeFirstGuide.261213', '1'); } catch {} });
    await ctx.route('**://i.ytimg.com/**', THUMB);
    await stubApi(ctx);
    const page = await ctx.newPage();
    await page.goto(`${base}/v41/?account=1#home`, { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
    await page.waitForFunction(() => { const c = document.getElementById('updates-card'); return c && !c.hidden; }, null, { timeout: 15000 });
    return { ctx, page };
  };
  try {
    // 높이 500 이하 가로(844×390): 알림 카드 틀은 띄우지 않고 보기 단추만 남는다(결정 대표 확인). × 는 이 화면에서 숨긴다.
    const short = await open({ width: 844, height: 390 });
    try {
      const page = short.page;
      const dismiss = page.locator('#updates-dismiss');
      const view = page.locator('#updates-view');
      assert.equal(await dismiss.evaluate(el => getComputedStyle(el).display), 'none', '844×390 에서 × 는 숨김');
      assert.ok(parseFloat(await view.evaluate(el => getComputedStyle(el).fontSize)) >= 12, '보기 글자 12px 이상');
      // 보기: 키보드 Enter로 눌리면 click 이 한 번 일어난다.
      await page.evaluate(() => { window.__viewClicks = 0; document.getElementById('updates-view').addEventListener('click', () => { window.__viewClicks++; }); });
      await view.focus();
      await page.keyboard.press('Enter');
      await page.waitForTimeout(300);
      assert.equal(await page.evaluate(() => window.__viewClicks), 1, '보기 단추는 Enter로 눌린다');
    } finally { await short.ctx.close(); }
    // 카드가 보이는 화면(1440×900, 높이 500 초과): × 는 44×44 이상이고 Enter로 닫히며, 닫은 뒤 같은 날 다시 뜨지 않는다.
    const tall = await open({ width: 1440, height: 900 });
    try {
      const page = tall.page;
      const dismiss = page.locator('#updates-dismiss');
      assert.equal(await dismiss.getAttribute('aria-label'), '새 소식 알림 닫기', '× 단추에 읽기 이름');
      const dBox = await dismiss.boundingBox();
      assert.ok(dBox.width >= 44 && dBox.height >= 44, `× 누름 영역 44×44 이상 (${dBox.width}×${dBox.height})`);
      // ×: 키보드 Enter로 닫힌다.
      await dismiss.focus();
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.getElementById('updates-card').hidden === true, null, { timeout: 5000 });
      // 같은 날 다시 열어도 다시 뜨지 않는다.
      await page.reload({ waitUntil: 'load' });
      await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
      await page.waitForTimeout(1500);
      assert.equal(await page.evaluate(() => document.getElementById('updates-card').hidden), true, '닫은 뒤 같은 날 다시 뜨지 않는다');
    } finally { await tall.ctx.close(); }
    // #3075: 390(844) 첫 화면 새 소식 배너 — 보기·닫기 단추 높이 44px 이상.
    const narrow = await open({ width: 390, height: 844 });
    try {
      const page = narrow.page;
      const v = await page.locator('#updates-view').boundingBox();
      const d = await page.locator('#updates-dismiss').boundingBox();
      assert.ok(v && v.height >= 44, '390 새 소식 보기 단추 높이 44px 이상 (' + v?.height + ')');
      assert.ok(v && v.width >= 44, '390 새 소식 보기 단추 너비 44px 이상 (' + v?.width + ')');
      assert.ok(d && d.height >= 44 && d.width >= 44, '390 새 소식 닫기 단추 44×44 이상 (' + d?.width + '×' + d?.height + ')');
    } finally { await narrow.ctx.close(); }
  } finally { await browser.close(); server.close(); }
});
