(function () {
  const $ = selector => document.querySelector(selector);
  // 공용 view-a11y의 Tab 순환·초점 복귀를 그대로 사용하고, 실제 닫기 경로만 연결한다.
  function bindBoardOverlayEvents() {
    const add = $('#addModal');
    const cancelAdd = () => $('#cancelAdd')?.click();
    $('#cancelAdd')?.addEventListener('click', () => dismissBoardPanelHistory('add'));
    add?.addEventListener('click', event => {
      if (event.target === add) cancelAdd();
    });
    boardScope.on(document, 'keydown', event => {
      if (event.key !== 'Escape' || !add?.classList.contains('open') || document.querySelector('.lt-lightbox')) return;
      event.preventDefault();
      cancelAdd();
    }, true);

    // 창 뒤의 보드 조작만 inert 처리한다. 영화관과 크게 보기의 DOM 위치·표시는 유지한다.
    const background = [$('#boardMain'), $('#boardControls'), $('#leftPanel'), $('#detail'), document.querySelector('.lt-screen-toolbar'), document.querySelector('header')].filter(Boolean);
    const originals = new Map(background.map(node => [node, node.hasAttribute('inert')]));
    let cinemaWasOpen = false;
    let cinemaReturnPending = false;
    const focusCinemaOpener = () => {
      if (!cinemaReturnPending || $('#cinemaControls')?.classList.contains('show') ||
          $('#finalCTA')?.classList.contains('show') || document.querySelector('.lt-lightbox')) return;
      // #1365: 재렌더된 경우에도 같은 역할의 새 단추를 조회하고, inert 해제 전에는 복귀하지 않는다.
      const opener = $('#cinemaBtn');
      if (!opener?.isConnected || !opener.getClientRects().length || opener.closest('[inert]')) return;
      const active = document.activeElement;
      if (active !== opener && active !== document.body && active !== document.documentElement &&
          active?.getClientRects?.().length && !active.closest?.('[inert]')) {
        cinemaReturnPending = false; // 사용자가 이미 다른 조작 요소로 이동한 경우 존중
        return;
      }
      opener.focus({ preventScroll: true });
      if (document.activeElement === opener) cinemaReturnPending = false;
    };
    const sync = () => {
      const cinemaOpen = Boolean($('#cinemaControls')?.classList.contains('show') ||
        $('#finalCTA')?.classList.contains('show'));
      if (cinemaWasOpen && !cinemaOpen) cinemaReturnPending = true;
      if (cinemaOpen) cinemaReturnPending = false;
      cinemaWasOpen = cinemaOpen;
      const full = Boolean(add?.classList.contains('open') || cinemaOpen ||
        document.querySelector('.lt-lightbox'));
      for (const node of background) {
        const shouldInert = full || originals.get(node);
        if (node.hasAttribute('inert') !== shouldInert) node.toggleAttribute('inert', shouldInert);
      }
      // 속성 변경을 반영한 뒤 초점을 돌린다. 시간 지연값을 두지 않는다.
      queueMicrotask(focusCinemaOpener);
    };
    const observer = new MutationObserver(sync);
    boardScope.track(() => observer.disconnect());
    for (const node of [add, $('#cinemaControls'), $('#finalCTA')].filter(Boolean)) {
      observer.observe(node, { attributes: true, attributeFilter: ['class'] });
    }
    boardScope.on(document, 'lt-media-lightbox-open', sync);
    boardScope.on(document, 'lt-media-lightbox-close', sync);
    boardScope.on(document, 'lt:board-panel-restored', event => {
      if (event.detail?.wasCinema) cinemaReturnPending = true;
      focusCinemaOpener();
    });
    sync();
  }

  bindBoardOverlayEvents();
})();
