(() => {
  let mobilePicker = null;
  const canvas = document.getElementById('stage'),
    ctx = canvas.getContext('2d', { alpha: false });
  const $ = id => document.getElementById(id),
    dpr = Math.min(2, devicePixelRatio || 1),
    reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // 지도 안쪽 글: 사전(map.*)으로 그리고, 사전이 없으면 같은 한국어 문장을 쓴다(#2570 결).
  const tx = (key, vars, fallback) => { const s = globalThis.LT41_I18N?.t?.(key, vars); return s && s !== key ? s : fallback; };
  const GROUP_NAME_KEYS = { '감정 없음': 'map.group.noEmotion', '여러 감정': 'map.group.mixed', '기억': 'map.group.memories', '아직 묶음에 안 든': 'map.group.ungrouped', '설렘': 'map.emotion.excited', '위로': 'map.emotion.comfort', '벅참': 'map.emotion.overwhelmed', '그리움': 'map.emotion.longing', '고마움': 'map.emotion.grateful', '즐거움': 'map.emotion.joy', '몰입': 'map.emotion.focus', '호기심': 'map.emotion.curious', '애정': 'map.emotion.love', '기대': 'map.emotion.expectation', '끌림': 'map.emotion.drawn', '잔상': 'map.emotion.lingering', '따뜻함': 'map.emotion.warmth' };
  const TAG_KIND_KEYS = { '무대': 'map.tagKind.stage', '노래': 'map.tagKind.song', '멤버': 'map.tagKind.member', '가수': 'map.tagKind.artist' };
  // 묶음 이름은 데이터에서 온다(LT56Model). 프로그램이 만든 이름만 골라 영어로 옮기고, 사용자가 지은 감정·태그는 그대로 둔다.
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
  const ltVar = (n, f) => {
    const k = tokenVersion + ' ' + n;
    if (!tokenCache.has(k))
      tokenCache.set(k, getComputedStyle(document.documentElement).getPropertyValue(n).trim() || f);
    return tokenCache.get(k);
  };
  // 보드와 같은 판 선택. 뜰 때와 설정 변경 때 같은 속성·그리기를 쓰며 문서는 다시 띄우지 않는다.
  const plateValue = v => (v === 'night' ? 'night' : 'paper');
  // #853: 저장한 값이 없으면 사용자 테마를 따른다 — 밤 테마면 밤 판(어두운 바탕·밝은 글자), 정원이면 종이 판.
  function readPlate() {
    if (LTDEMO.visitReadOnly) return LT41_THEME_REGISTRY.tone(parent.document.documentElement.getAttribute('data-lt-theme')) === 'light' ? 'paper' : 'night';
    try {
      const a = document.documentElement.getAttribute('data-lt-board-theme');
      if (a === 'night' || a === 'paper') return plateValue(a);
      const s = localStorage.getItem('lt41.boardTheme');
      if (s === 'night' || s === 'paper') return plateValue(s);
      return LT41_THEME_REGISTRY.tone(document.documentElement.getAttribute('data-lt-theme')) === 'light'
        ? 'paper'
        : 'night';
    } catch {
      return 'night';
    }
  }
  document.documentElement.setAttribute('data-lt-board-theme', readPlate());
  // 색은 CSS 한 벌에서 읽는다. 같은 값의 속성/메시지가 연달아 와도 한 번만 그린다.
  let tokenVersion = 0;
  const tokenCache = new Map();
  let paletteV = -1,
    palette = null;
  const paint = n => ltVar('--lt-map-' + n);
  const paintAlpha = (a, n) => Math.max(a, Number(paint(n)) || 0);
  const themeSignature = () =>
    [document.documentElement.getAttribute('data-lt-theme'), readPlate()].join('/');
  let drawnTheme = themeSignature();
  function refreshTheme() {
    const next = themeSignature();
    if (next === drawnTheme) return;
    drawnTheme = next;
    tokenVersion++;
    tokenCache.clear();
    paletteV = -1;
    scheduleDraw();
  }
  new MutationObserver(refreshTheme).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-lt-theme', 'data-lt-board-theme']
  });
  addEventListener('message', e => {
    if (e.origin !== location.origin || e.data?.type !== globalThis.LT41_MSG.boardTheme) return;
    const v = plateValue(e.data.value);
    if (document.documentElement.getAttribute('data-lt-board-theme') !== v)
      document.documentElement.setAttribute('data-lt-board-theme', v);
    refreshTheme();
    paintNetBgMenu();
  });
  // #891(13:59 대표 결정): 지도 도구 줄에도 보드와 같은 '배경 ▾' 드롭을 둔다(그물형·동심원형 같은 머리줄).
  // 보드와 같은 저장값(lt41.boardTheme)을 쓰고, 고른 값은 셸이 한 곳에서 저장한다.
  function netBgChoice() {
    if (LTDEMO.visitReadOnly) return 'auto';
    try {
      const s = localStorage.getItem('lt41.boardTheme');
      return s === 'paper' || s === 'night' ? s : 'auto';
    } catch {
      return 'auto';
    }
  }
  function paintNetBgMenu() {
    const v = netBgChoice();
    document
      .querySelectorAll('#netBgMenu .lt-bg-item')
      .forEach(b => b.setAttribute('aria-checked', String(b.dataset.bg === v)));
  }
  paintNetBgMenu();
  (function () {
    const btn = document.getElementById('netBgBtn'),
      menu = document.getElementById('netBgMenu');
    if (!btn || !menu) return;
    btn.onclick = () => {
      const open = menu.hidden;
      menu.hidden = !open;
      btn.setAttribute('aria-expanded', String(open));
    };
    document.addEventListener('click', e => {
      if (menu.hidden) return;
      if (e.target.closest?.('#netBgBtn') || e.target.closest?.('#netBgMenu')) return;
      menu.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !menu.hidden) {
        menu.hidden = true;
        btn.setAttribute('aria-expanded', 'false');
        btn.focus();
      }
    });
    menu.addEventListener('click', e => {
      const item = e.target.closest?.('.lt-bg-item');
      if (!item) return;
      menu.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
      // #951 ①: ⋯ 안에는 배경과 함께 도움말이 들어간다 — 도움말은 판을 바꾸지 않고 안내만 띄운다.
      if (item.id === 'helpBtn') {
        toast(tx('map.loadHint', null, '점을 누르면 첫 순간에서 지나온 길이 밝아지고, 선에 올리면 연결 이유가 보여요.'));
        return;
      }
      try {
        if (window.parent !== window)
          window.parent.postMessage(
            { type: globalThis.LT41_MSG.boardThemeChoice, value: item.dataset.bg },
            location.origin
          );
      } catch {}
    });
  })();
  const PALETTE = () => {
    if (paletteV !== tokenVersion) {
      paletteV = tokenVersion;
      palette = Array.from({ length: 6 }, (_, i) => paint('group-' + (i + 1)));
    }
    return palette;
  };
  const colorOf = n => {
    let idx = n.colorIndex ?? n.cluster ?? n.index ?? 0;
    try {
      if (typeof state !== 'undefined' && state.view === 'tag' && n.kind === 'moment')
        idx = TAG_INDEX.get(n.id) ?? idx;
    } catch {}
    return PALETTE()[((idx % 6) + 6) % 6];
  };
  const rgba = (hex, a) => {
    const [r, g, b] = hexRgb(hex);
    return `rgba(${r},${g},${b},${a})`;
  };
  // #601 묶음은 데이터에 맞는 쪽 — 부채꼴 나무(평평한 트리)는 감정별(색), 사슬·깊은 나무는 월별.
  // 7개씩 자른 순서 묶음은 뜻이 없었다('01 youtub…부터 7개'). 묶음·색은 LT56Model.pickGroups가 데이터에서
  // 만든다(최대 6묶음 = 색 6벌, 빈 묶음 없음). 묶음이 2개 미만이면 범례를 숨긴다(아래 legend 뒤, #951 ⑥).
  const GROUPS = LT56Model.pickGroups(LTDEMO.moments, LTDEMO.edges);
  const GROUP_INDEX = new Map();
  GROUPS.forEach((g, i) => g.ids.forEach(id => GROUP_INDEX.set(id, i)));
  const CLUSTERS = GROUPS.map((g, i) => ({
    id: `c${i}`,
    index: i,
    name: g.name,
    sub: '',
    color: PALETTE()[i],
    x: 0,
    y: 0,
    count: g.ids.length,
    hubR: 9
  }));
  // #1095 세 보기: 이어진 길은 위쪽 감정·월 묶음 그대로, 묶음은 꼬리표 거품(TAG_GROUPS), 시간 순은 날짜 줄.
  let TAG_DATA = LT56Model.tagGroups(LTDEMO.moments);
  let TAG_GROUPS = TAG_DATA.groups;
  let TAG_INDEX = new Map();
  TAG_GROUPS.forEach((g, i) => g.ids.forEach(id => TAG_INDEX.set(id, i)));
  const TAG_CLUSTERS = TAG_GROUPS.map((g, i) => ({
    id: `t${i}`,
    index: i,
    name: g.name,
    sub: '',
    color: PALETTE()[i],
    x: 0,
    y: 0,
    count: g.ids.length,
    hubR: 12,
    shelf: !!g.shelf
  }));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const titles = [
    '처음 눈에 들어온 무대',
    '연습실 짧은 영상',
    '밤새 다시 본 직캠',
    '처음 저장한 인터뷰',
    '표정이 남은 엔딩',
    '이 장면 때문에 다음 영상을 찾음',
    '무대 뒤 한마디',
    '팬이 올린 짧은 클립',
    '공식 사진 속 손짓',
    '그날의 플레이리스트',
    '링크를 따라 발견한 라이브',
    '다른 멤버와의 장면',
    '댓글에서 찾은 정보',
    '무대 의상 기록',
    '다시 본 첫 영상',
    '친구에게 보낸 링크',
    '콘서트 전날 메모',
    '처음 간 팝업',
    '사진 한 장의 기억',
    '우연히 들은 라디오',
    '예전 저장을 다시 열다',
    '그날의 감정 메모',
    '다음 컴백 티저',
    '오래 남은 한 문장',
    '새 계절의 첫 저장'
  ];
  const notes = [
    '표정 하나가 오래 남았다.',
    '그때의 소리까지 같이 기억난다.',
    '이 장면에서 감정이 한 번 더 깊어졌다.',
    '다른 순간을 찾게 만든 작은 단서였다.',
    '나중에 다시 보고 싶어서 바로 저장했다.'
  ];
  const whys = [
    '이 장면의 표정이 계속 생각나서 다음 영상을 찾았어요.',
    '짧은 한마디가 궁금증을 남겨 관련 인터뷰로 이어졌어요.',
    '같은 날의 다른 시점을 보고 싶어서 다음 순간를 열었어요.',
    '이 감정이 끝나지 않아 비슷한 무대를 계속 찾아봤어요.',
    '친구에게 보여주고 싶어 다음 링크까지 저장했어요.'
  ];
  const nodes = [],
    edges = [],
    anchors = [],
    paths = [],
    pathById = {},
    clusterPathIds = CLUSTERS.map(() => []);
  const addEdge = e => {
    e.id = e.id || `e${edges.length}`;
    edges.push(e);
    return e;
  };
  const addPath = p => {
    paths.push(p);
    pathById[p.id] = p;
    clusterPathIds[p.cluster].push(p.id);
    return p;
  };
  function momentBase(ci, id, x, y, level, pathId, indexInPath, first = false) {
    return {
      id,
      kind: 'moment',
      cluster: ci,
      x,
      y,
      r: level === 0 ? 6.6 : level === 1 ? 5.2 : 3.6,
      colorIndex: ci,
      title: titles[(ci * 4 + nodes.length) % titles.length],
      date: `202${2 + ((ci + nodes.length) % 5)}.${String(1 + ((nodes.length * 2 + ci) % 12)).padStart(2, '0')}.${String(3 + ((nodes.length * 3) % 24)).padStart(2, '0')}`,
      emotion: ['설렘', '몰입', '호기심', '애정', '그리움', '기대'][(ci + nodes.length) % 6],
      note: notes[(ci + nodes.length) % notes.length],
      why: whys[(ci * 2 + nodes.length) % whys.length],
      source: ['YouTube', 'Photo', 'Note', 'Link', 'Video'][nodes.length % 5],
      level,
      pathId,
      indexInPath,
      first
    };
  }
  // Use the same forty sample moments and actual links as the orbit.
  // #601 묶음 이름은 감정(색)과 개수 — "01 설렘 · 7개". 묶음이 2개 미만이면 범례를 숨긴다(#951 ⑥).
  const groupLabel = i =>
    tx('map.groupLegend', { name: `${String(i + 1).padStart(2, '0')} ${groupName(CLUSTERS[i]?.name || '')}`, count: CLUSTERS[i]?.count || 0 }, `${String(i + 1).padStart(2, '0')} ${CLUSTERS[i]?.name || ''} · ${CLUSTERS[i]?.count || 0}개`);
  /* CTO 결정(261120): 아래 조작 줄의 묶음 단추는 '1묶음 · 1–2월' 형식 — 범례와 같은 번호, 앞 0 없음. */
  const clusterChip = (i, name) => tx('map.groupShort', { n: i + 1, name: groupName(name || '') }, `${i + 1}묶음 · ${name || ''}`);
  const legendBox = document.querySelector('.legend');
  function paintLegend() {
    const view = state.view || 'network';
    let list = CLUSTERS,
      label = i => groupLabel(i);
    if (view === 'tag') {
      list = TAG_CLUSTERS.filter(c => !c.shelf);
      label = i => {
        const c = TAG_CLUSTERS[i];
        return c ? tx('map.groupLegend', { name: `${String(i + 1).padStart(2, '0')} ${groupName(c.name)}`, count: c.count }, `${String(i + 1).padStart(2, '0')} ${c.name} · ${c.count}개`) : '';
      };
      // 꼬리표 거품 범례는 개수 자리에 허브 순서 번호를 쓴다(감정 묶음과 같은 가짓수).
      // 선반(아직 묶음에 안 든)은 범례에 넣지 않는다.
    } else if (view === 'time') {
      list = [];
    }
    if (legendBox) legendBox.hidden = list.length < 2;
    document.querySelectorAll('.legend-row').forEach((row, i) => {
      const c = list[i];
      if (list.length < 2 || !c) {
        row.hidden = true;
        return;
      }
      row.hidden = false;
      const sw = row.querySelector('.swatch');
      if (sw) sw.dataset.g = String(((view === 'tag' ? TAG_CLUSTERS.indexOf(c) : i) % 6) + 1);
      const txt =
        view === 'tag'
          ? tx('map.groupLegend', { name: `${String(TAG_CLUSTERS.indexOf(c) + 1).padStart(2, '0')} ${groupName(c.name)}`, count: c.count }, `${String(TAG_CLUSTERS.indexOf(c) + 1).padStart(2, '0')} ${c.name} · ${c.count}개`)
          : groupLabel(i);
      row.replaceChildren(...(sw ? [sw] : []), document.createTextNode(txt));
    });
  }
  // paintLegend는 state가 생긴 뒤(부팅·보기 전환 때) 부른다.
  // #366 배치는 LT56Model 보기별 함수 한 벌. #461: 두 보기 모두 화면에서 도구가 덮지 않는 상자(BOX)에 맞춰 화면 좌표로 펼친다.
  LTDEMO.moments.forEach((m, i) => {
    const ci = GROUP_INDEX.get(m.id) ?? 0,
      c = CLUSTERS[ci],
      p = { x: c.x, y: c.y },
      j = i;
    const n = momentBase(ci, m.id, p.x, p.y, 0, `p${ci}_0`, j, i === 0);
    if (n.first) n.r = 10;
    Object.assign(n, {
      title: m.title,
      date: m.date,
      emotion: m.emotion,
      note: m.memo || '',
      why: m.whyNext || '',
      source: m.source || '예시 기록',
      mediaMetadata: m.mediaMetadata,
      image: m.image
    });
    nodes.push(n);
  });
  CLUSTERS.forEach((c, ci) => {
    const seq = nodes.filter(n => n.cluster === ci).map(n => n.id);
    addPath({
      id: `p${ci}_0`,
      cluster: ci,
      label: c.name,
      kind: 'primary',
      nodes: seq,
      children: [],
      branchAt: -1
    });
  });
  LTDEMO.edges.forEach((e, i) =>
    addEdge({
      a: e.from,
      b: e.to,
      cluster: nodes.find(n => n.id === e.from)?.cluster || 0,
      kind: e.kind === 'related' ? 'related' : 'parent',
      pathId: nodes.find(n => n.id === e.from)?.pathId,
      order: i,
      reason: e.reason || ''
    })
  );
  let FIRST = nodes[0];
  const originTargets = [];
  // #461 갈림길: 다음 순간이 둘 이상인 순간(멀리서도 이름표를 붙이는 대상).
  const BRANCH = new Set(
    Object.entries(
      LTDEMO.edges
        .filter(e => e.kind === 'parent')
        .reduce((a, e) => ((a[e.from] = (a[e.from] || 0) + 1), a), {})
    )
      .filter(([, c]) => c > 1)
      .map(([id]) => id)
  );
  const all = [...CLUSTERS, ...anchors, ...nodes],
    byId = Object.fromEntries(all.map(n => [n.id, n]));
  function pathSequenceForNode(n) {
    if (!n?.pathId) return null;
    return pathById[n.pathId] || null;
  }
  function originRevealEdges() {
    return edges.filter(
      e =>
        e.kind === 'origin' ||
        (e.cluster <= 2 && ['parent', 'related', 'primary', 'secondary'].includes(e.kind)) ||
        (e.cluster < 2 && ['bridge', 'bridgeSecondary'].includes(e.kind))
    );
  }
  let state = {
    scale: 1,
    tx: 0,
    ty: 0,
    drag: false,
    lastX: 0,
    lastY: 0,
    downX: 0,
    downY: 0,
    hover: null,
    selected: null,
    cluster: null,
    mode: 'OVERVIEW',
    mobile: innerWidth <= 640,
    mobileCluster: 0,
    revealStart: 0,
    revealEdges: new Set(),
    route: null,
    play: null,
    trail: new Set(),
    preview: new Set(),
    animEdge: null,
    animT: 0,
    branchPause: false,
    view: 'network',
    pathIds: new Set(),
    pathEdges: new Set(),
    hoverEdge: null,
    flight: null
  };
  let last = performance.now();
  const hexRgb = h => [
    parseInt(h.slice(1, 3), 16),
    parseInt(h.slice(3, 5), 16),
    parseInt(h.slice(5, 7), 16)
  ];
  const w2s = (x, y) => ({ x: x * state.scale + state.tx, y: y * state.scale + state.ty }),
    s2w = (x, y) => ({ x: (x - state.tx) / state.scale, y: (y - state.ty) / state.scale });
  function setMode(mode) {
    state.mode = mode;
    $('modePill').textContent = tx(`map.mode.${mode}`, null, LTLabels.mode(mode));
  }
  // #368 3차: 날짜 표기는 책·보드와 같은 한 벌(window.LTTitle.formatDisplayDate — track56 html이 formatDisplayDate로 심는다).
  const dateText = v => {
    try {
      return window.LTTitle?.formatDisplayDate?.(v) || v || '';
    } catch {
      return v || '';
    }
  };
  /* #951 ⑤: 판의 날짜는 '날짜·감정·트리' 한 줄(#dBasic)에 있다 — 표기 값이 바뀌면 그 줄을 그 순간으로 다시 그린다. */ addEventListener(
    'lt-date-style-changed',
    () => {
      const n = state.selected;
      if (n && typeof paintDetail === 'function') paintDetail(n);
    }
  );
  // #368 3차: 설정의 '관계 지도 기본 보기' — 셸이 lt41-network-view로 알려 주면 지금 화면도 같은 보기로 바꾼다.
  // #1095: 옛 저장값 'concentric'(동심원)은 새 'tag'(꼬리표 묶음)로 읽는다.
  addEventListener('message', e => {
    if (e.data?.type !== globalThis.LT41_MSG.networkView || !globalThis.LT41_isShellMessage?.(e))
      return;
    const v = e.data.value === 'concentric' ? 'tag' : e.data.value;
    if ((v === 'network' || v === 'tag' || v === 'time') && state.view !== v) setView(v);
  });
  // 역할별 묶음은 원래 순서에서 한 번만 연결한다. 나중에 준비되는 함수는 호출할 때 잇는다.
  const selection=createLT56Selection({$,state,edges,byId,nodes,CLUSTERS,TAG_CLUSTERS,TAG_INDEX,initialFirst:FIRST,initialPicker:mobilePicker,initialBounds:{BOX:{x:0,y:0,w:1200,h:800},NETFIT:null},setMode,dateText,groupLabel,clusterChip,pathSequenceForNode,originRevealEdges,scheduleDraw,fitMapView:(...a)=>fitMapView(...a),paintTagEmpty:(...a)=>paintTagEmpty(...a),centerOn:(...a)=>centerOn(...a),centerCluster:(...a)=>centerCluster(...a),cancelPlayback:(...a)=>cancelPlayback(...a),hideBranchChooser:(...a)=>hideBranchChooser(...a),showRouteStatus:(...a)=>showRouteStatus(...a),toast:(...a)=>toast(...a),paintDetail:(...a)=>paintDetail(...a),resize:(...a)=>resize(...a),draw:(...a)=>draw(...a)});
  const {setupMobileRibbon,syncRibbonFit,syncRibbon,overview,selectCluster,originReveal,applyPathHighlight,clearSelection,selectTagCluster,selectMoment}=selection;
  const layout=createLT56Layout({$,state,nodes,GROUPS,CLUSTERS,TAG_CLUSTERS,canvas,dpr,syncRibbonFit,positionInitialMoment,scheduleDraw,measureTitleToggle:(...a)=>measureTitleToggle(...a),resetBitmap:()=>renderer.resetBitmap(),setupMobileRibbon,paintLegend,publishBounds(bounds){selection.syncBounds(bounds);renderer.syncBounds(bounds);input.syncBounds(bounds);},resizeFlight:()=>flight.resize(),cancelFlight:()=>flight.cancel()});
  const {measureInsets,denseFit,fitMapView,fitTransform,resize,layoutForView,centerCluster,centerOn,readStoredView,paintViewButtons,paintHero,setView,paintTagEmpty,visible,showRouteStatus,toast,readBounds,drawnInsets,drawnToolbarTop}=layout;
  selection.syncBounds(readBounds());
  const {autoTitleOf,paintDetail,measureTitleToggle,closeDetail,openViewer,refreshViewer,closeViewer,recordMapOverlay,consumeMapOverlay,rememberMapOpener,hideMoreMenu}=createLT56Detail({$,state,canvas,dateText,byId,resize,draw:(...a)=>draw(...a),startPlayback:(...a)=>startPlayback(...a),selectMoment,dismissBranchChooser:(...a)=>dismissBranchChooser(...a)});
  // #1096 잇기: 끄는 선·고리는 그리기 쪽에 겹그림으로 건넨다(모듈은 아래 입력보다 먼저 만든다).
  let connect = null;
  const connectOverlay = { under: c => connect?.under(c), over: c => connect?.over(c) };
  const renderer=createLT56Render({$,state,ctx,dpr,reduced,edges,byId,nodes,anchors,CLUSTERS,TAG_CLUSTERS,TAG_INDEX,BRANCH,pathById,initialBounds:readBounds(),w2s,s2w,visible,paint,paintAlpha,colorOf,readPlate,PALETTE,hexRgb,rgba,clamp,autoTitleOf,scheduleDraw,overlay:connectOverlay});
  const {hitTest,dotRadius,shouldDrawNode,nodeAlpha,dotThumbOf,bezierGeometry,pointBezier,edgeShown,draw,thumbs}=renderer;
  // #366 성능 원칙(#346): 유휴 rAF 0 — 상태가 바뀔 때 한 번 그리고, 재생·등장 연출 동안만 프레임을 반복한다.
  let rafPending = 0;
  const REVEAL_TOTAL = 1600;
  function revealAnimating() {
    return state.revealStart > 0 && performance.now() - state.revealStart < REVEAL_TOTAL;
  }
  function animating() {
    return flight.animating() || !!state.play?.active || !!state.animEdge || revealAnimating();
  }
  function scheduleDraw() {
    if (!rafPending) rafPending = requestAnimationFrame(frame);
  }
  function frame(now) {
    rafPending = 0;
    if (state.play?.active && state.animEdge && !state.branchPause) {
      state.animT += (now - last) / (reduced ? 80 : 760);
      if (state.animT >= 1) {
        state.animT = 1;
        playbackArrive();
      }
    }
    last = now;
    flight.tick(now);
    draw();
    if (animating()) scheduleDraw();
  }
  const playback=createLT56Playback({$,state,edges,byId,nodes,pathById,reduced,toast,setMode,scheduleDraw,showRouteStatus,pathSequenceForNode,selectMoment,rememberMapOpener,recordMapOverlay,consumeMapOverlay});
  const {playbackArrive,hideBranchChooser,dismissBranchChooser,chooseBranch}=playback;
  const flight = createLT56Flight({
    $, state, byId, edges, readBounds, fitTransform, scheduleDraw, autoTitleOf, openViewer, dateText,
    prepare() {
      const detailWasOpen = $('detail').classList.contains('open');
      overview(false);
      if (detailWasOpen) resize();
      state.hover = state.hoverEdge = null;
      $('edgeTip').classList.remove('show');
    }
  });
  flight.sync();
  function cancelPlayback(resetMode) {
    flight.cancel();
    playback.cancelPlayback(resetMode);
  }
  function startPlayback() {
    flight.cancel();
    playback.startPlayback();
  }
  let input = null;
  connect = createLT56Connect({$,state,canvas,byId,hitTest,edgeAt:(x,y)=>input.edgeAt(x,y),dotRadius,thumbRects:renderer.thumbRects,labels:renderer.labels,shouldDrawNode,w2s,paint,scheduleDraw,cancelFlight:()=>flight.cancel(),autoTitleOf,toast});
  input=createLT56Input({$,state,canvas,edges,byId,nodes,CLUSTERS,TAG_CLUSTERS,TAG_INDEX,initialBounds:readBounds(),s2w,w2s,denseFit,clamp,bezierGeometry,pointBezier,edgeShown,hitTest,selectTagCluster,selectCluster,clearSelection,selectMoment,cancelPlayback,setMode,applyPathHighlight,syncRibbon,scheduleDraw,cancelFlight:()=>flight.cancel(),connect});
  const {zoomAt}=input;
  // #518: 상세의 '책에서 보기'(#openMoment)는 셸이 문서 캡처 단계에서 맡는다(shell.mjs — 클릭을 잡아
  // track59 책 화면으로 옮기고, LT41.momentId로 지도에서 고른 그 순간을 연다). 이 자리에 개별 핸들러·안내를
  // 붙이면 캡처가 먼저라 실행되지 않는 죽은 코드가 된다(영어 프로토타입 안내가 그 예였다 — 제거).
  /* #951 ① '순간 N · 이어진 선 N개' — 단추가 아니라 위 단추 줄 아래 작은 글자다(셸의 links()도 같은 값을 쓴다). */
  function paintMapMeta() {
    const el = $('connection-tool');
    if (!el) return;
    const ids = new Set(LTDEMO.moments.map(m => m.id));
    const n = LTDEMO.edges.filter(e => ids.has(e.from) && ids.has(e.to)).length;
    el.textContent = tx('map.metaCount', { count: LTDEMO.moments.length, lines: n }, `순간 ${LTDEMO.moments.length} · 이어진 선 ${n}개`);
  }
  paintMapMeta();
  $('zoomIn').onclick = () => {
    zoomAt(1.18);
    scheduleDraw();
  };
  $('zoomOut').onclick = () => {
    zoomAt(0.84);
    scheduleDraw();
  };
  $('overviewBtn').onclick = () => overview();
  // #2290: 전체 화면은 트리(#2396)와 같은 방식 — 머리줄을 숨기고 지도만 크게 본다. Esc와 같은 단추로 돌아온다.
  const syncFullscreenBtn = () => { const btn = $('fullscreenBtn'); if (!btn) return; btn.setAttribute('aria-label', document.fullscreenElement ? tx('map.windowAria', null, '창으로 — 머리줄을 다시 보입니다') : tx('map.fullscreenMapAria', null, '전체 화면 — 머리줄을 숨기고 지도를 크게 봅니다')); btn.setAttribute('aria-pressed', String(!!document.fullscreenElement)); btn.title = tx('map.fullscreen', null, '전체 화면'); };
  $('fullscreenBtn')?.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen?.();
      else await document.documentElement.requestFullscreen?.();
    } catch {}
    syncFullscreenBtn();
  });
  document.addEventListener('fullscreenchange', syncFullscreenBtn);
  try { parent.document.addEventListener('fullscreenchange', syncFullscreenBtn); } catch {}
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !e.defaultPrevented && document.fullscreenElement) { (async () => { try { await document.exitFullscreen?.(); } catch {} syncFullscreenBtn(); })(); } });
  syncFullscreenBtn();
  /* 정적 글(HTML에 한국어 기본값으로 실려 있다)을 사전이 붙은 뒤·언어가 바뀔 때 다시 쓴다(#2570 결). */
  function repaintChrome() {
    document.title = tx('map.docTitle', null, '러브트리 4.1 · 관계 지도');
    const stage = $('stage');
    if (stage) stage.setAttribute('aria-label', tx('map.canvasAria', null, '순간 관계 지도 전체 보기. 방향키로 순간을 옮기고 Enter로 엽니다.'));
    const kb = $('mapKbHint');
    if (kb) kb.textContent = tx('map.kbHint', null, '첫 순간에서 시작해 순간들이 어떻게 이어졌는지 보는 지도입니다. 방향키로 순간을 옮기고 Enter로 그 순간을 열면 첫 순간부터 지나온 길이 밝아집니다. Esc로 선택을 풉니다.');
    const tagEmpty = $('tagEmpty');
    if (tagEmpty) {
      const h = tagEmpty.querySelector('h3');
      if (h) h.textContent = tx('map.tagEmptyTitle', null, '태그가 아직 없어요');
      const p = tagEmpty.querySelector('p');
      if (p) p.textContent = tx('map.tagEmptyBody', null, '태그를 달면 같은 태그의 순간이 묶음으로 보여요.');
      const b = $('tagSuggest');
      if (b) b.textContent = tx('map.tagSuggest', null, '태그 한 번에 제안받기');
    }
    const legendTitle = document.querySelector('.legend h3');
    if (legendTitle) legendTitle.textContent = tx('map.legendTitle', null, '순간 묶음');
    paintLegend();
    // 묶음 줄은 다시 만들지 않고 이미 있는 단추의 글자만 다시 쓴다(줄 구조·숨김 규칙은 처음 그릴 때 정해진 대로 둔다).
    const ribbon = $('mobileRibbon');
    if (ribbon) {
      if (state.view === 'tag') {
        ribbon.querySelectorAll('button[data-i]').forEach(b => {
          const c = TAG_CLUSTERS.find(x => x.index === Number(b.dataset.i));
          if (!c) return;
          const n = TAG_CLUSTERS.indexOf(c) + 1;
          const full = tx('map.groupFull', { n, name: groupName(c.name), count: c.count }, `${n}묶음 · ${c.name} · ${c.count}개`);
          b.textContent = tx('map.groupShort', { n, name: groupName(c.name) }, `${n}묶음 · ${c.name}`);
          b.setAttribute('aria-label', full);
          b.title = full;
        });
      } else if (state.view === 'network') {
        const yearRe = /^(\d{4}년 )/;
        const years = CLUSTERS.map(c => yearRe.exec(c.name)?.[1] || '');
        const sharedYear =
          CLUSTERS.length > 1 && years.every(Boolean) && new Set(years).size === 1 ? years[0] : '';
        ribbon.querySelectorAll('button[data-i]').forEach(b => {
          const i = Number(b.dataset.i), c = CLUSTERS[i];
          if (!c) return;
          b.textContent = clusterChip(i, sharedYear ? c.name.replace(yearRe, '') : c.name);
          const full = groupLabel(i);
          b.setAttribute('aria-label', full);
          b.title = full;
        });
      }
      syncRibbonFit();
    }
    const progress = document.querySelector('.progress-label');
    if (progress) progress.textContent = tx('map.progressLabel', null, '위에서 아래로');
    const treeTitle = $('treeTitleText');
    if (treeTitle && (treeTitle.textContent.trim() === '관계 지도' || treeTitle.textContent.trim() === 'Relationship map')) treeTitle.textContent = tx('map.titleDefault', null, '관계 지도');
    $('treeMenuPanel')?.setAttribute('aria-label', tx('map.treeMenuAria', null, '다른 트리'));
    document.querySelector('.view-switch')?.setAttribute('aria-label', tx('map.viewSwitchAria', null, '보기 방식 고르기'));
    const put = (id, key, fallback) => { const el = $(id); if (el) el.textContent = tx(key, null, fallback); };
    put('viewNet', 'map.viewNetwork', '이어진 길');
    put('viewConc', 'map.viewTag', '묶음');
    put('viewGraph', 'map.viewTime', '시간 순');
    $('overviewBtn')?.setAttribute('aria-label', tx('map.overview', null, '전체 맞춤'));
    const focusFirst = $('focusFirst');
    if (focusFirst) { const label = tx('map.focusFirst', null, '첫 순간 보기'); focusFirst.textContent = label; focusFirst.setAttribute('aria-label', label); }
    $('zoomOut')?.setAttribute('aria-label', tx('map.zoomOut', null, '지도 축소'));
    $('zoomIn')?.setAttribute('aria-label', tx('map.zoomIn', null, '지도 확대'));
    syncFullscreenBtn();
    const bgBtn = $('netBgBtn');
    if (bgBtn) { bgBtn.textContent = tx('map.bg', null, '배경'); bgBtn.setAttribute('aria-label', tx('map.bgMenuAria', null, '배경 메뉴')); }
    $('netBgMenu')?.setAttribute('aria-label', tx('map.bgMenuAria', null, '배경 메뉴'));
    const bgPut = (bg, key, fallback) => { const el = document.querySelector('#netBgMenu [data-bg="' + bg + '"]'); if (el) el.textContent = tx(key, null, fallback); };
    bgPut('auto', 'map.bgAuto', '테마 따라가기');
    bgPut('paper', 'map.bgPaper', '종이');
    bgPut('night', 'map.bgNight', '밤');
    put('helpBtn', 'map.help', '사용법');
    const flyBtn = $('mapFlyBtn');
    if (flyBtn) {
      const flyText = tx('map.fly', null, '날아가며 보기');
      const tnode = [...flyBtn.childNodes].find(n => n.nodeType === 3);
      if (tnode) tnode.textContent = ' ' + flyText;
      else flyBtn.textContent = flyText;
    }
    paintMapMeta();
    setMode(state.mode);
    const detail = $('detail');
    if (detail) detail.setAttribute('aria-label', tx('map.detailAria', null, '순간 상세'));
    $('detailClose')?.setAttribute('aria-label', tx('map.detailClose', null, '상세 닫기'));
    const connLabel = $('dConn')?.closest('.section')?.querySelector('.detail-label');
    if (connLabel) connLabel.textContent = tx('tree.panel.path', null, '이어진 순간');
    const openLarge = $('detailOpen');
    if (openLarge) {
      const aria = tx('map.openLargeAria', null, '크게 보기 — 이 순간의 사진·영상을 크게 봅니다');
      openLarge.textContent = tx('map.openLarge', null, '크게 보기');
      openLarge.setAttribute('aria-label', aria);
      openLarge.dataset.ltTip = aria;
    }
    put('detailMoreBtn', 'map.more', '⋯ 더 보기');
    $('detailMoreMenu')?.setAttribute('aria-label', tx('map.moreAria', null, '더 보기'));
    put('openMoment', 'map.openBook', '책에서 보기');
    put('detailHelpBtn', 'map.detailHelp', '지도 사용법');
    const titleToggle = $('detailTitleToggle');
    if (titleToggle && !$('detailTitle')?.classList.contains('is-expanded')) titleToggle.textContent = tx('map.titleShowAll', null, '제목 전체 보기');
    const viewer = $('ltViewer');
    if (viewer) {
      viewer.querySelector('.modal')?.setAttribute('aria-label', tx('map.openLarge', null, '크게 보기'));
      const vl = viewer.querySelector('.detail-label');
      if (vl) vl.textContent = tx('map.wordMoment', null, '순간');
    }
    put('closeViewer', 'map.backToMap', '지도로 돌아가기');
    put('branchChooserTitle', 'map.branchTitle', '여기서 경로가 갈라집니다');
    const branchBody = document.querySelector('#branchChooser p');
    if (branchBody) branchBody.textContent = tx('map.branchBody', null, '지금까지 온 길은 유지됩니다. 어느 감정 경로로 이어갈까요?');
  }
  addEventListener('load', () => { repaintChrome(); globalThis.LT41_I18N?.onLangChange?.(repaintChrome); }, { once: true });
  $('focusFirst').onclick = () => selectMoment(FIRST, true);
  $('viewNet').onclick = () => setView('network');
  $('viewConc').onclick = () => setView('tag');
  $('viewGraph').onclick = () => setView('time');
  window.__lovetreeStats = {
    moments: nodes.length,
    paths: paths.length,
    edges: edges.length,
    clusters: CLUSTERS.map(c => ({
      name: c.name,
      count: c.count,
      primaryPaths: paths.filter(p => p.cluster === c.index && p.kind === 'primary').length
    })),
    edgeKinds: edges.reduce((a, e) => ((a[e.kind] = (a[e.kind] || 0) + 1), a), {})
  };
  // 정보판의 최근 순간도 지도에서 쓰는 선택/상세 열기 함수로 처리한다.
  addEventListener('lt-wide-open-moment', e => {
    const node = byId[e.detail?.id];
    if (node?.kind === 'moment') selectMoment(node, true);
  });
  window.__lt = {
    edgeLen: () =>
      edges
        .filter(e => byId[e.a] && byId[e.b])
        .map(e => {
          const a = w2s(byId[e.a].x, byId[e.a].y),
            b = w2s(byId[e.b].x, byId[e.b].y);
          return Math.round(Math.hypot(b.x - a.x, b.y - a.y));
        }),
    compact: () => !!readBounds().NETFIT?.compact,
    dots: () =>
      nodes
        .filter(n => n.kind === 'moment' && shouldDrawNode(n))
        .map(n => {
          const p = w2s(n.x, n.y),
            r = dotRadius(n);
          const ra = nodeAlpha(n);
          const te = dotThumbOf(n, r, ra);
          return { id: n.id, x: p.x, y: p.y, r, first: !!n.first, thumb: !!te, tr: te };
        }),
    hubs: () =>
      state.view === 'tag'
        ? TAG_CLUSTERS.filter(shouldDrawNode).map(c => {
            const p = w2s(c.x, c.y);
            return { id: c.id, x: p.x, y: p.y, r: Math.max(10, c.hubR * state.scale) };
          })
        : state.view === 'time'
          ? []
          : CLUSTERS.filter(shouldDrawNode).map(c => {
              const p = w2s(c.x, c.y);
              return { id: c.id, x: p.x, y: p.y, r: Math.max(8, c.hubR * state.scale) };
            }),
    box: () => readBounds().BOX,
    labels: renderer.labels,
    edgeSegments: renderer.edgeSegments,
    fan: () => !!readBounds().NETFIT?.fan,
    thumbs: () => [...thumbs.entries()].map(([id, e]) => ({ id, ok: e.ok })),
    thumbsSettled: () => [...thumbs.values()].every(e => e.ready),
    thumbRects: renderer.thumbRects,
    measureInsets,
    resize,
    overview,
    originReveal,
    selectCluster,
    selectTagCluster,
    selectMoment,
    startPlayback,
    chooseBranch,
    state,
    connect: () => connect?.peek?.() || null,
    draw,
    edgeAt: (x, y) => input.edgeAt(x, y),
    bezierGeometry: renderer.bezierGeometry,
    pointBezier: renderer.pointBezier,
    CLUSTERS,
    TAG_CLUSTERS,
    nodes,
    edges,
    paths,
    pathById,
    FIRST
  };
  mobilePicker = LTMobileMoments({
    moments: LTDEMO.moments,
    selected: LTDEMO.get(),
    onSelect: id => selectMoment(byId[id], true),
    onOpen: id => {
      selectMoment(byId[id], true);
      $('openMoment').click();
    },
    openLabel: tx('map.openBookShort', null, '책 열기')
  });
  selection.setPicker(mobilePicker);
  addEventListener('resize', resize);
  /* #951 ①: 셸이 순간 고르기 줄을 늦게 붙이면(--lt-picker-top 아래) 그때 한 번 다시 맞춘다 —
   붙는 시점에 따라 판 위 여백이 달라져 같은 판이 다르게 그려지던 것을 막는다. */
  (function () {
    if (!('MutationObserver' in window)) return;
    let had = !!document.querySelector('.lt-moment-picker');
    // #2165 ①: 요약 판이 늦게 붙거나 사라지면 오른쪽 여백이 바뀌므로 그때도 다시 맞춘다.
    let hadPanel = !!document.querySelector('.lt1359-info');
    const ob = new MutationObserver(() => {
      const has = !!document.querySelector('.lt-moment-picker');
      const hasPanel = !!document.querySelector('.lt1359-info');
      if (has !== had || hasPanel !== hadPanel) {
        had = has;
        hadPanel = hasPanel;
        resize();
      }
    });
    ob.observe(document.body, { childList: true, subtree: true });
  })();
  /* #529: 지도 겹은 스크롤하지 않는다 — 화면 밖 창 안으로 초점이 가도 .app이 밀리지 않게 바로 되돌린다(overflow:clip을 모르는 브라우저용). */ (function () {
    const app = document.querySelector('.app');
    if (!app) return;
    app.addEventListener('scroll', () => {
      if (app.scrollLeft || app.scrollTop) {
        app.scrollLeft = 0;
        app.scrollTop = 0;
      }
    });
  })();
  /* 지도를 덮는 도구(머리·안내·순간 고르기·왼쪽 창·아래 줄)의 크기가 처음 맞춘 뒤에 바뀌면(셸이 순간 고르기 줄을 늦게 붙이거나 글자가 줄바꿈될 때)
   빈 곳이 달라진다. 그때 한 번 다시 맞춘다 — 그러지 않으면 여는 타이밍에 따라 지도가 16px쯤 다르게 놓였다. 크기가 실제로 바뀔 때만 돌아 유휴 그리기는 0. */
  (() => {
    if (typeof ResizeObserver === 'undefined') return;
    let seen = '';
    const SEL = ['.topbar', '.hero p', '.lt-screen-toolbar', '.lt-moment-picker', '.left-rail', '.mobile-ribbon', '#detail'],
      watched = new WeakSet();
    const check = (force = false) => {
      // #2212: measureInsets는 이미 1px 단위 정수다 — 반올림해 견주면 0.5px 안쪽 변화가 묻혀
      // 낡은 소수 상자가 그대로 남는다(같은 판을 두 번 열었을 때 점 자리가 어긋나던 까닭). 잰 값을 그대로 견준다.
      const i = measureInsets(),
        k = [i.top, i.left, i.right, i.bottom].join(',');
      /* #2240: 날아가며 보기 중에는 요약 판이 숨겨져 여백이 넓어지는데, 그때 다시 맞추면 끝난 뒤에도 넓은 상자가 남아 점이 어긋난다.
         비행 중에는 기준만 갱신하고 맞추지 않는다 — 끝난 뒤 첫 확인에서 원래 여백으로 다시 맞춘다. */
      if (state.flight) { seen = k; return; }
      if (k === seen) return;
      const first = !seen;
      seen = k;
      if (!first || force) resize();
    };
    /* #2226: 도구 줄이 '위치만' 옮겨 가면(크기 불변) RO는 못 잡는다. 이때는 RO가 마지막에 잰 값을
    기억하는 방식 대신, 지금 잰 여백을 마지막으로 그린 BOX의 기준 여백(drawnInsets)과 견주어 다시 맞춘다.
    문지름은 둘 — 도구 줄이 실제로 옮겨 갔고(그린 시점의 도구 줄 위자리와 다르고) 잰 여백이 그린
    기준과 다를 때만 다시 맞춘다. 히어로 연출(.dim)처럼 도구 줄 밖 요소의 임시 자리가 섞여도
    도구 줄이 제자리면 다시 재지 않는다. 도구 줄 위치 신호에서만 쓴다 — 일반 크기 변화는 check()가 맡는다. */
    const resettle = () => {
      if (state.flight) return;
      const bar = document.querySelector('.lt-screen-toolbar');
      const base = drawnToolbarTop();
      if (base == null) return;
      const top = bar ? bar.getBoundingClientRect().top : null;
      if (top == null || Math.abs(top - base) < 0.25) return;
      const i = measureInsets(),
        drawn = drawnInsets();
      if (drawn && [i.top, i.left, i.right, i.bottom].join(',') === [drawn.top, drawn.left, drawn.right, drawn.bottom].join(',')) return;
      resize();
    };
    const ro = new ResizeObserver(() => check()),
      watch = () => {
        for (const q of SEL) {
          const el = document.querySelector(q);
          if (el && !watched.has(el)) {
            watched.add(el);
            ro.observe(el);
            /* #2226: 도구 줄은 위치만 옮겨 갈 수 있다. 이동 그림이 끝나거나 취소된 지점에서도 한 번 더 재어 둔다 —
            이동이 없던 요소에서는 이 신호가 없고, 있어도 견줌이 같으면 아무 그리기도 없다. */
            if (q === '.lt-screen-toolbar') {
              const afterMove = () => requestAnimationFrame(() => requestAnimationFrame(() => resettle()));
              el.addEventListener('transitionend', afterMove);
              el.addEventListener('transitioncancel', afterMove);
            }
          }
        }
        check();
      };
    watch();
    new MutationObserver(watch).observe(document.body, { childList: true });
    const detail = document.querySelector('#detail');
    if (detail)
      new MutationObserver(watch).observe(detail, { attributes: true, attributeFilter: ['class'] });
    // #1609: 셸이 머리줄 높이를 재며 도구 줄의 top만 옮길 수 있다.
    // ResizeObserver는 크기만 보므로, 위치 변수 변화도 배치 갱신 대상으로 삼는다.
    const root = document.documentElement;
    let toolbarTop = root.style.getPropertyValue('--lt-toolbar-top');
    // #2290 후속: 셸이 넘긴 ＋ 단추 자리(--lt-fab-end-space)가 바뀌면 아래 여백이 달라지므로 다시 맞춘다.
    let fabEndSpace = root.style.getPropertyValue('--lt-fab-end-space');
    let positionCheckQueued = false;
    new MutationObserver(() => {
      const fabNext = root.style.getPropertyValue('--lt-fab-end-space');
      if (fabNext !== fabEndSpace) {
        fabEndSpace = fabNext;
        check(true);
        return;
      }
      const next = root.style.getPropertyValue('--lt-toolbar-top');
      if (next === toolbarTop) return;
      toolbarTop = next;
      if (positionCheckQueued) return;
      positionCheckQueued = true;
      /* #2226: 위치 변수는 도구 줄의 '위치만' 옮긴다(크기 불변) — RO는 이 이동을 못 잡는다.
      두 rAF 뒤에 한 번, 그리고 도구 줄의 그림 이동 시간이 끝난 뒤 +1프레임에 한 번 더 재어,
      임시 자리를 본 재검이 있어도 끝난 자리에서 다시 맞춘다. 이동이 없으면 견줌이 같아
      아무 그리기도 없다(유휴 그리기 0). */
      const toolbar = document.querySelector('.lt-screen-toolbar');
      let moveMs = 0;
      try {
        const cs = toolbar ? getComputedStyle(toolbar) : null;
        moveMs = cs ? Math.ceil(((parseFloat(cs.transitionDuration) || 0) + (parseFloat(cs.transitionDelay) || 0)) * 1000) : 0;
      } catch (e) {}
      const settle = () => requestAnimationFrame(() => requestAnimationFrame(() => {
        positionCheckQueued = false;
        check(true);
        // 그림 이동 시간이 0이어도 잰 좌표가 늦게 안정되는 구간을 '그린 BOX 기준'으로 한 번 더 짚는다(유한 두 번 — 유휴 반복 없음).
        setTimeout(resettle, moveMs + 34);
        setTimeout(resettle, moveMs + 250);
      }));
      settle();
    }).observe(root, { attributes: true, attributeFilter: ['style'] });
  })();
  /* #461 화면 문서 끝의 <style>(모바일 안내 문구 자리 등)은 이 스크립트 뒤에 읽힌다 — 문서를 다 읽은 뒤·글꼴이 온 뒤 한 번씩 덮개를 다시 재어 맞춘다(한 번뿐, 유휴 반복 없음). */ if (
    document.readyState === 'loading'
  )
    addEventListener('DOMContentLoaded', () => resize(), { once: true });
  addEventListener('load', () => resize(), { once: true });
  try {
    document.fonts?.ready?.then(() => resize());
  } catch (e) {}
  state.view = readStoredView();
  document.body.dataset.ltView = state.view;
  setupMobileRibbon();
  paintViewButtons();
  paintHero();
  paintLegend();
  function positionInitialMoment() {
    overview(false);
    /* #583 '이 순간 열기': 셸이 주소(#my/network?tree=…&moment=…)로 특정 순간을 열 때 프레임 주소에 ?open=<순간>을 붙여 보낸다 — 그 순간을 가운데 두고 고른 상태(상세 판 열림)로 연다. 주소 약속은 docs/HANDOFF.md. */ const openId =
      new URLSearchParams(location.search).get('open');
    const n =
      openId && byId[openId]?.kind === 'moment'
        ? byId[openId]
        : nodes.find(n => n.id === LTDEMO.get());
    if (n) {
      if (openId && n.id === openId) selectMoment(n, true);
      else state.selected = n;
    }
  }
  resize();
  last = performance.now();

  /* #1001 (3) + #2286: 같은 트리 안 순간 변경(고치기·삭제·이전 순간 바꾸기·연결·해제)·꼬리표·이름 신호는
     공용 저장소(LT41MomentStore)의 한 구독으로 받는다 — 지도를 다시 띄우지 않고 점·선·묶음을 부모
     LT41.tree에서 다시 읽어 결정적 배치로 같은 자리에 다시 그린다(기존 새로고침 계약 유지).
     고른 순간·보기·배율·열린 상세 판은 그대로 둔다(재적재 0).
     실제 기록(서버 트리) 기준 — 예시·공유는 읽기 전용이라 이 알림이 오지 않는다. */
  addEventListener('lt-title-ready', () => { if ($('detail').classList.contains('open') && state.selected) paintDetail(state.selected); scheduleDraw(); });
  addEventListener('lt-title-display-changed', () => {
    if ($('detail').classList.contains('open') && state.selected) paintDetail(state.selected);
    refreshViewer();
    scheduleDraw();
  });
  function rebuildMapFromStore(change) {
    if (!globalThis.LT41MomentStore?.snapshot?.()) return;
    if (typeof LTDEMO.refresh !== 'function' || !LTDEMO.refresh()) return;
    flight.cancel();
    flight.sync();
    const selId = state.selected?.id || null,
      detailOpen = $('detail').classList.contains('open');
    const view = state.view,
      scale = state.scale,
      tx = state.tx,
      ty = state.ty;
    TAG_DATA = LT56Model.tagGroups(LTDEMO.moments);
    TAG_GROUPS = TAG_DATA.groups;
    TAG_INDEX.clear();
    TAG_GROUPS.forEach((gr, i) => gr.ids.forEach(id => TAG_INDEX.set(id, i)));
    while (TAG_CLUSTERS.length > TAG_GROUPS.length) TAG_CLUSTERS.pop();
    TAG_GROUPS.forEach((gr, i) => {
      if (!TAG_CLUSTERS[i])
        TAG_CLUSTERS.push({
          id: `t${i}`,
          index: i,
          name: gr.name,
          sub: '',
          color: PALETTE()[i],
          x: 0,
          y: 0,
          count: gr.ids.length,
          hubR: 12,
          shelf: !!gr.shelf
        });
      else {
        TAG_CLUSTERS[i].name = gr.name;
        TAG_CLUSTERS[i].count = gr.ids.length;
        TAG_CLUSTERS[i].index = i;
        TAG_CLUSTERS[i].color = PALETTE()[i];
        TAG_CLUSTERS[i].shelf = !!gr.shelf;
      }
    });
    const g = LT56Model.pickGroups(LTDEMO.moments, LTDEMO.edges);
    GROUPS.length = 0;
    g.forEach(x => GROUPS.push(x));
    GROUP_INDEX.clear();
    GROUPS.forEach((gr, i) => gr.ids.forEach(id => GROUP_INDEX.set(id, i)));
    while (CLUSTERS.length > GROUPS.length) CLUSTERS.pop();
    GROUPS.forEach((gr, i) => {
      if (!CLUSTERS[i])
        CLUSTERS.push({
          id: `c${i}`,
          index: i,
          name: gr.name,
          sub: '',
          color: PALETTE()[i],
          x: 0,
          y: 0,
          count: gr.ids.length,
          hubR: 9
        });
      else {
        CLUSTERS[i].name = gr.name;
        CLUSTERS[i].count = gr.ids.length;
        CLUSTERS[i].index = i;
        CLUSTERS[i].color = PALETTE()[i];
      }
    });
    while (clusterPathIds.length < CLUSTERS.length) clusterPathIds.push([]);
    nodes.length = 0;
    LTDEMO.moments.forEach((m, i) => {
      const ci = GROUP_INDEX.get(m.id) ?? 0,
        c = CLUSTERS[ci],
        p = { x: c.x, y: c.y },
        j = i;
      const n = momentBase(ci, m.id, p.x, p.y, 0, `p${ci}_0`, j, i === 0);
      if (n.first) n.r = 10;
      Object.assign(n, {
        title: m.title,
        date: m.date,
        emotion: m.emotion,
        note: m.memo || '',
        why: m.whyNext || '',
        source: m.source || '예시 기록',
        mediaMetadata: m.mediaMetadata,
        image: m.image
      });
      nodes.push(n);
    });
    paths.length = 0;
    for (const k of Object.keys(pathById)) delete pathById[k];
    clusterPathIds.forEach(a => (a.length = 0));
    CLUSTERS.forEach((c, ci) => {
      const seq = nodes.filter(n => n.cluster === ci).map(n => n.id);
      addPath({
        id: `p${ci}_0`,
        cluster: ci,
        label: c.name,
        kind: 'primary',
        nodes: seq,
        children: [],
        branchAt: -1
      });
    });
    edges.length = 0;
    LTDEMO.edges.forEach((ed, i) =>
      addEdge({
        a: ed.from,
        b: ed.to,
        cluster: nodes.find(n => n.id === ed.from)?.cluster || 0,
        kind: ed.kind === 'related' ? 'related' : 'parent',
        pathId: nodes.find(n => n.id === ed.from)?.pathId,
        order: i,
        reason: ed.reason || ''
      })
    );
    FIRST = nodes[0];
    selection.updateFirst(FIRST);
    for (const k of Object.keys(byId)) delete byId[k];
    [...CLUSTERS, ...TAG_CLUSTERS, ...anchors, ...nodes].forEach(n => (byId[n.id] = n));
    BRANCH.clear();
    Object.entries(
      LTDEMO.edges
        .filter(ed => ed.kind === 'parent')
        .reduce((a, ed) => ((a[ed.from] = (a[ed.from] || 0) + 1), a), {})
    )
      .filter(([, c]) => c > 1)
      .forEach(([id]) => BRANCH.add(id));
    state.view = view;
    layoutForView();
    state.scale = scale;
    state.tx = tx;
    state.ty = ty;
    if (selId && byId[selId]?.kind === 'moment') {
      const n = byId[selId];
      state.selected = n;
      state.cluster = view === 'network' ? CLUSTERS[n.cluster] : null;
      state.mobileCluster = view === 'tag' ? (TAG_INDEX.get(n.id) ?? 0) : n.cluster;
      applyPathHighlight(n);
      if (detailOpen) paintDetail(n);
    } else if (selId) {
      clearSelection();
    }
    paintLegend();
    paintTagEmpty();
    paintMapMeta();
    setupMobileRibbon();
    paintViewButtons();
    connect?.refresh();
    scheduleDraw();
  }
  globalThis.LT41MomentStore?.subscribe?.(rebuildMapFromStore);
})();
