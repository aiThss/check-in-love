/**
 * utils/memory-image-loader.ts — Fast, viewport-prioritized image & thumbnail loader
 *
 * Eliminates 10-second stalls when swiping Memories on mobile networks:
 * 1. Requests lightweight `?w=480` thumbnails from `/api/media/s/...` (serves R2 sibling
 *    `thumbs/<key>` when present + hits Cloudflare PoP Edge Cache).
 * 2. Caches compact 480px WebP/JPEG thumbnails in private Cache API (`lovecheck-media-thumbs-v1`)
 *    keyed by stable couple-scoped storage key (survives signed URL expiry rotation; purged on logout).
 * 3. Enforces a viewport-priority concurrency queue (max 4 concurrent fetches, visible items first,
 *    offscreen queued items deprioritized) to prevent HTTP/2 head-of-line blocking during fast swipes.
 */

export const THUMB_CACHE_NAME = 'lovecheck-media-thumbs-v1';
const MAX_CONCURRENT_LOADS = 4;
const MAX_CACHED_THUMBS = 350;
const THUMB_MAX_DIM = 480;
const THUMB_DOWNSCALE_THRESHOLD_BYTES = 75_000;
const MAX_MEMORY_URLS = 240;

const memoryObjectUrls = new Map<string, string>();
const inflightByStableKey = new Map<string, Promise<string | null>>();

let webpSupported: boolean | null = null;
function supportsCanvasWebp(): boolean {
  if (webpSupported !== null) return webpSupported;
  try {
    const c = document.createElement('canvas');
    c.width = 2;
    c.height = 2;
    webpSupported = c.toDataURL('image/webp').startsWith('data:image/webp');
  } catch {
    webpSupported = false;
  }
  return webpSupported;
}

function isTestRuntime(): boolean {
  const env = (import.meta as unknown as { env?: { VITEST?: boolean; MODE?: string } }).env;
  return Boolean(env?.VITEST || env?.MODE === 'test');
}

/**
 * Appends `?w=480` only to signed Check IN Love media URLs (`/api/media/s/...`).
 * Leaves external, blob, data, and unit-test URLs untouched.
 */
export function buildThumbnailRequestUrl(photoUrl: string): string {
  if (!photoUrl || !photoUrl.includes('/api/media/s/')) return photoUrl;
  try {
    const parsed = new URL(photoUrl, window.location.origin);
    if (!parsed.pathname.includes('/api/media/s/')) return photoUrl;
    if (!parsed.searchParams.has('w')) {
      parsed.searchParams.set('w', '480');
    }
    return parsed.toString();
  } catch {
    return photoUrl;
  }
}

/**
 * Extracts a stable, couple-scoped cache URL from an HMAC-signed media URL so cached
 * thumbnails remain valid across signed URL expiry rotations.
 */
export function extractStableMediaCacheKey(photoUrl: string): string | null {
  if (!photoUrl || !photoUrl.includes('/api/media/s/')) return null;
  try {
    const parsed = new URL(photoUrl, window.location.origin);
    const idx = parsed.pathname.indexOf('/api/media/s/');
    if (idx < 0) return null;
    const rest = parsed.pathname.slice(idx + '/api/media/s/'.length);
    const parts = rest.split('/');
    // Format: <exp>/<sig>/<storage-key...>
    if (parts.length < 3) return null;
    const storageKey = parts.slice(2).join('/');
    if (!storageKey) return null;
    const scope = parsed.searchParams.get('sc') || 'default';
    return `https://thumb-cache.lovecheck.local/${encodeURIComponent(scope)}/${storageKey}`;
  } catch {
    return null;
  }
}

function rememberObjectUrl(stableKey: string, blob: Blob): string {
  const existing = memoryObjectUrls.get(stableKey);
  if (existing) {
    // Refresh LRU order
    memoryObjectUrls.delete(stableKey);
    memoryObjectUrls.set(stableKey, existing);
    return existing;
  }
  const objectUrl = URL.createObjectURL(blob);
  memoryObjectUrls.set(stableKey, objectUrl);
  if (memoryObjectUrls.size > MAX_MEMORY_URLS) {
    const oldestKey = memoryObjectUrls.keys().next().value;
    if (oldestKey) {
      const oldestUrl = memoryObjectUrls.get(oldestKey);
      memoryObjectUrls.delete(oldestKey);
      if (oldestUrl) URL.revokeObjectURL(oldestUrl);
    }
  }
  return objectUrl;
}

export function getCachedThumbObjectUrl(photoUrl: string | undefined): string | null {
  if (!photoUrl) return null;
  const key = extractStableMediaCacheKey(photoUrl);
  if (!key) return null;
  return memoryObjectUrls.get(key) ?? null;
}

async function readThumbFromCache(stableKey: string): Promise<Blob | null> {
  if (typeof caches === 'undefined') return null;
  try {
    const cache = await caches.open(THUMB_CACHE_NAME);
    const match = await cache.match(stableKey);
    if (!match || !match.ok) return null;
    return await match.blob();
  } catch {
    return null;
  }
}

async function downscaleBlobForThumbCache(blob: Blob): Promise<Blob> {
  if (blob.size <= THUMB_DOWNSCALE_THRESHOLD_BYTES) return blob;
  if (typeof document === 'undefined') return blob;
  try {
    let source: CanvasImageSource;
    let srcW = 0;
    let srcH = 0;
    let closeBitmap: (() => void) | null = null;
    let revokeTempUrl: (() => void) | null = null;

    if (typeof createImageBitmap === 'function') {
      const bmp = await createImageBitmap(blob);
      source = bmp;
      srcW = bmp.width;
      srcH = bmp.height;
      closeBitmap = () => bmp.close();
    } else {
      const tempUrl = URL.createObjectURL(blob);
      revokeTempUrl = () => URL.revokeObjectURL(tempUrl);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('decode failed'));
        el.src = tempUrl;
      });
      source = img;
      srcW = img.naturalWidth;
      srcH = img.naturalHeight;
    }

    try {
      if (!srcW || !srcH || Math.max(srcW, srcH) <= THUMB_MAX_DIM) return blob;
      const scale = THUMB_MAX_DIM / Math.max(srcW, srcH);
      const dstW = Math.max(1, Math.round(srcW * scale));
      const dstH = Math.max(1, Math.round(srcH * scale));
      const canvas = document.createElement('canvas');
      canvas.width = dstW;
      canvas.height = dstH;
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) return blob;
      ctx.drawImage(source, 0, 0, dstW, dstH);

      const mime = supportsCanvasWebp() ? 'image/webp' : 'image/jpeg';
      const compact = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob((out) => resolve(out), mime, 0.78);
      });
      return compact && compact.size > 0 && compact.size < blob.size ? compact : blob;
    } finally {
      closeBitmap?.();
      revokeTempUrl?.();
    }
  } catch {
    return blob;
  }
}

async function storeThumbInCache(stableKey: string, rawBlob: Blob): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const compact = await downscaleBlobForThumbCache(rawBlob);
    const cache = await caches.open(THUMB_CACHE_NAME);
    const response = new Response(compact, {
      status: 200,
      headers: {
        'Content-Type': compact.type || 'image/jpeg',
        'Cache-Control': 'private, max-age=2592000',
      },
    });
    await cache.put(stableKey, response);

    // Opportunistic LRU trim so device storage stays compact (~9 MB max)
    const keys = await cache.keys();
    if (keys.length > MAX_CACHED_THUMBS) {
      const overflow = keys.length - MAX_CACHED_THUMBS;
      await Promise.all(keys.slice(0, overflow).map((req) => cache.delete(req)));
    }
  } catch {
    // Cache quota or private browsing errors are non-fatal
  }
}

/** Clears both in-memory object URLs and persistent device thumbnail cache (called on sign-out). */
export async function clearPrivateThumbCache(): Promise<void> {
  for (const url of memoryObjectUrls.values()) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // ignore
    }
  }
  memoryObjectUrls.clear();
  inflightByStableKey.clear();
  if (typeof caches !== 'undefined') {
    try {
      await caches.delete(THUMB_CACHE_NAME);
    } catch {
      // ignore
    }
  }
}

// ── Viewport-Prioritized Concurrency Queue ───────────────────

interface LoadJob {
  img: HTMLImageElement;
  photoUrl: string;
  stableKey: string;
  highPriority: boolean;
  enqueuedAt: number;
  onSettled?: () => void;
}

const pendingQueue: LoadJob[] = [];
let activeLoads = 0;
let loadTokenSeq = 0;

function isNearViewport(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return false;
  const vh = window.innerHeight || 800;
  return rect.bottom >= -180 && rect.top <= vh + 240;
}

function dequeueNextJob(): LoadJob | undefined {
  const now = Date.now();
  // Only drop jobs whose <img> stayed detached past initial DocumentFragment mount grace window
  for (let i = pendingQueue.length - 1; i >= 0; i -= 1) {
    const job = pendingQueue[i]!;
    if (!job.img.isConnected && now - job.enqueuedAt > 2500) {
      pendingQueue.splice(i, 1);
    }
  }
  if (pendingQueue.length === 0) return undefined;

  // Prefer jobs currently inside or right next to the visible viewport
  const visibleIdx = pendingQueue.findIndex((job) => isNearViewport(job.img));
  if (visibleIdx >= 0) return pendingQueue.splice(visibleIdx, 1)[0];

  const hiIdx = pendingQueue.findIndex((job) => job.highPriority);
  if (hiIdx >= 0) return pendingQueue.splice(hiIdx, 1)[0];

  return pendingQueue.shift();
}

function fetchAndCacheThumb(photoUrl: string, stableKey: string): Promise<string | null> {
  const existing = inflightByStableKey.get(stableKey);
  if (existing) return existing;

  const task = (async (): Promise<string | null> => {
    try {
      const requestUrl = buildThumbnailRequestUrl(photoUrl);
      const res = await fetch(requestUrl, { mode: 'cors', credentials: 'omit' });
      if (!res.ok) return null;
      const blob = await res.blob();
      if (!blob || blob.size === 0) return null;
      const objectUrl = rememberObjectUrl(stableKey, blob);
      // Persist compact 480px WebP/JPEG thumbnail asynchronously without blocking paint
      window.setTimeout(() => {
        void storeThumbInCache(stableKey, blob);
      }, 60);
      return objectUrl;
    } catch {
      return null;
    } finally {
      inflightByStableKey.delete(stableKey);
    }
  })();

  inflightByStableKey.set(stableKey, task);
  return task;
}

function applySrcAndDecode(
  img: HTMLImageElement,
  src: string,
  onSettled?: () => void,
  fallbackUrl?: string,
): void {
  const token = String(++loadTokenSeq);
  img.dataset.lcLoadToken = token;

  let settled = false;
  const finish = () => {
    if (settled || img.dataset.lcLoadToken !== token) return;
    settled = true;
    img.classList.add('is-loaded');
    img.closest('.p-memory-item')?.classList.add('has-loaded');
    onSettled?.();
  };

  if (img.getAttribute('src') === src && img.complete && img.naturalWidth > 0) {
    finish();
    return;
  }

  let triedFallback = false;
  const handleLoad = () => {
    if (img.dataset.lcLoadToken !== token) return;
    if (typeof img.decode === 'function') {
      void img.decode().then(finish, finish);
    } else {
      finish();
    }
  };
  const handleError = () => {
    if (img.dataset.lcLoadToken !== token) return;
    // If a blob: URL was evicted or ?w=480 failed, fall back cleanly before marking settled
    if (!triedFallback && fallbackUrl && fallbackUrl !== src) {
      triedFallback = true;
      img.addEventListener('load', handleLoad, { once: true });
      img.addEventListener('error', finish, { once: true });
      img.src = fallbackUrl;
      if (img.complete && img.naturalWidth > 0) finish();
      return;
    }
    finish();
  };

  img.addEventListener('load', handleLoad, { once: true });
  img.addEventListener('error', handleError, { once: true });
  img.src = src;

  // Handle synchronous cache/blob completion where load may have already resolved
  if (img.complete && img.naturalWidth > 0) {
    finish();
  }
}

function pumpQueue(): void {
  while (activeLoads < MAX_CONCURRENT_LOADS) {
    const job = dequeueNextJob();
    if (!job) break;
    activeLoads += 1;
    void (async () => {
      try {
        const thumbFallback = buildThumbnailRequestUrl(job.photoUrl);
        const memHit = memoryObjectUrls.get(job.stableKey);
        if (memHit) {
          applySrcAndDecode(job.img, memHit, job.onSettled, thumbFallback);
          return;
        }
        const fetchedUrl = await fetchAndCacheThumb(job.photoUrl, job.stableKey);
        applySrcAndDecode(job.img, fetchedUrl || thumbFallback, job.onSettled, job.photoUrl);
      } finally {
        activeLoads -= 1;
        pumpQueue();
      }
    })();
  }
}

export function loadMemoryImage(
  img: HTMLImageElement,
  photoUrl: string,
  options: { highPriority?: boolean; onSettled?: () => void } = {},
): void {
  if (!photoUrl) return;
  if (isTestRuntime()) {
    applySrcAndDecode(img, photoUrl, options.onSettled);
    return;
  }

  const stableKey = extractStableMediaCacheKey(photoUrl);
  if (!stableKey) {
    applySrcAndDecode(img, photoUrl, options.onSettled);
    return;
  }

  const thumbFallback = buildThumbnailRequestUrl(photoUrl);

  // 1. Instant 0ms memory hit (works cleanly even before DocumentFragment attaches to DOM)
  const memHit = memoryObjectUrls.get(stableKey);
  if (memHit) {
    applySrcAndDecode(img, memHit, options.onSettled, thumbFallback);
    return;
  }

  // 2. Fast ~10ms local Cache API hit before hitting the network queue
  const startToken = String(++loadTokenSeq);
  img.dataset.lcLoadToken = startToken;
  void readThumbFromCache(stableKey).then((cachedBlob) => {
    if (img.dataset.lcLoadToken !== startToken) return;
    if (cachedBlob) {
      const url = rememberObjectUrl(stableKey, cachedBlob);
      applySrcAndDecode(img, url, options.onSettled, thumbFallback);
      return;
    }
    // Avoid duplicating an already-queued job for the same <img>
    const existingIdx = pendingQueue.findIndex((j) => j.img === img);
    if (existingIdx >= 0) {
      if (options.highPriority) pendingQueue[existingIdx]!.highPriority = true;
      return;
    }
    pendingQueue.push({
      img,
      photoUrl,
      stableKey,
      highPriority: Boolean(options.highPriority),
      enqueuedAt: Date.now(),
      onSettled: options.onSettled,
    });
    pumpQueue();
  });
}

/** Pre-warms cache for the top N memory photos (runs in parallel with Polaroid develop animation). */
export function prewarmMemoryThumbs(urls: string[], limit = 6, timeoutMs = 1200): Promise<void> {
  if (urls.length === 0 || isTestRuntime()) return Promise.resolve();
  const targets = urls.slice(0, limit);
  const tasks = targets.map(
    (photoUrl) =>
      new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, timeoutMs);
        const done = () => {
          window.clearTimeout(timer);
          resolve();
        };
        const stableKey = extractStableMediaCacheKey(photoUrl);
        if (!stableKey) {
          const im = new Image();
          im.onload = done;
          im.onerror = done;
          im.src = photoUrl;
          return;
        }
        if (memoryObjectUrls.has(stableKey)) {
          done();
          return;
        }
        void readThumbFromCache(stableKey).then((blob) => {
          if (blob) {
            rememberObjectUrl(stableKey, blob);
            done();
            return;
          }
          void fetchAndCacheThumb(photoUrl, stableKey).then(done, done);
        });
      }),
  );
  return Promise.all(tasks).then(() => {});
}

/**
 * Viewport observer for Memories grid tiles: triggers thumbnail loading ~700px ahead of scroll
 * while prioritizing tiles currently visible on screen.
 */
export interface MemoryImageObserver {
  observe: (img: HTMLImageElement, photoUrl: string, eager?: boolean) => void;
  disconnect: () => void;
}

export function createMemoryImageObserver(): MemoryImageObserver {
  if (isTestRuntime() || typeof IntersectionObserver !== 'function') {
    return {
      observe: (img, photoUrl) => loadMemoryImage(img, photoUrl, { highPriority: true }),
      disconnect: () => {},
    };
  }

  const urlMap = new WeakMap<HTMLImageElement, string>();
  const startedSet = new WeakSet<HTMLImageElement>();

  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const img = entry.target as HTMLImageElement;
        if (startedSet.has(img)) {
          io.unobserve(img);
          continue;
        }
        const photoUrl = urlMap.get(img);
        if (!photoUrl) continue;
        startedSet.add(img);
        io.unobserve(img);
        loadMemoryImage(img, photoUrl, { highPriority: isNearViewport(img) });
      }
    },
    { rootMargin: '700px 0px' },
  );

  return {
    observe: (img, photoUrl, eager = false) => {
      urlMap.set(img, photoUrl);
      if (eager) {
        startedSet.add(img);
        loadMemoryImage(img, photoUrl, { highPriority: true });
        return;
      }
      // If already in instant memory cache, apply immediately without waiting for IO
      const memHit = getCachedThumbObjectUrl(photoUrl);
      if (memHit) {
        startedSet.add(img);
        applySrcAndDecode(img, memHit, undefined, buildThumbnailRequestUrl(photoUrl));
        return;
      }
      io.observe(img);
    },
    disconnect: () => {
      io.disconnect();
    },
  };
}
