// 관계 지도의 순수 계산 한 벌. 화면(network.js)이 실제로 이 함수들을 부른다.
// 일반 스크립트로 불러오고(node 시험은 import), window.LT56Model 하나로 노출한다.
(typeof window !== 'undefined' ? window : globalThis).LT56Model = (() => {
  // 갈래 점: 중심 c에서 각도·진행률로 뻗은 점. 홀수/짝수 갈래는 좌우로 다르게 휜다.
  function branchPoint(c, angle, step, len, branchIndex) {
    const t = step / (len - 1);
    const curve = Math.sin(t * Math.PI) * (0.10 + branchIndex * 0.012);
    const radius = c.spread * (0.16 + 0.78 * t);
    const ax = angle + curve * (branchIndex % 2 ? 1 : -1);
    return {
      x: c.x + Math.cos(ax) * radius + Math.sin(t * 5 + branchIndex) * 12,
      y: c.y + Math.sin(ax) * radius * 0.80 + Math.cos(t * 4 + branchIndex) * 10
    };
  }

  // 묶음 나누기: 한 묶음에 7개 안팎, 묶음은 최대 6개(색 6가지). 작은 트리는 묶음을 억지로 6개로 쪼개지 않는다(#461).
  // 40개 → 7개씩 6묶음, 36개 → 6개씩 6묶음, 15개 → 5개씩 3묶음, 5개 → 한 묶음.
  function groupSizeFor(total) {
    const groups = Math.min(6, Math.ceil(Math.max(0, total) / 7));
    return Math.max(1, Math.ceil(total / Math.max(1, groups)));
  }

  // 짧은 제목: 길면 잘라 '…'을 붙인다.
  function shortTitle(text, max = 8) {
    const t = String(text ?? '').trim();
    return t.length > max ? `${t.slice(0, Math.max(1, max - 1))}…` : t;
  }

  // 묶음 나누기(#601 '순간 묶음' 다시 정하기): 7개씩 자르기를 버리고 감정별로 묶는다.
  // 감정은 순간에 저장된 값(도메인 6감정 + 가져온 기록의 커스텀 감정)이고, 색도 6벌이라 묶음도 최대 6개 —
  // 남는 감정은 여섯 번째 묶음에 합친다('여러 감정'). 순서는 데이터에 처음 나온 순서(같은 데이터면 같은 묶음).
  function emotionGroups(moments) {
    const nameOf = m => String(m?.emotion ?? '').trim() || '아직 고르지 않음';
    const names = [], indexOf = {};
    for (const m of moments || []) if (!(nameOf(m) in indexOf)) { indexOf[nameOf(m)] = names.length; names.push(nameOf(m)); }
    const groups = names.map(name => ({ name, ids: [] }));
    for (const m of moments || []) groups[indexOf[nameOf(m)]].ids.push(m.id);
    if (groups.length > 6) return [...groups.slice(0, 5), { name: '여러 감정', ids: groups.slice(5).flatMap(g => g.ids) }];
    return groups;
  }

  // 점 이름표의 제목(#601): 빠른 추가의 자동 제목('youtube.com에서 간직한 순간')은 제목이 아니라
  // 사이트 이름이므로, 영상 제목(mediaMetadata.title)·마음 한마디를 먼저 쓰고 정말 없을 때만 사이트 이름을 보인다.
  function labelTitle(m) {
    const raw = String(m?.title ?? '').trim();
    const auto = /^(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d{1,5})?에서 간직한 순간$/i;
    if (auto.test(raw)) {
      const better = String(m?.mediaMetadata?.title || '').trim() || String(m?.note ?? m?.memo ?? '').trim();
      if (better) return better;
      return raw.replace(/에서 간직한 순간$/, '') || raw;
    }
    return raw;
  }

  // 월별 묶음(#601 '데이터에 맞는 쪽'): 사슬·깊은 나무는 시간 순서가 모양과 일치하므로 월별이 어긋나지 않는다.
  // 같은 월은 날짜 순서에서 본디 연속이다. 월이 6개를 넘으면 이어지는 월을 합쳐 색 6벌 이하로 뭉친다.
  function monthGroups(moments) {
    // #638: 순간 날짜는 실제 기록의 'YYYY-MM-DD'와 예시 판본의 'YYYY.MM.DD' 두 모양이 있다.
    // 예전에는 키를 slice(0,7)로 만들어 두고('2026-11') 이름을 '.'로 나눴으므로 실제 기록에서
    // '2026-11년 NaN월'이 됐다. 키를 'YYYY-MM' 한 벌로 정규화하고 이름도 같은 키에서 읽는다 —
    // 두 모양이 한 트리에 섞여도 같은 월로 묶인다.
    const key = m => { const matched = String(m?.date || '').trim().match(/^(\d{4})[.\-/](\d{1,2})/); return matched ? `${matched[1]}-${matched[2].padStart(2, '0')}` : ''; };
    const list = (moments || []).slice().sort((a, b) => key(a).localeCompare(key(b)) || String(a?.createdAt || '').localeCompare(String(b?.createdAt || '')));
    const months = [...new Set(list.map(key))].filter(Boolean).sort();
    const tx = (key, vars, fallback) => { const text = globalThis.LT41_I18N?.t?.(key, vars); return text && text !== key ? text : fallback; };
    if (!months.length) return [{ name: tx('map.groupMemory', {}, '기억'), ids: list.map(m => m.id) }];
    const per = Math.ceil(months.length / 6), groups = [];
    const ym = s => { const [y, m] = s.split('-'); return { y, m: String(Number(m)) }; };
    const monthName = chunk => {
      const short = (y, m) => globalThis.LT41_I18N?.getLang?.() === 'en'
        ? new Date(Date.UTC(Number(y), Number(m) - 1, 1)).toLocaleString('en-US', { month: 'short', timeZone: 'UTC' })
        : String(Number(m));
      if (chunk.length === 1) { const { y, m } = ym(chunk[0]); return tx('map.monthSingle', { year: y, month: short(y, m) }, `${y}년 ${m}월`); }
      const a = ym(chunk[0]), b = ym(chunk[chunk.length - 1]);
      return a.y === b.y
        ? tx('map.monthRangeSameYear', { year: a.y, from: short(a.y, a.m), to: short(b.y, b.m) }, `${a.y}년 ${a.m}–${b.m}월`)
        : tx('map.monthRangeCrossYear', { fromYear: a.y, from: short(a.y, a.m), toYear: b.y, to: short(b.y, b.m) }, `${a.y}년 ${a.m}월 – ${b.y}년 ${b.m}월`);
    };
    for (let i = 0; i < months.length; i += per) {
      const chunk = months.slice(i, i + per);
      groups.push({ name: monthName(chunk), ids: list.filter(m => chunk.includes(key(m))).map(m => m.id) });
    }
    return groups;
  }

  // 데이터에 맞는 묶음 고르기(#601): 한 순간에 8개 이상 이어진 부채꼴 나무(대표 트리 모양)는 공간 묶음이
  // 없어 색으로 감정을 보인다 — 감정별. 사슬·깊은 나무는 감정이 사슬을 따라 섞여 있어 감정별로 흩어지므로
  // 시간이 모양과 일치하는 월별로 묶는다. 고른 쪽이 한 묶음뿐이면 그대로 돌려 판을 숨긴다(감정으로 억지로 나누지 않는다).
  function pickGroups(moments, edges) {
    const fan = bfsOrder(moments || [], edges || []).fanHeavy;
    return fan ? emotionGroups(moments) : monthGroups(moments);
  }

  // 묶음 하나의 이름·개수(#461): 번호 범위 대신 묶음 첫 순간의 제목으로 — "첫인상부터 7개".
  // moments가 없으면(예전 호출) 번호 범위로 남긴다.
  function clusterSpan(index, groupSize, total, moments) {
    const count = Math.max(0, Math.min(groupSize, total - index * groupSize));
    const head = moments?.[index * groupSize];
    const name = head
      ? (count > 1 ? `${shortTitle(head.title, 7)}부터 ${count}개` : shortTitle(head.title, 9))
      : `순간 ${String(index * groupSize + 1).padStart(2, '0')}–${String(Math.min((index + 1) * groupSize, total)).padStart(2, '0')}`;
    return { name, sub: '', count };
  }

  // #461 지도를 펼칠 빈 곳: 창에서 지도를 덮는 도구(위 머리·안내 문구, 왼쪽 패널, 아래 순간 줄)를 뺀 상자.
  // 창이 아주 좁거나 낮아(준비 중인 iframe 등) 남는 곳이 거의 없으면 덮개를 무시하고 창 전체를 쓴다 — 배율·반지름이 음수가 되지 않는다.
  function fitBox(vw, vh, insets = {}, pad = 16) {
    const side = k => Math.max(0, Number(insets[k]) || 0);
    let box = { x: side('left') + pad, y: side('top') + pad, w: vw - side('left') - side('right') - 2 * pad, h: vh - side('top') - side('bottom') - 2 * pad };
    if (!(box.w >= 40) || !(box.h >= 40)) box = { x: 8, y: 8, w: vw - 16, h: vh - 16 };
    box.w = Math.max(40, box.w || 0);
    box.h = Math.max(40, box.h || 0);
    return box;
  }

  // 묶음 칸 나누기: 칸이 정사각형에 가깝고 빈 칸이 적은 열×행을 고른다 — 가로로 넓은 화면은 가로로, 세로로 긴 화면은 세로로 펼쳐진다.
  function gridFor(k, w, h) {
    if (!(k > 0) || !(w > 0) || !(h > 0)) return { cols: 1, rows: 1 };
    let best = null;
    for (let cols = 1; cols <= k; cols++) {
      const rows = Math.ceil(k / cols), empty = cols * rows - k;
      if (empty >= cols) continue;
      const score = Math.abs(Math.log((w / cols) / (h / rows))) + 0.35 * empty / k;
      if (!best || score < best.score - 1e-9) best = { cols, rows, score };
    }
    return { cols: best.cols, rows: best.rows };
  }

  // 연결선 베지에: 화면 좌표 두 점과 연결 종류로 조절점을 만든다.
  function bezierGeometry(A, B, kind) {
    const dx = B.x - A.x, dy = B.y - A.y;
    let bend = 12;
    if (['bridge', 'bridgeSecondary', 'origin'].includes(kind)) bend = Math.min(64, Math.abs(dx) * 0.10 + 18);
    const sign = dx >= 0 ? 1 : -1;
    return {
      A,
      B,
      cp1: { x: A.x + dx * 0.34 + sign * bend, y: A.y + dy * 0.28 },
      cp2: { x: B.x - dx * 0.30 - sign * bend * 0.55, y: B.y - dy * 0.26 }
    };
  }

  // 경로에 실제로 놓인 연결: 이웃한 두 순간을 잇는 연결을 순서대로 고른다.
  function routeEdges(pid, pathById, edges) {
    const p = pathById[pid];
    if (!p) return [];
    const out = [];
    for (let i = 0; i < p.nodes.length - 1; i++) {
      const e = edges.find((x) => x.a === p.nodes[i] && x.b === p.nodes[i + 1] && x.pathId === pid);
      if (e) out.push(e);
    }
    return out;
  }

  // ===== #366 보기별 배치(2026-11-10) — 나무형·AI 후보 점을 나중에 꽂기 쉽게 보기 함수를 여기 한 벌에 모은다. =====

  // 베지어 위의 점과 접선 방향: 선 위 방향 화살표·선 올리기(연결 이유)에 쓴다.
  function bezierPoint(g, t) {
    const u = 1 - t;
    const x = u*u*u*g.A.x + 3*u*u*t*g.cp1.x + 3*u*t*t*g.cp2.x + t*t*t*g.B.x;
    const y = u*u*u*g.A.y + 3*u*u*t*g.cp1.y + 3*u*t*t*g.cp2.y + t*t*t*g.B.y;
    const dx = 3*u*u*(g.cp1.x - g.A.x) + 6*u*t*(g.cp2.x - g.cp1.x) + 3*t*t*(g.B.x - g.cp2.x);
    const dy = 3*u*u*(g.cp1.y - g.A.y) + 6*u*t*(g.cp2.y - g.cp1.y) + 3*t*t*(g.B.y - g.cp2.y);
    return { x, y, dx, dy };
  }

  // 부모 연결 인접 목록: from(이전 순간) → to(다음 순간). 관련 연결(related)은 단계·길 계산에 넣지 않는다.
  function childrenMap(edges) {
    const childrenOf = {};
    for (const e of edges) {
      if (e.kind !== 'parent') continue;
      (childrenOf[e.from] = childrenOf[e.from] || []).push(e.to);
    }
    return childrenOf;
  }

  // 단계 계산: 첫 순간(parentId가 없는 순간)이 0단계, 바로 이어진 순간부터 1단계·2단계…(부모 연결 BFS).
  // 부모 연결로 닿지 않는 순간은 가장 바깥 단계로 물린다(이상 데이터 방어 — 화면 밖으로 나가지 않게).
  function treeLevels(moments, edges) {
    const first = moments.find(m => m.first) || moments[0];
    const childrenOf = childrenMap(edges);
    const levelOf = {};
    let frontier = first ? [first.id] : [];
    if (first) levelOf[first.id] = 0;
    let level = 0, maxLevel = 0;
    while (frontier.length) {
      const next = [];
      for (const id of frontier) for (const c of childrenOf[id] || []) if (!(c in levelOf)) { levelOf[c] = level + 1; next.push(c); }
      level++;
      if (next.length) maxLevel = level;
      frontier = next;
    }
    for (const m of moments) if (!(m.id in levelOf)) { maxLevel += 1; levelOf[m.id] = maxLevel; }
    return { firstId: first?.id || null, levelOf, maxLevel, childrenOf };
  }

  // 첫 순간부터 이 순간까지 지나온 길: 부모 연결을 거슬러 올라가 first → 순간 순서로 돌려준다.
  // 부모 연결이 끊긴 순간은 자기 자신 하나만(길 강조 대상이 없어도 해제 동작은 같다).
  function originPath(momentId, moments, edges) {
    if (!moments?.some(m => m.id === momentId)) return [];
    const parentOf = {};
    for (const e of edges) if (e.kind === 'parent') parentOf[e.to] = e.from;
    const { firstId } = treeLevels(moments, edges);
    const chain = [];
    let cur = momentId, guard = moments.length + 2;
    while (cur && guard-- > 0) {
      chain.push(cur);
      if (cur === firstId) break;
      cur = parentOf[cur];
    }
    chain.reverse();
    return chain[0] === firstId ? chain : [momentId];
  }

  // 길 강조 세기 표(#366): 밝힌 길 / 흐린 나머지. 화면(network.js)은 이 값만 쓴다(강도가 여기 한 곳에 고정된다).
  const pathEmphasis = Object.freeze({ lit: 0.95, dim: 0.05, litNode: 1, dimNode: 0.14, hubDim: 0.2 });

  // 선 위 연결 이유(relation): 빈 이유는 '' — 화면은 ''면 표시를 생략한다(#366).
  function relationText(edge) {
    return typeof edge?.reason === 'string' ? edge.reason.trim() : '';
  }

  // #583 부채꼴 나무 판정과 배치 순서: 첫 순간부터 부모 연결을 따라 너비 우선(BFS)으로 순서를 세고,
  // 한 순간의 자식이 fanMin(기본 8)개 이상이면 '부채꼴 나무'로 본다 — 대표 트리처럼 첫 순간 하나에
  // 순간 대부분이 이어진 평평한 나무다. 닿지 않는 순간은 순서 맨 뒤에 붙인다(빠짐없이).
  function bfsOrder(moments, edges, fanMin = 8) {
    const ids = new Set(moments.map(m => m.id));
    const childrenOf = {};
    for (const e of edges) if (e.kind === 'parent' && ids.has(e.from) && ids.has(e.to)) (childrenOf[e.from] = childrenOf[e.from] || []).push(e.to);
    const first = moments.find(m => m.first) || moments[0];
    const order = [], seen = new Set();
    if (first) { order.push(first.id); seen.add(first.id); }
    let frontier = first ? [first.id] : [];
    while (frontier.length) {
      const next = [];
      for (const id of frontier) for (const c of childrenOf[id] || []) if (!seen.has(c)) { seen.add(c); order.push(c); next.push(c); }
      frontier = next;
    }
    for (const m of moments) if (!seen.has(m.id)) order.push(m.id);
    const fanHub = Object.keys(childrenOf).reduce((best, id) => childrenOf[id].length > (childrenOf[best]?.length || 0) ? id : best, null);
    const fanOut = fanHub ? childrenOf[fanHub].length : 0;
    return { order, childrenOf, fanHub, fanHeavy: fanOut >= fanMin };
  }

  // 그물형 배치(#461): 화면에 맞게 펼친다. 결과는 화면 좌표(배율 1 = 전체 보기)다.
  // ① 묶음을 화면 비율에 맞는 칸(gridFor)에 나눠 앉힌다 — 넓은 화면은 가로로, 좁고 긴 화면은 세로로.
  //    칸은 지그재그 순서(1줄 왼→오, 2줄 오→왼)라 이웃 묶음이 붙어 있고, 덜 찬 마지막 줄은 가운데로 모은다(빈 띠 쏠림 방지).
  // ② 묶음 안 순간은 칸에 맞춘 타원 위에(12시부터 시계 방향). 묶음 점은 타원 가운데.
  //    #2509: 타원 위 순서는 날짜 순이 아니라 묶음 안 이어짐(부모 연결)을 따라간 깊이 우선 순서다 — 이어진 두 순간이 고리에서
  //    이웃하고, 한 갈래는 고리의 한 구간을 차지해 묶음 안 선이 서로·고리 가운데를 가로지르지 않는다(볼록한 자리의 나무는 이 순서면 교차 0).
  // ③ 점 반지름은 가장 가까운 이웃·묶음 점과 겹치지 않을 만큼만(최대 dotR). 첫 순간은 고리까지 firstR로 본다.
  // ④ #2509: 묶음 사이 선은 묶음 쌍마다 가장 짧은 선 하나만 대표로 남긴다(bridgeKeep). 나머지는 화면이 고른 순간의 길에서만 그린다.
  // opts.candidates는 나중에 AI가 제안하는 흐린 후보 점이 들어올 자리(이슈 #366 기록) — 지금은 받기만 한다.
  function networkLayout(moments, opts = {}) {
    // 전달받은 실제 화면 폭에 따라 다시 계산한다. 컴팩트 지도는 그대로 둔다.
    const width = Number(opts.viewportWidth) || 0;
    // #2546: 좁은 화면(휴대폰 첫 맞춤)은 상자 안 여백과 무리 상한을 줄여 남은 영역을 거의 다 쓴다. 넓은 화면은 그대로 둔다.
    const narrow = width > 0 && width <= 640;
    if (width >= 1200 && moments.length > 8 && opts.box) {
      const grow = Math.min(72, opts.box.w * .045);
      opts = { ...opts, box: { ...opts.box, x: opts.box.x - grow, w: opts.box.w + grow * 2 } };
    }
    void opts.candidates;
    const box = opts.box || { x: 0, y: 0, w: opts.width || 1200, h: opts.height || 800 };
    // #601: 묶음은 감정별(opts.groups — 순간 id 배열의 배열)이다. 없으면(옛 부름) 예전처럼 순서대로 7개씩 자른다.
    const groups = Array.isArray(opts.groups) && opts.groups.some(g => Array.isArray(g) && g.length) ? opts.groups : null;
    const n = moments.length;
    const gs = groups ? Math.max(1, ...groups.map(g => (g || []).length)) : groupSizeFor(n);
    const k = groups ? groups.length : Math.max(1, Math.ceil(n / gs));
    const slot = {};
    if (groups) groups.forEach((ids, g) => (ids || []).forEach((id, j) => { slot[id] = { g: Math.min(k - 1, g), j, size: Math.max(1, (ids || []).length) }; }));
    else moments.forEach((m, i) => { const g = Math.min(k - 1, Math.floor(i / gs)); slot[m.id] = { g, j: i - g * gs, size: Math.min(gs, n - g * gs) }; });
    const { cols, rows } = gridFor(k, box.w, box.h);
    const cw = box.w / cols, ch = box.h / rows;
    const maxR = opts.dotR ?? 5, firstR = opts.firstR ?? 20, gap = opts.gap ?? 8, hubR = opts.hubR ?? 9, inset = opts.inset ?? 12;
    // #583 부채꼴 나무(한 순간에 8개 이상 이어짐): 묶음 칸으로 쪼개지 않고 한 고리에 펼친다 —
    // 첫 순간에서 뻗는 선이 여러 묶음을 가로지르며 엉키던 모양(평평한 26순간 트리)을 없앤다.
    // 순간은 첫 순간부터 BFS 순서로 고리 위에 앉히고(형제가 이웃해 부채꼴로 읽힌다), 묶음 점은
    // 색·범례가 뜻하는 대상이 없어 화면에 내지 않는다(network.js가 hubs가 비었을 때 치운다).
    const tree = bfsOrder(moments, edgesOf(opts), opts.fanMin ?? 8);
    if (!opts.forceGrid && tree.fanHeavy) return fanLayout(moments, box, opts, tree, { maxR, firstR, gap, hubR, inset });
    // #951 ②: 순간이 적으면(≤8) 묶음 칸으로 쪼개 화면 끝까지 벌리지 않고, 상자 가운데 작은 무리로 모은다.
    // 첫 순간은 가운데, 나머지는 반지름 r의 고리에 앉아 가장 먼 두 점도 2r ≤ 상한(기본 240px) 안에 든다.
    // #1095: 꼬리표 묶음 보기는 forceGrid로 부채꼴 판정을 건너뛰고 칸 거품으로 그린다.
    // #2546: 좁은 화면에서는 작은 무리 상한(240px) 대신 상자 전체를 쓴다. 넓은 화면(PC)에서는 덩어리 상자가 영역의 약 78%가 되게 키운다.
    if (!opts.forceGrid && n > 0 && n <= (opts.compactMax ?? 8)) return compactLayout(moments, box, narrow ? { ...opts, compactSpan: Math.max(opts.compactSpan ?? 0, 100000) } : opts, tree, { maxR, firstR, gap, hubR, inset });
    // #869: 묶음 점(타원 가운데)부터 영역 안쪽 여백(가로·세로 10% 이상) 안에 앉힌다 — 묶음 칸이 상자 전체(작은 트리)이거나
    // 가장자리 칸이면 타원이 상자 끝까지 늘어나 노드가 모서리에 붙고 시작 순간에서 뻗는 선이 화면 끝·하단 링크 줄까지 갔다.
    // 묶음 점이 안쪽에 모이면 노드도 묶음 원·시작 노드 근처에 모인다.
    const mx = narrow ? Math.min(16, box.w * 0.1) : box.w * 0.1, my = narrow ? Math.min(16, box.h * 0.1) : box.h * 0.1, iw = box.w - 2 * mx, ih = box.h - 2 * my;
    if (!opts.forceGrid) orderSlotsByTree(moments, slot, edgesOf(opts));
    const hubs = [];
    for (let i = 0; i < k; i++) {
      const row = Math.floor(i / cols), inRow = Math.min(cols, k - row * cols);
      let col = i - row * cols;
      if (row % 2) col = inRow - 1 - col;
      const shift = (cols - inRow) / 2;
      hubs.push({ x: box.x + mx + (col + shift + 0.5) * (iw / cols), y: box.y + my + (row + 0.5) * (ih / rows), w: iw / cols, h: ih / rows });
    }
    // 칸 안 타원: 가장자리에서 inset+점 반지름만큼 들어오고(위아래는 맨 위에 앉는 첫 순간의 고리 firstR까지), 납작함은 2배까지만.
    let rx = Math.max(6, cw / 2 - inset - maxR), ry = Math.max(6, ch / 2 - Math.max(inset + maxR, firstR + 2));
    rx = Math.min(rx, ry * 2); ry = Math.min(ry, rx * 2);
    // #869: 타원도 안쪽 여백 안에 머물게 한다. 이웃 묶음이 있으면 타원 꼭대기 둘이 맞닿지 않을 간격(점 반지름+간격의 절반)까지 막는다.
    const gx = cols > 1 ? iw / cols / 2 - maxR - gap / 2 : Infinity;
    const gy = rows > 1 ? ih / rows / 2 - maxR - gap / 2 : Infinity;
    const points = {}, firstIdx = Math.max(0, moments.findIndex(m => m.first));
    // turn[g]·flip[g]: #2509 묶음 고리를 몇 자리 돌려 앉힐지(기본 0 = 12시부터)와 거꾸로(반시계) 앉힐지.
    const turn = [], flip = [];
    const ringPoint = (g, j, size) => {
      const at = (flip[g] ? -j : j) + (turn[g] || 0);
      const c = hubs[g], th = -Math.PI / 2 + (2 * Math.PI * ((at % size + size) % size)) / size;
      const f = size === 1 ? 0.55 : 1;
      const rX = Math.max(6, Math.min(rx, gx, c.x - (box.x + mx), (box.x + box.w - mx) - c.x));
      const rY = Math.max(6, Math.min(ry, gy, c.y - (box.y + my), (box.y + box.h - my) - c.y));
      return { x: c.x + Math.cos(th) * rX * f, y: c.y + Math.sin(th) * rY * f };
    };
    const place = () => moments.forEach((m) => {
      const { g, j, size } = slot[m.id] || { g: 0, j: 0, size: 1 };
      points[m.id] = ringPoint(g, j, size);
    });
    place();
    // #2509: 대표 선이 자기·상대 고리 안을 가로질러 묶음 안 선과 엇갈리지 않도록 묶음 고리를 돌린다. 묶음마다 돌릴 자리를 다 견주어
    // (곧은 선분으로 본) 엇갈림이 가장 적은 자리, 같으면 대표 선이 가장 짧은 자리를 고른다. 시계·반시계 두 방향을 다 본다.
    // 첫 순간이 든 묶음은 돌리지 않고 방향만 본다(첫 순간은 늘 12시).
    // 고리 위 이웃 관계(이어진 순간끼리 이웃)는 그대로다. 60순간에서도 견줌은 수십만 번 안쪽이라 1ms 남짓이다.
    let chosenKeep = null;
    if (!opts.forceGrid) {
      const firstGroup = slot[moments[firstIdx]?.id]?.g;
      const all = edgesOf(opts).filter(e => e && (e.kind === 'parent' || e.kind === 'related') && slot[e.from] && slot[e.to]);
      const keep = chosenKeep = bridgeRepresentatives(all, slot, points);
      const shown = all.filter(e => slot[e.from].g === slot[e.to].g || keep.has(e.from + '>' + e.to));
      const cross = (p1, p2, p3, p4) => {
        const d = (u, v, w) => (v.x - u.x) * (w.y - u.y) - (v.y - u.y) * (w.x - u.x);
        const d1 = d(p3, p4, p1), d2 = d(p3, p4, p2), d3 = d(p1, p2, p3), d4 = d(p1, p2, p4);
        return d1 * d2 < 0 && d3 * d4 < 0;
      };
      for (let g = 0; g < k; g++) {
        const mine = shown.filter(e => slot[e.from].g !== slot[e.to].g && (slot[e.from].g === g || slot[e.to].g === g));
        const size = mine.length ? slot[slot[mine[0].from].g === g ? mine[0].from : mine[0].to].size : 0;
        if (!mine.length || size < 2) continue;
        const at = id => (slot[id].g === g ? ringPoint(g, slot[id].j, size) : points[id]);
        let bestTurn = 0, bestFlip = false, bestScore = Infinity;
        for (let t = 0; t < (g === firstGroup ? 1 : size); t++) for (const f of [false, true]) {
          turn[g] = t; flip[g] = f;
          let hits = 0, len = 0;
          for (const e of mine) {
            const A = at(e.from), B = at(e.to);
            len += Math.hypot(A.x - B.x, A.y - B.y);
            for (const o of shown) {
              if (o === e || o.from === e.from || o.from === e.to || o.to === e.from || o.to === e.to) continue;
              if (cross(A, B, at(o.from), at(o.to))) hits++;
            }
          }
          const score = hits * 1e6 + len;
          if (score < bestScore - 1e-9) { bestScore = score; bestTurn = t; bestFlip = f; }
        }
        turn[g] = bestTurn; flip[g] = bestFlip;
        place();
      }
    }
    // 점 반지름: 이웃(같은 묶음)·묶음 점과 gap 이상 떨어지는 가장 큰 값(2.5~maxR).
    const ids = moments.map(m => m.id);
    const firstId = moments[firstIdx]?.id;
    const byGroup = [];
    for (const id of ids) { const g = slot[id]?.g ?? 0; (byGroup[g] = byGroup[g] || []).push(id); }
    let dotR = maxR;
    const fits = r => {
      for (let g = 0; g < k; g++) {
        const list = byGroup[g] || [];
        for (let i = 0; i < list.length; i++) {
          const a = points[list[i]], ra = list[i] === firstId ? Math.max(firstR, r) : r;
          if (hubs[g] && Math.hypot(a.x - hubs[g].x, a.y - hubs[g].y) < ra + hubR + gap) return false;
          for (let j = i + 1; j < list.length; j++) {
            const b = points[list[j]], rb = list[j] === firstId ? Math.max(firstR, r) : r;
            if (Math.hypot(a.x - b.x, a.y - b.y) < ra + rb + gap) return false;
          }
        }
      }
      return true;
    };
    while (dotR > 2.5 && !fits(dotR)) dotR -= 0.25;
    const bridgeKeep = chosenKeep;
    return { points, hubs, groupSize: gs, cols, rows, cell: { w: iw / cols, h: ih / rows }, rx, ry, dotR, hubR, box, ...(bridgeKeep ? { bridgeKeep } : {}) };
  }

  // #2509 묶음 안 고리 순서: 묶음 안에서만 이어진 부모 연결로 숲을 만들고, 뿌리(묶음 밖에서 들어오거나 부모가 없는 순간)를
  // 묶음에 적힌 순서(날짜 순)대로 돌며 깊이 우선으로 센다. 첫 순간이 든 묶음은 첫 순간의 갈래를 맨 앞에 둔다(첫 순간은 늘 12시).
  // slot[id].j만 바꾼다(묶음·크기는 그대로) — 같은 데이터면 같은 순서다.
  function orderSlotsByTree(moments, slot, edges) {
    const members = [];
    for (const m of moments) { const sl = slot[m.id]; if (sl) (members[sl.g] = members[sl.g] || []).push(m.id); }
    for (const list of members) if (list) list.sort((a, b) => slot[a].j - slot[b].j);
    const parentOf = {};
    for (const e of edges) if (e?.kind === 'parent' && slot[e.from] && slot[e.to] && !(e.to in parentOf)) parentOf[e.to] = e.from;
    const firstId = (moments.find(m => m.first) || moments[0])?.id;
    members.forEach((list, g) => {
      if (!list?.length) return;
      const inGroup = id => slot[parentOf[id]]?.g === g;
      const kids = {};
      for (const id of list) if (inGroup(id)) (kids[parentOf[id]] = kids[parentOf[id]] || []).push(id);
      const roots = list.filter(id => !inGroup(id));
      if (firstId && slot[firstId]?.g === g) {
        let top = firstId, guard = list.length;
        while (inGroup(top) && guard-- > 0) top = parentOf[top];
        roots.splice(roots.indexOf(top), 1);
        roots.unshift(top);
      }
      const seq = [], seen = new Set();
      const visit = id => { if (seen.has(id)) return; seen.add(id); seq.push(id); for (const c of kids[id] || []) visit(c); };
      for (const r of roots) visit(r);
      for (const id of list) visit(id); // 고리처럼 닿지 않는 순간(이상 데이터)도 빠짐없이
      // 첫 순간이 뿌리 갈래 안쪽에 있으면(첫 순간의 부모가 같은 묶음) 첫 순간을 맨 앞으로 돌려 12시에 둔다.
      const at = firstId ? seq.indexOf(firstId) : -1;
      const ordered = at > 0 ? [...seq.slice(at), ...seq.slice(0, at)] : seq;
      ordered.forEach((id, j) => { slot[id] = { ...slot[id], j }; });
    });
  }

  // #2509 묶음 사이 대표 선: 서로 다른 묶음을 잇는 연결(부모·관련)은 묶음 쌍마다 두 끝이 가장 가까운 것을 후보로 두고,
  // 그 가운데 묶음들을 하나로 잇는 데 필요한 것만 남긴다(묶음 수 - 1개 이하). 시간이 이웃한 묶음(번호 차 1) 쌍을 먼저,
  // 같은 조건이면 짧은 것을 먼저 고른다 — 멀리 떨어진 묶음을 잇는 긴 선이 가운데 묶음을 가로지르지 않게 한다.
  // 결과는 'from>to' 열쇠 묶음(Set). 묶음 안 연결은 늘 그리므로 여기 넣지 않는다.
  function bridgeRepresentatives(edges, slot, points) {
    const best = new Map();
    for (const e of edges) {
      if (!e || (e.kind !== 'parent' && e.kind !== 'related')) continue;
      const a = slot[e.from], b = slot[e.to], pa = points[e.from], pb = points[e.to];
      if (!a || !b || !pa || !pb || a.g === b.g) continue;
      const lo = Math.min(a.g, b.g), hi = Math.max(a.g, b.g), pair = lo + ':' + hi, d = Math.hypot(pa.x - pb.x, pa.y - pb.y);
      const cur = best.get(pair);
      if (!cur || d < cur.d - 1e-9) best.set(pair, { d, lo, hi, key: e.from + '>' + e.to });
    }
    const root = {};
    const find = g => { while (root[g] !== undefined && root[g] !== g) g = root[g]; return g; };
    const keep = new Set();
    for (const c of [...best.values()].sort((x, y) => (x.hi - x.lo === 1 ? 0 : 1) - (y.hi - y.lo === 1 ? 0 : 1) || x.d - y.d || x.key.localeCompare(y.key))) {
      const ra = find(c.lo), rb = find(c.hi);
      if (ra === rb) continue;
      root[ra] = rb; root[rb] = root[rb] ?? rb;
      keep.add(c.key);
    }
    return keep;
  }

  // #951 ② 작은 무리: 순간 8개 이하는 화면 가운데에 모으고 선 길이 상한(기본 240px)을 지킨다.
  // 첫 순간은 무리 가운데, 나머지는 반지름 r의 고리에 앉힌다(고리 지름 = 상한).
  // #2509: 고리 순서는 깊이 우선(이어진 순간이 고리에서 이웃)이고, 고리 위 간격은 일곱 자리 간격(2π/7)을 넘지 않는다 —
  // 점이 셋이면 첫 순간 옆 두 점이 고리 반대편에 놓여 둘을 잇는 선이 첫 순간을 가로지르던 것을 막는다.
  // 고리가 한쪽으로 쏠리므로 다 앉힌 뒤 무리 전체를 옮겨 점들의 가운데가 상자 가운데에 오게 한다.
  function compactLayout(moments, box, opts, tree, sizes) {
    const { maxR, firstR, gap, hubR, inset } = sizes, n = moments.length;
    const mid = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
    // #2546(개정): 좁은 화면에서는 세로 여유도 inset+점 반지름까지만 남겨 무리를 키운다.
    const narrow = opts.viewportWidth > 0 && opts.viewportWidth <= 640;
    // #2546 PC: 넓은 화면에서도 작은 무리가 가운데에 작게 모이지 않게, 덩어리 상자 폭·높이가 영역의 약 78%가 되도록 타원으로 키운다.
    const wide = !narrow && box.w > 640;
    const span = Math.max(80, Math.min(opts.compactSpan ?? 240, box.w - 2 * (inset + maxR), box.h - 2 * (inset + (narrow ? maxR : Math.max(firstR, maxR)))));
    let r = span / 2;
    const rootId = tree.order[0];
    const rest = [];
    const seen = new Set([rootId]);
    const visit = id => { for (const c of tree.childrenOf[id] || []) if (!seen.has(c)) { seen.add(c); rest.push(c); visit(c); } };
    if (rootId) visit(rootId);
    for (const id of tree.order) if (!seen.has(id)) { seen.add(id); rest.push(id); }
    const place = (rr, ry = rr) => {
      const pts = {};
      pts[rootId] = { x: mid.x, y: mid.y };
      if (rest.length) {
        const slots = Math.max(7, rest.length), step = (2 * Math.PI) / slots;
        const start = rest.length < slots ? -((rest.length - 1) * step) / 2 : 0;
        rest.forEach((id, j) => {
          const th = start + step * j;
          pts[id] = { x: mid.x + Math.cos(th) * rr, y: mid.y + Math.sin(th) * ry };
        });
        const all = Object.values(pts);
        if (narrow || wide) {
          // #2546(개정): 좁은 화면에서는 무게중심이 아니라 덩어리 상자 가운데를 상자 가운데에 맞춘다.
          // #2546 PC: 넓은 화면도 덩어리 상자 가운데를 상자 가운데에 맞춘다(무게중심으로 옮기면 한쪽 끝이 상자 밖으로 나간다).
          const bcx = (Math.min(...all.map(p => p.x)) + Math.max(...all.map(p => p.x))) / 2, bcy = (Math.min(...all.map(p => p.y)) + Math.max(...all.map(p => p.y))) / 2;
          for (const p of all) { p.x += mid.x - bcx; p.y += mid.y - bcy; }
        } else {
          const dx = mid.x - all.reduce((a, p) => a + p.x, 0) / all.length, dy = mid.y - all.reduce((a, p) => a + p.y, 0) / all.length;
          for (const p of all) { p.x += dx; p.y += dy; }
        }
      }
      return pts;
    };
    let points = place(r);
    if (rest.length) {
      const slots = Math.max(7, rest.length), step = (2 * Math.PI) / slots;
      // 고리 위에서 이웃끼리 gap 이상 떨어지게 반지름을 조금 키운다(점 반지름은 아래에서 줄여 맞춘다).
      const minR = (gap + 2 * maxR) / (2 * Math.sin(Math.PI / slots));
      r = Math.max(r, Math.min(minR, span / 2));
      points = place(r);
    }
    if (narrow && rest.length) {
      // #2546(개정): 좁은 화면에서는 무리의 폭이나 높이가 영역을 거의 꽉 채울 때까지 반지름을 키운다(점 중심이 여백 안에 머무는 범위에서).
      const pad = inset + maxR;
      const fitsR = rr => Object.values(place(rr)).every(p => p.x >= box.x + pad && p.x <= box.x + box.w - pad && p.y >= box.y + pad && p.y <= box.y + box.h - pad);
      for (let guard = 0; guard < 40 && fitsR(r * 1.04); guard++) r *= 1.04;
      points = place(r);
    }
    let rx = r, ry = r;
    if (wide && rest.length) {
      // #2546 PC: 원으로 키우면 넓은 상자에서 높이만 차고 폭은 작게 남는다 — 단위 고리 상자의 폭·높이 비율만큼 가로·세로를 따로 맞춰 덩어리 상자 자체가 영역의 약 78%를 쓰게 한다.
      const slots = Math.max(7, rest.length), step = (2 * Math.PI) / slots;
      const start = rest.length < slots ? -((rest.length - 1) * step) / 2 : 0;
      const us = [{ x: 0, y: 0 }, ...rest.map((_, j) => { const th = start + step * j; return { x: Math.cos(th), y: Math.sin(th) }; })];
      const fw = Math.max(...us.map(p => p.x)) - Math.min(...us.map(p => p.x)), fh = Math.max(...us.map(p => p.y)) - Math.min(...us.map(p => p.y));
      const pad = inset + maxR;
      const targetW = Math.min(box.w * 0.78, box.w - 2 * pad), targetH = Math.min(box.h * 0.78, box.h - 2 * pad);
      if (fw > 1e-9 && targetW > 0) rx = targetW / fw;
      if (fh > 1e-9 && targetH > 0) ry = targetH / fh; else ry = rx;
      points = place(rx, ry);
    }
    const center = { ...points[rootId] };
    // 점 반지름: 이웃·첫 순간과 gap 이상 떨어지는 가장 큰 값(2.5~maxR) — 다른 배치와 같은 규칙.
    const ids = tree.order.slice();
    const firstId = ids[0];
    let dotR = maxR;
    const fits = rr => {
      for (let i = 1; i < ids.length; i++) {
        const a = points[ids[i]];
        if (Math.hypot(a.x - points[firstId].x, a.y - points[firstId].y) < Math.max(firstR, rr) + rr + gap) return false;
        for (let j = i + 1; j < ids.length; j++) {
          const b = points[ids[j]];
          if (Math.hypot(a.x - b.x, a.y - b.y) < rr + rr + gap) return false;
        }
      }
      return true;
    };
    while (dotR > 2.5 && !fits(dotR)) dotR -= 0.25;
    return { points, hubs: [], groupSize: n, cols: 1, rows: 1, cell: { w: box.w, h: box.h }, rx, ry, dotR, hubR, box, center, compact: true, fanHub: tree.fanHub, order: tree.order.slice() };
  }

  // #583 부채꼴 배치: 가장 많이 이어진 순간(첫 순간)을 상자 가운데에 두고, 나머지 순간을 상자에 맞춘
  // 타원 고리 위에 BFS 순서로 앉힌다(12시부터 시계 방향 — 형제가 이웃해 부채꼴로 읽힌다). 선은
  // 가운데에서 고리로 뻗는 방사형이 되어 서로 교차하지 않는다. 결과는 그물형과 같은 모양(points·cell·dotR)이고
  // fan:true·fanHub(가운데 순간)·center·order를 덜어 준다 — 화면이 이름표 방향·묶음 점 처리에 쓴다.
  function fanLayout(moments, box, opts, tree, sizes) {
    const { maxR, firstR, gap, hubR, inset } = sizes, n = moments.length;
    const center = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
    let layoutBox = { ...box };
    for (;;) {
      let rx = Math.max(6, layoutBox.w / 2 - inset - maxR), ry = Math.max(6, layoutBox.h / 2 - Math.max(inset + maxR, firstR + 2));
      // #869: 그물 보기의 부채꼴 나무도 노드를 영역 안쪽 여백(가로·세로 10% 이상) 안에 둔다 —
      // 타원이 상자 끝까지 늘어나 선이 화면 끝·하단 링크 줄까지 뻗던 모양을 막는다.
      // #2546: 좁은 화면에서는 상한을 풀어 상자 끝(inset만큼 안쪽)까지 쓴다.
      const capFrac = opts.viewportWidth > 0 && opts.viewportWidth <= 640 ? 0.5 : 0.4;
      rx = Math.max(6, Math.min(rx, layoutBox.w * capFrac)); ry = Math.max(6, Math.min(ry, layoutBox.h * capFrac));
      const ringCount = n - 1;
      const arc = [{ x: center.x, y: center.y - ry, len: 0 }];
      for (let i = 1; i <= 720; i++) {
        const th = -Math.PI / 2 + (2 * Math.PI * i) / 720;
        const x = center.x + Math.cos(th) * rx, y = center.y + Math.sin(th) * ry;
        const prev = arc[i - 1];
        arc.push({ x, y, len: prev.len + Math.hypot(x - prev.x, y - prev.y) });
      }
      const perimeter = arc[720].len;
      const ringPoints = Array.from({ length: ringCount }, (_, j) => {
        const target = (perimeter * j) / ringCount;
        let i = 1;
        while (i < 720 && arc[i].len < target) i++;
        const a = arc[i - 1], b = arc[i], t = (target - a.len) / Math.max(0.0001, b.len - a.len);
        return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      });
      const points = {};
      tree.order.forEach((id, j) => {
        if (j === 0) { points[id] = { x: center.x, y: center.y }; return; }
        points[id] = ringPoints[j - 1];
      });
      // 점 반지름: 고리 위 이웃과 겹치지 않는 가장 큰 값(1~maxR). 선택 점 2px와 최소 여백 2px를 예약한다.
      const ids = tree.order.slice(1), firstId = tree.order[0];
      const fits = r => {
        for (let i = 0; i < ids.length; i++) {
          const a = points[ids[i]];
          if (Math.hypot(a.x - points[firstId].x, a.y - points[firstId].y) < Math.max(firstR, r + 2) + r + 2 + gap) return false;
          for (let j = i + 1; j < ids.length; j++) {
            const b = points[ids[j]];
            if (Math.hypot(a.x - b.x, a.y - b.y) + 0.001 < r + 2 + r + 2 + 2) return false;
          }
        }
        return true;
      };
      let dotR = maxR;
      while (dotR > 1 && !fits(dotR)) dotR -= 0.25;
      if (n > 60) while (dotR >= 1 && !fits(dotR)) dotR -= 0.25;
      if (dotR >= 1 && (n <= 60 || fits(dotR))) return {
        points, hubs: [], groupSize: n, cols: 1, rows: 1, cell: { w: layoutBox.w, h: layoutBox.h },
        rx, ry, dotR, hubR, box: layoutBox, center, fan: true, fanHub: tree.fanHub,
        order: tree.order.slice()
      };
      const w = layoutBox.w * 1.25, h = layoutBox.h * 1.25;
      layoutBox = { x: center.x - w / 2, y: center.y - h / 2, w, h };
    }
  }

  // 부채꼴 판정에 쓸 parent 연결: opts.edges(화면이 넘겨 주는 실제 연결)가 없으면 빈 연결로 본다 —
  // 연결 없이 배치만 부를 때(옛 부름)도 예전 동작을 그대로 유지한다.
  function edgesOf(opts) { return Array.isArray(opts.edges) ? opts.edges : []; }

  // 동심원형 배치: 첫 순간을 가운데, 1단계·2단계… 순서대로 바깥 원에(#366).
  // 같은 부모의 자식은 부모의 부채꼴 안에 하위 무게만큼 나눠 붙이고(부모 근처에 모임),
  // 같은 단계 이웃끼리 직선거리가 겹치지 않을 최소 반지름을 단계별로 계산한다.
  // #461 화면 맞춤:
  //  - 부모 연결이 없는 다른 시작 순간은 첫 순간에 기대어 자기 갈래를 갖는다(예전엔 하나마다 바깥 원을 새로 차지해 40개 예시가 30겹이 됐다).
  //  - 자식이 하나뿐인 순간은 부채꼴 안에서 조금씩 돌아가며 놓는다 — 한 줄로 이어진 트리도 한 방향 바늘처럼 몰리지 않는다.
  //  - 화면 상자(opts.box)에 맞춰 키운다(작은 트리도 작게 남지 않는다). 가로·세로는 따로 맞추되 납작함은 2배까지만.
  //    점 간격은 작은 쪽 축척 이상으로만 늘어나므로, 점 반지름(nodeR×min(1,축척))과 겹치지 않는다.
  // opts.candidates는 나중에 AI가 제안하는 흐린 후보 점이 들어올 자리(이슈 #366 기록) — 지금은 받기만 한다.
  function concentricLayout(moments, edges, opts = {}) {
    const width = opts.width || 1200, height = opts.height || 800;
    const pad = opts.pad ?? 46;
    const box = opts.box || { x: pad, y: pad, w: Math.max(20, width - 2 * pad), h: Math.max(20, height - 2 * pad) };
    const nodeR = opts.nodeR ?? 4.5;
    const gap = opts.gap ?? 8;
    const firstR = opts.firstR ?? nodeR;
    void opts.candidates;
    const minGap = 2 * nodeR + gap;
    const t = treeLevels(moments, edges);
    const firstId = t.firstId;
    const center = { x: opts.cx ?? box.x + box.w / 2, y: opts.cy ?? box.y + box.h / 2 };
    const points = {};
    if (!firstId) return { points, center, radii: [0], scale: 1, sx: 1, sy: 1, levelOf: t.levelOf, maxLevel: t.maxLevel, firstId, dotR: 0, firstDotR: 0 };
    // 0) 배치용 나무: 부모 연결 + (부모 없는 다른 시작 순간 → 첫 순간). 한 순간은 먼저 닿은 부모 하나에만 매단다.
    const ids = new Set(moments.map(m => m.id));
    const hasParent = new Set(edges.filter(e => e.kind === 'parent' && ids.has(e.from)).map(e => e.to));
    const linkOf = {};
    for (const [from, kids] of Object.entries(t.childrenOf)) linkOf[from] = kids.slice();
    for (const m of moments) if (m.id !== firstId && !hasParent.has(m.id)) (linkOf[firstId] = linkOf[firstId] || []).push(m.id);
    const levelOf = { [firstId]: 0 }, kidsOf = {};
    let frontier = [firstId], maxLevel = 0;
    while (frontier.length) {
      const next = [];
      for (const id of frontier) for (const c of linkOf[id] || []) {
        if (!ids.has(c) || c in levelOf) continue;
        levelOf[c] = levelOf[id] + 1; maxLevel = Math.max(maxLevel, levelOf[c]);
        (kidsOf[id] = kidsOf[id] || []).push(c); next.push(c);
      }
      frontier = next;
    }
    // 서로만 가리키는 고리처럼 그래도 닿지 않는 순간: 가장 바깥 단계에, 첫 순간에 기대 둔다(좌표가 NaN이 되지 않게).
    for (const m of moments) if (!(m.id in levelOf)) { maxLevel += 1; levelOf[m.id] = maxLevel; (kidsOf[firstId] = kidsOf[firstId] || []).push(m.id); }
    // 1) 하위 무게: 자신 + 자손 수. 부채꼴을 나누는 기준.
    const weightOf = {};
    const weight = id => {
      if (weightOf[id]) return weightOf[id];
      let w = 1;
      for (const c of kidsOf[id] || []) w += weight(c);
      return (weightOf[id] = w);
    };
    // 2) 각도 배분: 부모의 부채꼴을 자식 무게만큼 나눠 물려준다. 첫 순간은 위(12시)에서 시작.
    //    자식이 하나면 같은 부채꼴을 물려주되 부채꼴 폭의 0.3만큼 돌린 자리에 둔다(부채꼴 안에서 감아 돈다).
    const angleOf = {};
    const assign = (id, a0, a1, at) => {
      angleOf[id] = at;
      const ch = kidsOf[id] || [];
      if (!ch.length) return;
      const span = a1 - a0;
      if (ch.length === 1) {
        const turn = span > 0.6 ? a0 + ((at - a0 + span * 0.3) % span + span) % span : at;
        assign(ch[0], a0, a1, turn);
        return;
      }
      const total = ch.reduce((s, c) => s + weight(c), 0);
      let cur = a0;
      for (const c of ch) { const part = span * (weight(c) / total); assign(c, cur, cur + part, cur + part / 2); cur += part; }
    };
    assign(firstId, -Math.PI / 2, 3 * Math.PI / 2, -Math.PI / 2);
    // 3) 단계별 반지름: 이전 단계보다 링 간격 이상 + 같은 단계 이웃 각도 차로 겹침이 없는 반지름. 1단계는 첫 순간 고리 바깥.
    const byLevel = Array.from({ length: maxLevel + 1 }, () => []);
    for (const m of moments) if (m.id !== firstId) byLevel[levelOf[m.id]].push(m.id);
    const radii = [0];
    for (let L = 1; L <= maxLevel; L++) {
      const items = byLevel[L].slice().sort((a, b) => angleOf[a] - angleOf[b]);
      let r = Math.max(radii[L - 1] + minGap, L === 1 ? firstR + nodeR + gap : 0);
      for (let i = 0; i < items.length; i++) {
        const prev = items[(i - 1 + items.length) % items.length];
        const raw = Math.abs(angleOf[items[i]] - angleOf[prev]);
        const d = Math.min(raw, 2 * Math.PI - raw); // 이웃은 감김 방향의 짧은 호 기준
        if (items.length < 2) continue;
        if (d > 1e-9) r = Math.max(r, minGap / (2 * Math.sin(d / 2)));
        else r = Math.max(r, (items.length * minGap) / (2 * Math.PI));
      }
      radii[L] = r;
    }
    // 4) 화면 맞춤: 실제로 뻗은 가로·세로 범위(첫 순간 포함)를 상자에 맞추고, 그 범위의 가운데를 상자 가운데에 둔다.
    //    원의 중심(첫 순간)은 범위 가운데에서 비켜설 수 있다 — 한쪽으로만 뻗은 트리가 상자 한쪽에 빈 띠를 남기지 않게.
    //    범위가 아주 좁으면(한 줄로만 뻗음) 바닥(바깥 원 반지름의 0.7배)을 두어 지나치게 늘이지 않는다.
    const rMax = radii[maxLevel] || minGap;
    let x0 = 0, x1 = 0, y0 = 0, y1 = 0;
    for (const m of moments) {
      const r = radii[levelOf[m.id]] || 0, th = angleOf[m.id];
      x0 = Math.min(x0, Math.cos(th) * r); x1 = Math.max(x1, Math.cos(th) * r);
      y0 = Math.min(y0, Math.sin(th) * r); y1 = Math.max(y1, Math.sin(th) * r);
    }
    const spanX = Math.max(x1 - x0, rMax * 0.7), spanY = Math.max(y1 - y0, rMax * 0.7);
    const ax = Math.max(8, box.w - 2 * (nodeR + 2)), ay = Math.max(8, box.h - 2 * (nodeR + 2));
    let sx = ax / spanX, sy = ay / spanY;
    const scale = Math.min(sx, sy);
    sx = Math.min(sx, scale * 2); sy = Math.min(sy, scale * 2);
    if (opts.cx == null) center.x = box.x + box.w / 2 - ((x0 + x1) / 2) * sx;
    if (opts.cy == null) center.y = box.y + box.h / 2 - ((y0 + y1) / 2) * sy;
    for (const m of moments) {
      const r = radii[levelOf[m.id]] || 0, th = angleOf[m.id];
      points[m.id] = { x: center.x + Math.cos(th) * r * sx, y: center.y + Math.sin(th) * r * sy };
    }
    const k = Math.min(1, scale);
    return { points, center, radii, scale, sx, sy, levelOf, maxLevel, firstId, dotR: nodeR * k, firstDotR: firstR * k, minGap: minGap * scale };
  }

  // #1095 묶음(꼬리표 무리): 같은 가수·노래·무대·멤버 꼬리표가 2개 이상 모일 때만 허브(거품)를 만든다.
  // graph-model.mjs의 허브·1차 소속 규칙을 캔버스 한 벌로 옮긴 것 — 종류 우선순위 무대>노래>멤버>가수,
  // 허브 종류는 가수·노래·무대·멤버만(활동기·감정·종류 없는 옛 꼬리표는 허브가 아니다), 표기 차이는
  // tags.mjs tagKey와 같은 기준으로 하나로 센다(NFKC 소문자·따옴표·마침표·공백 정리).
  // #1924 55번: 클래식 스크립트라 tags.mjs를 부르지 못해 옮겨 적은 사본이다 — 밑줄까지 지우던 차이를 없앴다(시험이 대조한다).
  const TAG_KIND_LABEL = { stage: '무대', song: '노래', member: '멤버', artist: '가수' };
  const TAG_PREFIX_TO_ID = { '무대:': 'stage', '노래:': 'song', '멤버:': 'member', '가수:': 'artist', '활동기:': 'era', '감정:': 'emotion' };
  const TAG_HUB_KINDS = ['stage', 'song', 'member', 'artist'];
  const TAG_PRIMARY_ORDER = ['stage', 'song', 'member', 'artist'];
  function tagKeyOf(text) {
    return String(text ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().normalize('NFKC').toLowerCase().replace(/['’"“”.]/g, '').replace(/\s+/g, ' ').trim();
  }
  function parseTagOf(raw) {
    const s = String(raw ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!s) return null;
    const prefixes = Object.keys(TAG_PREFIX_TO_ID).sort((a, b) => b.length - a.length);
    const prefix = prefixes.find(p => s.startsWith(p) && s.length > p.length);
    if (prefix) return { kindId: TAG_PREFIX_TO_ID[prefix], value: s.slice(prefix.length), raw: s };
    return { kindId: null, value: s, raw: s };
  }
  function tagGroups(moments) {
    const list = Array.isArray(moments) ? moments.filter(m => m && m.id) : [];
    const groups = new Map();
    for (const m of list) {
      const seen = new Set();
      for (const raw of (Array.isArray(m.keywords) ? m.keywords : [])) {
        const t = parseTagOf(raw);
        if (!t || !TAG_HUB_KINDS.includes(t.kindId)) continue;
        const key = tagKeyOf(t.value);
        if (!key) continue;
        const id = t.kindId + ':' + key;
        if (seen.has(id)) continue;
        seen.add(id);
        let g = groups.get(id);
        if (!g) { g = { id, kindId: t.kindId, key, value: t.value, ids: [] }; groups.set(id, g); }
        g.ids.push(m.id);
      }
    }
    const hubs = [...groups.values()].filter(g => g.ids.length >= 2).sort((a, b) => {
      const ka = TAG_HUB_KINDS.indexOf(a.kindId), kb = TAG_HUB_KINDS.indexOf(b.kindId);
      if (ka !== kb) return ka - kb;
      return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
    });
    const hubById = new Map(hubs.map(h => [h.id, h]));
    const entries = list.map(m => {
      const hubIds = [];
      const seen = new Set();
      for (const raw of (Array.isArray(m.keywords) ? m.keywords : [])) {
        const t = parseTagOf(raw);
        if (!t || !TAG_HUB_KINDS.includes(t.kindId)) continue;
        const id = t.kindId + ':' + tagKeyOf(t.value);
        if (seen.has(id) || !hubById.has(id)) continue;
        seen.add(id);
        hubIds.push(id);
      }
      let hubId = null;
      for (const kindId of TAG_PRIMARY_ORDER) {
        const hit = hubIds.find(id => id.startsWith(kindId + ':'));
        if (hit) { hubId = hit; break; }
      }
      return { id: m.id, hubId };
    });
    const out = [];
    for (const h of hubs) {
      const ids = entries.filter(e => e.hubId === h.id).map(e => e.id);
      if (!ids.length) continue;
      out.push({ name: `${TAG_KIND_LABEL[h.kindId]} ${h.value}`, ids, kindId: h.kindId, key: h.key });
    }
    const shelf = entries.filter(e => !e.hubId).map(e => e.id);
    if (shelf.length) out.push({ name: '아직 묶음에 안 든', ids: shelf, shelf: true });
    if (!out.length && list.length) out.push({ name: '아직 묶음에 안 든', ids: list.map(m => m.id), shelf: true });
    // 꼬리표가 없어 허브가 하나도 없으면 빈 안내를 화면이 보이게 빈 플래그를 덜어 준다.
    return { groups: out, hubs: hubs.filter(h => entries.some(e => e.hubId === h.id)), empty: hubs.length === 0 };
  }
  // 꼬리표별 무리 거품 배치: 허브 칸을 거품 중심(gridFor)으로, 묶음 안 순간은 타원 위에 시간 순서로 앉힌다.
  // forceGrid로 부채꼴·작은무리 shortcuts를 건너뛰어 41개 부채꼴 트리에서도 거품이 여러 개로 보인다(#1095).
  function tagLayout(moments, opts = {}) {
    const box = opts.box || { x: 0, y: 0, w: opts.width || 1200, h: opts.height || 800 };
    const grouped = tagGroups(moments);
    if (grouped.empty) {
      const t = timeLayout(moments, { ...opts, box });
      return { ...t, hubs: [], groups: grouped.groups, hubNames: [], empty: true, tag: true };
    }
    const groups = grouped.groups;
    const lay = networkLayout(moments, { ...opts, box, forceGrid: true, groups: groups.map(g => g.ids), dotR: opts.dotR ?? 5, firstR: opts.firstR ?? 12, gap: opts.gap ?? 8, hubR: opts.hubR ?? 12 });
    return { ...lay, groups, hubNames: groups.map(g => g.name), empty: false, tag: true, shelfFlags: groups.map(g => !!g.shelf) };
  }
  // #1095 시간 순: 담은 날짜(무대 날짜) 순서의 가로 한 줄. graph-model footprint와 같은 순서
  // (오래된 것부터, 같은 날은 보드 순위·createdOrder·id 순)를 개수 없이 줄로만 그린다.
  function timeOrder(moments) {
    const list = (Array.isArray(moments) ? moments : []).filter(m => m && m.id);
    const rankOf = m => {
      const y = Number(m?.y);
      return Number.isInteger(y) && y >= -10000 && y < -10000 + 7000 ? y - (-10000) : null;
    };
    return [...list].sort((a, b) => {
      const da = String(a?.date || ''), db = String(b?.date || '');
      if (da !== db) return da < db ? -1 : 1;
      const ra = rankOf(a), rb = rankOf(b);
      if (ra !== null && rb !== null) return ra !== rb ? ra - rb : (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
      if (ra !== null) return -1;
      if (rb !== null) return 1;
      const ca = Number(a?.createdOrder) || 0, cb = Number(b?.createdOrder) || 0;
      return ca !== cb ? ca - cb : (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    }).map(m => m.id);
  }
  // #2240 날아가며 보기 순서 — #2509 묶음 안 고리 순서와 같은 '이어짐 순서'다. 부모 연결로 숲을 만들고 첫 순간의 갈래부터
  // 깊이 우선으로 센다. 갈림길에서는 날짜가 빠른 자식부터 한 갈래를 끝까지 본 뒤 다음 갈래로 넘어간다.
  // 관련 연결(related)은 갈래가 아니라 가로지르는 선이라 순서를 정하지 않는다. 첫 순간에 닿지 않는 갈래는 뿌리를 날짜 순으로,
  // 아무 연결이 없는 순간은 맨 뒤에 날짜 순으로 붙인다(빠짐없이). 같은 데이터면 같은 순서이고, 깊은 사슬에서도 넘치지 않게 스택으로 센다.
  function flightOrder(moments, edges) {
    moments = Array.isArray(moments) ? moments : [];
    edges = Array.isArray(edges) ? edges : [];
    const dated = timeOrder(moments);
    const rank = new Map(dated.map((id, i) => [id, i]));
    const kids = new Map(), hasParent = new Set();
    for (const e of edges) {
      if (e?.kind !== 'parent' || e.from === e.to || !rank.has(e.from) || !rank.has(e.to) || hasParent.has(e.to)) continue;
      hasParent.add(e.to);
      if (!kids.has(e.from)) kids.set(e.from, []);
      kids.get(e.from).push(e.to);
    }
    for (const list of kids.values()) list.sort((a, b) => rank.get(a) - rank.get(b));
    const seq = [], seen = new Set();
    const visit = start => {
      const stack = [start];
      while (stack.length) {
        const id = stack.pop();
        if (seen.has(id)) continue;
        seen.add(id);
        seq.push(id);
        const list = kids.get(id) || [];
        for (let i = list.length - 1; i >= 0; i--) stack.push(list[i]);
      }
    };
    // 첫 순간에 이어진 갈래가 있으면 거기서 시작한다. 이어진 길이 없는 트리(순간마다 따로)는 날짜 순서로 본다(#2296).
    const { firstId } = treeLevels(moments, edges);
    if (firstId && kids.has(firstId)) visit(firstId);
    for (const id of dated) if (!hasParent.has(id) && kids.has(id)) visit(id);
    for (const id of dated) visit(id); // 연결이 없는 순간과 고리처럼 닿지 않는 이상 데이터
    return seq;
  }
  function timeLayout(moments, opts = {}) {
    const box = opts.box || { x: 0, y: 0, w: opts.width || 1200, h: opts.height || 800 };
    const maxR = opts.dotR ?? 5, gap = opts.gap ?? 8, inset = opts.inset ?? 16;
    const order = timeOrder(moments);
    const n = order.length;
    const y = box.y + box.h / 2;
    const empty = { points: {}, order, hubs: [], dotR: maxR, hubR: opts.hubR ?? 9, box, y, time: true };
    if (n === 0) return empty;
    if (n === 1) return { ...empty, points: { [order[0]]: { x: box.x + box.w / 2, y } }, rows: 1, cols: 1 };
    const edge = Math.max(8, Math.min(inset + maxR, box.w * 0.1));
    const clearance = Math.min(gap, 2);
    const span = Math.max(40, box.w - 2 * edge);
    const x0 = box.x + (box.w - span) / 2;
    const firstIds = new Set(moments.filter(m => m.first).map(m => m.id));
    const firstR = Math.max(8, maxR * 1.6);
    // 반지름을 0.25씩 줄일 때 실제로 시도하는 최솟값을 쓴다.
    const minR = maxR > 2 ? maxR - Math.ceil((maxR - 2) * 4) / 4 : maxR;
    const minRadiusAt = i => firstIds.has(order[i]) ? firstR : minR + 2;
    const minHorizontalGap = minRadiusAt(0) + minRadiusAt(1) + clearance;
    const epsilon = 0.001;
    const planFor = (rows, area, checkGap = false) => {
      const cols = Math.ceil(n / rows);
      const verticalInset = Math.max(8, Math.min(inset, area.h * 0.18));
      const usableH = Math.max(20, area.h - 2 * verticalInset);
      const rowGap = rows > 1 ? Math.min(180, usableH / (rows - 1)) : 0;
      const top = area.y + area.h / 2 - ((rows - 1) * rowGap) / 2;
      if (checkGap) {
        // 첫 줄의 처음 두 점과 첫 줄에서 다음 줄로 꺾이는 두 점은 실제 이웃이다.
        // 가장 작은 반지름으로도 이 두 점을 붙여 둘 수 없으면 좌표 계산을 건너뛴다.
        if (cols > 1 && Math.abs((x0 + span / (cols - 1)) - x0) + epsilon < minHorizontalGap) return null;
        if (n > cols) {
          const minVerticalGap = minRadiusAt(cols - 1) + minRadiusAt(cols) + clearance;
          if (Math.abs((top + rowGap) - top) + epsilon < minVerticalGap) return null;
        }
      }
      const points = {};
      order.forEach((id, i) => {
        const row = Math.floor(i / cols), col = i % cols;
        const visualCol = row % 2 ? cols - 1 - col : col;
        points[id] = {
          x: cols === 1 ? area.x + area.w / 2 : x0 + (span * visualCol) / (cols - 1),
          y: top + row * rowGap
        };
      });
      return { points, rows, cols, rowGap };
    };
    // 배치가 같으면 반지름을 바꿔도 점 사이 거리는 같다. 충돌 가능한 이웃 칸만 보고
    // 일반 점끼리·시작 점과 일반 점·시작 점끼리의 최소 거리를 한 번씩 구한다.
    const cellSize = Math.max(1, 2 * Math.max(firstR, maxR + 2) + clearance);
    const nearestPairs = plan => {
      const nearest = [Infinity, Infinity, Infinity];
      const cells = new Map();
      for (const id of order) {
        const { x, y } = plan.points[id];
        const first = Number(firstIds.has(id));
        const col = Math.floor(x / cellSize), row = Math.floor(y / cellSize);
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const neighbors = cells.get((col + dx) + ',' + (row + dy));
            if (!neighbors) continue;
            for (const point of neighbors) {
              const kind = first + point.first;
              nearest[kind] = Math.min(nearest[kind], Math.hypot(x - point.x, y - point.y));
            }
          }
        }
        const key = col + ',' + row;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push({ x, y, first });
      }
      return nearest;
    };
    const fits = (nearest, r) => {
      const regularR = r + 2;
      return nearest[0] + epsilon >= regularR + regularR + clearance &&
        nearest[1] + epsilon >= firstR + regularR + clearance &&
        nearest[2] + epsilon >= firstR + firstR + clearance;
    };
    const bestFor = (area, rowLimit) => {
      let best = null;
      for (let rows = 1; rows <= Math.min(n, rowLimit); rows++) {
        const plan = planFor(rows, area, true);
        if (!plan) continue;
        const nearest = nearestPairs(plan);
        let dotR = maxR;
        while (dotR > 2 && !fits(nearest, dotR)) dotR -= 0.25;
        if (!fits(nearest, dotR)) continue;
        if (!best || dotR > best.dotR) best = { ...plan, dotR };
        // 줄 수가 적은 것부터 보기 때문에 이 반지름보다 나은 후보는 없다.
        if (dotR === maxR) break;
      }
      return best;
    };
    const minSpacing = 2 * (2 + 2) + clearance;
    const maxCols = Math.max(1, Math.floor(span / minSpacing) + 1);
    const rowLimit = Math.min(n, Math.ceil(n / maxCols) + 8);
    let layoutBox = { ...box };
    let chosen = bestFor(layoutBox, Math.min(n, 8)) || bestFor(layoutBox, rowLimit);
    // #1924 60번: 높이만 늘리면 줄 사이가 최대(180px)에 닿은 뒤로는 같은 배치만 되풀이된다 — 순간이 많아
    // 가로 간격이 시작 점 둘레보다 좁으면 끝나지 않았다(휴대폰 폭 약 800개부터 화면이 멈춤).
    // 줄 사이가 다 벌어져도 못 맞추면 더 늘리지 않고, 가로 간격이 시작 점 둘레를 넘는 줄 수로 한 번에 배치한다.
    const rowGapFull = (area, rows) => rows <= 1 || Math.max(20, area.h - 2 * Math.max(8, Math.min(inset, area.h * 0.18))) / (rows - 1) >= 180;
    while (!chosen && !rowGapFull(layoutBox, rowLimit)) {
      layoutBox = { x: layoutBox.x, y: layoutBox.y, w: layoutBox.w, h: layoutBox.h * 1.25 };
      chosen = bestFor(layoutBox, rowLimit);
    }
    if (!chosen) {
      const rows = Math.max(rowLimit, Math.min(n, Math.ceil(n / (Math.floor(span / (2 * firstR + clearance)) + 1))));
      layoutBox = { x: layoutBox.x, y: layoutBox.y, w: layoutBox.w, h: Math.max(layoutBox.h, 180 * (rows - 1) + 2 * Math.max(8, inset) + 1) };
      const plan = planFor(rows, layoutBox), nearest = nearestPairs(plan);
      let dotR = maxR;
      while (dotR > 2 && !fits(nearest, dotR)) dotR -= 0.25;
      chosen = { ...plan, dotR };
    }
    return { ...empty, box: layoutBox, y: layoutBox.y + layoutBox.h / 2, ...chosen };
  }

  // #461 이름표 자리 고르기: 우선순위 순서대로, 상자 안 + 다른 이름표·점과 겹치지 않는 자리에만 붙인다(못 붙이면 뺀다).
  // #2290: 자기 점 가장자리에서 8px 이내인 네 자리(위·아래·왼쪽·오른쪽)만 후보로 삼고, 선·다른 점·이름표와 겹치는 정도를 점수화해 가장 적은 자리를 고른다.
  // #2290 후속: 선이 이름표 상자에서 6px 이내로 스치는 것도 걸린 것으로 센다(샘플 구간 사이를 스치는 이웃 선 방지).
  // 그래도 겹치면 이름표를 '…'로 줄여 붙이되(선택된 이름표는 전체를 그대로 둔다), 줄인 이름표도 완전히 겹치지 않을 때만 붙이고 그 자리가 없으면 뺀다.
  // cands: [{id, text, x, y, r, w, h, dir:{x,y}}] — dir은 바깥 방향(그쪽 자리를 먼저 본다). 점 기준 오른쪽·왼쪽·위·아래 네 자리.
  // obstacles: [{id, x, y, r}] 그려진 점·묶음 점. 결과: [{id, text, x, y, rect}] — x,y는 왼쪽 정렬 글자 기준선.
  function placeLabels(cands, obstacles, bounds, opts = {}) {
    const g = opts.gap ?? 4, space = opts.space ?? 2;
    const rects = [], out = [];
    const overlaps = (a, b) => a.l < b.r + space && a.r > b.l - space && a.t < b.b + space && a.b > b.t - space;
    const onDot = (a, o) => {
      const cx = Math.max(a.l, Math.min(o.x, a.r)), cy = Math.max(a.t, Math.min(o.y, a.b));
      return Math.hypot(o.x - cx, o.y - cy) < o.r + 1;
    };
    // #1259: 선분과 글자 상자의 교차를 정확히 판정한다(선 두께·글자 외곽 여백 포함).
    const crosses = (r, e) => {
      const pad = e.pad ?? 3;
      let lo = 0, hi = 1;
      const dx = e.b.x - e.a.x, dy = e.b.y - e.a.y;
      for (const [start, delta, min, max] of [
        [e.a.x, dx, r.l - pad, r.r + pad],
        [e.a.y, dy, r.t - pad, r.b + pad]
      ]) {
        if (!delta) { if (start < min || start > max) return false; continue; }
        const t1 = (min - start) / delta, t2 = (max - start) / delta;
        lo = Math.max(lo, Math.min(t1, t2)); hi = Math.min(hi, Math.max(t1, t2));
        if (lo > hi) return false;
      }
      return true;
    };
    const edgeDist = (rect, c) => {
      const x = Math.max(rect.l, Math.min(c.x, rect.r)), y = Math.max(rect.t, Math.min(c.y, rect.b));
      return Math.hypot(c.x - x, c.y - y) - c.r;
    };
    // 점·이름표 겹침만 셈(선 교차 제외) — 뿌리 이름표가 겹침 없이 붙었는지 고를 때 쓴다.
    const dotHitOf = (rect, c) => {
      let s = 0;
      for (const r of rects) if (overlaps(rect, r)) s++;
      for (const o of obstacles) { if (o.id !== c.id && onDot(rect, o)) s++; }
      return s;
    };
    const scoreOf = (rect, c) => {
      let s = 0;
      // #2546(개정): 점수 제한 없이 강제하는 이름표(avoidLimit 큰 경우)는 점·다른 이름표 겹침을 가장 무겁게 피하고 선 교차만 받아들인다.
      // 뿌리 이름표(adjacent)는 PC에서도 점·이름표 겹침을 가장 무겁게 피해 선 교차(바탕 알약이 가린다)만 받아들인다.
      const dotW = (opts.avoidLimit ?? 10) >= 1000 || c.adjacent ? 1000 : 10;
      for (const r of rects) if (overlaps(rect, r)) s += dotW;
      for (const o of obstacles) { if (o.id !== c.id && onDot(rect, o)) s += dotW; }
      // #2290 후속: 상자를 3px 넓혀 선과 닿는지 본다(crosses가 선 두께만큼 더 넓힌다 — 스치는 선까지 걸린 것으로 셈).
      const near = { l: rect.l - 3, t: rect.t - 3, r: rect.r + 3, b: rect.b + 3 };
      for (const e of opts.segments || []) if (crosses(near, e)) s += 3;
      return s;
    };
    for (const c of cands) {
      const dx = c.dir?.x ?? 1, dy = c.dir?.y ?? 0;
      const first = dx > 0.35 ? 'right' : dx < -0.35 ? 'left' : dy < 0 ? 'above' : 'below';
      // #2290 후속: 바깥 방향 대각선 자리도 후보로 본다(이웃 선을 스치지 않고 전체 이름표를 둘 자리가 생긴다).
      const diag = (dy < 0 ? 'n' : 's') + (dx >= 0 ? 'e' : 'w');
      const order = c.adjacent ? ['above', 'below'] : c.only ? [first] : opts.vertical ? (dy < 0 ? ['above', 'below'] : ['below', 'above']) : [first, diag, ...['right', 'left', 'above', 'below'].filter(k => k !== first), ...['ne', 'nw', 'se', 'sw'].filter(k => k !== diag)];
      const spotsFor = w => ({
        right: { l: c.x + c.r + g, t: c.y - c.h / 2 },
        left: { l: c.x - c.r - g - w, t: c.y - c.h / 2 },
        above: { l: c.x - w / 2, t: c.y - c.r - g - c.h },
        below: { l: c.x - w / 2, t: c.y + c.r + g },
        ne: { l: c.x + c.r + g, t: c.y - c.r - g - c.h },
        nw: { l: c.x - c.r - g - w, t: c.y - c.r - g - c.h },
        se: { l: c.x + c.r + g, t: c.y + c.r + g },
        sw: { l: c.x - c.r - g - w, t: c.y + c.r + g }
      });
      const inBounds = r => r.l >= bounds.x && r.r <= bounds.x + bounds.w && r.t >= bounds.y && r.b <= bounds.y + bounds.h;
      // #2546(CTO 검토): 자기 점 판정은 후보 반지름(c.r) 그대로 본다 — 부풀린 장애물 반지름으로 막으면 위쪽 clamp 자리가 통째로 떨어진다.
      // 옆자리(adjacent) 이름표는 clamp로 상자 끝에 붙은 자리가 자기 점 그림자에 닿아도 후보로 남긴다(점 겹침은 점수에서 그대로 거른다).
      const own = { id: c.id, x: c.x, y: c.y, r: Math.max(1, c.r - (c.adjacent ? 4 : 0)) };
      const buildCandidates = w => {
        const spots = spotsFor(w);
        const list = order.map(key => { const s = spots[key]; return { l: s.l, t: s.t, r: s.l + w, b: s.t + c.h }; });
        if (opts.clamp && !c.only && w <= bounds.w && c.h <= bounds.h) {
          for (const r of [...list]) {
            const cl = Math.max(bounds.x, Math.min(r.l, bounds.x + bounds.w - w));
            const ct = Math.max(bounds.y, Math.min(r.t, bounds.y + bounds.h - c.h));
            if (cl === r.l && ct === r.t) continue;
            list.push({ l: cl, t: ct, r: cl + w, b: ct + c.h });
          }
        }
        // #2290 후속: 대각선 자리는 위·아래·왼쪽·오른쪽 자리 중 하나라도 상자 안에 들 때만 후보로 본다 — 상자를 넘는 이름표를 대각선으로 살려 넣지 않는다.
        const cardinalFits = ['right', 'left', 'above', 'below'].some(key => {
          const s = spots[key];
          return inBounds({ l: s.l, t: s.t, r: s.l + w, b: s.t + c.h });
        });
        const near = cardinalFits ? list.filter(r => inBounds(r) && !onDot(r, own) && edgeDist(r, c) <= 8) : [];
        // 휴대폰 뿌리 이름표의 양 끝이 다른 점의 선을 가릴 때, 점이 여전히 이름표 위·아래에
        // 붙어 있는 범위 안에서 좌우로도 비켜 본다. 기존 자리가 비어 있으면 그 자리가 우선이다.
        if (c.adjacent && opts.slideRoot && w === c.w) {
          for (const offset of [-6, 6, -12, 12, -24, 24]) {
            if (Math.abs(offset) > w / 2 - g) continue;
            for (const key of ['above', 'below']) {
              const {l, t} = spots[key];
              const rect = {l: l + offset, t, r: l + offset + w, b: t + c.h};
              if (inBounds(rect) && !onDot(rect, own)) near.push(rect);
            }
          }
        }
        // #1259: 시작 이름표는 선을 피해 위·아래로 멀리 둘 수 있어 거리 후보를 더한다(8px 제한 예외).
        // #2546: 확대된 첫 맞춤에서는 이 거리도 배율에 맞춰 키운다(고리 끝까지 닿아야 선을 피한다).
        if (c.adjacent && w === c.w) {
          // #2546(CTO 검토): 뿌리 이름표는 뿌리 점 위·아래 바로 옆에 두되, 가까운 거리 후보를 더해 선·점과 겹치지 않는 자리를 고른다.
          for (const distance of [12, 28, 48]) {
            for (const key of ['above', 'below']) {
              const s = spots[key];
              const t = s.t + (key === 'above' ? -distance : distance);
              const l = Math.max(bounds.x, Math.min(s.l, bounds.x + bounds.w - w));
              const r = { l, t, r: l + w, b: t + c.h };
              if (inBounds(r) && !onDot(r, own)) near.push(r);
            }
          }
        }
        if (c.avoidEdges && w === c.w) {
          const farScale = opts.farScale > 0 ? opts.farScale : 1;
          const far = [];
          for (const distance of [12, 28, 48, 72, 100, 140]) {
            for (const key of ['above', 'below']) {
              const t = spots[key].t + (key === 'above' ? -distance * farScale : distance * farScale);
              const l = Math.max(bounds.x, Math.min(spots[key].l, bounds.x + bounds.w - w));
              far.push({ l, t, r: l + w, b: t + c.h });
            }
          }
          const length = Math.hypot(dx, dy) || 1;
          const ux = dx / length, uy = dy / length;
          for (const distance of [0, 12, 28]) {
            for (const side of [-1, 1]) {
              const ax = c.x + ux * (c.r + g + distance) - uy * side * 24;
              const ay = c.y + uy * (c.r + g + distance) + ux * side * 24;
              const l = ux >= 0 ? ax : ax - w;
              const t = uy >= 0 ? ay : ay - c.h;
              far.push({ l, t, r: l + w, b: t + c.h });
            }
          }
          near.push(...far.filter(r => inBounds(r) && !onDot(r, own)));
        }
        return near;
      };
      const pickBest = w => {
        let best = null, bestScore = Infinity;
        for (const rect of buildCandidates(w)) {
          const s = scoreOf(rect, c);
          if (s < bestScore) { best = rect; bestScore = s; if (s === 0) break; }
        }
        return { best, bestScore };
      };
      const selected = opts.selectedId != null && c.id === opts.selectedId;
      const full = pickBest(c.w);
      // 뿌리 이름표(adjacent): 휴대폰(avoidLimit 큰 경우)은 늘 붙이고, PC는 점·다른 이름표와 겹치지 않을 때만 붙인다(선 교차는 바탕 알약이 가린다).
      if (full.best && (full.bestScore === 0 || ((selected || c.avoidEdges) && full.bestScore < (opts.avoidLimit ?? 10)) || c.only || (c.adjacent && ((opts.avoidLimit ?? 10) >= 1000 || !dotHitOf(full.best, c))))) {
        rects.push(full.best);
        out.push({ id: c.id, text: c.text, x: full.best.l, y: full.best.t + (c.lineH || c.h) * 0.77, rect: full.best, tw: c.tw || 0, ...(c.lines ? { lines: c.lines, lineH: c.lineH } : {}) });
        continue;
      }
      if (c.only || c.noCut || c.adjacent) continue;
      const tw = c.tw || c.lineH || Math.max(12, c.h || 12);
      const cut = pickBest(tw);
      if (!cut.best || cut.bestScore !== 0) continue;
      rects.push(cut.best);
      out.push({ id: c.id, text: '…', x: cut.best.l, y: cut.best.t + (c.lineH || c.h) * 0.77, rect: cut.best, tw, truncated: true, lines: ['…'], lineH: c.lineH || c.h });
    }
    return out;
  }

  return { branchPoint, groupSizeFor, shortTitle, clusterSpan, emotionGroups, monthGroups, pickGroups, labelTitle, fitBox, gridFor, bezierGeometry, routeEdges, bezierPoint, treeLevels, originPath, pathEmphasis, relationText, networkLayout, concentricLayout, placeLabels, tagGroups, tagLayout, timeOrder, flightOrder, timeLayout };
})();
