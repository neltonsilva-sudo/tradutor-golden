// Áudios de latidos enviados pelo dono: cada um tem uma descrição e, se confirmado, um significado. Áudio e textos ficam só neste aparelho.
import { understand } from './cena.js';
import { makeMemory, pool, valid } from './brain.js';
import { add, entry } from './perfil.js';
const MAX = 40, PER = 6, KEEP = 25 * 2 ** 20;   // PER: um áudio longo não pode dominar o aprendizado
const LABEL = { campainha: 'A', sozinho: 'C', brincadeira: 'P' }, NAME = { A: 'alerta ou estranho', C: 'queria companhia', P: 'queria brincar' }, KEYS = ['A', 'C', 'P'];
// O áudio original vai para o IndexedDB, porque não cabe no localStorage. Sem ele, só não dá para ouvir de novo.
const db = f => new Promise((ok, no) => { const r = indexedDB.open('tradutor-golden', 1); r.onupgradeneeded = () => r.result.createObjectStore('clips'); r.onerror = () => no(r.error); r.onsuccess = () => { const t = r.result.transaction('clips', 'readwrite'), q = f(t.objectStore('clips')); t.oncomplete = () => { r.result.close(); ok(q?.result); }; t.onerror = t.onabort = () => { r.result.close(); no(t.error); }; }; });
const put = (id, b) => db(s => s.put(b, id)).then(() => true, () => false), take = id => db(s => s.get(id)).catch(() => null), drop = id => db(s => s.delete(id)).catch(() => {});
export const cleanClips = (l, dogs) => (Array.isArray(l) ? l : []).filter(c => c && typeof c === 'object' && typeof c.id === 'string' && dogs.some(d => d.id === c.dog)).map(c => ({ id: c.id, dog: c.dog, t: +c.t || 0, name: String(c.name ?? ''), text: String(c.text ?? '').slice(0, 240), y: KEYS.includes(c.y) ? c.y : null, dur: +c.dur || 0, n: +c.n || 0, guess: KEYS.includes(c.guess) ? c.guess : null, saved: !!c.saved }));

export function clipsUI({ $, S, save, retrain, nameOf, dog, analyseFile, interpret, stop, hush, isFull, newDog, picture }) {
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const say = t => { $('clipNote').textContent = t; }, mine = c => (dog(c.dog)?.ex || []).filter(e => e.c === c.id), heard = c => (dog(c.dog)?.hist || []).filter(h => h.c === c.id), player = new Audio(); let playing = '', url = '', busy = false;
  const silence = () => { player.pause(); if (url) URL.revokeObjectURL(url); url = playing = ''; };
  player.onended = () => { silence(); draw(); };
  async function play(c) {
    if (playing === c.id) { silence(); return draw(); }
    silence(); stop(); hush(); const b = await take(c.id); if (!b) return say('Não encontrei o áudio guardado. O que aprendi com ele continua valendo.');
    playing = c.id; url = URL.createObjectURL(b); player.src = url; player.play().catch(() => { silence(); draw(); say('Não consegui tocar esse áudio.'); }); draw();
  }
  function learn(c, y) { c.y = y; for (const e of mine(c)) e.y = y; for (const h of heard(c)) h.y = y; save(); retrain(); draw(); say(y ? `Aprendi com “${c.name}”: ${nameOf(dog(c.dog))} ${y === 'A' ? 'estava em alerta' : NAME[y]}.` : 'Sem significado confirmado, uso esse áudio só para reconhecer a voz do cachorro.'); }
  function move(c, id) { const ex = mine(c), f = dog(c.dog); f.ex = f.ex.filter(e => e.c !== c.id); const h = heard(c); f.hist = (f.hist || []).filter(q => q.c !== c.id); c.dog = id; dog(id).ex.push(...ex); (dog(id).hist ||= []).push(...h); save(); retrain(); draw(); }
  function remove(c) { if (playing === c.id) silence(); const d = dog(c.dog); if (d) { d.ex = d.ex.filter(e => e.c !== c.id); d.hist = (d.hist || []).filter(h => h.c !== c.id); } S.clips = S.clips.filter(q => q !== c); drop(c.id); save(); retrain(); draw(); say(`Apaguei “${c.name}” e o que aprendi com ele.`); }
  function hint(c) {
    if (!c.n) return 'Não encontrei latido neste áudio. A descrição fica guardada, mas não aprendo com ele.';
    const u = understand(c.text), k = u.ids.length === 1 && LABEL[u.ids[0]];
    if (u.hurt) return 'Se ele parecia ter dor ou estar machucado, procure um veterinário. O app não avalia saúde.';
    if (c.y) return ''; if (k) return `Pela descrição, parece: ${NAME[k]}. Toque abaixo para confirmar.`;
    return c.text ? 'Escolha abaixo o que mais combina, para eu aprender.' : 'Descreva o que aconteceu e escolha o significado, para eu aprender.';
  }
  function card(c) {
    const li = el('li'), top = el('div', 'row'), b = el('button', 'ghost', playing === c.id ? 'Parar áudio' : 'Tocar áudio'), info = el('p', 'clipInfo'), s = el('strong', '', c.name), lab = el('label', '', 'O que aconteceu?'), t = el('textarea'), h = el('p', 'clipHint', hint(c)), ch = el('div', 'chips'), rm = el('button', 'ghost', 'Apagar áudio');
    li.dataset.id = c.id; info.append(s, ` ${c.dur < 1 ? 'menos de 1' : Math.round(c.dur)} s, ${c.n ? `${c.n} ${c.n > 1 ? 'trechos' : 'trecho'} com latido` : 'sem latido'}${c.guess ? `. Eu achei: ${NAME[c.guess]}` : ''}.`);
    b.type = rm.type = 'button'; b.hidden = !c.saved; b.onclick = () => play(c); t.id = 'clip-' + c.id; lab.htmlFor = t.id; t.rows = 2; t.maxLength = 240; t.value = c.text; t.placeholder = 'Ex.: chegou visita e ele correu para o portão';
    const paint = () => { h.textContent = hint(c); h.hidden = !h.textContent; const u = understand(c.text), k = !c.y && u.ids.length === 1 && LABEL[u.ids[0]]; [...ch.children].forEach(q => { q.setAttribute('aria-pressed', (c.y || '') === q.dataset.k); q.textContent = q.dataset.k ? (q.dataset.k === k ? 'Confirmar: ' : '') + (q.dataset.k === k ? NAME[k] : NAME[q.dataset.k][0].toUpperCase() + NAME[q.dataset.k].slice(1)) : 'Não sei'; }); };
    if (c.n) for (const k of [...KEYS, '']) { const q = el('button'); q.type = 'button'; q.dataset.k = k; q.onclick = () => { learn(c, k || null); document.querySelector(`#clips [data-id="${c.id}"] [data-k="${k}"]`)?.focus(); }; ch.append(q); }
    t.oninput = () => { c.text = t.value.slice(0, 240); paint(); clearTimeout(t.tm); t.tm = setTimeout(save, 500); }; t.onblur = () => { clearTimeout(t.tm); save(); };
    let first = 0; rm.onclick = () => { if (Date.now() - first < 4000) return remove(c); first = Date.now(); rm.textContent = 'Toque de novo para apagar'; setTimeout(() => { rm.textContent = 'Apagar áudio'; }, 4000); };
    if (S.dogs.length > 1) { const w = el('select'); w.setAttribute('aria-label', 'Cachorro deste áudio'); S.dogs.forEach(d => w.append(new Option(nameOf(d), d.id, false, d.id === c.dog))); w.onchange = () => move(c, w.value); top.append(w); }
    top.append(b, rm); li.append(info, lab, t, h, ch, top); paint(); return li;
  }
  function draw() {
    $('clips').replaceChildren(...S.clips.map(card)); const ok = S.clips.filter(c => c.y && c.guess), hit = ok.filter(c => c.y === c.guess).length;
    $('clipScore').hidden = !ok.length; $('clipScore').textContent = ok.length ? `Nos seus áudios confirmados, acertei ${hit} de ${ok.length} antes de aprender com cada um.` : '';
  }
  // Pergunta de quem é o áudio antes de analisar. Devolve o id do cachorro, ou null se a pessoa desistir.
  function ask(files) {
    return new Promise(ok => {
      const box = $('whose'); let pick = null;
      $('whoseFile').textContent = files.length > 1 ? `${files.length} áudios. Todos entram no cadastro do mesmo cachorro; se forem de cachorros diferentes, adicione separado.` : `“${files[0].name}” entra no cadastro dele.`;
      const add = (t, act, d) => { const b = el('button'); b.type = 'button'; if (d?.photo) { const i = new Image(); i.alt = ''; picture(i, d); b.append(i); } b.append(t); b.onclick = () => { pick = act; box.close(); }; return b; };
      $('whoseDogs').replaceChildren(...S.dogs.map(d => add(nameOf(d), () => d.id, d)), ...(S.dogs.length < 6 ? [add('Novo cachorro', newDog)] : []));
      box.onclose = async () => ok(pick ? await pick() : null); box.showModal();
    });
  }
  $('whoseCancel').onclick = () => $('whose').close();
  $('clipFile').onchange = async e => {
    const files = [...e.target.files]; e.target.value = ''; if (!files.length) return; if (busy) return say('Ainda estou analisando os áudios anteriores. Espere terminar.');
    const owner = await ask(files); if (!owner) return say('Nenhum áudio adicionado.'); if (busy) return;
    busy = true; silence(); let done = 0, bad = []; 
    try {
      for (const [i, f] of files.entries()) {
        if (S.clips.length >= MAX) { bad.push(`o limite é de ${MAX} áudios; apague algum para adicionar outros`); break; }
        const tag = files.length > 1 ? `${i + 1} de ${files.length}: ` : ''; let r;
        try { r = await analyseFile(f, p => say(`${tag}analisando “${f.name}”… ${p}`)); } catch (err) { bad.push(`“${f.name}”: ${err.friendly || 'não consegui analisar'}`); if (err.cancel) break; continue; }
        const d = dog(owner); if (!d) break; const c = { id: 'c' + Date.now().toString(36) + i, dog: d.id, t: Date.now(), name: f.name.replace(/\.[^.]+$/, '').slice(0, 60) || 'Áudio', text: '', y: null, dur: r.dur, n: 0, guess: null, saved: false };
        const o = r.ev.map(interpret).filter(q => q && q.kind === 'latido'); c.n = o.length;
        if (o.length) {
          const P = pool(o.slice(-3).map(q => q.m.p)); c.guess = KEYS[P.indexOf(Math.max(...P))];
          const pick = o.length <= PER ? o : Array.from({ length: PER }, (_, j) => o[Math.floor(j * o.length / PER)]);
          for (const q of pick) { const m = makeMemory(q.v, q.g, null); m.c = c.id; if (valid(m)) d.ex.push(m); } while (d.ex.length > 300) d.ex.shift();
          for (const q of o) add(d, entry(q, false, { c: c.id }));
        }
        if (f.size <= KEEP) c.saved = await put(c.id, f); S.clips.unshift(c); done++; save(); draw(); if (o.length) retrain();
      }
    } finally { busy = false; }
    say([done ? `${done} ${done > 1 ? 'áudios adicionados' : 'áudio adicionado'} ao cadastro de ${nameOf(dog(owner) || dog())}. Descreva o que aconteceu ${done > 1 ? 'em cada um' : 'nele'}.` : '', bad.length ? `Não entrou: ${bad.join('; ')}.` : '', isFull() ? 'Não há espaço neste navegador para guardar.' : ''].filter(Boolean).join(' '));
    if (done) document.querySelector('#clips textarea')?.focus({ preventScroll: false });
  };
  return { draw, clear(id) { silence(); for (const c of S.clips) if (!id || c.dog === id) drop(c.id); S.clips = id ? S.clips.filter(c => c.dog !== id) : []; draw(); } };
}
