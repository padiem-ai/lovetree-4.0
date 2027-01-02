import {WK} from './work51-words.js';
import {catalog,era} from './work51.js';
import * as F from './flow11.js';
const css=Object.assign(document.createElement('link'),{rel:'stylesheet',href:'/v51/hall51.css'});
document.head.append(css);
const {el,button}=LT;
const titles={ai:WK('workAi'),tv:WK('workDrama'),film:WK('workFilm'),bl:'BL'},GENRE={
 ai:['참교육 액션','로판','군인이 옛날로','숨은 회장님','사극','SF 판타지','무협','공포 스릴러','로맨스','코미디','단편영화','세계의 AI 영화'],
 tv:['추억의 드라마','사극','몰아보기 좋은 드라마','요즘 드라마','새 드라마 예고','시트콤','일본 드라마','영국 드라마','미국 드라마','많이 본 드라마 예고'],
 film:['새 영화 예고','한국 고전영화','많이 본 영화 예고','미국 영화 전편','유럽 영화 전편','일본 영화 전편'],bl:['BL']
};
const years=[['',WK('workAllYears')],['80',WK('workBefore80')],...['90','2000','2010','2020'].map(x=>[x,WK('workDecade',{x})])];
const saved={},go=k=>LT.go('/tree?w='+encodeURIComponent(k),{play:true}),card=(w,i)=>{
 const b=button('','',()=>go(w[0])),im=el('img'),t=el('span','rk12t');im.loading='lazy';LT.pic(im,{id:w[4]});im.alt='';b.title=w[1];
 t.append(el('b','',w[1]),el('small','',[w[2]||'',w[5]>1?'순간 '+w[5]:''].filter(Boolean).join(' · ')));
 if(i){const r=el('span','rk12');r.append(el('em','',String(i)),t);b.append(im,r)}else b.append(im,t);
 return b
};
Back51.keep('작품 고르기',()=>saved,v=>{for(const k of Object.keys(titles))if(v[k])saved[k]=v[k]});
export async function hall(kind){
 const s=el('section','hall12'),chips=el('nav','chips11 h12g'),eras=el('nav','chips11 h12e'),body=el('div','h12b'),first=el('div','h12r1'),header=el('header','h12r2'),title=el('h2'),S=saved[kind]??={g:'',e:'',o:'',show:40};
 const all=await catalog(kind);
 const genres=[...GENRE[kind],...new Set(all.flatMap(w=>w[3]).filter(g=>!GENRE[kind].includes(g)&&g!=='BL'))];
 const select=el('select');select.ariaLabel=T('order');
 for(const [k,t] of [['',WK('workMost')],...(kind==='tv'||kind==='film'?[['new',WK('workRecent')],['old',WK('workOlder')]]:[]),['name',WK('workName')]]){const o=el('option','',t);o.value=k;select.append(o)}select.value=S.o;select.onchange=()=>{S.o=select.value;S.show=40;draw()};
 const mark=(nav,k)=>[...nav.children].forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.k===k)));
 const pick=(nav,list,key)=>nav.append(...list.map(([k,t])=>{const b=button('',t,()=>{S[key]=k;S.show=40;draw()});b.dataset.k=k;return b}));
 chips.ariaLabel=WK('workGenre');eras.ariaLabel=WK('workEra');
 pick(chips,[['',T('all')],...genres.map(g=>[g,g])],'g');pick(eras,years,'e');eras.hidden=kind==='ai'||kind==='bl';
 first.append(chips);header.append(title,eras,select);s.append(first,header,body);
 const row=(t,l,num,more,top)=>{const r=el('section','row9h'),h=el('header'),rail=el('div','rail'),all=more&&button('more11',WK('workViewAll',{n:l.length}),more);if(top){title.textContent=t;if(all){all.classList.add('h12all');header.append(all)}}else{h.append(el('h2','',t));if(all)h.append(all);r.append(h)}rail.append(...l.slice(0,18).map((w,i)=>card(w,num?i+1:0)));r.append(rail);F.rail(rail);return r};
 function draw(){
  let l=all.filter(w=>!S.g||w[3].includes(S.g));const had=new Set(l.map(era));for(const b of eras.children)b.hidden=!!b.dataset.k&&!had.has(b.dataset.k);if(S.e&&!had.has(S.e))S.e='';
  l=l.filter(w=>!S.e||era(w)===S.e).sort((a,b)=>/^새 /.test(S.g)?b[7]-a[7]||b[6]-a[6]:b[6]-a[6]);mark(chips,S.g);mark(eras,S.e);title.textContent=S.g||titles[kind];header.querySelector('.h12all')?.remove();
  first.querySelector('.h12era')?.remove();if(S.e&&!eras.hidden)first.append(button('line h12era',WK('workContinue',{era:years.find(x=>x[0]===S.e)[1],kind:titles[kind]}),()=>go('era:'+kind+':'+S.e)));
  const out=[],grid=()=>{const g=el('div','h12grid');g.append(...l.slice(0,S.show).map(w=>card(w)));out.push(g);if(l.length>S.show)out.push(button('h12more',T('showMore'),()=>{S.show+=40;draw()}))};
  if(S.g||S.o||kind==='bl'){if(S.o==='name')l.sort((a,b)=>a[1].localeCompare(b[1],'ko'));else if(S.o)l.sort((a,b)=>(!a[2]-!b[2])||(S.o==='new'?b[2]-a[2]:a[2]-b[2])||b[6]-a[6]);grid()}
  else{
   const rank=(t,r)=>{if(r.length>2)out.push(row(t,r.slice(0,14),true,null,!out.length))},ours=w=>w[8]==='한국',trailer=w=>/예고/.test(w[3][0]||''),now=w=>w[7]||w[2]>=new Date().getFullYear()-1;
   if(kind==='ai')rank(WK('workMostAi'),l.filter(w=>!trailer(w)&&ours(w)));
   else if(S.e)rank(WK('workMostEra',{era:years.find(x=>x[0]===S.e)[1],kind:titles[kind]}),l.filter(w=>!trailer(w)));
   else if(kind==='film')rank(WK('workMostNow',{x:titles.film}),l.filter(now));
   else{rank(WK('workMostNow',{x:titles.tv}),l.filter(w=>now(w)&&ours(w)&&!trailer(w)));rank(WK('workMostEver',{x:titles.tv}),l.filter(w=>!trailer(w)&&ours(w)))}
   for(const g of genres){const r=l.filter(w=>w[3][0]===g);if(r.length)out.push(row(g,r,/고전|추억/.test(g)&&!S.e,()=>{S.g=g;S.show=40;draw()},!out.length))}
   if(!out.length&&l.length)grid()
  }
  if(!l.length)out.push(el('p','h12none',T('noMomentsYet')));body.replaceChildren(...out);for(const nav of [chips,eras]){const b=nav.querySelector('[aria-pressed=true]');if(b&&nav.scrollWidth>nav.clientWidth+2)nav.scrollLeft=b.offsetLeft-nav.offsetLeft-(nav.clientWidth-b.offsetWidth)/2}
 }
 draw();return s
}
