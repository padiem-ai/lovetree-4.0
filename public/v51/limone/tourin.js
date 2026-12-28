// 대문의 시연(디자인 11판 tour.js). 대문 안의 작은 창(iframe)에서 진짜 트리 화면이 저절로 돌아간다. 녹화한 영상이 아니라 진짜 화면이라 눌러도 된다.
//   이 파일은 그 창 안(/v51/tree?g=s번호&tour=1)에서만 받는다(main.js). 무엇을 보일지는 대문(door-tour.js)이 말로 보낸다: {tour:장면}
//   장면에 쓰는 순간은 이미 확인한 영상뿐이다(door-data.js 와 추천 트리). 보기용이라 어디에도 저장하지 않는다.
import {DATA} from './door-data.js';
import {DW} from './door-words.js';
import Guide from '/v5/limone/guide.js';
{
 const $=id=>document.getElementById(id),root=document.documentElement;root.dataset.embed='1';root.dataset.tour='1';
 {const l=document.createElement('link');l.rel='stylesheet';l.href='/v51/limone/door-in.css';document.head.append(l)}
 // 이 창이 바꾼 것은 기기에 남지 않고, 뒤로 가기에도 끼지 않는다. 읽는 것은 막지 않는다
 const mem=new Map,read=Storage.prototype.getItem;Storage.prototype.setItem=function(k,v){mem.set(k,String(v))};Storage.prototype.getItem=function(k){return mem.has(k)?mem.get(k):read.call(this,k)};Storage.prototype.removeItem=function(k){mem.set(k,null)};
 for(const [k,v] of [['how.all','1'],['tasteAsked','1'],['pal.rest','1'],['pitchInk','paper'],['pitchLang','ko'],['pitchKind','fan'],['limoOut','0'],['how.doorDone','1']])mem.set('lt72.'+k,v);
 const put=history.replaceState.bind(history);history.pushState=(s,t,u)=>put({...s,big:undefined,film:undefined},t,u);history.back=()=>{};
 // 소리: 대문의 소리 단추와 크기를 그대로 따른다. 여기서 켜고 끈 것도 대문에 알려 다음 장면까지 이어진다
 let hand9=-1e9;addEventListener('pointerdown',()=>{hand9=performance.now()},true);
 const touched=()=>{try{return parent.navigator.userActivation?.hasBeenActive!==false}catch{return true}};let on9=read.call(localStorage,'lt72.tourSound')!=='0'&&touched(),mineV=true;
 mem.set('lt72.voice',on9?'1':'0');Volume.set(Number(read.call(localStorage,'lt72.tourVol')??40));mineV=false;
 {const S=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){S.call(this,k,v);if(mineV)return;if(k==='lt72.voice'&&(v==='1')!==on9){
   // 우리가 멈추거나 늦게 켜져 소리가 꺼진 것을 사람이 끈 것으로 알고 그 뒤 장면까지 모두 음소거되던 것: 방금 이 창을 눌렀거나 유튜브 칸을 눌러 둔 때만 사람의 뜻으로 본다
   if(v!=='1'&&performance.now()-hand9>1600&&document.activeElement?.tagName!=='IFRAME'){mineV=true;S.call(this,k,'1');mineV=false;return}
   on9=v==='1';tell({tour:'voice',on:on9})}else if(k==='lt72.vol')tell({tour:'voice',on:on9,vol:+v})}}
 const every=f=>document.querySelectorAll('iframe[src*="youtube"]').forEach(n=>{try{const p=YT.get(n.id);if(p&&!n.closest('[aria-hidden=true]'))f(p,n)}catch{}});
 // 켜기로 했으면 보이고 도는 것만 소리를 내고, 끄기로 했으면 모두 소리 없이
 const even=()=>every((p,n)=>{if(!on9){if(p.isMuted?.()===false)p.mute();return}if([1,3].includes(p.getPlayerState())&&p.isMuted()&&n.checkVisibility({opacityProperty:true}))p.unMute()});
 const tone9=(on,vol)=>{on9=on;mineV=true;storeLocal('voice',on?'1':'0');if(Number.isFinite(vol))Volume.set(vol);mineV=false;every(p=>{if(on&&Number.isFinite(vol))p.setVolume(vol)});even()};
 // 만들 때는 소리 없이 만들고, 끄기로 한 동안에는 켜는 길을 막는다
 const hushYT=()=>{const Y=window.YT;if(!Y?.Player||Y.Player.hushed)return;const P=Y.Player,N=function(a,o={}){const p=new P(a,{...o,playerVars:{...o.playerVars,mute:1}});let real=p.unMute;const none=()=>{};Object.defineProperty(p,'unMute',{configurable:true,enumerable:true,get:()=>real&&(on9?real:none),set:v=>{real=v}});return p};N.prototype=P.prototype;N.hushed=true;Y.Player=N};setInterval(()=>{hushYT();even()},300);

 // 시연 안에서는 가입 창도 놀이의 첫 안내도 띄우지 않는다
 Guide.seen=()=>true;
 for(const id of ['join','welcome'])for(const d of document.querySelectorAll('#'+id))d.showModal=()=>{};
 let held=false;const nap=ms=>new Promise(r=>setTimeout(r,ms)),wait=async ms=>{await nap(ms);while(held)await nap(120)},until=async(f,ms=6000)=>{for(let t=0;t<ms;t+=80){let v;try{v=f()}catch{}if(v)return v;await wait(80)}return null},tell=o=>parent.postMessage(o,location.origin),still=()=>matchMedia('(prefers-reduced-motion:reduce)').matches;let run=0,timer=0;
 const deep=(q,r=document)=>{let l=[...r.querySelectorAll(q)];r.querySelectorAll('*').forEach(n=>{if(n.shadowRoot)l=l.concat(deep(q,n.shadowRoot))});return l};
 const DAY=864e5;
 // ---------- 보여 줄 트리 ----------
 const FEEL=['하트','멋짐','귀여움','별','물방울'],D=DATA,made={};
 // 보기용 메모. 우리가 쓴 보기이고 누구의 진짜 메모가 아니다
 const MEMO={lsf:DW('tiLsf').split('|'),svt:DW('tiSvt').split('|')};
 const rows=(k,who)=>(D[k]||[]).map(([id,s,f,note,title],i)=>({id,start:Math.max(0,s-2),hit:s,end:s+12,whole:false,vertical:false,ticks:[],shape:f||FEEL[(i*3+1)%5],note,memo:(MEMO[k]||[])[i]||'',videoTitle:title,people:who?['u:'+who]:undefined,comments:0,likes:0}));
 const zip=(...l)=>{const o=[];for(let i=0;i<20;i++)for(const a of l)if(a[i])o.push(a[i]);return o};
 function plant(key,name,who,face,skin,ms,days=24){const now=Date.now(),n=ms.length,t={name,who,boardId:'',kind:'basic',firstSavedAt:now-days*DAY,skin,characterId:face,moments:ms.map((m,i)=>({...m,at:now-Math.round((n-1-i)**1.15*days/((n-1)**1.15||1))*DAY,momentKey:'s-tr'+key.slice(0,4).padEnd(4,'0')+String(i).padStart(3,'0')}))};made[key]='s'+(SITE.trees.push(t)-1);return t}
 function garden(){
   const L=LEMONS;plant('vine',DW('ti_vine'),DW('twice'),L[1],'vine',rows('twice').slice(0,16));plant('mind',DW('ti_mind'),DW('txt'),L[2],'mind',rows('txt').slice(0,14));
   plant('book',DW('ti_book'),DW('lsf'),L[0],'book',rows('lsf'));plant('lp',DW('ti_lp'),DW('cortis'),L[6],'lp',rows('cortis'));
   {const t=plant('calendar',DW('ti_calendar'),DW('svt'),L[5],'calendar',rows('svt'),26),d=i=>{const x=new Date(t.moments[i].at);return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0')};t.looks={loveDay:d(0),dayNotes:{[d(9)]:[{t:DW('tiN1'),c:0},{t:DW('tiN2'),c:1}],[d(11)]:[{t:DW('tiN3'),c:2}],[d(13)]:[{t:DW('tiN4'),c:3}]}}}plant('index',DW('ti_index'),DW('skz'),L[3],'index',rows('skz').slice(0,10));plant('path',DW('ti_path'),DW('riize'),L[4],'path',rows('riize').slice(0,10));
   plant('wall',DW('ti_wall'),'',L[1],'wall',zip(rows('kats'),rows('nct'),rows('yg'),rows('h2h'),rows('illit'),rows('zb1'),rows('meovv'),rows('tws')).slice(0,24));plant('grow',DW('ti_grow'),'',L[0],'love',zip(rows('aespa'),rows('skz'),rows('twice'),rows('riize'),rows('bp'),rows('svt')).slice(0,30),21)
 }
 const own=Object.getOwnPropertyDescriptor(Store,'trees'),nick=Object.getOwnPropertyDescriptor(Store,'nick');let pitch=null,book=null;
 const back=()=>{clearInterval(timer);$('tourFan')?.remove();pitch?.close();for(const id of ['journey','cheer','brag'])$(id)?.close?.();try{if(Arcade.on)Arcade.shut()}catch{}if(own)Object.defineProperty(Store,'trees',own);if(nick)Object.defineProperty(Store,'nick',nick)};
 // 발표 자료 · 점수표: 그 사람의 순간을 하루하루 담은 것처럼 놓고 진짜 화면을 연다(이 창 안에서만). memo 는 한마디 가운데 몇 개만
 function lend(list){
   const now=Date.now(),trees=list.map(([k,who,n,days,memos],j)=>{const ms=rows(k,who).slice(0,n);return {name:who,who,kind:'basic',skin:'love',characterId:LEMONS[j],key:'tour'+j,mine:true,firstSavedAt:now-days*DAY,moments:ms.map((m,i)=>({...m,momentKey:'tour'+j+'-'+i,at:now-Math.round((ms.length-1-i)*days/(ms.length-1||1))*DAY,memo:i<memos?m.note:''}))}});
   Object.defineProperty(Store,'trees',{configurable:true,get:()=>trees});Object.defineProperty(Store,'nick',{configurable:true,get:()=>DW('tiMe')});return list.map(x=>'u:'+x[1])
 }
 // 시연에서는 꾸미기 단추를 감춘다(모양의 그림자 안에 있어 글꼴 파일로는 닿지 않는다)
 const hush=()=>{const go=()=>{for(const n of deep('.shape',$('treeShape'))){const r=n.getRootNode();if(r!==document&&!r.querySelector('#tourFit'))r.append(Object.assign(document.createElement('style'),{id:'tourFit',textContent:FIT}))}};go();setTimeout(go,700)};
 // 재생기는 유튜브 규칙으로 200px 보다 작아지지 않는다. 사진 자리도 그만큼 키워 책과 달력 안에 딱 맞게 앉힌다(컴퓨터만. 폰은 그대로)
 const FIT=':is(.wallTune,.lpSortGo,.lpTone,.lpClose,.bkTools,.lpBigBtn){display:none!important}@media(min-width:761px){.shape.book.full .volume:not([data-single]){width:min(84%,940px)!important;height:calc(100% - 104px)!important;margin-bottom:72px!important}.shape.book.full .reads{display:none!important}.shape.book.full .volume>.left{padding:26px 30px 24px!important}.shape.book.full .bkPhoto{width:min(100%,384px)!important;padding:9px 9px 20px!important}.shape.book.full .bkCap{margin-top:12px!important}.shape.book.full .bkNote{height:auto!important;flex:1!important;min-height:0}.shape.book.full .bkNote p{font-size:21px!important}'
  +'.shape.calendar.full :is(.tear,.untear,.torn-pile,.calSwap,.dmAdd,.loveMenu){display:none!important}.shape.calendar.full .canvas{padding-bottom:0!important;align-items:center!important;column-gap:34px!important}.shape.calendar.full .pad{width:470px!important;margin-top:0!important}.shape.calendar.full .leafday{padding:14px 24px 18px!important;gap:10px!important}.shape.calendar.full .leafday b{font-size:26px!important}.shape.calendar.full .leafday .node{width:372px!important;height:210px!important;aspect-ratio:auto!important}.shape.calendar.full .calMonth{width:310px!important}.shape.calendar.full .leafday .lines{font-size:19px!important}}@media(max-width:760px){.shape.calendar.full .canvas{display:flex!important;flex-direction:column;align-items:center;justify-content:center!important;padding:10px 0 12px!important}.shape.calendar.full :is(.calMonth,.calSwap,.tear,.untear,.torn-pile){display:none!important}.shape.calendar.full .pad{width:min(82cqw,310px)!important;margin:0!important}.shape.calendar.full .leafday{gap:6px!important;padding:8px 14px 12px!important}.shape.calendar.full .leafday b{font-size:18px!important;white-space:nowrap}.shape.calendar.full .leafday .node{height:200px!important}}';
 // 만개: 달린 순간을 모두 접어 두었다가 가운데부터 한꺼번에 피운다. 꽃잎도 함께 흩날린다
 const buds=()=>deep('.node',$('treePage')).filter(n=>n.getClientRects().length);
 let folded=[];const fold=l=>{folded=l;l.forEach(n=>{n.style.scale='0'})};
 function burst(l,gap=70,petals=''){
   const cx=innerWidth/2,cy=innerHeight*.75,at=l.map(n=>{const r=n.getBoundingClientRect();return {n,d:Math.hypot(r.left+r.width/2-cx,r.top+r.height/2-cy)}}).sort((a,b)=>a.d-b.d);
   at.forEach(({n},i)=>{setTimeout(()=>{n.style.scale='';if(!still())n.animate([{scale:0,opacity:0},{scale:1.28,opacity:1,offset:.62},{scale:1}],{duration:520,easing:'cubic-bezier(.3,1.4,.5,1)'})},i*gap*(1-i/at.length*.45))});folded=[];if(petals&&!still())shower(petals)
 }
 function shower(kind){
   const box=document.createElement('div');box.style.cssText='position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:40';document.body.append(box);const pink=['#ffb3c9','#ff8fb0','#ffd6e2','#fff'],star=['#ffe9a8','#d9ccff','#bfe3ff'],c=kind==='star'?star:pink;
   for(let i=0;i<34;i++){const p=document.createElement('i'),s=kind==='star'?4+i%4*2:9+i%5*3;p.style.cssText='position:absolute;left:'+((i*37)%100)+'%;top:-30px;width:'+s+'px;height:'+s*(kind==='star'?1:.78)+'px;background:'+c[i%c.length]+';border-radius:'+(kind==='star'?'50%':'90% 10% 90% 20%');box.append(p);p.animate([{transform:'translate(0,0) rotate(0)',opacity:0},{opacity:.95,offset:.1},{opacity:.9,offset:.8},{transform:'translate('+((i%7-3)*42)+'px,'+(innerHeight+60)+'px) rotate('+(i%2?-1:1)*(240+i*9)+'deg)',opacity:0}],{duration:2600+i%6*420,delay:i*55,easing:'cubic-bezier(.3,.2,.6,1)',fill:'both'})}
   setTimeout(()=>box.remove(),7200)
 }
 // 그 트리를 그 모양으로 가득 편다
 async function spread(key,kind,ok){
   const g=made[key];if(new URLSearchParams(location.search).get('g')!==g)LT.go('/tree?g='+g+'&tour=1',{wear:kind});
   if(!await until(()=>TreePage.tree&&TreePage.tree.given===g&&!$('treePage').hidden)||!ok())return false;
   await until(()=>$('treeShape').childElementCount);if(!ok())return false;TreePage.rest();
   // 새 트리가 다 선 뒤에 가득 편다. 먼저 누르면 여는 길에서 도로 작아져, 커진 것을 보고 넘어간다
   for(let n=0;n<8&&innerWidth>760&&ok()&&!document.querySelector('#treePage:is(.big,.bigStage,.held)');n++){$('seeBig').click();await wait(220)}
   await wait(200);hush();return ok()
 }
 // 재생기가 앉는 자리: 책은 가득 펴면 스스로 소리 없이 튼다. 달력과 LP 는 그 안의 사진과 ▶ 를 눌러야 그 자리에서 돈다(TreePage.play 로 틀면 가운데 창이 모양을 가린다)
 async function film(k,ok){
   const l=TreePage.tree.moments,i={calendar:9,vine:4,wall:Math.max(0,l.findIndex(m=>m.id===D.h2h?.[0]?.[0]))}[k]||0;
   if(k==='calendar'){TreePage.show(l[9].momentKey);await wait(1100);if(ok())deep('.leafday.top .node',$('treeShape'))[0]?.click()}
   else if(k==='lp'){await wait(300);if(ok())deep('.lpMain',$('treeShape'))[0]?.click()}
   else if(k==='book'&&innerWidth>760){await wait(1100);if(ok()&&!TreePage.on)deep('.bkPhoto .node',$('treeShape'))[0]?.click()}      // 이미 폈던 책은 다시 저절로 틀지 않는다
   else{if(['vine','mind','path','wall','index'].includes(k)){await tap(i,ok,['vine','mind'].includes(k));if(!ok())return}TreePage.play(l[i].momentKey)}
   for(let n=0;n<9;n++){await wait(700);if(!ok()||TreePage.playing)return;if(k!=='lp'||n>1)TreePage.resume()}
   if(ok())tell({tour:'skip'})      // 틀리지 않는 영상이면 까만 화면을 두지 않고 다음 장면으로
 }
 // 손가락이 와서 누른다. grow 면 누른 사진이 가운데로 커진 다음 영상이 켜진다(재생기 위에 얹지 않는다)
 async function tap(i,ok,grow){
   const n=deep('.node',$('treePage')).find(x=>[x.dataset.pick,x.dataset.i,x.parentNode?.dataset?.i].includes(String(i))&&x.getClientRects().length);if(!n||still())return;const r=n.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;if(x<0||y<0||x>innerWidth||y>innerHeight)return;
   const f=document.createElement('i');f.style.cssText='position:fixed;left:-22px;top:-22px;width:44px;height:44px;border-radius:50%;background:#fff9;border:3px solid #fff;box-shadow:0 4px 18px #0007;z-index:90;pointer-events:none';document.body.append(f);const at9=(a,b,s=1)=>'translate('+a+'px,'+b+'px) scale('+s+')';
   await f.animate([{transform:at9(Math.min(innerWidth-30,x+190),innerHeight+30),opacity:0},{opacity:1,offset:.3},{transform:at9(x,y)}],{duration:520,easing:'cubic-bezier(.3,.1,.2,1)',fill:'forwards'}).finished;n.animate([{scale:1},{scale:.86},{scale:1.12},{scale:1}],{duration:360,easing:'ease-out'});await f.animate([{transform:at9(x,y,1)},{transform:at9(x,y,.62)},{transform:at9(x,y,1)}],{duration:260}).finished;f.remove();if(!ok()||!grow)return;
   const im=n.querySelector('img'),c=document.createElement('i'),w=Math.min(innerWidth,innerHeight*16/9),h=w*9/16;c.style.cssText='position:fixed;z-index:80;pointer-events:none;background:#000 center/cover;box-shadow:0 20px 60px #0009;'+(im?.src?'background-image:url('+im.src+')':'');document.body.append(c);const rect=(a,b,w,h,q)=>({left:a+'px',top:b+'px',width:w+'px',height:h+'px',borderRadius:q});
   await c.animate([rect(r.left,r.top,r.width,r.height,'50%'),rect((innerWidth-w)/2,(innerHeight-h)/2,w,h,'0px')],{duration:460,easing:'cubic-bezier(.3,.7,.2,1)',fill:'forwards'}).finished;setTimeout(()=>c.remove(),60)
 }
 // 점수표 끝: 자랑 그림 셋을 부채로
 async function fan(ids,ok){
   const faces=[LEMONS[0],LEMONS[2],LEMONS[1]],cards=await Promise.all(ids.map((id,i)=>book.brag.draw(book.report.sheet(id),Brand.ids.includes(faces[i])?faces[i]:Brand.now,1080,1350)));if(!ok())return;
   const box=document.createElement('div');box.id='tourFan';box.style.cssText='position:fixed;inset:0;display:grid;place-items:center;background:radial-gradient(circle at 50% 42%,#2a2733,#0f0f14 72%)';const h=Math.min(innerHeight*.8,innerWidth*.62),w=h*.8,spot=innerWidth<620?[[-w*.42,-8],[w*.42,8],[0,0]]:[[-w*.92,-7],[w*.92,7],[0,0]];
   [1,2,0].forEach((c,k)=>{const n=cards[c],[x,r]=spot[k];n.style.cssText='position:absolute;height:'+h+'px;width:'+w+'px;border-radius:20px;box-shadow:0 22px 50px #0009;transform:translateX('+x+'px) rotate('+r+'deg)'+(k<2?' scale(.86)':'');box.append(n);if(!still())n.animate([{transform:'translateY('+innerHeight+'px) rotate('+r*3+'deg) scale(.8)',opacity:0},{transform:n.style.transform,opacity:1}],{duration:620,delay:k*170,easing:'cubic-bezier(.2,1.25,.4,1)',fill:'backwards'})});
   ($('journey')?.open?$('journey'):document.body).append(box)
 }
 async function scene(d){
   soonK='';lit9=performance.now()+(d.tour==='mind'?4000:d.tour==='vine'?2500:0);const me=++run,ok=()=>me===run,k=d.tour;back();root.dataset.scene=k;if(['pitch','report','grow','play'].includes(k))TreePage.rest();
   if(k==='pitch'){pitch??=await import('/v51/show11.js');await pitch.ready9;if(!ok())return;const [who]=lend([['bp',DW('bp'),18,40,6]]);await pitch.open(who,{kind:'fan',lang:'ko'});if(!ok())return;tell({tour:'on',scene:k});for(let n=0;n<8;n++){await wait(n?1500:1700);if(!ok())return;if(pitch.live.playing)await wait(3200);if(!ok())return;pitch.next()}return}      // 영상이 든 장은 노래가 들리게 조금 더 머문다
   if(k==='report'){book??={report:await import('/v51/report11.js'),brag:await import('/v51/brag11.js')};await book.report.ready;if(!ok())return;const ids=lend([['enha',DW('enha'),10,52,9],['nmixx',DW('nmixx'),10,24,9],['bnd',DW('bnd'),10,9,3]]);book.report.open(ids[0]);tell({tour:'on',scene:k});await wait(3900);if(ok())await fan(ids,ok);return}
   if(k==='grow'){TreePage.rest();const t=SITE.trees[+made.grow.slice(1)];Cheer.open(t,T('n30ThisTreeIsFull'));tell({tour:'on',scene:k});for(const [i,ms] of [[1,350],[2,800],[3,850]]){await wait(ms);if(!ok())return;$('cheerSteps').children[i]?.click()}return}
   if(k==='play'){
     TreePage.rest();Arcade.open('cup');const pack=await until(()=>deep('button,article',document).find(n=>n.textContent.trim().startsWith(DW('ive'))&&n.querySelector('img')&&n.getClientRects().length));if(!ok())return;tell({tour:'on',scene:k});if(!pack)return;await wait(1100);if(!ok())return;pack.click();
     const eight=await until(()=>deep('[data-n="8"]')[0]);await wait(700);if(!ok())return;eight?.click();for(const i of [1,0,1]){const b=await until(()=>deep('.rival').length>1&&deep('.rival'));await wait(2300);if(!ok()||!b)return;(deep('.rival')[i]||b[0]).click()}return
   }
   const pops=['vine','mind'].includes(k);if(pops)$('treeShape').style.opacity='0';const good=await spread(k,k,ok);if(!good){$('treeShape').style.opacity='';return}
   if(pops){await until(()=>buds().length>4,3000);await wait(150);const l=buds();fold(l);$('treeShape').style.opacity='';tell({tour:'on',scene:k});await wait(250);if(!ok()){l.forEach(n=>n.style.scale='');return}burst(l,85,k==='vine'?'star':'');
     // 다 피고 나면 하나를 눌러 영상까지. 마인드맵은 둥글게 → 감정별 → 차례로를 보여 준 뒤
     await wait(k==='mind'?1050:900);if(!ok())return;if(k==='mind')for(const w of [T('mapByFeel'),T('mapInOrder')]){deep('button').find(n=>n.textContent.includes(w)&&n.getAttribute('aria-pressed')==='false'&&n.getClientRects().length)?.click();await wait(850);if(!ok())return}
     if(innerWidth<=760&&k==='vine')return;void film(k,ok);return}
   if(k==='wall'){TreePage.rest();if(innerWidth>760){makePlayer.last?.drop();prime('wall')}}tell({tour:'on',scene:k});if(k==='path')await wait(700);if(!ok())return;if(k==='wall'&&innerWidth<=760)return;      // 폰의 영상 벽: 틀지 않고 벽이 도는 것을 보여 준다. 손으로 밀면 따라 돈다
   if(k==='wall'){await wait(2200);if(!ok())return}void film(k,ok)      // 영상 벽은 돌다가 하나가 앞으로 나온다
 }
 // 다음 장면의 영상을 소리 없이 그 초에 걸어 둔다. 차례가 오면 사진을 거치지 않고 바로 나온다. 그동안 트리 화면이 준비하거나 거두는 것은 막는다
 const SPOT9={book:0,lp:0,calendar:9,vine:4,mind:0,index:0,path:0,wall:-1},warm0=makePlayer.warm,cool0=makePlayer.cool;let prime9='',late9=0;
 makePlayer.warm=(m,quiet)=>prime9&&prime9!==m?.id?Promise.resolve(false):warm0(m,quiet);makePlayer.cool=()=>{if(!prime9)cool0()};
 function prime(k){if(innerWidth<=760&&['wall','vine'].includes(k))return;hushYT();if(!window.YT?.Player?.hushed){clearTimeout(late9);late9=setTimeout(()=>prime(k),120);return}      // 소리 없이 만드는 장치가 선 뒤에만 건다
  const t=SITE.trees[+String(made[k]||'').slice(1)],m=t?.moments[k==='wall'?t.moments.findIndex(x=>x.id===D.h2h?.[0]?.[0]):SPOT9[k]];if(!m)return;prime9=m.id;void warm0(m,!on9)}
 // 지금 장면의 영상이 나온 다음에 준비한다(먼저 하면 지금 것이 밀린다)
 let soonK='',lit9=0;setInterval(()=>{if(soonK&&!held&&(makePlayer.last?.playing()&&performance.now()-lit9>1200||performance.now()-lit9>9000)){const k=soonK;soonK='';prime(k)}},300);
 // 지나간 뒤에는 이 창의 어떤 재생기도 다시 켜지지 않게 붙잡는다
 let rest9=false;setInterval(()=>{if(!rest9||!window.YT?.get)return;const all=r=>{r.querySelectorAll('iframe[src*="youtube"]').forEach(f=>{try{const p=YT.get(f.id),z=p.getPlayerState();if(z===1||z===3)p.pauseVideo()}catch{}})};all(document);document.querySelectorAll('*').forEach(n=>{if(n.shadowRoot)all(n.shadowRoot)})},400);
 addEventListener('message',e=>{if(e.origin!==location.origin||e.source!==parent||!e.data?.tour)return;const k=e.data.tour;
  if(k==='sound'){tone9(!!e.data.on,e.data.vol);return}
  if(k==='soon'){soonK=String(e.data.k||'');return}
  if(k==='hold'){held=!!e.data.on;document.querySelectorAll('iframe[src*="youtube"]').forEach(f=>{try{const p=YT.get(f.id),s=p.getPlayerState();if(held&&(s===1||s===3)){p.pauseVideo();f.dataset.held='1'}else if(!held&&f.dataset.held){delete f.dataset.held;p.playVideo()}}catch{}});return}
  held=false;rest9=k==='rest';if(k==='rest'){run++;folded.forEach(n=>n.style.scale='');folded=[];back();TreePage.rest()}
  else{if('on' in e.data)tone9(!!e.data.on,e.data.vol);void scene(e.data)}});
 addEventListener('pointerdown',()=>tell({tour:'touch'}),true);
 until(()=>SITE.trees.length&&TreePage.tree,20000).then(()=>{TreePage.rest();garden();prime('book');tell({tour:'ready'});setTimeout(()=>SITE.trees[+made.grow.slice(1)].moments.forEach(m=>new Image().src='https://i.ytimg.com/vi/'+m.id+'/mqdefault.jpg'),5000)})      // 아직 안 보이는 동안에는 틀지 않는다
}
