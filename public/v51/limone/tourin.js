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
 for(const [k,v] of [['how.all','1'],['tasteAsked','1'],['pal.rest','1'],['voice','0'],['fx','off'],['limoOut','0'],['how.doorDone','1']])mem.set('lt72.'+k,v);
 const put=history.replaceState.bind(history);history.pushState=(s,t,u)=>put({...s,big:undefined,film:undefined},t,u);history.back=()=>{};
 // 재생기는 언제나 소리 없이(누가 이 칸의 이름을 눌렀어도): 만들 때 소리를 끄고, 켜는 길을 막는다
 const hushYT=()=>{const Y=window.YT;if(!Y?.Player||Y.Player.hushed)return;const P=Y.Player,N=function(a,o={}){const p=new P(a,{...o,playerVars:{...o.playerVars,mute:1}});p.unMute=()=>{};return p};N.prototype=P.prototype;N.hushed=true;Y.Player=N};setInterval(()=>{hushYT();document.querySelectorAll('iframe[src*="youtube"]').forEach(f=>{try{const p=YT.get(f.id);if(p&&p.isMuted?.()===false)p.mute()}catch{}})},300);

 // 시연 안에서는 가입 창도 놀이의 첫 안내도 띄우지 않는다
 Guide.seen=()=>true;
 for(const id of ['join','welcome'])for(const d of document.querySelectorAll('#'+id))d.showModal=()=>{};
 let held=false;const nap=ms=>new Promise(r=>setTimeout(r,ms)),wait=async ms=>{await nap(ms);while(held)await nap(120)},until=async(f,ms=6000)=>{for(let t=0;t<ms;t+=80){let v;try{v=f()}catch{}if(v)return v;await wait(80)}return null},tell=o=>parent.postMessage(o,location.origin),still=()=>matchMedia('(prefers-reduced-motion:reduce)').matches;let run=0,timer=0;
 const deep=(q,r=document)=>{let l=[...r.querySelectorAll(q)];r.querySelectorAll('*').forEach(n=>{if(n.shadowRoot)l=l.concat(deep(q,n.shadowRoot))});return l};
 const DAY=864e5;
 // ---------- 보여 줄 트리 ----------
 const FEEL=['하트','멋짐','귀여움','별','물방울'],D=DATA,made={};
 // 보기용 메모. 우리가 쓴 보기이고 누구의 진짜 메모가 아니다
 const MEMO={twice:DW('tiTwice').split('|'),svt:DW('tiSvt').split('|')};
 const rows=(k,who)=>(D[k]||[]).map(([id,s,f,note,title],i)=>({id,start:Math.max(0,s-2),hit:s,end:s+12,whole:false,vertical:false,ticks:[],shape:f||FEEL[(i*3+1)%5],note,memo:(MEMO[k]||[])[i]||'',videoTitle:title,people:who?['u:'+who]:undefined,comments:0,likes:0}));
 const zip=(...l)=>{const o=[];for(let i=0;i<20;i++)for(const a of l)if(a[i])o.push(a[i]);return o};
 function plant(key,name,who,face,skin,ms,days=24){const now=Date.now(),n=ms.length,t={name,who,boardId:'',kind:'basic',firstSavedAt:now-days*DAY,skin,characterId:face,moments:ms.map((m,i)=>({...m,at:now-Math.round((n-1-i)**1.15*days/((n-1)**1.15||1))*DAY,momentKey:'s-tr'+key.slice(0,4).padEnd(4,'0')+String(i).padStart(3,'0')}))};made[key]='s'+(SITE.trees.push(t)-1);return t}
 function garden(){
   const L=LEMONS;plant('vine',DW('ti_vine'),DW('aespa'),L[1],'vine',rows('aespa').slice(0,16));plant('mind',DW('ti_mind'),DW('ive'),L[2],'mind',rows('ive').slice(0,14));
   plant('book',DW('ti_book'),DW('twice'),L[0],'book',rows('twice').slice(5,13));plant('lp',DW('ti_lp'),DW('liveWho'),L[6],'lp',[0,2,3,5].map(i=>rows('live')[i]).filter(Boolean));
   {const t=plant('calendar',DW('ti_calendar'),DW('svt'),L[5],'calendar',rows('svt'),26),d=i=>{const x=new Date(t.moments[i].at);return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0')};t.looks={loveDay:d(0),dayNotes:{[d(9)]:[{t:DW('tiN1'),c:0},{t:DW('tiN2'),c:1}],[d(11)]:[{t:DW('tiN3'),c:2}],[d(13)]:[{t:DW('tiN4'),c:3}]}}}plant('index',DW('ti_index'),DW('skz'),L[3],'index',rows('skz').slice(0,10));plant('path',DW('ti_path'),DW('riize'),L[4],'path',rows('riize').slice(0,10));
   plant('wall',DW('ti_wall'),'',L[1],'wall',zip(rows('bp'),rows('svt'),rows('nmixx'),rows('riize'),rows('ive'),rows('skz')).slice(0,24));plant('grow',DW('ti_grow'),'',L[0],'love',zip(rows('aespa'),rows('skz'),rows('twice'),rows('riize'),rows('bp'),rows('svt')).slice(0,30),21)
 }
 const back=()=>{clearInterval(timer);$('cheer').close();try{if(Arcade.on)Arcade.shut()}catch{}};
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
   const l=TreePage.tree.moments;
   if(k==='calendar'){TreePage.show(l[9].momentKey);await wait(1100);if(ok())deep('.leafday.top .node',$('treeShape'))[0]?.click()}
   else if(k==='lp'){await wait(300);if(ok())deep('.lpMain',$('treeShape'))[0]?.click()}
   else if(k==='book'&&innerWidth>760){await wait(1100);if(ok()&&!TreePage.on)deep('.bkPhoto .node',$('treeShape'))[0]?.click()}      // 이미 폈던 책은 다시 저절로 틀지 않는다
   else TreePage.play(l[k==='index'?1:0].momentKey);
   for(let n=0;n<9;n++){await wait(700);if(!ok()||TreePage.playing)return;TreePage.resume()}
   if(ok())tell({tour:'skip'})      // 틀리지 않는 영상이면 까만 화면을 두지 않고 다음 장면으로
 }
 async function scene(d){
   const me=++run,ok=()=>me===run,k=d.tour;back();root.dataset.scene=k;
   if(k==='grow'){TreePage.rest();const t=SITE.trees[+made.grow.slice(1)];Cheer.open(t,T('n30ThisTreeIsFull'));tell({tour:'on',scene:k});for(const [i,ms] of [[1,350],[2,800],[3,850]]){await wait(ms);if(!ok())return;$('cheerSteps').children[i]?.click()}return}
   if(k==='play'){
     TreePage.rest();Arcade.open('cup');const pack=await until(()=>deep('button,article',document).find(n=>n.textContent.trim().startsWith(DW('ive'))&&n.querySelector('img')&&n.getClientRects().length));if(!ok())return;tell({tour:'on',scene:k});if(!pack)return;await wait(1100);if(!ok())return;pack.click();
     const eight=await until(()=>deep('[data-n="8"]')[0]);await wait(700);if(!ok())return;eight?.click();for(const i of [1,0,1]){const b=await until(()=>deep('.rival').length>1&&deep('.rival'));await wait(2300);if(!ok()||!b)return;(deep('.rival')[i]||b[0]).click()}return
   }
   const pops=['vine','mind'].includes(k);if(pops)$('treeShape').style.opacity='0';const good=await spread(k,k,ok);if(!good){$('treeShape').style.opacity='';return}
   if(pops){await until(()=>buds().length>4,3000);await wait(150);const l=buds();fold(l);$('treeShape').style.opacity='';tell({tour:'on',scene:k});await wait(250);if(ok())burst(l,85,k==='vine'?'star':'');else l.forEach(n=>n.style.scale='');return}
   tell({tour:'on',scene:k});if(k==='path')await wait(2900);if(!ok())return;if(k==='wall'&&innerWidth<=760)return;      // 폰의 영상 벽: 틀지 않고 벽이 도는 것을 보여 준다. 손으로 밀면 따라 돈다
   void film(k,ok)
 }
 addEventListener('message',e=>{if(e.origin!==location.origin||e.source!==parent||!e.data?.tour)return;const k=e.data.tour;
  if(k==='hold'){held=!!e.data.on;document.querySelectorAll('iframe[src*="youtube"]').forEach(f=>{try{const p=YT.get(f.id),s=p.getPlayerState();if(held&&(s===1||s===3)){p.pauseVideo();f.dataset.held='1'}else if(!held&&f.dataset.held){delete f.dataset.held;p.playVideo()}}catch{}});return}
  held=false;if(k==='rest'){run++;folded.forEach(n=>n.style.scale='');folded=[];back();TreePage.rest()}
  else scene(e.data)});
 addEventListener('pointerdown',()=>tell({tour:'touch'}),true);
 until(()=>SITE.trees.length&&TreePage.tree,20000).then(()=>{TreePage.rest();garden();tell({tour:'ready'});setTimeout(()=>SITE.trees[+made.grow.slice(1)].moments.forEach(m=>new Image().src='https://i.ytimg.com/vi/'+m.id+'/mqdefault.jpg'),5000)})      // 아직 안 보이는 동안에는 틀지 않는다
}
