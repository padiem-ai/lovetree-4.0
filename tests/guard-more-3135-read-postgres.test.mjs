import test from 'node:test';
import { reads } from './helpers/guard-cases-3135.mjs';
import { guardTests } from './helpers/guard-roles-3135.mjs';

const personal = /\/(visibility|me\/[a-z/]+|agreement|country-consent|match-prefs|character|collects|kin)$/;
guardTests(test, '남의 비공개 내용은 읽기 응답에 나오지 않는다', [
  ['내 자료를 읽는 주소는 다른 회원에게 남의 자료를 주지 않는다', reads.filter(row => personal.test(row.route))],
  ['공유 모양과 공유 흐름은 볼 수 있는 사람에게만 나온다', reads.filter(row => /share-(state|flow)/.test(row.route))],
  ['탈퇴를 기다리는 회원은 공개 자료도 읽을 수 없다', reads.filter(row => !personal.test(row.route) && !/share-(state|flow)/.test(row.route))]
]);
