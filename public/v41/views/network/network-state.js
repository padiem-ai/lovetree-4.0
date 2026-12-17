// #2290 ④: 지도 공용 상태 한 벌. 지도 화면의 묶음(배치·그리기·입력·고르기·재생·날아가며 보기·잇기·옮기기)이
// 따로 들고 있던 값을 여기서 한 번 만들고, 입구(network.js)가 같은 그릇을 각 묶음에 건넨다.
// 각 묶음은 이 그릇을 읽고 바꾼다 — 복사본을 따로 두고 맞춰 주는 길(예전 publishBounds·syncBounds)은 없다.
// 값의 뜻과 처음 값만 여기서 정한다. 언제 바꾸는지는 각 묶음의 규칙 그대로다(보이는 동작 변화 없음).
function createLT56MapState({ mobile = innerWidth <= 640 } = {}) {
  const state = {
    // 화면 이동·확대 — 그림 좌표 → 화면 좌표(w2s). 손가락·바퀴·맞춤·날아가며 보기가 바꾼다.
    scale: 1,
    tx: 0,
    ty: 0,
    // 누르고 끄는 중(입력). pinched는 두 손가락 확대가 섞인 한 번의 누르기.
    drag: false,
    lastX: 0,
    lastY: 0,
    downX: 0,
    downY: 0,
    pinched: false,
    // 고른 것 — 마우스를 올린 점·선, 고른 순간, 고른 묶음.
    hover: null,
    selected: null,
    cluster: null,
    // 지금 장면(OVERVIEW·ORIGIN_REVEAL·CLUSTER_PATH_OVERVIEW 등)과 좁은 화면 여부.
    mode: 'OVERVIEW',
    mobile,
    mobileCluster: 0,
    // 첫 순간에서 길이 드러나는 연출.
    revealStart: 0,
    revealEdges: new Set(),
    // 길 따라 보기(재생).
    route: null,
    play: null,
    trail: new Set(),
    preview: new Set(),
    animEdge: null,
    animT: 0,
    branchPause: false,
    // 지금 보기: 'network'(이어진 길)·'time'(시간 순)·'tag'(묶음).
    view: 'network',
    pathIds: new Set(),
    pathEdges: new Set(),
    hoverEdge: null,
    // #2240 날아가며 보기 진행.
    flight: null,
    // #2240 2단계: 날아가며 보기로 지나온 선(끝낸 뒤에도 남는다)과 지금 켜지는 선.
    flightTrail: new Set(),
    flightLit: null
  };
  // 남는 상자(BOX)·보기별 배치 결과(NETFIT·CONCENTRIC·TAGFIT·TIMEFIT)·창 크기(vw·vh).
  // 배치(network-layout.js)만 쓰고, 그리기·입력·고르기는 읽기만 한다.
  const bounds = {
    BOX: { x: 0, y: 0, w: 1200, h: 800 },
    NETFIT: null,
    CONCENTRIC: null,
    TAGFIT: null,
    TIMEFIT: null,
    vw: 0,
    vh: 0
  };
  return { state, bounds };
}
