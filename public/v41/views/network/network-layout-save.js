// #2622: 지도 배치 저장 — 도우미가 옮긴 자리를 트리 작업 공간 문서에 담고(보드 '내 배치'와 같은 길),
// 저장된 배치를 지워 자동 배치로 되돌리는 단추를 맡는다. 저장 확인은 셸이 다시 한다(이 화면은 자리만 보낸다).
// 단추는 내 트리(서버 기록·편집 가능)에 저장된 자리가 있을 때만 보인다 — 방문·공유·예시 화면에는 보이지 않는다.
function createLT56LayoutSave({ $, layout, canEdit, toast }) {
  const tx = (key, fallback) => {
    const text = globalThis.LT41_I18N?.t?.(key);
    return text && text !== key ? text : fallback;
  };
  const demo = () => globalThis.LTDEMO;
  const btn = $('mapLayoutReset');
  const pending = new Map();
  let seq = 0;

  // 셸에 자리를 보내고 답(ok·문서에 남은 자리)을 기다린다. 셸이 답하지 않으면(다른 화면·전환 중) 실패로 닫는다.
  function send(payload) {
    const MSG = globalThis.LT41_MSG;
    if (!MSG?.mapLayout || !demo()?.treeId) return Promise.resolve({ ok: false, layout: null, error: '' });
    const requestId = ++seq;
    const message = { type: MSG.mapLayout, requestId, treeId: demo().treeId, layout: payload };
    return new Promise(resolve => {
      const timer = setTimeout(() => { pending.delete(requestId); resolve({ ok: false, layout: null, error: '' }); }, 5000);
      pending.set(requestId, result => { clearTimeout(timer); resolve(result); });
      try {
        if (globalThis.LT41_postViewMessage) {
          if (!globalThis.LT41_postViewMessage(message)) throw new Error('not sent');
        } else globalThis.parent.postMessage(message, location.origin);
      } catch {
        clearTimeout(timer);
        pending.delete(requestId);
        resolve({ ok: false, layout: null, error: '' });
      }
    });
  }

  addEventListener('message', event => {
    if (!globalThis.LT41_isShellMessage?.(event)) return;
    const data = event.data;
    if (data?.type !== globalThis.LT41_MSG?.mapLayoutSaved) return;
    const settle = pending.get(data.requestId);
    if (!settle) return;
    pending.delete(data.requestId);
    settle({ ok: data.ok === true, layout: data.layout ?? null, error: typeof data.error === 'string' ? data.error : '' });
  });

  function refresh() {
    if (!btn) return;
    btn.hidden = !(canEdit() && !!demo()?.mapLayout);
  }

  // next를 주지 않으면 지금 화면의 자리를 저장하고, null이면 자동 배치로 되돌리는 저장을 보낸다.
  async function saveLayout(next) {
    const payload = next === undefined ? layout.layoutSnapshot() : next;
    const result = await send(payload);
    if (result.ok) {
      // 셸이 확인해 저장한 자리로 화면을 맞춘다(보내기 전에 화면에 얹어 둔 자리는 저장 결과로 대신한다).
      demo().mapLayout = result.layout || null;
      if (result.layout) layout.applySavedLayout();
      else layout.resetLayout();
    }
    refresh();
    return result;
  }

  btn?.addEventListener('click', async () => {
    if (btn.disabled || !demo()?.mapLayout) return;
    btn.disabled = true;
    const result = await saveLayout(null);
    btn.disabled = false;
    toast?.(result.ok ? tx('map.layout.resetDone', '자동 배치로 되돌렸어요.') : tx('map.layout.resetFailed', '자동 배치로 되돌리지 못했어요.'));
    refresh();
  });

  refresh();
  globalThis.LT41_I18N?.onLangChange?.(refresh);
  return { saveLayout, refresh };
}
