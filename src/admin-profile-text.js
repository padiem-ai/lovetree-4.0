// #2824 D: 운영센터 '신고' 탭의 한마디 숨김 칸 — 회원 id로 그 사람의 한마디를 보고, 숨기거나 다시 보인다.
// 서버 길: GET·PUT /api/community/admin/people/:subjectId/profile-visibility (관리자 전용, 바꿀 때 처리 기록을 남긴다).
// 모양은 '순간 바로 숨기기'·'제재' 칸과 같은 카드(.lt-card·.lt-field·.lt-actions). 문구는 사전(t)으로만 — ko 원본 키와 en.
import { t } from '../public/v41/i18n/index.mjs';
import { escapeText } from './admin-view.js';

export const PROFILE_TEXT_SUBJECT = /^[A-Za-z0-9_-]{1,128}$/;
export const profileTextPath = subjectId => '/api/community/admin/people/' + encodeURIComponent(subjectId) + '/profile-visibility';

/** 칸 HTML — 회원 id·사유 입력, 보기·숨기기·보이기 단추, 지금 한마디 줄, 결과 줄. */
export function profileTextBarHtml({ subjectId = '' } = {}) {
  return `<section class="lt-card" data-profile-text-bar>
    <h2 class="lt-h2">${escapeText(t('admin.profileText.title'))}</h2>
    <p class="lt-post-meta">${escapeText(t('admin.profileText.note'))}</p>
    <label class="lt-field">${escapeText(t('admin.sanctions.subject'))}<input data-profile-text-subject maxlength="128" value="${escapeText(subjectId)}" placeholder="${escapeText(t('admin.sanctions.subject'))}"></label>
    <label class="lt-field">${escapeText(t('admin.sanctions.reason'))}<input data-profile-text-reason maxlength="500" placeholder="${escapeText(t('admin.profileText.reasonPlaceholder'))}"></label>
    <div class="lt-actions">
      <button type="button" class="lt-btn" data-profile-text-act="view">${escapeText(t('admin.profileText.view'))}</button>
      <button type="button" class="lt-btn" data-profile-text-act="hide">${escapeText(t('admin.profileText.hide'))}</button>
      <button type="button" class="lt-btn" data-profile-text-act="show">${escapeText(t('admin.profileText.show'))}</button>
    </div>
    <p class="lt-post-meta" data-profile-text-current></p>
    <p class="lt-status" data-profile-text-status role="status"></p>
  </section>`;
}

/** 지금 한마디 한 줄(보기 응답 → 글). 없으면 '쓴 한마디 없음'. */
export function profileTextCurrentLine(profile) {
  if (!profile || typeof profile !== 'object') return '';
  const state = profile.hidden ? t('admin.profileText.stateHidden') : t('admin.profileText.stateShown');
  return profile.bio ? t('admin.profileText.current', { bio: profile.bio, state }) : t('admin.profileText.empty');
}

/** 숨기기·보이기 응답 → 결과 한 줄. */
export function profileTextResultLine(res, hidden) {
  if (res?.ok) {
    if (res.payload?.moderation?.changed === false) return t('admin.profileText.unchanged');
    return hidden ? t('admin.profileText.hidden') : t('admin.profileText.shown');
  }
  if (res?.status === 404) return t('admin.profileText.notFound');
  if (res?.status === 503) return t('admin.profileText.unavailable');
  return t('admin.profileText.failed');
}

/** 단추 누름 처리 — 칸 안의 입력을 읽어 서버를 부르고 결과를 칸에 쓴다. read는 운영센터의 fetch 도우미. */
export async function runProfileTextAct(button, read) {
  const bar = button?.closest('[data-profile-text-bar]');
  if (!bar) return;
  const subjectId = bar.querySelector('[data-profile-text-subject]')?.value?.trim() || '';
  const reason = bar.querySelector('[data-profile-text-reason]')?.value?.trim() || '';
  const status = bar.querySelector('[data-profile-text-status]');
  const current = bar.querySelector('[data-profile-text-current]');
  const act = button.dataset.profileTextAct;
  if (!PROFILE_TEXT_SUBJECT.test(subjectId)) { if (status) status.textContent = t('admin.sanctions.needSubject'); return; }
  if (status) status.textContent = '';
  if (act === 'view') {
    const res = await read(profileTextPath(subjectId));
    if (current) current.textContent = res.ok ? profileTextCurrentLine(res.payload?.profile) : '';
    if (status && !res.ok) status.textContent = res.status === 404 ? t('admin.profileText.notFound') : t('admin.profileText.failed');
    return;
  }
  const hidden = act === 'hide';
  button.disabled = true;
  const res = await read(profileTextPath(subjectId), { method: 'PUT', body: JSON.stringify({ hidden, reason }) });
  button.disabled = false;
  if (status) status.textContent = profileTextResultLine(res, hidden);
  if (res.ok) {
    const view = await read(profileTextPath(subjectId));
    if (current && view.ok) current.textContent = profileTextCurrentLine(view.payload?.profile);
  }
}
