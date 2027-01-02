// [놀이] 화면(디자인 11판 plays.js). 주소는 /v51/play, 분야는 /v51/play?c=이름. 손님도 본다.
//   누구랑 놀까요?(기획사별로 고르기) → 놀이: 첫눈에 반한 사람은? · 말 놀이 둘 · 놀이 열두 장. 분야 화면은 칩 줄과 그 분야의 놀이만.
//   예전 주소 /v51/door?p= · ?g= · ?who= · ?play= 와 새 주소의 같은 물음은 편(packs.js)과 놀이판이 그대로 연다.
import {PACKS,WHO} from './packs-index.mjs';
import {cards,boxCards,awayCard,cats,catName} from './playcard.js';
import {PW,hasPack,packPicture} from './play-words.js';
import {rests} from './resting.js';
const {el,button}=LT,page=document.getElementById('plays'),chipRow=document.getElementById('plChips'),body=document.getElementById('plBody'),ENOUGH=5;
let built='',turn=0;
const cur=()=>cats.find(c=>c.id===new URLSearchParams(location.search).get('c'))||null;
function chips(c){
 chipRow.replaceChildren(...[{id:'',name:T('all')},...cats.map(x=>({id:x.id,name:catName(x)}))].map(x=>{
  const b=button('',x.name,()=>{const to=x.id?'/play?c='+x.id:'/play';if(LT.here()!==to)LT.go(to)});b.dataset.c=x.id;b.setAttribute('aria-pressed',String(x.id===(c?.id||'')));return b}))
}
// ---------- 카드 줄: 화면보다 길면 [‹] [›] 가 나온다. 마우스로 끌어도 넘어간다(디자인 card.js 의 rail) ----------
export function rail(r){
 const box=el('div','railBox');r.before(box);box.append(r);
 const go=d=>button('railGo '+(d<0?'prev':'next'),d<0?'‹':'›',()=>r.scrollBy({left:d*Math.max(200,r.clientWidth*.8),behavior:reduced()?'auto':'smooth'}),T(d<0?'back':'next')),prev=go(-1),next=go(1);box.append(prev,next);
 const fit=()=>{
  const max=r.scrollWidth-r.clientWidth;prev.hidden=max<8||r.scrollLeft<8;next.hidden=max<8||r.scrollLeft>max-8;
  const p=r.querySelector('.vPic'),a=p?.getBoundingClientRect(),o=box.getBoundingClientRect();if(a?.height)box.style.setProperty('--mid',Math.round(a.top-o.top+a.height/2)+'px')
 };
 r.addEventListener('scroll',fit,{passive:true});new ResizeObserver(fit).observe(r);new MutationObserver(()=>requestAnimationFrame(fit)).observe(r,{childList:true});fit();
 let from=null,moved=false;
 r.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'&&!e.button){from=[e.clientX,r.scrollLeft,e.pointerId];moved=false}});
 r.addEventListener('pointermove',e=>{
  if(!from||e.pointerId!==from[2])return;const dx=e.clientX-from[0];if(!moved&&Math.abs(dx)<8)return;
  if(!moved){moved=true;r.classList.add('dragging');try{r.setPointerCapture(e.pointerId)}catch{}}r.scrollLeft=from[1]-dx
 });
 const up=()=>{from=null;if(moved)setTimeout(()=>{moved=false;r.classList.remove('dragging')},0)};
 r.addEventListener('pointerup',up);r.addEventListener('pointercancel',up);
 r.addEventListener('click',e=>{if(moved){e.stopPropagation();e.preventDefault()}},true);r.addEventListener('dragstart',e=>e.preventDefault())
}
// 분야 화면 맨 위의 첫 칩: 그 분야 친구의 얼굴. 누르면 친구 소개 창을 연다(디자인 11판 browse.js 의 catHi)
let friendBoxes=null;
function friendChip(c){
 const b=button('catHi','',async()=>{try{const m=await import('/v51/friendinfo.js');await m.open(CAT_FRIEND[c.id],b)}catch{LT.toast(T('listLoadFailed'))}});
 const fill=()=>{const k=CAT_FRIEND[c.id],f=friendBoxes?.find(x=>x.key===k);if(!f||!b.isConnected||b.firstChild)return;b.textContent=T(f.name);b.style.setProperty('--c',f.hex);b.style.setProperty('--i',f.ink);b.ariaLabel=T(f.name);const i=el('img');i.alt='';i.src='/v5/limone/assets/'+FRIEND_FILE[f.key]+'_64.png';b.append(i)};
 if(friendBoxes)fill();else import('./pals51.js').then(m=>{friendBoxes=m.boxes;fill()},()=>{});
 return b
}
const FRIEND_FILE={wave:'remi',heart:'rosie',sleep:'luna',laugh:'pangi',glasses:'lime',phones:'moni',rewind:'tori'},CAT_FRIEND={crush:'heart',scene:'sleep',laugh:'laugh',quiz:'glasses',back:'rewind',together:'wave'};
function lane(cls,title,...inside){const s=el('section','lane'+(cls?' '+cls:'')),h=el('header');h.append(el('h2','',title));s.append(h,...inside);return s}
// 체험(?c=cam): 다가가기 · 따라 하기. 그 화면을 처음 열 때 받는다(near.js)
let near=null;
async function cam(mark){
 chipRow.hidden=true;document.title=T('menuNear');if(built==='cam')return;
 try{near??=await import('./near.js')}catch{LT.toast(T('listLoadFailed'),[T('loadFailedRetry'),()=>draw()]);return}
 if(mark!==turn)return;built='cam';near.mount(body);page.scrollTop=0
}
// ---------- 누구랑 놀까요?: 많이 한 그룹부터. 수는 서버가 센 것만 더하고(다섯 사람이 안 되는 편은 서버가 주지 않는다), 없으면 자료의 차례이고 표도 없다 ----------
const mine=w=>PACKS.filter(p=>!rests(p.g)&&(p.by===w||WHO[p.by]?.of===w));
// 기획사별로 고르기: 누르면 그 묶음만 남는다. 묶음이 없는 것(드라마 · 스포츠 들)은 맨 끝 칩에 모인다.
const LABELS=['신인','하이브','SM','JYP','YG','스타쉽','KQ','더블랙레이블','큐브','웨이크원','그 밖','솔로 · 밴드','트로트'];
function groups(){
 const r=el('div','rail'),labels=el('div','plLabels'),s=lane('plWho',T('pk_with'),labels,r);let label='',people=new Map();
 const seek=el('input','plSeek');let word='';seek.type='search';seek.placeholder=PW('seek');seek.setAttribute('aria-label',PW('seek'));seek.oninput=()=>{word=seek.value.toLowerCase().replace(/\s/g,'');fill();r.scrollLeft=0};
 labels.setAttribute('role','group');labels.setAttribute('aria-label',T('pk_with'));
 labels.append(...['',...LABELS,'rest'].map(v=>{const b=button('',v?v==='rest'?PW('rest'):v:PW('everyone'),()=>{label=v;fill();r.scrollLeft=0});b.dataset.label=v;return b}));
 const fill=()=>{
  for(const b of labels.children)b.setAttribute('aria-pressed',String(b.dataset.label===label));
  const all=Object.entries(WHO).filter(([k,w])=>!w.of&&mine(k).length&&(!word||w.n.toLowerCase().replace(/\s/g,'').includes(word))&&(!label||(w.a||'rest')===label)).map(([k,w],i)=>({k,w,i,n:mine(k).reduce((a,p)=>a+(people.get(p.p)||0),0)})).sort((a,b)=>b.n-a.n||a.i-b.i);
  r.replaceChildren(...all.map((x,i)=>{
   const b=button('pkWho','',()=>Plays51.play(x.k,'who')),im=el('img'),f=el('span'),box=el('u');b.dataset.who=x.k;im.alt='';im.draggable=false;im.src=packPicture({id:x.w.face});
   f.append(im);box.append(f);if(x.n>=ENOUGH&&i<3)box.append(el('i','',String(i+1)));b.append(box,el('b','',x.w.n),el('small','',T('pk_games',mine(x.k).length)));return b}))
 };
 fill();s.querySelector('header').append(seek);rail(r);
 account.playCounts({packs:true}).then(l=>{const got=new Map((Array.isArray(l)?l:[]).map(x=>[x?.pack,Number(x?.people)||0]));if(got.size&&s.isConnected){people=got;fill()}}).catch(()=>{});
 return s
}
// ---------- 친구들이 해 봤어요: 내가 보낸 놀이를 받아서 한 사람들의 수(서버 기록). 없거나 못 읽으면 줄이 없다 ----------
async function echo(mark){
 const who=body.querySelector('.plWho');if(!who||!Store.nick)return;
 let list=[];try{list=await account.plays({echo:true})}catch{return}
 if(mark!==turn||!who.isConnected)return;body.querySelector('.plEcho')?.remove();
 const rows=(Array.isArray(list)?list:[]).map(x=>({x,t:Store.trees.find(t=>t.key===x.treeId)})).filter(({x,t})=>t&&x.people>0);if(!rows.length)return;
 const r=el('div','rail'),s=lane('plEcho',T('pk_echo'),r);
 r.append(...rows.map(({x,t})=>{
  const said=x.game==='laugh'?LT.list(x.held?T('pk_echoHeld',x.held):'',x.top?T('pk_echoTop',{n:x.top.at,a:x.top.people}):''):x.game==='v'?T('pk_echoBest',x.best||0):'';
  const b=button('pkEcho','',()=>LT.go('/tree?t='+encodeURIComponent(t.key))),im=LT.pic(el('img'),{...t.moments[0],thumb:true}),w=el('span');im.alt='';w.append(el('b','',T('playedN',{n:x.people})),el('small','',t.name));if(said)w.append(el('em','',said));b.append(im,w);return b}));
 who.before(s);rail(r)
}
// ---------- 놀이의 맨 앞 넷(12판의 차례): 이름 가리고 보기(다가가기) · 영상으로 대사 맞히기(/v51/quiz/) · 취향 월드컵 · 러비톡. 그 뒤에 넓은 카드 둘(/v51/pal/ · /v51/guess/).
//   '이 말, 누가 했을까?' 는 12판처럼 대사 맞히기 안에서 고른다. 따로 여는 화면은 글이 한국어뿐이라 한국어 화면에서만 나온다 ----------
const away=to=>{try{sessionStorage.setItem('lt72.vipFrom','/v51/play')}catch{}location.assign(to)};
const face=k=>{const i=el('i'),m=el('img');m.src='/v5/lemon/'+k+'.png';m.alt='';i.append(m);return i};
function wide(cls,title,say,row,to){
 const b=button('plBlind'+(cls?' '+cls:''),'',()=>away(to)),t=el('span','plBlindT'),r=el('span','plBlindR');
 t.append(el('b','',title),el('small','',say));r.append(...row);r.setAttribute('aria-hidden','true');b.append(t,r);return b
}
const tops=()=>[
 wide('plPal',PW('palT'),PW('palS'),['wave','heart','sleep','laugh','glasses'].map(face),'/v51/pal/'),
 wide('plMv',PW('mvT'),PW('mvS'),[el('i','',PW('mvN'))],'/v51/guess/')];
const FRONT=['cup','talk'];
function every(){
 const used=new Set(),ids=cats.flatMap(x=>x.ids),ko=Lang.now==='ko';
 return [...(ko?[awayCard('blind',PW('blindT'),()=>away('/v51/vip/?list=1&blind=1'),used),awayCard('saymatch',PW('matchT'),()=>away('/v51/quiz/'),used,['iQiPDnlRQuE'])]:[]),
  ...boxCards(FRONT.filter(x=>ids.includes(x)),used),...(ko?tops():[]),...boxCards(ids.filter(x=>!FRONT.includes(x)),used)]
}
export function draw(){
 const mark=++turn,inCam=new URLSearchParams(location.search).get('c')==='cam';page.classList.toggle('camOn',inCam);if(inCam)return void cam(mark);
 const c=cur(),sign=(c?.id||'all')+'|'+(Store.nick||'');
 chips(c);chipRow.hidden=!c;document.title=c?catName(c):T('plays');
 if(built!==sign){
  built=sign;
  if(c){
   const g=el('div','rail'),hi=friendChip(c);
   body.replaceChildren(lane('',catName(c),g));g.append(hi,...cards(c.ids));rail(g)
  }
  else{
   const all=el('div','plCards');all.append(...every());
   body.replaceChildren(...(hasPack('laugh')?[groups()]:[]),lane('plEvery',T('plays'),all))
  }
  page.scrollTop=0
 }
 if(!c)void echo(mark)
}
