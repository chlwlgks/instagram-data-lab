import type { Item } from "./model";

type Read = (path: string) => Promise<Blob>;
type Result = Blob | null;
const limit = 48_000_000;
const maxCount = 3000;
const edge = 224;

async function snapshot(blob: Blob, video: boolean) {
  const url = URL.createObjectURL(blob);
  const source = document.createElement(video ? "video" : "img");
  let timeout = 0;
  const canvas = document.createElement("canvas");
  try {
    if (source instanceof HTMLVideoElement) {
      source.muted = true;
      source.playsInline = true;
      await new Promise<void>((resolve,reject) => {
        timeout = window.setTimeout(reject,8000);
        source.onloadeddata = () => resolve();
        source.onerror = reject;
        source.src = url + "#t=0.1";
      });
    } else {
      source.src = url;
      await source.decode();
    }
    const w = source instanceof HTMLImageElement ? source.naturalWidth : source.videoWidth;
    const h = source instanceof HTMLImageElement ? source.naturalHeight : source.videoHeight;
    const side = Math.min(w,h);
    if (!side) throw Error();
    canvas.width = canvas.height = Math.min(edge,side);
    const context = canvas.getContext("2d")!;
    context.fillStyle = "white";
    context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(source,(w-side)/2,(h-side)/2,side,side,0,0,canvas.width,canvas.height);
    return await new Promise<Result>(resolve => canvas.toBlob(resolve,"image/jpeg",0.82));
  } finally {
    clearTimeout(timeout);
    if (source instanceof HTMLVideoElement) {
      source.onerror = source.onloadeddata = null;
      source.removeAttribute("src");
      source.load();
    }
    URL.revokeObjectURL(url);
    canvas.width = canvas.height = 0;
  }
}

// One cache per report. Store compressed previews, never the full decoded originals.
export function thumbnailCache(photos: Item[], read: Read) {
  const saved = new Map<string,Result>();
  const requested = new Map<Item, Set<(result: Result) => void>>();
  const running = new Set<Item>();
  let bytes = 0, cursor = 0, closed = false, warming = false;
  function store(path: string, result: Result) {
    saved.set(path,result);
    bytes += result?.size || 0;
    while (saved.size > maxCount || bytes > limit) {
      const key = saved.keys().next().value!;
      bytes -= saved.get(key)?.size || 0;
      saved.delete(key);
    }
  }
  function pump() {
    if (closed) return;
    while (running.size < 3) {
      let file: Item | undefined;
      for (const item of requested.keys()) {
        if (!running.has(item)) { file = item; break; }
      }
      if (!file && warming && running.size < 2 && saved.size < maxCount && bytes < limit - 100000) {
        while (cursor < photos.length) {
          const candidate = photos[cursor++];
          if (!saved.has(candidate.path) && !running.has(candidate) && candidate.size <= 12000000) {
            file = candidate;
            break;
          }
        }
      }
      if (!file) break;
      running.add(file);
      void load(file);
    }
  }
  async function load(file: Item) {
    let result: Result = null;
    try {
      const blob = await read(file.path);
      if (closed) return;
      result = await snapshot(blob,file.type === "영상");
    } catch { /* The viewer can still offer the original file. */ }
    if (closed) return;
    running.delete(file);
    store(file.path,result);
    const listeners = requested.get(file);
    requested.delete(file);
    listeners?.forEach(fn => fn(result));
    pump();
  }
  const timer = window.setTimeout(() => { warming = true; pump(); },350);
  return {
    request(file: Item, callback: (result: Result) => void) {
      const result = saved.get(file.path);
      if (result !== undefined) {
        saved.delete(file.path);
        saved.set(file.path,result);
        callback(result);
        return () => {};
      }
      if (!requested.has(file)) requested.set(file,new Set());
      const callbacks = requested.get(file)!;
      callbacks.add(callback);
      pump();
      return () => {
        callbacks.delete(callback);
        if (!callbacks.size) requested.delete(file);
      };
    },
    close() {
      closed = true;
      clearTimeout(timer);
      requested.clear();
      saved.clear();
    },
  };
}
export type ThumbnailCache = ReturnType<typeof thumbnailCache>;
