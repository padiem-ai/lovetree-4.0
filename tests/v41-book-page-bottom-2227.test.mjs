import { listenOnSafePort } from './helpers/safe-port.mjs';
// #2227: 책 쪽 아래 빈 곳 정리 — 이야기 칸·두 쪽 높이 맞춤·한마디 자리.
// (1) 2장 보기에서 두 쪽의 내용 아래 끝 차이가 기준(2px) 이하인가 — 두 쪽이 같은 기준선에서 끝나 한쪽만 비어 보이지 않게.
//     기준 근거: 두 쪽은 같은 .page-content 상자·같은 아래 여백(116px)을 쓰므로 이야기 칸이 남은 높이를 채우면
//     이론상 차이 0이고, 측정 반올림을 더한 2px(#2227 확인 항의 top ±2px 기준)를 허용한다.
// (2) 쪽 안 내용 잘림 0 — page-content·mobile-content의 scrollHeight가 clientHeight를 4px 넘지 않는다
//     (4px는 기존 넘침 판정 여유와 같은 값. 시험 자료는 짧은 메모를 쓰므로 넘침이 없어야 정상이다).
// (3) 쪽 넘김 줄·쪽 번호 자리 불변 — 쪽 번호(.folio)는 쪽 아래 14px·바깥 모서리 23px, 넘김 줄(.nav-pill)은
//     책 아래 중앙(책 밖)이라는 기존 자리를 그대로 잰다.
// (4) 한마디 자리 — '＋ 두 순간을 잇는 한마디'·연결 이유 알약은 책 아래 가운데(가운데 접히는 곳 아래) 한 자리에 있고
//     이야기 칸·영상 칸 위에 겹치지 않는다.
// (5) 이야기 칸 — 메모가 있으면 칸 안에 메모가 있고, 없는 내 책에는 '이 순간에 한마디 적기'(고치기와 같은 곳),
//     손님 책은 칸을 비운다. 크롬이 없으면 건너뛴다(미리보기 검사에서는 건너뜀이 실패다).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createTree, addMoment } from '../src/domain.js';
import { startVisitWorld } from './helpers/visit-world-1929.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('../public', import.meta.url)));
const REQUIRE = process.env.LT_BOOK_BOTTOM_2227_REQUIRE === '1';
let skip = false;
try {
  if (!existsSync(chromium.executablePath())) skip = 'Playwright chromium이 설치되어 있지 않아 건너뜀';
} catch {
  skip = 'playwright 패키지가 없어 건너뜀';
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.woff2': 'font/woff2' };
function serve(root) {
  const server = createServer(async (req, res) => {
    const clean = decodeURIComponent((req.url || '/').split('?')[0]);
    for (const file of [path.join(root, clean), path.join(root, clean, 'index.html')]) {
      if (!file.startsWith(root)) continue;
      try { if (statSync(file).isFile()) { res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); createReadStream(file).pipe(res); return; } } catch {}
    }
    res.writeHead(404); res.end('not found');
  });
  return listenOnSafePort(server, '127.0.0.1').then(() => server);
}

// 내 책(서버 기록) 시험 자료 — 메모 있음·없음과 연결 한마디 있음·없음을 섞는다.
function fixture({ rel = true } = {}) {
  const notes = ['이 장면에서 시선이 멈췄다. 저장해 두고 다시 보니 다음 순간으로 넘어간 이유가 선명해졌다.', '', '짧은 장면이 끝난 뒤에도 소리가 남아 하루 종일 다시 틀었다.', ''];
  const rels = ['함께 넘어간 이유 한 줄', '이 표정이 계속 생각나서 다음 장면을 찾았다', '무대보다 사람이 궁금해졌다', ''];
  const moments = [1, 2, 3, 4].map(i => ({
    id: 'm' + i, parentId: i === 1 ? null : 'm' + (i - 1), relation: rel ? rels[i - 1] : '',
    title: '순간 ' + i, date: '2026-0' + i + '-1' + i, emotion: '설렘',
    note: notes[i - 1], type: 'memo', url: '', createdOrder: i, keywords: ['기록'], links: [],
    createdAt: '2026-01-0' + i + 'T00:00:00.000Z'
  }));
  return { revision: 1, subject: 'test-2227', writeSubjectBound: true, state: { version: 1, prefs: { theme: 'garden' }, trees: [{ id: 't6', subject: '시험 트리', title: '책 시험', inbox: false, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-06T00:00:00.000Z', moments }] } };
}

async function openOwnBook(browser, base, { width = 1440, height = 900, theme = 'night', view = 'double', rel = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  await ctx.addInitScript(([t, v]) => {
    try {
      localStorage.setItem('lt41.theme', t);
      localStorage.setItem('lt41.tips.firstTree', '1');
      localStorage.setItem('lt41.tips.bookStory', '1');
      if (v) localStorage.setItem('lt41-book-view', v);
    } catch {}
  }, [theme, view]);
  await ctx.route('**/api/workspace*', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fixture({ rel })) }));
  await ctx.route('**/*', route => {
    if (new URL(route.request().url()).origin === base) return route.fallback();
    return route.abort();
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e.message || e)));
  await page.goto(base + '/v41/?account=1', { waitUntil: 'load' });
  await page.waitForFunction(() => window.LT41?.tree?.id === 't6', null, { timeout: 20000 });
  await page.evaluate(() => document.querySelector('[data-view="track59-sketchbook.html"]')?.click());
  await page.waitForFunction(() => document.querySelector('#view')?.contentDocument?.documentElement?.dataset?.v41Screen === 'book', null, { timeout: 20000 });
  const frame = page.frames().find(f => /track59-sketchbook/.test(f.url()));
  assert.ok(frame, '책 프레임이 열리지 않음');
  await page.waitForTimeout(900);
  return { ctx, page, frame, errors };
}

function measureTitle(content) {
  const heading = content.querySelector('.moment-title h3, .moment-title-button');
  const range = document.createRange();
  range.selectNodeContents(heading);
  return {
    text: heading.textContent.trim(),
    titleBottom: Math.max(heading.getBoundingClientRect().bottom, range.getBoundingClientRect().bottom),
    innerBottom: content.getBoundingClientRect().bottom - parseFloat(getComputedStyle(content).paddingBottom)
  };
}

const MEASURE = () => {
  const rect = el => { const b = el.getBoundingClientRect(); return { x: +b.left.toFixed(1), y: +b.top.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1), top: +b.top.toFixed(1), bottom: +b.bottom.toFixed(1), left: +b.left.toFixed(1), right: +b.right.toFixed(1) }; };
  const pageOut = (page, side) => {
    const content = page && page.querySelector('.page-content,.mobile-content');
    if (!content || content.getBoundingClientRect().height < 10) return null;
    const story = content.querySelector('.moment-story');
    const invite = content.querySelector('.moment-story-empty');
    const media = content.querySelector(':scope > .moment, :scope > .book-card-moment');
    return {
      side,
      contentBottom: +content.getBoundingClientRect().bottom.toFixed(1),
      innerBottom: +(content.getBoundingClientRect().bottom - parseFloat(getComputedStyle(content).paddingBottom)).toFixed(1),
      overflow: content.scrollHeight - content.clientHeight,
      storyBottom: story ? +story.getBoundingClientRect().bottom.toFixed(1) : null,
      storyText: story ? (story.textContent || '').trim() : null,
      invite: !!invite,
      inviteLabel: invite ? invite.getAttribute('data-title-edit') || '' : null,
      media: media ? rect(media) : null
    };
  };
  const wrap = document.getElementById('bookWrap');
  const pill = document.getElementById('whyMargin');
  const nav = document.querySelector('.nav-pill');
  const folios = [...document.querySelectorAll('.folio')].filter(f => f.getBoundingClientRect().width > 0)
    .map(f => { const page = f.closest('.page,.flip-face'); const b = f.getBoundingClientRect(), p = page ? page.getBoundingClientRect() : { left: 0, right: 0, bottom: 0 }; const leftSide = page ? page.classList.contains('left') : f.classList.contains('folio-left'); return { side: leftSide ? 'left' : 'right', host: page ? page.className : 'none', fromBottom: +(p.bottom - b.bottom).toFixed(1), fromEdge: +(leftSide ? b.left - p.left : p.right - b.right).toFixed(1) }; });
  return {
    book: rect(wrap),
    pages: [pageOut(document.querySelector('.page.left'), 'left'), pageOut(document.querySelector('.page.right'), 'right'), pageOut(document.querySelector('.mobile-page'), 'mobile')].filter(Boolean),
    pill: pill ? { ...rect(pill), hidden: !!pill.hidden, text: (pill.textContent || '').trim() } : null,
    nav: nav ? rect(nav) : null,
    folios
  };
};

test('#2227 2장: 두 쪽의 내용 아래 끝이 같은 기준선에 맞고, 잘림·자리 변화가 없다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 이 시험의 건너뜀이 실패다 — ${skip}`);
  const server = await serve(ROOT);
  const base = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const rel of [true, false]) {
      const s = await openOwnBook(browser, base, { width: 1440, height: 900, theme: 'night', view: 'double', rel });
      try {
        assert.deepEqual(s.errors, [], '책 화면 오류 없음');
        const m = await s.frame.evaluate(MEASURE);
        const pages = m.pages.filter(p => p.side !== 'mobile');
        assert.equal(pages.length, 2, '2장 보기에서 두 쪽이 보인다');
        // (1) 두 쪽 내용 아래 끝 차이 ≤ 2px — 이야기 칸이 남은 높이를 채워 같은 기준선에서 끝난다.
        const diff = Math.abs(pages[0].storyBottom - pages[1].storyBottom);
        assert.ok(diff <= 2, `두 쪽 이야기 칸 아래 끝 차이 ${diff}px ≤ 2px`);
        // (2) 쪽 안 내용 잘림 0 — 새 스크롤 없이 내용이 다 보인다(넘침 여유 4px = 기존 판정값).
        for (const p of m.pages) assert.ok(p.overflow <= 4, `${p.side} 쪽 넘침 ${p.overflow}px ≤ 4px(잘림 0)`);
        // (3) 쪽 번호 자리 불변 — 쪽 아래 14px, 바깥 모서리 23px(기존 .folio 규칙). 넘김 면(.flip-face) 안의 쪽 번호는 잰다.
        if (process.env.LT_2227_DEBUG) console.log('[2227 folios]', JSON.stringify(m.folios));
        for (const f of m.folios.filter(f => f.host.includes('page') && !f.host.includes('flip'))) {
          assert.ok(Math.abs(f.fromBottom - 14) <= 3, `쪽 번호 아래 간격 ${f.fromBottom}px ≈ 14px 유지`);
          assert.ok(Math.abs(f.fromEdge - 23) <= 3, `쪽 번호 모서리 간격 ${f.fromEdge}px ≈ 23px 유지`);
        }
        // (3) 쪽 넘김 줄 자리 불변 — 책 아래 중앙, 책 밖.
        assert.ok(m.nav, '쪽 넘김 줄이 있다');
        assert.ok(Math.abs((m.nav.left + m.nav.w / 2) - (m.book.left + m.book.w / 2)) <= 2, '쪽 넘김 줄은 책 가운데');
        assert.ok(m.nav.top >= m.book.bottom - 1, '쪽 넘김 줄은 책 아래에 있다');
        // (4) 한마디 자리 — 책 아래 가운데 한 자리, 이야기 칸·영상 칸 위에 겹치지 않는다.
        assert.ok(m.pill && !m.pill.hidden, '한마디 알약이 보인다');
        assert.ok(Math.abs((m.pill.left + m.pill.w / 2) - (m.book.left + m.book.w / 2)) <= 2, '한마디 알약은 책 아래 가운데(접히는 곳 아래)');
        assert.ok(Math.abs((m.book.bottom - m.pill.bottom) - 24) <= 3, '한마디 알약은 쪽 아래 여백 한 자리에 있다');
        for (const p of pages) {
          if (p.storyBottom != null) assert.ok(m.pill.top >= p.storyBottom - 1, `${p.side} 한마디 알약이 이야기 칸 아래에 있다`);
          if (p.media) assert.ok(m.pill.top >= p.media.bottom - 1 || p.media.top >= m.pill.bottom, `${p.side} 한마디 알약이 영상·사진 칸 위에 겹치지 않는다`);
        }
        // (5) 한마디 있음·없음 문구.
        if (rel) assert.ok(m.pill.text.startsWith('→ '), '연결 이유가 알약에 보인다: ' + m.pill.text);
        else assert.equal(m.pill.text, '＋ 두 순간을 잇는 한마디', '연결이 없으면 잇는 한마디 단추가 보인다');
        // (5) 이야기 칸 — 메모 있음·없음이 섞인 자료: 첫 쪽은 메모, 둘째 쪽은 내 책 흐린 '이 순간에 한마디 적기'.
        assert.ok(pages[0].storyText.includes('시선이 멈췄다'), '메모가 이야기 칸에 보인다');
        assert.ok(pages[0].storyText.includes('기록'), '태그 칩이 이야기 칸에 있다');
        assert.ok(pages[1].invite, '메모가 없는 내 책에 적기 안내가 있다');
        assert.equal(pages[1].inviteLabel, 'm2', '적기 안내는 고치기와 같은 곳으로 간다');
      } finally { await s.ctx.close(); }
    }
    // 손님 책(예시) — 읽기 전용: 메모가 없는 쪽의 이야기 칸은 비워 둔다(적기 안내 없음).
    const guestCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await guestCtx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); localStorage.setItem('lt41-book-view', 'double'); } catch {} });
    const guestPage = await guestCtx.newPage();
    await guestPage.goto(base + '/v41/#book', { waitUntil: 'load' });
    let guestFrame = null;
    for (let i = 0; i < 80 && !guestFrame; i++) { guestFrame = guestPage.frames().find(f => /track59-sketchbook/.test(f.url())); if (!guestFrame) await guestPage.waitForTimeout(250); }
    assert.ok(guestFrame, '손님 책 프레임이 열리지 않음');
    await guestPage.waitForTimeout(900);
    try {
      const g = await guestFrame.evaluate(MEASURE);
      const pages = g.pages.filter(p => p.side !== 'mobile');
      assert.equal(pages.length, 2, '손님 책 2장이 보인다');
      const diff = Math.abs(pages[0].storyBottom - pages[1].storyBottom);
      assert.ok(diff <= 2, `손님 책 두 쪽 이야기 칸 아래 끝 차이 ${diff}px ≤ 2px`);
      assert.equal(pages.some(p => p.invite), false, '손님 책에는 적기 안내가 없다');
      for (const p of g.pages) assert.ok(p.overflow <= 4, `손님 책 ${p.side} 쪽 넘침 ${p.overflow}px ≤ 4px`);
    } finally { await guestCtx.close(); }
    // 390 한 장(휴대폰) — 같은 순서, 잘림 0.
    const phone = await openOwnBook(browser, base, { width: 390, height: 844, theme: 'night', view: 'single', rel: true });
    try {
      const p = await phone.frame.evaluate(MEASURE);
      const mobile = p.pages.find(x => x.side === 'mobile');
      assert.ok(mobile, '휴대폰 쪽이 보인다');
      assert.ok(mobile.storyText.includes('시선이 멈췄다'), '휴대폰에도 메모가 이야기 칸에 있다');
      assert.ok(mobile.overflow <= 4, `휴대폰 쪽 넘침 ${mobile.overflow}px ≤ 4px`);
    } finally { await phone.ctx.close(); }
  } finally {
    if (browser) await browser.close();
    await new Promise(r => server.close(r));
  }
});

test('공개 영상 두 쪽의 제목이 쪽 안에 들어가고 휴대폰 글 카드의 위아래 여백이 같다', { skip: REQUIRE ? false : skip, timeout: 90000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 이 시험의 건너뜀이 실패다 — ${skip}`);
  const stamp = '2026-11-20T00:00:00Z';
  let tree = createTree({
    subject: '공연', url: 'https://vimeo.com/76979871', title: '첫 순간', note: '다시 보고 싶은 장면',
    mediaMetadata: { thumbnail: 'https://i.vimeocdn.com/video/452001751_640.jpg', channel: '영상 채널', source: 'vimeo.com' }
  }, stamp);
  tree = addMoment(tree, { url: 'https://youtu.be/M7lc1UVf-VE', title: '둘째 순간', note: '공연이 끝난 뒤에도 기억에 남았다.' }, tree.moments[0].id, stamp);
  tree = addMoment(tree, { date: '2026-11-20', title: '셋째 순간', note: '공연장 불빛이 천천히 켜졌어요.' }, tree.moments[1].id, stamp);
  const textMomentId = tree.moments[2].id;
  tree = addMoment(tree, { url: 'https://youtu.be/aqz-KE-bpKQ', title: '마지막 순간', note: '앵콜을 기다렸어요.' }, textMomentId, stamp);
  const world = await startVisitWorld({ ownerShelf: [{ tree, visibility: 'public' }] });
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const [width, height, view, theme] of [[1440, 900, 'double', 'night'], [1440, 900, 'double', 'garden'], [390, 844, 'single', 'garden']]) {
      const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
      try {
        await ctx.addCookies([world.cookie('visitor')]);
        await ctx.addInitScript(([theme, view]) => {
          localStorage.setItem('lt41.theme', theme);
          localStorage.setItem('lt41-book-view', view);
        }, [theme, view]);
        await ctx.route('**/*', route => {
          const url = new URL(route.request().url());
          if (['i.ytimg.com', 'i.vimeocdn.com'].includes(url.hostname)) return route.fulfill({
            contentType: 'image/svg+xml',
            body: '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="270"><rect width="480" height="270" fill="navy"/></svg>'
          });
          return url.origin === world.origin ? route.continue() : route.abort();
        });
        const page = await ctx.newPage();
        await page.goto(world.origin + '/v41/?account=1#visit/' + world.shareId + '/book');
        const frame = page.frameLocator('#view');
        if (view === 'double') {
          for (const [side, text] of [['#leftPage', '첫 순간'], ['#rightPage', '둘째 순간']]) {
            const content = frame.locator(side);
            const img = content.locator('.yt-play img, .lt-yt-preview img');
            await img.waitFor();
            assert.ok(await img.evaluate(el => el.decode().then(() => el.naturalWidth > 0)), `${side} 썸네일 표시`);
            await content.evaluate(() => document.fonts.ready.then(() => true));
            const title = await content.evaluate(measureTitle);
            assert.equal(title.text, text);
            assert.ok(title.titleBottom <= title.innerBottom, `${theme} ${side}: ${JSON.stringify(title)}`);
          }
          const lastPage = frame.locator('#rightPage');
          await lastPage.evaluate((_, id) => window.__TRACK59__.jumpToMoment(id), tree.moments.at(-1).id);
          await lastPage.locator('.story-end-bar').waitFor();
          const endGap = await lastPage.evaluate(el => el.querySelector('.story-end-bar').getBoundingClientRect().top -
            el.querySelector('.moment-note').getBoundingClientRect().bottom);
          assert.ok(endGap >= 0, `${theme}: 끝 안내와 마지막 메모 사이 ${endGap}px`);
        } else {
          const content = frame.locator('#mobilePage .mobile-content');
          await content.locator('.moment-meta-copy').waitFor();
          await content.evaluate((_, id) => window.__TRACK59__.jumpToMoment(id), textMomentId);
          const card = content.locator('.book-card-moment');
          await card.locator('.moment-note').waitFor();
          const spacing = await card.evaluate(el => {
            const box = el.getBoundingClientRect();
            const content = el.parentElement;
            const page = content.getBoundingClientRect();
            const css = getComputedStyle(content);
            return {
              top: el.querySelector('.moment-meta-copy').getBoundingClientRect().top - box.top,
              bottom: box.bottom - el.querySelector('.moment-note').getBoundingClientRect().bottom,
              centerOffset: (box.top + box.bottom - page.top - parseFloat(css.paddingTop) - page.bottom + parseFloat(css.paddingBottom)) / 2
            };
          });
          assert.ok(Math.abs(spacing.top - spacing.bottom) <= 4, JSON.stringify(spacing));
          assert.ok(Math.abs(spacing.centerOffset) <= 2, JSON.stringify(spacing));
        }
      } finally { await ctx.close(); }
    }
  } finally {
    try { await browser?.close(); } finally { await world.close(); }
  }
});
