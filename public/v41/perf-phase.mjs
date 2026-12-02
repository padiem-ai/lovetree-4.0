// #1871: 첫 열기·저장에서 구간마다 걸린 시간을 브라우저 성능 기록(User Timing)에 남긴다. 동작은 바꾸지 않는다.
// 이름은 'lt41:<구간>'이다. tools/lovetree-1871-first-open.mjs 가 읽어 구간 표를 만든다.
// 오래 켜 둔 화면에서 기록이 끝없이 쌓이지 않게 400개마다 비운다.
const perf = globalThis.performance;
const usable = typeof perf?.now === 'function' && typeof perf?.measure === 'function' && typeof perf?.mark === 'function';
const names = new Set();
let written = 0;

function keepSmall(name) {
  names.add(name);
  written += 1;
  if (written % 400) return;
  for (const known of names) { try { perf.clearMeasures(known); perf.clearMarks(known); } catch { /* 기록 비우기 실패는 무시한다 */ } }
}

export const phaseNow = () => usable ? perf.now() : 0;

export function phaseEnd(name, start) {
  if (!usable) return;
  const full = 'lt41:' + name;
  try { keepSmall(full); perf.measure(full, { start, end: perf.now() }); } catch { /* 측정 실패는 동작에 영향을 주지 않는다 */ }
}

export function phase(name, run) {
  const start = phaseNow();
  try { return run(); } finally { phaseEnd(name, start); }
}

export function phaseMark(name) {
  if (!usable) return;
  const full = 'lt41:' + name;
  try { keepSmall(full); perf.mark(full); } catch { /* 측정 실패는 동작에 영향을 주지 않는다 */ }
}
