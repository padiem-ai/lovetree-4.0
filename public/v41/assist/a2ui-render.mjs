// #2501: A2UI v1.0 렌더러 — a2ui-model.mjs가 계산한 표면을 DOM으로 그린다.
// 그리기는 이 파일 한 곳이다. 모양은 assist.css의 lt-a2ui-* 클래스(--lt-* 변수만)가 정한다. 도우미 판·작은 대화창·(나중에) Chat·운영센터가 같은 파일을 쓴다.
// 글은 모두 textContent로만 넣는다(HTML·마크다운·주소를 해석하지 않는다). 이미지는 https 주소만 그림으로 넣는다. 지원하지 않는 컴포넌트는 그리지 않고 onProblem으로만 알린다.
import { createSurfaceStore, childEntries, evaluate, failedChecks, bindingPath, pointerTokens, resolveAction, MAX_RENDER_DEPTH, UNSUPPORTED_COMPONENTS } from './a2ui-model.mjs';

const ICONS = Object.freeze({ check: '✓', close: '×', info: 'ⓘ', warning: '⚠', star: '★', edit: '✎', tag: '#', add: '+', sparkle: '✦' });
const text = (value) => (value === null || value === undefined ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value));

/**
 * onAction(action): 버튼이 눌렸을 때 A2UI `action` 메시지 본문({name, surfaceId, sourceComponentId, timestamp, context})을 받는다.
 * onModel(surfaceId, model): 입력 칸이 모델을 바꿀 때마다 불린다(대화 기록에 칸 상태를 남긴다).
 * onProblem({code, message, surfaceId}): 잘못된 메시지·지원하지 않는 부분.
 */
export function createA2uiRenderer({ document = globalThis.document, onAction = () => {}, onModel = () => {}, onProblem = () => {}, now } = {}) {
  const store = createSurfaceStore({ onProblem });
  const views = new Map(); // surfaceId → { root: HTMLElement, watchers: Set<fn> }
  let serial = 0;
  const nextId = (prefix) => prefix + '-' + (++serial);

  function process(messages) {
    const list = Array.isArray(messages) ? messages : [messages];
    for (const message of list) {
      const done = store.apply(message);
      if (!done) continue;
      if (done.type === 'deleteSurface') { views.delete(done.surfaceId); continue; }
      const view = views.get(done.surfaceId);
      if (!view) continue;
      if (done.type === 'updateComponents') build(done.surfaceId);
      else refresh(done.surfaceId);
    }
  }

  function refresh(surfaceId) {
    const view = views.get(surfaceId);
    if (view) for (const watcher of [...view.watchers]) watcher();
  }

  function build(surfaceId) {
    const surface = store.get(surfaceId);
    let view = views.get(surfaceId);
    if (!view) { view = { root: document.createElement('div'), watchers: new Set() }; view.root.className = 'lt-a2ui'; view.root.dataset.surface = surfaceId; views.set(surfaceId, view); }
    view.watchers.clear();
    view.root.replaceChildren();
    if (!surface?.components.has('root')) return view.root; // root가 올 때까지 기다린다(점진 그리기)
    const ctx = { surface, view, depth: 0 };
    const node = component('root', [], ctx, null);
    if (node) view.root.append(node);
    refresh(surfaceId);
    return view.root;
  }

  function dataCtx(surface, scope, index) {
    return { model: surface.model, scope, index, report: (p) => onProblem({ ...p, surfaceId: surface.id }) };
  }

  function component(id, scope, ctx, index, inline = false) {
    const { surface, view } = ctx;
    const def = surface.components.get(id);
    if (!def) return placeholder();
    if (ctx.depth > MAX_RENDER_DEPTH) { onProblem({ code: 'TOO_DEEP', message: '컴포넌트가 너무 깊어요.', surfaceId: surface.id }); return null; }
    const here = { ...ctx, depth: ctx.depth + 1 };
    const data = () => dataCtx(surface, scope, index);
    const watch = (fn) => { view.watchers.add(fn); fn(); };
    const wrap = (node) => {
      node.classList.add('lt-a2ui-' + def.component.toLowerCase());
      node.dataset.componentId = id;
      if (Number.isFinite(def.weight)) { node.style.setProperty('--lt-a2ui-weight', String(def.weight)); node.dataset.weighted = '1'; }
      const accessibility = def['@accessibility'];
      if (accessibility && typeof accessibility === 'object') {
        watch(() => {
          const label = text(evaluate(accessibility.label, data()));
          if (label) node.setAttribute('aria-label', label); else node.removeAttribute('aria-label');
          const description = text(evaluate(accessibility.description, data()));
          if (description) node.setAttribute('aria-description', description); else node.removeAttribute('aria-description');
          if (accessibility.live === 'polite' || accessibility.live === 'assertive') node.setAttribute('aria-live', accessibility.live);
          if (evaluate(accessibility.hidden, data()) === true) node.setAttribute('aria-hidden', 'true'); else node.removeAttribute('aria-hidden');
        });
      }
      return node;
    };
    const el = (tag, className) => { const node = document.createElement(tag); if (className) node.className = className; return node; };
    const kids = (container) => {
      const draw = () => {
        const entries = childEntries(def.children, data());
        container.replaceChildren(...entries.map((entry) => component(entry.id, entry.scope, here, entry.index)).filter(Boolean));
      };
      let signature = '';
      watch(() => {
        const next = JSON.stringify(childEntries(def.children, data()).map((entry) => entry.id + '@' + entry.scope.join('/')));
        if (next !== signature) { signature = next; draw(); }
      });
    };

    switch (def.component) {
      case 'Text': {
        const node = wrap(el(inline ? 'span' : 'p'));
        node.dataset.variant = def.variant === 'caption' ? 'caption' : 'body';
        watch(() => { node.textContent = text(evaluate(def.text, data())); });
        return node;
      }
      case 'Image': {
        // #2521 2단계 B 후보 썸네일: https 주소만 그림으로 넣는다(서버가 이미 공개 썸네일로 거른 값을 내려준다).
        const node = wrap(el('img'));
        node.loading = 'lazy';
        node.referrerPolicy = 'no-referrer';
        watch(() => {
          const url = text(evaluate(def.url, data()));
          const src = /^https:/i.test(url) ? url : '';
          node.alt = text(evaluate(def.description, data()));
          if (src) { if (node.getAttribute('src') !== src) node.src = src; }
          else node.removeAttribute('src');
        });
        return node;
      }
      case 'Icon': {
        const node = wrap(el('span'));
        node.setAttribute('aria-hidden', 'true');
        watch(() => { node.textContent = ICONS[text(evaluate(def.name, data()))] || ''; });
        return node;
      }
      case 'Row': case 'Column': case 'List': {
        const node = wrap(el('div'));
        if (def.component === 'List') node.dataset.direction = def.direction === 'horizontal' ? 'horizontal' : 'vertical';
        if (def.justify) node.dataset.justify = String(def.justify);
        if (def.align) node.dataset.align = String(def.align);
        if (def.component === 'List') node.setAttribute('role', 'list');
        kids(node);
        return node;
      }
      case 'Card': {
        const node = wrap(el('div'));
        const child = typeof def.child === 'string' ? component(def.child, scope, here, index) : null;
        if (child) node.append(child);
        return node;
      }
      case 'Divider': {
        const node = wrap(el('hr'));
        node.dataset.axis = def.axis === 'vertical' ? 'vertical' : 'horizontal';
        return node;
      }
      case 'Button': {
        const node = wrap(el('button'));
        node.type = 'button';
        if (def.variant === 'primary' || def.variant === 'borderless') node.dataset.variant = def.variant;
        const child = typeof def.child === 'string' ? component(def.child, scope, here, index, true) : null;
        if (child) node.append(child);
        node.addEventListener('click', () => {
          if (node.disabled) return;
          const action = resolveAction(def.action, data(), { surfaceId: surface.id, sourceComponentId: id, now });
          if (action) onAction(action);
        });
        if (!Array.isArray(def['@checks']) || !def['@checks'].length) return node;
        // 안내를 단추 밖에 두어 비활성 단추의 흐림이나 누름 영역에 영향을 받지 않게 한다.
        const hint = el('p', 'lt-a2ui-text lt-a2ui-button-hint');
        hint.id = nextId('lt-a2ui-button-hint');
        hint.dataset.variant = 'caption';
        hint.setAttribute('role', 'status');
        node.setAttribute('aria-describedby', hint.id);
        watch(() => {
          const failed = failedChecks(def, data());
          node.disabled = failed.length > 0;
          const message = failed.filter(Boolean).join(' ');
          if (hint.textContent !== message) hint.textContent = message;
          hint.hidden = !message;
        });
        const fragment = document.createDocumentFragment();
        fragment.append(node, hint);
        return fragment;
      }
      case 'CheckBox': {
        const node = wrap(el('label'));
        const input = el('input');
        input.type = 'checkbox';
        const label = el('span', 'lt-a2ui-label');
        node.append(input, label);
        const path = bindingPath(def.value);
        watch(() => { label.textContent = text(evaluate(def.label, data())); input.checked = evaluate(def.value, data()) === true; });
        input.addEventListener('change', () => { if (path) write(surface, path, scope, input.checked); });
        return node;
      }
      case 'ChoicePicker': {
        const node = wrap(el('fieldset'));
        const single = def.variant === 'mutuallyExclusive';
        node.dataset.display = def.displayStyle === 'chips' ? 'chips' : 'checkbox';
        const legend = el('legend', 'lt-a2ui-label');
        const group = el('div', 'lt-a2ui-options');
        node.append(legend, group);
        const name = nextId('lt-a2ui-choice');
        const options = (Array.isArray(def.options) ? def.options : []).filter((option) => option && typeof option.value === 'string');
        const inputs = options.map((option) => {
          const row = el('label', 'lt-a2ui-option');
          const input = el('input');
          input.type = single ? 'radio' : 'checkbox';
          if (single) input.name = name;
          input.value = option.value;
          const caption = el('span');
          row.append(input, caption);
          group.append(row);
          return { input, caption, option };
        });
        const path = bindingPath(def.value);
        watch(() => {
          legend.textContent = text(evaluate(def.label, data()));
          const selected = new Set(Array.isArray(evaluate(def.value, data())) ? evaluate(def.value, data()) : []);
          for (const { input, caption, option } of inputs) { caption.textContent = text(evaluate(option.label, data())); input.checked = selected.has(option.value); }
        });
        group.addEventListener('change', () => {
          if (!path) return;
          write(surface, path, scope, inputs.filter(({ input }) => input.checked).map(({ option }) => option.value));
        });
        return node;
      }
      case 'TextField': {
        const node = wrap(el('label'));
        const caption = el('span', 'lt-a2ui-label');
        const long = def.variant === 'longText';
        const input = el(long ? 'textarea' : 'input');
        if (!long) input.type = def.variant === 'number' ? 'number' : def.variant === 'obscured' ? 'password' : 'text';
        else input.rows = 4;
        const problems = el('span', 'lt-a2ui-problem');
        problems.setAttribute('role', 'status');
        node.append(caption, input, problems);
        const path = bindingPath(def.value);
        watch(() => {
          caption.textContent = text(evaluate(def.label, data()));
          const placeholder = text(evaluate(def.placeholder, data()));
          if (placeholder) input.placeholder = placeholder;
          const value = text(evaluate(def.value, data()));
          if (input.value !== value) input.value = value;
          const failed = failedChecks(def, data()).filter(Boolean);
          problems.textContent = failed.join(' ');
          input.toggleAttribute('aria-invalid', failed.length > 0);
        });
        input.addEventListener('input', () => { if (path) write(surface, path, scope, def.variant === 'number' && input.value !== '' ? Number(input.value) : input.value); });
        return node;
      }
      default: {
        onProblem({ code: UNSUPPORTED_COMPONENTS.includes(def.component) ? 'UNSUPPORTED_COMPONENT' : 'UNKNOWN_COMPONENT', message: def.component + ' 컴포넌트는 그리지 않아요.', surfaceId: surface.id });
        return null;
      }
    }
  }

  function placeholder() { const node = document.createElement('span'); node.hidden = true; return node; }

  // 입력 칸의 값을 모델에 쓰고(두 방향 묶기) 같은 모델을 읽는 칸을 모두 다시 계산한다. 써진 모델은 onModel로 알린다.
  function write(surface, path, scope, value) {
    store.setValue(surface.id, pointerTokens(path, scope), value);
    refresh(surface.id);
    onModel(surface.id, structuredClone(store.model(surface.id)));
  }

  return {
    process,
    has: (surfaceId) => store.has(surfaceId),
    /** 표면의 DOM 뿌리. 없으면 지금 만든다. 한 번에 한 곳에만 붙는다(다른 곳에 붙이면 옮겨 간다). */
    element(surfaceId) {
      if (!store.has(surfaceId)) return null;
      const view = views.get(surfaceId);
      if (view) return view.root;
      return build(surfaceId);
    },
    model: (surfaceId) => store.model(surfaceId),
    remove(surfaceId) { store.delete(surfaceId); views.delete(surfaceId); }
  };
}
