import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { serve } from './helpers/screen-audit.mjs';
import { openShellState, fixtureTree } from './helpers/shell-states.mjs';
import { existsSync } from 'node:fs';

const REQUIRE = process.env.LT_2501_REQUIRE === '1';
const SKIP = REQUIRE ? false : 'LT_2501_REQUIRE=1 일 때 실행';

test('#2501 휴대폰 판: 반 화면에서도 첫 화면 카드 배치가 그대로 보인다', { skip: SKIP, timeout: 120000 }, async () => {
  if (!existsSync(chromium.executablePath())) assert.fail('Playwright Chromium 없음');
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const wrapped = {
      newContext: async (opts) => {
        const ctx = await browser.newContext(opts);
        await ctx.route('**/*', (route) => new URL(route.request().url()).origin === base ? route.fallback() : route.abort());
        return ctx;
      }
    };
    for (const theme of ['night', 'garden']) {
      const tree = fixtureTree();
      tree.title = '도우미 시험 트리';
      tree.moments = tree.moments.map((m, i) => ({ ...m, url: '', mediaMetadata: { thumbnail: `/v41/example-media/ex0${i + 1}.webp` } }));
      const { page, ctx, errors } = await openShellState(wrapped, base, {
        width: 390, height: 844, theme, kind: 'member', screen: 'home', tree, returning: true,
        account: { displayName: 'CGI 시험 회원' }, prefs: { theme }
      });
      try {
        await page.waitForFunction(want => document.documentElement.dataset.ltAuthPhase === 'ready' && document.body.dataset.member === want, 'in');
        // #2694 보충: 셸 준비 신호만으로는 프레임 안 궤도 초기화가 끝나지 않았을 수 있다 — 배치가 정해진 뒤에 잰다.
        await page.waitForFunction(() => {
          const host = document.getElementById('view')?.contentDocument?.getElementById('orbit');
          return !!host?.dataset.ltLayout && !!host.shadowRoot?.querySelector('.card');
        }, null, { timeout: 15000 });
        const before = await page.evaluate(() => {
          const frame = document.getElementById('view');
          const doc = frame.contentDocument;
          const host = doc.getElementById('orbit');
          const root = host?.shadowRoot;
          const br = frame.getBoundingClientRect();
          return {
            layout: host?.dataset.ltLayout || '',
            frameHeight: br.height,
            // #2742: 판을 열기 전과 뒤를 같은 기준으로 견주려면 안쪽 높이도 미리 잰다.
            innerHeight: frame.contentWindow.innerHeight,
            cards: root ? [...root.querySelectorAll('.card')].filter(c => c.getClientRects().length).length : 0,
            center: root?.querySelector('.center')?.getBoundingClientRect().toJSON() || null,
          };
        });
        assert.equal(before.layout, 'ribbon');
        assert.ok(before.cards >= 1);
        await page.locator('#assist-toggle').click();
        await page.locator('#assist-panel:not([hidden])').waitFor();
        await page.waitForTimeout(250);
        const after = await page.evaluate(() => {
          const frame = document.getElementById('view');
          const doc = frame.contentDocument;
          const host = doc.getElementById('orbit');
          const root = host?.shadowRoot;
          const br = frame.getBoundingClientRect();
          const panel = document.getElementById('assist-panel').getBoundingClientRect();
          const titleEl = [...(root?.querySelectorAll('.card') || [])]
            .filter(c => c.getClientRects().length && !c.classList.contains('off'))
            .map(c => c.querySelector('.lt-fallback-title, .fallback-title, .card-title, .title'))
            .find(el => el?.getClientRects().length);
          const titleRect = titleEl?.getBoundingClientRect();
          return {
            layout: host?.dataset.ltLayout || '',
            frameHeight: br.height,
            frameBottom: br.bottom,
            panelTop: panel.top,
            innerHeight: frame.contentWindow.innerHeight,
            cards: root ? [...root.querySelectorAll('.card')].filter(c => c.getClientRects().length).length : 0,
            title: titleRect ? { top: br.top + titleRect.top, bottom: br.top + titleRect.bottom } : null,
          };
        });
        assert.equal(after.layout, 'ribbon', theme + ' 판 뒤에도 카드 배치가 그대로 ' + JSON.stringify(after));
        assert.ok(after.cards >= 1, theme + ' 판 뒤에도 카드가 보인다');
        assert.equal(Math.round(after.frameHeight), Math.round(before.frameHeight), theme + ' 위 화면 높이가 줄지 않는다 ' + JSON.stringify([before, after]));
        assert.equal(after.innerHeight, before.innerHeight, theme + ' 안쪽 높이도 그대로 ' + JSON.stringify([before, after]));
        if (after.title) assert.ok(after.title.bottom <= after.panelTop + 1, theme + ' 카드 제목이 반으로 잘리지 않는다 ' + JSON.stringify(after));
        assert.deepEqual(errors, []);
      } finally { await ctx.close(); }
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    await new Promise(ok => server.close(ok));
  }
});
