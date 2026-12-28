// 동작 읽기 파일(_pose1/)을 받는 자리. [안무 담기]를 누른 뒤에만, 필요한 것만 차례로 받는다. 우리 주소에서만 받는다.
//   나눠 둔 큰 파일은 이어 붙인 뒤 크기와 SHA-256 을 files.json 과 견준다. 끊기면 두 번 더 해 보고, 그래도 안 되면 net 표시를 달아 알린다(다시 부르면 못 받은 것부터 받는다).
//   받은 파일은 브라우저가 오래 저장한다(_headers 의 /v51/dance/_*). 파일이 바뀌면 폴더 이름이 바뀐다.
(function(){
  'use strict';
  var HOME = '/v51/dance/_pose1/', LIST = null, URLS = {}, TAGS = {}, nap = function(ms){ return new Promise(function(r){ setTimeout(r, ms); }); };
  function lost(name){ var e = new Error('net ' + name); e.net = true; return e; }
  async function pull(name, size, fresh){ for (var i = 0; ; i++) { try { var r = await fetch(HOME + name, fresh || i ? {cache: 'reload'} : {}); if (!r.ok) throw new Error(r.status); var b = await r.arrayBuffer(); if (size != null && b.byteLength !== size) throw new Error('size'); return b; } catch (e) { if (i > 1) throw lost(name); await nap(500 * (i + 1)); } } }
  function list(){ return LIST = LIST || pull('files.json').then(function(b){ return JSON.parse(new TextDecoder().decode(b)); }).catch(function(e){ LIST = null; throw e.net ? e : lost('files.json'); }); }
  async function sha(b){ if (!(window.crypto && crypto.subtle)) return null; return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', b))).map(function(x){ return x.toString(16).padStart(2, '0'); }).join(''); }
  // 파일 하나의 내용
  async function data(name){ var one = (await list())[name]; if (!one) throw new Error('no file ' + name); if (!one.parts) return pull(name, one.size);
    for (var turn = 0; turn < 2; turn++) { var all = new Uint8Array(one.size), at = 0; for (var i = 0; i < one.parts; i++) { var b = new Uint8Array(await pull(name + '.' + i, null, turn)); if (at + b.length > one.size) { at = -1; break; } all.set(b, at); at += b.length; } if (at !== one.size) continue; var h = await sha(all); if (h === null || h === one.sha256) return all.buffer; }
    throw lost(name); }
  // 도구가 이름으로 부르는 파일들을 미리 받아 이 화면 안의 주소로 바꿔 둔다: 한 파일은 한 번만 받는다
  async function need(names){ for (var i = 0; i < names.length; i++) { var n = names[i]; if (!URLS[n]) URLS[n] = URL.createObjectURL(new Blob([await data(n)], {type: /\.js$/.test(n) ? 'text/javascript' : /\.wasm$/.test(n) ? 'application/wasm' : 'application/octet-stream'})); } }
  function at(name){ return URLS[name] || HOME + name; }
  function drop(names){ names.forEach(function(n){ if (URLS[n]) URL.revokeObjectURL(URLS[n]); delete URLS[n]; }); }
  function script(name){ return TAGS[name] = TAGS[name] || need([name]).then(function(){ return new Promise(function(ok, no){ var s = document.createElement('script'); s.src = at(name); s.onload = ok; s.onerror = function(){ s.remove(); no(lost(name)); }; document.head.append(s); }); }).then(function(){ drop([name]); }, function(e){ delete TAGS[name]; throw e; }); }
  window.DanceFiles = {home: HOME, need: need, data: data, at: at, drop: drop, script: script};
})();
