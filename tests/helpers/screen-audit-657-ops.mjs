import assert from 'node:assert/strict';
import { USAGE_DAILY_METRICS } from '../../src/admin-view.js';
import { COMMUNITY_CARDS, MINE_POSTS, THUMB, clickToolbarTreeChoice, firstTree, fiveMomentTree, graphTree, join, lowerToast, raiseToast, readyFrame, screenAuditCapture, test, thumbTree, tree } from './screen-audit-fixtures.mjs';
// #657 17 상태 화면 검사 — 화면별 단계(시험 본문에서 그대로 옮김, 단정·기다리는 값·기준값 불변).
export async function audit657Ops({ page, context, take, base, width, height, theme, rows, browser, frameOf, auditSelected }) {
    if (auditSelected('common')) {
    // 2026-11-17: 운영센터 '한눈에' — 숫자 4장·할 일 4장이 1440·1920에서 각각 한 줄, 390은 줄바꿈(가로 넘침 0),
    // (#2351 3단계: 처리할 일에 이의 신청 대기 카드가 넷째로 더해져 3→4장)
    // 모든 카드가 같은 누름 모양(role·tabindex·44px 이상)이고, 탭이 있는 카드는 그 탭을 조건으로 열며
    // 탭이 없는 카드는 내역을 펼친다(다시 누르면 접힘). 관리자 세션은 가짜 API(응답 모형)로 만든다.
    const ctxAdm = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
    await ctxAdm.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
    await ctxAdm.route('**://i.ytimg.com/**', THUMB);
    await ctxAdm.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    await ctxAdm.route('**/api/admin/session', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, authenticated: true, admin: true, role: 'admin' }) }));
    await ctxAdm.route('**/api/admin/feedback', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, feedback: [
      { id: 'f1', kind: 'opinion', status: 'received', replyCount: 0, createdAt: '2026-11-14T09:00:00.000Z', displayTitle: '태그가 안 붙어요', issueNumber: 741 },
      { id: 'f2', kind: 'opinion', status: 'fixed', replyCount: 2, createdAt: '2026-11-13T09:00:00.000Z', displayTitle: '편집 창 태그', issueNumber: 736 },
      { id: 'f3', kind: 'journal', status: 'reviewing', replyCount: 0, createdAt: '2026-11-12T09:00:00.000Z', displayTitle: '오늘 사용 일지', issueNumber: null }
    ] }) }));
    await ctxAdm.route('**/api/admin/journals', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, journals: [] }) }));
    await ctxAdm.route('**/api/community/admin/reports', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, reports: [
      { id: 'r1', status: 'open', reason: '시험 신고', shareId: 'share-1', createdAt: '2026-11-14T10:00:00.000Z', hidden: false }
    ] }) }));
    // #2351 3단계: 한눈에가 이의 신청 대기를 세는 새 경로 — 모형이 없으면 넷째 카드가 실패 카드(비활성)가 된다.
    await ctxAdm.route('**/api/community/admin/sanctions', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, sanctions: { current: [], appeals: [] } }) }));
    await ctxAdm.route('**/api/admin/stats', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, stats: {
      checkedAt: '2026-11-16T00:00:00.000Z', window: { days: 7, since: '2026-11-09T00:00:00.000Z' },
      accounts: { total: 8, real: 2, aiTester: 4, tester: 2, new: { total: 3, real: 1, aiTester: 1, tester: 1 } },
      trees: { total: 9, real: 4, aiTester: 3, tester: 2, titles: ['가을 노래', '겨울 산책', '봄의 기록'], public: { total: 3, real: 2, aiTester: 1, tester: 0, titles: ['가을 노래', '봄의 기록'] }, featured: { total: 1, real: 1, aiTester: 0, tester: 0, titles: ['가을 노래'] } },
      moments: { total: 40, real: 21, aiTester: 12, tester: 7, new: { total: 6, real: 3, aiTester: 2, tester: 1 } },
      // #2407: 사용량 줄이 함께 그려지므로 모형 응답에도 같은 모양을 둔다(없으면 카드는 실패 칸이 된다).
      usage: { activeToday: 3, activeWindow: 8, withdrawals: { requested: 2, completed: 1 }, youtube: { date: '2026-12-09', totalUnits: 500, cap: 9000, remaining: 8500, blocked: false, resetsAt: '2026-12-10T08:00:00.000Z', kinds: { videos: { requests: 3, calls: 2, units: 2, cacheHits: 1 }, playlistItems: { requests: 1, calls: 1, units: 1, cacheHits: 0 }, commentThreads: { requests: 0, calls: 0, units: 0, cacheHits: 0 } } } }
    } }) }));
    // #2407 1단계·3단계: 사용량 엔드포인트 모형 — 7일 표(daily)와 검색 결과 없음 오늘 횟수까지 같은 모양으로 둔다.
    // 마지막 날 YouTube 단위(5000)가 상한 9000의 절반을 넘어 50% 경고 배지가 떠야 한다.
    const usageDaysMock = ['2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14', '2026-11-15', '2026-11-16'];
    const mockSeries = (values = []) => usageDaysMock.map((day, index) => ({ day, count: values[index] ?? 0 }));
    const mockByMetric = Object.fromEntries(USAGE_DAILY_METRICS.map((metric) => [metric, mockSeries()]));
    Object.assign(mockByMetric, {
      visitors: mockSeries([2, 3, 1, 0, 4, 2, 3]),
      member_signup: mockSeries([0, 1, 0, 0, 2, 0, 1]),
      withdrawal_requested: mockSeries([0, 0, 1, 0, 0, 1, 0]),
      withdrawal_completed: mockSeries([0, 0, 0, 1, 0, 0, 0]),
      ai_assist: mockSeries([1, 0, 2, 0, 0, 3, 3]),
      explore_search: mockSeries([2, 1, 4, 0, 3, 2, 6]),
      explore_search_empty: mockSeries([0, 0, 1, 0, 1, 0, 2]),
      youtube_units: mockSeries([100, 250, 0, 300, 800, 1200, 5000]),
      playlist_import: mockSeries([0, 1, 0, 0, 0, 2, 1]),
      view_tree: mockSeries([3, 1, 0, 2, 1, 0, 4])
    });
    await ctxAdm.route('**/api/admin/usage*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, usage: { checkedAt: '2026-11-16T00:00:00.000Z', youtube: { date: '2026-11-16', totalUnits: 500, cap: 9000, remaining: 8500, blocked: false, resetsAt: '2026-11-17T08:00:00.000Z', kinds: {} }, members: { total: 8, today: 2 }, visitors: { today: 3 }, searches: { today: 6, emptyToday: 2 }, ai: { assist: { today: 3 }, autoModeration: { today: 4, limit: 100 } }, daily: { days: 7, fromDay: '2026-11-10', toDay: '2026-11-16', youtubeCap: 9000, byMetric: mockByMetric } } }) }));
    await ctxAdm.route('**://api.github.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ number: 736, title: '시험 이슈', state: 'open' }) }));
    const pageAdm = await ctxAdm.newPage();
    await pageAdm.goto(`${base}/admin.html`, { waitUntil: 'load' });
    // 카드 수·줄이 흔들리는 동안 재면 개수가 어긋난다. 모양이 연속으로 같아질 때를 기다린다(#2410).
    // #2407 사용량 칸(.lt-usage-static)은 전체 숫자 카드에서 빼고 따로 센다.
    const adminSignature = () => pageAdm.evaluate(() => ({
      stat: document.querySelectorAll('.lt-stats .lt-stat:not(.lt-usage-static)').length,
      usage: document.querySelectorAll('.lt-stats .lt-stat.lt-usage-static').length,
      todo: document.querySelectorAll('.lt-ov-cards .lt-ov-card').length,
      statTops: [...new Set([...document.querySelectorAll('.lt-stats .lt-stat:not(.lt-usage-static)')].map((el) => Math.round(el.getBoundingClientRect().top)))],
      todoTops: [...new Set([...document.querySelectorAll('.lt-ov-cards .lt-ov-card')].map((el) => Math.round(el.getBoundingClientRect().top)))],
      ready: document.readyState
    }));
    const settleAdmin = async (label, timeoutMs = 20000) => {
      const deadline = Date.now() + timeoutMs;
      let prev = null, stable = 0, last = null;
      while (Date.now() < deadline) {
        last = await adminSignature().catch(() => null);
        const key = JSON.stringify(last);
        if (last && last.stat === 4 && last.usage === 7 && last.todo === 4) {
          stable = key === prev ? stable + 1 : 0;
          if (stable >= 2) return last;
        } else stable = 0;
        prev = key;
        await pageAdm.waitForTimeout(200);
      }
      assert.fail(`${label} 안정되지 않았다 ${JSON.stringify(last)}`);
    };
    await settleAdmin('운영센터 한눈에 카드');
    const adminCards = await pageAdm.evaluate(() => {
      // #2407: 사용량 칸(읽기 전용 .lt-usage-static)은 전체 숫자 카드 수·누름 단정에서 뺀다.
      const stat = [...document.querySelectorAll('.lt-stats .lt-stat:not(.lt-usage-static)')];
      const usageCells = [...document.querySelectorAll('.lt-stats .lt-stat.lt-usage-static')];
      const todo = [...document.querySelectorAll('.lt-ov-cards .lt-ov-card')];
      const all = [...stat, ...todo];
      const rects = all.map((el) => el.getBoundingClientRect());
      const flat = (el) => el.textContent.replace(/\s+/g, ' ').trim();
      return {
        statCount: stat.length, todoCount: todo.length, usageCount: usageCells.length,
        statTops: [...new Set(stat.map((el) => Math.round(el.getBoundingClientRect().top)))],
        todoTops: [...new Set(todo.map((el) => Math.round(el.getBoundingClientRect().top)))],
        minW: Math.round(Math.min(...rects.map((r) => r.width))), minH: Math.round(Math.min(...rects.map((r) => r.height))),
        roles: all.map((el) => el.getAttribute('role')), tabs: all.map((el) => el.getAttribute('tabindex')),
        cursors: [...new Set(all.map((el) => getComputedStyle(el).cursor))],
        overflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
        allHeights: [...new Set([...stat, ...usageCells, ...todo].map((el) => Math.round(el.getBoundingClientRect().height)))],
        youtubeDetailHidden: document.getElementById('stat-detail-youtube')?.hidden ?? null,
        youtubeKindsTitle: document.querySelector('[data-youtube-cell]')?.getAttribute('title') || '',
        firstStatText: flat(stat[0]),
        treeCardText: flat(stat.find((el) => el.dataset.statToggle === 'public-trees'))
      };
    });
    assert.equal(adminCards.statCount, 4, '전체 숫자 카드 4개');
    assert.equal(adminCards.usageCount, 7, '사용량 칸 7개(#2407: 기존 3 + 회원·자동검토·도우미·검색)');
    assert.equal(adminCards.todoCount, 4, '처리할 일 카드 4개');
    assert.equal(adminCards.allHeights.length, 1, `모든 숫자 카드 높이가 같다(실측 ${JSON.stringify(adminCards.allHeights)})`);
    assert.equal(adminCards.youtubeDetailHidden, true, '유튜브 종류별 내역은 처음엔 접혀 있다');
    assert.ok(adminCards.youtubeKindsTitle.includes('영상 호출'), `유튜브 내역은 마우스를 올리면 title로 보인다(실측 ${adminCards.youtubeKindsTitle})`);
    if (width >= 1440) {
      assert.equal(adminCards.statTops.length, 1, `전체 숫자 카드가 한 줄이다(카드 위 좌표 ${JSON.stringify(adminCards.statTops)})`);
      assert.equal(adminCards.todoTops.length, 1, `처리할 일 카드가 한 줄이다(카드 위 좌표 ${JSON.stringify(adminCards.todoTops)})`);
    }
    assert.equal(adminCards.overflow, 0, `운영센터 가로 넘침 0(실제 ${adminCards.overflow}px)`);
    assert.ok(adminCards.minH >= 44 && adminCards.minW >= 44, `카드 누름 영역 44px 이상(최소 ${adminCards.minW}×${adminCards.minH}px)`);
    assert.deepEqual(adminCards.roles, Array(8).fill('button'), '모든 카드가 role=button이다');
    assert.deepEqual(adminCards.tabs, Array(8).fill('0'), '모든 카드가 tabindex=0이다(키보드로 연다)');
    assert.deepEqual(adminCards.cursors, ['pointer'], `모든 카드가 같은 누름 모양(커서 ${JSON.stringify(adminCards.cursors)})`);
    // 숫자 뜻: 큰 숫자가 '실제 고객'이고, 전체 = 실제 + AI + 시험을 카드 안에 함께 적는다.
    assert.ok(adminCards.firstStatText.includes('실제 고객'), `큰 숫자가 무엇을 세는지 카드 안에 적는다(실측: ${adminCards.firstStatText})`);
    assert.ok(adminCards.firstStatText.includes('전체 8') && adminCards.firstStatText.includes('AI 4') && adminCards.firstStatText.includes('시험 2'), `전체 = 실제+AI+시험을 함께 적는다(실측: ${adminCards.firstStatText})`);
    assert.ok(adminCards.treeCardText.includes('전체 3'), `공개 트리 카드도 전체를 함께 적는다(실측: ${adminCards.treeCardText})`);
    // #2407 3단계: 7일 표에 묶음 머리행(6묶음)과 metric 줄이 모두 있고, 상한의 절반을 넘은
    // YouTube 하루 단위 칸에만 경고 배지가 붙는다.
    const dailyInfo = await pageAdm.evaluate(() => ({
      groups: document.querySelectorAll('.lt-usage-daily .lt-usage-group th').length,
      rows: document.querySelectorAll('.lt-usage-daily tbody tr').length,
      badges: document.querySelectorAll('.lt-usage-daily .lt-usage-badge').length
    }));
    assert.equal(dailyInfo.groups, 6, '7일 표 묶음 머리행 6개(사람·AI·YouTube·검색·가져오기·보기)');
    assert.equal(dailyInfo.rows, USAGE_DAILY_METRICS.length + 6, '7일 표 줄 수 = metric + 묶음 머리행');
    assert.ok(dailyInfo.badges >= 1, 'YouTube 하루 사용 50% 초과 칸에 경고 배지가 있다');
    await take(pageAdm, '운영센터 한눈에');

    // 1920에서도 두 묶음이 각각 한 줄이다(#743 대표 요청).
    if (width >= 1440) {
      await pageAdm.setViewportSize({ width: 1920, height: 1080 });
      const wideSig = await settleAdmin('1920 운영센터 한눈에 카드');
      const wide = await pageAdm.evaluate(() => ({
        overflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)
      }));
      assert.equal(wideSig.statTops.length, 1, `1920 전체 숫자 한 줄(실측 ${JSON.stringify(wideSig.statTops)})`);
      assert.equal(wideSig.todoTops.length, 1, `1920 처리할 일 한 줄(실측 ${JSON.stringify(wideSig.todoTops)})`);
      assert.equal(wide.overflow, 0, `1920 가로 넘침 0(실제 ${wide.overflow}px)`);
      await pageAdm.setViewportSize({ width, height });
      await settleAdmin('돌려놓은 운영센터 한눈에 카드', 10000);
    }

    // 탭이 없는 카드(전체 숫자)는 내역이 펼쳐지고, 다시 누르면 접힌다. Enter로도 열린다.
    const expand = await pageAdm.evaluate(() => {
      const card = document.querySelector('[data-stat-toggle="trees"]');
      card.click();
      const detail = document.getElementById('stat-detail-trees');
      const open = { hidden: detail.hidden, expanded: card.getAttribute('aria-expanded'), titles: detail.querySelectorAll('.lt-stat-titles li').length, split: detail.querySelectorAll('.lt-stat-split li').length, text: detail.textContent.replace(/\s+/g, ' ').trim() };
      card.click();
      const closed = { hidden: detail.hidden, expanded: card.getAttribute('aria-expanded') };
      return { open, closed };
    });
    assert.deepEqual([expand.open.hidden, expand.open.expanded], [false, 'true'], '탭이 없는 카드를 누르면 내역이 펼쳐진다');
    assert.equal(expand.open.titles, 3, `트리 카드 내역에 제목 목록(최대 20)이 보인다(실측 ${expand.open.titles}개)`);
    assert.equal(expand.open.split, 3, '내역에 실제 고객·AI 명예회원·시험 계정 갈래 수가 있다');
    assert.ok(expand.open.text.includes('AI 명예회원') && !/@/.test(expand.open.text), '내역에 이메일 같은 개인정보는 없다');
    assert.deepEqual([expand.closed.hidden, expand.closed.expanded], [true, 'false'], '다시 누르면 내역이 접힌다');
    await pageAdm.focus('[data-stat-toggle="accounts"]');
    await pageAdm.keyboard.press('Enter');
    await pageAdm.waitForTimeout(200);
    const byEnter = await pageAdm.evaluate(() => ({ hidden: document.getElementById('stat-detail-accounts').hidden, expanded: document.querySelector('[data-stat-toggle="accounts"]').getAttribute('aria-expanded') }));
    assert.deepEqual([byEnter.hidden, byEnter.expanded], [false, 'true'], 'Enter로도 내역이 펼쳐진다');
    await pageAdm.keyboard.press('Enter');
    await pageAdm.waitForTimeout(200);

    // 유튜브 칸을 누르면 종류별 내역이 펼쳐지고 다시 누르면 접힌다.
    const ytToggle = await pageAdm.evaluate(() => {
      const cell = document.querySelector('[data-youtube-cell]');
      const detail = document.getElementById('stat-detail-youtube');
      const before = detail?.hidden;
      cell?.click();
      const open = detail?.hidden;
      cell?.click();
      return { before, open, closed: detail?.hidden };
    });
    assert.deepEqual([ytToggle.before, ytToggle.open, ytToggle.closed], [true, false, true], '유튜브 칸을 누르면 종류별 내역이 펼쳐지고 다시 누르면 접힌다');

    // 탭이 있는 카드는 그 탭을 해당 조건으로 걸러 연다(주소에 조건이 남는다).
    const jump = async (selector) => {
      await pageAdm.evaluate(() => { location.hash = '#overview'; });
      await pageAdm.waitForFunction(() => document.querySelectorAll('.lt-ov-cards .lt-ov-card').length === 4, null, { timeout: 8000 });
      await pageAdm.click(selector);
      await pageAdm.waitForFunction(() => location.hash !== '#overview', null, { timeout: 8000 });
      await pageAdm.waitForTimeout(200);
      return pageAdm.evaluate(() => ({ hash: location.hash, filterNote: !!document.querySelector('[data-clear-filter]') }));
    };
    const pending = await jump('[data-ov-view="board"][data-ov-status="pending"]');
    assert.equal(pending.hash, '#board?status=pending', `처리 대기 카드 → 고객 글 탭의 처리 대기(실제 ${pending.hash})`);
    const unanswered = await jump('[data-ov-unanswered="1"]');
    assert.equal(unanswered.hash, '#board?unanswered=1', `답글 0 카드 → 답글 0만 거른 고객 글(실제 ${unanswered.hash})`);
    assert.equal(unanswered.filterNote, true, '거른 조건을 지우는 단추가 함께 보인다');
    // 2026-11-17: 할 일 카드만 남았고 신고·고치는 일 카드는 없다(고객 글 거르기로 옮김).
    assert.equal(await pageAdm.locator('[data-ov-view="reports"]').count(), 0, '신고 카드 없음');
    assert.equal(await pageAdm.locator('[data-ov-view="issues"]').count(), 0, '고치는 일 카드 없음');
    // 키보드(Space)로도 남은 카드가 열린다.
    await pageAdm.evaluate(() => { location.hash = '#overview'; });
    await pageAdm.waitForFunction(() => document.querySelectorAll('.lt-ov-cards .lt-ov-card').length === 4, null, { timeout: 8000 });
    await pageAdm.focus('[data-ov-view="board"][data-ov-status="pending"]');
    await pageAdm.keyboard.press(' ');
    await pageAdm.waitForFunction(() => location.hash.startsWith('#board?status='), null, { timeout: 8000 });
    assert.equal(await pageAdm.evaluate(() => location.hash), '#board?status=pending', 'Space로도 카드가 열린다');
    await ctxAdm.close();
    }
}
