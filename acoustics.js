// Motor acústico: usado igual no navegador e no treino (Node).
// Entrada sempre em Float32Array mono a 16 kHz.
export const SR = 16000;
const N = 512, HOP = 160;               // janela 32 ms, passo 10 ms
const HANN = Float32Array.from({ length: N }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / (N - 1)));

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a), h = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = i; k < i + h; k++) {
        const xr = re[k + h] * cr - im[k + h] * ci, xi = re[k + h] * ci + im[k + h] * cr;
        re[k + h] = re[k] - xr; im[k + h] = im[k] - xi; re[k] += xr; im[k] += xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

// Reamostragem com média (passa-baixa simples) + interpolação.
export function resample(x, from) {
  if (from === SR) return x;
  const r = from / SR, out = new Float32Array(Math.floor(x.length / r)), H = 12;
  const fc = Math.min(1, 1 / r) * .95, W = Math.ceil(H * Math.max(1, r));
  for (let i = 0; i < out.length; i++) {
    const c = i * r, a = Math.max(0, Math.ceil(c - W)), b = Math.min(x.length - 1, Math.floor(c + W));
    let s = 0, g = 0;
    for (let k = a; k <= b; k++) {
      const d = k - c, p = Math.PI * d * fc, w = (d ? Math.sin(p) / p : 1) * (.5 + .5 * Math.cos(Math.PI * d / (W + 1)));
      s += x[k] * w; g += w;
    }
    out[i] = g ? s / g : 0;
  }
  return out;
}

const median = a => { if (!a.length) return 0; const s = [...a].sort((p, q) => p - q); return s[s.length >> 1]; };
const mean = a => a.length ? a.reduce((p, q) => p + q, 0) / a.length : 0;
const std = a => { const m = mean(a); return Math.sqrt(mean(a.map(v => (v - m) ** 2))); };

export function frames(x) {
  const out = [], re = new Float32Array(N), im = new Float32Array(N);
  for (let p = 0; p + N <= x.length; p += HOP) {
    let e = 0;
    for (let i = 0; i < N; i++) { re[i] = x[p + i] * HANN[i]; im[i] = 0; }
    fft(re, im);
    const mag = new Float32Array(N / 2);
    for (let i = 5; i < N / 2; i++) { mag[i] = re[i] * re[i] + im[i] * im[i]; e += mag[i]; }   // corta < 150 Hz
    out.push({ p, e, db: 10 * Math.log10(e + 1e-9), mag });
  }
  return out;
}

// Tom fundamental: candidatos por autocorrelação normalizada em cada quadro e,
// depois, o caminho mais contínuo ao longo do latido (evita saltos de oitava).
const LO = 8, HI = 107, PW = 480;              // 2000 Hz .. 150 Hz, janela 30 ms
const R = new Float32Array(HI + 2);
function candidates(x, sq, p) {
  if (p + PW + HI + 1 >= x.length) p = x.length - PW - HI - 2;
  if (p < 0) return [];
  const e0 = sq[p + PW] - sq[p];
  if (e0 < 1e-9) return [];
  let max = 0;
  for (let l = LO - 1; l <= HI + 1; l++) {
    let s = 0; for (let i = p, z = p + PW; i < z; i++) s += x[i] * x[i + l];
    R[l] = s / Math.sqrt(e0 * (sq[p + l + PW] - sq[p + l]) + 1e-12);
  }
  const c = [];
  for (let l = LO; l <= HI; l++) if (R[l] > .2 && R[l] > R[l - 1] && R[l] >= R[l + 1]) {
    const a = R[l - 1], b = R[l], d = R[l + 1], q = a - 2 * b + d, o = q ? .5 * (a - d) / q : 0;
    c.push({ f: SR / (l + o), h: Math.min(1, b - .25 * (a - d) * o) }); if (b > max) max = b;
  }
  return c.filter(q => q.h > max * .7).slice(0, 8);
}
function track(x, sq, seg) {
  const C = seg.map(f => candidates(x, sq, f.p)), S = [], B = [];
  C.forEach((c, t) => {
    S.push([]); B.push([]);
    c.forEach((q, i) => {
      const own = q.h + .06 * Math.log2(q.f / 150) ; let best = 0, from = -1;    // leve preferência pelo período curto
      if (t) C[t - 1].forEach((r, k) => { const v = S[t - 1][k] - Math.min(.6, .8 * Math.abs(Math.log2(q.f / r.f))); if (from < 0 || v > best) { best = v; from = k; } });
      S[t][i] = own + best; B[t][i] = from;
    });
  });
  const out = seg.map(() => ({ f: 0, h: 0 })); let k = -1;
  for (let t = C.length - 1; t >= 0; t--) {
    if (!C[t].length) { k = -1; continue; }
    if (k < 0) k = S[t].indexOf(Math.max(...S[t]));
    out[t] = C[t][k]; k = B[t][k];
  }
  return out;
}

// Separa cada latido pelo contorno de energia. Limiares relativos ao trecho.
export function segment(x, fr = frames(x)) {
  if (fr.length < 5) return [];
  const s = fr.map(f => f.db).sort((a, b) => a - b), peak = s[Math.floor(s.length * .995)], floor = s[Math.floor(s.length * .1)];
  if (peak - floor < 9) return [];
  const th = Math.max(floor + 6, peak - 18), segs = [];
  let a = -1, gap = 0;
  fr.forEach((f, i) => {
    if (f.db > th) { if (a < 0) a = i; gap = 0; }
    else if (a >= 0 && ++gap > 4) { segs.push([a, i - gap]); a = -1; gap = 0; }
  });
  if (a >= 0) segs.push([a, fr.length - 1 - gap]);
  // latidos emendados: corta em vales de 9 dB abaixo dos dois picos vizinhos
  const out = [], cut = ([i, j]) => {
    let bi = -1, bd = 9;
    if (j - i >= 16) {
      const L = [], Rr = []; let m = -1e9;
      for (let k = i; k <= j; k++) L[k] = m = Math.max(m, fr[k].db);
      m = -1e9; for (let k = j; k >= i; k--) Rr[k] = m = Math.max(m, fr[k].db);
      for (let k = i + 6; k <= j - 6; k++) { const d = Math.min(L[k], Rr[k]) - fr[k].db; if (d > bd) { bd = d; bi = k; } }
    }
    if (bi < 0) out.push([i, j]); else { cut([i, bi - 1]); cut([bi + 1, j]); }
  };
  segs.forEach(cut);
  return out.filter(([i, j]) => j - i >= 5);
}

export const FEATS = ['dur', 'f0', 'f0sd', 'harm', 'centroid', 'peakf', 'spread', 'flat', 'low', 'high', 'attack', 'modul'];

// Bandas mel (24, 200..7600 Hz) e cosseno para os coeficientes cepstrais.
const NB = 24, NC = 12, melf = f => 1127 * Math.log(1 + f / 700), imel = m => 700 * (Math.exp(m / 1127) - 1);
const EDGE = Array.from({ length: NB + 2 }, (_, i) => imel(melf(200) + (melf(7600) - melf(200)) * i / (NB + 1)) * N / SR);
const FB = Array.from({ length: NB }, (_, b) => {
  const [a, c, d] = [EDGE[b], EDGE[b + 1], EDGE[b + 2]], w = [];
  for (let i = Math.ceil(a); i <= d && i < N / 2; i++) { const v = i <= c ? (i - a) / (c - a) : (d - i) / (d - c); if (v > 0) w.push([i, v]); }
  return w;
});
const DCT = Array.from({ length: NC }, (_, k) => Array.from({ length: NB }, (_, b) => Math.cos(Math.PI * (k + 1) * (b + .5) / NB) * Math.sqrt(2 / NB)));
const melbands = m => FB.map(w => { let s = 0; for (const [i, v] of w) s += m[i] * v; return s; });
const cep = E => { const top = Math.max(...E), L = E.map(v => Math.log(Math.max(v, top * 1e-5) + 1e-20)); return DCT.map(r => r.reduce((s, c, b) => s + c * L[b], 0)); };
const quant = (a, q) => { if (!a.length) return 0; const s = [...a].sort((p, r) => p - r), i = q * (s.length - 1), k = Math.floor(i); return s[k] + (i - k) * ((s[k + 1] ?? s[k]) - s[k]); };
const slope = a => { const n = a.length; if (n < 3) return 0; const m = mean(a); let s = 0, d = 0; a.forEach((v, i) => { const t = i / (n - 1) - .5; s += t * (v - m); d += t * t; }); return s / d; };
const NP = 6;                                    // pontos do contorno temporal
const thirds = a => Array.from({ length: NP }, (_, k) => { const i = Math.floor(k * a.length / NP); return mean(a.slice(i, Math.max(i + 1, Math.floor((k + 1) * a.length / NP)))); });

export function features(x, fr, [a, b], sq = squares(x)) {
  const seg = fr.slice(a, b + 1), top = Math.max(...seg.map(f => f.db)), hz = SR / N;
  const tr = track(x, sq, seg), li = seg.map((f, i) => i).filter(i => seg[i].db > top - 12), loud = li.map(i => seg[i]), P = li.map(i => tr[i]);
  const v = P.filter(q => q.h > .45 && q.f), f0 = v.length ? median(v.map(q => q.f)) : 0;
  const avg = new Float32Array(N / 2); loud.forEach(f => f.mag.forEach((m, i) => avg[i] += m / f.e));
  let t = 0, c = 0, pk = 5, lo = 0, hi = 0, lg = 0;
  for (let i = 5; i < N / 2; i++) { t += avg[i]; c += avg[i] * i * hz; if (avg[i] > avg[pk]) pk = i; if (i * hz < 600) lo += avg[i]; if (i * hz > 2000) hi += avg[i]; lg += Math.log(avg[i] + 1e-9); }
  c /= t; let sp = 0; for (let i = 5; i < N / 2; i++) sp += avg[i] * (i * hz - c) ** 2;
  const cents = seg.map(f => { let s = 0; for (let i = 5; i < N / 2; i++) s += f.mag[i] * i * hz; return Math.log2(s / f.e); });
  const lc = li.map(i => cents[i]), lf = f0 ? v.map(q => Math.log2(q.f / f0)) : [];
  // trecho principal: do primeiro ao último quadro a menos de 12 dB do pico
  const i0 = li[0], i1 = li[li.length - 1], core = seg.slice(i0, i1 + 1), ct = tr.slice(i0, i1 + 1);
  let last = 0; const fc = ct.map(q => (q.h > .45 && f0 ? last = Math.log2(q.f / f0) : last));
  const mid = Math.max(1, core.length >> 1), avgm = A => { const s = new Float32Array(N / 2); A.forEach(f => f.mag.forEach((m, i) => s[i] += m / f.e)); return cep(melbands(s)); };
  const m1 = avgm(core.slice(0, mid)), m2 = avgm(core.slice(-mid));
  return {
    dur: (b - a + 1) * .01, f0, f0sd: lf.length > 2 ? std(lf) : 0, harm: median(P.map(q => q.h)),
    centroid: c, peakf: pk * hz, spread: Math.sqrt(sp / t), flat: Math.exp(lg / (N / 2 - 5)) / (t / (N / 2 - 5)),
    low: lo / t, high: hi / t, attack: seg.findIndex(f => f.db === top) / seg.length, modul: std(lc),
    t0: fr[a].p / SR, db: top,
    core: core.length * .01, f0hi: lf.length ? quant(lf, .95) : 0, f0lo: lf.length ? quant(lf, .05) : 0, f0sl: slope(fc),
    jit: fc.length > 2 ? mean(fc.slice(1).map((q, i) => Math.abs(q - fc[i]))) : 0, voiced: v.length / P.length,
    harmsd: std(P.map(q => q.h)), ctsl: slope(cents.slice(i0, i1 + 1)),
    esd: std(core.map(f => f.db)), fc: thirds(fc), hc: thirds(ct.map(q => q.h)), ec: thirds(seg.map(f => Math.max(-30, f.db - top))), cc: thirds(cents.slice(i0, i1 + 1).map(q => q - Math.log2(c))),
    mfcc: cep(melbands(avg)), dmfcc: m2.map((q, i) => q - m1[i])
  };
}
const squares = x => { const s = new Float64Array(x.length + 1); for (let i = 0; i < x.length; i++) s[i + 1] = s[i] + x[i] * x[i]; return s; };

// Resume uma sequência de latidos: mediana de cada medida + ritmo.
// Desconta o ruído de fundo (média dos 10% de quadros mais fracos) de cada quadro.
function denoise(fr) {
  const q = [...fr].sort((a, b) => a.e - b.e).slice(0, Math.max(3, fr.length / 10 | 0)), n = new Float32Array(N / 2);
  q.forEach(f => { for (let i = 5; i < N / 2; i++) n[i] += f.mag[i] / q.length; });
  return fr.map(f => { const mag = new Float32Array(N / 2); let e = 1e-12; for (let i = 5; i < N / 2; i++) { mag[i] = Math.max(f.mag[i] - 1.5 * n[i], f.mag[i] * .02); e += mag[i]; } return { ...f, mag, e }; });
}
export function analyse(x) {
  const f0r = frames(x), sq = squares(x), segs = f0r.length ? segment(x, f0r) : [], fr = segs.length ? denoise(f0r) : f0r, barks = segs.map(s => features(x, fr, s, sq));
  if (!barks.length) return null;
  const o = { n: barks.length, barks };
  FEATS.forEach(k => o[k] = median(barks.map(b => b[k])));
  const f = barks.map(b => b.f0).filter(Boolean); o.f0 = f.length ? median(f) : 0;
  const iv = barks.slice(1).map((b, i) => b.t0 - (barks[i].t0 + barks[i].dur)).filter(g => g < 3);
  o.gap = iv.length ? median(iv) : null;
  return o;
}

export const VEC = ['dur', 'f0', 'f0sd', 'harm', 'centroid', 'peakf', 'spread', 'flat', 'low', 'high', 'attack', 'modul'];
const LOGS = ['dur', 'core', 'f0', 'centroid', 'peakf', 'spread', 'flat'];
const sc = (b, k) => LOGS.includes(k) ? Math.log2(b[k] || (k === 'f0' ? 500 : 1e-4)) : b[k];
export const vector = o => VEC.map(k => sc(o, k));

// Medidas deixadas de fora: as que mudam muito com microfone/ruído ou com a
// duração da gravação, e as repetidas (saída menor generalizou melhor a cães novos).
const SKIP = /^((var_)?(flat|spread|high|low|peakf)|ratio_pf|n|esd|core|single|f0lo|f0hi|[dv]mfcc([7-9]|1\d)|mfcc(9|1\d))$/;
// Vetor fixo do modelo: [nome, valor]. Não usa volume absoluto nem ruído de fundo.
const ONE = [...VEC, 'core', 'f0hi', 'f0lo', 'f0sl', 'jit', 'voiced', 'harmsd', 'ctsl', 'esd'];
const VAR = ['dur', 'f0', 'harm', 'centroid', 'peakf', 'spread', 'low', 'high', 'db'];
function pairs(o) {
  const B = o.barks, out = [], put = (k, v) => { if (!SKIP.test(k)) out.push([k, Number.isFinite(v) ? v : 0]); };
  ONE.forEach(k => put(k, median(B.map(b => sc(b, k)))));
  VAR.forEach(k => put('var_' + k, std(B.map(b => sc(b, k)))));
  ['f0', 'dur', 'centroid', 'harm'].forEach(k => { const s = B.map(b => sc(b, k)); put('q10_' + k, quant(s, .1)); put('q90_' + k, quant(s, .9)); put('step_' + k, s.length > 1 ? mean(s.slice(1).map((v, i) => Math.abs(v - s[i]))) : 0); });
  ['fc', 'hc', 'ec', 'cc'].forEach(k => { for (let i = 0; i < NP; i++) put(k + i, median(B.map(b => b[k][i]))); });
  for (let i = 0; i < NC; i++) put('mfcc' + (i + 1), median(B.map(b => b.mfcc[i])));
  for (let i = 0; i < NC; i++) put('dmfcc' + (i + 1), median(B.map(b => b.dmfcc[i])));
  for (let i = 0; i < NC; i++) put('vmfcc' + (i + 1), std(B.map(b => b.mfcc[i])));
  const g = B.slice(1).map((b, i) => Math.max(.01, b.t0 - B[i].t0 - B[i].dur)), G = g.filter(q => q < 3), lg = G.map(q => Math.log2(q + .05));
  put('gap', Math.log2((G.length ? median(G) : 1.5) + .05)); put('gap_lo', lg.length ? quant(lg, .2) : .6); put('gap_hi', lg.length ? quant(lg, .8) : .6);
  put('var_gap', std(lg)); put('long', g.length ? g.filter(q => q > 1).length / g.length : 1);
  put('duty', G.length ? median(B.map(b => b.dur)) / (median(B.map(b => b.dur)) + median(G)) : .1);
  put('single', B.length === 1 ? 1 : 0); put('n', Math.log2(B.length));
  put('ratio_cf', sc(o, 'centroid') - sc(o, 'f0')); put('ratio_pf', sc(o, 'peakf') - sc(o, 'f0'));
  return out;
}
// Nomes das posições de vec(), obtidos de um latido fictício.
export const VEC_NAMES = pairs({ n: 1, barks: [new Proxy({}, { get: (_, k) => ['fc', 'hc', 'ec', 'cc', 'mfcc', 'dmfcc'].includes(k) ? new Array(NC).fill(0) : 1 })], centroid: 1, f0: 1, peakf: 1 }).map(p => p[0]);
export const vec = o => pairs(o).map(p => p[1]);
