import {mount} from './common.js';
import {esc,icon} from './kit.js';
// 기억보드. 움직임의 원본: 58_리빙메모리_핀보드 (bindCardV11 · pathDLive · startConnect · animateNewThread)
// 카드는 아무 데나 잡고 옮기고, 실이 출렁이며 따라온다. 핀에서 핀으로 끌면 실이 이어지고 그 자리에 까닭을 적는다.
// 핀을 누르면 핀 일곱과 카드 여섯을 고른다. 빈 곳을 누르면 바로 글을 쓴다. 모두 트리에 남는다.
const papers=['#eee4d0','#d2a878','#f7f5ee','#f6dade','#2c303c','#d5e9dd'],paperNames=[T('sand'),T('cork'),T('whitePaper'),T('pink'),T('night'),T('mint')];
const pins=['#ff7184','#58b08f','#ff9f43','#f0507f','#ffcb2e','#6b8bee','#ae83dc'],pinNames=[T('roundPin'),T('gem'),T('flower'),T('heartForm'),T('starForm'),T('magnet'),T('disc')],kindNames=[T('photo'),T('stickyNote'),T('notePaper'),T('roundCard'),T('film'),T('ticket')];
const still=matchMedia('(prefers-reduced-motion:reduce)');
const note='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M4 4h16v10l-6 6H4ZM14 20v-6h6"/></svg>';
// #3000 묶음 C · 수정목록 ①: 보드 도구 여섯(메모지 · 글 · 바탕 · 핀 · 실 · 자리대로 차례).
//   내 트리에서만 보이고, 첫 방문 안내(튜토리얼)가 도구 클릭을 막지 않는다. 남의 트리에는 도구를 두지 않는다(담기 도구만 — 여기서는 도구 없음).
const toolArt={paper:'<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 9h8M8 13h5"/></svg>',pin:'<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="9" r="4"/><path d="M12 13v7"/></svg>',yarn:'<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 17c4-8 12-2 16-10"/></svg>',tidy:'<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h10M4 17h16"/></svg>'};
const yarnCols=['#ff7184','#e8688d','#d9a520','#fffdf5','#2b2622'];
export function draw(host,tree,o){
 const had=tree.board||{},save={...had,spots:{...had.spots},words:(had.words||[]).map(w=>({...w})),pins:{...had.pins},kinds:{...had.kinds},ties:(had.ties||[]).map(t=>({...t})),cut:[...(had.cut||[])],paper:had.paper||0};      // 이 화면이 모르는 칸(5.1 의 tone · lines …)도 그대로 지니고 저장한다
 // 실 색은 숫자(이 화면) 또는 {c,w,dash}(5.1) 두 꼴이다. 모르는 값이면 0(핀 색). 바꿀 때 묶음이면 c 만 바꾼다.
 const bundle=()=>!!save.yarn&&typeof save.yarn==='object'&&!Array.isArray(save.yarn),yarnAt=()=>{const c=bundle()?save.yarn.c:save.yarn;return Number.isInteger(c)&&c>0&&c<yarnCols.length?c:0};
 // 5.1 은 여섯 너머의 바탕을 tone 에 적고 먼저 읽는다 — 여기서 바탕을 고르면 비워야 5.1 에도 새 바탕이 보인다.
 const paperTo=n=>{save.paper=n;if(save.tone)save.tone=0};
 mount(host,tree,o,'board',({rows,start,mascot,tile,plus,can})=>'<div class="pinboard"><svg class="ties"></svg><div class="card stay"><div class="stuck">'+mascot+'</div></div>'+rows.map((m,i)=>'<div class="card" data-key="'+m.momentKey+'">'+tile(start+i)+(can?'<button class="pin" aria-label="'+esc(T('pickPinAndCard'))+'"></button>':'<i class="pin"></i>')+'</div>').join('')+(plus?'<div class="card stay">'+plus+'</div>':'')+'</div>'+(can?'<div class="variant tools">'+'<button type="button" data-tool="memo">'+note+'<span>'+esc(T('boardMemo'))+'</span></button><button type="button" data-tool="text">'+icon('pen')+'<span>'+esc(T('boardText'))+'</span></button><button type="button" data-tool="paper">'+toolArt.paper+'<span>'+esc(T('boardPaper'))+'</span></button><button type="button" data-tool="pin">'+toolArt.pin+'<span>'+esc(T('boardPin'))+'</span></button><button type="button" data-tool="yarn">'+toolArt.yarn+'<span>'+esc(T('boardYarn'))+'</span></button><i class="gap"></i><button type="button" data-tool="order">'+toolArt.tidy+'<span>'+esc(T('orderBySpot'))+'</span></button></div>':'<div class="variant" hidden></div>'),
 ({can,onLook,rows,items,selected})=>{
  const board=host.querySelector('.pinboard'),cards=[...board.querySelectorAll('.card')],els=new Map(cards.filter(c=>c.dataset.key).map(c=>[c.dataset.key,c])),svg=board.querySelector('.ties'),sample=!!host.closest('#samples');
  const keep=()=>{tree.board=save;if(can)onLook({board:save})};
  // 도구: 메모지 · 글 · 바탕 · 핀 · 실 · 자리대로 차례(모두 이 보드 안에서만 — 다른 화면으로 넘기지 않는다).
  const tools={
   memo(){add(50,50,1)},
   text(){add(50,50,0)},
   paper(){paperTo(((save.paper||0)+1)%papers.length);host.querySelectorAll('[data-paper]').forEach(x=>x.ariaPressed=+x.dataset.paper===save.paper);tint();keep()},
   pin(){const first=[...els.values()][0];if(first)fit(first.dataset.key,first)},
   yarn(){const c=(yarnAt()+1)%yarnCols.length;save.yarn=bundle()?{...save.yarn,c}:c;keep();tie()},
   order(){save.spots={};lay();keep()}
  };
  host.querySelectorAll('[data-tool]').forEach(b=>{b.onpointerdown=e=>e.stopPropagation();b.onclick=e=>{e.stopPropagation();const f=tools[b.dataset.tool];if(can&&f)f()}});
  let top=Math.max(1,...Object.values(save.spots).map(s=>s[2]||0),...save.words.map(w=>w.z||0)),moved=false,drag='';
  const spot=(el,x,y,z)=>{el.style.left=x+'%';el.style.top=y+'%';el.style.zIndex=z||0};
  const tint=()=>{board.style.backgroundColor=papers[save.paper];board.classList.toggle('dim',save.paper===4)};tint();
  const dress=k=>{const el=els.get(k),p=(save.pins[k]||0)%7,pin=el.querySelector('.pin');el.style.setProperty('--pin',pins[p]);pin.className='pin p'+p;el.className=el.className.replace(/ kind\d/g,'')+' kind'+(save.kinds[k]||0)%6};
  for(const k of els.keys())dress(k);
  // 처음 자리: 판의 크기에 맞추어 고르게 놓는다.
  // #3029 후속: 도구 줄(위)과 메모 종이(카드 아래)가 들어갈 자리를 먼저 떼어 두고 카드를 놓는다 — 좁은 보기 칸에서 카드·메모가 겹치거나 잘리지 않게.
  function lay(){
   const W=board.clientWidth,H=board.clientHeight,n=cards.length;if(!W||!H)return;
   const tools=can?host.querySelector('.variant.tools'):null,top=can?(tools?tools.offsetHeight+14:10):0,slip=rows.some(m=>m.memo)?(W<400?36:56):0;
   const room=Math.max(60,H-top-8);
   let best=0,cols=1;
   for(let c=1;c<=n;c++){const slot=room/Math.ceil(n/c),w=Math.max(12,Math.min(W/c*.84,(slot-slip)*1.4));if(w>best){best=w;cols=c}}
   const lines=Math.ceil(n/cols),size=Math.min(best,W*.3),slotH=room/lines,cardH=size/1.4,extra=Math.max(0,slotH-slip-cardH);
   board.style.setProperty('--w',size+'px');
   cards.forEach((el,i)=>{
    const line=Math.floor(i/cols),num=line===lines-1?n-line*cols:cols,s=save.spots[el.dataset.key];
    el.style.setProperty('--r',(i*37%9-4)*.8+'deg');
    if(s)spot(el,...s);else spot(el,(i%cols+.5+(cols-num)/2)/cols*100,(top+line*slotH+extra/2+cardH/2)/H*100+(i%2?1.2:-1.2),0)
   });
   aim()
  }

  // ---------- 실 ----------
  const points=new Map(),lines=new Map(),pair=t=>t.a+'>'+t.b,NS='http://www.w3.org/2000/svg';
  const aim=k=>{const b=board.getBoundingClientRect();for(const [key,el] of k?[[k,els.get(k)]]:els){const r=el.querySelector('.pin').getBoundingClientRect();points.set(key,[r.left+r.width/2-b.left,r.top+r.height/2-b.top])}swing(performance.now(),true)};
  // 순간이 열둘까지면 담은 차례대로 이어 둔다. 끊은 것은 cut 에 남는다.
  function list(){
   const own=new Set(save.ties.flatMap(t=>[t.a+'>'+t.b,t.b+'>'+t.a])),auto=rows.length<13?rows.slice(1).map((m,i)=>({a:rows[i].momentKey,b:m.momentKey,auto:true})).filter(t=>!own.has(pair(t))&&!save.cut.includes(pair(t))):[];
   return [...auto,...save.ties].filter(t=>els.has(t.a)&&els.has(t.b))
  }
  function curve(a,b,now,i){
   const s=Math.min(1,Math.max(.32,board.clientWidth/1400)),dx=b[0]-a[0],live=still.matches||sample?0:Math.sin(now/630+i*1.7)*(drag?10:4.5)*s,y=Math.max(a[1],b[1])+Math.min(140,55+Math.abs(dx)*.08)*s+live;
   // 누르는 자리는 핀을 피해 가운데 토막만
   const A=[a,[a[0]+dx*.32+live,y],[a[0]+dx*.68+live,y],b],cut=Math.min(.36,26/Math.max(40,Math.hypot(dx,b[1]-a[1])+s*60)),mix=(p,q,t)=>[p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t],half=(P,t)=>{const q=[mix(P[0],P[1],t),mix(P[1],P[2],t),mix(P[2],P[3],t)],r=[mix(q[0],q[1],t),mix(q[1],q[2],t)],m=mix(r[0],r[1],t);return [m,r[1],q[2],P[3]]},M=half(half(A,cut).reverse(),cut/(1-cut));
   return {mid:'M'+M[0]+'C'+M.slice(1).join(' '),d:'M'+a[0].toFixed(1)+' '+a[1].toFixed(1)+'C'+(a[0]+dx*.32+live).toFixed(1)+' '+y.toFixed(1)+' '+(a[0]+dx*.68+live).toFixed(1)+' '+y.toFixed(1)+' '+b[0].toFixed(1)+' '+b[1].toFixed(1),x:(a[0]+b[0])/2+live*.75,y:(a[1]+b[1]+6*y)/8}
  }
  function swing(now){
   let i=0;for(const [t,at] of lines){const c=curve(points.get(t.a),points.get(t.b),now,i++);for(const p of at.g.children)p.setAttribute('d',p.matches('.hit')?c.mid:c.d);if(at.say){at.say.style.left=c.x+'px';at.say.style.top=c.y+'px'}}
  }
  function tie(fresh=null){
   svg.replaceChildren();for(const at of lines.values())at.say?.remove();lines.clear();const here=items[selected]?.momentKey;
   for(const t of list()){
    const g=document.createElementNS(NS,'g');g.setAttribute('class','tie'+(t.a===here||t.b===here?' near':''));
    for(const c of ['shade','yarn','core',...can||t.why?['hit']:[]]){const p=document.createElementNS(NS,'path');p.setAttribute('class',c);if(c==='yarn')p.style.stroke=t.auto?'#e8688d':(yarnAt()?yarnCols[yarnAt()]:pins[(save.pins[t.a]||0)%7]);g.append(p)}
    svg.append(g);const at={g,say:null};lines.set(t,at);g.onpointerdown=e=>{e.stopPropagation();tell(t)};
    if(t.why&&(t.a===here||t.b===here))tag(t)
   }
   if(points.size)swing(performance.now());
   const at=fresh&&lines.get(fresh);
   if(at&&!still.matches)for(const p of at.g.children){if(p.matches('.hit'))continue;const n=p.getTotalLength();p.animate([{strokeDasharray:n+' '+n,strokeDashoffset:n},{strokeDasharray:n+' '+n,strokeDashoffset:0}],{duration:900,easing:'cubic-bezier(.2,.75,.2,1)'})}
  }
  function tag(t){
   const at=lines.get(t);if(at.say)return at.say;
   const el=document.createElement('p');el.className='why';el.textContent=t.why||'';board.append(el);at.say=el;swing(performance.now());
   if(can)el.onpointerdown=e=>{e.stopPropagation();if(!el.isContentEditable)tell(t)};return el
  }
  // 실을 누르면: 까닭을 적거나 고치고, 끊을 수 있다.
  function tell(t){
   const at=lines.get(t),el=tag(t);
   if(!can){clearTimeout(at.gone);at.gone=setTimeout(()=>{if(lines.get(t)===at&&!at.g.matches('.near')){el.remove();at.say=null}},5200);return}
   if(el.isContentEditable)return;
   const cut=document.createElement('button');cut.className='cut';cut.textContent=T('cut');el.after(cut);cut.style.cssText='left:'+el.style.left+';top:calc('+el.style.top+' + 30px)';
   cut.onpointerdown=e=>{e.stopPropagation();e.preventDefault();cut.remove();el.onblur=null;o.hold(false);if(t.auto)save.cut.push(pair(t));else save.ties=save.ties.filter(x=>x!==t);keep();tie()};
   type(el,text=>{cut.remove();let now=t;if(t.auto){if(text){now={a:t.a,b:t.b,why:text};save.ties.push(now)}}else t.why=text;keep();tie()})
  }
  // 그 자리에서 바로 쓰기
  function type(el,done){
   o.hold(true);el.contentEditable='plaintext-only';el.classList.add('editing');el.focus();getSelection().selectAllChildren(el);getSelection().collapseToEnd();
   el.onblur=()=>{el.onblur=el.onkeydown=null;el.contentEditable='false';el.classList.remove('editing');const text=el.textContent.replace(/\s+/g,' ').trim().slice(0,60);el.textContent=text;done(text);o.hold(false)};
   el.onkeydown=e=>{e.stopPropagation();if(!e.isComposing&&(e.key==='Enter'||e.key==='Escape')){e.preventDefault();el.blur()}}
  }

  // ---------- 바로 쓴 글과 메모지 ----------
  const words=new Map();
  function word(w){const el=document.createElement('p');el.className='word'+(w.k?' paper':'');el.textContent=w.text;spot(el,w.x,w.y,w.z);board.append(el);words.set(el,w);return el}
  save.words.forEach(word);
  const edit=el=>type(el,text=>{const w=words.get(el);w.text=text;if(text){if(!save.words.includes(w))save.words.push(w)}else{save.words=save.words.filter(x=>x!==w);el.remove()}keep()});
  const add=(x,y,k=0)=>{board.querySelector('.fit')?.remove();edit(word({text:'',x,y,z:++top,...k?{k}:{}}))};

  board.onpointerdown=e=>{
   if(e.button||e.target.closest('.slip,.pin,.bud,.editing,.fit'))return;
   const shut=board.querySelector('.fit');if(shut){shut.remove();o.hold(false)}
   const el=e.target.closest('.card:not(.stay),.word'),x0=e.clientX,y0=e.clientY,r=board.getBoundingClientRect();moved=false;
   if(el&&!can&&!el.matches('.card'))return;
   const from=el&&[parseFloat(el.style.left),parseFloat(el.style.top)];
   const move=e=>{
    const dx=e.clientX-x0,dy=e.clientY-y0;
    if(!moved){if(Math.hypot(dx,dy)<6||!el)return;moved=true;o.hold(true);el.classList.add('held');drag=el.dataset.key||'';try{board.setPointerCapture(e.pointerId)}catch{}}
    spot(el,Math.min(96,Math.max(4,from[0]+dx/r.width*100)),Math.min(95,Math.max(5,from[1]+dy/r.height*100)),top+1);if(drag)aim(drag)
   };
   const up=e=>{
    board.removeEventListener('pointermove',move);board.removeEventListener('pointerup',up);board.removeEventListener('pointercancel',up);
    if(moved){
     el.classList.remove('held');el.classList.add('settle');setTimeout(()=>el.classList.remove('settle'),420);
     const at=[+parseFloat(el.style.left).toFixed(2),+parseFloat(el.style.top).toFixed(2),++top];
     if(el.matches('.word'))Object.assign(words.get(el),{x:at[0],y:at[1],z:at[2]});else{save.spots[el.dataset.key]=at;const k=drag;drag='';aim(k)}
     keep();o.hold(false)
    }else if(e.type==='pointerup'&&can&&!shut&&Math.hypot(e.clientX-x0,e.clientY-y0)<6){
     if(el?.matches('.word'))setTimeout(()=>edit(el));
     else if(!el&&e.target===board)setTimeout(()=>add((x0-r.left)/r.width*100,(y0-r.top)/r.height*100))
    }
   };
   board.addEventListener('pointermove',move);board.addEventListener('pointerup',up);board.addEventListener('pointercancel',up)
  };
  board.addEventListener('click',e=>{if(moved){e.stopPropagation();moved=false}},true);

  // ---------- 핀: 끌면 실, 누르면 꾸미기 ----------
  const draft=document.createElementNS(NS,'path');draft.setAttribute('class','yarn draft');
  if(can)for(const [k,el] of els){
   const pin=el.querySelector('.pin');
   pin.onpointerdown=e=>{
    if(e.button)return;e.stopPropagation();e.preventDefault();
    const b=board.getBoundingClientRect(),x0=e.clientX,y0=e.clientY;let on=false;pin.setPointerCapture(e.pointerId);
    const over=e=>{pin.style.pointerEvents='none';const hit=host.getRootNode().elementFromPoint(e.clientX,e.clientY)?.closest?.('.card[data-key]');pin.style.pointerEvents='';return hit&&hit!==el?hit:null};
    pin.onpointermove=e=>{
     if(!on){if(Math.hypot(e.clientX-x0,e.clientY-y0)<6)return;on=true;o.hold(true);svg.append(draft);draft.style.stroke=pins[(save.pins[k]||0)%7];board.classList.add('tying')}
     const a=points.get(k),x=e.clientX-b.left,y=e.clientY-b.top,c=Math.max(a[1],y)+70*Math.min(1,b.width/1400);
     draft.setAttribute('d','M'+a+'C'+(a[0]+(x-a[0])*.3)+' '+c+' '+(a[0]+(x-a[0])*.7)+' '+c+' '+x+' '+y);
     const to=over(e);for(const c of els.values())c.classList.toggle('aim',c===to)
    };
    pin.onpointerup=pin.onpointercancel=e=>{
     pin.onpointermove=pin.onpointerup=pin.onpointercancel=null;draft.remove();board.classList.remove('tying');for(const c of els.values())c.classList.remove('aim');
     if(!on){if(e.type==='pointerup')fit(k,el);return}
     const to=e.type==='pointerup'&&over(e);o.hold(false);if(!to)return;
     const b=to.dataset.key,same=save.ties.find(t=>t.a===k&&t.b===b||t.a===b&&t.b===k),t=same||{a:k,b,why:''};
     if(!same)save.ties.push(t);keep();tie(t);setTimeout(()=>tell(t),still.matches||same?0:900)
    }
   };
   pin.onclick=e=>e.stopPropagation()
  }
  function fit(k,el){
   const was=board.querySelector('.fit');if(was){was.remove();if(was.dataset.of===k){o.hold(false);return}}
   o.hold(true);const box=document.createElement('div');box.className='fit';box.dataset.of=k;
   const mark=()=>box.querySelectorAll('button').forEach(b=>b.ariaPressed=b.dataset.p!==undefined?+b.dataset.p===(save.pins[k]||0):+b.dataset.k===(save.kinds[k]||0));
   box.innerHTML='<div>'+pins.map((c,i)=>'<button data-p="'+i+'" aria-label="'+pinNames[i]+'" title="'+pinNames[i]+'"><i class="pin p'+i+'" style="--pin:'+c+'"></i></button>').join('')+'</div><div>'+kindNames.map((s,i)=>'<button data-k="'+i+'" aria-label="'+s+'" title="'+s+'"><i class="mini m'+i+'"></i></button>').join('')+'</div>';
   board.append(box);const b=board.getBoundingClientRect(),r=el.getBoundingClientRect(),w=box.offsetWidth,h=box.offsetHeight;
   box.style.left=Math.min(b.width-w-8,Math.max(8,r.left-b.left+r.width/2-w/2))+'px';box.style.top=(r.top-b.top>h+22?r.top-b.top-h-16:Math.min(b.height-h-8,r.bottom-b.top+10))+'px';mark();
   box.onclick=e=>{const p=e.target.closest('button');if(!p)return;if(p.dataset.p!==undefined)save.pins[k]=+p.dataset.p;else save.kinds[k]=+p.dataset.k;dress(k);mark();tie();aim(k);keep()}
  }
  host.querySelectorAll('[data-paper]').forEach(b=>b.onclick=()=>{paperTo(+b.dataset.paper);host.querySelectorAll('[data-paper]').forEach(x=>x.ariaPressed=x===b);tint();keep()});

  lay();tie();host._ro=new ResizeObserver(lay);host._ro.observe(board);
  if(!sample&&!still.matches){let last=0;const run=now=>{if(!board.isConnected)return;if(now-last>30&&!document.hidden&&lines.size&&board.offsetWidth){last=now;swing(now)}requestAnimationFrame(run)};requestAnimationFrame(run)}
 })
}
