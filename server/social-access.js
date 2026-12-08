import {ApiError} from './errors.js';
import {loadPublicShare} from './public-share-access.js';
import {projectSharedTreeOnly} from './share-service.js';
import {hiddenMomentIds} from './hidden-moments.js';

const missingMoment = () => new ApiError(404, 'moment_not_found', '공개 순간을 찾을 수 없어요.');

export function createSocialAccess({shareRepo, communityRepo, visibilityRepo, workspaceRepo, productId, now = () => Date.now()}) {
  async function activeShare(shareId, viewer, blockedCode = 'community_blocked') {
    const share = await loadPublicShare({shareRepo, communityRepo, visibilityRepo, productId, now}, shareId);
    if (viewer && await communityRepo.isBlocked({productId, blockerSubjectId:viewer, blockedSubjectId:share.subjectId}))
      throw new ApiError(403, blockedCode, '차단한 기록에서는 이 기능을 사용할 수 없어요.');
    return share;
  }

  async function publicTree(shareId, viewer, blockedCode) {
    const share = await activeShare(shareId, viewer, blockedCode);
    const stored = await workspaceRepo.load({productId, subjectId:share.subjectId});
    if (!stored) throw missingMoment();
    // #2351: 숨긴 순간은 공개 사본에서 빠지므로 공감·댓글·담기 복사가 그 순간을 찾지 못한다.
    const hiddenIds = await hiddenMomentIds(communityRepo, {productId, subjectId:share.subjectId, treeId:share.treeId});
    try { return {share, tree:projectSharedTreeOnly(stored.doc, share.treeId, share.shareId, hiddenIds).tree}; }
    catch (error) { if (error instanceof ApiError && error.status === 410) throw missingMoment(); throw error; }
  }

  async function publicMoment(shareId, momentId, viewer, blockedCode) {
    const {share, tree} = await publicTree(shareId, viewer, blockedCode);
    const moment = tree.moments.find(item => item.id === momentId);
    if (!moment) throw missingMoment();
    return {share, moment};
  }
  return {activeShare, publicTree, publicMoment};
}
