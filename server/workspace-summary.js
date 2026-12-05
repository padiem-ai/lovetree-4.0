import { MAX_MOMENTS, MAX_TREES, normalizeCoverScene, normalizePrefs, validateState } from '../public/v41/domain.mjs';
import { repairTreeValues, storedTreesOf, readStoredTree } from './workspace-stored.js';

// #1871: 트리 요약 읽기. 순간 전체를 검증하지 않고 트리 겉 정보(이름·표지·개수·갱신 시각)와
// 표지·시작 순간 두 개만 읽는다. 겉 정보는 전체 읽기와 같은 검증기를 거쳐 같은 값으로 정리한다.
// 순간 내용이 어긋난 트리는 여기서는 알 수 없다 — 그 트리를 열 때(readStoredTree) 읽을 수 없음으로 알린다.
function shellMoment(now) {
  return { id: 'shell', parentId: null, title: '요약', note: '', emotion: '설렘', date: '2026-01-01', relation: '', url: '', links: [], createdAt: now };
}

function oneMoment(rawMoment, shell) {
  if (!rawMoment || typeof rawMoment !== 'object' || Array.isArray(rawMoment)) return null;
  try {
    const checked = validateState({
      version: 1, prefs: undefined,
      trees: [{ ...shell, coverMomentId: '', moments: [{ ...rawMoment, parentId: null, links: [] }] }]
    }).trees[0].moments[0];
    return { ...checked, parentId: rawMoment.parentId ?? null, links: [] };
  } catch { return null; }
}

function summarizeRawTree(raw, now) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !Array.isArray(raw.moments) || raw.moments.length > MAX_MOMENTS) return null;
  const repaired = repairTreeValues(raw, now);
  const { moments, paths: _paths, ...rest } = repaired;
  const shell = { ...rest, coverMomentId: '' };
  let checked;
  try {
    checked = validateState({ version: 1, prefs: undefined, trees: [{ ...shell, moments: [shellMoment(now)] }] }).trees[0];
  } catch { return null; }
  const coverMomentId = typeof repaired.coverMomentId === 'string' ? repaired.coverMomentId : '';
  const rawCover = coverMomentId ? moments.find(moment => moment?.id === coverMomentId) : null;
  const rawRoot = moments.find(moment => moment?.parentId === null);
  // 마지막 순간 날짜(서재 책 아래 '며칠 전 추가' 줄). 저장된 순간의 날짜는 도메인 검증을 거쳐 쓰인 값이라 그대로 비교한다.
  // 미리보기에서도 이 줄을 같은 자리에 그려, 전체 문서가 온 뒤 책 카드 높이가 바뀌지 않게 한다.
  let lastDate = '';
  for (const moment of moments) {
    const date = moment?.date;
    if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && date > lastDate) lastDate = date;
  }
  const summary = {
    id: checked.id, subject: checked.subject, title: checked.title, openView: checked.openView,
    coverMomentId, coverDesign: checked.coverDesign, inbox: checked.inbox,
    createdAt: checked.createdAt, updatedAt: checked.updatedAt,
    momentCount: moments.length,
    ...(checked.visitSource ? {visitSource:checked.visitSource} : {}),
    lastDate,
    cover: oneMoment(rawCover, shell),
    root: oneMoment(rawRoot, shell)
  };
  if (checked.coverMode) summary.coverMode = checked.coverMode;
  // #2017: 표지 장면도 미리보기 표지가 전체 문서와 같게 그리도록 함께 내려 준다.
  const coverScene = normalizeCoverScene(repaired.coverScene);
  if (coverScene) summary.coverScene = coverScene;
  return summary;
}

// 돌려주는 값: 문서 뼈대가 어긋나면 null, 아니면 { trees: 요약 목록, skipped: 빠진 개수 }.
// 같은 id는 먼저 나온 것만 남기고 inbox는 앞선 트리가 참이면 거짓으로 정리한다(전체 읽기와 같은 규칙).
export function summarizeStoredDocument(doc, now = new Date().toISOString()) {
  const raws = storedTreesOf(doc);
  if (!raws) return null;
  const trees = [];
  const seen = new Set();
  let skipped = 0;
  let inboxTaken = false;
  for (const raw of raws) {
    const summary = summarizeRawTree(raw, now);
    if (!summary || seen.has(summary.id) || trees.length >= MAX_TREES) { skipped += 1; continue; }
    seen.add(summary.id);
    if (summary.inbox && inboxTaken) summary.inbox = false;
    if (summary.inbox) inboxTaken = true;
    trees.push(summary);
  }
  return { trees, skipped };
}

export const summaryPrefsOf = doc => normalizePrefs(doc?.prefs);

// #1871: 첫 열기 미리보기. 고른 트리 밖의 순간이 이 개수를 넘는 계정만 '트리 요약 + 고른 트리 하나'로 먼저 답한다.
// 그보다 작은 계정이나 순간이 한 트리에 몰린 계정은 전체 문서가 곧 첫 화면에 필요한 전부라 전체 읽기로 답한다
// (요청 한 번으로 끝나므로 작은 계정은 예전과 같다).
export const OPEN_PREVIEW_MIN_OTHER_MOMENTS = 1500;

// 돌려주는 값: 미리보기로 답할 계정이면 { trees: 요약 목록, skipped: 빠진 개수, tree: 고른 트리(검증됨) }, 아니면 null.
// 고를 트리는 요청한 id가 요약에 있으면 그 트리, 없으면 첫 트리다. 고른 트리를 읽지 못하면 null(전체 읽기가 판정한다).
export function openPreviewOf(doc, wantedTreeId = null, now = new Date().toISOString()) {
  const raws = storedTreesOf(doc);
  if (!raws) return null;
  let total = 0;
  for (const raw of raws) total += Array.isArray(raw?.moments) ? raw.moments.length : 0;
  if (total <= OPEN_PREVIEW_MIN_OTHER_MOMENTS) return null;
  const found = summarizeStoredDocument(doc, now);
  if (!found || !found.trees.length) return null;
  const chosen = found.trees.find(tree => tree.id === wantedTreeId) ?? found.trees[0];
  let others = 0;
  for (const tree of found.trees) if (tree !== chosen) others += tree.momentCount;
  if (others <= OPEN_PREVIEW_MIN_OTHER_MOMENTS) return null;
  const read = readStoredTree(doc, chosen.id, now);
  if (read.status !== 'ok') return null;
  return { trees: found.trees, skipped: found.skipped, tree: read.tree };
}
