import {mount,pan,swap,zoom,wide,refit,tall} from './common.js';
// 6판(그림 4): 새 나무 모양 둘. 지금 나무(love.js · 라임 · 해 · 꽃)는 그대로 두고 [모양 바꾸기] 에 더한다.
//   bloom = 4-A 꽃 나무: 줄기 살구 · 잎 연두 · 꽃 분홍(가운데 노랑) · 사진 테두리 크림. 순간이 하나 담길 때마다 꽃이 하나 더 핀다.
//           꽃 모양은 20261214_Astra_참여트리_가입까지/orchard.js 의 blossom()(꽃잎 다섯 · 겹 꽃잎 · 노랑 꽃술) 을 그대로 옮겼다.
//   vine  = 4-B 밤 덩굴(밤샘 드라마): 밤하늘 · 달 · 파란 덩굴 · 노란 별 · 둥근 네모 사진.
//   배경 · 색은 모양 안 왼쪽 위 칩으로 고른다(지금 나무의 라임 · 해 · 꽃 칩과 같은 자리 · 같은 저장).
const BLOOM=[['bloomSpring',{bg:'radial-gradient(ellipse at 50% 30%,#fff8ec,#fde4dc)',stem:'#f2b38f',leaf:'#8fd18a',ring:'#ffe0c2',ink:'#4a3329'}],
 ['bloomDusk',{bg:'radial-gradient(ellipse at 50% 30%,#3a2731,#1f151b)',stem:'#f2b38f',leaf:'#8fd18a',ring:'#ffe0c2',ink:'#fff3ea'}],
 ['bloomSky',{bg:'radial-gradient(ellipse at 50% 30%,#f3fbff,#d5ebf7)',stem:'#e7a27f',leaf:'#7cc98b',ring:'#fff4e2',ink:'#2d3a45'}]];
const VINE=[['vineNight',{bg:'radial-gradient(ellipse at 50% 20%,#1d2950,#0d1326 72%)',stem:'#8aa4ff',leaf:'#6f8cff',ring:'#c9d4ff',star:'#ffe6a3',moon:'#ffe6a3',ink:'#eef2ff'}],
 ['vineDawn',{bg:'radial-gradient(ellipse at 50% 20%,#3b2c63,#181433 72%)',stem:'#b9a2ff',leaf:'#9c86f5',ring:'#e4dbff',star:'#ffd9a8',moon:'#ffe1b8',ink:'#f4efff'}],
 ['vineDeep',{bg:'radial-gradient(ellipse at 50% 20%,#0f2a33,#071216 72%)',stem:'#6fd3c6',leaf:'#3fb3a4',ring:'#bff2ea',star:'#fff1b0',moon:'#fff1b0',ink:'#e8fffb'}]];
// 참여트리의 꽃(orchard.js blossom 그대로)
function blossom(x,y,r,rot=0,index=0){
 const shades=[['#ffacbf','#f4628c'],['#ffe2d4','#ff9f9d'],['#fff3e4','#ffbac9']][index%3];
 let petals='';
 for(let i=0;i<5;i++)petals+='<g transform="rotate('+i*72+')"><path fill="'+shades[0]+'" d="M0 1 C-13-5-9-25 0-17 C9-25 13-5 0 1"/><path fill="'+shades[1]+'" d="M0 0 Q-7-4-3-12 L0-8 3-12 Q7-4 0 0"/></g>';
 return '<g class="bl" style="--d:'+(index*.05).toFixed(2)+'s" transform="translate('+x.toFixed(1)+' '+y.toFixed(1)+') rotate('+rot+') scale('+(r/20).toFixed(3)+')">'+petals+'<circle r="4.3" fill="#ffe0a2"/><circle r="2.1" fill="#ffb15b"/></g>'
}
const leaf=(x,y,a,c,s=1)=>'<ellipse class="lf" cx="0" cy="0" rx="'+(15*s).toFixed(1)+'" ry="'+(6.5*s).toFixed(1)+'" fill="'+c+'" transform="translate('+x.toFixed(1)+' '+y.toFixed(1)+') rotate('+a.toFixed(0)+')"/>';
const star=(x,y,r,c)=>'<path class="st" fill="'+c+'" transform="translate('+x.toFixed(1)+' '+y.toFixed(1)+') scale('+(r/10).toFixed(2)+')" d="M0-10 3-3 10 0 3 3 0 10-3 3-10 0-3-3Z"/>';
// 자리: 지금 나무(loveDraw)와 같은 셈(층 · 칸)이라 순간 수가 같으면 같은 자리에 놓인다.
function spots(k){
 const out=[];
 for(let i=0;i<k;i++){
  const cols=k<=3?k:k<=6?3:k<=12?4:k<=20?5:6,r=Math.floor(i/cols),num=Math.min(cols,k-r*cols),layers=Math.ceil(k/cols);
  out.push({x:520+(i%cols-(num-1)/2)*Math.min(305,850/Math.max(1,num-1))+(r%2?20:-12),y:(layers===1?300:layers===2?176+r*280:126+r*(441/(layers-1)))+(i%2?26:-8)})
 }
 return out
}
function make(kind){
 const LIST=kind==='vine'?VINE:BLOOM,key=kind+'Tone';
 return function draw(host,t,o){
  mount(host,t,o,kind,({rows,start,mascot,plus,tree,tile})=>{
   const count=rows.length,extra=!!plus&&count<30,k=count+Number(extra),roomy=o.mode==='full'&&k>3&&wide(),up=tall(host,o),long=up?Math.round(up*1040):840,gc=k<=2?1:k<=6?2:k<=15?3:4,far=roomy&&host.clientHeight?Math.max(1,Math.min(1.75,host.clientWidth/host.clientHeight/(1040/840)*.94)):1,D=typeof Dress==='object'?Dress.get(tree,kind,o.mode):{size:1,stem:1,deco:1},size=(up?k<=6?1.55:k<=15?(kind==='vine'?1.78:1.5):1.62:1)*(k>13?92:k>7?126:150)*D.size*(roomy||up&&k>3?k>20?1.08:1.25:1),at=Math.min(LIST.length-1,Math.max(0,+(tree[key]??0)||0)),c=LIST[at][1],cx=520,cy=700,ps=up?(()=>{const R=Math.ceil(k/gc),dx=[0,0,460,318,245][gc],top=180,low=long-300,dy=Math.min(330,(low-top)/Math.max(1,R-1)),y0=(top+low)/2-dy*(R-1)/2;return Array.from({length:k},(_,i)=>{const q=Math.floor(i/gc),n=Math.min(gc,k-q*gc);return {x:520+(i%gc-(n-1)/2)*dx+(gc>1?(q%2?24:-24):(i%2?110:-110)),y:y0+q*dy+(i%2?16:-16)}})})():spots(k).map(p=>({...p,x:520+(p.x-520)*far}));      // up: 세로로 긴 휴대폰 화면에서는 위에서 아래로 줄을 세운다(디자인 11판)
   let back='',ink='',nodes='';
   if(kind==='bloom'){
    back='<path class="trunk" d="M520 812C516 760 512 730 520 '+cy+'" stroke="'+c.stem+'" stroke-width="30" fill="none" stroke-linecap="round"/>';
    ps.forEach((p,i)=>{
     const mx=(cx+p.x)/2+(p.x<cx?-30:30),my=(cy+p.y)/2+40;
     ink+='<path class="br" d="M'+cx+' '+cy+'Q'+mx.toFixed(0)+' '+my.toFixed(0)+' '+p.x.toFixed(0)+' '+p.y.toFixed(0)+'" stroke="'+c.stem+'" stroke-width="'+(k>13?7:9)*D.stem+'" fill="none" stroke-linecap="round" style="--d:'+(i*.02).toFixed(2)+'s"/>';
     // 가지 중간에 잎 둘
     const q=(u)=>({x:(1-u)*(1-u)*cx+2*(1-u)*u*mx+u*u*p.x,y:(1-u)*(1-u)*cy+2*(1-u)*u*my+u*u*p.y});
     const a=q(.42),b=q(.66);ink+=leaf(a.x,a.y,i%2?-35:35,c.leaf,k>13?.8:1)+leaf(b.x,b.y,i%2?40:-40,c.leaf,k>13?.7:.9)
    });
    // 순간 하나에 꽃 하나: 사진 옆 가지에 핀다
    ps.slice(0,count).forEach((p,i)=>{const s=size/2+10,ang=(i%2?-.7:.7)+(i%3)*.25;ink+=blossom(p.x+Math.cos(ang)*s*(p.x<cx?-1:1),p.y+s*.55+Math.sin(ang)*8,k>13?24:32,i*23,i)});
   }else{
    // 밤하늘: 별 · 달 · 파란 덩굴 하나가 위로 굽이치며 순간을 잇는다
    for(let i=0;i<26;i++){const x=(i*397)%1040,y=(i*211)%(long-20);back+='<circle cx="'+x+'" cy="'+y+'" r="'+(i%4?1.4:2.2)+'" fill="#fff" opacity="'+(i%3?.45:.8)+'"/>'}
    back+='<g transform="translate(905 110)"><circle r="44" fill="none" stroke="'+c.ring+'" stroke-width="2" opacity=".6"/><path d="M14-26a30 30 0 1 0 0 52a24 24 0 1 1 0-52" fill="'+c.moon+'"/></g>';
    // 줄마다 아래에서 위로, 한 줄은 왼쪽 → 오른쪽, 다음 줄은 거꾸로(덩굴이 굽이친다)
    const cols=up?gc:k<=3?k:k<=6?3:k<=12?4:k<=20?5:6,rowsN=Math.ceil(k/cols),order=[];
    for(let r=rowsN-1,f=0;r>=0;r--,f++){const row=ps.map((p,i)=>({...p,i})).filter(p=>Math.floor(p.i/cols)===r).sort((a,b)=>a.x-b.x);order.push(...(f%2?row.reverse():row))}
    let d='M520 '+(long-28),prev={x:520,y:long-28};
    for(const p of order){const up=Math.abs(p.y-prev.y)>60,mx=up?(prev.x+p.x)/2+(p.x<520?-90:90):(prev.x+p.x)/2,my=up?(prev.y+p.y)/2:(prev.y+p.y)/2+(p.i%2?-46:46);d+='Q'+mx.toFixed(0)+' '+my.toFixed(0)+' '+p.x.toFixed(0)+' '+p.y.toFixed(0);prev=p}
    ink+='<path class="br vn" d="'+d+'" stroke="'+c.stem+'" stroke-width="'+(k>13?4:5)*D.stem+'" fill="none" stroke-linecap="round"/>';
    order.forEach((p,j)=>{ink+=leaf(p.x+(j%2?-size*.55:size*.55),p.y+size*.38,j%2?-40:40,c.leaf,.9)});
    ps.slice(0,count).forEach((p,i)=>{if(i%2===0)ink+=star(p.x+(i%4?-1:1)*(size*.62),p.y-size*.42,k>13?6:8,c.star)});
   }
   ps.forEach((p,i)=>{nodes+='<div class="twig" style="left:'+p.x.toFixed(0)+'px;top:'+p.y.toFixed(0)+'px;width:'+size+'px;--delay:'+(i*.024).toFixed(3)+'s">'+(i===count?plus:tile(start+i))+'</div>'});
   const style='--bgx:'+c.bg+';--ring:'+c.ring+';--ink:'+c.ink;
   return '<div class="field tone'+at+'" style="'+style+(up?';height:'+long+'px':'')+'"><svg viewBox="0 0 1040 '+long+'" aria-hidden="true">'+back+ink+'</svg>'+nodes+'<div class="resident">'+mascot+'</div></div>'+zoom+
    '<div class="variant">'+LIST.map(([n],i)=>'<button data-tone="'+i+'" aria-pressed="'+(i===at)+'">'+T(n)+'</button>').join('')+'</div>'
  },ctx=>{
   refit(host,kind,parseFloat(host.querySelector('.field').style.height)||0,()=>Math.round(tall(host,o)*1040),()=>draw(host,t,o));pan(ctx);swap(ctx,'.node[data-pick]','.node[data-pick]');
   host.querySelector('.canvas').style.background=host.querySelector('.field').style.getPropertyValue('--bgx');
   host.querySelectorAll('[data-tone]').forEach(b=>b.onclick=()=>{t[key]=+b.dataset.tone;ctx.onLook({[key]:t[key]});draw(host,t,o);host.classList.add('calm')})
  })
 }
}
export const vine=make('vine');
