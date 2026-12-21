import {clickToolbarTreeChoice,treeChoiceExpanded,treeChoiceFocused} from './helpers/tree-picker-pr3.mjs';
// 이슈 1010(2026-11-20): 첫 화면 기존 사용자 — 예시 안내 줄·예시 카드 누름·숫자 줄 띄어쓰기·390 바닥 링크를
// 그려진 첫 화면에서 잰다(소스 글자 검사 없음 — 동작 검사만).
// - 안내 줄: 떠다니는 예시 카드가 보일 때만 보인다(390처럼 카드가 숨으면 숨김). 기존 사용자 문구에서 '금테'를 뺀다.
//   신규 사용자(로그아웃 예시)의 안내 줄은 이번에 바꾸지 않는다(#635 PR C의 글자를 그대로 쓴다).
// - 예시 카드 누름: onOpen이 데모 표본을 openMine으로 흘려 보내 조용히 무시됐다(#1009 실측) —
//   이제 궤도의 자세히 보기 창(감상 예시)이 열리고, 창의 '책 읽기'는 기존 lt41-example 경로로 예시 기억책을 연다.
// - 숫자 줄: '순간 3 ·모아둔 0' → 줄을 블록으로 바꾸고 글자 사이 공백(' · ')이 실제로 그려지게 한다(#994 묶음 구조 그대로).
// - 390 바닥 링크: 새 소식·의견 보내기·개인정보 처리방침·이용약관 넷 모두, 줄바꿈으로 왼쪽 아래에.
//   새 소식 카드는 ＋ 단추 위 8px 자리(#657 계약) 그대로 — 링크 두 줄은 카드 아래 자리(높이 66px 안)에 들어간다.
//   오른쪽 아래 ＋ 단추(#458)와 겹치지 않고, ＋ 단추는 그대로 둔다.
// - 이슈 1018: 떠다니는 예시 카드는 셸 바닥 링크 줄·새 소식 카드 자리(묶음 상자+여유 12px)를 지나가지 않는다.
//   1440·1920 × 밤·정원, 움직임 켬, 3초×0.5초 간격 교차 0(보이는 카드만). 카드를 자리 침범 위상에 놓고 재서 빈손 통과를 막는다.
// LT_HOME_1010_REQUIRE=1 일 때 실행(CI 화면 잡 — 건너뜀=실패).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { serve } from './helpers/screen-audit.mjs';
import { createTree, addMoment } from '../public/v41/domain.mjs';
import {
  FIRST_TREE_GUIDE_MS, FIRST_TREE_GUIDE_SNOOZE_KEY, FIRST_TREE_GUIDE_TARGET,
  totalMomentCount, firstTreeGuideState, progressText, readSnoozedUntil,
  snoozeFirstTreeGuide, clearFirstTreeGuideSnooze,
} from '../public/v41/first-tree-guide.mjs';

const REQUIRE1010 = process.env.LT_HOME_1010_REQUIRE === '1';
let chromium1010 = null;
let skip1010 = false;
try {
  ({ chromium: chromium1010 } = await import('playwright'));
  if (!existsSync(chromium1010.executablePath())) skip1010 = 'Playwright chromium이 설치되어 있지 않아 실행 시험을 건너뜀';
} catch {
  skip1010 = 'playwright 패키지가 없어 실행 시험을 건너뜀';
}
if (REQUIRE1010 && !existsSync(new URL('../dist/v41/home.html', import.meta.url))) skip1010 = '빌드 결과가 없어 실행 시험을 건너뜀';

const THUMB = (route) => route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64') });

// mix-empty 기존 사용자 표본 — 사진·영상 순간 0장(전부 글 순간)이라 첫 화면 카드는 예시만 나온다(homeCardsPlan mix 규칙).
function tree1010({ subject, count, inbox = false }) {
  const input = i => ({ subject, title: '글 순간 ' + (i + 1), date: '2026-11-' + String(i + 1).padStart(2, '0'), emotion: '설렘', note: '화면 확인용 가짜 기록 — 사진·영상 없는 순간' });
  const clock = i => '2026-11-' + String(i + 1).padStart(2, '0') + 'T00:00:00.000Z';
  let t = createTree(input(0), clock(0));
  for (let i = 1; i < count; i++) t = addMoment(t, input(i), t.moments[0].id, clock(i));
  if (inbox) t = { ...t, inbox: true };
  return t;
}

// mix 기존 사용자 표본 — YouTube 순간 4장(#340 판정으로 썸네일 카드)이라 내 카드가 궤도에 나온다.
function treeMix1010({ subject, count }) {
  const input = i => ({ subject, title: '사진 순간 ' + (i + 1), date: '2026-11-' + String(i + 1).padStart(2, '0'), emotion: '설렘', note: '화면 확인용 가짜 기록', url: i % 2 === 0 ? 'https://www.youtube.com/watch?v=abc123DEF4' + i : '' });
  const clock = i => '2026-11-' + String(i + 1).padStart(2, '0') + 'T00:00:00.000Z';
  let t = createTree(input(0), clock(0));
  for (let i = 1; i < count; i++) t = addMoment(t, input(i), t.moments[0].id, clock(i));
  return t;
}

async function boot1010(browser, { width = 1440, member = true, mix = false, theme = '', motion = false, returning = false } = {}) {
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : width === 1920 ? 1080 : 900 }, reducedMotion: motion ? 'no-preference' : 'reduce' });
  if (returning) await ctx.addInitScript(() => {
    try { localStorage.setItem('lt41.homeFirstGuide.261205', '1'); } catch {}
  });
  // 셸 문서가 받는 메시지를 기록한다 — 예시 카드 누름이 lt41-example로 이어지는지 잰다.
  await ctx.addInitScript(t => {
    window.__lt1010msgs = [];
    addEventListener('message', e => { try { window.__lt1010msgs.push(e.data); } catch {} });
    if (t) { try { localStorage.setItem('lt41.theme', t); } catch {} }
  }, theme);
  const trees = mix
    ? [treeMix1010({ subject: '좋아하는 순간들', count: 8 }), tree1010({ subject: '모아두는 곳', count: 2, inbox: true })]
    : [tree1010({ subject: '좋아하는 순간들', count: 5 }), tree1010({ subject: '모아두는 곳', count: 2, inbox: true })];
  const workspace = { revision: 1, state: { version: 1, trees, prefs: { displayName: '화면검사 시험계정' } }, subject: 'visual-audit-fake', writeSubjectBound: true, savedAt: '2026-11-20T00:00:00.000Z' };
  await ctx.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== base) return u.hostname === 'i.ytimg.com' ? THUMB(route) : route.abort();
    if (u.pathname === '/api/workspace' && member) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) });
    if (u.pathname.startsWith('/api/')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' });
    return route.continue();
  });
  const page = await ctx.newPage();
  await page.goto(`${base}/v41/${member ? '?account=1' : ''}#home`, { waitUntil: 'load' });
  if (member) {
    await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
  }
  await page.frameLocator('#view').locator('.center .actions').waitFor({ state: 'visible', timeout: 15000 });
  // 셸은 두 장(#view·#view-next)을 교대한다(#428) — 숨은 장이 about:blank로 비워질 때까지 기다린 뒤 보이는 장을 고른다.
  await page.waitForFunction(() => {
    const f = document.getElementById('view-next');
    try { return !f || f.contentWindow.location.href === 'about:blank'; } catch { return false; }
  }, null, { timeout: 15000 }).catch(() => {});
  const handle = await page.evaluateHandle(() => document.getElementById('view'));
  const frame = await handle.asElement().contentFrame();
  assert.ok(frame, '첫 화면 프레임을 찾았다: ' + page.frames().map(f => f.url()).join(' | '));
  return { server, ctx, page, frame, base };
}

async function close1010({ server, ctx }) {
  await ctx.close();
  await new Promise(r => server.close(r));
}

test('#2649 새 소식이 먼저 와도 늦게 확인된 회원에게만 카드를 보인다', { skip: REQUIRE1010 ? false : skip1010, timeout: 90000 }, async t => {
  if (skip1010) assert.fail(skip1010);
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium1010.launch({ headless: true });
  try {
    for (const member of [true, false]) await t.test(member ? '기존 회원' : '첫 방문', async () => {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
      let releaseWorkspace;
      const workspaceGate = new Promise(resolve => { releaseWorkspace = resolve; });
      try {
        const trees = [tree1010({ subject: '시험 트리', count: 2 })];
        const workspace = { revision: 1, state: { version: 1, trees, prefs: {} }, subject: 'visual-audit-fake', writeSubjectBound: true };
        await ctx.route('**/*', async route => {
          const u = new URL(route.request().url());
          if (u.origin !== base) return u.hostname === 'i.ytimg.com' ? THUMB(route) : route.abort();
          if (u.pathname === '/api/workspace') {
            await workspaceGate;
            return route.fulfill(member
              ? { status: 200, contentType: 'application/json', body: JSON.stringify(workspace) }
              : { status: 401, contentType: 'application/json', body: '{"ok":false}' });
          }
          if (u.pathname.startsWith('/api/')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' });
          return route.continue();
        });
        const page = await ctx.newPage();
        await page.goto(`${base}/v41/?account=1#home`, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => document.querySelector('#account-updates.has-dot'), null, { timeout: 20000 });
        assert.equal(await page.evaluate(() => window.LT41_FIRST_VISIT), true, '첫 방문 표식을 지우지 않은 조건');
        assert.equal(await page.locator('#updates-card').evaluate(el => el.hidden), true, '작업 공간 확인 전에는 카드를 숨긴다');
        assert.equal(await page.locator('#updates-card-text').textContent(), '', '새 소식이 먼저 도착했지만 문구는 아직 없다');
        releaseWorkspace();
        await page.waitForFunction(member
          ? () => document.documentElement.dataset.ltMemberSynced === '1'
          : () => document.documentElement.dataset.ltMemberFailed === 'login', null, { timeout: 20000 });
        if (member) {
          await page.locator('#updates-card').waitFor({ state: 'visible', timeout: 10000 });
          assert.match(await page.locator('#updates-card-text').textContent(), /\d+\.\d+\.\d+/, '기존 회원의 새 소식 문구');
        } else {
          assert.equal(await page.locator('#updates-card').evaluate(el => el.hidden), true, '작업 공간이 없는 첫 방문은 계속 숨긴다');
          assert.equal(await page.locator('#updates-card-text').textContent(), '');
          assert.equal(await page.evaluate(() => localStorage.getItem('lt41.updatesCardDay')), null, '첫 방문에서 카드 본 날짜를 쓰지 않는다');
        }
      } finally {
        releaseWorkspace();
        await ctx.close();
      }
    });
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});

// #1204(대표 결정 11-23): 첫 화면 단추 아래의 안내 문장(감상 예시·테두리 카드·드래그 힌트)을 모든 상태에서 없앴다.
// 아래 네 시험은 상태마다 안내 줄이 다시 생기지 않는지 확인한다.
const noteCount = (frame) => frame.locator('.center-note,.center-hint').count();

test('#1010 기존 사용자(예시만 궤도) 안내 줄 — 금테를 빼고 떠다니는 카드를 가리킨다(1440, 카드가 보일 때)', { skip: REQUIRE1010 ? false : skip1010, timeout: 180000 }, async () => {
  if (skip1010) assert.fail(skip1010);
  const browser = await chromium1010.launch({ headless: true });
  try {
    const h = await boot1010(browser, { width: 1440 });
    try {
      assert.equal(await noteCount(h.frame), 0, '기존 사용자 1440 첫 화면에 단추 아래 안내 줄이 없다(#1204)');
      const visibleCards = await h.frame.locator('.card').evaluateAll(es => es.filter(e => !e.classList.contains('off')).length);
      assert.ok(visibleCards > 0, `떠다니는 예시 카드가 실제로 보인다(보이는 카드 ${visibleCards}장)`);
    } finally { await close1010(h); }
  } finally { await browser.close(); }
});

test('#1010 기존 사용자 390 — 떠다니는 예시 카드 대신 8장 리본을 유지한다', { skip: REQUIRE1010 ? false : skip1010, timeout: 180000 }, async () => {
  if (skip1010) assert.fail(skip1010);
  const browser = await chromium1010.launch({ headless: true });
  try {
    const h = await boot1010(browser, { width: 390 });
    try {
      assert.equal(await noteCount(h.frame), 0, '기존 사용자 390 첫 화면에 안내 줄이 없다(#1204)');
      const visibleCards = await h.frame.locator('.card').evaluateAll(es => es.filter(e => !e.classList.contains('off')).length);
      assert.equal(visibleCards, 8, '이 화면(390·로그인 예시)에서는 8장 리본을 유지한다: ' + visibleCards);
    } finally { await close1010(h); }
  } finally { await browser.close(); }
});

test('#1010 신규 사용자(로그아웃 예시) 안내 줄은 그대로다', { skip: REQUIRE1010 ? false : skip1010, timeout: 180000 }, async () => {
  if (skip1010) assert.fail(skip1010);
  const browser = await chromium1010.launch({ headless: true });
  try {
    const h = await boot1010(browser, { member: false });
    try {
      assert.equal(await noteCount(h.frame), 0, '로그아웃 첫 화면에도 안내 줄이 없다(#1204)');
    } finally { await close1010(h); }
  } finally { await browser.close(); }
});

test('#1010 섞어서(내 카드가 있는) 기존 사용자의 안내 줄은 테두리 문구 그대로다', { skip: REQUIRE1010 ? false : skip1010, timeout: 180000 }, async () => {
  if (skip1010) assert.fail(skip1010);
  const browser = await chromium1010.launch({ headless: true });
  try {
    const h = await boot1010(browser, { mix: true });
    try {
      assert.equal(await noteCount(h.frame), 0, '섞어서(내 카드가 있는) 첫 화면에도 안내 줄이 없다(#1204)');
    } finally { await close1010(h); }
  } finally { await browser.close(); }
});

test('#1010 떠 있는 카드를 누르면 그 자리에서 크게 보고 책 길도 같다', { skip: REQUIRE1010 ? false : skip1010, timeout: 180000 }, async () => {
  if (skip1010) assert.fail(skip1010);
  const browser = await chromium1010.launch({ headless: true });
  try {
    const h = await boot1010(browser, { width: 1440 });
    try {
      const opened = await h.frame.locator('#orbit').evaluate(() => {
        const root = document.getElementById('orbit').shadowRoot;
        const surface = [...root.querySelectorAll('.card:not(.off) .surface')][0];
        if (!surface) return false;
        surface.click();
        return !!root.querySelector('#mediaViewerHome.open');
      });
      assert.ok(opened, '떠 있는 카드를 누르면 크게 보기 창이 열린다');
      const before = await h.page.evaluate(() => (window.__lt1010msgs || []).filter(m => m && m.type === 'lt41-navigate').length);
      await h.frame.locator('#orbit').evaluate(() => {
        const root = document.getElementById('orbit').shadowRoot;
        root.querySelector('#mediaBookHome').click();
      });
      await h.page.waitForFunction(() => (window.__lt1010msgs || []).some(m => m && m.type === 'lt41-example'), null, { timeout: 8000 });
      const msg = await h.page.evaluate(() => (window.__lt1010msgs || []).find(m => m && m.type === 'lt41-example'));
      assert.equal(msg.view, 'track59-sketchbook.html', '책 읽기는 예시 기억책 화면을 청한다: ' + JSON.stringify(msg));
      assert.ok(msg.momentId, '어느 순간을 볼지 함께 넘긴다: ' + JSON.stringify(msg));
      const after = await h.page.evaluate(() => (window.__lt1010msgs || []).filter(m => m && m.type === 'lt41-navigate').length);
      assert.equal(after, before, '화면 이동 요청은 늘지 않는다');
    } finally { await close1010(h); }
  } finally { await browser.close(); }
});

test('#1010 숫자 두 줄 — 순간 N / 모아둔 순간 M이 겹치지 않고 각자 눌린다(#1087)', { skip: REQUIRE1010 ? false : skip1010, timeout: 180000 }, async () => {
  if (skip1010) assert.fail(skip1010);
  const browser = await chromium1010.launch({ headless: true });
  try {
    const h = await boot1010(browser, { mix: true });
    try {
      const line = await h.frame.locator('.home-action-group:has([data-do="moments"]) .home-count').evaluate(el => {
        const rows = [...el.querySelectorAll('.home-count-line')];
        return {
          text: rows.map(row => row.textContent.trim()),
          buttons: rows.map(row => !!row.querySelector('button')),
          gap: rows.length === 2 ? rows[1].getBoundingClientRect().top - rows[0].getBoundingClientRect().bottom : null
        };
      });
      assert.equal(line.text.length, 2, '숫자는 두 줄: ' + JSON.stringify(line));
      assert.match(line.text[0], /^순간 \d+$/, '첫 줄 ' + line.text[0]);
      assert.match(line.text[1], /^모아둔 순간 \d+$/, '둘 줄 ' + line.text[1]);
      assert.deepEqual(line.buttons, [true, true], '두 숫자 모두 단추다');
      assert.ok(line.gap >= 0, '두 줄이 겹치지 않는다: ' + JSON.stringify(line));
    } finally { await close1010(h); }
  } finally { await browser.close(); }
});

// #1893: 좁은 화면에서 바닥 링크는 공통 메뉴로 연다.
test('#1010 390 본문 링크 — 바닥에는 없고 공통 메뉴에 있으며 ＋ 단추와 겹치지 않는다', { skip: REQUIRE1010 ? false : skip1010, timeout: 180000 }, async () => {
  if (skip1010) assert.fail(skip1010);
  const browser = await chromium1010.launch({ headless: true });
  try {
    const h = await boot1010(browser, { width: 390 });
    try {
      const links = await h.page.evaluate(() => {
        const row = document.querySelector('.home-links');
        const items = [...row.querySelectorAll('.feedback-link')].map(el => {
          const r = el.getBoundingClientRect();
          return { label: el.textContent, visible: r.width > 0 && r.height > 0, top: r.top, bottom: r.bottom, left: r.left, right: r.right };
        });
        const rowRect = row.getBoundingClientRect();
        const fab = document.getElementById('mobile-add');
        const fr = fab?.getBoundingClientRect();
        const fabVisible = !!fr && fr.width > 0;
        const overlap = fabVisible && items.some(i => i.visible && i.right > fr.left && i.top < fr.bottom && i.bottom > fr.top);
        return { items, rowH: Math.round(rowRect.height), rowTop: Math.round(rowRect.top), viewportH: innerHeight, fabVisible, fabLeft: fr ? Math.round(fr.left) : null, overlap, rowRight: Math.round(rowRect.right) };
      });
      assert.deepEqual(links.items.filter(item=>item.visible),[]);
      assert.equal(links.rowH,0);
      await h.page.locator('#mobile-more').click();
      const menu=h.page.locator('#header-overflow');
      for(const name of ['새 소식','공지','의견 보내기','개인정보 처리방침','이용약관'])
        assert.match(await menu.innerText(),new RegExp(name));
      assert.ok(!links.overlap, '링크 줄이 오른쪽 아래 ＋ 단추와 겹치지 않는다');
      assert.ok(!links.fabVisible, '첫 화면에서는 ＋가 가운데만 남는다(#1084)');
      if (links.fabVisible) assert.ok(links.rowRight <= links.fabLeft, `링크 줄이 ＋ 단추 왼쪽 끝(${links.fabLeft}px)을 넘지 않는다(끝 ${links.rowRight}px)`);
    } finally { await close1010(h); }
  } finally { await browser.close(); }
});

// 이슈 1018: 떠다니는 카드는 셸 바닥 링크 줄·새 소식 카드 자리를 지나가지 않는다(가드 확장 — 가운데 구역과 같은 방식).
// 판정: 1440·1920 × 밤·정원, 움직임 켬, 3초 동안 0.5초 간격 7회 — 보이는 카드(숨김 제외)×링크 글자 상자·링크 줄·새 소식 카드 교차 0.
// 빈손 통과 방지: 각 카드를 한 바퀴 중 바닥 자리를 가장 많이 겹치는 위상에 놓고 잰다(궤도 경로가 실제로 자리를 지나는지 단정).
const SAMPLE1018 = () => {
  const root = document.getElementById('orbit')?.shadowRoot;
  const all = root ? [...root.querySelectorAll('button.card')] : [];
  // #1086: 숨은 버튼의 이전 좌표가 아니라 실제 그림판의 투영 모서리를 읽는다.
  const hook = window.__LT_ORBIT_TEST__, poses = hook.poses(), rasters = hook.rasterStats();
  const origin = root.querySelector('.app').getBoundingClientRect();
  const rectOf = c => {
    const i = all.indexOf(c), p = poses[i], s = rasters[i];
    if (!p || !s) return null;
    const xs = [], ys = [];
    for (const x of [-s.guardW/2, s.guardW/2]) for (const y of [-s.guardH/2, s.guardH/2]) {
      const u=x+p.fx, v=y+p.fy, q=1-(p.zx*u+p.zy*v)/1200;
      xs.push(origin.left+p.ox+(p.px+p.A*u+p.C*v)/q);
      ys.push(origin.top+p.oy+(p.py+p.B*u+p.D*v)/q);
    }
    return { l: Math.min(...xs), t: Math.min(...ys), r: Math.max(...xs), b: Math.max(...ys) };
  };
  const visible = all.filter((c,i) => { const cs = getComputedStyle(c); return poses[i] && rasters[i] && !poses[i].hidden && cs.display !== 'none' && cs.visibility !== 'hidden' && !c.classList.contains('off'); });
  const shell = parent.document;
  const fr = frameElement?.getBoundingClientRect(); const ox = fr?.left || 0, oy = fr?.top || 0;
  const vis = el => { if (!el) return null; const cs = parent.getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') return null; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? { l: r.left - ox, t: r.top - oy, r: r.right - ox, b: r.bottom - oy } : null; };
  const links = [...shell.querySelectorAll('.home-links a,.home-links button')].map(vis).filter(Boolean);
  const row = vis(shell.querySelector('.home-links'));
  const updates = vis(shell.getElementById('updates-card'));
  const zones = [...links, ...(row ? [row] : []), ...(updates ? [updates] : [])];
  const hit = (a, b) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
  let pairs = 0, maxArea = 0;
  for (const c of visible.map(rectOf)) for (const z of zones) { const a = hit(c, z); if (a > 0) { pairs++; maxArea = Math.max(maxArea, a); } }
  const track = all.find(c => !c.classList.contains('off'));
  const first = track ? rectOf(track) : null;
  return { visible: visible.length, links: links.length, updates: !!updates, pairs, maxArea: Math.round(maxArea), firstCenter: first ? [Math.round((first.l + first.r) / 2), Math.round((first.t + first.b) / 2)] : null };
};

test('#1018 떠다니는 카드는 바닥 링크 줄·새 소식 카드 자리를 지나가지 않는다(1440·1920 × 밤·정원, 움직임 켬, 3초×0.5초)', { skip: REQUIRE1010 ? false : skip1010, timeout: 300000 }, async () => {
  if (skip1010) assert.fail(skip1010);
  const browser = await chromium1010.launch({ headless: true });
  try {
    for (const theme of ['night', 'garden']) for (const width of [1440, 1920]) {
      const h = await boot1010(browser, { width, theme, motion: true, returning: true });
      try {
        await h.frame.waitForFunction(() => { const r = document.getElementById('orbit')?.shadowRoot; return r && window.__LT_ORBIT_TEST__?.canvasReady() && [...r.querySelectorAll('button.card')].some(c => !c.classList.contains('off') && getComputedStyle(c).display !== 'none'); }, null, { timeout: 20000 });
        // 새 소식 카드는 안내 줄 큐(#353)를 탄다 — 토스트가 먼저 떠 있으면 카드 글자가 차 있어도
        // 큐가 풀릴 때까지 숨겨진다. 궤도 준비 시각부터 재지 않고 카드 글자 → 보이는 순서로 기다린다.
        // #2549(12-11 실측): 글자(20초)·보임(15초) 고정 마감이 무거운 실행기에서 글자가 차기 전에 끊겼다.
        // 기다리는 상태는 하나로 합친다 — 글자가 차 있고 큐를 통과해 실제로 보이는 카드. 기대는 그대로다.
        const updatesCardState = () => h.page.evaluate(() => {
          const c = document.getElementById('updates-card');
          const t = document.getElementById('updates-card-text');
          const toast = document.getElementById('toast');
          return { hidden: c?.hidden ?? null, width: c?.getBoundingClientRect().width || 0, text: t?.textContent || '', toastHidden: toast?.hidden ?? null };
        }).catch(() => null);
        try {
          await h.page.waitForFunction(() => { const c = document.getElementById('updates-card'); const t = document.getElementById('updates-card-text'); return c && !c.hidden && c.getBoundingClientRect().width > 0 && t && t.textContent.trim().length > 0; }, null, { timeout: 60000 });
        } catch { assert.fail(`${width}·${theme}: 새 소식 카드가 보이기를 기다렸지만 상태 ${JSON.stringify(await updatesCardState())}`); }
        await h.page.waitForTimeout(1200);
        const crossed = await h.frame.evaluate(() => {
          const root = document.getElementById('orbit').shadowRoot;
          const cards = [...root.querySelectorAll('button.card')].filter(c => !c.classList.contains('off') && getComputedStyle(c).display !== 'none');
          const shell = parent.document;
          const fr = frameElement?.getBoundingClientRect(); const ox = fr?.left || 0, oy = fr?.top || 0;
          const zoneOf = el => { if (!el) return null; const r = el.getBoundingClientRect(); return r.width > 0 ? { l: r.left - ox - 12, t: r.top - oy - 12, r: r.right - ox + 12, b: r.bottom - oy + 12 } : null; };
          const zones = [zoneOf(shell.querySelector('.home-links')), zoneOf(shell.getElementById('updates-card'))].filter(Boolean);
          const rectOf = c => { const inner = c.querySelector('.surface img') || c.querySelector('.surface') || c; const r = inner.getBoundingClientRect(); let k = 1; const t = getComputedStyle(inner).transform; if (t && t !== 'none') { const m = t.match(/^matrix\(([^)]+)\)/); if (m) { const v = m[1].split(',').map(Number); k = Math.hypot(v[0], v[1]) || 1; } } const cx = r.left + r.width / 2, cy = r.top + r.height / 2, w = r.width / k, h = r.height / k; return { l: cx - w / 2, t: cy - h / 2, r: cx + w / 2, b: cy + h / 2 }; };
          const hit = (a, b) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
          let maxCross = 0;
          for (const c of cards) {
            // #1086: lt-orbit은 WAAPI 애니메이션이 아니라 rAF에서 transform을 직접 쓴다.
            // 실제 그리기 경로(테스트용 seek)로 진행률 0~1을 훑어 궤도 경로의 최대 교차를 잰다.
            if (!window.__LT_ORBIT_TEST__) continue;
            let best = 0;
            for (let k = 0; k < 48; k++) {
              window.__LT_ORBIT_TEST__.seek(k / 48);
              const r = rectOf(c);
              const area = zones.reduce((n, z) => n + hit(r, z), 0);
              if (area > best) best = area;
            }
            maxCross = Math.max(maxCross, best);
          }
          window.__LT_ORBIT_TEST__.restore();
          return maxCross;
        });
        assert.ok(crossed > 0, `${width}·${theme}: 궤도 경로가 바닥 자리를 지난다(최대 교차 ${Math.round(crossed)}px²) — 빈손 통과가 아니다`);
        // 위상을 바꾼 뒤 가드가 카드 숨김 클래스를 반영하고 글꼴·그림이 그려질 때까지 기다린다.
        await h.page.evaluate(() => document.fonts.ready);
        await h.frame.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
        await h.page.waitForTimeout(150);
        const samples = [];
        for (let i = 0; i < 7; i++) { samples.push(await h.frame.evaluate(SAMPLE1018)); if (i < 6) await h.page.waitForTimeout(500); }
        assert.ok(samples.every(s => s.visible > 0), "매 표본에서 실제 카드가 보인다");
        const totalPairs = samples.reduce((n, s) => n + s.pairs, 0);
        const moved = samples[0].firstCenter && samples[6].firstCenter && Math.hypot(samples[0].firstCenter[0] - samples[6].firstCenter[0], samples[0].firstCenter[1] - samples[6].firstCenter[1]) > 3;
        console.log('#1018', width, theme, JSON.stringify({ crossed: Math.round(crossed), perSample: samples.map(s => s.pairs), visible: samples.map(s => s.visible), links: samples[0].links, updates: samples[0].updates, moved }));
        assert.ok(samples.every(s => s.links === 5 && s.updates), `${width}·${theme}: 바닥 링크 5개·새 소식 카드가 보이는 자리에서 잰다: ${JSON.stringify(samples[0])}`);
        assert.ok(moved, `${width}·${theme}: 움직임이 켜져 있다(3초 동안 카드 중심이 움직인다)`);
        assert.equal(totalPairs, 0, `${width}·${theme}: 3초×0.5초 간격 보이는 카드×바닥 자리 교차 ${totalPairs}쌍(최대 ${Math.max(...samples.map(s => s.maxArea))}px²)`);
      } finally { await close1010(h); }
    }
  } finally { await browser.close(); }
});

// #1026 E: 기존 사용자가 화면을 열 때 example.mjs(1MB 예시 데이터)를 요청하지 않는다.
// 실제 네트워크 요청 URL을 세는 동작 검사(소스 글자 검사 아님). 로그아웃 예시는 이번에 바꾸지 않는다.
test('기존 사용자 첫 화면·책·보드·지도·서재 — example.mjs 요청 0', { skip: skip1010 || !REQUIRE1010 ? skip1010 || 'LT_HOME_1010_REQUIRE=1 일 때 실행' : false, timeout: 180000 }, async () => {
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium1010.launch({ headless: true });
  try {
    for (const hash of ['', '#my/book', '#my/board', '#my/network', '#my/shelf']) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
      const trees = [treeMix1010({ subject: '좋아하는 순간들', count: 6 })];
      const workspace = { revision: 1, state: { version: 1, trees, prefs: {} }, subject: 'visual-audit-fake', writeSubjectBound: true, savedAt: '2026-11-20T00:00:00.000Z' };
      const requested = [];
      await ctx.route('**/*', route => {
        const u = new URL(route.request().url());
        requested.push(u.pathname.split('/').pop() || u.pathname);
        if (u.origin !== base) return u.hostname === 'i.ytimg.com' ? THUMB(route) : route.abort();
        if (u.pathname === '/api/workspace') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) });
        if (u.pathname.startsWith('/api/')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' });
        return route.continue();
      });
      const page = await ctx.newPage();
      await page.goto(`${base}/v41/?account=1${hash}`, { waitUntil: 'load', timeout: 60000 });
      await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
      await page.waitForTimeout(1500);
      const exampleRequests = requested.filter(f => f === 'example.mjs');
      assert.equal(exampleRequests.length, 0, `${hash || '#home'}: 예시 데이터 요청 ${exampleRequests.length}건 — 기존 사용자 화면에서는 0이어야 한다`);
      console.log('EXAMPLE_REQUESTS', hash || '#home', JSON.stringify({ example: exampleRequests.length, total: requested.length }));
      await ctx.close();
    }
  } finally { await browser.close(); await new Promise(ok => server.close(ok)); }
});

// #1026 E 2단계: 창 전용 모듈을 동적으로 받아도 여는 단추의 첫 클릭이 사라지지 않는다(동작 검사).
test('지연 창 모듈 — 정리·태그 첫 클릭으로 창이 열린다', { skip: skip1010 || !REQUIRE1010 ? skip1010 || 'LT_HOME_1010_REQUIRE=1 일 때 실행' : false, timeout: 180000 }, async () => {
  const browser = await chromium1010.launch({ headless: true });
  try {
    for (const [action, panelId, pickInbox] of [['tags', 'tag-panel', false], ['cleanup', 'cleanup-panel', true]]) {
      const h = await boot1010(browser, { member: true, mix: true, width: 1440 });
      try {
        if (pickInbox) {
          await clickToolbarTreeChoice(h.page);
          await h.page.waitForFunction(() => !document.getElementById('tree-popover')?.hidden, null, { timeout: 10000 });
          await h.page.locator('#tree-popover [data-tree-id]').first().click();
          await h.page.waitForTimeout(700);
        }
        await clickToolbarTreeChoice(h.page);
        await h.page.waitForFunction(() => !document.getElementById('tree-popover')?.hidden, null, { timeout: 10000 });
        const btn = h.page.locator(`#tree-popover [data-tree-action="${action}"]`);
        await btn.waitFor({ state: 'visible', timeout: 10000 });
        await btn.click();
        await h.page.waitForFunction(id => { const d = document.getElementById(id); return d && d.open && !d.hidden && d.getBoundingClientRect().width > 0; }, panelId, { timeout: 15000 });
        assert.equal(await h.page.locator(`#${panelId}`).evaluate(d => d.open), true, `${action}: 첫 클릭으로 창이 열렸다`);
        console.log('LAZY_PANEL_OPEN', action, panelId);
      } finally { await close1010(h); }
    }
  } finally { await browser.close(); }
});

// #1942 30번: '어떻게 쓰나요' 창도 다른 창과 같은 44px 동그라미 × 닫기를 쓴다('닫기 ×' 72×44 알약이었다).
// 순간이 있는 회원에게는 '첫 순간 추가' 대신 '순간 추가'를 보이고, 누르면 로그인 안내가 아니라 순간 추가 창이 열린다.
test('#1942 30번 어떻게 쓰나요 — 닫기는 44 동그라미 ×, 순간이 있으면 순간 추가 창(1440·390)', { skip: REQUIRE1010 ? false : skip1010, timeout: 180000 }, async () => {
  if (skip1010) assert.fail(skip1010);
  const browser = await chromium1010.launch({ headless: true });
  try {
    for (const width of [1440, 390]) {
      const h = await boot1010(browser, { width });
      try {
        const logins = [];
        h.page.on('request', (r) => { if (new URL(r.url()).pathname.startsWith('/auth/login')) logins.push(r.url()); });
        await h.page.evaluate(() => document.getElementById('account-guide').click());
        const panel = h.frame.locator('#guidePanel');
        await panel.waitFor({ state: 'visible', timeout: 10000 });
        const m = await panel.evaluate((d) => {
          const close = d.querySelector('.close'), cta = d.querySelector('[data-do=guide-new]');
          const r = close.getBoundingClientRect(), p = d.getBoundingClientRect();
          return { text: close.textContent.trim(), w: Math.round(r.width), h: Math.round(r.height), radius: getComputedStyle(close).borderTopLeftRadius, right: Math.round(p.right - r.right), top: Math.round(r.top - p.top), cta: cta.textContent.trim() };
        });
        assert.equal(m.text, '×', `${width}: 닫기 글자는 ×(${m.text})`);
        assert.ok(m.w === 44 && m.h === 44, `${width}: 닫기 44×44(${m.w}×${m.h})`);
        assert.equal(m.radius, '50%', `${width}: 닫기는 동그라미(${m.radius})`);
        assert.ok(m.right <= 24 && m.top <= 24, `${width}: 닫기는 창 오른쪽 위(오른쪽 ${m.right}·위 ${m.top})`);
        assert.equal(m.cta, '순간 추가', `${width}: 순간 7개 회원의 주 단추는 순간 추가(${m.cta})`);
        await panel.locator('[data-do=guide-new]').click();
        await h.page.waitForFunction(() => document.getElementById('write-panel')?.open === true, null, { timeout: 10000 });
        assert.deepEqual(logins, [], `${width}: 로그인한 회원을 로그인 안내로 보내지 않는다`);
      } finally { await close1010(h); }
    }
  } finally { await browser.close(); }
});

// #2372: 처음 온 팬 안내의 순수 판정 — 대상(트리 없음·순간 0~2개)·진행 줄·'나중에' 7일 숨김.
const treeWith2372 = count => ({ id: 't' + count, moments: Array.from({ length: count }, (_, i) => ({ id: 'm' + i })) });
const NOW2372 = Date.parse('2026-12-09T00:00:00.000Z');

test('#2372 순간 합 — 트리 없음과 빈 트리는 0, 여러 트리를 더한다', () => {
  assert.equal(totalMomentCount([]), 0);
  assert.equal(totalMomentCount(null), 0);
  assert.equal(totalMomentCount(undefined), 0);
  assert.equal(totalMomentCount([treeWith2372(0)]), 0);
  assert.equal(totalMomentCount([treeWith2372(1), treeWith2372(1)]), 2);
  assert.equal(totalMomentCount([treeWith2372(2), treeWith2372(1)]), 3);
  assert.equal(totalMomentCount([{ moments: null }, {}, treeWith2372(2)]), 2);
});

test('#2372 대상 판정 — 순간 0개와 1개는 보이고 2개는 보이지 않는다', () => {
  const base = { owned: true, source: 'server', now: NOW2372 };
  assert.deepEqual(firstTreeGuideState({ ...base, trees: [] }), { wanted: true, momentCount: 0, target: 2, snoozed: false, candidateTreeId: '' });
  assert.equal(firstTreeGuideState({ ...base, trees: [treeWith2372(0)] }).wanted, true);
  assert.equal(firstTreeGuideState({ ...base, trees: [treeWith2372(1)] }).wanted, true);
  const two = firstTreeGuideState({ ...base, trees: [treeWith2372(2)] });
  assert.equal(two.wanted, false);
  assert.equal(two.momentCount, 2);
  assert.equal(firstTreeGuideState({ ...base, trees: [treeWith2372(1), treeWith2372(1)] }).wanted, false);
  assert.equal(firstTreeGuideState({ ...base, trees: [treeWith2372(3)] }).wanted, false);
  assert.equal(firstTreeGuideState({ ...base, trees: [treeWith2372(4)] }).wanted, false);
});

test('#2372 대상 판정 — 로그아웃·예시·공유는 보이지 않는다', () => {
  assert.equal(firstTreeGuideState({ owned: false, source: 'server', trees: [], now: NOW2372 }).wanted, false);
  assert.equal(firstTreeGuideState({ owned: true, source: 'example', trees: [], now: NOW2372 }).wanted, false);
  assert.equal(firstTreeGuideState({ owned: true, source: 'share', trees: [], now: NOW2372 }).wanted, false);
  assert.equal(firstTreeGuideState({ owned: true, source: '', trees: [], now: NOW2372 }).wanted, false);
});

test('#2372 진행 줄 — 순간 n/2', () => {
  assert.equal(progressText(0), '순간 0/2');
  assert.equal(progressText(1), '순간 1/2');
  assert.equal(progressText(2), '순간 2/2');
  assert.equal(progressText(3), '순간 2/2');
  assert.equal(progressText(9), '순간 2/2');
  assert.equal(progressText(-1), '순간 0/2');
  assert.equal(FIRST_TREE_GUIDE_TARGET, 2);
});

test('#2372 나중에 숨김 — 7일 동안 숨고 지난 뒤 다시 보인다', () => {
  const store = new Map();
  const storage = {
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, value),
    removeItem: key => store.delete(key),
  };
  const { until, stored } = snoozeFirstTreeGuide(storage, NOW2372);
  assert.equal(stored, true);
  assert.equal(until, NOW2372 + FIRST_TREE_GUIDE_MS);
  assert.equal(FIRST_TREE_GUIDE_MS, 7 * 24 * 60 * 60 * 1000);
  assert.equal(store.get(FIRST_TREE_GUIDE_SNOOZE_KEY), String(until));
  assert.equal(readSnoozedUntil(storage), until);
  const base = { owned: true, source: 'server', trees: [treeWith2372(1)] };
  assert.equal(firstTreeGuideState({ ...base, snoozedUntil: readSnoozedUntil(storage), now: NOW2372 + 1 }).wanted, false);
  assert.equal(firstTreeGuideState({ ...base, snoozedUntil: readSnoozedUntil(storage), now: until - 1 }).wanted, false);
  assert.equal(firstTreeGuideState({ ...base, snoozedUntil: readSnoozedUntil(storage), now: until }).wanted, true);
  assert.equal(firstTreeGuideState({ ...base, snoozedUntil: readSnoozedUntil(storage), now: until + 1000 }).wanted, true);
  assert.equal(firstTreeGuideState({ ...base, trees: [treeWith2372(3)], snoozedUntil: until, now: NOW2372 + 1 }).wanted, false);
  assert.equal(clearFirstTreeGuideSnooze(storage), true);
  assert.equal(readSnoozedUntil(storage), 0);
});

test('#2372 저장소가 막히면 숨김을 주장하지 않는다', () => {
  const blocked = {
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('blocked'); },
    removeItem() { throw new Error('blocked'); },
  };
  assert.equal(readSnoozedUntil(blocked), 0);
  const result = snoozeFirstTreeGuide(blocked, NOW2372);
  assert.equal(result.stored, false);
  assert.equal(result.until, NOW2372 + FIRST_TREE_GUIDE_MS);
  assert.equal(clearFirstTreeGuideSnooze(blocked), false);
  assert.equal(readSnoozedUntil(null), 0);
  assert.equal(readSnoozedUntil({ getItem: () => '쓰레기' }), 0);
});

// ── 좁은·낮은 화면의 한 줄 안내(#2372 후속) ──────────────────────────────
// 360 이하 폭·520 이하 높이에서는 카드 전체가 숨겨져 처음 온 팬이 아무 안내도 받지 못했다.
// 이제는 한 줄 안내와 '첫 트리 만들기' 단추만 보이고, 단추를 누르면 기존 카드(세 입구)로 펼쳐진다.
function guideTree2372(count) {
  const input = (i) => ({ subject: '한 개', title: '시험 순간 ' + (i + 1), date: '2026-11-' + String(i + 1).padStart(2, '0'), emotion: '설렘', note: '화면 확인용 가짜 기록' });
  const clock = (i) => '2026-11-' + String(i + 1).padStart(2, '0') + 'T00:00:00.000Z';
  let t = createTree(input(0), clock(0));
  for (let i = 1; i < count; i++) t = addMoment(t, input(i), t.moments[0].id, clock(i));
  return t;
}

async function bootGuide2372(browser, { width, height, theme }) {
  const server = await serve({}, { port: Number(process.env.LT_TEST_PORT) || 0 });
  const base = 'http://127.0.0.1:' + server.address().port;
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
  await ctx.addInitScript((th) => {
    try {
      localStorage.setItem('lt41.theme', th);
      localStorage.setItem('lt41.updatesSeen', '999.0.0');
      localStorage.setItem('lt41.tips.firstTree', '1');
    } catch {}
  }, theme);
  const workspace = { revision: 1, state: { version: 1, trees: [guideTree2372(1)], prefs: {} }, subject: 'guide-2372-fake', writeSubjectBound: true, savedAt: '2026-12-09T00:00:00.000Z' };
  await ctx.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== base) return route.abort();
    if (u.pathname === '/api/workspace') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) });
    if (u.pathname === '/api/account') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, subject: 'guide-2372-fake' }) });
    if (u.pathname.startsWith('/api/')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' });
    return route.continue();
  });
  const page = await ctx.newPage();
  await page.goto(base + '/v41/?account=1#home', { waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.dataset.ltAuthPhase === 'ready' && document.body.dataset.member === 'in', null, { timeout: 20000 });
  const frameLocator = page.frameLocator('#view');
  await frameLocator.locator('.center .actions').waitFor({ state: 'visible', timeout: 15000 });
  return { server, ctx, page, frameLocator };
}

const guideOverlapVideo2372 = (page) => page.evaluate(() => {
  const f = document.getElementById('view'), sr = f?.contentDocument?.querySelector('#orbit')?.shadowRoot, fr = f.getBoundingClientRect();
  const boxesOf = sel => [...(sr?.querySelectorAll(sel) || [])].filter(e => e.getClientRects().length).map(e => { const b = e.getBoundingClientRect(); return { l: b.left + fr.left, t: b.top + fr.top, r: b.right + fr.left, b: b.bottom + fr.top }; });
  const guide = boxesOf('#lt-first-tree-guide')[0];
  if (!guide) return -1;
  const hit = (a, z) => Math.max(0, Math.min(a.r, z.r) - Math.max(a.l, z.l)) * Math.max(0, Math.min(a.b, z.b) - Math.max(a.t, z.t));
  return [...boxesOf('.card.video,.recent-card,.recent-media')].reduce((n, z) => n + hit(guide, z), 0);
});

test('#2372 좁은·낮은 화면에서는 한 줄 안내와 단추만 보이고 눌러 펴면 기존 카드가 열린다', { skip: REQUIRE1010 ? false : skip1010, timeout: 300000 }, async () => {
  if (skip1010) assert.fail(skip1010);
  const browser = await chromium1010.launch({ headless: true });
  try {
    for (const { width, height, compact } of [
      { width: 360, height: 640, compact: true },
      { width: 844, height: 390, compact: true },
      { width: 1440, height: 900, compact: false }
    ]) {
      const tag = `#2372 ${width}×${height}`;
      const h = await bootGuide2372(browser, { width, height, theme: 'night' });
      try {
        const card = h.frameLocator.locator('#lt-first-tree-guide');
        await card.waitFor({ state: 'visible', timeout: 15000 });
        assert.equal(await guideOverlapVideo2372(h.page), 0, tag + ': 영상 카드와 겹치지 않는다');
        if (compact) {
          await card.locator('.lt-first-tree-compact').waitFor({ state: 'visible', timeout: 15000 });
          assert.equal(await card.locator('.lt-first-tree-row').first().isVisible().catch(() => false), false, tag + ': 접힌 상태에서는 세 입구가 보이지 않는다');
          const cta = card.locator('.lt-first-tree-cta');
          await cta.scrollIntoViewIfNeeded();
          const box = await cta.boundingBox();
          assert.ok(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height, tag + ': 첫 트리 만들기 단추가 화면 안에 있다 ' + JSON.stringify(box));
          await cta.click();
          await card.locator('.lt-first-tree-row[data-act="easy"]').waitFor({ state: 'visible', timeout: 15000 });
          assert.equal(await guideOverlapVideo2372(h.page), 0, tag + ': 펼친 뒤에도 영상 카드와 겹치지 않는다');
          if (width === 360) {
            await card.locator('.lt-first-tree-row[data-act="easy"]').click();
            await h.page.waitForSelector('#write-panel[open]', { timeout: 15000 });
          }
        } else {
          assert.equal(await card.locator('.lt-first-tree-compact').isVisible().catch(() => false), false, tag + ': 넓은 화면에서는 한 줄 안내가 보이지 않는다');
          assert.equal(await card.locator('.lt-first-tree-row').first().isVisible(), true, tag + ': 넓은 화면에서는 카드가 그대로 보인다');
        }
      } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
    }
  } finally { await browser.close(); }
});

// ── #2372 2개 기준(2026-12-10 대표 결정) ──────────────────────────────
test('#2372 최소 순간 수 상수 하나 — DISCOVER_MIN_MOMENTS=2이고 안내 목표와 같다', async () => {
  const guide = await import('../public/v41/first-tree-guide.mjs');
  assert.equal(guide.DISCOVER_MIN_MOMENTS, 2);
  assert.equal(guide.FIRST_TREE_GUIDE_TARGET, guide.DISCOVER_MIN_MOMENTS);
});

test('#2372 진행 줄 — 순간 n/2', () => {
  assert.equal(progressText(0), '순간 0/2');
  assert.equal(progressText(1), '순간 1/2');
  assert.equal(progressText(2), '순간 2/2');
  assert.equal(progressText(9), '순간 2/2');
});

test('#2372 알림 대상 후보 — 순간 2개인 트리만 고르고 1+1로는 고르지 않는다', () => {
  const base = { owned: true, source: 'server', now: NOW2372 };
  const one = firstTreeGuideState({ ...base, trees: [treeWith2372(1)] });
  assert.equal(one.wanted, true);
  assert.equal(one.candidateTreeId, '');
  const two = firstTreeGuideState({ ...base, trees: [treeWith2372(2)] });
  assert.equal(two.wanted, false);
  assert.equal(two.candidateTreeId, 't2');
  const split = firstTreeGuideState({ ...base, trees: [treeWith2372(1), { id: 'u1', moments: [{ id: 'x' }] }] });
  assert.equal(split.wanted, false);
  assert.equal(split.candidateTreeId, '');
});

test('#2372 알림 기록 — 한 번 보내면 기기에 남고 저장소가 막혀도 안전하다', async () => {
  const guide = await import('../public/v41/first-tree-guide.mjs');
  const store = new Map();
  const storage = {
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, value),
    removeItem: key => store.delete(key),
  };
  assert.equal(guide.readFirstTreeGuideNotified(storage), 0);
  const marked = guide.markFirstTreeGuideNotified(storage, NOW2372);
  assert.equal(marked.stored, true);
  assert.equal(guide.readFirstTreeGuideNotified(storage), NOW2372);
  const blocked = {
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('blocked'); },
    removeItem() { throw new Error('blocked'); },
  };
  assert.equal(guide.readFirstTreeGuideNotified(blocked), 0);
  assert.equal(guide.markFirstTreeGuideNotified(blocked, NOW2372).stored, false);
});

test('#2372 첫 트리 알림 판정 — 기준을 처음 넘는 순간에만 한 번', async () => {
  const guide = await import('../public/v41/first-tree-guide.mjs');
  const base = { owned: true, source: 'server', now: NOW2372 };
  const at = (trees) => guide.firstTreeGuideState({ ...base, trees });
  const two = at([treeWith2372(2)]);
  // 셸을 켠 뒤 첫 판정(기준선)은 알리지 않는다 — 처음부터 기준 이상인 계정 보호.
  assert.equal(guide.firstTreeNoticeDue({ prevCount: null, state: two, notifiedAt: 0 }), false);
  // 1개에서 2개로 처음 닿으면 한 번.
  assert.equal(guide.firstTreeNoticeDue({ prevCount: 1, state: two, notifiedAt: 0 }), true);
  assert.equal(guide.firstTreeNoticeDue({ prevCount: 0, state: two, notifiedAt: 0 }), true);
  // 이미 알렸으면 다시 띄우지 않는다.
  assert.equal(guide.firstTreeNoticeDue({ prevCount: 1, state: two, notifiedAt: NOW2372 }), false);
  // 3개째(이미 기준 이상에서 담기)는 알리지 않는다.
  assert.equal(guide.firstTreeNoticeDue({ prevCount: 2, state: at([treeWith2372(3)]), notifiedAt: 0 }), false);
  // 아직 기준 미만이면 알리지 않는다.
  assert.equal(guide.firstTreeNoticeDue({ prevCount: 0, state: at([treeWith2372(1)]), notifiedAt: 0 }), false);
  // 1+1로 순간 합만 기준에 닿고 한 트리가 2개가 아니면 알리지 않는다.
  assert.equal(guide.firstTreeNoticeDue({ prevCount: 1, state: at([treeWith2372(1), { id: 'u1', moments: [{ id: 'x' }] }]), notifiedAt: 0 }), false);
  // #2933: 내 트리 알림은 로그인한 본인 서버 작업공간에서만. 손님·방문 공유 화면은 알리지 않는다.
  assert.equal(guide.firstTreeNoticeDue({ prevCount: 0, state: two, notifiedAt: 0, owned: false, source: 'server' }), false, '로그아웃은 알리지 않는다');
  assert.equal(guide.firstTreeNoticeDue({ prevCount: 0, state: two, notifiedAt: 0, owned: false, source: 'share' }), false, '손님 방문은 알리지 않는다');
  assert.equal(guide.firstTreeNoticeDue({ prevCount: 0, state: two, notifiedAt: 0, owned: true, source: 'share' }), false, '로그인한 방문(share)도 알리지 않는다');
  assert.equal(guide.firstTreeNoticeDue({ prevCount: 0, state: two, notifiedAt: 0, owned: true, source: 'server' }), true, '본인 서버 작업공간 0→2는 알린다');
});

// #2542 보충(대표 지적 12-11 06:27): 첫 화면 숫자 두 줄 사이가 한 줄 높이만큼 벌어지지 않고 한 덩어리로 보인다.
// 누름 영역 44px는 유지하되 글자 줄 간격만 좁힌다(행 겹침 없음). 1440·390 × 밤·정원.
test('#2542 첫 화면 숫자 두 줄 간격 — 글자 간격 좁고 누름 영역 44px 유지(1440·390 × 밤·정원)', { skip: REQUIRE1010 ? false : skip1010, timeout: 300000 }, async () => {
  if (skip1010) assert.fail(skip1010);
  const browser = await chromium1010.launch({ headless: true });
  try {
    for (const width of [1440, 390]) {
      for (const theme of ['night', 'garden']) {
        const h = await boot1010(browser, { width, mix: true, theme });
        try {
          await h.frame.waitForFunction(() => {
            const root = document.getElementById('orbit')?.shadowRoot;
            const el = root?.querySelector('.home-action-group:has([data-do="trees"]) .home-count');
            return el && !el.hidden && el.textContent.includes('내 트리');
          }, null, { timeout: 20000 });
          const m = await h.frame.locator('.home-action-group:has([data-do="trees"]) .home-count').evaluate(el => {
            const rows = [...el.querySelectorAll('.home-count-line')];
            const textBox = (row) => {
              const cells = [...(row?.querySelectorAll('.home-count-name,.home-count-value') || [])]
                .map(c => c.getBoundingClientRect()).filter(r => r.height > 0);
              if (!cells.length) return null;
              return { top: Math.min(...cells.map(r => r.top)), bottom: Math.max(...cells.map(r => r.bottom)) };
            };
            const box = (row) => row?.querySelector('.home-count-item')?.getBoundingClientRect() || null;
            const first = box(rows[0]), second = box(rows[1]);
            const t1 = textBox(rows[0]), t2 = textBox(rows[1]);
            return {
              rows: rows.length,
              texts: rows.map(row => row.textContent.trim()),
              heights: [first?.height || 0, second?.height || 0],
              overlap: first && second ? Math.max(0, first.bottom - second.top) : null,
              textGap: t1 && t2 ? t2.top - t1.bottom : null
            };
          });
          const tag = `${width} ${theme}`;
          assert.equal(m.rows, 2, tag + ' 숫자 줄은 두 줄: ' + JSON.stringify(m));
          assert.match(m.texts[0], /^내 트리 \d+$/, tag + ' 첫 줄은 내 트리 숫자');
          // 터치 기기는 누름 영역 44px, 마우스(pointer:fine)는 기존 설계(#2079)의 24px다 — 어느 쪽이든 줄이지 않는다.
          const coarse = await h.frame.evaluate(() => matchMedia('(pointer:coarse)').matches);
          const minTouch = coarse ? 44 : 24;
          assert.ok(m.heights.every(v => v >= minTouch), tag + ` 누름 영역 ${minTouch}px 유지(coarse=${coarse}): ` + JSON.stringify(m.heights));
          assert.equal(m.overlap, 0, tag + ' 두 줄 누름 영역이 겹치지 않는다');
          assert.ok(m.textGap !== null && m.textGap >= 0 && m.textGap <= 16, tag + ' 글자 줄 간격 16px 이하(한 덩어리): ' + m.textGap);
        } finally { await close1010(h); }
      }
    }
  } finally { await browser.close(); }
});
