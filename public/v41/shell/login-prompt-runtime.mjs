import {createLoginPrompt, loginPromptHref} from './login-prompt.mjs';
import {HEADER_AUTH_HINT_KEY} from './header-initial.mjs';
import {readTheme} from '../header-state.mjs';
import {readVisitTheme} from '../visit-mode.mjs';

export function createLoginPromptRuntime(ctx) {
 let prompt = null;
 const theme = () => readVisitTheme() || readTheme(globalThis.localStorage);
 Object.defineProperties(ctx, {
  loginPromptTheme: {value: theme},
  loginPromptHref: {value: next => loginPromptHref(next, theme())},
  loginPrompt: {get: () => prompt, set: value => { prompt = value; }}
 });
 return {mount() {
  prompt = createLoginPrompt({
   notify: (text, options) => (0, ctx.notify)(text, options),
   isMember: () => {
    if (ctx.member?.snapshot()?.owned) return true;
    // #1929: 공유 감상 머리가 계정 단추로 보여 주는 방문자(계정 확인이 끝난 사람)도 로그인한 사람이다.
    if (ctx.source === 'share' && ctx.visitorAccount) return true;
    try { return globalThis.localStorage?.getItem(HEADER_AUTH_HINT_KEY) === 'in'; }
    catch { return false; }
   },
   theme: () => (0, ctx.loginPromptTheme)(),
   nowUrl: () => { try { const here = globalThis.location; return `${here.pathname}${here.search}${here.hash}` || '/v41/'; } catch { return '/v41/'; } }
  });
  if (typeof window !== 'undefined') window.__lt41LoginPrompt = prompt;
 }};
}
