import test from 'node:test';
import { writes } from './helpers/guard-cases-3135.mjs';
import { guardTests } from './helpers/guard-roles-3135.mjs';

const pick = pattern => writes.filter(row => pattern.test(row.route));
guardTests(test, '남의 트리와 기록과 파일은 바뀌지 않는다', [
  ['다른 회원은 남의 트리를 바꿀 수 없다', pick(/\/api\/(workspace|trees|v5\/tree-extras)/)],
  ['다른 회원은 남의 공유를 만들거나 거둘 수 없다', pick(/\/api\/(shares|v5\/share-state)/)],
  ['다른 회원은 남의 놀이와 발견과 월드컵을 바꿀 수 없다', pick(/\/api\/v5\/(plays|discoveries|cups)/)],
  ['내 동의와 캐릭터를 바꿔도 남의 것은 그대로다', pick(/\/api\/v5\/(country-consent|match-prefs|character)/)],
  ['다른 회원은 남의 파일을 올리거나 삭제하거나 되살릴 수 없다', pick(/\/api\/media/)]
]);
