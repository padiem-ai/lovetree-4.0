// 러브트리 5.1(#3063): 모양은 /v5/ 공용을 쓰고, 대문(M1) · 트리 화면 보기 연결(M4a) · 놀이판(#3213)은 /v51/ 로 갈라 붙인다.
// 순서가 중요하다: arcade.js 가 /v5/limone/shapes.js 를 먼저 불러 보기를 등록하고, 그 뒤에 /v51/ 보기 연결이 같은 보기를 다시 등록해 덮는다.
import '/v5/limone/shapes.js';
import {MENU,catalog,menuName,descOf} from './arcade.js';
import {rests} from './resting.js';
import './shapes.js';
import './plays51.js';
import './packs.js';
import './result51.js';      // 놀이의 끝 화면
import './make51.js';
import {sheet} from '/v5/limone/shapes.js';
import {look,motion} from './shapes.js';
import {land} from '/v5/limone/arcade.js';
import {gallery,plain} from './gallery.js';
export {gallery,plain};
// 대문으로 바로 들어온 경우 먼저 입힌 마지막 장은 그대로 둔다. 적용 차례는 두 경로가 같다.
export async function styles(door){
 return [look,land,motion,door||await sheet('/v51/limone/door.css')]
}
// #3063 v6.27: 사용법의 놀이 목록은 놀이 메뉴의 분류와 차례를 그대로 쓴다.
Mine.plays(()=>MENU.map(([,name,ids])=>({name:T(name),ids:ids.filter(id=>catalog.has(id)&&!rests(id)).map(id=>({id,name:menuName(catalog.get(id)),said:descOf(catalog.get(id))}))})).filter(g=>g.ids.length));
// 대문의 시연 창 안(/v51/tree?…&tour=1)에서만: 저절로 도는 장면을 맡는 코드를 먼저 세운다
if(window.top!==window&&new URLSearchParams(location.search).has('tour'))await import('./tourin.js');
// 받은 링크의 트리를 끝까지 본 손님에게 대문을 이어 준다. 대문을 본 사람은 받지 않는다
if(Lang.now==='ko'&&window.top===window)document.addEventListener('lt-treedone',()=>{if(!Store.nick&&readLocal('doorSeen')!=='1')setTimeout(()=>void import('./doorway.js').then(m=>m.show(),()=>{}),900)});
