// 둘러보기는 프레임이 아닌 셸 안의 비모달 판이다. 숨은 탭은 조작하지 않는다.
import { readPanel } from './tool-open-read.mjs';

const tool = (name, description, choices = {}) => ({ name, description, screens: ['explore'], choices });
export const exploreTools = [
  tool('select_explore_tab', '둘러보기에서 트리 또는 순간 탭을 엽니다.', { tab: ['trees', 'moments'] }),
  tool('open_search', '둘러보기 트리 검색 칸을 엽니다.'),
  tool('search_explore', '둘러보기 트리 검색 칸에 직접 입력한 말로 찾습니다. 비어 있으면 입력 칸을 엽니다.'),
  tool('open_favorites', '둘러보기의 즐겨찾기 판을 엽니다.'),
  { ...tool('open_public_visit', '고른 공개 트리의 방문 화면을 엽니다.'), target: 'tree' },
  { ...tool('open_public_owner', '고른 공개 트리에서 만든 사람의 페이지로 이동합니다.'), target: 'tree' },
  { ...tool('read_comments', '고른 공개 트리의 댓글 목록을 화면에서만 봅니다.'), target: 'tree' },
  { ...tool('read_moment_comments', '고른 공개 순간의 댓글 목록을 화면에서만 봅니다.'), target: 'moment' },
  tool('set_explore_sort', '공개 트리를 최신순 또는 인기순으로 봅니다.', { sort: ['newest', 'popular'] }),
  tool('open_explore_panel', '전체·팔로우·인기 무대·즐겨찾기·범위·표시 선택 또는 현재 순간의 메뉴·방문·보기 도구를 엽니다.',
    { action: ['more', 'stages', 'scope', 'region', 'display', 'all_trees', 'following', 'favorite_trees', 'artist_list',
      'tree_picker', 'owner', 'visit', 'person', 'size', 'info', 'restart', 'menu'] }),
  tool('step_explore_moment', '둘러보기의 이전 순간이나 다음 순간으로 이동합니다.', { direction: ['previous', 'next'] }),
  tool('set_explore_moment_playback', '둘러보기 순간의 소리를 전환하거나 자동 넘김 선택 단추로 이동합니다.',
    { action: ['auto_next', 'sound'] }),
  { ...tool('open_explore_moment', '옆 미리보기에서 고른 공개 순간을 엽니다.'), target: 'moment' },
  { ...tool('open_same_moment', '지금 보는 공개 순간과 같은 순간이 있는 트리 목록을 엽니다.'), target: 'moment' },
];

function focus(el) {
  if (!el?.focus || el.disabled || el.hidden || el.checkVisibility?.() === false) return false;
  el.focus();
  return true;
}

function expand(el, click) {
  if (!el || el.disabled || el.hidden || el.parentElement?.hidden) return false;
  return el.getAttribute?.('aria-expanded') === 'true' || el?.parentElement?.open === true || click(el);
}

function explorePanel(root, action, click) {
  const find = selector => root.querySelector(selector);
  switch (action) {
    case 'more': return click(find('#community-more'));
    case 'all_trees': case 'following': {
      const scope = find('.community-tree-scope');
      if (!scope || scope.hidden) return false;
      const choices = scope.querySelectorAll('.community-tree-scope-option');
      return choices.length === 2 && click(choices[action === 'following' ? 1 : 0]);
    }
    case 'favorite_trees': case 'artist_list': {
      const favorites = find('#community-favorites');
      if (!favorites) return false;
      if (!favorites.open) click(find('.community-favorites-toggle'));
      if (!favorites.open) return false;
      const tabs = favorites.querySelectorAll('.community-favorites-tab');
      if (tabs.length !== 2) return false;
      if (action === 'favorite_trees') return click(tabs[1]);
      if (!find('.community-favorites-add') || find('.community-favorites-add').hidden) click(tabs[0]);
      return click(find('.community-favorites-add'));
    }
    case 'stages': {
      const stages = find('#community-popular-stages');
      if (!stages?.scrollIntoView || stages.hidden) return false;
      stages.scrollIntoView({ block: 'nearest' });
      return true;
    }
    case 'scope': return expand(find('.community-tree-scope-trigger'), click);
    case 'region': return expand(find('.community-region-trigger'), click);
    case 'display': {
      // 모양을 고르는 순간 기기에 저장되므로 목록만 연다.
      const mobile = find('.community-discover-view-menu-button');
      return mobile && mobile.checkVisibility?.() !== false ? expand(mobile, click)
        : focus(find('.community-discover-view-button'));
    }
    default: return false;
  }
}

function search(root, submit, click) {
  const query = root.querySelector('#community-query');
  const form = root.querySelector('#community-search-form');
  if (!form || !query || query.disabled) return false;
  if (!submit || form.hidden || !query.value.trim()) return click(root.querySelector('.community-search-toggle'));
  if (!form.requestSubmit || !form.onsubmit) return false;
  form.requestSubmit();
  return true;
}

function runMoments(ctx, root, name, args, target, click) {
  const panel = root.querySelector('#community-moments-panel');
  if (!panel || panel.hidden) return false;
  const find = selector => panel.querySelector(selector);
  // 순간의 도구·범위 줄은 무대의 자식이 아니라 공통 머리줄에 붙는다.
  const top = selector => root.querySelector(selector);
  if (['.moments-comments-dialog', '.moments-add-dialog'].some(selector => find(selector)?.hidden === false)) return false;
  if (name === 'select_explore_tab') return click(top('#community-tab-' + args.tab));
  if (name === 'open_favorites') return click(top('.moments-artist-chip:not([data-artist])'));
  if (name === 'open_explore_panel') {
    if (args.action === 'scope') return expand(top('.moments-scope-trigger'), click);
    if (args.action === 'menu') return expand(top('.moments-menu-button'), click);
    if (args.action === 'following') return click(top('.moments-scope-chip[data-scope="follow"]'));
    if (args.action === 'tree_picker') return click(top('.moments-scope-chip[data-scope="tree"]'));
    if (args.action === 'restart') return click(find('.moments-owner-end:not([hidden]) .moments-end-restart'));
  }
  const stage = find('.moments-stage');
  const state = panel.assistView?.(() => false);
  if (!stage || stage.hidden || !state || state.failed || state.loading) return false;
  if (name === 'step_explore_moment') {
    const steps = panel.querySelectorAll('.moments-step');
    return steps.length === 2 && click(steps[args.direction === 'next' ? 1 : 0]);
  }
  if (name === 'set_explore_moment_playback') {
    // 자동 넘김은 누르면 기기에 영구 저장된다. 소리와 달리 단추에 초점만 둔다.
    if (args.action === 'auto_next') return focus(top('.moments-end-toggle'));
    return !!find('.moments-frame:not(.moments-next)') && click(find('.moments-rail-button.is-sound'));
  }
  if (name === 'open_explore_panel') {
    switch (args.action) {
      case 'owner': return expand(find('.moments-tree-owner'), click);
      case 'visit': return click(find('.moments-owner-visit'));
      case 'person': return click(find('.moments-owner-page'));
      case 'size': return click(top('.moments-size-toggle'));
      case 'info': return focus(find('.moments-preview-info')) || focus(top('.moments-info-button'));
      default: return false;
    }
  }
  const { shareId, momentId } = target;
  if (!shareId || !momentId) return false;
  const [share, id] = state.selection || [];
  const current = shareId === share && momentId === id;
  if (name === 'open_same_moment') {
    const trigger = find('.lt-same-moment-trigger');
    return current && trigger?.dataset.sameMoment === `${shareId}:${momentId}` && click(trigger);
  }
  const cards = panel.querySelectorAll('.moments-preview-card');
  const preview = [...cards].find(card => !card.hidden && card.checkVisibility?.() !== false && card.assistMoment?.shareId === shareId && card.assistMoment.momentId === momentId);
  // 선언은 대상 종류별로 나누고 호출자가 이미 해결한 순간은 같은 조회 경로로 읽는다.
  if (name === 'read_moment_comments' || name === 'read_comments') {
    return !!(current || preview) && readPanel(ctx, 'read_moment_comments', target);
  }
  if (name === 'open_explore_moment') return !current && click(preview);
  return false;
}

export function runExplore(ctx, name, args, target, click) {
  const root = ctx.$?.('community-panel');
  const state = root?.open && root.assistView?.();
  if (!state || state.failed || state.loading) return false;
  const find = selector => root.querySelector(selector);
  if (state.view === 'moments') return runMoments(ctx, root, name, args, target, click);
  if (name === 'select_explore_tab') return click(find('#community-tab-' + args.tab));
  if (name === 'open_favorites') return click(find('.community-favorites-toggle'));
  if (!state.view?.startsWith('trees.')) return false;
  switch (name) {
    case 'open_search': case 'search_explore': return search(root, name === 'search_explore', click);
    case 'set_explore_sort': return click(find('#community-sort-' + args.sort));
    case 'open_explore_panel': return explorePanel(root, args.action, click);
  }
  if (!target.shareId) return false;
  const cards = root.querySelectorAll('#community-list .community-card[data-share-id]');
  const card = [...cards].find(el => el.dataset.shareId === target.shareId);
  if (!card || card.hidden || card.checkVisibility?.() === false || card.closest?.('[hidden], [inert]')) return false;
  if (name === 'read_comments') return readPanel(ctx, name, target);
  if (name === 'open_public_owner') return click(card.querySelector('a.community-card-handle-link'));
  if (name === 'open_public_visit') return click(card.querySelector('.community-card-open') || card);
  return false;
}
