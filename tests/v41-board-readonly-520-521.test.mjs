import { listenOnSafePort } from './helpers/safe-port.mjs';
// #520·#521: 읽기 전용(예시·공유) 보드에서는 390에서도 '＋ 순간 꽂기'가 숨는지(#520),
// '진주빛 보드 · 읽기 전용' 표시가 모바일 순간 선택 패널에 가려지지 않는지(#521),
// 쓰기 가능한 내 보드에서는 390에서도 단추가 보이고 눌리는지(실행형) 시험한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream, existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(process.env.LT_BOARD_CONTRAST_ROOT || fileURLToPath(new URL('../public', import.meta.url)));
const REQUIRE = process.env.LT_BOARD_CONTRAST_REQUIRE === '1';
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 보드 읽기 전용 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 보드 읽기 전용 시험을 건너뜀'; }
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };

// 쓰기 가능 보드 시험용: 셸 없이 LT41(서버·쓰기 가능·demoData 없음)을 넘겨 보드를 여는 호스트 페이지.
// 계정 없이 쓰기 가능 상태를 재현하려는 목적이고, 실제 저장까지는 보지 않는다(모달이 열리는지까지).
const HOST_HTML = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>보드 호스트</title></head><body>
<script>
window.LT41={source:'server',writable:true,momentId:'m1',prefs:{},tree:{id:'t1',title:'내 테스트 보드',moments:[
 {id:'m1',title:'첫 순간',date:'2026-01-01',emotion:'끌림',note:'첫 메모',parentId:null,url:'',x:120,y:120,rot:0,color:'rose',keywords:[]},
 {id:'m2',title:'다음 순간',date:'2026-01-02',emotion:'설렘',note:'둘째 메모',parentId:'m1',url:'',x:330,y:170,rot:2,color:'violet',keywords:[]},
 {id:'m3',title:'셋째 순간',date:'2026-01-03',emotion:'몰입',note:'셋째 메모',parentId:'m2',url:'',x:540,y:120,rot:-2,color:'cyan',keywords:[]}],edges:[
 {id:'e1',kind:'parent',from:'m1',to:'m2',reason:'이어서'},{id:'e2',kind:'parent',from:'m2',to:'m3',reason:'또 이어서'}]}};
</script>
<iframe src="/v41/views/track58-pinboard.html" style="position:fixed;inset:0;width:100vw;height:100vh;border:0"></iframe>
</body></html>`;

function serve() {
  const server = createServer(async (req, res) => {
    const clean = decodeURIComponent((req.url || '/').split('?')[0]);
    if (clean === '/__lt-board-host.html') { res.writeHead(200, { 'content-type': MIME['.html'] }); res.end(HOST_HTML); return; }
    for (const file of [path.join(ROOT, clean), path.join(ROOT, clean, 'index.html')]) {
      if (path.relative(ROOT, file).startsWith('..')) continue;
      try {
        if (!(await stat(file)).isFile()) continue;
        res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
        createReadStream(file).pipe(res); return;
      } catch {}
    }
    res.writeHead(404); res.end('not found');
  });
  return listenOnSafePort(server, '127.0.0.1').then(() => server);
}

async function openSampleBoard(browser, base, { width, theme, plate }) {
  const context = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 852 : 900 }, isMobile: width === 390, hasTouch: width === 390, reducedMotion: 'reduce' });
  await context.addInitScript(([t, p]) => { try { localStorage.setItem('lt41.theme', t); if (p === 'night') localStorage.setItem('lt41.boardTheme', 'night'); else localStorage.removeItem('lt41.boardTheme'); } catch {} }, [theme, plate]);
  const page = await context.newPage();
  await page.goto(`${base}/v41/#board`, { waitUntil: 'load' });
  let frame = null;
  for (let i = 0; i < 80 && !frame; i++) {
    frame = page.frames().find((f) => /track58-pinboard/.test(f.url()));
    if (!frame) await page.waitForTimeout(250);
  }
  assert.ok(frame, '보드 프레임이 열린다');
  await frame.waitForFunction(() => document.querySelectorAll('#cardLayer .card').length > 0, null, { timeout: 15000 });
  await page.waitForTimeout(1200);
  return { context, page, frame };
}

test('읽기 전용 보드: 390 × 밤·정원 × 판 종이·밤에서 도구 줄에 ＋ 순간 꽂기가 없다(1440도 유지)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const [width, mobile] of [[390, true], [1440, false]]) {
      for (const theme of ['night', 'garden']) {
        for (const plate of ['paper', 'night']) {
          const { context, frame } = await openSampleBoard(browser, base, { width, theme, plate });
          const state = await frame.evaluate(() => { const b = document.getElementById('addBtn'); return { exists: !!b, readOnly: window.LTDEMO?.readOnly }; });
          assert.equal(state.readOnly, true, `${width} ${theme}/${plate}: 예시 보드는 읽기 전용으로 판정된다`);
          assert.equal(state.exists, false, `${width} ${theme}/${plate}: 도구 줄에 '+ 순간 추가' 단추가 없다(#891⑤ — 머리줄 한 벌만 둔다)`);
          await context.close();
        }
      }
    }
  } finally {
    await browser?.close();
    server.close();
  }
});

test('390 보드: 읽기 전용 표시가 순간 선택 패널에 가려지지 않는다 × 밤·정원 × 판 종이·밤', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const theme of ['night', 'garden']) {
      for (const plate of ['paper', 'night']) {
        const { context, frame } = await openSampleBoard(browser, base, { width: 390, theme, plate });
        const m = await frame.evaluate(() => {
          const badge = document.getElementById('themeBadge');
          const picker = document.querySelector('.lt-moment-picker');
          if (!badge || !picker) return { found: false };
          const b = badge.getBoundingClientRect(), p = picker.getBoundingClientRect();
          const w = Math.max(0, Math.round(Math.min(b.right, p.right) - Math.max(b.left, p.left)));
          const h = Math.max(0, Math.round(Math.min(b.bottom, p.bottom) - Math.max(b.top, p.top)));
          const hit = document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2);
          return { found: true, overlap: w * h, hitInsidePicker: hit ? !!picker.contains(hit) : null, badgeText: badge.textContent.trim(), badgeBox: { top: b.top, bottom: b.bottom, left: b.left, right: b.right }, pickerBox: { top: p.top, bottom: p.bottom, left: p.left, right: p.right }, pickerTop: getComputedStyle(picker).top, pickerTopVariable: getComputedStyle(document.documentElement).getPropertyValue('--lt-board-picker-top').trim(), toolbarBottom: document.querySelector('.lt-screen-toolbar')?.getBoundingClientRect().bottom, headerBottom: document.querySelector('header')?.getBoundingClientRect().bottom };
        });
        assert.equal(m.found, true, `${theme}/${plate}: 표시·패널이 모두 있다`);
        assert.equal(m.overlap, 0, `${theme}/${plate}: 표시와 선택 패널 겹침(전: 96×11) ${JSON.stringify(m)}`);
        assert.equal(m.hitInsidePicker, false, `${theme}/${plate}: 표시가 패널 뒤에 있지 않다`);
        assert.equal(m.badgeText.includes('읽기 전용'), true, `${theme}/${plate}: 표시 문구가 유지된다`);
        await context.close();
      }
    }
  } finally {
    await browser?.close();
    server.close();
  }
});

// '쓰기 가능 내 보드: 390에서 ＋ 순간 꽂기가 보이고 눌리면 창이 열린다' 시험은 #891⑤(CTO)로 보드 도구 줄의
// '+ 순간 추가' 단추를 치우면서 함께 지웠다 — 쓰기 입구는 셸 머리줄 한 벌(quick-add 흐름 시험이 지킨다).

// #1919 9번·덧붙임: 공유 주소로 연 보드(셸 + 가짜 공개 API). 방문자가 카드를 누르면 '읽기 전용' 알림 없이 상세 판이 열리고,
// 저장할 수 없는 마음 적기 칸은 없으며, 같은 순간 공감 줄이 보인다. 큰 보기를 닫아도 보드를 다시 부르지 않는다.
const SHARE_1919 = 'q'.repeat(24);
function shareTree1919() {
  const time = '2026-12-02T00:00:00.000Z';
  // 짝수 순간만 남긴 마음(메모)이 있다 — 홀수 순간은 방문자에게 마음 적기 칸이 보이던 경우다.
  const moments = Array.from({ length: 12 }, (_, i) => ({ id: 'm' + i, title: '공개 순간 ' + (i + 1), date: '2026-11-' + String(10 + i).padStart(2, '0'),
    emotion: '설렘', note: i % 2 ? '' : '남긴 마음 ' + (i + 1), parentId: i ? 'm' + (i - 1) : null, relation: i ? '이어서' : '', url: '',
    x: null, y: null, rot: 0, color: 'rose', keywords: [], privacy: 'public', createdAt: time, links: [] }));
  return { id: 't1', title: '별빛 공개 트리', subject: '시험 트리', coverMomentId: '', coverDesign: '', inbox: false, createdAt: time, updatedAt: time, moments,
    edges: moments.slice(1).map((m, i) => ({ id: 'e' + (i + 1), kind: 'parent', from: moments[i].id, to: m.id, reason: '이어서' })) };
}
async function openShareBoard1919(browser, base, { width, height, touch }) {
  const context = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce', ...(touch ? { isMobile: true, hasTouch: true } : {}) });
  await context.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); localStorage.setItem('lt41.tips.firstTree', '1'); localStorage.setItem('lt41.tips.bookStory', '1'); } catch {} });
  await context.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname !== '127.0.0.1') return route.abort();
    if (!u.pathname.startsWith('/api/')) return route.fallback();
    if (/\/same-moment$/.test(u.pathname)) return route.fulfill({ json: { ok: true, peopleCount: 3, aiMemberCount: 1 } });
    if (u.pathname === '/api/public/shares/' + SHARE_1919) return route.fulfill({ json: { ok: true, share: { id: SHARE_1919, view: 'board', entryMomentId: 'm0' }, tree: shareTree1919() } });
    // #1443 3단계: 공유 주소(#share/…)는 방문 화면 구조로 열려 방문 읽기(/api/public/visits/…)를 쓴다 — 같은 자료를 방문 모양으로 준다.
    if (u.pathname === '/api/public/visits/' + SHARE_1919) return route.fulfill({ json: { ok: true, visit: { shareId: SHARE_1919, view: 'board', entryMomentId: 'm0', prefs: {} }, tree: shareTree1919(), shelf: [] } });
    if (u.pathname === '/api/account' || u.pathname === '/api/workspace') return route.fulfill({ status: 401, json: { ok: false, error: { code: 'not_logged_in' } } });
    return route.fulfill({ json: { ok: true, items: [], shares: [] } });
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  await page.goto(`${base}/v41/#share/${SHARE_1919}/board`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.LT41?.source === 'share' && /track58-pinboard/.test(document.querySelector('#view')?.contentWindow?.location?.pathname || ''), null, { timeout: 25000 });
  const frame = page.frames().find((f) => /track58-pinboard/.test(f.url()));
  await frame.waitForSelector('#cardLayer .card', { timeout: 15000 });
  await page.waitForTimeout(1200);
  // 보드 안내 풍선(#toast)에 뜬 글을 모두 적어 둔다.
  await frame.evaluate(() => {
    window.__toasts1919 = [];
    const el = document.getElementById('toast');
    new MutationObserver(() => { if (el.classList.contains('show')) window.__toasts1919.push(el.textContent); }).observe(el, { attributes: true, attributeFilter: ['class'], childList: true, characterData: true, subtree: true });
  });
  return { context, page, frame, errors };
}
const shown1919 = (frame, sel) => frame.evaluate((s) => { const el = document.querySelector(s); return !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'; }, sel);
async function pressCard1919(frame, id, touch) {
  const card = frame.locator(`#cardLayer .card[data-id="${id}"]`);
  if (touch) await card.tap(); else await card.click();
}

test('#1919 9번: 공유 보드 방문자가 카드를 누르면 알림 없이 상세 판이 열리고, 저장할 수 없는 칸은 없고, 공감 줄이 보인다(1440·390)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const vp of [{ width: 1440, height: 900, touch: false }, { width: 390, height: 844, touch: true }]) {
      const label = String(vp.width);
      const { context, frame, errors } = await openShareBoard1919(browser, base, vp);
      // 휴대폰은 아래 판이 카드를 덮으므로, 주소의 시작 순간으로 열린 판을 먼저 닫는다.
      if (vp.touch && await shown1919(frame, '#detail.open')) { await frame.locator('#detailClose').click(); await frame.waitForTimeout(400); }
      // 마음이 없는 순간(m3): 판이 열리고 제목이 바뀐다. 마음 적기 칸·'마음 저장'과 그 줄 이름표는 없다.
      await pressCard1919(frame, 'm3', vp.touch);
      await frame.waitForFunction(() => document.querySelector('#detail')?.classList.contains('open') && document.querySelector('#dTitle')?.textContent === '공개 순간 4', null, { timeout: 5000 });
      assert.equal(await frame.evaluate(() => selected), 'm3', `${label}: 누른 카드가 골라진다`);
      assert.equal(await shown1919(frame, '#dHeartInput'), false, `${label}: 방문자에게 마음 적기 칸이 없다`);
      assert.equal(await shown1919(frame, '#dHeartSave'), false, `${label}: 방문자에게 '마음 저장' 단추가 없다`);
      assert.equal(await frame.evaluate(() => document.getElementById('dHeart').closest('.section').hidden), true, `${label}: 남긴 마음이 없으면 그 줄을 접는다`);
      await frame.locator('#detail.open .lt-same-moment-trigger:not([hidden])').waitFor({ state: 'visible', timeout: 8000 });
      // 마음이 있는 순간(m4): 주인이 남긴 마음은 읽을 수 있고 적기 칸은 여전히 없다.
      if (vp.touch) { await frame.locator('#detailClose').click(); await frame.waitForTimeout(400); }
      await pressCard1919(frame, 'm4', vp.touch);
      await frame.waitForFunction(() => document.querySelector('#detail')?.classList.contains('open') && document.querySelector('#dTitle')?.textContent === '공개 순간 5', null, { timeout: 5000 });
      assert.equal(await shown1919(frame, '#dHeart'), true, `${label}: 남긴 마음은 보인다`);
      assert.equal(await shown1919(frame, '#dHeartInput') || await shown1919(frame, '#dHeartSave'), false, `${label}: 마음 적기 칸은 없다`);
      await frame.waitForTimeout(400);
      const toasts = await frame.evaluate(() => window.__toasts1919.slice());
      assert.deepEqual(toasts, [], `${label}: 카드를 눌러도 안내 풍선이 뜨지 않는다(${toasts.join(' / ')})`);
      assert.deepEqual(errors, [], `${label}: 화면 오류 없음`);
      await context.close();
    }
  } finally {
    await browser?.close();
    server.close();
  }
});

test('#1919 9번: 주인 보드가 지금 쓸 수 없을 때 카드를 끌면 나오는 안내는 그대로다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    // 기존 호스트(쓰기 가능)를 그대로 두고, 이 시험만 서버 쓰기가 막힌 주인 보드를 낸다.
    await context.route('**/__lt-board-host-1919.html', (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: HOST_HTML.replace("writable:true", "writable:false") }));
    const page = await context.newPage();
    await page.goto(`${base}/__lt-board-host-1919.html`, { waitUntil: 'load' });
    let frame = null;
    for (let i = 0; i < 80 && !frame; i++) { frame = page.frames().find((f) => /track58-pinboard/.test(f.url())); if (!frame) await page.waitForTimeout(100); }
    await frame.waitForSelector('#cardLayer .card', { timeout: 15000 });
    await page.waitForTimeout(800);
    assert.equal(await frame.evaluate(() => ({ readOnly: !!LTDEMO.readOnly, edit: canEditBoard })).then((s) => s.readOnly === false && s.edit === false), true, '쓸 수 없는 주인 보드다');
    const box = await frame.locator('#cardLayer .card[data-id="m2"]').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 30, box.y + box.height / 2 + 20, { steps: 4 });
    await page.mouse.up();
    await frame.locator('#toast.show').waitFor({ state: 'visible', timeout: 3000 });
    assert.match(await frame.locator('#toast').textContent(), /읽기 전용에서는 연결을 변경할 수 없어요/, '주인 보드의 안내는 그대로 뜬다');
    await context.close();
  } finally {
    await browser?.close();
    server.close();
  }
});

test('#1919 덧붙임: 공유 보드에서 큰 보기를 닫아도 보드를 다시 부르지 않고 보던 자리·고른 순간·스크롤이 그대로다(1440·390)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const vp of [{ width: 1440, height: 900, touch: false }, { width: 390, height: 844, touch: true }]) {
      const label = String(vp.width);
      const { context, page, frame, errors } = await openShareBoard1919(browser, base, vp);
      if (vp.touch && await shown1919(frame, '#detail.open')) { await frame.locator('#detailClose').click(); await frame.waitForTimeout(400); }
      // 주소의 시작 순간(m0)과 다른 순간을 골라 둔다. 휴대폰은 그 카드까지 스크롤된 자리다.
      await pressCard1919(frame, 'm7', vp.touch);
      await frame.waitForFunction(() => document.querySelector('#detail')?.classList.contains('open') && selected === 'm7', null, { timeout: 5000 });
      await frame.waitForTimeout(500);
      const before = await frame.evaluate(() => { window.__sameBoard1919 = true; return { view: { ...view }, scrollTop: viewport.scrollTop }; });
      await frame.locator('#openMoment').click();
      await frame.locator('.lt-lightbox').waitFor({ state: 'visible', timeout: 5000 });
      await page.keyboard.press('Escape');
      await frame.waitForFunction(() => !document.querySelector('.lt-lightbox'), null, { timeout: 5000 });
      await page.waitForTimeout(1500);
      const now = page.frames().find((f) => /track58-pinboard/.test(f.url()));
      const after = await now.evaluate(() => ({ same: window.__sameBoard1919 === true, selected, open: document.querySelector('#detail').classList.contains('open'), view: { ...view }, scrollTop: viewport.scrollTop }));
      assert.equal(after.same, true, `${label}: 큰 보기를 닫아도 보드 문서를 다시 부르지 않는다`);
      assert.equal(after.selected, 'm7', `${label}: 고른 순간이 그대로다(주소의 시작 순간으로 돌아가지 않는다)`);
      assert.equal(after.open, true, `${label}: 상세 판이 열린 채다`);
      assert.ok(Math.abs(after.view.x - before.view.x) <= 1 && Math.abs(after.view.y - before.view.y) <= 1 && after.view.z === before.view.z, `${label}: 보던 자리가 그대로다 ${JSON.stringify(before.view)} → ${JSON.stringify(after.view)}`);
      assert.ok(Math.abs(after.scrollTop - before.scrollTop) <= 2, `${label}: 스크롤이 그대로다 ${before.scrollTop} → ${after.scrollTop}`);
      assert.deepEqual(errors, [], `${label}: 화면 오류 없음`);
      await context.close();
    }
  } finally {
    await browser?.close();
    server.close();
  }
});
