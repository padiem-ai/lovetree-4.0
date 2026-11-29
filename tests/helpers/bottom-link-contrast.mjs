// 링크 글자·그림자만 투명하게 하여 실제 궤도/프레임/반투명 바탕이 합성된 픽셀을 읽는다.
export async function bottomLinkContrast(page) {
  const boxes = await page.locator('.home-links > .feedback-link:visible').evaluateAll(items => items.map(el => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const r = range.getBoundingClientRect();
    return {x:r.left,y:r.top,right:r.right,bottom:r.bottom,color:getComputedStyle(el).color};
  }));
  if (!boxes.length) return null;
  const hide = await page.addStyleTag({content:'.home-links .feedback-link{-webkit-text-fill-color:transparent!important;text-shadow:none!important;text-decoration-color:transparent!important}'});
  let png;
  try { png = await page.screenshot(); } finally { await hide.evaluate(style => style.remove()); }
  return page.evaluate(async ({boxes,png}) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + png;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.width; canvas.height = img.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img,0,0);
    const pixels = ctx.getImageData(0,0,img.width,img.height).data;
    const scale = img.width / innerWidth;
    const linear = n => (n/=255) <= .04045 ? n/12.92 : ((n+.055)/1.055)**2.4;
    const lum = (r,g,b) => .2126*linear(r)+.7152*linear(g)+.0722*linear(b);
    let min = Infinity;
    for (const box of boxes) {
      const ink = lum(...box.color.match(/[\d.]+/g).map(Number));
      for (let y=Math.max(0,Math.ceil(box.y*scale)); y<Math.min(img.height,box.bottom*scale); y++) {
        for (let x=Math.max(0,Math.ceil(box.x*scale)); x<Math.min(img.width,box.right*scale); x++) {
          const offset = 4*(y*img.width+x);
          const bg = lum(pixels[offset],pixels[offset+1],pixels[offset+2]);
          min = Math.min(min,(Math.max(ink,bg)+.05)/(Math.min(ink,bg)+.05));
        }
      }
    }
    return min;
  },{boxes,png:png.toString('base64')});
}
