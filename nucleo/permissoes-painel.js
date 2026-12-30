// Painel /permissoes: muda vários cargos em vários canais de uma vez, com prévia e desfazer.
const {
  PermissionFlagsBits: P, ChannelType, OverwriteType, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle,
  RoleSelectMenuBuilder, ChannelSelectMenuBuilder, StringSelectMenuBuilder,
} = require('discord.js');

const NOMES = {
  ViewChannel: 'Ver canal', ReadMessageHistory: 'Ver histórico', SendMessages: 'Enviar mensagens',
  AttachFiles: 'Anexar arquivos', EmbedLinks: 'Inserir links', AddReactions: 'Reagir',
  CreatePublicThreads: 'Criar threads públicas', CreatePrivateThreads: 'Criar threads privadas',
  SendMessagesInThreads: 'Falar em threads', Connect: 'Conectar na voz', Speak: 'Falar na voz', Stream: 'Vídeo e tela',
};
const ACOES = {
  excl_historico: { nome: 'Histórico só para estes cargos', dica: 'Bloqueia o histórico de @everyone e libera para eles', cargos: { ReadMessageHistory: true }, todos: { ReadMessageHistory: false } },
  excl_canal: { nome: 'Canal só para estes cargos', dica: 'Esconde de @everyone e mostra para eles', cargos: { ViewChannel: true }, todos: { ViewChannel: false } },
  leitura: { nome: 'Somente leitura', dica: 'Vê e lê o histórico, mas não escreve nem cria threads', cargos: { ViewChannel: true, ReadMessageHistory: true, SendMessages: false, CreatePublicThreads: false, CreatePrivateThreads: false, SendMessagesInThreads: false } },
  conversa: { nome: 'Conversa completa', dica: 'Vê, lê, escreve, anexa e reage', cargos: { ViewChannel: true, ReadMessageHistory: true, SendMessages: true, AttachFiles: true, EmbedLinks: true, AddReactions: true } },
  sem_historico: { nome: 'Ver sem histórico', dica: 'Vê o canal, mas não as mensagens antigas', cargos: { ViewChannel: true, ReadMessageHistory: false } },
  sem_threads: { nome: 'Bloquear criação de threads', dica: 'Públicas e privadas', cargos: { CreatePublicThreads: false, CreatePrivateThreads: false } },
  esconder: { nome: 'Esconder canal', dica: 'Nega "Ver canal"', cargos: { ViewChannel: false } },
  permitir: { nome: 'Personalizado: permitir', dica: 'Permite o que você marcar abaixo', valor: true },
  negar: { nome: 'Personalizado: negar', dica: 'Nega o que você marcar abaixo', valor: false },
  limpar: { nome: 'Personalizado: neutro', dica: 'Tira a regra do canal e volta ao padrão do cargo', valor: null },
};
const TIPOS = [ChannelType.GuildCategory, ChannelType.GuildText, ChannelType.GuildVoice, ChannelType.GuildForum, ChannelType.GuildAnnouncement, ChannelType.GuildStageVoice];
const LIMITE = 200;
const novaSessao = () => ({ cargos: [], todos: false, canais: [], acao: null, perms: [] });

// Categoria vale por ela e por todos os canais dentro dela.
function expandir(guild, ids) {
  const set = new Set();
  for (const id of ids) {
    const c = guild.channels.cache.get(id);
    if (!c) continue;
    set.add(id);
    if (c.type === ChannelType.GuildCategory) for (const f of guild.channels.cache.values()) if (f.parentId === id) set.add(f.id);
  }
  return [...set].map((id) => guild.channels.cache.get(id));
}

const estadoDe = (canal, alvo, perm) => {
  const o = canal.permissionOverwrites.cache.get(alvo);
  return o?.allow.has(P[perm]) ? true : o?.deny.has(P[perm]) ? false : null;
};

// Calcula as mudanças sem aplicar. Devolve { erro } ou { itens, avisos }.
function planejar(guild, s, verif) {
  const acao = ACOES[s.acao];
  const tudo = guild.id; // o @everyone tem o mesmo ID do servidor
  const alvos = [...(s.todos ? [tudo] : []), ...s.cargos.filter((id) => guild.roles.cache.has(id))];
  if (!acao) return { erro: 'Escolha o que fazer.' };
  if (!alvos.length) return { erro: 'Escolha pelo menos um cargo.' };
  if (acao.todos && s.todos) return { erro: 'Essa opção já cuida do @everyone. Desmarque-o e deixe só os cargos que terão acesso.' };
  if (!acao.cargos && !s.perms.length) return { erro: 'Marque as permissões no último menu.' };
  const meu = guild.members.me;
  if (alvos.some((id) => id !== tudo && meu.roles.cache.has(id))) return { erro: 'Tire o meu próprio cargo da seleção.' };
  const mudar = acao.cargos ?? Object.fromEntries(s.perms.map((p) => [p, acao.valor]));

  const usadas = new Set([...Object.keys(mudar), ...Object.keys(acao.todos ?? {})]);
  const faltam = [...usadas].filter((p) => !meu.permissions.has(P[p]));
  if (faltam.length) return { erro: `Só posso mexer no que também tenho. Falta no meu cargo: ${faltam.map((p) => NOMES[p]).join(', ')}.` };

  const avisos = [];
  let canais = expandir(guild, s.canais);
  if (verif) {
    const antes = canais.length;
    canais = canais.filter((c) => ![verif.vozId, verif.textoId].includes(c.id));
    if (canais.length < antes) avisos.push('Pulei os canais de verificação.');
    if (mudar.ViewChannel === true) {
      if (s.todos) return { erro: 'Isso abriria os canais para quem não se verificou. Use o cargo +18 verificado no lugar de @everyone.' };
      if (alvos.includes(verif.limitadoId) && canais.some((c) => c.nsfw)) return { erro: 'Há canal +18 na seleção. O cargo Acesso limitado não pode vê-lo.' };
      if (alvos.some((id) => id !== verif.verificadoId)) avisos.push('Quem tiver esses cargos verá os canais mesmo sem se verificar.');
    }
  }
  if (!canais.length) return { erro: 'Escolha pelo menos um canal ou categoria.' };

  const itens = [];
  const incluir = (canal, alvo, m) => {
    const dif = Object.fromEntries(Object.entries(m).filter(([p, v]) => estadoDe(canal, alvo, p) !== v));
    if (Object.keys(dif).length) itens.push({ canal: canal.id, alvo, mudar: dif });
  };
  for (const c of canais) {
    const doTodos = acao.todos ?? (s.todos ? mudar : {});
    // Libera o bot primeiro. Sem isso ele perderia o acesso ao canal e não conseguiria desfazer.
    const meuAcesso = Object.fromEntries(['ViewChannel', 'Connect'].filter((p) => doTodos[p] === false).map((p) => [p, true]));
    incluir(c, meu.id, meuAcesso);
    for (const id of alvos) incluir(c, id, mudar);
    if (acao.todos) incluir(c, tudo, acao.todos);
  }
  if (itens.length > LIMITE) return { erro: `São ${itens.length} mudanças, e o limite é ${LIMITE} por vez. Escolha menos canais ou cargos.` };

  const nega = Object.entries({ ...mudar, ...(acao.todos ?? {}) }).filter(([, v]) => v === false).map(([p]) => p);
  if (nega.length) {
    const furos = new Set();
    for (const c of canais) for (const o of c.permissionOverwrites.cache.values()) {
      if (o.id !== tudo && o.id !== meu.id && !alvos.includes(o.id) && nega.some((p) => o.allow.has(P[p]))) furos.add(o.type === OverwriteType.Member ? `<@${o.id}>` : `<@&${o.id}>`);
    }
    if (furos.size) avisos.push(`Já têm liberação própria e continuam com acesso: ${[...furos].slice(0, 10).join(', ')}`);
    if (nega.includes('ViewChannel') && (acao.todos || s.todos)) avisos.push('Outros bots podem perder acesso a esses canais.');
  }
  return { itens, avisos, canais: canais.length };
}

async function executar(guild, itens, motivo) {
  const erros = [];
  let feitos = 0;
  for (const { canal, alvo, mudar, apagar } of itens) {
    const c = guild.channels.cache.get(canal);
    const eu = guild.members.me;
    if (!c || (alvo !== eu.id && !guild.roles.cache.has(alvo))) continue;
    try {
      if (apagar) { if (c.permissionOverwrites.cache.has(alvo)) await c.permissionOverwrites.delete(alvo, motivo); } // já apagada: a tentativa anterior de desfazer parou no meio
      else await c.permissionOverwrites.edit(alvo, mudar, { type: alvo === eu.id ? OverwriteType.Member : OverwriteType.Role, reason: motivo });
      feitos++;
    } catch (e) { erros.push(`<#${canal}>: ${e.message}`); }
  }
  return { feitos, erros };
}

// Guarda só as permissões tocadas. A ordem inversa deixa o acesso do bot por último.
const fotografar = (guild, itens) => itens.map(({ canal, alvo, mudar }) => {
  const c = guild.channels.cache.get(canal);
  return c.permissionOverwrites.cache.has(alvo)
    ? { canal, alvo, feito: mudar, mudar: Object.fromEntries(Object.keys(mudar).map((p) => [p, estadoDe(c, alvo, p)])) }
    : { canal, alvo, feito: mudar, apagar: true };
}).reverse();
// Volta só o que ainda está como o painel deixou: a regra que alguém pôs depois não some. Sem "feito" (histórico antigo), volta tudo, como era.
function paraDesfazer(guild, itens, naoReabrir) {
  return itens.map((x) => {
    const c = guild.channels.cache.get(x.canal); if (!c) return null; const abre = (p, v) => v === true && p === 'ViewChannel' && x.alvo === guild.id && naoReabrir(c);
    if (!x.feito) return x.apagar ? x : { ...x, mudar: Object.fromEntries(Object.entries(x.mudar).map(([p, v]) => [p, abre(p, v) ? null : v])) };
    const mudar = Object.fromEntries(Object.entries(x.feito).filter(([p, v]) => estadoDe(c, x.alvo, p) === v).map(([p]) => { const v = x.apagar ? null : x.mudar[p]; return [p, abre(p, v) ? null : v]; })); if (!Object.keys(mudar).length) return null;
    const o = c.permissionOverwrites.cache.get(x.alvo); const nossos = Object.keys(mudar).reduce((n, p) => n | P[p], 0n); return x.apagar && o && !((o.allow.bitfield | o.deny.bitfield) & ~nossos) ? { canal: x.canal, alvo: x.alvo, apagar: true } : { canal: x.canal, alvo: x.alvo, mudar };
  }).filter(Boolean);
}

const simbolo = (v) => (v === true ? '✅' : v === false ? '❌' : '➖');
const mencao = (guild, id) => (id === guild.id ? '@everyone' : id === guild.members.me.id ? 'eu (bot)' : `<@&${id}>`);

function painel(s, aviso) {
  const personalizado = s.acao && !ACOES[s.acao].cargos;
  const cargos = new RoleSelectMenuBuilder().setCustomId('pp:cargos').setPlaceholder('1. Cargos').setMinValues(0).setMaxValues(10);
  if (s.cargos.length) cargos.setDefaultRoles(s.cargos);
  const canais = new ChannelSelectMenuBuilder().setCustomId('pp:canais').setPlaceholder('2. Canais ou categorias inteiras').setChannelTypes(TIPOS).setMinValues(0).setMaxValues(25);
  if (s.canais.length) canais.setDefaultChannels(s.canais);
  const linhas = [cargos, canais,
    new StringSelectMenuBuilder().setCustomId('pp:acao').setPlaceholder('3. O que fazer')
      .addOptions(Object.entries(ACOES).map(([value, a]) => ({ value, label: a.nome, description: a.dica, default: s.acao === value }))),
  ];
  if (personalizado) linhas.push(new StringSelectMenuBuilder().setCustomId('pp:perms').setPlaceholder('4. Quais permissões')
    .setMinValues(0).setMaxValues(Object.keys(NOMES).length)
    .addOptions(Object.entries(NOMES).map(([value, label]) => ({ value, label, default: s.perms.includes(value) }))));
  const b = (id, label, style) => new ButtonBuilder().setCustomId(`pp:${id}`).setLabel(label).setStyle(style);
  return {
    content: '',
    embeds: [new EmbedBuilder().setTitle('Painel de permissões').setColor(aviso ? 0xfee75c : 0x5865f2)
      .setDescription(`${aviso ? `${aviso}\n\n` : ''}Escolha cargos, canais e o que fazer. Nada muda antes da prévia.\nEscolher uma **categoria** inclui todos os canais dela.`.slice(0, 4000))],
    components: [...linhas.map((x) => new ActionRowBuilder().addComponents(x)), new ActionRowBuilder().addComponents(
      b('previa', 'Ver prévia', ButtonStyle.Success),
      b('atual', 'Como está hoje', ButtonStyle.Primary),
      b('todos', s.todos ? '@everyone: incluído' : 'Incluir @everyone', s.todos ? ButtonStyle.Primary : ButtonStyle.Secondary),
      b('desfazer', 'Desfazer última', ButtonStyle.Danger))],
  };
}

function telaPrevia(guild, plano) {
  const linhas = plano.itens.slice(0, 20).map((i) => `<#${i.canal}> · ${mencao(guild, i.alvo)}: ${Object.entries(i.mudar).map(([p, v]) => `${simbolo(v)} ${NOMES[p]}`).join(', ')}`);
  if (plano.itens.length > 20) linhas.push(`… e mais ${plano.itens.length - 20}`);
  for (const a of plano.avisos) linhas.push(`⚠️ ${a}`);
  return {
    embeds: [new EmbedBuilder().setTitle(`Prévia: ${plano.itens.length} mudanças em ${plano.canais} canais`).setColor(0xfee75c).setDescription(linhas.join('\n').slice(0, 4000))],
    components: [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('pp:aplicar').setLabel('Aplicar').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId('pp:voltar').setLabel('Voltar').setStyle(ButtonStyle.Secondary))],
  };
}

function comoEsta(guild, s) {
  const alvos = [...(s.todos ? [guild.id] : []), ...s.cargos].map((id) => guild.roles.cache.get(id)).filter(Boolean);
  const canais = expandir(guild, s.canais).filter((c) => c.type !== ChannelType.GuildCategory);
  if (!alvos.length || !canais.length) return 'Escolha cargos e canais para consultar.';
  const colunas = [['ViewChannel', 'ver'], ['ReadMessageHistory', 'histórico'], ['SendMessages', 'escrever'], ['CreatePublicThreads', 'threads']];
  const linhas = [];
  for (const c of canais) for (const r of alvos) {
    const p = r.permissionsIn(c);
    linhas.push(`<#${c.id}> · ${mencao(guild, r.id)}: ${colunas.map(([k, n]) => `${p.has(P[k]) ? '✅' : '❌'} ${n}`).join(' ')}`);
  }
  return `**Como está hoje** (cada cargo sozinho)\n${linhas.slice(0, 20).join('\n')}${linhas.length > 20 ? `\n… e mais ${linhas.length - 20}` : ''}`;
}

const sessoes = new Map();
const chave = (i) => `${i.guildId}:${i.user.id}`;
const abrir = (i) => { const s = novaSessao(); sessoes.set(chave(i), s); return painel(s); };

// historico: { ler(), salvar(lista) }; verif: estado da verificação; ocupados: trava por servidor.
async function interagir(i, { verif, historico, ocupados, fechado = false, naoReabrir = () => false }) {
  const acao = i.customId.split(':')[1];
  const { guild } = i;
  let s = sessoes.get(chave(i));
  if (!i.memberPermissions.has(P.Administrator)) return i.update({ content: 'Só administradores.', embeds: [], components: [] });
  if (!s) { s = novaSessao(); sessoes.set(chave(i), s); return i.update(painel(s, 'O painel expirou. Escolha de novo.')); }

  if (acao === 'cargos') { if (i.values.includes(guild.id)) s.todos = true; s.cargos = i.values.filter((v) => v !== guild.id); }
  else if (acao === 'canais') s.canais = i.values;
  else if (acao === 'acao') [s.acao] = i.values;
  else if (acao === 'perms') s.perms = i.values;
  else if (acao === 'todos') s.todos = !s.todos;
  else if (acao === 'atual') return i.update(painel(s, comoEsta(guild, s)));
  else if (acao === 'previa') {
    const plano = planejar(guild, s, verif);
    if (plano.erro) return i.update(painel(s, `⚠️ ${plano.erro}`));
    if (!plano.itens.length) return i.update(painel(s, 'Já está tudo assim. Nada a mudar.'));
    return i.update(telaPrevia(guild, plano));
  } else if (acao === 'aplicar' || acao === 'desfazer') {
    if (fechado) return i.update(painel(s, '⚠️ O servidor está fechado. Use `/servidor reabrir` antes.'));
    if (ocupados.has(guild.id)) return i.update(painel(s, 'Já há uma mudança em andamento.'));
    ocupados.add(guild.id);
    try {
      await i.update({ content: 'Trabalhando…', embeds: [], components: [] });
      const pilha = historico.ler();
      if (acao === 'desfazer') {
        const ultima = pilha.at(-1);
        if (!ultima) return i.editReply(painel(s, 'Não há nada para desfazer.'));
        const r = await executar(guild, paraDesfazer(guild, ultima.itens, naoReabrir), `Desfeito por ${i.user.tag}`);
        if (!r.erros.length) historico.salvar(pilha.slice(0, -1));
        return i.editReply(painel(s, r.erros.length ? `⚠️ Desfiz ${r.feitos}, mas falhou em:\n${r.erros.slice(0, 8).join('\n')}` : `Desfeito: **${ultima.nome}**.`));
      }
      const plano = planejar(guild, s, verif); // recalcula: algo pode ter mudado desde a prévia
      if (plano.erro) return i.editReply(painel(s, `⚠️ ${plano.erro}`));
      historico.salvar([...pilha, { nome: ACOES[s.acao].nome, itens: fotografar(guild, plano.itens) }].slice(-10));
      const r = await executar(guild, plano.itens, `Painel de permissões: ${i.user.tag}`);
      return i.editReply(painel(s, `✅ ${r.feitos} mudanças aplicadas.${r.erros.length ? `\n⚠️ Falhou em:\n${r.erros.slice(0, 8).join('\n')}` : ''}`));
    } finally { ocupados.delete(guild.id); }
  }
  return i.update(painel(s));
}

module.exports = { ACOES, NOMES, novaSessao, planejar, executar, fotografar, painel, telaPrevia, abrir, interagir };
