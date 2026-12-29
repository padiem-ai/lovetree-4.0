// 대문 시험(door · door-b)이 함께 쓰는 것: 다 뜰 때까지 기다리기, 모양 칸 펼치기, 끝까지 내려가기.
// #3135: 지연 시간이나 load가 아니라, 첫 제목과 담기 단추가 함께 그려지는 프레임을 기록한다.
export const watchFirst = p => p.addInitScript(() => {
  if (self !== top) return;
  performance.setResourceTimingBufferSize(2000);
  const check = () => {
    const d = document.getElementById('door'), r = d?.shadowRoot;
    const b = r?.querySelector('#first button'), title = r?.querySelector('#hello h1');
    const visible = el => el?.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && el.getBoundingClientRect().bottom <= innerHeight;
    if (!visible(b) || !visible(title) || !document.documentElement.classList.contains('up')) return requestAnimationFrame(check);
    const ids = ['easyShow', 'chanShow', 'vipShow', 'eyeShow', 'followShow', 'cardShow', 'moveShow', 'tour', 'playGrid'];
    window.firstDoor = {
      time: performance.now(),
      far: {
        drawn: r.getElementById('shapeGrid')?.shadowRoot?.querySelectorAll('.shrink > *').length ?? 0,
        demos: ids.filter(id => r.getElementById(id).shadowRoot || r.getElementById(id).childElementCount).length,
        frames: r.querySelectorAll('iframe').length,
        eager: [...r.querySelectorAll('#piles img')].filter(i => i.loading !== 'lazy').length,
      },
    };
  };
  requestAnimationFrame(check);
});

export const front = (p) => p.waitForFunction(() => { const d = document.getElementById('door'); return document.documentElement.classList.contains('up') && !d.hidden && !!d.shadowRoot?.querySelector('#shapeGrid')?.shadowRoot; }, null, { timeout: 20000 });
// 화면을 한 폭씩 내려 가까이 온 것까지 모두 그리게 한다.
// 모양 칸은 여덟(휴대폰 여섯)만 서 있다. 스무 칸을 볼 때는 펼친다
export const more = (p) => p.evaluate(() => document.getElementById('door').shadowRoot.querySelector('#shapeGrid').shadowRoot.querySelector('.galMore')?.click());
export const walk = async (p) => { await more(p); for (let y = 0, last = false; !last; y += 500) { last = await p.evaluate((y) => { const d = document.getElementById('door'); d.scrollTop = y; return d.scrollTop + d.clientHeight >= d.scrollHeight - 2; }, y); await p.waitForTimeout(60); }      // 가까이 가면 차는 칸이 있어 끝은 그때그때 잰다
  await p.waitForFunction(() => [...document.getElementById('door').shadowRoot.querySelector('#shapeGrid').shadowRoot.querySelectorAll('.view')].every((x) => x.classList.contains('ready')), null, { timeout: 20000 }); };
