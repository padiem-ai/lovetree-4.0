import test from 'node:test';
import { writes } from './helpers/guard-cases-3135.mjs';
import { guardTests } from './helpers/guard-roles-3135.mjs';

const pick = pattern => writes.filter(row => pattern.test(row.route));
guardTests(test, '남의 댓글과 설정과 계정은 바뀌지 않는다', [
  ['다른 회원은 남의 댓글을 고치거나 되살릴 수 없다', pick(/\/comments\//)],
  ['내 설정을 바꾸는 요청은 남의 설정을 바꾸지 않는다', pick(/\/api\/(community\/(me|my-news)|agreement)/)],
  ['알림 표시와 의견에 덧붙인 말은 자기 것만 바꾼다', pick(/\/api\/(notices|board)/)],
  ['남의 공개 아이디를 가져가거나 남의 계정을 탈퇴시킬 수 없다', pick(/\/api\/account/)]
]);
