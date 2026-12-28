import { maskAccountEmail } from '../public/v41/account-email-format.mjs';
import { t } from '../public/v41/i18n/index.mjs';

/**
 * 운영센터 화면의 순수 조각(#564). DOM·가져오기 없이 node 시험에서 바로 쓴다.
 * - 주소(해시) ↔ 화면 상태: #board · #feedback/<id> · #persona/<id> · #reports · #issues
 * - 날짜 '11.14 06:31'(지역 시간, 초 없음)
 * - 답글 줄바꿈(이스케이프 유지)
 * - GitHub 이슈 새 글 주소(개인정보 없이)
 * - '닫음'(closed) 상태: 목록 기본에서는 제외
 * - 탭 거르기(#570): 상태·종류 탭 숫자 계산과 주소(#board?status=..&kind=..) 왕복
 * - '고치는 일' 탭(#570): 고객 글에 연결된 이슈만, open/closed를 '이슈 열림/이슈 닫힘'으로(대표 요청 2026-11-16 —
 *   '고침 완료'가 고객 글 상태 '고침'과 같은 말처럼 보이던 것을 이슈 상태와 구분)
 * - '한눈에' 전체 숫자 카드(#655 2차): 서버 집계 응답을 '실제 사용자 / AI 명예회원'으로 나눠 보여 준다
 */

export const KIND_LABEL = {opinion: '의견', journal: '일지', report: '신고'};
// 운영센터 탭 셋(#888, 2026-11-18) — 고장·불편·요청은 '의견' 탭 하나로 모으고 그 안의 칩으로 구분한다.
// 사용 일지·신고는 탭으로 둔다. 상태 칩(할 일·고침·더 보기)은 '의견' 탭에만 둔다.
export const MENU_TABS = [
  {view: 'overview', label: '한눈에'},
  {view: 'customers', label: '고객'},
  {view: 'board', label: '의견', kind: 'opinion', countKey: 'opinion'},
  {view: 'board', label: '사용 일지', kind: 'journal'},
  {view: 'board', label: '신고', kind: 'report'},
  // #2351 묶음 A: AI 확인 대기 탭(이름은 사전).
  {view: 'ai-reviews', get label() { return t('admin.aiReviews.tab'); }},
  // #2351 3단계: 회원 제재 탭(이름은 사전 — 화면 언어를 따른다).
  {view: 'sanctions', get label() { return t('admin.sanctions.tab'); }},
  // #3376: 공연 탭 — 공연 요청과 직캠 추천(이름은 사전).
  {view: 'shows', get label() { return t('admin.shows.tab'); }},
  {view: 'issues', label: '고치는 일'}
];
// '받음'은 운영센터에서 '새 글'로 부른다(#570 2). 서버 값 received 는 그대로고, 고객 쪽 표시는 따로 있다.
export const STATUS_LABEL = {received: '새 글', reviewing: '확인 중', fixed: '고침', later: '다음에', closed: '닫음'};
export const STATUS_ORDER = ['received', 'reviewing', 'fixed', 'later', 'closed'];
export const PERSONA_FIELDS = [
  ['who', '누구'], ['why', '왜 쓰나'], ['how', '쓰는 모습'], ['habits', '자주 쓰는 곳·익숙한 디자인'], ['satisfied', '만족한 점'], ['disappointed', '실망한 점'], ['now', '지금 상태']
];
// #3376: '공연' 탭이 보는 목록과 그 상태(서버 값 그대로).
export const SHOW_LISTS = {asks: ['wait', 'ok'], seats: ['wait', 'ok', 'no']};
export const GITHUB_REPO = 'skerishKang/lovetree-4.0';

export const escapeText = (value) => String(value ?? '').replace(/[&<>"]/g, (ch) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch]));

/** 본문·답글 공용: 이스케이프한 뒤 줄바꿈을 <br>로 살린다(#564 11). */
export function richParagraph(value) {
  return escapeText(value).replace(/\r\n|\n|\r/g, '<br>');
}

const pad2 = (n) => String(n).padStart(2, '0');

/** '11.14 06:31' — 지역 시간, 초는 보이지 않는다(#564 5). */
export function formatTime(value) {
  // 없는 시각(null·'')은 '—'다. new Date(null)이 1970년으로 읽혀 '01.01 09:00'이 찍히던 자리를 막는다(261116).
  if (value == null || value === '') return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return `${pad2(date.getMonth() + 1)}.${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

/** 주소 해시를 화면 상태로. 모르는 모양은 목록으로 돌린다. 탭 거르기는 #board?status=..&kind=.. 로 남긴다(#570 2). */
export function parseHash(hash) {
  const raw = String(hash ?? '').replace(/^#/, '');
  const [path, query = ''] = raw.split('?');
  const params = new URLSearchParams(query);
  const [name, ...rest] = path.split('/');
  const id = decodeURIComponent(rest.join('/') || '');
  // #655: 'pending'은 받음·확인 중을 한 번에 보는 보조 조건이다('한눈에' 카드에서 쓴다).
  const status = [...STATUS_ORDER, PENDING_STATUS, ALL_STATUS].includes(params.get('status')) ? params.get('status') : '';
  // #888: 고객 글 보기는 늘 종류 하나를 가리킨다 — 주소에 종류가 없으면 '의견'(opinion)이다.
  const kind = params.get('kind') in KIND_LABEL ? params.get('kind') : 'opinion';
  // #743: '한눈에' 카드가 각 탭의 조건을 주소로 남긴다 — 답글 0(#board?unanswered=1),
  // 신고 검토 대기(#reports?status=open), 열린·닫힌 이슈(#issues?status=open|closed).
  const unanswered = params.get('unanswered') === '1';
  const reportStatus = ['open', 'resolved', 'dismissed'].includes(params.get('status')) ? params.get('status') : '';
  const issueState = ['open', 'closed'].includes(params.get('status')) ? params.get('status') : '';
  if (name === 'overview') return {view: 'overview', id: null, status: '', kind: ''};
  if (name === 'customers') return {view: 'customers', id: null, status: '', kind: ''};
  if (name === 'sanctions') return {view: 'sanctions', id: null, status: '', kind: ''};
  if (name === 'ai-reviews') return {view: 'ai-reviews', id: null, status: '', kind: ''};
  if (name === 'shows') {
    const list = Object.hasOwn(SHOW_LISTS, params.get('list')) ? params.get('list') : 'asks';
    return {view: 'shows', id: null, status: SHOW_LISTS[list].includes(params.get('status')) ? params.get('status') : 'wait', kind: list};
  }
  // 운영센터 고객 정보(261116): #customer/<subject> — 주소에는 내부 식별자가 남지만 화면 글자는 가린 id만 본다.
  if (name === 'customer' && id) return {view: 'customer', id, status: '', kind: ''};
  if (name === 'feedback' && id) return {view: 'feedback', id, status: '', kind: ''};
  if (name === 'persona' && id) return {view: 'persona', id, status: '', kind: ''};
  // 2026-11-17: 없어진 탭의 옛 주소는 고객 글의 거르기로 연다 — 일지→종류 일지, 신고→종류 신고, 고치는 일→상태 고침.
  if (name === 'journals') return {view: 'board', id: null, status: '', kind: 'journal'};
  if (name === 'reports') return {view: 'board', id: null, kind: 'report',
    status: reportStatus === 'resolved' ? 'fixed' : reportStatus === 'dismissed' ? 'more' : PENDING_STATUS};
  // 고치는 일 탭은 그대로 남긴다(상단 메뉴 7탭 중 하나) — #issues·#fixes 옛 주소 모두 이 화면으로.
  if (name === 'issues' || name === 'fixes') return {view: 'issues', id: null, status: issueState, kind: ''};
  // #655: 운영센터를 열면(주소 없이) '한눈에'가 기본이다. 기존 주소(#board 등)는 고장·불편으로 연다(대표 요청 2026-11-17).
  if (!name) return {view: 'overview', id: null, status: '', kind: ''};
  // #888: 고장·불편/요청은 탭이 아니라 '의견' 탭 안의 칩이다 — 기본은 칩 없는 '전체'.
  const cat = ['issue', 'request'].includes(params.get('cat')) ? params.get('cat') : '';
  return unanswered ? {view: 'board', id: null, status, kind, cat, unanswered: true} : {view: 'board', id: null, status, kind, cat};
}

/** 상단 탭 단추(dataset)가 고르는 고객 글 거르기 — #801(bffa9c7c)가 단추에 data-cat·data-kind를 달면서
 * 클릭 처리(#564의 navigate(tab.dataset.tab))는 이를 버려 '요청·사용 일지·신고' 탭이 전부 고장·불편(#board)에 붙었다(2026-11-18 대표 지적). */
export function tabClickFilters(dataset) {
  return { cat: dataset?.cat || '', kind: dataset?.kind || '' };
}

/** 화면 상태를 주소 해시로. 탭 거르기는 #board 물음표 뒤에 남긴다(#570 2). */
export function viewHash(view, id = null, filters = {}) {
  if (view === 'board') {
    const params = new URLSearchParams();
    if (filters.status) params.set('status', String(filters.status));
    // #888: 종류는 늘 하나다 — 기본인 '의견'(opinion)은 주소에 적지 않아 짧게 둔다.
    if (filters.kind && filters.kind !== 'opinion') params.set('kind', String(filters.kind));
    if (filters.unanswered === true || filters.unanswered === '1') params.set('unanswered', '1');
    if (filters.cat) params.set('cat', String(filters.cat));
    const query = params.toString();
    return query ? `#board?${query}` : '#board';
  }
  if (view === 'feedback' && id != null) return '#feedback/' + encodeURIComponent(id);
  if (view === 'customers') return '#customers';
  if (view === 'sanctions') return '#sanctions';
  if (view === 'ai-reviews') return '#ai-reviews';
  if (view === 'shows') {
    const parts = [filters.kind && filters.kind !== 'asks' ? 'list=' + filters.kind : '', filters.status && filters.status !== 'wait' ? 'status=' + filters.status : ''].filter(Boolean);
    return '#shows' + (parts.length ? '?' + parts.join('&') : '');
  }
  if (view === 'customer' && id != null) return '#customer/' + encodeURIComponent(id);
  if (view === 'persona' && id != null) return '#persona/' + encodeURIComponent(id);
  // 2026-11-17: 없어진 탭으로 가는 주소는 더 만들지 않고 고객 글 거르기로 쓴다.
  if (view === 'journals') return '#board?kind=journal';
  if (view === 'reports') {
    const status = filters.status === 'open' ? PENDING_STATUS : filters.status || '';
    return status ? `#board?kind=report&status=${encodeURIComponent(status)}` : '#board?kind=report';
  }
  if (view === 'issues') return filters.status ? `#issues?status=${encodeURIComponent(filters.status)}` : '#issues';
  if (view === 'overview') return '#overview';
  return '#board';
}

/** 머리줄 탭 표시용: 글·페르소나 화면은 게시판 탭이 눌려 있다. */
/** 탭: 한눈에(#655) · 고객(261116) · 고객 글 · 사용 일지(#596) · 신고 · 고치는 일. 나머지 화면(상세·페르소나)은 고객 글 탭 소속으로 본다. */
export function viewToTab(view) {
  if (view === 'customers' || view === 'customer') return 'customers';
  if (view === 'overview') return 'overview';
  if (view === 'sanctions') return 'sanctions';
  if (view === 'ai-reviews') return 'ai-reviews';
  if (view === 'shows') return 'shows';
  return 'board'; // 고객 글·상세·페르소나와 옛 주소(일지·신고·고치는 일) 전부 고객 글 탭 소속
}

/** 탭 거르기(#570 2). 상태 탭을 고르면 그 상태만(닫음 포함), 고르지 않으면 '닫음'을 뺀 전체. 종류 탭도 같은 식.
 *  #655: 'pending'(처리 대기)은 받음·확인 중을 한 번에 보는 보조 조건이다 — 주소 #board?status=pending. */
export const PENDING_STATUS = 'pending';
export function isPendingStatus(status) {
  return status === 'received' || status === 'reviewing';
}
export function filterRows(rows, {kind = '', status = '', unanswered = false} = {}) {
  let list = Array.isArray(rows) ? rows : [];
  if (kind) list = list.filter(row => row?.kind === kind);
  if (status === PENDING_STATUS) list = list.filter(row => isPendingStatus(row?.status));
  else if (status) list = list.filter(row => row?.status === status);
  else list = list.filter(row => row?.status !== 'closed');
  // #743: '답을 아직 안 단 글' 카드의 조건 — 답글 0이고 닫힌 글은 아니다.
  if (unanswered === true || unanswered === '1') list = list.filter(row => (row?.replyCount || 0) === 0);
  return list;
}

/** 상태 탭 줄(#570 2). 숫자는 종류 탭이 반영된 목록에서 센다. '닫음'은 숫자를 보이지 않는다. */
export function statusTabs(rows, kind = '') {
  const base = Array.isArray(rows) ? rows : [];
  const scoped = kind ? base.filter(row => row?.kind === kind) : base;
  return STATUS_ORDER.map(status => ({
    status,
    label: STATUS_LABEL[status],
    count: status === 'closed' ? null : scoped.filter(row => row?.status === status).length
  }));
}

/** 종류 탭 줄(#570 2). 숫자는 상태 탭이 반영된 목록에서 센다 — 상태를 고르지 않으면 '닫음'을 뺀 기본 화면의 숫자다. */
export function kindTabs(rows, status = '') {
  const base = Array.isArray(rows) ? rows : [];
  const scoped = status ? base.filter(row => row?.status === status) : base.filter(row => row?.status !== 'closed');
  return [
    {kind: '', label: '전체', count: scoped.length},
    ...Object.keys(KIND_LABEL).map(kind => ({kind, label: KIND_LABEL[kind], count: scoped.filter(row => row?.kind === kind).length}))
  ];
}

// ── 고객 글 머리 거르기(2026-11-17) ──
// 고장·불편 탭은 의견 중 bug·inconvenient·other, 요청 탭은 feature만(일지·신고는 어느 쪽에도 들지 않는다).
export const ISSUE_CATEGORIES = ['bug', 'inconvenient', 'other'];
export function inBoardCat(row, cat) {
  if (row?.kind !== 'opinion') return false;
  if (cat === 'request') return row?.category === 'feature';
  // 종류 없이 옛 시절에 남긴 의견(category 비어 있음)도 고장·불편에 둔다 — 어느 탭에서도 사라지지 않게.
  return !row?.category || ISSUE_CATEGORIES.includes(row?.category);
}
// 종류는 오른쪽 위 묶음, 상태는 아래 한 줄. 처음 열 때 상태는 '할 일'(새 글+확인 중)이다.
export const BOARD_KIND_TABS = [
  {key: '', label: '전체'},
  {key: 'opinion', label: '의견'},
  {key: 'journal', label: '일지'},
  {key: 'report', label: '신고'}
];
// 2026-11-17 대표 지적: 종류 '전체'와 상태 '전체'가 겹쳐 숫자가 다르게 보였다 — 상태 칸에서는 '전체'를 없앴다.
// 고른 상태 칩을 다시 누르면 status=all(칸 없는 값)로 풀려 그 종류의 모든 글이 보인다.
export const ALL_STATUS = 'all';
export const BOARD_STATUS_TABS = [
  {key: PENDING_STATUS, label: '할 일'},
  {key: 'fixed', label: '고침'},
  {key: 'closed', label: '닫음'},
  {key: 'more', label: '더 보기 ▾'}
];

/** 한 줄이 상태 칸에 들어가는가 — '더 보기'는 다음에·닫음·이슈 있는 글만. */
export function inBoardStatus(row, key) {
  const status = String(row?.status || '');
  if (key === PENDING_STATUS) return isPendingStatus(status);
  if (key === 'fixed') return status === 'fixed';
  if (key === 'closed') return status === 'closed';
  if (key === 'all') return true;
  if (key === 'more') return status === 'later' || status === 'closed' || Boolean(normalizeIssueNumber(row?.issueNumber));
  return false;
}

/** 고객 글 목록 거르기(#888) — 종류와 갈래(의견 안의 고장·불편/요청)를 함께 거른다. 상태의 기본은 '할 일'. */
export function filterBoardRows(rows, {kind = '', cat = '', status = PENDING_STATUS} = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const scoped = (kind || cat) ? list.filter(row => (kind ? row?.kind === kind : true) && (cat ? inBoardCat(row, cat) : true)) : list;
  return scoped.filter(row => inBoardStatus(row, status || PENDING_STATUS));
}

/** 종류 묶음 숫자 — 지금 상태 칸 안에서 센다. */
export function boardKindTabs(rows, status = PENDING_STATUS) {
  const scoped = filterBoardRows(rows, {status});
  return BOARD_KIND_TABS.map(tab => ({...tab, count: scoped.filter(row => !tab.key || row?.kind === tab.key).length}));
}

/** 상태 한 줄 숫자 — 지금 종류·갈래 안에서 센다. 숫자 0인 칸은 화면에서 숨긴다. */
export function boardStatusTabs(rows, kind = '', cat = '') {
  const list = Array.isArray(rows) ? rows : [];
  const scoped = (kind || cat) ? list.filter(row => (kind ? row?.kind === kind : true) && (cat ? inBoardCat(row, cat) : true)) : list;
  return BOARD_STATUS_TABS.map(tab => ({...tab, count: scoped.filter(row => inBoardStatus(row, tab.key)).length}));
}

// ── '의견' 탭 안의 갈래 칩(#888, 2026-11-18) — 고장·불편·요청을 탭이 아니라 칩으로 구분한다. ──
export const BOARD_CAT_TABS = [
  {key: '', label: '전체'},
  {key: 'issue', label: '고장·불편'},
  {key: 'request', label: '요청'}
];

/** 갈래 칩 줄(#888) — '의견'(opinion) 안에서, 지금 상태 칩이 반영된 목록에서 센다. */
export function boardCatTabs(rows, status = PENDING_STATUS) {
  const scoped = filterBoardRows(rows, {kind: 'opinion', status});
  return BOARD_CAT_TABS.map(tab => ({...tab, count: tab.key ? scoped.filter(row => inBoardCat(row, tab.key)).length : scoped.length}));
}

/** 상단 메뉴의 새 글(received) 수(#888) — '의견' 탭에는 의견 전체의 받은 수, 참고로 고장·불편·요청 각각의 수도 센다. */
export function menuReceivedCounts(rows) {
  const base = Array.isArray(rows) ? rows : [];
  return {
    opinion: base.filter(row => row?.kind === 'opinion' && row?.status === 'received').length,
    issue: base.filter(row => inBoardCat(row, 'issue') && row?.status === 'received').length,
    request: base.filter(row => inBoardCat(row, 'request') && row?.status === 'received').length
  };
}

/** 받침이 있으면 '으로', 없으면 '로'(ㄹ 받침은 '로'). 상태 알림 문구에 쓴다. */
export function josaRo(word) {
  const last = String(word ?? '').slice(-1);
  const code = last.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) {
    const jong = (code - 0xac00) % 28;
    return jong === 0 || jong === 8 ? '로' : '으로';
  }
  return '로';
}

/** 상태를 바꾼 뒤의 한 줄(#564 6). */
export function statusChangeMessage(status) {
  const label = STATUS_LABEL[status] || status;
  return `상태를 '${label}'${josaRo(label)} 바꿨어요`;
}

/** GitHub 이슈 새 글 주소. 제목·본문만 넣고 계정·트리 정보는 넣지 않는다(#564 4). */
export function buildIssueUrl({title, body} = {}) {
  const params = new URLSearchParams();
  params.set('title', String(title ?? ''));
  params.set('body', String(body ?? ''));
  return `https://github.com/${GITHUB_REPO}/issues/new?${params.toString()}`;
}

/**
 * 연결 이슈 번호를 숫자 글자로 맞춘다(#636). 앞의 '#'은 뜻이 아니라 표시일 뿐인데, 예전에는 '#'이 붙은 값
 * (`#584`)을 숫자가 아니라고 버려서 운영센터 '고치는 일' 탭이 비어 보였다. 읽는 쪽은 모두 이 함수를 거친다.
 * 숫자로 볼 수 없으면 빈 문자열을 돌려준다(잘못된 값은 조용히 무시).
 */
export function normalizeIssueNumber(value) {
  const raw = String(value ?? '').trim().replace(/^#/, '').trim();
  return /^\d{1,20}$/.test(raw) ? raw : '';
}

/** 연결 이슈 번호를 GitHub 이슈 링크로(#564 14). 숫자가 아니면 링크를 만들지 않는다. */
export function issueLink(issueNumber) {
  const raw = normalizeIssueNumber(issueNumber);
  if (!raw) return '';
  return `<a class="lt-issue-link" href="https://github.com/${GITHUB_REPO}/issues/${raw}" target="_blank" rel="noopener">#${escapeText(raw)}</a>`;
}

/** 고객 글의 '연결 이슈 번호'에 있는 이슈만 추려 번호 내림차순으로(#570 4). 개발 이슈 전체는 보지 않는다. */
export function linkedIssueNumbers(rows) {
  const numbers = new Set();
  for (const row of Array.isArray(rows) ? rows : []) {
    const raw = normalizeIssueNumber(row?.issueNumber);
    if (raw) numbers.add(Number(raw));
  }
  return [...numbers].sort((a, b) => b - a);
}

/** GitHub open/closed를 '이슈 열림/이슈 닫힘'으로 바꿔 쓴다(대표 요청 2026-11-16 — '고침 완료'는 GitHub 이슈 닫힘이고
 *  고객 글 줄의 '고침'은 운영센터가 고객에게 '고쳤어요' 답한 상태로 다른 것 — 같은 말처럼 보이지 않게 이름을 나눴다). */
export function issueStateLabel(state) {
  return state === 'open' ? '이슈 열림' : state === 'closed' ? '이슈 닫힘' : '';
}

/** 고침 완료 이슈에 연결됐지만 아직 '고침'이 아닌 고객 글에만 [고침으로 바꾸기]를 보여 준다(#570 4). 자동으로 바꾸지 않는다. */
export function needsFixButton(post, issueState) {
  return Boolean(post) && issueState === 'closed' && post.status !== 'fixed';
}

// ── 사용 일지 탭(#596) — 날짜·고객 묶음·오늘 요약·떠남 위험. 순수 계산(node 시험에서 바로 쓴다). ──

/** 만든 시각(UTC ISO)을 한국 시각 날짜로 — journal_date가 비어 있을 때의 보조 기준(#627 회차 운영 기준). */
const seoulDayOf = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Seoul'}).format(d);
};

/** 일지의 날짜(운영 기준 journal_date, 비어 있으면 만든 날짜 — 한국 시각으로 읽는다). */
const journalDayOf = row => String(row?.journalDate || seoulDayOf(row?.createdAt) || String(row?.createdAt || '').slice(0, 10));

/** 일지 날짜 수로 보는 단계: 1일 '시작', 2~4일 '꾸준', 5일 이상 '정착'. */
export function journalStage(dayCount) {
  return dayCount >= 5 ? '정착' : dayCount >= 2 ? '꾸준' : '시작';
}

/** 고객별 줄(#596): 이름·단계·최근 점수·날짜별 점수 흐름·마지막 기록일. 최근 기록일 내림차순. */
export function journalRowsByCustomer(journals) {
  const map = new Map();
  for (const row of Array.isArray(journals) ? journals : []) {
    const key = row?.subjectId || `anon:${row?.id}`;
    if (!map.has(key)) map.set(key, {subjectId: row?.subjectId || '', name: (row?.authorRole === 'ai_customer' ? 'AI 명예회원 ' : '') + (row?.authorName || '고객'), journals: []});
    map.get(key).journals.push(row);
  }
  const rows = [...map.values()].map(entry => {
    const sorted = entry.journals.slice().sort((a, b) => (journalDayOf(b) + String(b.createdAt || '')).localeCompare(journalDayOf(a) + String(a.createdAt || '')));
    const byDay = new Map();
    for (const row of sorted) if (!byDay.has(journalDayOf(row))) byDay.set(journalDayOf(row), row);
    const days = [...byDay.keys()].sort();
    const lastScore = days.length ? (byDay.get(days[days.length - 1])?.score ?? null) : null;
    const prevScore = days.length >= 2 ? (byDay.get(days[days.length - 2])?.score ?? null) : null;
    return {
      subjectId: entry.subjectId,
      name: entry.name,
      journals: sorted,
      dayCount: days.length,
      stage: journalStage(days.length),
      latestScore: lastScore,
      lastDay: days.length ? days[days.length - 1] : '',
      flow: days.map(day => ({day, score: byDay.get(day)?.score ?? null})),
      atRisk: lastScore != null && prevScore != null && lastScore <= 2 && prevScore <= 2
    };
  });
  return rows.sort((a, b) => String(b.lastDay).localeCompare(String(a.lastDay)));
}

/** 오늘 요약(#596): 활동 고객 수·오늘 일지 수·평균 다시 올 점수·떠남 위험(이틀 연속 2 이하) 수. */
export function journalsSummary(journals, day) {
  const today = Array.isArray(journals) ? journals.filter(row => journalDayOf(row) === day) : [];
  const subjects = new Set(today.map(row => row?.subjectId).filter(Boolean));
  const scores = today.map(row => row?.score).filter(score => score != null);
  const rows = journalRowsByCustomer(journals);
  return {
    activeCustomers: subjects.size,
    journalCount: today.length,
    avgScore: scores.length ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length * 10) / 10 : null,
    atRisk: rows.filter(row => row.atRisk).length
  };
}

// ── 사용 일지 탭(#888) — 상태 칩 없이 전체 최신 순. 줄은 고객·날짜·다시 올 점수·제목. 거르기는 고객별 하나. ──

// 일지 글쓴이 종류(#1917 46, 대표 결정 12-03). 기능은 종류로 막지 않고, 운영센터 목록에서만 구분해 보여 준다.
export const JOURNAL_AUTHOR_KIND_LABEL = Object.freeze({member: '일반 회원', tester: '시험 계정', ai_customer: 'AI 고객', admin: '관리자'});
export function journalAuthorKind(role) {
  return role === 'tester' || role === 'ai_customer' || role === 'admin' ? role : 'member';
}

/** 일지 목록 줄(#888). 운영 날짜·만든 시각 기준으로 정렬한다(#2179 — sort: 'new'=최신 순(기본), 'old'=오래된 순). 안 읽은 것(상태 received)은 '새 글'로 알린다. */
export function journalListRows(journals, { sort = 'new' } = {}) {
  const dir = sort === 'old' ? -1 : 1;
  const list = (Array.isArray(journals) ? journals : []).slice()
    .sort((a, b) => dir * (journalDayOf(b) + String(b?.createdAt || '')).localeCompare(journalDayOf(a) + String(a?.createdAt || '')));
  return list.map(row => {
    const authorKind = journalAuthorKind(row?.authorRole);
    return {
      id: row?.id ?? '',
      subjectId: String(row?.subjectId ?? ''),
      customer: (row?.authorRole === 'ai_customer' ? 'AI 명예회원 ' : '') + (row?.authorName || '고객'),
      day: journalDayOf(row),
      score: row?.score ?? null,
      title: String(row?.displayTitle || '(제목 없음)'),
      unread: row?.status === 'received',
      authorKind,
      authorKindLabel: JOURNAL_AUTHOR_KIND_LABEL[authorKind]
    };
  });
}

/** 고객 글 목록 정렬(#2179) — 만든 시각 기준 'new'=최신 순(기본), 'old'=오래된 순. 원래 배열은 바꾸지 않는다. */
export function sortRowsByCreated(rows, sort = 'new') {
  const dir = sort === 'old' ? -1 : 1;
  return (Array.isArray(rows) ? rows : []).slice()
    .sort((a, b) => dir * String(b?.createdAt || '').localeCompare(String(a?.createdAt || '')));
}

/** 일지 탭의 거르기 고객 목록(#888) — 일지를 남긴 고객(이름 가나다 순, 같은 고객은 하나). */
export function journalCustomerOptions(rows) {
  const seen = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row?.subjectId || seen.has(row.subjectId)) continue;
    seen.set(row.subjectId, row.customer);
  }
  return [...seen.entries()]
    .sort((a, b) => String(a[1]).localeCompare(String(b[1]), 'ko'))
    .map(([subjectId, name]) => ({subjectId, name}));
}

// ── '한눈에' 탭(#655) — 이미 있는 API의 응답만 모아 처리할 일을 숫자로 낸다(1차). ──

/**
 * '한눈에' 맨 위 전체 숫자 카드(#655 2차). 서버 `/api/admin/stats` 응답({ok, payload:{ok, stats}})만 받는다.
 * 값이 하나라도 이상하면 그 카드만 '불러오지 못했어요'로 두고 나머지는 그린다(숫자를 지어내지 않는다).
 * '실제 사용자'(real)·'AI 명예회원'(aiTester)·'시험 계정'(tester)을 카드마다 나눠 보여 준다.
 * 셋은 겹치지 않고 전체 = 셋의 합이다(#671). 시험 계정은 이 화면(운영센터)에서만 보이고 남에게 보이는
 * 공개 화면에는 표시하지 않는다.
 */
export function statsCards(response) {
  const stats = response?.ok && response.payload?.ok ? response.payload.stats : null;
  if (!stats || typeof stats !== 'object') return {error: true, cards: []};
  // 2026-11-17: 한눈에 숫자는 계정·트리·순간·공개 트리 네 장만(새 계정·새 순간·둘러보기 소개는 접어 둔다).
  const cells = [
    ['accounts', '계정', stats.accounts],
    ['trees', '트리', stats.trees],
    ['moments', '순간', stats.moments],
    ['public-trees', '공개 트리', stats.trees?.public]
  ];
  const num = (value) => (Number.isSafeInteger(value) && value >= 0 ? value : null);
  // #743: 트리 계열 카드는 펼침 내역에 제목 목록(최대 20)을 받는다. 없으면 내역은 갈래 수만 — 지어내지 않는다.
  const TREE_KEYS = new Set(['trees', 'public-trees', 'featured-trees']);
  const titleList = (value) => Array.isArray(value) ? value.map((item) => String(item ?? '').trim()).filter(Boolean).slice(0, 20) : null;
  const cards = cells.map(([key, label, value]) => {
    const real = num(value?.real);
    const aiTester = num(value?.aiTester);
    const tester = num(value?.tester);
    return real === null || aiTester === null || tester === null
      ? {key, label, error: true}
      : {key, label, total: real + aiTester + tester, real, aiTester, tester, ...(TREE_KEYS.has(key) ? {titles: titleList(value?.titles)} : {})};
  });
  return {error: cards.every(card => card.error), cards, usage: usageCards(stats, num)};
}

/** #2407 사용량 카드 — 계정 구분 없이 전체 건수만. 유튜브 임계는 호출부가 돌려준 상한(cap)으로만 잰다. */
function usageCards(stats, num) {
  const usage = stats?.usage;
  const activeToday = num(usage?.activeToday);
  const requested = num(usage?.withdrawals?.requested);
  const completed = num(usage?.withdrawals?.completed);
  const youtube = usage?.youtube && typeof usage.youtube === 'object' ? usage.youtube : null;
  const totalUnits = youtube ? num(youtube.totalUnits) : null;
  const cap = youtube ? num(youtube.cap) : null;
  const percent = totalUnits !== null && cap !== null && cap > 0 ? Math.floor((totalUnits / cap) * 100) : null;
  // #2407 3단계: 응답에 이미 있는 종류별 호출·캐시 적중을 화면에도 싣는다(없으면 넣지 않는다).
  const kindCalls = (kind) => num(youtube?.kinds?.[kind]?.calls);
  const videosCalls = kindCalls('videos');
  const playlistCalls = kindCalls('playlistItems');
  const commentsCalls = kindCalls('commentThreads');
  const cacheHits = num(youtube?.kinds?.videos?.cacheHits);
  const kinds = videosCalls !== null && playlistCalls !== null && commentsCalls !== null && cacheHits !== null
    ? { videosCalls, playlistCalls, commentsCalls, cacheHits }
    : null;
  return {
    activeToday: activeToday === null ? {error: true} : {value: activeToday},
    activeWindow: num(usage?.activeWindow),
    withdrawals: requested === null || completed === null ? {error: true} : {requested, completed},
    youtube: !youtube || totalUnits === null || cap === null
      ? {error: true}
      : {totalUnits, cap, percent, blocked: youtube.blocked === true, ...(kinds ? {kinds} : {})}
  };
}

/** #2407 1단계: /api/admin/usage 응답 카드 모델 — 숫자만 읽고 지어내지 않는다.
 *  오늘 횟수가 null이면 {value: null, reason}으로 두고, 응답 자체가 없으면 {error: true}로 둔다. */
export function endpointUsageCards(response) {
  const num = (value) => (Number.isSafeInteger(value) && value >= 0 ? value : null);
  const usage = response?.ok && response.payload?.ok ? response.payload.usage : null;
  const counted = (item) => {
    if (!item || typeof item !== 'object') return {error: true};
    if (item.today === null) return {value: null, reason: typeof item.reason === 'string' && item.reason ? item.reason : 'unavailable'};
    const value = num(item.today);
    return value === null ? {error: true} : {value};
  };
  const auto = counted(usage?.ai?.autoModeration);
  const searchesCounted = counted(usage?.searches);
  const searchesEmpty = num(usage?.searches?.emptyToday);
  return {
    membersTotal: num(usage?.members?.total),
    membersToday: num(usage?.members?.today),
    autoModeration: auto.error ? {error: true} : {...auto, limit: num(usage?.ai?.autoModeration?.limit)},
    assist: counted(usage?.ai?.assist),
    // #2407 3단계: 결과 없음 오늘 횟수가 함께 오면 비율 계산용으로 싣는다(없으면 넣지 않는다).
    searches: !searchesCounted.error && searchesEmpty !== null ? {...searchesCounted, emptyToday: searchesEmpty} : searchesCounted
  };
}

/** #2407 2단계: 날짜별 사용량 표 모델 — 없는 칸은 0으로 두고, 응답이 없으면 {error: true}. */
/** #2407 3단계: 묶음(사람·AI·YouTube·검색·가져오기·보기) 순서로 줄을 나눈다. */
export const USAGE_DAILY_GROUPS = Object.freeze([
  ['people', Object.freeze(['visitors', 'member_signup', 'withdrawal_requested', 'withdrawal_completed'])],
  ['ai', Object.freeze(['ai_assist', 'ai_assist_failed', 'ai_assist_unavailable', 'scout_ok', 'scout_partial', 'scout_unavailable', 'scout_timeout', 'scout_failed', 'translate', 'translate_ok', 'translate_cached', 'translate_limited', 'translate_unavailable', 'translate_failed', 'ai_moderation', 'ai_moderation_unavailable', 'ai_moderation_limit'])],
  ['youtube', Object.freeze(['youtube_units', 'youtube_units_videos', 'youtube_units_playlist', 'youtube_units_comments', 'youtube_cache_hits', 'youtube_quota', 'youtube_failed'])],
  ['search', Object.freeze(['explore_search', 'explore_search_empty'])],
  ['import', Object.freeze(['playlist_import', 'playlist_import_failed'])],
  ['views', Object.freeze(['view_tree', 'view_board', 'view_book', 'view_map', 'view_shelf', 'view_explore', 'moment_add', 'share_create', 'visibility_public'])]
]);
export const USAGE_DAILY_METRICS = USAGE_DAILY_GROUPS.flatMap(([, metrics]) => metrics);

export function dailyUsageTable(response) {
  const usage = response?.ok && response.payload?.ok ? response.payload.usage : null;
  const daily = usage?.daily;
  if (!daily || typeof daily !== 'object' || !daily.byMetric || typeof daily.byMetric !== 'object') return {error: true};
  const num = (value) => (Number.isSafeInteger(value) && value >= 0 ? value : 0);
  const capOf = (value) => (Number.isSafeInteger(value) && value > 0 ? value : null);
  // #2407 3단계: 경고 기준 상한은 서버가 준 값만 쓴다(resolve: daily.youtubeCap, 없으면 유튜브 칸의 cap).
  const youtubeCap = capOf(daily.youtubeCap) ?? capOf(usage.youtube?.cap);
  const firstSeries = USAGE_DAILY_METRICS.map(metric => daily.byMetric[metric]).find(series => Array.isArray(series) && series.length);
  const columns = firstSeries ? firstSeries.map(entry => String(entry.day || '')) : [];
  if (!columns.length) return {error: true};
  const bundleOf = new Map(USAGE_DAILY_GROUPS.flatMap(([bundle, metrics]) => metrics.map(metric => [metric, bundle])));
  const rows = USAGE_DAILY_METRICS.map(metric => {
    const series = Array.isArray(daily.byMetric[metric]) ? daily.byMetric[metric] : null;
    // 서버가 빈 배열로 보낸 묶음(사람 일별 파생 실패 등)은 0으로 지어내지 않고 모른다(null)로 둔다.
    const unknown = series !== null && series.length === 0;
    const byDay = new Map((series ?? []).map(entry => [String(entry.day || ''), num(entry.count)]));
    const values = unknown ? columns.map(() => null) : columns.map(day => byDay.get(day) ?? 0);
    // #2407 3단계: YouTube 하루 단위가 상한의 절반을 넘으면 그 칸만 경고한다.
    const warnings = values.map(value => metric === 'youtube_units' && youtubeCap !== null && value !== null && value * 2 > youtubeCap);
    return {metric, bundle: bundleOf.get(metric) ?? 'views', values, warnings};
  });
  return {error: false, columns, rows, youtubeCap};
}



/** '오늘 할 일'(#655): 답이 없는 글(답글 0) 중 오래된 순 5개. 닫은 글은 처리가 끝난 것이므로 세지 않는다.
 *  사용 일지는 고객의 하루 기록이라 처리할 일이 아니고(#888), 답글도 달 수 없으니(#843) 늘 제외한다.
 *  연결 이슈 번호는 '#584' 같은 표시도 숫자로 맞춰 돌려준다(#636). */
export function overviewTodos(posts, limit = 5) {
  if (!Array.isArray(posts)) return [];
  return posts
    .filter(row => row?.kind !== 'journal' && (row?.replyCount || 0) === 0 && row?.status !== 'closed')
    .slice()
    .sort((a, b) => String(a?.createdAt || '').localeCompare(String(b?.createdAt || '')))
    .slice(0, limit)
    .map(row => ({id: row?.id, title: row?.displayTitle || '(제목 없음)', createdAt: row?.createdAt, issueNumber: normalizeIssueNumber(row?.issueNumber)}));
}

/**
 * '한눈에' 카드 모델(#655). 각 탭이 이미 부르는 응답({ok, payload})만 받아 숫자를 낸다.
 * 하나가 실패하면 그 카드만 {error:true}를 내고 나머지는 그대로 계산한다(화면은 카드마다 따로 그린다).
 * issues는 {ok, states} — states는 연결 이슈 번호 → 'open'/'closed'(GitHub 공개 읽기 결과).
 */
export function overviewModel({feedback, journals, reports, issues, sanctions} = {}) {
  const posts = feedback?.ok && Array.isArray(feedback.payload?.feedback) ? feedback.payload.feedback : null;
  const journalRows = journals?.ok && Array.isArray(journals.payload?.journals) ? journalRowsByCustomer(journals.payload.journals) : null;
  const reportRows = reports?.ok && Array.isArray(reports.payload?.reports) ? reports.payload.reports : null;
  // #888: '할 일'·'답 안 단 글' 숫자는 의견만 — 일지는 고객의 하루 기록이라 처리할 일이 아니고(#843),
  // 답글을 달 수 없어 답 안 단 글로 남는 일도 없다.
  const opinionPosts = posts ? posts.filter(row => row?.kind !== 'journal') : null;
  const feedbackCard = posts ? {
    pending: opinionPosts.filter(row => isPendingStatus(row?.status)).length,
    fixed: posts.filter(row => row?.status === 'fixed').length,
    total: posts.length,
    unanswered: opinionPosts.filter(row => (row?.replyCount || 0) === 0 && row?.status !== 'closed').length
  } : {error: true};
  const reportCard = reportRows
    ? {pending: reportRows.filter(row => row?.status === 'open').length, total: reportRows.length}
    : {error: true};
  const issueCard = posts && issues?.ok && issues.states instanceof Map ? (() => {
    let open = 0, closed = 0;
    for (const number of linkedIssueNumbers(posts)) {
      const state = issues.states.get(number);
      if (state === 'open') open += 1;
      else if (state === 'closed') closed += 1;
    }
    return {open, closed};
  })() : {error: true};
  const journalCard = journalRows
    ? {
        total: journalRows.length,
        rows: journalRows.slice(0, 6).map(row => ({name: row.name, subjectId: row.subjectId, lastDay: row.lastDay, latestScore: row.latestScore}))
      }
    : {error: true};
  // #2351 3단계(대표 결정 12-10): 기다리는 이의 신청도 처리할 일 숫자에 더한다(외부 알림은 없다).
  const appealRows = sanctions?.ok && Array.isArray(sanctions.payload?.sanctions?.appeals) ? sanctions.payload.sanctions.appeals : null;
  const appealCard = appealRows ? {pending: appealRows.filter(row => row?.status === 'open').length} : {error: true};
  return {feedbackCard, reportCard, issueCard, journalCard, appealCard, todos: overviewTodos(posts)};
}

// ---- 운영센터 고객 정보(261116 대표 결정: 운영진은 고객 정보를 다 본다) ----
// 이메일·표시 이름은 전문으로 보여 주고, subject 원문은 화면 글자에 내지 않는다(서버가 가린 id만 내려 준다).
// 고객 기록은 읽기만 한다 — 고치거나 지우는 동작은 이 화면에 두지 않는다.

/** 고객 탭 요약 카드 4장 — 이미 있는 /api/admin/stats 응답의 계정 숫자를 나눠 보여 준다(새로 세지 않는다). */
export function customerSummaryCards(statsResponse) {
  const stats = statsResponse?.ok && statsResponse.payload?.ok ? statsResponse.payload.stats : null;
  const accounts = stats && typeof stats.accounts === 'object' ? stats.accounts : null;
  if (!accounts) return {error: true, cards: []};
  const num = (value) => (Number.isSafeInteger(value) && value >= 0 ? value : null);
  const newTotal = (accounts.new && ['real', 'aiTester', 'tester'].every(key => num(accounts.new[key]) !== null))
    ? num(accounts.new.real) + num(accounts.new.aiTester) + num(accounts.new.tester)
    : null;
  const cards = [
    {key: 'total', label: '전체 고객', value: num(accounts.total), detail: newTotal === null ? '' : `7일 새 ${newTotal}`},
    {key: 'real', label: '실제 고객', value: num(accounts.real), detail: accounts.new && num(accounts.new.real) !== null ? `7일 새 ${num(accounts.new.real)}` : ''},
    {key: 'ai', label: 'AI 명예회원', value: num(accounts.aiTester), detail: ''},
    {key: 'tester', label: '시험 계정', value: num(accounts.tester), detail: ''}
  ];
  return {error: cards.some(card => card.value === null), cards};
}

/** 고객 목록 줄과 메일 연결 경고를 정리한다. */
export function customerRows(response) {
  if (!response?.ok || !Array.isArray(response.payload?.customers)) return {error: true, rows: []};
  const rows = response.payload.customers.map(row => ({
    subjectId: String(row?.subjectId ?? ''), // 자세히 판 이동용
    subjectMasked: String(row?.subjectMasked ?? ''),
    email: maskAccountEmail(row?.email),
    hasEmail: row?.hasEmail ?? Boolean(row?.email?.trim?.()),
    handle: String(row?.handle ?? ''),
    displayName: String(row?.displayName ?? ''),
    role: String(row?.role ?? ''),
    roleLabel: String(row?.roleLabel ?? '실제 고객'),
    joinedAt: row?.joinedAt ?? null,
    firstSeenAt: row?.firstSeenAt ?? row?.joinedAt ?? null,
    lastSeenAt: row?.lastSeenAt ?? row?.lastLoginAt ?? null,
    lastLoginAt: row?.lastLoginAt ?? null,
    lastActivityAt: row?.lastActivityAt ?? null,
    treeCount: Number(row?.treeCount) || 0,
    momentCount: Number(row?.momentCount) || 0,
    rejoinRepeat: row?.rejoinRepeat === true,
    tier: tierNameOf(row?.tier)
  }));
  const missing = rows.filter(row => !row.hasEmail).length;
  return {error: false, rows, emailWarning: missing ? '메일 연결이 안 된 계정 ' + missing + '개' : ''};
}

/** 고객 자세히 판 모델. 트리별 순간 목록(공개·비공개 모두)·올린 사진·의견·일지 본문을 전부 담는다. */
export function customerDetailModel(response) {
  const raw = response?.ok && response.payload?.ok ? response.payload.customer : null;
  if (!raw) return {error: true};
  return {
    error: false,
    subjectMasked: String(raw.subjectMasked ?? ''),
    email: maskAccountEmail(raw.email),
    hasEmail: raw.hasEmail ?? Boolean(raw.email?.trim?.()),
    handle: String(raw.handle ?? ''),
    firstSeenAt: raw.firstSeenAt ?? raw.joinedAt ?? null,
    lastSeenAt: raw.lastSeenAt ?? raw.lastLoginAt ?? null,
    displayName: String(raw.displayName ?? ''),
    roleLabel: String(raw.roleLabel ?? '실제 고객'),
    joinedAt: raw.joinedAt ?? null,
    lastLoginAt: raw.lastLoginAt ?? null,
    lastActivityAt: raw.lastActivityAt ?? null,
    ageVerifiedAt: raw.ageVerifiedAt ?? null,
    rejoinRepeat: raw.rejoinRepeat === true,
    role: String(raw.role ?? ''),
    tier: tierNameOf(raw.tier),
    // #2592: 등급 출처(padiem|lovetree|role) — 등급 카드가 작게 붙인다.
    tierSource: String(raw.tierSource ?? ''),
    tierSince: raw.tierSince ?? null,
    tierByMasked: String(raw.tierByMasked ?? ''),
    tierHistory: (Array.isArray(raw.tierHistory) ? raw.tierHistory : []).map(entry => ({
      action: entry?.action === 'revoke' ? 'revoke' : 'assign',
      fromTier: tierNameOf(entry?.fromTier),
      toTier: tierNameOf(entry?.toTier),
      at: entry?.at ?? null,
      byMasked: String(entry?.byMasked ?? ''),
      reason: String(entry?.reason ?? '')
    })),
    trees: (Array.isArray(raw.trees) ? raw.trees : []).map(tree => ({
      id: String(tree?.id ?? ''),
      title: String(tree?.title ?? ''),
      visibility: ['나만', '링크 공유', '둘러보기 소개'].includes(tree?.visibility) ? tree.visibility : '나만',
      moments: (Array.isArray(tree?.moments) ? tree.moments : []).map(moment => ({
        id: String(moment?.id ?? ''),
        title: String(moment?.title ?? ''),
        date: String(moment?.date ?? ''),
        emotion: String(moment?.emotion ?? ''),
        keywords: Array.isArray(moment?.keywords) ? moment.keywords.map(k => String(k)) : [],
        url: String(moment?.url ?? ''),
        note: String(moment?.note ?? ''),
        uploaded: moment?.uploaded === true
      }))
    })),
    media: (Array.isArray(raw.media) ? raw.media : []).map(item => ({
      name: String(item?.name ?? ''),
      mime: String(item?.mime ?? ''),
      size: Number(item?.size) || 0,
      createdAt: item?.createdAt ?? null,
      path: String(item?.path ?? '')
    })),
    feedback: (Array.isArray(raw.feedback) ? raw.feedback : []).map(row => ({
      id: row?.id,
      kind: row?.kind === 'journal' ? 'journal' : 'opinion',
      displayTitle: String(row?.displayTitle ?? ''),
      body: String(row?.body ?? ''),
      status: String(row?.status ?? ''),
      score: row?.score ?? null,
      journalDate: row?.journalDate ?? null,
      createdAt: row?.createdAt ?? null,
      replyCount: Number(row?.replyCount) || 0
    }))
  };
}

// #2528 운영센터 '등급 정하기'. 등급은 Free·Plus·Pro·Max이고, 역할(관리자·AI 명예회원·시험 계정)이 있는
// 계정은 역할만으로 이미 등급이 정해져 있다. 옛 beta 값은 Max로 읽는다.
export const TIER_ROLES = Object.freeze(['admin', 'ai_customer', 'tester']);
export const TIER_NAMES = Object.freeze(['free', 'plus', 'pro', 'max']);
export const TIER_LABEL = Object.freeze({free: 'Free', plus: 'Plus', pro: 'Pro', max: 'Max'});
export const TIER_REASON_MAX = 200;

/** 서버가 준 등급 이름을 화면 이름으로. 모르는 값·옛 beta 값은 각각 free·max로 닫는다. */
export function tierNameOf(value) {
  if (value === 'beta') return 'max';
  return TIER_NAMES.includes(value) ? value : 'free';
}

/** 고객 자세히 판의 '등급 정하기' 카드 모양. 판정은 서버 한 곳이 하고, 화면은 서버가 준 값만 보여 준다. */
export function tierCardModel(customer) {
  const c = customer || {};
  const byRole = TIER_ROLES.includes(c.role);
  const tier = tierNameOf(c.tier);
  const roleText = c.role === 'admin' ? '관리자 역할이라 모든 한도가 없어요' : '역할로 Max예요 — 모든 한도가 없어요';
  // #2592: 등급 출처를 작게 붙인다. 역할로 정해진 등급은 출처를 붙이지 않는다.
  const sourceText = byRole ? '' : (c.tierSource === 'padiem' ? 'PADIEM' : '러브트리 기록');
  return {
    tier,
    byRole,
    canSet: !byRole,
    sourceText,
    stateText: byRole ? roleText : (tier === 'max' ? 'Max 등급 — 모든 한도가 없어요' : tier === 'free' ? 'Free 등급 — 일반 회원 한도를 받아요' : `${TIER_LABEL[tier]} 등급이에요`),
    choices: TIER_NAMES.map((value) => ({value, label: TIER_LABEL[value], selected: value === tier})),
    since: !byRole && tier !== 'free' ? c.tierSince ?? null : null,
    byMasked: !byRole && tier !== 'free' ? c.tierByMasked || '' : '',
    history: (Array.isArray(c.tierHistory) ? c.tierHistory : []).map(entry => ({
      label: `${TIER_LABEL[tierNameOf(entry?.fromTier)]} → ${TIER_LABEL[tierNameOf(entry?.toTier)]}`,
      at: entry?.at ?? null,
      byMasked: String(entry?.byMasked ?? ''),
      reason: String(entry?.reason ?? '')
    }))
  };
}

/** 등급 정하기 단추를 누른 뒤 서버 답을 사람 말로. 실패 이유는 서버 문구를 그대로 쓴다. */
export function tierResultText(res, tier) {
  const label = TIER_LABEL[tierNameOf(tier)];
  if (res?.ok && res.payload?.ok) {
    if (res.payload.changed === false) return `이미 ${label} 등급이에요`;
    return `${label} 등급으로 정했어요`;
  }
  return String(res?.payload?.error?.message || '등급을 정하지 못했어요');
}

const FLOW_SURFACES = [['v41', '4.1'], ['v5', '5'], ['v51', '5.1']];
const FLOW_STEPS = [['open', '열기'], ['play_done', '놀이 끝냄'], ['signup', '가입'], ['return_7d', '7일 뒤 다시 옴']];

function flowRatio(openCount, next) {
  if (!(Number(openCount) >= 20)) return '';
  return `${Math.round((Number(next) / Number(openCount)) * 100)}%`;
}

/** #3135 운영센터 한눈에 — 최근 30일 흐름. 비율은 열기에 견주고, 열기가 20 미만이면 숨긴다. */
export function shareFlowSection(res) {
  if (!res?.ok || !res.payload?.flow) {
    return '<section class="lt-ov-section" data-share-flow><h2 class="lt-ov-heading">공유로 온 흐름</h2><p class="lt-empty">불러오지 못했어요</p></section>';
  }
  const flow = res.payload.flow;
  const bySurface = new Map((flow.surfaces || []).map((row) => [row.surface, row.steps || {}]));
  const lines = FLOW_SURFACES.map(([surface, label]) => {
    const steps = bySurface.get(surface) || {};
    const openCount = Number(steps.open) || 0;
    const parts = FLOW_STEPS.map(([step, name]) => {
      const count = Number(steps[step]) || 0;
      const ratio = step === 'open' ? '' : flowRatio(openCount, count);
      return `${escapeText(name)} <b>${escapeText(count)}</b>${ratio ? ` <small>${escapeText(ratio)}</small>` : ''}`;
    });
    return `<p>${escapeText(label)} · ${parts.join(' · ')}</p>`;
  }).join('');
  const top = Array.isArray(flow.top) ? flow.top : [];
  const topHtml = top.length
    ? `<ol>${top.map((row) => `<li>${escapeText(String(row?.title || '').trim() || '이름 없음')} <b>${escapeText(Number(row?.count) || 0)}</b></li>`).join('')}</ol>`
    : '<p>0</p>';
  return `<section class="lt-ov-section" data-share-flow><h2 class="lt-ov-heading">공유로 온 흐름</h2><p class="lt-sub">최근 30일. 열기에 견준 비율. 열기가 20보다 작으면 비율은 보이지 않습니다. 브라우저 저장을 삭제하거나 브라우저를 바꾸면 다시 세고, 일부러 보내면 숫자가 커질 수 있어 정확한 사람 수가 아니라 흐름을 보는 숫자입니다.</p>${lines}<h3>많이 데려온 공유</h3>${topHtml}</section>`;
}

/** 열람 기록 줄 — 누가(관리자, 가린 id)·언제·어느 고객(이메일·이름). */
export function customerViewRows(response) {
  if (!response?.ok || !Array.isArray(response.payload?.views)) return {error: true, rows: []};
  return {
    error: false,
    rows: response.payload.views.map(row => ({
      id: String(row?.id ?? ''),
      adminMasked: String(row?.adminMasked ?? ''),
      customerEmail: maskAccountEmail(row?.customerEmail),
      customerName: String(row?.customerName ?? ''),
      viewedAt: row?.viewedAt ?? null
    }))
  };
}
