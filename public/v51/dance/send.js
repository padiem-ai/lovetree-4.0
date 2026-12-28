// 폰으로 보내기 · 내 춤: 배운 춤에서 움직임 숫자 · 누가 어떤 캐릭터인지 · 유튜브 주소만 담는다. 영상 · 음악 · 화면은 담지 않는다
//   앞 시각과의 차이만 적고 위 · 아래 자리를 나눠 두면 훨씬 작게 눌린다. 묶는 모양(pack · unpack)은 디자인 11판 send.js 그대로다
//   서버 길은 /api/v5/dances (docs/api-5.1.md). 손님이면 묻지 않고, 안 되는 까닭은 e.say 에 담아 던진다
(function(){
  'use strict';
  function meta(m){ return {fps: m.fps, T: m.T, J: m.J, hand: m.hand, t0: m.t0, dur: m.dur, box: m.box, at: m.at, who: m.who, off: m.off, h: !!m.h}; }
  function pack(r){ // r: 내 춤에 적힌 그대로(q 는 Int16, h 는 Int8)
    var l = r.all && r.all.length > 1 ? r.all : [r], head = new TextEncoder().encode(JSON.stringify({v: 1, name: r.name, yt: r.yt || '', cast: r.cast || null, looks: r.looks || [], all: l.map(meta)})), size = 4 + head.length, o = 0; l.forEach(function(m){ size += m.q.length * 2 + (m.h ? m.h.length : 0); }); var out = new Uint8Array(size); new DataView(out.buffer).setUint32(0, head.length); out.set(head, 4); o = 4 + head.length;
    l.forEach(function(m){ var N = m.J.length * 3, L = m.q.length, i, d; for (i = 0; i < L; i++) { d = i < N ? m.q[i] : m.q[i] - m.q[i - N]; d = d << 1 ^ d >> 31; out[o + i] = d & 255; out[o + L + i] = d >> 8 & 255; } o += L * 2; if (m.h) for (i = 0; i < m.h.length; i++) out[o++] = (i < 42 ? m.h[i] : m.h[i] - m.h[i - 42]) & 255; }); return out; }
  function unpack(u){ var v = new DataView(u.buffer, u.byteOffset), n = v.getUint32(0), k = JSON.parse(new TextDecoder().decode(u.subarray(4, 4 + n))), o = 4 + n, l = k.all.map(function(a){ var N = a.J.length * 3, L = a.T * N, q = new Int16Array(L), i, d; for (i = 0; i < L; i++) { d = u[o + i] | u[o + L + i] << 8; d = d >>> 1 ^ -(d & 1); q[i] = i < N ? d : q[i - N] + d; } o += L * 2; var h = null; if (a.h) { h = new Int8Array(a.T * 42); for (i = 0; i < h.length; i++) h[i] = i < 42 ? u[o + i] : h[i - 42] + u[o + i]; o += h.length; } return Object.assign({}, a, {q: q, h: h}); }), r = Object.assign({}, l[0], {name: k.name, yt: k.yt, cast: k.cast, looks: k.looks, all: l.length > 1 ? l : null}); return r; }
  async function gz(u){ return new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()); }
  function b64(u){ var s = ''; for (var i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); }
  var BASE = '/api/v5/dances', MOST = 2500000, PEOPLE = 8, ID = /^dn\.[A-Za-z0-9_-]{24}$/;
  function why(say){ var e = new Error(say); e.say = say; return e; }
  async function member(){ var M = window.DanceMember; if (M && M.first) await M.first; return !!(M && M.id); }
  // 로그인 시간이 지났으면 한 번 이어 보고 다시 부른다
  async function call(path, method, body, again){
    var ask = function(){ return fetch(BASE + path, {method: method || 'GET', credentials: 'same-origin', cache: 'no-store', headers: body ? {accept: 'application/json', 'content-type': 'application/json'} : {accept: 'application/json'}, body: body ? JSON.stringify(body) : undefined}); };
    var a = await ask(); if (a.status === 401 && await member()) { await fetch('/auth/refresh', {method: 'POST', credentials: 'same-origin'}).catch(function(){}); a = await ask(); }
    var j = await a.json().catch(function(){ return null; });
    if (a.ok && j) return j;
    // 처음 저장하는 회원: 빈 기록을 먼저 만들고 같은 것을 한 번만 다시 보낸다
    if (!again && a.status === 409 && j && j.error && j.error.code === 'workspace_required' && await (await import('/v51/first-record.mjs')).firstRecord().catch(function(){ return 0; })) return call(path, method, body, true);
    var e = why(j && j.error && j.error.message || VW('sendFail')); e.status = a.status; throw e;
  }
  // QR: 디자인 11판 phone.py 의 qr 를 그대로 옮긴 것(판 4 · 오류 정정 L · 글자 78바이트까지). 더 긴 주소면 빈 글
  function qr(text){
    var data = new TextEncoder().encode(text); if (data.length > 78) return '';
    var bin = function(v, n){ return v.toString(2).padStart(n, '0'); }, bits = '0100' + bin(data.length, 8), i, j, r, c; data.forEach(function(b){ bits += bin(b, 8); }); bits = (bits + '0000').slice(0, 640); bits += '0'.repeat((8 - bits.length % 8) % 8);
    var words = []; for (i = 0; i < bits.length; i += 8) words.push(parseInt(bits.slice(i, i + 8), 2)); for (i = 0; words.length < 80; i++) words.push(i % 2 ? 17 : 236);
    var exp = [], log = [], x = 1; for (i = 0; i < 255; i++) { exp.push(x); log[x] = i; x = x << 1 ^ (x > 127 ? 285 : 0); }
    var mul = function(a, b){ return a && b ? exp[(log[a] + log[b]) % 255] : 0; }, gen = [1];
    for (i = 0; i < 20; i++) { var a1 = gen.concat(0), a2 = [0].concat(gen); gen = a1.map(function(v, k){ return v ^ mul(a2[k], exp[i]); }); }
    var rest = words.concat(new Array(20).fill(0)); for (i = 0; i < 80; i++) if (rest[i]) { var lead = rest[i]; for (j = 0; j < gen.length; j++) rest[i + j] ^= j ? mul(gen[j], lead) : 0; }
    var stream = words.concat(rest.slice(80)).map(function(w){ return bin(w, 8); }).join('') + '0000000', n = 33, fixed = new Map(), key = function(r, c){ return r * n + c; };
    var box = function(r, c, size, dark){ for (var y = 0; y < size; y++) for (var z = 0; z < size; z++) if (r + y >= 0 && r + y < n && c + z >= 0 && c + z < n) fixed.set(key(r + y, c + z), dark(y, z)); };
    [[0, 0], [0, n - 7], [n - 7, 0]].forEach(function(p){ box(p[0] - 1, p[1] - 1, 9, function(){ return 0; }); box(p[0], p[1], 7, function(y, z){ return +(Math.max(Math.abs(y - 3), Math.abs(z - 3)) !== 2); }); });
    box(24, 24, 5, function(y, z){ return +(Math.max(Math.abs(y - 2), Math.abs(z - 2)) !== 1); });
    for (i = 8; i < n - 8; i++) { fixed.set(key(6, i), 1 - i % 2); fixed.set(key(i, 6), 1 - i % 2); }
    for (i = 0; i < 9; i++) { if (!fixed.has(key(8, i))) fixed.set(key(8, i), 0); if (!fixed.has(key(i, 8))) fixed.set(key(i, 8), 0); }
    for (i = 0; i < 8; i++) { fixed.set(key(8, n - 1 - i), 0); fixed.set(key(n - 1 - i, 8), 0); } fixed.set(key(n - 8, 8), 1);
    var path = [], up = true; c = n - 1; while (c > 0) { if (c === 6) c -= 1; for (i = 0; i < n; i++) { r = up ? n - 1 - i : i; [c, c - 1].forEach(function(z){ if (!fixed.has(key(r, z))) path.push(key(r, z)); }); } up = !up; c -= 2; }
    var rules = [function(r, c){ return (r + c) % 2; }, function(r){ return r % 2; }, function(r, c){ return c % 3; }, function(r, c){ return (r + c) % 3; }, function(r, c){ return (Math.floor(r / 2) + Math.floor(c / 3)) % 2; }, function(r, c){ return r * c % 2 + r * c % 3; }, function(r, c){ return (r * c % 2 + r * c % 3) % 2; }, function(r, c){ return ((r + c) % 2 + r * c % 3) % 2; }], best = null;
    rules.forEach(function(rule, m){
      var g = new Map(fixed); path.forEach(function(k, i){ if (i < stream.length) g.set(k, +stream[i] ^ +(rule(Math.floor(k / n), k % n) === 0)); });
      var v = 8 | m, f = v << 10, i; for (i = 14; i > 9; i--) if (f >> i & 1) f ^= 1335 << (i - 10); var form = (v << 10 | f) ^ 21522;
      for (i = 0; i < 15; i++) { var b = form >> i & 1; g.set(i < 6 ? key(i, 8) : i < 8 ? key(i + 1, 8) : key(n - 15 + i, 8), b); g.set(i < 8 ? key(8, n - 1 - i) : i === 8 ? key(8, 7) : key(8, 14 - i), b); }
      var rows = [], sum = 0; for (var y = 0; y < n; y++) { var a = '', d = ''; for (var z = 0; z < n; z++) { a += g.get(key(y, z)); d += g.get(key(z, y)); sum += g.get(key(y, z)); } rows[y] = a; rows[y + n] = d; }
      var bad = Math.abs(Math.floor(sum * 100 / (n * n)) - 50); rows.forEach(function(s){ (s.match(/0{5,}|1{5,}/g) || []).forEach(function(run){ bad += run.length - 2; }); });
      if (!best || bad < best[0]) best = [bad, g]; });
    var d = ''; best[1].forEach(function(b, k){ if (b) d += 'M' + (k % n + 4) + ' ' + (Math.floor(k / n) + 4) + 'h1v1h-1z'; });
    return '<svg viewBox="0 0 41 41" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h41v41H0z"/><path fill="#111" d="' + d + '"/></svg>'; }
  window.Send = {pack: pack, unpack: unpack, qr: qr, ID: ID,
    // [공유]를 누른 춤만 올라가고 바로 열린다. 너무 크면 보내기 전에 알린다
    put: async function(r){ if (!await member()) throw why(VW('sendLogin'));
      var z = await gz(pack(r)); if (z.length > MOST || (r.all && r.all.length > PEOPLE)) throw why(VW('sendBig'));
      var j = await call('', 'POST', {name: String(r.name || '').slice(0, 40), video: r.yt || '', open: true, z: b64(z)}), id = j.dance.id, link = location.origin + '/v51/dance/?d=' + id;
      return {id: id, link: link, qr: qr(link), size: z.length}; },
    shut: function(id){ return call('/' + id, 'PUT', {open: false}); },
    get: async function(id){ var j = await call('/' + id), u = Uint8Array.from(atob(j.z), function(c){ return c.charCodeAt(0); }); u = new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); var r = unpack(u); r.name = j.dance.name; r.mine = j.dance.mine; return r; },
    list: async function(){ try { if (!await member()) return []; var j = await call(''); return (j.dances || []).map(function(d){ return {id: d.id, name: d.name, yt: d.video}; }); } catch (e) { return []; } },
    del: function(id){ return call('/' + id, 'DELETE'); },
    report: function(id, why, detail){ return call('/' + id + '/reports', 'POST', {why: why, detail: detail}); }};
})();
