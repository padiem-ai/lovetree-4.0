import {ApiError} from './errors.js';
import {isHiddenShare} from './hidden-share.js';

export async function loadPublicShare({shareRepo, communityRepo, visibilityRepo, productId}, shareId) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(shareId))
    throw new ApiError(404, 'share_invalid', '공유 주소 형식이 올바르지 않아요.');
  const share = await shareRepo.load({productId, shareId});
  if (!share) throw new ApiError(404, 'share_not_found', '공유 주소를 찾을 수 없어요.');
  if (share.status !== 'active') throw new ApiError(410, 'share_revoked', '소유자가 이 공유를 취소했어요.');
  if (await isHiddenShare(communityRepo, {...share, productId}))
    throw new ApiError(404, 'share_not_found', '공유 주소를 찾을 수 없어요.');
  if (visibilityRepo && (await visibilityRepo.get({productId, subjectId:share.subjectId, treeId:share.treeId})).visibility !== 'public')
    throw new ApiError(403, 'share_private', '소유자가 이 트리를 나만 보기로 바꿨어요.');
  return share;
}
