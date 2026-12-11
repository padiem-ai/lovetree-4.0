// #1924: 지도 화면의 역할별 함수 묶음. 기존 실행 순서는 입구에서 연결한다.
function createLT56Render({ $,state,ctx,dpr,reduced,edges,byId,nodes,anchors,CLUSTERS,TAG_CLUSTERS,TAG_INDEX,BRANCH,pathById,initialBounds,w2s,s2w,visible,paint,paintAlpha,colorOf,readPlate,PALETTE,hexRgb,rgba,clamp,autoTitleOf,scheduleDraw,overlay=null }) {
  let {BOX,NETFIT,CONCENTRIC,TAGFIT,TIMEFIT,vw,vh}=initialBounds;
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
  let awaitingFirstMap = true, nodeOnBitmap = false;
  // #461 누르는 범위는 화면 px로 잰다(배치가 화면 좌표라 확대해도 묶음 점이 옆 순간을 가로채지 않게).
  function hitTest(sx, sy) {
    const w = s2w(sx, sy);
    let best = null,
      bd = Infinity;
    const hubs = state.view === 'tag' ? TAG_CLUSTERS : state.view === 'network' ? CLUSTERS : [];
    for (const n of [...nodes, ...anchors, ...hubs]) {
      if (!shouldDrawNode(n)) continue;
      const hub = hubs.includes(n),
        d = Math.hypot(w.x - n.x, w.y - n.y) * state.scale,
        // #2165 ⑤: 순간 점의 누름 반지름은 최소 22px(지름 44px)로 넓힌다. 고르는 점은 아래에서 가장 가까운 점 하나만 고르므로(bd 비교) 겹치는 누름 영역에서도 각 점의 중심은 자기 점이 선택된다.
        hit = hub ? 16 : n.kind === 'anchor' ? 18 : Math.max(22, dotRadius(n) + 6);
      if (d < hit && d < bd) {
        best = n;
        bd = d;
      }
    }
    return best;
  }
  // #461 점 반지름 한 곳: 그리기·누르기·측정이 같은 값을 쓴다. 배치가 정한 반지름(dotR)에 확대를 조금만(최대 1.6배) 따른다.
  function dotRadius(n) {
    if (n.kind !== 'moment') return Math.max(1.5, n.r * state.scale);
    const base =
      state.view === 'tag'
        ? TAGFIT?.dotR || 5
        : state.view === 'time'
          ? TIMEFIT?.dotR || 5
          : state.view === 'concentric'
            ? CONCENTRIC?.dotR || 4.5
            : NETFIT?.dotR || 5;
    const zoom = Math.max(0.6, Math.min(1.6, state.scale));
    const timeDots = state.view === 'time' || (state.view === 'tag' && TAGFIT?.empty);
    let r = base * zoom;
    if (n.first) r = timeDots ? r * 1.5 : state.view === 'network' && NETFIT?.fan ? r * 1.5 : Math.max(r * 1.5, 6);
    if (state.selected?.id === n.id || state.play?.currentId === n.id) r += 2 * zoom;
    return r;
  }
  // 이름표 배치 반지름: 날아가며 보기 도착 원(큰 썸네일) 안에는 이름표를 얹지 않는다 — 원 바깥에 자리를 잡는다.
  function labelR(n) {
    const arrived = state.flight?.arrived === n && !state.flight.leg && state.flight.thumb ? state.flight.thumb / 2 : 0;
    return Math.max(dotRadius(n), arrived) + (n.first ? 9 : 0);
  }
  function shouldDrawNode(n) {
    if (state.view === 'tag' || state.view === 'time')
      return (
        n.kind === 'moment' ||
        TAG_CLUSTERS.includes(n) ||
        (n.kind === 'cluster' && state.view === 'tag')
      );
    if (state.view === 'concentric') return n.kind === 'moment';
    if (!state.mobile) return true;
    if (n.kind === 'cluster')
      return (
        state.mode === 'OVERVIEW' ||
        state.mode === 'ORIGIN_REVEAL' ||
        state.mode === 'CLUSTER_PATH_OVERVIEW' ||
        n.index === state.mobileCluster
      );
    if (state.mode === 'OVERVIEW') return true;
    if (state.mode === 'ORIGIN_REVEAL')
      return n.first || (n.cluster <= 2 && n.level <= 0) || (n.kind === 'anchor' && n.cluster <= 2);
    if (
      state.mode === 'MOMENT_FOCUS' &&
      edges.some(
        e =>
          (e.a === state.selected?.id && e.b === n.id) ||
          (e.b === state.selected?.id && e.a === n.id)
      )
    )
      return true;
    if (['CLUSTER_PATH_OVERVIEW', 'MOMENT_FOCUS', 'PATH_PLAYBACK'].includes(state.mode))
      return n.cluster === state.mobileCluster && (n.level <= 1 || state.selected?.id === n.id);
    return false;
  }
  function edgeSelected(e) {
    if (state.play?.active)
      return state.trail.has(e.id) || state.preview.has(e.id) || state.animEdge?.id === e.id;
    if (state.mode === 'ORIGIN_REVEAL') return state.revealEdges.has(e.id);
    if (state.mode === 'CLUSTER_PATH_OVERVIEW') return state.revealEdges.has(e.id);
    if (state.mode === 'MOMENT_FOCUS') return state.revealEdges.has(e.id);
    return false;
  }
  function edgeAlpha(e) {
    if (state.view === 'time') return 0;
    if (state.view === 'tag')
      return state.mode === 'MOMENT_FOCUS'
        ? state.pathEdges.has(e.id)
          ? LT56Model.pathEmphasis.lit
          : LT56Model.pathEmphasis.dim
        : e.kind === 'parent'
          ? 0.75
          : 0.3;
    if (state.view === 'concentric')
      return state.mode === 'MOMENT_FOCUS'
        ? state.pathEdges.has(e.id)
          ? LT56Model.pathEmphasis.lit
          : LT56Model.pathEmphasis.dim
        : e.kind === 'parent'
          ? 0.55
          : 0.16;
    if (state.play?.active) {
      if (state.animEdge?.id === e.id) return 1;
      if (state.trail.has(e.id)) return 0.82;
      if (state.preview.has(e.id)) return 0.26;
      return 0.035;
    }
    if (state.mode === 'ORIGIN_REVEAL')
      return state.revealEdges.has(e.id) ? (e.kind === 'origin' ? 1 : 0.8) : 0.07;
    if (state.mode === 'CLUSTER_PATH_OVERVIEW')
      return state.revealEdges.has(e.id)
        ? ['parent', 'related', 'primary', 'secondary'].includes(e.kind)
          ? 0.86
          : 0.48
        : 0.055;
    if (state.mode === 'MOMENT_FOCUS')
      return state.pathEdges.has(e.id) ? LT56Model.pathEmphasis.lit : LT56Model.pathEmphasis.dim;
    if (state.mode === 'OVERVIEW' && ['parent', 'related'].includes(e.kind)) return 0.68;
    if (state.mode === 'OVERVIEW')
      return e.kind === 'cross'
        ? 0.035
        : e.kind === 'support'
          ? 0.055
          : e.kind === 'bridge' || e.kind === 'bridgeSecondary'
            ? 0.14
            : 0.12;
    return 0.1;
  }
  function nodeAlpha(n) {
    if (state.view === 'tag' || state.view === 'time') {
      if (n.first) return 1;
      if (state.mode === 'MOMENT_FOCUS')
        return state.pathIds.has(n.id)
          ? LT56Model.pathEmphasis.litNode
          : LT56Model.pathEmphasis.dimNode;
      return 0.9;
    }
    if (state.view === 'concentric') {
      if (n.first) return 1;
      if (state.mode === 'MOMENT_FOCUS')
        return state.pathIds.has(n.id)
          ? LT56Model.pathEmphasis.litNode
          : LT56Model.pathEmphasis.dimNode;
      return 0.85;
    }
    if (state.play?.active) {
      if (state.play.currentId === n.id) return 1;
      if (state.play.seq?.includes(n.id)) return 0.72;
      if (n.cluster === state.mobileCluster) return 0.18;
      return 0.07;
    }
    if (state.mode === 'ORIGIN_REVEAL') {
      if (n.first) return 1;
      if (n.kind === 'cluster' && n.index <= 2) return 0.95;
      if (n.cluster <= 2 && n.level <= 1) return 0.76;
      return 0.12;
    }
    if (state.mode === 'CLUSTER_PATH_OVERVIEW')
      return n.cluster === state.mobileCluster ? 0.9 : 0.13;
    if (state.mode === 'MOMENT_FOCUS') {
      if (n.first) return 1;
      if (state.pathIds.has(n.id)) return LT56Model.pathEmphasis.litNode;
      return LT56Model.pathEmphasis.dimNode;
    }
    return n.level === 2 ? 0.42 : 0.76;
  }
  // #2509: 이어진 길 보기에서 서로 다른 묶음을 잇는 선(부모·관련)인가. 그물 배치가 대표 선(bridgeKeep)을 정했을 때만 따진다.
  // 날아가며 보기(#2290) 중에는 따지지 않는다 — 카메라가 원래 곡선을 따라 움직이므로 선도 원래대로 다 그린다.
  function isBridgeLine(e) {
    if (state.flight || state.view !== 'network' || !NETFIT?.bridgeKeep || (e.kind !== 'parent' && e.kind !== 'related')) return false;
    const a = byId[e.a], b = byId[e.b];
    return !!a && !!b && a.cluster !== b.cluster;
  }
  // #2509: 묶음 사이 선은 묶음 쌍마다 대표 선 하나만 늘 그린다. 나머지는 고른 순간의 길·묶음 보기·이어 보기에 든 선일 때만
  // 그린다(거미줄처럼 묶음을 가로지르던 선을 줄인다). 그리지 않는 선은 누르기·이름표 피하기에서도 빠진다.
  function edgeShown(e) {
    if (!isBridgeLine(e) || NETFIT.bridgeKeep.has(e.a + '>' + e.b)) return true;
    if (state.pathEdges.has(e.id)) return true;
    if (state.play?.active) return edgeSelected(e);
    return (state.mode === 'CLUSTER_PATH_OVERVIEW' || state.mode === 'MOMENT_FOCUS') && state.revealEdges.has(e.id);
  }
  function bezierGeometry(a, b, e) {
    return LT56Model.bezierGeometry(w2s(a.x, a.y), w2s(b.x, b.y), isBridgeLine(e) ? 'bridge' : e.kind);
  }
  function pointBezier(g, t) {
    const u = 1 - t;
    return {
      x: u * u * u * g.A.x + 3 * u * u * t * g.cp1.x + 3 * u * t * t * g.cp2.x + t * t * t * g.B.x,
      y: u * u * u * g.A.y + 3 * u * u * t * g.cp1.y + 3 * u * t * t * g.cp2.y + t * t * t * g.B.y
    };
  }
  function drawBezier(g, t = 1) {
    ctx.beginPath();
    let p = g.A;
    ctx.moveTo(p.x, p.y);
    const steps = Math.max(8, Math.floor(24 * t));
    for (let i = 1; i <= steps; i++) {
      const q = pointBezier(g, (t * i) / steps);
      ctx.lineTo(q.x, q.y);
      DRAWN_EDGE_SEGMENTS.push({ a: p, b: q, pad: 2 + ctx.lineWidth / 2 });
      p = q;
    }
    ctx.stroke();
  }
  function revealFactor(e) {
    if (!state.revealEdges.has(e.id) || state.revealStart === 0 || reduced) return 1;
    const elapsed = performance.now() - state.revealStart;
    let order = 0;
    if (e.kind === 'origin') order = (e.originGroup || 1) - 1;
    else order = Math.min(8, e.order || 0) + 2 + (e.cluster || 0) * 0.2;
    return clamp((elapsed - order * 95) / 620, 0, 1);
  }
  // 선택한 길은 묶음색·후광으로, 나머지는 중성색으로 구분한다. 투명도를 낮춰 대비를 잃지 않게 한다.
  function drawEdge(e) {
    const a = byId[e.a],
      b = byId[e.b];
    if (!a || !b) return;
    if (state.view === 'time') return;
    if (
      (state.view === 'tag' || state.view === 'concentric') &&
      e.kind !== 'parent' &&
      e.kind !== 'related'
    )
      return;
    if (state.mobile) {
      if (state.mode === 'ORIGIN_REVEAL' && !(e.cluster <= 2 || e.kind === 'origin')) return;
      /* #601 묶음 보기(좁은 화면): 묶음 안에서 실제 이어진 선만 그린다 — 묶음에 닿는 다른 선까지
종이 판의 알파 하한(.95)으로 끄집어내면 지도가 회색보가 되어 이름표를 읽을 수 없다(대비 시험 실측). */ if (
        state.view === 'network' &&
        state.mode === 'CLUSTER_PATH_OVERVIEW' &&
        !(state.revealEdges.has(e.id) || e.kind === 'origin')
      )
        return;
      if (
        state.view === 'network' &&
        ['MOMENT_FOCUS', 'PATH_PLAYBACK'].includes(state.mode) &&
        e.cluster !== state.mobileCluster &&
        byId[e.b]?.cluster !== state.mobileCluster &&
        e.kind !== 'origin'
      )
        return;
      if (
        state.mode === 'OVERVIEW' &&
        !['parent', 'related', 'bridge', 'bridgeSecondary', 'origin'].includes(e.kind)
      )
        return;
    }
    if (!edgeShown(e)) return;
    const A = w2s(a.x, a.y),
      B = w2s(b.x, b.y);
    if (!visible(A, 220) && !visible(B, 220)) return;
    const rawAlpha = edgeAlpha(e),
      al = paintAlpha(rawAlpha, 'edge-alpha-min');
    if (state.mobile && al < 0.05) return;
    const selected = edgeSelected(e),
      baseColor =
        state.mode !== 'OVERVIEW' && rawAlpha < 0.5
          ? paint('context')
          : selected
            ? e.kind === 'origin'
              ? PALETTE()[Math.max(0, (e.originGroup || 1) - 1)]
              : colorOf(a)
            : e.kind === 'related'
              ? paint('related')
              : e.kind === 'parent'
                ? colorOf(a)
                : paint('edge'),
      rgb = hexRgb(baseColor);
    ctx.strokeStyle = `rgba(${rgb.join(',')},${al})`;
    // #2509: 묶음 사이 대표 선은 묶음 안 선보다 가늘게(색·투명도는 같아 대비 기준은 그대로) — 묶음 안 이어짐이 먼저 읽힌다.
    ctx.lineWidth =
      (selected
        ? 1.9
        : isBridgeLine(e)
          ? 1.15
          : ['parent', 'related'].includes(e.kind)
          ? 1.7
          : e.kind === 'primary'
            ? 1.0
            : e.kind === 'secondary'
              ? 0.82
              : 0.66) * Math.max(0.72, Math.min(1.6, state.scale));
    if (selected) {
      ctx.shadowColor = baseColor;
      ctx.shadowBlur = 5;
    } else ctx.shadowBlur = 0;
    drawBezier(bezierGeometry(a, b, e), revealFactor(e));
    if (e.kind === 'parent' && al >= 0.14) {
      /* #366 흐름 방향: 이전 순간→다음 순간. 흐르는 점선 없이 정적 화살표(유휴 rAF 0 유지). */ const g =
          bezierGeometry(a, b, e),
        q = LT56Model.bezierPoint(g, 0.62),
        ang = Math.atan2(q.dy, q.dx);
      ctx.save();
      ctx.translate(q.x, q.y);
      ctx.rotate(ang);
      ctx.fillStyle = ctx.strokeStyle;
      ctx.beginPath();
      ctx.moveTo(4.6, 0);
      ctx.lineTo(-3.4, -3);
      ctx.lineTo(-3.4, 3);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.shadowBlur = 0;
  }
  function drawNode(n) {
    if (!shouldDrawNode(n)) return;
    const p = w2s(n.x, n.y);
    if (!visible(p, 90)) return;
    const rawAlpha = nodeAlpha(n),
      al = paintAlpha(rawAlpha, 'node-alpha-min'),
      nodeColor = state.mode !== 'OVERVIEW' && rawAlpha < 0.5 ? paint('context') : colorOf(n),
      // 작은 꼬리표 점은 밝은 판에서 가장자리 혼합으로 대비가 약해진다.
      // 점을 그리는 색만 진하게 하여 묶음 색의 관계와 공용 토큰을 유지한다.
      rgb = hexRgb(nodeColor).map(v =>
        state.mobile && state.view === 'tag' && readPlate() === 'paper' ? Math.round(v * 0.85) : v
      ),
      sel = state.selected?.id === n.id || state.play?.currentId === n.id,
      hov = state.hover?.id === n.id;
    let r = dotRadius(n);
    if (n.kind === 'anchor') r *= 1.05;
    if (sel || hov) {
      ctx.fillStyle = `rgba(${rgb.join(',')},.11)`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    const tr = dotThumbOf(n, r, rawAlpha);
    if (tr && state.flight?.arrived === n && !state.flight.leg) ARRIVED_R = tr;
    ctx.strokeStyle = `rgba(${rgb.join(',')},${Math.min(1, al + 0.1)})`;
    ctx.lineWidth = n.kind === 'anchor' || n.level === 0 ? 1.05 : 0.6;
    ctx.shadowColor = nodeColor;
    ctx.shadowBlur = sel ? 15 : n.level === 0 && al > 0.6 ? 5 : 0;
    if (tr) {
      /* 사진은 점 자리에 작은 원으로 — 테두리는 지금 점 색(고른 점은 강조색). 그림자 없이 또렷하게. */ ctx.shadowBlur = 0;
      const {img: im, video} = thumbs.get(n.id);
      const s = Math.min(im.naturalWidth, im.naturalHeight);
      ctx.save();
      ctx.globalAlpha = al;
      ctx.beginPath();
      ctx.arc(p.x, p.y, tr, 0, Math.PI * 2);
      ctx.clip();
      if (video) ctx.drawImage(video, p.x - tr, p.y - tr, tr * 2, tr * 2);
      else ctx.drawImage(
        im,
        (im.naturalWidth - s) / 2,
        (im.naturalHeight - s) / 2,
        s,
        s,
        p.x - tr,
        p.y - tr,
        tr * 2,
        tr * 2
      );
      ctx.restore();
      THUMB_RECTS.push({ x: p.x - tr, y: p.y - tr, w: tr * 2, h: tr * 2 });
      ctx.globalAlpha = al;
      ctx.strokeStyle = `rgba(${rgb.join(',')},${Math.min(1, al + 0.35)})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(p.x, p.y, tr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = sel ? paint('selected') : `rgba(${rgb.join(',')},${al})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1.5, r), 0, Math.PI * 2);
      ctx.fill();
      if (n.kind === 'anchor' || n.level === 0) ctx.stroke();
    }
    ctx.shadowBlur = 0;
    if (n.first) {
      /* #366 첫 순간 강조: 크게·고리 두 겹. '여기서 시작'은 이름표(#461 drawLabels)가 다른 글자와 겹치지 않는 자리에 붙인다. */ ctx.fillStyle =
        rgba(paint('first-glow'), 0.15);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rgba(paint('first-inner'), 0.95);
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r + 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = rgba(PALETTE()[0], paintAlpha(0.7, 'first-alpha-min'));
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r + 9, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (n.kind === 'moment' && n.level === 0 && pathById[n.pathId]?.branchAt === n.indexInPath) {
      ctx.strokeStyle = `rgba(${rgb.join(',')},${al * 0.65})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r + 4, 0, Math.PI * 2);
      ctx.stroke();
    }
    const macro = state.scale < 0.47;
    // #1794: 짧은 화면에서는 노드 이름표가 서로 겹치므로 접는다.
    if (!macro && n.kind === 'anchor' && innerHeight > 400) {
      ctx.font = '600 9px Pretendard,sans-serif';
      ctx.fillStyle = paint('anchor-text');
      ctx.textAlign = 'left';
      ctx.fillText(n.label, p.x + r + 7, p.y + 3);
    }
    if (awaitingFirstMap && n.kind === 'moment' && visible(p, 0)) nodeOnBitmap = true;
  }
  function drawHub(c) {
    if (state.view === 'concentric' || state.view === 'time') return;
    if (state.view === 'tag' && TAGFIT?.empty) return;
    const p = w2s(c.x, c.y);
    if (!visible(p, 150)) return;
    /* #366 길 강조 중엔 묶음 점도 흐리게(화면 밖이면 알파를 건드리지 않는다) */ if (
      state.mode === 'MOMENT_FOCUS'
    )
      ctx.globalAlpha = paintAlpha(LT56Model.pathEmphasis.hubDim, 'hub-alpha-min');
    const active =
      (state.mode === 'CLUSTER_PATH_OVERVIEW' && state.mobileCluster === c.index) ||
      (state.mode === 'ORIGIN_REVEAL' && c.index <= 2);
    const rgb = hexRgb(colorOf(c)),
      r = Math.max(0.5, c.hubR * state.scale);
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 2.5);
    g.addColorStop(0, `rgba(${rgb.join(',')},${active ? 0.16 : 0.05})`);
    g.addColorStop(1, `rgba(${rgb.join(',')},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = active ? paint('hub-active') || `rgba(${rgb.join(',')},.90)` : paint('hub');
    ctx.strokeStyle = `rgba(${rgb.join(',')},${paintAlpha(active ? 0.94 : 0.36, 'hub-border-alpha-min')})`;
    ctx.lineWidth = active ? 1.6 : 1.1;
    ctx.shadowColor = colorOf(c);
    ctx.shadowBlur = active ? 9 : 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(8, r), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = active ? paint('hub-active-text') : paint('hub-text');
    ctx.font = '700 12px Pretendard,sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(c.index + 1).padStart(2, '0'), p.x, p.y + 4);
    /* #461 묶음 이름은 이름표(drawLabels)가 겹치지 않는 자리에 붙인다 */ ctx.globalAlpha = 1;
  }
  // #461 이름표: 멀리서(전체 보기)는 첫 순간·갈림길·선택한 길·묶음 이름만 짧게, 가까이(1.35배 이상)는 모든 순간을.
  // 자리는 LT56Model.placeLabels 한 벌이 고른다 — 다른 이름표·점과 겹치는 자리에는 붙이지 않는다. 글씨 12px.
  const LABEL_PX = 12;
  let LAST_LABELS = [];
  let DRAWN_EDGE_SEGMENTS = [];
  let THUMB_RECTS = [];
  let ARRIVED_R = 0; // 날아가며 보기에서 도착한 순간의 큰 썸네일 반지름(이번 그림에서 그렸을 때만 0이 아님)
  /* #951 (CTO 261120): 이름표를 글자 수로 자르면 남은 폭이 있어도 'Ditto …'로 잘렸다.
   남은 폭(BOX)에 맞춰 재어 자르고, 짧은 이름은 그대로 다 보인다 — 이름표끼리 겹침은 placeLabels가 지킨다. */
  function fitLabel(t) {
    const cap = Math.max(96, Math.min(BOX.w - 16, state.scale >= 1.35 ? 360 : 240));
    if (ctx.measureText(t).width <= cap) return t;
    let s = String(t);
    while (s.length > 1 && ctx.measureText(`${s}…`).width > cap) s = s.slice(0, -1);
    return `${s}…`;
  }
  // #2241: 점이 한 줄(시간 순·꼬리표 없는 묶음)이면 이름표는 줄 위·아래로 번갈아 놓는다.
  const isLineView = () => state.view === 'time' || (state.view === 'tag' && !!TAGFIT?.empty);
  function labelCands() {
    const near = state.scale >= 1.35,
      max = near ? 40 : 40,
      out = [];
    ctx.font = `600 ${LABEL_PX}px Pretendard,sans-serif`;
    const h = Math.round(LABEL_PX * 1.3);
    // #2241: 점이 한 줄(시간 순·꼬리표 없는 묶음)이면 점 바로 아래·위에 가상 중심을 두어 dirOf가 위·아래 방향을 번갈아 내게 한다.
    const centerOf = n =>
      isLineView()
        ? (q => ({ x: q.x, y: q.y + (nodes.indexOf(n) % 2 ? -10 : 10) }))(w2s(n.x, n.y))
        : state.view === 'tag'
          ? w2s(
              TAG_CLUSTERS[TAG_INDEX.get(n.id)]?.x ?? n.x,
              TAG_CLUSTERS[TAG_INDEX.get(n.id)]?.y ?? n.y
            )
          : state.view === 'concentric'
            ? w2s(CONCENTRIC.center.x, CONCENTRIC.center.y)
            : NETFIT?.fan
              ? w2s(NETFIT.center.x, NETFIT.center.y)
              : w2s(CLUSTERS[n.cluster]?.x ?? n.x, CLUSTERS[n.cluster]?.y ?? n.y);
    const dirOf = (p, c) => {
      const dx = p.x - c.x,
        dy = p.y - c.y,
        d = Math.hypot(dx, dy);
      return d < 1 ? { x: 0, y: -1 } : { x: dx / d, y: dy / d };
    };
    const pri = n =>
      n.first
        ? 0
        : state.selected?.id === n.id
          ? 1
          : state.pathIds.has(n.id)
            ? 2
            : BRANCH.has(n.id)
              ? 3
              : 5;
    // #601: 점 이름표는 한 줄 제목이다. 빠른 추가의 자동 제목('youtube.com에서 간직한 순간')은 제목이 아니므로
    // LT56Model.labelTitle이 영상 제목·마음 한마디를 먼저 쓰고 정말 없을 때만 사이트 이름을 보인다('youtub…' 버그 잡기).
    // 고른 순간의 이름표는 줄이지 않고 전체 제목을 보인다.
    const titleOf = n => autoTitleOf(n).clean || LT56Model.labelTitle(n) || tx('map.wordMoment', null, '순간');
    // #951 ②: 순간이 적으면(≤8) 멀리서도 모든 순간에 이름표를 붙인다 — 예전에는 pri<5(첫 순간·갈림길·고른 길)만
    // 후보가 되어 순간 3개짜리 트리에서 1개가 이름표 없이 남았다.
    const SMALL = LTDEMO.moments.length <= 8;
    const focus = state.flight?.leg && state.flight.focus;
    // 날아가는 중에는 도착할 순간과 바로 이어진 순간의 이름표만 보인다(도착 뒤에는 전체로 돌아간다).
    const keep = state.flight?.leg?.keep || null;
    const nearFlight = p => !focus || keep || (Math.abs(p.x - focus.x) <= 140 && Math.abs(p.y - focus.y) <= 116);
    const ranked = nodes
      .filter(n => n.kind === 'moment' && shouldDrawNode(n) && (!keep || keep.has(n.id)) && (!focus || nearFlight(w2s(n.x, n.y))))
      .sort((a, b) => pri(a) - pri(b) || nodes.indexOf(a) - nodes.indexOf(b));
    const general = ranked.filter(n => pri(n) > 1);
    const stride = near || SMALL ? 1 : Math.max(1, Math.ceil(general.length / 12));
    const representatives = new Set(general.filter((_, i) => i % stride === 0).map(n => n.id));
    const moments = ranked.filter(n => near || SMALL || pri(n) <= 1 || representatives.has(n.id));
    const push = (n, text, p, r, dir, only, noCut, adjacent) => {
      if (!visible(p, 0) || !nearFlight(p)) return;
      const lines = [text];
      // #1939 27: 좁은 지도(360 등)에서는 시작 이름표를 좁게 접어야 주변 점과 겹치지 않고 자리가 난다.
      const cap = Math.max(80, BOX.w < 400 ? Math.min(BOX.w - 16, 170) : BOX.w - 16);
      if (n.first && ctx.measureText(text).width > cap) {
        lines.length = 0;
        let line = '';
        const flush = () => { if (line.trim()) lines.push(line.trim()); line = ''; };
        // #1939 27: 낱말(띄어쓰기) 단위로 줄을 바꾼다. 낱말 하나가 한 줄보다 길 때만 그 낱말 안에서 자른다('#M / MA2026' 처럼 낱말 가운데서 끊기던 곳).
        for (const word of text.match(/\S+\s*/g) || [text]) {
          if (ctx.measureText((line + word).trimEnd()).width <= cap) { line += word; continue; }
          flush();
          if (ctx.measureText(word.trimEnd()).width <= cap) { line = word; continue; }
          for (const ch of word) {
            if (line && ctx.measureText(line + ch).width > cap) flush();
            line += ch;
          }
        }
        flush();
        // #2546(CTO 검토): 휴대폰 시작 이름표가 두 줄이면 한 단어만 남지 않게 줄 길이를 고르게 나눈다(낱말 단위는 그대로).
        if (state.mobile && lines.length > 1) {
          const words = text.trim().split(/\s+/);
          const widths = words.map(w => ctx.measureText(w).width);
          const spaceW = ctx.measureText(' ').width;
          const total = widths.reduce((a, b) => a + b, 0) + spaceW * Math.max(0, words.length - 1);
          if (lines.length === 2 && words.length > 1) {
            // 두 줄이면 끊을 자리를 모두 보고 두 줄 길이가 가장 고른 자리를 고른다(한 단어만 남지 않게).
            let best = null;
            for (let k = 1; k < words.length; k++) {
              const w1 = widths.slice(0, k).reduce((a, b) => a + b, 0) + spaceW * (k - 1);
              const w2 = widths.slice(k).reduce((a, b) => a + b, 0) + spaceW * (words.length - k - 1);
              if (w1 > cap || w2 > cap) continue;
              const diff = Math.abs(w1 - w2);
              if (!best || diff < best.diff) best = { k, diff };
            }
            if (best) { lines.length = 0; lines.push(words.slice(0, best.k).join(' '), words.slice(best.k).join(' ')); }
          } else {
            const target = total / lines.length;
            const balanced = [''];
            let li = 0;
            words.forEach((w, i) => {
              const cur = balanced[li];
              if (cur && ctx.measureText(cur).width + spaceW + widths[i] > target && li < lines.length - 1) { li++; balanced[li] = ''; }
              balanced[li] = balanced[li] ? balanced[li] + ' ' + w : w;
            });
            if (balanced.every(l => ctx.measureText(l).width <= cap)) { lines.length = 0; lines.push(...balanced); }
          }
        }
      }
      const w = Math.max(...lines.map(line => ctx.measureText(line).width));
      out.push({ id: n.id, text, lines, x: p.x, y: p.y, r, w, h: h * lines.length, lineH: h, dir, only, tw: 0, avoidEdges: !!n.first && !adjacent, noCut: !!noCut, adjacent: !!adjacent });
    };
    for (const n of moments.filter(n => pri(n) <= 1)) {
      const p = w2s(n.x, n.y);
      const t = titleOf(n);
      const full = state.selected?.id === n.id;
      push(
        n,
        n.first && state.view !== 'time'
          ? (innerHeight <= 400 ? (full ? t : LT56Model.shortTitle(t, max)) : tx('map.startHereTitle', { title: full ? t : LT56Model.shortTitle(t, max) }, `여기서 시작 · ${full ? t : LT56Model.shortTitle(t, max)}`))
          : full
            ? t
            : fitLabel(t),
        p,
        labelR(n),
        // #1273 3번: 시작 이름표는 선 위에 얹히지 않도록 위쪽 자리를 먼저 고른다.
        // #2546(CTO 검토): 휴대폰 뿌리 이름표는 멀리 두지 않고 뿌리 점 위·아래 바로 옆에 붙인다.
        n.first ? { x: 0, y: -1 } : dirOf(p, centerOf(n)),
        false,
        false,
        !!(n.first && state.mobile)
      );
    }
    if (state.view === 'network')
      CLUSTERS.forEach(c => {
        if (!shouldDrawNode(c)) return;
        const p = w2s(c.x, c.y);
        push(c, groupName(c.name), p, Math.max(8, c.hubR * state.scale), { x: 0, y: 1 }, false, state.mobile);
      });
    if (state.view === 'tag' && !TAGFIT?.empty)
      TAG_CLUSTERS.filter(c => !c.shelf).forEach(c => {
        if (!shouldDrawNode(c)) return;
        const p = w2s(c.x, c.y);
        push(c, groupName(c.name), p, Math.max(10, c.hubR * state.scale), { x: 0, y: 1 }, false, state.mobile);
      });
    for (const n of moments.filter(n => pri(n) > 1)) {
      const p = w2s(n.x, n.y);
      // #2546(개정): 휴대폰에서는 다 붙지 못하는 이름표를 '…'만 남기지 말고 뺀다(고른 점·뿌리 점은 위 pri≤1에서 늘 후보).
      push(
        n,
        state.selected?.id === n.id ? titleOf(n) : fitLabel(titleOf(n)),
        p,
        labelR(n),
        dirOf(p, centerOf(n)),
        false,
        state.mobile
      );
    }
    return out;
  }
  // #601 점 썸네일: 보드와 같은 한 벌(network-thumb.mjs가 심는 LTThumbFallback)에서 후보를 얻어 캔버스에 직접 올린다.
  // 바깥 그림은 crossOrigin으로만(캔버스 오염 없이 — 대비·지문 시험이 픽셀을 읽는다), 회색 대체 그림(120×90)은 쓰지 않는다.
  // 이름표를 그릴 때 처음 부른 순간만 읽어 오고, 읽힌 뒤 한 번 다시 그린다(유휴 반복 없음).
  /* #951 ③ (CTO 261120): 점 자리에 순간 썸네일을 올린다 — 작은 원, 테두리는 지금 점 색.
   화면에 그리는 순간만, 한 번에 60장까지만 읽는다(이미 있는 주소만 — 새 요청 0, 지연 로드).
   그림이 없거나 못 읽으면 지금의 점 그대로(깨진 그림 0). */
  const DOT_THUMB_MAX = 60,
    THUMB_MIN_R = 4.2,
    THUMB_MIN_AL = 0.6;
  function dotThumbOf(n, r, rawAlpha) {
    // 날아가며 보기에서 도착한 순간은 화면 폭 비율의 큰 썸네일로 그린다(쉬는 중에만).
    const arrived = state.flight?.arrived === n && !state.flight.leg && state.flight.thumb;
    // 흐린(문맥) 점은 사진을 올리지 않는다 — 흐린 상태의 점 색(paint('context'))은 일부러 조용해서
    // 사진 테두리로 쓰면 대비가 모자란다(대비 시험 실측 paper 1.09:1). 그때는 예전처럼 점 하나로 둔다.
    if (
      n.kind !== 'moment' ||
      (!arrived && (r < THUMB_MIN_R || !(state.mode === 'OVERVIEW' || rawAlpha >= THUMB_MIN_AL)))
    )
      return 0;
    /* #1921 53: 60장은 한 화면에 함께 그리는 수다 — 이번 그림에 쓰지 않은 썸네일을 비워 새로 보이는 순간에 자리를 내준다
    (예전에는 처음 60장을 끝까지 들고 있어, 확대·이동해 새로 보인 순간에는 썸네일이 붙지 않았다). */
    thumbsInFrame.add(n.id);
    if (!thumbs.has(n.id) && thumbs.size >= DOT_THUMB_MAX) {
      const spare = [...thumbs.keys()].find(id => !thumbsInFrame.has(id));
      if (spare == null) {
        thumbsInFrame.delete(n.id);
        return 0;
      }
      thumbs.delete(spare);
    }
    const timeDots = state.view === 'time' || (state.view === 'tag' && TAGFIT?.empty);
    const timeFit = state.view === 'time' ? TIMEFIT : TAGFIT;
    if (timeDots && (timeFit?.rows > 1 || state.scale < 0.9)) return 0;
    const entry = requestThumb(n.id);
    if (!(entry?.ok && (entry.video || entry.img?.naturalWidth))) return 0;
    return arrived ? state.flight.thumb / 2 : Math.max(9, r + 4);
  }
  const thumbs = new Map();
  const thumbsInFrame = new Set(); // 이번 그림에서 썸네일 자리를 쓴 순간(draw가 그림마다 비운다)
  // 썸네일 한 벌(LTThumbFallback)은 모듈이라 지도 첫 그림 뒤에 도착한다 — 도착 신호에서 죽은 요청을 지우고 한 번 다시 그린다.
  if (!globalThis.LTThumbFallback)
    addEventListener(
      'lt41-map-thumbs-ready',
      () => {
        thumbs.clear();
        scheduleDraw();
      },
      { once: true }
    );
  function thumbCandidatesOf(id) {
    const m = LTDEMO.moments.find(x => x.id === id),
      api = globalThis.LTThumbFallback;
    if (!m || !api) return [];
    try {
      return api.thumbnailCandidates(m, { autoLoad: true }) || [];
    } catch {
      return [];
    }
  }
  function requestThumb(id) {
    if (thumbs.has(id)) return thumbs.get(id);
    const entry = { img: null, ready: false, ok: false };
    thumbs.set(id, entry);
    const candidates = thumbCandidatesOf(id);
    const src = candidates[0] || '';
    if (!src) {
      thumbs.delete(id);
      return entry;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    const api = globalThis.LTThumbFallback;
    let index = 0;
    function advance(error) {
      const step = api.nextThumbnailStep(candidates, index, { error, naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight });
      if (step.status === 'retry') {
        index = step.index;
        img.src = step.src;
        return;
      }
      entry.ready = true;
      if (step.status !== 'ok') {
        const moment = LTDEMO.moments.find(m => m.id === id);
        if (!api.isVideoMoment(moment)) return;
        const video = document.createElement('canvas');
        video.width = video.height = 64;
        const context = video.getContext('2d');
        const theme = getComputedStyle(document.documentElement);
        api.drawVideoFallbackBackdrop(context, 64, 64, theme);
        context.fillStyle = theme.getPropertyValue('--lt-ink').trim();
        context.beginPath();
        context.arc(32, 32, 20, 0, 2 * Math.PI);
        context.fill();
        context.fillStyle = theme.getPropertyValue('--lt-paper').trim();
        context.beginPath();
        context.moveTo(27, 20);
        context.lineTo(44, 32);
        context.lineTo(27, 44);
        context.fill();
        entry.video = video;
        entry.ok = true;
        scheduleDraw();
        return;
      }
      if (api.safeYoutubeThumb(step.src)) {
        const moment = LTDEMO.moments.find(m => m.id === id);
        const crop = api.videoThumbnailSource(img, moment);
        const backdrop = api.makeVideoThumbnailBackdrop(img, crop);
        const size = 64;
        const video = document.createElement('canvas');
        video.width = video.height = size;
        const context = video.getContext('2d');
        api.drawVideoThumbnail(context, backdrop, [0, 0, backdrop.width, backdrop.height], size, size, 'cover');
        // 앞 그림의 네 모서리를 원 안에 둔다.
        const [, , width, height] = crop;
        const inside = size * Math.max(width, height) / Math.hypot(width, height);
        context.translate((size - inside) / 2, (size - inside) / 2);
        api.drawVideoThumbnail(context, img, crop, inside, inside);
        entry.video = video;
      }
      entry.ok = true;
      scheduleDraw();
    }
    img.onload = () => advance(false);
    img.onerror = () => advance(true);
    img.src = src;
    entry.img = img;
    return entry;
  }
  function drawLabels() {
    const obstacles = nodes
      .filter(n => n.kind === 'moment' && shouldDrawNode(n))
      .map(n => {
        const p = w2s(n.x, n.y);
        return { id: n.id, x: p.x, y: p.y, r: labelR(n) };
      });
    if (state.view === 'network')
      CLUSTERS.forEach(c => {
        if (shouldDrawNode(c)) {
          const p = w2s(c.x, c.y);
          obstacles.push({ id: c.id, x: p.x, y: p.y, r: Math.max(8, c.hubR * state.scale) });
        }
      });
    if (state.view === 'tag' && !TAGFIT?.empty)
      TAG_CLUSTERS.filter(c => !c.shelf).forEach(c => {
        if (shouldDrawNode(c)) {
          const p = w2s(c.x, c.y);
          obstacles.push({ id: c.id, x: p.x, y: p.y, r: Math.max(10, c.hubR * state.scale) });
        }
      });
    const b = state.mobile ? { x: BOX.x + 8, y: BOX.y, w: BOX.w - 16, h: BOX.h } : { x: BOX.x, y: BOX.y, w: BOX.w, h: BOX.h };
    // #2546(개정): 휴대폰에서는 뿌리·고른 점 이름표를 늘 붙이기 위해 가장 덜 겹치는 자리를 점수 제한 없이 받아들인다(데스크톱은 종전 10).
    LAST_LABELS = LT56Model.placeLabels(labelCands(), obstacles, b, { segments: DRAWN_EDGE_SEGMENTS, clamp: true, vertical: isLineView(), selectedId: state.selected?.id, farScale: state.scale > 1 ? state.scale : 1, avoidLimit: state.mobile ? 1000 : 10 });
    ctx.font = `600 ${LABEL_PX}px Pretendard,sans-serif`;
    ctx.textAlign = 'left';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = paint('label-outline');
    for (const l of LAST_LABELS) {
      const n = byId[l.id];
      const dim =
        n?.kind === 'moment' &&
        state.mode === 'MOMENT_FOCUS' &&
        !state.pathIds.has(n.id) &&
        state.selected?.id !== n.id;
      ctx.globalAlpha = dim ? paintAlpha(0.45, 'label-alpha-min') : 1;
      /* #951 ③: 사진은 점 자리로 옮겼다 — 이름표는 글자만 쓴다. */
      const tx = l.x;
      ctx.fillStyle = n?.kind === 'cluster' ? paint('cluster-text') : paint('text');
      // #2546(CTO 검토): 이름표 뒤에 지도 바탕색 알약을 깔아 연결선이 글자 위로 지나도 읽히게 한다(밤은 짙은 바탕+밝은 글자, 정원은 밝은 바탕+짙은 글자 — 지도 바탕색 토큰이라 두 테마 모두 대비 유지).
      if (l.rect) {
        const px = l.rect.l - 5, py = l.rect.t - 3, pw = l.rect.r - l.rect.l + 10, ph = l.rect.b - l.rect.t + 6;
        const ga = ctx.globalAlpha;
        ctx.globalAlpha = ga * 0.92;
        ctx.fillStyle = paint('bg-middle');
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(px, py, pw, ph, 7); else ctx.rect(px, py, pw, ph);
        ctx.fill();
        ctx.strokeStyle = paint('ui-border');
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.strokeStyle = paint('label-outline');
        ctx.lineWidth = 3.2;
        ctx.globalAlpha = ga;
        ctx.fillStyle = n?.kind === 'cluster' ? paint('cluster-text') : paint('text');
      }
      for (const [i, line] of (l.lines || [l.text]).entries()) {
        const y = l.y + i * (l.lineH || LABEL_PX);
        // #2546(CTO 검토): 휴대폰에서는 이름표 상자 폭을 넘는 글자를 그 안에서 잘라 오른쪽 끝 잘림을 막는다(미세한 측정 차이는 그대로 둔다).
        let drawn = line;
        if (state.mobile && l.rect && ctx.measureText(line).width > l.rect.r - l.rect.l + 2) {
          drawn = line;
          while (drawn.length > 1 && ctx.measureText(drawn + '…').width > l.rect.r - l.rect.l) drawn = drawn.slice(0, -1);
          drawn += '…';
        }
        ctx.strokeText(drawn, tx, y);
        ctx.fillText(drawn, tx, y);
      }
    }
    ctx.globalAlpha = 1;
    /* 이름표가 없는 순간에 올리면 그 순간 전체 제목(#601 — 줄임 없이). */ const hv = state.hover;
    if (hv && !state.mobile && !LAST_LABELS.some(l => l.id === hv.id)) {
      const p = w2s(hv.x, hv.y);
      ctx.fillStyle = paint('text');
      const t = autoTitleOf(hv).clean || LT56Model.labelTitle(hv) || tx('map.wordMoment', null, '순간');
      ctx.strokeText(t, p.x + labelR(hv) + 6, p.y + 4);
      ctx.fillText(t, p.x + labelR(hv) + 6, p.y + 4);
    }
  }
  // #1095: 동심원 안내 원은 없앴다(묶음은 꼬리표 거품, 시간 순은 날짜 줄). 옛 함수 이름만 남겨 대비 검사를 깨지 않는다.
  function drawRings() {
    if (state.view !== 'concentric' || !CONCENTRIC) return;
    const c = w2s(CONCENTRIC.center.x, CONCENTRIC.center.y);
    ctx.save();
    ctx.strokeStyle = paint('ring');
    ctx.lineWidth = 1;
    for (let L = 1; L <= CONCENTRIC.maxLevel; L++) {
      const r = CONCENTRIC.radii[L];
      if (!(r > 0)) continue;
      ctx.beginPath();
      ctx.ellipse(
        c.x,
        c.y,
        r * CONCENTRIC.sx * state.scale,
        r * CONCENTRIC.sy * state.scale,
        0,
        0,
        Math.PI * 2
      );
      ctx.stroke();
    }
    ctx.restore();
  }
  function drawTimeLine() {
    if (state.view !== 'time' || !TIMEFIT) return;
    if (!TIMEFIT.rows || TIMEFIT.rows === 1) {
      const a = w2s(BOX.x + (BOX.w - Math.max(40, BOX.w - 2 * (16 + 5))) / 2, TIMEFIT.y),
        b = w2s(BOX.x + (BOX.w + Math.max(40, BOX.w - 2 * (16 + 5))) / 2, TIMEFIT.y);
      ctx.save();
      ctx.strokeStyle = paint('edge');
      ctx.lineWidth = 1.4;
      ctx.globalAlpha = 0.75;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.restore();
    }
    ctx.save();
    const order = TIMEFIT.order || [];
    for (let i = 0; i < order.length - 1; i++) {
      const p0 = byId[order[i]],
        p1 = byId[order[i + 1]];
      if (!p0 || !p1) continue;
      const A = w2s(p0.x, p0.y),
        B = w2s(p1.x, p1.y);
      ctx.save();
      ctx.strokeStyle =
        paintAlpha(state.pathEdges.size ? paint('selected') : paint('edge'), 0) || paint('edge');
      ctx.lineWidth = 1.2;
      ctx.globalAlpha =
        state.mode === 'MOMENT_FOCUS'
          ? state.pathIds.has(p0.id) && state.pathIds.has(p1.id)
            ? 0.95
            : 0.35
          : 0.55;
      ctx.beginPath();
      ctx.moveTo(A.x, A.y);
      ctx.lineTo(B.x, B.y);
      DRAWN_EDGE_SEGMENTS.push({ a: A, b: B, pad: 3 });
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }
  function drawPlaybackOrb() {
    if (!state.animEdge) return;
    const a = byId[state.animEdge.a],
      b = byId[state.animEdge.b],
      g = bezierGeometry(a, b, state.animEdge),
      p = pointBezier(g, state.animT),
      rgb = hexRgb(colorOf(a));
    const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 17);
    grad.addColorStop(0, paint('orb'));
    grad.addColorStop(0.22, `rgba(${rgb.join(',')},.92)`);
    grad.addColorStop(1, `rgba(${rgb.join(',')},0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 17, 0, Math.PI * 2);
    ctx.fill();
  }
  function draw() {
    if (!vw || !vh) return;
    if (awaitingFirstMap) nodeOnBitmap = false;
    THUMB_RECTS = [];
    ARRIVED_R = 0;
    thumbsInFrame.clear();
    DRAWN_EDGE_SEGMENTS = [];
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const bg = ctx.createLinearGradient(0, 0, 0, vh);
    bg.addColorStop(0, paint('bg-top'));
    bg.addColorStop(0.55, paint('bg-middle'));
    bg.addColorStop(1, paint('bg-bottom'));
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, vw, vh);
    drawRings();
    drawTimeLine();
    edges.forEach(drawEdge);
    // #1096: 끄는 선은 점·썸네일 아래에 그린다.
    overlay?.under?.(ctx);
    // #1285 3번: 이름표가 없는 '아직 묶음에 안 든' 원은 그리지 않는다(범례·이름표와 같은 기준).
    if (state.view === 'tag') TAG_CLUSTERS.filter((c) => !c.shelf).forEach(drawHub);
    else if (state.view === 'network') CLUSTERS.forEach(drawHub);
    if (state.view === 'network') {
      anchors.forEach(drawNode);
    }
    // 도착한 순간은 맨 위에 그린다 — 큰 썸네일이 옆의 점에 가리지 않게.
    const flight = state.flight;
    const arrivedNow = flight?.arrived && !flight.leg ? flight.arrived : null;
    nodes.forEach(n => n !== arrivedNow && drawNode(n));
    if (arrivedNow) drawNode(arrivedNow);
    if (arrivedNow) {
      const p = w2s(arrivedNow.x, arrivedNow.y);
      ctx.beginPath();
      ctx.arc(p.x, p.y, (ARRIVED_R || dotRadius(arrivedNow)) + 5, 0, Math.PI * 2);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = paint('text');
      ctx.stroke();
    }
    // #1096: 잇기 고리는 점 바깥에 그린다(썸네일 위에 아무것도 올리지 않는다).
    overlay?.over?.(ctx);
    drawLabels();
    drawPlaybackOrb();
    ctx.restore();
    if (awaitingFirstMap && vw > 0 && vh > 0 && (nodeOnBitmap || $('tagEmpty')?.hidden === false)) {
      globalThis.LT41_viewPainted?.('network', visible => {
        const painted = (nodeOnBitmap && vw === innerWidth && vh === innerHeight && visible('canvas#stage')) || visible('#tagEmpty');
        if (painted) awaitingFirstMap = false;
        return painted;
      });
    }
  }
  return {hitTest,dotRadius,shouldDrawNode,nodeAlpha,dotThumbOf,bezierGeometry,pointBezier,edgeShown,draw,thumbs,
    syncBounds(bounds){({BOX,NETFIT,CONCENTRIC,TAGFIT,TIMEFIT,vw,vh}=bounds);},
    resetBitmap(){nodeOnBitmap=false;},
    labels:()=>LAST_LABELS,edgeSegments:()=>DRAWN_EDGE_SEGMENTS,thumbRects:()=>THUMB_RECTS
  };
}
