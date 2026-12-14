/** Browser/dev-server entry: HTML routes with CSS Modules (HMR off). */
import {networkInterfaces} from 'node:os';
import index from '../src/web/index.html';
import {isAllowedProxyHost} from '../src/core/net/dev-proxy';

const PORT = Number(process.env.DEV_PORT || 3000);

function lanAddress(): string | null {
  for (const list of Object.values(networkInterfaces())) {
    for (const net of list ?? []) {
      if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('169.254.')) {
        return net.address;
      }
    }
  }
  return null;
}

const lan = lanAddress();
const addr = lan ? `http://${lan}:${PORT}/` : `http://localhost:${PORT}/`;

console.log('[dev:web] Bun HTML server');
console.log(`[dev:web] desktop  ${addr}`);
console.log('[dev:web] device   bun run dev:android   (same WiFi)');
console.log('[dev:web] usb      bun run dev:android:usb');
console.log('[dev:web] browser console is streamed here');
console.log('[dev:web] HMR off — Bun CSS Modules bug (oven-sh/bun#18258); refresh to pick up edits');
console.log('[dev:web] CORS proxy /__proxy enabled (local origin only)\n');

/** Upstreams that omit CORS headers; the page reaches them through this server. */
const PROXY_HEADERS: Record<string, string> = {
  Referer: 'https://18comic.vip/',
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  Accept: '*/*',
};

const HOP_HEADERS = new Set([
  'content-encoding',
  'content-length',
  'transfer-encoding',
  'connection',
  'keep-alive',
]);

const SKIP_REQ_HEADERS = new Set([
  'host',
  'origin',
  'referer',
  'connection',
  'content-length',
  'accept-encoding',
  'sec-fetch-mode',
  'sec-fetch-site',
  'sec-fetch-dest',
]);

async function proxy(req: Request): Promise<Response> {
  const target = new URL(req.url).searchParams.get('u');
  if (!target) {
    return new Response('missing u', {status: 400});
  }
  let upstream: URL;
  try {
    upstream = new URL(target);
  } catch {
    return new Response('bad u', {status: 400});
  }
  if (upstream.protocol !== 'https:' && upstream.protocol !== 'http:') {
    return new Response('bad scheme', {status: 400});
  }
  if (!isAllowedProxyHost(upstream.hostname)) {
    return new Response('host not allowed', {status: 403});
  }
  // The API authenticates with a Token header the app sets; it must survive.
  const forwarded: Record<string, string> = {...PROXY_HEADERS};
  req.headers.forEach((value, key) => {
    if (!SKIP_REQ_HEADERS.has(key)) forwarded[key] = value;
  });
  try {
    const resp = await fetch(upstream, {headers: forwarded, redirect: 'follow'});
    const headers = new Headers();
    resp.headers.forEach((value, key) => {
      if (!HOP_HEADERS.has(key)) headers.set(key, value);
    });
    return new Response(await resp.arrayBuffer(), {status: resp.status, headers});
  } catch (e) {
    return new Response(e instanceof Error ? e.message : 'proxy failed', {status: 502});
  }
}

const server = Bun.serve({
  port: PORT,
  hostname: '0.0.0.0',
  // HMR drops CSS-module namespace objects: ReferenceError import_*_module is not defined.
  development: {hmr: false, console: true},
  routes: {
    '/__proxy': proxy,
    '/': index,
    '/*': index,
  },
});

const stop = () => {
  server.stop(true);
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
