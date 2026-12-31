// Conversa entre membros e staff por DM do bot. Cada pessoa tem um tópico num fórum privado.
const {
  SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, ModalBuilder, TextInputBuilder, TextInputStyle,
  AttachmentBuilder, ChannelType, MessageType, OverwriteType, PermissionFlagsBits: P,
} = require('discord.js');
const { MIN, HORA, DIA, cortar, lerDuracao, textoDuracao, quando } = require('../nucleo/util');

const ANEXO_MAX = 9 * 1024 * 1024;
const PUNICOES = ['aviso', 'timeout', 'kick', 'ban', 'softban', 'quarentena'];
const ETIQUETAS = ['Aberto', 'Fechado', 'Apelação', 'Bloqueado'];
const LINHA_CASO = (ctx, c) => `\`#${c.numero}\` ${ctx.NOME_TIPO[c.tipo] ?? c.tipo} ${quando(c.criado_em, 'R')}: ${cortar(c.motivo, 120)}`;

const linha = (...c) => new ActionRowBuilder().addComponents(...c);
const botao = (id, rotulo, estilo = ButtonStyle.Secondary) => new ButtonBuilder().setCustomId(id).setLabel(rotulo).setStyle(estilo);
const escapar = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ehCdn = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && ['cdn.discordapp.com', 'media.discordapp.net'].includes(x.hostname); } catch { return false; } };

// ---- estado em memória, um por bot ----
const estados = new WeakMap();
const est = (ctx) => {
  if (!estados.has(ctx)) estados.set(ctx, { filas: new Map(), ritmo: new Map(), espera: new Map(), criando: new Map(), abertos: new Map(), falhas: new Map() });
  return estados.get(ctx);
};
// Uma coisa por vez por pessoa: duas mensagens rápidas não criam dois tópicos nem trocam de ordem.
function emFila(ctx, guildId, uid, fn) {
  const { filas } = est(ctx); const k = `${guildId}:${uid}`;
  const p = (filas.get(k) ?? Promise.resolve()).then(fn);
  const fim = p.catch(() => {});
  filas.set(k, fim);
  fim.then(() => { if (filas.get(k) === fim) filas.delete(k); });
  return p;
}
const emSegundo = (p) => p.catch((e) => console.error('[atendimento]', e.message));

// ---- convite de apelação ----
function lerConvite(txt) {
  const m = /^(?:https?:\/\/)?(?:www\.)?discord(?:\.gg|(?:app)?\.com\/invite)\/([\w-]{2,32})\/?$/i.exec(String(txt ?? '').trim());
  return m ? `https://discord.gg/${m[1]}` : null;
}

// ---- banco ----
const conversa = (ctx, g, u) => ctx.db.get('SELECT * FROM atendimento_conversas WHERE guild = ? AND usuario = ?', g, u);
const porTopico = (ctx, id) => ctx.db.get('SELECT * FROM atendimento_conversas WHERE topico = ?', id);
function mudarConversa(ctx, g, u, dados) {
  ctx.db.run("INSERT INTO atendimento_conversas (guild, usuario, estado, criado_em, atualizado_em) VALUES (?, ?, 'registro', ?, ?) ON CONFLICT DO NOTHING", g, u, ctx.agora(), ctx.agora());
  const ch = Object.keys(dados);
  ctx.db.run(`UPDATE atendimento_conversas SET ${[...ch, 'atualizado_em'].map((k) => `${k} = ?`).join(', ')} WHERE guild = ? AND usuario = ?`, ...ch.map((k) => dados[k]), ctx.agora(), g, u);
  return conversa(ctx, g, u);
}
function guardar(ctx, g, u, d) {
  return Number(ctx.db.run('INSERT INTO atendimento_mensagens (guild, usuario, direcao, autor, autor_nome, conteudo, anexos, msg_dm, msg_topico, criado_em, postada) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    g, u, d.direcao, d.autor ?? null, d.autorNome ?? null, d.conteudo ?? '', JSON.stringify(d.anexos ?? []), d.dm ?? null, d.topico ?? null, ctx.agora(), d.postada ? 1 : 0).lastInsertRowid);
}
function bloqueio(ctx, g, u) {
  const b = ctx.db.get('SELECT * FROM atendimento_bloqueios WHERE guild = ? AND usuario = ?', g, u);
  if (b?.expira_em != null && b.expira_em <= ctx.agora()) { ctx.db.run('DELETE FROM atendimento_bloqueios WHERE guild = ? AND usuario = ?', g, u); return null; }
  return b ?? null;
}
const lembrarEscolha = (ctx, u, g) => ctx.db.run('INSERT INTO atendimento_escolhas VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET guild = excluded.guild, em = excluded.em', u, g, ctx.agora());

// ---- mensagens -> texto ----
const listaAnexos = (msg) => [...(msg.attachments?.values() ?? [])].map((a) => ({ nome: cortar(a.name ?? 'arquivo', 100), url: a.url, tamanho: a.size ?? 0 }));
function textoDe(msg) {
  const partes = [msg.content];
  for (const s of msg.messageSnapshots?.values() ?? []) partes.push(`(encaminhada) ${s.content ?? ''}`);
  for (const s of msg.stickers?.values() ?? []) partes.push(`[figurinha: ${s.name}]`);
  return partes.filter(Boolean).join('\n');
}
const textoDoBot = (msg) => [msg.content, ...(msg.embeds ?? []).flatMap((e) => [e.title && `**${e.title}**`, e.description, ...(e.fields ?? []).map((f) => `**${f.name}:** ${f.value}`)])].filter(Boolean).join('\n');

function payloadLinha(ctx, l, usuario, comArquivos = false) {
  const e = ctx.embed('x', l.conteudo || (l.anexos === '[]' ? '*(sem texto)*' : '\u200b'), l.direcao === 'usuario' ? 'info' : l.direcao === 'staff' ? 'ok' : 0x99aab5)
    .setTitle(l.apagada ? '🗑️ Apagada pela pessoa' : l.editada_em ? '✏️ Editada pela pessoa' : null).setTimestamp(l.criado_em);
  if (l.direcao === 'usuario') e.setAuthor({ name: cortar(usuario?.tag ?? l.usuario, 256), iconURL: usuario?.displayAvatarURL?.() || undefined });
  else e.setAuthor({ name: l.direcao === 'staff' ? cortar(`Equipe · ${l.autor_nome}`, 256) : '🤖 Enviado pelo bot' });
  if (l.original != null) e.addFields({ name: 'Antes da edição', value: cortar(l.original || '*(sem texto)*', 1000) });
  const anexos = JSON.parse(l.anexos); const files = []; const links = []; let total = 0;
  for (const a of anexos) {
    if (comArquivos && ehCdn(a.url) && files.length < 10 && total + a.tamanho <= ANEXO_MAX) { total += a.tamanho; files.push({ attachment: a.url, name: a.nome }); } else links.push(`[${a.nome.replace(/[[\]]/g, '')}](${a.url})`);
  }
  if (links.length) { let v = ''; for (const x of links) if (v.length + x.length < 1000) v += `${x}\n`; e.addFields({ name: 'Anexos (o link expira)', value: v || `${links.length} arquivo(s)` }); }
  return { embeds: [e], ...(files.length ? { files } : {}), allowedMentions: { parse: [] } };
}

// ---- fórum e tópico ----
async function obterCanal(ctx, guild) {
  let c = guild.channels.cache.get(ctx.cfg(guild.id, 'atendimento').canal);
  if (!c) {
    const { criando } = est(ctx);
    if (!criando.has(guild.id)) criando.set(guild.id, criarCanal(ctx, guild).finally(() => criando.delete(guild.id)));
    c = await criando.get(guild.id);
  }
  // Um fórum que todos veem exporia as conversas privadas.
  if (c.permissionsFor(guild.roles.everyone)?.has(P.ViewChannel)) throw new Error(`O canal de atendimento ${c} está visível para todos. Deixe-o privado ou escolha outro no /config.`);
  if (c.type === ChannelType.GuildForum && ETIQUETAS.some((n) => !c.availableTags.some((t) => t.name === n))) {
    const faltam = ETIQUETAS.filter((n) => !c.availableTags.some((t) => t.name === n));
    if (c.availableTags.length + faltam.length <= 20) c = await c.setAvailableTags([...c.availableTags, ...faltam.map((name) => ({ name, moderated: true }))]).catch(() => c);
  }
  return c;
}
async function criarCanal(ctx, guild) {
  const base = { modulo: 'atendimento', topic: 'Cada tópico é a conversa de uma pessoa com o bot. O que a equipe escreve aqui vai por DM; comece com // para nota interna.' };
  let canal;
  // Sem Comunidade o Discord recusa fóruns; tentar só geraria erro.
  if (!guild.features?.includes('COMMUNITY')) canal = await ctx.garantirCanalStaff(guild, 'canal', 'atendimento', { ...base, type: ChannelType.GuildText });
  else try { canal = await ctx.garantirCanalStaff(guild, 'canal', 'atendimento', { ...base, type: ChannelType.GuildForum, availableTags: ETIQUETAS.map((name) => ({ name, moderated: true })) }); } catch (e) {
    console.error(`[${guild.name}] fórum de atendimento: ${e.message}; tentando canal de texto`);
    canal = await ctx.garantirCanalStaff(guild, 'canal', 'atendimento', { ...base, type: ChannelType.GuildText });
  }
  for (const id of ctx.cfg(guild.id, 'geral').cargosStaff) if (guild.roles.cache.has(id)) await canal.permissionOverwrites.edit(id, { SendMessagesInThreads: true, AttachFiles: true }, { type: OverwriteType.Role }).catch(() => {});
  return canal;
}
const etiquetasDe = (ctx, canal, conv) => {
  if (canal?.type !== ChannelType.GuildForum) return undefined;
  const quero = [conv.estado === 'aberto' ? 'Aberto' : 'Fechado', conv.apelacao && 'Apelação', bloqueio(ctx, conv.guild, conv.usuario) && 'Bloqueado'];
  const nossas = canal.availableTags.filter((t) => quero.includes(t.name)).map((t) => t.id);
  return nossas.slice(0, 5);
};
async function situacao(guild, uid) {
  const membro = await guild.members.fetch(uid).catch(() => null);
  // null = não banido; undefined = não deu para saber (falta permissão, por exemplo).
  const ban = membro ? null : await guild.bans.fetch({ user: uid, force: true }).catch((e) => (e.code === 10026 ? null : undefined));
  return { membro, ban };
}
async function cartao(ctx, guild, uid, conv) {
  const u = await ctx.client.users.fetch(uid).catch(() => null);
  const { membro, ban } = await situacao(guild, uid);
  const casos = ctx.db.all('SELECT * FROM casos WHERE guild = ? AND usuario = ? ORDER BY numero DESC LIMIT 5', guild.id, uid);
  const b = bloqueio(ctx, guild.id, uid);
  const onde = [membro ? `no servidor desde ${membro.joinedTimestamp ? quando(membro.joinedTimestamp, 'd') : '?'}` : ban ? '**banido**' : ban === null ? 'fora do servidor' : 'fora do servidor (não consegui ver os banimentos)'];
  if (ctx.emQuarentena(guild.id, uid)) onde.push('**em quarentena**');
  if (membro?.communicationDisabledUntilTimestamp > ctx.agora()) onde.push('**silenciado**');
  const e = ctx.embed(u?.tag ?? uid, [
    `**Usuário:** <@${uid}> (\`${uid}\`)`, ...(u ? [`**Conta criada:** ${quando(u.createdTimestamp, 'D')} (${quando(u.createdTimestamp, 'R')})`] : []), `**Situação:** ${onde.join(', ')}`,
    `**Conversa:** ${conv.estado === 'aberto' ? 'aberta' : 'fechada'}${b ? ` · bloqueada${b.expira_em ? ` até ${quando(b.expira_em)}` : ''} (${cortar(b.motivo, 200)})` : ''}`,
    '', '**Últimos casos**', casos.map((c) => LINHA_CASO(ctx, c)).join('\n') || 'Nenhum.', '', '*Escreva aqui para responder por DM. Comece com `//` para nota interna.*',
  ].join('\n'), ban ? 'grave' : conv.estado === 'aberto' ? 'info' : 0x99aab5);
  if (u?.displayAvatarURL?.()) e.setThumbnail(u.displayAvatarURL());
  return {
    embeds: [e], allowedMentions: { parse: [] },
    components: [
      linha(conv.estado === 'aberto' ? botao(`at:fechar:${uid}`, 'Fechar') : botao(`at:reabrir:${uid}`, 'Reabrir'), b ? botao(`at:desbloquear:${uid}`, 'Desbloquear') : botao(`at:bloquear:${uid}`, 'Bloquear', ButtonStyle.Danger), botao(`at:historico:${uid}`, 'Ver histórico'), botao(`at:prontas:${uid}`, 'Resposta pronta')),
      linha(botao(`at:aceitar:${uid}`, ban ? 'Desbanir (aceitar apelação)' : 'Aceitar apelação', ButtonStyle.Success), botao(`at:recusar:${uid}`, 'Recusar apelação')),
    ],
  };
}
async function acharTopico(ctx, guild, conv) {
  if (!conv?.topico) return null;
  const t = guild.channels.cache.get(conv.topico) ?? await guild.channels.fetch(conv.topico).catch((e) => { if (e.code === 10003 || e.status === 404) return null; throw e; });
  if (!t) mudarConversa(ctx, guild.id, conv.usuario, { topico: null, cartao: null, recriar: 1 });
  return t;
}
async function atualizarCartao(ctx, guild, uid, { arquivar = false } = {}) {
  const conv = conversa(ctx, guild.id, uid);
  const t = await acharTopico(ctx, guild, conv);
  if (!t) return;
  const estava = t.archived;
  if (estava) await t.setArchived(false);
  await t.messages.edit(conv.cartao, await cartao(ctx, guild, uid, conv)).catch((e) => console.error('[atendimento] cartão:', e.message));
  const tags = etiquetasDe(ctx, t.parent, conv);
  if (tags) {
    const deFora = t.appliedTags.filter((id) => !t.parent.availableTags.some((x) => x.id === id && ETIQUETAS.includes(x.name)));
    await t.edit({ appliedTags: [...tags, ...deFora].slice(0, 5) }).catch((e) => console.error('[atendimento] etiquetas:', e.message));
  }
  if (arquivar || (estava && conv.estado !== 'aberto')) await t.setArchived(true);
}
// Garante o tópico (cria, reabre ou recria). Chamar dentro de emFila.
async function garantirTopico(ctx, guild, uid, dados = {}) {
  const antes = conversa(ctx, guild.id, uid);
  const conv = mudarConversa(ctx, guild.id, uid, dados);
  let t = await acharTopico(ctx, guild, conv);
  if (t) {
    if (t.archived) await t.setArchived(false);
    if (antes && Object.keys(dados).some((k) => antes[k] !== conv[k])) await atualizarCartao(ctx, guild, uid);
    return t;
  }
  const canal = await obterCanal(ctx, guild);
  const u = await ctx.client.users.fetch(uid).catch(() => null);
  const corpo = await cartao(ctx, guild, uid, conv);
  const base = { name: cortar(`${u?.username ?? 'usuário'} · ${uid}`, 100), autoArchiveDuration: 4320, reason: 'Atendimento por DM' };
  let idCartao;
  if (canal.type === ChannelType.GuildForum) { t = await canal.threads.create({ ...base, message: corpo, appliedTags: etiquetasDe(ctx, canal, conv) }); idCartao = t.id; } else {
    t = await canal.threads.create({ ...base, type: ChannelType.PublicThread });
    idCartao = (await t.send(corpo)).id;
  }
  mudarConversa(ctx, guild.id, uid, { topico: t.id, cartao: idCartao });
  // Tópico recriado: mostra de novo o fim da conversa, porque o antigo foi apagado.
  if (conversa(ctx, guild.id, uid).recriar) ctx.db.run('UPDATE atendimento_mensagens SET postada = 0 WHERE id IN (SELECT id FROM atendimento_mensagens WHERE guild = ? AND usuario = ? ORDER BY id DESC LIMIT 10)', guild.id, uid);
  mudarConversa(ctx, guild.id, uid, { recriar: 0 });
  return t;
}
async function postarPendentes(ctx, guild, uid, t) {
  const total = ctx.db.get('SELECT COUNT(*) AS n FROM atendimento_mensagens WHERE guild = ? AND usuario = ? AND postada = 0', guild.id, uid).n;
  if (!total) return;
  const lista = ctx.db.all('SELECT * FROM atendimento_mensagens WHERE guild = ? AND usuario = ? AND postada = 0 ORDER BY id DESC LIMIT 20', guild.id, uid).reverse();
  if (total > lista.length) {
    await t.send({ content: `*(+${total - lista.length} mensagens mais antigas: use "Ver histórico")*` });
    ctx.db.run('UPDATE atendimento_mensagens SET postada = 1 WHERE guild = ? AND usuario = ? AND postada = 0 AND id < ?', guild.id, uid, lista[0].id);
  }
  const u = await ctx.client.users.fetch(uid).catch(() => null);
  for (const l of lista) {
    const p = payloadLinha(ctx, l, u, l.direcao === 'usuario');
    const m = l.direcao === 'nota' ? await t.send({ content: cortar(`📝 ${l.autor_nome}: ${l.conteudo}`, 2000), allowedMentions: { parse: [] } })
      : await t.send(p).catch((e) => { if (!p.files || e.code === 10003) throw e; return t.send(payloadLinha(ctx, l, u)); }); // arquivo recusado: manda o link
    ctx.db.run('UPDATE atendimento_mensagens SET postada = 1, msg_topico = ? WHERE id = ?', m.id, l.id);
  }
}
async function sincronizar(ctx, guild, uid, dados) {
  const t = await garantirTopico(ctx, guild, uid, dados);
  try { await postarPendentes(ctx, guild, uid, t); return t; } catch (e) {
    if (e.code !== 10003) throw e;
    mudarConversa(ctx, guild.id, uid, { topico: null, cartao: null, recriar: 1 }); // apagado no meio do caminho
    const novo = await garantirTopico(ctx, guild, uid, {});
    await postarPendentes(ctx, guild, uid, novo);
    return novo;
  }
}
// Numa onda de punições, não cria centenas de tópicos: o resto fica no banco.
function cabeAbrir(ctx, guildId) {
  const { abertos } = est(ctx);
  const l = (abertos.get(guildId) ?? []).filter((x) => x > ctx.agora() - 10 * MIN);
  const cabe = l.length < 20;
  if (cabe) l.push(ctx.agora());
  abertos.set(guildId, l);
  return cabe;
}

// ---- de qual servidor a pessoa está falando ----
async function candidatos(ctx, uid) {
  const { client, db } = ctx; const mapa = new Map();
  const servidores = [...client.guilds.cache.values()].filter((g) => g.available !== false);
  const ligacoes = db.all('SELECT * FROM atendimento_ligacoes').filter((l) => client.guilds.cache.has(l.apelacao) && client.guilds.cache.has(l.principal));
  const deApelacao = new Set(ligacoes.map((l) => l.apelacao));
  const por = (g) => {
    if (!g || ctx.travas?.de(g.id) || !ctx.cfg(g.id, 'atendimento').ativo) return null;
    if (!mapa.has(g.id)) {
      const caso = db.get(`SELECT tipo, criado_em FROM casos WHERE guild = ? AND usuario = ? AND anulado = 0 AND tipo IN (${PUNICOES.map((t) => `'${t}'`).join(', ')}) ORDER BY criado_em DESC LIMIT 1`, g.id, uid);
      mapa.set(g.id, { guild: g, punidoEm: caso?.criado_em ?? 0, tipo: caso?.tipo, aberto: conversa(ctx, g.id, uid)?.estado === 'aberto' });
    }
    return mapa.get(g.id);
  };
  const comMembro = (await Promise.all(servidores.map(async (g) => ((g.members.cache.get(uid) ?? await g.members.fetch(uid).catch(() => null)) ? g : null)))).filter(Boolean);
  const membroDe = new Set(comMembro.map((g) => g.id));
  for (const g of comMembro) if (!deApelacao.has(g.id)) por(g);
  const ligados = ligacoes.filter((l) => membroDe.has(l.apelacao)).map((l) => client.guilds.cache.get(l.principal));
  if (ligados.length) {
    const banido = await Promise.all(ligados.map((g) => g.bans.fetch({ user: uid, force: true }).then(() => true, () => false)));
    const alvo = ligados.filter((g, n) => banido[n]);
    for (const g of alvo.length ? alvo : ligados) { const c = por(g); if (c && alvo.length) { c.banido = true; } }
  }
  // Ainda divide algum servidor com o bot, mas foi removido deste.
  for (const g of servidores) {
    if (mapa.has(g.id) || deApelacao.has(g.id)) continue;
    const c = por(g);
    if (c && !c.aberto && !(['kick', 'ban', 'softban'].includes(c.tipo) && c.punidoEm > ctx.agora() - 365 * DIA)) mapa.delete(g.id);
  }
  return [...mapa.values()];
}
function escolher(ctx, uid, lista) {
  if (lista.length <= 1) return lista[0]?.guild ?? null;
  const e = ctx.db.get('SELECT * FROM atendimento_escolhas WHERE usuario = ? AND em > ?', uid, ctx.agora() - DIA);
  const salvo = e && lista.find((c) => c.guild.id === e.guild);
  if (salvo) return salvo.guild;
  const abertos = lista.filter((c) => c.aberto);
  if (abertos.length === 1) return abertos[0].guild;
  if (abertos.length > 1) return 'perguntar';
  const punidos = lista.filter((c) => c.punidoEm > ctx.agora() - 30 * DIA).sort((a, b) => b.punidoEm - a.punidoEm);
  if (punidos.length) return punidos[0].guild;
  const banidos = lista.filter((c) => c.banido);
  return banidos.length === 1 ? banidos[0].guild : 'perguntar';
}
const menuServidores = (lista) => ({
  content: 'Com a equipe de qual servidor você quer falar?',
  components: [linha(new StringSelectMenuBuilder().setCustomId('at:srv').setPlaceholder('Escolha o servidor').addOptions(lista.slice(0, 25).map((c) => ({ value: c.guild.id, label: cortar(c.guild.name, 100) }))))],
});

// ---- DM recebida ----
function ritmo(ctx, uid) {
  const { ritmo: m } = est(ctx); let r = m.get(uid);
  if (!r || ctx.agora() - r.ini >= MIN) { r = { ini: ctx.agora(), n: 0, avisado: false }; m.set(uid, r); }
  r.n += 1;
  return r;
}
async function receberDM(ctx, msg) {
  const uid = msg.author.id;
  const r = ritmo(ctx, uid);
  if (r.n > 30) return; // teto fixo, antes de qualquer consulta ao Discord
  const e = ctx.db.get('SELECT guild FROM atendimento_escolhas WHERE usuario = ? AND em > ?', uid, ctx.agora() - DIA);
  const atalho = e && ctx.client.guilds.cache.get(e.guild);
  if (atalho && !ctx.travas?.de(atalho.id) && ctx.cfg(atalho.id, 'atendimento').ativo && conversa(ctx, atalho.id, uid)?.estado === 'aberto') return entregar(ctx, atalho, msg, r);
  const { espera } = est(ctx); const pend = espera.get(uid);
  if (pend && ctx.agora() - pend.em < 30 * MIN) { if (pend.msgs.length < 10) pend.msgs.push(msg); return; }
  const lista = await candidatos(ctx, uid);
  const g = escolher(ctx, uid, lista);
  if (!g) { if (r.n === 1) await msg.reply('Não encontrei um servidor com atendimento ligado para você. Se foi banido, entre no servidor de apelação indicado no aviso e escreva de novo.').catch(() => {}); return; }
  if (g === 'perguntar') {
    // Outra mensagem pode ter chegado enquanto a consulta rodava.
    const ja = espera.get(uid);
    if (ja && ctx.agora() - ja.em < 30 * MIN) { if (ja.msgs.length < 10) ja.msgs.push(msg); return; }
    if (espera.size > 1000) espera.delete(espera.keys().next().value);
    espera.set(uid, { em: ctx.agora(), msgs: [msg] });
    await msg.reply(menuServidores(lista)).catch(() => {});
    return;
  }
  return entregar(ctx, g, msg, r, lista.length > 1);
}
async function entregar(ctx, guild, msg, r, temOutros = false) {
  const uid = msg.author.id; const cfg = ctx.cfg(guild.id, 'atendimento');
  const b = bloqueio(ctx, guild.id, uid);
  if (b) {
    if (!b.avisado) {
      ctx.db.run('UPDATE atendimento_bloqueios SET avisado = 1 WHERE guild = ? AND usuario = ?', guild.id, uid);
      await msg.reply({ content: `A equipe de **${guild.name}** não recebe suas mensagens${b.expira_em ? ` até ${quando(b.expira_em)}` : ''}. Motivo: ${cortar(b.motivo, 500)}`, components: temOutros ? [linha(botao('at:trocar', 'Falar com outro servidor'))] : [] }).catch(() => {});
    }
    return;
  }
  if (r && r.n > cfg.limitePorMinuto) {
    if (!r.avisado) { r.avisado = true; await msg.reply('Você está mandando mensagens rápido demais. As últimas não foram entregues; espere um minuto.').catch(() => {}); }
    return;
  }
  return emFila(ctx, guild.id, uid, async () => {
    guardar(ctx, guild.id, uid, { direcao: 'usuario', autor: uid, autorNome: msg.author.tag, conteudo: textoDe(msg), anexos: listaAnexos(msg), dm: msg.id });
    const nova = conversa(ctx, guild.id, uid)?.estado !== 'aberto';
    lembrarEscolha(ctx, uid, guild.id);
    try {
      const { membro, ban } = nova ? await situacao(guild, uid) : {};
      const dados = nova ? { estado: 'aberto', apelacao: ban || (!membro && ban === undefined) || ctx.emQuarentena(guild.id, uid) || membro?.communicationDisabledUntilTimestamp > ctx.agora() ? 1 : 0 } : {};
      const t = await sincronizar(ctx, guild, uid, dados);
      await msg.react('✅').catch(() => {});
      if (!nova) return;
      if (cfg.avisarStaff) await ctx.alertar(guild, dados.apelacao ? 'Nova apelação' : 'Nova conversa', `<@${uid}> mandou mensagem: ${t}`, 'info');
      await ctx.dm(msg.author, guild, { content: `**${guild.name}:** ${cfg.mensagemAbertura || 'recebemos sua mensagem.'}`, components: temOutros ? [linha(botao('at:trocar', 'Falar com outro servidor'))] : [] });
      await postarPendentes(ctx, guild, uid, t);
    } catch (e) {
      // A mensagem já está no banco; a tarefa tenta publicar de novo.
      console.error(`[${guild.name}] atendimento:`, e.message);
      const { falhas } = est(ctx);
      if (ctx.agora() - (falhas.get(guild.id) ?? 0) > HORA) {
        falhas.set(guild.id, ctx.agora());
        await ctx.alertar(guild, 'Atendimento com problema', `Não consegui publicar a mensagem de <@${uid}>. Ela está guardada e vou tentar de novo.\n**Erro:** ${e.message}`, 'grave');
        await msg.reply('Guardei sua mensagem, mas a entrega à equipe está atrasada.').catch(() => {});
      }
    }
  });
}

// Pelo servidor: quem não sabe que pode escrever no privado do bot. O resto segue o mesmo caminho da mensagem privada.
async function falar(ctx, i, texto) {
  const { guild } = i; if (!ctx.cfg(guild.id, 'atendimento').ativo) return 'O atendimento não está ligado neste servidor. Procure alguém da equipe.'; if (!texto) return 'Escreva a mensagem.';
  const copia = await i.user.send({ embeds: [ctx.embed(`Sua mensagem para a equipe de ${guild.name}`, `${texto}\n\n-# A resposta chega aqui. Para continuar, é só escrever nesta conversa.`, 'info')] }).then(() => true, () => false);
  let recusa = null; await entregar(ctx, guild, { id: null, author: i.user, content: texto, attachments: new Map(), react: async () => {}, reply: async (p) => { recusa = typeof p === 'string' ? p : p.content; } }, ritmo(ctx, i.user.id));
  if (recusa) return `⚠️ ${recusa}`; return copia ? '✅ A equipe recebeu. A resposta chega no seu privado, pelo bot.' : '✅ A equipe recebeu, mas ⚠️ **não consegue te responder**: seu privado está fechado para este servidor. Abra em Configurações de privacidade do servidor > **Mensagens diretas**.';
}
const modalFalar = () => modal('at:falar-ok', 'Falar com a equipe', ['texto', 'O que você quer dizer?', true]);
// ---- resposta da staff ----
const EXPLICA = {
  50007: 'A pessoa fechou as DMs ou bloqueou o bot.',
  50278: 'A pessoa não divide nenhum servidor com o bot, então o Discord não deixa enviar.',
};
function embedEquipe(ctx, guild, membro, texto) {
  const cfg = ctx.cfg(guild.id, 'atendimento'); const equipe = cfg.nomeEquipe || 'Equipe';
  return ctx.embed('x', texto || '\u200b', 'info').setTitle(null).setAuthor({ name: cortar(cfg.anonimo || !membro ? `${equipe} · ${guild.name}` : `${membro.displayName} · ${equipe} · ${guild.name}`, 256), iconURL: guild.iconURL?.() || undefined }).setFooter({ text: 'Responda aqui para falar com a equipe.' });
}
// Envia direto, sem ctx.dm, porque aqui preciso do código do erro e do id da mensagem.
async function responder(ctx, guild, uid, membro, texto, anexos = [], idTopico = null) {
  let total = 0; const files = []; const links = [];
  for (const a of anexos) if (ehCdn(a.url) && files.length < 10 && total + a.tamanho <= ANEXO_MAX) { total += a.tamanho; files.push({ attachment: a.url, name: a.nome }); } else links.push(`[${a.nome.replace(/[[\]]/g, '')}](${a.url})`);
  const corpo = [texto, ...links].filter(Boolean).join('\n');
  try {
    const u = await ctx.client.users.fetch(uid);
    if (u.bot) return { erro: 'Bots não recebem DM.' };
    const m = await u.send({ embeds: [embedEquipe(ctx, guild, membro, corpo)], ...(files.length ? { files } : {}) });
    lembrarEscolha(ctx, uid, guild.id);
    guardar(ctx, guild.id, uid, { direcao: 'staff', autor: membro.id, autorNome: membro.user.tag, conteudo: corpo, anexos: anexos.filter((a) => files.some((f) => f.attachment === a.url)), dm: m.id, topico: idTopico, postada: Boolean(idTopico) });
    return { ok: true };
  } catch (e) {
    const convite = ctx.cfg(guild.id, 'atendimento').conviteApelacao;
    return { erro: `${EXPLICA[e.code] ?? e.message}${e.code === 50278 ? (convite ? ` Ela precisa entrar em ${convite} para vocês conversarem.` : ' Um servidor de apelação resolve: veja `/atendimento ligar-apelacao`.') : ''}` };
  }
}
async function mensagemNoTopico(ctx, msg) {
  if (!msg.channel?.isThread?.() || msg.system || ![MessageType.Default, MessageType.Reply].includes(msg.type ?? 0)) return;
  const conv = porTopico(ctx, msg.channelId ?? msg.channel.id);
  if (!conv || conv.guild !== msg.guildId) return;
  const guild = msg.guild; const uid = conv.usuario;
  const membro = msg.member ?? await guild.members.fetch(msg.author.id).catch(() => null);
  if (!ctx.ehStaff(membro)) { await msg.reply({ content: 'Só a equipe pode responder por aqui. Nada foi enviado.', allowedMentions: { parse: [] } }); return; }
  const texto = textoDe(msg);
  if (texto.startsWith('//')) { guardar(ctx, guild.id, uid, { direcao: 'nota', autor: membro.id, autorNome: membro.user.tag, conteudo: texto.slice(2).trim(), anexos: listaAnexos(msg), topico: msg.id, postada: true }); return; }
  if (!ctx.cfg(guild.id, 'atendimento').ativo) { await msg.reply({ content: '⚠️ **Não enviei.** O atendimento está desligado, e a pessoa não conseguiria responder. Um administrador liga em `/config` > **Atendimento por DM**.', allowedMentions: { parse: [] } }); return; }
  await emFila(ctx, guild.id, uid, async () => {
    const r = await responder(ctx, guild, uid, membro, texto, listaAnexos(msg), msg.id);
    if (r.erro) { await msg.react('⚠️').catch(() => {}); await msg.reply({ content: `⚠️ **Não entregue.** ${r.erro}`, allowedMentions: { parse: [] } }); return; }
    await msg.react('✅').catch(() => {});
    if (conv.estado !== 'aberto') { mudarConversa(ctx, guild.id, uid, { estado: 'aberto' }); await atualizarCartao(ctx, guild, uid); }
  });
}

// ---- ações ----
const fechar = (ctx, guild, uid, membro, { avisar = true } = {}) => emFila(ctx, guild.id, uid, async () => {
  if (!conversa(ctx, guild.id, uid)) throw new Error('Essa pessoa não tem conversa.');
  mudarConversa(ctx, guild.id, uid, { estado: 'fechado', apelacao: 0 });
  if (avisar && ctx.cfg(guild.id, 'atendimento').avisarFechamento) await ctx.dm(uid, guild, `A equipe de **${guild.name}** encerrou este atendimento. Se precisar, é só escrever de novo.`);
  const t = await acharTopico(ctx, guild, conversa(ctx, guild.id, uid));
  if (!t) return;
  if (t.archived) await t.setArchived(false);
  await postarPendentes(ctx, guild, uid, t);
  await t.send({ content: `🔒 Fechado por ${membro}.`, allowedMentions: { parse: [] } });
  await atualizarCartao(ctx, guild, uid, { arquivar: true });
});
async function bloquear(ctx, guild, uid, membro, motivo, ms) {
  const alvo = await ctx.buscarMembro(guild, uid); if (alvo && membro.id !== guild.ownerId && (uid === guild.ownerId || alvo.roles.highest.comparePositionTo(membro.roles.highest) >= 0)) throw new Error('O cargo dessa pessoa é igual ou maior que o seu.');
  ctx.db.run('INSERT INTO atendimento_bloqueios VALUES (?, ?, ?, ?, ?, ?, 0) ON CONFLICT DO UPDATE SET autor = excluded.autor, motivo = excluded.motivo, criado_em = excluded.criado_em, expira_em = excluded.expira_em, avisado = 0',
    guild.id, uid, membro.id, motivo || 'Sem motivo informado', ctx.agora(), ms ? ctx.agora() + ms : null);
  await ctx.log(guild, 'Atendimento: usuário bloqueado', `**Usuário:** <@${uid}> (\`${uid}\`)\n**Por:** ${membro}\n**Duração:** ${textoDuracao(ms)}\n**Motivo:** ${motivo || 'Sem motivo informado'}`, 'aviso');
  if (conversa(ctx, guild.id, uid)?.topico) emSegundo(emFila(ctx, guild.id, uid, () => atualizarCartao(ctx, guild, uid)));
  return `🚫 <@${uid}> bloqueado (${textoDuracao(ms)}). As mensagens dessa pessoa não chegam mais aqui.`;
}
async function desbloquear(ctx, guild, uid, membro) {
  if (!ctx.db.run('DELETE FROM atendimento_bloqueios WHERE guild = ? AND usuario = ?', guild.id, uid).changes) return 'Essa pessoa não está bloqueada.';
  await ctx.log(guild, 'Atendimento: usuário desbloqueado', `**Usuário:** <@${uid}> (\`${uid}\`)\n**Por:** ${membro}`, 'ok');
  if (conversa(ctx, guild.id, uid)?.topico) emSegundo(emFila(ctx, guild.id, uid, () => atualizarCartao(ctx, guild, uid)));
  return `✅ <@${uid}> pode mandar mensagens de novo.`;
}
async function aceitar(ctx, guild, uid, membro, texto) {
  const { membro: alvo, ban } = await situacao(guild, uid);
  if (ban === undefined) throw new Error('Não consegui ver os banimentos. Dê ao bot a permissão Banir membros.');
  const tipo = ban ? 'ban' : ctx.emQuarentena(guild.id, uid) ? 'quarentena' : alvo?.communicationDisabledUntilTimestamp > ctx.agora() ? 'timeout' : null;
  if (tipo) { const r = await ctx.retirar(guild, uid, tipo, membro, 'Apelação aceita'); if (!r.ok) throw new Error(`Não consegui retirar a punição: ${r.erro}`); }
  const convite = alvo ? null : await ctx.convite(guild, { motivo: `Apelação aceita: ${uid}` });
  const dm = await ctx.dm(uid, guild, { embeds: [ctx.embed(`Apelação aceita em ${guild.name}`, [texto || 'A equipe aceitou seu pedido.', ...(convite ? ['', `**Convite para voltar** (1 uso, vale 7 dias): ${convite}`] : [])].join('\n'), 'ok')] });
  if (conversa(ctx, guild.id, uid)) await fechar(ctx, guild, uid, membro, { avisar: false });
  return [`✅ ${tipo ? `${{ ban: 'Banimento', quarentena: 'Quarentena', timeout: 'Silenciamento' }[tipo]} retirado(a).` : 'Não havia punição ativa.'}`, dm ? 'A pessoa foi avisada por DM.' : '⚠️ A DM não chegou.',
    ...(alvo ? [] : [convite ? (dm ? 'O convite foi junto.' : `Mande este convite por outro meio: ${convite}`) : '⚠️ Não consegui criar convite (falta a permissão Criar convite).'])].join('\n');
}
async function recusar(ctx, guild, uid, membro, texto) {
  const dm = await ctx.dm(uid, guild, { embeds: [ctx.embed(`Apelação recusada em ${guild.name}`, texto || 'A equipe analisou seu pedido e manteve a punição.', 'grave')] });
  await ctx.log(guild, 'Apelação recusada', `**Usuário:** <@${uid}> (\`${uid}\`)\n**Por:** ${membro}${texto ? `\n**Mensagem:** ${texto}` : ''}`, 'aviso');
  if (conversa(ctx, guild.id, uid)) await fechar(ctx, guild, uid, membro, { avisar: false });
  return `Apelação recusada. ${dm ? 'A pessoa foi avisada por DM.' : '⚠️ A DM não chegou.'}`;
}

// ---- transcrição ----
const QUEM = { usuario: 'Usuário', staff: 'Equipe', bot: 'Bot', nota: 'Nota interna' };
function transcricao(ctx, guild, uid, formato = 'txt') {
  const l = ctx.db.all('SELECT * FROM atendimento_mensagens WHERE guild = ? AND usuario = ? ORDER BY id DESC LIMIT 5000', guild.id, uid).reverse();
  if (!l.length) return null;
  const data = (ms) => new Date(ms).toLocaleString('pt-BR', { timeZone: ctx.cfg(guild.id, 'estatisticas').fuso });
  const nome = `atendimento-${uid}.${formato}`;
  const anexos = (m) => JSON.parse(m.anexos);
  const marca = (m) => `${m.apagada ? ' (apagada)' : ''}${m.editada_em ? ' (editada)' : ''}`;
  const texto = formato === 'html'
    ? `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Atendimento ${escapar(uid)}</title><style>body{font:15px system-ui;max-width:800px;margin:2em auto;padding:0 1em}div{border-left:4px solid #888;padding:.3em .8em;margin:.6em 0;white-space:pre-wrap;overflow-wrap:anywhere}.usuario{border-color:#5865f2}.staff{border-color:#3ba55d}.nota{border-color:#d9a400;background:#fff8e0}small{color:#666}</style><h1>${escapar(guild.name)}: conversa com ${escapar(uid)}</h1>\n${l.map((m) => `<div class="${m.direcao}"><small>${escapar(data(m.criado_em))} · ${QUEM[m.direcao]}${m.autor_nome ? ` (${escapar(m.autor_nome)})` : ''}${marca(m)}</small>\n${escapar(m.conteudo)}${m.original != null ? `\n<small>Antes: ${escapar(m.original)}</small>` : ''}${anexos(m).map((a) => `\n<small>Anexo: ${escapar(a.nome)}</small>`).join('')}</div>`).join('\n')}</html>`
    : l.map((m) => `[${data(m.criado_em)}] ${QUEM[m.direcao]}${m.autor_nome ? ` (${m.autor_nome})` : ''}${marca(m)}: ${m.conteudo}${m.original != null ? `\n    antes: ${m.original}` : ''}${anexos(m).map((a) => `\n    anexo: ${a.nome} ${a.url}`).join('')}`).join('\n');
  const buf = Buffer.from(texto, 'utf8');
  if (buf.length > ANEXO_MAX) throw new Error('A transcrição passa de 9 MB. Tente o outro formato.');
  return new AttachmentBuilder(buf, { name: nome });
}

const prontas = (ctx, g) => ctx.cfg(g, 'atendimento').respostasProntas.map((x) => { const [t, ...r] = x.split('|'); return r.length ? { titulo: t.trim() || 'Resposta', texto: r.join('|').trim().replaceAll('\\n', '\n') } : { titulo: x, texto: x }; }).filter((x) => x.texto).slice(0, 25);
const modal = (id, titulo, ...campos) => new ModalBuilder().setCustomId(id).setTitle(titulo).addComponents(...campos.map(([cid, rotulo, longo, dica]) => {
  const t = new TextInputBuilder().setCustomId(cid).setLabel(rotulo).setRequired(false).setStyle(longo ? TextInputStyle.Paragraph : TextInputStyle.Short).setMaxLength(longo ? 1500 : 20);
  return linha(dica ? t.setPlaceholder(dica) : t);
}));
function lerPrazo(txt) {
  if (!txt?.trim()) return null;
  const ms = lerDuracao(txt);
  if (!ms) throw new Error('Duração inválida. Exemplos: 30m, 12h, 7d.');
  return ms;
}

// ---- ligação com o servidor de apelação ----
async function mandaNoServidor(guild, uid) {
  if (guild.ownerId === uid) return true;
  const m = await guild.members.fetch({ user: uid, force: true }).catch(() => null);
  return Boolean(m?.permissions.has(P.Administrator));
}
async function ligarApelacao(i, ctx) {
  if (i.user.id !== i.guild.ownerId) throw new Error('Só o dono do servidor pode ligar um servidor de apelação.');
  const id = i.options.getString('servidor').trim();
  const outro = ctx.client.guilds.cache.get(id);
  // Mesma resposta nos dois casos, para não revelar em que servidores o bot está.
  if (!outro || !await mandaNoServidor(outro, i.user.id)) throw new Error('Não achei esse servidor entre os que têm o bot e em que você é dono ou administrador.');
  if (id === i.guildId) throw new Error('Escolha um servidor diferente deste.');
  const { db } = ctx;
  if (db.get('SELECT 1 AS x FROM atendimento_ligacoes WHERE principal = ? OR apelacao = ?', id, i.guildId)) throw new Error('Um servidor de apelação não pode ter o próprio servidor de apelação.');
  const bruto = i.options.getString('convite'); const convite = bruto ? lerConvite(bruto) : null;
  if (bruto && !convite) throw new Error('Convite inválido. Use o formato discord.gg/codigo.');
  db.transacao(() => {
    db.run('DELETE FROM atendimento_ligacoes WHERE principal = ?', i.guildId);
    db.run('INSERT INTO atendimento_ligacoes VALUES (?, ?, ?, ?)', id, i.guildId, i.user.id, ctx.agora());
  });
  if (convite) ctx.salvarCfg(i.guildId, 'atendimento', { conviteApelacao: convite });
  await ctx.log(i.guild, 'Servidor de apelação ligado', `**${outro.name}** (\`${id}\`) por ${i.user}`, 'ok');
  return i.editReply(`✅ **${outro.name}** agora é o servidor de apelação daqui. Quem escrever ao bot estando só lá cai no atendimento deste servidor.${ctx.cfg(i.guildId, 'atendimento').conviteApelacao ? '' : '\n⚠️ Falta o convite: crie um que não expira lá e coloque em `/config` → Atendimento, ou passe na opção `convite`. É ele que vai na DM de quem for banido.'}`);
}

module.exports = {
  nome: 'atendimento', titulo: 'Atendimento por DM', prefixo: 'at', aceitaDM: true,
  descricao: 'Conversa com a equipe pela DM do bot, num fórum privado, com apelação de punições.',
  padrao: {
    ativo: false, canal: null, abrirEm: 'punicoes', anonimo: true, nomeEquipe: 'Equipe', avisarStaff: true, avisarFechamento: true,
    mensagemAbertura: 'recebemos sua mensagem. A equipe responde por aqui.', conviteApelacao: null, limitePorMinuto: 10, retencaoDias: 365,
    respostasProntas: ['Recebido | Recebemos sua mensagem e vamos analisar. Pode demorar um pouco.', 'Mais detalhes | Pode explicar melhor o que aconteceu? Se tiver prints, mande aqui.'],
  },
  campos: [
    { chave: 'ativo', nome: 'Atendimento por DM', tipo: 'bool' },
    { chave: 'canal', nome: 'Fórum da equipe', tipo: 'canal', canalTipos: [ChannelType.GuildForum, ChannelType.GuildText], dica: 'Precisa ser privado. Vazio: o bot cria.' },
    { chave: 'abrirEm', nome: 'Abrir tópico por DM automática', tipo: 'opcao', opcoes: [['punicoes', 'Só em punições'], ['tudo', 'Em toda DM do bot'], ['nunca', 'Nunca']], dica: 'O que não abre tópico fica guardado e aparece quando ele existir.' },
    { chave: 'anonimo', nome: 'Resposta anônima', tipo: 'bool', dica: 'Desligado: a pessoa vê o nome de quem respondeu.' },
    { chave: 'nomeEquipe', nome: 'Nome mostrado', tipo: 'texto', max: 60 },
    { chave: 'avisarStaff', nome: 'Avisar no canal de alertas', tipo: 'bool' },
    { chave: 'avisarFechamento', nome: 'Avisar a pessoa ao fechar', tipo: 'bool' },
    { chave: 'mensagemAbertura', nome: 'Confirmação de recebimento', tipo: 'texto', max: 1000 },
    { chave: 'conviteApelacao', nome: 'Convite do servidor de apelação', tipo: 'texto', max: 100, validar: (t) => (lerConvite(t) ? null : 'use o formato discord.gg/codigo.'), dica: 'Vai na DM de quem for banido ou expulso.' },
    { chave: 'respostasProntas', nome: 'Respostas prontas', tipo: 'lista', dica: 'Uma por linha: título | texto. Use \\n para quebrar linha.' },
    { chave: 'limitePorMinuto', nome: 'Limite por pessoa', tipo: 'numero', min: 1, max: 30, unidade: 'mensagens/min' },
    { chave: 'retencaoDias', nome: 'Guardar conversas por', tipo: 'numero', min: 0, max: 3650, unidade: 'dias', dica: '0 guarda para sempre.' },
  ],
  esquema: `
CREATE TABLE IF NOT EXISTS atendimento_conversas (guild TEXT, usuario TEXT, topico TEXT, cartao TEXT, estado TEXT, apelacao INTEGER DEFAULT 0, recriar INTEGER DEFAULT 0, criado_em INTEGER, atualizado_em INTEGER, PRIMARY KEY (guild, usuario));
CREATE INDEX IF NOT EXISTS atendimento_conversas_topico ON atendimento_conversas (topico);
CREATE TABLE IF NOT EXISTS atendimento_mensagens (id INTEGER PRIMARY KEY, guild TEXT, usuario TEXT, direcao TEXT, autor TEXT, autor_nome TEXT, conteudo TEXT, original TEXT, anexos TEXT, msg_dm TEXT, msg_topico TEXT, criado_em INTEGER, editada_em INTEGER, apagada INTEGER DEFAULT 0, postada INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS atendimento_mensagens_pessoa ON atendimento_mensagens (guild, usuario, id);
CREATE INDEX IF NOT EXISTS atendimento_mensagens_dm ON atendimento_mensagens (msg_dm);
CREATE INDEX IF NOT EXISTS atendimento_mensagens_topico ON atendimento_mensagens (msg_topico);
CREATE INDEX IF NOT EXISTS atendimento_mensagens_pendentes ON atendimento_mensagens (direcao, criado_em) WHERE postada = 0;
CREATE TABLE IF NOT EXISTS atendimento_bloqueios (guild TEXT, usuario TEXT, autor TEXT, motivo TEXT, criado_em INTEGER, expira_em INTEGER, avisado INTEGER DEFAULT 0, PRIMARY KEY (guild, usuario));
CREATE TABLE IF NOT EXISTS atendimento_ligacoes (apelacao TEXT, principal TEXT, autor TEXT, criado_em INTEGER, PRIMARY KEY (apelacao, principal));
CREATE TABLE IF NOT EXISTS atendimento_escolhas (usuario TEXT PRIMARY KEY, guild TEXT, em INTEGER);`,
  comandos: [{
    permissao: 'staff',
    dados: new SlashCommandBuilder().setName('atendimento').setDescription('Conversas da equipe com membros pela DM do bot')
      .addSubcommand((s) => s.setName('abrir').setDescription('Inicia uma conversa com alguém').addUserOption((o) => o.setName('usuario').setDescription('Pessoa (ou ID)').setRequired(true)).addStringOption((o) => o.setName('mensagem').setDescription('Primeira mensagem').setMaxLength(2000)))
      .addSubcommand((s) => s.setName('fechar').setDescription('Fecha uma conversa').addUserOption((o) => o.setName('usuario').setDescription('Vazio: a deste tópico')))
      .addSubcommand((s) => s.setName('bloquear').setDescription('Impede alguém de mandar mensagens à equipe').addUserOption((o) => o.setName('usuario').setDescription('Pessoa (ou ID)').setRequired(true)).addStringOption((o) => o.setName('motivo').setDescription('A pessoa vê este motivo').setMaxLength(500)).addStringOption((o) => o.setName('duracao').setDescription('Ex.: 12h, 7d. Vazio: permanente')))
      .addSubcommand((s) => s.setName('desbloquear').setDescription('Libera alguém bloqueado').addUserOption((o) => o.setName('usuario').setDescription('Pessoa (ou ID)').setRequired(true)))
      .addSubcommand((s) => s.setName('lista').setDescription('Conversas abertas e pessoas bloqueadas'))
      .addSubcommand((s) => s.setName('painel').setDescription('Administradores: publica aqui o botão Falar com a equipe'))
      .addSubcommand((s) => s.setName('transcricao').setDescription('Baixa a conversa inteira').addUserOption((o) => o.setName('usuario').setDescription('Vazio: a deste tópico')).addStringOption((o) => o.setName('formato').setDescription('Padrão: txt').addChoices({ name: 'txt', value: 'txt' }, { name: 'html', value: 'html' })))
      .addSubcommand((s) => s.setName('ligar-apelacao').setDescription('Dono: usa outro servidor seu para receber apelações').addStringOption((o) => o.setName('servidor').setDescription('Servidor de apelação').setRequired(true).setAutocomplete(true)).addStringOption((o) => o.setName('convite').setDescription('Convite permanente dele (discord.gg/…)')))
      .addSubcommand((s) => s.setName('desligar-apelacao').setDescription('Dono: desfaz a ligação com o servidor de apelação')),
    async autocompletar(i, ctx) {
      if (i.user.id !== i.guild?.ownerId) return i.respond([]);
      const busca = i.options.getFocused().toLowerCase();
      const meus = [...ctx.client.guilds.cache.values()].filter((g) => g.id !== i.guildId && (g.ownerId === i.user.id || g.members.cache.get(i.user.id)?.permissions.has(P.Administrator)) && g.name.toLowerCase().includes(busca));
      return i.respond(meus.slice(0, 25).map((g) => ({ name: cortar(g.name, 100), value: g.id })));
    },
    async executar(i, ctx) {
      const sub = i.options.getSubcommand(); const { guild } = i;
      if (sub === 'ligar-apelacao') return ligarApelacao(i, ctx);
      if (sub === 'painel') { if (!i.memberPermissions.has(P.Administrator)) throw new Error('Só administradores.'); if (!ctx.cfg(guild.id, 'atendimento').ativo) throw new Error('O atendimento está desligado. Ligue em `/config` > **Atendimento por DM**.'); await i.channel.send({ embeds: [ctx.embed('Precisa da equipe?', 'Toque no botão e escreva. Só a equipe lê, e a resposta chega no seu privado, pelo bot.')], components: [linha(botao('at:falar', 'Falar com a equipe', ButtonStyle.Primary))] }); return i.editReply('✅ Painel publicado.'); }
      if (sub === 'desligar-apelacao') {
        if (i.user.id !== guild.ownerId) throw new Error('Só o dono do servidor pode fazer isso.');
        const n = ctx.db.run('DELETE FROM atendimento_ligacoes WHERE principal = ? OR apelacao = ?', guild.id, guild.id).changes;
        return i.editReply(n ? '✅ Ligação desfeita.' : 'Não havia servidor de apelação ligado.');
      }
      if (sub === 'lista') {
        const ab = ctx.db.all("SELECT * FROM atendimento_conversas WHERE guild = ? AND estado = 'aberto' ORDER BY atualizado_em DESC LIMIT 20", guild.id);
        const n = ctx.db.get("SELECT COUNT(*) AS n FROM atendimento_conversas WHERE guild = ? AND estado = 'aberto'", guild.id).n;
        const bl = ctx.db.all('SELECT * FROM atendimento_bloqueios WHERE guild = ? AND (expira_em IS NULL OR expira_em > ?) ORDER BY criado_em DESC LIMIT 15', guild.id, ctx.agora());
        return i.editReply({ embeds: [ctx.embed(`Atendimento · ${n} aberta(s)`, [ab.map((c) => `• <@${c.usuario}> ${c.topico ? `<#${c.topico}>` : '(sem tópico)'} ${c.apelacao ? '· apelação ' : ''}· ${quando(c.atualizado_em, 'R')}`).join('\n') || 'Nenhuma conversa aberta.', ...(bl.length ? ['', '**Bloqueados**', ...bl.map((b) => `• <@${b.usuario}> ${b.expira_em ? `até ${quando(b.expira_em)}` : 'permanente'}: ${cortar(b.motivo, 80)}`)] : [])].join('\n'))] });
      }
      const u = i.options.getUser('usuario');
      const uid = u?.id ?? porTopico(ctx, i.channelId)?.usuario;
      if (!uid) throw new Error('Informe o usuário ou use o comando dentro do tópico dele.');
      if (sub === 'fechar') { await fechar(ctx, guild, uid, i.member); return i.editReply('🔒 Conversa fechada.').catch(() => {}); }
      if (sub === 'bloquear') return i.editReply(await bloquear(ctx, guild, uid, i.member, i.options.getString('motivo'), lerPrazo(i.options.getString('duracao'))));
      if (sub === 'desbloquear') return i.editReply(await desbloquear(ctx, guild, uid, i.member));
      if (sub === 'transcricao') { const f = transcricao(ctx, guild, uid, i.options.getString('formato') ?? 'txt'); return i.editReply(f ? { files: [f] } : 'Não há mensagens guardadas dessa pessoa.'); }
      if (u.bot) throw new Error('Bots não recebem DM.');
      if (!ctx.cfg(guild.id, 'atendimento').ativo) throw new Error('O atendimento está desligado. Um administrador liga em `/config` > **Atendimento por DM**.');
      const texto = i.options.getString('mensagem');
      return emFila(ctx, guild.id, uid, async () => {
        const r = texto ? await responder(ctx, guild, uid, i.member, texto) : null;
        const t = await sincronizar(ctx, guild, uid, { estado: 'aberto' });
        return i.editReply(`${t} ${r?.erro ? `\n⚠️ Mensagem não entregue. ${r.erro}` : r ? 'Mensagem entregue.' : 'Escreva no tópico para a pessoa receber por DM.'}`);
      });
    },
  }, { dados: new SlashCommandBuilder().setName('falar-com-equipe').setDescription('Manda uma mensagem que só a equipe lê'), permissao: 'todos', semDefer: true, executar: (i) => i.showModal(modalFalar()) }],
  async componente(i, ctx) {
    const [, acao, uid] = i.customId.split(':');
    if (acao === 'srv' || acao === 'trocar') {
      if (i.inGuild()) return;
      const lista = await candidatos(ctx, i.user.id);
      if (acao === 'trocar') return i.reply(lista.length ? menuServidores(lista) : 'Não há outro servidor disponível.');
      const g = lista.find((c) => c.guild.id === i.values[0])?.guild;
      if (!g) return i.update({ content: 'Esse servidor não está mais disponível.', components: [] });
      lembrarEscolha(ctx, i.user.id, g.id);
      const { espera } = est(ctx); const pend = espera.get(i.user.id); espera.delete(i.user.id);
      await i.update({ content: pend ? `Falando com a equipe de **${g.name}**.` : `Certo. Suas próximas mensagens vão para a equipe de **${g.name}**.`, components: [] });
      for (const m of pend?.msgs ?? []) await entregar(ctx, g, m, null);
      return;
    }
    if (!i.inCachedGuild()) return;
    const { guild } = i;
    if (acao === 'falar') return i.showModal(modalFalar()); if (acao === 'falar-ok') { await i.deferReply({ flags: 64 }); return i.editReply(await falar(ctx, i, i.fields.getTextInputValue('texto').trim())); }
    if (!ctx.ehStaff(i.member)) return i.reply({ content: 'Só a equipe pode usar isso.', flags: 64 });
    if (acao.startsWith('aceitar') && !i.memberPermissions.has(P.BanMembers)) return i.reply({ content: 'Você precisa da permissão Banir membros.', flags: 64 });
    if (acao === 'bloquear') return i.showModal(modal(`at:bloquear-ok:${uid}`, 'Bloquear mensagens', ['motivo', 'Motivo (a pessoa vê)', true], ['duracao', 'Duração (vazio: permanente)', false, '12h, 7d']));
    if (acao === 'aceitar') return i.showModal(modal(`at:aceitar-ok:${uid}`, 'Aceitar apelação', ['texto', 'Mensagem para a pessoa (opcional)', true]));
    if (acao === 'recusar') return i.showModal(modal(`at:recusar-ok:${uid}`, 'Recusar apelação', ['texto', 'Mensagem para a pessoa (opcional)', true]));
    await i.deferReply({ flags: 64 });
    const campo = (n) => i.fields.getTextInputValue(n).trim();
    // Fechar arquiva o tópico; responder nele depois pode falhar, e tudo bem.
    if (acao === 'fechar') { await fechar(ctx, guild, uid, i.member); return i.editReply('🔒 Conversa fechada.').catch(() => {}); }
    if (['reabrir', 'prontas', 'enviar'].includes(acao) && !ctx.cfg(guild.id, 'atendimento').ativo) return i.editReply('O atendimento está desligado. Um administrador liga em `/config` > **Atendimento por DM**.');
    if (acao === 'reabrir') { await emFila(ctx, guild.id, uid, () => sincronizar(ctx, guild, uid, { estado: 'aberto' })); return i.editReply('Conversa reaberta.'); }
    if (acao === 'bloquear-ok') return i.editReply(await bloquear(ctx, guild, uid, i.member, campo('motivo'), lerPrazo(campo('duracao'))));
    if (acao === 'desbloquear') return i.editReply(await desbloquear(ctx, guild, uid, i.member));
    if (acao === 'aceitar-ok') return i.editReply(await aceitar(ctx, guild, uid, i.member, campo('texto')));
    if (acao === 'recusar-ok') return i.editReply(await recusar(ctx, guild, uid, i.member, campo('texto')));
    if (acao === 'historico') {
      const casos = ctx.db.all('SELECT * FROM casos WHERE guild = ? AND usuario = ? ORDER BY numero DESC LIMIT 15', guild.id, uid);
      const f = transcricao(ctx, guild, uid);
      return i.editReply({ embeds: [ctx.embed('Histórico', `<@${uid}>\n\n${casos.map((c) => LINHA_CASO(ctx, c)).join('\n') || 'Nenhum caso.'}`)], files: f ? [f] : [] });
    }
    const l = prontas(ctx, guild.id);
    if (acao === 'prontas') return i.editReply(l.length ? { components: [linha(new StringSelectMenuBuilder().setCustomId(`at:enviar:${uid}`).setPlaceholder('Escolha o que enviar').addOptions(l.map((r, n) => ({ value: String(n), label: cortar(r.titulo, 100), description: cortar(r.texto.replaceAll('\n', ' '), 100) }))))] } : 'Nenhuma resposta pronta. Crie em `/config` → Atendimento.');
    if (acao === 'enviar') {
      const r = l[Number(i.values[0])];
      if (!r) return i.editReply('Essa resposta não existe mais.');
      return emFila(ctx, guild.id, uid, async () => {
        const nome = (await ctx.client.users.fetch(uid).catch(() => null))?.username ?? '';
        const res = await responder(ctx, guild, uid, i.member, r.texto.replaceAll('{usuario}', nome).replaceAll('{servidor}', guild.name));
        if (res.erro) return i.editReply(`⚠️ Não entregue. ${res.erro}`);
        await sincronizar(ctx, guild, uid, { estado: 'aberto' });
        return i.editReply('✅ Enviada.');
      });
    }
  },
  eventos: {
    messageCreate(ctx, msg) {
      if (msg.author?.bot || msg.webhookId) return;
      if (msg.guildId) return mensagemNoTopico(ctx, msg);
      if (!msg.system) return receberDM(ctx, msg);
    },
    async messageUpdate(ctx, _antes, depois) {
      if (depois.guildId && !depois.channel?.isThread?.()) return;
      const l = depois.guildId ? ctx.db.get("SELECT * FROM atendimento_mensagens WHERE msg_topico = ? AND direcao IN ('staff', 'nota') AND guild = ?", depois.id, depois.guildId)
        : ctx.db.get("SELECT * FROM atendimento_mensagens WHERE msg_dm = ? AND direcao = 'usuario'", depois.id);
      const guild = l && ctx.client.guilds.cache.get(l.guild);
      if (!guild) return;
      const msg = depois.partial || depois.content == null ? await depois.fetch() : depois;
      if (msg.author?.id !== l.autor) return; // resposta pronta: a mensagem do tópico é do bot
      const texto = textoDe(msg);
      return emFila(ctx, l.guild, l.usuario, async () => {
        const novo = l.direcao === 'nota' ? texto.replace(/^\/\//, '').trim() : texto;
        const mudarTexto = () => ctx.db.run('UPDATE atendimento_mensagens SET original = COALESCE(original, conteudo), conteudo = ?, editada_em = ? WHERE id = ?', novo, ctx.agora(), l.id);
        if (novo === l.conteudo) return; // o Discord também avisa quando só a prévia do link muda
        if (l.direcao === 'nota') { mudarTexto(); return; }
        if (l.direcao === 'usuario') {
          if (bloqueio(ctx, l.guild, l.usuario)) return;
          mudarTexto();
          const t = await acharTopico(ctx, guild, conversa(ctx, l.guild, l.usuario));
          if (t && l.msg_topico) await t.messages.edit(l.msg_topico, { embeds: payloadLinha(ctx, ctx.db.get('SELECT * FROM atendimento_mensagens WHERE id = ?', l.id), msg.author).embeds }).catch((e) => console.error('[atendimento] edição:', e.message));
          return;
        }
        const autor = msg.member ?? await guild.members.fetch(msg.author.id).catch(() => null);
        if (!ctx.ehStaff(autor)) return;
        try {
          const dm = await (await ctx.client.users.fetch(l.usuario)).createDM();
          if (texto.startsWith('//')) { // virou nota: some da DM
            await dm.messages.delete(l.msg_dm);
            ctx.db.run("UPDATE atendimento_mensagens SET direcao = 'nota', conteudo = ?, msg_dm = NULL WHERE id = ?", texto.slice(2).trim(), l.id);
          } else { await dm.messages.edit(l.msg_dm, { embeds: [embedEquipe(ctx, guild, autor, texto)] }); mudarTexto(); }
        } catch (e) { await msg.reply({ content: `⚠️ A edição não chegou à pessoa. ${EXPLICA[e.code] ?? e.message}`, allowedMentions: { parse: [] } }); }
      });
    },
    async messageDelete(ctx, msg) {
      if (msg.guildId && !msg.channel?.isThread?.()) return;
      const l = msg.guildId ? ctx.db.get("SELECT * FROM atendimento_mensagens WHERE msg_topico = ? AND direcao = 'staff' AND guild = ? AND apagada = 0", msg.id, msg.guildId)
        : ctx.db.get("SELECT * FROM atendimento_mensagens WHERE msg_dm = ? AND direcao = 'usuario' AND apagada = 0", msg.id);
      const guild = l && ctx.client.guilds.cache.get(l.guild);
      if (!guild) return;
      return emFila(ctx, l.guild, l.usuario, async () => {
        ctx.db.run('UPDATE atendimento_mensagens SET apagada = 1 WHERE id = ?', l.id);
        if (l.direcao === 'staff') {
          await (await (await ctx.client.users.fetch(l.usuario)).createDM()).messages.delete(l.msg_dm).catch((e) => { if (e.code !== 10008) throw e; });
          return;
        }
        const t = await acharTopico(ctx, guild, conversa(ctx, l.guild, l.usuario));
        const atual = ctx.db.get('SELECT * FROM atendimento_mensagens WHERE id = ?', l.id);
        if (t && atual.msg_topico) await t.messages.edit(atual.msg_topico, { embeds: payloadLinha(ctx, atual, await ctx.client.users.fetch(l.usuario).catch(() => null)).embeds }).catch((e) => console.error('[atendimento] exclusão:', e.message));
      });
    },
    threadDelete(ctx, t) { ctx.db.run('UPDATE atendimento_conversas SET topico = NULL, cartao = NULL, recriar = 1 WHERE topico = ?', t.id); },
    channelDelete(ctx, c) {
      if (!c.guild || ctx.cfg(c.guild.id, 'atendimento').canal !== c.id) return;
      // A configuração fica: se um backup recriar o canal, ela passa a apontar para o novo.
      ctx.db.run('UPDATE atendimento_conversas SET topico = NULL, cartao = NULL, recriar = 1 WHERE guild = ? AND topico IS NOT NULL', c.guild.id);
    },
  },
  preparar(ctx) {
    ctx.bus.on('dm', ({ guild, usuarioId, mensagem }) => {
      if (!guild || !ctx.cfg(guild.id, 'atendimento').ativo) return;
      guardar(ctx, guild.id, usuarioId, { direcao: 'bot', conteudo: cortar(textoDoBot(mensagem), 4000), anexos: listaAnexos(mensagem), dm: mensagem.id });
      const tudo = ctx.cfg(guild.id, 'atendimento').abrirEm === 'tudo';
      emSegundo(emFila(ctx, guild.id, usuarioId, async () => {
        const conv = conversa(ctx, guild.id, usuarioId); const t = conv?.topico && guild.channels.cache.get(conv.topico);
        if (t && !t.archived) await postarPendentes(ctx, guild, usuarioId, t);
        else if (tudo && conv?.estado !== 'fechado' && cabeAbrir(ctx, guild.id)) await sincronizar(ctx, guild, usuarioId, {});
      }));
    });
    ctx.bus.on('dm-falhou', ({ guild, usuarioId, erro }) => {
      if (!guild || !ctx.cfg(guild.id, 'atendimento').ativo) return;
      guardar(ctx, guild.id, usuarioId, { direcao: 'bot', conteudo: `⚠️ Uma DM do bot não foi entregue: ${cortar(erro, 300)}` });
      emSegundo(emFila(ctx, guild.id, usuarioId, async () => {
        const conv = conversa(ctx, guild.id, usuarioId); const t = conv?.topico && guild.channels.cache.get(conv.topico);
        if (t && !t.archived) await postarPendentes(ctx, guild, usuarioId, t);
      }));
    });
    // A DM da punição sai antes deste evento, então já está no banco.
    ctx.bus.on('punicao', ({ guild, usuarioId }) => {
      const cfg = ctx.cfg(guild.id, 'atendimento');
      if (!cfg.ativo) return;
      ctx.db.run('DELETE FROM atendimento_escolhas WHERE usuario = ? AND guild <> ?', usuarioId, guild.id);
      emSegundo(emFila(ctx, guild.id, usuarioId, async () => {
        const conv = conversa(ctx, guild.id, usuarioId); const t = conv?.topico && guild.channels.cache.get(conv.topico);
        if (t && !t.archived) { await atualizarCartao(ctx, guild, usuarioId); return; }
        if (cfg.abrirEm === 'nunca' || !ctx.db.get('SELECT 1 AS x FROM atendimento_mensagens WHERE guild = ? AND usuario = ? AND postada = 0 AND criado_em > ?', guild.id, usuarioId, ctx.agora() - 5 * MIN)) return;
        if (cabeAbrir(ctx, guild.id)) await sincronizar(ctx, guild, usuarioId, {});
      }));
    });
  },
  tarefas: [
    { cada: 5 * MIN, async fn(ctx) {
      const e = est(ctx); const t = ctx.agora();
      for (const [k, r] of e.ritmo) if (t - r.ini > MIN) e.ritmo.delete(k);
      for (const [k, p] of e.espera) if (t - p.em > 30 * MIN) e.espera.delete(k);
      // Mensagens de membros que não chegaram ao tópico (sem permissão, Discord fora do ar).
      for (const p of ctx.db.all("SELECT DISTINCT guild, usuario FROM atendimento_mensagens WHERE postada = 0 AND direcao = 'usuario' AND criado_em BETWEEN ? AND ? LIMIT 20", t - 3 * DIA, t - MIN)) {
        const g = ctx.client.guilds.cache.get(p.guild);
        if (g?.available !== false && g && ctx.cfg(g.id, 'atendimento').ativo) await emFila(ctx, g.id, p.usuario, () => sincronizar(ctx, g, p.usuario, { estado: 'aberto' })).catch((err) => console.error('[atendimento] nova tentativa:', err.message));
      }
    } },
    { cada: 6 * HORA, fn(ctx) {
      for (const { guild } of ctx.db.all('SELECT DISTINCT guild FROM atendimento_conversas')) {
        const dias = ctx.cfg(guild, 'atendimento').retencaoDias;
        if (dias) ctx.db.run('DELETE FROM atendimento_mensagens WHERE guild = ? AND criado_em < ?', guild, ctx.agora() - dias * DIA);
      }
      ctx.db.run('DELETE FROM atendimento_escolhas WHERE em < ?', ctx.agora() - DIA);
    } },
  ],
  aoInstalar: 'fórum privado em que a equipe conversa com membros pela DM do bot',
  async instalar(guild, ctx) {
    const canal = await obterCanal(ctx, guild);
    ctx.salvarCfg(guild.id, 'atendimento', { ativo: true });
    return `Atendimento por DM ligado em ${canal}${canal.type === ChannelType.GuildForum ? '' : '\nℹ️ Não é um fórum: o Discord só permite fóruns em servidores com **Comunidade** ativada. Aqui, cada pessoa vira um tópico nesse canal de texto e tudo funciona igual. Para trocar: ative a Comunidade nas configurações do servidor, esvazie "Fórum da equipe" em `/config` → Atendimento e use `/instalar` de novo.'}`;
  },
  _interno: { candidatos, escolher, lerConvite, transcricao, garantirTopico, emFila },
};
