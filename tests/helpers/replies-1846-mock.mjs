import assert from 'node:assert/strict';

export const REPLY_TEXT='새로 단 답글';
export const SHARE_ID='share'+String(1).padStart(20,'0');
export const MOMENT_LIST_ID='m-list-1';
export const SHORTS_ID='m-shorts-1';
export const MOMENT_LIST_TREE={id:SHARE_ID,title:'공개 트리',subject:'가수',moments:[{id:MOMENT_LIST_ID,title:'순간 하나',date:'2026-11-20'}]};
export const SHORTS_ITEMS=[SHORTS_ID,'m-shorts-2'].map((id,index)=>({id,videoId:'vidshorts'+index,shareId:SHARE_ID,treeTitle:'쇼츠 트리',title:'세로 순간 '+(index+1),url:'https://www.youtube.com/shorts/vidshorts'+index,thumbnail:'https://i.ytimg.com/vi/vidshorts'+index+'/oardefault.jpg',note:'',emotion:'설렘',date:'2026-11-20',keywords:[],aiTester:false}));

const commentRow=(id,parentId,body,extra={})=>({id,parentId,body,authorLabel:'기록한 사람',createdAt:'2026-11-20T09:00:00.000Z',edited:false,mine:false,canDelete:!parentId,canEdit:false,isOwner:!parentId,...extra});
const replyComments=prefix=>[
 commentRow(prefix+'-parent','','부모 댓글'),
 commentRow(prefix+'-r1',prefix+'-parent','답글 하나'),
 commentRow(prefix+'-r2',prefix+'-parent','답글 둘'),
 commentRow(prefix+'-r3',prefix+'-parent','답글 셋'),
 commentRow(prefix+'-r4',prefix+'-parent','답글 넷')
];
export const replyState=()=>({comments:{tree:replyComments('tree'),[MOMENT_LIST_ID]:replyComments('list'),[SHORTS_ID]:replyComments('shorts')},posts:[],seq:0,saved:{}});

const card=()=>({
 shareId:SHARE_ID,title:'일반 공개 트리',subject:'가수',summary:'공개 기록',momentCount:1,
 createdAt:'2026-11-20T09:30:00.000Z',publicDisplayName:'비공개 일반 사용자',aiTester:false,
 cover:{title:'첫 순간',type:'photo',url:''},stats:{hearts:3,favorites:1,hearted:false,favored:false,reactions:{heart:3},mine:[]}
});

export async function installReplyRoutes(ctx,base,state){
 const json=(route,status,body)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="360" height="640"><rect width="360" height="640" fill="#241b2f"/><text x="180" y="320" fill="#fff" font-size="30" text-anchor="middle">SHORTS</text></svg>';
 const make=(list,body)=>{
  const row=commentRow('new-'+(++state.seq),body.parentId,body.body,{mine:true,canDelete:true,authorLabel:'나'});
  list.push(row);
  state.posts.push({parentId:body.parentId,body:body.body});
  return row;
 };
 const remove=(list,id)=>{
  const row=list.find(item=>item.id===id);
  if(row){state.saved[id]={body:row.body,authorLabel:row.authorLabel,canDelete:row.canDelete,canEdit:row.canEdit};row.deleted=true;row.body='';row.authorLabel='';row.canDelete=false;row.canEdit=false;}
 };
 const restore=(id)=>{
  for(const list of Object.values(state.comments)){
   const row=list.find(item=>item.id===id);
   if(!row)continue;
   const saved=state.saved[id];
   if(saved)Object.assign(row,{deleted:false,...saved});
   return row;
  }
  return null;
 };
 await ctx.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!==base)return url.hostname==='i.ytimg.com'?route.fulfill({status:200,contentType:'image/svg+xml',body:svg}):route.abort();
  const path=url.pathname,method=route.request().method();
  const body=()=>{try{return route.request().postDataJSON();}catch{return {};}};
  const byId=path.match(/^\/api\/community\/comments\/([^/]+)$/);
  if(byId&&method==='DELETE'){for(const list of Object.values(state.comments))remove(list,byId[1]);return json(route,200,{deleted:true,canRestore:true});}
  const byIdRestore=path.match(/^\/api\/community\/comments\/([^/]+)\/restore$/);
  if(byIdRestore&&method==='POST'){const row=restore(byIdRestore[1]);return row?json(route,200,{comment:row}):json(route,404,{error:{code:'comment_not_found',message:'댓글을 찾을 수 없어요.'}});}
  if(path==='/api/public/moments')return json(route,200,{items:SHORTS_ITEMS,total:SHORTS_ITEMS.length,groups:[]});
  if(path.startsWith('/api/public/shares/'))return json(route,200,{tree:MOMENT_LIST_TREE});
  // #1443 3단계: 트리 카드는 방문하기로 들어간다 — 방문 읽기(트리 아이디 = 공유 아이디). 판 순간은 방문 화면 창에 고른 순간 하나로 보인다.
  if(path===`/api/public/visits/${SHARE_ID}`)return json(route,200,{visit:{shareId:SHARE_ID,view:'book',entryMomentId:MOMENT_LIST_ID,prefs:{}},shelf:[],tree:{...MOMENT_LIST_TREE,openView:'book',coverMomentId:'',coverDesign:'',inbox:false,createdAt:'2026-11-20T00:00:00.000Z',updatedAt:'2026-11-20T00:00:00.000Z',
   moments:MOMENT_LIST_TREE.moments.map(moment=>({parentId:null,note:'',emotion:'설렘',relation:'',url:'',links:[],createdAt:'2026-11-20T00:00:00.000Z',...moment}))}});
  const momentRestore=path.match(/^\/api\/community\/shares\/[^/]+\/moments\/[^/]+\/comments\/([^/]+)\/restore$/);
  if(momentRestore&&method==='POST'){const row=restore(momentRestore[1]);return row?json(route,200,{comment:row}):json(route,404,{error:{code:'comment_not_found',message:'댓글을 찾을 수 없어요.'}});}
  const moment=path.match(/^\/api\/community\/shares\/[^/]+\/moments\/([^/]+)\/comments(?:\/([^/]+))?$/);
  if(moment){
   const list=state.comments[moment[1]];
   if(!list)return json(route,200,{comments:[]});
   if(method==='GET')return json(route,200,{comments:list});
   if(method==='POST')return json(route,201,{comment:make(list,body())});
   if(method==='DELETE'){remove(list,moment[2]);return json(route,200,{deleted:true,canRestore:true});}
  }
  if(/^\/api\/community\/shares\/[^/]+\/moments\/[^/]+$/.test(path))return json(route,200,{hearts:0,aiHearts:0,comments:state.comments[MOMENT_LIST_ID]?.length||0,hearted:false});
  if(/^\/api\/community\/shares\/[^/]+\/stats$/.test(path))return json(route,200,{stats:{hearts:0,favorites:0,comments:5,favored:false,hearted:false,reactions:{heart:0},mine:[]}});
  const treeRestore=path.match(/^\/api\/community\/shares\/[^/]+\/comments\/([^/]+)\/restore$/);
  if(treeRestore&&method==='POST'){const row=restore(treeRestore[1]);return row?json(route,200,{comment:row}):json(route,404,{error:{code:'comment_not_found',message:'댓글을 찾을 수 없어요.'}});}
  const tree=path.match(/^\/api\/community\/shares\/[^/]+\/comments(?:\/([^/]+))?$/);
  if(tree){
   const list=state.comments.tree;
   if(method==='GET')return json(route,200,{comments:list});
   if(method==='POST')return json(route,201,{comment:make(list,body())});
   if(method==='DELETE'){remove(list,tree[1]);return json(route,200,{deleted:true,canRestore:true});}
  }
  if(path==='/api/community/shares')return json(route,200,{ok:true,items:[card()],totalVisible:1,groups:[],groupsAll:[],nextCursor:''});
  if(path.startsWith('/api/'))return json(route,200,{ok:true,items:[]});
  return route.continue();
 });
}
