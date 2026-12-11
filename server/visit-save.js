import { createHash } from 'node:crypto';
import { addMoment, latestMomentId, MAX_MOMENTS, MOMENT_LIMIT_MESSAGE } from '../public/v41/domain.mjs';
import { stageKeyForMoment } from '../src/stage-key.js';
import { ApiError } from './errors.js';

const SAVE_FIELDS = new Set(['treeId', 'expectedSubject', 'expectedRevision', 'allowDuplicate']);
const hash = value => createHash('sha256').update(value).digest('hex');

export function checkVisitSave(input, subjectId, key) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(name => !SAVE_FIELDS.has(name)))
    throw new ApiError(400, 'invalid_request', '담을 트리 하나를 골라 주세요.');
  if (input.expectedSubject !== subjectId)
    throw new ApiError(401, 'account_changed', '로그인한 계정이 바뀌었어요. 다시 기록을 불러와 주세요.');
  if (typeof input.treeId !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(input.treeId) ||
      ('allowDuplicate' in input && typeof input.allowDuplicate !== 'boolean'))
    throw new ApiError(400, 'invalid_request', '담을 트리와 중복 선택을 확인해 주세요.');
  if (!Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 0)
    throw new ApiError(400, 'invalid_revision', '저장 번호를 확인해 주세요.');
  if (typeof key !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(key))
    throw new ApiError(400, 'invalid_client_key', '요청 키 형식을 확인해 주세요.');
}

function sameContent(moment, source, stage) {
  if (stage) {
    const other = stageKeyForMoment(moment);
    return other && stage.videoId === other.videoId && stage.startSeconds === other.startSeconds && stage.endSeconds === other.endSeconds;
  }
  return !!source.url && source.url === moment.url;
}

export async function saveProjectedMoment({ workspace, repo, principal, shareId, source, input, key, now }) {
  const { treeId, expectedRevision, allowDuplicate = false } = input;
  const { productId, subjectId } = principal;
  const clientKey = 'visit-save.' + hash(key);
  const operationHash = hash(JSON.stringify(['visit-save', shareId, source.id, treeId, expectedRevision, allowDuplicate]));
  const current = await workspace.read(principal);
  // Read the document before the receipt. If a concurrent request committed this revision,
  // the corresponding receipt is already visible too.
  const claim = await repo.findClaim({ productId, subjectId, clientKey });
  if (claim) {
    if (claim.requestHash !== operationHash)
      throw new ApiError(409, 'client_key_conflict', '같은 요청 키로 다른 내용을 보내려 해요. 새 키로 다시 시도해 주세요.');
    return { treeId, revision: claim.revision, savedAt: claim.savedAt };
  }
  if (current.revision !== expectedRevision)
    throw new ApiError(409, 'revision_conflict', '다른 곳에서 먼저 저장했어요. 최신 기록을 불러온 뒤 다시 시도해 주세요.', { currentRevision: current.revision });
  const target = current.state.trees.find(tree => tree.id === treeId);
  if (!target) throw new ApiError(404, 'target_tree_not_found', '내 기록에서 담을 트리를 찾을 수 없어요.');
  if (!allowDuplicate) {
    const stage = stageKeyForMoment(source);
    const duplicate = target.moments.find(moment =>
      (moment.visitSource?.shareId === shareId && moment.visitSource.momentId === source.id) || sameContent(moment, source, stage));
    if (duplicate) throw new ApiError(409, 'moment_already_present', '이 트리에 같은 순간이 이미 있어요.', { momentId: duplicate.id });
  }
  if (target.moments.length >= MAX_MOMENTS)
    throw new ApiError(422, 'tree_full', MOMENT_LIMIT_MESSAGE);
  const { title, date, note, emotion, url, mediaMetadata, startSeconds, endSeconds, keywords, platform, videoId } = source;
  const next = addMoment(target, { title, date, note, emotion, url, mediaMetadata: url ? mediaMetadata : undefined,
    startSeconds, endSeconds, platform, videoId }, latestMomentId(target), new Date(now()).toISOString());
  const copy = next.moments.at(-1);
  if (keywords?.length) copy.keywords = [...keywords];
  copy.visitSource = { shareId, momentId: source.id, label: '한 팬의 러브트리' };
  const state = { ...current.state, trees: current.state.trees.map(tree => tree.id === treeId ? next : tree) };
  const result = await workspace.write(principal, { state, expectedRevision, clientKey }, { operationHash });
  return { treeId, ...result };
}
