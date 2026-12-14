# Download Orchestration

`src/core/download/` is the orchestration layer, abstracting data sources and runtime capabilities behind interfaces.

## DownloadService

`downloadAlbum(albumId, onEvent)` flow (**pages only** — no automatic PDF merge):

```mermaid
flowchart TD
    start["downloadAlbum(albumId)"] --> mk["create albumDir / pages / .nomedia"]
    mk --> album["source.getAlbum"]
    album --> ev1["event album-parsed"]
    ev1 --> loop{"for each chapter"}
    loop -->|each| ph["source.getPhoto(photoId)"]
    ph --> items["source.buildImageItems"]
    items --> chap["downloadPages concurrent"]
    chap --> loop
    loop -->|done| done["event done(albumDir)"]
```

- Events: `album-parsed` → `chapter` → `image` → `done` / `canceled` / `error` (`pdf-start` removed).
- `done` carries `albumDir`; the UI `saveToLibrary` writes `pagesDir` / `coverPath` / `pageCount` from it.
- **Zero-page hard gate**: when `albumTotal === 0 || albumDone === 0`, no `done` is emitted — the call throws and fires `error`, because an album with a cover and zero pages is a failure, never a silent success (this is exactly the "cover only, 0 pages" entry point). `useDownloadTask` additionally guards `saveToLibrary` behind `albumTotal > 0`.
- `scrambleId` takes the album-level value (API `scramble_id`); chapters fall back to the album value when missing.
- Each image is written under `albumDir/pages/` (global numbering; extension from `imageFormat`, default `webp`).
- `albumDir/.nomedia` keeps the system gallery from indexing covers and pages.

## Page list parsing (src/core/api/parse.ts)

`/chapter` `images` arrives in three shapes across normal, degraded, and rate-limited responses. `parseImageList` accepts all three and preserves page order:

| Shape | Example | Handling |
|---|---|---|
| Array | `["00001.webp", "00002.webp"]` | Kept as-is |
| Delimited string | `"00001.webp,00002.webp\n00003.webp"` | Split on `\s , \| ;`, empties dropped |
| Object map | `{1: "00001.webp", 2: "00002.webp"}` | Numeric keys sort numerically, otherwise insertion order |

When `pageArr` is empty but `totalPics > 0`, `buildImageItems` synthesizes the whole `00001.jpg…` sequence via `synthImageItems` (`buildFallbackImageUrl` under that chapter's `cdnBaseUrl`). This fallback was deleted in 99547c5 and is now restored: without it, any non-array response silently yielded 0 pages.

## Shared page download (src/core/download/pages.ts)

`DownloadService` and the "repair files" flow share one page engine:

- `collectAlbumPages(source, albumId)`: expands every chapter into an ordered `ImageItem[]`.
- `downloadPages(ctx, items, pagesDir, offset, controller?, onProgress?, opts?)`:
  - Concurrent download (`calcConcurrency`), skipping files that already exist — resume / backfill for free.
  - `opts.preferredExt` forces a target format: mismatched files are deleted and re-fetched (format repair).
  - Each page goes through `decideImageStrategy`: `raw` write or `decodeAndSave` reassembly.
  - Native responses carry base64 directly for write-through (`ImageBytes`), avoiding decode-then-re-encode.
  - **Write verification**: `writePageFile` goes `.tmp` → rename, then requires `fs.size() >= MIN_FILE_BYTES`; otherwise the page is removed, `.tmp` cleaned up, and one retry happens before throwing — a half file never counts as a downloaded page.
- `fetchImageBytes` / `findExisting`: per-page fetch (3 retries) and multi-extension probing (`MIN_FILE_BYTES` guards half-written files).
- Cancellation: setting `controller.paused` throws `CanceledError`; detected via `isCanceledError`.

## Decode format & strategy

- `DownloadDeps.imageFormat?: 'webp' | 'jpg'` (from `settings.imageFormat`, default webp).
- `decodeAndSave(..., format?)` encodes accordingly; `decideImageStrategy`:
  - `gif` / `num <= 0` → `raw`
  - `num <= 1` and not webp → `raw`
  - otherwise → `reassemble`

## Concurrency & memory control (src/core/download/scheduler.ts)

`downloadPages` uses `mapWithConcurrency`:

- `calcConcurrency(total, cpuCount, override)`: defaults to `min(64, cpuCount * 2, total)`, with an override option.
- `calcDecodeConcurrency(cpuCount)`: decode concurrency stays well below the network one (decode amplifies memory), throttled by a `Semaphore`.
- `MemoryGate(MEMORY_WATERMARK_BYTES = 256MB)`: blocks fetching once fetched-but-unwritten bytes exceed the watermark, bounding memory.

## Runtime Abstraction

The `DownloadRuntime` interface (`src/core/download/types.ts`) defines:

- `fs.mkdir / writeFile / appendFile / readFile / unlink / exists / rename / size`
- `writeFile / appendFile` accept `Uint8Array` or base64 strings (native/SAF direct-write)
- `decodeAndSave(num, encoded, ext, format?)` → `DecodedImage`

Four implementations:

| Implementation | Location | Capability |
|---|---|---|
| Capacitor native | `src/core/download/runtime.ts` | Filesystem + Canvas decode |
| SAF (user-picked directory) | `src/web/download/safRuntime.ts` | read/write a user-selected directory via the SAF plugin |
| Web in-memory | `src/core/download/runtime.ts` | Map-backed filesystem, for browser debugging |
| Node runtime | `scripts/node-runtime.ts` | Node fs + ImageMagick |

`createDownloadRuntime(settings)` picks by settings: SAF when `downloadTreeUri` is set, otherwise native vs web via `Capacitor.isNativePlatform()`. All implementations share `atomicWrite` (`.tmp` + rename) and `MIN_FILE_BYTES` against half-written files.

## Direct image reading flow

After download, `pages/` is the primary artifact; the reader (`src/web/reader/`) renders it directly:

```mermaid
flowchart LR
    pages[albumDir/pages] --> meta[loadImageDocMeta]
    meta --> srcs[fill srcs]
    srcs --> dom[window mount]
    dom --> img[applyToImg]
```

- Metadata cache (LRU, 3 entries) with inflight dedupe: one parallel `readdir` + directory `getUri`; local-path pages resolve synchronously.
- SAF path: only the first 8 URIs resolve up front; the rest resolve lazily on scroll (`resolveImageSrcLazy`), avoiding a burst of bridge calls.
- Scroll mode: fixed slot heights, window current ±1/+3, node pool reuse; `image-loader.applyToImg` binds `src` directly.
- Paged mode: three-slide track with one-page gesture flips; page 3 is prefetched after first paint.
- `saveToLibrary` preloads `ImageDocMeta` on insert so opening from the library hits the cache.

## Repair files

Settings → Repair files: scan the library and backfill missing pages, covers, and metadata. Full re-download only when an album is entirely missing.

| Case | Action |
|---|---|
| Path changed | Remap to the current download directory |
| `pageCount == null` or `<= 0` | Treated as a `pages` defect (historically zero-page albums become repairable); missing pages are re-downloaded and the real `pageCount` written back |
| Page-count / format mismatch | Download only the missing or wrong-format pages |
| Missing cover | Re-download cover |
| Missing metadata | Refresh title, author, tags |
| Album gone | Queue for download |

## Download queue (src/web/download/queue.ts)

- Concurrency is a device capability, not a preference: `autoDownloadBudget()` in `src/web/download/autoConcurrency.ts` derives `{albums, pageThreads}` from `navigator.hardwareConcurrency` / `deviceMemory` / `saveData` — 3 albums on a flagship (≥8 cores, ≥8GB), 2 on mid-range, 1 on low-RAM — and holds `albums × pageThreads ≤ 24` so decoded bitmaps cannot peak past a phone's heap. `setQueueConcurrency` immediately `pump()`s throttled work; the per-album page pool is the same budget's `pageThreads`, which overrides `calcConcurrency`.
- Tasks persist under `jmf.download.tasks` (`readVersioned` / `writeVersioned`); per-page `onEvent` progress never hits disk — writes are debounced to status / title / error changes. On startup, `running` / `pending` are downgraded to `paused` instead of silently resuming.
- "Resume all" (`resumeAllTasks`) `enqueueDownload`s each `paused` / `error` task; "Pause all" (`pauseAllTasks`) cancels controllers and calls `clearQueue()`.

## Background downloads (Android foreground service)

Capacitor's `KeepRunning` only stops the WebView from being destroyed on purpose. Without a foreground service the OS freezes the process a few minutes after the screen locks, so timers and `fetch` stall and the queue looks stuck.

```mermaid
flowchart LR
  JS[useDownloadTask] --> KS[keepAlive.syncKeepAlive]
  KS --> P[DownloadKeepAlivePlugin]
  P --> S[DownloadKeepAliveService dataSync]
  S --> N[ongoing low-priority notification + PARTIAL_WAKE_LOCK]
  P -.stop.-> S
```

- `android/app/src/main/java/com/jmfmobile/DownloadKeepAliveService.java`: a `foregroundServiceType="dataSync"` `Service` handling START / UPDATE / STOP with `START_STICKY`; the notification is `setOngoing(true)`, `setSilent(true)`, `IMPORTANCE_LOW`, and taps reopen `MainActivity`.
- `DownloadKeepAlivePlugin.java`: forwards `start/update/stop` to the service and holds a time-boxed (6h) `PARTIAL_WAKE_LOCK`, released in `handleOnDestroy`; also exposes `isIgnoringBatteryOptimizations` / `requestIgnoreBatteryOptimizations`.
- Manifest gains `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_DATA_SYNC`, `WAKE_LOCK`, `POST_NOTIFICATIONS` and `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`; R8 keeps both plugin classes.
- Web side `src/web/download/keepAlive.ts`: `syncKeepAlive({done,total})` starts the service on the first active task, throttles `update` to 1s, and stops it when the queue drains (the `useDownloadTask` `finally`) or on "pause all"; `settings.backgroundDownload` off means the service never starts. Non-Android platforms return immediately.
- `src/web/hooks/useDownloadKeeper.ts`: listens to `@capacitor/app` `appStateChange`. On resume it walks any task still marked `running` without a live runner back to `paused` and re-enqueues it (controllers do not survive a frozen process); otherwise it just calls `resumeQueue()`.
