// #2251 3단계 B: 내 트리를 내 유튜브 재생목록으로 보내기 창.
// 판정·고르기·안내 문구는 ../playlist-export.mjs의 순수 함수가 맡고, 이 파일은 DOM과 창 흐름만 만진다.
// 토큰은 서버에만 있고(이번 보내기 한 번, 끝나면 버림) 브라우저로 오지 않는다. 창은 처음 열 때 만든다.
import {
  PLAYLIST_EXPORT_CALLBACK_MESSAGE, PLAYLIST_EXPORT_TITLE_MAX, PLAYLIST_EXPORT_DEFAULT_PRIVACY,
  playlistExportPlan, defaultPlaylistExportTitle, playlistExportPrivacy, privacyLabel,
  playlistExportDescription, excludedSummaryText, playlistExportErrorText, progressLineText,
  startPlaylistExport, exchangePlaylistExport, runPlaylistExport, cancelPlaylistExport
} from '../playlist-export.mjs';
import { t } from '../i18n/index.mjs';
import { openDialog, closeDialog } from '../dialog-host.mjs';
import { ensureBookmarkStyle } from './write-panel.mjs';
import { DROP_READONLY_NOTICE } from '../quick-add.mjs';
import { shareUrlFor } from '../share-link.mjs';

export const PLAYLIST_EXPORT_PANEL_ID = 'playlist-export-panel';
export const PLAYLIST_EXPORT_STYLE_HREF = '/v41/playlist-export.css';

let stylePromise = null;
function ensureExportStyle(doc) {
  if (stylePromise) return stylePromise;
  stylePromise = new Promise((resolve) => {
    if (!doc?.createElement) { resolve(); return; }
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    const link = doc.createElement('link');
    link.rel = 'stylesheet';
    link.href = PLAYLIST_EXPORT_STYLE_HREF;
    link.addEventListener('load', finish);
    link.addEventListener('error', finish);
    setTimeout(finish, 1500);
    (doc.head || doc.body).append(link);
  });
  return stylePromise;
}

export function createPlaylistExport(deps = {}) {
  const doc = deps.document || globalThis.document;
  const win = deps.window || globalThis;
  const $ = deps.$ || ((id) => doc.getElementById(id));
  const fetchImpl = deps.fetchImpl || ((...args) => win.fetch(...args));
  const openWindow = deps.openWindow || ((url) => win.open(url, 'lt41-yt-export', 'width=520,height=640'));
  const state = { view: 'login', tree: null, plan: null, treeUrl: '', oauthState: '', session: '', errorCode: '', result: null, busy: false };
  let opener = null;
  let popup = null;
  let popupTimer = null;

  function make(tag, props = {}, ...children) {
    const node = doc.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (value === undefined || value === null) continue;
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else if (key === 'hidden' || key === 'disabled' || key === 'type' || key === 'id' || key === 'open' || key === 'href' || key === 'target' || key === 'rel') node[key] = value;
      else node.setAttribute(key, String(value));
    }
    if (children.length) node.append(...children);
    return node;
  }

  const ensureStyle = () => Promise.all([
    Promise.resolve(deps.ensureStyle ? deps.ensureStyle() : ensureBookmarkStyle(doc)),
    ensureExportStyle(doc)
  ]);

  // ---- 창 마크업 ----
  const refs = {};
  refs.close = make('button', { type: 'button', class: 'close', 'aria-label': t('ytExport.close'), text: '×' });
  refs.lede = make('p', { class: 'panel-note', id: 'playlist-export-lede' });
  refs.excluded = make('p', { class: 'pe-note' });
  refs.segments = make('p', { class: 'pe-note', text: t('ytExport.segmentsNote') });
  refs.facts = make('ul', { class: 'bmi-facts' },
    make('li', { text: t('ytExport.fact1') }),
    make('li', { text: t('ytExport.fact2') }),
    make('li', { text: t('ytExport.fact3') }));
  refs.loginError = make('p', { class: 'pe-error', role: 'alert', id: 'playlist-export-login-error' });
  refs.loginButton = make('button', { type: 'button', id: 'playlist-export-login', class: 'pe-primary', text: t('ytExport.login') });
  refs.loginHint = make('p', { class: 'pe-note', text: t('ytExport.loginHint') });
  refs.login = make('section', { class: 'pe-section' },
    refs.lede, refs.excluded, refs.segments, refs.loginHint, refs.loginError,
    make('div', { class: 'pe-actions' }, refs.loginButton),
    refs.facts);

  refs.summary = make('p', { class: 'pe-status', role: 'status' });
  refs.name = make('input', { id: 'playlist-export-name', type: 'text', maxlength: String(PLAYLIST_EXPORT_TITLE_MAX), autocomplete: 'off' });
  refs.privacy = make('select', { id: 'playlist-export-privacy' });
  for (const value of ['private', 'unlisted', 'public']) {
    refs.privacy.append(make('option', { value, text: privacyLabel(value) }));
  }
  refs.privacyHint = make('p', { class: 'pe-note', text: t('ytExport.privacyHint') });
  refs.urlLabel = make('p', { class: 'pe-note', text: t('ytExport.descriptionPreview') });
  refs.url = make('p', { class: 'pe-url', id: 'playlist-export-tree-url' });
  refs.sendError = make('p', { class: 'pe-error', role: 'alert', id: 'playlist-export-send-error' });
  refs.send = make('button', { type: 'button', id: 'playlist-export-send', class: 'pe-primary', text: t('ytExport.send') });
  refs.cancel = make('button', { type: 'button', id: 'playlist-export-cancel', text: t('ytExport.cancel') });
  refs.confirm = make('section', { class: 'pe-section', hidden: true },
    make('h3', { class: 'pe-heading', text: t('ytExport.confirmTitle') }),
    refs.summary,
    make('div', { class: 'pe-fields bmi-target' },
      make('div', { class: 'pe-field' }, make('label', { for: 'playlist-export-name', text: t('ytExport.nameLabel') }), refs.name),
      make('div', { class: 'pe-field' }, make('label', { for: 'playlist-export-privacy', text: t('ytExport.privacyLabel') }), refs.privacy, refs.privacyHint)),
    refs.urlLabel, refs.url,
    refs.segments,
    refs.sendError,
    make('div', { class: 'pe-actions' }, refs.send, refs.cancel));

  refs.sending = make('section', { class: 'pe-section bmi-saving', hidden: true },
    make('p', { class: 'bmi-saving-title', text: t('ytExport.sending') }),
    make('p', { class: 'panel-note', text: t('ytExport.sendingNote') }));

  refs.doneTitle = make('p', { class: 'bmi-done-title', role: 'status', tabindex: '-1' });
  refs.doneHint = make('p', { class: 'bmi-done-hint', text: t('ytExport.doneHint') });
  refs.progressLine = make('p', { class: 'pe-status', id: 'playlist-export-progress' });
  refs.openLink = make('a', { class: 'pe-link', text: t('ytExport.openPlaylist'), target: '_blank', rel: 'noopener' });
  refs.playlistUrl = make('p', { class: 'pe-url', id: 'playlist-export-playlist-url' });
  refs.retry = make('button', { type: 'button', id: 'playlist-export-retry', text: t('ytExport.retry') });
  refs.finish = make('button', { type: 'button', id: 'playlist-export-finish', class: 'pe-primary', text: t('ytExport.done') });
  refs.done = make('section', { class: 'pe-section bmi-done', hidden: true },
    refs.doneTitle, refs.doneHint, refs.progressLine,
    make('div', {}, refs.openLink, refs.playlistUrl),
    make('div', { class: 'pe-actions' }, refs.retry, refs.finish));

  refs.scroll = make('div', { class: 'bmi-scroll' }, refs.login, refs.confirm, refs.sending, refs.done);
  const dialog = make('dialog', { id: PLAYLIST_EXPORT_PANEL_ID, class: 'bmi', 'data-lt-panel': 'card', 'aria-labelledby': 'playlist-export-title' },
    make('div', { class: 'panel-heading' },
      make('div', {}, make('span', { class: 'eyebrow', text: t('ytExport.eyebrow') }), make('h2', { id: 'playlist-export-title', text: t('ytExport.menu') })),
      refs.close),
    refs.scroll);
  refs.dialog = dialog;
  doc.body.append(dialog);

  function notify(text) { deps.notify?.(text); }

  function ensureWritable() {
    const member = deps.getMember?.();
    if (!member?.snapshot().owned) { deps.openLoginStart?.('new-tree'); return false; }
    if (deps.getSource?.() !== 'server') { deps.resumeMember?.('write'); return false; }
    if (!member.snapshot().writable) { notify(DROP_READONLY_NOTICE); deps.openSettingsData?.(); return false; }
    return true;
  }

  function treeUrlOf(tree) {
    try { return shareUrlFor(tree.id); } catch { return ''; }
  }

  function clearPopupWatch() {
    if (popupTimer) { clearInterval(popupTimer); popupTimer = null; }
    popup = null;
  }

  function watchPopup(opened, watchState) {
    clearPopupWatch();
    popup = opened;
    if (!popup || typeof popup.closed === 'undefined') return;
    popupTimer = setInterval(() => {
      if (!popup || !popup.closed) return;
      // 돌아온 쪽지가 도착할 틈을 조금 두고, 아직 허락 대기 상태면 사용자가 닫은 것으로 본다.
      setTimeout(() => {
        if (state.oauthState === watchState && state.view === 'login' && !state.busy) {
          clearPopupWatch();
          state.oauthState = '';
          state.errorCode = 'login_cancelled';
          paint();
        }
      }, 600);
      clearInterval(popupTimer);
      popupTimer = null;
    }, 400);
  }

  // ---- 상태 그리기 ----
  function paint() {
    const plan = state.plan;
    const videos = plan?.videos || [];
    refs.login.hidden = state.view !== 'login';
    refs.confirm.hidden = state.view !== 'confirm';
    refs.sending.hidden = state.view !== 'sending';
    refs.done.hidden = state.view !== 'done';

    refs.lede.textContent = videos.length ? t('ytExport.lede', { count: videos.length }) : t('ytExport.nothingToSend');
    refs.excluded.textContent = excludedSummaryText(plan?.excluded);
    refs.loginButton.disabled = state.busy || videos.length === 0;
    refs.loginButton.textContent = t('ytExport.login');
    refs.loginError.textContent = state.errorCode && state.view === 'login' ? playlistExportErrorText(state.errorCode) : '';
    refs.facts.hidden = videos.length === 0;

    refs.summary.textContent = t('ytExport.videoCount', { count: videos.length });
    refs.url.textContent = state.treeUrl;
    refs.send.disabled = state.busy;
    refs.sendError.textContent = state.errorCode && state.view === 'confirm' ? playlistExportErrorText(state.errorCode) : '';

    if (state.view === 'done' && state.result) {
      const result = state.result;
      refs.doneTitle.textContent = result.ok
        ? t('ytExport.doneTitle', { count: result.added })
        : playlistExportErrorText(result.code || 'failed');
      refs.doneHint.hidden = !result.ok;
      refs.progressLine.textContent = !result.ok && result.total > 0 ? progressLineText({ added: result.added, total: result.total }) : '';
      const hasPlaylist = typeof result.playlistUrl === 'string' && result.playlistUrl !== '';
      refs.openLink.hidden = !hasPlaylist;
      if (hasPlaylist) refs.openLink.href = result.playlistUrl; else refs.openLink.removeAttribute?.('href');
      refs.playlistUrl.textContent = hasPlaylist ? result.playlistUrl : '';
      refs.retry.hidden = result.ok;
    }
  }

  // ---- 흐름 ----
  async function startLogin() {
    if (state.busy) return;
    if (!state.plan?.videos?.length) { state.errorCode = 'youtube_export_empty'; paint(); return; }
    state.busy = true;
    state.errorCode = '';
    paint();
    const started = await startPlaylistExport(fetchImpl);
    state.busy = false;
    if (!started.ok) {
      state.errorCode = started.code || 'failed';
      paint();
      return;
    }
    state.oauthState = started.state;
    let opened = null;
    try { opened = openWindow(started.authorizeUrl); } catch { opened = null; }
    if (!opened) {
      state.oauthState = '';
      state.errorCode = 'popup_blocked';
      paint();
      return;
    }
    watchPopup(opened, started.state);
    paint();
  }

  async function finishLogin(code) {
    if (!state.oauthState) return;
    const watchState = state.oauthState;
    state.busy = true;
    state.errorCode = '';
    paint();
    const exchanged = await exchangePlaylistExport({ code, state: watchState, fetchImpl });
    state.busy = false;
    state.oauthState = '';
    if (!exchanged.ok) {
      state.errorCode = exchanged.code || 'failed';
      paint();
      return;
    }
    state.session = exchanged.session;
    state.view = 'confirm';
    paint();
    refs.name.focus?.();
  }

  function handleCallback(data) {
    if (!data || typeof data !== 'object') return false;
    if (data.type !== PLAYLIST_EXPORT_CALLBACK_MESSAGE) return false;
    if (!state.oauthState || data.state !== state.oauthState) return false;
    if (state.view !== 'login') return false;
    clearPopupWatch();
    if (data.error) {
      state.oauthState = '';
      state.errorCode = data.error === 'access_denied' ? 'login_cancelled' : 'failed';
      paint();
      return true;
    }
    void finishLogin(String(data.code || ''));
    return true;
  }

  async function send() {
    if (state.busy) return;
    const title = String(refs.name.value ?? '').trim();
    if (!title || title.length > PLAYLIST_EXPORT_TITLE_MAX) {
      state.errorCode = 'title';
      paint();
      refs.name.focus?.();
      return;
    }
    const videos = state.plan?.videos || [];
    if (!videos.length) { state.errorCode = 'youtube_export_empty'; paint(); return; }
    const privacyStatus = playlistExportPrivacy(refs.privacy.value);
    const description = playlistExportDescription({ count: videos.length, treeUrl: state.treeUrl });
    state.busy = true;
    state.errorCode = '';
    state.view = 'sending';
    deps.holdPanel?.(PLAYLIST_EXPORT_PANEL_ID, true);
    paint();
    const result = await runPlaylistExport({
      session: state.session, title, privacyStatus, treeUrl: state.treeUrl, description,
      videoIds: videos.map((video) => video.videoId), fetchImpl
    });
    deps.holdPanel?.(PLAYLIST_EXPORT_PANEL_ID, false);
    state.session = '';
    state.busy = false;
    state.result = result;
    state.view = 'done';
    state.errorCode = result.ok ? '' : (result.code || 'failed');
    paint();
    refs.doneTitle.focus?.();
  }

  function cancelLogin() {
    if (state.session) void cancelPlaylistExport({ session: state.session, fetchImpl });
    state.session = '';
    state.errorCode = '';
    state.view = 'login';
    paint();
  }

  function retry() {
    state.result = null;
    state.session = '';
    state.errorCode = '';
    state.view = 'login';
    paint();
    refs.loginButton.focus?.();
  }

  async function open() {
    if (!ensureWritable()) return false;
    const tree = deps.getTree?.() || null;
    if (!tree) { notify(t('ytExport.needTree')); return false; }
    state.tree = tree;
    state.plan = playlistExportPlan(tree);
    state.treeUrl = treeUrlOf(tree);
    state.view = 'login';
    state.oauthState = '';
    state.session = '';
    state.errorCode = '';
    state.result = null;
    state.busy = false;
    refs.name.value = defaultPlaylistExportTitle(tree);
    refs.privacy.value = PLAYLIST_EXPORT_DEFAULT_PRIVACY;
    refs.name.maxLength = PLAYLIST_EXPORT_TITLE_MAX;
    await ensureStyle();
    if (!dialog.open) {
      opener = doc.activeElement || null;
      openDialog(dialog);
      deps.onModalShown?.();
    }
    paint();
    (state.plan.videos.length ? refs.loginButton : refs.close).focus?.();
    return true;
  }

  function close() {
    if (!dialog.open) return false;
    if (state.view === 'sending') { notify(t('ytExport.sendingNote')); return false; }
    clearPopupWatch();
    if (state.session) void cancelPlaylistExport({ session: state.session, fetchImpl });
    state.session = '';
    state.oauthState = '';
    closeDialog(dialog);
    return true;
  }

  refs.close.addEventListener('click', close);
  refs.loginButton.addEventListener('click', () => { void startLogin(); });
  refs.send.addEventListener('click', () => { void send(); });
  refs.cancel.addEventListener('click', cancelLogin);
  refs.retry.addEventListener('click', retry);
  refs.finish.addEventListener('click', close);
  refs.name.addEventListener('input', () => { refs.sendError.textContent = ''; state.errorCode = ''; });
  refs.name.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault?.(); void send(); } });
  dialog.addEventListener('cancel', (event) => { if (state.view === 'sending') { event.preventDefault?.(); notify(t('ytExport.sendingNote')); } });
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog || !dialog.getBoundingClientRect) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) close();
  });
  dialog.addEventListener('close', () => {
    clearPopupWatch();
    deps.holdPanel?.(PLAYLIST_EXPORT_PANEL_ID, false);
    const visible = (node) => !!node?.getClientRects?.().length;
    const target = [opener, $('record-menu'), $('mobile-more')].find(visible) || null;
    opener = null;
    setTimeout(() => target?.focus?.(), 0);
  });

  const view = win;
  if (view?.addEventListener) view.addEventListener('message', (event) => {
    if (event.origin !== view.location?.origin) return;
    handleCallback(event.data);
  });

  return {
    open, close, startLogin, send, retry, cancelLogin, handleCallback, paint,
    isOpen: () => !!dialog.open,
    state: () => ({
      view: state.view, busy: state.busy, errorCode: state.errorCode,
      videoIds: (state.plan?.videos || []).map((video) => video.videoId),
      excluded: state.plan?.excluded || null, result: state.result
    }),
    refs
  };
}
