// #1924: 지도 화면의 역할별 함수 묶음. 기존 실행 순서는 입구에서 연결한다.
function createLT56Playback({ $,state,edges,byId,nodes,pathById,reduced,toast,setMode,scheduleDraw,showRouteStatus,pathSequenceForNode,selectMoment,rememberMapOpener,recordMapOverlay,consumeMapOverlay }) {
  const tr = (key, vars, fallback) => { const text = globalThis.LT41_I18N?.t?.(key, vars); return text && text !== key ? text : fallback; };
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
      toast(tr('map.playNoSelection', {}, '먼저 순간을 선택하세요.'));
      return;
    }
    if (!canPlay) {
      toast(tr('map.playUsesTopConnections', {}, '실제 연결은 상단 부모·자식 및 관련 순간에서 선택하세요.'));
      return;
    }
    let p = pathSequenceForNode(n);
    if (!p || p.nodes.length < 2) {
      toast(tr('map.playContextMoment', {}, '이 순간는 맥락 노드입니다. 주요 경로 순간를 선택하세요.'));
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
      tr('map.playRouteTitle', { label: p.label }, `경로 재생 · ${p.label}`),
      tr('map.playRouteText', { count: state.play.seq.length }, `${state.play.seq.length}개 순간 sequence · 지나온 길 / 현재 / 앞으로 갈 길을 함께 유지합니다.`)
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
      toast(tr('map.playArrivedToast', {}, '이 감정 경로의 끝까지 도착했습니다.'));
      showRouteStatus(tr('map.playArrivedTitle', { label: p.label }, `도착 · ${p.label}`), tr('map.playArrivedText', { count: seq.length }, `${seq.length}개의 순간를 연속으로 따라왔습니다.`));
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
    continueBtn.textContent = tr('map.playContinueMain', { label: p.label }, `주경로 계속 · ${p.label}`);
    continueBtn.onclick = () => {
      state.branchPause = false;
      hideBranchChooser();
      nextPlaybackEdge();
    };
    box.appendChild(continueBtn);
    children.forEach(pid => {
      const cp = pathById[pid],
        b = document.createElement('button');
      b.textContent = tr('map.playChooseBranch', { label: cp.label }, `분기 선택 · ${cp.label}`);
      b.onclick = () => chooseBranch(pid);
      box.appendChild(b);
    });
    const chooser = $('branchChooser');
    rememberMapOpener(chooser, playbackOpener);
    recordMapOverlay('branchChooser');
    chooser.classList.add('open');
    toast(tr('map.playBranchToast', {}, 'Branch point · 다음 감정 경로를 선택하세요.'));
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
      tr('map.playBranchTitle', { label: p.label }, `분기 경로 재생 · ${p.label}`),
      tr('map.playBranchText', { count: p.nodes.length }, `${p.nodes.length}개의 순간 분기 sequence로 이어갑니다.`)
    );
    nextPlaybackEdge();
  }

  return {cancelPlayback,startPlayback,playbackArrive,hideBranchChooser,dismissBranchChooser,chooseBranch};
}
