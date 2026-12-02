// #1443 개인 페이지 주소 한 벌 — 앱 안 #u/<공개 아이디>, 복사·공유 /u/<공개 아이디>(/t/<공유 id>와 같은 방식).
// 아이디 형식은 서버 공개 아이디 규칙(server/handles.js)과 랜덤 아이디(gardener-1234)를 함께 받는다.
const HANDLE = /^(?:[a-z0-9][a-z0-9_]{2,19}|gardener-[0-9]{4})$/;

export function personHandle(value) {
  const handle = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return HANDLE.test(handle) ? handle : '';
}

export function personHash(handle) {
  const value = personHandle(handle);
  return value ? '#u/' + value : '';
}

// 주소가 개인 페이지면 {handle}(형식이 틀린 아이디는 빈 값 — 화면은 없는 페이지로 그린다), 아니면 null.
export function parsePersonHash(hash = '') {
  const match = /^#u\/([^/?#]*)(?:[/?].*)?$/.exec(String(hash));
  if (!match) return null;
  let raw = '';
  try { raw = decodeURIComponent(match[1]); } catch { raw = ''; }
  return { handle: personHandle(raw) };
}

export const isPersonHash = hash => parsePersonHash(hash) !== null;

export function personShareUrl(handle, origin = globalThis.location?.origin || '') {
  const value = personHandle(handle);
  return value ? origin + '/u/' + value : '';
}
