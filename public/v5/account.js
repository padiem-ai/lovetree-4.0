// 이 컴퓨터 전용. 별명만으로 들어오는 방식을 외부에 공개하거나 배포하면 안 됩니다.
// 실제 서비스에서는 아래 동작들의 구현을 정식 인증과 계정별 저장소로 교체하세요.
'use strict';
const account=(()=>{
 async function call(method,data={}){
   const response=await fetch('/api/'+method,{method:'POST',credentials:'same-origin',
     headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
   if(!response.ok)throw Error(String(response.status));
   return response.json()
 }
 return Object.freeze({
   // 사람: {name, characterId(레몬 친구)} 또는 null
   enter:name=>call('enter',{name}),
   leave:()=>call('leave'),
   current:()=>call('current'),
   lemon:characterId=>call('lemon',{characterId}),
   // 트리: 새로 심기 · 순간 더하기는 {key} 를 돌려준다.
   // dare: 도전 링크로 와서 심을 때, 그 트리의 번호
   save:(tree,dare='',visitor='')=>call('save',{tree,dare,visitor}),
   add:(treeKey,moments)=>call('add',{treeKey,moments}),
   take:treeKey=>call('take',{treeKey}),
   list:()=>call('list'),
   // 트리 하나. 번호를 아는 사람은 가입하지 않고 연다.
   tree:treeKey=>call('tree',{treeKey}),
   look:(treeKey,skin)=>call('look',{treeKey,skin}),
   looks:(treeKey,looks)=>call('looks',{treeKey,looks}),
   order:(treeKey,keys)=>call('order',{treeKey,keys}),
   rename:(treeKey,name)=>call('rename',{treeKey,name}),
   remove:(treeKey,momentKey)=>call('remove',{treeKey,momentKey}),
   restore:(treeKey,moment,at)=>call('restore',{treeKey,moment,at}),
   // 순간 하나 고치기: {note, memo, start, hit, end, shape} 가운데 바뀐 것만
   change:(treeKey,momentKey,change)=>call('change',{treeKey,momentKey,change}),
   // 메모 떼기 · 붙이기
   detach:(treeKey,momentKey,memoKey)=>call('detach',{treeKey,momentKey,memoKey}),
   attach:(treeKey,memoKey,momentKey)=>call('attach',{treeKey,memoKey,momentKey}),
   carry:(treeKey,from,to)=>call('carry',{treeKey,from,to}),
   loose:(treeKey,memoKey,text)=>call('loose',{treeKey,memoKey,text}),
   // 댓글과 마음은 트리 번호와 순간 번호를 따른다.
   comment:(treeKey,momentKey,text)=>call('comment',{treeKey,momentKey,text}),
   comments:(treeKey,momentKey)=>call('comments',{treeKey,momentKey}),
   uncomment:id=>call('uncomment',{id}),
   like:(treeKey,momentKey,on)=>call('like',{treeKey,momentKey,on}),
   // 놀이: 도전 한 판을 끝냈다 / 둘이 하는 방
   dared:(treeKey,visitor)=>call('dared',{treeKey,visitor}),
   room:fields=>call('room',fields),
   // 둘러보기: {trees, shelf(대문 트리의 수), follows}. 트리는 주인이 공개한 것만 나온다.
   browse:()=>call('browse'),
   open:(treeKey,on)=>call('open',{treeKey,on}),
   follows:()=>call('follows'),
   follow:(who,on)=>call('follow',{who,on}),
   // 알림: read() 는 모두 읽음
   news:()=>call('news'),
   read:(ids=null)=>call('read',{ids})
 })
})();
