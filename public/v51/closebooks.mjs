// [나만 보기]로 바꿀 때: 그 트리에서 보낸 이야기책과 따로 올린 글을 알린다. 책은 보낼 때 만든 사본이라 서버가 저절로 닫지 않는다.
const BOOKS='/api/v5/story-books';
const send=(path,method='GET')=>fetch(path,{method,credentials:'same-origin',headers:{accept:'application/json'},signal:AbortSignal.timeout(8000)});
// 못 읽은 것은 null 이다(없는 것으로 여기지 않는다).
const list=async(path,name)=>{try{const r=await send(path);const got=r.ok?(await r.json())?.[name]:null;return Array.isArray(got)?got:null}catch{return null}};
const booksOf=async key=>(await list(BOOKS+'?treeId='+encodeURIComponent(key),'books'))?.map(b=>b.bookId)??null;

export async function ties(key){
  const [books,finds,cups,plays]=await Promise.all([
    booksOf(key),
    list('/api/v5/discoveries?scope=mine','discoveries'),
    list('/api/v5/cups?scope=mine','cups'),
    list('/api/v5/plays?limit=50&treeId='+encodeURIComponent(key),'plays')
  ]);
  const posts=!!(finds?.some(x=>x.treeId===key&&x.visibility!=='private')
    ||cups?.some(x=>x.visibility!=='private'&&x.candidates?.some(c=>c.treeId===key))
    ||plays?.some(x=>x.treeId===key&&x.visibility==='public'));
  return {books,posts}
}

// 그만두면 null, 확인하면 함께 닫을 책 번호.
export async function ask({books,posts}){
  const more=LT.el('div','askMore');
  let box=null;
  if(books===null)more.append(LT.el('p','',T('cr_f_booksMaybe')),LT.button('line',T('sb_sentGo'),()=>{$('ask').close();void Storybook.sent()}));
  else if(books.length){
    const row=LT.el('label');
    box=document.createElement('input');box.type='checkbox';
    row.append(box,LT.el('span','',T('closeBooksToo')));
    more.append(LT.el('p','',T('cr_f_books',books.length)),row);
    // 여러 트리를 엮은 책은 첫 트리의 것으로 세어진다. 닫으면 다른 트리의 순간도 함께 닫힌다.
    if(Store.trees.length>1)more.append(LT.el('p','',T('closeBooksMulti')))
  }
  if(posts)more.append(LT.el('p','',T('closeBooksPosts')));
  const ok=await LT.ask(T('treeCloseLinksAsk'),{okLabel:T('onlyMe'),cancelLabel:T('cancel'),more:more.childElementCount?more:null});
  return ok?{books:box?.checked?books:[]}:null
}

// 하나씩 닫고 남은 권수를 돌려준다. 답만 못 받았을 수 있어, 실패가 있으면 목록을 다시 읽어 센다.
export async function close(key,ids){
  let failed=0;
  for(const id of ids){
    try{const r=await send(BOOKS+'/'+encodeURIComponent(id),'DELETE');if(!r.ok&&r.status!==404)failed++}
    catch{failed++}
  }
  if(!failed)return 0;
  const left=await booksOf(key);
  return left?ids.filter(id=>left.includes(id)).length:failed
}
