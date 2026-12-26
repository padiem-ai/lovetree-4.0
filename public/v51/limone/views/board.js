import {mount,swap,wide,phoneSize,phoneSmall} from './common.js';
import {esc,icon} from '/v5/limone/views/kit.js';
// #3063 M4b: 5.1 기억보드. /v5/limone/views/board.js 를 뼈대로 쓰고 디자인 v6.24 의 도구(바탕 9색 · 줄 종이/민무늬/모눈 · 실 색과 굵기 · 감정 거르기 · 되돌리기 · 번호로 차례 바꾸기)를 덩어리로 얹었다.
// 움직임의 원본: 58_리빙메모리_핀보드 (bindCardV11 · pathDLive · startConnect · animateNewThread)
// 카드는 아무 데나 잡고 옮기고, 실이 출렁이며 따라온다. 핀에서 핀으로 끌면 실이 이어지고 그 자리에 까닭을 적는다. 모두 트리에 남는다.
// 글은 board.words[].text 와 board.ties[].why 두 곳에만 둔다: 메모를 공개하지 않은 트리를 남이 열면 서버(bareLooks)가 그 두 곳을 비운다. 다른 칸에 글을 적지 않는다.
const papers=['#eee4d0','#d2a878','#f7f5ee','#f6dade','#2c303c','#d5e9dd','#fbf3df','#d8e8f6','#e5ddf8'],paperNames=[T('sand'),T('cork'),T('whitePaper'),T('pink'),T('night'),T('mint'),T('cream'),T('sky'),T('lavender')];
// /v5/ 는 바탕 여섯(0~5)만 안다. 새 셋(6~8)은 tone 에 적고 paper 에는 /v5/ 에서 보일 가까운 색을 적는다.
const OLD_PAPER={6:0,7:2,8:3};
const LINES=['lined','plain','grid'],lineNames=[T('linedPaper'),T('plainPaper'),T('gridPaper')];
const pins=['#ff7184','#58b08f','#ff9f43','#f0507f','#ffcb2e','#6b8bee','#ae83dc'],pinNames=[T('roundPin'),T('gem'),T('flower'),T('heartForm'),T('starForm'),T('magnet'),T('disc')],kindNames=[T('photo'),T('stickyNote'),T('notePaper'),T('roundCard'),T('film'),T('ticket')];
const AUTO=false;      // v6.24: 저절로 거는 실은 끈다. 이은 실만 보인다.
const still=matchMedia('(prefers-reduced-motion:reduce)');
const yarns=['','#e8688d','#d9a520','#fffdf5','#2b2622'],yarnNames=[T('yarnFollow'),T('pink'),T('yarnGold'),T('yarnWhite'),T('yarnBlack')],widths=[.62,1,1.6],widthNames=[T('yarnThin'),T('yarnMid'),T('yarnThick')];
const sv=d=>'<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+d+'</svg>';
const toolArt={paper:sv('<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M4 15l5-5 4 4 3-3 4 4"/>'),pin:sv('<path d="M12 21v-6M8 4h8l-1 6 3 3H6l3-3Z"/>'),yarn:sv('<path d="M3 8c5 8 12-6 18 3M3 16c5 6 12-5 18 1"/>'),tidy:sv('<path d="M4 7h16M4 12h10M4 17h16"/>'),undo:sv('<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>')};
const note='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M4 4h16v10l-6 6H4ZM14 20v-6h6"/></svg>';
export function draw(host,tree,o){
 const had=tree.board||{},save={spots:{...had.spots},words:(had.words||[]).map(w=>({...w})),pins:{...had.pins},kinds:{...had.kinds},ties:(had.ties||[]).map(t=>({...t})),cut:[...(had.cut||[])],paper:had.paper||0,yarn:{c:0,w:1,dash:false,...(typeof had.yarn==='number'?{c:had.yarn}:had.yarn)},lines:had.lines||0};      // /v5/ 는 실 색을 숫자로 적었다
 if(had.tone>5)save.paper=had.tone;
 const tool=(id,name,art)=>'<button type="button" data-tool="'+id+'" title="'+esc(name)+'">'+art+'<span>'+esc(name)+'</span></button>';
 mount(host,tree,o,'board',({rows,start,mascot,tile,plus,can})=>'<div class="pinboard"><svg class="ties"></svg><div class="card stay"><div class="stuck">'+mascot+'</div></div>'+rows.map((m,i)=>'<div class="card" data-key="'+m.momentKey+'">'+tile(start+i)+(can?'<button class="pin" aria-label="'+esc(T('pickPinAndCard'))+'"></button>':'<i class="pin"></i>')+'</div>').join('')+(plus?'<div class="card stay">'+plus+'</div>':'')+'</div>'+(can?'<div class="variant tools">'+tool('memo',T('boardMemo'),note)+tool('text',T('boardText'),icon('pen'))+tool('paper',T('boardPaper'),toolArt.paper)+tool('pin',T('boardPin'),toolArt.pin)+tool('yarn',T('boardYarn'),toolArt.yarn)+tool('feel',T('boardFeel'),'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z"/></svg>')+tool('undo',T('undo'),toolArt.undo)+'<i class="gap"></i>'+tool('order',T('orderBySpot'),wide()?'':toolArt.tidy)+'</div>':'<div class="variant" hidden></div>'),
 ctx=>{
  const {can,onLook,rows,items,selected}=ctx,board=host.querySelector('.pinboard'),cards=[...board.querySelectorAll('.card')],els=new Map(cards.filter(c=>c.dataset.key).map(c=>[c.dataset.key,c])),svg=board.querySelector('.ties'),sample=!!host.closest('#samples');
  if(host._boardOf!==tree){host._boardOf=tree;host.boardFeel=-1}      // 감정 거르기는 보는 동안만, 트리마다 따로
  host._pinTap=null;
  // 7차(100번 2-1): 원본 58 의 되돌리기(snapshot · undo, 24번까지). 보드에 남기는 것(자리 · 글 · 핀 · 카드 · 실 · 바탕)을 바뀌기 전으로 돌린다. 순간의 차례는 알림의 [되돌리기] 그대로.
  const undoStack=host._undo&&host._undoOf===tree?host._undo:[];host._undo=undoStack;host._undoOf=tree;let last=JSON.stringify(save);
  const keep=()=>{const now=JSON.stringify(save);if(now!==last){undoStack.push(last);if(undoStack.length>24)undoStack.shift();last=now}send();mark()};
  // 저장은 트리의 looks.board 한 덩어리(PUT /api/v5/tree-extras).
  const send=()=>{const p=save.paper;tree.board={...save,paper:OLD_PAPER[p]??p,tone:p>5?p:0};if(can)onLook({board:tree.board})};
  const mark=()=>{const u=host.querySelector('[data-tool=undo]');if(u)u.disabled=can&&!undoStack.length};
  function undo(){const s=undoStack.pop();if(!s)return;const was=JSON.parse(s);Object.assign(save,was);last=s;send();o.hold(false);draw(host,tree,o);host.classList.add('calm')}
  let top=Math.max(1,...Object.values(save.spots).map(s=>s[2]||0),...save.words.map(w=>w.z||0)),moved=false,drag='',mates=[];
  const spot=(el,x,y,z)=>{el.style.left=x+'%';el.style.top=y+'%';el.style.zIndex=z||0};
  const sift=()=>{const f=host.boardFeel??-1;for(const [k,el] of els){const m=items.find(x=>x.momentKey===k);el.classList.toggle('filteredOut',f>=0&&Feel51.mood(m)!==f)}svg?.querySelectorAll('g').forEach(g=>g.classList.toggle('threadFiltered',f>=0))};
  const tint=()=>{board.style.backgroundColor=papers[save.paper]||papers[0];board.classList.toggle('dim',save.paper===4);board.dataset.lines=LINES[save.lines||0]};tint();
  const dress=k=>{const el=els.get(k),p=(save.pins[k]||0)%7,pin=el.querySelector('.pin');el.style.setProperty('--pin',pins[p]);pin.className='pin p'+p;el.className=el.className.replace(/ kind\d/g,'')+' kind'+(save.kinds[k]||0)%6};
  for(const k of els.keys())dress(k);
  // 처음 자리: 판의 크기에 맞추어 고르게 놓는다.
  // #3029 후속: 도구 줄(위)과 메모 종이(카드 아래)가 들어갈 자리를 먼저 떼어 두고 카드를 놓는다 — 좁은 보기 칸에서 카드·메모가 겹치거나 잘리지 않게.
  // 넓은 화면은 디자인 v7.12 의 계산 그대로다. 쪽지는 사진의 아래쪽에 겹쳐 붙는다.
  function layWide(W,H,n){
   const bar=host.querySelector('.tools'),head=can?Math.max(11,Math.min(30,((bar?.offsetHeight||0)+20)/H*100)):0;
   let best=0,cols=1;for(let c=1;c<=n;c++){const w=Math.min(W/c*.84,H*(can?.8:1)/Math.ceil(n/c)*.74*1.36);if(w>best){best=w;cols=c}}
   const lines=Math.ceil(n/cols);board.style.setProperty('--w',Math.min(best,W*.3)+'px');
   cards.forEach((el,i)=>{
    const line=Math.floor(i/cols),many=line===lines-1?n-line*cols:cols,s=save.spots[el.dataset.key];
    el.style.setProperty('--r',(i*37%9-4)*.8+'deg');
    if(s)spot(el,...s);else spot(el,(i%cols+.5+(cols-many)/2)/cols*100,head+(line+.46)/lines*(100-head-(can?1:0))+(i%2?1.2:-1.2),0)
   });
   follow();aim()
  }
  function lay(){
   const W=board.clientWidth,H=board.clientHeight,n=cards.length;if(!W||!H)return;if(wide())return layWide(W,H,n);
   const tools=can?host.querySelector('.variant.tools'):null,top=can?(tools?tools.offsetHeight+(phoneSmall(o.mode,H)?28:14):10):0,slip=rows.some(m=>m.memo)?(W<400?36:56):0;
   const room=Math.max(60,H-top-8);      // 28: 휴대폰의 작은 판은 윗줄 카드의 핀이 도구 줄에 가리지 않게 조금 더 비운다
   // #3063 M4b: 번호가 차례를 바꾸는 손잡이라, 아랫줄 카드가 윗줄 번호를 덮지 않게 번호와 어긋남(위아래 sway)만큼 줄 사이를 비운다.
   const sway=Math.min(1.2,400/H),num=slot=>Math.min(30,slot*.36);
   let best=0,cols=1;
   for(let c=1;c<=n;c++){const slot=room/Math.ceil(n/c),w=Math.max(12,Math.min(W/c*.84,(slot-Math.max(slip,num(slot)))*1.4));if(w>best){best=w;cols=c}}
   const lines=Math.ceil(n/cols),size=Math.min(best,W*.3),slotH=room/lines,cardH=size/1.4,extra=Math.max(0,slotH-Math.max(slip,num(slotH))-cardH);
   board.style.setProperty('--w',size+'px');board.style.setProperty('--pinUp',phoneSize(H)&&size>=60?'8px':'16px');      // 휴대폰: 도구가 두 줄이라 줄 사이가 좁다. 핀의 누름 칸이 윗줄 번호를 덮지 않게 조금 내린다
   cards.forEach((el,i)=>{
    const line=Math.floor(i/cols),many=line===lines-1?n-line*cols:cols,s=save.spots[el.dataset.key];
    el.style.setProperty('--r',(i*37%9-4)*.8+'deg');
    if(s)spot(el,...s);else spot(el,(i%cols+.5+(cols-many)/2)/cols*100,(top+line*slotH+extra/2+cardH/2)/H*100+(i%2?sway:-sway),0)
   });
   follow();aim()
  }

  // ---------- 실 ----------
  const points=new Map(),lines=new Map(),pair=t=>t.a+'>'+t.b,NS='http://www.w3.org/2000/svg';
  const aim=k=>{const b=board.getBoundingClientRect();for(const [key,el] of k?[[k,els.get(k)]]:els){const r=el.querySelector('.pin').getBoundingClientRect();points.set(key,[r.left+r.width/2-b.left,r.top+r.height/2-b.top])}swing(performance.now(),true)};
  // 순간이 열둘까지면 담은 차례대로 이어 둔다. 끊은 것은 cut 에 남는다.
  function list(){
   const own=new Set(save.ties.flatMap(t=>[t.a+'>'+t.b,t.b+'>'+t.a])),auto=AUTO&&rows.length<13?rows.slice(1).map((m,i)=>({a:rows[i].momentKey,b:m.momentKey,auto:true})).filter(t=>!own.has(pair(t))&&!save.cut.includes(pair(t))):[];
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
   svg.style.setProperty('--yw',widths[save.yarn.w]??1);svg.classList.toggle('dash',!!save.yarn.dash);
   svg.replaceChildren();for(const at of lines.values())at.say?.remove();lines.clear();const here=items[selected]?.momentKey;
   for(const t of list()){
    const g=document.createElementNS(NS,'g');g.setAttribute('class','tie'+(t.a===here||t.b===here?' near':''));
    for(const c of ['shade','yarn','core',...can||t.why?['hit']:[]]){const p=document.createElementNS(NS,'path');p.setAttribute('class',c);if(c==='yarn')p.style.stroke=yarns[save.yarn.c]||(t.auto&&save.pins[t.a]===undefined?'#e8688d':pins[(save.pins[t.a]||0)%7]);g.append(p)}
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
  // 카드에 붙은 글은 카드를 따라다닌다: 카드의 가운데에서 얼마나 떨어졌는지를 카드 폭으로 적어 둔다.
  const hang=w=>{const c=els.get(w.of);if(!c)return;const r=c.offsetWidth||1;w.ox=+((w.x-parseFloat(c.style.left))/100*board.clientWidth/r).toFixed(3);w.oy=+((w.y-parseFloat(c.style.top))/100*board.clientHeight/r).toFixed(3)};
  const follow=()=>{for(const [el,w] of words){const c=w.of&&els.get(w.of);if(!c||w.ox===undefined)continue;const r=c.offsetWidth;w.x=+(parseFloat(c.style.left)+w.ox*r/board.clientWidth*100).toFixed(2);w.y=+(parseFloat(c.style.top)+w.oy*r/board.clientHeight*100).toFixed(2);spot(el,w.x,w.y,w.z)}};
  function beside(el){
   const a=el.getBoundingClientRect();let best='',most=0;
   for(const [k,c] of els){const b=c.querySelector('.node').getBoundingClientRect(),g=Math.min(16,b.width*.12),w=Math.min(a.right,b.right+g)-Math.max(a.left,b.left-g),h=Math.min(a.bottom,b.bottom+g)-Math.max(a.top,b.top-g);if(w>0&&h>0&&w*h>most){most=w*h;best=k}}
   return best
  }
  function join(el){
   const w=words.get(el),to=w.text?beside(el):'';
   if(to){w.of=to;hang(w)}else{delete w.of;delete w.ox;delete w.oy}
  }
  function word(w){const el=document.createElement('p');el.className='word'+(w.k?' paper':' ink');el.textContent=w.text;spot(el,w.x,w.y,w.z);inkOf(el,w);board.append(el);words.set(el,w);hush(el);return el}
  // 10차(103번 2-1 · 2-2): [글] = 종이 없는 바닥 글씨(크기 · 색), 누르면 바로 고쳐 쓰기, 작은 ✕ 나 길게 눌러 지우기
  const SIZES=['','1.4em','1.9em'],INKS=['','#d9466f','#2f73c9','#23966a','#8452cc','#1d1b18','#fff'];
  function inkOf(el,w){if(w.k)return;el.style.fontSize=SIZES[w.s||0];el.style.color=INKS[w.c||0]}
  function drop(el){const w=words.get(el);if(!w)return;const typing=el.isContentEditable;if(typing){el.onblur=el.onkeydown=null;el.contentEditable='false';el.classList.remove('editing')}save.words=save.words.filter(x=>x!==w);words.delete(el);el.remove();unpick();keep();if(typing)o.hold(false)}      // 고치는 중이면 먼저 고치기를 끝낸 뒤 지우고 저장
  function hush(el){let t=0,x0=0,y0=0;const stop=()=>{clearTimeout(t);removeEventListener('pointermove',mv,true);removeEventListener('pointerup',stop,true)},mv=e=>{if(Math.hypot(e.clientX-x0,e.clientY-y0)>6)stop()};
   el.addEventListener('pointerdown',e=>{if(!can||el.isContentEditable)return;x0=e.clientX;y0=e.clientY;t=setTimeout(()=>{stop();drop(el)},650);addEventListener('pointermove',mv,true);addEventListener('pointerup',stop,true)})}
  // 10차(103번 0-4): 보드 글 · 메모지는 그루마다 따로(g = 그 그루 첫 번호). g 가 없던 옛 글은 붙은 카드의 그루로 본다.
  const groveOf=w=>w.g??(w.of?Math.max(0,Math.floor(items.findIndex(m=>m.momentKey===w.of)/30)*30):0);
  save.words.filter(w=>groveOf(w)===(ctx.start||0)).forEach(word);
  const edit=el=>{if(!words.has(el)||el.isContentEditable)return;type(el,text=>{const w=words.get(el);if(!w)return;w.text=text;if(text){if(!save.words.includes(w))save.words.push(w)}else save.words=save.words.filter(x=>x!==w);if(can&&w.k&&text)join(el);if(!text)el.remove();if(picked===el)unpick();keep()})};
  const add=(x,y,k=0)=>{board.querySelector('.fit')?.remove();unpick();edit(word({text:'',x,y,z:++top,g:ctx.start||0,...k?{k}:{}}))};
  let picked=null,wordBar=null;
  function unpick(){picked?.classList.remove('picked');picked=null;wordBar?.remove();wordBar=null}
  // 고른 글 위의 작은 줄: 크기 Aa · 색 · ✕(메모지는 ✕ 만). 글은 누르면 바로 고친다.
  function choose(el){
   unpick();picked=el;el.classList.add('picked');const w=words.get(el),bar=document.createElement('span');bar.className='wordBar';board.append(bar);wordBar=bar;
   const mk=(cls,html,label,f)=>{const x=document.createElement('button');x.type='button';x.className=cls;x.innerHTML=html;x.ariaLabel=label;x.onpointerdown=e=>{e.stopPropagation();e.preventDefault()};x.onclick=e=>{e.stopPropagation();f(x)};bar.append(x);return x};
   if(w&&!w.k){mk('wordSize','Aa',T('textSize'),()=>{w.s=((w.s||0)+1)%SIZES.length;inkOf(el,w);keep()});const paint=x=>x.firstChild.style.background=INKS[w.c||0]||'currentColor';paint(mk('wordInk','<i></i>',T('textColor'),x=>{w.c=((w.c||0)+1)%INKS.length;inkOf(el,w);paint(x);keep()}))}
   mk('wordX','×',T('remove'),()=>drop(el));
   const b=board.getBoundingClientRect(),r=el.getBoundingClientRect();bar.style.left=Math.min(b.width-bar.offsetWidth-4,Math.max(4,r.right-b.left-bar.offsetWidth))+'px';bar.style.top=(r.top-b.top>bar.offsetHeight+4?r.top-b.top-bar.offsetHeight-2:Math.min(b.height-bar.offsetHeight-4,r.bottom-b.top+2))+'px'
  }
  // 놓을 자리가 다른 카드의 번호 위면 둘의 차례를 바꾼다(번호가 커지고 ↔ 가 뜬다).
  // 놓을 자리: 끄는 카드의 번호가 다른 카드의 번호에 겹치거나, 손끝이 그 번호 위에 있을 때
  const overNum=(x,y,el)=>{const own=el.querySelector('.node u')?.getBoundingClientRect();for(const [k,c] of els){if(k===drag)continue;const u=c.querySelector('.node u');if(!u)continue;const r=u.getBoundingClientRect(),g=16;if(x>=r.left-g&&x<=r.right+g&&y>=r.top-g&&y<=r.bottom+g||own&&Math.hypot(own.left+own.width/2-r.left-r.width/2,own.top+own.height/2-r.top-r.height/2)<Math.max(22,r.width*1.1))return c}return null};
  const pinDown=()=>{for(const [k,el] of els)save.spots[k]??=[+parseFloat(el.style.left).toFixed(2),+parseFloat(el.style.top).toFixed(2),+el.style.zIndex||0]};

  // 단추로 쓸 때는 카드와 글이 없는 가장 넓은 자리에 놓는다.
  function room(){
   const r=board.getBoundingClientRect(),busy=[...board.querySelectorAll('.card,.word')].map(el=>el.getBoundingClientRect());let best=[50,50],most=-1e9;
   for(let y=18;y<=92;y+=6)for(let x=16;x<=84;x+=6.8){
    const px=r.left+r.width*x/100,py=r.top+r.height*y/100,d=Math.min(...busy.map(b=>Math.hypot(Math.max(b.left-px-44,0,px-44-b.right),Math.max(b.top-py-20,0,py-20-b.bottom))));
    if(d>most+.5){most=d;best=[x,y]}
   }
   return best
  }

  board.addEventListener('contextmenu',e=>{if(e.target.closest('.card,.word'))e.preventDefault()});      // 휴대폰: 꾹 누른 채 끌 때 브라우저 그림 메뉴가 끼어들지 않게
  board.onpointerdown=e=>{
   if(e.button||e.target.closest('.slip,.pin,.bud,.editing,.fit,.wordBar'))return;
   const shut=board.querySelector('.fit');if(shut){shut.remove();o.hold(false)}
   const el=e.target.closest('.card:not(.stay),.word'),x0=e.clientX,y0=e.clientY,r=board.getBoundingClientRect();moved=false;
   if(el&&!can&&!el.matches('.card'))return;
   const from=el&&[parseFloat(el.style.left),parseFloat(el.style.top)];
   const move=e=>{
    const dx=e.clientX-x0,dy=e.clientY-y0;
    if(!moved){if(Math.hypot(dx,dy)<6||!el)return;moved=true;unpick();o.hold(true);el.classList.add('held');drag=el.dataset.key||'';mates=drag?[...words].filter(([,w])=>w.of===drag).map(([p,w])=>[p,w,w.x,w.y]):[];try{board.setPointerCapture(e.pointerId)}catch{}}
    spot(el,Math.min(96,Math.max(4,from[0]+dx/r.width*100)),Math.min(95,Math.max(5,from[1]+dy/r.height*100)),top+1);for(const [p,w,x,y] of mates)spot(p,x+parseFloat(el.style.left)-from[0],y+parseFloat(el.style.top)-from[1],w.z);if(drag){aim(drag);const to=ctx.order&&!wide()?overNum(e.clientX,e.clientY,el):null;for(const c of els.values())c.classList.toggle('swapTo',c===to);el.classList.toggle('swapFrom',!!to)}else{const k=beside(el);for(const [x,c] of els)c.classList.toggle('aim',x===k)}
   };
   const up=e=>{
    board.removeEventListener('pointermove',move);board.removeEventListener('pointerup',up);board.removeEventListener('pointercancel',up);
    if(moved){
     el.classList.remove('held');const to=drag&&[...els.values()].find(c=>c.classList.contains('swapTo'));for(const c of els.values())c.classList.remove('aim','swapTo','swapFrom');el.classList.add('settle');setTimeout(()=>el.classList.remove('settle'),420);
     if(to){
      // 카드는 제자리로 돌아가고 번호만 바뀐다. 실은 새 차례로 다시 걸린다.
      spot(el,from[0],from[1],+el.style.zIndex||0);for(const [p,w,x,y] of mates)spot(p,x,y,w.z);mates=[];const a=drag,b=to.dataset.key;drag='';aim(a);pinDown();save.cut=[];keep();o.hold(false);
      const keys=items.map(m=>m.momentKey),i=keys.indexOf(a),j=keys.indexOf(b);if(i>=0&&j>=0){[keys[i],keys[j]]=[keys[j],keys[i]];ctx.order(keys)}return
     }
     const at=[+parseFloat(el.style.left).toFixed(2),+parseFloat(el.style.top).toFixed(2),++top];
     if(el.matches('.word')){Object.assign(words.get(el),{x:at[0],y:at[1],z:at[2]});if(can)join(el)}else{save.spots[el.dataset.key]=at;for(const [p,w] of mates){w.x=+parseFloat(p.style.left).toFixed(2);w.y=+parseFloat(p.style.top).toFixed(2);w.z=++top;p.style.zIndex=w.z}mates=[];const k=drag;drag='';aim(k)}
     keep();o.hold(false)
    }else if(e.type==='pointerup'&&can&&!shut&&Math.hypot(e.clientX-x0,e.clientY-y0)<6){
     if(el?.matches('.word')){if(!words.has(el))return;if(picked!==el)choose(el);setTimeout(()=>edit(el))}      // 10차(103번 2-2): 누르면 바로 고쳐 쓰기(고른 표시 · ✕ 는 그대로 보임)
     else if(!el&&e.target===board){if(picked)unpick();else setTimeout(()=>add((x0-r.left)/r.width*100,(y0-r.top)/r.height*100))}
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
    // 7차(100번 2-1): 원본 58 의 폰 잇기(pinTap) — 손가락으로 핀을 톡, 다른 핀을 톡 하면 실이 이어진다(끌어 잇기도 그대로).
    if(e.pointerType==='touch'&&host._pinTap&&host._pinTap!==k&&els.has(host._pinTap)){const a=host._pinTap;host._pinTap=null;for(const c of els.values())c.querySelector('.pin').classList.remove('connecting');board.querySelector('.fit')?.remove();o.hold(false);const same=save.ties.find(t=>t.a===a&&t.b===k||t.a===k&&t.b===a),t=same||{a,b:k,why:''};if(!same)save.ties.push(t);keep();tie(t);setTimeout(()=>tell(t),still.matches||same?0:900);return}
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
     if(!on){if(e.type==='pointerup'){if(e.pointerType==='touch'){const again=host._pinTap===k;for(const c of els.values())c.querySelector('.pin').classList.remove('connecting');host._pinTap=again?null:k;if(!again)pin.classList.add('connecting')}fit(k,el)}return}
     const to=e.type==='pointerup'&&over(e);o.hold(false);if(!to)return;
     const b=to.dataset.key,same=save.ties.find(t=>t.a===k&&t.b===b||t.a===b&&t.b===k),t=same||{a:k,b,why:''};
     if(!same)save.ties.push(t);keep();tie(t);setTimeout(()=>tell(t),still.matches||same?0:900)
    }
   };
   pin.onclick=e=>e.stopPropagation()
  }
  // 작은 창 하나: 같은 것을 다시 누르면 닫힌다. el 의 위(자리가 없으면 아래)에 뜬다.
  function sheet(of,el,html,pick,mark){
   const was=board.querySelector('.fit');if(was){was.remove();if(was.dataset.of===of){o.hold(false);return null}}
   unpick();o.hold(true);const box=document.createElement('div');box.className='fit';box.dataset.of=of;box.innerHTML=html;
   board.append(box);const b=board.getBoundingClientRect(),r=el.getBoundingClientRect(),w=box.offsetWidth,h=box.offsetHeight;
   box.style.left=Math.min(b.width-w-8,Math.max(8,r.left-b.left+r.width/2-w/2))+'px';box.style.top=(r.top-b.top>h+22?r.top-b.top-h-16:Math.min(b.height-h-8,Math.max(8,r.bottom-b.top+10)))+'px';mark(box);
   box.onpointerdown=e=>e.stopPropagation();box.onclick=e=>{const p=e.target.closest('button');if(!p)return;pick(p);mark(box);keep()};return box
  }
  // k 가 비면 모든 카드의 핀과 카드 모양을 한꺼번에 바꾼다.
  function fit(k,el){
   const keys=k?[k]:[...els.keys()],same=(bag,v)=>keys.length>0&&keys.every(x=>(bag[x]||0)===v);
   sheet(k||'all',el,'<div>'+pins.map((c,i)=>'<button data-p="'+i+'" aria-label="'+esc(pinNames[i])+'" title="'+esc(pinNames[i])+'"><i class="pin p'+i+'" style="--pin:'+c+'"></i></button>').join('')+'</div><div>'+kindNames.map((s,i)=>'<button data-k="'+i+'" aria-label="'+esc(s)+'" title="'+esc(s)+'"><i class="mini m'+i+'"></i></button>').join('')+'</div>',
    p=>{for(const x of keys){if(p.dataset.p!==undefined)save.pins[x]=+p.dataset.p;else save.kinds[x]=+p.dataset.k;dress(x)}tie();aim()},
    box=>box.querySelectorAll('button').forEach(b=>b.ariaPressed=b.dataset.p!==undefined?same(save.pins,+b.dataset.p):same(save.kinds,+b.dataset.k)))
  }
  // 자리대로 차례: 왼쪽 위 → 오른쪽 아래로 읽는 순서대로 번호를 다시 매긴다. 카드는 놓인 자리에 그대로 있고 실이 새 차례로 걸린다(되돌리기는 알림의 단추).
  function bySpot(){
   const pos=[...els].map(([k,el])=>({k,x:parseFloat(el.style.left),y:parseFloat(el.style.top),h:el.offsetHeight/Math.max(1,board.clientHeight)*100})).sort((a,b)=>a.y-b.y),lines=[];
   for(const p of pos){const row=lines.at(-1);if(row&&p.y-row[0].y<p.h*.5)row.push(p);else lines.push([p])}
   const want=lines.flatMap(r=>r.sort((a,b)=>a.x-b.x).map(p=>p.k)),keys=items.map(m=>m.momentKey),at=keys.indexOf(rows[0]?.momentKey);
   if(at<0||want.join()===keys.slice(at,at+want.length).join())return;
   pinDown();save.cut=[];keep();keys.splice(at,want.length,...want);ctx.order(keys)
  }
  const dot=(attr,i,c,name,on)=>'<button class="paper-dot" '+attr+'="'+i+'" style="background:'+c+'" aria-label="'+esc(name)+'" title="'+esc(name)+'" aria-pressed="'+on+'"></button>';
  const tools={
   // 10차(103번 2-5): 원본 58 의 FILTER 를 감정으로 — 고른 감정이 아닌 카드는 흐리게(원본 .filteredOut 그대로: 불투명 .14 · 채도 .45)
   feel:b=>sheet('feel',b,'<div><button class="word-btn" data-feel="-1">'+esc(T('all'))+'</button>'+Feel51.glyphs.map((g,i)=>dot('data-feel',i,Feel51.tints[i],Feel51.feelName(i),false)).join('')+'</div>',p=>{host.boardFeel=+p.dataset.feel;sift()},box=>box.querySelectorAll('button').forEach(x=>x.ariaPressed=+x.dataset.feel===(host.boardFeel??-1))),
   memo:()=>add(...room(),1),text:()=>add(...room(),0),pin:b=>fit('',b),order:bySpot,undo,
   paper:b=>sheet('paper',b,'<div>'+papers.map((c,i)=>dot('data-paper',i,c,paperNames[i],false)).join('')+'</div><div>'+LINES.map((l,i)=>'<button class="word-btn" data-lines="'+i+'">'+esc(lineNames[i])+'</button>').join('')+'</div>',p=>{if(p.dataset.lines!==undefined)save.lines=+p.dataset.lines;else save.paper=+p.dataset.paper;tint()},box=>box.querySelectorAll('button').forEach(x=>x.ariaPressed=x.dataset.lines!==undefined?+x.dataset.lines===(save.lines||0):+x.dataset.paper===save.paper)),
   yarn:b=>{board.classList.remove('pinHint');void board.offsetWidth;board.classList.add('pinHint');setTimeout(()=>board.classList.remove('pinHint'),1900);return sheet('yarn',b,      // 10차(103번 2-4): 실은 처음엔 없음(자동 실 끔). [실] 을 누르면 핀이 깜빡여 이을 수 있음을 보인다
'<div>'+yarns.map((c,i)=>i?dot('data-c',i,c,yarnNames[i],false):'<button class="word-btn" data-c="0">'+esc(yarnNames[0])+'</button>').join('')+'</div><div>'+widths.map((w,i)=>'<button class="word-btn" data-w="'+i+'" aria-label="'+esc(widthNames[i])+'" title="'+esc(widthNames[i])+'"><i class="thick" style="height:'+(2+i*2)+'px"></i></button>').join('')+'<button class="word-btn" data-dash>'+esc(T('yarnDash'))+'</button></div>',
    p=>{if(p.dataset.c!==undefined)save.yarn.c=+p.dataset.c;else if(p.dataset.w!==undefined)save.yarn.w=+p.dataset.w;else save.yarn.dash=!save.yarn.dash;tie()},
    box=>box.querySelectorAll('button').forEach(x=>x.ariaPressed=x.dataset.c!==undefined?+x.dataset.c===save.yarn.c:x.dataset.w!==undefined?+x.dataset.w===save.yarn.w:!!save.yarn.dash))}
  };
  host.querySelectorAll('[data-tool]').forEach(b=>{b.onpointerdown=e=>e.stopPropagation();b.onclick=()=>{if(!can)return;const t=b.dataset.tool;if(!ctx.order&&t==='order')return;if(!['pin','paper','yarn'].includes(t)){const was=board.querySelector('.fit');if(was){was.remove();o.hold(false)}}tools[t](b)}});
  if(!ctx.order)host.querySelectorAll('[data-tool=order],.tools .gap').forEach(x=>x.remove());
  // 번호를 다른 카드의 번호에 끌어 놓으면 차례만 바뀐다. 카드는 놓인 자리에 그대로 있고 실이 새 차례로 다시 걸린다.
  if(!wide())swap(ctx,'.node u','.card[data-key]',(...two)=>{for(const i of two){const k=items[i].momentKey,el=els.get(k);save.spots[k]??=[parseFloat(el.style.left),parseFloat(el.style.top),+el.style.zIndex||0]}save.cut=[];keep()},true);
  lay();tie();mark();sift();host._ro=new ResizeObserver(lay);host._ro.observe(board);
  host._undoFn=can?undo:null;if(!host._zKey){host._zKey=1;host.addEventListener('keydown',e=>{if(host._undoFn&&(e.ctrlKey||e.metaKey)&&!e.shiftKey&&e.key.toLowerCase()==='z'&&!e.target.closest?.('.editing')){e.preventDefault();e.stopPropagation();host._undoFn()}})}
  // 원본 58 의 커서 고리(cursorRing): 마우스일 때만, 잡을 수 있는 것 위에서 커지고 끄는 동안 더 커진다(숫자 그대로 32 · 48 · 56px).
  if(!sample&&matchMedia('(hover:hover) and (pointer:fine)').matches){const ring=document.createElement('i');ring.className='cursorRing';board.append(ring);
   board.addEventListener('pointermove',e=>{if(e.pointerType!=='mouse')return;const b=board.getBoundingClientRect();ring.style.left=e.clientX-b.left+'px';ring.style.top=e.clientY-b.top+'px';ring.classList.add('on');ring.classList.toggle('magnetic',!!e.target.closest?.('.card,.pin,.tie,button,.word'));ring.classList.toggle('dragging',!!board.querySelector('.card.held,.word.held')||board.classList.contains('tying'))});
   board.addEventListener('pointerleave',()=>ring.classList.remove('on'))}
  if(!sample&&!still.matches){let last=0;const run=now=>{if(!board.isConnected)return;if(now-last>30&&!document.hidden&&lines.size&&board.offsetWidth){last=now;swing(now)}requestAnimationFrame(run)};requestAnimationFrame(run)}
 })
}
