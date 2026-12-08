// 셸 주소 처리 (#231 1-B 후속).
// 2026-11-08 리팩터링: 동작·주소 형식 변경 0. shell.mjs에서 조건·조회 방식을 바꾸지 않고 그대로 옮겼다.
// 지금 화면·선택을 주소(#view, #tree/…, #share/…, #journey/NN)로 읽고 쓰는 일만 맡는다.
import {ownerSelectionRoute,accountPosition,rememberAccountPosition,resolveAccountPosition,parseSelectionRoute,isPublicSelectionRoute,visitSelectionRoute} from '../selection-location.mjs';
import {journeyRouteDecision} from '../first-journey.mjs';
import {screenForView,viewForFile} from './navigation.mjs';
import {MSG} from '../frame-messages.mjs';
import {isCurrentViewMessage} from './view-ready.mjs';
import {isVisitMode,setVisitMode} from '../visit-mode.mjs';
import {rememberVisitReturn} from '../visit-mood.mjs';
import {isPersonHash,isPersonVisitHash,parsePersonHash} from '../person-route.mjs';

export function createLocation(deps) {
  const {$} = deps;
  const getCurrent = deps.getCurrent;
  const setCurrent = deps.setCurrent;
  const getMember = deps.getMember;
  const getSource = deps.getSource;
  const getActiveShareId = deps.getActiveShareId;
  const setHandled = deps.setHandled;
  const show = deps.show;
  const choose = deps.choose;
  const notify = deps.notify;
  const startMember = deps.startMember;
  const showPublicRoute = deps.showPublicRoute;
  const requestNetworkOpen = deps.requestNetworkOpen;
  const requestBoardOpen = deps.requestBoardOpen;
  const journey = deps.journey;
  const gotoJourneyStep = deps.gotoJourneyStep;
  const openFirstJourney = deps.openFirstJourney;
  const finishJourney = deps.finishJourney;
  const leaveJourney = deps.leaveJourney;
  const links = deps.links;
  let handledBoardDetail = !!globalThis.history?.state?.lt41BoardDetail;
  let handledBoardPanel = globalThis.history?.state?.lt58Panel || '';
  let handledVisitMoment = globalThis.history?.state?.lt41VisitMoment;

  function boardDetailOpen() {
    if (getCurrent() !== 'track58-pinboard.html') return false;
    try {
      return !!$('view')?.contentDocument?.querySelector('#detail.open');
    } catch {
      return false;
    }
  }

  function treeDetailOpen() {
    if (getCurrent() !== 'track61-tree.html') return false;
    try {
      const frame = $('view'), doc = frame?.contentDocument;
      // 새로고침으로 프레임이 아직 준비되지 않았을 때 닫힌 것으로 판정하면
      // 기존 detail=1 기록을 지워 복원을 놓친다. 완성된 프레임부터 DOM을 기준으로 한다.
      if (!doc || doc.readyState !== 'complete' || !frame.contentWindow?.__LT_TREE_VIEW__)
        return !!globalThis.history?.state?.lt41TreeDetail;
      return !!doc.querySelector('#treeDetail:not([hidden])');
    } catch {
      return !!globalThis.history?.state?.lt41TreeDetail;
    }
  }

  function locationState() {
    if (getCurrent() === 'track58-pinboard.html') return { lt58Board: true, lt41BoardDetail: boardDetailOpen() };
    // #1525: 보드와 같은 셸 기록 방식을 쓴다. 새로고침·주소 재열기 때 프레임의 ?open=으로 이어진다.
    if (getCurrent() === 'track61-tree.html') return { lt41Tree: true, lt41TreeDetail: treeDetailOpen() };
    return null;
  }

  function boardScroll() {
    try {
      const viewport = $('view')?.contentDocument?.getElementById('viewport');
      return { left: viewport?.scrollLeft || 0, top: viewport?.scrollTop || 0 };
    } catch {
      return { left: 0, top: 0 };
    }
  }

  function pushBoardPanel(state) {
    history.replaceState({
      ...(history.state || {}),
      lt58Board: true,
      lt58MomentId: state?.lt58MomentId,
      lt58View: state?.lt58View,
      lt58Scroll: state?.lt58Scroll
    }, '', location.hash);
    const visitState = isVisitMode() ? {
      lt41VisitShare: getActiveShareId(),
      lt41VisitMoment: window.LT41?.momentId
    } : null;
    history.pushState(visitState ? {...state, ...visitState} : state, '', location.hash);
    handledBoardPanel = state?.lt58Panel || '';
  }

  function ownerPosition() {
    const c = window.LT41;
    return c ? {treeId: c.tree.id, momentId: c.momentId, view: viewForFile(getCurrent())} : null;
  }

  function writeLocation(mode = 'push', boardState = null) {
    // #1443: 개인 페이지가 열려 있는 동안에는 뒤에 남은 감상·책 화면의 늦은 알림이 #u/<아이디> 주소를 덮지 않는다.
    // #1924 59번 2차: 개인 페이지 모듈이 안 불려졌으면 열린 적이 없다 — 닫기 위해 모듈을 읽지 않는다.
    if (isPersonHash(location.hash) && deps.personScreen?.isOpen?.() === true) return;
    const position = ownerPosition();
    const routePosition = getCurrent() === 'track61-tree.html' ? {...position, detail:treeDetailOpen()} : position;
    const owned = getSource() === 'server' && getMember()?.snapshot().owned && position;
    const shareId = getActiveShareId();
    // #1175: 공유 주소는 공유에서 보는 화면(책·보드·지도)에서만 남긴다. 첫 화면·서재 같은 다른 화면으로
    // 나가는 길이 share 주소(#share/<아이디>/home 같은 없는 경로)로 덮이면 그 주소로 다시 들어올 때마다
    // 공유 기록을 새로 읽어 '감상' 안내가 되풀이되고, 로그아웃 상태에서는 공유 상태에서 빠져나오지 못한다.
    const shareView = ['book', 'board', 'network'].includes(viewForFile(getCurrent()));
    // #1443 최근 순간 링크에서 온 순간 선택은 주소 기록에 유지한다(다시 열림·뒤로 가기도 같은 순간). 만든 선택은 다시 쓴다.
    const sharedMoment = getSource()==='share'&&shareView&&/^#share/.test(location.hash)&&new URLSearchParams(location.hash.split('?')[1]||'').get('moment') ? '?moment='+encodeURIComponent(position.momentId) : '';
    const visiting = getSource() === 'share' && isVisitMode();
    const visitView = ['shelf', 'tree', 'book', 'board', 'network'].includes(viewForFile(getCurrent()));
    // #1443 2단계: 사람 아이디로 들어온 방문은 주소도 #u/<아이디>/<보기>로 남긴다(새로고침·공유해도 같은 방문).
    const ownerVisit = isVisitMode() && deps.ownerVisitScreen?.isOpen?.() && visitView;
    const ownerVisitHandle = ownerVisit ? deps.ownerVisitScreen.current?.().handle || '' : '';
    // #2251 2단계: 릴 주소(?reel=1)로 들어오면 책 주소에 릴 표시를 남긴다(받은 사람이 같은 릴을 열게).
    const reelRequested = viewForFile(getCurrent()) === 'book' && parseSelectionRoute(location.hash).reel === true;
    const ownerHash = owned ? ownerSelectionRoute(routePosition) : '';
    const hash = ownerVisit && ownerVisitHandle ? '#u/' + encodeURIComponent(ownerVisitHandle) + '/' + viewForFile(getCurrent()) : visiting && shareId && visitView ? visitSelectionRoute(shareId,viewForFile(getCurrent())) + (reelRequested ? '?reel=1' : '') : getSource() === 'share' && shareId && shareView ? `#share/${shareId}/${viewForFile(getCurrent())}${sharedMoment}` : owned ? ownerHash + (reelRequested ? (ownerHash.includes('?') ? '&reel=1' : '?reel=1') : '') : '#' + viewForFile(getCurrent());
    const screenState = locationState();
    const state = visiting && shareId ? {...screenState, lt41VisitShare:shareId, lt41VisitMoment:position?.momentId} : screenState;
    const detailChanged = !!state?.lt41BoardDetail !== handledBoardDetail;
    if (mode === 'push' && owned && getCurrent() === 'track58-pinboard.html' && globalThis.history?.state?.lt58Board) {
      history.replaceState({
        ...(history.state || {}),
        lt58Board: true,
        lt58MomentId: position?.momentId,
        lt58View: boardState?.lt58View || globalThis.history?.state?.lt58View,
        lt58Scroll: boardState?.lt58Scroll || boardScroll()
      }, '', location.hash);
    }
    if (location.hash !== hash) history[mode === 'replace' ? 'replaceState' : 'pushState'](state, '', hash);
    // 같은 주소에서는 담긴 상태가 달라졌을 때만 바꾼다(#1297 '같은 주소는 바꾸지 않음'과 #1292 보드 상태 기록을 함께 지킨다).
    else if (mode === 'replace' && JSON.stringify(globalThis.history?.state ?? null) !== JSON.stringify(state ?? null)) history.replaceState(state, '', hash);
    else if (detailChanged || (visiting && mode === 'push' && state?.lt41VisitMoment !== history.state?.lt41VisitMoment)) history.pushState(state, '', hash);
    handledBoardDetail = !!state?.lt41BoardDetail;
    handledBoardPanel = '';
    handledVisitMoment = state?.lt41VisitMoment;
    setHandled(hash);
    if (owned) rememberAccountPosition(localStorage, getMember().snapshot().subject, position);
  }

  function applyBrowserLocation() {
    const historyState = globalThis.history?.state;
    // #2015: 방문 밖에서 방문으로 들어올 때 들어오기 전 주소를 기억한다 — 문패 띠의 '나가기'가 그 화면으로 돌아간다.
    {
      const previousHash = deps.getHandled();
      const visitHash = hash => isPublicSelectionRoute(hash) || isPersonVisitHash(hash);
      if (visitHash(location.hash) && previousHash && !visitHash(previousHash)) rememberVisitReturn(previousHash);
    }
    // #1443 3단계: 공유 주소(#share/…)도 방문 화면으로 열리므로, 방문 중 공유 주소를 따라가도 방문 상태(기기 저장 막기)를 잠시도 끄지 않는다.
    if (isVisitMode() && !isPublicSelectionRoute(location.hash) && !isPersonVisitHash(location.hash)) setVisitMode(false);
    // #1443 3단계: 방문(공개 감상) 밖 주소로 오면 '공개된 트리를 감상하는 화면이에요…' 안내를 바로 거둔다(약 8초 남던 것).
    if (!isPublicSelectionRoute(location.hash) && !isPersonVisitHash(location.hash)) deps.dismissVisitorIntro?.();
    const detailOpen = historyState?.lt58Board ? !!historyState.lt41BoardDetail : parseSelectionRoute(location.hash).view === 'board';
    const panel = historyState?.lt58Panel || '';
    if (location.hash === deps.getHandled() && detailOpen === handledBoardDetail && panel === handledBoardPanel && historyState?.lt41VisitMoment === handledVisitMoment) return;
    // #1919: 주소·방문 순간은 그대로이고 보드 판 기록(큰 보기·상세 열림)만 바뀐 뒤로·앞으로 가기인지.
    const sameBoardPlace = !!historyState?.lt58Board && location.hash === deps.getHandled() && historyState?.lt41VisitMoment === handledVisitMoment;
    handledBoardDetail = detailOpen;
    handledBoardPanel = panel;
    handledVisitMoment = historyState?.lt41VisitMoment;
    setHandled(location.hash);
    const journeyRoute = journeyRouteDecision({hash: location.hash, open: getCurrent() === 'first-journey.html', saved: journey.saved()});
    if (journeyRoute.action === 'goto') { gotoJourneyStep(journeyRoute.step); return; }
    if (journeyRoute.action === 'open') { openFirstJourney({step: journeyRoute.step, route: true}); return; }
    if (journeyRoute.action === 'finished') { finishJourney(); return; }
    if (journeyRoute.action === 'leave') { leaveJourney(); return; }
    // #1092: 둘러보기도 화면이다 — 주소(#explore·#explore/moments)로 돌아오면(뒤로·앞으로 가기) 둘러보기 화면을 연다.
    // #1443 2단계: 사람 아이디 기준 방문은 공개 #visit 화면을 열고, 그 뒤의 일반 화면 이동은 기존 공유 주소를 쓴다.
    if (isPersonVisitHash(location.hash)) {
      // 개인 페이지는 방문 화면이 열릴 때(show) 닫는다 — 먼저 닫으면 스크롤 자리를 읽지 못해 돌아올 때 잃는다.
      deps.communityScreen?.close?.();
      deps.ownerVisitScreen?.openRoute({handle:parsePersonHash(location.hash).handle,view:parsePersonHash(location.hash).view||'shelf'});
      return;
    }
    // #1443: 개인 페이지(#u/<공개 아이디>)도 둘러보기처럼 화면이다 — 공유 감상 상태는 그대로 두어 뒤로 가기로 돌아온다.
    if (isPersonHash(location.hash)) { deps.communityScreen?.close?.(); deps.ownerVisitScreen?.finish?.(); deps.personScreen?.openRoute(); return; }
    deps.ownerVisitScreen?.finish?.();
    // #1924 59번 2차: 개인 페이지 모듈이 안 불려졌으면 열린 적이 없다 — 닫기 위해 모듈을 읽지 않는다.
    if (deps.personScreen?.__ready?.()) deps.personScreen.close();
    if (/^#explore/.test(location.hash)) { deps.communityScreen?.openRoute(); return; }
    deps.communityScreen?.close?.();
    const route = parseSelectionRoute(location.hash);
    // #1919 덧붙임 2: 공개 보드에서 큰 보기·상세를 닫으면(같은 주소로 뒤로) 보드를 다시 불러오지 않는다 — 내 보드(아래 owner 길)처럼
    // 판에 기록해 둔 자리·고른 순간·스크롤만 돌려준다. 다시 부르면 들어온 주소의 순간으로 돌아가고 휴대폰은 맨 위로 갔다.
    if (route.scope === 'public' && sameBoardPlace && route.view === 'board' && getSource() === 'share' && getCurrent() === 'track58-pinboard.html' && getActiveShareId() === route.shareId) {
      $('view')?.contentWindow?.postMessage({ type: MSG.boardRestore, momentId: historyState.lt58MomentId || window.LT41?.momentId, detailOpen, view: historyState.lt58View, scroll: historyState.lt58Scroll, panel: historyState.lt58Panel, cinemaIndex: historyState.lt58CinemaIndex }, location.origin);
      return;
    }
    if (route.scope === 'public') { showPublicRoute(route); return; }
    // #1175: 공유 화면을 본 뒤 남은 share 잔여를 치운다 — 뒤로 가기·주소로 비공유 화면(첫 화면 등)에
    // 돌아왔을 때 share 상태가 남으면 탭 줄이 숨고(서재 단추에 닿지 않음) 화면을 옮길 때마다
    // 공유 기록을 다시 읽어 '감상' 안내가 되풀이된다. 내 기록 주소(owner)는 기존 로그인 이어 주기 그대로 둔다.
    if (getSource() === 'share' && route.scope !== 'owner') { deps.leaveShare?.(screenForView(route.view)[1]); return; }
    const previousFile = getCurrent();
    setCurrent(screenForView(route.view)[1]);
    if (route.scope === 'owner') {
      if (getSource() !== 'server' || !getMember()?.snapshot().owned) { show(getCurrent(), false); void startMember(); return; }
      const saved = accountPosition(localStorage, getMember().snapshot().subject) || {}, resolved = resolveAccountPosition(deps.getModel()?.trees || [], route, saved);
      // #1525: 주소의 detail=1을 보드의 셸 상태와 같은 방식으로 복원한다.
      if(route.view==='tree'&&route.detail&&resolved.position.momentId===route.momentId)history.replaceState({...history.state,lt41Tree:true,lt41TreeDetail:true},'',location.hash);
      // #583 '이 순간 열기': 주소가 지도(network)의 특정 순간을 가리키고 그 순간을 실제로 찾았을 때만
      // 지도가 그 순간을 가운데 두고 열리게 한다(찾지 못했으면 시작 순간 안내만 — 가운데 뜸 없음).
      // choose()가 안에서 show()로 지도 프레임을 새로 띄우므로, 표시는 choose 전에 남긴다.
      if (route.view === 'network' && route.momentId && resolved.position.momentId === route.momentId) requestNetworkOpen(route.momentId);
      // #891: 보드 주소가 특정 순간을 가리키고 그 순간을 찾았을 때만 상세 판 자동 열림을 요청한다.
      if (route.view === 'board' && previousFile === 'track58-pinboard.html' && window.LT41?.tree?.id === resolved.position.treeId) {
        choose(resolved.position.treeId, resolved.position.momentId, true);
        const frame = $('view')?.contentWindow;
        const state = globalThis.history?.state;
        frame?.postMessage({ type: MSG.boardRestore, momentId: resolved.position.momentId, detailOpen, view: state?.lt58View, scroll: state?.lt58Scroll, panel: state?.lt58Panel, cinemaIndex: state?.lt58CinemaIndex }, location.origin);
        links?.();
      } else {
        if (route.view === 'board') requestBoardOpen?.(detailOpen && resolved.position.momentId === route.momentId ? route.momentId : null);
        choose(resolved.position.treeId, resolved.position.momentId);
      }
      if (resolved.treeMissing || resolved.momentMissing) {
        writeLocation('replace');
        notify(resolved.treeMissing ? '이 주소의 기록을 현재 계정에서 찾을 수 없어 최근 위치를 열었어요.' : '이 주소의 순간을 찾을 수 없어 트리의 시작 순간을 열었어요.');
      } else rememberAccountPosition(localStorage, getMember().snapshot().subject, {...resolved.position, view: route.view});
      return;
    }
    show(getCurrent(), false);
  }

  addEventListener('message', event => {
    if (event.origin !== location.origin || event.data?.type !== MSG.boardPanel) return;
    const frame = [$('view'), $('view-next')].find(item => item && item.contentWindow === event.source);
    if (!frame || !isCurrentViewMessage(frame, event.data.transitionToken)) return;
    pushBoardPanel(event.data.state);
  });
  addEventListener('popstate', applyBrowserLocation);
  addEventListener('hashchange', applyBrowserLocation);

  return {ownerPosition, writeLocation, applyBrowserLocation};
}
