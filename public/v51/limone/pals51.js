// 디자인 v7.12 의 friends.js 에서 놀이판이 쓰는 것만: 놀이마다의 친구(말 · 색)와 표정. 값과 움직임은 그대로다.
import {lemon as five} from '/v5/limone/views/kit.js';
// 또리(6)는 제 그림을 쓴다. 나머지는 함께 쓰는 그림판에서 온다.
export const lemon=i=>Number(i)===6?'<span class="lemon rewind" aria-hidden="true"></span>':five(i);
export const boxes=[
 {idx:3,key:'laugh',name:T('pangi'),box:T('dontLaugh'),say:T('iSawThatSmile'),hex:'#ffdbad',ink:'#783512',tone:'#ff8c40',angle:-9,ids:['laugh','men','woni','deny']},
 {idx:6,key:'rewind',name:T('tori'),box:T('rewind'),say:T('ohThisIsWhereI'),hex:'#cedffd',ink:'#203966',tone:'#698cda',angle:-6,ids:['jk','back','then','past','person'],old:['san']},
 {idx:2,key:'sleep',name:T('luna'),box:T('binge'),say:T('justOneMoreForReal'),hex:'#e3dbff',ink:'#473176',tone:'#9574db',angle:9,ids:['binge','yeo','one']},
 {idx:4,key:'glasses',name:T('lime'),box:T('fanQuiz'),say:T('waitTheLeftEyebrow'),hex:'#ddefa1',ink:'#354711',tone:'#9abb39',angle:-5,ids:['suga','v','jimin','six']},
 {idx:5,key:'phones',name:T('moni'),box:T('clipChat'),say:T('myReplyIsThisScene'),hex:'#bfece7',ink:'#154644',tone:'#3bb5a9',angle:9,ids:['talk','yeotalk','meet']},
 {idx:0,key:'wave',name:T('remi'),box:T('andOneMore'),say:T('iPickThisYou'),hex:'#ffeb97',ink:'#64410a',tone:'#eeb527',angle:6,ids:['counter','duo','duel','relay','stop','gather','plant']},
 {idx:1,key:'heart',name:T('rosie'),box:T('firstSight'),say:T('didItHitYouRight'),hex:'#ffd4d7',ink:'#7b263e',tone:'#f06788',angle:-7,ids:['whothis','first','faces','cup','kin']}
];
export const boxOf=idx=>boxes.find(b=>b.idx===idx)||boxes[0];
export const keeper=id=>boxes.find(b=>b.ids.includes(id)||b.old?.includes(id))||boxes[0];
// 친구의 표정: 또리는 그림이 네 장이고, 나머지는 같은 그림이 움직인다. el 은 친구 그림이 든 요소.
const ease='cubic-bezier(.3,.7,.3,1)',up=(y,r=0,s='')=>({transform:'translateY('+y+'%) rotate('+r+'deg) '+s});
const acts={
 laugh:{joy:[[up(0),up(-16,-9),up(0,-9),up(-16,9),up(0,9),up(-12,-7),up(0)],1180],miss:[[up(0),up(0,-4),up(0,4),up(0,-5),up(0,5),up(6,-84),up(6,-84),up(0)],1700]},
 rewind:{joy:[[up(0),{transform:'translate(-9%,-20%)'},{transform:'translate(-14%,0)'},{transform:'translate(-20%,-10%)'},{transform:'translate(-24%,0)'},up(0)],840],miss:[[up(0),up(3,0,'scaleY(.95)'),up(3,0,'scaleY(.95)'),up(0)],700],tap:[[up(0),up(0,-6),up(0)],180]},
 sleep:{joy:[[up(0),up(-10,180),up(0,360)],1000],miss:[[up(0),up(5,24),up(5,26),up(-14,-5),up(0)],1250]},
 glasses:{joy:[[up(0),up(-6,-5,'scale(1.06)'),up(0,0,'scale(1.06)'),up(-6,5,'scale(1.06)'),up(0)],900],miss:[[up(0),up(0,15),up(0,15),up(0,-4),up(0)],1150]},
 phones:{joy:[[up(0),up(-8,-8),up(0),up(-8,8),up(0),up(-16),up(0)],1050],miss:[[up(0),up(0,17),up(0,17),up(0)],1400]},
 wave:{joy:[[up(0),up(-6,-13),up(-6,9),up(-6,-13),up(-6,9),up(0)],1100],miss:[[up(0),{transform:'translateX(26%) rotate(8deg)'},{transform:'translateX(22%) rotate(-6deg)'},up(0)],1050]},
 heart:{joy:[[up(0),up(0,0,'scale(1.14,.88)'),up(0),up(0,0,'scale(1.14,.88)'),up(0)],820],miss:[[up(0),up(26,0,'scale(.86)'),up(26,0,'scale(.86)'),up(10,-9,'scale(.94)'),up(0)],1500]}
};
export function mood(el,idx,kind){
 if(!el)return;
 const key=boxOf(idx).key,act=acts[key][kind]||acts.rewind.tap,pic=key==='rewind'&&(el.matches('.lemon')?el:el.querySelector('.lemon')),img=key==='rewind'&&el.tagName==='IMG'?el:null;
 const wear=v=>{if(pic)pic.style.backgroundImage=v?'url(/v5/lemon/rewind-'+v+'.png)':'';if(img)img.src='/v5/lemon/rewind'+(v?'-'+v:'')+'.png'};
 wear(kind);setTimeout(()=>wear(''),Math.max(act[1],kind==='tap'?420:900));
 if(matchMedia('(prefers-reduced-motion:reduce)').matches)return;
 el.style.transformOrigin='50% 92%';el.animate(act[0],{duration:act[1],easing:ease});
 if(key==='heart'&&kind==='joy'&&el.parentNode)for(const d of [-1,1]){const h=document.createElement('i');h.textContent='♥';h.style.cssText='position:absolute;left:50%;top:40%;color:#f0507f;font-style:normal;pointer-events:none;z-index:3';el.parentNode.append(h);h.animate([{transform:'translate(-50%,0) scale(.5)',opacity:1},{transform:'translate('+(d*70-50)+'%,-190%) scale(1.5)',opacity:0}],{duration:900,delay:200,easing:'ease-out',fill:'both'}).onfinish=()=>h.remove()}
}
