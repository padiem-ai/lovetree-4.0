// #1907: 배포가 바뀐 순간 열려 있는 화면을 셸 쪽에서 돕는다. 새 판을 알아채고 다시 불러오는 일은
// deploy-recovery.js(일반 스크립트, 셸이 깨져도 돈다)가 하고, 이 파일은 셸만 아는 세 가지를 맡긴다.
//   ① keep: 다시 불러오기 직전에 저장하지 못한 내용을 기기에 담는다(쓰기 창 입력·서버에 못 보낸 기록).
//      담을 길이 없는 입력(트리 관리 창·열린 창의 글 칸·안쪽 화면에서 쓰는 중인 글)이 있으면 담지 않았다고 답한다 —
//      그러면 자동으로 다시 불러오지 않는다.
//   ② tell: 손님에게 새 버전 소식을 알린다. 담지 못한 입력이 있으면 그 글 칸이 있는 창 안에 알린다.
//   ③ restore: 새 판으로 다시 연 뒤 쓰기 창을 같은 자리로 다시 열고 담아 둔 입력을 되살린다.
// 셸이 어느 화면이든 다 띄우면 배포 복구 표식을 지운다(첫 화면에서만 지우던 #1907 c).
import {MSG} from '../frame-messages.mjs';
import {hasPendingDraft} from '../sync-controller.mjs';
import {paintStateActions} from '../state-notice.mjs';
import {NOTICE_HIDE_MS} from './notice.mjs';

export const DEPLOY_REOPEN_KEY = 'lt41.deployReopen.v1';
const REOPEN_MAX_AGE_MS = 30 * 60000;
export const DEPLOY_TEXT = Object.freeze({
  stale: '새 버전이 나왔어요. 다른 화면으로 옮기면 새 버전으로 열려요.',
  unsaved: '새 버전이 나왔어요. 아직 저장하지 않은 입력이 있어서 지금은 새로 불러오지 않았어요. 저장한 뒤 다시 불러와 주세요.',
  restored: '새 버전으로 다시 열면서 쓰던 내용을 되살렸어요. 저장하기를 눌러 마무리해 주세요.',
  reload: '다시 불러오기'
});
const TEXT_FIELDS = 'textarea, input:not([type]), input[type=text], input[type=url], input[type=search], input[type=email], input[type=number], input[type=date], input[type=time]';

export function createDeploySwitch(ctx) {
  // 사용자가 직접 고친 글 칸만 센다(코드가 채운 값은 잃을 입력이 아니다).
  const touched = new WeakSet();
  const recovery = () => globalThis.LT41DeployRecovery;
  const session = () => { try { return globalThis.sessionStorage; } catch { return null; } };

  function strayInputs() {
    const found = [];
    for (const dialog of document.querySelectorAll('dialog[open]')) {
      for (const field of dialog.querySelectorAll(TEXT_FIELDS)) {
        // 쓰기 창 폼은 임시 보관(moment-draft)이 담는다.
        if (!touched.has(field) || field.disabled || field.closest('#moment-form')) continue;
        if (String(field.value || '').trim() && field.value !== field.defaultValue) found.push(field);
      }
    }
    return found;
  }
  function typingInFrame() {
    try {
      const active = document.getElementById('view')?.contentDocument?.activeElement;
      if (!active?.matches?.(TEXT_FIELDS + ', [contenteditable=""], [contenteditable="true"]')) return false;
      return !!String(active.value ?? active.textContent ?? '').trim();
    } catch { return false; }
  }

  function keep() {
    // #1924 59번 2차: 편집기 모듈은 누를 때 불러온다. 안 불려졌으면 편집기가 열린 적이 없다는 뜻이므로
    // 더러움·편집기 상태를 묻지 않는다(지연 프록시에 물으면 약속이 돌아와 참처럼 보인다).
    const panelsReady = ctx.shellPanels?.__ready?.() === true;
    const editor = panelsReady ? (ctx.shellPanels.keepEditorForReload?.() ?? null) : null;
    if (editor === false || (panelsReady && ctx.treeDirty?.()) || strayInputs().length || typingInFrame()) return {ok: false, kept: false};
    let kept = false;
    const member = ctx.member;
    if (member?.snapshot?.().dirty) {
      member.flushOnHide?.();
      const snap = member.snapshot();
      // 서버에 못 보낸 기록은 이 탭의 보관함(sessionStorage)에 실제로 담겼을 때만 담았다고 본다.
      if (snap.dirty && !hasPendingDraft(session(), snap.subject)) return {ok: false, kept: false};
      kept = snap.dirty;
    }
    if (editor) {
      try { session().setItem(DEPLOY_REOPEN_KEY, JSON.stringify({...editor, subject: member?.snapshot?.().subject || '', at: Date.now()})); }
      catch { return {ok: false, kept}; }
      kept = true;
    }
    return {ok: true, kept};
  }

  // 담지 못한 입력이 있는 창 안(맨 위)에 띠로 알린다. 창이 맨 위 층에 있어 바깥 알림은 가려진다.
  function noteInDialog(dialog, text) {
    let note = dialog.querySelector(':scope > .lt-deploy-note');
    if (!note) {
      note = document.createElement('div');
      note.className = 'lt-state-strip lt-deploy-note';
      note.setAttribute('role', 'status');
      dialog.prepend(note);
    }
    const message = document.createElement('p');
    message.textContent = text;
    const actions = document.createElement('div');
    actions.className = 'lt-state-actions';
    paintStateActions(actions, [{label: DEPLOY_TEXT.reload, onClick: () => recovery()?.reload?.()}]);
    note.replaceChildren(message, actions);
    note.hidden = false;
    // 창 안을 내려 쓰던 중이어도 알림이 보이게 창의 맨 위를 보인다(쓰던 입력은 그대로다).
    note.scrollIntoView?.({block: 'nearest'});
  }
  function tell(kind) {
    const text = DEPLOY_TEXT[kind];
    if (!text) return false;
    if (kind === 'unsaved') {
      const dialog = strayInputs()[0]?.closest('dialog') || (ctx.treeDirty?.() ? document.getElementById('tree-manager') : null) ||
        [...document.querySelectorAll('dialog[open]')].pop();
      if (dialog?.open) { noteInDialog(dialog, text); return true; }
    }
    if (typeof ctx.notify !== 'function') return false;
    const show = () => ctx.notify(text, {hold: true, action: {label: DEPLOY_TEXT.reload, run: () => recovery()?.reload?.()}});
    // 첫 화면의 다른 안내(첫 트리 안내 판·새 소식 띠)와 한 줄로 지나간다 — 앞에 서서 가려지지 않는다.
    if (!ctx.noticeQueue) { show(); return true; }
    ctx.noticeQueue.request('deployNotice', {
      show: () => { show(); setTimeout(() => ctx.noticeQueue.release('deployNotice'), NOTICE_HIDE_MS + 50); },
      hide: () => ctx.hideToast?.()
    });
    return true;
  }

  // 새 판으로 다시 연 뒤(내 기록을 받은 다음) 쓰기 창을 같은 자리로 다시 열고 담아 둔 입력을 되살린다.
  async function restore() {
    const store = session();
    let raw = null;
    try { raw = store?.getItem(DEPLOY_REOPEN_KEY) ?? null; if (raw !== null) store.removeItem(DEPLOY_REOPEN_KEY); } catch { return false; }
    if (!raw) return false;
    let info = null;
    try { info = JSON.parse(raw); } catch { return false; }
    const snap = ctx.member?.snapshot?.();
    if (!info || !snap?.owned || !snap.writable || info.subject !== snap.subject || !(Date.now() - Number(info.at) < REOPEN_MAX_AGE_MS)) return false;
    const tree = ctx.model?.trees?.find(item => item.id === info.treeId);
    if (!tree) return false;
    const momentId = tree.moments.some(moment => moment.id === info.momentId) ? info.momentId : '';
    if (globalThis.LT41?.tree?.id !== tree.id) ctx.choose?.(tree.id, momentId);
    else if (momentId && globalThis.LT41.momentId !== momentId) ctx.choose?.(tree.id, momentId, true);
    return !!(await ctx.shellPanels?.reopenEditorAfterReload?.(info, DEPLOY_TEXT.restored));
  }

  // 셸이 안쪽 화면을 새로 열기 직전에 묻는다 — 새 판이면 옛 셸에 새 화면을 붙이지 않고 다시 연다(참).
  const takeOver = () => !!recovery()?.navigate?.();

  Object.defineProperties(ctx, {
    deploySwitch: {value: {keep, tell, restore, takeOver}}
  });
  return {mount() {
    document.addEventListener('input', event => { if (event.target?.matches?.(TEXT_FIELDS)) touched.add(event.target); }, true);
    recovery()?.connect?.({keep, tell});
    // 어느 화면이든 셸과 그 화면이 다 뜨면 배포 복구 표식을 지운다(지우는 조건은 deploy-recovery.js가 다시 본다).
    addEventListener(MSG.viewReady, () => recovery()?.ready?.());
  }};
}
