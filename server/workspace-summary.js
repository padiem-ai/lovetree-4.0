import { MAX_MOMENTS, MAX_TREES, normalizePrefs, validateState } from '../src/domain.js';
import { repairTreeValues, storedTreesOf } from './workspace-stored.js';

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
  const summary = {
    id: checked.id, subject: checked.subject, title: checked.title, openView: checked.openView,
    coverMomentId, coverDesign: checked.coverDesign, inbox: checked.inbox,
    createdAt: checked.createdAt, updatedAt: checked.updatedAt,
    momentCount: moments.length,
    cover: oneMoment(rawCover, shell),
    root: oneMoment(rawRoot, shell)
  };
  if (checked.coverMode) summary.coverMode = checked.coverMode;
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
