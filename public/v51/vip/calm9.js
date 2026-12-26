
(function(){
  'use strict';
  var seat = document.getElementById('seat'), t = 0, on = false; if (!seat || document.documentElement.classList.contains('tour')) return;
  var small = matchMedia('(max-width:900px) and (orientation:portrait)');
  function show(ms){ clearTimeout(t); seat.classList.add('cheer9'); t = setTimeout(hide, ms || 6000); }
  function hide(){ var f = document.getElementById('pitF'), a = document.activeElement; if (f && a && f.contains(a) && a.tagName === 'INPUT' || document.querySelector('#pitF [aria-expanded="true"]')) { t = setTimeout(hide, 3000); return; } seat.classList.remove('cheer9'); }
  new MutationObserver(function(){ var c = seat.classList.contains('chat'); if (c === on) return; on = c; if (c && small.matches) show(7000); }).observe(seat, {attributes: true, attributeFilter: ['class']});
  seat.addEventListener('pointerdown', function(e){ if (small.matches && e.target.closest && e.target.closest('#pit')) show(); }, true);
  seat.addEventListener('input', function(e){ if (e.target.closest('#pitF')) show(9000); });
})();
