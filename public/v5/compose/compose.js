'use strict';
// 담기 창: 사이트에 하나뿐이다. 대문 · 홈 · 트리의 + · 놀이가 모두 Composer.open() 을 부른다.
// [여기] 뒤의 구간 막대는 range.js, 재생기는 deck.js 를 글자 그대로 쓴다.
// #3063: 5.1 은 느낌 다섯 가지를 고르지 않은 채 시작한다(/v51/capfeel.js). 그 파일이 없는 5 는 지금 그대로다.
const Cap51=typeof CapFeel==='object'?CapFeel:null,noFeel=Cap51?Cap51.none:0;
const capFeelOf=m=>Cap51?Cap51.mood(m):mood(m),capShape=k=>Cap51?Cap51.shape(k):glyphs[k];
let draft=null,selection=noFeel;       // range.js 가 찾는 이름: 지금 고르는 것, 고른 마음
let capMoved=()=>{};
function parseTime(txt){
 const s=txt.trim();
 if(!/^(?:\d+:){0,2}\d+(?:\.\d+)?$/.test(s))return NaN;
 return +s.split(':').reduce((a,t)=>60*a+Number(t),0).toFixed(2)
}
function parseVideo(raw){
 try{
   const s=raw.trim();
   if(validId(s))return {id:s,start:0,timed:false,vertical:false};
   const u=new URL(s.includes('://')?s:'https://'+s);
   const h=u.hostname.replace(/^(www|m|music)\./,''),parts=u.pathname.split('/');
   if(!['https:','http:'].includes(u.protocol)||!['youtube.com','youtu.be','youtube-nocookie.com'].includes(h))return;
   const id=h==='youtu.be'?parts[1]:['shorts','live','embed'].includes(parts[1])?parts[2]:u.searchParams.get('v');
   if(!validId(id))return;
   const time=u.searchParams.get('t')||u.searchParams.get('start')||'';
   const unit=time.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
   const start=time?unit?3600*(+unit[1]||0)+60*(+unit[2]||0)+(+unit[3]||0):parseTime(time):0;
   return {id,start:clamp(start||0,0,359990),timed:!!time&&Number.isFinite(start),vertical:parts[1]==='shorts'}
 }catch{}
}
// #791 5.1 은 틱톡도 담는다(/v51/tiktok.js). 그 파일이 없는 5 는 지금 그대로 유튜브만 받는다.
const Tik51=()=>typeof TikTok51==='object'?TikTok51:null,isTik=m=>!!Tik51()?.is(m),sameFilm=(a,b)=>Tik51()?Tik51().same(a,b):a.id===b.id;
function choose(j){
 selection=j;
 if(!$('cut').hidden)$('hitMark').innerHTML=Cap51?Cap51.mark(j):glyph(j);
 Array.from($('pick').children).forEach((el,i)=>el.setAttribute('aria-pressed',String(j===i)));
 capMoved()
}
if(Cap51)Cap51.fill($('pick'),i=>choose(selection===i?noFeel:i));
else glyphs.forEach((g,i)=>{
 const b=makeNode('button');b.innerHTML=glyph(i);b.style.setProperty('--chosen',tints[i]);b.ariaLabel=g;
 b.onclick=()=>choose(i);$('pick').append(b)
});

const Composer=(()=>{
 const deck=decks[0],spots=new Map();       // spots: 영상마다 마지막으로 본 자리
 let on=false,copy=false,base=null,target={},stack=[],film=null,editing=-1,saving=false,give=null;
 let after=false,tried=null;               // 5.1: 담은 바로 뒤에 느낌을 묻는 중 · 담지 못한 순간
 // #3222: 저장은 누른 그때의 트리로 간다. 창을 다시 연 뒤에 온 답은 새 창의 트리와 글을 바꾸지 않는다.
 let visit=0,pressing=false,puts=Promise.resolve();
 const held=()=>({visit,target,base,name:$('person').value.trim()}),here=to=>on&&to.visit===visit;
 const sameTree=(a,b)=>a.target.key===b.target.key&&(!!a.target.key||a.name===b.name);
 // 앞의 담기가 끝난 다음에 담는다: 방금 만든 새 트리와 이름이 같으면 그 트리에 이어진다.
 const pressKey=()=>'v5-'+(crypto.randomUUID?.()||newKey());
 const putLater=(to,m,stamp)=>{const job=puts.then(()=>Store.put({...to.target,name:to.name,clientKey:stamp||''},[m]));puts=job.then(()=>{},()=>{});return job};
 // #3075: 담기 창의 재생·멈춤 단추(유튜브 재생기 대신). 재생기가 없거나 막힌 영상이면 숨긴다.
 function updateComposePlay(){
   const b=document.getElementById('composePlay');if(!b)return;
   const show=on&&!!film&&!film.out;
   b.hidden=!show;if(!show)return;
   const playing=deck.ready&&deck.state===1;
   b.innerHTML=icon(playing?'pause':'play');
   const label=playing?T('pause'):T('play2');b.setAttribute('aria-label',label);b.title=label;b.setAttribute('aria-pressed',String(playing));
 }
 const choices=makeNode('div','examples');$('two').before(choices);

 // tree 를 주면 그 트리의 사본에 담고 [완성] 을 눌러야 더한다. 주지 않으면 담는 대로 남는다.
 // one 을 주면 순간 하나만 담아 one(순간) 으로 돌려주고 닫는다(놀이).
 function open({url='',tree=null,fresh=false,one=null}={}){
   const home=Reach.mark(()=>document.querySelector('#menu [data-do=add]'));      // #3063 묶음 3: 닫으면 돌아갈 자리
   visit++;pressing=false;$('save').disabled=false;
   LT.quiet();on=true;give=one;copy=!!tree||!!one;base=tree;film=draft=null;editing=-1;saving=false;after=false;tried=null;Cap51?.after(false);Cap51?.fail('');
   const kept=!tree&&!one&&!Store.nick?Store.draft():null;
   target=tree?{key:tree.key}:{key:'',fresh,name:kept?.name||''};
   stack=kept?kept.moments.slice():[];
   history.pushState({inside:true,compose:true},'',location.href);
   $('composer').hidden=false;setMode('write');deck.remove();updateComposePlay();
   $('person').value=target.name||'';$('person').placeholder=fresh?Store.freeName():T('myTree');
   $('treeNames').replaceChildren(...(fresh?[]:Store.trees.filter(t=>t.kind==='basic')).map(t=>Object.assign(makeNode('option'),{value:t.name})));
   if(copy)wipe();
   ways();
   $('address').value='';$('screen').classList.add('blank');$('cover').hidden=true;tell('');videos();watch();layout();
   if(url){$('address').value=url;load();wrongLink()}
   // 휴대폰에서는 자판이 저절로 올라오지 않게 닫기 단추에 초점을 둔다.
   Reach.cover($('composer'),home,{first:$('close')});if(!url&&!Reach.quiet())aim()
   globalThis.PlaylistImport?.opened?.()      // #3193
 }
 function shut(){
   if(!on)return;
   globalThis.PlaylistImport?.shut?.()      // #3193
   on=false;resetCut();stopAll();setMode('idle');film=draft=null;updateComposePlay();if(editing>=0)unedit();if(copy)wipe();
   $('composer').hidden=true;Reach.uncover($('composer'))
 }
 const wipe=()=>{$('sentence').value=$('memo').value='';memoRoom();choose(noFeel)};
 // 쌓인 것을 고치는 동안 쓰던 글은 옆에 두었다가 돌려준다.
 let aside=null;
 const unedit=()=>{editing=-1;if(after){after=false;Cap51.after(false)}wipe();if(aside){$('sentence').value=aside.note;$('memo').value=aside.memo;choose(aside.shape);aside=null;memoRoom()}};
 const aim=()=>{if(on&&!$('inputs').hidden){$('address').focus({preventScroll:true});$('address').select()}};
 // 5.1 담은 바로 뒤: 고르거나 적은 것이 있는가
 const touched=()=>selection!==noFeel||!!$('sentence').value.trim()||!!$('memo').value.trim();
 if(Cap51){capMoved=()=>{if(after)Cap51.label(touched())};for(const id of ['sentence','memo'])$(id).addEventListener('input',()=>capMoved())}
 // 5.1 이어 담기: 아직 하나도 담지 않았을 때만 담을 트리를 고른다.
 function ways(){
   if(!Cap51)return;
   const on=!copy&&!give&&!!Store.nick&&!stack.length;
   Cap51.trees(on?Store.trees.filter(t=>t.kind==='basic'&&t.moments.length):[],target.key,t=>{
     if(copy||give||stack.length||saving||pressing)return;
     base=t;target=t?{key:t.key}:{key:'',fresh:false,name:$('person').value.trim()};ways();videos();paint()
   })
 }
 // 5.1 통째로 담은 바로 뒤: 그 순간의 느낌과 한 줄을 묻는다. 그사이 다른 일을 시작했으면 묻지 않는다.
 function askFeel(){
   const m=stack.at(-1),f=film;
   setTimeout(()=>{
     if(!on||saving||editing>=0||film!==f||stack.at(-1)!==m||!$('detail').hidden)return;
     after=true;edit(stack.length-1);Cap51.after(true);capMoved();
     Reach.put(Reach.quiet()?$('pick').firstElementChild:$('sentence'))
   },reduced()?0:760)
 }
 // 고르는 단계로 돌아간다.
 function watch(){
   resetCut();$('detail').hidden=true;$('cut').hidden=true;$('inputs').hidden=false;
   $('inputs').dataset.has=film?film.out?'out':'video':'';$('inputs').dataset.film=film?.kind||'';
   draft=film&&{...film};
   $('tap').disabled=$('whole').disabled=true;if(film?.out)$('whole').disabled=false;
   paint()
 }
 // 이 트리에 이미 있는 영상은 눌러서 다시 연다.
 function videos(){
   const seen=new Map();
   for(const m of [...(base?.moments||[]),...stack]){if(Tik51()&&m.kind&&m.kind!=='youtube'&&!isTik(m))continue;seen.set(isTik(m)?Tik51().idOf(m)||m.url:m.id,m)}
   choices.replaceChildren(...[...seen.values()].reverse().slice(0,12).map(m=>{
     const b=makeNode('button'),img=LT.pic(makeNode('img'),m);
     b.type='button';img.alt='';b.append(img);b.ariaLabel=m.videoTitle||m.note||T('video');
     b.onclick=()=>{$('address').value=link(m);load()};return b
   }));
   choices.hidden=!seen.size
 }
 const link=m=>isTik(m)?m.url:(m.vertical?'https://www.youtube.com/shorts/':'https://youtu.be/')+m.id;
 function paint(){
   const named=give?T('leavesOne'):copy?base.name:target.key?Store.trees.find(t=>t.key===target.key)?.name:'';
   $('existingName').hidden=!named;$('existingName').textContent=named||'';$('person').hidden=!!named;
   $('stackRow').hidden=!stack.length||!$('detail').hidden;
   $('stacked').replaceChildren(...stack.map((m,i)=>{
     const b=makeNode('button'),img=LT.pic(makeNode('img'),m);
     img.alt='';b.append(img);b.ariaLabel=T('editX',{x:LT.line(m)||T('momentsN',i+1)});b.onclick=()=>edit(i);return b
   }));
   $('stacked').scrollLeft=$('stacked').scrollWidth;
   $('done').textContent=(copy?T('done'):T('toTree'))+' '+stack.length
 }
 function tell(kind){
   $('videoError').hidden=!kind;
   $('videoWhy').textContent=kind==='tiktok-blocked'?T('tt_blocked').replace('\n',' '):kind==='link'?Tik51()&&!give?Tik51().say('tt_notLink','notYoutubeLink'):T('notYoutubeLink'):kind==='tt_short'||kind==='tt_finding'?T(kind):kind==='out'?T('thisVideoCantPlayHere'):T('thisVideoIsntAvailable');
   $('original').hidden=kind!=='out'&&kind!=='tiktok-blocked';if(film)$('original').href=isTik(film)?film.url:'https://www.youtube.com/watch?v='+film.id;
   if(kind&&kind!=='tt_finding')$('address').setAttribute('aria-invalid','true');else $('address').removeAttribute('aria-invalid')
 }
 // 유튜브 주소가 아닌 글을 붙이거나 Enter 로 넘기면 까닭을 말한다. 손으로 치는 동안에는 말하지 않는다.
 // 놀이에 넣을 순간(give)은 유튜브만 받는다.
 const read=raw=>parseVideo(raw)||(give?undefined:Tik51()?.parse(raw));
 let wrongSaid=false;
 function wrongLink(){const raw=$('address').value.trim();if(!raw||read(raw))return;wrongSaid=true;tell('link')}
 const short=raw=>{const t=Array.from((raw||'').replace(/\s+/g,' ').trim());return t.length>28?t.slice(0,27).join('')+'…':t.join('')};
 const title=()=>isTik(film)?short(film.media?.title):short(deck.player?.getVideoData?.()?.title);
 // 막힌 영상은 재생기가 제목을 주지 않아 유튜브의 공개 제목(oEmbed)을 읽는다.
 const ask=id=>fetch('https://www.youtube.com/oembed?format=json&url='+encodeURIComponent('https://www.youtube.com/watch?v='+id),{credentials:'omit'}).then(r=>r.json()).then(j=>short(j.title)).catch(()=>'');

 async function load(saved=null){
   const v=saved||read($('address').value);
   // 주소를 고치는 중에는 보던 영상을 그대로 둔다.
   if(!v){if(!film){$('address').toggleAttribute('aria-invalid',!!$('address').value.trim())}return}
   tell('');
   if(!saved&&editing>=0)unedit();
   if(!saved&&film&&!film.out&&!deck.error&&isTik(v)&&(film.from===v.url||sameFilm(film,v)))return;
   if(!saved&&film&&!film.out&&deck.id===v.id&&!deck.error){
     if(v.timed&&deck.ready)deck.player.seekTo(v.start,true);
     return
   }
   const from=saved?saved.hit:v.timed?v.start:spots.get(v.id)??0;
   film=isTik(v)?{...v,vertical:true,from:v.url}:{id:v.id,vertical:!!v.vertical};watch();updateComposePlay();
   if(isTik(v)&&!await tikReady(film))return;
   $('screen').classList.remove('blank');
   if(isTik(v)){const f=film;deck.cue(f.id,from,(el,on)=>Tik51().make(el,{...f,start:from},{...on,direct:true}))}else deck.cue(v.id,from);visible(deck);
   const serial=deck.rev,mine=()=>on&&deck.rev===serial;
   const ok=await deck.waitFor(()=>deck.ready,10000,serial);
   if(!mine())return;
   if(!ok){failed();return}
   if(saved)deck.player.mute();
   deck.player.playVideo();
   if(saved){
     const playing=await deck.waitFor(()=>[1,2].includes(deck.state)&&deck.duration>0,10000,serial);
     if(!mine())return;
     if(playing&&editing>=0)cut(saved);else{unedit();watch()}
     deck.player.unMute()
   }
 }
 // 틱톡: 제목과 그림은 서버에 묻는다. 긴 주소는 기다리지 않고 틀고, 짧은 주소는 영상 번호를 알아야 틀 수 있어 먼저 기다린다.
 async function tikReady(f){
   if(f.media)return true;
   const T5=Tik51(),short=!f.videoId;
   f.asking=T5.ask(f.url).then(got=>{T5.dress(f,got.meta);if(film===f&&draft)draft={...draft,id:f.id};return got},()=>null);
   if(!short)return true;
   $('screen').classList.add('blank');deck.remove();tell('tt_finding');await f.asking;
   if(!on||film!==f)return false;
   tell('');if(f.videoId)return true;
   film=null;watch();tell('tt_short');aim();return false
 }
 // 담기 전에 영상 정보를 잠깐 기다린다(4.1 과 같은 3.5초). 못 받으면 주소와 번호만으로 담는다.
 const tikWait=async f=>{if(isTik(f)&&f.asking)await Promise.race([f.asking,new Promise(r=>setTimeout(r,3500))])};
 const extra=f=>isTik(f)?Tik51().fields(f):{};
 // 틀 수 없는 영상: 고른 순간과 쓰던 글은 그대로 두고 주소만 바꾸게 한다.
 function failed(){
   const tik=isTik(film)?deck.error==='tiktok-gone'?'lost':'tiktok-blocked':'',out=deck.error==='YouTube 101'||deck.error==='YouTube 150',videoTitle=title(),was=film;
   if(editing>=0)unedit();
   resetCut();deck.remove();
   film=out?{...was,out:true,videoTitle}:null;
   watch();tell(tik||(out?'out':'lost'));if(tik)$('original').href=was.url;updateComposePlay();
   if(out&&!videoTitle){const f=film;ask(f.id).then(t=>{f.videoTitle=t})}
   if(out)showCover(film);else{$('screen').classList.add('blank');$('cover').hidden=true}
   aim()
 }
 setInterval(()=>{
   updateComposePlay();
   if(!on||!film||film.out||after)return;       // 느낌을 적는 동안에는 영상이 멎어도 쓰던 글을 두고 기다린다
   if(deck.error==='autoplay')deck.error=null;
   else if(deck.error){failed();return}
   if(!$('detail').hidden)return;
   if(deck.state===1)spots.set(film.id,deck.time);
   $('tap').disabled=saving||!deck.ready||![1,2].includes(deck.state)||!(deck.duration>0);
   $('whole').disabled=saving||pressing||!deck.ready||!(deck.duration>0||title()||isTik(film))
 },120);

 function cut(m){restoreCut(m);$('stackRow').hidden=true}
 // 쌓인 것을 다시 눌러 고친다.
 function edit(i){
   if(saving)return;
   const m=stack[i];
   if(editing<0)aside={note:$('sentence').value,memo:$('memo').value,shape:selection};
   editing=i;$('sentence').value=m.note;$('memo').value=m.memo||'';memoRoom();
   if(m.whole){draft={...m,duration:m.end};showCut(capFeelOf(m));$('stackRow').hidden=true}
   else if(film&&!film.out&&deck.id===m.id&&deck.ready&&deck.duration>0)cut(m);
   else{$('address').value=link(m);load(m)}
 }
 function words(){
   const text=id=>$(id).value.replace(/\s+/g,' ').trim();
   const clip=(v,most)=>Array.from(v).slice(0,most).join('');
   return {note:clip(text('sentence'),500),memo:clip(text('memo'),2000),shape:capShape(selection)}
 }
 async function keep(m,again=null,to=held()){
   if(saving)return false;
   Cap51?.fail('');
   if(editing<0&&(base?.moments.length||0)+stack.length>=MOST){LT.toast(T('thisTreeIsFull'));return false}
   saving=true;
   try{
     if(editing>=0){
       const n=editing;m={...stack[n],...m};
       if(!copy){
         if(target.key)await account.change(target.key,m.momentKey,{note:m.note,memo:m.memo,shape:m.shape,start:m.start,hit:m.hit,end:m.end}).then(Store.load);
         else{const d=Store.draft();Store.setDraft({...d,moments:d.moments.map(x=>x.momentKey===m.momentKey?m:x)})}
       }
       if(to.visit!==visit)return false;
       stack[n]=m
     }else{
       // 담기는 됐는데 목록을 읽다 끊겼을 수 있다: 같은 순간을 두 번 담지 않는다.
       const slip=x=>[x.id,x.start,x.hit,x.end,!!x.whole,x.note||'',x.memo||'',x.shape||''].join('\u0001');
       const was=tried&&sameTree(tried.to,to)?tried:null,lost=was&&slip(was.m)===slip(m)?was:null;
       const stamp=lost?.stamp||pressKey();
       m={...m,momentKey:lost?.m.momentKey||newKey()};
       if(give){const f=give;give=null;f(m);LT.leave();return false}
       if(!copy){
         if(Store.nick){
           let key='';
           if(lost)await Store.load();
           const had=lost&&Store.trees.find(t=>t.moments.some(x=>x.momentKey===m.momentKey));
           if(had){key=had.key;await account.change(had.key,m.momentKey,{note:m.note,memo:m.memo,shape:m.shape}).then(Store.load)}
           else{tried={m,to,stamp};key=await putLater(to,m,stamp)}
           if(to.visit!==visit)return false;
           target={key};tried=null
         }
         else{const d=Store.draft();Store.setDraft({skin:typeof Order51==='object'?'':'mind',...d,name:to.name||T('myTree'),moments:[...(d?.moments||[]),m]})}
       }
       stack.push(m);ways()
     }
     return true
   }catch(err){
     if(['member_write_restricted','account_suspended'].includes(String(err?.code||'')))return false;
     // 닫았거나 다시 연 뒤에 실패한 것은 새 창에 적지 않고 알림으로 말한다.
     if(!here(to)){LT.toast(T(String(err.message)==='401'?'pleaseLogInAgain':'pleaseTryAgain'));return false}
     // #3063: 5.1 은 담지 못한 자리에 사실과 [다시 시도] 를 남긴다. 고른 느낌과 쓰던 글은 그대로다.
     const unsure=String(err.message)==='503';
     if(Cap51){Cap51.fail(T(String(err.message)==='401'?'pleaseLogInAgain':unsure?'saveUnsure':'capFail'),again&&(()=>retry(again,to)));return false}
     if(String(err.message)==='401')LT.toast(T('pleaseLogInAgain'));else LT.toast(T(unsure?'saveUnsure':'pleaseTryAgain'));
     return false
   }finally{if(to.visit===visit)saving=false}
 }
 // [다시 시도]: 그사이 다른 트리를 골랐어도 처음 누른 트리로 가고, 화면도 그 트리를 가리킨다.
 function retry(again,to){
   if(!here(to)||saving||pressing)return;
   if(!stack.length&&!sameTree(held(),to)){base=to.base;target=to.target;if(!target.key)$('person').value=to.name;ways();videos();paint()}
   void again(to)
 }
 // 통째로: 바로 북마크. 영상은 그대로 흐른다.
 async function bookmark(to=held()){
   if(!film||saving||pressing)return;
   if([...(base?.moments||[]),...stack].some(m=>m.whole&&sameFilm(m,film))){LT.toast(T('alreadySaved'));return}
   const f=film;if(isTik(f)){$('whole').disabled=true;pressing=true;await tikWait(f);if(to.visit===visit)pressing=false;if(!here(to)||film!==f||saving)return}
   const end=!film.out&&finiteVideo(deck)?hundredth(deck.duration):0;
   const made={...extra(film),id:film.id,vertical:film.vertical,start:0,hit:0,end,whole:true,out:!!film.out,note:'',memo:'',shape:capShape(noFeel),videoTitle:film.out?film.videoTitle:title()};
   $('whole').disabled=true;
   const ok=await keep(made,bookmark,to);
   if(!here(to))return;
   paint();if(film?.out)$('whole').disabled=false;
   if(ok){if(Cap51)askFeel();else LT.toast(T('saved'))}      // 5.1 은 느낌을 묻는 자리에서 담겼다고 말한다
 }
 async function save(to=held()){
   if(!draft||$('detail').hidden||saving||pressing)return false;
   if(after&&!touched()){step();return true}       // 고르지 않았다: 이미 담겨 있으니 저장할 것이 없다
   const {id,vertical,hit,start,end,duration,whole}=draft,was=editing>=0?stack[editing]:null;
   const f=film;
   if(!whole&&(![start,hit,end,duration].every(Number.isFinite)||start<0||start>hit||hit>=end||end>duration||end>360000))return false;
   $('save').disabled=true;
   if(!was&&isTik(f)){pressing=true;await tikWait(f);if(to.visit!==visit)return false;pressing=false;if(!on||film!==f){$('save').disabled=false;return false}}
   const m={...(was?extra(was):extra(f)),id:was?.id||(isTik(f)?f.id:id),vertical:!!vertical,start,hit,end,whole:!!whole,out:!!draft?.out,videoTitle:was?was.videoTitle:title(),...words()};
   const ok=await keep(m,save,to);
   if(to.visit!==visit)return false;
   $('save').disabled=false;
   if(!on||!ok)return false;
   if(editing>=0)unedit();else wipe();
   watch();flow(m);if(Cap51)Reach.put($('tap').disabled?$('close'):$('tap'));
   return true
 }
 // 담은 자리에서 이어 흐른다. 처음으로 돌아가지 않는다.
 function flow(m){
   if(!film||film.out||!deck.ready)return;
   if(m&&!m.whole&&deck.id===m.id&&(deck.time<m.hit||deck.time>m.end+1))deck.player.seekTo(m.hit,true);
   deck.player.playVideo()
 }
 // 구간을 고르던 중이면 한 걸음 뒤로. 쓰던 글은 남긴다.
 function step(){
   if($('detail').hidden)return false;
   if(after&&touched()){void save();return true}      // 담은 뒤 적던 느낌과 글은 남기고 물러난다
   Cap51?.fail('');
   if(editing>=0)unedit();
   watch();flow();Reach.put($('tap').disabled?$('close'):$('tap'));return true
 }
 async function done(){
   if(saving||!stack.length)return;
   const v=visit;
   if(copy){
     saving=true;
     try{
       if(target.key)await Store.put(target,stack);
       else Store.edit(base,d=>{d.moments=[...d.moments,...stack]})
     }catch{LT.toast(T('pleaseTryAgain'));return}finally{if(v===visit)saving=false}
     if(v!==visit)return
   }
   LT.leave(target.key?'/tree?t='+target.key:base?.made?'/result':'/new',{at:stack.at(-1).momentKey})
 }

 $('tap').onclick=()=>{if(film&&!film.out){pickMoment(false);$('stackRow').hidden=$('detail').hidden?$('stackRow').hidden:true}};
 $('whole').onclick=()=>bookmark();
 $('save').onclick=()=>save();
 $('undo').onclick=step;
 $('done').onclick=done;
 $('composePlay').onclick=()=>{if(!film||film.out||!deck.ready)return;if(deck.state===1)deck.player.pauseVideo();else deck.player.playVideo();setTimeout(updateComposePlay,60)};
 $('close').onclick=async()=>{if(after&&touched()&&!await save())return;LT.leave()};
 $('address').oninput=e=>{if(wrongSaid){wrongSaid=false;tell('')}load();if(e?.inputType==='insertFromPaste')wrongLink()};
 $('address').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){e.preventDefault();load();wrongLink()}};
 function memoRoom(){
   const el=$('memo');if(!el)return;
   if(el.tagName==='TEXTAREA'){
     el.classList.remove('tall');el.style.height='';el.style.whiteSpace='nowrap';
     const wide=el.scrollWidth>el.clientWidth+2||el.value.includes('\n');
     el.style.whiteSpace='';
     if(wide){el.classList.add('tall');el.style.height='auto';el.style.height=Math.min(el.scrollHeight,168)+'px'}
   }
   const left=$('memoLeft');if(!left)return;
   const room=2000-Array.from(el.value).length,near=room<=40&&document.activeElement===el;
   left.hidden=!near;left.textContent=near?String(room):''
 }
 $('memo').addEventListener('input',memoRoom);
 $('memo').addEventListener('focus',memoRoom);
 $('memo').addEventListener('blur',()=>{const left=$('memoLeft');if(left){left.hidden=true;left.textContent=''}});
 $('memo').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();save()}};
 $('person').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();aim()}};
 // 유튜브에서 찾다가 돌아오면 주소 칸이 기다린다.
 let searching=false;
 for(const id of ['findVideo','findTok'])if($(id))$(id).onclick=()=>{searching=true};
 const home=()=>{if(searching&&!document.hidden&&document.hasFocus()){searching=false;aim()}};
 window.addEventListener('focus',home);document.addEventListener('visibilitychange',home);
 return {open,shut,step,get on(){return on}}
})();
