// Lembrete e ranking de /bump do DISBOARD. O bot só observa: o Discord não deixa um bot usar o comando de outro, então quem dá o bump é sempre uma pessoa.
const { SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle: B, ChannelSelectMenuBuilder, RoleSelectMenuBuilder, UserSelectMenuBuilder, StringSelectMenuBuilder, AttachmentBuilder, ChannelType: C, PermissionFlagsBits: P, escapeMarkdown } = require('discord.js');
const { MIN, HORA, DIA, cortar, quando } = require('../nucleo/util'); const { local } = require('../nucleo/contagem'); const oficina = require('../nucleo/oficina'); const K = require('../nucleo/cartao');

const DISBOARD = '302050872383242240'; const ESPERA = 2 * HORA; const COMANDO = '</bump:947088344167366698>'; const MAX = 50;
const linha = (...c) => new ActionRowBuilder().addComponents(...c); const semPing = { allowedMentions: { parse: [] } }; const plural = (n) => `${n} ${n === 1 ? 'bump' : 'bumps'}`;
const PERIODOS = { semana: ['7 dias', 7 * DIA], mes: ['30 dias', 30 * DIA], sempre: ['Desde o começo', null] };
const SILENCIO = { nao: ['Avisar a qualquer hora', null], '0-8': ['Não avisar da meia-noite às 8h', [0, 8]], '23-9': ['Não avisar das 23h às 9h', [23, 9]], '1-10': ['Não avisar da 1h às 10h', [1, 10]] };

/** { feito, quem } se é a resposta do DISBOARD a um bump; { falta } se ele mandou esperar; senão, null. */
function lerResposta(msg) {
  if (msg.author?.id !== DISBOARD || !msg.embeds?.length) return null; const e = msg.embeds[0]; const t = `${e.title ?? ''}\n${e.description ?? ''}`; const comando = msg.interaction?.commandName; if (comando && comando !== 'bump') return null;
  const espera = /(?:wait|esper|aguard)[^\d]{0,40}(\d{1,3})\s*min/i.exec(t); if (espera) return { falta: Number(espera[1]) * MIN };
  // O texto muda com o idioma do servidor; a imagem do bump, não.
  if (!/bump (?:done|feito)|bumped|bump realizado/i.test(t) && !/bump/i.test(e.image?.url ?? '')) return null; return { feito: true, quem: msg.interactionMetadata?.user?.id ?? msg.interaction?.user?.id ?? /<@!?(\d{17,20})>/.exec(e.description ?? '')?.[1] ?? null };
}
const proximo = (ctx, gid) => ctx.db.get('SELECT * FROM bump_proximo WHERE guild = ?', gid);
const marcarProximo = (ctx, gid, em, canal) => ctx.db.run('INSERT INTO bump_proximo (guild, em, canal, avisado) VALUES (?, ?, ?, 0) ON CONFLICT DO UPDATE SET em = excluded.em, canal = excluded.canal, avisado = 0, msg = NULL', gid, em, canal);
const contar = (ctx, gid, uid) => ctx.db.get('SELECT COUNT(*) AS n FROM bump_feitos WHERE guild = ? AND usuario = ?', gid, uid).n;
async function olhar(ctx, msg) {
  const { guild } = msg; if (!guild) return; const cfg = ctx.cfg(guild.id, 'bump'); if (!cfg.ativo) return; const r = lerResposta(msg); if (!r) return; const p = proximo(ctx, guild.id);
  if (r.falta) { const em = ctx.agora() + r.falta; if (!p || p.avisado || Math.abs(p.em - em) > 2 * MIN) marcarProximo(ctx, guild.id, em, msg.channelId); return; }
  const t = msg.createdTimestamp; if (!ctx.db.run('INSERT INTO bump_feitos VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING', guild.id, msg.id, r.quem, t).changes) return; // a mesma resposta chega de novo quando é editada
  marcarProximo(ctx, guild.id, t + ESPERA, msg.channelId); if (p?.msg) await guild.channels.cache.get(p.canal_msg ?? cfg.canal ?? p.canal)?.messages.delete(p.msg).catch(() => {}); // o lembrete antigo já foi atendido
  if (!cfg.agradecer || !r.quem) return; await msg.channel.send({ content: `Valeu, <@${r.quem}>! É o seu ${contar(ctx, guild.id, r.quem)}º bump. O próximo pode ser dado ${quando(t + ESPERA, 'R')}.`, ...semPing }).catch(() => {});
}

// ---- lembrete ----
const calado = (ctx, gid) => { const h = SILENCIO[ctx.cfg(gid, 'bump').silencio]?.[1]; if (!h) return false; const agora = local(ctx.cfg(gid, 'estatisticas').fuso, ctx.agora()).hora; return h[0] < h[1] ? agora >= h[0] && agora < h[1] : agora >= h[0] || agora < h[1]; };
const canalDe = (ctx, guild) => guild.channels.cache.get(ctx.cfg(guild.id, 'bump').canal) ?? guild.channels.cache.get(proximo(ctx, guild.id)?.canal);
async function lembrar(ctx, guild, teste = false) {
  const cfg = ctx.cfg(guild.id, 'bump'); const canal = canalDe(ctx, guild); if (!canal) throw new Error('não há canal para o lembrete'); const cargo = guild.roles.cache.get(cfg.cargo);
  // Só marca quem ainda está no servidor. Queda de rede não pode calar o lembrete: na dúvida, marca.
  const membros = cfg.pessoas.length ? await guild.members.fetch({ user: cfg.pessoas, time: 8000 }).catch(() => null) : null; const pessoas = cfg.pessoas.filter((id) => !membros || membros.has(id));
  const p = { content: pessoas.map((id) => `<@${id}>`).join(' '), embeds: [ctx.embed(teste ? 'Teste do lembrete' : 'Hora do bump!', `Use ${COMANDO} ${teste ? 'a cada 2 horas' : 'agora'} para o servidor subir na lista do DISBOARD.\n-# Ranking: \`/bumps ranking\`. Para ser avisado: \`/bumps avisar-me\`.`, 'ok')], allowedMentions: { users: pessoas } };
  return cargo ? ctx.marcarCargo(canal, cargo, p) : canal.send({ ...p, content: p.content || undefined });
}
async function vencer(ctx) {
  for (const l of ctx.db.all('SELECT * FROM bump_proximo WHERE avisado = 0 AND em <= ?', ctx.agora())) {
    const guild = ctx.client.guilds.cache.get(l.guild); if (!guild?.available || !ctx.cfg(l.guild, 'bump').ativo || ctx.fechado?.(l.guild) || ctx.panico?.ativo(l.guild) || calado(ctx, l.guild)) continue;
    ctx.db.run('UPDATE bump_proximo SET avisado = 1 WHERE guild = ?', l.guild); // antes de enviar: um erro não pode virar um aviso por minuto
    try { const m = await lembrar(ctx, guild); ctx.db.run('UPDATE bump_proximo SET msg = ?, canal_msg = ? WHERE guild = ?', m.id, m.channelId, l.guild); } catch (e) { await ctx.alertar(guild, 'Não consegui mandar o lembrete de bump', `${e.message}.\nEscolha outro canal em \`/bumps configurar\`.`); }
  }
}

// ---- ranking ----
async function ranking(ctx, i, per) {
  const { guild } = i; const [nome, ms] = PERIODOS[per]; const desde = ms ? ctx.agora() - ms : 0; const l = ctx.db.all('SELECT usuario, COUNT(*) AS n, MIN(em) AS primeiro FROM bump_feitos WHERE guild = ? AND em >= ? AND usuario IS NOT NULL GROUP BY usuario ORDER BY n DESC, primeiro LIMIT 60', guild.id, desde); const total = l.reduce((s, x) => s + x.n, 0);
  await guild.members.fetch({ user: l.map((x) => x.usuario), time: 8000 }).catch(() => {}); const vivos = l.filter((x) => guild.members.cache.has(x.usuario)).map((x, k) => ({ ...x, pos: k + 1, m: guild.members.cache.get(x.usuario) })); const eu = vivos.find((x) => x.usuario === i.user.id);
  const menu = linha(new StringSelectMenuBuilder().setCustomId('bp:periodo').addOptions(Object.entries(PERIODOS).map(([value, [label]]) => ({ value, label, default: value === per })))); const t = vivos.slice(0, 15).map((x) => `**${x.pos}.** ${cortar(escapeMarkdown(x.m.displayName), 60)} · ${plural(x.n)}`);
  const texto = { embeds: [ctx.embed(`Ranking de bumps · ${nome}`, t.join('\n') ? `${t.join('\n')}${eu && eu.pos > 15 ? `\n…\n**${eu.pos}.** Você · ${plural(eu.n)}` : ''}` : `Ninguém deu bump ${ms ? 'neste período' : 'ainda'}. Use ${COMANDO} para começar.`)], components: [menu], ...semPing }; if (!vivos.length) return { content: '', attachments: [], files: [], ...texto };
  const imagem = async () => {
    const dez = vivos.slice(0, 10); if (eu && eu.pos > 10) dez.push(eu); const itens = await Promise.all(dez.map(async (x) => ({ pos: x.pos, nome: x.m.displayName, usuario: x.m.user.username, valor: plural(x.n), v: x.n, eu: x.usuario === i.user.id, foto: await K.fotoDe(x.m.displayAvatarURL({ extension: 'png', forceStatic: true, size: 128 })) })));
    const png = await oficina.desenhar('ranking', { titulo: 'Ranking de bumps', sub: `${nome} · ${plural(total)}`, cena: ctx.cfg(guild.id, 'estatisticas').cenaRanking, tema: 'noite', mascote: true, partes: [{ titulo: 'Quem mais ajuda o servidor', icone: 'coroa', podio: itens.length >= 3, itens, maior: itens[0].v }] });
    return { ...texto, embeds: [ctx.embed('x', '').setTitle(null).setDescription(null).setImage('attachment://bumps.png')], files: [new AttachmentBuilder(png, { name: 'bumps.png', description: cortar(t.slice(0, 10).join('. ').replaceAll('*', ''), 1000) })], attachments: [] };
  };
  return ctx.emImagem(i, texto, { imagem });
}
/** Lê o histórico do canal, para o ranking não começar do zero. */
async function importar(ctx, canal, avisar) {
  let antes; let lidas = 0; let novos = 0; let ultimo = null;
  while (lidas < 5000) { const l = [...(await canal.messages.fetch({ limit: 100, ...(antes ? { before: antes } : {}) })).values()]; if (!l.length) break; lidas += l.length; antes = l.at(-1).id; for (const m of l) { const r = lerResposta(m); if (!r?.feito || !r.quem) continue; ultimo = Math.max(ultimo ?? 0, m.createdTimestamp); novos += ctx.db.run('INSERT INTO bump_feitos VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING', canal.guild.id, m.id, r.quem, m.createdTimestamp).changes; } if (lidas % 1000 === 0) await avisar(lidas); if (l.length < 100) break; }
  if (ultimo && ultimo + ESPERA > ctx.agora() && (proximo(ctx, canal.guild.id)?.em ?? 0) < ultimo + ESPERA) marcarProximo(ctx, canal.guild.id, ultimo + ESPERA, canal.id); return { lidas, novos };
}

// ---- painel ----
function painel(ctx, guild, aviso) {
  const c = ctx.cfg(guild.id, 'bump'); const canal = guild.channels.cache.get(c.canal); const cargo = guild.roles.cache.get(c.cargo); const p = proximo(ctx, guild.id); const alertas = []; const dis = guild.members.cache.get(DISBOARD);
  if (!dis) alertas.push('Não vejo o DISBOARD neste servidor.'); else if (canal && !canal.permissionsFor(dis)?.has(P.ViewChannel)) alertas.push(`O DISBOARD não vê ${canal}: ninguém consegue dar bump lá. Libere o canal para o cargo dele${ctx.verif(guild.id)?.ativo ? ', ou use `/verificacao bots`' : ''}.`);
  if (canal && !canal.permissionsFor(guild.members.me)?.has([P.ViewChannel, P.SendMessages, P.EmbedLinks])) alertas.push(`Eu não consigo escrever em ${canal}.`); if (canal && cargo && !canal.permissionsFor(cargo)?.has(P.ViewChannel)) alertas.push(`Quem só tem ${cargo} não vê ${canal}, e por isso não recebe o aviso.`);
  const esc = new ChannelSelectMenuBuilder().setCustomId('bp:canal').setPlaceholder('Canal do lembrete (vazio: onde foi o último bump)').setChannelTypes(C.GuildText, C.GuildAnnouncement).setMinValues(0).setMaxValues(1); if (canal) esc.setDefaultChannels(canal.id); const r = new RoleSelectMenuBuilder().setCustomId('bp:cargo').setPlaceholder('Cargo para marcar').setMinValues(0).setMaxValues(1); if (cargo) r.setDefaultRoles(cargo.id);
  const u = new UserSelectMenuBuilder().setCustomId('bp:pessoas').setPlaceholder('Pessoas para marcar').setMinValues(0).setMaxValues(25); if (c.pessoas.length) u.setDefaultUsers(c.pessoas.slice(0, 25));
  const texto = [aviso, `**Lembrete:** ${c.ativo ? 'ligado, 2 horas depois de cada bump' : '❌ desligado (e os bumps não contam no ranking). O comando some da lista: para voltar depois, use `/modulos`'}`, `**Canal:** ${canal ?? 'o mesmo do último bump'}`, `**Marca:** ${[cargo, ...c.pessoas.map((x) => `<@${x}>`)].filter(Boolean).join(' ') || 'ninguém'}`, `**Horário:** ${SILENCIO[c.silencio][0].toLowerCase()}`, `**Agradecer quem deu bump:** ${c.agradecer ? 'sim' : 'não'}`, `**Próximo:** ${!p ? 'espero o primeiro bump' : p.em > ctx.agora() ? quando(p.em, 'R') : 'já pode'}`, ...alertas.map((x) => `⚠️ ${x}`)].filter(Boolean).join('\n');
  return { content: '', ...semPing, embeds: [ctx.embed('Lembrete de bump', texto, alertas.length ? 'aviso' : 'ok')], components: [linha(esc), linha(r), linha(u), linha(new StringSelectMenuBuilder().setCustomId('bp:silencio').addOptions(Object.entries(SILENCIO).map(([value, [label]]) => ({ value, label, default: value === c.silencio })))), linha(new ButtonBuilder().setCustomId('bp:liga').setLabel(c.ativo ? 'Desligar' : 'Ligar').setStyle(c.ativo ? B.Danger : B.Success), new ButtonBuilder().setCustomId('bp:agradecer').setLabel(c.agradecer ? 'Não agradecer' : 'Agradecer').setStyle(B.Secondary), new ButtonBuilder().setCustomId('bp:teste').setLabel('Testar o aviso').setStyle(B.Primary))] };
}

module.exports = {
  nome: 'bump', titulo: 'Lembrete de bump', prefixo: 'bp', descricao: 'Avisa quando dá para usar o /bump do DISBOARD de novo e faz o ranking de quem mais dá bump.',
  padrao: { ativo: true, canal: null, cargo: null, pessoas: [], silencio: 'nao', agradecer: true },
  campos: [{ chave: 'ativo', nome: 'Lembrete e ranking ligados', tipo: 'bool' }, { chave: 'canal', nome: 'Canal do lembrete', tipo: 'canal', canalTipos: [C.GuildText, C.GuildAnnouncement], dica: 'Vazio: onde foi o último bump.' }, { chave: 'cargo', nome: 'Cargo para marcar', tipo: 'cargo', dica: 'Para marcar pessoas, use /bumps configurar.' }, { chave: 'agradecer', nome: 'Agradecer quem deu bump', tipo: 'bool' }],
  esquema: `CREATE TABLE IF NOT EXISTS bump_feitos (guild TEXT, msg TEXT, usuario TEXT, em INTEGER, PRIMARY KEY (guild, msg)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS bump_proximo (guild TEXT PRIMARY KEY, em INTEGER, canal TEXT, avisado INTEGER, msg TEXT, canal_msg TEXT);`,
  comandos: [{ dados: new SlashCommandBuilder().setName('bumps').setDescription('Lembrete e ranking do /bump do DISBOARD')
    .addSubcommand((s) => s.setName('ranking').setDescription('Mostra quem mais deu bump').addStringOption((o) => o.setName('periodo').setDescription('Padrão: 30 dias').addChoices(...Object.entries(PERIODOS).map(([value, [name]]) => ({ value, name })))))
    .addSubcommand((s) => s.setName('proximo').setDescription('Diz quando dá para dar bump de novo'))
    .addSubcommand((s) => s.setName('avisar-me').setDescription('Liga ou desliga o aviso para você na hora do bump'))
    .addSubcommand((s) => s.setName('configurar').setDescription('Administradores: canal, cargo e pessoas marcadas no lembrete'))
    .addSubcommand((s) => s.setName('importar').setDescription('Administradores: conta os bumps antigos de um canal').addChannelOption((o) => o.setName('canal').setDescription('Onde davam bump').setRequired(true).addChannelTypes(C.GuildText, C.GuildAnnouncement))),
  permissao: 'todos', async executar(i, ctx) {
    const sub = i.options.getSubcommand(); const g = i.guildId; if (['configurar', 'importar'].includes(sub) && !i.memberPermissions.has(P.Administrator)) throw new Error('Só administradores.'); if (sub === 'configurar') return i.editReply(painel(ctx, i.guild)); if (sub === 'ranking') return i.editReply(await ranking(ctx, i, i.options.getString('periodo') ?? 'mes'));
    if (sub === 'proximo') { const p = proximo(ctx, g); const ult = ctx.db.get('SELECT usuario, em FROM bump_feitos WHERE guild = ? ORDER BY em DESC LIMIT 1', g); return i.editReply({ content: `${!p ? `Ainda não vi nenhum bump. Use ${COMANDO}.` : p.em > ctx.agora() ? `Dá para dar bump ${quando(p.em, 'R')}, às ${quando(p.em, 't')}.` : `✅ Já pode! Use ${COMANDO}.`}${ult ? `\n-# Último: ${ult.usuario ? `<@${ult.usuario}>, ` : ''}${quando(ult.em, 'R')}` : ''}`, ...semPing }); }
    if (sub === 'avisar-me') { const c = ctx.cfg(g, 'bump'); if (ctx.emQuarentena(g, i.user.id)) return i.editReply('Você está em quarentena. Aguarde a equipe.'); const tem = c.pessoas.includes(i.user.id); if (!tem && c.pessoas.length >= MAX) throw new Error(`O limite é de ${MAX} pessoas avisadas. Peça à equipe para usar um cargo.`); ctx.salvarCfg(g, 'bump', { pessoas: tem ? c.pessoas.filter((x) => x !== i.user.id) : [...c.pessoas, i.user.id] }); const canal = canalDe(ctx, i.guild); return i.editReply(tem ? 'Pronto, não aviso mais você.' : `✅ Vou marcar você quando der para dar bump.${!c.ativo ? ' ⚠️ O lembrete está desligado neste servidor.' : canal && !canal.permissionsFor(i.member)?.has(P.ViewChannel) ? ' ⚠️ O aviso sai num canal que você não vê. Fale com a equipe.' : ''}`); }
    const canal = i.guild.channels.cache.get(i.options.getChannel('canal').id); if (!canal?.permissionsFor(i.guild.members.me)?.has([P.ViewChannel, P.ReadMessageHistory])) throw new Error('Não consigo ler o histórico desse canal.'); await i.editReply('Lendo o histórico…'); const r = await importar(ctx, canal, (n) => i.editReply(`Lendo o histórico… ${n} mensagens`).catch(() => {})); return i.editReply(`✅ Li ${r.lidas} mensagens de ${canal} e somei **${plural(r.novos)}** ao ranking.${r.lidas >= 5000 ? ' Parei em 5000 mensagens.' : ''}`);
  } }],
  async componente(i, ctx) {
    if (!i.inCachedGuild()) return; const acao = i.customId.split(':')[1]; const g = i.guildId; if (acao === 'periodo') { if (i.message.interactionMetadata?.user?.id !== i.user.id) return i.reply({ content: 'Este menu é de quem usou o comando. Use `/bumps ranking`.', flags: 64 }); if (!PERIODOS[i.values[0]]) return; await i.deferUpdate(); return i.editReply(await ranking(ctx, i, i.values[0])); }
    if (!i.memberPermissions.has(P.Administrator)) return i.reply({ content: 'Só administradores.', flags: 64 }); const c = ctx.cfg(g, 'bump'); const salvar = (x) => { ctx.salvarCfg(g, 'bump', x); return i.update(painel(ctx, i.guild, '✅ Salvo.')); };
    if (acao === 'canal') return salvar({ canal: i.values[0] ?? null }); if (acao === 'cargo') { if (i.values[0] === g) return i.update(painel(ctx, i.guild, '⚠️ Não marco @everyone a cada 2 horas. Escolha um cargo.')); return salvar({ cargo: i.values[0] ?? null }); }
    // O menu mostra 25: quem entrou depois por /bumps avisar-me continua na lista.
    if (acao === 'pessoas') return salvar({ pessoas: [...new Set([...i.values.filter((x) => !i.guild.members.cache.get(x)?.user.bot), ...c.pessoas.slice(25)])] }); if (acao === 'silencio' && SILENCIO[i.values[0]]) return salvar({ silencio: i.values[0] }); if (acao === 'liga') return salvar({ ativo: !c.ativo }); if (acao === 'agradecer') return salvar({ agradecer: !c.agradecer });
    if (acao === 'teste') { await i.deferReply({ flags: 64 }); const m = await lembrar(ctx, i.guild, true).catch((e) => ({ erro: e.message })); return i.editReply(m.erro ? `⚠️ Não deu certo: ${m.erro}. Escolha um canal.` : `✅ Mandei: ${m.url}`); }
  },
  eventos: { messageCreate: (ctx, m) => olhar(ctx, m), async messageUpdate(ctx, antes, m) { if (!m.guildId || (!m.partial && m.author?.id !== DISBOARD) || (m.partial && m.author && m.author.id !== DISBOARD)) return; if (m.partial) m = await m.fetch().catch(() => null); return m ? olhar(ctx, m) : undefined; } },
  tarefas: [{ cada: MIN, fn: vencer }],
  preparar(ctx) { ctx.bus.on('idsTrocados', ({ guild, mapa }) => { const c = ctx.cfg(guild.id, 'bump'); const x = {}; for (const k of ['canal', 'cargo']) if (mapa.has(c[k])) x[k] = mapa.get(c[k]); if (Object.keys(x).length) ctx.salvarCfg(guild.id, 'bump', x); }); },
  _teste: { DISBOARD, lerResposta },
};
