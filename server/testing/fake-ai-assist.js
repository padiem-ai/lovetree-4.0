// #2380: 시험에서만 쓰는 가짜 AI 창구. SSE 글자 조각과 완료 이벤트를 돌려준다.
// mode: ok·limited·unavailable·drip(첫 조각 뒤 gate에서 기다림)·hang(아무것도 안 보냄).
const encoder = new TextEncoder();

function sseTextChunk(text) {
  return `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`;
}

function sseDone(payload) {
  return `event: done\ndata: ${JSON.stringify(payload)}\n\n`;
}

// #2502: 말로 찾기 가짜 답은 계약(JSON) 그대로다. oEmbed 실패 대상 id와 정상 id들.
export const FAKE_FIND_FAIL_ID = 'findfail001';
export const FAKE_FIND_GOOD_IDS = Object.freeze(['findvideo01', 'findvideo02', 'findvideo03', 'findvideo04', 'findvideo05']);

export function createFakeFindOembedClient() {
  return {
    async metadata(videoId) {
      if (videoId === FAKE_FIND_FAIL_ID) throw new Error('fake oembed missing');
      return { videoId, title: `실제 제목 ${videoId}`, authorName: '실제 채널', thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`, cached: false };
    }
  };
}

function fakeFindReply(payload, findMode) {
  const json = (body, status = 200) => ({
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    text: async () => JSON.stringify(body)
  });
  if (findMode === 'invalid') return json({ ok: false, error: 'find_invalid_request' }, 400);
  if (findMode === 'unavailable') return json({ ok: false, error: 'find_unavailable' }, 503);
  if (findMode === 'empty') return json({ ok: true, results: [], queries_used: [], partial: false });
  const [g1, g2, g3, g4, g5] = FAKE_FIND_GOOD_IDS;
  const excluded = payload?.find?.exclude_video_ids?.[0] || 'findvideo01';
  const results = [
    { url: `https://www.youtube.com/watch?v=${g1}`, title: '창구 제목 1', channel: '창구 채널', why: '2019 콘서트 직캠이에요' },
    { url: `https://youtu.be/${g2}`, title: '창구 제목 2', channel: '', why: '같은 무대 다른 카메라예요' },
    { url: `https://www.youtube.com/shorts/${g3}`, title: '창구 제목 3', channel: '창구 채널', why: '핵심 소절만 짧게 담았어요' },
    { url: `https://www.youtube.com/watch?v=${g4}&t=42s`, title: '창구 제목 4', channel: '창구 채널', why: '봄날 무대 전체예요' },
    { url: `https://m.youtube.com/watch?v=${g5}`, title: '창구 제목 5', channel: '창구 채널', why: '앙코르 무대예요' },
    { url: `https://www.youtube.com/watch?v=${excluded}`, title: '이미 담은 것', channel: '창구 채널', why: '이미 담은 영상이에요' },
    { url: 'https://www.youtube.com/playlist?list=PLfake2502list', title: '재생목록', channel: '창구 채널', why: '재생목록 주소예요' },
    { url: `https://www.youtube.com/watch?v=${FAKE_FIND_FAIL_ID}`, title: '없는 영상', channel: '창구 채널', why: '사라진 영상이에요' }
  ];
  return json({ ok: true, results, queries_used: [payload?.find?.query || ''], partial: findMode === 'partial' });
}

export function createFakeAiAssistFetch({ mode = 'ok', gate = null, findMode = 'ok' } = {}) {
  const state = { calls: [], payloads: [], aborted: false };
  async function fakeFetch(url, init) {
    state.calls.push(String(url));
    let payload = {};
    try { payload = JSON.parse(init?.body || '{}'); } catch { /* 무시 */ }
    state.payloads.push(payload);
    // #2502: find 모드는 SSE가 아니라 계약 JSON으로 답한다.
    if (payload.mode === 'find') return fakeFindReply(payload, findMode);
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
