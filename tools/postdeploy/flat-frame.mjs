// #1365: 안쪽 화면(서재·책·보드·지도)은 판 모양(테두리·둥근 모서리·그림자·바깥 여백) 없이
// 머리줄 바로 아래부터 화면 끝까지 꽉 붙는다(대표 결정 2026-11-25, 화면별 적용 #1688 #1703 #1708 #1714 #1721).
// 배포 후 검사의 '금테 프레임 있음' 판정은 이 결정 전의 모양이라 판 모양이 없는 화면을 모두 결함으로 적었다.
// 여기서는 같은 자리에서 '판 모양이 없다'를 숫자로 확인한다. 값은 판 모양 관측 기준선
// (tests/fixtures/frame-observation-baseline.json의 shelf·book·board·map)과 같다.

// 브라우저 안에서 돈다(page.evaluate에 함수째 넘긴다 — 바깥 값을 읽지 않는다).
export function measureFlatFrameInPage() {
  const vis = (el) => !!el && !el.hidden && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0;
  const frame = [document.getElementById('view'), document.getElementById('view-next')].find(vis) || document.getElementById('view');
  const stage = document.getElementById('stage');
  const header = document.querySelector('.app-header');
  const missing = [['#view', frame], ['#stage', stage], ['.app-header', header]].filter(([, el]) => !el).map(([name]) => name);
  if (missing.length) return { missing };
  const fs = getComputedStyle(frame);
  const ss = getComputedStyle(stage);
  const r = frame.getBoundingClientRect();
  return {
    border: [fs.borderTopWidth, fs.borderRightWidth, fs.borderBottomWidth, fs.borderLeftWidth],
    radius: [fs.borderTopLeftRadius, fs.borderTopRightRadius, fs.borderBottomRightRadius, fs.borderBottomLeftRadius],
    shadow: fs.boxShadow,
    stagePadding: [ss.paddingTop, ss.paddingRight, ss.paddingBottom, ss.paddingLeft],
    rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom },
    headerBottom: header.getBoundingClientRect().bottom,
    viewport: { width: document.documentElement.clientWidth, height: window.innerHeight }
  };
}

const ZERO = /^0(?:\.0+)?(?:px)?$/;
const isZero = (v) => ZERO.test(String(v ?? '').trim());

// 측정값 → 문제 목록(빈 배열이면 통과). 반 픽셀 안팎의 반올림은 tolerance(기본 1px)로 받는다.
export function judgeFlatFrame(measured, { tolerance = 1 } = {}) {
  if (!measured) return ['바깥 판 모양을 못 쟀음'];
  if (measured.missing) return [`바깥 판 모양을 못 쟀음: ${measured.missing.join(', ')} 없음`];
  const problems = [];
  const { border, radius, shadow, stagePadding, rect, headerBottom, viewport } = measured;
  if (!border.every(isZero)) problems.push(`판 테두리가 남음: ${border.join(' ')} (기대 0)`);
  if (!radius.every(isZero)) problems.push(`판 모서리가 둥글음: ${radius.join(' ')} (기대 0)`);
  if (String(shadow).trim() !== 'none') problems.push(`판 그림자가 남음: ${shadow} (기대 none)`);
  if (!stagePadding.every(isZero)) problems.push(`무대 바깥 여백이 남음: ${stagePadding.join(' ')} (기대 0)`);
  const gaps = {
    왼쪽: rect.left,
    오른쪽: viewport.width - rect.right,
    위쪽: rect.top - headerBottom,
    아래쪽: viewport.height - rect.bottom
  };
  const loose = Object.entries(gaps).filter(([, gap]) => !(Math.abs(gap) <= tolerance));
  if (loose.length) problems.push(`화면이 머리줄 아래 끝까지 붙지 않음: ${loose.map(([name, gap]) => `${name} ${Math.round(gap * 10) / 10}px`).join(', ')}`);
  return problems;
}
