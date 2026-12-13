// #2351 3단계: 회원 제재 안내 — 쓰기 제한(닫을 수 있는 창)·정지 안내 화면(닫을 수 없는 전체 화면)·이의 신청 칸.
// 서버 길은 둘뿐이다: GET /api/community/me/sanction(본인 것만), POST /api/community/me/sanction/appeal(한 제재에 한 번).
// 문구는 sanction-text.mjs(사전 t) 한 벌. 색·모서리는 sanction-notice.css의 --lt-* 토큰만 쓴다.
// 여는 때: 회원 확인이 끝났을 때(lt41:member-synced, 1분에 한 번까지), 강제 탈퇴 계정 확인(lt41:sanction-check),
// 쓰기가 막혔을 때(lt41:write-restricted — 안쪽 화면도 맨 위 창으로 알린다), 내 소식의 이의 신청 단추(openAppeal).
import { t } from './i18n/index.mjs';
import { sanctionKindLabel, sanctionNoticeModel } from './sanction-text.mjs';
import { WRITE_RESTRICTED_EVENT } from './write-restricted.mjs';

export const SANCTION_ENDPOINT = '/api/community/me/sanction';
export const SANCTION_APPEAL_ENDPOINT = '/api/community/me/sanction/appeal';
export const SANCTION_SEEN_KEY = 'lt41.sanctionSeen';
export const SANCTION_EVENTS = Object.freeze({ check: 'lt41:sanction-check', restricted: WRITE_RESTRICTED_EVENT, synced: 'lt41:member-synced' });
const APPEAL_MAX = 1000;
const SYNC_RECHECK_MS = 60000;

const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

/** 창 안 HTML — 모양(sanctionNoticeModel)만으로 그린다. 시험이 같은 함수로 글자를 확인한다. */
export function sanctionNoticeHtml(model) {
  if (!model) return '';
  const rows = model.rows.map(row => `<div class="lt-sanction-row" data-row="${esc(row.key)}"><dt>${esc(row.label)}</dt><dd>${esc(row.value)}</dd></div>`).join('');
  const canAppeal = model.appealState === 'can';
  const appeal = canAppeal
    ? `<p class="panel-note">${esc(t('sanction.appeal.help'))}</p>
      <label class="lt-sanction-field" for="lt-sanction-appeal-body"><span>${esc(t('sanction.appeal.label'))}</span>
      <textarea id="lt-sanction-appeal-body" maxlength="${APPEAL_MAX}" rows="4" placeholder="${esc(t('sanction.appeal.placeholder'))}"></textarea></label>
      <p class="lt-sanction-status" role="status" data-sanction-status></p>`
    : (model.appealText ? `<p class="lt-sanction-status" role="status" data-appeal-state="${esc(model.appealState)}">${esc(model.appealText)}</p>` : '');
  const appealSection = canAppeal || model.appealText
    ? `<section class="lt-sanction-appeal" aria-labelledby="lt-sanction-appeal-title"><h3 id="lt-sanction-appeal-title">${esc(t('sanction.appeal.title'))}</h3>${appeal}</section>`
    : '';
  const leave = model.mode === 'screen'
    ? `<button type="button" data-sanction-logout>${esc(t('sanction.logout'))}</button>`
    : `<button type="button" data-sanction-close>${esc(t('sanction.close'))}</button>`;
  const send = canAppeal ? `<button type="button" class="primary" data-sanction-appeal-send>${esc(t('sanction.appeal.submit'))}</button>` : '';
  return `<div class="lt-sanction-body">
    <div class="lt-sanction-head"><span class="eyebrow">${esc(sanctionKindLabel(model.kind))}</span><h2 id="lt-sanction-title" tabindex="-1" autofocus>${esc(model.title)}</h2></div>
    ${model.lead ? `<p class="lt-sanction-lead">${esc(model.lead)}</p>` : ''}
    <dl class="lt-sanction-rows">${rows}</dl>
    ${appealSection}
    <div class="button-row">${leave}${send}</div>
  </div>`;
}

function safeStorage() { try { return globalThis.localStorage || null; } catch { return null; } }

export function mountSanctionNotice({ document: doc = globalThis.document, win = globalThis, fetchImpl = (...args) => globalThis.fetch(...args), storage = safeStorage(), logout = null, now = () => Date.now() } = {}) {
  let dialog = null;
  let current = null;
  let lastModel = null;
  let lastSyncCheck = -Infinity;
  const seen = id => { try { return String(storage?.getItem(SANCTION_SEEN_KEY) || '') === String(id); } catch { return false; } };
  const markSeen = id => { try { storage?.setItem(SANCTION_SEEN_KEY, String(id)); } catch {} };
  function ensureStyle() {
    if (!doc?.head || doc.getElementById('lt-sanction-style')) return;
    const link = doc.createElement('link');
    link.id = 'lt-sanction-style'; link.rel = 'stylesheet'; link.href = '/v41/sanction-notice.css';
    doc.head.append(link);
  }
  function ensureDialog() {
    ensureStyle();
    if (dialog) return dialog;
    dialog = doc.createElement('dialog');
    dialog.id = 'lt-sanction-notice';
    dialog.className = 'lt-sanction';
    dialog.setAttribute('aria-labelledby', 'lt-sanction-title');
    // 정지 안내 화면은 Esc로 닫히지 않는다(안내 화면만 보이는 상태).
    dialog.addEventListener('cancel', event => { if (dialog.dataset.mode === 'screen') event.preventDefault(); });
    dialog.addEventListener('close', () => { if (doc.documentElement) delete doc.documentElement.dataset.ltSanction; });
    dialog.addEventListener('click', event => { void onClick(event); });
    doc.body.append(dialog);
    return dialog;
  }
  async function read() {
    try {
      const response = await fetchImpl(SANCTION_ENDPOINT, { credentials: 'same-origin', headers: { accept: 'application/json' } });
      if (!response?.ok) return null;
      const body = await response.json().catch(() => null);
      return body && typeof body.sanction === 'object' ? body.sanction : null;
    } catch { return null; }
  }
  function paint(model) {
    const box = ensureDialog();
    lastModel = model;
    box.innerHTML = sanctionNoticeHtml(model);
    box.dataset.mode = model.mode;
    box.dataset.kind = model.kind;
    if (doc.documentElement) doc.documentElement.dataset.ltSanction = model.mode;
    if (!box.open) { try { box.showModal(); } catch { box.setAttribute('open', ''); } }
  }
  function close() {
    if (dialog?.open) { try { dialog.close(); } catch { dialog.removeAttribute('open'); } }
    if (doc.documentElement) delete doc.documentElement.dataset.ltSanction;
  }
  async function show({ force = false, includeWarn = false, focusAppeal = false } = {}) {
    lastSyncCheck = now();
    const sanction = await read();
    current = sanction;
    const model = sanctionNoticeModel(sanction, { includeWarn });
    if (!model) { if (dialog?.dataset.mode === 'screen' || dialog?.dataset.mode === 'restrict') close(); return null; }
    if (model.mode === 'restrict' && !force && seen(model.id)) return model;
    paint(model);
    if (model.mode === 'restrict') markSeen(model.id);
    if (focusAppeal) dialog.querySelector('#lt-sanction-appeal-body')?.focus();
    return model;
  }
  async function sendAppeal(button) {
    const area = dialog?.querySelector('#lt-sanction-appeal-body');
    const status = dialog?.querySelector('[data-sanction-status]');
    const body = String(area?.value || '').trim();
    if (!body) { if (status) { status.textContent = t('sanction.appeal.empty'); status.dataset.error = '1'; } area?.focus(); return false; }
    button.disabled = true;
    let response = null;
    try {
      response = await fetchImpl(SANCTION_APPEAL_ENDPOINT, { method: 'POST', credentials: 'same-origin', headers: { accept: 'application/json', 'content-type': 'application/json' }, body: JSON.stringify({ body: body.slice(0, APPEAL_MAX), sanctionId: current?.id ?? null }) });
    } catch { response = null; }
    const answer = response ? await response.json().catch(() => null) : null;
    if (response?.status === 201) {
      current = { ...current, appeal: { status: 'open' }, canAppeal: false };
      paint(sanctionNoticeModel(current, { includeWarn: true }));
      const done = dialog.querySelector('[data-appeal-state]');
      if (done) done.textContent = t('sanction.appeal.sent');
      return true;
    }
    button.disabled = false;
    if (status) { status.textContent = answer?.error?.code === 'appeal_exists' ? t('sanction.appeal.exists') : t('sanction.appeal.failed'); status.dataset.error = '1'; }
    return false;
  }
  async function onClick(event) {
    const target = event.target;
    if (target?.closest?.('[data-sanction-close]')) { close(); return; }
    if (target?.closest?.('[data-sanction-logout]')) {
      close();
      if (typeof logout === 'function') { await logout(); return; }
      try { await fetchImpl('/auth/logout', { method: 'POST', credentials: 'same-origin', headers: { accept: 'application/json' } }); } catch {}
      try { win.location.replace(win.location.pathname); } catch {}
      return;
    }
    const send = target?.closest?.('[data-sanction-appeal-send]');
    if (send) await sendAppeal(send);
  }
  const onSynced = () => { const at = now(); if (at - lastSyncCheck < SYNC_RECHECK_MS) return; lastSyncCheck = at; void show(); };
  const onCheck = () => { lastSyncCheck = now(); void show({ force: true }); };
  win.addEventListener?.(SANCTION_EVENTS.synced, onSynced);
  win.addEventListener?.(SANCTION_EVENTS.check, onCheck);
  win.addEventListener?.(SANCTION_EVENTS.restricted, onCheck);
  return {
    check: options => show(options),
    // 내 소식의 이의 신청 — 지금 살아 있는 제재가 있으면(경고 포함) 창을 열고 true, 없으면 false(부르는 쪽이 의견 창을 연다).
    // #2351 대표 결정 D6(12-13): 제재 하나에 이의 신청은 한 번만 — 이미 낸 제재는 창을 열어도 칸이 열리지 않는다(서버도 다시 받지 않는다).
    openAppeal: async () => !!(await show({ force: true, includeWarn: true, focusAppeal: true })),
    close,
    model: () => lastModel,
    dispose() {
      win.removeEventListener?.(SANCTION_EVENTS.synced, onSynced);
      win.removeEventListener?.(SANCTION_EVENTS.check, onCheck);
      win.removeEventListener?.(SANCTION_EVENTS.restricted, onCheck);
    }
  };
}
