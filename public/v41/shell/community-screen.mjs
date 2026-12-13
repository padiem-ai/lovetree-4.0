// #1092 — 둘러보기를 겹쳐 뜨는 창이 아니라 서재·책·보드·지도와 같은 화면으로 연다(셸 몫).
// 창 모듈(community-panel.mjs)은 showModal()로 창을 열지만, 이 파일이 그 호출을 받아 비모달 화면 열기로 바꾼다.
// 비모달이므로 뒤 덮개가 없어 상단 메뉴가 흐려지지 않고, ×·바깥 누름·Esc 닫기도 없다(창 모듈의 [data-close] 단추는 shell.css가 숨긴다).
// 주소는 창 모듈이 [트리]·[순간] 탭에서 이미 쓰는 #explore·#explore/moments(#1025)를 그대로 쓰고,
// 탭·메뉴로 열 때는 다른 화면과 같은 방식으로 #explore 기록을 새로 쌓는다 — 뒤로 가기가 이전 화면으로 돌아오게.
// 닫기는 브라우저 close 이벤트를 쓰지 않는다 — 그 이벤트는 비동기로 늦게 붚아(실측) 화면을 옮긴 뒤에야
// 창 모듈의 규칙(주소를 '#home'으로 덮기·탭 되살리기·초점 옮기기)이 화면 위에 떨어지기 때문이다.
// 대신 open 속성으로 조용히 닫고, 창 모듈의 close 규칙을 지금 곧바로 돌려(preview 정리·순간 보기 끄기·초점 복귀)
// 주소만 '#home'으로 덮지 않게 되돌린다.
import {openDialog} from '../dialog-host.mjs';
import {isPersonVisitHash} from '../person-route.mjs';
import {isPublicSelectionRoute} from '../selection-location.mjs';
import {loadOnce,warmOnIntent} from './lazy-panel.mjs';
import {recordView} from './usage-views.mjs';
import {t} from '../i18n/index.mjs';

// 창이 아직 불러와지지 않았어도 방문한 공유 트리는 '이 트리만' 범위에서 쓸 수 있다.
export function watchCommunityShare(window=globalThis.window) {
  let shareId='';
  function remember(event) {
    const hash=event?.newURL ? new URL(event.newURL).hash : window?.location?.hash;
    const match=/^#(?:share|visit)\/([^/?]+)/.exec(hash || '');
    if (match) {
      try { shareId=decodeURIComponent(match[1]); } catch { /* 주소가 온전할 때만 기억한다 */ }
    }
  }
  remember();
  window?.addEventListener?.('hashchange',remember);
  return ()=>shareId;
}

// #1924: 둘러보기 창 내용은 index.html이 아니라 panel-templates/에 있고 열 때 붙인다(창 모듈도 같은 자리에 붙이며, 이미 붙었으면 건너뛴다).
// 템플릿도 열 때 받는다 — 첫 화면 HTML과 첫 요청에 싣지 않는다.
function attachCommunityBody(dialog) {
  if (!dialog || dialog.querySelector('#community-search-form')) return;
  void import('../panel-templates/community.mjs').then(({communityBody}) => {
    if (!dialog.querySelector('#community-search-form')) dialog.querySelector('#community-preview')?.insertAdjacentHTML('beforebegin', communityBody);
  }).catch(() => {});
}

function loadCommunityStyle(source) {
  if (!source) return Promise.resolve();
  return new Promise((resolve,reject)=>{
    const link=source.content.firstElementChild.cloneNode();
    link.id='lt-community-style';
    link.onload=resolve;
    link.onerror=()=>{
      link.remove();
      reject(new Error(t('explore.styleLoadFailed')));
    };
    source.after(link);
  });
}

export function createCommunityScreen(deps) {
  const $ = deps.$;
  const setHandled = deps.setHandled;
  const dialog = $('community-panel');
  const button = $('community-menu');
  if (!dialog || !button) return {isOpen: () => false, openRoute: () => {}, close: () => {}};
  // 화면 상태 — iframe·빈 화면은 화면 뒤에 남지 않게 숨긴다(shell.css의 body.community-screen 규칙).
  const paintPage = on => document.body.classList.toggle('community-screen', on);
  // #1940 4번: 목록을 못 불러오면 '불러오는 중' 덮개가 그 사실을 가리지 않고 실패와 '다시 시도'를 보인다.
  document.addEventListener('lt41:explore-load-failed', event => {
    if (!dialog.open) return;
    deps.stageLoading?.fail('explore', {noun: event.detail?.noun, onRetry: event.detail?.retry});
  });
  // #1499: 기존 정렬 선택값과 단추 이름을 맞춘다.
  const paintSortName = () => {
    const select = dialog.querySelector('#community-sort');
    const trigger = dialog.querySelector('.community-sort-trigger');
    const name = select?.selectedOptions[0]?.textContent;
    if (!trigger || !name) return;
    const label = name + ' ▾';
    if (trigger.textContent !== label) trigger.textContent = label;
    if (trigger.getAttribute('aria-label') !== name) trigger.setAttribute('aria-label', name);
  };
  const sortObserver = new MutationObserver(paintSortName);
  sortObserver.observe(dialog, {subtree:true,childList:true,attributes:true,attributeFilter:['aria-selected']});
  paintSortName();
  const viewTabs = () => document.querySelectorAll('nav [data-view]');
  const exploreHash = () => (/^#explore(?:\/moments)?(?:\?|$)/.test(location.hash) ? location.hash : '');
  const shareContext=watchCommunityShare();
  let mountPanel;
  let opening=false;
  let keyboardEntry=false;
  document.addEventListener('pointerdown', () => { keyboardEntry=false; }, true);
  document.addEventListener('keydown', event => {
    if (['Tab','Enter',' '].includes(event.key)) keyboardEntry=true;
  }, true);

  function startExplore() {
    if (opening) return;
    opening=true;
    // #2407 2단계: 둘러보기 열기를 센다(1초 안 중복은 무시한다).
    recordView('view_explore');
    // #1924: 둘러보기 창 내용은 panel-templates/에 있고 열 때 붙인다 — 스타일을 기다리는 동안에도
    // 탭이 쉘 모양으로 서 있게, 창을 열기 시작할 때 내용부터 붙인다.
    attachCommunityBody(dialog);
    deps.stageLoading?.start('explore');
    void mountPanel?.().catch(()=>{
      if (!opening || !exploreHash()) return;
      deps.stageLoading?.fail('explore',{
        noun:t('explore.noun'),
        onRetry:()=>{opening=false;startExplore();}
      });
    });
  }

  function connect(importPanel,mount,notify) {
    const style=loadOnce(()=>loadCommunityStyle($('lt-community-style-source')));
    const load=loadOnce(async()=>{
      const [factory]=await Promise.all([importPanel(),style()]);
      return factory;
    });
    mountPanel=loadOnce(async()=>{
      const factory=await load();
      mount(factory,shareContext);
      document.removeEventListener('lt41-visit-community',openVisit);
      document.removeEventListener('lt41-visit-heart',heartVisit);
      window.removeEventListener('hashchange',warmVisit);
    });
    function warmVisit() {
      const hash=location.hash;
      if (isPublicSelectionRoute(hash) || isPersonVisitHash(hash)) void mountPanel().catch(()=>{});
    }
    async function openVisit(event) {
      const hash=location.hash;
      try {
        await mountPanel();
        if (location.hash===hash) document.dispatchEvent(new CustomEvent(event.type,{detail:event.detail}));
      } catch {
        notify(t('explore.visitCommentsFailed'));
      }
    }
    document.addEventListener('lt41-visit-community',openVisit);
    // #2347: 공감 칩 신호도 창 모듈이 붙을 때까지 기다려 다시 보낸다 — 모듈이 오기 전에 누른 첫 클릭이 사라지지 않게(댓글 칩과 같은 규칙).
    // 모듈이 붙으면 위에서 이 듣는 쪽을 떼므로 두 번 켜지지 않고, 그 뒤의 클릭은 창 모듈이 바로 받는다.
    async function heartVisit(event) {
      const hash=location.hash;
      try {
        await mountPanel();
        if (location.hash===hash) document.dispatchEvent(new CustomEvent(event.type,{detail:event.detail}));
      } catch {
        notify(t('explore.visitHeartsFailed'));
      }
    }
    document.addEventListener('lt41-visit-heart',heartVisit);
    warmOnIntent(button,load);
    window.addEventListener('hashchange',warmVisit);
    warmVisit();
    if (exploreHash()) startExplore();
  }

  // 접기 메뉴와 첫 화면에서도 같은 단추로 들어온다. 목록을 받는 동안에는 갈 곳을 주소에 남긴다.
  button.onclick = () => {
    if (!exploreHash()) location.hash = '#explore';
    startExplore();
  };

  // 창 모듈이 부르는 showModal을 비모달 화면 열기로 바꾼다 — 열기 규칙(탭·메뉴·주소)은 창 모듈의 openPanel 한 벌을 그대로 탄다.
  function openAsScreen() {
    if (dialog.open) return;
    opening=false;
    deps.stageLoading?.start('explore'); // #1026: 카드가 늦으면 불러오는 중을 먼저 띄운다
    openDialog(dialog, {modal:false}); // 비모달 — 뒤 덮개가 없어 상단 메뉴가 그대로 보인다
    paintPage(true);
    // #1765: 둘러보기로 나오면 감상(방문) 상태를 끝낸다 — 안내 줄과 방문 전용 쓰기 차단을 남기지 않는다.
    deps.endVisit?.();
    deps.flowNavigation?.();     // #1094: 서재 전용 보기 방식 토글을 둘러보기 화면에서 접는다
    // 주소도 다른 화면과 같은 방식 — 탭·메뉴로 열 때는 #explore 기록을 새로 쌓는다.
    // 주소(#explore·#explore/moments)로 열렸다면 이미 주소가 있으니 덮지 않는다.
    if (!exploreHash()) { history.pushState(null, '', '#explore'); setHandled?.('#explore'); }
    try { dialog.focus({preventScroll:true,focusVisible:keyboardEntry}); } catch { /* 초점은 그대로 둔다 */ }
  }

  // 모든 닫기 길(화면 이동·로고·공유 판·요청 닫기)이 공용 closeDialog()를 거쳐 이 규칙으로 모인다.
  function closeAsScreen() {
    if (opening) {
      opening=false;
      deps.stageLoading?.cancel();
    }
    if (!dialog.open) return;
    const was = location.hash;
    const hadFocus = document.activeElement;
    dialog.open = false;         // close 이벤트 없이 닫는다 — 늦게 붙는 규칙이 화면을 덮지 않게
    // 창 모듈의 close 규칙을 지금 곧바로 붙린다: 미리 보기 정리·[순간] 보기 끄기·'둘러보기' 탭 표시 내리기·초점 복귀.
    // 탭 되살리기(wasCurrent)는 미리 지운다 — 화면 이동 뒤에는 새 화면의 탭 표시(show)가 정답이므로.
    for (const t of viewTabs()) delete t.dataset.wasCurrent;
    dialog.dispatchEvent(new Event('close'));
    // 규칙이 '#explore' 주소를 '#home'으로 덮으면 되돌린다 — 뒤로 가기가 둘러보기로 돌아오려면 #explore 기록이
    // 살아 있어야 하고, 다른 주소(#my/…·#share/…)로 가는 중에는 그 주소를 덮지 않아야 하기 때문이다.
    if (location.hash === '#home' && was !== '#home') history.replaceState(null, '', was);
    paintPage(false);
    deps.stageLoading?.cancel(); // #1026: 둘러보기를 닫으면 불러오는 중 표시도 거둔다
    deps.flowNavigation?.();     // 둘러보기를 닫으면 서재·책에서 토글이 돌아온다
  }

  // 주소(뒤로·앞으로 가기, 직접 들어온 주소)로 열기 — '둘러보기' 탭을 누른 것과 같은 규칙.
  function openRoute() {
    if (!dialog.open) { button.click(); return; }
    // 이미 열려 있으면 안내 탭을 주소와 맞춘다 — [순간](#explore/moments) 방향은 창 모듈의 hashchange 규칙이 맡는다.
    // 뒤로 가기로 [순간] → [트리]를 복원할 때 새 방문 기록을 만들지 않는다.
    // 실제 탭 표시는 community-panel의 hashchange 처리에서 조용히 동기화한다.
  }
  return {isOpen: () => !!dialog.open, openRoute, open: openAsScreen, close: closeAsScreen, connect};
}
