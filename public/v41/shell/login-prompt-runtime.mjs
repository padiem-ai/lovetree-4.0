import {createLoginPrompt, loginPromptHref} from './login-prompt.mjs';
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
   isMember: () => !!ctx.member?.snapshot()?.owned,
   theme: () => (0, ctx.loginPromptTheme)(),
   nowUrl: () => { try { const here = globalThis.location; return `${here.pathname}${here.search}${here.hash}` || '/v41/'; } catch { return '/v41/'; } }
  });
  if (typeof window !== 'undefined') window.__lt41LoginPrompt = prompt;
 }};
}
