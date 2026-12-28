// #3376: 운영센터 '공연' 탭 — 공연 요청(열어 달라 · 소리가 안 맞는다)과 직캠 추천을 보고 처리한다.
// 서버 길: GET·PUT /api/admin/show-asks, GET·PUT /api/admin/fan-seats (관리자 전용).
// 신고 탭의 회원 짧은 글(속마음 · 방송 · 춤 · 직캠) 자리도 여기 있다. 모양은 있는 카드(.lt-post) 그대로다.
import { t } from '../public/v41/i18n/index.mjs';
import { escapeText, formatTime, SHOW_LISTS } from './admin-view.js';

const PATHS = { asks: '/api/admin/show-asks', seats: '/api/admin/fan-seats' };
const VIDEO = /^[A-Za-z0-9_-]{11}$/;
export const showsPath = (list, state) => PATHS[list] + '?state=' + state;

/** 서버 응답 → 화면 모양. 표가 아직 없으면 off, 못 읽으면 error. */
export function showsPageModel(res, list) {
  const rows = res?.ok ? res.payload?.[list] : null;
  if (!Array.isArray(rows)) return { error: true, off: false, rows: [] };
  return { error: false, off: res.payload.on !== true, rows };
}

/** 직캠과 공연 영상을 나란히 튼다. 차이는 직캠의 초에서 뺄 값이라, 먼저 시작한 쪽을 그만큼 건너뛴다. */
export function seatPreviewHtml({ stage, video, gap = 0 }) {
  const seconds = Math.round(Number(gap) || 0);
  const frame = (id, start, label) => VIDEO.test(String(id || ''))
    ? `<figure class="lt-seat-video"><figcaption class="lt-post-meta">${escapeText(label)}</figcaption><iframe src="https://www.youtube-nocookie.com/embed/${id}?rel=0&amp;playsinline=1&amp;start=${start}" title="${escapeText(label)}" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></figure>`
    : '';
  return frame(video, Math.max(0, seconds), t('admin.shows.seatVideo')) + frame(stage, Math.max(0, -seconds), t('admin.shows.stageVideo'));
}

const previewButton = row => VIDEO.test(String(row.video || ''))
  ? `<button type="button" class="lt-btn" data-seat-preview data-stage="${escapeText(row.stage)}" data-video="${escapeText(row.video)}" data-gap="${escapeText(row.gap || 0)}" aria-expanded="false">${escapeText(t('admin.shows.preview'))}</button>`
  : '';
const previewBox = '<div class="lt-seat-preview" data-seat-preview-box hidden></div>';
const badge = text => `<span class="lt-badge">${escapeText(text)}</span>`;
const judge = (list, row, state) => `<button type="button" class="lt-btn" data-show-act="${state}" data-list="${list}" data-id="${escapeText(row.id)}">${escapeText(t(`admin.shows.${list}.act.${state}`))}</button>`;

function card(list, row) {
  const seat = list === 'seats';
  const title = seat ? row.title || row.song || t('admin.shows.noTitle') : row.what;
  const about = seat
    ? [row.song, row.own ? t('admin.shows.own') : t('admin.shows.others'), t('admin.shows.gap', { sec: row.gap || 0 })].filter(Boolean)
    : [];
  return `<article class="lt-post lt-report-card" data-show-row="${escapeText(row.id)}">
    <div class="lt-post-top">${badge(seat ? t('admin.shows.seat') : t('admin.shows.kind.' + (row.kind === 'sync' ? 'sync' : 'open')))}${row.hidden ? badge(t('admin.shows.hidden')) : ''}<span class="lt-post-date">${escapeText(formatTime(row.at))}</span></div>
    <h3 class="lt-post-title">${escapeText(title)}</h3>
    <div class="lt-post-meta"><span>${escapeText(row.handle ? '@' + row.handle : t('admin.shows.noHandle'))}</span>${about.map(text => `<span>${escapeText(text)}</span>`).join('')}</div>
    <div class="lt-actions">${seat ? previewButton(row) : ''}${SHOW_LISTS[list].filter(state => state !== row.state).map(state => judge(list, row, state)).join('')}</div>
    ${seat ? previewBox : ''}
    <p class="lt-status" data-show-status role="status"></p>
  </article>`;
}

/** 탭 전체 — 무엇을 볼지(요청 · 직캠)와 상태를 고르고, 아래에 카드를 놓는다. */
export function showsPageHtml(model, { list, state }) {
  const tab = (nextList, nextState, label, active) => `<button type="button" class="lt-tab${active ? ' is-active' : ''}" data-show-tab="${nextList}" data-state="${nextState}" aria-pressed="${active}">${escapeText(label)}</button>`;
  const lists = Object.keys(SHOW_LISTS).map(name => tab(name, 'wait', t(`admin.shows.${name}.title`), name === list)).join('');
  const states = SHOW_LISTS[list].map(name => tab(list, name, t(`admin.shows.${list}.state.${name}`), name === state)).join('');
  const empty = model.error ? 'admin.shows.loadFailed' : model.off ? 'admin.shows.off' : model.rows.length ? '' : 'admin.shows.empty';
  return `<div class="admin-shell lt-board" data-shows>
    <div class="lt-board-head"><h1 class="lt-h1">${escapeText(t('admin.shows.tab'))}</h1></div>
    <div class="lt-tabs" role="group" aria-label="${escapeText(t('admin.shows.listLabel'))}">${lists}</div>
    ${model.off ? '' : `<div class="lt-tabs" role="group" aria-label="${escapeText(t('admin.shows.stateLabel'))}">${states}</div>`}
    <div class="lt-post-list">${empty ? `<p class="lt-empty">${escapeText(t(empty))}</p>` : model.rows.map(row => card(list, row)).join('')}</div>
  </div>`;
}

/** 처리 단추. 되면 다시 그리고, 안 되면 줄을 그대로 두고 알린다. */
export async function runShowAct(button, read, redraw) {
  const status = button.closest('[data-show-row]')?.querySelector('[data-show-status]');
  button.disabled = true;
  const res = await read(PATHS[button.dataset.list], { method: 'PUT', body: JSON.stringify({ id: button.dataset.id, state: button.dataset.showAct }) });
  if (res.ok) { await redraw(); return; }
  button.disabled = false;
  if (status) status.textContent = t('admin.shows.failed');
}

/** 누른 뒤에만 유튜브를 부른다. 다시 누르면 닫고 소리도 멈춘다. */
export function toggleSeatPreview(button) {
  const box = button.closest('article')?.querySelector('[data-seat-preview-box]');
  if (!box) return;
  const open = box.hidden;
  box.hidden = !open;
  box.innerHTML = open ? seatPreviewHtml(button.dataset) : '';
  button.setAttribute('aria-expanded', String(open));
  button.textContent = t(open ? 'admin.shows.previewClose' : 'admin.shows.preview');
}

export const POST_REPORT_KINDS = ['say', 'edit', 'dance', 'seat'];
/** 신고 카드 가운데 — 무슨 글인지와 회원이 쓴 글. 글이 없어졌으면 그렇게 적는다. */
export function postReportBody(report) {
  const post = report.post || { missing: true };
  const text = post.missing ? t('admin.shows.postMissing') : post.text || t('admin.shows.postEmpty');
  return `<div class="lt-post-meta">${escapeText(t('admin.shows.post.' + report.targetKind))}</div>
    <div class="lt-post-body"><p>${escapeText(text)}</p></div>
    ${post.video ? `<div class="lt-actions">${previewButton(post)}</div>${previewBox}` : ''}`;
}
export const postReportLabels = report => ({
  state: report.post?.missing ? t('admin.shows.postGone') : t(report.hidden ? 'admin.shows.postHidden' : 'admin.shows.postShown'),
  hide: t('admin.shows.postHide'), restore: t('admin.shows.postRestore')
});
