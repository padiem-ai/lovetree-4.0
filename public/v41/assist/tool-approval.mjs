// 승인 횟수는 응답이 아니라 로컬 정책으로 정한다. 지난 단계의 두 번째 클릭은 무시한다.
const steps = {
  1: ['run'],
  2: ['preview', 'confirm'],
  3: ['preview', 'confirm', 'publish']
};

export function approval(grade, check, execute) {
  const sequence = steps[grade] || [];
  let index = 0;
  let stage = sequence[0] ?? 'guide';
  let busy = false;
  async function accept(expected) {
    if (busy || stage !== expected || stage !== sequence[index]) return;
    busy = true;
    try {
      const current = await check();
      if (stage !== expected) return;
      if (!current) {
        stage = 'stale';
        return;
      }
      index++;
      if (index < sequence.length) {
        stage = sequence[index];
        return;
      }
      stage = 'running';
      const ok = await execute();
      stage = ok === false ? 'failed' : 'done';
    } catch {
      if (stage !== 'cancelled') stage = 'failed';
    } finally {
      busy = false;
    }
  }
  function cancel() {
    if (sequence.includes(stage)) stage = 'cancelled';
  }
  return { stage: () => stage, accept, cancel };
}
