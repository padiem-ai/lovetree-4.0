'use strict';
// 담기 코드(range.js · deck.js)는 글자 그대로 두고, 그 코드가 찾는 이름을 여기서 채운다.
// #3000: 담기 코드가 쓰는 두 언어 글자를 사전 열쇠로 바꾼다.
const TR_KEYS={'이어 보기':'keepWatching','멈추기':'pause','초':'s','시간':'h','분':'min','쿵':'thump'};
const tr=(ko,en)=>TR_KEYS[ko]?T(TR_KEYS[ko]):ko;
const special=()=>false,sample=()=>false;
let story=null,mode='idle',page='site',question=null,grown=new Set();
const makeNode=(tag,cls,label)=>{
 const el=document.createElement(tag);
 if(cls)el.className=cls;
 if(label!==undefined)el.textContent=label;
 return el
};
const MOST=1000;                  // 트리 하나에 담기는 순간(serve.py 와 같은 수)
const newKey=()=>btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(8)))).slice(0,11).replace(/\+/g,'-').replace(/\//g,'_');
const validId=id=>typeof id==='string'&&/^[\w-]{11}$/.test(id);
const validText=(s,max)=>typeof s==='string'&&s.length<=max&&!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(s);
// 예전 링크(#tree. + Base64url JSON)를 읽는다. 새로 보내는 링크는 모두 트리 페이지 주소다.
function decodeTree(hash){
 if(typeof hash!=='string'||hash.length>600000||!/^#tree\.[A-Za-z0-9_-]+={0,2}$/.test(hash))return null;
 try{
   const bytes=Uint8Array.from(atob(hash.slice(6).replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
   const parsed=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
   if(!Array.isArray(parsed))return null;
   const [name,...items]=parsed;
   const last=items.at(-1);
   let kind='basic',titles=null,memos=null;
   if(last&&typeof last==='object'&&!Array.isArray(last)){
     items.pop();
     if(typeof last.kind==='string')kind=last.kind;
     if(Array.isArray(last.titles)&&last.titles.length===items.length&&last.titles.every(s=>validText(s,64)))titles=last.titles;
     if(Array.isArray(last.memos)&&last.memos.length===items.length&&last.memos.every(s=>validText(s,40)))memos=last.memos
   }
   if(!validText(name,64)||!name.trim()||items.length<1||items.length>MOST)return null;
   const moments=items.map((row,i)=>{
     if(!Array.isArray(row)||![7,8].includes(row.length))throw Error();
     const [id,start,hit,end,emotion,note,v,who=0]=row;
     if(!validId(id)||![start,hit,end].every(Number.isFinite)||start<0||start>hit||hit>=end||end>360000||
       !validText(emotion,160)||!validText(note,160)||![0,1].includes(v)||![0,1].includes(who))throw Error();
     const known=glyphs.includes(emotion);
     return {momentKey:'m'+String(i).padStart(10,'0'),id,start,hit,end,whole:start===0&&hit===0,out:false,shape:known?emotion:glyphs[0],
       note:known||note.trim()?note:emotion,memo:memos?.[i]||'',vertical:v===1,videoTitle:titles?.[i]||''}
   });
   return {kind,name,skin:'mind',moments}
 }catch{return null}
}
const memory=new Map();
function storeLocal(name,value){
 memory.set(name,value);
 try{if(value===null)localStorage.removeItem('lt72.'+name);else localStorage.setItem('lt72.'+name,value);memory.delete(name)}catch{}
}
function readLocal(name){
 if(memory.has(name))return memory.get(name);
 try{return localStorage.getItem('lt72.'+name)}catch{return null}
}
const readJson=(name,other)=>{try{return JSON.parse(readLocal(name))??other}catch{return other}};
function setMode(value){mode=value;document.body.dataset.mode=value}

// 자리 잡기: 왼쪽(폰은 위) 영상, 오른쪽(폰은 아래) 고르는 칸
function layout(){
 if(mode!=='write')return;
 const W=$('scene').clientWidth,H=$('scene').clientHeight;
 const phone=W<=innerHeight,land=!phone&&innerHeight<=550;
 if(phone){
   const vh=Math.max(200,W*.5625);
   box($('screen'),0,0,W,vh);
   box($('writer'),W*.045,vh+5,W*.91,Math.max(180,H-vh-12))
 }else{
   const wide=land?Math.min(W*.61,H*1.75):W*.637;
   const vw=Math.max(200,Math.min(wide,H*1.71));
   const vh=land?H:Math.max(200,vw*9/16);
   const gap=land?0:W*.023;
   const x=land?(wide-vw)/2:gap+(wide-vw)/2;
   box($('screen'),Math.max(0,x),Math.max(0,(H-vh)/2),vw,vh);
   const bx=wide+gap+(land?12:W*.013);
   box($('writer'),bx,H*.015,W-bx-(land?14:gap),H*.97)
 }
}
window.addEventListener('resize',layout);
