// 러브트리에 붙일 자리. 지금은 이 기기에 저장하고, 나중에는 이 파일만 바꾼다.
// 순간의 모양: {id, start, end, feel, memo, at, seat, songAt}
(function(){
  'use strict';
  var KEY = 'vip1633.';
  function get(k, d){ try { var v = JSON.parse(localStorage.getItem(KEY + k)); return v == null ? d : v; } catch (e) { return d; } }
  function set(k, v){ try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch (e) {} if ((k === 'moments' || k === 'seats') && window.VipKeep) VipKeep.soon(true); }
  var ch = null, subs = [];
  try { if ('BroadcastChannel' in window) ch = new BroadcastChannel('vip1633'); } catch (e) {}
  function tell(m){ try { if (ch) ch.postMessage(m); } catch (e) {} }
  if (ch) ch.onmessage = function(e){ var m = e.data || {}; subs.forEach(function(f){ try { f(m); } catch (x) {} }); };
  
  function api(m, d){ return fetch('/api/' + m, {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(d || {})}).then(function(r){ if (!r.ok) throw Error(String(r.status)); return r.json(); }); }
  var GLYPH = {'설렘': '하트', '웃음': '별', '뭉클': '물방울', '멋짐': '멋짐', '귀여움': '귀여움'}, chain = Promise.resolve();
  function keyOf(){ var a = crypto.getRandomValues(new Uint8Array(8)), s = ''; a.forEach(function(x){ s += String.fromCharCode(x); }); return btoa(s).slice(0, 11).replace(/\+/g, '-').replace(/\//g, '_'); }
  // m: {id, t(영상의 초), len, feel, memo, line, seat, tall} · tree: 트리 이름
  function toMoment(m, tree){ var t = Math.max(0, m.t), end = t + 8; if (m.len) end = Math.min(m.len, end); var st = Math.max(0, t - 4); if (end <= t) { t = Math.max(0, end - 1); st = Math.max(0, t - 4); } var text = (m.memo || '').trim(), r = function(x){ return Math.round(x * 10) / 10; };
    return {momentKey: keyOf(), id: m.id, start: r(st), hit: r(t), end: r(end), whole: false, out: false, note: (m.line || '').trim() || m.seat, memo: text, ticks: text ? [{line: 0, t: r(t)}] : [], shape: GLYPH[m.feel] || '', vertical: !!m.tall, videoTitle: ((m.title || tree) + ' ' + m.seat).slice(0, 64), at: Date.now()}; }
  function same(a, b){ return a.id === b.id && Math.abs(a.hit - b.hit) < 1.5; }
  function treeSave(tree, m){ var x = toMoment(m, tree); return Promise.resolve({guest: true, url: '/v51/', momentKey: x.momentKey}); return api('current').then(function(me){
      if (!me) { var d = null; try { d = JSON.parse(localStorage.getItem('lt72.draft')); } catch (e) {} if (!d || !Array.isArray(d.moments)) d = {name: tree, skin: 'auto', moments: [], looks: {}, loose: []}; var old = d.moments.filter(function(y){ return same(x, y); })[0]; if (!old) d.moments.push(x); localStorage.setItem('lt72.draft', JSON.stringify(d)); return {guest: true, url: '/new', momentKey: (old || x).momentKey}; }
      return api('list').then(function(l){ var t = l.filter(function(y){ return y.kind === 'basic' && !y.play && !y.copied && y.name === tree; })[0], old = t && t.moments.filter(function(y){ return same(x, y); })[0]; if (old) return {url: '/tree?t=' + t.key, had: true, key: t.key, momentKey: old.momentKey}; return (t ? api('add', {treeKey: t.key, moments: [x]}) : api('save', {tree: {name: tree, kind: 'basic', skin: 'auto', moments: [x]}, dare: '', visitor: '', from: ''})).then(function(r){ return {url: '/tree?t=' + r.key, key: r.key, momentKey: x.momentKey}; }); }); }); }
  // 담은 뒤에 쓴 한 줄을 그 순간에 적는다. saved = 내트리담기 가 돌려준 것
  function lineSave(saved, line){ line = (line || '').trim().slice(0, 44); if (!saved || !saved.momentKey || !line) return Promise.resolve(false);
    if (saved.guest) { try { var d = JSON.parse(localStorage.getItem('lt72.draft')); (d.moments || []).forEach(function(y){ if (y.momentKey === saved.momentKey) y.note = line; }); localStorage.setItem('lt72.draft', JSON.stringify(d)); return Promise.resolve(true); } catch (e) { return Promise.resolve(false); } }
    return api('change', {treeKey: saved.key, momentKey: saved.momentKey, change: {note: line}}).then(function(){ return true; }); }
  window.러브트리 = {
    // 한 번에 하나씩 차례로(빠르게 두 번 눌러도 트리가 둘 생기지 않게)
    내트리담기: function(tree, m){ return chain = chain.catch(function(){}).then(function(){ return treeSave(tree, m); }); },
    순간담기: function(m){ var a = get('moments', []); a.push(m); set('moments', a); tell({t: 'moment'}); return m; },
    순간들: function(){ return get('moments', []); },
    순간고치기: function(at, patch){ var a = get('moments', []); a.forEach(function(m){ if (m.at === at) Object.keys(patch).forEach(function(k){ m[k] = patch[k]; }); }); set('moments', a); tell({t: 'moment'}); },
    한줄바꾸기: function(saved, line){ return chain = chain.catch(function(){}).then(function(){ return lineSave(saved, line); }); },
    // 들어와 있는 사람(없으면 null). 별명을 그대로 쓴다
    나: function(){ return Promise.resolve(null); },
    순간지우기: function(at){ set('moments', get('moments', []).filter(function(m){ return m.at !== at; })); tell({t: 'moment'}); },
    트리심기: function(t){ var a = get('trees', []); a.push(t); set('trees', a); return t; },
    트리들: function(){ return get('trees', []); },
    // 오늘의 공연 기록(공연마다 가장 나중 것 하나). 홍보 그림의 'VIP 자리 표' 가 이것을 읽는다
    기록남기기: function(r){ var a = get('records', []).filter(function(x){ return x.key !== r.key; }); a.push(r); set('records', a.slice(-12)); return r; },
    기록들: function(){ return get('records', []); },
    메모쓰기: function(k, text){ var o = get('memos', {}); if (text) o[k] = text; else delete o[k]; set('memos', o); },
    메모읽기: function(k){ return get('memos', {})[k] || ''; },
    댓글보내기: function(c){ var a = get('talk', []); a.push(c); set('talk', a); tell({t: 'talk'}); return c; },
    댓글받기: function(fn){ if (fn) subs.push(function(m){ if (m.t === 'talk' || m.t === 'heart') fn(get('talk', [])); }); return get('talk', []); },
    댓글지우기: function(k){ set('talk', get('talk', []).filter(function(c){ return c.k !== k; })); tell({t: 'talk'}); },
    공감: function(k, who){ var a = get('talk', []), on = false; a.forEach(function(c){ if (c.k !== k) return; c.hearts = c.hearts || []; var i = c.hearts.indexOf(who); if (i < 0) { c.hearts.push(who); on = true; } else c.hearts.splice(i, 1); }); set('talk', a); tell({t: 'heart'}); return on; },
    공유: function(o){ try { if (navigator.share && matchMedia('(pointer: coarse)').matches) return navigator.share({title: o.title, text: o.text, url: o.url}).then(function(){ return 'shared'; }, function(){ return 'no'; }); } catch (e) {}
      try { return navigator.clipboard.writeText(o.url).then(function(){ return 'copied'; }, function(){ return 'no'; }); } catch (e) { return Promise.resolve('no'); } },
    공연장권하기: function(직캠들){ var n = {}; (직캠들 || []).forEach(function(x){ var k = x.날 + '|' + x.무대; n[k] = (n[k] || 0) + 1; }); return Object.keys(n).some(function(k){ return n[k] >= 3; }); }, // 같은 날 같은 무대의 직캠이 셋 이상일 때만
    창끼리: function(fn){ subs.push(fn); },
    알리기: tell,
    되나: function(){ return !!ch; }
  };
})();
