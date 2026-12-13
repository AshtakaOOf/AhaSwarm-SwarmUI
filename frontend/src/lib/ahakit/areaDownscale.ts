// each output pixel is the average of the source rectangle that maps onto it
export function areaDownscale(src: Uint8ClampedArray, sw: number, sh: number, dw: number, dh: number): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(dw * dh * 4);
  const xr = sw / dw, yr = sh / dh;
  for (let y = 0; y < dh; y++) {
    const y0 = y * yr, y1 = y0 + yr;
    const ys = Math.floor(y0), ye = Math.min(sh, Math.ceil(y1));
    for (let x = 0; x < dw; x++) {
      const x0 = x * xr, x1 = x0 + xr;
      const xs = Math.floor(x0), xe = Math.min(sw, Math.ceil(x1));
      let r = 0, g = 0, b = 0, a = 0, wsum = 0;
      for (let sy = ys; sy < ye; sy++) {
        const wy = Math.min(sy + 1, y1) - Math.max(sy, y0);
        const row = sy * sw;
        for (let sx = xs; sx < xe; sx++) {
          const w = wy * (Math.min(sx + 1, x1) - Math.max(sx, x0));
          const i = (row + sx) * 4;
          const pa = src[i + 3] * w;
          r += src[i] * pa;
          g += src[i + 1] * pa;
          b += src[i + 2] * pa;
          a += pa;
          wsum += w;
        }
      }
      if (a <= 0) continue;
      const o = (y * dw + x) * 4;
      out[o] = r / a;
      out[o + 1] = g / a;
      out[o + 2] = b / a;
      out[o + 3] = a / wsum;
    }
  }
  return out;
}

function checkArea(): void {
  const block = new Uint8ClampedArray(4 * 2 * 4);
  for (let y = 0; y < 2; y++) for (let x = 0; x < 4; x++) {
    const i = (y * 4 + x) * 4;
    block[i] = x < 2 ? 255 : 0;
    block[i + 2] = x < 2 ? 0 : 255;
    block[i + 3] = 255;
  }
  const exact = areaDownscale(block, 4, 2, 2, 1);
  const half = areaDownscale(new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255]), 2, 1, 1, 1);
  const partial = areaDownscale(new Uint8ClampedArray([0, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255]), 3, 1, 2, 1);
  const px = (d: Uint8ClampedArray, i: number, r: number, g: number, b: number, a: number) => d[i] === r && d[i + 1] === g && d[i + 2] === b && d[i + 3] === a;
  if (!px(exact, 0, 255, 0, 0, 255) || !px(exact, 4, 0, 0, 255, 255) || !px(half, 0, 128, 128, 128, 255) || !px(partial, 0, 85, 0, 0, 255) || !px(partial, 4, 255, 0, 0, 255)) {
    throw new Error('area downscale');
  }
}
checkArea();
