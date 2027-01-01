// 친구 소개 창(디자인 11판 limone/friends.js 의 openFriend). 분야 화면의 첫 칩을 누를 때만 받는다.
// 왼쪽에 친구 카드, 오른쪽에 입버릇(큰 글씨) · 이야기 한 줄 · 그 친구의 놀이 칩 · [공유 카드 →].
const { el, button } = LT;
const FILE = { wave: 'remi', heart: 'rosie', sleep: 'luna', laugh: 'pangi', glasses: 'lime', phones: 'moni', rewind: 'tori' };
let info = null, boxes = null, cur = 0, seat = null, gameNameOf = null, art = null;

const say = (k) => T(k);
// 이야기 한 줄은 한국어에만 있다. 다른 말에서는 그 줄을 보이지 않는다
const story = (k) => { const v = T(k); return v && v !== k ? v : ''; };

function build() {
  info = el('dialog');
  info.id = 'friendInfo';
  info.innerHTML = '<div class="fiTop"><button class="fiNav" data-d="-1" aria-label="' + T('back') + '">‹</button><b></b><button class="fiNav" data-d="1" aria-label="' + T('next') + '">›</button><button class="fiShut" aria-label="' + T('close') + '">×</button></div><div class="fiLay"><div class="fiPortrait"><img alt=""><b></b></div><div class="fiStory"><h2></h2><p></p><div class="fiGames"></div><div class="fiLinks"><button class="yes fiCardGo"></button></div></div></div><img class="fiCard" alt="" hidden>';
  document.body.append(info);
  info.querySelectorAll('.fiNav').forEach((b) => { b.onclick = () => { cur = (cur + +b.dataset.d + boxes.length) % boxes.length; paint(); }; });
  info.querySelector('.fiShut').onclick = () => info.close();
  info.onclick = (e) => { if (e.target === info) info.close(); };
  info.addEventListener('close', () => { seat?.focus?.({ preventScroll: true }); });
  // [공유 카드 →]: 그 친구의 공유 그림(디자인 11판 friends.js). 한 번 누르면 그림이 나오고, 다시 누르거나 그림을 누르면 사라진다
  info.querySelector('.fiCardGo').onclick = async () => {
    const pic = info.querySelector('.fiCard'), x = boxes[cur];
    if (!pic.hidden) { pic.hidden = true; return; }
    try {
      art ??= (await import('/v51/limone/art/keeper.js')).limoneArt;
      pic.src = (await art())({ ...x, scene: '' }, false, say(x.name)).toDataURL('image/png');
      pic.hidden = false;
    } catch { LT.toast(T('pleaseTryAgain')); }
  };
  info.querySelector('.fiCard').onclick = (e) => { e.target.hidden = true; };
}

function paint() {
  const x = boxes[cur], one = (s) => info.querySelector(s);
  one('.fiTop b').textContent = say(x.name);
  one('.fiPortrait').style.background = x.hex; one('.fiPortrait').style.color = x.ink;
  one('.fiPortrait img').src = '/v5/limone/assets/' + (FILE[x.key] || 'remi') + '_64.png';
  one('.fiPortrait b').textContent = say(x.box);
  one('.fiStory h2').textContent = '“' + say(x.say) + '”';
  const line = story('story' + x.key[0].toUpperCase() + x.key.slice(1));
  one('.fiStory p').textContent = line; one('.fiStory p').hidden = !line;
  one('.fiCard').hidden = true;      // 다른 친구로 넘기면 그림을 접는다
  one('.fiCardGo').textContent = T('shareCard') + ' →';
  // 놀이 칩: 누르면 창을 닫고 그 놀이를 바로 연다(11판과 같다). 우리에게 없는 놀이는 보이지 않는다
  one('.fiGames').replaceChildren(...x.ids.map((id) => [id, gameNameOf ? gameNameOf(id) : '']).filter(([, n]) => n).map(([id, n]) => {
    const b = button('', '', () => { info.close(); globalThis.Plays51?.play(id); });
    n.split('○○').forEach((s, i) => { if (i) b.append(el('i', 'blank', '○○')); b.append(s); });
    return b;
  }));
}

export async function open(k, from) {
  boxes ??= (await import('/v51/limone/pals51.js')).boxes;
  gameNameOf = (await import('/v51/limone/playcard.js')).gameNameOf;
  seat = from || null;
  cur = Math.max(0, boxes.findIndex((b) => b.idx === k || b.key === k || b.id === k));
  if (!info) build();
  paint();
  if (!info.open) info.showModal();
  info.querySelector('.fiShut').focus();
}
