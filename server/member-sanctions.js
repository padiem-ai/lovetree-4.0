import { createHash } from 'node:crypto';
import { ApiError } from './errors.js';

// #2351 3단계: 회원 제재 판정 한 벌 — 서비스(쓰기 제한 판정)·내 소식 문구·이메일 차단 해시가 같이 쓴다.
// 제재 상태는 덧붙이는 행으로 남기고, 지금 상태는 가장 최근 행으로 판정한다(기간이 지나면 자동으로 풀린다).
export const SANCTION_KINDS = ['warn', 'restrict_write', 'suspend', 'suspend_permanent', 'force_withdraw'];
export const WRITE_BLOCKED_KINDS = new Set(['restrict_write', 'suspend', 'suspend_permanent', 'force_withdraw']);
export const PUBLIC_HIDDEN_KINDS = new Set(['suspend', 'suspend_permanent', 'force_withdraw']);
export const SANCTION_DEFAULT_DAYS = { warn: 0, restrict_write: 7, suspend: 30, suspend_permanent: null, force_withdraw: null };
const KIND_LABEL = { warn: '경고', restrict_write: '쓰기 제한', suspend: '정지', suspend_permanent: '영구 정지', force_withdraw: '강제 탈퇴', lift: '제재 해제' };
const KIND_ACTION = {
  warn: 'warn_member',
  restrict_write: 'restrict_write',
  suspend: 'suspend_member',
  suspend_permanent: 'suspend_permanent',
  force_withdraw: 'force_withdraw',
  lift: 'lift_sanction'
};

export function sanctionActionFor(kind) {
  return KIND_ACTION[kind] || null;
}

export function emailHashOf(email) {
  return createHash('sha256').update(String(email || '').trim().toLowerCase(), 'utf8').digest('hex');
}

// 가장 최근 제재 행이 지금도 유효한지 — 해제 행·기간 지난 행이면 null(제재 없음).
export function effectiveSanction(row, atMs) {
  if (!row || row.kind === 'lift') return null;
  if (row.endsAt) {
    const end = Date.parse(row.endsAt);
    if (Number.isFinite(end) && !(end > atMs)) return null;
  }
  return row;
}

// 제재 판정 읽기 — 표가 아직 없는(적용 전) 구간에서는 제재 없음으로 본다(42P01·42703).
export async function currentSanctionOf(communityRepo, { productId, subjectId, at } = {}) {
  if (!communityRepo || typeof communityRepo.currentSanction !== 'function') return null;
  let row = null;
  try {
    row = await communityRepo.currentSanction({ productId, subjectId });
  } catch (error) {
    if (error && (error.code === '42P01' || error.code === '42703')) return null;
    throw error;
  }
  return effectiveSanction(row, at ?? Date.now());
}

// 쓰기 제한·정지·영구 정지·강제 탈퇴 중이면 기존 오류 응답 모양으로 거절한다.
export async function assertCanWrite(communityRepo, { productId, subjectId, at } = {}) {
  const sanction = await currentSanctionOf(communityRepo, { productId, subjectId, at });
  if (sanction && WRITE_BLOCKED_KINDS.has(sanction.kind)) {
    throw new ApiError(403, 'member_write_restricted', '활동이 제한되어 있어요.');
  }
  return sanction;
}

// 내 소식 한 줄 문구 — 무엇이 왜, 언제까지. 사유가 없으면 사유 부분만 뺀다.
export function sanctionNoticeText(row) {
  if (!row) return '';
  const label = KIND_LABEL[row.kind] || '제재';
  if (row.kind === 'lift') return '제재가 풀렸어요.';
  const until = row.endsAt ? ` ${String(row.endsAt).slice(0, 10)}까지` : '';
  const reason = row.reason ? ` 사유: ${row.reason}` : '';
  return `${label} 제재를 받았어요${until}.${reason}`;
}
