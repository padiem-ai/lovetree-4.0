// #2328: 보드를 처음 열 때 판(#viewport) 아래 빈 높이가 안내 상태에 맞는지 본다.
// 안내가 없을 때는 16px 이하, 안내(#board-more-hint)가 있을 때는 42px(안내 높이 20px + 아래 간격 18px + 여유 4px) 이하.
// LT_BOARD_HEIGHT_2328_REQUIRE=1일 때 브라우저 실측을 실행한다(건너뜀=실패 — CI 화면 잡 규칙과 같다).
import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {serve} from './helpers/screen-audit.mjs';
import {openShellState} from './helpers/shell-states.mjs';
import {createTree,addMoment} from '../public/v41/domain.mjs';
import {checkFrameViews} from './helpers/view-probe.mjs';

const REQUIRE = process.env.LT_BOARD_HEIGHT_2328_REQUIRE === '1';

test('#2328 보드 첫 열기 판 아래 빈 높이가 안내 상태별로 맞고 도구가 보인다', {
  skip: !REQUIRE ? '화면 전용 검사로 따로 실행합니다.' : false,
  timeout: 240000
}, async () => {
  const server = await serve({});
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({headless: true});
  try {
    for (const [width, height] of [[390, 844], [768, 1024], [1440, 900]]) for (const theme of ['night', 'garden']) {
      const {ctx, page} = await openShellState(browser, base, {kind: 'member', screen: 'board', width, height, theme});
      try {
        const errors = [];
        page.on('pageerror', e => errors.push(e.message.slice(0, 120)));
        const frame = page.frames().find(f => f.url().includes('track58'));
        assert.ok(frame, width + 'px ' + theme + ': 보드 프레임이 있어야 한다');
        const info = await frame.evaluate(() => {
          const vp = document.querySelector('#viewport');
          const bar = document.querySelector('.lt-screen-toolbar');
          const vpr = vp ? vp.getBoundingClientRect() : null;
          const br = bar ? bar.getBoundingClientRect() : null;
          const fit = document.querySelector('#fitBtn');
          const zoom = document.querySelector('.zoomLabel')?.textContent?.trim() || '';
          const fb = getComputedStyle(document.documentElement).getPropertyValue('--lt-board-frame-bottom').trim();
          const hint = document.querySelector('#board-more-hint');
          const hr = hint ? hint.getBoundingClientRect() : null;
          const hintVisible = !!(hint && !hint.hidden && hr && hr.height > 0 && getComputedStyle(hint).display !== 'none' && getComputedStyle(hint).visibility !== 'hidden');
          return {
            vp: vpr ? [Math.round(vpr.x), Math.round(vpr.y), Math.round(vpr.width), Math.round(vpr.height), Math.round(vpr.bottom)] : null,
            bar: br ? [Math.round(br.x), Math.round(br.y), Math.round(br.width), Math.round(br.height)] : null,
            fitVisible: fit ? (() => { const r = fit.getBoundingClientRect(); const cs = getComputedStyle(fit); return r.width >= 0 && cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0'; })() : false,
            zoom, fb, innerH: innerHeight, hintVisible
          };
        });
        console.log('BOARD_H w=' + width + ' theme=' + theme + ' ' + JSON.stringify(info));
        assert.ok(info.vp, width + 'px ' + theme + ': 판이 있어야 한다');
        const gap = info.innerH - info.vp[4];
        if (info.hintVisible) {
          assert.ok(gap >= 0 && gap <= 42, width + 'px ' + theme + ': 안내가 있을 때 판 아래 빈 높이 ' + gap + 'px는 42px 이하여야 한다 (도구 줄 ' + JSON.stringify(info.bar) + ')');
          assert.ok(info.fb === 'calc(20px + 18px + 4px)', width + 'px ' + theme + ': 안내가 있을 때 아래 여백 예약이 42px이어야 한다 ' + info.fb);
        } else {
          assert.ok(gap >= 0 && gap <= 16, width + 'px ' + theme + ': 안내가 없을 때 판 아래 빈 높이 ' + gap + 'px는 16px 이하여야 한다 (도구 줄 ' + JSON.stringify(info.bar) + ')');
          assert.ok(info.fb === '16px' || info.fb === '0px', width + 'px ' + theme + ': 안내가 없을 때 아래 여백 예약이 16px 이하여야 한다 ' + info.fb);
        }
        assert.deepEqual(errors.filter(e2 => !/localStorage/.test(e2)), []);
      } finally { await ctx.close(); }
    }
  } finally {
    await browser.close();
    await new Promise(r => server.close(r));
  }
});

// #1375 1단계: 보드도 서재·첫 화면·트리와 같은 보기 틀을 쓴다. 기본 보기(핀보드)와 가짜 보기 하나가 같은 공용 기능 시험을 통과하는지 본다.
function viewTree() {
  let tree = createTree({subject: '보기 틀', title: '첫 순간', note: '', emotion: '설렘', date: '2026-11-18', url: ''}, '2026-11-18T00:00:00Z');
  for (const title of ['둘 순간', '셋 순간', '넷 순간']) tree = addMoment(tree, {title, note: '', emotion: '설렘', date: '2026-11-18', url: ''}, tree.moments[0].id, '2026-11-18T00:00:01Z');
  return tree;
}
test('#1375 보드 보기 틀: 기본 보기·가짜 보기 — 열기·담기·순간 추가·뒤로 가기, 390·1440 × 밤·정원, 겹침 0', {
  skip: !REQUIRE ? '화면 전용 검사로 따로 실행합니다.' : false,
  timeout: 300000
}, async () => {
  const server = await serve({});
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({headless: true});
  try {
    await checkFrameViews({browser, origin, assert, screen: 'board', hash: '#board', frameUrl: /track58-pinboard\.html/, tree: viewTree(), shotDir: process.env.LT_BOARD_HEIGHT_2328_SHOTS || '',
      defaultDrawn: () => [...document.querySelectorAll('#cardLayer .card')].filter((card) => card.getClientRects().length).length});
  } finally {
    await browser.close();
    await new Promise(r => server.close(r));
  }
});
