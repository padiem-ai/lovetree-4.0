// 디자인 v7.12 의 limone/assets/limone84.js 그대로(그림이 있는 자리만 /v5/ 의 것). 머리줄의 친구를 누르면 입버릇 한 줄을 말한다.
/* 83번 합본용. 이 파일과 PNG, CSS를 같은 limone/assets에 둔다. */
const base = new URL('/v5/limone/assets/',location.origin)
const friends = [
{
  "idx": 0,
  "key": "wave",
  "file": "remi",
  "name": "레미",
  "say": "iPickThisYou",
  "box": "받고 하나 더"
},
{
  "idx": 1,
  "key": "heart",
  "file": "rosie",
  "name": "로지",
  "say": "didItHitYouRight",
  "box": "첫눈"
},
{
  "idx": 2,
  "key": "sleep",
  "file": "luna",
  "name": "루나",
  "say": "justOneMoreForReal",
  "box": "정주행"
},
{
  "idx": 3,
  "key": "laugh",
  "file": "pangi",
  "name": "팡이",
  "say": "iSawThatSmile",
  "box": "웃참"
},
{
  "idx": 4,
  "key": "glasses",
  "file": "lime",
  "name": "라임",
  "say": "waitTheLeftEyebrow",
  "box": "잘알고사"
},
{
  "idx": 5,
  "key": "phones",
  "file": "moni",
  "name": "모니",
  "say": "myReplyIsThisScene",
  "box": "짤톡"
},
{
  "idx": 6,
  "key": "rewind",
  "file": "tori",
  "name": "또리",
  "say": "ohThisIsWhereI",
  "box": "역주행"
}
]
const backgrounds = {
"ko": {
  "label": "배경",
  "original": "그대로",
  "night": "밤하늘",
  "romance": "꽃잎",
  "thriller": "붉은 실",
  "comedy": "통통",
  "fantasy": "별바다",
  "music": "무대"
},
"en": {
  "label": "Background",
  "original": "Original",
  "night": "Night sky",
  "romance": "Petals",
  "thriller": "Red thread",
  "comedy": "Bounce",
  "fantasy": "Sea of stars",
  "music": "Stage"
},
"es": {
  "label": "Fondo",
  "original": "Original",
  "night": "Cielo nocturno",
  "romance": "Pétalos",
  "thriller": "Hilo rojo",
  "comedy": "Rebote",
  "fantasy": "Mar de estrellas",
  "music": "Escenario"
},
"pt": {
  "label": "Fundo",
  "original": "Original",
  "night": "Céu noturno",
  "romance": "Pétalas",
  "thriller": "Fio vermelho",
  "comedy": "Pulos",
  "fantasy": "Mar de estrelas",
  "music": "Palco"
},
"ja": {
  "label": "背景",
  "original": "そのまま",
  "night": "夜空",
  "romance": "花びら",
  "thriller": "赤い糸",
  "comedy": "ぽんぽん",
  "fantasy": "星の海",
  "music": "ステージ"
}
}
function pick(key) {
  const row = friends.find(x => x.idx === key || x.key === key || x.file === key)
  if (!row) throw new RangeError('Limone84 · 친구 번호 또는 key를 확인하세요.')
  return row
}
function at(key, px) {
  if (![32,40,48,64,80,96].includes(px)) throw new RangeError('Limone84 · 준비되지 않은 크기입니다.')
  return new URL(pick(key).file + '_' + px + '.png',base).href
}
function makeImage(key, px, alt='') {
  const im = new Image(px, px)
  im.alt = alt
  im.draggable = false
  if (px<=48) im.srcset = at(key,px)+' 1x, '+at(key,px*2)+' 2x'+(px===32?', '+at(key,96)+' 3x':'')
  im.src = at(key,px)
  return im
}
// 이름·대사는 합본이 가진 번역을 그대로 받는다.
function button(key, {name, say, onSay}={}) {
  const row = pick(key)
  const b = document.createElement('button')
  b.type = 'button'
  b.className = 'lt84-face'
  b.setAttribute('aria-label',name || row.name)
  const picture = document.createElement('picture')
  const source = document.createElement('source')
  source.media = '(max-width:760px)'
  source.srcset = at(row.idx,32)+' 1x, '+at(row.idx,64)+' 2x, '+at(row.idx,96)+' 3x'
  picture.append(source,makeImage(row.idx,40))
  b.append(picture)
  b.addEventListener('click', () => onSay?.(say,row,b))
  return b
}
function piece(key, kind='heart') {
  if (!['heart','spark'].includes(kind)) throw new RangeError('Limone84 · 하트 또는 반짝이를 골라 주세요.')
  return new URL(kind+'_'+pick(key).file+'.png',base).href
}
// 83번의 버튼과 제목을 보존한다. .guide .lemon을 쓰는 결과 처리도 그대로 남긴다.
function bindGuide(guide,b) {
  const bar = guide.parentElement
  const old = guide.querySelector('.lemon')
  const title = bar.querySelector('#dialogTitle')
  if (!old || !title) throw new Error('Limone84 · 놀이 머리줄이 아직 없습니다.')
  if (document.documentElement.dataset.look === 'clean') {
    guide.hidden = true
    guide.onclick = null
    return
  }
  const face = button(b.idx,{name:b.name})
  guide.classList.add('lt84-face')
  guide.type = 'button'
  guide.setAttribute('aria-label',b.name)
  old.replaceChildren(face.querySelector('picture'))
  let notice = bar.querySelector('.lt84-say')
  if (!notice) {
    notice=document.createElement('span')
    notice.className='lt84-say'
    notice.setAttribute('role','status')
    title.after(notice)
  }
  let timer
  const close = () => {
    if(!notice.isConnected) return
    bar.classList.remove('lt84-speaking')
    notice.textContent=''
  }
  guide.onclick = () => {
    clearTimeout(timer)
    if(bar.classList.contains('lt84-speaking')) return close()
    bar.classList.add('lt84-speaking')
    notice.textContent=b.say
    timer=setTimeout(close,2600)
  }
}

export async function sheet(){
  const css = await fetch(new URL('limone84.css',base))
  if(!css.ok) throw new Error('limone84.css '+css.status)
  const text = (await css.text()).replace(/url\('([-\w]+\.png)'\)/g,
    (_,file) => 'url("'+new URL(file,base).href+'")')
  const theme = new CSSStyleSheet()
  theme.replaceSync(text)
  return theme
}
export {friends,backgrounds,pick,makeImage,button,piece,bindGuide}
