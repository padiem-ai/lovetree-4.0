let host = null;

export function setDialogHost(next) {
  host = next;
  // classic 확인 창도 같은 host를 쓰게 한다.
  if (typeof globalThis.CustomEvent === 'function' && globalThis.document?.dispatchEvent) {
    globalThis.document.dispatchEvent(new CustomEvent('lt:dialog-host', {detail: next}));
  }
}

export function openDialog(dialog, {modal = true} = {}) {
  if (host) return modal ? host.showModal(dialog) : host.show(dialog);
  return modal ? dialog.showModal() : dialog.show();
}

export function closeDialog(dialog) {
  return host ? host.close(dialog) : dialog.close();
}

// 공통 카드의 안쪽 여백은 바깥 누름이 아니다.
export function isDialogBackdrop(dialog, event) {
  if (event.target !== dialog) return false;
  const r = dialog.getBoundingClientRect();
  return event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom;
}
