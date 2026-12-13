// 첫 화면의 짧은 안내. #2624: 닫기 단추를 눌렀을 때만 기기에 기록한다 — 보여주기만으로는 적지 않아
// 새로 고침해도 다시 보이고, 예전 기록 이름으로 이미 숨은 사람에게도 새 이름으로 한 번 다시 보인다.
import { t } from '../public/v41/i18n/index.mjs';
export const HOME_FIRST_GUIDE_KEY = 'lt41.homeFirstGuide.261213';

let shownWithoutStorage = false;

export function mountHomeFirstGuide({ shadowRoot, storage } = {}) {
  const center = shadowRoot?.querySelector('.center');
  if (!center || center.querySelector('#lt-first-home-guide')) return null;

  let store = storage;
  try { if (!store) store = window.localStorage; } catch { store = null; }
  try { if (store?.getItem(HOME_FIRST_GUIDE_KEY) === '1') return null; } catch {}
  if (!store && shownWithoutStorage) return null;
  shownWithoutStorage = true;

  const style = document.createElement('style');
  style.textContent = `
    /* #2174: 첫 방문 안내는 중심 무리 아래에 겹쳐 뜨고 자리를 차지하지 않는다.
       흐름 안에 두면 중심 무리가 커져 카드 안전 구역(#535·#942)이 넓어지고, 닫은 뒤에도 자리가 남는다. */
    .lt-first-home-guide{box-sizing:border-box;display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:8px;
      position:absolute;top:calc(100% + 15px);left:50%;transform:translateX(-50%);
      width:min(710px,calc(100vw - 28px));min-height:60px;margin:0;padding:8px 12px;
      border:1px solid #856678;border-radius:13px;background:#18121d;color:#f5f1e9;
      box-shadow:0 7px 20px #0007;font:500 13px/1.55 var(--ui,system-ui,sans-serif);
      pointer-events:auto;text-align:center}
    .lt-first-home-guide .lt-first-guide-copy{flex:1 1 280px;min-width:0;color:inherit;letter-spacing:0;word-break:keep-all}
    .lt-first-home-guide .lt-first-guide-buttons{display:flex;flex:0 0 auto;align-items:center;gap:6px}
    .lt-first-home-guide button{box-sizing:border-box;min-width:44px;min-height:44px;padding:7px 11px;border:1px solid #c69da5;
      border-radius:999px;background:#302433;color:#f5f1e9;cursor:pointer;font:600 13px/1.35 var(--ui,system-ui,sans-serif)}
    .lt-first-home-guide button:hover,.lt-first-home-guide button:focus-visible{border-color:#fff0d6;background:#483747}
    .lt-first-home-guide button:focus-visible{outline:3px solid #e4ad5d;outline-offset:2px}
    .lt-first-home-guide .lt-first-guide-dismiss{padding-inline:16px}
    .lt-first-home-guide.is-dismissed{visibility:hidden;pointer-events:none}
    :host([data-lt-theme=garden]) .lt-first-home-guide{background:#fff8ee;color:#3b2832;border-color:#986476;box-shadow:0 7px 18px #49322f24}
    :host([data-lt-theme=garden]) .lt-first-home-guide button{background:#fff7f0;color:#3b2832;border-color:#986476}
    :host([data-lt-theme=garden]) .lt-first-home-guide button:hover,:host([data-lt-theme=garden]) .lt-first-home-guide button:focus-visible{background:#f4e6e5}
    @media(max-width:650px){.lt-first-home-guide{width:calc(100vw - 32px);gap:5px;min-height:116px;padding:9px 8px}
      .lt-first-home-guide .lt-first-guide-copy{flex:1 1 100%;font-size:13px;line-height:1.55;display:flex;align-items:center;justify-content:center;min-height:calc(13px * 1.55 * 2)}
      .lt-first-home-guide .lt-first-guide-buttons{justify-content:center;width:100%}
      .lt-first-home-guide button{font-size:13px;padding-inline:10px}}
  `;
  shadowRoot.append(style);

  const guide = document.createElement('section');
  guide.id = 'lt-first-home-guide';
  guide.className = 'lt-first-home-guide';
  guide.setAttribute('aria-label', t('home.firstGuideAria'));
  const copy = document.createElement('span');
  copy.className = 'lt-first-guide-copy';
  copy.textContent = t('home.firstGuideCopy');
  const buttons = document.createElement('div');
  buttons.className = 'lt-first-guide-buttons';
  const createButton = (label, action, className = '', { dismiss = false } = {}) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    if (className) button.className = className;
    button.addEventListener('click', () => {
      guide.classList.add('is-dismissed');
      // #2624: 기록은 닫기 단추를 눌렀을 때만 남긴다.
      if (dismiss) { try { store?.setItem(HOME_FIRST_GUIDE_KEY, '1'); } catch {} }
      action?.();
    });
    return button;
  };
  // #2174: 바로 위에 같은 두 단추가 크게 있어, 안내에는 문장과 '닫기'만 둔다.
  buttons.append(createButton(t('home.firstGuideClose'), null, 'lt-first-guide-dismiss', { dismiss: true }));
  guide.append(copy, buttons);
  center.append(guide);
  return guide;
}
