// O que o /montar-servidor cria. "liga" diz qual opção do bot recebe o canal. tipo da categoria: leitura (só a equipe escreve), aberta ou privada.
const CARGOS = [
  { id: 'admin', nome: 'Administrador', cor: 'e8433f', separado: true, para: 'cuida de tudo' },
  { id: 'mod', nome: 'Moderador', cor: 'e67e22', separado: true, para: 'expulsa, silencia e apaga mensagens' },
  { id: 'ajudante', nome: 'Ajudante', cor: 'f1c40f', separado: true, para: 'silencia e ajuda quem chega' },
  { id: 'bots', nome: 'Bots', cor: '95a5a6', para: 'automático para bots' },
  { id: 'membro', nome: 'Membro', cor: '3498db', para: 'automático para quem entra' },
  { id: 'quer-avisos', nome: 'Avisos', cor: '5865f2', menu: true, para: 'cada um escolhe' },
  { id: 'eventos', nome: 'Eventos', cor: 'eb459e', menu: true, para: 'cada um escolhe' },
  { id: 'sorteios', nome: 'Sorteios', cor: '57f287', menu: true, para: 'cada um escolhe' },
];
// Cargos a mais do estilo Interação. As tags não são marcáveis: só o /chamar marca. vagas: quantas pessoas dá para chamar, sem contar quem chama.
const tag = (id, nome, tipo, cor, para, mais) => ({ id: `tag-${id}`, nome, tag: tipo, cor, para, ...mais });
const CARGOS_INTERACAO = {
  admin: [{ id: 'gerente', nome: 'Gerente', cor: 'd35400', separado: true, para: 'cuida dos canais e da equipe, sem mexer em cargos nem no servidor' }],
  mod: [{ id: 'mod-call', nome: 'Moderador de Call', cor: 'e59866', separado: true, para: 'cuida das calls: silencia, move e põe de castigo' }],
  ajudante: [{ id: 'anfitriao', nome: 'Anfitrião', cor: '1abc9c', separado: true, para: 'recebe quem chega e puxa conversa. Não pune' }],
  sorteios: [
    tag('call', 'Chama pra call', 'call', '9b59b6', 'topa entrar numa call'), tag('chat', 'Chama pra chat', 'chat', '3498db', 'topa conversar por texto'), tag('jogar', 'Topa qualquer jogo', 'call', '2ecc71', 'joga de tudo'),
    tag('filme', 'Filme e série', 'call', 'c0392b', 'topa assistir junto'), tag('madrugada', 'Madrugada', 'call', '34495e', 'acordado de madrugada', { noite: true }),
    tag('peak', 'PEAK', 'jogo', 'e67e22', 'até 4 pessoas', { vagas: 3 }), tag('codenames', 'Codenames', 'jogo', 'e74c3c', 'a partir de 4 pessoas'), tag('roblox', 'Roblox', 'jogo', '95a5a6', 'depende do jogo'), tag('gartic', 'Gartic Phone', 'jogo', 'f39c12', 'a partir de 4 pessoas'),
    tag('amongus', 'Among Us', 'jogo', 'e91e63', 'de 4 a 15 pessoas', { vagas: 14 }), tag('repo', 'R.E.P.O.', 'jogo', '7f8c8d', 'até 6 pessoas', { vagas: 5 }), tag('stop', 'Stop', 'jogo', '16a085', 'quanto mais gente, melhor'), tag('minecraft', 'Minecraft', 'jogo', '27ae60', 'depende do mundo')],
};
const TODOS_CARGOS = CARGOS.flatMap((c) => [c, ...(CARGOS_INTERACAO[c.id] ?? [])]);
// Versão light: só o que um servidor pequeno usa todo dia. O resto fica desligado até alguém criar o canal.
const LIGHT = { interacao: { inicio: ['cargos'], texto: ['chamar-gente'], voz: 'criar-sala', cargos: ['tag-call', 'tag-chat', 'tag-jogar'] }, comunidade: {}, jogos: { texto: ['time'], voz: 'squad1' }, estudos: { texto: ['duvidas', 'materiais'], voz: 'foco' }, criador: { avisos: 'novidades' } };
const cargosDe = (estilo, light) => (light ? TODOS_CARGOS.filter((c) => ['admin', 'mod', 'membro', ...(LIGHT[estilo].cargos ?? [])].includes(c.id)) : ESTILOS[estilo]?.interacao ? TODOS_CARGOS : CARGOS);
const CARGOS_EQUIPE = ['admin', 'gerente', 'mod', 'mod-call', 'ajudante'];
const reg = (...t) => t.map((x) => ['registros', `${x}Canal`]);
const COMECO = { id: 'inicio', nome: 'Comece aqui', emoji: '📌', tipo: 'leitura', canais: [
  { id: 'boasvindas', nome: 'boas-vindas', emoji: '👋', liga: [['boasvindas', 'canalEntrada']] }, { id: 'regras', nome: 'regras', emoji: '📜' },
  { id: 'avisos', nome: 'avisos', emoji: '📢' }, { id: 'cargos', nome: 'cargos', emoji: '🎭' }] };
const COMUNIDADE = { id: 'comunidade', nome: 'Comunidade', emoji: '💬', tipo: 'aberta', canais: [
  { id: 'geral', nome: 'geral', emoji: '💬', liga: [['automacao', 'canalImpulso']] }, { id: 'midias', nome: 'mídias', emoji: '📸', topico: 'Fotos, vídeos e links' }, { id: 'comandos', nome: 'comandos', emoji: '🤖', topico: 'Use os comandos aqui. Comece com /perfil ver e /ranking' },
  { id: 'aniversarios', nome: 'aniversários', emoji: '🎂', leitura: true, liga: [['aniversarios', 'canal']] }, { id: 'sugestoes', nome: 'sugestões', emoji: '💡', leitura: true, liga: [['comunidade', 'canalSugestoes']] },
  { id: 'destaques', nome: 'destaques', emoji: '⭐', leitura: true, liga: [['comunidade', 'canalDestaques']] }, { id: 'niveis', nome: 'níveis', emoji: '🏆', leitura: true, liga: [['estatisticas', 'canalCargos'], ['estatisticas', 'canalPosts']] }] };
const CRIAR = { id: 'criar-sala', nome: '➕ Criar sala', voz: true, liga: [['salas', 'canal']] };
const VOZ = [{ id: 'conversa', nome: 'Conversa', voz: true }, { id: 'musica', nome: 'Música', voz: true }, { id: 'ausente', nome: 'Ausente', voz: true }];
const EQUIPE = [
  { id: 'equipe', nome: 'Equipe', emoji: '🛡️', tipo: 'privada', ver: ['ajudante', 'mod-call', 'mod', 'gerente', 'admin'], canais: [
    { id: 'equipe-conversa', nome: 'conversa-da-equipe', emoji: '🗨️' }, { id: 'alertas', nome: 'alertas-e-denúncias', emoji: '🚨', topico: 'Denúncias, contas suspeitas e casos para a equipe decidir', liga: [['geral', 'canalAlertas']] },
    { id: 'equipe-avisos', nome: 'avisos-da-equipe', emoji: '📋', topico: 'Quem cadastrou ou mudou o aniversário', liga: [['aniversarios', 'canalAvisos']] }, { id: 'reuniao', nome: 'Reunião da equipe', voz: true }] },
  { id: 'administracao', nome: 'Administração', emoji: '👑', tipo: 'privada', ver: ['admin'], canais: [{ id: 'adm', nome: 'administração', emoji: '👑' }, { id: 'adm-comandos', nome: 'comandos-admin', emoji: '⚙️', topico: 'Configure o bot aqui: /config, /modulos e /ajuda' }] },
  { id: 'registros', nome: 'Registros', emoji: '🗂️', tipo: 'privada', leitura: true, ver: ['mod', 'gerente', 'admin'], canais: [
    { id: 'reg-geral', nome: 'registro-geral', emoji: '📒', liga: [['geral', 'canalLogs']] }, { id: 'reg-mensagens', nome: 'mensagens-apagadas', emoji: '🗑️', topico: 'Mensagens e imagens apagadas ou editadas', liga: reg('apagadas', 'editadas', 'massa') },
    { id: 'reg-entradas', nome: 'entradas-e-saídas', emoji: '🚪', liga: reg('entradas') }, { id: 'reg-perfis', nome: 'perfis-e-cargos', emoji: '🪪', topico: 'Foto, nome, apelido e cargos', liga: reg('perfis', 'membros') },
    { id: 'reg-voz', nome: 'registro-de-voz', emoji: '🎙️', liga: reg('voz') }, { id: 'reg-moderacao', nome: 'moderação', emoji: '🔨', liga: reg('manuais') }, { id: 'reg-servidor', nome: 'mudanças-no-servidor', emoji: '🏗️', topico: 'Canais, cargos, convites e bots', liga: reg('estrutura', 'convites') }] },
];
const ESTILOS = {
  interacao: { nome: 'Interação', para: 'Conversa, call e jogos entre adultos, com tags', interacao: true, extra: [{ id: 'interacao', nome: 'Interação', emoji: '🫂', tipo: 'aberta', canais: [{ id: 'chamar-gente', nome: 'chamar-gente', emoji: '📣', leitura: true, topico: 'Chame quem quer jogar, entrar na call ou conversar', liga: [['chamar', 'canal']] }, { id: 'apresentacao', nome: 'apresente-se', emoji: '🙋', lento: 300, topico: 'Apelido, do que você gosta e o que joga. Não publique dados pessoais' }, { id: 'jogando', nome: 'jogos', emoji: '🎮', topico: 'Códigos de sala, dicas e prints de todos os jogos' }] }],
    voz: [{ id: 'ouvindo', nome: 'Só ouvindo', voz: true }, { id: 'papo4', nome: 'Papo a 4', voz: true, limite: 4 }, { id: 'jogar1', nome: 'Jogos 1', voz: true, limite: 5 }, { id: 'jogar2', nome: 'Jogos 2', voz: true, limite: 10 }, { id: 'festa', nome: 'Festa', voz: true, limite: 16 }, CRIAR] },
  comunidade: { nome: 'Comunidade', para: 'Conversa aberta com muita gente', extra: [], voz: [{ id: 'grupo', nome: 'Grupo pequeno', voz: true, limite: 5 }, CRIAR] },
  jogos: { nome: 'Jogos', para: 'Clã, time ou galera que joga junto', extra: [{ id: 'jogos', nome: 'Jogos', emoji: '🎮', tipo: 'aberta', canais: [{ id: 'time', nome: 'procurando-time', emoji: '🔎', lento: 30, topico: 'Diga o jogo, o horário e quantas vagas' }, { id: 'clipes', nome: 'clipes', emoji: '🎬' }, { id: 'dicas', nome: 'dicas', emoji: '🧠' }] }], voz: [{ id: 'dupla', nome: 'Dupla', voz: true, limite: 2 }, { id: 'squad1', nome: 'Squad 1', voz: true, limite: 4 }, { id: 'squad2', nome: 'Squad 2', voz: true, limite: 4 }, CRIAR] },
  estudos: { nome: 'Estudos', para: 'Turma ou grupo de estudo', extra: [{ id: 'estudos', nome: 'Estudos', emoji: '📚', tipo: 'aberta', canais: [{ id: 'duvidas', nome: 'dúvidas', emoji: '❓' }, { id: 'materiais', nome: 'materiais', emoji: '📎' }, { id: 'metas', nome: 'metas-do-dia', emoji: '✅' }] }], voz: [{ id: 'foco', nome: 'Foco em silêncio', voz: true }, { id: 'estudo', nome: 'Estudo em grupo', voz: true }] },
  criador: { nome: 'Criador de conteúdo', para: 'Vídeos, lives ou arte', extra: [{ id: 'conteudo', nome: 'Conteúdo', emoji: '🎥', tipo: 'aberta', canais: [{ id: 'novidades', nome: 'vídeos-e-lives', emoji: '🔴', leitura: true }, { id: 'fanarts', nome: 'fan-arts', emoji: '🎨' }, { id: 'ideias', nome: 'ideias-de-conteúdo', emoji: '💭', lento: 60 }] }], voz: [{ id: 'publico', nome: 'Com o público', voz: true, limite: 10 }] },
};
const REGRAS = ['**1. Respeito.** Nada de ofensa, preconceito ou perseguição.', '**2. Sem spam.** Não repita mensagens nem marque pessoas sem motivo.', '**3. Divulgação** só com autorização da equipe.', '**4. Nada de conteúdo adulto, violento ou ilegal.**', '**5. Proteja seus dados.** Não publique dados seus nem de outras pessoas.', '**6. Cuidado com golpes.** A equipe nunca pede senha nem código.', '', 'Viu algo errado? Clique com o botão direito na mensagem (ou segure, no celular) > **Apps** > **Denunciar mensagem**. A pessoa não fica sabendo.'].join('\n');
const REGRAS_18 = REGRAS.replace('**4. Nada de conteúdo adulto, violento ou ilegal.**', '**4. Só maiores de 18.** Consentimento sempre: não é não. Nada que envolva menores, nada ilegal, e nunca publique foto ou conversa de alguém sem autorização.');
const REGRAS_INTERACAO = '**7. Tag é convite para o assunto dela**, e não para cantada. Só mande mensagem privada a quem deixou.\n**8. Não grave a call** nem espalhe print de conversa.\n';
const regrasDe = (estilo, adulto) => { const r = adulto ? REGRAS_18 : REGRAS; return ESTILOS[estilo]?.interacao ? r.replace('\n\nViu', `\n${REGRAS_INTERACAO}\nViu`) : r; };
const plantaLight = (estilo) => {
  const e = ESTILOS[estilo]; const l = LIGHT[estilo]; const todos = new Map([COMECO, COMUNIDADE, ...e.extra, ...EQUIPE, { canais: [...VOZ, ...e.voz] }].flatMap((c) => c.canais.map((x) => [x.id, x]))); const c = (id, mais) => ({ ...todos.get(id), ...mais });
  return [{ ...COMECO, canais: [c('regras'), c(l.avisos ?? 'avisos'), ...(l.inicio ?? []).map((x) => c(x))] }, { ...COMUNIDADE, canais: [c('geral', { liga: [...todos.get('geral').liga, ['boasvindas', 'canalEntrada']] }), ...(l.texto ?? []).map((x) => c(x))] },
    { id: 'voz', nome: 'Voz', emoji: '🔊', tipo: 'aberta', canais: [c('conversa'), ...(l.voz ? [c(l.voz, { nome: todos.get(l.voz).nome.replace(/ \d$/, '') })] : [])] }, { ...EQUIPE[0], ver: ['mod', 'admin'], canais: [c('equipe-conversa'), c('alertas'), c('reg-geral', { leitura: true })] }];
};
const planta = (estilo, light) => { if (light) return plantaLight(estilo); const e = ESTILOS[estilo]; return [COMECO, COMUNIDADE, ...e.extra, { id: 'voz', nome: 'Voz', emoji: '🔊', tipo: 'aberta', canais: [VOZ[0], ...e.voz, VOZ[1], VOZ[2]] }, ...EQUIPE]; };
// O que cada canal faz e outros nomes comuns, para reconhecer o que o servidor já tem. Sem acento, com hífen.
const CONHECE = {
  'boasvindas': ['Mensagem com imagem para quem entra', 'bem-vindo bem-vindos bem-vindas boas-vindas welcome chegada recepcao entrada'],
  'regras': ['Regras do servidor', 'regra rules regulamento leia-as-regras'],
  'avisos': ['Onde a equipe publica com /anuncio', 'anuncios anuncio announcements comunicados noticias novidades informes'],
  'cargos': ['Menu para cada um escolher os próprios cargos', 'cargo pegue-seu-cargo autorole auto-role registro registre-se tags'],
  'geral': ['Conversa. Também agradece quem impulsiona', 'chat bate-papo conversa general lounge papo chat-geral'],
  'midias': ['Fotos, vídeos e links', 'midia media fotos imagens fotos-e-videos galeria'],
  'comandos': ['Para usar os comandos dos bots', 'comando commands bot bots cmds cmd bot-comandos spam-bot'],
  'aniversarios': ['Parabéns e botão para cadastrar a data', 'aniversario niver birthday birthdays'],
  'sugestoes': ['Ideias dos membros, com votação', 'sugestao suggestions ideias'],
  'destaques': ['Mensagens que ganharam muitas estrelas', 'destaque starboard mural hall-da-fama'],
  'niveis': ['Quem subiu de nível e o ranking automático', 'nivel level levels level-up ranking rank xp'],
  'conversa': ['Sala de voz principal', 'geral call sala voz sala-de-voz bate-papo sala-principal lobby'],
  'musica': ['Sala de voz para ouvir música', 'musicas music som'],
  'ausente': ['Para onde vai quem fica parado na call', 'afk away dormindo ausentes'],
  'equipe-conversa': ['Conversa da equipe', 'staff equipe chat-staff staff-chat moderacao mods chat-mod conversa-equipe'],
  'alertas': ['Denúncias, contas suspeitas e casos para decidir', 'alerta alertas denuncias denuncia reports bot-alertas tickets'],
  'equipe-avisos': ['Quem cadastrou ou mudou o aniversário', 'avisos-staff staff-avisos avisos-equipe'],
  'reuniao': ['Sala de voz da equipe', 'staff equipe reuniao-staff call-staff staff-call reunioes'],
  'adm': ['Conversa da administração', 'adm admin admins administradores chat-adm diretoria donos'],
  'adm-comandos': ['Para configurar o bot', 'comandos-adm config bot-config setup comandos-staff configuracoes comandos'],
  'reg-geral': ['Ações do bot e o que não tem canal próprio', 'logs log registros registro bot-registros modlogs mod-logs audit-log auditoria'],
  'reg-mensagens': ['Mensagens e imagens apagadas ou editadas', 'mensagens log-mensagens logs-mensagens msg-logs message-logs logs-chat'],
  'reg-entradas': ['Quem entrou e quem saiu', 'entradas saidas entrada-saida log-entradas logs-entradas join-logs entradas-saidas logs-entrada entrada'],
  'reg-perfis': ['Foto, nome, apelido e cargos', 'log-cargos logs-cargos role-logs logs-membros member-logs perfis'],
  'reg-voz': ['Quem entrou, saiu ou mudou de call', 'log-voz logs-voz voice-logs log-call logs-call'],
  'reg-moderacao': ['Punições feitas na mão, fora do bot', 'punicoes log-punicoes logs-punicoes bans banimentos logs-mod castigos'],
  'reg-servidor': ['Canais, cargos, convites e bots', 'log-servidor logs-servidor server-logs logs-canais'],
  'chamar-gente': ['Chamar quem quer jogar, entrar na call ou conversar', 'chamar marcar pings procurando-gente quem-topa'],
  'apresentacao': ['Cada um se apresenta', 'apresentacao apresentacoes se-apresente quem-sou-eu'],
  'jogando': ['Códigos de sala, dicas e prints', 'jogo games gaming chat-jogos'],
  'ouvindo': ['Sala para quem quer entrar sem falar', 'ouvintes sem-microfone mutados'],
  'papo4': ['Conversa com pouca gente', 'papo quarteto'],
  'jogar1': ['Sala para jogos de até 5 pessoas', 'jogos game gaming'],
  'jogar2': ['Sala para jogos de até 10 pessoas', 'jogos-em-grupo'],
  'festa': ['Sala para grupos grandes', 'party festas'],
  'criar-sala': ['Quem entra ganha uma sala própria, que some vazia', 'criar-sala criar-call crie-sua-sala join-to-create'],
  'time': ['Achar gente para jogar', 'procurar-time lfg squad procura-se'],
  'clipes': ['Clipes e prints das partidas', 'clips clipes-e-prints highlights prints'],
  'dicas': ['Dicas e builds', 'builds guias dicas-e-builds'],
  'duvidas': ['Perguntas da turma', 'duvida ajuda perguntas help'],
  'materiais': ['Resumos, livros e links', 'material arquivos resumos'],
  'metas': ['Metas de estudo do dia', 'metas rotina'],
  'novidades': ['Vídeo novo ou live começando', 'lives videos live youtube twitch'],
  'fanarts': ['Desenhos dos fãs', 'fanart fanarts artes desenhos'],
  'ideias': ['Ideias para os próximos vídeos', 'ideias-de-videos ideias'],
  'grupo': ['Sala para poucas pessoas', 'trio'],
  'dupla': ['Sala para duas pessoas', 'duo'],
  'squad1': ['Sala do primeiro time', 'squad time-1'],
  'squad2': ['Sala do segundo time', 'time-2'],
  'foco': ['Estudar sem conversar', 'foco silencio'],
  'estudo': ['Estudar conversando', 'estudo estudando'],
  'publico': ['Conversar com o público', 'publico live'],
};
const CONHECE_CATEGORIA = {'inicio': 'inicio informacoes info importante informacao recepcao', 'comunidade': 'conversa chat chats geral bate-papo principal textos texto', 'voz': 'call calls canais-de-voz voice voz salas', 'equipe': 'staff equipe moderacao mods', 'administracao': 'adm admin administracao diretoria', 'registros': 'logs log registro registros', 'jogos': 'jogo games gaming', 'interacao': 'interacoes social socializar', 'estudos': 'estudo materias', 'conteudo': 'conteudo videos lives'};
const CONHECE_CARGO = {'admin': 'adm admin admins administradores administracao diretor gerente patrao', 'mod': 'mod mods moderadores moderacao staff equipe', 'ajudante': 'helper ajudantes suporte trial estagiario aprendiz', 'bots': 'bot robos', 'membro': 'membros member members geral comunidade de-casa', 'quer-avisos': 'aviso anuncios notificacoes', 'eventos': 'evento events', 'sorteios': 'sorteio giveaway giveaways',
  'gerente': 'gerentes gerencia manager coordenador', 'mod-call': 'mod-call mods-call moderador-voz moderacao-call', 'anfitriao': 'anfitria anfitrioes host recepcionista', 'tag-call': 'call ping-call', 'tag-chat': 'chat ping-chat', 'tag-jogar': 'gamer jogador gamers', 'tag-filme': 'filme filmes series', 'tag-madrugada': 'coruja madrugador',
  'tag-peak': 'peak', 'tag-codenames': 'codename', 'tag-roblox': 'roblox', 'tag-gartic': 'gartic garticphone', 'tag-amongus': 'amongus among', 'tag-repo': 'repo', 'tag-stop': 'adedonha stop-adedonha', 'tag-minecraft': 'mine'};
module.exports = { CONHECE, CONHECE_CATEGORIA, CONHECE_CARGO, CARGOS, TODOS_CARGOS, CARGOS_EQUIPE, cargosDe, ESTILOS, REGRAS, REGRAS_18, regrasDe, planta };
