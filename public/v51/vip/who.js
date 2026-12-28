'use strict';
//   영상 위에 얹지 않는다. ⋯ 칸이 열리면 재생기가 그만큼 비켜난다.
(function(){
  if (document.documentElement.classList.contains('tour')) return;
  var side = document.getElementById('side'), tools = document.getElementById('tools'), seat = document.getElementById('seat'); if (!side || !tools || !window.VIP9 || !window.Know) return;
  // 자리 이름이 사람인 것
  var STAR = /^(손흥민|박지성|이강인|지루|파케타|로저스|폴 조지|커리|카이리|르브론|이궈달라|카와이|릴라드|페이커|coldzera)$/;
  var NOT = /^(축구|야구|농구|골프|격투기|미식축구|배드민턴|마라톤|서핑|낚시|주방|조종석|드럼|팬들|두 바퀴|눈과 파도|스키|보드|해설|스트리머|게임.*|소방 훈련|대표팀)$/;
  var btn = tools.querySelector('#tSync').cloneNode(true); btn.id = 'tWho'; btn.hidden = false; btn.setAttribute('aria-label', VW('whon1')); btn.querySelector('svg').innerHTML = '<circle cx="12" cy="12" r="8.800"/><path d="M9.600 9.700c.100-1.500 1.100-2.400 2.500-2.400s2.400.900 2.400 2.200c0 1.800-2.400 2-2.400 3.900M12.100 16.600v.100"/>'; btn.lastElementChild.textContent = VW('whon2');
  tools.insertBefore(btn, tools.firstChild);
  var pane = document.createElement('div'); pane.id = 'pWho'; pane.className = 'pane'; side.appendChild(pane);
  var names = function(w){ if (!w) return []; var l = w.sport ? String(w.who).split(' · ').concat(STAR.test(w.seat) ? w.seat : []) : [].concat(w.seat || [], w.who); return l.map(function(n){ return n.trim(); }).filter(function(n, i, a){ return n && !NOT.test(n) && a.indexOf(n) === i; }); };
  function show(follow){ var w = VIP9(); if (!w || w.blind) { pane.replaceChildren(); return; } var x = document.createElement('button'), h = document.createElement('div'); x.className = 'btn sm x9'; x.type = 'button'; x.textContent = '✕'; x.setAttribute('aria-label', VW('who4')); x.title = VW('who4'); x.onclick = function(){ VIP9.open(''); }; pane.replaceChildren(x, h);
    var q9 = document.querySelector('#seat .ttl b'); Know.panel(h, {all: true, follow: !!follow, q: w.sport && w.ask || !follow && q9 && q9.dataset.q || '', id: w.v, t: w.t, f: w.f, name: [w.who, w.song, w.seat].filter(Boolean).join(' '), who: names(w).map(function(n){ return {n: n, team: w.sport ? '' : w.group, sport: w.sport}; })}); }
  btn.onclick = function(){ if (seat.dataset.open === 'who') { VIP9.open('tools'); return; } VIP9.open('who'); show();
    // 켜 두면 다음 영상도 이어서 나온다. 처음 두 번만 말한다
    var n = 0; try { n = +localStorage.getItem('lt72.whoTip') || 0; if (n < 2) localStorage.setItem('lt72.whoTip', n + 1); } catch (e) {} if (n < 2 && window.VIPL9) setTimeout(function(){ if (seat.dataset.open === 'who') VIPL9.tip(VW('who5'), 4600); }, 900); };
  // 다른 사람 앞으로 옮기면 그 영상으로 바뀐다
  var was = ''; new MutationObserver(function(){ var o = seat.dataset.open, w = VIP9(), k = w && w.v || ''; btn.setAttribute('aria-expanded', o === 'who' ? 'true' : 'false'); if (o === 'who' && k !== was && was) show(true); was = k; }).observe(seat, {attributes: true, attributeFilter: ['data-open', 'data-el']});
})();