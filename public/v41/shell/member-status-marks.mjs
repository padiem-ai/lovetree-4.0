// #1918 14번: 셸이 그리는 회원 상태 표식·신호 한 벌.
// ltMemberSynced — 계정 확인(작업 공간 읽기)이 끝났다. ltMemberFailed — 끝나지 못했다(값은 그 상태).
// 확인 중에 누른 순간 담기 안내(public/v41/moment-add-wait.mjs)가 이 표식과 신호를 기다린다.
export const MEMBER_FAILED_PHASES = ['offline', 'rejected', 'conflict', 'login'];

// 저장하지 않은 변경이 있으면(dirty) 서버 상태가 바뀌는 중이므로 실패로 보지 않는다.
export function memberFailedPhase(status) {
 if (!status || status.dirty) return '';
 return MEMBER_FAILED_PHASES.includes(status.phase) ? status.phase : '';
}

// 상태를 그릴 때마다 부른다 — 표식은 늘 지금 상태를 가리키고, 실패 신호는 같은 실패에 한 번만 낸다.
export function paintMemberStatusMarks(root, status, scope = globalThis) {
 if (!root?.dataset) return;
 if (status?.phase === 'synced') root.dataset.ltMemberSynced = '1';
 else delete root.dataset.ltMemberSynced;
 const failed = memberFailedPhase(status);
 if (!failed) { delete root.dataset.ltMemberFailed; return; }
 if (root.dataset.ltMemberFailed === failed) return;
 root.dataset.ltMemberFailed = failed;
 const EventCtor = scope.CustomEvent || globalThis.CustomEvent;
 if (!EventCtor) return;
 try { scope.dispatchEvent?.(new EventCtor('lt41:member-failed', { detail: { phase: failed } })); } catch {}
}
