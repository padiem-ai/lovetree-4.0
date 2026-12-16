import { approval } from './tool-approval.mjs';
import { frameHasDraft } from './tool-frames.mjs';
import { publicShares } from './screen-reader.mjs';
import { privateCard } from './screen-context.mjs';
import { ASSIST_WAIT_MS } from './assist-features.mjs';
import { getLang } from '../i18n/index.mjs';
import { mapIntent, mapTargets, planPositions } from './map-layout-plan.mjs';

// #2622 지도 전용 로컬 도구. 점검 결과의 가지·태그를 실행하거나 외부에 좌표·명령·선택을 보내지 않는다.
export const moveMapLayout = Object.freeze({ name: 'move_map_layout', grade: 2, screen: 'track56-network.html' });
const enabled = ctx => ctx.reviewEnabled && ctx.screenContextEnabled && ctx.toolExecutionEnabled;

function snapshot(ctx) {
  if (ctx.current !== moveMapLayout.screen || !enabled(ctx) || ctx.source !== 'server' || !ctx.subject || !ctx.owned || !ctx.writable ||
      !ctx.treeId || !Number.isSafeInteger(ctx.revision)) return null;
  const host = ctx.toolHost;
  const member = host?.member;
  const status = member?.snapshot();
  const frame = host?.$('view');
  const doc = frame?.contentDocument;
  const win = doc?.defaultView;
  const map = win?.__lt;
  const demo = win?.LTDEMO;
  const tree = ctx.treeOf(ctx.treeId);
  if (!member || status.preview || status.dirty || status.phase !== 'synced' || status.subject !== ctx.subject ||
      !frame?.isConnected || frame.hidden || frame.inert || doc?.documentElement.dataset.v41Screen !== 'network' ||
      frame.ownerDocument.querySelector('dialog:modal') || frameHasDraft(doc) || !map?.place || typeof map.dots !== 'function' || demo?.treeId !== ctx.treeId ||
      demo.visitReadOnly || demo.example || !tree || privateCard(tree) || !tree.moments?.length || tree.moments.some(privateCard) ||
      demo.moments.some(privateCard) || map.state.flight || map.state.play || map.connect()?.on) return null;
  const { view, mode, cluster, selected } = map.state;
  // #2622: 시간 순 보기는 날짜 순서 줄이라 옮긴 자리를 저장하지 않는다(이어진 길·묶음 보기에서만 옮긴다).
  if (view === 'time') return null;
  const nodes = map.nodes.filter(n => n.kind === 'moment');
  const ids = new Set(tree.moments.map(m => m.id));
  if (nodes.some(n => !ids.delete(n.id)) || ids.size) return null;
  const groups = map.placementGroups();
  const hubs = groups.map(g => g.hub).filter(g => g.x >= 0 && g.y >= 0);
  // 연도·묶음은 전체에서 찾되, 실제 그리는 점이 달라지면 미리보기와 확인을 무효로 한다.
  const drawn = new Set(map.dots().map(dot => dot.id));
  const points = nodes.map(({ id, title, date, x, y }) => ({ id, title, date, x, y, drawn: drawn.has(id) }));
  const snap = { points, groups, hubs, selected: selected?.id, cluster: mode === 'CLUSTER_PATH_OVERVIEW' ? cluster?.id : null, box: map.box() };
  // 되돌리기 띠가 나타나거나 사라지면 판의 높이와 자동 배치는 바뀌지만 대상은 같다.
  const identity = JSON.stringify([ctx.subject, ctx.treeId, ctx.revision, view, mode, snap.cluster, snap.selected,
    points.map(p => p.id), groups.map(g => [g.id, g.ids])]);
  const key = JSON.stringify([identity, snap.box, points, hubs.map(({ id, x, y }) => [id, x, y])]);
  // savedLayout: 이 제안 전에 문서에 저장돼 있던 자리(없으면 null = 자동 배치). 되돌리기와 저장 실패 복원에 쓴다.
  return { member, map, demo, nodes, snap, key, identity, savedLayout: demo.mapLayout || null };
}

// 시간 순 보기에서만 막힌 것인지 — 다른 까닭(권한·문맥 없음)과 안내 글이 달라야 한다.
function timeViewBlocked(ctx) {
  if (ctx.current !== moveMapLayout.screen || !enabled(ctx) || ctx.source !== 'server' || !ctx.subject || !ctx.owned || !ctx.writable || !ctx.treeId) return false;
  const win = ctx.toolHost?.$('view')?.contentDocument?.defaultView;
  return win?.__lt?.state?.view === 'time' && !win?.LTDEMO?.visitReadOnly && !win?.LTDEMO?.example;
}

// 되돌리기는 이미 저장한 배치를 바로 전 저장 배치로 다시 쓰는 일이다.
// 방금 저장이 아직 서버 확인 전(dirty)일 수 있어 그때도 되돌릴 수 있도록, 미리보기의 조건 대신 소유권·화면 문맥만 다시 본다.
function restorable(ctx) {
  if (ctx.current !== moveMapLayout.screen || !enabled(ctx) || ctx.source !== 'server' || !ctx.subject || !ctx.owned || !ctx.writable || !ctx.treeId) return null;
  const host = ctx.toolHost;
  const member = host?.member;
  const status = member?.snapshot();
  const frame = host?.$('view');
  const doc = frame?.contentDocument;
  const win = doc?.defaultView;
  const map = win?.__lt;
  const demo = win?.LTDEMO;
  const tree = ctx.treeOf(ctx.treeId);
  if (!member || status.preview || status.subject !== ctx.subject || !frame?.isConnected || frame.hidden || frame.inert ||
      doc?.documentElement.dataset.v41Screen !== 'network' || frame.ownerDocument.querySelector('dialog:modal') ||
      typeof map?.saveLayout !== 'function' || demo?.treeId !== ctx.treeId || demo.visitReadOnly || demo.example ||
      !tree || privateCard(tree) || map.state.flight || map.state.play || map.connect()?.on) return null;
  return { map, demo };
}

async function review(ctx, shareId, check, signal) {
  const response = await fetch('/api/ai-assist/tree-review', {
    method: 'POST', credentials: 'same-origin', cache: 'no-store', signal,
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ tree_id: ctx.treeId, locale: getLang(), map: { share_id: shareId, check_only: check } })
  });
  if (!response.ok) return null;
  return response.json();
}

function diagram(doc, { box, points }, next, label) {
  const element = (tag, attrs) => {
    const node = doc.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    return node;
  };
  // 작은 판에서도 이동 방향과 도착점이 보이게 두 축을 그림 안의 같은 범위로 환산한다.
  const svg = element('svg', { viewBox: '0 0 280 80', width: '100%', height: 80, role: 'img', 'aria-label': label });
  const x = p => 8 + 264 * (p.x - box.x) / box.w;
  const y = p => 8 + 64 * (p.y - box.y) / box.h;
  for (const p of points) {
    const dest = next.get(p.id);
    if (dest) svg.append(element('line', { x1: x(p), y1: y(p), x2: x(dest), y2: y(dest), stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-dasharray': '3 3' }));
    svg.append(element('circle', { cx: x(dest || p), cy: y(dest || p), r: dest ? 4 : 2, fill: 'currentColor', opacity: dest ? 1 : .55 }));
  }
  return svg;
}

export function createMapLayoutTool({ h, t, engine, store, getContext, close }) {
  let pending, card;
  const copy = (key, values) => t('assist.map.' + key, values);
  const current = op => op === pending && store.list().at(-1)?.id === op.message.id;
  store.subscribe(() => {
    if (pending && !current(pending)) dismiss();
  });
  function dismiss() {
    const op = pending;
    pending = null;
    card = null;
    op?.controller.abort();
    if (op && store.get(op.message.id)?.kind === 'pending') store.remove(op.message.id);
  }
  function finish(op, text) {
    if (!current(op)) return;
    pending = null;
    card = null;
    store.update(op.message.id, { kind: 'text', text });
  }

  async function propose(op, ctx, intent) {
    const view = snapshot(ctx);
    if (intent.blocked || !view) return finish(op, copy(intent.blocked ? 'only' : timeViewBlocked(ctx) ? 'time' : 'denied'));
    const { map, demo, snap, member, nodes } = view;
    let now = view;
    const same = key => {
      now = snapshot(getContext());
      return now?.member === member && now.map === map && nodes.every((node, i) => node === now.nodes[i]) &&
        (key === view.identity ? now.identity : now.key) === key;
    };
    const signal = AbortSignal.any([op.controller.signal, AbortSignal.timeout(ASSIST_WAIT_MS)]);
    const shareId = (await publicShares(signal))?.get(ctx.treeId);
    if (!shareId || !current(op) || !same(view.key)) return finish(op, copy('denied'));
    const result = await review(ctx, shareId, false, signal);
    if (!current(op)) return;
    if (!result || !same(view.key)) return finish(op, copy('denied'));
    if (!['ok', 'partial', 'nothing'].includes(result.status)) return finish(op, t('assist.notice.unavailable'));
    const ids = mapTargets(intent, snap, result);
    const outside = () => now?.map === map && now.snap.points.some(p => !p.drawn && ids.includes(p.id));
    const next = planPositions(snap, ids, intent.direction);
    if (!next && outside()) return finish(op, copy('overview'));
    if (!next) return finish(op, copy(ids.length ? 'space' : 'choose'));
    const targets = new Map(nodes.filter(n => next.has(n.id)).map(n => [n, next.get(n.id)]));
    for (const { hub, ids: members } of snap.groups) {
      if (!snap.hubs.includes(hub) || members.length !== ids.length || !members.every(id => next.has(id))) continue;
      const center = axis => members.reduce((sum, id) => sum + next.get(id)[axis], 0) / members.length;
      const point = { x: center('x'), y: center('y') };
      const room = [...snap.points.map(n => next.get(n.id) || n), ...snap.hubs.filter(h => h !== hub)];
      if (room.every(p => Math.hypot(point.x - p.x, point.y - p.y) >= 20)) targets.set(hub, point);
    }
    const title = copy('move', { count: ids.length, direction: copy(intent.direction) });
    const names = nodes.filter(n => next.has(n.id)).map(n => n.title).join(' · ');
    const host = ctx.toolHost;
    async function check(key) {
      const timeout = AbortSignal.timeout(5000);
      if (!same(key) || (await publicShares(timeout))?.get(ctx.treeId) !== shareId || !same(key)) return false;
      const valid = await review(ctx, shareId, true, timeout);
      return valid?.map_ready === true && valid.status === 'ok' && same(key);
    }
    let saveFailed = false;
    async function execute() {
      if (!current(op) || !same(view.key)) return false;
      // 옮기기 전에 저장돼 있던 배치(없으면 null = 자동 배치) — 되돌리기는 이 자리로 되돌아간다.
      const previous = view.savedLayout;
      const revert = map.place(targets);
      // 옮긴 자리는 바로 문서에 저장한다(보드 '내 배치'와 같은 작업 공간 문서). 저장에 실패하면 옮긴 자리를 물린다.
      const result = await map.saveLayout();
      if (!result?.ok) { revert(); saveFailed = true; return false; }
      const afterSaved = demo.mapLayout || null;
      // 되돌리기: 바로 전에 저장돼 있던 배치로 되돌리고 그 자리를 다시 저장한다.
      async function run() {
        let ok = false;
        try {
          const now = restorable(getContext());
          // 그 사이 다른 배치가 저장됐다면 덮지 않는다 — 지금 저장된 자리가 이 이동이 저장한 그대로일 때만 되돌린다.
          if (now && now.map === map && JSON.stringify(now.demo.mapLayout || null) === JSON.stringify(afterSaved)) {
            ok = (await map.saveLayout(previous))?.ok === true;
          }
        } catch { /* 되돌리기 실패는 아래 안내로 알린다. */ }
        if (getContext().subject === ctx.subject) host.notify(copy(ok ? 'undone' : 'undoFailed'), { hold: true });
      }
      host.notify(copy('applied'), { hold: true, action: { placement: 'strip', label: t('trash.undo'), run } });
      return true;
    }
    const flow = approval(moveMapLayout.grade, async () => current(op) && await check(view.key) && current(op), execute);
    const button = key => h('button', { type: 'button', class: 'lt-a2ui-button', 'data-step': key,
      'data-variant': key === 'cancel' ? 'borderless' : 'primary', text: t('assist.tool.' + key) });
    const cancel = button('cancel');
    const actions = h('div', { class: 'lt-assist-tool-actions' });
    const body = h('div', { class: 'lt-assist-tool-contents' });
    card = h('section', { class: 'lt-assist-tool', 'data-tool': moveMapLayout.name }, h('strong', { text: title }), body,
      h('p', { class: 'lt-assist-tool-note', text: copy('scope') }), actions);
    cancel.onclick = () => {
      flow.cancel();
      if (flow.stage() === 'cancelled') finish(op, t('assist.card.cancelled'));
    };
    function draw() {
      const step = flow.stage();
      const nextButton = button(step);
      nextButton.onclick = async () => {
        if (!current(op) || nextButton.disabled || !nextButton.isConnected) return;
        nextButton.disabled = true;
        await flow.accept(step);
        if (!current(op)) return;
        if (flow.stage() === 'confirm') draw();
        else if (flow.stage() === 'done') {
          finish(op, copy('applied'));
          close();
        } else finish(op, saveFailed ? copy('saveFailed') : outside() ? copy('overview') : t('assist.tool.stale'));
      };
      actions.replaceChildren(cancel, nextButton);
      if (step === 'confirm') {
        body.append(h('p', { text: names }), diagram(body.ownerDocument, snap, next, title));
        nextButton.focus({ preventScroll: true });
        nextButton.scrollIntoView({ block: 'end' });
      }
    }
    draw();
    store.update(op.message.id, { kind: 'text', text: copy('offer') });
  }

  function ask(question) {
    const ctx = getContext();
    if (ctx.current !== moveMapLayout.screen) return false;
    const intent = mapIntent(question);
    if (!intent || (!intent.blocked && !enabled(ctx))) return false;
    dismiss();
    engine.dismissTool();
    store.add({ role: 'user', kind: 'text', text: question });
    const message = store.add({ role: 'assistant', kind: 'pending', featureId: moveMapLayout.name });
    const op = { message, controller: new AbortController() };
    pending = op;
    store.update(message.id, { stage: 'proposal' });
    void propose(op, ctx, intent).catch(() => finish(op, t('assist.notice.unavailable')));
    return true;
  }
  return { ask, dismiss, busy: () => !!pending && !card, card: () => pending && current(pending) ? card : null };
}
