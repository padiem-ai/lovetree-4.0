// #3063 M4a: 5.1 트리 화면의 보기 연결. 바꾼 보기(회전 카드)만 /v51/ 것이고, 나머지 보기는 /v5/ 것을 그대로 불러 쓴다(복사하지 않는다).
// /v5/ 의 shapes.js 와 달리 `stage`(정면에 온 순간을 그 안에서 트는 보기)를 보기에 함께 적는다 — 공용 connect.js 의 Limone.shape 는 stage 를 받지 않아 SHAPES 에 직접 적는다.
import {NAMES,sheet} from '/v5/limone/shapes.js';
import {draw as mind} from '/v5/limone/views/mind.js';
import {draw as love} from '/v5/limone/views/love.js';
import {draw as index} from './views/index.js';
import {draw as board} from '/v5/limone/views/board.js';
import {draw as lp} from '/v5/limone/views/lp.js';
import {draw as calendar} from '/v5/limone/views/calendar.js';
import {draw as book} from '/v5/limone/views/book.js';
import {draw as wall} from '/v5/limone/views/wall.js';
import {bloom,vine} from '/v5/limone/views/bloom.js';
import {draw as list} from '/v5/limone/views/list.js';
import {draw as shelf} from '/v5/limone/views/shelf.js';
import {draw as statue} from '/v5/limone/views/statue.js';
export const views={love,bloom,vine,list,mind,index,board,lp,calendar,book,shelf,statue,wall};
// 정면에 온 것을 그 안에서 트는 보기: 트리 화면이 재생기를 이 안으로 옮긴다. 지금은 회전 카드만(나머지는 M4c).
export const STAGES=['index'];
// 보기 겉모양은 /v5/ 것에 회전 카드(정면 재생) 규칙을 한 장 더 얹는다.
const look=await sheet('/v5/limone/shape.css','/v5/limone/mind.css','/v5/limone/clean-shape.css','/v5/limone/shelf.css'),motion=await sheet('/v5/limone/motion.css','/v51/limone/index51.css');
const bags=new Map();       // 트리마다 하나: 확대한 자리, 나무의 빛깔처럼 보는 동안 남는 것
function stage(host){
 if(host.lime?.box.parentNode===host)return host.lime;
 const box=LT.el('div','limeBox'),pages=LT.el('div'),el=document.createElement('div'),root=box.attachShadow({mode:'open'});
 root.adoptedStyleSheets=[look,motion];root.append(el);host.replaceChildren(box,pages);
 // 메모 종이는 모양이 아니라 memo.js 가 받는다.
 root.addEventListener('pointerdown',e=>{const s=e.target.closest('[data-slip]');if(s)Memo.grab(e,{...(s.dataset.loose?{loose:s.dataset.loose}:{from:s.dataset.slip}),text:s.classList.contains('blank')?'':s.textContent,node:s})},true);
 root.addEventListener('click',e=>{if(e.target.closest('[data-slip]')){e.stopPropagation();e.preventDefault()}},true);
 // 손에 들고 있는 동안에는 다시 그리지 않는다. 놓은 뒤에 밀린 것을 한 번 그린다(soon: 바로 다른 순간으로 간다).
 const me={box,el,pages,was:'',held:false,late:false,hold(v,soon){me.held=v;if(!v&&me.late){me.late=false;if(!soon)host.again()}}};
 return host.lime=me
}
for(const [id,name] of Object.entries(NAMES))SHAPES[id]={name,stage:STAGES.includes(id),draw(host,tree,o){
 const at=stage(host);at.box.classList.toggle('clean',typeof Clean!=='undefined'&&Clean.on());if(at.held){at.late=true;return}
 // 정면에서 트는 보기도 보통 때는 그림만 그린다. [전체 보기] 일 때만 재생기가 정면에 앉는다.
 if(STAGES.includes(id)){at.was=id;at.el.classList.remove('calm');views[id](at.el,{...tree,characterId:tree.who},{...o,cast:o.mode==='full'});o.onSeat?.();return}
 if(at.el.front){at.el.front.drop?.();at.el.front=at.el.cast=null}
 const {from}=Grove.at(host,tree,o),key=tree.key||tree.title;
 if(!bags.has(key))bags.set(key,{});
 const bag=Object.assign(bags.get(key),{variety:undefined,fold:undefined,pins:undefined},tree.looks,tree,{characterId:tree.who,round:{big:tree.big}});
 const was=[id,key,from,tree.items.length,o.mode].join(' ');
 at.el._ro?.disconnect();
 const pages=Grove.turn(host);at.pages.replaceWith(pages);at.pages=pages;host.classList.toggle('paged',!pages.hidden);
 views[id](at.el,bag,{...o,from,hold:at.hold});
 Pins.draw(host,id,tree);
 if(at.was===was)at.el.classList.add('calm');
 at.was=was
}};
TreePage.repaint();
