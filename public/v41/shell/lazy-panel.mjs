// 필요할 때 창 모듈을 불러오는 프록시.

export function loadOnce(load){
  let pending;
  return ()=>pending??=Promise.resolve().then(load).catch(error=>{
    pending=undefined;
    throw error;
  });
}

export function warmOnIntent(button,load){
  const warm=()=>{void load().catch(()=>{});};
  button?.addEventListener?.('pointerenter',warm);
  button?.addEventListener?.('focus',warm);
}

export function lazyPanelStyle(source){
  const template=source?.content?.firstElementChild;
  if(!template)return ()=>{};
  let loaded=false;
  const load=loadOnce(()=>new Promise((resolve,reject)=>{
    const link=template.cloneNode();
    link.onload=()=>{loaded=true;resolve();};
    link.onerror=()=>{
      link.remove();
      reject(new Error(link.href));
    };
    source.after(link);
  }));
  return ()=>loaded?undefined:load();
}

export function lazyProxy(load){
 let promise=null,inst=null;
 const init=()=>promise||(promise=Promise.resolve().then(load).then(x=>(inst=x,x)));
 return new Proxy({},{get(_,key){
  if(key==='__ready')return ()=>!!inst;
  // #1924 59번 2차: 한가할 때 미리 받기 — 모듈을 받고 만들지만 아무 것도 열지 않는다.
  if(key==='__warm')return ()=>init();
  return (...args)=>{if(inst)return inst[key](...args);return init().then(x=>x[key](...args));};
 }});
}

export function createLazyPanel(ctx){
  // #1026 E 2단계(A-06): 창을 열 때만 쓰는 모듈은 그때 받는다. 지연 프록시는 첫 메서드 호출에 모듈을
  // 불러오고 factory를 한 번만 만든 뒤, 이후 호출은 곧바로 실제 객체로 넘긴다(동기 반환도 유지).
  function lazyPanel(load){
   return lazyProxy(load);
  }
  Object.defineProperties(ctx,{
    lazyPanel:{value:lazyPanel}
  });
  return {mount(){

  }};
}

// #1924 59번 2차: 누를 때 불러오는 창 모듈을 한가할 때 미리 받는다(#2128 방식). 첫 누름에서 기다리지 않게 한다.
// 지연 프록시와 같은 load를 쓰므로 모듈을 두 번 받거나 두 번 만들지 않는다. 그리기가 끝난 뒤에 받는다.
export function warmWhenIdle(load,win=globalThis.window){
  // 시험이 미리 받기를 끄고 중요 경로 전송량을 잴 때 쓴다(#1924 59번 2차).
  if(win?.__LT_NO_IDLE_WARM__)return;
  const start=()=>{void Promise.resolve().then(load).catch(()=>{});};
  const schedule=()=>{if(typeof win?.requestIdleCallback==='function')win.requestIdleCallback(start,{timeout:2000});else setTimeout(start,50);};
  if(!win||win.document?.readyState==='complete'||!win.addEventListener)schedule();
  else win.addEventListener('load',schedule,{once:true});
}
