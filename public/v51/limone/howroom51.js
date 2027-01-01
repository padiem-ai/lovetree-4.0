// 러비톡의 두 사람 사용법은 놀이를 누르는 것이 아니라 그림으로만 보여 준다.
// 기존 사용법 그림판의 두 색·전화 모양을 쓰고, 실제 방·주소·재생기는 전혀 쓰지 않는다.
const CAPS=[['1',T('howroomCap1')],['2',T('howroomSend')],['',T('howroomCap3')],['3',T('howroomCap4')],['4',T('howroomCap5')],['',T('howroomCap6')],['',T('howroomCap7')]];
const CLIPS=[
 ['past','73','78.5','75','단무지 먹는데 왜 잘생겼어 ㅋㅋ'],
 ['talk','112','117','115','무대 보면 더 큰일 나'],
 ['laugh','132','138','135','나는 여기서 넘어갔어']
];
const WHO=['a','b','a'], TITLE=T('talkingInClips'), TOTAL=35000;
const FG='<svg viewBox="0 0 44 54" aria-hidden="true"><path d="M10 26V9a6 6 0 0 1 12 0v13l10 2a7 7 0 0 1 6 7v9a10 10 0 0 1-10 10h-8a10 10 0 0 1-8-4L4 37a4.5 4.5 0 0 1 6-6z"/></svg>';
const ICONS=['M6 5h2.6v14H6zM19 5.2v13.6L9.6 12z','M8 5.2v13.6L19 12z','M15.4 5H18v14h-2.6zM5 5.2v13.6l9.4-6.8z'];
const svg=d=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+d+'"/></svg>';
const fmt=t=>Math.floor(+t/60)+':'+String(Math.floor(+t%60)).padStart(2,'0');
const img=i=>'<img src="/v51/limone/play/'+CLIPS[i][0]+'.webp" alt="" draggable="false">';
const pic=(i,k)=>'<div class="qslot '+k+'"><div class="qth">'+img(i)+'</div></div>';
const field=(cls,text,on)=>'<div class="'+cls+(on?' now lit':'')+'"'+(on?' data-point=""':'')+'>'+text+'</div>';
const brand='<span class="qbr">LoveTree</span>';
const address='https://youtu.be/…'; // 화면에 적히는 예시 글일 뿐, 실제로 열 수 있는 주소가 아니다.
const compose=(i,k,selected,target)=>{
 const next=k==='a'?T('howroomSend'):T('post');
 return '<div class="q2 '+k+'">'+brand+pic(i,k)+field('qb',T('here'),target==='here')+
  '<div class="qtm">'+(selected?fmt(CLIPS[i][1])+' ~ '+fmt(CLIPS[i][2]):'')+'</div><div class="qseg'+(selected?' on':'')+'"><i></i></div>'+
  field('qf'+(selected?'':' emp'),selected?CLIPS[i][4]:T('howroomNote'),false)+field('qb'+(selected?'':' dis'),next,target==='send')+'</div>';
};
const bubble=(i,k,pop=false)=>'<div class="rrow '+(WHO[i]===k?'mine':'other')+' '+WHO[i]+(pop?' pop':'')+'"><span class="rb"><span class="th">'+img(i)+'</span><span class="bd"><span class="k">'+CLIPS[i][4]+'</span><span class="t">'+fmt(CLIPS[i][3])+'</span></span></span></div>';
const waiting='<div class="rrow other rwait"><span class="rb"><span class="k">' + T('howroomWaiting') + '</span><span class="tb">' + T('howroomResend') + '</span></span></div>';
function room(k,n,{wait=false,target='',pop=false,typed=false,picture=true}={}){
 const last=Math.min(1,Math.max(0,n-1));
 return '<div class="q3"><div class="qtop">'+brand+'<span class="tb'+(n>=2?' on':'')+'">' + T('howroomTree') + '</span></div>'+
  (picture?pic(last,WHO[last]):'')+'<div class="gctl">'+ICONS.map((d,j)=>'<span class="gi'+(j===1&&target==='play'?' now lit':'')+'"'+(j===1&&target==='play'?' data-point=""':'')+'>'+svg(d)+'</span>').join('')+'</div><div class="qlist">'+
  CLIPS.slice(0,n).map((_,i)=>bubble(i,k,pop&&i===n-1)).join('')+(wait?waiting:'')+'</div>'+
  field('qf bar'+(typed?'':' emp'),typed?address:T('howroomVideo'),target==='bar')+'</div>';
}
function message(link,target=false){
 return '<div class="q4"><div class="qmh">' + T('howroomMessage') + '</div><div class="qml">'+(link?'<span class="qlk in'+(target?' now lit':'')+'"'+(target?' data-point=""':'')+'><span class="u">lovetree.example/room?k=…</span><span class="s">'+TITLE+' · LoveTree</span></span>':'')+'</div></div>';
}
function first(typed,target){return '<div class="q1">'+brand+'<h1 class="qttl">'+TITLE+'</h1>'+field('qf'+(typed?'':' emp'),typed?address:T('howroomYoutube'),target)+'</div>'}
// 시작할 때 한 번, 제목 일곱 개와 연결되는 세부 그림의 시각표. [다음]은 각 제목의 대표 그림으로 넘긴다.
const FLOW=[
 [0,1,'a','address'],[1500,1,'a','typed'],[2400,1,'a','here'],[4700,1,'a','picked'],
 [6300,2,'a','send'],[9200,3,'a','link'],[10400,3,'b','link'],[12000,4,'b','link'],[14300,4,'b','play'],
 [17700,5,'b','bar'],[19500,5,'b','paste'],[20800,5,'b','here'],[23600,5,'b','picked'],
 [26600,6,'b','send'],[28800,6,'a','pop'],[32000,7,'a','tree']
];
const STILL=[FLOW[2],FLOW[4],FLOW[6],FLOW[8],FLOW[12],FLOW[14],FLOW[15]];
function screens(step,phase){
 if(step===1)return [phase==='address'||phase==='typed'?first(phase==='typed',true):compose(0,'a',phase==='picked',phase==='here'?'here':''),message(false)];
 if(step===2)return [compose(0,'a',true,'send'),message(false)];
 if(step===3)return [room('a',1,{wait:true}),message(true)];
 if(step===4)return [room('a',1,{wait:phase==='link'}),phase==='link'?message(true,true):room('b',1,{target:'play'})];
 if(step===5)return [room('a',1),phase==='bar'||phase==='paste'?room('b',1,{target:'bar',typed:phase==='paste'}):compose(1,'b',phase==='picked',phase==='here'?'here':'')];
 if(step===6)return phase==='send'?[room('a',1),compose(1,'b',true,'send')]:[room('a',2,{pop:true}),room('b',2)];
 return [room('a',3,{pop:true}),room('b',3,{pop:true})];
}
const fix=css=>css.replace(/:root/g,'.root').replace(/html\[/g,'.root[').replace(/html\s*,\s*body/g,'.root').replace(/(^|[}\s,])(html|body)(?=[\s{,.:])/g,'$1.root').replace(/(-?\d*\.?\d+)rem\b/g,'calc($1*var(--rem))');
const ownCSS=[
 ':host{display:block;width:100%;height:100%}.root{display:flex;align-items:center;justify-content:center;width:100%;height:100%;margin:0;background:var(--out);color:var(--ink);font-family:inherit;font-size:var(--rem);overflow:hidden}',
 '.h2 .qth img{object-fit:contain;background:var(--panel)}',
 '.h2[data-ph] .hfoot{height:44px;z-index:21}.h2[data-ph] .hfoot .tb{min-width:44px;height:44px;min-height:44px;flex:none;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;padding:0 10px}',
 '.h2 .hend{position:absolute;inset:0;z-index:20;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:calc(1.1*var(--rem));background:color-mix(in srgb,var(--bg) 86%,transparent)}',
 '.h2 .hend .go{height:60px;padding:0 34px;font-size:20px;max-width:100%}.h2 .hend .go svg{width:22px;height:22px}.h2 .hend .again{min-height:44px;min-width:44px;padding:0 12px;font-size:14px}',
 '.h2[data-calm=true] .qp,.h2[data-calm=true] .qtag,.h2[data-calm=true] .rrow.pop,.h2[data-calm=true] .rrow.pop .rb,.h2[data-calm=true] .qlk.in,.h2[data-calm=true] .hcap.in .n,.h2[data-calm=true] .hcap.in .tx{animation:none;transition:none}',
 '.h2[data-calm=true] .hfg,.h2[data-calm=true] .hring,.h2[data-calm=true] .hdim{display:none}',
 '.h2[data-calm=true] .hfoot .hrNext{font-weight:900}',
 '.root[data-calm=true] .app{transition:none}',
 '.h2 .hcap{z-index:12}.h2.spot .hdim{opacity:0;animation:howroomDim .9s both}@keyframes howroomDim{0%{opacity:0}15%,55%{opacity:.6}100%{opacity:0}}'
].join('\n');
let stylePromise=null;
function styles(){
 return stylePromise??=(Promise.all(['/v5/how2/v2.css','/v5/how2/room.css'].map(async u=>{
  const r=await fetch(u);if(!r.ok)throw Error('사용법 모양을 받지 못했어요');return r.text();
 })).then(a=>a.map(fix).join('\n')+ownCSS).catch(e=>{stylePromise=null;throw e}));
}
const el=(tag,cls,txt='')=>{const n=document.createElement(tag);if(cls)n.className=cls;n.textContent=txt;return n};
const rect=e=>e.getBoundingClientRect();
// 시연은 독립 대화창이다. 닫기는 반환 동작 하나뿐이며 실제 놀이에 요청을 보내지 않는다.
export async function prepare(){
 const css=await styles();
 return ({done})=>{
  const dlg=el('dialog');dlg.id='howRoom';dlg.setAttribute('aria-label',TITLE);
  dlg.style.cssText='position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;overflow:hidden;background:transparent;color:inherit;font:inherit;animation:none;border-radius:0;align-items:stretch;gap:0;box-sizing:border-box;box-shadow:none;text-align:left';
  const host=el('div','h2host'),sh=host.attachShadow({mode:'open'}),st=el('style','',css);
  const root=el('div','root'),app=el('div','app'),view=el('main','view'),sec=el('section','h2');
  const cap=el('div','hcap'),num=el('b','n'),tx=el('span','tx'),foot=el('div','hfoot'),skip=el('button','tb',T('skip')),next=el('button','tb hrNext',T('next2'));
  const phone=['a','b'].map((k,i)=>{const p=el('div','qp '+k),s=el('div','qs'),tag=el('div','qtag '+k,i?T('friend'):T('me'));p.setAttribute('aria-hidden','true');p.append(s);return {p,s,tag}});
  const fg=el('div','hfg'),dim=el('div','hdim');fg.setAttribute('aria-hidden','true');fg.innerHTML=FG;dim.append(...Array.from({length:4},()=>el('i')));
  root.dataset.bg=document.documentElement.dataset.theme==='light'?'light':'dark';root.dataset.calm=String(!!globalThis.Motion?.calm);cap.setAttribute('aria-live','polite');cap.append(num,tx);
  skip.type=next.type='button';foot.append(el('span','sp'),next,skip);
  sec.append(cap,...phone.flatMap(x=>[x.p,x.tag]),dim,fg,foot);view.append(sec);app.append(view);root.append(app);sh.append(st,root);dlg.append(host);document.body.append(dlg);
  const listeners=new AbortController(),listen={signal:listeners.signal};
  let closed=false,timer=0,begin=0,at=-1,step=1,calm=!!globalThis.Motion?.calm,ended=false,cover=null;
  const close=(notify=false)=>{if(closed)return;closed=true;clearTimeout(timer);listeners.abort();if(dlg.open)dlg.close();dlg.remove();if(notify)done?.()};
  const finish=()=>{
   clearTimeout(timer);ended=true;sec.dataset.ph='end';sec.classList.remove('spot','sw');fg.classList.remove('on');cap.hidden=true;next.hidden=true;
   cover=el('div','hend');const mine=el('button','go',T('makeMine')),again=el('button','tb again',T('watchAgain'));mine.type=again.type='button';mine.insertAdjacentHTML('afterbegin',svg(ICONS[1]));mine.onclick=()=>close(true);again.onclick=restart;cover.append(mine,again);sec.append(cover);mine.focus({preventScroll:true});
  };
  function fit(){
   const w=innerWidth,h=innerHeight,tall=w<700||w/h<.8,W=tall&&w>600?Math.min(w,Math.round(h*390/844)):w,o=tall?W/390:Math.max(.62,Math.min(W/1366,h/768));
   const f=tall?Math.max(22,22.5*o):Math.max(32,34*o),head=Math.round(tall?f*2.5+8*o:f*1.25+24*o),footH=44,tagH=tall?0:Math.round(38*o),ph=tall?h-head-footH:Math.round(h-head-footH-tagH-16*o),k=tall?o:Math.max(.6,ph/844);
   const pw=tall?W:Math.round(Math.max(390*k,358+16*k)),gap=tall?0:Math.round(56*o),px=tall?0:Math.round((W-pw*2-gap)/2),top=head+tagH+(tall?0:Math.round(6*o));
   root.dataset.v=tall?'tall':'wide';root.dataset.bg=document.documentElement.dataset.theme==='light'?'light':'dark';root.style.setProperty('--rem',Math.max(10,k*16).toFixed(3)+'px');app.style.width=W+'px';app.style.height=h+'px';
   sec.dataset.lay=tall?'tall':'desk';sec.style.setProperty('--o',(o*16).toFixed(2)+'px');sec.style.setProperty('--fs',(tall?Math.max(52,60*k):Math.max(64,84*o)).toFixed(1)+'px');
   cap.style.height=head+'px';cap.style.fontSize=f+'px';
   for(const [i,q] of phone.entries()){
    const x=px+i*(pw+gap)*(tall?0:1);Object.assign(q.p.style,{left:x+'px',top:top+'px',width:pw+'px',height:ph+'px',borderWidth:tall?Math.max(0,Math.min(.36*k*16,(W-356)/2))+'px':''});
    q.tag.style.left=(tall?8*k:x+(pw-q.tag.offsetWidth)/2)+'px';q.tag.style.top=(tall?(head-q.tag.offsetHeight)/2:head+2*o)+'px';
   }
   const q=phone[sec.dataset.who==='b'?1:0];cap.style.paddingLeft=(tall?q.tag.offsetWidth+18*k:12*o)+'px';cap.style.paddingRight=(tall?10*k:12*o)+'px';pointAt();
  }
  function pointAt(){
   const q=phone[sec.dataset.who==='b'?1:0],target=q.s.querySelector('[data-point]'),s=rect(sec);
   fg.classList.remove('on');sec.classList.remove('spot');
   if(calm||ended||!target)return;
   const r=rect(target),w=fg.offsetWidth,h=fg.offsetHeight,x=Math.max(0,Math.min(s.width-w,r.x-s.x+r.width*.76-w*.36)),y=Math.max(0,Math.min(s.height-h,r.y-s.y+r.height*.6-w*.08));
   const image=q.s.querySelector('.qth'),a=image?rect(image):null,over=a&&x+s.x<a.right&&x+s.x+w>a.left&&y+s.y<a.bottom&&y+s.y+h>a.top;
   if(!over){fg.style.transform='translate('+x+'px,'+y+'px)';fg.classList.add('on')}
   const p=a&&a.width&&a.height?a:null,R=(i,l,t,w,h)=>Object.assign(dim.children[i].style,{left:l+'px',top:t+'px',width:Math.max(0,w)+'px',height:Math.max(0,h)+'px'});
   if(!p){R(0,0,0,s.width,s.height);for(let i=1;i<4;i++)R(i,0,0,0,0)}
   else{const L=p.x-s.x,U=p.y-s.y,D=p.bottom-s.y,B=p.right-s.x;R(0,0,0,s.width,U);R(1,0,D,s.width,s.height-D);R(2,0,U,L,D-U);R(3,B,U,s.width-B,D-U)}
   sec.classList.add('spot');
  }
  function render(frame){
   const switched=sec.dataset.who!==frame[2];step=frame[1];sec.classList.remove('sw');if(switched&&!calm){void sec.offsetWidth;sec.classList.add('sw')}sec.dataset.step=String(step);sec.dataset.ph='play';sec.dataset.who=frame[2];sec.dataset.calm=root.dataset.calm=String(calm);
   num.textContent=CAPS[step-1][0];if(tx.textContent!==CAPS[step-1][1]){tx.textContent=CAPS[step-1][1];cap.classList.remove('in');if(!calm){void cap.offsetWidth;cap.classList.add('in')}}
   const pair=screens(step,frame[3]);phone.forEach((q,i)=>{q.s.innerHTML=pair[i];q.s.dataset.s=q.s.firstElementChild.className.startsWith('q1')?'m1':q.s.firstElementChild.className.startsWith('q2')?'m2':q.s.firstElementChild.className.startsWith('q3')?'rm':'msg'});
   if(calm)for(const q of phone)q.s.querySelectorAll('.pop,.in').forEach(n=>n.classList.remove('pop','in'));next.hidden=!calm;fit();
  }
  function tick(){
   if(closed||calm||ended)return;const elapsed=performance.now()-begin;
   if(elapsed>=TOTAL){finish();return}
   let i=FLOW.length-1;while(i>0&&FLOW[i][0]>elapsed)i--;
   if(i!==at){at=i;render(FLOW[i])}timer=setTimeout(tick,Math.max(10,(FLOW[i+1]?.[0]??TOTAL)-elapsed));
  }
  function restart(){
   clearTimeout(timer);cover?.remove();cover=null;ended=false;at=-1;cap.hidden=foot.hidden=false;calm=!!globalThis.Motion?.calm;
   if(calm)render(STILL[0]);else{begin=performance.now();tick()}
  }
  skip.onclick=()=>close(true);next.onclick=()=>{if(step===7)finish();else render(STILL[step])};
  dlg.addEventListener('cancel',e=>{e.preventDefault();close(true)},listen);
  window.addEventListener('resize',fit,listen);
  window.addEventListener('lt-motion',()=>{const value=!!globalThis.Motion?.calm;if(value===calm||ended)return;clearTimeout(timer);calm=value;if(calm)render(STILL[step-1]);else{begin=performance.now()-STILL[step-1][0];at=-1;tick()}},listen);
  dlg.showModal();restart();(calm?next:skip).focus({preventScroll:true});
  return ()=>close(false);
 };
}
