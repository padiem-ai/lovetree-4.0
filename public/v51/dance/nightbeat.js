// 나이트클럽의 음악. 음원 파일이 아니라 브라우저가 그 자리에서 만드는 우리 박자다: 노래를 빌려 오지 않아 권리 걱정이 없다.
//   방의 조명과 같은 시계(ROOM.beat, 1분에 120박)를 따라가서 북이 울릴 때 불이 터진다. 64박마다 네 박을 비웠다가 한꺼번에 떨어진다
(function(){
  'use strict';
  var C = null, out = null, duck = null, noise = null, timer = 0, next = 0, beat = null, vol = .5;
  var ROOT = [45, 45, 41, 43], CH = [[57, 60, 64, 67], [57, 60, 64, 69], [53, 57, 60, 64], [55, 59, 62, 67]], hz = function(n){ return 440 * Math.pow(2, (n - 69) / 12); };
  function env(g, t, a, d, v){ g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); }
  function osc(type, f, t, len, v, to, cut){ var o = C.createOscillator(), g = C.createGain(), q = C.createBiquadFilter(); o.type = type; o.frequency.setValueAtTime(f, t); q.type = 'lowpass'; q.frequency.setValueAtTime(cut || 9000, t); env(g, t, .006, len, v); o.connect(q); q.connect(g); g.connect(to); o.start(t); o.stop(t + len + .1); return [o, q]; }
  function hiss(t, len, v, f, to, type){ var s = C.createBufferSource(), g = C.createGain(), q = C.createBiquadFilter(); s.buffer = noise; q.type = type || 'highpass'; q.frequency.value = f; env(g, t, .003, len, v); s.connect(q); q.connect(g); g.connect(to); s.start(t, Math.random() * .4); s.stop(t + len + .05); return q; }
  function kick(t){ var a = osc('sine', 150, t, .34, .95, out); a[0].frequency.exponentialRampToValueAtTime(44, t + .11); hiss(t, .012, .25, 3000, out); duck.gain.cancelScheduledValues(t); duck.gain.setValueAtTime(.18, t); duck.gain.linearRampToValueAtTime(1, t + .3); }
  // 한 박을 짠다. n = 방의 몇째 박
  function play(n, t){ var p = ((n % 64) + 64) % 64, bar = Math.floor(p / 4), c = Math.floor(bar / 2) % 4, h = .25, low = p >= 60, up = p >= 48, i;
    if (!low) kick(t); else for (i = 0; i < 4; i++) hiss(t + i * h / 2, .07, .10 + (p - 60) * .05 + i * .012, 1400, out, 'bandpass');
    if (!low && p % 2) hiss(t, .16, .30, 1700, out, 'bandpass'); if (!low) { hiss(t + h, .055, .15, 8000, out); hiss(t + h / 2, .03, .05, 9500, out); hiss(t + h * 1.5, .03, .05, 9500, out); }
    if (!low) [.5, 1, 1.5].forEach(function(k, j){ var f = hz(ROOT[c] - 12 + (j === 2 && p % 4 === 3 ? 12 : 0)); osc('sawtooth', f, t + k * h, .17, .30, duck, 420 + (up ? 500 : 0)); osc('sine', f, t + k * h, .2, .34, duck); });
    if (p >= 16 && !low) [[0, 3, 6], [1, 4, 7]][p % 2].forEach(function(s9){ if (s9 > 3) return; CH[c].forEach(function(m, j){ osc('sawtooth', hz(m) * (j & 1 ? 1.004 : .997), t + s9 * h / 2, .13, .055, duck, 1100 + (p >= 32 ? 1500 : 0)); }); });
    if (p >= 32 && !low) { var m9 = [76, 79, 81, 84, 81, 79, 76, 74][p % 8]; osc('square', hz(m9), t + h, .12, .035, duck, 3200); osc('square', hz(m9), t + h * 1.75, .1, .018, duck, 2600); }
    if (p === 60) { var q = hiss(t, 1.95, .22, 500, out, 'bandpass'); q.frequency.exponentialRampToValueAtTime(7000, t + 1.95); } if (p === 0) hiss(t, 1.6, .28, 3500, out); }
  // 콘서트장: 같은 시계에 밝은 화음, 넓은 북, 함성처럼 터지는 박수. 앞 16박은 화음과 박수만, 32박부터 가락이 붙는다
  var R2 = [50, 45, 47, 43], C2 = [[62, 66, 69, 74], [61, 64, 69, 73], [62, 66, 71, 74], [59, 62, 67, 71]], ML = [78, 0, 81, 78, 76, 0, 74, 76, 78, 0, 74, 71, 73, 0, 69, 0, 78, 0, 81, 83, 81, 0, 78, 76, 74, 0, 76, 78, 74, 0, 0, 0];
  function pad(f, t, len, v, cut){ var o = C.createOscillator(), g = C.createGain(), q = C.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = f; q.type = 'lowpass'; q.frequency.setValueAtTime(cut * .6, t); q.frequency.linearRampToValueAtTime(cut, t + len * .7); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + .18); g.gain.setValueAtTime(v, t + len - .2); g.gain.linearRampToValueAtTime(.0001, t + len + .12); o.connect(q); q.connect(g); g.connect(duck); o.start(t); o.stop(t + len + .2); }
  function anthem(n, t){ var p = ((n % 64) + 64) % 64, c = Math.floor(p / 4) % 4, h = .25, full = p >= 16 && p < 60, top = p >= 32 && p < 60, i;
    if (p % 4 === 0) C2[c].forEach(function(m, j){ pad(hz(m) * (j & 1 ? 1.004 : .997), t, 1.98, .042, top ? 2600 : 1500); pad(hz(m - 12) * (j & 1 ? .998 : 1.003), t, 1.98, .026, 900); });
    if (full) { if (p % 4 === 0 || p % 4 === 2) kick(t); if (p % 4 === 2) kick(t + h * 1.5); [0, 1].forEach(function(k){ osc('sawtooth', hz(R2[c] - 12), t + k * h, .2, .26, duck, 520); osc('sine', hz(R2[c] - 12), t + k * h, .22, .3, duck); }); for (i = 0; i < 4; i++) hiss(t + i * h / 2, .035, i % 2 ? .035 : .07, 9000, out); }
    if (p % 2) { [0, .013, .027, .045].forEach(function(d, k){ hiss(t + d, .1, full ? .2 : .13, 1100 + k * 350, out, 'bandpass'); }); hiss(t + .05, .5, full ? .07 : .04, 1500, out, 'bandpass'); }
    if (full) for (i = 0; i < 4; i++) osc('triangle', hz(C2[c][(i + p) % 4] + 12), t + i * h / 2, .16, .05, duck, 4200);
    if (top) [0, 1].forEach(function(k){ var m = ML[((p - 32) * 2 + k) % 32]; if (m) { osc('square', hz(m), t + k * h, .3, .034, duck, 2600); osc('sawtooth', hz(m) * 1.004, t + k * h, .34, .03, duck, 3400); } });
    if (p >= 60) for (i = 0; i < 4; i++) hiss(t + i * h / 2, .08, .1 + (p - 60) * .06 + i * .01, 1300, out, 'bandpass'); if (p === 0 || p === 32) hiss(t, 2.2, .2, 4200, out); }
  // 성인나이트: 네 박자 뽕짝. 박마다 쿵, 박 사이마다 짝, 뿌리음과 다섯째 음을 오가는 베이스, 꺾어 올리는 가락. 가락은 여기서 새로 지은 것이고 있는 노래에서 가져오지 않았다
  var R3 = [45, 45, 50, 45, 40, 40, 45, 45], C3 = [[57, 60, 64], [57, 60, 64], [57, 62, 65], [57, 60, 64], [56, 59, 62], [56, 59, 62], [57, 60, 64], [57, 60, 64]],
    M3 = [76, 0, 74, 72, 69, 0, 0, 72, 74, 0, 77, 76, 74, 72, 69, 0, 71, 0, 74, 72, 68, 0, 71, 0, 69, 72, 76, 81, 81, 0, 0, 0], M4 = [0, 77, 0, 0, 0, 0, 67, 0, 0, 76, 0, 0, 0, 0, 0, 72, 0, 72, 0, 0, 0, 0, 0, 74, 0, 0, 0, 0, 0, 0, 79, 76];
  function lead(f, t, len, v){ var g = C.createGain(), q = C.createBiquadFilter(), l = C.createOscillator(), lg = C.createGain(); q.type = 'lowpass'; q.frequency.value = 2300; l.frequency.value = 5.6; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(f * .013, t + Math.min(.22, len)); l.connect(lg); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + .03); g.gain.setValueAtTime(v, t + Math.max(.04, len - .08)); g.gain.exponentialRampToValueAtTime(.0001, t + len + .08); q.connect(g); g.connect(duck);
    ['sawtooth', 'square'].forEach(function(w, i){ var o = C.createOscillator(); o.type = w; o.frequency.setValueAtTime(f * .944 * (i ? 1.003 : 1), t); o.frequency.exponentialRampToValueAtTime(f * (i ? 1.003 : 1), t + .055); lg.connect(o.frequency); o.connect(q); o.start(t); o.stop(t + len + .2); }); l.start(t); l.stop(t + len + .2); }
  function trot(n, t){ var p = ((n % 64) + 64) % 64, bar = Math.floor(p / 4) % 8, h = .25, fill = p >= 60, i, c = C3[bar], rt = R3[bar] - 12, fi = rt + (rt + 7 > 40 ? -5 : 7);
    if (!fill) kick(t); else for (i = 0; i < (p === 63 ? 4 : 2); i++) { hiss(t + i * h / (p === 63 ? 2 : 1), .07, .16 + (p - 60) * .04, 1700, out, 'bandpass'); osc('triangle', 200, t + i * h / (p === 63 ? 2 : 1), .06, .14, out); }
    if (p % 2 && !fill) { hiss(t, .13, .24, 1900, out, 'bandpass'); osc('triangle', 190, t, .07, .16, out); }
    hiss(t + h, .045, .12, 7600, out); hiss(t, .025, .04, 9500, out);
    if (!fill) { var bf = hz(p % 2 ? fi : rt); osc('sawtooth', bf, t, .2, .26, duck, 480); osc('sine', bf, t, .22, .34, duck); osc('sine', bf * 2, t + h, .09, .13, duck); c.forEach(function(m, j){ osc('square', hz(m + 12) * (j & 1 ? 1.003 : .998), t + h, .085, .032, duck, 2500); osc('triangle', hz(m), t + h, .1, .05, duck, 1800); }); }
    if (p % 4 === 0 && p >= 32 && !fill) c.forEach(function(m, j){ osc('sawtooth', hz(m + 12) * (j & 1 ? 1.004 : .997), t, .26, .04, duck, 3000); });
    if (p >= 8 && !fill) { var m1 = M3[p % 32], m2 = M4[p % 32], long = m1 && !m2 && !M3[(p + 1) % 32] ? (M3[(p + 2) % 32] ? .86 : 1.3) : m2 ? .2 : .42; if (m1) { lead(hz(m1), t, long, .05); if (p >= 32) lead(hz(m1 - 12), t, long, .028); } if (m2) lead(hz(m2), t + h, .19, .042); }
    if (p === 0 || p === 32) hiss(t, 1.5, .2, 4200, out); }
  var how = 'night';
  function run(){ if (!C || !beat) return; var now = beat(), ahead = C.currentTime; if (Math.abs(next - now) > 3) next = Math.ceil(now + .05); while (next < now + .5) { var t = ahead + (next - now) / 2; if (t > ahead) (how === 'arena' ? anthem : how === 'trot' ? trot : play)(next, t); next++; } }
  window.NightBeat = {get on(){ return !!timer; },
    start: function(f, k){ beat = f; how = k || 'night'; if (timer) return; if (!C) { var A = window.AudioContext || window.webkitAudioContext; if (!A) return; C = new A(); var k = C.createDynamicsCompressor(); k.threshold.value = -12; k.ratio.value = 5; out = C.createGain(); out.gain.value = 0; duck = C.createGain(); duck.connect(out); out.connect(k); k.connect(C.destination); noise = C.createBuffer(1, C.sampleRate * 2.5, C.sampleRate); var d = noise.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
      C.resume(); next = Math.ceil(beat() + .1); out.gain.cancelScheduledValues(C.currentTime); out.gain.setTargetAtTime(vol, C.currentTime, .25); timer = setInterval(run, 110); run(); },
    stop: function(){ if (!timer) return; clearInterval(timer); timer = 0; out.gain.cancelScheduledValues(C.currentTime); out.gain.setTargetAtTime(0, C.currentTime, .12); setTimeout(function(){ if (!timer && C) C.suspend(); }, 700); }, /* 화면을 떠날 때: 줄어드는 시간을 기다리지 않고 바로 끈다 */ quit: function(){ clearInterval(timer); timer = 0; if (C) { out.gain.cancelScheduledValues(C.currentTime); out.gain.setValueAtTime(0, C.currentTime); C.suspend(); } }, get state(){ return C ? C.state : ''; }};
})();
