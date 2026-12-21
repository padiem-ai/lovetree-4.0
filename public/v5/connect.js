'use strict';
// 놀이와 트리 모양이 이 사이트와 이어지는 곳. 재생 · 저장 · 담기는 모두 이 사이트가 한다.
// 순간: {id, start, hit, end, whole, note, memo}. 4초 당기기는 담을 때 이미 끝났으니 start 를 또 빼지 않는다.
const Limone=(()=>{
 const games=new Map();
 const item=m=>({momentKey:newKey(),id:m.id,start:m.start,hit:m.hit??m.start,end:m.end,whole:!!m.whole,note:m.note||'',memo:m.memo||'',shape:m.shape||'하트',vertical:!!m.vertical,videoTitle:m.videoTitle||''});
 return Object.freeze({
   // 트리 모양 하나 더하기. 같은 이름이면 바꾼다.
   shape(id,{name,draw}){SHAPES[id]={name,draw};TreePage.repaint()},
   // 밖에서 온 놀이 하나 더하기: again({name, version, turns}) 를 부르면 같은 판을 다시 연다. 이 안의 놀이는 놀이판(limone/arcade.js)에 있다.
   play(name,again){games.set(name,again)},
   // 담기 창 열기(사이트에 하나뿐)
   compose:opt=>Composer.open(opt),
   // 놀이 결과 저장: {name, version, turns(차례 · 선택 · 결과), title, skin, moments} → {key, url}
   // 로그인하지 않았으면 가입 창을 띄우고, 들어온 뒤에 저장한다. 가입하지 않고 닫으면 null.
   save({name,version=1,turns=[],title=name,skin='mind',moments}){
     const work=async()=>{
       const {key}=await account.save({name:title,kind:'play',skin,play:{name,version,turns},moments:moments.map(item)});
       await Store.load();return {key,url:LT.treeLink(key),path:'/tree?t='+key,at:0}
     };
     if(Store.nick)return work();
     return new Promise((ok,no)=>{
       let began=false;
       $('join').addEventListener('close',()=>{if(!began)ok(null)},{once:true});
       LT.join({tree:{name:title,moments:moments.map(item)},run:()=>{began=true;return work().then(r=>{ok(r);return r},e=>{no(e);throw e})}})
     })
   },
   treeLink:key=>LT.treeLink(key),                     // [트리 보내기]: 감상과 댓글
   playLink:key=>LT.treeLink(key)+'&play=1',           // [도전 보내기]: 같은 놀이 판
   canReplay:p=>!!p&&(games.has(p.name)||!!Arcade.idOf(p)),
   replay(tree){const p=tree.play;if(games.has(p.name))games.get(p.name)(p,tree.key);else Arcade.again(tree)},
   // #3034 3): 공유 주소로 남이 연 놀이 트리에서 [이 놀이로 도전하기] — 같은 놀이를 상대 결과(versus)와 함께 시작한다.
   dare(tree){const p=tree?.play;if(!p)return;if(games.has(p.name))games.get(p.name)(p,tree.key);else Arcade.dare(tree)},
   // 도전 링크(&play=1)로 열었을 때: 바로 그 판을 연다.
   dared(tree){
     if(!tree.play||new URLSearchParams(location.search).get('play')!=='1')return;
     if(games.has(tree.play.name))games.get(tree.play.name)(tree.play,tree.key);else if(Arcade.idOf(tree.play))Arcade.dare(tree)
   },
   news:{list:()=>News.list(),read:ids=>News.read(ids),watch:f=>News.watch(f)}
 })
})();
