// 순간 화면의 재생기 두 벌: 보이는 것(#rlSlot)과 뒤에서 기다리는 것(#rlNext). 확정 디자인 11판 player.js 의 next · warm · aim 을 공용 재생기(/v5/player.js) 둘로 옮겼다(#3213).
//   지금 영상이 나오기 시작하면 다음 영상을 뒤 칸에 소리 없이 틀어 그 초에서 멈춰 둔다. 넘길 때 먼저 움직이게 한 뒤 두 칸의 이름만 바꾼다 — 사이에 검은 화면이나 그림이 끼지 않는다.
//   뒤 칸은 보이는 칸과 같은 크기로 그 뒤에 있다(200×200 보다 작지 않고, 보이는 재생기 위에는 아무것도 없다). 눌리지도 읽히지도 않는다.
//   소리를 켠 채 저절로 트는 것이 막히는 기기와 데이터를 아끼는 기기에서는 준비하지 않고 예전처럼 바로 튼다.
export function films(slot, { quiet, focusBack, state, tick, end, fail, slow, heard }) {
  const strict = /iP(hone|ad|od)/.test(navigator.userAgent) || /Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1;
  const can = () => !strict && !navigator.connection?.saveData, clock = () => performance.now();
  const tube = (m) => !!m?.id && playerKindOf(m) === 'youtube', same = (a, b) => !!a && !!b && a.id === b.id && a.momentKey === b.momentKey && Math.abs(a.start - b.start) < .3;
  let front = null, back = null, coming = null, since = 0;
  function seat(node) {
    const s = { node, m: null, set: false, going: 0 };
    s.p = makePlayer(node, {
      quiet: () => s !== front || quiet(), focusBack,
      heard(v) { if (s === front) heard?.(v); },      // 앞 칸의 것만 밖으로 넘긴다
      state() {
        if (s === front) return state();
        // 뒤 칸: 움직이는 것을 보면 바로 그 자리에서 멈춰 둔다
        if (s.m && !s.set && !s.going && s.p.playing()) { s.set = true; s.p.pause(); }
      },
      tick(t, d) {
        if (s !== front) return;
        if (coming && clock() - since > 380) prepare();
        if (back?.set && !back.going && coming && s.p.clip?.end > 0 && s.p.clip.end - t < .45) warm();      // 끝나기 조금 앞서 움직여 두면 끝과 시작 사이가 비지 않는다
        if (back?.going && clock() - back.going > 2600) rest();
        tick(t, d);
      },
      slow() { if (s === front) slow?.(); },
      end() { if (s === front) end(); },
      fail(code) { if (s === front) { fail(code); return; } const c = coming; s.m = null; s.set = false; s.going = 0; coming = null; c?.miss?.(code); }
    });
    return s;
  }
  function keepLast() { makePlayer.last = front.p; }      // 소리 막대는 보이는 재생기의 것이다
  const fits = (m) => !!back?.set && same(back.m, m);
  function prepare() {
    if (!coming || back && same(back.m, coming.m)) return;
    if (!back) { const n = LT.el('div'); n.id = 'rlNext'; hide(n); front.node.after(n); back = seat(n); }
    back.m = coming.m; back.set = false; back.going = 0; back.p.play(coming.m); keepLast();
  }
  function warm() { if (back?.set && !back.going) { back.going = clock(); back.p.resume(); } }
  function rest() { if (!back?.going) return; back.going = 0; back.set = false; back.p.seek(back.m.start); }      // 넘기지 않았으면 제 초로 돌려 다시 기다린다
  const hide = (n) => { n.inert = true; n.setAttribute('aria-hidden', 'true'); }, bare = (n) => { n.inert = false; n.removeAttribute('aria-hidden'); };
  function swap(m) {
    const was = front, now = back; front = now; back = was; coming = null;
    was.node.id = 'rlNext'; now.node.id = 'rlSlot'; hide(was.node); bare(now.node); was.m = null; was.set = false; was.going = 0; now.m = m; now.set = false; now.going = 0;
    keepLast(); now.p.volume(); now.p.sound(!quiet()); if (!now.p.playing()) now.p.resume();
    if (tube(was.p.clip)) { was.p.sound(false); was.p.pause(); } else was.p.drop();
    state();
  }
  front = seat(slot);
  return {
    play(m) { since = clock(); if (fits(m)) { swap(m); return; } coming = null; front.p.play(m); },
    drop() { coming = null; front.p.drop(); if (back) { back.m = null; back.set = false; back.going = 0; back.p.drop(); } },
    // 다음에 나올 것을 알려 둔다. miss: 미리 불러 보니 못 트는 영상일 때
    next(m, miss) { coming = tube(m) && can() ? { m, miss } : null; },
    warm, ahead: prepare, get set() { return !!coming && fits(coming.m); },
    // 뒤 칸이 어디까지 왔나: live 이미 움직인다 · set 그 초에서 기다린다 · load 불러오는 중 · '' 준비하지 않는다
    get aim() { if (!coming) return ''; if (!fits(coming.m)) return 'load'; return back.going && back.p.playing() && back.p.time > back.m.start + .05 ? 'live' : 'set'; },
    pause() { rest(); front.p.pause(); }, resume() { front.p.resume(); }, press: () => front.p.press(), seek(t) { front.p.seek(t); }, sound(v) { front.p.sound(v); }, volume() { front.p.volume(); }, playing: () => front.p.playing(), length: () => front.p.length(),
    get waiting() { return front.p.waiting; }, get time() { return front.p.time; }, get state() { return front.p.state; }, get clip() { return front.p.clip; }, get on() { return front.p.on; }, get ready() { return front.p.ready; }, get iframe() { return front.p.iframe; }
  };
}
