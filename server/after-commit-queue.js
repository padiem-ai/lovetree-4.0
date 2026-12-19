// #2975: 저장 응답 뒤로 미루는 뒤처리 차례 줄(같은 프로세스 안).
// · 같은 계정의 일은 겹치지 않고 넣은 차례대로 하나씩 돈다.
// · 일이 실패하면 서버 기록에 한 줄만 남기고(기능·이유만) 그 계정의 다음 저장 때 다시 시도한다.
// · 표·마이그레이션은 쓰지 않는다(프로세스 메모리만).
function reasonOf(error) {
  if (error && typeof error === 'object') {
    if (typeof error.code === 'string' && error.code) return error.code;
    if (typeof error.name === 'string' && error.name) return error.name;
  }
  return 'error';
}

export function createAfterCommitQueue({ log = (line) => console.error(line) } = {}) {
  const accounts = new Map();

  function stateOf(subjectId) {
    let state = accounts.get(subjectId);
    if (!state) {
      state = { queue: [], queued: new Map(), failed: new Map(), running: false, task: null };
      accounts.set(subjectId, state);
    }
    return state;
  }

  async function drain(subjectId, state) {
    try {
      while (state.queue.length) {
        const feature = state.queue.shift();
        const job = state.queued.get(feature);
        state.queued.delete(feature);
        if (!job) continue;
        try {
          await job.run();
          state.failed.delete(feature);
        } catch (error) {
          state.failed.set(feature, job);
          try { log(`[lovetree-after-commit] ${feature} 실패 — ${reasonOf(error)}`); } catch { /* 기록 실패는 무시한다 */ }
        }
      }
    } finally {
      state.running = false;
      state.task = null;
      if (!state.queue.length && !state.queued.size && !state.failed.size) accounts.delete(subjectId);
    }
  }

  // jobs: [{ feature: string, run: () => Promise|any }]
  // retryFailed=false 는 조회처럼 다음 저장이 아닌 계기에서 부를 때 — 앞서 실패한 다른 기능은 건드리지 않는다.
  function enqueue(subjectId, jobs, { retryFailed = true } = {}) {
    if (!subjectId || !Array.isArray(jobs) || !jobs.length) return;
    const state = stateOf(subjectId);
    const incoming = new Map();
    for (const job of jobs) {
      if (!job || typeof job.feature !== 'string' || !job.feature || typeof job.run !== 'function') continue;
      incoming.set(job.feature, job);
    }
    if (!incoming.size) return;
    const ordered = [];
    if (retryFailed) {
      for (const [feature, failedJob] of state.failed) {
        if (!incoming.has(feature)) ordered.push({ feature, job: failedJob });
      }
    }
    for (const [feature, job] of incoming) {
      state.failed.delete(feature);
      ordered.push({ feature, job });
    }
    for (const { feature, job } of ordered) {
      if (state.queued.has(feature)) {
        // 아직 시작하지 않은 같은 일은 마지막 것으로 바꿔 한 번만 돌린다.
        state.queued.set(feature, job);
      } else {
        state.queued.set(feature, job);
        state.queue.push(feature);
      }
    }
    if (!state.running) {
      state.running = true;
      // 지금 HTTP 응답을 내보내는 흐름이 끝난 뒤에 시작한다 — 응답을 막지 않는다.
      state.task = new Promise((resolve) => {
        const start = () => { drain(subjectId, state).then(resolve, resolve); };
        if (typeof setImmediate === 'function') setImmediate(start);
        else setTimeout(start, 0);
      });
    }
  }

  async function waitForIdle() {
    for (;;) {
      const active = [...accounts.values()].filter((state) => state.running || state.queue.length).map((state) => state.task).filter(Boolean);
      if (!active.length) return;
      await Promise.allSettled(active);
    }
  }

  return { enqueue, waitForIdle };
}
