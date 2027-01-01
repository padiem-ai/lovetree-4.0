// 다가가기(/v51/vip/) 화면 시험이 함께 쓰는 도움 함수. 서버는 시험 서버(메모리)이고, 영상은 가짜 재생기다.
import { REQUIRE, SITE, startV5Server } from './v5-server-2840.mjs';
import { launchBrowser, skip } from './v5-server-2840-browser.mjs';

export const opts = (timeout) => ({ skip: REQUIRE ? false : skip, timeout });
export const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 20000 });
export const start = async (t, more = {}) => { const server = await startV5Server({ root: SITE, ...more }), browser = await launchBrowser(); t.after(async () => { await browser.close(); await server.close(); }); return { server, browser, origin: server.origin }; };
// 가짜 재생기: 시각은 멈춰 있고 시험이 정한다(p.t)
export const fakePlayer = ({ respectCue = false } = {}) => {
  window.__yt = [];
  class Player {
    constructor(el, opts) {
      this.opts = opts; this.t = opts.playerVars?.start || 0; this.id = opts.videoId || ''; this.state = -1; this.calls = [];
      const frame = document.createElement('iframe'); frame.title = 'player'; frame.style.cssText = 'width:100%;height:100%;border:0;display:block'; el.replaceWith(frame); this.frame = frame;
      window.__yt.push(this);
      queueMicrotask(() => {
        const playing = this.id && (!respectCue || opts.playerVars?.autoplay !== 0);
        this.state = playing ? 1 : 5;
        opts.events?.onReady?.({ target: this });
        if (playing) opts.events?.onStateChange?.({ target: this, data: 1 });
      });
    }
    set(s) { this.state = s; this.opts.events?.onStateChange?.({ target: this, data: s }); }
    getCurrentTime() { return this.t; } getPlayerState() { return this.state; } getVideoData() { return { video_id: this.id }; } getDuration() { return 240; }
    playVideo() { this.set(1); } pauseVideo() { this.set(2); } mute() {} unMute() {} setVolume() {} setPlaybackRate() {} isMuted() { return false; }
    seekTo(t) { this.t = t; }
    loadVideoById(o) { this.id = o.videoId; this.t = o.startSeconds || 0; this.set(1); } cueVideoById(o) { this.id = o.videoId; this.t = o.startSeconds || 0; this.set(5); }
    destroy() { this.dead = true; this.frame?.remove(); }
  }
  window.YT = { Player };
  try { if (!localStorage.getItem('lt72.lang')) localStorage.setItem('lt72.lang', 'ko'); } catch { /* 시험 */ }
};
// 한 사람의 브라우저. as 가 없으면 손님
export async function visitor(browser, origin, { as = '', width = 1366, height = 900, respectCue = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', locale: 'ko-KR', isMobile: width < 700, hasTouch: width < 700 });
  await ctx.addInitScript(fakePlayer, { respectCue });
  // 시험 응답을 바꿀 때 요청 가로채기 자체를 떼었다 붙이지 않는다. 처리 중인 요청도 이 문맥의 한 처리기만 맡는다.
  let localRoute = null;
  await ctx.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== '127.0.0.1') return route.abort();
    return localRoute?.(route, url) ?? route.continue();
  });
  const p = await ctx.newPage(), errors = []; p.on('pageerror', (e) => errors.push(String(e)));
  const login = (who, q = p) => q.goto(origin + '/auth/login?next=%2Fv51%2Fvip%2F%3Flist%3D1' + (who === 'subject-b' ? '&as=subject-b' : ''), { waitUntil: 'load' });
  const open = async (q = p) => { await q.goto(origin + '/v51/vip/?list=1', { waitUntil: 'load' }); await list(q); };
  if (as) { await login(as); await list(p); } else await open();
  return { ctx, p, errors, login, open, setLocalRoute: (fn) => { localRoute = fn; } };
}
export const list = async (p) => { await p.locator('#tkList .tk:visible').first().waitFor({ timeout: 20000 }); await until(p, () => !!window.vip); };
// 첫 공연의 티켓을 끊고 첫 자리에 앉는다
export async function sit(p) {
  await p.locator('#tkList .tk:visible').first().click();
  const tear = p.locator('.hFoot .btn.big'); if (await tear.count()) await tear.click();
  await until(p, () => vip.s.state === 'hall' && !vip.s.busy);
  await p.locator('#sbs .sb').first().click();
  await until(p, () => vip.s.state === 'seat' && vip.s.ready && !vip.s.busy && vip.s.ps === 1);
}
export const at = (p, t) => p.evaluate((t) => vip.p.seekTo(t), t);
export const pick = (p) => p.locator('.feelGo').click();
export const said = (p, text) => until(p, (text) => document.getElementById('msg').textContent.includes(text), text);
export const trees = async (server, who = 'subject-a') => (await server.workspace(who))?.doc.trees || [];
export const wallet = (p) => p.locator('.walGo').evaluate((e) => (e.hidden ? 0 : +e.textContent.replace(/\D/g, '')));
export const local = (p, k) => p.evaluate((k) => localStorage.getItem(k), k);
