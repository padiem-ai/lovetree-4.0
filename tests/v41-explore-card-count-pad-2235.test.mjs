import { serve } from './helpers/screen-audit.mjs';
// #2235: 둘러보기 트리 카드의 '담긴 횟수' 줄이 카드 안쪽 여백 밖(왼쪽 가장자리)에 붙던 것을 고친다.
// 카드 안 모든 글줄(제목·만든 사람·순간·정보·담긴 횟수)의 왼쪽 끝이 같은 선(±1px)에 있고 카드 상자 안쪽 여백 안에 있는지
// 390·1440 × 밤·정원에서 잰다. 담긴 횟수가 0인 카드는 흐리게 보이고 문구는 그대로다.
// 크롬이 없는 곳(npm test)에서는 건너뛰고, LT_CARD_PAD_2235_REQUIRE=1(CI 화면 잡)에서는 건너뜀을 실패로 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';

const REQUIRE = process.env.LT_CARD_PAD_2235_REQUIRE === '1';
let skip = false;
try {
  if (!existsSync(chromium.executablePath())) skip = 'Playwright chromium이 설치되어 있지 않아 건너뜀';
} catch {
  skip = 'playwright 패키지가 없어 건너뜀';
}

const CARD = (i, saveCount) => ({
  shareId: 'share' + String(i).padStart(20, '0'), title: '공개 트리 ' + (i + 1), subject: '바다와 달', summary: '첫 기록',
  momentCount: 3 + i, createdAt: '2026-11-2' + i + 'T09:30:00.000Z', publicDisplayName: '공개자' + (i + 1),
  cover: { emotion: '설렘', title: '첫 순간', type: 'photo', url: '' }, emotions: ['설렘'], saveCount,
  stats: { hearts: 3, favorites: 1, hearted: false, favored: false, reactions: { heart: 3 }, mine: [] }
});

const MEASURE = () => {
  const cards = [...document.querySelectorAll('#community-list .community-card')];
  return cards.map(card => {
    const box = card.getBoundingClientRect();
    const lines = [...card.querySelectorAll('.community-card-title,.community-card-owner,.community-card-moment,.community-card-meta')]
      .filter(n => n.getBoundingClientRect().height > 0)
      .map(n => { const b = n.getBoundingClientRect(); return { cls: n.className.replace('community-card-', ''), left: +b.left.toFixed(1), text: (n.textContent || '').trim() }; });
    const saves = card.querySelector('[data-count-kind="save"]');
    return {
      cardLeft: +box.left.toFixed(1), cardRight: +box.right.toFixed(1),
      lines,
      savesText: saves ? (saves.getAttribute('aria-label') || '').trim() : null,
      savesEmpty: saves ? saves.classList.contains('community-card-count-empty') : null,
      savesOpacity: saves ? getComputedStyle(saves).opacity : null,
      savesColor: saves ? getComputedStyle(saves).color : null
    };
  });
};

test('#2235 트리 카드 모든 글줄이 같은 왼쪽 선에 있고 담긴 횟수 0은 흐리다(390·1440 밤·정원)', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 이 시험의 건너뜀이 실패다 — ${skip}`);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      for (const theme of ['night', 'garden']) {
        const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce', hasTouch: width <= 780, isMobile: width <= 780 });
        await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
        await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
        await ctx.route('**/api/community/shares**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [CARD(0, 0), CARD(1, 3)], totalVisible: 2, nextCursor: '', groups: [], groupsAll: [] }) }));
        await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [], prefs: {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-20T09:00:00.000Z' }) }));
        const page = await ctx.newPage();
        try {
          await page.goto(`${base}/v41/?account=1#explore`, { waitUntil: 'load', timeout: 60000 });
          await page.waitForSelector('#community-panel[open]', { timeout: 20000 });
          await page.waitForSelector('#community-list [data-count-kind="save"]', { timeout: 20000 });
          const tag = `${width}·${theme}`;
          const cards = await page.evaluate(MEASURE);
          assert.equal(cards.length, 2, `${tag}: 트리 카드 두 장이 보인다`);
          for (const card of cards) {
            // 같은 왼쪽 선(±1px): 카드 안 글줄의 왼쪽 끝이 모두 같다.
            const lefts = card.lines.map(l => l.left);
            const spread = Math.max(...lefts) - Math.min(...lefts);
            assert.ok(spread <= 1, `${tag}: 글줄 왼쪽 끝 차이 ${spread}px ≤ 1px (${JSON.stringify(card.lines.map(l => l.cls + ':' + l.left))})`);
            // 카드 상자 안쪽 여백 안: 왼쪽 끝이 카드 가장자리에서 1px 이상 안쪽이다(여백 14px·좁은 폭 10px).
            const pad = width <= 780 ? 10 : 14;
            for (const line of card.lines) {
              assert.ok(line.left >= card.cardLeft + pad - 1, `${tag}: ${line.cls} 왼쪽 끝 ${line.left}이 카드 왼쪽 ${card.cardLeft}보다 안쪽 여백 ${pad}px 안에 있다`);
              assert.ok(line.left <= card.cardLeft + pad + 1, `${tag}: ${line.cls} 왼쪽 끝이 다른 글줄의 여백 선(${pad}px)에서 1px 안에 있다`);
            }
          }
          // 담긴 횟수 문구는 그대로고, 0인 카드만 흐리다.
          const [zero, some] = cards;
          assert.equal(zero.savesText, '담긴 횟수 0', `${tag}: 문구 유지 — ${zero.savesText}`);
          assert.equal(zero.savesEmpty, true, `${tag}: 담긴 횟수 0 카드는 흐림 표시를 받는다`);
          assert.equal(zero.savesOpacity, '1', `${tag}: 흐림은 투명도가 아니라 역할 색으로 나타낸다(대비 보호)`);
          assert.notEqual(zero.savesColor, some.savesColor, `${tag}: 담긴 횟수 0 글자 색이 담긴 횟수 있는 카드와 다르다(${zero.savesColor})`);
          assert.equal(some.savesText, '담긴 횟수 3', `${tag}: 문구 유지 — ${some.savesText}`);
          assert.equal(some.savesEmpty, false, `${tag}: 담긴 횟수가 있으면 흐림 표시가 없다`);
          assert.equal(some.savesOpacity, '1', `${tag}: 담긴 횟수가 있으면 선명하다`);
        } finally { await ctx.close(); }
      }
    }
  } finally {
    if (browser) await browser.close();
    await new Promise(r => server.close(r));
  }
});
