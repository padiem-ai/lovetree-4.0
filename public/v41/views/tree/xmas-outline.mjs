// #1423 공·가지·전구가 함께 쓰는 측정 가능한 나무 윤곽.
// 시안 전용 계산이며 기존 나무와 저장된 순간은 바꾸지 않는다.
const finite = n => Number.isFinite(n) ? n : 0;

export function xmasTreeOutline(layout) {
  const tip = -5;
  const moments = (layout.cards || []).filter(card => card.kind === 'moment' && !card.isStar);
  const rows = new Map();
  for (const card of moments) {
    const y = finite(card.y) + finite(card.h) / 2;
    const diameter = finite(card.visualDiameter || card.diameter || card.w);
    const reach = Math.abs(finite(card.cx)) + diameter / 4;
    const old = rows.get(card.row);
    rows.set(card.row, { y, reach: Math.max(reach, old?.reach || 0) });
  }
  const anchors = [{ y: tip, half: 13 }];
  let last = 13;
  for (const { y, reach } of [...rows.values()].sort((a, b) => a.y - b.y)) {
    // 윤곽은 공 지름의 사분의 일 허용 폭보다 9픽셀 더 넉넉하게 둔다.
    // 실제 그리는 윤곽 안에 모든 공의 중심이 들어오게 한다.
    const half = Math.max(last + 2, reach + 9);
    anchors.push({ y, half });
    last = half;
  }
  const bottomY = Math.max(finite(layout.bottomY), anchors.at(-1).y + 12);
  const widest = Math.max(last + 14, Math.min(finite(layout.halfWidth) - 7, last + 22));
  anchors.push({ y: bottomY, half: widest });
  return { tip, bottomY, anchors, maxHalf: widest };
}

export function xmasOutlineHalfAt(outline, y) {
  const anchors = outline.anchors;
  if (y <= anchors[0].y) return anchors[0].half;
  for (let i = 1; i < anchors.length; i++) {
    const a = anchors[i - 1], b = anchors[i];
    if (y <= b.y) {
      const t = (y - a.y) / Math.max(1, b.y - a.y);
      return a.half + (b.half - a.half) * t;
    }
  }
  return anchors.at(-1).half;
}

export function xmasOutlinePath(outline) {
  const list = outline.anchors;
  const top = list[0];
  let d = 'M0 ' + (outline.tip - 13) + ' Q' + (-top.half) + ' ' +
    (outline.tip - 13) + ' ' + (-top.half) + ' ' + top.y;
  for (let i = 1; i < list.length; i++) {
    const a = list[i - 1], b = list[i];
    const delta = b.y - a.y;
    const max = Math.max(a.half, b.half);
    d += ' C' + (-max) + ' ' + (a.y + delta / 3) +
      ' ' + (-max) + ' ' + (b.y - delta / 3) +
      ' ' + (-b.half) + ' ' + b.y;
  }
  const last = list.at(-1);
  d += ' Q0 ' + (last.y + 12) + ' ' + last.half + ' ' + last.y;
  for (let i = list.length - 1; i > 0; i--) {
    const a = list[i], b = list[i - 1];
    const delta = a.y - b.y;
    const max = Math.max(a.half, b.half);
    d += ' C' + max + ' ' + (a.y - delta / 3) +
      ' ' + max + ' ' + (b.y + delta / 3) +
      ' ' + b.half + ' ' + b.y;
  }
  return d + ' Q' + top.half + ' ' + (outline.tip - 13) +
    ' 0 ' + (outline.tip - 13) + 'Z';
}

const bezier = (a, b, c, d, t) => {
  const s = 1 - t;
  return s*s*s*a + 3*s*s*t*b + 3*s*t*t*c + t*t*t*d;
};

// 이어지는 삼차 곡선 한 줄에 전구를 일정 간격으로 놓는다.
export function xmasLightString(outline, dense = false) {
  const rows = outline.anchors;
  const firstY = Math.max(rows[1]?.y || 90, outline.tip + 80) - 17;
  const lastY = outline.bottomY - 26;
  const turns = dense ? 3 : rows.length <= 5 ? 2 : 4;
  const steps = turns * 2;
  const points = Array.from({ length: steps + 1 }, (_, i) => {
    const y = firstY + (lastY - firstY) * i / steps;
    return { x: (i % 2 ? 1 : -1) * xmasOutlineHalfAt(outline, y) * .62, y };
  });
  const segments = [];
  let d = 'M' + points[0].x + ' ' + points[0].y;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)], a = points[i];
    const b = points[i + 1], p3 = points[Math.min(points.length - 1, i + 2)];
    const c1 = { x: a.x + (b.x - p0.x) / 6, y: a.y + (b.y - p0.y) / 6 };
    const c2 = { x: b.x - (p3.x - a.x) / 6, y: b.y - (p3.y - a.y) / 6 };
    segments.push({ a, b, c1, c2 });
    d += ' C' + c1.x + ' ' + c1.y + ' ' + c2.x + ' ' + c2.y +
      ' ' + b.x + ' ' + b.y;
  }
  const lamps = [];
  for (const [index, { a, b, c1, c2 }] of segments.entries()) {
    const each = dense ? 3 : 6;
    for (let i = 0; i < each; i++) {
      // 이어진 구간의 같은 자리에는 전구를 중복으로 놓지 않는다.
      const t = i / each;
      lamps.push({
        x: bezier(a.x, c1.x, c2.x, b.x, t),
        y: bezier(a.y, c1.y, c2.y, b.y, t),
        r: i === 0 ? 4.1 : 3.3,
        index: lamps.length
      });
    }
  }
  return { d, segments, lamps };
}
