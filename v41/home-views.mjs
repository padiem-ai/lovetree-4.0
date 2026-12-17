// #1375 1단계: 첫 화면의 보기 등록. 고르는 규칙은 공용 한 곳(public/v41/views/view-registry)에 있다.
// 새 시안 보기는 이 파일에 registerView 한 줄을 더하고, 그리는 코드는 보기 파일에 둔다(docs/view-contract.md).
import { registerView, createView, viewNames } from '../public/v41/views/view-registry.mjs';

export const HOME_SCREEN = 'home';
export const HOME_DEFAULT_VIEW = 'orbit';

// 기본 보기(궤도) — 지금 첫 화면 그대로다. 그리는 코드는 v41/home.js의 mountHomeOrbit(궤도와 그 위에 얹는 창·안내·차림)이고,
// 여기서는 보기 약속(mount·layout·move·destroy)에 맞춰 감싸기만 한다. 궤도는 크기 변화를 스스로 따라가므로 layout·move는 비어 있다.
export function orbitHomeView(mountHomeOrbit) {
  return function create() {
    let handle = null;
    return {
      mount(ctx, scope) { handle = mountHomeOrbit(ctx, scope) || null; },
      layout() {},
      move() {},
      get requests() { return handle?.requests || null; },
      destroy() { handle = null; }
    };
  };
}

export function registerHomeViews({ orbit }) {
  registerView(HOME_SCREEN, HOME_DEFAULT_VIEW, orbitHomeView(orbit), { default: true });
}

// 공용 동작 네 가지(열기·담기·순간 추가·뒤로 가기)를 첫 화면의 기존 길에 잇는다. 보기는 이것만 부른다.
// item은 ctx.data에서 받은 순간 그대로다(id·treeId, 공개 카드는 source·shareId).
export function homeViewActions({ actions, history, openShared, back }) {
  return {
    ...actions,
    history,
    // 열기: 공개 카드는 공유 주소로, 내 순간은 기억책으로.
    open(item) {
      if (item?.source === 'public') { openShared(item); return; }
      actions.openMine(item?.treeId, item?.id);
    },
    // 담기: 새 순간 쓰기 창.
    collect() { actions.requestMoment('new'); },
    // 순간 추가: 고른 순간 다음에 잇는 쓰기 창(item 없이 부르면 지금 트리에 잇는다).
    add(item) { actions.requestMoment('add', item?.treeId, item?.id); },
    // 뒤로 가기: 첫 화면 방문 기록 한 벌을 그대로 쓴다.
    back() { back(); }
  };
}

// 보기가 받는 것(입력: 순간·트리 데이터 / 동작: 공용 코드 호출). 보기는 이 밖의 것을 직접 읽거나 보내지 않는다.
export function homeViewContext({ host, trees, moments, examples, momentList, recent, cardsKind, signedIn, readOnly, display, actions }) {
  return {
    screen: HOME_SCREEN,
    host,
    data: {
      // moments: 이 화면이 지금 보여 주는 순간(카드) 한 줄 목록. trees: 그 순간이 든 트리 묶음.
      moments: Array.isArray(moments) ? moments : [],
      trees: Array.isArray(trees) ? trees : [],
      examples: Array.isArray(examples) ? examples : [],
      momentList: momentList || null,
      recent: recent || null,
      cardsKind: cardsKind || '',
      signedIn: signedIn === true,
      readOnly: readOnly === true
    },
    display: { ...(display || {}) },
    actions
  };
}

export const homeViewNames = () => viewNames(HOME_SCREEN);
export const createHomeView = (name) => createView(HOME_SCREEN, name);
