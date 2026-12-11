// Small-screen access to existing board/map selection and reader actions.
window.LTMobileMoments=({moments,selected,onSelect,onOpen,openLabel,titleForMoment=m=>m.title,tone='light'})=>{
 const txTxt=(key,fallback)=>{const s=globalThis.LT41_I18N?.t?.(key);return s&&s!==key?s:fallback;};
 const root=document.createElement('nav');root.className='lt-moment-picker';root.dataset.tone=tone;
 const label=document.createElement('label'),caption=document.createElement('span'),select=document.createElement('select'),open=document.createElement('button');
 const paintTexts=()=>{root.setAttribute('aria-label',txTxt('map.pickerAria','순간 탐색'));caption.textContent=txTxt('map.pickerCaption','선택한 순간');select.setAttribute('aria-label',txTxt('map.pickerSelectAria','순간 선택'));open.textContent=txTxt('map.openBookShort',openLabel);};
 paintTexts();
 // #1871: 이 고르기 줄은 좁은 화면(699px 이하)에서만 보인다. 넓은 화면에서는 순간마다 option을 만들지 않고
 // (순간 3,000개면 첫 그림 전에 0.1초가 넘게 든다), 화면이 좁아질 때 만든다. 그사이 고른 순간은 기억해 둔다.
 const narrow=typeof window.matchMedia==='function'?window.matchMedia('(max-width:699px)'):null;
 let built=false,wanted=selected;
 const renderOptions=()=>{const current=built?select.value:(wanted||'');built=true;select.replaceChildren();moments.forEach((m,i)=>{const option=document.createElement('option');option.value=m.id;option.textContent=`${i+1}. ${titleForMoment(m)}`;select.append(option);});select.value=moments.some(m=>m.id===current)?current:(selected||moments[0]?.id||'');};
 const ensureOptions=()=>{if(!built&&(!narrow||narrow.matches))renderOptions();};
 ensureOptions();narrow?.addEventListener?.('change',ensureOptions);select.onchange=()=>onSelect(select.value);
 open.type='button';open.onclick=()=>onOpen(select.value,open);
 addEventListener('load',()=>{paintTexts();globalThis.LT41_I18N?.onLangChange?.(paintTexts);},{once:true});
 label.append(caption,select);root.append(label,open);document.querySelector('.app')?.append(root);
 const style=document.createElement('style');style.textContent=`
 .lt-moment-picker{display:none}
 @media(max-width:699px){.lt-moment-picker{position:absolute;display:flex;align-items:flex-end;gap:8px;left:8px;right:8px;top:64px;z-index:43;padding:8px;border:1px solid #ded7e0;border-radius:14px;background:rgba(255,255,255,.96);color:#302a35;box-shadow:0 6px 24px #21142412}.lt-moment-picker label{display:block;flex:1;min-width:0}.lt-moment-picker label>span{display:block;font-size:11px;margin-bottom:4px}.lt-moment-picker select{width:100%;min-width:0;height:44px;font:inherit;font-size:14px;border:1px solid #d7cbdc;border-radius:9px;background:#fff;color:#302a35;padding:0 7px}.lt-moment-picker button{min-height:44px;min-width:88px;border:0;border-radius:9px;background:#65446f;color:#fff;font:inherit;font-size:13px;padding:0 10px}.lt-moment-picker[data-tone=dark]{background:rgba(33,22,41,.96);border-color:#6a526c;color:#f6eaf5}.lt-moment-picker select:focus-visible,.lt-moment-picker button:focus-visible{outline:3px solid #ae79c7;outline-offset:2px}}`;
 document.head.append(style);
 return {select:id=>{if(!moments.some(m=>m.id===id))return;wanted=id;if(built)select.value=id;},refresh:()=>{if(built)renderOptions();else ensureOptions();}};
};
