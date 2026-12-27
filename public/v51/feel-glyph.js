// 느낌 다섯과 [다른 마음]의 그림. 디자인 11판의 compose/art.js · base.js 그대로다. 5 의 것(/v5/compose/art.js)은 셋만 알아 그대로 두고, 쓰는 창에서만 받는다.
export const glyph51=(()=>{
 const contours = [
 'M100 56 C65 -6 0 27 11 85 C17 118 59 155 89 179 Q100 188 111 179 C142 155 183 118 189 85 C200 27 135 -6 100 56Z',
 'M100 5 Q104 5 109 39 Q116 76 146 59 Q171 46 161 65 Q136 92 180 95 Q217 100 180 106 Q136 110 161 137 Q177 160 146 142 Q116 124 109 161 Q100 231 91 161 Q84 124 54 142 Q23 160 39 137 Q64 110 20 106 Q-17 100 20 95 Q64 92 39 65 Q23 41 54 59 Q84 76 91 39 Q96 5 100 5Z',
 'M100 8 C88 8 31 92 31 124 A69 68 0 0 0 169 124 C169 92 112 8 100 8Z',
 'M100 10 Q106 10 111 16 L184 92 Q191 100 184 108 L111 184 Q100 195 89 184 L16 108 Q9 100 16 92 L89 16 Q94 10 100 10Z',
 'M100 57 A40 40 0 1 1 154 78 A40 40 0 1 1 138 141 A40 40 0 1 1 100 160 A40 40 0 1 1 62 141 A40 40 0 1 1 46 78 A40 40 0 1 1 100 57Z',
 'M100 22 A78 78 0 1 1 99.9 22Z'
];
 contours[Feel51.ETC]='M104 9 C112 40 151 58 163 98 C178 150 142 189 100 189 C58 189 22 152 37 104 C42 87 54 76 62 62 C67 78 73 86 84 90 C80 60 86 30 104 9Z';      // 다른 마음: 불꽃
 const inks = [
 ['#ffdaaa','#ff98c4','#ff5997','#df165e','#730c5d','#ff9679'],
 ['#fffbd8','#ffe08a','#ffb23e','#f07a12','#9c3a06','#ffd36b'],
 ['#eaffee','#aeecff','#52b9ff','#2761e7','#1338a6','#88fff0'],
 ['#fff7d3','#e8d4ff','#b292ff','#7040e9','#3812a3','#f099ff'],
 ['#fbffd6','#c8f5b4','#5fcf83','#1d9a58','#0b5a3c','#ffe98c'],
 ['#fffdf2','#f4ead2','#ddceae','#b7a47c','#7c6a44','#fff3cf']
];
 inks[Feel51.ETC]=['#ffe2b8','#ffb08a','#ff6b5e','#d92f3a','#6d0f2a','#ffc36b'];
 const highlight = [
 'M23 78 C19 41 58 21 82 50 Q45 38 23 78Z M115 55 Q151 12 175 54 Q146 33 115 55Z',
 'M100 17 C97 64 95 79 65 70 C91 88 104 68 100 17Z M17 100 Q77 92 47 68 Q73 99 17 100Z',
 'M48 130 Q37 103 88 43 Q59 91 48 130Z',
 'M100 26 L40 90 Q36 95 34 102 Q60 66 100 26Z',
 'M78 34 Q60 44 64 68 Q70 46 92 38Z M30 82 Q16 98 30 116 Q28 98 42 86Z',
 'M46 100 Q44 54 92 42 Q58 62 46 100Z'
];
 highlight[Feel51.ETC]='M52 104 Q54 88 66 80 Q58 98 58 122Z';
 function glyph(k,large=false) {
 const id='m51'+(++serial), c=inks[k], d=contours[k], ref=n=>'url(#'+id+n+')';
 const stops=colors=>colors.map((col,i)=>'<stop offset="'+(i/(colors.length-1))+'" stop-color="'+col+'"/>').join('');
 const gradient=(n,colors,coords='')=>'<linearGradient id="'+id+n+'" '+coords+'>'+stops(colors)+'</linearGradient>';
 const defs='<defs>'+gradient(0,[c[0],c[1],c[2],c[3],c[4],c[5]],'x1=".22" y1="0" x2=".74" y2="1"')+
 gradient(1,[c[5],c[4],c[3],c[1],c[0]],'x1="0" y1="1" x2="1" y2="0"')+
 gradient(2,[c[1],c[2],c[0],c[2],c[4],c[1]],'x1="0" x2="1" y1="0" y2=".45"')+
 '<radialGradient id="'+id+'3" cx=".34" cy=".22" r=".8"><stop stop-color="#fff" stop-opacity=".15"/><stop offset=".68" stop-color="'+c[2]+'" stop-opacity=".05"/><stop offset=".87" stop-color="'+c[4]+'" stop-opacity=".22"/><stop offset="1" stop-color="'+c[0]+'" stop-opacity=".72"/></radialGradient></defs>';
 const shape=(n,fill,stroke,width,transform='',attr='')=>'<path d="'+d+'" transform="'+transform+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+width+'" '+attr+'/>';
 let layers='';
 const angle=[13,14,18,8,0,0][k]||0;
 for(let i=large?10:1;i>0;i--){
   const t=i/10;
   const trans='translate('+(-i*10+100)+' '+(100+i*1.5)+') rotate('+(-i*4)+') scale('+(1-.51*t)+' '+(1-.32*t)+') translate(-100 -100)';
   layers+=shape(i,ref(1),ref(2),2.4,trans,'opacity="'+(1-.82*t)+'" class="echo" style="--i:'+i+'"');
 }
 const face=shape(0,ref(0),ref(2),2.1)+shape(0,ref(3),'none',0)+
 '<path d="'+highlight[k]+'" fill="#fff" opacity=".83"/>';
 const sparkles=large?star(41,55,.92,c[1])+star(72,24,.38,c[0])+star(301,146,1.22,c[1])+star(278,172,.45,'white')+star(294,23,.53,'white'):'';
 return '<svg role="presentation" aria-hidden="true" viewBox="'+(large?'0 -10 340 222':'-7 -6 214 218')+'">'+defs+
 '<g transform="translate('+(large?112:0)+' 0)"><g transform="rotate('+angle+' 100 100)">'+layers+'<g class="face">'+face+'</g></g></g><g class="sparks">'+sparkles+'</g></svg>';
}
 return glyph
})();
