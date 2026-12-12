// 공통 앱 안 확인 창 — 브라우저 기본 확인 창 대신 창 모양 통일(#1109)의 부품을 쓴다.
// 일반 스크립트와 모듈이 같은 함수를 쓰게 전역에 등록한다. 취소가 기본 초점이다. Enter는 지금 초점이 있는 단추를 누른다(#1922 48) — 위험한 확인은 처음 초점이 취소라 Enter가 취소한다.
(function () {
  let dialog = null;
  let pending = null;
  let dialogHost = null;
  document.addEventListener('lt:dialog-host', event => { dialogHost = event.detail; });

  function ensureDialog() {
    if (dialog) return dialog;
    dialog = document.createElement('dialog');
    dialog.id = 'lt-confirm';
    dialog.className = 'lt-confirm';
    dialog.setAttribute('data-lt-panel', 'card');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');

    const heading = document.createElement('h2');
    heading.className = 'lt-confirm-title';
    heading.id = 'lt-confirm-title';
    heading.hidden = true;
    const message = document.createElement('p');
    message.className = 'lt-confirm-message';
    message.id = 'lt-confirm-message';
    const row = document.createElement('div');
    row.className = 'button-row';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.id = 'lt-confirm-cancel';
    cancel.textContent = '취소';
    const ok = document.createElement('button');
    ok.type = 'button';
    ok.id = 'lt-confirm-ok';
    ok.className = 'primary';
    ok.textContent = '확인';
    // #2562 후속: 기본 단추 글자는 지금 언어를 따른다(i18n이 늦게 떠도 ask()에서 다시 맞춘다).
    const paintDefaults = () => {
      try {
        const tr = globalThis.LT41_I18N?.t;
        if (typeof tr === 'function') {
          ok.textContent = tr('settings.confirmOk') || '확인';
          cancel.textContent = tr('settings.confirmCancel') || '취소';
        }
      } catch {}
    };
    paintDefaults();
    try { globalThis.LT41_I18N?.onLangChange?.(paintDefaults); } catch {}
    row.append(cancel, ok);
    dialog.append(heading, message, row);
    document.body.append(dialog);

    const settle = (value) => {
      const done = pending;
      pending = null;
      if (dialog.open) {
        if (dialogHost) dialogHost.close(dialog);
        else dialog.close();
      }
      if (typeof done === 'function') done(value);
    };
    cancel.addEventListener('click', () => settle(false));
    ok.addEventListener('click', () => settle(true));
    dialog.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && (document.activeElement === ok || document.activeElement === cancel)) { event.preventDefault(); document.activeElement.click(); }
      if (event.key === 'Escape') event.stopPropagation();
    });
    dialog.addEventListener('cancel', (event) => { event.preventDefault(); settle(false); });
    dialog.addEventListener('click', (event) => { if (event.target === dialog) settle(false); });
    return dialog;
  }

  // options: {title, okLabel, cancelLabel}. 제목이 있으면 창 이름은 제목, 글은 설명이다. 없으면 예전처럼 글이 창 이름이다.
  function ask(message, options) {
    const el = ensureDialog();
    const opts = options && typeof options === 'object' ? options : {};
    const text = String(message ?? '').trim();
    const title = String(opts.title ?? '').trim();
    const heading = el.querySelector('.lt-confirm-title');
    heading.textContent = title;
    heading.hidden = !title;
    if (title) { el.removeAttribute('aria-label'); el.setAttribute('aria-labelledby', 'lt-confirm-title'); el.setAttribute('aria-describedby', 'lt-confirm-message'); }
    else { el.removeAttribute('aria-labelledby'); el.removeAttribute('aria-describedby'); el.setAttribute('aria-label', text); }
    let okDefault = '확인', cancelDefault = '취소';
    try { const tr = globalThis.LT41_I18N?.t; if (typeof tr === 'function') { okDefault = tr('settings.confirmOk') || okDefault; cancelDefault = tr('settings.confirmCancel') || cancelDefault; } } catch {}
    el.querySelector('#lt-confirm-ok').textContent = String(opts.okLabel || '').trim() || okDefault;
    el.querySelector('#lt-confirm-cancel').textContent = String(opts.cancelLabel || '').trim() || cancelDefault;
    el.querySelector('.lt-confirm-message').textContent = text;
    if (pending) { const previous = pending; pending = null; previous(false); }
    return new Promise((resolve) => {
      pending = resolve;
      if (!el.open) {
        if (dialogHost) dialogHost.showModal(el);
        else el.showModal();
      }
      el.querySelector('#lt-confirm-cancel').focus();
    });
  }

  globalThis.LT41Confirm = { ask };
})();
