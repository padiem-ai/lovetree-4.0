// #822 1단계: 유튜브 재생목록에서 가져오기 창.
// 판정·미리보기 계산은 ../playlist-import.mjs와 ../bookmark-import.mjs의 순수 함수가 맡고, 이 파일은 DOM만 만진다.
// 창은 처음 열 때 만든다 — 마크업은 여기서 만들고, 스타일은 북마크 가져오기와 같은 한 장(bookmark-import.css)을 쓴다.
import {
  PLAYLIST_IMPORT_MAX, fetchPlaylistPreview, playlistVideosOf, playlistSummaryText, momentInputForPlaylist,
} from '../playlist-import.mjs';
import {
  existingVideoTrees, defaultPicked, scopeState, pickScope, pickOne, pickedCountText,
  NEW_TREE_VALUE, TREE_NAME_MAX, saveBlockText, saveBookmarkVideos, waitForSync, progressText, savedSummaryText,
  SYNC_DONE, SYNC_FAILED, limitNoteText, limitRefusedText,
} from '../bookmark-import.mjs';
import { DROP_READONLY_NOTICE } from '../quick-add.mjs';
import { ensureBookmarkStyle } from './write-panel.mjs';
import { safeYoutubeThumb, youtubeStageThumbUrl } from '../youtube-id.mjs';
import { formatDisplayDate } from '../book-usability.mjs';
import { displayTreeTitle } from '../tree-name.mjs';
import { latestMomentId } from '../domain.mjs';
import { openDialog } from '../dialog-host.mjs';
import { isUnlimitedMember } from '../unlimited-state.mjs';

export const PLAYLIST_PANEL_ID = 'playlist-import-panel';

export const PLAYLIST_TEXT = Object.freeze({
  eyebrow: '순간 추가',
  title: '재생목록에서 가져오기',
  close: '재생목록에서 가져오기 닫기',
  lede: '공개된 유튜브 재생목록 주소를 붙여 넣으면 영상 목록을 보여 줘요. 고른 영상만 주소와 정보로 담고, 영상은 복사하지 않아요.',
  urlLabel: '재생목록 주소',
  urlPlaceholder: 'https://www.youtube.com/playlist?list=…',
  urlHint: '공개 재생목록만 읽을 수 있어요.',
  read: '미리보기',
  reading: '재생목록을 불러오고 있어요…',
  badUrlEmpty: '재생목록 주소를 붙여 넣어 주세요.',
  unavailable: '지금은 불러올 수 없어요.',
  empty: '이 재생목록에는 담을 영상이 없어요.',
  another: '다른 재생목록 주소 넣기',
  listTitle: '재생목록의 영상',
  pickAll: '전체 고르기',
  exists: '이미 있음',
  noTitle: '제목 없는 영상',
  truncated: '재생목록이 아주 길어 앞에서부터 읽을 수 있는 만큼만 읽었어요.',
  treeLabel: '담을 트리',
  newTree: '＋ 새 트리 만들기',
  newNameLabel: '새 트리 이름',
  newNamePlaceholder: '새 트리 이름 (예: 좋아하는 가수)',
  savingTitle: '담는 중이에요',
  savingNote: '창을 닫지 말고 잠시만 기다려 주세요.',
  syncing: '서버에 저장하고 있어요…',
  busy: '담는 중이에요. 끝난 뒤에 닫을 수 있어요.',
  doneHint: '순간 날짜는 영상이 올라온 날로 담았어요. 제목과 감상은 책에서 하나씩 다듬을 수 있어요.',
  syncPending: '서버에 저장하고 있어요. 잠시 뒤 저장 안내가 따로 뜨지 않으면 저장된 거예요.',
  syncFailed: '아직 서버에 저장되지 않았어요. 이 창을 닫고 화면의 저장 안내에서 다시 저장해 주세요.',
  retry: '다시 시도',
  openTree: '트리 보러 가기',
  done: '닫기',
  facts: [
    '공개 재생목록의 영상 제목·썸네일·올라온 날만 읽어요.',
    '영상은 복사하지 않아요. 주소와 정보만 순간으로 담아요.',
    '순간 날짜는 영상이 올라온 날이에요.',
  ],
});

/** 담기 단추 글자. */
export function saveLabel(count) { return count > 0 ? `${count}개 담기` : '담기'; }
/** 담지 못한 목록의 제목. */
export function failedTitle(count) { return `담지 못한 영상 ${count}개`; }
/** 남은 새 영상으로 돌아가는 단추 글자. */
export function continueLabel(count) { return `남은 ${count}개 이어서 고르기`; }

export function createPlaylistImport(deps = {}) {
  const doc = deps.document || globalThis.document;
  const $ = deps.$ || ((id) => doc.getElementById(id));
  const fetchImpl = deps.fetchImpl || ((...args) => globalThis.fetch(...args));
  const fetchPreview = deps.fetchPreview || fetchPlaylistPreview;
  const pause = deps.pause || (() => new Promise((resolve) => setTimeout(resolve, 0)));
  // #2528: 서버가 무제한이라고 알린 회원은 한 번에 담는 수에 상한이 없다. 열 때마다 서버 값을 다시 읽는다.
  const pickMaxNow = () => deps.maxPick ?? (isUnlimitedMember() ? Number.POSITIVE_INFINITY : PLAYLIST_IMPORT_MAX);
  let maxPick = pickMaxNow();
  // view: start(주소 넣기) → preview(미리보기·고르기) → saving(담는 중) → done(마침)
  const state = { view: 'start', result: null, reading: false, existing: new Map(), picked: new Set(), target: '', outcome: null };
  let opener = null;
  let rows = new Map();
  const treeName = (tree) => displayTreeTitle(String(tree?.title || tree?.subject || '') || '트리');
  const listTrees = () => { const trees = deps.listTrees?.(); return Array.isArray(trees) ? trees : []; };

  function make(tag, props = {}, ...children) {
    const node = doc.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (value === undefined || value === null) continue;
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else if (key === 'hidden' || key === 'disabled' || key === 'type' || key === 'id' || key === 'open') node[key] = value;
      else node.setAttribute(key, String(value));
    }
    if (children.length) node.append(...children);
    return node;
  }

  const ensureStyle = () => Promise.resolve(deps.ensureStyle ? deps.ensureStyle() : ensureBookmarkStyle(doc));

  // ---- 창 마크업 ----
  const refs = {};
  refs.close = make('button', { type: 'button', class: 'close', 'aria-label': PLAYLIST_TEXT.close, text: '×' });
  refs.urlLabel = make('label', { class: 'bmi-paste-label', for: 'playlist-import-url', text: PLAYLIST_TEXT.urlLabel });
  refs.url = make('input', { id: 'playlist-import-url', class: 'bmi-paste bmi-url', type: 'url', placeholder: PLAYLIST_TEXT.urlPlaceholder, 'aria-label': PLAYLIST_TEXT.urlLabel, autocomplete: 'off', spellcheck: 'false' });
  refs.read = make('button', { type: 'button', class: 'bmi-paste-read', text: PLAYLIST_TEXT.read });
  refs.error = make('p', { class: 'bmi-error', role: 'alert', id: 'playlist-import-error' });
  refs.status = make('p', { class: 'bmi-status', role: 'status' });
  refs.start = make('div', { class: 'bmi-start' },
    make('p', { class: 'panel-note', text: PLAYLIST_TEXT.lede }),
    make('div', { class: 'bmi-paste-box' },
      refs.urlLabel,
      refs.url,
      make('p', { class: 'bmi-paste-hint', text: PLAYLIST_TEXT.urlHint }),
      refs.read),
    refs.status,
    refs.error,
    make('ul', { class: 'bmi-facts' }, ...PLAYLIST_TEXT.facts.map((text) => make('li', { text }))));
  refs.summary = make('p', { class: 'bmi-summary', role: 'status' });
  refs.note = make('p', { class: 'bmi-note' });
  refs.another = make('button', { type: 'button', class: 'bmi-link', text: PLAYLIST_TEXT.another });
  refs.all = make('input', { type: 'checkbox', id: 'playlist-import-all' });
  refs.count = make('span', { class: 'bmi-count', role: 'status' });
  refs.limit = make('p', { class: 'bmi-limit', role: 'status', hidden: true });
  refs.groups = make('div', { class: 'bmi-groups', role: 'group', 'aria-label': PLAYLIST_TEXT.listTitle });
  refs.preview = make('div', { class: 'bmi-preview', hidden: true },
    make('div', { class: 'bmi-summary-row' }, refs.summary, refs.another),
    refs.note,
    make('div', { class: 'bmi-toolbar' },
      make('label', { class: 'bmi-check bmi-all' }, refs.all, make('span', { text: PLAYLIST_TEXT.pickAll })),
      refs.count),
    refs.limit,
    refs.groups);
  refs.progressBar = make('div', { class: 'bmi-progress', role: 'progressbar', 'aria-labelledby': 'playlist-import-saving-title', 'aria-valuemin': '0' }, make('span', { class: 'bmi-progress-fill' }));
  refs.progressCount = make('p', { class: 'bmi-progress-count', 'aria-hidden': 'true' });
  refs.progressNow = make('p', { class: 'bmi-progress-now' });
  refs.saving = make('div', { class: 'bmi-saving', hidden: true },
    make('p', { class: 'bmi-saving-title', id: 'playlist-import-saving-title', text: PLAYLIST_TEXT.savingTitle }),
    refs.progressBar, refs.progressCount, refs.progressNow,
    make('p', { class: 'panel-note', text: PLAYLIST_TEXT.savingNote }));
  refs.doneTitle = make('p', { class: 'bmi-done-title', role: 'status', tabindex: '-1' });
  refs.doneHint = make('p', { class: 'bmi-done-hint', text: PLAYLIST_TEXT.doneHint });
  refs.doneNote = make('p', { class: 'bmi-done-note bmi-error' });
  refs.failedTitle = make('h3', { class: 'bmi-failed-title' });
  refs.failedList = make('ul', { class: 'bmi-failed-list' });
  refs.retry = make('button', { type: 'button', text: PLAYLIST_TEXT.retry });
  refs.failed = make('div', { class: 'bmi-failed', hidden: true }, refs.failedTitle, refs.failedList, make('div', { class: 'button-row' }, refs.retry));
  refs.openTree = make('button', { type: 'button', class: 'primary', text: PLAYLIST_TEXT.openTree });
  refs.more = make('button', { type: 'button' });
  refs.finish = make('button', { type: 'button', text: PLAYLIST_TEXT.done });
  refs.done = make('div', { class: 'bmi-done', hidden: true },
    refs.doneTitle, refs.doneHint, refs.doneNote, refs.failed,
    make('div', { class: 'button-row bmi-done-actions' }, refs.openTree, refs.more, refs.finish));
  refs.scroll = make('div', { class: 'bmi-scroll' }, refs.start, refs.preview, refs.saving, refs.done);
  refs.tree = make('select', { id: 'playlist-import-tree' });
  refs.newName = make('input', { id: 'playlist-import-new-name', type: 'text', maxlength: String(TREE_NAME_MAX), autocomplete: 'off', placeholder: PLAYLIST_TEXT.newNamePlaceholder, 'aria-label': PLAYLIST_TEXT.newNameLabel, hidden: true });
  refs.footError = make('p', { class: 'bmi-error bmi-foot-error', role: 'alert' });
  refs.save = make('button', { type: 'button', class: 'primary bmi-save' });
  refs.foot = make('div', { class: 'bmi-foot', hidden: true },
    refs.footError,
    make('div', { class: 'bmi-foot-row' },
      make('div', { class: 'bmi-target' }, make('label', { for: 'playlist-import-tree', text: PLAYLIST_TEXT.treeLabel }), refs.tree, refs.newName),
      refs.save));
  const dialog = make('dialog', { id: PLAYLIST_PANEL_ID, class: 'bmi', 'data-lt-panel': 'card', 'aria-labelledby': 'playlist-import-title' },
    make('div', { class: 'panel-heading' },
      make('div', {}, make('span', { class: 'eyebrow', text: PLAYLIST_TEXT.eyebrow }), make('h2', { id: 'playlist-import-title', text: PLAYLIST_TEXT.title })),
      refs.close),
    refs.scroll,
    refs.foot);
  refs.dialog = dialog;
  doc.body.append(dialog);

  // 진입 가드는 쉬운 추가(shell/quick-add.mjs ensureWritable)와 같은 순서·같은 문구다.
  function ensureWritable() {
    const member = deps.getMember?.();
    if (!member?.snapshot().owned) { deps.openLoginStart?.('new-tree'); return false; }
    if (deps.getSource?.() !== 'server') { deps.resumeMember?.('write'); return false; }
    if (!member.snapshot().writable) { deps.notify?.(DROP_READONLY_NOTICE); deps.openSettingsData?.(); return false; }
    return true;
  }

  function setError(text) { refs.error.textContent = text || ''; }

  // ---- 미리보기 목록 ----
  function thumbSrc(video) {
    return safeYoutubeThumb(video.thumbnailUrl) || youtubeStageThumbUrl(video.videoId, 'mqdefault');
  }

  function buildItem(video) {
    const box = make('input', { type: 'checkbox' });
    box.checked = state.picked.has(video.id);
    const image = make('img', { class: 'bmi-thumb-img', alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer', src: thumbSrc(video) });
    const thumb = make('span', { class: 'bmi-thumb', 'aria-hidden': 'true' }, image);
    image.addEventListener('error', () => { image.hidden = true; thumb.classList.add('is-missing'); });
    const title = make('span', { class: 'bmi-title', text: video.title || PLAYLIST_TEXT.noTitle });
    const meta = make('span', { class: 'bmi-meta' }, make('span', { class: 'bmi-date', text: formatDisplayDate(video.date, deps.dateStyle?.()) }));
    const existsIn = state.existing.get(video.id);
    if (existsIn !== undefined) meta.append(make('span', { class: 'bmi-badge', text: existsIn ? `${PLAYLIST_TEXT.exists} · ${existsIn}` : PLAYLIST_TEXT.exists }));
    const row = { box, title, video };
    box.addEventListener('change', () => { togglePick(video, box.checked); });
    rows.set(video.id, row);
    return make('li', {}, make('label', { class: `bmi-item${existsIn !== undefined ? ' is-existing' : ''}` }, box, thumb, make('span', { class: 'bmi-text' }, title, meta)));
  }

  function renderList() {
    rows = new Map();
    const list = make('ul', { class: 'bmi-items' }, ...(state.result?.videos || []).map(buildItem));
    refs.groups.replaceChildren(make('div', { class: 'bmi-group' }, list));
  }

  function paintScope(box, videos) {
    const scope = scopeState(videos, state.existing, state.picked);
    box.checked = scope.checked;
    box.indeterminate = scope.mixed;
    box.disabled = scope.empty;
  }
  function syncPicks() {
    for (const row of rows.values()) row.box.checked = state.picked.has(row.video.id);
    paintScope(refs.all, state.result?.videos || []);
    refs.count.textContent = pickedCountText(state.picked.size, maxPick);
    paintLimit('');
    refs.save.textContent = saveLabel(state.picked.size);
    refs.save.disabled = state.picked.size === 0;
    refs.footError.textContent = '';
  }
  function paintLimit(refused) {
    const fresh = (state.result?.videos || []).length - state.existing.size;
    refs.limit.textContent = refused || limitNoteText(fresh, maxPick);
    refs.limit.hidden = !refs.limit.textContent;
  }
  function togglePick(video, on) {
    const next = pickOne(state.picked, video.id, on, maxPick);
    state.picked = next.picked;
    syncPicks();
    if (next.refused) paintLimit(limitRefusedText(maxPick));
  }
  function toggleScope(videos, on) {
    const next = pickScope(videos, state.existing, state.picked, on, maxPick);
    state.picked = next.picked;
    syncPicks();
    if (next.clipped) paintLimit(limitRefusedText(maxPick));
  }

  // 새 목록을 받았을 때: 이미 담은 영상을 가려 표시하고, 나머지를 처음 고름으로 둔다.
  function startPreview(result) {
    state.result = result;
    state.view = 'preview';
    state.existing = existingVideoTrees(result.videos, listTrees(), treeName);
    state.picked = new Set(defaultPicked(result.videos, state.existing, maxPick));
    state.target = '';
    state.outcome = null;
    refs.newName.value = '';
    renderList();
    render();
  }

  // ---- 담을 트리 ----
  function treeChoices() {
    return listTrees().map((tree) => ({ id: String(tree?.id || ''), name: treeName(tree), inbox: tree?.inbox === true })).filter((tree) => tree.id);
  }
  function defaultTarget(choices) {
    const pref = deps.quickTargetPreference?.() || null;
    if (pref?.mode === 'fixed' && pref.treeId && choices.some((tree) => tree.id === pref.treeId)) return pref.treeId;
    const current = String(deps.currentTreeId?.() || '');
    if (current && choices.some((tree) => tree.id === current)) return current;
    return (choices.find((tree) => tree.inbox) || choices[0])?.id || NEW_TREE_VALUE;
  }
  function renderTarget() {
    const choices = treeChoices();
    if (state.target !== NEW_TREE_VALUE && !choices.some((tree) => tree.id === state.target)) state.target = defaultTarget(choices);
    refs.tree.replaceChildren(
      ...choices.map((tree) => make('option', { value: tree.id, text: tree.name })),
      make('option', { value: NEW_TREE_VALUE, text: PLAYLIST_TEXT.newTree }));
    refs.tree.value = state.target;
    refs.newName.hidden = state.target !== NEW_TREE_VALUE;
  }

  function render() {
    const view = state.result ? state.view : 'start';
    refs.start.hidden = view !== 'start';
    refs.preview.hidden = view !== 'preview';
    refs.saving.hidden = view !== 'saving';
    refs.done.hidden = view !== 'done';
    refs.foot.hidden = view !== 'preview';
    refs.close.disabled = view === 'saving';
    refs.read.disabled = state.reading;
    refs.url.disabled = state.reading;
    refs.status.textContent = state.reading ? PLAYLIST_TEXT.reading : '';
    if (view === 'preview') {
      refs.summary.textContent = playlistSummaryText(state.result);
      refs.note.hidden = !state.result.truncated;
      refs.note.textContent = state.result.truncated ? PLAYLIST_TEXT.truncated : '';
      renderTarget();
      syncPicks();
    }
    if (view === 'done') renderDone();
  }

  // ---- 한 번에 저장 ----
  function paintProgress({ done, total, video }) {
    refs.progressBar.setAttribute('aria-valuemax', String(total));
    refs.progressBar.setAttribute('aria-valuenow', String(done));
    refs.progressBar.setAttribute('aria-valuetext', progressText(done, total));
    refs.progressBar.style?.setProperty?.('--bmi-progress', `${total ? Math.round((done / total) * 100) : 0}%`);
    refs.progressCount.textContent = progressText(done, total);
    refs.progressNow.textContent = video ? (video.title || PLAYLIST_TEXT.noTitle) : PLAYLIST_TEXT.syncing;
  }

  async function runSave(videos, target) {
    const member = deps.getMember?.();
    state.view = 'saving';
    state.outcome = null;
    deps.holdPanel?.(PLAYLIST_PANEL_ID, true);
    render();
    paintProgress({ done: 0, total: videos.length, video: null });
    refs.progressNow.textContent = '';
    const outcome = await saveBookmarkVideos({
      videos,
      target,
      apply: (...args) => member.apply(...args),
      titleFor: async () => '',
      momentInput: (video) => momentInputForPlaylist(video),
      onProgress: paintProgress,
      pause,
    });
    if (outcome.saved.length) { try { deps.refreshScreen?.(); } catch { /* 화면 갱신 실패는 담기 결과에 영향이 없다 */ } }
    const sync = outcome.saved.length ? await waitForSync(() => member.snapshot(), { timeoutMs: deps.syncWaitMs, pollMs: deps.syncPollMs, wait: deps.wait }) : SYNC_DONE;
    const trees = listTrees();
    const tree = trees.find((item) => item?.id === outcome.treeId) || null;
    state.outcome = { ...outcome, sync, treeName: tree ? treeName(tree) : '' };
    if (tree) state.target = tree.id;
    state.existing = existingVideoTrees(state.result.videos, trees, treeName);
    state.picked = new Set(defaultPicked(state.result.videos, state.existing, maxPick));
    state.view = 'done';
    renderList();
    render();
    refs.doneTitle.focus?.();
    return state.outcome;
  }

  function startSave() {
    if (state.view !== 'preview' || !state.result) return null;
    const trees = listTrees();
    const newName = String(refs.newName.value ?? '').trim();
    const blocked = saveBlockText({ count: state.picked.size, target: state.target, trees, newName, max: maxPick });
    if (blocked) {
      refs.footError.textContent = blocked;
      if (state.target === NEW_TREE_VALUE && (!newName || newName.length > TREE_NAME_MAX)) refs.newName.focus?.();
      return null;
    }
    const videos = state.result.videos.filter((video) => state.picked.has(video.id));
    const tree = trees.find((item) => item?.id === state.target) || null;
    const target = tree
      ? { treeId: tree.id, afterMomentId: latestMomentId(tree) || tree.moments?.find((m) => m.parentId === null)?.id || '' }
      : { newName };
    return runSave(videos, target);
  }

  function retryFailed() {
    const outcome = state.outcome;
    if (state.view !== 'done' || !outcome?.failed.length) return null;
    const tree = listTrees().find((item) => item?.id === outcome.treeId) || null;
    const target = tree
      ? { treeId: tree.id, afterMomentId: latestMomentId(tree) || '' }
      : { newName: String(refs.newName.value ?? '').trim() };
    return runSave(outcome.failed.map((item) => item.video), target);
  }

  function remaining() { return defaultPicked(state.result?.videos || [], state.existing).length; }

  function renderDone() {
    const outcome = state.outcome;
    if (!outcome) return;
    refs.doneTitle.textContent = savedSummaryText({ saved: outcome.saved.length, treeName: outcome.treeName });
    refs.doneNote.textContent = !outcome.saved.length || outcome.sync === SYNC_DONE ? '' : outcome.sync === SYNC_FAILED ? PLAYLIST_TEXT.syncFailed : PLAYLIST_TEXT.syncPending;
    refs.doneNote.hidden = !refs.doneNote.textContent;
    refs.doneHint.hidden = outcome.saved.length === 0;
    refs.failed.hidden = outcome.failed.length === 0;
    refs.failedTitle.textContent = failedTitle(outcome.failed.length);
    refs.failedList.replaceChildren(...outcome.failed.map(({ video, reason }) => make('li', {},
      make('span', { class: 'bmi-failed-name', text: video.title || PLAYLIST_TEXT.noTitle }),
      make('span', { class: 'bmi-failed-why', text: reason }))));
    refs.openTree.hidden = !outcome.treeId || outcome.saved.length === 0;
    const left = remaining();
    refs.more.hidden = left === 0;
    refs.more.textContent = continueLabel(left);
  }

  function backToPreview() {
    if (!state.result) return;
    state.view = 'preview';
    state.outcome = null;
    render();
    refs.another.focus?.();
  }

  // 주소로 서버 미리보기를 받는다. 주소 글자는 이 요청 밖으로 나가지 않는다.
  async function readUrl() {
    if (state.reading) return false;
    setError('');
    const value = String(refs.url.value ?? '').trim();
    if (!value) { setError(PLAYLIST_TEXT.badUrlEmpty); refs.url.focus?.(); return false; }
    state.reading = true;
    render();
    let answer = null;
    try { answer = await fetchPreview(value, fetchImpl); } catch { answer = null; }
    state.reading = false;
    if (!answer?.ok) {
      render();
      setError(answer?.message || PLAYLIST_TEXT.unavailable);
      refs.url.focus?.();
      return false;
    }
    const parsed = playlistVideosOf(answer.preview);
    if (!parsed.videos.length) {
      render();
      setError(PLAYLIST_TEXT.empty);
      refs.url.focus?.();
      return false;
    }
    startPreview(parsed);
    refs.another.focus?.();
    return true;
  }

  function showStart() {
    state.view = 'start';
    state.result = null;
    state.existing = new Map();
    state.picked = new Set();
    state.target = '';
    state.outcome = null;
    refs.groups.replaceChildren();
    setError('');
    render();
    refs.url.focus?.();
  }

  async function open() {
    if (!ensureWritable()) return false;
    maxPick = pickMaxNow();
    await ensureStyle();
    if (!dialog.open) {
      opener = doc.activeElement || null;
      openDialog(dialog);
      deps.onModalShown?.();
    }
    if (state.view === 'done') { if (remaining() > 0) { state.view = 'preview'; state.outcome = null; } else showStart(); }
    render();
    (state.view === 'preview' ? refs.another : refs.url).focus?.();
    return true;
  }

  function close() {
    if (!dialog.open) return false;
    if (state.view === 'saving') { deps.notify?.(PLAYLIST_TEXT.busy); return false; }
    dialog.close();
    return true;
  }

  refs.close.addEventListener('click', close);
  refs.read.addEventListener('click', () => { void readUrl(); });
  refs.url.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault?.(); void readUrl(); } });
  refs.url.addEventListener('input', () => { setError(''); });
  refs.another.addEventListener('click', showStart);
  refs.all.addEventListener('change', () => { toggleScope(state.result?.videos || [], refs.all.checked); });
  refs.tree.addEventListener('change', () => {
    state.target = refs.tree.value || state.target;
    refs.newName.hidden = state.target !== NEW_TREE_VALUE;
    refs.footError.textContent = '';
    if (state.target === NEW_TREE_VALUE) refs.newName.focus?.();
  });
  refs.newName.addEventListener('input', () => { refs.footError.textContent = ''; });
  refs.newName.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault?.(); void startSave(); } });
  refs.save.addEventListener('click', () => { void startSave(); });
  refs.retry.addEventListener('click', () => { void retryFailed(); });
  refs.more.addEventListener('click', backToPreview);
  refs.finish.addEventListener('click', close);
  refs.openTree.addEventListener('click', () => {
    const outcome = state.outcome;
    if (!outcome?.treeId) return;
    const momentId = outcome.saved[0]?.momentId || '';
    if (close()) deps.openBook?.(outcome.treeId, momentId);
  });
  dialog.addEventListener('cancel', (event) => { if (state.view === 'saving') { event.preventDefault?.(); deps.notify?.(PLAYLIST_TEXT.busy); } });
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog || !dialog.getBoundingClientRect) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) close();
  });
  dialog.addEventListener('close', () => {
    deps.holdPanel?.(PLAYLIST_PANEL_ID, false);
    const visible = (node) => !!node?.getClientRects?.().length;
    const target = [opener, $('write-menu'), $('mobile-add'), $('mobile-more')].find(visible) || null;
    opener = null;
    setTimeout(() => target?.focus?.(), 0);
  });

  const view = deps.window || (typeof globalThis.addEventListener === 'function' ? globalThis : null);
  if (view) {
    let wasTop = false;
    view.addEventListener('popstate', () => {
      const modals = [...(doc.querySelectorAll?.('dialog[open]') || [])].filter((node) => node.matches?.(':modal'));
      wasTop = modals[modals.length - 1] === dialog;
    }, true);
    view.addEventListener('popstate', () => { if (wasTop && dialog.open && state.view === 'done') close(); wasTop = false; });
  }

  return { open, close, readUrl, startSave, retryFailed, isOpen: () => !!dialog.open, state: () => ({ view: state.view, count: state.result?.videos.length || 0, reading: state.reading, picked: [...state.picked] }), outcome: () => state.outcome, refs };
}
