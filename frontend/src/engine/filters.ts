import { FilterParams } from '../types/studio';

function clamp(v: number, min = 0, max = 255): number {
  return v < min ? min : v > max ? max : v;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }
  return [h, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  let r: number, g: number, b: number;
  if (s === 0) {
    r = g = b = l;
  } else {
    const hue2rgb = (p: number, q: number, t: number) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}

export function applyCanvasFilter(canvas: HTMLCanvasElement, params: FilterParams): void {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  const { width, height } = canvas;

  if (params.type === 'blur') {
    const r = Math.max(1, params.radius ?? 4);
    const tmp = document.createElement('canvas');
    tmp.width = width;
    tmp.height = height;
    const tctx = tmp.getContext('2d')!;
    tctx.filter = `blur(${r}px)`;
    tctx.drawImage(canvas, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(tmp, 0, 0);
    return;
  }

  const imgData = ctx.getImageData(0, 0, width, height);
  const d = imgData.data;

  switch (params.type) {
    case 'hsl': {
      const dh = (params.hue ?? 0) / 360;
      const ds = (params.saturation ?? 0) / 100;
      const dl = (params.lightness ?? 0) / 100;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) continue;
        const [h, s, l] = rgbToHsl(d[i], d[i + 1], d[i + 2]);
        const nh = (h + dh + 1) % 1;
        const ns = Math.max(0, Math.min(1, s + ds));
        const nl = Math.max(0, Math.min(1, l + dl));
        const [r, g, b] = hslToRgb(nh, ns, nl);
        d[i] = r;
        d[i + 1] = g;
        d[i + 2] = b;
      }
      break;
    }

    case 'brightness-contrast': {
      const bright = (params.brightness ?? 0) * 2.55;
      const c = params.contrast ?? 0;
      const factor = (259 * (c * 2.55 + 255)) / (255 * (259 - c * 2.55));
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) continue;
        d[i] = clamp(factor * (d[i] - 128) + 128 + bright);
        d[i + 1] = clamp(factor * (d[i + 1] - 128) + 128 + bright);
        d[i + 2] = clamp(factor * (d[i + 2] - 128) + 128 + bright);
      }
      break;
    }

    case 'invert': {
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) continue;
        d[i] = 255 - d[i];
        d[i + 1] = 255 - d[i + 1];
        d[i + 2] = 255 - d[i + 2];
      }
      break;
    }

    case 'grayscale': {
      for (let i = 0; i < d.length; i += 4) {
        const lum = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
        d[i] = d[i + 1] = d[i + 2] = lum;
      }
      break;
    }

    case 'auto-levels': {
      let minV = 255;
      let maxV = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 10) continue;
        const v = (d[i] + d[i + 1] + d[i + 2]) / 3;
        if (v < minV) minV = v;
        if (v > maxV) maxV = v;
      }
      const range = Math.max(1, maxV - minV);
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 10) continue;
        d[i] = clamp(((d[i] - minV) / range) * 255);
        d[i + 1] = clamp(((d[i + 1] - minV) / range) * 255);
        d[i + 2] = clamp(((d[i + 2] - minV) / range) * 255);
      }
      break;
    }

    case 'extract-lineart': {
      // ibisPaint signature filter: Sobel edge + white-to-transparent ink extraction
      const threshold = params.threshold ?? 215;
      const src = new Uint8ClampedArray(d);
      const gray = new Float32Array(width * height);
      for (let i = 0, p = 0; i < src.length; i += 4, p++) {
        const a = src[i + 3] / 255;
        const l = (0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2]) * a + 255 * (1 - a);
        gray[p] = l;
      }
      for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
          const idx = y * width + x;
          const gx =
            -gray[idx - width - 1] +
            gray[idx - width + 1] -
            2 * gray[idx - 1] +
            2 * gray[idx + 1] -
            gray[idx + width - 1] +
            gray[idx + width + 1];
          const gy =
            -gray[idx - width - 1] -
            2 * gray[idx - width] -
            gray[idx - width + 1] +
            gray[idx + width - 1] +
            2 * gray[idx + width] +
            gray[idx + width + 1];
          const mag = Math.min(255, Math.hypot(gx, gy) * 0.75);
          const darkness = Math.max(255 - gray[idx], mag);
          const alpha = darkness > 255 - threshold ? clamp((darkness - (255 - threshold)) * 2.2) : 0;
          const o = idx * 4;
          d[o] = 15;
          d[o + 1] = 15;
          d[o + 2] = 20;
          d[o + 3] = alpha;
        }
      }
      break;
    }

    case 'sharpen': {
      const s = params.strength ?? 0.8;
      const src = new Uint8ClampedArray(d);
      for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
          const o = (y * width + x) * 4;
          if (src[o + 3] === 0) continue;
          for (let c = 0; c < 3; c++) {
            const center = src[o + c];
            const neighbors =
              (src[o - 4 + c] +
                src[o + 4 + c] +
                src[o - width * 4 + c] +
                src[o + width * 4 + c]) *
              0.25;
            d[o + c] = clamp(center + (center - neighbors) * s * 2);
          }
        }
      }
      break;
    }

    case 'chromatic': {
      const shift = Math.max(1, Math.round(params.radius ?? 5));
      const src = new Uint8ClampedArray(d);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const o = (y * width + x) * 4;
          const rx = Math.min(width - 1, x + shift);
          const bx = Math.max(0, x - shift);
          d[o] = src[(y * width + rx) * 4];
          d[o + 2] = src[(y * width + bx) * 4 + 2];
        }
      }
      break;
    }

    case 'halftone': {
      const dotSize = Math.max(3, Math.round(params.dotSize ?? 7));
      const src = new Uint8ClampedArray(d);
      for (let y = 0; y < height; y += dotSize) {
        for (let x = 0; x < width; x += dotSize) {
          let sum = 0;
          let count = 0;
          let aSum = 0;
          for (let dy = 0; dy < dotSize && y + dy < height; dy++) {
            for (let dx = 0; dx < dotSize && x + dx < width; dx++) {
              const o = ((y + dy) * width + (x + dx)) * 4;
              sum += 0.299 * src[o] + 0.587 * src[o + 1] + 0.114 * src[o + 2];
              aSum += src[o + 3];
              count++;
            }
          }
          const avg = sum / Math.max(1, count);
          const avgA = aSum / Math.max(1, count);
          const radius = ((255 - avg) / 255) * (dotSize * 0.55);
          const cx = x + dotSize / 2;
          const cy = y + dotSize / 2;
          for (let dy = 0; dy < dotSize && y + dy < height; dy++) {
            for (let dx = 0; dx < dotSize && x + dx < width; dx++) {
              const o = ((y + dy) * width + (x + dx)) * 4;
              const dist = Math.hypot(x + dx + 0.5 - cx, y + dy + 0.5 - cy);
              if (dist <= radius && avgA > 20) {
                d[o] = 20;
                d[o + 1] = 20;
                d[o + 2] = 24;
                d[o + 3] = Math.round(avgA);
              } else {
                d[o] = 250;
                d[o + 1] = 250;
                d[o + 2] = 250;
                d[o + 3] = avgA > 20 ? Math.round(avgA * 0.15) : 0;
              }
            }
          }
        }
      }
      break;
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

export function hexToRgba(hex: string, alpha = 255): [number, number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255, alpha];
}

export function floodFillLayer(
  targetCanvas: HTMLCanvasElement,
  referenceCanvas: HTMLCanvasElement,
  startX: number,
  startY: number,
  fillHex: string,
  opacity: number,
  tolerance = 32,
  expandPx = 1
): boolean {
  const w = targetCanvas.width;
  const h = targetCanvas.height;
  const sx = Math.floor(startX);
  const sy = Math.floor(startY);
  if (sx < 0 || sx >= w || sy < 0 || sy >= h) return false;

  const tCtx = targetCanvas.getContext('2d', { willReadFrequently: true });
  const rCtx = referenceCanvas.getContext('2d', { willReadFrequently: true });
  if (!tCtx || !rCtx) return false;

  const refData = rCtx.getImageData(0, 0, w, h).data;
  const tgtImg = tCtx.getImageData(0, 0, w, h);
  const tgtData = tgtImg.data;

  const startIdx = (sy * w + sx) * 4;
  const sr = refData[startIdx];
  const sg = refData[startIdx + 1];
  const sb = refData[startIdx + 2];
  const sa = refData[startIdx + 3];

  const [fr, fg, fb] = hexToRgba(fillHex);
  const fa = Math.round(opacity * 255);

  if (
    Math.abs(sr - fr) <= 2 &&
    Math.abs(sg - fg) <= 2 &&
    Math.abs(sb - fb) <= 2 &&
    Math.abs(sa - fa) <= 2 &&
    targetCanvas === referenceCanvas
  ) {
    return false;
  }

  const mask = new Uint8Array(w * h);
  const tolSq = tolerance * tolerance * 3;
  const matches = (idx: number) => {
    const o = idx * 4;
    const dr = refData[o] - sr;
    const dg = refData[o + 1] - sg;
    const db = refData[o + 2] - sb;
    const da = refData[o + 3] - sa;
    return dr * dr + dg * dg + db * db + da * da * 0.5 <= tolSq;
  };

  const stack: number[] = [sx, sy];
  while (stack.length > 0) {
    const y = stack.pop()!;
    let x = stack.pop()!;
    let idx = y * w + x;
    while (x >= 0 && !mask[idx] && matches(idx)) {
      x--;
      idx--;
    }
    x++;
    idx++;
    let spanAbove = false;
    let spanBelow = false;
    while (x < w && !mask[idx] && matches(idx)) {
      mask[idx] = 1;
      if (y > 0) {
        const up = idx - w;
        const mUp = !mask[up] && matches(up);
        if (!spanAbove && mUp) {
          stack.push(x, y - 1);
          spanAbove = true;
        } else if (spanAbove && !mUp) {
          spanAbove = false;
        }
      }
      if (y < h - 1) {
        const dn = idx + w;
        const mDn = !mask[dn] && matches(dn);
        if (!spanBelow && mDn) {
          stack.push(x, y + 1);
          spanBelow = true;
        } else if (spanBelow && !mDn) {
          spanBelow = false;
        }
      }
      x++;
      idx++;
    }
  }

  // Optional 1-2px expansion to close anti-aliased lineart gaps (ibisPaint signature!)
  let finalMask = mask;
  if (expandPx > 0) {
    const expanded = new Uint8Array(mask);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (mask[i]) {
          expanded[i - 1] = 1;
          expanded[i + 1] = 1;
          expanded[i - w] = 1;
          expanded[i + w] = 1;
        }
      }
    }
    finalMask = expanded;
  }

  const aNorm = fa / 255;
  for (let i = 0; i < finalMask.length; i++) {
    if (!finalMask[i]) continue;
    const o = i * 4;
    if (aNorm >= 0.999) {
      tgtData[o] = fr;
      tgtData[o + 1] = fg;
      tgtData[o + 2] = fb;
      tgtData[o + 3] = 255;
    } else {
      const dstA = tgtData[o + 3] / 255;
      const outA = aNorm + dstA * (1 - aNorm);
      if (outA > 0) {
        tgtData[o] = Math.round((fr * aNorm + tgtData[o] * dstA * (1 - aNorm)) / outA);
        tgtData[o + 1] = Math.round((fg * aNorm + tgtData[o + 1] * dstA * (1 - aNorm)) / outA);
        tgtData[o + 2] = Math.round((fb * aNorm + tgtData[o + 2] * dstA * (1 - aNorm)) / outA);
        tgtData[o + 3] = Math.round(outA * 255);
      }
    }
  }

  tCtx.putImageData(tgtImg, 0, 0);
  return true;
}
