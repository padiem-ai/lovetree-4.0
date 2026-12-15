// 서버에도 같은 선언을 보낸다. DOM과 셸은 실행할 때만 참조한다.
import { readPanel } from './tool-open-read.mjs';
import { exploreTools, runExplore } from './tool-open-explore.mjs';
import { WRITE_TABS } from '../shell/write-panel.mjs';
import { isVisitMode } from '../visit-mode.mjs';
import { screenForView } from '../shell/navigation.mjs';

const destinations = ['home', 'explore', 'shelf', 'tree', 'board', 'book', 'map'];
const all = [...destinations, 'moment', 'settings'];

const help = ['home', 'settings'];
const treeViews = ['shelf', 'tree', 'board', 'book', 'map'];
const start = ['home', 'shelf', 'tree'];
const panel = (name, description, screens, choices = {}) => ({ name, description, screens, choices });
const mine = (...args) => ({ ...panel(...args), owned: true });
// 앞 값은 settings.mjs가 아는 탭·접힘 구역, 뒤 값은 그 안의 고정된 제목이나 묶음이다.
const settingsLinks = {
  write: ['records', 'account-settings-write'], share: ['records', 'account-settings-share'],
  blocked: ['records', 'account-settings-blocked'], hidden: ['records', 'account-settings-viewer-hide'],
  follows: ['records', 'account-settings-follows'], translation: ['data', 'account-settings-translation-lang'],
  usage: ['data', 'settings-usage'], advanced: ['data', 'account-settings-advanced'],
  reactions: ['account', 'account-settings-ai-reactions'], policy: ['account', 'account-settings-policy']
};
const entries = {
  open_guide: 'account-guide', open_feedback: 'account-feedback', open_notices: 'notices-link',
  open_my_journal: 'account-journal', open_assets: 'settings-assets-open'
};
const forms = {
  bookmark_import: 'bookmark-import-open', open_playlist_import: 'playlist-import-open',
  open_write: 'write-menu', open_trash: 'trash-open'
};

export const openTools = [
  { name: 'open_screen', description: '첫 화면·둘러보기·서재·트리·보드·책·지도로 이동합니다.',
    screens: all, choices: { screen: destinations } },
  ...exploreTools,
  panel('open_guide', '첫 화면의 사용법 안내를 엽니다.', help),
  panel('open_feedback', '의견 입력판만 엽니다. 전송하지 않습니다.', help),
  panel('open_notices', '운영 공지 목록만 엽니다.', help),
  panel('open_assist', '도우미 판을 엽니다.', help),
  mine('open_shell_menu', '계정 메뉴 또는 화면 더보기를 엽니다.', help, { menu: ['account', 'more'] }),
  mine('open_settings', '설정 판을 엽니다.', all),
  mine('open_settings_section', '화면·프로필·기록·계정 설정에서 지정한 항목으로 이동합니다. 값은 변경하지 않습니다.', help,
    { section: ['screen', 'profile', 'handle', 'records', 'account', 'data', ...Object.keys(settingsLinks)] }),
  mine('open_my_journal', '오늘 사용 일지를 엽니다. 저장하지 않습니다.', ['home', 'settings']),
  mine('open_my_posts', '내가 보낸 의견과 답글을 읽음 표시 없이 봅니다.', help),
  panel('open_updates', '새 소식을 읽음 표시 없이 봅니다.', help),
  mine('list_shares', '현재 내 트리의 기존 공유 주소만 봅니다. 새로 공개하지 않습니다.', treeViews),
  mine('open_my_news', '계정 메뉴에서 내 소식 단추로 이동합니다. 읽음 처리는 직접 열 때만 합니다.', help),
  mine('open_assets', '내가 올린 사진과 영상 목록을 엽니다.', ['settings']),
  mine('open_trash', '최근 삭제 목록만 엽니다. 복원하거나 지우지 않습니다.', ['settings']),
  mine('bookmark_import', '북마크 가져오기 판만 엽니다. 파일은 직접 고릅니다.', start),
  mine('open_playlist_import', '재생목록 가져오기 입력판만 엽니다.', start),
  mine('open_write', '순간 추가 판만 엽니다.', [...destinations.filter(s => s !== 'explore'), 'moment']),
  mine('open_write_tab', '순간 추가 판에서 쉬운 추가·찾아서 추가·자세한 추가 중 한 탭만 엽니다.',
    ['shelf', 'tree', 'settings'], { tab: WRITE_TABS }),
  { ...mine('select_tree', '선택한 내 트리로 바꿉니다. 보던 화면은 유지합니다.', treeViews), target: 'tree' },
  mine('open_tree_panel', '내 트리 고르기·이름과 표지 관리·순간 정리·태그 정리·내 모든 순간을 엽니다.', treeViews,
    { action: ['picker', 'manage', 'cleanup', 'tags', 'moments'] }),
  mine('search_my_moments', '서재에서 내 순간 찾기를 엽니다. 검색어는 화면에 직접 입력합니다.', ['shelf']),
  panel('open_connections', '현재 순간에 이어진 순간 목록을 엽니다.', ['tree', 'map', 'moment']),
  mine('open_first_journey', '새 트리와 첫 순간을 입력하는 첫 여정 화면을 엽니다.', ['home', 'shelf']),
];

function click(button) {
  if (!button?.click || button.hidden || button.disabled || button.inert || button.isConnected === false ||
      button.getAttribute?.('aria-disabled') === 'true') return false;
  button.click();
  return true;
}

function openScreen(ctx, screen) {
  // 첫 화면은 로고의 방문 종료·창 닫기·주소 처리까지 그대로 거친다.
  if (screen === 'home') return click(ctx.$?.('view')?.ownerDocument?.querySelector('.brand'));
  if (screen === 'explore') return click(ctx.$?.('community-menu'));
  const file = screenForView(screen === 'map' ? 'network' : screen)[1];
  // 서재에서 나갈 때 머리줄이 가운데 책을 고른다(settings-boot.mjs).
  const tab = ctx.$?.('tree-views')?.querySelector?.(`[data-view="${file}"]`);
  if (tab) return click(tab);
  return typeof ctx.show === 'function' && ctx.show(file, true, '', true) !== false;
}

// 내 소식 목록 GET은 서버에 읽음을 남긴다. 계정 메뉴의 입구까지만 이동한다.
function openAccount(ctx, news = false) {
  const menu = ctx.$?.('account-popover');
  const entry = ctx.$?.('account-my-news');
  if (!menu || !ctx.openAccountMenu || (news && (!entry?.focus || entry.hidden || entry.disabled))) return false;
  const focus = () => { if (news && !menu.hidden) entry.focus(); };
  if (!menu.hidden) focus();
  else {
    const opened = ctx.openAccountMenu();
    if (opened?.then) opened.then(focus, () => {});
    else focus();
  }
  return true;
}

function openSection(ctx, section) {
  const link = settingsLinks[section];
  if (!link) return invoke(ctx.openAccountSettings, { section });
  const [tab, id] = link;
  const target = ctx.$?.(id), dialog = ctx.$?.('account-settings');
  if (!dialog || !target?.scrollIntoView || !ctx.openAccountSettings) return false;
  const member = ctx.member, subject = member.snapshot().subject;
  const result = ctx.openAccountSettings({ section: tab });
  if (result === false) return false;
  // 설정 모듈과 항목 목록은 늦게 준비될 수 있다. 열린 판과 같은 계정에만 적용한다.
  const reveal = () => {
    if (!dialog.open || member !== ctx.member || subject !== member.snapshot().subject ||
        ctx.source !== 'server' || isVisitMode() || target.closest?.('[hidden]')) return;
    if (section === 'advanced') target.open = true;
    target.scrollIntoView({ block: 'start' });
  };
  Promise.resolve(result).then(reveal, () => {});
  return true;
}

function frameDoc(ctx) {
  const frame = ctx.$?.('view');
  const doc = frame?.contentDocument;
  if (frame?.hidden || frame?.inert || !doc || doc.readyState === 'loading') return null;
  return doc;
}

function searchShelf(ctx) {
  if (ctx.current !== screenForView('shelf')[1]) return false;
  const doc = frameDoc(ctx);
  const box = doc?.getElementById('shelfMomentSearch');
  const input = doc?.getElementById('shelfMomentQuery');
  if (!box || !input?.focus || input.disabled) return false;
  if (box.hidden && !click(doc.getElementById('shelfMomentLaunch'))) return false;
  input.focus();
  return !box.hidden;
}

function treeMenu(ctx, action, id) {
  if (action === 'picker') return click(frameDoc(ctx)?.querySelector('button.lt-toolbar-tree-choice'));
  const menu = ctx.$?.('tree-popover');
  if (!menu || !ctx.renderTreeMenu) return false;
  if (!action && (!id || !ctx.model?.trees?.some(tree => tree.id === id))) return false;
  // 셸의 실제 메뉴를 다시 구성한다. id는 검색식에 넣지 않고 현재 행과만 대조한다.
  ctx.renderTreeMenu();
  if (action) return click(menu.querySelector(`[data-tree-action="${action}"]`));
  return click([...menu.querySelectorAll('[data-tree-id]')].find(row => row.dataset.treeId === id));
}

function invoke(fn, ...values) {
  if (typeof fn !== 'function') return false;
  const result = fn(...values);
  return result !== false;
}

export function runOpen(ctx, name, args = {}, target = {}) {
  const tool = openTools.find(t => t.name === name);
  if (!ctx || !tool || !Object.entries(tool.choices).every(([key, values]) => values.includes(args?.[key]))) return false;
  // 실행 직전에도 미저장 확인 등 다른 모달이 남아 있으면 뒤쪽을 조작하지 않는다.
  if (name !== 'open_assist' && ctx.$?.('view')?.ownerDocument?.querySelector?.('dialog:modal')) return false;
  if (exploreTools.includes(tool)) return runExplore(ctx, name, args, target, click);
  const snapshot = ctx.member?.snapshot?.();
  if (tool.owned && (ctx.source !== 'server' || !snapshot?.owned || isVisitMode())) return false;
  if (Object.hasOwn(entries, name)) return click(ctx.$?.(entries[name]));
  if (Object.hasOwn(forms, name) || name === 'open_first_journey' || name === 'open_write_tab') {
    if (!snapshot.writable || snapshot.dirty || ctx.$?.('write-panel')?.open) return false;
    if (name === 'open_first_journey') return invoke(ctx.openFirstJourney);
    if (name === 'open_write_tab') {
      const tab = ctx.$?.('write-tab-' + args.tab);
      if (!tab || tab.disabled || !click(ctx.$('write-menu')) || !ctx.$('write-panel')?.open) return false;
      return click(tab);
    }
    const button = ctx.$?.(forms[name]);
    // 휴지통 클릭 연결은 지연 로드된 panels.mjs가 맡는다.
    if (name === 'open_trash' && !button?.onclick) return false;
    return click(button);
  }
  switch (name) {
    case 'search_my_moments': return searchShelf(ctx);
    case 'select_tree': return !!snapshot.writable && treeMenu(ctx, '', target.treeId);
    case 'open_tree_panel': return !!snapshot.writable && treeMenu(ctx, args.action);
    case 'open_connections':
      if (!ctx.$?.('view')?.ownerDocument?.defaultView?.LT41?.tree || !ctx.links || !ctx.panel) return false;
      ctx.links();
      return invoke(ctx.panel, 'connection-panel');
    case 'open_my_posts': case 'open_updates': case 'list_shares': return readPanel(ctx, name);
    case 'open_my_news': return openAccount(ctx, true);
    case 'open_shell_menu':
      if (args.menu === 'account') return openAccount(ctx);
      return ctx.$?.('header-overflow')?.hidden === false || click(ctx.$?.('mobile-more'));
    case 'open_settings': return invoke(ctx.openAccountSettings, {});
    case 'open_settings_section': return openSection(ctx, args.section);
    case 'open_assist': return invoke(ctx.openAssistPanel);
    case 'open_screen': return openScreen(ctx, args.screen);
    default: return false;
  }
}
