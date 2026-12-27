// Frases em primeira pessoa, sem gênero do cachorro. {n} = nome.
export const MEANING = { A: 'Alerta: alguém ou algo estranho', C: 'Chamando: quer companhia', P: 'Brincadeira: animação', choro: 'Choro: precisa de algo', rosnado: 'Rosnado: aviso ou jogo', uivo: 'Uivo: chamando de longe', ganido: 'Ganido: susto, dor ou euforia' };
export const SHORT = { A: 'Alerta ou estranho', C: 'Queria companhia', P: 'Queria brincar' };
export const PHRASES = {
  A: ['Ei! Tem alguém aí! Vem ver comigo!', 'Atenção! Ouvi uma coisa estranha.', 'Quem é? Eu não conheço essa pessoa!', 'Estou de olho! Tem movimento por aqui.'],
  C: ['Cadê você? Vem ficar comigo!', 'Estou me sentindo só. Volta aqui?', 'Ei, me nota! Quero ficar pertinho de você.', 'Não me deixa aqui, por favor!'],
  P: ['Vamos brincar! Joga a bolinha!', 'Isso é bom demais! De novo, de novo!', 'Corre atrás de mim! Vem!', 'Que alegria! Bora brincar mais!'],
  comida: ['Isso aí é comida? Eu também quero!', 'Estou de olho no meu potinho. Já está na hora?'],
  passeio: ['Vamos passear? Pega a guia, vai!', 'Passeio! Passeio! Estou esperando!'],
  choro: ['Preciso de você. Pode vir aqui?', 'Tem algo me incomodando. Me dá uma atenção?'],
  rosnado: ['Calma aí. Preciso de espaço agora.', 'Não estou gostando disso. Vai com calma.'],
  rosnadoP: ['Grrr! É de brincadeira! Puxa mais forte!'],
  uivo: ['Auuu! Estou aqui! Alguém me responde?'],
  ganido: ['Ai! Levei um susto! Vê se está tudo bem comigo?'],
  unsure: ['Eu falei uma coisa, mas não deu para entender direito.']
};
export const HELLO = 'Oi! Esta é a minha voz.';
// Nome do arquivo gravado de cada frase (app/voz/<nome>.mp3). Mudou uma frase? Rode tools/gravar_voz.py.
export const clip = t => { let h = 0x811c9dc5; for (const b of new TextEncoder().encode(t)) h = Math.imul(h ^ b, 0x01000193) >>> 0; return h.toString(16).padStart(8, '0'); };
export const SPOKEN = [...new Set([HELLO, ...Object.values(PHRASES).flat()])];
