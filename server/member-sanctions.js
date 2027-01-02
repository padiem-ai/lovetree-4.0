import { createHash, createHmac } from 'node:crypto';
import { ApiError } from './errors.js';

// #2351 3단계: 회원 제재 판정 한 벌 — 서비스(쓰기 제한 판정)·내 소식 문구·이메일 차단 해시가 같이 쓴다.
// 제재 상태는 덧붙이는 행으로 남기고, 지금 상태는 가장 최근 행으로 판정한다(기간이 지나면 자동으로 풀린다).
export const SANCTION_KINDS = ['warn', 'restrict_write', 'suspend', 'suspend_permanent', 'force_withdraw'];
export const WRITE_BLOCKED_KINDS = new Set(['restrict_write', 'suspend', 'suspend_permanent', 'force_withdraw']);
export const PUBLIC_HIDDEN_KINDS = new Set(['suspend', 'suspend_permanent', 'force_withdraw']);
export const SANCTION_DEFAULT_DAYS = { warn: 0, restrict_write: 7, suspend: 30, suspend_permanent: null, force_withdraw: null };
// 겹친 제재의 우선순위 — 무거운 순서. 한 회원에게 살아 있는 제재는 늘 하나(가장 최근 행)이고,
// 살아 있는 제재보다 가벼운 제재는 걸지 않는다(먼저 풀고 다시 건다). 같은 단계는 새 행이 기간을 바꾼다.
export const SANCTION_RANK = { warn: 1, restrict_write: 2, suspend: 3, suspend_permanent: 4, force_withdraw: 5 };
// 이의 신청 글 길이 상한(표의 CHECK와 같은 값).
export const APPEAL_BODY_MAX = 1000;
// #2508 보기 전용 관리자 키 머리말. 이 키는 사용량 읽기만 연다 — 제재·이의 신청 관리자 경로에서는 늘 403이다.
export const ADMIN_READ_KEY_HEADER = 'x-lovetree-usage-key';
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

const normalizeEmail = email => String(email || '').trim().toLowerCase();

// 옛 이메일 해시(#2377): 키 없는 SHA-256. 남아 있는 옛 차단 행 비교와 #2382 탈퇴 이메일 해시(재가입 반복 세기)가 쓴다.
export function emailHashOf(email) {
  return createHash('sha256').update(normalizeEmail(email), 'utf8').digest('hex');
}

// 재가입 막기 해시(대표 결정 12-10): 서버 비밀값을 섞은 HMAC-SHA256 — DB만 새어서는 이메일 후보를 맞춰 볼 수 없다.
// 비밀값은 AI 상담 user_hash와 같은 LOVETREE_PROXY_SECRET을 재사용한다. 비밀값이 없으면(로컬·시험) 옛 해시로 남긴다.
export const SANCTION_EMAIL_HASH_LABEL = 'lovetree-sanction-email:';
export function sanctionEmailHash(email, secret = '') {
  if (!secret) return emailHashOf(email);
  return createHmac('sha256', String(secret)).update(SANCTION_EMAIL_HASH_LABEL + normalizeEmail(email), 'utf8').digest('hex');
}

// 가입 때 확인하는 해시 — 새 해시(HMAC)와 옛 해시(SHA-256) 둘 다. 옛 차단 행이 남아 있어도(최대 1년) 같은 이메일이 막힌다.
export function sanctionEmailHashCandidates(email, secret = '') {
  return [...new Set([sanctionEmailHash(email, secret), emailHashOf(email)])];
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

// 탈퇴 대기(30일 복구 기간)인가. 저장소마다 인자 모양이 다르고, 표가 아직 없는 구간은 대기 없음으로 본다.
async function pendingDeletionOf(communityRepo, { productId, subjectId }) {
  if (typeof communityRepo?.isPendingDeletion !== 'function') return false;
  try {
    const read = communityRepo.isPendingDeletion;
    return (read.length >= 2 ? await read(productId, subjectId) : await read({ productId, subjectId })) === true;
  } catch (error) {
    if (error && (error.code === '42P01' || error.code === '42703')) return false;
    throw error;
  }
}

// 공개 목록에서 주인을 숨길 때인가 — 4.1 공개 목록과 같은 규칙(살아 있는 정지·영구 정지·탈퇴 처리, #3135 탈퇴 대기).
// 제재 표가 아직 없는 구간(42P01·42703)은 currentSanctionOf 가 null 로 돌려주고, 그 밖의 조회 실패는 그대로 올린다.
export async function publicSanctionHidden(communityRepo, { productId, subjectId, at } = {}) {
  const sanction = await currentSanctionOf(communityRepo, { productId, subjectId, at });
  return !!(sanction && PUBLIC_HIDDEN_KINDS.has(sanction.kind)) || pendingDeletionOf(communityRepo, { productId, subjectId });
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
export function sanctionNoticeText(row, phase = 'start') {
  if (!row) return '';
  const label = KIND_LABEL[row.kind] || '제재';
  if (phase === 'appeal') return row.kind === 'accepted' ? '이의 신청을 받아들였어요. 제재가 풀렸어요.' : `이의 신청을 받아들이지 않았어요.${row.reason ? ` 사유: ${row.reason}` : ''}`;
  if (row.kind === 'lift') return '제재가 풀렸어요.';
  if (phase === 'end') return `${label} 기간이 끝났어요.`;
  const until = row.endsAt ? ` ${String(row.endsAt).slice(0, 10)}까지` : '';
  const reason = row.reason ? ` 사유: ${row.reason}` : '';
  return `${label} 제재를 받았어요${until}.${reason}`;
}

// 지금 살아 있는 제재보다 가벼운 단계를 걸려 하면 거절한다 — 가장 최근 행이 판정이므로, 가벼운 행이 덮으면
// 무거운 제재가 조용히 풀리기 때문이다(예: 영구 정지 뒤 경고). 같은 단계·더 무거운 단계는 그대로 건다.
export function assertNotWeaker(active, kind) {
  if (!active || active.kind === 'lift') return;
  if ((SANCTION_RANK[kind] || 0) < (SANCTION_RANK[active.kind] || 0)) {
    throw new ApiError(409, 'sanction_weaker_than_current', '지금 걸린 제재보다 가벼운 제재는 걸 수 없어요. 먼저 풀고 다시 걸어 주세요.', { currentKind: active.kind });
  }
}

// 쓰기 제한 이상에서 막는 요청 — 메서드·경로 표 한 벌. 로그인 확인 경계(account-guard)가 모든 API 앞에서 이 표로 판정한다.
// 끄기·지우기(DELETE, 소개 끄기, 비공개로 돌리기)와 신고·차단·팔로우·내 비공개 기록 저장은 막지 않는다.
const bodyFlag = (request, name) => {
  try { return JSON.parse(typeof request?.body === 'string' ? request.body : String(request?.body || ''))?.[name]; }
  catch { return undefined; }
};
const V5_VISIBLE = new Set(['public', 'link']);
const v5VisibilityOn = request => V5_VISIBLE.has(bodyFlag(request, 'visibility'));
const v5RoomAction = request => {
  let body = null;
  try { body = JSON.parse(typeof request?.body === 'string' ? request.body : String(request?.body || '')); }
  catch { return 'invalid'; }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return 'invalid';
  if (body.action === 'leave' || body.leave === true) return 'leave';
  if (body.action !== undefined) return typeof body.action === 'string' ? body.action : 'invalid';
  if (body.turn !== undefined) return 'turn';
  if (body.key !== undefined && body.key !== '') return 'join';
  return 'create';
};
const v5RoomSharedWrite = request => { const action = v5RoomAction(request); return action !== 'leave' && action !== 'invalid'; };
export const SANCTION_WRITE_ROUTES = Object.freeze([
  { name: 'share_create', method: 'POST', path: /^\/api\/shares$/ },
  { name: 'share_discover_on', method: 'PUT', path: /^\/api\/shares\/[^/]+\/discovery$/ },
  { name: 'tree_public_on', method: 'PUT', path: /^\/api\/trees\/[^/]+\/visibility$/, when: request => bodyFlag(request, 'visibility') === 'public' },
  { name: 'tree_discover_on', method: 'PUT', path: /^\/api\/trees\/[^/]+\/discover$/, when: request => bodyFlag(request, 'discover') === true },
  { name: 'visit_save', method: 'POST', path: /^\/api\/visits\/[^/]+\/(?:tree|moments\/[^/]+)\/save$/ },
  { name: 'comment_write', method: 'POST', path: /^\/api\/community\/shares\/[^/]+\/(?:moments\/[^/]+\/)?comments$/ },
  { name: 'comment_edit', method: 'PATCH', path: /^\/api\/community\/(?:shares\/[^/]+\/(?:moments\/[^/]+\/)?)?comments\/[^/]+$/ },
  { name: 'reaction', method: 'PUT', path: /^\/api\/community\/shares\/[^/]+\/(?:moments\/[^/]+\/)?reaction$/ },
  { name: 'favorite', method: 'PUT', path: /^\/api\/community\/shares\/[^/]+\/favorite$/ },
  { name: 'stage_vote', method: 'PUT', path: /^\/api\/community\/stages\/[^/]+\/vote$/ },
  // 5 전용 길 — 공개로 만들기·공개로 바꾸기·공개된 것 고치기·함께하기·투표·추천만 막는다.
  { name: 'v5_play_public_create', method: 'POST', path: /^\/api\/v5\/plays$/, when: v5VisibilityOn },
  { name: 'v5_play_public_change', method: 'PATCH', path: /^\/api\/v5\/plays$/, when: v5VisibilityOn },
  { name: 'v5_play_public_change', method: 'PUT', path: /^\/api\/v5\/plays$/, when: v5VisibilityOn },
  { name: 'v5_play_count', method: 'POST', path: /^\/api\/v5\/play-counts$/ },
  { name: 'v5_room_shared', method: 'POST', path: /^\/api\/v5\/rooms$/, when: v5RoomSharedWrite },
  { name: 'v5_share_state', method: 'PUT', path: /^\/api\/v5\/share-state$/ },
  { name: 'v5_discovery_public_create', method: 'POST', path: /^\/api\/v5\/discoveries$/, when: v5VisibilityOn },
  { name: 'v5_discovery_public_edit', method: 'PUT', path: /^\/api\/v5\/discoveries\/[^/]+$/, when: v5VisibilityOn },
  { name: 'v5_discovery_public_edit', method: 'PATCH', path: /^\/api\/v5\/discoveries\/[^/]+$/, when: v5VisibilityOn },
  { name: 'v5_discovery_reaction', method: 'POST', path: /^\/api\/v5\/discoveries\/[^/]+\/reactions$/, when: request => bodyFlag(request, 'on') !== false },
  { name: 'v5_cup_public_create', method: 'POST', path: /^\/api\/v5\/cups$/, when: v5VisibilityOn },
  { name: 'v5_cup_public_edit', method: 'PUT', path: /^\/api\/v5\/cups\/[^/]+$/, when: v5VisibilityOn },
  { name: 'v5_cup_public_edit', method: 'PATCH', path: /^\/api\/v5\/cups\/[^/]+$/, when: v5VisibilityOn },
  { name: 'v5_cup_play', method: 'POST', path: /^\/api\/v5\/cups\/[^/]+\/plays$/ },
  { name: 'v5_falls', method: 'POST', path: /^\/api\/v5\/falls$/ },
  // #3213: 남에게 보이는 캐릭터를 고르는 것은 프로필 한마디와 같이 막는다(서비스도 한 번 더 본다).
  { name: 'v5_character', method: 'PUT', path: /^\/api\/v5\/character$/ },
  { name: 'v5_cover', method: 'PUT', path: /^\/api\/v5\/cover$/ },
  // 이야기책 보내기는 공개 링크를 만든다. 없애기와 신고는 이 표에 넣지 않는다(쓰기 제한 중에도 된다).
  { name: 'v5_story_book_create', method: 'POST', path: /^\/api\/v5\/story-books$/ },
  // #3376 공연 속마음: 모두에게 보이기와 공감 켜기를 막는다. 삭제 · 공감 거두기 · 신고는 쓰기 제한 중에도 된다.
  { name: 'v5_show_say', method: 'PUT', path: /^\/api\/v5\/show-says$/ },
  { name: 'v5_show_say_heart', method: 'PUT', path: /^\/api\/v5\/show-says\/[^/]+\/heart$/, when: request => bodyFlag(request, 'on') !== false },
  // #3376 작은 것들: 남에게 수나 영상으로 보이는 것만 막는다. 즐겨찾기(내 것)와 공연 요청(운영만 봄)은 막지 않는다.
  { name: 'v5_next_vote', method: 'PUT', path: /^\/api\/v5\/next-votes$/, when: request => bodyFlag(request, 'on') !== false },
  { name: 'v5_pal', method: 'PUT', path: /^\/api\/v5\/pals$/, when: request => bodyFlag(request, 'pal') !== null },
  { name: 'v5_fan_seat', method: 'POST', path: /^\/api\/v5\/fan-seats$/ },
  // #3376 내 편집 · 내 춤: 남에게 여는 것과 방송국의 공감만 막는다. 나만 보는 저장, 닫기, 삭제, 신고는 된다.
  { name: 'v5_edit_open', method: 'PUT', path: /^\/api\/v5\/edits$/, when: request => bodyFlag(request, 'open') === true },
  { name: 'v5_cast_heart', method: 'PUT', path: /^\/api\/v5\/casts\/[^/]+\/heart$/, when: request => bodyFlag(request, 'on') !== false },
  { name: 'v5_dance_open', method: 'POST', path: /^\/api\/v5\/dances$/, when: request => bodyFlag(request, 'open') === true },
  { name: 'v5_dance_change', method: 'PUT', path: /^\/api\/v5\/dances\/[^/]+$/, when: request => bodyFlag(request, 'open') !== false }
]);

export function sanctionWriteRoute(request) {
  const method = String(request?.method || 'GET').toUpperCase();
  const path = String(request?.path || '');
  return SANCTION_WRITE_ROUTES.find(route => route.method === method && route.path.test(path) && (!route.when || route.when(request))) || null;
}

// 강제 탈퇴(90일 보관 중)여도 열어 두는 본인 경로 — 내 제재 보기와 이의 신청 하나뿐이다.
export const SANCTION_SELF_PATHS = Object.freeze(['/api/community/me/sanction', '/api/community/me/sanction/appeal']);
export const isSanctionSelfPath = request => SANCTION_SELF_PATHS.includes(String(request?.path || ''));

// 정지·영구 정지(대표 결정 12-10): 내 비공개 기록 저장까지 모든 쓰기를 막는다. 열어 두는 것은 읽기(GET·HEAD·OPTIONS)와
// 내 제재 보기·이의 신청뿐이다(로그아웃은 Pages 인증 함수가 맡아 이 경계를 지나지 않는다).
export const SUSPENDED_KINDS = new Set(['suspend', 'suspend_permanent']);
const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
export function suspendedWriteBlocked(sanction, request) {
  if (!sanction || !SUSPENDED_KINDS.has(sanction.kind)) return false;
  return !READ_METHODS.has(String(request?.method || 'GET').toUpperCase()) && !isSanctionSelfPath(request);
}

// 경계 판정 한 곳: 이 요청을 지금 제재가 막는가. 막으면 기존 오류 모양(403 member_write_restricted)으로 거절하고,
// 화면이 무엇을 왜 언제까지 막는지 안내할 수 있게 종류와 끝 시각만 덧붙인다(사유·처리자는 싣지 않는다).
export function assertRequestAllowed(sanction, request) {
  if (!sanction || !WRITE_BLOCKED_KINDS.has(sanction.kind)) return;
  if (suspendedWriteBlocked(sanction, request)) {
    throw new ApiError(403, 'member_write_restricted', '활동이 제한되어 있어요.', { sanctionKind: sanction.kind, endsAt: sanction.endsAt || null, action: 'suspended' });
  }
  const route = sanctionWriteRoute(request);
  if (!route) return;
  throw new ApiError(403, 'member_write_restricted', '활동이 제한되어 있어요.', { sanctionKind: sanction.kind, endsAt: sanction.endsAt || null, action: route.name });
}

// #2351 대표 결정 D6(12-13): 제재 하나에 이의 신청은 1회 — 이미 낸 제재에는 다시 낼 수 없다.
// 제재 행(이의 신청 재료)만으로 아는 정보라 저장소·화면을 바꾸지 않고 판정한다. sanctionId가 없으면 재료 부족으로 보지 않는다.
export function sanctionAppealUsed(line) {
  const sanctionId = line?.sanction?.sanctionId;
  return sanctionId !== undefined && sanctionId !== null && line?.sanction?.appealUsed === true;
}

// 내 소식 줄 재료 — 제재 행·이의 신청을 시작·끝·풀림·이의 결과 줄로 바꾼다(문구는 화면 사전이 만든다).
// 끝 줄은 기간이 지나 저절로 풀린 행에만 생긴다: 끝나기 전에 다른 행(풀기·새 제재)이 덮었으면 끝 줄이 없다.
export function sanctionNewsEvents(rows = [], appeals = [], atMs = Date.now()) {
  const ordered = [...rows].sort((a, b) => Number(a.id) - Number(b.id));
  const events = [];
  ordered.forEach((row, index) => {
    if (row.kind === 'lift') {
      events.push({ id: `sanction|${row.id}`, phase: 'lift', kind: 'lift', at: row.createdAt, endsAt: null, reason: row.reason || null, sanctionId: row.id });
      return;
    }
    events.push({ id: `sanction|${row.id}`, phase: 'start', kind: row.kind, at: row.createdAt, endsAt: row.endsAt || null, reason: row.reason || null, sanctionId: row.id });
    if (!row.endsAt) return;
    const end = Date.parse(row.endsAt);
    if (!Number.isFinite(end) || end > atMs) return;
    const next = ordered[index + 1];
    if (next && Date.parse(next.createdAt) <= end) return;
    events.push({ id: `sanction-end|${row.id}`, phase: 'end', kind: row.kind, at: new Date(end).toISOString(), endsAt: row.endsAt, reason: null, sanctionId: row.id });
  });
  for (const appeal of appeals) {
    if (!appeal || appeal.status === 'open' || !appeal.decidedAt) continue;
    events.push({ id: `appeal|${appeal.id}`, phase: 'appeal', kind: appeal.status, at: appeal.decidedAt, endsAt: null, reason: appeal.decisionReason || null, sanctionId: appeal.sanctionId });
  }
  return events;
}
