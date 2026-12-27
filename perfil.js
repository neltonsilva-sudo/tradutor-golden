// Características de cada cachorro: o que a pesquisa diz da raça e o que os latidos dele mostram. Os dois nunca se misturam.
const NAME = { A: 'alerta', C: 'companhia', P: 'brincadeira' }, KINDS = ['latido', 'choro', 'rosnado', 'uivo', 'ganido'], MAX = 500, WEEK = 7 * 864e5;
const S_ = (t, id) => [t, id && (/^http/.test(id) ? id : 'https://consensus.app/papers/details/w:' + id + '/')];
const FCI = S_('Padrão FCI nº 111', 'https://www.fci.be/Nomenclature/Standards/111g08-en.pdf'), HILLS = S_("Hill's Pet", 'https://www.hillspet.ca/en-ca/dog-care/dog-breeds/golden-retriever');
const VOZ = ['Voz', 'Cães pequenos têm os latidos mais agudos; cães grandes soam mais graves.', S_('Hristova e colegas, 2025', '08046c49-bef9-4722-8677-6794ff2c7d5b')];

export const isGolden = b => /^golden( ?retriever)?$/.test(String(b || '').trim().toLowerCase());
export function research({ breed = '', sex = '' } = {}) {
  if (!breed) return [['Raça', 'Escreva a raça no cadastro para ver o que a pesquisa diz.'], VOZ];
  if (!isGolden(breed)) return [['Raça', `Ainda não tenho pesquisa guardada sobre ${breed}, só sobre o golden retriever. Para este cachorro, valem as medidas dos latidos dele.`], VOZ];
  const by = (m, f) => sex === 'm' ? m : sex === 'f' ? f : `Macho: ${m}. Fêmea: ${f}`;
  return [
    ['Altura', by('56 a 61 cm', '51 a 56 cm') + '.', FCI],
    ['Peso', by('29 a 34 kg', '25 a 29 kg') + '.', HILLS],
    ['Temperamento', 'O padrão da raça pede um cão amigável, confiante, inteligente e fácil de ensinar.', S_('Dogs Queensland', 'https://www.dogsqueensland.org.au/Breeds/breed-standards/72/Golden-Retriever')],
    ['Vida', 'Em geral, 10 a 12 anos.', S_('Chewy', 'https://www.chewy.com/education/dog-breeds/golden-retriever')],
    ['Convívio', 'Entre 3.044 goldens dos Estados Unidos, os que viviam sem outro cão tinham mais chance de ter medo de outros cães.', S_('Powell e colegas, 2025', '710c2f57-560f-43b5-883a-e598b7f69638')],
    ['Cada um é um', 'Num estudo com cerca de 1.000 goldens, o comportamento variou de um para outro, em parte pela genética.', S_('Alex e colegas, 2025', '3b86432d-d6ba-4f87-9e0e-f324edfed2ff')],
    VOZ,
    ['Latido do golden', 'Não achamos estudo que descreva um latido típico da raça. Por isso, o jeito dele latir vem só do que o app mediu nele.'],
  ];
}

const num = v => typeof v === 'number' && Number.isFinite(v), r2 = v => num(v) ? +v.toPrecision(3) : null;
export const cleanBio = b => ({ breed: typeof b?.breed === 'string' ? b.breed.trim().slice(0, 40) : '', sex: ['m', 'f'].includes(b?.sex) ? b.sex : '', born: /^\d{4}-\d\d-\d\d$/.test(b?.born) ? b.born : '', notes: typeof b?.notes === 'string' ? b.notes.slice(0, 300) : '' });
export const cleanHist = l => (Array.isArray(l) ? l : []).filter(h => h && num(h.t) && KINDS.includes(h.k)).slice(-MAX);
// Um trecho ouvido vira poucas medidas, nunca o áudio. live: veio do microfone, então a hora vale.
export const entry = (o, live = false, extra) => ({ t: o.t, k: o.kind, n: o.a.n, f: o.a.f0 ? Math.round(o.a.f0) : null, d: r2(o.a.dur), p: r2(o.a.gap), g: o.good ? 1 : 0, s: o.kind === 'latido' && o.r.sure ? o.best : null, y: null, l: live ? 1 : 0, ...extra });
export const add = (d, h) => { (d.hist ||= []).push(h); if (d.hist.length > MAX) d.hist.splice(0, d.hist.length - MAX); return h; };

const q = (a, k) => { const s = [...a].sort((x, y) => x - y), i = (s.length - 1) * k, j = Math.floor(i); return s[j] + (s[Math.min(j + 1, s.length - 1)] - s[j]) * (i - j); };
const br = (v, c = 1) => v.toFixed(c).replace('.', ','), hz = v => Math.round(v / 10) * 10, plural = (n, a, b) => `${n.toLocaleString('pt-BR')} ${n === 1 ? a : b}`;
const PARTS = [['de madrugada', 0, 6], ['de manhã', 6, 12], ['à tarde', 12, 18], ['à noite', 18, 24]];
export const MIN = 5;
export function measured(hist, now = Date.now()) {
  const H = cleanHist(hist), L = H.filter(h => h.k === 'latido'), G = L.filter(h => h.g), out = []; if (!H.length) return out;
  out.push(['Já ouvi', `${plural(H.length, 'trecho', 'trechos')}, desde ${new Date(H.reduce((m, h) => Math.min(m, h.t), Infinity)).toLocaleDateString('pt-BR')}.`]);
  const F = G.filter(h => h.f).map(h => h.f), D = G.filter(h => h.d).map(h => h.d), P = G.filter(h => num(h.p)).map(h => h.p);
  if (G.length < MIN) out.push(['Jeito de latir', `Preciso de ${MIN} trechos de latido com som bom para descrever. ${G.length ? `Já tenho ${G.length}.` : ''}`.trim()]);
  else {
    if (F.length >= MIN) out.push(['Tom', `Perto de ${hz(q(F, .5))} Hz. Costuma ficar entre ${hz(q(F, .25))} e ${hz(q(F, .75))} Hz.`]); else out.push(['Tom', 'Quase sempre rouco, sem tom definido.']);
    out.push(['Duração', `${br(q(D, .5), 2)} s por latido.`]);
    out.push(['Ritmo', `${br(q(G.map(h => h.n), .5), 0)} por vez${P.length >= MIN ? `, com pausa de ${br(q(P, .5))} s` : ''}.`]);
    const T = Object.keys(NAME).map(k => [k, G.filter(h => h.y === k && h.f).map(h => h.f)]).filter(([, a]) => a.length >= 3);
    if (T.length > 1) out.push(['Tom por situação', T.map(([k, a]) => `${NAME[k]}: ${hz(q(a, .5))} Hz`).join('; ') + '.']);
    const a = G.filter(h => h.f && now - h.t < WEEK).map(h => h.f), b = G.filter(h => h.f && now - h.t >= WEEK).map(h => h.f);
    if (a.length >= 10 && b.length >= 10) { const v = q(a, .5) / q(b, .5) - 1; if (Math.abs(v) >= .15) out.push(['Mudança', `Nos últimos 7 dias, o tom ficou ${Math.round(Math.abs(v) * 100)}% mais ${v > 0 ? 'agudo' : 'grave'} que antes. Pode ser só a situação ou o lugar da gravação.`]); }
  }
  const top = (k, min, t) => { const E = L.filter(h => h[k]); if (E.length < min) return false; const c = Object.keys(NAME).map(y => [y, E.filter(h => h[k] === y).length]).filter(e => e[1]).sort((x, y) => y[1] - x[1]); out.push([t, c.map(([y, n]) => `${NAME[y]} ${n}`).join(', ') + '.']); return true; };
  if (!top('y', 3, 'Situações que você confirmou')) top('s', MIN, 'Palpites do app, sem confirmação');
  const live = H.filter(h => h.l); if (live.length >= 10) { const c = PARTS.map(([t, a, b]) => [t, live.filter(h => { const x = new Date(h.t).getHours(); return x >= a && x < b; }).length]).sort((x, y) => y[1] - x[1])[0]; if (c[1] / live.length >= .4) out.push(['Horário', `Ouvi mais ${c[0]}: ${c[1]} de ${live.length} trechos. Só conta quando o app está ouvindo.`]); }
  const K = KINDS.slice(1).map(k => [k, H.filter(h => h.k === k).length]).filter(e => e[1]); if (K.length) out.push(['Outros sons', K.map(([k, n]) => `${k} ${n}`).join(', ') + '.']);
  return out;
}
export function age(born, now = new Date()) {
  const [y, m, d] = born.split('-').map(Number); let n = (now.getFullYear() - y) * 12 + now.getMonth() + 1 - m - (now.getDate() < d ? 1 : 0); if (!y || n < 0) return '';
  const a = Math.floor(n / 12); n %= 12; return [a && plural(a, 'ano', 'anos'), (n || !a) && plural(n, 'mês', 'meses')].filter(Boolean).join(' e ');
}
export function draw(box, rows) {
  box.replaceChildren(...rows.map(([t, x, src]) => { const v = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = t; dd.textContent = x; if (src) { const a = document.createElement('a'); a.href = src[1]; a.target = '_blank'; a.rel = 'noopener'; a.textContent = src[0]; dd.append(' ', a); } v.append(dt, dd); return v; }));
}
