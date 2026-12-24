import {ApiError} from './errors.js';
import {isHiddenShare} from './hidden-share.js';

// 차단한 사이의 공유는 읽는 길마다 같은 답 하나로 막는다. 누가 차단했는지, 차단 때문인지 말하지 않는다.
export const shareUnviewable = () => new ApiError(404, 'share_unviewable', '볼 수 없는 트리예요');
// 차단 여부를 읽지 못했으면 로그인한 방문자에게는 열지 않는다. 손님은 차단 판정을 부르지 않는다.
export const shareBlockUnavailable = () => new ApiError(503, 'share_unavailable', '볼 수 없는 트리예요. 잠시 뒤 다시 시도해 주세요.');

// viewerSubjectId: 로그인한 사람. 손님(null)과 주인은 차단을 보지 않는다.
// 양쪽 방향을 모두 부르고(양방향 저장소에서는 첫 참에 멈춤), 읽기 실패·판정 길이 없음이면 닫는다.
export async function assertViewerAllowed({communityRepo, productId}, ownerSubjectId, viewerSubjectId) {
  if (!viewerSubjectId || viewerSubjectId === ownerSubjectId) return;
  if (!communityRepo || typeof communityRepo.isBlocked !== 'function') throw shareBlockUnavailable();
  let blocked = false;
  try {
    blocked = await communityRepo.isBlocked({productId, blockerSubjectId:viewerSubjectId, blockedSubjectId:ownerSubjectId}) === true;
    if (!blocked) blocked = await communityRepo.isBlocked({productId, blockerSubjectId:ownerSubjectId, blockedSubjectId:viewerSubjectId}) === true;
  } catch {
    throw shareBlockUnavailable();
  }
  if (blocked) throw shareUnviewable();
}

// viewerSubjectId: 로그인한 사람. 손님(null)과 주인은 차단을 보지 않는다.
export async function loadPublicShare({shareRepo, communityRepo, visibilityRepo, productId}, shareId, {allowPrivate = false, viewerSubjectId = null} = {}) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(shareId))
    throw new ApiError(404, 'share_invalid', '공유 주소 형식이 올바르지 않아요.');
  const share = await shareRepo.load({productId, shareId});
  if (!share) throw new ApiError(404, 'share_not_found', '공유 주소를 찾을 수 없어요.');
  // #2729: 읽기·방문은 활성 링크 자체가 권한이다. 둘러보기·공개 서재와 소셜 쓰기는 기존 공개 조건을 유지한다.
  if (share.status !== 'active') throw new ApiError(410, 'share_revoked', '소유자가 이 공유를 취소했어요.');
  if (await isHiddenShare(communityRepo, {...share, productId}))
    throw new ApiError(404, 'share_not_found', '공유 주소를 찾을 수 없어요.');
  // 비공개 여부(403)보다 차단을 먼저 판정해, 차단한 사이인지가 다른 응답 코드로 새지 않게 한다.
  await assertViewerAllowed({communityRepo, productId}, share.subjectId, viewerSubjectId);
  if (!allowPrivate && visibilityRepo && (await visibilityRepo.get({productId, subjectId:share.subjectId, treeId:share.treeId})).visibility !== 'public')
    throw new ApiError(403, 'share_private', '소유자가 이 트리를 나만 보기로 바꿨어요.');
  return share;
}
