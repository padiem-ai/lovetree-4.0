(function () {
  const board = (window.LT58Board = window.LT58Board || {});
  const feature = (board.cinema = board.cinema || {});
  const emotionText = value => {
    const text = String(value ?? '').trim();
    return window.LT41_I18N?.t(text || 'emotion.unpicked') ?? text;
  };

  function headerInitial(on) {
    document.body.classList.toggle('lt-cinema-fade', on);
  }

  function paintFinalBloomLabel() {
    // #2548: 마지막 카드의 작은 라벨도 화면 언어를 따른다(사전이 없으면 HTML 기본 글자 유지).
    const el = document.getElementById('finalBloomLabel');
    const text = window.LT41_I18N?.t('board.beatWholeBoardBloom');
    if (el && text) el.textContent = text;
  }

  async function startInitial(fromIndex = 0) {
    if (cinema) return;
    cinema = true;
    $('#detail').classList.remove('open');
    $('#cinemaOverlay').classList.add('active');
    $('#cinemaTitle').classList.add('show');
    $('#finalCTA').classList.remove('show');
    document.body.classList.remove('boardBloom');
    headerInitial(true);
    await sleep(900);
    for (let i = fromIndex; i < replayPath.length; i++) {
      let id = replayPath[i],
        m = moments.find(x => x.id === id);
      focusMoment(id, `${emotionText(m.emotion)} · ${titleMain(m)}`);
      await sleep(i === 0 ? 1500 : 1100);
    }
    $('#cinemaCaption').classList.remove('show');
    clearCinemaFocus();
    fitAll(true);
    await sleep(900);
    document.body.classList.add('boardBloom');
    await sleep(450);
    paintFinalBloomLabel();
    $('#finalCTA').classList.add('show');
  }

  function endInitial() {
    cinema = false;
    $('#cinemaOverlay').classList.remove('active');
    $('#cinemaTitle').classList.remove('show');
    $('#cinemaCaption').classList.remove('show');
    $('#finalCTA').classList.remove('show');
    document.body.classList.remove('boardBloom', 'lt-bloom-glow');
    document.querySelectorAll('.card video').forEach(v => {
      v.pause();
      v.currentTime = 0;
    });
    clearCinemaFocus();
    headerInitial(false);
    fitAll(true);
  }

  function headerFade(on) {
    document.body.classList.toggle('lt-cinema-fade', on);
    if (on) $('#detail').classList.remove('open');
  }
  /* Beat-controlled cinema */
  const cinemaV11 = {
    active: false,
    paused: false,
    beats: [],
    index: 0,
    progress: 0,
    last: 0,
    focused: null,
    raf: 0,
    fromMoment: null
  };
  function makeCinemaBeats(startId = null) {
    if (!moments.length) return [];
    let path = startId
      ? window.LT58Board.filters.collectPathFrom(startId).ids
      : replayPath.filter(id => moments.some(m => m.id === id));
    if (!path.length) path = window.LT58Board.filters.collectPathFrom(moments.find(m => m.first)?.id || moments[0].id).ids;
    let beats = LT58Model.cinemaBeats(path, moments, connections);
    // #582: 줄이 없으므로 연결·이유·갈림 비트는 건너뛴다 — 시네마는 순간을 차례로 걷는다.
    return beats.filter(b => !['connection', 'why', 'branch'].includes(b.type));
  }
  function resetCinemaVisuals() {
    clearCinemaFocus();
    threadLayer.querySelectorAll('.threadGroup').forEach(g => {
      g.classList.remove('selectedPath');
      /* #662: hotTip 요소는 판 화면에서 빠져 있다 — 없으면 건너뛰고 종료 뒤 정리가 이어지게 한다(종료 단추를 누르면 항상 터졌다). */ g.querySelector(
        '.threadGlow'
      )?.style.setProperty('opacity', '');
    });
    const ht = $('#hotTip');
    ht && ht.setAttribute('opacity', '0');
    $('#cinemaCaption').classList.remove('show');
    $('#finalCTA').classList.remove('show');
    document.body.classList.remove('boardBloom', 'lt-bloom-glow');
  }
  function enterBeatVisual(beat) {
    resetCinemaVisuals();
    const label = $('#beatLabel');
    const moment = beat.type === 'moment' ? moments.find(m => m.id === beat.id) : null;
    label.textContent = moment ? titleMain(moment) || beat.label : beat.label;
    label.title = label.textContent;
    if (beat.type === 'moment') {
      cinemaV11.focused = beat.id;
      focusMoment(beat.id, `${emotionText(moment.emotion)} · ${label.textContent}`);
    } else if (beat.type === 'connection' || beat.type === 'why') {
      let c = connections.find(x => x.id === beat.cid);
      cinemaV11.focused = c?.a || beat.id;
      let g = threadLayer.querySelector(`[data-cid="${beat.cid}"]`);
      g?.classList.add('selectedPath');
      if (beat.type === 'why') {
        let c = connections.find(x => x.id === beat.cid);
        $('#cinemaCaption').textContent = c?.why || window.LT41_I18N?.t('board.connectionReason') || '';
        $('#cinemaCaption').classList.add('show');
      }
    } else if (beat.type === 'branch') {
      $('#cinemaCaption').textContent = window.LT41_I18N?.t('board.branchOpened') ?? '';
      $('#cinemaCaption').classList.add('show');
      cinemaV11.focused = beat.id;
    } else if (beat.type === 'bloom') {
      clearCinemaFocus();
      fitAll(true);
      document.body.classList.add('boardBloom', 'lt-bloom-glow');
      cinemaV11.focused = beat.id;
    } else if (beat.type === 'final') {
      fitAll(true);
      document.body.classList.add('boardBloom');
      paintFinalBloomLabel();
      $('#finalCTA').classList.add('show');
      cinemaV11.focused = beat.id;
    }
  }
  function renderBeatProgress(beat, p) {
    if (beat.type === 'connection') {
      let g = threadLayer.querySelector(`[data-cid="${beat.cid}"]`),
        path = g?.querySelector('.threadColor');
      if (path) {
        let len = path.getTotalLength(),
          pt = path.getPointAtLength(len * Math.max(0, Math.min(1, p)));
        $('#hotTip').setAttribute('opacity', '1');
        $('#hotTip').setAttribute('cx', pt.x);
        $('#hotTip').setAttribute('cy', pt.y);
        $('#hotTip').setAttribute('r', String(5 + 2 * Math.sin(p * Math.PI)));
        g.querySelector('.threadGlow').style.opacity = String(0.45 + 0.45 * Math.sin(p * Math.PI));
        let c = connections.find(x => x.id === beat.cid);
        $('#cinemaCaption').textContent = c?.why || '';
        $('#cinemaCaption').classList.add('show');
      }
    }
  }
  function cinemaOverall() {
    let n = cinemaV11.beats.length;
    return n <= 1 ? 0 : ((cinemaV11.index + cinemaV11.progress) / (n - 1)) * 100;
  }
  function setCinemaPosition(index, progress = 0) {
    if (!cinemaV11.beats.length) return;
    cinemaV11.index = Math.max(0, Math.min(cinemaV11.beats.length - 1, index));
    cinemaV11.progress = Math.max(0, Math.min(0.999, progress));
    let beat = cinemaV11.beats[cinemaV11.index];
    enterBeatVisual(beat);
    renderBeatProgress(beat, cinemaV11.progress);
    $('#cinProgress').value = cinemaOverall();
  }
  function cinemaTick(now) {
    if (!cinemaV11.active) return;
    if (!cinemaV11.last) cinemaV11.last = now;
    let dt = now - cinemaV11.last;
    cinemaV11.last = now;
    if (!cinemaV11.paused) {
      let beat = cinemaV11.beats[cinemaV11.index];
      cinemaV11.progress += dt / beat.dur;
      if (cinemaV11.progress >= 1 && cinemaV11.index < cinemaV11.beats.length - 1) {
        cinemaV11.index++;
        cinemaV11.progress = 0;
        enterBeatVisual(cinemaV11.beats[cinemaV11.index]);
      }
      renderBeatProgress(cinemaV11.beats[cinemaV11.index], cinemaV11.progress);
      $('#cinProgress').value = cinemaOverall();
    }
    cinemaV11.raf = requestAnimationFrame(cinemaTick);
  }
  function startCinemaV11(fromIndex = 0, fromMoment = null, record = true) {
    if (!moments.length) return;
    if (record) pushBoardPanel('cinema');
    if (cinemaV11.active) {
      endCinemaV11(false);
    }
    cinema = true;
    cinemaV11.active = true;
    cinemaV11.paused = false;
    cinemaV11.fromMoment = fromMoment;
    cinemaV11.beats = makeCinemaBeats(fromMoment);
    cinemaV11.index = Math.max(0, Math.min(fromIndex, cinemaV11.beats.length - 1));
    cinemaV11.progress = 0;
    cinemaV11.last = 0;
    $('#detail').classList.remove('open');
    $('#cinemaOverlay').classList.add('active');
    $('#cinemaTitle').classList.add('show');
    $('#cinemaControls').classList.add('show');
    const playLabel = window.LT41_I18N?.t('board.pause'); if (playLabel) $('#cinPlay').textContent = playLabel;
    headerFade(true);
    enterBeatVisual(cinemaV11.beats[cinemaV11.index]);
    cinemaV11.raf = requestAnimationFrame(cinemaTick);
  }
  function endCinemaV11(openBoard = true) {
    cinema = false;
    cinemaV11.active = false;
    cancelAnimationFrame(cinemaV11.raf);
    $('#cinemaOverlay').classList.remove('active');
    $('#cinemaTitle').classList.remove('show');
    $('#cinemaControls').classList.remove('show');
    resetCinemaVisuals();
    headerFade(false);
    if (openBoard) fitAll(true);
  }
  function dismissCinemaV11() {
    if (!cinemaV11.active) return;
    endCinemaV11(true);
    dismissBoardPanelHistory('cinema');
  }
  function startCinema(fromIndex = 0) {
    startCinemaV11(fromIndex, null);
  }
  function endCinema() {
    dismissCinemaV11();
  }

  // #2165 재생 단추 이름 통일(지도와 공용 사전 키 map.playFromStart/map.playFromHere): 위쪽·넓은 도구 단추는 처음부터, 상세 단추는 여기부터 이어 보기다.
  function repaintBoardPlay() {
    const nameOf = key => { const text = window.LT41_I18N?.t?.(key); return text && text !== key ? text : null; };
    const start = nameOf('map.playFromStart'), here = nameOf('map.playFromHere');
    const btn = $('#cinemaBtn');
    if (btn && start) {
      const aria = nameOf('map.playFromStartAria');
      if (aria) btn.setAttribute('aria-label', aria);
      const label = btn.querySelector('.lt-cinema-label');
      if (label) label.textContent = start;
    }
    const tool = $('#toolCinema');
    if (tool && start) tool.textContent = start;
    const from = $('#cinemaFromMoment');
    if (from && here) {
      from.textContent = here;
      const aria = nameOf('map.playFromHereAria');
      if (aria) {
        from.setAttribute('aria-label', aria);
        from.dataset.ltTip = aria;
      }
    }
  }

  function bindCinemaControls() {
    repaintBoardPlay();
    boardScope.on(window, 'load', () => { repaintBoardPlay(); window.LT41_I18N?.onLangChange?.(repaintBoardPlay); }, { once: true });
    // 영화관의 화면 덮개는 장면 표시용이며, 조작 초점은 공용 규칙에 등록된 #cinemaControls가 가진다.
    $('#cinemaOverlay')?.addEventListener('click', event => {
      if (!cinemaV11.active || event.target.closest?.('.finalCard')) return;
      dismissCinemaV11();
    });
    boardScope.on(document, 'keydown', event => {
      if (event.key !== 'Escape' || !cinemaV11.active || document.querySelector('.lt-lightbox') || $('#addModal')?.classList.contains('open')) return;
      event.preventDefault();
      dismissCinemaV11();
    }, true);
    $('#cinemaBtn')?.addEventListener('click', () => startCinemaV11(0));
    $('#cinemaFromMoment')?.addEventListener('click', () => startCinemaV11(0, selected));
    $('#cinPlay')?.addEventListener('click', () => {
      cinemaV11.paused = !cinemaV11.paused;
      const playToggleLabel = window.LT41_I18N?.t(cinemaV11.paused ? 'board.resume' : 'board.pause'); if (playToggleLabel) $('#cinPlay').textContent = playToggleLabel;
      cinemaV11.last = performance.now();
    });
    $('#cinPrev')?.addEventListener('click', () => setCinemaPosition(cinemaV11.index - 1, 0));
    $('#cinNext')?.addEventListener('click', () => setCinemaPosition(cinemaV11.index + 1, 0));
    $('#cinRestart')?.addEventListener('click', () => setCinemaPosition(0, 0));
    $('#cinExit')?.addEventListener('click', dismissCinemaV11);
    $('#cinProgress')?.addEventListener('input', e => {
      let pct = +e.target.value / 100,
        n = cinemaV11.beats.length - 1,
        pos = pct * n,
        idx = Math.floor(pos),
        p = pos - idx;
      cinemaV11.paused = true;
      const resumeLabel = window.LT41_I18N?.t('board.resume'); if (resumeLabel) $('#cinPlay').textContent = resumeLabel;
      setCinemaPosition(idx, p);
    });
    $('#enterBeat')?.addEventListener('click', () => {
      let id = cinemaV11.focused;
      endCinemaV11(false);
      if (id) {
        focusBoardMoment(id);
        selectMoment(id, true);
        toast(window.LT41_I18N?.t('board.enteredFromCinema') ?? '');
      }
    });
    $('#walkAgain')?.addEventListener('click', () => startCinemaV11(0, cinemaV11.fromMoment, false));
    $('#backBoard')?.addEventListener('click', dismissCinemaV11);
    $('#finalOpen')?.addEventListener('click', () => {
      let id = cinemaV11.focused;
      endCinemaV11(false);
      if (id) {
        focusBoardMoment(id);
        openViewer(id);
      }
    });
  }

  feature.startInitial = startInitial;
  feature.endInitial = endInitial;
  feature.makeCinemaBeats = makeCinemaBeats;
  feature.setCinemaPosition = setCinemaPosition;
  feature.startCinemaV11 = startCinemaV11;
  feature.endCinemaV11 = endCinemaV11;
  feature.state = cinemaV11;
  window.cinemaV11 = cinemaV11;
  window.makeCinemaBeats = makeCinemaBeats;
  window.resetCinemaVisuals = resetCinemaVisuals;
  window.enterBeatVisual = enterBeatVisual;
  window.renderBeatProgress = renderBeatProgress;
  window.cinemaOverall = cinemaOverall;
  window.setCinemaPosition = setCinemaPosition;
  window.cinemaTick = cinemaTick;
  window.startCinemaV11 = startCinemaV11;
  window.endCinemaV11 = endCinemaV11;
  window.startCinema = startCinema;
  window.endCinema = endCinema;
  window.headerFade = headerFade;
  bindCinemaControls();
})();
