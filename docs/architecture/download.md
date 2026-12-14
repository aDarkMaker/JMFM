# 下载编排

`src/core/download/` 是链路编排层，通过接口抽象数据来源与运行时能力。

## DownloadService

`downloadAlbum(albumId, onEvent)` 流程（**仅落盘图片**，不再自动合成 PDF）：

```mermaid
flowchart TD
    start["downloadAlbum(albumId)"] --> mk["创建 albumDir / pages / .nomedia"]
    mk --> album["source.getAlbum"]
    album --> ev1["事件 album-parsed"]
    ev1 --> loop{"遍历章节"}
    loop -->|每章| ph["source.getPhoto(photoId)"]
    ph --> items["source.buildImageItems"]
    items --> chap["downloadPages 并发下载"]
    chap --> loop
    loop -->|结束| done["事件 done(albumDir)"]
```

- 事件贯穿全程：`album-parsed` → `chapter` → `image` → `done` / `canceled` / `error`（已移除 `pdf-start`）。
- `done` 载荷为 `albumDir`；UI 侧 `saveToLibrary` 据此写入 `pagesDir` / `coverPath` / `pageCount`。
- **零页硬闸**：`albumTotal === 0 || albumDone === 0` 时不发 `done`，直接抛错并发 `error` 事件——一个只拿到封面、没有任何页面的专辑必须是失败，不能静默写库（这正是「只下到封面、内容为 0」的入口）。`useDownloadTask` 另有一道 `albumTotal > 0` 才 `saveToLibrary` 的前置判断。
- `scrambleId` 取专辑级值（API 返回 `scramble_id`），章节缺失时回退到专辑值。
- 每张图片写入 `albumDir/pages/`（全局序号，扩展名由 `imageFormat` 决定，默认 `webp`）。
- `albumDir/.nomedia`（空换行文件）阻止系统相册收录封面与页面。

## 页清单解析（src/core/api/parse.ts）

`/chapter` 的 `images` 在正常、降级与限流响应里可能是三种形态，`parseImageList` 全部兼容并保持页序：

| 形态 | 示例 | 处理 |
| --- | --- | --- |
| 数组 | `["00001.webp", "00002.webp"]` | 原序保留 |
| 分隔字符串 | `"00001.webp,00002.webp\n00003.webp"` | 按 `\s , | ;` 切分并去空 |
| 对象映射 | `{1: "00001.webp", 2: "00002.webp"}` | 键全为数字时按数值排序，否则按插入序 |

`buildImageItems` 在 `pageArr` 为空但 `totalPics > 0` 时，用 `synthImageItems` 按 `00001.jpg…` 合成整段序列（走 `buildFallbackImageUrl`，落在该 chapter 的 `cdnBaseUrl` 下）。这条兜底是 99547c5 删掉后重新接回的：没有它，任何一次非数组响应都会静默变成 0 页。

## 共享页面下载（src/core/download/pages.ts）

`DownloadService` 与「修复文件」共用同一套页面能力：

- `collectAlbumPages(source, albumId)`：拉取专辑全部章节并展开为有序的 `ImageItem[]`。
- `downloadPages(ctx, items, pagesDir, offset, controller?, onProgress?, opts?)`：
  - 并发下载（`calcConcurrency` 限流），已存在的页自动跳过，**断点续传 / 补页天然支持**。
  - `opts.preferredExt` 指定期望格式：格式不符的旧文件会被删除后重下（用于格式修复）。
  - 每张图按 `decideImageStrategy` 选择 raw 直写或 `decodeAndSave` 重组。
  - 原生响应直接携带 base64 直写（`ImageBytes`），避免解码再编码的双放大。
  - **写入校验**：`writePageFile` 走 `.tmp` → rename 后必须 `fs.size() >= MIN_FILE_BYTES`，否则删除该页、清理 `.tmp` 并重试一次，仍失败才抛错——半文件不会被计入已下载页数。
- `fetchImageBytes` / `findExisting`：单页下载（3 次重试）与多扩展名探测（`MIN_FILE_BYTES` 防半文件）。
- 取消：`controller.paused` 置位后抛 `CanceledError`，`isCanceledError` 识别。

## 解码格式与策略

- `DownloadDeps.imageFormat?: 'webp' | 'jpg'`（设置项 `settings.imageFormat`，默认 webp）。
- `decodeAndSave(..., format?)` 按格式输出；`decideImageStrategy`：
  - `gif` / `num <= 0` → `raw`
  - `num <= 1` 且非 webp → `raw`
  - 其余 → `reassemble`

## 并发与内存控制（src/core/download/scheduler.ts）

`downloadPages` 使用 `mapWithConcurrency`：

- `calcConcurrency(total, cpuCount, override)`：默认 `min(64, cpuCount * 2, total)`，可配置覆盖。
- `calcDecodeConcurrency(cpuCount)`：解码并发显著低于网络并发（解码放大内存），用 `Semaphore` 限流。
- `MemoryGate(MEMORY_WATERMARK_BYTES = 256MB)`：已抓取未落盘的累计字节超过水位时阻塞下载，防止并发把内存打满。

## 运行时抽象

`DownloadRuntime` 接口（`src/core/download/types.ts`）定义：

- `fs.mkdir / writeFile / appendFile / readFile / unlink / exists / rename / size`
- `writeFile / appendFile` 的 `data` 可为 `Uint8Array` 或 base64 字符串（原生/SAF 直写）
- `decodeAndSave(num, encoded, ext, format?)` → `DecodedImage`

四个实现：

| 实现 | 位置 | 能力 |
|---|---|---|
| Capacitor 原生 | `src/core/download/runtime.ts` | Filesystem + Canvas 解码 |
| SAF（用户授权目录） | `src/web/download/safRuntime.ts` | 经 SAF 插件读写用户选定目录 |
| Web 内存 | `src/core/download/runtime.ts` | Map 内存文件系统，浏览器调试用 |
| Node 运行时 | `scripts/node-runtime.ts` | Node fs + ImageMagick |

`createDownloadRuntime(settings)` 根据设置选择实现：设置 `downloadTreeUri` 时走 SAF，否则按 `Capacitor.isNativePlatform()` 选择原生或 Web。所有实现共用 `atomicWrite`（写 `.tmp` → rename）与 `MIN_FILE_BYTES` 防半文件。

## 图片直读数据流

下载完成后 `pages/` 即主产物，阅读器（`src/web/reader/`）直接渲染：

```mermaid
flowchart LR
    pages[albumDir/pages] --> meta[loadImageDocMeta]
    meta --> srcs[fill srcs]
    srcs --> dom[window mount]
    dom --> img[applyToImg]
```

- 元数据缓存（LRU，3 项）+ inflight 去重：`readdir` 与目录 `getUri` 并行一次完成，本地路径下全部页面 URI 同步可得。
- SAF 路径：仅解析前 8 个 URI，滚动时按需惰性解析（`resolveImageSrcLazy`），避免一次拉全部 bridge 调用。
- 滚动模式：固定槽位高度，窗口当前页 ±1/+3，节点池复用；`image-loader.applyToImg` 直接绑 `src`。
- 横向翻页为三页轨道手势逐页；首帧后预取第 3 页。
- `saveToLibrary` 入库时预加载 `ImageDocMeta`，打开阅读器时命中缓存。

## 修复文件

设置 → 修复文件：扫描漫画库，补齐缺失页面、封面与元数据；仅整本缺失时重新下载。

| 情况 | 处理 |
|---|---|
| 路径变更 | 自动重定位到当前下载目录 |
| `pageCount == null` 或 `<= 0` | 判为 `pages` 缺陷（历史零页专辑因此可被修复），重下缺失页并回写真实 `pageCount` |
| 页数不符 / 格式不符 | 只下载缺失或错误格式的页 |
| 缺封面 | 重新下载封面 |
| 元数据缺失 | 刷新标题、作者、标签 |
| 整本缺失 | 加入下载队列 |

## 下载队列（src/web/download/queue.ts）

- 并发由设备档位决定，不再由用户设置：`src/web/download/autoConcurrency.ts` 的 `autoDownloadBudget()` 按 `navigator.hardwareConcurrency` / `deviceMemory` / `saveData` 给出 `{albums, pageThreads}`——旗舰（≥8 核 + ≥8GB）3 本、中端 2 本、低内存 1 本，并且 `albums × pageThreads ≤ 24` 兜住解码位图的内存峰值。`setQueueConcurrency` 会立即 `pump()` 放开被限流的待跑任务；每本内部的页并发由同一份预算里的 `pageThreads` 覆盖 `calcConcurrency`。
- 任务列表持久化在 `jmf.download.tasks`（`readVersioned` / `writeVersioned`）；`onEvent` 的逐页进度不进盘，只在状态/标题/错误变化时防抖写入。启动时 `running` / `pending` 一律降级 `paused`，不自动偷跑。
- 「全部继续」（`resumeAllTasks`）把 `paused` / `error` 任务逐个 `enqueueDownload`；「全部暂停」（`pauseAllTasks`）取消 controller、`clearQueue()` 并撤下前台服务通知。

## 后台下载（Android 前台服务）

Capacitor 的 `KeepRunning` 只保证 WebView 不被主动销毁；没有前台服务时，系统在锁屏数分钟后会冻结进程，`setTimeout` / `fetch` 全部停摆，队列看起来"卡住"。

```mermaid
flowchart LR
  JS[useDownloadTask] --> KS[keepAlive.syncKeepAlive]
  KS --> P[DownloadKeepAlivePlugin]
  P --> S[DownloadKeepAliveService dataSync]
  S --> N[常驻低优先级通知 + PARTIAL_WAKE_LOCK]
  P -.stop.-> S
```

- `android/app/src/main/java/com/jmfmobile/DownloadKeepAliveService.java`：`foregroundServiceType="dataSync"` 的 `Service`，`onStartCommand` 处理 START / UPDATE / STOP，`START_STICKY`；通知 `setOngoing(true)`、`setSilent(true)`、`IMPORTANCE_LOW`，点击回 `MainActivity`。
- `DownloadKeepAlivePlugin.java`：`start/update/stop` 转发到服务并持有 `PARTIAL_WAKE_LOCK`（限时 6h，`handleOnDestroy` 释放）；另暴露 `isIgnoringBatteryOptimizations` / `requestIgnoreBatteryOptimizations`。
- 清单新增 `FOREGROUND_SERVICE`、`FOREGROUND_SERVICE_DATA_SYNC`、`WAKE_LOCK`、`POST_NOTIFICATIONS`、`REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`；R8 对 Plugin / Service 两个类 `keep`。
- Web 侧 `src/web/download/keepAlive.ts`：`syncKeepAlive({done,total})` 在首个任务开跑时 `start`，之后按 1s 节流 `update`，队列排空（`useDownloadTask` 的 `finally`）或「全部暂停」时 `stop`；`settings.backgroundDownload` 关闭则完全不启动服务。非 Android 平台直接 return。
- `src/web/hooks/useDownloadKeeper.ts`：监听 `@capacitor/app` 的 `appStateChange`。回前台时把「标记为 `running` 但没有活着的 runner」的任务退回 `paused` 后重新入队（进程被冻结过时内存中的 controller 已失效），否则只 `resumeQueue()`。
