// #2196: 부하 측정 도구(tools/lovetree-2196-load.mjs)가 짧은 시험에서 요청별 표를 내는지 본다.
// 손님 2명·1초로 끝낸다 — 메모리 저장소 서버를 포트 0으로 띄우므로 운영·로컬 DB를 건드리지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const TOOL = fileURLToPath(new URL('../tools/lovetree-2196-load.mjs', import.meta.url));

test('2196 부하 도구 — 손님 2명 짧은 시험에서 요청별 지연 표를 낸다', () => {
  const run = spawnSync(process.execPath, [
    TOOL, '--customers', '2', '--seconds', '1', '--warmup', '0', '--owners', '4'
  ], { encoding: 'utf8', timeout: 120_000, windowsHide: true });
  assert.equal(run.status, 0, `도구가 실패했다:\n${(run.stderr || '').slice(0, 600)}`);
  const out = run.stdout;
  // 표 형식 — 머리글과 요청 일곱 줄(#2824: 사람 목록, 운영 점검: 도우미 상태 추가), 서버 상태 줄이 나와야 한다.
  assert.match(out, /손님 2명/);
  assert.match(out, /\| 요청 \| 건수 \| 실패율 \| p50 \| p95 \| p99 \|/);
  for (const label of ['읽기(작업공간)', '저장(순간 PUT)', '둘러보기 목록', '사람 목록', '도우미 상태', '방문 화면', '공감']) {
    assert.ok(out.includes(`| ${label} |`), `표에 ${label} 줄이 있어야 한다`);
  }
  assert.match(out, /서버: RSS 평균/);
  assert.match(out, /이벤트 루프 지연/);
});
