// #1375 1단계: 보드 화면의 보기 틀. 안내: docs/view-contract.md
//
// 보드의 기본 보기(핀보드)는 문서가 뜰 때 board-*.js 묶음이 스스로 그린다. 그래서 mount는 비어 있고,
// 묶음이 창·문서에 건 리스너·관찰자·타이머는 boardScope에 맡겨 destroy 한 번으로 푼다.
// 다른 보기를 고른 문서에서는 startFrameView가 기본 보기를 정리하고 자리를 넘긴다.
const BOARD_SCREEN = 'board';
const BOARD_DEFAULT_VIEW = 'pinboard';
const boardScope = LT41Views.createScope();
LT41Views.register(BOARD_SCREEN, BOARD_DEFAULT_VIEW, () => ({
  mount() {},
  layout() { boardResize(); },
  move(ctx, direction) { chooseNext(direction === 'prev' ? 'prev' : 'next'); },
  destroy() { boardScope.destroy(); }
}), { default: true });
addEventListener('DOMContentLoaded', () => {
  window.LT41BoardView = LT41Views.startFrameView({ screen: BOARD_SCREEN, host: document.getElementById('viewport'), source: LTDEMO, types: globalThis.LT41_MSG });
}, { once: true });
