// 대문의 일곱 친구. 누를 때마다 그 친구다운 말을 하고, 저마다 다른 것이 쏟아진다. 다른 화면으로 가지 않는다.
//   말은 door-words.js 의 pal0~pal6 이고 서버에 묻지 않는다. 한 바퀴를 다 말할 때까지 같은 말을 되풀이하지 않는다.
import {DW} from './door-words.js';
import {named} from './resting.js';
const SAY=[0,1,2,3,4,5,6].map(i=>DW('pal'+i).split('|').filter(t=>!named(t)));
const S={heart:c=>'<path fill="'+c+'" d="M12 21C5 16 2 12.500 2 8.500A5 5 0 0 1 12 6a5 5 0 0 1 10 2.500C22 12.500 19 16 12 21Z"/>',star:c=>'<path fill="'+c+'" d="m12 1.500 3 7 7.500.6-5.700 4.900 1.800 7.400L12 17.400 5.400 21.400l1.800-7.400L1.500 9.100 9 8.500Z"/>',moon:c=>'<path fill="'+c+'" d="M20 15.500A9.500 9.500 0 1 1 10 2.500a7.500 7.500 0 0 0 10 13Z"/>',note:c=>'<path fill="'+c+'" d="M9 3.500 21 1v15.500a3.500 3.500 0 1 1-2.500-3.300V6.500L11.500 8v11a3.500 3.500 0 1 1-2.500-3.300Z"/>',leaf:c=>'<path fill="'+c+'" d="M3 21C2 9 9 2 22 2c0 13-7 19-15 17L4.500 22Z"/>',dot:c=>'<circle fill="'+c+'" cx="12" cy="12" r="8"/>',slice:c=>'<circle fill="'+c+'" cx="12" cy="12" r="11"/><circle fill="#fffbe0" cx="12" cy="12" r="8.600"/><path stroke="'+c+'" stroke-width="1.800" d="M12 4v16M5 8l14 8M19 8 5 16"/>',tape:c=>'<rect fill="'+c+'" x="1.500" y="5" width="21" height="14" rx="3"/><circle fill="#fff" cx="8" cy="12" r="2.600"/><circle fill="#fff" cx="16" cy="12" r="2.600"/>'};
const DROP=[[['slice','#ffd93b'],['star','#ffb52e'],['leaf','#79c754']],[['heart','#ff5d8f'],['heart','#ff9dbb'],['heart','#ffc2d3']],[['moon','#ffd966'],['star','#b9a8ff'],['dot','#d9ceff']],[['star','#ff9b3d'],['dot','#ffd15c'],['slice','#ff9b3d']],[['star','#c6ec5a'],['leaf','#79c754'],['slice','#a8d748']],[['note','#4cc2a6'],['note','#7fe0c8'],['note','#ffd15c']],[['tape','#5d91f0'],['note','#8fb8ff'],['star','#ffd15c']]];
const left=SAY.map(()=>[]),last=[];let n=0;
export function hello(b,idx){
 if(!left[idx].length){left[idx]=SAY[idx].map((_,i)=>i).sort(()=>Math.random()-.5);if(left[idx].at(-1)===last[idx])left[idx].reverse()}
 const k=last[idx]=left[idx].pop(),em=b.querySelector('em'),name=em.querySelector('b').textContent;em.replaceChildren(Object.assign(document.createElement('b'),{textContent:name}),SAY[idx][k]);
 for(const o of b.parentElement.querySelectorAll('.buddy.hi'))if(o!==b)o.classList.remove('hi');b.classList.add('hi');clearTimeout(b.byeT);b.byeT=setTimeout(()=>b.classList.remove('hi'),2600);pour(b,idx,b.parentElement.parentElement)
}
// 통통 튀고, 그 친구다운 것이 쏟아지고, 소리가 난다. 첫 화면의 일곱 친구와 제목 옆 친구(guide.js)가 함께 쓴다
export function pour(b,idx,host){
 const calm=matchMedia('(prefers-reduced-motion:reduce)').matches,r=b.getBoundingClientRect();
 globalThis.Sound?.pop?.(n++%8,r.left+r.width/2);if(calm)return;
 b.animate([{transform:'none'},{transform:'translateY(5px) scale(1.12,.86)',offset:.18},{transform:'translateY(-30px) scale(.95,1.08) rotate('+(n%2?-9:9)+'deg)',offset:.48},{transform:'translateY(0) scale(1.1,.9)',offset:.76},{transform:'none'}],{duration:560,easing:'ease-out'});
 const w=r.width,h0=host.getBoundingClientRect();if(getComputedStyle(host).position==='static')host.style.position='relative';      // 친구들 줄 안에 넣으면 '마지막 친구' 의 말풍선 자리가 어긋난다
 if(host.querySelectorAll('.famBit').length>90)return;
 for(let i=0;i<20;i++){const [s,c]=DROP[idx][i%3],d=document.createElement('i'),z=w*(.17+Math.random()*.2),a=(-90+(Math.random()-.5)*150)*Math.PI/180,q=w*(.8+Math.random()*1.3),dx=Math.cos(a)*q*1.15,dy=Math.sin(a)*q,t=(Math.random()-.5)*420;d.className='famBit';d.setAttribute('aria-hidden','true');d.innerHTML='<svg viewBox="0 0 24 24">'+S[s](c)+'</svg>';
  d.style.cssText='left:'+(r.left-h0.left+w/2-z/2)+'px;top:'+(r.top-h0.top+w*.15)+'px;width:'+z+'px;height:'+z+'px';host.append(d);
  d.animate([{transform:'translate(0,0) scale(.2)',opacity:0},{transform:'translate('+dx*.55+'px,'+dy*.85+'px) scale(1.12) rotate('+t*.4+'deg)',opacity:1,offset:.26,easing:'cubic-bezier(.4,0,.7,.6)'},{transform:'translate('+dx+'px,'+(dy*.35+w*.6)+'px) rotate('+t*.8+'deg)',opacity:1,offset:.72},{transform:'translate('+dx*1.12+'px,'+(dy*.1+w*1.3)+'px) scale(.6) rotate('+t+'deg)',opacity:0}],{duration:1300+Math.random()*800,delay:i*14,easing:'cubic-bezier(.15,.8,.35,1)',fill:'both'}).onfinish=()=>d.remove()}
}
