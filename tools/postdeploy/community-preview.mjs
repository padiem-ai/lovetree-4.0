// 둘러보기 카드의 반응 읽기(운영 배포 직후 검사).
// #657 이후 반응 단추는 목록 카드가 아니라 카드를 연 창(#community-preview)에 있다.
// #1443 3단계(80237917) 이후 목록 카드는 옛 미리보기 창을 바로 열지 않고 방문 화면(#visit/…)으로
// 들어가며, 그 화면의 '댓글·반응' 단추(#lt-visitor-social)가 같은 창(#community-preview)을 연다.
// 검사기는 카드 하나를 열고(읽기만) 방문 화면의 반응 창에서 반응 7종을 센 뒤 창을 닫고 목록으로 돌아온다.
// 반응·댓글·즐겨찾기는 누르지 않는다 — 운영 DB에 남는 쓰기다.

import { COMMUNITY_CARD_SELECTOR } from './community-read.mjs';

export const COMMUNITY_PREVIEW_SELECTOR = '#community-preview';
// 첫 카드: 목록 컨테이너 안의 첫 .community-card(카드 선택식은 community-read.mjs 한 벌).
export const COMMUNITY_PREVIEW_CARD = COMMUNITY_CARD_SELECTOR;
export const COMMUNITY_PREVIEW_CLOSE = '#community-preview .community-preview-close';
// 방문 화면(#visit/…)에서 댓글·반응 창을 여는 단추(public/v41 방문 화면이 그리는 단추 id).
export const COMMUNITY_VISIT_SOCIAL = '#lt-visitor-social';

// public/v41/community-panel.mjs의 reactionButtons()가 펼치는 종류·이름과 같다.
export const REACTION_KINDS = ['heart', 'like', 'love', 'laugh', 'wow', 'sad', 'angry'];
export const REACTION_LABELS = { heart: '공감', like: '좋아요', love: '사랑', laugh: '웃음', wow: '놀람', sad: '슬픔', angry: '화남' };

// 페이지 안에서 실행하는 미리보기 상태 읽기. Playwright가 이 함수를 직렬화해 넘기므로 바깥 값을 쓰지 않는다.
export function communityPreviewStateInPage() {
  const preview = document.querySelector('#community-preview');
  const open = !!(preview && preview.open === true);
  const chips = [...(preview ? preview.querySelectorAll('[data-reaction-kind]') : [])].map((button) => ({
    kind: button.dataset.reactionKind || '',
    label: String(button.textContent || '').trim(),
    pressed: button.getAttribute('aria-pressed')
  }));
  return { open, kinds: chips.map((chip) => chip.kind), chips, group: !!(preview && preview.querySelector('.community-reaction-group')) };
}

// 기본 줄의 ♡(공감) 단추를 길게 누르거나 오른쪽 누를 때 제품이 부르는 펼침 경로를 그대로 부른다.
// 반응을 고르는 것이 아니라 7종 칩을 보이게만 한다(서버 쓰기 없음).
export function revealReactionChipsInPage() {
  const main = document.querySelector('#community-preview [data-reaction-kind="heart"]');
  if (!main) return false;
  main.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  return true;
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// 미리보기에서 반응 7종이 보일 때까지 기한 안에서 기다린다. 기한이 지나면 settled=false 로 돌려준다.
export async function waitForPreviewReactions(page, { timeout = 45000, pollMs = 150, sleep = defaultSleep, now = Date.now } = {}) {
  const startedAt = now();
  let state = await page.evaluate(communityPreviewStateInPage).catch(() => null);
  for (;;) {
    if (state && state.kinds.length >= REACTION_KINDS.length) {
      return { settled: true, timedOut: false, waitedMs: now() - startedAt, state };
    }
    if (now() - startedAt >= timeout) {
      return { settled: false, timedOut: true, waitedMs: now() - startedAt, state: state || { open: false, kinds: [], chips: [], group: false } };
    }
    await sleep(pollMs);
    state = await page.evaluate(communityPreviewStateInPage).catch(() => null);
  }
}

// 미리보기를 닫아 뒤따르는 검사가 가려지지 않게 한다. 닫기 단추가 듣지 않으면 dialog.close()로 한 번 더 닫는다.
export async function closeCommunityPreview(page, { timeout = 5000, pollMs = 100, sleep = defaultSleep, now = Date.now } = {}) {
  const how = await page.evaluate((selector) => {
    const preview = document.querySelector(selector);
    if (!preview) return 'missing';
    const close = preview.querySelector('.community-preview-close');
    if (close) {
      close.click();
      return 'close-button';
    }
    if (typeof preview.close === 'function') {
      preview.close();
      return 'dialog-close';
    }
    return 'no-close-control';
  }, COMMUNITY_PREVIEW_SELECTOR).catch(() => 'error');
  const startedAt = now();
  let forced = false;
  for (;;) {
    const open = await page.evaluate((selector) => {
      const preview = document.querySelector(selector);
      return !!(preview && preview.open === true);
    }, COMMUNITY_PREVIEW_SELECTOR).catch(() => null);
    if (open === false) return { closed: true, how: forced ? `${how}+dialog-close` : how };
    if (!forced && now() - startedAt >= Math.min(1000, Math.floor(timeout / 2))) {
      await page.evaluate((selector) => {
        const preview = document.querySelector(selector);
        if (preview && typeof preview.close === 'function') preview.close();
      }, COMMUNITY_PREVIEW_SELECTOR).catch(() => {});
      forced = true;
    }
    if (now() - startedAt >= timeout) return { closed: false, how: forced ? `${how}+dialog-close` : how };
    await sleep(pollMs);
  }
}

// 미리보기 반응 칩의 수 표기 규칙(#824 결정 7): 3 미만은 라벨만, 3 이상은 `라벨 N`.
export function reactionLabelOk(text) {
  const clean = String(text || '').replace(/^✓\s*/, '').trim();
  const match = /^(\S+?)(?:\s+(\d+))?$/.exec(clean);
  if (!match) return false;
  if (!Object.values(REACTION_LABELS).includes(match[1])) return false;
  return match[2] === undefined || Number(match[2]) >= 3;
}
