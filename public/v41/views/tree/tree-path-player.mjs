// #2237 단계 3 — 길 재생기: 유튜브 공식 재생기(IFrame API)를 그대로 쓰고 그 위에 아무것도 올리지 않는다.
// 순간마다 저장된 시작 초부터 끝 초까지(끝 초가 없으면 60초 뒤, '끝까지 보기'를 켜면 영상 끝까지) 보고 다음으로 넘어간다.
// 재생 못 하는 칸(다른 영상·재생 거부·오류)과 싣고도 START_WAIT_SECONDS 안에 시작되지 않는 영상은 건너뛰고 안내를 남긴다. 책의 이어 보기와 같은 대기열 규칙(playback-core)을 쓴다.
import { loadYouTubeIframeApi } from '/v41/segment-capture.mjs';
import { segmentReached, stepPlayable, firstPlayable } from '/v41/playback-core.mjs';
import { limitSeconds, START_WAIT_SECONDS } from './tree-path.mjs';

export const TICK_MS = 200;

/**
 * host: 재생기를 넣을 빈 칸(요소). items: playItems 결과.
 * 콜백: onItem(index, item) 새 순간으로 넘어감 · onSkip(item, reason) 건너뜀(reason: 'stalled'는 시작되지 않아서) · onState('playing'|'paused'|'buffering'|'done') · onFail(error) 재생기를 못 받음.
 */
export function createPathPlayer({ host, items, watchToEnd = false, onItem = () => {}, onSkip = () => {}, onState = () => {}, onFail = () => {}, loadApi = loadYouTubeIframeApi, tickMs = TICK_MS, startWaitMs = START_WAIT_SECONDS * 1000, origin = globalThis.location?.origin } = {}) {
  let index = -1;
  let player = null;
  let ready = false;
  let playing = false;
  let watching = !!watchToEnd;
  let token = 0;          // 순간이 바뀔 때마다 올려, 늦게 온 재생기 알림이 다음 순간을 건드리지 않게 한다
  let timer = 0;
  let startTimer = 0;
  let destroyed = false;
  let done = false;
  let creating = false;

  const item = () => items[index] || null;
  const clearTick = () => { clearInterval(timer); timer = 0; };
  const clearStart = () => { clearTimeout(startTimer); startTimer = 0; };

  // 재생기가 준비된 뒤 영상을 싣거나 재생을 시킬 때마다 건다. 그 시간 안에 재생(상태 1)이 오지 않으면 건너뛴다.
  // 재생기를 받는 시간(API·iframe 로딩)은 세지 않는다. 멈춤(사용자 선택)이나 순간이 바뀌면 지운다.
  function armStart() {
    clearStart();
    const mine = token;
    startTimer = setTimeout(() => {
      startTimer = 0;
      if (destroyed || mine !== token || playing || done) return;
      skipCurrent('stalled');
    }, startWaitMs);
  }

  function present(i) {
    index = i;
    done = false;
    playing = false;
    token += 1;
    clearStart();
    onItem(i, items[i]);
  }

  function load(i) {
    // 재생 못 하는 칸은 건너뛴다(앞 방향으로).
    let at = i;
    while (items[at] && items[at].unavailable) { onSkip(items[at]); at = stepPlayable(items, at, 1); if (at < 0) break; }
    if (at < 0 || !items[at]) { finish(); return; }
    present(at);
    const current = items[at];
    if (!player) { create(); return; }
    if (!ready) return; // 재생기가 준비되면 onReady가 지금 순간을 싣는다
    try {
      player.loadVideoById({ videoId: current.videoId, startSeconds: current.start, ...(current.end !== null ? { endSeconds: current.end } : {}) });
    } catch { skipCurrent(); return; }
    armStart();
  }

  // 재생기를 받는 동안 다른 순간으로 넘어갔어도 지금 순간으로 만든다(만드는 중에는 한 번만).
  async function create() {
    if (creating || destroyed) return;
    creating = true;
    let YT;
    try { YT = await loadApi(); } catch (error) { creating = false; if (!destroyed) onFail(error); return; }
    creating = false;
    const first = item();
    if (destroyed || player || !first || first.unavailable) return;
    const holder = globalThis.document.createElement('div');
    holder.className = 'ts-play-live';
    // 불러오기 전 깐 썸네일(.ts-play-backdrop)은 재생기 뒤에 남긴다 — 재생기 그림이 뜨기 전까지 빈 상자가 되지 않는다.
    host.append(holder);
    player = new YT.Player(holder, {
      videoId: first.videoId,
      playerVars: { autoplay: 1, start: first.start, ...(first.end !== null ? { end: first.end } : {}), rel: 0, playsinline: 1, origin },
      events: {
        onReady: () => {
          if (destroyed) return;
          ready = true;
          host.querySelector('.ts-play-loading')?.remove();
          try { player.getIframe?.()?.setAttribute?.('referrerpolicy', 'strict-origin-when-cross-origin'); } catch {}
          try { player.getIframe?.()?.setAttribute?.('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share'); } catch {}
          const current = item();
          // 재생기를 기다리는 동안 다른 순간으로 넘어갔다면 지금 순간을 싣는다.
          if (current && current !== first && !current.unavailable) {
            try { player.loadVideoById({ videoId: current.videoId, startSeconds: current.start, ...(current.end !== null ? { endSeconds: current.end } : {}) }); } catch { skipCurrent(); return; }
          } else { try { player.playVideo(); } catch {} }
          armStart();
        },
        onStateChange: (event) => {
          if (destroyed) return;
          const state = event?.data;
          if (state === 0) { advance(1); return; }
          if (state === 1) { playing = true; clearStart(); onState('playing'); }
          else if (state === 2) { playing = false; clearStart(); onState('paused'); }
          else if (state === 3) onState('buffering');
        },
        onError: () => { if (!destroyed) skipCurrent(); }
      }
    });
    clearTick();
    timer = setInterval(tick, tickMs);
  }

  function skipCurrent(reason = 'error') {
    const current = item();
    if (current) { current.unavailable = true; onSkip(current, reason); }
    advance(1);
  }

  function tick() {
    if (destroyed || !player || !ready || !playing) return;
    const current = item();
    if (!current) return;
    const limit = limitSeconds(current, watching);
    if (limit === null) return;
    let now = NaN;
    try { now = Number(player.getCurrentTime()); } catch { return; }
    if (segmentReached(now, limit)) advance(1);
  }

  function finish() {
    done = true;
    playing = false;
    token += 1;
    clearStart();
    try { player?.pauseVideo?.(); } catch {}
    onState('done');
  }

  // 지나쳐 가는 재생 못 하는 칸마다 알린다(안내는 가장 가까운 칸 하나가 남는다).
  function announceSkips(from, to, delta) {
    for (let i = from + delta; delta > 0 ? i < to : i > to; i += delta) if (items[i]?.unavailable) onSkip(items[i]);
  }
  function advance(delta) {
    const next = stepPlayable(items, index, delta);
    announceSkips(index, next < 0 ? (delta > 0 ? items.length : -1) : next, delta);
    if (next < 0) { if (delta > 0) finish(); else if (items[index]) load(index); return; }
    load(next);
  }

  return {
    start(from = 0) {
      const first = firstPlayable(items.slice(from));
      if (first < 0) { finish(); return false; }
      announceSkips(from - 1, from + first, 1);
      load(from + first);
      return true;
    },
    next() { advance(1); },
    prev() { advance(-1); },
    jump(i) { if (items[i] && !items[i].unavailable) load(i); },
    restart() { const first = firstPlayable(items); if (first < 0) { finish(); return; } load(first); },
    toggle() {
      if (!player || !ready) return;
      if (done) { this.restart(); return; }
      try { if (playing) player.pauseVideo(); else player.playVideo(); } catch {}
    },
    // 재생기를 받지 못한 뒤 다시 시도한다.
    retry() { if (!player && !destroyed) create(); },
    setWatchToEnd(value) { watching = !!value; },
    get watchToEnd() { return watching; },
    get index() { return index; },
    get playing() { return playing; },
    get done() { return done; },
    destroy() {
      destroyed = true;
      token += 1;
      clearTick();
      clearStart();
      try { player?.destroy?.(); } catch {}
      player = null;
      try { host.replaceChildren(); } catch {}
    }
  };
}
