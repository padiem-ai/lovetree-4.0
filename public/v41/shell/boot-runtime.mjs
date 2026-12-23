// 첫 화면 시작과 로그인·종료 안내.
import {memberLoginUrl,shouldLoadMemberRecords,markLoginBack,clearLoginBack} from "../member-entry.mjs";
import {settleHeaderAuth} from './header-initial.mjs';
import {settleHomeTitleHint} from '../home-title-state.mjs';
import {createNotifier, syncedNoticeText, NOTICE_HIDE_MS} from "./notice.mjs";
import {LOGIN_NOTICE_PARAM, loginNoticeText, loginNoticeButton, loginNoticeFrom} from "./login-notice.mjs";
import {unreadableTreeBackupNotice} from "./notice-runtime.mjs";
import {isPersonHash,isPersonVisitHash,parsePersonHash} from "../person-route.mjs";
import {uploadsEnabled} from "../private-upload.mjs";
import {t} from "../i18n/index.mjs";
import {backupFileFromRead, fetchOwnExtras, fileContainsPrivateMemo} from "../backup-file.mjs";

async function confirmPrivateMemo(message){
  if(typeof globalThis.LT41Confirm?.ask==='function')return globalThis.LT41Confirm.ask(message);
  return false;
}

export function createBootRuntime(ctx){
  function backup(){
   // #1871: 첫 열기 미리보기 동안 화면이 가진 것은 트리 요약과 고른 트리뿐이다. 그것을 내 기록 전체인 양 내려받게 하지 않는다.
   if(ctx.member?.snapshot?.().preview===true){(0,ctx.notify)('내 기록을 확인하는 중이에요. 잠시 뒤 다시 눌러 주세요.');return false;}
   const data=ctx.member?.state();
   if(!data){(0,ctx.notify)('백업할 내 기록이 없어요.');return false;}
   return backupAsync(data);
  }
  async function backupAsync(data){
   const stop={aborted:false};
   const doc=typeof document?.getElementById==='function'?document:null;
   const trigger=doc?.getElementById('advanced-backup')||null;
   const note=doc?.getElementById('settings-backup-progress')||null;
   const stopBtn=doc?.getElementById('settings-backup-stop')||null;
   if(stopBtn)stopBtn.onclick=()=>{stop.aborted=true;};
   const paint=(text,show)=>{
    if(note){note.hidden=!show;note.textContent=show?text:'';}
    if(stopBtn)stopBtn.hidden=!show;
   };
   if(trigger)trigger.disabled=true;
   try{
    let failed=0, extras=null, stopped=false;
    if(ctx.member?.snapshot?.().owned&&Array.isArray(data.trees)&&data.trees.length){
     const ids=data.trees.map(tree=>tree&&tree.id).filter(id=>typeof id==='string'&&id);
     const loaded=await fetchOwnExtras(ids, globalThis.fetch, {
      signal:stop,
      onProgress({done,total,waiting}){
       const show=total>120||waiting;
       paint(t('settings.backupProgress',{done,total}),show);
      }
     });
     paint('',false);
     extras=loaded.byTree;
     failed=loaded.failed;
     stopped=loaded.stopped;
    }
    const file=backupFileFromRead(data, {byTree:extras, stopped, failed});
    if(!file)return false;
    if(fileContainsPrivateMemo(file)){
     const agreed=await confirmPrivateMemo(t('settings.backupPrivate'));
     if(!agreed)return false;
    }
    const a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(file,null,2)],{type:'application/json'}));
    a.href=url;a.download='lovetree-draft.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),0);
    if(failed)(0,ctx.notify)(t('settings.backupExtrasFailed',{count:failed}));
    const warning=unreadableTreeBackupNotice(ctx.quarantinedTreeCount);
    // 설정 화면 안에서는 클릭 확인 줄 하나로 알린다. 다른 백업 입구는 기존 토스트를 쓴다.
    if(warning&&!document.getElementById('account-settings')?.open)(0,ctx.notify)(warning,{hold:true});
    return true;
   }finally{
    paint('',false);
    if(trigger)trigger.disabled=false;
   }
  }

  function openAssets(opener=document.activeElement){if(!uploadsEnabled())return;if(!ctx.member?.snapshot().owned){(0,ctx.notify)('로그인한 뒤 내가 올린 사진·영상을 확인할 수 있어요.');return;}ctx.shellDialogs.rememberOpener(opener);(0,ctx.panel)('account-assets');ctx.uploads.openAssets();}

  function usePrivateAsset(){
   if(ctx.source!=='server'||!ctx.member?.snapshot().owned){(0,ctx.openLoginStart)('new-tree');return false;}
   if(!ctx.member.snapshot().writable){(0,ctx.notify)('서버 편집 연결이 아직 준비되지 않았어요. 기록은 안전하게 읽을 수 있습니다.');(0,ctx.openAccountData)();return false;}
   if(!window.LT41){(0,ctx.openEditor)();(0,ctx.notify)('새 트리를 만든 뒤 순간에 파일을 첨부할 수 있어요.');return false;}
   if(!window.LT41.momentId){(0,ctx.notify)('순간을 먼저 연 뒤 내가 올린 사진·영상을 첨부할 수 있어요.');return false;}
   if(!(0,ctx.$)('write-panel').open)(0,ctx.openEditor)('add');
   return (0,ctx.$)('write-panel').open;
  }
  Object.defineProperties(ctx,{
    backup:{value:backup},
    openAssets:{value:openAssets},
    usePrivateAsset:{value:usePrivateAsset}
  });
  return {mount(){
    clearLoginBack();
    // #3115: 4.1 에서 로그인 링크를 눌러 떠날 때 표식을 남긴다(루트 '/' 로 돌아오면 고른 판으로 넘기지 않고 하던 화면을 잇는다).
    document.addEventListener('click',event=>{
     if(event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
     const link=event.target?.closest?.('a[href]');
     if(!link||link.target==='_blank')return;
     try{const u=new URL(link.getAttribute('href'),location.href);if(u.origin===location.origin&&u.pathname==='/auth/login')markLoginBack(u.href)}catch{}
    },true);
    let handleRouteTries=0;
    const openHandleRoute=()=>{
     if(location.hash!=='#settings/handle')return;
     if(document.body.dataset.member==='in'){void (0,ctx.openAccountSettings)?.({section:'handle'});return;}
     if(++handleRouteTries<60)setTimeout(openHandleRoute,100);
    };
    openHandleRoute();
    addEventListener('hashchange',()=>{handleRouteTries=0;openHandleRoute();});
    if(ctx.initialRoute.scope==='public')(0,ctx.showPublicRoute)(ctx.initialRoute);
    else if((0,ctx.onExploreRoute)()){/* #1025: 둘러보기가 자기 주소를 연다 — 예시 로드로 주소를 덮지 않는다. #1092: [트리] 보기(#explore)는 화면으로 바로 연다 — [순간](#explore/moments)은 창 모듈이 자기 주소로 연다. */
     if(location.hash==='#explore')ctx.shellCommunityScreen.openRoute();
     // #1443 2단계: #u/<아이디>/<보기>는 방문 모드로 열고, #u/<아이디>만은 개인 페이지로 연다.
     if(isPersonVisitHash(location.hash)){
      const route=parsePersonHash(location.hash);
      ctx.shellOwnerVisitScreen?.openRoute({initial:true,handle:route?.handle,view:route?.view||'shelf'});
     // #1443: 개인 페이지 주소로 바로 들어왔으면 그 화면을 연다(예시·내 기록 불러오기가 주소를 덮지 않는다).
     }else if(isPersonHash(location.hash))ctx.shellPersonScreen?.openRoute({initial:true});
     // #1844: 둘러보기 주소로 바로 들어온 방문자는 예시도 내 기록도 받지 않아 머리줄 인증 확인(dataset.ltAuthPhase)이
     // 'pending'에 머물렀다. 다음 화면 전환이 그 확인을 기다리며 '불러오는 중'에서 멈췄다. 확인할 세션이 없으면 지금 손님으로 확정한다.
     // #1963: 확정하기 전에 머리줄을 손님 모양(쓰기 메뉴 숨김 등)으로 먼저 그린다. 확정이 먼저 나가면 대기 중 숨김이 풀린 쓰기 메뉴가
     // 한두 그림 동안 보였다가 사라져 머리줄 단추 묶음이 134px 넓어졌다 줄었다(첫 머리줄 시험의 8px 초과 이동).
     if(!shouldLoadMemberRecords(location.search,document.cookie,location.hash)&&!ctx.shellIntake.pending()){(0,ctx.flowNavigation)?.();settleHeaderAuth(false);}
    }
    else if(shouldLoadMemberRecords(location.search,document.cookie,location.hash)||ctx.shellIntake.pending()){
     // #1026 E: 기존 사용자는 예시를 받지 않는다. 주소가 정해지는 즉시 빈 틀을 세우고,
     // 아래 startMember()가 기록을 받는 대로 화면 iframe을 연다 — example.mjs 요청 0.
     (0,ctx.clear)(true);
    }else{
     // 로그아웃·신규 사용자는 예시가 실제 내용이므로 필요한 이 순간에만 동적으로 받는다.
     ctx.shellStageLoading.start('home');
     ctx.exampleInitializing=true;
     void (0,ctx.loadExampleTree)().then(tree=>{if(ctx.source!=='server'&&ctx.source!=='share')(0,ctx.load)(null,'example',{}, {},tree);ctx.exampleInitializing=false;settleHomeTitleHint(false,0,localStorage);settleHeaderAuth(false);}).catch(()=>{ctx.exampleInitializing=false;settleHomeTitleHint(false,0,localStorage);settleHeaderAuth(false);});
    }

    // #2200: 나가기 확인은 맨 위 문서 하나만 건다. 프레임도 따로 물으면 한 번의 이동에 확인 창이 둘 떠 브라우저가 막고 경고를 남긴다.
    // 맨 위 문서는 자기 변경과 같은 출처 화면 프레임의 변경을 함께 보고 한 번만 묻는다. 프레임이 다른 출처이거나 읽을 수 없으면 무시한다.
    const unsavedHere=()=>!!(ctx.member?.snapshot().dirty||(0,ctx.formDirty)()||(0,ctx.treeDirty)());
    globalThis.__LT_FRAME_UNSAVED__=unsavedHere;
    const framesUnsaved=()=>{
     for(const f of (ctx.frames?.()||[])){
      try{if(f.contentWindow?.__LT_FRAME_UNSAVED__?.())return true;}catch{}
     }
     return false;
    };
    addEventListener('beforeunload',e=>{
     if(window!==window.top)return;
     // #1907: 새 판으로 다시 불러오기는 쓰던 내용을 기기에 담은 뒤에만 나간다 — 나가기 확인을 띄우지 않는다.
     if(globalThis.LT41DeployRecovery?.leaving?.())return;
     if(unsavedHere()||framesUnsaved()){e.preventDefault();e.returnValue='';}
    });

    if(shouldLoadMemberRecords(location.search,document.cookie,location.hash)||ctx.shellIntake.pending())void (0,ctx.startMember)().catch(error=>(0,ctx.openFallbackShell)(error));

    // 로그아웃으로 다시 연 문서에서는 '로그인이 필요해요' 대신 이 안내를 한 번 띄운다.
    try{if(sessionStorage.getItem('lt41.logoutNotice')==='1'){sessionStorage.removeItem('lt41.logoutNotice');(0,ctx.notify)('로그아웃했어요.');}}catch{}

    // #1175: 로그인 콜백이 거절되면 서버가 JSON 대신 이 표지를 달아 /v41/로 보낸다.
    // 날 글자 대신 한 줄 안내와 다시 로그인 단추를 보여 주고, 표지는 주소에서 걷어 다시 뜨지 않게 한다.
    if(loginNoticeFrom(location.search)){
     try{const clean=new URL(location.href);clean.searchParams.delete(LOGIN_NOTICE_PARAM);history.replaceState(null,'',clean.pathname+clean.search+clean.hash);}catch{}
     // 첫 화면의 다른 안내(새 소식 띠·첫 트리 안내)보다 먼저 보인다 — 그 쪽이 뜨며 토스트를 감추지 못하게 한다.
     ctx.noticeQueue.request('loginNotice',{
      show:()=>{
       (0,ctx.notify)(loginNoticeText(),{hold:true,action:{label:loginNoticeButton(),run:()=>(0,ctx.openLoginStart)('first')}});
       setTimeout(()=>ctx.noticeQueue.release('loginNotice'),NOTICE_HIDE_MS+50);
      },
      hide:ctx.hideToast
     });
    }
  }};
}
