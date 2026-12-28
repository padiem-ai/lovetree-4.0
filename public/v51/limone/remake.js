// #3180 놀이를 직접 만들기: 하던 편의 장면이 그대로 놓이고, 하나를 누르면 바꾸기 · 부분 자르기(가위 cut51.js) · 빼기 · 한마디가 나온다. 차례는 끌어서 바꾼다(글쇠로는 [앞으로] · [뒤로]).
//   화면은 확정 디자인 v7.12 의 limone/remake.js 그대로다(#3213).
//   만든 것은 내 공간의 새 놀이 트리가 되고 원래 편은 그대로다. 보내면 지금 있는 공유 카드 주소로 가고, 받은 사람은 [이 놀이로 도전하기]로 한다.
//   손님도 만들고 해 볼 수 있다. 보내려면 들어와야 하고, 들어온 뒤 만들던 것이 이어진다.
import {hooks} from './arcade.js';
import {esc} from '/v5/limone/views/kit.js';
import {lemon} from './pals51.js';
import {bring as pick,dressed} from './make51.js';
import {Walk} from '/v51/tips.js';
import {PW} from './play-words.js';
const CUP=[4,8,16],MAX={laugh:8,cup:16,past:8,stop:1,first:1,yeo:6,v:10,binge:10},MIN={laugh:3,cup:4,past:2,stop:1,first:1,yeo:2,v:1,binge:2},DRAFT='lt72.remake',LONG=60;
const clock=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0'),tenth=t=>Math.round(t*10)/10;
let st=null,tool=null;addEventListener('lt:left',()=>{st=null});
// 편의 장면 → 고칠 수 있는 순간. 퀴즈는 문제 하나에 정답과 다른 보기 하나
const copy=(m,g)=>({id:m.id,start:tenth(m.start),hit:tenth(m.hit??m.start),end:tenth(m.end),note:String(m.note||'').slice(0,44),shape:m.shape||'하트',videoTitle:m.videoTitle||'',still:m.still||0,...(m.fresh?{fresh:true}:{}),
 ...(g==='past'&&m.year?{year:m.year}:{}),...(g==='v'?{quiz:m.quiz||(m.q?{q:m.q[0]||'',right:m.opts?.[0]?.[m.answer]||'',wrong:m.opts?.[0]?.[m.answer?0:1]||''}:{q:'',right:'',wrong:''})}:{})});
export function open(from,t){
 tool=t;
 // 같은 편을 다시 열면 만들던 것이 이어진다(탭을 다시 열어도).
 if(!st||st.base!==from.base||!st.touched){
  let d=null;try{d=JSON.parse(sessionStorage.getItem(DRAFT)||'null')}catch{}
  if(d&&d.g===from.g&&d.base===from.base&&Array.isArray(d.rows)&&d.rows.length){st={...d,at:-1,touched:true,said:'',past:[]};draw();return}
  try{sessionStorage.removeItem(DRAFT)}catch{}
  st={g:from.g,base:from.base,name:from.name,first:from.name,rows:from.rows.slice(0,MAX[from.g]||16).map(m=>copy(m,from.g)),at:-1,touched:false,said:'',past:[]};
 }
 if(st.g==='cup'&&!CUP.includes(st.rows.length)&&!st.touched)st.rows=st.rows.slice(0,CUP.filter(n=>n<=st.rows.length).at(-1)||4);
 draw();show()
}
// 처음 열 때 한 번: 놀이의 친구가 장면 · 해 보기 · 보내기를 차례로 짚는다(디자인 remake.js). [사용법 다시 보기]를 누르면 다시 나온다
function show(){setTimeout(()=>{const {$}=hooks.kit,at=q=>()=>$(q);if(!st||!$('.rmTile'))return;const said=T('rm_walk').split('|');Walk.run('remake',['.rmTile button','#rmTry','#rmSend'].map((q,i)=>[at(q),said[i]]),{who:tool.pal[1],into:$('#modal')})},700)}
// 가입하고 돌아왔을 때: 이 탭에 둔 것을 다시 연다
export function resume(t){
 tool=t;let d=null;try{d=JSON.parse(sessionStorage.getItem(DRAFT)||'null');sessionStorage.removeItem(DRAFT)}catch{}
 if(!d?.g||!Array.isArray(d.rows)||!t.pals[d.g])return;tool={...t,pal:t.pals[d.g]};st={...d,at:-1,touched:true,said:'',past:[]};draw()
}
const n=()=>st.rows.length,most=()=>MAX[st.g]||16;
const keep=()=>{if(!st?.touched)return;try{sessionStorage.setItem(DRAFT,JSON.stringify({g:st.g,base:st.base,name:st.name,first:st.first,rows:st.rows,...(st.key?{key:st.key}:{})}))}catch{}};
// 모자라거나 남는 것 한 가지. 없으면 ''
function lack(){
 const c=n();
 if(st.g==='cup'&&!CUP.includes(c))return T('rm_cupSize',c);
 if(c<MIN[st.g])return T('rm_min',{a:MIN[st.g],n:MIN[st.g]-c});
 const i=st.g==='v'?st.rows.findIndex(m=>!m.quiz.q||!m.quiz.right||!m.quiz.wrong||m.quiz.right===m.quiz.wrong):st.g==='past'?st.rows.findIndex(m=>!m.year):-1;
 return i<0?'':T(st.g==='v'?'rm_needQuiz':'rm_needYear',i+1)
}
const tell=()=>[st.said,lack()].filter(Boolean).join(' ')||(st.at>=0?T('rm_picked',st.at+1):st.touched?T('rm_good'):T('rm_start'));
// 고치기 전 모습을 남긴다. [되돌리기] 는 하나씩 거슬러 간다.
function change(run,said=''){st.past.push(JSON.stringify([st.rows,st.name]));if(st.past.length>40)st.past.shift();run();st.touched=true;st.said=said;keep()}
let cutOut=null,cutTimer=0;
function draw(focus=''){
 const top=hooks.kit.$('.rmMid')?.scrollTop||0;clearTimeout(cutTimer);const k=hooks.kit,{$,$$}=k,m=st.rows[st.at],bad=lack(),one=most()===1,btn=(act,key,cls='')=>'<button type="button" data-act="'+act+'" class="'+cls+'">'+esc(T(key))+'</button>',input=(label,attr,value,max)=>'<label><span>'+esc(T(label))+'</span><input type="text" '+attr+' maxlength="'+max+'" value="'+esc(value)+'" autocomplete="off"></label>';
 const bar=!m?'':'<div class="rmBar" role="group" aria-label="'+esc(T('rm_scene',st.at+1))+'">'+'<div class="rmActs">'+btn('swap','rm_swap')+btn('cut','rm_cut')+(!one&&n()>1?btn('out','rm_out'):'')+btn('done','close','soft')+'</div>'+(one||n()<2?'':'<div class="rmActs rmMove">'+btn('left','rm_left')+btn('right','rm_right')+'</div>')
  +(st.g==='v'?'<div class="rmQuiz">'+input('rm_q','data-q="q"',m.quiz.q,60)+input('rm_right2','data-q="right"',m.quiz.right,24)+input('rm_wrong','data-q="wrong"',m.quiz.wrong,24)+'</div>':'<div class="rmQuiz">'+input(st.g==='cup'?'rm_itemName':'rm_word','data-note',m.note,44)+(st.g==='past'?'<label class="yr"><span>'+esc(T('year'))+'</span><input type="number" inputmode="numeric" min="1950" max="2100" data-year value="'+(m.year||'')+'"></label>':'')+'</div>')+'</div>';
 k.pop('<div class="rmBox"><h2 id="dialogTitle" class="rmHide">'+esc(T('rm_title'))+'</h2><div class="rmTop"><span class="friend">'+lemon(tool.pal[0])+'</span><p class="rmSay" role="status">'+esc(tell())+'</p></div><ol class="rmSteps">'+['rm_step1','tryIt','rm_send'].map((t,i)=>'<li'+(i?'':' aria-current="step"')+'>'+(i+1)+' '+esc(T(t))+'</li>').join('')+'</ol><div class="rmMid"><label class="rmName"><span>'+esc(T('rm_name'))+'</span><input type="text" id="rmName" maxlength="40" value="'+esc(st.name)+'" autocomplete="off"></label>'
  +'<div class="rmGrid">'+st.rows.map((x,i)=>'<div class="rmTile'+(i===st.at?' on':'')+(x.fresh?' fresh':'')+'"><button type="button" data-i="'+i+'" aria-pressed="'+(i===st.at)+'" aria-label="'+esc(LT.list(T('rm_scene',i+1),x.note||x.videoTitle))+'">'+tool.pic(x)+'<i>'+(i+1)+'</i>'+(x.fresh?'<u>'+esc(T('rm_fresh'))+'</u>':'')+'</button><b>'+esc(x.note||x.videoTitle||T('rm_noWord'))+'</b><small>'+clock(x.start)+' ~ '+clock(x.end)+'</small></div>').join('')+(n()<most()?'<div class="rmTile rmAdd"><button type="button" id="rmAdd" aria-label="'+esc(T('rm_add'))+'"><em>+</em></button><b>'+esc(T('rm_add'))+'</b></div>':'')+'</div>'+bar+'</div>'
  +(cutOut===null?'':'<p class="rmUndo" role="status"><span>'+esc(T('rm_outSay',cutOut+1))+'</span><button type="button" id="rmBack">'+esc(T('undo'))+'</button></p>')
  +'<p class="rmNote">'+esc(T('rm_public'))+'</p><div class="answers rmGo"><button type="button" id="rmTry"'+(bad?' disabled':'')+'>'+esc(T('tryIt'))+'</button><button type="button" class="main" id="rmSend"'+(bad?' disabled':'')+'>'+esc(Lang.now==='ko'?PW('share'):T('rm_send'))+'</button></div></div>','round finding remake plain712');
 dressed();$('.rmMid').scrollTop=top;
 // 뺀 것은 알림에서 되돌린다. 다른 것을 고치거나 잠시 지나면 사라진다(초점이 와 있으면 그대로 둔다).
 if(cutOut!==null){const fade=()=>{const p=$('.rmUndo');if(!p)return;if(p.contains($('#panel').getRootNode().activeElement)){cutTimer=setTimeout(fade,6000);return}cutOut=null;p.remove()};cutTimer=setTimeout(fade,6000)}
 const soft=()=>{const x=lack();$('#rmTry').disabled=$('#rmSend').disabled=!!x;cutOut=null;$('.rmUndo')?.remove();st.said='';$('.rmSay').textContent=tell()};
 // 글자를 적는 동안은 한 번의 고치기로 남긴다
 const typed=(el,put)=>{let began=false;el.oninput=()=>{if(!began){began=true;change(()=>put(el.value))}else put(el.value);soft()};el.onchange=()=>{began=false}};
 typed($('#rmName'),v=>{st.name=v.replace(/\s+/g,' ').trim()||st.first});
 $$('[data-i]').forEach(b=>b.onclick=()=>{const i=+b.dataset.i;st.at=st.at===i?-1:i;st.said='';cutOut=null;draw('[data-i="'+i+'"]')});
 const add=$('#rmAdd');if(add)add.onclick=()=>bring(-1);
 $$('[data-q]').forEach(x=>typed(x,v=>{st.rows[st.at].quiz={...st.rows[st.at].quiz,[x.dataset.q]:v.trim()}}));
 const note=$('[data-note]');if(note)typed(note,v=>{st.rows[st.at].note=v.trim();$$('.rmTile b')[st.at].textContent=v.trim()||T('rm_noWord')});
 const year=$('[data-year]');if(year)typed(year,v=>{const y=Math.trunc(+v);st.rows[st.at].year=y>=1950&&y<=2100?y:0});
 $$('[data-act]').forEach(b=>b.onclick=()=>act(b.dataset.act));
 const undo=$('#rmBack');if(undo)undo.onclick=()=>{const was=st.past.pop(),i=cutOut;if(!was)return;[st.rows,st.name]=JSON.parse(was);cutOut=null;st.at=-1;st.said=T('rm_undone');keep();draw('[data-i="'+i+'"]')};
 // 끌어서 차례 바꾸기. 마우스는 바로, 휴대폰은 길게 눌러 든다
 if(n()>1)sortable($('.rmGrid'),{kids:'.rmTile:not(.rmAdd)',skip:'input,select',done(a,b){if(a!==b){cutOut=null;change(()=>{const [x]=st.rows.splice(a,1);st.rows.splice(b,0,x);st.at=-1},T('rm_order'))}draw('[data-i="'+b+'"]')}});
 $('#rmTry').onclick=()=>tool.start(tree());$('#rmSend').onclick=()=>void send();
 if(st.at>=0)$('.rmBar')?.scrollIntoView({block:'nearest'});const to=focus&&$(focus);(to&&!to.disabled?to:$('#rmTry')).focus({preventScroll:true});keep()
}
function act(a){
 const i=st.at;st.said='';cutOut=null;
 if(a==='done'){st.at=-1;return draw('[data-i="'+i+'"]')}
 if(a==='swap')return bring(i);
 if(a==='cut')return scissors(i);
 if(a==='out'){change(()=>{st.rows.splice(i,1);st.at=-1},T('rm_outDone',i+1));cutOut=i;return draw('#rmBack')}
 const j=a==='left'?i-1:i+1;if(j<0||j>=n())return;
 change(()=>{const [x]=st.rows.splice(i,1);st.rows.splice(j,0,x);st.at=j},T('rm_moved',j+1));draw('[data-act='+a+']')
}
// 담기 창에서 순간 하나를 받아 온다(바꾸기 · 더 넣기)
function bring(i){
 pick(x=>{
  if(x.kind&&x.kind!=='youtube'||!/^[\w-]{11}$/.test(String(x.id||''))){st.said=T('rm_onlyYoutube');return draw()}
  const long=x.whole||!(x.end>x.start),s=long?Math.max(0,(x.hit||0)-4):x.start,m=copy({...x,start:s,hit:Math.max(s,x.hit||s),end:long?s+12:Math.min(x.end,s+LONG),fresh:true},st.g);cutOut=null;
  change(()=>{if(i<0){st.rows.push(m);st.at=n()-1}else{if(st.g==='v')m.quiz=st.rows[i].quiz;if(st.g==='past')m.year=x.year||0;st.rows[i]=m;st.at=i}},i<0?T('rm_added'):T('rm_swapped',i+1));draw()
 },()=>draw())
}
// 부분 자르기: 가위에서 고른 것을 만드는 중인 장면에만 넣는다. 내 트리의 원래 순간은 그대로다.
function scissors(i){
 Cut51.open({name:st.name,moments:st.rows,at:i,
  save(list){
   const cuts=[...list.keys()].filter(j=>list[j]&&'start' in list[j].patch),j=cuts[0],p=list[j]?.patch;cutOut=null;
   change(()=>{st.rows=st.rows.map((m,k)=>list[k]?{...m,...list[k].patch,note:list[k].patch.note.slice(0,44),...(list[k].video?{still:0}:{}),...('start' in list[k].patch?{fresh:true}:{})}:m)},cuts.length===1?T('rm_cutDone',{n:j+1,a:clock(p.start),b:clock(p.end)}):cuts.length?T('rm_cutMany',cuts.length):'');
   return st.rows.slice()
  },
  shut(){if(st&&hooks.kit.$('.rmBox'))draw('[data-act=cut]')}})
}
// 만든 놀이의 트리. 문제와 보기, 해는 순간의 차례대로 data.quiz 에 둔다.
function tree(){
 const quiz=st.g==='v'?st.rows.map(m=>m.quiz):st.g==='past'?st.rows.map(m=>({y:m.year})):null;
 return {name:st.name,kind:'play',skin:'play',moments:st.rows.map(({quiz,still,year,fresh,...m})=>({...m,momentKey:newKey(),memo:'',whole:false,out:false,vertical:false,...(year?{year}:{})})),
  play:{id:st.g,name:st.name,from:st.base,version:1,mode:'solo',turns:[],score:0,result:T('rm_made'),big:null,custom:true,made:true,byHand:true,...(quiz?{data:{quiz}}:{})}}
}
async function send(){
 const {$}=hooks.kit;
 if(!Store.nick){try{sessionStorage.setItem(DRAFT,JSON.stringify({g:st.g,base:st.base,name:st.name,first:st.first,rows:st.rows}))}catch{}
  if(!await LT.ask(T('rm_joinSay'),{title:T('rm_joinTitle'),okLabel:T('logIn'),cancelLabel:T('cancel')}))return;hooks.kit.shut();LT.join({next:'/door?made=1',run:async()=>({path:'/door?made=1'})});return}
 const b=$('#rmSend');b.disabled=true;$('.rmSay').textContent=T('rm_saving');
 try{
  const t=tree();st.key??=(await account.save(t)).key;keep();      // 기록 저장만 실패했으면 트리를 또 만들지 않는다
  const key=st.key,p=t.play;await account.savePlayFull({clientKey:'made-'+key.slice(0,50),treeId:key,game:p.id,version:1,mode:'solo',result:p.result,custom:true,made:true,sourceKind:'made',visibility:'link',...(p.data?{data:p.data}:{})});
  await Store.load();st=null;try{sessionStorage.removeItem(DRAFT)}catch{}hooks.kit.shut();LT.swap('/tree?t='+key);
  for(let i=0;i<60&&TreePage.tree?.key!==key;i++)await new Promise(r=>setTimeout(r,100));if(TreePage.tree?.key===key)void Share.open(TreePage.tree)
 }catch(e){if(st&&$('#rmSend')){$('#rmSend').disabled=false;$('.rmSay').textContent=T('rm_saveFail')}if(!hooks.kit.sanctionErr(e)&&!st)LT.toast(T('pleaseTryAgain'))}
}
