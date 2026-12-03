"use client";

import { useEffect } from "react";
import { STORAGE_KEYS } from "@/lib/listOps";

/** Registra o service worker que deixa o app abrir sem internet. */
export function RegisterServiceWorker() {
  useEffect(() => {
    // Em desenvolvimento o cache atrapalharia o recarregamento automático.
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  return null;
}

/** Na tela de login: apaga a lista e as páginas guardadas no aparelho. */
export function ClearOfflineData() {
  useEffect(() => {
    Object.values(STORAGE_KEYS).forEach((key) => localStorage.removeItem(key));
    navigator.serviceWorker?.controller?.postMessage("limpar");
    if ("caches" in window) {
      caches.keys().then((keys) => keys.filter((k) => k.startsWith("paginas")).forEach((k) => caches.delete(k)));
    }
  }, []);
  return null;
}
