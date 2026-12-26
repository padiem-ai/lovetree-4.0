import test from 'node:test';
import { states } from './helpers/guard-cases-3135.mjs';
import { guardTests } from './helpers/guard-roles-3135.mjs';

const pick = pattern => states.filter(row => pattern.test(row.route));
guardTests(test, '차단한 사이와 정지된 회원과 탈퇴를 기다리는 회원은 막힌다', [
  ['정지된 회원과 탈퇴를 기다리는 회원은 놀이와 찾기를 할 수 없다', pick(/\/api\/(v5|public)\//)],
  ['차단한 사이에서는 서로의 공개 트리를 담을 수 없다', pick(/\/save$/)],
  ['정지된 회원은 댓글과 마음과 투표를 남길 수 없다', pick(/\/(comments|favorite|reaction|vote)$/)],
  ['차단한 사이에서는 서로를 팔로우할 수 없다', pick(/\/follows\//)],
  ['자기 자신을 차단할 수 없고 정지된 회원은 차단도 할 수 없다', pick(/\/block$/)]
]);
