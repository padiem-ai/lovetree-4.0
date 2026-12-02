// 상태 화면 한 부품 (#1940) — 빔·불러오는 중·불러오기 실패·저장 실패·되돌리기를
// 같은 글·단추·자리로 보인다. 기준 모양은 저장 실패 띠(#save-feedback): 무엇이 안 됐는지 한 줄 + 누름 영역 44px 이상의 알약 단추.
// 화면마다 문구와 단추를 따로 만들지 않고 이 파일의 낱말과 만들기 함수를 쓴다. 모양은 state-notice.css 한 벌이다.
// 계정·저장 상태는 모른다 — 부른 쪽이 어떤 상태인지 판정해서 알맞은 만들기를 고른다.

export const STATE_TEXT = Object.freeze({
  retry: '다시 시도',
  retrying: '불러오는 중…',
  close: '닫기',
  undo: '되돌리기',
  loading: '불러오는 중',
  slow: '느리게 불러오고 있어요',
  // 불러오기 실패의 둘째 줄. 서버에 닿았는지 못 닿았는지는 알 수 없으니 원인을 단정하지 않는다.
  failedDetail: '서버에서 받지 못했어요. 잠시 뒤에 다시 시도해 주세요.'
});

function hasBatchim(word) {
  const code = String(word ?? '').trim().slice(-1).charCodeAt(0) - 0xAC00;
  return code >= 0 && code <= 11171 && code % 28 !== 0;
}
/** '내 책' → '내 책을', '내 서재' → '내 서재를' */
export function eulReul(noun) {
  const word = String(noun ?? '').trim();
  return word + (hasBatchim(word) ? '을' : '를');
}

/** 불러오기 실패 — 무엇을 못 불러왔는지 이름을 넣는다. 로그인하라고 하지 않는다. */
export function failedText(noun) {
  return { title: eulReul(noun) + ' 불러오지 못했어요', detail: STATE_TEXT.failedDetail };
}

/** 빔 — 아직 아무것도 없을 때. 무엇이 비었는지와 앞으로 어떻게 되는지를 한 줄로 */
export function emptyText(noun, hint) {
  const word = String(noun ?? '').trim();
  return { title: word + (hasBatchim(word) ? '이' : '가') + ' 아직 없어요', detail: hint || '' };
}

function el(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * 단추 줄을 채운다. actions: [{label, onClick, primary, disabled, id}]
 * 띠와 카드가 같은 단추를 쓴다(누름 영역 44px 이상은 CSS 한 벌).
 */
export function paintStateActions(host, actions = [], doc = host?.ownerDocument || globalThis.document) {
  host.replaceChildren();
  for (const action of actions) {
    if (!action) continue;
    const button = el(doc, 'button', action.primary ? 'primary' : '', action.label);
    button.type = 'button';
    if (action.id) button.id = action.id;
    if (action.disabled) button.disabled = true;
    if (typeof action.onClick === 'function') button.addEventListener('click', action.onClick);
    host.append(button);
  }
  return host;
}

/**
 * 카드(가운데에 놓이는 상태 화면). kind: empty | loading | failed.
 * 실패 카드는 무엇이 안 됐는지(title)와 '다시 시도'(actions)를 함께 보인다.
 */
export function buildStateNotice({ kind = 'failed', title = '', detail = '', actions = [], doc = globalThis.document } = {}) {
  const root = el(doc, 'div', 'lt-state');
  root.dataset.kind = kind;
  root.setAttribute('role', 'status');
  root.append(el(doc, 'p', 'lt-state-title', title));
  if (detail) root.append(el(doc, 'p', 'lt-state-detail', detail));
  if (actions.length) root.append(paintStateActions(el(doc, 'div', 'lt-state-actions'), actions, doc));
  return root;
}

/** 이미 있는 자리에 카드를 그린다(이전 카드는 지운다). */
export function paintStateNotice(host, spec) {
  const doc = host?.ownerDocument || globalThis.document;
  host.replaceChildren(buildStateNotice({ ...spec, doc }));
  return host;
}
