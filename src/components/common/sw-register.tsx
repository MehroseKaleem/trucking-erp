"use client";

import { useEffect } from "react";

/** Registers the service worker so the app can be installed like an app. */
export function SwRegister() {
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  }, []);
  return null;
}
