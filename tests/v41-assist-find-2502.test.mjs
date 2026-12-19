// #2502 AI 도우미 3단계 말로 찾기(화면): 도우미 판·쉬운 추가·순간 문맥. 창구는 가짜 답(helpers/assist-panel.mjs)이다.
// LT_ASSIST_FIND_REQUIRE=1 일 때 실행한다(CI 화면 잡 — 건너뜀=실패).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { serve } from './helpers/screen-audit.mjs';
import { openAssist, findReply, findReplyItem, assistWorkspace, askReply } from './helpers/assist-panel.mjs';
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

test('#2731 순간 0개 계정도 item 없이 질문을 전송하고 400·502·서버 순간 확인을 각각 안내한다', { skip: SKIP, timeout: 120000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const questions = {
      success: '여기서 무엇을 할 수 있어요?',
      badRequest: '형식 확인 부탁',
      unavailable: '연결 상태 확인 부탁',
      needsMoment: '서버 확인 부탁'
    };
    const run = await openAssist(browser, base, {
      workspace: assistWorkspace({ tagged: 0, untagged: 0 }),
      view: 'track32-bookshelf.html',
      answers: { ask: (body) => {
        if (body.question === questions.success) return askReply('자유 질문 답이에요.');
        if (body.question === questions.badRequest) return { http: { status: 400, body: { error: { code: 'assist_bad_request' } } } };
        if (body.question === questions.unavailable) return { http: { status: 502, body: { error: { code: 'assist_unreachable' } } } };
        return { http: { status: 400, body: { error: { code: 'assist_needs_moment' } } } };
      } }
    });
    try {
      const { page, record } = run;
      await openPanel(page);
      const input = page.locator('#assist-panel textarea');
      const notice = page.locator('.lt-assist-send-notice');
      const send = async (question, expected) => {
        await input.fill(question);
        await input.press('Enter');
        if (expected) {
          await page.waitForFunction(text => document.querySelector('.lt-assist-send-notice')?.textContent === text, expected);
          assert.equal(await notice.innerText(), expected);
          assert.equal(await input.inputValue(), question);
        }
      };
      await send(questions.success);
      await page.getByText('자유 질문 답이에요.', { exact: true }).waitFor();
      assert.equal(await input.inputValue(), '');
      assert.equal(record.assistCalls.length, 1);
      assert.equal(record.assistCalls[0].lane, 'ask');
      assert.equal('item' in record.assistCalls[0].body, false, '기본 문맥 스위치가 꺼져 있어도 item 칸을 만들지 않는다');
      assert.equal('screen_context' in record.assistCalls[0].body, false, '화면 문맥 스위치 기본 꺼짐은 그대로다');
      assert.equal(await page.getByText(ko['assist.notice.needsMoment'], { exact: true }).count(), 0, '화면이 먼저 순간 필요 안내를 내지 않는다');
      await send(questions.badRequest, ko['assist.notice.badRequest']);
      await send(questions.unavailable, ko['assist.error.aiUnavailable']);
      assert.notEqual(ko['assist.notice.badRequest'], ko['assist.error.aiUnavailable']);
      assert.equal(await page.getByText(ko['assist.notice.needsMoment'], { exact: true }).count(), 0);
      await send(questions.needsMoment, ko['assist.notice.needsMoment']);
      assert.deepEqual(record.assistCalls.map(call => call.lane), ['ask', 'ask', 'ask', 'ask']);
    } finally { await run.context.close(); }
  });
});

test('#2731 찾기 의도는 일반 질문 대신 말로 찾기 제안으로 이어지고 제안 단추가 find를 부른다', { skip: SKIP, timeout: 120000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const run = await openAssist(browser, base, { findEnabled: true, answers: { find: findReply(8) } });
    try {
      const { page, record } = run;
      await openPanel(page);
      const query = '스트레이 키즈 \uBB34\uB300 영상 찾아줘';
      const input = page.locator('#assist-panel textarea');
      await input.fill(query);
      await input.press('Enter');
      const offer = page.locator('button[data-find-offer]');
      await offer.waitFor();
      assert.equal(await offer.innerText(), ko['assist.find.offer']);
      assert.equal(record.assistCalls.length, 0, '제안을 고르기 전에는 일반 질문이나 찾기를 전송하지 않는다');
      await offer.click();
      await page.locator('.lt-assist-find-card').first().waitFor();
      assert.equal(await page.locator('.lt-assist-find-card').count(), 8);
      assert.deepEqual(record.assistCalls.map(call => [call.lane, call.body.query]), [['find', query]]);
      assert.equal(await page.getByText(query, { exact: true }).count(), 1, '원래 부탁을 대화에 두 번 넣지 않는다');
    } finally { await run.context.close(); }
  });
});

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

test('#2936 말로 찾기 판: 모호한 요청이면 더 자세히 알려 달라는 안내·예시·다시 해 보기 단추가 보이고 다시 보낸다', { skip: SKIP, timeout: 120000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const run = await openAssist(browser, base, {
      findEnabled: true,
      answers: { find: { status: 'clarify', clarify: true, items: [], partial: false, dropped: 0, example: '에이 콘서트 직캠' } }
    });
    try {
      const { page, record } = run;
      await openPanel(page);
      await runFindFromPanel(page, '그때 그 무대');
      const retry = page.locator('#assist-panel button[data-find-retry]');
      await retry.waitFor({ timeout: 10000 });
      const text = (await logText(page)).replace(/\s+/g, ' ');
      assert.ok(text.includes(ko['assist.find.clarify']), '더 자세히 알려 달라는 안내: ' + text);
      assert.ok(text.includes(ko['assist.find.clarifyExample'].replace('{example}', '에이 콘서트 직캠')), '내 트리 가수 예시: ' + text);
      assert.equal(await page.locator('.lt-assist-find-card').count(), 0, '모호한 요청에는 결과 카드를 보여 주지 않는다');
      assert.equal((await retry.innerText()).trim(), ko['assist.find.retry']);
      const before = record.assistCalls.length;
      await retry.click();
      for (let i = 0; i < 30 && record.assistCalls.length === before; i += 1) await new Promise((resolve) => setTimeout(resolve, 100));
      assert.ok(record.assistCalls.length > before, '다시 해 보기를 누르면 같은 문장을 다시 보낸다');
      assert.deepEqual(record.assistCalls.map((call) => [call.lane, call.body.query]), [['find', '그때 그 무대'], ['find', '그때 그 무대']]);
    } finally { await run.context.close(); }
  });
});

test('#2936 말로 찾기 판: 명확한 요청은 지금처럼 결과 카드를 보여 준다', { skip: SKIP, timeout: 120000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const run = await openAssist(browser, base, { findEnabled: true, answers: { find: findReply(3) } });
    try {
      const { page } = run;
      await openPanel(page);
      await runFindFromPanel(page, 'BTS 봄날 콘서트 라이브 무대');
      await page.locator('.lt-assist-find-card').first().waitFor({ timeout: 10000 });
      assert.equal(await page.locator('.lt-assist-find-card').count(), 3);
      assert.equal(await page.locator('#assist-panel button[data-find-retry]').count(), 0);
    } finally { await run.context.close(); }
  });
});

// #2957 말로 찾기 결과 카드: 길이와 무대·직캠·쇼츠·클립 이름표가 보이고, 도우미 판·쉬운 추가 두 화면이 같은 i18n 이름을 쓴다.
test('#2957 말로 찾기 결과 카드: 무대·직캠·쇼츠·클립 이름과 길이가 보이고 두 화면의 이름이 같다', { skip: SKIP, timeout: 180000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const items = [
      { ...findReplyItem(1), videoId: 'findvideo01', title: '무대 영상 하나', kind: 'stage', durationSeconds: 212, channel: '무대 채널' },
      { ...findReplyItem(2), videoId: 'findvideo02', title: '직캠 영상 둘', kind: 'fancam', durationSeconds: 185, channel: '직캠 채널' },
      { ...findReplyItem(3), videoId: 'findvideo03', title: '쇼츠 영상 셋', kind: 'shorts', durationSeconds: 42, channel: '쇼츠 채널' },
      { ...findReplyItem(4), videoId: 'findvideo04', title: '클립 영상 넷', kind: 'clip', durationSeconds: 95, channel: '클립 채널' }
    ];
    const run = await openAssist(browser, base, { width: 390, height: 844, touch: true, findEnabled: true, answers: { find: { items, partial: false, dropped: 0 } } });
    try {
      const { page } = run;
      await openPanel(page);
      await runFindFromPanel(page, 'BTS 콘서트 무대 직캠');
      const cards = page.locator('.lt-assist-find-card');
      await cards.first().waitFor({ timeout: 10000 });
      assert.equal(await cards.count(), 4);
      const panelSubs = (await page.locator('.lt-assist-find-card .lt-assist-candidate-sub').allInnerTexts()).map((x) => x.trim());
      assert.deepEqual(panelSubs, [
        ko['assist.find.kindStage'] + ' · 3:32 · 무대 채널',
        ko['assist.find.kindFancam'] + ' · 3:05 · 직캠 채널',
        ko['assist.find.kindShorts'] + ' · 0:42 · 쇼츠 채널',
        ko['assist.find.kindClip'] + ' · 1:35 · 클립 채널'
      ], '도우미 판 카드: 이름 · 길이 · 채널');
      await page.locator('.lt-assist-find-pick').first().click();
      await page.waitForFunction(() => document.querySelector('#write-panel')?.open === true, null, { timeout: 8000 });
      await page.locator('#write-tab-find').click();
      await page.waitForFunction(() => document.querySelector('#quick-find')?.hidden === false, null, { timeout: 8000 });
      await page.locator('#quick-find-input').fill('BTS 콘서트 무대 직캠');
      await page.locator('#quick-find-button').click();
      const quickCards = page.locator('#quick-find-results .quick-find-card');
      await quickCards.first().waitFor({ timeout: 10000 });
      assert.equal(await quickCards.count(), 4);
      const quickSubs = (await page.locator('#quick-find-results .quick-find-card .quick-search-sub').allInnerTexts()).map((x) => x.trim());
      assert.deepEqual(quickSubs, panelSubs, '쉬운 추가 말로 찾기 카드도 같은 이름·길이·채널');
      const all = (await quickCards.allInnerTexts()).join(' ');
      for (const key of ['kindStage', 'kindFancam', 'kindShorts', 'kindClip']) assert.ok(all.includes(ko['assist.find.' + key]), '이름표가 보인다: ' + key);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, '390 가로 넘침 없음');
    } finally { await run.context.close(); }
  });
});
