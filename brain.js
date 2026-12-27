// Cérebro: agentes internos que opinam sobre cada latido. Puro (sem DOM), igual no app, no worker e nos testes.
//   Ouvido      que tipo de som é            (listen.js)
//   Identidade  rede neural: quem latiu?     (treinada aqui, com os cães do dono contra cães de fundo)
//   Intérprete  modelo geral, 10 cães        (model.js)
//   Memória     rede neural de UM cachorro   (treinada aqui, corrige o Intérprete; só pesa se passar na prova do Treinador)
//   Situação    o que o dono informou        (prior de projeto, não medido)
//   Juiz        junta tudo e admite dúvida
//   Treinador   refaz as redes a cada confirmação do dono
export const L = ['A', 'C', 'P'], H = 24, NIN = 80;
export const MIN_ID = 5, RAMP = [6, 18], SURE = .6, SURE_ID = .7;   // Memória começa a valer após 6 exemplos e vale inteira com 18
const dec = (s, T) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new T(u.buffer); };
export function unpack(D) { return { mu: dec(D.mu, Float32Array), sd: dec(D.sd, Float32Array), W: dec(D.W, Float32Array), bg: dec(D.bg, Int8Array), nb: D.nb || [atob(D.bg).length / NIN], scale: D.scale }; }

// Camada fixa: padroniza as 80 medidas e realça o que distingue um cão do outro.
export function project(D, v) {
  const z = new Float32Array(NIN), o = new Float32Array(NIN);
  for (let i = 0; i < NIN; i++) z[i] = Math.max(-4, Math.min(4, (v[i] - D.mu[i]) / D.sd[i])) || 0;
  for (let j = 0; j < NIN; j++) { let s = 0; for (let i = 0; i < NIN; i++) s += z[i] * D.W[i * NIN + j]; o[j] = s; }
  return o;
}
export const background = D => Array.from({ length: D.bg.length / NIN }, (_, i) => Float32Array.from(D.bg.subarray(i * NIN, (i + 1) * NIN), q => q / D.scale));

const rng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const softmax = z => { const m = Math.max(...z), e = z.map(v => Math.exp(v - m)), s = e.reduce((a, b) => a + b, 0); return e.map(v => v / s); };

// Rede 80 -> 24 (tanh) -> nc, retropropagação com Adam. `base` = logits que ela corrige.
export function train(X, t, nc, w, { seed = 0, epochs = 200, wd = .02, base = null, zero = false, noise = .3, lr = .01 } = {}) {
  const r = rng(seed * 7919 + 17), n = X.length, gs = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.283185307 * r());
  const tab = Float32Array.from({ length: 8192 }, gs), sum = w.reduce((a, b) => a + b, 0);
  const S = [NIN * H, H, H * nc, nc], P = S.map(k => new Float32Array(k)), M = S.map(k => new Float32Array(k)), Q = S.map(k => new Float32Array(k)), G = S.map(k => new Float32Array(k));
  for (let i = 0; i < P[0].length; i++) P[0][i] = gs() / Math.sqrt(NIN);
  if (!zero) for (let i = 0; i < P[2].length; i++) P[2][i] = gs() * .1;
  const x = new Float32Array(NIN), a = new Float32Array(H), k = new Float32Array(H);
  for (let e = 1; e <= epochs; e++) {
    G.forEach(g => g.fill(0));
    for (let s = 0; s < n; s++) {
      const X_ = X[s]; let o = r() * 8192 | 0;
      for (let i = 0; i < NIN; i++) x[i] = X_[i] + noise * tab[o++ & 8191];
      a.set(P[1]);
      for (let i = 0; i < NIN; i++) { const v = x[i], b = i * H; for (let j = 0; j < H; j++) a[j] += v * P[0][b + j]; }
      const z = new Array(nc).fill(0).map((_, c) => P[3][c] + (base ? base[s][c] : 0));
      for (let j = 0; j < H; j++) { a[j] = Math.tanh(a[j]); k[j] = r() > .2 ? 1.25 : 0; const v = a[j] * k[j]; for (let c = 0; c < nc; c++) z[c] += v * P[2][j * nc + c]; }
      const p = softmax(z), ws = w[s] / sum; p[t[s]] -= 1;
      for (let c = 0; c < nc; c++) { p[c] *= ws; G[3][c] += p[c]; }
      for (let j = 0; j < H; j++) { let g = 0; const v = a[j] * k[j]; for (let c = 0; c < nc; c++) { g += p[c] * P[2][j * nc + c]; G[2][j * nc + c] += v * p[c]; } k[j] = g * k[j] * (1 - a[j] * a[j]); G[1][j] += k[j]; }
      for (let i = 0; i < NIN; i++) { const v = x[i], b = i * H; for (let j = 0; j < H; j++) G[0][b + j] += v * k[j]; }
    }
    const c1 = 1 - .9 ** e, c2 = 1 - .99 ** e;
    for (let q = 0; q < 4; q++) { const l2 = q === 0 ? wd * 4 / NIN : q === 2 ? wd : 0, p = P[q], g = G[q], m = M[q], u = Q[q];
      for (let i = 0; i < p.length; i++) { const d = g[i] + l2 * p[i]; m[i] = .9 * m[i] + .1 * d; u[i] = .99 * u[i] + .01 * d * d; p[i] -= lr * (m[i] / c1) / (Math.sqrt(u[i] / c2) + 1e-6); } }
  }
  return { P, nc };
}
export function forward(net, x) {
  const { P, nc } = net, h = new Array(H), z = Array.from(P[3]);
  for (let j = 0; j < H; j++) { let s = P[1][j]; for (let i = 0; i < NIN; i++) s += x[i] * P[0][i * H + j]; h[j] = Math.tanh(s); for (let c = 0; c < nc; c++) z[c] += h[j] * P[2][j * nc + c]; }
  return { h, z };
}

const logp = p => L.map(k => Math.log(Math.max(.01, p[k])));
// Exemplo confirmado pelo dono: medidas, opinião do Intérprete na hora e o significado (ou null, se só disse quem latiu).
export const makeMemory = (v, general, y) => ({ k: 2, x: Array.from(v, q => +q.toPrecision(4)), g: logp(general).map(q => +q.toFixed(3)), y });
export const valid = e => e?.k === 2 && e.x?.length === NIN && e.g?.length === 3;

const avg = a => a[0].map((_, i) => a.reduce((s, v) => s + v[i], 0) / a.length);
// Amostra espalhada por todo o histórico: mantém o treino leve no celular, com latidos antigos e novos.
const thin = (a, n) => a.length <= n ? a : Array.from({ length: n }, (_, i) => a[Math.floor((i + 1) * a.length / n) - 1]);
const count = y => { const n = [0, 0, 0]; y.forEach(c => n[c]++); return n; };

// Identidade: cada cão de fundo é uma classe própria, e "outro" é a soma deles.
function trainId(D, dogs) {
  const K = dogs.filter(d => d.ex.length >= MIN_ID); if (!K.length) return null;
  const X = [], t = [], B = background(D), k = K.length, nc = k + D.nb.length;
  K.forEach((d, c) => thin(d.ex, 64).forEach(e => { X.push(project(D, e.x)); t.push(c); }));
  let o = 0; D.nb.forEach((m, j) => { for (let i = 0; i < m; i++) { X.push(B[o++]); t.push(k + j); } });
  const n = new Array(nc).fill(0); t.forEach(c => n[c]++);
  const nets = [0, 1].map(s => train(X, t, nc, t.map(c => 1 / n[c]), { seed: s, epochs: 100, wd: .05, noise: .6 }));
  const P2 = new Float32Array(H * (k + 1)); for (let j = 0; j < H; j++) for (let c = 0; c < nc; c++) P2[j * (k + 1) + Math.min(c, k)] += nets[0].P[2][j * nc + c] / (c < k ? 1 : nc - k);
  return { ids: K.map(d => d.id), n: K.map(d => d.ex.length), nets, view: { P: [nets[0].P[0], nets[0].P[1], P2], nc: k + 1 } };   // view: só para o desenho
}

// Memória: corrige os logits do Intérprete com o jeito deste cachorro.
const SEEN = 2, GRID = [0, .25, .5, .75, 1], TOL = .1, FOLDS = 4;
const fit = (X, y, g, q, seeds, epochs) => { const n = count(y); return seeds.map(s => train(X, y, 3, y.map((c, i) => q[i] / Math.sqrt(n[c])), { seed: s, epochs, wd: .1, zero: true, base: g })); };
// Significado que o dono (quase) não ensinou fica com a chance dada pelo Intérprete; a rede só reparte o resto.
function recall(nets, x, g, seen) {
  const G = softmax(g), f = nets.map(n => forward(n, x)), o = avg(f.map(q => softmax(q.z.map((v, i) => v + g[i])))); let a = 0, b = 0;
  seen.forEach((s, i) => { if (s) { a += G[i]; b += o[i]; } }); return { p: o.map((v, i) => seen[i] ? v * a / (b || 1) : G[i]), h: f[0].h };
}
const blend = (own, g, w) => { const G = softmax(g); return softmax(own.map((v, i) => w * Math.log(Math.max(v, 1e-4)) + (1 - w) * Math.log(Math.max(G[i], 1e-4)))); };
function trainMem(D, all) {
  const lab = all.filter(e => L.includes(e.y)), keep = new Set(L.flatMap(c => thin(lab.filter(e => e.y === c), 40))), E = lab.filter(e => keep.has(e));
  const y = E.map(e => L.indexOf(e.y)), n = count(y), seen = n.map(c => c >= SEEN); if (lab.length <= RAMP[0] || seen.filter(Boolean).length < 2) return null;
  const X = E.map(e => project(D, e.x)), g = E.map(e => e.g), q = y.map(() => 1), loss = GRID.map(() => 0), N = E.length; let tot = 0;
  // Prova: treina sem um bloco seguido (latidos do mesmo dia ficam juntos) e confere nele se a Memória ajuda ou atrapalha.
  for (let f = 0; f < FOLDS; f++) {
    const I = y.map((_, i) => i), out = i => Math.floor(i * FOLDS / N) === f, tr = I.filter(i => !out(i)), at = a => tr.map(i => a[i]), sn = count(at(y)).map(c => c >= SEEN);
    const nets = sn.filter(Boolean).length > 1 ? fit(at(X), at(y), at(g), at(q).fill(1), [f], 80) : null;
    I.filter(out).forEach(i => { const own = nets ? recall(nets, X[i], g[i], sn).p : softmax(g[i]), w = 1 / Math.sqrt(n[y[i]]); tot += w;
      GRID.forEach((v, j) => loss[j] -= w * Math.log(Math.max(.02, blend(own, g[i], v)[y[i]])));
      q[i] = Math.max(.2, Math.min(1, 3 * blend(own, g[i], .5)[y[i]])); });   // rótulo que ninguém entende (talvez um toque errado) pesa menos
  }
  const best = Math.min(...loss) / tot, trust = GRID[loss.findLastIndex(v => v / tot <= best + TOL)];
  return { n: lab.length, seen, trust, nets: fit(X, y, g, q, [0, 1, 2], 120) };
}
const print = ex => { let h = 5381; const s = JSON.stringify(ex); for (let i = 0; i < s.length; i++) h = h * 33 ^ s.charCodeAt(i) | 0; return s.length + ':' + h; };
// Treinador: devolve redes novas. dogs = [{id, ex:[...]}]. `cache` (Map) evita refazer a Memória de quem não mudou.
export function trainAll(D, dogs, cache = null) {
  const P = dogs.map(d => ({ id: d.id, ex: d.ex.filter(valid) })), out = { id: trainId(D, P), mem: {} };
  for (const d of P) { const k = cache && print(d.ex), c = cache?.get(d.id), m = c && c.k === k ? c.m : trainMem(D, d.ex); cache?.set(d.id, { k, m }); if (m) out.mem[d.id] = m; }
  return out;
}

// Transforma a nota da rede em chance real de o nome estar certo. Ajustado com cães fora dos latidos de fundo, metade latidos do dono e metade de estranhos.
// Mudou trainId ou brain-data.js? Precisa ajustar de novo.
export const CAL = { s: .983, k: -.529, n: -.654, b: 3.03 };
export function identify(nets, x) {
  if (!nets?.id) return null;
  const I = nets.id, k = I.ids.length, f = I.nets.map(n => forward(n, x)), P = avg(f.map(q => softmax(q.z))).slice(0, k), s = P.map(p => Math.log(Math.max(1e-4, p) / Math.max(1e-4, 1 - p))), b = P.indexOf(Math.max(...P));
  const q = 1 / (1 + Math.exp(-(CAL.b + CAL.s * s[b] + CAL.k * Math.log(Math.min(40, I.n[b])) + CAL.n * Math.log(Math.min(3, k))))), rest = 1 - P[b] || 1, p = P.map((v, i) => i === b ? q : (1 - q) * v / rest), other = Math.max(0, 1 - p.reduce((a, v) => a + v, 0));
  return { ids: I.ids, p, other, best: I.ids[b], conf: Math.max(q, other), stranger: other > .5, sure: other <= .5 && q >= SURE_ID, score: s[b], h: f[0].h, net: I.view };
}
// Junta Intérprete + Memória. Só áudio.
export function interpret(nets, dogId, x, general) {
  const g = logp(general), m = nets?.mem?.[dogId]; if (!m) return { p: softmax(g), own: null, weight: 0 };
  const { p: own, h } = recall(m.nets, x, g, m.seen), w = m.trust * Math.max(0, Math.min(1, (m.n - RAMP[0]) / (RAMP[1] - RAMP[0])));
  return { p: w ? blend(own, g, w) : softmax(g), own, weight: w, h, net: m.nets[0] };
}
export function judge(audio, prior) {
  const q = audio.map((v, i) => v * prior[L[i]]), s = q.reduce((a, b) => a + b, 0), p = q.map(v => v / s), b = p.indexOf(Math.max(...p));
  return { p: { A: p[0], C: p[1], P: p[2] }, conf: p[b], sure: p[b] >= SURE && audio[b] > 1 / 3 };
}

// Latidos seguidos costumam ter o mesmo motivo: soma as opiniões dos últimos trechos (até 3, em 1 minuto).
// O expoente desconta que trechos vizinhos se repetem. Medido com cão fora do treino, som de casa simulado, mesmas 321 gravações: 219 -> 243 acertos.
export const POOL = { n: 3, ms: 60000, a: .75 };
export function pool(list) {
  if (list.length < 2) return list[0].slice();
  const z = list[0].map((_, i) => POOL.a * list.reduce((s, p) => s + Math.log(Math.max(1e-4, p[i])), 0)), m = Math.max(...z), e = z.map(v => Math.exp(v - m)), t = e.reduce((a, b) => a + b, 0);
  return e.map(v => v / t);
}
