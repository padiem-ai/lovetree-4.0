import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { closeAll, closeServer } from './helpers/close-all.mjs';

// #1958(#1923의 54번): 시험 도우미가 닫는 중 한 곳에서 던져도 서버의 포트는 풀린다. 다음 시험이 같은 고정 포트를 쓸 수 있어야 한다.
test('#1958 닫기 도구: 브라우저 닫기가 던져도 서버는 닫혀 포트가 풀리고, 던진 오류를 그대로 돌려준다', async () => {
  const server = createServer((req, res) => res.end('ok'));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const browser = { close: async () => { throw new Error('브라우저 닫기 실패'); } };
  await assert.rejects(closeAll(() => browser.close(), () => closeServer(server)), /브라우저 닫기 실패/);
  assert.equal(server.listening, false, '서버는 닫혀 있어야 한다');
  const again = createServer();
  await new Promise((resolve, reject) => { again.once('error', reject); again.listen(port, '127.0.0.1', resolve); });
  await closeServer(again);
});

test('#1958 닫기 도구: 앞 닫기가 던져도 뒤 닫기를 건너뛰지 않는다', async () => {
  const calls = [];
  await assert.rejects(
    closeAll(async () => { calls.push('앞'); throw new Error('첫째'); }, async () => { calls.push('뒤'); }),
    /첫째/
  );
  assert.deepEqual(calls, ['앞', '뒤']);
});

test('#1958 닫기 도구: 모두 성공하면 조용히 끝나고, 이미 멈춘 서버도 오류 없이 넘어간다', async () => {
  const server = createServer();
  await closeAll(() => closeServer(server));
  assert.equal(server.listening, false);
});

test('화면 검사 영역 값이 잘못되면 실패를 알리고 열린 서버 없이 끝난다', { timeout: 15000 }, () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const env = { ...process.env, LT_SCREEN_AUDIT_REQUIRE: '1', LT_SCREEN_AUDIT_SHARD: 'a',
    LT_SCREEN_AUDIT_SCREENS: '${{ needs.screen-changes.outputs.screens }}' };
  // 독립 시험 실행으로 취급해야 자식 출력이 TAP 문자가 된다.
  delete env.NODE_TEST_CONTEXT;
  const result = spawnSync(process.execPath, [
    '--experimental-test-isolation=none', '--test', '--test-reporter=tap',
    '--test-name-pattern=^#657 화면 공통 검사기: 주요 화면', 'tests/v41-screen-audit-common.test.mjs'
  ], {
    cwd: root, encoding: 'utf8', timeout: 10000, env
  });
  assert.equal(result.error, undefined, '시간 안에 자식 시험이 끝나야 한다');
  assert.equal(result.signal, null);
  assert.equal(result.status, 1, '잘못된 영역은 실패로 남아야 한다');
  assert.match(result.stdout + result.stderr, /invalid audit areas/);
});
