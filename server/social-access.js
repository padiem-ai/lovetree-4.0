import {ApiError} from './errors.js';
import {loadPublicShare} from './public-share-access.js';
import {projectSharedTreeOnly} from './share-service.js';
import {hiddenMomentIds} from './hidden-moments.js';
import {isHiddenShare} from './hidden-share.js';
import {readStoredDocument} from './workspace-service.js';

const missingMoment = () => new ApiError(404, 'moment_not_found', '공개 순간을 찾을 수 없어요.');

export function createSocialAccess({shareRepo, communityRepo, visibilityRepo, workspaceRepo, productId, openTrees = null}) {
  // 읽기(blockedCode 없음): 차단한 사이면 공유 읽기와 같은 답(404 share_unviewable), 판정 불가면 503.
  // 쓰기(blockedCode 지정): 기존 쓰기 거절 코드(403 comment_blocked·reaction_blocked·community_blocked 등)를 유지한다.
  async function activeShare(shareId, viewer = null, blockedCode = null) {
    if (!blockedCode) return loadPublicShare({shareRepo, communityRepo, visibilityRepo, productId}, shareId, {viewerSubjectId: viewer || null});
    const share = await loadPublicShare({shareRepo, communityRepo, visibilityRepo, productId}, shareId);
    if (viewer && await communityRepo.isBlocked({productId, blockerSubjectId:viewer, blockedSubjectId:share.subjectId}))
      throw new ApiError(403, blockedCode, '차단한 기록에서는 이 기능을 사용할 수 없어요.');
    return share;
  }

  async function publicTree(shareId, viewer, blockedCode = null) {
    const share = await activeShare(shareId, viewer, blockedCode);
    // #3135: 볼 수 있는지는 위에서 매번 확인했다. 기록이 그대로면 주인의 문서를 다시 읽지 않는다.
    if (openTrees) {
      const entry = await openTrees.one(share, await hiddenMomentIds(communityRepo, {productId, subjectId:share.subjectId, treeId:share.treeId}));
      if (entry) return {share, tree:entry.tree};
    }
    const stored = await workspaceRepo.load({productId, subjectId:share.subjectId});
    if (!stored) throw missingMoment();
    // #2351: 숨긴 순간은 공개 사본에서 빠지므로 공감·댓글·담기 복사가 그 순간을 찾지 못한다.
    const hiddenIds = await hiddenMomentIds(communityRepo, {productId, subjectId:share.subjectId, treeId:share.treeId});
    try { return {share, tree:projectSharedTreeOnly(stored.doc, share.treeId, share.shareId, hiddenIds, null, share.mode === 'video').tree}; }
    catch (error) { if (error instanceof ApiError && error.status === 410) throw missingMoment(); throw error; }
  }

  // #2832: 도우미 문맥은 내 공개 트리(소개 on/off, 공유 링크 유무 무관)를 읽는다. 공유 주소가 없으면 트리 id로 본인 문서를 공개 투영한다.
  async function ownPublicTree(treeId, viewer) {
    if (!viewer) throw new ApiError(404, 'tree_not_found', '트리를 찾을 수 없어요.');
    const stored = typeof workspaceRepo?.load === 'function' ? await workspaceRepo.load({productId, subjectId:viewer}) : null;
    if (!stored) throw new ApiError(404, 'tree_not_found', '트리를 찾을 수 없어요.');
    let scan = null;
    try { scan = readStoredDocument(stored.doc); } catch { scan = null; }
    if (!scan?.state?.trees?.some(tree => tree?.id === treeId)) throw new ApiError(404, 'tree_not_found', '트리를 찾을 수 없어요.');
    if (visibilityRepo) {
      const current = await visibilityRepo.get({productId, subjectId:viewer, treeId});
      if (current?.visibility !== 'public') throw new ApiError(404, 'tree_not_found', '트리를 찾을 수 없어요.');
    }
    if (await isHiddenShare(communityRepo, {productId, shareId:treeId, subjectId:viewer, treeId}))
      throw new ApiError(404, 'tree_not_found', '트리를 찾을 수 없어요.');
    const hiddenIds = await hiddenMomentIds(communityRepo, {productId, subjectId:viewer, treeId});
    let tree;
    try { tree = projectSharedTreeOnly(stored.doc, treeId, treeId, hiddenIds).tree; }
    catch (error) { if (error instanceof ApiError && error.status === 410) throw missingMoment(); throw error; }
    return { share: { shareId: treeId, treeId, subjectId: viewer, status: 'public' }, tree };
  }

  async function publicTreeForAssist(shareOrTreeId, viewer) {
    if (typeof shareOrTreeId !== 'string' || !/^[\w-]{20,64}$/.test(shareOrTreeId)) throw missingMoment();
    const share = await shareRepo.load({productId, shareId:shareOrTreeId});
    if (share) return publicTree(shareOrTreeId, viewer, null);
    return ownPublicTree(shareOrTreeId, viewer);
  }

  async function publicMoment(shareId, momentId, viewer, blockedCode = null) {
    const {share, tree} = await publicTree(shareId, viewer, blockedCode);
    const moment = tree.moments.find(item => item.id === momentId);
    if (!moment) throw missingMoment();
    return {share, moment};
  }
  return {activeShare, publicTree, publicTreeForAssist, publicMoment};
}
