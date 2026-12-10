// #2372: 처음 온 팬 안내 — 첫 화면 가운데 아래 '첫 트리 만들기' 안내 카드 한 장.
// 로그인한 회원 가운데 트리가 없거나 순간 합이 0~1개인 사람에게만 보인다(판정은
// public/v41/first-tree-guide.mjs 한 벌 — 셸이 같은 규칙으로 현재 상태를 보낸다).
// 모양은 기존 첫 화면 카드 스타일(첫 방문 안내 .lt-first-home-guide)을 그대로 쓴다.
// 영상 위에는 올리지 않는다: 중심 무리 아래 흐름에 붙어 자리를 차지하고, 흐린 배경은 쓰지 않는다.
import {
  FIRST_TREE_GUIDE_TARGET, firstTreeGuideState, progressText,
  readSnoozedUntil, snoozeFirstTreeGuide, clearFirstTreeGuideSnooze,
  readFirstTreeGuideAnswered, markFirstTreeGuideAnswered,
} from '../public/v41/first-tree-guide.mjs';
import { INSTALL_HINT_TEXT, isAndroidChrome } from '../public/v41/quick-add.mjs';
import { t } from '../public/v41/i18n/index.mjs';

export const FIRST_TREE_GUIDE_ID = 'lt-first-tree-guide';

const STYLE = `
  /* 중심 무리(.center)는 궤도 끌기를 위해 pointer-events:none 이다 — 카드 안 단추만 눌리게 한다
     (.center .actions button과 같은 규칙). 카드는 흐름 안에 그대로 두어 영상 위에 올리지 않는다. */
  .lt-first-tree-guide{box-sizing:border-box;width:min(500px,calc(100% - 32px));margin:16px auto 0;pointer-events:auto;
    padding:14px 16px 10px;border:1px solid #856678;border-radius:13px;background:#18121d;color:#f5f1e9;
    box-shadow:0 7px 20px #0007;font:500 13px/1.55 var(--ui,system-ui,sans-serif);text-align:left}
  .lt-first-tree-guide .lt-first-tree-title{font:600 13px/1.4 var(--ui,system-ui,sans-serif)}
  .lt-first-tree-guide .lt-first-tree-progress{margin-left:8px;color:#e8b8c9;font-weight:600}
  .lt-first-tree-guide .lt-first-tree-rows{display:grid;gap:2px;margin-top:6px}
  .lt-first-tree-guide .lt-first-tree-row{display:flex;align-items:center;gap:8px;min-height:44px;
    padding:6px 8px;border:0;border-radius:8px;background:transparent;color:inherit;cursor:pointer;
    font:500 13px/1.45 var(--ui,system-ui,sans-serif);text-align:left;width:100%}
  .lt-first-tree-guide .lt-first-tree-row:hover,.lt-first-tree-guide .lt-first-tree-row:focus-visible{background:#302433}
  .lt-first-tree-guide .lt-first-tree-row:focus-visible{outline:3px solid #e4ad5d;outline-offset:2px}
  .lt-first-tree-guide .lt-first-tree-row .lt-first-tree-note{color:#d6ccd9}
  .lt-first-tree-guide .lt-first-tree-discover{margin-top:8px;color:#d6ccd9}
  .lt-first-tree-guide .lt-first-tree-later{display:flex;justify-content:flex-end;margin-top:4px}
  .lt-first-tree-guide .lt-first-tree-later button{min-width:44px;min-height:44px;padding:7px 11px;
    border:1px solid #c69da5;border-radius:999px;background:#302433;color:#f5f1e9;cursor:pointer;
    font:600 13px/1.35 var(--ui,system-ui,sans-serif)}
  .lt-first-tree-guide .lt-first-tree-later button:hover,.lt-first-tree-guide .lt-first-tree-later button:focus-visible{
    border-color:#fff0d6;background:#483747}
  .lt-first-tree-guide .lt-first-tree-later button:focus-visible{outline:3px solid #e4ad5d;outline-offset:2px}
  .lt-first-tree-guide .lt-first-tree-ready{font:600 14px/1.55 var(--ui,system-ui,sans-serif);margin:0}
  /* 공개 질문·답 뒤 안내 줄은 카드 안 가운데에 세로로 맞춘다(빈 위 공간 없이). */
  .lt-first-tree-guide.lt-first-tree-centered{display:flex;flex-direction:column;justify-content:center}
  .lt-first-tree-publish{display:flex;align-items:center;gap:8px;margin-top:8px;flex-wrap:wrap}
  /* 첫 화면의 .center p(src/views/orbit-source.css·orbit.js — 위 여백 17px·큰 글자·줄 높이 1.8)가 이 줄을 덮어
     글자가 단추보다 아래로 처졌다. 카드 범위로 구체성을 올려 단추와 한 줄 세로 가운데에 둔다. */
  .lt-first-tree-guide .lt-first-tree-publish-line{font:600 13px/1.5 var(--ui,system-ui,sans-serif);margin:0}
  .lt-first-tree-publish-btn{min-width:44px;min-height:44px;padding:7px 14px;border:1px solid #c69da5;border-radius:999px;background:#302433;color:#f5f1e9;cursor:pointer;font:600 13px/1.35 var(--ui,system-ui,sans-serif)}
  .lt-first-tree-publish-btn:hover,.lt-first-tree-publish-btn:focus-visible{border-color:#fff0d6;background:#483747}
  .lt-first-tree-publish-btn:focus-visible{outline:3px solid #e4ad5d;outline-offset:2px}
  :host([data-lt-theme=garden]) .lt-first-tree-publish-btn{background:#fff7f0;color:#3b2832;border-color:#986476}
  :host([data-lt-theme=garden]) .lt-first-tree-publish-btn:hover,:host([data-lt-theme=garden]) .lt-first-tree-publish-btn:focus-visible{background:#f4e6e5}
  :host([data-lt-theme=garden]) .lt-first-tree-guide{background:#fff8ee;color:#3b2832;border-color:#986476;box-shadow:0 7px 18px #49322f24}
  :host([data-lt-theme=garden]) .lt-first-tree-guide .lt-first-tree-progress{color:#9c3d5c}
  :host([data-lt-theme=garden]) .lt-first-tree-guide .lt-first-tree-row:hover,
  :host([data-lt-theme=garden]) .lt-first-tree-guide .lt-first-tree-row:focus-visible{background:#f4e6e5}
  :host([data-lt-theme=garden]) .lt-first-tree-guide .lt-first-tree-note,
  :host([data-lt-theme=garden]) .lt-first-tree-guide .lt-first-tree-discover{color:#6b5560}
  :host([data-lt-theme=garden]) .lt-first-tree-guide .lt-first-tree-later button{background:#fff7f0;color:#3b2832;border-color:#986476}
  :host([data-lt-theme=garden]) .lt-first-tree-guide .lt-first-tree-later button:hover,
  :host([data-lt-theme=garden]) .lt-first-tree-guide .lt-first-tree-later button:focus-visible{background:#f4e6e5}
  .lt-first-tree-guide .lt-first-tree-foot{display:block}
  .lt-first-tree-guide .lt-first-tree-compact{display:none}
  .lt-first-tree-guide .lt-first-tree-compact-line{flex:1 1 auto;font:500 13px/1.45 var(--ui,system-ui,sans-serif)}
  .lt-first-tree-guide .lt-first-tree-cta{flex:0 0 auto;min-width:44px;min-height:44px;padding:7px 11px;
    border:1px solid #c69da5;border-radius:999px;background:#483747;color:#f5f1e9;cursor:pointer;
    font:600 13px/1.35 var(--ui,system-ui,sans-serif)}
  .lt-first-tree-guide .lt-first-tree-cta:hover,.lt-first-tree-guide .lt-first-tree-cta:focus-visible{
    border-color:#fff0d6;background:#302433}
  .lt-first-tree-guide .lt-first-tree-cta:focus-visible{outline:3px solid #e4ad5d;outline-offset:2px}
  :host([data-lt-theme=garden]) .lt-first-tree-guide .lt-first-tree-cta{background:#f4e6e5;color:#3b2832;border-color:#986476}
  :host([data-lt-theme=garden]) .lt-first-tree-guide .lt-first-tree-cta:hover,
  :host([data-lt-theme=garden]) .lt-first-tree-guide .lt-first-tree-cta:focus-visible{background:#fff7f0}
  /* 넓은 화면(781px 이상)에서만 컴팩트: 세 줄을 가로로 놓고(설명 줄은 숨김) 소개와 '나중에'를 한 줄에 둔다.
     1440×900 첫 화면에서 카드 전체가 화면 안에 들어오게 하기 위함이다. 390 폭은 이 규칙을 받지 않는다.
     누름 영역 44px·글자 13px·기존 토큰은 그대로다. */
  @media(min-width:781px){
    .lt-first-tree-guide{padding:10px 14px 8px;margin-top:12px}
    .lt-first-tree-guide .lt-first-tree-rows{grid-template-columns:repeat(3,1fr);gap:2px;margin-top:4px}
    .lt-first-tree-guide .lt-first-tree-row{justify-content:center;text-align:center;padding:6px 4px}
    .lt-first-tree-guide .lt-first-tree-row .lt-first-tree-note{display:none}
    .lt-first-tree-guide .lt-first-tree-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:2px}
    .lt-first-tree-guide .lt-first-tree-discover{margin-top:0;flex:1 1 auto}
    .lt-first-tree-guide .lt-first-tree-later{margin-top:0;flex:0 0 auto}
  }
  /* 낮은 가로 화면과 아주 좁은 세로 화면에서는 카드 전체를 숨기지 않고 한 줄 안내로 접는다 —
     이 화면들은 문서 끝에서 조작줄·숫자판이 손가락으로 닿아야 한다는 기존 계약(#1601·#1605)이 있고,
     카드가 문서 마지막에 붙으면 그 자리를 밀어낸다. '첫 트리 만들기'를 누르면 기존 카드(세 입구)로 펼쳐진다.
     390 폭(390×844)·1440 폭은 이 규칙을 받지 않는다. */
  @media(max-height:520px),(max-width:360px){
    .lt-first-tree-guide{padding:8px 12px 6px;margin-top:10px}
    .lt-first-tree-guide .lt-first-tree-title,
    .lt-first-tree-guide .lt-first-tree-rows,
    .lt-first-tree-guide .lt-first-tree-discover{display:none}
    .lt-first-tree-guide .lt-first-tree-compact{display:flex;align-items:center;gap:8px}
    .lt-first-tree-guide .lt-first-tree-foot{display:flex;justify-content:flex-end;margin-top:2px}
    .lt-first-tree-guide.lt-first-tree-expanded{padding:14px 16px 10px}
    .lt-first-tree-guide.lt-first-tree-expanded .lt-first-tree-title{display:block}
    .lt-first-tree-guide.lt-first-tree-expanded .lt-first-tree-rows{display:grid}
    .lt-first-tree-guide.lt-first-tree-expanded .lt-first-tree-discover{display:block}
    .lt-first-tree-guide.lt-first-tree-expanded .lt-first-tree-compact{display:none}
  }
`;

// 카드 한 장을 중심 무리(.actions) 아래에 붙인다. 이미 있으면 지우고 다시 그리지 않는다.
// state는 셸이 보낸 판정(firstTreeGuideState 모양) — 없으면 셸 없이도 첫 화면이 스스로 정한다.
export function mountFirstTreeGuide({ shadowRoot, storage, userAgent, now = () => Date.now(), onOpen, onLater, onPublishChoice } = {}) {
  const actions = shadowRoot?.querySelector('.center .actions');
  if (!actions) return null;
  if (shadowRoot.querySelector('#' + FIRST_TREE_GUIDE_ID)) return shadowRoot.querySelector('#' + FIRST_TREE_GUIDE_ID);

  let store = storage;
  try { if (!store) store = window.localStorage; } catch { store = null; }
  const agent = userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');

  const style = document.createElement('style');
  style.textContent = STYLE;
  shadowRoot.append(style);

  const guide = document.createElement('section');
  guide.id = FIRST_TREE_GUIDE_ID;
  guide.className = 'lt-first-tree-guide';
  guide.setAttribute('aria-label', '첫 트리 만들기 안내');
  guide.hidden = true;
  actions.after(guide);

  const open = act => {
    try { onOpen?.(act); } catch { /* 입구가 막혀도 카드는 그대로 둔다 */ }
  };

  function rowButton(label, note, act) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'lt-first-tree-row';
    button.dataset.act = act;
    const text = document.createElement('span');
    text.textContent = label;
    button.append(text);
    if (note) {
      const span = document.createElement('span');
      span.className = 'lt-first-tree-note';
      span.textContent = note;
      button.append(span);
    }
    button.addEventListener('click', () => open(act));
    return button;
  }

  // 이 방문에서 카드(0~1개 안내)를 한 번이라도 보였는지. 새로고침하면 처음 상태로 돌아간다 —
  // '준비됐어요'와 공개 질문은 이 방문 중 순간이 최소 수에 닿는 그 순간에만 보인다(처음부터 기준 이상이면 보이지 않는다).
  let shownThisVisit = false;
  // 공개를 고른 뒤의 안내 한 줄을 그리는 중이면, 이어지는 판정 갱신에도 그 줄을 그대로 둔다.
  let closingShown = false;

  function answerPublish(choice, treeId) {
    markFirstTreeGuideAnswered(store, now());
    try { onPublishChoice?.(choice, treeId); } catch { /* 답변은 남았으니 카드만 닫는다 */ }
    guide.replaceChildren();
    const line = document.createElement('p');
    line.className = 'lt-first-tree-ready';
    line.textContent = choice === 'public' ? t('firstTree.publishedLine') : t('firstTree.privateLine');
    guide.append(line);
    guide.classList.add('lt-first-tree-centered');
    guide.hidden = false;
    closingShown = true;
    if (typeof setTimeout === 'function') setTimeout(() => { guide.hidden = true; }, 2500);
  }

  function paintPublishQuestion(treeId) {
    const wrap = document.createElement('div');
    wrap.className = 'lt-first-tree-publish';
    const line = document.createElement('p');
    line.className = 'lt-first-tree-publish-line';
    line.textContent = t('firstTree.publishQuestion');
    const pub = document.createElement('button');
    pub.type = 'button';
    pub.className = 'lt-first-tree-publish-btn';
    pub.textContent = t('firstTree.publishPublic');
    pub.addEventListener('click', () => answerPublish('public', treeId));
    const priv = document.createElement('button');
    priv.type = 'button';
    priv.className = 'lt-first-tree-publish-btn';
    priv.textContent = t('firstTree.publishPrivate');
    priv.addEventListener('click', () => answerPublish('private', treeId));
    wrap.append(line, pub, priv);
    guide.append(wrap);
    guide.classList.add('lt-first-tree-centered');
    guide.hidden = false;
  }

  // 셸이 보낸 판정으로 다시 그린다. 이 방문 중 카드를 보다가 momentCount가 목표에 닿으면
  // 숨김을 지우고, 기준 이상 트리가 있으면 공개 고르기를 묻는다(다음 방문부터는 보이지 않는다).
  // 이미 기준 이상인 계정(처음부터)은 묻지 않는다. 0~1개면 진행 줄과 세 입구.
  function paint(state) {
    const momentCount = Number(state?.momentCount);
    const target = Number(state?.target) > 0 ? Number(state.target) : FIRST_TREE_GUIDE_TARGET;
    const ready = Number.isFinite(momentCount) && momentCount >= target;
    if (ready && closingShown) { guide.hidden = false; return guide; }
    guide.classList.remove('lt-first-tree-centered');
    guide.replaceChildren();
    if (ready) {
      clearFirstTreeGuideSnooze(store);
      if (!shownThisVisit) { guide.hidden = true; return guide; }
      const treeId = typeof state?.candidateTreeId === 'string' ? state.candidateTreeId : '';
      const answered = closingShown || readFirstTreeGuideAnswered(store) > 0;
      if (treeId && !answered && onPublishChoice) {
        paintPublishQuestion(treeId);
        return guide;
      }
      if (answered) { guide.hidden = true; return guide; }
      const line = document.createElement('p');
      line.className = 'lt-first-tree-ready';
      line.textContent = '첫 트리가 준비됐어요';
      guide.append(line);
      guide.hidden = false;
      return guide;
    }
    const wanted = state?.wanted === true;
    if (wanted) shownThisVisit = true;
    guide.hidden = !wanted;
    if (!wanted) return guide;

    const title = document.createElement('div');
    title.className = 'lt-first-tree-title';
    title.textContent = '첫 트리 만들기';
    const progress = document.createElement('span');
    progress.className = 'lt-first-tree-progress';
    progress.textContent = progressText(Number.isFinite(momentCount) ? momentCount : 0, target);
    title.append(progress);

    const rows = document.createElement('div');
    rows.className = 'lt-first-tree-rows';
    rows.append(rowButton('링크 붙여 넣기', '쉬운 추가 · AI가 초안을 채워 줘요', 'easy'));
    if (isAndroidChrome(agent)) {
      rows.append(rowButton('휴대폰 공유로 담기', INSTALL_HINT_TEXT, 'install'));
    }
    rows.append(rowButton('여러 개 한 번에', '북마크 가져오기', 'bookmark'));

    const discover = document.createElement('p');
    discover.className = 'lt-first-tree-discover';
    discover.textContent = t('firstTree.discoverHint', { count: target });

    const laterWrap = document.createElement('div');
    laterWrap.className = 'lt-first-tree-later';
    const later = document.createElement('button');
    later.type = 'button';
    later.textContent = '나중에';
    later.addEventListener('click', () => {
      snoozeFirstTreeGuide(store, now());
      guide.hidden = true;
      try { onLater?.(); } catch { /* 카드만 숨긴다 */ }
    });
    laterWrap.append(later);

    // 소개 문장과 '나중에'는 한 묶음(footer)이다 — 좁은 화면에서는 위아래로, 넓은 화면에서는 한 줄로 놓는다.
    const foot = document.createElement('div');
    foot.className = 'lt-first-tree-foot';
    foot.append(discover, laterWrap);

    // 좁은·낮은 화면의 한 줄 안내 — '첫 트리 만들기'를 누르면 기존 카드(세 입구)로 펼쳐진다.
    const compact = document.createElement('div');
    compact.className = 'lt-first-tree-compact';
    const compactLine = document.createElement('span');
    compactLine.className = 'lt-first-tree-compact-line';
    compactLine.textContent = t('firstTree.smallLine');
    const cta = document.createElement('button');
    cta.type = 'button';
    cta.className = 'lt-first-tree-cta';
    cta.textContent = t('firstTree.makeFirst');
    cta.addEventListener('click', () => guide.classList.add('lt-first-tree-expanded'));
    compact.append(compactLine, cta);

    guide.append(title, compact, rows, foot);
    return guide;
  }

  return { guide, paint };
}

// 셸 없이 열린 첫 화면(독립 문서)에서도 스스로 정할 수 있는 판정.
export function ownFirstTreeGuideState({ storage, trees, ownedSource, now = () => Date.now() } = {}) {
  let store = storage;
  try { if (!store) store = window.localStorage; } catch { store = null; }
  return firstTreeGuideState({
    owned: ownedSource === 'server', source: ownedSource || '',
    trees: trees || [], snoozedUntil: readSnoozedUntil(store), now: now(),
  });
}
