import { ApiError } from './errors.js';
import { unavailable } from './http-client.js';
import { parsePrincipal } from './principal.js';
import { assertRequestAllowed, currentSanctionOf, isSanctionSelfPath } from './member-sanctions.js';

/**
 * 탈퇴한 계정의 옛 자격 증명을 모든 API 경계에서 거부한다.
 * 공유 access 토큰은 서명·만료만으로 유효하고 폐기 목록이 없으므로, 탈퇴 기록(해시)을
 * 매 요청에서 대조해 세션을 실질적으로 무효화한다.
 * #2351 3단계: 강제 탈퇴(90일 보관 중) 계정도 같은 경계에서 403으로 거부한다(자료는 아직 남는다).
 *   단, 내 제재 보기·이의 신청 두 경로만은 열어 둔다(되돌릴 수 있는 90일 안에 의견을 낼 길).
 * #2351 3단계 보완: 쓰기 제한·정지 중 쓰기 막기도 이 경계 한 곳에서 건다 — 막는 경로 표는 member-sanctions.js 한 벌.
 */
export function createDeletedAccountGuard({ authenticate, account, productId, sanctions = null, now = () => Date.now() }) {
  if (typeof authenticate !== 'function' || !account) throw new Error('authenticate와 account가 필요합니다.');
  return async (request) => {
    const verified = await authenticate(request);
    if (!verified) return verified;
    const principal = parsePrincipal(verified, productId);
    if (await account.isDeleted(verified)) {
      throw new ApiError(401, 'account_deleted', '탈퇴한 계정이라 이 서비스에 접근할 수 없어요.');
    }
    // #2382: 탈퇴 대기(30일 복구 기간) 중이면 다른 API는 403이다. 되살리기 길만 허용한다.
    // #3135: 대기 중인지 읽지 못하면 통과시키지 않고 503으로 답한다. 담아 두지 않으므로 다음 요청은 새로 읽는다.
    const pending = typeof account.pendingDeletion === 'function'
      ? await account.pendingDeletion(verified).catch(() => { throw unavailable(); })
      : null;
    if (pending) {
      throw new ApiError(403, 'account_delete_pending', '탈퇴 대기 중이에요. 되살리려면 복구 안내에서 되살리기를 눌러 주세요.');
    }
    const sanction = await currentSanctionOf(sanctions, { productId, subjectId: principal.subjectId, at: now() });
    if (sanction?.kind === 'force_withdraw' && !isSanctionSelfPath(request)) {
      throw new ApiError(403, 'account_suspended', '강제 탈퇴된 계정이에요.');
    }
    assertRequestAllowed(sanction, request);
    return verified;
  };
}
