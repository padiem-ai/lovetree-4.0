import { ApiError } from './errors.js';

// 공개 아이디(핸들) — 2026-11-30 대표 결정.
//  · 영문 소문자·숫자·밑줄 3~20자, 영문이나 숫자로 시작한다. 대소문자 무시 unique는 DB 색인이 맡는다.
//  · 예약어는 여기 한 곳에서만 판정한다(화면·서버가 같은 목록을 쓴다).
//  · 직접 고르지 않은 계정은 gardener-4821 꼴의 랜덤 아이디를 받는다.
//  · 랜덤 → 직접 고른 첫 변경은 무료, 그 뒤에는 30일에 한 번만 바꾼다.
export const HANDLE_MIN = 3;
export const HANDLE_MAX = 20;
export const HANDLE_CHANGE_DAYS = 30;
// 정식으로 열기 전에는 별명을 기다리지 않고 바꾼다(2027-01-01 대표 결정). 열 때 HANDLE_CHANGE_DAYS 로 되돌린다(#3135).
export const HANDLE_CHANGE_DAYS_NOW = 0;
export const HANDLE_PATTERN = /^[a-z0-9][a-z0-9_]{2,19}$/;
export const RESERVED_HANDLES = Object.freeze(new Set([
  'admin', 'administrator', 'api', 'auth', 'help', 'lovetree', 'moderator',
  'official', 'operator', 'root', 'security', 'staff', 'support', 'system', 'team',
  // #3185: 리모네 친구 — 일곱 캐릭터의 이름(공개 아이디 · 프로필 이름). 기존 회원은 그대로이고, 새로 만들거나 바꿀 때만 막는다.
  'remi', 'rosie', 'luna', 'pangi', 'lime', 'moni', 'tori'
]));

// #3213: 회원이 고를 수 있는 캐릭터(리모네 친구 일곱). 화면의 얼굴 번호와 같고, DB 제약(lovetree_account_handles_character_check)과 한 벌이다.
export const CHARACTER_IDS = Object.freeze(['wave', 'heart', 'sleep', 'laugh', 'glasses', 'phones', 'rewind']);
// 고르지 않았거나 모르는 값이면 null 이다. 공개 응답에는 null 을 싣지 않는다.
export const characterOf = value => CHARACTER_IDS.includes(value) ? value : null;
// 공개 응답에 별명과 나란히 싣는 칸. 고르지 않은 회원은 칸 자체가 없다.
export const characterField = value => characterOf(value) ? { characterId: value } : {};

export function normalizeHandle(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

export function validateHandle(value) {
  const handle = normalizeHandle(value);
  if (!handle) throw new ApiError(400, 'handle_required', '공개 아이디를 입력해 주세요.');
  // #3185: lemon: 별명 — 캐릭터 전용 별명은 공개 아이디 · 프로필 이름으로 못 쓴다.
  if (/^lemon:/.test(handle)) {
    throw new ApiError(400, 'handle_reserved', '이 아이디는 사용할 수 없어요. 다른 아이디를 골라 주세요.');
  }
  if (!HANDLE_PATTERN.test(handle)) {
    throw new ApiError(400, 'handle_invalid', '공개 아이디는 영문 소문자·숫자·밑줄 3~20자이며 영문이나 숫자로 시작해요.');
  }
  if (RESERVED_HANDLES.has(handle)) {
    throw new ApiError(400, 'handle_reserved', '이 아이디는 사용할 수 없어요. 다른 아이디를 골라 주세요.');
  }
  return handle;
}

export function randomHandle(random = Math.random) {
  return `gardener-${1000 + Math.floor(random() * 9000)}`;
}

// 겹쳤을 때 보여 줄 대체 후보. 입력에서 쓸 수 있는 글자만 남기고 짧게 만든다.
export function handleSuggestions(base, random = Math.random) {
  const stem = normalizeHandle(base).replace(/[^a-z0-9_]/g, '').replace(/_+$/g, '').slice(0, HANDLE_MAX - 4) || 'gardener';
  const out = [];
  const seen = new Set();
  for (let attempt = 0; attempt < 12 && out.length < 3; attempt += 1) {
    const candidate = `${stem}_${100 + ((Math.floor(random() * 900) + attempt * 101) % 900)}`;
    if (candidate === normalizeHandle(base) || seen.has(candidate)) continue;
    seen.add(candidate);
    out.push(candidate);
  }
  return out;
}

function uniqueTakenError(handle, random) {
  return new ApiError(409, 'handle_taken', '이미 누군가 쓰는 공개 아이디예요. 다른 아이디를 골라 주세요.', {
    suggestions: handleSuggestions(handle, random)
  });
}

export function createHandleService({
  repo,
  productId,
  now = () => Date.now(),
  random = Math.random,
  changeDays = HANDLE_CHANGE_DAYS,
  ensureAttempts = 8
}) {
  if (!repo || typeof repo.get !== 'function' || typeof repo.create !== 'function' || typeof repo.change !== 'function') {
    throw new Error('handle repo가 필요합니다');
  }
  if (typeof productId !== 'string' || !productId) throw new Error('productId가 필요합니다');

  async function get(subjectId) {
    return repo.get({ productId, subjectId });
  }

  // 로그인할 때 한 번 — 핸들이 없으면 랜덤으로 만든다. 동시 로그인은 PK 충돌로 한쪽만 이긴다.
  async function ensureHandle(subjectId) {
    if (typeof subjectId !== 'string' || !subjectId) return null;
    const existing = await get(subjectId);
    if (existing) return existing;
    for (let attempt = 0; attempt < ensureAttempts; attempt += 1) {
      const created = await repo.create({
        productId, subjectId, handle: randomHandle(random), source: 'random', changedAt: null
      });
      if (created) return created;
      const again = await get(subjectId);
      if (again) return again;
    }
    throw new ApiError(503, 'handle_unavailable', '공개 아이디를 만들지 못했어요. 잠시 뒤 다시 시도해 주세요.');
  }

  async function chooseHandle(subjectId, value) {
    const existing = await get(subjectId);
    // 지금 쓰는 값을 그대로 보내는 것은 변경이 아니다 — 랜덤 아이디(gardener-4821)도 그대로 유지할 수 있다.
    if (existing && normalizeHandle(value) === existing.handle) return existing;
    const handle = validateHandle(value);
    const at = now();
    if (existing && existing.source === 'chosen' && existing.changedAt) {
      const next = new Date(existing.changedAt).getTime() + changeDays * 86400000;
      if (Number.isFinite(next) && at < next) {
        throw new ApiError(429, 'handle_change_too_soon', `공개 아이디는 ${changeDays}일에 한 번 바꿀 수 있어요.`, {
          nextChangeAt: new Date(next).toISOString()
        });
      }
    }
    const changedAt = new Date(at).toISOString();
    if (!existing) {
      const created = await repo.create({ productId, subjectId, handle, source: 'chosen', changedAt });
      if (!created) {
        const raced = await get(subjectId);
        if (raced && raced.handle === handle) return raced;
        throw uniqueTakenError(handle, random);
      }
      return created;
    }
    const updated = await repo.change({ productId, subjectId, handle, changedAt });
    if (updated && updated.conflict) throw uniqueTakenError(handle, random);
    if (!updated) {
      const again = await get(subjectId);
      if (again && again.handle === handle) return again;
      throw new ApiError(404, 'handle_not_found', '공개 아이디를 찾을 수 없어요.');
    }
    return updated;
  }

  return { get, ensureHandle, chooseHandle };
}

// 기존 회원 백필 — 재개 가능. 만든 수·충돌 수만 돌려주고 계정 식별자는 남기지 않는다.
export async function backfillHandles({
  repo,
  productId,
  random = Math.random,
  apply = false,
  limit = 0,
  pageSize = 200
}) {
  if (!repo || typeof repo.missingSubjectIds !== 'function' || typeof repo.create !== 'function' || typeof repo.get !== 'function') {
    throw new Error('backfill repo가 필요합니다');
  }
  const max = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : Infinity;
  let checked = 0;
  let created = 0;
  let collisions = 0;
  let after = null;
  while (checked < max) {
    const take = Math.min(pageSize, max - checked);
    const subjects = await repo.missingSubjectIds({ productId, after, limit: take });
    if (!subjects.length) break;
    for (const subjectId of subjects) {
      after = subjectId;
      checked += 1;
      if (!apply) continue;
      let made = false;
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const row = await repo.create({
          productId, subjectId, handle: randomHandle(random), source: 'random', changedAt: null
        });
        if (row) { made = true; created += 1; break; }
        collisions += 1;
        if (await repo.get({ productId, subjectId })) { made = true; break; }
      }
      if (!made) throw new Error('handle_backfill_failed');
    }
  }
  return { checked, created, collisions, applied: apply };
}
