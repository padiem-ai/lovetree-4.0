import { reparentMoment } from '../../domain.mjs';
import { MSG, isShellMessage, postViewMessage } from '../../frame-messages.mjs';

const TIME_HINT = '시간 순은 날짜대로 보여요. 잇기는 이어진 길과 묶음에서 할 수 있어요.';
const SAVED_TEXT = {
  reparent: '이전 순간을 바꿨어요.',
  link: '관련 연결을 이었어요.',
  unlink: '관련 연결을 끊었어요.',
  undo: '방금 바꾼 연결을 되돌렸어요.'
};

export function mountMapConnections({ canvas, model, getView, onModeChange, redraw }) {
  const $ = id => document.getElementById('mapConnect' + id);
  const ui = $('Ui'), card = $('Card'), toggle = $('Toggle'), reason = $('Reason');
  const close = $('Close'), pick = $('Pick'), move = $('Move'), link = $('Link'), unlink = $('Unlink');
  const cancelPick = $('Cancel'), undo = $('Undo'), announcement = $('Announcement');
  const writable = () => model.writable && !model.readOnly && !model.visitReadOnly;
  const focus = el => el.focus({ preventScroll: true });
  const moment = id => model.moments.find(item => item.id === id);
  const title = item => item?.title || '순간';

  let enabled = false, choice = null, sourceId = null, keyboardId = null;
  let notice = '', undoId = null, requestId = 0, pending = null;
  let browseAttributes = null;

  function paintNotice() {
    const message = sourceId ? '이을 대상 순간을 골라 주세요.' : notice;
    $('Message').textContent = message;
    $('Notice').hidden = !!choice || !message;
    cancelPick.hidden = !sourceId;
    undo.hidden = !!sourceId || !enabled || undoId === null;
    ui.hidden = card.hidden && $('Notice').hidden;
    redraw();
  }

  function cancel(restoreFocus = true) {
    if (!choice && !sourceId) return false;
    const restore = restoreFocus && (card.contains(document.activeElement) || document.activeElement === cancelPick);
    choice = null;
    sourceId = null;
    card.hidden = true;
    paintNotice();
    if (restore) focus(canvas);
    redraw();
    return true;
  }

  function paintMode() {
    const time = getView() === 'time';
    toggle.hidden = !writable();
    toggle.disabled = false;
    toggle.setAttribute('aria-pressed', String(enabled));
    toggle.setAttribute('aria-disabled', String(time));
    toggle.title = time ? TIME_HINT : '잇기';
    if (enabled && !browseAttributes) {
      browseAttributes = ['aria-label', 'aria-describedby'].map(name => [name, canvas.getAttribute(name)]);
      canvas.dataset.ltMapConnecting = 'true';
      canvas.setAttribute('aria-label', '순간 관계 지도');
      canvas.setAttribute('aria-describedby', 'mapConnectKeyboardHint');
    } else if (!enabled && browseAttributes) {
      for (const [name, value] of browseAttributes) {
        if (value === null) canvas.removeAttribute(name);
        else canvas.setAttribute(name, value);
      }
      delete canvas.dataset.ltMapConnecting;
      browseAttributes = null;
    }
    paintNotice();
  }

  function disable() {
    if (!enabled) return;
    enabled = false;
    notice = '';
    cancel();
    paintMode();
    onModeChange();
  }

  toggle.addEventListener('click', () => {
    if (!writable()) return;
    if (getView() === 'time') {
      notice = TIME_HINT;
      paintNotice();
    } else if (enabled) {
      disable();
    } else {
      enabled = true;
      notice = undoId !== null ? '마지막 연결 변경을 되돌릴 수 있어요.' : '';
      paintMode();
      onModeChange();
    }
    const overflow = toggle.closest('.lt-toolbar-menu');
    if (overflow) {
      overflow.hidden = true;
      focus(enabled ? canvas : overflow.previousElementSibling);
    }
  });

  function viewChanged() {
    notice = enabled && undoId !== null ? '마지막 연결 변경을 되돌릴 수 있어요.' : '';
    cancel();
    if (getView() === 'time') disable();
    paintMode();
  }

  function refresh() {
    if (!writable()) disable();
    if (keyboardId && !moment(keyboardId)) keyboardId = null;
    if ([sourceId, choice?.momentId, choice?.targetId].some(id => id && !moment(id))) cancel();
    paintMode();
  }

  function updateMove() {
    move.disabled = !!choice?.moveError ||
      (choice?.sameParent && reason.value.trim() === choice.previousReason);
  }

  function showChoice(next) {
    choice = next;
    sourceId = null;
    const from = moment(next.momentId);
    const target = moment(next.targetId);
    const pair = next.kind === 'pair';
    $('Title').textContent = { point: title(from), pair: '순간 연결', related: '관련 연결', parent: '이어진 길' }[next.kind];
    $('Pair').textContent = target ? title(from) + ' → ' + title(target) : '';
    $('Error').textContent = [next.moveError, next.linkError, next.explanation].filter(Boolean).join(' ');
    pick.hidden = next.kind !== 'point';
    move.hidden = link.hidden = !pair;
    $('Actions').hidden = !pair;
    unlink.hidden = next.kind !== 'related';
    $('MoveReason').hidden = !pair || !!next.moveError;
    reason.value = next.sameParent ? next.previousReason : '';
    updateMove();
    link.disabled = !!next.linkError;
    card.hidden = false;
    paintNotice();
    focus([pick, move, link, unlink].find(button => !button.hidden && !button.disabled) || close);
    redraw();
  }

  function openPair(momentId, targetId) {
    if (!enabled || pending) return;
    const from = moment(momentId), target = moment(targetId);
    if (!from || !target) return;
    keyboardId = targetId;
    let moveError = '';
    try {
      reparentMoment({ moments: model.moments }, momentId, targetId);
    } catch (error) {
      moveError = error.message;
    }
    const alreadyLinked = model.edges.some(edge => edge.kind === 'related' &&
      ((edge.from === momentId && edge.to === targetId) || (edge.from === targetId && edge.to === momentId)));
    const linkError = momentId === targetId ? '같은 순간끼리는 이을 수 없어요.' :
      alreadyLinked ? '이미 관련 순간으로 이어져 있어요.' : '';
    showChoice({
      kind: 'pair', momentId, targetId, moveError, linkError,
      sameParent: from.parentId === targetId, previousReason: from.relation || ''
    });
  }

  function chooseMoment(id) {
    if (!enabled || pending || !moment(id)) return;
    keyboardId = id;
    if (sourceId) openPair(sourceId, id);
    else showChoice({ kind: 'point', momentId: id });
  }

  function openEdge(edge) {
    if (!enabled || pending) return;
    showChoice({
      kind: edge.kind, momentId: edge.a, targetId: edge.b, edgeId: edge.id,
      explanation: edge.kind === 'parent' ? '이어진 길은 이전 순간 바꾸기로만 바꿀 수 있어요.' : ''
    });
  }

  function showError(action, error) {
    if (action !== 'undo' && choice) $('Error').textContent = error;
    else notice = error;
    paintNotice();
  }

  function send(action) {
    if (!enabled || !writable() || pending || (action === 'undo' ? undoId === null : !choice)) return;
    const id = ++requestId;
    const operation = action === 'undo' ? { undoId } : {
      momentId: choice.momentId, targetId: choice.targetId,
      ...(action === 'reparent' ? { relation: reason.value } : {})
    };
    pending = { id, action };
    if (!postViewMessage({ type: MSG.mapConnection, requestId: id, treeId: model.treeId, action, ...operation })) {
      pending = null;
      showError(action, '지도를 다 연 뒤 다시 골라 주세요.');
    }
  }

  addEventListener('message', event => {
    const result = event.data;
    if (!isShellMessage(event) || result?.type !== MSG.mapConnectionResult ||
        !pending || result.requestId !== pending.id) return;
    const { action } = pending;
    pending = null;
    if (Object.hasOwn(result, 'undoId')) undoId = result.undoId;
    if (!result.ok) {
      showError(action, result.error);
      if (action === 'undo' && undoId === null) focus(canvas);
      return;
    }
    notice = enabled ? SAVED_TEXT[action] : '';
    cancel();
    paintNotice();
    if (action === 'undo') focus(canvas);
  });

  close.addEventListener('click', () => cancel());
  cancelPick.addEventListener('click', () => cancel());
  pick.addEventListener('click', () => {
    sourceId = choice.momentId;
    choice = null;
    card.hidden = true;
    paintNotice();
    focus(canvas);
    redraw();
  });
  reason.addEventListener('input', updateMove);
  move.addEventListener('click', () => send('reparent'));
  link.addEventListener('click', () => send('link'));
  unlink.addEventListener('click', () => send('unlink'));
  undo.addEventListener('click', () => send('undo'));
  paintMode();

  return {
    get active() { return enabled; },
    get sourceId() { return sourceId || choice?.momentId; },
    get targetId() { return choice?.targetId; },
    get edgeId() { return choice?.edgeId; },
    get keyboardId() { return keyboardId; },
    focusMoment(id) {
      keyboardId = id;
      announcement.textContent = title(moment(id));
    },
    chooseMoment, openPair, openEdge, cancel, disable, viewChanged, refresh
  };
}
