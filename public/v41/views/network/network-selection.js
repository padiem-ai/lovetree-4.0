// #1924: 지도 화면의 역할별 함수 묶음. 기존 실행 순서는 입구에서 연결한다.
function createLT56Selection({ $,state,edges,byId,nodes,CLUSTERS,TAG_CLUSTERS,TAG_INDEX,initialFirst,initialPicker,initialBounds,setMode,dateText,groupLabel,clusterChip,pathSequenceForNode,originRevealEdges,scheduleDraw,fitMapView,paintTagEmpty,centerOn,centerCluster,cancelPlayback,hideBranchChooser,showRouteStatus,toast,paintDetail,resize,draw }) {
  let FIRST=initialFirst,mobilePicker=initialPicker;
  let {BOX,NETFIT}=initialBounds;
  function setupMobileRibbon() {
    const r = $('mobileRibbon');
    if (!r) return;
    r.innerHTML = '';
    if (state.view === 'tag') {
      TAG_CLUSTERS.filter(c => !c.shelf).forEach(c => {
        const b = document.createElement('button');
        const full = `${TAG_CLUSTERS.indexOf(c) + 1}묶음 · ${c.name} · ${c.count}개`;
        b.textContent = `${TAG_CLUSTERS.indexOf(c) + 1}묶음 · ${c.name}`;
        b.setAttribute('aria-label', full);
        b.title = full;
        b.dataset.i = c.index;
        b.onclick = () => selectTagCluster(c);
        r.appendChild(b);
      });
    } else if (state.view === 'network' && !NETFIT?.compact && !NETFIT?.fan) {
      const yearRe = /^(\d{4}년 )/;
      const years = CLUSTERS.map(c => yearRe.exec(c.name)?.[1] || '');
      const sharedYear =
        CLUSTERS.length > 1 && years.every(Boolean) && new Set(years).size === 1 ? years[0] : '';
      CLUSTERS.forEach((c, i) => {
        const b = document.createElement('button');
        const full = groupLabel(i);
        b.textContent = clusterChip(i, sharedYear ? c.name.replace(yearRe, '') : c.name);
        b.setAttribute('aria-label', full);
        b.title = full;
        b.dataset.i = i;
        b.onclick = () => selectCluster(c);
        r.appendChild(b);
      });
    }
    // #1249: 휴대폰에서는 묶음 선택을 한 개의 메뉴로 묶는다. (전체 맞춤은 위 도구 줄의 ⤢ — 좁은 화면은 … 메뉴 — 한 곳이 맡는다, #2241)
    const chips = [...r.querySelectorAll('button[data-i]')];
    if (chips.length) {
      const more = document.createElement('button');
      more.className = 'ribbon-more';
      more.type = 'button';
      more.textContent = '…';
      more.setAttribute('aria-label', '묶음 선택');
      more.setAttribute('aria-expanded', 'false');
      more.setAttribute('aria-controls', 'ribbonGroups');
      const groups = document.createElement('div');
      groups.id = 'ribbonGroups';
      groups.className = 'ribbon-groups';
      const close = () => {
        groups.classList.remove('is-open');
        more.setAttribute('aria-expanded', 'false');
      };
      more.onclick = () => {
        const open = groups.classList.toggle('is-open');
        more.setAttribute('aria-expanded', String(open));
        if (open) groups.querySelector('button')?.focus();
      };
      groups.addEventListener('keydown', e => {
        if (e.key === 'Escape') { close(); more.focus(); }
      });
      r.insertBefore(more, chips[0]);
      r.insertBefore(groups, chips[0]);
      for (const chip of chips) {
        groups.append(chip);
        chip.addEventListener('click', () => {
          close();
          if (more.getClientRects().length) more.focus();
        });
      }
    }
    syncRibbon();
    syncRibbonFit();
  }
  // #2241: 아래 줄에는 묶음 단추만 남는다. 단추가 하나도 없으면(시간 순·작은 그물형·꼬리표 없는 묶음) 빈 알약 판이 남지 않게 줄째 접는다.
  // 전체 맞춤은 위 도구 줄의 ⤢(좁은 화면은 … 메뉴) 한 곳이 맡는다.
  function syncRibbonFit() {
    const rib = $('mobileRibbon');
    if (rib) rib.hidden = !rib.querySelector('button');
  }
  function syncRibbon() {
    document
      .querySelectorAll('#mobileRibbon button[data-i]')
      .forEach((b, i) =>
        b.classList.toggle(
          'active',
          state.mode === 'CLUSTER_PATH_OVERVIEW' && i === state.mobileCluster
        )
      );
  }
  function overview(show = true) {
    cancelPlayback();
    state.selected = null;
    state.cluster = null;
    state.revealEdges.clear();
    state.trail.clear();
    state.preview.clear();
    state.pathIds = new Set();
    state.pathEdges = new Set();
    setMode('OVERVIEW');
    $('detail').classList.remove('open');
    hideBranchChooser();
    $('routeStatus').classList.remove('show');
    document.querySelector('.hero')?.classList.remove('dim');
    fitMapView();
    paintTagEmpty();
    syncRibbon();
    scheduleDraw();
    if (show)
      toast(
        state.view === 'time'
          ? '순간을 눌러 보세요.'
          : state.mobile
            ? '첫 순간이나 아래 묶음을 눌러 보세요.'
            : '첫 순간이나 묶음을 눌러 보세요.'
      );
  }
  function selectCluster(c) {
    cancelPlayback();
    state.cluster = c;
    state.mobileCluster = c.index;
    state.selected = null;
    state.pathIds = new Set();
    state.pathEdges = new Set();
    /* #601 묶음이 감정·월처럼 뜻을 가지면 흩어져 있다 — 묶음 안에서 실제 이어진 선만 밝힌다(양 끝이 묶음 안).
흩어진 묶음은 선 대신 묶음의 점을 밝혀 보여 준다(지도를 가로지르는 가짜 길을 그리지 않는다). */ state.revealEdges =
      new Set(
        edges
          .filter(e => byId[e.a]?.cluster === c.index && byId[e.b]?.cluster === c.index)
          .map(e => e.id)
      );
    state.revealStart = performance.now();
    setMode('CLUSTER_PATH_OVERVIEW');
    $('detail').classList.remove('open');
    hideBranchChooser();
    centerCluster(c);
    showRouteStatus(
      groupLabel(c.index),
      state.revealEdges.size
        ? `이 묶음의 순간과 묶음 안에서 이어진 선을 보여 줘요.`
        : '이 묶음의 순간을 밝혀 보여 줘요. 서로 이어진 선은 아직 없어요.'
    );
    syncRibbon();
    scheduleDraw();
    toast(`${groupLabel(c.index)} 묶음을 봅니다.`);
  }
  function originReveal() {
    cancelPlayback();
    state.selected = FIRST;
    state.cluster = null;
    state.pathIds = new Set();
    state.pathEdges = new Set();
    state.revealEdges = new Set(originRevealEdges().map(e => e.id));
    state.revealStart = performance.now();
    setMode('ORIGIN_REVEAL');
    $('detail').classList.remove('open');
    hideBranchChooser();
    document.querySelector('.hero').classList.add('dim');
    fitMapView();
    showRouteStatus(
      '첫 순간 · 01 / 02 / 03 전체 분기',
      '처음 마음이 움직인 순간에서 시작해 세 주요 경로군이 어디로 퍼졌는지 동시에 보여줍니다.'
    );
    scheduleDraw();
    toast('첫 순간에서 01·02·03 주요 성장 경로가 함께 펼쳐집니다.');
  }
  // #366 길 강조 대상 계산: 첫 순간부터 이 순간까지 지나온 길(부모 연결)만 밝힌다. 세기는 LT56Model.pathEmphasis 한 곳.
  function applyPathHighlight(n) {
    const path = LT56Model.originPath(n.id, LTDEMO.moments, LTDEMO.edges);
    state.pathIds = new Set(path);
    const idx = new Map(path.map((id, i) => [id, i]));
    state.pathEdges = new Set();
    for (const e of edges) {
      if (e.kind !== 'parent') continue;
      const ia = idx.get(e.a),
        ib = idx.get(e.b);
      if (ia != null && ib != null && Math.abs(ia - ib) === 1) state.pathEdges.add(e.id);
    }
    state.revealEdges = new Set(state.pathEdges);
  }
  function clearSelection() {
    state.selected = null;
    state.pathIds = new Set();
    state.pathEdges = new Set();
    state.revealEdges.clear();
    state.cluster = null;
    $('detail').classList.remove('open');
    setMode('OVERVIEW');
    document.querySelector('.hero').classList.remove('dim');
    syncRibbon();
    scheduleDraw();
  }
  function selectTagCluster(c) {
    cancelPlayback();
    state.cluster = c;
    state.mobileCluster = c.index;
    state.selected = null;
    state.pathIds = new Set();
    state.pathEdges = new Set();
    state.revealEdges = new Set(
      edges
        .filter(e => {
          const ai = TAG_INDEX.get(e.a),
            bi = TAG_INDEX.get(e.b);
          return ai === c.index && bi === c.index;
        })
        .map(e => e.id)
    );
    state.revealStart = performance.now();
    setMode('CLUSTER_PATH_OVERVIEW');
    $('detail').classList.remove('open');
    const hub = { x: c.x, y: c.y };
    state.scale = 1.4;
    state.tx = BOX.x + BOX.w / 2 - hub.x * state.scale;
    state.ty = BOX.y + BOX.h / 2 - hub.y * state.scale;
    document.querySelector('.hero')?.classList.add('dim');
    showRouteStatus(
      `${c.index + 1}묶음 · ${c.name}`,
      state.revealEdges.size
        ? '이 묶음의 순간과 묶음 안에서 이어진 선을 보여 줘요.'
        : '이 묶음의 순간을 밝혀 보여 줘요. 서로 이어진 선은 아직 없어요.'
    );
    syncRibbon();
    scheduleDraw();
    toast(`${c.index + 1}묶음 · ${c.name} 묶음을 봅니다.`);
  }
  function selectMoment(n, center = false) {
    mobilePicker?.select(n.id);
    LTDEMO.select(n.id);
    cancelPlayback(false);
    state.selected = n;
    state.cluster = state.view === 'network' ? CLUSTERS[n.cluster] : null;
    state.mobileCluster = state.view === 'tag' ? (TAG_INDEX.get(n.id) ?? 0) : n.cluster;
    setMode('MOMENT_FOCUS');
    applyPathHighlight(n);
    const p = pathSequenceForNode(n);
    if (center) centerOn(n, state.mobile ? 1.8 : 1.6);
    paintDetail(n);
    $('detail').classList.add('open');
    resize();
    /* 판 너비만큼 판이 줄면 캔버스 크기가 바뀌어 한 프레임 비어 보인다 — 그 자리에서 바로 한 번 그린다. */ typeof draw ===
      'function' && draw();
    const tagName =
      state.view === 'tag'
        ? TAG_CLUSTERS[TAG_INDEX.get(n.id)]?.name
        : state.view === 'time'
          ? dateText(n.date)
          : CLUSTERS[n.cluster]?.name;
    showRouteStatus(
      tagName || '',
      state.view === 'time'
        ? `담은 날짜 순서로 이어진 줄입니다. 첫 순간에서 ${Math.max(0, state.pathIds.size - 1)}단계 지나온 길을 밝힙니다.`
        : `첫 순간에서 ${Math.max(0, state.pathIds.size - 1)}단계 지나온 길을 밝힙니다.`
    );
    /* #951 ⑤: 같은 뜻의 안내를 두 번 보이지 않는다 — 묶음 카드(routeStatus)가 보이는 화면에서는 카드를 남기고
    토스트는 띄우지 않는다(보드 #845와 같은 규칙). 카드가 숨는 좁은 화면에서만 토스트로 알린다. */
    syncRibbon();
    scheduleDraw();
    if (getComputedStyle($('routeStatus')).display === 'none')
      toast('첫 순간에서 이 순간까지 지나온 길을 밝혔어요.');
  }
  return {setupMobileRibbon,syncRibbonFit,syncRibbon,overview,selectCluster,originReveal,applyPathHighlight,clearSelection,selectTagCluster,selectMoment,
    syncBounds(bounds){({BOX,NETFIT}=bounds);},
    updateFirst(value){FIRST=value;},setPicker(value){mobilePicker=value;}
  };
}
