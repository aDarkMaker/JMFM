/** Dev-only CORS bridge: rewrite absolute http(s) URLs to the local Bun proxy. */
import {config} from '@/config';

/** Ports served by `bun run dev:web` in this repo (see scripts/dev-web.ts). */
const DEV_PORTS = new Set(['3000', '3001']);

export const DEV_PROXY_PATH = '/__proxy';

/**
 * Hosts the dev proxy may relay: the configured API/CDN/domain servers plus the
 * domain-discovery buckets the app resolves at runtime. Deriving these from
 * `app-config` keeps the proxy in sync when a domain is rotated.
 */
const CONFIGURED_HOSTS = new Set<string>(
  [
    ...config.domains.api,
    ...config.domains.cdn,
    ...config.domains.html,
    config.domains.fallbackCdn,
  ].map((host) => host.toLowerCase())
);

/** Domain-server buckets are not listed in `domains`; they are fixed upstreams. */
const EXTRA_HOST_SUFFIXES = ['bytepluses.com'];

export function isAllowedProxyHost(host: string): boolean {
  const lower = host.toLowerCase();
  if (CONFIGURED_HOSTS.has(lower)) return true;
  // The API also mirrors to sub-domains of the CDN hosts (cdn-msp2, cdn-msp3).
  for (const configured of CONFIGURED_HOSTS) {
    if (lower.endsWith(`.${configured}`)) return true;
  }
  return EXTRA_HOST_SUFFIXES.some(
    (suffix) => lower === suffix || lower.endsWith(`.${suffix}`)
  );
}

/**
 * True when the page itself is served by the local dev server, so the browser
 * enforces CORS and every cross-origin API/CDN call needs the proxy.
 * Capacitor (`https://localhost`) and `file:` builds stay untouched.
 */
export function isDevWebOrigin(): boolean {
  if (typeof location === 'undefined') return false;
  if (location.protocol !== 'http:') return false;
  return DEV_PORTS.has(location.port);
}

export function devProxyUrl(url: string): string {
  const parsed = (() => {
    try {
      return new URL(url);
    } catch {
      return null;
    }
  })();
  if (!parsed) return url;
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return url;
  // Already rewritten (blob:, data:, relative) — leave alone.
  if (!isAllowedProxyHost(parsed.hostname)) return url;
  return `${DEV_PROXY_PATH}?u=${encodeURIComponent(parsed.toString())}`;
}

/** Rewrites only in the dev-web origin; a no-op everywhere else. */
export function applyDevProxy(url: string): string {
  return isDevWebOrigin() ? devProxyUrl(url) : url;
}
