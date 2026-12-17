// #2567: 화면 어디에나 한 줄로 붙이는 AI 도우미 입구 단추 — 누르면 그 화면 내용을 담아 도우미 판을 연다.
// 판 열기와 손님(로그인 안내)은 shell/assist-runtime.mjs의 공용 몫이라 이 부품은 여는 이벤트만 보낸다.
// 쓰는 법: attachAssistEntry(자리 요소, { screen: 'settings', makeContent: () => ({ type: 'help', id: 'settings', title: ..., text: ... }) });
import { t } from './i18n/index.mjs';

/**
 * @param {Element} container 단추를 붙일 자리
 * @param {object} options
 * @param {string} [options.screen] 화면 이름 — initialContent.id가 없을 때 쓴다
 * @param {() => object} [options.makeContent] 누를 때 만들 {type,id,title,text}
 * @param {() => object} [options.readState] 질문을 보낼 때 읽을 그 창의 상태값(화면 문맥용)
 * @returns {HTMLButtonElement} 만든 단추
 */
// #2794: 창 안 화면(순간 추가·번역)의 문맥은 보이는 DOM이 아니라 그 창의 상태값이다. 입구를 붙인 화면이 상태 읽기를 알려 준다.
const screenStates = new Map();
/** 지금 열린 그 화면의 상태값(없으면 null). 질문을 보내는 순간에 읽는다. */
export function screenState(screen) {
  const read = screenStates.get(screen);
  if (typeof read !== 'function') return null;
  try { return read() || null; } catch { return null; }
}

export function attachAssistEntry(container, { screen = '', makeContent, readState } = {}) {
  const doc = container.ownerDocument || globalThis.document;
  if (screen && typeof readState === 'function') screenStates.set(screen, readState);
  // 이미 그려진 입구 단추(보드처럼 첫 그림 전에 미리 넣는 줄)가 있으면 이어받아 배선만 한다.
  let button = container.querySelector('.lt-assist-entry');
  if (!button) {
    button = doc.createElement('button');
    button.type = 'button';
    button.className = 'lt-assist-entry';
    container.append(button);
  }
  if (!button.querySelector('.lt-assist-entry-label')) {
    const mark = doc.createElement('span');
    mark.setAttribute('aria-hidden', 'true');
    mark.textContent = '✦';
    const label = doc.createElement('span');
    label.className = 'lt-assist-entry-label';
    button.replaceChildren(mark, label);
  }
  button.querySelector('.lt-assist-entry-label').textContent = t('assist.entry.ask');
  button.setAttribute('aria-label', t('assist.entry.ask'));
  if (button.dataset.ltAssistWired === '1') return button;
  button.dataset.ltAssistWired = '1';
  button.addEventListener('click', () => {
    const content = (typeof makeContent === 'function' ? makeContent() : null) || {};
    const view = doc.defaultView || globalThis;
    // 프레임(트리·보드·책) 안의 입구는 판이 사는 셸 창으로 바로 보낸다.
    const target = view.parent && view.parent !== view ? view.parent : view;
    target.dispatchEvent(new CustomEvent('lt41-assist-open', {
      detail: {
        from: button,
        initialContent: {
          type: typeof content.type === 'string' ? content.type : '',
          id: typeof content.id === 'string' && content.id ? content.id : screen,
          title: typeof content.title === 'string' ? content.title : '',
          text: typeof content.text === 'string' ? content.text : '',
          // #2502: 순간 화면에서 열면 그 순간의 id만 함께 보낸다(서버가 본인 문서에서 문맥을 만든다).
          ...(screen === 'settings' ? { section: content.section } : {}),
          ...(typeof content.momentId === 'string' && content.momentId ? { momentId: content.momentId } : {}),
        },
      },
    }));
  });
  return button;
}
