// #3063: 놀이의 공유 그림 — 놀이마다 다른 그림 카드. 그림과 수치는 디자인 자료(v7.3 limone/art/keeper.js) 그대로다.
// 영상이나 인물 사진, 회원 이름은 쓰지 않는다. 글자는 놀이 이름과 로고뿐이다.
const BOX=[
 {idx:3,key:'laugh',hex:'#ffdbad',ink:'#783512',tone:'#ff8c40',ids:['laugh','men','woni','deny']},
 {idx:6,key:'rewind',hex:'#cedffd',ink:'#203966',tone:'#698cda',ids:['jk','san','back','then','past','person']},
 {idx:2,key:'sleep',hex:'#e3dbff',ink:'#473176',tone:'#9574db',ids:['binge','yeo','one']},
 {idx:4,key:'glasses',hex:'#ddefa1',ink:'#354711',tone:'#9abb39',ids:['suga','v','jimin','six']},
 {idx:5,key:'phones',hex:'#bfece7',ink:'#154644',tone:'#3bb5a9',ids:['talk','yeotalk','meet']},
 {idx:0,key:'wave',hex:'#ffeb97',ink:'#64410a',tone:'#eeb527',ids:['counter','duo','duel','relay','stop','gather','plant']},
 {idx:1,key:'heart',hex:'#ffd4d7',ink:'#7b263e',tone:'#f06788',ids:['whothis','first','faces','cup','kin']}
];
const SCENE=['cup','kin','yeo','stop'];
let ready=null;
export async function draw(play,title,vertical=false){
 const box=BOX.find(b=>b.ids.includes(play));if(!box)return null;
 await Promise.race([document.fonts.load('900 60px "Pretendard Variable"',title).catch(()=>{}),new Promise(r=>setTimeout(r,5000))]);
 if(!ready)ready=limoneArt().catch(e=>{ready=null;throw e});
 const card=await ready;
 return play==='whothis'?card.ask(title,vertical):card({...box,scene:SCENE.includes(play)?play:''},vertical,title)
}
export const limoneArt=async()=>{
 const pic={}, bounds={wave:[41,3,301,315],heart:[46,13,293,329],sleep:[25,25,341,334],laugh:[10,8,294,325],glasses:[33,4,293,314],phones:[24,2,337,331],rewind:[64,18,296,332]};
 const png=async (src)=>{const im=new Image();im.src=src;await im.decode();return im};
 await Promise.all(Object.keys(bounds).filter(key=>key!=='rewind').map(async key=>pic[key]=await png('/v5/lemon/'+key+'.png')));
 const mark=await png('/v5/limone/assets/mark.svg'),tape=await png('/v5/lemon/rewind-big.png');
 const PI=Math.PI,white='#fffefa',black='#252130';
 let c,t;
 function panel(w,h){c=document.createElement('canvas');c.width=w;c.height=h;t=c.getContext('2d');t.imageSmoothingQuality='high';return c}
 function mix(a,b,u){return '#'+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-u)+parseInt(b.slice(i,i+2),16)*u).toString(16).padStart(2,'0')).join('')}
 function stops(g,A){A.forEach((col,i)=>Array.isArray(col)?g.addColorStop(...col):g.addColorStop(i/(A.length-1),col));return g}
 function grad(y,h,...cols){return stops(t.createLinearGradient(0,y,0,y+h),cols)}
 function light(x,y,r,...cols){return stops(t.createRadialGradient(x,y,0,x,y,r),cols)}
 function go(x,y,deg,s,draw){t.save();t.translate(x,y);t.rotate(PI*deg/180);t.scale(s,s);draw();t.restore()}
 function shade(cl,b,y,draw){t.save();t.shadowColor=cl;t.shadowBlur=b;t.shadowOffsetY=y;draw();t.restore()}
 function fill(path,color,edge,w=1){if(color){t.fillStyle=color;t.fill(path)}if(edge){t.lineWidth=w;t.lineCap=t.lineJoin='round';t.strokeStyle=edge;t.stroke(path)}}
 function rect(x,y,w,h,r,col,stroke,sw){const p=new Path2D();p.roundRect(x,y,w,h,r);fill(p,col,stroke,sw)}
 function oval(x,y,rx,ry,col,stroke,sw){const p=new Path2D();p.ellipse(x,y,rx,ry,0,0,PI*2);fill(p,col,stroke,sw)}
 function dot(x,y,r,col,edge,w){oval(x,y,r,r,col,edge,w)}
 function path(d,col,stroke,sw){fill(new Path2D(d),col,stroke,sw)}
 function star(x,y,r,col='#fff',deg=0){go(x,y,deg,r/50,()=>path('M0 -50 Q4 -4 42 0 Q4 5 0 50 Q-5 4 -42 0 Q-5 -5 0 -50Z',col))}
 function heart(x,y,r,col,angle=0){go(x,y,angle,r/50,()=>path('M0 43 C-14 34 -56 9 -48 -20 C-43 -41 -18 -48 0 -28 C18 -48 42 -41 48 -20 C56 9 14 34 0 43Z',col))}
 function play(x,y,r,col,back=false){go(x,y,back?180:0,r/40,()=>path('M-23 -31Q-23 -46 -10 -38L37 -8Q47 0 37 8L-10 38Q-23 46 -23 31Z',col))}
 function moon(x,y,r,col,angle=-10){go(x,y,angle,r/48,()=>path('M9 -46C-9 -17 9 14 42 10A46 46 0 1 1 9 -46Z',col))}
 function text(msg,x,y,px,w,col,weight=875,align='center'){
   t.save();t.textAlign=align;t.textBaseline='alphabetic';let m,sz=px;
   do{t.font=weight+' '+sz+'px "Pretendard Variable","Malgun Gothic",sans-serif';t.wordSpacing=(.045*sz)+'px';t.letterSpacing=(-.036*sz)+'px';m=t.measureText(msg);if(m.width<=w)break;sz--}while(sz>18)
   const yy=y+(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2;t.fillStyle=col;t.fillText(msg,x,yy);t.restore();return{size:sz,width:m.width}
 }
 function buddy(d,x,y,h,a=0,sh=true){
   const key=d.key,isT=key==='rewind',im=isT?tape:pic[key];
   const [l,top,r,b]=isT?[105.5,25.7,562.7,647.5]:bounds[key],s=h/(b-top);
   go(x,y,a,1,()=>{const draw=()=>t.drawImage(im,-(l+r)*s/2,-(b+top)*s/2,im.width*s,im.height*s);
     if(sh)shade(d.ink+'44',Math.round(h*.052),Math.round(h*.045),draw);else draw()});
 }
 function symbol(i,x,y,r,col,angle=0){
  go(x,y,angle,r/42,()=>{
   switch(i){
    case 3:path('M-40 -25L-14 -14L-36 -5M40 -25L14 -14L36 -5M-26 10Q0 46 26 10',null,col,9);break;
    case 6:play(14,0,26,col,true);play(-17,0,26,col,true);break;
    case 2:moon(0,0,37,col);star(22,-22,15,col);break;
    case 4: path('M-35 1L-12 25L35 -27',null,col,14);break;
    case 5: rect(-40,-31,80,54,21,col);path('M-23 11L-25 37L4 19Z',col);for(let j=-1;j<=1;j++)dot(18*j,-4,4.7,white);break;
    case 0:path('M-34 0H34M0 -34V34',null,col,13);break;
    case 1:heart(0,0,41,col)
   }
  })
 }
 // 놀이별 첫 장면. 영상이나 인물 사진은 쓰지 않는다.
 function theatre(d){
  const i=d.idx,ink=d.ink,hi=d.tone,base=d.hex,cream='#fffbec',sun='#ffdb49';
  const soft=(x,y,w,h,deg,back,cb)=>go(x,y,deg,1,()=>{
    shade(ink+'39',23,14,()=>rect(-w/2,-h/2,w,h,Math.min(h*.22,38),back));
    rect(-w/2+2,-h/2+2,w-4,h-4,Math.min(h*.22,38),null,'#ffffffc9',4);cb()});
  const player=(x,y,w,a,color,s,night=false)=>soft(x,y,w,w*.68,a,white,()=>{
    const r=w*.45;rect(-r,-w*.29,r*2,w*.58,w*.09,grad(-w*.29,.58*w,color,mix(color,night?'#100e32':'#532850',.28)));
    if(s===null){dot(0,0,w*.124,'#ffffffdb');play(-1,0,w*.063,ink)}
    else symbol(s,0,0,w*.14,cream)
  });
  const trace=(d,width,col)=>path(d,null,col,width);
  if(d.scene){
const line=(s,col,w)=>path(s,null,col,w);
 const pink='#f14d77',vio='#6554af';
 if(d.scene==='cup'){
 soft(-112,30,190,265,-15,white,()=>{rect(-82,-119,164,238,27,grad(-110,240,'#b9dbff','#8780ce'));dot(0,-4,43,white);play(-3,-4,23,vio)});
 soft(76,40,231,310,9,white,()=>{rect(-104,-143,208,286,28,grad(-143,286,'#ffb6a1','#f45482'));heart(0,-17,59,white);dot(0,113,44,white);dot(0,113,34,'#56253e');symbol(4,0,113,23,white)});
 buddy(d,129,-108,192,9);star(-207,-130,30,pink);star(-162,-165,15,white);
 line('M-49 -131l-27 -39 M-25 -143l-6 -54 M-2 -143l17 -35',pink,10);
 }else if(d.scene==='kin'){
 soft(0,3,410,236,0,white,()=>{
 rect(-191,-104,382,208,27,grad(-104,208,'#534074','#8074be'));
 for(let j=-14;j<15;j++){const h=10+Math.sin(j*1.45)**2*32;rect(j*12-3,10-h/2,6,h,3,'#ffffff65')}
 line('M-160 54H160','#ffffff80',6);dot(0,54,14,white);
 });
 const person=(x,s,col)=>{shade('#4b244328',15,9,()=>dot(x,148,51,white));dot(x,148,43,col);dot(x,137,14,white);path('M'+(x-27)+' 172q27 -49 54 0q-27 23 -54 0',white);line('M'+x+' 106Q'+x+' 57 0 57',white,17);line('M'+x+' 106Q'+x+' 57 0 57',col,10)};
 person(-163,1,'#358ac9');person(163,-1,pink);
 shade('#4a13374a',14,6,()=>path('M0 59C-12 37 -68 4 -68 -37A68 68 0 0 1 68 -37C68 4 12 37 0 59Z',pink,white,8));heart(0,-36,40,white);
 buddy(d,130,-111,193,8);heart(-151,-145,28,pink,-18);star(-99,-177,18,white);
 }else if(d.scene==='yeo'){
 soft(0,22,440,245,-5,white,()=>{
 let g=stops(t.createLinearGradient(-207,0,207,0),['#ffcd70','#fa9190','#9b73cc','#393179','#211e52']);
 rect(-207,-109,414,218,26,g);
 path('M-207 61Q-152 10 -84 50T40 58T207 26V82Q207 109 180 109H-180Q-207 109 -207 82Z','#52368088');
 path('M-207 65Q-127 107 -32 70T100 63T207 43V82Q207 109 180 109H-180Q-207 109 -207 82Z','#423063aa');
 t.setLineDash([6,14]);line('M-130 20Q-16 -125 139 -12',white,5);t.setLineDash([]);
 for(let i=0;i<8;i++)go(-136,18,i*45,1,()=>rect(-4,-59,8,15,4,white));dot(-136,18,34,'#fff5a1',white,4);
 moon(141,-6,46,'#ffdf78');star(168,-36,13,white);heart(-4,-39,29,'#ff476d');heart(-4,-39,20,white);
 });buddy(d,74,106,198,7);heart(-83,142,25,'#ff7c9c',-17);star(-141,-146,24,'#ffe482');star(174,-169,16,white);
 }else{
 soft(-12,0,423,282,-6,white,()=>{
 rect(-199,-128,398,256,27,grad(-128,256,'#8bbcf9','#5651a3'));
 path('M-199 45L-97 -38L0 29L93 -29L199 39V99Q199 128 170 128H-173Q-199 128 -199 99Z','#38306c88');
 dot(-84,-19,46,white);play(-88,-19,24,'#51488e');
 line('M-163 81H162','#ffffff80',10);line('M-163 81H7','#ffdd47',10);dot(7,81,17,'#ffd238',white,6);
 });
 buddy(d,123,-105,201,9);
 go(7,78,-22,1,()=>{dot(0,0,51,null,'#ffdf45',9);
 shade('#46284a38',10,6,()=>path('M-18 56V1C-18 -23 18 -23 18 1V39Q36 22 51 42Q70 32 82 55Q111 47 111 83L100 137Q91 162 55 162H23Q-3 161 -24 133L-65 79Q-73 55 -51 54Q-40 50 -18 76Z',white,'#462f47',9))});
 line('M-48 24L-72 2 M0 4V-29 M-66 67L-100 64','#ffda34',10);star(-187,-161,23,'#ffa820')
 }
   return
  }
  if(i===3){
    // 표정이 바뀌는 웃참 카드와 두 선택
    soft(-24,10,398,386,-9,'#ff9654',()=>{});
    soft(6,2,417,398,6,'#fff8e9',()=>{
     rect(-190,-181,380,286,25,grad(-180,290,'#ffeacf','#ffd398'));
     dot(0,-38,103,'#322033');
     dot(0,-38,94,grad(-130,200,'#fff57c','#ffd432'));
     dot(-55,-4,15,'#f48957');dot(55,-4,15,'#f48957');
     dot(-34,-58,10,'#342536');dot(34,-58,10,'#342536');
     trace('M-39 -15 Q-25 -34 -8 -16 T30 -16',10,'#342536');
     for(const n of [-1,1]){rect(n<0?-185:8,122,177,57,25,n<0?'#eee5df':'#292330');
      go(n*96,150,0,.46,()=>{if(n===1)symbol(3,0,0,44,cream);else path('M-27 -8h2M24 -8h2M-12 17h24',null,ink,14)})}
    });
    buddy(d,153,-123,258,-10);
    star(-203,-187,35,'#ff7945',9);star(211,167,24,white,8);
    trace('M-215 -69l-36 -20 M-223 -44l-45 0',10,ink)
  }
  if(i===6){
    // 지난 장면으로 돌아가는 시간 띠
    go(0,-36,-11,1,()=>{
     const track='M-258 83 Q-250 151 -153 155 L130 155 Q236 155 236 42 L236 -63 Q236 -138 153 -138 L-135 -138';
     trace(track,78,'#fbf6df');trace(track,62,'#334b76');
     t.save();t.setLineDash([11,13]);t.strokeStyle='#e4ecff';t.lineCap='butt';t.lineWidth=49;t.stroke(new Path2D(track));t.restore();trace(track,31,'#334b76');
     for(const x of [-198,-146,-94])play(x,-138,29,'#f0783c',true);
     for(const x of [-131,-23,85])dot(x,155,12,white,ink,5);
     dot(85,155,20,'#ffbc56',white,6)
    });
    go(-145,-33,-17,.85,()=>{
     soft(0,-4,204,165,0,cream,()=>{rect(-87,-72,174,117,12,grad(-80,150,'#978bd6','#f2b597'));moon(40,-31,22,cream);
     path('M-86 21l44 -43 36 34 24 -18 53 51H-86Z','#64579a');});
    });
    buddy(d,30,12,367,6);star(-189,90,23,white,-5);star(136,-186,23,'#fff186',-6);star(208,162,19,'#4665ab',7)
  }
  if(i===2){
    // 첫 장면과 다음 화
    moon(-155,-157,61,'#ffe696',-12);star(-94,-213,19,'#fff5cb',8);star(208,-86,37,'#ffdb50',-8);
    player(-64,41,305,-17,'#635dce',2,true);player(65,36,305,15,'#ac92ec',2,true);
    soft(0,72,354,239,-2,cream,()=>{
     rect(-160,-104,320,205,23,grad(-98,196,'#2c2563','#a286d5'));moon(-98,-50,27,'#ffe681');star(96,-44,14,white);
     path('M-159 50Q-100 2 -36 49T159 43V80Q159 100 139 100H-138Q-159 100 -159 80Z','#61599a');
     dot(0,0,39,'#ffffffee');play(0,0,20,'#514495');
     rect(-128,70,256,6,3,'#c9b8ed');rect(-128,70,140,6,3,'#ffe77b');dot(12,73,8,white)
    });
    buddy(d,40,-106,282,11);star(-201,-48,21,white);star(162,205,15,'#fff1a6')
  }
  if(i===4){
    // 여섯 순간의 답안지
    soft(3,15,434,393,-10,'#8ebb4d',()=>{});
    soft(-8,22,453,402,5,white,()=>{
     for(let j=0;j<6;j++){
      const x=(j%3-1)*134,y=j<3?-88:68;
      rect(x-61,y-71,122,141,21,['#fed7a0','#d2e6ff','#ffe5a9','#e6dbfc','#ffe0e5','#dff29e'][j]);
      const ico=[3,6,0,2,1,4][j],color=['#be5925','#587fcf','#b78120','#9673d4','#db6185','#5a8222'][j];
      symbol(ico,x,y,37,color,j===5?-7:0);if(j===5)rect(x-61,y-71,122,141,21,null,'#739032',6)
     }
    });
    buddy(d,125,-125,263,11);star(-244,92,29,white);star(243,89,25,'#99b943')
  }
  if(i===5){
    // 장면으로 주고받는 두 말풍선
    go(-90,-81,-10,1,()=>{
     shade('#07495c30',20,10,()=>rect(-164,-104,309,210,56,'#1c797d'));
     path('M-61 74Q-94 135 -137 135Q-110 103 -128 55Z','#1c797d');
     dot(-15,0,54,'#f3fffe');play(-16,0,24,'#207e83')
    });
    go(76,67,8,1,()=>{
     shade('#07495c31',22,13,()=>rect(-152,-95,324,196,56,white));
     path('M75 75Q95 128 150 130Q125 109 136 52Z',white);
     for(let j=0;j<3;j++)heart(-75+j*86,0,31,['#ffb5bc','#ff8095','#ff5478'][j])
    });
    buddy(d,148,-128,226,13);go(-156,114,-10,1,()=>{dot(0,0,65,white);symbol(5,0,0,45,'#349c94')});
    star(253,6,23,white,9);star(53,194,28,'#20a6a5',5)
  }
  if(i===0){
    player(-88,-38,314,-17,'#95aee4',null);
    player(85,48,313,12,'#fba58e',null);
    go(-164,143,-11,1,()=>{dot(0,0,61,'#322631',white,7);symbol(0,0,0,40,'#ffdd48')});
    buddy(d,110,-103,262,6);
    trace('M-78 176Q62 239 180 179M122 174L184 176L160 225',11,ink);star(-58,-203,25,white);star(232,8,21,white)
  }
  if(i===1){
    // 첫눈 · 지구 위 함께 멈춘 두 지점
    go(-17,36,-13,1,()=>{
     const r=188;
     shade('#8b275840',28,19,()=>dot(0,0,r,light(-86,-121,322,'#c5eaff','#8fc5f0','#608bd0')));
     t.save();t.beginPath();t.arc(0,0,r,0,PI*2);t.clip();
     path('M-195 -135L-126 -161 -86 -146 -89 -108 -46 -79 -69 -45 -95 -43 -122 -6 -102 12 -53 15 -32 42 -6 68 -36 91 -52 137 -83 154 -75 104 -100 62 -127 38 -117 13 -146 -9 -195 -31Z','#b1e9ca');
     path('M-8 -154L78 -189 211 -109 190 -67 134 -58 109 -26 90 -53 42 -49 79 5 61 29 31 101 12 114 -3 76 -8 42 -46 36 -56 7 -33 -28 4 -26 17 -41 -19 -60 8 -104Z M119 71L155 40 193 63 171 105 129 124 97 93Z','#b1e9ca');
     for(const v of [67,136,187])oval(0,0,v,r,null,'#ffffff70',2);for(const y of [-106,-50,11,83])oval(0,y,r+3,24,null,'#ffffff66',1.6);t.restore();
     dot(0,0,r,null,'#fffefd',6);
     trace('M-116 -48 Q-56 126 57 90',6,white);
     for(const [x,y]of [[-116,-48],[57,90]]){dot(x,y,31,white);heart(x,y,21,'#fb537c')}
    });
    buddy(d,72,-94,281,10);heart(-178,-125,42,'#f76087',-16);heart(191,89,30,'#ff7492',14);
    star(195,-18,20,white);star(-206,120,31,white)
  }
 }

 function card(d,vertical=false,title=d.share){
   const w=vertical?1080:1200,h=vertical?1920:630;
   panel(w,h); const night=d.idx===2,ink=night?'#fff9ef':mix(d.ink,black,.34),fog=night?'#ac9dff':white,glow=night?'#ffdc6b':d.tone;
   const x=vertical?540:870,y=vertical?804:310,k=vertical?1.64:1;
   const gradient=stops(t.createLinearGradient(0,0,w*.8,h),night?['#201f43','#3d3669','#605690']: [mix(d.hex,white,.77),d.hex,mix(d.hex,d.tone,.36)]);
   t.fillStyle=gradient;t.fillRect(0,0,w,h);
   t.fillStyle=light(x,y,475*k,night?'#ae88ee78':'#fffefaee',night?'#6069e300':'#ffffff00');t.fillRect(0,0,w,h);
   // 76번 대문의 궤도와 별
   go(x,y,-19,k,()=>{
    for(const r of [0,1]){
      if(r){t.setLineDash([4,13])}
      oval(0,0,r?427:365,r?263:230,null,night?'#ffffff41':'#ffffffad',r?2:2.4)
    }
    dot(-365,0,8,white);dot(284,144,7,white);dot(94,-223,11,glow);dot(-109,219,7,white)
   });
   if(d.scene)go(x,y-8*k,0,k*.955,()=>theatre(d));else go(x,y,0,k,()=>theatre(d));
   const sparkle=(x,y,r,col)=>star(x,y,r,col,10);
   if(vertical){
    t.drawImage(mark,489,204,102,102);
    sparkle(182,410,34,glow);sparkle(915,1224,34,fog);sparkle(892,324,19,fog);
    sparkle(162,1252,28,fog);sparkle(265,1645,29,glow);sparkle(866,1598,16,white);
    const info=text(title,540,1390,166,928,ink,900);
    go(540,1390+info.size*.75+12,-3,1,()=>path('M-146 12Q-42 -23 137 -7Q163 -4 136 1Q-20 -2 -138 23Q-160 23 -146 12Z',glow));
   }else{
    t.drawImage(mark,71,64,74,74);sparkle(1055,74,21,fog);sparkle(571,463,26,white);sparkle(320,128,17,glow);sparkle(224,528,15,white);
    const info=text(title,73,309,122,500,ink,900,'left');
    go(76+info.width*.5,309+info.size*.75+8,-3,1,()=>path('M-99 11Q-31 -17 101 -5Q115 -3 98 1Q-10 0 -88 14Q-117 20 -99 11Z',glow));
   }
   return c
 }
 // '뭐야, 이 사람?': 얼굴 그림과 제목뿐이다. 누구인지는 눌러 봐야 안다.
 card.ask=(title,vertical=false)=>{
  const w=vertical?1080:1200,h=vertical?1920:630,d=BOX[6],size=vertical?640:400;
  panel(w,h);t.fillStyle=d.hex;t.fillRect(0,0,w,h);
  buddy(d,vertical?540:930,vertical?760:315,size,5);
  t.drawImage(mark,vertical?489:71,vertical?204:64,vertical?102:74,vertical?102:74);
  if(vertical)text(title,540,1390,150,928,'#3a1d28',900);else text(title,73,330,112,600,'#3a1d28',900,'left');
  return c
 };
 return card
}
