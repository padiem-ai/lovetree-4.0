// 프레임 안의 겹과 무대 상태 감시.


export function createFrameSheet(ctx){
  let sheetObservers;
  let syncCurrentSheet=()=>{};
  let mediaCheckFrame = 0;

  function protectMediaFromFab() {
    if (mediaCheckFrame) return;
    mediaCheckFrame = requestAnimationFrame(() => {
      mediaCheckFrame = 0;
      const frame = document.querySelector('#view:not([hidden])');
      const child = frame?.contentDocument;
      const body = document.body;
      const screen = child?.documentElement?.dataset.v41Screen;
      let overlap = false;
      if (['board', 'shelf', 'book'].includes(screen) && body.classList.contains('lt-fab-ok') &&
          matchMedia('(max-width:780px)').matches) {
        const button = document.getElementById('mobile-add').getBoundingClientRect();
        const view = frame.getBoundingClientRect();
        const style = getComputedStyle(frame);
        const x = view.left + frame.clientLeft + parseFloat(style.paddingLeft);
        const y = view.top + frame.clientTop + parseFloat(style.paddingTop);
        const win = child.defaultView;
        const left = Math.max(0, button.left - x), right = Math.min(win.innerWidth, button.right - x);
        const top = Math.max(0, button.top - y), bottom = Math.min(win.innerHeight, button.bottom - y);
        if (right > left && bottom > top) {
          overlap = [...child.querySelectorAll('video,iframe.yt-frame,iframe.lt-yt-frame,.yt-play,.lt-yt-preview')].some(media => {
            const box = media.getBoundingClientRect();
            return box.width > 0 && box.height > 0 && box.left < right && box.right > left &&
              box.top < bottom && box.bottom > top && win.getComputedStyle(media).visibility !== 'hidden';
          });
        }
      }
      // #1919 2(2차): 휴대폰 보드 카드의 '앞으로·뒤로' 단추 위에 ＋가 떠 오면 ＋가 비켜 단추를 누를 수 있게 한다(영상 위와 같은 길).
      // #2140: 서재의 책 카드도 누를 수 있는 단추라 ＋가 카드(이름 포함) 위에 뜨면 비켜야 한다.
      let control = false;
      if ((screen === 'board' || screen === 'shelf') && body.classList.contains('lt-fab-ok') && matchMedia('(max-width:780px)').matches) {
        const fab = document.getElementById('mobile-add').getBoundingClientRect();
        const frameBox = frame.getBoundingClientRect();
        const frameStyle = getComputedStyle(frame);
        const ox = frameBox.left + frame.clientLeft + parseFloat(frameStyle.paddingLeft);
        const oy = frameBox.top + frame.clientTop + parseFloat(frameStyle.paddingTop);
        const fabBox = { left: fab.left - ox, right: fab.right - ox, top: fab.top - oy, bottom: fab.bottom - oy };
        const vpEl = child.getElementById('viewport');
        const vpBox = vpEl ? vpEl.getBoundingClientRect() : null;
        const hitBox = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
        const fabTargets = screen === 'board'
          ? '#cardLayer .card .orderBtn'
          : '#shelfRail .book-card';
        control = [...child.querySelectorAll(fabTargets)].some(el => {
          const box = el.getBoundingClientRect();
          if (!box.width || !box.height || (vpBox && !hitBox(box, vpBox)) || !hitBox(box, fabBox)) return false;
          const style = child.defaultView.getComputedStyle(el);
          return style.visibility === 'visible' && style.pointerEvents !== 'none';
        });
      }
      body.classList.toggle('lt-fab-over-media', overlap);
      body.classList.toggle('lt-fab-over-control', control);
    });
  }
  function watchFrameSheet(frame){
    const d=frame.contentDocument;if(!d)return;
    const old=sheetObservers.get(frame);if(old){old.disconnect();sheetObservers.delete(frame);}
    const roots=new WeakSet(),layers=new WeakSet();
    const observer=new MutationObserver(records=>{
      for(const record of records)for(const node of record.addedNodes)observeTree(node);
      sync();
    });
    const observeTree=root=>{
      if(!root||![1,9,11].includes(root.nodeType))return;
      if(root.nodeType===9||root.nodeType===11){
        if(!roots.has(root)){roots.add(root);observer.observe(root,{childList:true,subtree:true});}
      }
      const nodes=[...(root.nodeType===1?[root]:[]),...root.querySelectorAll('*')];
      for(const el of nodes){
        if((el.matches('.detail,#detailSide')||el.tagName==='DIALOG')&&!layers.has(el)){
          layers.add(el);observer.observe(el,{attributes:true,attributeFilter:el.tagName==='DIALOG'?['open']:['class','hidden']});
        }
        if(el.shadowRoot)observeTree(el.shadowRoot);
      }
    };
    const hasOpenLayer=root=>{
      if(root.querySelector('dialog[open],.detail.open,#detailSide:not([hidden])'))return true;
      for(const el of root.querySelectorAll('*'))if(el.shadowRoot&&hasOpenLayer(el.shadowRoot))return true;
      return false;
    };
    const hasOpenDialog=root=>{
      if(root.querySelector('dialog[open]'))return true;
      for(const el of root.querySelectorAll('*'))if(el.shadowRoot&&hasOpenDialog(el.shadowRoot))return true;
      return false;
    };
    // 순간 목록 창만 별도로 알아채 휴대폰 머리줄 위의 빈 띠를 덮는다.
    const hasIndexDialog=root=>{
      if(root.querySelector('dialog[open] .index-list'))return true;
      for(const el of root.querySelectorAll('*'))if(el.shadowRoot&&hasIndexDialog(el.shadowRoot))return true;
      return false;
    };
    // 지금 보이는 장(#view)의 창 상태만 반영한다 — 옛 장이 about:blank로 바뀌어도 상태가 흔들리지 않는다.
    const sync=()=>{const cur=[...document.querySelectorAll('iframe')].find(f=>f.id==='view');
      const doc=cur&&cur.contentDocument;
      const dialogOpen=!!doc&&hasOpenDialog(doc);
      document.body.classList.toggle('lt-sheet-open',!!doc&&hasOpenLayer(doc));
      document.body.classList.toggle('lt-frame-dialog-open',dialogOpen);
      document.body.classList.toggle('lt-moment-index-open',!!doc&&hasIndexDialog(doc));
      document.body.classList.toggle('lt-layer-open',!!doc&&doc.documentElement.dataset.ltLayerOpen==='1');
      document.body.classList.toggle('lt-book-lightbox-open',!!doc&&!!doc.querySelector('.lt-lightbox'));
      protectMediaFromFab();
    };
    // 장 안의 대화창이 열리고 닫힐 때(view-a11y의 DIALOGS)도 다시 맞춘다 — 떠 있는 ＋ 단추를 숨긴다.
    d.addEventListener('lt:layer-state', sync);
    d.addEventListener('scroll', protectMediaFromFab, {capture:true, passive:true});
    if (d.documentElement?.dataset.v41Screen === 'board') {
      // 순서 단추는 카드에 포인터나 초점이 갈 때 누를 수 있게 바뀐다.
      for (const event of ['pointerover', 'pointerout', 'focusin', 'focusout']) {
        d.addEventListener(event, protectMediaFromFab, { passive: true });
      }
    }
    d.addEventListener('load', protectMediaFromFab, true);
    d.addEventListener('loadedmetadata', protectMediaFromFab, true);
    d.defaultView?.addEventListener('resize', protectMediaFromFab);
    observeTree(d);
    syncCurrentSheet=sync;
    sheetObservers.set(frame,observer);
    sync();
  }
  Object.defineProperties(ctx,{
    watchFrameSheet:{value:watchFrameSheet},
    syncFrameSheet:{value:()=>syncCurrentSheet()}
  });
  return {mount(){
    // 화면 안의 상세 판과 순간 목록 같은 창을 셸이 알아채 body.lt-sheet-open에 옮긴다 —
    // 아래 고정 요소는 창이 열려 있는 동안 숨고 닫으면 돌아온다(shell.css).
    sheetObservers=new Map();
  }};
}
