import { VW } from './words.js';
import { songSecond, videoStart } from './song.js';

const DAY = 86_400_000;
const MINUTE = 60_000;
const CLOCK_FILE = '/v51/vip/index.html';
const CLOCK_LATE = 1500, CLOCK_OVER = 2000;

// 기기 시계가 서버 시계와 다르면 그 차이(ms)를 더해 읽는다. 초대 창을 열거나 초대로 들어왔을 때 한 번만 잰다.
let clockShift = 0, clockAsked = null, clockSettled = false;
const now = () => Date.now() + clockShift;

export function syncClock() {
  if (clockAsked) return clockAsked;
  clockAsked = (async () => {
    const sent = now();
    const fallback = new Promise((resolve) => setTimeout(() => resolve(0), CLOCK_LATE));
    const ask = (async () => {
      try {
        const response = await fetch(CLOCK_FILE, { method: 'HEAD', cache: 'no-store' });
        const received = now();
        if (!response.ok) return 0;
        const header = response.headers.get('Date');
        if (!header) return 0;
        const server = Date.parse(header);
        if (!Number.isFinite(server)) return 0;
        const gap = server - (sent + received) / 2;
        return Math.abs(gap) > CLOCK_OVER ? gap : 0;
      } catch {
        return 0;
      }
    })();
    const value = await Promise.race([ask, fallback]);
    if (value) clockShift = value;
    clockSettled = true;
    return clockShift;
  })();
  return clockAsked;
}

// 원래 공유 주소와 마찬가지로 t는 영상의 초다. 같이 보는 동안에는 노래의 초로 센다.
export function readInvite(query, offset, duration) {
  const time = query.get('at') || '';
  const second = query.get('t') || '';
  if (!/^\d{1,15}$/.test(time) || !/^\d+(?:\.\d+)?$/.test(second)) return null;
  const at = Number(time), video = Number(second), current = now();
  if (Math.abs(at - current) > DAY || !Number.isFinite(video) || video > DAY / 1000 || (duration > 0 && video >= duration)) return null;
  return { at, song: songSecond(video, offset), video };
}

function clock(ms) {
  const date = new Date(ms), hour = date.getHours(), minute = date.getMinutes();
  const day = new Date(ms).setHours(0, 0, 0, 0) > new Date(now()).setHours(0, 0, 0, 0) ? VW('withTomorrow') : '';
  return VW('withClock', { day, half: VW(hour < 12 ? 'withMorning' : 'withAfternoon'), hour: hour % 12 || 12, minute: minute ? VW('withClockMinute', { minute }) : '' });
}

function directAt(hour, minute, base = now()) {
  const date = new Date(base);
  date.setHours(hour, minute, 0, 0);
  if (+date <= base) date.setDate(date.getDate() + 1);
  return +date;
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
  const target = () => session.song + (now() - session.at) / 1000;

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
    session = { at, song, incoming, stage: current.stage, phase: at > now() ? 'waiting' : incoming ? 'start' : 'watch', first: Boolean(incoming) };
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
    if (at > now()) { const wait = at - now(); alarm = setTimeout(wake, wait); }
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
    const currentAt = now();
    if (session.phase === 'waiting' && currentAt < session.at) {
      if (sample.ready && (sample.state === 1 || sample.state === 3)) pause();
      line('waiting', VW('withWaiting', { clock: clock(session.at), left: left((session.at - currentAt) / 1000) }));
      return;
    }
    const duration = sample.duration || current.duration;
    const length = duration > 0 ? duration - current.offset : 0;
    const pendingClock = session.incoming && !clockSettled;
    if (session.incoming?.video >= sample.duration && sample.duration > 0 && current.v === session.incoming.v) {
      stop();
      play(0);
      return;
    }
    if (!pendingClock && ((length > 0 && target() >= length) || (sample.ready && sample.state === 0 && session.phase === 'watch'))) { end(); return; }
    if ((session.phase === 'waiting' || session.phase === 'start') && sample.ready && !document.hidden && !dialog?.open) {
      session.phase = 'starting';
      session.attempted = currentAt;
      play(pendingClock ? Math.max(0, session.song) : Math.max(0, target()));
      // 일부 재생기는 호출하는 중에 바로 재생 상태를 알린다.
      return tick();
    }
    if (session.phase === 'starting' || session.phase === 'blocked') {
      if (sample.state === 1 && sample.ready) session.phase = 'watch';
      else if (session.phase === 'blocked' || (sample.ready && [-1, 2, 5].includes(sample.state) && currentAt - session.attempted >= 2000)) {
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
    if (!pendingClock && session.first && sample.state === 1 && !document.hidden) {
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

  async function send(at, song, kind = 'rel', hm = null) {
    const from = opened, current = seat();
    if (!from || from.sending || !current || current.mine || current.v !== from.v || current.stage !== from.stage) return;
    from.sending = true;
    const was = clockShift;
    // 시계를 아직 재고 있으면 결과를 기다린 뒤 보낸다. 내 화면과 보낸 주소의 at을 같은 기준으로 맞춘다.
    if (clockAsked && !clockSettled) await clockAsked;
    if (!dialog.open || opened !== from) { from.sending = false; return; }
    if (at == null) at = now();
    else if (kind === 'direct' && hm) at = directAt(hm[0], hm[1]);
    else if (kind === 'rel' && clockShift !== was) at += clockShift - was;
    song = Math.max(song, -current.offset);
    const url = new URL(location.pathname, location.origin);
    url.search = new URLSearchParams({ v: current.v, t: String(Math.round(videoStart(song, current.offset) * 10) / 10), at: String(at) });
    const stage = inviteStage(current);
    if (stage) url.searchParams.set('stage', stage);
    const character = window.vipchat?.inviteChar;
    if (character) url.searchParams.set('with', character);
    if (window.vipchat) window.vipchat.lastInvite = url.href;

    const native = typeof navigator.share === 'function' && matchMedia('(pointer: coarse)').matches;
    const result = await share({ title: VW('withShareTitle'), text: at <= now() ? VW('withShareNow') : VW('withShareLater', { clock: clock(at) }), url: url.href });
    if (!dialog.open || opened !== from) return;
    from.sending = false;
    if (native && result === 'no') return;
    const copied = result === 'copied' || (result === 'no' && legacyCopy(url.href, dialog));
    release(at <= now());
    start(at, song);
    if (result !== 'shared') tip(VW(copied ? 'withCopied' : 'withCopyFailed'), 4200);
  }

  function open() {
    const current = seat();
    if (!current || current.mine || dialog?.open) return;
    openTools('');
    const clockBefore = clockShift;
    syncClock().then(() => {
      const delta = clockShift - clockBefore;
      if (!delta || !dialog?.open || opened !== current || !pickedAt) return;
      // [10분 뒤] 같은 상대 시각은 지금에서 세므로 차이를 더하고, 직접 고른 시각은 그대로 둔다.
      if (pickedKind === 'direct' && pickedHM) pickedAt = directAt(pickedHM[0], pickedHM[1]);
      else pickedAt += delta;
      scheduled.disabled = !pickedAt || pickedAt - now() > DAY;
      scheduled.textContent = pickedAt ? VW('withCallAt', { clock: clock(pickedAt) }) : VW('withCallTime');
    });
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
    const x = el('button', 'wX9', '✕'), immediately = el('button', 'wBig9', VW('withNow'));
    const heading = el('h2', '', VW('withTitle'));
    heading.id = 'withTitle9';
    x.setAttribute('aria-label', VW('ticket16'));
    x.onclick = () => dialog.close();
    immediately.onclick = () => { void send(null, media().song || 0); };
    const row = el('div', 'wRow9'), pick = el('input'), scheduled = el('button', 'wBig9 two', VW('withCallTime'));
    let pickedAt = 0, pickedKind = '', pickedHM = null;
    scheduled.disabled = true;
    function choose(ms, source, kind = 'rel', hm = null) {
      pickedAt = ms;
      pickedKind = kind;
      pickedHM = hm;
      row.querySelectorAll('button').forEach((button) => button.setAttribute('aria-pressed', String(button === source)));
      scheduled.disabled = !pickedAt || pickedAt - now() > DAY;
      scheduled.textContent = pickedAt ? VW('withCallAt', { clock: clock(pickedAt) }) : VW('withCallTime');
    }
    for (const [minutes, label] of [[10, VW('withTen')], [30, VW('withThirty')], [60, VW('withHour')]]) {
      const button = el('button', 'wC9', label);
      button.setAttribute('aria-pressed', 'false');
      button.onclick = () => {
        pick.value = '';
        choose(Math.ceil((now() + minutes * MINUTE) / MINUTE) * MINUTE, button);
      };
      row.append(button);
    }
    pick.type = 'time';
    pick.setAttribute('aria-label', VW('withChooseTime'));
    pick.oninput = () => {
      if (!pick.value) { choose(0, null); return; }
      const [hour, minute] = pick.value.split(':').map(Number);
      choose(directAt(hour, minute), null, 'direct', [hour, minute]);
    };
    row.append(pick);
    scheduled.onclick = () => { if (pickedAt > now()) void send(pickedAt, 0, pickedKind, pickedHM); };
    dialog.append(x, heading, el('p', '', VW('withLead')), immediately, el('b', '', VW('withSchedule')), row, scheduled);
    opened = current;
    unveil = veil();
    window.addEventListener('pagehide', stop);
    dialog.showModal();
  }

  function shiftClock(delta) {
    if (!delta || !session) return;
    clearTimeout(alarm);
    if (session.incoming) {
      // 초대로 들어온 화면은 서버 시계로 다시 센 자리로 한 번 맞춘다.
      const left = session.at - now();
      if (left > 0) {
        session.phase = 'waiting';
        alarm = setTimeout(() => { if (!document.hidden) tick(); }, left);
      } else if (session.phase === 'ended' || session.phase === 'waiting') {
        session.phase = 'start';
        session.first = false;
      } else {
        session.first = true;
      }
    } else {
      // 내가 보낸 주소의 at은 바꾸지 않는다. 내 화면의 기준 시각과 보낸 주소의 시각을 같게 둔다.
      const left = session.at - now();
      if (left > 0) alarm = setTimeout(() => { if (!document.hidden) tick(); }, left);
    }
    tick();
  }

  return {
    open, stop, tick, relayout,
    join(invite, v) {
      const before = clockShift;
      start(invite.at, invite.song, { v, video: invite.video });
      syncClock().then(() => {
        const delta = clockShift - before;
        if (delta && session?.incoming && session.incoming.v === v) shiftClock(delta);
      });
    },
    blocked() {
      if (session?.phase !== 'starting') return false;
      session.phase = 'blocked';
      tick();
      return true;
    },
    get incoming() { return session?.incoming; },
    get at() { return session?.at; },
    get active() { return Boolean(session); },
    get waiting() { return session?.phase === 'waiting'; },
  };
}
