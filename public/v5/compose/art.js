/* Each glyph is drawn in a 200-unit box. Only the pin moves with media time. */
const tints = ['#ff98be','#c3a3ff','#8aceff'];
const names = [T('flutter2'),T('thrill'),T('moved')];
const contours = [
 'M100 56 C65 -6 0 27 11 85 C17 118 59 155 89 179 Q100 188 111 179 C142 155 183 118 189 85 C200 27 135 -6 100 56Z',
 'M100 5 Q104 5 109 39 Q116 76 146 59 Q171 46 161 65 Q136 92 180 95 Q217 100 180 106 Q136 110 161 137 Q177 160 146 142 Q116 124 109 161 Q100 231 91 161 Q84 124 54 142 Q23 160 39 137 Q64 110 20 106 Q-17 100 20 95 Q64 92 39 65 Q23 41 54 59 Q84 76 91 39 Q96 5 100 5Z',
 'M100 8 C88 8 31 92 31 124 A69 68 0 0 0 169 124 C169 92 112 8 100 8Z'
];
const inks = [
 ['#ffdaaa','#ff98c4','#ff5997','#df165e','#730c5d','#ff9679'],
 ['#fff7d3','#e8d4ff','#b292ff','#7040e9','#3812a3','#f099ff'],
 ['#eaffee','#aeecff','#52b9ff','#2761e7','#1338a6','#88fff0']
];
const highlight = [
 'M23 78 C19 41 58 21 82 50 Q45 38 23 78Z M115 55 Q151 12 175 54 Q146 33 115 55Z',
 'M100 17 C97 64 95 79 65 70 C91 88 104 68 100 17Z M17 100 Q77 92 47 68 Q73 99 17 100Z',
 'M48 130 Q37 103 88 43 Q59 91 48 130Z'
];
let serial=0;
function star(x,y,s,fill){
 return '<path transform="translate('+x+' '+y+') scale('+s+')" fill="'+fill+'" d="M0 -14 C2 -3 3 -2 12 0 C3 2 2 3 0 14 C-2 3 -3 2 -12 0 C-3 -2 -2 -3 0 -14Z"/>';
}
function glyph(k, large=false) {
 const id='mark'+(++serial), c=inks[k], d=contours[k], ref=n=>'url(#'+id+n+')';
 const stops=colors=>colors.map((col,i)=>'<stop offset="'+(i/(colors.length-1))+'" stop-color="'+col+'"/>').join('');
 const gradient=(n,colors,coords='')=>'<linearGradient id="'+id+n+'" '+coords+'>'+stops(colors)+'</linearGradient>';
 const defs='<defs>'+gradient(0,[c[0],c[1],c[2],c[3],c[4],c[5]],'x1=".22" y1="0" x2=".74" y2="1"')+
 gradient(1,[c[5],c[4],c[3],c[1],c[0]],'x1="0" y1="1" x2="1" y2="0"')+
 gradient(2,[c[1],c[2],c[0],c[2],c[4],c[1]],'x1="0" x2="1" y1="0" y2=".45"')+
 '<radialGradient id="'+id+'3" cx=".34" cy=".22" r=".8"><stop stop-color="#fff" stop-opacity=".15"/><stop offset=".68" stop-color="'+c[2]+'" stop-opacity=".05"/><stop offset=".87" stop-color="'+c[4]+'" stop-opacity=".22"/><stop offset="1" stop-color="'+c[0]+'" stop-opacity=".72"/></radialGradient></defs>';
 const shape=(n,fill,stroke,width,transform='',attr='')=>'<path d="'+d+'" transform="'+transform+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+width+'" '+attr+'/>';
 let layers='';
 const angle=[13,14,18][k];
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