import { ApiError } from './errors.js';

/**
 * 러브트리 제품 역할 경계 (#67 관리자 기반).
 *
 * 재사용한 것은 PADIEM 정본의 모양이다 — `apps/padiem-chat/app/platform_admin_roles.py`와
 * `platform_admin_authority.py`, `migrations/052_platform_admin_roles.sql`:
 *   · 역할은 **서버가 확인한 신원**에만 붙이고(브라우저가 보낸 이메일·헤더·localStorage는 근거가 아니다),
 *   · 역할 판정은 읽을 때마다 신원에 견주어 재확인한다(행이 나중에 고쳐지면 그 행은 더 이상 역할을 주지 않는다),
 *   · 저장이 망가지면 역할 없음으로 닫는다(열린 방향으로 실패하지 않는다),
 *   · 부여·회수는 이전값/새값 이력으로 남긴다(감사 행은 FK 없이 스스로 선다).
 * 여기서 새 것으로 둔 것은 키가 `users.id`가 아니라 **이 제품의 canonical subject**라는 점이다.
 * 공통 신원과 제품 권한은 분리되고, 다른 제품의 역할은 자동으로 전파되지 않는다.
 *
 * 첫 범위는 판정만이다. 회원을 읽거나 지우거나 다른 계정으로 들어가는 자리는 여기 없다.
 */

export const ROLE_ADMIN = 'admin';
export const ROLE_AI_CUSTOMER = 'ai_customer';
// 2026-11-15 (#671): 레인 시험 계정(01~05). 운영 숫자에서 '실제 사용자'와 갈라 세기 위해서만 쓰는 표식이고,
// 남에게 보이는 화면에는 아무 표시도 하지 않는다(AI 명예회원 표시는 ai_customer 만).
export const ROLE_TESTER = 'tester';
export const ROLES = Object.freeze([ROLE_ADMIN, ROLE_AI_CUSTOMER, ROLE_TESTER]);
// #1071: 저장소를 읽지 못한 자리는 '역할 없음'(null)과 다른 '모름'으로 구분한다.
// 기본 호출은 예전처럼 null — 거름이 필요한 쪽만 unknownOnFailure 로 '모름'을 받는다.
export const ROLE_UNKNOWN = Symbol('role_unknown');

// #936: 공개 카드의 'AI 명예회원' 비트는 역할 하나에서만 정한다. 목록·다른 팬 보기·공유 읽기가
// 같은 규칙을 쓰고, 역할을 못 읽으면 어디서나 같은 값(false)으로 닫힌다.
export const isAiTesterRole = (role) => role === ROLE_AI_CUSTOMER;
export async function aiTesterFor({admin, productId, subjectId} = {}) {
  if (!admin || typeof admin.roleFor !== 'function' || !subjectId) return false;
  try {
    return isAiTesterRole(await admin.roleFor({productId, subjectId}));
  } catch {
    return false;
  }
}

// 권위가 만드는 canonical subject 모양. 이 밖의 값은 역할 자리에 받지 않는다.
const SUBJECT = /^sub_[0-9a-f]{16,80}$/;
const ACTOR = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

function requireSubject(value) {
  if (typeof value !== 'string' || !SUBJECT.test(value)) throw new ApiError(400, 'invalid_admin_subject', '확인된 신원 식별자 모양이 아닙니다.');
  return value;
}

export function createAdminRoleService({ store, productId, clock = () => new Date() } = {}) {
  if (!productId || typeof productId !== 'string') throw new Error('제품 ID가 필요합니다.');
  if (!store || typeof store.roleFor !== 'function') throw new Error('역할 저장소가 필요합니다.');

  const at = () => {
    const value = clock();
    return value instanceof Date ? value.toISOString() : String(value);
  };

  // 저장이 망가진 자리에서는 역할을 주지 않는다. PADIEM과 같은 닫는 방향.
  // #1071: 행이 없으면 그대로 '역할 없음', 읽다가 예외가 나면 unknownOnFailure 일 때만 '모름'.
  async function readRole(subjectId, unknownOnFailure = false) {
    try {
      const row = await store.roleFor({ productId, subjectId });
      if (!row || row.subjectId !== subjectId || row.productId !== productId) return null;
      return ROLES.includes(row.role) ? row.role : null;
    } catch {
      return unknownOnFailure ? ROLE_UNKNOWN : null;
    }
  }

  return {
    productId,
    roles: ROLES,

    /** 지금 세션의 주체가 이 제품에서 어떤 역할인지 다시 확인한다. */
    async roleFor(principal, { unknownOnFailure = false } = {}) {
      if (!principal || typeof principal.subjectId !== 'string') return null;
      if (principal.productId !== productId) return null;
      try {
        return await readRole(requireSubject(principal.subjectId), unknownOnFailure);
      } catch {
        return unknownOnFailure ? ROLE_UNKNOWN : null;
      }
    },

    /** 공개 목록용 역할 일괄 확인. 단건과 동일한 제품·식별자·역할 판정을 적용한다. */
    async rolesFor({ productId: requestedProductId, subjectIds }, { unknownOnFailure = false } = {}) {
      const ids = [...new Set(subjectIds)];
      const result = new Map();
      if (requestedProductId !== productId) return new Map(ids.map(id => [id, null]));
      const valid = [];
      for (const id of ids) {
        if (typeof id !== 'string') result.set(id, null);
        else if (!SUBJECT.test(id)) result.set(id, unknownOnFailure ? ROLE_UNKNOWN : null);
        else valid.push(id);
      }
      if (!valid.length) return result;
      if (typeof store.rolesFor === 'function') {
        try {
          const rows = await store.rolesFor({ productId, subjectIds: valid });
          for (const id of valid) {
            // 저장소는 정상 '역할 없음'도 명시적인 null로 돌려준다.
            // 키 자체가 없으면 부분 조회 결과이므로 공개 쪽에서는 '모름'으로 닫는다.
            if (!rows.has(id)) {
              result.set(id, unknownOnFailure ? ROLE_UNKNOWN : null);
              continue;
            }
            const row = rows.get(id);
            result.set(id, row && row.productId === productId && row.subjectId === id && ROLES.includes(row.role) ? row.role : null);
          }
          return result;
        } catch {
          // 일괄 조회 실패 시 단건의 기존 닫는 방향 판정으로 돌아간다.
        }
      }
      for (const id of valid) result.set(id, await readRole(id, unknownOnFailure));
      return result;
    },

    /**
     * 최초 관리자 부팅은 이 함수로 하지 않는다.
     *
     * HTTP로 열린 자리는 읽기 둘(`GET /api/admin/session`·`GET /api/admin/roles`)뿐이라
     * 외부에서 첫 관리자를 등록할 길은 없다.
     *
     * 공식 경로는 **감사 이력을 함께 쓰는 저장소 호출**이다 — 서버 위에서 운영자가
     * `createAdminRoleRepo(pool).assign({ productId, subjectId, role: 'admin',
     * grantedBy: 'operator:<운영자>', reason: '최초 등록' })`를 실행한다. 이 자리는 역할 행과
     * `lovetree_product_role_audit` 행을 같은 호출로 남기므로, 이후 판정·정리가 아래
     * `assign`·`revoke`와 같은 모양으로 이어진다.
     *
     * `INSERT INTO lovetree_product_roles`를 직접 때리는 것은 **일반 절차로 권장하지
     * 않는다** — 이력이 남지 않아 누가 언제 왜 붙였는지 되물을 근거가 없다. 저장소가 죽은
     * 응급 상황에서만 별도 승인 아래 쓰고, 복구 후 이력을 메꾸는 기록을 남긴다.
     *
     * 어떤 경로든 근거는 서버가 확인한 canonical subject뿐이다 — 브라우저가 보낸 이메일·
     * 헤더·localStorage는 근거가 아니고, 지정 계정·subject·시크릿은 저장소에 적지 않는다.
     * 두 번째부터는 이렇게 등록된 관리자가 `actorPrincipal`을 견디고 아래를 쓴다.
     */
    async assign({ actorPrincipal, targetSubjectId, role = ROLE_ADMIN, reason = null }) {
      const granted = await this.roleFor(actorPrincipal);
      // B-09 (#1065): 역할이 있으면 통과시키지 않는다 — 관리자만 부여한다.
      if (granted !== ROLE_ADMIN) throw new ApiError(403, 'admin_forbidden', '역할을 바꿀 권한이 없어요.');
      if (!ROLES.includes(role)) throw new ApiError(400, 'invalid_role', '알 수 없는 역할이에요.');
      const subjectId = requireSubject(targetSubjectId);
      const previous = await readRole(subjectId);
      const row = await store.assign({ productId, subjectId, role, grantedBy: actorPrincipal.subjectId, reason, at: at() });
      return { assignment: { subjectId, role, previousRole: previous, updatedAt: row?.updatedAt ?? at() }, audit: true };
    },

    async revoke({ actorPrincipal, targetSubjectId }) {
      const granted = await this.roleFor(actorPrincipal);
      // B-09 (#1065): 회수도 관리자만 한다.
      if (granted !== ROLE_ADMIN) throw new ApiError(403, 'admin_forbidden', '역할을 바꿀 권한이 없어요.');
      const subjectId = requireSubject(targetSubjectId);
      const previous = await readRole(subjectId);
      const row = await store.revoke({ productId, subjectId, revokedBy: actorPrincipal.subjectId, at: at() });
      return { revocation: { subjectId, revoked: previous !== null, previousRole: previous, updatedAt: row?.updatedAt ?? at() } };
    },

    async list() {
      try {
        const rows = await store.list({ productId });
        return (rows ?? []).filter((row) => row && row.productId === productId && SUBJECT.test(row.subjectId) && ROLES.includes(row.role))
          .map((row) => ({ subjectId: row.subjectId, role: row.role, grantedBy: typeof row.grantedBy === 'string' && ACTOR.test(row.grantedBy) ? row.grantedBy : null, updatedAt: row.updatedAt ?? null }));
      } catch {
        return [];
      }
    },

    async history({ limit = 20 } = {}) {
      const size = Number.isSafeInteger(limit) && limit > 0 && limit <= 100 ? limit : 20;
      try {
        const rows = await store.history({ productId, limit: size });
        return (rows ?? []).filter((row) => row && row.productId === productId)
          .map((row) => ({ action: row.action, subjectId: row.subjectId, previousRole: row.previousRole ?? null, role: row.role ?? null, actorSubjectId: row.actorSubjectId ?? null, changedAt: row.changedAt ?? null }));
      } catch {
        return [];
      }
    }
  };
}

export { SUBJECT as ROLE_SUBJECT_PATTERN };
