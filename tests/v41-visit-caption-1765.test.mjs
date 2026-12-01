// #1765: 공개 트리를 감상하다가 위쪽 '둘러보기'로 나오면 '감상 중' 안내 줄(#lt-visitor-caption)이 남지 않아야 한다.
// 둘러보기는 감상 화면이 아니므로 방문 상태도 끝난다. 브라우저 뒤로 가기로 감상 화면에 돌아오면 줄이 다시 맞게 나온다.
// 쓰기는 모의 API로만 확인한다(운영 주소에는 쓰지 않는다) — 미리보기의 즐겨찾기 요청이 감상하던 트리가 아니라
// 누른 카드의 공유 id로 가는지 요청 경로로 잰다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { serve } from './helpers/screen-audit.mjs';

const REQUIRE = process.env.LT_1765_REQUIRE === '1';
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #1765 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #1765 화면 시험을 건너뜀'; }

const VISIT_ID = 'visit1765aaaaaaaaaaaaaaa';
const CARD_ID = 'explore1765bbbbbbbbbbbb';
const THUMB = (route) => route.fulfill({
  status: 200, contentType: 'image/svg+xml',
  body: '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="640"><rect width="360" height="640" fill="#526177"/></svg>'
});
const TIME = '2026-11-28T00:00:00.000Z';
const moment = (id, title, parentId = null) => ({
  id, title, date: '2026-11-20', emotion: '설렘', note: title + ' 메모', parentId,
  relation: '', url: '', mediaMetadata: null, x: null, y: null, rot: 0, color: 'rose',
  keywords: [], privacy: 'public', createdAt: TIME, links: []
});
const visitTree = {
  id: 't1', title: 'BTS 시험 트리', subject: 'BTS', coverMomentId: '', coverDesign: '', inbox: false,
  createdAt: TIME, updatedAt: TIME, moments: [moment('m1', '첫 순간'), moment('m2', '둘째 순간', 'm1')],
  edges: [{ id: 'e2', kind: 'parent', from: 'm1', to: 'm2', reason: '' }]
};
const stats = { hearts: 0, favorites: 0, hearted: false, favored: false, reactions: { heart: 0, like: 0, love: 0, laugh: 0, wow: 0, sad: 0, angry: 0 }, mine: [] };
const exploreCard = {
  shareId: CARD_ID, title: '다른 공개 트리', subject: '다른 가수', summary: '', emotions: ['설렘'], momentCount: 2,
  cover: { momentId: 'e1', title: '다른 순간', thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg', type: 'youtube', vertical: false, emotion: '설렘' },
  createdAt: TIME, lastActivityAt: TIME, stats
};

async function boot(browser, width, height, { tree = visitTree, theme = 'night', owner } = {}) {
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  const writes = [];
  await ctx.addInitScript(value => localStorage.setItem('lt41.theme', value), theme);
  await ctx.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== base) {
      if (u.hostname === 'i.ytimg.com') return THUMB(route);
      if (u.hostname.endsWith('youtube-nocookie.com')) return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><body>모의 영상</body>' });
      return route.abort();
    }
    if (u.pathname === '/api/public/visits/' + VISIT_ID) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, visit: { shareId: VISIT_ID, view: 'book', entryMomentId: 'm1', prefs: {}, owner }, tree }) });
    }
    if (u.pathname === '/api/public/shares/' + VISIT_ID) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, share: { id: VISIT_ID, view: 'book', entryMomentId: 'm1' }, tree }) });
    }
    if (u.pathname === '/api/community/shares' && !u.pathname.includes(CARD_ID)) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [exploreCard], totalVisible: 1, nextCursor: '', groups: [], groupsAll: [] }) });
    }
    // 쓰기 시도는 경로만 적고 서버에는 보내지 않는다 — 응답은 가입 7일 미만과 같은 403.
    if (u.pathname.startsWith('/api/community/shares/' + CARD_ID)) {
      writes.push(u.pathname);
      return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: { code: 'vote_too_new', message: '가입하고 7일이 지나면 투표할 수 있어요.' } }) });
    }
    if (u.pathname === '/api/community/shares/' + VISIT_ID + '/favorite') writes.push(u.pathname + '#wrong-tree');
    if (u.pathname === '/api/account' || u.pathname === '/api/workspace' || u.pathname.startsWith('/auth/')) {
      return route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ ok: false, error: { code: 'not_logged_in' } }) });
    }
    if (u.pathname.startsWith('/api/')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [] }) });
    }
    return route.continue();
  });
  const page = await ctx.newPage();
  return { server, ctx, page, base, writes };
}

test('#1765 둘러보기로 나오면 감상 중 안내 줄이 사라지고 방문 상태도 끝난다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      const h = await boot(browser, width, height);
      const key = `${width}x${height}`;
      try {
        await h.page.goto(`${h.base}/v41/#visit/${VISIT_ID}/book`, { waitUntil: 'domcontentloaded' });
        await h.page.waitForFunction(() => {
          const caption = document.querySelector('#lt-visitor-caption');
          return !!caption && !caption.hidden && window.LT41?.visitReadOnly === true && window.LT41?.tree?.id === 't1';
        }, null, { timeout: 25000 });
        const before = await h.page.evaluate(() => ({
          caption: document.querySelector('#lt-visitor-caption').textContent.trim(),
          visible: document.querySelector('#lt-visitor-caption').checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
        }));
        assert.match(before.caption, /BTS 시험 트리/, key + ' 감상 화면 안내 줄에 트리 이름');
        assert.equal(before.visible, true, key + ' 감상 화면에서는 안내 줄이 보인다');

        // 위쪽 '둘러보기' — 둘러보기 화면으로 나간다.
        await h.page.locator('#community-menu').click();
        await h.page.waitForFunction(() => document.body.classList.contains('community-screen')
          && document.querySelectorAll('#community-list .community-card').length > 0
          && location.hash.startsWith('#explore'), null, { timeout: 25000 }).catch(async () => {
          const dump = await h.page.evaluate(() => ({
            hash: location.hash,
            body: document.body.className,
            dialogOpen: document.getElementById('community-panel')?.open,
            cards: document.querySelectorAll('#community-list .community-card').length,
            feedback: document.getElementById('community-feedback')?.textContent,
            captionHidden: document.querySelector('#lt-visitor-caption')?.hidden,
            visitReadOnly: window.LT41?.visitReadOnly
          }));
          assert.fail(key + ' 둘러보기 화면이 열리지 않음: ' + JSON.stringify(dump));
        });
        const after = await h.page.evaluate(() => {
          const caption = document.querySelector('#lt-visitor-caption');
          return {
            hidden: !!caption?.hidden,
            visible: !!caption && caption.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }),
            visitReadOnly: window.LT41?.visitReadOnly,
            hash: location.hash,
            captionText: caption?.textContent?.trim() || ''
          };
        });
        assert.equal(after.hidden, true, key + ' 둘러보기에서 안내 줄 hidden');
        assert.equal(after.visible, false, key + ' 둘러보기에서 안내 줄이 보이지 않는다');
        assert.equal(after.visitReadOnly, false, key + ' 둘러보기로 나오면 방문 상태가 끝난다');
        assert.match(after.hash, /^#explore/, key + ' 주소는 둘러보기');

        // 쓰기 경로: 누른 카드의 미리보기 즐겨찾기가 감상하던 트리(VISIT_ID)가 아니라 카드의 공유 id로 간다.
        await h.page.locator('#community-list .community-card').first().click();
        await h.page.waitForFunction(() => document.querySelector('#community-preview')?.open === true, null, { timeout: 10000 });
        const favorite = h.page.locator('#community-preview [data-community-action="favorite"]');
        await favorite.waitFor({ state: 'visible', timeout: 10000 });
        await favorite.click();
        await h.page.waitForFunction(() => true);
        await h.page.waitForTimeout(400);
        assert.ok(h.writes.some((path) => path.includes(CARD_ID)), key + ' 즐겨찾기 요청은 누른 카드로 간다: ' + JSON.stringify(h.writes));
        assert.equal(h.writes.some((path) => path.includes(VISIT_ID) || path.endsWith('#wrong-tree')), false,
          key + ' 감상하던 트리로는 쓰기 요청이 가지 않는다: ' + JSON.stringify(h.writes));
        // 미리보기를 닫아 다음 검사에 영향이 없게 한다.
        await h.page.locator('#community-preview .community-preview-close').click();
        await h.page.waitForFunction(() => document.querySelector('#community-preview')?.open !== true, null, { timeout: 10000 });

        // 뒤로 가기 = 감상 화면. 안내 줄이 다시 맞게 나온다.
        // 미리보기 열기·닫기가 기록 한 칸을 남길 수 있어, 감상 주소에 닿을 때까지 뒤로 가기를 되짚는다(최대 4칸).
        let returned = false;
        for (let step = 0; step < 4 && !returned; step += 1) {
          await h.page.goBack();
          returned = await h.page.waitForFunction((id) => location.hash === '#visit/' + id + '/book'
            && document.querySelector('#lt-visitor-caption')?.hidden === false
            && window.LT41?.visitReadOnly === true
            && window.LT41?.tree?.id === 't1', VISIT_ID, { timeout: 8000 }).then(() => true).catch(() => false);
        }
        assert.equal(returned, true, key + ' 뒤로 가기로 감상 화면에 돌아온다(주소: ' + (await h.page.evaluate(() => location.hash)) + ')');
        const back = await h.page.evaluate(() => ({
          caption: document.querySelector('#lt-visitor-caption').textContent.trim(),
          visible: document.querySelector('#lt-visitor-caption').checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
        }));
        assert.match(back.caption, /BTS 시험 트리/, key + ' 뒤로 가기 뒤 안내 줄이 그 트리로 돌아온다');
        assert.equal(back.visible, true, key + ' 뒤로 가기 뒤 안내 줄이 보인다');
        console.log('#1765', key, 'PASSED', JSON.stringify({ before, after, back, writes: h.writes }));
      } finally {
        await h.ctx.close();
        await new Promise((ok) => h.server.close(ok));
      }
    }
  } finally {
    await browser.close();
  }
});

test('#1897 공개 책 제목 한 곳, 휴대폰은 두 줄까지', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  const title = '공연이 끝난 뒤에도 오래 남았던 노래와 무대 아래에서 함께 보낸 늦은 밤의 기억';
  try {
    for (const [width, height, theme, owner] of [[390, 740, 'night'], [360, 800, 'garden', { handle: 'test_garden' }]]) {
      const h = await boot(browser, width, height, { tree: { ...visitTree, title }, theme, owner });
      try {
        await h.page.goto(h.base + '/v41/#visit/' + VISIT_ID + '/book', { waitUntil: 'domcontentloaded' });
        await h.page.locator('#lt-visitor-caption > span').waitFor();
        if (owner) await h.page.locator('#lt-visitor-caption .visitor-owner-summary').waitFor();
        const frame = h.page.frameLocator('#view');
        await frame.locator('.lt-toolbar-tree-choice').waitFor({ state: 'attached' });
        assert.equal(await frame.locator('.lt-toolbar-tree-choice:visible').count(), 0, '감상 도구 줄의 복제 제목은 보이지 않는다');
        const caption = await h.page.locator('#lt-visitor-caption > span').evaluate(el => {
          const style = getComputedStyle(el);
          const box = el.getBoundingClientRect();
          const row = el.parentElement.getBoundingClientRect();
          const frame = document.getElementById('view');
          return {
            text: el.textContent, lines: Math.round(box.height/parseFloat(style.lineHeight)),
            over: el.scrollWidth-el.clientWidth,
            bottom: row.bottom,
            contentTop: frame.getBoundingClientRect().top + parseFloat(getComputedStyle(frame).paddingTop)
          };
        });
        assert.ok(caption.text.includes(title));
        assert.equal(caption.lines, 2, '긴 감상 제목은 두 줄');
        assert.ok(caption.over <= 1, '감상 제목 가로 넘침 0');
        assert.ok(caption.contentTop >= caption.bottom - 1, '펼쳐진 제목이 프레임을 가리지 않는다');
        const tab = await h.page.locator('#community-menu').evaluate(el => {
          const link = el.getBoundingClientRect();
          const nav = el.closest('nav').getBoundingClientRect();
          return { height: link.height, fits: link.left >= nav.left && link.right <= nav.right };
        });
        assert.ok(tab.height >= 44 && tab.fits, '공개 감상 로고 옆 둘러보기 단추와 글자가 모두 들어간다');
      } finally {
        await h.ctx.close();
        await new Promise(ok => h.server.close(ok));
      }
    }
  } finally { await browser.close(); }
});
