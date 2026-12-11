#!/usr/bin/env node
// PR 머리 커밋의 Cloudflare Pages 미리보기 주소를 찾는다(2026-11-08, 원칙 8 자동화).
// 배포 체크가 끝날 때까지 기다리고, 체크 요약(output.summary)에 적힌 Preview URL을 읽는다.
// 사용: GITHUB_TOKEN=... node tools/postdeploy/preview-url.mjs <owner/repo> <headSha> [--wait 600] [--quiet]
// --quiet: 주소를 못 찾아도 요약에 쓰지 않는다(기준 커밋 조회 등 호출자가 처리할 때).
// --required: PR 검사에 필요한 주소를 찾지 못하면 실패를 반환한다.
import { appendFileSync } from 'node:fs';
import { deploymentReady, functionsReady, selectPreviewDeployment, collectCheckRuns, READY_TIMEOUT_MS, PAGE_READY_TIMEOUT_MS } from './preview-ready.mjs';

const [repoArg, shaArg] = process.argv.slice(2).filter((value) => !value.startsWith('--'));
const required = process.argv.includes('--required');
const waitIndex = process.argv.indexOf('--wait');
const waitSeconds = waitIndex >= 0 ? Number(process.argv[waitIndex + 1]) || 600 : 600;
const token = process.env.GITHUB_TOKEN || '';
const repo = repoArg || process.env.GITHUB_REPOSITORY || '';
const sha = shaArg || process.env.PR_HEAD_SHA || '';
if (!repo || !sha) {
  console.error('사용법: preview-url.mjs <owner/repo> <headSha> [--wait 초]');
  process.exit(2);
}
const api = `https://api.github.com/repos/${repo}/commits/${sha}/check-runs`;
const headers = { accept: 'application/vnd.github+json', 'user-agent': 'lovetree-preview-check' };
if (token) headers.authorization = `Bearer ${token}`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let previewUrl = '';
let reason = '';
const startedAt = Date.now();
let lastProgressLog = 0;
let lastProgressReason = '';
const deadline = startedAt + waitSeconds * 1000;
while (Date.now() < deadline) {
  let checkRuns = null;
  try {
    // #2549: 체크가 100건을 넘으면 첫 페이지만 봐서는 배포 체크를 놓친다 — 전 페이지를 모아 고른다.
    checkRuns = await collectCheckRuns(async (pageNumber) => {
      const response = await fetch(`${api}?per_page=100&page=${pageNumber}`, { headers });
      if (!response.ok) {
        const error = new Error(`HTTP ${response.status}`);
        error.httpStatus = response.status;
        throw error;
      }
      return response.json();
    });
  } catch (error) {
    reason = error?.httpStatus ? `체크 조회 실패 HTTP ${error.httpStatus}` : 'GitHub 체크 조회 중 네트워크 또는 응답 오류';
    await sleep(15000);
    continue;
  }
  const deployment = selectPreviewDeployment(checkRuns || []);
  if (deployment.url) {
    previewUrl = deployment.url;
    console.log(`Cloudflare Pages 배포 완료 ${deployment.completedAt} (${sha})`);
    reason = '';
    break;
  }
  reason = deployment.reason;
  if (deployment.terminal) break;
  // #2549: 긴 대기 동안 로그가 비면 '돌고 있는지' 알 수 없다 — 사유 변화나 120초마다 진행을 남긴다.
  const elapsedSeconds = Math.floor((Date.now() - startedAt) / 1000);
  if (reason !== lastProgressReason || elapsedSeconds - lastProgressLog >= 120) {
    console.log(`미리보기 배포 체크 대기 중(${elapsedSeconds}s 경과): ${reason}`);
    lastProgressLog = elapsedSeconds;
    lastProgressReason = reason;
  }
  await sleep(15000);
}
// #2549: '체크가 아직 없음'은 배포가 시작조차 안 됐을 수 있다(12-11 실측: 체크 자체가 생기지 않은 커밋).
// 실패로 끝나는 것은 그대로 두고(필수 검사), 사유로 구분해 남긴다 — 웹훅·연결 문제(#1745류)를 가리지 않는다.
if (!previewUrl && reason === 'Cloudflare Pages 배포 체크가 아직 없음') {
  reason += ' (체크 자체가 생기지 않음 — 배포 웹훅·연결 문제 가능)';
}
if (!previewUrl) reason = reason || '미리보기 주소를 찾지 못함';

// #1882: 필수 검사는 고유 배포 주소에서 이 커밋의 문서, 라우트, 시작 자산이 준비되기를 기다린다.
// 기준 배포 주소 조회(--quiet)는 기존 Functions 확인을 유지한다.
const deployment = required && previewUrl
  ? await deploymentReady(previewUrl, sha, { log: (message) => console.log(message) })
  : null;
const ready = deployment ?? (previewUrl
  ? await functionsReady(previewUrl, { log: (message) => console.log(message) })
  : null);
// 준비 상태를 워크플로 다음 단계로 넘긴다(판정기가 환경 문제 / 제품 결함을 가르는 근거).
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `readiness=${ready ?? 'unknown'}\n`);
if (deployment === 'cold') {
  reason = `배포 준비 안 됨(cold): ${PAGE_READY_TIMEOUT_MS / 1000}초 안에 문서, 라우트, 시작 자산과 배포 커밋을 확인하지 못했다`;
  console.error(reason);
  const summary = process.env.GITHUB_STEP_SUMMARY;
  if (summary && !process.argv.includes('--quiet')) appendFileSync(summary, `- ${reason}\n`);
} else if (ready === 'cold') {
  console.log('Functions 준비 확인 실패: 기한 안에 미리보기 Functions가 응답하지 않았다(아직 안 뜸) — 검사는 진행하되 판정에서 환경 문제로 나눈다.');
  const summary = process.env.GITHUB_STEP_SUMMARY;
  if (summary && !process.argv.includes('--quiet')) {
    appendFileSync(summary, `- Functions 준비 확인 실패: 미리보기 Functions가 ${READY_TIMEOUT_MS / 1000}초 동안 응답하지 않았다(404·503 = 아직 안 뜸). 검사는 그대로 진행하되, 결과는 환경 문제로 나눠 적는다.\n`);
  }
}

if (process.env.GITHUB_OUTPUT) {
  appendFileSync(process.env.GITHUB_OUTPUT, `url=${previewUrl}\nreason=${reason}\n`);
}
console.log(`preview=${previewUrl || '(없음)'} reason=${reason}`);
if (!previewUrl && !process.argv.includes('--quiet')) {
  const summary = process.env.GITHUB_STEP_SUMMARY;
  if (summary) {
    const title = required ? '미리보기 주소 확인 실패' : '미리보기 주소 조회 결과';
    appendFileSync(summary, `## ${title}\n\n- 이유: ${reason}\n- 커밋: \`${sha}\`\n`);
  }
}
if (required && (!previewUrl || deployment === 'cold')) process.exitCode = 1;
