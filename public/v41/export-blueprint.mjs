// #2251 1단계: 편집 설계도 내보내기(순수 함수). 이슈 아이디어 E.
// 내 트리 순간들을 가지 순서대로 CSV(엑셀용)·JSON으로 바꿉니다. 영상 파일·썸네일은 넣지 않고
// 유튜브 보기 주소(시작 시각 포함)만 담습니다. 서버·저장 표 변경 없이 브라우저에서 만듭니다.
import { stemGroups, formatTimecode, startFromUrl } from './domain.mjs';
import { parseMomentLink } from './media-rules.mjs';

export const EXPORT_COLUMNS = Object.freeze([
  '순서', '순간 제목', '영상 주소',
  '시작', '시작(초)', '끝', '끝(초)', '길이', '길이(초)',
  '한마디', '태그'
]);

const CSV_BOM = '\uFEFF';
const intOr = (value, fallback) => (Number.isSafeInteger(value) && value >= 0 ? value : fallback);

function readableSeconds(seconds) {
  return formatTimecode(seconds);
}

function momentNote(moment) {
  if (typeof moment?.note === 'string') return moment.note;
  if (typeof moment?.memo === 'string') return moment.memo;
  return '';
}

function momentTags(moment) {
  const tags = Array.isArray(moment?.keywords) ? moment.keywords.filter((t) => typeof t === 'string' && t.trim() !== '') : [];
  return tags;
}

function watchUrlFor(moment, startSeconds) {
  const rawUrl = String(moment?.url || '').trim();
  if (!rawUrl) return '';
  const parsed = parseMomentLink(rawUrl);
  const videoId = parsed?.kind === 'youtube' ? parsed.videoId : null;
  if (!videoId) return rawUrl;
  const base = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
  return startSeconds > 0 ? `${base}&t=${startSeconds}s` : base;
}

// 가지 순서(뿌리→자식, 같은 자리에서 날짜순)로 순간을 펼칩니다. stemGroups가 책 순서와 같은 한 벌입니다.
export function blueprintMoments(tree) {
  const moments = Array.isArray(tree?.moments) ? tree.moments : [];
  if (!moments.length) return [];
  const ordered = [];
  const seen = new Set();
  for (const stem of stemGroups(tree)) {
    for (const moment of stem.moments) {
      if (!moment || seen.has(moment.id)) continue;
      seen.add(moment.id);
      ordered.push(moment);
    }
  }
  // stemGroups 밖에 남은 순간(가지가 끊긴 저장본)이 있으면 뒤에 붙여 잃지 않습니다.
  for (const moment of moments) {
    if (moment && !seen.has(moment.id)) { seen.add(moment.id); ordered.push(moment); }
  }
  const byId = new Map(ordered.map((m) => [m.id, m]));
  const depthOf = (moment) => {
    let depth = 0; let current = moment; const guard = new Set();
    while (current?.parentId && byId.has(current.parentId) && !guard.has(current.id)) {
      guard.add(current.id); depth += 1; current = byId.get(current.parentId);
    }
    return depth;
  };
  return ordered.map((moment, index) => {
    const startSeconds = intOr(moment.startSeconds, intOr(startFromUrl(moment.url || ''), 0));
    const endSeconds = Number.isSafeInteger(moment.endSeconds) && moment.endSeconds > startSeconds ? moment.endSeconds : null;
    const durationSeconds = endSeconds !== null ? endSeconds - startSeconds : null;
    const tags = momentTags(moment);
    return {
      order: index + 1,
      id: typeof moment.id === 'string' ? moment.id : '',
      title: typeof moment.title === 'string' ? moment.title : '',
      url: watchUrlFor(moment, startSeconds),
      startSeconds,
      endSeconds,
      durationSeconds,
      start: readableSeconds(startSeconds),
      end: endSeconds !== null ? readableSeconds(endSeconds) : '',
      duration: durationSeconds !== null ? readableSeconds(durationSeconds) : '',
      note: momentNote(moment),
      tags,
      keywords: tags,
      parentId: typeof moment.parentId === 'string' ? moment.parentId : null,
      depth: depthOf(moment)
    };
  });
}

function csvCell(value) {
  const text = value === null || value === undefined ? '' : String(value);
  const needsQuotes = text.includes('"') || text.includes(',') || text.includes('\n') || text.includes('\r');
  return needsQuotes ? `"${text.replace(/"/g, '""')}"` : text;
}

export function blueprintToCsv(tree) {
  const rows = blueprintMoments(tree);
  const lines = [EXPORT_COLUMNS.join(',')];
  for (const row of rows) {
    lines.push([
      row.order, row.title, row.url,
      row.start, row.startSeconds,
      row.end, row.endSeconds ?? '', row.duration, row.durationSeconds ?? '',
      row.note, row.tags.join('; ')
    ].map(csvCell).join(','));
  }
  return CSV_BOM + lines.join('\r\n') + '\r\n';
}

function branchTree(tree, rows) {
  const byId = new Map((Array.isArray(tree?.moments) ? tree.moments : []).map((m) => [m.id, m]));
  const children = new Map();
  for (const m of byId.values()) {
    if (!m.parentId || !byId.has(m.parentId)) continue;
    const list = children.get(m.parentId) || [];
    list.push(m); children.set(m.parentId, list);
  }
  const byDate = (a, b) => String(a.date || '').localeCompare(String(b.date || '')) || String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
  for (const list of children.values()) list.sort(byDate);
  const orderOf = new Map(rows.map((r) => [r.id, r.order]));
  const seen = new Set();
  const nodeOf = (moment) => {
    if (seen.has(moment.id)) return { id: moment.id, title: '', order: orderOf.get(moment.id) ?? null, children: [] };
    seen.add(moment.id);
    return {
      id: moment.id,
      title: typeof moment.title === 'string' ? moment.title : '',
      order: orderOf.get(moment.id) ?? null,
      children: (children.get(moment.id) || []).map(nodeOf)
    };
  };
  const roots = [...byId.values()].filter((m) => !m.parentId || !byId.has(m.parentId)).sort(byDate);
  return roots.map(nodeOf);
}

function buildBlueprintObject(tree, exportedAt) {
  const rows = blueprintMoments(tree);
  return {
    format: 'lovetree-edit-blueprint',
    version: 1,
    treeName: typeof tree?.title === 'string' && tree.title.trim() ? tree.title : (typeof tree?.subject === 'string' ? tree.subject : ''),
    exportedAt,
    columns: [...EXPORT_COLUMNS],
    moments: rows,
    branches: branchTree(tree, rows)
  };
}

export function blueprintToJsonObject(tree, exportedAt = new Date().toISOString()) {
  return buildBlueprintObject(tree, exportedAt);
}

export function blueprintToJson(tree, exportedAt) {
  return `${JSON.stringify(buildBlueprintObject(tree, exportedAt), null, 2)}\n`;
}

export function blueprintFileName(tree, extension) {
  const raw = typeof tree?.title === 'string' && tree.title.trim()
    ? tree.title
    : (typeof tree?.subject === 'string' && tree.subject.trim() ? tree.subject : '트리');
  const badChars = '\\/:*?"<>|';
  const safe = [...raw].filter((ch) => !badChars.includes(ch) && ch.codePointAt(0) > 31).join('').replace(/\s+/g, ' ').trim().slice(0, 40) || '트리';
  const ext = extension === 'json' ? 'json' : 'csv';
  return `${safe}-편집설계도.${ext}`;
}

// 내 트리(서버 기록·쓰기 가능)에서만 입구를 엽니다. 남의 트리·읽기 전용에는 단추를 만들지 않습니다.
export function exportBlueprintAvailable({ source, owned, writable, tree } = {}) {
  return source === 'server' && owned === true && writable === true && !!tree;
}
