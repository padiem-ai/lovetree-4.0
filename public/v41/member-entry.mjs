import {isOwnerSelectionRoute,isPublicSelectionRoute} from './selection-location.mjs';
import {loginUrlWithTheme} from './header-state.mjs';

// Shared Pages auth accepts local paths, not arbitrary query strings in `next`.
export const MEMBER_LOGIN_URL=globalThis.location?.hostname==='lovetree.padiem.net'?'/auth/login?next=%2F':'/auth/login?next=%2Fv41%2F';
export function memberLoginUrl(theme, intent) {
 return loginUrlWithTheme(MEMBER_LOGIN_URL, theme, intent);
}
// #3115: 4.1 에서 로그인하고 루트('/')로 돌아올 때는 고른 판으로 넘기지 않는다. 루트 문서 스크립트가 이 표식을 읽고 지운다.
const LOGIN_BACK_KEY='lt72.login41';
function loginNextIsRoot(href){
 try{
  const u=new URL(href,globalThis.location?.href||'https://lovetree.padiem.net/');
  const next=u.searchParams.get('next');
  if(!next||!next.startsWith('/')||next.startsWith('//')||/[\\#]/.test(next))return false;
  const t=new URL(next,'https://lovetree.padiem.net');
  if(t.origin!=='https://lovetree.padiem.net'||t.hash)return false;
  for(const k of t.searchParams.keys())if(k!=='intent'&&k!=='lang')return false;
  return t.pathname==='/';
 }catch{return false}
}
export function markLoginBack(href){
 if(!loginNextIsRoot(href))return false;
 try{globalThis.sessionStorage?.setItem(LOGIN_BACK_KEY,'1');return true}catch{return false}
}
export function clearLoginBack(){try{globalThis.sessionStorage?.removeItem(LOGIN_BACK_KEY)}catch{}}
export function shouldLoadMemberRecords(search='',cookie='',hash='') {
 if(isPublicSelectionRoute(hash))return false;
 return isOwnerSelectionRoute(hash)||new URLSearchParams(search).get('account')==='1'||/(?:^|;\s*)__Host-lovetree-shared=1(?:;|$)/.test(cookie);
}
