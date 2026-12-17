// #1375 1단계: 책 화면의 보기 틀. 안내: docs/view-contract.md
//
// 책의 기본 보기(스케치북)는 문서가 뜰 때 book.js·book-extra.js·book-playback.mjs가 스스로 그린다. 그래서 mount는 비어 있고,
// 그 묶음이 창·문서에 건 리스너·관찰자·타이머는 bookScope에 맡겨 destroy 한 번으로 푼다.
// 다른 보기를 고른 문서에서는 startFrameView가 기본 보기를 정리하고 자리를 넘긴다.
const BOOK_SCREEN = 'book';
const BOOK_DEFAULT_VIEW = 'sketchbook';
const bookScope = LT41Views.createScope();
LT41Views.register(BOOK_SCREEN, BOOK_DEFAULT_VIEW, () => ({
  mount() {},
  layout() { applyViewAttr(); if (machineState === 'IDLE' && !document.fullscreenElement) renderSpread(current, null, false); },
  move(ctx, direction) { autoTurn(direction === 'prev' ? 'prev' : 'next'); },
  destroy() { bookScope.destroy(); }
}), { default: true });
addEventListener('DOMContentLoaded', () => {
  window.LT41BookView = LT41Views.startFrameView({ screen: BOOK_SCREEN, host: document.getElementById('bookWrap'), source: LTDEMO, types: globalThis.LT41_MSG });
}, { once: true });
