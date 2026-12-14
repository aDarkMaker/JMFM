# Networking & API Channel

Data fetching favors the mobile API channel over the HTML channel, because the latter's domains are frequently blocked by DNS.

## HttpClient Interface

`src/core/net/http.ts` defines the uniform networking interface:

- **Domain rotation**: each domain is tried over `https://` first, then `http://` as fallback.
- **URL list**: accepts a URL list and tries each in turn until one succeeds.
- **Retry**: each URL can be retried N times (default 3) with a configurable interval; `retryable` distinguishes 4xx (no retry) from 5xx/429 (retry).
- **Binary / text**: `getBytes` / `getBytesWithUrls` return `FetchResult` (`bytes` or native-passed `base64`); `bytesOf` decodes lazily.

```typescript
export interface HttpClient {
  getBytes(url, headers?): Promise<FetchResult>;
  getBytesWithUrls(urls, headers?): Promise<FetchResult>;
}
```

### FetchHttpClient (Web)

`src/core/net/fetch-http.ts` is built on the browser `fetch` API and is the default at runtime on Web; each request times out via `AbortSignal.timeout`:

```typescript
const http = new FetchHttpClient({timeoutMs: 15000, maxRetries: 2});
const resp = await http.getBytes(url, {Referer, Accept});
```

### NativeHttpClient (Capacitor device)

`src/core/net/native-http.ts` implements the same interface on `CapacitorHttp` (the native networking stack), bypassing WebView CORS for on-device downloads; it falls back to the WebView `fetch` when the native stack fails:

```typescript
import {createHttpClient} from '../src/core/net';

// On device: NativeHttpClient (native stack, with fetch fallback)
// On Web: FetchHttpClient
const http = createHttpClient({timeoutMs: 15000, maxRetries: 2});
```

Binary responses (`responseType: 'arraybuffer'`) come back as Base64 strings and are stored in `FetchResult.base64` for direct write-through (no decode-then-re-encode).

### Unified Retry

`requestWithRetry` in `src/core/net/retry.ts` centralizes the "URL list × per-URL retry" loop shared by the Fetch and native implementations; the axios client (`scripts/shared/axios-http.ts`) is used by Node scripts only.

## ApiClient

`src/core/api/client.ts` wraps the API channel; `src/core/api/parse.ts` holds the pure parsing functions.

### Dynamic Domain Refresh

The domain server returns an AES-encrypted list of domains:

1. Fetch from each entry of `apiDomainServers` (from config).
2. Strip the non-ASCII prefix, then decrypt with `domainServerSecret` using AES-256-ECB.
3. Parse the `Server` array from the JSON and use it for subsequent requests.

The probe result is shared at module scope (`sharedDomains`), so multiple `ApiClient` instances probe at most once, with an inlined Promise deduplicating concurrent triggers.

```typescript
const domains = await api.refreshDomains();
// e.g. ['www.cdnhjk.net', 'www.cdngwc.cc', ...]
```

### Token Generation

Every request generates:

```text
token = md5(ts + APP_TOKEN_SECRET)
tokenparam = ts, apiTokenVersion
```

`ts` is the current second-level timestamp; secrets come from config; `apiTokenVersion` is the API protocol version (distinct from the app version).

### Request & Decryption

The `/album` and `/chapter` endpoints:

1. Build `https://{domain}{path}?{query}` and attach token headers.
2. The response is `{code, data}`, where `data` is an AES-encrypted string.
3. The decryption key is the 32-byte ASCII of `md5(ts + APP_DATA_SECRET)`.
4. Parse the decrypted JSON into album / chapter data.

Under rate limiting the source may return `code=200` with empty/corrupted `data`; `req` regenerates `ts`/`token` and retries after 2s (up to 3 attempts).

### Image URL Construction

CDN domains rotate by `photoId % CDN count`:

```text
https://{cdn[photoId % len]}/media/photos/{photoId}/{fileName}
```

## Configuration

Relevant settings live in the `domains` and `app` sections of `src/config/app-config.json`: HTML/API/CDN domains, domain server URLs, all secrets, request headers, timeouts and retries.

## Request gating and deduplication

A cold start that fires `/categories`, `/categories/filter`, and a fan-out of `/album` calls trips source rate limits (empty `data` triggers retries), so the UI layer converges them in three ways:

1. **Album detail dedupe**: `src/web/library/albumTags.ts` exposes `fetchAlbumTagsFor` / `fetchAlbumTagsBatch` with an in-memory + `STORAGE_KEYS.tagCachePrefix` disk cache, a shared in-flight Promise per `albumId`, and a `DETAIL_FETCH_CONCURRENCY=3` worker pool. `daily` and Home enrichment both go through it, so the same album is never fetched twice.
2. **Bounded cold pool**: `fetchMissingTags` in `src/web/library/dailyFetch.ts` enriches at most `MAX_DETAIL_FETCH=12` candidates; the grid only ranks six cards and the pool tail is enriched on demand.
3. **Staggered secondary requests**: `CategoryGrid` and `WeeklyHotRow` render skeletons first and request via `IntersectionObserver` (`rootMargin: 200px`) once near the viewport, so taxonomy and weekly hot never race the recommendation pagination.

`__tests__/feed.test.ts` covers chip dedupe and page merging; network counts need a manual cold-start check in the Network panel as described in `docs/en/development/verify.md`.

## dev:web CORS proxy

The source API/CDN send no `Access-Control-Allow-Origin`, so a browser on `dev:web` is blocked at preflight and only ever shows empty states. The local dev server therefore exposes a same-origin forwarder:

- `scripts/dev-web.ts` registers `'/__proxy'`: it reads the absolute URL from `?u=`, `fetch`es it server-side and mirrors status, body and non-hop response headers. Forwarding **drops** `host`, `origin`, `referer`, `connection`, `content-length`, `accept-encoding` and `sec-fetch-*`, while keeping every other request header (including the `Token` / `Tokenparam` auth headers and upstream `Accept`).
- Hosts are allowlisted by `isAllowedProxyHost` in `src/core/net/dev-proxy.ts`: `domains.api / cdn / html / fallbackCdn` from `app-config.json` plus their subdomains, and the domain-discovery bucket `*.bytepluses.com`. Anything else gets 403; non-http(s) schemes get 400.
- `src/core/net/fetch-once.ts` and cover fetching both go through `applyDevProxy(url)`, which rewrites to `/__proxy?u=…` only when `location.protocol === 'http:'` and the port is `3000/3001`. Capacitor (`https://localhost`) and `file:` builds never trigger it, so production pays nothing.
- Images still load via `<img src>` (not subject to CORS); only `fetch`-style requests take the proxy.

## In-app updates

- Download `version.json` and `JMFM.apk` by GitHub Release tag
- APK is streamed in chunks (native slices the whole CapacitorHttp base64; web streams via the response reader) with incremental SHA-256 computed on the fly; the cached file is verified against `version.json.apkSha256` and cleaned up on mismatch
- Signing: see `docs/en/development/setup.md`
