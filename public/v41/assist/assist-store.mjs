// #2501: 도우미 대화 기록 — 이번 방문 동안만 남는다(메모리 + sessionStorage). 서버에는 보내지 않는다.
// 기록은 회원마다 따로다: 저장된 기록의 회원이 지금과 다르면 비운다. 요청 중인 말풍선(pending)은 저장하지 않는다.
export const ASSIST_STORAGE_KEY = 'lt41.assist.chat.v1';
const MAX_MESSAGES = 40;
const MAX_BYTES = 180_000;

export function createAssistStore({ storage = null, subject = '', now = () => Date.now() } = {}) {
  let messages = [];
  let owner = String(subject || '');
  let serial = 0;
  const listeners = new Set();

  function read() {
    try {
      const saved = JSON.parse(storage?.getItem(ASSIST_STORAGE_KEY) || 'null');
      if (saved && saved.subject === owner && owner && Array.isArray(saved.messages)) {
        messages = saved.messages.filter((m) => m && typeof m === 'object' && typeof m.id === 'string' && m.kind !== 'pending').slice(-MAX_MESSAGES);
        serial = messages.reduce((max, m) => Math.max(max, Number(String(m.id).replace(/\D/g, '')) || 0), 0);
      }
    } catch { messages = []; }
  }
  function persist() {
    if (!storage || !owner) return;
    try {
      let keep = messages.filter((m) => m.kind !== 'pending');
      let body = JSON.stringify({ subject: owner, messages: keep });
      while (body.length > MAX_BYTES && keep.length > 1) { keep = keep.slice(1); body = JSON.stringify({ subject: owner, messages: keep }); }
      storage.setItem(ASSIST_STORAGE_KEY, body);
    } catch { /* 저장소가 막혀도 이번 방문 메모리 기록은 그대로다 */ }
  }
  const notify = () => { for (const fn of [...listeners]) { try { fn(messages); } catch { /* 보는 쪽 오류가 기록을 막지 않는다 */ } } };
  read();

  return {
    list: () => messages,
    get: (id) => messages.find((m) => m.id === id) || null,
    add(message) {
      const item = { id: 'a' + (++serial), at: now(), ...message };
      messages = [...messages, item].slice(-MAX_MESSAGES);
      persist();
      notify();
      return item;
    },
    /** silent: 입력 칸 상태처럼 화면을 다시 그리지 않아도 되는 바뀜은 알리지 않고 저장만 한다. */
    update(id, patch, { silent = false } = {}) {
      let changed = null;
      messages = messages.map((m) => (m.id === id ? (changed = { ...m, ...patch }) : m));
      if (!changed) return null;
      persist();
      if (!silent) notify();
      return changed;
    },
    remove(id) { messages = messages.filter((m) => m.id !== id); persist(); notify(); },
    clear() { messages = []; try { storage?.removeItem(ASSIST_STORAGE_KEY); } catch { /* 무시 */ } notify(); },
    /** 회원이 바뀌면 기록을 비운다. 같은 회원이면 저장된 기록을 다시 읽는다. */
    bindSubject(next) {
      const value = String(next || '');
      if (value === owner) return;
      owner = value;
      messages = [];
      read();
      notify();
    },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
  };
}
