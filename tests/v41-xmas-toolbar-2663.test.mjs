// #2663: 390·360에서 트리 꾸미기(크리스마스 미리보기)를 켜면 도구 줄이 늘어 아래 트리와 겹쳤다.
// 켜짐: 도구 줄 아래 끝(접힌 '…' 단추까지 포함)이 트리 작업 영역 위 끝을 넘지 않는다.
// 꺼짐·1440 켜짐: 종전대로 한 줄 도구 줄 아래 끝이 작업 영역 위 끝과 맞는다.
// LT_2663_REQUIRE=1일 때 실행한다(가짜 응답만).
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { serve } from './helpers/screen-audit.mjs';

const REQUIRE = process.env.LT_2663_REQUIRE === '1';
const SKIP = REQUIRE ? false : 'LT_2663_REQUIRE=1 일 때 실행';

const moments = Array.from({ length: 6 }, (_, i) => {
  const date = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
  return {
    id: 'm' + (i + 1), parentId: i ? 'm' + i : null, relation: i ? '이어짐' : '',
    title: '순간 ' + (i + 1), date, emotion: '설렘', note: '기록 ' + (i + 1),
    type: 'memo', url: '', keywords: [], createdOrder: i + 1, links: i < 5 ? ['m' + (i + 2)] : [],
    createdAt: date + 'T00:00:00.000Z'
  };
});
const workspace = { revision: 1, subject: 'trial-subject', writeSubjectBound: true, state: { version: 1, prefs: {}, trees: [{
  id: 't6', subject: '시험 사용자', title: '사슬 6', coverMomentId: '', inbox: false,
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-06T00:00:00.000Z', moments
}] } };

test('#2663 꾸미기 도구 줄이 트리 영역을 겹치지 않는다', { skip: SKIP, timeout: 240000 }, async () => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    const cases = [
      ['390 켜짐', 390, 844, true],
      ['360 켜짐', 360, 800, true],
      ['390 꺼짐', 390, 844, false],
      ['1440 켜짐', 1440, 900, true]
    ];
    for (const [label, width, height, xmasOn] of cases) {
      const context = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
      try {
        await context.addInitScript(() => { try { localStorage.setItem('lt41.tips.firstTree', '1'); } catch {} });
        await context.route('**/*', route => {
          const url = new URL(route.request().url());
          if (url.hostname === 'www.youtube-nocookie.com') return route.fulfill({ contentType: 'text/html', body: '<title>시험 재생기</title>' });
          if (url.hostname.endsWith('.ytimg.com')) return route.fulfill({ path: new URL('../public/og/lovetree-card.png', import.meta.url).pathname.replace(/^\//, '') });
          if (url.origin !== base) return route.abort();
          if (url.pathname === '/api/workspace') return route.fulfill({ json: workspace });
          if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')) return route.fulfill({ status: 401, json: { error: { code: 'unauthenticated' } } });
          return route.continue();
        });
        const page = await context.newPage();
        await page.goto(base + '/v41/?account=1' + (xmasOn ? '&ltxmas=1' : ''));
        await page.waitForFunction(() => window.LT41?.tree?.id === 't6', null, { timeout: 20000 });
        await page.evaluate(() => document.querySelector('[data-view="track61-tree.html"]')?.click());
        await page.waitForFunction(() => {
          const view = document.querySelector('#view');
          return !view?.hidden && view?.contentDocument?.querySelector('.lt-screen-toolbar');
        }, null, { timeout: 20000 });
        if (xmasOn) {
          await page.waitForFunction(() => document.querySelector('#view')?.contentDocument?.querySelector('#ltTreeShape'), null, { timeout: 20000 });
        }
        // 도구 줄 접기(…) 판정이 끝날 때까지 기다린다.
        await page.waitForTimeout(1800);
        const probe = await page.evaluate(() => {
          const d = document.querySelector('#view')?.contentDocument;
          const bar = d?.querySelector('.lt-screen-toolbar')?.getBoundingClientRect();
          const ws = d?.querySelector('.ts-workspace')?.getBoundingClientRect();
          const moreEl = d?.querySelector('.lt-toolbar-more');
          const more = moreEl && !moreEl.hidden ? moreEl.getBoundingClientRect() : null;
          return {
            barBottom: bar ? Math.round(bar.bottom) : null,
            barHeight: bar ? Math.round(bar.height) : null,
            wsTop: ws ? Math.round(ws.top) : null,
            moreBottom: more ? Math.round(more.bottom) : null
          };
        });
        assert.ok(probe.barBottom !== null && probe.wsTop !== null, label + ' — 도구 줄과 작업 영역을 잰다');
        assert.ok(probe.barBottom <= probe.wsTop, `${label} — 도구 줄 아래 끝(${probe.barBottom})이 작업 영역 위 끝(${probe.wsTop})을 넘지 않는다`);
        if (probe.moreBottom !== null) {
          assert.ok(probe.moreBottom <= probe.wsTop, `${label} — 접힌 '…' 단추 아래 끝(${probe.moreBottom})이 작업 영역 위 끝(${probe.wsTop})을 넘지 않는다`);
        }
        if (!xmasOn) assert.ok(probe.barHeight <= 60, label + ' — 꾸미기를 끄면 도구 줄은 한 줄 높이를 유지한다(' + probe.barHeight + 'px)');
      } finally { await context.close(); }
    }
  } finally {
    await browser.close();
    await new Promise(r => server.close(r));
  }
});
