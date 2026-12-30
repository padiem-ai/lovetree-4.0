// #3063: 러브트리 5.1 의 놀이 — 메뉴와 같은 이름, 첫 판의 규칙 한 줄, 분류 그림 상자, '뭐야, 이 사람?'의 목록.
// 5.1 만의 것은 놀이판(arcade.js)의 hooks 에 끼운다.
import {hooks,MENU,MENU_NAME,stamp} from './arcade.js';
import {PW,nameKey} from './play-words.js';
import {esc} from '/v5/limone/views/kit.js';
import {keeper,mood,lemon} from './pals51.js';
import {sheet} from '/v5/limone/shapes.js';
const css=await sheet('/v51/limone/plays51.css'),ko=Lang.now==='ko';
const shown=new Set(MENU.flatMap(([, ,ids])=>ids));
// 한국어 사전에만 있는 말은 한국어 화면에서만 쓴다(다른 말에서는 전에 있던 이름 그대로).
hooks.name=id=>{const key=nameKey(id,MENU_NAME,ko);return key?T(key):''};
hooks.shown=id=>shown.has(id);
// 규칙 한 줄: 한 판의 첫 장면에만. 장면이 넘어가면(before 가 바뀌면) 나오지 않는다.
const RULED=['first','cup','kin','binge','yeo','laugh','v','past','stop','relay','talk'];
hooks.rule=(r,before)=>{
 if(!ko||!r||!RULED.includes(r.id)||r.tipped)return '';      // 러비톡의 방에는 차례마다의 안내가 따로 있다
 r.opening??=before;
 if(r.opening!==before)return '';
 if(r.pack&&!r.pack.byHand)return globalThis.Packs51?.rule(r.pack.p)||'';      // #3180 편은 규칙이 다르다
 if(r.id==='cup')return PW('cupRule');
 return T(`playRule.${r.id}`,T('fewN').split('|')[(r.rows||[]).length]||(r.rows||[]).length)
};

// ---------- 뭐야, 이 사람? ----------
// 목록: 러비들이 공개로 올린 발견(서버 기록)과, 이름과 소개를 아는 사람 가운데 볼 때마다 여덟 명(faces51.mjs). 이름은 [누군지 보기]에서만 나온다.
// 소개가 한국어뿐이라 다른 말에서는, 그리고 자료를 못 받았을 때는 아래 여섯을 쓴다.
const PICKS=[
 {"id":"cnhel_I3UcI","start":53.7,"end":61.7,"hit":57.7,"note":"","videoTitle":"[입덕직캠] 아일릿 원희 직캠 4K 'Magnetic' (ILLIT WONHEE FanCam) | ILLIT"},
 {"people":["v"],"id":"gdZLi9oWNZg","start":152.6,"end":160.6,"hit":154.6,"note":"","videoTitle":"BTS (방탄소년단) 'Dynamite' Official MV"},
 {"id":"w5XxXWJrARU","start":193.2,"end":201.2,"hit":195.2,"note":"","videoTitle":"[입덕직캠] 방탄소년단 정국 직캠 4K ‘작은 것들을 위한 시 (Boy With Luv)’ (BTS JUNGKOOK FanCam) | @MCOU"},
 {"id":"6af1dAc9rXo","start":64.7,"end":72.7,"hit":66.7,"note":"","videoTitle":"Roman Holiday (2/10) Movie CLIP - The Mouth of Truth (1953) HD"},
 {"id":"VINDNiicjb4","start":149.8,"end":157.8,"hit":151.8,"note":"","videoTitle":"[입덕직캠] 리센느 원이 직캠 4K 'LOVE ATTACK' (RESCENE WONI FanCam) | @MCOUNTDOWN_2026.6.18"},
 {"id":"nFrDcFg4m7M","start":154.4,"end":162.4,"hit":156.4,"note":"","videoTitle":"[#도깨비] \"전생에 나라를 구하셔서요\" 환생해서 만난 전생의 부하에게 보답하는 도깨비"}
];
const nameIn=m=>{const id=People.of(m)[0];return id?People.name(id):''};
// 좋아요로 고른 그룹만 찾았을 때는 개인 화면 대신 그룹을 열지 않는다.
const faceId=videoTitle=>{
 const ids=People.wide({videoTitle}),first=ids[0]||'';
 if(!Folks.isGroup(first))return first;
 return ids.find(id=>Folks.group(id)===first)||''
};
hooks.whothis=(k,r)=>{
 const {$,$$}=k,says=[...T('findSays').split('|'),...(ko?PW('faceSays').split('|'):[])],pal=keeper(r.id),pick=!r.incoming&&!r.custom;
 // 받은 발견과 내 순간으로 하는 판은 목록 없이 그 순간들만 본다.
 const told=String(r.incoming?.play?.who||'').trim(),line=String(r.incoming?.play?.say||'').trim();
 let crowd=null,picks=pick?PICKS.map(m=>{m={memo:'',whole:false,out:false,vertical:false,momentKey:'pick-'+m.id+'-'+m.start,...m};return {m,kind:People.of(m).length?'person':'etc',name:nameIn(m)||m.videoTitle.slice(0,40),person:People.of(m)[0]||'',disc:null}})
  :r.rows.map(k.brief).map(m=>({m,kind:'person',name:told||(r.custom?'':m.note)||'',person:'',disc:null}));
 let found=[],state='',kind='',at=null;r.bare=true;
 const deal=()=>{const l=crowd.slice();for(let a=l.length-1;a>0;a--){const b=Math.floor(Math.random()*(a+1));[l[a],l[b]]=[l[b],l[a]]}
  picks=l.slice(0,8).map(([id,hit,name,team,text])=>{const start=Math.max(0,hit-4);return {m:{...k.brief({id,start,hit,end:hit+8,note:name,videoTitle:team+' '+name,shape:'하트',memo:'',whole:false,out:false,vertical:false,momentKey:'face-'+id+'-'+start}),still:2},kind:'person',name,person:faceId(team+' '+name),disc:null,face:[name,team,text]}})};
 const items=()=>[...found,...picks].map((x,i)=>({...x,say:x.title||says[i%says.length]}));
 const list=()=>items().filter(x=>!kind||x.kind===kind);
 const same=(a,b)=>!!a&&!!b&&a.m.momentKey===b.m.momentKey;
 const from=x=>x.disc?T('findByLovee'):pick?T('lovetreePick'):'';
 async function load(){
  state='wait';paint();
  try{
   const got=await account.discoverList({});
   found=(Array.isArray(got)?got:[]).filter(d=>d&&d.discoveryId&&/^[\w-]{11}$/.test(String(d.videoId||''))).slice(0,30).map(d=>{
    const start=Math.max(0,Number(d.start)||0),m=k.brief({id:d.videoId,momentKey:'d-'+d.discoveryId,start,hit:start,end:Math.max(start,Number(d.end)||0),whole:false,note:'',memo:'',vertical:false,videoTitle:''});
    // 제목에 이름이 들어 있으면 목록에서는 가린다.
    const title=String(d.title||''),tells=d.subjectName&&title.includes(d.subjectName)||People.of({note:title}).length;
    const name=d.subjectName||title;
    let person=People.of({note:name})[0]||'';
    // 공개 발견은 대상 이름이 이름 책의 그룹과 멤버 이름에 꼭 맞을 때만 연결을 보탠다.
    if(!person&&d.subjectType==='person'&&d.subjectName){
     const id=faceId(name);
     if(Folks.group(id)&&People.name(id)===name)person=id
    }
    return {m,kind:d.subjectType==='person'?'person':'etc',name,person,title:tells||title===T('whoIsThis')?'':title,disc:d}
   });
   state=''
  }catch{state='fail'}
  paint()
 }
 // 목록 칸만 다시 그린다(창과 초점은 그대로).
 function paint(){
  const box=$('.fbList');if(!box)return;
  const on=list(),held=$$('[data-find]').indexOf(document.getElementById('arcade').shadowRoot.activeElement);
  box.innerHTML=on.map((x,i)=>'<button type="button" data-find="'+i+'">'+k.photo(x.m)+'<span><b>'+esc(x.say)+'</b>'+(x.face?'':'<small>'+esc(from(x))+'</small>')+'<small>'+stamp(x.m.start)+'–'+stamp(x.m.end)+'</small></span></button>').join('');
  $$('[data-find]').forEach(b=>b.onclick=()=>watch(on[+b.dataset.find]));if(held>=0)$('[data-find="'+held+'"]')?.focus({preventScroll:true});
  // 사람과 이것저것이 섞여 있을 때만 거르는 칩이 선다
  const all=items(),mix=all.some(x=>x.kind==='person')&&all.some(x=>x.kind!=='person');$('.fbKinds').hidden=!mix;$('.fbHow').textContent=mix||!crowd?T('findHow'):PW('faceHow');$('.fbMore').hidden=!crowd;
  $$('[data-kind]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.kind===kind)));
  const note=$('.fbNote');note.hidden=state!=='fail';
  note.innerHTML=state==='fail'?esc(T('listLoadFailed'))+' <button type="button" id="findRetry">'+esc(T('loadFailedRetry'))+'</button>':'';
  const again=$('#findRetry');if(again)again.onclick=()=>{void load()}
 }
 function lobby(){
  k.hold(r);r.sc=null;
  k.pop('<div class="findBox"><div class="fbTop"><span class="friend">'+lemon(pal.idx)+'</span><h2 id="dialogTitle">'+esc(T('whoIsThis'))+'</h2></div><p class="fbHow">'+esc(T('findHow'))+'</p>'
   +'<div class="fbKinds" role="group" aria-label="'+esc(T('findKinds'))+'">'+[['',T('all')],['person',T('discoverTypePerson')],['etc',T('findThings')]].map(([v,t])=>'<button type="button" data-kind="'+v+'">'+esc(t)+'</button>').join('')+'</div>'
   +'<div class="fbList"></div><p class="fbNote" role="status" hidden></p><button type="button" class="fbPost fbMore" hidden>'+esc(PW('faceMore'))+'</button><button type="button" class="fbPost" data-post>+ '+esc(T('findPost'))+'</button></div>','round finding plain712');
  $$('[data-kind]').forEach(b=>b.onclick=()=>{kind=b.dataset.kind;paint()});
  $('.fbMore').onclick=()=>{deal();kind='';at=null;paint();$('.fbList').scrollTop=0};$('[data-post]').onclick=post;paint();
  const i=at?list().findIndex(x=>same(x,at)):-1;
  ((i>=0&&$('[data-find="'+i+'"]'))||$('[data-kind=""]'))?.focus({preventScroll:i<0})
 }
 // 받은 발견: 큰 글 한 줄과 재생 단추 하나
 function ask(){
  k.hold(r);k.pop('<div class="askBox"><span class="friend">'+lemon(pal.idx)+'</span><h2 id="dialogTitle">'+esc(T('whoIsThis'))+'</h2><div class="answers here"><button class="main askPlay" aria-label="'+esc(T('play2'))+'"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.500v13l11-6.500Z" fill="currentColor"/></svg></button></div></div>','round asking plain712');
  $('.askPlay').onclick=()=>watch(list()[0])
 }
 // 내 발견 올리기: 담기 창에서 순간 하나를 받아 올리기 창으로 간다. 올리기는 계정이 있어야 한다.
 function post(){
  if(!Store.nick){k.shut();return LT.login()}
  k.write(m=>k.publish(m),()=>pick?lobby():reveal(at))
 }
 const step=(x,d)=>{const on=list();return on[on.findIndex(y=>same(y,x))+d]||null};
 function show(x,say,tail,list_){
  const on=list_.filter(Boolean),sc=k.stage(r,{m:x.m,at:0,fixed:true,pause:false,say,tail,answers:on.map(([key,text,,main,name])=>'<button data-do="'+key+'"'+(main?' class="main"':'')+(name?' aria-label="'+esc(name)+'"':'')+'>'+esc(text)+'</button>').join('')});
  for(const [key,,act] of on)$('[data-do='+key+']').onclick=e=>act(e.currentTarget);$('.answers [data-do]')?.classList.add('askAgain');
  k.hook={end(){}};return sc      // 구간이 끝나면 멈춘 채로 둔다
 }
 const back=x=>pick?['list',T('findBack'),lobby]:step(x,-1)&&['prev','‹ '+T('prevMoment'),()=>watch(step(x,-1))];
 const pp=()=>{const f=k.film;if(!f)return;if(f.playing())f.pause();else f.resume()};
 function watch(x){
  if(!x)return pick?lobby():ask();
  k.hold(r);at=x;r.rows=[x.m];r.sc=null;const on=list(),n=step(x,1);
  show(x,LT.list(from(x),(on.findIndex(y=>same(y,x))+1)+' / '+on.length),'',[back(x),['play','⏯',pp,false,T('play2')+' · '+T('pause')],['next',T('discoverNext')+' ›',()=>n?watch(n):reveal(x)],['who',T('findWho'),()=>reveal(x),true]]).el.dataset.veil='1'
 }
 // 누군지 보기: 이름은 여기에서만 보인다. 서버가 센 반응 수와 올린 러비는 있을 때만 적는다.
 function reveal(x){
  k.hold(r);const d=x.disc,n=step(x,1),c=d?.counts,f=x.face;
  const facts=d?[d.reason,[d.owner?.handle?T('discoverOwner')+' @'+d.owner.handle:'',d.aiTester===true?T('discoverTypeAi'):'',c?T('discoverCountsN',{a:Number(c.fell||0),b:Number(c.saved||0)}):''].filter(Boolean).join(' · ')].filter(Boolean):[];
  const sc=show(x,f?f[0]:LT.list(x.name||T('findNoName'),from(x),line),facts.length?'<div class="findFacts">'+facts.map(t=>'<p>'+esc(t)+'</p>').join('')+'</div>':'',
   [back(x),x.person&&['more',T('findMore'),()=>{
    k.shut();
    if(!Store.nick&&!People.opens(x.person))return LT.login();
    LT.swap('/p/'+x.person)
   }],['fell',T('discoverFell'),el=>void fell(x,el),true],['save',T('findSave'),()=>save(x)],['share',T('share'),()=>send(x)],!pick&&['post',T('findPost'),post],n&&['next',T('discoverNext')+' ›',()=>watch(n)]]);
  delete sc.el.dataset.veil;if(f)sc.set({say:'<div class="face9"><b>'+esc(f[0])+'</b><i>'+esc(f[1])+'</i><p>'+esc(f[2])+'</p></div>'})
 }
 // 나도 빠졌어: 러비의 발견이면 서버에 남기고(로그인한 사람), 이 순간을 결과로 남긴다. 화면은 그대로다.
 async function fell(x,el){
  const d=x.disc;el.disabled=true;
  if(d&&Store.nick&&!d.mine&&!d.reacted?.fell){
   try{const out=await account.discoverReact(d.discoveryId,'fell',true);d.counts=out?.counts||d.counts;d.reacted=out?.reacted||{...d.reacted,fell:true}}
   catch(e){el.disabled=false;if(!k.sanctionErr(e))LT.toast(T('findFellFail'));return}
  }
  if(el.isConnected)mood($('.guide .lemon'),pal.idx,'joy');
  k.record({...r,rows:[x.m],data:{n:1,top:''}},T('fellFor')+' · '+T('whoIsThis'),0,true);LT.toast(T('discoverFell'))
 }
 const send=x=>{k.film?.pause();Share.open({key:'',mine:true,made:true,name:r.g.title,moments:[x.m],play:{id:r.id,name:r.g.title}})};
 const save=x=>{k.shut();Composer.open({url:'https://www.youtube.com/watch?v='+x.m.id+'&t='+Math.floor(x.m.start)+'s'})};
 if(!pick)return ask();
 const go=()=>{lobby();void load()};if(!ko)return go();
 const mark=k.mark;
 import('./faces51.mjs').catch(()=>null).then(Plays51.guard(m=>{
  if(k.mark!==mark)return;
  if(m){crowd=m.FACES;deal()}
  go()
 }))
};
document.getElementById('arcade').shadowRoot.adoptedStyleSheets.push(css);
