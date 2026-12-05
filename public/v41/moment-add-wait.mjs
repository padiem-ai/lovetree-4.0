// #1918 14번: 계정 확인(작업 공간 읽기)이 끝나기 전에 누른 담기를 확인이 끝난 뒤로 미루는 대기 한 벌.
// 셸은 확인 여부를 documentElement.dataset.ltMemberSynced(끝남)·ltMemberFailed(끝나지 못함, 값은 그 상태)로 남기고,
// 끝나면 lt41:member-synced, 끝나지 못하면 lt41:member-failed(detail.phase) 신호를 낸다(shell/member-status-marks.mjs).
// 확인 중에 로그인 안내를 부르면 로그인한 사람에게는 아무것도 띄우지 않으므로, 이 대기가 그 자리를 맡는다.
export const ADD_WAITING_TEXT = '계정을 확인하는 중이에요. 확인이 끝나면 바로 안내할게요.';
export const ADD_FAILED_TEXT = '내 기록을 불러오지 못했어요.';

export function createAddWait({ scope = globalThis, notify, requireLogin = null, memberLogin = null, openAdd } = {}) {
 let waiting = null;
 function detach() {
  scope.removeEventListener?.('lt41:member-synced', onSynced);
  scope.removeEventListener?.('lt41:member-failed', onFailed);
 }
 // 확인이 끝나지 못한 채 누른 경우 — 로그인이 풀렸으면 로그인 안내로, 그 밖에는 실패를 알린다.
 function fail(phase) {
  waiting = null;
  if (phase === 'login') {
   if (requireLogin) { requireLogin('new-tree'); return; }
   notify?.('로그인한 뒤 내 트리에 담을 수 있어요.');
   memberLogin?.();
   return;
  }
  notify?.(ADD_FAILED_TEXT);
 }
 function onSynced() {
  if (!waiting) return;
  const item = waiting;
  detach();
  waiting = null;
  openAdd?.(item);
 }
 function onFailed(event) {
  if (!waiting) return;
  detach();
  fail(event?.detail?.phase || '');
 }
 // 기다려야 하면 true(안내까지 이 함수가 맡는다), 곧바로 평소 길로 가면 false.
 function request(item) {
  const doc = scope.document;
  const root = doc?.documentElement?.dataset;
  if (doc?.body?.dataset?.member !== 'in' || typeof scope.addEventListener !== 'function') return false;
  // 이미 확인이 끝나지 못했다면 끝남 신호는 지나갔다 — 기다리지 않고 바로 알린다.
  if (root?.ltMemberFailed) { fail(root.ltMemberFailed); return true; }
  if (root?.ltMemberSynced === '1') return false;
  if (waiting === item) return true;
  waiting = item;
  notify?.(ADD_WAITING_TEXT);
  scope.addEventListener('lt41:member-synced', onSynced, { once: true });
  scope.addEventListener('lt41:member-failed', onFailed, { once: true });
  return true;
 }
 return { request, waiting: () => waiting };
}
