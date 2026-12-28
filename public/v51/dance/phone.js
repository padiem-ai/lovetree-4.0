// 폰에서는 보는 것이 먼저, 단추는 부를 때만
// 아래에는 멈춤 · 막대와 칸 여섯만 둔다. 칸을 누르면 그것만 올라오고, 다시 누르거나 무대를 누르면 내려간다. 추는 동안 3.5초 뒤 저절로 사라진다.
(function(){'use strict';
  var $ = function(i){ return document.getElementById(i); }, B = document.body, mq = matchMedia('(max-width:759px),(max-height:500px) and (pointer:coarse)'), bot = $('bottom'), sheet = '', T = 0, nav = document.createElement('nav');
  var I = {view: '<path d="M3 12s3.500-6.500 9-6.500S21 12 21 12s-3.500 6.500-9 6.500S3 12 3 12z"/><circle cx="12" cy="12" r="2.600"/>', dance: '<circle cx="13" cy="4.500" r="2"/><path d="M5 9l5-1 4 3 5-2M12 11l-2 4 3 3v4M10 15l-4 5"/>', stage: '<rect x="3.500" y="5" width="17" height="14" rx="2.500"/><path d="M4 16l4.500-4.500 4 4 2.500-2.500 5 5"/>', lamp: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 1 3.500 10.900V15h-7v-1.100A6 6 0 0 1 12 3z"/>', who: '<circle cx="12" cy="8" r="3.600"/><path d="M5 20c.6-4 3.400-6 7-6s6.400 2 7 6"/>', more: '<path d="M12 4v11M7.500 10.500L12 15l4.500-4.500M5 20h14"/>'};
  nav.id = 'tabs'; nav.setAttribute('aria-label', VW('tabs'));
  [['view', VW('tab_view')], ['dance', VW('tab_dance')], ['stage', VW('stageO')], ['lamp', VW('tab_lamp')], ['who', VW('tab_who')], ['more', VW('tab_more')]].forEach(function(q){ var b = document.createElement('button'); b.type = 'button'; b.dataset.t = q[0]; b.setAttribute('aria-expanded', 'false'); b.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + I[q[0]] + '</svg><span>' + q[1] + '</span>'; b.onclick = function(){ open(sheet === q[0] ? '' : q[0]); }; nav.append(b); });
  bot.append(nav);
  var playing = function(){ return $('play').getAttribute('aria-label') === VW('pause'); }, busy = function(){ return B.matches('.deco') || !!document.querySelector('#friends:not([hidden]),.g11'); };
  function stages(on){ if ($('stageP').hidden === on) $('stageO').onclick.call($('stageO')); }
  function open(k){ if (!mq.matches) return; if (sheet && !k || k !== sheet) $('friends').hidden = true; sheet = k; B.dataset.sheet = k; stages(k === 'stage' || k === 'lamp'); nav.querySelectorAll('button').forEach(function(b){ b.setAttribute('aria-expanded', b.dataset.t === k); }); $('lampNo').hidden = k !== 'lamp' || !$('lampP').hidden; room(); wake(); }
  // 서랍이 올라온 만큼 춤추는 사람을 위로 올리고 조금 멀리서 본다
  function room(){ var f = $('friends'), h = !mq.matches ? 0 : !f.hidden ? f.offsetHeight - 40 : sheet ? Math.max(0, bot.offsetHeight - 146) : 0; window.PH9 = Math.min(.24, h / innerHeight * .5); window.PZ9 = 1 - Math.min(.34, h / innerHeight * .8); }
  window.PH9 = 0; window.PZ9 = 1;
  function wake(){ clearTimeout(T); B.classList.remove('quiet9'); if (mq.matches) T = setTimeout(rest, 3500); }
  function rest(){ if (!mq.matches) return; if (sheet || !playing() || busy() || bot.contains(document.activeElement) && document.activeElement.matches('input')) { T = setTimeout(rest, 1500); return; } B.classList.add('quiet9'); }
  var no = document.createElement('p'); no.id = 'lampNo'; no.hidden = true; /* 조명 칸을 열기 전에는 보이지 않는다 */ no.textContent = VW('lampNo'); bot.insertBefore(no, $('lampP'));
  var d = null, cv = $('cv'); cv.addEventListener('pointerdown', function(e){ d = d ? 'two' : [e.clientX, e.clientY, performance.now(), B.classList.contains('quiet9'), !$('friends').hidden]; }, true);
  addEventListener('pointerup', function(e){ var a = d; d = null; if (!mq.matches || !a || a === 'two' || e.target !== cv || Math.hypot(e.clientX - a[0], e.clientY - a[1]) > 9 || performance.now() - a[2] > 450) { if (a && a !== 'two' && mq.matches && a[3] === false) wake(); return; } if (sheet) { open(''); return; } if (a[3]) wake(); else if (playing() && !busy()) { clearTimeout(T); B.classList.add('quiet9'); } }, true);
  bot.addEventListener('pointerdown', wake, true); bot.addEventListener('input', wake, true); document.querySelector('header').addEventListener('pointerdown', wake, true); addEventListener('keydown', function(e){ if (e.key === 'Escape' && sheet) { open(''); } wake(); });
  if (window.ResizeObserver) new ResizeObserver(room).observe(bot); new MutationObserver(room).observe($('friends'), {attributes: true, attributeFilter: ['hidden']}); mq.addEventListener('change', function(){ sheet = ''; B.dataset.sheet = ''; B.classList.remove('quiet9'); room(); wake(); }); B.dataset.sheet = ''; wake();
})();
