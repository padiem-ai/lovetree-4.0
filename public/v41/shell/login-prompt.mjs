import {loginUrlWithTheme, readTheme} from '../header-state.mjs';

export const LOGIN_PROMPT_TEXT = '로그인하면 이 기능을 사용할 수 있어요.';
export const LOGIN_PROMPT_BUTTON = '로그인';
export const LOGIN_PROMPT_CLASS = 'lt-login-action';

export function loginPromptHref(next, theme) {
 const target = String(next || '/v41/');
 return loginUrlWithTheme(`/auth/login?next=${encodeURIComponent(target)}`, theme);
}

export function createLoginPrompt({notify = null, isMember = () => false, theme = null, nowUrl = null, assign = null} = {}) {
 const themeOf = typeof theme === 'function' ? theme : () => { try { return readTheme(globalThis.localStorage); } catch { return ''; } };
 const urlOf = typeof nowUrl === 'function' ? nowUrl : () => {
  try { const here = globalThis.location; return `${here.pathname}${here.search}${here.hash}` || '/v41/'; }
  catch { return '/v41/'; }
 };
 const go = typeof assign === 'function' ? assign : href => { try { globalThis.location.assign(href); } catch {} };
 let lastHref = '', lastNext = '';
 const action = () => ({label: LOGIN_PROMPT_BUTTON, href: lastHref, next: lastNext, className: LOGIN_PROMPT_CLASS, run: () => go(lastHref)});
 function paintInDialog(target) {
  if (typeof document === 'undefined') return false;
  const dialogs = [...document.querySelectorAll('dialog[open]')];
  const host = target || dialogs[dialogs.length - 1];
  if (!host || typeof host.append !== 'function') return false;
  let box = host.querySelector(':scope > .lt-login-prompt');
  if (!box) {
   box = document.createElement('div');
   box.className = 'lt-login-prompt';
   box.setAttribute('role', 'status');
   host.prepend(box);
  }
  const spec = action();
  const span = document.createElement('span');
  span.textContent = LOGIN_PROMPT_TEXT;
  const link = document.createElement('a');
  link.className = `toast-action ${LOGIN_PROMPT_CLASS}`;
  link.href = spec.href;
  link.textContent = spec.label;
  link.dataset.ltLoginNext = spec.next;
  link.addEventListener('click', event => { event.preventDefault(); spec.run(); });
  box.replaceChildren(span, link);
  return true;
 }
 function requireLogin({force=false,host=null}={}) {
  if (!force&&isMember()) return false;
  lastNext = urlOf();
  lastHref = loginPromptHref(lastNext, themeOf());
  if (!paintInDialog(host)) notify?.(LOGIN_PROMPT_TEXT, {hold: true, action: action()});
  return true;
 }
 return {requireLogin, isMember, href: () => lastHref, next: () => lastNext, text: LOGIN_PROMPT_TEXT};
}
