// Limpeza: deixa só o latido no trecho antes de medir (analyse/vec). Voz, canto, TV, outros bichos e barulhos são abafados.
// Uma rede pequena olha o som em 32 faixas, com ~0,4 s para cada lado, e diz quanto de cada faixa é latido (0..1).
// Só abaixa o que já existe, nunca cria latido. Pesos em clean-data.js, gerados por treino/limpeza.py.
import NET from './clean-data.js';
const N = 512, HOP = 256, BINS = N / 2 + 1, SR = 16000;
const WIN = Float32Array.from({ length: N }, (_, i) => Math.sqrt(.5 - .5 * Math.cos(2 * Math.PI * i / N)));
const COS = Float32Array.from({ length: N / 2 }, (_, i) => Math.cos(2 * Math.PI * i / N)), SIN = Float32Array.from({ length: N / 2 }, (_, i) => -Math.sin(2 * Math.PI * i / N));
const REV = Uint16Array.from({ length: N }, (_, i) => { let r = 0; for (let b = 1, c = N >> 1; b < N; b <<= 1, c >>= 1) if (i & b) r |= c; return r; });
function fft(re, im) {
  for (let i = 0; i < N; i++) { const j = REV[i]; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let h = 1, st = N >> 1; h < N; h <<= 1, st >>= 1) for (let i = 0; i < N; i += 2 * h) for (let k = 0; k < h; k++) {
    const c = COS[k * st], s = SIN[k * st], a = i + k, b = a + h, xr = re[b] * c - im[b] * s, xi = re[b] * s + im[b] * c;
    re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
  }
}
const bytes = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; };
export function loadNet(D) {
  const { B, H, off } = D, mel = f => 1127 * Math.log(1 + f / 700), inv = m => 700 * (Math.exp(m / 1127) - 1), C = [];
  for (let i = 0; i < B; i++) C.push(Math.max((C[i - 1] ?? 0) + 1, inv(mel(60) + (mel(7900) - mel(60)) * i / (B - 1)) / (SR / N)));
  const lo = new Uint8Array(BINS), t = new Float32Array(BINS);       // cada raia se divide entre as faixas lo e lo+1
  for (let k = 0; k < BINS; k++) { let j = 0; while (j < B && C[j] < k) j++; if (!j) continue; if (j === B) { lo[k] = B - 2; t[k] = 1; } else { lo[k] = j - 1; t[k] = (k - C[j - 1]) / (C[j] - C[j - 1]); } }
  const l = D.l.map(({ w, k, b }) => { const q = new Int8Array(bytes(w)), s = new Float32Array(bytes(k)), W = Float32Array.from(q, (v, i) => v * s[i % s.length]); return { W, b: new Float32Array(bytes(b)) }; });
  return { B, H, off, mu: new Float32Array(bytes(D.mu)), sd: new Float32Array(bytes(D.sd)), l, lo, t };
}
const NET0 = loadNet(NET);
const quantile = (a, q) => { const s = Float64Array.from(a).sort(); return s[Math.floor(q * (s.length - 1))]; };
function layer({ W, b }, x, nx, y) {
  const ny = b.length; y.set(b);
  for (let i = 0; i < nx; i++) { const v = x[i], o = i * ny; if (v) for (let j = 0; j < ny; j++) y[j] += v * W[o + j]; }
}

export const CFG = {
  same: .95,            // 95% do som forte já é latido: devolve o próprio som, sem tocar
  min: .01,             // o que não é latido cai no máximo 40 dB, para sobrar som ambiente (analyse precisa dele)
  gate: .3,             // fora dos trechos que a escuta marcou como latido (ev.dogs), mais 10 dB abaixo
  pad: 3200,            // folga de 0,2 s em volta de cada trecho marcado
};
// audio: Float32Array 16 kHz; ev: evento da Stream (usa ev.dogs = [[início, fim], ...] em amostras, se houver).
// Grava em ev.keep quanto do som forte era latido (0..1), que quality() de model.js usa. Devolve outro som do mesmo tamanho; não altera a entrada.
export function clean(audio, ev, net = NET0, cfg = CFG) {
  const T = Math.floor((audio.length + HOP) / HOP) + 1, { B, H, off, lo, t } = net; if (audio.length < N) return audio;
  const x = new Float32Array(HOP + audio.length + 2 * N); x.set(audio, HOP);
  const Re = new Float32Array(T * BINS), Im = new Float32Array(T * BINS), E = new Float64Array(T * B), tot = new Float64Array(T), re = new Float32Array(N), im = new Float32Array(N);
  for (let f = 0; f < T; f++) {
    for (let i = 0; i < N; i++) { re[i] = x[f * HOP + i] * WIN[i]; im[i] = 0; }
    fft(re, im);
    for (let k = 0, o = f * BINS; k < BINS; k++) { Re[o + k] = re[k]; Im[o + k] = im[k]; const p = re[k] * re[k] + im[k] * im[k]; E[f * B + lo[k]] += p * (1 - t[k]); E[f * B + lo[k] + 1] += p * t[k]; tot[f] += p; }
  }
  const top = quantile(tot, .98) + 1e-12, X = new Float32Array(T * B);
  for (let f = 0; f < T; f++) for (let b = 0; b < B; b++) X[f * B + b] = (Math.max(0, Math.min(1.3, 10 * Math.log10(E[f * B + b] / top + 1e-9) / 60 + 1)) - net.mu[b]) / net.sd[b];
  // ganho por faixa
  const G = new Float32Array(T * B), h1 = new Float32Array(H), h2 = new Float32Array(H), g = new Float32Array(B), inp = new Float32Array(B * off.length);
  let kept = 0, all = 0;
  for (let f = 0; f < T; f++) {
    off.forEach((d, i) => { const q = Math.max(0, Math.min(T - 1, f + d)) * B; for (let b = 0; b < B; b++) inp[i * B + b] = X[q + b]; });
    layer(net.l[0], inp, inp.length, h1); for (let j = 0; j < H; j++) h1[j] = Math.tanh(h1[j]);
    layer(net.l[1], h1, H, h2); for (let j = 0; j < H; j++) h2[j] = Math.tanh(h2[j]);
    layer(net.l[2], h2, H, g);
    for (let b = 0; b < B; b++) { const v = 1 / (1 + Math.exp(-g[b])); G[f * B + b] = v; if (tot[f] > top * .01) { all += E[f * B + b]; kept += E[f * B + b] * v * v; } }
  }
  const keep = kept / (all || 1); if (ev) ev.keep = keep;
  if (keep >= cfg.same) return audio;                      // já era só latido: devolve o próprio som
  const y = new Float32Array(x.length), out = new Float32Array(T).fill(1);
  if (cfg.gate && ev?.dogs?.length) for (let f = 0; f < T; f++) { const c = f * HOP; if (!ev.dogs.some(([a, b]) => c >= a - cfg.pad && c <= b + cfg.pad)) out[f] = cfg.gate; }
  for (let f = 0; f < T; f++) {
    for (let k = 0, o = f * BINS; k < BINS; k++) {
      const q = f * B + lo[k], v = Math.max(cfg.min, G[q] * (1 - t[k]) + G[q + 1] * t[k]) * out[f]; re[k] = Re[o + k] * v; im[k] = -Im[o + k] * v;
      if (k && k < N / 2) { re[N - k] = re[k]; im[N - k] = -im[k]; }
    }
    fft(re, im); for (let i = 0; i < N; i++) y[f * HOP + i] += re[i] * WIN[i] / N;
  }
  return y.slice(HOP, HOP + audio.length);
}
