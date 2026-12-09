// #2380: 시험에서만 쓰는 가짜 AI 창구. SSE 글자 조각과 완료 이벤트를 돌려준다.
// mode: ok·limited·unavailable·drip(첫 조각 뒤 gate에서 기다림)·hang(아무것도 안 보냄).
const encoder = new TextEncoder();

function sseTextChunk(text) {
  return `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`;
}

function sseDone(payload) {
  return `event: done\ndata: ${JSON.stringify(payload)}\n\n`;
}

export function createFakeAiAssistFetch({ mode = 'ok', gate = null } = {}) {
  const state = { calls: [], payloads: [], aborted: false };
  async function fakeFetch(url, init) {
    state.calls.push(String(url));
    let payload = {};
    try { payload = JSON.parse(init?.body || '{}'); } catch { /* 무시 */ }
    state.payloads.push(payload);
    const onAbort = () => { state.aborted = true; };
    init?.signal?.addEventListener?.('abort', onAbort, { once: true });
    const trees = Array.isArray(payload.capture?.trees) ? payload.capture.trees : [];
    const firstTreeId = trees[0]?.id || '';
    const donePayload = (status, proposals = {}) => ({ status, rank: 1, elapsed_ms: 12, proposals });
    const stream = new ReadableStream({
      async start(controller) {
        const push = (text) => controller.enqueue(encoder.encode(text));
        try {
          if (mode === 'hang') {
            await new Promise((resolve) => {
              const timer = setTimeout(resolve, 60_000);
              init?.signal?.addEventListener?.('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
            });
            return;
          }
          push(': ping\n\n');
          push(sseTextChunk('이 영상은 '));
          if (mode === 'drip') await gate;
          if (state.aborted) return;
          push(sseTextChunk('이 트리가 어울려요.'));
          if (mode === 'limited') push(sseDone(donePayload('limited')));
          else if (mode === 'unavailable') push(sseDone(donePayload('unavailable')));
          else push(sseDone(donePayload('ok', {
            title: 'AI가 제안한 제목',
            tags: ['가수:시험가수'],
            memo: 'AI가 같이 쓴 메모',
            ...(firstTreeId ? { tree_id: firstTreeId } : {})
          })));
          controller.close();
        } catch {
          try { controller.error(new Error('fake stream error')); } catch { /* 닫힌 뒤 */ }
        }
      }
    });
    return {
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'text/event-stream; charset=utf-8' }),
      body: stream
    };
  }
  fakeFetch.state = state;
  return fakeFetch;
}
