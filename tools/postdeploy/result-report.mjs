export { checks, summarize, record, recordInfo, buildSummary };

const checks = [];

function summarize(summary) {
  return `pass=${summary.pass} fail=${summary.fail} warn=${summary.warn} skip=${summary.skip}`;
}

function record(id, area, status, detail, data) {
  checks.push({ id, area, status, detail, data: data ?? null });
  const tag = { pass: 'PASS', fail: 'FAIL', warn: 'WARN', skip: 'SKIP', info: 'INFO' }[status] || status.toUpperCase();
  console.log(`  [${tag}] ${area}/${id} — ${detail}`);
}

// 상태 판정에 영향을 주지 않는 참고 기록(예: 첫 방문 안내를 닫고 진행했다).
function recordInfo(id, area, detail, data) {
  record(id, area, 'info', detail, data);
}

function buildSummary() {
  const summary = { pass: 0, fail: 0, warn: 0, skip: 0 };
  for (const check of checks) summary[check.status] = (summary[check.status] || 0) + 1;
  return summary;
}
