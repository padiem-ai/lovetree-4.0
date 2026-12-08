// #2335: 시험에서만 쓰는 가짜 창구. 다섯 경우(ok·partial·unavailable·느림·형식 틀림)를 돌려준다.
export function createFakeScoutDraftFetch({ mode = 'ok', delayMs = 9000 } = {}) {
  return async function fakeFetch(url, init) {
    let payload = {};
    try { payload = JSON.parse(init?.body || '{}'); } catch { /* 무시 */ }
    const candidates = Array.isArray(payload.tag_candidates) ? payload.tag_candidates : [];
    const first = candidates[0]?.key || '';
    const second = candidates[1]?.key || first;
    const json = (data, ok = true, status = 200) => ({ ok, status, async json() { return data; } });
    if (mode === 'slow') {
      await new Promise((resolve, reject) => {
        const t = setTimeout(resolve, delayMs);
        init?.signal?.addEventListener('abort', () => { clearTimeout(t); reject(new Error('aborted')); });
      });
      return json({ title: '[]', tags: [], new_tag_suggestions: [], emotions: [], status: 'ok' });
    }
    if (mode === 'unavailable') return json({ error: 'down' }, false, 503);
    if (mode === 'partial') {
      return json({
        title: '가'.repeat(90),
        tags: [first, '후보밖:없는꼬리표'],
        new_tag_suggestions: ['새 제안 1', '새 제안 2', '새 제안 3', '새 제안 4'],
        emotions: ['설렘', '목록밖감정', '위로'],
        status: 'ok'
      });
    }
    if (mode === 'malformed') {
      return { ok: true, status: 200, async json() { throw new Error('not json'); } };
    }
    return json({
      title: '공용 창구 초안 제목',
      tags: candidates.slice(0, 2).map(c => c.key),
      new_tag_suggestions: ['새 꼬리표 제안'],
      emotions: ['설렘'],
      status: 'ok'
    });
  };
}
