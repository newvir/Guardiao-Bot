// Verificação +18 pelo canal de voz (v1) e painel simples de cargos.
const { SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, PermissionFlagsBits: P } = require('discord.js');
const L = require('../nucleo/verificacao-regras'); const O = require('../nucleo/bots');
const { MIN } = require('../nucleo/util');

const pendentes = new Map();
const carregados = new Set();
let inicio = Date.now();
const cmd = (nome, desc) => new SlashCommandBuilder().setName(nome).setDescription(desc);
const carregar = async (guild) => { await guild.members.fetch(); carregados.add(guild.id); };
const confirmar = (dados, rotulo) => {
  const id = Math.random().toString(36).slice(2);
  pendentes.set(id, dados);
  setTimeout(() => pendentes.delete(id), 10 * MIN).unref();
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`vf:ok:${id}`).setLabel(rotulo).setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId(`vf:nao:${id}`).setLabel('Cancelar').setStyle(ButtonStyle.Secondary));
};
const aberto = (i, ctx) => { if (ctx.fechado?.(i.guildId)) throw new Error('O servidor está fechado. Use `/servidor reabrir` antes.'); }; // senão reabriria canais no meio da manutenção
const exigir = (i, ctx) => { const e = ctx.verif(i.guildId); if (!e) throw new Error('A verificação não está configurada. Use /verificacao configurar.'); return e; };

// Cada subcomando do /verificacao: [descrição, opções, o que faz]. "Administradores:" no começo é conferido em executar e na /ajuda.
const PARTES = {
  configurar: ['Administradores: prepara a verificação +18', (s) => s.addIntegerOption((o) => o.setName('prazo').setDescription('Horas para se verificar (padrão: 48)').setMinValue(1).setMaxValue(720))
    .addStringOption((o) => o.setName('acao').setDescription('O que fazer no fim do prazo (padrão: lembrar)').addChoices({ name: 'Lembrar', value: 'lembrar' }, { name: 'Expulsar', value: 'expulsar' }, { name: 'Nada', value: 'nada' }))
    .addBooleanOption((o) => o.setName('acesso_limitado').setDescription('Oferecer entrada sem verificação, só em canais livres')), async (i, ctx) => {
    aberto(i, ctx); if (ctx.verif(i.guildId)) return i.editReply('Já existe uma verificação aqui. Use /verificacao remover antes.');
    if (!carregados.has(i.guildId)) await carregar(i.guild);
    const op = { prazo: i.options.getInteger('prazo') ?? 48, acao: i.options.getString('acao') ?? 'lembrar', limitado: i.options.getBoolean('acesso_limitado') ?? false };
    const a = L.analisar(i.guild);
    if (a.faltando.length) return i.editReply(`Dê estas permissões ao meu cargo: **${a.faltando.join(', ')}**.`);
    return i.editReply({ embeds: [ctx.embed('Análise do servidor (nada foi alterado)', L.textoAnalise(a, op), 'aviso')], components: [confirmar({ tipo: 'configurar', op, autor: i.user.id, guild: i.guildId }, 'Aplicar')] });
  }],
  status: ['Mostra a situação e quem foi aprovado à mão', (s) => s, async (i, ctx) => {
    const e = exigir(i, ctx); const voz = i.guild.channels.cache.get(e.vozId);
    return i.editReply([`Situação: **${e.ativo ? 'ativa' : 'incompleta, use /verificacao remover'}**`, `Verificados: **${i.guild.roles.cache.get(e.verificadoId)?.members.size ?? 0}**`,
      `Prazo: **${e.prazo}h**, depois: **${e.acao}**`, `Canal de voz: ${voz ? (voz.nsfw ? 'ok' : '⚠️ perdeu a marca +18, ninguém será verificado') : '⚠️ foi apagado'}`, ...((l) => (l.length ? ['', '**Aprovados à mão (últimos):**', ...l.map((x) => `<@${x.usuario}> por <@${x.autor}>, <t:${Math.floor(x.em / 1000)}:d>: ${x.motivo}`)] : []))(ctx.db.all('SELECT * FROM verificacao_manuais WHERE guild = ? ORDER BY em DESC LIMIT 8', i.guildId))].join('\n').slice(0, 1990));
  }],
  aprovar: ['Administradores: aprova alguém que não consegue entrar na call', (s) => s.addUserOption((o) => o.setName('pessoa').setDescription('Quem').setRequired(true)).addStringOption((o) => o.setName('motivo').setDescription('Como você confirmou. Não escreva dados de documento').setRequired(true).setMaxLength(300)), async (i, ctx) => {
    const e = exigir(i, ctx); if (!e.ativo) throw new Error('A verificação está incompleta.'); const m = i.options.getMember('pessoa'); if (!m || m.user.bot) return i.editReply('Essa pessoa não está no servidor.'); if (m.id === i.user.id && i.user.id !== i.guild.ownerId) throw new Error('Outra pessoa precisa aprovar você.');
    if (ctx.emQuarentena(i.guildId, m.id)) throw new Error('Essa pessoa está em quarentena.'); if (ctx.triagemEmRevisao?.(i.guildId, m.id)) throw new Error('Essa pessoa respondeu ter menos de 18 anos na triagem. Resolva antes no alerta da equipe, ou com `/recepcao liberar`.'); if (m.roles.cache.has(e.verificadoId)) return i.editReply({ content: `${m} já está verificado.`, allowedMentions: { parse: [] } });
    const motivo = i.options.getString('motivo').trim(); await m.roles.add(e.verificadoId, `Aprovado à mão por ${i.user.tag}`); if (e.limitadoId && m.roles.cache.has(e.limitadoId)) await m.roles.remove(e.limitadoId); ctx.db.run('INSERT INTO verificacao_manuais VALUES (?, ?, ?, ?, ?)', i.guildId, m.id, i.user.id, motivo, ctx.agora());
    await ctx.log(i.guild, 'Verificação aprovada à mão', `**Pessoa:** <@${m.id}> (\`${m.id}\`)\n**Por:** <@${i.user.id}>\n**Motivo:** ${motivo}`, 'aviso'); return i.editReply({ content: `✅ ${m} foi aprovado. Ficou registrado que foi você.`, allowedMentions: { parse: [] } });
  }],
  bots: ['Administradores: confere e libera os outros bots, como os de música', (s) => s, async (i, ctx) => i.editReply(await telaBots(ctx, i.guild))],
  reverificar: ['Tira a verificação de alguém, que terá de refazê-la', (s) => s.addUserOption((o) => o.setName('membro').setDescription('Membro').setRequired(true)), async (i, ctx) => {
    const e = exigir(i, ctx); const m = i.options.getMember('membro');
    if (!m) return i.editReply('Essa pessoa não está no servidor.'); if (i.user.id !== i.guild.ownerId && m.id !== i.user.id && (m.id === i.guild.ownerId || m.roles.highest.comparePositionTo(i.member.roles.highest) >= 0)) throw new Error('O cargo dessa pessoa é igual ou maior que o seu.'); if (!m.roles.cache.has(e.verificadoId)) return i.editReply({ content: `${m} ainda não está verificado.`, allowedMentions: { parse: [] } });
    await m.roles.remove(e.verificadoId, `Reverificação pedida por ${i.user.tag}`);
    ctx.reiniciarPrazo(i.guild, m.id); const dm = await ctx.dm(m.user, i.guild, `A equipe de **${i.guild.name}** pediu que você confirme sua idade de novo: <#${e.textoId}>${e.acao === 'nada' ? '' : `. Você tem ${e.prazo}h.`}`);
    return i.editReply({ content: `${m} precisa se verificar de novo${e.acao === 'nada' ? '' : `, e o prazo de ${e.prazo}h começa agora`}. ${dm ? 'Avisei por mensagem privada.' : '⚠️ Não consegui avisar por mensagem privada.'}`, allowedMentions: { parse: [] } });
  }],
  'canal-livre': ['Administradores: libera ou fecha um canal para quem tem Acesso limitado', (s) => s.addChannelOption((o) => o.setName('canal').setDescription('Canal').setRequired(true).addChannelTypes(ChannelType.GuildText, ChannelType.GuildVoice, ChannelType.GuildForum, ChannelType.GuildAnnouncement))
    .addBooleanOption((o) => o.setName('liberar').setDescription('Sim libera, Não fecha').setRequired(true)), async (i, ctx) => {
    const e = exigir(i, ctx);
    if (!e.limitadoId) return i.editReply('O acesso limitado não foi ativado no /verificacao configurar.');
    const c = i.options.getChannel('canal'); const liberar = i.options.getBoolean('liberar');
    aberto(i, ctx); if (liberar && c.nsfw) return i.editReply('Esse canal é +18 e não pode ser liberado.');
    await c.permissionOverwrites.edit(e.limitadoId, { ViewChannel: liberar ? true : null });
    return i.editReply(`${c} ${liberar ? 'liberado' : 'fechado'} para Acesso limitado.`);
  }],
  'remover': ['Administradores: apaga a verificação e restaura as permissões', (s) => s.addBooleanOption((o) => o.setName('manter_cargos').setDescription('Manter os cargos entregues (padrão: não)')), async (i, ctx) => {
    exigir(i, ctx); aberto(i, ctx); const manter = i.options.getBoolean('manter_cargos') ?? false;
    return i.editReply({ content: `Vou apagar os dois canais de verificação e restaurar as permissões. **Os canais voltam a abrir para quem não se verificou.** Cargos: ${manter ? 'mantidos' : 'apagados'}.`, components: [confirmar({ tipo: 'remover', manter, autor: i.user.id, guild: i.guildId }, 'Remover')] });
  }],
};
const telaBots = async (ctx, guild, aviso) => { if (!carregados.has(guild.id)) await carregar(guild); const d = O.diagnostico(ctx, guild); const n = ctx.verif(guild.id)?.ativo ? O.consertaveis(d).length : 0; return { content: '', embeds: [ctx.embed('Os outros bots', [aviso, O.texto(d)].filter(Boolean).join('\n\n'), n ? 'aviso' : 'ok')], components: n ? [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('vf:bots').setLabel(`Liberar ${n} ${n === 1 ? 'bot' : 'bots'}`).setStyle(ButtonStyle.Success))] : [], allowedMentions: { parse: [] } }; };
const SO_ADM = new Set(['bots', 'configurar', 'aprovar', 'canal-livre', 'remover']);
const raiz = cmd('verificacao', 'Verificação +18: prepara, mostra a situação e cuida de quem entra'); for (const [nome, [desc, opcoes]] of Object.entries(PARTES)) raiz.addSubcommand((s) => { opcoes(s.setName(nome).setDescription(desc)); return s; });
const comandos = [
  { dados: raiz, permissao: 'staff', executar(i, ctx) { const sub = i.options.getSubcommand(); if (SO_ADM.has(sub) && !i.memberPermissions.has(P.Administrator)) throw new Error('Só administradores podem usar isso.'); return PARTES[sub][2](i, ctx); } },
  { dados: cmd('painel-simples', 'Mensagem com dois botões de cargo (autodeclaração)')
    .addRoleOption((o) => o.setName('cargo_x').setDescription('Cargo do primeiro botão').setRequired(true))
    .addRoleOption((o) => o.setName('cargo_y').setDescription('Cargo do segundo botão').setRequired(true))
    .addStringOption((o) => o.setName('texto').setDescription('Texto da mensagem').setMaxLength(1000)), permissao: 'admin',
  async executar(i, ctx) {
    const cargos = [i.options.getRole('cargo_x'), i.options.getRole('cargo_y')];
    if (cargos[0].id === cargos[1].id) return i.editReply('Escolha dois cargos diferentes.');
    for (const r of cargos) { const p = problemaCargo(r, i.guild, ctx, i.member); if (p) return i.editReply({ content: `${r}: ${p}.`, allowedMentions: { parse: [] } }); }
    await i.channel.send({ content: i.options.getString('texto') ?? 'Escolha seu cargo:', allowedMentions: { parse: [] },
      components: [new ActionRowBuilder().addComponents(cargos.map((r, n) => new ButtonBuilder().setCustomId(`vf:cargo:${r.id}:${cargos[1 - n].id}`).setLabel(r.name.slice(0, 80)).setStyle(n ? ButtonStyle.Secondary : ButtonStyle.Primary)))] });
    return i.editReply('Painel publicado. Lembre: é autodeclaração, não prova a idade.');
  } },
];

const problemaCargo = (r, guild, ctx, autor) => (r.id === ctx.cfg(guild.id, 'geral').cargoQuarentena ? 'esse cargo é da quarentena' : L.problemaCargoSimples(r, guild, ctx.verif(guild.id), autor));

module.exports = {
  nome: 'verificacao', titulo: 'Verificação +18', descricao: 'Libera o servidor para quem consegue entrar no canal de voz +18.', prefixo: 'vf', comandos,
  esquema: 'CREATE TABLE IF NOT EXISTS verificacao_prazos (guild TEXT, usuario TEXT, desde INTEGER, PRIMARY KEY (guild, usuario)) WITHOUT ROWID; CREATE TABLE IF NOT EXISTS verificacao_manuais (guild TEXT, usuario TEXT, autor TEXT, motivo TEXT, em INTEGER);',
  preparar(ctx) {
    ctx.reiniciarPrazo = (guild, uid) => { const e = ctx.verif(guild.id); if (!e) return; ctx.db.run('INSERT OR REPLACE INTO verificacao_prazos VALUES (?, ?, ?)', guild.id, uid, ctx.agora()); if (e.lembrados?.includes(uid)) { e.lembrados = e.lembrados.filter((x) => x !== uid); ctx.salvarVerif(guild.id, e); } };
  },
  // Botões publicados pelas versões 1 e 2 não tinham prefixo.
  aliases: { limitado: 'vf:limitado', cargo: 'vf:cargo' },
  async componente(i, ctx) {
    const [, tipo, a, b] = i.customId.split(':');
    const estado = ctx.verif(i.guildId);
    if (tipo === 'nao') { pendentes.delete(a); return i.update({ content: 'Cancelado.', embeds: [], components: [] }); }
    if (tipo === 'ok') {
      const p = pendentes.get(a); pendentes.delete(a);
      if (!p || p.autor !== i.user.id || p.guild !== i.guildId || !i.memberPermissions.has(P.Administrator)) return i.update({ content: 'Confirmação expirada. Use o comando de novo.', embeds: [], components: [] });
      aberto(i, ctx); await i.update({ content: 'Trabalhando…', embeds: [], components: [] });
      return ctx.comTrava(i.guildId, 'verificação', async () => {
        const salvar = (e) => ctx.salvarVerif(i.guildId, e);
        if (p.tipo === 'configurar') {
          if (estado) return i.editReply('Já existe uma verificação aqui.');
          const novo = await L.configurar(i.guild, p.op, salvar);
          return i.editReply(`Pronto! Veja <#${novo.textoId}>.${novo.limitadoId ? ' Agora escolha os canais livres com /verificacao canal-livre.' : ''} Quem chegar será marcado lá, com o botão para entrar na call.\n-# O áudio de apresentação está desligado. Para ligar: \`/recepcao ligar\`.`);
        }
        if (!estado) return i.editReply('Não há verificação para remover.');
        const erros = await L.remover(i.guild, estado, p.manter, salvar);
        return i.editReply(erros.length ? `Não terminei: ${erros.join('; ')}. O backup foi mantido, tente de novo.`.slice(0, 1900) : 'Verificação removida e permissões restauradas.');
      });
    }
    if (tipo === 'bots') {
      if (!i.memberPermissions.has(P.Administrator)) return i.reply({ content: 'Só administradores podem usar isso.', flags: 64 }); aberto(i, ctx); await i.update({ content: 'Liberando…', embeds: [], components: [] });
      return ctx.comTrava(i.guildId, 'liberar bots', async () => { const r = await O.liberar(ctx, i.guild, `Bots liberados por ${i.user.tag}`); const t = [`✅ Dei o cargo **${O.NOME}** a ${r.bots} ${r.bots === 1 ? 'bot' : 'bots'}${r.canais ? ` e abri ${r.canais} ${r.canais === 1 ? 'canal' : 'canais'} para ele` : ''}.`, ...r.erros.slice(0, 5).map((x) => `⚠️ ${x}`)].join('\n'); await ctx.log(i.guild, 'Bots liberados', `${t}\n**Por:** <@${i.user.id}>`); await new Promise((ok) => { setTimeout(ok, 800); }); return i.editReply(await telaBots(ctx, i.guild, t)); });
    }
    await i.deferReply({ flags: 64 });
    if (ctx.emQuarentena(i.guildId, i.user.id)) return i.editReply('Você está em quarentena. Aguarde a equipe.');
    if (tipo === 'limitado') {
      if (!estado?.ativo || !estado.limitadoId) return i.editReply('Opção indisponível.');
      if (i.member.roles.cache.has(estado.verificadoId)) return i.editReply('Você já está verificado.');
      await i.member.roles.add(estado.limitadoId);
      return i.editReply('Acesso limitado liberado. Você pode se verificar quando quiser.');
    }
    if (tipo === 'cargo') {
      const r = i.guild.roles.cache.get(a);
      const dono = await i.guild.fetchOwner();
      const problema = r ? problemaCargo(r, i.guild, ctx, dono) : 'esse cargo não existe mais';
      if (problema) return i.editReply(`Não foi possível: ${problema}.`);
      if (i.member.roles.cache.has(b)) await i.member.roles.remove(b);
      await i.member.roles.add(r);
      return i.editReply(`Cargo **${r.name}** adicionado.`);
    }
  },
  async aoLigar(ctx) {
    inicio = ctx.agora();
    for (const guild of ctx.client.guilds.cache.values()) {
      const e = ctx.verif(guild.id);
      if (!e) continue;
      await carregar(guild).catch(console.error);
      if (e.ativo) await L.reforcar(guild, e).catch((x) => console.error('Não consegui bloquear threads:', x.message));
      if (e.ativo && !e.avisouBots) { const l = O.consertaveis(O.diagnostico(ctx, guild)); if (l.length) { e.avisouBots = true; ctx.salvarVerif(guild.id, e); await ctx.alertar(guild, 'Há bots sem acesso aos canais', `${l.slice(0, 10).map((x) => `<@${x.m.id}>`).join(' ')}\n\nA verificação +18 esconde os canais também dos bots. Use \`/verificacao bots\` para ver e liberar.`); } }
      for (const m of guild.channels.cache.get(e.vozId)?.members.values() ?? []) await m.voice.disconnect().catch(() => {});
    }
  },
  eventos: {
    async guildMemberAdd(ctx, m) { const e = m.user.bot && ctx.verif(m.guild.id); if (!e?.ativo || ctx.fechado?.(m.guild.id) || ctx.emQuarentena(m.guild.id, m.id) || m.permissions.has(P.ViewChannel)) return; await m.roles.add(await O.garantirCargo(ctx, m.guild, e), 'Verificação +18: acesso dos outros bots'); },
    async voiceStateUpdate(ctx, antes, depois) {
      if (depois.channelId && ctx.emQuarentena(depois.guild.id, depois.id)) return depois.channelId !== antes.channelId ? depois.disconnect('Em quarentena') : null;
      let r; const e0 = ctx.verif(depois.guild.id);
      if (e0?.ativo && depois.channelId === e0.vozId && antes.channelId !== depois.channelId && ctx.triagemEmRevisao?.(depois.guild.id, depois.id)) { await depois.disconnect('Aguardando a equipe'); await ctx.dm(depois.member.user, depois.guild, `A equipe de **${depois.guild.name}** precisa conversar com você antes de liberar o acesso.`); return; }
      try { r = await L.aoMudarVoz(antes, depois, e0, ctx.receber); } catch (e) {
        await ctx.alertar(depois.guild, 'Verificação falhou', `Não consegui entregar o cargo a <@${depois.id}>: ${e.message}. Meu cargo precisa estar acima do cargo +18 verificado.`, 'grave');
        return;
      }
      if (r === 'verificado') await ctx.log(depois.guild, 'Verificação concluída', `<@${depois.id}>`, 'ok');
      if (r === 'veio-de-outro-canal') await ctx.dm(depois.member.user, depois.guild, 'Para se verificar, saia da chamada atual e entre no canal de verificação por conta própria.');
      if (r === 'canal-sem-marca-18') await ctx.alertar(depois.guild, 'Verificação parada', 'O canal de voz perdeu a marca +18. Ninguém será verificado até você marcar de novo.', 'grave');
    },
  },
  tarefas: [{ cada: 10 * MIN, async fn(ctx) {
    for (const guild of ctx.client.guilds.cache.values()) {
      const e = ctx.verif(guild.id);
      if (!e?.ativo || ctx.ocupado(guild.id) || ctx.fechado?.(guild.id) || e.pausaAte > ctx.agora()) continue;
      if (e.acao === 'expulsar' && ctx.agora() - inicio < L.HORA) continue; // quem entrou com o bot desligado não pôde se verificar
      if (!carregados.has(guild.id)) await carregar(guild);
      const desde = new Map(ctx.db.all('SELECT usuario, desde FROM verificacao_prazos WHERE guild = ?', guild.id).map((x) => [x.usuario, x.desde]));
      for (const m of L.vencidos(guild, e, ctx.agora(), desde)) {
        if (ctx.emQuarentena(guild.id, m.id) || ctx.triagemEmRevisao?.(guild.id, m.id)) continue; // a equipe ainda vai decidir
        if (e.acao === 'expulsar') await ctx.punir(guild, m.id, 'kick', null, { motivo: 'O prazo para se verificar acabou.', origem: 'verificação', convite: true });
        else if (!e.lembrados.includes(m.id)) { await ctx.dm(m.user, guild, `Falta confirmar sua idade em **${guild.name}**: <#${e.textoId}>`); e.lembrados.push(m.id); ctx.salvarVerif(guild.id, e); }
      }
    }
  } }],
};
