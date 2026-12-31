// Radar de ataques: junta os sinais de todos os módulos, diz com qual ataque conhecido aquilo se parece e, se a equipe deixou, age.
const { SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle: B, StringSelectMenuBuilder, AuditLogEvent: A, MessageFlags, PermissionFlagsBits: P } = require('discord.js');
const { MIN, HORA, DIA, cortar, quando, normalizar } = require('../nucleo/util'); const { TEXTO, CONDUTA, OUTROS, CATALOGO, FALSO_OFICIAL, WEBHOOK, preparar, classificar } = require('../nucleo/ataques');
const S = require('./antispam')._teste; const { comparar } = require('./entrada')._teste;

const JANELA = 15 * MIN; const PERIGO = [P.Administrator, P.ManageGuild, P.ManageRoles, P.ManageChannels, P.ManageWebhooks, P.BanMembers, P.KickMembers].reduce((a, b) => a | b, 0n);
const MODOS = { desligado: '❌ desligado', avisar: '🔔 só avisa', agir: '🛑 age' }; const NIVEL = { suspeito: 'suspeita', provavel: 'provável' };
const ACOES = { avisar: 'Só avisar', apagar: 'Apagar a mensagem', silenciar: 'Apagar e silenciar 1 hora', quarentena: 'Apagar e pôr em quarentena', expulsar: 'Apagar e expulsar', banir: 'Apagar e banir' }; const PUNE = { silenciar: 'timeout', quarentena: 'quarentena', expulsar: 'kick', banir: 'ban' };
const linha = (...c) => new ActionRowBuilder().addComponents(...c); const botao = (id, rotulo, estilo = B.Secondary) => new ButtonBuilder().setCustomId(`rd:${id}`).setLabel(rotulo).setStyle(estilo); const semPing = { allowedMentions: { parse: [] } };
const modo = (ctx, gid, id) => ctx.cfg(gid, 'radar').modos[id] ?? CATALOGO[id].modo;

// ---- memória curta ----
const condutas = new Map(); const recentes = new Map(); const logs = new Map(); // "servidor:pessoa" -> sinais; "servidor:ataque:pessoa" -> incidente; servidor -> canais de registro
function limparMemoria(ctx) {
  const t = ctx.agora(); for (const [k, l] of condutas) if (t - l.at(-1).t > JANELA) condutas.delete(k); for (const [k, x] of recentes) if (t - x.t > HORA) recentes.delete(k);
  for (const g of ctx.client.guilds.cache.values()) lembrarLogs(ctx, g); ctx.db.run('DELETE FROM radar_incidentes WHERE em < ?', t - 90 * DIA); ctx.db.run('DELETE FROM radar_memoria WHERE em < ?', t - 180 * DIA);
}
// Quando o canal de registros é apagado, a configuração já foi limpa: é preciso saber qual era.
const lembrarLogs = (ctx, g) => { const c = ctx.cfg(g.id, 'geral'); if (c.canalLogs || c.canalAlertas) logs.set(g.id, new Set([c.canalLogs, c.canalAlertas].filter(Boolean))); };

// ---- incidentes ----
const obter = (ctx, gid, id) => { const x = ctx.db.get('SELECT * FROM radar_incidentes WHERE guild = ? AND id = ?', gid, Number(id) || 0); return x && { ...x, sinais: JSON.parse(x.sinais) }; };
function anotar(ctx, guild, x) {
  const { lastInsertRowid } = ctx.db.run('INSERT INTO radar_incidentes (guild, ataque, quem, nivel, sinais, canal, msg, fez, chave, estado, em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', guild.id, x.ataque, x.quem ?? null, x.nivel, JSON.stringify(x.sinais ?? []), x.canal ?? null, x.msg ?? null, x.fez ?? null, x.chave ?? null, 'aberto', ctx.agora());
  const id = Number(lastInsertRowid); recentes.set(`${guild.id}:${x.ataque}:${x.quem ?? ''}`, { id, t: ctx.agora(), nivel: x.nivel }); return id;
}
const jaVisto = (ctx, guild, ataque, quem, nivel, ms = 10 * MIN) => { const x = recentes.get(`${guild.id}:${ataque}:${quem ?? ''}`); return x && ctx.agora() - x.t < ms && !(nivel === 'provavel' && x.nivel === 'suspeito') ? x : null; };
// Link desarmado: ninguém da equipe pode clicar sem querer no golpe que está analisando.
const trecho = (t) => cortar(String(t).replace(/`/g, "'").replace(/https?:\/\//gi, 'hxxp://').replace(/\s+/g, ' ').trim(), 300);
async function avisar(ctx, guild, id, { texto, extra = [], botoes = [], cor } = {}) {
  const x = obter(ctx, guild.id, id); const a = CATALOGO[x.ataque]; const membro = x.quem && guild.members.cache.get(x.quem); const comum = membro && !membro.user.bot && !ctx.ehStaff(membro);
  const corpo = [x.quem && `**Quem:** <@${x.quem}> (\`${x.quem}\`)`, x.canal && `**Onde:** <#${x.canal}>${x.msg && !x.fez ? ` · [ver mensagem](https://discord.com/channels/${guild.id}/${x.canal}/${x.msg})` : ''}`, texto && !a.secreto && `\`\`\`${trecho(texto)}\`\`\``, x.sinais.length && `**Por que acho isso:**\n${x.sinais.map((s) => `• ${s}`).join('\n')}`, x.fez ? `**O que fiz:** ${x.fez}` : '**O que fiz:** nada, só avisei.', ...extra, `**O que fazer:**\n${a.fazer.map((s) => `• ${s}`).join('\n')}`].filter(Boolean).join('\n');
  const l = [...botoes, x.ataque in TEXTO && !x.fez && !a.secreto && x.ataque !== 'extorsao' && x.ataque !== 'menor' && comum && botao(`agir:${id}`, 'Apagar e silenciar', B.Danger), comum && botao(`ban:${id}`, 'Banir', B.Danger), botao(`falso:${id}`, 'Falso alarme'), botao(`como:${x.ataque}`, 'Como funciona')].filter(Boolean);
  return ctx.alertar(guild, `Parece: ${a.nome} (${NIVEL[x.nivel]})`, corpo, cor ?? (x.nivel === 'provavel' ? 'grave' : 'aviso'), { components: [linha(...l.slice(0, 5))] });
}

// ---- ligar os pontos ----
const LEVES = ['menor', 'dados', 'extorsao', 'endereco', 'defesa', 'onda', 'coordenado', 'segredo', 'lenta', 'imitacao']; const PESADOS = ['raid', 'nuke', 'equipe', 'bot', 'webhook', 'spam']; const CONTAS = ['nitro', 'qr', 'clickfix', 'arquivo', 'golpe', 'suporte', 'dinheiro', 'codigo', 'pix'];
async function correlacionar(ctx, guild) {
  const t = ctx.agora(); const l = ctx.db.all("SELECT * FROM radar_incidentes WHERE guild = ? AND em > ? AND estado <> 'falso' ORDER BY em", guild.id, t - HORA).filter((x) => !LEVES.includes(x.ataque)); const hist = (y) => [...y].slice(-8).map((x) => `${quando(x.em, 'T')} ${CATALOGO[x.ataque].nome}${x.quem ? `: <@${x.quem}>` : ''}`);
  const agora = l.filter((x) => x.em > t - JANELA); const tipos = new Set(agora.map((x) => x.ataque)); const pesados = agora.filter((x) => PESADOS.includes(x.ataque));
  // Dois rótulos para a mesma conta são o mesmo ataque visto de dois jeitos: precisa haver outra pessoa ou uma raid no meio.
  if (tipos.size >= 2 && pesados.length && new Set(agora.map((x) => x.quem ?? x.ataque)).size >= 2) await conjunto(ctx, guild, 'coordenado', hist(agora));
  const contas = l.filter((x) => CONTAS.includes(x.ataque) && x.nivel === 'provavel' && x.quem); if (new Set(contas.map((x) => x.quem)).size >= 3) return conjunto(ctx, guild, 'onda', hist(contas));
}
async function conjunto(ctx, guild, ataque, sinais) {
  const m = modo(ctx, guild.id, ataque); if (m === 'desligado' || jaVisto(ctx, guild, ataque, null, 'suspeito', HORA)) return; const id = anotar(ctx, guild, { ataque, nivel: 'provavel', sinais });
  if (m === 'agir' && ctx.panico) { const r = await ctx.panico.ligar(guild, `Radar: ${CATALOGO[ataque].nome}`, null).catch((e) => ({ ok: false, erro: e.message })); ctx.db.run('UPDATE radar_incidentes SET fez = ? WHERE id = ?', r.ja ? 'o modo pânico já estava ligado' : r.ok ? 'liguei o modo pânico' : 'tentei ligar o modo pânico e não consegui: confira minhas permissões', id); }
  return avisar(ctx, guild, id, { cor: 'grave', botoes: ctx.panico && !ctx.panico.ativo(guild.id) ? [new ButtonBuilder().setCustomId('en:pan:on').setLabel('Ligar modo pânico').setStyle(B.Danger)] : [] });
}

// ---- mensagens ----
const chaveDe = (texto, x) => { const a = S.assinarTexto(texto)?.chave; return a ? `t:${a.slice(0, 300)}` : x.externos[0] ? `h:${x.externos[0]}` : null; };
const lembrado = (ctx, gid, chave) => chave && ctx.db.get('SELECT tipo, ataque FROM radar_memoria WHERE guild = ? AND chave = ?', gid, chave);
const lembrar = (ctx, x, tipo) => x.chave && ctx.db.run('INSERT INTO radar_memoria VALUES (?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET tipo = excluded.tipo, ataque = excluded.ataque, em = excluded.em', x.guild, x.chave, x.ataque, tipo, ctx.agora());
function ler(msg) {
  const texto = S.textoDe(msg, false); const links = S.acharLinks(texto); const anexos = S.anexosDe(msg);
  return { texto, x: preparar({ texto, links, conhecidos: (l) => S.conhecido(l), golpe: S.linkGolpe(texto, links), arquivos: anexos.map((a) => a.name ?? ''), imagens: anexos.filter((a) => /^image\//.test(a.contentType ?? '')).length, todos: Boolean(msg.mentions?.everyone) || S.temEveryone(texto), autor: `${msg.author?.username ?? ''} ${msg.author?.globalName ?? ''} ${msg.member?.nickname ?? ''}` }) };
}
const apagar = async (ctx, guild, canal, id) => (await S.apagar(ctx, guild, [{ canal, id }])).n > 0;
const castigar = (ctx, guild, uid, motivo, invadida) => ctx.punir(guild, uid, 'timeout', null, { motivo, origem: 'radar', duracao: HORA, mensagem: invadida ? S.textoGolpe('', true) : null });
async function olhar(ctx, msg) {
  const { guild } = msg; if (!guild || msg.system || msg.interactionMetadata || msg.author?.id === ctx.client.user.id || !ctx.cfg(guild.id, 'radar').ativo) return;
  if (!msg.content && !msg.attachments?.size && !msg.messageSnapshots?.size) return; const { texto, x } = ler(msg); const so18 = Boolean(ctx.verif(guild.id)?.ativo);
  if (msg.webhookId) return msg.applicationId || msg.flags?.has?.(MessageFlags.IsCrosspost) ? undefined : olharWebhook(ctx, msg, texto, x);
  if (msg.author.bot) { if (x.golpe) await olharBot(ctx, msg, texto, x); return; }
  const uid = msg.author.id; const membro = msg.member ?? await guild.members.fetch(uid).catch(() => null); const staff = ctx.ehStaff(membro); const cs = ctx.cfg(guild.id, 'antispam');
  const isento = cs.cargosIsentos.some((id) => membro?.roles.cache.has(id)) || [msg.channelId, msg.channel?.parentId, msg.channel?.parent?.parentId].some((id) => id && cs.canaisIsentos.includes(id));
  if (!staff && !isento) { const r = regraCasada(ctx, guild.id, x); if (r) return aplicarRegra(ctx, msg, r, texto); }
  const chave = chaveDe(texto, x); const mem = lembrado(ctx, guild.id, chave); let l = classificar(x, { so18 }).filter((c) => modo(ctx, guild.id, c.id) !== 'desligado');
  if (mem?.tipo === 'mau' && TEXTO[mem.ataque] && modo(ctx, guild.id, mem.ataque) !== 'desligado') l = [{ id: mem.ataque, nivel: 'provavel', sinais: ['Igual a um golpe que a equipe já confirmou aqui', ...(l.find((c) => c.id === mem.ataque)?.sinais ?? [])] }];
  if (staff) { // Da equipe só se apaga segredo. O resto vira sinal de conta invadida.
    if (l.some((c) => c.nivel === 'provavel' && CONTAS.includes(c.id))) await sinal(ctx, guild, uid, 'golpe', `em ${msg.channel}`); if (x.todos && x.externos.length) await sinal(ctx, guild, uid, 'todos'); l = l.filter((c) => TEXTO[c.id].equipe);
  } else if (isento) l = l.filter((c) => TEXTO[c.id].equipe);
  if (mem?.tipo === 'bom') l = l.filter((c) => TEXTO[c.id].secreto && c.id === 'segredo'); if (!l.length) return; return agirTexto(ctx, msg, l[0], texto, x, chave);
}
async function agirTexto(ctx, msg, c, texto, x, chave) {
  const { guild } = msg; const uid = msg.author.id; const a = TEXTO[c.id]; const age = modo(ctx, guild.id, c.id) === 'agir' && c.nivel === 'provavel'; const visto = jaVisto(ctx, guild, c.id, uid, c.nivel); if (visto && !age) return;
  // O anti-spam já vai apagar e pontuar este link: aqui só se dá nome ao ataque.
  const outro = age && x.golpe && ctx.cfg(guild.id, 'antispam').linksGolpe === 'agir' && !a.secreto; let id = visto?.id; if (!visto) id = anotar(ctx, guild, { ataque: c.id, quem: uid, nivel: c.nivel, sinais: c.sinais, canal: msg.channelId, msg: msg.id, chave: a.secreto ? null : chave }); // antes de qualquer espera: a próxima mensagem já encontra o registro
  if (age) {
    const feito = []; if (outro) feito.push('o anti-spam cuidou da mensagem'); else {
      feito.push(await apagar(ctx, guild, msg.channelId, msg.id) ? 'apaguei a mensagem' : '⚠️ não consegui apagar a mensagem');
      if (c.id === 'segredo') { const w = WEBHOOK.exec(x.cru)?.[1]; const h = w && await ctx.client.fetchWebhook(w).catch(() => null); if (h?.guildId === guild.id) await h.delete('Endereço publicado no chat').then(() => feito.push('apaguei o webhook'), () => feito.push('⚠️ não consegui apagar o webhook')); await ctx.dm(msg.author, guild, { embeds: [ctx.embed('Apaguei sua mensagem', `Ela tinha ${w ? 'o endereço secreto de um webhook' : 'o que parece ser o token de um bot'}. ${a.fazer[w ? 1 : 0]}`, 'aviso')] }); }
      if (!a.soApaga && !visto) { const r = await castigar(ctx, guild, uid, `Parece ${a.nome.toLowerCase()}`, true); feito.push(r.ok ? 'silenciei a conta por 1 hora' : `⚠️ não consegui silenciar: ${r.erro}`); }
    }
    if (visto) return; ctx.db.run('UPDATE radar_incidentes SET fez = ? WHERE id = ?', feito.join('; '), id); if (outro) return correlacionar(ctx, guild);
  }
  await avisar(ctx, guild, id, { texto }); return correlacionar(ctx, guild);
}
async function olharWebhook(ctx, msg, texto, x) {
  const { guild } = msg; const m = modo(ctx, guild.id, 'webhook'); if (m === 'desligado') return; const l = classificar(x, { so18: false }).filter((c) => CONTAS.includes(c.id)); const golpe = l[0]?.nivel === 'provavel' || x.golpe; const sinais = [...(l[0]?.sinais ?? []), x.golpe && `Link de golpe: ${x.golpe}`, x.todos && 'Marcou todo mundo'].filter(Boolean); if (!l.length && !x.golpe) return;
  const nivel = golpe ? 'provavel' : 'suspeito'; const visto = jaVisto(ctx, guild, 'webhook', msg.webhookId, nivel); const id = visto?.id ?? anotar(ctx, guild, { ataque: 'webhook', quem: null, nivel, sinais: [`Webhook **${trecho(msg.author?.username ?? '?')}** (\`${msg.webhookId}\`)`, ...sinais], canal: msg.channelId, msg: msg.id }); if (!visto) recentes.set(`${guild.id}:webhook:${msg.webhookId}`, { id, t: ctx.agora(), nivel });
  if (m === 'agir' && golpe) { const f = [await apagar(ctx, guild, msg.channelId, msg.id) ? 'apaguei a mensagem' : '⚠️ não consegui apagar a mensagem']; await ctx.client.fetchWebhook(msg.webhookId).then((w) => w.delete('Webhook usado em golpe')).then(() => f.push('apaguei o webhook'), (e) => f.push(e.code === 10015 ? 'o webhook já não existia' : `⚠️ não consegui apagar o webhook: ${e.message}`)); ctx.db.run('UPDATE radar_incidentes SET fez = ? WHERE id = ?', f.join('; '), id); }
  if (visto) return; await avisar(ctx, guild, id, { texto }); return correlacionar(ctx, guild);
}
async function olharBot(ctx, msg, texto, x) {
  const { guild } = msg; const uid = msg.author.id; const m = modo(ctx, guild.id, 'bot'); if (m === 'desligado' || jaVisto(ctx, guild, 'bot', uid, 'provavel', HORA)) return; const id = anotar(ctx, guild, { ataque: 'bot', quem: uid, nivel: 'provavel', sinais: [`O bot postou um link de golpe: ${x.golpe}`], canal: msg.channelId, msg: msg.id });
  if (m === 'agir') await conter(ctx, guild, id); await avisar(ctx, guild, id, { texto, botoes: m === 'agir' ? devolver(ctx, guild, id) : [botao(`conter:${id}`, 'Tirar o poder', B.Danger)] }); return correlacionar(ctx, guild);
}

// ---- conduta de quem tem poder ----
async function conter(ctx, guild, id) {
  const x = obter(ctx, guild.id, id); const r = await ctx.antinuke.conterPessoa(guild, x.quem, x.sinais); const fez = r.contido === 1 ? 'tirei os cargos com poder. Só o dono devolve' : `⚠️ tentei conter: ${r.erro}`;
  ctx.db.run('UPDATE radar_incidentes SET fez = ?, surto = ? WHERE id = ?', fez, r.id, id); return { ok: r.contido === 1, fez };
}
const devolver = (ctx, guild, id) => { const { surto } = obter(ctx, guild.id, id); return surto ? [new ButtonBuilder().setCustomId(`an:devolver:${surto}`).setLabel('Devolver cargos (dono)').setStyle(B.Secondary)] : []; };
async function sinal(ctx, guild, uid, s, det = '') {
  if (!ctx.cfg(guild.id, 'radar').ativo || uid === ctx.client.user.id || ctx.cfg(guild.id, 'antinuke').confianca.includes(uid)) return; const t = ctx.agora(); const k = `${guild.id}:${uid}`; const l = (condutas.get(k) ?? []).filter((x) => t - x.t < JANELA).slice(-40); l.push({ s, det, t }); condutas.set(k, l);
  const m = modo(ctx, guild.id, 'equipe'); if (m === 'desligado') return; const a = CONDUTA.equipe; const vistos = [...new Set(l.map((x) => x.s))]; const pontos = vistos.reduce((n, x) => n + a.sinais[x][0], 0); const dono = uid === guild.ownerId;
  // O dono arrumando o servidor faz quase tudo isto: para ele, só conta se houver golpe no meio.
  if (vistos.length < 2 || pontos < a.suspeito || (dono && !vistos.includes('golpe'))) return; const nivel = pontos >= a.provavel ? 'provavel' : 'suspeito'; if (jaVisto(ctx, guild, 'equipe', uid, nivel, HORA)) return;
  const id = anotar(ctx, guild, { ataque: 'equipe', quem: uid, nivel, sinais: vistos.map((x) => { const y = l.filter((z) => z.s === x); return `${a.sinais[x][1]}${y.length > 1 ? ` (${y.length} vezes)` : ''}${y.at(-1).det ? ` ${y.at(-1).det}` : ''}`; }) }); const age = m === 'agir' && nivel === 'provavel' && !dono && ctx.antinuke?.conterPessoa; if (age) await conter(ctx, guild, id);
  await avisar(ctx, guild, id, { extra: dono ? ['⚠️ É a conta do **dono**: o Discord não me deixa agir. Se não foi você, troque a senha agora.'] : [], botoes: age ? devolver(ctx, guild, id) : dono ? [] : [botao(`conter:${id}`, 'Tirar os cargos com poder', B.Danger)] }); return correlacionar(ctx, guild);
}
async function simples(ctx, guild, ataque, quem, sinais) { if (modo(ctx, guild.id, ataque) === 'desligado' || !ctx.cfg(guild.id, 'radar').ativo || jaVisto(ctx, guild, ataque, quem, 'suspeito', MIN)) return; return avisar(ctx, guild, anotar(ctx, guild, { ataque, quem, nivel: 'suspeito', sinais })); }
async function aoAuditar(ctx, e, guild) {
  const uid = e.executorId; if (!uid || uid === ctx.client.user.id || !ctx.cfg(guild.id, 'radar').ativo) return; const mud = (k) => e.changes?.find((c) => c.key === k); const s = (n, det) => sinal(ctx, guild, uid, n, det); const dono = uid === guild.ownerId; const baixou = [];
  const alvo = e.targetId; const poder = (r) => r && ((r.permissions.bitfield & PERIGO) || ctx.cfg(guild.id, 'geral').cargosStaff.includes(r.id));
  if (e.action === A.GuildUpdate) {
    const desce = (k, nome) => { const c = mud(k); if (c && Number(c.new) < Number(c.old)) baixou.push(nome); }; desce('verification_level', 'baixou o nível de verificação'); desce('explicit_content_filter', 'baixou o filtro de conteúdo'); desce('mfa_level', 'desligou a verificação em duas etapas da equipe');
    if (mud('name') || mud('icon_hash')) await s('cara'); const v = mud('vanity_url_code'); if (v?.old) await simples(ctx, guild, 'endereco', uid, [`O link \`discord.gg/${v.old}\` ${v.new ? `virou \`discord.gg/${v.new}\`` : 'foi removido'}`]);
  }
  if (e.action === A.AutoModerationRuleDelete) baixou.push('apagou uma regra do AutoMod'); if (e.action === A.AutoModerationRuleUpdate && mud('enabled')?.new === false) baixou.push('desligou uma regra do AutoMod');
  if (e.action === A.ChannelDelete) { if (logs.get(guild.id)?.has(alvo)) baixou.push('apagou o canal de registros ou de alertas'); await s('exclusao'); } if (e.action === A.RoleDelete) await s('exclusao'); if (e.action === A.WebhookCreate) await s('webhook');
  if ([A.RoleUpdate, A.RoleCreate].includes(e.action)) { const p = mud('permissions'); if (p) { const antes = BigInt(p.old ?? 0); const depois = BigInt(p.new ?? 0); if (depois & ~antes & PERIGO) await s('permissao'); if (e.action === A.RoleUpdate && guild.members.me.roles.cache.has(alvo) && alvo !== guild.id && (antes & ~depois)) baixou.push('tirou permissões do meu cargo'); } }
  if (e.action === A.MemberRoleUpdate && alvo) {
    const deu = (mud('$add')?.new ?? []).map((r) => guild.roles.cache.get(r.id)).filter(poder); const tirou = (mud('$remove')?.new ?? []).map((r) => guild.roles.cache.get(r.id)).filter(poder);
    if (alvo === ctx.client.user.id && tirou.length) baixou.push('tirou um cargo meu'); else if (tirou.length && alvo !== uid) await s('tirouEquipe'); if (deu.length) { await s('cargoPoder'); const m = guild.members.cache.get(alvo); if (m && ctx.agora() - m.joinedTimestamp < 7 * DIA) await s('novato', `(<@${alvo}>)`); }
  }
  if ([A.MemberKick, A.MemberBanAdd].includes(e.action) && equipe.get(guild.id)?.has(alvo)) await s('tirouEquipe');
  if (e.action === A.BotAdd) { const m = await guild.members.fetch(alvo).catch(() => null); if (m?.permissions.has(P.Administrator)) await s('botAdmin', `(<@${alvo}>)`); }
  if (baixou.length) { await s('defesa'); if (!dono) await simples(ctx, guild, 'defesa', uid, baixou.map((x) => x[0].toUpperCase() + x.slice(1))); }
}
const equipe = new Map(); // servidor -> quem é da equipe: depois de expulsa, a pessoa já não está no cache
const lembrarEquipe = (ctx, g) => equipe.set(g.id, new Set([...g.members.cache.values()].filter((m) => !m.user.bot && ctx.ehStaff(m)).map((m) => m.id)));
async function imitador(ctx, m) {
  const { guild } = m; const md = modo(ctx, guild.id, 'imitacao'); if (md === 'desligado' || !ctx.cfg(guild.id, 'radar').ativo || m.user.bot || ctx.ehStaff(m) || jaVisto(ctx, guild, 'imitacao', m.id, 'suspeito', DIA)) return; const meus = [m.user.username, m.user.globalName, m.nickname].filter(Boolean); let melhor = { pontos: 0, sinais: [] };
  for (const o of guild.members.cache.values()) {
    if (o.id === m.id || !(o.id === guild.members.me.id || (!o.user.bot && ctx.ehStaff(o)))) continue; const nome = Math.max(0, ...[o.user.username, o.user.globalName, o.nickname].filter(Boolean).flatMap((a) => meus.map((b) => comparar(a, b)))); const foto = m.user.avatar && m.user.avatar === o.user.avatar; const pontos = (nome === 2 ? 3 : nome) + (foto ? 3 : 0);
    if (pontos > melhor.pontos) melhor = { pontos, sinais: [nome && `Nome ${nome === 2 ? 'igual ao' : 'parecido com o'} de <@${o.id}>`, foto && `Mesma foto de <@${o.id}>`].filter(Boolean) };
  }
  if (meus.some((n) => FALSO_OFICIAL.test(n))) { melhor.pontos += 3; melhor.sinais.push('O nome finge ser do Discord ou da Steam'); } const a = CONDUTA.imitacao; if (melhor.pontos < a.suspeito) return;
  const nivel = melhor.pontos >= a.provavel ? 'provavel' : 'suspeito'; const id = anotar(ctx, guild, { ataque: 'imitacao', quem: m.id, nivel, sinais: melhor.sinais }); if (md === 'agir' && nivel === 'provavel') { const r = await ctx.punir(guild, m.id, 'quarentena', null, { motivo: 'Parece imitar alguém da equipe', origem: 'radar' }); ctx.db.run('UPDATE radar_incidentes SET fez = ? WHERE id = ?', r.ok ? 'coloquei a conta em quarentena' : `⚠️ não consegui pôr em quarentena: ${r.erro}`, id); } return avisar(ctx, guild, id);
}

// ---- regras da equipe ----
const regras = (ctx, gid) => ctx.db.all('SELECT * FROM radar_regras WHERE guild = ? ORDER BY id', gid).map((r) => ({ ...r, trechos: JSON.parse(r.trechos) }));
const regraCasada = (ctx, gid, x) => { const n = ` ${x.n} `; return regras(ctx, gid).find((r) => r.trechos.filter((t) => n.includes(normalizar(t).replace(/\s+/g, ' ').trim())).length >= r.minimo); };
async function aplicarRegra(ctx, msg, r, texto) {
  const { guild } = msg; const uid = msg.author.id; const feito = []; if (r.acao !== 'avisar') feito.push(await apagar(ctx, guild, msg.channelId, msg.id) ? 'apaguei a mensagem' : '⚠️ não consegui apagar a mensagem'); const k = `${guild.id}:regra${r.id}:${uid}`; const visto = recentes.get(k); if (visto && ctx.agora() - visto.t < MIN) return; recentes.set(k, { t: ctx.agora() });
  if (PUNE[r.acao]) { const p = await ctx.punir(guild, uid, PUNE[r.acao], null, { motivo: `Regra da equipe: ${r.nome}`, origem: 'radar', duracao: r.acao === 'silenciar' ? HORA : null }); feito.push(p.ok ? { silenciar: 'silenciei por 1 hora', quarentena: 'coloquei em quarentena', expulsar: 'expulsei', banir: 'bani' }[r.acao] : `⚠️ não consegui punir: ${p.erro}`); }
  return ctx.alertar(guild, `Regra da equipe: ${r.nome}`, `**Quem:** <@${uid}> (\`${uid}\`)\n**Onde:** <#${msg.channelId}>\n\`\`\`${trecho(texto)}\`\`\`\n**O que fiz:** ${feito.join('; ') || 'nada, só avisei.'}`, r.acao === 'avisar' ? 'aviso' : 'grave');
}

// ---- telas ----
const estadoDe = (ctx, gid, id) => (OUTROS[id] ? `🛡️ ${OUTROS[id].onde}` : MODOS[modo(ctx, gid, id)]);
function telaLista(ctx, gid, aviso) {
  const grupo = (titulo, o) => `**${titulo}**\n${Object.entries(o).map(([id, a]) => `• ${a.nome}: ${estadoDe(ctx, gid, id)}`).join('\n')}`; const n = regras(ctx, gid).length;
  return { content: '', embeds: [ctx.embed('Ataques que eu reconheço', [aviso, !ctx.cfg(gid, 'radar').ativo && '⚠️ O radar está desligado em `/config` > **Radar de ataques**.', grupo('Pela mensagem', TEXTO), grupo('Pelo comportamento', CONDUTA), grupo('Já têm proteção própria', OUTROS), `**Regras da equipe:** ${n}. Crie com \`/ataques regra-criar\`.`, '-# Somo sinais: um fraco sozinho não basta. **Age** só vale quando é provável. Na suspeita, aviso.'].filter(Boolean).join('\n\n'))], components: [linha(new StringSelectMenuBuilder().setCustomId('rd:escolher').setPlaceholder('Ver um ataque: como funciona e o que eu faço').addOptions(Object.entries(CATALOGO).map(([value, a]) => ({ value, label: cortar(a.nome, 100) }))))] };
}
function detalhe(ctx, gid, id, comModo, aviso) {
  const a = CATALOGO[id]; const s = a.sinais ? (Array.isArray(a.sinais) ? a.sinais.map(([, p, d]) => [p, d]) : Object.values(a.sinais)) : []; const texto = [aviso, a.como, s.length && `**Sinais que eu procuro** (aviso com ${a.suspeito} pontos${a.provavel < 99 ? `, ajo com ${a.provavel}` : ''}):\n${s.map(([p, d]) => `• ${d} (+${p})`).join('\n')}`, `**O que a equipe deve fazer:**\n${a.fazer.map((x) => `• ${x}`).join('\n')}`, OUTROS[id] ? `**Quem cuida:** ${a.onde}` : `**Hoje:** ${MODOS[modo(ctx, gid, id)]}${a.provavel < 99 ? `\n**Se eu puder agir:** ${a.faz}` : `\n${a.faz[0].toUpperCase()}${a.faz.slice(1)}.`}`].filter(Boolean).join('\n\n');
  const op = !OUTROS[id] && comModo ? Object.entries(MODOS).filter(([m]) => m !== 'agir' || a.provavel < 99) : []; return { content: '', embeds: [ctx.embed(a.nome, texto)], components: comModo ? [...(op.length ? [linha(new StringSelectMenuBuilder().setCustomId(`rd:modo:${id}`).addOptions(op.map(([value, label]) => ({ value, label: cortar(`${label}${value === 'agir' ? `: ${a.faz}` : ''}`, 100), default: modo(ctx, gid, id) === value }))))] : []), linha(botao('lista', 'Voltar'))] : [] };
}
function telaTeste(ctx, guild, texto) {
  const links = S.acharLinks(texto); const x = preparar({ texto, links, conhecidos: (l) => S.conhecido(l), golpe: S.linkGolpe(texto, links), todos: S.temEveryone(texto) }); const l = classificar(x); const r = regraCasada(ctx, guild.id, x); const mem = lembrado(ctx, guild.id, chaveDe(texto, x));
  return { embeds: [ctx.embed('Teste do radar', [r && `📏 Cai na regra da equipe **${r.nome}**: ${ACOES[r.acao].toLowerCase()}.`, mem && (mem.tipo === 'bom' ? '✅ A equipe já marcou este texto como falso alarme: eu ignoro.' : '🚨 A equipe já confirmou este texto como golpe.'), ...l.slice(0, 4).map((c) => `**${TEXTO[c.id].nome}** (${NIVEL[c.nivel]}, ${c.pontos} pontos)\n${c.sinais.map((s) => `• ${s}`).join('\n')}\n${estadoDe(ctx, guild.id, c.id)}`), !l.length && !r && !mem && 'Não parece nenhum ataque que eu conheça.', '-# Só o texto foi testado. Arquivos, imagens e o histórico da conta também contam.'].filter(Boolean).join('\n\n'), l.length || r ? 'aviso' : 'ok')], ...semPing };
}
function telaHistorico(ctx, guild, pessoa) {
  const l = ctx.db.all(`SELECT * FROM radar_incidentes WHERE guild = ? ${pessoa ? 'AND quem = ?' : ''} ORDER BY id DESC LIMIT 15`, ...[guild.id, pessoa].filter(Boolean)); const c = ctx.db.all("SELECT ataque, COUNT(*) AS n FROM radar_incidentes WHERE guild = ? AND em > ? AND estado <> 'falso' GROUP BY ataque ORDER BY n DESC LIMIT 5", guild.id, ctx.agora() - 30 * DIA);
  return { embeds: [ctx.embed('Ataques e suspeitas', [!pessoa && c.length && `**Mais comuns em 30 dias:** ${c.map((x) => `${CATALOGO[x.ataque]?.nome ?? x.ataque} (${x.n})`).join(', ')}`, l.map((x) => `${quando(x.em, 'R')} **${CATALOGO[x.ataque]?.nome ?? x.ataque}** (${NIVEL[x.nivel]})${x.quem ? ` · <@${x.quem}>` : ''}\n-# ${x.estado === 'falso' ? 'Falso alarme' : cortar(x.fez ?? 'Só aviso', 120)}`).join('\n') || 'Nada registrado.'].filter(Boolean).join('\n\n'))], ...semPing };
}
function telaRegras(ctx, gid, aviso) { const l = regras(ctx, gid); return { content: '', ...semPing, embeds: [ctx.embed(`Regras da equipe: ${l.length}`, [aviso, l.map((r) => `**${r.id}. ${r.nome}**: ${ACOES[r.acao].toLowerCase()}\n-# ${r.minimo > 1 ? `Precisa de ${r.minimo} destes: ` : ''}${cortar(r.trechos.join(' · '), 200)}`).join('\n') || 'Nenhuma. Crie com `/ataques regra-criar`.'].filter(Boolean).join('\n\n'))], components: l.length ? [linha(new StringSelectMenuBuilder().setCustomId('rd:apagar-regra').setPlaceholder('Apagar uma regra').addOptions(l.slice(0, 25).map((r) => ({ value: String(r.id), label: cortar(`${r.id}. ${r.nome}`, 100) }))))] : [] }; }

async function decidir(i, ctx, acao, id) {
  const { guild } = i; const x = obter(ctx, guild.id, id); const nao = (t) => i.reply({ content: t, flags: 64 }); if (!x) return nao('Esse registro não existe mais.'); if (x.quem === i.user.id && i.user.id !== guild.ownerId) return nao('Você não pode decidir sobre você mesmo.'); const pode = (p) => i.memberPermissions.has(P[p]); const por = `<@${i.user.id}>`; const a = CATALOGO[x.ataque]; const dono = i.user.id === guild.ownerId;
  if (acao === 'conter') { if (!dono && !pode('Administrator')) return nao('Só administradores.'); if (x.surto) return nao('Já foi contido.'); await i.deferReply({ flags: 64 }); const r = await conter(ctx, guild, id); await ctx.log(guild, 'Conta contida pelo radar', `<@${x.quem}>, por ${por}`, 'grave'); return i.editReply({ content: `${r.ok ? '✅ ' : ''}${r.fez}.`, components: r.ok ? [linha(...devolver(ctx, guild, id))] : [] }); }
  if (acao === 'falso') {
    if (a.soDono && !dono && !pode('Administrator')) return nao('Só administradores.'); if (x.estado === 'falso') return nao('Já estava marcado como falso alarme.'); await i.deferReply({ flags: 64 }); ctx.db.run("UPDATE radar_incidentes SET estado = 'falso' WHERE id = ?", x.id); recentes.delete(`${guild.id}:${x.ataque}:${x.quem ?? ''}`); if (x.ataque in TEXTO) lembrar(ctx, x, 'bom'); const r = [];
    const tipo = /silenciei/.test(x.fez ?? '') ? 'timeout' : /quarentena$/.test(x.fez ?? '') ? 'quarentena' : null; if (tipo && x.quem) { const y = await ctx.retirar(guild, x.quem, tipo, i.member, 'Falso alarme do radar'); r.push(y.ok ? 'Tirei a punição.' : `⚠️ Não consegui tirar a punição: ${y.erro}.`); } if (x.chave && x.ataque in TEXTO) r.push('Não aviso mais sobre esse texto.'); if (/apaguei/.test(x.fez ?? '')) r.push('A mensagem apagada não volta.');
    const { n } = ctx.db.get("SELECT COUNT(*) AS n FROM radar_incidentes WHERE guild = ? AND ataque = ? AND estado = 'falso' AND em > ?", guild.id, x.ataque, ctx.agora() - 30 * DIA); if (n >= 3 && !OUTROS[x.ataque]) r.push(`Já são ${n} falsos alarmes deste tipo em 30 dias. Em \`/ataques ver\` dá para mudar para ${modo(ctx, guild.id, x.ataque) === 'agir' ? '"só avisa"' : '"desligado"'}.`); await ctx.log(guild, 'Radar: falso alarme', `**${a.nome}**${x.quem ? ` · <@${x.quem}>` : ''}\nPor ${por}`); return i.editReply(`✅ Marcado como falso alarme. ${r.join(' ')}`);
  }
  if (!x.quem) return nao('Não há uma conta para punir.');
  if (acao === 'agir') { if (!pode('ModerateMembers')) return nao('Você precisa da permissão **Castigar membros**.'); await i.deferReply({ flags: 64 }); lembrar(ctx, x, 'mau'); const f = []; if (x.msg) f.push(await apagar(ctx, guild, x.canal, x.msg) ? 'apaguei a mensagem' : 'a mensagem não foi apagada'); const r = await ctx.punir(guild, x.quem, 'timeout', i.member, { motivo: `Parece ${a.nome.toLowerCase()}`, origem: 'radar', duracao: HORA, mensagem: S.textoGolpe('', true) }); f.push(r.ok ? 'silenciei por 1 hora' : `⚠️ não silenciei: ${r.erro}`); ctx.db.run('UPDATE radar_incidentes SET fez = ? WHERE id = ?', `${f.join('; ')} (por ${por})`, x.id); return i.editReply(cortar(`✅ Pronto: ${f.join('; ')}. Se outra conta postar o mesmo, já reconheço.`, 1900)); }
  if (acao === 'ban') { if (!pode('BanMembers')) return nao('Você precisa da permissão **Banir membros**.'); await i.deferReply({ flags: 64 }); const r = await ctx.punir(guild, x.quem, 'ban', i.member, { motivo: `Radar: ${a.nome}`, origem: 'radar', apagarSegundos: 3600 }); if (r.ok) { if (x.ataque in TEXTO) lembrar(ctx, x, 'mau'); ctx.db.run('UPDATE radar_incidentes SET fez = ? WHERE id = ?', `banido por ${por}`, x.id); } return i.editReply(r.ok ? `✅ Banido. Caso #${r.caso}.` : `⚠️ ${r.erro}.`); }
}

module.exports = {
  nome: 'radar', titulo: 'Radar de ataques', prefixo: 'rd', descricao: 'Reconhece ataques conhecidos pelos sinais, avisa com qual se parece e age nos que a equipe definiu.',
  padrao: { ativo: true, modos: {} }, campos: [{ chave: 'ativo', nome: 'Radar ligado', tipo: 'bool', dica: 'O que fazer em cada ataque fica em /ataques ver.' }],
  // Um arquivo de réplica não desliga defesas nem dá poder de agir contra a equipe.
  validarCfg: (b) => ({ modos: Object.fromEntries(Object.entries(b?.modos && typeof b.modos === 'object' ? b.modos : {}).filter(([k, v]) => Object.hasOwn(CATALOGO, k) && !OUTROS[k] && !CATALOGO[k].soDono && ['avisar', 'agir'].includes(v) && (v !== 'agir' || CATALOGO[k].provavel < 99))) }),
  esquema: `CREATE TABLE IF NOT EXISTS radar_incidentes (id INTEGER PRIMARY KEY AUTOINCREMENT, guild TEXT, ataque TEXT, quem TEXT, nivel TEXT, sinais TEXT, canal TEXT, msg TEXT, fez TEXT, chave TEXT, estado TEXT, surto INTEGER, em INTEGER);
CREATE INDEX IF NOT EXISTS radar_incidentes_i ON radar_incidentes (guild, em);
CREATE TABLE IF NOT EXISTS radar_memoria (guild TEXT, chave TEXT, ataque TEXT, tipo TEXT, em INTEGER, PRIMARY KEY (guild, chave)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS radar_regras (id INTEGER PRIMARY KEY AUTOINCREMENT, guild TEXT, nome TEXT, trechos TEXT, minimo INTEGER, acao TEXT, autor TEXT, em INTEGER);`,
  comandos: [{ dados: new SlashCommandBuilder().setName('ataques').setDescription('Ataques que o bot reconhece, o que faz em cada um e suas regras')
    .addSubcommand((s) => s.setName('ver').setDescription('Lista os ataques, como funcionam e o que o bot faz em cada um'))
    .addSubcommand((s) => s.setName('testar').setDescription('Diz com qual ataque um texto se parece').addStringOption((o) => o.setName('texto').setDescription('Cole a mensagem suspeita').setRequired(true).setMaxLength(2000)))
    .addSubcommand((s) => s.setName('historico').setDescription('Mostra os últimos ataques e suspeitas').addUserOption((o) => o.setName('pessoa').setDescription('Só desta pessoa')))
    .addSubcommand((s) => s.setName('regra-criar').setDescription('Administradores: define algo prejudicial e o que fazer com quem postar').addStringOption((o) => o.setName('nome').setDescription('Nome da regra').setRequired(true).setMaxLength(60)).addStringOption((o) => o.setName('trechos').setDescription('Palavras ou frases, separadas por ;').setRequired(true).setMaxLength(1000)).addStringOption((o) => o.setName('acao').setDescription('O que fazer').setRequired(true).addChoices(...Object.entries(ACOES).map(([value, name]) => ({ value, name })))).addIntegerOption((o) => o.setName('minimo').setDescription('Quantos trechos precisam aparecer juntos (padrão: 1)').setMinValue(1).setMaxValue(20)))
    .addSubcommand((s) => s.setName('regra-lista').setDescription('Administradores: mostra e apaga as regras da equipe')),
  permissao: 'staff', async executar(i, ctx) {
    const sub = i.options.getSubcommand(); if (sub === 'ver') return i.editReply(telaLista(ctx, i.guildId)); if (sub === 'testar') return i.editReply(telaTeste(ctx, i.guild, i.options.getString('texto'))); if (sub === 'historico') return i.editReply(telaHistorico(ctx, i.guild, i.options.getUser('pessoa')?.id));
    if (!i.memberPermissions.has(P.Administrator)) throw new Error('Só administradores.'); if (sub === 'regra-lista') return i.editReply(telaRegras(ctx, i.guildId));
    const trechos = [...new Set(i.options.getString('trechos').split(';').map((t) => t.trim()).filter(Boolean))]; const curto = trechos.find((t) => normalizar(t).replace(/\s/g, '').length < 4); if (!trechos.length || curto) throw new Error(`Cada trecho precisa de pelo menos 4 letras${curto ? `: "${curto}" pegaria conversa normal` : ''}.`); const minimo = i.options.getInteger('minimo') ?? 1; if (minimo > trechos.length) throw new Error(`Você pediu ${minimo} trechos juntos, mas só escreveu ${trechos.length}.`); if (regras(ctx, i.guildId).length >= 25) throw new Error('O limite é de 25 regras. Apague uma em `/ataques regra-lista`.');
    const acao = i.options.getString('acao'); const nome = i.options.getString('nome').trim(); ctx.db.run('INSERT INTO radar_regras (guild, nome, trechos, minimo, acao, autor, em) VALUES (?, ?, ?, ?, ?, ?, ?)', i.guildId, nome, JSON.stringify(trechos), minimo, acao, i.user.id, ctx.agora()); await ctx.log(i.guild, 'Regra de ataque criada', `**${nome}**: ${ACOES[acao].toLowerCase()}\n**Por:** <@${i.user.id}>`); return i.editReply(telaRegras(ctx, i.guildId, `✅ Regra **${nome}** criada. Confira com \`/ataques testar\`. A equipe não é afetada.`));
  } }],
  async componente(i, ctx) {
    if (!i.inCachedGuild()) return; const [, acao, a] = i.customId.split(':'); const adm = i.memberPermissions.has(P.Administrator); if (!ctx.ehStaff(i.member)) return i.reply({ content: 'Só a equipe pode usar isto.', flags: 64 });
    if (acao === 'como' && CATALOGO[a]) return i.reply({ ...detalhe(ctx, i.guildId, a, false), flags: 64 }); if (acao === 'lista') return i.update(telaLista(ctx, i.guildId)); if (acao === 'escolher') return i.update(detalhe(ctx, i.guildId, i.values[0], true));
    if (acao === 'modo' && CATALOGO[a] && !OUTROS[a]) {
      const alvo = CATALOGO[a]; const v = i.values[0]; if (!adm) return i.reply({ content: 'Só administradores mudam isso.', flags: 64 }); if (alvo.soDono && i.user.id !== i.guild.ownerId) return i.reply({ content: 'Só o dono muda esta: ela vigia a própria equipe.', flags: 64 }); if (!MODOS[v] || (v === 'agir' && alvo.provavel >= 99)) return i.reply({ content: 'Opção inválida.', flags: 64 });
      ctx.salvarCfg(i.guildId, 'radar', { modos: { ...ctx.cfg(i.guildId, 'radar').modos, [a]: v } }); await i.update(detalhe(ctx, i.guildId, a, true, '✅ Salvo.')); return ctx.log(i.guild, 'Radar configurado', `**${alvo.nome}:** ${MODOS[v]}\n**Por:** <@${i.user.id}>`);
    }
    if (acao === 'apagar-regra') { if (!adm) return i.reply({ content: 'Só administradores.', flags: 64 }); const r = regras(ctx, i.guildId).find((y) => String(y.id) === i.values[0]); if (r) { ctx.db.run('DELETE FROM radar_regras WHERE guild = ? AND id = ?', i.guildId, r.id); await i.update(telaRegras(ctx, i.guildId, `✅ Regra **${r.nome}** apagada.`)); return ctx.log(i.guild, 'Regra de ataque apagada', `**${r.nome}**\n**Por:** <@${i.user.id}>`); } return i.update(telaRegras(ctx, i.guildId)); }
    if (['conter', 'falso', 'agir', 'ban'].includes(acao)) return decidir(i, ctx, acao, a);
  },
  eventos: {
    messageCreate: (ctx, msg) => olhar(ctx, msg), async messageUpdate(ctx, antes, msg) { if (!msg.guildId || msg.partial || !msg.editedTimestamp || antes.content === msg.content) return; return olhar(ctx, msg); },
    guildAuditLogEntryCreate: (ctx, e, guild) => aoAuditar(ctx, e, guild), guildMemberAdd: (ctx, m) => imitador(ctx, m),
    guildMemberUpdate(ctx, a, m) { if (a.partial || a.roles.cache.size !== m.roles.cache.size) lembrarEquipe(ctx, m.guild); if (!a.partial && a.nickname !== m.nickname) return imitador(ctx, m); }, guildDelete(ctx, g) { equipe.delete(g.id); logs.delete(g.id); },
  },
  tarefas: [{ cada: 5 * MIN, fn(ctx) { limparMemoria(ctx); for (const g of ctx.client.guilds.cache.values()) lembrarEquipe(ctx, g); } }],
  aoLigar(ctx) { for (const g of ctx.client.guilds.cache.values()) { lembrarLogs(ctx, g); lembrarEquipe(ctx, g); } },
  preparar(ctx) {
    condutas.clear(); recentes.clear(); logs.clear(); equipe.clear(); ctx.bus.on('cfgSalva', ({ guildId }) => { const g = ctx.client.guilds.cache.get(guildId); if (g) lembrarLogs(ctx, g); });
    // Os outros módulos já avisam e agem: aqui o ataque só entra na conta, para ligar os pontos.
    ctx.bus.on('ataque', ({ guild, ataque, quem = null, sinais = [] }) => { if (!ctx.cfg(guild.id, 'radar').ativo || jaVisto(ctx, guild, ataque, quem, 'provavel')) return; anotar(ctx, guild, { ataque, quem, nivel: 'provavel', sinais, fez: 'a proteção própria cuidou' }); correlacionar(ctx, guild).catch((e) => console.error(`[${guild.name}] radar: ${e.message}`)); });
  },
};
