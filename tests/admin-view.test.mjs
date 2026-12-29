import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  STATUS_ORDER, PERSONA_FIELDS,
  richParagraph, formatTime, parseHash, viewHash, viewToTab,
  filterRows, statusTabs, kindTabs, STATUS_LABEL,
  tabClickFilters,
  BOARD_KIND_TABS, BOARD_STATUS_TABS, BOARD_CAT_TABS, boardKindTabs, boardStatusTabs, boardCatTabs, filterBoardRows, MENU_TABS,
  linkedIssueNumbers, normalizeIssueNumber, issueStateLabel, needsFixButton,
  statusChangeMessage, buildIssueUrl, issueLink, escapeText, statsCards, endpointUsageCards, dailyUsageTable,
  journalsSummary, journalRowsByCustomer, journalStage, journalListRows, journalCustomerOptions, sortRowsByCreated,
  isPendingStatus, overviewModel, overviewTodos,
  customerSummaryCards, customerRows, customerDetailModel, customerViewRows
} from '../src/admin-view.js';
import { aiReviewsPageModel, aiReviewsPageHtml, AI_REVIEW_PAGE_SIZE } from '../src/admin-ai-reviews.js';

test('주소 해시를 화면 상태로 바꾼다(#564 2)', () => {
  // #655: 운영센터를 열면(주소 없이) '한눈에'가 기본이다. 기존 주소(#board 등)는 그대로다.
  assert.deepEqual(parseHash(''), {view: 'overview', id: null, status: '', kind: ''});
  assert.deepEqual(parseHash('#overview'), {view: 'overview', id: null, status: '', kind: ''});
  // #888: 고객 글 보기는 늘 종류 하나 — 주소에 종류가 없으면 '의견'(opinion), 갈래 칩은 '전체'(빈 값).
  assert.deepEqual(parseHash('#board'), {view: 'board', id: null, status: '', kind: 'opinion', cat: ''});
  // 2026-11-17: 없어진 탭의 옛 주소는 고객 글 거르기로 연다.
  assert.deepEqual(parseHash('#reports'), {view: 'board', id: null, status: 'pending', kind: 'report'});
  assert.deepEqual(parseHash('#ai-reviews'), {view: 'ai-reviews', id: null, status: '', kind: ''});
  // #3376: 공연 탭 — 목록과 상태가 주소에 남고, 모르는 값은 기다리는 공연 요청으로 연다.
  assert.deepEqual(parseHash('#shows'), {view: 'shows', id: null, status: 'wait', kind: 'asks'});
  assert.deepEqual(parseHash('#shows?list=asks&status=no'), {view: 'shows', id: null, status: 'wait', kind: 'asks'});
  assert.deepEqual(parseHash(viewHash('shows', null, {kind: 'seats', status: 'no'})), {view: 'shows', id: null, status: 'no', kind: 'seats'});
  assert.equal(viewToTab('shows'), 'shows');
  assert.deepEqual(parseHash('#issues'), {view: 'issues', id: null, status: '', kind: ''});
  assert.deepEqual(parseHash('#issues?status=closed'), {view: 'issues', id: null, status: 'closed', kind: ''});
  assert.deepEqual(parseHash('#feedback/abc'), {view: 'feedback', id: 'abc', status: '', kind: ''});
  assert.deepEqual(parseHash('#persona/고객-01'), {view: 'persona', id: '고객-01', status: '', kind: ''});
  // 모르는 모양은 목록으로 돌린다.
  assert.deepEqual(parseHash('#unknown'), {view: 'board', id: null, status: '', kind: 'opinion', cat: ''});
  assert.deepEqual(parseHash('#feedback/'), {view: 'board', id: null, status: '', kind: 'opinion', cat: ''});
  // id에 /가 들어가도 잃지 않는다.
  assert.deepEqual(parseHash('#feedback/a/b'), {view: 'feedback', id: 'a/b', status: '', kind: ''});
});

test('탭 거르기를 주소에 남기고 되돌린다(#570 2)', () => {
  assert.deepEqual(parseHash('#board?status=reviewing'), {view: 'board', id: null, status: 'reviewing', kind: 'opinion', cat: ''});
  assert.deepEqual(parseHash('#board?kind=opinion'), {view: 'board', id: null, status: '', kind: 'opinion', cat: ''});
  assert.deepEqual(parseHash('#board?status=reviewing&kind=opinion'), {view: 'board', id: null, status: 'reviewing', kind: 'opinion', cat: ''});
  // 모르는 값은 버린다.
  assert.deepEqual(parseHash('#board?status=bogus'), {view: 'board', id: null, status: '', kind: 'opinion', cat: ''});
  assert.deepEqual(parseHash('#board?kind=journal&x=1'), {view: 'board', id: null, status: '', kind: 'journal', cat: ''});
  // 상세 주소에는 탭 상태가 따라가지 않는다.
  assert.deepEqual(parseHash('#feedback/6?status=closed'), {view: 'feedback', id: '6', status: '', kind: ''});
  assert.equal(viewHash('board', null, {status: 'reviewing', kind: 'opinion'}), '#board?status=reviewing', '기본 종류(의견)는 주소에 적지 않는다');
  assert.equal(viewHash('board', null, {status: 'closed'}), '#board?status=closed');
  assert.equal(viewHash('board', null, {}), '#board');
  // #888: 고장·불편·요청은 '의견' 탭 안의 갈래 칩 — 주소에 cat으로 남는다(기본은 칩 없는 전체).
  assert.deepEqual(parseHash('#board?cat=request'), {view: 'board', id: null, status: '', kind: 'opinion', cat: 'request'});
  assert.deepEqual(parseHash('#board?cat=issue'), {view: 'board', id: null, status: '', kind: 'opinion', cat: 'issue'});
  assert.equal(viewHash('board', null, {cat: 'request'}), '#board?cat=request');
  assert.equal(viewHash('board', null, {cat: 'issue'}), '#board?cat=issue');
  assert.equal(viewHash('board', null, {cat: ''}), '#board');
  // 왕복: 해시 → 상태 → 해시가 같다.
  for (const hash of ['#overview', '#board', '#board?status=reviewing', '#board?status=pending', '#board?kind=journal', '#board?status=closed', '#board?kind=report', '#board?status=fixed', '#board?cat=request', '#feedback/p1', '#persona/x']) {
    const view = parseHash(hash);
    assert.equal(viewHash(view.view, view.id, view), hash);
  }
});

test('화면 상태를 주소 해시로 되돌린다', () => {
  assert.equal(viewHash('reports'), '#board?kind=report');
  assert.equal(viewHash('issues'), '#issues');
  assert.equal(viewHash('feedback', 'p1'), '#feedback/p1');
  assert.equal(viewHash('persona', '고 객'), '#persona/' + encodeURIComponent('고 객'));
});

test('상단 탭 여섯을 누르면 각자의 화면·거르기로 열린다(#888 — 고장·불편·요청을 의견 탭 하나로)', () => {
  // 단추가 달고 나가는 데이터(#801의 tabBtn) → 클릭 처리가 계산할 주소 → 해시를 연 뒤의 화면 상태.
  const click = (t) => {
    const filters = tabClickFilters({ tab: t.view, cat: t.cat, kind: t.kind });
    const hash = viewHash(t.view, null, filters);
    return { hash, route: parseHash(hash) };
  };
  const byLabel = Object.fromEntries(MENU_TABS.map((t) => [t.label, click(t)]));
  // 여섯 전부: 탭마다 열려야 할 화면·거르기.
  assert.equal(byLabel['한눈에'].route.view, 'overview');
  assert.equal(byLabel['고객'].route.view, 'customers');
  assert.deepEqual([byLabel['의견'].route.view, byLabel['의견'].route.kind, byLabel['의견'].route.cat], ['board', 'opinion', '']);
  assert.deepEqual([byLabel['사용 일지'].route.view, byLabel['사용 일지'].route.kind], ['board', 'journal']);
  assert.deepEqual([byLabel['신고'].route.view, byLabel['신고'].route.kind], ['board', 'report']);
  assert.equal(byLabel['고치는 일'].route.view, 'issues');
  // #2351 묶음 A: 'AI 확인 대기' 탭(이름은 사전)이 #ai-reviews로 열린다.
  assert.equal(byLabel['AI 확인 대기'].route.view, 'ai-reviews');
  assert.equal(byLabel['AI 확인 대기'].hash, '#ai-reviews');
  // #2351 3단계: '제재' 탭(이름은 사전)이 #sanctions로 열린다.
  assert.equal(byLabel['제재'].route.view, 'sanctions');
  assert.equal(byLabel['제재'].hash, '#sanctions');
  // 탭 주소가 서로 달라야 한다(전부 #board로 붙던 것이 회귀).
  const hashes = new Set(MENU_TABS.map((t) => click(t).hash));
  assert.equal(hashes.size, MENU_TABS.length, '탭의 주소가 모두 달라야 한다');
  assert.equal(MENU_TABS.length, 9);
});

test('글·페르소나 화면은 고객 글 탭이 눌려 있다', () => {
  assert.equal(viewToTab('board'), 'board');
  assert.equal(viewToTab('feedback'), 'board');
  assert.equal(viewToTab('persona'), 'board');
  assert.equal(viewToTab('reports'), 'board');
  assert.equal(viewToTab('issues'), 'board');
});

test("날짜를 '11.14 06:31' 모양으로 쓴다(지역 시간, 초 없음)", () => {
  const date = new Date(2026, 10, 14, 6, 31, 44); // 지역 시간 11.14 06:31:44
  assert.equal(formatTime(date.toISOString()), '11.14 06:31');
  assert.equal(formatTime('그럴 듯하지 않은 날짜'), '—');
});

test('본문·답글은 이스케이프한 뒤 줄바꿈을 살린다(#564 11)', () => {
  assert.equal(richParagraph('<b>첫</b>\n둘'), '&lt;b&gt;첫&lt;/b&gt;<br>둘');
  assert.equal(richParagraph('가\r\n나\r다\n라'), '가<br>나<br>다<br>라');
  assert.equal(richParagraph(null), '');
  assert.equal(escapeText('"') , '&quot;');
});

test('상태 탭을 고르면 그 상태만, 고르지 않으면 닫음을 뺀 전체다(#570 2)', () => {
  const rows = [
    {id: '1', status: 'received', kind: 'opinion'},
    {id: '2', status: 'closed', kind: 'opinion'},
    {id: '3', status: 'fixed', kind: 'journal'},
    {id: '4', status: 'reviewing', kind: 'journal'}
  ];
  // 기본(어느 상태 탭도 안 고름)은 '닫음 뺀 전체'다.
  assert.deepEqual(filterRows(rows, {}).map(r => r.id), ['1', '3', '4']);
  // 상태 탭을 고르면 그 상태만 — '닫음' 탭을 고르면 닫음이 보인다.
  assert.deepEqual(filterRows(rows, {status: 'closed'}).map(r => r.id), ['2']);
  assert.deepEqual(filterRows(rows, {status: 'fixed'}).map(r => r.id), ['3']);
  // 종류 탭은 상태 탭과 겹쳐 거른다.
  assert.deepEqual(filterRows(rows, {kind: 'journal'}).map(r => r.id), ['3', '4']);
  assert.deepEqual(filterRows(rows, {kind: 'opinion', status: 'closed'}).map(r => r.id), ['2']);
  assert.deepEqual(filterRows(undefined, {}), []);
});

test('상태 탭 줄은 숫자를 세고, 닫음은 숫자를 보이지 않는다(#570 2)', () => {
  const rows = [
    {id: '1', status: 'received', kind: 'opinion'},
    {id: '2', status: 'received', kind: 'journal'},
    {id: '3', status: 'reviewing', kind: 'opinion'},
    {id: '4', status: 'closed', kind: 'opinion'},
    {id: '5', status: 'later', kind: 'journal'}
  ];
  const tabs = statusTabs(rows);
  assert.deepEqual(tabs.map(t => t.count), [2, 1, 0, 1, null]); // 새 글 2 · 확인 중 1 · 고침 0 · 다음에 1 · 닫음(숫자 없음)
  assert.equal(tabs[0].label, '새 글');
  assert.equal(tabs[4].label, '닫음');
  // 종류 탭을 고르면 그 종류의 숫자다.
  assert.deepEqual(statusTabs(rows, 'journal').map(t => t.count), [1, 0, 0, 1, null]);
});

test('종류 탭 줄은 전체·의견·일지 숫자를 센다(#570 2)', () => {
  const rows = [
    {id: '1', status: 'received', kind: 'opinion'},
    {id: '2', status: 'closed', kind: 'opinion'},
    {id: '3', status: 'fixed', kind: 'journal'}
  ];
  // 상태 탭을 고르지 않으면 기본 화면(닫음 뺀 전체)의 숫자다.
  // 2026-11-17: 신고가 종류에 추가됐다(이 목록에는 신고가 0건).
  assert.deepEqual(kindTabs(rows).map(t => t.count), [2, 1, 1, 0]);
  assert.deepEqual(kindTabs(rows).map(t => t.label), ['전체', '의견', '일지', '신고']);
  // 상태 탭을 고르면 그 상태 안의 숫자다.
  assert.deepEqual(kindTabs(rows, 'closed').map(t => t.count), [1, 1, 0, 0]);
});

test("'받음'은 운영센터에서 '새 글'로 부른다(서버 값은 received 그대로, #570 2)", () => {
  assert.equal(STATUS_LABEL.received, '새 글');
  assert.ok(STATUS_ORDER.includes('closed'));
  assert.equal(PERSONA_FIELDS.length, 7);
  // #590: '자주 쓰는 곳·익숙한 디자인' 칸 — '쓰는 모습' 뒤 순서 고정(내보내기 md 와 같은 순서).
  assert.deepEqual(PERSONA_FIELDS[3], ['habits', '자주 쓰는 곳·익숙한 디자인']);
});

test('옛 #journals 주소는 고객 글의 종류 일지 거르기로 열린다', () => {
  assert.deepEqual(parseHash('#journals'), {view: 'board', id: null, status: '', kind: 'journal'});
  assert.equal(viewHash('journals'), '#board?kind=journal');
  assert.equal(viewToTab('journals'), 'board');
});

test('#596 오늘 요약·고객별 줄·떠남 위험(이틀 연속 2 이하)', () => {
  const journals = [
    {id: 1, subjectId: 'a', authorName: '시험 사용자', kind: 'journal', journalDate: '2026-11-13', score: 2, createdAt: '2026-11-13T01:00:00Z', displayTitle: '13일'},
    {id: 2, subjectId: 'a', authorName: '시험 사용자', kind: 'journal', journalDate: '2026-11-14', score: 2, createdAt: '2026-11-14T01:00:00Z', displayTitle: '14일'},
    {id: 3, subjectId: 'b', authorName: '다른', kind: 'journal', journalDate: '2026-11-14', score: 1, createdAt: '2026-11-14T02:00:00Z', displayTitle: '14일 b'}
  ];
  const summary = journalsSummary(journals, '2026-11-14');
  assert.deepEqual(summary, {activeCustomers: 2, journalCount: 2, avgScore: 1.5, atRisk: 1});
  const rows = journalRowsByCustomer(journals);
  assert.deepEqual(rows.map(row => row.name), ['시험 사용자', '다른']); // 최근 기록일 내림차순(같으면 고정 순서)
  assert.equal(rows[0].stage, '꾸준'); // 2일
  assert.equal(rows[1].stage, '시작'); // 1일
  assert.deepEqual(rows[0].flow, [{day: '2026-11-13', score: 2}, {day: '2026-11-14', score: 2}]);
  assert.equal(rows[0].atRisk, true); // 이틀 연속 2 이하
  assert.equal(rows[1].atRisk, false); // 하루뿐이라 판정 불가
  assert.equal(rows[0].journals[0].journalDate, '2026-11-14'); // 펼칠 일지도 날짜 내림차순
  assert.equal(journalStage(1), '시작');
  assert.equal(journalStage(4), '꾸준');
  assert.equal(journalStage(5), '정착');
});

test("상태 알림 문구는 받침에 따라 '으로/로'를 고른다(#564 6)", () => {
  assert.equal(statusChangeMessage('received'), "상태를 '새 글'로 바꿨어요");
  assert.equal(statusChangeMessage('reviewing'), "상태를 '확인 중'으로 바꿨어요");
  assert.equal(statusChangeMessage('fixed'), "상태를 '고침'으로 바꿨어요");
  assert.equal(statusChangeMessage('later'), "상태를 '다음에'로 바꿨어요");
  assert.equal(statusChangeMessage('closed'), "상태를 '닫음'으로 바꿨어요");
});

test('고객 글의 연결 이슈 번호만 추려 번호 내림차순으로 나열한다(#570 4)', () => {
  const rows = [
    {id: '1', issueNumber: '549'},
    {id: '2', issueNumber: '548'},
    {id: '3', issueNumber: '549'}, // 같은 이슈에 연결된 글 — 번호는 한 번만
    {id: '4', issueNumber: ''},
    {id: '5', issueNumber: 'abc'},
    {id: '6', issueNumber: '541;alert(1)'},
    {id: '7'}
  ];
  assert.deepEqual(linkedIssueNumbers(rows), [549, 548]);
  assert.deepEqual(linkedIssueNumbers([]), []);
  assert.deepEqual(linkedIssueNumbers(undefined), []);
  // #636: 앞의 '#'이 붙어 저장된 값도 같은 번호로 읽는다(운영 도구가 그렇게 저장해 왔다). 빈 값·잘못된 값은 버린다.
  assert.deepEqual(linkedIssueNumbers([{issueNumber: '#584'}, {issueNumber: ' 584 '}, {issueNumber: '584'}]), [584]);
  assert.deepEqual(linkedIssueNumbers([{issueNumber: '#584'}, {issueNumber: '611'}, {issueNumber: ''}, {issueNumber: null}, {issueNumber: 'abc'}, {issueNumber: '#'}, {issueNumber: '#12a'}]), [611, 584]);
  assert.deepEqual(linkedIssueNumbers([{issueNumber: ''}, {issueNumber: '   '}, {issueNumber: null}, {issueNumber: undefined}, {}, {issueNumber: '#'}, {issueNumber: '!42'}, {issueNumber: '4 2'}, {issueNumber: '0x10'}]), []);
  assert.deepEqual(linkedIssueNumbers([{issueNumber: '#000'}]), [0]);
  assert.equal(normalizeIssueNumber('#584'), '584');
  assert.equal(normalizeIssueNumber(' 584 '), '584');
  assert.equal(normalizeIssueNumber('# 584'), '584');
  assert.equal(normalizeIssueNumber('584'), '584');
  assert.equal(normalizeIssueNumber(''), '');
  assert.equal(normalizeIssueNumber('#'), '');
  assert.equal(normalizeIssueNumber('abc'), '');
  assert.equal(normalizeIssueNumber(null), '');
});

test("GitHub open/closed를 '이슈 열림/이슈 닫힘'으로 바꿔 쓴다(대표 요청 2026-11-16 — '고침 완료'는 이슈 닫힘, 고객 글 '고침'과 다른 것)", () => {
  assert.equal(issueStateLabel('open'), '이슈 열림');
  assert.equal(issueStateLabel('closed'), '이슈 닫힘');
  assert.equal(issueStateLabel(''), '');
  assert.equal(issueStateLabel(undefined), '');
});

test('고침 완료 이슈에 연결됐지만 고침이 아닌 고객 글에만 바꾸기 단추를 보인다(#570 4)', () => {
  // 이슈가 고침 완료인데 글은 아직 확인 중 → 단추를 보인다.
  assert.equal(needsFixButton({status: 'reviewing'}, 'closed'), true);
  // 이미 '고침'이면 단추가 없다.
  assert.equal(needsFixButton({status: 'fixed'}, 'closed'), false);
  // 이슈가 아직 고치는 중이면 단추가 없다.
  assert.equal(needsFixButton({status: 'reviewing'}, 'open'), false);
  // 이슈 상태를 못 읽었으면 단추를 보이지 않는다(자동으로 바꾸지 않는다).
  assert.equal(needsFixButton({status: 'reviewing'}, undefined), false);
  assert.equal(needsFixButton(null, 'closed'), false);
});

test('GitHub 이슈 새 글 주소는 제목·본문만 넣는다(#564 4)', () => {
  const url = new URL(buildIssueUrl({title: '제목 with & <>', body: '본문\n줄바꿈'}));
  assert.equal(url.origin + url.pathname, 'https://github.com/skerishKang/lovetree-4.0/issues/new');
  assert.equal(url.searchParams.get('title'), '제목 with & <>');
  assert.equal(url.searchParams.get('body'), '본문\n줄바꿈');
  // 계정·트리 정보 따위의 다른 인자는 없다.
  assert.deepEqual([...url.searchParams.keys()].sort(), ['body', 'title']);
});

test('연결 이슈 번호가 숫자일 때만 링크를 만든다(#564 14)', () => {
  assert.ok(issueLink('541').includes('href="https://github.com/skerishKang/lovetree-4.0/issues/541"'));
  assert.ok(issueLink('541').includes('#541'));
  // #636: '#'이 붙어 저장된 값도 이슈 링크가 되어야 한다(운영센터 '고치는 일' 탭이 비어 보이던 원인).
  assert.equal(issueLink('#541'), issueLink('541'));
  assert.equal(issueLink(' #541 '), issueLink('541'));
  assert.equal(issueLink(' 541 '), issueLink('541'));
  assert.equal(issueLink(''), '');
  assert.equal(issueLink('abc'), '');
  assert.equal(issueLink('541;alert(1)'), '');
  assert.equal(issueLink(null), '');
});

test('운영센터 배경 — 빌드 순서와 상관없이 무대색이 styles.css :root 크림을 이긴다(html:root 명시도)', async () => {
  const { readFile } = await import('node:fs/promises');
  const css = await readFile(new URL('../src/admin.css', import.meta.url), 'utf8');
  assert.match(css, /html:root\s*\{[^}]*background-color:\s*var\(--lt-stage\)/);
  assert.match(css, /body\s*\{[^}]*min-height:\s*100vh/);
});

/* ── #655 '한눈에' 탭 — 이미 있는 API의 응답만 모아 숫자를 낸다 ── */

test("#655 '한눈에' 카드 숫자 — 가짜 응답으로 각 카드 계산이 맞다('#584'·'584' 섞인 이슈 번호 포함)", () => {
  const feedback = {ok: true, payload: {feedback: [
    {id: 'a1', kind: 'opinion', status: 'received', createdAt: '2026-11-10T01:00:00Z', replyCount: 0, issueNumber: '#584'},
    {id: 'a2', kind: 'bug', status: 'reviewing', createdAt: '2026-11-11T02:00:00Z', replyCount: 2},
    {id: 'a3', kind: 'opinion', status: 'fixed', createdAt: '2026-11-12T03:00:00Z', replyCount: 1, issueNumber: '584'},
    {id: 'a4', kind: 'journal', status: 'later', createdAt: '2026-11-13T04:00:00Z', replyCount: 0},
    {id: 'a5', kind: 'opinion', status: 'closed', createdAt: '2026-11-09T05:00:00Z', replyCount: 0}
  ]}};
  const reports = {ok: true, payload: {reports: [{id: 'r1', status: 'open'}, {id: 'r2', status: 'resolved'}, {id: 'r3', status: 'open'}]}};
  const journals = {ok: true, payload: {journals: [
    {id: 'j1', subjectId: 'c1', authorName: '고객1', authorRole: 'ai_customer', journalDate: '2026-11-14', score: 4, createdAt: '2026-11-14T01:00:00Z'},
    {id: 'j2', subjectId: 'c1', authorName: '고객1', journalDate: '2026-11-15', score: 2, createdAt: '2026-11-15T01:00:00Z'},
    {id: 'j3', subjectId: 'c2', authorName: '고객2', journalDate: '2026-11-15', createdAt: '2026-11-15T02:00:00Z'}
  ]}};
  const model = overviewModel({feedback, journals, reports, issues: {ok: true, states: new Map([[584, 'open']])}});
  // #888·#843: '할 일'·'답 안 단 글' 숫자에 일지(a4)는 섞지 않는다 — 여기서는 의견 숫자와 같다.
  assert.deepEqual(model.feedbackCard, {pending: 2, fixed: 1, total: 5, unanswered: 1}, '답 안 단 글은 의견만 — a2는 답글 2, a4는 일지, a5는 닫음');
  assert.deepEqual(model.reportCard, {pending: 2, total: 3});
  // '#584'와 '584'는 같은 이슈다(#636 정규화) — 열린 1로 센다.
  assert.deepEqual(model.issueCard, {open: 1, closed: 0});
  assert.equal(model.journalCard.total, 2);
  assert.equal(model.journalCard.rows[0].name, 'AI 명예회원 고객1');
  assert.equal(model.journalCard.rows[0].lastDay, '2026-11-15');
  assert.equal(model.journalCard.rows[0].latestScore, 2);
  // 오늘 할 일: 답 안 단 의견 오래된 순 — 일지(a4)는 빠지고(#888·#843), 닫은 글도 빠지며, 이슈 번호는 숫자로 돌아온다.
  assert.deepEqual(model.todos.map(t => t.id), ['a1']);
  assert.equal(model.todos[0].issueNumber, '584');
});

test('#655 오늘 할 일 — 오래된 순 5개로 자르고 닫은 글은 뺀다', () => {
  const posts = Array.from({length: 7}, (_, i) => ({
    id: 'p' + i, status: i === 6 ? 'closed' : 'received', replyCount: 0,
    createdAt: `2026-11-${String(8 + i).padStart(2, '0')}T00:00:00Z`, displayTitle: i === 6 ? '닫은 글' : `글 ${i}`, issueNumber: ''
  }));
  const todos = overviewTodos(posts);
  assert.equal(todos.length, 5, '5개로 자른다');
  assert.deepEqual(todos.map(t => t.id), ['p0', 'p1', 'p2', 'p3', 'p4'], '오래된 순, 닫은 글(p6)은 빠진다');
  assert.equal(overviewTodos(null).length, 0, '응답이 없으면 빈 목록');
});

test('#655 한 API가 실패해도 나머지 카드는 계산된다', () => {
  const model = overviewModel({
    feedback: {ok: false, payload: null},
    journals: {ok: true, payload: {journals: []}},
    reports: {ok: true, payload: {reports: []}},
    issues: {ok: false, states: new Map()}
  });
  assert.ok(model.feedbackCard.error, '고객 글 카드만 실패');
  assert.deepEqual(model.reportCard, {pending: 0, total: 0}, '신고 카드는 그대로');
  assert.deepEqual(model.journalCard, {total: 0, rows: []}, '사용 일지 카드는 그대로');
  assert.ok(model.issueCard.error, '이슈 상태를 못 가져오면 고치는 일 카드도 실패');
  assert.deepEqual(model.todos, [], '고객 글을 못 가져오면 오늘 할 일도 비운다');
});

test('#655 처리 대기(pending) 조건 — 받음·확인 중을 한 번에 거르고 주소에 남긴다', () => {
  assert.deepEqual(parseHash('#board?status=pending'), {view: 'board', id: null, status: 'pending', kind: 'opinion', cat: ''});
  assert.equal(viewHash('board', null, {status: 'pending'}), '#board?status=pending');
  assert.equal(viewToTab('overview'), 'overview');
  const rows = [{status: 'received'}, {status: 'reviewing'}, {status: 'fixed'}, {status: 'closed'}];
  assert.deepEqual(filterRows(rows, {status: 'pending'}), [{status: 'received'}, {status: 'reviewing'}]);
  // 기존 조건은 그대로다.
  assert.deepEqual(filterRows(rows, {status: 'fixed'}), [{status: 'fixed'}]);
  assert.equal(filterRows(rows, {}).length, 3, '조건 없으면 닫음을 뺀 전체(#564 10)');
});

test('#655 2차 전체 숫자 카드 — 실제 사용자·AI 테스터·시험 계정을 나눠 읽고, 못 불러오면 그 줄만 실패로 둔다', () => {
  // #671: 세 갈래(실제 사용자 / AI 테스터 / 시험 계정)를 카드마다 읽는다. 셋의 합이 전체다.
  const payload = {ok: true, payload: {ok: true, stats: {
    checkedAt: '2026-11-20T00:00:00.000Z',
    window: {days: 7, since: '2026-11-13T00:00:00.000Z'},
    accounts: {total: 15, real: 9, aiTester: 3, tester: 3, new: {total: 6, real: 3, aiTester: 1, tester: 2}},
    trees: {total: 25, real: 15, aiTester: 5, tester: 5, public: {total: 11, real: 6, aiTester: 2, tester: 3}, featured: {total: 8, real: 4, aiTester: 1, tester: 3}},
    moments: {total: 105, real: 70, aiTester: 20, tester: 15, new: {total: 15, real: 9, aiTester: 2, tester: 4}}
  }}};
  const model = statsCards(payload);
  assert.equal(model.error, false);
  // 2026-11-17: 한눈에 숫자는 네 장만 — 계정·트리·순간·공개 트리.
  assert.deepEqual(model.cards.map(card => card.key), ['accounts', 'trees', 'moments', 'public-trees']);
  const byKey = Object.fromEntries(model.cards.map(card => [card.key, card]));
  // 실제 사용자를 크게, AI 테스터를 함께 — AI 테스터는 전체에 포함된 수다.
  // #743: 카드마다 '전체 = 실제 + AI + 시험'을 함께 낸다(숫자가 서로 어긋나 보이지 않게).
  assert.deepEqual(byKey.accounts, {key: 'accounts', label: '계정', total: 15, real: 9, aiTester: 3, tester: 3});

  assert.deepEqual(byKey.moments, {key: 'moments', label: '순간', total: 105, real: 70, aiTester: 20, tester: 15});
  // 트리 계열 카드는 펼침 내역의 제목 목록(최대 20)을 함께 받는다 — 응답에 없으면 null(지어내지 않는다).
  assert.deepEqual(byKey['public-trees'], {key: 'public-trees', label: '공개 트리', total: 11, real: 6, aiTester: 2, tester: 3, titles: null});


  // 응답이 실패했거나 값이 이상하면 그 카드만 실패 — 숫자를 0으로 지어내지 않는다.
  assert.deepEqual(statsCards({ok: false, status: 503, payload: null}), {error: true, cards: []});
  assert.equal(statsCards({ok: true, payload: {ok: false}}).error, true);
  // 시험 계정 칸이 없으면(옛 응답) 그 카드는 실패로 둔다 — 숫자를 지어내지 않는다.
  const noTester = statsCards({ok: true, payload: {ok: true, stats: {accounts: {total: 1, real: 0, aiTester: 1, new: {total: 0, real: 0, aiTester: 0}}, trees: {}, moments: {}}}});
  assert.equal(noTester.error, true);
  const broken = statsCards({ok: true, payload: {ok: true, stats: {accounts: {total: 1, real: 1}, trees: {}, moments: {}}}});
  assert.equal(broken.error, true);
  assert.ok(broken.cards.every(card => card.error), '값이 없는 카드는 실패로 남는다');

  // #743: 트리 계열 카드는 서버가 준 제목 목록(최대 20)을 펼침 내역에 쓴다. 제목만 싣는다(이메일·subject 없음).
  const withTitles = statsCards({ok: true, payload: {ok: true, stats: {
    accounts: {total: 2, real: 2, aiTester: 0, tester: 0, new: {total: 0, real: 0, aiTester: 0, tester: 0}},
    trees: {total: 3, real: 3, aiTester: 0, tester: 0, titles: ['가을 노래', '겨울 산책'], public: {total: 1, real: 1, aiTester: 0, tester: 0, titles: ['가을 노래']}, featured: {total: 0, real: 0, aiTester: 0, tester: 0, titles: []}},
    moments: {total: 4, real: 4, aiTester: 0, tester: 0, new: {total: 0, real: 0, aiTester: 0, tester: 0}}
  }}});
  const treeCards = Object.fromEntries(withTitles.cards.map(card => [card.key, card]));
  assert.deepEqual(treeCards.trees.titles, ['가을 노래', '겨울 산책']);
  assert.deepEqual(treeCards['public-trees'].titles, ['가을 노래']);
  assert.equal(treeCards.moments.titles, undefined, '트리 계열이 아닌 카드에는 제목 목록이 없다');

});

test('#2407 사용량 카드 — 전체 건수만 읽고 유튜브 임계 비율을 상한으로만 잰다', () => {
  const payload = {ok: true, payload: {ok: true, stats: {
    accounts: {total: 2, real: 2, aiTester: 0, tester: 0, new: {total: 0, real: 0, aiTester: 0, tester: 0}},
    trees: {total: 1, real: 1, aiTester: 0, tester: 0, titles: [], public: {total: 0, real: 0, aiTester: 0, tester: 0, titles: []}, featured: {total: 0, real: 0, aiTester: 0, tester: 0, titles: []}},
    moments: {total: 1, real: 1, aiTester: 0, tester: 0, new: {total: 0, real: 0, aiTester: 0, tester: 0}},
    usage: {
      activeToday: 3, activeWindow: 8,
      withdrawals: {requested: 2, completed: 1},
      youtube: {date: '2026-12-09', totalUnits: 5000, cap: 9000, remaining: 4000, blocked: false, resetsAt: '2026-12-10T08:00:00.000Z', kinds: {}}
    }
  }}};
  const model = statsCards(payload);
  assert.deepEqual(model.usage.activeToday, {value: 3});
  assert.equal(model.usage.activeWindow, 8);
  assert.deepEqual(model.usage.withdrawals, {requested: 2, completed: 1});
  assert.equal(model.usage.youtube.percent, 55, '상한 9000 중 5000은 55%');
  assert.equal(model.usage.youtube.blocked, false);
  // 사용량 필드가 없는 옛 응답에서는 사용량만 실패로 두어 지어내지 않는다.
  const legacy = statsCards({ok: true, payload: {ok: true, stats: {accounts: {total: 1, real: 1, aiTester: 0, tester: 0}, trees: {}, moments: {}}}});
  assert.equal(legacy.usage.youtube.error, true);
  assert.equal(legacy.usage.activeToday.error, true);
});

test('#2407 1단계 사용량 카드 — 회원·자동검토 숫자를 읽고 없는 항목은 null+reason으로 둔다', () => {
  const model = endpointUsageCards({ok: true, payload: {ok: true, usage: {
    members: {total: 13, today: 4}, visitors: {today: 5},
    searches: {today: null, reason: 'not_tracked'},
    ai: {assist: {today: null, reason: 'not_tracked'}, autoModeration: {today: 7, limit: 100}}
  }}});
  assert.equal(model.membersTotal, 13);
  assert.equal(model.membersToday, 4);
  assert.deepEqual(model.autoModeration, {value: 7, limit: 100});
  assert.deepEqual(model.assist, {value: null, reason: 'not_tracked'});
  assert.deepEqual(model.searches, {value: null, reason: 'not_tracked'});
  // 응답이 없으면 숫자를 지어내지 않고 실패로만 둔다.
  const empty = endpointUsageCards({ok: false, payload: null});
  assert.equal(empty.membersTotal, null);
  assert.equal(empty.autoModeration.error, true);
  assert.equal(empty.assist.error, true);
});

test('#2407 2단계 날짜별 표 모델 — 날짜 칸을 맞추고 없는 칸은 0, 응답이 없으면 실패로 둔다', () => {
  const days = ['2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10'];
  const series = (values) => days.map((day, index) => ({day, count: values[index] ?? 0}));
  const model = dailyUsageTable({ok: true, payload: {ok: true, usage: {daily: {days: 7, byMetric: {
    view_tree: series([0, 1, 0, 0, 3, 0, 2]),
    ai_assist: series([0, 0, 0, 0, 0, 0, 5])
  }}}}});
  assert.equal(model.error, false);
  assert.deepEqual(model.columns, days);
  const treeRow = model.rows.find(row => row.metric === 'view_tree');
  assert.deepEqual(treeRow.values, [0, 1, 0, 0, 3, 0, 2]);
  assert.deepEqual(model.rows.find(row => row.metric === 'ai_assist').values, [0, 0, 0, 0, 0, 0, 5]);
  // 서버가 보내지 않은 종류도 0으로 맞춘다.
  assert.deepEqual(model.rows.find(row => row.metric === 'moment_add').values, [0, 0, 0, 0, 0, 0, 0]);
  assert.equal(dailyUsageTable({ok: false, payload: null}).error, true);
  assert.equal(dailyUsageTable({ok: true, payload: {ok: true, usage: {}}}).error, true);
});

// #2407 3단계: 묶음 칸이 줄마다 붙고, YouTube 하루 단위가 상한의 절반을 넘으면 그 칸만 경고한다.
// 빈 배열로 온 묶음(파생 실패)은 0으로 지어내지 않고 null 칸으로 둔다.
test('#2407 3단계 날짜별 표 모델 — 묶음·50% 경고·모르는 칸', () => {
  const days = ['2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10'];
  const series = (values) => days.map((day, index) => ({day, count: values[index] ?? 0}));
  const usage = {youtube: {cap: 9000}, daily: {days: 7, youtubeCap: 9000, byMetric: {
    youtube_units: series([0, 4499, 4500, 4501, 9000, 0, 100]),
    member_signup: [],
    playlist_import: series([0, 1, 0, 0, 0, 2, 1])
  }}};
  const model = dailyUsageTable({ok: true, payload: {ok: true, usage}});
  assert.equal(model.error, false);
  assert.equal(model.youtubeCap, 9000);
  const rowOf = (metric) => model.rows.find(row => row.metric === metric);
  assert.equal(rowOf('visitors').bundle, 'people');
  assert.equal(rowOf('youtube_units').bundle, 'youtube');
  assert.equal(rowOf('playlist_import').bundle, 'import');
  assert.equal(rowOf('explore_search_empty').bundle, 'search');
  assert.equal(rowOf('scout_ok').bundle, 'ai');
  assert.equal(rowOf('translate_ok').bundle, 'ai', '번역 나누기도 AI 묶음에 있다');
  assert.deepEqual(rowOf('youtube_units').warnings, [false, false, false, true, true, false, false], '상한의 절반을 넘는 날만 경고한다(딱 절반은 아님)');
  assert.deepEqual(rowOf('member_signup').values, [null, null, null, null, null, null, null], '빈 묶음은 모르는 칸으로 둔다');
  assert.deepEqual(rowOf('visitors').values, [0, 0, 0, 0, 0, 0, 0], '서버가 보내지 않은 종류는 종전대로 0이다');
  // 상한이 daily에 없으면 유튜브 칸의 cap을 쓴다.
  const fallback = dailyUsageTable({ok: true, payload: {ok: true, usage: {youtube: {cap: 10000}, daily: {days: 7, byMetric: {youtube_units: series([5001])}}}}});
  assert.equal(fallback.youtubeCap, 10000);
  assert.equal(fallback.rows.find(row => row.metric === 'youtube_units').warnings[0], true);
});

// #2407 3단계: 유튜브 카드에 종류별 호출·캐시 적중이 함께 오고, 검색 카드에 결과 없음 오늘 횟수가 실린다.
test('#2407 3단계 카드 모델 — 유튜브 종류별·검색 결과 없음', () => {
  const stats = statsCards({ok: true, payload: {ok: true, stats: {
    accounts: {total: 1, real: 1, aiTester: 0, tester: 0},
    trees: {total: 0, real: 0, aiTester: 0, tester: 0},
    moments: {total: 0, real: 0, aiTester: 0, tester: 0},
    usage: {
      activeToday: 1, activeWindow: 1, withdrawals: {requested: 0, completed: 0},
      youtube: {totalUnits: 9, cap: 9000, blocked: false, kinds: {
        videos: {requests: 5, calls: 4, units: 4, cacheHits: 2},
        playlistItems: {requests: 3, calls: 3, units: 3, cacheHits: 0},
        commentThreads: {requests: 2, calls: 2, units: 2, cacheHits: 0}
      }}
    }
  }}});
  assert.deepEqual(stats.usage.youtube.kinds, {videosCalls: 4, playlistCalls: 3, commentsCalls: 2, cacheHits: 2});
  const cards = endpointUsageCards({ok: true, payload: {ok: true, usage: {
    members: {total: 1, today: 0}, visitors: {today: 1},
    searches: {today: 6, emptyToday: 2},
    ai: {assist: {today: 1}, autoModeration: {today: 0, limit: 100}}
  }}});
  assert.deepEqual(cards.searches, {value: 6, emptyToday: 2});
});

test('journal_date가 비어 있으면 만든 시각을 한국 시각 날짜로 읽는다(UTC 자름이 아니다)', () => {
  // 2026-11-14T19:28:00Z = 한국 시각 2026-11-15 04:28.
  const rows = journalRowsByCustomer([
    {id: 1, subjectId: 'a', authorName: '시험 사용자', kind: 'journal', journalDate: null, score: 3, createdAt: '2026-11-14T19:28:00Z'},
    {id: 2, subjectId: 'a', authorName: '시험 사용자', kind: 'journal', journalDate: '2026-11-13', score: 2, createdAt: '2026-11-13T01:00:00Z'}
  ]);
  assert.equal(rows[0].lastDay, '2026-11-15', '한국 시각 11-15 04:28 기록은 11-15로 보인다');
  assert.deepEqual(rows[0].flow, [{day: '2026-11-13', score: 2}, {day: '2026-11-15', score: 3}]);
});

test('#743 한눈에 카드: 갈 탭이 있는 카드가 자기 조건으로 그 탭을 여는 주소를 만든다', () => {
  // 답글 0 카드 → '의견' 탭에서 답글 0만 남긴다(주소 왕복, #888).
  assert.equal(viewHash('board', null, {unanswered: true, kind: 'opinion'}), '#board?unanswered=1');
  assert.deepEqual(parseHash('#board?unanswered=1'), {view: 'board', id: null, status: '', kind: 'opinion', cat: '', unanswered: true});
  assert.equal(viewHash(parseHash('#board?unanswered=1').view, null, parseHash('#board?unanswered=1')), '#board?unanswered=1');
  // 신고 대기 카드 → 고객 글의 종류 신고 + 할 일.
  assert.equal(viewHash('reports', null, {status: 'open'}), '#board?kind=report&status=pending');
  const reportRoute = parseHash('#reports?status=open');
  assert.deepEqual(reportRoute, {view: 'board', id: null, status: 'pending', kind: 'report'});
  // 열린·닫힌 이슈 카드 → 고치는 일 화면의 그 상태만(옛 고객 글 상태 주소는 그대로 해석된다).
  assert.equal(viewHash('issues', null, {status: 'open'}), '#issues?status=open');
  assert.equal(viewHash('issues', null, {status: 'closed'}), '#issues?status=closed');
  assert.deepEqual(parseHash('#issues?status=closed'), {view: 'issues', id: null, status: 'closed', kind: ''});
  // 모르는 값은 버린다(주소는 늘 해석된다).
  assert.equal(parseHash('#reports?status=bogus').status, 'pending');
  assert.equal(parseHash('#issues?status=pending').status, '');
  // 두 카드(전체·고침)는 지금처럼 상태 조건만 쓴다(#888: 종류 기본은 의견이라 주소에 적지 않는다).
  assert.equal(viewHash('board', null, {status: 'fixed', kind: 'opinion', unanswered: false}), '#board?status=fixed');
  assert.equal(viewHash('board', null, {status: '', kind: 'opinion', unanswered: false}), '#board');

  // 거르기도 같은 뜻이다 — 답글 0은 닫힌 글을 빼고 센다('한눈에' 카드 숫자와 같은 규칙).
  const rows = [
    {id: 'a', status: 'received', replyCount: 0},
    {id: 'b', status: 'reviewing', replyCount: 2},
    {id: 'c', status: 'fixed', replyCount: 0},
    {id: 'd', status: 'closed', replyCount: 0}
  ];
  assert.deepEqual(filterRows(rows, {unanswered: true}).map(row => row.id), ['a', 'c']);
  assert.deepEqual(filterRows(rows, {unanswered: true, status: 'fixed'}).map(row => row.id), ['c']);
  assert.equal(filterRows(rows, {}).length, 3, '조건이 없으면 지금과 같다(닫음 제외)');
});

/* ── 2026-11-17 운영센터 탭 셋 + 고객 글 한 줄 거르기 — 화면 이름·숫자로 판정한다 ──
   크롬이 있는 곳에서만 돈다. CI는 LT_ADMIN_REQUIRE=1로 건너뜀을 실패로 본다.
   관리자 세션·고객 글·신고 읽기는 모두 가짜 응답(서버·네트워크 쓰기 없음). */
const { closeAll, closeServer } = await import('./helpers/close-all.mjs');
const ADMIN_REQUIRE = process.env.LT_ADMIN_REQUIRE === '1';
let adminChromium, adminSkip = false;
try {
  ({ chromium: adminChromium } = await import('playwright'));
  const candidates = [adminChromium.executablePath()];
  if (process.env.LT_ADMIN_BROWSER_EXE) candidates.push(process.env.LT_ADMIN_BROWSER_EXE);
  if (!candidates.some(p => p && existsSync(p))) adminSkip = 'Playwright Chromium이 없어 운영센터 화면 시험을 건너뜀';
} catch { adminSkip = 'playwright 패키지가 없어 운영센터 화면 시험을 건너뜀'; }

test('운영센터 탭 셋(#888) + 사용 일지 탭 + 의견 갈래 칩 + 옛 주소 거르기', { skip: adminSkip || false, timeout: 180000 }, async () => {
  if (adminSkip) assert.fail(`건너뜀=실패 — ${adminSkip}`);
  const { mkdirSync } = await import('node:fs');
  const shotDir = process.env.LT_OPS_SHOT_DIR || path.join(tmpdir(), 'lt-ops-captures');
  mkdirSync(shotDir, { recursive: true });
  const { serve } = await import('./helpers/screen-audit.mjs');
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await adminChromium.launch({ headless: true,
    ...(process.env.LT_ADMIN_BROWSER_EXE ? { executablePath: process.env.LT_ADMIN_BROWSER_EXE } : {}) });
  try {
    const context = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    await context.route('**/api/admin/session', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ok: true, authenticated: true, admin: true}) }));
    // 가짜 데이터(대표 지적 2026-11-18): 일지 5·고장 3·요청 2.
    await context.route('**/api/admin/feedback', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ok: true, feedback: [
      {id: 'o1', kind: 'opinion', category: 'bug', status: 'received', replyCount: 0, issueNumber: '', displayTitle: '고장 의견 1', createdAt: '2026-11-18T09:00:00Z'},
      {id: 'o2', kind: 'opinion', category: 'inconvenient', status: 'reviewing', replyCount: 0, issueNumber: '', displayTitle: '고장 의견 2', createdAt: '2026-11-18T10:00:00Z'},
      {id: 'o3', kind: 'opinion', category: 'other', status: 'fixed', replyCount: 1, issueNumber: '', displayTitle: '고장 의견 3', createdAt: '2026-11-18T11:00:00Z'},
      {id: 'o4', kind: 'opinion', category: 'feature', status: 'received', replyCount: 0, issueNumber: '', displayTitle: '요청 1', createdAt: '2026-11-18T12:00:00Z'},
      {id: 'o5', kind: 'opinion', category: 'feature', status: 'received', replyCount: 0, issueNumber: '', displayTitle: '요청 2', createdAt: '2026-11-18T13:00:00Z'},
      {id: 'j1', kind: 'journal', status: 'received', replyCount: 0, score: 4, journalDate: '2026-11-18', subjectId: 'c1', authorName: '가나다', displayTitle: '일지 1', createdAt: '2026-11-18T08:00:00Z'},
      {id: 'j2', kind: 'journal', status: 'received', replyCount: 0, score: 3, journalDate: '2026-11-17', subjectId: 'c1', authorName: '가나다', displayTitle: '일지 2', createdAt: '2026-11-17T08:00:00Z'},
      {id: 'j3', kind: 'journal', status: 'received', replyCount: 0, score: 5, journalDate: '2026-11-16', subjectId: 'c1', authorName: '가나다', displayTitle: '일지 3', createdAt: '2026-11-16T08:00:00Z'},
      {id: 'j4', kind: 'journal', status: 'reviewing', replyCount: 0, score: 2, journalDate: '2026-11-17', subjectId: 'c2', authorName: '라마바', displayTitle: '일지 4', createdAt: '2026-11-17T09:00:00Z'},
      {id: 'j5', kind: 'journal', status: 'fixed', replyCount: 0, score: 1, journalDate: '2026-11-15', subjectId: 'c2', authorName: '라마바', displayTitle: '일지 5', createdAt: '2026-11-15T09:00:00Z'}
    ]}) }));
    await context.route('**/api/admin/journals', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ok: true, journals: [
      {id: 'j1', kind: 'journal', status: 'received', score: 4, journalDate: '2026-11-18', subjectId: 'c1', authorName: '가나다', displayTitle: '일지 1', createdAt: '2026-11-18T08:00:00Z'},
      {id: 'j2', kind: 'journal', status: 'received', score: 3, journalDate: '2026-11-17', subjectId: 'c1', authorName: '가나다', displayTitle: '일지 2', createdAt: '2026-11-17T08:00:00Z'},
      {id: 'j3', kind: 'journal', status: 'received', score: 5, journalDate: '2026-11-16', subjectId: 'c1', authorName: '가나다', displayTitle: '일지 3', createdAt: '2026-11-16T08:00:00Z'},
      {id: 'j4', kind: 'journal', status: 'reviewing', score: 2, journalDate: '2026-11-17', subjectId: 'c2', authorName: '라마바', displayTitle: '일지 4', createdAt: '2026-11-17T09:00:00Z'},
      {id: 'j5', kind: 'journal', status: 'fixed', score: 1, journalDate: '2026-11-15', subjectId: 'c2', authorName: '라마바', displayTitle: '일지 5', createdAt: '2026-11-15T09:00:00Z'}
    ]}) }));
    await context.route('**/api/admin/stats', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ok: true, stats: {checkedAt: '2026-11-18T00:00:00Z', window: {days: 7, since: '2026-11-11T00:00:00Z'}, accounts: {total: 8, real: 2, aiTester: 4, tester: 2, new: {total: 3, real: 1, aiTester: 1, tester: 1}}, trees: {total: 9, real: 4, aiTester: 3, tester: 2, titles: [], public: {total: 3, real: 2, aiTester: 1, tester: 0, titles: []}, featured: {total: 1, real: 1, aiTester: 0, tester: 0, titles: []}}, moments: {total: 40, real: 21, aiTester: 12, tester: 7, new: {total: 6, real: 3, aiTester: 2, tester: 1}}}}) }));
    await context.route('**/api/community/admin/reports', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ok: true, reports: [
      {id: 'r1', status: 'open', hidden: false, reason: '둘러보기 신고 내용', shareId: 'sh_1', createdAt: '2026-11-18T13:00:00Z'}
    ]}) }));
    // #2351 3단계: 기다리는 이의 신청 2건·처리된 1건 → '이의 신청 대기' 카드는 2.
    await context.route('**/api/community/admin/sanctions', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({sanctions: {current: [], appeals: [
      {id: 1, subjectId: 'sub_a', handle: '', sanctionId: 1, sanctionKind: 'suspend', body: '이의', status: 'open', createdAt: '2026-11-18T09:00:00Z'},
      {id: 2, subjectId: 'sub_b', handle: '', sanctionId: 2, sanctionKind: 'restrict_write', body: '이의', status: 'open', createdAt: '2026-11-18T10:00:00Z'},
      {id: 3, subjectId: 'sub_c', handle: '', sanctionId: 3, sanctionKind: 'suspend', body: '이의', status: 'rejected', createdAt: '2026-11-17T10:00:00Z', decidedAt: '2026-11-18T10:00:00Z', decidedBy: 'sub_x', decisionReason: '확인'}
    ]}}) }));
    await context.route('**/api/community/admin/ai-reviews', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ok: true, reviews: []}) }));
    await context.route('**/api/admin/usage*', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ok: true, usage: {checkedAt: '2026-11-18T00:00:00Z', youtube: null, members: {total: 8, today: 2}, visitors: {today: 3}, searches: {today: null, reason: 'not_tracked'}, ai: {assist: {today: null, reason: 'not_tracked'}, autoModeration: {today: 4, limit: 100}}}}) }));
    const page = await context.newPage();
    const read = () => page.evaluate(() => ({
      tabs: [...document.querySelectorAll('header nav [data-tab]')].map(b => b.textContent.trim()),
      activeTab: (document.querySelector('header nav [data-tab].is-active')?.textContent || '').replace(/\s*\d+$/, '').trim(),
      catChips: [...document.querySelectorAll('[data-cat-tab]')].map(b => ({label: b.textContent.trim().replace(/\s*\d+$/, ''), active: b.classList.contains('is-active')})),
      catCounts: [...document.querySelectorAll('[data-cat-tab] .lt-tab-count')].map(b => b.textContent.trim()),
      statuses: [...document.querySelectorAll('[data-status-tab]')].map(b => ({label: b.textContent.trim().replace(/\s*\d+$/, ''), active: b.classList.contains('is-active')})),
      cards: document.querySelectorAll('.lt-post').length,
      unread: document.querySelectorAll('[data-unread]').length,
      filterButtons: document.querySelector('[data-journal-filter]') ? [...document.querySelectorAll('[data-journal-filter]')].map(b => ({label: b.textContent.trim(), active: b.classList.contains('is-active')})) : null,
      sortButtons: [...document.querySelectorAll('[data-journal-sort],button[data-board-sort]')].map(b => ({label: b.textContent.trim(), active: b.classList.contains('is-active')})),
      sortSelect: document.querySelector('select[data-board-sort]')?.value ?? null,
      filterLabels: [...document.querySelectorAll('.lt-filter-label')].map(s => s.textContent.trim()),
      subText: document.querySelector('.lt-board-head .lt-sub')?.textContent || null,
      filterLabelText: [...document.querySelectorAll('.lt-journal-filter label span, .lt-journal-filter > span')].map(s => s.textContent.trim()),
      firstCard: (() => { const card = document.querySelector('.lt-journal-row'); if (!card) return null; const line = card.querySelector('.lt-post-line'); const r = line ? line.getBoundingClientRect() : null; return {title: (card.querySelector('.lt-post-title')?.textContent || '').trim(), oneLine: line ? Math.abs((line.querySelector('.lt-post-title')?.getBoundingClientRect().top || 0) - (line.querySelector('.lt-post-date')?.getBoundingClientRect().top || 0)) < 8 : false, top: r ? Math.round(r.top) : 0}; })(),
      h1: (document.querySelector('.lt-h1')?.textContent || '').replace(/\s+/g, ' ').trim()
    }));
    const clickNav = async (label) => {
      await page.evaluate((want) => {
        const btn = [...document.querySelectorAll('header nav [data-tab]')].find(b => b.textContent.replace(/\s*\d+$/, '').trim() === want);
        btn?.click();
      }, label);
      await page.waitForTimeout(600);
    };

    // ① '의견' 탭 — 첫 열기는 전체 5건, 갈래 칩 전체 5·고장 3·요청 2, 상태 칩도 의견 탭에만 있다.
    await page.goto(`${base}/admin.html#board`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.lt-post', { timeout: 8000 });
    const opinion = await read();
    assert.deepEqual(opinion.tabs, ['한눈에', '고객', '의견 3', '사용 일지', '신고', 'AI 확인 대기', '제재', '공연', '고치는 일'], '탭 아홉(#888 + #2351 제재 + AI 확인 대기 + #3376 공연) — 의견 탭에 새 글 3');
    assert.equal(opinion.activeTab, '의견');
    assert.deepEqual(opinion.catChips.map(c => c.label), ['전체', '고장·불편', '요청'], '갈래 칩은 의견 탭 안에');
    assert.deepEqual(opinion.catCounts, ['5', '3', '2'], '칩 숫자 전체 5·고장 3·요청 2');
    assert.equal(opinion.cards, 5, '의견 5건(고장 3·요청 2)');
    assert.match(opinion.h1, /^의견 5건$/, "'N건 · 최신 순' 글자 대신 제목은 '의견 N건'만 남는다");
    assert.equal(opinion.sortSelect, 'new', '의견 탭 정렬은 드롭다운 — 처음엔 최신 순(#2179 후속: 단추→드롭다운)');
    assert.deepEqual(opinion.filterLabels, ['종류', '상태'], '필터 두 묶음에 이름표 종류·상태');
    assert.equal(opinion.subText, null, '의견 탭 머리에 설명 글이 없다');
    await page.screenshot({ path: `${shotDir}/ops888-의견-1440.png` });

    // ② 갈래 칩 전환 — 요청 2건 ↔ 전체 5건.
    await page.evaluate(() => [...document.querySelectorAll('[data-cat-tab]')].find(b => b.dataset.catTab === 'request')?.click());
    await page.waitForFunction(() => document.querySelectorAll('.lt-post').length === 2, null, { timeout: 8000 });
    assert.match((await read()).h1, /의견 2건/, '요청 칩 → 2건');
    await page.evaluate(() => [...document.querySelectorAll('[data-cat-tab]')].find(b => !b.dataset.catTab)?.click());
    await page.waitForFunction(() => document.querySelectorAll('.lt-post').length === 5, null, { timeout: 8000 });
    assert.match((await read()).h1, /의견 5건/, '전체 칩 → 5건');

    // ②-긴: 정렬 드롭다운 — 오래된 순으로 고르면 맨 위 카드가 바뀌고 건수는 같다.
    const firstBeforeSort = await page.evaluate(() => document.querySelector('.lt-post .lt-post-title')?.textContent?.trim());
    await page.evaluate(() => { const s = document.querySelector('select[data-board-sort]'); s.value = 'old'; s.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.waitForFunction((before) => document.querySelector('.lt-post .lt-post-title')?.textContent?.trim() !== before, firstBeforeSort, { timeout: 8000 });
    assert.equal((await read()).sortSelect, 'old', '정렬 드롭다운에서 오래된 순을 고른다');
    assert.match((await read()).h1, /^의견 5건$/, '정렬을 바꿔도 건수는 같다');
    await page.evaluate(() => { const s = document.querySelector('select[data-board-sort]'); s.value = 'new'; s.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.waitForFunction(() => document.querySelector('select[data-board-sort]')?.value === 'new', null, { timeout: 8000 });

    // ③ 사용 일지 탭 — 상태 칩 0, 전체 5건 최신 순, 새 글 3, 거르기는 고객별 하나.
    await clickNav('사용 일지');
    await page.waitForFunction(() => (document.querySelector('.lt-h1')?.textContent || '').includes('사용 일지'), null, { timeout: 8000 });
    const journal = await read();
    assert.equal(journal.activeTab, '사용 일지');
    assert.deepEqual(journal.statuses, [], '일지 탭에 상태 칩 없다(#888)');
    assert.deepEqual(journal.catChips, [], '일지 탭에 갈래 칩도 없다');
    assert.equal(journal.cards, 5, '일지 5건 전부');
    assert.equal(journal.unread, 3, '안 읽은 일지 새 글 3');
    // #2179: 고르기는 이름표 없는 단추 줄(전체 + 고객 이름), 고른 것은 금테(is-active)다.
    assert.deepEqual(journal.filterButtons, [{label: '전체', active: true}, {label: '가나다', active: false}, {label: '라마바', active: false}], '고객 고르기는 단추 줄 — 전체가 처음에 고른다');
    assert.deepEqual(journal.filterLabelText, [], "'고객별로 보기' 이름표는 없다");
    assert.equal(journal.subText, null, '제목 옆 설명 글은 없다');
    assert.deepEqual(journal.sortButtons, [{label: '최신 순', active: true}, {label: '오래된 순', active: false}], "'최신 순'은 글자가 아니라 두 단추다");
    assert.match(journal.h1, /^사용 일지 5건$/);
    await page.screenshot({ path: `${shotDir}/ops888-사용일지-1440.png` });

    // ④ 고객 거르기·정렬 단추 — 가나다 3건, 오래된 순로 뒤집는다.
    await page.evaluate(() => [...document.querySelectorAll('[data-journal-filter]')].find(b => b.textContent.trim() === '가나다')?.click());
    await page.waitForFunction(() => document.querySelectorAll('.lt-post').length === 3, null, { timeout: 8000 });
    const filtered = await read();
    assert.match(filtered.h1, /^사용 일지 3건$/, '고객 거르기 → 3건');
    assert.deepEqual(filtered.filterButtons.map(b => b.active), [false, true, false], '고른 고객 단추만 금테(is-active)다');
    const firstTitle = filtered.firstCard.title;
    await page.evaluate(() => [...document.querySelectorAll('[data-journal-sort]')].find(b => b.dataset.journalSort === 'old')?.click());
    await page.waitForFunction(() => [...document.querySelectorAll('[data-journal-sort]')].find(b => b.dataset.journalSort === 'old')?.classList.contains('is-active'), null, { timeout: 8000 });
    const sorted = await read();
    assert.deepEqual(sorted.sortButtons.map(b => b.active), [false, true], '오래된 순 단추가 고른다');
    assert.notEqual(sorted.firstCard.title, firstTitle, '오래된 순으로 바꾸면 맨 위 카드가 바뀐다');
    assert.match(sorted.h1, /^사용 일지 3건$/, '정렬을 바꿔도 걸러진 고객은 유지된다');
    await page.evaluate(() => [...document.querySelectorAll('[data-journal-sort]')].find(b => b.dataset.journalSort === 'new')?.click());
    await page.waitForFunction(() => [...document.querySelectorAll('[data-journal-sort]')].find(b => b.dataset.journalSort === 'new')?.classList.contains('is-active'), null, { timeout: 8000 });

    // ⑤ 신고 탭 — 처리 단추가 있는 신고 카드.
    await clickNav('신고');
    await page.waitForFunction(() => (document.querySelector('.lt-h1')?.textContent || '').includes('신고'), null, { timeout: 8000 });
    const report = await read();
    assert.equal(report.activeTab, '신고');
    assert.equal(await page.evaluate(() => document.querySelectorAll('[data-report-act]').length), 2, '신고 카드 처리 단추 2개');
    await page.screenshot({ path: `${shotDir}/ops888-신고-1440.png` });

    // ⑥ 옛 주소도 새 탭 구조로 열린다.
    for (const [hash, wantTab] of [['#journals', '사용 일지'], ['#reports', '신고'], ['#fixes', '고치는 일']]) {
      await page.goto(`${base}/admin.html${hash}`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction((want) => {
        const h1 = (document.querySelector('.lt-h1')?.textContent || '').trim();
        const tab = (document.querySelector('header nav [data-tab].is-active')?.textContent || '').replace(/\s*\d+$/, '').trim();
        return h1.includes(want) && tab === want;
      }, wantTab, { timeout: 8000 });
      assert.equal((await read()).activeTab, wantTab, hash + ' → ' + wantTab + ' 탭');
    }

    // ⑦ 한눈에 — '할 일'·'답 안 단 글' 숫자에 일지가 섞이지 않는다(#888·#843).
    await clickNav('한눈에');
    await page.waitForSelector('.lt-ov-cards .lt-ov-card', { timeout: 8000 });
    const ov = await page.evaluate(() => ({
      cards: [...document.querySelectorAll('.lt-ov-cards .lt-ov-card .lt-ov-value')].map(el => el.textContent.trim()),
      todos: [...document.querySelectorAll('.is-overview .lt-post-title')].map(el => el.textContent.trim()),
      journalRows: [...document.querySelectorAll('.lt-card')].filter(sec => (sec.querySelector('.lt-h2')?.textContent || '').includes('사용 일지')).flatMap(sec => [...sec.querySelectorAll('.lt-post-row')].map(r => r.textContent.replace(/\s+/g, ' ').trim())),
      statFail: Boolean(document.querySelector('.lt-ov-fail'))
    }));
    assert.deepEqual(ov.cards, ['4', '4', '1', '2'], '할 일 4·답 안 단 글 4(의견만 — 일지 0)·신고 대기 1·이의 신청 대기 2(#2351 3단계)');
    assert.equal(ov.todos.filter(title => title.startsWith('일지')).length, 0, '오늘 할 일에 일지 없다');
    assert.deepEqual(ov.journalRows, ['가나다최근 2026-11-18다시 올 4점', '라마바최근 2026-11-17다시 올 2점'],
      '사용 일지 · 고객별 최근 기록은 /api/admin/journals 응답을 그대로 보여 준다(#843 때 함께 빠지지 않는다)');
    assert.equal(ov.statFail, false, '전체 숫자 카드는 응답이 오면 그대로 산다');
    await page.screenshot({ path: `${shotDir}/ops888-한눈에-1440.png` });

    // ⑧ 탭 여섯 모두 클릭 전환.
    for (const [label, wantH1] of [['한눈에', '한눈에'], ['고객', '고객'], ['의견', '의견'], ['사용 일지', '사용 일지'], ['신고', '신고'], ['AI 확인 대기', 'AI 확인 대기'], ['고치는 일', '고치는 일']]) {
      await clickNav(label);
      await page.waitForFunction((want) => (document.querySelector('.lt-h1')?.textContent || '').includes(want), wantH1, { timeout: 8000 });
      assert.equal((await read()).activeTab, label, label + ' 탭 클릭 전환');
    }
    await context.close();
  } finally {
    await browser.close();
    server.close();
  }
});

// ---- 운영센터 고객 정보(261116 대표 결정) 화면 모델 ----
test('고객 화면 모델은 가린 메일과 계정 번호, 트리 공개 상표, 열람 기록을 전한다', () => {
  const cards = customerSummaryCards({ok: true, payload: {ok: true, stats: {accounts: {total: 10, real: 6, aiTester: 3, tester: 1, new: {total: 2, real: 1, aiTester: 1, tester: 0}}}}});
  assert.equal(cards.error, false);
  assert.deepEqual(cards.cards.map(c => c.value), [10, 6, 3, 1]);
  assert.equal(cards.cards[0].detail, '7일 새 2');
  // 숫자가 빠진 응답은 0으로 지어내지 않고 '불러오지 못했어요'로 간다.
  assert.equal(customerSummaryCards({ok: false}).error, true);
  assert.equal(customerSummaryCards({ok: true, payload: {ok: true, stats: {accounts: {total: 10}}}}).error, true);

  const rows = customerRows({ok: true, payload: {ok: true, customers: [{
    subjectId: 'sub_b200000000000000', subjectMasked: 'sub_…0000', email: 'boram@example.com', displayName: '보람',
    role: 'ai_customer', roleLabel: 'AI 명예회원', joinedAt: '2026-11-02T09:00:00.000Z', lastLoginAt: '2026-11-16T08:00:00.000Z',
    lastActivityAt: '2026-11-16T08:30:00.000Z', treeCount: 1, momentCount: 3
  }]}});
  assert.equal(rows.error, false);
  assert.equal(rows.rows[0].email, 'b…@example.com', '메일 전체를 드러내지 않는다');
  assert.equal(rows.rows[0].role, 'ai_customer', '구분 배지를 그리려면 role이 남아야 한다');
  assert.equal(rows.rows[0].subjectId, 'sub_b200000000000000', '줄 → 자세히 판 이동용 내부 식별자');
  assert.equal(rows.rows[0].subjectMasked, 'sub_…0000');

  const detail = customerDetailModel({ok: true, payload: {ok: true, customer: {
    subjectMasked: 'sub_…0000', email: 'boram@example.com', displayName: '보람', ageVerifiedAt: null,
    trees: [{id: 't3', title: '보람의 기록', visibility: '둘러보기 소개', moments: [
      {id: 'm4', title: '안녕', date: '2026-11-05', emotion: '평온', keywords: ['인사'], url: '/api/media/x.png', note: '메모', uploaded: true},
      {id: 'm5', title: '모르는 공개값', visibility: 'x'}
    ]}, {id: 't9', title: '깨진 트리', visibility: '이상한 값', moments: []}],
    media: [{name: 'a.png', mime: 'image/png', size: 10, path: '/api/admin/customers/sub_b200000000000000/media/a.png'}],
    feedback: [{id: 7, kind: 'journal', body: '일지', status: 'received', score: 4, journalDate: '2026-11-05', replyCount: 1}]
  }}});
  assert.equal(detail.error, false);
  assert.equal(detail.trees[0].visibility, '둘러보기 소개');
  assert.equal(detail.trees[1].visibility, '나만', '모르는 공개값은 지어내지 않고 나만으로 본다');
  assert.equal(detail.trees[0].moments[0].uploaded, true);
  assert.equal(detail.trees[0].moments[0].note, '메모');
  assert.equal(detail.trees[0].moments[0].keywords.join(','), '인사');
  assert.equal(detail.feedback[0].kind, 'journal');
  assert.equal(detail.ageVerifiedAt, null, '만 14세 확인 시각은 자리만 둔다(화면은 —)');
  assert.equal(customerDetailModel({ok: false}).error, true);
  // #2382: 탈퇴·재가입 반복 표시는 서버가 참으로 줄 때만 모델이 전한다(없으면 거짓).
  assert.equal(customerRows({ok: true, payload: {customers: [{rejoinRepeat: true}]}}).rows[0].rejoinRepeat, true);
  assert.equal(customerRows({ok: true, payload: {customers: [{}]}}).rows[0].rejoinRepeat, false);
  assert.equal(customerDetailModel({ok: true, payload: {ok: true, customer: {rejoinRepeat: true, trees: [], media: [], feedback: []}}}).rejoinRepeat, true);
  assert.equal(customerDetailModel({ok: true, payload: {ok: true, customer: {trees: [], media: [], feedback: []}}}).rejoinRepeat, false);

  const views = customerViewRows({ok: true, payload: {ok: true, views: [
    {id: '3', adminMasked: 'sub_…aa11', customerEmail: 'boram@example.com', customerName: '보람', viewedAt: '2026-11-16T09:00:00.000Z'}
  ]}});
  assert.equal(views.error, false);
  assert.equal(views.rows[0].customerEmail, 'b…@example.com');
  assert.equal(views.rows[0].adminMasked, 'sub_…aa11');
});

test('없는 시각(null·빈 값)은 —로 보이고 1970년으로 찍히지 않는다(261116)', () => {
  assert.equal(formatTime(null), '—');
  assert.equal(formatTime(undefined), '—');
  assert.equal(formatTime(''), '—');
  assert.equal(formatTime('2026-11-16T09:00:00.000Z').includes('—'), false);
});

// 2026-11-17 운영센터 탭 셋 + 고객 글 한 줄 거르기.
// #2351 묶음 A: AI 확인 대기 모델 — 목록 정규화·빈 상태 안내·종류 거르기·페이지 나누기.
test('AI 확인 대기 모델은 목록을 정규화하고 빈 상태·거르기·페이지 나누기를 안내한다', () => {
  const rows = [
    { targetType: 'moment', targetId: 'm1', shareId: 's1', state: 'auto_hidden', verdict: 'hide', category: 'spam', confidence: 0.99, changedAt: '2026-12-13T09:00:00Z', target: { title: '광고 순간', text: '링크 설명', video_title: '영상 제목' } },
    { targetType: 'comment', targetId: 'c1', shareId: 's1', state: 'review', verdict: 'review', category: 'hate', confidence: 0.7, changedAt: '2026-12-13T10:00:00Z', target: { text: '애매한 댓글' } },
    { targetType: 'bogus', targetId: 'x1' }
  ];
  const model = aiReviewsPageModel({ ok: true, payload: { reviews: rows } });
  assert.equal(model.error, false);
  assert.equal(model.items.length, 2, '모르는 종류는 빼고 둔다');
  assert.equal(model.items[0].shareId, 's1');
  const html = aiReviewsPageHtml(model);
  assert.match(html, /AI 확인 대기/);
  assert.match(html, /숨김 유지/, '자동 숨김 항목은 숨김 유지 단추');
  assert.match(html, /되돌리기/, '자동 숨김 항목은 되돌리기 단추');
  assert.match(html, / data-ai-filter/, '종류 거르기 드롭다운');
  assert.match(html, /99%/, '신뢰도를 %로 보인다');
  const momentOnly = aiReviewsPageHtml(model, { filter: 'moment' });
  assert.match(momentOnly, /광고 순간/);
  assert.doesNotMatch(momentOnly, /애매한 댓글/);
  // 빈 상태: AI 자동 숨김이 꺼져 있어 빈 화면이 정상이라는 안내.
  const empty = aiReviewsPageHtml(aiReviewsPageModel({ ok: true, payload: { reviews: [] } }));
  assert.match(empty, /AI 자동 숨김이 꺼져 있어 빈 화면이 정상/);
  assert.equal(aiReviewsPageModel({ ok: false }).error, true);
  // 페이지 나누기: 한쪽을 넘는 목록은 페이지 단추를 남긴다.
  const many = aiReviewsPageModel({ ok: true, payload: { reviews: Array.from({ length: AI_REVIEW_PAGE_SIZE + 1 }, (_, i) => ({ targetType: 'share', targetId: 's' + i, state: 'review', verdict: 'review', category: 'none', confidence: null, changedAt: '2026-12-13T09:00:00Z', target: { title: '트리 ' + i } })) } });
  assert.match(aiReviewsPageHtml(many, { page: 1 }), /다음/);
  assert.match(aiReviewsPageHtml(many, { page: 2 }), /트리 10/, '둘째 쪽에 마지막 항목');
});

test('머리줄 탭은 한눈에·고객·의견·사용 일지·신고·AI 확인 대기·제재·공연·고치는 일 아홉이다(#888, 2026-11-18 · #2351 제재·AI 확인 대기 탭 · #3376 공연 탭)', () => {
  assert.deepEqual(MENU_TABS.map(t => t.label), ['한눈에', '고객', '의견', '사용 일지', '신고', 'AI 확인 대기', '제재', '공연', '고치는 일']);
  assert.deepEqual(MENU_TABS.filter(t => t.kind).map(t => t.kind), ['opinion', 'journal', 'report']);
  assert.deepEqual(MENU_TABS.find(t => t.view === 'issues').label, '고치는 일');
});

test('없어진 탭의 옛 주소 셋이 각각 올바른 거르기로 열린다', () => {
  assert.deepEqual(parseHash('#journals'), {view: 'board', id: null, status: '', kind: 'journal'});
  assert.deepEqual(parseHash('#reports'), {view: 'board', id: null, status: 'pending', kind: 'report'});
  assert.deepEqual(parseHash('#fixes'), {view: 'issues', id: null, status: '', kind: ''});
  assert.deepEqual(parseHash('#issues'), {view: 'issues', id: null, status: '', kind: ''});
});

const boardFixture = () => [
  {id: 1, kind: 'opinion', status: 'received', issueNumber: '', replyCount: 0},
  {id: 2, kind: 'opinion', status: 'reviewing', issueNumber: 584, replyCount: 1},
  {id: 3, kind: 'opinion', status: 'fixed', issueNumber: 584, replyCount: 1},
  {id: 4, kind: 'journal', status: 'received', issueNumber: '', replyCount: 0},
  {id: 5, kind: 'report', status: 'reviewing', issueNumber: '', replyCount: 0},
  {id: 6, kind: 'opinion', status: 'later', issueNumber: '', replyCount: 1},
  {id: 7, kind: 'opinion', status: 'closed', issueNumber: '', replyCount: 1}
];

test('고객 글 상태 한 줄: 할 일·고침·닫음·더 보기 숫자가 고른 종류 안에서 센다', () => {
  const rows = boardFixture();
  const tabs = boardStatusTabs(rows);
  assert.deepEqual(tabs.map(t => t.key), ['pending', 'fixed', 'closed', 'more']); // 종류 '전체'와 겹치던 상태 '전체' 칸은 없다
  assert.deepEqual(tabs.map(t => t.count), [4, 1, 1, 4]); // 할 일 1·2·4·5, 고침 3, 닫음 7, 더 보기 2·3·6·7(이슈 있는 2·3 포함)
  // 종류를 골라도 같은 식으로 센다 — '의견'이면 의견 중 할 일 2·고침 1·닫음 1·더 보기 4.
  const opinion = boardStatusTabs(rows, 'opinion');
  assert.deepEqual(opinion.map(t => t.count), [2, 1, 1, 4]);
  for (const t of tabs) {
    assert.equal(t.count, filterBoardRows(rows, {status: t.key}).length, t.label + ' 숫자 = 실제 줄 수');
  }
  // 칩 숫자 = 그 종류·상태로 실제 화면에 그리는 카드 수.
  for (const kind of ['', 'opinion', 'journal', 'report']) {
    for (const status of ['pending', 'fixed', 'closed', 'more']) {
      const expected = boardStatusTabs(rows, kind).find(t => t.key === status).count;
      assert.equal(filterBoardRows(rows, {kind, status}).length, expected, `${kind || '전체'}×${status} 카드 수`);
    }
  }
});

test('고객 글 종류 묶음: 전체·의견·일지·신고 숫자가 현재 상태의 합과 맞는다', () => {
  const rows = boardFixture();
  const tabs = boardKindTabs(rows, 'pending');
  assert.deepEqual(tabs.map(t => t.label), ['전체', '의견', '일지', '신고']);
  assert.deepEqual(tabs.map(t => t.count), [4, 2, 1, 1]);
  assert.equal(tabs[0].count, tabs.slice(1).reduce((sum, t) => sum + t.count, 0), '전체 = 의견+일지+신고');
  assert.deepEqual(boardKindTabs(rows, 'all').map(t => t.count), [7, 5, 1, 1]);
});

test('#888 의견 탭의 갈래 칩 — 전체·고장·불편·요청 숫자를 상태 안에서 센다', () => {
  const rows = [
    {id: 1, kind: 'opinion', category: 'bug', status: 'received'},
    {id: 2, kind: 'opinion', category: 'bug', status: 'reviewing'},
    {id: 3, kind: 'opinion', category: 'bug', status: 'fixed'},
    {id: 4, kind: 'opinion', category: 'feature', status: 'received'},
    {id: 5, kind: 'opinion', category: 'feature', status: 'received'},
    {id: 6, kind: 'journal', status: 'received'}
  ];
  assert.deepEqual(BOARD_CAT_TABS.map(t => t.label), ['전체', '고장·불편', '요청']);
  const tabs = boardCatTabs(rows, 'all');
  assert.deepEqual(tabs.map(t => t.count), [5, 3, 2], '전체 5·고장 3·요청 2 — 일지는 칩에 섞지 않는다');
  assert.deepEqual(boardCatTabs(rows, 'pending').map(t => t.count), [4, 2, 2], '상태를 고르면 그 상태 안의 숫자다');
  assert.equal(tabs[0].count, tabs[1].count + tabs[2].count, '전체 = 고장·불편+요청');
});

test('#888 사용 일지 탭 — 전체 최신 순 줄과 고객 거르기 목록', () => {
  const journals = [
    {id: 'j1', subjectId: 'c1', authorName: '가나다', status: 'received', score: 4, journalDate: '2026-11-18', createdAt: '2026-11-18T08:00:00Z', displayTitle: '일지 1'},
    {id: 'j2', subjectId: 'c2', authorName: '라마바', status: 'fixed', score: 1, journalDate: '2026-11-15', createdAt: '2026-11-15T09:00:00Z', displayTitle: '일지 5'},
    {id: 'j3', subjectId: 'c1', authorName: '가나다', authorRole: 'ai_customer', status: 'reviewing', journalDate: '', createdAt: '2026-11-17T08:00:00Z', displayTitle: '일지 2'}
  ];
  const rows = journalListRows(journals);
  assert.deepEqual(rows.map(r => r.id), ['j1', 'j3', 'j2'], '운영 날짜·만든 시각 기준 최신 순');
  assert.deepEqual(rows.map(r => r.unread), [true, false, false], "새 글 표시는 아직 안 읽은(받음) 일지에만");
  assert.equal(rows[1].customer, 'AI 명예회원 가나다', 'AI 고객은 호칭을 붙여 보인다');
  assert.ok(rows[1].day.startsWith('2026-11-1'), 'journal_date가 비면 만든 시각의 한국 날짜로 읽는다');
  assert.deepEqual(journalCustomerOptions(rows),
    [{subjectId: 'c1', name: '가나다'}, {subjectId: 'c2', name: '라마바'}],
    '거르기는 일지를 남긴 고객별 하나 — 가나다 순, 같은 고객은 하나');
  assert.equal(journalListRows(null).length, 0, '응답이 없으면 빈 목록');
  // #2179: 오래된 순 정렬 — 같은 키를 거꾸로 읽는다.
  assert.deepEqual(journalListRows(journals, { sort: 'old' }).map(r => r.id), ['j2', 'j3', 'j1'], '오래된 순은 최신 순의 거꾸로');
  assert.deepEqual(journalListRows(journals).map(r => r.id), ['j1', 'j3', 'j2'], '기본은 최신 순');
});

test('#2179 고객 글 목록 정렬 — 만든 시각 기준 최신·오래된 순', () => {
  const rows = [
    {id: 'a', createdAt: '2026-11-18T09:00:00Z'},
    {id: 'b', createdAt: '2026-11-20T09:00:00Z'},
    {id: 'c', createdAt: '2026-11-15T09:00:00Z'}
  ];
  assert.deepEqual(sortRowsByCreated(rows).map(r => r.id), ['b', 'a', 'c'], '기본은 최신 순');
  assert.deepEqual(sortRowsByCreated(rows, 'old').map(r => r.id), ['c', 'a', 'b'], '오래된 순');
  assert.deepEqual(rows.map(r => r.id), ['a', 'b', 'c'], '원래 배열은 바꾸지 않는다');
  assert.deepEqual(sortRowsByCreated(null), [], '응답이 없으면 빈 목록');
});

test('#843·#888 오늘 할 일·답 안 단 글 숫자에 일지는 섞이지 않는다', () => {
  const posts = [
    {id: 'j1', kind: 'journal', status: 'received', replyCount: 0, createdAt: '2026-11-10T00:00:00Z', displayTitle: '일지', issueNumber: ''},
    {id: 'o1', kind: 'opinion', status: 'received', replyCount: 0, createdAt: '2026-11-11T00:00:00Z', displayTitle: '의견', issueNumber: ''}
  ];
  assert.deepEqual(overviewTodos(posts).map(t => t.id), ['o1'], '일지는 처리할 일이 아니다(답글도 달 수 없다)');
  const model = overviewModel({feedback: {ok: true, payload: {feedback: posts}}, journals: {ok: true, payload: {journals: []}}, reports: {ok: true, payload: {reports: []}}, issues: {ok: true, states: new Map()}});
  assert.deepEqual([model.feedbackCard.pending, model.feedbackCard.unanswered], [1, 1], '할 일·답 안 단 글 숫자는 의견만');
});

test('첫 열기는 할 일, 숫자 0인 칸은 화면에서 숨긴다', () => {
  const rows = boardFixture();
  assert.equal(filterBoardRows(rows).length, 4, '상태를 고르지 않으면 할 일');
  assert.deepEqual(boardStatusTabs(rows).map(t => t.count > 0), [true, true, true, true]);
  // 신고만 있으면 상태 칸은 할 일 1개뿐 — 고침·닫음·더 보기는 0 → 숨김 대상이다.
  const reports = boardStatusTabs(rows, 'report');
  assert.deepEqual(reports.map(t => t.count), [1, 0, 0, 0]);
  assert.deepEqual(reports.filter(t => t.count > 0).map(t => t.label), ['할 일']);
  // 고른 칩을 다시 누르면 status=all — 칸은 없고 그 종류의 모든 글이 보인다.
  assert.equal(filterBoardRows(rows, {status: 'all'}).length, 7, '전체 해제 = 모든 글');
  assert.deepEqual(boardStatusTabs(rows).map(t => t.key), ['pending', 'fixed', 'closed', 'more'], 'all은 칸으로 보이지 않는다');
});

test('운영센터 폭 통일 + 한눈에 카드 4·3 + 고객 칸 이름(1440·390 × 밤·정원)', { skip: adminSkip || false, timeout: 180000 }, async () => {
  if (adminSkip) assert.fail(`건너뜀=실패 — ${adminSkip}`);
  const { mkdirSync } = await import('node:fs');
  const shotDir = process.env.LT_OPS_SHOT_DIR || path.join(tmpdir(), 'lt-ops-screens');
  mkdirSync(shotDir, { recursive: true });
  const { serve } = await import('./helpers/screen-audit.mjs');
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const stats = {ok: true, stats: {
    accounts: {total: 15, real: 9, aiTester: 3, tester: 3},
    trees: {total: 25, real: 15, aiTester: 5, tester: 5, public: {total: 11, real: 6, aiTester: 2, tester: 3}},
    moments: {total: 105, real: 70, aiTester: 20, tester: 15}
  }};
  const browser = await adminChromium.launch({ headless: true,
    ...(process.env.LT_ADMIN_BROWSER_EXE ? { executablePath: process.env.LT_ADMIN_BROWSER_EXE } : {}) });
  try {
    const context = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    await context.route('**/api/admin/session', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ok: true, authenticated: true, admin: true}) }));
    await context.route('**/api/admin/feedback', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ok: true, feedback: [
      {id: 'p1', kind: 'opinion', status: 'received', replyCount: 0, displayTitle: '새 의견', createdAt: '2026-11-16T09:00:00Z'},
      {id: 'p2', kind: 'opinion', status: 'reviewing', replyCount: 0, displayTitle: '확인 중', createdAt: '2026-11-16T10:00:00Z'},
      {id: 'p3', kind: 'journal', status: 'received', replyCount: 0, score: 4, journalDate: '2026-11-16', displayTitle: '일지', createdAt: '2026-11-16T11:00:00Z'}
    ]}) }));
    await context.route('**/api/admin/journals', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ok: true, journals: [
      {id: 'j1', kind: 'journal', status: 'received', score: 4, journalDate: '2026-11-18', subjectId: 'c1', authorName: '가나다', displayTitle: '일지 1', createdAt: '2026-11-18T08:00:00Z'},
      {id: 'j2', kind: 'journal', status: 'received', score: 3, journalDate: '2026-11-17', subjectId: 'c1', authorName: '가나다', displayTitle: '일지 2', createdAt: '2026-11-17T08:00:00Z'},
      {id: 'j3', kind: 'journal', status: 'received', score: 5, journalDate: '2026-11-16', subjectId: 'c1', authorName: '가나다', displayTitle: '일지 3', createdAt: '2026-11-16T08:00:00Z'},
      {id: 'j4', kind: 'journal', status: 'reviewing', score: 2, journalDate: '2026-11-17', subjectId: 'c2', authorName: '라마바', displayTitle: '일지 4', createdAt: '2026-11-17T09:00:00Z'},
      {id: 'j5', kind: 'journal', status: 'fixed', score: 1, journalDate: '2026-11-15', subjectId: 'c2', authorName: '라마바', displayTitle: '일지 5', createdAt: '2026-11-15T09:00:00Z'}
    ]}) }));
    await context.route('**/api/admin/stats', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ok: true, stats: {checkedAt: '2026-11-18T00:00:00Z', window: {days: 7, since: '2026-11-11T00:00:00Z'}, accounts: {total: 8, real: 2, aiTester: 4, tester: 2, new: {total: 3, real: 1, aiTester: 1, tester: 1}}, trees: {total: 9, real: 4, aiTester: 3, tester: 2, titles: [], public: {total: 3, real: 2, aiTester: 1, tester: 0, titles: []}, featured: {total: 1, real: 1, aiTester: 0, tester: 0, titles: []}}, moments: {total: 40, real: 21, aiTester: 12, tester: 7, new: {total: 6, real: 3, aiTester: 2, tester: 1}}}}) }));
    await context.route('**/api/community/admin/reports', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ok: true, reports: [{id: 'r1', status: 'open', hidden: false, reason: '신고', shareId: 'sh_1', createdAt: '2026-11-16T12:00:00Z'}]}) }));
    await context.route('**/api/admin/stats', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(stats) }));
    await context.route('**/api/admin/usage*', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ok: true, usage: {checkedAt: '2026-11-18T00:00:00Z', youtube: null, members: {total: 8, today: 2}, visitors: {today: 3}, searches: {today: null, reason: 'not_tracked'}, ai: {assist: {today: null, reason: 'not_tracked'}, autoModeration: {today: 4, limit: 100}}}}) }));
    await context.route('**/api/admin/customers/views*', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ok: true, views: []}) }));
    await context.route('**/api/admin/customers', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ok: true, customers: [
      {subjectId: 's1', subjectMasked: 'sub_…1111', email: 'fan@example.com', displayName: '', role: 'real', roleLabel: '실제 고객', joinedAt: '2026-11-01T00:00:00Z', lastLoginAt: '', lastActivityAt: '', treeCount: 1, momentCount: 3},
      {subjectId: 's2', subjectMasked: 'sub_…2222', email: '', hasEmail: false, displayName: '이름있음', role: 'real', roleLabel: '실제 고객', firstSeenAt: '2026-12-04T03:00:00Z', lastSeenAt: '2026-12-04T03:00:00Z', lastLoginAt: '', lastActivityAt: '', treeCount: 1, momentCount: 3}
    ]}) }));
    await context.route(/^https:\/\/api\.github\.com\//, r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"message":"not found"}' }));
    const page = await context.newPage();
    const measure = () => page.evaluate(() => {
      const shell = document.querySelector('.admin-shell');
      const tops = [...document.querySelectorAll('.is-overview .lt-stats .lt-stat-cell')].map(el => Math.round(el.getBoundingClientRect().top));
      const todoTops = [...document.querySelectorAll('.is-overview .lt-ov-cards .lt-ov-card')].map(el => Math.round(el.getBoundingClientRect().top));
      const names = [...document.querySelectorAll('.lt-cust-name')].map(el => ({text: el.textContent.trim(), hasName: el.classList.contains('has-name'), weight: getComputedStyle(el).fontWeight}));
      return {
        width: Math.round(shell?.getBoundingClientRect().width || 0),
        statCount: document.querySelectorAll('.lt-stats .lt-stat-cell').length,
        todoCount: document.querySelectorAll('.lt-ov-cards .lt-ov-card').length,
        statRows: new Set(tops).size, todoRows: new Set(todoTops).size,
        names,
        sub: document.querySelector('.lt-board-head .lt-sub')?.textContent.trim() || ''
      };
    });
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      await page.setViewportSize({ width, height });
      const widths = {};
      for (const theme of ['night', 'garden']) {
        await page.evaluate(t => { if (t === 'garden') document.documentElement.setAttribute('data-lt-theme', 'garden'); else document.documentElement.removeAttribute('data-lt-theme'); }, theme);
        for (const [name, hash] of [['overview', '#overview'], ['customers', '#customers'], ['board', '#board']]) {
          await page.goto(`${base}/admin.html${hash}`, { waitUntil: 'domcontentloaded' });
          await page.waitForSelector('.admin-shell', { timeout: 8000 });
          await page.waitForTimeout(150);
          const got = await measure();
          widths[name] = got.width;
          if (width === 1440) assert.equal(got.width, 1180, `${name}·${theme} 본문 폭 1180`);
          else assert.ok(got.width >= 330 && got.width <= 390, `${name}·${theme} 390에서 꽉 참(실제 ${got.width})`);
          if (name === 'overview') {
            assert.equal(got.statCount, 11, '숫자 카드 4장 + 사용량 7장(#2407 1단계)');
            assert.equal(got.todoCount, 4, '할 일 카드 4장(이의 신청 대기 포함, #2351 3단계)');
            if (width === 1440) {
              assert.equal(got.statRows, 3, '1440에서 숫자 4장 + 사용량 7장이 세 줄(#2407 1단계)');
              assert.equal(got.todoRows, 1, '1440에서 할 일 4장 한 줄');
            }
          }
          if (name === 'customers') {
            assert.deepEqual(got.names, [
              {text: 'f…', hasName: false, weight: '400'},
              {text: '이름있음', hasName: true, weight: '700'}
            ], '가린 메일 앞부분은 보통 굵기, 표시 이름은 굵게');
            // #2179: 목록 탭의 제목 옆 설명 글은 뺐다.
            assert.equal(got.sub, '');
            assert.equal(await page.getByRole('alert').textContent(), '메일 연결이 안 된 계정 1개');
            assert.equal(await page.locator('.lt-cust-email').last().textContent(), '없음');
            assert.match(await page.locator('[data-label="처음 본 시각"]').last().textContent(), /12\.04/);
          }
          if (width === 1440 || name === 'customers') await page.screenshot({ path: `${shotDir}/pr2-${name}-${width}-${theme}.png` });
        }
      }
      assert.equal(new Set(Object.values(widths)).size, 1, width + '에서 세 탭 본문 폭이 같다');
    }
    await context.close();
  } finally {
    await closeAll(() => browser.close(), () => closeServer(server));
  }
});

// #2351 1단계: 신고 카드의 바로 숨기기 단추와 사유 입력이 보인다(가짜 응답). 390·1440 두 폭.
const REQUIRE2351 = process.env.LT_2351_REQUIRE === '1';
test('2351 운영센터: 신고 카드에 트리·댓글 바로 숨기기·보이기 단추와 사유 입력이 있다(390·1440)', { skip: adminSkip || !REQUIRE2351 ? adminSkip || 'LT_2351_REQUIRE=1 일 때 실행' : false, timeout: 120000 }, async () => {
  if (adminSkip) assert.fail(`건너뜀=실패 — ${adminSkip}`);
  const { serve } = await import('./helpers/screen-audit.mjs');
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await adminChromium.launch({ headless: true,
    ...(process.env.LT_ADMIN_BROWSER_EXE ? { executablePath: process.env.LT_ADMIN_BROWSER_EXE } : {}) });
  try {
    for (const width of [390, 1440]) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
      await ctx.route('**/api/admin/session', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, authenticated: true, admin: true }) }));
      await ctx.route('**/api/admin/feedback', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, feedback: [] }) }));
      await ctx.route('**/api/admin/journals', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, journals: [] }) }));
      await ctx.route('**/api/admin/stats', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, stats: { checkedAt: '2026-12-08T00:00:00Z', window: { days: 7, since: '2026-12-01T00:00:00Z' }, accounts: { total: 1, real: 1, aiTester: 0, tester: 0, new: { total: 0, real: 0, aiTester: 0, tester: 0 } }, trees: { total: 1, real: 1, aiTester: 0, tester: 0, titles: [], public: { total: 1, real: 1, aiTester: 0, tester: 0, titles: [] }, featured: { total: 0, real: 0, aiTester: 0, tester: 0, titles: [] } }, moments: { total: 3, real: 3, aiTester: 0, tester: 0, new: { total: 0, real: 0, aiTester: 0, tester: 0 } } } }) }));
      let directCalls = [];
      await ctx.route('**/api/community/admin/reports', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, reports: [
        { id: 'rep-2351', status: 'open', hidden: false, reason: '시험 신고', shareId: 'share-2351-aaaaaaaaaaaa', commentId: 'comment-2351', createdAt: '2026-12-08T09:00:00Z' },
        { id: 'rep-2351b', status: 'open', hidden: false, reason: '순간 신고 이유', shareId: 'share-2351b-cccccccccccc', momentId: 'moment-2351b', momentTitle: '신고 대상 순간', treeTitle: '팬 트리', thumbnailUrl: 'https://example.test/thumb.jpg', reportCount: 2, createdAt: '2026-12-08T10:00:00Z' }
      ] }) }));
      await ctx.route('**/api/community/admin/shares/**/visibility', r => { directCalls.push(r.request().url()); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, moderation: { hidden: true } }) }); });
      await ctx.route('**/api/community/admin/reports/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, report: { id: 'rep-2351', status: 'resolved', hidden: true } }) }));
      const page = await ctx.newPage();
      await page.goto(`${base}/admin.html#board?kind=report`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('[data-direct-act="hide-tree"]', { timeout: 10000 });
      const view = await page.evaluate(() => {
        const card = document.querySelector('[data-report="rep-2351"]');
        const btns = [...card.querySelectorAll('[data-direct-act]')].map(el => el.textContent.trim());
        const reason = card.querySelector('[data-direct-reason]');
        const overflow = document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
        return { btns, hasReason: !!reason, reasonMax: reason?.getAttribute('maxlength'), overflow,
          shareId: card.querySelector('[data-direct-act="hide-tree"]')?.dataset.share || '',
          commentId: card.querySelector('[data-direct-act="hide-comment"]')?.dataset.comment || '' };
      });
      assert.deepEqual(view.btns, ['트리 숨기기', '트리 보이기', '댓글 숨기기', '댓글 보이기'], `폭 ${width} 단추 네 개`);
      assert.equal(view.hasReason, true, `폭 ${width} 사유 입력`);
      assert.equal(view.reasonMax, '500', '사유 상한 500');
      assert.equal(view.shareId, 'share-2351-aaaaaaaaaaaa');
      assert.equal(view.commentId, 'comment-2351');
      assert.equal(view.overflow, false, `폭 ${width} 가로 넘침 없음`);
      await page.fill('[data-direct-reason]', '직접 확인한 사유');
      await page.click('[data-direct-act="hide-tree"]');
      await page.waitForTimeout(800);
      assert.equal(directCalls.length, 1, '트리 숨기기 API 한 번');
      // #2351 2단계: 순간 신고 카드와 주소로 찾는 칸.
      const momentView = await page.evaluate(() => {
        const card = document.querySelector('[data-report="rep-2351b"]');
        const btns = [...card.querySelectorAll('[data-direct-act]')].map(el => el.textContent.trim());
        const thumb = card.querySelector('.lt-post-thumb img');
        const hideBar = document.querySelector('[data-moment-hide-bar]');
        const sizes = [...card.querySelectorAll('button')].map(el => Math.round(el.getBoundingClientRect().height));
        return { btns, thumbSrc: thumb?.getAttribute('src') || '', hasHideBar: !!hideBar,
          momentId: card.querySelector('[data-direct-act="hide-moment"]')?.dataset.moment || '',
          minBtnH: Math.min(...sizes.filter(h => h > 0)) };
      });
      assert.ok(momentView.btns.includes('순간 숨기기') && momentView.btns.includes('순간 보이기'), `폭 ${width} 순간 단추`);
      assert.deepEqual(momentView.btns, ['순간 숨기기', '순간 보이기', '트리 숨기기', '트리 보이기'], `폭 ${width} 순간 카드 단추`);
      assert.equal(momentView.momentId, 'moment-2351b');
      assert.ok(momentView.thumbSrc.includes('thumb.jpg'), '순간 썸네일');
      assert.equal(momentView.hasHideBar, true, '주소로 찾는 칸');
      assert.ok(momentView.minBtnH >= 40, `단추 누름 높이 ${momentView.minBtnH}`);
      await page.fill('[data-moment-hide-target]', 'https://lovetree.padiem.net/t/share-2351b-cccccccccccc?momentId=moment-2351b');
      await page.click('[data-moment-hide-act="hide"]');
      await page.waitForTimeout(800);
      assert.equal(directCalls.length, 2, '순간 숨기기 API 한 번 더');
      await ctx.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});

// #2351 3단계: 회원 제재 칸 — 걸기·풀기·이력 단추와 입력(가짜 응답). 390·1440 두 폭.
test('2351 운영센터: 회원 제재 칸에 걸기·풀기·이력 단추와 입력이 있다(390·1440)', { skip: adminSkip || !REQUIRE2351 ? adminSkip || 'LT_2351_REQUIRE=1 일 때 실행' : false, timeout: 180000 }, async () => {
  if (adminSkip) assert.fail(`건너뜀=실패 — ${adminSkip}`);
  const { serve } = await import('./helpers/screen-audit.mjs');
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await adminChromium.launch({ headless: true,
    ...(process.env.LT_ADMIN_BROWSER_EXE ? { executablePath: process.env.LT_ADMIN_BROWSER_EXE } : {}) });
  try {
    for (const width of [390, 1440]) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
      await ctx.route('**/api/admin/session', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, authenticated: true, admin: true }) }));
      await ctx.route('**/api/admin/feedback', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, feedback: [] }) }));
      await ctx.route('**/api/admin/journals', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, journals: [] }) }));
      await ctx.route('**/api/admin/stats', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, stats: { checkedAt: '2026-12-08T00:00:00Z', window: { days: 7, since: '2026-12-01T00:00:00Z' }, accounts: { total: 1, real: 1, aiTester: 0, tester: 0, new: { total: 0, real: 0, aiTester: 0, tester: 0 } }, trees: { total: 1, real: 1, aiTester: 0, tester: 0, titles: [], public: { total: 1, real: 1, aiTester: 0, tester: 0, titles: [] }, featured: { total: 0, real: 0, aiTester: 0, tester: 0, titles: [] } }, moments: { total: 3, real: 3, aiTester: 0, tester: 0, new: { total: 0, real: 0, aiTester: 0, tester: 0 } } } }) }));
      await ctx.route('**/api/community/admin/reports', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, reports: [] }) }));
      const sanctionCalls = [];
      let weakerOnce = false;
      await ctx.route('**/api/community/admin/members/**', async r => {
        sanctionCalls.push({ url: r.request().url(), method: r.request().method(), body: r.request().postData() });
        // #2351 3단계: 더 가벼운 제재는 409 — 관리자 화면이 '먼저 풀고 다시 걸기'를 알린다.
        if (weakerOnce && r.request().method() === 'POST') return r.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: { code: 'sanction_weaker_than_current', message: '지금 걸린 제재보다 가벼운 제재는 걸 수 없어요.', currentKind: 'suspend_permanent' } }) });
        if (r.request().method() === 'GET') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, sanctions: { current: { kind: 'suspend', endsAt: '2026-12-08T00:00:00.000Z' }, history: [{ kind: 'suspend', reason: '반복 위반', endsAt: '2026-12-08T00:00:00.000Z', createdBy: 'admin-1', createdAt: '2026-11-08T00:00:00.000Z' }], emailBlocked: false } }) });
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, sanction: { kind: 'restrict_write' } }) });
      });
      const page = await ctx.newPage();
      await page.goto(`${base}/admin.html#board?kind=report`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('[data-member-sanction-bar]', { timeout: 10000 });
      const view = await page.evaluate(() => {
        const bar = document.querySelector('[data-member-sanction-bar]');
        const btns = [...bar.querySelectorAll('[data-sanction-act]')];
        return {
          btns: btns.map(el => el.textContent.trim()),
          minBtnH: Math.min(...btns.map(el => Math.round(el.getBoundingClientRect().height))),
          overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
          hasSubject: !!bar.querySelector('[data-sanction-subject]'),
          hasReason: !!bar.querySelector('[data-sanction-reason]'),
          hasDays: !!bar.querySelector('[data-sanction-days]'),
        };
      });
      assert.deepEqual(view.btns, ['경고', '쓰기 제한', '정지', '영구 정지', '강제 탈퇴', '풀기', '이력 보기'], `폭 ${width} 제재 단추`);
      assert.ok(view.hasSubject && view.hasReason && view.hasDays, `폭 ${width} 회원·사유·기간 입력`);
      assert.ok(view.minBtnH >= 44, `폭 ${width} 단추 누름 높이 ${view.minBtnH}`);
      assert.equal(view.overflow, false, `폭 ${width} 가로 넘침 없음`);
      await page.fill('[data-sanction-subject]', 'sub_target_1');
      await page.fill('[data-sanction-reason]', '시험 사유');
      await page.fill('[data-sanction-days]', '7');
      await page.click('[data-sanction-act="restrict_write"]');
      await page.waitForTimeout(800);
      assert.equal(sanctionCalls.length, 1, '쓰기 제한 API 한 번');
      assert.match(sanctionCalls[0].url, /\/members\/sub_target_1\/sanctions$/, '제재 주소');
      assert.deepEqual(JSON.parse(sanctionCalls[0].body), { kind: 'restrict_write', reason: '시험 사유', days: 7 });
      await page.click('[data-sanction-act="history"]');
      await page.waitForTimeout(800);
      const historyText = await page.evaluate(() => document.querySelector('[data-sanction-history]')?.textContent || '');
      assert.match(historyText, /정지/, '이력에 종전 정지가 보인다');
      assert.match(historyText, /반복 위반/, '이력에 사유가 보인다');
      await page.click('[data-sanction-act="force_withdraw"]');
      await page.waitForTimeout(400);
      assert.equal(sanctionCalls.length, 2, '강제 탈퇴 첫 클릭은 요청 없음');
      const confirmText = await page.evaluate(() => document.querySelector('[data-sanction-status]')?.textContent || '');
      assert.match(confirmText, /한 번 더/, '강제 탈퇴 확인 안내');
      await page.click('[data-sanction-act="force_withdraw"]');
      await page.waitForTimeout(800);
      assert.equal(sanctionCalls.length, 3, '강제 탈퇴 두 번째 클릭에서 요청');
      assert.deepEqual(JSON.parse(sanctionCalls[2].body), { kind: 'force_withdraw', reason: '시험 사유', days: 7, confirm: true });
      // 더 가벼운 제재(409) — 이유를 사전 문구로 알리고 '풀기' 길을 안내한다.
      weakerOnce = true;
      await page.click('[data-sanction-act="warn"]');
      await page.waitForFunction(() => /먼저/.test(document.querySelector('[data-sanction-status]')?.textContent || ''), null, { timeout: 5000 });
      const weakerText = await page.evaluate(() => document.querySelector('[data-sanction-status]')?.textContent || '');
      assert.match(weakerText, /영구 정지/, '지금 걸린 제재 이름이 보인다');
      assert.match(weakerText, /먼저 \[풀기\]로 풀고 다시 걸어/, '먼저 풀고 다시 걸기 안내');
      await ctx.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});

// #2351 묶음 A: AI 확인 대기 화면 — 목록·처리(유지/되돌리기)·빈 상태(가짜 응답). 390·1440 두 폭.
test('2351 운영센터: AI 확인 대기 목록·되돌리기 처리·빈 상태가 보인다(390·1440)', { skip: adminSkip || !REQUIRE2351 ? adminSkip || 'LT_2351_REQUIRE=1 일 때 실행' : false, timeout: 180000 }, async () => {
  if (adminSkip) assert.fail(`건너뜀=실패 — ${adminSkip}`);
  const { mkdirSync } = await import('node:fs');
  const shotDir = process.env.LT_OPS_SHOT_DIR || path.join(tmpdir(), 'lt-ops-captures2351ac');
  mkdirSync(shotDir, { recursive: true });
  const { serve } = await import('./helpers/screen-audit.mjs');
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await adminChromium.launch({ headless: true,
    ...(process.env.LT_ADMIN_BROWSER_EXE ? { executablePath: process.env.LT_ADMIN_BROWSER_EXE } : {}) });
  try {
    for (const width of [390, 1440]) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
      await ctx.route('**/api/admin/session', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, authenticated: true, admin: true }) }));
      let getCalls = 0;
      await ctx.route('**/api/community/admin/ai-reviews', r => {
        getCalls += 1;
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, reviews: [
          { targetType: 'moment', targetId: 'moment-ai-1', shareId: 'share-ai-1', state: 'auto_hidden', verdict: 'hide', category: 'spam', confidence: 0.99, changedAt: '2026-12-13T09:00:00Z', target: { title: '광고 순간', text: '광고 링크 설명', video_title: '광고 영상' } },
          { targetType: 'comment', targetId: 'comment-ai-1', shareId: 'share-ai-1', state: 'review', verdict: 'review', category: 'hate', confidence: 0.7, changedAt: '2026-12-13T10:00:00Z', target: { text: '애매한 댓글 본문' } }
        ] }) });
      });
      const resolveCalls = [];
      await ctx.route('**/api/community/admin/ai-reviews/**/resolve', r => {
        resolveCalls.push({ url: r.request().url(), body: r.request().postData() });
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, review: { resolved: true } }) });
      });
      const page = await ctx.newPage();
      await page.goto(`${base}/admin.html#ai-reviews`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('[data-ai-review]', { timeout: 10000 });
      const view = await page.evaluate(() => {
        const rows = [...document.querySelectorAll('[data-ai-review]')];
        return {
          rows: rows.length,
          firstBtns: rows[0] ? [...rows[0].querySelectorAll('[data-ai-act]')].map(el => el.textContent.trim()) : [],
          secondBtns: rows[1] ? [...rows[1].querySelectorAll('[data-ai-act]')].map(el => el.textContent.trim()) : [],
          text: document.querySelector('[data-ai-reviews]')?.textContent || '',
          hasFilter: !!document.querySelector('[data-ai-filter]'),
          minBtnH: Math.min(...[...document.querySelectorAll('[data-ai-act]')].map(el => Math.round(el.getBoundingClientRect().height)).filter(h => h > 0)),
          overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1
        };
      });
      assert.equal(view.rows, 2, `폭 ${width} 대기 항목 2개`);
      assert.deepEqual(view.firstBtns, ['숨김 유지', '되돌리기'], `폭 ${width} 자동 숨김 항목 단추`);
      assert.deepEqual(view.secondBtns, ['숨기기', '그대로 두기'], `폭 ${width} 확인 대기 항목 단추`);
      assert.match(view.text, /광고 순간/, `폭 ${width} 미리보기 제목`);
      assert.match(view.text, /99%/, `폭 ${width} 신뢰도`);
      assert.equal(view.hasFilter, true, `폭 ${width} 종류 거르기`);
      assert.ok(view.minBtnH >= 40, `폭 ${width} 단추 누름 높이 ${view.minBtnH}`);
      assert.equal(view.overflow, false, `폭 ${width} 가로 넘침 없음`);
      await page.screenshot({ path: `${shotDir}/ops2351-ai-waiting-${width}.png` });
      // 되돌리기: 처리 API 한 번, 항목이 빠지고 다시 읽지 않는다.
      await page.click('[data-target-id="moment-ai-1"] [data-ai-act="restore"]');
      await page.waitForFunction(() => document.querySelectorAll('[data-ai-review]').length === 1, null, { timeout: 8000 });
      assert.equal(resolveCalls.length, 1, '처리 API 한 번');
      assert.match(resolveCalls[0].url, /\/ai-reviews\/moment\/moment-ai-1\/resolve$/, '되돌리기 주소');
      assert.deepEqual(JSON.parse(resolveCalls[0].body), { action: 'restore' });
      assert.equal(getCalls, 1, '처리 뒤 다시 읽지 않는다');
      const doneText = await page.evaluate(() => document.querySelector('[data-ai-page-status]')?.textContent || '');
      assert.match(doneText, /처리 기록에 남았어요/, '처리 안내');
      await ctx.close();
    }
    // 빈 상태: AI 자동 숨김이 꺼져 있어 빈 화면이 정상이라는 안내.
    const emptyCtx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    await emptyCtx.route('**/api/admin/session', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, authenticated: true, admin: true }) }));
    await emptyCtx.route('**/api/community/admin/ai-reviews', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, reviews: [] }) }));
    const emptyPage = await emptyCtx.newPage();
    await emptyPage.goto(`${base}/admin.html#ai-reviews`, { waitUntil: 'domcontentloaded' });
    await emptyPage.waitForFunction(() => /빈 화면이 정상/.test(document.querySelector('[data-ai-reviews]')?.textContent || ''), null, { timeout: 10000 });
    await emptyPage.screenshot({ path: `${shotDir}/ops2351-ai-waiting-empty-1440.png` });
    await emptyCtx.close();
  } finally {
    await browser.close();
    server.close();
  }
});

// 이슈 970: 관리자 화면 진입 — 관리자가 아니면 들어갈 수 없고(가짜 응답), 관리자면 목록이 보인다.
// 운영 API·운영 계정 금지 — 세션·고객 글 모두 가짜 응답이다. LT_970_REQUIRE=1 일 때 실행(CI 화면 잡 — 건너뜀=실패).
const REQUIRE970 = process.env.LT_970_REQUIRE === '1';
test('970 실행: 관리자 화면 — 비관리자 차단(가짜 응답)·관리자 목록 보임', { skip: adminSkip || !REQUIRE970 ? adminSkip || 'LT_970_REQUIRE=1 일 때 실행' : false, timeout: 120000 }, async () => {
  if (adminSkip) assert.fail(`건너뜀=실패 — ${adminSkip}`);
  const { serve } = await import('./helpers/screen-audit.mjs');
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await adminChromium.launch({ headless: true,
    ...(process.env.LT_ADMIN_BROWSER_EXE ? { executablePath: process.env.LT_ADMIN_BROWSER_EXE } : {}) });
  try {
    // ① 비관리자 — 로그인은 됐지만 관리자 역할이 없음: 안내만 보이고 목록은 없다.
    const ctx1 = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    await ctx1.route('**/api/admin/session', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, authenticated: true, admin: false }) }));
    let feedbackCalls = 0;
    await ctx1.route('**/api/admin/feedback', r => { feedbackCalls += 1; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, feedback: [] }) }); });
    const p1 = await ctx1.newPage();
    await p1.goto(`${base}/admin.html#board`, { waitUntil: 'domcontentloaded' });
    await p1.waitForSelector('.admin-card', { timeout: 10000 });
    const gate = await p1.evaluate(() => ({
      title: document.querySelector('.admin-card-head strong')?.textContent || '',
      note: document.querySelector('.admin-card .admin-note')?.textContent || '',
      posts: document.querySelectorAll('.lt-post').length,
      back: !!document.querySelector('.admin-actions a[href="/v51/"]'),
    }));
    assert.equal(gate.title, '운영센터는 관리자 계정만 볼 수 있어요', '비관리자 안내 제목');
    assert.match(gate.note, /관리자 역할이 없습니다/, '비관리자 안내 설명');
    assert.equal(gate.posts, 0, '비관리자는 목록을 보지 못한다');
    assert.equal(gate.back, true, '러브트리로 돌아가는 길이 있다');
    assert.equal(feedbackCalls, 0, '비관리자에게는 고객 글 읽기를 하지 않는다');
    // 로고와 [러브트리로 돌아가기]는 5.1 첫 화면으로 간다. 권한 안내와 로그인 안내, 1366과 390에서 같다
    for (const [authenticated, title] of [[true, '운영센터는 관리자 계정만 볼 수 있어요'], [false, '로그인이 필요해요']]) for (const width of [1366, 390]) for (const way of ['.brand', '.admin-actions a:last-child']) {
      const c = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: 844 } });
      await c.route('**/api/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, authenticated, admin: false }) }));
      await c.route('**/v51/', r => r.fulfill({ contentType: 'text/html', body: '<h1>5.1</h1>' }));
      const q = await c.newPage(); await q.goto(`${base}/admin.html`, { waitUntil: 'domcontentloaded' }); await q.locator('.admin-card-head strong', { hasText: title }).waitFor();
      assert.equal(await q.locator('.brand').innerText().then(x => x.replace(/\s/g, '')), 'LoveTree5.1');
      await q.locator(way).click(); await q.waitForURL(url => url.pathname === '/v51/', { timeout: 10000 }); await c.close();
    }
    await ctx1.close();
    // ② 관리자 — 목록이 보인다(가짜 데이터 2건).
    const ctx2 = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    await ctx2.route('**/api/admin/session', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, authenticated: true, admin: true }) }));
    await ctx2.route('**/api/admin/feedback', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, feedback: [
      { id: 'q1', kind: 'opinion', category: 'bug', status: 'received', replyCount: 0, issueNumber: '', displayTitle: '가짜 의견 1', createdAt: '2026-11-19T09:00:00Z' },
      { id: 'q2', kind: 'opinion', category: 'feature', status: 'received', replyCount: 0, issueNumber: '', displayTitle: '가짜 의견 2', createdAt: '2026-11-19T10:00:00Z' }
    ] }) }));
    const p2 = await ctx2.newPage();
    await p2.goto(`${base}/admin.html#board`, { waitUntil: 'domcontentloaded' });
    await p2.waitForSelector('.lt-post', { timeout: 10000 });
    const list = await p2.evaluate(() => ({
      posts: document.querySelectorAll('.lt-post').length,
      titles: [...document.querySelectorAll('.lt-post .lt-post-title')].map(el => el.textContent.trim())
    }));
    assert.equal(list.posts, 2, '관리자는 목록을 본다(가짜 2건)');
    assert.ok(list.titles.some(t => t.includes('가짜 의견 1')) && list.titles.some(t => t.includes('가짜 의견 2')), `가짜 데이터 제목이 보인다: ${list.titles.join(' · ')}`);
    await ctx2.close();
  } finally {
    await browser.close();
    server.close();
  }
});

// #2382: 고객 목록에서 탈퇴·재가입 반복인 고객에게만 한 줄 표시가 보인다(가짜 응답). 390·1440 두 폭.
const REQUIRE2382 = process.env.LT_2382_REQUIRE === '1';
test('2382 운영센터: 탈퇴·재가입 반복 표시가 해당 고객에게만 보인다(390·1440)', { skip: adminSkip || !REQUIRE2382 ? adminSkip || 'LT_2382_REQUIRE=1 일 때 실행' : false, timeout: 120000 }, async () => {
  if (adminSkip) assert.fail(`건너뜀=실패 — ${adminSkip}`);
  const { serve } = await import('./helpers/screen-audit.mjs');
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await adminChromium.launch({ headless: true,
    ...(process.env.LT_ADMIN_BROWSER_EXE ? { executablePath: process.env.LT_ADMIN_BROWSER_EXE } : {}) });
  try {
    for (const width of [390, 1440]) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
      await ctx.route('**/api/admin/session', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, authenticated: true, admin: true }) }));
      await ctx.route('**/api/admin/feedback', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, feedback: [] }) }));
      await ctx.route('**/api/admin/journals', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, journals: [] }) }));
      await ctx.route('**/api/admin/stats', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, stats: { checkedAt: '2026-12-08T00:00:00Z', window: { days: 7, since: '2026-12-01T00:00:00Z' }, accounts: { total: 2, real: 2, aiTester: 0, tester: 0, new: { total: 0, real: 0, aiTester: 0, tester: 0 } }, trees: { total: 0, real: 0, aiTester: 0, tester: 0, titles: [], public: { total: 0, real: 0, aiTester: 0, tester: 0, titles: [] }, featured: { total: 0, real: 0, aiTester: 0, tester: 0, titles: [] } }, moments: { total: 0, real: 0, aiTester: 0, tester: 0, new: { total: 0, real: 0, aiTester: 0, tester: 0 } } } }) }));
      await ctx.route('**/api/admin/customers/views*', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, views: [] }) }));
      await ctx.route(/^https?:\/\/[^/]+\/api\/admin\/customers\/sub_/, r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, customer: {
        subjectId: 'sub_repeat2382aa11', subjectMasked: 'sub_…aa11', email: 'repeat2382@example.com', hasEmail: true,
        displayName: '반복고객', roleLabel: '실제 고객', joinedAt: '2026-11-01T00:00:00Z', firstSeenAt: '2026-11-01T00:00:00Z',
        lastSeenAt: '2026-12-08T00:00:00Z', lastLoginAt: '2026-12-08T00:00:00Z', lastActivityAt: '2026-12-08T00:00:00Z',
        ageVerifiedAt: null, rejoinRepeat: true, trees: [], media: [], feedback: []
      } }) }));
      await ctx.route('**/api/admin/customers', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, customers: [
        { subjectId: 'sub_repeat2382aa11', subjectMasked: 'sub_…aa11', email: 'repeat2382@example.com', hasEmail: true, displayName: '반복고객', roleLabel: '실제 고객', joinedAt: '2026-11-01T00:00:00Z', firstSeenAt: '2026-11-01T00:00:00Z', lastLoginAt: '2026-12-08T00:00:00Z', lastActivityAt: '2026-12-08T00:00:00Z', treeCount: 0, momentCount: 0, rejoinRepeat: true },
        { subjectId: 'sub_normal2382bb22', subjectMasked: 'sub_…bb22', email: 'normal2382@example.com', hasEmail: true, displayName: '보통고객', roleLabel: '실제 고객', joinedAt: '2026-11-01T00:00:00Z', firstSeenAt: '2026-11-01T00:00:00Z', lastLoginAt: '2026-12-08T00:00:00Z', lastActivityAt: '2026-12-08T00:00:00Z', treeCount: 0, momentCount: 0, rejoinRepeat: false }
      ] }) }));
      const page = await ctx.newPage();
      await page.goto(`${base}/admin.html#customers`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.lt-cust-row', { timeout: 10000 });
      const badges = await page.evaluate(() => [...document.querySelectorAll('[data-rejoin-repeat]')].map(el => el.textContent.trim()));
      assert.deepEqual(badges, ['탈퇴·재가입 반복'], `폭 ${width} 반복 고객에게만 표시`);
      await page.locator('.lt-cust-row').first().click();
      await page.waitForSelector('[data-back-customers]', { timeout: 10000 });
      const detailText = await page.locator('.lt-cust-fields').textContent();
      assert.match(detailText, /탈퇴·재가입 반복/, `폭 ${width} 자세히 판 한 줄`);
      assert.match(detailText, /90일 안에 탈퇴 3번 이상/, `폭 ${width} 자세히 판 설명`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1), false, `폭 ${width} 가로 넘침 없음`);
      await ctx.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});

