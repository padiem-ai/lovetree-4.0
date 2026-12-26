import test from 'node:test';
import { admins } from './helpers/guard-cases-3135.mjs';
import { guardTests } from './helpers/guard-roles-3135.mjs';

const pick = pattern => admins.filter(row => pattern.test(row.route));
guardTests(test, '운영 요청은 관리자만 할 수 있다', [
  ['관리자가 아니면 공개 자료를 숨기거나 되돌릴 수 없다', pick(/visibility|ai-reviews/)],
  ['관리자가 아니면 회원을 제재하거나 풀 수 없다', pick(/sanction/)],
  ['관리자가 아니면 공지를 만들거나 바꿀 수 없다', pick(/notices/)],
  ['관리자가 아니면 의견과 회원 정보를 다룰 수 없다', pick(/feedback|persona|customers/)]
]);
