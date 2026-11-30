// 공개 트리 카드 목록 읽기(운영 배포 직후 검사).
// 카드는 public/v41/community-panel.mjs의 card()가 #community-list 안에
// <button class="community-card">로 그린다. 태그 이름은 바뀔 수 있으므로 태그를 박지 않고
// 목록 컨테이너 안의 .community-card 요소를 센다(public/v41/shell/stage-loading.mjs도 같은 식을 쓴다).

export const COMMUNITY_CARD_SELECTOR = '#community-list .community-card';

// community-panel.mjs의 message()가 내는 '불러오는 중' 안내 조각.
export const COMMUNITY_LOADING_TEXT = '불러오는 중';

// 페이지 안에서 실행하는 상태 읽기. Playwright가 이 함수를 직렬화해 넘기므로 바깥 값을 쓰지 않는다.
// - cards: 목록 컨테이너 안의 카드 요소 수
// - loading: '불러오는 중' 안내가 화면에 보이는 중인가(message()는 안내를 보일 때만 hidden을 푼다)
// - busy: 아직 판정할 때가 아닌가 — 카드도 없고, 결과 문장도 아직 없음
export function communityStateInPage() {
  const list = document.getElementById('community-list');
  const cards = list ? list.querySelectorAll('.community-card') : [];
  const feedbackEl = document.getElementById('community-feedback');
  const feedback = feedbackEl ? String(feedbackEl.textContent || '').trim() : '';
  const loading = !!feedbackEl && !feedbackEl.hidden && /불러오는 중/.test(feedback);
  const busy = !cards.length && (loading || !feedback);
  return { cards: cards.length, loading, busy, feedback };
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// '불러오는 중' 안내가 사라지거나 카드가 나타날 때까지 기한 안에서 기다린다.
// 기한이 지나면 settled=false 로 돌려주고, 부르는 쪽이 실패로 판정한다(고정 대기로 대신하지 않는다).
export async function waitForCommunityCards(page, { timeout = 45000, pollMs = 200, sleep = defaultSleep, now = Date.now } = {}) {
  const startedAt = now();
  let state = await page.evaluate(communityStateInPage).catch(() => null);
  for (;;) {
    if (state && !state.busy) {
      return { settled: true, timedOut: false, waitedMs: now() - startedAt, state };
    }
    if (now() - startedAt >= timeout) {
      return {
        settled: false,
        timedOut: true,
        waitedMs: now() - startedAt,
        state: state || { cards: 0, loading: false, busy: true, feedback: '' }
      };
    }
    await sleep(pollMs);
    state = await page.evaluate(communityStateInPage).catch(() => null);
  }
}
