import {MSG} from '../frame-messages.mjs';
import {sameScreenUrl} from './navigation.mjs';

// 프레임 이름은 교대 때 바뀌므로 전환 대상은 DOM 요소와 문서로 식별한다.
let sequence = 0;
const tickets = new WeakMap();
const currentTickets = new WeakMap();
const installed = new WeakSet();

function record(win, detail) {
  win.performance.clearMarks(MSG.viewReady);
  win.performance.mark(MSG.viewReady, {detail});
  win.dispatchEvent(new win.CustomEvent(MSG.viewReady, {detail}));
}

function isCurrentTicket(frame, ticket) {
  return currentTickets.get(frame.ownerDocument.defaultView) === ticket &&
    (frame.id !== 'view' || !frame.hidden);
}

function claimDocument(frame, ticket, doc) {
  if (!doc || !isCurrentTicket(frame, ticket) || doc !== frame.contentDocument || doc === ticket.previous?.deref()) return false;
  if (ticket.doc?.deref() === doc) return true;
  if (!sameScreenUrl(doc.URL, ticket.url)) return false;
  if (ticket.doc) {
    ticket.transitionToken = ++sequence;
    ticket.documentId = undefined;
    ticket.recorded = false;
  }
  ticket.doc = new globalThis.WeakRef(doc);
  return true;
}

export function isCurrentViewMessage(frame, transitionToken) {
  const ticket = tickets.get(frame);
  if (transitionToken === undefined && ticket?.view !== 'book' && ticket?.view !== 'board') return true;
  return !!ticket && claimDocument(frame, ticket, frame.contentDocument) &&
    (transitionToken === undefined || transitionToken === ticket.transitionToken);
}

export function clearViewNavigation(win) {
  currentTickets.delete(win);
}

function receive(event) {
  const win = event.currentTarget;
  if (event.origin !== win.location.origin || event.data?.type !== MSG.viewReady) return;
  for (const frame of win.document.querySelectorAll('#view, #view-next')) {
    if (frame.contentWindow !== event.source) continue;
    const ticket = tickets.get(frame);
    if (!ticket || !isCurrentTicket(frame, ticket) || ticket.recorded || ticket.doc?.deref() !== frame.contentDocument) return;
    const {transitionToken, documentId, view, screen, shareId} = event.data;
    if (transitionToken !== ticket.transitionToken || documentId !== ticket.documentId ||
        view !== ticket.view || screen !== ticket.screen || shareId !== ticket.shareId) return;
    ticket.recorded = true;
    record(win, {transitionToken, documentId, view, screen, shareId});
    return;
  }
}

export function observeNavigation(frame, url, view) {
  const win = frame.ownerDocument?.defaultView;
  if (!win) return;
  if (!installed.has(win)) {
    win.addEventListener('message', receive);
    installed.add(win);
  }
  const previous = frame.contentDocument && new globalThis.WeakRef(frame.contentDocument);
  const visit = /^#(?:visit|share)\/([^/?]+)/.exec(win.location.hash);
  const shareId = win.LT41?.source === 'share' && visit ? visit[1] : '';
  const treeId = win.LT41?.tree?.id;
  const ticket = {transitionToken: ++sequence, view, screen: shareId ? 'visit' : view, shareId, url, previous};
  tickets.set(frame, ticket);
  currentTickets.set(win, ticket);
  frame.lt41TransitionToken = doc => claimDocument(frame, ticket, doc) ? ticket.transitionToken : undefined;
  frame.lt41ReadyTicket = (doc, id, paintedView) => {
    if (paintedView !== view || !claimDocument(frame, ticket, doc)) return;
    const model = doc.defaultView.LTDEMO;
    if (shareId && (model?.source !== 'share' || !model.readOnly || model.treeId !== treeId)) return;
    ticket.documentId ??= id;
    if (ticket.documentId !== id) return;
    return {transitionToken: ticket.transitionToken, view, screen: ticket.screen, shareId};
  };
}

// 셸이 직접 그리는 화면은 열린 동안 하나의 논리 문서를 가진다.
export function shellViewReady(view, current) {
  const transitionToken = ++sequence;
  const documentId = Array.from(crypto.getRandomValues(new globalThis.Uint32Array(4)), n => n.toString(16).padStart(8, '0')).join('');
  let scheduled = false, latestPaint;
  return (paint = () => true) => {
    latestPaint = paint;
    if (scheduled || !globalThis.requestAnimationFrame || !current() || !paint()) return;
    scheduled = true;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!current() || !latestPaint()) { scheduled = false; return; }
      record(window, {transitionToken, documentId, view, screen: view, shareId: ''});
    }));
  };
}
