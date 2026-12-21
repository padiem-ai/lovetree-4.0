// v5 화면 시험 기본값: 외부 유튜브(IFrame API·임베드·썸네일)를 실제로 부르지 않고 대역을 쓴다.
// 그래야 로컬과 CI 가 같은 조건이 된다 — 실제 유튜브는 127.0.0.1 같은 출처에서 임베드를 거절(onError)해 CI 에서만 재생 오류가 났다.
// 대역은 공식 IFrame API 와 같은 이름만 흉내 낸다:
//   YT.Player(events: onReady·onStateChange·onError), playVideo·pauseVideo·mute·unMute·seekTo·loadVideoById·
//   getPlayerState·getCurrentTime·getDuration·getIframe·destroy.
// 재생 오류 조건: window.__yt.fail = true | '*' | [영상 번호...] 이면 재생기가 onError({data: window.__yt.failCode || 150}) 를 보낸다.
// window.__yt.hold = true 면 준비만 되고 재생(시각 진행)은 하지 않는다.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

function fakeYouTubeApi() {
  const reg = window.__yt = window.__yt || {};
  reg.players = reg.players || [];
  reg.loads = reg.loads || [];
  const failing = (videoId) => {
    const f = reg.fail;
    if (f === true || f === '*') return true;
    if (Array.isArray(f)) return f.indexOf(videoId) >= 0;
    return false;
  };
  class Player {
    constructor(el, opts) {
      this.opts = opts || {};
      const pv = this.opts.playerVars || {};
      this.video = this.opts.videoId || '';
      this.state = -1;
      this.offset = Number(pv.start) || 0;
      this.endAt = pv.end !== undefined && pv.end !== null ? Number(pv.end) : null;
      this.t0 = 0;
      this.destroyed = false;
      const iframe = document.createElement('iframe');
      iframe.src = 'about:blank';
      iframe.title = 'YouTube';
      iframe.dataset.video = this.video;
      // 공식 재생기처럼 준 자리의 이름(id·class)을 틀로 옮긴다 — 앱이 그 이름으로 재생기를 찾는다.
      try { if (el && el.replaceWith) { if (el.id) iframe.id = el.id; if (el.className) iframe.className = el.className; el.replaceWith(iframe); } } catch (e) {}
      this.iframe = iframe;
      reg.players.push(this);
      reg.loads.push({ video: this.video, start: this.offset, end: this.endAt });
      const failNow = failing(this.video);
      setTimeout(() => {
        if (this.destroyed) return;
        if (this.opts.events && this.opts.events.onReady) this.opts.events.onReady({ target: this });
        if (failNow) setTimeout(() => {
          if (this.destroyed) return;
          if (this.opts.events && this.opts.events.onError) this.opts.events.onError({ data: Number(reg.failCode) || 150, target: this });
        }, 0);
      }, 0);
    }
    _set(state) {
      if (this.destroyed) return;
      this.state = state;
      if (this.opts.events && this.opts.events.onStateChange) this.opts.events.onStateChange({ data: state, target: this });
    }
    playVideo() {
      if (this.destroyed || this.state === 1) return;
      if (failing(this.video)) return;
      if (reg.hold) { this._set(2); return; }
      if (this.state === 0) this.offset = Number(this.opts.playerVars && this.opts.playerVars.start) || 0;
      this.t0 = Date.now();
      this._set(1);
    }
    pauseVideo() {
      if (this.destroyed || this.state !== 1) return;
      this.offset = this.getCurrentTime();
      this._set(2);
    }
    mute() {}
    unMute() {}
    seekTo(sec) { this.offset = Number(sec) || 0; this.t0 = Date.now(); }
    loadVideoById(arg) {
      if (this.destroyed) return;
      const a = arg || {};
      this.video = a.videoId || this.video;
      this.offset = Number(a.startSeconds) || 0;
      this.endAt = a.endSeconds !== undefined && a.endSeconds !== null ? Number(a.endSeconds) : null;
      this.iframe.dataset.video = this.video;
      reg.loads.push({ video: this.video, start: this.offset, end: this.endAt });
      if (failing(this.video)) {
        this.state = -1;
        setTimeout(() => {
          if (this.destroyed) return;
          if (this.opts.events && this.opts.events.onError) this.opts.events.onError({ data: Number(reg.failCode) || 150, target: this });
        }, 0);
        return;
      }
      if (reg.hold) { this._set(2); return; }
      this.t0 = Date.now();
      this._set(1);
    }
    getIframe() { return this.iframe; }
    getPlayerState() { return this.state; }
    getCurrentTime() { return this.state === 1 ? this.offset + (Date.now() - this.t0) / 1000 : this.offset; }
    getDuration() { return 60; }
    destroy() { this.destroyed = true; try { this.iframe.remove(); } catch (e) {} }
  }
  window.YT = { Player };
  setTimeout(() => { try { if (window.onYouTubeIframeAPIReady) window.onYouTubeIframeAPIReady(); } catch (e) {} }, 0);
}

// 재생 오류 조건 문서: window.__yt.fail = true | '*' | [영상 번호...], window.__yt.failCode 기본 150(임베드 거절).
export const FAKE_YT_SOURCE = '(' + fakeYouTubeApi.toString() + ')();';
export const FAKE_YT_EMBED_HTML = '<!doctype html><title>YouTube</title>';

// 한 브라우저 문맥에 유튜브 대역을 건다. fail·code 로 재생 오류 조건을 미리 정할 수 있고, 뒤에 page.evaluate 로 window.__yt.fail 을 바꿔도 된다.
export async function installYouTubeFake(context, { fail = null, code = 150 } = {}) {
  await context.addInitScript(({ fail, code }) => {
    const yt = (window.__yt = window.__yt || {});
    if (fail !== null) yt.fail = fail;
    yt.failCode = code;
  }, { fail, code });
  await context.route(/^https?:\/\/([a-z0-9-]+\.)*(youtube\.com|youtube-nocookie\.com)(\/|$)/i, (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === 'www.youtube.com' && url.pathname === '/iframe_api') {
      return route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: FAKE_YT_SOURCE });
    }
    return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: FAKE_YT_EMBED_HTML });
  });
  await context.route(/^https?:\/\/([a-z0-9-]+\.)*ytimg\.com(\/|$)/i, (route) => route.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  await context.route(/^https?:\/\/([a-z0-9-]+\.)*googlevideo\.com(\/|$)/i, (route) => route.abort());
  await context.route(/^https?:\/\/([a-z0-9-]+\.)*ggpht\.com(\/|$)/i, (route) => route.abort());
}

// 브라우저를 띄우고, 이 시험 파일이 만드는 모든 문맥에 유튜브 대역을 기본으로 건다.
export async function launchBrowserWithYouTubeFake(chromium) {
  const browser = await chromium.launch({ headless: true });
  const nativeNewContext = browser.newContext.bind(browser);
  browser.newContext = async (options) => {
    const context = await nativeNewContext(options);
    await installYouTubeFake(context);
    return context;
  };
  return browser;
}
