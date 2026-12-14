/**
 * Reader <img> state machine. Load callbacks are rAF-batched: a scroll that
 * lands six pages at once would otherwise interleave class writes with layout.
 */
const pendingReady = new Set<HTMLImageElement>();
let flushScheduled = false;

function flushReady(): void {
  flushScheduled = false;
  for (const img of pendingReady) {
    markReady(img);
  }
  pendingReady.clear();
}

function scheduleReady(img: HTMLImageElement): void {
  pendingReady.add(img);
  if (flushScheduled) return;
  flushScheduled = true;
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(flushReady);
  } else {
    setTimeout(flushReady, 16);
  }
}

function markReady(img: HTMLImageElement): void {
  img.classList.remove('is-loading');
  img.classList.add('is-ready');
  img.classList.remove('is-error');
}

function markError(img: HTMLImageElement): void {
  img.classList.remove('is-loading');
  img.classList.remove('is-ready');
  img.classList.add('is-error');
}

export function applyToImg(img: HTMLImageElement, url: string): void {
  if (!url) return;
  if (img.dataset.src === url && img.complete && img.naturalWidth > 0) {
    markReady(img);
    return;
  }
  img.dataset.src = url;
  img.classList.add('is-loading');
  img.classList.remove('is-ready', 'is-error');
  img.onload = () => {
    scheduleReady(img);
  };
  img.onerror = () => {
    markError(img);
  };
  img.src = url;
  if (img.complete && img.naturalWidth > 0) {
    markReady(img);
  }
}
