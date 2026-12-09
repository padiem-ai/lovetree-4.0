// #1175: 로그인 콜백이 실패해 /v41/로 돌아온 경우의 한 줄 안내.
// 실패 사유는 서버 로그에만 남기고, 브라우저에는 문구와 다시 로그인 길만 보여 준다.
import {t} from '../i18n/index.mjs';

export const LOGIN_NOTICE_PARAM = 'loginNotice';
export function loginNoticeText() { return t('common.loginNotice'); }
export function loginNoticeButton() { return t('common.loginAgain'); }

export function loginNoticeFrom(search) {
  try { return new URLSearchParams(search).get(LOGIN_NOTICE_PARAM) === '1'; }
  catch { return false; }
}
