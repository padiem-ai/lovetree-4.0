// 기록을 한 번도 저장하지 않은 회원의 첫 줄을 만든다(#3376). 5.1 의 회원 기능은 기록이 있어야 저장되고,
//   없으면 서버가 409 workspace_required 로 답한다. 부른 쪽은 이것을 부른 뒤 같은 것을 한 번만 다시 보낸다.
//   트리도 순간도 만들지 않는다. 빈 기록만 만든다. 이미 있으면 아무것도 바꾸지 않는다.
let making = null;
const PATH = '/api/workspace', json = { accept: 'application/json' };
async function make(silent) {
  const got = await fetch(PATH + '?features=bound-writes,delta-writes', { credentials: 'same-origin', headers: json });
  const now = got.ok ? await got.json().catch(() => null) : null;
  if (!now?.subject) return 0;
  if (now.revision > 0) return now.revision;
  const body = { expectedRevision: 0, clientKey: 'v51-first-' + (crypto.randomUUID?.() || Date.now().toString(36)), expectedSubject: now.subject, trees: { upsert: [], remove: [] }, prefs: {} };
  if (globalThis.Agree && !await globalThis.Agree.gate(PATH, { method: 'PATCH', body, silent })) return 0;
  const saved = await fetch(PATH, { method: 'PATCH', credentials: 'same-origin', headers: { ...json, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (saved.ok) return Number((await saved.json().catch(() => null))?.revision) || 1;
  // 다른 탭이 먼저 만들었으면 그것으로 충분하다.
  return saved.status === 409 ? 1 : 0;
}
/** 만든(또는 이미 있던) 기록의 번호. 만들지 못했으면 0. silent: 화면 뒤에서 맞추는 것이라 약관 창을 띄우지 않는다. */
export const firstRecord = ({ silent = false } = {}) => making ??= make(silent).catch(() => 0).finally(() => { making = null; });
