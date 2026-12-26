import test from 'node:test';
import { reports, stories } from './helpers/guard-cases-3135.mjs';
import { guardTests } from './helpers/guard-roles-3135.mjs';

const pick = pattern => reports.filter(row => pattern.test(row.route));
guardTests(test, '이야기책은 만든 사람만 다루고, 신고는 볼 수 있는 회원만 보내고 관리자만 처리한다', [
  ['다른 회원은 남의 트리로 이야기책을 만들거나 남의 이야기책을 삭제할 수 없다', stories],
  ['차단한 사이와 정지된 회원과 자기 것에는 신고할 수 없다', pick(/\/reports?$/).filter(row => !/admin/.test(row.route))],
  ['신고 목록과 처리는 관리자만 한다', pick(/admin/)]
]);
