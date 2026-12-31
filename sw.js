// Service worker do app Ativa Clientes.
// Guarda o programa, as bibliotecas e a fonte para abrir sem internet.
// Os dados (clientes, viagens) continuam no armazenamento do navegador, não aqui.
// Mapa de fundo: guarda os pedaços (blocos) do mapa que já apareceram na tela com internet,
// para mostrar as mesmas áreas sem internet. Áreas nunca vistas aparecem cinzas.
const V = "ativa-app-v410";
const MAPA = "ativa-mapa-v1";       // blocos do mapa (cache separado: não é apagado a cada versão nova)
const OCR = "ativa-ocr-v1";       // leitor de cupons (Tesseract): baixa uma vez e guarda
const MAX_BLOCOS = 6000;            // ~100 MB no máximo; os mais antigos saem primeiro
const LOCAL = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./icon-maskable-512.png"];
const CDN = [
  "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css",
  "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/layers.png",
  "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/layers-2x.png",
  "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js"
];
const FONTE = "https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap";
const ehBloco = u => /^https:\/\/server\.arcgisonline\.com\/ArcGIS\/rest\/services\/World_(Street_Map|Imagery)\/MapServer\/tile\//.test(u)
  || /^https:\/\/server\.arcgisonline\.com\/ArcGIS\/rest\/services\/Reference\/World_(Transportation|Boundaries_and_Places)\/MapServer\/tile\//.test(u)
  || /^https:\/\/tile\.openstreetmap\.org\//.test(u)
  || /^https:\/\/[a-d]?\.?basemaps\.cartocdn\.com\/rastertiles\//.test(u);
const ehOcr = u => /^https:\/\/cdn\.jsdelivr\.net\/npm\/(tesseract\.js@|tesseract\.js-core@|@tesseract\.js-data\/)/.test(u);
const ehFonte = u => u.startsWith("https://fonts.googleapis.com/") || u.startsWith("https://fonts.gstatic.com/");

self.addEventListener("install", e => {
  e.waitUntil(caches.open(V).then(c => Promise.all([
    ...LOCAL.map(u => c.add(u).catch(() => {})),
    ...CDN.map(u => fetch(u, { mode: "cors" }).then(r => r.ok && c.put(u, r)).catch(() => {})),
    fetch(FONTE).then(r => r.ok && c.put(FONTE, r)).catch(() => {})
  ])).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== MAPA && k !== OCR).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Espera a internet por no máximo "ms"; se demorar (sinal fraco na estrada), usa a cópia guardada.
const comPrazo = (p, ms) => new Promise((ok, falha) => {
  const t = setTimeout(() => falha(new Error("demorou")), ms);
  p.then(r => { clearTimeout(t); ok(r); }, er => { clearTimeout(t); falha(er); });
});

let novos = 0;
async function guardaBloco(req, r) {
  const c = await caches.open(MAPA);
  await c.put(req.url, r);
  if (++novos % 100 === 0) {           // de vez em quando, tira os blocos mais antigos
    const ks = await c.keys();
    for (let i = 0; i < ks.length - MAX_BLOCOS; i++) await c.delete(ks[i]);
  }
}

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Página do programa: tenta a internet primeiro (pega a versão nova); sem internet ou com sinal fraco, usa a guardada.
  if (req.mode === "navigate" && url.origin === location.origin) {
    const rede = fetch(req).then(r => {
      if (r.ok) { const cp = r.clone(); caches.open(V).then(c => c.put("./index.html", cp)); }
      return r;
    });
    e.respondWith(comPrazo(rede, 6000).catch(() =>
      caches.match(req, { ignoreSearch: true }).then(r => r || caches.match("./index.html")).then(r => r || rede)));
    return;
  }

  // Blocos do mapa: usa o guardado; se não tiver, busca na internet e guarda.
  if (ehBloco(req.url)) {
    e.respondWith(caches.open(MAPA).then(c => c.match(req.url)).then(r => r || fetch(req).then(res => {
      if (res.ok || res.type === "opaque") { const cp = res.clone(); e.waitUntil(guardaBloco(req, cp)); }
      return res;
    })));
    return;
  }

  // Leitor de cupons (programa e idioma português): usa o guardado; se não tiver, baixa e guarda.
  if (ehOcr(req.url)) {
    e.respondWith(caches.open(OCR).then(c => c.match(req.url).then(r => r || fetch(req).then(res => {
      if (res.ok) { const cp = res.clone(); c.put(req.url, cp); }
      return res;
    }))));
    return;
  }

  // Fonte: usa a guardada; se não tiver, busca e guarda.
  if (ehFonte(req.url)) {
    e.respondWith(caches.match(req.url).then(r => r || fetch(req).then(res => {
      if (res.ok || res.type === "opaque") { const cp = res.clone(); caches.open(V).then(c => c.put(req.url, cp)); }
      return res;
    })));
    return;
  }

  // Bibliotecas (Leaflet, JSZip) e arquivos do app: usa a cópia guardada.
  if (CDN.includes(req.url) || (url.origin === location.origin && /\.(png|webmanifest|js)$/.test(url.pathname))) {
    e.respondWith(caches.match(req.url).then(r => r || fetch(req)));
  }
  // Todo o resto (planilha, Google Maps) vai direto para a internet.
});

// toque no aviso do chat: abre o app na conversa
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const sala = (e.notification.data && e.notification.data.chat) || "1";
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(cs => {
    for (const c of cs) { if ("focus" in c) { c.postMessage({ chat: sala }); return c.focus(); } }
    return clients.openWindow("./?chat=" + encodeURIComponent(sala));
  }));
});
