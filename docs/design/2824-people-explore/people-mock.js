// #2824 사람 중심 둘러보기 — 시안 전용 가짜 데이터와 그리기.
// 실제 회원·실제 사진·외부 요청이 없다. 아래 아이디·제목·문장은 모두 지어낸 것이다.
// 주소 뒤에 ?theme=garden 을 붙이면 정원, 없으면 밤 테마로 그린다.
(function(){
 var root=document.documentElement;
 var search=location.search||'';
 if(new URLSearchParams(search).get('theme')==='garden')root.setAttribute('data-lt-theme','garden');
 function el(tag,cls,text){var n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;}
 function link(file){return file+search;}
 function art(cls,hue){var a=el('span',cls);a.setAttribute('aria-hidden','true');var p=el('span','pe-art');p.setAttribute('data-tree',String(hue));a.appendChild(p);return a;}

 // 섞기 규칙 예시: 12장 가운데 1·4·7·10번째가 '새로 온 사람'(fresh)이다.
 var PEOPLE=[
  {h:'sol_archive',bio:'좋아하는 무대를 한 장씩 남겨요.',trees:1,fresh:true,rep:{t:'첫 직캠 모음',s:'처음 본 무대라 손이 떨렸는데, 그래서 더 좋았어요.',m:5,e:'설렘',d:'12월 17일',heart:3,c:1,hue:3}},
  {h:'haneul_garden',bio:'무대의 첫 소절을 모아요.',trees:4,follow:true,news:2,rep:{t:'봄 콘서트의 밤',s:'앙코르가 시작되던 순간, 객석이 전부 별빛이었어요.',m:12,e:'벅참',d:'12월 16일',heart:14,c:3,hue:1},more:[['첫 무대 모음',2],['라디오에서 만난 노래',4],['겨울 팬미팅 기록',5]]},
  {h:'mint-cassette',bio:'오래된 노래를 다시 듣는 중.',trees:3,follow:true,news:0,rep:{t:'새벽 플레이리스트',s:'잠이 안 오는 밤마다 한 곡씩 붙였어요.',m:9,e:'위로',d:'12월 16일',heart:8,c:2,hue:4},more:[['비 오는 날 모음',6],['카세트 시절',2]]},
  {h:'paper_moon',bio:'',trees:1,fresh:true,rep:{t:'여름 페스티벌 기록',s:'비가 왔는데 아무도 자리를 뜨지 않았어요.',m:6,e:'신남',d:'12월 15일',heart:2,c:0,hue:5}},
  {h:'dalbit07',bio:'응원봉의 계절을 기록합니다.',trees:6,follow:true,news:1,rep:{t:'응원봉의 계절',s:'같은 색 불빛이 한꺼번에 켜지던 순간.',m:21,e:'벅참',d:'12월 15일',heart:31,c:9,hue:2},more:[['연말 무대',1],['첫 콘서트',3],['버스킹 영상',6]]},
  {h:'quiet_orbit',bio:'말보다 노래가 편한 사람.',trees:2,rep:{t:'라이브 클립 서랍',s:'음원보다 숨소리가 들리는 쪽이 좋아요.',m:7,e:'뭉클',d:'12월 14일',heart:5,c:1,hue:6},more:[['커버곡 모음',4]]},
  {h:'bom-radio',bio:'라디오 사연처럼 적어 둡니다.',trees:2,fresh:true,rep:{t:'라디오에서 만난 노래',s:'퇴근길에 우연히 들은 한 소절에서 시작했어요.',m:4,e:'반가움',d:'12월 14일',heart:1,c:0,hue:1},more:[['출근길 한 곡',3]]},
  {h:'nabi_letters',bio:'편지 쓰듯 한마디씩.',trees:5,follow:true,news:0,rep:{t:'편지 같은 무대들',s:'가사가 꼭 나한테 하는 말 같던 날들.',m:16,e:'위로',d:'12월 13일',heart:19,c:6,hue:5},more:[['봄 노래',2],['겨울 노래',4],['앙코르 모음',1]]},
  {h:'stage_left',bio:'무대 왼쪽 자리 전문.',trees:3,rep:{t:'소극장 일기',s:'숨소리까지 들리는 거리에서 본 공연들.',m:10,e:'설렘',d:'12월 12일',heart:7,c:2,hue:3},more:[['버스킹 지도',6],['공연 뒤 사진',2]]},
  {h:'first_snow',bio:'',trees:1,fresh:true,rep:{t:'첫눈 오는 날 본 무대',s:'눈 때문에 늦었는데 딱 첫 곡에 들어갔어요.',m:3,e:'신남',d:'12월 12일',heart:2,c:1,hue:4}},
  {h:'cloud_bench',bio:'천천히 모으는 사람.',trees:2,follow:true,news:0,rep:{t:'천천히 듣는 앨범',s:'한 달에 한 곡씩만 붙이기로 했어요.',m:8,e:'평온',d:'12월 11일',heart:6,c:0,hue:6},more:[['산책 노래',5]]},
  {h:'echo_room',bio:'합창 파트를 좋아해요.',trees:4,rep:{t:'떼창이 좋았던 순간',s:'객석 소리가 무대보다 컸던 날.',m:14,e:'벅참',d:'12월 10일',heart:11,c:4,hue:2},more:[['합창 모음',1],['앙코르 기록',3],['연습 영상',5]]}
 ];
 var ME=PEOPLE[1];

 function topRow(scope){
  var top=el('div','pe-top');
  var tabs=el('div','pe-tabs');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','둘러보기 보기');
  [['트리',true],['순간',false]].forEach(function(x){var b=el('button','pe-btn',x[0]);b.type='button';b.setAttribute('role','tab');b.setAttribute('aria-selected',String(x[1]));tabs.appendChild(b);});
  var picker=el('div','pe-picker');picker.setAttribute('role','group');picker.setAttribute('aria-label','카드 보기 고르기');
  ['썸네일','트리','서재','보드','지도'].forEach(function(name,i){var b=el('button','pe-btn',name);b.type='button';b.setAttribute('aria-pressed',String(i===0));picker.appendChild(b);});
  var find=el('label','pe-search');var input=el('input');input.type='search';input.placeholder='가수·노래·무대 찾기';input.setAttribute('aria-label','가수·노래·무대 찾기');find.appendChild(input);
  var sort=el('button','pe-btn','최신 ▾');sort.type='button';sort.setAttribute('aria-label','정렬: 최신');
  top.append(tabs,picker,find,sort);
  var scopes=el('nav','pe-scopes');scopes.setAttribute('aria-label','범위');
  [['전체','explore-people.html','all'],['팔로우','explore-follow.html','follow']].forEach(function(x){var a=el('a','pe-btn',x[0]);a.href=link(x[1]);if(x[2]===scope)a.setAttribute('aria-current','true');scopes.appendChild(a);});
  return [top,scopes];
 }
 function followStrip(){
  var box=el('section','pe-follow-strip');box.setAttribute('aria-labelledby','pe-follow-title');
  var following=PEOPLE.filter(function(p){return p.follow;});
  var title=el('h2','pe-follow-title','팔로우한 사람들');title.id='pe-follow-title';title.appendChild(el('span','',String(following.length)));
  var list=el('ul','pe-follow-list');
  following.forEach(function(p){
   var li=el('li'),a=el('a','pe-chip');a.href=link('profile.html');
   a.append(el('span','pe-avatar',p.h.slice(0,1)),el('span','','@'+p.h));
   if(p.news){var dot=el('span','pe-dot');dot.setAttribute('role','img');dot.setAttribute('aria-label','새 순간 '+p.news+'개');a.appendChild(dot);}
   li.appendChild(a);list.appendChild(li);
  });
  var more=el('a','pe-btn','모아 보기');more.href=link('explore-follow.html');
  box.append(title,list,more);
  return box;
 }
 function personCard(p){
  var slot=el('div','pe-slot');if(p.trees>1)slot.setAttribute('data-more',String(p.trees-1));
  var card=el('div','community-card community-card-split pe-person-card');
  var open=el('button','community-card-open');open.type='button';open.setAttribute('aria-label',p.rep.t+'. 순간 '+p.rep.m+'개. @'+p.h+'의 대표 트리');
  var cover=el('div','community-cover');
  var a=el('span','pe-art');a.setAttribute('data-tree',String(p.rep.hue));a.setAttribute('aria-hidden','true');cover.appendChild(a);
  if(p.fresh)cover.appendChild(el('span','pe-fresh','새로 온 사람'));
  var badges=el('span','community-cover-badges');badges.appendChild(el('span','community-cover-badge community-count','순간 '+p.rep.m+'개'));cover.appendChild(badges);
  var title=el('h3','community-card-title',p.rep.t);
  var row=el('a','community-card-owner community-card-handle community-card-handle-link pe-person-row');row.href=link('profile.html');
  row.setAttribute('aria-label','@'+p.h+' 프로필 보기'+(p.trees>1?', 공개 트리 '+p.trees+'개':''));
  row.append(el('span','pe-avatar',p.h.slice(0,1)),el('span','pe-person-name','@'+p.h));
  if(p.trees>1)row.appendChild(el('span','pe-person-more','트리 '+p.trees+'개'));
  var story=el('p','community-card-moment community-card-story',p.rep.s);
  var foot=el('div','community-card-meta community-card-footer');
  var left=el('span','community-card-footer-left');left.append(el('span','community-card-emotion',p.rep.e),el('span','community-card-date',p.rep.d));
  var counts=el('span','community-card-counts pe-counts');counts.append(el('span','','♥ '+p.rep.heart),el('span','','댓글 '+p.rep.c));
  foot.append(left,counts);
  card.append(open,cover,title,row,story,foot);
  slot.appendChild(card);
  return slot;
 }
 function mockNote(text){return el('p','pe-mock-note',text||'시안 · 가짜 데이터 · #2824 사람 중심 둘러보기');}

 function drawExplore(panel){
  var wrap=el('div','pe-wrap');
  topRow('all').forEach(function(n){wrap.appendChild(n);});
  wrap.appendChild(followStrip());
  wrap.appendChild(el('p','pe-note','※ 한 사람은 대표 트리 한 장으로 보여요. 다른 공개 트리는 사람 줄을 누르면 볼 수 있어요.'));
  var list=el('section');list.id='community-list';list.setAttribute('aria-label','사람별 대표 트리');
  PEOPLE.forEach(function(p){list.appendChild(personCard(p));});
  var moreRow=el('div','pe-more-row');var more=el('button','pe-btn','다음 사람 보기');more.type='button';moreRow.appendChild(more);
  wrap.append(list,moreRow,mockNote());
  panel.appendChild(wrap);
 }
 function drawFollow(panel){
  var wrap=el('div','pe-wrap');
  topRow('follow').forEach(function(n){wrap.appendChild(n);});
  wrap.appendChild(el('p','pe-note','※ 팔로우한 사람은 나만 볼 수 있어요. 상대에게 알림이 가지 않고, 팔로워 수도 어디에도 보이지 않아요.'));
  var following=PEOPLE.filter(function(p){return p.follow;});
  var head=el('h2','pe-section-title','팔로우한 사람 '+following.length+'명');
  var people=el('ul','pe-people');
  following.forEach(function(p){
   var li=el('li','pe-person');
   var id=el('div','pe-person-id');
   var handle=el('a','pe-person-handle','@'+p.h);handle.href=link('profile.html');
   if(p.news)handle.appendChild(el('span','pe-person-new','새 순간 '+p.news));
   id.appendChild(handle);
   if(p.bio)id.appendChild(el('p','pe-person-bio',p.bio));
   var btn=el('button','pe-btn','팔로우 중');btn.type='button';btn.setAttribute('aria-pressed','true');btn.setAttribute('aria-label','@'+p.h+' 팔로우 끊기');
   var trees=el('div','pe-person-trees');
   [[p.rep.t,p.rep.hue]].concat(p.more||[]).slice(0,4).forEach(function(tr){
    var m=el('a','pe-mini');m.href=link('profile.html');
    m.append(art('pe-mini-art',tr[1]),el('span','pe-mini-title',tr[0]));
    trees.appendChild(m);
   });
   li.append(el('span','pe-avatar',p.h.slice(0,1)),id,btn,trees);
   people.appendChild(li);
  });
  var head2=el('h2','pe-section-title','팔로우한 사람들의 대표 트리');
  var list=el('section');list.id='community-list';
  following.slice(0,4).forEach(function(p){list.appendChild(personCard(p));});
  wrap.append(head,people,head2,list,mockNote());
  panel.appendChild(wrap);
 }
 function drawProfile(panel){
  var p=ME,page=el('div','person-page');
  var top=el('div','person-top');var back=el('button','person-back','←');back.type='button';back.setAttribute('aria-label','뒤로');top.appendChild(back);
  var head=el('header','person-head');
  var avatar=el('span','person-avatar',p.h.slice(0,1));avatar.setAttribute('aria-hidden','true');
  var names=el('div','person-names');
  var h1=el('h1','person-handle','@'+p.h);h1.id='person-title';
  var summary=el('p','person-summary');
  ['공개 트리 '+p.trees+'개','순간 38개','마지막 순간 12월 16일'].forEach(function(t,i){if(i)summary.append(' · ');summary.appendChild(el('span','person-fact',t));});
  names.append(h1,summary,el('p','person-intro pe-bio',p.bio));
  var act=el('div','person-act'),actions=el('div','person-actions');
  var follow=el('button','person-follow','팔로우');follow.type='button';
  var copy=el('button','person-copy','주소 복사');copy.type='button';
  var visit=el('a','primary person-visit','방문하기');visit.href='#';
  actions.append(follow,copy,visit);act.appendChild(actions);
  head.append(avatar,names,act);

  var rep=el('section','person-section pe-rep');rep.setAttribute('aria-labelledby','pe-rep-title');
  var repTitle=el('h2','person-section-title','대표 트리');repTitle.id='pe-rep-title';
  var repCard=el('a','pe-rep-card');repCard.href='#';
  var repText=el('span','pe-rep-text');
  repText.append(el('span','pe-rep-label','@'+p.h+' 님이 고른 대표 트리'),el('span','pe-rep-title',p.rep.t),el('span','pe-rep-story',p.rep.s),el('span','pe-rep-meta','순간 '+p.rep.m+'개 · '+p.rep.e+' · '+p.rep.d));
  repCard.append(art('pe-rep-art',p.rep.hue),repText);
  rep.append(repTitle,repCard);

  var trees=el('section','person-section person-trees');trees.setAttribute('aria-labelledby','person-trees-title');
  var tt=el('h2','person-section-title','다른 공개 트리');tt.id='person-trees-title';tt.appendChild(el('span','person-section-count',String(p.more.length)));
  var tl=el('ul','person-tree-list');
  p.more.forEach(function(tr,i){
   var li=el('li','person-tree'),a=el('a','person-tree-link');a.href='#';
   var thumb=art('person-tree-thumb',tr[1]);thumb.appendChild(el('span','person-badge','순간 '+[9,11,6][i]+'개'));
   a.append(thumb,el('span','person-tree-title',tr[0]),el('span','person-tree-meta','마지막 순간 12월 '+[14,9,2][i]+'일'));
   li.appendChild(a);tl.appendChild(li);
  });
  trees.append(tt,tl);

  var moments=el('section','person-section person-moments');moments.setAttribute('aria-labelledby','person-moments-title');
  var mt=el('h2','person-section-title','최근 순간');mt.id='person-moments-title';
  var ml=el('ul','person-moment-list');
  [['앙코르 첫 소절',1,'봄 콘서트의 밤','12월 16일'],['객석이 별빛이던 순간',1,'봄 콘서트의 밤','12월 16일'],['라디오 공개 방송',4,'라디오에서 만난 노래','12월 14일'],['처음 본 무대',2,'첫 무대 모음','12월 9일'],['팬미팅 마지막 인사',5,'겨울 팬미팅 기록','12월 2일'],['리허설 영상',1,'봄 콘서트의 밤','11월 28일']].forEach(function(m){
   var li=el('li','person-moment-item'),a=el('a','person-moment');a.href='#';
   var meta=el('span','person-moment-meta');var dot=el('span','person-dot');dot.setAttribute('data-tree',String(m[1]));dot.setAttribute('aria-hidden','true');
   meta.append(dot,el('span','person-meta-text',m[2]+' · '+m[3]));
   a.append(art('person-moment-art',m[1]),el('span','person-moment-title',m[0]),meta);
   li.appendChild(a);ml.appendChild(li);
  });
  moments.append(mt,ml);
  page.append(top,head,rep,trees,moments,mockNote());
  panel.appendChild(page);
 }

 document.addEventListener('DOMContentLoaded',function(){
  var screen=root.getAttribute('data-pe-screen');
  var panel=document.querySelector('.pe-panel');
  if(!panel)return;
  if(screen==='explore')drawExplore(panel);
  else if(screen==='follow')drawFollow(panel);
  else if(screen==='profile')drawProfile(panel);
  root.setAttribute('data-pe-ready','1');
 });
})();
