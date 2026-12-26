import {loadPublicShare, shareBlockUnavailable} from './public-share-access.js';
import { logServerError } from './error-log.js';
import { createHash, randomBytes } from 'node:crypto';
import { coverModeOf, normalizeCountry, normalizeCoverDesign } from '../public/v41/domain.mjs';
import { normalizeTreeOpenView } from '../public/v41/tree-open-view.mjs';
import { safePublicThumbnail } from '../public/v41/public-thumbnail.mjs';
import { isPrivateMediaUrl, isPrivateMoment, loadAutoTagsForMoments, projectPublicStats, projectPublicTree, projectPublicVisitPrefs, stripVideoOwnerText, withAutoTags } from './public-projection.js';
import { youtubeIdFrom, youtubeStageThumbUrl } from '../public/v41/youtube-id.mjs';
import { ApiError } from './errors.js';
import { PUBLIC_TREE_RESPONSE_LIMIT_BYTES, PUBLIC_TREE_SIZE_ERROR } from './response-limits.js';
import { checkVisitSave, saveProjectedMoment } from './visit-save.js';
import { checkVisitTreeSave, saveProjectedTree } from './visit-tree-save.js';
import { readStoredDocument } from './workspace-service.js';
import { readStoredTree, storedTreeIds } from './workspace-stored.js';
import { refreshStageIndex } from './stage-index-refresh.js';
import { parsePrincipal } from './principal.js';
import { aiTesterFor } from './admin-roles.js';
import { createAiReactionGuard, createAiReactionSettingsReader } from './ai-reaction-settings.js';
import { isHiddenShare } from './hidden-share.js';
import { hiddenMomentIds, hiddenMomentIdsForTrees, hiddenStatusForTrees } from './hidden-moments.js';
import { assertCanWrite } from './member-sanctions.js';
import { rateRequest, REQUEST_RATE_LIMITS, retryAfterHeaders, trustedClientIp } from './rate-limit.js';
import { DISCOVER_MIN_MOMENTS } from './db/social-visibility-sql.js';
import { publicFollowers } from './public-followers.js';

const SHARE_ID = /^[A-Za-z0-9_-]{20,64}$/;
const validShareId = value => typeof value === 'string' && SHARE_ID.test(value);
const shareChanged = () => new ApiError(409, 'share_changed', '공유 상태가 바뀌었어요.');
const RECORD_ID = /^[A-Za-z0-9_-]{1,80}$/;
const TREE_ID = /^[A-Za-z0-9_-]{1,80}$/;
const VIEWS = new Set(['book', 'board', 'network']);
const NO_STORE = { 'cache-control': 'no-store, max-age=0', pragma: 'no-cache', 'x-content-type-options': 'nosniff' };
const VISIT_NO_STORE = { 'cache-control': 'no-store, max-age=0', pragma: 'no-cache', 'x-content-type-options': 'nosniff' };

function jsonBody(request) {
  if (!String(request?.headers?.['content-type'] || '').toLowerCase().startsWith('application/json'))
    throw new ApiError(415, 'unsupported_media_type', 'JSON으로만 요청할 수 있어요.');
  try { return JSON.parse(typeof request.body === 'string' ? request.body : String(request.body || '')); }
  catch { throw new ApiError(400, 'invalid_json', '공유 요청 형식을 읽을 수 없어요.'); }
}
function publicTreeResponse(body, visitRequest) {
  const serializedJson = JSON.stringify(body);
  if (Buffer.byteLength(serializedJson, 'utf8') > PUBLIC_TREE_RESPONSE_LIMIT_BYTES) {
    const { status, code, message } = PUBLIC_TREE_SIZE_ERROR;
    throw new ApiError(status, code, message);
  }
  if (!visitRequest) return { status: 200, body, serializedJson, headers: NO_STORE };

  const etag = '"' + createHash('sha256').update(serializedJson).digest('base64url') + '"';
  const headers = { ...VISIT_NO_STORE, etag };
  if (visitRequest.headers?.['if-none-match'] === etag) return { status: 304, body: undefined, headers };
  return { status: 200, body, serializedJson, headers };
}
function cleanView(value) { return VIEWS.has(value) ? value : 'book'; }
const SHARE_MODES = new Set(['memo', 'video']);
// 칸이 없거나 값이 비어 있으면 지금 방식(메모도 함께)이다. 영상만은 요청에 video 가 있을 때만.
export function shareModeOf(row) {
  return row?.mode === 'video' ? 'video' : 'memo';
}
function cleanShareMode(value) {
  if (value == null || value === '') return 'memo';
  if (typeof value === 'string' && SHARE_MODES.has(value)) return value;
  throw new ApiError(400, 'invalid_share_mode', '공유 방식을 확인해 주세요.');
}

// #1067: 이미 검증한 주인 문서 사본으로 트리 공개 사본을 만든다(요청 안에서만 재사용).
export function projectSharedTreeFromScan(scan, treeId, publicId = '', hiddenMomentIdSet = null, autoTagsByVideoId = null, videoOnly = false) {
  // #986: 저장된 문서에 격리 트리가 섞여 있어도, 읽을 수 있는 트리의 공유는 그대로 동작한다.
  // 문서 전체를 검사하면 트리 하나 때문에 공유 만들기·공개 읽기·커뮤니티 카드가 함께 실패한다.
  if (!scan) throw new ApiError(500, 'stored_document_invalid', '보관된 기록을 읽을 수 없어요.');
  const source = scan.state.trees.find(tree => tree.id === treeId);
  if (!source) throw new ApiError(410, 'share_removed', '공유된 트리가 삭제되었거나 더 이상 존재하지 않아요.');
  const omittedPrivateMedia = source.moments.filter(moment => isPrivateMediaUrl(moment.url) || isPrivateMediaUrl(moment.mediaMetadata?.thumbnail)).length;
  // #2351: 관리자 숨김 순간도 공개 사본에서 뺀다(집합을 넘긴 쪽이 판정 표를 읽는다).
  const tree = projectPublicTree(source, hiddenMomentIdSet, autoTagsByVideoId);
  tree.id = publicId || source.id;
  // #425 2번: 올린 사진 표지(coverMode=photo)는 공개 응답에서만 디자인 표지로,
  // 디자인이 없으면 기본 색 표지로 바꾼다. 저장본은 건드리지 않는다.
  if (coverModeOf(source) === 'photo') tree.coverMode = normalizeCoverDesign(source.coverDesign) ? 'design' : 'basic';
  if (videoOnly) stripVideoOwnerText(tree);
  return { tree, omittedPrivateMedia };
}
export function projectSharedTree(document, treeId, publicId = '', hiddenMomentIdSet = null, autoTagsByVideoId = null, videoOnly = false) {
  return projectSharedTreeFromScan(readStoredDocument(document), treeId, publicId, hiddenMomentIdSet, autoTagsByVideoId, videoOnly);
}
// #1924 42번: 트리 하나만 쓰는 공개 읽기(순간 ♡·댓글 요청마다)는 문서 전체가 아니라 그 트리만 검증한다.
// 같은 보정 규칙(readStoredTree)이다. 그 트리를 바로 읽지 못하면(없음·읽을 수 없음·문서 뼈대 어긋남) 드문 길이므로
// 같은 id의 뒤쪽 사본까지 보는 전체 읽기로 넘겨 응답(410·500)을 전과 똑같이 둔다.
export function projectSharedTreeOnly(document, treeId, publicId = '', hiddenMomentIdSet = null, autoTagsByVideoId = null, videoOnly = false) {
  const found = readStoredTree(document, treeId);
  if (found.status !== 'ok') return projectSharedTree(document, treeId, publicId, hiddenMomentIdSet, autoTagsByVideoId, videoOnly);
  return projectSharedTreeFromScan({ state: { trees: [found.tree] } }, treeId, publicId, hiddenMomentIdSet, autoTagsByVideoId, videoOnly);
}
function selectEntry(tree, value) {
  if (typeof value === 'string' && RECORD_ID.test(value) && tree.moments.some(moment => moment.id === value)) return value;
  return tree.moments.find(moment => moment.parentId === null)?.id || tree.moments[0]?.id || null;
}
function shareSummary(row) {
  const summary = { id: row.shareId, treeId: row.treeId, entryMomentId: row.entryMomentId, view: row.view, status: row.status, createdAt: row.createdAt, revokedAt: row.revokedAt || null, discoverable: row.discoverable === true, discoverableAt: row.discoverableAt || null, origin: row.origin || 'owner', momentCount: Number(row.momentCount ?? 0) };
  if (shareModeOf(row) === 'video') summary.mode = 'video';
  return summary;
}
function publicShareSummary(row) {
  const summary = { id: row.shareId, entryMomentId: row.entryMomentId, view: row.view };
  if (shareModeOf(row) === 'video') summary.mode = 'video';
  return summary;
}
function shelfCover(tree) {
  const cover = tree.moments.find(moment => moment.id === tree.coverMomentId) || tree.moments[0];
  if (!cover) return null;
  const videoId = youtubeIdFrom(cover.url);
  return {
    momentId: cover.id,
    title: cover.title,
    url: cover.url,
    type: videoId ? 'youtube' : cover.url ? 'link' : '',
    thumbnailUrl: safePublicThumbnail(cover.mediaMetadata?.thumbnail) || (videoId ? youtubeStageThumbUrl(videoId, 'mqdefault') : '')
  };
}
// #2017(시험 보기 cover-thumb에서만 화면이 쓴다): 방문·공개 서재 책의 영상 표지 줄. 공개 사본(올린 파일 주소는 비운다)에서 고른 표지 순간이 영상이면 그 영상의 작은 썸네일
// (장면을 골랐으면 그 장면)을, 아니면 첫 공개 영상 순간의 썸네일을 쓴다 — 비공개 순간이 표지여도 그 그림은 나가지 않는다.
// 영상 순간이 하나도 없으면 지금처럼 표지 순간(없으면 첫 순간)의 공개 썸네일을 쓴다.
export function videoShelfCover(tree) {
  const chosen = tree.moments.find(moment => moment.id === tree.coverMomentId);
  const chosenVideo = coverModeOf(tree) === 'moment' && chosen && youtubeIdFrom(chosen.url) ? chosen : null;
  const video = chosenVideo || tree.moments.find(moment => youtubeIdFrom(moment.url));
  const cover = video || chosen || tree.moments[0];
  if (!cover) return null;
  const videoId = youtubeIdFrom(cover.url);
  const scene = chosenVideo && Number.isInteger(tree.coverScene) && tree.coverScene >= 1 && tree.coverScene <= 3 ? tree.coverScene : 0;
  return {
    momentId: cover.id,
    title: cover.title,
    url: cover.url,
    type: videoId ? 'youtube' : cover.url ? 'link' : '',
    thumbnailUrl: videoId ? youtubeStageThumbUrl(videoId, scene ? 'mq' + scene : 'mqdefault') : safePublicThumbnail(cover.mediaMetadata?.thumbnail)
  };
}
function shelfItem(tree, shareId) {
  return {
    shareId,
    title: tree.title,
    subject: tree.subject,
    momentCount: tree.moments.length,
    updatedAt: tree.updatedAt,
    openView: normalizeTreeOpenView(tree.openView),
    cover: shelfCover(tree),
    // #2017: 시험 보기 스위치가 켜진 화면만 읽는다(꺼진 화면은 cover 를 그대로 쓴다).
    videoCover: videoShelfCover(tree)
  };
}

export function createShareService({ shareRepo, workspaceRepo, visibilityRepo = null, discoverRepo = null, communityRepo = null, admin = null, stageIndex = null, pendingShowSync = null, visitCounts = null, productId, makeId = () => randomBytes(18).toString('base64url'), rateLimiter = null, now = () => Date.now(), handleRepo = null, followRepo = null, discoverProjection = null, videoAutoTagsRepo = null, autoModeration = null, aiReactionSettings = null, onVisibilityPublic = null, exploreListed = null, playForShare = null, shareStateRepo = null, openTrees = null }) {
  // #2249: 담긴 횟수에 AI 고객 몫을 셀지 정하는 판정(주인의 AI 반응 받기 설정). 설정 읽기는 다른 서비스와 나눠 쓴다.
  const aiGuard = createAiReactionGuard({
    reader: aiReactionSettings || createAiReactionSettingsReader({ communityRepo, productId, now }),
    roleFor: async subjectId => admin && typeof admin.roleFor === 'function' ? admin.roleFor({ productId, subjectId }) : null
  });
  // #3192: 메모를 담은 내 링크. 주인의 공유 목록에만 표시하고, 열쇠는 싣지 않는다.
  const memoShareIds = async subjectId => typeof shareStateRepo?.memoShareIds === 'function'
    ? shareStateRepo.memoShareIds({ productId, subjectId }) : new Set();
  const refreshStages = subjectId => refreshStageIndex(stageIndex, { productId, subjectId });
  async function refreshDiscover(subjectId, treeId) {
    try { await discoverProjection?.refreshSubject({ productId, subjectId, treeId }); }
    catch { console.warn('[lovetree-discover] 공개 트리 요약 갱신 실패'); }
  }
  // 2026-11-30: 공개 공유 상세의 주인 표시는 공개 아이디(handle) 하나뿐이다.
  // #3001: 공개 읽기·방문에서는 팔로워 수(followerCount)도 함께 준다(공개 트리에서 보임).
  const treeSaveCountFor = async row => workspaceRepo.getTreeSaveCount
    ? workspaceRepo.getTreeSaveCount({ productId, subjectId: row.subjectId, treeId: row.treeId })
    : 0;
  async function ownerFor(subjectId, { followerCount = false, viewerSubjectId = null } = {}) {
    if (!handleRepo || typeof handleRepo.get !== 'function') return null;
    try {
      const found = await handleRepo.get({ productId, subjectId });
      if (!found?.handle) return null;
      if (!followerCount) return { handle: found.handle };
      const info = await publicFollowers({ productId, followRepo, communityRepo, admin, followeeSubjectId: subjectId, viewerSubjectId });
      return { handle: found.handle, ...(info ? { followerCount: info.count } : {}) };
    } catch { return null; }
  }
  // #1163(#1068 2단계): 응답 뒤에 시작되는 보임 동기화의 진행 중 Promise — 시험·종료 정리가 기다린다.
  const showTasks = new Set();
  const showBusy = new Map();

  // 저장 응답 전(숨김): 문서에서 사라진 트리의 공유 행(자동·주인 모두)을 즉시 내리고, 그 트리의 소개 행도 지운다.
  // 늦게 반영되면 숨긴 게 잠깐 보일 수 있으므로 저장 응답 전에 전체 대조로 끝낸다.
  // #1871: 대조에는 트리 id만 필요하다 — 트리 내용은 검증하지 않고 id 목록만 읽는다.
  // #2975: 실제로 내려간 행이 있었는지 돌려준다(있었으면 무대 색인도 응답 전에 맞춘다).
  async function hideStaleShares(subjectId) {
    if (shareRepo.withCurrentWorkspace) {
      const changed = await shareRepo.withCurrentWorkspace({ productId, subjectId }, async (doc, shares, discover) => {
        const keptIds = storedTreeIds(doc);
        if (!keptIds) return false;
        // #1924 60번: 한 트랜잭션 연결에 질의 둘을 동시에 던지지 않는다(pg 9에서 없어질 사용법이고,
        // 앞 질의가 실패해도 뒤 질의가 이미 나가 있다) — 아래 트랜잭션 밖 길과 같은 순서로 차례로 보낸다.
        const revoked = await shares.revokeSharesNotIn({ productId, subjectId, treeIds: keptIds });
        const deleted = discover ? await discover.deleteNotIn({ productId, subjectId, treeIds: keptIds }) : 0;
        return Number(revoked) > 0 || Number(deleted) > 0;
      });
      return changed === true;
    }
    const stored = await workspaceRepo.load({ productId, subjectId });
    const keptIds = stored ? storedTreeIds(stored.doc) : null;
    if (!keptIds) return false;
    const revoked = await shareRepo.revokeSharesNotIn({ productId, subjectId, treeIds: keptIds });
    const deleted = discoverRepo ? await discoverRepo.deleteNotIn({ productId, subjectId, treeIds: keptIds }) : 0;
    return Number(revoked) > 0 || Number(deleted) > 0;
  }

  // 저장 응답 뒤(보임): 살아 있는 공유 행(주인이 만든 행)의 순간 수(moment_count)를 갱신한다.
  // 2026-11-30(#1813): 자동 공개 행은 더 만들지 않는다. 새 트리는 나만 보기이고, 주인이 '공유하기'를
  // 눌러야 공유 행과 공개 행이 생긴다. 바뀐 트리 목록(changedTreeIds)이 있으면 그 트리만 갱신한다.
  // 끝나면 색인 재조정을 한 번 더 돌려 순간 수 변화가 무대 색인에 반영되게 한다.
  // 실패하면 계정별 표식을 남겨 다음 저장·조회 요청에서 다시 시도한다(#1163). 표식 저장소가 없는
  // 예전 모형(기존 시험)은 로그만 남긴다.
  async function syncVisibleShareRowsCore(subjectId, changedTreeIds = null) {
    const touched = changedTreeIds ? new Set(changedTreeIds) : null;
    // #2990: 순간이 생겼는데 살아 있는 공유 행이 없는 트리 — 거래 밖에서 기본 링크를 만들 후보다.
    let linklessTreeIds = [];
    const writeRows = async (scan, shares) => {
      // 살아 있는 공유 행을 상한 없이 전부 읽는다 — 기본 목록(최신 50개)만 보면 그 밖의 공유는 순간 수가 영영 갱신되지 않는다(#1916 35번).
      const existing = await shares.list({ productId, subjectId, activeOnly: true });
      const activeTrees = new Set(existing.filter(row => row.status === 'active').map(row => row.treeId));
      for (const tree of scan.state.trees) {
        const treeId = tree.id;
        if (!activeTrees.has(treeId)) {
          // #2990: 링크가 없던 공개·소개 트리에 순간이 처음 생긴 저장 — 아래에서 링크를 만든다(빈 트리는 건넌다).
          if ((!touched || touched.has(treeId)) && (tree.moments || []).length > 0) linklessTreeIds.push(treeId);
          continue;
        }
        if (touched && !touched.has(treeId)) continue;
        // #2344: 공유 행 개수는 보이는 순간 수다 — 비공개 표식 순간은 공개 투영에서 빠지므로 여기서도 뺀다.
        await shares.updateMomentCount({ productId, subjectId, treeId, momentCount: (tree.moments || []).filter(moment => !isPrivateMoment(moment)).length });
      }
      // #2440: 나라 설정을 저장하면 그 회원의 활성 공유 행을 함께 맞춘다(둘러보기 지역 고르기 전용).
      if (typeof shares.updateOwnerCountry === 'function') {
        const countryCode = normalizeCountry(scan.state.prefs?.country);
        if (existing.some(row => (row.ownerCountryCode || '') !== countryCode)) {
          await shares.updateOwnerCountry({ productId, subjectId, countryCode });
        }
      }
    };
    if (shareRepo.withCurrentWorkspace) {
      await shareRepo.withCurrentWorkspace({ productId, subjectId }, (doc, shares) => {
        const scan = readStoredDocument(doc);
        if (scan) return writeRows(scan, shares);
      });
    } else {
      const stored = await workspaceRepo.load({ productId, subjectId });
      const scan = stored ? readStoredDocument(stored.doc) : null;
      if (scan) await writeRows(scan, shareRepo);
    }
    // #2990: 공개 + 소개 켬인데 링크가 없던 트리에 순간이 생겼으면 기본 공유 주소를 만든다(트랜잭션 밖에서).
    await ensureDiscoverSharesForSave(subjectId, linklessTreeIds);
    await discoverProjection?.refreshSubject({ productId, subjectId });
    await refreshStages(subjectId);
    if (pendingShowSync) await pendingShowSync.clear({ productId, subjectId });
  }
  async function syncVisibleShareRows(subjectId, changedTreeIds = null) {
    try {
      await syncVisibleShareRowsCore(subjectId, changedTreeIds);
    } catch {
      if (pendingShowSync) {
        try { await pendingShowSync.mark({ productId, subjectId }); }
        catch { console.error('[lovetree-share] 보임 동기화 표식 남기기에도 실패'); }
      }
      console.error('[lovetree-share] 저장 뒤 보임 동기화 실패 — 표식을 남겨 다음 요청에서 다시 한다');
    }
  }
  // #2975: 응답 뒤 차례 줄용 — 실패를 삼키지 않고 던진다(차례 줄이 한 줄 기록하고 다음 저장 때 다시 한다).
  async function syncVisibleAfterCommit(subjectId, changedTreeIds = null) {
    try {
      await syncVisibleShareRowsCore(subjectId, changedTreeIds);
    } catch (error) {
      if (pendingShowSync) {
        try { await pendingShowSync.mark({ productId, subjectId }); } catch { /* 표식 실패는 원래 오류를 덮지 않는다 */ }
      }
      throw error;
    }
  }
  async function retryPendingVisibleSyncNow(subjectId) {
    if (!pendingShowSync) return false;
    try { if (!(await pendingShowSync.has({ productId, subjectId }))) return false; }
    catch { return false; }
    await syncVisibleAfterCommit(subjectId, null);
    return true;
  }

  // 같은 계정의 보임 동기화는 겹쳐 돌지 않는다(#1163): 진행 중이면 새로 시작하지 않고 '끝나면 한 번
  // 더'만 남긴다 — 저장이 연달아 와도 마지막 상태로 전체 대조가 한 번 더 도는 정도다.
  function beginVisibleSync(subjectId, changedTreeIds) {
    const busy = showBusy.get(subjectId);
    if (busy) { busy.again = true; return busy.task; }
    const entry = { again: false };
    const task = syncVisibleShareRows(subjectId, changedTreeIds).finally(() => {
      showBusy.delete(subjectId);
      showTasks.delete(task);
      if (entry.again) beginVisibleSync(subjectId, null);
    });
    entry.task = task;
    showBusy.set(subjectId, entry);
    showTasks.add(task);
    return task;
  }
  async function project(subjectId, input) {
    if (!input || typeof input !== 'object' || !RECORD_ID.test(input.treeId || ''))
      throw new ApiError(400, 'invalid_share_request', '공유할 트리를 다시 선택해 주세요.');
    const stored = await workspaceRepo.load({ productId, subjectId });
    if (!stored) throw new ApiError(404, 'share_tree_missing', '공유할 내 트리를 찾을 수 없어요.');
    const mode = cleanShareMode(input.mode);
    const { tree, omittedPrivateMedia } = projectSharedTree(stored.doc, input.treeId, '', null, null, mode === 'video');
    if (!tree.moments.length) throw new ApiError(422, 'share_empty', '공유할 순간이 아직 없어요.');
    const entryMomentId=selectEntry(tree,input.entryMomentId),view=cleanView(input.view);
    const preview = { tree, omittedPrivateMedia, entryMomentId, view, revision: stored.revision };
    if (mode === 'video') preview.mode = 'video';
    return preview;
  }
  function previewHash(subjectId, preview) {
    return createHash('sha256').update(JSON.stringify({
      productId, subjectId, treeId: preview.tree.id, revision: preview.revision,
      entryMomentId: preview.entryMomentId, view: preview.view, mode: preview.mode || 'memo', tree: preview.tree
    })).digest('hex');
  }
  async function projection(subjectId, input, { clientIp = null, ensure } = {}) {
    await rateRequest(rateLimiter, {
      productId, scope: 'share-preview', subjectId, clientIp,
      ...REQUEST_RATE_LIMITS.sharePreview
    });
    const preview = await project(subjectId, input);
    const previewToken = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(previewToken).digest('hex');
    const saved = await shareRepo.createPreview({
      tokenHash, productId, subjectId, treeId: preview.tree.id,
      requestHash: previewHash(subjectId, preview), expiresAt: new Date(now() + 300_000).toISOString()
    }, ensure);
    if (ensure && !saved) throw shareChanged();
    return { ...preview, previewToken };
  }
  async function treeVisibility(subjectId, treeId) {
    if (!visibilityRepo) return 'public';
    return (await visibilityRepo.get({ productId, subjectId, treeId })).visibility;
  }
  // 닫았다가 다시 공개하면 같은 public이어도 다른 공개 행이다. 버전은 서버 안에서만 쓴다.
  async function treePublication(subjectId, treeId) {
    if (!visibilityRepo) return { visibility: 'public' };
    return visibilityRepo.getForModeration({ productId, subjectId, treeId });
  }
  // 둘러보기 소개 표시(2026-11-16 대표 결정 — 기본 꺼짐, 고객이 켠다. 무료).
  // 저장소가 없는 예전 모형(기존 시험)은 켜짐으로 본다 — 운영 서버는 늘 저장소를 넣는다.
  async function treeDiscover(subjectId, treeId) {
    if (!discoverRepo) return { discover: true };
    return discoverRepo.get({ productId, subjectId, treeId });
  }
  // Public share and visit reads use the active link itself as the read grant.
  async function publicShareRow(shareId, visitor) {
    await rateRequest(rateLimiter, {
      productId, scope: 'visit-read', subjectId: visitor.subjectId || visitor.viewerSubjectId || null, clientIp: visitor.clientIp || 'unknown',
      ...REQUEST_RATE_LIMITS.visitRead
    });
    return loadPublicShare({shareRepo, communityRepo, visibilityRepo, productId}, shareId, {allowPrivate: true, viewerSubjectId: visitor.viewerSubjectId || visitor.subjectId || null});
  }
  async function sharedTree(row) {
    const stored = await workspaceRepo.load({ productId, subjectId: row.subjectId });
    if (!stored) throw new ApiError(410, 'share_removed', '공유된 트리가 삭제되었거나 더 이상 존재하지 않아요.');
    // #1924 42번: 검증한 주인 문서(scan)를 돌려줘 방문 읽기의 서재 후보가 문서를 트리마다 다시 검증하지 않게 한다.
    const scan = readStoredDocument(stored.doc);
    // #2351: 숨긴 순간은 공개 사본에서 뺀다(판정 표는 트리당 한 번만 읽는다).
    const hiddenIds = await hiddenMomentIds(communityRepo, { productId, subjectId: row.subjectId, treeId: row.treeId });
    // #2369: 공개 사본에는 서버가 영상별 자동 태그를 붙인다(끝난 행만, 실패하면 없이 둔다).
    const sourceTree = scan.state.trees.find(tree => tree.id === row.treeId);
    const autoTags = await loadAutoTagsForMoments(videoAutoTagsRepo, sourceTree?.moments || []);
    const { tree, omittedPrivateMedia } = projectSharedTreeFromScan(scan, row.treeId, row.shareId, hiddenIds, autoTags, shareModeOf(row) === 'video');
    if (!tree.moments.length) throw new ApiError(422, 'share_empty', '공유할 순간이 아직 없어요.');
    const aiTester = await aiTesterFor({ admin, productId, subjectId: row.subjectId }) === true;
    return { tree, omittedPrivateMedia, aiTester, stored, scan };
  }
  // #3135: 공유 링크 하나에 몰려도 주인의 기록이 그대로면 문서를 다시 읽지 않는다. 볼 수 있는지는 publicShareRow 가 매번 확인한다.
  // 읽을 수 없는 트리는 전과 같은 오류를 내도록 문서를 읽는 길로 넘긴다.
  async function openTree(row) {
    const entry = openTrees && await openTrees.one(row, await hiddenMomentIds(communityRepo, { productId, subjectId: row.subjectId, treeId: row.treeId }));
    if (!entry) return sharedTree(row);
    if (!entry.tree.moments.length) throw new ApiError(422, 'share_empty', '공유할 순간이 아직 없어요.');
    const tree = withAutoTags(entry.tree, await loadAutoTagsForMoments(videoAutoTagsRepo, entry.tree.moments));
    return { tree, omittedPrivateMedia: entry.omittedPrivateMedia, aiTester: await aiTesterFor({ admin, productId, subjectId: row.subjectId }) === true };
  }
  async function ownTree(subjectId, treeId) {
    if (!TREE_ID.test(treeId || '')) throw new ApiError(404, 'tree_not_found', '트리를 찾을 수 없어요.');
    const stored = await workspaceRepo.load({ productId, subjectId });
    if (!stored) throw new ApiError(404, 'tree_not_found', '트리를 찾을 수 없어요.');
    let doc;
    try { doc = readStoredDocument(stored.doc)?.state ?? null; }
    catch { doc = null; }
    if (!doc) throw new ApiError(500, 'stored_document_invalid', '보관된 기록을 읽을 수 없어요.');
    if (!doc.trees.some(tree => tree.id === treeId)) throw new ApiError(404, 'tree_not_found', '트리를 찾을 수 없어요.');
    return doc;
  }
  // #2990: 공개 트리의 '둘러보기 소개'를 켤 때 살아 있는 공유 주소가 없으면 서버가 기본값(처음 열 보기 'book',
  // 첫 순간)으로 공유 주소를 만든다 — 둘러보기 카드는 공유 주소가 있어야 열리고, 목록도 공유 행에서 뽑는다.
  // 링크 만들기와 같은 길(projection → create)을 그대로 쓴다. 순간이 없어 공유할 것이 없으면 만들지 않는다.
  async function ensureDiscoverShare(subjectId, treeId, enablingVisibility = null) {
    const expectedVisibility = enablingVisibility ?? await treePublication(subjectId, treeId);
    if (expectedVisibility.visibility !== 'public') return null;
    const active = await shareRepo.list({ productId, subjectId, activeOnly: true });
    const existing = active.find(row => row.treeId === treeId && row.status === 'active');
    if (existing) return existing.shareId;
    // 자동 생성에만 적용한다. 저장 뒤처리·공개 전환은 이미 켜진 소개도 다시 확인해야 한다.
    const ensure = { visibilityRepo, discoverRepo, expectedVisibility, requireDiscover: !enablingVisibility && !!discoverRepo };
    let preview;
    try { preview = await projection(subjectId, { treeId }, { ensure }); }
    catch (error) { if (error instanceof ApiError && error.code === 'share_empty') return null; throw error; }
    const made = await service.create(subjectId, { treeId, previewToken: preview.previewToken }, { ensure });
    return made?.share?.id || null;
  }
  // #2990: 순간이 생긴 저장(뒤처리 줄)에서 — 공개 + 소개 켬인데 살아 있는 공유 주소가 없으면 기본 링크를 만든다.
  // 소개 저장소가 없는 옛 모형(기본 켜짐)은 소개를 켠 적이 없으므로 만들지 않는다. 한도 걸림 같은 오류는 저장을 막지 않고 건넌다.
  async function ensureDiscoverSharesForSave(subjectId, treeIds) {
    if (!discoverRepo || !Array.isArray(treeIds) || !treeIds.length) return;
    for (const treeId of treeIds) {
      if ((await treeDiscover(subjectId, treeId)).discover !== true) continue;
      if (await treeVisibility(subjectId, treeId) !== 'public') continue;
      try { await ensureDiscoverShare(subjectId, treeId); }
      catch (error) { if (!(error instanceof ApiError)) throw error; }
    }
  }
  // #2990: 지금 이 트리가 둘러보기 목록에 실제로 나오는지. 서재의 '둘러보기에 보임' 표시는 이 값이 참일 때만 그린다.
  // 소개를 꺼 두었거나 나만 보기이면 목록 조회 없이 바로 거짓이다.
  async function exploreListedNow(subjectId, treeId) {
    if ((await treeDiscover(subjectId, treeId)).discover !== true) return false;
    if (await treeVisibility(subjectId, treeId) !== 'public') return false;
    if (typeof exploreListed !== 'function') return false;
    try { return await exploreListed({ subjectId, treeId }) === true; }
    catch { return false; }
  }
  // #2990: 아직 둘러보기 목록에는 없지만 순간이 더 모이면 나오는 상태(서재에 '아직 안 보임'으로 안내한다).
  // 공개 + 소개 켬 + 운영 숨김 아님 + 공개 순간 수가 최소 수(DISCOVER_MIN_MOMENTS)에 못 미칠 때만 참이다.
  async function explorePendingNow(subjectId, treeId, listed) {
    if (listed) return false;
    if ((await treeDiscover(subjectId, treeId)).discover !== true) return false;
    if (await treeVisibility(subjectId, treeId) !== 'public') return false;
    const active = await shareRepo.list({ productId, subjectId, activeOnly: true });
    const row = active.filter(item => item.treeId === treeId && item.status === 'active')
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))[0] || null;
    if (row && Number(row.momentCount ?? 0) >= DISCOVER_MIN_MOMENTS) return false;
    if (await isHiddenShare(communityRepo, { productId, subjectId, shareId: row?.shareId || treeId, treeId })) return false;
    return true;
  }
  // #2990: 마지막 살아 있는 공유 링크를 취소했을 때 — 둘러보기 소개도 꺼서 목록·서재 표시에서 내린다.
  // 링크를 취소한 뜻(남에게 안 보이게)을 따른다. 다시 켜면 새 기본 링크를 만든다(ensureDiscoverShare).
  async function stopDiscoverIfLastShare(subjectId, treeId) {
    if (!discoverRepo) return false;
    const remaining = await shareRepo.list({ productId, subjectId, activeOnly: true });
    if (remaining.some(row => row.treeId === treeId && row.status === 'active')) return false;
    if ((await treeDiscover(subjectId, treeId)).discover !== true) return false;
    await discoverRepo.set({ productId, subjectId, treeId, discover: false });
    return true;
  }
  // #3213: 닫기와 조건부 쓰기는 같은 트리 잠금 안에서 검사와 반영을 끝낸다. 대체 주소를 만들지 않는다.
  async function changeTreeAccess(subjectId, treeId, changes) {
    const result = await shareRepo.changeTreeAccess({ productId, subjectId, treeId, ...changes }, { workspaceRepo, visibilityRepo, discoverRepo });
    if (!result) throw shareChanged();
    return result;
  }
  const service = {
    projection,
    async create(subjectId, input, { clientIp = null, ensure } = {}) {
      await rateRequest(rateLimiter, {
        productId, scope: 'share-create', subjectId, clientIp,
        ...REQUEST_RATE_LIMITS.shareCreate
      });
      // POST의 shareId는 선행 조건이다. 새 주소 자체는 반드시 서버가 발급한다.
      const requiredShareId = input?.shareId;
      if (requiredShareId !== undefined && !validShareId(requiredShareId))
        throw new ApiError(400, 'invalid_share_request', '공유 주소를 확인해 주세요.');
      const preview = await project(subjectId, input);
      if (typeof input?.previewToken !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(input.previewToken))
        throw new ApiError(409, 'share_preview_stale', '공개 내용이 바뀌었어요. 다시 미리 본 뒤 링크를 만들어 주세요.');
      const tokenHash = createHash('sha256').update(input.previewToken).digest('hex');
      const requestHash = previewHash(subjectId, preview);
      // #2440: 새 공유 행에도 주인 나라를 넣는다(서버 내부 전용 — 공유 요약·공개 응답에는 넣지 않는다).
      const ownerDoc = await workspaceRepo.load({ productId, subjectId }).catch(() => null);
      const ownerCountryCode = normalizeCountry(readStoredDocument(ownerDoc?.doc)?.state?.prefs?.country);
      let outcome;
      for (let attempt = 0; attempt < 4 && (!outcome || outcome.status === 'collision'); attempt += 1) {
        outcome = await shareRepo.createShareWithPreview({
          productId, subjectId, shareId: makeId(), treeId: preview.tree.id,
          entryMomentId: preview.entryMomentId, view: preview.view, mode: preview.mode,
          momentCount: preview.tree.moments.length, tokenHash, requestHash, now: now(), ownerCountryCode
        }, ensure || requiredShareId ? { ensure, requiredShareId, workspaceRepo } : undefined);
      }
      if (!outcome || outcome.status === 'collision') throw new ApiError(503, 'share_unavailable', '공유 주소를 만들지 못했어요. 잠시 뒤 다시 시도해 주세요.');
      if (outcome.status === 'changed') throw shareChanged();
      if (outcome.status === 'forbidden') throw new ApiError(403, 'share_forbidden', '다른 계정의 공유는 만들 수 없어요.');
      if (outcome.status === 'expired') throw new ApiError(409, 'share_preview_expired', '미리보기 유효 시간이 지났어요. 다시 미리 봐 주세요.');
      if (outcome.status !== 'created' && outcome.status !== 'replayed')
        throw new ApiError(409, 'share_preview_stale', '공개 내용이 바뀌었어요. 다시 미리 본 뒤 링크를 만들어 주세요.');
      if (outcome.status === 'created') await refreshStages(subjectId);
      await refreshDiscover(subjectId, preview.tree.id);
      if (outcome.status === 'created') void autoModeration?.reviewPublicTree(outcome.share.shareId);
      // #2729: 링크 생성은 링크 소지자의 읽기 권한만 만든다. 트리 공개·둘러보기 선택은 바꾸지 않고 현재값을 알린다.
      const listed = await exploreListedNow(subjectId, preview.tree.id);
      return { share: shareSummary(outcome.share), treeId: preview.tree.id,
        ...(preview.mode === 'video' ? { videoCreated: outcome.status === 'created' } : {}),
        visibility: await treeVisibility(subjectId, preview.tree.id),
        discover: (await treeDiscover(subjectId, preview.tree.id)).discover,
        listed,
        pending: await explorePendingNow(subjectId, preview.tree.id, listed),
        preview: { ...preview, previewToken: input.previewToken } };
    },
    async list(subjectId) {
      const rows = await shareRepo.list({ productId, subjectId }), memoIds = await memoShareIds(subjectId);
      // 공유 상태 응답에 소개 여부(discover)를 넣는다 — 화면이 켜고 끄는 스위치의 현재 값을 여기서 본다.
      return Promise.all(rows.map(async row => ({ ...shareSummary(row), ...(memoIds.has(row.shareId) ? { withMemo: true } : {}),
        saveCount: await treeSaveCountFor(row),
        discover: (await treeDiscover(subjectId, row.treeId)).discover })));
    },
    async listPage(subjectId, cursor = null) {
      const page = await shareRepo.listPage({ productId, subjectId, cursor }), memoIds = await memoShareIds(subjectId);
      const shares = await Promise.all(page.rows.map(async row => ({ ...shareSummary(row), ...(memoIds.has(row.shareId) ? { withMemo: true } : {}),
        saveCount: await treeSaveCountFor(row),
        discover: (await treeDiscover(subjectId, row.treeId)).discover })));
      return { shares, nextCursor: page.nextCursor };
    },
    async setDiscoverable(subjectId, shareId, discoverable) {
      await rateRequest(rateLimiter, { productId, scope: 'self-write', subjectId, ...REQUEST_RATE_LIMITS.selfWrite });
      if (!SHARE_ID.test(shareId)) throw new ApiError(404, 'share_not_found', '공유 주소를 찾을 수 없어요.');
      const existing = await shareRepo.load({ productId, shareId });
      if (!existing) throw new ApiError(404, 'share_not_found', '공유 주소를 찾을 수 없어요.');
      if (existing.subjectId !== subjectId) throw new ApiError(403, 'share_forbidden', '다른 계정의 공유는 바꿀 수 없어요.');
      if (existing.status !== 'active') throw new ApiError(409, 'share_revoked', '취소된 공유는 발견에 공개할 수 없어요.');
      if (discoverable) await assertCanWrite(communityRepo, { productId, subjectId, at: now() });
      const changed = await shareRepo.setDiscoverable({ productId, subjectId, shareId, discoverable });
      return shareSummary(changed);
    },
    async revoke(subjectId, shareId) {
      await rateRequest(rateLimiter, { productId, scope: 'self-write', subjectId, ...REQUEST_RATE_LIMITS.selfWrite });
      if (!SHARE_ID.test(shareId)) throw new ApiError(404, 'share_not_found', '공유 주소를 찾을 수 없어요.');
      const existing = await shareRepo.load({ productId, shareId });
      if (!existing) throw new ApiError(404, 'share_not_found', '공유 주소를 찾을 수 없어요.');
      if (existing.subjectId !== subjectId) throw new ApiError(403, 'share_forbidden', '다른 계정의 공유는 바꿀 수 없어요.');
      const row = await shareRepo.revoke({ productId, subjectId, shareId });
      // #2990: 공개 트리의 마지막 살아 있는 공유 링크를 취소하면 둘러보기 소개도 끈다(목록·서재 표시에서 같이 내린다).
      const discoverStopped = await stopDiscoverIfLastShare(subjectId, existing.treeId);
      await refreshDiscover(subjectId, existing.treeId);
      await refreshStages(subjectId);
      return { ...shareSummary(row), discoverStopped };
    },
    async saveVisitTree(subjectId, shareId, input, key, workspace) {
      await assertCanWrite(communityRepo, { productId, subjectId, at: now() });
      await rateRequest(rateLimiter, {productId, scope:'visit-save', subjectId, ...REQUEST_RATE_LIMITS.visitSave});
      checkVisitTreeSave(input, subjectId, key);
      const row = await publicShareRow(shareId, {subjectId});
      const {tree} = await sharedTree(row);
      const owner = await ownerFor(row.subjectId);
      // #2249: AI 고객이 담을 때, 주인이 AI 반응을 막아 둔 설정이면(안 받음) 담기는 되지만 주인 트리의 담긴 횟수는 올리지 않는다.
      const countSave = await aiGuard.counts(row.subjectId, subjectId, 'save');
      return saveProjectedTree({workspace, repo:workspaceRepo, principal:{productId,subjectId}, shareId, source:tree, handle:owner?.handle || '', input, key, now, sourceOwnerId:row.subjectId, sourceTreeId:row.treeId, countSave});
    },
    async saveVisitMoment(subjectId, shareId, momentId, input, key, workspace) {
      await assertCanWrite(communityRepo, { productId, subjectId, at: now() });
      await rateRequest(rateLimiter, { productId, scope: 'visit-save', subjectId, ...REQUEST_RATE_LIMITS.visitSave });
      checkVisitSave(input, subjectId, key);
      const row = await publicShareRow(shareId, { subjectId });
      const { tree } = await sharedTree(row);
      const source = tree.moments.find(moment => moment.id === momentId);
      if (!source) throw new ApiError(404, 'moment_not_found', '공유된 순간을 찾을 수 없어요.');
      return saveProjectedMoment({ workspace, repo: workspaceRepo, principal: { productId, subjectId }, shareId, source, input, key, now });
    },
    async read(shareId, visitor = {}) {
      const row = await publicShareRow(shareId, visitor);
      const { tree, omittedPrivateMedia, aiTester } = await openTree(row);
      const owner = await ownerFor(row.subjectId, { followerCount: true, viewerSubjectId: visitor?.subjectId || null });
      // 담긴 횟수는 공개자의 자기 목록(공유 목록)과 둘러보기 카드에서만 나온다 — 공개 읽기 응답에는 넣지 않는다(#1323).
      const shared = { share: { ...publicShareSummary(row),
        ...(owner ? { owner } : {}) }, tree, omittedPrivateMedia };
      // #3034 3): 공유된 트리에 붙은 놀이 기록 — 놀이 공개 범위가 public·link 일 때만 싣는다(서비스가 거른다).
      if (typeof playForShare === 'function') {
        try {
          const play = await playForShare(row.subjectId, row.treeId);
          if (play && typeof play === 'object') shared.play = play;
        } catch { /* 놀이 기록을 못 읽어도 공유 트리는 연다 */ }
      }
      // #611 3번: AI 명예회원 기록은 공개 읽기 결과에 'AI 명예회원' 배지 한 비트만 내린다.
      // 사본 화면(내 트리)에서는 붙이지 않는다 — 여기 read()는 남에게 보이는 공개 응답뿐이다.
      if (aiTester) shared.aiTester = true;
      return shared;
    },
    async readVisit(shareId, visitor = {}) {
      const row = await publicShareRow(shareId, visitor);
      const { tree, omittedPrivateMedia, aiTester, stored, scan } = await sharedTree(row);
      const shelf = [shelfItem(tree, row.shareId)];
      const shelfShareIds = new Map([[row.treeId, row.shareId]]);
      let listedStats;
      if ((await treeDiscover(row.subjectId, row.treeId)).discover) {
        const summaries = communityRepo?.listDiscoverableSummaries
          // #1443 2단계: 주인 후보만 좁게 읽는다(전체 둘러보기 240개후 거르기 금지). 방문자는 로그인 시차단 양방향도 적용.
          ? await communityRepo.listDiscoverableSummaries({ productId, viewerSubjectId: visitor.subjectId || null, ownerSubjectId: row.subjectId, limit: 24 })
          : null;
        // An entry that is not in the discovery listing keeps a one-tree shelf.
        const entry = summaries?.find(summary => summary.share?.subjectId === row.subjectId && summary.share?.treeId === row.treeId);
        const introduced = summaries ? !!entry : Number(row.momentCount ?? 0) >= DISCOVER_MIN_MOMENTS;
        // 즐겨찾기와 공감은 공유 주소별 집계다. 로그인한 방문자에게는 그 사람의 내 반응 표시만 함께 돌려주고,
        // 로그인하지 않은 방문에는 개인 상태를 비워 둔다(#2875).
        if (entry?.share.shareId === row.shareId && entry.stats) {
          const { favorites, hearts, comments, reactions } = entry.stats;
          listedStats = {
            favorites, hearts, comments, reactions,
            ...(visitor.subjectId ? {
              favored: entry.stats.favored === true,
              hearted: entry.stats.hearted === true,
              mine: Array.isArray(entry.stats.mine) ? entry.stats.mine : []
            } : {})
          };
        }
        const candidates = !introduced ? [] : summaries
          ? summaries.map(summary => summary.share)
          : await shareRepo.list({ productId, subjectId: row.subjectId });
        const seen = new Set([row.treeId]);
        const ownCandidates = candidates.filter(candidate => {
          if (!candidate || candidate.subjectId !== row.subjectId || candidate.status !== 'active' || seen.has(candidate.treeId)) return false;
          seen.add(candidate.treeId);
          return true;
        });
        // 후보를 모두 한 번에 확인해야 중간에 나만 보기가 섞여도 공개 서재 24권을 채울 수 있다.
        const publicIds = visibilityRepo?.publicTreeIds
          ? await visibilityRepo.publicTreeIds({ productId, subjectId: row.subjectId, treeIds: ownCandidates.map(candidate => candidate.treeId) })
          : null;
        // #2351: 서재 후보들의 숨긴 순간을 한 번에 읽어 후보마다 넘긴다.
        const shelfHidden = await hiddenMomentIdsForTrees(communityRepo, {
          productId,
          trees: ownCandidates.map(candidate => ({ subjectId: candidate.subjectId, treeId: candidate.treeId }))
        });
        for (const candidate of ownCandidates) {
          if (shelf.length >= 24) break;
          // The fallback list must obey the same eligibility as the community discovery list.
          if (!summaries && Number(candidate.momentCount ?? 0) < 3) continue;
          if (!summaries && !(await treeDiscover(candidate.subjectId, candidate.treeId)).discover) continue;
          if (!summaries && await isHiddenShare(communityRepo, { ...candidate, productId })) continue;
          if (publicIds ? !publicIds.has(candidate.treeId) : await treeVisibility(candidate.subjectId, candidate.treeId) !== 'public') continue;
          let projected;
          try { projected = projectSharedTreeFromScan(scan, candidate.treeId, candidate.shareId, shelfHidden.get(`${candidate.subjectId}\0${candidate.treeId}`), null, shareModeOf(candidate) === 'video'); }
          catch { continue; }
          if (!projected.tree.moments.length) continue;
          shelf.push(shelfItem(projected.tree, candidate.shareId));
          shelfShareIds.set(candidate.treeId, candidate.shareId);
        }
      }
      const rawStats = listedStats ?? (communityRepo?.stats
        ? await communityRepo.stats({ productId, shareId: row.shareId, viewerSubjectId: visitor.subjectId || null })
        : {});
      const stats = visitor.subjectId
        ? { ...rawStats, favored: rawStats.favored === true, hearted: rawStats.hearted === true, mine: Array.isArray(rawStats.mine) ? rawStats.mine : [] }
        : { ...rawStats, favored: false, hearted: false, mine: [] };
      // #1443 2단계: 집계는 그대로 두되 방문 수는 공개 응답·방문자 화면에서 뺀다.
      const afterResponse = visitCounts?.prepare(row, visitor);
      const owner = await ownerFor(row.subjectId, { followerCount: true, viewerSubjectId: visitor?.subjectId || null });
      return { afterResponse, body: {
        visit: {
          shareId: row.shareId,
          view: normalizeTreeOpenView(tree.openView),
          entryMomentId: selectEntry(tree, row.entryMomentId),
          momentCount: tree.moments.length,
          updatedAt: tree.updatedAt,
          aiTester,
          ownerLabel: '',
          ...(owner ? { owner } : {}),
          prefs: projectPublicVisitPrefs(stored.doc.prefs, shelfShareIds),
          omittedPrivateMedia
        },
        tree,
        shelf,
        stats: projectPublicStats(stats)
      }};
    },
    // === 저장 성공 뒤 공유 동기화(#538, B-12 2단계 #1163) ===
    // 응답 전에 숨김(회수·소개 정리·무대 색인 재조정)을 끝내고 응답을 돌려 준다 — 보임(수 갱신·자동
    // 공개 행·새 색인 소속)은 응답 뒤로 미룬다. 실패하면 계정별 표식이 남아 다음 요청에서 다시 한다.
    async afterSave(subjectId, changedTreeIds = null) {
      await hideStaleShares(subjectId);
      await refreshStages(subjectId);
      void autoModeration?.reviewOwnerPublicTrees(subjectId, changedTreeIds);
      beginVisibleSync(subjectId, changedTreeIds);
    },
    // #2975: 저장 응답 전에 꼭 할 숨김만 한다 — 실제로 회수·소개 정리가 있었는지 돌려준다.
    async hideStaleForSave(subjectId) {
      return hideStaleShares(subjectId);
    },
    // #2975: 저장 응답 전 무대 색인 재조정(숨김이 실제로 있었을 때). 실패는 기존처럼 기록만 하고 저장을 막지 않는다.
    async refreshStagesForSave(subjectId) {
      return refreshStages(subjectId);
    },
    // #2975: 응답 뒤 차례 줄에서 무대 색인을 맞춘다. 실패하면 던져서 차례 줄이 기록·재시도한다.
    async refreshStagesAfterCommit(subjectId) {
      return refreshStageIndex(stageIndex, { productId, subjectId }, undefined, { rethrow: true });
    },
    // #2975: 응답 뒤 차례 줄에서 보임 공유 동기화를 끝까지 한다. 실패하면 표식을 남기고 던진다.
    syncVisibleAfterCommit,
    // #2975: 조회에서 표식이 있으면 차례 줄 안에서만 다시 한다(없으면 아무 일도 하지 않는다).
    retryPendingVisibleSyncNow,
    // #2975: 자동 검토는 응답 뒤 차례 줄에서 부른다(기존처럼 실패해도 저장에 영향 없음).
    async reviewOwnerTreesAfterSave(subjectId, changedTreeIds = null) {
      return autoModeration?.reviewOwnerPublicTrees(subjectId, changedTreeIds);
    },
    // 표식이 있는 계정의 다음 저장·조회 요청에서 보임 동기화를 다시 시도한다. 응답을 기다리지 않는다.
    async retryPendingVisibleSync(subjectId) {
      if (!pendingShowSync) return;
      try { if (!(await pendingShowSync.has({ productId, subjectId }))) return; }
      catch { return; }
      beginVisibleSync(subjectId, null);
    },
    // 진행 중인 보임 동기화가 모두 끝날 때까지 기다린다 — '끝나면 한 번 더' 재시작까지 커버한다(시험·종료 정리용).
    async waitForShowSync() {
      while (showTasks.size) await Promise.allSettled([...showTasks]);
    },
    // #538: 트리 공개 상태. 비공개는 누구나 무료로 바꿀 수 있다 — 본인 트리만 바꿀 수 있다(#830).
    // 응답에 소개 여부(discover)를 함께 돌려준다 — 화면이 두 값을 한 번에 본다.
    async setTreeVisibility(subjectId, treeId, visibility, { closeLinks, shareId } = {}) {
      await rateRequest(rateLimiter, { productId, scope: 'self-write', subjectId, ...REQUEST_RATE_LIMITS.selfWrite });
      if ((visibility !== 'public' && visibility !== 'private') ||
          (closeLinks !== undefined && (closeLinks !== true || visibility !== 'private')) ||
          (shareId !== undefined && (visibility !== 'public' || !validShareId(shareId))))
        throw new ApiError(400, 'visibility_invalid', '공개 상태 값을 확인해 주세요.');
      await ownTree(subjectId, treeId);
      if (closeLinks) {
        const { closedLinks } = await changeTreeAccess(subjectId, treeId, { closeLinks });
        await refreshDiscover(subjectId, treeId);
        await refreshStages(subjectId);
        return { treeId, visibility: 'private', discover: false, closedLinks };
      }
      let previousVisibility;
      if (shareId) {
        ({ previousVisibility } = await changeTreeAccess(subjectId, treeId, { visibility, shareId }));
      } else {
        previousVisibility = await treeVisibility(subjectId, treeId);
        if (visibilityRepo) await visibilityRepo.set({ productId, subjectId, treeId, visibility });
      }
      // #2990: 소개를 먼저 켜 둔 트리를 나중에 공개로 바꾼 경우 — 공유 주소가 없으면 그때도 서버가 링크를 만든다.
      // 링크 만들기가 한도(429)에 걸려도 공개 전환 자체는 그대로 끝난다 — 그때는 소개를 다시 켜면 링크가 생긴다.
      if (!shareId && visibility === 'public' && (await treeDiscover(subjectId, treeId)).discover === true) {
        try { await ensureDiscoverShare(subjectId, treeId); }
        catch (error) { if (!(error instanceof ApiError)) throw error; }
      }
      // #2407 2단계: 비공개에서 공개로 바뀐 것만 공개 전환으로 센다.
      if (visibility === 'public' && previousVisibility !== 'public' && onVisibilityPublic) {
        try { onVisibilityPublic(); } catch { /* 세기 실패는 무시한다 */ }
      }
      await refreshDiscover(subjectId, treeId);
      await refreshStages(subjectId);
      if (visibility === 'public') void autoModeration?.reviewOwnerPublicTrees(subjectId, [treeId]);
      return { treeId, visibility, discover: (await treeDiscover(subjectId, treeId)).discover };
    },
    // 나의 공간이 트리마다 공개인지 한 번에 본다(본인 세션의 트리만). 읽기에 실패하면 오류를 올려 화면이 '모름'을 보이게 한다.
    async listTreeVisibility(subjectId) {
      const stored = await workspaceRepo.load({ productId, subjectId });
      const state = stored ? readStoredDocument(stored.doc)?.state : null;
      const treeIds = [...new Set((Array.isArray(state?.trees) ? state.trees : []).map(tree => tree?.id).filter(id => typeof id === 'string' && id))];
      if (!treeIds.length) return { public: [], linked: [] };
      const own = new Set(treeIds);
      let open;
      if (!visibilityRepo) open = own;
      else if (typeof visibilityRepo.publicTreeIds === 'function') open = await visibilityRepo.publicTreeIds({ productId, subjectId, treeIds });
      else { open = new Set(); for (const treeId of treeIds) if (await treeVisibility(subjectId, treeId) === 'public') open.add(treeId); }
      const rows = await shareRepo.list({ productId, subjectId, activeOnly: true });
      const linked = new Set(rows.filter(row => row.status === 'active' && own.has(row.treeId)).map(row => row.treeId));
      return { public: treeIds.filter(id => open.has(id)), linked: treeIds.filter(id => linked.has(id)) };
    },
    async getTreeVisibility(subjectId, treeId, { active = false } = {}) {
      if (!TREE_ID.test(treeId || '')) throw new ApiError(404, 'tree_not_found', '트리를 찾을 수 없어요.');
      if (active) {
        // #3213: 전달 직전의 한 시점만 쓴다. 목록 페이지나 앞서 읽은 공개 상태를 섞지 않는다.
        const current = await shareRepo.readTreeAccess({ productId, subjectId, treeId },
          { workspaceRepo, visibilityRepo, discoverRepo, communityRepo, shareStateRepo });
        if (!current) throw new ApiError(404, 'tree_not_found', '트리를 찾을 수 없어요.');
        const { visibility, discover, moderationHidden, hiddenMomentCount, shares } = current;
        return { treeId, visibility, discover, moderationHidden, hiddenMomentCount,
          activeShares: shares.map(row => ({ ...shareSummary(row), ...(row.withMemo ? { withMemo: true } : {}) })) };
      }
      const stored = await workspaceRepo.load({ productId, subjectId });
      if (!stored) throw new ApiError(404, 'tree_not_found', '트리를 찾을 수 없어요.');
      // #2351: 주인 본인 응답에만 운영 숨김 상태를 실어 화면이 안내 줄을 그린다(공개 응답에는 넣지 않는다).
      const rows = await shareRepo.list({ productId, subjectId, activeOnly: true });
      const hiddenByTree = new Map();
      for (const row of rows) {
        if (row.treeId !== treeId || row.status !== 'active') continue;
        if (!hiddenByTree.has(row.shareId)) hiddenByTree.set(row.shareId, await isHiddenShare(communityRepo, { ...row, productId }));
      }
      const hiddenStatus = (await hiddenStatusForTrees(communityRepo, { productId, subjectId, treeIds: [treeId] })).get(treeId);
      return { treeId, visibility: await treeVisibility(subjectId, treeId), discover: (await treeDiscover(subjectId, treeId)).discover,
        moderationHidden: [...hiddenByTree.values()].some(Boolean),
        hiddenMomentCount: hiddenStatus?.hiddenMomentCount || 0 };
    },
    // 둘러보기 소개 켜기·끄기(2026-11-16 대표 결정). 본인 트리만, 무료다.
    // 응답에 지금 상태를 돌려준다 — 화면은 응답값으로 스위치를 세운다. listed(#2990)는 지금 둘러보기 목록에
    // 실제로 나오는지다 — 소개를 켜 두어도 공개 전·순간 부족·운영 숨김이면 거짓이라 서재 표시를 그리지 않는다.
    async getTreeDiscover(subjectId, treeId) {
      await ownTree(subjectId, treeId);
      const listed = await exploreListedNow(subjectId, treeId);
      return { treeId, discover: (await treeDiscover(subjectId, treeId)).discover, listed, pending: await explorePendingNow(subjectId, treeId, listed) };
    },
    async setTreeDiscover(subjectId, treeId, discover, shareId) {
      await rateRequest(rateLimiter, { productId, scope: 'self-write', subjectId, ...REQUEST_RATE_LIMITS.selfWrite });
      if (typeof discover !== 'boolean' || (shareId !== undefined && (!discover || !validShareId(shareId))))
        throw new ApiError(400, 'discover_invalid', '소개 설정 값을 확인해 주세요.');
      const expectedVisibility = discover && !shareId && TREE_ID.test(treeId || '')
        ? await treePublication(subjectId, treeId) : null;
      await ownTree(subjectId, treeId);
      if (discover) await assertCanWrite(communityRepo, { productId, subjectId, at: now() });
      // #2990: 주소를 만들거나 재사용한 뒤에도 처음 본 공개 행과 바로 그 주소를 확인한다.
      // 나만 보기·빈 트리의 주소 없는 소개 예약도 같은 공개 상태에서만 저장한다.
      const ensured = expectedVisibility ? await ensureDiscoverShare(subjectId, treeId, expectedVisibility) : null;
      if (shareId || (expectedVisibility && visibilityRepo && discoverRepo)) {
        await changeTreeAccess(subjectId, treeId, { discover, shareId: shareId || ensured, expectedVisibility });
      } else if (discoverRepo) await discoverRepo.set({ productId, subjectId, treeId, discover });
      await refreshDiscover(subjectId, treeId);
      await refreshStages(subjectId);
      const listed = await exploreListedNow(subjectId, treeId);
      return { treeId, discover, listed, pending: await explorePendingNow(subjectId, treeId, listed) };
    }
  };
  return service;
}

export function createShareHandler({ authenticate, service, workspace, productId, visitProxyTrusted = () => false, proxyProofTrusted = () => false }) {
  async function owner(request) {
    let verified;
    try { verified = await authenticate(request); }
    catch (error) { if (error instanceof ApiError) throw error; throw new ApiError(503, 'auth_unavailable', '로그인 연결에 문제를 만났어요.'); }
    return parsePrincipal(verified, productId).subjectId;
  }
  async function handle(request) {
    const path = String(request?.path || ''), method = request?.method || 'GET';
    const publicRead = path.match(/^\/api\/public\/(shares|visits)\/([^/]+)$/);
    if (publicRead) {
      if (method !== 'GET') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      let visitor = {};
      const cookie = String(request.headers?.cookie || '');
      // 쿠키·인가 머리말이 하나도 없는 요청만 손님으로 본다. 로그인 흔적이 있으면 신원을 확인하고,
      // 401(만료·로그아웃 세션)이 아닌 확인 실패는 차단 여부를 알 수 없으므로 닫는다(503 share_unavailable).
      const hasCredential = cookie.trim() !== '' || String(request.headers?.authorization || '').trim() !== '';
      if (hasCredential) {
        let subjectId = null, failed = false;
        try { subjectId = await owner(request); }
        catch (error) { if (!(error instanceof ApiError && error.status === 401)) failed = true; }
        if (failed) throw shareBlockUnavailable();
        if (visitProxyTrusted(request)) {
          visitor = { trusted: true, clientIp: trustedClientIp(request, true), authKnown: true, ...(subjectId ? { subjectId, viewerSubjectId: subjectId } : { viewerSubjectId: null }) };
        } else {
          visitor = { viewerSubjectId: subjectId || null, clientIp: trustedClientIp(request, false) };
        }
      } else if (visitProxyTrusted(request)) {
        visitor = { trusted: true, clientIp: trustedClientIp(request, true), authKnown: true };
      }
      const [, kind, shareId] = publicRead;
      if (kind === 'shares') return publicTreeResponse(await service.read(shareId, visitor));
      const { body, afterResponse } = await service.readVisit(shareId, visitor);
      return { ...publicTreeResponse(body, request), ...(afterResponse ? { afterResponse } : {}) };
    }
    const subjectId = await owner(request);
    const clientIp = trustedClientIp(request, proxyProofTrusted(request));
    const treeSave = path.match(/^\/api\/visits\/([A-Za-z0-9_-]{20,64})\/tree\/save$/);
    if (treeSave) {
      if (method !== 'POST') throw new ApiError(405, 'method_not_allowed', 'POST ??? ?????.');
      const receipt = await service.saveVisitTree(subjectId, treeSave[1], jsonBody(request), request.headers['idempotency-key'], workspace);
      return { status: 200, body: receipt, headers: NO_STORE };
    }
    const save = path.match(/^\/api\/visits\/([A-Za-z0-9_-]{20,64})\/moments\/([A-Za-z0-9_-]{1,80})\/save$/);
    if (save) {
      if (method !== 'POST') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      const receipt = await service.saveVisitMoment(subjectId, save[1], save[2], jsonBody(request), request.headers['idempotency-key'], workspace);
      return { status: 200, body: receipt, headers: NO_STORE };
    }
    if (path === '/api/shares/preview') {
      if (method !== 'POST') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      return publicTreeResponse({ preview: await service.projection(subjectId, jsonBody(request), {clientIp}) });
    }
    if (path === '/api/shares') {
      if (method === 'GET') return { status: 200, body: await service.listPage(subjectId, request?.query?.get('cursor') ?? null), headers: NO_STORE };
      if (method === 'POST') return { status: 201, body: await service.create(subjectId, jsonBody(request), {clientIp}), headers: NO_STORE };
      throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
    }
    const discovery = path.match(/^\/api\/shares\/([^/]+)\/discovery$/);
    if (discovery) {
      if (method !== 'PUT' && method !== 'DELETE') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      return { status: 200, body: { share: await service.setDiscoverable(subjectId, discovery[1], method === 'PUT') }, headers: NO_STORE };
    }
    if (path === '/api/trees/visibility') {
      if (method !== 'GET') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      return { status: 200, body: await service.listTreeVisibility(subjectId), headers: NO_STORE };
    }
    // #538: 트리 공개 상태. 비공개는 누구나 무료 — 본인 트리만 바꿀 수 있다(#830).
    const visibility = path.match(/^\/api\/trees\/([^/]+)\/visibility$/);
    if (visibility) {
      if (method === 'PUT') {
        const body = jsonBody(request);
        const options = { closeLinks: body?.closeLinks, shareId: body?.shareId };
        return { status: 200, body: await service.setTreeVisibility(subjectId, visibility[1], body?.visibility, options), headers: NO_STORE };
      }
      if (method === 'GET') {
        const active = request.query?.get('active') === '1';
        return { status: 200, body: await service.getTreeVisibility(subjectId, visibility[1], { active }), headers: NO_STORE };
      }
      throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
    }
    // 둘러보기 소개 켜기·끄기(2026-11-16 대표 결정). 본인 트리만, 무료. 응답에 지금 상태를 돌려준다.
    const treeDiscover = path.match(/^\/api\/trees\/([^/]+)\/discover$/);
    if (treeDiscover) {
      if (method === 'PUT') {
        const body = jsonBody(request);
        if (body?.restoreShareId !== undefined) throw new ApiError(400, 'discover_invalid', '소개 설정 값을 확인해 주세요.');
        return { status: 200, body: await service.setTreeDiscover(subjectId, treeDiscover[1], body?.discover, body?.shareId), headers: NO_STORE };
      }
      if (method === 'GET') return { status: 200, body: await service.getTreeDiscover(subjectId, treeDiscover[1]), headers: NO_STORE };
      throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
    }
    const item = path.match(/^\/api\/shares\/([^/]+)$/);
    if (item) {
      if (method !== 'DELETE') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      const { discoverStopped, ...share } = await service.revoke(subjectId, item[1]);
      return { status: 200, body: { share, ...(discoverStopped ? { discoverStopped: true } : {}) }, headers: NO_STORE };
    }
    throw new ApiError(404, 'not_found', '요청을 찾을 수 없어요.');
  }
  return async request => {
    try { return await handle(request); }
    catch (error) {
      if (error instanceof ApiError) return { status: error.status, body: { error: { code: error.code, message: error.message, ...(error.details || {}) } }, headers: error.code === 'rate_limited' ? retryAfterHeaders(NO_STORE, error) : NO_STORE };
      logServerError(error, 'lovetree-share');
      return { status: 500, body: { error: { code: 'internal_error', message: '서버에서 처리하지 못했어요.' } }, headers: NO_STORE };
    }
  };
}
