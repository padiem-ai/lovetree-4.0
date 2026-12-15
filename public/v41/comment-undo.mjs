// 지운 댓글 되돌리기 띠 한 벌: 삭제 직후 10초 이상 지키고, 마우스·초점이 안에 있으면 멈춘다(LTToastTimer #2723 방식).
// 서버는 30일 안에 되살리기를 허용하지만, 화면의 띠는 지운 직후 한 번만 보인다(휴지통 화면은 만들지 않는다).
import './toast-timer.js';

export function showCommentUndo({ host, restore, onRestored } = {}) {
  if (!host || typeof restore !== 'function') return () => {};
  const bar = document.createElement('div');
  bar.className = 'community-comment-undo';
  bar.setAttribute('role', 'status');
  const text = document.createElement('span');
  text.textContent = '댓글을 지웠어요.';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'community-link';
  button.textContent = '되돌리기';
  bar.append(text, button);
  host.append(bar);
  let done = false;
  let timer = null;
  const dismiss = () => {
    if (done) return;
    done = true;
    timer?.cancel?.();
    bar.remove();
  };
  button.onclick = async () => {
    if (done) return;
    button.disabled = true;
    const answer = await restore().catch(() => null);
    if (done) return;
    if (answer?.ok) {
      dismiss();
      onRestored?.(answer.comment);
    } else {
      button.disabled = false;
      text.textContent = answer?.message || '되돌리지 못했어요. 다시 시도해 주세요.';
    }
  };
  const api = globalThis.LTToastTimer;
  if (api?.createToastTimer) {
    timer = api.createToastTimer();
    timer.arm(bar, api.ACTION_TOAST_MS || 10000, dismiss);
  } else {
    setTimeout(dismiss, 10000);
  }
  return dismiss;
}
