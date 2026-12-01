import { ApiError } from './errors.js';
import { stageKeyForMoment, stageKeyMatchScore } from '../src/stage-key.js';

const MAX_REPRESENTATIVES = 5;
const MAX_TITLE_LENGTH = 100;
const minimumMatchScore = 0.5;

function keyFor(row, focus = false) {
  return stageKeyForMoment({
    url: row[focus ? 'focus_url' : 'moment_url'],
    startSeconds: row[focus ? 'focus_start_seconds' : 'start_seconds'],
    endSeconds: row[focus ? 'focus_end_seconds' : 'end_seconds']
  });
}

function representative(row, key) {
  const title = String(row.title || '').trim().slice(0, MAX_TITLE_LENGTH);
  return {
    title,
    ...(key.startSeconds !== null ? { startSeconds: key.startSeconds } : {}),
    ...(key.endSeconds !== null ? { endSeconds: key.endSeconds } : {})
  };
}

// Read-only, viewer-scoped aggregation. Subject identifiers are used only in memory
// to count distinct people, never in the public response.
export async function sameMomentResult(repo, { productId, viewerSubjectId = null, shareId, momentId }) {
  if (!repo?.candidates) throw new ApiError(503, 'same_moment_unavailable', '공개 순간을 조회할 수 없어요.');
  const rows = await repo.candidates({ productId, viewerSubjectId, shareId, momentId });
  if (!rows.length) throw new ApiError(404, 'moment_not_found', '공개 순간을 찾을 수 없어요.');

  const focus = keyFor(rows[0], true);
  const focusOwner = rows[0].focus_subject_id;
  if (!focus || !focusOwner) throw new ApiError(404, 'moment_not_found', '공개 순간을 찾을 수 없어요.');

  const people = new Map();
  const aiMembers = new Set();
  let matchingMomentCount = 0;
  for (const row of rows) {
    if (!row.subject_id || row.subject_id === focusOwner || row.subject_id === viewerSubjectId) continue;
    const key = keyFor(row);
    if (!key || stageKeyMatchScore(key, focus) < minimumMatchScore) continue;
    matchingMomentCount++;
    if (row.ai_tester === true) {
      aiMembers.add(row.subject_id);
    } else if (!people.has(row.subject_id)) {
      people.set(row.subject_id, representative(row, key));
    }
  }
  return {
    peopleCount: people.size,
    aiMemberCount: aiMembers.size,
    matchingMomentCount,
    overlap: { rule: focus.kind === 'range' ? 'range_iou' : 'exact_kind_time',
      threshold: focus.kind === 'range' ? minimumMatchScore : 1 },
    representatives: [...people.values()].slice(0, MAX_REPRESENTATIVES)
  };
}
