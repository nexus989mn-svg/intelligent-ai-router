// Service worker da Nexus (atalho instalável). Estratégia: SEMPRE tenta a rede primeiro,
// então o app instalado abre a versão nova assim que você publica (atualiza sozinho).
// O cache é só reserva pra abrir offline. A API (/api/) nunca é cacheada (dado sempre ao vivo).
const CACHE = "nexus-shell-v2";
self.addEventListener("install", () => self.skipWaiting());
// V63.2: ao ativar, apaga caches de versões antigas (senão o app instalado ficava preso na versão velha)
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
      await self.clients.claim();
    })(),
  ),
);
// V63.2: a página pede pro SW novo assumir na hora (atualiza sozinho sem precisar fechar o app)
self.addEventListener("message", (e) => {
  if (e.data && e.data.type === "SKIP_WAITING") self.skipWaiting();
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;     // APIs/fontes externas: não mexe
  if (url.pathname.startsWith("/api/")) return;         // API sempre ao vivo, sem cache
  e.respondWith(
    fetch(req)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        return res;
      })
      .catch(() =>
        caches.match(req).then((r) => r || (req.mode === "navigate" ? caches.match("/") : undefined)),
      ),
  );
});
