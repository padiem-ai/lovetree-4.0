// #2502 AI 도우미 3단계 말로 찾기(화면): 도우미 판·쉬운 추가·순간 문맥. 창구는 가짜 답(helpers/assist-panel.mjs)이다.
// LT_ASSIST_FIND_REQUIRE=1 일 때 실행한다(CI 화면 잡 — 건너뜀=실패).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { serve } from './helpers/screen-audit.mjs';
import { openAssist, findReply } from './helpers/assist-panel.mjs';
import ko from '../public/v41/i18n/ko.mjs';

const REQUIRE = process.env.LT_ASSIST_FIND_REQUIRE === '1';
const SKIP = REQUIRE ? false : 'LT_ASSIST_FIND_REQUIRE=1 일 때 실행';

async function withBrowser(t, run) {
  if (!existsSync(chromium.executablePath())) assert.fail('Playwright Chromium 없음');
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  return run(browser, base);
}
const openPanel = async (page) => { await page.locator('#assist-toggle').click(); await page.locator('#assist-panel:not([hidden])').waitFor(); };
const logText = (page) => page.locator('.lt-assist-log').first().innerText();

async function runFindFromPanel(page, query) {
  await page.locator('button[data-feature="find"]').click();
  const input = page.getByRole('textbox', { name: '도우미에게 묻기' });
  assert.equal(await input.getAttribute('placeholder'), ko['assist.find.placeholder'], '말로 찾기 안내가 입력칸에 뜬다');
  await input.fill(query);
  await page.locator('.lt-assist-send').click();
}

test('#2502 말로 찾기 판: 찾는 중 안내·후보 카드(썸네일·제목·채널·이유·담기)·담으면 쉬운 추가 확인이 열리고 요청은 문장·트리만 보낸다', { skip: SKIP, timeout: 300000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    for (const [width, height, theme] of [[1440, 900, 'night'], [390, 844, 'garden']]) {
      const run = await openAssist(browser, base, {
        width, height, theme, touch: width < 600, findEnabled: true,
        answers: { find: { http: { delay: 1500, body: findReply(5) } } }
      });
      try {
        const { page, record } = run, l = width + ' ' + theme;
        await openPanel(page);
        const findBtn = page.locator('#assist-panel button[data-feature="find"]');
        assert.equal(await findBtn.count(), 1, l + ' 추천 칸에 말로 찾기 단추가 있다');
        assert.equal(await findBtn.innerText(), ko['assist.suggest.find']);
        await runFindFromPanel(page, '2019 콘서트에서 부른 봄날 직캠');
        await page.locator('.lt-assist-log').getByText('찾는 중…(10~20초)').waitFor({ timeout: 8000 });
        const cards = page.locator('.lt-assist-find-card');
        await cards.first().waitFor({ timeout: 15000 });
        assert.equal(await cards.count(), 5, l + ' 후보 카드 5장');
        const first = await cards.first().innerText();
        assert.match(first, /실제 제목 1/, l + ' ' + first);
        assert.match(first, /실제 채널/, l);
        assert.match(first, /2019 콘서트에서 부른 직캠이에요/, l + ' 이유가 보인다');
        const pick = page.locator('.lt-assist-find-pick').first();
        const pb = await pick.boundingBox();
        assert.ok(pb && pb.width >= 44 && pb.height >= 44, l + ' 담기 단추 44px ' + JSON.stringify(pb));
        assert.deepEqual(record.assistCalls.map((c) => [c.lane, c.body.query, c.body.tree_id, c.body.moment_id]), [['find', '2019 콘서트에서 부른 봄날 직캠', 't1', undefined]], l + ' 브라우저는 문장·트리 id만 보낸다 ' + JSON.stringify(record.assistCalls));
        await pick.click();
        await page.waitForFunction(() => document.querySelector('#write-panel')?.open === true, null, { timeout: 8000 });
        assert.match(await page.locator('#quick-url').inputValue(), /findvideo01/, l + ' 고른 주소로 쉬운 추가가 열린다');
        await page.locator('#write-tab-find').click();
        await page.waitForFunction(() => document.querySelector('#quick-find')?.hidden === false, null, { timeout: 8000 });
        assert.equal(await page.locator('#quick-find').isVisible(), true, l + ' 찾아서 추가에 말로 찾기 칸이 보인다');
        assert.match(await page.locator('.quick-find-hint').innerText(), /낱말로/, l + ' 두 찾기를 가르는 안내 한 줄');
        // 쉬운 추가 안 말로 찾기도 같은 후보를 그린다.
        await page.locator('#quick-find-input').fill('봄날 직캠');
        await page.locator('#quick-find-button').click();
        await page.locator('#quick-find-results .quick-find-card').first().waitFor({ timeout: 10000 });
        assert.equal(await page.locator('#quick-find-results .quick-find-card').count(), 5, l + ' 쉬운 추가 후보 5장');
        await page.locator('#quick-find-results .quick-find-pick').first().click();
        assert.match(await page.locator('#quick-url').inputValue(), /findvideo01/, l + ' 쉬운 추가에서 고르면 주소 칸에 들어간다');
      } finally { await run.context.close(); }
    }
  });
});

test('#2502 말로 찾기 판: partial이면 일부만 찾았다고 알리고, 0개면 주소·낱말 검색 안내, 창구 문제면 한 줄로 끝난다', { skip: SKIP, timeout: 200000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const cases = [
      ['partial', findReply(2, { partial: true }), async (page) => {
        assert.match(await page.locator('.lt-assist-find-partial').innerText(), /일부만 찾았어요/);
        assert.equal(await page.locator('.lt-assist-find-card').count(), 2);
      }],
      ['empty', findReply(0), async (page) => {
        assert.match(await logText(page), /못 찾았어요 — 주소를 붙여 넣거나 낱말 검색을 써 주세요/);
        assert.equal(await page.locator('.lt-assist-find-card').count(), 0);
      }],
      ['unavailable', { http: { status: 503, body: { error: { code: 'find_unavailable' } } } }, async (page) => {
        assert.match(await logText(page), /지금은 말로 찾을 수 없어요/);
        assert.equal(await page.locator('.lt-assist-find-card').count(), 0);
      }]
    ];
    for (const [name, answer, check] of cases) {
      const run = await openAssist(browser, base, { findEnabled: true, answers: { find: answer } });
      try {
        const { page } = run;
        await openPanel(page);
        await runFindFromPanel(page, '2019 콘서트 봄날 직캠');
        await page.waitForFunction((word) => document.querySelector('.lt-assist-log')?.textContent.includes(word), name === 'partial' ? '일부만 찾았어요' : name === 'empty' ? '못 찾았어요' : '지금은 말로 찾을 수 없어요', { timeout: 10000 });
        await check(page);
      } finally { await run.context.close(); }
    }
  });
});

test('#2502 순간 화면: 이 노래 다른 무대 찾기 단추 하나로 문장 없이 찾고, 순간 문맥을 함께 보낸다', { skip: SKIP, timeout: 200000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const run = await openAssist(browser, base, { findEnabled: true, view: 'track59-sketchbook.html', answers: { find: findReply(3) } });
    try {
      const { page, record } = run;
      await openPanel(page);
      assert.equal(await page.locator('#assist-panel button[data-find-other]').count(), 0, '문맥 없는 기본 판에는 다른 무대 단추가 없다');
      await page.keyboard.press('Escape');
      await page.locator('#assist-panel').waitFor({ state: 'hidden' });
      await page.evaluate((content) => window.dispatchEvent(new CustomEvent('lt41-assist-open', { detail: { initialContent: content } })), { type: 'book', id: 'book', title: '책', text: '지금 장: 무대 1', momentId: 'm1' });
      await page.locator('#assist-panel:not([hidden])').waitFor();
      const other = page.locator('#assist-panel button[data-find-other]');
      assert.equal(await other.count(), 1, '순간 문맥이 있으면 다른 무대 단추가 있다');
      assert.equal(await other.innerText(), ko['assist.suggest.findOther']);
      await other.click();
      await page.locator('.lt-assist-find-card').first().waitFor({ timeout: 10000 });
      assert.equal(await page.locator('.lt-assist-find-card').count(), 3);
      assert.deepEqual(record.assistCalls.map((c) => [c.lane, c.body.query, c.body.moment_id]), [['find', '', 'm1']], '문장 없이 순간 id만 보낸다');
    } finally { await run.context.close(); }
  });
});

test('#2502 스위치 꺼짐: 판과 쉬운 추가에서 말로 찾기 입구가 숨는다', { skip: SKIP, timeout: 200000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const run = await openAssist(browser, base, { findEnabled: false });
    try {
      const { page } = run;
      await openPanel(page);
      assert.equal(await page.locator('#assist-panel button[data-feature="find"]').count(), 0, '판 추천 칸에 말로 찾기가 없다');
      assert.equal(await page.locator('#assist-panel button[data-feature="tree_tidy"]:not(:disabled)').count(), 1, '다른 추천은 그대로 있다');
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('lt41-quickadd-pick', { detail: { url: 'https://www.youtube.com/watch?v=findvideo01' } })));
      await page.waitForFunction(() => document.querySelector('#write-panel')?.open === true, null, { timeout: 8000 });
      await page.locator('#quick-find').waitFor({ state: 'attached' });
      assert.equal(await page.locator('#quick-find').isVisible(), false, '쉬운 추가 말로 찾기 칸이 숨는다');
      assert.equal(await page.locator('#quick-search').isVisible(), false, '쉬운 추가에는 낱말 검색이 없다');
      assert.equal(await page.locator('#quick-find-guide').isVisible(), true, '쉬운 추가에는 찾아서 추가 안내가 있다');
      await page.locator('#write-tab-find').click();
      assert.equal(await page.locator('#quick-search').isVisible(), true, '찾아서 추가에 낱말 검색은 그대로 있다');
      assert.equal(await page.locator('#quick-find').isVisible(), false, '스위치가 꺼지면 말로 찾기 칸이 숨는다');
    } finally { await run.context.close(); }
  });
});
