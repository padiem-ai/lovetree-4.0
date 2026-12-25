import { ROLE_AI_CUSTOMER, ROLE_TESTER } from '../admin-roles.js';

export function hasRealCustomersFromEnv(env = {}) {
  const value = String(env.LOVETREE_HAS_REAL_CUSTOMERS ?? '').trim().toLowerCase();
  return value === '1' || value === 'true';
}

// 공개 무대 소유자에게는 기본 정책을, 인기 트리·무대 소유자에게는 운영 플래그를 적용한다.
export function rankingOwnerSql(hasRealCustomers = false, role = 'owner_role.role') {
  const visible = `${role} IS DISTINCT FROM '${ROLE_TESTER}'`;
  return hasRealCustomers ? `(${visible} AND ${role} IS DISTINCT FROM '${ROLE_AI_CUSTOMER}')` : visible;
}

// 최초 표와 개인 담기 상태는 보존한 채, 같은 제품의 현재 역할로 주간 득표만 거른다.
// 다른 표(순간 ♡·팔로우)가 쓰는 경우에는 계정 열 이름을 subjectColumn 으로 넘긴다.
export function countedActorSql(hasRealCustomers, alias = 'v', subjectColumn = 'subject_id') {
  if (!hasRealCustomers) return 'TRUE';
  if (!/^[a-z_][a-z0-9_]*$/i.test(alias)) throw new TypeError('Invalid vote table alias');
  if (!/^[a-z_][a-z0-9_]*$/i.test(subjectColumn)) throw new TypeError('Invalid vote subject column');
  return `NOT EXISTS (
    SELECT 1 FROM lovetree_product_roles voter_role
    WHERE voter_role.product_id = ${alias}.product_id
      AND voter_role.subject_id = ${alias}.${subjectColumn} AND voter_role.role = '${ROLE_AI_CUSTOMER}'
  )`;
}

export function countedVoterSql(hasRealCustomers, voterAlias = 'v') {
  return countedActorSql(hasRealCustomers, voterAlias, 'subject_id');
}

// #3135: 팔로워로 세는 사람 — 팔로워 목록(public-followers.js)과 팔로워 총계(follows-postgres.js 의 countsByFollowee)와 같다:
// 공개 아이디가 있고 시험 계정이 아닌 회원. 같은 사람의 팔로워 수가 사람 화면 · 러비 목록 · 순위에서 어긋나지 않게 한다.
// 명예회원 몫은 countedActorSql 이 운영 플래그로 따로 거른다(위의 순위 정책 그대로).
export function listedFollowerSql(alias = 'f', subjectColumn = 'follower_subject_id') {
  if (!/^[a-z_][a-z0-9_]*$/i.test(alias)) throw new TypeError('Invalid follow table alias');
  if (!/^[a-z_][a-z0-9_]*$/i.test(subjectColumn)) throw new TypeError('Invalid follower column');
  return `EXISTS (
    SELECT 1 FROM lovetree_account_handles follower_handle
    WHERE follower_handle.product_id = ${alias}.product_id AND follower_handle.subject_id = ${alias}.${subjectColumn}
  ) AND NOT EXISTS (
    SELECT 1 FROM lovetree_product_roles follower_role
    WHERE follower_role.product_id = ${alias}.product_id
      AND follower_role.subject_id = ${alias}.${subjectColumn} AND follower_role.role = '${ROLE_TESTER}'
  )`;
}
