import { VW } from './words.js';
import { songSecond, videoStart } from './song.js';

const DAY = 86_400_000;
const MINUTE = 60_000;

// 원래 공유 주소와 마찬가지로 t는 영상의 초다. 같이 보는 동안에는 노래의 초로 센다.
export function readInvite(query, offset, duration) {
  const time = query.get('at') || '';
  const second = query.get('t') || '';
  if (!/^\d{1,15}$/.test(time) || !/^\d+(?:\.\d+)?$/.test(second)) return null;
  const at = Number(time), video = Number(second), now = Date.now();
  if (Math.abs(at - now) > DAY || !Number.isFinite(video) || video > DAY / 1000 || (duration > 0 && video >= duration)) return null;
  return { at, song: songSecond(video, offset), video };
}

function clock(ms) {
  const date = new Date(ms), hour = date.getHours(), minute = date.getMinutes();
  const day = new Date(ms).setHours(0, 0, 0, 0) > new Date(Date.now()).setHours(0, 0, 0, 0) ? VW('withTomorrow') : '';
  return VW('withClock', { day, half: VW(hour < 12 ? 'withMorning' : 'withAfternoon'), hour: hour % 12 || 12, minute: minute ? VW('withClockMinute', { minute }) : '' });
}

function left(seconds) {
  const s = Math.max(0, Math.ceil(seconds)), minute = Math.floor(s % 3600 / 60), second = s % 60;
  if (s >= 3600) return VW('withHours', { hour: Math.floor(s / 3600), minute });
  return s >= 60 ? VW('withMinutes', { minute, second }) : VW('app11', { t: second });
}

function overlaps(a, b) {
  return a.width > 0 && a.height > 0 && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

function el(tag, cls, text = '') {
  const element = document.createElement(tag);
  if (cls) element.className = cls;
  if (tag === 'button') element.type = 'button';
  element.textContent = text;
  return element;
}

function legacyCopy(url, dialog) {
  const input = el('textarea', 'wRead9');
  input.value = url;
  input.readOnly = true;
  dialog.append(input);
  try {
    input.focus({ preventScroll: true });
    input.select();
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    input.remove();
  }
}

export function createWatchTogether({ seat, media, play, pause, seek, tip, openTools, veil, share, inviteStage }) {
  const dock = document.getElementById('dock'), screen = document.getElementById('screen');
  const bar = el('div'), say = el('span'), live = el('span', 'wRead9');
  const go = el('button', 'wGo9'), out = el('button', 'wOut9', '✕');
  bar.id = 'with9';
  bar.hidden = true;
  live.setAttribute('role', 'status');
  say.setAttribute('aria-hidden', 'true');
  out.setAttribute('aria-label', VW('withStop'));
  bar.append(say, go, out, live);
  dock.prepend(bar);

  let session, timer, alarm, listeners, observer, dialog, unveil, opened, layoutFrame;
  let announcement = '';
  const target = () => session.song + (Date.now() - session.at) / 1000;

  function place() {
    if (!session || bar.hidden) return;
    const f = screen.getBoundingClientRect(), wide = dock.clientWidth > 330, low = innerHeight < 520;
    let x = low ? 132 : 24, y = low ? 84 : 92, width = Math.min(380, f.left - x - 12);
    if (width < 140 && innerHeight - f.bottom > 74) {
      x = Math.max(0, f.left);
      y = f.bottom + 12;
      width = Math.min(380, f.width, innerWidth - x);
    }
    const cls = wide ? '' : width < 140 ? 'sm' : width < 260 ? 'gut nar' : 'gut';
    // 이전에 옮긴 위치가 여전히 필요하면 그대로 둔다. 옮길 때마다 초점이 사라지지 않는다.
    if (bar.classList.contains('gut') && bar.dataset.layout === cls && overlaps(dock.getBoundingClientRect(), f) && !overlaps(bar.getBoundingClientRect(), f)) return;
    bar.dataset.layout = cls;
    put(cls);
    const r = bar.getBoundingClientRect();
    if (overlaps(r, f)) {
      // 판을 움직여도 알림 줄이 재생기를 가리지 않도록, 실제로 남은 자리만 쓴다.
      const right = Math.max(8, f.right + 12);
      const rightWidth = Math.min(380, innerWidth - right - 8);
      if (rightWidth >= 140) {
        x = right;
        y = low ? 84 : 92;
        width = rightWidth;
        put(width < 260 ? 'gut nar' : 'gut');
      } else if (innerHeight - f.bottom > r.height + 12) {
        x = Math.max(8, f.left);
        y = f.bottom + 12;
        width = Math.min(380, innerWidth - x - 8);
        put(width < 260 ? 'gut nar' : 'gut');
      } else if (f.left >= 152) {
        x = 8;
        y = low ? 84 : 92;
        width = Math.min(380, f.left - 20);
        put(width < 260 ? 'gut nar' : 'gut');
      }
    }

    function put(cls) {
      if (bar.className !== cls) {
        bar.className = cls;
        if (cls.startsWith('gut')) document.body.append(bar);
        else {
          dock.prepend(bar);
          if (cls) dock.scrollTop = 0;
        }
      }
      if (cls.startsWith('gut')) {
        bar.style.setProperty('--with-x', `${x}px`);
        bar.style.setProperty('--with-y', `${y}px`);
        bar.style.setProperty('--with-width', `${width}px`);
      }
    }
  }

  function line(kind, text, button = '') {
    if (say.textContent !== text) say.textContent = text;
    if (announcement !== kind) {
      announcement = kind;
      live.textContent = text;
    }
    go.hidden = !button;
    if (go.textContent !== button) go.textContent = button;
    place();
  }

  function stop() {
    opened = null;
    if (dialog?.open) dialog.close();
    release(false);
    session = null;
    clearInterval(timer);
    clearTimeout(alarm);
    listeners?.abort();
    observer?.disconnect();
    cancelAnimationFrame(layoutFrame);
    bar.hidden = true;
    announcement = live.textContent = '';
    window.removeEventListener('pagehide', stop);
  }

  function end() {
    session.phase = 'ended';
    line('ended', VW('withEnded'), VW('withAgain'));
  }

  function start(at, song, incoming = null) {
    stop();
    const current = seat();
    if (!current) return;
    session = { at, song, incoming, stage: current.stage, phase: at > Date.now() ? 'waiting' : incoming ? 'start' : 'watch', first: Boolean(incoming) };
    bar.hidden = false;
    listeners = new AbortController();
    const options = { signal: listeners.signal };
    const wake = () => { if (!document.hidden) tick(); };
    document.addEventListener('visibilitychange', wake, options);
    window.addEventListener('focus', wake, options);
    window.addEventListener('pageshow', wake, options);
    window.addEventListener('resize', relayout, options);
    window.addEventListener('pagehide', stop);
    observer = new ResizeObserver(relayout);
    observer.observe(dock);
    observer.observe(screen);
    timer = setInterval(tick, 1000);
    if (at > Date.now()) alarm = setTimeout(wake, at - Date.now());
    tick();
  }

  function relayout() {
    if (!session) return;
    cancelAnimationFrame(layoutFrame);
    layoutFrame = requestAnimationFrame(place);
  }

  function tick() {
    if (!session) return;
    const current = seat();
    if (!current || current.stage !== session.stage) { stop(); return; }
    if (session.phase === 'ended') { end(); return; }
    const sample = media();
    const now = Date.now();
    if (session.phase === 'waiting' && now < session.at) {
      if (sample.ready && (sample.state === 1 || sample.state === 3)) pause();
      line('waiting', VW('withWaiting', { clock: clock(session.at), left: left((session.at - now) / 1000) }));
      return;
    }
    const duration = sample.duration || current.duration;
    const length = duration > 0 ? duration - current.offset : 0;
    if (session.incoming?.video >= sample.duration && sample.duration > 0 && current.v === session.incoming.v) {
      stop();
      play(0);
      return;
    }
    if ((length > 0 && target() >= length) || (sample.ready && sample.state === 0 && session.phase === 'watch')) { end(); return; }
    if ((session.phase === 'waiting' || session.phase === 'start') && sample.ready && !document.hidden && !dialog?.open) {
      session.phase = 'starting';
      session.attempted = now;
      play(Math.max(0, target()));
      // 일부 재생기는 호출하는 중에 바로 재생 상태를 알린다.
      return tick();
    }
    if (session.phase === 'starting' || session.phase === 'blocked') {
      if (sample.state === 1 && sample.ready) session.phase = 'watch';
      else if (session.phase === 'blocked' || (sample.ready && [-1, 2, 5].includes(sample.state) && now - session.attempted >= 2000)) {
        session.phase = 'blocked';
        line('blocked', VW('withComing'), VW('withPlay'));
        return;
      }
    }
    if (!sample.ready || ![1, 2].includes(sample.state) || session.phase !== 'watch') {
      line('coming', VW('withComing'));
      return;
    }
    const gap = target() - sample.song;
    if (session.first && sample.state === 1 && !document.hidden) {
      session.first = false;
      if (Math.abs(gap) > 1.5) { seek(Math.max(0, target())); return; }
    }
    const seconds = Math.round(gap);
    if (Math.abs(seconds) < 2) line('same', VW('withSame'));
    else line(seconds > 0 ? 'behind' : 'ahead', VW(seconds > 0 ? 'withBehind' : 'withAhead', { left: left(Math.abs(seconds)) }), VW('withMatch'));
  }

  go.onclick = () => {
    if (!session) return;
    if (session.phase === 'ended') { stop(); seek(0); return; }
    if (session.phase === 'blocked') {
      session.first = false;
      session.phase = 'start';
      tick();
      return;
    }
    session.first = false;
    seek(Math.max(0, target()));
    tick();
  };
  out.onclick = stop;

  function release(resume = true) {
    if (!unveil) return;
    const finish = unveil;
    unveil = null;
    finish(resume);
  }

  async function send(at, song) {
    const from = opened, current = seat();
    if (!from || from.sending || !current || current.mine || current.v !== from.v || current.stage !== from.stage) return;
    from.sending = true;
    song = Math.max(song, -current.offset);
    const url = new URL(location.pathname, location.origin);
    url.search = new URLSearchParams({ v: current.v, t: String(Math.round(videoStart(song, current.offset) * 10) / 10), at: String(at) });
    const stage = inviteStage(current);
    if (stage) url.searchParams.set('stage', stage);
    const character = window.vipchat?.inviteChar;
    if (character) url.searchParams.set('with', character);
    if (window.vipchat) window.vipchat.lastInvite = url.href;

    const native = typeof navigator.share === 'function' && matchMedia('(pointer: coarse)').matches;
    const result = await share({ title: VW('withShareTitle'), text: at <= Date.now() ? VW('withShareNow') : VW('withShareLater', { clock: clock(at) }), url: url.href });
    if (!dialog.open || opened !== from) return;
    from.sending = false;
    if (native && result === 'no') return;
    const copied = result === 'copied' || (result === 'no' && legacyCopy(url.href, dialog));
    release(at <= Date.now());
    start(at, song);
    if (result !== 'shared') tip(VW(copied ? 'withCopied' : 'withCopyFailed'), 4200);
  }

  function open() {
    const current = seat();
    if (!current || current.mine || dialog?.open) return;
    openTools('');
    if (!dialog) {
      dialog = el('dialog', 'wDlg9');
      dialog.setAttribute('aria-labelledby', 'withTitle9');
      dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
      dialog.addEventListener('keydown', (event) => event.stopPropagation());
      dialog.addEventListener('close', () => {
        if (dialog.open) return;
        opened = null;
        release();
        if (!session) window.removeEventListener('pagehide', stop);
        if (seat() && document.activeElement === document.body) document.getElementById('more').focus({ preventScroll: true });
      });
      document.body.append(dialog);
    }
    dialog.textContent = '';
    const x = el('button', 'wX9', '✕'), now = el('button', 'wBig9', VW('withNow'));
    const heading = el('h2', '', VW('withTitle'));
    heading.id = 'withTitle9';
    x.setAttribute('aria-label', VW('ticket16'));
    x.onclick = () => dialog.close();
    now.onclick = () => { void send(Date.now(), media().song || 0); };
    const row = el('div', 'wRow9'), pick = el('input'), ok = el('button', 'wBig9 two', VW('withCallTime'));
    let at = 0;
    ok.disabled = true;
    function choose(ms, source) {
      at = ms;
      row.querySelectorAll('button').forEach((button) => button.setAttribute('aria-pressed', String(button === source)));
      ok.disabled = !at || at - Date.now() > DAY;
      ok.textContent = at ? VW('withCallAt', { clock: clock(at) }) : VW('withCallTime');
    }
    for (const [minutes, label] of [[10, VW('withTen')], [30, VW('withThirty')], [60, VW('withHour')]]) {
      const button = el('button', 'wC9', label);
      button.setAttribute('aria-pressed', 'false');
      button.onclick = () => {
        pick.value = '';
        choose(Math.ceil((Date.now() + minutes * MINUTE) / MINUTE) * MINUTE, button);
      };
      row.append(button);
    }
    pick.type = 'time';
    pick.setAttribute('aria-label', VW('withChooseTime'));
    pick.oninput = () => {
      if (!pick.value) { choose(0, null); return; }
      const [hour, minute] = pick.value.split(':').map(Number), date = new Date(Date.now());
      date.setHours(hour, minute, 0, 0);
      if (+date <= Date.now()) date.setDate(date.getDate() + 1);
      choose(+date, null);
    };
    row.append(pick);
    ok.onclick = () => { if (at > Date.now()) void send(at, 0); };
    dialog.append(x, heading, el('p', '', VW('withLead')), now, el('b', '', VW('withSchedule')), row, ok);
    opened = current;
    unveil = veil();
    window.addEventListener('pagehide', stop);
    dialog.showModal();
  }

  return {
    open, stop, tick, relayout,
    join(invite, v) { start(invite.at, invite.song, { v, video: invite.video }); },
    blocked() {
      if (session?.phase !== 'starting') return false;
      session.phase = 'blocked';
      tick();
      return true;
    },
    get incoming() { return session?.incoming; },
    get active() { return Boolean(session); },
    get waiting() { return session?.phase === 'waiting'; },
  };
}
