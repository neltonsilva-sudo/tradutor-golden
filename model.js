// Classificador A (estranho/alerta), C (sozinho/quer contato), P (brincadeira).
// Pesos em model-data.js, gerados por treino/train.py. Não editar os pesos à mão.
import * as Ac from './acoustics.js';
import D from './model-data.js';

const dec = (s, T) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new T(u.buffer); };
// Um ou mais conjuntos de pesos ("parts"); com mais de um, vale a média das opiniões. Arquivo de um conjunto só continua aceito.
const load = D => ({
  nf: D.nf, eps: D.eps, members: D.members, mu: dec(D.mu, Float32Array), sd: dec(D.sd, Float32Array),
  lin: Object.fromEntries(['lr', 'dl'].filter(k => D[k]).map(k => [k, { w: dec(D[k].w, Float32Array), b: D[k].b }])),
  et: D.et && { root: dec(D.et.root, Uint32Array), f: dec(D.et.f, Uint16Array), t: dec(D.et.t, Float32Array), r: dec(D.et.r, Uint32Array), q: dec(D.et.q, Uint16Array) },
});
const PARTS = (D.parts || [D]).map(load), NF = PARTS[0].nf, VEC = (D.parts?.[0] || D).vec;

const LOG = ['dur', 'f0', 'centroid', 'peakf', 'spread', 'flat'];
const KEYS = ['dur', 'f0', 'f0sd', 'harm', 'centroid', 'peakf', 'spread', 'flat', 'low', 'high', 'attack', 'modul'];
const std = a => { const m = a.reduce((p, q) => p + q, 0) / a.length; return Math.sqrt(a.reduce((p, q) => p + (q - m) ** 2, 0) / a.length); };
function baseVec(a) {
  const v = KEYS.map(k => LOG.includes(k) ? Math.log2(k === 'f0' ? a.f0 || 500 : Math.max(a[k], 1e-4)) : a[k]);
  v.push(Math.log2((a.gap ?? 1.5) + .05), Math.log2(a.n), std(a.barks.map(b => b.db)), std(a.barks.map(b => Math.log2(b.centroid))));
  return v;
}
const softmax = z => { const m = Math.max(...z), e = z.map(v => Math.exp(v - m)), s = e[0] + e[1] + e[2]; return e.map(v => v / s); };

function linear({ w, b }, z) {
  return softmax([0, 1, 2].map(c => { let s = b[c]; for (let i = 0; i < NF; i++) s += w[c * NF + i] * z[i]; return s; }));
}
function trees(ET, x) {
  let a = 0, c = 0;
  for (const r of ET.root) {
    let i = r; while (ET.f[i] !== 65535) i = x[ET.f[i]] <= ET.t[i] ? i + 1 : ET.r[i];
    a += ET.q[2 * ET.r[i]]; c += ET.q[2 * ET.r[i] + 1];
  }
  const n = 65535 * ET.root.length; a /= n; c /= n; return [a, c, Math.max(0, 1 - a - c)];
}

// Probabilidades a partir do vetor de medidas já pronto.
export function predictVec(v) {
  if (v.length !== NF) throw new Error(`model.js: esperava ${NF} medidas, recebeu ${v.length}`);
  const x = Float32Array.from(v, q => Number.isFinite(q) ? q : 0), L = [0, 0, 0];
  for (const { mu, sd, lin, et, members, eps } of PARTS) {
    const z = Array.from(x, (q, i) => Math.max(-5, Math.min(5, (q - mu[i]) / sd[i])));
    for (const k of members) (k === 'et' ? trees(et, x) : linear(lin[k], z)).forEach((p, c) => { L[c] += Math.log(p + eps) / members.length / PARTS.length; });
  }
  const p = softmax(L.map((l, c) => D.temp * l + D.bias[c]));
  return { A: p[0], C: p[1], P: p[2] };
}

// Classes com peso igual na calibração: quem conhece o contexto (personal.js) aplica a chance prévia.
export function predict(analise) {
  if (!analise) return { A: 1 / 3, C: 1 / 3, P: 1 / 3 };
  return predictVec(VEC === 'base' ? baseVec(analise) : Ac.vec(analise));
}

// Qualidade do som, 0..1. Abaixo de 0,5 o app deve dizer que não tem certeza, qualquer que seja predict().
// `ev` é o evento da Stream depois de clean(): ev.keep = parte do som forte que era latido (0..1) e ev.snr = latido acima do ruído, em dB.
// Sem clean() vale a regra antiga: voz humana por cima (ev.human). Medido com cão fora do treino: com keep < 0,3 o acerto "com certeza"
// cai para perto de 57%; acima disso fica perto de 69%.
const ramp = (v, zero, um) => Math.max(0, Math.min(1, (v - zero) / (um - zero)));
export function quality(analise, ev) {
  if (!analise?.n) return 0;
  const puro = Number.isFinite(ev?.keep) ? ramp(ev.keep, 0, .6) : ramp(ev?.human ?? 0, .35, .05);
  return Math.min(puro, ramp(ev?.snr ?? 60, 2, 10));
}
