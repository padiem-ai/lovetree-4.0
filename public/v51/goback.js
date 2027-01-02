// 체험 화면(다가가기 · 이해하기 · 따라 하기 · 말 놀이 · 뮤비 맞히기 · 에이전트)에서 나가면 들어오기 바로 전 자리로(디자인 11판 motion.js 의 goHome9).
// 새로 여는 것이 아니라 지나온 길을 거슬러 간다: [뒤로]를 또 눌러도 체험 화면으로 되돌아오지 않는다.
const INSIDE = /^\/v51\/(vip|dance|pal|guess|quiz|agent)\//;
export function goBack(fallback = '/v51/play') {
  try {
    const list = navigation.entries();
    for (let i = navigation.currentEntry.index - 1; i >= 0; i -= 1) {
      const u = new URL(list[i].url);
      if (u.origin === location.origin && !INSIDE.test(u.pathname)) { navigation.traverseTo(list[i].key); return; }
    }
  } catch { /* 지나온 길을 알 수 없는 브라우저 */ }
  let from = ''; try { from = sessionStorage.getItem('lt72.vipFrom') || ''; } catch { /* 저장할 수 없는 브라우저 */ }
  location.assign(/^\/v51\/(?!\/)/.test(from) && !INSIDE.test(from) ? from : fallback);
}
// 왼쪽 위의 [‹ 이전]. 새 탭으로 여는 누르기는 그대로 둔다
export const leaveBy = (a, fallback) => { a.addEventListener('click', (e) => { if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return; e.preventDefault(); goBack(fallback); }); };

// 트리와 쇼츠의 이전: 들어온 칸으로 돌아간다. 직접 받은 주소라면 앞 화면을 새 기록으로 만들지 않는다.
export function filmBack(fallback) {
  if (history.state?.inside) { history.back(); return; }
  // 다른 자체 화면에서 주소로 들어왔을 때만 그곳으로 돌아간다. 외부 주소는 따라가지 않는다.
  try {
    const from = new URL(document.referrer);
    if (from.origin === location.origin && /^\/v51(?:\/|$)/.test(from.pathname) && history.length > 1) { history.back(); return; }
  } catch { /* 바로 받은 주소 */ }
  LT.swap(fallback);
}
