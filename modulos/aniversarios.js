// Cada pessoa cadastra dia e mês. No dia, o bot dá os parabéns no canal e, se quiser, um cargo por 24 horas.
const { SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle, AttachmentBuilder, PermissionFlagsBits: P, ChannelType, escapeMarkdown } = require('discord.js');
const { MIN, DIA, cortar } = require('../nucleo/util');
const { problemaCargoSimples } = require('../nucleo/verificacao-regras');
const { local, data, diaDe } = require('../nucleo/contagem');
const K = require('../nucleo/cartao'); const oficina = require('../nucleo/oficina');
const { lerFundo } = require('./boasvindas');

const linha = (...c) => new ActionRowBuilder().addComponents(...c);
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const texto = (dia, mes) => `${dia === 1 ? '1º' : dia} de ${MESES[mes - 1]}`;
const agoraEm = (ctx, gid) => local(ctx.cfg(gid, 'estatisticas').fuso, ctx.agora()); // o fuso é o das Estatísticas, para o bot todo virar o dia junto
const bissexto = (a) => new Date(Date.UTC(a, 1, 29)).getUTCMonth() === 1;
// Dia (número) em que a data cai naquele ano. 29 de fevereiro vira 28 nos anos comuns.
const noAno = (a, dia, mes) => diaDe(a, mes - 1, dia === 29 && mes === 2 && !bissexto(a) ? 28 : dia);
const proximo = (hoje, l) => { const { a } = data(hoje); const x = noAno(a, l.dia, l.mes); return x >= hoje ? x : noAno(a + 1, l.dia, l.mes); };
function lerData(t) { const m = /^\s*(\d{1,2})\s*[/.\- ]\s*(\d{1,2})\s*$/.exec(t ?? ''); if (!m) throw new Error('Escreva o dia e o mês, como 25/08.'); return conferir(Number(m[1]), Number(m[2])); }
function conferir(dia, mes) { if (!(mes >= 1 && mes <= 12) || dia < 1 || dia > new Date(Date.UTC(2024, mes, 0)).getUTCDate()) throw new Error('Essa data não existe.'); return { dia, mes }; }

// A própria pessoa corrige à vontade no primeiro dia; depois, só passado o prazo do servidor. Quem já ganhou parabéns espera quase um ano, senão daria para corrigir a data no dia seguinte e ganhar de novo.
const SEM_REPETIR = 330;
function salvar(ctx, guild, autor, uid, { dia, mes }, equipe) {
  const gid = guild.id; const l = ctx.db.get('SELECT * FROM aniversarios_datas WHERE guild = ? AND usuario = ?', gid, uid); const t = ctx.agora(); if (l && l.dia === dia && l.mes === mes) return;
  if (l && !equipe) {
    const prazo = ctx.cfg(gid, 'aniversarios').prazoTroca * DIA; const novo = t - l.criado_em <= DIA; const falta = Math.max(l.avisado ? (l.avisado + SEM_REPETIR - agoraEm(ctx, gid).dia) * DIA : 0, novo ? 0 : l.criado_em + prazo - t);
    if (falta > 0) throw new Error(`${l.avisado && l.avisado + SEM_REPETIR > agoraEm(ctx, gid).dia ? 'Você já recebeu parabéns há pouco tempo' : 'Você já cadastrou uma data'}. Dá para mudar <t:${Math.ceil((t + falta) / 1000)}:R>. Se está errada, peça a um administrador.`);
  }
  ctx.db.run('INSERT INTO aniversarios_datas (guild, usuario, dia, mes, criado_em, avisado) VALUES (?, ?, ?, ?, ?, 0) ON CONFLICT DO UPDATE SET dia = excluded.dia, mes = excluded.mes, criado_em = excluded.criado_em', gid, uid, dia, mes, l && t - l.criado_em <= DIA ? l.criado_em : t);
  avisarEquipe(ctx, guild, autor, uid, l?.dia ? 'Aniversário mudado' : 'Aniversário cadastrado', l?.dia ? `**Antes:** ${texto(l.dia, l.mes)}\n**Agora:** ${texto(dia, mes)}` : `**Data:** ${texto(dia, mes)}`);
}
const apagar = (ctx, guild, autor, uid) => { // apaga a data, mas guarda quando foi, para não servir de atalho para trocar
  const l = ctx.db.get('SELECT dia, mes FROM aniversarios_datas WHERE guild = ? AND usuario = ? AND dia > 0', guild.id, uid); if (!l) return false; ctx.db.run('UPDATE aniversarios_datas SET dia = 0, mes = 0 WHERE guild = ? AND usuario = ?', guild.id, uid); avisarEquipe(ctx, guild, autor, uid, 'Aniversário apagado', `**Era:** ${texto(l.dia, l.mes)}`); return true; };
// Sem canal próprio, vai para o canal de registros. Não espera: um canal com problema não pode travar o cadastro.
function avisarEquipe(ctx, guild, autor, uid, titulo, corpo) {
  const canal = guild.channels.cache.get(ctx.cfg(guild.id, 'aniversarios').canalAvisos); const t = `**Pessoa:** <@${uid}>\n${corpo}${autor === uid ? '' : `\n**Por:** <@${autor}>`}`;
  Promise.resolve(canal?.isTextBased() ? canal.send({ embeds: [ctx.embed(titulo, t)], allowedMentions: { parse: [] } }) : ctx.log(guild, titulo, t)).catch((e) => console.error(`[${guild.name}] aviso de aniversário: ${e.message}`));
}
const faltam = (n) => (n === 0 ? 'é hoje' : n === 1 ? 'é amanhã' : `faltam ${n} dias`);
const pronto = (ctx, gid, d) => `Anotado: **${texto(d.dia, d.mes)}**, ${faltam(proximo(agoraEm(ctx, gid).dia, d) - agoraEm(ctx, gid).dia)}.${ctx.cfg(gid, 'aniversarios').canal ? '' : '\n-# A equipe ainda não escolheu o canal dos parabéns.'}\n-# Errou? Dá para corrigir nas próximas 24 horas. Para apagar, use \`/aniversario remover\`.`;

const barradoCargo = (ctx, guild, cargo) => problemaCargoSimples(cargo, guild, ctx.verif(guild.id), { id: guild.ownerId });
const avisados = new Set();
async function festejar(ctx, guild) {
  const c = ctx.cfg(guild.id, 'aniversarios'); const { dia: hoje, hora } = agoraEm(ctx, guild.id);
  // Tira o cargo de ontem mesmo que a parte tenha sido desligada.
  for (const x of ctx.db.all('SELECT * FROM aniversarios_cargos WHERE guild = ? AND dia < ?', guild.id, hoje)) { let m; try { m = await ctx.buscarMembro(guild, x.usuario); } catch { continue; } const ok = !m?.roles.cache.has(x.cargo) || await m.roles.remove(x.cargo, 'Fim do aniversário').then(() => true, () => false); if (ok || hoje - x.dia > 7) ctx.db.run('DELETE FROM aniversarios_cargos WHERE guild = ? AND usuario = ?', guild.id, x.usuario); }
  if (!c.ativo || hora < c.hora || ctx.fechado?.(guild.id)) return; const canal = guild.channels.cache.get(c.canal); if (!canal?.isTextBased()) return;
  const { a, m: mes0, d } = data(hoje); const vale = [[d, mes0 + 1], ...(d === 28 && mes0 === 1 && !bissexto(a) ? [[29, 2]] : [])]; const lista = [];
  for (const [dia, mes] of vale) for (const l of ctx.db.all('SELECT usuario FROM aniversarios_datas WHERE guild = ? AND dia = ? AND mes = ? AND avisado <> ?', guild.id, dia, mes, hoje)) {
    let m; try { m = await ctx.buscarMembro(guild, l.usuario); } catch { continue; } /* rede fora: tenta na próxima vez */ ctx.db.run('UPDATE aniversarios_datas SET avisado = ? WHERE guild = ? AND usuario = ?', hoje, guild.id, l.usuario); if (m && !ctx.emQuarentena(guild.id, m.id)) lista.push(m); }
  if (!lista.length) return; const cargo = guild.roles.cache.get(c.cargo); const p = cargo && barradoCargo(ctx, guild, cargo);
  if (p && !avisados.has(`${guild.id}:${cargo.id}`)) { avisados.add(`${guild.id}:${cargo.id}`); await ctx.alertar(guild, 'Cargo de aniversário não entregue', `${cargo}: ${p}. Escolha outro no \`/config\` > **Aniversários**.`); }
  if (cargo && !p) for (const m of lista) if (!m.roles.cache.has(cargo.id) && await m.roles.add(cargo, 'Aniversário').then(() => true, () => false)) ctx.db.run('INSERT OR REPLACE INTO aniversarios_cargos VALUES (?, ?, ?, ?)', guild.id, m.id, cargo.id, hoje);
  for (let k = 0; k < lista.length; k += 20) {
    const g = lista.slice(k, k + 20); const quem = g.map((m) => `<@${m.id}>`).join(', ').replace(/, ([^,]+)$/, ' e $1'); const files = [];
    if (c.imagem && g.length <= 4) for (const m of g) files.push(new AttachmentBuilder(await K.cartaoDe(m, { titulo: 'Feliz aniversário!', linha: texto(d, mes0 + 1), cor: [0xe0, 0x9f, 0x3e], fundo: lerFundo(ctx, guild.id) }), { name: `aniversario-${files.length + 1}.png`, description: 'Cartão de aniversário' }));
    await canal.send({ content: cortar((c.texto || '{pessoa}').replaceAll('{pessoa}', quem).replaceAll('{servidor}', escapeMarkdown(guild.name)), 2000), files, allowedMentions: { users: g.map((m) => m.id) } }).catch((e) => console.error(`[${guild.name}] aniversário: ${e.message}`));
  }
}

module.exports = {
  nome: 'aniversarios', titulo: 'Aniversários', prefixo: 'nv', descricao: 'Cada pessoa cadastra a data, e o bot dá os parabéns no dia.',
  padrao: { ativo: true, canal: null, canalAvisos: null, prazoTroca: 180, hora: 9, texto: 'Hoje é dia de festa! Parabéns, {pessoa}!', imagem: true, cargo: null },
  campos: [
    { chave: 'ativo', nome: 'Aniversários', tipo: 'bool', dica: 'Desligado, o comando some e ninguém recebe parabéns. As datas ficam guardadas.' },
    { chave: 'canal', nome: 'Canal dos parabéns', tipo: 'canal' }, { chave: 'canalAvisos', nome: 'Canal de avisos da equipe', tipo: 'canal', dica: 'Quando alguém cadastra, muda ou apaga a data. Vazio: vai para o canal de registros.' }, { chave: 'prazoTroca', nome: 'Esperar para trocar a data', tipo: 'numero', min: 7, max: 365, unidade: ' dias', dica: 'Nas primeiras 24 horas dá para corrigir à vontade. Administradores sempre podem mudar.' }, { chave: 'hora', nome: 'Hora dos parabéns', tipo: 'numero', min: 0, max: 23, unidade: 'h', dica: 'No fuso escolhido em Estatísticas.' },
    { chave: 'texto', nome: 'Mensagem', tipo: 'texto', max: 1500, dica: 'Use {pessoa} e {servidor}.', validar: (t) => (t && !t.includes('{pessoa}') ? 'A mensagem precisa ter {pessoa}.' : null) },
    { chave: 'imagem', nome: 'Enviar cartão com a foto', tipo: 'bool', dica: 'Usa o mesmo fundo das boas-vindas.' }, { chave: 'cargo', nome: 'Cargo do dia', tipo: 'cargo', dica: 'A pessoa fica com ele até o dia acabar.' },
  ],
  esquema: `CREATE TABLE IF NOT EXISTS aniversarios_datas (guild TEXT, usuario TEXT, dia INTEGER, mes INTEGER, criado_em INTEGER, avisado INTEGER DEFAULT 0, PRIMARY KEY (guild, usuario));
CREATE TABLE IF NOT EXISTS aniversarios_cargos (guild TEXT, usuario TEXT, cargo TEXT, dia INTEGER, PRIMARY KEY (guild, usuario));`,
  comandos: [{ dados: new SlashCommandBuilder().setName('aniversario').setDescription('Cadastra e mostra aniversários')
    .addSubcommand((s) => s.setName('cadastrar').setDescription('Cadastra o seu dia. O ano não é pedido').addIntegerOption((o) => o.setName('dia').setDescription('Dia').setRequired(true).setMinValue(1).setMaxValue(31)).addIntegerOption((o) => o.setName('mes').setDescription('Mês').setRequired(true).addChoices(...MESES.map((name, k) => ({ name, value: k + 1 })))).addUserOption((o) => o.setName('pessoa').setDescription('Só administradores: cadastrar ou corrigir a data de alguém')))
    .addSubcommand((s) => s.setName('lista').setDescription('Mostra os próximos aniversários')).addSubcommand((s) => s.setName('remover').setDescription('Apaga a sua data').addUserOption((o) => o.setName('pessoa').setDescription('Só administradores: apagar a data de alguém')))
    .addSubcommand((s) => s.setName('painel').setDescription('Administradores: publica aqui um botão para todos se cadastrarem'))
    .addSubcommand((s) => s.setName('canais').setDescription('Administradores: canal dos parabéns e canal de avisos da equipe').addChannelOption((o) => o.setName('parabens').setDescription('Onde o bot dá os parabéns').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)).addChannelOption((o) => o.setName('avisos').setDescription('Onde a equipe vê quem cadastrou, mudou ou apagou').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))), permissao: 'todos',
  async executar(i, ctx) {
    const s = i.options.getSubcommand(); const adm = i.memberPermissions.has(P.Administrator); const outra = s === 'lista' ? null : i.options.getUser('pessoa'); if (outra && outra.id !== i.user.id && !adm) return i.editReply('Só administradores mexem na data de outra pessoa.'); const u = outra ?? i.user; if (u.bot) return i.editReply('Bots não fazem aniversário.'); const g = i.guildId;
    if (s === 'cadastrar') { const d = conferir(i.options.getInteger('dia'), i.options.getInteger('mes')); salvar(ctx, i.guild, i.user.id, u.id, d, adm); return i.editReply({ content: u.id === i.user.id ? pronto(ctx, g, d) : `Anotei **${texto(d.dia, d.mes)}** para <@${u.id}>.`, allowedMentions: { parse: [] } }); }
    if (s === 'remover') return i.editReply(apagar(ctx, i.guild, i.user.id, u.id) ? 'Data apagada.' : 'Não havia data cadastrada.');
    if (s === 'canais') {
      if (!adm) return i.editReply('Só administradores.'); const novo = {}; for (const [op, k] of [['parabens', 'canal'], ['avisos', 'canalAvisos']]) { const c = i.options.getChannel(op); if (!c) continue; if (!c.permissionsFor(i.guild.members.me)?.has([P.ViewChannel, P.SendMessages, P.EmbedLinks])) return i.editReply(`Não consigo escrever em ${c}.`); novo[k] = c.id; }
      const c = Object.keys(novo).length ? ctx.salvarCfg(g, 'aniversarios', novo) : ctx.cfg(g, 'aniversarios'); const nome = (id, sem) => (i.guild.channels.cache.has(id) ? `<#${id}>` : sem);
      return i.editReply(`${Object.keys(novo).length ? '✅ Salvo.\n' : ''}**Parabéns:** ${nome(c.canal, 'nenhum, ninguém recebe parabéns')}, às ${c.hora}h\n**Avisos da equipe:** ${nome(c.canalAvisos, 'canal de registros')}`);
    }
    if (s === 'painel') { if (!adm) return i.editReply('Só administradores.'); if (!i.channel?.permissionsFor(i.guild.members.me)?.has([P.ViewChannel, P.SendMessages, P.EmbedLinks])) return i.editReply('Não consigo escrever neste canal.'); await ctx.painelAniversarios(i.channel); const c = ctx.cfg(g, 'aniversarios'); if (!i.guild.channels.cache.has(c.canal)) { ctx.salvarCfg(g, 'aniversarios', { canal: i.channelId }); return i.editReply('Publicado. Os parabéns também vão sair neste canal. Para trocar: `/config` > **Aniversários**.'); } return i.editReply('Publicado.'); }
    const hoje = agoraEm(ctx, g).dia; const todas = ctx.db.all('SELECT usuario, dia, mes FROM aniversarios_datas WHERE guild = ? AND dia > 0', g).map((l) => ({ ...l, em: proximo(hoje, l) })).sort((a, b) => a.em - b.em); const l = todas.slice(0, 60); await i.guild.members.fetch({ user: l.map((x) => x.usuario), time: 8000 }).catch(() => {}); // quem saiu não aparece
    const t = l.filter((x) => i.guild.members.cache.has(x.usuario)).slice(0, 20).map((x) => `**${texto(x.dia, x.mes)}** · ${cortar(escapeMarkdown(i.guild.members.cache.get(x.usuario).displayName), 60)} (${faltam(x.em - hoje)})`); const vivos = l.filter((x) => i.guild.members.cache.has(x.usuario)).slice(0, 10).map((x) => ({ ...x, m: i.guild.members.cache.get(x.usuario) }));
    // Na imagem, o número da esquerda é o dia do mês.
    const imagem = async () => { const itens = await Promise.all(vivos.map(async (x) => ({ pos: x.dia, nome: x.m.displayName, usuario: x.m.user.username, valor: `${MESES[x.mes - 1].slice(0, 3)} · ${faltam(x.em - hoje)}`, v: 0, eu: x.usuario === i.user.id, foto: await K.fotoDe(x.m.displayAvatarURL({ extension: 'png', forceStatic: true, size: 128 })) }))); const png = await oficina.desenhar('ranking', { titulo: 'Próximos aniversários', sub: `${todas.length} ${todas.length === 1 ? 'pessoa cadastrada' : 'pessoas cadastradas'}`, cena: ctx.cfg(g, 'estatisticas').cenaRanking, tema: 'noite', mascote: true, partes: [{ titulo: 'Quem vem aí', icone: 'cupcake', podio: false, semMedalha: true, itens, maior: 0 }] }); return { embeds: [ctx.embed('Próximos aniversários', '').setDescription(null).setTitle(null).setImage('attachment://aniversarios.png')], files: [new AttachmentBuilder(png, { name: 'aniversarios.png', description: cortar(t.slice(0, 10).join('. ').replaceAll('*', ''), 1000) })], attachments: [] }; };
    const resposta = { embeds: [ctx.embed('Próximos aniversários', t.join('\n') || 'Ninguém cadastrou ainda. Comece com `/aniversario cadastrar`.')] }; return i.editReply(vivos.length ? await ctx.emImagem(i, resposta, { imagem }) : resposta);
  } }],
  async componente(i, ctx) {
    if (!ctx.cfg(i.guildId, 'aniversarios').ativo) return i.reply({ content: 'Os aniversários estão desligados neste servidor.', flags: 64 });
    if (i.customId === 'nv:abrir') return i.showModal(new ModalBuilder().setCustomId('nv:salvar').setTitle('Meu aniversário').addComponents(linha(new TextInputBuilder().setCustomId('d').setLabel('Dia e mês').setPlaceholder('25/08').setStyle(TextInputStyle.Short).setMinLength(3).setMaxLength(7))));
    if (i.customId === 'nv:salvar') { const d = lerData(i.fields.getTextInputValue('d')); salvar(ctx, i.guild, i.user.id, i.user.id, d, false); return i.reply({ content: pronto(ctx, i.guildId, d), flags: 64 }); }
  },
  tarefas: [{ cada: MIN, async fn(ctx) { for (const g of ctx.client.guilds.cache.values()) if (g.available) await festejar(ctx, g).catch((e) => console.error(`[${g.name}] aniversários:`, e)); } }],
  preparar(ctx) {
    ctx.cadastrarAniversario = (guild, uid, d) => salvar(ctx, guild, uid, uid, d, false); // usado pela triagem
    ctx.painelAniversarios = (canal) => canal.send({ embeds: [ctx.embed('Aniversários', 'Clique no botão, diga o dia e o mês, e eu dou os parabéns quando chegar.\nO ano não é pedido, e sua idade não aparece.')], components: [linha(new ButtonBuilder().setCustomId('nv:abrir').setLabel('Cadastrar meu aniversário').setStyle(ButtonStyle.Primary))] });
    avisados.clear(); ctx.bus.on('idsTrocados', ({ guild, mapa }) => { const c = ctx.cfg(guild.id, 'aniversarios'); const t = (x) => mapa.get(x) ?? x; if (mapa.has(c.canal) || mapa.has(c.canalAvisos) || mapa.has(c.cargo)) ctx.salvarCfg(guild.id, 'aniversarios', { canal: t(c.canal), canalAvisos: t(c.canalAvisos), cargo: t(c.cargo) }); for (const [a, b] of mapa) ctx.db.run('UPDATE aniversarios_cargos SET cargo = ? WHERE guild = ? AND cargo = ?', b, guild.id, a); }); },
  proximo, lerData, texto,
};
