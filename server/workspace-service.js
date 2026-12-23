import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { EMPTY_STATE, MAX_TREES, normalizePrefs, validateState } from '../public/v41/domain.mjs';
import { DEFAULT_TREE_OPEN_VIEW } from '../public/v41/tree-open-view.mjs';
import { rateRequest, REQUEST_RATE_LIMITS } from './rate-limit.js';
import { ApiError } from './errors.js';
import { MAX_TRASH_PURGE, storedTrash, retainTrash, readableTrash, inferredTrash, applyTrashAction, assertTrashItemsWithinLimit } from './workspace-trash.js';
import { repairTreeValues, preserveOriginalTree, mergeStoredPatch, normalizedPrefsOf, readStoredTree, storedMomentSourcesOf, withStoredMomentSources, storedTreeSourcesOf, withStoredTreeSources, withCopiedMomentSources } from './workspace-stored.js';
import { summarizeStoredDocument, summaryPrefsOf, openPreviewOf } from './workspace-summary.js';
import { momentMoves } from './moment-extras-move.js';
import { orderJobs } from './kept-values.js';

const CLIENT_KEY = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const LEGACY_PREF_KEYS = new Set(['theme', 'titleDisplay', 'displayName', 'accentColor', 'dateStyle', 'startPlace', 'shareView', 'shareDiscover', 'treeChipOrder', 'bookDisplay', 'shelfView', 'shelfOpenMode', 'homeMoment', 'homeCards', 'boardTheme']);
const PRE_SHELF_PREF_KEYS = new Set([...LEGACY_PREF_KEYS].filter(key => key !== 'shelfOpenMode'));
const GENERIC_DOCUMENT_MESSAGE = '기록 형식을 확인해 주세요.';
// domain.js의 검증 오류 문구는 애초에 사용자에게 보여 주는 문구다. TypeError·RangeError처럼
// 구현에서 발생한 문장은 응답에 그대로 실어 보내지 않는다.
function documentMessage(error) {
  if (error instanceof TypeError || error instanceof RangeError) return GENERIC_DOCUMENT_MESSAGE;
  const message = error?.message;
  return typeof message === 'string' && message.length <= 200 && !/[\u0000-\u001f]/.test(message) ? message : GENERIC_DOCUMENT_MESSAGE;
}

export function requestHashOf(validatedState, expectedRevision, prefDefaults = normalizePrefs()) {
  // 기존 필드는 해시를 바꾸지 않되, 배포 뒤 추가된 설정의 기본값은 옛 요청과 같게 취급한다.
  const prefs = { ...validatedState.prefs };
  for (const key of Object.keys(prefs)) {
    if (!LEGACY_PREF_KEYS.has(key) && Object.hasOwn(prefDefaults, key) && isDeepStrictEqual(prefs[key], prefDefaults[key])) delete prefs[key];
  }
  const trees = validatedState.trees.map(tree => {
    if (tree.openView !== DEFAULT_TREE_OPEN_VIEW) return tree;
    const { openView, ...previousFields } = tree;
    return previousFields;
  });
  const document = JSON.stringify({ ...validatedState, prefs, trees });
  return createHash('sha256').update(`${document}\n${expectedRevision}`, 'utf8').digest('hex');
}

// #986: 규칙이 바뀐 예전 문서에는 도메인 규칙을 어긴 트리가 섞여 있을 수 있다. 문서 전체를
// 검사하면 트리 하나가 읽기(500)와 다시 저장(400)을 모두 막아 그 계정은 영영 저장하지 못한다.
// 그래서 저장된 문서는 트리 하나씩 검사한다 — 고칠 수 있는 값(시각·이름·표지)은 기본값으로
// 고쳐 읽고, 그래도 읽지 못하는 트리는 원본 그대로 격리한다. 격리 본문은 응답으로 보내지 않고
// 개수만 알리며, 저장할 때도 서버에 남은 원본을 손대지 않고 다시 붙여 보관한다(유실 0).
// 돌려주는 값: { state — 읽을 수 있는 트리만 담은 검증된 상태, quarantined — 뺀 트리의 원본 배열 }.
// 문서 뼈대 자체(version·trees)가 어긋나면 트리별 복구가 불가하므로 null을 돌려준다.
// 공유·커뮤니티처럼 저장된 문서를 읽는 다른 서비스도 같은 판정을 쓴다(#986).
export function readStoredDocument(doc, now = new Date().toISOString()) {
  if (!doc || doc.version !== 1 || !Array.isArray(doc.trees)) return null;
  const accepted = [], quarantined = [], originals = new Map();
  for (const raw of doc.trees) {
    let single;
    try {
      single = validateState({ version: 1, trees: [repairTreeValues(raw, now)], prefs: doc.prefs }).trees[0];
    }
    catch { quarantined.push(raw); continue; }
    // 같은 id 트리가 이미 읽혔으면 나중 것을 뺀다 — 저장 때 "새 것이 이긴다"는 규칙과 같은 셈이다.
    if (accepted.some(tree => tree.id === single.id) || accepted.length >= MAX_TREES) { quarantined.push(raw); continue; }
    accepted.push(single);
    originals.set(single.id, raw);
  }
  // #1871: 문서 전체를 한 번 더 검증하지 않는다. 트리마다 검증을 통과했고 같은 id·트리 상한은 위에서 걸렀으므로
  // 다시 검증해도 트리는 그대로이고, 남는 일은 문서 단위 정리 둘뿐이다 — inbox는 앞선 트리 하나만 참(validateState와 같은 규칙),
  // 설정은 normalizePrefs. 예전(전체 다시 검증)과 결과가 글자까지 같은지는 tests/workspace-delta.test.mjs가 고정한다.
  let inboxSeen = false;
  const trees = accepted.map(tree => {
    if (!tree.inbox) return tree;
    if (inboxSeen) return { ...tree, inbox: false };
    inboxSeen = true;
    return tree;
  });
  return { state: { version: 1, trees, prefs: normalizePrefs(doc.prefs) }, quarantined, originals };
}

// 저장 본문·삭제 뒤 문서에 서버가 보관 중인 격리 트리 원본을 다시 붙인다. 읽을 수 없어 빠진 트리와 같은 id의
// 새 트리를 사용자가 만들어 보내면 새 것이 이긴다(원본은 붙이지 않는다). 같은 id가 두 번 저장된 문서에서
// 읽히는 트리의 그림자가 된 뒤쪽 사본은 사용자가 바꾼 것이 아니므로 지우지 않고 그대로 보관한다.
// accepted: 이번에 읽힌 트리 id 모음(readStoredDocument의 originals).
function withQuarantinedTrees(doc, quarantined, accepted = new Map()) {
  if (!quarantined.length) return doc;
  const ids = new Set(doc.trees.map(tree => tree.id));
  const keep = quarantined.filter(raw => !(raw && typeof raw.id === 'string' && ids.has(raw.id) && !accepted.has(raw.id)));
  return keep.length ? { ...doc, trees: [...doc.trees, ...keep] } : doc;
}

// When a visible tree is removed, a previously hidden same-ID shadow must not become visible.
function preserveDetachedQuarantine(doc, previous, scan, removedIds) {
  const hidden = Array.isArray(previous?.quarantinedTrees) ? previous.quarantinedTrees : [];
  const detached = (scan?.quarantined ?? []).filter(raw => removedIds.has(raw?.id) && scan.originals.has(raw.id));
  if (detached.length) {
    const detachedSet = new Set(detached);
    doc.trees = doc.trees.filter(raw => !detachedSet.has(raw));
  }
  if (hidden.length || detached.length) doc.quarantinedTrees = [...hidden, ...detached];
}

function parseWriteInput(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new ApiError(400, 'invalid_request', '요청 형식을 알 수 없어요.');
  if (Object.hasOwn(payload, 'trashAction')) throw new ApiError(400, 'invalid_request', '휴지통 작업은 PATCH로 보내 주세요.');
  const { state, expectedRevision, clientKey } = payload;
  if (!state || typeof state !== 'object') throw new ApiError(400, 'invalid_document', '문서 형식을 알 수 없어요.');
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) throw new ApiError(400, 'invalid_revision', '저장 번호를 바로 확인해 주세요.');
  if (typeof clientKey !== 'string' || !CLIENT_KEY.test(clientKey)) throw new ApiError(400, 'invalid_client_key', '요청 키 형식을 확인해 주세요.');
  let validated;
  // Client trash is never written. Its presence only requests authoritative state in the response.
  const { trash: _trash, ...domainState } = state;
  try { validated = validateState(domainState); } catch (error) { throw new ApiError(400, 'invalid_document', documentMessage(error)); }
  const hasTrash = Object.hasOwn(state, 'trash');
  delete validated.trash;
  return { validated, expectedRevision, clientKey, hasTrash };
}

const TREE_ID = /^[A-Za-z0-9_-]{1,80}$/;
const PATCH_FIELDS = new Set(['expectedRevision', 'clientKey', 'trees', 'treeOrder', 'prefs', 'trash', 'trashAction']);
const PATCH_TREE_FIELDS = new Set(['upsert', 'remove']);
function patchTreeId(value) {
  return typeof value === 'string' && TREE_ID.test(value) ? value : null;
}
// 완전히 삭제할 번호 여럿: { kind: 'purge', ids: [...] }. 하나짜리 모양({ kind, id })과 섞어 보내지 않는다.
function purgeIds({ kind, id, ids }) {
  return kind === 'purge' && id === undefined && Array.isArray(ids) && ids.length > 0 && ids.length <= MAX_TRASH_PURGE &&
    ids.every(value => patchTreeId(value) !== null) && new Set(ids).size === ids.length;
}
// PATCH 보유 저장(#1815 1차): 전체 문서가 아니라 바뀐 트리만 보낸다.
// trees.upsert는 트리 전체(검증됨) 목록, trees.remove는 지울 트리 id 목록이다.
// treeOrder가 있으면 결과 트리 전체의 순서(중복 없이 결과 id와 정확히 같다), prefs는 전체 설정값이다.
// 어느 쪽도 바꾸지 않는 빈 요청은 받지 않는다. 모르는 필드는 형식이 아니라고 거절한다.
function parsePatchInput(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new ApiError(400, 'invalid_request', '요청 형식을 알 수 없어요.');
  if (Object.keys(payload).some(name => !PATCH_FIELDS.has(name))) throw new ApiError(400, 'invalid_request', '요청 형식을 알 수 없어요.');
  const { expectedRevision, clientKey, trees, treeOrder, prefs } = payload;
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) throw new ApiError(400, 'invalid_revision', '저장 번호를 바로 확인해 주세요.');
  if (typeof clientKey !== 'string' || !CLIENT_KEY.test(clientKey)) throw new ApiError(400, 'invalid_client_key', '요청 키 형식을 확인해 주세요.');
  if (Object.hasOwn(payload, 'trashAction')) {
    const { trashAction } = payload;
    if (Object.keys(payload).some(key => !['expectedRevision', 'clientKey', 'trashAction'].includes(key)) ||
      !trashAction || typeof trashAction !== 'object' || Array.isArray(trashAction) ||
      Object.keys(trashAction).some(key => !['kind', 'id', 'ids'].includes(key)) ||
      !['restore', 'purge'].includes(trashAction.kind) || !(Object.hasOwn(trashAction, 'ids') ? purgeIds(trashAction) : patchTreeId(trashAction.id))) {
      throw new ApiError(400, 'invalid_request', '휴지통 작업을 확인해 주세요.');
    }
    if (trashAction.ids) return { trashAction: { kind: 'purge', ids: [...trashAction.ids] }, expectedRevision, clientKey };
    return { trashAction: { kind: trashAction.kind, id: trashAction.id }, expectedRevision, clientKey };
  }
  if (!trees || typeof trees !== 'object' || Array.isArray(trees)) throw new ApiError(400, 'invalid_request', '바꾼 트리를 확인해 주세요.');
  if (Object.keys(trees).some(name => !PATCH_TREE_FIELDS.has(name))) throw new ApiError(400, 'invalid_request', '요청 형식을 알 수 없어요.');
  const upsertRaw = trees.upsert ?? [];
  const removeRaw = trees.remove ?? [];
  if (!Array.isArray(upsertRaw) || !Array.isArray(removeRaw)) throw new ApiError(400, 'invalid_request', '바꾼 트리를 확인해 주세요.');
  const upsertIds = new Set();
  const upsert = upsertRaw.map(tree => {
    if (!tree || typeof tree !== 'object' || Array.isArray(tree) || patchTreeId(tree.id) === null || upsertIds.has(tree.id)) {
      throw new ApiError(400, 'invalid_request', '바꾼 트리를 확인해 주세요.');
    }
    upsertIds.add(tree.id);
    try { return validateState({ version: 1, trees: [tree], prefs: {} }).trees[0]; }
    catch (error) { throw new ApiError(400, 'invalid_document', documentMessage(error)); }
  });
  const remove = [];
  const removeIds = new Set();
  for (const value of removeRaw) {
    const id = patchTreeId(value);
    if (id === null || removeIds.has(id) || upsertIds.has(id)) throw new ApiError(400, 'invalid_request', '지울 트리를 확인해 주세요.');
    removeIds.add(id);
    remove.push(id);
  }
  let order = null;
  if (treeOrder !== undefined) {
    if (!Array.isArray(treeOrder)) throw new ApiError(400, 'invalid_request', '트리 순서를 확인해 주세요.');
    const seen = new Set();
    for (const value of treeOrder) {
      const id = patchTreeId(value);
      if (id === null || seen.has(id)) throw new ApiError(400, 'invalid_request', '트리 순서를 확인해 주세요.');
      seen.add(id);
    }
    order = [...treeOrder];
  }
  let patchPrefs = null;
  if (prefs !== undefined) {
    if (!prefs || typeof prefs !== 'object' || Array.isArray(prefs)) throw new ApiError(400, 'invalid_request', '설정 형식을 확인해 주세요.');
    try { patchPrefs = validateState({ version: 1, trees: [], prefs }).prefs; }
    catch (error) { throw new ApiError(400, 'invalid_document', documentMessage(error)); }
  }
  const hasTrash = Object.hasOwn(payload, 'trash');
  if (!upsert.length && !remove.length && order === null && patchPrefs === null && !hasTrash) {
    throw new ApiError(400, 'invalid_request', '바꾼 내용을 보내 주세요.');
  }
  return { upsert, remove, removeIds, treeOrder: order, prefs: patchPrefs, hasTrash, expectedRevision, clientKey };
}
// 보유 요청 멱등 해시는 병합 뒤 문서가 아니라 바뀐 내용 자체로 만든다.
// 바꾸기 취소·되묻기(remove)는 한 번 적용된 뒤 다시 병합하면 대상이 사라져 404가 된다.
// 해시는 검증된 트리·지울 id·순서·설정과 기대 개정을 묶는다 — PUT 해시에는 쓰지 않는다.
function patchRequestHash({ upsert, remove, treeOrder, prefs, trashAction }, expectedRevision) {
  const document = JSON.stringify(trashAction ? { trashAction } : { upsert, remove, treeOrder, prefs });
  return createHash('sha256').update(`${document}\n${expectedRevision}`, 'utf8').digest('hex');
}

// B-12(#1068): 저장 뒤 동기화가 바뀐 트리만 다시 쓰도록 이전 상태와 새 상태를 트리별로 비교한다.
// 이전에 읽지 못했던(격리) 트리가 이번에 살아나면 새 트리로 센다 — 비교는 같은 검증을 통과한 상태끼리다.
function changedTreeIdsOf(previous, next) {
  const before = new Map((previous?.trees ?? []).map(tree => [tree.id, tree]));
  const changed = [];
  for (const tree of next.trees) {
    if (!before.has(tree.id) || !isDeepStrictEqual(before.get(tree.id), tree)) changed.push(tree.id);
  }
  return changed;
}

// 문서 전체를 읽어 검증하는 합치기(기존 방식). 트리 순서를 바꾸거나 부분 병합이 전체 확인을 요구할 때 쓴다.
function mergeWithFullValidation({ stored, upsert, remove, removeIds, treeOrder, prefs }) {
  const scan = stored ? readStoredDocument(stored.doc) : null;
  const baseState = scan?.state ?? EMPTY_STATE();
  // 지울 트리는 자기 문서에만 있다. 없는 id(남의 트리 포함)는 404로 거절한다 — 실재 여부를 알리지 않는다.
  const baseIds = new Set(baseState.trees.map(tree => tree.id));
  for (const id of remove) {
    if (!baseIds.has(id)) throw new ApiError(404, 'tree_not_found', '트리를 찾을 수 없어요.');
  }
  // 현재 순서·자리 유지: 기존 자리의 트리는 그 자리에, 새 트리는 뒤에 붙인다. 순서가 오면 그 순서로 둔다.
  const remaining = baseState.trees.filter(tree => !removeIds.has(tree.id));
  const remainingIds = new Set(remaining.map(tree => tree.id));
  const upsertById = new Map(upsert.map(tree => [tree.id, tree]));
  const mergedTrees = remaining.map(tree => upsertById.get(tree.id) ?? tree);
  for (const tree of upsert) {
    if (!remainingIds.has(tree.id)) mergedTrees.push(tree);
  }
  let orderedTrees = mergedTrees;
  if (treeOrder !== null) {
    const resultingIds = new Set(mergedTrees.map(tree => tree.id));
    if (treeOrder.length !== resultingIds.size || treeOrder.some(id => !resultingIds.has(id))) {
      throw new ApiError(400, 'invalid_request', '트리 순서를 확인해 주세요.');
    }
    const byId = new Map(mergedTrees.map(tree => [tree.id, tree]));
    orderedTrees = treeOrder.map(id => byId.get(id));
  }
  const mergedRaw = { version: 1, trees: orderedTrees, prefs: prefs ?? baseState.prefs };
  let validated;
  try { validated = validateState(mergedRaw); } catch (error) { throw new ApiError(400, 'invalid_document', documentMessage(error)); }
  const changedTreeIds = changedTreeIdsOf(scan?.state, validated);
  const changed = new Set(changedTreeIds);
  // PUT과 같은 보관: 바꾸지 않은 트리의 다른 원본 필드는 유지하고 미디어 정보는 검증된 허용 키만 쓴다.
  const trees = validated.trees.map(tree => {
    if (changed.has(tree.id)) return tree;
    const original = scan?.originals.get(tree.id);
    return original ? preserveOriginalTree(original, tree) : tree;
  });
  return { doc: withQuarantinedTrees({ ...validated, trees }, scan?.quarantined ?? [], scan?.originals), changedTreeIds, validated };
}

export function createWorkspaceService({ repo, productId, onCommit = null, onAccess = null, rateLimiter = null, onMomentsAdded = null, onTrashGone = null, now = Date.now, makeTrashId, treeExtras = null }) {
  // 옮기거나 삭제하거나 되돌린 순간이 있을 때만 5 값 저장소를 건드리게 한다. 없는 저장은 번호 대조만 하고 끝난다.
  function extrasAlongside(subjectId, beforeDoc, afterDoc) {
    if (!treeExtras) return null;
    const moves = typeof treeExtras.moveMomentValues === 'function' ? momentMoves(beforeDoc?.trees, afterDoc.trees) : [];
    const jobs = beforeDoc && typeof treeExtras.keepOrders === 'function' ? orderJobs(beforeDoc, afterDoc) : [];
    if (!moves.length && !jobs.length) return null;
    const liveTreeIds = [];
    for (const tree of afterDoc.trees || []) if (tree && typeof tree.id === 'string') liveTreeIds.push(tree.id);
    // 메모리 저장소는 같은 차례에 끝나야 하므로 기다림이 있을 때만 잇는다.
    const keep = client => jobs.length ? treeExtras.keepOrders({ productId, subjectId, jobs }, client) : undefined;
    return (client) => {
      if (!moves.length) return keep(client);
      const moved = treeExtras.moveMomentValues({ productId, subjectId, moves, liveTreeIds }, client);
      return typeof moved?.then === 'function' ? moved.then(() => keep(client)) : keep(client);
    };
  }
  // 최근 삭제에서 빠진 것(완전히 삭제 · 기한 지남 · 되돌림)이 있으면, 함께 지키던 값을 정리하게 알린다.
  function trashGone(subjectId, before, after) {
    if (!onTrashGone) return;
    const left = new Set(after);
    if (before.every(entry => left.has(entry))) return;
    try { onTrashGone({ subjectId }); }
    catch { console.error('[lovetree-workspace] 최근 삭제에서 빠진 것의 정리를 시작하지 못함'); }
  }
  // #538·#1813: 저장이 성공한 뒤 같은 훅에서 공유 행의 순간 수(moment_count)를 동기화한다. 자동 공유 행은 만들지 않는다.
  // B-12(#1068): 훅에 이번 저장에서 바뀐 트리 목록(changedTreeIds)도 넘긴다 — 동기화 질의 수를
  // 바뀐 트리 수에 비례하게 줄이는 데 쓴다.
  // #1163(2단계): 훅은 응답 전에 숨김(회수·소개 정리·색인 재조정)만 기다리고, 보임 동기화는
  // 응답 뒤로 미룬다(실패하면 표식) — 저장 응답은 보임 동기화를 기다리지 않는다.
  // #2407 2단계: 새로 담긴 순간 수(저장 전후 id 대조). 실패해도 저장을 막지 않는다.
  function countMomentsAdded(beforeTrees, afterTrees) {
    if (!onMomentsAdded) return;
    try {
      const before = new Set();
      for (const tree of beforeTrees || []) for (const moment of tree?.moments || []) if (moment?.id) before.add(moment.id);
      let added = 0;
      for (const tree of afterTrees || []) for (const moment of tree?.moments || []) if (moment?.id && !before.has(moment.id)) added++;
      if (added > 0) onMomentsAdded(added);
    } catch { /* 세기 실패는 무시한다 */ }
  }

  async function afterCommit(subjectId, doc, changedTreeIds, removedTreeIds = []) {
    if (!onCommit) return;
    try { await onCommit({ subjectId, doc, changedTreeIds, removedTreeIds }); }
    catch { console.error('[lovetree-workspace] 저장 뒤 공유 동기화 실패'); }
  }
  // 전체 읽기 본문. 읽기(read)와 첫 열기 읽기(readOpen)가 같은 본문을 쓴다.
  function fullBodyOf(principal, stored) {
    // subject는 검증된 주체 식별자만 되돌린다. 이 기기에 남은 미전송 기록이
    // 어느 계정의 것인지 다음 로그인에 가려 읽기 위한 최소 정보다.
    if (!stored) return { revision: 0, savedAt: null, state: EMPTY_STATE(), subject: principal.subjectId, themeMissing: true };
    const scan = readStoredDocument(stored.doc);
    if (!scan) throw new ApiError(500, 'stored_document_invalid', '보관된 기록을 읽을 수 없어요.');
    const body = { revision: stored.revision, savedAt: stored.savedAt, state: { ...scan.state, ...(Object.hasOwn(stored.doc, 'trash') ? { trash: readableTrash(storedTrash(stored.doc), now()) } : {}) }, subject: principal.subjectId, ...(!Object.hasOwn(stored.doc.prefs || {}, 'theme') ? { themeMissing: true } : {}) };
    // 빠진(격리된) 트리는 개수만 알린다 — 원본 내용은 응답에 보내지 않는다.
    const quarantinedCount = scan.quarantined.length + (stored.doc.quarantinedTrees?.length ?? 0);
    if (quarantinedCount) body.quarantined = quarantinedCount;
    return body;
  }
  function writeResult(outcome, doc) {
    const result = { revision: outcome.revision, savedAt: outcome.savedAt };
    const marker = doc?.trashResult;
    if (marker?.revision !== outcome.revision) return result;
    const { state, quarantined } = fullBodyOf({ subjectId: null }, { ...result, doc });
    return { ...result, state, ...(quarantined ? { quarantined } : {}),
      ...(marker.restoreNotice ? { restoreNotice: marker.restoreNotice } : {}) };
  }

  async function replayResult(principal, outcome, trashAction = null) {
    const stored = await repo.load({ productId: principal.productId, subjectId: principal.subjectId });
    if (trashAction && stored?.revision > outcome.revision) {
      // The command has already committed. Pair the current state with its own revision, never with the old claim's revision.
      const { revision, savedAt, state, quarantined } = fullBodyOf(principal, stored);
      return { revision, savedAt, state, ...(quarantined ? { quarantined } : {}) };
    }
    return writeResult(outcome, stored?.revision === outcome.revision ? stored.doc : null);
  }

  function attachTrash(doc, previous, entries, expectedRevision, { returnState = false, restoreNotice, at } = {}) {
    const previousTrash = storedTrash(previous);
    const nextTrash = retainTrash(entries, at);
    if (nextTrash.length || Object.hasOwn(previous ?? {}, 'trash') || returnState) doc.trash = nextTrash;
    if (returnState || nextTrash.length !== previousTrash.length || nextTrash.some((entry, i) => entry !== previousTrash[i])) {
      doc.trashResult = { revision: expectedRevision + 1, ...(restoreNotice ? { restoreNotice } : {}) };
    }
  }

  async function loadForRead({ productId, subjectId }) {
    const stored = await repo.load({ productId, subjectId });
    if (!stored?.doc || !Object.hasOwn(stored.doc, 'trash') || !repo.pruneTrash) return stored;
    const previous = storedTrash(stored.doc);
    const kept = retainTrash(previous, now());
    if (previous === kept) return stored;
    const keep = new Set(kept);
    const keptIndices = previous.flatMap((entry, index) => keep.has(entry) ? [index] : []);
    await repo.pruneTrash({ productId, subjectId, revision: stored.revision, previous, keptIndices });
    trashGone(subjectId, previous, kept);
    return { ...stored, doc: { ...stored.doc, trash: kept } };
  }

  return {
    async read(principal) {
      // #1163: 조회 요청이 들어오면 실패 표식이 있는 보임 동기화를 응답 뒤에 다시 시도한다 — 응답을 기다리지 않는다.
      if (onAccess) { try { onAccess({ subjectId: principal.subjectId }); } catch {} }
      const stored = await loadForRead(principal);
      return fullBodyOf(principal, stored);
    },

    // #1871: 첫 열기 읽기. 고른 트리 밖의 순간이 많은 계정은 트리 요약과 고른 트리 하나로 먼저 답한다 —
    // { revision, savedAt, subject, summary: true, open: true, prefs, trees: [요약], tree, skipped?, themeMissing? }
    // 화면은 이것으로 먼저 그리고 전체 문서(read)를 이어서 받는다. 그 밖의 계정은 전체 읽기와 같은 본문으로 답한다.
    async readOpen(principal, treeId = null) {
      if (onAccess) { try { onAccess({ subjectId: principal.subjectId }); } catch {} }
      const stored = await loadForRead(principal);
      const preview = stored ? openPreviewOf(stored.doc, treeId) : null;
      if (!preview) return fullBodyOf(principal, stored);
      return {
        revision: stored.revision, savedAt: stored.savedAt, subject: principal.subjectId, summary: true, open: true,
        prefs: summaryPrefsOf(stored.doc), trees: preview.trees, tree: preview.tree,
        ...(preview.skipped ? { skipped: preview.skipped } : {}),
        ...(!Object.hasOwn(stored.doc.prefs || {}, 'theme') ? { themeMissing: true } : {})
      };
    },

    // #1871: 트리 요약만 읽는다 — 순간 전체를 검증하지 않아 큰 계정도 첫 열기가 빠르다.
    // 응답: { revision, savedAt, subject, summary: true, prefs, trees: [요약], skipped?, themeMissing? }
    async readSummary(principal) {
      if (onAccess) { try { onAccess({ subjectId: principal.subjectId }); } catch {} }
      const stored = await loadForRead(principal);
      if (!stored) return { revision: 0, savedAt: null, subject: principal.subjectId, summary: true, prefs: summaryPrefsOf(null), trees: [], themeMissing: true };
      const found = summarizeStoredDocument(stored.doc);
      if (!found) throw new ApiError(500, 'stored_document_invalid', '보관된 기록을 읽을 수 없어요.');
      return {
        revision: stored.revision, savedAt: stored.savedAt, subject: principal.subjectId, summary: true,
        prefs: summaryPrefsOf(stored.doc), trees: found.trees,
        ...(found.skipped ? { skipped: found.skipped } : {}),
        ...(!Object.hasOwn(stored.doc.prefs || {}, 'theme') ? { themeMissing: true } : {})
      };
    },

    // #1871: 트리 하나(순간 전체)만 읽는다. 응답: { revision, savedAt, subject, tree }
    async readTree(principal, treeId) {
      if (onAccess) { try { onAccess({ subjectId: principal.subjectId }); } catch {} }
      const stored = await repo.load({ productId: principal.productId, subjectId: principal.subjectId });
      if (!stored) throw new ApiError(404, 'tree_not_found', '트리를 찾을 수 없어요.');
      const found = readStoredTree(stored.doc, treeId);
      if (found.status === 'invalid') throw new ApiError(500, 'stored_document_invalid', '보관된 기록을 읽을 수 없어요.');
      if (found.status === 'missing') throw new ApiError(404, 'tree_not_found', '트리를 찾을 수 없어요.');
      if (found.status === 'unreadable') throw new ApiError(422, 'tree_unreadable', '이 트리의 기록을 읽을 수 없어요.');
      return { revision: stored.revision, savedAt: stored.savedAt, subject: principal.subjectId, tree: found.tree };
    },

    async write(principal, payload, { clientIp = null, operationHash = null, allowVisitTreeSource = false, treeSaveCount = null } = {}) {
      await rateRequest(rateLimiter, {
        productId, scope: 'workspace-put', subjectId: principal.subjectId, clientIp,
        ...REQUEST_RATE_LIMITS.workspace
      });
      const { validated, expectedRevision, clientKey, hasTrash } = parseWriteInput(payload);
      // 저장 본문은 지금처럼 전체 검사한다(어긋난 트리는 들어올 수 없다). 대신 저장할 때 서버에
      // 이미 보관된 격리 트리 원본을 손대지 않고 다시 붙여 보관한다 — 사용자가 저장해도 어긋난
      // 트리가 저장 한 번에 사라지지 않는다. 요청 해시는 본문(검증된 상태) 기준으로 두므로
      // 같은 내용의 되묻기는 격리 원본을 다시 붙이기 전과 똑같이 한 번으로 묶인다.
      const stored = await repo.load({ productId: principal.productId, subjectId: principal.subjectId });
      const scan = stored ? readStoredDocument(stored.doc) : null;
      // Import metadata is verified at creation and kept stable across ordinary edits.
      const storedSources = new Map((scan?.state?.trees || []).filter(t => t.visitSource).map(t => [t.id, t.visitSource]));
      const storedMomentSources = storedMomentSourcesOf(scan?.state?.trees);
      const stamped = {...validated, trees:withCopiedMomentSources(withStoredMomentSources(validated.trees.map(t => {
        if (storedSources.has(t.id)) return {...t, visitSource:storedSources.get(t.id)};
        if (allowVisitTreeSource || !t.visitSource) return t;
        const {visitSource: _unverified, ...plain} = t;
        return plain;
      }), storedMomentSources), storedMomentSources)};
      const changedTreeIds = changedTreeIdsOf(scan?.state, stamped);
      const changed = new Set(changedTreeIds);
      // 변경하지 않은 트리의 다른 원본 필드는 유지하되, 미디어 정보는 검증된 허용 키만 다시 저장한다.
      const trees = stamped.trees.map(tree => {
        if (changed.has(tree.id)) return tree;
        const original = scan?.originals.get(tree.id);
        return original ? preserveOriginalTree(original, tree) : tree;
      });
      const doc = withQuarantinedTrees({ ...validated, trees }, scan?.quarantined ?? [], scan?.originals);
      const incomingIds = new Set(trees.map(tree => tree.id));
      const removedIds = new Set((scan?.state.trees ?? []).filter(tree => !incomingIds.has(tree.id)).map(tree => tree.id));
      preserveDetachedQuarantine(doc, stored?.doc, scan, removedIds);
      if ((stored?.revision ?? 0) === expectedRevision) {
        const at = now();
        const freshTrash = inferredTrash(scan?.state, stamped, at, makeTrashId);
        assertTrashItemsWithinLimit(freshTrash);
        attachTrash(doc, stored?.doc, [...storedTrash(stored?.doc), ...freshTrash], expectedRevision,
          { returnState: hasTrash, at });
      }
      const write = {
        productId: principal.productId,
        subjectId: principal.subjectId,
        doc, expectedRevision, clientKey
      };
      const alongside = extrasAlongside(principal.subjectId, stored?.doc, doc);
      const commitBody = (requestHash, count = null) => ({
        ...write, requestHash,
        ...(count ? { treeSaveCount: count } : {}),
        ...(alongside ? { alongside } : {})
      });
      const currentHash = operationHash ?? requestHashOf(validated, expectedRevision);
      let outcome = await repo.commit(commitBody(currentHash, treeSaveCount));
      if (!operationHash && outcome.status === 'keyConflict') {
        // 옛 서버는 알 수 없는 prefs를 버린 뒤 해시를 기록했다. 그 시절의
        // 알려진 키만 남겨 과거 해시를 비교한다. 새 저장은 항상 전체 설정을 포함한다.
        for (const keys of [LEGACY_PREF_KEYS, PRE_SHELF_PREF_KEYS]) {
          // 이전 버전에 없던 설정도 기본값일 때만 옛 해시로 접는다.
          // 사용자가 새 값으로 바꾼 요청을 예전 것과 같다고 승인하지 않는다.
          if (keys === PRE_SHELF_PREF_KEYS &&
              validated.prefs.shelfOpenMode !== normalizePrefs().shelfOpenMode) continue;
          const prefs = Object.fromEntries(Object.entries(validated.prefs)
            .filter(([key]) => keys.has(key)));
          const legacyHash = requestHashOf({ ...validated, prefs }, expectedRevision);
          if (legacyHash === currentHash) continue;
          outcome = await repo.commit(commitBody(legacyHash));
          if (outcome.status !== 'keyConflict') break;
        }
      }
      if (outcome.status === 'revisionConflict') {
        throw new ApiError(409, 'revision_conflict', '다른 곳에서 먼저 저장했어요. 최신 기록을 불러온 뒤 다시 시도해 주세요.', { currentRevision: outcome.currentRevision });
      }
      if (outcome.status === 'keyConflict') {
        throw new ApiError(409, 'client_key_conflict', '같은 요청 키로 다른 내용을 보내려 해요. 새 키로 다시 시도해 주세요.');
      }
      if (outcome.status === 'saved') trashGone(principal.subjectId, storedTrash(stored?.doc), storedTrash(doc));
      if (!operationHash || outcome.status === 'saved') await afterCommit(principal.subjectId, validated, changedTreeIds, [...removedIds]);
      if (outcome.status === 'saved') countMomentsAdded(stored?.doc?.trees, validated?.trees);
      return outcome.status === 'saved' ? writeResult(outcome, doc) : replayResult(principal, outcome);
    },

    async patch(principal, payload, { clientIp = null, operationHash: callerHash = null } = {}) {
      await rateRequest(rateLimiter, {
        productId, scope: 'workspace-patch', subjectId: principal.subjectId, clientIp,
        ...REQUEST_RATE_LIMITS.workspace
      });
      const input = parsePatchInput(payload);
      const { upsert, remove, removeIds, treeOrder, prefs, trashAction, hasTrash, expectedRevision, clientKey } = input;
      const removedTreeIds = trashAction ? [] : [...removeIds];
      const currentHash = callerHash ?? patchRequestHash(input, expectedRevision);
      // Look up completed claims before touching a target that a previous attempt may already have removed.
      const findReplay = async () => {
        const claim = await repo.findClaim?.({ productId: principal.productId, subjectId: principal.subjectId, clientKey });
        if (!claim) return null;
        if (claim.requestHash !== currentHash) {
          throw new ApiError(409, 'client_key_conflict', '같은 요청 키로 다른 내용을 보내려 해요. 새 키로 다시 시도해 주세요.');
        }
        return replayResult(principal, claim, trashAction);
      };
      const replay = await findReplay();
      if (replay) return replay;
      const stored = await repo.load({ productId: principal.productId, subjectId: principal.subjectId });
      const currentRevision = stored ? stored.revision : 0;
      // Another attempt using the same key may have committed between the claim lookup and load.
      if (currentRevision !== expectedRevision) {
        const claimedMeanwhile = await findReplay();
        if (claimedMeanwhile) return claimedMeanwhile;
        throw new ApiError(409, 'revision_conflict', '다른 곳에서 먼저 저장했어요. 최신 기록을 불러온 뒤 다시 시도해 주세요.', { currentRevision });
      }
      const at = now();
      const previousTrash = storedTrash(stored?.doc);
      let doc, changedTreeIds, hookDoc;
      if (trashAction) {
        const scan = stored ? readStoredDocument(stored.doc) : null;
        const base = scan?.state ?? EMPTY_STATE();
        const occupied = new Set((scan?.quarantined ?? []).map(tree => tree?.id));
        const restored = applyTrashAction({ trees: base.trees, occupied, trash: retainTrash(previousTrash, at), action: trashAction, now: at });
        if (trashAction.kind === 'purge') {
          doc = { version: 1, trees: stored.doc.trees, prefs: stored.doc.prefs };
        } else {
          try { hookDoc = validateState({ ...base, trash: undefined, trees: restored.trees }); }
          catch (error) { throw new ApiError(409, 'trash_restore_conflict', documentMessage(error)); }
          changedTreeIds = changedTreeIdsOf(base, hookDoc);
          const changed = new Set(changedTreeIds);
          const trees = hookDoc.trees.map(tree => {
            const original = scan?.originals.get(tree.id);
            return !changed.has(tree.id) && original ? preserveOriginalTree(original, tree) : tree;
          });
          doc = withQuarantinedTrees({ ...hookDoc, trees }, scan?.quarantined ?? [], scan?.originals);
        }
        preserveDetachedQuarantine(doc, stored?.doc, null, new Set());
        attachTrash(doc, stored?.doc, restored.trash, expectedRevision, { returnState: true, restoreNotice: restored.restoreNotice, at });
      } else {
        // #2159: 담아 온 순간·트리의 출처는 PATCH 저장에서도 요청에 빠지거나 다르게 와도 저장된 값을 다시 붙이고,
        // 출처를 보내지 않은 복사본에는 원본(copiedFrom)의 출처를 찾아 붙인다.
        const storedMomentSources = storedMomentSourcesOf(stored?.doc?.trees);
        const upsertWithSources = withStoredTreeSources(
          withCopiedMomentSources(withStoredMomentSources(upsert, storedMomentSources), storedMomentSources),
          storedTreeSourcesOf(stored?.doc?.trees));
        // #1871: 바뀐 트리만 검증해 보관 원본에 합친다. 순서가 오거나(treeOrder) 트리 수 상한·inbox 중복처럼
        // 문서 전체를 봐야 하는 경우만 아래 전체 검증 경로로 처리한다.
        const upsertById = new Map(upsert.map(tree => [tree.id, new Set(tree.moments.map(m => m.id))]));
        const upsertPathIds = new Map(upsert.map(tree => [tree.id, new Set((tree.paths ?? []).map(path => path.id))]));
        const couldDelete = remove.length || stored?.doc?.trees?.some(tree => {
          const ids = upsertById.get(tree?.id);
          if (!ids || !Array.isArray(tree.moments)) return false;
          // 순간이 줄었을 때뿐 아니라 길이 사라졌을 때도 삭제 판정(휴지통 보관)이 필요하다.
          const pathIds = upsertPathIds.get(tree.id);
          return tree.moments.some(m => !ids.has(m?.id))
            || (Array.isArray(tree.paths) && tree.paths.some(path => !pathIds.has(path.id)));
        });
        const priorScan = couldDelete ? readStoredDocument(stored?.doc) : null;
        // A raw quarantined tree is not an actionable target, even when it has a valid ID.
        if (remove.some(id => !priorScan?.originals.has(id))) throw new ApiError(404, 'tree_not_found', '트리를 찾을 수 없어요.');
        const merged = treeOrder === null ? mergeStoredPatch({ doc: stored?.doc, upsert: upsertWithSources, remove }) : null;
        if (merged) {
          changedTreeIds = merged.changedTreeIds;
          doc = { version: 1, trees: merged.trees, prefs: prefs ?? normalizedPrefsOf(stored?.doc) };
          const touched = new Set(changedTreeIds);
          hookDoc = { version: 1, partial: true, trees: merged.trees.filter(tree => touched.has(tree?.id)), prefs: doc.prefs };
        } else {
          ({ doc, changedTreeIds, validated: hookDoc } = mergeWithFullValidation({ stored, upsert: upsertWithSources, remove, removeIds, treeOrder, prefs }));
        }
        preserveDetachedQuarantine(doc, stored?.doc, priorScan, removeIds);
        const before = priorScan?.state;
        const after = before ? readStoredDocument(doc)?.state : null;
        const freshTrash = after ? inferredTrash(before, after, at, makeTrashId) : [];
        assertTrashItemsWithinLimit(freshTrash);
        attachTrash(doc, stored?.doc, [...previousTrash, ...freshTrash], expectedRevision,
          { returnState: hasTrash, at });
      }
      const write = {
        productId: principal.productId,
        subjectId: principal.subjectId,
        doc, expectedRevision, clientKey
      };
      const alongside = extrasAlongside(principal.subjectId, stored?.doc, doc);
      const outcome = await repo.commit({ ...write, requestHash: currentHash, ...(alongside ? { alongside } : {}) });
      if (outcome.status === 'revisionConflict') {
        throw new ApiError(409, 'revision_conflict', '다른 곳에서 먼저 저장했어요. 최신 기록을 불러온 뒤 다시 시도해 주세요.', { currentRevision: outcome.currentRevision });
      }
      if (outcome.status === 'keyConflict') {
        throw new ApiError(409, 'client_key_conflict', '같은 요청 키로 다른 내용을 보내려 해요. 새 키로 다시 시도해 주세요.');
      }
      // 같은 키가 드나드는 사이로 되묻힌 경우(replayed)는 처음 성공 때 이미 동기화를 끝냈다.
      // 완전히 삭제는 살아 있는 기록을 바꾸지 않아 아래 훅이 돌지 않는다. 지키던 값의 정리는 여기서 시작한다.
      if (outcome.status === 'saved') trashGone(principal.subjectId, previousTrash, storedTrash(doc));
      if (outcome.status === 'saved' && hookDoc) await afterCommit(principal.subjectId, hookDoc, changedTreeIds, removedTreeIds);
      if (outcome.status === 'saved' && !trashAction) countMomentsAdded(stored?.doc?.trees, hookDoc?.trees);
      return outcome.status === 'saved' ? writeResult(outcome, doc) : replayResult(principal, outcome, trashAction);
    }
  };
}
