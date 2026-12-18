import { MSG, postViewMessage } from '../frame-messages.mjs';
// #417: 보드·지도 머리의 트리 제목 ▾ — 책(#416)과 같은 내용·키보드 동작.
// 목록은 셸이 넘긴 window.parent.LT41(tree·trees)에서 읽고(board.js 관례), 이동은 셸이 듣는
// lt41-open-view 메시지(messages.mjs)로 같은 보기(보드·지도)를 연다. 셸 파일은 부르기만 한다.
// 공유·예시(읽기 전용)에서는 ▾와 ← 내 트리를 숨긴다(셸의 트리 선택도 로그인한 내 기록에서만 보인다).
import {treeTitleText} from '/v41/book-usability.mjs';
import {inboxCountLabel,pickerLabel} from '/v41/inbox-model.mjs';
import {coverChoice, COVER_PALETTE} from '/v41/views/shelf/shelf-model.mjs';
import {thumbnailCandidates, coverFallbackAttrs, mountThumbFallback} from '/v41/thumb-fallback.mjs';
import {t as tr} from '/v41/i18n/index.mjs';

const t = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function context() {
  try { if (window.parent === window) return null; return window.parent.LT41 || null; } catch { return null; }
}
// 읽기 전용 판정: 셸의 트리 선택(로그인한 내 기록에서만 보임)과 보드 저장 판정(board.js)을 따른다.
function readOnly() {
  const c = context();
  return !c || c.source !== 'server' || c.writable !== true;
}
function describeUrl(value) {
  try { return window.parent.LTMedia?.describe(value) || {kind: 'none', privateFile: false, loadUrl: ''}; }
  catch { return {kind: 'none', privateFile: false, loadUrl: ''}; }
}
// 표지 판정은 책장과 같은 규칙(shelf-model coverChoice)에 맞춘 최소 모양으로 넘긴다.
function coverMomentOf(tree) {
  const moments = Array.isArray(tree.moments) ? tree.moments : [];
  const raw = (tree.coverMomentId ? moments.find(m => m.id === tree.coverMomentId) : null) || moments[0] || null;
  if (!raw) return null;
  const media = describeUrl(raw.url || '');
  const cands = thumbnailCandidates(raw, {autoLoad: true});
  const type = media.kind === 'photo' ? 'photo' : (media.kind === 'video' || media.kind === 'youtube') ? 'video' : raw.url ? 'link' : 'memo';
  const photo = media.kind === 'photo' && media.privateFile ? media.loadUrl : (raw.image || '');
  const image = photo || cands[0] || '';
  return {id: raw.id, type, image, youtubeThumb: !!(!photo && cands[0]), candidates: cands.length ? cands : (image ? [image] : [])};
}
// 셸 트리 드롭다운(#380)·책(#416)과 같은 순서: 모아둔 순간 트리가 먼저.
function treeRows() {
  const c = context();
  if (!c?.tree) return [];
  const list = Array.isArray(c.trees) && c.trees.length ? c.trees : [c.tree];
  return list.map(tree => ({
    id: tree.id,
    title: tree.title,
    inbox: tree.inbox === true,
    count: tree.moments?.length || 0,
    cover: coverMomentOf(tree),
    coverDesign: tree.coverDesign || '',
    coverMode: tree.coverMode || '',
    coverMomentId: tree.coverMomentId || ''
  })).sort((a, b) => Number(b.inbox) - Number(a.inbox));
}
// #2135: 다른 화면과 같은 이름(모아둔 순간 N).
const countText = row => row.inbox ? inboxCountLabel(row.count, pickerLabel(row)) : tr('treeTitle.momentCount', {count: row.count});
function coverSpan(row, index) {
  const choice = coverChoice({coverMode: row.coverMode, coverMomentId: row.coverMomentId, coverDesign: row.coverDesign, moments: row.cover ? [row.cover] : []}, index, COVER_PALETTE);
  const fb = choice.coverMedia ? coverFallbackAttrs(row.cover?.candidates || [choice.coverMedia]) : '';
  const thumb = choice.coverMedia ? '<img src="' + t(choice.coverMedia) + '"' + fb + ' alt="" loading="lazy" referrerpolicy="no-referrer">' : '';
  return '<span class="tree-cover"' + (choice.design ? ' data-cover-design="' + t(choice.design) + '"' : '') + ' style="background-color:' + t(choice.color) + '" aria-hidden="true">' + thumb + '</span>';
}

export function mountTreeTitle({view}) {
  const trigger = document.getElementById('treeTitleBtn');
  const menu = document.getElementById('treeMenuPanel');
  const title = document.getElementById('treeTitleText');
  const back = document.getElementById('shelfBackBtn');
  const ro = readOnly();
  const caret = trigger ? trigger.querySelector('.tree-title-caret') : null;
  if (ro) { if (caret) caret.hidden = true; if (back) back.hidden = true; }
  // ← 서재: 제목·메뉴 유무와 무관하게 붙인다(띠를 걷어내면 제목만 사라지고 단추 자체는 남는다).
  if (back && !ro) back.addEventListener('click', () => { postViewMessage({type: MSG.navigate, view: 'track32-bookshelf.html'}); });
  if (!trigger || !menu || !title) return;
  const name = treeTitleText(context()?.tree?.title || '');
  if (name) title.textContent = name;
  // (#420의 '.app 굴림 0 복귀' 임시 가드는 #428에서 숨은 프레임을 inert로 막으면서 걷어냈다 —
  //  숨은 프레임 문서가 초점을 청해도 초점 자체가 일어나지 않아 .app이 굴러가지 않는다.)
  if (ro) return; /* 공유·예시에서는 트리를 고르지 못한다(셸과 같다) */
  const currentId = () => context()?.tree?.id || '';
  function close() { if (menu.hidden) return; menu.hidden = true; trigger.setAttribute('aria-expanded', 'false'); }
  function open() {
    const rows = treeRows();
    if (!rows.length) return;
    const cur = currentId();
    menu.innerHTML = rows.map((row, index) => '<button type="button" role="menuitemradio" class="tree-item" data-tree-id="' + t(row.id) + '" aria-checked="' + (row.id === cur) + '">' + coverSpan(row, index) + '<span class="tree-name">' + t(treeTitleText(row.title)) + '</span><span class="tree-count">' + t(countText(row)) + '</span>' + (row.id === cur ? '<span class="tree-check" aria-hidden="true">✓</span>' : '') + '</button>').join('');
    menu.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    menu.querySelector('button')?.focus();
  }
  trigger.addEventListener('click', e => { e.stopPropagation(); if (menu.hidden) open(); else close(); });
  menu.addEventListener('click', e => {
    const row = e.target.closest('[data-tree-id]');
    if (!row) return;
    close();
    const id = row.dataset.treeId;
    if (!id || id === currentId()) return;
    postViewMessage({type: MSG.openView, treeId: id, view});
  });
  document.addEventListener('click', e => { if (!menu.hidden && !e.target.closest('.tree-title')) close(); });
  // 캡처 단계에서 듣는다 — 메뉴가 열려 있으면 맨 위 겹이므로, 셸이 화면에 붙이는 Esc 닫기
  // (view-a11y의 상세 패널 닫기)보다 먼저 가져간다. 그렇지 않으면 그 닫기 클릭이 '바깥 누르기'로
  // 메뉴까지 닫아 초점을 잃는다.
  document.addEventListener('keydown', e => {
    // Esc: 닫기 전에 단추로 초점을 옮긴다 — 숨긴 뒤에 옮기면 숨겨진 행의 초점 정리가 이긴다.
    if (e.key === 'Escape' && !menu.hidden) { e.preventDefault(); e.stopPropagation(); trigger.focus(); close(); return; }
    if (menu.hidden) return;
    const items = [...menu.querySelectorAll('button')], at = items.indexOf(document.activeElement);
    if (at < 0) return;
    if (e.key === 'ArrowDown' || e.key === 'Down') { e.preventDefault(); e.stopPropagation(); items[(at + 1) % items.length].focus(); }
    else if (e.key === 'ArrowUp' || e.key === 'Up') { e.preventDefault(); e.stopPropagation(); items[(at - 1 + items.length) % items.length].focus(); }
  }, true);
}

// 보드·지도 화면만 스스로 붙는다(책은 #416의 자기 구현을 그대로 쓴다).
const screen = document.documentElement.dataset.v41Screen;
if (screen === 'board' || screen === 'network') {
  mountThumbFallback(document);
  mountTreeTitle({view: screen});
}
