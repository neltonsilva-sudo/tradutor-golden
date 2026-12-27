// Entende a descrição da cena por palavras, no próprio aparelho. Só escolhe entre as situações que o app já conhece.
const plain = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const W = {
  sozinho: /\b(sozinh[oa]s?|sozinh\w*|ficou so|esta so|ta so|ninguem|sai(mos|ram|u)?( de casa| pr\w*| para)|fui (trabalhar|embora|para|pro|pra)|foram embora|foi embora|sem (ninguem|mim|companhia)|pres[oa]|trancad[oa]|fechad[oa]|saudade\w*|quer (atencao|carinho|colo|companhia|entrar)|pedindo (atencao|carinho|colo)|carente)\b/g,
  campainha: /\b(campainha|interfone|portao|porta|carteiro|entregador\w*|entrega|motoboy|visita\w*|estranh[oa]s?|desconhecid[oa]s?|alguem|pessoas? (na|no|passando|chegando)|chegou|chegaram|chegando|bateram|batendo|vizinh[oa]s?|barulho\w*|moto|motos|carro|carros|caminhao|gato|gatos|outro cachorro|outros cachorros|cachorro (na|da) rua|passarinho\w*|rua|janela)\b/g,
  brincadeira: /\b(brinc\w*|bola|bolas|bolinha\w*|brinquedo\w*|corr(e|er|endo)|pulando|pegar o graveto|graveto|cabo de guerra|frisbee|piscina|criancas?|animad[oa]|festa)\b/g,
  comida: /\b(comida|comendo|comer|racao|petisco\w*|biscoito|almoc\w*|jant\w*|cozinha|cozinhando|fome|pote|potinho|tigela|churrasco|lanche|carne|osso)\b/g,
  passeio: /\b(passe(io|ar|ando|amos)|coleira|guia|parque|pracinha|praca|caminhada|caminhar)\b/g
};
const HURT = /\b(dor|dores|machuc\w*|sangr\w*|vomit\w*|mancando|doente|convuls\w*|engasg\w*|nao respira|envenen\w*)\b/, FEAR = /\b(fogos|foguete\w*|rojao|rojoes|trovao|trovoada\w*|trovoes|raio|raios|medo|assustad[oa]|tremendo)\b/;
// { ids: situações possíveis (1 = entendeu; 2 ou mais = ambíguo; 0 = não associou), hurt, fear }
export function understand(text) {
  const t = plain(text), hurt = HURT.test(t), fear = FEAR.test(t), n = {};
  // "não quer brincar", "sem comida": a palavra negada não conta. "não tem ninguém" continua valendo.
  const u = t.replace(/\b(nao|sem|nunca) (?!ninguem|mim|companhia|tem ninguem|ha ninguem)((quer|quis|esta|ta|tem|teve|foi|e|era) )?(de |mais |a |o )?\w+/g, ' ');
  for (const k in W) { const m = u.match(W[k]); if (m) n[k] = new Set(m).size; }
  // Quem saiu ou não está pesa mais que "porta", "rua" ou "chegou" na mesma frase.
  if (n.sozinho && n.campainha && /\b(sozinh\w*|ninguem|foi embora|foram embora)\b/.test(u)) delete n.campainha;
  if (hurt || fear) return { ids: [], hurt, fear };
  const top = Math.max(0, ...Object.values(n)); return { ids: Object.keys(n).filter(k => n[k] === top), hurt, fear };
}
