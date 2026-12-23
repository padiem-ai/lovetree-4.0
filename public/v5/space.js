'use strict';
// 나의 공간: 내 트리가 모두 놓인 곳
const Space={
 // land: 방금 심은 트리. 그 자리는 비워 두고, 날아온 나무가 앉는다(plant.js).
 draw(land=''){
   const more=LT.button('plot new','',()=>Composer.open({fresh:true})),box=LT.el('span','bed');
   box.append(LT.el('b','','+'));more.append(box,LT.el('strong','',T('newTree')));
   $('mixGo').hidden=!Store.trees.length;
   // 팔로우한 러비: 누르면 그 사람의 순간만, x 는 끊기
   const mates=$('mates');
   mates.querySelectorAll('.matesFail').forEach(x=>x.remove());
   account.follows().then(rows=>{
     mates.hidden=!rows.length;
     mates.replaceChildren(LT.el('b','',T('followedLovees')),...rows.map(f=>{
       const box=LT.el('span','mate'),go=LT.button('go','',()=>LT.lovee?LT.lovee(f.who):Reel.person(f.who)),img=LT.el('img'),off=LT.button('off','',async()=>{try{await account.follow(f.who,false);box.remove();$('mates').hidden=!$('mates').querySelector('.mate')}catch(e){if(!['member_write_restricted','account_suspended'].includes(String(e?.code||'')))LT.toast(T('pleaseTryAgain'))}},T('unfollow'));
       img.src=LT.lemon(f.characterId);img.alt='';go.append(img,LT.el('span','',Reel.name(f.who)));off.innerHTML=icon('close');box.append(go,off);return box
     }))
   }).catch(()=>{
     // #3063 이미 보이던 팔로우 목록은 그대로 두고, 다시 시도 안내를 그 자리에 남긴다.
     const old=[...mates.querySelectorAll('.mate')],fail=LT.el('div','brNone lvTrouble matesFail');
     fail.style.cssText='flex-direction:row;flex-wrap:wrap;gap:10px;min-height:0;padding:8px 0';fail.setAttribute('role','status');
     fail.append(LT.el('span','',T('listLoadFailed')),LT.button('line small',T('loadFailedRetry'),()=>Space.draw()));
     mates.hidden=false;mates.replaceChildren(...(old.length?[LT.el('b','',T('followedLovees'))]:[]),fail,...old)
   });
   $('plots').replaceChildren(...Store.trees.map(t=>{
     const n=t.moments.length,b=LT.button('plot','',()=>LT.go('/tree?t='+t.key,{at:0,play:true}));
     const slot=LT.el('span','bed');if(t.key!==land)slot.append(Planting.art(t,true));b.dataset.key=t.key;
     b.append(slot,LT.el('strong','',t.name),LT.el('span','full',n<=30?n+' / 30':LT.count(n)));
     const said=LT.talks(Store.total(t));if(said)b.append(LT.el('small','',said));
     return b
   }),more);
   $('plots').style.setProperty('--s',$('plots').querySelector('.bed').clientWidth/640)
 }
};
new ResizeObserver(()=>{const s=$('plots').querySelector('.bed');if(s?.clientWidth)$('plots').style.setProperty('--s',s.clientWidth/640)}).observe($('plots'));
$('mixGo').onclick=()=>LT.go('/mix',{at:0,play:true});
