// Treinador: roda fora da tela para o app não travar. Guarda a Memória de quem não mudou, para só refazer o necessário.
import { unpack, trainAll } from './brain.js';
import DATA from './brain-data.js';
const D = unpack(DATA), cache = new Map();
onmessage = e => { const t = performance.now(); postMessage({ seq: e.data.seq, nets: trainAll(D, e.data.dogs, cache), ms: performance.now() - t }); };
