// 세로로 쌓는 카드가 그림 원본의 높이에 끌려가지 않는지 실제로 읽은 그림으로 확인한다.
import assert from 'node:assert/strict';

export function useFourThreePicture(p) {
  return p.route(/^https?:\/\/([a-z0-9-]+\.)*ytimg\.com\//i, (route) => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360"><rect width="480" height="360" fill="navy"/></svg>',
  }));
}

export async function checkCardFrame(p, selector) {
  const pic = p.locator(selector).first();
  for (const [width, height] of [[1366, 900], [768, 1024]]) {
    await p.setViewportSize({ width, height });
    await pic.scrollIntoViewIfNeeded();
    const actual = await pic.evaluate(async (box) => {
      const img = box.querySelector('img');
      await img.decode();
      const frame = box.getBoundingClientRect();
      const photo = img.getBoundingClientRect();
      return [img.naturalWidth, img.naturalHeight, frame.width, frame.height, photo.width, photo.height];
    });
    const [iw, ih, w, h, pw, ph] = actual;
    assert.deepEqual([iw, ih], [480, 360]);
    assert.ok(w > 0 && Math.abs(h - w * 9 / 16) < 0.02, `${selector} ${width}: ${w} × ${h}`);
    assert.deepEqual([pw, ph], [w, h]);
  }
}
