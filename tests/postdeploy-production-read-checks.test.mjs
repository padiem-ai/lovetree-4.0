// 운영 배포 직후 읽기 검사 세 곳의 계약(#1760 후속).
// ① 둘러보기 카드 수: 카드는 public/v41/community-panel.mjs가 #community-list 안에 그리는
//    <button class="community-card">다. 검사기는 article만 세고 고정 600ms만 기다려 늘 "카드 0개"였다.
// ② 로그인 세션 확인: 로그아웃 프로필에서는 계정 확인 경로가 401인 것이 정상인데 200만 통과로 봤다.
// ③ 반응 7종: #657 이후 반응은 카드가 아니라 카드를 연 창에 있고, #1443 3단계(80237917) 이후 그 창은
//    방문 화면(#visit/…)의 '댓글·반응' 단추가 연다. 검사기는 목록 카드만 보고 늘 0종이었다.
// 세 계약이 되돌아가면 이 시험이 실패한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import {
  COMMUNITY_CARD_SELECTOR, COMMUNITY_LOADING_TEXT, communityStateInPage, waitForCommunityCards
} from '../tools/postdeploy/community-read.mjs';
import { SESSION_PROBE_PATHS, judgeSessionProbe } from '../tools/postdeploy/session-probe.mjs';
import {
  COMMUNITY_PREVIEW_CARD, COMMUNITY_PREVIEW_SELECTOR, COMMUNITY_VISIT_SOCIAL, REACTION_KINDS, REACTION_LABELS,
  closeCommunityPreview, communityPreviewStateInPage, reactionLabelOk, revealReactionChipsInPage, waitForPreviewReactions
} from '../tools/postdeploy/community-preview.mjs';
import KO from '../public/v41/i18n/ko.mjs';
const HEADER = readFileSync(new URL('../public/v41/shell/header.mjs', import.meta.url), 'utf8');

const COMMUNITY = readFileSync(new URL('../tools/postdeploy/community-screen.mjs', import.meta.url), 'utf8');
const TOOL = [COMMUNITY, readFileSync(new URL('../tools/postdeploy/postdeploy.mjs', import.meta.url), 'utf8')].join('\n');
const PANEL = readFileSync(new URL('../public/v41/community-panel.mjs', import.meta.url), 'utf8');
const STAGE_LOADING = readFileSync(new URL('../public/v41/shell/stage-loading.mjs', import.meta.url), 'utf8');

// 페이지 안에서 도는 communityStateInPage를 작은 가짜 문서로 실행한다.
function pageState({ cards = 0, feedback = '', hidden = false, empty = false } = {}) {
  const list = {
    querySelectorAll: () => Array.from({ length: cards }, (_, index) => ({ index })),
    querySelector: (selector) => (empty && selector === '.community-empty' ? {} : null)
  };
  const feedbackEl = { textContent: feedback, hidden };
  return runInNewContext(`(${communityStateInPage.toString()})()`, {
    document: {
      getElementById: (id) => (id === 'community-list' ? list : id === 'community-feedback' ? feedbackEl : null)
    }
  });
}

function fakePage(states) {
  let index = 0;
  return {
    calls: 0,
    async evaluate() {
      this.calls += 1;
      const state = states[Math.min(index, states.length - 1)];
      index += 1;
      return state;
    }
  };
}

const LOADING = { cards: 0, loading: true, busy: true, empty: false, feedback: '공개 트리를 불러오는 중이에요.' };
const LOADED = { cards: 4, loading: false, busy: false, empty: false, feedback: '공개된 트리 4개를 찾았어요.' };

test('카드 수: 태그가 아니라 #community-list 안의 .community-card 를 센다', () => {
  assert.equal(COMMUNITY_CARD_SELECTOR, '#community-list .community-card');
  assert.equal(COMMUNITY_LOADING_TEXT, '불러오는 중');
  // 실제 마크업: 카드는 article 이 아니라 button(같은 이름 카드만 div + 덮개 단추 — #2504)이고, 목록 컨테이너 id는 community-list 다.
  assert.match(PANEL, /'community-card'/);
  assert.doesNotMatch(PANEL, /el\('article','community-card'\)/);
  assert.match(PANEL, /querySelector\('#community-list'\)/);
  // 제품 화면 코드도 같은 식으로 카드를 기다린다 — 검사기만 다른 식을 쓰지 않게 한다.
  assert.match(STAGE_LOADING, /#community-list \.community-card/);
  // 목록 안의 카드 세 장을 센다.
  assert.equal(pageState({ cards: 3, feedback: '공개된 트리 3개를 찾았어요.', hidden: true }).cards, 3);
  // '불러오는 중'은 문구로 가린다. message()는 걸러 보기 없이 그리는 동안 안내 줄을 hidden으로 접으므로
  // hidden을 보면 안내가 사라진 것으로 잘못 읽고 카드가 오기 전에 센다(운영 실행에서 확인).
  assert.equal(pageState({ feedback: '공개 트리를 불러오는 중이에요.' }).loading, true);
  assert.equal(pageState({ feedback: '공개 트리를 불러오는 중이에요.', hidden: true }).loading, true);
  assert.equal(pageState({ feedback: '공개된 트리 12개를 찾았어요.', hidden: true }).loading, false);
  // 결과가 0개라 빈 칸이 그려지면 다 불러온 것이다.
  assert.equal(pageState({ empty: true }).busy, false);
  // 옛 선택자(article)가 도구에 남아 있지 않고, 기다림은 기한 있는 도우미를 쓴다.
  assert.doesNotMatch(TOOL, /article\.community-card/);
  assert.match(TOOL, /const waited = await waitForCommunityCards\(page, \{ timeout: opts\.timeout \}\);/);
  const OPEN_COMMUNITY = COMMUNITY.slice(COMMUNITY.indexOf('async function openCommunity'), COMMUNITY.indexOf('async function readCommunity'));
  assert.doesNotMatch(OPEN_COMMUNITY, /sleep\(/, '대화상자를 연 뒤 고정 대기로 버티지 않는다');
});

test('늦게 오는 응답: 불러오는 중이면 기다렸다가 카드가 나타난 뒤 센다', async () => {
  const page = fakePage([LOADING, LOADING, LOADING, LOADED]);
  // 기다린 시간은 벽시계로 재지 않는다. setTimeout(5) 세 번의 실제 경과는 14ms 로도 잨혀
  // 운영 CI(Linux)에서 이 줄이 한 번 떨어졌다(2026-12-04, main 03f29f34: '기다린 시간 14ms').
  // 도우미가 이미 받는 sleep·now 를 넘겨, 잠든 시간과 잰 시간을 같은 조건으로 묶는다.
  const clock = { at: 0 };
  const slept = [];
  const waited = await waitForCommunityCards(page, {
    timeout: 500,
    pollMs: 5,
    sleep: async (ms) => { slept.push(ms); await new Promise((resolve) => setTimeout(resolve, ms)); clock.at += ms; },
    now: () => clock.at
  });
  assert.equal(waited.settled, true);
  assert.equal(waited.timedOut, false);
  assert.equal(waited.state.cards, 4);
  assert.equal(page.calls, 4, '카드가 나타날 때까지 다시 읽는다');
  assert.deepEqual(slept, [5, 5, 5], '카드가 나타나기 전 세 번을 pollMs 만큼 기다렸다');
  assert.equal(waited.waitedMs, 15, `기다린 시간 ${waited.waitedMs}ms`);
});

test('기한이 지나면 실패다: 불러오는 중이 계속되면 settled=false 로 돌려준다', async () => {
  const page = fakePage([LOADING]);
  const waited = await waitForCommunityCards(page, { timeout: 40, pollMs: 5 });
  assert.equal(waited.settled, false);
  assert.equal(waited.timedOut, true);
  assert.equal(waited.state.cards, 0);
  assert.ok(page.calls >= 2, '기한 안에서 여러 번 확인한다');
  // 기한 초과는 경고가 아니라 실패로 남긴다.
  assert.match(TOOL, /if \(!waited\.settled\) \{\n\s+record\('community-cards', 'community', 'fail',/);
});

test('결과 문장이 오면 카드 0개라도 기한을 기다리지 않는다', async () => {
  const empty = { cards: 0, loading: false, busy: false, feedback: '아직 보여 줄 공개 트리가 없어요.' };
  const page = fakePage([empty]);
  const waited = await waitForCommunityCards(page, { timeout: 500, pollMs: 5 });
  assert.equal(waited.settled, true);
  assert.equal(waited.timedOut, false);
  assert.equal(waited.state.cards, 0);
  assert.equal(page.calls, 1);
});

test('로그아웃 세션: 401을 기대값으로 보고 통과시킨다', () => {
  assert.deepEqual(SESSION_PROBE_PATHS, ['/api/account', '/api/lovetree/account', '/api/session', '/api/workspace']);
  const verdict = judgeSessionProbe({
    loggedIn: false,
    probe: {
      '/api/account': { status: 401 },
      '/api/lovetree/account': { status: 401 },
      '/api/session': { status: 401 },
      '/api/workspace': { status: 401 }
    }
  });
  assert.equal(verdict.status, 'pass');
  assert.match(verdict.detail, /401/);
});

test('로그인 세션 판정은 예전 그대로: 200·204만 통과, 아니면 경고', () => {
  const ok = judgeSessionProbe({ loggedIn: true, probe: { '/api/account': { status: 200 } } });
  assert.equal(ok.status, 'pass');
  assert.equal(ok.detail, '로그인 세션 응답 확인');
  const noContent = judgeSessionProbe({ loggedIn: true, probe: { '/api/session': { status: 204 } } });
  assert.equal(noContent.status, 'pass');
  const notSeen = judgeSessionProbe({ loggedIn: true, probe: { '/api/account': { status: 401 } } });
  assert.equal(notSeen.status, 'warn');
  assert.equal(notSeen.detail, '계정 확인 경로에서 200을 못 봄(비로그인일 수 있음)');
});

// 페이지 안에서 도는 미리보기 상태 읽기를 작은 가짜 미리보기로 실행한다.
function previewState({ open = true, kinds = [] } = {}) {
  const chips = kinds.map((kind) => ({
    dataset: { reactionKind: kind },
    textContent: ` ${REACTION_LABELS[kind]} `,
    getAttribute: () => 'false'
  }));
  const preview = {
    open,
    querySelectorAll: (selector) => (selector === '[data-reaction-kind]' ? chips : []),
    querySelector: (selector) => (selector === '.community-reaction-group' ? {} : null)
  };
  return runInNewContext(`(${communityPreviewStateInPage.toString()})()`, {
    document: { querySelector: (selector) => (selector === '#community-preview' ? preview : null) }
  });
}

test('반응 7종: 카드가 아니라 카드를 연 미리보기에서 센다', () => {
  assert.equal(REACTION_KINDS.length, 7);
  assert.deepEqual([...REACTION_KINDS].sort(), ['angry', 'heart', 'laugh', 'like', 'love', 'sad', 'wow']);
  // 반응 이름은 제품 표기(public/v41/community-panel.mjs)와 같아야 한다.
  assert.deepEqual(Object.keys(REACTION_LABELS).sort(), [...REACTION_KINDS].sort());
  assert.equal(REACTION_LABELS.wow, '놀람');
  assert.match(PANEL, /const kinds=\['heart','like','love','laugh','wow','sad','angry'\]/);
  // 반응 이름은 사전(explore.reaction.*)에 있다 — 한국어 사전값이 검사기 표기와 같은지 본다.
  assert.equal(KO['explore.reaction.wow'], REACTION_LABELS.wow);
  assert.equal(COMMUNITY_PREVIEW_SELECTOR, '#community-preview');
  assert.equal(COMMUNITY_PREVIEW_CARD, COMMUNITY_CARD_SELECTOR);
  const state = previewState({ kinds: REACTION_KINDS });
  assert.equal(state.open, true);
  assert.equal(state.group, true);
  assert.deepEqual([...state.kinds].sort(), [...REACTION_KINDS].sort());
  // 미리보기가 닫혀 있으면 아무것도 세지 않는다.
  assert.equal(previewState({ open: false }).open, false);
  // 흐름: 카드 하나를 눌러 열고 → 칩을 펼쳐 기한 안에서 기다리고 → 닫는다. 반응은 누르지 않는다.
  const READ = COMMUNITY.slice(COMMUNITY.indexOf('async function readPreviewReactions'));
  assert.match(READ, /clickSmart\(page, COMMUNITY_PREVIEW_CARD\)/);
  // #1443 3단계: 카드는 방문 화면(#visit/…)으로 가고, 그 화면의 '댓글·반응' 단추가 창을 연다.
  assert.equal(COMMUNITY_VISIT_SOCIAL, '#lt-visitor-social');
  assert.match(HEADER, /social\.id='lt-visitor-social'/);
  assert.match(READ, /location\.hash\.startsWith\('#visit\/'\)/);
  assert.match(READ, /clickSmart\(page, COMMUNITY_VISIT_SOCIAL\)/);
  assert.match(READ, /restoreCommunityList\(page\)/, '끝나면 둘러보기 목록으로 돌아온다');
  assert.match(READ, /revealReactionChipsInPage/);
  assert.match(READ, /waitForPreviewReactions\(page, \{ timeout: opts\.timeout \}\)/);
  assert.match(READ, /const closed = await closeCommunityPreview\(page\);/);
  assert.doesNotMatch(READ, /\.click\(/, '미리보기 안의 반응·댓글·즐겨찾기 단추를 누르지 않는다');
  assert.match(TOOL, /const preview = await readPreviewReactions\(page, opts\);/);
  assert.match(TOOL, /record\('reaction-buttons-7', 'community', kindsOk \? 'pass' : 'fail'/);
});

test('펼침은 오른쪽 누름(contextmenu) 경로다 — 반응을 고르지 않는다', () => {
  const events = [];
  const main = {
    dispatchEvent(event) { events.push(event.type); return true; },
    click() { throw new Error('반응을 누르면 안 된다'); }
  };
  const result = runInNewContext(`(${revealReactionChipsInPage.toString()})()`, {
    document: { querySelector: () => main },
    MouseEvent: class { constructor(type, init) { this.type = type; this.bubbles = init && init.bubbles; this.cancelable = init && init.cancelable; } }
  });
  assert.equal(result, true);
  assert.deepEqual(events, ['contextmenu']);
});

test('미리보기 칩이 늦게 펼쳐져도 기한 안에서 기다린다', async () => {
  const empty = { open: true, kinds: [], chips: [], group: true };
  const ready = { open: true, kinds: REACTION_KINDS, chips: [], group: true };
  const page = fakePage([empty, empty, ready]);
  const waited = await waitForPreviewReactions(page, { timeout: 500, pollMs: 5 });
  assert.equal(waited.settled, true);
  assert.equal(waited.timedOut, false);
  assert.equal(page.calls, 3, '칩이 나타날 때까지 다시 읽는다');
  const stuck = fakePage([empty]);
  const late = await waitForPreviewReactions(stuck, { timeout: 40, pollMs: 5 });
  assert.equal(late.settled, false);
  assert.equal(late.timedOut, true);
});

test('미리보기가 안 열리면 실패다', () => {
  const closed = previewState({ open: false });
  assert.equal(closed.open, false);
  assert.equal(closed.kinds.length, 0);
  assert.match(TOOL, /if \(!opened\) \{\n\s+await closeCommunityPreview\(page\)/);
  assert.match(TOOL, /!preview\.opened/);
  assert.match(TOOL, /방문 화면의 댓글·반응 창을 열지 못해 반응 7종을 확인하지 못함/);
});

test('미리보기를 연 뒤 닫아 다음 검사에 영향이 없게 한다', async () => {
  const page = {
    calls: [],
    async evaluate(fn, arg) {
      this.calls.push(arg);
      return this.calls.length === 1 ? 'close-button' : false;
    }
  };
  const result = await closeCommunityPreview(page);
  assert.equal(result.closed, true);
  assert.equal(result.how, 'close-button');
  assert.equal(page.calls[0], COMMUNITY_PREVIEW_SELECTOR);
  assert.match(PANEL, /community-preview-close/);
  assert.match(TOOL, /record\('community-preview-close', 'community', preview\.closed \? 'pass' : 'fail'/);
});

test('반응 수 표기: 3 미만은 라벨만, 3 이상은 숫자', () => {
  assert.equal(reactionLabelOk('공감'), true);
  assert.equal(reactionLabelOk('✓ 사랑 5'), true);
  assert.equal(reactionLabelOk('사랑 2'), false);
  assert.equal(reactionLabelOk(''), false);
  assert.equal(reactionLabelOk('대단 5'), false, '제품에 없는 이름은 통과시키지 않는다');
});

test('검사를 빼지 않는다: 로그아웃인데 401이 없으면 경고로 남긴다', () => {
  const verdict = judgeSessionProbe({
    loggedIn: false,
    probe: { '/api/account': { status: 500 }, '/api/session': { error: 'boom' } }
  });
  assert.equal(verdict.status, 'warn');
  assert.match(verdict.detail, /\/api\/account 500/);
  // 도구는 같은 검사 id로 남기고, 로그인 여부를 판정에 넘긴다.
  assert.match(TOOL, /record\('session-probe', 'auth', verdict\.status, verdict\.detail/);
  assert.match(TOOL, /const probeLoggedIn = await sessionLoggedIn\(page, Math\.min\(opts\.timeout, 10000\)\)/);
});
