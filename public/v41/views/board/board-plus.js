// 보드 아래쪽 카드 안내와 가까운 썸네일 준비. 상태와 시작 순서는 board.js가 맡는다.
function scheduleBoardMoreHint() {
  if (boardMoreHintFrame) return;
  boardMoreHintFrame = requestAnimationFrame(() => {
    boardMoreHintFrame = 0;
    const hint = $('#board-more-hint');
    if (!hint) return;
    const windowed = isWindowed();
    // #1599 후속: 선택 줄 때문에 작은 판이 아래로 내려간 경우, 다음 스크롤 한 화면 안의
    // 지연 썸네일만 먼저 요청한다. 멀리 있는 카드까지 한꺼번에 불러오지 않는다.
    if (innerWidth < 700 && viewport.classList.contains('board-scroll')) {
      if (windowed) {
        warmThumbsNearViewport();
      } else {
        const bounds = viewport.getBoundingClientRect();
        const ahead = bounds.bottom + bounds.height;
        let started = 0;
        for (const card of cardLayer.querySelectorAll('.card[data-id]:not(.filteredOut)')) {
          const rect = card.getBoundingClientRect();
          if (rect.top > ahead || rect.bottom < bounds.top) continue;
          for (const img of card.querySelectorAll('.lt-yt-preview img[loading="lazy"]')) {
            if (img.complete) continue;
            img.loading = 'eager';
            if (++started >= 8) break;
          }
          if (started >= 8) break;
        }
      }
    }
    const more = boardMoreHintVisible();
    hint.hidden = !more;
    if (more) {
      const label = window.LT41_I18N?.t(mobileBoardScroll() ? 'board.moreHintScroll' : 'board.moreHintDrag');
      if (label && hint.textContent !== label) hint.textContent = label;
    }
  });
}

// 맞춤 계산이 안내 높이를 먼저 비울 수 있게 같은 판정을 동기식으로 돌린다.
function boardMoreHintVisible() {
  if (innerWidth < 700 || cinema) return false;
  const bottom = viewport.getBoundingClientRect().bottom;
  return isWindowed()
    ? cardBelowViewportByModel()
    : [...cardLayer.querySelectorAll('.card[data-id]:not(.filteredOut)')]
      .some(card => card.getBoundingClientRect().bottom > bottom + 1);
}

function cardBelowViewportByModel() {
  const vh = viewport.clientHeight;
  const state = currentFilterState();
  const featured = featuredForWidth();
  ensureCardSizes(featured);
  return moments.some(m => (m.y + modelCardSize(m, featured).h) * view.z + view.y > vh + 1 && LT58Model.filterVisible(m, state, connections));
}
