// 동작 읽기 파일(_pose1/)을 받는 자리. [안무 담기]를 누른 뒤에만, 필요한 것만 차례로 받는다. 우리 주소에서만 받는다.
//   나눠 둔 큰 파일은 이어 붙인 뒤 크기와 SHA-256 을 files.json 과 견준다. 끊기면 두 번 더 해 보고, 그래도 안 되면 net 표시를 달아 알린다(다시 부르면 못 받은 것부터 받는다).
//   받은 파일은 브라우저가 오래 저장한다(_headers 의 /v51/dance/_*). 파일이 바뀌면 폴더 이름이 바뀐다.
(function(){
  'use strict';
  var HOME = '/v51/dance/_pose1/', LIST = null, URLS = {}, TAGS = {}, nap = function(ms){ return new Promise(function(r){ setTimeout(r, ms); }); };
  function lost(name){ var e = new Error('net ' + name); e.net = true; return e; }
  // 받는 양: plan 한 파일들의 크기 가운데 지금까지 온 바이트를 watch 한 곳에 알린다. 크기는 files.json 의 것이고, 모르면 0 을 넘긴다(화면은 움직이는 막대로 보인다)
  var PLAN = null, SEE = null, CUT = new AbortController();
  function tell(){ if (!SEE || !PLAN) return; var got = 0; for (var k in PLAN.got) got += PLAN.got[k]; SEE(Math.min(got, PLAN.total), PLAN.total); }
  function count(name, n){ if (PLAN && PLAN.names[name.replace(/\.\d$/, '').replace('-h.data', '.data')]) { PLAN.got[name] = n; tell(); } }
  async function read(r, name, cut){ if (!r.body) return r.arrayBuffer(); var from = r.body.getReader(), bits = [], n = 0; for (;;) { var x = await from.read(); if (x.done) break; bits.push(x.value); n += x.value.length; count(name, n); if (cut.aborted) throw new Error('stop'); } var all = new Uint8Array(n), at = 0; bits.forEach(function(b){ all.set(b, at); at += b.length; }); return all.buffer; }
  async function pull(name, size, fresh){ var cut = CUT.signal; for (var i = 0; ; i++) { try { if (cut.aborted) throw new Error('stop'); var r = await fetch(HOME + name, fresh || i ? {cache: 'reload', signal: cut} : {signal: cut}); if (!r.ok) throw new Error(r.status); var b = await read(r, name, cut); if (size != null && b.byteLength !== size) throw new Error('size'); return b; } catch (e) { count(name, 0); if (cut.aborted) { var s = lost(name); s.stopped = true; throw s; } if (i > 1) throw lost(name); await nap(500 * (i + 1)); } } }
  function list(){ return LIST = LIST || pull('files.json').then(function(b){ return JSON.parse(new TextDecoder().decode(b)); }).catch(function(e){ LIST = null; throw e.net ? e : lost('files.json'); }); }
  async function sha(b){ if (!(window.crypto && crypto.subtle)) return null; return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', b))).map(function(x){ return x.toString(16).padStart(2, '0'); }).join(''); }
  // 받아 본 파일의 이름을 이 기기에 적는다(안내 글을 정하는 데에만 쓴다. 요청을 더 보내지 않는다)
  var MARK = 'lt72.dancefiles';
  function noted(){ try { return JSON.parse(localStorage.getItem(MARK)) || []; } catch (e) { return []; } }
  function had(names){ var l = noted(); return names.every(function(n){ return l.indexOf(HOME + n) >= 0 || n === 'many.data' && l.indexOf(HOME + 'many-h.data') >= 0; }); }
  function note(name){ try { var l = noted(); if (l.indexOf(HOME + name) < 0) localStorage.setItem(MARK, JSON.stringify(l.concat(HOME + name))); } catch (e) {} }
  // 파일 하나의 내용
  async function data(name){ var b = await body(name); note(name); return b; }
  async function body(name){ var one = (await list())[name]; if (!one) throw new Error('no file ' + name); if (!one.parts) return pull(name, one.size);
    for (var turn = 0; turn < 2; turn++) { var all = new Uint8Array(one.size), at = 0; for (var i = 0; i < one.parts; i++) { var b = new Uint8Array(await pull(name + '.' + i, null, turn)); if (at + b.length > one.size) { at = -1; break; } all.set(b, at); at += b.length; } if (at !== one.size) continue; var h = await sha(all); if (h === null || h === one.sha256) return all.buffer; }
    throw lost(name); }
  // 도구가 이름으로 부르는 파일들을 미리 받아 이 화면 안의 주소로 바꿔 둔다: 한 파일은 한 번만 받는다
  async function need(names){ for (var i = 0; i < names.length; i++) { var n = names[i]; if (!URLS[n]) URLS[n] = URL.createObjectURL(new Blob([await data(n)], {type: /\.js$/.test(n) ? 'text/javascript' : /\.wasm$/.test(n) ? 'application/wasm' : 'application/octet-stream'})); } }
  function at(name){ return URLS[name] || HOME + name; }
  function drop(names){ names.forEach(function(n){ if (URLS[n]) URL.revokeObjectURL(URLS[n]); delete URLS[n]; }); }
  function script(name){ return TAGS[name] = TAGS[name] || need([name]).then(function(){ return new Promise(function(ok, no){ var s = document.createElement('script'); s.src = at(name); s.onload = ok; s.onerror = function(){ s.remove(); no(lost(name)); }; document.head.append(s); }); }).then(function(){ drop([name]); }, function(e){ delete TAGS[name]; throw e; }); }
  // 이 브라우저에 아직 저장되지 않은 바이트(받아야 할 양). 저장된 것은 다시 받지 않는다
  async function kept(n, one){ try { return (await fetch(HOME + (one.parts ? n + '.0' : n), {cache: 'only-if-cached', mode: 'same-origin'})).ok; } catch (e) { return false; } }
  async function missing(names){ var l = await list(), sum = 0; for (var i = 0; i < names.length; i++) { var n = names[i], one = l[n]; if (!one || URLS[n] || await kept(n, one) || n === 'many.data' && l['many-h.data'] && await kept('many-h.data', l['many-h.data'])) continue; sum += one.size; } return sum; }
  // 앞으로 받을 파일들과 그 진행을 그릴 곳. names 가 없으면 그만 본다
  async function watch(names, draw){ if (!names) { PLAN = SEE = null; return; } var l = await list(), want = {}, total = 0; names.forEach(function(n){ if (l[n] && !want[n]) { want[n] = 1; total += l[n].size; } }); PLAN = {names: want, total: total, got: {}}; SEE = draw; names.forEach(function(n){ if (URLS[n] && l[n]) PLAN.got[n] = l[n].size; }); tell(); }
  // 받는 것을 모두 멈춘다. 다시 부르면 못 받은 것부터 받는다
  function stop(){ CUT.abort(); CUT = new AbortController(); PLAN = SEE = null; }
  window.DanceFiles = {home: HOME, need: need, data: data, at: at, drop: drop, script: script, missing: missing, had: had, watch: watch, stop: stop};
})();
