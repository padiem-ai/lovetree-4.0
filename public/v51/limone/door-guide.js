// 대문 제목 옆 안내봇. 곁에 작은 글씨로 "나 눌러" 가 바탕 없이 떠 있고, 누르면 그 칸을 한 줄씩 알려 준다.
//   모두 같은 크기다(--bot). 글은 door-words.js 의 hey_* · say_* 에 있고 서버에 묻지 않는다. 한 번에 한 친구만 말한다.
import {pour} from './door-hello.js';
import {DW} from './door-words.js';
export function guides(root,free){
 const el=LT.el,bots=[...root.querySelectorAll('[data-bot]')].map(b=>{const say=el('span','gSay');say.setAttribute('role','status');b.append(say);const hey=el('i','gHey',DW('hey_'+b.dataset.bot));hey.setAttribute('aria-hidden','true');b.append(hey);return {b,say,id:b.dataset.bot,n:-1,k:0,next:0,till:0,seen:false}});let talking=null;
 const shut=x=>{if(!x)return;x.b.classList.remove('say');if(talking===x)talking=null},speak=(x,text,ms)=>{if(talking&&talking!==x)shut(talking);talking=x;x.say.textContent=text;x.b.classList.add('say');x.till=Date.now()+ms;fit(x);setTimeout(()=>{if(talking===x)fit(x,true)},700)},
  // 글이 화면 밖으로 나가 잘리지 않게: 로지 옆 글은 남은 폭에서 줄을 바꾸고, 나머지는 화면 안으로 옮긴다
  //   제목과 겹치지 않게(09:14): 왼쪽에 자리가 없으면 제목 위로 올리고, 위 막대에 가리면 화면을 그만큼 내려 자리를 만든다
  fit=(x,late)=>{const s=x.say.style,W=innerWidth,b=x.b.getBoundingClientRect(),host=root.host;s.maxWidth=s.transform='';if(x.id==='trees')s.maxWidth=Math.max(140,W-30-b.right)+'px';else{const room=b.left-24,up=W<=760||room<170;x.b.classList.toggle('up',up);s.maxWidth=(up?Math.min(420,W-32):Math.min(290,room))+'px'}
   const r=x.say.getBoundingClientRect(),dx=r.left<12?12-r.left:r.right>W-12?W-12-r.right:0;if(Math.abs(dx)>1)s.transform='translateX('+dx.toFixed(0)+'px)';const top=host.getBoundingClientRect().top;if(r.top<top+10)host.scrollBy({top:r.top-top-24,behavior:late?'instant':'smooth'})};
 for(const x of bots)x.b.onclick=()=>{pour(x.b,+x.b.dataset.who||0,x.b.closest('section'));const l=DW('say_'+x.id).split('|');x.n=(x.n+1)%l.length;speak(x,l[x.n],5200);x.next=Date.now()+20000};
 const eye=new IntersectionObserver(l=>l.forEach(e=>{const x=bots.find(x=>x.b===e.target);x.seen=e.isIntersecting;if(x.seen)x.next=Math.max(x.next,Date.now()+1300);else shut(x)}),{rootMargin:'-90px 0px -80px'});bots.forEach(x=>eye.observe(x.b));
 setInterval(()=>{if(talking&&Date.now()>talking.till)shut(talking)},400);
 // 첫 화면의 일곱 친구: 한 친구씩 돌아가며 "나 눌러"
 const kids=[...root.querySelectorAll('#family .buddy')];let at=2,hey=null;const next=()=>{if(!kids.length)return;hey??=Object.assign(el('i','gHey kid',DW('hey')),{ariaHidden:'true'});if(readLocal('door.pull')==='1'&&readLocal('door.tap')==='1'){hey.remove();return}/* 끌어도 보고 눌러도 본 사람에게는 더 부르지 않는다 */at=(at+3)%kids.length;kids[at].append(hey)};next();setInterval(()=>{if(free()&&!root.querySelector('#family .hi'))next()},4200)
}
