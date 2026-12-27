// Reserva em 2D, para navegador sem WebGL (o normal é brain3d.js). Desenha a rede: medidas à esquerda, 24 neurônios no cérebro, respostas à direita. O brilho é a ativação real.
import { H, NIN } from './brain.js';
const IN = 16, G = NIN / IN;
const SPOT = Array.from({ length: H }, (_, j) => { const r = Math.sqrt((j + .6) / H), t = j * 2.39996; return [r * Math.cos(t) * .84, r * Math.sin(t) * .76]; });
// Ativação real do último latido. x: 80 entradas; parts: [{net,h,outs:[{t,v}]}], as redes que falaram.
// a0 = 16 grupos de medidas, a1 = neurônios, e1 = força da ligação, e2 = quanto o neurônio apoia a resposta (0 a 1), pull = resposta que cada neurônio mais empurra.
export function signals(x, parts) {
  const f = parts.find(p => p.net), outs = parts.flatMap(p => p.outs), a0 = Array.from({ length: IN }, (_, i) => { let s = 0; for (let q = 0; q < G; q++) s += Math.abs(x[i * G + q]); return Math.min(1, s / G / 2); });
  const e1 = Array.from({ length: IN }, () => new Array(H).fill(0)), a1 = new Array(H).fill(0), e2 = Array.from({ length: H }, () => new Array(outs.length).fill(0)), pull = new Array(H).fill('');
  if (f) {
    let m = 1e-6; for (let i = 0; i < IN; i++) for (let j = 0; j < H; j++) { let s = 0; for (let q = 0; q < G; q++) s += x[i * G + q] * f.net.P[0][(i * G + q) * H + j]; e1[i][j] = Math.abs(s); m = Math.max(m, e1[i][j]); }
    e1.forEach(r => r.forEach((v, j) => r[j] = v / m)); f.h.forEach((v, j) => { a1[j] = Math.abs(v); let b = -Infinity; f.outs.forEach((o, c) => { const w = c < f.net.nc ? v * f.net.P[2][j * f.net.nc + c] : -Infinity; if (w > b) { b = w; pull[j] = o.t; } }); });
  }
  let c0 = 0; for (const p of parts) { if (p.net) { let m = 1e-6; const n = Math.min(p.outs.length, p.net.nc); for (let j = 0; j < H; j++) { const w = Array.from({ length: n }, (_, c) => p.h[j] * p.net.P[2][j * p.net.nc + c]), mean = w.reduce((a, b) => a + b, 0) / n; w.forEach((q, c) => { const v = Math.max(0, q - mean); e2[j][c0 + c] = v; m = Math.max(m, v); }); }   // só o que apoia a resposta
    for (let j = 0; j < H; j++) for (let c = 0; c < n; c++) e2[j][c0 + c] /= m; } c0 += p.outs.length; }
  const big = Math.max(1e-6, ...Array.from(x, Math.abs)), m80 = Array.from(x, v => Math.abs(v) / big), top = [];   // as 80 medidas e as 90 ligações mais fortes delas com os neurônios
  if (f) { for (let i = 0; i < NIN; i++) for (let j = 0; j < H; j++) top.push([i, j, Math.abs(x[i] * f.net.P[0][i * H + j])]); top.sort((a, b) => b[2] - a[2]); top.length = 90; const t = top[0][2] || 1; top.forEach(q => q[2] /= t); }
  return { a0, a1, e1, e2, m80, top, outs, pull, net: !!f, rows: parts.map(p => p.outs.length) };
}
export function brainView(cv) {
  const g = cv.getContext('2d'), calm = matchMedia('(prefers-reduced-motion:reduce)').matches; let now = null, t0 = 0, raf = 0;
  const outline = (x, y, w, h) => { const P = (a, b) => [x + a * w, y + b * h], c = (...q) => g.bezierCurveTo(...q.flatMap((_, i) => i % 2 ? [] : P(q[i], q[i + 1])));
    g.beginPath(); g.moveTo(...P(-.98, .1)); c(-1.12, -.42, -.82, -.86, -.42, -.86); c(-.2, -1.1, .3, -1.08, .46, -.86); c(.86, -.86, 1.14, -.36, 1, .06); c(1.06, .42, .84, .7, .56, .66); c(.5, .9, .26, 1.02, .12, .8); c(-.1, .74, -.3, .8, -.5, .72); c(-.86, .72, -1.04, .42, -.98, .1); g.closePath(); };
  function draw(ts) {
    const d = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight; if (cv.width !== Math.round(w * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
    const s = getComputedStyle(cv), fg = s.color, hot = s.getPropertyValue('--lime').trim() || '#cfe83a'; g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
    const k = calm || !now ? 1 : Math.max(0, Math.min(1, (ts - t0) / 1300)), cx = w * .36, cy = h * .5, bw = Math.min(w * .235, h * .56), bh = Math.min(h * .45, bw * .86), xi = 12, xo = w - Math.min(170, w * .3);
    const I = Array.from({ length: IN }, (_, i) => [xi, h * (.06 + .88 * i / (IN - 1))]), N = SPOT.map(p => [cx + p[0] * bw, cy + p[1] * bh]), outs = now?.outs || [{ t: 'Alerta' }, { t: 'Companhia' }, { t: 'Brincadeira' }], O = outs.map((_, i) => [xo, h * ((i + 1) / (outs.length + 1))]);
    g.lineCap = 'round'; const line = (a, b, v, p) => { const m = (a[0] + b[0]) / 2; g.globalAlpha = .1; g.strokeStyle = fg; g.lineWidth = 1; g.beginPath(); g.moveTo(...a); g.bezierCurveTo(m, a[1], m, b[1], ...b); g.stroke(); if (v > .3 && p > 0) { g.globalAlpha = Math.min(1, v) * p; g.strokeStyle = hot; g.lineWidth = .8 + 2.6 * v; g.stroke(); } };
    g.globalAlpha = .13; g.fillStyle = fg; outline(cx, cy, bw * 1.13, bh * 1.16); g.fill(); g.globalAlpha = .55; g.strokeStyle = fg; g.lineWidth = 2.5; g.stroke();
    const p1 = Math.min(1, k * 2.2), p2 = Math.max(0, Math.min(1, k * 2.2 - 1.1));
    N.forEach((n, j) => { I.forEach((a, i) => { const v = now ? now.e1[i][j] : 0; if (v > .55 || (i + j) % 6 === 0) line(a, n, v * .8, p1); }); O.forEach((o, c) => line(n, o, now?.e2[j]?.[c] || 0, p2)); });
    const dot = (p, r, v) => { g.globalAlpha = 1; g.fillStyle = s.getPropertyValue('--dot').trim() || '#0d3a66'; g.beginPath(); g.arc(...p, r, 0, 7); g.fill(); g.strokeStyle = fg; g.lineWidth = 1.6; g.stroke(); if (v > 0) { g.globalAlpha = Math.min(1, v); g.fillStyle = hot; g.fill(); } };
    I.forEach((p, i) => dot(p, 5, now ? now.a0[i] : 0)); N.forEach((p, j) => dot(p, 5 + 3.5 * (now ? now.a1[j] * p1 : 0), now ? now.a1[j] * p1 : 0));
    O.forEach((p, i) => { const o = outs[i]; dot(p, 8, (o.v || 0) * p2); g.globalAlpha = 1; g.fillStyle = fg; g.font = `700 ${w < 480 ? 13 : 15}px Nunito,sans-serif`; g.textBaseline = 'middle'; let t = o.t; const mx = w - p[0] - 16; while (g.measureText(t).width > mx && t.length > 3) t = t.slice(0, -2) + '…'; g.fillText(t, p[0] + 14, p[1] - (o.v == null ? 0 : 8)); if (o.v != null) g.fillText(Math.round(o.v * 100) + '%', p[0] + 14, p[1] + 9); });
    g.globalAlpha = 1; raf = k < 1 ? requestAnimationFrame(draw) : 0;
  }
  const ro = new ResizeObserver(() => draw(performance.now() + 5000)); ro.observe(cv);
  const fire = (x, parts) => { now = signals(x, parts); t0 = performance.now(); if (!raf) raf = requestAnimationFrame(draw); };
  fire.clear = () => { now = null; if (!raf) raf = requestAnimationFrame(draw); }; return fire;
}
