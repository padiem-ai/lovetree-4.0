// #2237 트리 시험 공용 도우미: 단계 2·3 시험 자료(나무 12개)·가짜 유튜브 재생기·화면 열기·대비 측정. tests/v41-tree-firstfit-2237.test.mjs가 쓴다.
// 나무(12개): m1 뿌리 → m2 → m3 → m4 → m7 → m8, 갈림 m2(m3·m5), m3(m4·m9), m7(m8·m11). 한마디는 m2·m4·m7·m11에만 있다.
export const S2_PARENTS = [null, 'm1', 'm2', 'm3', 'm2', 'm5', 'm4', 'm7', 'm3', 'm9', 'm7', 'm11'];
export const S2_WHY = { m2: '처음 무대를 보고 다음 무대가 궁금해서', m4: '같은 노래 다른 날', m7: '댓글을 따라 찾아봤어요', m11: '팬캠으로 다시 보고 싶어서' };
export const S2_VIDEOS = ['dQw4w9WgXcQ', '9bZkp7q19f0', 'kJQP7kiw5Fk', 'JGwWNGJdvx8'];
export function stage2Workspace(count = 12, { patch = {}, paths } = {}) {
  const moments = Array.from({ length: count }, (_, i) => {
    const id = 'm' + (i + 1), date = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), video = i % 3 !== 2;
    // 12개 넘는 나무(성능 시험)는 앞선 여섯 순간 가운데 하나에 달리는 갈림으로 늘린다.
    const parentId = i === 0 ? null : i < S2_PARENTS.length ? S2_PARENTS[i] : 'm' + (i - ((i * 7) % Math.min(i, 6)));
    return {
      id, parentId, relation: S2_WHY[id] || (i >= 12 && i % 4 === 0 ? '이어서 본 무대' : ''), title: video ? '무대 ' + (i + 1) + ' — 긴 제목이 두 줄까지 보이는지 확인하는 순간' : '메모 ' + (i + 1),
      date, emotion: ['설렘', '벅참', '그리움'][i % 3], note: '처음 들은 목소리 ' + (i + 1) + '\n둘째 줄', type: video ? 'video' : 'memo',
      url: video ? 'https://www.youtube.com/watch?v=' + S2_VIDEOS[i % 4] : '', keywords: i % 2 ? ['직캠', '콘서트'] : [], createdOrder: i + 1, links: [],
      createdAt: date + 'T00:00:00.000Z', ...(video ? { mediaMetadata: { title: '무대 영상 ' + (i + 1), channel: '공식 채널 ' + (i % 2 + 1) } } : {})
    };
  });
  return { revision: 1, subject: 'trial-subject', writeSubjectBound: true, state: { version: 1, prefs: {}, trees: [{
    id: 't6', subject: '시험 사용자', title: '단계 2 나무', coverMomentId: '', inbox: false,
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-06T00:00:00.000Z', moments: moments.map(m => ({ ...m, ...(patch[m.id] || {}) })), ...(paths ? { paths } : {})
  }] } };
}
// workspaceOptions: { patch: { m3: {...} }, paths } — 순간·길을 바꿔 시험 자료를 만든다. save: 저장(PUT)을 받아 문서에 반영한다(다시 불러올 수 있다). clock: 가짜 시계.
// 유튜브 재생기(IFrame API)는 가짜로 대신한다(installFakeYouTube) — 영상 시각은 가짜 시계를 따른다.
export async function openStage2(browser, base, { width = 1440, height = 900, theme = 'night', motion = 'reduce', count = 12, touch = false, visit = false, workspaceOptions = {}, save = false, clock = false, store = null } = {}) {
  const context = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: motion, hasTouch: touch });
  await context.addInitScript(t => { localStorage.setItem('lt41.tips.firstTree', '1'); localStorage.setItem('lt41.theme', t); }, theme);
  const workspace = store?.workspace || stage2Workspace(count, workspaceOptions);
  const saved = store || { workspace, puts: [] };
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.hostname === 'www.youtube.com' && url.pathname === '/iframe_api') return route.fulfill({ contentType: 'text/javascript', body: '(' + installFakeYouTube.toString() + ')();' });
    if (url.hostname.endsWith('.ytimg.com')) return route.fulfill({ path: 'public/og/lovetree-card.png' });
    if (url.origin !== base) return route.abort();
    if (url.pathname === '/api/workspace' && !visit && save && route.request().method() === 'PUT') {
      const body = route.request().postDataJSON();
      saved.puts.push(body);
      workspace.state = body.state || body.document || workspace.state;
      workspace.revision += 1;
      return route.fulfill({ json: { revision: workspace.revision, subject: workspace.subject, writeSubjectBound: true, savedAt: '2026-01-07T00:00:00.000Z', state: workspace.state } });
    }
    if (url.pathname === '/api/workspace' && !visit) return route.fulfill({ json: workspace });
    if (url.pathname.startsWith('/api/public/visits/')) return route.fulfill({ json: { visit: { shareId: 'panel-test', view: 'tree', entryMomentId: 'm1', prefs: {} }, tree: { ...workspace.state.trees[0], id: 'panel-test' }, shelf: [] } });
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')) return route.fulfill({ status: 401, json: { error: { code: 'unauthenticated' } } });
    return route.continue();
  });
  const page = await context.newPage();
  if (clock) await page.clock.install();
  await page.goto(base + (visit ? '/v41/#visit/panel-test/tree' : '/v41/?account=1'), { waitUntil: 'load' });
  if (!visit) {
    await page.waitForFunction(() => window.LT41?.tree?.id === 't6', null, { timeout: 20000 });
    await page.evaluate(() => document.querySelector('[data-view="track61-tree.html"]').click());
  }
  await page.waitForFunction(({ n, visit }) => { const view = document.querySelector('#view'); return view?.contentDocument?.querySelectorAll('#cards [data-kind="moment"]').length >= Math.min(n, 12) && (!visit || view.contentWindow.LTDEMO?.visitReadOnly === true); }, { n: count, visit }, { timeout: 20000 });
  await page.waitForTimeout(400);
  return { context, page, frame: await (await page.$('#view')).contentFrame(), store: saved };
}
// 가짜 유튜브 재생기: 공식 IFrame API와 같은 이름(Player·playVideo·pauseVideo·loadVideoById·getCurrentTime·getPlayerState)만 흉내 낸다.
// 영상 시각은 Date.now()를 따라 흘러 가짜 시계로 앞당길 수 있고, window.__yt.loads에 실은 영상·시작·끝이 순서대로 남는다. emitEnded()는 영상이 끝난 알림이다.
// window.__ytStall(영상 id 목록, 재생기를 받기 전에 정한다)에 든 영상은 재생이 시작되지 않고 버퍼링(상태 3)에 머문다 — 시작되지 않는 영상.
// window.__ytFail(영상 id 목록 · true | '*' | Set)에 든 영상은 재생기가 onError 로 거절한다 — 넣기가 막힌 영상. true 나 '*' 면 모든 영상, 오류 코드는 window.__ytFailCode(기본 150).
export function installFakeYouTube() {
  const reg = window.__yt = { players: [], loads: [], stall: new Set(window.__ytStall || []), last() { return this.players[this.players.length - 1]; } };
  // #3044 후속: 재생 오류 조건 — #3047 의 __ytFail(영상 id 목록)과 같은 이름·같은 뜻에 true·'*'·Set 을 더해 받는다.
  // 만들 때와 부를 때 모두 window.__ytFail 을 다시 읽으므로 page.evaluate 로 뒤에 바꿔도 그대로 먹는다.
  const failing = (id) => { const f = window.__ytFail; if (f === true || f === '*') return true; if (Array.isArray(f)) return f.indexOf(id) >= 0; if (f && typeof f.has === 'function') return f.has(id); return false; };
  class Player {
    constructor(el, opts) {
      this.opts = opts; this.video = opts.videoId; this.state = -1; this.offset = Number(opts.playerVars?.start) || 0; this.t0 = 0;
      const iframe = document.createElement('iframe');
      iframe.src = 'about:blank'; iframe.title = 'YouTube'; iframe.dataset.video = opts.videoId;
      el.replaceWith(iframe); this.iframe = iframe;
      reg.players.push(this);
      reg.loads.push({ video: opts.videoId, start: this.offset, end: opts.playerVars?.end ?? null });
      // 재생기가 준비된 뒤(실제 유튜브처럼 onReady 다음)에 거절을 알린다 — 준비를 기다리는 재생기가 다음 순간을 이어 싣는다.
      const failNow = failing(opts.videoId);
      setTimeout(() => {
        opts.events.onReady?.({ target: this });
        if (failNow) setTimeout(() => opts.events.onError?.({ data: Number(window.__ytFailCode) || 150, target: this }), 0);
      }, 0);
    }
    _set(state) { this.state = state; this.opts.events.onStateChange({ data: state, target: this }); }
    playVideo() { if (this.state === 1) return; if (failing(this.video)) return; if (reg.stall.has(this.video)) { this._set(3); return; } this.t0 = Date.now(); this._set(1); }
    pauseVideo() { if (this.state !== 1) return; this.offset = this.getCurrentTime(); this._set(2); }
    mute() {}
    unMute() {}
    seekTo(sec) { this.offset = Number(sec) || 0; this.t0 = Date.now(); }
    getDuration() { return 60; }
    getPlayerState() { return this.state; }
    getCurrentTime() { return this.state === 1 ? this.offset + (Date.now() - this.t0) / 1000 : this.offset; }
    loadVideoById(arg) {
      this.offset = arg.startSeconds || 0; this.video = arg.videoId; this.iframe.dataset.video = arg.videoId;
      reg.loads.push({ video: arg.videoId, start: this.offset, end: arg.endSeconds ?? null });
      if (failing(arg.videoId)) { this.state = -1; setTimeout(() => this.opts.events.onError?.({ data: Number(window.__ytFailCode) || 150, target: this }), 0); return; }
      if (reg.stall.has(arg.videoId)) { this._set(3); return; }
      this.t0 = Date.now(); this._set(1);
    }
    getIframe() { return this.iframe; }
    emitEnded() { this._set(0); }
    destroy() { this.iframe.remove(); }
  }
  window.YT = { Player };
  setTimeout(() => window.onYouTubeIframeAPIReady?.(), 0);
}
// 글자색과 그 뒤 첫 불투명 배경의 대비(WCAG).
export function contrastProbe(selectors) {
  const rgb = css => (css.match(/[\d.]+/g) || []).map(Number);
  const lum = ([r, g, b]) => [r, g, b].map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
  const bgOf = el => { for (let at = el; at; at = at.parentElement) { const c = rgb(getComputedStyle(at).backgroundColor); if (c.length >= 3 && (c[3] ?? 1) >= .95) return c; } return [255, 255, 255]; };
  return selectors.flatMap(sel => [...document.querySelectorAll(sel)].filter(el => el.getClientRects().length && el.textContent.trim()).map(el => {
    const a = lum(rgb(getComputedStyle(el).color)), b = lum(bgOf(el));
    return { sel, text: el.textContent.trim().slice(0, 20), ratio: Math.round((Math.max(a, b) + .05) / (Math.min(a, b) + .05) * 100) / 100, size: parseFloat(getComputedStyle(el).fontSize) };
  }));
}
