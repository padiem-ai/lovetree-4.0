// 춤이 뚝딱거리지 않게. 배운 관절 자리를 두 번 다듬는다. 원본 자료는 그대로 두고 보여 줄 때만 고친다
//   1) tidy: 앞뒤 몇 칸을 곡선(2차식)으로 맞춘다. 그냥 고르게 섞으면 팔을 다 뻗은 끝이 잘려서 흐물거리므로, 끝점은 남기고 잔떨림만 뺀다
//   2) read: 칸과 칸 사이를 직선이 아니라 곡선으로 잇는다(직선이면 1초에 30번 꺾인다)
(function(){
  'use strict';
  function sg(m){ var S0 = 0, S2 = 0, S4 = 0, i, k = []; for (i = -m; i <= m; i++) { S0++; S2 += i * i; S4 += i * i * i * i; } for (i = -m; i <= m; i++) k.push((S4 - S2 * i * i) / (S0 * S4 - S2 * S2)); return k; }
  function pass(q, T, N, i, m, out){ var k = sg(m), t, j, c; for (t = 0; t < T; t++) for (c = 0; c < 3; c++) { var s = 0; for (j = -m; j <= m; j++) s += q[(Math.max(0, Math.min(T - 1, t + j)) * N + i) * 3 + c] * k[j + m]; out[t * 3 + c] = s; } }
  // [느릴 때 창, 빠를 때 창] (초). 발은 바닥에 붙어 있어야 하므로 아주 조금만
  var W = {nose: [.2, .15], eye: [.2, .15], ear: [.2, .15], sh: [.17, .1], hip: [.13, .1], el: [.2, .1], wr: [.2, .1], pink: [.23, .17], idx: [.23, .17], th: [.23, .17], kn: [.13, .08], an: [.1, .067], he: [.1, .067], to: [.1, .067]};
  function tidy(m){ if (!m || !m.q || !m.J) return m && m.q; if (m.s9 && m.s9q === m.q) return m.s9; m.s9q = m.q; var T = m.T, N = m.J.length, q = m.q, F = m.fps, o = new Float32Array(q.length), a = new Float32Array(T * 3), b = new Float32Array(T * 3), i, t, c; o.set(q);
    for (i = 0; i < N; i++) { var w = W[m.J[i].replace(/[LR]$/, '')]; if (!w) continue; pass(q, T, N, i, Math.max(1, Math.round(w[0] * F)), a); pass(q, T, N, i, Math.max(1, Math.round(w[1] * F)), b);
      for (t = 0; t < T; t++) { var p = Math.max(0, t - 2) * 3, n = Math.min(T - 1, t + 2) * 3, v = Math.hypot(a[n] - a[p], a[n + 1] - a[p + 1], a[n + 2] - a[p + 2]) * F / 4, k = Math.min(1, Math.max(0, (v - .5) / 1.3)); k = k * k * (3 - 2 * k); for (c = 0; c < 3; c++) o[(t * N + i) * 3 + c] = a[t * 3 + c] * (1 - k) + b[t * 3 + c] * k; } }
    return m.s9 = o; }
  // 네 점 곡선(앞 기울기와 뒤 기울기가 이어진다)
  function mix(q, T, N, i, f0, a, c){ var k = i * 3 + c, S = N * 3, p1 = q[f0 * S + k], p2 = q[Math.min(T - 1, f0 + 1) * S + k], p0 = q[Math.max(0, f0 - 1) * S + k], p3 = q[Math.min(T - 1, f0 + 2) * S + k], m1 = (p2 - p0) / 2, m2 = (p3 - p1) / 2, a2 = a * a, a3 = a2 * a; return (2 * a3 - 3 * a2 + 1) * p1 + (a3 - 2 * a2 + a) * m1 + (3 * a2 - 2 * a3) * p2 + (a3 - a2) * m2; }
  window.Flow = {tidy: tidy, mix: mix, LEAD: .034};
})();
