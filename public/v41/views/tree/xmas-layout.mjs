// #1423 크리스마스 나무 배치: 실사용 순간만 받아 시간 순서로 층을 만든다.
// 보기 전용 순수 계산. 저장, 방문 기록, 주소 또는 셸 메시지를 다루지 않는다.
export function layoutXmasMoments(moments, options = {}) {
  const width = options.narrow ? 92 : 108;
  const height = options.narrow ? 76 : 86;
  const gapX = 18;
  const gapY = 28;
  const startY = 82;
  const variant = options.star === 'recent' ? 'recent' : 'first';
  const indexed = (Array.isArray(moments) ? moments : [])
    .filter(m => m && m.id != null)
    .map((moment, index) => ({ moment, index }));
  const byId = new Set();
  const unique = indexed.filter(({moment}) => {
    const id = String(moment.id);
    if (byId.has(id)) return false;
    byId.add(id);
    return true;
  });
  const dated = unique.slice().sort((a, b) => {
    const ta = Date.parse(a.moment.createdAt || a.moment.date || '') || 0;
    const tb = Date.parse(b.moment.createdAt || b.moment.date || '') || 0;
    return ta - tb || a.index - b.index;
  });
  const first = unique.find(({moment}) => moment.parentId == null) || dated[0];
  const top = variant === 'recent' ? dated[dated.length - 1] : first;
  const rest = dated.filter(({moment}) => String(moment.id) !== String(top?.moment.id));
  if (variant === 'recent') rest.reverse();
  const sequence = top ? [top, ...rest] : [];
  const cards = [];
  let index = 0;
  let row = 0;
  let maxColumns = 0;
  while (index < sequence.length) {
    const count = Math.min(row + 1, sequence.length - index);
    maxColumns = Math.max(maxColumns, count);
    const rowWidth = count * width + (count - 1) * gapX;
    for (let col = 0; col < count; col++) {
      const m = sequence[index++].moment;
      const x = -rowWidth / 2 + col * (width + gapX);
      const y = startY + row * (height + gapY);
      cards.push({
        id: String(m.id), parentId: m.parentId == null ? null : String(m.parentId),
        kind: 'moment', moment: m, root: m.parentId == null,
        x, y, cx: x + width / 2, w: width, h: height,
        row, col, depth: row
      });
    }
    row++;
  }
  const halfWidth = Math.max(120, (row * (width + gapX) - gapX) / 2 + 24);
  const bottomY = startY + Math.max(0, row - 1) * (height + gapY) + height + 42;
  const bounds = {
    minX: -halfWidth - 24, maxX: halfWidth + 24, minY: -58, maxY: bottomY + 52,
    width: 2 * (halfWidth + 24), height: bottomY + 110
  };
  return {
    cards, bands: [], stems: [], edges: [], bounds, total: cards.length,
    visible: cards.length, hidden: 0, rows: row, maxColumns, halfWidth,
    bottomY, topId: top ? String(top.moment.id) : null, variant
  };
}

// 확대 전 배치 상자 기준. 실제 화면 픽셀 좌표는 브라우저의 scale을 곱해 따로 잰다.
export function countXmasCollisions(cards) {
  let overlaps = 0;
  for (let i = 0; i < cards.length; i++) {
    const a = cards[i];
    for (let j = i + 1; j < cards.length; j++) {
      const b = cards[j];
      if (a.x < b.x + b.w && a.x + a.w > b.x &&
          a.y < b.y + b.h && a.y + a.h > b.y) overlaps++;
    }
  }
  return overlaps;
}
