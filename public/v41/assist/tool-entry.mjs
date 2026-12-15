import { openCoverPicker } from '../shell/cover-picker.mjs';

// 판 안의 보이는 입구만 쓴다. 읽음·공개·보기 범위 저장·다른 사이트로 이어질 수 있으면 초점만 준다.
const entries = {
  media: '#media-change-toggle', refine: '#quick-refine, #quick-saved-refine', new_share: '#share-start-new',
  asset: '.asset-card-open', news: '[data-news-tree]', duplicate: '#video-dup-view',
  scout: '#scout-duplicate-open', imported: '.bmi-done-actions button.primary',
  share: '#share-menu', share_link: '#share-current-open',
  visit_tree: '[data-community-action="visit-tree-save"]', visit_moment: '[data-community-action="visit-moment-save"]',
  reply: '.community-reply-open', related: '.moments-preview-link',
  reaction: '[data-community-action="reaction"]', feed_add: '.moments-rail-button[data-assist-open="add"]',
  feed_tree: '.moments-rail-button[data-assist-open="tree"]',
  find: '#assist-panel button[data-feature="find"]',
  scenes: '.scene-picks-toggle', parent: '#parent-target', record: '.community-preview-start',
  resize: '#assist-panel .lt-assist-size', suggestions: '#assist-panel .lt-assist-suggest-open',
  fold: '#assist-panel .lt-assist-suggest-fold', owner_all: '.community-owner-all',
  connection: '#connections button', results: '.find-other-results', editor_expand: '.moment-media-expand',
  updates_back: '[data-updates-back]', updates_page: '[data-updates-page]', updates_expand: '[data-updates-expand]',
  share_past: '.share-past summary', shares_more: '.share-more', import_more: '.bmi-done-actions button:nth-child(2)',
  exit: '.lt-visit-exit', person_more: '.person-more', owner_back: '.moments-owner-return',
  favorite_more: '.community-favorites-list [data-assist-open="more"]', comments_more: '.community-comments > button.community-mini',
  note: '.moments-note', clear_news: '#my-news-filter-clear', read_more: '#assist-read-panel .updates-surface > button'
};
const focusOnly = new Set(['parent', 'record', 'results', 'updates_page', 'updates_expand', 'updates_back', 'exit', 'import_more',
  'refine', 'new_share', 'share', 'share_link', 'news', 'duplicate', 'scout', 'imported', 'owner_back']);
const screens = ['home', 'explore', 'settings', 'shelf', 'tree', 'board', 'book', 'map', 'moment'];
export const entryTools = [
  { name: 'open_panel_entry', screens, choices: { action: Object.keys(entries) },
    description: '열린 판에서 내 파일·답글·반응 선택·관련 트리·담기·찾기로 이동합니다. 공개나 입력 폐기가 이어지는 입구에서는 멈춥니다.' },
  { name: 'open_cover_picker', screens: ['tree', 'board', 'book', 'map', 'moment'],
    target: 'current_tree', owned: true, description: '지금 트리의 표지 선택 판을 엽니다. 표지는 바꾸지 않습니다.' }
];

export function runEntry(ctx, name, { action }, target) {
  const doc = ctx.$('view')?.ownerDocument;
  if (!doc) return false;
  const modal = doc.querySelector('dialog:modal');
  if (name === 'open_cover_picker') {
    const state = ctx.member?.snapshot?.();
    if (modal || !state?.owned || !state.writable || state.dirty || ctx.source !== 'server' ||
        !target?.treeId || target.treeId !== ctx.stateSelection?.().treeId) return false;
    return openCoverPicker({ treeId: target.treeId, getModel: () => ctx.model,
      getMember: () => ctx.member, notify: ctx.notify });
  }
  if (name !== 'open_panel_entry' || !Object.hasOwn(entries, action)) return false;
  const scope = modal || doc;
  const choices = [...scope.querySelectorAll(entries[action])].filter(el => !el.hidden && !el.inert && !el.disabled &&
    el.isConnected !== false && !el.closest('[hidden],[inert],[aria-hidden="true"]') && el.getAttribute('aria-disabled') !== 'true' &&
    el.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) !== false);
  const [button] = choices;
  if (!button) return false;
  if (focusOnly.has(action) || choices.length > 1) {
    button.focus();
    return doc.activeElement === button;
  }
  if (action === 'reaction') {
    // 보통 클릭은 공감을 저장한다. 메뉴를 펼치는 우클릭만 전달한다.
    return !button.dispatchEvent(new doc.defaultView.MouseEvent('contextmenu', { cancelable: true, bubbles: true }));
  }
  button.click();
  return true;
}
