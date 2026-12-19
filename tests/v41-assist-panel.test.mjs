// #2501 AI 도우미 판·작은 대화창·A2UI 체크 카드(화면). 1440·390 × 밤·정원에서 수치로 잰다. 도우미 창구는 가짜 답(helpers/assist-panel.mjs)이다.
// LT_2501_REQUIRE=1 일 때 실행한다. 핵심 계산(A2UI 데이터·기록·엔진)은 v41-assist-core.test.mjs가 브라우저 없이 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { serve } from './helpers/screen-audit.mjs';
import { openAssist, assistWorkspace, tidyReply, introReply, askReply, reviewReply, moreVideosReply } from './helpers/assist-panel.mjs';
import ko from '../public/v41/i18n/ko.mjs';

const REQUIRE = process.env.LT_2501_REQUIRE === '1';
const SKIP = REQUIRE ? false : 'LT_2501_REQUIRE=1 일 때 실행';
const COMBOS = [[1440, 900, 'night'], [1440, 900, 'garden'], [390, 844, 'night'], [390, 844, 'garden']];
const label = ([w, , theme]) => w + ' ' + theme;

async function withBrowser(t, run) {
  if (!existsSync(chromium.executablePath())) assert.fail('Playwright Chromium 없음');
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  return run(browser, base);
}
async function each(t, run, options = () => ({})) {
  await withBrowser(t, async (browser, base) => {
    for (const combo of COMBOS) {
      const [width, height, theme] = combo;
      await t.test(label(combo), async () => {
        const session = await openAssist(browser, base, { width, height, theme, touch: width < 600, ...options(combo) });
        const problems = [];
        session.page.on('pageerror', (error) => problems.push(error.message));
        try { await run(session, combo); assert.deepEqual(problems, [], label(combo) + ' 화면 오류 없음'); } finally { await session.context.close(); }
      });
    }
  });
}
const box = (page, selector) => page.locator(selector).boundingBox();
const openPanel = async (page) => { await page.locator('#assist-toggle').click(); await page.locator('#assist-panel:not([hidden])').waitFor(); };
// #2613: 추천 칸은 첫 선택·질문 뒤 접히므로, 다시 고르려면 '✦ 추천' 단추로 먼저 펼친다.
const ensureSuggestOpen = async (page) => {
  if (!(await page.locator('#assist-panel .lt-assist-suggest').isVisible())) await page.locator('#assist-panel .lt-assist-suggest-toggle').click();
};
const logText = (page) => page.locator('.lt-assist-log').first().innerText();
const putsWithMoments = (record) => record.puts.filter((p) => (p.state || p.document || {}).trees);
const savedTree = (record) => (record.workspace.state.trees || [])[0];
// 글자색과 그 뒤 첫 불투명 배경의 대비(WCAG)·글자 크기.
const contrastProbe = (selectors) => {
  const rgb = (css) => (css.match(/[\d.]+/g) || []).map(Number);
  const lum = ([r, g, b]) => [r, g, b].map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const bgOf = (el) => { for (let at = el; at; at = at.parentElement) { const c = rgb(getComputedStyle(at).backgroundColor); if (c.length >= 3 && (c[3] ?? 1) >= 0.95) return c; } return [255, 255, 255]; };
  return selectors.flatMap((sel) => [...document.querySelectorAll(sel)].filter((el) => el.getClientRects().length && el.textContent.trim() && !el.disabled).map((el) => {
    const a = lum(rgb(getComputedStyle(el).color)), b = lum(bgOf(el));
    return { sel, text: el.textContent.trim().slice(0, 16), ratio: Math.round((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) * 100) / 100, size: parseFloat(getComputedStyle(el).fontSize) };
  }));
};

test('#2920 도우미 분류 점검 카드: 고칠 안 0개면 짚은 곳만 안내와 닫기 단추만 보이고 체크상자·확인 문구가 없다(1280·390)', { skip: SKIP, timeout: 200000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    for (const [width, height] of [[1280, 900], [390, 844]]) {
      const tag = width + ' 분류 점검';
      const { context, page, record } = await openAssist(browser, base, {
        width, height, touch: width === 390, reviewEnabled: true,
        answers: { 'tree-review': reviewReply({ findings: [{ kind: 'tag_mismatch', moment_ids: ['m2'], branch_id: null, reason: '태그가 달라요.' }], proposals: [] }) }
      });
      try {
        await openPanel(page);
        await page.locator('button[data-feature="tree_review"]').click();
        const card = page.locator('#assist-panel [data-kind=card]');
        await card.waitFor({ timeout: 15000 });
        const text = (await card.innerText()).replace(/\s+/g, ' ').trim();
        assert.ok(text.includes('짚은 곳만 있어요. 지금 바꿀 것은 없어요.'), tag + ' 고칠 안 0개 안내: ' + text);
        assert.ok(!text.includes('고칠 안을 확인해 주세요') && !text.includes('쓸 것만 체크해 두세요') && !text.includes('반영할 제안을 골라 주세요'), tag + ' 확인·체크 문구 없음: ' + text);
        assert.equal(await card.locator('input[type=checkbox]').count(), 0, tag + ' 체크상자 없음');
        assert.equal(await card.locator('.lt-a2ui-button[data-variant=primary]').count(), 0, tag + ' 반영 단추 없음');
        const buttons = card.locator('.lt-a2ui-button');
        assert.equal(await buttons.count(), 1, tag + ' 단추는 닫기 하나');
        assert.equal((await buttons.first().innerText()).trim(), '닫기');
        await buttons.first().click();
        await page.waitForFunction(() => !document.querySelector('#assist-panel [data-kind=card]'), null, { timeout: 10000 });
        assert.match((await logText(page)).replace(/\s+/g, ' '), /닫았어요\. 바뀐 것은 없어요\./, tag + ' 닫은 뒤 안내');
        assert.deepEqual(record.puts, [], tag + ' 아무것도 저장하지 않는다');
      } finally { await context.close(); }
    }
  });
});

test('#2501 도우미 판: 머리줄 ✦ 단추로 열고 닫기·초점·PC는 화면이 400px 줄어 함께 보임·휴대폰은 반/전체·누름 44px·글자 12px·대비 4.5·흐림 없음', { skip: SKIP, timeout: 300000 }, async (t) => {
  await each(t, async ({ page }, combo) => {
    const [width] = combo, l = label(combo);
    const toggle = page.locator('#assist-toggle');
    assert.equal(await toggle.evaluate((el) => el.hidden), false, l + ' 내 기록을 보는 회원에게 ✦ 도우미 단추가 보인다');
    const tb = await toggle.boundingBox();
    assert.ok(tb.width >= 44 && tb.height >= 44, l + ' 머리줄 단추 44px ' + JSON.stringify(tb));
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
    const stage0 = await box(page, '#stage'), view0 = await box(page, '#view');
    await openPanel(page);
    assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'assist-panel-title', l + ' 열면 초점이 판 제목으로');
    const stage = await box(page, '#stage'), panel = await box(page, '#assist-panel'), view = await box(page, '#view');
    if (width >= 781) {
      assert.ok(Math.abs(panel.width - 400) <= 1, l + ' PC 판 폭 400 ' + panel.width);
      assert.ok(Math.abs(view.width - (stage.width - 400)) <= 1 && view.width < view0.width, l + ' 화면이 400px 줄었다 ' + view0.width + ' → ' + view.width);
      assert.ok(view.x + view.width <= panel.x + 1, l + ' 화면과 판이 겹치지 않는다');
      assert.ok(Math.abs(panel.y - stage.y) <= 1 && Math.abs(panel.height - stage.height) <= 1, l + ' 판은 화면 칸 높이를 채운다');
      assert.equal(await page.evaluate(() => document.body.dataset.ltAssist), 'side');
      assert.equal(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.id, { x: view.x + view.width / 2, y: view.y + view.height / 2 }), 'view', l + ' 판이 열린 채로 아래 화면을 계속 만질 수 있다');
      assert.equal(await page.evaluate(() => document.querySelector('#view').contentWindow.innerWidth), Math.round(view.width), l + ' 화면 안쪽도 같은 폭으로 다시 맞춘다');
    } else {
      assert.equal(await page.evaluate(() => document.body.dataset.ltAssist), 'half', l + ' 휴대폰은 반 화면으로 올라온다');
      assert.ok(Math.abs(panel.height - stage.height / 2) <= 2 && Math.abs(panel.y + panel.height - (stage.y + stage.height)) <= 1, l + ' 아래 절반 ' + JSON.stringify([panel, stage]));
      assert.ok(Math.abs(view.height - stage.height) <= 2, l + ' 위 화면은 실제 높이를 유지한다'); // #2501
      const size = page.locator('.lt-assist-size');
      assert.equal(await size.getAttribute('aria-pressed'), 'false');
      await size.click();
      const full = await box(page, '#assist-panel');
      assert.ok(Math.abs(full.y - stage.y) <= 1 && Math.abs(full.height - stage.height) <= 1, l + ' 전체 화면 ' + JSON.stringify(full));
      assert.equal(await size.getAttribute('aria-pressed'), 'true');
      await size.click();
      assert.ok(Math.abs((await box(page, '#assist-panel')).height - stage.height / 2) <= 2, l + ' 반 화면으로 돌아온다');
    }
    // 누름 영역·글자·대비·흐림·영상 위 덮개 없음
    const sizes = await page.evaluate(() => [...document.querySelectorAll('#assist-panel button')].filter((b) => b.getClientRects().length).map((b) => { const r = b.getBoundingClientRect(); return { id: b.className, w: r.width, h: r.height }; }));
    assert.ok(sizes.length >= 3 && sizes.every((s) => s.w >= 44 && s.h >= 44), l + ' 판 안 단추 누름 영역 44px ' + JSON.stringify(sizes.filter((s) => s.w < 44 || s.h < 44)));
    for (const c of await page.evaluate(contrastProbe, ['#assist-panel h2', '.lt-assist-speaker', '.lt-assist-msg p', '.lt-assist-suggest-title', '.lt-assist-suggest-btn', '.lt-assist-close'])) assert.ok(c.ratio >= 4.5 && c.size >= 12, l + ' 대비·글자 ' + JSON.stringify(c));
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#assist-panel, #assist-panel *')].filter((el) => { const s = getComputedStyle(el); return (s.backdropFilter && s.backdropFilter !== 'none') || /blur/.test(s.filter); }).length), 0, l + ' 흐림 효과 없음');
    assert.equal(await page.locator('#assist-panel iframe, #assist-panel video').count(), 0, l + ' 영상 위·판 안에 재생기 없음');
    assert.equal(await page.locator('.lt-assist-privacy').count(), 0, l + ' 맨 위 안내 줄은 없다');
    // Esc: 닫히고 초점이 단추로 돌아오며 화면이 원래 폭으로
    await page.keyboard.press('Escape');
    await page.locator('#assist-panel').waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'assist-toggle', l + ' Esc 뒤 초점 복귀');
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
    assert.ok(Math.abs((await box(page, '#view')).width - view0.width) <= 1 && Math.abs((await box(page, '#stage')).height - stage0.height) <= 1, l + ' 닫으면 화면이 원래 크기');
    assert.equal(await page.evaluate(() => document.body.hasAttribute('data-lt-assist')), false);
    await toggle.click();
    await page.locator('#assist-panel:not([hidden])').waitFor();
    await page.locator('.lt-assist-close').click();
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'assist-toggle', l + ' ×로 닫아도 초점 복귀');
    if (width >= 781) {
      const extra = await toggle.evaluate(button => {
        const added = document.createElement('button');
        added.textContent = 'C';
        button.parentElement.append(added);
        const right = document.getElementById('account-avatar').getBoundingClientRect();
        const next = added.getBoundingClientRect();
        const root = document.documentElement;
        const phase = root.dataset.ltAuthPhase;
        root.dataset.ltAuthPhase = 'pending';
        const pending = added.getBoundingClientRect();
        root.dataset.ltAuthPhase = phase;
        return { x: next.left, accountRight: right.right, rowDelta: Math.abs(next.top - right.top), pendingDelta: Math.abs(next.left - pending.left) };
      });
      assert.ok(extra.x >= extra.accountRight && extra.rowDelta <= 1, l + ' 오른쪽 단추가 하나 늘어도 같은 줄 ' + JSON.stringify(extra));
      assert.ok(extra.pendingDelta <= 8, l + ' 확인 중과 확정 뒤에도 새 단추는 같은 칸 ' + JSON.stringify(extra));
    }
  });
});

test('#2501 트리 정리: 요청은 tree_id만 · 기다리는 동안 그만두기 · 체크 카드 · 체크한 것만 한 번에 저장 · 취소는 아무것도 안 바꿈 · 다시 열어도·새로 고쳐도 대화 유지', { skip: SKIP, timeout: 300000 }, async (t) => {
  await each(t, async ({ page, record }, combo) => {
    const l = label(combo);
    await openPanel(page);
    await page.locator('button[data-feature="tree_tidy"]').click();
    await page.locator('.lt-assist-msg[data-kind=pending]').waitFor();
    assert.equal(await page.locator('.lt-assist-msg[data-kind=pending]').getAttribute('aria-busy'), 'true');
    assert.equal(await page.locator('.lt-assist-suggest-btn:not(:disabled)').count(), 0, l + ' 기다리는 동안 제안 단추는 꺼진다');
    await page.locator('.lt-assist-stop').click();
    assert.match(await logText(page), /그만뒀어요. 아무것도 바뀌지 않았어요/, l + ' 그만두면 한 줄 안내');
    record.assistCalls.length = 0;
    await ensureSuggestOpen(page);
    await page.locator('button[data-feature="tree_tidy"]').click();
    await page.locator('.lt-a2ui-choicepicker').first().waitFor();
    assert.deepEqual(record.assistCalls.map((c) => [c.lane, c.body]), [['tree-tidy', { tree_id: 't1' }]], l + ' 브라우저는 tree_id만 보낸다');
    const chips = page.locator('.lt-a2ui-option');
    assert.equal(await chips.count(), 6, l + ' 순간 3개 × 태그 2개');
    assert.equal(await page.locator('.lt-a2ui-option input:checked').count(), 6, l + ' 처음에는 모두 체크');
    const save = page.locator('.lt-a2ui-button[data-variant=primary]');
    assert.equal(await save.isEnabled(), true);
    const sizes = await page.evaluate(() => [...document.querySelectorAll('.lt-a2ui-option, .lt-a2ui-button')].map((el) => { const r = el.getBoundingClientRect(); return [r.width, r.height]; }));
    assert.ok(sizes.every(([w, h]) => w >= 44 && h >= 44), l + ' 카드 안 누름 영역 44px');
    for (const c of await page.evaluate(contrastProbe, ['.lt-a2ui-text', '.lt-a2ui-choicepicker legend', '.lt-a2ui-option', '.lt-a2ui-button'])) assert.ok(c.ratio >= 4.5 && c.size >= 12, l + ' 카드 대비·글자 ' + JSON.stringify(c));
    await page.waitForTimeout(1300);
    assert.equal(putsWithMoments(record).length, 0, l + ' 카드를 보여 줄 뿐 저장하지 않는다');
    // 모두 해제하면 저장 단추가 꺼지고, 다시 체크하면 켜진다.
    for (let i = 0; i < 6; i += 1) await page.locator('.lt-a2ui-option').nth(i).click();
    assert.equal(await page.locator('.lt-a2ui-option input:checked').count(), 0);
    assert.equal(await save.isDisabled(), true, l + ' 체크가 없으면 저장 단추가 꺼진다');
    // 둘째 순간의 첫 태그 하나만 체크한다.
    await page.locator('.lt-a2ui-choicepicker').nth(1).locator('.lt-a2ui-option').first().click();
    assert.equal(await save.isEnabled(), true);
    // 다시 열어도 체크 상태가 남는다(판 닫고 열기).
    await page.keyboard.press('Escape');
    await page.locator('#assist-panel').waitFor({ state: 'hidden' });
    await openPanel(page);
    assert.equal(await page.locator('.lt-a2ui-option input:checked').count(), 1, l + ' 다시 열어도 대화와 체크 상태가 그대로');
    await save.click();
    assert.match(await logText(page), /1개 순간에 태그를 저장했어요/);
    await page.waitForFunction(() => true);
    await page.waitForFunction(() => !/저장 중|저장 안 됨|저장 대기/.test(document.querySelector('#write-menu')?.textContent || ''), null, { timeout: 8000 }).catch(() => {});
    const tree = savedTree(record);
    const byId = Object.fromEntries(tree.moments.map((m) => [m.id, m.keywords || []]));
    assert.deepEqual([byId.m4, byId.m5, byId.m6], [[], ['노래:에이'], []], l + ' 체크한 태그 하나만 저장 ' + JSON.stringify([byId.m4, byId.m5, byId.m6]));
    assert.deepEqual(byId.m1, ['가수:에이'], l + ' 다른 순간은 그대로');
    // 새로 고친 뒤에도 같은 대화(이번 방문 동안은 남는다)
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => window.LT41?.tree?.id === 't1');
    await page.waitForFunction(() => document.querySelector('#view')?.contentDocument?.readyState === 'complete');
    await openPanel(page);
    assert.match(await logText(page), /1개 순간에 태그를 저장했어요/, l + ' 새로 고쳐도 이번 방문의 대화가 남는다');
    // 취소는 아무것도 바꾸지 않는다.
    const before = JSON.stringify(savedTree(record).moments), putCount = record.puts.length;
    await page.locator('button[data-feature="tree_tidy"]').click();
    await page.locator('.lt-a2ui-choicepicker').first().waitFor();
    await page.locator('.lt-a2ui-button', { hasText: '취소' }).click();
    assert.match(await logText(page), /취소했어요. 아무것도 바뀌지 않았어요/);
    await page.waitForTimeout(1300);
    assert.deepEqual([JSON.stringify(savedTree(record).moments), record.puts.length], [before, putCount], l + ' 취소하면 문서도 저장 요청도 그대로');
  }, () => ({ answers: { 'tree-tidy': (body, record) => { record.n = (record.n || 0) + 1; return record.n === 1 ? { http: { delay: 4000, body: tidyReply(['m4']) } } : tidyReply(['m4', 'm5', 'm6']); } } }));
});

test('#2501 소개글: 세 종류 카드·체크한 글만 저장(고친 글로)·길이 상한·저장된 글이 있으면 기본 체크 해제·세 종류 모두 다시 불러와도 남음·공유 창 한 줄에 채워짐', { skip: SKIP, timeout: 300000 }, async (t) => {
  await each(t, async ({ page, record, context }, combo) => {
    const l = label(combo);
    const saved = () => page.waitForFunction(() => !/저장 중|저장 안 됨|저장 대기/.test(document.querySelector('#write-menu')?.textContent || ''), null, { timeout: 8000 }).catch(() => {});
    await openPanel(page);
    await page.locator('button[data-feature="intro"]').click();
    await page.locator('.lt-a2ui-textfield').first().waitFor();
    assert.deepEqual(record.assistCalls.map((c) => [c.lane, c.body]), [['intro', { tree_id: 't1' }]]);
    assert.equal(await page.locator('.lt-a2ui-checkbox').count(), 3);
    assert.deepEqual(await page.locator('.lt-a2ui-checkbox .lt-a2ui-label').allInnerTexts(), ['트리 소개', '책 첫 장 글', '공유 한 줄 · 저장된 글을 바꿔요'], l + ' 이미 저장된 한 줄은 바꾼다고 알린다');
    assert.deepEqual(await page.locator('.lt-a2ui-checkbox input').evaluateAll((els) => els.map((el) => el.checked)), [true, true, false], l + ' 저장된 글이 있는 칸은 기본으로 체크하지 않는다');
    const save = page.locator('.lt-a2ui-button[data-variant=primary]');
    // 길이 상한: 공유 한 줄 80자. 체크하고 81자를 쓰면 안내와 함께 저장이 꺼진다.
    await page.locator('.lt-a2ui-checkbox').nth(2).click();
    const line = page.locator('.lt-a2ui-textfield input');
    await line.fill('가'.repeat(81));
    assert.match(await page.locator('.lt-a2ui-problem').filter({ hasText: '80자' }).first().innerText(), /80자까지 쓸 수 있어요/);
    assert.equal(await save.isDisabled(), true, l + ' 상한을 넘으면 저장이 꺼진다');
    await line.fill('  고친 한 줄입니다  ');
    assert.equal(await save.isEnabled(), true);
    await page.waitForTimeout(1300);
    assert.equal(putsWithMoments(record).length, 0, l + ' 저장 전에는 문서를 바꾸지 않는다');
    await save.click();
    assert.match(await logText(page), /소개글 3개를 저장했어요/);
    await saved();
    const tree = savedTree(record);
    assert.deepEqual([tree.intro, tree.bookOpening, tree.shareLine], ['에이의 무대를 모은 나무예요.', '첫 소절이 시작되던 날부터 이 책은 시작돼요.', '고친 한 줄입니다'], l + ' 세 칸 모두, 한 줄은 사용자가 고친 글로 ' + JSON.stringify([tree.intro, tree.bookOpening, tree.shareLine]));
    // 다시 불러와도 세 종류가 남아 있다(새 창에서 같은 문서)
    const again = await context.newPage();
    await again.goto(page.url(), { waitUntil: 'load' });
    await again.waitForFunction(() => window.LT41?.tree?.id === 't1', null, { timeout: 20000 });
    assert.deepEqual(await again.evaluate(() => [window.LT41.tree.intro, window.LT41.tree.bookOpening, window.LT41.tree.shareLine]), ['에이의 무대를 모은 나무예요.', '첫 소절이 시작되던 날부터 이 책은 시작돼요.', '고친 한 줄입니다'], l + ' 세 종류 모두 다시 불러와도 남는다');
    await again.close();
    // 체크한 글만 저장한다: 같은 카드에서 트리 소개만 체크하고 저장하면 나머지 두 칸은 그대로다.
    await ensureSuggestOpen(page);
    await page.locator('button[data-feature="intro"]').click();
    const second = page.locator('.lt-assist-msg[data-kind=card]').last();
    await second.locator('.lt-a2ui-textfield').first().waitFor();
    await second.locator('.lt-a2ui-textfield textarea').first().fill('둘째 소개');
    await second.locator('.lt-a2ui-checkbox').nth(0).click(); // 세 칸이 이미 저장돼 있어 기본은 모두 체크 해제 — 트리 소개만 체크한다
    await second.locator('.lt-a2ui-button[data-variant=primary]').click();
    assert.match(await logText(page), /소개글 1개를 저장했어요/);
    await saved();
    const after = savedTree(record);
    assert.deepEqual([after.intro, after.bookOpening, after.shareLine], ['둘째 소개', '첫 소절이 시작되던 날부터 이 책은 시작돼요.', '고친 한 줄입니다'], l + ' 체크한 칸만 바뀐다');
    // 공유 창의 '공유 한 줄' 칸에 기본으로 채워진다.
    await page.keyboard.press('Escape');
    await page.waitForTimeout(450); // 공유 창은 바로 앞의 Esc(300ms 안)를 '열기 취소'로 읽는다
    await page.locator('#share-menu').evaluate((b) => b.click());
    await page.locator('#share-panel[open]').waitFor();
    assert.equal(await page.locator('#share-line').inputValue(), '고친 한 줄입니다', l + ' 공유 창의 한 줄 기본값');
  }, () => ({ answers: { intro: introReply() }, workspace: assistWorkspace({ tree: { shareLine: '예전 한 줄' } }) }));
});

test('#2673 도우미 제안: 미선택이면 안내와 비활성화, 하나 고르면 그 제안만 저장', { skip: SKIP, timeout: 90000 }, async (t) => {
  const old = { intro: '예전 소개', bookOpening: '예전 첫 장', shareLine: '예전 한 줄' };
  const intro = introReply();
  const videos = ['summ1111111', 'long1111111'].map((videoId) => ({ kind: 'same_song', videoId, title: '후보 ' + videoId }));
  const tags = (tree) => ['m4', 'm5'].map((id) => tree.moments.find((m) => m.id === id).keywords ?? []);
  const cases = [
    ['intro', 'intro', intro, '한 번에 저장', (tree) => {
      assert.deepEqual([tree.intro, tree.bookOpening, tree.shareLine], [intro.proposals[0].text, old.bookOpening, old.shareLine]);
    }],
    ['tree_tidy', 'tree-tidy', tidyReply(['m4', 'm5'], ['노래:에이']), '한 번에 저장', (tree) => assert.deepEqual(tags(tree), [['노래:에이'], []])],
    ['tree_review', 'tree-review', reviewReply({ proposals: ['m4', 'm5'].map((moment_id) => ({ type: 'tag_change', moment_id, tags: ['노래:에이'] })) }), '골라서 반영', (tree) => assert.deepEqual(tags(tree), [['노래:에이'], []])],
    ['more_videos', 'more-videos', moreVideosReply({ candidates: videos }), '골라서 담기', (tree) => {
      assert.deepEqual(tree.moments.map((m) => m.url).filter(Boolean), ['https://www.youtube.com/watch?v=' + videos[0].videoId]);
    }]
  ];
  await withBrowser(t, async (browser, base) => {
    for (const [feature, lane, reply, action, verify] of cases) {
      await t.test(feature, async () => {
        const { context, page, record } = await openAssist(browser, base, {
          workspace: assistWorkspace({ tree: old }), answers: { [lane]: reply }, reviewEnabled: true
        });
        try {
          await openPanel(page);
          await page.locator(`button[data-feature="${feature}"]`).click();
          const card = page.locator('#assist-panel [data-kind=card]');
          const save = card.getByRole('button', { name: action, exact: true });
          await save.waitFor();
          const choices = card.getByRole('checkbox');
          assert.ok(await choices.count() > 1, '여러 제안 중 하나를 고를 수 있다');
          for (const choice of await choices.all()) await choice.uncheck();
          assert.equal(await choices.and(card.locator(':checked')).count(), 0);
          assert.equal(await save.evaluate((button) => button.disabled), true, '미선택이면 실제 저장 단추가 꺼진다');
          const hint = card.getByText('반영할 제안을 골라 주세요', { exact: true });
          assert.equal(await hint.isVisible(), true, '미선택 안내가 버튼 근처에 보인다');
          assert.equal(await save.getAttribute('aria-describedby'), await hint.getAttribute('id'));
          await save.evaluate((button) => button.click());
          assert.equal(record.puts.length, 0, '미선택 상태로는 저장하지 않는다');
          await choices.first().check();
          assert.equal(await save.isEnabled(), true, '하나를 고르면 저장 단추가 켜진다');
          assert.equal(await hint.isVisible(), false, '선택 후에는 미선택 안내를 숨긴다');
          await Promise.all([
            page.waitForResponse((res) => res.url().endsWith('/api/workspace') && res.request().method() === 'PUT' && res.ok(), { timeout: 15000 }),
            save.click()
          ]);
          await page.locator('#assist-panel [data-state=saved]').waitFor();
          verify(savedTree(record));
        } finally { await context.close(); }
      });
    }
  });
});

test('#2501 공유 한 줄: 쓰기 가능한 내 트리에서만 보이고, 고치면 저장되며, 한 줄과 함께 복사는 "한 줄 + 줄바꿈 + 주소"를 복사한다(링크만 복사는 그대로)', { skip: SKIP, timeout: 200000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    for (const [width, height, theme] of [[1440, 900, 'night'], [390, 844, 'garden']]) {
      const shares = [{ id: 'abcdefghijklmnopqrstuvwx', treeId: 't1', view: 'book', status: 'active', origin: 'manual', createdAt: '2026-01-02T00:00:00.000Z' }];
      const run = await openAssist(browser, base, { width, height, theme, touch: width < 600, shares, workspace: assistWorkspace({ tree: { shareLine: '기본 한 줄' } }) });
      try {
        const { page, record } = run, l = width + ' ' + theme;
        await page.locator('#share-menu').evaluate((b) => b.click());
        await page.locator('#share-panel[open]').waitFor();
        assert.equal(await page.locator('#share-line').inputValue(), '기본 한 줄', l + ' 저장된 한 줄이 기본 문구로');
        await page.locator('#share-current:not([hidden])').waitFor();
        assert.equal(await page.locator('#share-line-copy').isEnabled(), true, l + ' 만든 주소가 있으면 복사 단추가 켜진다');
        const url = await page.locator('#share-current-url').innerText();
        await page.locator('#share-current-copy').click();
        assert.equal(await page.evaluate(() => navigator.clipboard.readText()), url, l + ' 링크만 복사는 그대로(주소만)');
        await page.locator('#share-line').fill('새로 쓴 한 줄');
        await page.locator('#share-line-copy').click();
        assert.equal((await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n'), '새로 쓴 한 줄\n' + url, l + ' 한 줄과 함께 복사');
        await page.waitForFunction(() => !/저장 중|저장 안 됨|저장 대기/.test(document.querySelector('#write-menu')?.textContent || ''), null, { timeout: 8000 }).catch(() => {});
        assert.equal(savedTree(record).shareLine, '새로 쓴 한 줄', l + ' 복사하면서 고친 한 줄도 저장된다');
        await page.locator('#share-line').fill('');
        await page.locator('#share-line-copy').click();
        assert.equal(await page.evaluate(() => navigator.clipboard.readText()), url, l + ' 한 줄을 비우면 주소만 복사');
      } finally { await run.context.close(); }
    }
  });
});

test('#2501 안내 한 줄: limited·unavailable·꺼짐·400·500은 한 줄 안내만 보이고 화면을 막지 않는다 · partial은 정상 제안', { skip: SKIP, timeout: 300000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const cases = [
      ['limited', { status: 'limited', proposals: [] }, /오늘은 여기까지예요/],
      ['unavailable', { status: 'unavailable', proposals: [] }, /AI가 잠시 응답하지 않아요/],
      ['off', { http: { status: 503, body: { error: { code: 'assist_off' } } } }, /쉬고 있어요/],
      ['400', { http: { status: 502, body: { error: { code: 'assist_request_invalid' } } } }, /AI가 잠시 응답하지 않아요/],
      ['500', { http: { status: 500, body: {} } }, /AI가 잠시 응답하지 않아요/],
      ['nothing', { status: 'nothing', proposals: [] }, /태그 없는 순간이 없어요/]
    ];
    for (const [width, height, theme] of [[1440, 900, 'night'], [390, 844, 'garden']]) {
      for (const [name, answer, pattern] of cases) {
        const run = await openAssist(browser, base, { width, height, theme, touch: width < 600, answers: { 'tree-tidy': answer } });
        try {
          const { page } = run, l = width + ' ' + theme + ' ' + name;
          await openPanel(page);
          await page.locator('button[data-feature="tree_tidy"]').click();
          await page.locator('.lt-assist-msg[data-state=notice]').waitFor();
          assert.match(await logText(page), pattern, l);
          assert.equal(await page.locator('.lt-a2ui-card').count(), 0, l + ' 카드 없음');
          assert.equal(await page.locator('#assist-panel button[data-feature="tree_tidy"]:not(:disabled)').count(), 1, l + ' 제안 단추가 바로 다시 켜진다');
          // 화면을 막지 않는다: 머리줄 단추가 눌리고, 아래 화면이 그대로 받는다.
          const view = await box(page, '#view');
          assert.equal(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.id, { x: view.x + view.width / 2, y: view.y + 20 }), 'view', l + ' 아래 화면이 입력을 받는다');
          const before = await page.evaluate(() => document.documentElement.dataset.ltTheme || localStorage.getItem('lt41.theme'));
          await page.locator('#theme-toggle').click();
          assert.notEqual(await page.evaluate(() => document.documentElement.dataset.ltTheme || localStorage.getItem('lt41.theme')), before, l + ' 머리줄 테마 단추가 그대로 눌린다');
          assert.equal(run.record.puts.filter((p) => (p.state || p.document || {}).trees?.[0]?.moments?.some((m) => (m.keywords || []).length > 1)).length, 0);
        } finally { await run.context.close(); }
      }
    }
    const partial = await openAssist(browser, base, { answers: { 'tree-tidy': { ...tidyReply(['m4']), status: 'partial' } } });
    try {
      await openPanel(partial.page);
      await partial.page.locator('button[data-feature="tree_tidy"]').click();
      await partial.page.locator('.lt-a2ui-choicepicker').first().waitFor();
      assert.equal(await partial.page.locator('.lt-a2ui-button[data-variant=primary]').isEnabled(), true, 'partial은 정상 제안처럼 보인다');
    } finally { await partial.context.close(); }
  });
});

test('#2501 공유 한 줄 ✦: 작은 창 대신 같은 도우미 판을 열고 공유 창을 그대로 둔다', { skip: SKIP, timeout: 300000 }, async (t) => {
  await each(t, async ({ page }, combo) => {
    const [width, height] = combo, l = label(combo);
    await page.locator('#share-menu').evaluate((b) => b.click());
    await page.locator('#share-panel[open]').waitFor();
    const anchor = page.locator('#share-line-ai');
    const ab = await anchor.boundingBox();
    assert.ok(ab.width >= 44 && ab.height >= 44, l + ' AI 단추 44px');
    await page.locator('#share-line').fill('적어 둔 공유 한 줄');
    await anchor.click();
    const panel = page.locator('#assist-panel:not([hidden])');
    await panel.waitFor({ state: 'visible' });
    assert.equal(await page.locator('#assist-mini').count(), 0, l + ' 작은 창 없음');
    assert.equal(await page.locator('#share-panel').evaluate((d) => d.open), true, l + ' 공유 창 유지');
    assert.equal(await panel.evaluate((el) => el.parentElement?.id), 'share-panel', l + ' 판은 공유 창 안에 붙는다');
    const box = await panel.evaluate((el) => { const r = el.getBoundingClientRect(); const d = document.getElementById('share-panel').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, bottom: r.bottom, dialogRight: d.right }; });
    if (width >= 781) assert.ok(box.x >= box.dialogRight - 1, l + ' 1280 판이 공유 창 오른쪽 옆에 나란히 ' + JSON.stringify(box));
    else assert.ok(box.h <= height / 2 + 2 && Math.abs(box.bottom - height) <= 2, l + ' 390 판이 아래 절반 이하 ' + JSON.stringify(box));
    assert.equal(await page.locator('#share-line').inputValue(), '적어 둔 공유 한 줄', l + ' 공유 한 줄 입력값 유지');
    await page.locator('#assist-panel .lt-assist-close').click();
    await page.locator('#assist-panel').waitFor({ state: 'hidden' });
    assert.equal(await page.locator('#share-panel').evaluate((d) => d.open), true, l + ' 도우미를 닫으면 공유 창 유지');
    assert.equal(await page.locator('#share-line').inputValue(), '적어 둔 공유 한 줄', l + ' 닫아도 공유 한 줄 유지');
    await anchor.click();
    await panel.waitFor({ state: 'visible' });
    await page.locator('#share-panel [data-close="share-panel"]').first().click();
    if (await page.locator('#lt-close-confirm[open]').isVisible().catch(() => false)) await page.locator('#lt-close-confirm-yes').click();
    await page.locator('#share-panel').waitFor({ state: 'hidden' });
    await page.locator('#assist-panel').waitFor({ state: 'hidden' });
    assert.equal(await page.locator('#share-panel').evaluate((d) => d.open), false, l + ' 공유 창을 닫으면 판도 닫힌다');
  }, () => ({ answers: { intro: introReply() } }));
});

test('#2501 입구: 트리 메뉴는 제안 단추에 초점을 두고, 좁은 손님 머리줄의 ✦는 로그인 안내를 연다', { skip: SKIP, timeout: 200000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    for (const [width, height, theme] of [[1440, 900, 'night'], [390, 844, 'garden']]) {
      const run = await openAssist(browser, base, { width, height, theme, touch: width < 600, answers: { 'tree-tidy': tidyReply(['m4']), intro: introReply() } });
      try {
        const { page, frame, record } = run, l = width + ' ' + theme;
        await frame.locator('button.lt-toolbar-tree-choice').click();
        await page.locator('#tree-popover:not([hidden])').waitFor();
        const entries = await page.locator('.tree-assist-links button').evaluateAll((els) => els.map((el) => ({ action: el.dataset.treeAction, h: el.getBoundingClientRect().height, w: el.getBoundingClientRect().width })));
        assert.deepEqual(entries.map((e) => e.action), ['assist-tidy', 'assist-intro'], l);
        assert.ok(entries.every((e) => e.h >= 44 && e.w >= 44), l + ' 입구 누름 영역 44px');
        await page.locator('[data-tree-action="assist-intro"]').click();
        await page.locator('#assist-panel:not([hidden])').waitFor();
        assert.equal(await page.evaluate(() => document.activeElement?.dataset.feature), 'intro', l + ' 그 제안 단추에 초점');
        assert.deepEqual(record.assistCalls, [], l + ' 단추를 누르기 전에는 요청이 가지 않는다');
        assert.equal(await page.locator('#tree-popover').isHidden(), true);
      } finally { await run.context.close(); }
    }
    const context = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true });
    let calls = 0;
    await context.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== base) return route.abort();
      if (url.pathname.startsWith('/api/ai-assist')) calls++;
      if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')) return route.fulfill({ status: 401, contentType: 'application/json', body: '{"error":{"code":"unauthenticated"}}' });
      return route.continue();
    });
    const page = await context.newPage();
    try {
      await page.goto(base + '/v41/', { waitUntil: 'load' });
      await page.waitForFunction(() => document.documentElement.dataset.ltAuthPhase === 'ready');
      const toggle = page.locator('#assist-toggle');
      assert.equal(await toggle.isEnabled(), true);
      assert.equal(await toggle.evaluate((el) => getComputedStyle(el).opacity), await page.locator('#theme-toggle').evaluate((el) => getComputedStyle(el).opacity));
      await toggle.click();
      await page.locator('.lt-login-action').waitFor();
      assert.equal(await page.locator('#assist-panel').count(), 0);
      assert.equal(calls, 0);
      await page.setViewportSize({ width: 1440, height: 900 });
      assert.equal(await toggle.isHidden(), true);
    } finally { await context.close(); }
  });
});

test('#2530 번역 AI 부탁: 번역 첫 말·빠른 부탁·원문 요약과 질문 전송, 다른 내용·기본 판과 손님 동작은 그대로', { skip: SKIP, timeout: 200000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const run = await openAssist(browser, base, { width: 390, height: 844, theme: 'night', answers: { ask: askReply('번역 초안이에요.') } });
    try {
      const { page, record } = run;
      const original = 'Hello there my friend. ' + 'A long memory stays with us. '.repeat(8);
      const initialContent = { type: 'translate', id: 'cmt1', title: '번역', text: original };
      await page.evaluate((content) => window.dispatchEvent(new CustomEvent('lt41-assist-open', { detail: { initialContent: content } })), initialContent);
      await page.locator('#assist-panel:not([hidden])').waitFor();
      assert.equal(await page.locator('#assist-panel [data-kind=greeting]').innerText(), ko['assist.greeting.translate'], '번역용 첫 말');
      const quick = page.locator('#assist-panel button[data-assist-question]');
      assert.deepEqual(await quick.allTextContents(), ['korean', 'tone', 'explain'].map((id) => ko['assist.suggest.translate.' + id]), '영어 원문이라 한국어로 묻는 번역 빠른 부탁 셋 (#2567)');
      assert.equal(await page.locator('#assist-panel button[data-feature]').count(), 0, '트리 제안 단추는 숨긴다');
      assert.equal(await page.locator('#assist-panel .lt-assist-reason').count(), 0, '트리 필요 안내 없음');
      const context = page.locator('#assist-panel .lt-assist-context');
      assert.equal(await context.evaluate((el) => el.open), false, '긴 원문은 접혀 있다');
      assert.match(await context.locator('summary').innerText(), /함께 보낼 내용: 번역 · Hello there my friend/, '요약에 원문 앞부분이 보인다');
      assert.ok((await context.locator('summary').innerText()).endsWith('…'), '요약은 앞 80자 뒤를 줄인다');
      assert.equal(await context.locator('p').textContent(), original, '접힌 자리에 온전한 원문을 보관한다');
      // 390 반 화면에서도 첫 말 윗부분과 함께 보낼 내용 줄이 잘리지 않는다(#2567).
      const vis = await page.evaluate(() => {
        const panel = document.getElementById('assist-panel');
        const summary = panel?.querySelector('.lt-assist-context summary');
        const suggest = panel?.querySelector('.lt-assist-suggest');
        const log = panel?.querySelector('.lt-assist-log');
        const greeting = panel?.querySelector('[data-kind="greeting"]');
        if (!summary || !suggest || !log || !greeting) return null;
        return {
          overSuggest: Math.round(summary.getBoundingClientRect().bottom - suggest.getBoundingClientRect().top),
          overLog: Math.round(summary.getBoundingClientRect().bottom - log.getBoundingClientRect().bottom),
          greetTopGap: Math.round(greeting.getBoundingClientRect().top - log.getBoundingClientRect().top),
        };
      });
      assert.ok(vis && vis.overSuggest <= 1 && vis.overLog <= 1, '번역 판 390 함께 보낼 내용 줄이 다 보인다 ' + JSON.stringify(vis));
      assert.ok(vis.greetTopGap >= -1, '번역 판 390 첫 말 말풍선이 위에서 안 잘린다 ' + JSON.stringify(vis));
      await quick.nth(1).click();
      await page.getByText('번역 초안이에요.').waitFor();
      assert.equal(record.assistCalls.length, 1);
      assert.deepEqual(record.assistCalls[0].body.item, initialContent, '빠른 부탁에도 원문 전체가 함께 간다');
      assert.equal(record.assistCalls[0].body.question, ko['assist.suggest.translate.tone'], '누른 빠른 단추 문구가 질문이다');
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('lt41-assist-open', { detail: { initialContent: { type: 'selection', id: 'm1', title: '고른 글', text: '다른 종류의 내용' } } })));
      assert.equal(await page.locator('#assist-panel [data-kind=greeting] p').first().innerText(), ko['assist.greeting.tree'], '다른 type은 바꾼 트리 첫 말');
      assert.equal(await page.locator('#assist-panel [data-kind=greeting] p').first().innerText().then((text) => text.includes('한 번에 저장')), false, '첫 말에는 저장 안내가 없다');
      assert.deepEqual((await page.locator('#assist-panel button[data-feature]').evaluateAll((els) => els.map((el) => el.dataset.feature))).sort(), ['intro', 'more_videos', 'tree_check', 'tree_tidy'], '다른 type은 트리 제안 넷(끄인 find·점검은 숨김)');
      assert.equal(await page.locator('#assist-panel button[data-assist-question]').count(), 0, '다른 type에는 번역 빠른 부탁이 없다');
      assert.equal(await page.locator('#assist-panel .lt-assist-context summary').innerText(), ko['assist.question.context'].replace('{title}', '고른 글'), '다른 type의 요약 형식은 그대로');
      // 한국어 원문이면 첫 빠른 부탁은 지금처럼 '영어로'다 (#2567).
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('lt41-assist-open', { detail: { initialContent: { type: 'translate', id: 'cmt2', title: '번역', text: '오늘 무대에서 처음 들은 목소리가 아직도 귓가에 남아 있어요.' } } })));
      assert.deepEqual(await page.locator('#assist-panel button[data-assist-question]').allTextContents(), ['english', 'tone', 'explain'].map((id) => ko['assist.suggest.translate.' + id]), '한국어 원문이면 영어로 묻는다');
    } finally { await run.context.close(); }
    const plain = await openAssist(browser, base, { width: 390, height: 844, theme: 'night' });
    try {
      await openPanel(plain.page);
      assert.equal(await plain.page.locator('#assist-panel [data-kind=greeting] p').first().innerText(), ko['assist.greeting.tree'], 'type 없는 기본 판은 바꾼 트리 첫 말');
      assert.deepEqual((await plain.page.locator('#assist-panel button[data-feature]').evaluateAll((els) => els.map((el) => el.dataset.feature))).sort(), ['intro', 'more_videos', 'tree_check', 'tree_tidy'], 'type 없는 기본 판은 트리 제안 넷(끄인 find·점검은 숨김)');
      assert.equal(await plain.page.locator('#assist-panel button[data-assist-question]').count(), 0, 'type 없는 기본 판에는 번역 빠른 부탁이 없다');
    } finally { await plain.context.close(); }
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await context.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== base) return route.abort();
      if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')) return route.fulfill({ status: 401, contentType: 'application/json', body: '{"error":{"code":"unauthenticated"}}' });
      return route.continue();
    });
    const page = await context.newPage();
    try {
      await page.goto(base + '/v41/', { waitUntil: 'load' });
      await page.waitForFunction(() => document.documentElement.dataset.ltAuthPhase === 'ready');
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('lt41-assist-open', { detail: { initialContent: { type: 'translate', id: 'cmt1', title: '번역', text: 'Hello there my friend' } } })));
      await page.locator('.lt-login-action').waitFor();
      assert.equal(await page.locator('#assist-panel').count(), 0, '손님에게는 판이 열리지 않고 로그인 안내가 뜬다');
    } finally { await context.close(); }
  });
});

test('#2501 질문 입력: 배치·자판·IME·줄바꿈·전송·실패 뒤 재시도·카드 저장·시작 내용', { skip: SKIP, timeout: 90000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    let reply;
    const delayed = new Promise((resolve) => { reply = resolve; });
    const starter = { type: 'selection', id: 'translation', title: '번역할 글', text: '다시 만나 반가웠어.' };
    const answers = { ask: (_body, record) => {
      if (record.assistCalls.length === 1) return delayed;
      if (record.assistCalls.length === 2) return askReply('트리 소개를 다듬었어요.', { kind: 'intro', proposals: [{ kind: 'tree_intro', text: '첫 무대부터 간직해 온 트리예요.' }] });
      return askReply('번역 초안이에요.');
    } };
    const run = await openAssist(browser, base, { width: 390, height: 844, touch: true, answers, init: () => {
      const viewport = Object.assign(new EventTarget(), { height: innerHeight, offsetTop: 0, scale: 1 });
      Object.defineProperty(window, 'visualViewport', { value: viewport });
    } });
    try {
      const { page, record } = run;
      await openPanel(page);
      const input = page.getByRole('textbox', { name: '도우미에게 묻기' });
      const send = page.locator('.lt-assist-send');
      const bounds = async () => {
        const field = await input.boundingBox(), suggest = await box(page, '#assist-panel .lt-assist-suggest');
        assert.ok(suggest.y + suggest.height <= field.y && field.height >= 44);
        return field;
      };
      await bounds();
      await input.focus();
      await page.evaluate(() => {
        Object.assign(visualViewport, { height: 372, offsetTop: 20 });
        visualViewport.dispatchEvent(new Event('resize'));
      });
      const aboveKeyboard = await bounds();
      assert.ok(aboveKeyboard.y >= 20 && aboveKeyboard.y + aboveKeyboard.height <= 392, JSON.stringify(aboveKeyboard));
      await page.evaluate(() => {
        Object.assign(visualViewport, { height: innerHeight, offsetTop: 0 });
        visualViewport.dispatchEvent(new Event('resize'));
      });
      await input.fill('트리 소개를 손봐 줘.');
      await input.dispatchEvent('keydown', { key: 'Enter', isComposing: true });
      await input.press('End');
      await input.press('Shift+Enter');
      await page.keyboard.insertText('기억을 담아서.');
      const question = '트리 소개를 손봐 줘.\n기억을 담아서.';
      assert.equal(await input.inputValue(), question);
      assert.equal(record.assistCalls.length, 0);
      await input.press('Enter');
      await page.getByText(/답을 준비하는 중 · \d+초/).waitFor();
      assert.equal(await send.isDisabled(), true);
      reply({ http: { status: 502 } });
      await page.waitForFunction((sendText) => { const b = document.querySelector('.lt-assist-send'); return b && !b.disabled && b.textContent === sendText; }, '↑');
      assert.equal(await page.locator('.lt-assist-send-notice').innerText(), ko['assist.error.aiUnavailable'], '글자를 못 받은 질문 오류는 짧은 안내 문구');
      assert.equal(await input.inputValue(), question);
      assert.match(await logText(page), /AI가 잠시 응답하지 않아요/);
      assert.equal(await page.locator('.lt-assist-log button[data-retry-question]').innerText(), ko['assist.error.retry']);
      await send.click();
      await page.getByText('트리 소개를 다듬었어요.').waitFor();
      assert.equal(await input.inputValue(), '');
      assert.deepEqual(record.assistCalls.map((call) => [call.lane, call.body.question]), [['ask', question], ['ask', question]]);
      assert.equal(putsWithMoments(record).length, 0);
      assert.equal(savedTree(record).intro || '', '');
      const saved = page.waitForResponse((response) => response.url().endsWith('/api/workspace') && response.request().method() === 'PUT' && response.ok());
      await page.getByRole('button', { name: '한 번에 저장' }).click();
      await saved;
      await page.waitForFunction(() => document.querySelector('#assist-panel [data-state=saved]'));
      assert.equal(savedTree(record).intro, '첫 무대부터 간직해 온 트리예요.');
      await page.evaluate((initialContent) => window.dispatchEvent(new CustomEvent('lt41-assist-open', { detail: { initialContent } })), starter);
      await page.getByText('함께 보낼 내용: 번역할 글').waitFor();
      assert.equal(record.assistCalls.length, 2);
      await input.fill('영어로 바꿔 줘.');
      await input.press('Enter');
      await page.getByText('번역 초안이에요.').waitFor();
      assert.deepEqual(record.assistCalls[2].body.item, starter);
      assert.deepEqual(record.assistCalls[2].body.history, []);
    } finally { reply(null); await run.context.close(); }
  });
});

test('#2501 A2UI 그리기(v1.0 기본 카탈로그): 글·행·열·목록 템플릿·카드·단추·체크·고르기·입력, 두 방향 묶기, 검사로 꺼지는 단추, 지원하지 않는 컴포넌트는 그리지 않고 알림, 글은 HTML로 해석하지 않는다', { skip: SKIP, timeout: 120000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const run = await openAssist(browser, base);
    try {
      const { page } = run;
      const out = await page.evaluate(async () => {
        const { createA2uiRenderer } = await import('/v41/assist/a2ui-render.mjs');
        const actions = [], models = [], problems = [];
        const r = createA2uiRenderer({ onAction: (a) => actions.push(a), onModel: (id, m) => models.push(m), onProblem: (p) => problems.push(p.code) });
        const catalogId = 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json';
        r.process([{ version: '1.0', createSurface: { surfaceId: 'demo', catalogId, dataModel: { name: '<img src=x onerror=window.__xss=1>', items: [{ title: '첫째' }, { title: '둘째' }], agree: false, pick: ['b'], note: '' }, components: [
          { id: 'root', component: 'Column', children: ['hello', 'row', 'list', 'img', 'modal', 'agree', 'radio', 'note', 'go'] },
          { id: 'hello', component: 'Text', text: { '@path': '/name' } },
          { id: 'row', component: 'Row', justify: 'spaceBetween', children: ['a', 'b'] },
          { id: 'a', component: 'Text', text: { '@call': 'formatString', args: { value: '안녕 ${/items/0/title}' } }, weight: 2 },
          { id: 'b', component: 'Divider', axis: 'vertical' },
          { id: 'list', component: 'List', children: { path: '/items', componentId: 'item' } },
          { id: 'item', component: 'Card', child: 'item_text' },
          { id: 'item_text', component: 'Text', text: { '@path': 'title' } },
          { id: 'img', component: 'Image', url: 'https://example.com/x.png' },
          { id: 'modal', component: 'Modal', trigger: 'go', content: 'a' },
          { id: 'agree', component: 'CheckBox', label: '동의해요', value: { '@path': '/agree' } },
          { id: 'radio', component: 'ChoicePicker', label: '하나만', variant: 'mutuallyExclusive', options: [{ label: '가', value: 'a' }, { label: '나', value: 'b' }], value: { '@path': '/pick' } },
          { id: 'note', component: 'TextField', label: '메모', value: { '@path': '/note' }, '@checks': [{ condition: { '@call': 'length', args: { value: { '@path': '/note' }, max: 3 } }, message: '3자까지' }] },
          { id: 'go_label', component: 'Text', text: '보내기' },
          { id: 'go', component: 'Button', child: 'go_label', variant: 'primary', action: { event: { name: 'send', context: { agree: { '@path': '/agree' }, pick: { '@path': '/pick' }, note: { '@path': '/note' } } } }, '@checks': [{ condition: { '@path': '/agree' }, message: '동의가 필요해요' }] }
        ] } }]);
        const root = r.element('demo');
        document.body.append(root);
        const go = root.querySelector('.lt-a2ui-button');
        const snap = (label) => ({ label, goDisabled: go.disabled, note: root.querySelector('.lt-a2ui-problem').textContent, agree: root.querySelector('.lt-a2ui-checkbox input').checked });
        const steps = [snap('처음')];
        go.click();
        steps.push({ label: '꺼진 단추를 눌러도 동작 없음', actions: actions.length });
        const box = root.querySelector('.lt-a2ui-checkbox input'); box.click();
        steps.push(snap('체크'));
        const field = root.querySelector('.lt-a2ui-textfield input'); field.value = '길어요요'; field.dispatchEvent(new Event('input', { bubbles: true }));
        steps.push(snap('긴 메모'));
        root.querySelectorAll('.lt-a2ui-option input')[0].click();
        go.click();
        return {
          steps, action: actions[0], lastModel: models.at(-1), problems,
          xss: window.__xss === 1, helloText: root.querySelector('.lt-a2ui-text').textContent, imgs: root.querySelectorAll('img').length, imgSrc: root.querySelector('img')?.getAttribute('src') || '',
          listTexts: [...root.querySelectorAll('.lt-a2ui-list .lt-a2ui-card .lt-a2ui-text')].map((n) => n.textContent), weight: root.querySelector('[data-weighted]')?.style.getPropertyValue('--lt-a2ui-weight'),
          radios: [...root.querySelectorAll('.lt-a2ui-option input')].map((n) => [n.type, n.checked]), formatted: root.querySelector('.lt-a2ui-row .lt-a2ui-text').textContent, hr: root.querySelector('hr')?.dataset.axis
        };
      });
      assert.deepEqual(out.problems.filter((code, i, all) => all.indexOf(code) === i).sort(), ['UNSUPPORTED_COMPONENT'], 'Modal만 그리지 않고 알린다(Image는 https만 그린다)');
      assert.equal(out.imgs, 1, 'Image는 https 그림으로 그린다');
      assert.equal(out.imgSrc, 'https://example.com/x.png', 'Image 주소는 준 값 그대로만 쓴다');
      assert.equal(out.xss, false);
      assert.equal(out.helloText, '<img src=x onerror=window.__xss=1>', '글은 HTML로 해석하지 않고 글자 그대로');
      assert.deepEqual(out.listTexts, ['첫째', '둘째'], '목록 템플릿: 상대 경로로 항목마다');
      assert.equal(out.formatted, '안녕 첫째');
      assert.equal(out.weight, '2');
      assert.equal(out.hr, 'vertical');
      assert.deepEqual(out.steps[0], { label: '처음', goDisabled: true, note: '', agree: false }, '검사가 실패하는 동안 단추가 꺼진다');
      assert.deepEqual(out.steps[1], { label: '꺼진 단추를 눌러도 동작 없음', actions: 0 });
      assert.equal(out.steps[2].goDisabled, false, '체크하면 모델이 바뀌어 단추가 켜진다(두 방향 묶기)');
      assert.equal(out.steps[3].note, '3자까지', '입력 검사 메시지');
      assert.deepEqual(out.radios, [['radio', true], ['radio', false]].map((x, i) => (i === 0 ? ['radio', true] : x)), '하나만 고르기는 라디오');
      assert.deepEqual(out.action.context, { agree: true, pick: ['a'], note: '길어요요' }, 'action 메시지에 지금 모델 값이 실린다');
      assert.deepEqual([out.action.name, out.action.surfaceId, out.action.sourceComponentId, typeof out.action.timestamp], ['send', 'demo', 'go', 'string']);
    } finally { await run.context.close(); }
  });
});

test('#2641 도우미 판: delta가 차례로 보이고 중간 오류 때 받은 글자와 다시 묻기가 남는다', { skip: SKIP, timeout: 200000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const run = await openAssist(browser, base, {
      width: 390, height: 844, theme: 'night',
      init: () => {
        window.__askCtl = null;
        window.__askCount = 0;
        const originalFetch = window.fetch.bind(window);
        window.fetch = (input, init) => {
          const url = String(input?.url ?? input);
          if (!url.includes('/api/ai-assist/ask')) return originalFetch(input, init);
          window.__askCount += 1;
          let controller;
          const body = new ReadableStream({ start(c) { controller = c; } });
          window.__askCtl = { push: (s) => controller.enqueue(new TextEncoder().encode(s)), close: () => controller.close() };
          return Promise.resolve(new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } }));
        };
      }
    });
    try {
      const { page } = run;
      const pushDelta = (text) => page.evaluate((s) => window.__askCtl.push(s), 'event: delta\ndata: ' + JSON.stringify({ delta: text }) + '\n\n');
      await openPanel(page);
      await page.getByLabel(ko['assist.question.label']).fill('받는 대로 보여 주세요');
      await page.locator('.lt-assist-send').click();
      await page.waitForFunction(() => window.__askCount === 1 && !!window.__askCtl);
      await page.locator('.lt-assist-log').getByText(/답을 준비하는 중 · \d+초/).waitFor();
      assert.equal(await page.locator('.lt-assist-speaker').count(), 2, '인사 묶음과 답 묶음 첫 줄에만 AI 이름이 붙는다');
      assert.deepEqual((await page.locator('.lt-assist-speaker').allInnerTexts()).map((text) => text.replace(/\s+/g, ' ').trim()), ['✦ 러브트리 AI', '✦ 러브트리 AI']);
      await pushDelta('첫 ');
      await page.locator('.lt-assist-log').getByText(/답을 쓰는 중 · \d+초/).waitFor();
      assert.equal(await page.locator('.lt-assist-stop').innerText(), ko['assist.pending.cancel'], '진행 중에도 그만두기는 그대로다');
      await page.locator('.lt-assist-log').getByText('첫 ', { exact: false }).waitFor();
      await pushDelta('둘째 ');
      await page.locator('.lt-assist-log').getByText('첫 둘째 ').waitFor();
      await pushDelta('셋');
      await page.locator('.lt-assist-log').getByText('첫 둘째 셋').waitFor();
      await page.evaluate(() => { window.__askCtl.push('event: error\ndata: {"error":{"code":"x"}}\n\n'); window.__askCtl.close(); });
      await page.locator('button[data-retry-question]').waitFor();
      assert.match(await page.locator('.lt-assist-log').innerText(), /첫 둘째 셋/, '오류 뒤에도 받은 글자가 남는다');
      assert.equal(await page.locator('button[data-retry-question]').innerText(), ko['assist.question.retry'], '다시 묻기 단추가 보인다');
      assert.equal(await page.locator('#assist-panel button', { hasText: ko['assist.question.retry'] }).count(), 1, '오류 뒤 다시 보내기 단추는 대화 안 하나뿐이다');
      assert.equal(await page.locator('.lt-assist-send').innerText(), '↑', '입력칸 오른쪽 단추는 화살표로 보인다');
      assert.equal(await page.locator('.lt-assist-send').getAttribute('aria-label'), ko['assist.question.send'], '입력칸 오른쪽 단추의 이름은 보내기다');
      assert.equal(await page.locator('.lt-assist-send-notice').innerText(), ko['assist.question.stopped'], '질문 답 오류 문구는 끊긴 사유로 쓴다');
      await page.locator('button[data-retry-question]').click();
      await page.waitForFunction(() => window.__askCount === 2);
      await pushDelta('다시 받은 답');
      await page.evaluate(() => { window.__askCtl.push('event: complete\ndata: {"status":"ok"}\n\n'); window.__askCtl.close(); });
      await page.locator('.lt-assist-log').getByText('다시 받은 답').waitFor();
      assert.equal(await page.locator('[data-kind="pending"]').count(), 0, '완료 뒤 보류 말풍선은 없다');
      await page.locator('.lt-assist-log').getByText(/완료 · \d+초/).waitFor();
      assert.equal(await page.locator('.lt-assist-progress-done').count(), 1, '완료 뒤에는 완료 한 줄만 남는다');
      assert.equal(await page.locator('.lt-assist-speaker').count(), 3, '인사·끊긴 답·완료 답 세 묶음의 첫 줄에만 AI 이름이 붙는다');
    } finally { await run.context.close(); }
  });
});

test('#2688 첫 인사 빠른 답: 정리하기·분류 점검 단추가 그 기능을 바로 부르고 꺼진 점검은 숨긴다', { skip: SKIP, timeout: 200000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const run = await openAssist(browser, base, { width: 1440, height: 900, theme: 'night', reviewEnabled: true, answers: { 'tree-tidy': tidyReply(['m4']) } });
    try {
      const { page, record } = run;
      await openPanel(page);
      const greetingText = await page.locator('#assist-panel [data-kind=greeting] p').first().innerText();
      assert.equal(greetingText, ko['assist.greeting.tree'], '바꾼 첫 말');
      assert.equal(greetingText.includes('한 번에 저장'), false, '첫 말에 저장 안내 없음');
      const quicks = page.locator('#assist-panel [data-kind=greeting] button[data-quick-feature]');
      assert.deepEqual(await quicks.allTextContents(), [
        ko['assist.quick.tidy'].replace('{title}', '도우미 시험 트리'),
        ko['assist.quick.review'],
        ko['assist.quick.later']
      ], '첫 말 아래 빠른 답 셋');
      assert.deepEqual(record.assistCalls, [], '누르기 전에는 아무 기능도 부르지 않는다');
      await quicks.first().click();
      await page.locator('.lt-a2ui-choicepicker').first().waitFor();
      assert.deepEqual(record.assistCalls.map((c) => c.lane), ['tree-tidy'], '정리하기를 누르면 바로 정리 기능을 부른다');
    } finally { await run.context.close(); }
    const later = await openAssist(browser, base, { width: 1440, height: 900, theme: 'night', answers: { 'tree-tidy': tidyReply(['m4']) } });
    try {
      const { page, record } = later;
      await openPanel(page);
      const quicks = page.locator('#assist-panel [data-kind=greeting] button[data-quick-feature]');
      assert.deepEqual(await quicks.evaluateAll((els) => els.map((el) => el.dataset.quickFeature)), ['tree_tidy', 'later'], '꺼진 분류 점검은 숨기고 정리·나중만 보인다');
      await quicks.last().click();
      assert.equal(await page.locator('#assist-panel [data-kind=greeting] button[data-quick-feature]').count(), 0, '나중을 누르면 빠른 답 줄이 사라진다');
      assert.deepEqual(record.assistCalls, [], '나중은 아무것도 부르지 않는다');
    } finally { await later.context.close(); }
  });
});

test('#2688 짧은 긍정 대답은 첫 제안을 부르고 다른 글은 일반 묻기로 간다', { skip: SKIP, timeout: 200000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const answers = () => ({ answers: { 'tree-tidy': tidyReply(['m4']), ask: askReply('일반 답이에요.') } });
    const send = async (page, text) => { await page.getByLabel(ko['assist.question.label']).fill(text); await page.locator('.lt-assist-send').click(); };
    // 운영과 같은 처음 상태(첫 인사 + 빠른 답 줄, 아직 아무것도 안 고름)에서 다섯 대답 각각 첫 제안 기능을 부른다.
    for (const word of ['응', '좋아', '네', 'ㅇㅇ', 'yes']) {
      const run = await openAssist(browser, base, { width: 1440, height: 900, theme: 'night', ...answers() });
      try {
        const { page, record } = run;
        await openPanel(page);
        assert.equal(await page.locator('#assist-panel [data-kind=greeting] button[data-quick-feature]').count(), 2, word + ' 빠른 답 줄이 보인다');
        await send(page, word);
        await page.locator('.lt-a2ui-choicepicker').first().waitFor();
        assert.deepEqual(record.assistCalls.map((c) => c.lane), ['tree-tidy'], word + ': AI 상담 없이 첫 제안 기능을 부른다');
      } finally { await run.context.close(); }
    }
    // 첫 제안이 없을 때(이미 말이 오간 뒤)는 지금처럼 상담 길로 간다. 그 뒤 다른 글도 같다.
    const asked = await openAssist(browser, base, { width: 1440, height: 900, theme: 'night', ...answers() });
    try {
      const { page, record } = asked;
      await openPanel(page);
      await send(page, '모아둔 순간을 정리하는 게 좋겠네');
      await page.locator('.lt-assist-log').getByText('일반 답이에요.').waitFor();
      assert.equal(await page.locator('#assist-panel [data-quick-feature]').count(), 0, '말이 오간 뒤 빠른 답 줄이 없다');
      await send(page, '응');
      await page.waitForFunction(() => document.querySelectorAll('.lt-assist-msg[data-kind=text]').length >= 4);
      assert.deepEqual(record.assistCalls.map((c) => c.lane), ['ask', 'ask'], '첫 제안이 없으면 짧은 대답도 상담 길');
    } finally { await asked.context.close(); }
    // '나중에'를 누른 뒤에는 짧은 대답이 기능을 부르지 않는다.
    const later = await openAssist(browser, base, { width: 1440, height: 900, theme: 'night', ...answers() });
    try {
      const { page, record } = later;
      await openPanel(page);
      await page.locator('#assist-panel button[data-quick-feature=later]').click();
      await send(page, '응');
      await page.locator('.lt-assist-log').getByText('일반 답이에요.').waitFor();
      assert.deepEqual(record.assistCalls.map((c) => c.lane), ['ask'], '나중에 뒤의 짧은 대답은 상담 길');
    } finally { await later.context.close(); }
    // 보드·책 입구(빠른 답 줄 없음)도 상담 길.
    for (const type of ['board', 'book']) {
      const entry = await openAssist(browser, base, { width: 1440, height: 900, theme: 'night', ...answers() });
      try {
        const { page, record } = entry;
        await page.evaluate((kind) => window.dispatchEvent(new CustomEvent('lt41-assist-open', { detail: { initialContent: { type: kind, id: kind, title: kind, text: 'x' } } })), type);
        await page.locator('#assist-panel:not([hidden])').waitFor();
        assert.equal(await page.locator('#assist-panel [data-quick-feature]').count(), 0, type + ' 입구에는 빠른 답 줄이 없다');
        await send(page, '응');
        await page.locator('.lt-assist-log').getByText('일반 답이에요.').waitFor();
        assert.deepEqual(record.assistCalls.map((c) => c.lane), ['ask'], type + ' 입구의 짧은 대답은 상담 길');
      } finally { await entry.context.close(); }
    }
    // 보인 제안은 그 뒤 화면 상태가 바뀌어도 기억한다: 기능을 못 부르면 상담으로 새지 않고 이유를 안내한다.
    const drift = await openAssist(browser, base, { width: 1440, height: 900, theme: 'night', ...answers() });
    try {
      const { page, record } = drift;
      await openPanel(page);
      await page.evaluate(() => { window.LT41.tree = { id: 'gone', moments: [] }; });
      await send(page, '응');
      await page.locator('.lt-assist-send-notice').filter({ hasText: /./ }).waitFor();
      assert.deepEqual(record.assistCalls, [], '못 부르는 제안도 상담으로 새지 않는다');
      assert.equal(await page.getByLabel(ko['assist.question.label']).inputValue(), '응', '입력은 지우지 않는다');
    } finally { await drift.context.close(); }
  });
});

test('#2688 보내기 단추: 화살표·테두리·입력칸과 같은 높이와 바닥선, 잘림 없음', { skip: SKIP, timeout: 200000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const run = await openAssist(browser, base, { width: 1440, height: 900, theme: 'night' });
    try {
      const { page } = run;
      await openPanel(page);
      const send = page.locator('.lt-assist-send');
      assert.equal(await send.innerText(), '↑', '보내기는 화살표로 보인다');
      assert.equal(await send.getAttribute('aria-label'), ko['assist.question.send'], '단추 이름은 보내기다');
      const geo = await page.evaluate(() => {
        const rect = (el) => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, height: r.height }; };
        const panel = document.getElementById('assist-panel');
        const btn = panel.querySelector('.lt-assist-send');
        const input = panel.querySelector('.lt-assist-compose textarea');
        return {
          send: rect(btn), input: rect(input), panel: rect(panel),
          borderTopWidth: parseFloat(getComputedStyle(btn).borderTopWidth)
        };
      });
      assert.ok(geo.borderTopWidth >= 1, '보내기 단추에 분명한 테두리가 있다 ' + JSON.stringify(geo));
      assert.ok(Math.abs(geo.send.height - geo.input.height) <= 1.01, '보내기와 입력칸 높이가 같다 ' + JSON.stringify(geo));
      assert.ok(Math.abs(geo.send.bottom - geo.input.bottom) <= 1.01, '보내기와 입력칸 바닥선이 같다 ' + JSON.stringify(geo));
      assert.ok(geo.send.bottom <= geo.panel.bottom + 0.5, '보내기 단추 아래가 판 밖으로 잘리지 않는다 ' + JSON.stringify(geo));
    } finally { await run.context.close(); }
  });
});

test('#2688 머리줄 도우미 단추: 판이 열려 있으면 눌린 모양과 aria-expanded=true', { skip: SKIP, timeout: 200000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const run = await openAssist(browser, base, { width: 1440, height: 900, theme: 'night' });
    try {
      const { page } = run;
      const toggle = page.locator('#assist-toggle');
      assert.equal(await toggle.getAttribute('aria-expanded'), 'false', '닫힘은 접힘 상태');
      assert.equal(await toggle.getAttribute('aria-pressed'), 'false', '닫힘은 눌리지 않음');
      const closedBg = await toggle.evaluate((el) => getComputedStyle(el).backgroundColor);
      await openPanel(page);
      assert.equal(await toggle.getAttribute('aria-expanded'), 'true', '열림은 펼침 상태');
      assert.equal(await toggle.getAttribute('aria-pressed'), 'true', '열림은 눌린 상태');
      const openBg = await toggle.evaluate((el) => getComputedStyle(el).backgroundColor);
      assert.notEqual(openBg, closedBg, '열려 있으면 눌린 모양이다');
    } finally { await run.context.close(); }
  });
});

test('#2688 ask next_action: 단추 줄이 보이고 누를 때만 그 기능을 부르며 모르는 mode는 버린다', { skip: SKIP, timeout: 200000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const run = await openAssist(browser, base, {
      width: 1440, height: 900, theme: 'night',
      answers: { ask: askReply('모아둔 순간부터 볼까요?', null, { mode: 'tree_tidy', scope: 'tree' }), 'tree-tidy': tidyReply(['m4']) }
    });
    try {
      const { page, record } = run;
      await openPanel(page);
      await page.getByLabel(ko['assist.question.label']).fill('정리해 주세요');
      await page.locator('.lt-assist-send').click();
      await page.locator('.lt-assist-log').getByText('모아둔 순간부터 볼까요?').waitFor();
      const next = page.locator('#assist-panel button[data-next-action]').first();
      await next.waitFor();
      assert.equal(await next.innerText(), ko['assist.quick.tidy'].replace('{title}', '도우미 시험 트리'), '다음 제안 단추 문구');
      assert.deepEqual(record.assistCalls.map((c) => c.lane), ['ask'], '단추를 누르기 전에는 기능을 부르지 않는다');
      await next.click();
      await page.locator('.lt-a2ui-choicepicker').first().waitFor();
      assert.deepEqual(record.assistCalls.map((c) => c.lane), ['ask', 'tree-tidy'], '누를 때만 그 기능을 부른다');
    } finally { await run.context.close(); }
    const unknown = await openAssist(browser, base, {
      width: 1440, height: 900, theme: 'night',
      answers: { ask: askReply('답이에요.', null, { mode: 'hack', scope: 'tree' }) }
    });
    try {
      const { page, record } = unknown;
      await openPanel(page);
      await page.getByLabel(ko['assist.question.label']).fill('질문입니다');
      await page.locator('.lt-assist-send').click();
      await page.locator('.lt-assist-log').getByText('답이에요.').waitFor();
      assert.equal(await page.locator('#assist-panel button[data-next-action]').count(), 0, '모르는 mode는 단추로 보이지 않는다');
      assert.deepEqual(record.assistCalls.map((c) => c.lane), ['ask']);
    } finally { await unknown.context.close(); }
  });
});

test('#2688 대화가 비어 있으면 접었던 추천 목록도 다시 펼친 채로 보인다', { skip: SKIP, timeout: 200000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const run = await openAssist(browser, base, { width: 1440, height: 900, theme: 'night' });
    try {
      const { page } = run;
      await openPanel(page);
      assert.equal(await page.locator('#assist-panel .lt-assist-suggest').isHidden(), false, '처음 열면 추천이 펼쳐져 있다');
      assert.equal(await page.locator('#assist-panel .lt-assist-suggest-fold').innerText(), ko['assist.suggest.fold'], '칸 머리 오른쪽에 접기 단추가 있다');
      assert.equal(await page.locator('#assist-panel .lt-assist-suggest-open').isHidden(), true, '펼쳐 있으면 펼치기 줄은 없다');
      await page.locator('#assist-panel .lt-assist-suggest-fold').click();
      assert.equal(await page.locator('#assist-panel .lt-assist-suggest').isHidden(), true, '접기 단추를 누르면 추천이 접힌다');
      assert.equal(await page.locator('#assist-panel .lt-assist-suggest-open').innerText(), ko['assist.suggest.expand'], '접히면 그 자리에 추천 펼치기 줄이 남는다');
      assert.equal(await page.locator('.lt-assist-suggest-toggle').getAttribute('aria-expanded'), 'false', '접히면 입력칸 추천 단추도 접힌 상태다');
      await page.locator('#assist-panel .lt-assist-suggest-open').click();
      assert.equal(await page.locator('#assist-panel .lt-assist-suggest').isHidden(), false, '추천 펼치기를 누르면 다시 펼쳐진다');
      assert.equal(await page.locator('.lt-assist-suggest-toggle').getAttribute('aria-expanded'), 'true', '펼쳐지면 입력칸 추천 단추도 펼친 상태다');
      await page.locator('.lt-assist-suggest-toggle').click();
      assert.equal(await page.locator('#assist-panel .lt-assist-suggest').isHidden(), true, '추천 단추를 누르면 추천이 접힌다');
      await page.locator('#assist-toggle').click();
      await page.locator('#assist-panel').waitFor({ state: 'hidden' });
      await page.locator('#assist-toggle').click();
      await page.locator('#assist-panel:not([hidden])').waitFor();
      assert.equal(await page.locator('#assist-panel .lt-assist-suggest').isHidden(), false, '대화가 비어 있으면 다시 열어도 추천이 펼쳐져 있다');
    } finally { await run.context.close(); }
  });
});

test('#2709 실제 서재: 공개 표지만, 비공개 안내, 화면 밖 카드와 로딩 실패 구분', { skip: SKIP }, async t => {
  await withBrowser(t, async (browser, base) => {
    const workspace = assistWorkspace({ tree: { title: '달빛' } });
    const other = structuredClone(workspace.state.trees[0]);
    other.id = 'second';
    other.title = '숨은별';
    other.moments = [];
    workspace.state.trees.push(other);
    const run = await openAssist(browser, base, { view: 'track32-bookshelf.html', workspace, answers: { ask: askReply('확인했어요.') } });
    const { page, frame, record } = run;
    try {
      const respond = (route, body) => route.fulfill({ json: { ok: true, ...body } });
      await page.route('**/api/ai-assist/status', route => respond(route, { enabled: true, screenContextEnabled: true }));
      let fail = false;
      await page.route('**/api/community/me/public-trees', route => fail ? route.abort() : respond(route, {
        trees: [{ treeId: 't1', shareId: 'public-test-000000000001' }]
      }));
      const cover = frame.locator('[data-book-id="t1"]').first();
      await cover.waitFor();
      await openPanel(page);
      const note = page.getByText('비공개 내용은 자동으로 보내지 않아요', { exact: true });
      assert.equal(await note.count(), 1);
      assert.equal(await note.evaluate(n => n.getBoundingClientRect().bottom <= innerHeight), true);
      const input = page.locator('#assist-panel textarea');
      async function ask(query) {
        const response = page.waitForResponse(r => r.url().endsWith('/api/ai-assist/ask'));
        await input.fill(query);
        await input.press('Enter');
        await response;
        await page.waitForFunction(() => !document.querySelector('#assist-panel textarea').value);
        return record.assistCalls.at(-1).body;
      }
      const first = await ask('어떤 표지가 보여?');
      assert.deepEqual(first.screen_context.items.map(item => item.title), ['달빛']);
      assert.doesNotMatch(JSON.stringify(first), /숨은별|처음 들은 목소리/);
      await cover.evaluate(el => { el.closest('article').style.transform = 'translateY(300vh)'; });
      await frame.waitForFunction(() => document.querySelector('[data-book-id="t1"]').getBoundingClientRect().top >= innerHeight);
      assert.equal((await ask('이제 몇 개야?')).screen_context.total, 0);
      fail = true;
      const last = await ask('읽을 수 있어?');
      assert.equal(last.screen_context, undefined);
      assert.deepEqual(last.history, []);
    } finally { await run.context.close(); }
  });
});

test('#2709 순간 없는 회원도 화면 문맥이 켜지면 빈 서재 문맥과 400 안내를 유지한다', { skip: SKIP }, async t => {
  await withBrowser(t, async (browser, base) => {
    const run = await openAssist(browser, base, { workspace: assistWorkspace({ tagged: 0, untagged: 0 }), view: 'track32-bookshelf.html' });
    const { page, record } = run;
    try {
      await page.route('**/api/ai-assist/status', route => route.fulfill({ json: { ok: true, enabled: true, screenContextEnabled: true } }));
      await page.route('**/api/community/me/public-trees', route => route.fulfill({ json: { ok: true, trees: [] } }));
      await page.route('**/api/ai-assist/ask', route => {
        record.assistCalls.push(route.request().postDataJSON());
        return route.fulfill({ status: 400, json: { error: { code: 'assist_bad_request' } } });
      });
      await openPanel(page);
      const input = page.locator('#assist-panel textarea'), question = '여기서 무엇을 할 수 있어요?';
      await input.fill(question);
      await input.press('Enter');
      await page.getByText(ko['assist.notice.badRequest'], { exact: true }).waitFor();
      assert.equal(await input.inputValue(), question);
      assert.equal(record.assistCalls.length, 1);
      assert.equal('item' in record.assistCalls[0], false);
      assert.equal(record.assistCalls[0].screen_context.screen, 'shelf');
      assert.deepEqual(record.assistCalls[0].screen_context.items, []);
    } finally { await run.context.close(); }
  });
});

test('#2709 진행 알림·부분 답: 단계 줄과 partial·end_reason·다시 보내기를 보이고 부분 답은 이력에 남기지 않는다', { skip: SKIP, timeout: 200000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const run = await openAssist(browser, base, {
      width: 390, height: 844, theme: 'night',
      init: () => {
        window.__asks = [];
        const originalFetch = window.fetch.bind(window);
        window.fetch = (input, init) => {
          const url = String(input?.url ?? input);
          if (!url.includes('/api/ai-assist/ask')) return originalFetch(input, init);
          const sent = JSON.parse(init.body || '{}');
          let controller;
          const body = new ReadableStream({ start(c) { controller = c; } });
          const ask = { sent, push: (s) => controller.enqueue(new TextEncoder().encode(s)), close: () => controller.close() };
          window.__asks.push(ask);
          return Promise.resolve(new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } }));
        };
      }
    });
    try {
      const { page } = run;
      const pushProgress = (stage) => page.evaluate((s) => window.__asks.at(-1).push('event: progress\ndata: ' + JSON.stringify({ stage: s }) + '\n\n'), stage);
      const pushDelta = (text) => page.evaluate((s) => window.__asks.at(-1).push('event: delta\ndata: ' + JSON.stringify({ delta: s }) + '\n\n'), text);
      const pushComplete = (complete) => page.evaluate((c) => {
        window.__asks.at(-1).push('event: complete\ndata: ' + JSON.stringify(c) + '\n\n');
        window.__asks.at(-1).close();
      }, complete);
      await openPanel(page);
      await page.getByLabel(ko['assist.question.label']).fill('화면을 설명해 줘');
      await page.locator('.lt-assist-send').click();
      await page.waitForFunction(() => window.__asks.length === 1);
      await pushProgress('accepted');
      await page.locator('.lt-assist-log').getByText(/질문을 받았어요 · \d+초/).waitFor();
      await pushProgress('model_started');
      await page.locator('.lt-assist-log').getByText(new RegExp(ko['assist.progress.modelStarted'].replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' · \\d+초')).waitFor();
      await pushProgress('rank_fallback');
      await page.locator('.lt-assist-log').getByText(new RegExp(ko['assist.progress.rankFallback'] + ' · \\d+초')).waitFor();
      await pushProgress('tool_selected');
      await page.locator('.lt-assist-log').getByText(new RegExp(ko['assist.progress.toolSelected'] + ' · \\d+초')).waitFor();
      await pushDelta('받은 데까지예요.');
      await page.locator('.lt-assist-log').getByText(/답을 쓰는 중 · \d+초/).waitFor();
      await pushComplete({ status: 'partial', end_reason: 'timeout', timeout_kind: 'first_content' });
      const partial = page.locator('.lt-assist-progress-partial');
      await partial.waitFor();
      assert.match(await partial.innerText(), /일부만 받음 · \d+초/);
      assert.equal(await partial.getAttribute('data-end-reason'), 'timeout');
      assert.equal(await page.locator('.lt-assist-reason').last().innerText(), ko['assist.partial.reason.timeout']);
      assert.match(await logText(page), /받은 데까지예요\./);
      assert.equal(await page.locator('button[data-retry-question]').innerText(), ko['assist.question.retry']);
      assert.equal(await page.locator('.lt-assist-progress-done').count(), 0, '부분 답은 완료로 표시하지 않는다');
      assert.equal(await page.locator('.lt-assist-log [data-next-action]').count(), 0);
      await page.locator('button[data-retry-question]').click();
      await page.waitForFunction(() => window.__asks.length === 2);
      assert.deepEqual(await page.evaluate(() => window.__asks[1].sent.history), [], '부분 답은 다음 요청 이력에 넣지 않는다');
      await pushDelta('다시 받은 답');
      await pushComplete({ status: 'ok' });
      await page.locator('.lt-assist-log').getByText('다시 받은 답').waitFor();
      await page.locator('.lt-assist-log').getByText(/완료 · \d+초/).waitFor();
      assert.equal(await page.locator('.lt-assist-progress-done').count(), 1, '성공한 재시도는 완료로 표시한다');
    } finally { await run.context.close(); }
  });
});

// #2895: AI 요청이 끝내 실패하면 빈 화면·오류 글 대신 짧은 안내와 다시 하기 단추를 보이고, 쓰던 글·고른 것은 그대로 남긴다.
test('#2895 AI 실패 안내: 짧은 안내와 다시 하기 단추, 쓰던 글·고른 것 유지 뒤 다시 하기로 성공', { skip: SKIP, timeout: 200000 }, async (t) => {
  await each(t, async ({ page, record }, combo) => {
    const l = label(combo);
    await openPanel(page);
    const starter = { type: 'selection', id: 'picked-moment', title: '고른 순간', text: '고른 글' };
    await page.evaluate((initialContent) => window.dispatchEvent(new CustomEvent('lt41-assist-open', { detail: { initialContent } })), starter);
    await page.getByText('함께 보낼 내용: 고른 순간').waitFor();
    const input = page.getByRole('textbox', { name: ko['assist.question.label'] });
    const question = '이 화면을 짧게 설명해 줘.';
    await input.fill(question);
    await input.press('Enter');
    const notice = page.locator('.lt-assist-log .lt-assist-msg[data-state=notice]').last();
    await notice.waitFor({ timeout: 10000 });
    assert.match(await notice.innerText(), /AI가 잠시 응답하지 않아요\. 잠시 뒤 다시 해 주세요/, l + ' 짧은 안내');
    const retry = notice.locator('button[data-retry-question]');
    assert.equal(await retry.innerText(), ko['assist.error.retry'], l + ' 다시 하기 단추');
    assert.equal(await input.inputValue(), question, l + ' 쓰던 글은 그대로');
    assert.equal(await page.getByText('함께 보낼 내용: 고른 순간').count(), 1, l + ' 고른 문맥은 그대로');
    await retry.click();
    await page.getByText('다시 받은 답이에요.', { exact: true }).waitFor({ timeout: 10000 });
    assert.deepEqual(record.assistCalls.filter((call) => call.lane === 'ask').map((call) => [call.body.question, call.body.item]), [[question, starter], [question, starter]], l + ' 같은 질문·고른 내용으로 다시 요청');
    // 트리 정리 제안 실패도 같은 안내와 다시 하기 단추를 보이고, 다시 하면 카드가 열린다.
    await ensureSuggestOpen(page);
    await page.locator('button[data-feature="tree_tidy"]').click();
    const featureNotice = page.locator('.lt-assist-msg[data-state=notice]').last();
    await featureNotice.waitFor({ timeout: 10000 });
    assert.match(await featureNotice.innerText(), /AI가 잠시 응답하지 않아요\. 잠시 뒤 다시 해 주세요/, l + ' 제안 실패도 같은 짧은 안내');
    const featureRetry = featureNotice.locator('button[data-retry-feature="tree_tidy"]');
    assert.equal(await featureRetry.innerText(), ko['assist.error.retry'], l + ' 제안 다시 하기 단추');
    await featureRetry.click();
    await page.locator('.lt-a2ui-choicepicker').first().waitFor({ timeout: 10000 });
    assert.equal(record.assistCalls.filter((call) => call.lane === 'tree-tidy').length, 2, l + ' 제안도 같은 기능으로 다시 요청');
  }, () => ({
    answers: {
      ask: (_body, record) => record.assistCalls.filter((call) => call.lane === 'ask').length === 1
        ? { http: { status: 502, body: { error: { code: 'assist_unreachable' } } } }
        : askReply('다시 받은 답이에요.'),
      'tree-tidy': (_body, record) => record.assistCalls.filter((call) => call.lane === 'tree-tidy').length === 1
        ? { http: { status: 502, body: { error: { code: 'assist_unreachable' } } } }
        : tidyReply(['m4'])
    }
  }));
});

test('#2936 카드형 기능 진행 표시: 분류 점검이 5초를 넘으면 트리를 살펴보는 중… 줄이 보인다', { skip: SKIP, timeout: 120000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const run = await openAssist(browser, base, {
      width: 1440, height: 900, theme: 'night', reviewEnabled: true,
      answers: {
        'tree-review': {
          http: {
            status: 200, delay: 5700,
            body: reviewReply({ findings: [{ kind: 'tag_mismatch', moment_ids: ['m2'], branch_id: null, reason: '태그가 달라요.' }], proposals: [], considered: 5 })
          }
        }
      }
    });
    try {
      const { page } = run;
      await openPanel(page);
      await page.locator('button[data-feature="tree_review"]').click();
      const log = page.locator('.lt-assist-log').first();
      await log.getByText(/제안을 만드는 중 · \d+초/).waitFor({ timeout: 3000 });
      await log.getByText(new RegExp(ko['assist.progress.reviewing'].replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' · \\d+초')).waitFor({ timeout: 8000 });
      assert.ok((await log.innerText()).includes('트리를 살펴보는 중…'), '5초를 넘기면 진행 표시가 바뀐다');
      await page.locator('#assist-panel [data-kind=card]').waitFor({ timeout: 10000 });
    } finally { await run.context.close(); }
  });
});
