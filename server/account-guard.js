import { ApiError } from './errors.js';
import { parsePrincipal } from './principal.js';
import { currentSanctionOf } from './member-sanctions.js';

/**
 * 탈퇴한 계정의 옛 자격 증명을 모든 API 경계에서 거부한다.
 * 공유 access 토큰은 서명·만료만으로 유효하고 폐기 목록이 없으므로, 탈퇴 기록(해시)을
 * 매 요청에서 대조해 세션을 실질적으로 무효화한다.
 * #2351 3단계: 강제 탈퇴(90일 보관 중) 계정도 같은 경계에서 403으로 거부한다(자료는 아직 남는다).
 */
export function createDeletedAccountGuard({ authenticate, account, productId, sanctions = null }) {
  if (typeof authenticate !== 'function' || !account) throw new Error('authenticate와 account가 필요합니다.');
  return async (request) => {
    const verified = await authenticate(request);
    if (!verified) return verified;
    const principal = parsePrincipal(verified, productId);
    if (await account.isDeleted(verified)) {
      throw new ApiError(401, 'account_deleted', '탈퇴한 계정이라 이 서비스에 접근할 수 없어요.');
    }
    // #2382: 탈퇴 대기(30일 복구 기간) 중이면 다른 API는 403이다. 되살리기 길만 허용한다.
    const pending = typeof account.pendingDeletion === 'function'
      ? await account.pendingDeletion(verified).catch(() => null)
      : null;
    if (pending) {
      throw new ApiError(403, 'account_delete_pending', '탈퇴 대기 중이에요. 되살리려면 복구 안내에서 되살리기를 눌러 주세요.');
    }
    const sanction = await currentSanctionOf(sanctions, { productId, subjectId: principal.subjectId });
    if (sanction?.kind === 'force_withdraw') {
      throw new ApiError(403, 'account_suspended', '강제 탈퇴된 계정이에요.');
    }
    return verified;
  };
}
