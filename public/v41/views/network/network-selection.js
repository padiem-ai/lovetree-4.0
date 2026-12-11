// #1924: 지도 화면의 역할별 함수 묶음. 기존 실행 순서는 입구에서 연결한다.
function createLT56Selection({ $,state,edges,byId,nodes,CLUSTERS,TAG_CLUSTERS,TAG_INDEX,initialFirst,initialPicker,initialBounds,setMode,dateText,groupLabel,clusterChip,pathSequenceForNode,originRevealEdges,scheduleDraw,fitMapView,paintTagEmpty,centerOn,centerCluster,cancelPlayback,hideBranchChooser,showRouteStatus,toast,paintDetail,resize,draw }) {
  let FIRST=initialFirst,mobilePicker=initialPicker;
  let {BOX,NETFIT}=initialBounds;
  // 지도 안쪽 글: 사전(map.*)으로 그리고, 사전이 없으면 같은 한국어 문장을 쓴다(#2570 결).
  const tx = (key, vars, fallback) => { const s = globalThis.LT41_I18N?.t?.(key, vars); return s && s !== key ? s : fallback; };
  const GROUP_NAME_KEYS = { '감정 없음': 'map.group.noEmotion', '여러 감정': 'map.group.mixed', '기억': 'map.group.memories', '아직 묶음에 안 든': 'map.group.ungrouped', '설렘': 'map.emotion.excited', '위로': 'map.emotion.comfort', '벅참': 'map.emotion.overwhelmed', '그리움': 'map.emotion.longing', '고마움': 'map.emotion.grateful', '즐거움': 'map.emotion.joy', '몰입': 'map.emotion.focus', '호기심': 'map.emotion.curious', '애정': 'map.emotion.love', '기대': 'map.emotion.expectation', '끌림': 'map.emotion.drawn', '잔상': 'map.emotion.lingering', '따뜻함': 'map.emotion.warmth' };
  const TAG_KIND_KEYS = { '무대': 'map.tagKind.stage', '노래': 'map.tagKind.song', '멤버': 'map.tagKind.member', '가수': 'map.tagKind.artist' };
  const groupName = name => {
    const v = String(name || '');
    if (!v || globalThis.LT41_I18N?.getLang?.() !== 'en') return v;
    if (GROUP_NAME_KEYS[v]) return tx(GROUP_NAME_KEYS[v], null, v);
    let m;
    const monthText = (y, mo) => new Date(Date.UTC(Number(y), Number(mo) - 1, 1)).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }) + ' ' + y;
    if ((m = /^(\d{4})년 (\d{1,2})월$/.exec(v))) return monthText(m[1], m[2]);
    if ((m = /^(\d{4})년 (\d{1,2})–(\d{1,2})월$/.exec(v))) return monthText(m[1], m[2]).replace(' ' + m[1], '') + '–' + monthText(m[1], m[3]);
    if ((m = /^(\d{4})년 (\d{1,2})월 – (\d{4})년 (\d{1,2})월$/.exec(v))) return monthText(m[1], m[2]) + ' – ' + monthText(m[3], m[4]);
    if ((m = /^(.+)부터 (\d+)개$/.exec(v))) return tx('map.group.fromCount', { head: m[1], count: m[2], more: Number(m[2]) - 1 }, v);
    if ((m = /^순간 (.+)$/.exec(v))) return tx('map.group.momentRange', { range: m[1] }, v);
    if ((m = /^(무대|노래|멤버|가수) (.+)$/.exec(v))) return tx(TAG_KIND_KEYS[m[1]], null, m[1]) + ' ' + m[2];
    return v;
  };
  function setupMobileRibbon() {
    const r = $('mobileRibbon');
    if (!r) return;
    r.innerHTML = '';
    if (state.view === 'tag') {
      TAG_CLUSTERS.filter(c => !c.shelf).forEach(c => {
        const b = document.createElement('button');
        const full = tx('map.groupFull', { n: TAG_CLUSTERS.indexOf(c) + 1, name: groupName(c.name), count: c.count }, `${TAG_CLUSTERS.indexOf(c) + 1}묶음 · ${c.name} · ${c.count}개`);
        b.textContent = tx('map.groupShort', { n: TAG_CLUSTERS.indexOf(c) + 1, name: groupName(c.name) }, `${TAG_CLUSTERS.indexOf(c) + 1}묶음 · ${c.name}`);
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
      more.setAttribute('aria-label', tx('map.moreGroupsAria', null, '묶음 선택'));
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
      r.appendChild(more);
      r.appendChild(groups);
      for (const chip of chips) {
        chip.addEventListener('click', () => {
          close();
          if (more.getClientRects().length) more.focus();
        });
      }
    }
    syncRibbon();
    syncRibbonFit();
    // #2290: 글꼴이 늦게 도착하면 단추 너비가 달라질 수 있어 한 번 더 맞춘다.
    try { document.fonts?.ready?.then(() => syncRibbonFit())?.catch(() => {}); } catch {}
    try {
      if (!r.dataset.fontFitWired) {
        r.dataset.fontFitWired = '1';
        document.fonts?.addEventListener?.('loadingdone', () => syncRibbonFit());
      }
    } catch {}
  }
  // #2241: 아래 줄에는 묶음 단추만 남는다. 단추가 하나도 없으면(시간 순·작은 그물형·꼬리표 없는 묶음) 빈 알약 판이 남지 않게 줄째 접는다.
  // 전체 맞춤은 위 도구 줄의 ⤢(좁은 화면은 … 메뉴) 한 곳이 맡는다.
  // #2290: 아래 줄에는 들어가는 단추까지만 보인다. 넘치는 단추만 … 메뉴로 접고, … 단추를 쓰지 않는 화면에서는 전부 줄에 둔다.
  function fitRibbon() {
    const rib = $('mobileRibbon');
    if (!rib) return;
    const more = rib.querySelector('.ribbon-more'), groups = rib.querySelector('.ribbon-groups');
    const chips = [...rib.querySelectorAll('button[data-i]')];
    if (!more || !groups || !chips.length) return;
    const narrow = matchMedia('(max-width: 640px)').matches && !matchMedia('(max-height: 480px)').matches;
    if (!narrow) {
      chips.forEach(ch => rib.insertBefore(ch, more));
      more.hidden = true;
      groups.classList.remove('is-open');
      more.setAttribute('aria-expanded', 'false');
      return;
    }
    more.hidden = false;
    chips.forEach(ch => rib.insertBefore(ch, more));
    const cs = getComputedStyle(rib);
    const avail = rib.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0) - (parseFloat(cs.borderLeftWidth) || 0) - (parseFloat(cs.borderRightWidth) || 0);
    const gap = parseFloat(cs.columnGap || cs.gap) || 4;
    const moreW = more.offsetWidth || 44;
    let used = 0, visible = 0;
    for (let i = 0; i < chips.length; i++) {
      const need = chips[i].offsetWidth + (visible ? gap : 0);
      /* #2290 후속: 첫 단추는 더보기 폭을 빼지 않고 들어가는지만 본다 — 아래 줄이 '…'만 남아 무엇인지 알 수 없게 하지 않는다. */
      const reserve = i < chips.length - 1 && visible ? moreW + gap : 0;
      if (used + need + reserve <= avail) { used += need; visible++; } else break;
    }
    chips.slice(visible).forEach(ch => groups.appendChild(ch));
    // #2290: 글꼴 차이로 줄이 넘치면 보이는 단추를 줄여 넘침을 없앤다(단, 마지막 하나는 남긴다).
    let guard = 0;
    while (rib.scrollWidth > rib.clientWidth + 1 && guard++ < chips.length && rib.querySelectorAll(':scope > button[data-i]').length > 1) {
      const lastVisible = rib.querySelector(':scope > button[data-i]:last-of-type') || [...rib.querySelectorAll(':scope > button[data-i]')].pop();
      if (!lastVisible) break;
      groups.appendChild(lastVisible);
    }
    more.hidden = !groups.querySelector('button[data-i]');
    if (!groups.querySelector('button')) { groups.classList.remove('is-open'); more.setAttribute('aria-expanded', 'false'); }
  }
  function syncRibbonFit() {
    const rib = $('mobileRibbon');
    if (!rib) return;
    if (rib.querySelector('button[data-i]')) { rib.hidden = false; fitRibbon(); }
    const more = rib.querySelector('.ribbon-more');
    const hasVisible = !!rib.querySelector(':scope > button[data-i]') || (!!more && !more.hidden && getComputedStyle(more).display !== 'none');
    rib.hidden = !hasVisible;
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
          ? tx('map.hintTapMoment', null, '순간을 눌러 보세요.')
          : state.mobile
            ? tx('map.hintFirstBelow', null, '첫 순간이나 아래 묶음을 눌러 보세요.')
            : tx('map.hintFirstGroup', null, '첫 순간이나 묶음을 눌러 보세요.')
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
        ? tx('map.groupLines', null, '이 묶음의 순간과 묶음 안에서 이어진 선을 보여 줘요.')
        : tx('map.groupNoLines', null, '이 묶음의 순간을 밝혀 보여 줘요. 서로 이어진 선은 아직 없어요.')
    );
    syncRibbon();
    scheduleDraw();
    toast(tx('map.groupViewing', { name: groupLabel(c.index) }, `${groupLabel(c.index)} 묶음을 봅니다.`));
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
      tx('map.originTitle', null, '첫 순간 · 01 / 02 / 03 전체 분기'),
      tx('map.originBody', null, '처음 마음이 움직인 순간에서 시작해 세 주요 경로군이 어디로 퍼졌는지 동시에 보여줍니다.')
    );
    scheduleDraw();
    toast(tx('map.originToast', null, '첫 순간에서 01·02·03 주요 성장 경로가 함께 펼쳐집니다.'));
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
      tx('map.groupShort', { n: c.index + 1, name: groupName(c.name) }, `${c.index + 1}묶음 · ${c.name}`),
      state.revealEdges.size
        ? tx('map.groupLines', null, '이 묶음의 순간과 묶음 안에서 이어진 선을 보여 줘요.')
        : tx('map.groupNoLines', null, '이 묶음의 순간을 밝혀 보여 줘요. 서로 이어진 선은 아직 없어요.')
    );
    syncRibbon();
    scheduleDraw();
    toast(tx('map.groupViewing', { name: tx('map.groupShort', { n: c.index + 1, name: groupName(c.name) }, `${c.index + 1}묶음 · ${c.name}`) }, `${c.index + 1}묶음 · ${c.name} 묶음을 봅니다.`));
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
      groupName(tagName || ''),
      state.view === 'time'
        ? tx('map.pathTimeInfo', { step: Math.max(0, state.pathIds.size - 1) }, `담은 날짜 순서로 이어진 줄입니다. 첫 순간에서 ${Math.max(0, state.pathIds.size - 1)}단계 지나온 길을 밝힙니다.`)
        : tx('map.pathInfo', { step: Math.max(0, state.pathIds.size - 1) }, `첫 순간에서 ${Math.max(0, state.pathIds.size - 1)}단계 지나온 길을 밝힙니다.`)
    );
    /* #951 ⑤: 같은 뜻의 안내를 두 번 보이지 않는다 — 묶음 카드(routeStatus)가 보이는 화면에서는 카드를 남기고
    토스트는 띄우지 않는다(보드 #845와 같은 규칙). 카드가 숨는 좁은 화면에서만 토스트로 알린다. */
    syncRibbon();
    scheduleDraw();
    if (getComputedStyle($('routeStatus')).display === 'none')
      toast(tx('map.pathLitToast', null, '첫 순간에서 이 순간까지 지나온 길을 밝혔어요.'));
  }
  return {setupMobileRibbon,syncRibbonFit,syncRibbon,overview,selectCluster,originReveal,applyPathHighlight,clearSelection,selectTagCluster,selectMoment,
    syncBounds(bounds){({BOX,NETFIT}=bounds);},
    updateFirst(value){FIRST=value;},setPicker(value){mobilePicker=value;}
  };
}
