// 상태 화면 한 부품 (#1940) — 빔·불러오는 중·불러오기 실패·저장 실패·되돌리기를
// 같은 글·단추·자리로 보인다. 기준 모양은 저장 실패 띠(#save-feedback): 무엇이 안 됐는지 한 줄 + 누름 영역 44px 이상의 알약 단추.
// 화면마다 문구와 단추를 따로 만들지 않고 이 파일의 낱말과 만들기 함수를 쓴다. 모양은 state-notice.css 한 벌이다.
// 계정·저장 상태는 모른다 — 부른 쪽이 어떤 상태인지 판정해서 알맞은 만들기를 고른다.

import { t, getLang } from './i18n/index.mjs';

const stateWord = (key, fallback) => { const text = t(key); return text && text !== key ? text : fallback; };
// 문구는 읽을 때마다 언어를 따른다. 불러오기 실패의 둘째 줄은 서버에 닿았는지를 단정하지 않는다.
export const STATE_TEXT = Object.freeze(Object.defineProperties({}, {
  retry: { enumerable: true, get: () => stateWord('state.retry', '다시 시도') },
  retrying: { enumerable: true, get: () => stateWord('state.retrying', '불러오는 중…') },
  close: { enumerable: true, get: () => stateWord('state.close', '닫기') },
  undo: { enumerable: true, get: () => stateWord('state.undo', '되돌리기') },
  loading: { enumerable: true, get: () => stateWord('state.loading', '불러오는 중') },
  slow: { enumerable: true, get: () => stateWord('state.slow', '느리게 불러오고 있어요') },
  failedDetail: { enumerable: true, get: () => stateWord('state.failedDetail', '서버에서 받지 못했어요. 잠시 뒤에 다시 시도해 주세요.') }
}));

function hasBatchim(word) {
  const code = String(word ?? '').trim().slice(-1).charCodeAt(0) - 0xAC00;
  return code >= 0 && code <= 11171 && code % 28 !== 0;
}
/** '내 책' → '내 책을', '내 서재' → '내 서재를' */
export function eulReul(noun) {
  const word = String(noun ?? '').trim();
  return word + (hasBatchim(word) ? '을' : '를');
}

// 부른 쪽이 한국어 명사로 넘긴 이름을 영어에서는 옮긴다. 모르는 명사는 그대로 둔다.
const NOUN_EN = { '공지': 'Notices', '내 소식': 'My news', '목록': 'the list' };
const OWNED_EN = { '서재': 'library', '트리': 'tree', '책': 'book', '보드': 'board', '지도': 'map', '기록': 'records' };
function displayNoun(noun) {
  const word = String(noun ?? '').trim();
  if (getLang() === 'ko') return word;
  if (NOUN_EN[word]) return NOUN_EN[word];
  if (word.startsWith('내 ') && OWNED_EN[word.slice(2)]) return 'your ' + OWNED_EN[word.slice(2)];
  return word;
}

/** 불러오기 실패 — 무엇을 못 불러왔는지 이름을 넣는다. 로그인하라고 하지 않는다. */
export function failedText(noun) {
  const word = String(noun ?? '').trim();
  return { title: t(hasBatchim(word) ? 'state.failedObject' : 'state.failedPlain', { noun: displayNoun(word) }), detail: STATE_TEXT.failedDetail };
}

/** 빔 — 아직 아무것도 없을 때. 무엇이 비었는지와 앞으로 어떻게 되는지를 한 줄로 */
export function emptyText(noun, hint) {
  const word = String(noun ?? '').trim();
  return { title: t(hasBatchim(word) ? 'state.emptyObject' : 'state.emptyPlain', { noun: displayNoun(word) }), detail: hint || '' };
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
