// #3376 대문의 맡기기 시연. 실제 에이전트 코드, 계정, 저장, API를 전혀 부르지 않는다.
// 11판 agent/data.json에서 공개 영상 번호·예시 날짜·느낌만 옮긴 고정 예시.
import {DW} from './door-words.js';
const KEYS=['wave','heart','sleep','laugh','glasses','phones','rewind'],NAMES=['레미','로지','루나','팡이','라임','모니','또리'];
const ACC=['#a87400','#cf4630','#7257dc','#bd5a0a','#5b8511','#1c8269','#3565cf'],DARK=['#ffe04d','#ff9480','#b9a8ff','#ffb35c','#d6f77a','#7fe0c8','#8fb8ff'];
const COLORS=['#ff98be','#ffb454','#8aceff','#c3a3ff','#7fd69a'];
const BASE=[['13',[['zzKUi17erkM',0],['K1Gg6Kc7OaE',3]]],['14 · 15',[['kSGVPn6MyaM',3],['oTH2PF4sU1U',0],['CnzAGiaWszQ',1,false]]],['17 · 18',[['eTYxHufMZkQ',2],['afwP0Mp51UE',1],['AL9emfp3B2Y',1,false]]],['19',[['bjXOaY3yT_w',1],['U9gqHwKVaGU',1,false]]],['20',[['nmWzH0tAqMo',4],['gIxTGKYJ_I0',4]]],['21',[['aiPG4oxDTDo',0],['bgq8c42xpTM',1],['jVkPk5bDZ_E',4]]],['22 · 23',[['nnpUJIW8r80',0],['a6amF-_-TNc',2]]]].map(([day,items])=>['12월 '+day+'일',items]);
const OFFICIAL=[['ycXOH2b32sQ','logbook 244'],['RHqX2YK_Yx8','logbook 245'],['5NLhG-nexiw','logbook 246'],['HUEq49fS1xA','logbook 247'],['gZZ2nrPkW2o','2026 크리스마스 메시지'],['XKGSKS-0qVU','Yeah we go UP · 경호팀과']];
const FUN=[['l6hYGYGiz7k','우영이 여상 앞에서만 말이 길어지는 이유'],['RoRF3FiinNo','여상이의 엉뚱미'],['xPiIab0YDKU','계란후라이 장인 여상'],['G4x6BO5WmX8','옥상에서 식빵 먹는 선배 여상'],['ERi1FSI31q0','아는 형님 · 친누나 이야기']];
const thumb=id=>'https://i.ytimg.com/vi/'+id+'/hqdefault.jpg';
const PROMPT='바빠서 여상이 놓쳤어. 챙겨 줘',NEXT='나 여상이한테 빠졌어. 이제 뭐 봐?';
const STOP='<path d="M7 5h3.6v14H7zM13.4 5H17v14h-3.6z" fill="currentColor"/>',RUN='<path d="M8 5v14l11-7z" fill="currentColor"/>';
const line=d=>'<path d="'+d+'" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>';
const svg=d=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+d+'</svg>';
// iframe는 보기만 한다. 소스 문서에는 실행 스크립트·폼·사용자 자료가 없고 CSP로 통신도 막는다.
const DOC='<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'self\' \'unsafe-inline\'; img-src \'self\' https://i.ytimg.com; font-src \'self\'; connect-src \'none\'; form-action \'none\'"><link rel="stylesheet" href="/fonts/pretendard/pretendardvariable-dynamic-subset.css"><link rel="stylesheet" href="/v51/agent/tree.css"><style>#world,.mo,#rosie{pointer-events:none}#f{pointer-events:none}#log{scroll-behavior:auto}.demoPaused *{animation-play-state:paused}#grip{pointer-events:none}.demoList{font-size:15px}.demoList div{display:flex;align-items:center;gap:9px}.demoList img{width:48px;height:30px;object-fit:cover;border-radius:7px}</style></head><body><div id="app"><main id="stage"><div id="tbox"><div id="tview"><div id="world"><svg id="wood" aria-hidden="true"></svg><div id="rosie"><svg viewBox="0 0 100 100" class="ring" aria-hidden="true"><circle class="rb" cx="50" cy="50" r="46"/><circle class="rp" cx="50" cy="50" r="46"/></svg><img alt=""></div></div></div></div></main><section id="talk" aria-label="시연"><div id="grip"><i></i></div><p id="peek"></p><div id="log"></div><div id="quick" hidden></div><div id="f"><input id="i" readonly tabindex="-1"><button id="go" type="button" tabindex="-1" aria-label="맡기기">'+svg(line('M12 19V6M6 11l6-6 6 6'))+'</button></div></section></div></body></html>';
function sample(doc,id,phase){
 const $=s=>doc.querySelector(s),el=(tag,cls,text)=>{const e=doc.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e};
 const dark=document.documentElement.dataset.theme==='dark';doc.documentElement.dataset.mode=dark?'dark':'light';doc.documentElement.style.setProperty('--a',(dark?DARK:ACC)[id]);
 const view=$('#tview'),world=$('#world'),wood=$('#wood'),pal=$('#rosie'),log=$('#log'),inp=$('#i'),name=NAMES[id],picture='/v5/lemon/'+KEYS[id]+'.png';
 pal.querySelector('img').src=picture;inp.placeholder=name+(id===4?'이에게':'에게')+' 맡길 말';inp.value=phase===0?PROMPT:'';
 const groups=[...BASE,...(phase>=1?[['이번 주 공식 영상',OFFICIAL.map(x=>[x[0],4]),phase===1]]:[]),...(phase>=4?[['웃긴 여상',FUN.map(x=>[x[0],1])]]:[])];
 // 11판 나무의 계산: 날짜 가지는 아래부터 번갈아, 화면 높이와 폭에 맞춰 원과 가지 크기를 정한다.
 const W=Math.max(300,view.clientWidth),half=W/2,ph=doc.documentElement.clientWidth<=900,vh=view.clientHeight,full=ph?Math.max(380,$('#app').clientHeight-128):vh;
 const u=Math.round(Math.max(46,Math.min(ph?56:104,(full-288)/6.1*(ph?.94:.8),(half-48)/3))),tw=Math.max(5,u*.1),start=tw+10+u/2,max=ph?3:Math.max(3,Math.floor((half-8-start-u/2)/(u*1.16)+1.001)),step=ph?Math.max(u+3,(half-8-start-u/2)/2):u*1.16,up=[u*.5,u*.5+(u+56)*.5],geo=[];
 for(const [i,[label,items,pending]] of groups.entries()){
  const sd=i%2,dir=sd?1:-1,two=items.length>max,cols=two?Math.ceil(items.length/2):items.length,dip=Math.round(u*.24),yc=up[sd]+(two?u+46:dip+34);up[sd]=yc+u+22;
  const len=start+(cols-1)*step+u/2+6,rise=Math.min(16,len*.06),points=items.map((it,k)=>{const x=start+(two?Math.floor(k/2):k)*step;return {it,x:half+dir*x,up:yc+rise*x/len+(two&&k%2?-(u/2+9):u/2+6)}});
  geo.push({label,pending,dir,yc,len,rise,points,labUp:yc-(two?u+20:dip+8)});
 }
 const top=Math.max(...up)-6,rs=Math.max(56,Math.round(u*1.12)),ground=u*.45+22,H=Math.max(vh,Math.ceil(ground+top+rs*.95+24)),gy=H-ground,ty=gy-top;
 world.style.width=W+'px';world.style.height=H+'px';world.style.setProperty('--u',u+'px');world.style.setProperty('--rs',rs+'px');
 wood.setAttribute('width',W);wood.setAttribute('height',H);wood.setAttribute('viewBox','0 0 '+W+' '+H);
 let paths='<ellipse class="gr" cx="'+half+'" cy="'+(gy+8)+'" rx="'+Math.min(W*.46,u*4.4)+'" ry="'+u*.26+'"/><path class="tr" d="M'+(half-u*.2)+','+gy+' L'+(half-tw*.6)+','+ty+' H'+(half+tw*.6)+' L'+(half+u*.2)+','+gy+' Z"/>';
 for(const e of world.querySelectorAll('.mo,.gh,.lab'))e.remove();
 for(const g of geo){
  const y=gy-g.yc,x=half+g.dir*g.len;if(!g.pending)paths+='<path class="lm" d="M'+half+','+(y+u*.24)+' Q'+(half+g.dir*g.len*.3)+','+(y+3)+' '+x+','+(y-g.rise)+'"/><ellipse class="lf" cx="'+(x+g.dir*u*.1)+'" cy="'+(y-g.rise-u*.05)+'" rx="'+u*.13+'" ry="'+u*.06+'" transform="rotate('+(g.dir>0?-28:28)+' '+x+' '+(y-g.rise)+')"/>';
  for(const [k,q] of g.points.entries()){const n=el('div',(g.pending?'gh seen':'mo')+(q.it[2]!==false?' tall':'')),im=el('img');im.src=thumb(q.it[0]);im.alt='';n.style.setProperty('--c',COLORS[q.it[1]]);n.style.transform='translate('+(g.pending?half+(k%3-1)*u*.95-u/2:q.x-u/2)+'px,'+(g.pending?ty-u*.1+Math.floor(k/3)*u*.7:gy-q.up-u/2)+'px)';n.append(im);world.append(n)}
  if(g.pending)continue;const lab=el('p','lab',g.label);lab.style.top=(gy-g.labUp)+'px';lab.style[g.dir>0?'left':'right']=(half+start-u/2)+'px';world.append(lab);
 }
 for(let k=0;k<5;k++)paths+='<circle cx="'+(half+(k-2)*u*.18)+'" cy="'+(ty-u*.33+Math.abs(k-2)*u*.12)+'" r="'+u*.075+'" fill="'+COLORS[k]+'"/>';
 wood.innerHTML=paths;pal.style.transform='translate('+(half+u*.5-rs/2)+'px,'+(ty-rs*.8)+'px)';pal.classList.toggle('work',phase===1||phase===3);view.scrollTop=0;
 log.replaceChildren();const say=(who,text)=>log.append(el('div','b '+who,text)),steps=text=>{const list=el('ol','steps');list.append(el('li','ok',text));log.append(list)},list=items=>{const c=el('div','card demoList');for(const [v,title] of items){const row=el('div'),im=el('img');im.src=thumb(v);im.alt='';row.append(im,el('span','',title));c.append(row)}log.append(c)};
 if(phase>=1){say('me',PROMPT);say('ro','이번 주 공식 영상부터 볼게.');steps('여섯 개 찾았어')}
 if(phase>=2){say('ro','여섯 개, 다 보면 55분. 1분만 있으면 2026 크리스마스 메시지부터.');list(OFFICIAL);say('ro','여상이 몇 분에 나오는지는 나도 몰라. 영상 속은 내가 못 봐. 보다가 멈추면 그 자리를 적어 둘게.')}
 if(phase>=3){say('me',NEXT);say('ro','네 순간부터 다 읽어 볼게.');say('ro','어느 쪽으로 더 가 볼까? 가지 끝에서 골라 줘.')}
 if(phase>=4){say('me','웃긴 여상');list(FUN)}
 log.scrollTop=log.scrollHeight;
}
export async function friendDemo(section,free,{lem,ldot,gap9}){
 const box=section.querySelector('#friendShow'),crew=section.querySelector('.crew'),say=section.querySelector('.oneSay'),dot=section.querySelector('#friendDot'),peek=section.querySelector('.peek');
 const root=box.attachShadow({mode:'open'}),style=new CSSStyleSheet(),response=await fetch('/v51/limone/door-tour.css');if(!response.ok)throw Error('friend style');await style.replace(await response.text());root.adoptedStyleSheets=[style];
 const el=(tag,cls)=>LT.el(tag,cls),tour=el('div','tour solo far'),head=el('div','tourHead'),ctl=el('div','tourCtl'),stage=el('div','tourStage');tour.dataset.k='agent';head.append(ctl);tour.append(head,stage);root.append(tour);
 let id=Math.max(0,KEYS.indexOf(Brand.now)),frame=null,timer=0,seen=false,paused=reduced()||!!navigator.connection?.saveData,phase=0,doc=null;
 const setLabel=()=>{say.replaceChildren(document.createTextNode(DW('friendLead')+' '));const em=el('em','');em.textContent='에이전트 '+NAMES[id];em.style.background=Brand.color(KEYS[id]);say.append(em,document.createTextNode((id===4?'이가':'가')+' 찾아서 트리에 심어 줘요'));dot.innerHTML=ldot(['lemon','pink','lilac','orange','lime','mint','sky'][id]);const old=peek.querySelector('.lemon');if(old)old.outerHTML=lem(id);peek.dataset.who=id;crew.querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-pressed',String(i===id)));requestAnimationFrame(gap9)};
 for(const [i,key] of KEYS.entries()){const b=LT.button('','',()=>choose(i),NAMES[i]+'에게 맡기기');b.dataset.crew=key;b.innerHTML=lem(i);crew.append(b)}crew.append(LT.el('span','',DW('friendCrew')));
 const draw=()=>{if(doc)sample(doc,id,phase)},delay=[900,5000,6200,6500,6800],clear=()=>{clearTimeout(timer);timer=0},running=()=>seen&&!paused&&free();
 const next=()=>{timer=0;if(!running()){rest();return;}if(++phase===5){id=(id+1)%KEYS.length;phase=0;setLabel()}draw();schedule()};
 const schedule=()=>{clear();if(doc&&running())timer=setTimeout(next,delay[phase])};
 const update=()=>{stop.innerHTML=svg(paused?RUN:STOP);stop.title=DW(paused?'go':'stop');stop.setAttribute('aria-label',stop.title);doc?.documentElement.classList.toggle('demoPaused',!running())};
 function open(){if(frame)return;frame=document.createElement('iframe');frame.className='ext';frame.title=DW('friendT')+' · '+DW('tr_tabs');frame.setAttribute('sandbox','allow-same-origin');frame.srcdoc=DOC;const f=frame;f.onload=()=>{if(frame!==f)return;doc=f.contentDocument;draw();tour.classList.add('live');update();schedule()};stage.append(frame)}
 function choose(n){id=(n+KEYS.length)%KEYS.length;phase=0;paused=false;setLabel();open();draw();update();schedule()}
 const knob=(cls,word,shape,act)=>{const b=LT.button(cls,'',act,DW(word));b.title=DW(word);b.innerHTML=svg(shape);ctl.append(b);return b};
 knob('','tr_again',line('M5 12a7 7 0 1 0 2.3-5.2L5 9M5 4v5h5'),()=>choose(id));const stop=knob('main','stop',STOP,()=>{paused=!paused;if(!paused)open();update();schedule()});knob('step9','tr_back1',line('M14.5 5.5 8 12l6.5 6.5'),()=>choose(id-1));knob('step9','tr_next1',line('M9.5 5.5 16 12l-6.5 6.5'),()=>choose(id+1));
 const bars=v=>{const r=document.documentElement;if(v&&innerWidth<=760)r.dataset.show='agent';else if(r.dataset.show==='agent')delete r.dataset.show};
 const play=()=>{if(seen&&!paused&&free()){open();bars(true);update();if(!timer)schedule()}},rest=()=>{clear();bars(false);doc?.documentElement.classList.add('demoPaused')};
 new IntersectionObserver(entries=>{seen=entries.at(-1).intersectionRatio>=.6;if(seen)play();else rest()},{threshold:[0,.6]}).observe(stage);
 new ResizeObserver(()=>{if(doc&&seen)draw()}).observe(stage);
 setLabel();update();return {play,rest,drop(){rest();frame?.remove();frame=doc=null;phase=0;tour.classList.remove('live')}};
}
