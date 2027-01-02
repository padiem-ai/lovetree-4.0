import {catalog} from './music12-data.js';
import {MW} from './music12-words.js';
import * as F from './flow11.js';
const css=Object.assign(document.createElement('link'),{rel:'stylesheet',href:'/v51/music12.css'});document.head.append(css);
const {el,button}=LT,go=(key,id)=>LT.go('/tree?w='+encodeURIComponent(key),id?{play:true,at:'w'+id}:{play:true});
const stageState={k:'stage',e:'',q:'',o:''},songState={k:'year',e:'',o:''};
Back51.keep('가수 무대 고르기',()=>stageState,v=>Object.assign(stageState,v||{}));
Back51.keep('노래 순위 고르기',()=>songState,v=>Object.assign(songState,v||{}));
const flat=x=>String(x||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'');
const alias=q=>{if(!q)return new Set();const p=typeof People==='object'?People:null;return new Set(p?[...(p.find(q)||[]),...(p.seek(q)||[])].map(id=>flat(p.call(id))):[])};
const score=(name,q,a)=>{const n=flat(name),v=flat(q);return !v?0:n===v||a.has(n)?0:n.includes(v)?1:9};
const chosen=(nav,k)=>[...nav.children].forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.k===k)));
const chipRow=(nav,l,selected,fn)=>{nav.replaceChildren(...l.map(([k,t])=>{const b=button('',t,()=>fn(k));b.dataset.k=k;return b}));chosen(nav,selected)};
const select=(l,value,fn)=>{const s=el('select','muSort');s.ariaLabel=T('order');for(const [k,t] of l){const o=el('option','',t);o.value=k;s.append(o)}s.value=value;s.onchange=()=>fn(s.value);return s};
const layout=()=>{const s=el('section','hall12 music12'),first=el('div','muFirst'),second=el('header','muSecond'),name=el('h2'),end=el('span','muEnd'),body=el('div','muBody');second.append(name,end);s.append(first,second,body);return{s,first,second,name,end,body}};
const trouble=(body,draw)=>body.replaceChildren(el('p','',T('listLoadFailed')),button('line',T('loadFailedRetry'),()=>void draw()));
const dates=x=>x[2]?x[2]===x[3]?x[2]:x[2]+' ~ '+x[3]:'';
const pic=id=>{const im=el('img');im.loading='lazy';LT.pic(im,{id});im.alt='';return im};
const fmt=n=>n.toLocaleString('ko-KR');
const isNew=x=>{const d=x[5];return /^\d{4}-\d{2}-\d{2}$/.test(d)&&Date.now()-Date.parse(d)>=0&&Date.now()-Date.parse(d)<14*864e5&&!Recent.clips().has(x[4])};
const stageCard=(x,k,group='')=>{const key=(k==='cam'?'cam:'+group+'/':k+':')+x[0],b=button('','',()=>go(key)),h=el('b','',x[0]),fresh=isNew(x)?el('i','muNew',MW('fresh')):null; if(fresh)h.append(fresh);
 b.title=group?group+' '+x[0]:x[0];b.append(pic(x[4]),h,el('small','',MW(k==='cam'?'camCount':'stageCount',{n:fmt(x[1])})+(dates(x)?' · '+dates(x):'')));return b};
const stageEras=[['',MW('all')],['202',MW('now')],['201',MW('decade',{x:'2010'})],['200',MW('decade',{x:'2000'})],['19',MW('older')]];
function ordered(l,o,name,count,date){return [...l].sort((a,b)=>o==='name'?name(a).localeCompare(name(b),'ko'):o==='new'?String(date(b)||'').localeCompare(String(date(a)||''))||count(b)-count(a):count(b)-count(a))}
async function stages(){
 const {s,first,second,name,end,body}=layout(),kinds=el('nav','chips11'),eras=el('nav','chips11'),input=el('input','muFind'),S=stageState;
 input.type='search';input.value=S.q;kinds.ariaLabel=MW('stage')+' · '+MW('cam');eras.ariaLabel=MW('era');first.append(kinds,input);second.insertBefore(eras,end);
 let turn=0,n=S.k==='cam'?12:60;
 const sorts=select([['',MW('many')],['new',MW('new')],['name',MW('name')]],S.o,v=>{S.o=v;n=S.k==='cam'?12:60;draw()});end.append(sorts);
 const mark=()=>{chosen(kinds,S.k);chosen(eras,S.e);eras.hidden=S.k!=='stage';input.placeholder=MW(S.k==='show'?'showSearch':S.k==='cam'?'camSearch':'artistSearch');input.ariaLabel=input.placeholder};
 chipRow(kinds,['stage','cam','show'].map(k=>[k,MW(k)]),S.k,k=>{S.k=k;n=k==='cam'?12:60;mark();draw()});
 chipRow(eras,stageEras,S.e,e=>{S.e=e;n=60;mark();draw()});mark();
 input.oninput=()=>{S.q=input.value.trim();n=S.k==='cam'?12:60;draw()};
 const more=(l,k)=>l.length>n?[button('muMore',MW(k),()=>{n+=S.k==='cam'?12:60;draw()})]:[];
 const small=el('small','muCount');end.prepend(small);
 const grid=l=>{const g=el('div','muGrid');g.append(...l);return g};
 const matches=(l,q,a,which)=>q?l.map(x=>[which(x,q,a),x]).filter(x=>x[0]<9).sort((a,b)=>a[0]-b[0]).map(x=>x[1]):l;
 async function draw(){
  const me=++turn,k=S.k,q=S.q,a=alias(q),l=await catalog(k).catch(()=>null);if(me!==turn)return;
  if(!l){trouble(body,draw);return}name.textContent='';small.textContent='';
  if(k==='stage'){
   let rows=ordered(l.filter(x=>!S.e||(S.e==='19'?x[2]&&x[2]<'2000':x[2]&&x[2]<=S.e+'9'&&x[3]>=S.e+'0')),S.o,x=>x[0],x=>x[1],x=>x[5]);
   rows=matches(rows,q,a,x=>score(x[0],q,a));
   if(q&&!rows.length){const groups=await catalog('cam').catch(()=>null);if(me!==turn)return;if(groups){const hit=new Set(groups.filter(([g,ms])=>ms.some(x=>score(x[0],q,a)===0||flat(g+x[0])===flat(q))).map(x=>x[0]));rows=ordered(l.filter(x=>hit.has(x[0])),S.o,x=>x[0],x=>x[1],x=>x[5])}}
   if(!rows.length){body.replaceChildren(el('p','',MW('notFound')));return}
   small.textContent=MW('artists',{n:fmt(rows.length),m:fmt(rows.reduce((a,x)=>a+x[1],0))});
   body.replaceChildren(grid(rows.slice(0,n).map(x=>stageCard(x,k))),...more(rows,'moreArtists'));return
  }
  if(k==='show'){
   const g=new Map();for(const x of l){const key=x[0].replace(/ \d+$/,'');if(!g.has(key))g.set(key,[]);g.get(key).push(x)}
   const grouped=ordered([...g],S.o,x=>x[0],x=>x[1].reduce((a,v)=>a+v[1],0),x=>x[1].map(v=>v[5]).sort().at(-1)),rows=matches(grouped,q,a,x=>score(x[0],q,a)).flatMap(x=>x[1]);
   if(!rows.length){body.replaceChildren(el('p','',MW('notFound')));return}name.textContent=MW('broadcast');small.textContent=MW('shows',{n:new Set(rows.map(x=>x[0].replace(/ \d+$/,''))).size,m:fmt(rows.reduce((a,x)=>a+x[1],0))});body.replaceChildren(grid(rows.map(x=>stageCard(x,k))));return
  }
  const sum=ms=>ms.reduce((a,x)=>a+x[1],0),rows=ordered(l.map(([g,ms])=>[g,!q||score(g,q,a)<9?ms:ms.filter(x=>score(x[0],q,a)<9||flat(g+x[0]).includes(flat(q)))]).filter(x=>x[1].length),S.o,x=>x[0],x=>sum(x[1]),x=>x[1].map(v=>v[5]).sort().at(-1));
  if(!rows.length){body.replaceChildren(el('p','',MW('notFound')));return}
  name.textContent=rows[0][0];small.textContent=MW('teams',{n:fmt(rows.length),m:fmt(rows.reduce((a,x)=>a+sum(x[1]),0))});
  const cards=rows.slice(0,n).map(([group,ms],i)=>{const r=el('section','row9h'),h=el('header'),rail=el('div','rail');if(i)h.append(el('h2','',group)),r.append(h);rail.append(...ordered(ms,S.o,x=>x[0],x=>x[1],x=>x[5]).map(x=>stageCard(x,k,group)));r.append(rail);F.rail(rail);return r});
  body.replaceChildren(...cards,...more(rows,'moreTeams'))
 }
 body.append(el('p','',T('loadingDots')));void draw();return s
}
const starName=n=>n.split(/\s+(?:featuring|feat\.?|with|duet with)\s+/i)[0];
function songCard(key,kind,y,x,ties){
 let id,title,artist,n,rank,link,extra;
 if(kind==='year'){[id,title,artist,n,link]=x;extra=MW('wins',{n})}
 else if(kind==='month'){[rank,id,title,artist,n,link]=x;extra=MW('wins',{n})+(ties>1?' · '+MW('tied'):'');rank=MW('monthN',{m:+rank.slice(5)})}
 else{[rank,id,title,artist,link]=x;rank=MW('rank',{n:rank})}
 const wrap=el('article','muSongCard'),b=button('','',()=>go(key,id)),h=el('b');if(rank)h.append(el('i','muRank',rank));h.append(title);b.append(pic(id),h);b.title=title+' · '+artist;wrap.append(b);
 const info=el('div','muBy');
 if(link)info.append(button('muArtist',MW(kind==='us'?'artistChart':'perform',{x:kind==='us'?starName(artist):artist}),()=>go((kind==='us'?'star:':'singer:')+(kind==='us'?starName(artist):artist))));else info.append(el('small','',artist));
 if(extra)info.append(el('small','',extra));wrap.append(info);return wrap
}
function years(kind){const l=kind==='us'?['195','196','197','198','199','200','201','202']:['198','199','200','201','202'];return [['',MW('allYears')],...l.map(x=>[x,MW('decade',{x:x[0]==='1'?String(Number(x)*10).slice(-2):x+'0'})])]}
async function songs(){
 const {s,first,second,name,end,body}=layout(),kinds=el('nav','chips11'),eras=el('nav','chips11'),say=el('p','muSay'),S=songState;
 first.append(kinds,eras);kinds.ariaLabel=MW('criteria');eras.ariaLabel=MW('when');second.after(say);
 let turn=0;
 const mark=()=>{chosen(kinds,S.k);chosen(eras,S.e);say.textContent=MW(S.k+'Say')};
 const era=()=>{const l=years(S.k);if(!l.some(x=>x[0]===S.e))S.e='';chipRow(eras,l,S.e,e=>{S.e=e;mark();draw()})};
 chipRow(kinds,['year','month','us'].map(k=>[k,MW(k)]),S.k,k=>{S.k=k;era();mark();draw()});era();mark();
 async function draw(){
  const me=++turn,k=S.k,d=await catalog(k).catch(()=>null);if(me!==turn)return;
  if(!d){trouble(body,draw);return}const ys=Object.keys(d).filter(y=>y.startsWith(S.e)).sort((a,b)=>(S.o||(S.e?'old':'new'))==='old'?a-b:b-a),out=[];
  end.replaceChildren(select([['new',MW('latest')],['old',MW('earliest')]],S.o||(S.e?'old':'new'),v=>{S.o=v;draw()}));name.textContent='';
  for(const y of ys){
   const r=el('section','row9h'),h=el('header'),rail=el('div','rail'),l=k==='us'?d[y][1]:d[y],count=k==='us'?d[y][0]:l.length,key=k+':'+y,caption=MW(k+'Title',{y,n:count}),p=el('span','muPlays'),top=k==='us'?l.filter(x=>x[0]<=10).length:k==='year'?Math.min(10,l.length):0;
   if(k==='year'&&top===10)p.append(button('more11',MW('topKr',{n:top}),()=>go('top:kr:'+y)));
   if(k==='us'&&top)p.append(button('more11',MW('topUs',{n:top}),()=>go('top:us:'+y)));
   p.append(button('more11',MW('play'),()=>go(key)));
   if(!out.length){name.textContent=caption;end.prepend(p)}else{h.append(el('h2','',caption),p);r.append(h)}
   const ties=new Map();if(k==='month')for(const x of l)ties.set(x[0],1+(ties.get(x[0])||0));rail.append(...l.map(x=>songCard(key,k,y,x,ties.get(x[0]))));
   if(k==='us'&&count>l.length){const b=button('muAll','',()=>go(key));b.append(el('b','',MW('allSongs',{n:count})),el('small','',MW('allPlay')));rail.append(b)}
   r.append(rail);F.rail(rail);out.push(r)
  }
  body.replaceChildren(...(out.length?out:[el('p','',MW('notFound'))]))
 }
 body.append(el('p','',T('loadingDots')));void draw();return s
}
export const hall=kind=>kind==='stage'?stages():songs();
