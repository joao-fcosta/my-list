// Deixa o app abrir sem internet: páginas com "rede primeiro, cópia se falhar"
// e arquivos estáticos do Next com "cópia primeiro" (os nomes mudam a cada versão).
const PAGES = "paginas-v1";
const ASSETS = "arquivos-v1";
const MAX_ASSETS = 300;
const NETWORK_TIMEOUT = 4000;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key !== PAGES && key !== ASSETS) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

// Ao sair da conta a página pede para apagar as cópias com dados pessoais.
self.addEventListener("message", (event) => {
  if (event.data === "limpar") event.waitUntil(caches.delete(PAGES));
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/app-icon/") ||
    url.pathname === "/icon.svg" ||
    url.pathname === "/apple-icon"
  ) {
    event.respondWith(cacheFirst(request));
    return;
  }

  if (
    request.mode === "navigate" &&
    !url.pathname.startsWith("/auth/") &&
    url.pathname !== "/login" &&
    url.pathname !== "/inicio"
  ) {
    event.respondWith(networkFirst(event, request, url));
  }
});

async function cacheFirst(request) {
  const cache = await caches.open(ASSETS);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok && response.type === "basic") {
    await cache.put(request, response.clone());
    trim(cache);
  }
  return response;
}

async function networkFirst(event, request, url) {
  const cache = await caches.open(PAGES);
  const key = url.origin + url.pathname; // ignora ?repetido=1 e afins
  const network = fetch(request).then(async (response) => {
    // Só guarda páginas de verdade (não redirecionamentos para o login).
    // Nem a apresentação mostrada no lugar da lista para quem saiu da conta.
    if (response.ok && response.type === "basic" && !response.redirected && !response.headers.has("x-sem-offline")) {
      await cache.put(key, response.clone());
    }
    return response;
  });
  // Mesmo se a cópia responder antes, termina de atualizá-la em segundo plano.
  event.waitUntil(network.catch(() => {}));

  const cached = await cache.match(key);
  try {
    if (!cached) return await network;
    // Sinal fraco no mercado: não deixa a tela em branco esperando a rede.
    return await Promise.race([
      network,
      new Promise((resolve) => setTimeout(() => resolve(cached), NETWORK_TIMEOUT)),
    ]);
  } catch {
    return cached ?? (await cache.match(url.origin + "/")) ?? offlinePage();
  }
}

function offlinePage() {
  return new Response(
    `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Sem conexão</title><body style="font:16px system-ui;padding:40px 24px;text-align:center;color:#1b1f1c;background:#f4f3ee">
<h1 style="font-size:1.4rem">Sem conexão</h1><p>Esta página ainda não foi aberta com internet neste aparelho.</p>
<p><a href="/" style="color:#1f7a4d">Abrir a lista</a></p></body></html>`,
    { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } },
  );
}

async function trim(cache) {
  const keys = await cache.keys();
  for (const key of keys.slice(0, Math.max(0, keys.length - MAX_ASSETS))) await cache.delete(key);
}
