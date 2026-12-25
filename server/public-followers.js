import { ROLE_TESTER, ROLE_UNKNOWN } from './admin-roles.js';
import { characterOf } from './handles.js';

// #3001: 팔로워 수·목록은 공개 아이디만 내보낸다. 내부 계정 ID는 응답에 넣지 않는다.
// 차단(양쪽)·제재·탈퇴 대기·공개 아이디 없음은 저장소가 먼저 거르고, 여기서는
// 보는 사람이 가린 주인(viewer hides)·시험 계정·역할 모름을 뺀다.
// 4.1에는 계정 단위 비공개 설정이 없어 그 거름은 없다(비공개 트리는 팔로우 공개 조건에서 이미 빠진다).
export const PUBLIC_FOLLOWER_LIST_MAX = 100;

export async function publicFollowers({
  productId,
  followRepo = null,
  communityRepo = null,
  admin = null,
  followeeSubjectId,
  viewerSubjectId = null,
  limit = PUBLIC_FOLLOWER_LIST_MAX
} = {}) {
  if (!followRepo || typeof followRepo.followers !== 'function' || !followeeSubjectId) return null;
  let rows;
  try {
    rows = await followRepo.followers({ productId, followeeSubjectId, viewerSubjectId: viewerSubjectId || null });
  } catch {
    console.warn('[lovetree-followers] 팔로워 목록을 읽지 못했습니다.');
    return null;
  }
  if (!Array.isArray(rows) || !rows.length) return { count: 0, handles: [] };

  const hiddenOwners = new Set();
  if (viewerSubjectId && communityRepo && typeof communityRepo.listViewerHides === 'function') {
    try {
      for (const row of await communityRepo.listViewerHides({ productId, subjectId: viewerSubjectId }) || []) {
        if (row?.kind === 'owner') hiddenOwners.add(String(row.id ?? '').toLowerCase());
      }
    } catch { /* 숨김 목록을 못 읽으면 공개 목록 그대로 */ }
  }

  const candidates = [];
  for (const row of rows) {
    const handle = typeof row?.handle === 'string' ? row.handle.trim() : '';
    const subjectId = typeof row?.subjectId === 'string' ? row.subjectId : '';
    if (!handle || !subjectId || hiddenOwners.has(handle.toLowerCase())) continue;
    candidates.push({ subjectId, handle, characterId: characterOf(row.characterId) });
  }
  if (!candidates.length) return { count: 0, handles: [] };

  const roles = new Map();
  if (admin) {
    const ids = [...new Set(candidates.map(row => row.subjectId))];
    let found = null;
    if (typeof admin.rolesFor === 'function') {
      try {
        const batch = await admin.rolesFor({ productId, subjectIds: ids }, { unknownOnFailure: true });
        if (batch instanceof Map) found = batch;
      } catch { found = null; }
    }
    if (!found) {
      found = new Map();
      for (const id of ids) {
        let role = null;
        if (typeof admin.roleFor === 'function') {
          try { role = await admin.roleFor({ productId, subjectId: id }, { unknownOnFailure: true }); }
          catch { role = ROLE_UNKNOWN; }
        }
        found.set(id, role);
      }
    }
    for (const id of ids) roles.set(id, found.get(id));
  }

  // #3213: faces 는 목록에 실은 별명의 캐릭터(별명 → 캐릭터)다. 고른 사람만 들어간다.
  const handles = [], faces = {};
  const seen = new Set();
  let count = 0;
  for (const row of candidates) {
    const role = roles.get(row.subjectId);
    if (admin && (role === ROLE_TESTER || role === ROLE_UNKNOWN)) continue;
    const key = row.handle.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    count += 1;
    if (handles.length < limit) { handles.push(row.handle); if (row.characterId) faces[row.handle] = row.characterId; }
  }
  return { count, handles, faces };
}
