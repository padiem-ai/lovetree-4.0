import './styles.css';
import './admin.css';
import {
  applyThemeAttribute, nextTheme, readTheme, themeButtonAriaLabel, themeButtonLabel, themePressed, writeTheme
} from '../public/v41/header-state.mjs';
import { t } from '../public/v41/i18n/index.mjs';
import {
  GITHUB_REPO, KIND_LABEL, STATUS_LABEL, STATUS_ORDER, PERSONA_FIELDS, PENDING_STATUS,
  escapeText, richParagraph, formatTime, parseHash, viewHash, viewToTab, tabClickFilters,
  filterRows, boardKindTabs, boardStatusTabs, boardCatTabs, filterBoardRows, ALL_STATUS, MENU_TABS,
  linkedIssueNumbers, normalizeIssueNumber, issueStateLabel, needsFixButton,
  statusChangeMessage, buildIssueUrl, issueLink, journalListRows, journalCustomerOptions, menuReceivedCounts,
  isPendingStatus, overviewModel, statsCards, endpointUsageCards, dailyUsageTable, sortRowsByCreated, shareFlowSection,
  customerSummaryCards, customerRows, customerDetailModel, customerViewRows, tierCardModel, tierResultText, TIER_LABEL, TIER_REASON_MAX
} from './admin-view.js';
import { memberSanctionBarHtml, sanctionHistoryLine, sanctionsPageHtml, sanctionsPageModel } from './admin-sanctions.js';
import { profileTextBarHtml, runProfileTextAct } from './admin-profile-text.js';
import { POST_REPORT_KINDS, postReportBody, postReportLabels, runShowAct, showsPageHtml, showsPageModel, showsPath, toggleSeatPreview } from './admin-shows.js';
import { aiReviewsPageHtml, aiReviewsPageModel, AI_REVIEW_PAGE_SIZE } from './admin-ai-reviews.js';

/**
 * 러브트리 관리자 — 고객 의견·사용 일지 게시판 (#540 2차, #564 해시 라우팅, #570 탭).
 *
 * - 주소가 곧 화면: #board · #board?status=..&kind=.. · #feedback/<id> · #persona/<id> · #reports · #issues.
 *   뒤로 가기·새로 고침·링크 공유가 화면 상태를 그대로 따른다(#564 2). 탭 거르기도 주소에 남긴다(#570 2).
 * - 고객 글: 목록(제목·글쓴이·날짜·종류·상태·답글 수) → 상세(본문 + 답글 스레드).
 * - 탭: 상태(새 글·확인 중·고침·다음에·닫음)와 종류(전체·의견·일지)에 숫자를 붙인다(#570 2).
 *   기본은 '닫음 뺀 전체' — 어느 상태 탭도 안 고른 상태다(#564 10).
 * - 답글: 고객에게 보이는 답변 / 내부 메모.
 * - 글쓴이(AI 고객)를 누르면 페르소나 소개 + 그 고객 글 목록.
 * - '고치는 일' 탭: 고객 글의 '연결 이슈 번호'에 있는 GitHub 이슈만(#570 4). 공개 저장소 읽기만(토큰 없이).
 */

let route = parseHash(globalThis.location?.hash);

// 상단 메뉴(#888, 2026-11-18): 고장·불편·요청을 '의견' 탭 하나로 모으고 그 안의 칩으로 구분한다.
// 사용 일지·신고는 탭으로 둔다. 상세·페르소나는 원래 글의 탭이 눌린다.
let feedbackCache = [];
let detailKind = 'opinion'; // 상세·페르소나 화면에서 눌릴 탭(원래 글의 종류).
let journalFilterSubject = ''; // 사용 일지 탭의 거르기(#888) — 고객별 하나. 기본은 전체.
let journalSort = 'new'; // 사용 일지 탭의 정렬(#2179) — 'new'=최신 순, 'old'=오래된 순.
let boardSort = 'new'; // 의견·신고 탭의 정렬(#2179) — 만든 시각 기준.
// #2351 묶음 A: 'AI 확인 대기'는 한 번 읽은 목록을 화면에서만 거르고 페이지를 나눈다(다시 읽지 않음).
let aiReviewCache = { error: true, items: [] };
let aiReviewFilter = '';
let aiReviewPage = 1;
let replyKind = 'internal'; // 상세 화면에서만 쓰는 답글 종류(#564 8). 기본은 내부 메모.

// #1917 46: 실패한 쓰기는 조용히 넘기지 않는다. 쉬운 말로 알리고, 쓴 내용은 그대로 두어 다시 누를 수 있게 한다.
function failureLine(res, lead) {
  if (!res.status) return lead + '. 인터넷 연결을 확인한 뒤 다시 눌러 주세요. 쓴 내용은 그대로 있어요.';
  if (res.status === 401 || res.status === 403) return lead + '. 관리자 계정으로 다시 로그인한 뒤 시도해 주세요.';
  const detail = res.payload?.error?.message;
  return lead + (detail ? ' (' + detail + ')' : '') + '. 쓴 내용은 그대로 있어요. 다시 눌러 주세요.';
}

async function read(path, init = {}) {
  try {
    const response = await fetch(path, {credentials: 'same-origin', headers: {accept: 'application/json', ...(init.body ? {'content-type': 'application/json'} : {})}, ...init});
    const payload = await response.json().catch(() => null);
    return {ok: response.ok, status: response.status, payload};
  } catch {
    return {ok: false, status: 0, payload: null};
  }
}

// #1917 46: 목록은 한 쪽(100건)만 받으면 그 밖의 글·일지가 목록·숫자에서 빠진다. 다음 쪽 자리(nextCursor)가 없을 때까지 이어서 받는다(상한을 두지 않는다).
async function readAllPages(path, key) {
  const all = [];
  let before = '';
  for (;;) {
    const res = await read(path + (before ? '?before=' + encodeURIComponent(before) : ''));
    if (!res.ok || !Array.isArray(res.payload?.[key])) return res;
    all.push(...res.payload[key]);
    const next = res.payload.nextCursor;
    if (!next || next === before) break;
    before = next;
  }
  return {ok: true, status: 200, payload: {[key]: all}};
}

// 고객 글 읽기 한 길 — 읽을 때마다 상단 메뉴의 새 글 수를 갱신한다.
async function loadFeedback() {
  const res = await readAllPages('/api/admin/feedback', 'feedback');
  if (res.ok) {
    feedbackCache = res.payload.feedback;
    head();
  }
  return res;
}

// 사용 일지 목록(개요 카드) — 글 목록과 같은 방식으로 끝까지 이어서 받는다(#1917 46).
function loadJournals() {
  return readAllPages('/api/admin/journals', 'journals');
}

const host = document.getElementById('main');
// 머리줄은 .wrap 밖 body의 곧은 자식(#admin-header)에 그린다 — 본 화면 셸처럼 화면 양 끝까지 퍼지고(261116 대표 지적),
// 내용(.wrap)은 가운데 폭을 유지한다. head()는 머리줄을 그리고 빈 문자열을 돌려 기존 host.innerHTML = `${head()}…` 자리에 내용만 남긴다.
const headerHost = document.getElementById('admin-header');
let moreOpen = false; // ≤780의 '메뉴 더보기'(☰) 판이 열려 있는가 — 셸의 #mobile-more·#header-overflow와 같은 규칙.
// 테마는 본 사이트와 같은 한 벌(저장 키 lt41.theme — header-state.mjs) — 본 사이트에서 고른 밤/정원이
// 운영센터에도 그대로 적용된다. 첫 그림 전에 속성부터 붙여 밤→정원 깜빡임을 막는다.
applyThemeAttribute(document.documentElement, readTheme(localStorage));
const sessionRes = await read('/api/admin/session');
const session = sessionRes.payload ?? (sessionRes.status === 401 ? {} : null);

/** 화면을 주소로 바꾸고 그린다. 주소가 이미 같으면 hashchange가 오지 않으므로 직접 그린다. */
function navigate(view, id = null, filters = null) {
  const hash = viewHash(view, id, filters ?? {});
  if (location.hash === hash) { route = parseHash(hash); render(); }
  else location.hash = hash;
}

function head() {
  // #570 1: 머리줄의 '러브트리로 돌아가기'는 로고와 같은 일을 두 번 하는 셈이라 없앤다. 로고만 남기고 안내를 붙인다.
  // 고객 글 탭을 고장·불편·요청으로 나누고 사용 일지·신고를 탭으로 돌린다(대표 요청 2026-11-17).
  // 새 글(received) 수는 고장·불편·요청 탭 옆에 작게 — 0이면 숨긴다. 숫자는 마지막으로 읽은 고객 글에서 센다.
  const counts = menuReceivedCounts(feedbackCache);
  // #888: 탭이 곧 종류다 — 상세·페르소나는 원래 글의 종류(의견·일지) 탭이 눌린다.
  const activeKind = route.view === 'feedback' || route.view === 'persona' ? (detailKind || 'opinion') : (route.kind || '');
  const isActive = t => (t.view === 'board'
    ? route.view === 'board' && activeKind === t.kind
    : route.view === t.view) || (route.view === 'feedback' && t.view === 'board' && activeKind === t.kind);
  const tabBtn = (t) => `<button type="button" data-tab="${t.view}"${t.cat ? ` data-cat="${t.cat}"` : ''}${t.kind ? ` data-kind="${t.kind}"` : ''} class="${isActive(t) ? 'is-active' : ''}">${t.label}${t.countKey && counts[t.countKey] ? ` <span class="lt-menu-count">${counts[t.countKey]}</span>` : ''}</button>`
  // 밤/정원 전환(2026-11-15 2단계) — 본 사이트와 같은 저장 키·문구(header-state.mjs 한 벌).
  const theme = readTheme(localStorage);
  const themeBtn = `<button type="button" class="lt-theme-toggle" data-lt-theme-toggle aria-pressed="${themePressed(theme)}" aria-label="${themeButtonAriaLabel(theme)}" title="${themeButtonAriaLabel(theme)}">${themeButtonLabel(theme)}</button>`;
  // #655: '한눈에'가 맨 앞 탭이다(운영센터를 열면 기본). 기존 탭·주소는 그대로 둔다.
  // 오른쪽 끝은 셸과 같은 .header-actions 자리 — 테마 단추 + ≤780의 ☰ 더보기. 좁은 화면에서는 알약 탭 대신 이 판으로 고른다.
  const tabs = MENU_TABS.map(tab => tabBtn(tab)).join('');
  // #2542 후속: 휴대폰 머리줄은 셸과 같은 순서 — ☰가 맨 왼쪽, 그 옆에 로고, 오른쪽 끝에 테마 단추.
  const moreBtn = `<button type="button" class="lt-more" data-admin-more aria-expanded="${moreOpen}" aria-controls="admin-overflow" aria-label="메뉴 더보기">☰</button>`;
  headerHost.innerHTML = moreBtn + `<a class="brand" href="/v41/" title="러브트리로" aria-label="러브트리로"><span>LoveTree</span><small>4.1</small></a>`
    + `<nav aria-label="관리자 메뉴">${tabs}</nav>`
    + `<div class="header-actions">${themeBtn}</div>`
    + `<div id="admin-overflow" class="lt-overflow${moreOpen ? ' is-open' : ''}" role="menu" aria-label="관리자 메뉴"${moreOpen ? '' : ' hidden'}>${tabs}</div>`;
  return '';
}

function renderLogin() {
  const authenticated = session?.ok && session.authenticated;
  if (authenticated) return false;
  host.innerHTML = `${head()}<div class="admin-shell"><section class="admin-card"><div class="admin-card-head"><strong>${session ? '로그인이 필요해요' : '관리자 상태를 확인하지 못했어요'}</strong><span class="admin-note">${session ? 'PADIEM 계정으로 로그인한 뒤 다시 열어 주세요. 관리자 여부는 서버가 확인한 신원으로만 정해집니다.' : '서버에 닿지 못했습니다.'}</span></div><div class="admin-actions"><a class="button primary" href="/auth/login?next=/admin.html">로그인</a><a class="button" href="/v41/">러브트리로 돌아가기</a></div></section></div>`;
  return true;
}

function statusBadge(status, prefix = '') { return `<span class="lt-badge" data-status="${escapeText(status)}">${escapeText(prefix + (STATUS_LABEL[status] || status))}</span>`; }
function kindBadge(kind) { return `<span class="lt-badge" data-kind="${escapeText(kind)}">${escapeText(KIND_LABEL[kind] || kind)}</span>`; }
// #611 3번: 운영센터에서는 AI 고객 이름을 'AI 명예회원' 호칭으로 알린다(2026-11-15 호칭 결정).
function authorLabel(row) {
  if (row.anonymous === true || (!row.subjectId && !row.authorHandle)) return '로그인 안 한 방문자';
  const name = row.authorHandle ? `@${row.authorHandle}` : row.authorName || '떠난 회원';
  return row.authorRole === 'ai_customer' ? `AI 명예회원 ${name}` : name;
}

async function render() {
  releaseMediaObjectUrls(); // 지난 자세히 판의 사진 미리보기 주소를 거둔다.
  if (renderLogin()) return;
  const authenticated = session?.ok && session.authenticated;
  const admin = authenticated && session.admin;
  if (!admin) {
    // #540 마무리: 권한 없음 화면도 러브트리 안내 모양으로 — 4.0의 연베이지 상자·초록 글씨(storage-notice·notice)를 쓰지 않는다.
    host.innerHTML = `${head()}<div class="admin-shell"><section class="admin-card"><div class="admin-card-head"><strong>운영센터는 관리자 계정만 볼 수 있어요</strong><span class="admin-note">이 계정에는 러브트리 관리자 역할이 없습니다. 관리자 여부는 서버가 확인한 신원으로만 정해집니다.</span></div><div class="admin-actions"><a class="button primary" href="/v41/">러브트리로 돌아가기</a></div></section></div>`;
    return;
  }
  if (route.view === 'overview') { await renderOverview(); return; }
  if (route.view === 'customers') { await renderCustomers(); return; }
  if (route.view === 'sanctions') { await renderSanctions(); return; }
  if (route.view === 'ai-reviews') { await renderAiReviews(); return; }
  if (route.view === 'shows') { await renderShows(); return; }
  if (route.view === 'customer' && route.id) { await renderCustomerDetail(route.id); return; }
  if (route.view === 'issues') { await renderIssues(); return; }
  if (route.view === 'feedback' && route.id) { await renderDetail(route.id); return; }
  if (route.view === 'persona' && route.id) { await renderPersona(route.id); return; }
  await renderList();
}

/** #655 '한눈에' 탭 — 이미 있는 탭이 부르는 API만 모아 처리할 일을 숫자로 보여 준다. 서버를 바꾸지 않는다.
 *  하나라도 못 불러오면 그 카드만 '불러오지 못했어요'로 두고 나머지는 그린다. */
async function renderOverview() {
  // #655 2차: 맨 위 전체 숫자는 서버가 집계한다(계정·트리·순간·공개·둘러보기·AI 명예회원).
  // 이 응답이 실패해도 나머지 카드는 그대로 그린다 — 그 줄만 '불러오지 못했어요'.
  const [feedbackRes, journalsRes, reportsRes, statsRes, usageRes, sanctionsRes, flowRes] = await Promise.all([loadFeedback(), loadJournals(), read('/api/community/admin/reports'), read('/api/admin/stats'), read('/api/admin/usage?days=7'), read('/api/community/admin/sanctions'), read('/api/admin/share-flow')]);
  const posts = feedbackRes.ok && Array.isArray(feedbackRes.payload?.feedback) ? feedbackRes.payload.feedback : [];
  // 고치는 일: 고객 글의 연결 이슈 상태만('고치는 일' 탭과 같은 공개 읽기 경로). 하나가 실패해도 나머지 카드는 그린다.
  const numbers = linkedIssueNumbers(posts);
  let issuesOk = true;
  const states = new Map();
  if (numbers.length) {
    const results = await Promise.allSettled(numbers.map(async number => {
      const r = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/issues/${number}`, {headers: {accept: 'application/vnd.github+json'}});
      if (!r.ok) throw new Error(String(r.status));
      const issue = await r.json();
      return issue.pull_request ? null : issue;
    }));
    results.forEach((result, index) => {
      if (result.status === 'fulfilled' && result.value) states.set(numbers[index], result.value.state);
      else if (result.status === 'rejected') issuesOk = false;
    });
  }
  const model = overviewModel({feedback: feedbackRes, journals: journalsRes, reports: reportsRes, issues: {ok: issuesOk, states}, sanctions: sanctionsRes});
  const fb = model.feedbackCard, rp = model.reportCard, is = model.issueCard, jr = model.journalCard, ap = model.appealCard;
  const card = (value, label, view, status = '', failed = false, unanswered = false) => failed
    ? `<button type="button" class="lt-ov-card" role="button" tabindex="0" disabled><span class="lt-ov-value">—</span><span class="lt-ov-label" title="${escapeText(label)}">${escapeText(label)}</span><span class="lt-ov-fail">불러오지 못했어요</span></button>`
    : `<button type="button" class="lt-ov-card" role="button" tabindex="0" data-ov-view="${escapeText(view)}"${status ? ` data-ov-status="${escapeText(status)}"` : ''}${unanswered ? ' data-ov-unanswered="1"' : ''}><span class="lt-ov-value">${escapeText(value)}</span><span class="lt-ov-label" title="${escapeText(label)}">${escapeText(label)}</span></button>`;
  // 2026-11-17: 처리할 일 카드 — 할 일·답 안 단 글·신고 대기. #2351 3단계: 이의 신청 대기를 넷째로 더한다('제재' 탭으로 연다).
  const cards = [
    card(fb.pending, '할 일', 'board', PENDING_STATUS, Boolean(fb.error)),
    card(fb.unanswered, '답 안 단 글', 'board', '', Boolean(fb.error), true),
    card(rp.pending, '신고 대기', 'reports', PENDING_STATUS, Boolean(rp.error)),
    card(ap.pending, t('admin.sanctions.appealCard'), 'sanctions', '', Boolean(ap.error))
  ].join('');
  const journalSection = jr.error
    ? `<section class="lt-card"><h2 class="lt-h2">사용 일지</h2><p class="lt-empty">불러오지 못했어요</p></section>`
    : `<section class="lt-card"><h2 class="lt-h2">사용 일지 · 고객별 최근 기록</h2><div class="lt-post-list">${jr.rows.length ? jr.rows.map(row => `<button type="button" class="lt-post lt-post-row" data-ov-view="journals"><span class="lt-post-title">${escapeText(row.name)}</span><span class="lt-post-meta">최근 ${escapeText(row.lastDay || '—')}</span>${row.latestScore == null ? '<span class="lt-badge">점수 없음</span>' : `<span class="lt-badge">다시 올 ${escapeText(row.latestScore)}점</span>`}</button>`).join('') : '<p class="lt-empty">아직 사용 일지가 없습니다.</p>'}</div></section>`;
  const todosBlock = fb.error
    ? '<p class="lt-empty">불러오지 못했어요</p>'
    : (model.todos.length
        ? model.todos.map(row => `<article class="lt-post lt-post-row" data-open="${escapeText(row.id)}" tabindex="0" role="button"><span class="lt-post-title">${escapeText(row.title)}</span>${row.issueNumber ? `<span class="lt-post-issue">이슈 ${issueLink(row.issueNumber)}</span>` : '<span class="lt-post-issue"></span>'}<span class="lt-post-date">${escapeText(formatTime(row.createdAt))}</span></article>`).join('')
        : '<p class="lt-empty">답을 기다리는 글이 없습니다.</p>');
  const statModel = statsCards(statsRes);
  // 전체 숫자 줄(#655 2차). '실제 사용자'를 크게, 'AI 명예회원'·'시험 계정'을 작게 나란히 적는다(#671).
  // #743: 카드마다 큰 숫자가 무엇을 세는지 카드 안에 적고('실제 고객'), 전체 = 실제+AI+시험을 함께 적어
  // 숫자가 서로 어긋나 보이지 않게 한다. 누르면 그 갈래 수(과 트리 계열은 제목 목록)를 카드 아래에 펼친다.
  const statSplit = (item) => `<ul class="lt-stat-split"><li>실제 고객 <b>${escapeText(item.real)}</b></li><li>AI 명예회원 <b>${escapeText(item.aiTester)}</b></li><li>시험 계정 <b>${escapeText(item.tester)}</b></li></ul>`;
  const statDetail = (item) => {
    const hasTitles = Array.isArray(item.titles);
    const titles = hasTitles && item.titles.length
      ? `<p class="lt-stat-note">제목 (최대 20)</p><ul class="lt-stat-titles">${item.titles.map((title) => `<li>${escapeText(title)}</li>`).join('')}</ul>`
      : (hasTitles ? '<p class="lt-stat-note">아직 없습니다.</p>' : '');
    return `<div class="lt-stat-detail" id="stat-detail-${escapeText(item.key)}" hidden>${statSplit(item)}${titles}</div>`;
  };
  const statCell = (item) => item.error
    ? `<div class="lt-stat-cell"><button type="button" class="lt-stat" role="button" tabindex="0" disabled><span class="lt-stat-value">—</span><span class="lt-stat-label" title="${escapeText(item.label)}">${escapeText(item.label)}</span><span class="lt-stat-fail">불러오지 못했어요</span></button></div>`
    : `<div class="lt-stat-cell"><button type="button" class="lt-stat" role="button" tabindex="0" data-stat-toggle="${escapeText(item.key)}" aria-expanded="false" aria-controls="stat-detail-${escapeText(item.key)}"><span class="lt-stat-value">${escapeText(item.real)}</span><span class="lt-stat-label" title="${escapeText(item.label)}">${escapeText(item.label)}</span><span class="lt-stat-mean">실제 고객</span><span class="lt-stat-others" title="전체 ${escapeText(item.total)} · AI ${escapeText(item.aiTester)} · 시험 ${escapeText(item.tester)}">전체 ${escapeText(item.total)} · AI ${escapeText(item.aiTester)} · 시험 ${escapeText(item.tester)}</span></button>${statDetail(item)}</div>`;
  // 두 묶음 사이에 작은 제목을 단다: '전체 숫자'(계정·트리·순간…) / '처리할 일'(고객 글·신고·이슈).
  const statsRow = statModel.error
    ? '<section class="lt-ov-section"><h2 class="lt-ov-heading">전체 숫자</h2><div class="lt-stats" aria-label="전체 숫자"><p class="lt-empty">불러오지 못했어요</p></div></section>'
    : `<section class="lt-ov-section"><h2 class="lt-ov-heading">전체 숫자</h2><div class="lt-stats" role="group" aria-label="전체 숫자 · 실제 고객 / AI 명예회원 / 시험 계정">${statModel.cards.map(statCell).join('')}</div></section>`;
  // #2407 사용량 줄 — 전체 건수만(계정 구분 없음). 유튜브 임계 배지는 숫자만 표시한다.
  const usage = statModel.usage;
  const usageCell = (value, label, note = '') => value && typeof value === 'object' && !value.error && Number.isSafeInteger(value.value)
    ? `<div class="lt-stat-cell lt-usage-cell"><div class="lt-stat lt-usage-static"><span class="lt-stat-value">${escapeText(value.value)}</span><span class="lt-stat-label" title="${escapeText(label)}">${escapeText(label)}</span>${note ? `<span class="lt-stat-others" title="${escapeText(note)}">${escapeText(note)}</span>` : ''}</div></div>`
    : `<div class="lt-stat-cell lt-usage-cell"><div class="lt-stat lt-usage-static"><span class="lt-stat-value">—</span><span class="lt-stat-label" title="${escapeText(label)}">${escapeText(label)}</span><span class="lt-stat-fail">${escapeText(t('admin.usage.unavailable'))}</span></div></div>`;
  const youtubeBadge = (item) => {
    if (!item || item.error) return '';
    if (item.blocked) return `<span class="lt-usage-badge is-danger">${escapeText(t('admin.usage.youtubeBlocked'))}</span>`;
    if (item.percent !== null && item.percent >= 80) return `<span class="lt-usage-badge is-danger">${escapeText(t('admin.usage.youtubeEighty'))}</span>`;
    if (item.percent !== null && item.percent >= 50) return `<span class="lt-usage-badge">${escapeText(t('admin.usage.youtubeHalf'))}</span>`;
    return '';
  };
  const windowDays = statsRes?.payload?.stats?.window?.days;
  const withdrawalsNote = usage?.withdrawals && !usage.withdrawals.error
    ? t('admin.usage.withdrawals', { requested: usage.withdrawals.requested, completed: usage.withdrawals.completed }) : '';
  const usageWithdrawals = usage?.withdrawals && !usage.withdrawals.error
    ? `<div class="lt-stat-cell lt-usage-cell"><div class="lt-stat lt-usage-static"><span class="lt-stat-value">${escapeText(usage.withdrawals.requested)}</span><span class="lt-stat-label" title="${escapeText(t('admin.usage.withdrawalsRequested'))}">${escapeText(t('admin.usage.withdrawalsRequested'))}</span><span class="lt-stat-others" title="${escapeText(withdrawalsNote)}">${escapeText(withdrawalsNote)}</span></div></div>`
    : usageCell(null, t('admin.usage.withdrawalsRequested'));
  const youtubeDetail = (!usage?.youtube || usage.youtube.error) ? '' : usage.youtube.percent !== null && usage.youtube.percent !== undefined
    ? t('admin.usage.youtubeDetailPercent', {used: usage.youtube.totalUnits, cap: usage.youtube.cap, percent: usage.youtube.percent})
    : t('admin.usage.youtubeDetail', {used: usage.youtube.totalUnits, cap: usage.youtube.cap});
  // 유튜브 칸: 카드 안에는 '상한 … 중 … 사용' 한 줄만 두고 종류별 내역은 접어 둔다 — 마우스를 올리면 title로, 숫자를 누르면 아래 판이 펼쳐져 보인다.
  const youtubeKindsText = usage?.youtube?.kinds
    ? t('admin.usage.youtubeKinds', {videos: usage.youtube.kinds.videosCalls, playlist: usage.youtube.kinds.playlistCalls, comments: usage.youtube.kinds.commentsCalls, cache: usage.youtube.kinds.cacheHits})
    : '';
  const youtubeCell = usage?.youtube && !usage.youtube.error
    ? `<div class="lt-stat-cell lt-usage-cell"><div class="lt-stat lt-usage-static${youtubeKindsText ? ' lt-usage-youtube' : ''}"${youtubeKindsText ? ` data-youtube-cell title="${escapeText(youtubeKindsText)}"` : ''}><span class="lt-stat-value">${escapeText(usage.youtube.totalUnits)}</span><span class="lt-stat-label" title="${escapeText(t('admin.usage.youtube'))}">${escapeText(t('admin.usage.youtube'))}</span><span class="lt-stat-others" title="${escapeText(youtubeDetail)}">${escapeText(youtubeDetail)}</span>${youtubeBadge(usage.youtube)}</div>${youtubeKindsText ? `<div class="lt-stat-detail" id="stat-detail-youtube" hidden><p class="lt-stat-note">${escapeText(youtubeKindsText)}</p></div>` : ''}</div>`
    : usageCell(null, t('admin.usage.youtube'));
  // #2407 1단계: 사용량 엔드포인트의 새 칸 — 없는 항목은 이유(not_tracked 등)만 보이고 숫자를 지어내지 않는다.
  const extraUsage = endpointUsageCards(usageRes);
  const usageNullCell = (label, reason) => `<div class="lt-stat-cell lt-usage-cell"><div class="lt-stat lt-usage-static"><span class="lt-stat-value">—</span><span class="lt-stat-label" title="${escapeText(label)}">${escapeText(label)}</span><span class="${reason === 'not_tracked' ? 'lt-stat-others' : 'lt-stat-fail'}">${escapeText(reason === 'not_tracked' ? t('admin.usage.notTracked') : t('admin.usage.unavailable'))}</span></div></div>`;
  const extraCell = (item, label, note = '') => {
    if (!item || item.error) return usageCell(null, label);
    if (item.value === null) return usageNullCell(label, item.reason);
    return usageCell(item, label, note);
  };
  const membersCell = extraUsage.membersTotal === null
    ? usageCell(null, t('admin.usage.members'))
    : usageCell({value: extraUsage.membersTotal}, t('admin.usage.members'), extraUsage.membersToday === null ? '' : t('admin.usage.membersToday', {today: extraUsage.membersToday}));
  const autoModNote = !extraUsage.autoModeration.error && extraUsage.autoModeration.value !== null && extraUsage.autoModeration.limit !== null
    ? t('admin.usage.aiLimit', {limit: extraUsage.autoModeration.limit}) : '';
  // #2407 3단계: 검색 결과 없음 비율은 오늘 검색·빈 결과 횟수가 함께 있을 때만 보인다.
  const searchesNote = extraUsage.searches && !extraUsage.searches.error && extraUsage.searches.value !== null && extraUsage.searches.emptyToday !== null && extraUsage.searches.emptyToday !== undefined
    ? (extraUsage.searches.value > 0
      ? t('admin.usage.searchEmptyRate', {empty: extraUsage.searches.emptyToday, percent: Math.round((extraUsage.searches.emptyToday / extraUsage.searches.value) * 100)})
      : t('admin.usage.searchEmptyCount', {empty: extraUsage.searches.emptyToday}))
    : '';
  const usageRow = `<section class="lt-ov-section"><h2 class="lt-ov-heading">${escapeText(t('admin.usage.activeToday'))}</h2><div class="lt-stats" role="group" aria-label="${escapeText(t('admin.usage.activeToday'))}">${usageCell(usage?.activeToday, t('admin.usage.activeToday'))}${usageWithdrawals}${youtubeCell}${membersCell}${extraCell(extraUsage.autoModeration, t('admin.usage.aiAutoModeration'), autoModNote)}${extraCell(extraUsage.assist, t('admin.usage.aiAssist'))}${extraCell(extraUsage.searches, t('admin.usage.searches'), searchesNote)}</div></section>`;
  // #2407 2단계: 최근 7일 날짜별 사용량 표 — 합계만 보인다(개인 단위 없음).
  // #2407 3단계: 묶음 머리행을 넣어 사람·AI·YouTube·검색·가져오기 칸을 나눈다. 모르는 칸은 '—',
  // YouTube 하루 단위가 상한의 절반을 넘으면 그 칸에 경고 배지를 단다.
  const dailyTable = dailyUsageTable(usageRes);
  const dailyBody = (() => {
    if (dailyTable.error) return '';
    const parts = [];
    let lastBundle = null;
    for (const row of dailyTable.rows) {
      if (row.bundle !== lastBundle) {
        parts.push(`<tr class="lt-usage-group"><th scope="row" colspan="${dailyTable.columns.length + 1}">${escapeText(t(`admin.usage.bundle.${row.bundle}`))}</th></tr>`);
        lastBundle = row.bundle;
      }
      const cells = row.values.map((value, index) => {
        if (value === null || value === undefined) return '<td>—</td>';
        // 경고 배지는 숫자 아래 줄에 두어 날짜 칸 폭이 배지 때문에 벌어지지 않게 한다.
        if (row.warnings?.[index]) return `<td><span class="lt-usage-cellval">${escapeText(value)}</span><span class="lt-usage-badge">${escapeText(t('admin.usage.youtubeOverHalf'))}</span></td>`;
        return `<td>${escapeText(value)}</td>`;
      }).join('');
      parts.push(`<tr><th scope="row">${escapeText(t(`admin.usage.metric.${row.metric}`))}</th>${cells}</tr>`);
    }
    return parts.join('');
  })();
  const dailySection = dailyTable.error
    ? `<section class="lt-ov-section"><h2 class="lt-ov-heading">${escapeText(t('admin.usage.dailyTitle'))}</h2><p class="lt-empty">${escapeText(t('admin.usage.unavailable'))}</p></section>`
    : `<section class="lt-ov-section"><h2 class="lt-ov-heading">${escapeText(t('admin.usage.dailyTitle'))}</h2><div class="lt-usage-daily-scroll"><table class="lt-usage-daily"><thead><tr><th scope="col">${escapeText(t('admin.usage.dailyMetric'))}</th>${dailyTable.columns.map(day => `<th scope="col">${escapeText(day.slice(5))}</th>`).join('')}</tr></thead><tbody>${dailyBody}</tbody></table></div></section>`;
  const todoCards = `<section class="lt-ov-section"><h2 class="lt-ov-heading">처리할 일</h2><div class="lt-ov-cards" role="group" aria-label="처리할 일 숫자">${cards}</div></section>`;
  host.innerHTML = `${head()}<div class="admin-shell lt-board is-overview">
    <div class="lt-board-head"><h1 class="lt-h1">한눈에</h1><p class="lt-sub">지금 쌓인 처리할 일 · 숫자를 누르면 그 탭이 그 조건으로 열리고, 탭이 없는 숫자는 내역이 펼쳐집니다</p></div>
    ${statsRow}
    ${shareFlowSection(flowRes)}
    ${statModel.error ? '' : usageRow}
    ${statModel.error ? '' : dailySection}
    ${todoCards}
    ${journalSection}
    <section class="lt-card"><h2 class="lt-h2">오늘 할 일 · 답 안 단 글 오래된 순</h2><div class="lt-post-list">${todosBlock}</div></section>
  </div>`;
}

// ---- 운영센터 고객 정보(261116 대표 결정: 운영진은 고객 정보를 다 본다) ----
// 읽기만 한다 — 고치거나 지우는 단추는 두지 않는다(예외: #2528 '등급 정하기' 단추 하나). subject 원문은 화면 글자에 내지 않고
// 가린 id만 보인다(서버가 가린 id만 내려 준다). 목록 줄에는 줄 번호만 달아 자세히 판으로 이동한다.
let customerCache = [];   // 목록 응답 원본(자세히 판 이동에 쓴다) — 줄 번호 → subject.
let mediaObjectUrls = []; // 자세히 판에서 만든 사진 미리보기 주소 — 다시 그릴 때 거둔다.

function releaseMediaObjectUrls() {
  while (mediaObjectUrls.length) URL.revokeObjectURL(mediaObjectUrls.pop());
}

/** 자세히 판의 사진 미리보기 — 관리자 인증으로만 내려받는 경로를 fetch로 받아 임시 주소로 보인다.
 *  <img src>에 서버 경로를 직접 쓰지 않는다(주소 칸에 subject 원문이 노출되는 일을 줄인다). */
async function loadCustomerMedia(root) {
  for (const img of root.querySelectorAll('img[data-media-path]')) {
    try {
      const res = await fetch(img.dataset.mediaPath, {credentials: 'same-origin', headers: {accept: 'image/*,video/*'}});
      const type = String(res.headers.get('content-type') || '');
      // 서버가 사진·영상이 아닌 것을 주면(로그인 풀림·오류 JSON 등) 그림 칸을 깨뜨리지 않고 '못 불러옴'으로 둔다.
      if (!res.ok || !/^(?:image|video)\//.test(type)) { img.closest('.lt-cust-media-item')?.classList.add('is-failed'); continue; }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      mediaObjectUrls.push(url);
      img.src = url;
      img.removeAttribute('data-media-path');
    } catch { img.closest('.lt-cust-media-item')?.classList.add('is-failed'); }
  }
}

async function renderCustomers() {
  const [statsRes, listRes, viewsRes, aiRes] = await Promise.all([
    read('/api/admin/stats'),
    read('/api/admin/customers'),
    read('/api/admin/customers/views?limit=20'),
    read('/api/admin/customers/ai-reactions').catch(() => null)
  ]);
  // #2246: AI 반응 받기 설정별 회원 수 한 줄.
  const aiLine = aiRes?.ok && Number.isSafeInteger(aiRes.payload?.on) && Number.isSafeInteger(aiRes.payload?.off)
    ? `<p class="lt-empty">AI 회원의 반응 받기: 받음 ${escapeText(aiRes.payload.on)}명${Number.isSafeInteger(aiRes.payload.noComments) ? `(그중 댓글은 빼기 ${escapeText(aiRes.payload.noComments)}명)` : ''} · 안 받음 ${escapeText(aiRes.payload.off)}명</p>` : '';
  const summary = customerSummaryCards(statsRes);
  const list = customerRows(listRes);
  const views = customerViewRows(viewsRes);
  customerCache = list.rows;
  const cards = summary.error
    ? '<p class="lt-empty">불러오지 못했어요</p>'
    : `<div class="lt-cust-cards" role="group" aria-label="고객 숫자">${summary.cards.map(c => `<div class="lt-cust-card"><span class="lt-cust-value">${escapeText(c.value)}</span><span class="lt-cust-label">${escapeText(c.label)}</span>${c.detail ? `<span class="lt-cust-detail">${escapeText(c.detail)}</span>` : ''}</div>`).join('')}</div>`;
  const rows = list.error
    ? '<p class="lt-empty">불러오지 못했어요</p>'
    : (list.rows.length
      ? `<div class="lt-cust-head" role="row"><span>고객</span><span>메일 연결</span><span>구분</span><span>처음 본 시각</span><span>마지막 본 시각</span><span>마지막 활동</span><span>기록</span><span>고객 id</span></div>`
        + list.rows.map((row, index) => {
          const name = row.displayName || row.handle || row.email.split('@')[0] || row.subjectMasked || '고객';
          return `<button type="button" class="lt-cust-row" role="row" tabindex="0" data-cust-index="${index}" data-cust-role="button" aria-label="${escapeText(name)} 자세히 보기">
          <span class="lt-cust-name${row.displayName ? ' has-name' : ''}">${escapeText(name)}${row.tier && row.tier !== 'free' ? ` <span class="lt-badge" data-tier="${escapeText(row.tier)}">${escapeText(TIER_LABEL[row.tier] || row.tier)}</span>` : ''}${row.rejoinRepeat ? ' <span class="lt-badge" data-rejoin-repeat>탈퇴·재가입 반복</span>' : ''}</span>
          <span class="lt-cust-email" data-label="메일 연결">${row.hasEmail ? '있음' : '없음'}${row.email ? ' · ' + escapeText(row.email) : ''}</span>
          <span class="lt-badge" data-role="${escapeText(row.role || 'real')}">${escapeText(row.roleLabel)}</span>
          <span class="lt-cust-time" data-label="처음 본 시각">${escapeText(formatTime(row.firstSeenAt))}</span>
          <span class="lt-cust-time" data-label="마지막 본 시각">${escapeText(formatTime(row.lastSeenAt))}</span>
          <span class="lt-cust-time" data-label="마지막 활동">${escapeText(formatTime(row.lastActivityAt))}</span>
          <span class="lt-cust-count" data-label="기록">트리 ${escapeText(row.treeCount)} · 순간 ${escapeText(row.momentCount)}</span>
          <span class="lt-cust-id" data-label="고객 id">${escapeText(row.subjectMasked || '—')}</span>
        </button>`;
        }).join('')
      : '<p class="lt-empty">아직 로그인한 고객이 없습니다.</p>');
  const viewRows = views.error
    ? '<p class="lt-empty">불러오지 못했어요</p>'
    : (views.rows.length
      ? views.rows.map(row => `<div class="lt-cust-view-row"><span>${escapeText(formatTime(row.viewedAt))}</span><span>관리자 ${escapeText(row.adminMasked || '—')}</span><span>${escapeText(row.customerName || row.customerEmail || '(삭제된 계정)')}</span></div>`).join('')
      : '<p class="lt-empty">아직 열람 기록이 없습니다.</p>');
  host.innerHTML = `${head()}<div class="admin-shell lt-board">
    <div class="lt-board-head"><h1 class="lt-h1">고객</h1></div>
    ${aiLine}
    ${cards}
    <section class="lt-card"><h2 class="lt-h2">고객 목록</h2>${list.emailWarning ? '<p class="lt-sub" role="alert">' + escapeText(list.emailWarning) + '</p>' : ''}<div class="lt-cust-list">${rows}</div></section>
    <section class="lt-card"><h2 class="lt-h2">열람 기록 · 최근 20</h2><p class="lt-sub">누가(관리자)·언제·어느 고객을 열었는지 — 90일 뒤 자동으로 지워진다</p><div class="lt-cust-views">${viewRows}</div></section>
  </div>`;
}

function customerField(label, value) {
  return `<div class="lt-cust-field"><dt>${escapeText(label)}</dt><dd>${value}</dd></div>`;
}

async function renderCustomerDetail(subjectId) {
  const res = await read('/api/admin/customers/' + encodeURIComponent(subjectId));
  if (!res.ok || !res.payload?.ok) {
    const message = res.status === 404 ? '그 고객 계정을 찾을 수 없어요.' : (res.payload?.error?.message || '고객 정보를 불러오지 못했어요.');
    host.innerHTML = `${head()}<div class="admin-shell lt-board"><button type="button" class="lt-back" data-back-customers>← 고객 목록</button><section class="admin-card"><div class="admin-card-head"><strong>${escapeText(message)}</strong></div></section></div>`;
    return;
  }
  const c = customerDetailModel(res);
  if (c.error) { host.innerHTML = `${head()}<div class="admin-shell lt-board"><p class="lt-empty">불러오지 못했어요</p></div>`; return; }
  const field = (label, value) => customerField(label, value);
  const account = `<section class="lt-card"><h2 class="lt-h2">계정 정보</h2><dl class="lt-cust-fields">`
    + field('표시 이름', escapeText(c.displayName || '(없음)'))
    + field('메일 연결', escapeText(c.hasEmail ? (c.email || '있음') : '없음'))
    + field('공개 아이디', escapeText(c.handle || '—'))
    + field('구분', `<span class="lt-badge">${escapeText(c.roleLabel)}</span>`)
    + field('가입일', escapeText(formatTime(c.joinedAt)))
    + field('처음 본 시각', escapeText(formatTime(c.firstSeenAt)))
    + field('마지막 본 시각', escapeText(formatTime(c.lastSeenAt)))
    + field('마지막 로그인', escapeText(formatTime(c.lastLoginAt)))
    + field('마지막 활동', escapeText(formatTime(c.lastActivityAt)))
    + field('만 14세 확인', escapeText(formatTime(c.ageVerifiedAt)))
    + (c.rejoinRepeat ? field('탈퇴·재가입 반복', '90일 안에 탈퇴 3번 이상이에요') : '')
    + field('고객 id', escapeText(c.subjectMasked || '—'))
    + `</dl></section>`;
  // #2528: 관리자가 회원의 등급을 Free·Plus·Pro·Max 중에서 정한다. Max는 모든 이용 한도에서 무제한이다(시스템 보호는 그대로).
  const tierCard = tierCardModel(c);
  const tierHistoryHtml = tierCard.history.length
    ? `<ul class="lt-tier-history">${tierCard.history.map(row => `<li><strong class="lt-tier-action" data-tier-action="${escapeText(row.label)}">${escapeText(row.label)}</strong><time>${escapeText(formatTime(row.at))}</time><span>관리자 ${escapeText(row.byMasked || '—')}</span>${row.reason ? `<span class="lt-tier-reason-text">${escapeText(row.reason)}</span>` : ''}</li>`).join('')}</ul>`
    : '<p class="lt-empty">등급을 정한 기록이 아직 없어요.</p>';
  const tierCardHtml = `<section class="lt-card" data-tier-card><h2 class="lt-h2">등급 정하기</h2>
    <p class="lt-sub">Max 등급은 하루 횟수·개수 같은 모든 이용 한도에서 무제한이에요. 요청 크기·시간 제한 같은 시스템 보호는 그대로예요. 정한 기록이 남아요.</p>
    <p class="lt-tier-state"><span data-tier-state>${escapeText(tierCard.stateText)}</span>${tierCard.sourceText ? `<span class="lt-tier-source" data-tier-source>${escapeText(tierCard.sourceText)}</span>` : ''}${tierCard.since ? `<span class="lt-cust-time">${escapeText(formatTime(tierCard.since))} · 관리자 ${escapeText(tierCard.byMasked || '—')}</span>` : ''}</p>
    ${tierCard.canSet ? `<div class="lt-tier-form"><label class="lt-field">등급<select data-tier-select>${tierCard.choices.map(choice => `<option value="${escapeText(choice.value)}"${choice.selected ? ' selected' : ''}>${escapeText(choice.label)}</option>`).join('')}</select></label><label class="lt-field">이유(선택)<input data-tier-reason maxlength="${TIER_REASON_MAX}" placeholder="예: 등급 조정"></label>
      <button type="button" class="lt-btn primary" data-tier-apply>등급 정하기</button></div>` : ''}
    <p class="lt-tier-note" role="status" aria-live="polite" data-tier-note></p>
    <h3 class="lt-tier-history-title">최근 기록</h3>${tierHistoryHtml}</section>`;
  const momentRowHtml = (m) => `<li class="lt-cust-moment">
    <div class="lt-cust-moment-top"><strong>${escapeText(m.title || '(제목 없음)')}</strong><time>${escapeText(m.date || '—')}</time>${m.emotion ? `<span class="lt-badge" data-emotion="${escapeText(m.emotion)}">${escapeText(m.emotion)}</span>` : ''}</div>
    ${m.keywords.length ? `<div class="lt-cust-tags">${m.keywords.map(k => `<span class="lt-cust-tag">${escapeText(k)}</span>`).join('')}</div>` : ''}
    ${m.url ? (m.uploaded
      ? '<span class="lt-cust-url">올린 파일 — 아래 사진·영상 목록에 있습니다</span>'
      : `<a class="lt-cust-url" href="${escapeText(m.url)}" target="_blank" rel="noopener noreferrer no-referrer">영상 주소</a>`) : ''}
    ${m.note ? `<p class="lt-cust-note">${richParagraph(m.note)}</p>` : ''}
  </li>`;
  const trees = c.trees.length
    ? c.trees.map(tree => `<section class="lt-cust-tree"><div class="lt-cust-tree-head"><h3>${escapeText(tree.title || '(제목 없음)')}</h3><span class="lt-badge" data-visibility="${escapeText(tree.visibility)}">${escapeText(tree.visibility)}</span><span class="lt-cust-count">순간 ${escapeText(tree.moments.length)}</span></div>${tree.moments.length ? `<ul class="lt-cust-moments">${tree.moments.map(momentRowHtml).join('')}</ul>` : '<p class="lt-empty">빈 트리입니다.</p>'}</section>`).join('')
    : '<p class="lt-empty">아직 트리가 없습니다.</p>';
  const mediaItems = c.media.length
    ? c.media.map(item => item.mime.startsWith('video/')
      ? `<div class="lt-cust-media-item is-video"><span class="lt-cust-media-name">${escapeText(item.name)}</span><span class="lt-cust-media-meta">영상 · ${escapeText(formatTime(item.createdAt))}</span></div>`
      : `<figure class="lt-cust-media-item"><img data-media-path="${escapeText(item.path)}" alt="${escapeText(item.name)} 올린 사진" loading="lazy"><figcaption>${escapeText(formatTime(item.createdAt))}</figcaption></figure>`).join('')
    : '<p class="lt-empty">올린 사진·영상이 없습니다.</p>';
  const feedbackRows = c.feedback.length
    ? c.feedback.map(row => `<article class="lt-post">
        <div class="lt-post-top">${kindBadge(row.kind)}${statusBadge(row.status)}${row.score ? `<span class="lt-badge">점수 ${escapeText(row.score)}</span>` : ''}${row.journalDate ? `<span class="lt-badge">${escapeText(row.journalDate)}</span>` : ''}<span class="lt-post-date">${escapeText(formatTime(row.createdAt))}</span></div>
        <h3 class="lt-post-title">${escapeText(row.displayTitle || '(제목 없음)')}</h3>
        <div class="lt-body">${richParagraph(row.body)}</div>
        <div class="lt-post-meta"><a href="#feedback/${encodeURIComponent(String(row.id))}">전체 글·답글 보기</a><span>답글 ${escapeText(row.replyCount)}</span></div>
      </article>`).join('')
    : '<p class="lt-empty">보낸 의견·일지가 없습니다.</p>';
  host.innerHTML = `${head()}<div class="admin-shell lt-board">
    <button type="button" class="lt-back" data-back-customers>← 고객 목록</button>
    <div class="lt-board-head"><h1 class="lt-h1">${escapeText(c.displayName || c.email)}</h1><p class="lt-sub">열 때마다 열람 기록이 남아요</p></div>
    ${account}
    ${tierCardHtml}
    <section class="lt-card"><h2 class="lt-h2">트리 · 순간(공개·비공개 모두)</h2>${trees}</section>
    <section class="lt-card"><h2 class="lt-h2">올린 사진 · 영상</h2><p class="lt-sub">관리자 인증으로만 내려받습니다</p><div class="lt-cust-media">${mediaItems}</div></section>
    <section class="lt-card"><h2 class="lt-h2">의견 · 일지 본문</h2><div class="lt-post-list">${feedbackRows}</div></section>
  </div>`;
  await loadCustomerMedia(host);
}

async function renderList() {
  // 탭 숫자를 함께 보여 주려고 목록을 거르지 않고 한 번에 읽어 화면에서 거른다(#570 2). 목록은 작다.
  // 2026-11-17: 둘러보기 신고도 같은 카드 모양으로 섞어 보여 준다(처리 단추는 신고 탭의 것 그대로).
  const [res, reportsRes] = await Promise.all([loadFeedback(), read('/api/community/admin/reports')]);
  const posts = res.ok && Array.isArray(res.payload?.feedback) ? res.payload.feedback : [];
  const reports = reportsRes.ok && Array.isArray(reportsRes.payload?.reports) ? reportsRes.payload.reports : [];
  const reportRows = reports.map(report => ({
    id: `report:${report.id}`, reportId: report.id, kind: 'report', report,
    status: report.status === 'open' ? 'reviewing' : report.status === 'resolved' ? 'fixed' : 'closed',
    displayTitle: reportReasonText(report), createdAt: report.createdAt, replyCount: 0
  }));
  const rows = [...posts, ...reportRows];
  // #888: 사용 일지는 처리할 일이 아니라 고객의 하루 기록 — 상태 칩 없이 전체 최신 순으로 따로 보여 준다.
  if (route.kind === 'journal') { renderJournalTab(posts.filter(row => row?.kind === 'journal')); return; }
  // #888: 갈래 칩(전체·고장·불편·요청)과 상태 칩은 '의견' 탭에만 둔다. 갈래 칩의 기본은 '전체'.
  // 첫 열기는 상태를 고르지 않은 '전체'다(#888 — 일지·신고처럼 탭은 그 종류 전체를 보여 주고, 좁히는 건 칩이 한다).
  const activeStatus = route.status || ALL_STATUS;
  const visible = filterBoardRows(rows, {kind: route.kind, cat: route.cat, status: activeStatus});
  const tabBtn = (data, value, label, count, active, dot = '') =>
    `<button type="button" ${data}="${escapeText(value)}" class="lt-tab${active ? ' is-active' : ''}" aria-label="${escapeText(label)} ${count}건">${dot}${escapeText(label)} <span class="lt-tab-count">${count}</span></button>`;
  // 상태 단추의 작은 점 — 카드 이름표 색과 맞춘다(할 일 빨강·고침 초록·더 보기 회색). 할 일 건수가 있으면 빨간 점을 크게 보인다.
  const statusDot = (key, count) => `<span class="lt-seg-dot${key === PENDING_STATUS && count > 0 ? ' is-alert' : ''}" data-dot="${escapeText(key)}" aria-hidden="true"></span>`;
  // #888: 갈래 칩(전체·고장·불편·요청)과 상태 칩은 '의견' 탭에만 둔다. 갈래 칩의 기본은 '전체'.
  const isOpinionTab = route.kind === 'opinion';
  const catRow = isOpinionTab
    ? boardCatTabs(rows, activeStatus).map(t => tabBtn('data-cat-tab', t.key, t.label, t.count, (route.cat || '') === t.key)).join('')
    : '';
  const statusRow = isOpinionTab
    ? boardStatusTabs(rows, route.kind, route.cat).filter(t => t.count > 0)
      .map(t => tabBtn('data-status-tab', t.key, t.label, t.count, activeStatus === t.key, statusDot(t.key, t.count))).join('')
    : '';
  // 필터 두 묶음(종류·상태)을 한 줄에 이름표와 함께 나란히 — 좁은 화면에서는 두 줄로 내린다(CSS .lt-filter-row).
  const filterRow = isOpinionTab
    ? `<div class="lt-filter-row">${catRow ? `<div class="lt-filter-group"><span class="lt-filter-label">종류</span><div class="lt-tabs lt-seg lt-cat-row" role="group" aria-label="종류">${catRow}</div></div>` : ''}${statusRow ? `<div class="lt-filter-group"><span class="lt-filter-label">상태</span><div class="lt-tabs lt-seg lt-status-row" role="group" aria-label="상태">${statusRow}</div></div>` : ''}</div>`
    : '';
  const listTitle = route.kind === 'report' ? '신고' : '의견';
  const list = visible.length
    ? sortRowsByCreated(visible, boardSort).map(row => row.kind === 'report' ? reportCard(row.report) : `<article class="lt-post" data-open="${escapeText(row.id)}" tabindex="0" role="button">
        <div class="lt-post-top">${statusBadge(row.status)}<span class="lt-post-date">${escapeText(formatTime(row.createdAt))}</span></div>
        <h3 class="lt-post-title">${escapeText(row.displayTitle || '(제목 없음)')}</h3>
        <div class="lt-post-meta"><span class="lt-post-author">${escapeText(authorLabel(row))}</span>${issueLink(row.issueNumber) ? `<span class="lt-post-issue">이슈 ${issueLink(row.issueNumber)}</span>` : ''}<span>답글 ${row.replyCount || 0}</span></div>
      </article>`).join('')
    : '<p class="lt-empty">지금 조건에 맞는 글이 없습니다.</p>';
  // #2179: '· 최신 순' 글자 대신 정렬 단추 두 개(고른 쪽 표시). 제목은 '의견 N건'만 남긴다.
  // 의견 탭만 정렬을 드롭다운으로 바꿔 맨 윗줄 오른쪽 끝에 둔다(신고 탭은 기존 단추 그대로).
  const sortRow = `<div class="lt-tabs lt-sort-row" role="group" aria-label="정렬">
    <button type="button" class="lt-tab${boardSort === 'old' ? '' : ' is-active'}" data-board-sort="new" aria-pressed="${boardSort === 'old' ? 'false' : 'true'}">최신 순</button>
    <button type="button" class="lt-tab${boardSort === 'old' ? ' is-active' : ''}" data-board-sort="old" aria-pressed="${boardSort === 'old' ? 'true' : 'false'}">오래된 순</button>
  </div>`;
  const sortSelect = `<label class="lt-sort-select-wrap"><span class="lt-visually-hidden">정렬</span><select class="lt-sort-select" data-board-sort aria-label="정렬"><option value="new"${boardSort === 'old' ? '' : ' selected'}>최신 순</option><option value="old"${boardSort === 'old' ? ' selected' : ''}>오래된 순</option></select></label>`;
  host.innerHTML = `${head()}<div class="admin-shell lt-board">
    <div class="lt-board-head${isOpinionTab ? ' lt-board-head--opinion' : ''}">
      <h1 class="lt-h1">${listTitle} ${visible.length}건</h1>
      ${isOpinionTab ? sortSelect : sortRow}
    </div>
    ${filterRow}
    ${route.unanswered ? '<p class="lt-post-meta">답글 0인 글만 보는 중 · <button type="button" class="lt-btn" data-clear-filter="board">조건 지우기</button></p>' : ''}
    ${route.kind === 'report' ? momentHideBar() + memberSanctionBar() + profileTextBarHtml() : ''}
    <div class="lt-post-list">${list}</div>
  </div>`;
}

/** 사용 일지 탭(#888) — 상태 칩 없이 전체 최신 순(고객·날짜·다시 올 점수·제목). 거르기는 고객별 하나.
 *  안 읽은 일지(상태 received)는 '새 글'로 알리고, 열어 보면(상세 판) 읽은 것으로 바뀌어 표시가 사라진다. */
function renderJournalTab(journals) {
  const all = journalListRows(journals, { sort: journalSort });
  const options = journalCustomerOptions(all);
  const visible = journalFilterSubject ? all.filter(row => row.subjectId === journalFilterSubject) : all;
  const list = visible.length
    ? visible.map(row => `<article class="lt-post lt-journal-row" data-open="${escapeText(row.id)}" tabindex="0" role="button">
        <div class="lt-post-line"><h3 class="lt-post-title">${escapeText(row.title)}</h3><span class="lt-post-side">${row.unread ? '<span class="lt-badge" data-unread="1">새 글</span>' : ''}<span class="lt-post-date">${escapeText(row.day || '—')}</span>${row.score == null ? '' : `<span class="lt-badge">다시 올 ${escapeText(row.score)}점</span>`}</span></div>
        <div class="lt-post-meta"><span class="lt-post-author">${escapeText(row.customer)}</span><span class="lt-badge" data-author-kind="${escapeText(row.authorKind)}">${escapeText(row.authorKindLabel)}</span></div>
      </article>`).join('')
    : '<p class="lt-empty">아직 사용 일지가 없습니다.</p>';
  // 거르기는 고객별 하나(#888) — 일지를 남긴 고객만 갈래로 나온다. #2179: 이름표 없이 단추 줄로(많으면 가로 넘김, 고른 것은 금테).
  const filter = options.length
    ? `<div class="lt-tabs lt-journal-filter" role="group" aria-label="고객별로 거르기">
        <button type="button" class="lt-tab${journalFilterSubject ? '' : ' is-active'}" data-journal-filter="" aria-pressed="${journalFilterSubject ? 'false' : 'true'}">전체</button>
        ${options.map(option => `<button type="button" class="lt-tab${option.subjectId === journalFilterSubject ? ' is-active' : ''}" data-journal-filter="${escapeText(option.subjectId)}" aria-pressed="${option.subjectId === journalFilterSubject ? 'true' : 'false'}">${escapeText(option.name)}</button>`).join('')}
      </div>`
    : '';
  // #2179: 정렬은 글자가 아니라 두 단추로 고른다. 제목은 '사용 일지 N건'만 남긴다(설명 글은 뺀다).
  const sortRow = `<div class="lt-tabs lt-sort-row" role="group" aria-label="정렬">
    <button type="button" class="lt-tab${journalSort === 'old' ? '' : ' is-active'}" data-journal-sort="new" aria-pressed="${journalSort === 'old' ? 'false' : 'true'}">최신 순</button>
    <button type="button" class="lt-tab${journalSort === 'old' ? ' is-active' : ''}" data-journal-sort="old" aria-pressed="${journalSort === 'old' ? 'true' : 'false'}">오래된 순</button>
  </div>`;
  host.innerHTML = `${head()}<div class="admin-shell lt-board">
    <div class="lt-board-head"><h1 class="lt-h1">사용 일지 ${visible.length}건</h1>${sortRow}</div>
    ${filter}
    <div class="lt-post-list">${list}</div>
  </div>`;
}

/** #2351 묶음 C: 순간 신고는 서버가 고른 코드(reportReasonCode)+설명을 내려준다 — 이름표로 보여 주고, 옛 자유 글은 그대로 읽는다. */
function reportReasonText(report) {
  const code = report?.reportReasonCode;
  if (code && t('report.reason.' + code) !== 'report.reason.' + code) {
    const label = t('report.reason.' + code);
    const detail = String(report?.reportReasonDetail || '').trim();
    return detail ? `${label} — ${detail}` : label;
  }
  return String(report?.reason || '').slice(0, 90) || '신고';
}

/** 신고 카드 — 고객 글과 같은 .lt-post 모양에 신고 탭의 처리 단추를 그대로 둔다. */
// #2351 1단계: 신고 없이 바로 숨기기·되돌리기도 같은 카드에 단추만 둔다(새 모양 없음).
// #2351 2단계: 순간 신고(momentId 있음)는 같은 카드 안에 순간 제목·썸네일·신고 수를 싣고 순간 단추를 둔다.
function storyReportBody(report) {
  const story = report.story;
  if (!story || story.missing) return '<div class="lt-post-meta">없어진 책</div>';
  const moments = Array.isArray(story.moments) ? story.moments : [];
  const lines = moments.map((moment) => [moment.title, moment.note, moment.memo].filter(Boolean).join(' · ')).filter(Boolean);
  return `<div class="lt-post-meta">책 ${escapeText(story.title || '(제목 없음)')}</div>${lines.length ? `<div class="lt-post-body">${lines.map((line) => `<p>${escapeText(line)}</p>`).join('')}</div>` : ''}`;
}

function reportCard(report) {
  const isStory = report.targetKind === 'story';
  // #3376: 회원의 짧은 글은 그 글만 가린다. 트리 단추를 두지 않는다.
  const post = POST_REPORT_KINDS.includes(report.targetKind) ? postReportLabels(report) : null;
  const stateLabel = report.status === 'open' ? '검토 대기' : report.status === 'resolved' ? '처리 완료' : '기각';
  const visibility = post ? post.state : isStory ? (report.hidden ? '운영자가 내린 책' : '책 공개') : (report.hidden ? '발견 숨김' : '발견 노출');
  const hide = report.hidden ? 'disabled' : '';
  const restore = !report.hidden && report.status === 'dismissed' ? 'disabled' : '';
  const shareId = escapeText(report.shareId || '');
  const isMoment = !!report.momentId && !report.commentId;
  const momentMeta = isMoment
    ? `<div class="lt-post-meta">순간 ${escapeText(report.momentTitle || report.momentId || '')}${report.treeTitle ? ` · 트리 ${escapeText(report.treeTitle)}` : ''}${report.reportCount ? ` · 신고 ${escapeText(report.reportCount)}건` : ''}</div>${report.thumbnailUrl ? `<div class="lt-post-thumb"><img src="${escapeText(report.thumbnailUrl)}" alt="" loading="lazy"></div>` : ''}`
    : '';
  const momentButtons = isMoment
    ? `<button type="button" class="lt-btn" data-direct-act="hide-moment" data-share="${shareId}" data-moment="${escapeText(report.momentId)}">순간 숨기기</button><button type="button" class="lt-btn" data-direct-act="show-moment" data-share="${shareId}" data-moment="${escapeText(report.momentId)}">순간 보이기</button>`
    : '';
  return `<article class="lt-post lt-report-card" data-report="${escapeText(report.id)}">
    <div class="lt-post-top"><span class="lt-badge">${escapeText(stateLabel)}</span><span class="lt-badge">${escapeText(visibility)}</span><span class="lt-post-date">${escapeText(formatTime(report.createdAt))}</span></div>
    <h3 class="lt-post-title">${escapeText(reportReasonText(report))}</h3>
    ${report.reportReasonCode ? `<div class="lt-post-meta">${escapeText(t('report.reasonLabel'))}: ${escapeText(reportReasonText(report))}</div>` : ''}
    ${post ? postReportBody(report) : isStory ? `<div class="lt-post-meta">이야기책 ${shareId}</div>${storyReportBody(report)}` : `<div class="lt-post-meta">공유 ${shareId}</div>`}
    ${isStory ? '' : momentMeta}
    ${report.commentAuthorLabel ? `<div class="lt-post-meta">댓글 작성자 ${escapeText(report.commentAuthorLabel)}</div>` : ''}
    <div class="lt-actions">
      <button type="button" class="lt-btn" data-report-act="hide" data-id="${escapeText(report.id)}" ${hide}>${post ? escapeText(post.hide) : isStory ? '검토 완료·책 내리기' : '검토 완료·발견 숨김'}</button>
      <button type="button" class="lt-btn" data-report-act="restore" data-id="${escapeText(report.id)}" ${restore}>${post ? escapeText(post.restore) : isStory ? '신고 기각·책 다시 열기' : '신고 기각·발견 복구'}</button>
    </div>
    ${isStory || post ? '' : `<label class="lt-field">바로 숨기기 사유<input data-direct-reason maxlength="500" placeholder="사유 (선택)"></label>
    <div class="lt-actions">
      ${momentButtons}
      <button type="button" class="lt-btn" data-direct-act="hide-tree" data-share="${shareId}">트리 숨기기</button>
      <button type="button" class="lt-btn" data-direct-act="show-tree" data-share="${shareId}">트리 보이기</button>
    </div>
    <div class="lt-post-meta">이 트리의 모든 공개 주소가 막힙니다.</div>
    ${report.commentId ? `<div class="lt-actions"><button type="button" class="lt-btn" data-direct-act="hide-comment" data-comment="${escapeText(report.commentId)}">댓글 숨기기</button><button type="button" class="lt-btn" data-direct-act="show-comment" data-comment="${escapeText(report.commentId)}">댓글 보이기</button></div>` : ''}`}
  </article>`;
}

// #2351 2단계: 신고 없이 순간을 바로 숨기는 작은 칸 — 기존 카드 모양 그대로, 주소나 순간 id로 찾는다.
function momentHideBar() {
  return `<section class="lt-card" data-moment-hide-bar>
    <h2 class="lt-h2">순간 바로 숨기기</h2>
    <label class="lt-field">순간 주소 또는 id<input data-moment-hide-target maxlength="200" placeholder="순간 주소(/t/…) 또는 순간 id"></label>
    <label class="lt-field">사유<input data-moment-hide-reason maxlength="500" placeholder="사유 (선택)"></label>
    <div class="lt-actions">
      <button type="button" class="lt-btn" data-moment-hide-act="hide">순간 숨기기</button>
      <button type="button" class="lt-btn" data-moment-hide-act="show">순간 보이기</button>
    </div>
    <p class="lt-status" data-moment-hide-status role="status"></p>
  </section>`;
}

// #2351 3단계: 회원 제재 칸 — '신고' 탭과 '제재' 탭이 같은 칸(admin-sanctions.js)을 쓴다. 문구는 사전.
// 강제 탈퇴는 한 번 더 누르면 확인으로 보낸다(관리자·시험 계정 확인 값은 서버가 요구한다).
function memberSanctionBar() {
  return memberSanctionBarHtml();
}

/** #2351 3단계 '제재' 탭 — 걸기 칸·지금 걸린 제재·이의 신청. 못 읽으면 칸만 두고 안내 한 줄. */
async function renderSanctions(subjectId = '') {
  const res = await read('/api/community/admin/sanctions');
  host.innerHTML = `${head()}${sanctionsPageHtml(sanctionsPageModel(res), { subjectId })}`;
}

/** #2351 묶음 A 'AI 확인 대기' 탭 — 목록을 한 번 읽어 캐시에 두고 거르기·페이지·처리는 캐시로만 한다(다시 읽지 않음). */
function paintAiReviews(message = '') {
  host.innerHTML = `${head()}${aiReviewsPageHtml(aiReviewCache, { filter: aiReviewFilter, page: aiReviewPage, message })}`;
}
async function renderAiReviews() {
  const res = await read('/api/community/admin/ai-reviews');
  aiReviewCache = aiReviewsPageModel(res);
  aiReviewFilter = '';
  aiReviewPage = 1;
  paintAiReviews();
}

/** #3376 '공연' 탭 — 공연 요청 · 직캠 추천. 늦게 온 답이 다른 탭 위에 그려지지 않게 한다. */
async function renderShows() {
  const {kind: list, status: state} = route;
  const res = await read(showsPath(list, state));
  if (route.view !== 'shows' || route.kind !== list || route.status !== state) return;
  host.innerHTML = `${head()}${showsPageHtml(showsPageModel(res, list), { list, state })}`;
}

async function renderDetail(id) {
  let res = await read('/api/admin/feedback/' + encodeURIComponent(id));
  let post = res.ok ? res.payload?.feedback : null;
  if (!post) { navigate('board'); return; }
  // #888: 안 읽은 일지('새 글')는 열어 보는 순간 읽은 것으로 바꾼다 — 목록의 '새 글' 표시가 사라진다.
  // 상태를 바꾸는 운영 경로는 이미 상세 판의 '처리'에 있다(#843).
  if (post.kind === 'journal' && post.status === 'received') {
    const marked = await read('/api/admin/feedback/' + encodeURIComponent(id), {method: 'PATCH', body: JSON.stringify({status: 'reviewing'})});
    if (marked.ok && marked.payload?.feedback) { post = marked.payload.feedback; res = marked; }
  }
  detailKind = post.kind === 'journal' ? 'journal' : 'opinion';
  replyKind = 'internal'; // 글을 다시 열면 내부 메모부터(#564 8).
  const replies = Array.isArray(post.replies) ? post.replies : [];
  const persona = post.persona && post.persona.name ? post.persona : null;
  // #678 후속 B: 고객이 지우거나 고친 덧붙임은 status('deleted')·edited_at(PR A)으로 알린다.
  // 지운 것은 흐리게 '고객이 지움 · 시각', 고친 것은 '고객이 고침 · 시각'을 머리 줄에 붙인다.
  const replyRows = replies.length
    ? replies.map(r => {
        const removed = r.status === 'deleted';
        const stateMark = removed ? ' · 고객이 지움' : (r.editedAt ? ' · 고객이 고침' : '');
        const stateTime = stateMark ? formatTime(r.editedAt || r.createdAt) : formatTime(r.createdAt);
        return `<div class="lt-reply${removed ? ' is-deleted' : ''}" data-type="${r.authorType}"><div class="lt-reply-head"><span>${r.authorName === '운영센터' ? '운영센터' : r.fromCustomer ? (r.authorHandle ? escapeText(`@${r.authorHandle}`) : '고객 덧붙임') : (r.authorType === 'customer' ? '고객 답변' : '내부 메모')}${stateMark}</span><span>${escapeText(stateTime)}</span></div><p>${richParagraph(r.body)}</p></div>`;
      }).join('')
    : '<p class="lt-empty">아직 답글이 없습니다.</p>';
  const author = post.subjectId
    ? `<button type="button" class="lt-author-link" data-persona="${escapeText(post.subjectId)}">${escapeText(authorLabel(post))}${persona ? ' · 페르소나' : ''}</button>`
    : `<span>${escapeText(authorLabel(post))}</span>`;
  const statusBtns = STATUS_ORDER.map(s => `<button type="button" data-set-status="${s}" class="${post.status === s ? 'is-on' : ''}">${STATUS_LABEL[s]}</button>`).join('');
  const journalOnly = post.kind === 'journal';
  const issue = String(post.issueNumber || '').trim();
  const authorName = persona?.name || authorLabel(post);
  // #564 8: 답글 종류를 select 대신 큰 선택 두 개로. 고객 쪽을 고르면 누구에게 보이는지 안내한다.
  const replyKindBtns = journalOnly
    ? '<div class="lt-reply-kind"><button type="button" data-reply-kind="internal" class="is-on" aria-pressed="true">내부 메모</button></div>'
    : `<div class="lt-reply-kind" role="group" aria-label="답글 종류"><button type="button" data-reply-kind="internal" class="is-on" aria-pressed="true">내부 메모</button><button type="button" data-reply-kind="customer" aria-pressed="false">고객에게 보이는 답변</button></div><p class="lt-reply-note" data-reply-note hidden>${escapeText(authorName)}에게 보입니다</p>`;
  host.innerHTML = `${head()}<div class="admin-shell lt-board">
    <button type="button" class="lt-back" data-back>← 목록</button>
    <article class="lt-card">
      <div class="lt-post-top">${kindBadge(post.kind)}${statusBadge(post.status)}${post.score ? `<span class="lt-badge">점수 ${escapeText(post.score)}</span>` : ''}<span class="lt-post-date">${escapeText(formatTime(post.createdAt))}</span></div>
      <h1 class="lt-h1">${escapeText(post.displayTitle || '(제목 없음)')}</h1>
      <div class="lt-post-meta">글쓴이 ${author}</div>
      <div class="lt-body">${richParagraph(post.body)}</div>
    </article>
    <section class="lt-card">
      <h2 class="lt-h2">답글</h2>
      <div class="lt-reply-list">${replyRows}</div>
      <form class="lt-reply-form" data-reply-form>
        ${replyKindBtns}
        <textarea name="body" rows="3" maxlength="4000" placeholder="${journalOnly ? '내부 메모만 남길 수 있어요' : '답글을 입력하세요'}" aria-label="답글 본문"></textarea>
        <button type="submit" class="lt-btn">답글 남기기</button>
      </form>
      <p class="lt-status" role="status"></p>
    </section>
    <section class="lt-card">
      <h2 class="lt-h2">처리</h2>
      <div class="lt-status-row">${statusBtns}</div>
      <label class="lt-field">운영 메모<textarea data-memo rows="2" maxlength="2000">${escapeText(post.memo || '')}</textarea><small class="lt-field-note">이 글 전체에 대한 메모예요. 고객에게 보이지 않아요.</small></label>
      <label class="lt-field">연결 이슈 번호<input data-issue value="${escapeText(issue)}" placeholder="예: 541"></label>
      ${issueLink(issue) ? `<p class="lt-post-meta">연결 이슈 ${issueLink(issue)}</p>` : ''}
      <div class="lt-actions"><button type="button" class="lt-btn primary" data-save>메모·이슈 저장</button><button type="button" class="lt-btn" data-make-issue>GitHub 이슈 글 만들기</button></div>
      <p class="lt-status" data-save-status role="status"></p>
    </section>
  </div>`;
}

async function renderPersona(subjectId) {
  detailKind = 'opinion';
  const res = await read('/api/admin/persona/' + encodeURIComponent(subjectId));
  const persona = res.ok ? res.payload?.persona : {name: '', intro: {}};
  const postsRes = await loadFeedback();
  const posts = postsRes.ok && Array.isArray(postsRes.payload?.feedback) ? postsRes.payload.feedback.filter(p => p.subjectId === subjectId) : [];
  const intro = persona.intro || {};
  // #564 13: 소개는 길어 잘리지 않게 여러 줄 칸으로. 내용 줄 수에 따라 높이를 정한다.
  const rowsFor = value => {
    const lines = String(value || '').split('\n');
    const wrapped = lines.reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 40)), 0);
    return Math.min(14, Math.max(2, wrapped));
  };
  const form = PERSONA_FIELDS.map(([key, label]) => `<label class="lt-field">${label}<textarea data-intro="${key}" rows="${rowsFor(intro[key])}">${escapeText(intro[key] || '')}</textarea></label>`).join('');
  const postRows = posts.length
    ? posts.map(p => `<button type="button" class="lt-post lt-post-row" data-open="${escapeText(p.id)}"><span>${kindBadge(p.kind)}</span><span class="lt-post-title">${escapeText(p.displayTitle || '')}</span><span class="lt-post-date">${escapeText(formatTime(p.createdAt))}</span></button>`).join('')
    : '<p class="lt-empty">쓴 글이 없습니다.</p>';
  host.innerHTML = `${head()}<div class="admin-shell lt-board">
    <button type="button" class="lt-back" data-back-list>← 고객 글</button>
    <section class="lt-card">
      <h1 class="lt-h1">페르소나 · ${escapeText(persona.name || '이름 없음')}</h1>
      <label class="lt-field">이름<input data-persona-name value="${escapeText(persona.name || '')}" maxlength="120"></label>
      ${form}
      <div class="lt-actions"><button type="button" class="lt-btn primary" data-persona-save>소개 저장</button></div>
      <p class="lt-status" data-persona-status role="status"></p>
    </section>
    <section class="lt-card"><h2 class="lt-h2">이 고객의 글</h2><div class="lt-post-list">${postRows}</div></section>
  </div>`;
}

async function renderIssues() {
  // #570 4: GitHub 이슈 전체 목록은 없애고, 고객 글의 '연결 이슈 번호'에 있는 이슈만 보여 준다.
  const res = await loadFeedback();
  const posts = res.ok && Array.isArray(res.payload?.feedback) ? res.payload.feedback : [];
  const numbers = linkedIssueNumbers(posts);
  let error = '';
  const byNumber = new Map();
  if (numbers.length) {
    // 공개 저장소 읽기만(토큰 없이). 하나가 실패해도 나머지는 그린다.
    // 번호가 PR을 가리켜도 그대로 돌려준다 — 줄에서 'PR #번호 · 제목'으로 보여 준다(대표 요청 2026-11-16,
    // '#637 (이슈를 불러오지 못했어요)'처럼 PR을 못 부른 것처럼 보이지 않게).
    const results = await Promise.allSettled(numbers.map(async number => {
      const r = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/issues/${number}`, {headers: {accept: 'application/vnd.github+json'}});
      if (!r.ok) throw new Error(String(r.status));
      return await r.json();
    }));
    results.forEach((result, index) => {
      if (result.status === 'fulfilled' && result.value) byNumber.set(numbers[index], result.value);
      else if (result.status === 'rejected') error = '이슈 상태를 불러오지 못했어요';
    });
  }
  // #743: '한눈에'의 열린/닫힌 이슈 카드가 #issues?status=open|closed 로 열면 그 상태만 보여 준다.
  // PR은 이슈 상태 거름이 아니므로 거름에 넣지 않는다(둘 다 열리지 않은 것처럼 숨기지 않고 그대로 보인다).
  const shown = route.status ? numbers.filter(number => { const row = byNumber.get(number); return row && !row.pull_request && row.state === route.status; }) : numbers;
  const rows = shown.map(number => {
    const issue = byNumber.get(number);
    // #636: 저장된 값에 앞의 '#'이 붙어 있을 수 있다 — 읽는 쪽은 숫자로 맞춰 비교한다.
    const linked = posts.filter(post => normalizeIssueNumber(post.issueNumber) === String(number));
    const isPr = Boolean(issue?.pull_request);
    const stateLabel = issue && !isPr ? issueStateLabel(issue.state) : '';
    const issueTitle = issue ? (isPr ? `PR #${number} · ${issue.title}` : issue.title) : '(이슈를 불러오지 못했어요)';
    const postRows = linked.map(post => {
      // 이슈가 닫혔는데 고객 글이 아직 '고침'이 아니면 바꾸는 단추를 내놓는다. 누르기 전까지는 자동으로 바꾸지 않는다(#570 4).
      const fixBtn = needsFixButton(post, issue?.state)
        ? `<button type="button" class="lt-btn lt-fix-btn" data-fix-status="${escapeText(post.id)}">고침으로 바꾸기</button>` : '';
      // 고객 글 상태 칩에는 '고객에게:' 머리를 붙인다(대표 요청 2026-11-16) — 이슈 상태 칩('이슈 열림/이슈 닫힘')과
      // 같은 말이 반복되어 보이지 않게. 다른 탭의 상태 이름(새 글·확인 중·고침…)은 그대로 쓴다.
      return `<article class="lt-post lt-post-row lt-issue-post" data-open="${escapeText(post.id)}" tabindex="0" role="button"><span class="lt-post-title">${escapeText(post.displayTitle || '(제목 없음)')}</span>${statusBadge(post.status, '고객에게: ')}${fixBtn}</article>`;
    }).join('');
    return `<section class="lt-card lt-issue-row" data-issue-row="${number}">
      <div class="lt-issue-head"><a class="lt-issue-link" href="https://github.com/${GITHUB_REPO}/${isPr ? 'pull' : 'issues'}/${number}" target="_blank" rel="noopener">#${number}</a><span class="lt-issue-title">${escapeText(issueTitle)}</span>${stateLabel ? `<span class="lt-badge" data-issue-state="${escapeText(issue.state)}">${stateLabel}</span>` : ''}</div>
      <div class="lt-post-list">${postRows}</div>
    </section>`;
  }).join('');
  host.innerHTML = `${head()}<div class="admin-shell lt-board">
    <div class="lt-board-head"><h1 class="lt-h1">고치는 일</h1></div>
    ${route.status ? `<p class="lt-post-meta">${route.status === 'open' ? '열린' : '닫힌'} 이슈만 보는 중 · <button type="button" class="lt-btn" data-clear-filter="issues">조건 지우기</button></p>` : ''}
    ${error ? `<p class="lt-empty" data-issue-error>${escapeText(error)}</p>` : ''}
    ${rows || '<p class="lt-empty">고객 글에 연결된 이슈가 없습니다.</p>'}
  </div>`;
}

// ---- events (delegated) ----
document.addEventListener('click', async (event) => {
  // ☰ 더보기(≤780) — 셸의 #mobile-more와 같은 규칙. 판 밖을 누르면 닫는다.
  const moreBtn = event.target.closest('[data-admin-more]');
  if (moreBtn) { moreOpen = !moreOpen; head(); return; }
  if (moreOpen && !event.target.closest('#admin-overflow')) { moreOpen = false; head(); }
  const themeBtn = event.target.closest('[data-lt-theme-toggle]');
  if (themeBtn) {
    // 본 사이트와 같은 한 벌(저장 키 lt41.theme) — 누르면 밤↔정원을 저장하고 속성·단추 문구를 다시 칠한다.
    const theme = writeTheme(localStorage, nextTheme(readTheme(localStorage)));
    applyThemeAttribute(document.documentElement, theme);
    render();
    return;
  }
  // #3376: 공연 탭 — 목록 고르기 · 처리 · 미리 틀어 보기(신고 탭의 직캠 카드도 같은 단추).
  const showTab = event.target.closest('[data-show-tab]');
  if (showTab) { navigate('shows', null, {kind: showTab.dataset.showTab, status: showTab.dataset.state}); return; }
  const showAct = event.target.closest('[data-show-act]');
  if (showAct) { await runShowAct(showAct, read, render); return; }
  const seatPreview = event.target.closest('[data-seat-preview]');
  if (seatPreview) { toggleSeatPreview(seatPreview); return; }
  const reportAct = event.target.closest('[data-report-act]');
  if (reportAct) {
    const hide = reportAct.dataset.reportAct === 'hide';
    const card = reportAct.closest('.lt-report-card');
    const reason = card?.querySelector('[data-direct-reason]')?.value?.trim() || '';
    const res = await read('/api/community/admin/reports/' + encodeURIComponent(reportAct.dataset.id), {method: 'PATCH', body: JSON.stringify({status: hide ? 'resolved' : 'dismissed', visibility: hide ? 'hidden' : 'visible', reason})});
    if (res.ok) await render(); // 신고 카드는 고객 글 목록에 있으므로 목록을 다시 그린다.
    return;
  }
  // #2351 1단계: 신고 없이 바로 숨기기·보이기(사유는 같은 카드의 입력에서 읽는다).
  // #2351 2단계: 순간 단추는 순간 직접 API를 탄다.
  const directAct = event.target.closest('[data-direct-act]');
  if (directAct) {
    const card = directAct.closest('.lt-report-card');
    const reason = card?.querySelector('[data-direct-reason]')?.value?.trim() || '';
    const hidden = directAct.dataset.directAct.startsWith('hide');
    const path = directAct.dataset.moment
      ? '/api/community/admin/shares/' + encodeURIComponent(directAct.dataset.share || '') + '/moments/' + encodeURIComponent(directAct.dataset.moment) + '/visibility'
      : directAct.dataset.share
        ? '/api/community/admin/shares/' + encodeURIComponent(directAct.dataset.share) + '/visibility'
        : '/api/community/admin/comments/' + encodeURIComponent(directAct.dataset.comment || '') + '/visibility';
    const res = await read(path, {method: 'PATCH', body: JSON.stringify({hidden, reason})});
    if (res.ok) await render();
    return;
  }
  // #2351 2단계: 주소나 id로 순간 바로 숨기기 — 주소에서 공유 id와 순간 id를 꺼낸다.
  const momentHideAct = event.target.closest('[data-moment-hide-act]');
  if (momentHideAct) {
    const bar = momentHideAct.closest('[data-moment-hide-bar]');
    const raw = bar?.querySelector('[data-moment-hide-target]')?.value?.trim() || '';
    const reason = bar?.querySelector('[data-moment-hide-reason]')?.value?.trim() || '';
    const status = bar?.querySelector('[data-moment-hide-status]');
    const parsed = raw.match(/\/t\/([A-Za-z0-9_-]{20,64})/);
    const shareId = parsed?.[1] || '';
    const momentId = (raw.match(/(?:momentId=|moments\/)([A-Za-z0-9_-]{1,80})/)?.[1] || (!parsed && /^[A-Za-z0-9_-]{1,80}$/.test(raw) ? raw : ''));
    if (status) status.textContent = !shareId || !momentId ? '순간 주소(/t/…)나 순간 id를 넣어 주세요.' : '';
    if (!shareId || !momentId) return;
    const res = await read('/api/community/admin/shares/' + encodeURIComponent(shareId) + '/moments/' + encodeURIComponent(momentId) + '/visibility',
      {method: 'PATCH', body: JSON.stringify({hidden: momentHideAct.dataset.momentHideAct === 'hide', reason})});
    if (status) status.textContent = res.ok ? '순간을 ' + (momentHideAct.dataset.momentHideAct === 'hide' ? '숨겼어요.' : '다시 보였어요.') : '순간을 찾지 못했어요.';
    return;
  }
  // #2824 D: 한마디 보기·숨기기·보이기 — 회원 id로 서버를 부르고 결과를 칸 안에 쓴다(admin-profile-text.js).
  const profileTextAct = event.target.closest('[data-profile-text-act]');
  if (profileTextAct) { await runProfileTextAct(profileTextAct, read); return; }
  // #2351 3단계: 회원 제재 걸기·풀기·이력 — 기존 카드 입력에서 읽어 제재 API를 탄다.
  const sanctionAct = event.target.closest('[data-sanction-act]');
  if (sanctionAct) {
    const bar = sanctionAct.closest('[data-member-sanction-bar]');
    const subjectId = bar?.querySelector('[data-sanction-subject]')?.value?.trim() || '';
    const reason = bar?.querySelector('[data-sanction-reason]')?.value?.trim() || '';
    const daysRaw = bar?.querySelector('[data-sanction-days]')?.value?.trim() || '';
    const status = bar?.querySelector('[data-sanction-status]');
    const historyBox = bar?.querySelector('[data-sanction-history]');
    const act = sanctionAct.dataset.sanctionAct;
    if (!subjectId) { if (status) status.textContent = t('admin.sanctions.needSubject'); return; }
    if (act === 'history') {
      const res = await read('/api/community/admin/members/' + encodeURIComponent(subjectId) + '/sanctions');
      const data = res.payload?.sanctions || {};
      const rows = Array.isArray(data.history) ? data.history : [];
      if (historyBox) historyBox.innerHTML = rows.length ? rows.map(row => `<p class="lt-post-meta">${escapeText(sanctionHistoryLine(row))}</p>`).join('') : `<p class="lt-empty">${escapeText(t('admin.sanctions.historyEmpty'))}</p>`;
      if (status) status.textContent = res.ok ? '' : t('admin.sanctions.historyFailed');
      return;
    }
    if (act === 'lift') {
      const res = await read('/api/community/admin/members/' + encodeURIComponent(subjectId) + '/sanctions/lift', {method: 'POST', body: JSON.stringify({reason})});
      if (bar) delete bar.dataset.confirmWithdraw;
      if (res.ok && route.view === 'sanctions') { await renderSanctions(subjectId); return; }
      if (status) status.textContent = res.ok ? (res.payload?.sanction?.lifted === false ? t('admin.sanctions.notLifted') : t('admin.sanctions.lifted')) : t('admin.sanctions.liftFailed');
      return;
    }
    const body = {kind: act, reason};
    if (daysRaw) body.days = Number(daysRaw);
    if (act === 'force_withdraw') {
      if (!bar?.dataset.confirmWithdraw) {
        if (bar) bar.dataset.confirmWithdraw = '1';
        if (status) status.textContent = t('admin.sanctions.confirmWithdraw');
        return;
      }
      body.confirm = true;
      if (bar) delete bar.dataset.confirmWithdraw;
    }
    const res = await read('/api/community/admin/members/' + encodeURIComponent(subjectId) + '/sanctions', {method: 'POST', body: JSON.stringify(body)});
    if (res.ok && route.view === 'sanctions') { await renderSanctions(subjectId); return; }
    // #2351 3단계: 더 가벼운 제재(409)는 '먼저 풀고 다시 걸기'를 사전 문구로 알린다.
    const weaker = res.payload?.error?.code === 'sanction_weaker_than_current';
    if (status) status.textContent = res.ok ? t('admin.sanctions.applied')
      : weaker ? t('admin.sanctions.weakerThanCurrent', {kind: t('sanction.kind.' + (res.payload.error.currentKind || 'suspend'))})
        : (res.payload?.error?.message || t('admin.sanctions.applyFailed'));
    return;
  }
  // #2351 3단계: 지금 걸린 제재의 '이 회원 고르기' — 걸기·풀기 칸에 회원 id를 채우고 그 칸으로 옮긴다.
  const sanctionPick = event.target.closest('[data-sanction-pick]');
  if (sanctionPick) {
    const bar = document.querySelector('[data-member-sanction-bar]');
    const input = bar?.querySelector('[data-sanction-subject]');
    if (input) { input.value = sanctionPick.dataset.sanctionPick || ''; bar.scrollIntoView({block: 'start'}); bar.querySelector('[data-sanction-reason]')?.focus(); }
    return;
  }
  // 이의 신청 처리 — 받아들이면 그 제재를 풀고, 거절은 사유가 있어야 한다(서버가 한 번 더 확인).
  const appealAct = event.target.closest('[data-appeal-act]');
  if (appealAct) {
    const card = appealAct.closest('[data-appeal]');
    const reason = card?.querySelector('[data-appeal-reason]')?.value?.trim() || '';
    const status = card?.querySelector('[data-appeal-status]');
    const accept = appealAct.dataset.appealAct === 'accept';
    if (!accept && !reason) { if (status) status.textContent = t('admin.sanctions.decisionPlaceholder'); card?.querySelector('[data-appeal-reason]')?.focus(); return; }
    appealAct.disabled = true;
    const res = await read('/api/community/admin/sanction-appeals/' + encodeURIComponent(appealAct.dataset.appealId || '') + '/decide', {method: 'POST', body: JSON.stringify({accept, reason})});
    if (res.ok) { await renderSanctions(); return; }
    appealAct.disabled = false;
    if (status) status.textContent = res.payload?.error?.message || t('admin.sanctions.decideFailed');
    return;
  }
  // #2351 묶음 A: AI 확인 대기 처리 — 성공하면 그 항목만 캐시에서 빼고 다시 그린다(다시 읽지 않음). 실패면 줄을 남긴다.
  const aiAct = event.target.closest('[data-ai-act]');
  if (aiAct) {
    const row = aiAct.closest('[data-ai-review]');
    if (!row) return;
    const status = row.querySelector('[data-ai-status]');
    aiAct.disabled = true;
    const res = await read('/api/community/admin/ai-reviews/' + encodeURIComponent(row.dataset.targetType || '') + '/' + encodeURIComponent(row.dataset.targetId || '') + '/resolve', {method: 'POST', body: JSON.stringify({action: aiAct.dataset.aiAct})});
    if (res.ok) {
      aiReviewCache = { ...aiReviewCache, items: aiReviewCache.items.filter(item => !(item.targetType === row.dataset.targetType && item.targetId === row.dataset.targetId)) };
      aiReviewPage = Math.min(aiReviewPage, Math.max(1, Math.ceil(aiReviewCache.items.filter(item => !aiReviewFilter || item.targetType === aiReviewFilter).length / AI_REVIEW_PAGE_SIZE)));
      paintAiReviews(t('admin.aiReviews.processed'));
    } else {
      aiAct.disabled = false;
      if (status) status.textContent = failureLine(res, t('admin.aiReviews.failed'));
    }
    return;
  }
  const aiPageBtn = event.target.closest('[data-ai-page]');
  if (aiPageBtn) {
    aiReviewPage += aiPageBtn.dataset.aiPage === 'next' ? 1 : -1;
    if (aiReviewPage < 1) aiReviewPage = 1;
    paintAiReviews();
    return;
  }
  const tab = event.target.closest('[data-tab]');
  // #801가 단추에 data-cat·data-kind를 달면서도 이 처리가 dataset.tab만 읽어 '요청·사용 일지·신고' 탭이 고장·불편에 붙었다(2026-11-18).
  if (tab) { moreOpen = false; const filters = tabClickFilters(tab.dataset); navigate(tab.dataset.tab, null, filters); return; }
  // #655: '한눈에' 카드 — 그 조건이 열린 탭 주소로 이동한다(예: #board?status=pending).
  // #743: 답글 0·신고 대기·열린/닫힌 이슈도 조건을 주소로 남겨 그 탭을 걸러 연다.
  const ovCard = event.target.closest('[data-ov-view]');
  if (ovCard) {
    const view = ovCard.dataset.ovView;
    // #888: 고객 글 카드는 '의견' 탭(opinion)으로 연다 — 일지 요약 줄은 사용 일지 탭(#board?kind=journal).
    navigate(view, null, {status: ovCard.dataset.ovStatus || '', kind: view === 'board' ? 'opinion' : '', unanswered: ovCard.dataset.ovUnanswered === '1'});
    return;
  }
  // 유튜브 칸은 카드 아래 종류별 내역을 펼친다(다시 누르면 접힘) — 카드 안에는 상한 줄만 남겨 둔다.
  const youtubeCell = event.target.closest('[data-youtube-cell]');
  if (youtubeCell) {
    const detail = document.getElementById('stat-detail-youtube');
    if (detail) {
      detail.hidden = !detail.hidden;
      youtubeCell.classList.toggle('is-open', !detail.hidden);
    }
    return;
  }
  // #743: 갈 탭이 없는 카드(계정·트리·순간…)는 카드 아래 내역을 펼친다(다시 누르면 접힘).
  const statToggle = event.target.closest('[data-stat-toggle]');
  if (statToggle) {
    const key = statToggle.dataset.statToggle;
    const detail = document.getElementById('stat-detail-' + key);
    if (detail) {
      const open = detail.hidden;
      detail.hidden = !open;
      statToggle.setAttribute('aria-expanded', String(open));
      statToggle.classList.toggle('is-open', open);
    }
    return;
  }
  // #743: 걸러 본 탭에서 조건을 지운다(신고·고치는 일).
  const clearFilter = event.target.closest('[data-clear-filter]');
  if (clearFilter) { navigate(clearFilter.dataset.clearFilter, null, {}); return; }
  // #888: '의견' 탭 안의 갈래 칩(전체·고장·불편·요청). 고른 칩을 다시 누르면 '전체'로 푼다.
  const catTab = event.target.closest('[data-cat-tab]');
  if (catTab) {
    const next = (route.cat || '') === catTab.dataset.catTab ? '' : catTab.dataset.catTab;
    navigate('board', null, {status: route.status, kind: route.kind, cat: next});
    return;
  }
  // 탭 거르기(#570 2): 다시 누르면 해제한다. 상태는 주소(#board?status=..&kind=..)에 남는다.
  const statusTab = event.target.closest('[data-status-tab]');
  if (statusTab) {
    // 고른 칩을 다시 누르면 조건을 푼다(status=all — 칸 없는 값이라 그 종류의 모든 글이 보인다).
    const active = route.status || ALL_STATUS;
    const next = active === statusTab.dataset.statusTab ? ALL_STATUS : statusTab.dataset.statusTab;
    navigate('board', null, {status: next, kind: route.kind, cat: route.cat});
    return;
  }
  const kindTab = event.target.closest('[data-kind-tab]');
  if (kindTab) {
    const next = route.kind === kindTab.dataset.kindTab ? '' : kindTab.dataset.kindTab;
    navigate('board', null, {status: route.status, kind: next});
    return;
  }
  const fixBtn = event.target.closest('[data-fix-status]');
  if (fixBtn) {
    const res = await read('/api/admin/feedback/' + encodeURIComponent(fixBtn.dataset.fixStatus), {method: 'PATCH', body: JSON.stringify({status: 'fixed'})});
    if (res.ok) await render();
    return;
  }
  const open = event.target.closest('[data-open]');
  if (open && !event.target.closest('[data-persona]')) { navigate('feedback', open.dataset.open); return; }
  // #596: 고객 줄을 누르면 그 고객 일지를 날짜 내림차순으로 펼쳐 읽는다. 본문 줄바꿈 유지, 그날 의견 링크.
  // 운영센터 고객 정보(261116): 목록 줄 → 자세히 판. 줄에 subject 원문을 달지 않고 목록 순서로 찾는다.
  const custRow = event.target.closest('[data-cust-index]');
  if (custRow) {
    const entry = customerCache[Number(custRow.dataset.custIndex)];
    if (entry?.subjectId) navigate('customer', entry.subjectId);
    return;
  }
  if (event.target.closest('[data-back-customers]')) { navigate('customers'); return; }
  // #2528: 등급 정하기 — 서버가 관리자인지 판정하고 기록을 남긴다.
  const tierApply = event.target.closest('[data-tier-apply]');
  if (tierApply && route.view === 'customer' && route.id) {
    const tier = String(document.querySelector('[data-tier-select]')?.value ?? 'free');
    const note = document.querySelector('[data-tier-note]');
    const reason = String(document.querySelector('[data-tier-reason]')?.value ?? '').trim();
    tierApply.disabled = true;
    const res = await read('/api/admin/customers/' + encodeURIComponent(route.id) + '/tier', {method: 'PUT', body: JSON.stringify(reason ? {tier, reason} : {tier})});
    const message = tierResultText(res, tier);
    if (res.ok && res.payload?.ok) { await renderCustomerDetail(route.id); const fresh = document.querySelector('[data-tier-note]'); if (fresh) { fresh.textContent = message; fresh.dataset.state = 'ok'; } return; }
    tierApply.disabled = false;
    if (note) { note.textContent = message; note.dataset.state = 'error'; }
    return;
  }
  const persona = event.target.closest('[data-persona]');
  if (persona && persona.dataset.persona) { navigate('persona', persona.dataset.persona); return; }
  if (event.target.closest('[data-back]')) { navigate('board'); return; }
  if (event.target.closest('[data-back-list]')) { navigate('board'); return; }
  const replyKindBtn = event.target.closest('[data-reply-kind]');
  if (replyKindBtn) {
    replyKind = replyKindBtn.dataset.replyKind;
    document.querySelectorAll('[data-reply-kind]').forEach(btn => {
      const on = btn === replyKindBtn;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', String(on));
    });
    const note = document.querySelector('[data-reply-note]');
    if (note) note.hidden = replyKind !== 'customer';
    return;
  }
  const setStatus = event.target.closest('[data-set-status]');
  if (setStatus) {
    const res = await read('/api/admin/feedback/' + encodeURIComponent(route.id), {method: 'PATCH', body: JSON.stringify({status: setStatus.dataset.setStatus})});
    if (res.ok) {
      await renderDetail(route.id);
      const el = document.querySelector('[data-save-status]');
      if (el) el.textContent = statusChangeMessage(setStatus.dataset.setStatus);
    } else {
      const el = document.querySelector('[data-save-status]');
      if (el) el.textContent = failureLine(res, '상태를 바꾸지 못했어요');
    }
    return;
  }
  if (event.target.closest('[data-save]')) {
    const memo = document.querySelector('[data-memo]')?.value || '';
    // #636: 저장은 숫자만 — 앞의 '#'은 화면 표시일 뿐이다.
    const issue = normalizeIssueNumber(document.querySelector('[data-issue]')?.value || '');
    const res = await read('/api/admin/feedback/' + encodeURIComponent(route.id), {method: 'PATCH', body: JSON.stringify({memo, issueNumber: issue})});
    const el = document.querySelector('[data-save-status]');
    if (el) el.textContent = res.ok ? '저장했어요.' : (res.payload?.error?.message || '저장에 실패했어요.');
    return;
  }
  if (event.target.closest('[data-make-issue]')) {
    const post = (await read('/api/admin/feedback/' + encodeURIComponent(route.id))).payload?.feedback;
    if (post) {
      const ctx = post.context && typeof post.context === 'object' ? post.context : {};
      const env = [ctx.viewport && '화면 ' + ctx.viewport, ctx.theme && '테마 ' + ctx.theme, ctx.version && '앱 버전 ' + ctx.version].filter(Boolean).join(' · ');
      const body = `## 증상\n${post.body}\n\n## 화면\n- ${ctx.screen || '알 수 없음'}\n\n## 환경\n${env ? '- ' + env : '- (없음)'}\n\n> 고객 의견 창구에서 만든 글입니다. 보낸 계정·트리 내용은 넣지 않았습니다.`;
      // #564 4: 본문을 복사하는 대신 GitHub '새 이슈' 쓰기 화면을 연다. 제목·본문만 넣고 계정·트리 정보는 넣지 않는다.
      window.open(buildIssueUrl({title: post.displayTitle || '', body}), '_blank', 'noopener');
    }
    return;
  }
  if (event.target.closest('[data-persona-save]')) {
    const name = document.querySelector('[data-persona-name]')?.value || '';
    const intro = {};
    document.querySelectorAll('[data-intro]').forEach(el => { intro[el.dataset.intro] = el.value; });
    const res = await read('/api/admin/persona/' + encodeURIComponent(route.id), {method: 'PUT', body: JSON.stringify({name, intro})});
    const el = document.querySelector('[data-persona-status]');
    if (el) el.textContent = res.ok ? '소개를 저장했어요.' : (res.payload?.error?.message || '저장에 실패했어요.');
    return;
  }
});

// 사용 일지 탭의 고객 거르기(#888)·정렬(#2179) — 단추를 누르면 그 고객의 일지 또는 고른 정렬로 다시 그린다.
// 의견·신고 탭의 정렬 단추도 같은 방식이다.
document.addEventListener('click', (event) => {
  const sort = event.target.closest('[data-journal-sort]');
  if (sort) { journalSort = sort.dataset.journalSort === 'old' ? 'old' : 'new'; render(); return; }
  const boardSortBtn = event.target.closest('button[data-board-sort]');
  if (boardSortBtn) { boardSort = boardSortBtn.dataset.boardSort === 'old' ? 'old' : 'new'; render(); return; }
  const filter = event.target.closest('button[data-journal-filter]');
  if (filter) { journalFilterSubject = filter.dataset.journalFilter || ''; render(); return; }
});

// 의견 탭 정렬 드롭다운(select) — 고르면 그 정렬로 다시 그린다.
document.addEventListener('change', (event) => {
  const sort = event.target.closest('select[data-board-sort]');
  if (sort) { boardSort = sort.value === 'old' ? 'old' : 'new'; render(); }
});

document.addEventListener('submit', async (event) => {
  const form = event.target.closest('[data-reply-form]');
  if (!form) return;
  event.preventDefault();
  const body = form.querySelector('[name="body"]').value;
  const authorType = replyKind;
  const res = await read('/api/admin/feedback/' + encodeURIComponent(route.id) + '/reply', {method: 'POST', body: JSON.stringify({authorType, body})});
  if (res.ok) await renderDetail(route.id);
  else {
    const line = document.querySelector('.lt-reply-form ~ .lt-status');
    if (line) line.textContent = failureLine(res, '답글을 남기지 못했어요');
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && moreOpen) { moreOpen = false; head(); return; }
  if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('[data-open][role="button"]')) {
    event.preventDefault();
    navigate('feedback', event.target.dataset.open);
  }
});

// 주소가 바뀌면(뒤로 가기·앞으로 가기·직접 수정) 그 주소의 화면을 다시 그린다(#564 2).
// #2351 묶음 A: 종류 거르기 드롭다운 — 다시 읽지 않고 캐시만 다시 그린다.
document.addEventListener('change', (event) => {
  const select = event.target.closest?.('[data-ai-filter]');
  if (!select) return;
  aiReviewFilter = select.value || '';
  aiReviewPage = 1;
  paintAiReviews();
});

window.addEventListener('hashchange', () => { route = parseHash(location.hash); render(); });

await render();


