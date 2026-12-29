// 대문의 "내 덕질 이사하기". 쌓아 둔 북마크와 재생목록이 후두둑 쏟아져 사람마다 나뉘어 담기는 것을 되풀이해 보여 준다.
//   사진은 유튜브의 미리보기 그림이고 영상은 틀지 않는다. 칸이 보일 때만 움직인다.
import {sheet} from '/v5/limone/shapes.js';
import {esc} from '/v5/limone/views/kit.js';
import {DATA} from './door-data.js';
import {DW} from './door-words.js';
const css=await sheet('/v51/limone/door-move.css');
const BINS=[['bts',DW('bts'),'#b9a8ff'],['aespa',DW('aespa'),'#ff8fb1'],['skz',DW('skz'),'#ffb35c'],['ive',DW('ive'),'#ffe04d'],['svt',DW('svt'),'#7fe0c8'],['live',DW('pop'),'#8fb8ff']],TITLE=DW('mvFolders').split('|');
export function mover(host,free){
 const el=LT.el,D=DATA,box=el('div','mv'),count=el('p','mvSay',''),again=LT.button('mvAgain','',()=>{on=true;round()},DW('again')),pile=el('div','mvPile'),bins=el('div','mvBins');let on=false,seen=false,run=0;
 host.shadowRoot||host.attachShadow({mode:'open'}).append(box);host.shadowRoot.adoptedStyleSheets=[css];
 const PER=8,bts=['p2_bts1','p2_bts0','p2_bts2','p2_bts3','p2_bts4','p2_bts5','p2_bts6'].flatMap(k=>(SITE.trees.find(t=>t.boardId===k)?.moments||[]).slice(0,2)).map(m=>m.id),lists=BINS.map(([k])=>(k==='bts'?bts:(D[k]||[]).filter(x=>k!=='live'||!/IU|BTS/.test(x[4])).map(x=>x[0])).slice(0,PER));
 const slots=BINS.map(([k,name,c],i)=>{const b=el('section','mvBin'),t=el('h4',''),n=el('b','','0'),g=el('div','mvGrid');b.style.setProperty('--c',c);t.append(el('span','',name),n);b.append(t,g);bins.append(b);return {b,n,g,cells:lists[i].map(()=>{const c=el('i','');g.append(c);return c})}});
 const cards=lists.flatMap((l,i)=>l.map((id,j)=>({id,i,j}))).map((x,n)=>({...x,k:(n*17)%47})).sort((a,b)=>a.k-b.k).map(x=>{const im=el('img','');im.alt='';im.decoding='async';im.loading='lazy';im.src='https://i.ytimg.com/vi/'+x.id+'/mqdefault.jpg';return {...x,im}});
 const heads=TITLE.map((t,i)=>{const f=el('span','mvFolder',t);f.style.setProperty('--i',i);return f});pile.append(...heads);box.append(count,pile,bins);pile.append(...cards.map(c=>c.im));const wood=document.createElementNS('http://www.w3.org/2000/svg','svg'),names=el('div','mvNames');wood.setAttribute('class','mvWood');wood.setAttribute('aria-hidden','true');slots.forEach((s,i)=>{s.tag=el('b','',BINS[i][1]);s.tag.style.setProperty('--c',BINS[i][2]);names.append(s.tag)});box.insertBefore(wood,pile);box.append(names);again.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12a7 7 0 1 0 2.300-5.200L5 9M5 4v5h5" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"/></svg><span></span>';again.lastChild.textContent=DW('again');box.append(again);
 const wait=ms=>new Promise(r=>setTimeout(r,ms)),still=()=>matchMedia('(prefers-reduced-motion:reduce)').matches;
 async function round(){
  const me=++run,ok=()=>me===run&&box.isConnected,P=pile.getBoundingClientRect(),W=P.width,H=P.height,all=cards.length,at=c=>{const r=slots[c.i].cells[c.j].getBoundingClientRect();return {x:r.left-P.left+r.width/2,y:r.top-P.top+r.height/2,s:r.width}},big=Math.max(64,Math.min(132,W/9));
  box.classList.remove('grown');slots.forEach(s=>{s.n.textContent='0';s.b.classList.remove('full')});count.textContent=DW('mv1',{n:all});box.classList.add('messy');
  if(still()){cards.forEach(c=>{const p=at(c);c.im.style.cssText='width:'+p.s+'px;transform:translate('+(p.x-p.s/2)+'px,'+(p.y-p.s*.28)+'px)'});slots.forEach((s,i)=>s.n.textContent=lists[i].length);box.classList.remove('messy');return}
  // 1 후두둑: 위에서 떨어져 두 번 튀고 쌓인다
  cards.forEach((c,n)=>{const x=W*(.06+.88*((n*.618)%1))-big/2,y=H*.5+((n*37)%100)/100*H*.42-big*.28,r=(n*53)%46-23;c.x=x;c.y=y;c.r=r;c.im.style.cssText='width:'+big+'px;transform:translate('+x+'px,'+y+'px) rotate('+r+'deg);z-index:'+(n+1);
   c.im.animate([{transform:'translate('+x+'px,'+(-H*.5-big)+'px) rotate('+(r*4)+'deg)',easing:'cubic-bezier(.5,0,.9,.6)'},{transform:'translate('+x+'px,'+y+'px) rotate('+r+'deg)',offset:.62,easing:'cubic-bezier(.2,.6,.5,1)'},{transform:'translate('+x+'px,'+(y-H*.09)+'px) rotate('+(r*.6)+'deg)',offset:.8,easing:'cubic-bezier(.5,0,.8,.5)'},{transform:'translate('+x+'px,'+y+'px) rotate('+r+'deg)'}],{duration:760,delay:n*26,fill:'backwards'})});
  await wait(all*26+1250);if(!ok())return;
  // 2 나뉘어 담긴다
  box.classList.remove('messy');count.textContent=DW('mv2');const got=lists.map(()=>0);
  cards.forEach((c,n)=>{const p=at(c),k=p.s/big,to='translate('+(p.x-p.s/2)+'px,'+(p.y-p.s*.28)+'px)';setTimeout(()=>{if(!ok())return;const a=c.im.animate([{transform:'translate('+c.x+'px,'+c.y+'px) rotate('+c.r+'deg)',width:big+'px'},{transform:'translate('+((c.x+p.x)/2-big*.3)+'px,'+(Math.min(c.y,p.y)-H*.14)+'px) rotate('+(-c.r)+'deg)',width:big*(1+k)/2+'px',offset:.5},{transform:to,width:p.s+'px'}],{duration:520,easing:'cubic-bezier(.4,.1,.3,1)'});c.im.style.cssText='width:'+p.s+'px;transform:'+to;a.onfinish=()=>{if(!ok())return;const s=slots[c.i];s.n.textContent=++got[c.i];s.b.animate([{scale:1},{scale:1.035},{scale:1}],180);if(got[c.i]===lists[c.i].length)s.b.classList.add('full')}},n*42)});
  await wait(all*42+900);if(!ok())return;await wait(350);if(!ok())return;
  // 3 칸마다 나무 한 그루로 자란다: 사진이 동그란 열매가 되어 가지 끝에 앉는다
  count.textContent=DW('mv3',{n:BINS.length});box.classList.add('grown');wood.replaceChildren();const top=H*.17,narrow=W<620,NS='http://www.w3.org/2000/svg';wood.setAttribute('viewBox','0 0 '+W+' '+H);
  slots.forEach((s,i)=>{const r=s.b.getBoundingClientRect(),x=r.left-P.left,w=r.width,row=narrow?Math.floor(i/3):0,h=narrow?(H-top)/2-14:H-top-24,y0=top+row*(h+10),base=y0+h-(narrow?30:52),cx=x+w/2,d=Math.min(w*.32,h*.2),SPOT=[[.5,.1],[.2,.2],[.8,.2],[.5,.36],[.16,.46],[.84,.46],[.32,.64],[.7,.66]],pt=j=>[x+w*SPOT[j][0],y0+(base-y0)*SPOT[j][1]];
   s.tag.style.transform='translate('+(cx-P.width*0)+'px,'+(base+8)+'px) translateX(-50%)';
   lists[i].forEach((_,j)=>{const [px,py]=pt(j),p=document.createElementNS(NS,'path');p.setAttribute('d','M'+cx+' '+base+'Q'+cx+' '+(base-(base-py)*.45)+' '+px+' '+py);p.setAttribute('pathLength','1');p.style.stroke='color-mix(in srgb,'+BINS[i][2]+' 45%,#a8794a)';p.style.strokeWidth=j?narrow?2.5:4:narrow?5:8;p.style.animationDelay=i*70+'ms';wood.append(p)});
   cards.filter(c=>c.i===i).forEach(c=>{const [px,py]=pt(c.j),a=at(c),to='translate('+(px-d/2)+'px,'+(py-d/2)+'px)';c.im.animate([{transform:'translate('+(a.x-a.s/2)+'px,'+(a.y-a.s*.28)+'px)',width:a.s+'px',height:a.s*.5625+'px',borderRadius:'9px'},{transform:to,width:d+'px',height:d+'px',borderRadius:'50%'}],{duration:760,delay:i*70+c.j*45,easing:'cubic-bezier(.3,1.25,.4,1)',fill:'backwards'});c.im.style.cssText='width:'+d+'px;height:'+d+'px;border-radius:50%;outline:3px solid '+BINS[i][2]+';transform:'+to})});
  await wait(4600);
  if(!ok())return;cards.forEach((c,n)=>c.im.animate([{opacity:1},{opacity:0}],{duration:260,fill:'forwards'}));await wait(420);cards.forEach(c=>c.im.getAnimations().forEach(a=>a.cancel()));if(ok()&&on)round()
 }
 const play=()=>{if(on||!seen||!free())return;on=true;round()},rest=()=>{on=false;run++};
 new IntersectionObserver(l=>{const e=l.at(-1);seen=e.intersectionRatio>=.35;seen?play():rest()},{threshold:[0,.35]}).observe(box);new ResizeObserver(()=>{if(on){run++;clearTimeout(box.t);box.t=setTimeout(()=>on&&round(),250)}}).observe(box);
 return {play,rest}
}

// ---------- 가져오기 단추 둘: 이미 있는 북마크 가져오기와 담기 창(재생목록 주소도 받는다)을 연다 ----------
const moveTree=(()=>{const dots=[[232,40,'#ff8fb1'],[262,62,'#b9a8ff'],[201,63,'#ffb35c'],[232,80,'#ffe04d'],[273,97,'#7fe0c8'],[191,98,'#8fb8ff']];return '<g fill="none" stroke="var(--wood)" stroke-linecap="round"><path d="M232 156V92" stroke-width="7"/><path d="M232 128Q214 122 201 72M232 128Q252 122 262 72M232 112V48M232 140Q204 136 191 104M232 140Q262 136 273 104" stroke-width="4"/></g>'+dots.map(([x,y,c],i)=>'<g class="fr" style="--i:'+i+'"><circle cx="'+x+'" cy="'+y+'" r="16" fill="'+c+'"/><path d="M'+(x-4)+' '+(y-6.500)+'v13l11-6.500Z" fill="#23211c"/></g>').join('')+'<path d="M206 158h52" stroke="var(--wood)" stroke-width="5" stroke-linecap="round"/>'})(),moveArt=from=>'<svg class="mv" viewBox="0 0 320 180" aria-hidden="true">'+from+'<path class="go" d="M136 92h26m-9-9 9 9-9 9" fill="none" stroke="var(--ink)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>'+moveTree+'</svg>',MOVE=[
 ['mark',DW('mark'),DW('markS'),moveArt(['#8fb8ff','#ffb35c','#ff8fb1'].map((c,i)=>'<path d="M'+(36+i*27)+' '+(42+i*7)+'h34a5 5 0 0 1 5 5v78l-22-16-22 16V'+(47+i*7)+'a5 5 0 0 1 5-5Z" fill="'+c+'" stroke="var(--tile)" stroke-width="3"/>').join(''))],
 ['list',DW('list'),DW('listS'),moveArt([0,1,2].map(i=>'<rect x="32" y="'+(44+i*33)+'" width="40" height="25" rx="6" fill="'+['#ff6b6b','#ffb35c','#7fe0c8'][i]+'"/><path d="M48 '+(50+i*33)+'v13l10-6.500Z" fill="#fff"/><path d="M82 '+(52+i*33)+'h34M82 '+(62+i*33)+'h20" stroke="var(--ink)" stroke-opacity=".45" stroke-width="5" stroke-linecap="round"/>').join(''))]];
const startLook=await sheet('/v51/limone/door-start.css');
export function starter(host){
 const r=host.shadowRoot||host.attachShadow({mode:'open'});r.adoptedStyleSheets=[startLook];
 r.innerHTML='<div class="views start move">'+MOVE.map(([k,t,s,art])=>'<button type="button" data-move="'+k+'"><span class="pic">'+art+'</span><b>'+esc(t)+'</b><small>'+esc(s)+'</small></button>').join('')+'</div>';
 r.querySelectorAll('[data-move]').forEach(b=>{b.onclick=()=>b.dataset.move==='mark'?Store.nick?Bring.open():LT.login():Composer.open()})
}
