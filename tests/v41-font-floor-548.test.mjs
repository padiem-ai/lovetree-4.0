import {runReadability2136} from './helpers/readability-2136.mjs';
import {closeAll,closeServer} from './helpers/close-all.mjs';
import { listenOnSafePort } from './helpers/safe-port.mjs';
import { bootMember, openView, scanText, neededRatio, scanHits } from './helpers/contrast-scan.mjs';
import { clickCommunityTab } from './helpers/community-tab.mjs';
// #548 — 화면마다 기준선(부수 글자 12px, 본문·안내·단추 13px)에 못 미치는 글자가 0개인지
// 실제 크롬으로 잰다. 홈·책·보드·지도는 화면 공통 검사기(#657, tests/v41-screen-audit.test.mjs)가
// 같은 규칙으로 밤·정원까지 함께 재므로, 여기서는 설정 창·순간 추가 창만 잰다.
// 잰다의 뜻: 화면에 실제로 그려진 글자의 computed font-size(그림자 DOM·안쪽 프레임 포함,
// display:none·visibility:hidden·opacity 0인 글자는 읽을 수 없으므로 제외).
// #1941: 같은 기준선(글자 12px)에 글자 대비(4.5:1, 큰 글자 3:1)를 더해, 밤·정원의 회원 화면(서재·트리 고르기·순간 찾기·서재 미리보기·보드·
// 둘러보기·설정)을 실제로 그려 재고 '고른 줄 체크·작은 머리글·AI 배지·순간 찾기 이름표·첫 댓글 안내·계정 첫 글자'가 기준을 넘는지 단정한다.
// 크롬(Playwright chromium)이 없는 곳에서는 건너뛴다 — CI(LT_FONT_FLOOR_REQUIRE=1)에서는 건너뜀을 실패로 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream, existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('../dist/', import.meta.url)));
const REQUIRE = process.env.LT_FONT_FLOOR_REQUIRE === '1';
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 글자 기준선 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 글자 기준선 시험을 건너뜀'; }

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };

async function serve() {
  const server = createServer(async (req, res) => {
    const clean = decodeURIComponent((req.url || '/').split('?')[0]);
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
  await listenOnSafePort(server, '127.0.0.1');
  return server;
}

// 화면에 그려진 글자(직접 텍스트 노드를 가진 요소)의 크기를 모은다. 그림자 DOM·안쪽 프레임까지.
const COLLECT = () => {
  const seen = new Map();
  const walk = (doc, tag) => {
    for (const el of doc.querySelectorAll('*')) {
      let hasText = false;
      for (const n of el.childNodes) if (n.nodeType === 3 && n.textContent.trim()) { hasText = true; break; }
      if (!hasText) { if (el.shadowRoot) walk(el.shadowRoot, tag); continue; }
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.fontSize) === 0) continue;
      // 보이지 않는 글자(opacity 0, 조상 포함)는 읽을 수 없으므로 제외한다.
      let op = 1, n = el;
      while (n) { op *= Number(getComputedStyle(n).opacity || 1); if (op === 0) break; n = n.parentElement; }
      if (op === 0) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      const px = parseFloat(cs.fontSize);
      // 단추 판정은 요소 자신이 단추일 때(카드 단추 안의 부수 마크까지 단추로 세면 안 된다).
      const interactive = /^(button|a)$/i.test(el.tagName) || el.getAttribute('role') === 'button';
      const key = tag + '|' + px + '|' + (interactive ? 'i' : 't') + '|' + el.textContent.trim().slice(0, 30);
      if (!seen.has(key)) seen.set(key, { screen: tag, px, interactive, text: el.textContent.trim().replace(/\s+/g, ' ').slice(0, 40) });
      if (el.shadowRoot) walk(el.shadowRoot, tag);
    }
  };
  walk(document, '셸');
  for (const f of Array.from(window.frames)) { try { walk(f.document, '안:' + (f.name || f.location.pathname.split('/').pop())); } catch {} }
  return [...seen.values()];
};

test('#548 기준선: 설정·순간 추가 창(390·1440)에서 12px 미만 글자 0개, 단추 13px 미만 0개 — 나머지 화면은 #657 검사기가 잰다', { skip: REQUIRE ? false : skip, timeout: 420000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const offenders = [];
  try {
    for (const width of [390, 1440]) {
      const context = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 852 : 900 }, reducedMotion: 'reduce' });
      await context.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
      const page = await context.newPage();
      // 설정 창(셸 모달)과 순간 추가 창도 같은 기준선을 적용한다.
      await page.goto(`${base}/v41/#home`, { waitUntil: 'load' });
      await page.waitForTimeout(1800);
      for (const [name, id] of [['설정', 'account-settings'], ['순간 추가', 'write-panel']]) {
        // #548: 창이 아직 만들어지기 전에 showModal 을 부르면 'null 을 읽을 수 없다'로 시험이 통째로 멈춘다 —
        // 실제로 그렇게 실패했다(2026-11-14, 이 기계가 바쁠 때). 기다리는 시간을 늘리는 대신 창이 생길 때까지
        // 기다린다(재는 위치·기준은 그대로 — 12px·13px 도, 화면도 바꾸지 않는다).
        await page.waitForFunction((dialogId) => Boolean(document.getElementById(dialogId)), id, { timeout: 30000, polling: 100 });
        await page.evaluate((dialogId) => document.getElementById(dialogId).showModal(), id);
        await page.waitForTimeout(350);
        for (const row of await page.evaluate(COLLECT)) {
          if (row.px < 12 || (row.interactive && row.px < 13)) offenders.push({ 화면: `${width}-${name}`, ...row });
        }
        await page.keyboard.press('Escape');
        await page.waitForTimeout(150);
      }
      await context.close();
    }
  } finally { await browser.close(); server.close(); }
  assert.deepEqual(offenders, [], `기준선 미만 글자 ${offenders.length}건: ` + offenders.slice(0, 6).map(o => `${o.화면} ${o.px}px ${o.text}`).join(' · '));
});

// ---- #1941: 글자 대비 4.5:1 · 글자 12px (밤·정원 × 1440·390) ----
const NEEDS = [
  // [이름, 선택자 조각, 글자 조각(없으면 선택자만), 화면 이름 조각(없으면 어디서든)] — 화면에서 찾지 못하면 시험이 실패한다(헛통과 방지).
  ['트리 고르기 고른 줄 체크', 'tree-check', ''],
  ['트리 고르기 고른 줄 표지 글자', 'tree-cover-letter', ''],
  ['순간 찾기 이름표', 'shelf-find-label', ''],
  // #2235: 둘러보기 제목 위 안내 문장은 지웠다(CTO 결정). 찾을 글자가 없어 이 항목은 대비 검사에서 뺀다.
  ['둘러보기 카드 AI·순간 수 배지', 'community-cover-badge', ''],
  ['첫 댓글 안내', 'community-muted', '첫 댓글'],
  ['계정 첫 글자', 'account-initial', ''],
  ['순간 감상 AI 명예회원 배지', 'moments-ai', ''],
  ['서재 미리보기 장 목록 작은 글자', 'small', '', '서재 미리보기'],
  ['설정 작은 머리글', 'eyebrow', '계정'],
  // #1982: 이슈 밖에서 본 대비 미달(약관 링크·번호 원·표지 칸 글자·책 표지 제목·책 카드 아래 글)과 #1941 11번에 남았던 것(순간 목록 줄 아래 글·감정 칩 고른 칸).
  // 화면 이름은 그 화면에서만 맞도록 겹치지 않게 지었다(팝업 뒤 어둠막 아래 표본이 섞이지 않게).
  ['설정 약관 링크', 'policy-link', '', '설정 계정'],
  ['서재 미리보기 번호 원', 'span.num', '', '서재 미리보기'],
  ['서재 도구 줄 표지 칸 글자', 'lt-toolbar-tree-thumb', '', '서재 책장'],
  ['서재 이어 보기 표지 글자', 'resume-thumb-mark', '', '서재 책장'],
  // #1632·#2017: 표지 위에는 글자를 올리지 않는다 — 책 이름은 '서재 책 카드 아래 이름' 항목이 잰다
  ['서재 책 카드 아래 이름', 'book-card-meta-title', '', '서재 책장'],
  // #2017 채택 뒤 카드 아래 날짜는 한 칸이 아니라 두 칸이다(넓은 화면 meta-full, 휴대폰 meta-short).
  // 한 칸(.book-card-meta-date)에는 직접 글자가 없어 잴 수 없으므로, 실제 글자가 있는 두 칸을 각각 잰다.
  ['서재 책 카드 아래 날짜(넓은 화면)', 'meta-full', '', '서재 책장'],
  ['서재 책 카드 아래 날짜(휴대폰)', 'meta-short', '', '서재 책장'],
  ['보드 도구 줄 표지 칸 글자', 'lt-toolbar-tree-thumb', '', '보드'],
  ['보드 카드 아래 감정·날짜 줄', 'cardMeta', '', '보드'],
  ['지도 도구 줄 표지 칸 글자', 'lt-toolbar-tree-thumb', '', '지도 화면'],
  ['트리 도구 줄 표지 칸 글자', 'lt-toolbar-tree-thumb', '', '트리 화면'],
  ['책 도구 줄 표지 칸 글자', 'lt-toolbar-tree-thumb', '', '책 화면'],
  ['순간 목록 줄 아래 글', 'small', ' · ', '순간 목록'],
  // #2626 12: 감정 칩이 드롭메뉴가 됐다 — 닫힌 select의 옵션 글자는 그려지지 않아 잴 수 없으므로 감정 이름표를 잰다.
  ['순간 고치기 창 감정 이름표', 'emotion-label', '감정', '순간 고치기'],
  // #1982: 서재 미리보기 안내 줄(정원 휴대폰 3.79:1 이던 것)과 책 화면 갈림길 아이콘(정원 1.56~1.73:1 이던 것). 아이콘은 그래픽이라 3:1 이상이면 되지만 여기서는 글자 기준으로도 넘는다.
  ['서재 미리보기 안내 줄', 'span', '각 장에서 같은 트리의', '서재 미리보기'],
  ['책 화면 갈림길 아이콘', 'span', '⑂', '책 화면']
];
const STATES = {
  explore: async (page, width) => {
    const rows = {};
    if (width <= 780) { await page.locator('#mobile-more').click(); await page.locator('#header-overflow.is-open').waitFor(); await page.waitForTimeout(300); await page.locator('#header-overflow').getByText('둘러보기', { exact: true }).first().click(); } else await page.locator('#community-menu').click();
    await page.locator('.community-card').first().waitFor({ timeout: 15000 }); await page.waitForTimeout(500);
    rows['둘러보기 목록'] = await scanText(page);
    // #1443 3단계: 트리 카드는 방문하기로 들어간다 — 옛 미리보기 창의 내용(♡·댓글·⋯)은 방문 화면 '댓글·반응' 창에서 잰다.
    await page.locator('.community-card').first().click();
    await page.waitForFunction(() => location.hash.startsWith('#visit/') && window.LT41?.visitReadOnly === true, null, { timeout: 15000 });
    await page.locator('#lt-visitor-social').click(); await page.locator('#community-preview[open]').waitFor({ timeout: 8000 }); await page.waitForTimeout(500);
    // 창 안 글자만 잰다(창 뒤 책 화면은 '책 화면' 상태가 잰다 — 순간 목록 상태와 같은 방식).
    rows['둘러보기 방문 댓글·반응'] = (await scanText(page)).filter((row) => row.dialog);
    if (width > 780) {
      await page.locator('#community-preview .community-preview-close').click(); await page.waitForTimeout(300);
      // ×로 닫은 창의 '뒤로 = 창 닫기' 기록 칸이 남으므로(셸 창 공통 규칙) 둘러보기에 닿을 때까지 뒤로 간다.
      for (let step = 0; step < 4 && !(await page.evaluate(() => document.getElementById('community-panel')?.open === true)); step += 1) { await page.goBack(); await page.waitForTimeout(400); }
      await page.waitForFunction(() => document.getElementById('community-panel')?.open === true, null, { timeout: 15000 });
      await page.locator('#community-tab-moments').click(); await page.waitForTimeout(1500);
      rows['둘러보기 순간'] = await scanText(page);
    }
    return rows;
  },
  settings: async (page) => {
    await page.waitForSelector('#account-avatar:not([hidden])', { timeout: 20000 });
    await page.locator('#account-avatar').click(); await page.locator('#account-open-settings').click(); await page.waitForTimeout(600);
    const rows = { '설정 화면': await scanText(page) };
    await page.locator('#settings-tab-profile').click(); await page.waitForTimeout(400); rows['설정 프로필'] = await scanText(page);
    await page.locator('#settings-tab-records').click(); await page.waitForTimeout(400); rows['설정 기록'] = await scanText(page);
    await page.locator('#settings-tab-account').click(); await page.waitForTimeout(400); rows['설정 계정'] = await scanText(page);
    return rows;
  },
  picker: async (page) => { await openView(page, 'track32-bookshelf.html'); await page.frameLocator('iframe#view').locator('button.lt-toolbar-tree-choice').first().click(); await page.waitForTimeout(500); return { '서재 트리 고르기': await scanText(page) }; },
  search: async (page) => { await openView(page, 'track32-bookshelf.html'); await page.frameLocator('iframe#view').getByRole('button', { name: '내 순간 찾기', exact: true }).click(); await page.waitForTimeout(500); return { '서재 순간 찾기': await scanText(page) }; },
  reader: async (page) => { await openView(page, 'track32-bookshelf.html'); await page.frameLocator('iframe#view').locator('#shelfRail [data-book-index]').first().click(); await page.waitForTimeout(1200); return { '서재 미리보기': await scanText(page) }; },
  board: async (page) => { await openView(page, 'track58-pinboard.html'); return { '보드': await scanText(page) }; },
  shelf: async (page) => { await openView(page, 'track32-bookshelf.html'); return { '서재 책장': await scanText(page) }; },
  tree: async (page) => { await openView(page, 'track61-tree.html'); return { '트리 화면': await scanText(page) }; },
  book: async (page) => { await openView(page, 'track59-sketchbook.html'); return { '책 화면': await scanText(page) }; },
  network: async (page) => { await openView(page, 'track56-network.html'); return { '지도 화면': await scanText(page) }; },
  // 첫 화면의 순간 목록(그림자 DOM 안 창): 창 안의 글자만 잰다 — 뒤의 카드 이름표(9px)와 머리줄은 어둠막 뒤라 이 시험 몫이 아니다.
  homeList: async (page) => {
    const frame = page.frameLocator('iframe#view');
    const button = frame.locator('#orbit [data-do="moments"]').first();
    await button.waitFor({ state: 'visible', timeout: 20000 });
    await button.click();
    await frame.locator('#orbit .index-list').first().waitFor({ state: 'visible', timeout: 10000 });
    await page.waitForTimeout(800);
    return { '순간 목록': (await scanText(page, { shadowAware: true })).filter((row) => row.dialog) };
  },
  // 순간 고치기 창(감정 칩): 서재 화면에서 첫 트리의 둘째 순간을 고치는 메시지를 보낸다.
  write: async (page) => {
    await openView(page, 'track32-bookshelf.html');
    const ids = await page.evaluate(() => { const tree = window.LT41.trees[0]; return { treeId: tree.id, momentId: tree.moments[1].id }; });
    await page.frames().find((frame) => frame.url().includes('track32')).evaluate((value) => parent.postMessage({ type: 'lt41-write', mode: 'edit', treeId: value.treeId, momentId: value.momentId }, location.origin), ids);
    await page.locator('#write-panel[open]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(700);
    return { '순간 고치기 창': (await scanText(page)).filter((row) => row.dialog) };
  }
};

test('#1941 글자 대비·크기 바닥: 밤·정원의 회원 화면(1440·390)에서 12px 미만 0개, 이슈에 적힌 글자는 모두 4.5:1 이상', { skip: REQUIRE ? false : skip, timeout: 900000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const small = [], weak = [], found = new Map();
  try {
    for (const theme of ['night', 'garden']) {
      for (const [width, names] of [[1440, ['explore', 'settings', 'picker', 'search', 'reader', 'board', 'shelf', 'tree', 'book', 'network', 'homeList', 'write']], [390, ['explore', 'picker', 'shelf', 'tree', 'book', 'network', 'reader']]]) {
        for (const name of names) {
          const { ctx, page } = await bootMember(browser, base, { theme, width });
          try {
            const result = await STATES[name](page, width);
            for (const [label, rows] of Object.entries(result)) {
              for (const row of rows) {
                if (row.covered || (row.dialog && !/둘러보기|설정|순간 목록|순간 고치기/.test(label))) continue;
                const where = `${theme}-${width}-${label}`;
                if (row.fs < 12) small.push(`${where} ${row.fs}px ${row.sel} ${row.text}`);
                const matches = (sel, text, area = '') => row.sel.includes(sel) && row.text.includes(text) && label.includes(area);
                if (row.ratio !== null && row.ratio < neededRatio(row) && NEEDS.some(([, sel, text, area]) => matches(sel, text, area))) weak.push(`${where} ${row.ratio}:1 ${row.fg}/${row.bg} ${row.sel} ${row.text}`);
                for (const [needName, sel, text, area] of NEEDS) if (matches(sel, text, area)) found.set(needName, (found.get(needName) || 0) + 1);
              }
            }
          } finally { await ctx.close(); }
        }
      }
    }
  } finally { await browser.close(); server.close(); }
  assert.deepEqual(small, [], `12px 미만 글자 ${small.length}건: ` + small.slice(0, 8).join(' · '));
  assert.deepEqual(weak, [], `대비 미달 ${weak.length}건: ` + weak.slice(0, 8).join(' · '));
  for (const [needName] of NEEDS) assert.ok((found.get(needName) || 0) >= 2, `화면에서 찾지 못해 잴 수 없다: ${needName}`);
});

test('#1941 정원: 추가 단추(장미)와 주 단추(진주색)는 같은 색이 아니고, 둘 다 글자 4.5:1 이상이다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const parse = (css) => css.match(/[\d.]+/g).slice(0, 3).map(Number);
  const lum = (c) => c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  try {
    for (const theme of ['night', 'garden']) {
      const { ctx, page } = await bootMember(browser, base, { theme, width: 1440 });
      try {
        await page.locator('#write-menu').click();
        await page.locator('#write-panel[open]').waitFor({ timeout: 10000 });
        const add = await page.evaluate(() => { const s = getComputedStyle(document.getElementById('write-menu')); return { bg: s.backgroundColor, color: s.color }; });
        const primary = await page.evaluate(() => { const b = document.querySelector('#write-panel button.primary'); const s = getComputedStyle(b); return { bg: s.backgroundColor, color: s.color, disabled: b.disabled }; });
        assert.notEqual(add.bg, primary.bg, theme + ': 추가 단추와 주 단추가 같은 색이다 ' + add.bg);
        assert.ok(ratio(parse(add.color), parse(add.bg)) >= 4.5, theme + ': 추가 단추 글자 대비');
        assert.ok(ratio(parse(primary.color), parse(primary.bg)) >= 4.5, theme + ': 주 단추 글자 대비');
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); server.close(); }
});

// ---- #1941 19번: 휴대폰(390×844) 누름 영역 44×44px ----
// 보이는 크기를 키우거나 ::before/::after 로 넓힌 누름 영역을 합쳐 잰다. 화면에서 못 찾으면 실패한다(헛통과 방지).
const SHELF = 'track32-bookshelf.html';
const bigEnough = (rows, pick, name) => {
  const found = rows.filter((row) => !row.covered && pick(row));
  assert.ok(found.length >= 1, `화면에서 찾지 못했다: ${name}`);
  return found.filter((row) => row.hitW < 44 || row.hitH < 44).map((row) => `${name} ${row.hitW}×${row.hitH} (보이는 ${row.visW}×${row.visH}) ${row.text}`);
};

test('#1941 휴대폰 누름 영역 44×44px: 태그 정리·감상 정보 판·아이디 입력·정리 창 체크 칸·선반 회전·트리 카드 둘레', { skip: REQUIRE ? false : skip, timeout: 600000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const short = [];
  try {
    // 꼬리표 정리: 이름 바꾸기·합치기, 이름 바꾸는 줄의 입력·바꾸기·취소
    let session = await bootMember(browser, base, { width: 390 });
    try {
      await openView(session.page, SHELF);
      await session.page.frameLocator('iframe#view').locator('button.lt-toolbar-tree-choice').first().click();
      await session.page.waitForTimeout(400);
      await session.page.locator('[data-tree-action="tags"]').first().click();
      await session.page.waitForSelector('.tag-manage-row', { timeout: 10000 });
      let rows = await scanHits(session.page);
      short.push(...bigEnough(rows, (r) => r.text === '이름 바꾸기', '태그 정리 이름 바꾸기'), ...bigEnough(rows, (r) => r.text === '합치기', '태그 정리 합치기'));
      await session.page.getByRole('button', { name: '이름 바꾸기' }).first().click();
      await session.page.waitForTimeout(300);
      rows = await scanHits(session.page);
      short.push(...bigEnough(rows, (r) => r.sel.startsWith('input') && r.text === '새 태그 이름', '태그 이름 입력'), ...bigEnough(rows, (r) => r.text === '바꾸기', '태그 바꾸기'), ...bigEnough(rows, (r) => r.text === '취소', '태그 취소'));
    } finally { await session.ctx.close(); }

    // 서재 도구 줄 '선반|회전': 두 칸이 각각 44px 이상이고, 도구 줄은 한 줄(48px)을 넘지 않는다.
    session = await bootMember(browser, base, { width: 390 });
    try {
      await openView(session.page, SHELF);
      const rows = await scanHits(session.page);
      short.push(...bigEnough(rows, (r) => r.text === '선반', '서재 선반'), ...bigEnough(rows, (r) => r.text === '회전', '서재 회전'));
      const barHeight = await session.page.frames().find((f) => f.url().includes('track32')).evaluate(() => document.querySelector('.lt-screen-toolbar').getBoundingClientRect().height);
      assert.ok(barHeight <= 48.5, `도구 줄이 두 줄로 밀렸다 ${barHeight}px`);
    } finally { await session.ctx.close(); }

    // 정리 창 체크 칸: 눌리는 칸이 줄 전체이고, 눌러서 실제로 체크된다.
    session = await bootMember(browser, base, { width: 390 });
    try {
      await openView(session.page, SHELF);
      await session.page.frames().find((f) => f.url().includes('track32')).evaluate(() => parent.postMessage({ type: 'lt41-cleanup' }, location.origin));
      await session.page.locator('#cleanup-panel[open] label.cleanup-moment').first().waitFor({ timeout: 10000 });
      const rows = await scanHits(session.page);
      short.push(...bigEnough(rows, (r) => r.sel.startsWith('input') && r.sel === 'input', '정리 창 체크 칸'));
      await session.page.locator('label.cleanup-moment').first().click();
      assert.equal(await session.page.locator('.cleanup-moment input').first().isChecked(), true, '줄을 누르면 체크된다');
    } finally { await session.ctx.close(); }

    // 설정 프로필: 표시 이름·공개 아이디 입력
    session = await bootMember(browser, base, { width: 390 });
    try {
      await session.page.waitForTimeout(1500);
      // #2542: 휴대폰 설정 입구는 이동판 계정 줄이 아니라 동그라미(C) 메뉴의 설정이다.
      await session.page.locator('#account-avatar').click();
      await session.page.locator('#account-popover').waitFor({ state: 'visible' });
      await session.page.locator('#account-open-settings').click();
      await session.page.locator('#settings-tab-profile').click();
      await session.page.waitForTimeout(400);
      const rows = await scanHits(session.page);
      short.push(...bigEnough(rows, (r) => r.sel === 'input#profile-name', '표시 이름 입력'), ...bigEnough(rows, (r) => r.sel === 'input#settings-handle-input', '공개 아이디 입력'));
    } finally { await session.ctx.close(); }

    // 순간 감상 정보 판: 트리 주인·트리 이름. 영상 칸은 줄지 않는다(키운 단추를 걷어도 같은 칸 크기).
    session = await bootMember(browser, base, { width: 390 });
    try {
      const page = session.page;
      await page.waitForTimeout(1500);
      await page.locator('#mobile-more').click();
      await page.locator('#header-overflow.is-open').waitFor();
      await page.waitForTimeout(300);
      await page.locator('#header-overflow').getByText('둘러보기', { exact: true }).first().click();
      await clickCommunityTab(page,'moments');
      await page.waitForTimeout(2000);
      await page.locator('button.moments-info-button').first().click();
      await page.locator('#community-moments-panel .moments-context .moments-tree-owner').first().waitFor({ timeout: 8000 });
      const rows = await scanHits(page);
      short.push(...bigEnough(rows, (r) => r.sel.includes('moments-tree-owner'), '감상 정보 판 트리 주인'), ...bigEnough(rows, (r) => r.sel.includes('moments-tree-name'), '감상 정보 판 트리 이름'));
      const media = () => page.evaluate(() => { const r = document.querySelector('#community-moments-panel .moments-media').getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); });
      const keep = await media();
      await page.addStyleTag({ content: '#community-moments-panel .moments-context :is(.moments-tree-owner,.moments-tree-name){min-height:0!important}' });
      await page.waitForTimeout(300);
      assert.deepEqual(await media(), keep, '키운 단추가 영상 칸을 줄였다');
    } finally { await session.ctx.close(); }

    // 트리 카드: 상세가 열려 33×22px 로 작아진 카드의 둘레(44×44 안)를 눌러도 그 카드가 골라진다.
    session = await bootMember(browser, base, { width: 390, chain: true });
    try {
      const page = session.page;
      await openView(page, 'track61-tree.html');
      await page.waitForTimeout(500);
      const frame = page.frames().find((f) => f.url().includes('track61-tree'));
      await page.frameLocator('iframe#view').locator('[data-kind="moment"]').first().click({ force: true });
      await page.waitForTimeout(800);
      const cards = () => frame.evaluate(() => [...document.querySelectorAll('.ts-card[data-kind="moment"]')].map((el) => { const r = el.getBoundingClientRect(); return { id: el.dataset.id, x: r.x, y: r.y, w: r.width, h: r.height }; }));
      const holder = await (await page.locator('iframe#view').elementHandle()).boundingBox();
      const picked = () => frame.evaluate(() => document.querySelector('.ts-card.is-pick')?.dataset.id || '');
      const smalls = (await cards()).filter((c) => c.w < 44 || c.h < 44);
      assert.ok(smalls.length >= 3, `작은 카드가 있어야 잴 수 있다(${smalls.length}개)`);
      for (const target of smalls.slice(1, 3)) {
        for (const [dx, dy] of [[-21, -21], [21, -21], [-21, 21], [21, 21], [0, 21], [0, -21]]) {
          const other = (await cards()).find((c) => c.id !== target.id);
          await page.mouse.click(holder.x + other.x + other.w / 2, holder.y + other.y + other.h / 2);
          await page.waitForTimeout(220);
          const now = (await cards()).find((c) => c.id === target.id);
          await page.mouse.click(holder.x + now.x + now.w / 2 + dx, holder.y + now.y + now.h / 2 + dy);
          await page.waitForTimeout(260);
          if ((await picked()) !== target.id) short.push(`트리 카드 ${Math.round(now.w)}×${Math.round(now.h)} 둘레 (${dx},${dy})를 눌러도 골라지지 않는다`);
        }
      }
    } finally { await session.ctx.close(); }
  } finally { await browser.close(); server.close(); }
  assert.deepEqual(short, [], `44px 미만 누름 영역 ${short.length}건: ` + short.slice(0, 8).join(' · '));
});


test('#2136 큰 화면 네 곳의 글자 크기와 대비, 두 줄과 전체 제목', {skip: REQUIRE ? false : skip, timeout: 240000}, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  let browser;
  try {
    browser = await chromium.launch({headless:true});
    await runReadability2136(browser, 'http://127.0.0.1:'+server.address().port);
  } finally {
    await closeAll(()=>browser?.close(),()=>closeServer(server));
  }
});
