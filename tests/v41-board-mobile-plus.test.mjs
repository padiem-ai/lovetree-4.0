import { closeAll, closeServer } from './helpers/close-all.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './helpers/screen-audit.mjs';
import { createTree, addMoment } from '../src/domain.js';

// #1919 2: 보드 — 추가 단추(휴대폰은 떠 있는 ＋ #mobile-add, 넓은 화면은 머리줄 ＋ 순간 추가)가 내용 끝 자리의 카드 단추를 가리지 않는다.
// #1488 설계대로 내용 끝에서만 ＋ 를 비킨다. 판 스크롤 칸은 화면 끝까지 가고 ＋ 자리는 칸 안쪽 끝 여백이라, 맨 아래까지 내리면 마지막 카드 단추가 ＋ 위에 놓인다(여백을 되돌리면 실패).
const REQUIRE = process.env.LT_BOARD_PLUS_REQUIRE === '1';
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  const { existsSync } = await import('node:fs');
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 보드 ＋ 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 보드 ＋ 시험을 건너뜀'; }
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="1280"><rect width="720" height="1280" fill="#897d94"/></svg>';

function makeTree(n) {
  const input = i => ({ subject: '모아둔 순간', title: '세로 영상 시험 ' + String(i + 1).padStart(2, '0') + ' — 기록 화면', note: '', emotion: '설렘', date: '2026-11-' + String(i % 28 + 1).padStart(2, '0'), url: 'https://www.youtube.com/shorts/' + String(10000000000 + i) });
  const time = i => new Date(Date.UTC(2026, 10, 1, 0, i)).toISOString();
  let t = createTree(input(0), time(0));
  for (let i = 1; i < n; i++) t = addMoment(t, input(i), t.moments[0].id, time(i));
  t.id = 'plus-fixture-' + n;
  t.moments = t.moments.map((m, i) => ({ ...m, id: 'fixture-' + i, parentId: i ? 'fixture-0' : null, mediaMetadata: { source: 'youtube', vertical: true }, keywords: [] }));
  t.edges = t.moments.slice(1).map((m, i) => ({ id: 'edge-' + i, kind: 'parent', from: 'fixture-0', to: m.id, reason: '' }));
  return t;
}

// 보드를 열고 판을 맨 아래(내용 끝)까지 내린 뒤, 보이는 추가 단추와 카드 단추가 겹치는 넓이를 잰다.
async function measureAtContentEnd(browser, base, { width, height }) {
  const tree = makeTree(5);
  const state = { version: 1, trees: [tree], prefs: { theme: 'night' } };
  const errors = [];
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', locale: 'ko-KR' });
  try {
    await context.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); localStorage.setItem('lt41.tips.firstTree', '1'); } catch {} });
    await context.route('**/*', route => {
      const u = new URL(route.request().url());
      if (u.hostname === 'i.ytimg.com') return route.fulfill({ contentType: 'image/svg+xml', body: SVG });
      if (u.origin !== base) return route.abort();
      if (u.pathname === '/api/workspace') return route.fulfill({ status: 200, json: { revision: 1, state, subject: 'fixture-account', writeSubjectBound: true, savedAt: '2026-11-28T00:00:00Z' } });
      if (u.pathname.startsWith('/api/') || u.pathname.startsWith('/auth/')) return route.fulfill({ status: 200, json: { ok: true, items: [], groups: [], shares: [], assets: [], visibility: 'public', discover: false } });
      return route.continue();
    });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(String(e.message || e)));
    await page.goto(base + '/v41/?account=1#my/board?tree=' + encodeURIComponent(tree.id), { waitUntil: 'load' });
    await page.waitForFunction(() => window.LT41?.writable === true, null, { timeout: 20000 });
    await page.waitForFunction(() => {
      const f = document.getElementById('view'); const d = f?.contentDocument;
      return !!f && !f.hidden && d?.documentElement?.dataset.v41Screen === 'board' && d.querySelectorAll('#cardLayer .card[data-id]').length === 5;
    }, null, { timeout: 25000 });
    const frame = await (await page.locator('#view').elementHandle()).contentFrame();
    await frame.waitForFunction(() => document.documentElement.dataset.ltBoardView === 'ready', null, { timeout: 12000 });
    const fr = await page.locator('#view').boundingBox();
    const plus = await page.evaluate(() => {
      for (const id of ['mobile-add', 'write-menu']) {
        const b = document.getElementById(id);
        if (!b) continue;
        const cs = getComputedStyle(b);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        const r = b.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        return { id, l: r.left, t: r.top, r: r.right, b: r.bottom };
      }
      return null;
    });
    if (!plus) return { plus: null, errors };
    const P = { l: plus.l - fr.x, t: plus.t - fr.y, r: plus.r - fr.x, b: plus.b - fr.y };
    const meta = await frame.evaluate(() => {
      const vp = document.getElementById('viewport');
      const max = Math.max(0, vp.scrollHeight - vp.clientHeight);
      vp.scrollTop = max;
      return { max, boardScroll: vp.classList.contains('board-scroll') };
    });
    await frame.waitForFunction(() => { const vp = document.getElementById('viewport'); return Math.abs(vp.scrollTop - Math.max(0, vp.scrollHeight - vp.clientHeight)) <= 1; }, null, { timeout: 5000 });
    const m = await frame.evaluate(P => {
      const vp = document.getElementById('viewport');
      const V = vp.getBoundingClientRect();
      const view = { l: V.left, t: V.top, r: V.right, b: V.bottom };
      const inter = (...rs) => Math.max(0, Math.min(...rs.map(r => r.r)) - Math.max(...rs.map(r => r.l))) * Math.max(0, Math.min(...rs.map(r => r.b)) - Math.max(...rs.map(r => r.t)));
      let best = { area: 0, label: '' }, count = 0;
      for (const el of document.querySelectorAll('#cardLayer .card[data-id] button, #cardLayer .card[data-id] a')) {
        if (!el.getClientRects().length) continue;
        count++;
        const b = el.getBoundingClientRect();
        const a = inter({ l: b.left, t: b.top, r: b.right, b: b.bottom }, view, P);
        if (a > best.area) best = { area: Math.round(a), label: el.closest('.card').dataset.id + ' ' + (el.getAttribute('aria-label') || el.textContent.trim()).slice(0, 30) };
      }
      return { ...best, count, at: vp.scrollTop };
    }, P);
    return { plus, meta, m, errors };
  } finally { await context.close(); }
}

test('#1919 360×800 밤: 판을 맨 아래까지 내리면 떠 있는 ＋가 카드 단추를 가리지 않는다(내용 끝 겹침 0)', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(String(skip));
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    browser = await chromium.launch({ headless: true, args: ['--lt-rare-ac-2049'] });
    const { plus, meta, m, errors } = await measureAtContentEnd(browser, base, { width: 360, height: 800 });
    assert.ok(plus && plus.id === 'mobile-add', '떠 있는 ＋ 단추가 보인다(쓰기 가능한 내 기록)');
    assert.ok(meta.boardScroll, '휴대폰은 보드 세로 스크롤 판이다');
    assert.ok(meta.max > 0, '카드가 화면보다 길어 스크롤된다');
    assert.ok(Math.abs(m.at - meta.max) <= 1, '판을 맨 아래까지 내렸다 — ' + m.at + ' / ' + meta.max);
    assert.ok(m.count > 0, '카드 단추를 찾았다');
    assert.equal(m.area, 0, '내용 끝에서 ＋와 겹치는 카드 단추가 없다 — ' + m.label + ' (넓이 ' + m.area + ')');
    assert.deepEqual(errors, [], '페이지 오류가 없다');
  } finally { await closeAll(()=>browser?.close(),()=>closeServer(server)); }
});

test('#2049 보드 스크롤 뒤 늦은 배치가 지금 위치를 되돌리지 않는다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(String(skip));
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  let browser;
  const measurements=[], failures=[];
  const repeats=Number(process.env.LT_RARE_AC_REPEAT || 1)*2;
  try {
    browser=await chromium.launch({headless:true,args:['--lt-rare-ac-2049']});
    const tree=makeTree(5);
    const ctx=await browser.newContext({viewport:{width:360,height:800},reducedMotion:'reduce',locale:'ko-KR'});
    try {
      await ctx.addInitScript(()=>{localStorage.setItem('lt41.theme','night');localStorage.setItem('lt41.tips.firstTree','1');});
      await ctx.route('**/*',r=>{
        const u=new URL(r.request().url());
        if(u.hostname==='i.ytimg.com')return r.fulfill({contentType:'image/svg+xml',body:SVG});
        if(u.origin!==base)return r.abort();
        if(u.pathname==='/api/workspace')return r.fulfill({json:{revision:1,state:{version:1,trees:[tree],prefs:{theme:'night'}},subject:'fixture-account',writeSubjectBound:true}});
        if(u.pathname.startsWith('/api/')||u.pathname.startsWith('/auth/'))return r.fulfill({json:{ok:true,items:[],groups:[],shares:[],assets:[],visibility:'public',discover:false}});
        return r.continue();
      });
      const page=await ctx.newPage();
      await page.goto(base+'/v41/?account=1#my/board?tree='+encodeURIComponent(tree.id),{waitUntil:'load'});
      await page.waitForFunction(()=>window.LT41?.writable===true && document.getElementById('view')?.contentDocument?.querySelectorAll('#cardLayer .card[data-id]').length===5,null,{timeout:25000});
      const frame=await (await page.locator('#view').elementHandle()).contentFrame();
      await frame.waitForFunction(()=>document.documentElement.dataset.ltBoardView==='ready' && document.getElementById('viewport').scrollHeight>document.getElementById('viewport').clientHeight,null,{timeout:12000});
      for(let i=0;i<repeats;i++){
        await frame.evaluate(()=>{document.getElementById('fitBtn').click()});
        await frame.waitForFunction(()=>document.getElementById('viewport').scrollTop===0,null,{timeout:3000});
        const probe=await frame.evaluate(()=>{
          const vp=document.getElementById('viewport'),max=vp.scrollHeight-vp.clientHeight;
          const card=document.querySelector('#cardLayer .card[data-id]');
          const rect=()=>{const r=card.getBoundingClientRect();return [r.x,r.y+vp.scrollTop,r.width,r.height].map(x=>Math.round(x*100)/100)};
          const before=rect();
          vp.scrollTop=max;
          const scrolled=vp.scrollTop;
          // 늦은 시작 자리 계산과 아직 전달되지 않은 scroll 사건을 같은 작업에서 재현한다.
          if(typeof boardStartView!=='function')throw Error('boardStartView unavailable');
          boardStartView();
          const after=rect();
          return {max,scrolled,at:vp.scrollTop,before,after};
        });
        measurements.push(probe);
        if(probe.max<=0||Math.abs(probe.scrolled-probe.max)>1||Math.abs(probe.at-probe.max)>1||JSON.stringify(probe.before)!==JSON.stringify(probe.after))failures.push({i,...probe});
      }
      await frame.evaluate(()=>document.getElementById('fitBtn').click());
      const reset=await frame.evaluate(()=>document.getElementById('viewport').scrollTop);
      assert.equal(reset,0,'전체 보기 단추는 처음 자리로 이동한다');
    } finally {await ctx.close();}
  } finally {await closeAll(()=>browser?.close(),()=>closeServer(server));}
  console.log('RARE_C '+JSON.stringify({total:measurements.length,fail:failures.length,first:measurements[0],last:measurements.at(-1),examples:failures.slice(0,2)}));
  assert.deepEqual(failures,[]);
});

test('#1919 1440×900 밤: 판을 맨 아래까지 내려도 추가 단추가 카드 단추를 가리지 않는다(내용 끝 겹침 0)', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(String(skip));
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    browser = await chromium.launch({ headless: true, args: ['--lt-rare-ac-2049'] });
    const { plus, m, errors } = await measureAtContentEnd(browser, base, { width: 1440, height: 900 });
    assert.ok(plus, '추가 단추가 보인다(쓰기 가능한 내 기록)');
    assert.ok(m.count > 0, '카드 단추를 찾았다');
    assert.equal(m.area, 0, '내용 끝에서 추가 단추(' + plus.id + ')와 겹치는 카드 단추가 없다 — ' + m.label + ' (넓이 ' + m.area + ')');
    assert.deepEqual(errors, [], '페이지 오류가 없다');
  } finally { await closeAll(()=>browser?.close(),()=>closeServer(server)); }
});

// #1919 2(2차): 휴대폰 보드 — 카드의 '뒤로' 단추 위로 떠 오는 ＋가 그 단추를 가리면 ＋가 비켜 단추를 누를 수 있다.
async function openPhoneBoard(browser, base, tree) {
  const state = { version: 1, trees: [tree], prefs: { theme: 'night' } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', locale: 'ko-KR' });
  await context.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); localStorage.setItem('lt41.tips.firstTree', '1'); } catch {} });
  await context.route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.hostname === 'i.ytimg.com') return route.fulfill({ contentType: 'image/svg+xml', body: SVG });
    if (u.origin !== base) return route.abort();
    if (u.pathname === '/api/workspace') return route.fulfill({ status: 200, json: { revision: 1, state, subject: 'fixture-account', writeSubjectBound: true, savedAt: '2026-11-28T00:00:00Z' } });
    if (u.pathname.startsWith('/api/') || u.pathname.startsWith('/auth/')) return route.fulfill({ status: 200, json: { ok: true, items: [], groups: [], shares: [], assets: [], visibility: 'public', discover: false } });
    return route.continue();
  });
  const page = await context.newPage();
  try {
    await page.goto(base + '/v41/?account=1#my/board?tree=' + encodeURIComponent(tree.id), { waitUntil: 'load' });
    await page.waitForFunction(() => window.LT41?.writable === true, null, { timeout: 20000 });
    await page.waitForFunction(() => {
      const f = document.getElementById('view'); const d = f?.contentDocument;
      return !!f && !f.hidden && d?.documentElement?.dataset.v41Screen === 'board' && d.querySelectorAll('#cardLayer .card[data-id]').length === 5;
    }, null, { timeout: 25000 });
    await page.waitForTimeout(1200);
    const frame = await (await page.locator('#view').elementHandle()).contentFrame();
    return { context, page, frame };
  } catch (e) { await context.close(); throw e; }
}

test('#1919 390×844 밤: 카드의 뒤로 단추가 ＋ 밑에 들어가면 ＋가 비켜 뒤로를 누를 수 있다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(String(skip));
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    const { context, page, frame } = await openPhoneBoard(browser, base, makeTree(5));
    try {
      const max = await frame.evaluate(() => { const vp = document.getElementById('viewport'); return vp.scrollHeight - vp.clientHeight; });
      assert.ok(max > 0, '카드가 화면보다 길어 스크롤된다');
      let overlapSteps = 0;
      const blocked = [];
      for (let y = 0; y <= max; y += 24) {
        await frame.evaluate(v => { document.getElementById('viewport').scrollTop = v; }, y);
        await page.waitForTimeout(120);
        const probe = await frame.evaluate(() => [...document.querySelectorAll('#cardLayer .card .orderBtn[data-order-dir="next"]')]
          .map(b => { const q = b.getBoundingClientRect(); return { id: b.dataset.orderId, l: q.left, t: q.top, r: q.right, b: q.bottom, w: q.width }; }).filter(q => q.w > 0));
        const fr = await page.locator('#view').boundingBox();
        const fab = await page.evaluate(() => { const q = document.getElementById('mobile-add').getBoundingClientRect(); return { l: q.left, t: q.top, r: q.right, b: q.bottom }; });
        for (const q of probe) {
          const L = q.l + fr.x, T = q.t + fr.y, R = q.r + fr.x, B = q.b + fr.y;
          if (!(L < fab.r && R > fab.l && T < fab.b && B > fab.t)) continue;
          overlapSteps++;
          const hit = await page.evaluate(([x, y]) => { const el = document.elementFromPoint(x, y); return el ? (el.id || el.tagName) : ''; }, [(L + R) / 2, (T + B) / 2]);
          if (hit === 'mobile-add') blocked.push({ y, id: q.id, hit });
        }
      }
      assert.ok(overlapSteps > 0, '스크롤 가운데 뒤로 단추가 ＋ 밑에 든 자리가 있다(시험이 실제로 겹침을 본다)');
      assert.deepEqual(blocked, [], `뒤로 단추 가운데 점이 ＋에 가려져 누를 수 없다: ${JSON.stringify(blocked.slice(0, 3))}`);
    } finally { await context.close(); }
  } finally { await browser.close(); server.close(); }
});

// #1426 2차: 휴대폰(390×844, 터치) 보드 — 아래 카드의 핀이 위 카드의 '앞으로·뒤로' 단추를 덮지 않는다.
// 단추 격자 점마다 맨 위 요소를 찍어 핀(또는 핀 고리)이면 실패한다. 핀을 되돌리면 이 시험이 실패한다.
test('#1426 390×844 터치: 아래 카드의 핀이 위 카드의 앞으로·뒤로 단추를 덮지 않는다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(String(skip));
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    const { context, frame } = await openPhoneBoard(browser, base, makeTree(5));
    try {
      const cov = await frame.evaluate(() => {
        const btns = [...document.querySelectorAll('#cardLayer .card[data-id] .orderBtn')].filter(b => b.getClientRects().length);
        let blocked = 0, total = 0; const which = [];
        for (const b of btns) {
          b.scrollIntoView({ block: 'center' });
          const r = b.getBoundingClientRect(); let n = 0;
          for (let i = 1; i <= 7; i++) for (let j = 1; j <= 5; j++) {
            const el = document.elementFromPoint(r.left + r.width * i / 8, r.top + r.height * j / 6); total++;
            if (el && el.closest('.pin')) n++;
          }
          if (n) which.push(b.closest('.card').dataset.id + ':' + b.dataset.orderDir + '=' + n);
          blocked += n;
        }
        return { buttons: btns.length, blocked, total, which };
      });
      assert.ok(cov.buttons > 0, '앞으로·뒤로 단추가 보인다(휴대폰은 늘 보인다)');
      assert.equal(cov.blocked, 0, '핀이 단추를 덮는 점 ' + cov.blocked + '/' + cov.total + ' — ' + cov.which.join(', '));
    } finally { await context.close(); }
  } finally { await browser.close(); server.close(); }
});
