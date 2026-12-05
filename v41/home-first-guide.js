// 첫 화면에서 한 번만 보이는 짧은 안내. 로그인 여부와 무관하게 기기에 기록한다.
export const HOME_FIRST_GUIDE_KEY = 'lt41.homeFirstGuide.261205';

let shownWithoutStorage = false;

export function mountHomeFirstGuide({ shadowRoot, actions, storage } = {}) {
  const center = shadowRoot?.querySelector('.center');
  if (!center || center.querySelector('#lt-first-home-guide')) return null;

  let store = storage;
  try { if (!store) store = window.localStorage; } catch { store = null; }
  try { if (store?.getItem(HOME_FIRST_GUIDE_KEY) === '1') return null; } catch {}
  if (!store && shownWithoutStorage) return null;
  shownWithoutStorage = true;

  const style = document.createElement('style');
  style.textContent = `
    /* #2174: 첫 방문 안내는 어느 것도 밀지 않는다. 첫 화면의 단추·숫자 자리는 기준값이라(#1782)
       안내는 흐름에서 빼고 무대 아래쪽에 띄운다. */
    .lt-first-home-guide{position:absolute;left:50%;top:0;transform:translateX(-50%);z-index:9;
      box-sizing:border-box;display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:8px;
      width:min(640px,calc(100vw - 28px));min-height:60px;padding:8px 12px;
      border:1px solid #856678;border-radius:13px;background:#18121d;color:#f5f1e9;
      box-shadow:0 7px 20px #0007;font:500 13px/1.55 var(--ui,system-ui,sans-serif);
      pointer-events:none;text-align:center}
    .lt-first-home-guide .lt-first-guide-buttons{pointer-events:auto}
    .lt-first-home-guide .lt-first-guide-copy{flex:1 1 280px;min-width:0;color:inherit;letter-spacing:0}
    .lt-first-home-guide .lt-first-guide-buttons{display:flex;flex:0 0 auto;align-items:center;gap:6px}
    .lt-first-home-guide button{box-sizing:border-box;min-width:44px;min-height:44px;padding:7px 11px;border:1px solid #c69da5;
      border-radius:999px;background:#302433;color:#f5f1e9;cursor:pointer;font:600 13px/1.35 var(--ui,system-ui,sans-serif)}
    .lt-first-home-guide button:hover,.lt-first-home-guide button:focus-visible{border-color:#fff0d6;background:#483747}
    .lt-first-home-guide button:focus-visible{outline:3px solid #e4ad5d;outline-offset:2px}
    .lt-first-home-guide .lt-first-guide-dismiss{padding-inline:9px}
    .lt-first-home-guide.is-dismissed{visibility:hidden;pointer-events:none}
    :host([data-lt-theme=garden]) .lt-first-home-guide{background:#fff8ee;color:#3b2832;border-color:#986476;box-shadow:0 7px 18px #49322f24}
    :host([data-lt-theme=garden]) .lt-first-home-guide button{background:#fff7f0;color:#3b2832;border-color:#986476}
    :host([data-lt-theme=garden]) .lt-first-home-guide button:hover,:host([data-lt-theme=garden]) .lt-first-home-guide button:focus-visible{background:#f4e6e5}
    @media(max-width:650px){.lt-first-home-guide{width:calc(100vw - 32px);gap:5px;padding:8px}
      .lt-first-home-guide .lt-first-guide-copy{flex:1 1 100%;font-size:13px;line-height:1.55}
      .lt-first-home-guide .lt-first-guide-buttons{justify-content:center;width:100%}
      .lt-first-home-guide button{font-size:13px;padding-inline:10px}}
  `;
  shadowRoot.append(style);

  const guide = document.createElement('section');
  guide.id = 'lt-first-home-guide';
  guide.className = 'lt-first-home-guide';
  guide.setAttribute('aria-label', '처음 방문 안내');
  const copy = document.createElement('span');
  copy.className = 'lt-first-guide-copy';
  copy.textContent = '좋아하는 무대를 담고 → 트리로 묶어 → 책·지도로 다시 보세요';
  const buttons = document.createElement('div');
  buttons.className = 'lt-first-guide-buttons';
  const createButton = (label, action, className = '') => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    if (className) button.className = className;
    button.addEventListener('click', () => {
      guide.classList.add('is-dismissed');
      action?.();
    });
    return button;
  };
  buttons.append(
    createButton('+ 순간 추가', () => actions?.requestMoment?.('new')),
    createButton('둘러보기', () => actions?.community?.('trees')),
    createButton('닫기', null, 'lt-first-guide-dismiss')
  );
  guide.append(copy, buttons);
  shadowRoot.append(guide);
  // 안내는 중심 무리 바로 아래 빈 자리에 둔다. 흐름에서 빠져 있어 단추·숫자 자리는 그대로다(#1782).
  // 아래에 자리가 없으면(짧은 화면) 중심 무리 위로 올리고, 화면 아래쪽 메뉴가 덮는 높이 100px은 비운다.
  const place = () => {
    guide.style.top = '0px';
    const base = guide.getBoundingClientRect().top;
    const height = guide.getBoundingClientRect().height;
    const c = center.getBoundingClientRect();
    const target = Math.max(8, Math.min(c.bottom + 12, innerHeight - 100 - height));
    guide.style.top = Math.round(target - base) + 'px';
  };
  place();
  requestAnimationFrame(() => { place(); requestAnimationFrame(place); });
  try { document.fonts?.ready.then(() => place()); } catch {}
  addEventListener('resize', place);
  try { store?.setItem(HOME_FIRST_GUIDE_KEY, '1'); } catch {}
  return guide;
}
