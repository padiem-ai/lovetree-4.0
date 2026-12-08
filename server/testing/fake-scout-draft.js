// #2335: 시험에서만 쓰는 가짜 창구. 다섯 경우(ok·partial·unavailable·느림·형식 틀림)를 돌려준다.
// #823: mode 'b14'는 창구 계약을 그대로 검사한다 — 어기면 422와 칸 이름만 담은 details를 돌려준다.

// #823: 창구 계약 검사 — 칸은 key·type·label만, type은 singer·song·stage, key는 영문·숫자로 시작해 허용 글자만·96자 이하·중복 없음, label은 비어 있지 않고 200자 이하, 후보는 50개까지.
export function validateB14TagCandidates(candidates) {
  const fields = [];
  const add = (field) => { if (field && !fields.includes(field)) fields.push(field); };
  const list = Array.isArray(candidates) ? candidates : null;
  if (!list) return ['tag_candidates'];
  if (list.length > 50) add('tag_candidates');
  const seenKeys = new Set();
  list.forEach((candidate, index) => {
    const base = 'tag_candidates.' + index;
    const keys = candidate && typeof candidate === 'object' ? Object.keys(candidate).sort() : [];
    if (keys.join(',') !== 'key,label,type') add(base);
    if (!['singer', 'song', 'stage'].includes(candidate?.type)) add(base + '.type');
    const keyValue = candidate?.key;
    if (typeof keyValue !== 'string' || keyValue.length > 96 || !/^[A-Za-z0-9][A-Za-z0-9._:/@+\-]*$/.test(keyValue)) add(base + '.key');
    else if (seenKeys.has(keyValue)) add(base + '.key');
    else seenKeys.add(keyValue);
    const label = candidate?.label;
    if (typeof label !== 'string' || !label.trim() || label.length > 200) add(base + '.label');
  });
  return fields;
}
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
    if (mode === 'b14') {
      const badFields = validateB14TagCandidates(candidates);
      if (badFields.length) {
        return json({
          error: {
            code: 'invalid_tag_candidates',
            details: badFields.map((field) => ({ field }))
          }
        }, false, 422);
      }
      return json({
        title: '공용 창구 초안 제목',
        tags: candidates.slice(0, 2).map(c => c.key),
        new_tag_suggestions: [],
        emotions: ['설렘'],
        status: 'ok'
      });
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
