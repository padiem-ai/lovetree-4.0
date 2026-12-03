// #1852: unsaved moment fields stay in this browser, scoped to account and target.
export const MOMENT_DRAFT_PREFIX = 'lt41.momentDraft.';
export const MOMENT_DRAFT_LIMIT = 30;
const FIELDS = ['title', 'note', 'emotion', 'url', 'date', 'startSeconds', 'endSeconds', 'relation', 'cardStyle', 'pinStyle'];

export function momentDraftKey(subject, treeId, mode, targetId) {
  if (!subject || !treeId || !['add', 'edit'].includes(mode) || (mode === 'edit' && !targetId)) return '';
  return MOMENT_DRAFT_PREFIX + [subject, treeId, mode, targetId || ''].map(encodeURIComponent).join(':');
}

function readRecord(raw) {
  try {
    const value = JSON.parse(raw);
    return value && typeof value.owner === 'string' && value.fields && FIELDS.every(name => value.fields[name] === undefined || typeof value.fields[name] === 'string') ? value : null;
  } catch { return null; }
}

export function createMomentDraft({form, dialog, subject, sync, notify}) {
  let storage;
  try { storage = globalThis.localStorage; } catch {}
  const owner = globalThis.crypto?.randomUUID?.() || String(Date.now()) + ':' + Math.random();
  let session = null;
  let prompt, fields, bottom, restoredNote;
  const snapshot = () => Object.fromEntries(FIELDS.filter(name => form.elements[name] && !form.elements[name].disabled).map(name => [name, form.elements[name].value]));
  function visible(on) {
    if (prompt) prompt.hidden = !on;
    if (fields) fields.inert = on;
    if (bottom) bottom.inert = on;
  }
  function ensurePrompt() {
    if (prompt || !form.prepend || !globalThis.document?.createElement) return;
    prompt = document.createElement('div');
    prompt.id = 'moment-draft-prompt';
    prompt.className = 'panel-note';
    prompt.hidden = true;
    const text = document.createElement('p');
    text.textContent = '쓰던 내용을 이어서 쓸까요?';
    const row = document.createElement('div');
    row.className = 'button-row';
    const discard = document.createElement('button');
    discard.type = 'button';
    discard.textContent = '버리기';
    discard.addEventListener('click', () => resolve(false));
    const resume = document.createElement('button');
    resume.type = 'button';
    resume.className = 'primary';
    resume.textContent = '이어 쓰기';
    resume.addEventListener('click', () => resolve(true));
    row.append(discard, resume);
    prompt.append(text, row);
    form.prepend(prompt);
    fields = form.querySelector('.editor-fields');
    bottom = form.querySelector('.editor-bottom');
  }
  function valid() { return session && subject() === session.subject; }
  function warn(message) {
    if (!session || session.warned) return;
    session.warned = true;
    notify?.(message);
  }
  function current() { return storage.getItem(session.key); }
  function sameRecord() { return current() === session.expected; }
  function conflict() {
    warn('다른 탭에서 이 순간을 이어 쓰고 있어요. 이 탭에서는 임시 보관 내용을 덮어쓰지 않아요.');
    return false;
  }
  function put(values) {
    if (!sameRecord()) return conflict();
    if (!session.expected && Object.keys(storage).filter(k => k.startsWith(MOMENT_DRAFT_PREFIX)).length >= MOMENT_DRAFT_LIMIT) {
      warn('임시 보관 공간이 가득 찼어요. 다른 쓰던 내용을 먼저 저장하거나 버려 주세요.');
      return false;
    }
    const raw = JSON.stringify({owner, fields: values});
    storage.setItem(session.key, raw);
    session.expected = raw;
    return true;
  }
  function clear() {
    if (!valid()) return;
    try {
      if (sameRecord()) {
        if (session.expected !== null) storage.removeItem(session.key);
        session.expected = null;
      }
    } catch { /* Storage unavailable: do not block normal editing. */ }
  }
  function end() { session = null; visible(false); if (restoredNote) restoredNote.hidden = true; }
  function begin(account, treeId, mode, targetId) {
    end();
    const key = momentDraftKey(account, treeId, mode, targetId);
    if (!storage || !key) return;
    try {
      const raw = storage.getItem(key);
      const saved = readRecord(raw);
      session = {key, subject: account, baseline: JSON.stringify(snapshot()), expected: raw, pending: saved, warned: false};
      if (saved) {
        ensurePrompt();
        if (prompt) {
          visible(true);
          prompt.querySelector('button:last-child')?.focus();
        } else end();
      } else if (raw !== null) clear();
    } catch { end(); }
  }
  // 이어 쓰기로 폼에 되살렸으면 참이다(#1907 새 판으로 다시 연 뒤의 되살리기가 이 값으로 안내를 정한다).
  function resolve(resume) {
    if (!valid() || !dialog.open || !session.pending) { end(); return false; }
    try {
      if (!sameRecord()) {
        const raw = current();
        session.expected = raw;
        session.pending = readRecord(raw);
        if (!session.pending) { visible(false); return false; }
        notify?.('다른 탭에서 임시 보관 내용이 바뀌었어요. 다시 선택해 주세요.');
        return false;
      }
      let restored = false;
      if (resume) {
        const values = session.pending.fields;
        if (!put(values)) return false;
        for (const name of FIELDS) if (typeof values[name] === 'string' && form.elements[name] && !form.elements[name].disabled) form.elements[name].value = values[name];
        sync();
        restored = true;
      } else clear();
      session.pending = null;
      visible(false);
      form.elements.title?.focus?.();
      return restored;
    } catch { warn('임시 보관 내용을 사용할 수 없어요.'); return false; }
  }
  function capture() {
    if (!valid() || !dialog.open || session.pending) return;
    try {
      const values = snapshot();
      if (JSON.stringify(values) === session.baseline) { clear(); return; }
      put(values);
    } catch { warn('브라우저에 임시 보관할 수 없어요.'); }
  }
  // #1907: 새 판으로 다시 불러오기 직전에 부른다. 바뀐 입력이 없으면 null, 기기에 실제로 담았으면 true,
  // 담지 못했으면 false(부른 쪽은 자동으로 다시 불러오지 않는다). 아직 고르지 않은 보관본은 그대로 남아 있으므로 참이다.
  function keep() {
    if (!valid() || !dialog.open) return null;
    try {
      if (session.pending) return sameRecord() && session.expected !== null;
      const values = snapshot();
      if (JSON.stringify(values) === session.baseline) return null;
      return put(values) && current() === JSON.stringify({owner, fields: values});
    } catch { return false; }
  }
  // #1907: 새 판으로 다시 연 쓰기 창은 묻지 않고 이어 쓴다 — 다시 연 것은 사용자가 아니라 배포였다.
  // 되살렸을 때만 창 안 맨 위에 무슨 일이 있었는지 한 줄을 남긴다(창이 맨 위 층이라 바깥 알림은 가려진다).
  function resumeSaved(note = '') {
    if (!session?.pending || !resolve(true)) return false;
    if (note && form.prepend && globalThis.document?.createElement) {
      if (!restoredNote) {
        restoredNote = document.createElement('p');
        restoredNote.id = 'moment-draft-restored';
        restoredNote.className = 'panel-note';
        restoredNote.setAttribute('role', 'status');
        form.prepend(restoredNote);
      }
      restoredNote.textContent = note;
      restoredNote.hidden = false;
    }
    return true;
  }
  form.addEventListener('input', capture);
  form.addEventListener('change', capture);
  dialog.addEventListener('lt41:draft-discard', () => { clear(); end(); });
  dialog.addEventListener('close', () => { if (!dialog.open) end(); });
  globalThis.addEventListener?.('pagehide', capture);
  globalThis.document?.addEventListener?.('visibilitychange', capture);
  return {begin, capture, clear, end, keep, resumeSaved, canSubmit: () => !session || (valid() && !session.pending)};
}
