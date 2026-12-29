// small byte-capped LRU of fetched image blobs, exposed as object URLs
// `max` (px) shrinks big images once on load, so lists never decode full-size previews
// `area` is a box filter (areaDownscale.ts); the default shrink is one bilinear draw

import { areaDownscale } from './areaDownscale';

type Entry = { url: string; size: number; refs: number };
const MAX_BYTES = 96 * 1024 * 1024;
const entries = new Map<string, Entry>();
const pending = new Map<string, Job>();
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

type Subscriber = { visible: () => boolean | undefined };
type Job = {
  key: string;
  src: string;
  max: number;
  area: boolean;
  ctrl: AbortController;
  subs: Set<Subscriber>;
  pinned: boolean;
  done: boolean;
  promise: Promise<string>;
  resolve: (url: string) => void;
};

let running = 0;
const queued = new Set<Job>();
let pumping = false;

function priority(job: Job): number {
  if (job.pinned) return 2;
  let best = 0;
  for (const s of job.subs) {
    const v = s.visible();
    best = Math.max(best, v === true ? 2 : v === undefined ? 1 : 0);
  }
  return best;
}

async function run(job: Job) {
  running++;
  try {
    const r = await fetch(job.src, { credentials: 'same-origin', signal: job.ctrl.signal });
    if (!r.ok) throw new Error(String(r.status));
    const b = await r.blob();
    if (job.done) return;
    const out = await shrink(b, job.max, job.area);
    if (job.done) return;
    const e: Entry = { url: URL.createObjectURL(out), size: out.size, refs: 0 };
    entries.set(job.key, e);
    bytes += e.size;
    evict();
    job.resolve(e.url);
  } catch {
    if (!job.done) job.resolve(job.src);
  } finally {
    job.done = true;
    if (pending.get(job.key) === job) pending.delete(job.key);
    running--;
    pump();
  }
}

function pump() {
  pumping = false;
  while (running < 6 && queued.size) {
    let next: Job | undefined;
    let best = -1;
    for (const job of queued) {
      const p = priority(job);
      if (p > best) { next = job; best = p; }
      if (best === 2) break;
    }
    if (!next) break;
    queued.delete(next);
    void run(next);
  }
}

function jobFor(src: string, max: number, area: boolean): Job {
  const key = keyOf(src, max, area);
  const existing = pending.get(key);
  if (existing) return existing;
  let resolve!: (url: string) => void;
  const promise = new Promise<string>((r) => { resolve = r; });
  const job: Job = { key, src, max, area, ctrl: new AbortController(), subs: new Set(), pinned: false, done: false, promise, resolve };
  pending.set(key, job);
  queued.add(job);
  if (!pumping) {
    pumping = true;
    queueMicrotask(pump);
  }
  return job;
}

// fetch `src` once (concurrent callers share the request) and cache it
export function loadImage(src: string, max = 0, area = false): Promise<string> {
  if (!cacheable(src)) return Promise.resolve(src);
  const hit = cachedImage(src, max, area);
  if (hit) return Promise.resolve(hit);
  const job = jobFor(src, max, area);
  job.pinned = true;
  return job.promise;
}

// cancel images whose cards left the grid before loading finished
export function requestImage(src: string, max: number, area: boolean, visible: () => boolean | undefined): { promise: Promise<string>; cancel: () => void } {
  if (!cacheable(src)) return { promise: Promise.resolve(src), cancel: () => {} };
  const job = jobFor(src, max, area);
  const sub = { visible };
  job.subs.add(sub);
  return {
    promise: job.promise,
    cancel: () => {
      job.subs.delete(sub);
      if (job.done || job.pinned || job.subs.size) return;
      job.done = true;
      job.ctrl.abort();
      queued.delete(job);
      if (pending.get(job.key) === job) pending.delete(job.key);
      job.resolve('');
    },
  };
}

const watched = new WeakMap<Element, { visible: boolean | undefined }>();
let watcher: IntersectionObserver | undefined;

export function watchImage(el: Element): { state: { visible: boolean | undefined }; stop: () => void } {
  const state: { visible: boolean | undefined } = { visible: undefined };
  if (typeof IntersectionObserver !== 'undefined') {
    watcher ??= new IntersectionObserver((items) => {
      for (const it of items) {
        const s = watched.get(it.target);
        if (s) s.visible = it.isIntersecting;
      }
    });
    watched.set(el, state);
    watcher.observe(el);
  } else state.visible = true;
  return {
    state,
    stop: () => {
      if (watched.get(el) !== state) return;
      watched.delete(el);
      watcher?.unobserve(el);
    },
  };
}

export function holdImage(src: string, max = 0, area = false): () => void {
  const e = entries.get(keyOf(src, max, area));
  if (!e) return () => {};
  e.refs++;
  return () => { e.refs--; if (bytes > MAX_BYTES) evict(); };
}
