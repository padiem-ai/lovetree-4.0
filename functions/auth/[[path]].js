import { createSharedPagesAuth, failedLoginHome } from '../_lib/shared-auth.mjs';

// #1175: 로그인 콜백이 거절되면 JSON을 브라우저에 그대로 보여 주지 않고 떠난 판의 첫 화면으로 보낸다.
// 셸이 이 표지를 읽어 한 줄 안내와 다시 로그인 단추를 띄운다. 스스로 취소한 것은 5.1 만 따로 안내한다.
async function loginFailed(context) {
  const home = await failedLoginHome(context.request, context.env);
  const cancelled = home === '/v51/' && new URL(context.request.url).searchParams.get('error') === 'access_denied';
  return new Response(null, { status: 302, headers: { location: `${home}?loginNotice=${cancelled ? 'cancel' : '1'}`, 'cache-control': 'no-store' } });
}

// #7944(대표 결정 11-24): 옛 로그인 경로(API 프록시 → lovetree-auth-caller)를 걷어 냈다.
// 로그인·콜백·새로고침·로그아웃은 모두 공용 로그인(shared)이 맡는다. 확인용 쿠키 없이 들어온 옛 콜백은
// 첫 화면의 로그인 안내로 보낸다(다시 로그인하면 공용 로그인으로 이어진다).
export function createAuthPagesHandler({ shared = createSharedPagesAuth() } = {}) {
  return async function onRequest(context) {
    const path = new URL(context.request.url).pathname;
    const cookie = context.request.headers.get('cookie') || '';
    if (path === '/auth/callback' && !/(?:^|;\s*)lovetree_auth_state=/.test(cookie)) return loginFailed(context);
    const response = await shared(context.request, context.env);
    return path === '/auth/callback' && response.status >= 400 ? loginFailed(context) : response;
  };
}

export const onRequest = createAuthPagesHandler();
