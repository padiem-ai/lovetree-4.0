// 23차(119번): 놀이의 끝 장면 두 가지를 어떤 트리에도 쓰는 모양으로.
//   벚꽃 나무 = 디카프리오 놀이(부정기)의 끝 장면: 가지마다 순간이 달리고, 다 모이면 벚꽃이 한꺼번에 핀다(scene.js 의 bloom).
//   별밤 = 밤샘 드라마 놀이(어느새 밤샘)의 끝 장면: 밤하늘에 순간이 별처럼 이어진다(scene.js 의 night).
// 그리는 것은 놀이 모양(views/play.js)과 같은 scene() 을 그대로 쓴다. 새로 그리지 않는다.
import {scene} from '../scene.js';
function sceneShape(name,game){return {name,draw(host,tree,o){
 const big=o.mode==='full',rows=tree.items||[],sign=[tree.key||tree.title,game,o.mode,rows.length].join('|');let me=host.scene;
 if(me?.sign!==sign||me.sc.el.parentNode!==host){
  me?.sc.stop();const sky=big?$('sceneSky'):null;if(sky)sky.hidden=false;host.lime=null;
  const sc=scene({id:game,rows,solo:true,frame:big?$('seeStage'):null,custom:true,name:tree.title||tree.name||'',who:'',result:'',big:null,turns:[],genre:'',data:null,foot:0,sky,pick:i=>me.o.onPick?.(i)});
  host.replaceChildren(sc.el);me=host.scene={sign,sc,o};sc.over(true)
 }
 me.o=o;me.sc.set({rows,name:tree.title||tree.name||'',genre:'',result:'',turns:[],big:null,data:null});me.sc.lit(o.selected||0);
 if(big){$('treePage').classList.toggle('dark',me.sc.dark);const sky=$('sceneSky');if(sky)sky.hidden=false}
}}}
// #3063 M4a-2: 이름은 사전 열쇠로(blossomTree · starryNight).
SHAPES.blossom=sceneShape(T('blossomTree'),'deny');
SHAPES.starry=sceneShape(T('starryNight'),'binge');