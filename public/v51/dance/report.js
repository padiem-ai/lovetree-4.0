// 남에게 받은 춤의 [신고](#3404). 창의 모양(/v51/safe.css)과 글은 5.1 의 신고 창(/v51/safe.js 의 까닭 고르기)과 같다. 그 창은 트리 화면에 묶여 있어 여기서 같은 모양으로 연다.
//   누를 때 받는다. 신고한 사람에게는 서버가 그 춤을 더 주지 않는다.
(function(){
  'use strict';
  var WHY = [['hate', 'rpHate'], ['sexual', 'rpSexual'], ['privacy', 'rpPrivacy'], ['spam', 'rpSpam'], ['copyright', 'rpCopy'], ['other', 'rpOther']], d = null;
  var el = function(tag, cls, text){ var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  var button = function(cls, text, run){ var b = el('button', cls, text); b.type = 'button'; b.onclick = run; return b; };
  // done: 신고가 접수됐을 때
  window.DanceReport = function(id, done){
    if (!d) { var css = el('link'); css.rel = 'stylesheet'; css.href = '/v51/safe.css'; document.head.append(css); d = el('dialog'); d.id = 'safe'; d.onclick = function(e){ if (e.target === d) d.close(); }; d.addEventListener('keydown', function(e){ e.stopPropagation(); }); document.body.append(d); }
    var head = el('header'), box = el('div', 'sfBody'), x = button('mnX', '✕', function(){ d.close(); }); x.setAttribute('aria-label', VW('close')); head.append(el('h2', '', VW('rpTitle')), x); d.replaceChildren(head, box);
    if (!DanceMember.id) { box.append(el('p', 'sfSay', VW('rpLogin')), button('yes sfGo big', VW('rpLoginGo'), function(){ location.href = '/auth/login?next=' + encodeURIComponent('/v51/dance/?d=' + id); })); d.showModal(); return; }
    var pick = '', list = el('div', 'sfWhy'), input = el('input', 'sfDetail'), go = button('yes sfGo big', VW('rpTitle'), send);
    input.type = 'text'; input.maxLength = 400; input.placeholder = VW('rpHint'); input.setAttribute('aria-label', VW('rpHint')); input.hidden = true;
    var sync = function(){ go.disabled = !pick || pick === 'other' && !input.value.trim(); }; input.oninput = sync;
    list.append.apply(list, WHY.map(function(w){ var b = button('', VW(w[1]), function(){ pick = w[0]; input.hidden = pick !== 'other'; if (!input.hidden) input.focus(); list.querySelectorAll('button').forEach(function(o){ o.setAttribute('aria-pressed', o === b); }); sync(); }); b.setAttribute('aria-pressed', 'false'); return b; }));
    async function send(){ go.disabled = true; try { await Send.report(id, pick, pick === 'other' ? input.value.trim() : ''); } catch (e) { say(e.say || VW('rpFail')); sync(); return; } d.close(); done(); }
    var say = function(text){ var s = box.querySelector('.sfSay'); s.textContent = text; };
    box.append(el('p', 'sfSay', VW('rpWhy')), list, input, go); sync(); d.showModal();
  };
})();
