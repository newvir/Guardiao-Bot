// Punições, histórico, limpeza, trancas, denúncias e acompanhamento da equipe.
const {
  SlashCommandBuilder, ContextMenuCommandBuilder, ApplicationCommandType, ActionRowBuilder, ButtonBuilder, ButtonStyle: B,
  ModalBuilder, TextInputBuilder, TextInputStyle, StringSelectMenuBuilder, ChannelSelectMenuBuilder, UserSelectMenuBuilder, ChannelType, OverwriteType, PermissionFlagsBits: P, SnowflakeUtil,
} = require('discord.js');
const { MIN, HORA, DIA, cortar, lerDuracao, textoDuracao, quando } = require('../nucleo/util');
const { simples } = require('../nucleo/nomes');
const { nomeLegivel } = require('../nucleo/cartao');

const linha = (...c) => new ActionRowBuilder().addComponents(...c);
const botao = (id, rotulo, estilo = B.Secondary) => new ButtonBuilder().setCustomId(id).setLabel(rotulo).setStyle(estilo);
const semPing = { allowedMentions: { parse: [] } };
const POR_PAGINA = 8;
const GRAVES = ['kick', 'ban', 'softban', 'quarentena'];
const NOME_PERM = { ModerateMembers: 'Silenciar membros', KickMembers: 'Expulsar membros', BanMembers: 'Banir membros', ManageMessages: 'Gerenciar mensagens', ManageChannels: 'Gerenciar canais', ManageGuild: 'Gerenciar servidor', ManageRoles: 'Gerenciar cargos', CreateInstantInvite: 'Criar convite', ReadMessageHistory: 'Ver histórico', MoveMembers: 'Mover membros', MuteMembers: 'Silenciar membros na voz', ManageNicknames: 'Gerenciar apelidos' };
const PERM_TIPO = { timeout: 'ModerateMembers', liberar: 'ModerateMembers', quarentena: 'ModerateMembers', kick: 'KickMembers', ban: 'BanMembers', softban: 'BanMembers', desban: 'BanMembers' };

// ---- permissões de quem usa ----
function exigir(ctx, membro, perm, canal) {
  if (!ctx.ehStaff(membro)) throw new Error('Só a equipe pode usar isso.');
  if (!perm || (canal ? canal.permissionsFor(membro) : membro.permissions)?.has(P[perm])) return;
  const liberado = ['ModerateMembers', 'KickMembers', 'BanMembers', 'ManageMessages'].includes(perm) && ctx.cfg(membro.guild.id, 'moderacao').liberarStaff
    && ctx.cfg(membro.guild.id, 'geral').cargosStaff.some((id) => membro.roles.cache.has(id));
  if (!liberado) throw new Error(`Você precisa da permissão **${NOME_PERM[perm]}** para isso.`);
}
const textoObrigatorio = (t, nome = 'motivo') => { const v = String(t ?? '').trim(); if (!v) throw new Error(`Escreva o ${nome}.`); return v; };
function duracaoOpcional(txt) {
  if (!txt) return null;
  const d = lerDuracao(txt);
  if (!d) throw new Error('Duração inválida. Exemplos: `10m`, `2h`, `1d12h`, `7d`, `2sem`, `1mes`, `1a`.');
  return d;
}

// ---- dados à espera de confirmação ou de um modal ----
const pendentes = new Map();
function guardar(ctx, dados, prazo = 10 * MIN) {
  for (const [k, v] of pendentes) if (v.ate < ctx.agora()) pendentes.delete(k);
  while (pendentes.size >= 1000) pendentes.delete(pendentes.keys().next().value);
  const id = Math.random().toString(36).slice(2, 14);
  pendentes.set(id, { ...dados, ate: ctx.agora() + prazo });
  return id;
}
function resgatar(ctx, id, i) {
  const p = pendentes.get(id);
  if (p && (p.autor !== i.user.id || p.guild !== i.guildId)) return null;
  pendentes.delete(id);
  return p && p.ate >= ctx.agora() ? p : null;
}
const confirmar = (i, ctx, dados, rotulo) => {
  const id = guardar(ctx, { ...dados, autor: i.user.id, guild: i.guildId });
  return linha(botao(`mo:ok:${id}`, rotulo, B.Danger), botao(`mo:nao:${id}`, 'Cancelar'));
};

// ---- punir ----
async function punir(i, ctx, usuarioId, tipo, o) {
  const r = await ctx.punir(i.guild, usuarioId, tipo, i.member, o);
  if (!r.ok) throw new Error(`Não foi possível: ${r.erro}.`);
  return `✅ Caso **#${r.caso}** · ${ctx.NOME_TIPO[tipo]} de <@${usuarioId}>${['timeout', 'ban'].includes(tipo) ? ` · ${textoDuracao(o.duracao ?? null)}` : ''}\nMensagem privada: ${r.dm ? 'entregue' : 'não chegou'}${o.convite ? (r.convite ? ' · com convite' : ' · ⚠️ não consegui criar o convite') : ''}${r.aviso ? `\n⚠️ ${r.aviso}` : ''}`;
}
function mensagemMenor(ctx, guild, duracao) {
  const c = ctx.cfg(guild.id, 'moderacao'); const at = ctx.cfg(guild.id, 'atendimento');
  return [
    '**Este servidor é só para maiores de 18 anos.** A equipe entendeu que você ainda não tem essa idade.',
    'A regra existe porque as conversas e o conteúdo daqui são pensados para adultos, e ela protege quem é menor de idade.',
    ...(c.menorTexto ? [cortar(c.menorTexto, 900)] : []),
    '**Isto não é uma punição por mau comportamento.** Você não fez nada de errado com a comunidade.',
    `O banimento é retirado automaticamente em ${quando(ctx.agora() + duracao, 'D')}. Se você já tiver 18 anos nessa data, pode voltar.`,
    // Com servidor de contestação, o núcleo já acrescenta o convite no fim da DM.
    `**Foi engano?** ${c.contestacao ? `Fale com a equipe: ${c.contestacao}. ` : at?.ativo && at.conviteApelacao ? 'Conte para a equipe pelo caminho abaixo. ' : 'Procure alguém da equipe e explique. '}Não envie documentos.`,
  ].join('\n\n');
}

// ---- avisos acumulados ----
const ACOES = { silenciar: 'timeout', timeout: 'timeout', expulsar: 'kick', kick: 'kick', banir: 'ban', ban: 'ban', quarentena: 'quarentena' };
function lerDegraus(texto) {
  const lista = [];
  for (const l of String(texto ?? '').split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean)) {
    const m = /^(\d{1,3})\s*[=:-]?\s*([a-z]+)\s*(.*)$/i.exec(l);
    const tipo = ACOES[m?.[2].toLowerCase()];
    if (!tipo || !Number(m[1])) throw new Error(`Não entendi "${cortar(l, 40)}". Exemplo: 3 = silenciar 1h`);
    if (m[3] && !['timeout', 'ban'].includes(tipo)) throw new Error(`"${cortar(l, 40)}": só silenciar e banir têm duração.`);
    const duracao = m[3] ? lerDuracao(m[3]) : null;
    if (m[3] && !duracao) throw new Error(`Duração inválida em "${cortar(l, 40)}".`);
    if (lista.some((d) => d.avisos === Number(m[1]))) throw new Error(`Há dois degraus para ${m[1]} avisos.`);
    lista.push({ avisos: Number(m[1]), tipo, duracao });
  }
  if (lista.length > 10) throw new Error('Use no máximo 10 degraus.');
  return lista.sort((a, b) => a.avisos - b.avisos);
}
const validarDegraus = (t) => { try { lerDegraus(t); return null; } catch (e) { return e.message; } };

async function aoPunir(ctx, { guild, usuarioId, tipo, caso, autorId }) {
  if (autorId !== ctx.client.user.id) await vigiarEquipe(ctx, guild, autorId);
  const c = ctx.cfg(guild.id, 'moderacao');
  if (tipo !== 'aviso' || !c.avisosAtivo) return;
  const degraus = lerDegraus(c.degraus);
  if (!degraus.length) return;
  // Conta só até este caso: dois avisos quase juntos não disparam o mesmo degrau.
  const { n } = ctx.db.get("SELECT COUNT(*) AS n FROM casos WHERE guild = ? AND usuario = ? AND tipo = 'aviso' AND anulado = 0 AND criado_em >= ? AND numero <= ?", guild.id, usuarioId, ctx.agora() - c.avisosDias * DIA, caso);
  const ultimo = degraus.at(-1);
  const d = degraus.find((x) => x.avisos === n) ?? (n > ultimo.avisos ? ultimo : null);
  if (!d || !ctx.db.run('INSERT INTO moderacao_degraus VALUES (?, ?, ?) ON CONFLICT DO NOTHING', guild.id, caso, ctx.agora()).changes) return;
  // Não encurta uma punição maior que já esteja valendo.
  if (d.tipo === 'timeout') {
    const t = ctx.db.get("SELECT expira_em FROM temporarias WHERE guild = ? AND usuario = ? AND tipo = 'timeout'", guild.id, usuarioId);
    if (t && (t.expira_em == null || (d.duracao && t.expira_em >= ctx.agora() + d.duracao))) return;
  }
  if (d.tipo === 'ban' && await guild.bans.fetch(usuarioId).catch(() => null)) return;
  const r = await ctx.punir(guild, usuarioId, d.tipo, null, { motivo: `${n} avisos em ${c.avisosDias} dias`, duracao: d.duracao, origem: 'avisos acumulados', convite: d.tipo === 'kick' && c.conviteKick });
  if (!r.ok) await ctx.alertar(guild, 'Ação por avisos não aplicada', `<@${usuarioId}> chegou a **${n}** avisos, mas não apliquei "${ctx.NOME_TIPO[d.tipo]}": ${r.erro}.`);
}

// ---- equipe ----
const alertasEquipe = new Map();
async function vigiarEquipe(ctx, guild, autorId) {
  const c = ctx.cfg(guild.id, 'moderacao');
  if (!c.equipeAtivo || !autorId || autorId === ctx.client.user.id) return;
  const { n } = ctx.db.get(`SELECT COUNT(*) AS n FROM casos WHERE guild = ? AND autor = ? AND criado_em >= ? AND anulado = 0 AND tipo IN (${GRAVES.map((g) => `'${g}'`).join(',')})`, guild.id, autorId, ctx.agora() - c.equipeMinutos * MIN);
  if (n < c.equipeQtd) return;
  const k = `${guild.id}:${autorId}`;
  if ((alertasEquipe.get(k) ?? 0) > ctx.agora()) return;
  for (const [a, ate] of alertasEquipe) if (ate <= ctx.agora()) alertasEquipe.delete(a);
  alertasEquipe.set(k, ctx.agora() + c.equipeMinutos * MIN);
  await ctx.alertar(guild, 'Muitas punições de um moderador', `<@${autorId}> aplicou **${n}** expulsões, banimentos ou quarentenas em ${c.equipeMinutos} min.\nPode ser resposta a uma invasão ou uma conta comprometida. **Nada foi bloqueado**, só estou avisando.`, 'grave');
}

// ---- histórico e casos ----
const paginas = (total) => Math.max(1, Math.ceil(total / POR_PAGINA));
const navegar = (base, p, total) => [botao(`${base}:${p - 1}`, '◀').setDisabled(p <= 0), botao(`${base}:${p + 1}`, '▶').setDisabled(p >= paginas(total) - 1)];
function textoCaso(ctx, c, max = 160) {
  const t = `**#${c.numero} · ${ctx.NOME_TIPO[c.tipo] ?? c.tipo}** · ${quando(c.criado_em, 'd')} · <@${c.autor}>${c.expira_em ? ` · até ${quando(c.expira_em, 'd')}` : ''}`;
  return `${c.anulado ? `~~${t}~~ (anulado)` : t}\n${cortar(c.motivo, max).replaceAll('\n', ' ')}`;
}
function telaHistorico(ctx, guildId, usuarioId, pagina) {
  const contagem = ctx.db.all('SELECT tipo, SUM(anulado = 0) AS n, COUNT(*) AS t FROM casos WHERE guild = ? AND usuario = ? GROUP BY tipo', guildId, usuarioId);
  const total = contagem.reduce((s, x) => s + x.t, 0);
  const { n: notas } = ctx.db.get('SELECT COUNT(*) AS n FROM moderacao_notas WHERE guild = ? AND usuario = ?', guildId, usuarioId);
  const p = Math.min(Math.max(pagina, 0), paginas(total) - 1);
  const casos = ctx.db.all('SELECT * FROM casos WHERE guild = ? AND usuario = ? ORDER BY numero DESC LIMIT ? OFFSET ?', guildId, usuarioId, POR_PAGINA, p * POR_PAGINA);
  const resumo = contagem.filter((x) => x.n).map((x) => `${ctx.NOME_TIPO[x.tipo] ?? x.tipo}: **${x.n}**`).join(' · ');
  return {
    embeds: [ctx.embed('Histórico', [`<@${usuarioId}> (\`${usuarioId}\`)`, resumo || 'Nenhum caso válido.', '', ...casos.map((c) => textoCaso(ctx, c)), ...(total ? ['', `Página ${p + 1} de ${paginas(total)} · ${total} casos`] : [])].join('\n'))],
    components: [linha(...navegar(`mo:h:${usuarioId}`, p, total), botao(`mo:n:${usuarioId}:0`, `Notas (${notas})`).setDisabled(!notas))], ...semPing,
  };
}
function telaNotas(ctx, guildId, usuarioId, pagina) {
  const { n: total } = ctx.db.get('SELECT COUNT(*) AS n FROM moderacao_notas WHERE guild = ? AND usuario = ?', guildId, usuarioId);
  const p = Math.min(Math.max(pagina, 0), paginas(total) - 1);
  const notas = ctx.db.all('SELECT * FROM moderacao_notas WHERE guild = ? AND usuario = ? ORDER BY id DESC LIMIT ? OFFSET ?', guildId, usuarioId, POR_PAGINA, p * POR_PAGINA);
  return {
    embeds: [ctx.embed('Notas da equipe', [`<@${usuarioId}> (\`${usuarioId}\`)`, '', ...notas.map((n) => `**${n.id}** · ${quando(n.criado_em, 'd')} · <@${n.autor}>\n${cortar(n.texto, 400)}`), ...(notas.length ? [] : ['Nenhuma nota.'])].join('\n'))],
    components: [linha(...navegar(`mo:n:${usuarioId}`, p, total), botao(`mo:h:${usuarioId}:0`, 'Casos'))], ...semPing,
  };
}
const lerCaso = (ctx, guildId, numero) => { const c = ctx.db.get('SELECT * FROM casos WHERE guild = ? AND numero = ?', guildId, numero); if (!c) throw new Error(`Não existe o caso #${numero}.`); return c; };
async function anularCaso(i, ctx, numero, motivo) {
  const c = lerCaso(ctx, i.guildId, numero);
  exigir(ctx, i.member, PERM_TIPO[c.tipo]);
  if (c.usuario === i.user.id) throw new Error('Você não pode anular um caso seu.');
  if (c.anulado) throw new Error(`O caso #${numero} já estava anulado.`);
  ctx.db.run('UPDATE casos SET anulado = 1 WHERE guild = ? AND numero = ?', i.guildId, numero);
  await ctx.log(i.guild, `Caso #${numero} anulado`, `**Usuário:** <@${c.usuario}> (\`${c.usuario}\`)\n**Tipo:** ${ctx.NOME_TIPO[c.tipo] ?? c.tipo}\n**Por:** <@${i.user.id}>\n**Motivo:** ${motivo}`, 'ok');
  const valendo = c.tipo === 'quarentena' ? ctx.emQuarentena(i.guildId, c.usuario) : c.tipo === 'ban' || Boolean(ctx.db.get('SELECT 1 AS x FROM temporarias WHERE guild = ? AND caso = ? AND tipo = ?', i.guildId, numero, c.tipo));
  return `✅ Caso **#${numero}** anulado. Ele não conta mais no histórico.${valendo ? '\n⚠️ Isso não retira a punição em si. Para isso, use /perdoar.' : ''}`;
}

// ---- limpar ----
const LIMITE_BULK = 14 * DIA - 10 * MIN;
const TEM_LINK = /https?:\/\/|discord\.gg\//i;
async function coletar(ctx, canal, { max, serve, desde = 0, paginas: nPag, fixadas }) {
  const limite = Math.max(desde, ctx.agora() - LIMITE_BULK);
  const ids = []; let before; let antigas = false; let fixas = 0;
  for (let p = 0; p < nPag && ids.length < max; p++) {
    const lote = [...(await canal.messages.fetch({ limit: 100, ...(before ? { before } : {}) })).values()].sort((a, b) => b.createdTimestamp - a.createdTimestamp);
    if (!lote.length) break;
    before = lote.at(-1).id;
    for (const m of lote) {
      if (ids.length >= max) break;
      if (m.createdTimestamp < limite) { antigas = limite > desde; return { ids, antigas, fixas }; }
      if (!serve(m) || m.deletable === false) continue;
      if (m.pinned && !fixadas) { fixas++; continue; }
      ids.push(m.id);
    }
    if (lote.length < 100) break;
  }
  return { ids, antigas, fixas };
}
async function apagar(canal, ids) {
  for (let n = 0; n < ids.length; n += 100) await canal.bulkDelete(ids.slice(n, n + 100), true);
  return ids.length;
}
const canaisDeRegistro = (ctx, guildId) => { const g = ctx.cfg(guildId, 'geral'); const r = ctx.cfg(guildId, 'registros'); return [g.canalLogs, g.canalAlertas, ...Object.keys(r).filter((k) => k.endsWith('Canal')).map((k) => r[k])].filter(Boolean); };

const TIPOS_LIMPAR = [ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildVoice, ChannelType.GuildStageVoice, ChannelType.PublicThread, ChannelType.PrivateThread, ChannelType.AnnouncementThread];
const VER_E_APAGAR = [P.ViewChannel, P.ReadMessageHistory, P.ManageMessages];
const ehRegistro = (ctx, canal) => { const l = canaisDeRegistro(ctx, canal.guild.id); return l.includes(canal.id) || (canal.isThread?.() && l.includes(canal.parentId)); };
// Confere quem pede e o próprio bot, canal por canal. Lança o motivo.
function autorizarLimpeza(ctx, membro, canal) {
  exigir(ctx, membro, 'ManageMessages', canal);
  if (!canal.permissionsFor(membro)?.has(P.ViewChannel)) throw new Error(`Você não vê ${canal}.`);
  if (ehRegistro(ctx, canal) && !membro.permissions.has(P.Administrator)) throw new Error('Só administradores podem limpar os canais de registro.');
  if (!canal.permissionsFor(canal.guild.members.me)?.has(VER_E_APAGAR)) throw new Error(`Preciso de Ver canal, Ver histórico e Gerenciar mensagens em ${canal}.`);
}
const canaisDoComando = (i) => [...new Map(['canal', 'canal2', 'canal3', 'canal4', 'canal5'].map((n) => i.options.getChannel(n)).filter(Boolean).map((c) => [c.id, c])).values()];
// Junta as mensagens de vários canais. noTotal: a quantidade vale para a soma, ficando com as mais recentes.
async function juntar(ctx, canais, { quantidade, noTotal = false, ...o }) {
  const r = { por: [], n: 0, antigas: false, fixas: 0, falhas: [] }; let todas = [];
  for (const canal of canais) {
    try { const x = await coletar(ctx, canal, { max: quantidade, ...o }); todas.push(...x.ids.map((id) => ({ id, canal }))); r.antigas ||= x.antigas; r.fixas += x.fixas; } catch (e) { r.falhas.push(`${canal}: ${e.message}`); }
  }
  if (noTotal) todas = todas.sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? 1 : -1)).slice(0, quantidade);
  for (const canal of canais) { const ids = todas.filter((x) => x.canal.id === canal.id).map((x) => x.id); if (ids.length) r.por.push({ canal, ids }); }
  r.n = todas.length; return r;
}
async function apagarJuntas(ctx, guild, r, { por, titulo = 'Mensagens limpas', detalhes }) {
  const feito = []; let n = 0;
  for (const { canal, ids } of r.por) { try { const k = await apagar(canal, ids); n += k; feito.push(`${canal} (${k})`); } catch (e) { r.falhas.push(`${canal}: ${e.message}`); } }
  if (n) await ctx.log(guild, titulo, `**Por:** <@${por}>\n**Apagadas:** ${n}\n**Canais:** ${cortar(feito.join(' '), 1500)}${detalhes ? `\n**Filtros:** ${detalhes}` : ''}`, 'aviso');
  const onde = feito.length === 1 ? ` em ${r.por.find((x) => feito[0].startsWith(`${x.canal} `)).canal}` : feito.length ? ` em ${feito.length} canais: ${cortar(feito.join(' '), 900)}` : '';
  return cortar([`✅ ${n} ${n === 1 ? 'mensagem apagada' : 'mensagens apagadas'}${onde}.`, r.fixas && `📌 Mantive ${r.fixas} fixadas.`, r.antigas && AVISO_ANTIGAS, r.falhas.length && `⚠️ Falhas em ${r.falhas.length}: ${r.falhas.slice(0, 5).join('; ')}`].filter(Boolean).join('\n'), 1900);
}
const AVISO_ANTIGAS = '⚠️ O Discord não deixa apagar em lote mensagens com mais de 14 dias. Ignorei as mais antigas.';
function filtroDe({ usuarios = [], texto, bots, anexos, links }) {
  const t = texto?.toLowerCase();
  return (m) => (!usuarios.length || usuarios.includes(m.author?.id)) && (!t || m.content?.toLowerCase().includes(t)) && (!bots || m.author?.bot) && (!anexos || m.attachments?.size) && (!links || TEM_LINK.test(m.content ?? ''));
}
const descreverFiltro = ({ usuarios = [], texto, bots, anexos, links, periodo }) => [usuarios.length && `de ${usuarios.map((x) => `<@${x}>`).join(' ')}`, texto && `texto "${cortar(texto, 80)}"`, bots && 'só bots', anexos && 'só anexos', links && 'só links', periodo && `últimos ${textoDuracao(periodo)}`].filter(Boolean).join(', ');
const comTravaSeVarios = (ctx, gid, canais, fn) => (canais.length > 1 ? ctx.comTrava(gid, 'limpeza de mensagens', fn) : fn());

async function limparCanal(i, ctx) {
  const escolhidos = canaisDoComando(i); const canais = escolhidos.length ? escolhidos : [i.channel];
  for (const c of canais) autorizarLimpeza(ctx, i.member, c);
  const usuario = i.options.getUser('usuario'); const [bots, anexos, links] = ['so_bots', 'so_anexos', 'so_links'].map((n) => i.options.getBoolean(n));
  const f = { usuarios: usuario ? [usuario.id] : [], texto: i.options.getString('texto'), bots, anexos, links, periodo: duracaoOpcional(i.options.getString('periodo')) };
  return comTravaSeVarios(ctx, i.guildId, canais, async () => {
    const r = await juntar(ctx, canais, { quantidade: i.options.getInteger('quantidade'), desde: f.periodo ? ctx.agora() - f.periodo : 0, paginas: 10, fixadas: i.options.getBoolean('incluir_fixadas') ?? false, serve: filtroDe(f) });
    return i.editReply({ content: await apagarJuntas(ctx, i.guild, r, { por: i.user.id, detalhes: descreverFiltro(f) }), ...semPing });
  });
}
async function limparUsuario(i, ctx) {
  exigir(ctx, i.member, 'ManageMessages');
  const usuario = i.options.getUser('usuario');
  if (usuario.id === ctx.client.user.id) throw new Error('Isso apagaria painéis e registros do bot. Limpe canal por canal.');
  const quantidade = i.options.getInteger('quantidade'); const periodo = duracaoOpcional(i.options.getString('periodo'));
  // Com quantidade e sem período, valem as últimas da pessoa, de quando forem (até os 14 dias do Discord).
  const janela = Math.min(periodo ?? (quantidade ? LIMITE_BULK : DIA), LIMITE_BULK);
  const desde = ctx.agora() - janela; const maxCanais = ctx.cfg(i.guildId, 'moderacao').limparCanais;
  const escolhidos = canaisDoComando(i); for (const c of escolhidos) autorizarLimpeza(ctx, i.member, c);
  const eu = i.guild.members.me; const recente = (c) => SnowflakeUtil.timestampFrom(c.lastMessageId);
  // lastMessageId diz de graça quais canais tiveram conversa na janela.
  const canais = escolhidos.length ? escolhidos : [...i.guild.channels.cache.values()].filter((c) => c.isTextBased?.() && c.lastMessageId && recente(c) >= desde && (i.member.permissions.has(P.Administrator) || !ehRegistro(ctx, c))
    && c.permissionsFor(eu)?.has(VER_E_APAGAR) && c.permissionsFor(i.member)?.has([P.ViewChannel, P.ManageMessages])).sort((a, b) => recente(b) - recente(a));
  return ctx.comTrava(i.guildId, 'limpeza de mensagens', async () => {
    const paginas = escolhidos.length ? 10 : 3;
    const r = await juntar(ctx, canais.slice(0, maxCanais), { quantidade: quantidade ?? (escolhidos.length ? 1000 : 300), noTotal: Boolean(quantidade), desde, paginas, fixadas: false, serve: (m) => m.author?.id === usuario.id });
    r.antigas = false; // a janela já é explicada abaixo
    const t = await apagarJuntas(ctx, i.guild, r, { por: i.user.id, titulo: 'Mensagens de um usuário limpas', detalhes: descreverFiltro({ usuarios: [usuario.id], periodo: janela }) });
    return i.editReply({ content: cortar([t, quantidade && r.n < quantidade && `Só achei ${r.n} de <@${usuario.id}> nos últimos ${textoDuracao(Math.ceil(janela / HORA) * HORA)}.`, canais.length > maxCanais && `⚠️ Olhei os ${maxCanais} canais mais recentes de ${canais.length}.`, `Olhei até ${paginas * 100} mensagens recentes por canal.`].filter(Boolean).join('\n'), 1990), ...semPing });
  });
}

// ---- painel de limpeza: vários canais e pessoas, com contagem antes de apagar ----
const FILTROS = { bots: 'Só de bots', anexos: 'Só com anexos', links: 'Só com links', fixadas: 'Apagar também as fixadas', noTotal: 'Contar a quantidade no total, não por canal' };
const espiar = (ctx, id, i) => { const p = pendentes.get(id); return p && p.autor === i.user.id && p.guild === i.guildId && p.ate >= ctx.agora() ? p : null; };
function telaLimpar(ctx, id, p, aviso) {
  const canais = new ChannelSelectMenuBuilder().setCustomId(`mo:l:canais:${id}`).setPlaceholder('Canais ou categorias (até 25)').setMinValues(1).setMaxValues(25).setChannelTypes(...TIPOS_LIMPAR, ChannelType.GuildCategory);
  if (p.canais.length) canais.setDefaultChannels(p.canais);
  const pessoas = new UserSelectMenuBuilder().setCustomId(`mo:l:pessoas:${id}`).setPlaceholder('De quem? Vazio = todos').setMinValues(0).setMaxValues(10);
  if (p.usuarios.length) pessoas.setDefaultUsers(p.usuarios);
  return { content: '', ...semPing, embeds: [ctx.embed('Limpar mensagens (nada foi apagado ainda)', [aviso, `**Quantidade:** ${p.quantidade} ${p.filtros.includes('noTotal') ? 'no total' : 'em cada canal'}`, `**Período:** ${p.periodo ? `últimos ${textoDuracao(p.periodo)}` : 'qualquer (até 14 dias)'}`, `**Texto:** ${p.texto ? `contém "${cortar(p.texto, 100)}"` : 'qualquer'}`, '', 'Escolha abaixo e toque em **Procurar**. Eu mostro quantas achei antes de apagar.'].filter((x) => x != null).join('\n'))],
    components: [linha(canais), linha(pessoas), linha(new StringSelectMenuBuilder().setCustomId(`mo:l:filtros:${id}`).setPlaceholder('Filtros').setMinValues(0).setMaxValues(5).addOptions(Object.entries(FILTROS).map(([value, label]) => ({ value, label, default: p.filtros.includes(value) })))),
      linha(botao(`mo:l:ajustes:${id}`, 'Quantidade, período e texto'), botao(`mo:l:procurar:${id}`, 'Procurar', B.Primary).setDisabled(!p.canais.length), botao(`mo:nao:${id}`, 'Cancelar'))] };
}
const telaAchadas = (ctx, id, r, voltar, detalhes) => ({ content: '', ...semPing, embeds: [ctx.embed(r.n ? `Apagar ${r.n} ${r.n === 1 ? 'mensagem' : 'mensagens'}?` : 'Nenhuma mensagem encontrada', cortar([r.por.map((x) => `${x.canal}: **${x.ids.length}**`).join('\n'), detalhes && `**Filtros:** ${detalhes}`, r.fixas && `📌 ${r.fixas} fixadas ficam.`, r.antigas && AVISO_ANTIGAS, r.falhas.length && `⚠️ Não olhei: ${r.falhas.slice(0, 5).join('; ')}`, r.n && '**Não dá para desfazer.**'].filter(Boolean).join('\n\n'), 3900), r.n ? 'grave' : 'aviso')],
  components: [linha(...(r.n ? [botao(`mo:l:apagar:${id}`, `Apagar ${r.n}`, B.Danger)] : []), ...(voltar ? [botao(`mo:l:voltar:${id}`, 'Voltar')] : []), botao(`mo:nao:${id}`, 'Cancelar'))] });
async function painelLimpar(i, ctx, acao, id) {
  const p = espiar(ctx, id, i); if (!p) return i.update({ content: 'Este painel expirou. Use `/limpar painel` de novo.', embeds: [], components: [] });
  if (acao === 'canais') { p.canais = [...i.values]; return i.update(telaLimpar(ctx, id, p)); }
  if (acao === 'pessoas') { p.usuarios = [...i.values]; return i.update(telaLimpar(ctx, id, p)); }
  if (acao === 'filtros') { p.filtros = [...i.values]; return i.update(telaLimpar(ctx, id, p)); }
  if (acao === 'voltar') { p.r = null; return i.update(telaLimpar(ctx, id, p)); }
  if (acao === 'ajustes') {
    const campo = (nome, rotulo, valor, max, dica) => { const t = new TextInputBuilder().setCustomId(nome).setLabel(rotulo).setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(max).setPlaceholder(dica); if (valor) t.setValue(String(valor)); return linha(t); };
    return i.showModal(new ModalBuilder().setCustomId(`mo:l:salvar:${id}`).setTitle('Limpar mensagens').addComponents(campo('quantidade', 'Quantas (1 a 500)', p.quantidade, 3, '50'), campo('periodo', 'Só as recentes (vazio = qualquer)', p.periodoTxt, 20, '30m, 2h, 1d12h, 7d'), campo('texto', 'Que contenham (vazio = qualquer)', p.texto, 100, 'Uma palavra ou frase')));
  }
  if (acao === 'salvar') {
    const [q, per, txt] = ['quantidade', 'periodo', 'texto'].map((n) => i.fields.getTextInputValue(n).trim()); const n = Number(q || 50);
    if (!Number.isInteger(n) || n < 1 || n > 500) return i.update(telaLimpar(ctx, id, p, '⚠️ A quantidade vai de 1 a 500. Nada mudou.\n'));
    if (per && !lerDuracao(per)) return i.update(telaLimpar(ctx, id, p, '⚠️ Período inválido. Exemplos: `30m`, `2h`, `1d12h`, `7d`. Nada mudou.\n'));
    Object.assign(p, { quantidade: n, periodo: per ? lerDuracao(per) : null, periodoTxt: per, texto: txt || null }); return i.update(telaLimpar(ctx, id, p));
  }
  if (acao === 'procurar') {
    const alvos = new Map(); const fora = [];
    for (const c of p.canais.map((x) => i.guild.channels.cache.get(x)).filter(Boolean)) {
      const filhos = c.type === ChannelType.GuildCategory ? [...i.guild.channels.cache.values()].filter((x) => x.parentId === c.id && TIPOS_LIMPAR.includes(x.type) && x.permissionsFor(i.member)?.has(P.ViewChannel)) : [c];
      for (const x of filhos) { try { autorizarLimpeza(ctx, i.member, x); alvos.set(x.id, x); } catch (e) { fora.push(`${x}: ${e.message}`); } }
    }
    if (!alvos.size) return i.update(telaLimpar(ctx, id, p, `⚠️ ${cortar(fora.slice(0, 5).join('\n') || 'Não há canais para olhar aí.', 900)}\n`));
    const lista = [...alvos.values()]; if (lista.length > 50) fora.push(`${lista.length - 50} canais além do limite de 50`);
    await i.update({ content: `Procurando em ${Math.min(lista.length, 50)} ${lista.length === 1 ? 'canal' : 'canais'}…`, embeds: [], components: [] });
    const f = { usuarios: p.usuarios, texto: p.texto, periodo: p.periodo, ...Object.fromEntries(['bots', 'anexos', 'links'].map((k) => [k, p.filtros.includes(k)])) };
    const r = await juntar(ctx, lista.slice(0, 50), { quantidade: p.quantidade, noTotal: p.filtros.includes('noTotal'), desde: p.periodo ? ctx.agora() - p.periodo : 0, paginas: lista.length > 10 ? 3 : 10, fixadas: p.filtros.includes('fixadas'), serve: filtroDe(f) });
    r.falhas.unshift(...fora); p.r = r; p.detalhes = descreverFiltro(f); p.ate = ctx.agora() + 10 * MIN;
    return i.editReply(telaAchadas(ctx, id, r, true, p.detalhes));
  }
  if (acao !== 'apagar' || !p.r) return i.update(telaLimpar(ctx, id, p));
  const { r } = p; pendentes.delete(id); // antes de qualquer espera: dois cliques não apagam duas vezes
  r.falhas = []; r.por = r.por.filter((x) => { try { autorizarLimpeza(ctx, i.member, x.canal); return true; } catch (e) { r.falhas.push(e.message); return false; } });
  await i.update({ content: 'Apagando…', embeds: [], components: [] });
  return comTravaSeVarios(ctx, i.guildId, r.por, async () => i.editReply({ content: await apagarJuntas(ctx, i.guild, r, { por: i.user.id, detalhes: p.detalhes }), ...semPing }));
}
async function apagarDaqui(i, ctx) {
  const m = i.targetMessage; const canal = i.guild.channels.cache.get(m.channelId) ?? i.channel; autorizarLimpeza(ctx, i.member, canal);
  const r = await juntar(ctx, [canal], { quantidade: 1000, desde: m.createdTimestamp, paginas: 10, fixadas: false, serve: (x) => BigInt(x.id) >= BigInt(m.id) });
  const id = guardar(ctx, { autor: i.user.id, guild: i.guildId, r, detalhes: `de uma mensagem para baixo${r.n >= 1000 ? ' (só as 1000 mais recentes)' : ''}` });
  return i.editReply(telaAchadas(ctx, id, r, false, pendentes.get(id).detalhes));
}

// ---- botão direito > Apps > Punir ----
const ACOES_MENU = [['aviso', 'Avisar', B.Secondary], ['timeout', 'Silenciar', B.Secondary], ['quarentena', 'Quarentena', B.Primary], ['kick', 'Expulsar', B.Danger], ['ban', 'Banir', B.Danger]];
const telaPunir = (ctx, i, uid) => {
  const n = ctx.db.get('SELECT COUNT(*) AS n FROM casos WHERE guild = ? AND usuario = ? AND anulado = 0', i.guildId, uid).n;
  return { ...semPing, embeds: [ctx.embed('Punir', `<@${uid}> (\`${uid}\`)\nCasos válidos: **${n}**\n\nEscolha a ação. Depois eu peço o motivo.`, 'aviso')], components: [linha(...ACOES_MENU.map(([t, nome, est]) => botao(`mo:pu:${t}:${uid}`, nome, est))), linha(botao(`mo:h:${uid}:0`, 'Ver histórico'))] };
};
function modalPunir(i, ctx, tipo, uid) {
  exigir(ctx, i.member, PERM_TIPO[tipo]); const campos = [linha(new TextInputBuilder().setCustomId('motivo').setLabel('Motivo (a pessoa vai ler)').setStyle(TextInputStyle.Paragraph).setMaxLength(1000).setRequired(true))];
  if (['timeout', 'ban'].includes(tipo)) campos.push(linha(new TextInputBuilder().setCustomId('duracao').setLabel('Duração (vazio = permanente)').setPlaceholder('10m, 2h, 7d, 1mes').setStyle(TextInputStyle.Short).setMaxLength(20).setRequired(false)));
  return i.showModal(new ModalBuilder().setCustomId(`mo:pm:${tipo}:${uid}`).setTitle(ACOES_MENU.find(([t]) => t === tipo)[1]).addComponents(...campos));
}
async function enviarPunir(i, ctx, tipo, uid) {
  exigir(ctx, i.member, PERM_TIPO[tipo]); await i.deferReply({ flags: 64 });
  const comPrazo = ['timeout', 'ban'].includes(tipo); const o = { motivo: textoObrigatorio(i.fields.getTextInputValue('motivo')), ...(comPrazo ? { duracao: duracaoOpcional(i.fields.getTextInputValue('duracao').trim()) } : {}), convite: tipo === 'kick' && ctx.cfg(i.guildId, 'moderacao').conviteKick };
  return i.editReply({ content: await punir(i, ctx, uid, tipo, o), ...semPing });
}

// ---- apelidos ----
const SEM_ENFEITE = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\ufe0f\u200d\s]/gu;
// Ruim de ler ou de marcar: sem letras comuns, ou com mais de um terço de símbolos e letras enfeitadas.
function dificil(nome) { const l = [...nome.replace(SEM_ENFEITE, '')]; const bons = l.filter((c) => /[\p{Script=Latin}\p{N}_.\-]/u.test(c) && c.normalize('NFKC') === c).length; return !/[\p{Script=Latin}\p{N}]/u.test(l.join('').normalize('NFKC')) || !bons || (l.length - bons) / l.length > 0.34; }
const apelidoLimpo = (m) => { const t = cortar(nomeLegivel(simples(m.displayName).replace(/[\u0300-\u036f]{2,}/g, ''), m.user.username), 32); return /[\p{L}\p{N}]/u.test(t) ? t : 'Membro'; };
function barrarApelido(i, m) {
  if (m.id === i.guild.ownerId) return 'o Discord não deixa mudar o apelido do dono'; if (m.id !== i.user.id && i.user.id !== i.guild.ownerId && m.roles.highest.comparePositionTo(i.member.roles.highest) >= 0) return 'o cargo dessa pessoa é igual ou maior que o seu'; return m.manageable ? null : 'o cargo dessa pessoa está acima do meu';
}
async function comandoApelido(i, ctx) {
  const sub = i.options.getSubcommand(); exigir(ctx, i.member, 'ManageNicknames'); if (!i.guild.members.me.permissions.has(P.ManageNicknames)) throw new Error('Falta no meu cargo a permissão **Gerenciar apelidos**.');
  if (sub === 'corrigir-todos') {
    await i.guild.members.fetch(); const l = [...i.guild.members.cache.values()].filter((m) => !m.user.bot && !ctx.ehStaff(m) && dificil(m.displayName) && !barrarApelido(i, m)).slice(0, 200).map((m) => ({ id: m.id, antes: m.displayName, novo: apelidoLimpo(m) })).filter((x) => x.novo !== x.antes);
    if (!l.length) return i.editReply('✅ Todos os nomes estão fáceis de ler.'); return i.editReply({ ...semPing, embeds: [ctx.embed(`Corrigir ${l.length} ${l.length === 1 ? 'nome' : 'nomes'}? (nada mudou ainda)`, `${l.slice(0, 25).map((x) => `<@${x.id}> → **${cortar(x.novo, 32)}**`).join('\n')}${l.length > 25 ? `\n… e mais ${l.length - 25}` : ''}\n\nSó mudo o apelido neste servidor. A equipe fica de fora.`, 'aviso')], components: [confirmar(i, ctx, { tipo: 'apelidos', lista: l }, `Corrigir ${l.length}`)] });
  }
  const m = i.options.getMember('usuario'); if (!m) throw new Error('Essa pessoa não está no servidor.'); const p = barrarApelido(i, m); if (p) throw new Error(`Não foi possível: ${p}.`); const antes = m.nickname; const novo = sub === 'limpar' ? null : sub === 'corrigir' ? apelidoLimpo(m) : textoObrigatorio(i.options.getString('apelido'), 'apelido');
  await m.setNickname(novo, cortar(`Apelido por ${i.user.tag}`, 480)); await ctx.log(i.guild, 'Apelido mudado', `**Pessoa:** <@${m.id}>\n**Antes:** ${antes ?? '(sem apelido)'}\n**Depois:** ${novo ?? '(sem apelido)'}\n**Por:** <@${i.user.id}>`); return i.editReply({ content: novo ? `✅ <@${m.id}> agora aparece como **${novo}**.` : `✅ Tirei o apelido de <@${m.id}>.`, ...semPing });
}
async function corrigirApelidos(i, ctx, lista) {
  let n = 0; let falhas = 0; return ctx.comTrava(i.guildId, 'correção de apelidos', async () => {
    for (const x of lista) { const m = i.guild.members.cache.get(x.id); if (!m || m.displayName !== x.antes || barrarApelido(i, m)) continue; await m.setNickname(x.novo, `Nome difícil de ler, por ${i.user.tag}`).then(() => { n++; }, () => { falhas++; }); }
    if (n) await ctx.log(i.guild, 'Apelidos corrigidos', `**Quantos:** ${n}\n**Por:** <@${i.user.id}>`); return i.editReply(`✅ ${n} ${n === 1 ? 'nome corrigido' : 'nomes corrigidos'}.${falhas ? ` ⚠️ Falhei com ${falhas}.` : ''}`);
  });
}

// ---- punidos agora ----
function telaPunidos(ctx, guild, pg) {
  const t = ctx.agora(); const l = new Map(); const por = (id, tipo, ate, caso) => { const k = `${id}:${tipo}`; if (!l.has(k)) l.set(k, { id, tipo, ate, caso: caso && ctx.db.get('SELECT numero, motivo, autor FROM casos WHERE guild = ? AND numero = ?', guild.id, caso) }); };
  for (const x of ctx.db.all('SELECT * FROM temporarias WHERE guild = ? AND (expira_em IS NULL OR expira_em > ?)', guild.id, t)) por(x.usuario, x.tipo, x.expira_em, x.caso);
  for (const m of guild.members.cache.values()) if (m.communicationDisabledUntilTimestamp > t) por(m.id, 'timeout', m.communicationDisabledUntilTimestamp, null);
  for (const x of ctx.db.all('SELECT usuario FROM quarentenas WHERE guild = ?', guild.id)) por(x.usuario, 'quarentena', null, ctx.db.get("SELECT MAX(numero) AS n FROM casos WHERE guild = ? AND usuario = ? AND tipo = 'quarentena'", guild.id, x.usuario)?.n);
  const todos = [...l.values()].sort((a, b) => (a.ate ?? Infinity) - (b.ate ?? Infinity)); const paginas = Math.max(1, Math.ceil(todos.length / 12)); const p = Math.min(Math.max(0, pg), paginas - 1);
  const texto = todos.slice(p * 12, p * 12 + 12).map((x) => `**${ctx.NOME_TIPO[x.tipo] ?? x.tipo}** · <@${x.id}> · ${x.ate ? `até ${quando(x.ate, 'R')}` : x.tipo === 'quarentena' ? 'até a equipe decidir' : 'sem prazo'}\n-# ${x.caso ? `Caso #${x.caso.numero}, por <@${x.caso.autor}>: ${cortar(x.caso.motivo.replaceAll('\n', ' '), 90)}` : 'Feito fora do bot'}`).join('\n');
  return { content: '', ...semPing, embeds: [ctx.embed(`Punidos agora: ${todos.length}`, `${texto || 'Ninguém está punido agora.'}\n\n-# Banidos sem prazo ficam em \`/banidos\`. Para retirar, use \`/perdoar\`.${paginas > 1 ? ` Página ${p + 1} de ${paginas}.` : ''}`)], components: paginas > 1 ? [linha(botao(`mo:pg:${p - 1}`, '◀').setDisabled(!p), botao(`mo:pg:${p + 1}`, '▶').setDisabled(p === paginas - 1))] : [] };
}
// ---- banidos ----
async function comandoBanidos(i, ctx) {
  exigir(ctx, i.member, 'BanMembers'); const busca = i.options.getString('buscar')?.trim().toLowerCase(); const todos = []; let after;
  for (let k = 0; k < 10; k++) { const l = await i.guild.bans.fetch({ limit: 1000, cache: false, ...(after ? { after } : {}) }); todos.push(...l.values()); if (l.size < 1000) break; after = l.lastKey(); }
  const lista = todos.filter((b) => !busca || b.user.id === busca || b.user.username.toLowerCase().includes(busca) || b.user.globalName?.toLowerCase().includes(busca) || b.reason?.toLowerCase().includes(busca)).sort((a, b) => (BigInt(a.user.id) < BigInt(b.user.id) ? 1 : -1)).map((b) => ({ id: b.user.id, nome: b.user.username, motivo: b.reason }));
  if (!lista.length) return i.editReply(busca ? 'Nenhum banido com isso no nome, no ID ou no motivo.' : 'Ninguém está banido.'); const id = guardar(ctx, { autor: i.user.id, guild: i.guildId, lista, busca, limite: todos.length >= 10_000 }, 14 * MIN); return i.editReply(telaBanidos(ctx, id, pendentes.get(id), 0));
}
const codigo = (t) => `\`${String(t).replaceAll('`', "'")}\``;
function telaBanidos(ctx, id, p, pagina, aviso) {
  const pags = Math.max(1, Math.ceil(p.lista.length / 10)); const k = Math.min(Math.max(0, pagina), pags - 1); const l = p.lista.slice(k * 10, k * 10 + 10); const prazo = new Map(ctx.db.all("SELECT usuario, expira_em FROM temporarias WHERE guild = ? AND tipo = 'ban'", p.guild).map((x) => [x.usuario, x.expira_em])); p.pagina = k;
  return { content: '', ...semPing, embeds: [ctx.embed(`Banidos (${p.lista.length}${p.limite ? '+' : ''})${p.busca ? ` · "${cortar(p.busca, 40)}"` : ''}`, `${aviso ? `${aviso}\n\n` : ''}${l.map((b) => `**${codigo(cortar(b.nome, 40))}** · ${codigo(b.id)}${prazo.get(b.id) ? ` · sai ${quando(prazo.get(b.id), 'R')}` : ''}\n${cortar((b.motivo ?? 'sem motivo').replace(/\s+/g, ' '), 150)}`).join('\n') || 'Ninguém mais aqui.'}\n\n-# Página ${k + 1} de ${pags}`)],
    components: [...(l.length ? [linha(new StringSelectMenuBuilder().setCustomId(`mo:bs:${id}`).setPlaceholder('Escolha quem desbanir').addOptions(l.map((b) => ({ value: b.id, label: cortar(b.nome, 100), description: cortar(b.motivo ?? 'sem motivo', 100) }))))] : []), linha(botao(`mo:bp:${id}:a`, '◀').setDisabled(k <= 0), botao(`mo:bp:${id}:d`, '▶').setDisabled(k >= pags - 1))] };
}
async function componenteBanidos(i, ctx, acao, id, extra) {
  exigir(ctx, i.member, 'BanMembers'); const p = espiar(ctx, id, i); if (!p?.lista) return i.update({ content: 'Esta lista expirou. Use `/banidos` de novo.', embeds: [], components: [] });
  if (acao === 'bp') return i.update(telaBanidos(ctx, id, p, p.pagina + (extra === 'd' ? 1 : -1)));
  if (acao === 'bs') { const b = p.lista.find((x) => x.id === i.values[0]); if (!b) return i.update(telaBanidos(ctx, id, p, p.pagina)); return i.showModal(new ModalBuilder().setCustomId(`mo:bd:${id}:${b.id}`).setTitle(cortar(`Desbanir ${b.nome}`, 45)).addComponents(linha(new TextInputBuilder().setCustomId('motivo').setLabel('Por que desbanir?').setStyle(TextInputStyle.Short).setMaxLength(400).setRequired(true)))); }
  if (extra === i.user.id) throw new Error('Você não pode retirar uma punição sua.'); const motivo = textoObrigatorio(i.fields.getTextInputValue('motivo')); await i.deferUpdate(); const r = await ctx.retirar(i.guild, extra, 'ban', i.member, motivo); const sumiu = r.ok || /unknown ban/i.test(r.erro); if (sumiu) p.lista = p.lista.filter((x) => x.id !== extra);
  return i.editReply(telaBanidos(ctx, id, p, p.pagina, r.ok ? `✅ <@${extra}> desbanido (caso #${r.caso}).` : sumiu ? 'Essa pessoa já não estava banida.' : `⚠️ Não consegui: ${r.erro}.`));
}

// ---- modo lento e voz ----
async function comandoLento(i, ctx) {
  const canal = i.options.getChannel('canal') ?? i.channel; exigir(ctx, i.member, 'ManageChannels', canal);
  if (typeof canal.setRateLimitPerUser !== 'function' || canal.type === ChannelType.GuildAnnouncement) throw new Error('Esse tipo de canal não tem modo lento.');
  if (!canal.permissionsFor(i.guild.members.me)?.has([P.ViewChannel, P.ManageChannels])) throw new Error(`Preciso de Ver canal e Gerenciar canais em ${canal}.`);
  const t = i.options.getString('tempo').trim().toLowerCase(); const seg = /^(0|desligar|desligado|off|nao|não)$/.test(t) ? 0 : /^\d{1,5}$/.test(t) ? Number(t) : (lerDuracao(t) ?? NaN) / 1000;
  if (!(seg >= 0 && seg <= 21600)) throw new Error('Tempo inválido. Use de `1s` a `6h`, ou `0` para desligar.');
  await canal.setRateLimitPerUser(seg, `Modo lento por ${i.user.tag}`);
  await ctx.log(i.guild, 'Modo lento', `**Canal:** ${canal}\n**Espera:** ${seg ? textoDuracao(seg * 1000) : 'desligada'}\n**Por:** <@${i.user.id}>`);
  return i.editReply(seg ? `🐢 Modo lento em ${canal}: uma mensagem a cada **${textoDuracao(seg * 1000)}** por pessoa.` : `✅ Modo lento desligado em ${canal}.`);
}
async function comandoVoz(i, ctx) {
  const sub = i.options.getSubcommand(); const { guild } = i; const mudo = ['mutar', 'desmutar'].includes(sub); const perm = mudo ? 'MuteMembers' : 'MoveMembers'; const eu = guild.members.me;
  exigir(ctx, i.member, perm); if (!eu.permissions.has(P[perm])) throw new Error(`Falta no meu cargo a permissão **${NOME_PERM[perm]}**.`);
  const motivo = i.options.getString('motivo')?.trim() || null; const razao = cortar(`${i.user.tag}: ${motivo ?? 'comando de voz'}`, 480); const destino = i.options.getChannel('para');
  if (destino) for (const [m, quem] of [[i.member, 'Você não tem'], [eu, 'Não tenho']]) if (!destino.permissionsFor(m)?.has([P.ViewChannel, P.Connect])) throw new Error(`${quem} acesso a ${destino}.`);
  const registrar = (t, l) => ctx.log(guild, t, `${l}\n**Por:** <@${i.user.id}>${motivo ? `\n**Motivo:** ${motivo}` : ''}`);
  if (sub === 'mover-todos') {
    const de = i.options.getChannel('de'); if (de.id === destino.id) throw new Error('Escolha duas salas diferentes.'); exigir(ctx, i.member, perm, de);
    const acima = (m) => m.id !== i.user.id && i.user.id !== guild.ownerId && (m.id === guild.ownerId || m.roles.highest.comparePositionTo(i.member.roles.highest) >= 0);
    const todos = [...de.members.values()]; if (!todos.length) return i.editReply(`Não há ninguém em ${de}.`); const gente = todos.filter((m) => !acima(m)); const ficam = todos.length - gente.length; let n = 0; let falhas = 0;
    for (const m of gente) await m.voice.setChannel(destino, razao).then(() => { n++; }, () => { falhas++; });
    if (n) await registrar('Sala de voz movida', `**De:** ${de}\n**Para:** ${destino}\n**Pessoas:** ${n}`);
    return i.editReply(`✅ ${n} ${n === 1 ? 'pessoa movida' : 'pessoas movidas'} para ${destino}.${ficam ? ` ${ficam} ${ficam === 1 ? 'ficou' : 'ficaram'}: cargo igual ou maior que o seu.` : ''}${falhas ? ` ⚠️ Falhei com ${falhas}.` : ''}`);
  }
  const m = i.options.getMember('usuario'); if (!m) throw new Error('Essa pessoa não está no servidor.'); const atual = m.voice?.channel; if (!atual) throw new Error('Essa pessoa não está em nenhuma sala de voz.');
  exigir(ctx, i.member, perm, atual);
  if (m.id !== i.user.id && i.user.id !== guild.ownerId && (m.id === guild.ownerId || m.roles.highest.comparePositionTo(i.member.roles.highest) >= 0)) throw new Error('O cargo dessa pessoa é igual ou maior que o seu.');
  if (sub === 'mover') await m.voice.setChannel(destino, razao); else if (sub === 'desconectar') await m.voice.disconnect(razao); else await m.voice.setMute(sub === 'mutar', razao);
  const feito = { mover: `foi para ${destino}`, desconectar: 'saiu da sala', mutar: 'não pode falar em nenhuma sala até alguém usar `/voz desmutar`', desmutar: 'pode falar de novo' }[sub];
  await registrar({ mover: 'Pessoa movida de sala', desconectar: 'Pessoa desconectada da voz', mutar: 'Microfone fechado pela equipe', desmutar: 'Microfone liberado pela equipe' }[sub], `**Pessoa:** <@${m.id}> (\`${m.id}\`)\n**Sala:** ${atual}${sub === 'mover' ? ` → ${destino}` : ''}`);
  return i.editReply({ content: `✅ <@${m.id}> ${feito}.`, ...semPing });
}

// ---- trancar ----
const TRAVAR = ['SendMessages', 'SendMessagesInThreads', 'CreatePublicThreads', 'CreatePrivateThreads', 'AddReactions'];
const TRAVAR_VOZ = [...TRAVAR, 'Connect', 'Speak'];
const ehVoz = (c) => [ChannelType.GuildVoice, ChannelType.GuildStageVoice].includes(c.type);
const TRANCAVEIS = [ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildVoice, ChannelType.GuildStageVoice, ChannelType.GuildForum, ChannelType.GuildMedia];
function naoTrancar(ctx, canal) {
  const v = ctx.verif(canal.guild.id); const g = ctx.cfg(canal.guild.id, 'geral');
  if (v && [v.textoId, v.vozId].includes(canal.id)) return 'faz parte da verificação';
  if ([g.canalLogs, g.canalAlertas, g.canalQuarentena].includes(canal.id) || (g.categoriaStaff && canal.parentId === g.categoriaStaff)) return 'é um canal da equipe';
  return null;
}
function planoTranca(ctx, canal) {
  const { guild } = canal; const eu = guild.members.me; const cache = canal.permissionOverwrites.cache;
  const perms = (ehVoz(canal) ? TRAVAR_VOZ : TRAVAR).filter((p) => eu.permissions.has(P[p])); // só dá para negar o que o bot tem
  if (!perms.includes('SendMessages')) throw new Error('preciso da permissão Enviar mensagens');
  const g = ctx.cfg(guild.id, 'geral');
  const cargoStaff = (r) => g.cargosStaff.includes(r.id) || r.permissions.any([P.ManageGuild, P.ModerateMembers, P.BanMembers, P.KickMembers]);
  const alvos = [];
  const add = (id, type, mudar) => { if (Object.keys(mudar).length) alvos.push({ id, type, mudar }); };
  const manter = (quem) => Object.fromEntries(perms.filter((p) => ['SendMessages', 'SendMessagesInThreads', 'Connect', 'Speak'].includes(p) && canal.permissionsFor(quem)?.has(P[p])).map((p) => [p, true]));
  add(eu.id, OverwriteType.Member, manter(eu));
  for (const r of [...guild.roles.cache.values()].filter((x) => x.id !== guild.id && !x.managed && !x.permissions.has(P.Administrator) && cargoStaff(x)).slice(0, 10)) add(r.id, OverwriteType.Role, manter(r));
  add(guild.id, OverwriteType.Role, Object.fromEntries(perms.map((p) => [p, false])));
  // Um "permitir" num cargo comum venceria o bloqueio do @everyone.
  for (const o of cache.values()) {
    const r = o.type === OverwriteType.Role && o.id !== guild.id && guild.roles.cache.get(o.id);
    if (r && !r.managed && !cargoStaff(r)) add(o.id, OverwriteType.Role, Object.fromEntries(perms.filter((p) => o.allow.has(P[p])).map((p) => [p, null])));
  }
  return alvos.map((a) => { const o = cache.get(a.id); return { ...a, existia: Boolean(o), antes: Object.fromEntries(Object.keys(a.mudar).map((p) => [p, o?.allow.has(P[p]) ? true : o?.deny.has(P[p]) ? false : null])) }; });
}
async function trancarCanal(ctx, canal, motivo, autorId, ate = null) {
  const alvos = planoTranca(ctx, canal);
  // Salva antes de mexer: se o bot cair no meio, /destrancar ainda restaura.
  if (!ctx.db.run('INSERT INTO moderacao_trancas (guild, canal, estado, motivo, autor, criado_em, ate) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING', canal.guild.id, canal.id, JSON.stringify(alvos), motivo, autorId, ctx.agora(), ate).changes) { if (ate) ctx.db.run('UPDATE moderacao_trancas SET ate = ? WHERE guild = ? AND canal = ?', ate, canal.guild.id, canal.id); return false; }
  try {
    for (const a of alvos) await canal.permissionOverwrites.edit(a.id, a.mudar, { type: a.type, reason: cortar(`Trancado: ${motivo}`, 480) });
  } catch (e) {
    await destrancarCanal(ctx, canal, 'Falha ao trancar').catch(() => {});
    throw e;
  }
  if (ctx.cfg(canal.guild.id, 'moderacao').avisoTranca && canal.isTextBased?.()) await canal.send({ embeds: [ctx.embed('🔒 Canal trancado', `A equipe pausou este canal por enquanto.\n**Motivo:** ${motivo}${ate ? `\n**Volta:** ${quando(ate, 'R')}` : ''}`, 'aviso')], ...semPing }).catch(() => {});
  return true;
}
async function destrancarCanal(ctx, canal, motivo, avisar = false) {
  const l = ctx.db.get('SELECT * FROM moderacao_trancas WHERE guild = ? AND canal = ?', canal.guild.id, canal.id);
  if (!l) return false;
  const erros = [];
  for (const a of JSON.parse(l.estado).reverse()) {
    if (a.type === OverwriteType.Role && !canal.guild.roles.cache.has(a.id)) continue;
    const o = canal.permissionOverwrites.cache.get(a.id);
    const mexidos = Object.keys(a.antes).reduce((s, p) => s | P[p], 0n);
    const razao = { type: a.type, reason: cortar(`Destrancado: ${motivo}`, 480) };
    try {
      // Só desfaz o que a tranca mudou: outras edições feitas nesse meio-tempo ficam.
      // Sem "o", o cache pode só estar atrasado: apaga e aceita "não existe".
      if (!a.existia && (!o || ((o.allow.bitfield | o.deny.bitfield) & ~mexidos) === 0n)) await canal.permissionOverwrites.delete(a.id, razao.reason).catch((e) => { if (e.code !== 10009) throw e; });
      else await canal.permissionOverwrites.edit(a.id, a.antes, razao);
    } catch (e) { erros.push(e.message); }
  }
  if (erros.length) throw new Error(erros[0]);
  ctx.db.run('DELETE FROM moderacao_trancas WHERE guild = ? AND canal = ?', canal.guild.id, canal.id);
  if (avisar && ctx.cfg(canal.guild.id, 'moderacao').avisoTranca && canal.isTextBased?.()) await canal.send({ embeds: [ctx.embed('🔓 Canal liberado', 'Podem voltar a conversar.', 'ok')], ...semPing }).catch(() => {});
  return true;
}
const estaTrancado = (ctx, c) => Boolean(ctx.db.get('SELECT 1 AS x FROM moderacao_trancas WHERE guild = ? AND canal = ?', c.guild.id, c.id));
const prazoTranca = (ctx, txt) => { const ms = duracaoOpcional(txt); if (ms && (ms < MIN || ms > 90 * DIA)) throw new Error('A duração vai de 1 minuto a 90 dias.'); return ms ? ctx.agora() + ms : null; };
// Abre no prazo. Se não der (outra operação, manutenção, pânico), tenta de novo no minuto seguinte.
async function vencerTrancas(ctx) {
  for (const { guild: g } of ctx.db.all('SELECT DISTINCT guild FROM moderacao_trancas WHERE ate <= ?', ctx.agora())) {
    const guild = ctx.client.guilds.cache.get(g); if (!guild?.available || ctx.ocupado(g) || ctx.fechado?.(g) || (ctx.panico?.ativo(g) && ctx.cfg(g, 'entrada').panicoCanais === 'bloquear')) continue; const abriu = [];
    await ctx.comTrava(g, 'fim da tranca', async () => { for (const { canal } of ctx.db.all('SELECT canal FROM moderacao_trancas WHERE guild = ? AND ate <= ?', g, ctx.agora())) { const c = guild.channels.cache.get(canal); if (!c) { ctx.db.run('DELETE FROM moderacao_trancas WHERE guild = ? AND canal = ?', g, canal); continue; } try { await destrancarCanal(ctx, c, 'Fim do prazo', true); abriu.push(`${c}`); } catch (e) { ctx.db.run('UPDATE moderacao_trancas SET ate = NULL WHERE guild = ? AND canal = ?', g, canal); await ctx.alertar(guild, 'Canal não destrancou no prazo', `${c}: ${e.message}. Use \`/destrancar canal\`.`); } } });
    if (abriu.length) await ctx.log(guild, 'Canais destrancados', `**Fim do prazo:** ${cortar(abriu.join(' '), 1500)}`, 'ok');
  }
}
async function trancarVarios(i, ctx, canais, abrir, motivo, onde, ate = null) {
  if (!i.guild.members.me.permissions.has([P.ManageChannels, P.ManageRoles])) throw new Error('Preciso das permissões Gerenciar canais e Gerenciar cargos.');
  // O pânico guarda e restaura as mesmas permissões: misturar os dois deixaria canais presos.
  if (ctx.panico?.ativo?.(i.guildId) && ctx.cfg(i.guildId, 'entrada').panicoCanais === 'bloquear') throw new Error('O modo pânico está ligado e já controla os canais. Desligue-o antes.');
  return ctx.comTrava(i.guildId, abrir ? 'destrancar canais' : 'trancar canais', async () => {
    let feitos = 0; let ja = 0; const falhas = []; let pulados = 0;
    for (const c of canais) {
      if (!abrir && naoTrancar(ctx, c)) { pulados++; continue; }
      try { if (abrir ? await destrancarCanal(ctx, c, motivo, true) : await trancarCanal(ctx, c, motivo, i.user.id, ate)) feitos++; else ja++; } catch (e) { falhas.push(`${c}: ${e.message}`); }
    }
    if (feitos) await ctx.log(i.guild, abrir ? 'Canais destrancados' : 'Canais trancados', `**Onde:** ${onde}\n**Por:** <@${i.user.id}>\n**Canais:** ${feitos}\n**Motivo:** ${motivo}`, abrir ? 'ok' : 'aviso');
    return i.editReply({ embeds: [], components: [], ...semPing, content: cortar([`${abrir ? '🔓' : '🔒'} ${feitos} ${feitos === 1 ? 'canal' : 'canais'} ${abrir ? 'com as permissões de antes' : feitos === 1 ? 'trancado' : 'trancados'}.`,
      ja && `${ja} já ${ja === 1 ? 'estava' : 'estavam'} ${abrir ? 'sem tranca' : ja === 1 ? 'trancado' : 'trancados'}.`, pulados && `${pulados} pulados (verificação ou equipe).`, falhas.length && `⚠️ Falhas em ${falhas.length}: ${falhas.slice(0, 5).join('; ')}. Tente de novo.`, !abrir && (feitos || ja) && (ate ? `Reabre sozinho ${quando(ate, 'R')}.` : 'Use /destrancar para voltar ao normal.')].filter(Boolean).join('\n'), 1900) });
  });
}
async function comandoTranca(i, ctx, abrir) {
  const sub = i.options.getSubcommand();
  if (sub === 'lista') { const l = ctx.db.all('SELECT * FROM moderacao_trancas WHERE guild = ? ORDER BY ate IS NULL, ate, criado_em', i.guildId).filter((x) => i.guild.channels.cache.has(x.canal)); return i.editReply({ embeds: [ctx.embed(`Canais trancados: ${l.length}`, l.slice(0, 25).map((x) => `<#${x.canal}> · por <@${x.autor}> ${quando(x.criado_em, 'R')} · ${x.ate ? `reabre ${quando(x.ate, 'R')}` : 'sem prazo'}\n-# ${cortar(x.motivo, 120)}`).join('\n') + (l.length > 25 ? `\ne mais ${l.length - 25}` : '') || 'Nenhum canal trancado.')], ...semPing }); }
  const motivo = abrir ? i.options.getString('motivo')?.trim() || 'Liberado pela equipe' : textoObrigatorio(i.options.getString('motivo')); const ate = abrir ? null : prazoTranca(ctx, i.options.getString('duracao'));
  if (sub === 'canal') {
    const c = i.options.getChannel('canal') ?? i.channel;
    if (!TRANCAVEIS.includes(c.type)) throw new Error('Use em um canal, não em um tópico.');
    exigir(ctx, i.member, 'ManageChannels', c);
    const p = !abrir && naoTrancar(ctx, c);
    if (p) throw new Error(`${c} não pode ser trancado: ${p}.`);
    return trancarVarios(i, ctx, [c], abrir, motivo, `${c}`, ate);
  }
  exigir(ctx, i.member, 'ManageChannels');
  const cat = sub === 'categoria' ? i.options.getChannel('categoria') : null;
  if (cat) exigir(ctx, i.member, 'ManageChannels', cat);
  const canais = [...i.guild.channels.cache.values()].filter((c) => TRANCAVEIS.includes(c.type) && (!cat || c.parentId === cat.id) && (!abrir || estaTrancado(ctx, c)));
  if (!canais.length) return i.editReply(abrir ? 'Nenhum canal trancado por mim aqui.' : 'Nenhum canal para trancar.');
  if (abrir || cat) return trancarVarios(i, ctx, canais, abrir, motivo, cat ? `categoria ${cat.name}` : 'servidor inteiro', ate);
  return i.editReply({ embeds: [ctx.embed('Trancar o servidor inteiro?', `Até **${canais.length} canais** ficam só para leitura. As permissões atuais são salvas e voltam com \`/destrancar servidor\`.\n**Motivo:** ${motivo}${ate ? `\n**Reabre:** ${quando(ate, 'R')}` : ''}`, 'grave')], components: [confirmar(i, ctx, { tipo: 'trancar', motivo, ate }, 'Trancar tudo')] });
}

// ---- denúncias ----
const lerDenuncia = (ctx, guildId, id) => ctx.db.get('SELECT * FROM moderacao_denuncias WHERE guild = ? AND id = ?', guildId, Number(id));
function telaDenuncia(ctx, d) {
  const quem = ctx.db.all('SELECT * FROM moderacao_denunciantes WHERE denuncia = ? ORDER BY criado_em', d.id);
  const aberta = d.status === 'aberta';
  const link = d.mensagem && `https://discord.com/channels/${d.guild}/${d.canal}/${d.mensagem}`;
  const texto = [
    `**Denunciado:** ${d.alvo ? `<@${d.alvo}> (\`${d.alvo}\`)` : 'webhook ou aplicativo'}`,
    ...(d.mensagem ? [`**Mensagem:** <#${d.canal}> · [abrir](${link})`, `**Conteúdo na hora da denúncia:**\n>>> ${cortar(d.trecho, 900)}`] : []),
  ].join('\n');
  const motivos = quem.slice(-6).map((q) => `• ${d.alvo_staff ? '*(identidade oculta: o alvo é da equipe)*' : `<@${q.usuario}>`}: ${cortar(q.motivo, 200).replaceAll('\n', ' ')}`);
  const embed = ctx.embed(`Denúncia nº ${d.id}`, texto, aberta ? 'aviso' : 'info').addFields(
    { name: `Denúncias: ${quem.length}`, value: cortar(motivos.join('\n') || '—', 1024) },
    { name: 'Situação', value: cortar([{ aberta: d.responsavel ? `🟡 Com <@${d.responsavel}>` : '🔴 Aberta', resolvida: '🟢 Resolvida', descartada: '⚪ Descartada' }[d.status], d.acoes].filter(Boolean).join('\n'), 1024) });
  const bt = (acao, nome, estilo) => botao(`mo:r:${acao}:${d.id}`, nome, estilo);
  const comps = [];
  if (aberta) comps.push(bt('assumir', d.responsavel ? 'Passar para mim' : 'Assumir', B.Primary));
  if (d.mensagem && !d.apagada) comps.push(bt('apagar', 'Apagar mensagem', B.Danger));
  if (aberta && d.alvo) comps.push(bt('avisar', 'Avisar'), bt('silenciar', 'Silenciar 1h'));
  if (aberta) comps.push(bt('descartar', d.acoes ? 'Concluir' : 'Descartar'));
  return { embeds: [embed], components: comps.length ? [linha(...comps)] : [] };
}
async function atualizarDenuncia(ctx, guild, id) {
  const d = lerDenuncia(ctx, guild.id, id);
  const canal = d?.alerta_canal && guild.channels.cache.get(d.alerta_canal);
  if (canal) await canal.messages.edit(d.alerta_msg, { ...telaDenuncia(ctx, d), ...semPing }).catch((e) => console.error(`[${guild.name}] denúncia ${id}: ${e.message}`));
}
function limiteDenuncias(i, ctx) {
  const { n } = ctx.db.get('SELECT COUNT(*) AS n FROM moderacao_denunciantes d JOIN moderacao_denuncias x ON x.id = d.denuncia WHERE x.guild = ? AND d.usuario = ? AND d.criado_em >= ?', i.guildId, i.user.id, ctx.agora() - HORA);
  if (n >= ctx.cfg(i.guildId, 'moderacao').denunciasHora) throw new Error('Você já enviou muitas denúncias. Tente de novo em uma hora.');
}
function abrirDenuncia(i, ctx, dados) {
  const c = ctx.cfg(i.guildId, 'moderacao');
  if (!c.denunciasAtivo) throw new Error('As denúncias estão desligadas neste servidor.');
  if (dados.alvo === i.user.id) throw new Error('Você não pode denunciar a si mesmo.');
  if (dados.alvo === ctx.client.user.id) throw new Error('Sou eu, o bot. Fale com a equipe se algo estiver errado.');
  limiteDenuncias(i, ctx);
  const id = guardar(ctx, { ...dados, autor: i.user.id, guild: i.guildId }, 30 * MIN);
  return i.showModal(new ModalBuilder().setCustomId(`mo:dn:${id}`).setTitle(dados.mensagem ? 'Denunciar mensagem' : 'Denunciar usuário').addComponents(
    linha(new TextInputBuilder().setCustomId('motivo').setLabel('O que aconteceu?').setPlaceholder('Só a equipe vai ler. A pessoa denunciada não fica sabendo.').setStyle(TextInputStyle.Paragraph).setMinLength(3).setMaxLength(500).setRequired(true))));
}
async function receberDenuncia(i, ctx, pid) {
  await i.deferReply({ flags: 64 });
  const p = resgatar(ctx, pid, i);
  if (!p) throw new Error('A denúncia expirou. Abra o menu e tente de novo.');
  const motivo = textoObrigatorio(i.fields.getTextInputValue('motivo'));
  limiteDenuncias(i, ctx); // de novo: dá para abrir vários modais antes de enviar
  const { db } = ctx; const guildId = i.guildId;
  const obrigado = 'Denúncia recebida. A equipe vai avaliar, e a pessoa denunciada não fica sabendo que foi você.';
  const membro = p.alvo && await i.guild.members.fetch(p.alvo).catch(() => null);
  let d = p.mensagem ? db.get('SELECT * FROM moderacao_denuncias WHERE guild = ? AND mensagem = ? ORDER BY id DESC', guildId, p.mensagem)
    : db.get("SELECT * FROM moderacao_denuncias WHERE guild = ? AND alvo = ? AND mensagem IS NULL AND status = 'aberta' ORDER BY id DESC", guildId, p.alvo);
  if (d && d.status !== 'aberta') return i.editReply('A equipe já analisou essa mensagem. Obrigado por avisar.');
  const juntar = (id) => db.run('INSERT INTO moderacao_denunciantes VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING', id, i.user.id, motivo, ctx.agora()).changes;
  if (d) {
    if (!juntar(d.id)) return i.editReply('Você já denunciou isso. A equipe está avaliando.');
    await atualizarDenuncia(ctx, i.guild, d.id);
    return i.editReply(obrigado);
  }
  const id = Number(db.run('INSERT INTO moderacao_denuncias (guild, alvo, alvo_staff, canal, mensagem, trecho, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?)',
    guildId, p.alvo ?? null, membro && ctx.ehStaff(membro) ? 1 : 0, p.canal ?? null, p.mensagem ?? null, p.trecho ?? null, ctx.agora()).lastInsertRowid);
  juntar(id);
  const t = telaDenuncia(ctx, lerDenuncia(ctx, guildId, id));
  const msg = await ctx.alertar(i.guild, 'Denúncia', '', 'aviso', t);
  if (!msg) {
    db.run('DELETE FROM moderacao_denunciantes WHERE denuncia = ?', id); db.run('DELETE FROM moderacao_denuncias WHERE id = ?', id);
    throw new Error('Não consegui entregar à equipe. Fale direto com um moderador.');
  }
  db.run('UPDATE moderacao_denuncias SET alerta_canal = ?, alerta_msg = ? WHERE id = ?', msg.channelId ?? msg.channel?.id, msg.id, id);
  // Alguém pode ter denunciado a mesma mensagem enquanto o alerta era enviado.
  if (db.get('SELECT COUNT(*) AS n FROM moderacao_denunciantes WHERE denuncia = ?', id).n > 1) await atualizarDenuncia(ctx, i.guild, id);
  return i.editReply(obrigado);
}
const anotar = (ctx, id, texto) => ctx.db.run("UPDATE moderacao_denuncias SET acoes = CASE WHEN acoes IS NULL THEN ?1 ELSE acoes || char(10) || ?1 END WHERE id = ?2", texto, id);
async function avisarDenunciantes(ctx, guild, d) {
  // A DM pode ser copiada para o canal da equipe; com alvo da equipe, isso revelaria quem denunciou.
  if (!ctx.cfg(guild.id, 'moderacao').avisarDenunciante || d.alvo_staff) return;
  for (const q of ctx.db.all('SELECT usuario FROM moderacao_denunciantes WHERE denuncia = ? LIMIT 10', d.id)) await ctx.dm(q.usuario, guild, `A equipe de **${guild.name}** já analisou uma denúncia que você enviou. Obrigado por ajudar.`);
}
async function decidirDenuncia(i, ctx, acao, id, motivo) {
  const d = lerDenuncia(ctx, i.guildId, id);
  if (!d) throw new Error('Essa denúncia não existe mais.');
  if (d.alvo === i.user.id) throw new Error('Você é a pessoa denunciada. Outra pessoa da equipe precisa avaliar.');
  const canal = d.canal && (i.guild.channels.cache.get(d.canal) ?? await i.guild.channels.fetch(d.canal).catch(() => null));
  exigir(ctx, i.member, { silenciar: 'ModerateMembers', apagar: 'ManageMessages' }[acao], acao === 'apagar' && canal ? canal : undefined);
  if (d.status !== 'aberta' && acao !== 'apagar') throw new Error('Essa denúncia já foi encerrada.');
  if (['avisar', 'silenciar'].includes(acao) && motivo == null) {
    return i.showModal(new ModalBuilder().setCustomId(`mo:rm:${acao}:${id}`).setTitle(acao === 'avisar' ? 'Avisar' : 'Silenciar por 1 hora').addComponents(
      linha(new TextInputBuilder().setCustomId('motivo').setLabel('Motivo').setPlaceholder('A pessoa vai ler isto. Não cite a denúncia nem quem denunciou.').setStyle(TextInputStyle.Paragraph).setMaxLength(500).setRequired(true))));
  }
  await i.deferReply({ flags: 64 });
  const por = `<@${i.user.id}>`; let resposta;
  if (acao === 'assumir') { ctx.db.run('UPDATE moderacao_denuncias SET responsavel = ? WHERE id = ?', i.user.id, d.id); resposta = 'A denúncia está com você.'; }
  if (acao === 'apagar') {
    if (!canal) throw new Error('Não encontrei o canal da mensagem. Ele pode ter sido apagado.');
    try { await canal.messages.delete(d.mensagem); } catch (e) { if (e.code !== 10008) throw new Error(`Não consegui apagar: ${e.message}`); }
    ctx.db.run('UPDATE moderacao_denuncias SET apagada = 1 WHERE id = ?', d.id);
    anotar(ctx, d.id, `Mensagem apagada por ${por}`);
    await ctx.log(i.guild, 'Mensagem denunciada apagada', `**Autor:** ${d.alvo ? `<@${d.alvo}>` : 'webhook'}\n**Canal:** <#${d.canal}>\n**Por:** ${por}\n**Denúncia:** nº ${d.id}`, 'aviso');
    resposta = 'Mensagem apagada.';
  }
  if (['avisar', 'silenciar', 'descartar'].includes(acao)) {
    const fim = acao === 'descartar' && !d.acoes ? 'descartada' : 'resolvida';
    if (!ctx.db.run("UPDATE moderacao_denuncias SET status = ?, responsavel = ? WHERE id = ? AND status = 'aberta'", fim, i.user.id, d.id).changes) throw new Error('Essa denúncia já foi encerrada.');
    if (acao === 'descartar') { anotar(ctx, d.id, `Encerrada por ${por}`); resposta = 'Denúncia encerrada.'; } else {
      try { resposta = await punir(i, ctx, d.alvo, acao === 'avisar' ? 'aviso' : 'timeout', { motivo, duracao: acao === 'avisar' ? null : HORA }); } catch (e) {
        ctx.db.run("UPDATE moderacao_denuncias SET status = 'aberta', responsavel = ? WHERE id = ?", d.responsavel, d.id); throw e;
      }
      anotar(ctx, d.id, `${acao === 'avisar' ? 'Aviso' : 'Silenciamento de 1h'} por ${por}`);
    }
    await avisarDenunciantes(ctx, i.guild, d);
  }
  await atualizarDenuncia(ctx, i.guild, d.id);
  return i.editReply({ content: resposta, ...semPing });
}

// ---- comandos ----
const cmd = (nome, desc) => new SlashCommandBuilder().setName(nome).setDescription(desc);
const oUsuario = (desc = 'Pessoa (aceita ID de quem já saiu)') => (o) => o.setName('usuario').setDescription(desc).setRequired(true);
const oMotivo = (obrigatorio = true) => (o) => o.setName('motivo').setDescription('Motivo').setRequired(obrigatorio).setMaxLength(1000);
const oPrazo = (o) => o.setName('duracao').setDescription('Reabre sozinho depois: 30m, 2h, 1d').setMaxLength(20);
const oDuracao = (desc) => (o) => o.setName('duracao').setDescription(desc).setMaxLength(20);
const oApagar = (o) => o.setName('apagar').setDescription('Apagar mensagens recentes da pessoa').addChoices({ name: 'Não apagar', value: 0 }, { name: 'Última hora', value: 3600 }, { name: 'Últimas 24 horas', value: 86400 }, { name: 'Últimos 7 dias', value: 604800 });
const oCanais = (s, desc) => { for (const n of ['canal', 'canal2', 'canal3', 'canal4', 'canal5']) s.addChannelOption((o) => o.setName(n).setDescription(n === 'canal' ? desc : 'Mais um canal').addChannelTypes(...TIPOS_LIMPAR)); return s; };
const oSala = (nome, desc) => (o) => o.setName(nome).setDescription(desc).setRequired(true).addChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice);
const oNumero = (o) => o.setName('numero').setDescription('Número do caso').setRequired(true).setMinValue(1);
const PUNIR = { avisar: 'aviso', silenciar: 'timeout', expulsar: 'kick', banir: 'ban', softban: 'softban', quarentena: 'quarentena', 'menor-de-idade': 'ban' };
const lerId = (t) => { const id = /^\s*(?:<@!?)?(\d{17,20})>?\s*$/.exec(t ?? '')?.[1]; if (!id) throw new Error('Use o ID da pessoa (17 a 20 números).'); return id; };

const comandos = [
  { dados: cmd('punir', 'Avisa, silencia, expulsa ou bane, com registro e mensagem privada')
    .addSubcommand((s) => s.setName('avisar').setDescription('Dá um aviso').addUserOption(oUsuario('Membro')).addStringOption(oMotivo()))
    .addSubcommand((s) => s.setName('silenciar').setDescription('Impede de falar. Sem duração, vale até alguém perdoar').addUserOption(oUsuario('Membro')).addStringOption(oMotivo()).addStringOption(oDuracao('Ex.: 10m, 2h, 7d. Vazio = permanente')))
    .addSubcommand((s) => s.setName('expulsar').setDescription('Expulsa; a pessoa pode voltar').addUserOption(oUsuario('Membro')).addStringOption(oMotivo()).addBooleanOption((o) => o.setName('convite').setDescription('Enviar um convite de 1 uso que vale 7 dias')))
    .addSubcommand((s) => s.setName('banir').setDescription('Bane, mesmo quem já saiu').addUserOption(oUsuario()).addStringOption(oMotivo()).addStringOption(oDuracao('Ex.: 7d, 1a. Vazio = permanente')).addIntegerOption(oApagar))
    .addSubcommand((s) => s.setName('softban').setDescription('Expulsa e apaga as mensagens das últimas 24 h').addUserOption(oUsuario('Membro')).addStringOption(oMotivo()).addBooleanOption((o) => o.setName('convite').setDescription('Enviar um convite de 1 uso que vale 7 dias')))
    .addSubcommand((s) => s.setName('quarentena').setDescription('Esconde todos os canais até a equipe decidir').addUserOption(oUsuario('Membro')).addStringOption(oMotivo()))
    .addSubcommand((s) => s.setName('menor-de-idade').setDescription('Bane com prazo e explica com respeito que o servidor é +18').addUserOption(oUsuario('Membro'))),
  permissao: 'staff', async executar(i, ctx) {
    const sub = i.options.getSubcommand(); const tipo = PUNIR[sub]; const alvo = i.options.getUser('usuario');
    exigir(ctx, i.member, PERM_TIPO[tipo]);
    const c = ctx.cfg(i.guildId, 'moderacao');
    if (sub === 'menor-de-idade') {
      const problema = ctx.protegido(i.guild, i.options.getMember('usuario'), i.member);
      if (problema) throw new Error(`Não foi possível: ${problema}.`);
      const duracao = c.menorDias * DIA;
      return i.editReply({ ...semPing, embeds: [ctx.embed('Banir por ser menor de idade?', [`**Pessoa:** <@${alvo.id}> (\`${alvo.id}\`)`, `**Volta a poder entrar em:** ${quando(ctx.agora() + duracao, 'D')} (automático)`, '',
        '⚠️ **Não peça documento, foto nem data de nascimento**, e não anote a idade em lugar nenhum. Basta o que a própria pessoa disse no servidor. Na dúvida, converse antes.', '', '**Mensagem que ela vai receber:**', mensagemMenor(ctx, i.guild, duracao)].join('\n'), 'aviso')],
      components: [confirmar(i, ctx, { tipo: 'menor', alvo: alvo.id, duracao }, 'Banir com prazo')] });
    }
    const motivo = textoObrigatorio(i.options.getString('motivo'));
    const o = { motivo };
    if (['silenciar', 'banir'].includes(sub)) o.duracao = duracaoOpcional(i.options.getString('duracao'));
    if (['expulsar', 'softban'].includes(sub)) o.convite = i.options.getBoolean('convite') ?? (sub === 'expulsar' && c.conviteKick);
    if (sub === 'banir') o.apagarSegundos = i.options.getInteger('apagar') ?? 0;
    return i.editReply({ content: await punir(i, ctx, alvo.id, tipo, o), ...semPing });
  } },
  { dados: cmd('perdoar', 'Retira uma punição')
    .addSubcommand((s) => s.setName('banimento').setDescription('Desbane pelo ID').addStringOption((o) => o.setName('id').setDescription('ID da pessoa').setRequired(true).setMaxLength(25)).addStringOption(oMotivo()))
    .addSubcommand((s) => s.setName('silenciamento').setDescription('Deixa a pessoa falar de novo').addUserOption(oUsuario()).addStringOption(oMotivo()))
    .addSubcommand((s) => s.setName('quarentena').setDescription('Tira da quarentena e devolve os cargos').addUserOption(oUsuario()).addStringOption(oMotivo())),
  permissao: 'staff', async executar(i, ctx) {
    const sub = i.options.getSubcommand(); const motivo = textoObrigatorio(i.options.getString('motivo'));
    const tipo = { banimento: 'ban', silenciamento: 'timeout', quarentena: 'quarentena' }[sub];
    exigir(ctx, i.member, PERM_TIPO[tipo]);
    const id = sub === 'banimento' ? lerId(i.options.getString('id')) : i.options.getUser('usuario').id;
    if (id === i.user.id) throw new Error('Você não pode retirar uma punição sua.');
    if (tipo === 'timeout' && !(i.options.getMember('usuario')?.communicationDisabledUntilTimestamp > ctx.agora()) && !ctx.db.get("SELECT 1 AS x FROM temporarias WHERE guild = ? AND usuario = ? AND tipo = 'timeout'", i.guildId, id)) throw new Error('Essa pessoa não está silenciada.');
    const r = await ctx.retirar(i.guild, id, tipo, i.member, motivo);
    if (!r.ok) throw new Error(/unknown ban/i.test(r.erro) ? 'Essa pessoa não está banida.' : `Não foi possível: ${r.erro}.`);
    return i.editReply({ content: `✅ Caso **#${r.caso}** · ${ctx.NOME_TIPO[tipo]} retirado(a) de <@${id}>.${r.aviso ? `\n⚠️ ${r.aviso}` : ''}`, ...semPing });
  } },
  { dados: cmd('historico', 'Casos e notas de uma pessoa').addUserOption(oUsuario()), permissao: 'staff', executar: (i, ctx) => i.editReply(telaHistorico(ctx, i.guildId, i.options.getUser('usuario').id, 0)) },
  { dados: cmd('caso', 'Vê ou corrige um caso')
    .addSubcommand((s) => s.setName('ver').setDescription('Mostra um caso').addIntegerOption(oNumero))
    .addSubcommand((s) => s.setName('editar').setDescription('Corrige o motivo').addIntegerOption(oNumero).addStringOption(oMotivo()))
    .addSubcommand((s) => s.setName('anular').setDescription('Anula um caso, que deixa de contar').addIntegerOption(oNumero).addStringOption(oMotivo())),
  permissao: 'staff', async executar(i, ctx) {
    const sub = i.options.getSubcommand(); const n = i.options.getInteger('numero');
    if (sub === 'anular') return i.editReply(await anularCaso(i, ctx, n, textoObrigatorio(i.options.getString('motivo'))));
    const c = lerCaso(ctx, i.guildId, n);
    if (sub === 'ver') return i.editReply({ embeds: [ctx.embed(`Caso #${n}`, `**Usuário:** <@${c.usuario}> (\`${c.usuario}\`)\n**Origem:** ${c.origem ?? 'manual'}\n\n${textoCaso(ctx, c, 1000)}`)] });
    const motivo = textoObrigatorio(i.options.getString('motivo'));
    if (c.usuario === i.user.id) throw new Error('Você não pode editar um caso seu.');
    if (c.autor !== i.user.id && !i.member.permissions.has(P.ManageGuild)) throw new Error('Só quem criou o caso ou quem tem Gerenciar servidor pode editar.');
    ctx.db.run('UPDATE casos SET motivo = ? WHERE guild = ? AND numero = ?', motivo, i.guildId, n);
    await ctx.log(i.guild, `Caso #${n} editado`, `**Por:** <@${i.user.id}>\n**Antes:** ${c.motivo}\n**Depois:** ${motivo}`);
    return i.editReply(`✅ Motivo do caso **#${n}** corrigido.`);
  } },
  { dados: cmd('nota', 'Notas internas, que só a equipe vê')
    .addSubcommand((s) => s.setName('adicionar').setDescription('Guarda uma nota').addUserOption(oUsuario()).addStringOption((o) => o.setName('texto').setDescription('Nota').setRequired(true).setMaxLength(1000)))
    .addSubcommand((s) => s.setName('listar').setDescription('Mostra as notas').addUserOption(oUsuario()))
    .addSubcommand((s) => s.setName('apagar').setDescription('Apaga uma nota').addIntegerOption((o) => o.setName('numero').setDescription('Número da nota').setRequired(true).setMinValue(1))),
  permissao: 'staff', async executar(i, ctx) {
    const sub = i.options.getSubcommand();
    if (sub === 'listar') return i.editReply(telaNotas(ctx, i.guildId, i.options.getUser('usuario').id, 0));
    if (sub === 'apagar') {
      const n = ctx.db.get('SELECT * FROM moderacao_notas WHERE guild = ? AND id = ?', i.guildId, i.options.getInteger('numero'));
      if (!n) throw new Error('Essa nota não existe.');
      if (n.autor !== i.user.id && !i.member.permissions.has(P.ManageGuild)) throw new Error('Só quem escreveu ou quem tem Gerenciar servidor pode apagar.');
      ctx.db.run('DELETE FROM moderacao_notas WHERE id = ?', n.id);
      return i.editReply('✅ Nota apagada.');
    }
    const u = i.options.getUser('usuario').id;
    ctx.db.run('INSERT INTO moderacao_notas (guild, usuario, autor, texto, criado_em) VALUES (?, ?, ?, ?, ?)', i.guildId, u, i.user.id, textoObrigatorio(i.options.getString('texto'), 'texto'), ctx.agora());
    return i.editReply({ content: `✅ Nota guardada sobre <@${u}>. A pessoa não foi avisada.`, ...semPing });
  } },
  { dados: cmd('limpar', 'Apaga mensagens em lote')
    .addSubcommand((s) => oCanais(s.setName('canal').setDescription('Apaga as últimas mensagens de um canal ou de vários, com filtros')
      .addIntegerOption((o) => o.setName('quantidade').setDescription('Quantas apagar em cada canal').setRequired(true).setMinValue(1).setMaxValue(500))
      .addUserOption((o) => o.setName('usuario').setDescription('Só desta pessoa'))
      .addStringOption((o) => o.setName('texto').setDescription('Só as que contêm este texto').setMaxLength(100))
      .addBooleanOption((o) => o.setName('so_bots').setDescription('Só de bots')).addBooleanOption((o) => o.setName('so_anexos').setDescription('Só com anexos')).addBooleanOption((o) => o.setName('so_links').setDescription('Só com links'))
      .addStringOption((o) => o.setName('periodo').setDescription('Só as recentes. Ex.: 30m, 2h, 7d').setMaxLength(20))
      .addBooleanOption((o) => o.setName('incluir_fixadas').setDescription('Apagar também as fixadas')), 'Canal (padrão: este)'))
    .addSubcommand((s) => oCanais(s.setName('usuario').setDescription('Apaga as últimas mensagens de uma pessoa, em todos os canais ou só em alguns').addUserOption(oUsuario())
      .addIntegerOption((o) => o.setName('quantidade').setDescription('Só as últimas tantas, somando os canais').setMinValue(1).setMaxValue(500))
      .addStringOption((o) => o.setName('periodo').setDescription('Padrão: 1d, ou 14 dias se você der a quantidade').setMaxLength(20)), 'Só neste canal (padrão: todos)'))
    .addSubcommand((s) => s.setName('painel').setDescription('Escolha até 25 canais, pessoas e filtros, e veja quantas são antes de apagar')),
  permissao: 'staff', executar(i, ctx) {
    const sub = i.options.getSubcommand(); if (sub !== 'painel') return sub === 'canal' ? limparCanal(i, ctx) : limparUsuario(i, ctx);
    exigir(ctx, i.member, 'ManageMessages'); const p = { canais: TIPOS_LIMPAR.includes(i.channel?.type) ? [i.channel.id] : [], usuarios: [], filtros: [], quantidade: 50, periodo: null, periodoTxt: '', texto: null, autor: i.user.id, guild: i.guildId };
    const id = guardar(ctx, p, 14 * MIN); return i.editReply(telaLimpar(ctx, id, pendentes.get(id)));
  } },
  { dados: cmd('lento', 'Liga, muda ou desliga o modo lento de um canal').addStringOption((o) => o.setName('tempo').setDescription('Espera entre mensagens: 5s, 1m, 2h. Use 0 para desligar').setRequired(true).setMaxLength(20))
    .addChannelOption((o) => o.setName('canal').setDescription('Canal (padrão: este)').addChannelTypes(ChannelType.GuildText, ChannelType.GuildVoice, ChannelType.GuildStageVoice, ChannelType.GuildForum, ChannelType.GuildMedia, ChannelType.PublicThread, ChannelType.PrivateThread)), permissao: 'staff', executar: comandoLento },
  { dados: cmd('voz', 'Move, desconecta ou fecha o microfone de quem está em call')
    .addSubcommand((s) => s.setName('mover').setDescription('Leva uma pessoa para outra sala').addUserOption(oUsuario('Pessoa em call')).addChannelOption(oSala('para', 'Sala de destino')).addStringOption(oMotivo(false)))
    .addSubcommand((s) => s.setName('mover-todos').setDescription('Leva todos de uma sala para outra').addChannelOption(oSala('de', 'Sala de origem')).addChannelOption(oSala('para', 'Sala de destino')).addStringOption(oMotivo(false)))
    .addSubcommand((s) => s.setName('desconectar').setDescription('Tira uma pessoa da call').addUserOption(oUsuario('Pessoa em call')).addStringOption(oMotivo(false)))
    .addSubcommand((s) => s.setName('mutar').setDescription('Fecha o microfone de uma pessoa').addUserOption(oUsuario('Pessoa em call')).addStringOption(oMotivo(false)))
    .addSubcommand((s) => s.setName('desmutar').setDescription('Libera o microfone de uma pessoa').addUserOption(oUsuario('Pessoa em call')).addStringOption(oMotivo(false))), permissao: 'staff', executar: comandoVoz },
  ...[false, true].map((abrir) => ({ dados: cmd(abrir ? 'destrancar' : 'trancar', abrir ? 'Devolve as permissões de antes da tranca' : 'Deixa canais só para leitura, guardando as permissões atuais')
    .addSubcommand((s) => s.setName('canal').setDescription(abrir ? 'Reabre um canal, com as permissões de antes' : 'Deixa um canal só para leitura').addStringOption(oMotivo(!abrir)).addChannelOption((o) => o.setName('canal').setDescription('Canal (padrão: este)').addChannelTypes(...TRANCAVEIS)).addStringOption(oPrazo))
    .addSubcommand((s) => { s.setName('categoria').setDescription(abrir ? 'Reabre os canais de uma categoria' : 'Deixa uma categoria inteira só para leitura').addChannelOption((o) => o.setName('categoria').setDescription('Categoria').setRequired(true).addChannelTypes(ChannelType.GuildCategory)).addStringOption(oMotivo(!abrir)); if (!abrir) s.addStringOption(oPrazo); return s; })
    .addSubcommand((s) => s.setName('servidor').setDescription(abrir ? 'Reabre o servidor inteiro' : 'Deixa o servidor inteiro só para leitura').addStringOption(oMotivo(!abrir)).addStringOption(oPrazo)),
  permissao: 'staff', executar: (i, ctx) => comandoTranca(i, ctx, abrir) })).map((c, k) => { const j = c.dados; if (k === 0) j.addSubcommand((s) => s.setName('lista').setDescription('Mostra os canais trancados, por quem e até quando')); else for (const s of j.options) s.options = s.options.filter((o) => o.name !== 'duracao'); return c; }),
  { dados: cmd('punidos', 'Quem está silenciado, em quarentena ou banido com prazo agora'), permissao: 'staff', executar: (i, ctx) => i.editReply(telaPunidos(ctx, i.guild, 0)) },
  { dados: cmd('equipe', 'Acompanha as ações da equipe').addSubcommand((s) => s.setName('resumo').setDescription('Ações por moderador em um período')
    .addStringOption((o) => o.setName('periodo').setDescription('Padrão: 7d. Ex.: 24h, 30d').setMaxLength(10)).addUserOption((o) => o.setName('moderador').setDescription('Só desta pessoa'))),
  permissao: 'staff', async executar(i, ctx) {
    exigir(ctx, i.member, 'ManageGuild');
    const periodo = duracaoOpcional(i.options.getString('periodo')) ?? 7 * DIA; const m = i.options.getUser('moderador')?.id ?? null;
    const linhas = ctx.db.all('SELECT autor, tipo, COUNT(*) AS t, SUM(anulado) AS a FROM casos WHERE guild = ?1 AND criado_em >= ?2 AND autor <> ?3 AND (?4 IS NULL OR autor = ?4) GROUP BY autor, tipo', i.guildId, ctx.agora() - periodo, ctx.client.user.id, m);
    const por = new Map();
    for (const l of linhas) { const x = por.get(l.autor) ?? { total: 0, anulados: 0, tipos: [] }; x.total += l.t; x.anulados += l.a; x.tipos.push(`${ctx.NOME_TIPO[l.tipo] ?? l.tipo} ${l.t}`); por.set(l.autor, x); }
    const texto = [...por].sort((a, b) => b[1].total - a[1].total).slice(0, 25).map(([id, x]) => `<@${id}> · **${x.total}**${x.anulados ? ` (${x.anulados} anulados)` : ''}\n${x.tipos.join(' · ')}`).join('\n');
    return i.editReply(await ctx.emImagem(i, { embeds: [ctx.embed(`Ações da equipe · últimos ${textoDuracao(periodo)}`, texto || 'Nenhuma ação registrada.')], ...semPing }, { icone: 'escudo' }));
  } },
  { dados: cmd('apelido', 'Muda, tira ou corrige apelidos')
    .addSubcommand((s) => s.setName('mudar').setDescription('Dá um apelido').addUserOption(oUsuario('Membro')).addStringOption((o) => o.setName('apelido').setDescription('Até 32 letras').setRequired(true).setMaxLength(32)))
    .addSubcommand((s) => s.setName('limpar').setDescription('Volta ao nome normal').addUserOption(oUsuario('Membro')))
    .addSubcommand((s) => s.setName('corrigir').setDescription('Troca letras enfeitadas por letras comuns').addUserOption(oUsuario('Membro')))
    .addSubcommand((s) => s.setName('corrigir-todos').setDescription('Acha os nomes difíceis de ler e corrige, com confirmação')), permissao: 'staff', executar: comandoApelido },
  { dados: cmd('banidos', 'Lista os banidos, com busca e botão para desbanir').addStringOption((o) => o.setName('buscar').setDescription('Nome, ID ou parte do motivo').setMaxLength(60)), permissao: 'staff', executar: comandoBanidos },
  { dados: new ContextMenuCommandBuilder().setName('Punir').setType(ApplicationCommandType.User), permissao: 'staff', executar: (i, ctx) => i.editReply(telaPunir(ctx, i, i.targetUser.id)) },
  { dados: new ContextMenuCommandBuilder().setName('Ver histórico').setType(ApplicationCommandType.User), permissao: 'staff', executar: (i, ctx) => i.editReply(telaHistorico(ctx, i.guildId, i.targetUser.id, 0)) },
  { dados: new ContextMenuCommandBuilder().setName('Apagar daqui para baixo').setType(ApplicationCommandType.Message), permissao: 'staff', executar: apagarDaqui },
  { dados: new ContextMenuCommandBuilder().setName('Denunciar mensagem').setType(ApplicationCommandType.Message), permissao: 'todos', semDefer: true, async executar(i, ctx) {
    const m = i.targetMessage; const anexos = [...(m.attachments?.values() ?? [])].map((a) => `[anexo: ${a.name}]`);
    return abrirDenuncia(i, ctx, { alvo: m.webhookId ? null : m.author.id, canal: m.channelId, mensagem: m.id, trecho: cortar([m.content, ...anexos].filter(Boolean).join('\n') || '[sem texto]', 1000) });
  } },
  { dados: new ContextMenuCommandBuilder().setName('Denunciar usuário').setType(ApplicationCommandType.User), permissao: 'todos', semDefer: true, executar: async (i, ctx) => abrirDenuncia(i, ctx, { alvo: i.targetUser.id }) },
];

module.exports = {
  nome: 'moderacao', titulo: 'Moderação', prefixo: 'mo', descricao: 'Punições com registro, avisos acumulados, denúncias e trancas.',
  padrao: {
    avisosAtivo: null, avisosDias: 30, degraus: '3 = silenciar 1h\n5 = expulsar\n7 = banir', conviteKick: false, liberarStaff: false,
    menorDias: 365, menorTexto: null, contestacao: null,
    denunciasAtivo: true, denunciasHora: 5, avisarDenunciante: true,
    equipeAtivo: true, equipeQtd: 10, equipeMinutos: 10, avisoTranca: true, limparCanais: 50,
  },
  campos: [
    { chave: 'avisosAtivo', nome: 'Ação automática por avisos', tipo: 'bool' },
    { chave: 'avisosDias', nome: 'Avisos valem por', tipo: 'numero', min: 1, max: 365, unidade: 'dias' },
    { chave: 'degraus', nome: 'Degraus de avisos', tipo: 'texto', max: 400, validar: validarDegraus, dica: 'Um por linha: 3 = silenciar 1h, 5 = expulsar, 7 = banir. Passou do último, repete o último.' },
    { chave: 'conviteKick', nome: 'Convite ao expulsar', tipo: 'bool', dica: 'Padrão de /punir expulsar e da expulsão por avisos.' },
    { chave: 'liberarStaff', nome: 'Cargos da staff punem sem permissão', tipo: 'bool', dica: 'Desligado: precisam ter Banir, Expulsar ou Silenciar no Discord.' },
    { chave: 'menorDias', nome: 'Ban por menor de idade dura', tipo: 'numero', min: 30, max: 2000, unidade: 'dias' },
    { chave: 'menorTexto', nome: 'Texto sobre o servidor (menor de idade)', tipo: 'texto', max: 900, dica: 'Explica o intuito do servidor na mensagem privada.' },
    { chave: 'contestacao', nome: 'Como contestar (menor de idade)', tipo: 'texto', max: 300, dica: 'Ex.: um link ou o @ de alguém da equipe.' },
    { chave: 'denunciasAtivo', nome: 'Denúncias de membros', tipo: 'bool' },
    { chave: 'denunciasHora', nome: 'Denúncias por pessoa por hora', tipo: 'numero', min: 1, max: 50 },
    { chave: 'avisarDenunciante', nome: 'Avisar o denunciante no fim', tipo: 'bool', dica: 'Mensagem privada sem detalhes. Nunca enviada se o alvo é da equipe.' },
    { chave: 'equipeAtivo', nome: 'Alerta de moderador fora do normal', tipo: 'bool' },
    { chave: 'equipeQtd', nome: 'Punições graves para alertar', tipo: 'numero', min: 2, max: 200 },
    { chave: 'equipeMinutos', nome: 'Em quantos minutos', tipo: 'numero', min: 1, max: 1440, unidade: 'min' },
    { chave: 'avisoTranca', nome: 'Avisar no canal ao trancar', tipo: 'bool' },
    { chave: 'limparCanais', nome: 'Canais por limpeza de usuário', tipo: 'numero', min: 5, max: 200 },
  ],
  esquema: `
CREATE TABLE IF NOT EXISTS moderacao_notas (id INTEGER PRIMARY KEY AUTOINCREMENT, guild TEXT, usuario TEXT, autor TEXT, texto TEXT, criado_em INTEGER);
CREATE INDEX IF NOT EXISTS moderacao_notas_usuario ON moderacao_notas (guild, usuario);
CREATE TABLE IF NOT EXISTS moderacao_degraus (guild TEXT, caso INTEGER, criado_em INTEGER, PRIMARY KEY (guild, caso));
CREATE TABLE IF NOT EXISTS moderacao_trancas (guild TEXT, canal TEXT, estado TEXT, motivo TEXT, autor TEXT, criado_em INTEGER, ate INTEGER, PRIMARY KEY (guild, canal));
CREATE TABLE IF NOT EXISTS moderacao_denuncias (id INTEGER PRIMARY KEY AUTOINCREMENT, guild TEXT, alvo TEXT, alvo_staff INTEGER DEFAULT 0, canal TEXT, mensagem TEXT, trecho TEXT,
  status TEXT DEFAULT 'aberta', responsavel TEXT, acoes TEXT, apagada INTEGER DEFAULT 0, alerta_canal TEXT, alerta_msg TEXT, criado_em INTEGER);
CREATE INDEX IF NOT EXISTS moderacao_denuncias_msg ON moderacao_denuncias (guild, mensagem);
CREATE TABLE IF NOT EXISTS moderacao_denunciantes (denuncia INTEGER, usuario TEXT, motivo TEXT, criado_em INTEGER, PRIMARY KEY (denuncia, usuario));
CREATE INDEX IF NOT EXISTS casos_autor ON casos (guild, autor, criado_em);`,
  comandos,
  async componente(i, ctx) {
    const [, acao, a, b] = i.customId.split(':');
    if (acao === 'dn') return receberDenuncia(i, ctx, a);
    exigir(ctx, i.member);
    if (acao === 'nao') { resgatar(ctx, a, i); return i.update({ content: 'Cancelado.', embeds: [], components: [] }); }
    if (acao === 'pg') return i.update(telaPunidos(ctx, i.guild, Number(a)));
    if (acao === 'l') return painelLimpar(i, ctx, a, b);
    if (['bp', 'bs', 'bd'].includes(acao)) return componenteBanidos(i, ctx, acao, a, b);
    if (acao === 'pu') return modalPunir(i, ctx, a, b);
    if (acao === 'pm') return enviarPunir(i, ctx, a, b);
    if (acao === 'h') return i.update(telaHistorico(ctx, i.guildId, a, Number(b)));
    if (acao === 'n') return i.update(telaNotas(ctx, i.guildId, a, Number(b)));
    if (acao === 'r') return decidirDenuncia(i, ctx, a, b);
    if (acao === 'rm') return decidirDenuncia(i, ctx, a, b, textoObrigatorio(i.fields.getTextInputValue('motivo')));
    if (acao !== 'ok') return undefined;
    const p = resgatar(ctx, a, i);
    if (!p) return i.update({ content: 'Confirmação expirada. Use o comando de novo.', embeds: [], components: [] });
    if (p.tipo === 'apelidos') { exigir(ctx, i.member, 'ManageNicknames'); await i.update({ content: 'Corrigindo…', embeds: [], components: [] }); return corrigirApelidos(i, ctx, p.lista); }
    if (p.tipo === 'menor') {
      exigir(ctx, i.member, 'BanMembers');
      await i.update({ content: 'Trabalhando…', embeds: [], components: [] });
      return i.editReply({ content: await punir(i, ctx, p.alvo, 'ban', { motivo: 'Servidor só para maiores de 18 anos', duracao: p.duracao, origem: 'menor de idade', mensagem: mensagemMenor(ctx, i.guild, p.duracao) }), ...semPing });
    }
    exigir(ctx, i.member, 'ManageChannels');
    await i.update({ content: 'Trancando…', embeds: [], components: [] });
    return trancarVarios(i, ctx, [...i.guild.channels.cache.values()].filter((c) => TRANCAVEIS.includes(c.type)), false, p.motivo, 'servidor inteiro', p.ate);
  },
  // Canal apagado mantém a tranca por 30 dias: se um backup o recriar trancado, /destrancar ainda funciona.
  tarefas: [{ cada: MIN, fn: vencerTrancas }, { cada: 6 * HORA, fn(ctx) {
    // Denúncias guardam quem denunciou: não ficam para sempre.
    const antes = ctx.agora() - 180 * DIA;
    ctx.db.run('DELETE FROM moderacao_denunciantes WHERE denuncia IN (SELECT id FROM moderacao_denuncias WHERE criado_em < ?)', antes);
    ctx.db.run('DELETE FROM moderacao_denuncias WHERE criado_em < ?', antes);
    for (const l of ctx.db.all('SELECT guild, canal FROM moderacao_trancas WHERE criado_em < ?', ctx.agora() - 30 * DIA)) { const g = ctx.client.guilds.cache.get(l.guild); if (g?.available !== false && g && !g.channels.cache.has(l.canal)) ctx.db.run('DELETE FROM moderacao_trancas WHERE guild = ? AND canal = ?', l.guild, l.canal); }
    ctx.db.run('DELETE FROM moderacao_degraus WHERE criado_em < ?', ctx.agora() - 366 * DIA);
  } }],
  aoInstalar: 'ação automática por avisos (3 silencia, 5 expulsa, 7 bane), denúncias pelo botão direito e alerta de punições em excesso.',
  async instalar(guild, ctx) {
    if (ctx.cfg(guild.id, 'moderacao').avisosAtivo == null) ctx.salvarCfg(guild.id, 'moderacao', { avisosAtivo: true });
    const falta = ['ModerateMembers', 'KickMembers', 'BanMembers', 'ManageMessages', 'ManageChannels', 'ManageRoles', 'CreateInstantInvite', 'ReadMessageHistory'].filter((p) => !guild.members.me.permissions.has(P[p]));
    if (falta.length) throw new Error(`ligada, mas falta ao meu cargo: ${falta.map((p) => NOME_PERM[p]).join(', ')}`);
    return 'Moderação ligada';
  },
  preparar(ctx) {
    if (!ctx.db.all('PRAGMA table_info(moderacao_trancas)').some((x) => x.name === 'ate')) ctx.db.exec('ALTER TABLE moderacao_trancas ADD COLUMN ate INTEGER'); // banco de antes do prazo
    ctx.trancados = (gid) => new Set(ctx.db.all('SELECT canal FROM moderacao_trancas WHERE guild = ?', gid).map((x) => x.canal));
    ctx.bus.on('idsTrocados', ({ guild, mapa }) => {
      for (const l of ctx.db.all('SELECT canal, estado FROM moderacao_trancas WHERE guild = ?', guild.id)) {
        const canal = mapa.get(l.canal) ?? l.canal; const estado = JSON.stringify(JSON.parse(l.estado).map((a) => ({ ...a, id: mapa.get(a.id) ?? a.id })));
        if (canal !== l.canal || estado !== l.estado) ctx.db.run('UPDATE OR REPLACE moderacao_trancas SET canal = ?, estado = ? WHERE guild = ? AND canal = ?', canal, estado, guild.id, l.canal);
      }
    });
    ctx.bus.on('punicao', (e) => aoPunir(ctx, e).catch((x) => console.error('[moderacao.punicao]', x)));
    ctx.vigiarEquipe = (guild, autorId) => vigiarEquipe(ctx, guild, autorId); // usado por registros.js para ações feitas na mão
  },
  lerDegraus, trancarCanal, destrancarCanal,
};
