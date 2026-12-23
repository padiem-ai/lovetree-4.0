// 회원 기록 불러오기와 저장 상태 반영.
import { MSG } from "../frame-messages.mjs";
import {settleHomeTitleHint} from "../home-title-state.mjs";
import {memberLoginUrl,shouldLoadMemberRecords,markLoginBack} from "../member-entry.mjs";
import {workspaceModel} from "../workspace-model.mjs";
import {t} from "../i18n/index.mjs";
// #2608: 머리줄·빈 화면 단추 글도 화면 언어를 따른다(사전이 없으면 지금의 한국어 문구 그대로).
const said=(key,fallback)=>{const text=t(key);return text&&text!==key?text:fallback;};
import {phase} from "../perf-phase.mjs";
import {createPreviewGate} from "./preview-gate.mjs";
import {createWorkspaceApi, setMemberRefreshStarted} from "../api.mjs";
import {createMemberSession} from "../member-session.mjs";
import {clearCachedWorkspace, readCachedWorkspace, readLoginSubject, forgetLoginSubject, classifySubject} from "../workspace-cache.mjs";
import {parseSelectionRoute,memberStartupView,ownerSelectionRoute,accountPosition,rememberAccountPosition,resolveAccountPosition,stashPendingOwnerRoute,pendingOwnerRoute,takePendingOwnerRoute} from "../selection-location.mjs";
import {accountPresentation,treePickerLabel,treePickerText,treeViewsVisible,writeMenuLabel,headerState,headerPartsFor,readTipsSeen,writeTipsSeen,tipsWanted,unsavedNoticeText,FIRST_TREE_TIPS,homeCenterState,homeStartLoginUrl,readTheme,readLoginIntent,writeTheme,nextTheme,themeButtonLabel,themeButtonAriaLabel,themePressed,appliedTheme,applyThemeAttribute,LOGIN_INTENTS,readPageTurn,writePageTurn,readBookDisplay,writeBookDisplay,bookDisplayVisible,readShelfView,writeShelfView,shelfViewVisible} from "../header-state.mjs";
import {parseJourneyRoute,journeyRouteDecision} from "../first-journey.mjs";
import {screens,screenForView,viewForFile,themedViewFor} from "./navigation.mjs";
import {report} from "../report.mjs";
import {paintMemberStatusMarks} from "./member-status-marks.mjs";
import {mirrorAccountViewPreferences,legacyViewPreferences} from './view-preference-cache.mjs';
import {setTranslationMemberSource} from "../text-translation.mjs";
import {createNotifier, syncedNoticeText, newlyReachedTrees, NOTICE_HIDE_MS} from "./notice.mjs";
import {normalizeTitleDisplay, normalizeAccentColor, normalizeDateStyle, normalizeStartPlace, normalizeShareView, normalizeHomeMoment, normalizeBookDisplay, normalizeShelfView, coverModeOf, normalizeCoverDesign} from "../domain.mjs";
import {askAppConfirm} from "../confirm.mjs";
import {setVisitMode,isVisitMode} from "../visit-mode.mjs";

export function createMemberRuntime(ctx){
  let memberCheckTimer = 0, checkingStill = false; // #1320: 확인이 5초를 넘겼을 때만 조용한 표시를 켠다.
  // #1977: 탈퇴가 끝나지 않은 채 다시 로그인해 새로 열면 작업공간 읽기가 401(account_deleted)이라 회원 화면이 열리지 않는다.
  // 그때만 서버에 남은 탈퇴 단계를 묻고, 남았으면 그 단계만 끝낼 수 있는 단추를 알림에 띄운다(설정 창의 계정 탈퇴만 연다).
  let withdrawalAskedFor=-1;
  async function offerWithdrawalResume(generation){
   if(withdrawalAskedFor===generation)return;
   withdrawalAskedFor=generation;
   const answer=await ctx.accountApi?.account().catch(()=>null);
   if(generation!==ctx.loadGeneration||ctx.member?.snapshot().owned||!answer)return;
   // #2033: 남은 단계가 없는 탈퇴(다 끝남 — 다른 제품 연결만 남아 공통 계정이 유지된 사람)는 이 물음에도 서버가 401 account_deleted 로 답한다.
   // 왜 들어가지지 않는지 알 수 있게 안내 한 줄만 띄운다(단추 없음). 그냥 로그아웃한 손님은 작업공간 읽기 코드가 달라 여기까지 오지 않는다.
   const finished=!answer.ok&&answer.status===401&&answer.code==='account_deleted';
   const pendingDeletion=answer.ok&&answer.pendingDeletion===true;
   const unlink=answer.ok&&answer.pendingUnlink===true,finalOnly=answer.ok&&!unlink&&answer.pendingFinal===true;
   if(!finished&&!unlink&&!finalOnly&&!pendingDeletion)return;
   const text=pendingDeletion?'탈퇴 대기 중이에요. 되살릴까요?':finished?'탈퇴한 계정이에요. 러브트리 기록은 지워졌어요.':finalOnly?'탈퇴가 거의 끝났어요. 마지막 정리를 다시 해 주세요.':'탈퇴가 끝나지 않았어요. 이어서 할까요?';
   const label=pendingDeletion?'되살리기':finalOnly?'마지막 정리 다시 하기':'탈퇴 이어서 하기';
   ctx.noticeQueue.request('withdrawalResume',{
    show:()=>{
     (0,ctx.notify)(text,finished?{hold:true}:{hold:true,action:{label,run:()=>void ctx.shellSettings?.openAccountSettings({section:'withdraw'})}});
     setTimeout(()=>ctx.noticeQueue.release('withdrawalResume'),NOTICE_HIDE_MS+50);
    },
    hide:ctx.hideToast
   });
  }
  function memberStatus(status){
    ctx.shellIntake.flush();
    ctx.shellQuick?.onSaveStatus?.(status);
    const failed=status.dirty&&['offline','rejected','conflict','login','throttled'].includes(status.phase);
   (0,ctx.$)('save-feedback').hidden=!failed;
   (0,ctx.$)('save-message').textContent=failed?
    (status.detail||(status.phase==='login'?'로그인이 만료되어 서버에 저장하지 못했어요.':'서버에 저장하지 못했어요. 이 화면을 닫지 말고 다시 저장해 주세요.'))
       +(status.note?' '+status.note:'')
    :'';
   (0,ctx.$)('save-actions').replaceChildren();
   if(failed){
    if(status.phase==='conflict'){
     // 이슈 644 3번: 충돌 떠는 쉬운 말 + 주 단추 하나(최신 기록 불러오기). 불러오기 전에 이 화면 기록을
     // 자동으로 백업해 기록 손실이 없게 한다. '덮어쓰기'는 '자세히' 안에 둔다 — 저장 규칙은 그대로다.
     (0,ctx.$)('save-message').textContent=status.detail||'';
     const pull=status.actions.find(a=>a.name==='pull');
     if(pull){
      const primary=document.createElement('button');
      primary.className='primary';
      primary.textContent=pull.label||'최신 기록 불러오기';
      primary.onclick=async()=>{(0,ctx.backup)();await ctx.member?.act('pull');};
      (0,ctx.$)('save-actions').append(primary);
     }
     const force=status.actions.find(a=>a.name==='force');
     if(force){
      const more=document.createElement('button');
      more.textContent='자세히';
      more.setAttribute('aria-expanded','false');
      const extra=document.createElement('div');
      extra.className='save-extra';
      extra.hidden=true;
      const overwrite=document.createElement('button');
      overwrite.textContent=force.label||'이 화면 것으로 덮어쓰기';
      overwrite.onclick=async()=>{
       if(!(await askAppConfirm('이 화면의 기록을 서버에 저장하고, 다른 곳에서 바뀐 기록은 지워질 수 있어요. 계속할까요?')))return;
       extra.hidden=true;
       await ctx.member?.act('force');
      };
      const keep=document.createElement('button');
      keep.textContent='현재 기록 백업';
      keep.onclick=ctx.backup;
      extra.append(overwrite,keep);
      more.onclick=()=>{extra.hidden=!extra.hidden;more.setAttribute('aria-expanded',String(!extra.hidden));};
      (0,ctx.$)('save-actions').append(more,extra);
     }
    }
    else{
    for(const a of status.actions.filter(a=>['retry','pull','force','login','backup'].includes(a.name))){
     const b=document.createElement('button');
     b.textContent=a.name==='login'?'새 창에서 로그인':a.label;
     b.onclick=async()=>{
      if(a.name==='backup'){(0,ctx.backup)();return;}
      if(a.name==='login'){forgetLoginSubject(localStorage);/* A-18: 새 로그인은 확인된 계정이 없어지는 일 — 표식을 비우고 새 창으로 보낸다 */window.open(memberLoginUrl(readTheme(localStorage)),'_blank','noopener,noreferrer');return;}
      if(['pull','force'].includes(a.name)&&!(await askAppConfirm(a.name==='pull'
       ?'미저장 변경을 버리고 서버 기록을 불러올까요?'
       :'서버의 최신 기록으로 현재 입력을 덮어쓸까요? 다른 창의 변경이 사라질 수 있습니다.')))return;
      await ctx.member?.act(a.name);
     };
     (0,ctx.$)('save-actions').append(b);
    }
    if(!status.actions.some(a=>a.name==='backup')){const b=document.createElement('button');b.textContent='현재 기록 백업';b.onclick=ctx.backup;(0,ctx.$)('save-actions').append(b);}
    }
   }
   // #1320: 배경 확인은 안내하지 않는다. 5초를 넘길 때만 머리줄에 조용한 점으로 알린다(글자 안내 아님).
   if(status.phase==='checking'){
    checkingStill=true;
    if(!memberCheckTimer)memberCheckTimer=setTimeout(()=>{memberCheckTimer=0;if(checkingStill&&globalThis.document?.documentElement)globalThis.document.documentElement.dataset.ltAuthSlow='1';},5000);
   }else{
    checkingStill=false;
    if(memberCheckTimer){clearTimeout(memberCheckTimer);memberCheckTimer=0;}
    if(globalThis.document?.documentElement)delete globalThis.document.documentElement.dataset.ltAuthSlow;
   }
   if(status.phase==='login'&&!status.dirty)settleHomeTitleHint(false,0,localStorage);
   if(status.phase==='login'&&(status.code==='account_deleted'||status.code==='account_delete_pending'))void offerWithdrawalResume(ctx.loadGeneration);
   // #2351 3단계: 강제 탈퇴 계정은 제재 안내 화면(이의 신청 칸)으로 알린다 — 안내 모듈이 늦게 받아져도 표식으로 이어 본다.
   if(status.phase==='login'&&status.code==='account_suspended'){const root=globalThis.document?.documentElement;if(root)root.dataset.ltSanctionCheck='1';try{globalThis.dispatchEvent?.(new CustomEvent('lt41:sanction-check'));}catch{}}
   if(status.phase==='synced'){
    // #1845: 로그인 확인이 화면보다 늦게 끝나는 경우가 있다 — 확인됐음을 알려, 로그인 상태에 기대는 화면(둘러보기 순간 판의 기억한 범위)이 그때 맞추게 한다.
    try{globalThis.dispatchEvent?.(new CustomEvent('lt41:member-synced'));}catch{}
    // #984: 저장이 서버에서 확인되면(직전 미저장→synced) 열린 화면에 표지·이름 다시 그리기를 알린다.
    // 실패(rejected·offline·conflict·login)에서는 알리지 않는다 — 화면은 원래 표지를 그대로 두고 저장 안내 떠가 실패를 알린다.
    if(ctx.previousDirty){try{for(const f of (0,ctx.frames)())f.contentWindow?.postMessage({type:MSG.treesSaved},location.origin);}catch(error){report(error, '저장 알림 보내기');}}
    // #549: 기록(순간)이 0개인 새 계정의 첫 안내는 '불러왔어요' 대신 첫 순간 안내로(문구는 notice.mjs 한 벌).
    // #905: 자동 저장이 성공하면 알리지 않는다 — 직전에 저장 안 됨이었다면(previousDirty) 방금 저장된 것이다.
    // 알림은 실패·오프라인·충돌(저장 안내 떠)과 사용자가 누른 큰 동작의 완료 확인만 띄운다.
    const momentCount=(ctx.model?.trees||[]).reduce((n,tree)=>n+((tree.moments||[]).length),0);
    settleHomeTitleHint(!!ctx.member?.snapshot()?.owned, momentCount, localStorage);
    // #1076: 서버 기록을 처음 불러왔을 때만 한 번 — 화면 이동·다시 띄우기로 오는 synced 상태에서는 띄우지 않는다.
    // #1320: '불러왔어요' 안내는 없앤다. 남기는 것은 기록 0개 새 계정의 첫 순간 안내(#549)뿐이다.
    if(!ctx.previousDirty&&status.writable&&momentCount===0){
     const text=syncedNoticeText({writable:status.writable,previousDirty:ctx.previousDirty,momentCount}),key='synced:'+String(ctx.member?.snapshot()?.subject||'session');
     // #952: 빈 첫 화면을 미리 열지 않으면 기록 응답이 새 소식 확인보다 앞설 수 있다.
     // 새 소식 띠가 줄에 들어온 뒤 안내를 올려야 먼저 보였다가 가려지는 일이 없다.
     if(!ctx.syncedNoticeKeys.has(key)){
      const generation=ctx.loadGeneration;
      void ctx.shellSettings.updatesReady.then(()=>{
       if(generation!==ctx.loadGeneration||!ctx.member?.snapshot().owned||ctx.syncedNoticeKeys.has(key))return;
       ctx.syncedNoticeKeys.add(key);
       ctx.noticeQueue.request('toast',{maxWait:5000,
        // #1223: 앞선 우선순위 안내에 밀려 지나간 synced 알림이 notifyOnce 기록에 막혀 다시 뜨지 않았다.
        // 중복은 위의 syncedNoticeKeys가 이미 막으므로 일반 notify로 띄운다(선점 뒤 대기열 재표시 허용).
        show:()=>ctx.shellNotice.notify(text,{firstMomentIntro:true}),
        hide:ctx.hideToast
       });
      }).catch(error=>report(error,'새 소식 확인'));
     }
    }
    // #1495(2026-11-27 대표 결정): 소개 물음 창 대신 내 소식에 한 줄 — 조건은 창과 같다(쓰기 가능한 계정, 순간 최소 수 이상,
    // 아직 소개 안 함, 2026-11-30부터 공유되어 공개인 트리만). 화면을 막지 않고 트리마다 한 번만 남긴다. 떠 있던 첫 공개 안내(#538)는 공유 판 설명으로 옮겨 띄우지 않는다.
    if(status.writable)void ctx.offerDiscover?.(newlyReachedTrees(null,(0,ctx.countTreeMoments)()).map(row=>row.treeId));
   }
   else if(status.phase==='login'&&!status.dirty&&document.body.dataset.member==='in')(0,ctx.notify)('로그인이 풀렸어요. 다시 로그인해 주세요.');/* #1175: 로그아웃 상태로 시작할 때(저장 연결 확인 401)는 진입만으로 알림을 띄우지 않는다 — 머리글의 로그인 단추가 이미 길을 알린다. */
   // #1942(#1940 남은 것): 읽기 실패는 화면의 실패 카드(빈 화면 카드·첫 화면 실패 안내, '다시 시도' 포함) 하나로 알린다 —
   // 같은 말을 알림 줄에 또 띄우지 않는다. 이 기기에 기록이 있어(owned) 실패 카드가 뜨지 않을 때만 알림 줄로 알린다.
   else if(!status.dirty&&status.phase==='offline'&&ctx.member?.snapshot().owned)(0,ctx.notify)(status.detail||'내 기록을 불러오지 못했어요.');
   // #1940: 첫 화면 안(그림자 뿌리 속 안내)이 읽을 수 있게 읽기 실패·다시 시도 중을 문서 표식으로 남긴다.
   {const root=globalThis.document?.documentElement;if(root){
    if(!status.dirty&&status.phase==='offline'&&!ctx.member?.snapshot().owned)root.dataset.ltLoadFailed='failed';
    else if(status.phase==='checking'&&root.dataset.ltLoadFailed)root.dataset.ltLoadFailed='retrying';
    else delete root.dataset.ltLoadFailed;
    // #1918 14번: 계정 확인이 끝났는지·끝나지 못했는지를 표식과 신호로 남긴다 — 순간 담기 안내가 이 표식을 기다린다.
    paintMemberStatusMarks(root,status,globalThis);}}
   // #2949: 저장 중에는 '저장 중', 실패했을 때만 '저장 안 됨'이다.
   (0,ctx.$)('write-menu').textContent=status.phase==='throttled'?said('header.unsavedPending','저장 대기')
    :status.phase==='syncing'?said('header.savingShort','저장 중')
    :status.dirty&&['offline','rejected','conflict','login'].includes(status.phase)?said('header.unsavedShort','저장 안 됨')
    :said('shell.writeAdd','＋ 순간 추가');
   // #1487: 로그인 확인을 기다리던 안쪽 화면은 확인이 끝난 이 순간에 빈 상태를 그린다(손님·읽기 실패).
   ctx.settleAuthWait?.();
   // #1109: 내 화면을 먼저 고른 경우 빈 판 안내를 회원 상태 알림이 덮지 않는다.
   if(ctx.current!=='src064-orbit.html'&&ctx.source!=='share'&&!(0,ctx.$)('empty').hidden&&(!window.LT41||(0,ctx.$)('empty').dataset.emptyGuest==='1'||(0,ctx.$)('empty').dataset.emptyFailed==='1'))(0,ctx.paintEmptyForScreen)(ctx.current);
   else{(0,ctx.$)('empty-records').textContent=status.writable?said('empty.firstTreeAction','＋ 첫 트리 만들기'):said('empty.recordsAction','내 기록 불러오기');(0,ctx.$)('empty-records').classList.toggle('primary',!!status.writable);(0,ctx.$)('empty-sample').classList.toggle('primary',!status.writable);}
   ctx.previousDirty=status.dirty;(0,ctx.renderAccount)();(0,ctx.flowNavigation)();document.body.dataset.member=ctx.member?.snapshot().owned?'in':'out';document.body.dataset.treeCount=String(ctx.model?.trees?.length||0);(0,ctx.applyAdvanced)();
  }

  async function startMember(){setMemberRefreshStarted(true);if(!(await (0,ctx.leaveMember)()))return;setVisitMode(false);ctx.backfillStarted=false;ctx.backfillAttempted.clear();const startup=parseSelectionRoute(location.hash);if(startup.scope==='owner')stashPendingOwnerRoute(sessionStorage,location.hash);++ctx.loadGeneration;const generation=ctx.loadGeneration;(0,ctx.clear)(true);ctx.setQuarantinedTreeCount(0);
   const api=createWorkspaceApi({fetchImpl:(url,init)=>fetch(init?.method==='GET'&&url==='/api/workspace'?'/api/workspace?features=bound-writes,delta-writes':init?.method==='GET'&&url.startsWith('/api/workspace?view=open')?url+'&features=bound-writes,delta-writes':url,init)});
   // #1871 첫 열기 미리보기: 주소가 서재·트리·보드·책을 가리킬 때만 쓴다. 첫 화면은 여러 트리의 순간을 함께 쓰고
   // 지도는 기록이 바뀌면 화면을 다시 띄우므로 지금처럼 전체 문서를 기다린다. 책은 고른 트리 하나를 그리고 다른 트리는
   // 트리 메뉴·'다른 트리 보기'의 이름·표지·순간 수만 쓰며, 전체 문서가 오면 화면을 다시 띄우지 않고 제자리에서 다시 그린다(canRefresh).
   // 돌려주는 값: 미리보기를 쓰지 않으면 undefined,
   // 쓰면 먼저 받을 트리 id(주소 → 이 기기에 남은 마지막 위치 순, 없으면 null — 서버가 첫 트리를 고른다).
   const openTreeId=()=>{
    const active=parseSelectionRoute(location.hash);
    const route=active.scope==='owner'?active:pendingOwnerRoute(sessionStorage);
    const view=route?route.view:(active.scope==='screen'&&active.explicit?active.view:null);
    if(!['shelf','tree','board','book'].includes(view))return undefined;
    // #2001: 표식 계정의 마지막 위치는 지금 세션이 그 계정으로 확인되지 않았을 때(다른 계정·로그인 풀림) 쓰지 않는다.
    const marker=readLoginSubject(localStorage),kind=classifySubject(session?.identity?.(),marker);
    return route?.treeId||(kind==='other'||kind==='out'?null:accountPosition(localStorage,marker)?.treeId)||null;
   };
   // 미리보기 화면이 그려질 때까지만 전체 문서 적용을 미룬다(shell/preview-gate.mjs — 4초 상한의 까닭이 거기 있다).
   const afterPreview=createPreviewGate({target:window,eventName:MSG.viewReady,hasScreen:()=>generation===ctx.loadGeneration&&!!window.LT41});
   let initialized=false,startupNotice='',session,previewMissing=null;
   session=createMemberSession({api,openTreeId,afterPreview,onGuard:read=>(0,ctx.workspaceGuardNotice)(read),onQuarantinedCount:count=>{if(generation===ctx.loadGeneration)ctx.setQuarantinedTreeCount(count);},onState:(state,selection,meta)=>{if(generation!==ctx.loadGeneration||meta?.trashOnly)return;try{
    // 계정 응답이 도착하면 프레임을 다시 띄우기 전에 기기 첫 그림 캐시부터 맞춘다.
    mirrorAccountViewPreferences(localStorage,state.prefs);
    // 4.1 기억 보드 저장·트리 편집(#984)·한마디 저장/자동 제목 보정(#1001): 화면이 이미 자기 상태를 들고 있으므로 셸은 모델만 갱신하고 iframe을 다시 그리지 않는다.
    if(meta?.board||meta?.tree||meta?.moment){const projected=phase('model',()=>workspaceModel({revision:0,state},undefined,{validated:true}));ctx.model=projected;(0,ctx.sendFirstTreeGuide)?.();if(window.LT41){const tree=projected.trees.find(t=>t.id===window.LT41.tree.id);if(tree){window.LT41.tree=tree;window.LT41.trees=projected.trees;window.LT41.writable=meta.board?true:(ctx.source==='server'&&!!ctx.member?.snapshot().writable);if(meta.moment&&!meta.story){if(!meta.preserveSelection&&selection?.momentId&&tree.moments.some(m=>m.id===selection.momentId))window.LT41.momentId=selection.momentId;try{for(const f of (0,ctx.frames)())f.contentWindow?.postMessage({type:MSG.momentsSaved,treeId:tree.id,momentId:window.LT41.momentId},location.origin);}catch{}}}}return;}const snapshot=session.snapshot(),saved=accountPosition(localStorage,snapshot.subject)||{};
     // #1871: 미리보기는 서버가 주인을 확인하고 내준 기록이다. 확인이 끝나기 전에도 썸네일을 내 기록처럼 그린다(media-preview의 mediaContext).
     ctx.ownerVerified=snapshot.preview===true;
     const active=parseSelectionRoute(location.hash),pending=!initialized&&active.scope!=='owner'?pendingOwnerRoute(sessionStorage):null,route=active.scope==='owner'?active:pending;let requested=selection||(0,ctx.stateSelection)();
     if(snapshot.owned)(0,ctx.reflectTheme)(state.prefs?.theme);
     if(!initialized){if(route)requested=route;else if(!selection)requested=saved;
      // #583 '이 순간 열기': 맨 처음 주소(#my/network?tree=…&moment=…)로 열 때도 지도가 그 순간을 가운데 두게 한다 —
      // 뒤의 주소 이동(applyBrowserLocation)과 같은 규칙. 이후 동기화 때는 다시 정하지 않는다(initialized 뒤).
      if(!initialized&&route?.scope==='owner'&&(route.view==='network'||route.view==='board')&&route.momentId){
       if(route.view==='network')(0,ctx.requestNetworkOpen)(route.momentId);else (0,ctx.requestBoardOpen)(route.momentId);
      }
      // #368 3차: 로그인 후 처음 보여 줄 곳(첫 화면/내 트리 전체 보기/이어 읽기). resume이 지금 동작이라 기본값이고,
      // 주소(#my/…·#share/…·#home 등)가 있으면 그 주소가 이긴다(기존 규칙 그대로).
      const startPlace=(()=>{try{return normalizeStartPlace(state.prefs?.startPlace)}catch{return 'resume'}})();
      let view=memberStartupView(active,route,saved,viewForFile(ctx.current));
      if(startPlace!=='resume'&&!route&&active?.scope!=='owner'&&!(active?.scope==='screen'&&active.explicit)&&!pending)view=startPlace==='shelf'?'shelf':'home';
      ctx.current=screenForView(view)[1];}
     // #1109: 같은 화면·같은 트리의 배경 상태 반영은 프레임을 갈지 않는다.
     // 화면이 이미 자기 상태를 들고 있으므로 모델과 창 안 값만 고치고, 기존 '트리 저장' 메시지로 다시 그리게 한다.
     let resolved;
     const projected=phase('model',()=>workspaceModel({revision:0,state},undefined,{validated:true}));
     let position=resolveAccountPosition(projected.trees,requested,saved);
     // #1871 첫 열기 미리보기: 순간이 다 실린 트리만 연다. 주소가 가리킨 트리가 없어 겉만 있는 트리(previewStub)가 골라지면
     // 서버가 먼저 준 트리로 바꾼다. 주소의 트리·순간을 찾지 못했다는 안내는 전체 문서가 온 뒤에 한다.
     if(!initialized&&projected.trees.some(t=>t.previewStub)){
      previewMissing={treeMissing:position.treeMissing,momentMissing:position.momentMissing};
      const real=projected.trees.find(t=>!t.previewStub);
      if(real&&projected.trees.find(t=>t.id===position.position.treeId)?.previewStub){requested={...requested,treeId:real.id,momentId:null};position=resolveAccountPosition(projected.trees,requested,saved);}
     }
     const context=window.LT41;
     const sameTree=context?.tree?.id&&context.tree.id===position.position.treeId;
     const canRefresh=['src064-orbit.html','track59-sketchbook.html','track58-pinboard.html','track32-bookshelf.html','track61-tree.html'].includes(ctx.current);
     if(initialized&&((!meta&&!selection)||meta?.trashMomentRestored)&&sameTree&&canRefresh&&ctx.source==='server'){
      ctx.model=projected;
      const tree=projected.trees.find(t=>t.id===context.tree.id);
      Object.assign(context,{tree,trees:projected.trees,prefs:state.prefs,ownerVerified:ctx.ownerVerified,momentId:position.position.momentId,writable:!!ctx.member?.snapshot().writable});
      document.body.dataset.treeCount=String(projected.trees.length);
      (0,ctx.links)();
      for(const f of (0,ctx.frames)()){try{f.contentWindow?.postMessage({type:MSG.treesSaved,background:true,treeId:tree.id,momentId:context.momentId},location.origin)}catch(error){report(error,'기록 갱신 알림');}}
      resolved=position;
     }else{
      // #1871: 위에서 만든 화면 모델을 그대로 넘긴다(같은 기록으로 모델을 두 번 만들지 않는다).
      resolved=(0,ctx.load)({revision:0,state,validated:true,projected},'server',requested,saved);initialized=true;
     }
     if(window.LT41)window.LT41.prefs=state.prefs;
     // #481: 제목 보기도 같은 이유로 기기 미러를 계정값으로 채운다.
     (0,ctx.rememberTitleDisplay)(state.prefs?.titleDisplay);
     (0,ctx.paintTitleDisplayControls)();
     // #1094: 책/목록 보기도 같은 이유로 기기 미러를 계정값으로 채운다.
     (0,ctx.rememberBookDisplay)(state.prefs?.bookDisplay);
     (0,ctx.paintBookDisplayControls)();
     // #1093: 서재 진열 방식도 같은 이유로 기기 미러를 계정값으로 채운다.
     (0,ctx.rememberShelfView)(state.prefs?.shelfView);
     (0,ctx.paintShelfViewControls)();
     if(!isVisitMode())(0,ctx.rememberShelfOpenMode)(state.prefs?.shelfOpenMode);
     (0,ctx.paintShelfOpenModeControls)();
     if(!ctx.backfillStarted&&snapshot.owned){ctx.backfillStarted=true;void (0,ctx.runTitleBackfill)(state,session);}
     if(snapshot.owned&&resolved.position.treeId){if(viewForFile(ctx.current)!=='home'&&!(0,ctx.onExploreRoute)())(0,ctx.writeLocation)('replace');takePendingOwnerRoute(sessionStorage);const missing=previewMissing||resolved;previewMissing=null;if(route?.scope==='owner'&&missing.treeMissing)startupNotice='이 주소의 기록을 현재 계정에서 찾을 수 없어 최근 위치를 열었어요.';else if(route?.scope==='owner'&&missing.momentMissing)startupNotice='이 주소의 순간을 찾을 수 없어 트리의 시작 순간을 열었어요.';}
   }catch(error){(0,ctx.openFallbackShell)(error);}},onStatus:status=>{if(generation===ctx.loadGeneration)memberStatus(status);},
   navigate:url=>{
    const login=url.startsWith('/auth/login');
    if(login&&parseSelectionRoute(location.hash).scope==='owner')stashPendingOwnerRoute(sessionStorage,location.hash);
    const target=login?memberLoginUrl(readTheme(localStorage)):url==='#start'?'#home':url;
    if(login)markLoginBack(target);
    location.assign(target);
   }
  });
   ctx.member=session;
   setTranslationMemberSource(()=>ctx.member);
   try{
    await session.start();
    if(generation===ctx.loadGeneration&&session.snapshot().owned&&session.snapshot().writable){
      const patch=legacyViewPreferences(session.prefs(),localStorage);
      if(Object.keys(patch).length)session.apply('setPrefs',patch);
    }
   }catch(error){(0,ctx.openFallbackShell)(error);}
   if(generation===ctx.loadGeneration&&session.snapshot().owned){
    (0,ctx.updateAccountControls)();
    if(session.snapshot().writable&&sessionStorage.getItem(ctx.PENDING_NEW)==='1'){sessionStorage.removeItem(ctx.PENDING_NEW);(0,ctx.openEditor)('new');}
    ctx.shellAuth.consumeLoginIntent(session.snapshot());
    if(ctx.resumeAfterStart){const intent=ctx.resumeAfterStart;ctx.resumeAfterStart=null;if(intent==='write')ctx.shellQuick.openWrite();else (0,ctx.openEditor)(intent);}
    // #1907: 새 판으로 다시 열기 전에 담아 둔 쓰기 창 입력을 같은 자리에 되살린다.
    else void ctx.deploySwitch?.restore().catch(error=>report(error,'새 판 되살리기'));
    if(startupNotice)(0,ctx.notify)(startupNotice);
   }
   if(generation===ctx.loadGeneration){const startupJourney=parseJourneyRoute(location.hash);if(startupJourney){if(session.snapshot().owned&&session.snapshot().writable)(0,ctx.openFirstJourney)({step:startupJourney.step,route:true});else{history.replaceState(null,'','#home');ctx.handledHash='#home';}}}
  }

  async function sample(selection={},view){if(!(await (0,ctx.pauseMember)()))return;setVisitMode(false);const tree=await (0,ctx.loadExampleTree)();++ctx.loadGeneration;if(view)ctx.current=view;(0,ctx.load)(null,'example',selection,{},tree);if(view)(0,ctx.writeLocation)();(0,ctx.$)('save-feedback').hidden=true;if((0,ctx.$)('account-settings').open)(0,ctx.$)('account-settings').close();}

  // #1175: 공유 화면 밖으로 나가는 길 한 벌 — share 잔여를 치우고 예시 첫 화면으로 돌아가며, 화면에 남은 '감상' 안내를 거둔다.
  function leaveShare(view){
    setVisitMode(false);
    (0,ctx.hideToast)();
    // 남의 공유에서 로고·뒤로가기로 나가면 방문자 자신의 첫 화면/계정으로 돌아간다.
    if(ctx.member?.snapshot().owned||ctx.visitorAccount){ctx.current=view||'src064-orbit.html';void (0,ctx.startMember)();}
    else void sample({},view);
  }
  Object.defineProperties(ctx,{
    startMember:{value:startMember},
    sample:{value:sample},
    leaveShare:{value:leaveShare}
  });
  return {mount(){
    // #1940: 첫 화면(안쪽 화면)의 '다시 시도'도 같은 읽기 다시 시도를 탄다.
    document.addEventListener('lt41:retry-load',()=>{void ctx.member?.act('retry');});
  }, memberStatus};
}
