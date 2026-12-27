// 같이 놀기
//   run  : 추던 춤을 멈추지 않고, 방향키나 바닥 누르기로 무대를 뛰어다닌다. 서면 다시 추던 춤으로 돌아온다
(function(){
  'use strict';
  var T3 = THREE, V = function(x, y, z){ return new T3.Vector3(x || 0, y || 0, z || 0); }, len = function(a, b){ return a.distanceTo(b); };
  // 달리는 몸짓 한 순간: 이 사람의 팔다리 길이로 만든다. ph 는 걸음의 자리(0~1)
  var Q = {}, A = V(), B = V();
  function pose(P, ph){
    var sL = P.hipL.x >= P.hipR.x ? 1 : -1, th = (len(P.hipL, P.knL) + len(P.hipR, P.knR)) / 2, sh = (len(P.knL, P.anL) + len(P.knR, P.anR)) / 2, to = len(P.chest, P.pelvis), hw = len(P.hipL, P.hipR) / 2, sw = len(P.shL, P.shR) / 2, up = (len(P.shL, P.elL) + len(P.shR, P.elR)) / 2, fo = (len(P.elL, P.wrL) + len(P.elR, P.wrR)) / 2, hd = Math.max(.1, len(P.head, P.chest)), ear = len(P.earL, P.earR) / 2, no = Math.max(.08, len(P.nose, P.head)), W = ph * 2 * Math.PI, lean = .2, y0 = (th + sh) * .93 + .07 + .03 * Math.cos(W * 2), tw = .24 * Math.sin(W);
    var g = function(n, x, y, z){ (Q[n] = Q[n] || V()).set(x, y, z); return Q[n]; };
    var pel = g('pelvis', 0, y0, 0), ch = g('chest', 0, y0 + to * Math.cos(lean), to * Math.sin(lean)), h = g('head', 0, ch.y + hd * .97, ch.z + hd * .2); g('nose', 0, h.y - .02, h.z + no);
    ['L', 'R'].forEach(function(E){ var s = E === 'L' ? sL : -sL, w = W + (E === 'L' ? 0 : Math.PI), a = .12 + .64 * Math.sin(w), k = .32 + 1.2 * Math.max(0, Math.cos(w)), b = a - k;
      var hp = g('hip' + E, s * hw * Math.cos(tw * .5), y0, -s * hw * Math.sin(tw * .5)), kn = g('kn' + E, hp.x, hp.y - th * Math.cos(a), hp.z + th * Math.sin(a)), an = g('an' + E, kn.x, kn.y - sh * Math.cos(b), kn.z + sh * Math.sin(b)), f = Math.max(-1.25, b + .1); g('to' + E, an.x, an.y - .05 + .13 * Math.sin(f), an.z + .13 * Math.cos(f)); g('he' + E, an.x, an.y - .05 - .02 * Math.sin(f), an.z - .03 * Math.cos(f));
      g('ear' + E, s * ear, h.y, h.z); g('eye' + E, s * ear * .5, h.y + .01, h.z + no * .8); var sd = g('sh' + E, s * sw * Math.cos(tw), ch.y, ch.z + s * sw * Math.sin(tw)), u = -.25 - .75 * Math.sin(w), v = u + 1.5, el = g('el' + E, sd.x + s * up * .22, sd.y - up * .97 * Math.cos(u), sd.z + up * .97 * Math.sin(u)), wr = g('wr' + E, el.x - s * fo * .16, el.y - fo * .98 * Math.cos(v), el.z + fo * .98 * Math.sin(v)); A.subVectors(wr, el).normalize();
      g('idx' + E, wr.x + A.x * .06, wr.y + A.y * .06 + .02, wr.z + A.z * .06); g('pink' + E, wr.x + A.x * .06, wr.y + A.y * .06 - .02, wr.z + A.z * .06); g('th' + E, wr.x + A.x * .03 - s * .02, wr.y + A.y * .03 + .02, wr.z + A.z * .03); });
    return Q; }
  // 춤 → 옮긴 자리의 춤, 달리는 중이면 달리는 몸짓. st = {x, z, yaw, w, ph}
  function run(P, st){ if (!st.w && !st.x && !st.z && !st.yaw) return P; var px = P.pelvis.x, pz = P.pelvis.z, c = Math.cos(st.yaw), s = Math.sin(st.yaw), q = st.w > .002 ? pose(P, st.ph) : null, w = st.w * st.w * (3 - 2 * st.w), n;
    for (n in P) { var p = P[n]; if (!p || !p.isVector3) continue; var x = p.x - px, y = p.y, z = p.z - pz; if (q && q[n]) { x += (q[n].x - x) * w; y += (q[n].y - y) * w; z += (q[n].z - z) * w; } p.set(px + st.x + x * c + z * s, y, pz + st.z - x * s + z * c); } return P; }
  // 움직임: 방향(보는 쪽 기준)이나 바닥의 한 점을 향해. box = {x, back, front}
  function step(st, dt, dir, box){ var gx = 0, gz = 0, go = 0; if (dir) { gx = dir[0]; gz = dir[1]; go = Math.hypot(gx, gz); st.to = null; } else if (st.to) { gx = st.to[0] - st.x; gz = st.to[1] - st.z; go = Math.hypot(gx, gz); if (go < .12) { st.to = null; go = 0; } }
    if (go) { gx /= go; gz /= go; } var want = go ? st.to ? Math.min(2.9, Math.hypot(st.to[0] - st.x, st.to[1] - st.z) * 4 + .7) : 2.9 : 0; st.v = (st.v || 0) + (want - (st.v || 0)) * (1 - Math.exp(-dt * 9)); if (go) { st.dx = gx; st.dz = gz; } var ox = st.x, oz = st.z; if (st.v > .03) { st.x += (st.dx || 0) * st.v * dt; st.z += (st.dz || 0) * st.v * dt; } st.x = Math.max(-box.x, Math.min(box.x, st.x)); st.z = Math.max(box.back, Math.min(box.front, st.z));
    var mv = Math.hypot(st.x - ox, st.z - oz) / Math.max(dt, .001), on = go && mv > .25; st.ph = (st.ph + mv * dt / 1.45) % 1; st.w += ((on ? 1 : 0) - st.w) * (1 - Math.exp(-dt * (on ? 11 : 8))); if (st.w < .003) st.w = 0; var yaw = on ? Math.atan2(gx, gz) : 0, d = yaw - st.yaw; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; st.yaw += d * (1 - Math.exp(-dt * (on ? 12 : 5))); if (!on && Math.abs(st.yaw) < .002) st.yaw = 0; }
  window.Together = {run: run, step: step};
})();
