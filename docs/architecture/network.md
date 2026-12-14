# 网络与 API 通道

数据获取优先走移动端 API 通道，而非 HTML 网页通道——后者域名频繁被 DNS 封锁。

## HttpClient 接口

`src/core/net/http.ts` 定义统一网络接口：

- **域名轮换**：每个域名先 `https://`，失败再试 `http://`。
- **URL 列表**：传入 URL 列表，逐个尝试，直到成功。
- **重试**：每个 URL 可重试 N 次（默认 3），间隔可配；`retryable` 标记区分 4xx（不重试）与 5xx/429（重试）。
- **二进制 / 文本**：`getBytes` / `getBytesWithUrls` 返回 `FetchResult`（`bytes` 或原生直传的 `base64`），`bytesOf` 惰性解码。

```typescript
export interface HttpClient {
  getBytes(url, headers?): Promise<FetchResult>;
  getBytesWithUrls(urls, headers?): Promise<FetchResult>;
}
```

### FetchHttpClient（Web）

`src/core/net/fetch-http.ts` 基于浏览器 `fetch` 实现，运行时 Web 端默认使用；单次请求用 `AbortSignal.timeout` 超时：

```typescript
const http = new FetchHttpClient({timeoutMs: 15000, maxRetries: 2});
const resp = await http.getBytes(url, {Referer, Accept});
```

### NativeHttpClient（Capacitor 真机）

`src/core/net/native-http.ts` 基于 `CapacitorHttp`（原生网络栈）实现同一接口，请求绕过 WebView 的 CORS 限制，适合真机下载；原生栈异常时自动回退到 WebView `fetch`：

```typescript
import {createHttpClient} from '../src/core/net';

// 真机上：NativeHttpClient（原生栈，含 fetch 回退）
// Web 上：FetchHttpClient
const http = createHttpClient({timeoutMs: 15000, maxRetries: 2});
```

二进制响应（`responseType: 'arraybuffer'`）由原生层返回 Base64 字符串，直接存入 `FetchResult.base64` 供落盘直写（不先行解码再二次编码）。

### 统一重试

`src/core/net/retry.ts` 的 `requestWithRetry` 收敛「URL 列表 × 单 URL 重试」双循环，Fetch 与原生实现共用；axios 客户端（`scripts/shared/axios-http.ts`）仅 Node 脚本使用。

## ApiClient

`src/core/api/client.ts` 封装 API 通道，`src/core/api/parse.ts` 提供纯解析函数。

### 动态域名刷新

域名服务器返回 AES 加密的域名列表：

1. 从 `apiDomainServers`（配置）逐个拉取。
2. 去掉非 ASCII 前缀后，用 `domainServerSecret` 做 AES-256-ECB 解密。
3. 解析 JSON 中的 `Server` 数组，作为后续请求域名。

探测结果在模块级全局共享（`sharedDomains`），多个 `ApiClient` 实例只探测一次，并以内联 Promise 去重并发触发。

```typescript
const domains = await api.refreshDomains();
// e.g. ['www.cdnhjk.net', 'www.cdngwc.cc', ...]
```

### token 生成

每次请求生成：

```text
token = md5(ts + APP_TOKEN_SECRET)
tokenparam = ts, apiTokenVersion
```

其中 `ts` 为当前秒级时间戳，密钥读自配置；`apiTokenVersion` 为 API 协议版本（区别于应用版本号）。

### 请求与解密

`/album` 与 `/chapter` 接口：

1. 拼接 `https://{domain}{path}?{query}`，携带 token 头。
2. 响应体 `{code, data}`，`data` 为 AES 加密串。
3. 解密密钥为 `md5(ts + APP_DATA_SECRET)` 的 32 字节 ASCII。
4. 解密后 JSON 解析为专辑 / 章节数据。

源站限流时可能返回 `code=200` 但 `data` 为空串/空数组或损坏密文；`req` 会重新生成 `ts`/`token` 等待 2s 后重试（最多 3 次）。

### 图片 URL 构造

图片域名按 `photoId % CDN数量` 轮换：

```text
https://{cdn[photoId % len]}/media/photos/{photoId}/{fileName}
```

## 配置项

相关配置位于 `src/config/app-config.json` 的 `domains` 与 `app` 段：HTML/API/CDN 域名、域名服务器地址、全部密钥、请求头、超时与重试。

## 请求门控与去重

冷启动同时打 `/categories`、`/categories/filter`、`/album` 会造成源站限流（返回空 `data` 触发重试），因此 UI 层做了三层收敛：

1. **album 详情去重**：`src/web/library/albumTags.ts` 提供 `fetchAlbumTagsFor` / `fetchAlbumTagsBatch`。
   内存 + `STORAGE_KEYS.tagCachePrefix` 磁盘缓存，同一 `albumId` 的 in-flight Promise 复用，批量走
   `DETAIL_FETCH_CONCURRENCY=3` 的并发池。`daily`、Home 补标签全部经此模块，绝不再出现串行 `for` 循环重复拉同一本。
2. **冷启动池上限**：`src/web/library/dailyFetch.ts` 的 `fetchMissingTags` 只补 `MAX_DETAIL_FETCH=12`
   本候选，网格只排 6 张卡，池尾按需补。
3. **次要请求错开**：`CategoryGrid` / `WeeklyHotRow` 先渲染骨架，用 `IntersectionObserver`
   （`rootMargin: 200px`）在进入视口后再请求分类与本周热门，避免与推荐池翻页抢带宽。

`__tests__/feed.test.ts` 覆盖 chip 去重与分页合并；网络次数需按 `docs/development/verify.md` 手测冷启动 Network 面板确认。

## dev:web CORS 代理

源站 API / CDN 不回 `Access-Control-Allow-Origin`，浏览器直连会被预检拦掉，`dev:web` 只剩空态。因此本地开发服务器自建一条同源转发：

- `scripts/dev-web.ts` 增 `'/__proxy'` 路由：取 `?u=` 的绝对 URL，服务端 `fetch` 后原样回传 status / body / 非逐跳响应头。转发时**排除** `host`、`origin`、`referer`、`connection`、`content-length`、`accept-encoding`、`sec-fetch-*`，其余请求头（含 `Token`、`Tokenparam` 鉴权头与上游 `Accept`）保留。
- 主机白名单由 `src/core/net/dev-proxy.ts` 的 `isAllowedProxyHost` 判定：`app-config.json` 的 `domains.api / cdn / html / fallbackCdn` 及其子域，外加域名发现桶 `*.bytepluses.com`。不在名单内返回 403，协议非 http(s) 返回 400。
- `src/core/net/fetch-once.ts` 与封面取图统一经 `applyDevProxy(url)`：仅当 `location.protocol === 'http:'` 且端口为 `3000/3001` 时改写为 `/__proxy?u=…`。Capacitor（`https://localhost`）与 `file:` 构建完全不触发，运行时零代价。
- 图片仍由 `<img src>` 直连（不受 CORS 限制），只有 `fetch` 类请求走代理。



`src/core/update/` 负责版本检查与 APK 安装：

- 按 GitHub Release tag 下载 `version.json` 与 `JMFM.apk`
- APK 流式分块下载（原生路径切片解码 CapacitorHttp 的整包 base64，web 路径走 response reader），边收边算增量 SHA-256，落盘后校验 `version.json.apkSha256`，不匹配自动清理重下
- 签名密钥见 `docs/development/setup.md`
