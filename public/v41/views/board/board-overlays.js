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
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || !add?.classList.contains('open') || document.querySelector('.lt-lightbox')) return;
      event.preventDefault();
      cancelAdd();
    }, true);

    // 창 뒤의 보드 조작만 inert 처리한다. 영화관과 크게 보기의 DOM 위치·표시는 유지한다.
    const background = [$('#boardMain'), $('#boardControls'), $('#leftPanel'), $('#detail'), document.querySelector('.lt-screen-toolbar'), document.querySelector('header')].filter(Boolean);
    const originals = new Map(background.map(node => [node, node.hasAttribute('inert')]));
    const sync = () => {
      const full = Boolean(add?.classList.contains('open') ||
        $('#cinemaControls')?.classList.contains('show') ||
        $('#finalCTA')?.classList.contains('show') ||
        document.querySelector('.lt-lightbox'));
      for (const node of background) {
        const shouldInert = full || (node.id === 'detail' ? !node.classList.contains('open') : originals.get(node));
        if (node.hasAttribute('inert') !== shouldInert) node.toggleAttribute('inert', shouldInert);
      }
    };
    const observer = new MutationObserver(sync);
    for (const node of [add, $('#cinemaControls'), $('#finalCTA')].filter(Boolean)) {
      observer.observe(node, { attributes: true, attributeFilter: ['class'] });
    }
    document.addEventListener('lt-media-lightbox-open', sync);
    document.addEventListener('lt-media-lightbox-close', sync);
    sync();
  }

  bindBoardOverlayEvents();
})();
