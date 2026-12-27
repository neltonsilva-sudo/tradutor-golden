// Gerado por tools/gerar_sw.py. Não edite app/sw.js à mão: mude tools/sw.modelo.js e gere de novo.
// Guarda o app inteiro no aparelho para abrir sem internet. Só é ligado no app instalado (ver instalar.js).
const FILES = {
 "acoustics.js": "aa5d8face01a8549",
 "app.js": "34c114e4459d129a",
 "brain-data.js": "2ef7244d608244c5",
 "brain.js": "6ed23d80bb1f6cfa",
 "brain3d.js": "fd1ff80217a1bffc",
 "brainview.js": "2536757afe27bd26",
 "cena.js": "9c8873959db8bd96",
 "clean-data.js": "74db0178d2a3e153",
 "clean.js": "f2bf2b4ab5ea3c58",
 "clips.js": "62f844ddacaaa10b",
 "img/fundo.jpg": "ffcf336775f2a72c",
 "img/golden.jpg": "29279d6b08728c19",
 "img/icone-180.png": "dba270c7476d94b9",
 "img/icone-192.png": "4bcb90f69dd3e321",
 "img/icone-512.png": "49a8894809021f13",
 "index.html": "17ca650ebbf71dc2",
 "instalar.js": "c9e53da578c18706",
 "listen.js": "27305cebcf0e8ed5",
 "manifest.webmanifest": "04ae0deec7ba198b",
 "model-data.js": "518a05991be86b31",
 "model.js": "f45f9325fa246200",
 "perfil.js": "6a98059755ba10dc",
 "personal.js": "bbf76b156141bb62",
 "photo-worker.js": "8b69c77a1477f1b5",
 "photo.js": "f18bc40406e5de86",
 "phrases.js": "086b3fc4c0625115",
 "style.css": "02dfd97695ab9295",
 "tap.js": "a4d94ca4f5100584",
 "trainer.js": "390ab0f5b8554848",
 "vendor/audio_bundle.mjs": "89e8706ed169753d",
 "vendor/audio_wasm_internal.js": "5f5b88294e33ebb7",
 "vendor/audio_wasm_internal.wasm": "b5fe7c323bcb6b4d",
 "vendor/fotos/UTIF.js": "290e83d171a73f60",
 "vendor/fotos/libheif-bundle.mjs": "14edb3c35672a4d5",
 "vendor/fotos/pako.min.js": "29cfa0542b9864b6",
 "vendor/three.min.js": "65b912cfd2342caa",
 "vendor/yamnet.tflite": "4d8b4a53282dc83e",
 "voz/0712d2d0.mp3": "61a6c372c220c86f",
 "voz/0d223358.mp3": "6df04341879936f9",
 "voz/26c51f59.mp3": "4e80b057244f7dd1",
 "voz/4889f3f2.mp3": "fb5ff11f8cfdc42c",
 "voz/55415a9b.mp3": "49fed4d0767035b6",
 "voz/56d7d5b4.mp3": "78439f03d25ef98e",
 "voz/59ecdcfd.mp3": "b25b30c87c1f470c",
 "voz/5b4346f5.mp3": "dd7b2cc869d5061b",
 "voz/6647039f.mp3": "905cb1c175b55def",
 "voz/6e8cdf1c.mp3": "ab14a47085b4e8ec",
 "voz/7603d4d0.mp3": "b0051db3350c4450",
 "voz/81252926.mp3": "5fa702348917e8cf",
 "voz/85936082.mp3": "3b37072b2e015400",
 "voz/9355f932.mp3": "ae7572d8a15b47ca",
 "voz/9a808800.mp3": "2654564a030d0ff1",
 "voz/a6870dee.mp3": "ef7c985d624eb8dc",
 "voz/a8fe2fae.mp3": "7e77eae29fc8321f",
 "voz/bc1b4d0b.mp3": "681978b8e541fff8",
 "voz/c99f0d42.mp3": "ed7301605b48d1ea",
 "voz/e6b9322b.mp3": "b44cfa8edc3f57b1",
 "voz/eb87f566.mp3": "53d2ea1880de6388",
 "voz/ebbc852e.mp3": "bb9d208a281dc277",
 "voz/ec485148.mp3": "e5df41751c182d60",
 "voz/f85404c0.mp3": "2aa0d61c1e6e732b",
 "voz/fffcb20c.mp3": "1beec87ed8d62e92"
};
const APP = 'golden-app', FONTS = 'golden-fontes', at = p => new URL(p, registration.scope).href, key = p => at(p) + '?h=' + FILES[p];
const tell = async m => { for (const c of await clients.matchAll({ includeUncontrolled: true })) c.postMessage(m); };
const sha = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(v => v.toString(16).padStart(2, '0')).join('').slice(0, 16);

// Baixa só o que mudou e confere cada arquivo, para nunca misturar versões.
async function fill() {
  const c = await caches.open(APP), have = new Set((await c.keys()).map(r => r.url)), todo = Object.keys(FILES).filter(p => !have.has(key(p)));
  let done = 0; const next = async () => { for (let p; p = todo.shift();) {
    const r = await fetch(at(p), { cache: 'no-cache' }); if (!r.ok) throw Error(p + ' ' + r.status);
    const b = await r.arrayBuffer(); if (await sha(b) !== FILES[p]) throw Error('versão trocando: ' + p);
    await c.put(key(p), new Response(b, { headers: { 'content-type': r.headers.get('content-type') || '' } })); done++; tell({ golden: 'baixando', done, total: done + todo.length });
  } };
  await Promise.all([next(), next(), next(), next()]);
}
addEventListener('install', e => e.waitUntil(fill()));
addEventListener('activate', e => e.waitUntil((async () => {
  const c = await caches.open(APP), keep = new Set(Object.keys(FILES).map(key)); for (const r of await c.keys()) if (!keep.has(r.url)) await c.delete(r);
  await clients.claim();
})()));
addEventListener('message', e => { if (e.data === 'atualizar') skipWaiting(); });

// O iPhone pede áudio em pedaços (Range) e recusa a resposta inteira.
async function part(r, range) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(range); if (!m || !(m[1] || m[2])) return r;
  const b = await r.arrayBuffer(), n = b.byteLength, a = m[1] ? +m[1] : Math.max(0, n - m[2]), z = m[1] && m[2] ? Math.min(+m[2], n - 1) : n - 1;
  if (a > z) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${n}` } });
  return new Response(b.slice(a, z + 1), { status: 206, headers: { 'content-type': r.headers.get('content-type'), 'content-range': `bytes ${a}-${z}/${n}`, 'content-length': z - a + 1, 'accept-ranges': 'bytes' } });
}
addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url); if (q.method !== 'GET') return;
  if (/^fonts\.(googleapis|gstatic)\.com$/.test(u.host)) return e.respondWith((async () => {
    const c = await caches.open(FONTS), hit = await c.match(q); if (hit) return hit; const r = await fetch(q); if (r.ok || r.type === 'opaque') c.put(q, r.clone()); return r; })());
  if (!q.url.startsWith(registration.scope)) return;
  const p = decodeURIComponent(u.origin + u.pathname).slice(registration.scope.length) || 'index.html'; if (!Object.hasOwn(FILES, p)) return;
  e.respondWith((async () => { const r = await (await caches.open(APP)).match(key(p)); if (!r) return fetch(q); const g = q.headers.get('range'); return g ? part(r, g) : r; })());
});
