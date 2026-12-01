#!/usr/bin/env node
// PR 머리 커밋의 Cloudflare Pages 미리보기 주소를 찾는다(2026-11-08, 원칙 8 자동화).
// 배포 체크가 끝날 때까지 기다리고, 체크 요약(output.summary)에 적힌 Preview URL을 읽는다.
// 사용: GITHUB_TOKEN=... node tools/postdeploy/preview-url.mjs <owner/repo> <headSha> [--wait 600] [--quiet]
// --quiet: 주소를 못 찾아도 요약에 쓰지 않는다(기준 커밋 조회 등 호출자가 처리할 때).
// --required: PR 검사에 필요한 주소를 찾지 못하면 실패를 반환한다.
import { appendFileSync } from 'node:fs';
import { functionsReady, pageReady, READY_TIMEOUT_MS, PAGE_READY_TIMEOUT_MS } from './preview-ready.mjs';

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
const api = `https://api.github.com/repos/${repo}/commits/${sha}/check-runs?per_page=100`;
const headers = { accept: 'application/vnd.github+json', 'user-agent': 'lovetree-preview-check' };
if (token) headers.authorization = `Bearer ${token}`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function urlFromCheck(check) {
  const text = `${check.output?.summary || ''} ${check.output?.text || ''} ${check.details_url || ''}`;
  const match = text.match(/https:\/\/([a-z0-9-]+)\.lovetree-4-0\.pages\.dev/);
  return match ? match[0] : '';
}

let previewUrl = '';
let reason = '';
const deadline = Date.now() + waitSeconds * 1000;
while (Date.now() < deadline) {
  let payload = null;
  try {
    const response = await fetch(api, { headers });
    if (!response.ok) {
      reason = `체크 조회 실패 HTTP ${response.status}`;
      await sleep(15000);
      continue;
    }
    payload = await response.json();
  } catch {
    reason = 'GitHub 체크 조회 중 네트워크 또는 응답 오류';
    await sleep(15000);
    continue;
  }
  const pages = (payload.check_runs || []).filter((check) => /cloudflare pages|pages/i.test(check.name));
  if (!pages.length) {
    reason = 'Cloudflare Pages 배포 체크가 아직 없음';
    await sleep(15000);
    continue;
  }
  for (const check of pages) {
    const url = urlFromCheck(check);
    if (url) { previewUrl = url; break; }
  }
  if (previewUrl) break;
  const done = pages.every((check) => check.status === 'completed');
  if (done) {
    // 실패한 배포는 바로 실패로 남기고, 아직 주소가 없는 성공 체크는 같은 기한까지 기다린다.
    if (pages.some((check) => /fail|action_required|cancelled|timed_out/i.test(check.conclusion || ''))) {
      reason = `배포 체크 결론: ${pages.map((check) => check.conclusion).join(', ')}`;
      break;
    }
    reason = '배포 체크는 끝났지만 미리보기 주소가 없음';
  } else {
    reason = 'Cloudflare Pages 배포 체크가 기한 안에 끝나지 않음';
  }
  await sleep(15000);
}
if (!previewUrl) reason = reason || '미리보기 주소를 찾지 못함';

// 주소를 찾았으면 Functions가 직접 답하는 준비 확인 경로가 붙었는지 본다(#1254 — 저장 API는 미리보기에 없다).
// 상태는 셋이다: 'ready' | 'cold'(기한 안에 404·503만 = 아직 안 뜸) | null(주소 없음).
// 'cold'는 검사를 막지 않고 지금처럼 진행하되, 판정 단계가 **환경 문제**로 나눠 적을 수 있게 남긴다.
// #1850: 필수 postdeploy는 주소만이 아니라 실제 4.1 화면을 먼저 기다린다.
// 기준 배포 주소 조회(--quiet)는 기존 Functions 확인 계약을 그대로 유지한다.
const page = required && previewUrl
  ? await pageReady(previewUrl, { log: (message) => console.log(message) })
  : null;
const ready = page === 'cold' ? 'cold' : previewUrl
  ? await functionsReady(previewUrl, { log: (message) => console.log(message) })
  : null;
// 준비 상태를 워크플로 다음 단계로 넘긴다(판정기가 환경 문제 / 제품 결함을 가르는 근거).
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `readiness=${ready ?? 'unknown'}\n`);
if (page === 'cold') {
  reason = `배포 준비 안 됨(cold): /v41/가 ${PAGE_READY_TIMEOUT_MS / 1000}초 안에 HTTP 200과 러브트리 제목으로 응답하지 않았다`;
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
if (required && (!previewUrl || page === 'cold')) process.exitCode = 1;
