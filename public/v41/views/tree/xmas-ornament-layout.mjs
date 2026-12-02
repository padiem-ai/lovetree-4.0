// #1423 순간 공을 바탕 그림 속 나무 윤곽 안에 건다. 저장값과 기존 나무는 건드리지 않는다.
import { xmasPlateGeometry, xmasOutlineHalfAt } from './xmas-outline.mjs';

const finite = n => Number.isFinite(n) && n > 0;
const sortedMoments = moments => {
  const seen = new Set();
  return (Array.isArray(moments) ? moments : [])
    .filter(m => {
      if (!m || m.id == null || seen.has(String(m.id))) return false;
      seen.add(String(m.id));
      return true;
    })
    .map((moment, index) => ({moment,index}))
    .sort((a,b) => {
      const x = Date.parse(a.moment.createdAt || a.moment.date || '') || 0;
      const y = Date.parse(b.moment.createdAt || b.moment.date || '') || 0;
      return x-y || a.index-b.index;
    });
};

// 공 크기와 간격(배치 단위). 순간이 많을수록 작은 공을 쓴다.
const SIZES = {
  wide: [
    { upTo: 9, diameter: 96, gapX: 18, gapY: 12 },
    { upTo: 39, diameter: 76, gapX: 12, gapY: 9 },
    { upTo: Infinity, diameter: 62, gapX: 8, gapY: 6 }
  ],
  narrow: [
    { upTo: 9, diameter: 66, gapX: 8, gapY: 8 },
    { upTo: 39, diameter: 50, gapX: 7, gapY: 5 },
    { upTo: Infinity, diameter: 48, gapX: 6, gapY: 5 }
  ]
};
const sizeFor = (narrow, count) => SIZES[narrow ? 'narrow' : 'wide'].find(s => count <= s.upTo);
// 한꺼번에 보이는 순간 수(별 포함). 넘친 순간은 선물 묶음에 둔다.
const overviewLimit = narrow => narrow ? 45 : 60;
const TOUCH_PAD = 4;
const MIN_TOUCH = 44;
const MIN_BALL = 40;

// 단추가 무대 가장자리에서 13픽셀 넘게 떨어지게 맞춘다. 기존 트리는 고른 카드가
// 가장자리 12픽셀 안에 있으면 화면을 밀어 옮기기 때문이다.
const STAGE_MARGIN = 13;
function fitScaleFor(geometry, edge, stageWidth, stageHeight) {
  const top = geometry.star.top;
  const bottom = geometry.gift.y + geometry.gift.h;
  const half = geometry.maxHalf + edge;
  const scale = Math.min((stageWidth - 2 * STAGE_MARGIN) / (2 * half),
    (stageHeight - 2 * STAGE_MARGIN) / (bottom - top), 1.6);
  return { scale: Math.max(.01, scale), bounds: {
    minX: -half, maxX: half, minY: top, maxY: bottom, width: 2 * half, height: bottom - top
  } };
}

// 줄을 나무 높이에 고르게 펴고, 줄마다 윤곽 안에 들어가는 공 수를 센다.
function planRows(geometry, count, size, wobble) {
  const { diameter, touch, gapX, gapY } = size;
  // 맨 윗줄: 흩어도 누름 상자가 리본 꼬리 끝 위로 올라가지 않는다.
  const first = geometry.crown + touch / 2 + wobble;
  // 맨 아랫줄: 아래로 나가는 폭도 지름의 사분의 일까지(흩는 폭만큼 더 올린다).
  const last = geometry.bottom - diameter / 4 - wobble;
  if (last < first) return { fits: count === 0, ys: [], caps: [], capacity: 0 };
  const lift = diameter * .12;
  // 가장 바깥 공의 중심이 갈 수 있는 곳: 중심은 윤곽 안, 밖으로 나가는 폭은 지름의 사분의 일까지.
  const room = y => Math.min(
    xmasOutlineHalfAt(geometry.outline, y - lift),
    xmasOutlineHalfAt(geometry.outline, y),
    xmasOutlineHalfAt(geometry.outline, y + lift)
  ) - diameter / 4 - wobble;
  const capAt = y => {
    const reach = room(y);
    return reach < 0 ? 0 : Math.floor(1 + 2 * reach / (touch + gapX));
  };
  const most = Math.max(1, Math.floor((last - first) / (touch + gapY)) + 1);
  const tries = [];
  for (let rows = 1; rows <= most; rows++) {
    const ys = rows === 1 ? [first + (last - first) * .45]
      : Array.from({ length: rows }, (_, i) => first + (last - first) * i / (rows - 1));
    const caps = ys.map(capAt);
    tries.push({ ys, caps, capacity: caps.reduce((a, b) => a + b, 0), room });
  }
  // 줄이 빽빽하지 않게 삼 할쯤 여유가 있는 가장 적은 줄 수를 먼저 찾는다.
  const roomy = tries.find(t => t.capacity >= Math.ceil(count * 1.3));
  const enough = roomy || tries.find(t => t.capacity >= count);
  if (enough) return { ...enough, fits: true };
  const best = tries.reduce((a, b) => b.capacity > a.capacity ? b : a, tries[0]);
  return { ...best, fits: false };
}

// 공을 줄에 나눈다: 넓은 줄에 더 많이, 빈 줄은 두지 않는다.
function shareRows(caps, count) {
  const capacity = caps.reduce((a, b) => a + b, 0);
  if (!capacity) return caps.map(() => 0);
  const raw = caps.map(c => c * count / capacity);
  const out = raw.map(v => Math.floor(v));
  let left = count - out.reduce((a, b) => a + b, 0);
  const order = raw.map((v, i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  for (const [, i] of order) {
    if (!left) break;
    if (out[i] < caps[i]) { out[i]++; left--; }
  }
  for (let i = caps.length - 1; left > 0 && i >= 0; i--)
    while (left > 0 && out[i] < caps[i]) { out[i]++; left--; }
  for (let i = 0; i < out.length; i++) {
    if (out[i] || !caps[i]) continue;
    let donor = -1;
    for (let j = 0; j < out.length; j++) if (out[j] > 1 && (donor < 0 || out[j] > out[donor])) donor = j;
    if (donor < 0) break;
    out[donor]--; out[i]++;
  }
  return out;
}

function hashKey(value) {
  let h = 2166136261 >>> 0;
  for (const char of String(value)) {
    h ^= char.codePointAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
const unit = value => (value % 1009) / 1008;

function build(moments, options, organic) {
  const narrow = !!options.narrow;
  const stageWidth = finite(options.stageWidth) ? options.stageWidth : (narrow ? 390 : 1440);
  const stageHeight = finite(options.stageHeight) ? options.stageHeight : (narrow ? 684 : 796);
  const star = options.star === 'recent' ? 'recent' : 'first';
  const chronological = sortedMoments(moments);
  const firstMoment = chronological.find(v => v.moment.parentId == null) || chronological[0];
  const pickedTop = star === 'recent' ? chronological[chronological.length - 1] : firstMoment;
  const rest = chronological.filter(v => v !== pickedTop);
  if (star === 'recent') rest.reverse();
  const all = pickedTop ? [pickedTop, ...rest] : [];
  const total = all.length;
  const expanded = options.expanded === true;
  const wobble = organic ? (narrow ? 1.5 : 3) : 0;

  const wanted = Math.max(0, total - 1);
  const overview = total >= 100 ? Math.min(wanted, overviewLimit(narrow) - 1) : wanted;
  const nominal = sizeFor(narrow, overview);
  // 공은 윤곽 밖으로 지름의 사분의 일까지 나가고, 누름 상자는 거기서 조금 더 크다.
  const edge = nominal.diameter / 4 + TOUCH_PAD / 2 + 1;
  const base = xmasPlateGeometry(narrow, 1);
  const baseFit = fitScaleFor(base, edge, stageWidth, stageHeight);

  // 접힌 보기: 누름 영역 44픽셀과 공 40픽셀을 지키는 가장 큰 공으로 건다.
  // 화면에서 잰 값이 반올림으로 44보다 작아지지 않게 조금 여유를 둔다.
  const smallest = Math.max((MIN_TOUCH + .25) / baseFit.scale - TOUCH_PAD, (MIN_BALL + .25) / baseFit.scale);
  const sized = diameter => ({ ...nominal, diameter, touch: diameter + TOUCH_PAD });
  let size = sized(Math.max(nominal.diameter, smallest));
  let rows = planRows(base, overview, size, wobble);
  while (!rows.fits && size.diameter > smallest) {
    size = sized(Math.max(smallest, size.diameter - 1));
    rows = planRows(base, overview, size, wobble);
  }
  // 가장 작은 공으로도 모자라면 묶기 전에 공 사이 틈을 조금 좁혀 본다(겹치지는 않는다).
  for (let tighter = 1; !rows.fits && tighter <= 3; tighter++) {
    const snug = { ...size, gapX: Math.max(4, nominal.gapX - tighter), gapY: Math.max(2, nominal.gapY - tighter) };
    const tried = planRows(base, overview, snug, wobble);
    if (tried.fits || tried.capacity > rows.capacity) { size = snug; rows = tried; }
  }
  let shown = rows.fits ? overview : Math.min(overview, rows.capacity);
  if (!rows.fits) rows = planRows(base, shown, size, wobble);
  const foldedHidden = wanted - shown;

  let geometry = base, fit = baseFit;
  if (expanded && foldedHidden > 0) {
    // 펼친 보기: 같은 그림을 키워 모든 순간을 건다. 화면보다 커지면 끌어서 본다.
    size = sized(sizeFor(narrow, wanted).diameter);
    let scale = 1;
    for (let i = 0; i < 80; i++) {
      geometry = xmasPlateGeometry(narrow, scale);
      rows = planRows(geometry, wanted, size, wobble);
      if (rows.fits) break;
      scale *= 1.05;
    }
    shown = Math.min(wanted, rows.capacity);
    fit = fitScaleFor(geometry, edge, stageWidth, stageHeight);
  }

  const { diameter, touch, gapX, gapY } = size;
  const cards = [];
  if (pickedTop) {
    const s = geometry.star;
    cards.push({
      id: String(pickedTop.moment.id),
      parentId: pickedTop.moment.parentId == null ? null : String(pickedTop.moment.parentId),
      kind: 'moment', moment: pickedTop.moment, root: pickedTop.moment.parentId == null,
      isStar: true, row: 0, col: 0, depth: 0,
      x: -s.r, y: s.top, w: 2 * s.r, h: s.bottom - s.top, cx: 0, diameter: 2 * s.r
    });
  }
  const counts = shareRows(rows.caps, shown);
  const pitchMin = touch + gapX;
  let index = 1, rowNumber = 0, maxColumns = 1;
  for (let r = 0; r < counts.length; r++) {
    const count = counts[r];
    if (!count) continue;
    rowNumber++;
    maxColumns = Math.max(maxColumns, count);
    const y = rows.ys[r];
    const reach = rows.room(y);
    const pitch = count > 1 ? Math.min(Math.max(pitchMin, 2 * reach * .94 / (count - 1)), pitchMin * 1.6) : 0;
    for (let col = 0; col < count; col++) {
      const item = all[index++];
      let cx = (col - (count - 1) / 2) * pitch;
      let cy = y;
      if (organic) {
        // 줄 맞춘 격자로 보이지 않게 조금씩 흩는다. 이웃과의 틈 절반보다 적게 움직여 겹치지 않는다.
        const seed = hashKey(item.moment.id);
        const xAmp = Math.max(0, Math.min(narrow ? 3 : 7, count > 1 ? (pitch - touch) / 2 - .25 : (narrow ? 3 : 7)));
        const yAmp = Math.max(0, Math.min(narrow ? 1.5 : 3, gapY / 2 - .25));
        cy += (unit(seed >>> 9) * 2 - 1) * yAmp;
        cx += (unit(seed) * 2 - 1) * xAmp;
        const limit = Math.max(0, xmasOutlineHalfAt(geometry.outline, cy) - diameter / 4);
        cx = Math.max(-limit, Math.min(limit, cx));
      }
      cards.push({
        id: String(item.moment.id),
        parentId: item.moment.parentId == null ? null : String(item.moment.parentId),
        kind: 'moment', moment: item.moment, root: item.moment.parentId == null,
        isStar: false, row: rowNumber, col, depth: rowNumber,
        x: cx - touch / 2, y: cy - touch / 2, w: touch, h: touch, cx, diameter
      });
    }
  }
  const visible = cards.length;
  const hidden = total - visible;
  let gift = null;
  if (hidden > 0 || (expanded && foldedHidden > 0)) {
    // 선물 묶음 단추는 그림 속 선물 상자 자리에 겹쳐 놓는다.
    const g = geometry.gift;
    gift = {
      id: 'xmas:gift-bundle', kind: 'bundle', count: hidden, size: hidden,
      x: g.x, y: g.y, w: g.w, h: g.h, cx: g.x + g.w / 2, row: rowNumber + 1, col: 0
    };
    if (hidden === 0) gift.fold = true;
    cards.push(gift);
  }
  return {
    cards, gift, bounds: fit.bounds, diameter, starSize: 2 * geometry.star.r, touchSize: touch,
    maxColumns, halfWidth: fit.bounds.maxX, bottomY: geometry.bottom, baseY: fit.bounds.maxY,
    fitScale: fit.scale, rows: rowNumber + 1, total, visible, hidden, grouped: hidden > 0,
    variant: star, topId: pickedTop ? String(pickedTop.moment.id) : null,
    plate: geometry.plate, starShape: { inner: geometry.star.inner, photo: geometry.star.photo }
  };
}

// 줄을 맞춘 배치. 시험과 비교 기준으로 쓴다.
export function arrangeOrnaments(moments, options = {}) {
  return build(moments, options, false);
}

export function ornamentOverlaps(cards) {
  let pairs=0;
  for(let i=0;i<cards.length;i++){
    const a=cards[i];
    for(let j=i+1;j<cards.length;j++){
      const b=cards[j];
      if(a.x < b.x+b.w && a.x+a.w > b.x && a.y < b.y+b.h && a.y+a.h > b.y) pairs++;
    }
  }
  return pairs;
}

// 화면에 쓰는 배치: 조금씩 흩고 앞뒤 깊이를 준다.
export function arrangeHangingOrnaments(moments, options = {}) {
  const model = build(moments, options, true);
  const cards = model.cards.map(c => {
    if (c.kind !== 'moment') return { ...c };
    if (c.isStar) return { ...c, depth: 'star', visualDiameter: c.diameter };
    const seed = hashKey(c.id);
    const rank = seed % 7;
    const depth = rank <= 1 ? 'back' : rank <= 4 ? 'middle' : 'front';
    const rel = depth === 'back' ? .9 : depth === 'middle' ? .95 : 1;
    const floor = Math.min(c.diameter, MIN_BALL / Math.max(.01, model.fitScale));
    const visualDiameter = Math.min(c.diameter, Math.max(floor, c.diameter * rel));
    return { ...c, depth, visualDiameter, hangOffset: 4 + (seed % 9) };
  });
  return { ...model, cards, gift: cards.find(c => c.kind === 'bundle') || null, organic: true,
    drawnCollisionPairs: ornamentOverlaps(cards) };
}
