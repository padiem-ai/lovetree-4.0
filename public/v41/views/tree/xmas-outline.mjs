// #1423 바탕 그림 속 나무 윤곽. 공 자리와 시험이 같은 좌표를 쓴다.
// 좌표는 그림에서 잰 값(xmas-plates.mjs)이며 기존 나무와 저장된 순간은 바꾸지 않는다.
import { XMAS_PLATES } from './xmas-plates.mjs';

// 그림 좌표를 배치 단위로 옮긴다. 가로 0은 나무 가운데, 세로 0은 그림 맨 위다.
// scale 은 그림 배율이며 선물 묶음을 펼쳤을 때만 1보다 크다.
export function xmasPlateGeometry(narrow, scale = 1) {
  const kind = narrow ? 'phone' : 'wide';
  const plate = XMAS_PLATES[kind];
  const unit = plate.unit * scale;
  const outline = plate.outline.map(([y, half]) => ({ y: y * unit, half: half * unit }));
  const s = plate.star;
  const star = {
    cx: 0, cy: s.cy * unit, r: s.r * unit,
    top: (s.cy - s.r) * unit, bottom: (s.cy + s.r * .84) * unit,
    inner: s.inner, photo: s.photo
  };
  const g = plate.gift;
  const gift = { x: (g.x - plate.axis) * unit, y: g.y * unit, w: g.w * unit, h: g.h * unit };
  return {
    kind, scale, unit, outline, star, gift,
    // 공은 별 아래 리본의 꼬리 끝보다 아래에 건다(리본을 가리지 않는다).
    crown: Math.max(star.bottom + 4, plate.bowTail * unit),
    top: outline[0].y, bottom: outline.at(-1).y,
    maxHalf: Math.max(...outline.map(a => a.half)),
    plate: {
      kind, scale, x: -plate.axis * unit, y: 0, w: plate.width * unit, h: plate.height * unit,
      files: plate.files, colors: plate.colors
    }
  };
}

export function xmasOutlineHalfAt(outline, y) {
  const anchors = outline.anchors || outline;
  if (y <= anchors[0].y) return anchors[0].half;
  for (let i = 1; i < anchors.length; i++) {
    const a = anchors[i - 1], b = anchors[i];
    if (y <= b.y) {
      const t = (y - a.y) / Math.max(1e-6, b.y - a.y);
      return a.half + (b.half - a.half) * t;
    }
  }
  return anchors.at(-1).half;
}

// 배치가 쓰는 그림과 같은 윤곽을 돌려준다.
export function xmasTreeOutline(layout) {
  const plate = layout?.plate || {};
  const geometry = xmasPlateGeometry(plate.kind === 'phone', plate.scale || 1);
  return {
    tip: geometry.top, bottomY: geometry.bottom,
    anchors: geometry.outline, maxHalf: geometry.maxHalf
  };
}

// 꼭대기 별 안쪽(첫 순간 사진 자리)을 별 상자 기준 백분율 꼭짓점으로 돌려준다.
export function xmasStarPhotoPolygon(narrow) {
  const s = XMAS_PLATES[narrow ? 'phone' : 'wide'].star;
  const points = [];
  for (let i = 0; i < 10; i++) {
    const reach = (i % 2 ? s.inner : 1) * s.photo * 50;
    const angle = -Math.PI / 2 + i * Math.PI / 5;
    points.push((50 + reach * Math.cos(angle)).toFixed(2) + '% ' + (50 + reach * Math.sin(angle)).toFixed(2) + '%');
  }
  return 'polygon(' + points.join(',') + ')';
}
