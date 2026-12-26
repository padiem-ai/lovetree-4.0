import test from 'node:test';
import { rest } from './helpers/guard-cases-3135.mjs';
import { guardTests } from './helpers/guard-roles-3135.mjs';

const pick = pattern => rest.filter(row => pattern.test(row.route));
guardTests(test, '회원에게만 여는 도움과 바깥 연결은 허락된 사람만 쓴다', [
  ['정지된 회원은 의견과 일지를 보낼 수 없다', pick(/\/api\/(feedback|board)$/)],
  ['로그인하지 않으면 도우미와 번역을 쓸 수 없다', pick(/\/api\/(scout|video-auto-tags|ai-assist|text-translations|usage)/)],
  ['운영센터가 보내는 길은 어떤 회원의 로그인으로도 열리지 않는다', pick(/ops-feedback/)],
  ['남이 허락받은 유튜브 연결로 재생목록을 만들 수 없다', pick(/playlist-export/)]
]);
