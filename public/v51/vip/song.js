// 자리를 바꿔도 같은 노래 초. 영상 시작 = 노래 초 + 그 영상의 차이.
export function videoStart(song, offset) {
  const s = Number(song), o = Number(offset);
  return Math.max(0, (Number.isFinite(s) ? s : 0) + (Number.isFinite(o) ? o : 0));
}

export function songSecond(videoTime, offset) {
  const t = Number(videoTime), o = Number(offset);
  return Math.max(0, (Number.isFinite(t) ? t : 0) - (Number.isFinite(o) ? o : 0));
}

// 알아서 바꾼 자리는 기록에 세지 않는다.
export function countsInRecord(auto) {
  return !auto;
}
