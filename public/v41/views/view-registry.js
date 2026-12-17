// #1375 1단계: 화면별 보기를 등록하고 고르는 한 곳.
//
// 보기는 '그리는 부분'만 맡는다. 화면 공용 코드가 순간·트리 데이터와 공용 동작(열기·담기·뒤로 가기·순간 추가)을
// ctx로 넘기고, 보기는 mount·layout·move·destroy 네 가지 약속만 지킨다(서재 #1376과 같은 약속).
// 보기는 저장·방문 기록·주소·메시지 전송을 직접 하지 않는다 — 필요한 일은 ctx의 공용 동작을 부른다.
//
// 규칙은 이 파일 한 벌뿐이다. 클래식 스크립트 화면(보드·책)은 이 파일을 <script>로 읽고,
// 모듈 화면은 view-registry.mjs를 통해 같은 한 벌을 쓴다(frame-messages.js와 같은 방식).
// 안내: docs/view-contract.md
(function () {
  'use strict';
  if (globalThis.LT41Views) return;

  const NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
  const screens = new Map();

  function screenOf(screen) {
    const key = String(screen || '');
    if (!NAME.test(key)) throw new TypeError('화면 이름은 영문 소문자 kebab-case여야 합니다: ' + key);
    let entry = screens.get(key);
    if (!entry) {
      entry = { factories: new Map(), fallback: '', selected: '' };
      screens.set(key, entry);
    }
    return entry;
  }

  // 화면별 등록. 처음 등록한 보기가 그 화면의 기본 보기다(default: true로 바꿀 수 있다).
  function register(screen, name, factory, options) {
    const key = String(name || '');
    if (!NAME.test(key)) throw new TypeError('보기 이름은 영문 소문자 kebab-case여야 합니다: ' + key);
    if (typeof factory !== 'function') throw new TypeError('보기는 만드는 함수로 등록합니다: ' + key);
    const entry = screenOf(screen);
    entry.factories.set(key, factory);
    if (!entry.fallback || options?.default === true) entry.fallback = key;
    return key;
  }

  const names = (screen) => [...screenOf(screen).factories.keys()];
  const defaultName = (screen) => screenOf(screen).fallback;

  // 화면별 선택. 순서: 화면이 넘긴 이름(이미 있는 설정값) → 이 문서에서 고른 이름 → 기본 보기.
  // 모르는 이름은 기본 보기로 돌아간다. 여기서는 아무것도 저장하지 않는다.
  function choose(screen, wanted) {
    const entry = screenOf(screen);
    if (wanted && entry.factories.has(String(wanted))) return String(wanted);
    if (entry.selected && entry.factories.has(entry.selected)) return entry.selected;
    return entry.fallback;
  }

  // 이 문서에서 쓸 보기를 정한다(기억은 문서가 살아 있는 동안만). 빈 값이면 기본으로 되돌린다.
  function select(screen, name) {
    const entry = screenOf(screen);
    entry.selected = name ? String(name) : '';
    return choose(screen);
  }

  // 보기가 건 타이머·관찰자·리스너를 한꺼번에 푸는 묶음. 보기는 mount(ctx, scope)에서 받는다.
  function createScope() {
    const cleanups = [];
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    let done = false;
    const track = (cleanup) => {
      if (typeof cleanup !== 'function') return cleanup;
      if (done) { try { cleanup(); } catch { /* 정리는 끝까지 간다 */ } return cleanup; }
      cleanups.push(cleanup);
      return cleanup;
    };
    return {
      get signal() { return controller ? controller.signal : undefined; },
      get destroyed() { return done; },
      track,
      on(target, type, handler, options) {
        if (!target || done) return;
        target.addEventListener(type, handler, options);
        track(() => target.removeEventListener(type, handler, options));
      },
      timeout(callback, ms) {
        const id = setTimeout(callback, ms);
        track(() => clearTimeout(id));
        return id;
      },
      interval(callback, ms) {
        const id = setInterval(callback, ms);
        track(() => clearInterval(id));
        return id;
      },
      frame(callback) {
        const id = requestAnimationFrame(callback);
        track(() => cancelAnimationFrame(id));
        return id;
      },
      observe(observer, ...args) {
        observer.observe(...args);
        track(() => observer.disconnect());
        return observer;
      },
      destroy() {
        if (done) return;
        done = true;
        controller?.abort();
        while (cleanups.length) {
          try { cleanups.pop()(); } catch { /* 하나가 실패해도 나머지를 푼다 */ }
        }
      }
    };
  }

  // 보기 하나를 새로 만든다. 부를 때마다 새 인스턴스다(상태를 다른 문서·다른 화면과 나누지 않는다).
  function create(screen, wanted) {
    const entry = screenOf(screen);
    const name = choose(screen, wanted);
    const factory = entry.factories.get(name);
    if (!factory) throw new Error('등록된 보기가 없습니다: ' + screen);
    const base = factory() || {};
    let ctx = null;
    let scope = null;
    const release = () => {
      const held = scope;
      scope = null;
      try { if (held) base.destroy?.(); } finally { held?.destroy(); }
    };
    return {
      screen: String(screen),
      name,
      get mounted() { return !!scope; },
      mount(next) {
        release();
        ctx = next;
        scope = createScope();
        return base.mount?.(ctx, scope);
      },
      layout(next) {
        if (next !== undefined) ctx = next;
        return base.layout?.(ctx);
      },
      move(direction) {
        return base.move?.(ctx, direction);
      },
      // 화면 공용 코드가 보기에 부탁하는 일(예: 움직임 멈추기). 보기에 그 일이 없으면 아무 일도 없다.
      request(what, ...args) {
        const handler = base.requests?.[what];
        return typeof handler === 'function' ? handler(...args) : undefined;
      },
      destroy() {
        release();
      }
    };
  }

  // 프레임 화면(트리·보드·책)의 공용 동작. 셸에 이미 있는 길만 부른다 —
  // 열기 = 책으로 열기, 담기 = 새 순간 쓰기, 순간 추가 = 그 트리(그 순간 다음)에 잇기, 뒤로 가기 = 방문 기록 한 칸.
  function frameActions({ source, types, send, back }) {
    const post = send || ((message) => parent.postMessage(message, location.origin));
    const treeOf = (item) => item?.treeId || source?.treeId || '';
    return {
      open(item) { if (item?.id != null) post({ type: types.openBook, treeId: treeOf(item), id: item.id }); },
      collect() { post({ type: types.write, mode: 'new' }); },
      add(item) { post({ type: types.write, mode: 'add', treeId: treeOf(item), ...(item?.id != null ? { parentId: item.id } : {}) }); },
      back() { (back || (() => history.back()))(); }
    };
  }

  // 프레임 화면의 ctx. 데이터는 runtime.js가 만든 화면 데이터(source = window.LTDEMO)를 그대로 가리킨다(복사하지 않는다).
  function frameContext({ screen, host, source, types, display = {}, send, back, actions = {} }) {
    const tree = {
      get id() { return source.treeId; },
      get title() { return source.title; },
      get moments() { return source.moments; },
      get edges() { return source.edges; },
      get paths() { return source.paths; }
    };
    return {
      screen: String(screen),
      host,
      data: {
        moments: source.moments,
        trees: [tree],
        tree,
        get selected() { return source.get?.(); },
        get readOnly() { return !!source.readOnly; },
        get source() { return source.source; }
      },
      display,
      actions: { ...actions, ...frameActions({ source, types, send, back }) }
    };
  }

  // 문서가 뜰 때 스크립트 묶음이 스스로 그리는 화면(보드·책)에 보기를 붙인다.
  // 기본 보기를 고른 문서에서는 아무것도 달라지지 않는다(기본 보기는 이미 그려져 있다).
  // 다른 보기를 고른 문서에서만 기본 보기를 정리하고(destroy), 기본 보기가 그린 것을 화면에서 치운 뒤 고른 보기에 자리를 넘긴다.
  function startFrameView({ screen, wanted, host, source, types, display }) {
    const context = (place) => frameContext({ screen, host: place, source, types, display });
    const base = create(screen, defaultName(screen));
    base.mount(context(host));
    if (choose(screen, wanted) === base.name) return base;
    base.destroy();
    const doc = host.ownerDocument;
    const off = doc.createElement('div');
    off.hidden = true;
    off.setAttribute('data-view-off', base.name);
    off.append(...[...doc.body.children].filter((node) => node.tagName !== 'SCRIPT'));
    const place = doc.createElement('div');
    place.setAttribute('data-view-host', String(screen));
    doc.body.append(off, place);
    const view = create(screen, wanted);
    view.mount(context(place));
    return view;
  }

  globalThis.LT41Views = Object.freeze({ register, names, defaultName, choose, select, create, createScope, frameActions, frameContext, startFrameView });
})();
