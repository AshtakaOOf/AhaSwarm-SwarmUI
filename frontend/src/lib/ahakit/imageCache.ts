// small byte-capped LRU of fetched image blobs, exposed as object URLs
// `max` (px) shrinks big images once on load, so lists never decode full-size previews
// `area` is a box filter (areaDownscale.ts); the default shrink is one bilinear draw

import { areaDownscale } from './areaDownscale';

type Entry = { url: string; size: number; refs: number };
const MAX_BYTES = 96 * 1024 * 1024;
const entries = new Map<string, Entry>();
const pending = new Map<string, Promise<string>>();
let bytes = 0;

const cacheable = (src: string) => !!src && !/^(data|blob):/.test(src);

const keyOf = (src: string, max: number, area = false) => (max ? `${src}#${max}${area ? 'a' : ''}` : src);

function touch(src: string, e: Entry) {
  entries.delete(src);
  entries.set(src, e);
}

// a few at a time, so full-size decodes never pile up
let busy = 0;
const waiting: (() => void)[] = [];
async function slot() {
  if (busy >= 3) await new Promise<void>((r) => waiting.push(r));
  busy++;
}
function free() {
  busy--;
  waiting.shift()?.();
}

// downscale to `max` on the longest edge (skips small files, animations and anything that fails)
// shortcut: the area path reads the whole frame on the main thread, move it off if strips get long or sources get huge
async function shrink(b: Blob, max: number, area = false): Promise<Blob> {
  if (!max || b.size < 32 * 1024 || b.type === 'image/gif' || typeof createImageBitmap !== 'function' || typeof OffscreenCanvas === 'undefined') return b;
  await slot();
  try {
    const bmp = await createImageBitmap(b);
    const k = max / Math.max(bmp.width, bmp.height);
    if (k >= 1) { bmp.close(); return b; }
    const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
    const c = new OffscreenCanvas(w, h);
    const ctx = c.getContext('2d');
    if (!ctx) { bmp.close(); return b; }
    if (area) {
      const full = new OffscreenCanvas(bmp.width, bmp.height);
      const srcCtx = full.getContext('2d');
      if (!srcCtx) { bmp.close(); return b; }
      srcCtx.drawImage(bmp, 0, 0);
      const sw = bmp.width, sh = bmp.height;
      bmp.close();
      ctx.putImageData(new ImageData(areaDownscale(srcCtx.getImageData(0, 0, sw, sh).data, sw, sh, w, h), w, h), 0, 0);
    } else {
      ctx.drawImage(bmp, 0, 0, w, h);
      bmp.close();
    }
    const out = await c.convertToBlob({ type: 'image/webp', quality: 0.85 });
    return out.size < b.size ? out : b;
  } catch { return b; }
  finally { free(); }
}

function evict() {
  for (const [src, e] of entries) {
    if (bytes <= MAX_BYTES) break;
    if (e.refs > 0) continue;
    entries.delete(src);
    bytes -= e.size;
    URL.revokeObjectURL(e.url);
  }
}

export function cachedImage(src: string, max = 0, area = false): string | undefined {
  const key = keyOf(src, max, area);
  const e = entries.get(key);
  if (e) touch(key, e);
  return e?.url;
}

// fetch `src` once (concurrent callers share the request) and cache it
export function loadImage(src: string, max = 0, area = false): Promise<string> {
  if (!cacheable(src)) return Promise.resolve(src);
  const hit = cachedImage(src, max, area);
  if (hit) return Promise.resolve(hit);
  const key = keyOf(src, max, area);
  let p = pending.get(key);
  if (!p) {
    p = fetch(src, { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`${r.status}`))))
      .then((b) => shrink(b, max, area))
      .then((b) => {
        const e: Entry = { url: URL.createObjectURL(b), size: b.size, refs: 0 };
        entries.set(key, e);
        bytes += b.size;
        evict();
        return e.url;
      })
      .catch(() => src)
      .finally(() => pending.delete(key));
    pending.set(key, p);
  }
  return p;
}

export function holdImage(src: string, max = 0, area = false): () => void {
  const e = entries.get(keyOf(src, max, area));
  if (!e) return () => {};
  e.refs++;
  return () => { e.refs--; if (bytes > MAX_BYTES) evict(); };
}
