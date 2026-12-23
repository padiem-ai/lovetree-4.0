// 러브트리 5.1 — 내 메뉴에 붙는 운영 공지·내 의견·프로필의 순수 규칙(#3115).
// 화면(me51.js)과 시험이 같은 규칙을 쓰도록 브라우저 저장소 열쇠와 셈을 여기 한 곳에 둔다.
// 4.1 과 같은 열쇠(lt41.notices.seen·lt41.notices.dismissed·lt41.replySeen)를 그대로 쓴다.
export const NOTICE_SEEN_KEY = 'lt41.notices.seen';
export const NOTICE_DISMISSED_KEY = 'lt41.notices.dismissed';
export const REPLY_SEEN_KEY = 'lt41.replySeen';
export const NOTICE_PRIORITY = Object.freeze({ critical: 0, important: 1, info: 2 });

export function readIds(storage, key) {
  try {
    const value = JSON.parse(storage?.getItem?.(key) || '[]');
    return Array.isArray(value) ? value.map(String) : [];
  } catch {
    return [];
  }
}

export function writeIds(storage, key, ids) {
  try {
    storage?.setItem?.(key, JSON.stringify([...new Set((Array.isArray(ids) ? ids : []).map(String))]));
  } catch { /* 저장소가 막혀 있으면 이번 접속만 */ }
}

/** 4.1 이 본 운영센터 답글 id 묶음(localStorage lt41.replySeen, 마지막 500개). */
export function readSeenReplies(storage) {
  try {
    const raw = storage?.getItem?.(REPLY_SEEN_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(list) ? list.filter((id) => Number.isInteger(id)) : []);
  } catch {
    return new Set();
  }
}

export function writeSeenReplies(storage, seen) {
  try {
    storage?.setItem?.(REPLY_SEEN_KEY, JSON.stringify([...seen].slice(-500)));
  } catch { /* 저장소가 없으면 이번 접속만 */ }
}

/** 운영센터 답글(내 덧붙임은 빼고) 가운데 안 본 수. 4.1 feedback-board.mjs 와 같은 셈. */
export function unreadReplyCount(posts, seenIds) {
  const seen = seenIds instanceof Set ? seenIds : new Set(seenIds || []);
  let count = 0;
  for (const post of Array.isArray(posts) ? posts : []) {
    for (const reply of Array.isArray(post?.replies) ? post.replies : []) {
      if (reply && reply.mine !== true && !seen.has(reply.id)) count += 1;
    }
  }
  return count;
}

/** 띠에 세울 공지 하나: 닫은 것은 빼고 중요도·게시 시각 순. 4.1 notices.mjs chooseBanner 와 같다. */
export function chooseBanner(active, dismissedIds) {
  const dismissed = new Set((Array.isArray(dismissedIds) ? dismissedIds : []).map(String));
  const candidates = (Array.isArray(active) ? active : []).filter((item) => item && !dismissed.has(String(item.id)));
  candidates.sort((a, b) => (NOTICE_PRIORITY[a.priority] ?? 9) - (NOTICE_PRIORITY[b.priority] ?? 9)
    || String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')));
  return candidates[0] || null;
}

/** 한마디 글자 수: 줄바꿈을 뺀 앞뒤 공백을 지운 뒤 코드 포인트로 센다. 4.1 people-profile-settings 와 같다. */
export function bioLength(text) {
  return [...String(text || '').trim()].length;
}

/** 공개 아이디 오류 코드 → 사전 열쇠. 문구는 4.1·서버(handles.js)와 같은 말을 쓴다. */
export function handleErrorKey(answer) {
  const status = Number(answer?.status) || 0;
  const code = String(answer?.code || '');
  if (status === 401) return 'me51_handle_login';
  if (status === 0) return 'me51_handle_offline';
  if (status === 429 || code === 'handle_change_too_soon') return 'me51_handle_cooldown';
  if (code === 'handle_required') return 'me51_handle_required';
  if (code === 'handle_invalid') return 'me51_handle_invalid';
  if (code === 'handle_reserved') return 'me51_handle_reserved';
  if (code === 'handle_taken' || status === 409) return 'me51_handle_taken';
  return 'me51_handle_fail';
}

/** 내 프로필 오류 코드 → 사전 열쇠. 4.1 peopleProfileErrorKey 와 같은 갈래. */
export function profileErrorKey(answer) {
  const status = Number(answer?.status) || 0;
  const code = String(answer?.code || '');
  if (status === 401) return 'me51_prof_login';
  if (status === 0) return 'me51_prof_offline';
  if (status === 429 || code === 'rate_limited') return 'me51_prof_too_fast';
  const known = {
    profile_bio_too_long: 'me51_prof_bio_too_long',
    profile_bio_newline: 'me51_prof_bio_newline',
    profile_bio_contact: 'me51_prof_bio_contact',
    profile_bio_invalid: 'me51_prof_bio_invalid',
    profile_tree_not_public: 'me51_prof_tree_not_public',
    profile_tree_invalid: 'me51_prof_tree_not_public',
    member_write_restricted: 'me51_prof_restricted',
    profile_unavailable: 'me51_prof_unavailable'
  };
  return known[code] || 'me51_prof_save_fail';
}
