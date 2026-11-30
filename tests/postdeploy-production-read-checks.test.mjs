// 운영 배포 직후 읽기 검사 두 곳의 계약(#1760 후속).
// ① 둘러보기 카드 수: 카드는 public/v41/community-panel.mjs가 #community-list 안에 그리는
//    <button class="community-card">다. 검사기는 article만 세고 고정 600ms만 기다려 늘 "카드 0개"였다.
// ② 로그인 세션 확인: 로그아웃 프로필에서는 계정 확인 경로가 401인 것이 정상인데 200만 통과로 봤다.
// 두 계약이 되돌아가면 이 시험이 실패한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import {
  COMMUNITY_CARD_SELECTOR, COMMUNITY_LOADING_TEXT, communityStateInPage, waitForCommunityCards
} from '../tools/postdeploy/community-read.mjs';
import { SESSION_PROBE_PATHS, judgeSessionProbe } from '../tools/postdeploy/session-probe.mjs';

const TOOL = readFileSync(new URL('../tools/postdeploy/postdeploy.mjs', import.meta.url), 'utf8');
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
  // 실제 마크업: 카드는 article 이 아니라 button 이고, 목록 컨테이너 id는 community-list 다.
  assert.match(PANEL, /el\('button','community-card'\)/);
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
  const OPEN_COMMUNITY = TOOL.slice(TOOL.indexOf('async function openCommunity'), TOOL.indexOf('async function readCommunity'));
  assert.doesNotMatch(OPEN_COMMUNITY, /sleep\(/, '대화상자를 연 뒤 고정 대기로 버티지 않는다');
});

test('늦게 오는 응답: 불러오는 중이면 기다렸다가 카드가 나타난 뒤 센다', async () => {
  const page = fakePage([LOADING, LOADING, LOADING, LOADED]);
  const waited = await waitForCommunityCards(page, { timeout: 500, pollMs: 5 });
  assert.equal(waited.settled, true);
  assert.equal(waited.timedOut, false);
  assert.equal(waited.state.cards, 4);
  assert.equal(page.calls, 4, '카드가 나타날 때까지 다시 읽는다');
  assert.ok(waited.waitedMs >= 15, `기다린 시간 ${waited.waitedMs}ms`);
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
