import { clickSmart } from './browser-runtime.mjs';
import { COMMUNITY_CARD_SELECTOR } from './community-read.mjs';
import { COMMUNITY_PREVIEW_CARD, COMMUNITY_PREVIEW_SELECTOR, COMMUNITY_VISIT_SOCIAL, closeCommunityPreview, revealReactionChipsInPage, waitForPreviewReactions } from './community-preview.mjs';
export { openCommunity, readCommunity, readPreviewReactions };

// #3074: 실패했을 때 마지막 요청·상태 코드·콘솔·주소를 남긴다 — 원인을 찾지 못한 실패를 다시 추측하지 않게.
// 기다리는 시간을 늘리거나 자동으로 다시 누르지 않는다.
async function failureEvidence(page, extra = {}) {
  try {
    const state = await page.evaluate(() => {
      const entries = performance.getEntriesByType('resource').slice(-8).map((entry) => ({
        name: String(entry.name || '').replace(location.origin, ''),
        status: entry.responseStatus || 0,
        kind: entry.initiatorType || ''
      }));
      const overlay = document.getElementById('lt-deploy-recovery');
      return {
        hash: location.hash,
        url: location.pathname + location.search,
        resources: entries,
        overlay: overlay ? String(overlay.textContent || '').trim().slice(0, 120) : '',
        cards: document.querySelectorAll('#community-list .community-card').length,
        panelOpen: !!document.querySelector('#community-panel')?.open,
        feedback: String(document.getElementById('community-feedback')?.textContent || '').trim().slice(0, 160)
      };
    });
    return { ...state, ...extra };
  } catch (error) {
    return { ...extra, evidenceError: String(error?.message || error).slice(0, 160) };
  }
}

async function openCommunity(page, opts) {
  await clickSmart(page, '#community-menu');
  const opened = await page
    .waitForFunction(() => {
      const dialog = document.querySelector('#community-panel');
      return !!dialog && dialog.open;
    }, null, { timeout: opts.timeout })
    .then(() => true)
    .catch(() => false);
  if (!opened) return { opened: false };
  // 목록이 준비됐는지는 고정 대기 대신 checkCommunity의 기한 있는 대기(waitForCommunityCards)가 본다.
  return { opened: true };
}

async function readCommunity(page) {
  return page.evaluate((cardSelector) => {
    const dialog = document.querySelector('#community-panel');
    const feedback = dialog.querySelector('#community-feedback')?.textContent?.trim() || '';
    const previewMeta = dialog.querySelector('#community-preview .community-preview-meta')?.textContent?.trim() || null;
    const cards = [...dialog.querySelectorAll(cardSelector)].map((card) => {
      const group = card.querySelector('.community-reaction-group');
      const reactions = [...(group ? group.querySelectorAll('button.community-reaction[data-reaction-kind]') : [])]
        .map((b) => ({ kind: b.dataset.reactionKind, label: b.textContent.trim(), pressed: b.getAttribute('aria-pressed') }));
      const favorite = [...card.querySelectorAll('button.community-mini[aria-pressed]')]
        .find((b) => !b.classList.contains('community-reaction'));
      return {
        title: card.querySelector('h3')?.textContent?.trim() || '',
        subject: card.querySelector('.community-subject')?.textContent?.trim() || '',
        meta: card.querySelector('.community-muted')?.textContent?.trim() || '',
        reactions,
        favorite: favorite ? { label: favorite.textContent.trim(), pressed: favorite.getAttribute('aria-pressed') } : null,
        hasCommentCount: !!card.querySelector('[data-comment-count], .community-comment-count, [data-comments]'),
        hasLastActivity: !!card.querySelector('[data-last-activity], .community-last-activity, [data-activity]')
      };
    });
    return { feedback, previewMeta, cards };
  }, COMMUNITY_CARD_SELECTOR);
}

// 방문 화면을 떠나 둘러보기 목록으로 돌아간다. 뒤따르는 화면 크기·겹침 검사가 검사 시작 때와 같은 첫 화면을 보게 한다.
async function restoreCommunityList(page) {
  await page.evaluate(() => { if (!location.hash.startsWith('#explore')) location.hash = '#explore'; }).catch(() => {});
  await clickSmart(page, '#community-menu');
  return page.waitForFunction(() => {
    const dialog = document.querySelector('#community-panel');
    return !!(dialog && dialog.open);
  }, null, { timeout: 10000 }).then(() => true).catch(() => false);
}

// 카드 하나를 열어(읽기만) 방문 화면의 반응 7종을 세고, 끝나면 창을 닫고 목록으로 돌아온다.
// 반응·댓글·즐겨찾기 단추는 누르지 않는다 — 운영 DB에 남는 쓰기다.
async function readPreviewReactions(page, opts) {
  const clicked = await clickSmart(page, COMMUNITY_PREVIEW_CARD);
  if (!clicked) return { opened: false, reason: '카드를 누르지 못함' };
  // #1443 3단계: 카드는 방문 화면(#visit/…)으로 들어가고, 반응 창은 그 화면의 '댓글·반응' 단추가 연다.
  const visited = await page.waitForFunction((selector) => {
    return location.hash.startsWith('#visit/') && !!document.querySelector(selector);
  }, COMMUNITY_VISIT_SOCIAL, { timeout: opts.timeout }).then(() => true).catch(() => false);
  if (!visited) {
    const evidence = await failureEvidence(page, { clicked, stage: 'visit-not-opened' });
    await restoreCommunityList(page).catch(() => {});
    return { opened: false, reason: `${opts.timeout}ms 안에 방문 화면(#visit/…)이 열리지 않음`, evidence };
  }
  await clickSmart(page, COMMUNITY_VISIT_SOCIAL);
  const opened = await page.waitForFunction((selector) => {
    const preview = document.querySelector(selector);
    return !!(preview && preview.open === true);
  }, COMMUNITY_PREVIEW_SELECTOR, { timeout: opts.timeout }).then(() => true).catch(() => false);
  if (!opened) {
    await closeCommunityPreview(page).catch(() => {});
    await restoreCommunityList(page).catch(() => {});
    return { opened: false, reason: `${opts.timeout}ms 안에 방문 화면의 댓글·반응 창이 열리지 않음` };
  }
  // 창의 칩은 열린 뒤에 그려진다 — ♡ 단추가 나타난 뒤에 펼침 경로(오른쪽 누름)를 부른다.
  const heartReady = await page.waitForFunction(() => {
    return !!document.querySelector('#community-preview [data-reaction-kind="heart"]');
  }, null, { timeout: opts.timeout }).then(() => true).catch(() => false);
  const revealed = heartReady ? await page.evaluate(revealReactionChipsInPage).catch(() => false) : false;
  const waited = await waitForPreviewReactions(page, { timeout: opts.timeout });
  const closed = await closeCommunityPreview(page);
  const restored = await restoreCommunityList(page).catch(() => false);
  return {
    opened: true,
    heartReady,
    revealed,
    restored,
    settled: waited.settled,
    timedOut: waited.timedOut,
    waitedMs: waited.waitedMs,
    state: waited.state,
    closed: closed.closed,
    closeHow: closed.how
  };
}
