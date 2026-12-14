// #2613: 도우미 판 추천 칸 접기 — 처음 열면 펼침, 첫 질문·추천 선택·바깥누름에 접힘, '✦ 추천' 단추로 다시 펼침.
// 모든 type(기본·translate·help·quickadd·tree·board·book)에 같게 적용한다. LT_2613_REQUIRE=1 일 때 실행(CI 화면 잡).
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { serve } from './helpers/screen-audit.mjs';
import { openAssist, tidyReply, askReply } from './helpers/assist-panel.mjs';

const REQUIRE = process.env.LT_2613_REQUIRE === '1';
const SKIP = REQUIRE ? false : 'LT_2613_REQUIRE=1 일 때 실행';

async function withBrowser(t, run) {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  return run(browser, base);
}

const toggleOf = (page) => page.locator('#assist-panel .lt-assist-suggest-toggle');
const suggestOf = (page) => page.locator('#assist-panel .lt-assist-suggest');

async function assertSuggest(page, open, label) {
  assert.equal(await suggestOf(page).isVisible(), open, label + (open ? ' 추천 칸 펼침' : ' 추천 칸 접힘'));
  assert.equal(await toggleOf(page).getAttribute('aria-expanded'), String(open), label + ' aria-expanded=' + open);
  assert.equal((await toggleOf(page).innerText()).trim(), '✦ 추천', label + ' 단추 글자');
  const fold = page.locator('#assist-panel .lt-assist-suggest-fold');
  const strip = page.locator('#assist-panel .lt-assist-suggest-open');
  assert.equal(await fold.isVisible(), open, label + (open ? ' 머리 접기 단추가 보인다' : ' 접히면 머리 접기 단추는 숨는다'));
  if (open) assert.equal((await fold.innerText()).trim(), '접기', label + ' 접기 단추 글자');
  assert.equal(await strip.isVisible(), !open, label + (open ? ' 펼치기 줄은 숨는다' : ' 접히면 추천 펼치기 줄이 남는다'));
  if (!open) assert.equal((await strip.innerText()).trim(), '추천 펼치기', label + ' 펼치기 줄 글자');
}

async function openTyped(page, content) {
  if (!content) {
    await page.locator('#assist-toggle').click();
  } else {
    await page.evaluate((c) => window.dispatchEvent(new CustomEvent('lt41-assist-open', { detail: { initialContent: c } })), content);
  }
  await page.locator('#assist-panel:not([hidden])').waitFor({ timeout: 10000 });
}

const TYPES = [
  { label: '기본', content: null },
  { label: 'translate', content: { type: 'translate', id: 'c1', title: '번역', text: '오늘 무대에 오른 노래' } },
  { label: 'help', content: { type: 'help', id: 'settings', title: '사용법', text: '설정: 계정' } },
  { label: 'quickadd', content: { type: 'quickadd', id: 'quickadd', title: '쉬운 추가', text: '주소: https://youtu.be/x' } },
  { label: 'tree', content: { type: 'tree', id: 'tree', title: '트리', text: '트리: 도우미 시험 트리 · 순간 8개 · 태그 없는 순간 5개' } },
  { label: 'board', content: { type: 'board', id: 'board', title: '보드', text: '트리: 도우미 시험 트리 · 선택한 순간: 무대 2' } },
  { label: 'book', content: { type: 'book', id: 'book', title: '책', text: '트리: 도우미 시험 트리 · 지금 장: 무대 1' } },
];

test('#2613 추천 칸: 모든 type에서 처음 펼침 → 첫 질문에 접힘(키보드 초점) → 단추로 펼침 → 선택·바깥에 접힘', { skip: SKIP, timeout: 300000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    for (const { label, content } of TYPES) {
      const run = await openAssist(browser, base, { width: 1440, height: 900, theme: 'night', answers: { ask: askReply('네, 맡겨 주세요.'), 'tree-tidy': tidyReply(['m4']) } });
      try {
        const { page } = run;
        await openTyped(page, content);
        await assertSuggest(page, true, label + ' 처음 열면');

        // 첫 질문 보내기(키보드 Enter) → 접히고 초점이 '✦ 추천' 단추로 간다.
        const input = page.locator('#assist-panel textarea');
        await input.fill('이건 어때요?');
        await page.keyboard.press('Enter');
        await assertSuggest(page, false, label + ' 첫 질문 뒤');
        assert.equal(await page.evaluate(() => document.activeElement?.className), 'lt-assist-suggest-toggle', label + ' 키보드 뒤 초점은 추천 단추');

        // 마우스로 단추를 누르면 다시 펼치되 포커스 테두리는 그리지 않는다(:focus-visible가 가른다).
        await toggleOf(page).click();
        await assertSuggest(page, true, label + ' 단추로 다시 펼침');
        assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.lt-assist-suggest-toggle')).outlineStyle), 'none', label + ' 마우스 열기에는 테두리 없음');

        // 바깥(대화 칸)을 누르면 접힌다.
        await page.locator('#assist-panel .lt-assist-log').click();
        await assertSuggest(page, false, label + ' 바깥누름 뒤');

        // 다시 펼쳐 추천 하나를 키보드로 고르면 접힌다.
        await toggleOf(page).click();
        await assertSuggest(page, true, label + ' 다시 펼침');
        const pickLabel = label === 'tree' ? '태그 없는 순간 채워 줘' : null;
        const quick = pickLabel
          ? page.locator('#assist-panel button[data-feature="tree_tidy"]')
          : (label === 'quickadd'
            ? page.locator('#assist-panel button[data-assist-question="어느 트리에 담을까?"]')
            : page.locator('#assist-panel .lt-assist-suggest button:not(:disabled)').first());
        await quick.focus();
        await page.keyboard.press('Enter');
        await assertSuggest(page, false, label + ' 추천 고른 뒤');
        if (label === 'tree') await page.locator('.lt-a2ui-choicepicker').first().waitFor({ timeout: 10000 });
      } finally { await run.context.close(); }
    }
  });
});

test('#2613 390 측정: 접힌 뒤 대화 칸이 늘고 첫 말·함께 보낼 내용이 잘리지 않는다', { skip: SKIP, timeout: 180000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const run = await openAssist(browser, base, { width: 390, height: 844, theme: 'night', touch: true, answers: { ask: askReply('네, 맡겨 주세요.') } });
    try {
      const { page } = run;
      await openTyped(page, TYPES[4].content);
      const before = await page.evaluate(() => {
        const panel = document.getElementById('assist-panel');
        const log = panel.querySelector('.lt-assist-log');
        const summary = panel.querySelector('.lt-assist-context summary');
        const suggest = panel.querySelector('.lt-assist-suggest');
        const greeting = panel.querySelector('[data-kind="greeting"]');
        return {
          logH: log.clientHeight,
          greetTopGap: Math.round(greeting.getBoundingClientRect().top - log.getBoundingClientRect().top),
          overSuggest: Math.round(summary.getBoundingClientRect().bottom - suggest.getBoundingClientRect().top),
        };
      });
      assert.ok(before.greetTopGap >= -1, '펼침: 첫 말 말풍선이 위에서 안 잘린다 ' + JSON.stringify(before));
      assert.ok(before.overSuggest <= 1, '펼침: 함께 보낼 내용 줄이 다 보인다 ' + JSON.stringify(before));

      const input = page.locator('#assist-panel textarea');
      await input.fill('이건 어때요?');
      await page.keyboard.press('Enter');
      await page.getByText('네, 맡겨 주세요.').waitFor({ timeout: 8000 });
      await assertSuggest(page, false, '390 접힌 뒤');
      const after = await page.evaluate(() => {
        const panel = document.getElementById('assist-panel');
        const log = panel.querySelector('.lt-assist-log');
        const summary = panel.querySelector('.lt-assist-context summary');
        const form = panel.querySelector('.lt-assist-compose');
        return {
          logH: log.clientHeight,
          contextOverCompose: Math.round(summary.getBoundingClientRect().bottom - form.getBoundingClientRect().top),
        };
      });
      const gain = after.logH - before.logH;
      assert.ok(gain >= 44, '접힌 뒤 대화 칸이 늘었다(+44px 이상): ' + JSON.stringify({ before, after, gain }));
    } finally { await run.context.close(); }
  });
});
