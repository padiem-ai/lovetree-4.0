// #3063: 러브트리 5.1 의 놀이 — 메뉴와 같은 이름, 첫 판의 규칙 한 줄, 분류 그림 상자, '뭐야, 이 사람?'의 목록.
// 놀이판(/v5/limone/arcade.js)은 5 와 함께 쓰고, 5.1 만의 것은 그 파일의 hooks 에 끼운다.
import {hooks,MENU,MENU_NAME,stamp} from '/v5/limone/arcade.js';
import {boards,moments} from '/v5/limone/data.js';
import {photo,esc,lemon} from '/v5/limone/views/kit.js';
import {sheet} from '/v5/limone/shapes.js';
const css=await sheet('/v51/limone/plays51.css'),ko=Lang.now==='ko';
const shown=new Set(MENU.flatMap(([, ,ids])=>ids));
// 한국어 사전에만 있는 말은 한국어 화면에서만 쓴다(다른 말에서는 전에 있던 이름 그대로).
hooks.name=id=>MENU_NAME[id]?T(MENU_NAME[id]):ko&&id==='cup'?T('menuPlay.cup'):'';
hooks.shown=id=>shown.has(id);
// 규칙 한 줄: 한 판의 첫 장면에만. 장면이 넘어가면(before 가 바뀌면) 나오지 않는다.
const RULED=['first','cup','kin','binge','yeo','laugh','v','past','stop','relay','talk'];
hooks.rule=(r,before)=>{
 if(!ko||!r||!RULED.includes(r.id))return '';
 r.opening??=before;
 if(r.pack&&r.id==='v')return r.opening===before?T(/^scene-/.test(r.pack.p)?'pk_rule.scene':'pk_rule.v'):'';      // #3180 편의 퀴즈는 규칙이 다르다
 return r.opening===before?T(`playRule.${r.id}`,(r.rows||[]).length):''
};

// ---------- 뭐야, 이 사람? ----------
// 목록: 러비들이 공개로 올린 발견(서버 기록)과 러브트리 추천(놀이 자료의 실제 영상). 이름은 [누군지 보기]에서만 나온다.
const PICKS=[['first',0,'person'],['woni',0,'person'],['binge',1,'etc'],['yeo',0,'person'],['men',1,'person'],['jk',0,'person'],['deny',4,'person'],['binge',3,'etc']];
const nameIn=m=>{const id=People.of(m)[0];return id?People.name(id):''};
hooks.whothis=(k,r)=>{
 const {$,$$}=k,says=T('findSays').split('|');
 const picks=PICKS.flatMap(([id,i,kind])=>{
  const m=boards[id]?.[i]&&k.brief(moments([boards[id][i]])[0]);if(!m)return [];
  const name=kind==='etc'?T('theRemarriedEmpress'):nameIn({...m,people:[]})||String(m.who||'');
  return [{m:{...m,note:''},kind,name:name||String(m.videoTitle||'').slice(0,40),person:People.of(m)[0]||'',disc:null}]
 });
 let found=[],state='wait',kind='',at=null;
 const items=()=>[...found,...picks].map((x,i)=>({...x,say:x.title||says[i%says.length]}));
 const list=()=>items().filter(x=>!kind||x.kind===kind);
 const same=(a,b)=>!!a&&!!b&&a.m.momentKey===b.m.momentKey;
 const from=x=>T(x.disc?'findByLovee':'lovetreePick');
 async function load(){
  state='wait';paint();
  try{
   const got=await account.discoverList({});
   found=(Array.isArray(got)?got:[]).filter(d=>d&&d.discoveryId&&/^[\w-]{11}$/.test(String(d.videoId||''))).slice(0,30).map(d=>{
    const start=Math.max(0,Number(d.start)||0),m=k.brief({id:d.videoId,momentKey:'d-'+d.discoveryId,start,hit:start,end:Math.max(start,Number(d.end)||0),whole:false,note:'',memo:'',vertical:false,videoTitle:''});
    // 제목에 이름이 들어 있으면 목록에서는 가린다.
    const title=String(d.title||''),tells=d.subjectName&&title.includes(d.subjectName)||People.of({note:title}).length;
    return {m,kind:d.subjectType==='person'?'person':'etc',name:d.subjectName||title,person:People.of({note:d.subjectName||title})[0]||'',title:tells||title===T('whoIsThis')?'':title,disc:d}
   });
   state=found.length?'':'none'
  }catch{state='fail'}
  paint()
 }
 // 목록 칸만 다시 그린다(창과 초점은 그대로).
 function paint(){
  const box=$('.fbList');if(!box)return;
  const on=list();
  box.innerHTML=on.map((x,i)=>'<button type="button" data-find="'+i+'">'+photo(x.m)+'<span><b>'+esc(x.say)+'</b><small>'+esc(from(x))+' · '+stamp(x.m.start)+'–'+stamp(x.m.end)+'</small></span></button>').join('')||'<p class="fbNone">'+esc(T('findKindNone'))+'</p>';
  $$('[data-find]').forEach(b=>b.onclick=()=>watch(on[+b.dataset.find]));
  $$('[data-kind]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.kind===kind)));
  const note=$('.fbNote');note.hidden=!state;
  note.innerHTML=state==='wait'?esc(T('findWait')):state==='none'?esc(T(Store.nick?'findNone':'findGuest')):state==='fail'?esc(T('listLoadFailed'))+' <button type="button" id="findRetry">'+esc(T('loadFailedRetry'))+'</button>':'';
  const again=$('#findRetry');if(again)again.onclick=()=>{void load()}
 }
 function lobby(){
  k.hold(r);
  k.pop('<div class="findBox"><div class="fbTop">'+lemon(r.g.characterId)+'<h2 id="dialogTitle">'+esc(T('whoIsThis'))+'</h2></div><p>'+esc(T('findHow'))+'</p>'
   +'<div class="fbKinds" role="group" aria-label="'+esc(T('findKinds'))+'">'+[['',T('all')],['person',T('discoverTypePerson')],['etc',T('findThings')]].map(([v,t])=>'<button type="button" data-kind="'+v+'">'+esc(t)+'</button>').join('')+'</div>'
   +'<div class="fbList"></div><p class="fbNote" role="status" hidden></p><button type="button" class="fbPost">'+esc(T('findPost'))+'</button></div>','round finding');
  $$('[data-kind]').forEach(b=>b.onclick=()=>{kind=b.dataset.kind;paint()});
  $('.fbPost').onclick=post;paint();
  const on=list(),i=at?on.findIndex(x=>same(x,at)):-1;
  ((i>=0&&$('[data-find="'+i+'"]'))||$('[data-kind=""]'))?.focus({preventScroll:i<0})
 }
 // 내 발견 올리기: 담기 창에서 순간 하나를 받아 올리기 창으로 간다. 올리기는 계정이 있어야 한다.
 function post(){
  if(!Store.nick){k.shut();return LT.login()}
  k.write(m=>k.publish(m),lobby)
 }
 const buttons=rows=>{
  const on=rows.filter(Boolean);
  return {html:'<div class="answers findActs">'+on.map(([key,text,,main])=>'<button type="button" data-do="'+key+'"'+(main?' class="main"':'')+'>'+esc(text)+'</button>').join('')+'</div><p class="fbNote findFail" role="status" hidden></p>',
   wire(focus){for(const [key,,act] of on)$('[data-do='+key+']').onclick=e=>act(e.currentTarget);k.bindGuide(r.id);const maker=$('#maker');if(maker)maker.onclick=()=>k.guide(r.g.characterId);$('[data-do='+focus+']')?.focus({preventScroll:true})}}
 };
 const next=x=>{const on=list(),i=on.findIndex(y=>same(y,x));return on.length>1?on[(i+1)%on.length]:null};
 const head=x=>{const on=list();return k.title(r.g,(on.findIndex(y=>same(y,x))+1)+' / '+on.length+' · '+esc(from(x)))};
 function watch(x){
  if(!x)return lobby();
  k.hold(r);at=x;r.rows=[x.m];const n=next(x);
  const b=buttons([['list',T('findBack'),lobby],n&&['next',T('discoverNext'),()=>watch(n)],['who',T('findWho'),()=>reveal(x),true]]);
  k.round(head(x),x.m,'<h3>'+esc(x.say)+'</h3>'+b.html);b.wire('who')
 }
 function reveal(x){
  k.hold(r);const d=x.disc,n=next(x),c=d&&d.counts;
  const b=buttons([['fell',T('discoverFell'),el=>fell(x,el),true],['share',T('share'),()=>send(x)],['save',T('findSave'),()=>save(x)],
   x.person&&Store.nick&&['more',T('findMore'),()=>{k.shut();LT.swap('/p/'+x.person)}],['post',T('findPost'),post],['list',T('findBack'),lobby],n&&['next',T('discoverNext'),()=>watch(n)]]);
  k.round(head(x),x.m,'<h3>'+esc(x.name||T('findNoName'))+'</h3>'
   +(d?'<div class="findFacts">'+(d.reason?'<p>'+esc(d.reason)+'</p>':'')+'<p class="discOwner">'+esc([d.owner&&d.owner.handle?T('discoverOwner')+' @'+d.owner.handle:'',d.aiTester===true?T('discoverTypeAi'):'',c?T('discoverCountsN',{a:Number(c.fell||0),b:Number(c.saved||0)}):''].filter(Boolean).join(' · '))+'</p></div>':'')+b.html);
  b.wire('fell')
 }
 // 나도 빠졌어: 러비의 발견이면 서버에 남기고(로그인한 사람), 이 순간이 결과가 된다. 손님도 결과까지 간다.
 async function fell(x,el){
  const d=x.disc;
  if(d&&Store.nick&&!d.mine&&!(d.reacted&&d.reacted.fell)){
   el.disabled=true;
   try{const out=await account.discoverReact(d.discoveryId,'fell',true);d.counts=out?.counts||d.counts;d.reacted=out?.reacted||{...d.reacted,fell:true}}
   catch(e){
    // 창이 떠 있는 동안 바깥 알림의 단추는 눌리지 않는다. 다시 시도는 창 안에 둔다.
    el.disabled=false;if(k.sanctionErr(e)||!el.isConnected)return;
    const p=$('.findFail');p.innerHTML=esc(T('findFellFail'))+' <button type="button">'+esc(T('loadFailedRetry'))+'</button>';p.hidden=false;p.querySelector('button').onclick=()=>{p.hidden=true;void fell(x,el)};return
   }
   if(!el.isConnected)return
  }
  r.rows=[x.m];r.data={n:1,top:''};k.finish(r,T('fellFor')+' · '+T('whoIsThis'))
 }
 const send=x=>{k.film?.pause();Share.open({key:'',mine:true,made:true,name:r.g.title,moments:[x.m],play:{id:r.id,name:r.g.title}})};
 const save=x=>{k.shut();Composer.open({url:'https://www.youtube.com/watch?v='+x.m.id+'&t='+Math.floor(x.m.start)+'s'})};
 lobby();void load()
};
document.getElementById('arcade').shadowRoot.adoptedStyleSheets.push(css);

// ---------- 분류 그림 상자 ----------
// 놀이가 하나뿐인 분류는 바로 그 놀이를, 여럿이면 아래 목록을 그 분류로 바꾼다. 이름은 놀이·분류의 이름 그대로다.
const BOXES=[['crush','catCrush'],['scene','catScene'],['laugh','','laugh'],['quiz','','v'],['back','','past'],['talk','','talk'],['together','catTogether']];
export function mountBoxes(){
 const root=document.getElementById('door').shadowRoot,filters=root?.getElementById('filters');if(!filters||root.querySelector('.pboxes'))return;
 root.adoptedStyleSheets.push(css);
 const nav=LT.el('div','pboxes');nav.setAttribute('role','group');nav.setAttribute('aria-label',T('plays'));
 for(const [box,cat,play] of BOXES){
  const b=LT.el('button'),pic=LT.el('span'),img=LT.el('img');b.type='button';b.dataset.box=box;
  img.src='/v5/limone/assets/play/box_'+box+'_icon.svg';img.alt='';pic.style.setProperty('--pic','url(/v5/limone/assets/play/box_'+box+'_bg.svg)');
  pic.append(img);b.append(pic,LT.el('b','',play?Arcade.name(play):T(cat)));
  b.onclick=()=>{if(play)return Arcade.open(play);root.querySelector('#filters [data-kind='+box+']')?.click();root.getElementById('filters').scrollIntoView({block:'start',behavior:reduced()?'instant':'smooth'})};
  nav.append(b)
 }
 filters.before(nav)
}
