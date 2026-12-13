// #2351 묶음 A(대표 결정 D3): 운영센터 'AI 확인 대기' — AI가 자동 숨긴 항목과 사람이 봐야 하는 항목을 확인한다.
// 서버 길: GET /api/community/admin/ai-reviews(목록), POST …/ai-reviews/:type/:id/resolve({action}).
// 모양은 '고객' 탭의 표(.lt-cust-head/.lt-cust-row 줄 규칙)와 '제재' 탭의 카드·문구(sanctionsPageHtml)를 그대로 쓴다.
import { t } from '../public/v41/i18n/index.mjs';
import { escapeText, formatTime } from './admin-view.js';

export const AI_REVIEW_PAGE_SIZE = 10;
const KINDS = ['share', 'moment', 'comment'];

const kindLabel = kind => KINDS.includes(kind) ? t('admin.aiReviews.kind.' + kind) : String(kind || '');
const stateLabel = state => state === 'auto_hidden' ? t('admin.aiReviews.state.auto_hidden') : t('admin.aiReviews.state.review');
const verdictLabel = verdict => {
  const key = 'admin.aiReviews.verdict.' + verdict;
  const text = t(key);
  return text === key ? String(verdict || '') : text;
};
const categoryLabel = category => {
  const key = 'admin.aiReviews.category.' + category;
  const text = t(key);
  return text === key ? String(category || '') : text;
};
const confidenceLabel = confidence => (
  typeof confidence === 'number' && Number.isFinite(confidence)
    ? t('admin.aiReviews.confidence', { percent: Math.round(confidence * 100) })
    : t('admin.aiReviews.confidenceNone')
);

/** 서버 응답 → 화면 모양. 못 읽으면 error. 오래된 것부터가 아니라 서버가 준 순서(최신 먼저)를 그대로 둔다. */
export function aiReviewsPageModel(response) {
  const data = response?.ok ? response.payload?.reviews : null;
  if (!Array.isArray(data)) return { error: true, items: [] };
  return {
    error: false,
    items: data
      .filter(row => row && KINDS.includes(row.targetType) && row.targetId)
      .map(row => ({
        targetType: row.targetType,
        targetId: String(row.targetId),
        shareId: row.shareId ? String(row.shareId) : '',
        state: row.state === 'auto_hidden' ? 'auto_hidden' : 'review',
        verdict: row.verdict ? String(row.verdict) : '',
        category: row.category ? String(row.category) : '',
        confidence: typeof row.confidence === 'number' && Number.isFinite(row.confidence) ? row.confidence : null,
        changedAt: row.changedAt || null,
        target: row.target && typeof row.target === 'object' ? row.target : {}
      }))
  };
}

function previewLines(row) {
  const target = row.target || {};
  const lines = [];
  if (target.title) lines.push(String(target.title));
  if (target.text) lines.push(String(target.text));
  if (target.video_title) lines.push(target.video_channel ? `${target.video_title} · ${target.video_channel}` : String(target.video_title));
  if (target.url) lines.push(String(target.url));
  const tags = Array.isArray(target.tags) ? target.tags.map(tag => String(tag)).filter(Boolean) : [];
  if (tags.length) lines.push(tags.join(' · '));
  if (!lines.length && row.targetId) lines.push(row.targetId);
  return lines;
}

function reviewRow(row) {
  const autoHidden = row.state === 'auto_hidden';
  const lines = previewLines(row);
  const title = lines[0] || row.targetId;
  const rest = lines.slice(1).map(line => `<span class="lt-ai-preview-line">${escapeText(line)}</span>`).join('');
  const primary = autoHidden
    ? `<button type="button" class="lt-btn" data-ai-act="keep">${escapeText(t('admin.aiReviews.keepHidden'))}</button>`
    : `<button type="button" class="lt-btn" data-ai-act="hide">${escapeText(t('admin.aiReviews.hide'))}</button>`;
  const secondary = autoHidden
    ? `<button type="button" class="lt-btn" data-ai-act="restore">${escapeText(t('admin.aiReviews.restore'))}</button>`
    : `<button type="button" class="lt-btn" data-ai-act="keep">${escapeText(t('admin.aiReviews.keepVisible'))}</button>`;
  return `<article class="lt-ai-row" data-ai-review data-target-type="${escapeText(row.targetType)}" data-target-id="${escapeText(row.targetId)}" data-share-id="${escapeText(row.shareId)}">
    <span class="lt-ai-cell" data-label="${escapeText(t('admin.aiReviews.kind.' + row.targetType))}"><span class="lt-badge" data-ai-kind="${escapeText(row.targetType)}">${escapeText(kindLabel(row.targetType))}</span><span class="lt-badge" data-ai-state="${escapeText(row.state)}">${escapeText(stateLabel(row.state))}</span></span>
    <span class="lt-ai-cell lt-ai-preview" data-label="${escapeText(t('admin.aiReviews.preview'))}"><strong>${escapeText(title)}</strong>${rest}</span>
    <span class="lt-ai-cell" data-label="${escapeText(t('admin.aiReviews.judgement'))}"><span>${escapeText(verdictLabel(row.verdict))}${row.category && row.category !== 'none' ? ' · ' + escapeText(categoryLabel(row.category)) : ''}</span><span>${escapeText(confidenceLabel(row.confidence))}</span><span class="lt-post-date">${escapeText(formatTime(row.changedAt))}</span></span>
    <span class="lt-ai-cell lt-ai-actions" data-label="${escapeText(t('admin.aiReviews.actions'))}"><span class="lt-actions">${primary}${secondary}</span><span class="lt-status" data-ai-status role="status"></span></span>
  </article>`;
}

function filterOptions(filter) {
  const all = `<option value=""${filter ? '' : ' selected'}>${escapeText(t('admin.aiReviews.filterAll'))}</option>`;
  const kinds = KINDS.map(kind => `<option value="${kind}"${filter === kind ? ' selected' : ''}>${escapeText(kindLabel(kind))}</option>`).join('');
  return all + kinds;
}

/** 탭 전체 — 종류 거르기(드롭다운) → 표 → 페이지 나누기. 다시 읽기는 하지 않고 받은 목록을 화면에서만 거른다. */
export function aiReviewsPageHtml(model, { filter = '', page = 1, message = '' } = {}) {
  const head = `<div class="lt-board-head"><h1 class="lt-h1">${escapeText(t('admin.aiReviews.title'))}</h1><p class="lt-sub">${escapeText(t('admin.aiReviews.sub'))}</p></div>`;
  const status = message ? `<p class="lt-status" data-ai-page-status role="status">${escapeText(message)}</p>` : '';
  if (model.error) {
    return `<div class="admin-shell lt-board">${head}${status}<p class="lt-empty">${escapeText(t('admin.aiReviews.loadFailed'))}</p></div>`;
  }
  const kindFilter = KINDS.includes(filter) ? filter : '';
  const filtered = kindFilter ? model.items.filter(row => row.targetType === kindFilter) : model.items;
  const totalPages = Math.max(1, Math.ceil(filtered.length / AI_REVIEW_PAGE_SIZE));
  const currentPage = Math.min(Math.max(1, Number(page) || 1), totalPages);
  const shown = filtered.slice((currentPage - 1) * AI_REVIEW_PAGE_SIZE, currentPage * AI_REVIEW_PAGE_SIZE);
  const filterBar = `<label class="lt-field lt-ai-filter"><span>${escapeText(t('admin.aiReviews.filterLabel'))}</span><select data-ai-filter aria-label="${escapeText(t('admin.aiReviews.filterLabel'))}">${filterOptions(kindFilter)}</select></label>`;
  const empty = !model.items.length
    ? `<p class="lt-empty">${escapeText(t('admin.aiReviews.empty'))}</p>`
    : shown.length
      ? shown.map(reviewRow).join('')
      : `<p class="lt-empty">${escapeText(t('admin.aiReviews.filterEmpty'))}</p>`;
  const pager = totalPages > 1
    ? `<div class="lt-actions lt-ai-pager"><button type="button" class="lt-btn" data-ai-page="prev"${currentPage <= 1 ? ' disabled' : ''}>${escapeText(t('admin.aiReviews.prev'))}</button><span class="lt-post-meta">${escapeText(t('admin.aiReviews.page', { page: currentPage, total: totalPages }))}</span><button type="button" class="lt-btn" data-ai-page="next"${currentPage >= totalPages ? ' disabled' : ''}>${escapeText(t('admin.aiReviews.next'))}</button></div>`
    : '';
  const tableHead = `<div class="lt-ai-head" aria-hidden="true"><span>${escapeText(t('admin.aiReviews.filterLabel'))}</span><span>${escapeText(t('admin.aiReviews.preview'))}</span><span>${escapeText(t('admin.aiReviews.judgement'))}</span><span>${escapeText(t('admin.aiReviews.actions'))}</span></div>`;
  return `<div class="admin-shell lt-board">
    ${head}
    ${status}
    ${filterBar}
    <section class="lt-card" data-ai-reviews>
      ${tableHead}
      <div class="lt-ai-list">${empty}</div>
      ${pager}
    </section>
  </div>`;
}
