// #3180 놀이의 편: 놀이 여덟에서 누구와 놀지(그룹 · 멤버 · 섞어서) 먼저 고른다. 편마다 주소가 하나 있다(/v51/door?p=laugh-bts).
//   이름표는 packs-index.mjs, 장면은 packs-data.mjs 와 11판에서 더한 packs-more.mjs · packs-fan.mjs(편을 열 때만 받는다). 판을 하는 것은 놀이판(arcade.js)이고 여기는 hooks 에 끼운다.
//   해 본 수와 다른 사람 결과는 서버가 센 것만 쓴다. 다섯 사람이 안 되면 서버가 주지 않고, 화면도 적지 않는다.
//   문구가 한국어 사전에만 있어 한국어 화면에서만 나온다. 다른 말에서는 전처럼 그 놀이가 바로 열린다.
import {PACKS,WHO,MORE} from './packs-index.mjs';
import {PW,DARE,packGames as GAMES,hasPack as has,packPicture as src} from './play-words.js';
import {hooks} from './arcade.js';
import {esc} from '/v5/limone/views/kit.js';
import {rests} from './resting.js';
import {lemon,keeper} from './pals51.js';
import {sheet} from '/v5/limone/shapes.js';
const css=await sheet('/v51/limone/packs51.css'),by=new Map(PACKS.map(p=>[p.p,p]));
document.getElementById('arcade').shadowRoot.adoptedStyleSheets.push(css);
// 놀이마다의 레몬 친구: 그림 이름과 이름(사전 열쇠)
const PAL={laugh:[3,'laugh','pangi'],cup:[1,'heart','rosie'],v:[4,'glasses','lime'],yeo:[2,'sleep','luna'],stop:[0,'wave','remi'],first:[1,'heart','rosie'],past:[6,'rewind','tori'],binge:[2,'sleep','luna']};
const ko=()=>Lang.now==='ko',who=p=>WHO[p.by],gameName=g=>Arcade.name(g);
const titleOf=p=>p.t||who(p)?.n||'',full=p=>(titleOf(p)+' · '+gameName(p.g)).slice(0,40),kindOf=p=>p.k||(who(p)?.of?'one':who(p)?.s||'mix');
const extra=new Set(MORE),rule=p=>/^scene-/.test(p.p)?T('pk_rule.scene'):extra.has(p)&&(p.g==='cup'||p.g==='binge')?PW(p.g):T(`pk_rule.${p.g}`),round8=n=>2**Math.floor(Math.log2(n));
const size=p=>extra.has(p)&&p.g==='cup'?T('pk_scenes',Math.min(16,p.n)):extra.has(p)&&p.g==='binge'?PW('videos',{n:p.n}):p.g==='laugh'?T('pk_scenes',p.n):p.g==='cup'?T('pk_stages',p.n):p.g==='v'?T('pk_questions',Math.min(p.pool||99,p.n)):p.g==='past'?p.y[0]+' → '+p.y[1]:p.g==='binge'?T('pk_songs',p.n):p.g==='yeo'?T('pk_scenesFew',T('fewN').split('|')[p.n]||p.n):T('pk_oneVideo');
const mixed=a=>{const l=a.slice();for(let i=l.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[l[i],l[j]]=[l[j],l[i]]}return l};
const pic=(m,big=false)=>'<span class="frame'+(big?'':' flat')+'"><img src="'+src(m,big)+'" loading="lazy" draggable="false" alt=""></span>';
hooks.still=m=>pic(m,true);

// ---------- 장면 자료: 처음 여는 편에서 한 번만 받는다 ----------
let rows=null,loading=null;
const data=()=>rows?Promise.resolve(rows):loading??=Promise.all([import('./packs-data.mjs'),import('./packs-more.mjs'),import('./packs-fan.mjs')]).then(l=>rows=Object.assign({},...l.map(m=>m.ROWS)),e=>{loading=null;throw e});
const rowsOf=id=>(rows?.[id]||[]).map((m,k)=>({...m,k}));

// ---------- 해 본 수: 서버가 센 그대로. 1분에 한 번만 묻는다 ----------
let people=new Map(),asked=0,going=null;
function count(fresh=false){
 if(going&&!fresh&&Date.now()-asked<60000)return going;asked=Date.now();
 return going=account.playCounts({packs:true}).then(l=>{people=new Map((Array.isArray(l)?l:[]).filter(x=>by.has(x?.pack)).map(x=>[x.pack,Number(x.people)||0]));return people},e=>{asked=0;throw e})
}
const did=p=>people.get(p.p)||0;

// ---------- 한 판 열기 ----------
function choose(p,many){
 const all=rowsOf(p.p);
 if(p.g==='cup')return mixed(all).slice(0,Math.min(many||16,round8(all.length))).sort((a,b)=>(b.y||0)-(a.y||0));      // 고르는 것은 그때그때 다르고, 겨루는 차례는 최근 것부터
 return p.pool&&all.length>p.pool?mixed(all).slice(0,p.pool):all
}
async function start(id,{many=0,incoming=null}={}){
 const p=by.get(id);if(!p)return;
 try{await data()}catch{LT.toast(T('listLoadFailed'),[T('loadFailedRetry'),()=>void start(id,{many,incoming})]);return}
 // 친구가 보낸 판이면 그 장면 그대로
 const same=incoming?incoming.moments.map(m=>rowsOf(id).find(x=>x.id===m.id&&Math.abs(x.start-m.start)<1)).filter(Boolean):[];
 if(p.g==='cup'&&incoming){
  const n=incoming.moments.length;
  if(![4,8,16].includes(n)||new Set(same.map(m=>m.k)).size!==n)return lobby(p.g);
  same.sort((a,b)=>a.k-b.k)
 }
 const list=p.g==='stop'||!same.length?choose(p,many):same;
 hooks.kit.play(p.g,{rows:list,pack:{p:p.p,by:titleOf(p),name:full(p)},incoming})
}
// 막힌 편에서 넘어갈 다음 편. 잇달아 막히면 고르는 창으로 돌아간다.
let stuck=0;
const kin=p=>{const l=PACKS.filter(x=>x.g===p.g&&kindOf(x)===kindOf(p)&&/^scene-/.test(x.p)===/^scene-/.test(p.p)),i=l.indexOf(p);return [...l.slice(i+1),...l.slice(0,i)]};
hooks.next=r=>{const p=by.get(r.pack.p),to=kin(p)[0];if(!to||++stuck>3){stuck=0;LT.toast(T('pk_allMissed'));lobby(p.g);return}void start(to.p)};

// 편의 첫 화면(디자인 v7.12): 제목 · 규칙 한 줄 · 장면 몇 개 · [시작]. 주소로 들어왔거나 8강과 16강을 고를 때 나온다. 이 단추를 눌러야 소리가 난다.
const sixteen=p=>p.g==='cup'&&p.n>=16;
function hello(id,from=null){
 const p=by.get(id);if(!p)return;const k=hooks.kit,b=keeper(p.g),pile=l=>l.map((m,i)=>'<span style="--i:'+i+'">'+k.photo(m)+'</span>').join('');stuck=0;last='hello '+id;
 k.pop('<div class="pkHello" style="--pk:'+b.hex+';--pki:'+b.ink+'"><span class="friend">'+lemon(b.idx)+'</span><h2 id="dialogTitle"><small>'+esc(titleOf(p))+'</small>'+esc(gameName(p.g))+'</h2><p>'+esc(rule(p))+'</p><div class="pkPile">'+pile(rows?rowsOf(id).slice(0,5):[p.pic,p.pic2].filter(Boolean))+'</div><div class="answers">'+(sixteen(p)?'<button data-n="8">'+esc(T('roundOf',{n:8}))+'</button><button class="main" data-n="16">'+esc(T('roundOf',{n:16}))+'</button>':'<button class="main" data-n="0">'+esc(T('pk_start'))+'</button>')+'</div><button type="button" class="pkOther">'+esc(T('pk_other'))+'</button></div>','round finding pkIntro plain712');
 k.$$('[data-n]').forEach(b=>b.onclick=()=>void start(id,{many:+b.dataset.n}));k.$('.pkOther').onclick=()=>from?from():lobby(p.g);k.$('.pkOther').hidden=!from&&rests(p.g);k.$('.answers .main').focus({preventScroll:true});
 if(!rows)data().then(()=>{if(last==='hello '+id&&k.$('.pkIntro .pkPile'))k.$('.pkPile').innerHTML=pile(rowsOf(id).slice(0,5))}).catch(()=>{})
}
// ---------- 편 고르기: 놀이로(g) 또는 한 그룹으로(w) ----------
export const flat=x=>String(x||'').toLowerCase().replace(/\s/g,'');
const KIND=[['','all'],['m','pk_men'],['f','pk_women'],['solo'],['old'],['show'],['pov'],['pet'],['one','pk_member'],['mix','pk_mix']];
// [전체]: 처음의 편 둘에 11판에서 더한 편 하나씩 섞어 놓는다
const blend=l=>{const a=l.filter(p=>!extra.has(p)),b=l.filter(p=>extra.has(p)),o=[];while(a.length||b.length)o.push(...a.splice(0,2),...b.splice(0,1));return o};
const mine=w=>PACKS.filter(p=>!rests(p.g)&&(p.by===w||WHO[p.by]?.of===w)),line=p=>LT.list(size(p),did(p)?T('pk_did',{n:did(p)}):'');
let last='';
function lobby(g='',w='',kind='',keep=null){
 const k=hooks.kit,all=g?blend(PACKS.filter(p=>p.g===g)):mine(w),kinds=KIND.filter(([x])=>!x||all.some(p=>kindOf(p)===x)),on=all.filter(p=>!kind||kindOf(p)===kind),mark=last=[g,w,kind].join();stuck=0;void data().catch(()=>{});
 const card=p=>'<button type="button" class="pk" data-p="'+p.p+'"><span class="pkPic">'+k.photo(g?p.pic:p.pic2||p.pic)+(g?'':'<i>'+lemon(PAL[p.g][0])+'</i>')+'</span><b>'+esc(g?titleOf(p):p.t&&who(p)?p.t.replace(who(p).n+' ',''):(who(p)?.of?titleOf(p)+' ':'')+gameName(p.g))+'</b><small>'+esc(line(p))+'</small></button>';
 const own=g&&!kind?'<button type="button" class="pk pkMine"><span class="pkPic"><i>+</i></span><b>'+esc(T('makeWithMyVideo'))+'</b><small>'+esc(T('pk_makeSay'))+'</small></button>':'';
 k.pop('<div class="findBox pkBox"><div class="fbTop"><span class="friend">'+lemon(g?PAL[g][0]:0)+'</span><h2 id="dialogTitle">'+esc(g?gameName(g):WHO[w].n)+'</h2></div><p>'+esc(g?T(`pk_rule.${g}`):T('pk_pickGame'))+'</p>'+(g&&kinds.length>2?'<div class="fbKinds" role="group" aria-label="'+esc(T('pk_with'))+'">'+kinds.map(([x,t])=>'<button type="button" data-kind="'+x+'" aria-pressed="'+(x===kind)+'">'+esc(t?T(t):PW(x))+'</button>').join('')+'</div>':'')+(on.length>24?'<input type="search" class="pkSeek" placeholder="'+esc(PW('seek'))+'" aria-label="'+esc(PW('seek'))+'">':'')+'<div class="pkGrid">'+on.map(card).join('')+own+'</div></div>','round finding packs plain712');
 // 편을 누르면 바로 시작한다(누른 것이라 소리가 난다). 8강과 16강을 고르는 월드컵만 첫 화면이 나온다.
 k.$$('[data-p]').forEach(b=>b.onclick=()=>{const p=by.get(b.dataset.p);if(sixteen(p))hello(p.p,()=>lobby(g,w,kind));else void start(p.p)});k.$$('[data-kind]').forEach(b=>b.onclick=()=>lobby(g,w,b.dataset.kind,b.dataset.kind));
 const make=k.$('.pkMine');if(make)make.onclick=()=>Arcade.make(g);
 const seek=k.$('.pkSeek');if(seek)seek.oninput=()=>{const v=flat(seek.value);k.$$('[data-p]').forEach(b=>{const p=by.get(b.dataset.p);b.hidden=!!v&&!flat(titleOf(p)).includes(v)&&!flat(who(p)?.n).includes(v)})};
 if(keep!==null){const b=k.$('[data-kind="'+keep+'"]');b?.scrollIntoView({block:'nearest',inline:'nearest'});b?.focus({preventScroll:true})}
 // 수를 늦게 받았으면 글자만 채운다(고르던 자리와 초점은 그대로).
 const had=people;count().then(now=>{if(now!==had&&last===mark)k.$$('[data-p]').forEach(b=>{b.querySelector('small').textContent=line(by.get(b.dataset.p))})}).catch(()=>{})
}
// 어디서 멈출래: 결과에 적힌 '몇 초 차이'. 없으면 NaN
const apart=s=>+(/([\d.]+)초 차이/.exec(String(s||''))||[])[1];
// ---------- 친구가 보낸 놀이의 첫 화면: 친구의 결과를 알려 주고 [시작]. 눌러야 소리가 난다 ----------
let begun='';
function got(id,tree){
 const key=tree.key||tree.name;if(begun===key)return true;
 const k=hooks.kit,r=tree.play.byHand?'':String(tree.play.result||''),no=r.match(/\d+/g)||[],b=keeper(id);
 const say=!r?T('pk_got.own'):id==='laugh'?no.length?T('pk_got.laugh',no[0]):T('pk_got.held'):id==='v'&&no.length>1?T('pk_got.v',{a:no[0],b:no[1]}):id==='cup'?T('pk_got.cup'):id==='stop'&&apart(r)>=0?PW('gotStop',{n:apart(r)}):T(`pk_rule.${id}`);
 k.pop('<div class="pkHello" style="--pk:'+b.hex+';--pki:'+b.ink+'"><span class="friend">'+lemon(b.idx)+'</span><h2 id="dialogTitle"><small>'+esc(T('pk_got.sent'))+'</small>'+esc(tree.name)+'</h2><p>'+esc(say)+'</p><div class="pkPile">'+tree.moments.slice(0,5).map((m,i)=>'<span style="--i:'+i+'">'+k.photo(m)+'</span>').join('')+'</div><div class="answers"><button class="main" id="gotGo">'+esc(T('pk_start'))+'</button></div></div>','round finding pkIntro plain712');
 k.$('#gotGo').onclick=()=>{begun=key;Arcade.open(id,{incoming:tree})};k.$('#gotGo').focus({preventScroll:true});return false
}
// 끝난 뒤: 누가 이겼는지
function versus(p,play,tree){
 const f=String(tree.versus||play.versus||''),r=String(play.result||'');
 if(p.g==='cup'){
  const n=[0,1,2,3,4].find(n=>r===PW('cupSame',{n}));
  if(n!=null)return PW(n?'cupCommon':'cupNone',{n})
 }
 if(!f)return '';
 const no=s=>+(s.match(/\d+/)||[99])[0],a=no(f),b=no(r),who=s=>s.split(' · ').slice(1).join(' · ');
 if(p.g==='laugh'||p.g==='v')return T(`pk_vs.${p.g}${a===b?'Same':b>a?'Win':'Lose'}`);
 if(p.g==='stop'){const x=apart(f),y=apart(r);return x>=0&&y>=0?PW(x===y?'stopSame':y<x?'stopWin':'stopLose'):''}
 if(p.g==='cup'&&who(f))return who(f)===who(r)?T('pk_vs.cupSame'):T('pk_vs.cup',{x:who(f)});
 return ''
}
// 어디서 멈출래: 내가 멈춘 자리와 사람들이 제일 많이 돌려 본 자리의 차이
hooks.far=n=>PW(n<=1?'far1':n<=3?'far3':'far',{n:n.toFixed(1)});
// 러비톡: 누구 이야기로 시작할지 고르는 첫 화면(talk51.js)과 방의 안내 한 줄. 장면은 편의 것을 쓴다
const talk=async()=>{const [m]=await Promise.all([import('./talk51.js'),data()]);return m};
hooks.talkScenes=async w=>ko()&&WHO[w]&&!WHO[w].of?(await talk()).scenes(w):[];
hooks.talkTip=(v,active)=>ko()?PW(active?v.rev?'tipReply':'tipFirst':v.paired?'tipWait':'tipInvite'):'';
hooks.open=(id,{incoming,own})=>{
 if(!ko())return false;
 if(id==='talk'&&!incoming&&!own){
  talk().then(Plays51.guard(m=>m.lobby(hooks.kit)),
   Plays51.guard(()=>LT.toast(T('listLoadFailed'),[T('loadFailedRetry'),()=>Arcade.open('talk')])));
  return true
 }
 const k=incoming?.play?.pack;
 if(incoming&&!incoming.mine&&has(id)&&(k&&by.has(k)||incoming.play.byHand)&&!got(id,incoming))return true;
 if((incoming||own)?.play?.byHand&&has(id)){playMade(incoming||own,incoming);return true}
 if(k&&by.has(k)){void start(k,{incoming});return true}
 if(incoming||own||!has(id))return false;lobby(id);return true
};
hooks.again=tree=>{if(ko()&&tree.play.byHand&&has(tree.play.id)){playMade(tree);return true}const p=by.get(tree.play.pack);if(!p||!ko())return false;void start(p.p,{many:p.g==='cup'?tree.moments.length:0});return true};
// ---------- 직접 만들기(remake.js): 하던 편의 장면을 바탕으로 새 놀이를 만든다. 누를 때만 받는다 ----------
// 만든 놀이의 문제와 보기, 또는 해는 play.data.quiz 에 순간의 차례대로 있다.
function playMade(tree,incoming=null){
 const g=tree.play.id,raw=tree.play.data?.quiz??tree.play.quiz,quiz=Array.isArray(raw)?raw:[],text=(v,n)=>String(v||'').slice(0,n);
 const list=tree.moments.map((m,i)=>{const q=quiz[i]||{};return {...m,...(g==='past'&&Number(q.y)?{year:Number(q.y)}:{}),...(g==='v'&&q.q&&q.right&&q.wrong?{q:[text(q.q,60)],opts:[i%2?[text(q.wrong,24),text(q.right,24)]:[text(q.right,24),text(q.wrong,24)]],answer:i%2,tell:m.note||' '}:{})}}).filter(m=>!m.out&&(g!=='v'||m.q));
 if(!list.length){LT.toast(T('noSavedMoments'));return}
 if(g==='cup'&&list.length<4)return LT.toast(PW('cupNeed'));
 hooks.kit.play(g,{rows:list,pack:{p:'',by:T('rm_made'),name:text(tree.name,40),byHand:true,from:by.has(tree.play.from)?tree.play.from:'',quiz:quiz.length?quiz:null},incoming})
}
async function remake(from){
 const p=by.get(from.base);if(!p)return;
 try{const [{open}]=await Promise.all([import('./remake.js'),data()]);
  open({g:p.g,base:p.p,name:from.name||T('rm_nameOf',{x:full(p)}).slice(0,40),rows:from.rows||(p.g==='cup'||p.pool?choose(p,8):rowsOf(p.p))},{start:playMade,pal:PAL[p.g],pic})
 }catch{LT.toast(T('listLoadFailed'),[T('loadFailedRetry'),()=>void remake(from)])}
}
hooks.canRemake=r=>ko()&&by.has(r.pack.p||r.pack.from);
hooks.remakeFrom=r=>{const base=r.pack.p||r.pack.from;void remake({base,rows:r.pack.p&&!['cup'].includes(r.g.id)&&!by.get(base).pool?null:r.rows,name:r.pack.byHand?r.pack.name:''})};

// 다른 기기에서 한 판: 장면 번호(data.rows)로 그때의 순간을 되살린다. 장면 자료가 아직 없으면 이름만 맞춘다.
hooks.restore=play=>{
 const p=by.get(play.game);if(!p)return null;const kept=rowsOf(p.p),ks=(Array.isArray(play.data?.rows)?play.data.rows:[]).filter(i=>kept[i]),list=ks.length?ks.map(i=>kept[i]):kept.length?kept:[{...p.pic,start:0,hit:0,end:1,note:''}];
 return {kind:'play',name:full(p),skin:'play',characterId:LEMONS[PAL[p.g][0]],moments:list.map(m=>({momentKey:newKey(),id:m.id,start:m.start,hit:m.hit,end:m.end,whole:false,out:false,note:m.note||'',memo:'',shape:m.shape||'',vertical:false,videoTitle:m.videoTitle||''})),looks:{},loose:[],
  play:{id:p.g,name:full(p),pack:p.p,version:Number.isInteger(play.version)?play.version:1,mode:play.mode||'solo',turns:Array.isArray(play.turns)?play.turns:[],score:Number.isInteger(play.score)?play.score:0,result:play.result||'',big:Number.isInteger(play.big)&&play.big<list.length?play.big:null,custom:false,...(play.data?{data:play.data}:{})},
  dare:'',versus:'',clientKey:play.clientKey,playId:play.playId||'',createdAt:play.createdAt||'',draft:true,made:true,mine:true,key:'',who:''}
};

// ---------- 주소: ?p=편 · ?g=놀이 · ?who=그룹. 손님도 열린다 ----------
function route(q){
 const p=q.get('p')||'',g=q.get('g')||'',w=q.get('who')||'';if(ko()&&q.get('made')==='1'){void import('./remake.js').then(m=>m.resume({start:playMade,pals:PAL,pic}));return true}if(!p&&!g&&!w)return false;
 if(!ko()){const id=by.get(p)?.g||(GAMES.includes(g)?g:'');if(id)Arcade.open(id,{plain:true});return !!id}
 if(by.has(p))hello(p);else if(GAMES.includes(g))lobby(g);else if(WHO[w]&&!WHO[w].of&&mine(w).length)lobby('',w);else{LT.toast(T('playNotFound'));return false}
 return true
}
const link=id=>location.origin+'/v51/door?p='+encodeURIComponent(id);

// ---------- 끝 화면: 친구의 한마디 · 다른 사람들 · 다음 놀이 ----------
function chat(p,play){
 const turns=(play.turns||[]).filter(x=>typeof x.correct==='boolean'),hit=turns.filter(x=>x.correct).length;
 if(p.g==='laugh')return play.big===0?PW('early'):T(play.big==null?'pk_say.held':'pk_say.long',(play.big??0)+1);
 if(p.g==='binge'&&play.data?.stop)return PW('bed');if(p.g==='stop'){const x=apart(play.result);return x<=1?PW('near1'):x<=3?PW('near3'):T('pk_say.stop')}
 if(p.g==='v')return T(hit===turns.length?'pk_say.all':hit*2>=turns.length?'pk_say.half':'pk_say.few');
 return T(`pk_say.${p.g}`)
}
// 약 올리는 한마디와 [직접 만들기]. 볼 때마다 다음 말이 나온다(이 기기에 차례만 적는다)
function dare(p,play){
 const w=String(play.result||'').split(' · ').slice(1).join(' · '),n=Number(readLocal('pkDare'))||0,l=DARE[p.g]||DARE.rest,s=l[n%l.length];storeLocal('pkDare',String(n+1));
 return w?s.replace('{w}',()=>w):s.replace('우승이 {w}? ','')
}
async function told(p){
 if(!['laugh','cup','v'].includes(p.g))return '';
 const r=await account.playCounts({pack:p.p});if(!r||!(r.people>=5))return '';const pct=n=>Math.round(n/r.people*100);
 if(p.g==='v')return T('pk_told.v',pct(r.all||0));
 const top=r.top;if(top)await data();const m=top&&rowsOf(p.p)[top.row];
 if(p.g==='cup')return m?T('pk_told.cup',{x:m.note,a:pct(top.people)}):'';
 return LT.list(T('pk_told.laugh',pct(r.held||0)),m&&!p.pool?T('pk_told.laughAt',top.row+1):'')
}
let turn=0;
function end(tree){
 let box=document.getElementById('packEnd');const play=tree?.play,p=ko()&&play?.result?by.get(play.pack):null;
 if(!p){box?.remove();++turn;return}
 const sign=[p.p,play.result,tree.key||tree.clientKey||''].join('|');if(box?.dataset.k===sign)return;box?.remove();
 const mark=++turn,{el,button}=LT;box=el('section');box.id='packEnd';box.dataset.k=sign;box.setAttribute('aria-label',T('pk_next'));document.getElementById('treePage').append(box);
 const pal=el('p','pkPal'),face=el('img'),say=el('p','pkTold');face.src=LT.lemon(PAL[p.g][1]);face.alt='';{const won=versus(p,play,tree);pal.append(face,el('b','',T(PAL[p.g][2])),el('span','',won||chat(p,play)));if(won)pal.append(button('pkBack',T('pk_giveBack'),()=>document.getElementById('treeSend').click()))}say.hidden=true;say.setAttribute('role','status');
 const dr=el('p','pkPal pkDare'),df=el('img');df.src=LT.lemon(PAL[p.g][1]==='glasses'?'laugh':'glasses');df.alt='';dr.append(df,el('span','',dare(p,play)),button('pkBack',PW('make'),()=>make(tree)));
 // 그 무대에 붙는 말 셋: 편의 자료에 적힌 말이고 사람이 쓴 댓글이 아니다. 친구 얼굴과 함께 보인다.
 const talks=el('div','pkTalk'),no=PACKS.indexOf(p),speak=()=>{
  const seen=new Set(),all=rowsOf(p.p),said=(p.g==='cup'?tree.moments:all).map(m=>all.find(x=>x.id===m.id&&Math.abs(x.start-m.start)<1)).filter(m=>m?.talk&&!seen.has(m.id)&&seen.add(m.id)).slice(0,3);
  talks.replaceChildren(...said.map((m,i)=>{const row=el('p'),f=el('img');f.src=LT.lemon(['wave','phones','rewind','glasses','sleep'][(i+no)%5]);f.alt='';row.append(f,el('span','',m.talk),...(p.g==='yeo'?[]:[el('small','',m.note)]));return row}));talks.hidden=!said.length};
 speak();if(!rows)void data().then(()=>{if(mark===turn)speak()}).catch(()=>{});
 // 다음 놀이: 같은 사람과 그 멤버의 것 셋, 이어서 같은 놀이의 다음 편
 const w=who(p),same=PACKS.filter(x=>x.p!==p.p&&(x.by===p.by||who(x)?.of===p.by||w?.of&&(x.by===w.of||who(x)?.of===w.of&&x.g===p.g))),list=[...same.filter(x=>!rests(x.g)).slice(0,3),...PACKS.filter(x=>x.p!==p.p&&x.g===p.g&&!rests(x.g)&&!same.includes(x)&&kindOf(x)===kindOf(p)).sort((x,y)=>(PACKS.indexOf(x)<no)-(PACKS.indexOf(y)<no))].slice(0,8);
 const h=el('header'),rail=el('div','pkRail');h.append(el('h3','',T('pk_next')),...(rests(p.g)?[]:[button('',T('pk_seeAll')+' ›',()=>lobby(p.g))]));
 rail.append(...list.map(x=>{const b=button('pkNext','',()=>hello(x.p)),s=el('span','pkPic'),im=el('img');im.src=src(x.pic);im.alt='';im.loading='lazy';s.append(im);b.dataset.p=x.p;b.append(s,el('b','',titleOf(x)),el('small','',gameName(x.g)));return b}));
 box.append(pal,dr,talks,say,h,rail);void Plays51.listPage().then(m=>{if(box.isConnected)m.rail(rail)}).catch(()=>{});
 told(p).then(t=>{if(mark===turn&&t){say.textContent=t;say.hidden=false}}).catch(()=>{})      // 못 읽으면 적지 않는다
}
// ---------- 순위의 [놀이] 칸 ----------
async function ranked(){await count(true);return PACKS.filter(p=>!rests(p.g)&&did(p)).sort((a,b)=>did(b)-did(a)||PACKS.indexOf(a)-PACKS.indexOf(b)).map(p=>({play:p.p,name:full(p),sub:size(p),score:did(p),pic:p.pic}))}

// 끝 화면의 [내가 직접 만들어 보기]: 편으로 한 판과 직접 만든 놀이에서
const baseOf=t=>by.get(t?.play?.pack)||(t?.play?.byHand?by.get(t.play.from):null),can=t=>ko()&&!!baseOf(t);
function make(t){
 if(!can(t))return false;const p=baseOf(t),kept=t.play.data?.rows||[],all=rowsOf(p.p);
 void remake({base:p.p,name:t.play.byHand?t.name:'',rows:t.play.byHand?t.moments:(p.g==='cup'||p.pool)&&all.length&&kept.length?kept.map(i=>all[i]).filter(Boolean):null});return true
}
globalThis.Packs51={rule:id=>by.has(id)?rule(by.get(id)):'',has,can,make,rows:id=>rowsOf(id),route,link,lobby,hello,start,end,ranked,src,prepare:async g=>{if(by.has(g))await data().catch(()=>{})},
 // 공유 그림에 쓸 것: 그 순간의 장면(어느 그림이 가까운지)과 이름
 art:async tree=>{const p=by.get(tree?.play?.pack);if(!p||!ko()||!tree.play.result||!['laugh','cup','v'].includes(p.g))return null;await data().catch(()=>{});
  return {game:p.g,by:titleOf(p),play:tree.play,moments:tree.moments.map(m=>({...m,still:rowsOf(p.p).find(x=>x.id===m.id&&Math.abs(x.start-m.start)<1)?.still||0}))}},
 get list(){return PACKS}};
