// 판 테마와 배경 메뉴. 상태와 시작 순서는 board.js가 맡는다.
// #467 보드 판 테마(종이/밤). 판·카드 색은 CSS만 정하고(board-extra.css 끝 html[data-lt-board-theme=night]),
// 여기서는 html 속성을 붙이고 실·핀 색(--lt-thread-*)을 다시 읽어 칠한다 — 같은 색 값을 JS에 따로 두지 않는다.
// 원본 보드 테마(body[data-theme], 고급 도구의 진주빛·코르크·…)와는 따로다. 기본은 종이.
// #853: 저장한 값이 없으면 사용자 테마를 따른다 — 밤 테마면 밤 판, 정원(낮)이면 종이 판.
function readBoardTheme() {
  if (LTDEMO.visitReadOnly) return LT41_THEME_REGISTRY.tone(parent.document.documentElement.getAttribute('data-lt-theme')) === 'light' ? 'paper' : 'night';
  try {
    const a = document.documentElement.getAttribute('data-lt-board-theme');
    if (a === 'night' || a === 'paper') return a;
    const s = localStorage.getItem('lt41.boardTheme');
    if (s === 'night' || s === 'paper') return s;
    return LT41_THEME_REGISTRY.tone(document.documentElement.getAttribute('data-lt-theme')) === 'light' ? 'paper' : 'night';
  } catch {
    return 'night';
  }
}

function setBoardTheme(theme) {
  const v = theme === 'night' ? 'night' : 'paper';
  document.documentElement.setAttribute('data-lt-board-theme', v);
  for (const k of ['rose', 'violet', 'cyan', 'amber'])
    colors[k] = ltVar('--lt-thread-' + k, colors[k]);
  document
    .querySelectorAll('button[data-board-theme]')
    .forEach(b => b.setAttribute('aria-pressed', String(b.dataset.boardTheme === v)));
  // 처음 부를 때는 아직 moments·connections가 없다(let 선언 전) — 첫 그림이 위 colors로 그려진다.
  try {
    document.querySelectorAll('#threadLayer .threadGroup').forEach(g => {
      const c = connections.find(x => x.id === g.dataset.cid);
      if (c)
        g.querySelectorAll('path[stroke]').forEach(p => p.setAttribute('stroke', colors[c.color]));
    });
  } catch {}
  try {
    document.querySelectorAll('#cardLayer .card[data-id]').forEach(el => {
      const m = moments.find(x => x.id === el.dataset.id);
      if (m) {
        el.style.setProperty('--pin', colors[m.color]);
        el.style.setProperty('--halo', colors[m.color] + '55');
      }
    });
  } catch {}
  return v;
}

// #891(13:59 대표 결정): 머리줄의 [종이|밤] 두 단추를 '배경 ▾' 드롭 하나로 바꾼다. 항목은
// 테마 따라가기(기본)·종이·밤 — '테마 따라가기'는 저장값이 없는 상태(#853)로, 앱 테마를 따른다.
// 고른 값은 셸이 한 곳에서 저장한다(localStorage lt41.boardTheme) — 보드는 요청만 넘긴다.
function boardBgChoice() {
  if (LTDEMO.visitReadOnly) return 'auto';
  try {
    const s = localStorage.getItem('lt41.boardTheme');
    return s === 'paper' || s === 'night' ? s : 'auto';
  } catch {
    return 'auto';
  }
}

function paintBoardBgMenu(selected = boardBgChoice()) {
  const v = selected;
  document
    .querySelectorAll('#boardBgMenu .lt-bg-item')
    .forEach(b => b.setAttribute('aria-checked', String(b.dataset.bg === v)));
}

function bindBoardBackgroundMenu() {
  if (bgBtn && bgMenu) {
    bgBtn.onclick = () => {
      const open = bgMenu.hidden;
      bgMenu.hidden = !open;
      bgBtn.setAttribute('aria-expanded', String(open));
    };
    document.addEventListener('click', e => {
      if (bgMenu.hidden) return;
      if (e.target.closest?.('#boardBgBtn') || e.target.closest?.('#boardBgMenu')) return;
      bgMenu.hidden = true;
      bgBtn.setAttribute('aria-expanded', 'false');
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !bgMenu.hidden) {
        bgMenu.hidden = true;
        bgBtn.setAttribute('aria-expanded', 'false');
        bgBtn.focus();
      }
    });
    bgMenu.addEventListener('click', e => {
      const item = e.target.closest?.('.lt-bg-item');
      if (!item) return;
      const v = item.dataset.bg;
      bgMenu.hidden = true;
      bgBtn.setAttribute('aria-expanded', 'false');
      // #1696: 셸이 있는 경우 기기 캐시·계정 쓰기는 셸의 공용 함수 한 곳에서만 한다.
      // 별도 열린 보드는 기존처럼 기기 설정을 직접 쓸 수 있다.
      // 단순 호스트 iframe(#536 등)는 계정 셸이 아니므로 기존 기기 저장을 유지한다.
      let hasShell = false;
      try { hasShell = window.parent !== window && !!window.parent.document.getElementById('view'); } catch {}
      const standalone = !hasShell;
      if (v === 'auto') {
        if (standalone) try { localStorage.removeItem('lt41.boardTheme'); } catch {}
        setBoardTheme(LT41_THEME_REGISTRY.tone(document.documentElement.getAttribute('data-lt-theme')) === 'light' ? 'paper' : 'night');
      } else {
        if (standalone) try { localStorage.setItem('lt41.boardTheme', v); } catch {}
        setBoardTheme(v);
      }
      paintBoardBgMenu(v);
      try {
        if (window.parent !== window)
          window.parent.postMessage(
            { type: globalThis.LT41_MSG.boardThemeChoice, value: v },
            location.origin
          );
      } catch {}
    });
  }
}
