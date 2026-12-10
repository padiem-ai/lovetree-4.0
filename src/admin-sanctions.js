// #2351 3단계: 운영센터 '제재' 탭 — 회원별 제재 걸기·기간·사유, 지금 걸린 제재 목록, 이의 신청 목록.
// 서버 길: GET /api/community/admin/sanctions(목록), POST …/members/:id/sanctions(걸기)·…/sanctions/lift(풀기),
// GET …/members/:id/sanctions(이력), POST …/sanction-appeals/:id/decide(이의 처리). 모양은 '고객'·'신고' 탭의 카드(.lt-card·.lt-post)를 그대로 쓴다.
// 문구는 사전(t)으로만 — ko 원본 키와 en.
import { t } from '../public/v41/i18n/index.mjs';
import { escapeText, formatTime } from './admin-view.js';

export const SANCTION_ACTS = Object.freeze(['warn', 'restrict_write', 'suspend', 'suspend_permanent', 'force_withdraw']);
const kindLabel = kind => (SANCTION_ACTS.includes(kind) || kind === 'lift') ? t('sanction.kind.' + kind) : String(kind || '');
const dayOf = value => { const text = String(value || ''); return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : ''; };
const memberName = row => row.handle ? '@' + row.handle : row.subjectId;

/** 서버 응답 → 화면 모양. 못 읽으면 error. 이의 신청은 기다리는 것 먼저(서버 순서 유지). */
export function sanctionsPageModel(response) {
  const data = response?.ok ? response.payload?.sanctions : null;
  if (!data || !Array.isArray(data.current) || !Array.isArray(data.appeals)) return { error: true, current: [], appeals: [], openCount: 0 };
  return {
    error: false,
    current: data.current.map(row => ({ ...row, label: kindLabel(row.kind), until: row.endsAt ? t('sanction.untilDate', { date: dayOf(row.endsAt) }) : t('sanction.permanent') })),
    appeals: data.appeals.map(row => ({ ...row, kindLabel: kindLabel(row.sanctionKind), statusLabel: t('admin.sanctions.appeal.' + (['open', 'accepted', 'rejected'].includes(row.status) ? row.status : 'open')) })),
    openCount: data.appeals.filter(row => row.status === 'open').length
  };
}

/** 이력 한 줄 — 종류·기간·시각·처리자·사유. */
export function sanctionHistoryLine(row) {
  const until = row.endsAt ? ' ' + t('sanction.untilDate', { date: dayOf(row.endsAt) }) : '';
  const by = row.createdBy ? ' · ' + t('admin.sanctions.by', { who: row.createdBy }) : '';
  const reason = row.reason ? ' · ' + row.reason : '';
  return `${kindLabel(row.kind)}${until} · ${formatTime(row.createdAt)}${by}${reason}`;
}

/** 걸기·풀기 칸 — '신고' 탭과 '제재' 탭이 같은 칸을 쓴다. */
export function memberSanctionBarHtml({ subjectId = '' } = {}) {
  // 단추는 단계 이름만 — 기본 기간(쓰기 제한 7일·정지 30일)은 탭 머리 설명과 기간 칸이 알린다.
  const acts = SANCTION_ACTS.map(kind => `<button type="button" class="lt-btn" data-sanction-act="${kind}">${escapeText(kindLabel(kind))}</button>`).join('');
  return `<section class="lt-card" data-member-sanction-bar>
    <h2 class="lt-h2">${escapeText(t('admin.sanctions.formTitle'))}</h2>
    <p class="lt-post-meta">${escapeText(t('admin.sanctions.withdrawNote'))}</p>
    <label class="lt-field">${escapeText(t('admin.sanctions.subject'))}<input data-sanction-subject maxlength="128" value="${escapeText(subjectId)}" placeholder="${escapeText(t('admin.sanctions.subject'))}"></label>
    <label class="lt-field">${escapeText(t('admin.sanctions.reason'))}<input data-sanction-reason maxlength="500" placeholder="${escapeText(t('admin.sanctions.reasonPlaceholder'))}"></label>
    <label class="lt-field">${escapeText(t('admin.sanctions.days'))}<input data-sanction-days inputmode="numeric" maxlength="5" placeholder="${escapeText(t('admin.sanctions.daysPlaceholder'))}"></label>
    <div class="lt-actions">${acts}
      <button type="button" class="lt-btn" data-sanction-act="lift">${escapeText(t('admin.sanctions.lift'))}</button>
      <button type="button" class="lt-btn" data-sanction-act="history">${escapeText(t('admin.sanctions.history'))}</button>
    </div>
    <p class="lt-status" data-sanction-status role="status"></p>
    <div data-sanction-history></div>
  </section>`;
}

function currentCard(row) {
  const appeal = row.openAppealId ? `<span class="lt-badge" data-appeal-waiting>${escapeText(t('admin.sanctions.appealWaiting'))}</span>` : '';
  return `<article class="lt-post lt-sanction-card" data-sanction-row="${escapeText(row.subjectId)}">
    <div class="lt-post-top"><span class="lt-badge" data-sanction-kind="${escapeText(row.kind)}">${escapeText(row.label)}</span>${appeal}<span class="lt-post-date">${escapeText(t('admin.sanctions.started', { time: formatTime(row.createdAt) }))}</span></div>
    <h3 class="lt-post-title">${escapeText(memberName(row))} · ${escapeText(row.until)}</h3>
    <div class="lt-post-meta"><span>${escapeText(row.reason || t('sanction.noReason'))}</span><span>${escapeText(t('admin.sanctions.by', { who: row.createdBy || '—' }))}</span><span>${escapeText(row.subjectId)}</span></div>
    <div class="lt-actions"><button type="button" class="lt-btn" data-sanction-pick="${escapeText(row.subjectId)}">${escapeText(t('admin.sanctions.pick'))}</button></div>
  </article>`;
}

function appealCard(row) {
  const open = row.status === 'open';
  const decision = open
    ? `<label class="lt-field">${escapeText(t('admin.sanctions.decisionReason'))}<input data-appeal-reason maxlength="500" placeholder="${escapeText(t('admin.sanctions.decisionPlaceholder'))}"></label>
      <div class="lt-actions">
        <button type="button" class="lt-btn" data-appeal-act="accept" data-appeal-id="${escapeText(row.id)}">${escapeText(t('admin.sanctions.accept'))}</button>
        <button type="button" class="lt-btn" data-appeal-act="reject" data-appeal-id="${escapeText(row.id)}">${escapeText(t('admin.sanctions.reject'))}</button>
      </div>
      <p class="lt-status" data-appeal-status role="status"></p>`
    : `<div class="lt-post-meta"><span>${escapeText(t('admin.sanctions.decidedLine', { time: formatTime(row.decidedAt), who: row.decidedBy || '—' }))}</span>${row.decisionReason ? `<span>${escapeText(row.decisionReason)}</span>` : ''}</div>`;
  return `<article class="lt-post lt-appeal-card" data-appeal="${escapeText(row.id)}" data-appeal-status-value="${escapeText(row.status)}">
    <div class="lt-post-top"><span class="lt-badge" data-appeal-badge="${escapeText(row.status)}">${escapeText(row.statusLabel)}</span><span class="lt-post-date">${escapeText(formatTime(row.createdAt))}</span></div>
    <h3 class="lt-post-title">${escapeText(memberName(row))} · ${escapeText(t('admin.sanctions.appealFor', { kind: row.kindLabel || '—' }))}</h3>
    <div class="lt-body">${escapeText(row.body).replace(/\r\n|\n|\r/g, '<br>')}</div>
    ${decision}
  </article>`;
}

/** 탭 전체 — 걸기 칸 → 지금 걸린 제재 → 이의 신청. */
export function sanctionsPageHtml(model, { subjectId = '' } = {}) {
  const head = `<div class="lt-board-head"><h1 class="lt-h1">${escapeText(t('admin.sanctions.title'))}</h1><p class="lt-sub">${escapeText(t('admin.sanctions.sub'))}</p></div>`;
  if (model.error) return `<div class="admin-shell lt-board">${head}${memberSanctionBarHtml({ subjectId })}<p class="lt-empty">${escapeText(t('admin.sanctions.loadFailed'))}</p></div>`;
  const current = model.current.length ? model.current.map(currentCard).join('') : `<p class="lt-empty">${escapeText(t('admin.sanctions.currentEmpty'))}</p>`;
  const appeals = model.appeals.length ? model.appeals.map(appealCard).join('') : `<p class="lt-empty">${escapeText(t('admin.sanctions.appealsEmpty'))}</p>`;
  return `<div class="admin-shell lt-board">
    ${head}
    ${memberSanctionBarHtml({ subjectId })}
    <section class="lt-card" data-sanction-current><h2 class="lt-h2">${escapeText(t('admin.sanctions.current', { count: model.current.length }))}</h2><div class="lt-post-list">${current}</div></section>
    <section class="lt-card" data-sanction-appeals><h2 class="lt-h2">${escapeText(t('admin.sanctions.appeals', { count: model.openCount }))}</h2><div class="lt-post-list">${appeals}</div></section>
  </div>`;
}
