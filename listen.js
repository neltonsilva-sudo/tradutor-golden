// Escuta: decide QUANDO há um cachorro no som e recorta a sequência inteira.
// Tudo roda no aparelho. Entrada sempre em Float32Array mono a 16 kHz.
import { analyse } from './acoustics.js';
export const SR = 16000;
export const WIN = 15600;               // janela fixa do YAMNet (0,975 s)

// Classes procuradas por NOME, nunca por índice.
const KIND = { 'Bark': 'latido', 'Bow-wow': 'latido', 'Yip': 'ganido', 'Howl': 'uivo', 'Growling': 'rosnado', 'Whimper (dog)': 'choro' };
const HUMAN = ['Speech', 'Child speech, kid speaking', 'Conversation', 'Narration, monologue', 'Speech synthesizer',
  'Shout', 'Yell', 'Children shouting', 'Screaming', 'Whispering', 'Laughter', 'Baby laughter', 'Crying, sobbing',
  'Baby cry, infant cry', 'Singing', 'Cough', 'Sneeze'];

// Portão "é mesmo cachorro?": o YAMNet sozinho confunde gato, porco, galo, bebê, riso e batida com cachorro.
// Notas usadas: as de cachorro e, por grupo, a maior nota de cada som rival. A ordem é a dos pesos em GATE.
const DOGS = ["Dog","Bark","Bow-wow","Yip","Howl","Growling","Whimper (dog)","Canidae, dogs, wolves","Domestic animals, pets","Animal"];
const GROUPS = {
  gato: ["Cat", "Meow", "Caterwaul", "Purr", "Hiss"],
  ave_dom: ["Fowl", "Chicken, rooster", "Cluck", "Crowing, cock-a-doodle-doo", "Turkey", "Gobble", "Duck", "Quack", "Goose", "Honk"],
  passaro: ["Bird", "Bird vocalization, bird call, bird song", "Chirp, tweet", "Squawk", "Pigeon, dove", "Coo", "Crow", "Caw", "Owl", "Hoot"],
  fazenda: ["Livestock, farm animals, working animals", "Cattle, bovinae", "Moo", "Bellow", "Goat", "Bleat", "Sheep", "Horse", "Neigh, whinny"],
  porco: ["Pig", "Oink", "Snort", "Grunt"],
  selvagem: ["Roaring cats (lions, tigers)", "Roar", "Wild animals", "Frog", "Croak", "Rodents, rats, mice", "Insect", "Cricket", "Snake", "Whale vocalization"],
  fala: ["Speech", "Child speech, kid speaking", "Conversation", "Narration, monologue", "Speech synthesizer", "Babbling", "Whispering", "Chatter", "Hubbub, speech noise, speech babble"],
  grito: ["Shout", "Yell", "Children shouting", "Screaming", "Whoop", "Children playing", "Cheering", "Crowd"],
  bebe: ["Baby cry, infant cry", "Crying, sobbing", "Wail, moan", "Whimper"],
  riso: ["Laughter", "Baby laughter", "Giggle", "Snicker", "Belly laugh", "Chuckle, chortle"],
  corpo: ["Cough", "Sneeze", "Throat clearing", "Sniff", "Burping, eructation", "Hiccup", "Groan", "Sigh", "Gasp", "Wheeze"],
  ronco: ["Snoring", "Breathing", "Pant"],
  canto: ["Singing", "Song", "Vocal music", "A capella", "Choir", "Chant", "Mantra", "Child singing", "Synthetic singing", "Yodeling", "Rapping", "Humming", "Opera", "Lullaby", "Beatboxing"],
  musica: ["Music", "Musical instrument", "Guitar", "Piano", "Drum", "Percussion", "Brass instrument", "Wind instrument, woodwind instrument", "Bowed string instrument", "Synthesizer", "Flute", "Violin, fiddle", "Saxophone", "Trumpet", "Harmonica", "Accordion", "Organ", "Drum kit", "Bass drum", "Snare drum", "Didgeridoo", "Theremin"],
  impacto: ["Door", "Knock", "Slam", "Tap", "Thump, thud", "Thunk", "Whack, thwack", "Slap, smack", "Bang", "Wood", "Hammer", "Clapping", "Hands", "Finger snapping", "Walk, footsteps", "Glass", "Shatter", "Breaking", "Smash, crash", "Dishes, pots, and pans", "Cupboard open or close", "Drawer open or close", "Gunshot, gunfire", "Explosion", "Fireworks", "Firecracker", "Bouncing", "Basketball bounce", "Burst, pop", "Crack"],
  rangido: ["Creak", "Squeak", "Squeal", "Scrape", "Rub", "Scratch", "Sliding door", "Tearing", "Zipper (clothing)", "Tire squeal", "Skidding"],
  alarme: ["Alarm", "Siren", "Alarm clock", "Smoke detector, smoke alarm", "Fire alarm", "Car alarm", "Vehicle horn, car horn, honking", "Toot", "Air horn, truck horn", "Beep, bleep", "Buzzer", "Telephone", "Telephone bell ringing", "Ringtone", "Doorbell", "Ding-dong", "Bell", "Civil defense siren", "Emergency vehicle", "Police car (siren)", "Ambulance (siren)", "Train horn", "Train whistle", "Whistle", "Whistling", "Foghorn", "Reversing beeps", "Busy signal", "Dial tone"],
  motor: ["Engine", "Vehicle", "Motor vehicle (road)", "Car", "Truck", "Motorcycle", "Train", "Power tool", "Drill", "Vacuum cleaner", "Blender", "Hair dryer", "Lawn mower", "Chainsaw", "Mechanical fan", "Tools", "Sawing", "Aircraft", "Idling"],
};
const NAMES = [...DOGS.map(n => [n]), ...Object.values(GROUPS)], ND = DOGS.length;
const FAMILY = { voz: ['fala', 'grito', 'bebe', 'riso', 'corpo'], canto: ['canto', 'musica'], animal: ['gato', 'ave_dom', 'passaro', 'fazenda', 'porco', 'selvagem'], ruido: ['impacto', 'rangido', 'alarme', 'motor', 'ronco'] };
const FAM = Object.entries(FAMILY).map(([n, l]) => [n, l.map(k => ND + Object.keys(GROUPS).indexOf(k))]);

// Regressão logística por estouro de som: notas do YAMNet nas janelas que o contêm + medidas do próprio som.
// Treinada em latidos de 10 cães, sons reais de outras classes e misturas (ver tests/listen/portao). Não editar à mão.
const GATE = {"mu":[4.203,3.214,3.185,2.764,1.326,1.638,2.443,2.763,4.445,5.233,1.202,1.482,1.796,2.198,1.554,3.266,3.79,0.5862,0.7018,0.6722,0.692,0.6385,0.5986,1.783,0.9264,0.4679,1.209,0.9542,4.227,6.338,-2.11,3.737,2.788,2.759,2.359,0.9406,1.237,2.035,2.361,3.959,4.773,0.8356,1.09,1.393,1.718,1.145,2.811,3.234,0.3838,0.4734,0.4543,0.4672,0.4286,0.4096,1.352,0.6985,0.2999,0.8703,0.7077,3.754,5.807,-2.053,-2.369,-2.54,9.015,0.1948,0.6278,9.765,8.852,0.3979,0.1212,0.3675,0.2245,-0.007578,0.04921,0.7131,0.1129,2.929,-0.03899,8.743,-2.093,-0.653,-1.216,-0.4576,-0.7877,-0.2278,-0.3171,-6.991,-3.451,-3.048,-3.944,-5.842,-9.066,0.6058,0.6189,0.6257,0.623,0.6127,0.5925],"lim":[16.28,15.31,14.61,12.28,8.218,8.878,10.76,12.24,15.76,15.38,7.858,9.971,10.15,11.19,9.023,10.85,12.58,5.384,6.569,6.553,7.307,6.263,6.336,10.41,8.809,5.45,9.244,8.333,16.25,7.69,22.0,15.72,14.41,13.67,11.39,6.481,7.315,9.734,11.32,15.3,15.25,6.453,8.527,9.074,10.0,7.737,10.3,12.18,4.04,5.317,5.24,5.941,5.111,4.992,9.505,7.578,3.972,8.176,7.116,15.69,7.964,22.27,4.835,4.877,4.58,1.427,1.344,4.541,4.405,1.719,1.202,1.081,0.8975,3.571,0.3845,1.77,0.3711,5.208,3.009,29.47,21.03,17.88,11.04,9.684,9.832,8.117,8.31,21.32,15.23,14.2,16.54,20.79,24.92,1.387,1.407,1.404,1.406,1.394,1.365],"w":[0.19,-0.1497,0.3,-0.05554,-0.09317,-0.05325,-0.09125,0.005429,0.05462,-0.05123,-0.21,0.0727,0.111,-0.09661,0.1031,0.06968,0.01151,-0.06045,0.3253,-0.08974,0.2385,-0.1108,-0.1484,0.07775,-0.1548,0.2606,0.09294,-0.2154,0.08136,-0.5382,0.1101,0.195,-0.165,0.2577,-0.01243,-0.03485,-0.07574,0.04888,0.1782,0.08894,-0.02673,0.1336,-0.2849,0.1645,-0.09913,0.03322,-0.005059,0.2797,-0.3868,-0.4323,-0.08761,-0.214,-0.2255,-0.02642,-0.07495,0.1099,-0.2656,0.005771,0.1299,0.09725,0.01856,0.04593,-0.4995,0.09119,-0.05355,0.4157,-0.6882,0.6463,0.2271,0.6967,-3.362,0.2692,1.719,-0.0891,0.07938,1.8,4.137,0.07259,-0.1432,-0.03499,0.05212,-0.3563,-0.1212,-0.0861,-0.3052,-0.1597,-0.04793,-0.1094,0.04467,0.01701,0.1017,0.0005167,-0.1012,0.936,-0.7482,-0.5279,0.4156,-0.3766,0.3772],"b":-0.98548};
const lg = v => Math.log2(v + 1 / 256) + 8, l2 = v => Math.log2(Math.max(v, 1e-4));
function gate(b, mx, mn) {
  const x = [];
  for (const L of [mx.map(lg), mn.map(lg)]) { const d = Math.max(...L.slice(0, 7)), r = Math.max(...L.slice(ND)); x.push(...L, d, r, d - r); }
  x.push(l2(b.dur), l2(b.core), Math.log2(b.f0 || 500), b.f0sd, b.harm, l2(b.centroid), l2(b.spread), b.low, b.high, b.attack, b.modul, b.f0sl, b.jit, b.voiced, b.harmsd, b.esd, b.ctsl, ...b.mfcc.slice(0, 8), ...b.ec, ...b.hc);
  let z = GATE.b; for (let i = 0; i < x.length; i++) { const v = x[i] - GATE.mu[i], m = GATE.lim[i]; z += GATE.w[i] * (v > m ? m : v < -m ? -m : v || 0); }
  return 1 / (1 + Math.exp(-z));
}
// Som rival mais presente num conjunto de janelas: média das 3 maiores notas de cada família.
function rivalOf(gs) {
  let o = { nome: '', nota: 0 };
  for (const [nome, l] of FAM) {
    const t = gs.map(g => Math.max(...l.map(i => g[i]))).sort((a, b) => b - a).slice(0, 3), nota = t.reduce((a, b) => a + b, 0) / (t.length || 1);
    if (nota >= RIVAL[nome] && nota > o.nota) o = { nome, nota };
  }
  return o;
}
const RIVAL = { voz: .5, canto: .4, animal: .75, ruido: .5 };   // cachorro sozinho também rende nota de "animal"

// Ganho para que latido distante chegue ao modelo num nível comum; limitado para não inflar ruído de fundo.
function level(x, target = .5, max = 8) {
  let p = 0; for (const v of x) { const a = Math.abs(v); if (a > p) p = a; }
  const g = p > 0 ? Math.min(max, target / p) : 1, y = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) y[i] = x[i] * g;
  return y;
}

// scores: Map/objeto nome -> 0..1  =>  {dog, human, kinds, top, g}   (g = notas do portão)
export function interpret(scores) {
  const get = n => scores[n] || 0;
  const kinds = { latido: 0, choro: 0, rosnado: 0, uivo: 0, ganido: 0 };
  for (const n in KIND) kinds[KIND[n]] = Math.max(kinds[KIND[n]], get(n));
  const dog = Math.max(get('Dog'), ...Object.values(kinds));
  let human = 0; for (const n of HUMAN) human = Math.max(human, get(n));
  let top = '', best = -1; for (const n in scores) if (scores[n] > best) { best = scores[n]; top = n; }
  return { dog, human, kinds, top, g: NAMES.map(l => { let m = 0; for (const n of l) m = Math.max(m, get(n)); return m; }) };
}

// O pacote do MediaPipe envia estatísticas de uso (contagens e tempos, não áudio) ao Google a cada minuto
// e não oferece opção para desligar. Recusar esse endereço faz o próprio pacote desistir de enviar.
function blockTelemetry() {
  const f = globalThis.fetch; if (!f || f.guarded) return;
  const g = function (u, o) { return /^https:\/\/odml\.pa\.googleapis\.com\//.test(String(u?.url ?? u)) ? Promise.reject(new TypeError('telemetria bloqueada')) : f.call(globalThis, u, o); };
  g.guarded = true; globalThis.fetch = g;
}

export async function createDetector(base = './vendor/') {
  const url = f => new URL(f, new URL(base, globalThis.document?.baseURI ?? import.meta.url)).href;
  blockTelemetry();
  const { AudioClassifier } = await import(url('audio_bundle.mjs'));
  const model = await AudioClassifier.createFromOptions(
    { wasmLoaderPath: url('audio_wasm_internal.js'), wasmBinaryPath: url('audio_wasm_internal.wasm') },
    { baseOptions: { modelAssetPath: url('yamnet.tflite') }, maxResults: -1 });

  const window1 = w => {
    const s = {};
    for (const r of model.classify(level(w), SR))
      for (const c of r.classifications[0].categories) s[c.categoryName] = Math.max(s[c.categoryName] || 0, c.score);
    return s;
  };
  // Janelas de 0,975 s com passo de ~0,25 s; vale o MÁXIMO de cada classe,
  // para que um latido curto não se dilua nem caia na emenda entre janelas.
  const scores = x => {
    if (x.length <= WIN) {
      const w = new Float32Array(WIN); w.set(x, (WIN - x.length) >> 1); return window1(w);
    }
    const out = {}, n = Math.ceil((x.length - WIN) / 4000);
    for (let i = 0; i <= n; i++) {
      const a = Math.round(i * (x.length - WIN) / n), s = window1(x.subarray(a, a + WIN));
      for (const k in s) if (!(out[k] >= s[k])) out[k] = s[k];
    }
    return out;
  };
  return { scores, classify: x => interpret(scores(x)), close: () => model.close() };
}

// Ajustes da escuta (tempos em amostras a 16 kHz).
export const CFG = {
  hop: 3200,            // analisa a cada 0,2 s, janelas sobrepostas em ~80%
  on: .05,              // nota mínima de "cachorro" para abrir a sequência (ver medidas em tests/listen)
  sure: .07,            // uma única janela com esta nota já abre
  keep: .05,            // nota mínima para continuar uma sequência já aberta
  hits: 2,              // janelas necessárias dentro de `within` para abrir
  within: 5,
  human: .5,            // peso da voz humana contra a nota de cachorro
  floor: .002,          // pico abaixo disto é silêncio: nem chama o modelo
  pre: 4800,            // 300 ms guardados antes do ataque
  post: 3200,           // 200 ms depois do último som
  amb: .13,             // fração mínima de som ambiente no trecho entregue
  silence: 19200,       // 1,2 s sem cachorro encerra
  max: 128000,          // 8 s
  pass: .7,             // portão: ao menos um estouro com esta chance de ser cachorro
  mark: .4,             // estouros marcados como cachorro em `dogs`
  heard: .5,            // nota de um som rival para avisar que foi ouvido e ignorado
  quiet: 48000,         // no máximo um aviso a cada 3 s
  tail: 6400,           // 400 ms ignorados depois do mute
};
const FR = 160;         // quadro de energia: 10 ms

// Uso: const s = new Stream(detector); s.onevent = e => ...; s.onlevel = v => ...; s.push(bloco)
// s.onreject = ({nome}) => ... : som ouvido e ignorado; nome = 'voz' | 'canto' | 'animal' | 'ruido' | '' (não sei).
// Evento também traz `dogs` = [[início, fim], ...] em amostras de ev.audio onde há latido, e `rival` = {nome, nota 0..1}
// = outro som presente no trecho ('' se nenhum).
// Evento: {audio, kind, dog, conf, human, snr, t}. `human` = voz humana ao longo do trecho (0..1); `snr` = latido
// acima do som ambiente, em dB (use com quality() de model.js). `t` = início do trecho, em segundos desde a criação da Stream
// (contados pelas amostras recebidas).
// Quanto o som forte do trecho passa do som ambiente, em dB: média dos quadros a até 20 dB do pico contra os 10% mais fracos.
export function snr(x) {
  const e = []; for (let i = 0; i + FR <= x.length; i += FR) { let s = 0; for (let k = i; k < i + FR; k++) s += x[k] * x[k]; if (s > 0) e.push(s); }
  if (e.length < 10) return 0;
  e.sort((a, b) => a - b); const top = e.filter(v => v >= e.at(-1) * .01), n = e.slice(0, e.length / 10 | 0), m = a => a.reduce((p, q) => p + q, 0) / a.length;
  return Math.min(60, 10 * Math.log10(m(top) / (m(n) + 1e-9)));
}

export class Stream {
  constructor(detector, cfg = {}) {
    this.det = detector; this.cfg = { ...CFG, ...cfg };
    this.onevent = null; this.onlevel = null; this.onreject = null;
    this.now = 0;                                   // total de amostras recebidas
    this.cap = this.cfg.max + 5 * SR;               // cabe a sequência máxima com folga
    this.buf = new Float32Array(this.cap);
    this.muted = false; this.deaf = 0;              // surdo até esta amostra
    this.base = 0;                                  // nada antes daqui pode ser usado
    this.next = this.cfg.hop;
    this.recent = []; this.seq = null;
    this.log = []; this.told = -Infinity; this.run = '';
  }

  mute(on) {
    if (on) { this.muted = true; this.seq = null; this.recent = []; }
    else if (this.muted) { this.muted = false; this.#blank(this.now + this.cfg.tail); }
  }
  // Um aviso por som, e nunca mais de um a cada 3 s.
  #reject(nome) { if (this.now - this.told < this.cfg.quiet) return; this.told = this.now; this.onreject?.({ nome }); }
  #blank(until) { this.log = []; this.run = ''; this.deaf = this.base = until; this.next = until + this.cfg.hop; this.recent = []; this.seq = null; }

  push(x) {
    if (!x.length) return;
    if (this.onlevel) {
      let e = 0; for (const v of x) e += v * v;
      const db = 10 * Math.log10(e / x.length + 1e-9);
      this.onlevel(Math.min(1, Math.max(0, (db + 60) / 50)));
    }
    // Fatia nos pontos de análise, para o resultado não depender do tamanho do bloco.
    for (let i = 0; i < x.length;) {
      const lim = this.muted || this.next <= this.now ? x.length - i : Math.min(x.length - i, this.next - this.now);
      for (let k = 0; k < lim; k++) this.buf[(this.now + k) % this.cap] = x[i + k];
      this.now += lim; i += lim;
      if (!this.muted && this.now >= this.next) { this.next = this.now + this.cfg.hop; this.#step(); }
    }
  }

  // Trecho [a, b) por posição absoluta; o que é anterior a `base` vira silêncio.
  #slice(a, b) {
    const y = new Float32Array(b - a);
    for (let i = Math.max(a, this.base, this.now - this.cap, 0); i < b; i++) y[i - a] = this.buf[i % this.cap];
    return y;
  }

  // Primeiro e último quadro "alto" da janela: a até 20 dB do pico e acima do ruído de fundo.
  #active(a, b) {
    const x = this.#slice(a, b), e = [];
    for (let i = 0; i + FR <= x.length; i += FR) { let s = 0; for (let k = i; k < i + FR; k++) s += x[k] * x[k]; e.push(Math.sqrt(s / FR)); }
    const real = e.filter(v => v > 0).sort((p, q) => p - q), peak = real.at(-1) || 0, bg = real[real.length * .1 | 0] || 0;
    const th = Math.max(peak * .1, Math.min(bg * 2, peak * .5));
    const f = e.findIndex(v => v >= th), l = e.findLastIndex(v => v >= th);
    return [a + Math.max(0, f) * FR, l < 0 ? b : a + (l + 1) * FR];
  }

  #step() {
    const c = this.cfg, b = this.now, a = b - WIN, w = this.#slice(a, b);
    let p = 0; for (const v of w) p = Math.max(p, Math.abs(v));
    const r = p < c.floor ? null : this.det.classify(w);
    const s = r ? r.dog * (1 - c.human * r.human) : 0;

    if (r?.g) { this.log.push({ b, g: r.g }); while (this.log[0].b < b - c.max - 3 * SR) this.log.shift(); }
    if (!this.seq) {
      this.recent.push({ s, r, a, b }); if (this.recent.length > c.within) this.recent.shift();
      const h = this.recent.filter(v => v.s >= c.on);
      if (h.length < c.hits && !(s >= c.sure)) return this.#other(r, s);
      this.run = '';
      const [f] = this.#active(h[0].a, h[0].b);
      this.seq = { start: Math.max(this.base, 0, f - c.pre), end: 0, hits: [], all: this.recent.slice() };
      for (const v of h) this.#hit(v);
    } else { this.seq.all.push({ r, b }); if (s >= c.keep) this.#hit({ s, r, a, b }); }
    const q = this.seq;
    if (b - q.end >= c.silence || b - q.start >= c.max) this.#emit();
  }

  // Sem cachorro à vista: avisa quando outro som aparece com clareza em duas janelas seguidas.
  #other(r, s) {
    const n = r?.g && s < this.cfg.on ? rivalOf([r.g]) : null, nome = n && n.nota >= this.cfg.heard ? n.nome : '';
    if (nome && nome === this.run) this.#reject(nome);
    this.run = nome;
  }

  // Estouros de som do trecho com a chance de cada um ser cachorro; null se não há como medir (detector sem notas).
  #bursts(audio, start) {
    if (!this.log.length) return null;
    return (analyse(audio)?.barks || []).map(b => {
      const a = b.t0 * SR, m = start + a + b.dur * SR / 2, w = this.log.filter(v => v.b >= m + 1200 && v.b - WIN <= m - 1200);
      if (!w.length) return { a, b: a, p: 0 };
      const at = i => w.map(v => v.g[i]), mx = NAMES.map((_, i) => Math.max(...at(i))), mn = NAMES.map((_, i) => at(i).reduce((p, q) => p + q, 0) / w.length);
      return { a, b: a + b.dur * SR, p: gate(b, mx, mn) };
    });
  }

  #hit(v) { this.seq.end = Math.max(this.seq.end, this.#active(v.a, v.b)[1]); this.seq.hits.push(v); }

  #emit() {
    const c = this.cfg, q = this.seq;
    // analyse() precisa de mais de 10% de som ambiente: em sequência longa, a margem antes do ataque cresce.
    const len = Math.min(c.max, q.end + c.post - q.start), more = Math.max(0, Math.ceil(c.amb * len) - c.pre - (q.end + c.post - q.start <= c.max ? c.post : 0));
    q.start = Math.max(this.base, 0, q.start - more);
    const end = Math.min(this.now, q.end + c.post, q.start + c.max);
    const audio = this.#slice(q.start, end), sum = {};
    for (const { r } of q.hits) for (const k in r.kinds) sum[k] = (sum[k] || 0) + r.kinds[k];
    const [kind, v] = Object.entries(sum).sort((m, n) => n[1] - m[1])[0] || ['latido', 0];
    const best = q.hits.map(h => h.s).sort((m, n) => n - m).slice(0, 3);
    const voz = q.all.filter(h => h.r && h.b > q.start + 4000 && h.b <= end + 12000);
    this.seq = null; this.recent = []; this.base = end;      // o próximo evento não repete este áudio
    const inside = this.log.filter(v => v.b > q.start + 4000 && v.b <= end + 12000).map(v => v.g), rival = rivalOf(inside), B = this.#bursts(audio, q.start);
    if (B && !B.some(b => b.p >= c.pass)) { if (B.length) this.#reject(rival.nome); return; }
    const dogs = B ? B.filter(b => b.p >= c.mark).map(b => [Math.round(b.a), Math.min(audio.length, Math.round(b.b))]) : [[0, audio.length]];
    this.onevent?.({
      audio, kind: v > 0 ? kind : 'latido',
      dog: Math.max(...q.hits.map(h => h.r.dog)),
      conf: best.reduce((m, n) => m + n, 0) / best.length,
      human: voz.reduce((m, h) => m + h.r.human, 0) / (voz.length || 1),
      snr: snr(audio), dogs, rival,
      t: q.start / SR,
    });
  }
}
