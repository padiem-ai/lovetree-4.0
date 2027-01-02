// #3376 나의 공간 배경. 화면을 열 때만 읽는다.
const {el,button}=LT,owner=()=>Store.nick&&ServerApi.mode()==='server'?Store.nick+'\0'+ServerApi.subject():'';
const words={change:'배경 바꾸기',move:'위아래로 끌면 보일 자리를 맞출 수 있어요',reset:'처음처럼',save:'이걸로 할래요',done:'배경을 바꿨어요',position:'배경 높이'};
const css=document.createElement('link');css.rel='stylesheet';css.href='/v51/cover12.css';document.head.append(css);
const candidates=()=>[...new Map(Store.trees.flatMap(t=>t.moments.filter(m=>!m.out&&!globalThis.Gone51?.has?.(m.id)&&/^[A-Za-z0-9_-]{11}$/.test(m.id)).map(m=>[m.id,m]))).values()];
const auto=l=>l.slice().sort((a,b)=>(b.likes||0)-(a.likes||0))[0];
export async function readCover(expected=ServerApi.subject()){
 const r=await ServerApi.patient(()=>fetch('/api/v5/cover',{credentials:'same-origin',headers:{accept:'application/json'}}));if(r.status===404||r.status===503)return {cover:null,available:false};
 if(!r.ok)throw Error('cover');const d=await r.json();if(!expected||d.subject!==expected)throw Error('session');return d;
}
async function saveCover(c,who){
 const expected=ServerApi.subject(),data=c||{id:null},body=JSON.stringify(data);
 if(globalThis.Agree&&typeof Agree.gate==='function'&&!await Agree.gate('/api/v5/cover',{method:'PUT',body:data}))throw Error('agreement');
 if(!expected||owner()!==who||ServerApi.subject()!==expected)throw Error('session');
 const r=await fetch('/api/v5/cover',{method:'PUT',credentials:'same-origin',headers:{'content-type':'application/json',accept:'application/json','x-lovetree-subject':expected},body});if(!r.ok)throw Error('cover');const d=await r.json();if(d.subject!==expected)throw Error('session');return d;
}
let serial=0,dialog=null;
addEventListener('lt:left',()=>{++serial;dialog?.close();document.querySelector('#space>.spCover')?.remove()});
export async function show(page){
 const tag=++serial,who=owner(),l=candidates();page.querySelector(':scope>.spCover')?.remove();if(!l.length||Lang.now!=='ko')return;
 const b=el('div','lvBanner spCover'),im=el('img');im.alt='';b.append(im);page.prepend(b);
 const render=c=>{const m=c?.id?l.find(m=>m.id===c.id)||{id:c.id}:auto(l);LT.pic(im,m,true);im.style.objectPosition='50% '+(m.id===c?.id?c.y:34)+'%'};
 render(null);if(!who)return;
 let got;try{got=await readCover(ServerApi.subject())}catch{return}
 if(tag!==serial||who!==owner()||!b.isConnected)return;render(got.cover);
 if(got.available)b.append(button('cv12Go',words.change,()=>{const choices=l.slice(0,120);if(got.cover?.id&&!choices.some(m=>m.id===got.cover.id)){if(choices.length===120)choices.pop();choices.push(l.find(m=>m.id===got.cover.id)||{id:got.cover.id})}open(choices,got.cover,who,async c=>{await saveCover(c,who);if(who===owner()){got.cover=c;render(c)}})}));
}
function open(l,initial,who,save){
 if(dialog?.open)return;
 let c={...(l.find(m=>m.id===initial?.id)?initial:{id:auto(l).id,y:34})},drag=null,busy=false;
 const d=dialog=el('dialog','cv12'),head=el('div','cv12Top'),view=el('div','cv12View'),big=el('img'),grid=el('div','cv12Grid'),foot=el('div','cv12Foot');
 big.alt='';big.draggable=false;view.append(big);view.tabIndex=0;view.setAttribute('role','slider');view.setAttribute('aria-valuemin','0');view.setAttribute('aria-valuemax','100');view.ariaLabel=words.position;
 const paint=()=>{LT.pic(big,l.find(m=>m.id===c.id),true);big.style.objectPosition='50% '+c.y+'%';view.setAttribute('aria-valuenow',String(c.y));grid.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.id===c.id)))};
 view.onkeydown=e=>{const delta={ArrowUp:1,ArrowRight:1,ArrowDown:-1,ArrowLeft:-1,PageUp:10,PageDown:-10}[e.key];if(delta===undefined&&!['Home','End'].includes(e.key))return;e.preventDefault();c.y=e.key==='Home'?0:e.key==='End'?100:Math.max(0,Math.min(100,c.y+delta));big.style.objectPosition='50% '+c.y+'%';view.setAttribute('aria-valuenow',String(c.y))};
 head.append(el('h2','',words.change),button('round','✕',()=>d.close(),T('close')));
 view.onpointerdown=e=>{view.setPointerCapture(e.pointerId);drag={y:e.clientY,from:c.y}};
 view.onpointermove=e=>{if(!drag)return;const over=Math.max(40,big.clientWidth*9/16-view.clientHeight);c.y=Math.round(Math.max(0,Math.min(100,drag.from-(e.clientY-drag.y)/over*100)));big.style.objectPosition='50% '+c.y+'%';view.setAttribute('aria-valuenow',String(c.y))};
 view.onpointerup=view.onpointercancel=()=>drag=null;
 grid.append(...l.map(m=>{const b=button('','',()=>{c={id:m.id,y:34};paint()},LT.line(m)),i=LT.pic(el('img'),{...m,thumb:true});i.alt='';b.dataset.id=m.id;b.append(i);return b}));
 const send=async v=>{if(busy||owner()!==who)return;busy=true;for(const b of foot.children)b.disabled=true;try{await save(v);if(d.open)d.close();if(owner()===who)LT.toast(words.done)}catch{if(owner()===who)LT.toast(T('pleaseTryAgain'))}finally{busy=false;for(const b of foot.children)b.disabled=false}};
 foot.append(button('line',words.reset,()=>void send(null)),button('yes',words.save,()=>void send({...c})));
 d.append(head,view,el('p','',words.move),grid,foot);d.onclose=()=>{if(dialog===d)dialog=null;d.remove()};d.addEventListener('click',e=>{if(e.target===d&&!busy)d.close()});document.body.append(d);d.showModal();paint()
}
