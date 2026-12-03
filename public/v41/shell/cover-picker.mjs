// #2017 시제품: 책 표지 고르기 창(서재 ⋯ '표지 바꾸기' · 책 ⋯ '이 순간을 표지로'가 같은 창을 연다).
// 그 트리 순간들의 썸네일 격자에서 누르면 그 순간이 표지가 되고, 영상 순간이면 같은 영상의 장면 썸네일 3장으로 장면까지 고른다.
// '처음대로'는 자동 표지(첫 영상 순간)로 돌린다. 저장은 트리의 기존 표지 칸(coverMode·coverMomentId)과 장면 번호(coverScene,
// 문서 안 칸)만 쓴다 — 트리 관리 창이 쓰는 같은 고치기(editTree)다. 내 트리에서만, 쓸 수 있을 때만(첫 열기 미리보기 중에는 잠근다).
import { escapeHtml as esc } from '../html-escape.mjs';
import { coverModeOf, normalizeCoverScene } from '../domain.mjs';
import { youtubeIdFrom } from '../youtube-id.mjs';
import { coverVideoFor, coverSceneThumb } from '../views/shelf/shelf-model.mjs';

const SCENES = [[0, '기본'], [1, '장면 1'], [2, '장면 2'], [3, '장면 3']];
const videoIdOf = moment => youtubeIdFrom(moment?.url || moment?.externalUrl || '', { allowThumbnail: false });
let dialog = null, current = null;

function ensureDialog() {
  if (dialog) return dialog;
  dialog = document.createElement('dialog');
  dialog.id = 'cover-picker';
  dialog.dataset.ltPanel = 'center';
  dialog.className = 'cover-picker';
  dialog.setAttribute('aria-labelledby', 'cover-picker-title');
  dialog.innerHTML = '<div class="panel-heading"><div><span class="eyebrow" id="cover-picker-tree"></span><h2 id="cover-picker-title">표지 바꾸기</h2></div>'
    + '<button type="button" class="close" data-cover-close aria-label="표지 바꾸기 닫기">×</button></div>'
    + '<p class="cover-picker-note" id="cover-picker-note" role="status" aria-live="polite"></p>'
    + '<div class="cover-picker-body"><div class="cover-picker-preview" aria-hidden="true"><span class="cover-picker-book"><img alt="" hidden><span class="cover-picker-book-band"></span></span></div>'
    + '<div class="cover-picker-lists"><h3 class="cover-picker-label">순간에서 고르기</h3><div class="cover-picker-grid" id="cover-picker-grid"></div>'
    + '<h3 class="cover-picker-label" id="cover-picker-scene-label" hidden>장면 고르기</h3><div class="cover-picker-scenes" id="cover-picker-scenes" role="radiogroup" aria-labelledby="cover-picker-scene-label" hidden></div></div></div>'
    + '<div class="cover-picker-actions"><button type="button" data-cover-auto>처음대로</button><button type="button" class="primary" data-cover-close>다 골랐어요</button></div>';
  document.body.append(dialog);
  dialog.addEventListener('click', event => {
    if (event.target === dialog || event.target.closest('[data-cover-close]')) { dialog.close(); return; }
    const pick = event.target.closest('[data-cover-moment]');
    if (pick) { save({ momentId: pick.dataset.coverMoment, scene: 0 }); return; }
    const scene = event.target.closest('[data-cover-scene]');
    if (scene) { save({ momentId: current?.tree?.coverMomentId || '', scene: Number(scene.dataset.coverScene) }); return; }
    if (event.target.closest('[data-cover-auto]')) save({ auto: true });
  });
  return dialog;
}

function liveTree() {
  return current?.getModel?.()?.trees?.find(tree => tree.id === current.treeId) || null;
}
function canWrite() {
  const snap = current?.getMember?.()?.snapshot?.();
  return !!(snap?.owned && snap?.writable);
}

function paint() {
  const tree = liveTree();
  if (!tree) { dialog.close(); return; }
  current.tree = tree;
  const writable = canWrite();
  const mode = coverModeOf(tree);
  const chosenId = mode === 'moment' ? tree.coverMomentId || '' : '';
  const scene = normalizeCoverScene(tree.coverScene);
  dialog.querySelector('#cover-picker-tree').textContent = tree.title || '트리';
  const note = dialog.querySelector('#cover-picker-note');
  if (!writable) note.textContent = '기록을 다 불러오면 표지를 바꿀 수 있어요.';
  else if (current.message) note.textContent = current.message;
  else note.textContent = mode === 'moment' ? '고른 순간이 표지예요.' : '지금은 자동 표지예요(첫 영상 순간).';
  // 지금 표지 미리보기(서재와 같은 규칙).
  const video = coverVideoFor(tree);
  const img = dialog.querySelector('.cover-picker-book img');
  if (video) { img.src = coverSceneThumb(video.videoId, video.scene); img.hidden = false; } else { img.removeAttribute('src'); img.hidden = true; }
  dialog.querySelector('.cover-picker-book-band').textContent = tree.title || '';
  const moments = (tree.moments || []).filter(moment => videoIdOf(moment));
  dialog.querySelector('#cover-picker-grid').innerHTML = moments.length ? moments.map(moment => {
    const id = videoIdOf(moment), on = moment.id === chosenId;
    return '<button type="button" class="cover-picker-moment" data-cover-moment="' + esc(moment.id) + '" aria-pressed="' + on + '"' + (writable ? '' : ' disabled') + '>'
      + '<img src="' + esc(coverSceneThumb(id, 0)) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"><span>' + esc(moment.title || '순간') + '</span></button>';
  }).join('') : '<p class="cover-picker-empty">영상 순간이 없어요. 지금은 표지 색으로 보여요.</p>';
  const chosen = chosenId ? moments.find(moment => moment.id === chosenId) : null;
  const sceneBox = dialog.querySelector('#cover-picker-scenes');
  sceneBox.hidden = !chosen;
  dialog.querySelector('#cover-picker-scene-label').hidden = !chosen;
  sceneBox.innerHTML = chosen ? SCENES.map(([value, label]) => '<button type="button" role="radio" class="cover-picker-scene" data-cover-scene="' + value + '" aria-checked="' + (value === scene) + '"' + (writable ? '' : ' disabled') + '>'
    + '<img src="' + esc(coverSceneThumb(videoIdOf(chosen), value)) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"><span>' + label + '</span></button>').join('') : '';
  dialog.querySelector('[data-cover-auto]').disabled = !writable || mode !== 'moment';
}

function save({ momentId = '', scene = 0, auto = false }) {
  const tree = liveTree(), member = current?.getMember?.();
  if (!tree || !member || !canWrite()) { current.message = ''; paint(); return; }
  const payload = { title: tree.title, subject: tree.subject, openView: tree.openView, coverDesign: tree.coverDesign || '' };
  if (auto) Object.assign(payload, { coverMomentId: tree.coverMomentId || '', coverMode: 'basic', coverScene: 0 });
  else Object.assign(payload, { coverMomentId: momentId, coverMode: 'moment', coverScene: normalizeCoverScene(scene) });
  try {
    member.apply('editTree', payload, { treeId: tree.id });
    current.message = auto ? '자동 표지로 돌렸어요.' : '표지를 바꿨어요.';
    // 셸 모델은 고친 뒤 다음 차례에 갈아 끼워진다 — 그때 한 번 더 그린다.
    setTimeout(() => { if (dialog?.open) paint(); }, 150);
  } catch (error) {
    current.message = error?.message || '표지를 바꾸지 못했어요.';
  }
  paint();
}

export function openCoverPicker({ treeId, momentId = '', getModel, getMember, notify } = {}) {
  ensureDialog();
  current = { treeId, getModel, getMember, notify, message: '' };
  if (!liveTree()) return false;
  paint();
  if (!dialog.open) dialog.showModal();
  // 책 ⋯ '이 순간을 표지로': 그 순간이 영상이면 표지로 고른 채 연다(장면은 창에서 이어 고른다).
  const tree = liveTree();
  const wanted = momentId && tree.moments.find(moment => moment.id === momentId);
  if (wanted && videoIdOf(wanted) && canWrite() && !(coverModeOf(tree) === 'moment' && tree.coverMomentId === momentId)) save({ momentId, scene: 0 });
  else if (wanted && !videoIdOf(wanted)) { current.message = '영상 순간만 표지로 고를 수 있어요(시제품).'; paint(); }
  dialog.querySelector('[aria-pressed="true"],[data-cover-moment],[data-cover-close]')?.focus();
  return true;
}
