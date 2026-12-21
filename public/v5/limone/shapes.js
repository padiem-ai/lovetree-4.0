// #3000 묶음 C: 2판 보기 15가지를 사이트의 모양 자리(shape.js)에 끼운다. 모양마다의 그림은 views/ 에 있다.
import {draw as mind} from './views/mind.js';
import {draw as love} from './views/love.js';
import {draw as index} from './views/index.js';
import {draw as board} from './views/board.js';
import {draw as lp} from './views/lp.js';
import {draw as calendar} from './views/calendar.js';
import {draw as book} from './views/book.js';
import {draw as wall} from './views/wall.js';
import {bloom,vine} from './views/bloom.js';
import {draw as list} from './views/list.js';
import {draw as shelf} from './views/shelf.js';
import {draw as statue} from './views/statue.js';
import {register as registerPath} from './views/path.js';
export const views={love,bloom,vine,list,mind,index,board,lp,calendar,book,shelf,statue,wall};
// 2판과 같은 차례: 나무 · 꽃 나무 · 밤 덩굴 · 재생목록 · 마인드맵 · 회전 카드 · (서른 칸) · 보드 · 달력 · LP · 그림책 · 서재 · 기억조각상 · 영상 벽 · 길
export const NAMES={love:T('treeForm'),bloom:T('bloomTree'),vine:T('vineTree'),list:T('playlist'),mind:T('mindMap'),index:T('flipCards'),board:T('board'),calendar:T('calendar'),lp:'LP',book:T('pictureBook'),shelf:T('studyRoom'),statue:T('memoryHall'),wall:T('videoWall')};
// 여러 파일을 주면 적은 차례대로 이어 붙여 한 장으로 만든다(큰 CSS를 역할별로 나눠도 겹침 순서는 그대로).
export async function sheet(...urls){const s=new CSSStyleSheet();s.replaceSync((await Promise.all(urls.map(async url=>(await fetch(url)).text()))).join('\n'));return s}
// #3000: 2판처럼 마인드맵 · 책장 · 깔끔하게 겉모양도 함께 읽는다.
export const look=await sheet('/v5/limone/shape.css','/v5/limone/mind.css','/v5/limone/clean-shape.css','/v5/limone/shelf.css'),motion=await sheet('/v5/limone/motion.css');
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
for(const [id,name] of Object.entries(NAMES))Limone.shape(id,{name,draw(host,tree,o){
 const at=stage(host);at.box.classList.toggle('clean',typeof Clean!=='undefined'&&Clean.on());if(at.held){at.late=true;return}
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
}});
// 길(감정 길)은 다른 보기와 달리 그림자 안이 아니라 #treeShape 바로 안에 그린다(pan5.css 의 규칙을 그대로 쓴다).
registerPath();
