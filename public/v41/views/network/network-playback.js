// #1924: 지도 화면의 역할별 함수 묶음. 기존 실행 순서는 입구에서 연결한다.
function createLT56Playback({ $,state,edges,byId,nodes,pathById,reduced,toast,setMode,scheduleDraw,showRouteStatus,pathSequenceForNode,selectMoment,rememberMapOpener,recordMapOverlay,consumeMapOverlay }) {
  // 지도 안쪽 글: 사전(map.*)으로 그리고, 사전이 없으면 같은 한국어 문장을 쓴다(#2570 결).
  const tx = (key, vars, fallback) => { const s = globalThis.LT41_I18N?.t?.(key, vars); return s && s !== key ? s : fallback; };
  const GROUP_NAME_KEYS = { '감정 없음': 'map.group.noEmotion', '여러 감정': 'map.group.mixed', '기억': 'map.group.memories', '아직 묶음에 안 든': 'map.group.ungrouped', '설렘': 'map.emotion.excited', '위로': 'map.emotion.comfort', '벅참': 'map.emotion.overwhelmed', '그리움': 'map.emotion.longing', '고마움': 'map.emotion.grateful', '즐거움': 'map.emotion.joy', '몰입': 'map.emotion.focus', '호기심': 'map.emotion.curious', '애정': 'map.emotion.love', '기대': 'map.emotion.expectation', '끌림': 'map.emotion.drawn', '잔상': 'map.emotion.lingering', '따뜻함': 'map.emotion.warmth' };
  const groupName = name => { const v = String(name || ''); return v && GROUP_NAME_KEYS[v] && globalThis.LT41_I18N?.getLang?.() === 'en' ? tx(GROUP_NAME_KEYS[v], null, v) : v; };
  function cancelPlayback(resetMode = true) {
    state.play = null;
    state.animEdge = null;
    state.animT = 0;
    state.trail.clear();
    state.preview.clear();
    state.branchPause = false;
    hideBranchChooser();
    if (resetMode && state.mode === 'PATH_PLAYBACK')
      setMode(state.selected ? 'MOMENT_FOCUS' : 'CLUSTER_PATH_OVERVIEW');
    scheduleDraw();
  }
  function routeEdges(pid) {
    return LT56Model.routeEdges(pid, pathById, edges);
  }
  // 재생은 예시 판본에서만 연다. 실제 기록에는 경로 순서 데이터가 따로 없어(pathById는 두 판본 모두
  // 묶음에서 만든다) 데이터만으로 가를 수 없다 — 판단은 이 한 곳에서 한다.
  const canPlay = LTDEMO.example;
  let playbackOrigin = null;
  let playbackOpener = null;
  function startPlayback() {
    const n = state.selected;
    if (!n) {
      toast(tx('map.pickMoment', null, '먼저 순간을 선택하세요.'));
      return;
    }
    if (!canPlay) {
      toast(tx('map.playSelectHint', null, '실제 연결은 상단 부모·자식 및 관련 순간에서 선택하세요.'));
      return;
    }
    let p = pathSequenceForNode(n);
    if (!p || p.nodes.length < 2) {
      toast(tx('map.contextNode', null, '이 순간는 맥락 노드입니다. 주요 경로 순간를 선택하세요.'));
      return;
    }
    cancelPlayback(false);
    playbackOrigin = n;
    playbackOpener = document.activeElement;
    const start = Math.max(0, p.nodes.indexOf(n.id));
    const seq = p.nodes.slice(start);
    if (seq.length < 4 && start > 0) {
      p = pathById[p.id];
      state.selected = byId[p.nodes[0]];
    }
    state.play = {
      active: true,
      pathId: p.id,
      seq: p.nodes.slice(Math.max(0, p.nodes.indexOf(state.selected.id))),
      index: 0,
      currentId: state.selected.id
    };
    if (state.play.seq.length < 4) state.play.seq = p.nodes.slice(0);
    state.play.currentId = state.play.seq[0];
    state.mobileCluster = p.cluster;
    setMode('PATH_PLAYBACK');
    state.preview = new Set(routeEdges(p.id).map(e => e.id));
    showRouteStatus(
      tx('map.routePlay', { label: groupName(p.label) }, `경로 재생 · ${p.label}`),
      tx('map.routeSeqInfo', { count: state.play.seq.length }, `${state.play.seq.length}개 순간 sequence · 지나온 길 / 현재 / 앞으로 갈 길을 함께 유지합니다.`)
    );
    $('detail').classList.remove('open');
    nextPlaybackEdge();
  }
  function nextPlaybackEdge() {
    if (!state.play?.active) return;
    const p = pathById[state.play.pathId],
      seq = state.play.seq,
      i = state.play.index;
    if (i >= seq.length - 1) {
      state.play.active = false;
      state.animEdge = null;
      toast(tx('map.pathEndToast', null, '이 감정 경로의 끝까지 도착했습니다.'));
      showRouteStatus(tx('map.arrivedTitle', { label: groupName(p.label) }, `도착 · ${p.label}`), tx('map.arrivedInfo', { count: seq.length }, `${seq.length}개의 순간를 연속으로 따라왔습니다.`));
      scheduleDraw();
      return;
    }
    const currentId = seq[i],
      nextId = seq[i + 1],
      e = edges.find(e => e.a === currentId && e.b === nextId && e.pathId === state.play.pathId);
    if (!e) {
      state.play.index++;
      nextPlaybackEdge();
      return;
    }
    state.animEdge = e;
    state.animT = 0;
    state.preview.delete(e.id);
    state.play.currentId = currentId;
    const cur = byId[currentId];
    if (cur) toast(cur.why);
    scheduleDraw();
  }
  function playbackArrive() {
    if (!state.play) return;
    const e = state.animEdge;
    state.trail.add(e.id);
    state.play.index++;
    state.play.currentId = e.b;
    state.selected = byId[e.b];
    state.animEdge = null;
    state.animT = 0;
    scheduleDraw();
    const p = pathById[state.play.pathId],
      idxInPath = p.nodes.indexOf(e.b),
      children = idxInPath === p.branchAt ? p.children : [];
    if (children?.length) {
      state.branchPause = true;
      openBranchChooser(p, children);
      return;
    }
    setTimeout(nextPlaybackEdge, reduced ? 0 : 240);
  }
  function openBranchChooser(p, children) {
    const box = $('branchOptions');
    box.innerHTML = '';
    const continueBtn = document.createElement('button');
    continueBtn.textContent = tx('map.mainPathContinue', { label: groupName(p.label) }, `주경로 계속 · ${p.label}`);
    continueBtn.onclick = () => {
      state.branchPause = false;
      hideBranchChooser();
      nextPlaybackEdge();
    };
    box.appendChild(continueBtn);
    children.forEach(pid => {
      const cp = pathById[pid],
        b = document.createElement('button');
      b.textContent = tx('map.branchPick', { label: groupName(cp.label) }, `분기 선택 · ${cp.label}`);
      b.onclick = () => chooseBranch(pid);
      box.appendChild(b);
    });
    const chooser = $('branchChooser');
    rememberMapOpener(chooser, playbackOpener);
    recordMapOverlay('branchChooser');
    chooser.classList.add('open');
    toast(tx('map.branchToast', null, 'Branch point · 다음 감정 경로를 선택하세요.'));
  }
  function hideBranchChooser() {
    const chooser = $('branchChooser');
    if (!chooser.classList.contains('open')) return;
    consumeMapOverlay('branchChooser');
    chooser.classList.remove('open');
  }
  function dismissBranchChooser() {
    const origin = playbackOrigin;
    cancelPlayback();
    if (origin) selectMoment(origin, true);
  }
  function chooseBranch(pid) {
    const p = pathById[pid];
    if (!p) return;
    hideBranchChooser();
    state.branchPause = false;
    state.play.pathId = pid;
    state.play.seq = p.nodes.slice(0);
    state.play.index = 0;
    state.play.currentId = state.play.seq[0];
    state.selected = byId[state.play.currentId];
    state.preview = new Set(routeEdges(pid).map(e => e.id));
    showRouteStatus(
      tx('map.branchPlay', { label: groupName(p.label) }, `분기 경로 재생 · ${p.label}`),
      tx('map.branchSeqInfo', { count: p.nodes.length }, `${p.nodes.length}개의 순간 분기 sequence로 이어갑니다.`)
    );
    nextPlaybackEdge();
  }

  return {cancelPlayback,startPlayback,playbackArrive,hideBranchChooser,dismissBranchChooser,chooseBranch};
}
