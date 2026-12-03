import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { ApiError } from './errors.js';

const encoder = new TextEncoder();
const AUTH_PREPARE_URL = 'https://auth.padiem.net/internal/account-delete/prepare';
const AUTH_COMPLETE_URL = 'https://auth.padiem.net/internal/account-delete/complete';
const AUTH_ABORT_URL = 'https://auth.padiem.net/internal/account-delete/abort';
const ACCOUNT_DELETE_PATH = '/internal/account/delete';
const RPC_PREFIX = '/internal/rpc/';
const SERVICE_AT = 'x-padiem-service-at';
const SERVICE_ID = 'x-padiem-service-id';
const SERVICE_PROOF = 'x-padiem-service-proof';
const SUBJECT_RE = /^sub_[A-Za-z0-9_-]{1,128}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const RPC_WINDOW_SECONDS = 300;

function header(headers, name) {
  const value = headers?.[name];
  return typeof value === 'string' ? value : Array.isArray(value) && value.length === 1 ? value[0] : '';
}

function signedBytes({ method, path, at, serviceId, body }) {
  return Buffer.concat([
    Buffer.from('v2\n' + method + '\n' + path + '\n' + String(at) + '\n' + serviceId + '\n', 'utf8'),
    body
  ]);
}

function signature(secret, fields) {
  return 'v2=' + createHmac('sha256', secret).update(signedBytes(fields)).digest('hex');
}

export function verifySignedAccountDeleteRequest(request, { secret, now = () => Math.floor(Date.now() / 1000) } = {}) {
  if (typeof secret !== 'string' || secret.length < 32 || request?.method !== 'POST' || request?.path !== ACCOUNT_DELETE_PATH) return null;
  if (header(request.headers, 'content-type').split(';')[0].trim().toLowerCase() !== 'application/json') return null;
  const atText = header(request.headers, SERVICE_AT);
  const serviceId = header(request.headers, SERVICE_ID);
  const proof = header(request.headers, SERVICE_PROOF);
  if (!/^(0|[1-9][0-9]{0,10})$/.test(atText) || !UUID_RE.test(serviceId) || !/^v2=[a-f0-9]{64}$/.test(proof)) return null;
  const at = Number(atText);
  const current = now();
  if (!Number.isSafeInteger(at) || Math.abs(current - at) > RPC_WINDOW_SECONDS) return null;
  const body = Buffer.isBuffer(request.body) ? request.body : Buffer.from(typeof request.body === 'string' ? request.body : '', 'utf8');
  if (!body.length || body.length > 512) return null;
  const expected = Buffer.from(signature(secret, { method: 'POST', path: ACCOUNT_DELETE_PATH, at, serviceId, body }));
  const actual = Buffer.from(proof);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  let payload;
  try { payload = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body)); } catch { return null; }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) ||
      Object.keys(payload).sort().join(',') !== 'canonical_subject_id,product_id' ||
      !SUBJECT_RE.test(payload.canonical_subject_id ?? '') || typeof payload.product_id !== 'string') return null;
  return { at, serviceId, payload };
}

export function createTrustedAccountDeleteHandler({ account, productId, secret, claimServiceRequest, now = () => Math.floor(Date.now() / 1000) }) {
  if (!account || typeof account.deleteTrustedSubject !== 'function' || typeof claimServiceRequest !== 'function') {
    throw new Error('trusted account deletion dependencies are required');
  }
  return async (request) => {
    if (request?.path !== ACCOUNT_DELETE_PATH) return { status: 404, body: { error: { code: 'not_found' } } };
    if (request?.method !== 'POST') return { status: 405, body: { error: { code: 'method_not_allowed' } } };
    const verified = verifySignedAccountDeleteRequest(request, { secret, now });
    if (!verified) return { status: secret ? 401 : 404, body: { error: { code: secret ? 'unauthorized' : 'not_found' } } };
    if (verified.payload.product_id !== productId) return { status: 400, body: { error: { code: 'invalid_request' } } };
    let claimed;
    try { claimed = await claimServiceRequest({ serviceId: verified.serviceId, expiresAt: verified.at + 600, now: now() }); }
    catch { return { status: 503, body: { error: { code: 'account_delete_unavailable' } } }; }
    if (claimed !== true) return { status: 409, body: { error: { code: 'request_replayed' } } };
    try {
      await account.deleteTrustedSubject({
        canonicalSubjectId: verified.payload.canonical_subject_id,
        requestedProductId: verified.payload.product_id
      });
      return { status: 200, body: { ok: true, deleted: true }, headers: { 'cache-control': 'no-store' } };
    } catch (error) {
      if (error instanceof ApiError) return { status: error.status, body: { error: { code: error.code } } };
      return { status: 503, body: { error: { code: 'account_delete_unavailable' } } };
    }
  };
}

function unavailable() {
  return new ApiError(503, 'shared_account_unavailable', '공통 로그인 계정 연결을 지금 처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.');
}

// #1977 두 번째 항목: 러브트리 자료도, 공통 로그인 연결도 이미 지웠고 공통 계정의 마지막 정리(Auth 최종 파기)만 남았다.
function finalPending() {
  return new ApiError(503, 'shared_account_final_pending', '탈퇴가 거의 끝났어요. 러브트리 기록과 연결은 지웠고, 공통 로그인 계정의 마지막 정리만 남았어요. 잠시 뒤 같은 단추를 눌러 마지막 정리를 다시 해 주세요.');
}

function originOnly(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
    return url.origin;
  } catch { return null; }
}

export function createSharedAccountDeletionWorkflow({
  productId,
  identityRpcUrl,
  identityRpcSecret,
  accountDeleteRpcSecret,
  fetcher = fetch,
  now = () => Math.floor(Date.now() / 1000)
}) {
  const identityOrigin = originOnly(identityRpcUrl);

  async function signedPost(url, path, payload, secret) {
    if (!identityOrigin && ![AUTH_PREPARE_URL, AUTH_COMPLETE_URL, AUTH_ABORT_URL].includes(url)) throw unavailable();
    if (typeof secret !== 'string' || secret.length < 32) throw unavailable();
    const body = Buffer.from(JSON.stringify(payload, Object.keys(payload).sort()), 'utf8');
    const at = now();
    const serviceId = randomUUID();
    const proof = signature(secret, { method: 'POST', path, at, serviceId, body });
    let response;
    try {
      response = await fetcher(url, {
        method: 'POST',
        redirect: 'manual',
        signal: AbortSignal.timeout(5000),
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          [SERVICE_AT]: String(at),
          [SERVICE_ID]: serviceId,
          [SERVICE_PROOF]: proof
        },
        body
      });
    } catch { throw unavailable(); }
    if (!response?.ok || response.status !== 200) throw unavailable();
    let data;
    try { data = await response.json(); } catch { throw unavailable(); }
    if (!data || typeof data !== 'object' || data.ok !== true) throw unavailable();
    return data;
  }

  async function authority(method, payload) {
    if (!identityOrigin) throw unavailable();
    const path = RPC_PREFIX + method;
    return signedPost(identityOrigin + path, path, payload, identityRpcSecret);
  }

  // Identity에 묻는 이 사람의 활성 연결. 모양이 틀리면 없는 것으로 치지 않고 막는다.
  async function activeLinks(subjectId) {
    const result = await authority('list_active_product_links_for_subject', { canonical_subject_id: subjectId });
    if (Object.keys(result).sort().join(',') !== 'links,ok' || !Array.isArray(result.links)) throw unavailable();
    for (const link of result.links) {
      if (!link || Object.keys(link).sort().join(',') !== 'product_id,product_user_id,state' ||
          typeof link.product_id !== 'string' || typeof link.product_user_id !== 'string' || link.state !== 'active') throw unavailable();
    }
    return result.links;
  }

  const authPost = (name, subjectId, operationId) => signedPost(
    { prepare: AUTH_PREPARE_URL, complete: AUTH_COMPLETE_URL, abort: AUTH_ABORT_URL }[name],
    '/internal/account-delete/' + name,
    { account_id: subjectId, operation_id: operationId },
    accountDeleteRpcSecret
  );

  async function authPrepare(subjectId, operationId) {
    const prepared = await authPost('prepare', subjectId, operationId);
    if (Object.keys(prepared).sort().join(',') !== 'ok,prepared,revoked_sessions' ||
        prepared.prepared !== true || !Number.isInteger(prepared.revoked_sessions) || prepared.revoked_sessions < 0) {
      throw unavailable();
    }
  }

  async function authComplete(subjectId, operationId) {
    const completed = await authPost('complete', subjectId, operationId);
    if (Object.keys(completed).sort().join(',') !== 'deleted,ok' || completed.deleted !== true) throw unavailable();
  }

  async function authAbort(subjectId, operationId) {
    try { await authPost('abort', subjectId, operationId); } catch { /* the Auth lease expires automatically */ }
  }

  // #1977 두 번째 항목: 공통 계정의 마지막 정리(Auth 최종 파기)만 다시 한다. Identity 쪽 연결·공통 계정은 이미 지워졌으므로
  // 연결 해제는 다시 부르지 않는다. Auth 는 새 잠금(prepare)으로 다시 부르는 최종 처리를 받고, 이미 파기된 계정이면
  // 아무것도 더 지우지 않고 같은 성공(deleted: true)으로 답한다(padiem-auth finalizeAccountDeletion, #7648).
  async function finalizeOnly(subjectId) {
    const operationId = randomUUID();
    try {
      await authPrepare(subjectId, operationId);
      await authComplete(subjectId, operationId);
    } catch {
      await authAbort(subjectId, operationId);
      throw finalPending();
    }
  }

  return {
    async prepare(verified, { alreadyDeleted }) {
      const subjectId = verified?.subjectId;
      if (!SUBJECT_RE.test(subjectId ?? '')) throw unavailable();
      let links;
      try { links = await activeLinks(subjectId); } catch { throw unavailable(); }
      const productLinks = links.filter(link => link.product_id === productId);
      if (productLinks.length === 0 && alreadyDeleted) {
        // 이 제품 연결은 이미 풀렸다. 다른 제품 연결이 남았으면 공통 계정은 그대로 둔다(끝난 탈퇴).
        // 남은 연결이 하나도 없으면 마지막 연결을 끊은 뒤 공통 계정 최종 파기가 실패했을 수 있다 — 그 단계만 다시 한다(#1977).
        return links.length === 0
          ? { subjectId, alreadyUnlinked: true, finalPending: true }
          : { subjectId, alreadyUnlinked: true };
      }
      if (productLinks.length !== 1) throw unavailable();
      return {
        subjectId,
        productUserId: productLinks[0].product_user_id,
        lastLink: links.length === 1,
        alreadyUnlinked: false
      };
    },

    // #1977: 자료가 지워진 계정에 남은 탈퇴 단계. 설정 창을 다시 열 때 단추와 안내를 정한다.
    // 'unlink' — 이 제품 연결이 아직 남았다(이어서 하기). 'final' — 연결이 하나도 없어 공통 계정 마지막 정리만 남았을 수 있다.
    // null — 다른 제품 연결이 남아 공통 계정은 그대로 두는, 끝난 탈퇴다.
    async resumeStep(verified) {
      const subjectId = verified?.subjectId;
      if (!SUBJECT_RE.test(subjectId ?? '')) throw unavailable();
      let links;
      try { links = await activeLinks(subjectId); }
      catch { throw new ApiError(503, 'account_state_unavailable', '탈퇴 연결 상태를 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요.'); }
      if (links.some(link => link.product_id === productId)) return 'unlink';
      return links.length === 0 ? 'final' : null;
    },

    async complete(_verified, plan) {
      if (!plan) return { commonAccountDeleted: false };
      if (plan.alreadyUnlinked) {
        if (!plan.finalPending) return { commonAccountDeleted: false };
        await finalizeOnly(plan.subjectId);
        return { commonAccountDeleted: true };
      }
      const operationId = plan.lastLink ? randomUUID() : null;
      let removed;
      try {
        if (operationId) await authPrepare(plan.subjectId, operationId);
        removed = await authority('remove_product_link', {
          canonical_subject_id: plan.subjectId,
          product_id: productId,
          product_user_id: plan.productUserId,
          account_deletion_operation_id: operationId
        });
        const expected = ['already_deleted', 'common_account_deleted', 'ok', 'remaining_links', 'removed', 'revoked_sessions'].sort().join(',');
        // Identity 가 '이미 없음'(already_deleted: 공통 계정이 이미 파기됨)이라고 답하면 지울 연결이 없으므로 removed 는 false 다. 성공으로 본다.
        if (Object.keys(removed).sort().join(',') !== expected || typeof removed.removed !== 'boolean' ||
            !(removed.removed || (removed.already_deleted === true && removed.common_account_deleted === true)) ||
            typeof removed.common_account_deleted !== 'boolean' || typeof removed.already_deleted !== 'boolean' ||
            !Number.isInteger(removed.remaining_links) || removed.remaining_links < 0 ||
            !Number.isInteger(removed.revoked_sessions) || removed.revoked_sessions < 0) {
          throw unavailable();
        }
        if (!removed.common_account_deleted) {
          // 다른 제품 연결이 남아 공통 계정은 그대로다. 걸어 둔 Auth 잠금을 푼다(지금까지와 같다).
          if (operationId) await authPost('abort', plan.subjectId, operationId);
          return { commonAccountDeleted: false };
        }
        if (!operationId) throw unavailable();
      } catch {
        if (operationId) await authAbort(plan.subjectId, operationId);
        throw unavailable();
      }
      // 여기부터는 Identity 의 연결과 공통 계정이 이미 지워졌다. 남은 것은 Auth 최종 파기뿐이다.
      // 실패하면 잠금을 풀어 두고(다시 시도 때 새 잠금을 바로 걸 수 있게) '마지막 정리만 남음'을 알린다.
      try { await authComplete(plan.subjectId, operationId); }
      catch {
        await authAbort(plan.subjectId, operationId);
        throw finalPending();
      }
      return { commonAccountDeleted: true };
    }
  };
}
