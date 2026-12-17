// #790 화면마다 브라우저 탭 제목(document.title)이 화면 언어를 따르게 하는 한 벌.
// 제목 글은 i18n 사전의 *.docTitle(첫 여정은 journey.pageTitle)에만 둔다.
import { t } from '../i18n/index.mjs';

export const DOC_TITLE_KEYS = Object.freeze({
  home: 'home.docTitle',
  shelf: 'shelf.docTitle',
  tree: 'tree.docTitle',
  board: 'board.docTitle',
  book: 'book.docTitle',
  map: 'map.docTitle',
  graph: 'graph.docTitle',
  journey: 'journey.pageTitle',
  explore: 'explore.docTitle',
  visit: 'visit.docTitle',
  settings: 'settings.docTitle'
});

const FILE_TITLE_KEYS = Object.freeze({
  'src064-orbit.html': DOC_TITLE_KEYS.home,
  'track32-bookshelf.html': DOC_TITLE_KEYS.shelf,
  'track61-tree.html': DOC_TITLE_KEYS.tree,
  'track58-pinboard.html': DOC_TITLE_KEYS.board,
  'track59-sketchbook.html': DOC_TITLE_KEYS.book,
  'track56-network.html': DOC_TITLE_KEYS.map,
  'track60-graph.html': DOC_TITLE_KEYS.graph,
  'first-journey.html': DOC_TITLE_KEYS.journey
});

export function docTitleKeyFor({ file = 'src064-orbit.html', visiting = false, exploring = false, settingsOpen = false } = {}) {
  if (settingsOpen) return DOC_TITLE_KEYS.settings;
  if (exploring) return DOC_TITLE_KEYS.explore;
  if (visiting) return DOC_TITLE_KEYS.visit;
  return FILE_TITLE_KEYS[file] || DOC_TITLE_KEYS.home;
}

export function docTitleText(state = {}) {
  const key = docTitleKeyFor(state);
  const text = t(key);
  return text && text !== key ? text : '';
}

export function applyDocumentTitle(doc, state = {}) {
  const text = docTitleText(state);
  if (doc && text && doc.title !== text) doc.title = text;
  return text;
}
