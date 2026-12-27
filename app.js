import { analyse, vec, resample, SR } from './acoustics.js';
import { research, measured, draw as drawTraits, cleanBio, cleanHist, entry, add, age } from './perfil.js';
import { setup as installUI, awake } from './instalar.js';
import { predict, quality } from './model.js';
import { combine, CONTEXTS } from './personal.js';
import { unpack, project, identify, interpret as think, judge, makeMemory, pool, POOL, valid, MIN_ID, RAMP } from './brain.js';
import { brain3d } from './brain3d.js';
import DATA from './brain-data.js';
import { createDetector, Stream } from './listen.js';
import { clean } from './clean.js';
import { clipsUI, cleanClips } from './clips.js';
import { understand } from './cena.js';
import { openPhoto, ACCEPT } from './photo.js';
import { MEANING, SHORT, PHRASES, HELLO, SPOKEN, clip } from './phrases.js';

const $ = id => document.getElementById(id), KEY = 'tradutor-golden';
let S = { dogs: null, dog: '', log: [], voice: 'francisca', rate: 1, mute: false, v: 0 };
try { const q = JSON.parse(localStorage.getItem(KEY) || '{}'); if (q && typeof q === 'object' && !Array.isArray(q)) S = { ...S, ...q }; } catch {}
// Versão anterior tinha um cachorro só: vira o primeiro perfil, com as correções antigas preservadas.
if (!Array.isArray(S.dogs) || !S.dogs.length) S.dogs = [{ id: 'd1', name: S.name, ex: [], old: S.examples }];
// Dados estragados não podem impedir o app de abrir: aproveita o que estiver inteiro.
const str = v => typeof v === 'string' ? v : '', list = v => Array.isArray(v) ? v.filter(e => e && typeof e === 'object') : [];
S.dogs = list(S.dogs).map((d, i) => ({ ...d, id: str(d.id) || 'd' + (i + 1), name: str(d.name), photo: /^data:image\//.test(str(d.photo)) ? d.photo : '', focus: Array.isArray(d.focus) && d.focus.length === 2 && d.focus.every(Number.isFinite) ? d.focus : [50, 35], ex: list(d.ex), old: list(d.old), hist: cleanHist(d.hist), bio: cleanBio(d.bio || { breed: 'Golden retriever' }) }));   // cadastros antigos: o app nasceu para goldens
if (!S.dogs.length) S.dogs = [{ id: 'd1', name: '', ex: [], old: [] }];
S.log = list(S.log).filter(l => Number.isFinite(l.t) && typeof l.text === 'string' && MEANING[l.label]); S.rate = Math.max(.7, Math.min(1.3, +S.rate || 1)); S.voice = str(S.voice); if (S.v !== 2) { S.v = 2; S.voice = 'francisca'; } S.mute = S.mute === true;
delete S.name; delete S.examples; if (!S.dogs.some(d => d.id === S.dog)) S.dog = S.dogs[0].id;
const dog = (id = S.dog) => S.dogs.find(d => d.id === id), nameOf = d => d.name || (S.dogs.length > 1 ? 'Cachorro ' + (S.dogs.indexOf(d) + 1) : 'Seu golden');
let full = false; const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); full = false; } catch { if (!full) setTimeout(() => status('Não consegui guardar o aprendizado neste navegador.')); full = true; } };
let chain = [], context = 'nenhum', scene = '', matched = false, last = null, stream = null, detector = null, ac = null, media = null, level = 0, on = false, speaking = false;
const hist = new Array(90).fill(0);
const status = t => $('status').textContent = t;

/* Voz */
const synth = window.speechSynthesis; let tts = null;
window.claude?.use?.('tts').then(t => { tts = t; voices(); }).catch(() => {});
function voices() {
  const v = (synth?.getVoices() || []).filter(v => /^pt/i.test(v.lang)).sort((a, b) => /BR/i.test(b.lang) - /BR/i.test(a.lang));
  const o = [new Option('Francisca (natural)', 'francisca')]; if (tts) o.push(new Option('Natural do Claude', 'claude'));
  for (const x of v) o.push(new Option(x.name + (/BR/i.test(x.lang) ? '' : ' (Portugal)'), x.name)); $('voice').replaceChildren(...o);
  $('voice').value = S.voice; if (!$('voice').value) $('voice').value = 'francisca';
}
// Francisca: a mesma voz neural do simulador do escritório, gravada frase a frase. Funciona em qualquer navegador e sem internet.
const player = new Audio(), HUSH = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA='; let stopClip = null;
const playClip = text => new Promise((ok, no) => {
  const end = f => { clearTimeout(t); player.onended = player.onerror = stopClip = null; f(); }, t = setTimeout(() => { player.pause(); end(ok); }, 15000);
  stopClip = () => { player.pause(); end(ok); }; player.onended = () => end(ok); player.onerror = () => end(() => no(Error('gravação')));
  player.muted = false; player.src = `voz/${clip(text)}.mp3`; player.defaultPlaybackRate = player.playbackRate = +S.rate; player.preservesPitch = true;
  player.play().catch(e => { if (player.onended) end(() => no(e)); });
});
if (synth) synth.onvoiceschanged = voices; voices();
// Uma fala por vez. Enquanto qualquer fala durar, a escuta fica surda; só a última fala a religa.
let turn = 0, talk = null;
function say(text, name) { if (S.mute) return Promise.resolve(); const me = ++turn, p = talk = speak(text, me, name).then(() => talk === p ? undefined : talk); return p; }
async function speak(text, me, name) {
  speaking = true; stream?.mute(true); if (on) status('Falando… já volto a ouvir.');
  try {
    const pick = $('voice').value; stopClip?.(); synth?.cancel();
    if (pick === 'francisca' && SPOKEN.includes(text)) try { await playClip(text); if (me === turn) quiet(); return; } catch (e) { if (me !== turn) return; if (!synth) throw e; }   // sem a gravação, usa a voz do aparelho
    if (name) text = `${name} diz: ${text}`;
    if (pick === 'claude' && tts) await tts.speak([{ text, voice: 'airy', language: 'pt-BR', rate: .93 * S.rate }], { language: 'pt-BR' });
    else if (!synth) throw Error('sem voz');
    else await new Promise(r => {
      const u = speak.u = new SpeechSynthesisUtterance(text), t = setTimeout(() => { if (me === turn) synth.cancel(); r(); }, 4000 + text.length * 130 / S.rate);
      u.lang = 'pt-BR'; u.rate = +S.rate; u.pitch = 1.1; const v = synth.getVoices().find(v => v.name === $('voice').value); if (v) u.voice = v;
      u.onend = u.onerror = () => { clearTimeout(t); r(); }; synth.cancel(); synth.speak(u);
    });
  } catch (e) { if (me === turn) status('Não consegui falar em voz alta neste navegador. A resposta está escrita.'); }
  if (me === turn) quiet();
}
function quiet() { speaking = false; stream?.mute(false); if (on && stream) status('Ouvindo…'); }
function hush() { if (!speaking) return; turn++; stopClip?.(); synth?.cancel(); tts?.stop?.().catch?.(() => {}); quiet(); }

/* Interpretação */
const pick = k => { const a = PHRASES[k]; let i; do i = Math.floor(Math.random() * a.length); while (a.length > 1 && a[i] === last?.phrase); return a[i]; };
const D = unpack(DATA), fire = brain3d($('net3d'), $('netInfo')); let nets = null, seq = 0, training = false, teach = false;
const LABEL = { campainha: 'A', sozinho: 'C', brincadeira: 'P' }, OUT = { A: 'Alerta', C: 'Companhia', P: 'Brincadeira' };
const coach = new Worker('./trainer.js', { type: 'module' });
coach.onmessage = e => { busy = false; if (e.data.seq !== seq) return teachNets(); nets = e.data.nets; training = false; document.body.dataset.trained = seq; progress(); };
coach.onerror = e => { busy = training = false; console.error('treinador', e.message); progress('Não consegui treinar a rede neste navegador. Sigo só com o modelo geral.'); };
// Um treino por vez: confirmações que chegam no meio entram juntas no próximo, sem formar fila.
let wait = 0, busy = false; function retrain() { seq++; training = true; progress(); clearTimeout(wait); wait = setTimeout(teachNets, 250); }
function teachNets() { if (busy) return; busy = true; coach.postMessage({ seq, dogs: S.dogs.map(d => ({ id: d.id, ex: d.ex })) }); }

export function interpret(ev) {
  const a = analyse(clean(ev.audio, ev)); if (!a || ev.keep < .05) return null;   // limpa o som em volta; quase nada de latido no trecho: ignora
  const v = vec(a), x = project(D, v), g = predict(a), id = identify(nets, x), many = S.dogs.length > 1, knows = id && S.dogs.every(d => id.ids.includes(d.id));
  const sureWho = !many || (ev.kind === 'latido' && knows && id.sure), who = many && sureWho ? id.best : S.dog, d = dog(who) || dog();
  const base = d.old?.length ? combine(g, a, { context: 'nenhum', examples: d.old }).p : g, m = think(nets, d.id, x, base);
  if (many && knows && !sureWho) {   // dúvida sobre quem latiu: mistura as memórias pela chance de cada um
    const M = id.ids.map(i => think(nets, i, x, base).p), t = id.p.reduce((a, b) => a + b, 0) || 1;
    m.p = m.p.map((_, i) => M.reduce((q, r, j) => q + r[i] * id.p[j] / t, 0)); m.mixed = true;
  }
  // Junta com os trechos anteriores do mesmo cachorro e da mesma cena. Som ruim (voz por cima, ruído) não entra na soma.
  const good = quality(a, ev) >= .5, now = ev.at ?? Date.now(); let sum = m.p, joined = 1;
  if (ev.kind === 'latido' && good) {
    chain = chain.filter(c => now - c.t < POOL.ms && c.dog === d.id && c.context === context && c.scene === scene).slice(1 - POOL.n);
    chain.push({ t: now, dog: d.id, context, scene, p: m.p }); sum = pool(chain.map(c => c.p)); joined = chain.length;
  }
  const r = judge(sum, (CONTEXTS.find(c => c.id === context) || CONTEXTS[0]).prior), best = Object.keys(r.p).sort((p, q) => r.p[q] - r.p[p])[0];
  if (!good) r.sure = false;   // voz por cima ou latido quase no ruído: não afirma
  let key = best, label = best;
  if (ev.kind !== 'latido') { label = ev.kind; key = ev.kind === 'rosnado' && context === 'brincadeira' ? 'rosnadoP' : ev.kind; }
  else if (!r.sure) key = 'unsure';
  else if ((context === 'comida' || context === 'passeio') && best !== 'A') key = context;
  return { joined, good, a, v, x, g, base, id, knows, m, r, best, label, key, kind: ev.kind, dogId: d.id, sureWho, context, scene, phrase: pick(key), t: Date.now() };
}
const pc = v => Math.round(v * 100) + '%', top3 = p => { const e = Object.entries(p).sort((a, b) => b[1] - a[1])[0]; return `${OUT[e[0]].toLowerCase()} (${pc(e[1])})`; };
function agents(o) {
  const A = [];
  if (!o) A.push(['Ouvido', 'Separa latido, choro, rosnado e uivo de fala e barulho.'], ['Identidade', 'Reconhece quem latiu.'], ['Intérprete', 'Compara com latidos de dez cães.'], ['Memória', 'Corrige o Intérprete com o jeito do seu cachorro.'], ['Situação', 'Traz o que você contou sobre a cena.'], ['Juiz', 'Junta as opiniões e admite quando há dúvida.']);
  else {
    const d = dog(o.dogId), n = nameOf(d), old = o.id && !o.knows;
    A.push(['Ouvido', o.kind === 'latido' ? `${o.a.n} ${o.a.n > 1 ? 'latidos' : 'latido'}` : `Um ${o.kind}`, 1]);
    A.push(['Identidade', !o.id ? (S.dogs.some(q => q.ex.filter(valid).length >= MIN_ID) ? 'Ainda estou treinando as redes. No próximo latido já opino.' : `Preciso de ${MIN_ID} latidos confirmados para reconhecer ${n}.`) : old ? `Ainda não conheço todos. Faltam latidos de ${S.dogs.filter(q => !o.id.ids.includes(q.id)).map(nameOf).join(', ')}.` : o.id.stranger ? `Parece outro cachorro (${pc(o.id.other)}).` : o.sureWho ? `Parece ${n} (${pc(o.id.p[o.id.ids.indexOf(o.dogId)])}).` : 'Não tenho certeza de quem latiu.', o.id && !old && !o.id.stranger]);
    A.push(['Intérprete', `Acho que é ${top3(o.g)}.`, 1]);
    A.push(['Memória', o.m.mixed ? `Sem saber quem latiu, misturei o que sei de cada um: ${top3({ A: o.m.p[0], C: o.m.p[1], P: o.m.p[2] })}.` : o.m.own ? `Pelo jeito de ${n}: ${top3({ A: o.m.own[0], C: o.m.own[1], P: o.m.own[2] })}. Peso ${pc(o.m.weight)}.` : `Ainda conheço pouco ${n}, então não opino.`, o.m.own]);
    A.push(['Situação', (o.scene ? `Você contou: “${o.scene}”. ` : '') + (o.context === 'nenhum' ? o.scene ? 'Não pesou na decisão.' : 'Você não informou.' : `${o.scene ? 'Considerei' : 'Você marcou'}: ${CONTEXTS.find(c => c.id === o.context).label.toLowerCase()}.`), o.context !== 'nenhum']);
    A.push(['Juiz', o.kind !== 'latido' ? `O som é ${o.kind}, então as opiniões sobre latido ficam de fora.` : o.r.sure ? `Decidi: ${top3(o.r.p)}${o.joined > 1 ? `, somando ${o.joined} trechos seguidos` : ''}.` : 'As opiniões não bastam. Prefiro dizer que não entendi.', o.r.sure || o.kind !== 'latido']);
  }
  $('agents').replaceChildren(...A.map(([t, x, on]) => { const v = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = t; dd.textContent = x; if (on) v.className = 'on'; v.append(dt, dd); return v; }));
}
function progress(msg) {
  const d = dog(), E = d.ex.filter(valid), n = E.filter(e => e.y).length, c = { A: 0, C: 0, P: 0 }; E.forEach(e => e.y && c[e.y]++);
  const miss = Object.keys(c).filter(k => c[k] < 3).map(k => OUT[k].toLowerCase()), p = document.createElement('p'), q = document.createElement('p'), m = document.createElement('div'), b = document.createElement('b');
  $('brainTitle').textContent = d.name ? `Cérebro de ${d.name}` : 'Cérebro do seu cachorro';
  p.innerHTML = '<strong></strong> '; p.firstChild.textContent = 'Treinador:'; p.append(msg || (training ? 'refazendo as redes…' : `${n} ${n === 1 ? 'latido confirmado' : 'latidos confirmados'} de ${nameOf(d)}. ${n > RAMP[0] ? n < 24 ? 'A Memória já ajuda; com 24 ela rende bem mais.' : 'A Memória está em plena forma.' : `A Memória começa a opinar com ${RAMP[0] + 1}, com 2 ou mais exemplos de pelo menos dois significados.`}`));
  m.className = 'meter'; b.style.width = Math.min(100, n / 24 * 100) + '%'; m.append(b); q.textContent = miss.length ? `Tenho poucos exemplos de ${miss.join(', ').replace(/, ([^,]*)$/, ' e $1')}.` : `Alerta ${c.A}, companhia ${c.C}, brincadeira ${c.P}.`;
  $('progress').replaceChildren(p, m, q);
}
function show(o) {
  last = o; const guess = o.kind === 'latido' && !o.r.sure, d = dog(o.dogId), many = S.dogs.length > 1; o.who = o.sureWho && !(o.id?.stranger && o.kind === 'latido') ? o.dogId : null;
  o.h = entry(o, o.live); if (o.who) add(dog(o.who), o.h); if ($('card').open) traits();
  const T = [{ net: o.m.net, h: o.m.h, outs: ['A', 'C', 'P'].map((k, i) => ({ t: OUT[k], v: o.m.p[i] })) }]; if (o.id) T.push({ net: o.id.net, h: o.id.h, outs: [...o.id.ids.map((i, j) => ({ t: nameOf(dog(i) || d), v: o.id.p[j] })), { t: 'Outro cachorro', v: o.id.other }] });
  const W = whois(o); face(...W); fire(o.x, T.sort((p, q) => !!q.net - !!p.net)); agents(o);
  $('phrase').textContent = o.phrase;
  $('more').textContent = !on || teach || o.kind !== 'latido' ? '' : !o.good ? 'O som veio misturado. Se ele latir de novo, mais perto, ajuda.' : o.joined < POOL.n ? `Somei ${o.joined} de ${POOL.n} trechos. Se ele latir de novo em até 1 minuto, a resposta fica mais confiável.` : `Resposta baseada em ${POOL.n} trechos seguidos.`; $('more').hidden = !$('more').textContent;
  $('sub').textContent = guess ? `Palpite mais próximo: ${MEANING[o.best].toLowerCase()}. Diga a situação para eu acertar mais.` : `${W[0] ? nameOf(d) : W[1] === 'Outro cachorro?' ? 'Parece outro cachorro' : 'Não sei qual cachorro'}, em ${o.kind === 'latido' ? (o.a.n > 1 ? o.a.n + ' latidos' : 'um latido') : 'um ' + o.kind}.`;
  $('result').hidden = false;
  $('bars').innerHTML = Object.entries(o.r.p).sort((x, y) => y[1] - x[1]).map(([k, v]) => `<div class="bar"><span>${MEANING[k]}</span><span>${pc(v)}</span><i><b style="width:${pc(v)}"></b></i></div>`).join('');
  const w = [o.a.f0 ? `tom perto de ${Math.round(o.a.f0 / 10) * 10} Hz` : 'som rouco, sem tom definido', `${o.a.dur.toFixed(2).replace('.', ',')} s por latido`];
  if (o.a.gap != null) w.push(`pausa de ${o.a.gap.toFixed(1).replace('.', ',')} s entre eles`);
  $('why').textContent = `Medi ${w.join(', ')}.` + (o.kind !== 'latido' ? ` O tipo de som foi reconhecido como ${o.kind}; as barras acima valem para latidos.` : '');
  $('learned').textContent = '';
  if (teach && o.kind === 'latido') { o.who = S.dog; o.y = LABEL[o.context] || null; keep(); fixes(); $('phrase').textContent = o.y ? `Aprendi: ${OUT[o.y].toLowerCase()} de ${nameOf(dog())}.` : `Guardei a voz de ${nameOf(dog())}.`; $('sub').textContent = o.y ? 'Modo treino ligado. Pode deixar latir mais.' : 'Se souber o que ele queria, toque no significado certo para eu aprender também.'; face(S.dog, undefined, 'Aprendendo este latido', 'yes'); return Promise.resolve(); }
  fixes(); S.log.unshift({ scene: o.scene, t: o.t, text: o.phrase, label: o.label, sure: !guess, dog: many && o.sureWho ? nameOf(d) : '' }); S.log.length = Math.min(S.log.length, 60); save(); log();
  return teach ? Promise.resolve() : say(o.phrase, many && o.sureWho && !guess ? nameOf(d) : '');
}
// Guarda (ou move, ou apaga) o latido atual na memória do cachorro certo.
function keep() {
  const o = last; if (o.ex) { const f = dog(o.exDog); if (f) f.ex = f.ex.filter(e => e !== o.ex); o.ex = null; }
  if (o.who && dog(o.who)) { const d = dog(o.who); o.ex = makeMemory(o.v, o.g, o.y || null); o.exDog = d.id; d.ex.push(o.ex); if (d.ex.length > 300) d.ex.shift(); }
  if (o.h) { for (const d of S.dogs) d.hist = d.hist?.filter(h => h !== o.h); o.h.y = o.y || null; if (dog(o.who)) add(dog(o.who), o.h); }   // o histórico acompanha a correção
  save(); retrain(); log();
  $('learned').textContent = o.who === 'outro' ? 'Certo, não vou guardar latido de outro cachorro.' : !o.who ? 'Diga também quem latiu para eu guardar.' : `Guardei na memória de ${nameOf(dog(o.who))}${o.y ? '' : '. Se souber, diga também o que era'}.`;
}
function chips(box, items, on, act) { $(box).replaceChildren(...items.map(([k, t]) => { const b = document.createElement('button'); b.textContent = t; b.setAttribute('aria-pressed', k === on); b.onclick = () => act(k); return b; })); }
function fixes() {
  const o = last; if (!o) return; $('whoBox').hidden = S.dogs.length < 2 && !o.id?.stranger;
  const learn = f => { if (o.kind !== 'latido') { $('learned').textContent = 'Por enquanto só aprendo com latidos, não com choro, rosnado, uivo ou ganido.'; return; } f(); chain = []; keep(); fixes(); };
  chips('who', [...S.dogs.map(d => [d.id, nameOf(d)]), ['outro', 'Outro cachorro']], o.who, k => learn(() => { o.who = k; if (o.r.sure) $('sub').textContent = `${k === 'outro' ? 'Outro cachorro' : nameOf(dog(k))}, em ${o.a.n > 1 ? o.a.n + ' latidos' : 'um latido'}.`; k === 'outro' ? face(null, 'Outro cachorro', 'Você confirmou', 'no') : face(k, undefined, 'Você confirmou', 'yes'); }));
  chips('fix', Object.entries(SHORT).map(([k, t]) => [k, k === o.best && o.kind === 'latido' && o.r.sure ? `Sim, ${t[0].toLowerCase() + t.slice(1)}` : t]), o.y, k => learn(() => o.y = k));
}
// Exclui os registros marcados. O aprendizado fica: ele vem dos latidos confirmados, não do diário.
const marked = new Set();
function marks() { const n = marked.size, all = n > 0 && n === S.log.length; $('logBar').hidden = !S.log.length; $('logAll').checked = all; $('logAll').indeterminate = n > 0 && !all; $('logDel').disabled = !n; $('logDel').textContent = n ? `Excluir ${n} ${n > 1 ? 'selecionados' : 'selecionado'}` : 'Excluir selecionados'; }
$('logAll').onchange = e => { marked.clear(); if (e.target.checked) S.log.forEach(l => marked.add(l)); document.querySelectorAll('#log input').forEach(c => c.checked = e.target.checked); marks(); };
$('logDel').onclick = () => {
  const gone = S.log.filter(l => marked.has(l)); if (!gone.length) return; S.log = S.log.filter(l => !marked.has(l)); marked.clear(); save(); log();
  $('logNote').hidden = false; $('logMsg').textContent = `${gone.length > 1 ? gone.length + ' registros excluídos' : 'Registro excluído'}. O aprendizado continua. `;
  $('logUndo').onclick = () => { S.log = [...S.log, ...gone].sort((a, b) => b.t - a.t); $('logNote').hidden = true; save(); log(); }; $('logUndo').focus();
};
function log() {
  $('empty').hidden = S.log.length > 0; $('clear').hidden = !S.log.length && !S.clips?.length && !S.dogs.some(d => d.ex.length || d.old?.length);
  $('log').replaceChildren(...S.log.map(l => { const li = document.createElement('li'), t = document.createElement('time'), s = document.createElement('span'), d = new Date(l.t);
    t.textContent = d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); s.textContent = `${l.dog ? l.dog + ': ' : ''}${l.text} (${l.sure ? MEANING[l.label].split(':')[0].toLowerCase() : 'em dúvida'})`; if (typeof l.scene === 'string' && l.scene) { const c = document.createElement('small'); c.textContent = `Cena: ${l.scene}`; s.append(document.createElement('br'), c); } const w = document.createElement('label'), b = document.createElement('input'); w.className = 'check'; b.type = 'checkbox'; b.checked = marked.has(l); b.onchange = () => { b.checked ? marked.add(l) : marked.delete(l); marks(); }; w.append(b, t, s); li.append(w); return li; })); for (const l of marked) if (!S.log.includes(l)) marked.delete(l); marks();
}

/* Escuta */
async function ready() { if (!detector) { status('Preparando o ouvido do app (só na primeira vez)…'); detector = await createDetector('./vendor/'); } return detector; }
let job = 0;   // cada ligar, desligar ou gravação nova cancela o que estava em andamento
const RAW = { audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } };
// Liga o microfone ao áudio da página. Tem de ser logo após a permissão: no iPhone, ligar depois de uma espera entrega só silêncio.
// A saída vai para um ganho zero, porque alguns navegadores só processam o que chega ao alto-falante.
function plug(mic) {
  ac.resume(); const src = ac.createMediaStreamSource(mic), out = ac.createGain(); out.gain.value = 0; src.connect(out); out.connect(ac.destination);
  start.nodes = [src, out]; return { src, out };
}
function hear(line, s) {
  const tap = new AudioWorkletNode(ac, 'tap'); line.src.connect(tap); tap.connect(line.out); start.nodes?.push(tap); const rate = ac.sampleRate;
  tap.port.onmessage = e => { if (stream !== s) return; let m = 0; for (const v of e.data) { const a = Math.abs(v); if (a > m) m = a; } if (m > 1e-7) flow.t = performance.now(); flow.peak = Math.max(m, flow.peak * .8); s.push(resample(e.data, rate)); };
}
const flow = { t: 0, peak: 0 }, micInfo = t => { if ($('micInfo').textContent !== t) $('micInfo').textContent = t; };
// Confere se chega som de verdade. Se não chegar, religa sozinho duas vezes antes de avisar.
async function watch(s, me) {
  let tries = 0; flow.t = performance.now(); flow.peak = 0;
  while (me === job && stream === s) {
    await new Promise(r => setTimeout(r, 500)); if (me !== job || stream !== s) return;
    if (ac.state !== 'running') ac.resume().catch(() => {});   // o iPhone interrompe o áudio ao abrir o microfone
    if (document.hidden || speaking) { flow.t = Math.max(flow.t, performance.now() - 1000); continue; }
    if (performance.now() - flow.t < 2500) { micInfo(flow.peak > .02 ? 'Som chegando bem.' : flow.peak > 1e-7 ? 'Som chegando, mas fraco. Aproxime o aparelho.' : 'Conferindo o microfone…'); continue; }
    if (tries++ >= 2) { micInfo('O microfone está ligado, mas não chega som. Feche outros apps que usam o microfone, toque em Parar e depois em Ouvir.'); if (ac.state !== 'running') ac.resume(); await new Promise(r => setTimeout(r, 1500)); continue; }
    micInfo('Não chegou som. Religando o microfone…');
    try {
      const was = ac, mic = tries === 1 ? media : await navigator.mediaDevices.getUserMedia({ audio: true }); if (me !== job) { if (mic !== media) mic.getTracks().forEach(t => t.stop()); return; }
      start.nodes?.forEach(n => n.disconnect()); if (mic !== media) { media.getTracks().forEach(t => { t.onended = null; t.stop(); }); guard(mic, me); }
      ac = new AudioContext(); was.close().catch(() => {}); const line = plug(mic); await ac.audioWorklet.addModule('./tap.js'); if (me !== job) return; hear(line, s);
    } catch (e) { console.warn('religar microfone', e); }
    flow.t = performance.now();
  }
}
function guard(mic, me) { media = mic; mic.getTracks().forEach(t => t.onended = () => { if (me === job) { stop(); status('O microfone parou ou foi desconectado. Toque em Ouvir para tentar de novo.'); } }); }
async function start() {
  if (!navigator.mediaDevices?.getUserMedia) return status('Este navegador não libera o microfone aqui. Use uma gravação.');
  const me = ++job, old = () => me !== job; let mic = null;
  on = true; $('listen').setAttribute('aria-pressed', true); $('listenText').textContent = 'Parar'; status('Autorize o microfone, se o navegador pedir.');
  try {
    ac = ac || new AudioContext(); ac.resume();
    if (!speaking) { player.muted = true; player.src = HUSH; player.play().catch(() => {}); }
    if (synth && !speaking) synth.speak(Object.assign(new SpeechSynthesisUtterance(' '), { volume: 0 }));   // libera a voz no iPhone
    mic = await navigator.mediaDevices.getUserMedia(RAW);
  } catch (e) {
    if (old()) return; stop();
    return status({ NotFoundError: 'Nenhum microfone encontrado. Use uma gravação.', NotReadableError: 'O microfone está ocupado por outro programa. Feche-o e tente de novo.' }[e.name] || 'O microfone não foi liberado. Autorize no navegador ou use uma gravação.');
  }
  if (old()) return mic.getTracks().forEach(t => t.stop());
  guard(mic, me); let line;
  try {
    line = plug(mic);
    await ready(); if (old()) return;
    await ac.audioWorklet.addModule('./tap.js'); if (old()) return;
  } catch (e) { console.error(e); if (old()) return; stop(); return status('Não consegui carregar o reconhecimento de som. Recarregue a página.'); }
  chain = []; const s = stream = new Stream(detector); s.onlevel = v => { if (stream === s) level = v; }; s.onreject = ({ nome }) => { if (stream === s && !speaking) status({ voz: 'Ouvi uma voz e ignorei.', canto: 'Ouvi música ou canto e ignorei.', animal: 'Ouvi outro animal e ignorei.', ruido: 'Ouvi um barulho e ignorei.' }[nome] || 'Ouvi um som que não é latido.'); setTimeout(() => { if (stream === s && !speaking && /ignorei|não é latido/.test($('status').textContent)) status('Ouvindo…'); }, 4000); }; if (speaking) s.mute(true);
  s.onevent = ev => { const o = interpret(ev); if (o) { o.live = true; show(o); } }; awake(true);
  ac.resume(); hear(line, s); watch(s, me);
  status(speaking ? 'Falando… já volto a ouvir.' : 'Ouvindo…');
}
function stop() { job++; on = false; awake(false); hush(); media?.getTracks().forEach(t => t.stop()); start.nodes?.forEach(n => n.disconnect()); media = stream = start.nodes = null; level = 0; micInfo(''); $('listen').setAttribute('aria-pressed', false); $('listenText').textContent = 'Ouvir'; status('Microfone desligado'); }
document.addEventListener('visibilitychange', () => { if (on && !document.hidden) ac?.resume(); });   // o celular suspende o som em segundo plano
$('listen').onclick = () => on ? stop() : start();
$('again').onclick = () => { if (!last) return; if (S.mute) return status('O modo só texto está ligado. Desmarque em Voz para eu falar.'); say(last.phrase); };
const LONG = 120, breathe = () => new Promise(r => setTimeout(r));
// Reamostra em pedaços de 5 s com 1 s de sobra de cada lado: mesmo resultado, sem congelar a tela.
async function resampleSlow(m, sr) {
  const out = new Float32Array(Math.floor(m.length * SR / sr));
  for (let s = 0; s * sr < m.length; s += 5) {
    const from = Math.max(0, s - 1), q = resample(m.subarray(from * sr, Math.min(m.length, (s + 6) * sr)), sr), k = (s - from) * SR;
    out.set(q.subarray(k, Math.min(k + 5 * SR, k + out.length - s * SR)), s * SR); await breathe();
  }
  return out;
}
// Abre um áudio ou vídeo e devolve os trechos com cachorro. Falha com `friendly` (o que dizer) ou `cancel` (a pessoa fez outra coisa).
const fail = (friendly, cancel) => Object.assign(Error(friendly), { friendly, cancel });
async function analyseFile(f, step) {
  stop(); const me = job, check = () => { if (me !== job) throw fail('interrompido', true); };
  if (!f.size) throw fail('Esse arquivo está vazio.');
  if (f.size > 500 * 2 ** 20) throw fail('Esse arquivo é grande demais. Corte o trecho do latido e tente de novo.');
  await ready(); check(); step('0%');
  let b; try { b = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await f.arrayBuffer()); } catch (err) { console.warn(err); throw fail('Não consegui abrir esse arquivo. Tente MP3, WAV, M4A ou vídeo do celular.', me !== job); }
  check(); const cut = b.duration > LONG + 1, m = new Float32Array(Math.min(b.length, b.sampleRate * LONG));
  for (let c = 0; c < b.numberOfChannels; c++) { const q = b.getChannelData(c); for (let i = 0; i < m.length; i++) m[i] += q[i] / b.numberOfChannels; }
  await breathe(); const x = await resampleSlow(m, b.sampleRate), ev = [], s = new Stream(detector); s.onevent = v => { v.at = v.t * 1000; ev.push(v); };
  for (let i = 0; i < x.length; i += 1600) { s.push(x.subarray(i, i + 1600)); if (i % 16000 === 0) { step(pc(i / x.length)); await breathe(); check(); } }
  for (let i = 0; i < 30; i++) s.push(new Float32Array(1600));
  return { ev, cut, dur: b.duration, old: () => me !== job };
}
// Tira da tela a tradução anterior, para ela nunca parecer resposta do áudio novo. O diário e o aprendizado ficam.
let blanks = 0;
function blank(phrase, sub = '') { last = null; chain = []; $('result').hidden = $('more').hidden = true; $('again').disabled = true; $('learned').textContent = ''; $('phrase').textContent = phrase; $('sub').textContent = sub; face(S.dog); agents(); fire.clear(); return ++blanks; }
$('file').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return; hush(); const mine = blank('Analisando a sua gravação…');
  try {
    const r = await analyseFile(f, p => status(`Analisando a gravação… ${p}`)), note = r.cut ? ' Analisei só os 2 primeiros minutos.' : '';
    chain = []; const o = r.ev.map(interpret).filter(Boolean); chain = [];
    if (!o.length) { blank('Não encontrei latido nessa gravação.', 'Tente um trecho em que o latido esteja mais alto e com menos barulho em volta.'); return status('Não encontrei latido nessa gravação.' + note); }
    status(`Encontrei ${o.length} ${o.length > 1 ? 'momentos' : 'momento'} na gravação.${note}`); for (const q of o) { if (r.old()) return; await show(q); }
  } catch (err) { if (err.cancel) { if (mine === blanks && !last) blank('Pode deixar latir.', 'Eu escuto, interpreto e respondo em voz alta.'); return; } if (!err.friendly) console.error(err); blank('Não consegui analisar essa gravação.', 'Veja o motivo no aviso e tente de novo.'); status(err.friendly || 'Não consegui analisar essa gravação. Recarregue a página e tente de novo.'); }
};
S.clips = cleanClips(S.clips, S.dogs);
const clips = clipsUI({ $, S, save, retrain: () => retrain(), nameOf, dog, analyseFile, stop, hush, isFull: () => full, picture: (...a) => picture(...a), newDog: () => new Promise(ok => { const had = new Set(S.dogs.map(d => d.id)); openCard(); $('card').addEventListener('close', () => ok(S.dogs.find(d => !had.has(d.id))?.id || null), { once: true }); }), interpret: v => { const c = context, k = chain; context = 'nenhum'; chain = []; try { return interpret(v); } finally { context = c; chain = k; } } });

/* Controles */
$('contexts').replaceChildren(...CONTEXTS.map(c => { const b = document.createElement('button'); b.textContent = c.label; b.setAttribute('role', 'radio'); b.dataset.id = c.id; b.setAttribute('aria-checked', c.id === context); b.onclick = () => { if (matched || c.id === 'nenhum') tell(''); setContext(c.id); if (scene) note(`Certo: ${c.label.toLowerCase()}. A descrição vai junto para o diário.`); }; return b; }));
function setContext(id) { context = id; for (const q of $('contexts').children) q.setAttribute('aria-checked', q.dataset.id === id); teachUI(); }
// Descrição livre: o texto só escolhe a situação; não muda o som nem sai do aparelho.
const note = t => { $('sceneNote').textContent = t; $('sceneNote').hidden = !t; };
function tell(text) {
  scene = text.replace(/\s+/g, ' ').trim().slice(0, 160); $('scene').value = scene; $('describe').setAttribute('aria-pressed', !!scene); matched = false; if (!scene) return note('');
  const u = understand(scene), name = id => CONTEXTS.find(c => c.id === id).label; matched = u.ids.length === 1; setContext(matched ? u.ids[0] : 'nenhum');
  note(u.hurt ? 'Se ele parece ter dor ou estar machucado, procure um veterinário. O app não avalia saúde.' : u.fear ? 'Anotei. Medo não está entre os significados que sei reconhecer, então decido só pelo som.' : matched ? `Entendi: ${name(u.ids[0]).toLowerCase()}. Se não for isso, toque na situação certa.` : u.ids.length ? `Pode ser ${u.ids.map(i => name(i).toLowerCase()).join(' ou ')}. Toque na que combina mais.` : 'Anotei, mas não associei a uma situação. Toque na mais parecida ou deixe eu decidir só pelo som.');
}
$('describe').onclick = () => { const open = $('sceneBox').hidden; $('sceneBox').hidden = !open; $('describe').setAttribute('aria-expanded', open); if (open) $('scene').focus(); };
$('sceneBox').onsubmit = e => { e.preventDefault(); tell($('scene').value); if (!scene) return note('Escreva em poucas palavras o que está acontecendo.'); $('sceneBox').hidden = true; $('describe').setAttribute('aria-expanded', false); $('describe').focus(); };
$('scene').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('sceneBox').requestSubmit(); } else if (e.key === 'Escape') $('describe').click(); };
$('sceneClear').onclick = () => { tell(''); setContext('nenhum'); $('scene').focus(); };
// Retrato: só mostra a foto quando há certeza. Sem dono certo, a imagem do app aparece desfocada.
function face(id, name, note = '', kind = '') {
  const d = id && dog(id), has = !!d?.photo; $('photo').classList.toggle('unknown', !id);
  if (has) { picture($('photoImg'), d); $('photoImg').alt = `Foto de ${nameOf(d)}`; }
  else Object.assign($('photoImg'), { src: 'img/golden.jpg', alt: 'Golden retriever' }).style.objectPosition = '';
  $('badgeName').textContent = name ?? (d ? nameOf(d) : ''); $('badgeNote').textContent = note; $('badge').className = kind; $('badge').hidden = !note && !(d && (d.name || S.dogs.length > 1));
}
// Quem latiu, em palavras. Só "sim" quando a rede reconheceu.
function whois(o) {
  const many = S.dogs.length > 1, d = dog(o.dogId), n = nameOf(d);
  if (o.kind !== 'latido') return many ? [null, 'Quem foi?', `Só reconheço pelo latido, não pelo ${o.kind}.`, 'no'] : [d.id];
  if (o.id?.stranger) return [null, 'Outro cachorro?', `Não parece ${many ? 'nenhum dos seus' : n}. Chance de ser outro: ${pc(o.id.other)}.`, 'no'];
  if (!o.id) return many ? [null, 'Quem latiu?', 'Ainda estou aprendendo a reconhecer cada um.', 'no'] : [d.id, n, 'Ainda aprendendo a reconhecer', ''];
  if (!o.knows) return [null, 'Quem latiu?', `Ainda não conheço o latido de ${S.dogs.filter(q => !o.id.ids.includes(q.id)).map(nameOf).join(', ')}.`, 'no'];
  if (!o.sureWho || !o.id.sure) { const t = o.id.ids.map((i, j) => [nameOf(dog(i) || d), o.id.p[j]]).sort((a, b) => b[1] - a[1]); return [null, many ? `${t[0][0]} ou ${t[1][0]}?` : `Será ${n}?`, 'Fiquei em dúvida sobre quem latiu.', 'no']; }
  return [d.id, n, `Reconheci pelo latido: ${pc(o.id.p[o.id.ids.indexOf(d.id)])}`, 'yes'];
}
function dogsUI() {
  $('dogs').hidden = S.dogs.length < 2; clips.draw(); progress(); teachUI(); face(S.dog);
  $('dogs').replaceChildren(...S.dogs.map(d => { const b = document.createElement('button'); if (d.photo) { const i = new Image(); i.alt = ''; picture(i, d); b.append(i); } b.append(nameOf(d)); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', d.id === S.dog); b.onclick = () => { S.dog = d.id; save(); dogsUI(); }; return b; }));
}

/* Cadastro: nome e foto */
let draft = null, loading = null;
const picture = (img, d) => { img.src = d.photo || ''; img.style.objectPosition = (d.focus || [50, 35]).map(v => v + '%').join(' '); };
function cardUI(msg = '') {
  const has = !!draft.photo; $('cardImg').hidden = $('cardDrop').hidden = !has; $('cardNone').hidden = has; if (has) picture($('cardImg'), draft); else $('cardImg').removeAttribute('src');
  $('cardPick').textContent = has ? 'Trocar foto' : 'Adicionar foto'; $('cardPic').setAttribute('aria-label', has ? 'Tocar no rosto para centralizar a foto' : 'Escolher foto');
  $('cardTip').textContent = has ? 'Toque no rosto do cachorro para centralizar. A foto fica só neste aparelho.' : 'Da galeria ou da câmera: HEIC, JPG, PNG, TIFF e outros. A foto fica só neste aparelho.'; $('cardMsg').textContent = msg;
}
function openCard(d) { draft = { id: d?.id || null, photo: d?.photo || '', focus: d?.focus || [50, 35] }; $('cardTitle').textContent = d ? `Editar cadastro${d.name ? ' de ' + d.name : ''}` : 'Novo cachorro'; $('dogName').value = d?.name || ''; loading = null; $('cardDel').hidden = !d || S.dogs.length < 2; sureDel(false); cardUI(); const b = cleanBio(d?.bio); pickBreed(d && !d.bio ? 'Golden retriever' : b.breed); $('dogSex').value = b.sex; $('dogBorn').value = b.born; $('dogBorn').max = new Date().toLocaleDateString('sv'); $('dogNotes').value = b.notes; traits(); $('card').showModal(); $('card').scrollTop = 0; }
// Raça: lista com as principais; "Outra" abre o campo para escrever. O valor que vale é sempre o de dogBreed.
function pickBreed(v) { const o = [...$('dogBreedPick').options].find(o => o.value && o.value !== '+' && o.value.toLowerCase() === v.toLowerCase()); $('dogBreedPick').value = o ? o.value : v ? '+' : ''; $('dogBreed').value = o ? o.value : v; $('breedOther').hidden = $('dogBreedPick').value !== '+'; }
$('dogBreedPick').onchange = e => { const other = e.target.value === '+'; $('breedOther').hidden = !other; $('dogBreed').value = other ? '' : e.target.value; if (other) $('dogBreed').focus(); traits(); };
const bioForm = () => cleanBio({ breed: $('dogBreed').value, sex: $('dogSex').value, born: $('dogBorn').value, notes: $('dogNotes').value.trim() });
// Características: medidas do cachorro aberto e pesquisa da raça, em listas separadas.
function traits() {
  const d = draft.id && dog(draft.id), m = measured(d?.hist), b = bioForm(), old = b.born && age(b.born), n = d ? nameOf(d) : '';
  $('traitsMine').textContent = d?.name ? `Medido nos latidos de ${n}` : 'Medido nos latidos'; $('traitsNone').hidden = m.length > 0; drawTraits($('traitsHeard'), m); $('traitsAge').textContent = old ? `Idade: ${old}.` : ''; $('traitsAge').hidden = !old; drawTraits($('traitsBreed'), research(b));
}
for (const k of ['dogBreed', 'dogSex', 'dogBorn']) $(k).addEventListener('input', traits);
$('editDog').onclick = () => openCard(dog());
$('addDog').onclick = () => S.dogs.length >= 6 ? status('Por enquanto cabem até 6 cachorros.') : openCard(null);
$('cardCancel').onclick = () => $('card').close();
$('cardDrop').onclick = () => { draft.photo = ''; draft.focus = [50, 35]; cardUI(); };
$('cardPic').onclick = e => {
  if (!draft.photo) return $('cardFile').click(); if (!e.detail) return;   // teclado não tem ponto de toque
  const im = $('cardImg'), r = im.getBoundingClientRect(), W = im.naturalWidth, H = im.naturalHeight, k = Math.max(r.width / W, r.height / H);
  draft.focus = [[e.clientX - r.left, r.width, W * k, 0], [e.clientY - r.top, r.height, H * k, 1]].map(([c, box, full, i]) => { const extra = full - box; if (extra < 1) return 50; const at = c + extra * draft.focus[i] / 100; return Math.round(Math.max(0, Math.min(100, (at - box / 2) / extra * 100))); });
  cardUI();
};
$('cardFile').accept = ACCEPT;
$('cardFile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) { const p = loading = addPhoto(f, draft, () => loading === p); } };
async function addPhoto(f, mine, now) {
  $('cardMsg').textContent = 'Preparando a foto…';
  try {
    const url = await openPhoto(f);
    if (draft !== mine || !now()) return true; draft.photo = url; draft.focus = [50, 35]; cardUI(); return true;
  } catch { if (draft === mine && now()) cardUI('Não consegui abrir essa foto. O arquivo pode estar incompleto ou não ser uma imagem.'); return false; }
}
$('cardForm').onsubmit = async e => {
  e.preventDefault(); const mine = draft; if (loading) { const ok = await loading; loading = null; if (!ok || draft !== mine || !$('card').open) return; }   // foto ainda abrindo: espera por ela
  const isNew = !draft.id, d = isNew ? { id: 'd' + Date.now(), ex: [] } : dog(draft.id), old = { ...d }, was = S.dog;
  Object.assign(d, { name: $('dogName').value.trim(), photo: draft.photo, focus: draft.focus, bio: bioForm() }); if (isNew) { S.dogs.push(d); S.dog = d.id; }
  save(); if (full) { if (isNew) { S.dogs.pop(); S.dog = was; } else { Object.assign(d, { photo: '', focus: [50, 35] }, old); } save(); return cardUI(draft.photo ? 'Não há espaço neste navegador para guardar a foto. Tente sem ela.' : 'Não há espaço neste navegador para guardar o cadastro.'); }
  $('card').close(); dogsUI(); fixes(); log();
};
// Um cadastro sem latidos trava a identificação dos outros, então precisa dar para excluir.
function sureDel(v) { const b = $('cardDel'); b.dataset.ok = v ? 1 : ''; b.textContent = v ? 'Toque de novo para excluir' : 'Excluir cachorro'; }
$('cardDel').onclick = () => {
  if (!$('cardDel').dataset.ok) { sureDel(true); return cardUI('Apaga a foto e tudo o que aprendi com este cachorro.'); }
  job += on ? 0 : 1; hush(); clips.clear(draft.id); S.dogs = S.dogs.filter(d => d.id !== draft.id); if (!dog()) S.dog = S.dogs[0].id;
  if (last) blank('Cadastro excluído. Pode deixar latir.', 'Eu escuto, interpreto e respondo em voz alta.');
  nets = null; save(); $('card').close(); dogsUI(); retrain(); log();
};
function teachUI() { const ok = LABEL[context]; $('teachText').textContent = ok ? `Guardar cada latido como ${OUT[ok].toLowerCase()} de ${nameOf(dog())}, sem falar.` : `Guardar a voz de ${nameOf(dog())}, sem falar e sem significado. Para ensinar também o significado, marque Alguém chegou, Ficou só ou Brincando.`; }
$('teach').onchange = e => { teach = e.target.checked; };
$('rate').value = S.rate; $('rate').onchange = e => { S.rate = +e.target.value; save(); };
$('voice').onchange = e => { S.voice = e.target.value; save(); say(HELLO); };
dogsUI(); agents(); retrain();
$('mute').checked = S.mute; $('mute').onchange = e => { S.mute = e.target.checked; save(); if (S.mute) hush(); };
$('clear').onclick = e => { const b = e.target; if (!b.dataset.ok) { b.dataset.ok = 1; b.textContent = 'Toque de novo para apagar tudo'; setTimeout(() => { delete b.dataset.ok; b.textContent = 'Apagar diário e aprendizado'; }, 4000); return; } $('logNote').hidden = true; S.log = []; S.dogs.forEach(d => { d.ex = []; d.old = []; d.hist = []; }); if (last) last.h = null; clips.clear(); if (last) { last.ex = null; last.y = null; fixes(); $('learned').textContent = ''; } nets = null; save(); retrain(); log(); };
new MutationObserver(() => $('again').disabled = !last).observe($('phrase'), { childList: true });
log();

/* Cachorro e onda */
const cv = $('wave'), g = cv.getContext('2d'), calm = matchMedia('(prefers-reduced-motion:reduce)').matches; let mouth = 0;
(function draw() {
  hist.push(level); hist.shift(); fire.level(on && !speaking ? level : 0);
  const d = devicePixelRatio || 1, w = cv.clientWidth, h = 56; if (cv.width !== w * d) { cv.width = w * d; cv.height = h * d; }
  g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); g.fillStyle = getComputedStyle(cv).color;
  const s = w / hist.length; hist.forEach((v, i) => { const q = Math.max(3, Math.min(1, v) * h); g.beginPath(); g.roundRect(i * s, (h - q) / 2, Math.max(2, s - 2), q, 2); g.fill(); });
  const target = speaking && !calm ? .5 + .5 * Math.sin(performance.now() / 70) : Math.min(1, level); mouth += (target - mouth) * .4;
  $('photo').style.setProperty('--m', mouth); $('listen').style.setProperty('--m', mouth); $('photo').classList.toggle('live', on);
  requestAnimationFrame(draw);
})();
installUI();
