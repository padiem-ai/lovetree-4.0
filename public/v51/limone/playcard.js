// 놀이 카드 · 놀이 상자 줄(디자인 11판 card.js 의 놀이 부분. 상자 줄은 v7.12 의 것으로 11판 화면에는 나오지 않는다). 놀이 화면(plays.js)이 쓴다. 모양은 playcard51.css.
//   카드 = 그림(뜻이 보이는 그림 다섯은 /v5/limone/assets/play 의 SVG, 나머지는 친구) + 이름 + 무엇이 남는지. 누르면 그 놀이, [+] 는 내 영상으로 만들기.
//   그림 안의 빈칸에는 내가 담은 순간과 내가 고른 사람의 순간만 사진으로 넣고, 모자란 칸은 친구가 채운다.
import {HOW} from './play-words.js';
import {boards,moments} from '/v5/limone/data.js';
import {menu,games} from './play-index.mjs';
import {rests} from './resting.js';
const gameName=id=>{
 const game=games[id];
 if(!game)return '';
 const key=Lang.now==='ko'?game.ko:game.key;
 return key?T(key):game.title
};
const {el,button}=LT,PALS=Brand.ids;
export const cats=menu.map(([id,key,ids])=>({id,key,ids:ids.filter(x=>!rests(x))})).filter(c=>c.ids.length);
export const catName=c=>T(c.key);
export const gameNameOf=id=>rests(id)?'':gameName(id);
// ---------- 놀이 상자 일곱 ----------
const TINT={crush:'#ff9dbb',scene:'#a9b8ff',laugh:'#ffc861',quiz:'#8fdcc0',back:'#d3b3ff',talk:'#8fd0ff',together:'#ffb08f'};
const cat=id=>()=>LT.go('/play?c='+id),play=id=>()=>Plays51.play(id);
// [열쇠, 친구]. 이름과 가는 곳은 분류의 것 그대로다(위의 칩과 같은 이름). 러비톡만 그 놀이를 바로 연다.
const BOX=[['crush','heart'],['scene','sleep'],['laugh','laugh'],['quiz','glasses'],['back','rewind'],['talk','phones',()=>gameName('talk'),play('talk')],['together','wave']].map(([k,pal,name,act])=>[k,pal,name||(()=>catName(cats.find(c=>c.id===k))),act||cat(k)]);
export function boxes(){
 const n=el('nav','pboxes');n.setAttribute('aria-label',T('plays'));
 for(const [k,pal,name,act] of BOX){const b=button('','',act),s=el('span','pal'),i=el('img','bxPal');b.dataset.box=k;i.alt='';i.src='/v5/lemon/'+pal+'.png';s.style.setProperty('--c',TINT[k]);s.append(i);b.append(s,name());n.append(b)}
 return n
}
// ---------- 카드의 회색 글: 무엇이 남는지. 순간 수는 그 놀이 자료에 든 수 그대로다 ----------
const PAIRS=['duo','duel','talk'],TREES=['cup','past','person','whothis'];
function leaves(id){
 if(PAIRS.includes(id))return T('leavesPair');
 const n=id==='whothis'?0:(boards[id]||[]).length;      // 이 놀이는 정해 둔 자료가 아니라 러비들의 발견을 고른다
 return n===1?T('leavesOne'):n>1?T('leavesTreeN',n):TREES.includes(id)?T('leavesTree'):''
}
// ---------- 카드의 그림 ----------
const ART={first:'first',faces:'faces',cup:'cup',kin:'kin',woni:'three',v:'quiz',six:'six',talk:'talk',meet:'meet'},NS='http://www.w3.org/2000/svg',texts=new Map();
const svgText=f=>{if(!texts.has(f))texts.set(f,fetch('/v5/limone/assets/play/'+f+'.svg').then(r=>r.ok?r.text():Promise.reject(new Error(f))).catch(e=>{texts.delete(f);throw e}));return texts.get(f)};
let artNo=0;
function drawArt(text,picks){
 const svg=new DOMParser().parseFromString(text,'image/svg+xml').documentElement;if(svg.nodeName!=='svg')throw new Error('svg');
 svg.querySelectorAll('script,foreignObject,a,style').forEach(x=>x.remove());
 // 한 화면에 그림이 여러 장 들어가므로 그림 안의 번호(id)를 그림마다 다르게 바꾼다.
 const p='pa'+(++artNo)+'-';
 for(const e of svg.querySelectorAll('*'))for(const a of [...e.attributes]){
  if(/^on/i.test(a.name))e.removeAttribute(a.name);
  else if(/^(xlink:)?href$/i.test(a.name)){if(a.value.startsWith('#'))e.setAttribute(a.name,'#'+p+a.value.slice(1));else e.removeAttribute(a.name)}
  else if(a.name==='id')e.setAttribute('id',p+a.value);
  else if(a.value.includes('url(#'))e.setAttribute(a.name,a.value.replace(/url\(#/g,'url(#'+p))
 }
 const make=k=>document.createElementNS(NS,k),defs=make('defs');svg.prepend(defs);
 [...svg.querySelectorAll('[id^="'+p+'slot"]')].sort((a,b)=>parseInt(a.id.split('slot')[1])-parseInt(b.id.split('slot')[1])).forEach((r,i)=>{
  const m=picks[i],g=k=>r.getAttribute(k)||'0';r.classList.add('artSlot');if(!m)return;
  const pat=make('pattern'),bg=make('rect'),img=make('image');
  pat.setAttribute('id',p+'pic'+i);pat.setAttribute('patternUnits','userSpaceOnUse');for(const k of ['x','y','width','height'])pat.setAttribute(k,g(k));
  for(const x of [bg,img]){x.setAttribute('width',g('width'));x.setAttribute('height',g('height'))}
  bg.setAttribute('fill',m.pal?m.color:r.getAttribute('fill')||'#2a2a31');img.setAttribute('preserveAspectRatio',m.pal?'xMidYMid meet':'xMidYMid slice');img.setAttribute('href',m.pal?'/v5/lemon/'+m.pal+'.png':'https://i.ytimg.com/vi/'+m.id+'/mqdefault.jpg');
  pat.append(bg,img);defs.append(pat);r.setAttribute('fill','url(#'+p+'pic'+i+')')
 });
 svg.removeAttribute('width');svg.removeAttribute('height');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
 return document.importNode(svg,true)
}
const mix=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const usable=m=>!m.out&&(!m.kind||m.kind==='youtube')&&/^[\w-]{11}$/.test(String(m.id||'')),ALIAS={talk:'yeotalk',duo:'cortis',duel:'counter'};
const TONE=['#ffd9e4','#dfe4ff','#ffe9b8','#d2f3e6','#eadcff','#d6ecff','#ffdccb'];
function picksFor(id,n){
 const like=Store.nick?Taste.keys().filter(k=>k[0]==='p').map(k=>k.slice(2)):[],mine=Store.trees.flatMap(t=>t.moments.filter(usable));
 const near=like.length?[...moments(boards[id]||[]),...moments(boards[ALIAS[id]]||[]),...SITE.trees.flatMap(t=>t.moments)].filter(m=>usable(m)&&People.of(m).some(p=>like.includes(p))):[];
 const seen=new Set(),got=[...mix(mine).sort((a,b)=>!!a.vertical-!!b.vertical).slice(0,n*2),...mix(near)].filter(m=>!seen.has(m.id)&&seen.add(m.id)).slice(0,n),k0=Math.max(0,Object.keys(ART).indexOf(id));
 for(let i=got.length;i<n;i++)got.push({pal:PALS[(k0*2+i)%PALS.length],color:TONE[(k0+i)%7]});
 return mix(got)
}
async function art(b,p,id){
 try{
  const [dark,light]=await Promise.all([svgText(ART[id]+'_dark'),svgText(ART[id]+'_light')]),picks=picksFor(id,(dark.match(/id="slot\d+"/g)||[]).length),a=drawArt(dark,picks),c=drawArt(light,picks);
  a.classList.add('artDark');c.classList.add('artLight');p.replaceChildren(a,c);b.classList.add('in')
 }catch{p.className='vPic pal';pal(p,0);b.classList.add('in')}      // 그림을 못 받으면 친구가 대신 선다
}
const HUE=['#ff9dbb','#a9b8ff','#ffc861','#8fdcc0','#d3b3ff','#8fd0ff','#ffb08f'];
function pal(p,n){const i=el('img');p.style.setProperty('--c',HUE[n%7]);i.src='/v5/lemon/'+PALS[n*3%PALS.length]+'.png';i.alt='';p.replaceChildren(i)}
// 11판: 놀이 열두 가지는 그 놀이가 어떤 모양인지 보이는 그림 한 장(/v51/limone/play/)을 쓴다.
function shot(p,id){const i=el('img');i.src=games[id].shot;i.alt='';i.decoding='async';p.append(i)}
// ---------- 12판의 상자 카드: 이름 아래 판에 그 놀이를 어떻게 노는지가 보인다 ----------
// [판의 모양, 상자 색]. 적지 않은 놀이는 장면 한 장이다.
const BOARD={cup:['vs','#ffb3cf'],past:['then','#ffe79a'],talk:['chat','#a9dcff'],relay:['chat','#bfe57c'],v:['quiz','#ffe79a'],first:['time','#ffc4dc',Lang.now==='ko'?'04.7초':'04.7s'],laugh:['time','#ffb49a','00:08'],binge:['moon','#cfc4ff',Lang.now==='ko'?'밤 11시 → 3시':'23:00 → 03:00'],whothis:['plain','#c6b8ff'],kin:['plain','#bfe57c'],yeo:['plain','#ffbe9f'],stop:['plain','#b9e8d8'],blind:['tags','#ffd84a'],saymatch:['quiz','#ffe79a']};
// 판에 들어갈 장면: 내가 담았거나 고른 사람의 것을 먼저, 모자라면 그 놀이의 장면으로. 한 화면에서 같은 영상은 되도록 한 번만 쓴다.
function stills(id,n,used){
 const pool=[...picksFor(id,n),...mix(moments(boards[id]||[])),...mix(moments(boards[ALIAS[id]]||[])),...mix(SITE.trees.flatMap(t=>t.moments))].filter(m=>m.id&&usable(m));
 const got=[];
 for(const again of [false,true])for(const m of pool)if(got.length<n&&!got.includes(m.id)&&(again||!used.has(m.id))){got.push(m.id);used.add(m.id)}
 return got
}
function board(id,used,shown){
 const [kind,,say]=BOARD[id]||['plain'],box=el('span','gf12 g-'+kind),bit=(c,x='')=>el('i',c,x),some=(c,n,on=1)=>Array.from({length:n},(_,i)=>bit(c+(i===on?' on':'')));
 const pics=(shown||stills(id,kind==='tags'?3:kind==='vs'||kind==='then'?2:1,used)).map(v=>{const s=bit('ph12'),i=el('img');i.alt='';i.decoding='async';i.src='https://i.ytimg.com/vi/'+v+'/mq2.jpg';s.append(i);return s});
 box.setAttribute('aria-hidden','true');
 // 이름 가리고 보기: 장면마다 번호만 붙는다
 box.append(...(kind==='tags'?pics.map((x,i)=>{const s=bit('tag12');s.append(x,bit('no12',String(i+1)));return s}):pics));
 if(kind==='vs')box.append(bit('vs12','VS'));
 else if(kind==='then')box.append(bit('vs12','→'));
 else if(kind==='quiz'){const r=bit('ans12');r.append(...some('a12',4));box.append(r)}
 else if(kind==='chat'){const r=bit('say12');r.append(...some('bub12',3));box.append(r)}
 else if(say)box.append(bit('time12',say));
 return box
}
export function boxCards(ids,used=new Set()){
 return cards(ids,id=>board(id,used))
}
// 놀이판이 아니라 따로 여는 화면의 상자 카드. [+] 는 없다. shown 을 주면 판에 그 장면을 쓴다.
export function awayCard(id,name,go,used,shown){
 const w=el('div','playWrap box12'),b=button('vCard pile gameCard in','',go);b.dataset.game=id;w.style.setProperty('--c',BOARD[id][1]);
 b.append(el('strong','',name),board(id,used,shown));w.append(b);return w
}
// 놀이 카드 여러 장: 그림이 따로 없는 놀이는 차례대로 다른 친구가 선다.
export function cards(ids,face){
 let turn=0;
 return ids.filter(gameName).map(id=>{
  const w=el('div',face?'playWrap box12':'playWrap'),b=button('vCard pile gameCard','',play(id)),p=el('span',games[id].shot?'vPic shot':ART[id]?'vPic art':'vPic pal');b.dataset.game=id;b.append(p);
  if(face){w.style.setProperty('--c',(BOARD[id]||[])[1]||HUE[turn++%7]);b.classList.add('in')}
  else if(games[id].shot){shot(p,id);b.classList.add('in')}
  else if(ART[id]){p.dataset.art=ART[id];void art(b,p,id)}else{pal(p,turn++);b.classList.add('in')}
  const name=el('strong','',gameName(id)),how=el('small','',Lang.now==='ko'&&HOW[id]||leaves(id));
  if(face)b.replaceChildren(name,face(id),how);else b.append(name,how);
  const plus=button('makePlus','+',e=>{e.stopPropagation();Plays51.play(id,'make')},T('makeWithMyVideo'));plus.dataset.make=id;w.append(b,plus);return w
 })
}
