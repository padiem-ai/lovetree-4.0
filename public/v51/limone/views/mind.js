// 마인드맵. 한 그림을 두 모양으로 본다: [가운데] 하트에서 감정 가지가 뻗는다 / [목록] 감정마다 왼쪽에서 오른쪽으로 한 줄.
// 원본: v7-1 v7.js 462 ~ 498(고리 자리) · deepmap.js layoutBundle(감정 묶음) · v7.css 65(감정 색) / Astra V2.2 '순간이 이어지는 길'
// 칸의 실제 크기로 자리를 잡는다. 같은 감정은 같이 빛나고, 이어 보기 차례가 감정 색 선으로 이어진다.
// 카드를 길게 누르면(오른쪽 단추도) 감정 다섯이 뜨고, 고르면 그 가지로 옮겨 간다. 끌어 놓으면 자리를 바꾸고, 옆의 점을 끌면 잇는다.
import {esc,photo} from '/v5/limone/views/kit.js';
import {pocket} from './common.js';
// #3063 M4a-2: 디자인 v6.17 의 마인드맵. 감정 다섯 가지는 /v51/feel.js(/v5/ 전역은 감정 셋), 이은 순서(routeOf)는 v6.17 shape.js 의 것을 이 파일 안에 둔다.
const {mood,feelName,feelWord,word,tints,glyphs,FEELS,ETC}=Feel51;
const routeOf=(items,links)=>{
 const all=items.map((_,i)=>i);if(!links?.length)return all;
 const spot=new Map(items.map((m,i)=>[m.momentKey,i])),to=new Map(),into=new Set(),seen=new Set(),out=[];
 for(const [a,b] of links){const i=spot.get(a),j=spot.get(b);if(i>=0&&j>=0){to.set(i,j);into.add(j)}}
 const run=i=>{while(i!==undefined&&!seen.has(i)){seen.add(i);out.push(i);i=to.get(i)}};
 all.forEach(i=>{if(!into.has(i))run(i)});all.forEach(run);return out
};
const NS='http://www.w3.org/2000/svg',TAU=Math.PI*2,f=v=>v.toFixed(1),HEART='M12 20.7s-7.7-4.7-9.4-9.6C1.4 7.6 3.5 4.3 7 4.3c2 0 3.600 1 5 2.900 1.400-1.900 3-2.900 5-2.900 3.500 0 5.600 3.300 4.400 6.800-1.700 4.900-9.400 9.600-9.400 9.600z';
// 마디의 자람: 뒤에 담은 것이 늘수록 새싹 → 잎 → 꽃봉오리 → 꽃. 서른을 채운 그루는 모두 꽃이다.
export const grown=(later,full)=>full||later>11?3:later>5?2:later>1?1:0;
const petals=(r,s)=>[0,1,2,3,4].map(i=>'<ellipse class="c" rx="'+s*.72+'" ry="'+s+'" transform="translate(12 10) rotate('+i*72+') translate(0 -'+r+')"/>').join('');
export const marks=[
 '<path class="g" d="M11 22v-8h2v8ZM12 15C6 15 4 11 4 8c5 0 8 2 8 7Zm0-1c0-5 3-7 8-7 0 4-3 7-8 7Z"/>',
 '<path class="g" d="M11 23V7h2v16ZM12 20c-6 0-9-3-9-7 5 0 9 2 9 7Zm0-3c0-5 4-7 9-7 0 4-3 7-9 7Zm0-5C8 12 6 9 6 5c4 1 6 3 6 7Zm0-1c0-4 2-7 6-8 0 4-2 8-6 8Z"/>',
 '<path class="g" d="M11 23V12h2v11ZM12 21c-5 0-8-3-8-6 5 0 8 2 8 6Zm0-2c0-4 3-6 8-6 0 3-3 6-8 6Z"/><path class="c" d="M12 1c5 4 6 8 3 12q-3 2-6 0C6 9 7 5 12 1Z"/>',
 '<path class="g" d="M11 24V13h2v11ZM12 23c-4 0-7-2-7-5 4 0 7 2 7 5Zm0-1c0-3 3-5 7-5 0 3-3 5-7 5Z"/>'+petals(5.2,4.6)+'<circle class="y" cx="12" cy="10" r="3"/>'];
const strip=h=>Math.round(clamp(h*.36,13,22));

// 자리: 하트 둘레의 고리 하나 · 둘 · 셋. 서로 닿지 않는 가장 큰 카드를 찾는다.
function circle(W,H,n){
 const cx=W/2,cy=H/2,hr=clamp(Math.min(W,H)*.082,24,44);let best=null;
 for(let w=Math.min(W*.36,240);w>=26&&!best;w*=.965){
  const s=strip(w*9/16),h=w*9/16+s,ox=W/2-w/2-5,oy=H/2-h/2-4,ix=Math.min(ox,hr+w/2+18),iy=Math.min(oy,hr+h/2+16);
  for(let K=1;K<=3&&!best;K++){
   if(K>1&&n<K*3)break;const rings=Array.from({length:K},(_,k)=>{const q=K===1?1:k/(K-1);return {rx:ix+(ox-ix)*q,ry:iy+(oy-iy)*q}}),len=rings.map(r=>Math.sqrt((r.rx*r.rx+r.ry*r.ry)/2)),sum=len.reduce((a,b)=>a+b,0);let left=n;
   rings.forEach((r,k)=>{r.n=k===K-1?left:Math.max(1,Math.round(n*len[k]/sum));left-=r.n});if(left<0||rings.some(r=>r.n<1))continue;
   for(let t=0;t<6&&!best;t++){
    const spots=rings.flatMap((r,k)=>Array.from({length:r.n},(_,j)=>{const a=-Math.PI/2+(j+(k===K-1?0:(t+k%2)/6))*TAU/r.n;return {x:cx+r.rx*Math.cos(a),y:cy+r.ry*Math.sin(a),a:((a+Math.PI/2)%TAU+TAU)%TAU}}));
    const ok=spots.every((p,i)=>(Math.max(Math.abs(p.x-cx)-w/2,0)**2+Math.max(Math.abs(p.y-cy)-h/2,0)**2>(hr+15)**2)&&spots.every((q,j)=>j<=i||Math.abs(p.x-q.x)>w+6||Math.abs(p.y-q.y)>h+2));
    if(ok)best={cx,cy,hr,w,h:h-s,s,spots}
   }
  }
 }
 if(best)return best;
 // 아주 작은 칸: 한 줄 고리
 const w=24,s=10;return {cx,cy,hr,w,h:14,s,spots:Array.from({length:n},(_,j)=>{const a=-Math.PI/2+j*TAU/n;return {x:cx+(W/2-16)*Math.cos(a),y:cy+(H/2-16)*Math.sin(a),a:j*TAU/n}})}
}
// 많으면 하트 둘레를 벽돌처럼 채운다. 하트에서 먼 모서리부터 비운다.
function brick(W,H,n){
 const cx=W/2,cy=H/2,hr=clamp(Math.min(W,H)*.082,24,40);
 for(let w=Math.min(W*.36,240);w>=26;w*=.975){
  const s=strip(w*9/16),h=w*9/16+s,px=w+9,py=h+5,R=Math.floor((H-2+5)/py),C=Math.floor((W-4+9)/px);if(R<2||C<2)continue;
  for(const odd of [0,1]){
   const spots=[];for(let r=0;r<R;r++){const wide=(r+odd)%2===0,k=wide?C:(C+.5)*px-9<=W-4?C:C-1;for(let c=0;c<k;c++){const x=cx+(c-(k-1)/2)*px+(k===C&&!wide?px/4:k===C&&(C+.5)*px-9<=W-4?-px/4:0),y=cy+(r-(R-1)/2)*py;if(Math.max(Math.abs(x-cx)-w/2,0)**2+Math.max(Math.abs(y-cy)-h/2,0)**2>(hr+15)**2)spots.push({x,y})}}
   if(spots.length<n)continue;
   spots.sort((a,b)=>Math.hypot((a.x-cx)/W,(a.y-cy)/H)-Math.hypot((b.x-cx)/W,(b.y-cy)/H));
   return {cx,cy,hr,w,h:h-s,s,spots:spots.slice(0,n).map(p=>({...p,a:(Math.atan2(p.y-cy,p.x-cx)+Math.PI/2+TAU)%TAU}))}
  }
 }
 return null
}
function ringPlan(W,H,groups,n){
 const r=circle(W,H,n),b=n>6?brick(W,H,n):null,p=b&&b.w>r.w*1.22?b:r,one=groups.length<2;if(!one)p.spots.sort((a,b)=>a.a-b.a);
 let at=0;const seats=[],hubs=[],stems=[];
 for(const g of groups){
  const mine=p.spots.slice(at,at+=g.list.length),a=mine.reduce((s,q)=>s+q.a,0)/mine.length-Math.PI/2,free=one||g.k===5,hx=p.cx+Math.cos(a)*(p.hr+5),hy=p.cy+Math.sin(a)*(p.hr+5);
  if(g.k<5)hubs.push({k:g.k,x:hx,y:hy});
  mine.forEach((q,i)=>{
   seats[g.list[i]]={x:q.x,y:q.y};
   const [sx,sy]=free?[p.cx,p.cy]:[hx,hy],far=Math.hypot(q.x-sx,q.y-sy),[mx,my]=free?[(sx+q.x)/2+(p.cx-(sx+q.x)/2)*.3,(sy+q.y)/2]:[sx+Math.cos(a)*far*.5,sy+Math.sin(a)*far*.5];
   stems.push({i:g.list[i],k:g.k,d:'M'+f(sx)+' '+f(sy)+'Q'+f(mx)+' '+f(my)+' '+f(q.x)+' '+f(q.y)})
  })
 }
 return {...p,seats,hubs,stems}
}
function linePlan(W,H,groups){
 const slim=W<470,hr=slim?21:27,named=groups.some(g=>g.k<5),pw=named?slim?64:84:0,x0=hr*2+(slim?20:34)+(named?pw+(slim?10:16):0),gap=slim?6:9,far=slim?9:15,room=W-x0-5;let w=Math.min(210,room),h,s,cols,tall;
 for(;;w-=2){h=w*9/16;s=strip(h);cols=Math.max(1,Math.floor((room+gap)/(w+gap)));tall=groups.reduce((a,g)=>a+Math.max(30,Math.ceil(g.list.length/cols)*(h+s+3)-3),0)+far*(groups.length-1);if(tall<=H-10||w<34)break}
 const cy=H/2,cx=hr+4,seats=[],hubs=[],stems=[];let y=Math.max(5,(H-tall)/2);
 for(const g of groups){
  const lines=Math.ceil(g.list.length/cols),gh=Math.max(30,lines*(h+s+3)-3),my=y+gh/2,px=hr*2+(slim?20:34),tip=g.k<5?px+pw:hr*2+6;
  if(g.k<5){hubs.push({k:g.k,x:px,y:my,w:pw,n:g.n});stems.push({k:g.k,d:'M'+f(cx+hr)+' '+f(cy)+'C'+f(px-8)+' '+f(cy)+' '+f(cx+hr+6)+' '+f(my)+' '+f(px)+' '+f(my)})}
  const top=y+(gh-(lines*(h+s+3)-3))/2;
  for(let r=0;r<lines;r++){const row=g.list.slice(r*cols,r*cols+cols),ly=top+r*(h+s+3)+h/2,end=x0+(row.length-1)*(w+gap)+w/2,from=g.k<5?my:cy;stems.push({k:g.k,list:row,d:'M'+f(g.k<5?tip:cx+hr)+' '+f(from)+'C'+f(x0-4)+' '+f(from)+' '+f(tip)+' '+f(ly)+' '+f(x0+2)+' '+f(ly)+'H'+f(end)});row.forEach((i,c)=>seats[i]={x:x0+c*(w+gap)+w/2,y:ly+s/2})}
  y+=gh+far
 }
 return {cx,cy,hr,w,h,s,seats,hubs,stems}
}
// 잇는 선: 하트를 비켜 바깥으로 휜다.
function bow(a,b,cx,cy,lift=.17){const mx=(a.x+b.x)/2,my=(a.y+b.y)/2,dx=mx-cx,dy=my-cy,far=Math.hypot(dx,dy)||1,k=Math.hypot(b.x-a.x,b.y-a.y)*lift;return 'M'+f(a.x)+' '+f(a.y)+'Q'+f(mx+dx/far*k)+' '+f(my+dy/far*k)+' '+f(b.x)+' '+f(b.y)}

export function draw(host,tree,o){
 const frame=host.parentNode?.host||host.parentNode,W=frame?.clientWidth,H=frame?.clientHeight;if(!(W>60&&H>60))return;
 const items=tree.items,start=o.from??Math.floor((o.selected||0)/30)*30,rows=items.slice(start,start+30),n=rows.length,can=!!o.onAdd&&n<30,way=tree.way==='line'?'line':'ring',now=(o.selected||0)-start,old=host.mind,key=(tree.key||tree.title)+' '+start,same=old?.key===key,full=n===30,links=tree.links||[],pk=pocket(o.mode);      // pk: 휴대폰의 트리 화면. 감정 점은 하트와 붙어 있어 누르지 않고, 쪽지 자국도 누름을 받지 않는다
 const hasFoot=H>230,area=H-(hasFoot?40:0);
 // 감정마다 묶는다. 고르지 않은 순간은 맨 뒤, 빈 자리(+)는 그 끝.
 const groups=[...FEELS,5].map(k=>({k,list:rows.map((m,i)=>mood(m)===k?i:-1).filter(i=>i>=0)})).filter(g=>g.list.length);groups.forEach(g=>g.n=g.list.length);
 if(can){const last=groups.at(-1);if(last?.k===5)last.list.push(n);else groups.push({k:5,n:0,list:[n]})}
 const p=way==='line'?linePlan(W,area,groups):ringPlan(W,area,groups,n+Number(can)),color=k=>k<5?tints[k]:'var(--none)',hue=i=>rows[i]?color(mood(rows[i])):'var(--none)';
 const order=routeOf(items,links).map(i=>i-start),spot=order.indexOf(now),tied=new Set(links.map(l=>l.join(' ')));
 const stems=p.stems.map(s=>'<path class="stem'+((s.list||[s.i]).includes(now)?' on':'')+'" data-k="'+s.k+'" pathLength="1" style="--c:'+color(s.k)+'" d="'+s.d+'"/>').join('');
 let flow='';order.forEach((b,q)=>{const a=order[q-1];if(!q||!p.seats[a]||!p.seats[b]||a>=n||b>=n||a<0||b<0)return;const id=rows[a].momentKey+' '+rows[b].momentKey,hit=tied.has(id),live=q===spot||q===spot+1;if(way==='line'&&!live&&!hit)return;const d=bow(p.seats[a],p.seats[b],p.cx,p.cy);flow+='<g class="flow'+(live?' live':'')+(hit?' tied':'')+'" style="--c:'+hue(b)+'"><path d="'+d+'"/>'+(live?'<path class="run" d="'+d+'"/>':'')+(hit&&o.onLook?'<path class="hit" data-knot="'+id+'" d="'+d+'"/>':'')+'</g>'});
 const card=(m,i)=>{const s=p.seats[i],g=grown(items.length-1-start-i,full),k=mood(m);return '<div class="leafy" data-i="'+i+'" data-k="'+k+'" style="left:'+f(s.x-p.w/2)+'px;top:'+f(s.y-(p.h+p.s)/2)+'px;width:'+f(p.w)+'px;--h:'+f(p.h)+'px;--s:'+p.s+'px;--c:'+color(k)+';--at:'+(.15+.5*i/n).toFixed(3)+'s"><button class="node" data-pick="'+(start+i)+'" aria-label="'+esc(m.label||T('nthMoment',start+i+1))+'" aria-pressed="'+(i===now)+'">'+photo(m)+'</button><svg class="mark" data-g="'+g+'" viewBox="0 0 24 24" aria-hidden="true">'+marks[g]+'</svg>'+(m.memo?'<em class="slip corner" data-slip="'+m.momentKey+'">'+esc(m.memo)+'</em>':'')+(o.onLook&&n>1?'<i class="dot" data-dot="'+i+'" title="'+esc(T('dragToLink'))+'"></i>':'')+'</div>'};
 const plus=44,bud=can?'<button class="bud" data-add aria-label="'+esc(T('saveOnAnEmptyBranch'))+'" style="left:'+f(p.seats[n].x-plus/2)+'px;top:'+f(p.seats[n].y-plus/2)+'px;width:'+f(plus)+'px">+</button>':'';
 const hubs=p.hubs.map(u=>u.w?'<button class="hub wide" data-feel="'+u.k+'" style="left:'+f(u.x)+'px;top:'+f(u.y)+'px;width:'+u.w+'px;--c:'+color(u.k)+'"><b>'+feelName(u.k)+'</b>'+u.n+'</button>':pk?'<i class="hub" data-k="'+u.k+'" style="left:'+f(u.x)+'px;top:'+f(u.y)+'px;--c:'+color(u.k)+'"></i>':'<button class="hub" data-feel="'+u.k+'" aria-label="'+esc(feelName(u.k))+'" style="left:'+f(u.x)+'px;top:'+f(u.y)+'px;--c:'+color(u.k)+'"></button>').join('');
 const foot=hasFoot?'<div class="mapLine"><span class="ways">'+['ring','line'].map(w=>'<button data-way="'+w+'" aria-pressed="'+(w===way)+'">'+T(w==='ring'?'center':'listWay')+'</button>').join('')+'</span><span class="feels">'+groups.filter(g=>g.k<5).map(g=>'<button data-feel="'+g.k+'" style="--c:'+color(g.k)+'">'+feelName(g.k)+'</button>').join('')+'</span></div>':'';
 host.className='shape mmap '+(o.mode||'small')+(pk?' pk':'')+(o.onLook?' can':'')+(same?' still':'');host._ro?.disconnect();
 host.innerHTML='<div class="room"><svg class="wires" viewBox="0 0 '+W+' '+area+'" style="height:'+area+'px">'+stems+flow+'</svg><button class="core" data-full style="left:'+f(p.cx)+'px;top:'+f(p.cy)+'px;width:'+p.hr*2+'px" aria-label="'+esc(T('wholeMap'))+'"><svg viewBox="0 0 24 24"><path d="'+HEART+'"/></svg><b>'+items.length+'</b></button>'+hubs+rows.map(card).join('')+bud+'</div>'+foot;
 const room=host.firstChild,all=s=>[...host.querySelectorAll(s)],quick=reduced(),me=host.mind={key,way,n:items.length,seats:new Map(rows.map((m,i)=>[m.momentKey,{...p.seats[i],w:p.w,g:+host.querySelector('[data-i="'+i+'"] .mark').dataset.g}]))};

 // 같은 감정이 같이 빛난다: 고른 순간의 감정, 올리거나 누른 감정
 const own=rows[now]?mood(rows[now]):5,shine=k=>{room.dataset.lit=k<5?k:'';all('[data-k]').forEach(e=>e.classList.toggle('lit',k<5&&+e.dataset.k===k));all('[data-feel]').forEach(e=>e.classList.toggle('lit',+e.dataset.feel===k))};let kept=own;shine(own);
 all('[data-feel]').forEach(e=>{const k=+e.dataset.feel;e.onpointerenter=()=>shine(k);e.onpointerleave=()=>shine(kept);e.onclick=()=>{kept=kept===k&&k!==own?own:k;shine(kept)}});
 all('.node').forEach(e=>{const k=+e.parentNode.dataset.k;e.onclick=()=>o.onPick(+e.dataset.pick);e.onpointerenter=v=>{if(v.pointerType==='mouse'&&k<5)shine(k)};e.onpointerleave=()=>shine(kept)});
 all('[data-add]').forEach(e=>e.onclick=()=>o.onAdd());
 all('[data-way]').forEach(e=>e.onclick=()=>{if(e.dataset.way===way)return;tree.way=e.dataset.way;o.onLook?.({way:tree.way});draw(host,tree,o)});
 const core=host.querySelector('.core');core.onclick=()=>o.onFull?.();core.disabled=!o.onFull;

 // ---------- 감정 고르기 ----------
 const shutPick=()=>host.querySelector('.feelPick')?.remove();
 async function choose(leaf){
  shutPick();if(!o.onFeel||!leaf)return;let glyph;try{glyph=(await import('/v51/feel-glyph.js')).glyph51}catch{return}      // 느낌 여섯의 그림은 누를 때 받는다
  if(!leaf.isConnected)return;shutPick();const m=rows[+leaf.dataset.i],box=document.createElement('div'),cur=mood(m),had=word(m),other=!!had||cur===ETC;box.className='feelPick';box.setAttribute('role','menu');
  box.innerHTML=[0,1,2,3,4].map(k=>'<button role="menuitemradio" aria-checked="'+(k===cur&&!had)+'" data-set="'+k+'">'+glyph(k)+'<b>'+feelName(k)+'</b></button>').join('')+'<button role="menuitemradio" aria-checked="'+other+'" data-more>'+glyph(other?cur:ETC)+'<b>'+esc(other?feelWord(m):T('feelMore'))+'</b></button>';room.append(box);
  const w=box.offsetWidth,h=box.offsetHeight,x=leaf.offsetLeft+leaf.offsetWidth/2,top=leaf.offsetTop-h-7;box.style.left=clamp(x-w/2,3,W-w-3)+'px';box.style.top=clamp(top>2?top:leaf.offsetTop+leaf.offsetHeight+5,3,H-h-3)+'px';
  if(!quick)box.animate([{opacity:0,scale:.8},{opacity:1,scale:1}],{duration:160,easing:'cubic-bezier(.3,1.5,.5,1)'});
  box.querySelectorAll('[data-set]').forEach(b=>b.onclick=()=>{const k=+b.dataset.set;shutPick();o.onFeel(m.momentKey,k===cur&&!had?'':glyphs[k])});
  box.querySelector('[data-more]').onclick=()=>{shutPick();Feel51.more(had,(s,w)=>o.onFeel(m.momentKey,s,w))};
  const away=e=>{if(!box.isConnected){removeEventListener('pointerdown',away,true);return}if(!e.composedPath().includes(box)){shutPick();removeEventListener('pointerdown',away,true)}};setTimeout(()=>addEventListener('pointerdown',away,true))
 }
 room.addEventListener('contextmenu',e=>{const leaf=e.target.closest('.leafy');if(leaf&&o.onFeel&&e.pointerType!=='touch'){e.preventDefault();choose(leaf)}});

 // ---------- 끌어서 맞바꾸기 · 잇기 ----------
 if(o.onOrder||o.onFeel)swappable(room,{grip:'.node',card:'.leafy',hold:o.hold,still:o.onFeel?choose:null,can:()=>!!o.onOrder,done(a,b){const keys=items.map(m=>m.momentKey),i=start+ +a.dataset.i,j=start+ +b.dataset.i;[keys[i],keys[j]]=[keys[j],keys[i]];o.onOrder(keys)}});
 const put=(next,text)=>{const was=tree.links||[],save=v=>{tree.links=v;o.onLook({links:v});draw(host,tree,o)};save(next);LT.toast(text,[T('undo'),()=>save(was)],3400)};
 all('.hit').forEach(e=>e.onclick=()=>put(links.filter(l=>l.join(' ')!==e.dataset.knot),T('linkRemoved')));
 room.addEventListener('pointerdown',e=>{
  const dot=e.target.closest('.dot');if(!dot||e.button)return;e.preventDefault();e.stopPropagation();const i=+dot.dataset.dot,a=rows[i].momentKey,from=p.seats[i],svg=room.firstChild,line=document.createElementNS(NS,'path'),root=host.getRootNode();let to=null;
  line.setAttribute('class','draft');svg.append(line);room.dataset.lift='1';o.hold?.(true);
  follow(e.pointerId,e=>{const r=room.getBoundingClientRect(),over=root.elementFromPoint(e.clientX,e.clientY)?.closest?.('.leafy'),next=over&&+over.dataset.i!==i?over:null;line.setAttribute('d','M'+f(from.x)+' '+f(from.y)+'L'+f(e.clientX-r.left)+' '+f(e.clientY-r.top));if(next!==to){to?.classList.remove('aim');to=next;to?.classList.add('aim')}},e=>{
   line.remove();to?.classList.remove('aim');delete room.dataset.lift;hushTap(room);o.hold?.(false);if(!to||e.type!=='pointerup')return;
   // 한 순간에서 나가는 선과 들어오는 선은 하나씩, 한 바퀴 도는 선은 없다. 같은 둘을 다시 이으면 풀린다.
   const b=rows[+to.dataset.i].momentKey;if(links.some(l=>l[0]===a&&l[1]===b)){put(links.filter(l=>l[0]!==a||l[1]!==b),T('linkRemoved'));return}
   let rest=links.filter(l=>l[0]!==a&&l[1]!==b);for(let x=b,k=0;k<rest.length;k++){const l=rest.find(l=>l[0]===x);if(!l)break;if(l[1]===a){rest=rest.filter(q=>q!==l);break}x=l[1]}
   put([...rest,[a,b]],T('playsInYourLinkedOrder'))
  })
 },true);

 // ---------- 움직임 ---------- 같은 트리면 있던 자리에서 새 자리로 미끄러지고, 새로 담은 순간은 그 자리에서 핀다.
 if(!same||quick)return;
 for(const leaf of all('.leafy')){
  const m=rows[+leaf.dataset.i],was=old.seats.get(m.momentKey),is=me.seats.get(m.momentKey);
  if(was){const dx=was.x-is.x,dy=was.y-is.y;if(Math.hypot(dx,dy)>2||Math.abs(was.w-is.w)>2)leaf.animate([{translate:f(dx)+'px '+f(dy)+'px',scale:was.w/is.w},{translate:'0 0',scale:1}],{duration:420,easing:'cubic-bezier(.2,.8,.2,1)'});if(is.g>was.g&&!(full&&old.n<me.n))leaf.querySelector('.mark').animate([{scale:.2},{scale:1.5,offset:.6},{scale:1}],{duration:520,delay:260,easing:'ease-out'})}
  else if(me.n>old.n){leaf.animate([{scale:.1,opacity:0},{scale:1.14,opacity:1,offset:.65},{scale:1}],{duration:560,easing:'cubic-bezier(.2,.8,.3,1)'});burst(room,is.x,is.y,hue(+leaf.dataset.i),8,p.w*.75)}
 }
 // 서른을 채운 순간: 하트에서 꽃잎이 터지고 마디의 꽃이 차례로 활짝 핀다.
 if(full&&old.n<me.n){for(let k=0;k<5;k++)setTimeout(()=>host.mind===me&&burst(room,p.cx,p.cy,tints[k],14,Math.min(W,H)*(.28+k*.08)),k*150);all('.mark').forEach((e,i)=>e.animate([{scale:.1,rotate:'-80deg'},{scale:2,rotate:'10deg',offset:.6},{scale:1,rotate:'0deg'}],{duration:900,delay:220+i*36,easing:'cubic-bezier(.2,.8,.3,1)',fill:'backwards'}))}
}
function burst(room,x,y,c,n,far){
 for(let i=0;i<n;i++){const e=document.createElement('i'),a=i/n*TAU+(n%3)*.2;e.className='petal';e.style.cssText='left:'+f(x)+'px;top:'+f(y)+'px;--c:'+c;room.append(e);e.animate([{transform:'rotate('+a+'rad) translateY(0) scale(.3)',opacity:1},{transform:'rotate('+a+'rad) translateY('+f(-far*(.7+i%3*.2))+'px) scale(1)',opacity:1,offset:.6},{transform:'rotate('+(a+.4)+'rad) translateY('+f(-far*(.9+i%3*.2))+'px) scale(.5)',opacity:0}],{duration:820+i%4*70,easing:'cubic-bezier(.1,.7,.3,1)'}).onfinish=()=>e.remove()}
}
