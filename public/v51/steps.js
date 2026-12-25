'use strict';
// 대문의 세 걸음 가운데 둘째와 셋째(확정 디자인 v7.12 how.js 의 doorFlow): 링크 칸 [여기 붙여넣기] → [담기] [눌러서 담기].
// 첫 걸음 [눌러 보세요]는 대문(limone/door.js)에 있다. 거기서 친구를 누르면 둘째 걸음부터 이어진다.
// 화면을 막지 않는다. 사람이 하는 대로 따라가고, 담으면 다시 나오지 않는다. 재생기에 걸리는 자리에는 띄우지 않는다.
const Steps51=(()=>{
 const KEY='how.doorAt',at=()=>+readLocal(KEY)||0,set=v=>storeLocal(KEY,v?String(v):null);let tip=null,say=null;
 const films=()=>[document,...[...document.querySelectorAll('.limeBox,#arcade,#door')].map(b=>b.shadowRoot)].filter(Boolean).flatMap(r=>[...r.querySelectorAll('iframe')]).map(f=>f.getBoundingClientRect()).filter(r=>r.width>40&&r.height>40&&r.bottom>0&&r.top<innerHeight);
 const hit=(a,b)=>a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom;
 const vis=n=>{if(!n?.isConnected)return false;const r=n.getBoundingClientRect();return r.width>4&&r.height>4&&r.top>=-2&&r.bottom<=innerHeight+2};
 const door=()=>{const h=$('door');if(!h||h.hidden||!h.classList.contains('front')&&location.pathname.replace(/\/$/,'')!=='/v51')return null;const f=h.shadowRoot?.querySelector('#first');return f&&{input:f.querySelector('input'),save:f.querySelector('button')}};
 function flow(){
   if(!at()||document.hidden||document.querySelector('dialog[open]')||globalThis.Arcade?.on||Planting.on)return null;
   if(Composer.on){if(at()===1)set(2);return $('detail').hidden?null:{node:$('save'),word:T('doorSave')}}
   const p=door();if(!p?.input||!p.save)return null;const has=!!p.input.value.trim();
   if(at()===1&&has)set(2);else if(at()===2&&!has)set(1);
   return at()===1?{node:p.input,word:T('doorPaste')}:{node:p.save,word:T('doorSave')}
 }
 function off(){if(tip?.matches('.on')){tip.classList.remove('on');try{tip.hidePopover()}catch{}}}
 function tick(){
   const s=flow();if(!s||!vis(s.node)){off();return}
   if(!tip){tip=LT.el('div','hwTip');tip.id='doorTip';tip.setAttribute('popover','manual');say=LT.el('p','hwSay');say.setAttribute('role','status');tip.append(say);document.body.append(tip)}
   if(!tip.matches('.on'))try{tip.showPopover()}catch{}
   if(say.textContent!==s.word)say.textContent=s.word;
   const r=s.node.getBoundingClientRect(),w=say.offsetWidth,h=say.offsetHeight,x=clamp(r.left+r.width/2-w/2,6,innerWidth-w-6),fs=films(),fits=y=>y>=4&&y+h<=innerHeight-4&&!fs.some(f=>hit({left:x,right:x+w,top:y,bottom:y+h},f)),y=[r.top-h-2,r.bottom+8,r.top-h-8].find(fits);
   say.style.visibility=y==null?'hidden':'';if(y!=null)say.style.transform='translate('+x.toFixed(1)+'px,'+y.toFixed(1)+'px)';tip.classList.add('on')
 }
 const done=()=>{set(0);storeLocal('how.doorDone','1');off()};
 addEventListener('click',e=>{if(!at())return;const path=e.composedPath(),p=door();if(path.includes($('save'))||p&&path.includes(p.save)&&p.input.value.trim())done()},true);
 addEventListener('submit',()=>{if(at()&&!Composer.on)done()},true);
 setInterval(()=>{if(at()||tip?.matches('.on'))tick()},300);addEventListener('scroll',()=>{if(tip?.matches('.on'))tick()},{passive:true,capture:true});
 return {next(){if(readLocal('how.doorDone')!=='1'&&!at())set(1)},get on(){return !!tip?.matches('.on')}}
})();
