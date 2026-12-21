import { MSG } from '../frame-messages.mjs';
// 셸의 첫 여정 연결 (#231 1-B③-3).
// 2026-11-08 리팩터링: 동작·문구·주소 형식 변경 0. shell.mjs에서 조건·조회 방식·인자 형태를 바꾸지 않고 그대로 옮겼다.
// 여정 화면(iframe)과 셸 사이의 저장·이동·뒤로가기 기록을 이 파일 하나가 맡는다.
import {journeyEntry, journeySavePlan, journeyRouteHash, parseJourneyRoute} from '../first-journey.mjs';
import {closeDialog} from '../dialog-host.mjs';
import {t} from '../i18n/index.mjs';

export function createJourney(deps) {
  const {$} = deps;
  const getCurrent = deps.getCurrent;
  const setCurrent = deps.setCurrent;
  const getMember = deps.getMember;
  const getSource = deps.getSource;
  const notify = deps.notify;
  const show = deps.show;
  const screens = deps.screens;
  const choose = deps.choose;
  const writeLocation = deps.writeLocation;
  const openLoginStart = deps.openLoginStart;
  const flowNavigation = deps.flowNavigation;
  const setHandled = deps.setHandled;
  // #368: 읽기 전용 게이트의 행선지 — 설정 "내 데이터" 묶음.
  const openSettingsData = deps.openSettingsData;

  let journeyReturn = 'src064-orbit.html';
  let journeyStep = 0;
  let journeySaved = false;
  let journeyRouteOpened = false;

  // 2026-11-07 첫 트리 = 첫 여정(A안, 어두운 무대). 새 트리를 여는 모든 경로가 이 화면으로 오고,
  // 순간 추가·이 순간 수정은 기존 오른쪽 패널을 그대로 쓴다. 저장은 member.apply('new'/'add') 하나뿐이다.
  function journeyReply(message) {
    try { $('view').contentWindow?.postMessage(message, location.origin); } catch {}
  }

  // 2026-11-08 첫 여정 기록: 열 때와 단계를 옴길 때마다 #journey/00~04를 history에 남긴다.
  // 같은 단계로 다시 쓰지 않고, 뒤로가기는 이 기록만 보고 단계 복귀·종료를 정한다.
  function writeJourneyLocation(step, mode = 'push') {
    const hash = journeyRouteHash(step);
    if (location.hash !== hash) {
      const depth = Number(history.state?.lt41Journey) || 0;
      history[mode === 'replace' ? 'replaceState' : 'pushState'](mode === 'replace' ? history.state : {lt41Journey: depth + 1}, '', hash);
    }
    setHandled(hash);
  }

  function noteJourneyStep(step, {replace = false} = {}) {
    if (getCurrent() !== 'first-journey.html') return;
    journeyStep = parseJourneyRoute(journeyRouteHash(step))?.step || 0;
    writeJourneyLocation(journeyStep, replace ? 'replace' : 'push');
  }

  function gotoJourneyStep(step) {
    if (getCurrent() !== 'first-journey.html') { openFirstJourney({step, route: true}); return; }
    journeyStep = parseJourneyRoute(journeyRouteHash(step))?.step || 0;
    try { $('view').contentWindow?.postMessage({type: MSG.journeyGoto, step: journeyStep}, location.origin); } catch {}
    setHandled(location.hash);
  }

  function leaveJourney({replaceHash = false} = {}) {
    if (getCurrent() !== 'first-journey.html') return;
    const target = screens.some(screen => screen[1] === journeyReturn) ? journeyReturn : 'src064-orbit.html';
    journeySaved = false; journeyRouteOpened = false;
    show(target, false);
    if (replaceHash) { history.replaceState(null, '', '#home'); setHandled('#home'); } else setHandled(location.hash);
  }

  // 저장을 마친 뒤(04 이후) 뒤로가기는 성장 단계로 다시 들어가지 않고 첫 화면으로 나간다.
  function finishJourney() {
    journeySaved = false; journeyRouteOpened = false;
    show('src064-orbit.html', false);
    history.replaceState(null, '', '#home');
    setHandled('#home');
  }

  function openFirstJourney({subject = '', step = null, route = false} = {}) {
    const gate = journeyEntry({owned: !!getMember()?.snapshot().owned, writable: !!getMember()?.snapshot().writable, mode: 'new'});
    const routed = route && Number.isFinite(step);
    if (gate.screen === 'login') {
      if (routed) { history.replaceState(null, '', '#home'); setHandled('#home'); }
      openLoginStart('new-tree'); return;
    }
    if (gate.screen === 'settings') {
      if (routed) { history.replaceState(null, '', '#home'); setHandled('#home'); }
      notify(t('journey.readOnly'));
      openSettingsData?.(); return;
    }
    // #2947: 이미 트리가 있으면 첫 여정이 아니라 '새 트리 만들기' 문구와 공개 범위 선택을 보여 준다.
    const newTreeMode = (deps.getModel?.()?.trees?.length || 0) > 0;
    // #2120: 열린 창이 있으면 '새 트리' 화면을 그리기 전에 닫기 확인을 마친다.
    const afterClose = routed ? undefined : () => openFirstJourney({ subject });
    const closed = deps.closePanels?.(afterClose);
    if (!routed && closed === false) return;
    if (screens.some(screen => screen[1] === getCurrent())) journeyReturn = getCurrent();
    if ($('community-panel').open) closeDialog($('community-panel'));
    const start = routed ? parseJourneyRoute(journeyRouteHash(step))?.step || 0 : 0;
    // #1907 a: 새 판이 나온 뒤에는 옛 셸에 새 여정 화면을 붙이지 않는다 — 여정 주소만 적고 새 판으로 다시 연다.
    if (deps.deployTakeOver?.()) { writeJourneyLocation(start, routed ? 'replace' : 'push'); return; }
    setCurrent('first-journey.html');
    journeySaved = false; journeyStep = start; journeyRouteOpened = routed;
    document.body.classList.remove('home-screen');
    document.body.classList.add('lt-journey');
    $('empty').hidden = true;
    const frame = $('view');
    frame.hidden = false;
    deps.unguardFrame?.(frame);
    // #2608: 프레임 이름은 화면 언어를 따른다(사전이 없으면 지금의 한국어 이름).
    // #2947: 트리가 이미 있으면 첫 여정 대신 새 트리 만들기 이름을 쓴다.
    if (newTreeMode) {
      const newTreeName = t('shell.screenNewTree');
      const newTreeTitle = t('shell.frameTitle', { screen: newTreeName && newTreeName !== 'shell.screenNewTree' ? newTreeName : '새 트리 만들기' });
      frame.title = newTreeTitle && newTreeTitle !== 'shell.frameTitle' ? newTreeTitle : '러브트리 · 새 트리 만들기';
    } else {
      const journeyName = t('shell.screenJourney');
      const journeyTitle = t('shell.frameTitle', { screen: journeyName && journeyName !== 'shell.screenJourney' ? journeyName : '첫 여정' });
      frame.title = journeyTitle && journeyTitle !== 'shell.frameTitle' ? journeyTitle : '러브트리 · 첫 여정';
    }
    const query = new URLSearchParams();
    if (subject) query.set('subject', subject);
    if (routed) query.set('step', String(start));
    if (newTreeMode) query.set('mode', 'new');
    const suffix = query.toString();
    frame.contentWindow.location.replace(new URL('/v41/views/first-journey.html' + (suffix ? '?' + suffix : ''), location.origin).href);
    flowNavigation();
    writeJourneyLocation(start, routed ? 'replace' : 'push');
    // 이슈 933: 첫 여정 화면에서는 첫 트리 안내 판을 띄우지 않는다(아직 트리를 만들기 전이다).
    deps.syncTips?.();
  }

  // #2995: 첫 여정 저장 뒤 늦게 도착한 영상 제목을 저장된 순간에 채운다(자동 제목 교정은 domain cacheMomentMediaMetadata 규칙).
  function fillJourneyTitle({treeId, momentId, url, mediaMetadata} = {}) {
    if (getSource() !== 'server' || !getMember()?.snapshot().owned || !getMember().snapshot().writable) return false;
    const title = typeof mediaMetadata?.title === 'string' ? mediaMetadata.title.trim() : '';
    if (!treeId || !momentId || !url || !title) return false;
    try {
      getMember().apply('backfillTitles', {items: [{treeId, momentId, url, mediaMetadata: {title}}]});
      return true;
    } catch {
      return false;
    }
  }

  function saveFirstJourney(draft) {
    if (getSource() !== 'server' || !getMember()?.snapshot().owned) {
      journeyReply({type: MSG.journeyResult, ok: false, message: t('journey.loginToSave')}); return;
    }
    if (!getMember().snapshot().writable) {
      journeyReply({type: MSG.journeyResult, ok: false, message: t('journey.readOnly')}); return;
    }
    let plan;
    try { plan = journeySavePlan(draft); } catch (error) { journeyReply({type: MSG.journeyResult, ok: false, message: error.message}); return; }
    try {
      let treeId = plan.treeId, momentId = plan.momentId, firstMomentId = plan.momentId;
      const createdNew = !!plan.first;
      if (plan.first) {
        const created = getMember().apply('new', plan.first, {});
        treeId = created.treeId; firstMomentId = created.momentId; momentId = created.momentId;
      }
      if (plan.second) {
        const added = getMember().apply('add', plan.second, {treeId, momentId});
        momentId = added.momentId;
      }
      const finish = () => journeyReply({type: MSG.journeyResult, ok: true, treeId, firstMomentId, momentId, connected: !!plan.second});
      // #2947: 새 트리의 공개 범위는 기존 서버 공개 API로 저장한다(기본 나만 보기는 서버 기본값과 같아 그대로 둔다).
      // 서버에 트리가 저장된 뒤에 바꿔야 하므로 flushPending 뒤에 부른다. 실패해도 만든 트리는 그대로 알린다.
      if (createdNew && plan.visibility === 'public' && typeof deps.setTreeVisibility === 'function') {
        return Promise.resolve().then(async () => {
          if (typeof getMember().flushPending === 'function') {
            const synced = await getMember().flushPending();
            if (!synced) throw new Error('not_synced');
          }
          await deps.setTreeVisibility(treeId, 'public');
        }).then(() => { finish(); }, () => {
          notify(t('journey.visibilitySaveFailed'));
          finish();
        });
      }
      finish();
    } catch (error) { journeyReply({type: MSG.journeyResult, ok: false, message: error.message}); }
  }

  function openJourneyBook({treeId, firstMomentId} = {}) {
    if (!treeId || !getMember()?.hasMoment(treeId, firstMomentId)) return;
    journeySaved = true;
    setCurrent('track59-sketchbook.html');
    choose(treeId, firstMomentId);
    show(getCurrent());
    writeLocation();
  }

  function closeFirstJourney() {
    if (getCurrent() !== 'first-journey.html') return;
    const depth = Number(history.state?.lt41Journey) || 0;
    if (!journeyRouteOpened && depth > 0) { journeyStep = 0; history.go(-depth); return; }
    leaveJourney({replaceHash: true});
  }

  return {
    noteJourneyStep,
    gotoJourneyStep,
    leaveJourney,
    finishJourney,
    openFirstJourney,
    saveFirstJourney,
    fillJourneyTitle,
    openJourneyBook,
    closeFirstJourney,
    saved: () => journeySaved
  };
}
