// 로그인 세션 확인(auth/session-probe) 판정.
// 로그아웃 프로필에서는 계정 확인 경로가 401을 주는 것이 정상이다. 예전에는 200·204만 통과로 봐서
// 로그아웃 운영 검사가 --strict 에서 늘 실패했다. 로그인 프로필의 판정(200·204 확인)은 그대로 둔다.

export const SESSION_PROBE_PATHS = ['/api/account', '/api/lovetree/account', '/api/session', '/api/workspace'];

export function judgeSessionProbe({ loggedIn, probe }) {
  const answered = Object.entries(probe || {})
    .filter(([, value]) => value && Number.isFinite(value.status))
    .map(([path, value]) => ({ path, status: value.status }));
  const ok200 = answered.some(({ status }) => status === 200 || status === 204);

  if (loggedIn) {
    return ok200
      ? { status: 'pass', detail: '로그인 세션 응답 확인' }
      : { status: 'warn', detail: '계정 확인 경로에서 200을 못 봄(비로그인일 수 있음)' };
  }

  const unauthorised = answered.filter(({ status }) => status === 401);
  if (unauthorised.length) {
    return {
      status: 'pass',
      detail: `로그아웃 세션: ${unauthorised.map(({ path }) => path).join(', ')} 401(기대값) 확인`
    };
  }
  return {
    status: 'warn',
    detail: `로그아웃 세션인데 401을 못 봄 — 응답 ${answered.map(({ path, status }) => `${path} ${status}`).join(', ') || '없음'}`
  };
}
