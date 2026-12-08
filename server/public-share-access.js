import {ApiError} from './errors.js';
import {isHiddenShare} from './hidden-share.js';
import {currentSanctionOf, PUBLIC_HIDDEN_KINDS} from './member-sanctions.js';

export async function loadPublicShare({shareRepo, communityRepo, visibilityRepo, productId, now = () => Date.now()}, shareId) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(shareId))
    throw new ApiError(404, 'share_invalid', '공유 주소 형식이 올바르지 않아요.');
  const share = await shareRepo.load({productId, shareId});
  if (!share) throw new ApiError(404, 'share_not_found', '공유 주소를 찾을 수 없어요.');
  if (share.status !== 'active') throw new ApiError(410, 'share_revoked', '소유자가 이 공유를 취소했어요.');
  if (await isHiddenShare(communityRepo, {...share, productId}))
    throw new ApiError(404, 'share_not_found', '공유 주소를 찾을 수 없어요.');
  // #2351 3단계: 정지·영구 정지·강제 탈퇴 중인 회원의 공유도 같은 답으로 빠진다.
  const sanction = await currentSanctionOf(communityRepo, {productId, subjectId: share.subjectId, at: now()});
  if (sanction && PUBLIC_HIDDEN_KINDS.has(sanction.kind))
    throw new ApiError(404, 'share_not_found', '공유 주소를 찾을 수 없어요.');
  if (visibilityRepo && (await visibilityRepo.get({productId, subjectId:share.subjectId, treeId:share.treeId})).visibility !== 'public')
    throw new ApiError(403, 'share_private', '소유자가 이 트리를 나만 보기로 바꿨어요.');
  return share;
}
