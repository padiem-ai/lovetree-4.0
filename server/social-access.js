import {ApiError} from './errors.js';
import {loadPublicShare} from './public-share-access.js';
import {projectSharedTreeOnly} from './share-service.js';

export function createSocialAccess({shareRepo, communityRepo, visibilityRepo, workspaceRepo, productId}) {
  async function activeShare(shareId, viewer, blockedCode = 'community_blocked') {
    const share = await loadPublicShare({shareRepo, communityRepo, visibilityRepo, productId}, shareId);
    if (viewer && await communityRepo.isBlocked({productId, blockerSubjectId:viewer, blockedSubjectId:share.subjectId}))
      throw new ApiError(403, blockedCode, '차단한 기록에서는 이 기능을 사용할 수 없어요.');
    return share;
  }

  async function publicMoment(shareId, momentId, viewer, blockedCode) {
    const share = await activeShare(shareId, viewer, blockedCode);
    const stored = await workspaceRepo.load({productId, subjectId:share.subjectId});
    const missing = () => new ApiError(404, 'moment_not_found', '공개 순간을 찾을 수 없어요.');
    if (!stored) throw missing();
    let tree;
    // #1924 42번: 순간 요청마다 문서 전체를 검증하지 않고 공유된 트리 하나만 읽는다.
    try { tree = projectSharedTreeOnly(stored.doc, share.treeId).tree; }
    catch (error) { if (error instanceof ApiError && error.status === 410) throw missing(); throw error; }
    const moment = tree.moments.find(item => item.id === momentId);
    if (!moment) throw missing();
    return {share, moment};
  }
  return {activeShare, publicMoment};
}
