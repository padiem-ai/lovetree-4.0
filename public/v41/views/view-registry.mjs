// #1375 1단계: 보기 등록·선택 규칙은 view-registry.js 한 벌에 있다(클래식 스크립트 화면도 같은 파일을 읽는다).
// 모듈들은 이 파일을 통해서만 그 한 벌을 쓴다 — 규칙이 두 벌로 갈라지지 않게.
import './view-registry.js';

const views = globalThis.LT41Views;

export const registerView = views.register;
export const viewNames = views.names;
export const defaultViewName = views.defaultName;
export const chooseView = views.choose;
export const selectView = views.select;
export const createView = views.create;
export const createViewScope = views.createScope;
export const frameActions = views.frameActions;
export const frameContext = views.frameContext;
export const startFrameView = views.startFrameView;
