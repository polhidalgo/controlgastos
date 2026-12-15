// S&C offline support.
// - Static files (/_next/static, art, icons): cache-first, they're content-hashed.
// - Pages: network-first with a short timeout (gym "lie-fi"), falling back to the last saved copy.
// - Writes never go through here: the session logger queues them in IndexedDB and posts them to /api/sync.
const VERSION = "v1";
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

// One copy per page, whatever the query (?saved=… toasts).
const pageKey = (url) => new Request(new URL(url).origin + new URL(url).pathname);

const isLoginRedirect = (res) => res.redirected && new URL(res.url).pathname.startsWith("/login");

async function cacheFirst(request) {
  const hit = await caches.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok && res.type === "basic") (await caches.open(STATIC)).put(request, res.clone());
  return res;
}

async function savePage(url, res) {
  if (res.ok && res.type === "basic" && !isLoginRedirect(res) && (res.headers.get("content-type") || "").includes("text/html")) {
    await (await caches.open(PAGES)).put(pageKey(url), res);
  }
}

async function networkFirst(event) {
  const { request } = event;
  const network = fetch(request).then(async (res) => {
    await savePage(request.url, res.clone());
    return res;
  });
  event.waitUntil(network.catch(() => undefined));
  const timeout = new Promise((resolve) => setTimeout(() => resolve("timeout"), NETWORK_TIMEOUT_MS));
  try {
    const first = await Promise.race([network, timeout]);
    if (first !== "timeout") return first;
    const cached = await caches.match(pageKey(request.url));
    return cached || (await network);
  } catch {
    const cached = await caches.match(pageKey(request.url));
    return cached || offlinePage();
  }
}

function offlinePage() {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Offline · S&C</title>
<style>body{margin:0;font-family:-apple-system,system-ui,sans-serif;background:#f7f5ef;color:#1e1e1e;display:grid;place-items:center;min-height:100vh;padding:24px;box-sizing:border-box}main{max-width:22rem;text-align:center}h1{font-size:1.6rem;margin:.5rem 0}p{color:#6b675e;line-height:1.45}a{display:inline-block;margin-top:1rem;background:#f2e52e;color:#1e1e1e;font-weight:800;padding:.8rem 1.4rem;border-radius:999px;text-decoration:none;border:2px solid #1e1e1e}</style></head>
<body><main><div style="font-size:2.5rem">📵</div><h1>You're offline</h1><p>This page wasn't saved on your phone yet. Sessions you've opened with signal (and today's, once you open Today) work offline — everything you log syncs when you're back online.</p><a href="/">Back to Today</a></main></body></html>`;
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
          await savePage(new URL(u, self.location.origin).href, res);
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
