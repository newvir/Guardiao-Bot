// Anti-nuke: contém quem apaga, bane ou cria demais em pouco tempo, mesmo sendo da staff.
// As opções NÃO ficam no /config de propósito: lá qualquer administrador mexe, e é de um administrador que isto protege.
const {
  SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, UserSelectMenuBuilder,
  ModalBuilder, TextInputBuilder, TextInputStyle, AuditLogEvent: A, PermissionFlagsBits: P,
} = require('discord.js');
const { MIN, HORA, cortar, quando } = require('../nucleo/util');

const PERIGO = [P.Administrator, P.ManageGuild, P.ManageRoles, P.ManageChannels, P.ManageWebhooks, P.BanMembers, P.KickMembers, P.MentionEveryone].reduce((a, b) => a | b, 0n);
// Ao conter alguém, sai também o que permitiria continuar o estrago por outro caminho.
const TIRAR = PERIGO | P.ModerateMembers | P.ManageMessages | P.ManageGuildExpressions | P.ManageThreads | P.ManageNicknames | P.MoveMembers;
const TIPOS = {
  canalApagado: { nome: 'canais apagados', grupo: 'exclusoes', limite: 3 },
  cargoApagado: { nome: 'cargos apagados', grupo: 'exclusoes', limite: 3 },
  ban: { nome: 'banimentos', grupo: 'pessoas', limite: 6 },
  kick: { nome: 'expulsões', grupo: 'pessoas', limite: 6 },
  prune: { nome: 'limpezas de inativos', grupo: 'pessoas', limite: 1 },
  canalCriado: { nome: 'canais criados', grupo: 'resto', limite: 10 },
  webhookCriado: { nome: 'webhooks criados', grupo: 'resto', limite: 4 },
  botAdicionado: { nome: 'bots adicionados', grupo: 'resto', limite: 1 },
  permPerigosa: { nome: 'permissões perigosas concedidas', grupo: 'resto', limite: 1 },
};
const GRUPOS = { exclusoes: 'Canais e cargos apagados', pessoas: 'Bans, expulsões e limpezas', resto: 'Criação em massa, bots, webhooks e permissões' };
const MODOS = { desligado: '❌ desligado', avisar: '🔔 só avisar', agir: '🛑 agir' };
const ACAO = { [A.ChannelDelete]: 'canalApagado', [A.RoleDelete]: 'cargoApagado', [A.MemberBanAdd]: 'ban', [A.MemberKick]: 'kick', [A.MemberPrune]: 'prune', [A.ChannelCreate]: 'canalCriado', [A.WebhookCreate]: 'webhookCriado', [A.BotAdd]: 'botAdicionado', [A.RoleUpdate]: 'permPerigosa', [A.RoleCreate]: 'permPerigosa' };
const CONTINUA = 10 * MIN; // ações da mesma pessoa até aqui entram no mesmo surto

const linha = (...c) => new ActionRowBuilder().addComponents(...c);
const botao = (id, rotulo, estilo = ButtonStyle.Secondary) => new ButtonBuilder().setCustomId(id).setLabel(rotulo).setStyle(estilo);
const recentes = new Map(); // "servidor:executor" -> [{ tipo, alvo, nome, t }]
const filas = new Map();    // surto -> promessa: as reações de um mesmo surto rodam em ordem

const ler = (l) => l && { ...l, acoes: JSON.parse(l.acoes), retirado: JSON.parse(l.retirado) };
const obter = (ctx, gid, id) => ler(ctx.db.get('SELECT * FROM antinuke_surtos WHERE guild = ? AND id = ?', gid, Number(id) || 0));
const gravar = (ctx, s) => ctx.db.run('UPDATE antinuke_surtos SET ultimo = ?, acoes = ?, retirado = ?, contido = ?, msg = ?, canal = ?, erro = ? WHERE id = ?', s.ultimo, JSON.stringify(s.acoes), JSON.stringify(s.retirado), s.contido, s.msg, s.canal, s.erro, s.id);
const alvos = (s, tipo) => [...new Set(s.acoes.filter((a) => a.tipo === tipo && a.alvo).map((a) => a.alvo))];

function contar(ctx, guild, execId, acao, { soAvisar = false } = {}) {
  const g = ctx.cfg(guild.id, 'antinuke'); const t = ctx.agora(); const k = `${guild.id}:${execId}`;
  if (g.confianca.includes(execId)) return;
  const grupo = TIPOS[acao.tipo].grupo; const modo = g[grupo];
  if (modo === 'desligado' || (grupo === 'resto' && execId === guild.ownerId)) return; // o dono configurar o servidor é normal
  const l = (recentes.get(k) ?? []).filter((x) => t - x.t < g.janela * 1000).slice(-499);
  l.push({ ...acao, t }); recentes.set(k, l);

  let s = ler(ctx.db.get('SELECT * FROM antinuke_surtos WHERE guild = ? AND executor = ? AND ultimo > ? AND encerrado = 0 ORDER BY id DESC LIMIT 1', guild.id, execId, t - CONTINUA));
  // Tipos do mesmo grupo se somam: 2 canais + 1 cargo também conta como 3 exclusões.
  const soma = l.filter((x) => TIPOS[x.tipo].grupo === grupo).reduce((n, x) => n + 1 / Math.max(1, g.limites[x.tipo] ?? TIPOS[x.tipo].limite), 0);
  const passou = soma >= 1 - 1e-9;
  if (!s && !passou) return;
  const agir = passou && modo === 'agir' && !soAvisar;
  const novo = !s;
  if (novo) {
    const inicio = l[0].t;
    const n = ctx.db.run("INSERT INTO antinuke_surtos (guild, executor, inicio, ultimo, acoes, retirado, contido, encerrado) VALUES (?, ?, ?, ?, '[]', '{}', 0, 0)", guild.id, execId, inicio, t);
    s = obter(ctx, guild.id, Number(n.lastInsertRowid)); s.acoes = [...l];
    const copia = ctx.backup?.ultimaAntes(guild.id, inicio);
    if (copia) ctx.backup.proteger(guild.id, copia.id);
  } else if (s.acoes.length < 1000) s.acoes.push({ ...acao, t });
  s.ultimo = t; gravar(ctx, s);
  const id = s.id;
  const p = (filas.get(id) ?? Promise.resolve()).then(() => reagir(ctx, guild, id, { novo, agir })).catch((e) => console.error(`[${guild.name}] anti-nuke:`, e));
  filas.set(id, p); p.finally(() => { if (filas.get(id) === p) filas.delete(id); });
  return p;
}

async function reagir(ctx, guild, id, { novo, agir }) {
  let s = obter(ctx, guild.id, id);
  // Contida antes, mas com poder de novo (um cúmplice devolveu o cargo, por exemplo): contém outra vez.
  const voltou = s.contido === 1 && guild.members.cache.get(s.executor)?.roles.cache.some((r) => r.id !== guild.id && !r.managed && (r.permissions.bitfield & PERIGO) && alcanco(guild, r));
  if (agir && (!s.contido || voltou)) { await conter(ctx, guild, s); s = obter(ctx, guild.id, id); }
  if (s.contido) await limparSurto(ctx, guild, s);
  if (novo) ctx.bus.emit('ataque', { guild, ataque: 'nuke', quem: s.executor, sinais: [`Surto #${id}`] });
  if (novo || (agir && !s.avisado)) { ctx.db.run('UPDATE antinuke_surtos SET avisado = ? WHERE id = ?', agir ? 1 : 0, id); await avisar(ctx, guild, obter(ctx, guild.id, id)); }
  else atualizar(ctx, guild, id);
}

const alcanco = (guild, r) => guild.members.me.permissions.has(P.ManageRoles) && guild.members.me.roles.highest.comparePositionTo(r) > 0;
/** Tira os poderes de quem está atacando. Guarda antes de tirar, para poder devolver. contido: 1 = sim, 2 = tentou e não conseguiu. */
async function conter(ctx, guild, s) {
  const razao = `Anti-nuke: surto #${s.id}`; const erros = [];
  s.retirado = { cargos: [], perms: [], ...s.retirado };
  const fim = (ok) => { s.contido = ok ? 1 : 2; s.erro = erros.join(' ') || null; gravarParcial(); return ok; };
  // As ações continuam chegando enquanto isto roda: grava só estas colunas.
  const gravarParcial = () => ctx.db.run('UPDATE antinuke_surtos SET retirado = ?, contido = ?, erro = ? WHERE id = ?', JSON.stringify(s.retirado), s.contido, s.erro, s.id);
  if (s.executor === guild.ownerId) { erros.push('É a conta do **dono**: o Discord não me deixa agir. Se não foi você, troque a senha e ative a verificação em duas etapas agora.'); return fim(false); }
  const m = await guild.members.fetch(s.executor).catch(() => null);
  if (!m) { erros.push('A conta não está mais no servidor.'); return fim(true); }
  const perigosos = [...m.roles.cache.values()].filter((r) => r.id !== guild.id && (r.permissions.bitfield & TIRAR) !== 0n);
  const tirar = perigosos.filter((r) => !r.managed && alcanco(guild, r));
  const doBot = m.user.bot ? perigosos.filter((r) => r.managed && alcanco(guild, r)) : [];
  const fora = perigosos.filter((r) => !tirar.includes(r) && !doBot.includes(r));
  if (tirar.length) {
    s.retirado.cargos = [...new Set([...s.retirado.cargos, ...tirar.map((r) => r.id)])]; gravarParcial();
    try { await m.roles.remove(tirar.map((r) => r.id), razao); } catch (e) { erros.push(`Não consegui tirar os cargos: ${e.message}.`); }
  }
  for (const r of doBot) await tirarPermissoes(r, TIRAR);
  async function tirarPermissoes(r, bits) {
    const antes = r.permissions.bitfield; if (!(antes & bits)) return;
    s.retirado.perms.push({ cargo: r.id, bits: (antes & bits).toString() }); gravarParcial();
    try { await r.setPermissions(antes & ~bits, razao); } catch (e) {
      s.retirado.perms.pop();
      if (await expulsarBot(ctx, guild, m, razao)) erros.push(`O Discord não me deixou tirar as permissões do bot, então eu o expulsei. Se era legítimo, adicione-o de novo.`);
      else erros.push(`Não consegui mudar ${r.name}: ${e.message}.`);
    }
  }
  if (fora.length) erros.push(`Continuam com poder, porque estão acima do meu cargo: ${fora.map((r) => `<@&${r.id}>`).join(', ')}. Suba o meu cargo e aja à mão.`);
  if ((guild.roles.everyone?.permissions.bitfield ?? 0n) & PERIGO) erros.push('**@everyone** tem permissões perigosas. Veja a auditoria em `/estrutura`.');
  const ok = !erros.some((e) => e.startsWith('Não consegui')) && !fora.length;
  if (ctx.cfg(guild.id, 'antinuke').quarentena && !m.user.bot) {
    // Autor = o próprio bot: sem autor, o núcleo não pune staff.
    const r = await ctx.punir(guild, m.id, 'quarentena', guild.members.me, { motivo: razao, origem: 'anti-nuke' });
    if (r.ok) s.retirado.quarentena = true; else erros.push(`Quarentena não aplicada: ${r.erro}.`);
  }
  return fim(ok);
}

// Um bot não mexe em permissão que ele mesmo não tem (Administrador, por exemplo). Para um bot atacando, resta expulsar.
const expulsarBot = async (ctx, guild, m, motivo) => (await ctx.punir(guild, m.id, 'kick', guild.members.me, { motivo, origem: 'anti-nuke', silencioso: true })).ok;
// Com o autor contido: desfaz o que mantém a porta aberta (webhooks, permissões dadas, bots trazidos).
async function limparSurto(ctx, guild, s) {
  await apagarWebhooks(ctx, guild, s);
  if (ctx.cfg(guild.id, 'antinuke').resto !== 'agir') return;
  const falhou = [];
  for (const a of s.acoes.filter((x) => x.tipo === 'permPerigosa' && !x.feito)) {
    a.feito = true; const r = guild.roles.cache.get(a.alvo); const bits = BigInt(a.bits ?? 0);
    if (r && (r.id === guild.id || alcanco(guild, r)) && (r.permissions.bitfield & bits)) await r.setPermissions(r.permissions.bitfield & ~bits, `Anti-nuke: surto #${s.id}`).catch(() => { falhou.push(`<@&${r.id}>`); });
  }
  if (falhou.length) ctx.db.run("UPDATE antinuke_surtos SET erro = TRIM(COALESCE(erro, '') || ' ' || ?) WHERE id = ?", `Não consegui tirar as permissões perigosas de ${falhou.join(', ')}. Faça isso à mão agora.`, s.id);
  for (const a of s.acoes.filter((x) => x.tipo === 'botAdicionado' && !x.feito)) {
    a.feito = true; const b = await guild.members.fetch(a.alvo).catch(() => null);
    for (const r of b?.roles.cache.values() ?? []) if (r.managed && alcanco(guild, r) && (r.permissions.bitfield & TIRAR)) {
      const antes = r.permissions.bitfield; s.retirado.perms ??= [];
      if (await r.setPermissions(antes & ~TIRAR, `Anti-nuke: bot trazido no surto #${s.id}`).catch(() => null)) s.retirado.perms.push({ cargo: r.id, bits: (antes & TIRAR).toString() });
      else { await expulsarBot(ctx, guild, b, `Anti-nuke: bot trazido no surto #${s.id}`); break; }
    }
  }
  salvarFeitos(ctx, s);
}
async function apagarWebhooks(ctx, guild, s) {
  let n = 0;
  for (const a of s.acoes.filter((x) => x.tipo === 'webhookCriado' && !x.feito)) {
    a.feito = true;
    try { const w = await guild.client.fetchWebhook(a.alvo); await w.delete(`Anti-nuke: surto #${s.id}`); n++; } catch (e) { if (e.code !== 10015) console.error('webhook:', e.message); }
  }
  salvarFeitos(ctx, s);
  return n;
}
// Marca as ações tratadas sem perder as que chegaram enquanto isso.
function salvarFeitos(ctx, s) {
  const atual = obter(ctx, s.guild, s.id); const feito = new Set(s.acoes.filter((a) => a.feito).map((a) => `${a.tipo}:${a.alvo}`));
  for (const a of atual.acoes) if (feito.has(`${a.tipo}:${a.alvo}`)) a.feito = true;
  ctx.db.run('UPDATE antinuke_surtos SET acoes = ?, retirado = ? WHERE id = ?', JSON.stringify(atual.acoes), JSON.stringify(s.retirado), s.id);
}

// ---------- alerta ----------
function mensagem(ctx, guild, s) {
  const conta = Object.entries(TIPOS).map(([k, t]) => [t.nome, s.acoes.filter((a) => a.tipo === k)]).filter(([, l]) => l.length);
  const dono = s.executor === guild.ownerId; const tirou = s.retirado.cargos?.length || s.retirado.perms?.length;
  const l = [`**Quem:** <@${s.executor}> (\`${s.executor}\`)`, `**Entre:** ${quando(s.inicio, 'T')} e ${quando(s.ultimo, 'T')}`,
    ...conta.map(([n, x]) => `• **${x.length}** ${n}: ${cortar(x.slice(0, 8).map((a) => a.nome ?? a.alvo ?? '?').join(', '), 250)}`), ''];
  if (s.contido) l.push(tirou ? `🛑 Tirei ${s.retirado.cargos?.length ?? 0} cargos com poder e mudei ${s.retirado.perms?.length ?? 0} cargos de bot.${s.retirado.quarentena ? ' A conta está em quarentena.' : ''}` : '🛑 Não havia cargos que eu pudesse tirar.');
  else l.push('🔔 Só avisei. Use **Conter agora** se não for legítimo.');
  if (s.erro) l.push(`⚠️ ${s.erro}`);
  if (s.nota) l.push(s.nota);
  const b = [];
  if ((!s.contido || s.contido === 2) && !dono) b.push(botao(`an:conter:${s.id}`, 'Conter agora', ButtonStyle.Danger));
  if (alvos(s, 'canalApagado').length || alvos(s, 'cargoApagado').length) b.push(botao(`an:restaurar:${s.id}`, 'Restaurar o que foi apagado', ButtonStyle.Success));
  if (alvos(s, 'ban').length) b.push(botao(`an:desbanir:${s.id}`, 'Desbanir os do surto', ButtonStyle.Primary));
  if (s.acoes.some((a) => a.tipo === 'webhookCriado' && !a.feito)) b.push(botao(`an:webhooks:${s.id}`, 'Apagar webhooks', ButtonStyle.Danger));
  if (tirou && !s.encerrado) b.push(botao(`an:devolver:${s.id}`, 'Devolver cargos (dono)'));
  return { titulo: `${s.contido === 2 || dono ? '🚨 Não consegui conter' : s.contido ? '🛑 Ataque contido' : '🔔 Atividade suspeita'} · surto #${s.id}`, texto: l.join('\n'), cor: s.contido || dono ? 'grave' : 'aviso', components: b.length ? [linha(...b.slice(0, 5))] : [] };
}
async function avisar(ctx, guild, s) {
  const m = mensagem(ctx, guild, s);
  // O canal de alertas pode ter sido apagado no ataque: tenta o de registros e, por fim, a DM do dono.
  const msg = await ctx.alertar(guild, m.titulo, m.texto, m.cor, { components: m.components }) ?? await ctx.log(guild, m.titulo, m.texto, m.cor, { components: m.components });
  if (msg) ctx.db.run('UPDATE antinuke_surtos SET msg = ?, canal = ? WHERE id = ?', msg.id, msg.channelId ?? msg.channel?.id ?? null, s.id);
  if (!msg || (ctx.cfg(guild.id, 'antinuke').dmDono && (s.contido || s.executor === guild.ownerId))) await ctx.dm(guild.ownerId, guild, { embeds: [ctx.embed(`${m.titulo} em ${guild.name}`, `${m.texto}\n\nVeja e decida no servidor: \`/antinuke\`.`, m.cor)] });
}
const pendentes = new Map(); // surto -> timer, para não editar o alerta a cada ação
function atualizar(ctx, guild, id, ja = false) {
  const fazer = async () => {
    pendentes.delete(id);
    const s = obter(ctx, guild.id, id); const canal = s?.canal && guild.channels.cache.get(s.canal);
    if (!canal || !s.msg) return;
    const m = mensagem(ctx, guild, s);
    await canal.messages.edit(s.msg, { embeds: [ctx.embed(m.titulo, m.texto, m.cor)], components: m.components }).catch(() => {});
  };
  if (ja) { clearTimeout(pendentes.get(id)); return fazer(); }
  if (!pendentes.has(id)) pendentes.set(id, setTimeout(() => fazer().catch(() => {}), 5000).unref());
}

// ---------- painel do dono ----------
function painel(ctx, guild, aviso) {
  const g = ctx.cfg(guild.id, 'antinuke'); const eu = guild.members.me; const falta = [];
  if (!eu.permissions.has(P.ViewAuditLog)) falta.push('**Ver registro de auditoria** (sem ela não vejo nada)');
  if (!eu.permissions.has(P.ManageRoles)) falta.push('**Gerenciar cargos**');
  if (!eu.permissions.has(P.ManageWebhooks)) falta.push('**Gerenciar webhooks**');
  if (!eu.permissions.has(P.BanMembers)) falta.push('**Banir membros** (para desbanir)');
  const acima = [...guild.roles.cache.values()].filter((r) => r.id !== guild.id && !eu.roles.cache.has(r.id) && (r.permissions.bitfield & PERIGO) && eu.roles.highest.comparePositionTo(r) <= 0);
  const surtos = ctx.db.all('SELECT id, executor, inicio, contido FROM antinuke_surtos WHERE guild = ? ORDER BY id DESC LIMIT 10', guild.id);
  const texto = [aviso, 'Vigia o que a própria staff faz. Passou do limite na janela de tempo, eu aviso ou tiro os cargos com poder da conta.', '',
    ...Object.entries(GRUPOS).map(([k, n]) => `**${n}:** ${MODOS[g[k]]}\n-# ${Object.entries(TIPOS).filter(([, t]) => t.grupo === k).map(([x, t]) => `${g.limites[x] ?? t.limite} ${t.nome}`).join(' · ')}`),
    '', `**Janela:** ${g.janela} s · **Quarentena:** ${g.quarentena ? 'sim' : 'não'} · **DM ao dono:** ${g.dmDono ? 'sim' : 'não'}`,
    `**Confiança** (nunca vigiados): ${g.confianca.map((x) => `<@${x}>`).join(' ') || '—'}`,
    ...(falta.length ? ['', `⚠️ Falta no meu cargo: ${falta.join(', ')}.`] : []),
    ...(acima.length ? ['', `⚠️ Não consigo conter quem tem estes cargos, que estão acima do meu: ${acima.slice(0, 10).map((r) => `<@&${r.id}>`).join(' ')}`] : [])].filter((x) => x != null).join('\n');
  const op = (value, label, description) => ({ value, label: cortar(label, 100), description });
  const confianca = new UserSelectMenuBuilder().setCustomId('an:confianca').setPlaceholder('Pessoas e bots de confiança').setMinValues(0).setMaxValues(25);
  if (g.confianca.length) confianca.setDefaultUsers(g.confianca.slice(0, 25));
  return { content: '', embeds: [ctx.embed('Anti-nuke', texto)], components: [
    ...Object.entries(GRUPOS).map(([k, n]) => linha(new StringSelectMenuBuilder().setCustomId(`an:modo:${k}`).addOptions(Object.entries(MODOS).map(([value, m]) => ({ value, label: cortar(`${n}: ${m}`, 100), default: g[k] === value }))))),
    linha(new StringSelectMenuBuilder().setCustomId('an:op').setPlaceholder('Limites, quarentena, DM e surtos recentes').addOptions(op('janela', 'Janela de tempo'), op('quarentena', 'Quarentena ao agir'), op('dmDono', 'DM ao dono'),
      ...Object.entries(TIPOS).map(([k, t]) => op(k, `Limite: ${t.nome}`)), ...surtos.map((s) => op(`surto-${s.id}`, `Surto #${s.id} ${s.contido ? '· contido' : '· só aviso'}`, `${new Date(s.inicio).toISOString().slice(0, 16).replace('T', ' ')} UTC · ID ${s.executor}`)))),
    linha(confianca)] };
}

async function decidir(i, ctx, acao, id) {
  const s = obter(ctx, i.guildId, id); const dono = i.user.id === i.guild.ownerId;
  if (!s) throw new Error('Esse registro não existe mais.');
  if (!dono && i.user.id === s.executor) return i.reply({ content: 'Você não pode decidir sobre as suas próprias ações.', flags: 64 });
  if (acao === 'devolver' && !dono) return i.reply({ content: 'Só o dono devolve os cargos: assim uma segunda conta invadida não desfaz a contenção.', flags: 64 });
  const guild = i.guild; const quem = `<@${i.user.id}>`;
  await i.deferReply({ flags: 64 });
  if (acao === 'conter') { await conter(ctx, guild, s); await apagarWebhooks(ctx, guild, obter(ctx, guild.id, id)); await atualizar(ctx, guild, s.id, true); const f = obter(ctx, guild.id, id); await ctx.log(guild, `Surto #${id}: contido à mão`, `Por ${quem}`, 'grave'); return i.editReply(f.contido === 1 ? 'Contido. Os cargos retirados ficaram guardados.' : `⚠️ ${f.erro ?? 'Não consegui conter.'}`); }
  if (acao === 'webhooks') { const n = await apagarWebhooks(ctx, guild, s); await atualizar(ctx, guild, s.id, true); return i.editReply(`${n} webhooks apagados.`); }
  if (acao === 'desbanir') return ctx.comTrava(guild.id, 'desbanimento do anti-nuke', async () => {
    let n = 0; const erros = []; const l = alvos(s, 'ban');
    await i.editReply(`Desbanindo ${l.length}…`);
    for (const u of l) { const r = await ctx.retirar(guild, u, 'ban', i.member, `Banido no surto #${s.id}`); if (r.ok) n++; else if (!/unknown ban/i.test(r.erro)) erros.push(`<@${u}>: ${r.erro}`); }
    return i.editReply({ content: cortar(`${n} desbanidos. Eles precisam de um convite novo para voltar.${erros.length ? `\n⚠️ ${erros.slice(0, 10).join('\n')}` : ''}`, 1900), allowedMentions: { parse: [] } });
  });
  if (acao === 'devolver') return ctx.comTrava(guild.id, 'devolução de cargos', async () => {
    const erros = [];
    if (s.retirado.quarentena) { const r = await ctx.retirar(guild, s.executor, 'quarentena', i.member, `Surto #${s.id} revisto`); if (!r.ok) erros.push(r.erro); }
    const m = await guild.members.fetch({ user: s.executor, force: true }).catch(() => null);
    const volta = (x) => ctx.backup?.idAtual(guild, x, guild.roles.cache) ?? x;
    const dar = (s.retirado.cargos ?? []).map(volta).filter((x) => guild.roles.cache.get(x)?.editable && !m?.roles.cache.has(x));
    if (dar.length && !m) erros.push('a pessoa não está no servidor');
    else if (dar.length) await m.roles.add(dar, `Devolvido por ${i.user.tag}`).catch((e) => erros.push(e.message));
    for (const p of s.retirado.perms ?? []) {
      const r = guild.roles.cache.get(volta(p.cargo));
      if (r) await r.setPermissions(r.permissions.bitfield | (BigInt(p.bits) & ctx.excecoes.posso(guild)), `Devolvido por ${i.user.tag}`).catch((e) => erros.push(`${r.name}: ${e.message}`));
    }
    if (!erros.length) { ctx.db.run("UPDATE antinuke_surtos SET encerrado = 1, retirado = '{}' WHERE id = ?", s.id); recentes.delete(`${guild.id}:${s.executor}`); }
    await atualizar(ctx, guild, s.id, true);
    await ctx.log(guild, `Surto #${s.id}: cargos devolvidos`, `A <@${s.executor}>, por ${quem}`, 'aviso');
    return i.editReply(erros.length ? cortar(`⚠️ ${erros.join('; ')}`, 1900) : 'Cargos e permissões devolvidos.');
  });
  if (!ctx.backup) throw new Error('O módulo de backup não está disponível.');
  const copia = ctx.backup.ultimaAntes(guild.id, s.inicio);
  if (!copia) throw new Error('Não há backup de antes desse surto.');
  const so = { canais: new Set(alvos(s, 'canalApagado')), cargos: new Set(alvos(s, 'cargoApagado')) };
  const op = { so, admin: true, membros: true, semMembros: new Set([s.executor]), autor: i.user.tag };
  const dados = ctx.backup.abrir(guild.id, copia.id);
  if (acao === 'restaurar') {
    const p = ctx.backup.comparar(guild, dados, op); const falta = [...p.cargos.faltam.map((x) => `@${x.r.nome}`), ...p.canais.faltam.map((c) => c.nome)];
    return i.editReply({ embeds: [ctx.embed('Restaurar o que foi apagado?', [`Do backup #${copia.id}, de ${quando(copia.criado_em)}.`, `**Volta (${falta.length}):** ${cortar(falta.join(', '), 1500) || 'nada: tudo já voltou ou não estava no backup'}`,
      ...(p.perigo.length ? [`🚨 Com permissões perigosas: ${cortar(p.perigo.map((x) => `${x.nome} (${x.perms.join(', ')})`).join(', '), 800)}`] : []), 'Os cargos voltam para quem os tinha, menos para quem fez o surto. **Mensagens apagadas não voltam.**', ...[...p.avisos].map((a) => `⚠️ ${a}`)].join('\n'), 'aviso')],
      components: falta.length || so.cargos.size ? [linha(botao(`an:restaurar2:${s.id}`, 'Restaurar', ButtonStyle.Success))] : [] });
  }
  if (acao === 'restaurar2') return ctx.comTrava(guild.id, 'restauração do anti-nuke', async () => {
    await i.editReply('Restaurando…');
    const r = await ctx.backup.restaurar(guild, dados, op, (t) => i.editReply(`Restaurando: ${t}`).catch(() => {}));
    await ctx.log(guild, `Surto #${s.id}: restauração`, `Por ${quem}\n${ctx.backup.relatorio(r)}`, r.erros.length ? 'aviso' : 'ok');
    return i.editReply({ content: '', embeds: [ctx.embed('Restauração concluída', ctx.backup.relatorio(r), r.erros.length ? 'aviso' : 'ok')] }).catch(() => {});
  });
}

module.exports = {
  nome: 'antinuke', titulo: 'Anti-nuke', prefixo: 'an',
  descricao: 'Protege contra staff mal-intencionada ou conta de administrador invadida. O dono configura em /antinuke.',
  padrao: { exclusoes: 'desligado', pessoas: 'desligado', resto: 'desligado', janela: 60, limites: Object.fromEntries(Object.entries(TIPOS).map(([k, t]) => [k, t.limite])), quarentena: false, dmDono: true, confianca: [] },
  campos: [],
  // Usado ao montar réplica: só o que não envolve pessoas, dentro dos limites do painel. Um arquivo nunca desliga nem traz lista de confiança.
  validarCfg(b) {
    const r = {};
    for (const g of Object.keys(GRUPOS)) if (['avisar', 'agir'].includes(b[g])) r[g] = b[g];
    if (Number.isInteger(b.janela) && b.janela >= 10 && b.janela <= 3600) r.janela = b.janela;
    for (const k of ['quarentena', 'dmDono', 'instalado']) if (typeof b[k] === 'boolean') r[k] = b[k];
    if (b.limites && typeof b.limites === 'object') r.limites = Object.fromEntries(Object.entries(TIPOS).map(([k, t]) => [k, Number.isInteger(b.limites[k]) && b.limites[k] >= 1 && b.limites[k] <= 100 ? b.limites[k] : t.limite]));
    return r;
  },
  esquema: `CREATE TABLE IF NOT EXISTS antinuke_surtos (id INTEGER PRIMARY KEY AUTOINCREMENT, guild TEXT, executor TEXT, inicio INTEGER, ultimo INTEGER, acoes TEXT, retirado TEXT,
    contido INTEGER DEFAULT 0, avisado INTEGER DEFAULT 0, encerrado INTEGER DEFAULT 0, msg TEXT, canal TEXT, erro TEXT);
    CREATE INDEX IF NOT EXISTS antinuke_surtos_guild ON antinuke_surtos (guild, ultimo);`,
  comandos: [{ dados: new SlashCommandBuilder().setName('antinuke').setDescription('Proteção contra staff ou conta invadida que destrói o servidor (só o dono)'), permissao: 'dono', executar: (i, ctx) => i.editReply(painel(ctx, i.guild)) }],
  async componente(i, ctx) {
    const [, acao, a] = i.customId.split(':'); const dono = i.user.id === i.guild.ownerId;
    if (['conter', 'restaurar', 'restaurar2', 'devolver', 'desbanir', 'webhooks'].includes(acao)) {
      if (!dono && !i.memberPermissions?.has(P.Administrator)) return i.reply({ content: 'Só administradores.', flags: 64 });
      return decidir(i, ctx, acao, a);
    }
    if (!dono) return i.reply({ content: 'Só o dono do servidor configura o anti-nuke.', flags: 64 });
    const g = ctx.cfg(i.guildId, 'antinuke'); const salvar = (m) => ctx.salvarCfg(i.guildId, 'antinuke', m);
    const registrar = (t) => ctx.log(i.guild, 'Anti-nuke configurado', `${t}\nPor <@${i.user.id}>`);
    if (acao === 'modo' && GRUPOS[a] && MODOS[i.values[0]]) { salvar({ [a]: i.values[0] }); await i.update(painel(ctx, i.guild, `✅ ${GRUPOS[a]}: ${MODOS[i.values[0]]}\n`)); return registrar(`${GRUPOS[a]}: ${MODOS[i.values[0]]}`); }
    if (acao === 'confianca') { const l = i.values.filter((x) => x !== i.guild.ownerId); salvar({ confianca: l }); await i.update(painel(ctx, i.guild, '✅ Lista de confiança salva.\n')); return registrar(`Confiança: ${l.map((x) => `<@${x}>`).join(' ') || 'vazia'}`); }
    if (acao === 'op') {
      const [v] = i.values;
      if (v.startsWith('surto-')) {
        const s = obter(ctx, i.guildId, v.slice(6)); if (!s) return i.update(painel(ctx, i.guild));
        const m = mensagem(ctx, i.guild, s); return i.reply({ embeds: [ctx.embed(m.titulo, m.texto, m.cor)], components: m.components, flags: 64 });
      }
      if (['quarentena', 'dmDono'].includes(v)) { salvar({ [v]: !g[v] }); return i.update(painel(ctx, i.guild, '✅ Salvo.\n')); }
      if (v !== 'janela' && !TIPOS[v]) return i.update(painel(ctx, i.guild));
      return i.showModal(new ModalBuilder().setCustomId(`an:num:${v}`).setTitle('Anti-nuke').addComponents(linha(new TextInputBuilder().setCustomId('v').setStyle(TextInputStyle.Short).setMaxLength(4)
        .setLabel(v === 'janela' ? 'Janela em segundos (10 a 3600)' : cortar(`${TIPOS[v].nome}: quantos disparam (1 a 100)`, 45)).setValue(String(v === 'janela' ? g.janela : g.limites[v] ?? TIPOS[v].limite)))));
    }
    if (acao === 'num') {
      const n = Number(i.fields.getTextInputValue('v')); const [min, max] = a === 'janela' ? [10, 3600] : [1, 100];
      if (!Number.isInteger(n) || n < min || n > max) return i.update(painel(ctx, i.guild, `⚠️ Use um número entre ${min} e ${max}.\n`));
      salvar(a === 'janela' ? { janela: n } : { limites: { ...g.limites, [a]: n } });
      return i.update(painel(ctx, i.guild, '✅ Salvo.\n'));
    }
  },
  eventos: {
    guildAuditLogEntryCreate(ctx, e, guild) {
      const tipo = ACAO[e.action]; const exec = e.executorId;
      if (!tipo || !exec || exec === ctx.client.user.id) return; // o bot nunca conta contra si mesmo, inclusive nas operações em lote
      const mudou = (k) => e.changes?.find((c) => c.key === k);
      const acao = { tipo, alvo: e.targetId ?? null, nome: cortar(e.target?.tag ?? e.target?.name ?? mudou('name')?.old ?? mudou('name')?.new ?? '', 60) || null };
      if (tipo === 'permPerigosa') {
        const p = mudou('permissions'); if (!p) return;
        const bits = BigInt(p.new ?? 0) & ~BigInt(p.old ?? 0) & PERIGO;
        if (!bits) return;
        acao.bits = bits.toString(); acao.nome = `${e.targetId === guild.id ? '@everyone' : acao.nome ?? e.targetId} (${ctx.excecoes?.nomesPerigo(bits).join(', ') ?? ''})`;
      }
      if (tipo === 'prune') acao.nome = `${e.extra?.removed ?? '?'} pessoas`;
      return contar(ctx, guild, exec, acao);
    },
  },
  tarefas: [{ cada: MIN, fn(ctx) {
    const t = ctx.agora();
    for (const [k, l] of recentes) if (t - (l.at(-1)?.t ?? 0) > HORA) recentes.delete(k);
    ctx.db.run('DELETE FROM antinuke_surtos WHERE ultimo < ?', t - 180 * 24 * HORA);
  } }],
  aoInstalar: 'tira os cargos com poder de quem apagar canais ou cargos em massa; no resto (bans, webhooks, bots, permissões), só avisa.',
  instalar(guild, ctx) {
    const g = ctx.cfg(guild.id, 'antinuke');
    // Quem já escolheu os modos não perde a escolha ao rodar /instalar de novo.
    if (!g.instalado) ctx.salvarCfg(guild.id, 'antinuke', { exclusoes: 'agir', pessoas: 'avisar', resto: 'avisar', instalado: true });
    const falta = [[P.ViewAuditLog, 'Ver registro de auditoria'], [P.ManageRoles, 'Gerenciar cargos']].filter(([b]) => !guild.members.me.permissions.has(b)).map(([, n]) => n);
    return `Anti-nuke ligado.${falta.length ? ` ⚠️ Só funciona se eu tiver: ${falta.join(', ')}.` : ''} O dono ajusta em /antinuke. Deixe o meu cargo acima dos da staff.`;
  },
  preparar(ctx) {
    // Pedido do radar: mesma contenção e mesmo botão de devolver, sem precisar passar dos limites daqui.
    ctx.antinuke = { async conterPessoa(guild, uid, sinais) { const t = ctx.agora(); const n = ctx.db.run("INSERT INTO antinuke_surtos (guild, executor, inicio, ultimo, acoes, retirado, contido, encerrado, avisado) VALUES (?, ?, ?, ?, ?, '{}', 0, 0, 1)", guild.id, uid, t, t, JSON.stringify(sinais.map((x) => ({ tipo: 'radar', nome: x, t })))); const s = obter(ctx, guild.id, Number(n.lastInsertRowid)); await conter(ctx, guild, s); return obter(ctx, guild.id, s.id); },
      emSurto: (gid) => {
      const t = ctx.agora();
      if (ctx.db.get('SELECT 1 AS x FROM antinuke_surtos WHERE guild = ? AND ultimo > ? AND encerrado = 0', gid, t - HORA)) return true;
      // Exclusões recentes abaixo do limite: espera a janela passar antes de deixar o backup salvar.
      return [...recentes].some(([k, l]) => k.startsWith(`${gid}:`) && l.some((x) => TIPOS[x.tipo].grupo === 'exclusoes' && t - x.t < 5 * MIN));
    } };
    // Punições pedidas ao bot aparecem na auditoria como feitas por ele; aqui voltam a contar para quem pediu, mas só geram aviso.
    ctx.bus.on('punicao', (p) => {
      const tipo = { ban: 'ban', kick: 'kick', softban: 'kick' }[p.tipo];
      if (tipo && p.autorId && p.autorId !== ctx.client.user.id && p.origem !== 'anti-nuke') contar(ctx, p.guild, p.autorId, { tipo, alvo: p.usuarioId, nome: null }, { soAvisar: true });
    });
  },
  contar, conter, recentes, filas, TIPOS,
};
