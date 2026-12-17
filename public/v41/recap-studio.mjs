// #2251 4·5단계 C·D 시험판 런타임: 결산 세로 영상(MediaRecorder·canvas)과 그래픽 PNG를 브라우저 안에서 만든다.
// 서버로 아무것도 보내지 않는다(업로드 없음). 그림 파일·썸네일·사진은 읽지 않는다.
// 스위치(?try=recap-trial)가 꺼져 있으면 이 모듈은 아무 입구도, 아무 전역도 만들지 않는다.
import { openDialog } from './dialog-host.mjs';
import { t, getLang, onLangChange } from './i18n/index.mjs';
import { tryOn } from './try-flags.mjs';
import {
  RECAP_TRIAL_FLAG, RECAP_WIDTH, RECAP_HEIGHT, RECAP_SECONDS, RECAP_SCENE_COUNT,
  recapStats, recapScenes, recapFileName, recapTrialAvailable, recapLang
} from './recap-data.mjs';
import { drawRecapFrame, drawRecapStill, drawRecapGraphic, recapPalette } from './recap-canvas.mjs';

export const RECAP_MIME_CANDIDATES = Object.freeze([
  'video/mp4;codecs=avc1.42E01E', 'video/mp4',
  'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'
]);

// 이 브라우저가 만들 수 있는 영상 꼴 하나. webm이 기본이고 mp4는 브라우저가 받을 때만 고른다.
export function pickRecorderMime(win = globalThis) {
  const Recorder = win?.MediaRecorder;
  if (!Recorder || typeof Recorder.isTypeSupported !== 'function') return '';
  for (const type of RECAP_MIME_CANDIDATES) {
    try { if (Recorder.isTypeSupported(type)) return type; } catch {}
  }
  return '';
}

export function videoExtensionOf(type) {
  return /mp4/i.test(String(type || '')) ? 'mp4' : 'webm';
}

// canvas를 정해진 길이만큼 그리며 MediaRecorder로 녹화한다. 소리 없음(비디오 트랙만).
export async function recordRecapCanvas({ canvas, stats, lang = 'ko', seconds = RECAP_SECONDS, fps = 30, onProgress, win = globalThis, doc = globalThis.document } = {}) {
  const Recorder = win?.MediaRecorder;
  if (!Recorder || typeof canvas?.captureStream !== 'function') throw new Error('unsupported');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('unsupported');
  const palette = recapPalette(doc);
  const total = Math.max(0.3, Number(seconds) || RECAP_SECONDS);
  const mime = pickRecorderMime(win);
  const stream = canvas.captureStream(fps);
  const recorder = mime ? new Recorder(stream, { mimeType: mime, videoBitsPerSecond: 4_000_000 }) : new Recorder(stream);
  const chunks = [];
  recorder.ondataavailable = (event) => { if (event.data && event.data.size > 0) chunks.push(event.data); };
  const stopped = new Promise((resolve, reject) => {
    recorder.onstop = () => resolve();
    recorder.onerror = (event) => reject(event?.error || new Error('record-failed'));
  });
  const now = () => (typeof win.performance?.now === 'function' ? win.performance.now() : Date.now());
  drawRecapFrame(ctx, { width: canvas.width, height: canvas.height, time: 0, duration: total, stats, lang, palette });
  recorder.start(200);
  const started = now();
  await new Promise((resolve) => {
    const tick = () => {
      const elapsed = (now() - started) / 1000;
      const at = Math.min(elapsed, Math.max(0, total - 0.001));
      drawRecapFrame(ctx, { width: canvas.width, height: canvas.height, time: at, duration: total, stats, lang, palette });
      if (typeof onProgress === 'function') onProgress(Math.min(1, elapsed / total));
      if (elapsed >= total) { resolve(); return; }
      win.setTimeout(tick, 1000 / fps);
    };
    win.setTimeout(tick, 1000 / fps);
  });
  recorder.stop();
  await stopped;
  try { stream.getTracks().forEach((track) => track.stop()); } catch {}
  const type = String(recorder.mimeType || mime || 'video/webm');
  const blob = new Blob(chunks, { type });
  return { blob, type, size: blob.size, seconds: total };
}

function saveBlob(blob, name, doc = globalThis.document, win = globalThis) {
  const url = URL.createObjectURL(blob);
  const link = doc.createElement('a');
  link.href = url;
  link.download = name;
  link.rel = 'noopener';
  doc.body.appendChild(link);
  link.click();
  link.remove();
  win.setTimeout(() => { try { URL.revokeObjectURL(url); } catch {} }, 4000);
}

function graphicBlob({ kind, stats, lang, transparent }, doc = globalThis.document) {
  const canvas = doc.createElement('canvas');
  canvas.width = RECAP_WIDTH;
  canvas.height = RECAP_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.resolve(null);
  drawRecapGraphic(ctx, { width: canvas.width, height: canvas.height, kind, stats, lang, palette: recapPalette(doc), transparent });
  return new Promise((resolve) => { canvas.toBlob((blob) => resolve(blob), 'image/png'); });
}

function el(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

const state = {
  mode: 'video',
  period: 'year',
  lang: 'ko',
  sceneIndex: 0,
  transparent: false,
  busy: false,
  statusVideo: null,
  statusGraphic: null,
  lastVideo: null,
  runtimeLangBound: false
};

function currentTree(win = globalThis) {
  return win?.LT41?.tree || win?.LT41?.model?.trees?.[0] || null;
}

function statsFor({ period = state.period, win = globalThis } = {}) {
  return recapStats(currentTree(win), { period });
}

// 입구 판정: 내 트리(서버 기록·쓰기 가능) + 시험 스위치가 켜졌을 때만.
export function recapEntryAvailable({ source, owned, writable, tree, win = globalThis } = {}) {
  return recapTrialAvailable({ source, owned, writable, tree, trial: tryOn(RECAP_TRIAL_FLAG, win) });
}

let runtimeWin = null;

function installRuntime(win = globalThis) {
  if (!win || typeof win !== 'object') return;
  runtimeWin = win;
  win.LT41_RECAP = {
    trialFlag: RECAP_TRIAL_FLAG,
    width: RECAP_WIDTH,
    height: RECAP_HEIGHT,
    seconds: RECAP_SECONDS,
    open: (mode) => openRecapStudio({ mode, win }),
    state: () => ({ ...state }),
    stats: (options = {}) => recapStats(currentTree(win), { period: options.period || state.period }),
    scenes: (lang) => recapScenes(statsFor({ period: state.period, win }), lang || state.lang),
    // 시험·검사용: 정해진 초만큼 실제로 녹화한다(기본 21초, 검사는 2초).
    record: async ({ seconds = RECAP_SECONDS, download = false, period = state.period, lang = state.lang } = {}) => {
      const stats = statsFor({ period, win });
      const doc = win.document;
      const canvas = doc.createElement('canvas');
      canvas.width = RECAP_WIDTH;
      canvas.height = RECAP_HEIGHT;
      const result = await recordRecapCanvas({ canvas, stats, lang, seconds, win, doc });
      const name = recapFileName(stats, 'video', lang, videoExtensionOf(result.type));
      if (download) saveBlob(result.blob, name, doc, win);
      return { size: result.size, type: result.type, name, seconds: result.seconds };
    },
    exportGraphic: async ({ kind = 'tree', transparent = false, download = false, period = state.period, lang = state.lang } = {}) => {
      const stats = statsFor({ period, win });
      const doc = win.document;
      const blob = await graphicBlob({ kind, stats, lang, transparent }, doc);
      if (!blob) return { size: 0, name: '', width: RECAP_WIDTH, height: RECAP_HEIGHT };
      const name = recapFileName(stats, kind, lang, 'png');
      if (download) saveBlob(blob, name, doc, win);
      return { size: blob.size, name, width: RECAP_WIDTH, height: RECAP_HEIGHT };
    }
  };
}

function refreshMenuPanels(win) {
  // 트리 메뉴가 열려 있는 동안 스위치가 바뀌는 일은 없지만, 닫았을 때 다음 열기가 새 판정을 쓰도록 아무것도 남기지 않는다.
  void win;
}

export function openRecapStudio({ mode = 'video', win = globalThis } = {}) {
  const doc = win?.document;
  const dialog = doc?.getElementById('recap-panel');
  const body = doc?.getElementById('recap-body');
  if (!dialog || !body) return false;
  if (!tryOn(RECAP_TRIAL_FLAG, win)) return false;
  installRuntime(win);
  state.mode = mode === 'graphic' ? 'graphic' : 'video';
  state.lang = recapLang(getLang());
  state.sceneIndex = 0;
  state.busy = false;
  state.statusVideo = null;
  state.statusGraphic = null;
  if (!state.runtimeLangBound) {
    state.runtimeLangBound = true;
    onLangChange(() => { if (dialog.open) render(win); });
  }
  render(win);
  openDialog(dialog);
  return true;
}

function render(win) {
  const doc = win.document;
  const body = doc.getElementById('recap-body');
  if (!body) return;
  body.textContent = '';
  const stats = statsFor({ win });
  const scenes = recapScenes(stats, state.lang);
  const palette = recapPalette(doc);

  body.append(el(doc, 'p', 'recap-note', t('recap.note')));

  // ── 기간·언어 ──
  const controls = el(doc, 'div', 'recap-controls');
  const periodGroup = el(doc, 'div', 'recap-control-group');
  periodGroup.setAttribute('role', 'group');
  periodGroup.setAttribute('aria-label', t('recap.periodLabel'));
  periodGroup.append(el(doc, 'span', 'recap-control-label', t('recap.periodLabel')));
  for (const [value, key] of [['year', 'recap.periodYear'], ['all', 'recap.periodAll']]) {
    const chip = el(doc, 'button', 'recap-chip', t(key));
    chip.type = 'button';
    chip.dataset.recapPeriod = value;
    chip.setAttribute('aria-pressed', String(state.period === value));
    chip.addEventListener('click', () => { state.period = value; state.sceneIndex = 0; state.statusVideo = null; state.statusGraphic = null; render(win); });
    periodGroup.append(chip);
  }
  const langGroup = el(doc, 'div', 'recap-control-group');
  langGroup.setAttribute('role', 'group');
  langGroup.setAttribute('aria-label', t('recap.langLabel'));
  langGroup.append(el(doc, 'span', 'recap-control-label', t('recap.langLabel')));
  for (const [value, label] of [['ko', '한국어'], ['en', 'English']]) {
    const chip = el(doc, 'button', 'recap-chip', label);
    chip.type = 'button';
    chip.dataset.recapLang = value;
    chip.setAttribute('aria-pressed', String(state.lang === value));
    chip.addEventListener('click', () => { state.lang = value; state.statusVideo = null; state.statusGraphic = null; render(win); });
    langGroup.append(chip);
  }
  controls.append(periodGroup, langGroup);
  body.append(controls);

  body.append(el(doc, 'p', 'recap-summary', t('recap.summary', { count: stats.momentCount })));

  // ── 모드 탭 ──
  const tabs = el(doc, 'div', 'recap-tabs');
  for (const [value, key] of [['video', 'recap.videoTab'], ['graphic', 'recap.graphicTab']]) {
    const tab = el(doc, 'button', 'recap-tab', t(key));
    tab.type = 'button';
    tab.dataset.recapMode = value;
    tab.setAttribute('aria-pressed', String(state.mode === value));
    tab.addEventListener('click', () => { state.mode = value; render(win); });
    tabs.append(tab);
  }
  body.append(tabs);

  if (state.mode === 'video') renderVideoSection(doc, body, { stats, scenes, palette, win });
  else renderGraphicSection(doc, body, { stats, scenes, palette, win });
}

function renderVideoSection(doc, body, { stats, scenes, palette, win }) {
  const wrap = el(doc, 'div', 'recap-preview-wrap');
  const canvas = el(doc, 'canvas', 'recap-preview');
  canvas.width = 360;
  canvas.height = 640;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', t('recap.previewAria'));
  const ctx = canvas.getContext('2d');
  if (ctx) drawRecapStill(ctx, { width: canvas.width, height: canvas.height, sceneIndex: state.sceneIndex, stats, lang: state.lang, palette });
  wrap.append(canvas);

  const nav = el(doc, 'div', 'recap-scene-nav');
  const prev = el(doc, 'button', 'recap-chip', '‹');
  prev.type = 'button';
  prev.setAttribute('aria-label', t('recap.prevScene'));
  prev.disabled = state.sceneIndex <= 0;
  prev.addEventListener('click', () => { state.sceneIndex = Math.max(0, state.sceneIndex - 1); render(win); });
  const next = el(doc, 'button', 'recap-chip', '›');
  next.type = 'button';
  next.setAttribute('aria-label', t('recap.nextScene'));
  next.disabled = state.sceneIndex >= RECAP_SCENE_COUNT - 1;
  next.addEventListener('click', () => { state.sceneIndex = Math.min(RECAP_SCENE_COUNT - 1, state.sceneIndex + 1); render(win); });
  const sceneLabel = el(doc, 'span', 'recap-scene-label', `${t('recap.sceneOf', { index: state.sceneIndex + 1, total: RECAP_SCENE_COUNT })} · ${scenes[state.sceneIndex].kicker}`);
  nav.append(prev, sceneLabel, next);
  wrap.append(nav);
  body.append(wrap);

  body.append(el(doc, 'p', 'recap-video-meta', t('recap.videoMeta', { seconds: RECAP_SECONDS })));

  const row = el(doc, 'div', 'button-row');
  const make = el(doc, 'button', 'primary recap-make-video', state.busy ? t('recap.makingVideo') : t('recap.makeVideo'));
  make.type = 'button';
  make.dataset.recapAction = 'make-video';
  make.disabled = state.busy;
  const status = el(doc, 'p', 'recap-status', state.statusVideo?.text || '');
  status.setAttribute('role', 'status');
  if (state.statusVideo?.tone) status.dataset.tone = state.statusVideo.tone;
  const progress = el(doc, 'progress', 'recap-progress');
  progress.max = 1;
  progress.value = 0;
  progress.hidden = true;
  make.addEventListener('click', async () => {
    const fresh = statsFor({ win });
    if (!fresh.momentCount) {
      state.statusVideo = { text: t('recap.emptyPeriod'), tone: 'error' };
      render(win);
      return;
    }
    state.busy = true;
    state.statusVideo = { text: t('recap.makingVideo'), tone: '' };
    render(win);
    const liveProgress = doc.querySelector('.recap-progress');
    if (liveProgress) liveProgress.hidden = false;
    try {
      const canvasEl = doc.createElement('canvas');
      canvasEl.width = RECAP_WIDTH;
      canvasEl.height = RECAP_HEIGHT;
      const result = await recordRecapCanvas({
        canvas: canvasEl, stats: fresh, lang: state.lang, seconds: RECAP_SECONDS, win, doc,
        onProgress: (value) => { const bar = doc.querySelector('.recap-progress'); if (bar) { bar.hidden = false; bar.value = value; } }
      });
      const name = recapFileName(fresh, 'video', state.lang, videoExtensionOf(result.type));
      saveBlob(result.blob, name, doc, win);
      state.lastVideo = { name, size: result.size, type: result.type };
      state.statusVideo = { text: t('recap.videoDone'), tone: 'ok' };
      state.busy = false;
      render(win);
      const liveStatus = doc.querySelector('.recap-status');
      if (liveStatus) liveStatus.dataset.tone = 'ok';
      return;
    } catch (error) {
      state.busy = false;
      state.statusVideo = { text: error?.message === 'unsupported' ? t('recap.videoUnsupported') : t('recap.videoUnsupported'), tone: 'error' };
      render(win);
      return;
    }
  });
  row.append(make);
  body.append(row, status, progress);
  if (state.lastVideo && state.statusVideo?.tone === 'ok') {
    const again = el(doc, 'button', 'recap-chip recap-download', t('recap.downloadAgain'));
    again.type = 'button';
    again.addEventListener('click', () => { void win.LT41_RECAP?.record({ seconds: RECAP_SECONDS, download: true, period: state.period, lang: state.lang }); });
    body.append(again);
  }
}

function renderGraphicSection(doc, body, { stats, scenes, win }) {
  void scenes;
  const checkRow = el(doc, 'label', 'recap-check');
  const box = el(doc, 'input', '');
  box.type = 'checkbox';
  box.checked = state.transparent;
  box.addEventListener('change', () => { state.transparent = box.checked; });
  checkRow.append(box, el(doc, 'span', '', t('recap.transparent')));
  body.append(checkRow);
  body.append(el(doc, 'p', 'recap-note', t('recap.graphicNote')));

  const row = el(doc, 'div', 'button-row');
  const kinds = [
    ['tree', 'recap.pngTree', () => true],
    ['title', 'recap.pngTitle', () => !!stats.firstMoment],
    ['note', 'recap.pngNote', () => !!stats.noteMoment],
    ['ending', 'recap.pngEnding', () => true]
  ];
  for (const [kind, key, available] of kinds) {
    const button = el(doc, 'button', 'recap-chip', t(key));
    button.type = 'button';
    button.dataset.recapGraphic = kind;
    button.disabled = state.busy || !available();
    button.addEventListener('click', async () => {
      const fresh = statsFor({ win });
      if (kind === 'title' && !fresh.firstMoment) { state.statusGraphic = { text: t('recap.needTitle'), tone: 'error' }; render(win); return; }
      if (kind === 'note' && !fresh.noteMoment) { state.statusGraphic = { text: t('recap.needNote'), tone: 'error' }; render(win); return; }
      const blob = await graphicBlob({ kind, stats: fresh, lang: state.lang, transparent: state.transparent }, doc);
      if (!blob) { state.statusGraphic = { text: t('recap.videoUnsupported'), tone: 'error' }; render(win); return; }
      const name = recapFileName(fresh, kind, state.lang, 'png');
      saveBlob(blob, name, doc, win);
      state.statusGraphic = { text: t('recap.pngDone'), tone: 'ok' };
      render(win);
    });
    row.append(button);
  }
  body.append(row);
  const status = el(doc, 'p', 'recap-status', state.statusGraphic?.text || '');
  status.setAttribute('role', 'status');
  if (state.statusGraphic?.tone) status.dataset.tone = state.statusGraphic.tone;
  body.append(status);
}

// 닫혔을 때 런타임 판만 정리한다(전역 LT41_RECAP 은 검사가 부를 수 있게 남긴다).
if (typeof globalThis.document !== 'undefined') {
  globalThis.document.addEventListener('close', (event) => {
    if (event.target?.id === 'recap-panel') {
      state.busy = false;
      refreshMenuPanels(runtimeWin || globalThis);
    }
  }, true);
}
