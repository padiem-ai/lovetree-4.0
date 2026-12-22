// 셸 진입점: 기능별 모듈을 연결하고 기존 순서로 초기화한다.
import {createExampleLoader} from "./shell/example-loader.mjs";
import {createLazyPanel} from "./shell/lazy-panel.mjs";
import {createNoticeRuntime} from "./shell/notice-runtime.mjs";
import {createLoginPromptRuntime} from "./shell/login-prompt-runtime.mjs";
import {createViewPreferences} from "./shell/view-preferences.mjs";
import {createNavigationMenu} from "./shell/navigation-menu.mjs";
import {createGuestLanguage} from "./shell/guest-language.mjs";
import {createVersionPick} from "./shell/version-pick.mjs";
import {createSessionState} from "./shell/session-state.mjs";
import {createNotices} from "./notices.mjs";
import {createWritingRuntime} from "./shell/writing-runtime.mjs";
import {createAssistRuntime} from "./shell/assist-runtime.mjs";
import {createNavigationRuntime} from "./shell/navigation-runtime.mjs";
import {createFrameSheet} from "./shell/frame-sheet.mjs";
import {createWorkspaceRuntime} from "./shell/workspace-runtime.mjs";
import {createDiscoverRuntime} from "./shell/discover-runtime.mjs";
import {createMemberRuntime} from "./shell/member-runtime.mjs";
import {createSettingsRuntime} from "./shell/settings-runtime.mjs";
import {createBootRuntime} from "./shell/boot-runtime.mjs";
import {createDeploySwitch} from "./shell/deploy-switch.mjs";
import {applyTryFromUrl} from "./try-flags.mjs";
import {readVisitMoodSwitch} from "./visit-mood.mjs";

// #2017: 시험 보기 스위치(?try=이름)는 다른 모듈이 주소를 읽기 전에 한 번 읽어 기억하고 주소에서 뺀다.
applyTryFromUrl(window);
// #2015: 방문 분위기 시제품 스위치(visit-mood)는 방문(내 기기 저장 읽기 막힘)이 시작되기 전인 지금 한 번 읽어 둔다. 읽기만 한다.
readVisitMoodSwitch(window);
// #2078 7번: ☰ '시험 보기' 토글이 셸을 다시 불러오지 않고 스위치를 다시 읽을 때 쓰는 길(부팅 때와 같은 함수).
window.LT41_READ_VISIT_MOOD=()=>readVisitMoodSwitch(window);

const ctx=Object.create(null);
// 모든 함수와 공유 상태를 먼저 연결한다(기존 함수 선언 호이스팅과 같은 순서).
const modules=[
  createExampleLoader(ctx),
  createLazyPanel(ctx),
  createNoticeRuntime(ctx),
  createLoginPromptRuntime(ctx),
  createViewPreferences(ctx),
  createNavigationMenu(ctx),
  createGuestLanguage(ctx),
  createVersionPick(ctx),
  createSessionState(ctx),
  createNotices(ctx),
  createWritingRuntime(ctx),
  createAssistRuntime(ctx),
  createNavigationRuntime(ctx),
  createFrameSheet(ctx),
  createWorkspaceRuntime(ctx),
  createDiscoverRuntime(ctx),
  createMemberRuntime(ctx),
  createSettingsRuntime(ctx),
  createDeploySwitch(ctx),
  createBootRuntime(ctx)
];
// 실제 DOM 및 세션 초기화는 기존 문서 실행 순서 그대로 진행한다.
for(const module of modules)module.mount();
// ?? ?? ?? ?? ????? ?? ? ??? ??? ? ??. ? ????? ?? ???.
let visitSaveMounted=false;
function mountVisitSaveWhenOpen() {
  if(visitSaveMounted || !window.LT41_VISIT_READ_ONLY)return;
  visitSaveMounted=true;
  void import('./visit-tree-save-ui.mjs').then(m=>m.mountVisitTreeSave()).catch(()=>{visitSaveMounted=false;});
}
window.addEventListener('lt41-visit-storage-mode',mountVisitSaveWhenOpen);
mountVisitSaveWhenOpen();
// #2960·#3115: 다른 판으로 가는 길은 머리줄의 판 고르기(#version-open) 하나로 모았다.
// 예전 자리 재기 모듈은 더 부르지 않는다.
