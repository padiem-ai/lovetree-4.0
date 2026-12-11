import { createHash } from 'node:crypto';
import { boardLayoutOf, newId, MAX_MOMENTS, MAX_TREES, MAX_PATHS_STORED } from '../public/v41/domain.mjs';
import { stageKeyForMoment } from '../src/stage-key.js';
import { ApiError } from './errors.js';

const SHARE_ID = /^[A-Za-z0-9_-]{20,64}$/;
const RECORD_ID = /^[A-Za-z0-9_-]{1,80}$/;
const FIELDS = new Set(['expectedSubject', 'expectedRevision', 'treeId', 'momentIds', 'allowDuplicate', 'order']);
const hash = value => createHash('sha256').update(value).digest('hex');

export function checkVisitTreeSave(input, subjectId, key) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(field => !FIELDS.has(field)))
    throw new ApiError(400, 'invalid_request', '담을 내용을 다시 확인해 주세요.');
  if (input.expectedSubject !== subjectId)
    throw new ApiError(401, 'account_changed', '계정이 바뀌었습니다. 다시 로그인해 주세요.');
  if (!Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 0)
    throw new ApiError(400, 'invalid_revision', '저장 번호를 확인해 주세요.');
  if (input.treeId !== undefined && input.treeId !== null && !RECORD_ID.test(input.treeId))
    throw new ApiError(400, 'invalid_request', '담을 트리를 다시 골라 주세요.');
  if (input.momentIds !== undefined &&
      (!Array.isArray(input.momentIds) || !input.momentIds.length ||
       input.momentIds.some(id => typeof id !== 'string' || !RECORD_ID.test(id)) ||
       new Set(input.momentIds).size !== input.momentIds.length))
    throw new ApiError(400, 'invalid_request', '순간을 하나 이상 골라 주세요.');
  if (input.allowDuplicate !== undefined && typeof input.allowDuplicate !== 'boolean')
    throw new ApiError(400, 'invalid_request', '중복 담기 선택을 확인해 주세요.');
  if (input.order !== undefined && !['original', 'date'].includes(input.order))
    throw new ApiError(400, 'invalid_request', '담기 순서를 다시 골라 주세요.');
  if (typeof key !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(key))
    throw new ApiError(400, 'invalid_client_key', '요청 키를 확인해 주세요.');
}

const contentKey = moment => {
  const key = stageKeyForMoment(moment);
  return key ? JSON.stringify(['stage', key.videoId, key.startSeconds, key.endSeconds])
    : moment?.url ? JSON.stringify(['url', moment.url]) : '';
};
const byDate = (a, b) => String(a.date || '').localeCompare(String(b.date || '')) ||
  String(a.createdAt || '').localeCompare(String(b.createdAt || '')) ||
  String(a.id).localeCompare(String(b.id));

// Creates one ordinary tree or extends one existing tree without touching the source.
export function prepareVisitTree({ state, source, shareId, handle = '', input, clock, makeId = newId, newTreeId = null }) {
  if (!SHARE_ID.test(shareId)) throw new ApiError(404, 'share_not_found', '공개 트리를 찾을 수 없습니다.');
  const original = Array.isArray(source?.moments) ? source.moments : [];
  const requested = input.momentIds === undefined ? new Set(original.map(m => m.id)) : new Set(input.momentIds);
  if (requested.size !== original.filter(m => requested.has(m.id)).length)
    throw new ApiError(404, 'moment_not_found', '공개하지 않은 순간은 담을 수 없습니다.');
  const existing = input.treeId ? state.trees.find(t => t.id === input.treeId) : null;
  if (input.treeId && !existing) throw new ApiError(404, 'target_tree_not_found', '내 트리를 찾을 수 없습니다.');
  if (!existing && state.trees.length >= MAX_TREES)
    throw new ApiError(422, 'tree_full', '트리를 더 만들 수 없습니다.');
  const keys = new Set((existing?.moments || []).map(contentKey).filter(Boolean));
  const copied = [], skipped = [];
  for (const m of original) {
    if (!requested.has(m.id)) continue;
    const key = contentKey(m);
    if (existing && !input.allowDuplicate && key && keys.has(key)) {
      skipped.push(m.id);
      continue;
    }
    copied.push(m);
    if (key) keys.add(key);
  }
  if (!copied.length) return { state, treeId: existing?.id || null, copied: 0, skipped };
  if ((existing?.moments?.length || 0) + copied.length > MAX_MOMENTS)
    throw new ApiError(422, 'tree_full', '이 트리에 더 이상 순간을 담을 수 없습니다.');
  const idMap = new Map(copied.map(m => [m.id, makeId()]));
  const chosen = new Set(copied.map(m => m.id));
  const dateOrder = input.order === 'date';
  const ordered = dateOrder ? [...copied].sort(byDate) : copied;
  const now = String(clock);
  const root = copied.find(m => m.parentId === null) || copied[0];
  const lookup = new Map(original.map(x => [x.id, x]));
  const parentInCopy = m => {
    let candidate = m.parentId, attempts = 0;
    while (candidate && attempts++ <= original.length) {
      if (chosen.has(candidate)) return idMap.get(candidate);
      candidate = lookup.get(candidate)?.parentId || null;
    }
    return idMap.get(root.id);
  };
  const attach = existing?.moments?.find(m => m.parentId === null)?.id || null;
  const moments = ordered.map((m, index) => {
    const parentId = dateOrder
      ? index ? idMap.get(ordered[index - 1].id) : attach
      : m.id === root.id ? attach : parentInCopy(m);
    const adjacent = [
      ...(index > 0 ? [idMap.get(ordered[index - 1].id)] : []),
      ...(index + 1 < ordered.length ? [idMap.get(ordered[index + 1].id)] : [])
    ];
    return {
      ...structuredClone(m), ...boardLayoutOf(m), id: idMap.get(m.id), parentId,
      relation: parentId ? (m.relation || '') : '',
      links: dateOrder ? adjacent : (m.links || []).map(id => idMap.get(id)).filter(Boolean),
      createdAt: now, visitSource: { shareId, momentId: m.id, label: '다른 사람의 트리에서' }
    };
  });
  // Each path references the copied IDs, never the original owner's record IDs.
  const paths = dateOrder
    ? [{id:makeId(), title:'날짜순으로 펼친 길', reflection:'', momentIds:ordered.map(m=>idMap.get(m.id)), createdAt:now, updatedAt:now, public:false}]
    : (source.paths || []).map(p => ({
      ...structuredClone(p), id:makeId(), public:false,
      momentIds:(p.momentIds || []).map(id=>idMap.get(id)).filter(Boolean)
    })).filter(path=>path.momentIds.length>0);
  const fullPaths = (existing?.paths?.length || 0) + paths.length;
  if (fullPaths > MAX_PATHS_STORED) throw new ApiError(422, 'tree_full', '길을 더 담을 수 없습니다.');
  let updated;
  if (existing) {
    updated = {...existing, updatedAt:now, moments:[...existing.moments,...moments],
      ...(paths.length || existing.paths ? {paths:[...(existing.paths || []),...paths]} : {})};
  } else {
    const title = String(source.title || source.subject || '담은 트리').slice(0, 100);
    const owner = typeof handle === 'string' && /^[A-Za-z0-9_]{3,20}$/.test(handle) ? handle : '';
    const provenance = {shareId, handle:owner, title};
    updated = {
      id:newTreeId || makeId(), subject:String(source.subject || title).slice(0,60), title,
      openView:source.openView || 'book',
      coverMomentId:idMap.get(source.coverMomentId) || moments[0].id,
      coverDesign:source.coverDesign || '', ...(source.coverMode ? {coverMode:source.coverMode} : {}),
      ...(source.coverScene ? {coverScene:source.coverScene} : {}),
      inbox:false, createdAt:now, updatedAt:now, moments,
      ...(paths.length ? {paths} : {}), visitSource:provenance
    };
  }
  return {state:{...state,trees:existing
    ? state.trees.map(t=>t.id===existing.id?updated:t)
    : [...state.trees,updated]},treeId:updated.id,copied:moments.length,skipped};
}

// countSave=false면 담기는 그대로 하되 원본 트리의 담긴 횟수는 올리지 않는다(#2249 — 주인이 AI 반응을 막은 경우의 AI 고객 담기).
export async function saveProjectedTree({workspace,repo,principal,shareId,source,handle,input,key,now,sourceOwnerId,sourceTreeId,countSave=true}) {
  const clientKey='visit-tree.'+hash(key);
  const treeId=input.treeId || 'visit-'+hash(JSON.stringify([principal.productId,principal.subjectId,shareId,key])).slice(0,32);
  const operationHash=hash(JSON.stringify(['visit-tree',shareId,input]));
  const current=await workspace.read(principal);
  const claim=await repo.findClaim({productId:principal.productId,subjectId:principal.subjectId,clientKey});
  if (claim) {
    if (claim.requestHash!==operationHash)
      throw new ApiError(409,'client_key_conflict','같은 요청 키로 다른 내용을 담을 수 없습니다.');
    return {treeId,revision:claim.revision,savedAt:claim.savedAt,replayed:true};
  }
  if (current.revision!==input.expectedRevision)
    throw new ApiError(409,'revision_conflict','최신 내 기록을 다시 불러와 주세요.',{currentRevision:current.revision});
  const result=prepareVisitTree({state:current.state,source,shareId,handle,input,clock:new Date(now()).toISOString(),newTreeId:treeId});
  if (!result.copied) return {treeId:result.treeId,revision:current.revision,savedAt:current.savedAt,copied:0,skipped:result.skipped};
  const saved=await workspace.write(principal,{state:result.state,expectedRevision:current.revision,clientKey},{
    operationHash,allowVisitTreeSource:true,
    treeSaveCount:countSave?{subjectId:sourceOwnerId,treeId:sourceTreeId}:null
  });
  return {treeId:result.treeId,copied:result.copied,skipped:result.skipped,...saved};
}
