// #1802: 위쪽 공통 메뉴의 '지금 화면' 표시를 한 곳에서 정한다.
// 여섯 탭 가운데 하나만 켜고, 탭이 가리키지 않는 첫 화면은 로고가 맡는다. 둘러보기 화면은 둘러보기 탭 하나만 켠다.
export function syncTopMenuCurrent(doc, { current = '', explore = false } = {}) {
  if (!doc || typeof doc.querySelectorAll !== 'function') return;
  for (const button of doc.querySelectorAll('[data-view]')) {
    const view = button?.dataset?.view || '';
    // 그래프 보기(#627)는 지도 안의 보기 하나다 — 지도 탭이 켜진다.
    const on = !explore && (view === current || (current === 'track60-graph.html' && view === 'track56-network.html'));
    button.setAttribute('aria-current', String(on));
  }
  // 시험 하네스는 globalThis.document를 흉내 낸 최소 개체로 바꾼다 — 없는 찾기 함수는 건너뛴다.
  const one = selector => typeof doc.querySelector === 'function' ? doc.querySelector(selector) : null;
  const browse = one('#community-menu') || (typeof doc.getElementById === 'function' ? doc.getElementById('community-menu') : null);
  if (browse) browse.setAttribute('aria-current', String(!!explore));
  const brand = one('.app-header .brand');
  if (!brand) return;
  if (!explore && current === 'src064-orbit.html') brand.setAttribute('aria-current', 'page');
  else brand.removeAttribute('aria-current');
}
