import { MSG, postViewMessage } from './frame-messages.mjs';
import { t } from './i18n/index.mjs';
import { attachAssistEntry } from './assist-entry.mjs';
import { displayTreeTitle } from './tree-name.mjs';
import { thumbnailCandidates } from './thumb-fallback.mjs';
import { coverModeOf, normalizeCoverDesign } from './domain.mjs';
// #1091: 상단 메뉴 아래 화면 도구 줄 한 벌. 책·보드가 각자 그리던 줄 대신 이 부품을 호출한다.
// 서재는 #1154가 상단을 바꾸는 중이라 아직 붙이지 않는다.
// 책·보드·지도 같은 트리 줄 — 왼쪽에 '← 서재'·트리 이름(크게)·작은 메타(순간 N개 · 마지막 M.D),
// 오른쪽에 화면 도구, 맨 오른쪽에 공통 '▶ 이어 보기' 하나. 공용 코드는 이 벌 하나다.
function treeMetaText() {
  try {
    const moments = window.LTDEMO?.moments || window.parent?.LT41?.tree?.moments || [];
    const list = Array.isArray(moments) ? moments : [];
    const dates = list.map(m => String(m?.date || '')).filter(Boolean).sort();
    const last = dates.length ? dates[dates.length - 1] : '';
    if (last) {
      const parts = last.split('-');
      const md = parts.length === 3 ? Number(parts[1]) + '.' + Number(parts[2]) : last;
      return t('header.treeMetaLast', { count: list.length, last: md });
    }
    return t('header.treeMetaCount', { count: list.length });
  } catch { return ''; }
}
// #1367 PR 2: A common, non-navigating tree selector; the shell hookup belongs to PR 3.
// #2134: 서재 리더(펼친 책) 머리줄에서도 같은 입구를 쓴다 — 내보내어 다시 쓴다.
export function prepareTreeChoice(bar, screen, title, titleFrom) {
  const left = bar.querySelector('.lt-toolbar-left');
  if (!left) return () => {};
  const source = () => { try { return window.parent.LT41; } catch { return null; } };
  const context = source();
  const own = context?.source === 'server' && context?.writable === true && !!context?.tree && !context?.tree?.demoData;
  // #1433: 도구 줄을 HTML로 먼저 그리는 화면(보드·트리)은 첫 그림의 뼈대(높이 44·최소 폭)를 그대로 이어받고 이름·표지만 채운다.
  const early = left.querySelector(':scope > .lt-toolbar-tree-choice');
  const choice = early && early.tagName === (own ? 'BUTTON' : 'SPAN') ? early : document.createElement(own ? 'button' : 'span');
  choice.className = 'lt-toolbar-tree-choice' + (own ? '' : ' lt-toolbar-tree-label');
  if (own) {
    choice.type = 'button';
    choice.disabled = false;
    choice.setAttribute('aria-label', t('header.treePicker'));
    choice.title = t('header.treePicker');
    choice.setAttribute('aria-haspopup', 'dialog');
    choice.setAttribute('aria-expanded', 'false');
    choice.setAttribute('aria-pressed', 'true');
    choice.addEventListener('click', event => {
      event.stopPropagation();
      const box = choice.getBoundingClientRect();
      const data={type:MSG.toolbarTreePicker, rect:{left:box.left,top:box.top,right:box.right,bottom:box.bottom}, via:event.detail===0?'keyboard':'mouse'};
      // 프레임 교대 사이에 비동기 메시지가 유실되지 않도록 같은 출처의 셸에 바로 전달한다.
      let receive;
      try { receive=window.parent.LT41_OPEN_TREE_PICKER; } catch {}
      if(typeof receive==='function') receive(window,data);
      else window.parent.postMessage(data,location.origin);
    });
    window.addEventListener('message', event => {
      if(event.source!==window.parent || event.origin!==location.origin || event.data?.type!==MSG.toolbarTreePickerState)return;
      choice.setAttribute('aria-expanded',String(!!event.data.open));
      if(event.data.focus) choice.focus();
    });
  }
  const thumb = document.createElement('span');
  thumb.className = 'lt-toolbar-tree-thumb';
  thumb.setAttribute('aria-hidden', 'true');
  const name = document.createElement('span');
  name.className = 'lt-toolbar-tree-name';
  if (own) {
    const caret = document.createElement('span');
    caret.className = 'lt-toolbar-tree-caret';
    caret.setAttribute('aria-hidden', 'true');
    caret.textContent = '\u25BE';
    choice.replaceChildren(thumb, name, caret);
  } else choice.replaceChildren(name);
  if (early && early !== choice) early.replaceWith(choice);
  else if (!early) left.prepend(choice);
  // #1448: 서재의 중복 제목을 숨기고 트리 선택기만 표시한다.
  // #2134: 펼친 책 머리줄처럼 제목 자리가 없는 곳에서는 null을 넘긴다.
  if (title) title.hidden = true;
  // 감상 안내가 제목을 표시하는 셸에서는 도구 줄의 제목을 접는다.
  choice.hidden = context?.source === 'share' && !!window.parent.document.querySelector('#lt-visitor-caption > span');
  if (choice.hidden) return () => {};
  // #2930: 서재에서 눈에 보이는 트리 고르기 단추는 이 도구 줄 단추다(머리줄 #record-menu는 숨겨져 있다).
  // 가운데 책의 트리를 서재 화면이 알려 줄 때마다(data-shelf-tree) 그 트리를 이름·표지에 쓴다.
  const shelfCentered = () => {
    if (screen !== 'shelf') return null;
    const id = document.documentElement.dataset.shelfTree || '';
    if (!id) return null;
    const trees = source()?.trees;
    return Array.isArray(trees) ? trees.find(tree => tree.id === id) || null : null;
  };
  const currentTree = () => shelfCentered() || source()?.tree;
  const refresh = () => {
    const current = currentTree();
    const value = String((screen === 'shelf' ? current?.title : titleFrom?.textContent || current?.title) || current?.subject || t('shell.tree')).trim() || t('shell.tree');
    name.textContent = value;
    name.title = value;
    if (!own) return;
    const initial = Array.from(value)[0] || t('shell.tree').charAt(0);
    thumb.replaceChildren(document.createTextNode(initial));
    const mode = coverModeOf(current);
    const design = mode === 'design' ? normalizeCoverDesign(current?.coverDesign) : '';
    if (design) thumb.dataset.coverDesign = design;
    else delete thumb.dataset.coverDesign;
    // 표지는 선택한 순간이 우선이고, 그외에는 가장 오래된 순간을 쓴다.
    const moments = Array.isArray(current?.moments) ? [...current.moments].sort((a, b) =>
      String(a.createdAt || '').localeCompare(String(b.createdAt || ''))) : [];
    const selected = mode !== 'design' ? moments.find(m => m.id === current?.coverMomentId) : null;
    const cover = selected || moments[0];
    const url = !design && cover ? thumbnailCandidates(cover, {autoLoad:true})[0] || '' : '';
    if (typeof url === 'string' && /^https?:\/\//.test(url)) {
      const image = document.createElement('img');
      image.alt = '';
      image.referrerPolicy = 'no-referrer';
      image.addEventListener('load', () => { if (currentTree()?.id === current?.id) thumb.replaceChildren(image); }, {once:true});
      image.src = url;
    }
  };
  refresh();
  // #2930: 서재에서 ›(다음 책)으로 돌린 가운데 책이 바뀌면 단추 이름·표지를 바로 따라 그린다.
  if (screen === 'shelf' && typeof MutationObserver === 'function') {
    new MutationObserver(() => refresh()).observe(document.documentElement, {attributes:true, attributeFilter:['data-shelf-tree']});
  }
  // #984/#1634/#2854: 저장·이름 바꾸기 알림 뒤에는 도구 줄의 트리 이름·표지도 다시 읽는다.
  window.addEventListener('message', event => {
    if (event.source !== window.parent || event.origin !== location.origin) return;
    const type = event.data?.type;
    if (type !== MSG.treesSaved && type !== MSG.treesRenamed) return;
    refresh();
  });
  // Keep the visible label synchronized even when book title is changed outside the toolbar.
  // The auxiliary hidden book header is still the source for legacy readers.
  if (!own && titleFrom && typeof MutationObserver === 'function') {
    new MutationObserver(() => {
      name.textContent = String(titleFrom.textContent || source()?.tree?.title || '').trim();
      name.title = name.textContent;
    }).observe(titleFrom, {childList:true,characterData:true,subtree:true});
  }
  return refresh;
}
// #2567: 도구 줄 입구가 판에 담는 문맥 — 트리는 이름·순간 수·태그 없는 수, 보드는 고른 순간, 책은 지금 장(펼침)의 순간.
function toolbarAssistContext(screen, titleFrom) {
  const ltTree = () => { try { return window.parent?.LT41?.tree || null; } catch { return null; } };
  const moments = () => { const list = ltTree()?.moments; return Array.isArray(list) ? list : []; };
  const treeName = () => displayTreeTitle(String(titleFrom?.textContent || ltTree()?.title || ltTree()?.subject || '').trim());
  const momentTitle = (m) => String(m?.title || String(m?.note || m?.memo || '').split('\n')[0] || '').trim();
  const byId = (id) => moments().find((m) => m.id === id) || null;
  if (screen === 'tree') {
    const list = moments();
    return { type: 'tree', id: 'tree', title: t('assist.entry.treeTitle'), text: t('assist.entry.treeContext', { tree: treeName(), total: list.length, untagged: list.filter((m) => !Array.isArray(m.keywords) || !m.keywords.length).length }) };
  }
  if (screen === 'board') {
    const picked = byId(window.LTDEMO?.get?.() || '');
    let moment = momentTitle(picked);
    if (!moment) moment = String(document.querySelector('#dTitle')?.textContent || '').trim();
    return { type: 'board', id: 'board', title: t('assist.entry.boardTitle'), text: t('assist.entry.boardContext', { tree: treeName(), moment }), momentId: picked?.id || '' };
  }
  if (screen === 'book') {
    const landed = document.querySelector('.landed[data-moment], .focused[data-moment]');
    const current = byId(window.LTDEMO?.get?.() || landed?.dataset?.moment || '');
    return { type: 'book', id: 'book', title: t('assist.entry.bookTitle'), text: t('assist.entry.bookContext', { tree: treeName(), chapter: momentTitle(current) }), momentId: current?.id || '' };
  }
  return null;
}
export function mountScreenToolbar({ screen, titleFrom, tools = [], initialBar = null, backEl = null, meta = false }) {
  // Adopt a pre-rendered toolbar when supplied, so the first paint already has its final layout.
  const bar = initialBar || document.createElement('div');
  bar.className = 'lt-screen-toolbar';
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', t('board.toolbarAria'));
  bar.dataset.screen = screen;
  const title = bar.querySelector('.lt-toolbar-title') || document.createElement('span');
  title.className = 'lt-toolbar-title';
  const group = bar.querySelector('.lt-toolbar-tools') || document.createElement('div');
  group.className = 'lt-toolbar-tools';
  const more = bar.querySelector('.lt-toolbar-more') || document.createElement('button');
  more.className = 'lt-toolbar-more';
  more.type = 'button';
  more.textContent = '…';
  more.hidden = true;
  const menu = bar.querySelector('.lt-toolbar-menu') || document.createElement('div');
  menu.className = 'lt-toolbar-menu';
  menu.hidden = true;
  // #2047: 보드는 첫 그림 전에 HTML의 짧은 스크립트가 단추를 미리 접어 둔다. 여기서 원래 자리로 되돌리면 아래 reflow가 같은 작업 안에서 다시 접는다(그려지지 않는다).
  bar.dataset.ltMounted = '1';
  const preFolded = [...group.children, ...menu.children].filter((el) => el.dataset?.ltSlot !== undefined)
    .sort((a, b) => Number(a.dataset.ltSlot) - Number(b.dataset.ltSlot));
  if (preFolded.some((el) => el.parentElement === menu)) group.prepend(...preFolded);
  if (!initialBar) {
    const left = document.createElement('div');
    left.className = 'lt-toolbar-left';
    if (backEl) left.append(backEl);
    left.append(title);
    if (meta) {
      const metaEl = document.createElement('span');
      metaEl.className = 'lt-toolbar-meta';
      left.append(metaEl);
    }
    bar.append(left, group, more, menu);
  } else if (!bar.contains(more) || !bar.contains(menu)) {
    // #2548: 미리 그린 줄(트리)에 ⋯ 단추·메뉴가 없으면 붙인다 — 접어 둔 공유 단추의 집이다(보드 줄은 이미 있다).
    if (!bar.contains(more)) bar.append(more);
    if (!bar.contains(menu)) bar.append(menu);
  }
  const header = document.querySelector('header');
  // 도구 줄과 본문은 같은 위치 기준을 쓰고, 서로의 자식이 되지 않는다.
  if (!initialBar) {
    if (header) header.after(bar);
    else document.body.prepend(bar);
  }

  // 상단 메뉴의 실제 높이를 기준으로 하고 도구 줄 높이는 CSS 변수 하나를 쓴다.
  const align = () => {
    // #1448: five views use one measurable left edge, regardless of their inner header padding.
    bar.style.setProperty('--lt-toolbar-pad', matchMedia('(max-width:600px)').matches ? '10px' : '24px');
    if (!header) return;
    const root = document.documentElement;
    // #886: the board's fixed header and first-paint positions are set in board.css.
    // Only its wrapping narrow header needs measurement; never overwrite desktop geometry.
    if (screen === 'board') {
      if (!matchMedia('(max-width:580px)').matches) {
        root.style.removeProperty('--lt-toolbar-top');
        return;
      }
      if (header.offsetHeight > 0) root.style.setProperty('--lt-toolbar-top', `${header.offsetHeight + 4}px`);
      return;
    }
    const bottom = Math.round(header.getBoundingClientRect().bottom) + 4;
    root.style.setProperty('--lt-toolbar-top', `${bottom}px`);
  };
  align();

  const refreshTreeChoice = prepareTreeChoice(bar, screen, title, titleFrom);
  let reflow = () => {};
  const sync = () => {
    title.textContent = (titleFrom?.textContent || '').trim();
    refreshTreeChoice();
    const metaEl = bar.querySelector('.lt-toolbar-meta');
    if (metaEl && meta) metaEl.textContent = treeMetaText();
    if (typeof reflow === 'function') reflow();
  };
  sync();
  if (titleFrom && typeof MutationObserver === 'function') {
    new MutationObserver(sync).observe(titleFrom, { childList: true, characterData: true, subtree: true });
  }

  // 휴대폰 책의 재생 단추는 아래 이동 줄에 둔다. 모듈 실행 순서와 무관하게 유지한다.
  const bookPlay = screen === 'book' ? tools.find(el => el?.id === 'playAllBtn') : null;
  const keepBookPhonePlay = () => {
    const nav = document.querySelector('.nav-pill');
    if (bookPlay && nav && matchMedia('(max-width:599px)').matches) {
      bookPlay.classList.add('playback-launch');
      if (bookPlay.parentElement !== nav) nav.append(bookPlay);
    }
  };
  const shelfSearch = screen === 'shelf' ? tools.find(el => el?.matches('.search')) : null;
  // #2047: 서재는 첫 그림 전에 검색 칸이 이미 도구 묶음에 있을 수 있어, 집은 본문 줄(.shelf-controls)로 따로 정한다.
  const shelfSearchHome = shelfSearch ? (document.querySelector('.shelf-controls') || shelfSearch.parentElement) : null;
  const placeShelfSearch = () => {
    if (!shelfSearch || !shelfSearchHome) return;
    const narrow = matchMedia('(max-width:600px)').matches;
    const target = narrow ? shelfSearchHome : group;
    if (shelfSearch.parentElement === target) return;
    if (narrow) target.prepend(shelfSearch);
    else target.insertBefore(shelfSearch, target.querySelector('#shelfNewTree'));
  };
  for (const tool of tools) if (tool && tool.parentElement !== group) group.append(tool);
  // #2548: 공유 단추 한 벌 — 트리·책·보드·지도 도구 줄에 같은 자리(맨 앞)·같은 이름 '공유'로 보인다.
  // 책은 기존 #book-share-direct가 그 자리라 그대로 쓰고(배선은 책이 맡는다), 나머지는 여기서 만들어 맨 앞에 둔다.
  // 내 기록에서만 보인다(공유 링크를 만들 수 있는 사람) — 책 단추와 같은 판정이다.
  let shareBtnEl = null;
  if (screen === 'tree' || screen === 'book' || screen === 'board' || screen === 'network') {
    // 보드는 미리 그린 줄에 단추가 이미 있다(#2047 미리 접기와 같은 모양) — 줄 어디에 있든(메뉴에 접혀 있어도) 찾는다.
    const existingShare = bar.querySelector('.lt-share-direct, #book-share-direct') || tools.find((el) => el?.id === 'book-share-direct');
    if (existingShare?.id === 'book-share-direct') {
      existingShare.classList.add('lt-share-direct');
      shareBtnEl = existingShare;
    } else {
      let ownShare = false;
      try { const c = window.parent.LT41; ownShare = !!(c && c.source === 'server' && c.writable === true && c.tree && !c.tree.demoData); } catch {}
      let shareBtn = existingShare?.id === 'shareDirectBtn' ? existingShare : null;
      if (!shareBtn) {
        shareBtn = document.createElement('button');
        shareBtn.type = 'button';
        shareBtn.id = 'shareDirectBtn';
        shareBtn.className = 'lt-share-direct';
        shareBtn.textContent = t('shell.share');
        group.prepend(shareBtn);
      }
      shareBtn.textContent = t('shell.share');
      shareBtn.hidden = !ownShare;
      shareBtn.addEventListener('click', () => {
        let treeId = '';
        try { treeId = window.parent.LT41?.tree?.id || ''; } catch {}
        if (!treeId) return;
        let sent = false;
        try { sent = postViewMessage({ type: MSG.openShare, treeId }); } catch {}
        if (!sent) { try { window.parent.postMessage({ type: MSG.openShare, treeId }, location.origin); } catch {} }
      });
      shareBtnEl = shareBtn;
    }
  }
  // #2567: 트리·보드·책 도구 줄에 AI 입구 한 개 — 줄 맨 끝 자리. 접기 규칙은 줄 뒤쪽부터 접으므로 입구가 가장 먼저 ⋯ 메뉴로 들어가
  // 기존 단추(공유·되돌리기 등)의 보이는 자리가 좁은 화면에서도 그대로 남는다.
  // 지도에서는 접히는 지도 도구와 분리한다. 제목은 클릭 때 담지 않고 질문할 때 공개 여부를 확인한다.
  if (screen === 'network') {
    const entry = attachAssistEntry(bar, { screen: 'map', makeContent: () => ({ title: t('tree.panel.map') }) });
    more.before(entry);
  }
  let assistBtnEl = null;
  if (screen === 'tree' || screen === 'book' || screen === 'board') {
    assistBtnEl = attachAssistEntry(group, { screen, makeContent: () => toolbarAssistContext(screen, titleFrom) });
  }
  keepBookPhonePlay();
  placeShelfSearch();
  // #1489: 접혔던 도구를 되돌릴 때는 맨 끝이 아니라 원래 자리(도구 순서)로 돌린다. 맨 끝으로 append 하면
  // 책 화면의 보기 전환(view-toggle)과 이어 보기(order:10) 순서가 엇갈려 두 전환 묶음 사이가 24px 로 벌어진다.
  const toolRank = new Map();
  const rankOf = (el) => { if (!toolRank.has(el)) toolRank.set(el, toolRank.size); return toolRank.get(el); };
  for (const el of group.children) rankOf(el);

  const boardMode = screen === 'board' ? bar.querySelector('.boardModeSwitch') : null;
  const placeBoardReset = () => {
    const reset = document.getElementById('boardResetOrderBtn');
    if (!boardMode || !reset) return;
    if (reset.parentElement !== boardMode) boardMode.append(reset);
  };
  let stashed = [];
  const rootBtnEl = screen === 'tree' ? group.querySelector('#goRoot') : null;
  const isPlay = (el) => /^(playAllBtn|cinemaBtn|mapPlayBtn)$/.test(el.id || '');
  // 오른쪽 정렬(group justify-content:flex-end)에서는 넘치는 칸이 왼쪽 밖으로 나가 scrollWidth에 잡히지 않는다.
  // 보이는 단추 폭의 합으로 직접 재어 넘침을 판정한다(기준을 낮추지 않는다).
  const fits = () => {
    const items = [...group.children].filter((el) => !el.hidden && el.getClientRects().length > 0);
    const style = getComputedStyle(group);
    const gap = Number.parseFloat(style.columnGap || style.gap) || 0;
    const used = items.reduce((sum, el) => {
      const rect = el.getBoundingClientRect();
      const itemStyle = getComputedStyle(el);
      const border = (Number.parseFloat(itemStyle.borderLeftWidth) || 0) + (Number.parseFloat(itemStyle.borderRightWidth) || 0);
      const contentWidth = el.scrollWidth + border;
      return sum + Math.max(rect.width, contentWidth) + (Number.parseFloat(itemStyle.marginLeft) || 0) + (Number.parseFloat(itemStyle.marginRight) || 0);
    }, 0) + gap * Math.max(0, items.length - 1);
    return used <= group.clientWidth + 1;
  };
  const fillToolTitles = () => {
    // 말줄임으로 글자가 잘린 단추에만 전체 이름을 title 로 붙인다(보통 단추에는 브라우저 기본 title 을 새로 달지 않는다).
    for (const el of bar.querySelectorAll('.lt-toolbar-tools > button, .lt-toolbar-tools > a, .lt-toolbar-menu > button, .lt-toolbar-menu > a')) {
      if (el.title) continue;
      if (el.scrollWidth <= el.clientWidth + 1) continue;
      const label = String(el.textContent || '').trim();
      if (label) el.title = label;
    }
  };
  reflow = () => {
    align();
    fillToolTitles();
    const menuWasOpen = !menu.hidden;
    const rootWasStashed = stashed.includes(rootBtnEl);
    stashed.sort((a, b) => rankOf(a) - rankOf(b));
    for (const el of stashed) if (el.parentElement === menu) {
      const rank = rankOf(el), next = [...group.children].find((c) => rankOf(c) > rank);
      if (next) group.insertBefore(el, next); else group.append(el);
    }
    keepBookPhonePlay();
    placeShelfSearch();
    placeBoardReset();
    stashed = [];
    // #2251: 책 메뉴의 고정 항목(유튜브 이어 보기)은 접기 도구와 함께 지우지 않는다.
    const fixedMenuItems = [...menu.children].filter((el) => el.id === 'bookYoutubeContinue' || el.id === 'bookYoutubeContinueNote' || el.id === 'bookReelOpen');
    menu.replaceChildren(...fixedMenuItems);
    menu.hidden = !menuWasOpen;
    more.hidden = true;
    // #2251: 고정 항목이 있으면 줄이 넘치지 않아도 더보기를 연다.
    if (fixedMenuItems.length) more.hidden = false;
    // #2342: 더보기(more) 단추가 보이면 그 폭만큼 줄이 좁아진다. 고정 항목 때문에 여는 경우에도
    // 첫 판정부터 더보기 폭을 더해, 필수 전환(book-view-toggle)이 메뉴로 접히는 일을 막는다.
    if (screen === 'tree') {
      // #2548·#2567: 좁으면 공유가 ⋯ 맨 위, 도우미는 그 다음이다. 넓은 화면은 원래 순서를 유지한다.
      if (rootWasStashed && rootBtnEl?.parentElement === group) group.prepend(rootBtnEl);
      if (shareBtnEl && shareBtnEl.parentElement === group && group.firstElementChild !== shareBtnEl) group.prepend(shareBtnEl);
      if (!matchMedia('(max-width:600px)').matches) return;
      const choice = bar.querySelector('.lt-toolbar-tree-choice');
      if (!choice) return;
      const foldAssist = () => {
        menu.append(assistBtnEl);
        stashed.push(assistBtnEl);
        more.hidden = false;
      };
      if (assistBtnEl?.parentElement === group && !fits()) foldAssist();
      const touchesChoice = el => el.getBoundingClientRect().left - choice.getBoundingClientRect().right < 8;
      if (shareBtnEl?.parentElement === group && touchesChoice(shareBtnEl)) {
        menu.prepend(shareBtnEl);
        stashed.push(shareBtnEl);
        more.hidden = false;
      }
      // 오른쪽에 붙은 묶음은 내부가 맞아도 왼쪽 이름을 덮을 수 있다. ⋯가 생긴 뒤 다시 잰다.
      const firstVisible = [...group.children].find(el => !el.hidden && el.getClientRects().length);
      if (assistBtnEl?.parentElement === group && firstVisible && touchesChoice(firstVisible)) foldAssist();
      // 폭이 넓은 영어 '뿌리로'는 이름을 덮을 때만 마지막 메뉴 자리로 보낸다. 네 기호 도구는 줄에 남긴다.
      const compactTree = matchMedia('(min-width:390px)').matches && !bar.querySelector('.lt-tree-xmas-choices');
      if (compactTree && rootBtnEl?.parentElement === group && touchesChoice(rootBtnEl)) {
        menu.append(rootBtnEl);
        stashed.push(rootBtnEl);
        more.hidden = false;
      }
      return;
    }
    if (fits()) return;
    more.hidden = false;
    if (fits()) return;
    const items = [...group.children];
    const plays = items.filter((el) => isPlay(el));
    // #2548: 지도 줄은 넘치면 공유를 먼저 ⋯ 맨 위에 접는다(844px 가로에서 여섯 단추가 그대로 보이게).
    // 보드·책은 일반 도구와 같은 순서로 접는다 — 보드의 미리 접기(#2047)와 균형이 같다.
    let pool = items;
    if (screen === 'network' && shareBtnEl && shareBtnEl.parentElement === group) {
      menu.prepend(shareBtnEl);
      stashed.push(shareBtnEl);
      pool = items.filter((el) => el !== shareBtnEl);
    }
    // More button consumes row width. It is already shown above (#2342) so the
    // remaining buttons are fitted against the width users actually see.
    // 보기 전환·검색·새 트리는 먼저 지킨다 — 줄여도 되는 화면 도구부터 접는다.
    // #1694: '⋯ 더 보기' 단추(#netBgDrop)를 접으면 그 안에 다른 도구를 넣는 메뉴 자체가 사라진다 — 지도 도구 여섯 중 하나가 사라져 844×390에서 다섯만 남았다.
    const essential = (el) => el.matches('.view-toggle, .shelf-view-inline, .boardModeSwitch, .view-switch, .search, #shelfNewTree, #book-share-direct, #netBgDrop');
    const stash = (list) => {
      for (let i = list.length - 1; i >= 0 && !fits(); i -= 1) {
        const el = list[i];
        menu.prepend(el);
        stashed.unshift(el);
      }
    };
    // #2342: 비필수 도구를 먼저 접는다. 필수 전환(book-view-toggle)은 줄이 닿는 마지막에야 접는다 —
    // 더보기 단추 폭이 더해진 뒤에도 전환이 메뉴로 사라지지 않게 한다(고정 항목의 더보기 열림과 함께).
    stash(pool.filter((el) => !isPlay(el) && !essential(el)));
    if (screen !== 'board' && !fits()) {
      const toggles = pool.filter((el) => !isPlay(el) && el.matches('.view-toggle'));
      const rest = pool.filter((el) => !isPlay(el) && essential(el) && !el.matches('.view-toggle'));
      stash(rest);
      stash(toggles);
    }
    for (let i = plays.length - 1; i >= 0 && !fits(); i -= 1) {
      const el = plays[i];
      menu.prepend(el);
      // 이어 보기는 맨 오른쪽으로 돌아와야 한다 — 앞에 넣으면 되돌릴 때 제일 왼쪽으로 간다.
      stashed.push(el);
    }
    if (screen === 'board' && !fits()) stash(pool.filter((el) => !isPlay(el) && essential(el)));
    // #2548: 휴대폰 ⋯ 메뉴에 접히면 공유가 맨 위 항목이다(이어 보기·고정 항목보다 앞).
    const shareInMenu = menu.querySelector('.lt-share-direct, #book-share-direct');
    if (shareInMenu && menu.firstElementChild !== shareInMenu) menu.prepend(shareInMenu);
    // 되돌릴 때 원래 순서를 지킨다.
    stashed.sort((a, b) => rankOf(a) - rankOf(b));
    more.hidden = stashed.length === 0;
    // #2251: 고정 항목만 있어도 더보기를 연다.
    if (fixedMenuItems.length) more.hidden = false;
  };
  more.addEventListener('click', () => { menu.hidden = !menu.hidden; });
  // 메뉴 항목이 판·다른 화면을 열어도 ⋯ 메뉴가 그 뒤에 열린 채 남지 않게 한다.
  // 단, 이 메뉴 안에 둔 하위 메뉴를 여는 단추(지도·보드 배경 등)는 상위 메뉴를 닫지 않는다 —
  // 닫으면 하위 메뉴까지 함께 숨겨져 고를 수 없게 된다(#2743).
  menu.addEventListener('click', (event) => {
    const item = event.target.closest?.('button,a');
    if (!item || !menu.contains(item)) return;
    const controls = item.getAttribute?.('aria-controls');
    const submenu = controls ? document.getElementById(controls) : null;
    if (submenu && menu.contains(submenu)) return;
    menu.hidden = true;
  });
  if (boardMode && typeof MutationObserver === 'function') {
    new MutationObserver(reflow).observe(boardMode, {childList: true, subtree: true, attributes: true, attributeFilter: ['hidden']});
  }
  if (bookPlay && typeof MutationObserver === 'function') {
    new MutationObserver(reflow).observe(document.documentElement, {attributes: true, attributeFilter: ['data-book-shape']});
  }
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(reflow);
    observer.observe(bar);
    if (screen === 'board' && header) observer.observe(header);
  } else window.addEventListener('resize', reflow);
  reflow();

  return { bar, title, group, more, menu };
}
