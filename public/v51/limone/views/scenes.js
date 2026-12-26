// 23차(119번): 놀이의 끝 장면 두 가지를 어떤 트리에도 쓰는 모양으로.
//   벚꽃 나무 = 디카프리오 놀이(부정기)의 끝 장면: 가지마다 순간이 달리고, 다 모이면 벚꽃이 한꺼번에 핀다(scene.js 의 bloom).
//   별밤 = 밤샘 드라마 놀이(어느새 밤샘)의 끝 장면: 밤하늘에 순간이 별처럼 이어진다(scene.js 의 night).
// 그리는 것은 놀이 모양(views/play.js)과 같은 scene() 을 그대로 쓴다. 새로 그리지 않는다.
import {scene} from '../scene.js';
import {LINED} from '../rows51.js';
import {wide,pocket} from './common.js';
// 줄 세운 칸(10개부터)에는 몇 번째인지 적는다. 서른이 넘으면 지금 순간이 있는 서른만 그린다.
const numbers=(el,start)=>{const all=el.querySelectorAll('.sc-bud');all.forEach(b=>{if(all.length>LINED)b.dataset.n=start+ +b.dataset.bud+1;else delete b.dataset.n})};
function sceneShape(name,game){return {name,draw(host,tree,o){
 const big=o.mode==='full',all=tree.items||[],start=Math.floor((o.selected||0)/30)*30,rows=all.slice(start,start+30),sign=[tree.key||tree.title,game,o.mode,start,rows.length,wide(),pocket(o.mode)].join('|'),pk=pocket(o.mode),name0=pk?'':tree.title||tree.name||'';let me=host.scene;      // pk: 휴대폰의 트리 화면(디자인 11판)은 이름이 머리줄에 있어 장면 안에는 적지 않는다
 if(me?.sign!==sign||me.sc.el.parentNode!==host){
  me?.sc.stop();const sky=big?$('sceneSky'):null;if(sky)sky.hidden=false;host.lime=null;
  const sc=scene({id:game,rows,solo:pk?2:true,frame:big?$('seeStage'):null,custom:true,name:name0,who:'',result:'',big:null,turns:[],genre:'',data:null,foot:0,sky,pick:i=>me.o.onPick?.(start+i)});
  host.replaceChildren(sc.el);me=host.scene={sign,sc,o,start};sc.over(true);
  // 다른 칸 위에 놓으면 둘의 차례가 바뀐다(나무와 같다)
  swappable(sc.el,{grip:'.sc-bud',card:'.sc-bud',can:()=>!!me.o.onOrder,done(a,b){const keys=me.all.map(m=>m.momentKey),i=start+ +a.dataset.bud,j=start+ +b.dataset.bud;if(!keys[i]||!keys[j])return;[keys[i],keys[j]]=[keys[j],keys[i]];me.o.onOrder(keys)}})
 }
 me.o=o;me.all=all;me.sc.set({dress:typeof Dress==='object'?Dress.get(tree,game==='binge'?'starry':'blossom',o.mode):undefined,rows,name:name0,genre:'',result:'',turns:[],big:null,data:null});me.sc.lit((o.selected||0)-start);numbers(me.sc.el,start);
 if(big){$('treePage').classList.toggle('dark',me.sc.dark);const sky=$('sceneSky');if(sky)sky.hidden=false}
}}}
// #3063 M4a-2: 이름은 사전 열쇠로(blossomTree · starryNight).
SHAPES.blossom=sceneShape(T('blossomTree'),'deny');
SHAPES.starry=sceneShape(T('starryNight'),'binge');