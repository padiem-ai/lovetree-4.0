// 셸의 화면 목록·경로 선택·테마 대상 계산 (#231 1-B ①).
// 2026-11-08 리팩터링: 동작·겉모습 변경 0. `shell.mjs:214`에 있던 경로 선택을 이 파일 하나로 모은다.
// 1.5단계에서 안쪽 화면 두 벌(design/views/·views/)을 한 벌로 합쳤다(⑥). 화면 경로를 만드는 곳은 여기 하나뿐이다.
// 이름은 그대로 둔다(시험·postdeploy가 화면 파일 이름으로 판정한다).
import { t } from '../i18n/index.mjs';

export const screens = [
  ['home', 'src064-orbit.html', '첫 화면'],
  ['shelf', 'track32-bookshelf.html', '서재'],
  ['tree', 'track61-tree.html', '트리'],
  ['book', 'track59-sketchbook.html', '책'],
  ['board', 'track58-pinboard.html', '보드'],
  ['network', 'track56-network.html', '지도'],
  // #627 3단계: 그래프 보기 — 지금은 주소로만 연다(#my/graph). 메뉴 단추는 붙이지 않았다(회차 진행 중).
  ['graph', 'track60-graph.html', '그래프 보기']
];

export const screenForView = view => screens.find(screen => screen[0] === view) || screens[0];
// #2608: 화면 이름의 사전 키(이미 쓰는 이름 키를 재사용하고, 없는 것만 새 키로 둔다).
const SCREEN_TITLE_KEYS = { home: 'shell.screenHome', shelf: 'header.homeShelf', tree: 'shell.tree', book: 'header.book', board: 'tree.panel.board', network: 'tree.panel.map', graph: 'shell.screenGraph' };
export const viewForFile = file => screens.find(screen => screen[1] === file)?.[0] || 'home';
export const screenTitle = file => {
  const screen = screens.find(item => item[1] === file);
  if (!screen) return '';
  // #2608: 화면 이름은 화면 언어를 따른다(사전이 없으면 지금의 한국어 이름 그대로).
  const key = SCREEN_TITLE_KEYS[screen[0]];
  const text = key ? t(key) : '';
  return text && text !== key ? text : screen[2];
};

// 테마는 화면마다 다르게 칠한다(2026-11-08 정원 2단계). 첫 화면·첫 여정·내 트리·책만 정원을 받고
// 나머지 안쪽 화면은 밤으로 고정된다.
export function themedViewFor(file) {
  if (file === 'src064-orbit.html') return 'home';
  if (file === 'first-journey.html') return 'journey';
  if (file === 'track32-bookshelf.html') return 'shelf';
  if (file === 'track61-tree.html') return 'tree';
  if (file === 'track59-sketchbook.html') return 'book';
  if (file === 'track58-pinboard.html') return 'board';
  if (file === 'track56-network.html') return 'network';
  if (file === 'track60-graph.html') return 'graph';
  return 'inner';
}

// 안쪽 화면 경로: 예시 감상도 실제 기록도 같은 한 벌(/v41/views/)을 쓴다(#231 1.5단계 ⑥).
// 두 벌을 한 벌로 합쳤으므로 source에 따라 경로를 가르지 않는다.
// 그래프 화면만 views/graph/ 아래에 있다(#713). 파일 이름(시험·postdeploy 판정 키)은 'track60-graph.html' 그대로 두고
// 주소를 만들 때만 하위 폴더를 붙인다 — 빠뜨리면 없는 주소를 배포가 4.0 첫 화면으로 되돌려 준다(2026-11-16 보고).
const VIEW_SUBDIRS = { 'track60-graph.html': 'views/graph/' };
export function screenUrl(file, source, origin) {
  const path = file === 'src064-orbit.html' ? 'home.html' : (VIEW_SUBDIRS[file] || 'views/') + file;
  return new URL('/v41/' + path, origin).href;
}

// 배포 주소(Cloudflare Pages)는 views/track59-sketchbook.html 요청을 .html 없는 주소로 308 되돌린다.
// 안쪽 문서가 실제로 가진 주소(document.URL·location.href)와 우리가 연 주소(screenUrl)를 견줄 때
// 이 차이는 같은 화면으로 본다. 쿼리와 해시는 그대로 견준다.
export function sameScreenUrl(actual, opened) {
  try {
    const bare = value => {
      const url = new URL(value);
      return url.origin + url.pathname.replace(/\.html$/, '') + url.search + url.hash;
    };
    return bare(actual) === bare(opened);
  } catch {
    return actual === opened;
  }
}
