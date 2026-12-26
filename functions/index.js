// 어느 주소로 들어와도 루트(/)는 4.1 앱 문서를 serve 한다. 예전에는 pages.dev 루트에 4.0을 남겨 두었지만,
// 사용자가 pages.dev로 들어와 옛 화면을 보는 일이 생겨 4.1로 하나로 맞춘다(대표 결정 2026-11-23).
// #541: 운영 주소 밖(*.pages.dev 등)은 검색 제외. 운영 주소도 검색을 열기 전(SEARCH_OPEN=false)에는 noindex.
import { isSearchOpenHost } from './_lib/search-meta.mjs';

// #3115: 판 고르기에서 직접 고른 판(lt72.ver)을 이 브라우저에 기억한다. 첫 주소('/')로 들어오면 그 판을 연다.
// 저장이 막힌 브라우저(localStorage 오류)에서는 지금처럼 4.1 을 그대로 연다. /v5/ · /v51/ 은 다시 '/'로 보내지 않는다.
// #, 즉 공유·방문·설정·사람 주소와 lang 말고 다른 ? 값이 있으면 옮기지 않는다(/t/<번호> → /#share/… 가 4.1 에서 열린다).
// 4.1 에서 로그인하고 '/'로 돌아온 경우(lt72.login41 표식)도 4.1 에서 하던 화면을 이어 간다.
// 고른 판이 없는 사람이 첫 주소('/')에서 보는 판. 되돌리려면 '41' 로 바꾼다.
// 5.1 은 한국어만 다 갖춰서, 다른 언어를 쓰는 사람은 4.1 을 그대로 연다.
export const DEFAULT_EDITION = '51';
export const rootVersionScript = (edition = DEFAULT_EDITION) => '<script>(function(){try{'
 +'if(location.hash)return;'
 +'var q=new URLSearchParams(location.search);for(var k of q.keys())if(k!=="lang")return;'
 +'var back=false;try{back=sessionStorage.getItem("lt72.login41")==="1";if(back)sessionStorage.removeItem("lt72.login41")}catch(e){}'
 +'if(back)return;'
 +'var v=localStorage.getItem("lt72.ver");if(v==="41")return;'
 +'if(v!=="5"&&v!=="51"){if("'+edition+'"!=="51")return;'
 +'var l=q.get("lang")||sessionStorage.getItem("lt72.lang")||localStorage.getItem("lt72.lang")||localStorage.getItem("lt41.lang")||navigator.language||"";'
 +'if(l.slice(0,2).toLowerCase()!=="ko")return;v="51"}'
 +'location.replace("/v"+v+"/"+location.search)'
 +'}catch(e){}})()</script>';

export async function onRequest({request,next,env}) {
 const url=new URL(request.url);
 if(url.pathname==='/'&&request.method==='GET'){
  const asset=new URL('/v41/',url.origin);
  const response=await env.ASSETS.fetch(new Request(asset,request));
  if(!response.ok)return response;
  let html=await response.text();
  // #1054: 네 개만 고치던 글자 바꾸기를 없애고 문서 자체에 기준 주소를 둔다.
  // 주소는 그대로 '/'에 있으므로 공유 카드(absolute canonical·og:url)와 검색 제외 헤더가 그대로 동작한다.
  if(!/<base\s/i.test(html))html=html.replace(/<head([^>]*)>/i,(tag)=>`${tag}<base href="/v41/">`);
  if(!html.includes('lt72.ver'))html=/<base\s[^>]*>/i.test(html)
   ?html.replace(/<base\s[^>]*>/i,(tag)=>tag+rootVersionScript())
   :html.replace(/<head([^>]*)>/i,(tag)=>tag+rootVersionScript());
  const headers=new Headers(response.headers);headers.delete('content-length');headers.set('cache-control','no-store');
  if(!isSearchOpenHost(url.hostname))headers.set('x-robots-tag','noindex');
  return new Response(html,{status:response.status,headers});
 }
 return next();
}
