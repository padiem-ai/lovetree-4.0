
// 유튜브의 공개된 길(oembed)에 제목과 채널만 물어본다. 영상은 받지 않는다. 화면까지 보고 가리는 것은 아니다.
// 답: ok 바로 앉는다 / ask 제목만으로는 모른다, 본인에게 묻는다 / no 이 공연이 아니다, 붙이지 않는다
(function(){
  'use strict';
  var WHO = {'에이티즈': ['에이티즈', 'ateez'], '방탄소년단': ['방탄', 'bts', 'bangtan'], '스트레이 키즈': ['스트레이키즈', '스트레이 키즈', '스키즈', 'stray kids', 'straykids', 'skz'], '세븐틴': ['세븐틴', 'seventeen', 'svt'], '라이즈': ['라이즈', 'riize'], '에스파': ['에스파', 'aespa'],
    '아이브': ['아이브', 'ive'], '아일릿': ['아일릿', 'illit'], '르세라핌': ['르세라핌', 'le sserafim', 'lesserafim'], '뉴진스': ['뉴진스', 'newjeans'], '블랙핑크': ['블랙핑크', 'blackpink'], '트와이스': ['트와이스', 'twice'], '엔하이픈': ['엔하이픈', 'enhypen'], '투모로우바이투게더': ['투모로우바이투게더', '투바투', 'txt', 'tomorrow x together'], '코르티스': ['코르티스', 'cortis'], '제로베이스원': ['제로베이스원', 'zerobaseone', 'zb1'], '엔시티': ['엔시티', 'nct'], '있지': ['itzy'], '베이비몬스터': ['베이비몬스터', '베몬', 'babymonster'], '보이넥스트도어': ['보이넥스트도어', 'boynextdoor'], '투어스': ['투어스', 'tws'], '캣츠아이': ['캣츠아이', 'katseye'], '아이들': ['여자아이들', '아이들', 'i-dle', 'gidle', 'g i-dle'], '레드벨벳': ['레드벨벳', 'red velvet'], '엑소': ['엑소', 'exo'], '몬스타엑스': ['몬스타엑스', 'monsta x'], '키스오브라이프': ['키스오브라이프', 'kiss of life']};
  var SONG = {'UP': ['up'], 'KISS N TELL': ['kiss n tell', "kiss 'n' tell", 'kiss and tell', 'kiss & tell'], '작은 것들을 위한 시': ['작은 것들을 위한 시', '작은것들을위한시', 'boy with luv'], '神메뉴': ['神메뉴', '신메뉴', "god's menu", 'gods menu'], 'MAESTRO': ['maestro', '마에스트로'], 'Get A Guitar': ['get a guitar', '겟 어 기타'], 'Supernova': ['supernova', '슈퍼노바'], 'BOUNCY': ['bouncy', '바운시']};
  var SOLO = {'카리나': ['카리나', 'karina']};
  // 직캠이 아닌 것
  var NOT = /cover|커버|reaction|리액션|tutorial|튜토리얼|mirrored|거울\s?모드|따라\s?추|배우기|karaoke|노래방|가사|lyric|official\s?(mv|m\/v)|뮤직비디오|teaser|티저/i;
  var clean = function(t){ return ' ' + String(t || '').normalize('NFKC').toLowerCase().replace(/[’‘`´]/g, "'").replace(/close[\s-]?up/g, ' ').replace(/[^\p{L}\p{N}'&]+/gu, ' ') + ' '; };
  // 영어는 낱말째로(ive 가 live 에 걸리지 않게), 한글은 붙여 쓴 것도
  var has = function(t, l){ return l.some(function(w){ w = w.toLowerCase().replace(/[-]/g, ' '); return /[가-힣神]/.test(w) ? t.replace(/ /g, '').indexOf(w.replace(/ /g, '')) >= 0 : t.indexOf(' ' + w + ' ') >= 0 || new RegExp("(^|[^a-z0-9'])" + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + "($|[^a-z0-9'])").test(t); }); };
  function dayOf(t){ var m = String(t).match(/(?:^|[^\d])((?:20)?\d\d)\s?[.\-\/년]\s?(\d{1,2})\s?[.\-\/월]\s?(\d{1,2})(?!\d)/) || String(t).match(/(?:^|[^\d])((?:20)?[0-3]\d)([01]\d)([0-3]\d)(?!\d)/); if (!m) return ''; var y = +m[1], a = +m[2], d = +m[3]; if (y < 100) y += 2000; return a < 1 || a > 12 || d < 1 || d > 31 || y < 2005 || y > 2040 ? '' : y + '-' + ('0' + a).slice(-2) + '-' + ('0' + d).slice(-2); }
  function judge(show, v){
    var t = clean(v.title), who = SOLO[show.who] || WHO[show.who] || [show.who], song = SONG[show.song] || [show.song], mine = has(t, who), other = Object.keys(WHO).filter(function(k){ return k !== show.who && !(show.who === '카리나' && k === '에스파') && has(t, WHO[k]); })[0], day = dayOf(v.title), on = String(show.day || '').replace(/\D+/g, '-');
    if (!mine && other) return {a: 'no', why: other + ' 영상 같아. 여기는 ' + show.who + ' 공연이야.'};
    if (NOT.test(v.title)) return {a: 'no', why: '직캠이 아닌 것 같아. 이 공연을 찍은 직캠만 붙일 수 있어.'};
    if (mine && !has(t, song)) { var o = Object.keys(SONG).filter(function(k){ return k !== show.song && k !== 'UP' && has(t, SONG[k]); })[0]; return o ? {a: 'no', why: '「' + o + '」 영상 같아. 여기는 「' + show.song + '」 공연이야.'} : {a: 'ask', why: '제목에 「' + show.song + '」가 없어. 다른 노래면 자리를 바꿀 때 노래가 안 이어져.'}; }
    if (mine && day && on && Math.abs(new Date(day) - new Date(on)) > 36 * 36e5) return {a: 'ask', why: '날짜가 달라 보여 (' + day.replace(/-/g, '.') + '). 이 공연은 ' + on.replace(/-/g, '.') + '이야.'};
    if (mine) return {a: 'ok', why: ''};
    return {a: 'ask', why: '제목에 ' + show.who + ' 이름이 없어서 맞는지 모르겠어.'};
  }
  function ask(id){ var c = new AbortController(), t = setTimeout(function(){ c.abort(); }, 7000);
    return fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id), {credentials: 'omit', signal: c.signal}).then(function(r){ clearTimeout(t); if (!r.ok) return {bad: r.status === 401 || r.status === 403 ? '다른 곳에서는 틀 수 없게 해 둔 영상이야.' : '없거나 볼 수 없는 영상이야. 주소를 다시 봐 줘.'}; return r.json().then(function(j){ return {title: j.title || '', by: j.author_name || ''}; }); }, function(){ clearTimeout(t); return {bad: '지금은 영상을 확인할 수 없어. 잠시 뒤에 다시 해 줘.'}; }); }
  window.SeatCheck = {judge: judge, ask: ask, dayOf: dayOf};
})();
