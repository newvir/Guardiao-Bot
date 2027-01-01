// Anúncios, sugestões, mural de destaques e lembretes.
const fs = require('node:fs'); const path = require('node:path');
const {
  SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle: B, StringSelectMenuBuilder, ModalBuilder, TextInputBuilder, TextInputStyle,
  AttachmentBuilder, EmbedBuilder, ChannelType: C, PermissionFlagsBits: P, escapeMarkdown,
} = require('discord.js');
const { MIN, HORA, DIA, cortar, quando } = require('../nucleo/util');
const { lerQuando } = require('../nucleo/horario');
const { baixar } = require('../nucleo/cartao');

const linha = (...c) => new ActionRowBuilder().addComponents(...c);
const botao = (id, rotulo, estilo = B.Secondary) => new ButtonBuilder().setCustomId(`cm:${id}`).setLabel(rotulo).setStyle(estilo);
const semPing = { allowedMentions: { parse: [] } };
const campoTexto = (id, rotulo, { max, valor, dica, curto = false, obrigatorio = true }) => { const t = new TextInputBuilder().setCustomId(id).setLabel(rotulo).setStyle(curto ? TextInputStyle.Short : TextInputStyle.Paragraph).setMaxLength(max).setRequired(obrigatorio); if (valor) t.setValue(valor); if (dica) t.setPlaceholder(dica); return linha(t); };
const fuso = (ctx, gid) => ctx.cfg(gid, 'estatisticas').fuso;
const EXEMPLOS = 'Exemplos: `2h`, `18:30`, `amanhã 9h`, `25/12 18:00`.';
const DE_TEXTO = [C.GuildText, C.GuildAnnouncement];
const possoEscrever = (canal) => canal?.permissionsFor(canal.guild.members.me)?.has([P.ViewChannel, P.SendMessages, P.EmbedLinks]);

// ---------- anúncios ----------
const CORES = { azul: ['Azul', 0x5865f2], verde: ['Verde', 0x57f287], amarelo: ['Amarelo', 0xfee75c], vermelho: ['Vermelho', 0xed4245], rosa: ['Rosa', 0xeb459e], roxo: ['Roxo', 0x9b59b6], laranja: ['Laranja', 0xe67e22], branco: ['Branco', 0xf2f3f5] };
const rascunhos = new Map(); // id -> anúncio ainda não confirmado
const arqImagem = (ctx, id) => path.join(ctx.pasta, `anuncio-${id}`);
function guardar(ctx, r) { for (const [k, v] of rascunhos) if (v.ate < ctx.agora()) rascunhos.delete(k); while (rascunhos.size >= 100) rascunhos.delete(rascunhos.keys().next().value); const id = Math.random().toString(36).slice(2, 12); rascunhos.set(id, { ...r, ate: ctx.agora() + 14 * MIN }); return id; }
const pegar = (ctx, id, i) => { const r = rascunhos.get(id); return r && r.autor === i.user.id && r.guild === i.guildId && r.ate >= ctx.agora() ? r : null; };
const marcacao = (guild, id) => (!id ? '' : id === guild.id ? '@everyone' : `<@&${id}>`);
function mensagemAnuncio(guild, a, imagem) {
  const e = new EmbedBuilder().setColor(CORES[a.cor]?.[1] ?? CORES.azul[1]).setDescription(cortar(a.texto, 4000)); if (a.titulo) e.setTitle(cortar(a.titulo, 256));
  const files = []; if (imagem) { const nome = `anuncio.${a.ext}`; files.push(new AttachmentBuilder(imagem, { name: nome })); e.setImage(`attachment://${nome}`); }
  const components = a.link ? [linha(new ButtonBuilder().setStyle(B.Link).setLabel(cortar(a.rotulo || 'Abrir', 80)).setURL(a.link))] : [];
  return { content: marcacao(guild, a.marcar), embeds: [e], files, components, allowedMentions: a.marcar ? (a.marcar === guild.id ? { parse: ['everyone'] } : { roles: [a.marcar] }) : { parse: [] } };
}
const modalAnuncio = (id, r) => new ModalBuilder().setCustomId(`cm:an:${id}`).setTitle('Anúncio').addComponents(campoTexto('titulo', 'Título (pode ficar vazio)', { max: 200, curto: true, obrigatorio: false, valor: r.titulo }), campoTexto('texto', 'Texto', { max: 4000, valor: r.texto, dica: 'Aceita **negrito**, listas e links' }));
function previa(ctx, i, id, r) {
  const p = mensagemAnuncio(i.guild, r, r.imagem); const onde = r.numero ? `Mudar o anúncio nº ${r.numero}, em <#${r.canal}>.` : r.em ? `Vai para <#${r.canal}> em ${quando(r.em)}.` : `Vai para <#${r.canal}> agora.`;
  return { ...p, ...semPing, content: `**Prévia** · ${onde}${r.marcar ? ` Marca ${marcacao(i.guild, r.marcar)}.` : ''}\n-# Só você está vendo.`, attachments: [], components: [...p.components, linha(botao(`ok:${id}`, r.numero ? 'Salvar' : r.em ? 'Agendar' : 'Publicar', B.Success), botao(`ed:${id}`, 'Editar texto'), botao(`na:${id}`, 'Cancelar', B.Danger))] };
}
async function comandoAnuncio(i, ctx) {
  const sub = i.options.getSubcommand(); const gid = i.guildId; const erro = (content) => i.reply({ content: `⚠️ ${content}`, flags: 64 });
  if (sub === 'lista') {
    const l = ctx.db.all('SELECT * FROM comunidade_anuncios WHERE guild = ? ORDER BY id DESC LIMIT 20', gid);
    return i.reply({ flags: 64, ...semPing, embeds: [ctx.embed('Anúncios', l.map((a) => `**${a.id}.** ${escapeMarkdown(cortar(a.titulo || a.texto.replace(/\s+/g, ' '), 60))} · <#${a.canal}> · ${a.estado === 'agendado' ? `sai ${quando(a.em, 'R')}` : a.estado === 'falhou' ? '⚠️ não saiu' : `[publicado](https://discord.com/channels/${gid}/${a.canal}/${a.mensagem})`}`).join('\n') || 'Nenhum ainda. Crie com `/anuncio criar`.')] });
  }
  if (sub === 'cancelar') {
    const a = ctx.db.get("SELECT * FROM comunidade_anuncios WHERE guild = ? AND id = ? AND estado = 'agendado'", gid, i.options.getInteger('numero')); if (!a) return erro('Não achei um anúncio agendado com esse número. Veja em `/anuncio lista`.');
    ctx.db.run('DELETE FROM comunidade_anuncios WHERE id = ?', a.id); fs.rmSync(arqImagem(ctx, a.id), { force: true }); return i.reply({ content: `✅ Anúncio nº ${a.id} cancelado.`, flags: 64 });
  }
  if (sub === 'editar') {
    const a = ctx.db.get("SELECT * FROM comunidade_anuncios WHERE guild = ? AND id = ? AND estado <> 'falhou'", gid, i.options.getInteger('numero')); if (!a) return erro('Não achei esse anúncio. Veja os números em `/anuncio lista`.');
    const r = { ...a, numero: a.id, autor: i.user.id, guild: gid, cor: i.options.getString('cor') ?? a.cor }; const id = guardar(ctx, r); return i.showModal(modalAnuncio(id, r));
  }
  const canal = i.options.getChannel('canal') ?? i.channel; if (!DE_TEXTO.includes(canal.type)) return erro('Escolha um canal de texto ou de anúncios.'); if (!possoEscrever(canal)) return erro(`Não consigo escrever em ${canal}. Preciso de Ver canal, Enviar mensagens e Inserir links.`);
  const link = i.options.getString('link'); let url = null; if (link) { try { url = new URL(/^https?:\/\//i.test(link) ? link : `https://${link}`); } catch { /* cai no erro abaixo */ } if (!url || !url.hostname.includes('.')) return erro('O link do botão não é válido.'); }
  const txt = i.options.getString('quando'); const em = txt ? lerQuando(fuso(ctx, gid), txt, ctx.agora()) : null; if (txt && !em) return erro(`Não entendi o horário, ou ele já passou. ${EXEMPLOS}`); if (em && em - ctx.agora() > 366 * DIA) return erro('Agende para no máximo 1 ano.');
  const img = i.options.getAttachment('imagem'); const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' }[img?.contentType?.split(';')[0]]; if (img && (!ext || img.size > 8e6)) return erro('Use uma imagem PNG, JPG, GIF ou WEBP de até 8 MB.');
  const marcar = i.options.getRole('marcar')?.id ?? null; if (marcar && !canal.permissionsFor(i.guild.members.me).has(P.MentionEveryone) && !i.guild.roles.cache.get(marcar)?.mentionable) return erro('Não consigo marcar esse cargo. Me dê a permissão Mencionar @everyone.');
  const r = { autor: i.user.id, guild: gid, canal: canal.id, cor: i.options.getString('cor') ?? 'azul', marcar, em, link: url?.href ?? null, rotulo: i.options.getString('botao'), urlImagem: img?.url ?? null, ext: ext ?? null };
  return i.showModal(modalAnuncio(guardar(ctx, r), r));
}
async function publicarAnuncio(ctx, guild, a, imagem) {
  const canal = guild.channels.cache.get(a.canal); if (!possoEscrever(canal)) throw new Error('não consigo escrever no canal'); return canal.send(mensagemAnuncio(guild, a, imagem));
}
async function componenteAnuncio(i, ctx, acao, id) {
  const r = pegar(ctx, id, i); if (!r) return i.isFromMessage?.() || i.isMessageComponent() ? i.update({ content: 'Este rascunho expirou. Use o comando de novo.', embeds: [], components: [], attachments: [] }) : i.reply({ content: 'Este rascunho expirou.', flags: 64 });
  if (acao === 'na') { rascunhos.delete(id); return i.update({ content: 'Cancelado. Nada foi publicado.', embeds: [], components: [], attachments: [] }); }
  if (acao === 'ed') return i.showModal(modalAnuncio(id, r));
  if (acao === 'an') {
    if (i.isFromMessage()) await i.deferUpdate(); else await i.deferReply({ flags: 64 });
    r.titulo = i.fields.getTextInputValue('titulo').trim() || null; r.texto = i.fields.getTextInputValue('texto').trim(); if (!r.texto) throw new Error('Escreva o texto.');
    if (!r.imagem && r.urlImagem) r.imagem = await baixar(r.urlImagem).catch(() => { throw new Error('Não consegui baixar a imagem. Tente de novo.'); });
    if (!r.imagem && r.numero && r.ext) { try { r.imagem = fs.readFileSync(arqImagem(ctx, r.numero)); } catch { r.ext = null; } }
    return i.editReply(previa(ctx, i, id, r));
  }
  rascunhos.delete(id); await i.update({ content: 'Só um instante…', embeds: [], components: [], attachments: [] });
  if (r.numero) {
    const a = ctx.db.get('SELECT * FROM comunidade_anuncios WHERE id = ? AND guild = ?', r.numero, i.guildId); if (!a) throw new Error('Esse anúncio não existe mais.');
    if (a.estado === 'publicado') { const canal = i.guild.channels.cache.get(a.canal); if (!canal) throw new Error('O canal desse anúncio foi apagado.'); const { content, ...resto } = mensagemAnuncio(i.guild, r, r.imagem); void content; await canal.messages.edit(a.mensagem, { ...resto, ...semPing, attachments: [] }); }
    ctx.db.run('UPDATE comunidade_anuncios SET titulo = ?, texto = ?, cor = ? WHERE id = ?', r.titulo, r.texto, r.cor, a.id); return i.editReply(`✅ Anúncio nº ${a.id} atualizado.`);
  }
  if (r.em && r.em <= ctx.agora()) throw new Error('Esse horário já passou enquanto você revisava.');
  const msg = r.em ? null : await publicarAnuncio(ctx, i.guild, r, r.imagem);
  const n = Number(ctx.db.run('INSERT INTO comunidade_anuncios (guild, canal, mensagem, titulo, texto, cor, marcar, link, rotulo, ext, em, autor, estado) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', i.guildId, r.canal, msg?.id ?? null, r.titulo, r.texto, r.cor, r.marcar, r.link, r.rotulo ?? null, r.imagem ? r.ext : null, r.em ?? ctx.agora(), i.user.id, msg ? 'publicado' : 'agendado').lastInsertRowid);
  if (r.imagem) fs.writeFileSync(arqImagem(ctx, n), r.imagem);
  await ctx.log(i.guild, msg ? 'Anúncio publicado' : 'Anúncio agendado', `**Nº ${n}** em <#${r.canal}>${r.em ? `, para ${quando(r.em)}` : ''}\n**Por:** <@${i.user.id}>`);
  return i.editReply(msg ? `✅ Anúncio nº ${n} publicado: ${msg.url}` : `✅ Anúncio nº ${n} agendado para ${quando(r.em)}. Para desistir, use \`/anuncio cancelar\`.`);
}
async function soltarAnuncios(ctx) {
  for (const a of ctx.db.all("SELECT * FROM comunidade_anuncios WHERE estado = 'agendado' AND em <= ?", ctx.agora())) {
    const guild = ctx.client.guilds.cache.get(a.guild); if (!guild?.available || ctx.fechado?.(a.guild)) continue; // com o servidor fechado, ninguém veria
    if (ctx.agora() - a.em > DIA) { ctx.db.run("UPDATE comunidade_anuncios SET estado = 'falhou' WHERE id = ?", a.id); await ctx.alertar(guild, 'Anúncio agendado não saiu', `O anúncio nº ${a.id}, para <#${a.canal}>, era para ${quando(a.em)}, e o servidor estava fechado ou o bot, desligado. Já passou de um dia, então não publiquei. Crie de novo com \`/anuncio criar\`.`); continue; }
    // Marca antes de enviar: cair no meio pode perder um anúncio, mas nunca marca todo mundo duas vezes.
    ctx.db.run("UPDATE comunidade_anuncios SET estado = 'falhou' WHERE id = ?", a.id);
    try { let im = null; if (a.ext) { try { im = fs.readFileSync(arqImagem(ctx, a.id)); } catch { /* sem a imagem, vai só o texto */ } } const m = await publicarAnuncio(ctx, guild, a, im); ctx.db.run("UPDATE comunidade_anuncios SET estado = 'publicado', mensagem = ? WHERE id = ?", m.id, a.id); } catch (e) { await ctx.alertar(guild, 'Anúncio agendado não saiu', `O anúncio nº ${a.id}, para <#${a.canal}>, falhou: ${e.message}. Crie de novo com \`/anuncio criar\`.`); }
  }
}

// ---------- sugestões ----------
const SITUACAO = { aberta: ['🗳️ Em votação', 'info'], analise: ['🔎 Em análise', 'aviso'], aprovada: ['✅ Aprovada', 'ok'], recusada: ['❌ Recusada', 'grave'], feita: ['🎉 Feita', 'ok'] };
const lerSug = (ctx, gid, id) => ctx.db.get('SELECT * FROM comunidade_sugestoes WHERE guild = ? AND id = ?', gid, Number(id) || 0);
const votos = (ctx, id) => { const v = ctx.db.get('SELECT COALESCE(SUM(voto = 1), 0) AS s, COALESCE(SUM(voto = -1), 0) AS n FROM comunidade_votos WHERE sugestao = ?', id); return { ...v, pct: v.s + v.n ? Math.round((v.s * 100) / (v.s + v.n)) : null }; };
const podeResponder = (ctx, i) => ctx.ehStaff(i.member);
function telaSugestao(ctx, s) {
  const v = votos(ctx, s.id); const [nome, cor] = SITUACAO[s.estado]; const e = ctx.embed(`Sugestão nº ${s.id}`, s.texto, cor).addFields({ name: 'Situação', value: nome, inline: true }, { name: 'Votos', value: v.pct == null ? 'Nenhum ainda' : `👍 ${v.s} · 👎 ${v.n} (${v.pct}% a favor)`, inline: true }, { name: 'De', value: s.anonima ? 'Anônima' : `<@${s.autor}>`, inline: true });
  if (s.resposta) e.addFields({ name: 'Resposta da equipe', value: cortar(s.resposta, 1024) }); const aberta = ['aberta', 'analise'].includes(s.estado);
  return { ...semPing, embeds: [e], components: [linha(...(aberta ? [botao(`vt:1:${s.id}`, `Apoiar (${v.s})`, B.Success), botao(`vt:-1:${s.id}`, `Contra (${v.n})`, B.Danger)] : []), botao(`rs:${s.id}`, 'Responder (equipe)'))] };
}
async function atualizarSug(ctx, guild, id) { const s = lerSug(ctx, guild.id, id); const canal = guild.channels.cache.get(s?.canal); if (canal && s.mensagem) await canal.messages.edit(s.mensagem, telaSugestao(ctx, s)).catch((e) => { if (e.code !== 10008) throw e; }); }
const naEspera = new Map(); const timers = new Set();
// Muitos votos juntos viram uma edição só.
function atualizarDepois(ctx, guild, id) { if (naEspera.has(id)) return; naEspera.set(id, 1); const t = setTimeout(() => { naEspera.delete(id); timers.delete(t); if (!ctx.desligado) atualizarSug(ctx, guild, id).catch((e) => console.error(`[${guild.name}] sugestão: ${e.message}`)); }, espera.votos).unref(); timers.add(t); }
const espera = { votos: 1500 };
function abrirSugestao(i, ctx) {
  const c = ctx.cfg(i.guildId, 'comunidade'); const canal = i.guild.channels.cache.get(c.canalSugestoes);
  if (!canal) return i.reply({ content: 'As sugestões ainda não têm canal. Um administrador usa `/sugestao painel` no canal escolhido, e pronto.', flags: 64 });
  if (ctx.emQuarentena(i.guildId, i.user.id)) return i.reply({ content: 'Você está em quarentena. Aguarde a equipe.', flags: 64 });
  if (ctx.db.get('SELECT COUNT(*) AS n FROM comunidade_sugestoes WHERE guild = ? AND autor = ? AND em > ?', i.guildId, i.user.id, ctx.agora() - HORA).n >= 3) return i.reply({ content: 'Você já mandou 3 sugestões na última hora. Volte daqui a pouco.', flags: 64 });
  return i.showModal(new ModalBuilder().setCustomId('cm:sg').setTitle('Nova sugestão').addComponents(campoTexto('texto', 'Qual é a sua ideia?', { max: 1500, dica: 'Conte o que mudaria e por quê' })));
}
async function receberSugestao(i, ctx) {
  await i.deferReply({ flags: 64 }); const c = ctx.cfg(i.guildId, 'comunidade'); const canal = i.guild.channels.cache.get(c.canalSugestoes); if (!possoEscrever(canal)) throw new Error('Não consigo escrever no canal de sugestões. Avise a equipe.');
  const texto = i.fields.getTextInputValue('texto').trim(); if (texto.length < 8) throw new Error('Explique um pouco mais a sua ideia.');
  const p = await ctx.textoBarrado?.(i.guild, i.member, texto); if (p) throw new Error(`Não posso publicar isso: ${p}.`);
  if (ctx.db.get('SELECT COUNT(*) AS n FROM comunidade_sugestoes WHERE guild = ? AND autor = ? AND em > ?', i.guildId, i.user.id, ctx.agora() - HORA).n >= 3) throw new Error('Você já mandou 3 sugestões na última hora.');
  const id = Number(ctx.db.run("INSERT INTO comunidade_sugestoes (guild, canal, autor, texto, estado, anonima, em) VALUES (?, ?, ?, ?, 'aberta', ?, ?)", i.guildId, canal.id, i.user.id, texto, c.sugestaoAnonima ? 1 : 0, ctx.agora()).lastInsertRowid);
  let msg; try { msg = await canal.send(telaSugestao(ctx, lerSug(ctx, i.guildId, id))); } catch (e) { ctx.db.run('DELETE FROM comunidade_sugestoes WHERE id = ?', id); throw e; }
  ctx.db.run('UPDATE comunidade_sugestoes SET mensagem = ? WHERE id = ?', msg.id, id);
  if (c.sugestaoTopico) await msg.startThread({ name: cortar(`Sugestão ${id}: ${texto.replace(/\s+/g, ' ')}`, 90), autoArchiveDuration: 4320 }).catch((e) => console.error(`[${i.guild.name}] tópico da sugestão: ${e.message}`));
  return i.editReply(`✅ Sugestão nº ${id} publicada: ${msg.url}`);
}
async function votar(i, ctx, voto, id) {
  const s = lerSug(ctx, i.guildId, id); if (!s || !['aberta', 'analise'].includes(s.estado)) return i.reply({ content: 'Essa votação já acabou.', flags: 64 });
  if (s.autor === i.user.id) return i.reply({ content: 'Você não pode votar na sua própria sugestão.', flags: 64 }); if (ctx.emQuarentena(i.guildId, i.user.id)) return i.reply({ content: 'Você está em quarentena.', flags: 64 });
  const antes = ctx.db.get('SELECT voto FROM comunidade_votos WHERE sugestao = ? AND usuario = ?', s.id, i.user.id)?.voto; const v = Number(voto) === 1 ? 1 : -1;
  if (antes === v) ctx.db.run('DELETE FROM comunidade_votos WHERE sugestao = ? AND usuario = ?', s.id, i.user.id); else ctx.db.run('INSERT OR REPLACE INTO comunidade_votos VALUES (?, ?, ?)', s.id, i.user.id, v);
  await i.reply({ content: antes === v ? 'Tirei o seu voto.' : `${v === 1 ? '👍 Você apoiou' : '👎 Você votou contra'}. Clique de novo para tirar o voto.`, flags: 64 }); atualizarDepois(ctx, i.guild, s.id);
}
async function responderSug(i, ctx, acao, id, estado) {
  if (!podeResponder(ctx, i)) return i.reply({ content: 'Só a equipe pode usar isso.', flags: 64 }); const s = lerSug(ctx, i.guildId, id); if (!s) return i.reply({ content: 'Essa sugestão não existe mais.', flags: 64 });
  if (acao === 'rs') return i.reply({ flags: 64, content: `Sugestão nº ${s.id}: o que ela vira?`, components: [linha(new StringSelectMenuBuilder().setCustomId(`cm:rm:${s.id}`).setPlaceholder('Escolha a situação').addOptions(Object.entries(SITUACAO).map(([value, [label]]) => ({ value, label, default: value === s.estado }))))] });
  if (acao === 'rm') return i.showModal(new ModalBuilder().setCustomId(`cm:rf:${s.id}:${i.values[0]}`).setTitle(SITUACAO[i.values[0]][0]).addComponents(campoTexto('resposta', 'Resposta (pode ficar vazia)', { max: 1000, obrigatorio: false, valor: s.resposta })));
  if (!SITUACAO[estado]) return undefined; if (i.isFromMessage()) await i.deferUpdate(); else await i.deferReply({ flags: 64 });
  const resposta = i.fields.getTextInputValue('resposta').trim() || null; ctx.db.run('UPDATE comunidade_sugestoes SET estado = ?, resposta = ? WHERE id = ?', estado, resposta, s.id); await atualizarSug(ctx, i.guild, s.id);
  await ctx.log(i.guild, `Sugestão nº ${s.id}: ${SITUACAO[estado][0]}`, `**Por:** <@${i.user.id}>${resposta ? `\n**Resposta:** ${resposta}` : ''}`);
  if (ctx.cfg(i.guildId, 'comunidade').sugestaoAvisar && estado !== s.estado && estado !== 'aberta') await ctx.dm(s.autor, i.guild, { embeds: [ctx.embed(`Sua sugestão em ${i.guild.name}`, `> ${cortar(s.texto.replace(/\s+/g, ' '), 300)}\n\n**${SITUACAO[estado][0]}**${resposta ? `\n${resposta}` : ''}`, SITUACAO[estado][1])] });
  return i.editReply({ content: `✅ Sugestão nº ${s.id}: ${SITUACAO[estado][0]}.`, components: [] });
}
async function comandoSugestao(i, ctx) {
  const sub = i.options.getSubcommand(); if (sub === 'enviar') return abrirSugestao(i, ctx); await i.deferReply({ flags: 64 });
  if (sub === 'painel') {
    if (!i.memberPermissions.has(P.Administrator)) throw new Error('Só administradores publicam o painel.'); if (!possoEscrever(i.channel)) throw new Error('Não consigo escrever neste canal.');
    await ctx.painelSugestoes(i.channel); if (!i.guild.channels.cache.has(ctx.cfg(i.guildId, 'comunidade').canalSugestoes)) { ctx.salvarCfg(i.guildId, 'comunidade', { canalSugestoes: i.channelId }); return i.editReply('✅ Painel publicado. As sugestões também vão sair neste canal. Para trocar: `/config` > **Comunidade**.'); } return i.editReply('✅ Painel publicado.');
  }
  const ver = i.options.getString('ver') ?? 'aberta'; const canal = i.guild.channels.cache.get(ctx.cfg(i.guildId, 'comunidade').canalSugestoes); if (canal && !canal.permissionsFor(i.member)?.has(P.ViewChannel)) throw new Error('Você não vê o canal de sugestões.');
  const l = ctx.db.all('SELECT s.*, COALESCE((SELECT SUM(voto) FROM comunidade_votos v WHERE v.sugestao = s.id), 0) AS saldo FROM comunidade_sugestoes s WHERE guild = ? AND estado = ? ORDER BY saldo DESC, id DESC LIMIT 15', i.guildId, ver);
  return i.editReply({ embeds: [ctx.embed(`Sugestões · ${SITUACAO[ver][0]}`, l.map((s) => `**${s.saldo > 0 ? '+' : ''}${s.saldo}** · [nº ${s.id}](https://discord.com/channels/${s.guild}/${s.canal}/${s.mensagem}) ${escapeMarkdown(cortar(s.texto.replace(/\s+/g, ' '), 120))}`).join('\n') || 'Nenhuma aqui.')] });
}

// ---------- mural de destaques ----------
const mesmoEmoji = (r, alvo) => (r.emoji.id ? alvo.includes(r.emoji.id) : r.emoji.name.replace(/\ufe0f/g, '') === alvo.replace(/\ufe0f/g, ''));
const filaMural = new Map(); // uma reação de cada vez por mensagem: duas juntas postariam duas vezes
const publicoVe = (ctx, canal) => { const r = canal.guild.roles.cache.get(ctx.verif(canal.guild.id)?.verificadoId) ?? canal.guild.roles.everyone; return Boolean(canal.permissionsFor(r)?.has(P.ViewChannel)); };
async function conferirDestaque(ctx, reacao) {
  let m = reacao.message; const { guild } = m; if (!guild) return; const c = ctx.cfg(guild.id, 'comunidade'); const mural = guild.channels.cache.get(c.canalDestaques); if (!mural || !mesmoEmoji(reacao, c.emojiDestaques) || m.channelId === mural.id) return;
  if (m.partial) m = await m.fetch(); if (reacao.partial) await reacao.fetch(); const canal = m.channel; const base = canal.isThread() ? canal.parent : canal;
  // Conversa privada ou +18 não pode vazar para um mural que mais gente vê.
  if (!base || !possoEscrever(mural) || (base.nsfw && !mural.nsfw) || (!publicoVe(ctx, base) && publicoVe(ctx, mural)) || (canal.type === C.PrivateThread) || m.system || m.author?.id === ctx.client.user.id) return;
  const quem = await reacao.users.fetch({ limit: 100 }).catch(() => null); const n = Math.max(0, (quem && quem.size < 100 ? quem.filter((u) => !u.bot && u.id !== m.author.id).size : reacao.count ?? 0));
  const ja = ctx.db.get('SELECT * FROM comunidade_destaques WHERE mensagem = ?', m.id); if (!ja && n < c.qtdDestaques) return;
  const img = [...m.attachments.values()].find((a) => a.contentType?.startsWith('image/')) ?? m.embeds.map((e) => e.image ?? (e.data?.type === 'image' ? e.thumbnail : null)).find(Boolean);
  const e = new EmbedBuilder().setColor(0xfee75c).setAuthor({ name: cortar(m.member?.displayName ?? m.author.displayName, 256), iconURL: m.author.displayAvatarURL() }).setTimestamp(m.createdTimestamp).setDescription(cortar(m.content, 3500) || (img ? null : '[sem texto]')); if (img?.url) e.setImage(img.url);
  const payload = { ...semPing, content: `${c.emojiDestaques} **${n}** · <#${canal.id}>`, embeds: [e], components: [linha(new ButtonBuilder().setStyle(B.Link).setLabel('Ver mensagem').setURL(m.url))] };
  if (ja) { if (ja.qtd !== n) { ctx.db.run('UPDATE comunidade_destaques SET qtd = ? WHERE mensagem = ?', n, m.id); await guild.channels.cache.get(ja.canal)?.messages.edit(ja.post, payload).catch((x) => { if (x.code !== 10008) throw x; }); } return; }
  const post = await mural.send(payload); ctx.db.run('INSERT INTO comunidade_destaques VALUES (?, ?, ?, ?, ?)', m.id, guild.id, mural.id, post.id, n);
}
function aoReagir(ctx, reacao) { const k = reacao.message.id; const p = (filaMural.get(k) ?? Promise.resolve()).catch(() => {}).then(() => conferirDestaque(ctx, reacao)); filaMural.set(k, p); const fim = () => { if (filaMural.get(k) === p) filaMural.delete(k); }; p.then(fim, fim); return p; }
async function comandoDestaques(i, ctx) {
  const sub = i.options.getSubcommand(); if (sub === 'desligar') { ctx.salvarCfg(i.guildId, 'comunidade', { canalDestaques: null }); return i.editReply('✅ Mural desligado. O que já foi publicado continua lá.'); }
  const c = ctx.cfg(i.guildId, 'comunidade'); const canal = i.options.getChannel('canal'); const txt = i.options.getString('emoji')?.trim(); if (!possoEscrever(canal)) throw new Error(`Não consigo escrever em ${canal}.`);
  if (txt && !/^(<a?:\w+:\d+>|\p{Extended_Pictographic}(\ufe0f|\u200d|\p{Extended_Pictographic}|\p{Emoji_Modifier})*)$/u.test(txt)) throw new Error('Escolha um emoji só, como ⭐.'); const id = /:(\d+)>$/.exec(txt ?? '')?.[1]; if (id && !i.guild.emojis.cache.has(id)) throw new Error('Use um emoji comum ou deste servidor.');
  const n = ctx.salvarCfg(i.guildId, 'comunidade', { canalDestaques: canal.id, qtdDestaques: i.options.getInteger('quantidade') ?? c.qtdDestaques, emojiDestaques: txt ?? c.emojiDestaques });
  return i.editReply(`✅ Mensagens com **${n.qtdDestaques}** ${n.emojiDestaques} ou mais vão para ${canal}. A reação do próprio autor não conta. Canais privados ficam de fora.`);
}

// ---------- lembretes ----------
const REPETE = { nao: ['Uma vez', 0], dia: ['Todo dia', DIA], semana: ['Toda semana', 7 * DIA] };
async function comandoLembrete(i, ctx) {
  const sub = i.options.getSubcommand(); const meus = ctx.db.all('SELECT * FROM comunidade_lembretes WHERE guild = ? AND usuario = ? ORDER BY em', i.guildId, i.user.id);
  if (sub === 'lista') return i.editReply({ embeds: [ctx.embed('Seus lembretes', meus.map((l) => `**${l.id}.** ${quando(l.em, 'f')} (${quando(l.em, 'R')})${l.repete !== 'nao' ? ` · ${REPETE[l.repete][0].toLowerCase()}` : ''}\n${escapeMarkdown(cortar(l.texto.replace(/\s+/g, ' '), 150))}`).join('\n') || 'Nenhum. Crie com `/lembrete criar`.')] });
  if (sub === 'apagar') { const r = ctx.db.run('DELETE FROM comunidade_lembretes WHERE id = ? AND guild = ? AND usuario = ?', i.options.getInteger('numero'), i.guildId, i.user.id); return i.editReply(r.changes ? '✅ Lembrete apagado.' : 'Não achei um lembrete seu com esse número. Veja em `/lembrete lista`.'); }
  if (meus.length >= 20) throw new Error('Você já tem 20 lembretes. Apague algum antes.');
  const em = lerQuando(fuso(ctx, i.guildId), i.options.getString('quando'), ctx.agora()); if (!em) throw new Error(`Não entendi o horário, ou ele já passou. ${EXEMPLOS}`); if (em - ctx.agora() > 366 * DIA) throw new Error('O máximo é 1 ano.');
  const aqui = i.options.getBoolean('neste_canal') ?? false; const texto = i.options.getString('texto').trim(); if (!texto) throw new Error('Escreva do que lembrar.'); const repete = i.options.getString('repetir') ?? 'nao';
  if (aqui) { if (!i.channel.permissionsFor(i.member)?.has(i.channel.isThread() ? P.SendMessagesInThreads : P.SendMessages) || !possoEscrever(i.channel)) throw new Error('Nós dois precisamos poder escrever neste canal.'); if (!ctx.ehStaff(i.member) && meus.filter((l) => l.canal).length >= 3) throw new Error('Você pode ter até 3 lembretes em canais. Os outros vão por mensagem privada.'); const p = await ctx.textoBarrado?.(i.guild, i.member, texto); if (p) throw new Error(`Não posso publicar isso: ${p}.`); }
  ctx.db.run('INSERT INTO comunidade_lembretes (guild, usuario, canal, texto, em, repete) VALUES (?, ?, ?, ?, ?, ?)', i.guildId, i.user.id, aqui ? i.channelId : null, texto, em, repete);
  return i.editReply(`⏰ Combinado! Vou te lembrar ${quando(em, 'R')}, ${quando(em)}, ${aqui ? 'neste canal' : 'por mensagem privada'}.${repete === 'nao' ? '' : ` ${REPETE[repete][0]}.`}`);
}
async function soltarLembretes(ctx) {
  for (const l of ctx.db.all('SELECT * FROM comunidade_lembretes WHERE em <= ? LIMIT 200', ctx.agora())) {
    const guild = ctx.client.guilds.cache.get(l.guild); if (guild && !guild.available) continue; let m = null; if (guild) try { m = await ctx.buscarMembro(guild, l.usuario); } catch { continue; } /* rede fora: o lembrete espera a próxima volta */ const passo = REPETE[l.repete]?.[1];
    if (passo && guild) { let em = l.em; while (em <= ctx.agora()) em += passo; ctx.db.run('UPDATE comunidade_lembretes SET em = ? WHERE id = ?', em, l.id); } else ctx.db.run('DELETE FROM comunidade_lembretes WHERE id = ?', l.id);
    if (!guild) continue; if (!m) { ctx.db.run('DELETE FROM comunidade_lembretes WHERE id = ?', l.id); continue; }
    const embeds = [ctx.embed('⏰ Lembrete', l.texto)]; const canal = l.canal && guild.channels.cache.get(l.canal);
    // Direto, sem ctx.dm: aquele caminho copia a mensagem para a equipe, e lembrete é particular.
    try { if (canal && !m.isCommunicationDisabled() && canal.permissionsFor(m)?.has([P.ViewChannel, canal.isThread() ? P.SendMessagesInThreads : P.SendMessages]) && !ctx.emQuarentena(guild.id, m.id)) await canal.send({ content: `<@${m.id}>`, embeds, allowedMentions: { users: [m.id] } }); else await m.user.send({ embeds }); } catch (e) { console.error(`[${guild.name}] lembrete: ${e.message}`); if (passo && e.code === 50007) ctx.db.run('DELETE FROM comunidade_lembretes WHERE id = ?', l.id); }
  }
}

const cmd = (nome, desc) => new SlashCommandBuilder().setName(nome).setDescription(desc);
const oCor = (o) => o.setName('cor').setDescription('Cor da barra').addChoices(...Object.entries(CORES).map(([value, [name]]) => ({ name, value })));
const oNumero = (o) => o.setName('numero').setDescription('Número').setRequired(true).setMinValue(1);
module.exports = {
  nome: 'comunidade', titulo: 'Comunidade', prefixo: 'cm', descricao: 'Anúncios, sugestões, mural de destaques e lembretes.',
  padrao: { canalSugestoes: null, sugestaoTopico: false, sugestaoAnonima: false, sugestaoAvisar: true, canalDestaques: null, qtdDestaques: 3, emojiDestaques: '⭐' },
  campos: [
    { chave: 'canalSugestoes', nome: 'Canal de sugestões', tipo: 'canal' }, { chave: 'sugestaoTopico', nome: 'Abrir tópico em cada sugestão', tipo: 'bool' },
    { chave: 'sugestaoAnonima', nome: 'Esconder quem sugeriu', tipo: 'bool', dica: 'O nome não aparece na mensagem. Vale para as próximas.' }, { chave: 'sugestaoAvisar', nome: 'Avisar quem sugeriu', tipo: 'bool', dica: 'Mensagem privada quando a equipe responde.' },
    { chave: 'canalDestaques', nome: 'Mural de destaques', tipo: 'canal', dica: 'Mensagens com muitas reações aparecem aqui.' }, { chave: 'qtdDestaques', nome: 'Reações para ir ao mural', tipo: 'numero', min: 1, max: 100 },
  ],
  esquema: `
CREATE TABLE IF NOT EXISTS comunidade_anuncios (id INTEGER PRIMARY KEY AUTOINCREMENT, guild TEXT, canal TEXT, mensagem TEXT, titulo TEXT, texto TEXT, cor TEXT, marcar TEXT, link TEXT, rotulo TEXT, ext TEXT, em INTEGER, autor TEXT, estado TEXT);
CREATE TABLE IF NOT EXISTS comunidade_sugestoes (id INTEGER PRIMARY KEY AUTOINCREMENT, guild TEXT, canal TEXT, mensagem TEXT, autor TEXT, texto TEXT, estado TEXT, resposta TEXT, anonima INTEGER DEFAULT 0, em INTEGER);
CREATE INDEX IF NOT EXISTS comunidade_sugestoes_i ON comunidade_sugestoes (guild, estado);
CREATE TABLE IF NOT EXISTS comunidade_votos (sugestao INTEGER, usuario TEXT, voto INTEGER, PRIMARY KEY (sugestao, usuario));
CREATE TABLE IF NOT EXISTS comunidade_destaques (mensagem TEXT PRIMARY KEY, guild TEXT, canal TEXT, post TEXT, qtd INTEGER);
CREATE TABLE IF NOT EXISTS comunidade_lembretes (id INTEGER PRIMARY KEY AUTOINCREMENT, guild TEXT, usuario TEXT, canal TEXT, texto TEXT, em INTEGER, repete TEXT);`,
  comandos: [
    { dados: cmd('anuncio', 'Publica um aviso bonito, na hora ou agendado')
      .addSubcommand((s) => s.setName('criar').setDescription('Escreve, mostra a prévia e publica').addChannelOption((o) => o.setName('canal').setDescription('Sem escolher: este canal').addChannelTypes(...DE_TEXTO)).addStringOption((o) => o.setName('quando').setDescription('Para agendar: 2h, 18:30, amanhã 9h, 25/12 18:00').setMaxLength(30)).addStringOption(oCor).addAttachmentOption((o) => o.setName('imagem').setDescription('PNG, JPG, GIF ou WEBP de até 8 MB'))
        .addRoleOption((o) => o.setName('marcar').setDescription('Cargo para marcar')).addStringOption((o) => o.setName('link').setDescription('Endereço de um botão no fim').setMaxLength(500)).addStringOption((o) => o.setName('botao').setDescription('O que o botão diz. Sem escolher: Abrir').setMaxLength(80)))
      .addSubcommand((s) => s.setName('editar').setDescription('Muda o texto de um anúncio').addIntegerOption(oNumero).addStringOption(oCor))
      .addSubcommand((s) => s.setName('lista').setDescription('Mostra os publicados e os agendados')).addSubcommand((s) => s.setName('cancelar').setDescription('Desiste de um anúncio agendado').addIntegerOption(oNumero)), permissao: 'admin', semDefer: true, executar: comandoAnuncio },
    { dados: cmd('sugestao', 'Ideias dos membros, com votação')
      .addSubcommand((s) => s.setName('enviar').setDescription('Manda uma ideia para votação')).addSubcommand((s) => s.setName('lista').setDescription('Mostra as mais votadas').addStringOption((o) => o.setName('ver').setDescription('Sem escolher: em votação').addChoices(...Object.entries(SITUACAO).map(([value, [n]]) => ({ value, name: n })))))
      .addSubcommand((s) => s.setName('painel').setDescription('Administradores: publica aqui um botão para mandar sugestões')), permissao: 'todos', semDefer: true, executar: comandoSugestao },
    { dados: cmd('destaques', 'Mural com as mensagens que mais receberam reações')
      .addSubcommand((s) => s.setName('configurar').setDescription('Liga o mural ou muda as regras').addChannelOption((o) => o.setName('canal').setDescription('Onde publicar').setRequired(true).addChannelTypes(...DE_TEXTO)).addIntegerOption((o) => o.setName('quantidade').setDescription('Quantas reações').setMinValue(1).setMaxValue(100)).addStringOption((o) => o.setName('emoji').setDescription('Sem escolher: ⭐').setMaxLength(60)))
      .addSubcommand((s) => s.setName('desligar').setDescription('Para de publicar')), permissao: 'admin', executar: comandoDestaques },
    { dados: cmd('lembrete', 'O bot te lembra de alguma coisa')
      .addSubcommand((s) => s.setName('criar').setDescription('Marca um lembrete').addStringOption((o) => o.setName('quando').setDescription('2h, 18:30, amanhã 9h, 25/12 18:00').setRequired(true).setMaxLength(30)).addStringOption((o) => o.setName('texto').setDescription('Do que lembrar').setRequired(true).setMaxLength(1000)).addStringOption((o) => o.setName('repetir').setDescription('Sem escolher: uma vez').addChoices(...Object.entries(REPETE).map(([value, [name]]) => ({ name, value })))).addBooleanOption((o) => o.setName('neste_canal').setDescription('Avisar aqui em vez de no privado')))
      .addSubcommand((s) => s.setName('lista').setDescription('Mostra os seus')).addSubcommand((s) => s.setName('apagar').setDescription('Apaga um lembrete seu').addIntegerOption(oNumero)), permissao: 'todos', executar: comandoLembrete },
  ],
  componente(i, ctx) {
    const [, acao, a, b] = i.customId.split(':');
    if (['an', 'ok', 'ed', 'na'].includes(acao)) return i.memberPermissions.has(P.Administrator) ? componenteAnuncio(i, ctx, acao, a) : i.reply({ content: 'Só administradores.', flags: 64 });
    if (acao === 'sn') return abrirSugestao(i, ctx); if (acao === 'sg') return receberSugestao(i, ctx); if (acao === 'vt') return votar(i, ctx, a, b);
    return ['rs', 'rm', 'rf'].includes(acao) ? responderSug(i, ctx, acao, a, b) : undefined;
  },
  eventos: {
    messageReactionAdd: aoReagir, messageReactionRemove: aoReagir,
    async messageDelete(ctx, m) { const d = m.guildId && ctx.db.get('SELECT * FROM comunidade_destaques WHERE mensagem = ?', m.id); if (!d) return; ctx.db.run('DELETE FROM comunidade_destaques WHERE mensagem = ?', m.id); await ctx.client.guilds.cache.get(d.guild)?.channels.cache.get(d.canal)?.messages.delete(d.post).catch(() => {}); },
  },
  tarefas: [{ cada: 20_000, async fn(ctx) { await soltarAnuncios(ctx); await soltarLembretes(ctx); } },
    { cada: DIA / 2, fn(ctx) { for (const a of ctx.db.all("SELECT id FROM comunidade_anuncios WHERE estado <> 'agendado' AND em < ?", ctx.agora() - 90 * DIA)) { ctx.db.run('DELETE FROM comunidade_anuncios WHERE id = ?', a.id); fs.rmSync(arqImagem(ctx, a.id), { force: true }); } } }],
  preparar(ctx) {
    ctx.painelSugestoes = (canal) => canal.send({ embeds: [ctx.embed('Tem uma ideia?', 'Clique no botão e conte para a gente. Todo mundo pode votar.')], components: [linha(botao('sn', 'Mandar sugestão', B.Primary))] });
    // Publica e guarda como anúncio, para a equipe poder mudar depois com /anuncio editar.
    ctx.anuncioDoBot = async (guild, a) => { const m = await publicarAnuncio(ctx, guild, a, null); return Number(ctx.db.run("INSERT INTO comunidade_anuncios (guild, canal, mensagem, titulo, texto, cor, em, autor, estado) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'publicado')", guild.id, a.canal, m.id, a.titulo, a.texto, a.cor, ctx.agora(), a.autor).lastInsertRowid); };
    rascunhos.clear(); naEspera.clear();
    ctx.bus.on('idsTrocados', ({ guild, mapa }) => {
      const t = (x) => mapa.get(x) ?? x; const c = ctx.cfg(guild.id, 'comunidade'); if (mapa.has(c.canalSugestoes) || mapa.has(c.canalDestaques)) ctx.salvarCfg(guild.id, 'comunidade', { canalSugestoes: t(c.canalSugestoes), canalDestaques: t(c.canalDestaques) });
      for (const [de, para] of mapa) { for (const tab of ['anuncios', 'sugestoes', 'lembretes']) ctx.db.run(`UPDATE comunidade_${tab} SET canal = ? WHERE guild = ? AND canal = ?`, para, guild.id, de); ctx.db.run('UPDATE comunidade_anuncios SET marcar = ? WHERE guild = ? AND marcar = ?', para, guild.id, de); }
    });
  },
  aoDesligar() { for (const t of timers) clearTimeout(t); timers.clear(); },
  espera, soltarAnuncios, soltarLembretes, atualizarSug,
};
