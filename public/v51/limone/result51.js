// 놀이의 끝 화면(확정 디자인 v7.12 의 views/play.js 와 tree.js 의 놀이 결과 부분). 놀이로 만든 트리는 그 놀이의 끝 그림으로 본다.
//   그림은 놀이판과 같은 것(scene.js)을 그대로 부른다. 영상은 트리 화면의 재생기에서 나오고, 그림은 그 옆(폰은 아래)에, 바탕색은 화면 전체에 깔린다.
//   [처음부터 보기]를 누르면 놀던 때의 장면이 처음부터 흐르고, 마지막이 끝나면 끝 그림으로 돌아온다.
import {scene} from './scene.js';
import {boards} from '/v5/limone/data.js';
import {catalog} from './arcade.js';
import {sheet} from '/v5/limone/shapes.js';
import {keeper} from './pals51.js';
const css=await sheet('/v51/limone/arcade-scene.css'),base=new CSSStyleSheet();
base.replaceSync(':host{position:absolute;inset:0;display:block}*{box-sizing:border-box}button{font:inherit;letter-spacing:inherit;color:inherit;background:none;border:0;padding:0;min-width:0;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent}img{display:block;max-width:100%}.sc-bud:after,.sc-cap{display:none}');
const {el,button}=LT,page=$('treePage'),stage=$('treeShape'),ko=()=>Lang.now==='ko',near=m=>m.id+' '+Math.round(m.start);
const attach=(box,...inner)=>{const r=box.attachShadow({mode:'open'});r.adoptedStyleSheets=[css,base];r.append(...inner);return box};
// 화면 뒤에 깔리는 놀이의 바탕
const sky=el('div'),skyIn=document.createElement('div');sky.id='endSky';sky.hidden=true;sky.ariaHidden='true';attach(sky,skyIn);page.prepend(sky);
// 저장할 때 빠지는 것(나라 · 연도 …)은 놀이의 자료에서 다시 찾는다.
const rowsOf=tree=>{
 const p=tree.play,list=p.pack?globalThis.Packs51?.rows(p.pack)||[]:boards[catalog.get(p.id)?.board]||[],by=new Map(list.map(m=>[near(m),m])),quiz=Array.isArray(p.data?.quiz)?p.data.quiz:[];
 return tree.moments.map((m,i)=>({...by.get(near(m)),...(Number(quiz[i]?.y)?{year:Number(quiz[i].y)}:{}),...m}))
};
let me=null,clock=0;
function stop(){clearInterval(clock);clock=0;me?.sc.stop();me=null;stage.play51=null;sky.hidden=true;page.classList.remove('scened','endNight','told51');moods.hidden=true}
// 처음부터 보기: 재생기의 시각을 그림에 넘기고, 마지막 순간의 끝에서 끝 그림으로 돌아온다.
function follow(){
 if(!me?.walk)return;const i=TreePage.at,m=me.rows[i],t=TreePage.time,len=Math.max(1,(m?.end||0)-(m?.start||0));if(!m)return;
 if(TreePage.playing&&t>=m.start-.5)me.sc.tick(Math.max(0,Math.min(1,(t-m.start)/len)),t);
 if(i===me.rows.length-1&&t>=m.end-.3&&t<m.end+2){TreePage.rest();still()}
}
function still(){clearInterval(clock);clock=0;if(!me)return;me.walk=false;me.sc.lit(TreePage.at);me.sc.over();says()}
function walk(){if(!me)return;me.walk=true;if(me.sc.ended)me.sc.go(0);clearInterval(clock);clock=setInterval(follow,200);me.o.onPick(0);says()}
// 결과 한 줄은 그림 안에 같은 말이 없을 때만 적는다(디자인의 규칙 그대로). 세계 첫눈은 내 초가 그림에 글로 나오지 않아 늘 적는다.
const says=()=>{const r=$('treeOutcome').textContent;page.classList.toggle('told51',!!r&&!!me&&me.id!=='first'&&me.sc.el.textContent.includes(r));$('sceneStart')?.toggleAttribute('hidden',!me||me.walk)};
function draw(host,t,o){
 const tree=host===stage&&TreePage.tree?.play?TreePage.tree:null;if(!tree)return;
 const p=tree.play,id=Arcade.idOf(p),rows=rowsOf(tree),genre=p.genre||'',quizTurns=p.id==='v'?((p.turns||[]).filter(x=>typeof x.correct==='boolean')):[],shownResult=p.id==='v'&&quizTurns.length&&!p.versus?T('quizResult',{a:quizTurns.filter(x=>x.correct).length,b:quizTurns.length}):(p.result||''),sign=[tree.key||tree.clientKey||tree.name,shownResult,id,rows.length].join('|');
 if(me?.sign!==sign||me.box.parentNode!==host){
  if(me)stop();host.lime=null;sky.hidden=false;page.classList.add('scened');
  const sc=scene({id,rows,solo:true,frame:$('seeStage'),custom:!!(p.custom||p.pack||p.byHand),name:tree.name,who:p.who||'',result:shownResult,big:p.big,turns:p.turns||[],genre,data:p.data||null,foot:52,sky:skyIn,pick:i=>me.o.onPick(i)}),box=attach(el('div','endBox'),sc.el);
  host.replaceChildren(box);me=host.play51={id,sign,sc,box,o,rows,walk:false};
  if(rows.length>1){const b=button('yes small',T('fromTheStart'),walk);b.id='sceneStart';host.append(b)}
  sc.over(true);
  // 편의 장면 자료(연도 등)가 아직 없으면 받은 뒤 다시 그린다.
  if(p.pack&&!globalThis.Packs51?.rows(p.pack).length)void globalThis.Packs51?.prepare(p.pack).then(()=>{if(me?.sign===sign)me.sc.set({rows:me.rows=rowsOf(tree)})})
 }
 me.o=o;me.rows=rows;me.sc.set({rows,name:tree.name,genre,result:shownResult,turns:p.turns||[],big:p.big,data:p.data||null});
 if(me.walk)me.sc.go(o.selected);else me.sc.lit(o.selected);
 page.classList.toggle('endNight',me.sc.dark);says()
}
// 놀이로 만든 트리를 보는 동안에만 모양 목록(SHAPES)에 있다. 다른 트리와 다른 화면에서는 목록에 없어, 모양을 차례로 도는 곳이 빈 칸을 만나지 않는다.
const shape={name:T('thisGamesView'),draw},offer=on=>{if(on)SHAPES.play=shape;else delete SHAPES.play};
new MutationObserver(()=>{if(page.hidden)offer(false);if(me&&(stage.dataset.shape!=='play'||page.hidden))stop()}).observe(page,{attributes:true,attributeFilter:['hidden','data-shape'],subtree:true});
new MutationObserver(()=>{if(me){stop();TreePage.repaint()}}).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});

// ---------- 배경 ----------
const moods=el('div'),genre=button('line',T('genre'),()=>{
 const p=TreePage.tree?.play;if(!p)return;if(!moods.hidden){moods.hidden=true;genre.setAttribute('aria-expanded','false');return}
 moods.replaceChildren(...[['',T('asItWas')],...Scene.GENRES].map(([id,name])=>{const b=button('',name,()=>{
  const t=TreePage.tree;moods.hidden=true;genre.setAttribute('aria-expanded','false');t.play={...t.play,genre:id};if(t.draft&&t.made)Store.edit(t,d=>{d.play={...d.play,genre:id}});TreePage.repaint();genre.focus({preventScroll:true})});b.setAttribute('aria-pressed',String((p.genre||'')===id));return b}));
 moods.hidden=false;genre.setAttribute('aria-expanded','true')
});
genre.id='seeGenre';genre.setAttribute('aria-expanded','false');moods.id='endMoods';moods.hidden=true;moods.setAttribute('role','group');moods.ariaLabel=T('genre');$('seeCount').after(genre);$('seeTop').after(moods);
document.addEventListener('pointerdown',e=>{if(!moods.hidden&&!moods.contains(e.target)&&e.target!==genre){moods.hidden=true;genre.setAttribute('aria-expanded','false')}});

// ---------- 머리줄 단추: 다시 하기 · 직접 만들어 보기 · 공유(심기는 가장 조용한 글 단추로 남는다) ----------
const make=button('yes small','',()=>{const t=TreePage.tree;if(!t?.play)return;TreePage.rest();if(!globalThis.Packs51?.make(t))Arcade.make(Arcade.idOf(t.play))});
make.id='treeMake';make.hidden=true;$('treeSend').before(make);
const small=matchMedia('(max-width:760px)'),tight=matchMedia('(max-width:1000px)');
const plant=$('treePlant'),home=plant.nextSibling,top=plant.parentNode;      // 좁은 폭에서는 그림판 아래로 내려 단추 줄이 한 줄이 된다
// 휴대폰 끝 화면에서는 영상 자체를 옮기지 않는다. 이름과 보기 단추는 영상 위, 다시 하기 줄은 영상 아래다.
const heading=el('header'),outcome=$('treeOutcome'),view=$('seeView');
heading.id='endHeading';
function seatEnd(low){
 if(low===!!heading.parentNode)return;
 if(low){
  // 전체 화면과 대체 보기 모두 #see 안에 있는 같은 단추로 닫는다.
  $('see').prepend(heading);
  heading.append($('treeBack'),$('treeName'),view);
  $('see').after(top);
  stage.after(outcome)
 }else{
  $('see').before(top);
  $('seeStage').append(view);
  // 넓게 시작하면 휴대폰 모듈이 이름 뒤에 묶음 단추를 뒤늦게 붙일 수 있다.
  top.prepend(...heading.children);
  $('treeWho').after(outcome);
  heading.remove()
 }
}
function frame(tree){
 offer(!!(tree?.play&&Arcade.idOf(tree.play)));
 const over=!!(tree?.made&&tree.draft&&tree.play),can=over&&!!globalThis.Packs51?.can(tree);page.classList.toggle('ended',over);make.hidden=!over;
 seatEnd(!!(over&&small.matches&&!document.documentElement.hasAttribute('data-embed')));
 // 11판과 나란히 본 열매·밤샘의 결과 문구는 다시 하기 바로 위에 있다. 첫눈 등 기존 놀이의 자리와 시험은 그대로 둔다.
 if(heading.parentNode){const above=['yeo','binge'].includes(tree?.play?.id);if(above&&outcome.parentNode!==top)top.prepend(outcome);else if(!above&&outcome.parentNode===top)stage.after(outcome)}
 const shapeKey=over||TreeWide.on()?'changeView':'shapeSwitch',shapeButton=$('seeShape');
 if(shapeButton.dataset.t!==shapeKey){shapeButton.dataset.t=shapeKey;shapeButton.textContent=T(shapeKey)}
 if(over&&tight.matches){if(plant.parentNode===top)$('seeTree').append(plant)}else if(plant.parentNode!==top)top.insertBefore(plant,home?.parentNode===top?home:null);      // 휴대폰에서는 뒤 단추가 댓글 아래로 옮겨 가 있다
 if(!over)return;if(ko())$('treeAgain').textContent=T('re_again');make.textContent=can?T(small.matches?'rm_go':'rm_go2'):'+ '+T('makeWithMyVideo')
}
for(const m of [small,tight])m.addEventListener('change',()=>{if(TreePage.tree)frame(TreePage.tree)});

// ---------- 고르지 않은 느낌은 비워 둔다 ----------
// 함께 쓰는 저장(/v5/store.js)은 모르는 느낌을 모두 설렘으로 바꾼다. 5.1 에서는 저장한 뒤 원래 것으로 되돌린다.
const put=Store.setResult,edit=Store.edit;
function mend(moments){
 const was=new Map((moments||[]).map(m=>[m.momentKey,typeof m.shape==='string'?m.shape:'']));let v=null;try{v=JSON.parse(readLocal('result')||'null')}catch{}
 if(!v?.moments)return;for(const m of v.moments)if(was.has(m.momentKey))m.shape=was.get(m.momentKey);storeLocal('result',JSON.stringify(v))
}
Store.setResult=v=>{put(v);if(v)mend(v.moments)};
Store.edit=(tree,change)=>{let kept=null;edit(tree,v=>{change(v);kept=v.moments});if(tree.made)mend(kept)};

globalThis.Result51={frame,get on(){return !!me},get walking(){return !!me?.walk},friend:()=>['wave','heart','sleep','laugh','glasses','phones','rewind'][keeper(TreePage.tree?.play?.id).idx]};
if(TreePage.tree){frame(TreePage.tree);TreePage.repaint()}
