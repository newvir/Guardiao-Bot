// /formulario: perguntas numa janela, respostas num canal da equipe, com aprovar e recusar.
const { SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle: B, ChannelSelectMenuBuilder, RoleSelectMenuBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, ChannelType: C, PermissionFlagsBits: P, escapeMarkdown } = require('discord.js');
const { HORA, DIA, cortar, quando, explicar } = require('../nucleo/util'); const { problemaEquipe } = require('./cargos');

const linha = (...c) => new ActionRowBuilder().addComponents(...c); const semPing = { allowedMentions: { parse: [] } }; const botao = (id, rotulo, estilo = B.Secondary) => new ButtonBuilder().setCustomId(`fo:${id}`).setLabel(rotulo).setStyle(estilo);
const campo = (id, rotulo, { max, valor, dica, curto = true, obrigatorio = true }) => { const t = new TextInputBuilder().setCustomId(id).setLabel(rotulo).setStyle(curto ? TextInputStyle.Short : TextInputStyle.Paragraph).setMaxLength(max).setRequired(obrigatorio); if (valor) t.setValue(valor); if (dica) t.setPlaceholder(dica); return linha(t); };
const DE_TEXTO = [C.GuildText, C.GuildAnnouncement]; const MAX = 20; const MAX_PERGUNTAS = 5; // o Discord só aceita 5 campos por janela
const SITUACAO = { pendente: ['Esperando a equipe', 'info'], aprovada: ['Aprovada', 'ok'], recusada: ['Recusada', 'grave'], retirada: ['Apagada a pedido da pessoa', 'info'] };

const abrir = (l) => l && { ...l, perguntas: JSON.parse(l.perguntas) }; const ler = (ctx, gid, id) => abrir(ctx.db.get('SELECT * FROM formularios WHERE id = ? AND guild = ?', Number(id) || 0, gid));
function salvar(ctx, f, m) { Object.assign(f, m); ctx.db.run('UPDATE formularios SET nome = ?, texto = ?, perguntas = ?, versao = ?, canal = ?, cargo = ?, painel_canal = ?, painel_msg = ?, aberto = ? WHERE id = ?', f.nome, f.texto, JSON.stringify(f.perguntas), f.versao, f.canal, f.cargo, f.painel_canal, f.painel_msg, f.aberto ? 1 : 0, f.id); return f; }
const lerResposta = (ctx, gid, id) => { const l = ctx.db.get('SELECT * FROM formularios_respostas WHERE id = ? AND guild = ?', Number(id) || 0, gid); return l && { ...l, respostas: JSON.parse(l.respostas) }; };
const posso = (c, ...ps) => c?.permissionsFor(c.guild.members.me)?.has([P.ViewChannel, P.SendMessages, P.EmbedLinks, ...ps]);

function problemas(ctx, guild, f, autor) {
  const l = []; const c = guild.channels.cache.get(f.canal); const v = ctx.verif(guild.id); if (!f.perguntas.length) l.push('Adicione pelo menos uma pergunta.'); if (!f.canal) l.push('Escolha o canal em que a equipe recebe as respostas.'); else if (!c) l.push('O canal das respostas não existe mais.'); else if (!posso(c)) l.push(`Não consigo escrever em ${c}.`);
  if (f.cargo) { const r = guild.roles.cache.get(f.cargo); const p = !r ? 'não existe mais' : autor && problemaEquipe(ctx, guild, r, autor, true); if (p) l.push(`O cargo de quem for aprovado não serve: ${p}.`); }
  // As respostas podem ter dados pessoais: um canal que todos veem não serve.
  if (c && [guild.roles.everyone, guild.roles.cache.get(v?.verificadoId)].some((r) => r && c.permissionsFor(r)?.has(P.ViewChannel))) l.push(`Todos os membros veem ${c}. Escolha um canal só da equipe.`); return l;
}
const publico = (ctx, f) => ({ ...semPing, embeds: [ctx.embed(f.nome, f.texto || 'Toque no botão para responder.', f.aberto ? 'ok' : 'info')], components: [linha(botao(`abrir:${f.id}`, f.aberto ? 'Responder' : 'Fechado', f.aberto ? B.Primary : B.Secondary).setDisabled(!f.aberto))] });
const refazer = async (ctx, guild, f) => { const c = guild.channels.cache.get(f.painel_canal); if (c && f.painel_msg) await c.messages.edit(f.painel_msg, publico(ctx, f)).catch((e) => { if (e.code !== 10008) console.error(`[${guild.name}] formulário: ${e.message}`); }); };
function painel(ctx, i, f, aviso) {
  const { guild } = i; const p = problemas(ctx, guild, f, i.member); const n = ctx.db.get("SELECT COUNT(*) AS t, COALESCE(SUM(estado = 'pendente'), 0) AS p FROM formularios_respostas WHERE form = ?", f.id); const pub = guild.channels.cache.get(f.painel_canal);
  const sc = new ChannelSelectMenuBuilder().setCustomId(`fo:canal:${f.id}`).setPlaceholder('Canal da equipe que recebe as respostas').setChannelTypes(...DE_TEXTO); if (guild.channels.cache.has(f.canal)) sc.setDefaultChannels(f.canal); const sr = new RoleSelectMenuBuilder().setCustomId(`fo:cargo:${f.id}`).setPlaceholder('Cargo para quem for aprovado (opcional)').setMinValues(0).setMaxValues(1); if (guild.roles.cache.has(f.cargo)) sr.setDefaultRoles(f.cargo);
  const linhas = [linha(sc), linha(sr)]; if (!p.length) linhas.push(linha(new ChannelSelectMenuBuilder().setCustomId(`fo:publicar:${f.id}`).setPlaceholder(pub ? 'Publicar de novo em outro canal' : 'Publicar o botão em…').setChannelTypes(...DE_TEXTO)));
  linhas.push(linha(botao(`nova:${f.id}`, 'Adicionar pergunta', B.Primary).setDisabled(f.perguntas.length >= MAX_PERGUNTAS), botao(`menos:${f.id}`, 'Tirar última').setDisabled(!f.perguntas.length), botao(`texto:${f.id}`, 'Nome e texto'), botao(`estado:${f.id}`, f.aberto ? 'Fechar' : 'Abrir', f.aberto ? B.Secondary : B.Success), botao(`apagar:${f.id}`, 'Apagar', B.Danger)));
  const t = [aviso, `**Situação:** ${!pub ? 'ainda não publicado' : f.aberto ? `✅ aberto em ${pub}` : `⏸️ fechado, em ${pub}`}\n**Respostas:** ${n.t}${n.p ? `, ${n.p} esperando a equipe` : ''}`, `**Perguntas**\n${f.perguntas.map((x, k) => `${k + 1}. ${escapeMarkdown(x.t)} -# ${x.longa ? 'texto longo' : 'texto curto'}${x.obrig ? '' : ', opcional'}`.replace(' -# ', ' · ')).join('\n') || 'Nenhuma ainda.'}`, p.length ? (pub ? p.map((x) => `⚠️ ${x}`).join('\n') : `**Falta:**\n${p.map((x) => `• ${x}`).join('\n')}`) : null].filter(Boolean).join('\n\n');
  return { content: '', ...semPing, embeds: [ctx.embed(`Formulário nº ${f.id} · ${f.nome}`, t, p.length ? 'aviso' : 'ok')], components: linhas };
}

// ---- quem responde ----
function recusa(ctx, i, f) {
  if (!f?.aberto) return 'Este formulário está fechado.'; if (!f.perguntas.length || !posso(i.guild.channels.cache.get(f.canal))) return 'Este formulário está com um problema. Avise a equipe.'; if (ctx.emQuarentena(i.guildId, i.user.id)) return 'Você está em quarentena. Aguarde a equipe.';
  const u = ctx.db.get("SELECT estado, em, decidida FROM formularios_respostas WHERE form = ? AND usuario = ? AND estado <> 'retirada' ORDER BY id DESC LIMIT 1", f.id, i.user.id); if (u?.estado === 'pendente') return 'Você já respondeu. A equipe ainda está olhando.'; if (u?.estado === 'aprovada') return 'Você já foi aprovado neste formulário.';
  const volta = u ? u.decidida + ctx.cfg(i.guildId, 'formularios').espera * DIA : 0; return volta > ctx.agora() ? `Você pode responder de novo ${quando(volta, 'R')}.` : null;
}
const janela = (f) => new ModalBuilder().setCustomId(`fo:enviar:${f.id}:${f.versao}`).setTitle(cortar(f.nome, 45)).addComponents(f.perguntas.map((x, k) => campo(`p${k}`, x.t, { max: x.longa ? 900 : 200, curto: !x.longa, obrigatorio: x.obrig })));
function cartao(ctx, f, r) {
  const [nome, cor] = SITUACAO[r.estado]; const e = ctx.embed(`${f?.nome ?? 'Formulário apagado'} · resposta nº ${r.id}`, `**De:** <@${r.usuario}>\n**Situação:** ${nome}${r.por ? ` por <@${r.por}>` : ''}${r.motivo ? `\n**Motivo:** ${cortar(escapeMarkdown(r.motivo), 500)}` : ''}`, cor); if (r.estado !== 'retirada') e.addFields(r.respostas.map((x) => ({ name: x.t, value: cortar(x.r, 1024) || '*sem resposta*' })));
  return { ...semPing, embeds: [e], components: r.estado === 'pendente' ? [linha(botao(`sim:${r.id}`, 'Aprovar', B.Success), botao(`nao:${r.id}`, 'Recusar', B.Danger))] : [] };
}
async function enviar(i, ctx, f, versao) {
  const p = recusa(ctx, i, f); if (p) return i.reply({ content: p, flags: 64 }); if (Number(versao) !== f.versao) return i.reply({ content: 'As perguntas mudaram enquanto você respondia. Abra o formulário de novo.', flags: 64 }); await i.deferReply({ flags: 64 });
  const respostas = f.perguntas.map((x, k) => ({ t: x.t, r: i.fields.getTextInputValue(`p${k}`).trim() })); const id = Number(ctx.db.run("INSERT INTO formularios_respostas (form, guild, usuario, respostas, estado, em) VALUES (?, ?, ?, ?, 'pendente', ?)", f.id, i.guildId, i.user.id, JSON.stringify(respostas), ctx.agora()).lastInsertRowid);
  try { const m = await i.guild.channels.cache.get(f.canal).send(cartao(ctx, f, lerResposta(ctx, i.guildId, id))); ctx.db.run('UPDATE formularios_respostas SET canal = ?, msg = ? WHERE id = ?', m.channelId, m.id, id); } catch (e) { ctx.db.run('DELETE FROM formularios_respostas WHERE id = ?', id); throw e; }
  return i.editReply('✅ Recebido! A equipe vai olhar, e eu te aviso no privado.');
}

// ---- equipe ----
async function decidir(i, ctx, r, estado, motivo = null) {
  const { guild } = i; const f = ler(ctx, guild.id, r.form); const aprovou = estado === 'aprovada'; let extra = ''; const cargo = aprovou && f?.cargo ? guild.roles.cache.get(f.cargo) : null;
  // O cargo pode ter poder: quem aprova precisa poder dar esse cargo, como no /cargo.
  if (aprovou && f?.cargo) { const p = !cargo ? 'o cargo não existe mais' : !i.memberPermissions.has(P.ManageRoles) ? 'você precisa da permissão **Gerenciar cargos**' : problemaEquipe(ctx, guild, cargo, i.member, true); if (p) throw new Error(`Não dá para aprovar: ${p}.`); }
  const membro = await ctx.buscarMembro(guild, r.usuario); if (aprovou && cargo && !membro) throw new Error('Essa pessoa saiu do servidor. Você ainda pode recusar.'); if (aprovou && cargo && ctx.emQuarentena(guild.id, r.usuario)) throw new Error('Essa pessoa está em quarentena.');
  if (!ctx.db.run("UPDATE formularios_respostas SET estado = ?, por = ?, motivo = ?, decidida = ? WHERE id = ? AND estado = 'pendente'", estado, i.user.id, motivo, ctx.agora(), r.id).changes) throw new Error('Outra pessoa da equipe já decidiu esta resposta.');
  if (cargo) { try { await membro.roles.add(cargo, `Formulário aprovado por ${i.user.tag}`); } catch (e) { ctx.db.run("UPDATE formularios_respostas SET estado = 'pendente', por = NULL, decidida = NULL WHERE id = ?", r.id); throw e; } }
  Object.assign(r, { estado, por: i.user.id, motivo }); await i.message.edit(cartao(ctx, f, r)).catch((e) => { if (e.code !== 10008) throw e; });
  const chegou = membro && await ctx.dm(r.usuario, guild, { embeds: [ctx.embed(`${f?.nome ?? 'Formulário'} em ${guild.name}`, aprovou ? `✅ Sua resposta foi **aprovada**!${cargo ? ` Você recebeu o cargo **${escapeMarkdown(cargo.name)}**.` : ''}` : `Sua resposta foi **recusada**.${motivo ? `\n**Motivo:** ${escapeMarkdown(motivo)}` : ''}`, aprovou ? 'ok' : 'aviso')] }); if (!chegou) extra = membro ? '\n⚠️ Não consegui avisar: o privado da pessoa está fechado.' : '\n⚠️ A pessoa saiu do servidor.';
  await ctx.log(guild, `Formulário: resposta ${aprovou ? 'aprovada' : 'recusada'}`, `**${escapeMarkdown(f?.nome ?? '?')}**, nº ${r.id}\n**Pessoa:** <@${r.usuario}>\n**Por:** <@${i.user.id}>${motivo ? `\n**Motivo:** ${escapeMarkdown(motivo)}` : ''}`); return i.editReply(`${aprovou ? '✅ Aprovada.' : '✅ Recusada.'}${extra}`);
}

async function componente(i, ctx) {
  const [, acao, id, extra] = i.customId.split(':'); const { guild } = i;
  if (acao === 'abrir') { const f = ler(ctx, guild.id, id); const p = recusa(ctx, i, f); return p ? i.reply({ content: p, flags: 64 }) : i.showModal(janela(f)); } if (acao === 'enviar') return enviar(i, ctx, ler(ctx, guild.id, id), extra);
  if (['sim', 'nao', 'recusou'].includes(acao)) {
    if (!ctx.ehStaff(i.member)) return i.reply({ content: 'Só a equipe pode decidir.', flags: 64 }); const r = lerResposta(ctx, guild.id, id); if (r?.estado !== 'pendente') return i.reply({ content: 'Esta resposta já foi decidida ou apagada.', flags: 64 }); if (r.usuario === i.user.id && i.user.id !== guild.ownerId) return i.reply({ content: 'Outra pessoa da equipe precisa decidir a sua resposta.', flags: 64 });
    if (acao === 'nao') return i.showModal(new ModalBuilder().setCustomId(`fo:recusou:${r.id}`).setTitle('Recusar').addComponents(campo('v', 'Motivo (a pessoa recebe)', { max: 500, curto: false, obrigatorio: false }))); await i.deferReply({ flags: 64 }); return decidir(i, ctx, r, acao === 'sim' ? 'aprovada' : 'recusada', acao === 'sim' ? null : i.fields.getTextInputValue('v').trim() || null);
  }
  if (!i.memberPermissions.has(P.Administrator)) return i.reply({ content: 'Só administradores mexem nos formulários.', flags: 64 }); const f = ler(ctx, guild.id, id); if (!f) return i.reply({ content: 'Esse formulário não existe mais.', flags: 64 });
  if (acao === 'nova') return i.showModal(new ModalBuilder().setCustomId(`fo:criou:${f.id}`).setTitle('Nova pergunta').addComponents(campo('v', 'Pergunta', { max: 45, dica: 'Por que você quer entrar na equipe?' }), campo('tipo', 'Resposta: curta ou longa', { max: 10, valor: 'longa' }), campo('obrig', 'Obrigatória: sim ou não', { max: 5, valor: 'sim' })));
  if (acao === 'texto') return i.showModal(new ModalBuilder().setCustomId(`fo:textou:${f.id}`).setTitle('Nome e texto').addComponents(campo('v', 'Nome', { max: 45, valor: f.nome }), campo('texto', 'Texto acima do botão', { max: 1500, curto: false, obrigatorio: false, valor: f.texto })));
  await i.deferUpdate(); const v = i.isModalSubmit() ? i.fields.getTextInputValue('v').trim() : null; let aviso = null;
  try {
    if (acao === 'criou') { if (!v) throw new Error('Escreva a pergunta.'); if (/senha|password|\btoken\b|cart[aã]o de cr[eé]dito|\bcpf\b/i.test(v)) throw new Error('Não peça senha, token, cartão nem CPF: o Discord proíbe, e as respostas ficam guardadas.'); if (f.perguntas.length >= MAX_PERGUNTAS) throw new Error('O Discord aceita até 5 perguntas.'); salvar(ctx, f, { perguntas: [...f.perguntas, { t: v, longa: !/^c/i.test(i.fields.getTextInputValue('tipo').trim()), obrig: !/^n/i.test(i.fields.getTextInputValue('obrig').trim()) }], versao: f.versao + 1 }); }
    else if (acao === 'menos') salvar(ctx, f, { perguntas: f.perguntas.slice(0, -1), versao: f.versao + 1 }); else if (acao === 'textou') { salvar(ctx, f, { nome: v || f.nome, texto: i.fields.getTextInputValue('texto').trim() || null }); await refazer(ctx, guild, f); }
    else if (acao === 'canal') salvar(ctx, f, { canal: i.values[0] });
    else if (acao === 'cargo') { const r = i.values[0] && guild.roles.cache.get(i.values[0]); const p = r && problemaEquipe(ctx, guild, r, i.member, true); if (p) throw new Error(`Não posso usar esse cargo: ${p}.`); salvar(ctx, f, { cargo: r?.id ?? null }); }
    else if (acao === 'estado') { salvar(ctx, f, { aberto: !f.aberto }); await refazer(ctx, guild, f); }
    else if (acao === 'publicar') {
      const p = problemas(ctx, guild, f, i.member); if (p.length) throw new Error(p[0]); const c = guild.channels.cache.get(i.values[0]); if (!posso(c)) throw new Error(`Não consigo escrever em ${c}.`); if (c.id === f.canal) throw new Error('Esse é o canal das respostas. Escolha um que os membros vejam.');
      const velho = [f.painel_canal, f.painel_msg]; const m = await c.send(publico(ctx, { ...f, aberto: true })); salvar(ctx, f, { painel_canal: c.id, painel_msg: m.id, aberto: true }); await guild.channels.cache.get(velho[0])?.messages.delete(velho[1]).catch(() => {}); await ctx.log(guild, 'Formulário publicado', `**${escapeMarkdown(f.nome)}** em ${c}\n**Por:** <@${i.user.id}>`); aviso = `✅ Publicado: ${m.url}`;
    } else if (acao === 'apagar') return await i.editReply({ content: `Apagar **${escapeMarkdown(f.nome)}** e todas as respostas guardadas? As mensagens no canal da equipe ficam.`, embeds: [], components: [linha(botao(`apagou:${f.id}`, 'Apagar', B.Danger), botao(`volta:${f.id}`, 'Voltar'))] });
    else if (acao === 'apagou') { for (const r of ctx.db.all("SELECT canal, msg FROM formularios_respostas WHERE form = ? AND estado = 'pendente' LIMIT 50", f.id)) await guild.channels.cache.get(r.canal)?.messages.edit(r.msg, { components: [] }).catch(() => {}); ctx.db.transacao(() => { ctx.db.run('DELETE FROM formularios_respostas WHERE form = ?', f.id); ctx.db.run('DELETE FROM formularios WHERE id = ?', f.id); }); await guild.channels.cache.get(f.painel_canal)?.messages.delete(f.painel_msg).catch(() => {}); await ctx.log(guild, 'Formulário apagado', `**${escapeMarkdown(f.nome)}**\n**Por:** <@${i.user.id}>`); return await i.editReply({ content: '✅ Formulário apagado.', embeds: [], components: [] }); }
  } catch (e) { aviso = `⚠️ ${explicar(e)}`; }
  return i.editReply(painel(ctx, i, f, aviso));
}
async function comando(i, ctx) {
  const sub = i.options.getSubcommand(); const { guild } = i; const l = ctx.db.all("SELECT f.*, (SELECT COUNT(*) FROM formularios_respostas r WHERE r.form = f.id) AS t, (SELECT COUNT(*) FROM formularios_respostas r WHERE r.form = f.id AND estado = 'pendente') AS p FROM formularios f WHERE guild = ? ORDER BY id", guild.id);
  if (sub === 'lista') return i.editReply({ ...semPing, embeds: [ctx.embed('Formulários', l.map((f) => `**${f.id}.** ${escapeMarkdown(f.nome)} · ${f.painel_msg ? (f.aberto ? `aberto em <#${f.painel_canal}>` : 'fechado') : 'não publicado'}\n-# ${f.t} respostas${f.p ? `, ${f.p} esperando a equipe` : ''}`).join('\n') || 'Nenhum ainda. Crie com `/formulario criar`.')] });
  if (sub === 'criar') { if (l.length >= MAX) throw new Error(`O limite é de ${MAX} formulários. Apague algum antes.`); const id = Number(ctx.db.run("INSERT INTO formularios (guild, nome, perguntas, versao, aberto, autor, em) VALUES (?, ?, '[]', 1, 0, ?, ?)", guild.id, i.options.getString('nome').trim(), i.user.id, ctx.agora()).lastInsertRowid); return i.editReply(painel(ctx, i, ler(ctx, guild.id, id), 'Adicione as perguntas, escolha o canal da equipe e publique o botão.')); }
  const f = ler(ctx, guild.id, i.options.getInteger('numero')); if (!f) throw new Error('Não achei esse número. Veja em `/formulario lista`.'); if (sub === 'editar') return i.editReply(painel(ctx, i, f));
  const estado = i.options.getString('situacao'); const u = i.options.getUser('pessoa'); const r = ctx.db.all(`SELECT * FROM formularios_respostas WHERE form = ?${estado ? ' AND estado = ?' : ''}${u ? ' AND usuario = ?' : ''} ORDER BY id DESC LIMIT 25`, f.id, ...[estado, u?.id].filter(Boolean));
  return i.editReply({ ...semPing, embeds: [ctx.embed(`Respostas · ${f.nome}`, r.map((x) => `**${x.id}.** <@${x.usuario}> · ${SITUACAO[x.estado][0].toLowerCase()} · ${quando(x.em, 'R')}${x.msg ? ` · [abrir](https://discord.com/channels/${guild.id}/${x.canal}/${x.msg})` : ''}`).join('\n') || 'Nenhuma aqui.')] });
}

/** Apaga as respostas de alguém, a pedido da própria pessoa. */
async function esquecer(ctx, guild, uid) {
  for (const x of ctx.db.all('SELECT id FROM formularios_respostas WHERE guild = ? AND usuario = ?', guild.id, uid)) { const r = lerResposta(ctx, guild.id, x.id); r.estado = 'retirada'; r.motivo = null; const c = guild.channels.cache.get(r.canal); if (c && r.msg) await c.messages.edit(r.msg, cartao(ctx, ler(ctx, guild.id, r.form), r)).catch(() => {}); } // a mensagem pode já ter sido apagada
  return ctx.db.run('DELETE FROM formularios_respostas WHERE guild = ? AND usuario = ?', guild.id, uid).changes;
}
const oNumero = (o) => o.setName('numero').setDescription('Número que aparece na lista').setRequired(true).setMinValue(1);
module.exports = {
  nome: 'formularios', titulo: 'Formulários', prefixo: 'fo', descricao: 'Perguntas num botão, com as respostas num canal da equipe.', padrao: { espera: 7, guardar: 180 },
  campos: [{ chave: 'espera', nome: 'Dias para responder de novo', tipo: 'numero', min: 0, max: 365, dica: 'Depois de uma recusa.' }, { chave: 'guardar', nome: 'Dias guardando as respostas', tipo: 'numero', min: 7, max: 3650, dica: 'Só as já decididas. As mensagens no canal da equipe ficam.' }],
  esquema: `CREATE TABLE IF NOT EXISTS formularios (id INTEGER PRIMARY KEY AUTOINCREMENT, guild TEXT, nome TEXT, texto TEXT, perguntas TEXT, versao INTEGER, canal TEXT, cargo TEXT, painel_canal TEXT, painel_msg TEXT, aberto INTEGER, autor TEXT, em INTEGER);
CREATE TABLE IF NOT EXISTS formularios_respostas (id INTEGER PRIMARY KEY AUTOINCREMENT, form INTEGER, guild TEXT, usuario TEXT, respostas TEXT, estado TEXT, canal TEXT, msg TEXT, por TEXT, motivo TEXT, em INTEGER, decidida INTEGER);
CREATE INDEX IF NOT EXISTS formularios_quem ON formularios_respostas (form, usuario);`,
  comandos: [{ dados: new SlashCommandBuilder().setName('formulario').setDescription('Perguntas num botão, com as respostas num canal da equipe').addSubcommand((s) => s.setName('criar').setDescription('Cria um formulário e abre o painel dele').addStringOption((o) => o.setName('nome').setDescription('Como: Inscrição para a equipe').setRequired(true).setMaxLength(45)))
    .addSubcommand((s) => s.setName('editar').setDescription('Muda, publica, fecha ou apaga um formulário').addIntegerOption(oNumero)).addSubcommand((s) => s.setName('lista').setDescription('Mostra os formulários'))
    .addSubcommand((s) => s.setName('respostas').setDescription('Mostra quem respondeu').addIntegerOption(oNumero).addStringOption((o) => o.setName('situacao').setDescription('Sem escolher: todas').addChoices(...['pendente', 'aprovada', 'recusada'].map((value) => ({ value, name: SITUACAO[value][0] })))).addUserOption((o) => o.setName('pessoa').setDescription('Só desta pessoa'))), permissao: 'admin', executar: comando }],
  componente,
  tarefas: [{ cada: HORA, fn(ctx) { for (const { guild } of ctx.db.all('SELECT DISTINCT guild FROM formularios_respostas')) ctx.db.run("DELETE FROM formularios_respostas WHERE guild = ? AND estado <> 'pendente' AND decidida < ?", guild, ctx.agora() - ctx.cfg(guild, 'formularios').guardar * DIA); } }],
  preparar(ctx) { ctx.bus.on('idsTrocados', ({ guild, mapa }) => { const t = (x) => mapa.get(x) ?? x; for (const l of ctx.db.all('SELECT * FROM formularios WHERE guild = ?', guild.id)) { const f = abrir(l); salvar(ctx, f, { canal: t(f.canal), cargo: t(f.cargo), ...(mapa.has(f.painel_canal) && mapa.get(f.painel_canal) !== f.painel_canal ? { painel_canal: t(f.painel_canal), painel_msg: null } : {}) }); } }); },
  esquecer,
};
