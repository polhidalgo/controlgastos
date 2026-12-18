// S&C offline support.
// - Static files (/_next/static, art, icons): cache-first, they're content-hashed.
// - Pages: network-first with a short timeout (gym "lie-fi"), falling back to the last saved copy.
// - Writes never go through here: the session logger queues them in IndexedDB and posts them to /api/sync.
const VERSION = "v2";
const STATIC = `sc-static-${VERSION}`;
const PAGES = `sc-pages-${VERSION}`;
const NETWORK_TIMEOUT_MS = 3500;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith("sc-") && k !== STATIC && k !== PAGES).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

const isStatic = (url) =>
  url.pathname.startsWith("/_next/static/") ||
  url.pathname.startsWith("/art/") ||
  url.pathname === "/manifest.webmanifest" ||
  /\.(png|webp|jpg|svg|ico|woff2?)$/.test(url.pathname);

// Cache only read-only Today and the offline-capable strength logger.
// Online-only forms (including /mat?id=...) never share a cached document.
const activeKey = new URL("/__sc_last_program", self.location.origin).href;
const cacheable = (url) => url.pathname === "/" || url.pathname.startsWith("/session/");
const pageKey = (url, programId) => {
  const key = new URL(url);
  key.searchParams.delete("saved");
  key.searchParams.set("__sc_program", programId);
  return key.href;
};
async function cachedPage(url) {
  const cache = await caches.open(PAGES);
  const marker = await cache.match(activeKey);
  if (marker) return cache.match(pageKey(url, await marker.text()));
}

const isLoginRedirect = (res) => res.redirected && new URL(res.url).pathname.startsWith("/login");

async function cacheFirst(request) {
  const hit = await caches.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok && res.type === "basic") (await caches.open(STATIC)).put(request, res.clone());
  return res;
}

async function savePage(url, res, html) {
  if (isLoginRedirect(res)) {
    await caches.delete(PAGES);
    return;
  }
  if (!cacheable(new URL(url)) || !res.ok || res.type !== "basic" ||
      !(res.headers.get("content-type") || "").includes("text/html")) return;
  const documentText = html ?? (await res.clone().text());
  const program = /data-sc-program="([a-f0-9-]{36})"/i.exec(documentText)?.[1];
  if (!program) return;
  const cache = await caches.open(PAGES);
  await cache.put(pageKey(url, program), res);
  await cache.put(activeKey, new Response(program));
}

async function networkFirst(event) {
  const { request } = event;
  const network = fetch(request).then(async (res) => {
    await savePage(request.url, res.clone()).catch(() => {});
    return res;
  });
  event.waitUntil(network.catch(() => undefined));
  const timeout = new Promise((resolve) => setTimeout(() => resolve("timeout"), NETWORK_TIMEOUT_MS));
  try {
    const first = await Promise.race([network, timeout]);
    if (first !== "timeout") return first;
    const cached = await cachedPage(request.url).catch(() => undefined);
    return cached || (await network);
  } catch {
    const cached = await cachedPage(request.url).catch(() => undefined);
    return cached || offlinePage();
  }
}

function offlinePage() {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Offline · S&C</title>
<style>body{margin:0;font-family:-apple-system,system-ui,sans-serif;background:#f7f5ef;color:#1e1e1e;display:grid;place-items:center;min-height:100vh;padding:24px;box-sizing:border-box}main{max-width:22rem;text-align:center}h1{font-size:1.6rem;margin:.5rem 0}p{color:#6b675e;line-height:1.45}a{display:inline-block;margin-top:1rem;background:#f2e52e;color:#1e1e1e;font-weight:800;padding:.8rem 1.4rem;border-radius:999px;text-decoration:none;border:2px solid #1e1e1e}</style></head>
<body><main><div style="font-size:2.5rem">📵</div><h1>You're offline</h1><p>Open Today and your strength sessions with signal once to use them offline. Other pages need a connection.</p><a href="/">Back to Today</a></main></body></html>`;
  return new Response(html, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/login")) return;
  // React Server Component fetches (client navigations): if they fail, Next falls back to a full page load,
  // which this worker then serves from the page cache.
  if (request.headers.get("RSC") === "1" || url.searchParams.has("_rsc")) return;
  if (isStatic(url)) event.respondWith(cacheFirst(request));
  else if (request.mode === "navigate") event.respondWith(networkFirst(event));
});

// Pages the app asks to keep (today's session, pending ones) and refreshes after a sync.
self.addEventListener("message", (event) => {
  const { type, urls } = event.data || {};
  if ((type !== "precache" && type !== "refresh") || !Array.isArray(urls)) return;
  event.waitUntil(
    Promise.all(
      urls.slice(0, 12).map(async (u) => {
        try {
          const res = await fetch(u, { credentials: "same-origin" });
          const html = await res.clone().text();
          await savePage(new URL(u, self.location.origin).href, res, html);
          if (type === "precache") {
            // Also keep the JS/CSS that page needs, so it can start offline the first time.
            const assets = [...new Set(html.match(/\/_next\/static\/[^"'\s)\\]+/g) || [])].slice(0, 80);
            const cache = await caches.open(STATIC);
            await Promise.all(
              assets.map(async (a) => {
                if (await cache.match(a)) return;
                const r = await fetch(a);
                if (r.ok) await cache.put(a, r);
              }),
            );
          }
        } catch {
          // Offline or failed: keep whatever copy we had.
        }
      }),
    ),
  );
});
