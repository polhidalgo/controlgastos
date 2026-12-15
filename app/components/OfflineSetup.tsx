"use client";

import { useEffect } from "react";

/** Registers the service worker (production only) and asks it to keep the given pages for offline use. */
export default function OfflineSetup({ precache = [] }: { precache?: string[] }) {
  const urls = precache.join("|");
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then(() => navigator.serviceWorker.ready)
      .then((reg) => {
        if (urls) reg.active?.postMessage({ type: "precache", urls: urls.split("|") });
      })
      .catch(() => {});
  }, [urls]);
  return null;
}
