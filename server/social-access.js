import {ApiError} from './errors.js';
import {loadPublicShare} from './public-share-access.js';
import {projectSharedTreeOnly} from './share-service.js';

const missingMoment = () => new ApiError(404, 'moment_not_found', '공개 순간을 찾을 수 없어요.');

export function createSocialAccess({shareRepo, communityRepo, visibilityRepo, workspaceRepo, productId}) {
  async function activeShare(shareId, viewer, blockedCode = 'community_blocked') {
    const share = await loadPublicShare({shareRepo, communityRepo, visibilityRepo, productId}, shareId);
    if (viewer && await communityRepo.isBlocked({productId, blockerSubjectId:viewer, blockedSubjectId:share.subjectId}))
      throw new ApiError(403, blockedCode, '차단한 기록에서는 이 기능을 사용할 수 없어요.');
    return share;
  }

  async function publicTree(shareId, viewer, blockedCode) {
    const share = await activeShare(shareId, viewer, blockedCode);
    const stored = await workspaceRepo.load({productId, subjectId:share.subjectId});
    if (!stored) throw missingMoment();
    try { return {share, tree:projectSharedTreeOnly(stored.doc, share.treeId).tree}; }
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
