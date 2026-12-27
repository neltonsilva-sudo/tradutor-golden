// Aprendizado pessoal: junta o modelo geral, as correções do dono e a situação informada.
//
//   1. geral     p do model.js, como PSEUDO vale ALPHA votos.
//   2. exemplos  cada correção vota na sua classe com peso exp(-dist²/2H²). Exemplo parecido com o
//                som atual vale até 1 voto; exemplo distante vale quase 0. Por isso poucos exemplos
//                mexem pouco e muitos exemplos parecidos passam a mandar.
//   3. situação  prior bayesiano moderado (no máximo 3 para 1).
//
// ATENÇÃO: o prior das situações é uma ESCOLHA DE PROJETO, não um dado medido. Nas gravações usadas
// no treino a situação É o rótulo, então medir o ganho do prior nelas seria circular. Todo número de
// acerto deste app deve ser medido com context = 'nenhum'.

const L = ['A', 'C', 'P'];
// Medido com cão fora do treino, correções das primeiras sessões e teste nas seguintes (8 cães).
// Acerto balanceado com 0/3/6/12/24/48 correções: 0,751 0,756 0,759 0,786 0,787 0,802 (ALPHA e H
// escolhidos sem ver o cão avaliado). O ganho varia muito por cão: quase todo vem de dois deles.
const ALPHA = 4, H = .6;
// Limiar de confiança pela curva cobertura x acerto simples: com .60 e sem correções o app responde
// 75% dos sons e acerta 81% deles (sem limiar, 72%); com 12 correções, 73% e 83%.
export const SURE = .6;
const VERSION = 1, MAX_BYTES = 900, MIN_COMMON = 8;

// medida: [escala log2?, desvio típico dentro do mesmo cão e classe, peso]. Dividir pelo desvio do
// próprio cão dispensa saber a média dele: na distância entre dois sons do mesmo cão ela se cancela.
// O peso é o quanto a medida separa as classes DENTRO de cada cão (média de 8 cães).
const SCALE = {
  dur: [true, 0.2205, 1.878],
  f0: [true, 0.3637, 0.615],
  centroid: [true, 0.2012, 1.743],
  peakf: [true, 0.3110, 1.151],
  spread: [true, 0.2895, 0.504],
  flat: [true, 0.7128, 0.767],
  f0sd: [false, 0.1810, 0.130],
  harm: [false, 0.0906, 0.921],
  low: [false, 0.1255, 1.998],
  high: [false, 0.0548, 0.272],
  attack: [false, 0.0774, 0.493],
  modul: [false, 0.0566, 0.321],
  gap: [true, 0.9554, 1.031],
  n: [true, 1.0607, 2.177]
};

// Prior relativo A : C : P. 'nenhum' é neutro. Comida e passeio não têm classe própria no modelo:
// só reduzem um pouco a hipótese de alerta.
export const CONTEXTS = [
  { id: 'nenhum', label: 'Não sei', prior: { A: 1 / 3, C: 1 / 3, P: 1 / 3 } },
  { id: 'campainha', label: 'Alguém chegou', prior: { A: .6, C: .2, P: .2 } },
  { id: 'sozinho', label: 'Ficou só', prior: { A: .2, C: .6, P: .2 } },
  { id: 'brincadeira', label: 'Brincando', prior: { A: .2, C: .2, P: .6 } },
  { id: 'comida', label: 'Hora da comida', prior: { A: .2, C: .4, P: .4 } },
  { id: 'passeio', label: 'Hora do passeio', prior: { A: .2, C: .35, P: .45 } }
];

const num = v => typeof v === 'number' && Number.isFinite(v);
const norm = p => { const s = p.reduce((a, b) => a + b, 0); return s > 0 ? p.map(v => v / s) : p.map(() => 1 / p.length); };

// Coordenadas comparáveis; null onde a medida falta.
function coords(m) {
  return Object.entries(SCALE).map(([k, [log, sd]]) => {
    let v = m[k];
    if (k === 'gap') v = Math.log2((num(v) ? Math.max(0, v) : 1.5) + .05);
    else if (!num(v)) return null;
    else if (log) v = Math.log2(Math.max(v || (k === 'f0' ? 500 : 1e-4), 1e-4));
    return v / sd;
  });
}
const WEIGHTS = Object.values(SCALE).map(s => s[2]);

// Distância quadrática média ponderada só nas medidas em comum; null se forem poucas.
function dist2(a, b) {
  let s = 0, w = 0, n = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== null && b[i] !== null) { s += WEIGHTS[i] * (a[i] - b[i]) ** 2; w += WEIGHTS[i]; n++; }
  return n >= MIN_COMMON && w > 0 ? s / w : null;
}

const valid = e => e && typeof e === 'object' && e.v === VERSION && L.includes(e.y) && e.m && typeof e.m === 'object' && num(e.m.dur);

// Guarda todas as medidas numéricas soltas da análise (as conhecidas primeiro), até ~900 bytes, para
// que uma versão futura possa usar mais medidas sem perder as correções já feitas.
export function makeExample(analise, label) {
  if (!analise || !L.includes(label)) throw new Error('makeExample: análise ou rótulo inválido');
  const e = { v: VERSION, y: label, m: {} };
  let size = JSON.stringify(e).length;
  for (const k of new Set([...Object.keys(SCALE), ...Object.keys(analise)])) {
    if (!num(analise[k])) continue;
    const v = +analise[k].toPrecision(4), add = JSON.stringify(k).length + String(v).length + 2;
    if (size + add > MAX_BYTES) break;
    e.m[k] = v; size += add;
  }
  return e;
}

export function combine(p, analise, { context = 'nenhum', examples = [] } = {}) {
  const base = norm(L.map(k => num(p?.[k]) ? Math.max(.01, p[k]) : .01));
  const here = coords(analise || {}), votes = [0, 0, 0], count = [0, 0, 0];
  for (const e of Array.isArray(examples) ? examples : []) {
    if (!valid(e)) continue;
    const d = dist2(here, coords(e.m)); if (d === null) continue;
    const j = L.indexOf(e.y); votes[j] += Math.exp(-d / (2 * H * H)); count[j]++;
  }
  // Compensa classes corrigidas mais vezes: senão a mais comum ganharia sempre.
  const n = count[0] + count[1] + count[2], classes = count.filter(Boolean).length;
  const ev = votes.map((v, j) => count[j] ? v * n / count[j] / classes : 0), total = ev[0] + ev[1] + ev[2];
  const audio = norm(base.map((v, j) => ALPHA * v + ev[j]));

  const prior = (CONTEXTS.find(c => c.id === context) || CONTEXTS[0]).prior;
  const post = norm(audio.map((v, j) => v * prior[L[j]])), best = post.indexOf(Math.max(...post));
  return {
    p: { A: post[0], C: post[1], P: post[2] },
    conf: post[best],
    // A situação sozinha não basta: o som também precisa apontar para a mesma resposta acima do acaso.
    sure: post[best] >= SURE && audio[best] > 1 / 3,
    learned: total / (ALPHA + total)
  };
}
