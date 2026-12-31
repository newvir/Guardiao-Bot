// Regras do bot. Não conecta em nada sozinho, por isso pode ser testado sem o Discord.
const {
  PermissionFlagsBits: P, PermissionsBitField, ChannelType, OverwriteType, GuildNSFWLevel,
  ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder,
} = require('discord.js');

const { NOME: NOME_BOTS } = require('./bots');
const HORA = 3600_000;
const NECESSARIAS = {
  ViewChannel: 'Ver canais', SendMessages: 'Enviar mensagens', EmbedLinks: 'Inserir links',
  Connect: 'Conectar', ManageRoles: 'Gerenciar cargos', ManageChannels: 'Gerenciar canais',
  MoveMembers: 'Mover membros', KickMembers: 'Expulsar membros',
};
const PERIGOSAS = [
  P.Administrator, P.ManageGuild, P.ManageRoles, P.ManageChannels, P.ManageMessages,
  P.ManageWebhooks, P.KickMembers, P.BanMembers, P.ModerateMembers, P.MoveMembers, P.MentionEveryone,
];
// Canais de verificação: sem mensagens, threads ou reações. O bot só pode negar o que ele mesmo tem.
const CALAR = ['SendMessages', 'CreatePublicThreads', 'CreatePrivateThreads', 'SendMessagesInThreads', 'AddReactions'];
const calaveis = (guild) => CALAR.filter((p) => guild.members.me.permissions.has(P[p]));
async function reforcar(guild, estado) {
  for (const id of [estado.textoId, estado.vozId]) {
    const c = guild.channels.cache.get(id);
    if (c) await c.permissionOverwrites.edit(guild.id, Object.fromEntries(calaveis(guild).map((p) => [p, false])), { reason: 'Verificação +18: bloquear threads' });
  }
}
const semView = (perms) => new PermissionsBitField(perms).remove(P.ViewChannel);
const comView = (perms) => new PermissionsBitField(perms).add(P.ViewChannel);
const ehCargoDeBot = (r) => Boolean(r.tags?.botId);

// Só lê o servidor e diz o que seria alterado.
function analisar(guild) {
  const everyone = guild.roles.everyone;
  const cargosDoBot = guild.members.me.roles.cache.filter((r) => r.id !== everyone.id);
  // Conta só os cargos próprios do bot: o que vem do @everyone some quando tudo é bloqueado.
  const minhas = new PermissionsBitField(cargosDoBot.map((r) => r.permissions.bitfield));
  const faltando = Object.keys(NECESSARIAS).filter((n) => !minhas.has(P[n])).map((n) => NECESSARIAS[n]);

  const outros = guild.roles.cache.filter((r) => r.id !== everyone.id && !ehCargoDeBot(r));
  const comVisao = outros.filter((r) => r.permissions.has(P.ViewChannel, false) && !r.permissions.has(P.Administrator));
  const cargos = comVisao.filter((r) => r.editable);
  const cargosForaDeAlcance = comVisao.filter((r) => !r.editable);
  const admins = outros.filter((r) => r.permissions.has(P.Administrator));

  const canais = guild.channels.cache.filter((c) =>
    c.permissionOverwrites?.cache.get(everyone.id)?.allow.has(P.ViewChannel));
  const canaisComExcecao = guild.channels.cache.filter((c) =>
    c.permissionOverwrites?.cache.some((o) => o.id !== everyone.id && o.allow.has(P.ViewChannel)
      && !(o.type === OverwriteType.Role && ehCargoDeBot(guild.roles.cache.get(o.id) ?? {}))));
  const botsCegos = guild.members.cache.filter((m) => m.user.bot && m.id !== guild.members.me.id
    && !m.roles.cache.some((r) => r.id !== everyone.id && r.permissions.has(P.ViewChannel) && !cargos.has(r.id)));

  return {
    faltando, cargos, cargosForaDeAlcance, admins, canais, canaisComExcecao, botsCegos,
    comunidade: guild.features.includes('COMMUNITY'),
    servidorJa18: guild.nsfwLevel === GuildNSFWLevel.AgeRestricted,
  };
}

const lista = (col, fn) => {
  const itens = [...col.values()].map(fn);
  return itens.slice(0, 10).join(', ') + (itens.length > 10 ? ` e mais ${itens.length - 10}` : '');
};

function textoAnalise(a, op) {
  const acoes = { expulsar: 'expulsar', lembrar: 'enviar um lembrete', nada: 'não fazer nada' };
  const l = [
    '**O que vai mudar**',
    '• @everyone deixa de ver os canais. **Os membros atuais também precisarão se verificar.**',
    '• Serão criados o cargo **+18 verificado**, um canal de boas-vindas e um canal de voz +18.',
  ];
  if (a.cargos.size) l.push(`• Perdem "Ver canais" (com backup): ${lista(a.cargos, (r) => `<@&${r.id}>`)}`);
  if (a.canais.size) l.push(`• Deixam de ser abertos a todos (com backup): ${lista(a.canais, (c) => `<#${c.id}>`)}`);
  if (op.limitado) l.push('• Quem não quiser se verificar poderá pegar o cargo **Acesso limitado**.');
  if (a.botsCegos.size) l.push(`• Estes bots recebem o cargo **${NOME_BOTS}**, para continuarem vendo os canais: ${lista(a.botsCegos, (m) => `<@${m.id}>`)}`);
  l.push(`• Após ${op.prazo}h sem verificar: **${acoes[op.acao]}**${op.acao === 'nada' ? '' : ' (só para quem entrar a partir de agora)'}.`);

  const avisos = [];
  if (a.servidorJa18) avisos.push('O servidor inteiro já é +18 no Discord. Este bot pode ser desnecessário.');
  if (a.cargosForaDeAlcance.size) avisos.push(`Estes cargos furam o bloqueio e estão acima do meu: ${lista(a.cargosForaDeAlcance, (r) => `<@&${r.id}>`)}. Suba meu cargo.`);
  if (a.admins.size) avisos.push(`Administradores sempre veem tudo: ${lista(a.admins, (r) => `<@&${r.id}>`)}`);
  if (a.canaisComExcecao.size) avisos.push(`Estes canais liberam cargos ou pessoas específicas, mesmo sem verificação: ${lista(a.canaisComExcecao, (c) => `<#${c.id}>`)}`);
  if (a.comunidade) avisos.push('Servidor de Comunidade: se a Integração exigir canais abertos, o Discord pode recusar. Nesse caso eu desfaço tudo.');
  if (avisos.length) l.push('', '**Atenção**', ...avisos.map((x) => `⚠️ ${x}`));
  return l.join('\n').slice(0, 4000);
}

function mensagemBoasVindas(estado, comAudio = false) {
  const embed = new EmbedBuilder().setColor(0x5865f2).setTitle('Bem-vindo! Confirme sua idade').setDescription([
    `1. Entre no canal de voz <#${estado.vozId}>.`,
    '2. Se o Discord pedir, confirme sua idade por lá. **Nunca envie documento a este servidor.**',
    comAudio ? '3. Ao entrar, você recebe o cargo na hora. Pode sair, ou ficar e ouvir como o servidor funciona. No fim do áudio, a chamada encerra sozinha.' : '3. Ao entrar, você recebe o cargo e é desconectado da chamada automaticamente.',
    '', 'Se já estiver em outra chamada, saia dela antes.',
    'No iPhone, talvez seja preciso liberar conteúdo +18 pelo computador primeiro.',
    ...(estado.acao === 'expulsar' ? ['', `Prazo: **${estado.prazo}h**. Depois disso você será removido, mas pode entrar de novo.`] : []),
  ].join('\n'));
  const components = estado.limitadoId ? [new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('limitado').setLabel('Continuar com acesso limitado').setStyle(ButtonStyle.Secondary))] : [];
  return { embeds: [embed], components };
}

// Cria tudo e só depois bloqueia. O estado é salvo antes de cada mudança, para sempre dar para desfazer.
async function configurar(guild, op, salvar) {
  const a = analisar(guild);
  if (a.faltando.length) throw new Error(`Faltam permissões no meu cargo: ${a.faltando.join(', ')}`);
  const everyone = guild.roles.everyone;
  const estado = {
    criadoEm: Date.now(), prazo: op.prazo, acao: op.acao, lembrados: [],
    backup: { everyone: everyone.permissions.has(P.ViewChannel), cargos: [...a.cargos.keys()], canais: [...a.canais.keys()] },
  };
  const motivo = 'Verificação +18: configuração';
  try {
    estado.verificadoId = (await guild.roles.create({ name: '+18 verificado', permissions: [P.ViewChannel], colors: { primaryColor: 0x57f287 }, reason: motivo })).id;
    salvar(estado);
    if (op.limitado) {
      estado.limitadoId = (await guild.roles.create({ name: 'Acesso limitado', permissions: [], reason: motivo })).id;
      salvar(estado);
    }
    if (a.botsCegos.size) {
      const r = await guild.roles.create({ name: NOME_BOTS, permissions: [P.ViewChannel], reason: motivo }); estado.botsId = r.id; salvar(estado);
      for (const m of a.botsCegos.values()) await m.roles.add(r, motivo).catch((e) => console.error(`[${guild.name}] cargo do bot ${m.id}: ${e.message}`)); // um bot não pode impedir a verificação
    }
    const calar = calaveis(guild).map((p) => P[p]);
    const eu = { id: guild.members.me.id, allow: [P.ViewChannel, P.SendMessages, P.EmbedLinks, P.Connect] };
    const esconder = { id: estado.verificadoId, deny: [P.ViewChannel] };
    const voz = await guild.channels.create({
      name: '🔞 Entrar para verificar', type: ChannelType.GuildVoice, nsfw: true, reason: motivo,
      permissionOverwrites: [{ id: everyone.id, allow: [P.ViewChannel, P.Connect], deny: calar }, esconder, eu],
    });
    estado.vozId = voz.id; salvar(estado);
    if (!voz.nsfw) throw new Error('O Discord não marcou o canal de voz como +18.');
    const texto = await guild.channels.create({
      name: 'boas-vindas-verificacao', type: ChannelType.GuildText, reason: motivo,
      permissionOverwrites: [{ id: everyone.id, allow: [P.ViewChannel], deny: calar }, esconder, eu],
    });
    estado.textoId = texto.id; salvar(estado);
    await texto.send(mensagemBoasVindas(estado));

    for (const c of a.canais.values()) await c.permissionOverwrites.edit(everyone.id, { ViewChannel: null }, { reason: motivo });
    for (const r of a.cargos.values()) await r.setPermissions(semView(r.permissions), motivo);
    await everyone.setPermissions(semView(everyone.permissions), motivo);
    estado.ativo = true; salvar(estado);
    return estado;
  } catch (e) {
    const erros = await remover(guild, estado, false, salvar);
    throw new Error(`${e.message} ${erros.length ? `Não consegui desfazer: ${erros.join('; ')}. Use /verificacao remover.` : 'Desfiz tudo o que tinha mudado.'}`);
  }
}

// Restaura primeiro e apaga depois. Se algo falhar, mantém o backup para tentar de novo.
async function remover(guild, estado, manterCargos, salvar) {
  const erros = [];
  const tentar = async (nome, fn) => { try { await fn(); } catch (e) { erros.push(`${nome} (${e.message})`); } };
  const motivo = 'Verificação +18: remoção';
  const everyone = guild.roles.everyone;
  // Devolve só "Ver canais", preservando outras mudanças feitas depois.
  if (estado.backup.everyone && !everyone.permissions.has(P.ViewChannel)) {
    await tentar('@everyone', () => everyone.setPermissions(comView(everyone.permissions), motivo));
  }
  for (const id of estado.backup.cargos) {
    const r = guild.roles.cache.get(id);
    if (r && !r.permissions.has(P.ViewChannel)) await tentar(r.name, () => r.setPermissions(comView(r.permissions), motivo));
  }
  for (const id of estado.backup.canais) {
    const c = guild.channels.cache.get(id);
    if (c && !c.permissionOverwrites.cache.get(everyone.id)?.allow.has(P.ViewChannel)) {
      await tentar(c.name, () => c.permissionOverwrites.edit(everyone.id, { ViewChannel: true }, { reason: motivo }));
    }
  }
  if (erros.length) return erros;
  for (const id of [estado.textoId, estado.vozId]) {
    const c = guild.channels.cache.get(id);
    if (c) await tentar(c.name, () => c.delete(motivo));
  }
  for (const id of [estado.botsId, ...(manterCargos ? [] : [estado.verificadoId, estado.limitadoId])]) {
    const r = guild.roles.cache.get(id);
    if (r) await tentar(r.name, () => r.delete(motivo));
  }
  if (!erros.length) salvar(null);
  return erros;
}

// Só vale quem entrou direto, sem vir de outra chamada: assim, ser arrastado por moderador não verifica.
// receber(membro): true quando a recepção vai cuidar da pessoa e tirá-la da call no fim do áudio.
async function aoMudarVoz(antes, depois, estado, receber = async () => false) {
  if (!estado?.ativo || depois.channelId !== estado.vozId || antes.channelId === depois.channelId) return 'ignorado';
  const membro = depois.member;
  if (!membro || membro.user.bot) return 'ignorado';
  let resultado; let fica = false;
  try {
    if (antes.channelId) resultado = 'veio-de-outro-canal';
    else if (!depois.channel?.nsfw) resultado = 'canal-sem-marca-18';
    else {
      fica = await receber(membro); // antes do cargo: ele esconde este canal
      await membro.roles.add(estado.verificadoId, 'Entrou no canal de voz +18');
      if (estado.limitadoId && membro.roles.cache.has(estado.limitadoId)) await membro.roles.remove(estado.limitadoId);
      resultado = 'verificado';
    }
  } finally {
    if (!fica) await depois.disconnect('Verificação encerrada').catch(() => {});
  }
  return resultado;
}

// desde: de quando conta o prazo de quem teve de recomeçar (reverificação, saída da quarentena).
function vencidos(guild, estado, agora = Date.now(), desde = new Map()) {
  if (!estado?.ativo || estado.acao === 'nada') return [];
  return [...guild.members.cache.values()].filter((m) => !m.user.bot
    && m.id !== guild.ownerId
    && m.joinedTimestamp > estado.criadoEm
    && agora - Math.max(m.joinedTimestamp, desde.get(m.id) ?? 0) >= estado.prazo * HORA
    && !m.roles.cache.has(estado.verificadoId)
    && !(estado.limitadoId && m.roles.cache.has(estado.limitadoId))
    && !m.permissions.any([P.ManageGuild, P.KickMembers, P.ManageMessages]));
}

function problemaCargoSimples(role, guild, estado, autor) {
  if (role.id === guild.id || role.managed) return 'esse cargo não pode ser entregue';
  if (!role.editable) return 'esse cargo está acima do meu';
  if (autor.id !== guild.ownerId && role.comparePositionTo(autor.roles.highest) >= 0) return 'esse cargo está acima do seu';
  if (role.permissions.any(PERIGOSAS)) return 'esse cargo tem permissões de moderação';
  const daEquipe = guild.client?.cargoDaEquipe?.(role); if (daEquipe) return daEquipe;
  if (estado && [estado.verificadoId, estado.limitadoId, estado.botsId].includes(role.id)) return 'esse cargo pertence à verificação';
  if (estado && role.permissions.has(P.ViewChannel)) return 'esse cargo tem "Ver canais" e furaria a verificação';
  return null;
}

module.exports = { mensagemBoasVindas, HORA, reforcar, analisar, textoAnalise, configurar, remover, aoMudarVoz, vencidos, problemaCargoSimples };
