// #2271 2단계: 방문 머리줄 '순간으로 보기' 입구 — 누르면 그 트리 범위로 순간 보기가 열린다.
// LT_VISIT_ENTRY_2271_REQUIRE=1일 때 브라우저 실측을 실행한다(건너뜀=실패 — CI 화면 잡 규칙과 같다).
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {createTree, addMoment} from '../src/domain.js';
import {closeAll} from './helpers/close-all.mjs';
import {startVisitWorld} from './helpers/visit-world-1929.mjs';

const REQUIRE = process.env.LT_VISIT_ENTRY_2271_REQUIRE === '1';
const {chromium} = await import('playwright').catch(() => ({}));
const available = !!chromium && existsSync(chromium.executablePath());
const stamp = '2026-11-20T00:00:00.000Z';
const input = i => ({
  subject: '한 팬의 무대 기록', title: '무대 순간 ' + (i + 1), date: '2026-11-20',
  note: '공연장 불빛이 천천히 켜졌어요', emotion: '설렘',
  url: 'https://youtu.be/' + String(3000 + i).padStart(11, '0')
});
let baseTree = createTree(input(0), stamp);
for (let i = 1; i < 6; i++) baseTree = addMoment(baseTree, input(i), baseTree.moments.at(-1).id, stamp);
const visitTree = {...baseTree, title: '에스파 산타 무대', coverMode: 'moment', coverMomentId: baseTree.moments[0].id};

function poster(url) {
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 270" width="480" height="270"><rect width="480" height="270" fill="#31234f"/><circle cx="240" cy="120" r="40" fill="#ffc9a1"/></svg>';
}

test('#2271 방문 머리줄 순간으로 보기 입구를 누르면 그 트리 범위로 순간 보기가 열린다', {
  skip: !REQUIRE && !available,
  timeout: 180000
}, async () => {
  assert.ok(available, '이 화면 시험에는 Chromium이 필요하다');
  const world = await startVisitWorld({ownerShelf: [{tree: visitTree, visibility: 'public'}]});
  let browser;
  try {
    browser = await chromium.launch({headless: true});
    for (const [width, height] of [[390, 844], [1440, 900]]) for (const theme of ['night', 'garden']) {
      const ctx = await browser.newContext({viewport: {width, height}, reducedMotion: 'reduce'});
      try {
        await ctx.route('**/*', route => {
          const url = new URL(route.request().url());
          if (url.hostname === 'i.ytimg.com') return route.fulfill({contentType: 'image/svg+xml', body: poster(url)});
          return url.origin === world.origin ? route.continue() : route.abort();
        });
        await ctx.addInitScript(t => localStorage.setItem('lt41.theme', t), theme);
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(world.origin + '/v41/#visit/' + world.shareId + '/shelf');
        const entry = page.locator('.lt-visitor-moments');
        await entry.waitFor({timeout: 15000});
        const box = await entry.evaluate(el => {
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          return {w: r.width, h: r.height, right: r.right, fontSize: cs.fontSize, opacity: cs.opacity, visibility: cs.visibility, href: el.getAttribute('href')};
        });
        assert.ok(box.h >= 44, width + 'px: 입구 높이 ' + box.h + 'px는 44px 이상이어야 한다');
        assert.ok(box.w <= width / 2, width + 'px: 입구 폭 ' + box.w + 'px는 화면 폭 절반을 넘지 않아야 한다');
        assert.ok(box.right <= width + 0.5, width + 'px: 입구 오른쪽 끝 ' + box.right + '이 화면 폭을 넘는다');
        assert.ok(box.fontSize !== '0px' && box.opacity === '1' && box.visibility === 'visible', width + 'px: 입구가 보여야 한다 ' + JSON.stringify(box));
        assert.equal(box.href, '#explore/moments?scope=tree&share=' + encodeURIComponent(world.shareId));
        if (width === 390) {
          assert.equal(await entry.innerText(), '순간');
          assert.ok(box.w >= 44, '입구 너비도 44px 이상');
          const layout = await entry.evaluate(el => {
            const comments = document.querySelector('.lt-visitor-social');
            const exit = document.querySelector('.lt-visit-exit');
            const r = el.getBoundingClientRect();
            return {
              scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, textOverflow: getComputedStyle(el).textOverflow,
              adjacentFonts: [comments, exit].map(button => getComputedStyle(button).fontSize),
              gaps: [r.left - comments.getBoundingClientRect().right, exit.getBoundingClientRect().left - r.right]
            };
          });
          assert.ok(layout.scrollWidth <= layout.clientWidth && layout.textOverflow !== 'ellipsis', JSON.stringify(layout));
          assert.deepEqual(layout.adjacentFonts, [box.fontSize, box.fontSize]);
          assert.ok(layout.gaps[0] > 0 && Math.abs(layout.gaps[0] - layout.gaps[1]) <= 1, JSON.stringify(layout.gaps));
        }
        // 누르면 그 트리 범위로 순간 보기가 열린다.
        await entry.click();
        await page.waitForURL(url => url.hash === '#explore/moments?scope=tree&share=' + encodeURIComponent(world.shareId), {timeout: 10000});
        await page.waitForFunction(() => {
          const stage = document.querySelector('#community-moments-panel .moments-stage');
          const trigger = document.querySelector('.moments-scope-trigger');
          return stage?.dataset?.ltMomentsId && trigger?.classList.contains('is-tree');
        }, null, {timeout: 15000});
        const scope = await page.evaluate(() => {
          const trigger = document.querySelector('.moments-scope-trigger');
          const stage = document.querySelector('#community-moments-panel .moments-stage');
          return {triggerText: trigger?.textContent || '', stageId: stage?.dataset?.ltMomentsId || ''};
        });
        assert.ok(scope.stageId, width + 'px ' + theme + ': 순간이 열려야 한다 ' + JSON.stringify(scope));
        assert.ok(scope.triggerText.includes('에스파 산타 무대'), width + 'px ' + theme + ': 범위 단추에 그 트리 이름이 보여야 한다 ' + JSON.stringify(scope));
        assert.deepEqual(errors.filter(e2 => !/localStorage/.test(e2)), []);
      } finally { await ctx.close(); }
    }
  } finally { await closeAll(() => browser?.close(), () => world.close()); }
});
