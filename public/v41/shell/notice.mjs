// 셸 안내(토스트) 한 벌 (#353 후속): 담기·중복·로그인 필요 안내가 상태 안내보다 먼저 보인다.
// 상태 안내('내 기록을 불러왔어요.' 등)는 다음 상태 변화에 다시 올 수 있는 정보지만, 방금 한 행동의
// 결과 안내는 한 번뿐이다. 그래서 결과 안내는 holdMs 동안 지키고, 그동안 상태 안내는 덮지 않는다.
// 시계·타이머를 주입해 시험에서 실제로 기다리지 않는다.
import { paintStateActions } from '../state-notice.mjs';
import { DISCOVER_MIN_MOMENTS } from '../first-tree-guide.mjs';
import { t } from '../i18n/index.mjs';

// #2608: 안내 글은 화면 언어를 따른다(사전이 없으면 지금의 한국어 문구).
const said = (key, fallback) => { const text = t(key); return text && text !== key ? text : fallback; };

export const NOTICE_HOLD_MS = 3000;
export const NOTICE_HIDE_MS = 6500;

// #549: 'synced' 상태 안내 문구 한 벌. 기록(순간)이 0개인 새 계정에 '내 기록을 불러왔어요.'는
// 어색하므로 첫 순간 안내로 바꾼다. momentCount는 모든 트리의 순간 수 합계다.
// #905: 자동 저장 성공('서버에 저장됐어요.')은 알리지 않는다 — previousDirty 는 이제 셸에서
// '알림을 거두는 조건'으로만 쓴다. 이 함수는 처음 기록을 읽었을 때의 안내만 만든다.
export function syncedNoticeText({ writable = false, momentCount = 0 } = {}) {
  if (!writable) return said('shell.greetingReadOnly', '기록을 읽었어요. 서버 편집 연결은 아직 준비되지 않았어요.');
  return momentCount > 0 ? said('shell.greetingLoaded', '내 기록을 불러왔어요.') : said('shell.greetingFirst', '반가워요. 첫 순간을 남겨 보세요.');
}

// 순간 최소 수 도달 감지(2026-11-30 #1813: 자동 공개가 아니다). 소개 줄(내 소식)을 남길 후보를 고른다.
// 줄은 공유되어 공개된 트리에만 띄운다(discover-runtime.mjs 의 공유 확인).
// 기준값은 한 벌(public/v41/first-tree-guide.mjs) — 이 파일은 호출부·시험 호환을 위해 다시 내보낸다.
export { DISCOVER_MIN_MOMENTS };
// 직전 기기 스냅샷(before: {트리 아이디: 순간 수})과 저장 뒤(after)를 비교해
// 최소 순간 수에 처음 도달한 트리만 돌려준다. before에 없던 트리는 이 기기에서 처음
// 관측한 것이므로 prev=0으로 본다(기기 첫 관측이 기준 이상이면 대상).
export function newlyReachedTrees(before, after, minCount = DISCOVER_MIN_MOMENTS) {
  const rows = [];
  for (const [treeId, count] of Object.entries(after || {})) {
    const prev = Number.isFinite(Number(before?.[treeId])) ? Number(before?.[treeId]) : 0;
    if (count >= minCount && prev < minCount) rows.push({ treeId, momentCount: count });
  }
  return rows;
}

// #666: beforeShow는 알림 줄을 실제로 띄우기 직전에 부른다 — 셸이 화면 아래에 붙은 것들(링크 줄·＋ 단추·
// 새 소식 카드)을 재서 그 위로 자리를 옮긴다. 재는 일은 셸이 하고, 이 파일은 언제 부를지만 정한다.
// afterShow는 띄운 뒤에도 다시 잰다 — 화면이 늦게 편성되면(기록 불러오기·화면 교대 애니메이션·글꼴)
// beforeShow 시점의 좌표가 낡아 알림이 화면 아래쪽 내용을 덮을 수 있다. 자리(--lt-toast-bottom)는
// 살아 있는 값이라 다시 재면 떠 있는 알림이 그 자리로 옮겨 앉는다.
export function createNotifier({ $, now = () => Date.now(), holdMs = NOTICE_HOLD_MS, hideMs = NOTICE_HIDE_MS, setTimer = setTimeout, clearTimer = clearTimeout, beforeShow = () => {}, afterShow = () => {}, onHide = () => {} } = {}) {
  let holdUntil = 0;
  let timer = null;
  const hide = () => { if (!$('toast')?.hidden) { $('toast').hidden = true; onHide(); } };
  // #1940: 되돌리기 안내는 읽는 글 위에 뜨지 않고 위쪽 띠(#undo-feedback, 저장 실패 띠와 같은 부품)에 자리를 잡는다.
  // 마우스나 초점이 안에 있는 동안은 시간을 멈춘다(공통 안내 시간 LTToastTimer). 띠 요소가 없는 환경(시험의 가짜 DOM)은 기존 토스트 길로 간다.
  let stripTimer = null;
  const hideStrip = () => { stripTimer?.cancel?.(); const bar = $('undo-feedback'); if (bar && !bar.hidden) bar.hidden = true; };
  function showStrip(text, action) {
    const bar = $('undo-feedback'), message = $('undo-message'), host = $('undo-actions');
    if (!bar || !message || !host || typeof host.replaceChildren !== 'function') return false;
    message.textContent = text;
    paintStateActions(host, [{ label: action.label, onClick: () => { hideStrip(); action.run(); } }]);
    bar.hidden = false;
    const api = globalThis.LTToastTimer;
    if (api?.createToastTimer) {
      stripTimer = stripTimer || api.createToastTimer({ now, setTimer, clearTimer });
      stripTimer.arm(bar, api.ACTION_TOAST_MS || 8000, hideStrip);
    }
    return true;
  }
  // hold=true는 사용자의 방금 행동에 대한 결과 안내다. holdMs가 지나기 전에는 다른 안내로 덮지 않는다.
  function notify(text, { hold = false, action = null, visitorIntro = false, firstMomentIntro = false } = {}) {
    const at = now();
    if (hold) holdUntil = at + holdMs;
    else if (at < holdUntil) return false;
    if (action?.placement === 'strip' && showStrip(text, action)) return true;
    // #368: 설정 창이 열려 있으면 창 안 상태 줄에, 아니면 토스트로 보여 준다.
    // #453 C2: 설정과 무관한 지난 안내가 창 안에 남지 않도록, 설정이 열려 있을 때만 그 줄에 쓴다.
    if ($('settings-feedback') && $('account-settings')?.open) $('settings-feedback').textContent = text;
    $('toast')?.toggleAttribute?.('data-visitor-intro', visitorIntro);
    // #1583: 둘러보기 화면에만 숨길 첫 순간 안내를 다른 알림과 구별한다.
    $('toast')?.toggleAttribute?.('data-lt-first-moment-intro', firstMomentIntro);
    paintToast($('toast'), text, action);
    if ($('account-settings')?.open) hide();
    else { beforeShow(); $('toast').hidden = false; afterShow(); setTimer(afterShow, 600); setTimer(afterShow, 1400); }
    clearTimer(timer);
    timer = setTimer(hide, hideMs);
    return true;
  }
  // #1443 3단계: 방문(공개 감상) 안내는 방문을 나가 내 화면으로 가면 바로 거둔다 — 저절로 사라질 때까지 내 화면 위에 남기지 않는다.
  // 다른 안내(저장·담기 결과 등)는 건드리지 않는다.
  function dismissVisitorIntro() {
    const toast = $('toast');
    if (!toast || toast.hidden || !toast.hasAttribute?.('data-visitor-intro')) return false;
    clearTimer(timer);
    toast.removeAttribute('data-visitor-intro');
    hide();
    return true;
  }
  // #1076: 같은 열쇠의 안내는 세션(셸 인스턴스)에서 한 번만. 화면 이동·다시 띄우기로 다시 오는
  // 'synced' 상태에 같은 안내가 반복되지 않게 셸이 이 경로를 쓴다.
  const onceShown = new Set();
  function notifyOnce(text, key, options) {
    if (onceShown.has(key)) return false;
    const shown = notify(text, options);
    if (shown) onceShown.add(key);
    return shown;
  }
  return { notify, notifyOnce, dismissVisitorIntro, holdUntil: () => holdUntil, onceShown: () => onceShown.size };
}

// 단추가 붙는 안내(자동 공개)는 문장과 단추를 한 줄로 그린다. 시험의 가짜 DOM처럼
// replaceChildren을 갖추지 않은 요소는 기존 글자 길(textContent)을 그대로 탄다.
function paintToast(toast, text, action) {
  if (!toast) return;
  if (!action || typeof toast.replaceChildren !== 'function' || typeof toast.append !== 'function') { toast.textContent = text; return; }
  const span = document.createElement('span');
  span.textContent = text;
  const btn = document.createElement(action.href ? 'a' : 'button');
  if (action.href) {
    btn.href = action.href;
    if (action.next != null) btn.dataset.ltLoginNext = action.next;
  } else btn.type = 'button';
  btn.className = 'toast-action' + (action.className ? ' ' + action.className : '');
  btn.textContent = action.label;
  btn.addEventListener('click', event => {
    if (action.href) event.preventDefault();
    action.run();
    if (btn.isConnected && toast.contains(btn)) { toast.replaceChildren(); toast.hidden = true; }
  });
  toast.replaceChildren(span, btn);
}
