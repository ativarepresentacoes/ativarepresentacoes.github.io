// Service worker do app Ativa Clientes.
// Guarda o programa e as bibliotecas para abrir sem internet.
// Os dados (clientes, viagens) continuam no armazenamento do navegador, não aqui.
// O mapa de fundo NÃO é guardado: sem internet, o mapa aparece cinza, mas lista, semana e GPS funcionam.
const V = "ativa-app-v6";
const LOCAL = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png"];
const CDN = [
  "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css",
  "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/layers.png",
  "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/layers-2x.png",
  "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js"
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(V).then(c => Promise.all([
    ...LOCAL.map(u => c.add(u).catch(() => {})),
    ...CDN.map(u => fetch(u, { mode: "cors" }).then(r => r.ok && c.put(u, r)).catch(() => {}))
  ])).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Página do programa: tenta a internet primeiro (pega a versão nova), sem internet usa a guardada.
  if (req.mode === "navigate" && url.origin === location.origin) {
    e.respondWith(fetch(req).then(r => {
      if (r.ok) { const cp = r.clone(); caches.open(V).then(c => c.put("./index.html", cp)); }
      return r;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match("./index.html"))));
    return;
  }

  // Bibliotecas (Leaflet, JSZip) e arquivos do app: usa a cópia guardada.
  if (CDN.includes(req.url) || (url.origin === location.origin && /\.(png|webmanifest|js)$/.test(url.pathname))) {
    e.respondWith(caches.match(req.url).then(r => r || fetch(req)));
  }
  // Todo o resto (mapa de fundo, fontes, Google Maps) vai direto para a internet.
});
