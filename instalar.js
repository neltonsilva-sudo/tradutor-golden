// Instalação no iPhone: ensina a adicionar à Tela de Início e, no app já instalado, guarda tudo para abrir sem internet.
const $ = id => document.getElementById(id), nav = navigator;
export const installed = nav.standalone === true || matchMedia('(display-mode: standalone)').matches;
const apple = /iPhone|iPad|iPod/.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
const note = (t, go) => { $('appNote').hidden = !t; $('appMsg').textContent = t; $('appGo').hidden = !go; $('appGo').onclick = go || null; };

export function setup() {
  $('install').hidden = installed || !apple;
  if (!installed || !nav.serviceWorker) return;
  nav.storage?.persist?.().catch(() => {});
  const first = !nav.serviceWorker.controller; let moving = false;
  nav.serviceWorker.addEventListener('message', ({ data: d }) => { if (d?.golden === 'baixando' && first) note(`Preparando o uso sem internet: ${Math.round(100 * d.done / d.total)}%. Deixe o app aberto.`); });
  nav.serviceWorker.addEventListener('controllerchange', () => { if (moving) location.reload(); else if (first) { note('Pronto: o app já funciona sem internet.'); setTimeout(() => note(''), 8000); } });
  nav.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(r => {
    const offer = () => { if (r.waiting && nav.serviceWorker.controller) note('Há uma versão nova do app.', () => { moving = true; r.waiting?.postMessage('atualizar'); }); };
    const watch = w => w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(); if (w.state === 'redundant' && first && !r.active) note('Ainda não consegui guardar o app para uso sem internet. Ele tenta de novo na próxima abertura.'); });
    offer(); watch(r.installing); r.addEventListener('updatefound', () => watch(r.installing));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}); });
  }).catch(e => console.warn('uso sem internet indisponível', e));
}

// Tela acesa enquanto escuta: se o iPhone bloqueia, o microfone para.
let lock = null, want = false;
export async function awake(v) {
  want = v; if (!v) { lock?.release().catch(() => {}); lock = null; return; }
  try { const l = await nav.wakeLock?.request('screen'); if (want) lock = l; else l?.release(); } catch { /* sem suporte ou economia de energia */ }
}
document.addEventListener('visibilitychange', () => { if (want && !document.hidden) awake(true); });
