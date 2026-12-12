// #2567: 화면 어디에나 한 줄로 붙이는 AI 도우미 입구 단추 — 누르면 그 화면 내용을 담아 도우미 판을 연다.
// 판 열기와 손님(로그인 안내)은 shell/assist-runtime.mjs의 공용 몫이라 이 부품은 여는 이벤트만 보낸다.
// 쓰는 법: attachAssistEntry(자리 요소, { screen: 'settings', makeContent: () => ({ type: 'help', id: 'settings', title: ..., text: ... }) });
import { t } from './i18n/index.mjs';

/**
 * @param {Element} container 단추를 붙일 자리
 * @param {object} options
 * @param {string} [options.screen] 화면 이름 — initialContent.id가 없을 때 쓴다
 * @param {() => object} [options.makeContent] 누를 때 만들 {type,id,title,text}
 * @param {() => void} [options.beforeOpen] 열기 전에 할 일(예: 위에 덮인 창 닫기)
 * @returns {HTMLButtonElement} 만든 단추
 */
export function attachAssistEntry(container, { screen = '', makeContent, beforeOpen } = {}) {
  const doc = container.ownerDocument || globalThis.document;
  const button = doc.createElement('button');
  button.type = 'button';
  button.className = 'lt-assist-entry';
  const mark = doc.createElement('span');
  mark.setAttribute('aria-hidden', 'true');
  mark.textContent = '✦';
  const label = doc.createElement('span');
  label.textContent = t('assist.entry.ask');
  button.append(mark, label);
  button.addEventListener('click', () => {
    const content = (typeof makeContent === 'function' ? makeContent() : null) || {};
    if (typeof beforeOpen === 'function') beforeOpen();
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
        },
      },
    }));
  });
  container.append(button);
  return button;
}
