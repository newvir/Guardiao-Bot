// Modelos de servidor para duas pessoas. Saíram de uma regra só: canal que os dois não abririam toda semana não entra.
// painel: o que o bot publica no canal. so: 0 ou 1, só aquela pessoa escreve. estados: cargos que cada um liga e desliga nos botões. mudo: o bot não marca a pessoa enquanto durar.
const v = (nome, emoji, limite = 0) => ({ nome, emoji, voz: true, limite }); const t = (nome, emoji, topico, painel = []) => ({ nome, emoji, topico, painel: [painel].flat() });
// som: canal de pedir música. Os bots só enxergam este e as calls, nunca a conversa.
const musica = { ...t('música', '🎵', 'Peçam as músicas aqui. A lista guarda as de vocês.', 'lista'), som: true };
const MODELOS = {
  longe: { nome: 'Longe, mas junto', para: 'Namoro à distância, com horários que não batem', cores: ['FF7A90', '5B8DEF'],
    cats: [['💬', 'Nós', [t('conversa', '💬', 'O papo do dia. Ninguém precisa responder na hora.'), t('quando-der', '🌙', 'Recados, fotos e áudios para ver com calma.'), t('como-estou', '🟢', 'Avise como você está, sem precisar explicar.', 'estado')]],
      ['✈️', 'Próximo encontro', [t('contagem', '⏳', 'Quantos dias faltam.', 'datas'), t('planos-da-viagem', '🧳', 'Passagens, gastos e o que fazer.', 'lista')]],
      ['🎬', 'Juntos', [t('filmes-e-séries', '🍿', 'O que ver juntos.', 'lista'), musica, v('Call', '🔊'), v('Cinema', '🎬'), v('Dormindo', '😴')]]],
    estados: [['Livre agora', '57F287', 3], ['Ocupado', '95A5A6', 8, true], ['Dormindo', '5865A3', 9, true]] },
  jogos: { nome: 'Player 2', para: 'Casal que joga quase toda noite', cores: ['E74C3C', '1ABC9C'],
    cats: [['🏠', 'Nós dois', [t('papo', '💬', 'Conversa, memes e links.'), t('prints', '📸', 'Capturas e clipes das jogatinas.')]],
      ['🎮', 'Jogos', [t('hoje-à-noite', '🌃', 'Cada um marca o clima de hoje. Ninguém é cobrado.', 'estado'), t('pra-zerar', '🕹️', 'Jogos para terminar juntos, sem prazo.', 'lista')]],
      ['🔊', 'Calls', [musica, v('Jogando juntos', '🎮'), v('Cada um no seu', '🎧'), v('Sessão pipoca', '🍿')]]],
    estados: [['Topo competitivo', 'F1C40F', 6], ['Jogo calmo', '9B59B6', 6], ['Só companhia', '3498DB', 6]] },
  casa: { nome: 'Nossa Casa', para: 'Casal que mora junto e divide a rotina', cores: ['4C8DAE', '7BAE7F'],
    cats: [['🏠', 'Dia a dia', [t('conversa', '💬', 'Papo, recados e avisos rápidos.'), t('mercado', '🛒', 'O que falta em casa. Abra no celular durante a compra.', 'lista'), t('tarefas', '🧹', 'O que fazer em casa, sem dono fixo.', 'lista')]],
      ['📌', 'Organização', [t('contas', '🧾', 'Vencimentos e o que já foi pago. Não guarde senhas nem documentos aqui.', 'lista'), t('planos', '🗺️', 'Viagens, compras grandes e ideias. Abra um tópico para cada plano.'), t('cofrinho', '🐷', 'O que os dois estão juntando.', 'cofrinho')]],
      ['🔊', 'Call', [musica, v('Sala de casa', '🛋️')]]],
    estados: [['Em foco', '8A8F98', 3, true], ['Na rua', 'E8A35C', 6]] },
  cantinho: { nome: 'Nosso Cantinho', para: 'Namoro recente: carinho sem cobrança', cores: ['E8899A', '6C8EBF'],
    cats: [['💬', 'Dia a dia', [t('conversa', '💬', 'Papo normal, memes e bom dia.'), t('combinados', '📌', 'Passeios, filmes e lugares para ir.', 'lista'), t('nossas-datas', '🗓️', 'Há quanto tempo, e o que vem aí.', 'datas')]],
      ['💞', 'Nosso', [t('fotos', '📷', 'Uma foto e uma frase. Vira álbum.'), t('cartinhas', '💌', 'Curtas ou longas. Uma reação já vale como resposta.'), t('potinho', '🫙', 'Uma pergunta por semana e momentos bons em uma linha.', ['potinho', 'pergunta'])]],
      ['🌙', 'Calls', [musica, v('Só nós', '🌙'), v('Sessão', '🎬')]]], estados: [] },
  essencial: { nome: 'Só o Essencial', para: 'Juntos há anos, sem paciência para canal demais', cores: ['E07A5F', '3D8B7D'],
    cats: [['💞', 'Nós', [t('conversa', '💬', 'Tudo do dia a dia.'), t('não-esquecer', '📌', 'Contas, compras e datas. Sem bate-papo, para nada se perder.', ['datas', 'lista']), t('guardados', '📷', 'Só o que vale rever.'), musica, v('Juntos', '🔊')]]], estados: [] },
  foco: { nome: 'Foco a Dois', para: 'Casal que estuda, trabalha e tem metas', cores: ['E67E22', '3498DB'],
    cats: [['💬', 'Nós', [t('conversa', '💬', 'Papo do dia, sem falar de meta.'), t('agenda', '🗓️', 'Provas, contas e compromissos.', ['datas', 'lista']), t('cofrinho', '🐷', 'A meta de dinheiro dos dois.', 'cofrinho')]],
      ['📚', 'Foco', [t('como-estou', '🟢', 'Avise que está estudando ou quer silêncio, sem explicar.', 'estado'), t('conquistas', '🏆', 'Só vitórias, e só se quiser contar.'), musica, v('Estudo calado', '🤫'), v('Pausa e papo', '☕')]],
      ['🌱', 'Cada um no seu', [{ ...t('canto', '🌱', 'Anotações, metas e treino. Só quem é dono escreve.'), so: 0 }, { ...t('canto', '🌿', 'Anotações, metas e treino. Só quem é dono escreve.'), so: 1 }]]],
    estados: [['Em foco', '27AE60', 3, true], ['Em silêncio', '7F8C8D', 12, true]] },
};
const PERGUNTAS = [
  'Qual foi a melhor parte da sua semana?', 'O que te fez rir hoje ou ontem?', 'Que lugar você quer conhecer comigo?', 'Qual comida você comeria toda semana sem enjoar?', 'O que eu faço que te deixa mais tranquilo?', 'Qual foi a sua primeira impressão de mim?',
  'Que música lembra a gente?', 'O que você queria ter mais tempo para fazer?', 'Qual lembrança nossa você mais gosta de contar?', 'O que te deixou orgulhoso de si nos últimos tempos?', 'Como seria um domingo perfeito?', 'Que hábito meu você acha engraçado?',
  'O que você aprendeu comigo?', 'Que filme você veria de novo comigo?', 'O que te acalma num dia ruim?', 'Qual foi o melhor presente que você já ganhou?', 'Se a gente tivesse um dia livre amanhã, o que faria?', 'Qual medo bobo você tem?',
  'O que você queria que eu perguntasse mais?', 'Qual foi a última coisa nova que você experimentou?', 'De que jeito você gosta de receber carinho?', 'Que coisa pequena melhora o seu dia?', 'Qual sonho antigo você ainda tem?', 'O que a gente devia fazer mais vezes?',
  'Que apelido você nunca contou que gosta?', 'Qual foi o dia mais bonito que a gente passou?', 'O que você admira em alguém da sua família?', 'Se pudesse morar em outro lugar por um ano, onde seria?', 'Qual tradição só nossa a gente podia inventar?', 'O que te cansa e eu talvez não perceba?',
  'Qual cheiro te lembra a infância?', 'O que você faria se não tivesse medo de errar?', 'Que elogio você nunca esqueceu?', 'O que você espera do próximo mês?', 'Qual comida a gente devia aprender a fazer?', 'O que te deu vontade de me contar e você não contou ainda?',
  'Qual foi a coisa mais aleatória que você pensou hoje?', 'Em que a gente é parecido? E em que é diferente?', 'O que você agradece nesta semana?', 'Como você se imagina daqui a cinco anos?',
];
module.exports = { MODELOS, PERGUNTAS };
