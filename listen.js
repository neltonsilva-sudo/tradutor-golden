// Escuta: decide QUANDO há um cachorro no som e recorta a sequência inteira.
// Tudo roda no aparelho. Entrada sempre em Float32Array mono a 16 kHz.
export const SR = 16000;
export const WIN = 15600;               // janela fixa do YAMNet (0,975 s)

// Classes procuradas por NOME, nunca por índice.
const KIND = { 'Bark': 'latido', 'Bow-wow': 'latido', 'Yip': 'ganido', 'Howl': 'uivo', 'Growling': 'rosnado', 'Whimper (dog)': 'choro' };
const HUMAN = ['Speech', 'Child speech, kid speaking', 'Conversation', 'Narration, monologue', 'Speech synthesizer',
  'Shout', 'Yell', 'Children shouting', 'Screaming', 'Whispering', 'Laughter', 'Baby laughter', 'Crying, sobbing',
  'Baby cry, infant cry', 'Singing', 'Cough', 'Sneeze'];

// Ganho para que latido distante chegue ao modelo num nível comum; limitado para não inflar ruído de fundo.
function level(x, target = .5, max = 8) {
  let p = 0; for (const v of x) { const a = Math.abs(v); if (a > p) p = a; }
  const g = p > 0 ? Math.min(max, target / p) : 1, y = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) y[i] = x[i] * g;
  return y;
}

// scores: Map/objeto nome -> 0..1  =>  {dog, human, kinds, top}
export function interpret(scores) {
  const get = n => scores[n] || 0;
  const kinds = { latido: 0, choro: 0, rosnado: 0, uivo: 0, ganido: 0 };
  for (const n in KIND) kinds[KIND[n]] = Math.max(kinds[KIND[n]], get(n));
  const dog = Math.max(get('Dog'), ...Object.values(kinds));
  let human = 0; for (const n of HUMAN) human = Math.max(human, get(n));
  let top = '', best = -1; for (const n in scores) if (scores[n] > best) { best = scores[n]; top = n; }
  return { dog, human, kinds, top };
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
  on: .1,               // nota mínima de "cachorro" para abrir a sequência (ver medidas em tests/listen)
  sure: .13,            // uma única janela com esta nota já abre
  keep: .07,            // nota mínima para continuar uma sequência já aberta
  hits: 2,              // janelas necessárias dentro de `within` para abrir
  within: 5,
  human: .5,            // peso da voz humana contra a nota de cachorro
  floor: .002,          // pico abaixo disto é silêncio: nem chama o modelo
  pre: 4800,            // 300 ms guardados antes do ataque
  post: 3200,           // 200 ms depois do último som
  amb: .13,             // fração mínima de som ambiente no trecho entregue
  silence: 19200,       // 1,2 s sem cachorro encerra
  max: 128000,          // 8 s
  tail: 6400,           // 400 ms ignorados depois do mute
};
const FR = 160;         // quadro de energia: 10 ms

// Uso: const s = new Stream(detector); s.onevent = e => ...; s.onlevel = v => ...; s.push(bloco)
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
    this.onevent = null; this.onlevel = null;
    this.now = 0;                                   // total de amostras recebidas
    this.cap = this.cfg.max + 5 * SR;               // cabe a sequência máxima com folga
    this.buf = new Float32Array(this.cap);
    this.muted = false; this.deaf = 0;              // surdo até esta amostra
    this.base = 0;                                  // nada antes daqui pode ser usado
    this.next = this.cfg.hop;
    this.recent = []; this.seq = null;
  }

  mute(on) {
    if (on) { this.muted = true; this.seq = null; this.recent = []; }
    else if (this.muted) { this.muted = false; this.#blank(this.now + this.cfg.tail); }
  }
  #blank(until) { this.deaf = this.base = until; this.next = until + this.cfg.hop; this.recent = []; this.seq = null; }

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

    if (!this.seq) {
      this.recent.push({ s, r, a, b }); if (this.recent.length > c.within) this.recent.shift();
      const h = this.recent.filter(v => v.s >= c.on);
      if (h.length < c.hits && !(s >= c.sure)) return;
      const [f] = this.#active(h[0].a, h[0].b);
      this.seq = { start: Math.max(this.base, 0, f - c.pre), end: 0, hits: [], all: this.recent.slice() };
      for (const v of h) this.#hit(v);
    } else { this.seq.all.push({ r, b }); if (s >= c.keep) this.#hit({ s, r, a, b }); }
    const q = this.seq;
    if (b - q.end >= c.silence || b - q.start >= c.max) this.#emit();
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
    this.onevent?.({
      audio, kind: v > 0 ? kind : 'latido',
      dog: Math.max(...q.hits.map(h => h.r.dog)),
      conf: best.reduce((m, n) => m + n, 0) / best.length,
      human: voz.reduce((m, h) => m + h.r.human, 0) / (voz.length || 1),
      snr: snr(audio),
      t: q.start / SR,
    });
  }
}
