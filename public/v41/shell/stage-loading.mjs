// #1026 — 내용이 늦을 때 무대에 '불러오는 중'을 먼저 띄우고, 내용이 오면 한 번에 바꾼다.
// 빠른 조건(0.8초 안 도착)에서는 표시 자체가 뜨지 않는다. 자리 밀림(CLS)이 없도록 덮개는 Absolutely positioned.
import { failedText, paintStateNotice, STATE_TEXT } from '../state-notice.mjs';

export function createStageLoading(deps) {
  const $ = deps.$;
  const el = $('stage-loading');
  const text = $('stage-loading-text');
  const retry = $('stage-loading-retry');
  const failedBox = $('stage-loading-failed');
  const frame = el?.querySelector?.('.stage-loading-frame');
  let delayTimer = 0, slowTimer = 0, pollTimer = 0;
  let active = false, kind = '', generation = 0;

  function clearTimers() {
    clearTimeout(delayTimer); clearTimeout(slowTimer); clearInterval(pollTimer);
    delayTimer = slowTimer = pollTimer = 0;
  }
  function contentReady() {
    if (kind === 'home') {
      try {
        const frame = $('view');
        const orbit = frame?.contentDocument?.querySelector('#orbit');
        // #1487: 트리 0개 첫 화면은 카드 없이 가운데 첫 순간 안내만 그린다 — 그 안내가 그려지면 준비된 것이다.
        return !!(orbit?.shadowRoot?.querySelector('.card, .center[data-lt-empty-owned]'));
      } catch { return false; }
    }
    if (kind === 'explore') {
      const panel = document.querySelector('#community-panel[open]');
      if (!panel) return false;
      // 빈 목록의 안내 카드도 그려진 상태다 — 카드가 없어도 겹침이 풀려야 한다(#2494).
      if (panel.querySelector('#community-list .community-card, #community-list .community-empty')) return true;
      const title = panel.querySelector('.moments-title');
      return !!title && !!(title.textContent || '').trim();
    }
    return false;
  }
  // 실패 안내가 떠 있는 동안은 준비 완료로 걷지 않는다 — 빠른 오류 응답에서 안내가 사라지지 않게(#2494).
  const failureShowing = () => !!(failedBox && !failedBox.hidden);
  function show({ immediate = false } = {}) {
    if (!active || !el) return;
    if (failureShowing()) return;
    if (contentReady()) { ready(); return; }
    el.hidden = false;
    if (immediate || deps.isMotionOff?.()) el.classList.add('is-still');
    if (immediate) { el.classList.add('is-on'); return; }
    const owner = generation;
    // #1026 흔들림: 내용이 준비된 뒤에 안내가 켜지지 않게, 켜는 프레임에서 준비를 다시 본다.
    // 확인(43줄)과 이 프레임 사이에 내용이 도착하면 안내가 내용보다 늦게 보였다.
    requestAnimationFrame(() => {
      if (!active || owner !== generation) return;
      if (failureShowing()) return;
      if (contentReady()) { ready(); return; }
      el.classList.add('is-on');
    });
  }
  function showSlow() {
    if (!active || !text || !retry) return;
    if (failureShowing()) return;
    if (contentReady()) { ready(); return; }
    text.hidden = true;
    retry.hidden = false;
  }
  function ready() {
    if (!active) return;
    clearTimers();
    active = false;
    kind = '';
    const owner = generation;
    if (!el) return;
    el.classList.remove('is-on');
    const done = () => {
      if (owner !== generation || failureShowing()) return;
      resetFailure();
      el.hidden = true;
      if (text) text.hidden = false;
      if (retry) retry.hidden = true;
      el.classList.remove('is-still');
    };
    if (deps.isMotionOff?.()) done();
    else setTimeout(done, 200);
  }
  // 실패 안내를 걷고 불러오는 중 모양으로 되돌린다(ready·cancel·start가 부른다).
  function resetFailure() {
    if (failedBox) { failedBox.hidden = true; failedBox.replaceChildren(); }
    if (frame) frame.hidden = false;
  }
  // #1940 4번: 못 불러왔을 때. '불러오는 중'으로 두지 않고 무엇이 안 됐는지와 '다시 시도'를 보인다.
  // onRetry는 부른 화면이 준 다시 받기 길이다. 누르면 불러오는 중으로 돌아가 그 길을 다시 부른다.
  function fail(next, { noun = '목록', onRetry = null } = {}) {
    if (!el || !failedBox) return;
    generation++;
    clearTimers();
    kind = next;
    active = true;
    const message = failedText(noun);
    paintStateNotice(failedBox, { kind: 'failed', title: message.title, detail: message.detail, actions: [{
      label: STATE_TEXT.retry, primary: true,
      onClick: () => { cancel(); start(next); try { onRetry?.(); } catch { /* 다시 받기 실패는 그 화면이 다시 알린다 */ } }
    }] });
    failedBox.hidden = false;
    if (frame) frame.hidden = true;
    if (text) text.hidden = true;
    if (retry) retry.hidden = true;
    el.hidden = false;
    if (deps.isMotionOff?.()) el.classList.add('is-still');
    el.classList.add('is-on');
  }
  function cancel() {
    generation++;
    clearTimers();
    active = false;
    kind = '';
    resetFailure();
    if (!el || el.hidden) return;
    el.classList.remove('is-on', 'is-still');
    el.hidden = true;
    if (text) text.hidden = false;
    if (retry) retry.hidden = true;
  }
  function start(next, { onTimeout, immediate = false } = {}) {
    // 접기 메뉴에서 목록 연결을 기다린 시간도 같은 둘러보기 요청에 포함한다.
    if (active && kind === 'explore' && next === kind) return;
    cancel();
    if (!el) return;
    kind = next;
    active = true;
    if (contentReady()) { ready(); return; }
    if (immediate) show({ immediate });
    else delayTimer = setTimeout(show, 800);
    slowTimer = setTimeout(() => {
      if (active && !failureShowing() && !contentReady() && typeof onTimeout === 'function') onTimeout();
      else showSlow();
    }, 10000);
    pollTimer = setInterval(() => { if (!failureShowing() && contentReady()) ready(); }, 120);
  }
  if (retry) retry.onclick = () => { try { location.reload(); } catch {} };
  return { start, ready, cancel, fail, isActive: next => active && kind === next };
}
