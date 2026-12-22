import {esc,photo} from '../views/kit.js';
// 놀이 옆에서 움직이는 그림. 시간과 곡선은 원본 그대로, 색과 모양만 리모네로.
// 원본: 20261212_공유편4개_시연 (ep-stop · ep-meet · ep-then · ep-relay) · 20261211_이런선택_시연
const NS='http://www.w3.org/2000/svg',W=360,H=236,feel=['#ff4f5e','#ff8fc0','#b08cff','#ffc93c','#9ccc1e'];
const quiet=()=>matchMedia('(prefers-reduced-motion:reduce)').matches,clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const mk=(tag,at)=>{const n=document.createElementNS(NS,tag);for(const k in at)n.setAttribute(k,at[k]);return n};
const div=(cls,html='')=>{const n=document.createElement('div');n.className=cls;n.innerHTML=html;return n};
const play=(n,frames,ms,easing='ease-out',more={})=>n.animate(frames,{duration:quiet()?1:ms,easing,fill:'both',...more});
// 재생기 바깥이 그 감정의 색으로 번쩍한다(재생기 위에는 아무것도 얹지 않는다).
export function flash(screen,c){
 screen.style.boxShadow='0 0 0 3px '+c;
 if(!quiet())screen.animate([{boxShadow:'0 0 0 4px '+c+',0 0 150px 46px '+c},{boxShadow:'0 0 0 3px '+c+',0 0 46px 4px '+c+'52'},{boxShadow:'0 0 0 3px '+c}],{duration:1300,easing:'cubic-bezier(.14,.8,.24,1)'})
}
const POP=[{scale:0,opacity:0},{scale:1.2,opacity:1,offset:.55},{scale:1,opacity:1}];
const BANG=[{scale:2.5,filter:'blur(10px)',opacity:0},{scale:.92,filter:'blur(0)',opacity:1,offset:.45},{scale:1.05,offset:.7},{scale:1,filter:'blur(0)',opacity:1}];

// 그림판 하나. go(at) 은 장면이 시작될 때, tick(0~1) 은 재생되는 동안, over() 는 마지막 장면이 끝났을 때.
export function show(id,rows,screen){
 const el=div('show show-'+id),svg=mk('svg',{viewBox:'0 0 '+W+' '+H});el.append(svg);let done=-1,timers=[];
 const later=(f,ms)=>timers.push(setTimeout(()=>el.isConnected&&f(),quiet()?0:ms)),pos=(n,x,y)=>{n.style.left=x/W*100+'%';n.style.top=y/H*100+'%';return n};
 const dust=(x,y,c,n=12,far=36)=>{if(quiet())return;for(let i=0;i<n;i++){const d=pos(div('dust'),x,y),a=i/n*6.28+Math.random()*.5,r=14+Math.random()*(far-14);d.style.background=c;el.append(d);d.animate([{translate:'0 0',scale:1,opacity:1},{translate:Math.cos(a)*r+'px '+Math.sin(a)*r+'px',scale:.3,opacity:0}],{duration:520,easing:'ease-out'}).onfinish=()=>d.remove()}};
 // 가지: 빛 꼬리를 단 혜성이 긋고 지나간다.
 function ray(d,c,ms=640,then=()=>{}){
  const p=mk('path',{d,class:'way',stroke:c,pathLength:1}),t=mk('path',{d,class:'tail',stroke:'#fff',pathLength:1});svg.append(p,t);
  play(p,[{strokeDashoffset:1},{strokeDashoffset:0}],ms,'cubic-bezier(.3,0,.2,1)');
  play(t,[{strokeDasharray:'.18 1.2',strokeDashoffset:.18,opacity:1},{strokeDasharray:'.18 1.2',strokeDashoffset:-.84,opacity:1}],ms,'cubic-bezier(.3,0,.2,1)').onfinish=()=>play(t,[{opacity:1},{opacity:0}],320).onfinish=()=>t.remove();
  later(then,ms);return p
 }
 function spot(m,x,y,c,big=1,cls=''){const n=pos(div('spot '+cls,photo(m)),x,y);n.style.setProperty('--c',c);n.style.setProperty('--s',big);el.append(n);play(n,POP,430);dust(x,y,c);return n}
 function say(text,x,y,c,cls=''){const n=pos(div('say '+cls,esc(text)),x,y);n.style.setProperty('--c',c);el.append(n);play(n,[{scale:.5,opacity:0},{scale:1.1,opacity:1,offset:.6},{scale:1,opacity:1}],340);return n}
 function bang(text,x,y){const n=pos(div('bang',esc(text)),x,y);el.append(n);play(n,BANG,480,'cubic-bezier(.2,.7,.3,1)');return n}
 const clear=s=>el.querySelectorAll(s).forEach(n=>n.remove()),n=rows.length,last=n-1;
 const kinds={
  // 두 팬의 길이 양쪽에서 자라 한 점에서 만난다.
  meet(){
   const A='#4fc3f7',B='#ffc93c',stops=rows.map((_,i)=>{if(i===last)return [180,38];const side=i%2,k=Math.floor(i/2),all=Math.ceil(last/2);return [side?308-k*(96/all):52+k*(96/all),200-k*(130/(all+.4))]}),end=[[-4,238],[364,238]];
   const join=(a,b,s)=>'M'+a+'C'+(a[0]+s*46)+' '+(a[1]-10)+' '+(b[0]-s*52)+' '+(b[1]+26)+' '+b;
   return {go(i){
    const c=i%2?B:A,s=i%2?-1:1;clear('.say');flash(screen,i===last?'#fff':c);
    if(i<last){ray(join(end[i%2],stops[i],s),c,640,()=>spot(rows[i],...stops[i],c));end[i%2]=stops[i];later(()=>say(rows[i].note,180,214,c,'side'),240);return}
    ray(join(end[0],stops[i],1),A,700);later(()=>ray(join(end[1],stops[i],-1),B,700,()=>{
     const b=pos(div('burst'),...stops[i]);el.append(b);play(b,[{scale:.1,opacity:1},{scale:1,opacity:.9,offset:.4},{scale:1.6,opacity:0}],760).onfinish=()=>b.remove();
     spot(rows[i],...stops[i],A,1.2,'both');bang(T('howDidWeMeetHere'),180,96);say(rows[i].note,180,214,B,'side')
    }),500)
   }}
  },
  // 같은 장면을 다시 볼 때마다 빛이 한 바퀴 돌며 나이테가 하나 는다.
  then(){
   const col=['#ff8fc0','#b08cff','#9ccc1e'],when=[T('meBackThen'),T('inBetween'),T('meNow')],cx=92,cy=98;
   const ring=R=>{let d='';for(let k=0;k<=96;k++){const t=k/96*Math.PI*2,r=R*(1+.03*Math.sin(3*t)+.017*Math.sin(5*t));d+=(k?'L':'M')+(cx+Math.sin(t)*r).toFixed(1)+' '+(cy-Math.cos(t)*r).toFixed(1)}return d};
   const core=pos(div('spot core',photo(rows[0])),cx,cy);core.style.setProperty('--c','#fff');el.append(core);let now=null;
   return {go(i){
     const c=col[i%3];flash(screen,c);svg.append(mk('path',{d:ring(43+i*17),class:'ring faint',stroke:c}));now=mk('path',{d:ring(43+i*17),class:'ring',stroke:c,pathLength:1});now.style.strokeDasharray='0 1';svg.append(now);
     later(()=>{const s=say(rows[i].note,268,36+i*62,c,'when');s.insertAdjacentHTML('afterbegin','<small>'+(when[i]||'')+'</small>')},200)
    },tick(v){if(now)now.style.strokeDasharray=v+' 1'},
    over(){el.querySelectorAll('.ring:not(.faint)').forEach((r,i)=>{r.style.strokeDasharray='1 0';play(r,[{strokeWidth:5},{strokeWidth:11,offset:.4},{strokeWidth:6}],900);const b=43+i*17;for(let k=0;k<6;k++)dust(cx+Math.cos(k+i)*b,cy+Math.sin(k+i)*b,col[i%3],3)});clear('.bang');bang(T('iWasTheOneWho'),180,212)}}
  },
  // 빛이 앞사람의 색에서 다음 사람의 색으로 물들며 건너간다. 일곱째 자리는 비어 있다.
  relay(){
   const col=['#ff6b6b','#ffa94d','#ffd43b','#51cf66','#3bc9db','#9d7bff'],at=i=>{const k=Math.min(n,6),g=(W-64)/k;return [32+i*g,i%2?140:64]},mid=(a,b)=>'M'+a+'C'+(a[0]+28)+' '+a[1]+' '+(b[0]-28)+' '+b[1]+' '+b;
   const free=pos(div('spot free','<b>+</b>'),...at(Math.min(n,6)));el.append(free);let ring=null;
   const from=i=>Math.max(0,i-6);
   return {go(i){
     const c=col[i%6],k=i>5?5:i,p=at(k);clear('.say');flash(screen,c);ring?.remove();
     const land=()=>{spot(rows[i],...p,c,1,'round');ring=mk('circle',{cx:p[0],cy:p[1],r:27,class:'remain',stroke:c,pathLength:1});svg.append(ring);later(()=>say(rows[i].note,180,208,c),80)};
     if(k&&i<6)ray(mid(at(k-1),p),c,520,land);else land()
    },tick(v){if(ring)ring.style.strokeDasharray=1-v+' 1'},
    over(){const a=at(Math.min(n,6)-1),b=at(Math.min(n,6));clear('.say');ray(mid(a,b),'#ffe143',620,()=>{free.classList.add('lit');play(free,[{scale:1},{scale:1.35,offset:.4},{scale:1.12}],520);dust(...b,'#ffe143',14);bang(T('youreNext'),180,206)})}}
  },
  // 네 박자: 번쩍 → 가지 → 칸 톡 → 쪽지. 「이런 선택」에서 가지가 과거로 뻗고 해가 거꾸로 돈다.
  choice(){
   const at=[[70,160],[290,160],[180,44],[76,62],[284,62]],year=id==='san'?2018:2013,root=[180,232];
   svg.append(mk('path',{d:'M180 238V206',class:'way trunk',stroke:'#81ac54'}));const heart=pos(div('seed'),180,222);el.append(heart);
   const line=p=>'M180 212C180 '+(p[1]+70)+' '+(p[0]*.6+72)+' '+(p[1]+40)+' '+p;
   const step=(i,ms)=>{const c=feel[i%5],p=at[i%5];ray(line(p),c,ms,()=>{spot(rows[i],...p,c)})};
   const note=i=>{const s=say(rows[i].note,180,i%5>2?150:104,feel[i%5]);later(()=>play(s,[{translate:'-50% -50%',opacity:1},{translate:'-120% -50%',opacity:0}],950,'ease-in').onfinish=()=>s.remove(),2400)};
   return {go(i){
     const c=feel[i%5];clear('.say,.bang,.year');flash(screen,c);
     if(i!==2){step(i,640);later(()=>note(i),700);return}
     el.classList.add('dim');later(()=>{const b=bang(T('thisIsWhereIMake'),180,104);later(()=>play(el,[{translate:'0 0'},{translate:'0 5px'},{translate:'0 -4px'},{translate:'0 0'}],300),230)},260);
     later(()=>{
      const ms=3600,y=pos(div('year',String(year).split('').map((d,k)=>{const a=+String(2026)[k],turn=a===+d?0:(k===3?10:0)+((a-d+10)%10);return '<span><i>'+Array.from({length:turn+1},(_,q)=>(a-q+30)%10).join('<br>')+'</i></span>'}).join('')),180,188);el.append(y);
      y.querySelectorAll('i').forEach(s=>{const k=s.innerHTML.split('<br>').length-1;play(s,[{translate:'0 0'},{translate:'0 -'+k+'em'}],ms,'cubic-bezier(.1,.7,.16,1)')});step(2,ms);later(()=>el.classList.remove('dim'),ms)
     },900)
    },
    // 끝: 빛 한 줄기가 길 전체를 한 번 달리고 모든 칸이 반짝인다.
    over(){const ms=Math.max(170,1500/n);rows.slice(0,5).forEach((m,i)=>later(()=>{ray(line(at[i]),feel[i%5],ms).remove();dust(...at[i],feel[i%5],14)},i*ms))}}
  }};
 const art=kinds[id==='jk'||id==='san'?'choice':id]();
 return {el,
  go(i){if(i===done)return;timers.forEach(clearTimeout);timers=[];done=i;art.go(i)},
  tick(v){art.tick?.(clamp(v,0,1))},over(){if(this.was)return;this.was=true;art.over?.()},stop(){timers.forEach(clearTimeout)}}
}

// ---------- 멈춰 봐: 영상과 같이 흐르는 긴 선 위의 두 빛 ----------
export function line(m,who,screen){
 const el=div('span','<div class="cord"></div><i class="me"></i><i class="you"></i><b class="gap"></b>'),[cord,me,you,gap]=el.children,x=t=>clamp((t-m.start)/(m.end-m.start),0,1)*100;
 for(let t=0;t<=m.end-m.start;t++){const k=document.createElement('u');k.style.left=t/(m.end-m.start)*100+'%';if(t%5===0)k.className='five';cord.append(k)}
 you.style.left=x(m.hit)+'%';
 return {el,tick(t){if(!el.classList.contains('set'))me.style.left=x(t)+'%'},
  // 내 빛이 박히고 → 친구 빛이 켜지고 → 가까우면 하나로 합쳐진다.
  set(t,say){
   el.classList.add('set');me.style.left=x(t)+'%';play(me,[{scale:1},{scale:2.2,offset:.3},{scale:1.25}],800);
   const far=Math.abs(t-m.hit);
   setTimeout(()=>{you.classList.add('on');play(you,[{scale:0},{scale:1.9,offset:.5},{scale:1.25}],520);flash(screen,'#ff8fc0')},quiet()?0:800);
   setTimeout(()=>{
    const a=x(t),b=x(m.hit);gap.style.left=Math.min(a,b)+'%';play(gap,[{width:0},{width:Math.abs(a-b)+'%'}],700);
    if(far<=3){const c=(a+b)/2;play(me,[{left:a+'%'},{left:c+'%'}],900,'cubic-bezier(.5,0,.2,1)');play(you,[{left:b+'%'},{left:c+'%'}],900,'cubic-bezier(.5,0,.2,1)').onfinish=()=>{el.classList.add('one');play(me,[{scale:1.25},{scale:2.6,offset:.4},{scale:1.7}],520)}}
    say(far<=3?T('secApart',{n:(Math.round(far*10)/10).toFixed(1)}):T('soThisWasYours'))
   },quiet()?0:1250)
  }}
}
export const bang=n=>play(n,BANG,480,'cubic-bezier(.2,.7,.3,1)');
