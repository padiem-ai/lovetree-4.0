// #3063 벚꽃 나무 · 별밤 줄 세우기(디자인 v7.3 scene.js 의 crown · limbs · 두 그림). 순간이 10개부터는 나무갓 모양으로 줄지어 놓는다.
// 어느 두 칸도 겹치지 않고, 왼쪽 위부터 차례대로다. 9개까지는 원래 모양 그대로다(scene.js).
const PLAIN={size:1,stem:1,deco:1},grow=(cr,D)=>({...cr,tw:cr.tw*D.size,th:cr.th*D.size});      // 전체 보기 꾸미기(dress.js). 고른 것이 없으면 1 이라 앞의 그림 그대로다
const f=v=>(+v).toFixed(1),clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
export const LINED=9;
export function crown(n,w,h,ratio,top,low){
 let best=null;
 for(let R=2;R<=9;R++){
  const wt=Array.from({length:R},(_,i)=>.6+.4*Math.sin(Math.PI*Math.min(1,(i+.7)/R*.8+.06))),sum=wt.reduce((a,b)=>a+b,0),raw=wt.map(v=>v/sum*n),cnt=raw.map(Math.floor),left=n-cnt.reduce((a,b)=>a+b,0);
  raw.map((v,i)=>[v-cnt[i],i]).sort((a,b)=>b[0]-a[0]).slice(0,left).forEach(x=>cnt[x[1]]++);if(cnt.some(v=>!v))continue;
  const most=Math.max(...cnt),rowH=h*(low-top)/R,tw=Math.min(w*.97/most*.9,rowH*.8/ratio,w*.24);if(!best||tw>best.tw)best={tw,cnt,rowH,cell:Math.min(w*.97/most,tw*1.32)}
 }
 const {tw,cnt,rowH,cell}=best,pts=[];
 cnt.forEach((c,r)=>{for(let j=0;j<c;j++){const x=w/2+(j-(c-1)/2)*cell,q=(x-w/2)/(w/2);pts.push([x,h*top+rowH*(r+.5)+q*q*rowH*.42])}});
 return {pts,tw,th:tw*ratio}
}
// 줄기에서 굵은 가지 몇이 올라가고, 순간은 가장 가까운 가지에 달린다
function limbs(pts,th,bx,by,k){
 const xs=pts.map(p=>p[0]),lo=Math.min(...xs),hi=Math.max(...xs),L=Math.min(7,Math.max(3,Math.round(Math.sqrt(pts.length)*1.15))),g=Array.from({length:L},()=>[]),out=[];
 pts.forEach(p=>g[hi>lo?Math.round((p[0]-lo)/(hi-lo)*(L-1)):0].push(p));
 for(const a of g){
  a.sort((p,q)=>q[1]-p[1]);let x=bx,y=by;
  a.forEach(([a1,b1],i)=>{const t=b1+th*.3;out.push(['M'+f(x)+' '+f(y)+'C'+f(i?x:bx+(a1-bx)*.16)+' '+f(i?(y+t)/2:by-(by-t)*.55)+' '+f(a1)+' '+f(i?(y+t)/2:t+(by-t)*.42)+' '+f(a1)+' '+f(t),Math.max(1.6,(i?5.2-i*.8:7.5)*k)]);x=a1;y=t})
 }
 return out
}
export function starryRows({w,h,n,s:{dress:D=PLAIN}={}},glint){
 const k=clamp(Math.min(w/700,h/500),.7,1.5),bx=w/2,by=h*.93,cr=grow(crown(n,w,h,.8,.02,.8),D),r=Math.min(w*.085,h*.075);let o='';
 for(let i=0;i<46;i++)o+=glint((i*.618%1)*w,(i*211)%(h*.86)+4,(i%6===0?5:1.7)*k*D.deco,'#ffe7bd');
 limbs(cr.pts,cr.th,bx,by,k*.42*D.stem).forEach(([d,s])=>o+='<path d="'+d+'" stroke="#ffd591" stroke-width="'+f(s)+'" stroke-linecap="round" opacity=".85"/>');
 for(let j=0;j<24;j++)o+='<path transform="translate('+f(bx)+' '+f(by)+') rotate('+j*15+')" d="M0 '+f(-r*1.2)+'V'+f(-r*(j%3?1.36:1.6))+'" stroke="#ffdc97" stroke-width="'+f(1.6*k)+'" opacity=".8"/>';
 o+='<circle cx="'+f(bx)+'" cy="'+f(by)+'" r="'+f(r)+'" fill="#ffda92"/>'+glint(bx,by,r*.6,'#fff6dc');
 return {ink:o,buds:cr.pts.map(([x,y])=>[x,y,cr.tw,cr.th,'#ffdcaa','arch'])}
}
export function blossomRows({w,h,n,s:{dress:D=PLAIN}={}},blossom,leaf){
 const k=clamp(Math.min(w/700,h/500),.7,1.6),bx=w/2,by=h*.86,cr=grow(crown(n,w,h,.636,.02,.8),D),bark='#e9a489',kt=k*Math.min(1.9,.45+.55*D.stem);let o='',top='';
 o+='<path d="M'+f(bx-20*kt)+' '+f(h*.995)+'Q'+f(bx-8*kt)+' '+f(h*.95)+' '+f(bx-6*kt)+' '+f(by-4)+'H'+f(bx+6*kt)+'Q'+f(bx+8*kt)+' '+f(h*.95)+' '+f(bx+22*kt)+' '+f(h*.995)+'Z" fill="'+bark+'"/>';
 limbs(cr.pts,cr.th,bx,by,k*D.stem).forEach(([d,s])=>o+='<path d="'+d+'" stroke="'+bark+'" stroke-width="'+f(s)+'" stroke-linecap="round"/>');
 cr.pts.forEach(([x,y],i)=>{const s=i%2?-1:1,r=clamp(cr.tw/D.size*.13,4,20)*D.deco;if(!r)return;top+=blossom(x+s*cr.tw*.52,y+cr.th*(i%3?.5:-.46),r*(i%3===1?1.25:.9),i*41,i);if(i%4===0)top+=leaf(x-s*cr.tw*.5,y+cr.th*.5,r*.9,s*60,'#9bc784')});
 for(let j=0;j<12;j++){const a=j*2.4;o+=blossom(bx+Math.cos(a)*w*(.12+j%4*.1),h*(.88+.03*Math.sin(a*1.7)),(5+j%3*2)*k*D.deco,j*33,j)}
 const buds=cr.pts.map(([x,y])=>[x,y,cr.tw,cr.th,'#ffdcaa','soft']);
 return matchMedia('(min-width:761px) and (min-height:551px)').matches?{ink:o,over:top,buds}:{ink:o+top,buds}      // 디자인 v7.12: 꽃은 그림보다 앞에 온다
}
