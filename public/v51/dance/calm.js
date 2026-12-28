// 마지막 손질: 한두 칸 만에 팔다리가 휙 튀는 것과, 디딘 발이 스르르 미끄러지는 것을 없앤다.
//   사람 팔다리가 낼 수 있는 빠르기를 넘은 곳만 고치고, 나머지 움직임은 그대로 둔다. 새로 딴 춤과 전에 따 둔 춤에 똑같이 쓴다. 계산만 있고 AI 는 부르지 않는다
(function(root){
  'use strict';
  // [위 관절, 아래 관절, 같이 따라오는 것, 가장 빠른 돌림(1초에 라디안)]
  var CH = [['sh', 'el', ['wr', 'pink', 'idx', 'th'], 17], ['el', 'wr', ['pink', 'idx', 'th'], 25], ['hip', 'kn', ['an', 'he', 'to'], 13], ['kn', 'an', ['he', 'to'], 18]];
  function fix(q, T, names, fps){
    var N = names.length, ix = {}, t, c, i; names.forEach(function(n, k){ ix[n] = k; }); if (ix.hipL == null || T < 8) return {spike: 0, foot: 0};
    var at = function(t, k){ return (t * N + k) * 3; }, count = 0, locks = 0, ease = function(x){ return x * x * (3 - 2 * x); };
    // 1) 몸통째 튄 것: 엉덩이 가운데가 1초에 3.4m 보다 빠르게 옮겨 가면 앞뒤로 나눠 준다
    var hip = function(t, c){ return (q[at(t, ix.hipL) + c] + q[at(t, ix.hipR) + c]) / 2; }, bad = new Uint8Array(T);
    for (t = 1; t < T; t++) if (Math.hypot(hip(t, 0) - hip(t - 1, 0), hip(t, 1) - hip(t - 1, 1), hip(t, 2) - hip(t - 1, 2)) * fps > 3.4) bad[t] = 1;
    spans(bad, T, 3).forEach(function(s){ count++; var A = [0, 1, 2].map(function(c){ return hip(s[0], c); }), B = [0, 1, 2].map(function(c){ return hip(s[1], c); }); for (var t = s[0] + 1; t < s[1]; t++){ var k = (t - s[0]) / (s[1] - s[0]), d = [0, 1, 2].map(function(c){ return c === 1 ? 0 : A[c] + (B[c] - A[c]) * k - hip(t, c); }); for (var i = 0; i < N; i++) for (var c = 0; c < 3; c++) q[at(t, i) + c] += d[c]; } });
    // 2) 팔다리가 튄 것: 위 관절에서 본 방향이 너무 빨리 돌면, 그 앞뒤를 잇는 매끈한 호로 바꾼다. 뼈 길이는 그대로
    ['L', 'R'].forEach(function(s){ CH.forEach(function(b){
      var a = ix[b[0] + s], e = ix[b[1] + s], kids = [b[1]].concat(b[2]).map(function(n){ return ix[n + s]; }).filter(function(k){ return k != null; }), D = [], L = [], bad = new Uint8Array(T), t;
      for (t = 0; t < T; t++){ var x = q[at(t, e)] - q[at(t, a)], y = q[at(t, e) + 1] - q[at(t, a) + 1], z = q[at(t, e) + 2] - q[at(t, a) + 2], l = Math.hypot(x, y, z) || 1e-6; D.push([x / l, y / l, z / l]); L.push(l); }
      for (t = 1; t < T; t++) if (ang(D[t - 1], D[t]) * fps > b[3]) bad[t] = 1;
      spans(bad, T, 3).forEach(function(w){ var A = D[w[0]], B = D[w[1]], th = ang(A, B); /* 앞뒤가 거의 반대쪽이면 어느 쪽으로 돌지 모른다. 가운데 잰 값을 지나가게 한다 */ var m = w[0] + w[1] >> 1, via = th > 2.4 ? D[m] : null; count++;
        for (var t = w[0] + 1; t < w[1]; t++){ var k = (t - w[0]) / (w[1] - w[0]), d = via ? t <= m ? slerp(A, via, (t - w[0]) / (m - w[0])) : slerp(via, B, (t - m) / (w[1] - m)) : slerp(A, B, ease(k) * .5 + k * .5), l = L[w[0]] + (L[w[1]] - L[w[0]]) * k, mv = [0, 1, 2].map(function(c){ return q[at(t, a) + c] + d[c] * l - q[at(t, e) + c]; }); kids.forEach(function(n){ for (var c = 0; c < 3; c++) q[at(t, n) + c] += mv[c]; }); } }); }); });
    // 3) 디딘 발: 바닥 가까이에서 천천히 움직이는 동안은 한자리에 붙인다. 무릎은 다리 길이에 맞춰 다시 잡는다
    ['L', 'R'].forEach(function(s){ var an = ix['an' + s], he = ix['he' + s], to = ix['to' + s], kn = ix['kn' + s], hp = ix['hip' + s]; if (he == null || to == null) return; var on = new Uint8Array(T), t;
      for (t = 1; t < T; t++){ var y = Math.min(q[at(t, he) + 1], q[at(t, to) + 1]), v = Math.hypot(q[at(t, an)] - q[at(t - 1, an)], q[at(t, an) + 2] - q[at(t - 1, an) + 2]) * fps; if (y < .055 && v < .75) on[t] = 1; }
      var off = new Float32Array(T * 2), i = 1; while (i < T){ if (!on[i]) { i++; continue; } var j = i; while (j + 1 < T && (on[j + 1] || j + 2 < T && on[j + 2])) j++; var a0 = i; i = j + 1; if (j - a0 < 4) continue;
        // 오래 디디며 슬슬 옮겨 간 것은 9cm 마다 다시 디딘다
        while (a0 < j){ var px = q[at(a0, an)], pz = q[at(a0, an) + 2], e = a0, sx = 0, sz = 0, n = 0; while (e <= j && Math.hypot(q[at(e, an)] - px, q[at(e, an) + 2] - pz) < .09) { sx += q[at(e, an)]; sz += q[at(e, an) + 2]; n++; e++; } if (n >= 4) { sx /= n; sz /= n; locks++; for (var u = a0; u < e; u++){ var g = Math.min(1, (u - a0 + 1) / 4, (e - u) / 4); off[u * 2] = (sx - q[at(u, an)]) * ease(g); off[u * 2 + 1] = (sz - q[at(u, an) + 2]) * ease(g); } } a0 = Math.max(e, a0 + 1); } }
      // 바닥에 붙은 채 옮겨 가는 발은 스케이트처럼 보인다. 옮겨 간 만큼 살짝 들어 걸음으로 보이게 한다(가장 높아야 6cm)
      var up = new Float32Array(T), v9 = function(t){ return t ? Math.hypot(q[at(t, an)] - q[at(t - 1, an)], q[at(t, an) + 2] - q[at(t - 1, an) + 2]) * fps : 0; }; for (t = 1; t < T; t++) if (v9(t) > .8) { var f0 = t, go = 0; while (t < T && v9(t) > .55) { go += v9(t) / fps; t++; } var f1 = t, hi = Math.min(.06, go * .22); if (go < .05) continue; for (var w9 = f0 - 1; w9 <= f1 && w9 < T; w9++) { var y9 = Math.min(q[at(w9, he) + 1], q[at(w9, to) + 1]); up[w9] = Math.max(up[w9], hi * Math.sin(Math.PI * (w9 - f0 + 1) / (f1 - f0 + 1)) - Math.max(0, y9 - .02)); } }
      for (t = 0; t < T; t++){ var dx = off[t * 2], dz = off[t * 2 + 1], dy = Math.max(0, up[t]); if (!dx && !dz && !dy) continue; var H = pt(t, hp), K = pt(t, kn), A = pt(t, an), l1 = dist(H, K), l2 = dist(K, A), B = [A[0] + dx, A[1] + dy, A[2] + dz], d = dist(H, B), mx = (l1 + l2) * .999; if (d > mx) { var k = mx / d; B = [H[0] + (B[0] - H[0]) * k, B[1], H[2] + (B[2] - H[2]) * k]; d = dist(H, B); if (d > mx) continue; }
        var ax = [0, 1, 2].map(function(c){ return (B[c] - H[c]) / d; }), hk = [0, 1, 2].map(function(c){ return K[c] - H[c]; }), al = ax[0] * hk[0] + ax[1] * hk[1] + ax[2] * hk[2], pr = [0, 1, 2].map(function(c){ return hk[c] - ax[c] * al; }), pl = Math.hypot(pr[0], pr[1], pr[2]), x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
        if (pl < .004) pr = [0, 0, 1], pl = 1; for (var c = 0; c < 3; c++){ q[at(t, kn) + c] = H[c] + ax[c] * x + pr[c] / pl * h; var m = B[c] - A[c]; [an, he, to].forEach(function(n){ q[at(t, n) + c] += m; }); } } });
    return {spike: count, foot: locks};
    function pt(t, k){ var o = at(t, k); return [q[o], q[o + 1], q[o + 2]]; }
  }
  function dist(a, b){ return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }
  function ang(a, b){ return Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))); }
  function slerp(a, b, k){ var th = ang(a, b); if (th < 1e-4) return b; var s = Math.sin(th); if (s < 1e-3) return k < .5 ? a : b; var p = Math.sin((1 - k) * th) / s, r = Math.sin(k * th) / s; return [a[0] * p + b[0] * r, a[1] * p + b[1] * r, a[2] * p + b[2] * r]; }
  // 튄 칸들을 앞뒤 pad 칸까지 넓혀 묶는다: [멀쩡한 앞 칸, 멀쩡한 뒤 칸]
  function spans(bad, T, pad){ var o = [], t = 0; while (t < T){ if (!bad[t]) { t++; continue; } var a = t, b = t; while (b + 1 < T && (bad[b + 1] || b + 2 < T && bad[b + 2] || b + 3 < T && bad[b + 3])) b++; t = b + 1; o.push([Math.max(0, a - pad), Math.min(T - 1, b + pad - 1)]); }
    for (var i = o.length - 1; i > 0; i--) if (o[i][0] < o[i - 1][1]) { o[i - 1][1] = o[i][1]; o.splice(i, 1); } return o.filter(function(s){ return s[1] - s[0] > 1; }); }
  root.DanceCalm = {fix: fix}; if (typeof module !== 'undefined') module.exports = root.DanceCalm;
})(typeof window !== 'undefined' ? window : globalThis);
