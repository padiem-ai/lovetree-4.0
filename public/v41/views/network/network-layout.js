// #1924: 지도 화면의 역할별 함수 묶음. 기존 실행 순서는 입구에서 연결한다.
function createLT56Layout({ $,state,nodes,GROUPS,CLUSTERS,TAG_CLUSTERS,canvas,dpr,syncRibbonFit,positionInitialMoment,scheduleDraw,measureTitleToggle,resetBitmap,setupMobileRibbon,paintLegend,bounds,resizeFlight,cancelFlight }) {
  // #2290 ④: 상자·배치 결과·창 크기(bounds)는 지도 공용 상태(network-state.js)의 한 그릇에 쓴다 — 그리기·입력·고르기가 같은 그릇을 읽는다.
  /* #2226: 마지막으로 그린 BOX의 기준 여백. 견줌값을 RO가 잰 날짜가 아니라 이 값 하나로 둔다 —
  그린 뒤 도구가 위치만 옮겨 가도(크기 불변) 잰 값이 그린 값과 어긋나면 다시 맞추기 위함이다.
  drawnToolbarTop은 그린 시점의 도구 줄 위자리 — 히어로 연출(.dim) 같은 도구 줄 밖의 임시 자리가
  섞인 재는 것을 가리기 위해 둔다(도구 줄이 제자리면 다시 재지 않는다). */
  let drawn = null;
  let drawnToolbarTop = null;
  const visible = (p, m = 100) => p.x > -m && p.x < bounds.vw + m && p.y > -m && p.y < bounds.vh + m;
  // #461 지도를 덮는 도구(위 머리·안내 문구·순간 고르기 줄, 왼쪽 패널, 아래 묶음 줄)를 재어 남는 상자(BOX)를 정한다.
  // 창 크기가 바뀔 때만 잰다(가만히 있을 때는 아무것도 하지 않는다 — 유휴 rAF 0).
  // #517: 머리가 두 줄로 감기는 좁은 폭에서는 머리 아래에 순간 선택 패널·안내 문구가 오게 한다 —
  // 머리의 실제 아래 끝을 --lt-picker-top으로 CSS에 넘겨 패널(top)·안내 문구(top)가 도구 줄과 겹치지 않게 한다.
  /* #2212: 판 상자(BOX)는 정수 픽셀 여백으로만 만든다. 안내 문구·머리의 아래 끝은 글꼴이 적용되는
  시점에 따라 소수점 아래에서 0.3px 남짓 다르게 재어진다. 그 소수가 그대로 상자에 들어가면 같은 판을
  '바로 바꿔서' 열었을 때와 '저장한 값을 읽어 처음' 열었을 때 점 자리가 0.27px 어긋나고 캔버스 픽셀도 달라진다.
  덮는 도구를 확실히 비키는 쪽(올림)으로 1px 단위에 맞춰, 재는 시점이 달라도 같은 상자·같은 그림이 나오게 한다.
  소수점 잡음(176.0000000001)을 177로 올리지 않도록 아주 작은 여유를 둔다. */
  const wholePx = v => Math.ceil(v - 1e-6);
  /* #2290 후속: 셸의 ＋ 단추가 지도 아래쪽을 덮지 않게, 셸이 넘긴 --lt-fab-end-space만큼 아래를 비운다(직접 연 화면에서는 0).
     값은 calc() 문자열로 오므로 실제 높이로 재어 읽는다. #2888: 안내 판 자리 계산도 같은 값을 쓴다. */
  function fabReserveHeight() {
    if (bounds.vh < 600) return 0;
    const probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;visibility:hidden;height:var(--lt-fab-end-space,0px)';
    document.documentElement.appendChild(probe);
    const h = probe.offsetHeight;
    probe.remove();
    return wholePx(h);
  }
  function measureInsets() {
    const box = el => {
      if (!el) return null;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') return null;
      const r = el.getBoundingClientRect();
      return r.width > 1 && r.height > 1 ? r : null;
    };
    const left = box(document.querySelector('.left-rail')),
      right = box(document.querySelector('.progress-rail')),
      bottom = box(document.querySelector('.mobile-ribbon'));
    // #1794 후속: 짧은 화면에서는 도구 줄을 위로 옮겼다. 아래 여백으로 빼면 그 값이 커져
    // 맞춤 상자가 무너지고 노드가 머리줄 아래로 올라간다 — 위쪽 여백에 더하고 아래는 비운다.
    const ribbonOnTop = !!bottom && bottom.top < bounds.vh * 0.5;
    const topbarBottom = box(document.querySelector('.topbar'))?.bottom;
    /* #951 ①: 위 단추 줄 아래 작은 글자('순간 N · 이어진 선 N')가 앉을 자리(4px 아래·높이 16px + 2px 숨 = 22px)를 늘 비워 둔다.
    잰 글자 높이에 기대지 않는다 — 글자가 늦게 채워지면 그때마다 판 위 여백이 달라져 같은 판이 다르게 그려졌다.
    값은 순간 고르기 줄보다 먼저 정하고(그 줄이 그 자리에 서도록), 그 뒤에 재야 재는 값이 흔들리지 않는다. */
    const pickerTop = wholePx((topbarBottom || 102) + 22);
    document.documentElement.style.setProperty('--lt-picker-top', pickerTop + 'px');
    /* #951 ⑤: 좁은 화면에서 상세 시트가 아래 묶음 단추 줄을 덮지 않게 그 줄 높이를 재어 넘긴다. */
    const sheetBase = !ribbonOnTop && bottom ? bounds.vh - bottom.top + 8 : 104;
    document.documentElement.style.setProperty(
      '--lt-sheet-bottom',
      wholePx(sheetBase + toastSheetExtra) + 'px'
    );
    /* #951 ⑥: 넓은 화면 묶음 카드·토스트는 아래 단추 줄 위에 앉는다 — 줄 위 끝(화면 아래에서부터의 높이)을 넘긴다. */
    document.documentElement.style.setProperty(
      '--lt-bottom-cover',
      wholePx(!ribbonOnTop && bottom ? bounds.vh - bottom.top : 118) + 'px'
    );
    /* #951 ⑤: 토스트가 보이는 동안 시트가 물러난 자리는 창 크기가 바뀌어도 유지한다. */ if (
      $('toast').classList.contains('show')
    )
      placeToast();

    // 순간 고르기 줄은 그 자리에 서므로 잰 위·아래를 쓰지 않고, 높이만 더해 '늘 같은' 아래 끝을 쓴다(그 줄이 늦게 붙어도 같다).
    const picker = box(document.querySelector('.lt-moment-picker'));
    /* 좁은 화면 상세 시트의 위 끝 — 순간 고르기 줄 아래에서 시작한다(줄과 겹치지 않게). */
    document.documentElement.style.setProperty(
      '--lt-sheet-top',
      wholePx(picker ? pickerTop + picker.height + 8 : 190) + 'px'
    );
    const toolbar = box(document.querySelector('.lt-screen-toolbar'));
    /* #951 ⑤: 상세 판이 실제로 차지하는 오른쪽 영역만큼 지도를 비켜 낸다. */
    const detailEl = bounds.vw > 640 ? document.querySelector('#detail.open') : null;
    const detailLeft = detailEl
      ? detailEl.offsetLeft + (detailEl.offsetParent?.getBoundingClientRect().left || 0)
      : null;
    /* #2165 ①: 넓은 화면 요약 판(.lt1359-info)이 떠 있을 때도 그 왼쪽 끝만큼 오른쪽 여백에 넣는다 —
       상세 판을 비키는 것과 같은 결로, 시간 순·이어진 길 이름표가 판 아래로 들어가지 않는다. */
    const infoRect = box(document.querySelector('.lt1359-info'));
    const infoLeft = infoRect ? infoRect.left : null;
    const tops = ['.topbar', '.hero p'].map(s => box(document.querySelector(s))).filter(Boolean);
    if (toolbar) tops.push(toolbar);
    if (ribbonOnTop) tops.push(bottom);
    const topInset = wholePx(Math.max(0, ...tops.map(r => r.bottom), picker ? pickerTop + picker.height + 4 : 0)) +
      (state.mobile ? 30 : 0);
    const bottomInset = ribbonOnTop ? 0 : wholePx(bottom ? bounds.vh - bottom.top : 0);
    // #1249: 한 줄 도구로 줄어든 아래 여백을 보완해 지도 중심이 화면 아래로 쏠리지 않게 한다.
    // 짧은 화면에서도 실제 조작 줄과 겹치지 않는 범위에서만 배치 영역을 조정한다.
    const balance = state.mobile ? wholePx(Math.min(topInset - bounds.vh * .16, bounds.vh - topInset - 152)) : 0;
    const fabReserve = fabReserveHeight();
    return {
      top: topInset,
      left: wholePx(left ? left.right : 0),
      right: wholePx(Math.max(right ? bounds.vw - right.left : 0, detailLeft == null ? 0 : bounds.vw - detailLeft, infoLeft == null ? 0 : bounds.vw - infoLeft)),
      /* #2888: ＋ 단추 자리(fabReserve)는 아래에서 이미 비워야 하는 거리다 — 아래 띠·중심 보정(balance)에 더하지 않고
         셋 중 가장 큰 값만큼 비운다. 더하던 때는 390 세로 화면에서 216px이 겹쳐 더해져 지도 상자 높이가 70px로 주저앉았고,
         그 안에 맞춘 첫 화면 점들이 가운데에 작게 뭉쳤다. 넓은 화면은 fabReserve가 0이라 값이 같다. */
      bottom: wholePx(Math.max(bottomInset, balance, fabReserve))
    };
  }
  function layoutNetwork() {
    bounds.NETFIT = LT56Model.networkLayout(LTDEMO.moments, {
      box: bounds.BOX,
      viewportWidth: bounds.vw,
      dotR: 5,
      firstR: 20,
      gap: 8,
      hubR: 9,
      edges: LTDEMO.edges,
      groups: GROUPS.map(g => g.ids)
    });
    CLUSTERS.forEach((c, i) => {
      const h = bounds.NETFIT.hubs[i];
      if (h) {
        c.x = h.x;
        c.y = h.y;
      } else if (bounds.NETFIT.fan || bounds.NETFIT.compact) {
        /* #583 부채꼴 나무: 묶음 점이 뜻하는 묶음 자리가 없다(한 고리에 펼침) — 화면 밖에 치워 점·이름표·누르기에서 치운다 */ c.x =
          -9999;
        c.y = -9999;
      }
    });
  }
  function layoutTag() {
    bounds.TAGFIT = LT56Model.tagLayout(LTDEMO.moments, {
      box: bounds.BOX,
      dotR: 5,
      firstR: 12,
      gap: 8,
      hubR: 12,
      edges: LTDEMO.edges
    });
    TAG_CLUSTERS.forEach((c, i) => {
      const h = bounds.TAGFIT.hubs?.[i];
      if (h) {
        c.x = h.x;
        c.y = h.y;
      } else if (bounds.TAGFIT.empty) {
        const p = bounds.TAGFIT.points[c.id] || { x: -9999, y: -9999 };
        c.x = -9999;
        c.y = -9999;
      }
    });
    if (bounds.TAGFIT.empty) {
      TAG_CLUSTERS.forEach(c => {
        c.x = -9999;
        c.y = -9999;
      });
    }
  }
  function layoutTime() {
    // #1273 3번: 첫 순간의 겹친 고리(반지름 약 48px)와 마지막 이름표가 화면 밖으로 나가지 않게 양끝 여백을 둔다.
    bounds.TIMEFIT = LT56Model.timeLayout(LTDEMO.moments, { box: bounds.BOX, dotR: 5, gap: 8, hubR: 9, inset: 64 });
  }
  function paintTagEmpty() {
    const el = $('tagEmpty');
    if (!el) return;
    const show = state.view === 'tag' && !!bounds.TAGFIT?.empty;
    el.hidden = !show;
    if (show && !el.dataset.wired) {
      el.dataset.wired = '1';
      const b = el.querySelector('button');
      if (b)
        b.onclick = () => {
          try {
            parent.postMessage(
              { type: globalThis.LT41_MSG.openTags, suggest: true },
              location.origin
            );
          } catch {}
          toast('태그 정리에서 제목으로 제안받을 수 있어요.');
        };
    }
    if (!show) return;
    /* #2290: 안내 판이 순간 점을 덮지 않게 윗줄 위·아래 빈자리 중 겹치지 않는 곳에 둔다. 두 자리 다 겹치면 접는다.
       #2290 후속: 검사에 이름표 상자도 함께 본다(판이 아래쪽 이름표를 덮는 경우 방지). */
    const panelH = el.offsetHeight || 152;
    const pts = nodes.filter(n => n.kind === 'moment' && Number.isFinite(n.x) && Number.isFinite(n.y)).map(n => ({ x: n.x * state.scale + state.tx, y: n.y * state.scale + state.ty, r: 8 }));
    const labelRects = (() => { try { return (typeof renderer !== 'undefined' ? (renderer.labels?.() || []) : []).map(l => l?.rect).filter(Boolean); } catch { return []; } })();
    const lineTop = pts.length ? Math.min(...pts.map(p => p.y)) : bounds.BOX.y + bounds.BOX.h / 2;
    /* #2888: 상자가 제 높이를 찾자 아래 후보 자리가 셸의 ＋ 단추(아래 12px·높이 56px·오른쪽 14px)와 겹쳤다.
       ＋ 단추와 아래 띠를 피해 견주고, 겹치면 ＋ 단추 아래 빈자리를 한 번 더 본다. */
    const fabReserve = fabReserveHeight();
    const fabRect = fabReserve > 0 ? { l: bounds.vw - 70, t: bounds.vh - fabReserve, r: bounds.vw - 14, b: bounds.vh - fabReserve + 56 } : null;
    const ribbonEl = document.querySelector('.mobile-ribbon');
    const ribbonRect = (() => {
      if (!ribbonEl) return null;
      const cs = getComputedStyle(ribbonEl);
      if (cs.display === 'none' || cs.visibility === 'hidden' || ribbonEl.hidden) return null;
      const r = ribbonEl.getBoundingClientRect();
      return r.width > 1 && r.height > 1 ? { l: r.left, t: r.top, r: r.right, b: r.bottom } : null;
    })();
    const candidates = [
      Math.round(lineTop - 56 - panelH),
      Math.min(bounds.BOX.y + bounds.BOX.h + 8, bounds.vh - panelH),
      fabRect ? Math.min(fabRect.b + 8, bounds.vh - panelH) : bounds.vh - panelH
    ];
    /* 판 상자는 바꾼 위치 변수를 바로 읽으면 옛 자리로 읽히는 경우가 있어 계산으로 잰다. */
    const mainRect = document.getElementById('mapMain')?.getBoundingClientRect();
    const panelW = el.offsetWidth || Math.min(360, Math.max(0, bounds.vw - 40));
    const panelL = mainRect ? mainRect.left + mainRect.width / 2 - panelW / 2 : (bounds.vw - panelW) / 2;
    const panelBase = mainRect ? mainRect.top : 0;
    let placed = false;
    for (const top of candidates) {
      const frameTop = Math.max(bounds.BOX.y, Math.round(top));
      el.style.setProperty('--lt-tag-empty-top', (frameTop - panelBase) + 'px');
      const rect = { l: panelL, t: frameTop, r: panelL + panelW, b: frameTop + panelH };
      const hitDot = pts.some(p => {
        const x = Math.max(rect.l, Math.min(p.x, rect.r)), y = Math.max(rect.t, Math.min(p.y, rect.b));
        return Math.hypot(p.x - x, p.y - y) < p.r;
      });
      const hitLabel = labelRects.some(r => rect.l < r.r && rect.r > r.l && rect.t < r.b && rect.b > r.t);
      const hitFab = !!fabRect && rect.l < fabRect.r && rect.r > fabRect.l && rect.t < fabRect.b && rect.b > fabRect.t;
      const hitRibbon = !!ribbonRect && rect.l < ribbonRect.r && rect.r > ribbonRect.l && rect.t < ribbonRect.b && rect.b > ribbonRect.t;
      const hit = hitDot || hitLabel || hitFab || hitRibbon;
      if (!hit) { placed = true; break; }
    }
    el.hidden = !placed;
  }
  function applyPoints(fit) {
    if (!fit) return;
    for (const n of nodes) {
      const p = fit.points[n.id];
      if (p) {
        n.x = p.x;
        n.y = p.y;
      }
    }
  }
  // #1640: 60개 이하의 전체 보기는 기존 배율 1을 유지하고, 밀집 지도만 논리 판을 축소한다.
  // #1640: 60개 이하는 기존 화면 좌표와 배율을 그대로 둔다.
  // 150~300개 밀집 지도는 확대된 논리 판을 머리줄/아래 도구 줄을 뺀 BOX 안에 맞춘다.
  function denseFit() {
    if (LTDEMO.moments.length <= 60 || !bounds.BOX) return null;
    const points = nodes.filter(n => n.kind === 'moment' && Number.isFinite(n.x) && Number.isFinite(n.y));
    if (!points.length) return null;
    const xs = points.map(n => n.x), ys = points.map(n => n.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    const margin = 12; // 축소된 점 중심이 지도 칸 테두리에 걸리지 않도록 화면 픽셀 여유 확보.
    const scale = Math.min(
      1,
      Math.max(1, bounds.BOX.w - margin * 2) / Math.max(1, maxX - minX),
      Math.max(1, bounds.BOX.h - margin * 2) / Math.max(1, maxY - minY)
    );
    return { scale, x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
  }
  // #461: 60개 이하 지도에서 쓰는 기존 전체 보기 계약은 변경하지 않는다.
  function fitView() {
    state.scale = 1;
    state.tx = 0;
    state.ty = 0;
  }
  // #2546(개정): 첫 맞춤은 배율을 키우지 않는다 — 모든 점이 영역 안에 들어오는 맞춤(scale 1, 60개 초과만 denseFit)이 기준이다.
  // 44px 간격은 점을 누르거나 잇기를 켤 때 주변을 확대해 맞추는 동작(중심으로 가기·잇기 확대)이 맡는다.
  function fitMapView() {
    fitView();
    const fit = denseFit();
    if (!fit) return;
    state.scale = fit.scale;
    state.tx = bounds.BOX.x + bounds.BOX.w / 2 - fit.x * fit.scale;
    state.ty = bounds.BOX.y + bounds.BOX.h / 2 - fit.y * fit.scale;
  }
  // #461: 비행용 전체 보기 변환은 상태를 바꾸지 않고 돌려준다.
  function fitTransform() {
    const fit = denseFit();
    if (!fit) return { scale: 1, tx: 0, ty: 0 };
    return {
      scale: fit.scale,
      tx: bounds.BOX.x + bounds.BOX.w / 2 - fit.x * fit.scale,
      ty: bounds.BOX.y + bounds.BOX.h / 2 - fit.y * fit.scale
    };
  }
  let initialPositionPending = true;
  function resize() {
    bounds.vw = innerWidth;
    bounds.vh = innerHeight;
    // 셸에서 아직 숨긴 프레임은 보이는 크기를 받은 뒤 배치한다.
    if (!bounds.vw || !bounds.vh) return;
    syncRibbonFit();
    resetBitmap(); // 너비·높이를 다시 대입하면 같은 크기여도 canvas가 비워진다.
    canvas.width = Math.round(bounds.vw * dpr);
    canvas.height = Math.round(bounds.vh * dpr);
    canvas.style.width = bounds.vw + 'px';
    canvas.style.height = bounds.vh + 'px';
    state.mobile = bounds.vw <= 640;
    // #1273 3번: 넓은 화면에서는 그림판 바깥 여백을 줄여 빈 공간을 줄인다(좁은 화면은 그대로).
    const insets = measureInsets();
    bounds.BOX = LT56Model.fitBox(bounds.vw, bounds.vh, insets, bounds.vw >= 1200 ? 8 : 16);
    drawn = insets;
    const drawnBar = document.querySelector('.lt-screen-toolbar');
    drawnToolbarTop = drawnBar ? drawnBar.getBoundingClientRect().top : null;
    layoutForView();
    paintTagEmpty();
    if (!resizeFlight()) {
      if (state.mode === 'OVERVIEW' || state.mode === 'ORIGIN_REVEAL' || (!state.selected && !state.cluster)) {
        fitMapView();
        // #2241: 꼬리표 없음 안내 판은 점 줄 위에 앉으므로 맞춤 뒤의 줄 자리로 다시 앉힌다.
        paintTagEmpty();
      } else if (state.mode === 'CLUSTER_PATH_OVERVIEW' && state.cluster) centerCluster(state.cluster);
      else if (state.selected) centerOn(state.selected, state.scale);
    }
    if (state.selected && $('detail').classList.contains('open'))
      requestAnimationFrame(() => measureTitleToggle(state.selected));
    if (initialPositionPending) {
      initialPositionPending = false;
      positionInitialMoment();
    }
    scheduleDraw();
  }
  // #366 동심원형: 첫 순간을 가운데, 단계별 바깥 원(LT56Model.concentricLayout). #461: 상자(BOX)에 맞춰 화면 좌표로 — 배율 1이 전체 보기다.
  function computeConcentric(recenter = true) {
    bounds.CONCENTRIC = LT56Model.concentricLayout(LTDEMO.moments, LTDEMO.edges, {
      box: bounds.BOX,
      nodeR: state.mobile ? 4.2 : 4.6,
      firstR: 20,
      gap: 8
    });
    for (const n of nodes) {
      const p = bounds.CONCENTRIC.points[n.id];
      if (p) {
        n.x = p.x;
        n.y = p.y;
      }
    }
    if (recenter) {
      fitMapView();
      state.mobileCluster = 0;
    }
  }
  function restoreNetworkPoints() {
    if (!bounds.NETFIT) return;
    for (const n of nodes) {
      const p = bounds.NETFIT.points[n.id];
      if (p) {
        n.x = p.x;
        n.y = p.y;
      }
    }
  }
  // 보기 전환과 크기 변경에서 지금 보이는 판의 좌표만 계산한다.
  // 자리만 현재 지도·보기 안에서 덮어쓴다. 보드의 x/y, 부모, 연결, 태그는 바꾸지 않는다.
  const placements = new Map();
  // #2622: 저장한 배치(트리 문서의 mapLayout)를 보기별 자리로 되살린다. 없으면 자동 배치 그대로다.
  function seedPlacements() {
    const view = state.view;
    if (placements.has(view) || !bounds.BOX) return;
    const entry = LTDEMO.mapLayout?.views?.[view];
    if (!entry || typeof entry !== 'object') return;
    const hubs = view === 'tag' ? TAG_CLUSTERS : view === 'network' ? CLUSTERS : [];
    const map = new Map();
    for (const n of nodes) {
      const p = entry.points?.[n.id];
      if (Array.isArray(p) && p.length === 2) map.set(n, { x: p[0], y: p[1] });
    }
    for (const h of hubs) {
      const p = entry.hubs?.[h.id];
      if (Array.isArray(p) && p.length === 2) map.set(h, { x: p[0], y: p[1] });
    }
    if (map.size) placements.set(view, map);
  }
  // 저장이 되는 보기 — 이어진 길(network)과 묶음(tag)뿐이다. 시간 순은 날짜 순서 줄이라 자리를 담지 않는다.
  const SAVED_VIEWS = ['network', 'tag'];
  // 지금 자리를 저장할 모양(비율 좌표)으로 돌려준다. 비어 있으면 null(자동 배치).
  // 이 화면에서 아직 건드리지 않은 보기의 저장 자리는 문서에 있던 값을 그대로 둔다 — 한 보기를 옮겼다고 다른 보기의 저장이 사라지지 않게.
  function layoutSnapshot() {
    const views = {};
    for (const [view, entry] of Object.entries(LTDEMO.mapLayout?.views || {})) {
      if (SAVED_VIEWS.includes(view) && !placements.has(view)) views[view] = entry;
    }
    for (const [view, map] of placements) {
      if (!SAVED_VIEWS.includes(view)) continue;
      const points = {}, hubs = {};
      for (const [n, p] of map) {
        const pair = [Math.round(p.x * 10000) / 10000, Math.round(p.y * 10000) / 10000];
        if (n.kind === 'moment') points[n.id] = pair;
        else hubs[n.id] = pair;
      }
      if (Object.keys(points).length || Object.keys(hubs).length) views[view] = { points, hubs };
    }
    return Object.keys(views).length ? { views } : null;
  }
  // 저장 응답을 받은 뒤 화면을 문서의 자리(LTDEMO.mapLayout)로 다시 맞춘다.
  function applySavedLayout() {
    placements.clear();
    layoutForView();
    scheduleDraw();
  }
  // 자동 배치로 되돌리기: 저장한 자리를 모두 지우고 자동 배치로 다시 그린다(LTDEMO.mapLayout은 null이어야 한다).
  function resetLayout() {
    applySavedLayout();
    fitMapView();
    scheduleDraw();
  }
  function showPlacements() {
    const saved = placements.get(state.view);
    if (!saved) return;
    const hubs = state.view === 'tag' ? TAG_CLUSTERS : state.view === 'network' ? CLUSTERS : [];
    for (const n of [...nodes, ...hubs]) {
      const p = saved.get(n);
      if (!p) continue;
      n.x = bounds.BOX.x + p.x * bounds.BOX.w;
      n.y = bounds.BOX.y + p.y * bounds.BOX.h;
    }
  }
  // #1096·#2786: keepView면 손으로 옮긴 뒤 화면 배율·위치를 그대로 둔다(도우미 배치는 전체 맞춤으로 다시 선다).
  function place(next, { keepView = false } = {}) {
    const view = state.view;
    const previous = placements.get(view);
    const before = { scale: state.scale, tx: state.tx, ty: state.ty };
    const saved = new Map(previous);
    for (const [node, p] of next) saved.set(node, { x: (p.x - bounds.BOX.x) / bounds.BOX.w, y: (p.y - bounds.BOX.y) / bounds.BOX.h });
    placements.set(view, saved);
    showPlacements();
    if (!keepView) fitMapView();
    scheduleDraw();
    return () => {
      if (state.view !== view || placements.get(view) !== saved) return false;
      if (previous) placements.set(view, previous);
      else placements.delete(view);
      layoutForView();
      Object.assign(state, before);
      scheduleDraw();
      return true;
    };
  }
  function layoutForView() {
    seedPlacements();
    if (state.view === 'tag') {
      layoutTag();
      applyPoints(bounds.TAGFIT);
    } else if (state.view === 'time') {
      layoutTime();
      applyPoints(bounds.TIMEFIT);
    } else if (state.view === 'concentric') {
      computeConcentric(false);
    } else {
      layoutNetwork();
      restoreNetworkPoints();
    }
    showPlacements();
  }
  /* #1921 7: 묶음 하나로 옮긴다. 부채꼴·한 판 모음 배치에는 묶음 자리(허브)가 없어 묶음 점을 화면 밖(-9999)에 치워 둔다 —
  그 자리로 옮기면 빈 화면이 됐다. 그때는 그 묶음 순간들이 차지한 범위의 가운데로 옮기고 범위가 상자에 들어오게 확대한다. */
  function centerCluster(c) {
    if (bounds.NETFIT?.hubs?.[c.index] && !bounds.NETFIT.fan && !bounds.NETFIT.compact) return centerOn(c, clusterZoom());
    const members = nodes.filter(n => n.kind === 'moment' && n.cluster === c.index);
    if (!members.length) return fitMapView();
    const xs = members.map(n => n.x),
      ys = members.map(n => n.y);
    const x0 = Math.min(...xs),
      x1 = Math.max(...xs),
      y0 = Math.min(...ys),
      y1 = Math.max(...ys);
    const pad = 48;
    const scale =
      x1 - x0 < 1 && y1 - y0 < 1
        ? 1.6
        : Math.max(1, Math.min(3, Math.min(bounds.BOX.w / (x1 - x0 + pad), bounds.BOX.h / (y1 - y0 + pad))));
    centerOn({ x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, scale);
  }
  // 묶음 하나를 상자에 꽉 차게 보는 확대(1~3배).
  function clusterZoom() {
    if (!bounds.NETFIT) return 1.5;
    return Math.max(1, Math.min(3, 0.9 * Math.min(bounds.BOX.w / bounds.NETFIT.cell.w, bounds.BOX.h / bounds.NETFIT.cell.h)));
  }
  // 보기 방식은 이 기기에 기억한다(저장소가 막혀도 화면은 그대로 동작).
  const VIEW_KEY = 'lt41.network.view';
  const normView = v =>
    v === 'concentric' ? 'tag' : v === 'tag' ? 'tag' : v === 'time' ? 'time' : 'network';
  const readStoredView = () => {
    if (LTDEMO.visitReadOnly) return 'network';
    try {
      return normView(localStorage.getItem(VIEW_KEY));
    } catch (e) {
      return 'network';
    }
  };
  const storeView = v => {
    if (LTDEMO.visitReadOnly) return;
    try {
      localStorage.setItem(VIEW_KEY, normView(v));
    } catch (e) {}
  };
  function paintViewButtons() {
    $('viewNet')?.setAttribute('aria-pressed', String(state.view === 'network'));
    $('viewConc')?.setAttribute('aria-pressed', String(state.view === 'tag'));
    $('viewGraph')?.setAttribute('aria-pressed', String(state.view === 'time'));
  }
  /* 보고마다 머리줄 설명 한 문장 — 이어진 길·묶음·시간 순만 다르다.
     #2509(대표 결정 12-10): 이어진 길은 묶음 사이 선을 대표 선만 그리므로 그 사실과 길을 보는 방법을 알린다(사전 map.heroNetwork).
     사전이 아직 안 붙은 첫 그림(모듈보다 먼저 도는 일반 스크립트)에서는 같은 한국어 문장을 쓴다. */
  const HERO_KEYS = { network: 'map.heroNetwork' };
  const HERO_LINES = {
    network: '묶음 사이는 대표 선만 보여요. 순간을 누르면 지나온 길이 모두 보여요.',
    tag: '같은 가수·노래·무대 태그끼리 모아 보는 지도예요',
    time: '담은 날짜 순서대로 보는 지도예요'
  };
  const HERO_TEXT = { tag: 'map.heroTag', time: 'map.heroTime' };
  const heroText = (view) => { const key = HERO_TEXT[view], text = key ? globalThis.LT41_I18N?.t?.(key) : ''; return text && text !== key ? text : HERO_LINES[view]; };
  function heroLine(view) {
    const key = HERO_KEYS[view] || HERO_TEXT[view];
    const text = key ? globalThis.LT41_I18N?.t?.(key) : '';
    return text && text !== key ? text : HERO_LINES[view];
  }
  function paintHero() {
    const p = document.querySelector('.hero p');
    // #1285 4번: 시간 순에서는 가운데 줄에서 떨어진 '여기서 시작'을 제목 줄로 옮긴다.
    if (p) p.textContent = state.view === 'time'
      ? (globalThis.LT41_I18N?.t?.('map.heroTimeStart') || `여기서 시작 · ${HERO_LINES.time}`)
      : (heroLine(state.view) || heroLine('network'));
  }
  /* #2509: 사전 모듈이 붙은 뒤(load)·언어를 바꾼 뒤 안내 줄을 다시 쓴다. 글이 바뀌어 줄 수가 달라지면 지도 상자를 다시 잰다(안내 줄 아래 끝이 위 여백이다). */
  function repaintHero() {
    const p = document.querySelector('.hero p'), before = p?.textContent;
    paintHero();
    if (p && p.textContent !== before) resize();
  }
  addEventListener('load', () => { repaintHero(); globalThis.LT41_I18N?.onLangChange?.(repaintHero); }, { once: true });
  /* #2165 재생 단추 이름 통일(지도·보드 공용 키 map.playFromStart/map.playFromHere): 위쪽은 처음부터, 상세는 그 순간부터.
     사전이 아직 안 붙은 첫 그림에서는 HTML의 같은 한국어 이름을 그대로 둔다(heroLine 결). */
  function playName(key, fallback) {
    const text = globalThis.LT41_I18N?.t?.(key);
    return text && text !== key ? text : fallback;
  }
  function repaintPlay() {
    const top = $('mapPlayBtn');
    if (top) {
      const name = playName('map.playFromStart', '▶ 처음부터 이어 보기');
      top.textContent = name;
      top.setAttribute('aria-label', playName('map.playFromStartAria', '처음부터 이어 보기 — 첫 순간부터 지나온 길을 재생합니다'));
    }
    const from = $('cinemaFromMoment');
    if (from) {
      const name = playName('map.playFromHere', '▶ 여기부터 이어 보기');
      from.textContent = name;
      const aria = playName('map.playFromHereAria', '여기부터 이어 보기 — 이 순간부터 이어진 길을 재생합니다');
      from.setAttribute('aria-label', aria);
      from.dataset.ltTip = aria;
    }
  }
  addEventListener('load', () => { repaintPlay(); globalThis.LT41_I18N?.onLangChange?.(repaintPlay); }, { once: true });
  function setView(v) {
    v = normView(v);
    if (state.view === v) return;
    cancelFlight();
    // 날아가며 보기의 금색 길은 그 보기의 선 위에만 뜻이 있다 — 보기를 바꾸면 지운다.
    state.flightTrail = new Set();
    state.flightLit = null;
    state.view = v;
    storeView(v);
    document.body.dataset.ltView = v;
    state.selected = null;
    state.cluster = null;
    state.revealEdges.clear();
    state.pathIds = new Set();
    state.pathEdges = new Set();
    $('detail')?.classList.remove('open');
    $('routeStatus')?.classList.remove('show');
    if (bounds.BOX) layoutForView();
    fitMapView();
    state.mobileCluster = 0;
    paintViewButtons();
    paintHero();
    paintLegend();
    /* #2888: 아래 띠를 먼저 정리한다 — 뒤에 정리하면 묶음 보기로 바꿀 때 옛 띠를 안내 판 자리로 보고 판을 접어
       보기 전환 안내 띠를 띄우게 된다(띠가 판을 덮는다). */
    setupMobileRibbon();
    paintTagEmpty();
    scheduleDraw();
    // #2290 후속: 안내 판이 떠 있으면 보기 전환 안내 띠를 띄우지 않는다(판 문구가 같은 안내를 하고, 띠가 판 글자를 덮는다).
    if (v !== 'tag' || $('tagEmpty')?.hidden !== false)
      toast(
        v === 'tag'
          ? (globalThis.LT41_I18N?.t?.('map.viewTagToast') || '묶음 보기 — 같은 태그끼리 거품으로 모읍니다.')
          : v === 'time'
            ? (globalThis.LT41_I18N?.t?.('map.viewTimeToast') || '시간 순 보기 — 담은 날짜 순서 줄을 봅니다.')
            : (globalThis.LT41_I18N?.t?.('map.viewNetworkToast') || '이어진 길 보기 — 첫 순간에서 이어진 가지를 봅니다.')
      );
  }
  // 확대해서 한 점을 지도 상자 가운데로. 배율은 전체 보기(1) 기준 배수다.
  function centerOn(n, scale) {
    state.scale = scale || 1.6;
    state.tx = bounds.BOX.x + bounds.BOX.w / 2 - n.x * state.scale;
    state.ty = bounds.BOX.y + bounds.BOX.h / 2 - n.y * state.scale;
    document.querySelector('.hero').classList.add('dim');
    scheduleDraw();
  }
  function showRouteStatus(title, text) {
    $('routeStatusTitle').textContent = title;
    $('routeStatusText').textContent = text;
    $('routeStatus').classList.add('show');
    placeToast();
  }
  /* #951 ⑤: 좁은 화면 토스트 자리 — 아래 묶음 단추 줄 바로 위(위 단추 줄·순간 고르기 줄을 덮지 않는다).
   시트가 열려 있으면 시트 아래 끝이 토스트 높이+8만큼 물러나 자리를 만든다(시트 위 끝은 그대로).
   경로 갈림 판이 열려 있으면 그 판 위로 올린다. 넓은 화면은 아래 가운데 그대로. */
  let toastSheetExtra = 0;
  function sheetBottomBase() {
    const r = document.querySelector('.mobile-ribbon');
    const b = r && getComputedStyle(r).display !== 'none' ? r.getBoundingClientRect() : null;
    return b ? bounds.vh - b.top + 8 : 104;
  }
  function placeToast() {
    const el = $('toast');
    const on = el.classList.contains('show');
    if (!state.mobile) {
      /* #951 ⑥: 넓은 화면 토스트는 아래 단추 줄 위 — 묶음 카드가 보이면 그 카드 위(겹침 0). */
      el.style.top = '';
      const rb = document.querySelector('.mobile-ribbon'),
        r = rb && getComputedStyle(rb).display !== 'none' ? rb.getBoundingClientRect() : null;
      const card = $('routeStatus'),
        cardOn = card.classList.contains('show') && getComputedStyle(card).display !== 'none';
      el.style.bottom =
        (cardOn ? bounds.vh - card.getBoundingClientRect().top + 8 : r ? bounds.vh - r.top + 8 : 80) + 'px';
      toastSheetExtra = 0;
      return;
    }
    el.style.top = 'auto';
    const base = sheetBottomBase(),
      chooser = $('branchChooser'),
      chooserOpen = chooser.classList.contains('open');
    el.style.bottom =
      (on && chooserOpen ? Math.max(base, bounds.vh - chooser.getBoundingClientRect().top + 8) : base) +
      'px';
    const extra =
      on && !chooserOpen && document.querySelector('#detail.open') ? el.offsetHeight + 8 : 0;
    if (extra !== toastSheetExtra) {
      toastSheetExtra = extra;
      document.documentElement.style.setProperty(
        '--lt-sheet-bottom',
        (base + extra).toFixed(0) + 'px'
      );
    }
  }
  function toast(t) {
    const el = $('toast');
    el.textContent = t;
    el.classList.add('show');
    clearTimeout(toast.t);
    placeToast();
    toast.t = setTimeout(() => {
      el.classList.remove('show');
      placeToast();
    }, 2300);
  }
  function readBounds(){return {BOX:bounds.BOX,NETFIT:bounds.NETFIT,CONCENTRIC:bounds.CONCENTRIC,TAGFIT:bounds.TAGFIT,TIMEFIT:bounds.TIMEFIT,vw:bounds.vw,vh:bounds.vh};}
  return {place,clearPlaces:()=>placements.clear(),layoutSnapshot,applySavedLayout,resetLayout,seedPlacements,measureInsets,denseFit,fitMapView,fitTransform,resize,layoutForView,centerCluster,centerOn,readStoredView,paintViewButtons,paintHero,setView,paintTagEmpty,visible,showRouteStatus,toast,readBounds,drawnInsets:()=>drawn,drawnToolbarTop:()=>drawnToolbarTop};
}
