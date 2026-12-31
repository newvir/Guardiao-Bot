// Backup da estrutura (cargos, canais, permissões e quem tinha qual cargo) e restauração retomável.
// Publica ctx.backup e ctx.excecoes, usados por estrutura.js e antinuke.js.
const { createHash, randomBytes } = require('node:crypto');
const { gzipSync, gunzipSync } = require('node:zlib');
const {
  SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, AttachmentBuilder,
  ModalBuilder, TextInputBuilder, TextInputStyle, LabelBuilder, FileUploadBuilder,
  PermissionsBitField, PermissionFlagsBits: P, ChannelType: C, OverwriteType,
} = require('discord.js');
const { MIN, HORA, DIA, cortar, quando } = require('../nucleo/util');
const Verif = require('../nucleo/verificacao-regras');

const TIPOS = [C.GuildCategory, C.GuildText, C.GuildVoice, C.GuildAnnouncement, C.GuildStageVoice, C.GuildForum, C.GuildMedia];
const VOZ = [C.GuildVoice, C.GuildStageVoice];
const FORUM = [C.GuildForum, C.GuildMedia];
const SUBSTITUTO = { [C.GuildAnnouncement]: C.GuildText, [C.GuildStageVoice]: C.GuildVoice, [C.GuildForum]: C.GuildText, [C.GuildMedia]: C.GuildText };
const PERIGOSAS = {
  Administrator: 'Administrador', ManageGuild: 'Gerenciar servidor', ManageRoles: 'Gerenciar cargos', ManageChannels: 'Gerenciar canais',
  ManageWebhooks: 'Gerenciar webhooks', BanMembers: 'Banir', KickMembers: 'Expulsar', MentionEveryone: 'Mencionar @everyone',
};
const BITS_PERIGO = Object.keys(PERIGOSAS).reduce((n, p) => n | P[p], 0n);
const nomesPerigo = (bits) => Object.keys(PERIGOSAS).filter((p) => (BigInt(bits) & P[p]) !== 0n).map((p) => PERIGOSAS[p]);
const TAMANHO_MAX = 8 * 1024 * 1024;
const DESCOMPRIMIDO_MAX = 32 * 1024 * 1024;
const SEM_MEMBROS = 'Não consegui carregar todos os membros. Rode de novo para completar os cargos.';
const ORIGENS = { manual: 'manual', diario: 'diário', mudanca: 'após mudança', seguranca: 'antes de restaurar', importado: 'importado' };

const linha = (...c) => new ActionRowBuilder().addComponents(...c);
const botao = (id, rotulo, estilo = ButtonStyle.Secondary, off = false) => new ButtonBuilder().setCustomId(id).setLabel(rotulo).setStyle(estilo).setDisabled(off);
const listar = (l, fn, max = 12) => l.slice(0, max).map(fn).join(', ') + (l.length > max ? ` e mais ${l.length - max}` : '');
const canaisDe = (guild) => [...guild.channels.cache.values()].filter((c) => TIPOS.includes(c.type));
const porPosicao = (a, b) => (a.rawPosition ?? a.position ?? 0) - (b.rawPosition ?? b.position ?? 0) || (BigInt(a.id) < BigInt(b.id) ? -1 : 1);
// Nos cargos empatados (comum em recém-criados) o ID mais antigo é o mais alto, ao contrário dos canais.
const cargoPorPosicao = (a, b) => (a.rawPosition ?? a.position ?? 0) - (b.rawPosition ?? b.position ?? 0) || (BigInt(a.id) > BigInt(b.id) ? -1 : 1);

// ---------- exceções de permissão (overwrites) ----------
const posso = (guild) => { const p = guild.members.me.permissions; return p.has(P.Administrator) ? PermissionsBitField.All : p.bitfield; };
// "Gerenciar permissões" dentro de um canal só pode ser mexido por administradores.
const possoEmCanal = (guild) => { const n = posso(guild); return n & P.Administrator ? n : n & ~P.ManageRoles; };
const lerExcecoes = (canal) => [...canal.permissionOverwrites.cache.values()].map((o) => ({ id: o.id, tipo: o.type, permitir: o.allow.bitfield, negar: o.deny.bitfield }));

function intocaveis(ctx, guild) {
  const eu = guild.members.me;
  return new Set([eu.id, ...[...eu.roles.cache.keys()].filter((id) => id !== guild.id), ctx.cfg(guild.id, 'geral').cargoQuarentena].filter(Boolean));
}
function acessoDoBot(guild, excecoes) {
  const eu = guild.members.me;
  if (eu.permissions.has(P.Administrator)) return PermissionsBitField.All;
  let n = eu.permissions.bitfield;
  const aplicar = (o) => { if (o) n = (n & ~o.negar) | o.permitir; };
  aplicar(excecoes.find((o) => o.id === guild.id));
  const meus = excecoes.filter((o) => o.tipo === OverwriteType.Role && o.id !== guild.id && eu.roles.cache.has(o.id));
  aplicar({ permitir: meus.reduce((x, o) => x | o.permitir, 0n), negar: meus.reduce((x, o) => x | o.negar, 0n) });
  aplicar(excecoes.find((o) => o.id === eu.id));
  return n;
}

/**
 * Calcula o que mudar para o canal ficar com as exceções desejadas. canal null = canal novo.
 * Só toca nos bits que o bot tem, preserva o acesso do bot e nunca mexe no cargo Quarentena.
 * Devolve { ops, avisos, final } ; ops: { t:'exc', canal, alvo, tipo, permitir, negar, apagar?, antes }.
 */
function planejarExcecoes(ctx, guild, canal, desejadas, { substituir = true, livre = false, nsfw = canal?.nsfw } = {}) {
  const pode = possoEmCanal(guild); const verif = ctx.verif(guild.id); const eu = guild.members.me;
  const fora = intocaveis(ctx, guild); const avisos = new Set(); const ops = [];
  const atuais = canal ? lerExcecoes(canal) : [];
  const final = new Map(atuais.map((o) => [o.id, o]));
  const mudar = (alvo, tipo, permitir, negar, apagar = false) => {
    const antes = atuais.find((o) => o.id === alvo) ?? null; const repetida = ops.findIndex((o) => o.alvo === alvo); if (repetida >= 0) ops.splice(repetida, 1);
    if (apagar ? !antes : (antes?.permitir ?? 0n) === permitir && (antes?.negar ?? 0n) === negar && (antes || !(permitir | negar))) return;
    ops.push({ t: 'exc', canal: canal?.id ?? null, alvo, tipo, permitir, negar, apagar, antes });
    if (apagar) final.delete(alvo); else final.set(alvo, { id: alvo, tipo, permitir, negar });
  };
  for (const d of desejadas) {
    // Réplica: o que o nosso bot podia no canal de origem vale para ele aqui. Só permissões; nunca nega a si mesmo.
    if (d.meu) { const a = final.get(eu.id) ?? { permitir: 0n, negar: 0n }; const x = d.permitir & pode; if (x) mudar(eu.id, OverwriteType.Member, a.permitir | x, a.negar & ~x); continue; }
    if (fora.has(d.id)) continue;
    if (d.tipo === OverwriteType.Role ? !guild.roles.cache.has(d.id) : !guild.members.cache.has(d.id)) { avisos.add('Pulei exceções de cargos ou pessoas que não estão mais aqui.'); continue; }
    const a = final.get(d.id) ?? { permitir: 0n, negar: 0n };
    let permitir = (a.permitir & ~pode) | (d.permitir & pode);
    const negar = ((a.negar & ~pode) | (d.negar & pode)) & ~permitir;
    if (((d.permitir | d.negar) & ~pode & ~(a.permitir | a.negar)) !== 0n) avisos.add('Pulei permissões que o meu cargo não tem.');
    if (verif && !livre && (permitir & ~a.permitir & P.ViewChannel)) {
      if (d.id === guild.id) { permitir &= ~P.ViewChannel; avisos.add('Não abri canais para @everyone: isso furaria a verificação +18.'); }
      if (d.id === verif.limitadoId && nsfw) { permitir &= ~P.ViewChannel; avisos.add('O cargo Acesso limitado não pode ver canais +18.'); }
    }
    mudar(d.id, d.tipo, permitir, negar);
  }
  if (substituir) for (const o of atuais) if (!fora.has(o.id) && !desejadas.some((d) => d.id === o.id)) {
    if ((o.permitir | o.negar) & ~pode) avisos.add('Mantive exceções que envolvem permissões que não tenho.'); else mudar(o.id, o.tipo, 0n, 0n, true);
  }
  // Se as mudanças tirariam o acesso do bot, ele é liberado antes de tudo.
  const base = canal ? acessoDoBot(guild, atuais) : eu.permissions.bitfield;
  const perco = [P.ViewChannel, P.SendMessages, P.Connect, P.ManageChannels].reduce((n, b) => n | b, 0n) & base & ~acessoDoBot(guild, [...final.values()]) & pode;
  if (perco) {
    const meu = final.get(eu.id) ?? { permitir: 0n, negar: 0n };
    mudar(eu.id, OverwriteType.Member, meu.permitir | perco, meu.negar & ~perco);
    const k = ops.findIndex((o) => o.alvo === eu.id); if (k > 0) ops.unshift(...ops.splice(k, 1));
  }
  return { ops, avisos: [...avisos], final: [...final.values()] };
}
const paraCriar = (final) => final.map((o) => ({ id: o.id, type: o.tipo, allow: o.permitir, deny: o.negar }));

// Uma chamada por alvo: o cache só muda quando o Discord confirma, e duas edições seguidas se anulariam.
async function aplicarExcecao(guild, op, motivo) {
  const c = guild.channels.cache.get(op.canal);
  if (!c) throw new Error('o canal não existe mais');
  if (op.apagar) return c.permissionOverwrites.delete(op.alvo, motivo);
  const o = c.permissionOverwrites.cache.get(op.alvo);
  const a = o ? { permitir: o.allow.bitfield, negar: o.deny.bitfield } : { permitir: 0n, negar: 0n };
  const mudou = (a.permitir ^ op.permitir) | (a.negar ^ op.negar);
  const m = {};
  for (const [nome, bit] of Object.entries(P)) if (mudou & bit) m[nome] = op.permitir & bit ? true : op.negar & bit ? false : null;
  return c.permissionOverwrites.edit(op.alvo, m, { type: op.tipo, reason: motivo });
}

// ---------- retrato do servidor ----------
function descreverCanal(c) {
  const d = { id: c.id, nome: c.name, tipo: c.type, pai: c.parentId ?? null };
  if (c.type !== C.GuildCategory) {
    d.nsfw = Boolean(c.nsfw); d.slow = c.rateLimitPerUser ?? 0;
    if (VOZ.includes(c.type)) { d.limite = c.userLimit ?? 0; d.bitrate = c.bitrate ?? 64000; } else d.topico = c.topic ?? null;
    if (FORUM.includes(c.type)) {
      d.tags = (c.availableTags ?? []).map((t) => ({ nome: t.name, moderada: Boolean(t.moderated), emoji: t.emoji?.name ?? null }));
      d.ordemForum = c.defaultSortOrder ?? null; d.visualForum = c.defaultForumLayout ?? 0;
    }
    if (c.defaultAutoArchiveDuration) d.arquivar = c.defaultAutoArchiveDuration;
  }
  return d;
}
function capturar(guild, { membros = true, completo = true, verif = null, agora = Date.now() } = {}) {
  const nomeAlvo = (o) => (o.tipo === OverwriteType.Role ? guild.roles.cache.get(o.id)?.name ?? null : null);
  const cargos = [...guild.roles.cache.values()].sort(cargoPorPosicao).map((r) => ({
    id: r.id, nome: r.name, cores: [r.colors?.primaryColor ?? r.color ?? 0, r.colors?.secondaryColor ?? null, r.colors?.tertiaryColor ?? null],
    separado: Boolean(r.hoist), mencionavel: Boolean(r.mentionable), permissoes: r.permissions.bitfield.toString(), gerenciado: Boolean(r.managed), bot: r.tags?.botId ?? null,
  }));
  const canais = canaisDe(guild).filter((c) => !guild.client?.ehSala?.(c)).sort(porPosicao).map((c) => ({ ...descreverCanal(c), // sala temporária não entra na cópia
    excecoes: lerExcecoes(c).sort((a, b) => (a.id < b.id ? -1 : 1)).map((o) => ({ id: o.id, tipo: o.tipo, nome: nomeAlvo(o), permitir: o.permitir.toString(), negar: o.negar.toString() })) }));
  const pessoas = {};
  if (membros) {
    const normais = new Set(cargos.filter((r) => !r.gerenciado && r.id !== guild.id).map((r) => r.id));
    for (const id of [...guild.members.cache.keys()].sort()) {
      const l = [...guild.members.cache.get(id).roles.cache.keys()].filter((x) => normais.has(x)).sort();
      if (l.length) pessoas[id] = l;
    }
  }
  return {
    formato: 'bot-backup', versao: 1, criadoEm: agora, guild: { id: guild.id, nome: guild.name },
    servidor: {
      nome: guild.name, verificacao: guild.verificationLevel ?? 0, notificacoes: guild.defaultMessageNotifications ?? 0, filtro: guild.explicitContentFilter ?? 0,
      afkCanal: guild.afkChannelId ?? null, afkTempo: guild.afkTimeout ?? 300, sistemaCanal: guild.systemChannelId ?? null, sistemaFlags: guild.systemChannelFlags?.bitfield ?? 0,
      regrasCanal: guild.rulesChannelId ?? null, avisosCanal: guild.publicUpdatesChannelId ?? null, idioma: guild.preferredLocale ?? 'en-US',
    },
    verif: verif ? { ativo: Boolean(verif.ativo), vozId: verif.vozId ?? null, textoId: verif.textoId ?? null, verificadoId: verif.verificadoId ?? null, limitadoId: verif.limitadoId ?? null, botsId: verif.botsId ?? null } : null,
    cargos, canais, membros: pessoas, membrosCompleto: membros && completo,
  };
}

// Reconstrói o JSON importado só com campos conhecidos. Nada do arquivo original passa sem conferência.
function validarCopia(o) {
  const falha = (m) => { throw new Error(`Arquivo inválido: ${m}.`); };
  const obj = (x, m) => (x && typeof x === 'object' && !Array.isArray(x) ? x : falha(m));
  const id = (x, m) => (typeof x === 'string' && /^\d{17,20}$/.test(x) ? x : falha(m));
  const idOuNulo = (x, m) => (x == null ? null : id(x, m));
  const txt = (x, max, m) => (typeof x === 'string' && x.length >= 1 && x.length <= max ? x : falha(m));
  const num = (x, min, max, pad, m) => (x == null ? pad : Number.isInteger(x) && x >= min && x <= max ? x : falha(m));
  const perm = (x, m) => (typeof x === 'string' && /^\d{1,20}$/.test(x) ? (BigInt(x) & PermissionsBitField.All).toString() : falha(m));
  const vetor = (x, max, m) => (Array.isArray(x) && x.length <= max ? x : falha(m));
  obj(o, 'não é um objeto');
  if (o.formato !== 'bot-backup' || o.versao !== 1) falha('não é um backup deste bot ou é de outra versão');
  const vistos = new Set();
  const unico = (x) => { if (vistos.has(x)) falha(`ID repetido (${x})`); vistos.add(x); return x; };
  const guild = { id: id(obj(o.guild, 'servidor').id, 'ID do servidor'), nome: txt(o.guild.nome, 100, 'nome do servidor') };
  const cargos = vetor(o.cargos, 250, 'lista de cargos').map((r, n) => {
    const q = `cargo ${n + 1}`; obj(r, q); const cores = vetor(r.cores ?? [0], 3, q);
    return { id: unico(id(r.id, q)), nome: txt(r.nome, 100, `nome do ${q}`), cores: [0, 1, 2].map((k) => num(cores[k], 0, 0xffffff, k ? null : 0, `cor do ${q}`)),
      separado: r.separado === true, mencionavel: r.mencionavel === true, permissoes: perm(r.permissoes, `permissões do ${q}`), gerenciado: r.gerenciado === true, bot: idOuNulo(r.bot, q) };
  });
  if (!cargos.some((r) => r.id === guild.id)) falha('falta o @everyone');
  const canais = vetor(o.canais, 500, 'lista de canais').map((c, n) => {
    const q = `canal ${n + 1}`; obj(c, q); if (!TIPOS.includes(c.tipo)) falha(`tipo do ${q}`);
    const d = { id: unico(id(c.id, q)), nome: txt(c.nome, 100, `nome do ${q}`), tipo: c.tipo, pai: idOuNulo(c.pai, q) };
    if (c.tipo !== C.GuildCategory) {
      d.nsfw = c.nsfw === true; d.slow = num(c.slow, 0, 21600, 0, `modo lento do ${q}`);
      if (VOZ.includes(c.tipo)) { d.limite = num(c.limite, 0, 10000, 0, `limite do ${q}`); d.bitrate = num(c.bitrate, 8000, 384000, 64000, `qualidade do ${q}`); } else d.topico = c.topico ? txt(c.topico, 4096, `tópico do ${q}`) : null;
      if (FORUM.includes(c.tipo)) {
        d.tags = vetor(c.tags ?? [], 20, `tags do ${q}`).map((t) => ({ nome: txt(obj(t, q).nome, 50, `tag do ${q}`), moderada: t.moderada === true, emoji: t.emoji ? txt(t.emoji, 100, `tag do ${q}`) : null }));
        d.ordemForum = num(c.ordemForum, 0, 1, null, q); d.visualForum = num(c.visualForum, 0, 2, 0, q);
      }
      if ([60, 1440, 4320, 10080].includes(c.arquivar)) d.arquivar = c.arquivar;
    }
    d.excecoes = vetor(c.excecoes ?? [], 1000, `permissões do ${q}`).map((e) => ({ id: id(obj(e, q).id, q), tipo: num(e.tipo, 0, 1, 0, q), nome: e.nome ? txt(e.nome, 100, q) : null, permitir: perm(e.permitir, `permissões do ${q}`), negar: perm(e.negar, `permissões do ${q}`) }));
    return d;
  });
  const cats = new Set(canais.filter((c) => c.tipo === C.GuildCategory).map((c) => c.id));
  for (const c of canais) if (c.pai && (!cats.has(c.pai) || c.tipo === C.GuildCategory)) falha(`categoria do canal ${c.nome}`);
  const s = obj(o.servidor ?? {}, 'configurações do servidor');
  const servidor = {
    nome: guild.nome, verificacao: num(s.verificacao, 0, 4, 0, 'nível de verificação'), notificacoes: num(s.notificacoes, 0, 1, 0, 'notificações'), filtro: num(s.filtro, 0, 2, 0, 'filtro'),
    afkCanal: idOuNulo(s.afkCanal, 'canal AFK'), afkTempo: num(s.afkTempo, 60, 3600, 300, 'tempo AFK'), sistemaCanal: idOuNulo(s.sistemaCanal, 'canal do sistema'), sistemaFlags: num(s.sistemaFlags, 0, 255, 0, 'avisos do sistema'),
    regrasCanal: idOuNulo(s.regrasCanal, 'canal de regras'), avisosCanal: idOuNulo(s.avisosCanal, 'canal de avisos'), idioma: /^[a-z]{2}(-[A-Za-z0-9]{2,3})?$/.test(s.idioma) ? s.idioma : 'en-US',
  };
  const v = o.verif && typeof o.verif === 'object' ? o.verif : null;
  const doArquivo = new Set(cargos.map((r) => r.id)); const membros = {};
  for (const [k, l] of Object.entries(obj(o.membros ?? {}, 'lista de membros'))) membros[id(k, 'membro')] = [...new Set(vetor(l, 250, 'cargos de membro').map((x) => id(x, 'cargo de membro')))].filter((x) => doArquivo.has(x));
  return { formato: 'bot-backup', versao: 1, criadoEm: num(o.criadoEm, 0, 1e14, 0, 'data'), guild, servidor, cargos, canais, membros, membrosCompleto: o.membrosCompleto === true,
    verif: v && { ativo: v.ativo === true, ...Object.fromEntries(['vozId', 'textoId', 'verificadoId', 'limitadoId', 'botsId'].map((k) => [k, idOuNulo(v[k], 'verificação')])) } };
}
function abrirJson(buf) {
  if (buf.length > TAMANHO_MAX) throw new Error('Arquivo grande demais (máximo 8 MB).');
  let texto;
  try { texto = (buf[0] === 0x1f && buf[1] === 0x8b ? gunzipSync(buf, { maxOutputLength: DESCOMPRIMIDO_MAX }) : buf).toString('utf8'); } catch { throw new Error('Não consegui abrir o arquivo compactado.'); }
  try { return JSON.parse(texto); } catch { throw new Error('O arquivo não é um JSON válido.'); }
}
function lerArquivo(buf) {
  const o = abrirJson(buf);
  if (o?.formato === 'bot-replica') throw new Error('Esse arquivo é de réplica. Use /replicar e toque em Montar aqui.');
  return validarCopia(o);
}

async function baixarAnexo(a) {
  if (a.size > TAMANHO_MAX) throw new Error('Arquivo grande demais (máximo 8 MB).');
  const r = await fetch(a.url, { signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error('Não consegui baixar o arquivo do Discord.');
  return Buffer.from(await r.arrayBuffer());
}
// Arquivo de outro servidor: os IDs viram códigos que nenhum objeto real tem (20 dígitos, sempre os mesmos para o mesmo arquivo).
// Sem isso, um arquivo forjado poderia citar o ID de um cargo daqui e mudar esse cargo com outro nome na prévia.
function isolar(copia, destino, sempre = false) {
  if (copia.guild.id === destino && !sempre) return copia;
  const falso = new Map([copia.guild.id, ...copia.cargos.map((r) => r.id), ...copia.canais.map((c) => c.id)].map((id) => [id, `9${(BigInt(`0x${sha(`${copia.guild.id}:${id}`).slice(0, 15)}`) % 10n ** 18n).toString().padStart(19, '0')}`]));
  const andar = (x, k) => (k === 'bot' || k === 'meuBot' || k === 'origem' || k === 'emojis' || k === 'figurinhas' ? x : typeof x === 'string' ? x.replace(/\d{17,20}/g, (n) => falso.get(n) ?? n) : Array.isArray(x) ? x.map((y) => andar(y)) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([q, y]) => [q, ['nome', 'topico', 'permissoes', 'permitir', 'negar'].includes(q) ? y : andar(y, q)])) : x);
  return andar(copia);
}

// ---------- comparação ----------
function criarResolvedor(ctx, guild) {
  return (id, cache) => {
    for (let n = 0; id && n < 30; n++) { if (cache.has(id)) return id; id = ctx.db.get('SELECT novo FROM backup_mapa WHERE guild = ? AND antigo = ?', guild.id, id)?.novo; }
    return null;
  };
}
// O ID e todos os que o substituíram em restaurações anteriores.
function linhagem(ctx, guild, id) {
  const l = [];
  while (id && !l.includes(id) && l.length < 30) { l.push(id); id = ctx.db.get('SELECT novo FROM backup_mapa WHERE guild = ? AND antigo = ?', guild.id, id)?.novo; }
  return l;
}
// Liga cada item da cópia a um existente: pelo ID, pelo mapa de recriados e, por fim, pelo nome.
function casar(ctx, guild, copia, op = {}) {
  const achar = criarResolvedor(ctx, guild); const mapa = new Map([[copia.guild.id, guild.id]]);
  const usados = new Set([guild.id, ...(op.fora ?? [])]);
  const ligar = (a, b) => { mapa.set(a, b); usados.add(b); };
  for (const r of copia.cargos) if (!mapa.has(r.id)) { const x = achar(r.id, guild.roles.cache); if (x && !usados.has(x)) ligar(r.id, x); }
  // Staff e quarentena já montadas aqui são as mesmas da origem, mesmo com outro nome.
  if (op.replica) for (const [k, id] of Object.entries(copia.replica?.config?.geral ?? {})) {
    const x = ctx.cfg(guild.id, 'geral')[k]; const dCargo = copia.cargos.find((q) => q.id === id); const dCanal = copia.canais.find((q) => q.id === id);
    if (typeof id !== 'string' || typeof x !== 'string' || usados.has(x) || mapa.has(id)) continue;
    if ((dCargo && !dCargo.gerenciado && guild.roles.cache.has(x)) || (dCanal && guild.channels.cache.get(x)?.type === dCanal.tipo)) ligar(id, x);
  }
  for (const r of copia.cargos) if (!mapa.has(r.id)) {
    const x = [...guild.roles.cache.values()].find((q) => !usados.has(q.id) && (r.gerenciado ? q.managed && r.bot && q.tags?.botId === r.bot : !q.managed && q.name === r.nome));
    if (x) ligar(r.id, x.id);
  }
  const familia = (t) => (t === C.GuildAnnouncement ? C.GuildText : t);
  const existentes = canaisDe(guild).sort(porPosicao);
  for (const c of copia.canais) { const x = achar(c.id, guild.channels.cache); if (x && !usados.has(x)) ligar(c.id, x); }
  // Categorias primeiro; nos canais, prefere o homônimo que está na mesma categoria.
  for (const c of [...copia.canais].sort((a, b) => (b.tipo === C.GuildCategory) - (a.tipo === C.GuildCategory))) if (!mapa.has(c.id)) {
    const iguais = existentes.filter((q) => !usados.has(q.id) && q.name === c.nome && familia(q.type) === familia(c.tipo));
    const x = iguais.find((q) => (q.parentId ?? null) === (c.pai ? mapa.get(c.pai) ?? 0 : null)) ?? (op.replica ? null : iguais.find(() => !c.pai || !mapa.has(c.pai)));
    if (x) ligar(c.id, x.id);
  }
  return { mapa, usados };
}

const CAMPOS_CANAL = { nome: 'nome', topico: 'tópico', slow: 'modo lento', nsfw: '+18', limite: 'limite', bitrate: 'qualidade' };
/**
 * op: { so: {cargos:Set, canais:Set} (só estes itens, sem corrigir o resto), admin (permite dar Administrador), membros, apagar, semMembros:Set }
 */
function comparar(ctx, guild, copia, op = {}) {
  const { mapa, usados } = casar(ctx, guild, copia, op);
  const verif = ctx.verif(guild.id); const pode = posso(guild); const eu = guild.members.me; const avisos = new Set();
  const outroServidor = copia.guild.id !== guild.id;
  // A verificação foi ligada ou desligada depois da cópia: "Ver canais" fica como está, senão o servidor abriria ou sumiria.
  // Réplica em servidor sem verificação: ela é montada junto, então nada trava.
  const mexer = !op.replica || op.ajustar; const monta = Boolean(op.replica && !verif && mexer);
  const travaVer = !monta && Boolean(verif?.ativo) !== Boolean(copia.verif?.ativo);
  if (travaVer) avisos.add('A verificação +18 mudou desde a cópia. Mantenho "Ver canais" dos cargos como está hoje.');
  const v = copia.verif ?? {};
  const emUso = [verif?.vozId, verif?.textoId, verif?.verificadoId, verif?.limitadoId, verif?.botsId];
  const daVerif = (id) => !monta && [v.vozId, v.textoId, v.verificadoId, v.limitadoId, v.botsId].includes(id) && !linhagem(ctx, guild, id).some((x) => emUso.includes(x));
  const no = (conj, id) => !op.so || linhagem(ctx, guild, id).some((x) => op.so[conj].has(x));
  const p = { mapa, avisos, travaVer, cargos: { faltam: [], diferentes: [], sobram: [], ordem: null }, canais: { faltam: [], diferentes: [], sobram: [] }, servidor: {}, perigo: [], removidasAdmin: [], bots: [] };
  const meus = meusCargos(copia, op); const semBot = new Set();

  const permissoes = (r, atual, everyone) => {
    let quer = BigInt(r.permissoes);
    if (!op.admin && (quer & P.Administrator) && !(atual & P.Administrator)) { quer &= ~P.Administrator; p.removidasAdmin.push(r.nome); }
    if (everyone) { const n = quer & BITS_PERIGO & ~atual; if (n) { quer &= ~n; avisos.add(`Não dei a @everyone: ${nomesPerigo(n).join(', ')}.`); } }
    if (travaVer) quer = (quer & ~P.ViewChannel) | (atual & P.ViewChannel);
    const fim = (atual & ~pode) | (quer & pode);
    if (quer & ~pode & ~atual) avisos.add('Alguns cargos ficarão sem permissões que o meu próprio cargo não tem.');
    const novas = fim & ~atual & BITS_PERIGO;
    if (novas) p.perigo.push({ nome: r.nome, perms: nomesPerigo(novas) });
    return fim;
  };
  for (const r of copia.cargos) {
    if (!no('cargos', r.id)) continue;
    const atual = guild.roles.cache.get(mapa.get(r.id));
    if (!atual) {
      if (op.replica && r.gerenciado) { semBot.add(r.id); if (r.bot && !meus.has(r.id)) p.bots.push(r); } else if (r.gerenciado) avisos.add(`Não dá para recriar "${r.nome}": pertence a um bot ou ao impulso. Adicione o bot de novo.`);
      else if (!daVerif(r.id)) p.cargos.faltam.push({ r, permissoes: permissoes(r, 0n, false) });
      continue;
    }
    if (op.so || !mexer || meus.has(r.id)) continue;
    const everyone = atual.id === guild.id; const muda = {}; const nomes = [];
    const alcanco = everyone ? eu.permissions.has(P.ManageRoles) : atual.editable || (op.replica && atual.managed && eu.permissions.has(P.ManageRoles) && eu.roles.highest.comparePositionTo(atual) > 0);
    const perms = permissoes(r, atual.permissions.bitfield, everyone);
    if (perms !== atual.permissions.bitfield) { muda.permissions = perms; nomes.push('permissões'); }
    if (!everyone && !r.gerenciado && !atual.managed) {
      if (atual.name !== r.nome) { muda.name = r.nome; nomes.push('nome'); }
      if ((atual.colors?.primaryColor ?? atual.color ?? 0) !== r.cores[0]) { muda.colors = { primaryColor: r.cores[0] }; nomes.push('cor'); }
      if (Boolean(atual.hoist) !== r.separado) { muda.hoist = r.separado; nomes.push('exibir separado'); }
      if (Boolean(atual.mentionable) !== r.mencionavel) { muda.mentionable = r.mencionavel; nomes.push('mencionável'); }
    }
    if (!nomes.length) continue;
    if (!alcanco) { if (!atual.managed) avisos.add(`O cargo "${atual.name}" está acima do meu e não será corrigido.`); continue; }
    p.cargos.diferentes.push({ id: atual.id, nome: atual.name, muda, nomes });
  }

  const pendente = new Set(p.cargos.faltam.map((x) => x.r.id));
  for (const c of copia.canais) {
    const atual = guild.channels.cache.get(mapa.get(c.id));
    if (!atual) { if (no('canais', c.id) && !daVerif(c.id)) p.canais.faltam.push(c); continue; }
    if ([verif?.vozId, verif?.textoId].includes(atual.id)) continue; // a própria verificação cuida desses canais
    if (!mexer) continue;
    const lista = op.so ? c.excecoes.filter((e) => no('cargos', e.id)) : c.excecoes;
    if (op.so && !lista.length) continue;
    const aEsperar = lista.filter((e) => pendente.has(e.id)).length;
    const plano = planejarExcecoes(ctx, guild, atual, traduzir(lista.filter((e) => !pendente.has(e.id) && !semBot.has(e.id)), mapa, meus, eu.id), { substituir: false });
    for (const a of plano.avisos) avisos.add(a);
    const muda = {}; const nomes = [];
    if (!op.so) {
      const hoje = descreverCanal(atual);
      for (const [k, nome] of Object.entries(CAMPOS_CANAL)) {
        const quer = k === 'bitrate' && c[k] ? Math.min(c[k], guild.maximumBitrate ?? 96000) : c[k];
        if (k in hoje && quer !== undefined && hoje[k] !== quer) { muda[k] = quer; nomes.push(nome); }
      }
      const pai = c.pai ? mapa.get(c.pai) : null;
      if (c.tipo !== C.GuildCategory && (atual.parentId ?? null) !== (pai ?? null)) { if (pai !== undefined) muda.pai = pai; nomes.push('categoria'); }
    }
    const extras = op.so ? [] : lerExcecoes(atual).filter((o) => ![...c.excecoes].some((e) => (mapa.get(e.id) ?? e.id) === o.id) && !intocaveis(ctx, guild).has(o.id));
    if (extras.length) p.canais.excecoesExtras = (p.canais.excecoesExtras ?? 0) + extras.length;
    if (plano.ops.length || aEsperar) nomes.push('permissões');
    if (nomes.length || (op.apagar && extras.length)) p.canais.diferentes.push({ id: atual.id, nome: atual.name, muda, ops: plano.ops, nomes, c });
  }
  if (op.so) return p;

  const cfgs = ctx.db.all('SELECT valor FROM config WHERE guild = ?', guild.id).map((l) => l.valor).join() + JSON.stringify(verif ?? '');
  const cita = (id) => cfgs.includes(id);
  p.cargos.sobram = [...guild.roles.cache.values()].filter((r) => !usados.has(r.id) && !r.managed && r.editable && !cita(r.id));
  p.canais.sobram = canaisDe(guild).filter((c) => !usados.has(c.id) && !cita(c.id) && !cita(c.parentId ?? '-') && ![guild.rulesChannelId, guild.publicUpdatesChannelId].includes(c.id));
  p.cargos.ordem = ordemCargos(ctx, guild, copia, mapa, mexer);
  const total = canaisDe(guild).length + p.canais.faltam.length;
  if (total > 500) avisos.add(`Ficariam ${total} canais, e o limite do Discord é 500. Alguns vão falhar.`);
  if (guild.roles.cache.size + p.cargos.faltam.length > 250) avisos.add('Passaria do limite de 250 cargos. Alguns vão falhar.');
  if (!mexer) return p;

  const s = copia.servidor; const alvo = (id) => (id ? guild.channels.cache.get(mapa.get(id)) ?? undefined : null);
  const conf = { verificationLevel: ['verificacao', guild.verificationLevel], defaultMessageNotifications: ['notificacoes', guild.defaultMessageNotifications], explicitContentFilter: ['filtro', guild.explicitContentFilter], afkTimeout: ['afkTempo', guild.afkTimeout], systemChannelFlags: ['sistemaFlags', guild.systemChannelFlags?.bitfield] };
  if (op.nome) conf.name = ['nome', guild.name];
  if (!outroServidor) { conf.name = ['nome', guild.name]; conf.preferredLocale = ['idioma', guild.preferredLocale]; }
  for (const [k, [campo, hoje]] of Object.entries(conf)) if (hoje !== undefined && s[campo] !== hoje) p.servidor[k] = s[campo];
  const canaisServidor = { afkChannel: ['afkCanal', guild.afkChannelId], systemChannel: ['sistemaCanal', guild.systemChannelId] };
  // O Discord exige canal de regras e de avisos na Comunidade, então nunca os limpamos.
  if (guild.features?.includes('COMMUNITY')) { if (s.regrasCanal) canaisServidor.rulesChannel = ['regrasCanal', guild.rulesChannelId]; if (s.avisosCanal) canaisServidor.publicUpdatesChannel = ['avisosCanal', guild.publicUpdatesChannelId]; }
  for (const [k, [campo, hoje]] of Object.entries(canaisServidor)) {
    const a = alvo(s[campo]);
    if (a === undefined ? p.canais.faltam.some((c) => c.id === s[campo]) : (a?.id ?? null) !== (hoje ?? null)) p.servidor[k] = a?.id ?? null;
  }
  return p;
}
const traduzir = (lista, mapa, meus, eu) => lista.map((e) => ({ id: meus?.has(e.id) ? eu : e.tipo === OverwriteType.Role ? mapa.get(e.id) ?? e.id : e.id, meu: Boolean(meus?.has(e.id)), tipo: e.tipo, permitir: BigInt(e.permitir), negar: BigInt(e.negar) }));
const meusCargos = (copia, op) => new Set(op.replica ? copia.cargos.filter((r) => r.bot && r.bot === copia.replica?.meuBot).map((r) => r.id) : []);

// Só troca de lugar os cargos que estão na cópia; os demais ficam onde estão.
function reordenar(atuais, desejados) {
  const conj = new Set(desejados); let n = 0;
  const novos = atuais.map((id) => (conj.has(id) ? desejados[n++] : id));
  return novos.some((id, k) => id !== atuais[k]) ? novos : null;
}
function ordemCargos(ctx, guild, copia, mapa, todos = true) {
  const eu = guild.members.me;
  if (!eu.permissions.has(P.ManageRoles)) return null;
  const atuais = [...guild.roles.cache.values()].filter((r) => r.id !== guild.id && eu.roles.highest.comparePositionTo(r) > 0).sort(cargoPorPosicao).map((r) => r.id);
  const conj = new Set(atuais);
  return reordenar(atuais, // Sem "ajustar", só os cargos criados por nós trocam de lugar: a hierarquia que já existia fica intacta.
    copia.cargos.filter((r) => todos || ctx.db.get('SELECT 1 AS x FROM backup_mapa WHERE guild = ? AND antigo = ?', guild.id, r.id)).map((r) => mapa.get(r.id)).filter((id) => conj.has(id)));
}
function ordemCanais(guild, copia, mapa) {
  const grupo = (c) => `${c.parentId ?? ''}:${c.type === C.GuildCategory ? 'c' : VOZ.includes(c.type) ? 'v' : 't'}`;
  const grupos = Map.groupBy(canaisDe(guild).sort(porPosicao), grupo); const saida = [];
  for (const l of grupos.values()) {
    const atuais = l.map((c) => c.id); const conj = new Set(atuais);
    const novos = reordenar(atuais, copia.canais.map((c) => mapa.get(c.id)).filter((id) => conj.has(id)));
    if (novos) novos.forEach((channel, position) => saida.push({ channel, position }));
  }
  return saida;
}

// ---------- criação ----------
function dadosCanal(guild, d, { nome = d.nome, pai, final, motivo }) {
  const o = { name: nome, type: d.tipo, permissionOverwrites: paraCriar(final), reason: motivo };
  if (d.tipo === C.GuildCategory) return o;
  Object.assign(o, { parent: pai ?? undefined, nsfw: d.nsfw, rateLimitPerUser: d.slow || undefined });
  if (VOZ.includes(d.tipo)) Object.assign(o, { userLimit: d.limite || undefined, bitrate: Math.min(d.bitrate ?? 64000, guild.maximumBitrate ?? 96000) });
  else Object.assign(o, { topic: d.topico ?? undefined, defaultAutoArchiveDuration: d.arquivar });
  if (FORUM.includes(d.tipo)) Object.assign(o, {
    // Emoji próprio do servidor pode não existir mais: só reaproveita emoji comum.
    availableTags: (d.tags ?? []).map((t) => ({ name: t.nome, moderated: t.moderada, emoji: t.emoji && !/^\w+$/.test(t.emoji) ? { id: null, name: t.emoji } : null })),
    defaultSortOrder: d.ordemForum ?? undefined, defaultForumLayout: d.visualForum ?? undefined });
  return o;
}
async function criarCanal(guild, o) {
  try { return await criarNaCategoria(guild, o); } catch (e) {
    // Categoria que tira algo do bot: o Discord recusa criar dentro dela com permissões diferentes. Cria fora, já com as permissões certas, e põe lá.
    if (e.code !== 50013 || !o.parent) throw e; const r = await criarNaCategoria(guild, { ...o, parent: undefined });
    try { await r.canal.setParent(o.parent, { lockPermissions: false, reason: o.reason }); return r; } catch (x) { await r.canal.delete(o.reason).catch(() => {}); throw x; }
  }
}
async function criarNaCategoria(guild, o) {
  try { return { canal: await guild.channels.create(o) }; } catch (e) {
    if (SUBSTITUTO[o.type] === undefined) throw e;
    // Anúncio, palco e fórum exigem Comunidade; sem ela, usa o tipo comum mais próximo.
    const { availableTags, defaultSortOrder, defaultForumLayout, ...resto } = o;
    if (resto.topic) resto.topic = resto.topic.slice(0, 1024);
    return { canal: await guild.channels.create({ ...resto, type: SUBSTITUTO[o.type] }), aviso: `"${o.name}" foi criado como canal comum (${e.message}).` };
  }
}

const boasVindas = (ctx, v) => Verif.mensagemBoasVindas?.(v) ?? {
  embeds: [ctx.embed('Bem-vindo! Confirme sua idade', `1. Entre no canal de voz <#${v.vozId}>.\n2. Se o Discord pedir, confirme sua idade por lá. **Nunca envie documento a este servidor.**\n3. Ao entrar, você recebe o cargo e é desconectado automaticamente.${v.acao === 'expulsar' ? `\n\nPrazo: **${v.prazo}h**. Depois disso você será removido, mas pode entrar de novo.` : ''}`)],
  components: v.limitadoId ? [linha(botao('vf:limitado', 'Continuar com acesso limitado'))] : [] };

// Troca os IDs antigos pelos novos em tudo que o bot guarda.
async function reapontar(ctx, guild, mapa) {
  if (!mapa.size) return;
  const trocar = (texto) => texto.replace(/\d{17,20}/g, (n) => mapa.get(n) ?? n);
  for (const l of ctx.db.all('SELECT modulo, valor FROM config WHERE guild = ?', guild.id)) { const n = trocar(l.valor); if (n !== l.valor) ctx.salvarCfg(guild.id, l.modulo, JSON.parse(n)); }
  for (const l of ctx.db.all('SELECT usuario, cargos FROM quarentenas WHERE guild = ?', guild.id)) { const n = trocar(l.cargos); if (n !== l.cargos) ctx.db.run('UPDATE quarentenas SET cargos = ? WHERE guild = ? AND usuario = ?', n, guild.id, l.usuario); }
  const h = ctx.historicoPermissoes(guild.id); const pilha = JSON.stringify(h.ler());
  if (trocar(pilha) !== pilha) h.salvar(JSON.parse(trocar(pilha)));
  const v = ctx.verif(guild.id);
  if (v) {
    const texto = JSON.stringify(v); const novo = JSON.parse(trocar(texto));
    if (JSON.stringify(novo) !== texto) {
      ctx.salvarVerif(guild.id, novo);
      const canal = guild.channels.cache.get(novo.textoId);
      if (canal && (novo.textoId !== v.textoId || novo.vozId !== v.vozId)) await canal.send(boasVindas(ctx, novo));
    }
  }
  ctx.bus.emit('idsTrocados', { guild, mapa });
}

/**
 * Restaura. Pode ser repetido: cada item criado é anotado na hora, e a próxima execução continua do que faltou.
 * Quem chama deve segurar ctx.comTrava. Devolve { feitos, erros, avisos }.
 */
const parando = new WeakSet(); // bots sendo desligados: nenhuma chamada nova, para nada ficar criado sem anotação
async function restaurar(ctx, guild, copia, op = {}, progresso = () => {}) {
  const motivo = cortar(`Restauração de backup${op.autor ? ` por ${op.autor}` : ''}`, 400);
  const erros = []; const feitos = { cargos: 0, canais: 0, corrigidos: 0, apagados: 0, membros: 0 }; const avisos = new Set();
  const trocas = new Map();
  const tentar = async (nome, fn) => {
    if (erros.length >= 40 || parando.has(ctx)) throw new Error('INTERROMPIDO');
    try { await fn(); return true; } catch (e) { if (e.message === 'INTERROMPIDO') throw e; erros.push(`${nome}: ${e.message}`); return false; }
  };
  const anotar = (antigo, novo, tipo) => {
    for (const x of linhagem(ctx, guild, antigo)) if (x !== novo) {
      trocas.set(x, novo);
      ctx.db.run('INSERT INTO backup_mapa VALUES (?, ?, ?, ?, 1) ON CONFLICT DO UPDATE SET novo = excluded.novo, pendente = 1', guild.id, x, novo, tipo);
    }
  };
  await garantirMembros(guild); // exceções de pessoas só são recriadas para quem está aqui
  let p = comparar(ctx, guild, copia, op); const plano = p;
  for (const a of p.avisos) avisos.add(a);
  // Achados por nome: as referências antigas do bot também passam a apontar para eles.
  if (copia.guild.id === guild.id) for (const [a, b] of p.mapa) if (a !== b && a !== copia.guild.id) trocas.set(a, b);
  try {
    await progresso('Cargos…');
    for (const { r, permissoes } of p.cargos.faltam) await tentar(`Cargo ${r.nome}`, async () => {
      const cores = guild.features?.includes('ENHANCED_ROLE_COLORS') && r.cores[1] != null ? { primaryColor: r.cores[0], secondaryColor: r.cores[1], tertiaryColor: r.cores[2] ?? undefined } : { primaryColor: r.cores[0] };
      const novo = await guild.roles.create({ name: r.nome, colors: cores, hoist: r.separado, mentionable: r.mencionavel, permissions: permissoes, reason: motivo });
      anotar(r.id, novo.id, 'cargo'); feitos.cargos++;
    });
    for (const d of p.cargos.diferentes) if (await tentar(`Cargo ${d.nome}`, () => guild.roles.cache.get(d.id).edit({ ...d.muda, reason: motivo }))) feitos.corrigidos++;
    // Depois de criar, o cargo novo está no fim da lista: a ordem é refeita.
    const mapaCargos = casar(ctx, guild, copia, op).mapa;
    const ordem = op.so && !feitos.cargos ? null : ordemCargos(ctx, guild, copia, mapaCargos, !op.replica || op.ajustar);
    if (ordem) await tentar('Ordem dos cargos', () => guild.roles.setPositions(ordem.map((role, n) => ({ role, position: n + 1 }))));

    await progresso('Canais…');
    p = comparar(ctx, guild, copia, op);
    const v = ctx.verif(guild.id);
    for (const c of [...p.canais.faltam].sort((a, b) => (b.tipo === C.GuildCategory) - (a.tipo === C.GuildCategory))) await tentar(`Canal ${c.nome}`, async () => {
      const livre = v && linhagem(ctx, guild, c.id).some((x) => [v.vozId, v.textoId].includes(x));
      const { final, avisos: av } = planejarExcecoes(ctx, guild, null, traduzir(c.excecoes.filter((e) => !op.replica || p.mapa.has(e.id)), p.mapa, meusCargos(copia, op), guild.members.me.id), { livre, nsfw: c.nsfw });
      av.forEach((x) => avisos.add(x));
      const { canal, aviso } = await criarCanal(guild, dadosCanal(guild, c, { pai: c.pai && p.mapa.get(c.pai), final, motivo }));
      if (aviso) avisos.add(aviso);
      p.mapa.set(c.id, canal.id); anotar(c.id, canal.id, 'canal'); feitos.canais++;
    });

    await progresso('Permissões e detalhes…');
    p = comparar(ctx, guild, copia, op);
    for (const d of p.canais.diferentes) {
      const canal = guild.channels.cache.get(d.id); let ok = true;
      if (Object.keys(d.muda).length) {
        const m = d.muda; const e = { reason: motivo };
        for (const [k, x] of Object.entries({ nome: 'name', topico: 'topic', slow: 'rateLimitPerUser', nsfw: 'nsfw', limite: 'userLimit', bitrate: 'bitrate', pai: 'parent' })) if (k in m) e[x] = m[k];
        ok = await tentar(`Canal ${d.nome}`, () => canal.edit(e));
      }
      const ops = op.apagar ? planejarExcecoes(ctx, guild, canal, traduzir(d.c.excecoes, p.mapa), { substituir: true }).ops : d.ops;
      for (const o of ops) ok = await tentar(`Permissões de ${d.nome}`, () => aplicarExcecao(guild, o, motivo)) && ok;
      if (ok) feitos.corrigidos++;
    }
    const pos = op.so && !feitos.canais ? [] : ordemCanais(guild, copia, p.mapa);
    if (pos.length) await tentar('Ordem dos canais', () => guild.channels.setPositions(pos));
    if (Object.keys(p.servidor).length) await tentar('Configurações do servidor', async () => { await guild.edit({ ...p.servidor, reason: motivo }); feitos.corrigidos++; });
  } catch (e) { if (e.message !== 'INTERROMPIDO') erros.push(e.message); else erros.push(parando.has(ctx) ? 'O bot foi desligado no meio. Rode de novo para continuar.' : 'Parei por excesso de erros. Rode de novo para continuar.'); }
  // Mesmo com falha parcial, o que já foi recriado precisa ser reconhecido pelos outros módulos.
  await reapontar(ctx, guild, trocas).catch((e) => erros.push(`Referências do bot: ${e.message}`));

  const parou = erros.length >= 40;
  if (op.membros && !parou) {
    await progresso('Cargos dos membros…');
    // Só cargos recriados: devolver os demais daria de volta cargos que a staff tirou depois da cópia.
    const { mapa } = casar(ctx, guild, copia, op);
    const novos = new Map(copia.cargos.filter((r) => mapa.has(r.id) && (!op.so || linhagem(ctx, guild, r.id).some((x) => op.so.cargos.has(x)))
      && ctx.db.get('SELECT 1 AS x FROM backup_mapa WHERE guild = ? AND novo = ? AND pendente = 1', guild.id, mapa.get(r.id))).map((r) => [r.id, mapa.get(r.id)]));
    if (novos.size) {
      if (!await garantirMembros(guild)) avisos.add(SEM_MEMBROS);
      let n = 0; const errosAntes = erros.length;
      for (const [id, cargos] of Object.entries(copia.membros)) {
        const m = guild.members.cache.get(id);
        if (!m || op.semMembros?.has(id) || ctx.emQuarentena(guild.id, id)) continue;
        const dar = cargos.map((x) => novos.get(x)).filter((x) => x && !m.roles.cache.has(x) && guild.roles.cache.get(x)?.editable);
        if (!dar.length) continue;
        if (!await tentar(`Cargos de ${m.user?.tag ?? id}`, () => m.roles.add(dar, motivo)).catch(() => false)) { if (erros.length >= 40) break; continue; }
        feitos.membros++;
        if (++n % 25 === 0) await progresso(`Cargos dos membros… ${n}`);
      }
      if (erros.length === errosAntes && !avisos.has(SEM_MEMBROS)) for (const novo of novos.values()) ctx.db.run('UPDATE backup_mapa SET pendente = 0 WHERE guild = ? AND novo = ?', guild.id, novo);
    }
  }
  if (op.apagar && !op.so && !erros.length) {
    await progresso('Apagando o que sobra…');
    // Só o que apareceu na prévia, e que continua sobrando.
    const vistos = new Set([...plano.canais.sobram, ...plano.cargos.sobram].map((x) => x.id));
    const f = comparar(ctx, guild, copia, op);
    for (const x of [...f.canais.sobram, ...f.cargos.sobram]) if (vistos.has(x.id) && (!op.sobras || op.sobras.has(x.id))) if (await tentar(`Apagar ${x.name}`, () => x.delete(motivo)).catch(() => false)) feitos.apagados++;
  } else if (op.apagar && erros.length) avisos.add('Não apaguei o que sobra porque houve falhas.');
  return { feitos, erros, avisos: [...avisos], mapa: casar(ctx, guild, copia, op).mapa };
}
async function garantirMembros(guild) {
  if (guild.members.cache.size >= guild.memberCount) return true;
  try { await guild.members.fetch(); return true; } catch { return false; }
}

// ---------- guardar ----------
const sha = (x) => createHash('sha1').update(JSON.stringify(x)).digest('hex');
const LISTA = 'id, guild, criado_em, origem, autor, nome, protegido, canais, cargos, pessoas';
const obter = (ctx, gid, id) => ctx.db.get(`SELECT ${LISTA} FROM backup_copias WHERE guild = ? AND id = ?`, gid, Number(id) || 0);
const listarCopias = (ctx, gid) => ctx.db.all(`SELECT ${LISTA} FROM backup_copias WHERE guild = ? ORDER BY criado_em DESC, id DESC LIMIT 100`, gid);
function abrirCopia(ctx, gid, id) {
  const l = ctx.db.get('SELECT dados FROM backup_copias WHERE guild = ? AND id = ?', gid, Number(id) || 0);
  if (!l) throw new Error('Esse backup não existe mais.');
  return JSON.parse(gunzipSync(l.dados).toString('utf8'));
}
function gravarCopia(ctx, gid, copia, { origem, autor = null, nome = null }) {
  const n = ctx.db.run('INSERT INTO backup_copias (guild, criado_em, origem, autor, nome, protegido, hash, hash_membros, canais, cargos, pessoas, dados) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)',
    gid, ctx.agora(), origem, autor, nome, sha([copia.cargos, copia.canais, copia.servidor, copia.verif]), sha(copia.membros), copia.canais.length, copia.cargos.length, Object.keys(copia.membros).length, gzipSync(JSON.stringify(copia)));
  return Number(n.lastInsertRowid);
}
function rodizio(ctx, gid) {
  const g = ctx.cfg(gid, 'backup');
  const max = { diario: g.manter, mudanca: g.manterMudancas, manual: 25, seguranca: 5, importado: 3 };
  for (const [origem, n] of Object.entries(max)) ctx.db.run('DELETE FROM backup_copias WHERE guild = ? AND protegido = 0 AND origem = ? AND id NOT IN (SELECT id FROM backup_copias WHERE guild = ? AND origem = ? AND protegido = 0 ORDER BY id DESC LIMIT ?)', gid, origem, gid, origem, n);
  // Proteção automática (1) também tem limite; a feita à mão (2) não.
  ctx.db.run('UPDATE backup_copias SET protegido = 0 WHERE guild = ? AND protegido = 1 AND id NOT IN (SELECT id FROM backup_copias WHERE guild = ? AND protegido = 1 ORDER BY id DESC LIMIT 5)', gid, gid);
}
async function salvarCopia(ctx, guild, { origem = 'manual', autor, nome } = {}) {
  const g = ctx.cfg(guild.id, 'backup');
  const completo = g.membros ? await garantirMembros(guild) : false;
  const copia = capturar(guild, { membros: g.membros, completo, verif: ctx.verif(guild.id), agora: ctx.agora() });
  const automatico = ['diario', 'mudanca'].includes(origem);
  const ultima = ctx.db.get("SELECT id, hash, hash_membros, canais, cargos FROM backup_copias WHERE guild = ? AND origem NOT IN ('importado', 'seguranca') ORDER BY id DESC LIMIT 1", guild.id);
  if (automatico && ultima && ultima.hash === sha([copia.cargos, copia.canais, copia.servidor, copia.verif]) && (origem === 'mudanca' || ultima.hash_membros === sha(copia.membros))) return { mudou: false, id: ultima.id, copia };
  const id = gravarCopia(ctx, guild.id, copia, { origem, autor, nome });
  const sumiu = (antes, hoje) => antes - hoje >= 5 && hoje < antes * 0.7;
  if (automatico && ultima && (sumiu(ultima.canais, copia.canais.length) || sumiu(ultima.cargos, copia.cargos.length))) {
    ctx.db.run('UPDATE backup_copias SET protegido = MAX(protegido, 1) WHERE id = ?', ultima.id);
    await ctx.alertar(guild, 'Muita coisa sumiu desde o último backup', `Canais: ${ultima.canais} → ${copia.canais.length}. Cargos: ${ultima.cargos} → ${copia.cargos.length}.\nProtegi o backup #${ultima.id}, de antes, para ele não ser apagado no rodízio. O dono pode usar \`/backup restaurar\`.`, 'grave');
  }
  rodizio(ctx, guild.id);
  return { mudou: true, id, copia };
}

// ---------- telas ----------
const sessoes = new Map();
const nova = (dados) => {
  for (const [k, s] of sessoes) if (s.ate < Date.now() || sessoes.size > 200) sessoes.delete(k);
  const id = randomBytes(6).toString('hex'); sessoes.set(id, { ...dados, ate: Date.now() + 30 * MIN }); return id;
};
const resumo = (l) => `**#${l.id}**${l.nome ? ` ${l.nome}` : ''} · ${quando(l.criado_em)} · ${ORIGENS[l.origem] ?? l.origem}${l.protegido ? ' 🔒' : ''} · ${l.canais} canais, ${l.cargos} cargos, ${l.pessoas} membros`;
function telaLista(ctx, gid, aviso) {
  const l = listarCopias(ctx, gid);
  return { content: '', embeds: [ctx.embed('Backups', `${aviso ? `${aviso}\n\n` : ''}${l.slice(0, 20).map(resumo).join('\n') || 'Nenhum ainda. Use `/backup criar`.'}\n\n🔒 não sai no rodízio. Mensagens, emojis e ícones não entram no backup.`)],
    components: [...(l.length ? [linha(new StringSelectMenuBuilder().setCustomId('bk:ver').setPlaceholder('Abrir um backup').addOptions(l.slice(0, 25).map((x) => ({ value: String(x.id), label: cortar(`#${x.id} ${x.nome ?? ORIGENS[x.origem] ?? ''}`, 100), description: `${new Date(x.criado_em).toISOString().slice(0, 16).replace('T', ' ')} UTC · ${x.canais} canais` }))))] : []),
      linha(botao('bk:criar', 'Criar agora', ButtonStyle.Success))] };
}
const telaCopia = (ctx, l) => ({ content: '', embeds: [ctx.embed('Backup', resumo(l))], components: [linha(
  botao(`bk:rest:${l.id}`, 'Comparar e restaurar', ButtonStyle.Primary), botao(`bk:baixar:${l.id}`, 'Baixar'), botao(`bk:prot:${l.id}`, l.protegido ? 'Tirar proteção' : 'Proteger'), botao(`bk:apagar:${l.id}`, 'Apagar', ButtonStyle.Danger), botao('bk:lista', 'Voltar'))] });

function telaRestaurar(ctx, guild, sid, aviso) {
  const s = sessoes.get(sid); const copia = abrirCopia(ctx, guild.id, s.copia); const p = comparar(ctx, guild, copia, s.op);
  s.op.sobras = new Set([...p.canais.sobram, ...p.cargos.sobram].map((x) => x.id));
  const l = [];
  if (aviso) l.push(aviso, '');
  if (s.importado) l.push(`📥 Arquivo de **${copia.guild.nome}**. Itens com o mesmo nome são tratados como os mesmos.`, '');
  const bloco = (t, lista, fn) => { if (lista.length) l.push(`**${t} (${lista.length}):** ${cortar(listar(lista, fn), 500)}`); };
  bloco('➕ Cargos a recriar', p.cargos.faltam, (x) => x.r.nome);
  bloco('➕ Canais a recriar', p.canais.faltam, (x) => x.nome);
  bloco('✏️ Cargos a corrigir', p.cargos.diferentes, (x) => `${x.nome} (${x.nomes.join(', ')})`);
  bloco('✏️ Canais a corrigir', p.canais.diferentes, (x) => `${x.nome} (${x.nomes.join(', ') || 'exceções a mais'})`);
  if (p.cargos.ordem) l.push('✏️ A ordem dos cargos será refeita.');
  if (Object.keys(p.servidor).length) l.push(`✏️ Configurações do servidor: ${Object.keys(p.servidor).length} diferentes.`);
  const nada = !l.some((x) => /^(\*\*➕|\*\*✏️|✏️)/.test(x));
  const sobras = [...p.canais.sobram, ...p.cargos.sobram]; const extras = p.canais.excecoesExtras ?? 0;
  if (sobras.length || extras) l.push('', `${s.op.apagar ? '🗑️ **SERÁ APAGADO, SEM VOLTA** (canais perdem as mensagens)' : '**Sobra, e não será tocado**'}: ${cortar(listar(sobras, (x) => `${x.name}`, 25), 700) || 'nenhum canal ou cargo'}${extras ? ` · ${extras} exceções de permissão a mais` : ''}`);
  if (p.perigo.length) l.push('', `🚨 **Cargos que ganham permissões perigosas:** ${cortar(listar(p.perigo, (x) => `${x.nome} (${x.perms.join(', ')})`), 700)}`);
  if (p.removidasAdmin.length) l.push(`🔒 **Sem Administrador** (ligue no botão se quiser conceder): ${cortar(listar(p.removidasAdmin, (x) => x), 300)}`);
  if (!copia.membrosCompleto && s.op.membros) p.avisos.add('A lista de membros desta cópia pode estar incompleta.');
  for (const a of p.avisos) l.push(`⚠️ ${a}`);
  if (nada) l.push('', '✅ Nada falta e nada está diferente.');
  l.push('', 'Mensagens apagadas não voltam. Antes de começar, guardo uma cópia do estado atual.');
  const alt = (k, nome, perigo) => botao(`bk:op:${sid}:${k}`, `${nome}: ${s.op[k] ? 'sim' : 'não'}`, s.op[k] ? (perigo ? ButtonStyle.Danger : ButtonStyle.Primary) : ButtonStyle.Secondary);
  return { content: '', embeds: [ctx.embed(`Restaurar backup #${s.copia} (nada foi alterado)`, l.join('\n'), s.op.apagar ? 'grave' : 'aviso')], components: [
    linha(alt('membros', 'Devolver cargos recriados aos membros'), alt('admin', 'Conceder Administrador', true), alt('apagar', 'Apagar o que sobra', true)),
    linha(botao(`bk:vai:${sid}`, s.op.apagar ? 'Restaurar e apagar sobras' : 'Restaurar', s.op.apagar ? ButtonStyle.Danger : ButtonStyle.Success, nada && !s.op.apagar), botao('bk:lista', 'Cancelar'))] };
}
const aberto = (ctx, i) => { if (ctx.fechado?.(i.guildId)) throw new Error('O servidor está fechado, com os canais escondidos. Use `/servidor reabrir` antes.'); };
async function abrirRestauracao(ctx, i, id) {
  const l = obter(ctx, i.guildId, id);
  if (!l) throw new Error('Esse backup não existe mais.');
  await garantirMembros(i.guild);
  const importado = l.origem === 'importado';
  return telaRestaurar(ctx, i.guild, nova({ autor: i.user.id, guild: i.guildId, copia: l.id, importado, op: { membros: !importado, admin: !importado, apagar: false } }));
}
const relatorio = (r) => [
  `Recriados: ${r.feitos.cargos} cargos e ${r.feitos.canais} canais. Corrigidos: ${r.feitos.corrigidos}. Membros com cargos devolvidos: ${r.feitos.membros}.${r.feitos.apagados ? ` Apagados: ${r.feitos.apagados}.` : ''}`,
  ...r.avisos.map((a) => `⚠️ ${a}`), ...(r.erros.length ? ['', `**${r.erros.length} falhas** (rode de novo para continuar do que faltou):`, ...r.erros.slice(0, 15).map((e) => `• ${cortar(e, 180)}`)] : [])].join('\n');
function arquivo(ctx, guild, id) {
  const copia = abrirCopia(ctx, guild.id, id); let dados = Buffer.from(JSON.stringify(copia)); let nome = `backup-${guild.id}-${id}.json`;
  if (dados.length > TAMANHO_MAX) { dados = gzipSync(dados); nome += '.gz'; }
  if (dados.length > TAMANHO_MAX) throw new Error('O backup passou de 8 MB. Desligue "Guardar cargos dos membros" e crie outro.');
  return { content: '⚠️ O arquivo mostra a estrutura inteira do servidor e os cargos de cada pessoa. Guarde em lugar seguro.', embeds: [], components: [], files: [new AttachmentBuilder(dados, { name: nome })] };
}
const soDono = (i) => { if (i.user.id !== i.guild.ownerId) throw new Error('Só o dono do servidor pode fazer isso.'); };
async function apagar(ctx, i, id) {
  const l = obter(ctx, i.guildId, id); if (!l) throw new Error('Esse backup não existe mais.');
  return { content: '', embeds: [ctx.embed('Apagar backup?', `${resumo(l)}\n\nIsso não pode ser desfeito.`, 'grave')], components: [linha(botao(`bk:apagar2:${l.id}`, 'Apagar de vez', ButtonStyle.Danger), botao('bk:lista', 'Cancelar'))] };
}

// ---------- replicar: exportar este servidor e montar outro igual ----------
const EXPIRA_BOT = 30 * DIA;
const PROIBIDAS = /token|segredo|senha|secret|apelacao|contestacao|painel|convitesPermitidos|confianca|idsProibidos|pessoas|^excecoes$/i; // nunca saem nem entram em arquivo
const limparTexto = (t) => t.replace(/https?:\/\/\S*discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/\S*/gi, '[link removido]')
  .replace(/(?:https?:\/\/)?(?:www\.)?(?:discord(?:app)?\.com\/invite|discord\.gg|dsc\.gg|discord\.me)\/\S*/gi, '[convite removido]')
  .replace(/[\w-]{23,30}\.[\w-]{6}\.[\w-]{27,45}/g, '[removido]').replace(/<@!?\d{17,20}>/g, '');
const andarTextos = (x, fn) => (typeof x === 'string' ? fn(x) : Array.isArray(x) ? x.map((y) => andarTextos(y, fn)) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, y]) => [k, andarTextos(y, fn)])) : x);
// Tira valores que citam IDs desconhecidos: são pessoas, mensagens ou coisas que não vão no arquivo.
function podar(x, conhece) {
  if (typeof x === 'string') return (x.match(/\d{17,20}/g) ?? []).every(conhece) ? x : undefined;
  if (Array.isArray(x)) return x.map((y) => podar(y, conhece)).filter((y) => y !== undefined);
  if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, y]) => [k, podar(y, conhece)]).filter(([k, y]) => y !== undefined && !/\d{17,20}/.test(k)));
  return x;
}

async function exportar(ctx, guild) {
  if (ctx.fechado?.(guild.id)) throw new Error('O servidor está fechado, e a cópia sairia com os canais escondidos. Use /servidor reabrir antes.');
  const eu = guild.members.me; const copia = capturar(guild, { membros: false, verif: ctx.verif(guild.id), agora: ctx.agora() });
  const cargoDoBot = new Map(copia.cargos.filter((r) => r.bot).map((r) => [r.bot, r.id])); const v = ctx.verif(guild.id); let pessoas = 0;
  for (const c of copia.canais) {
    const l = new Map();
    for (const e of c.excecoes) {
      const id = e.tipo === OverwriteType.Role ? e.id : cargoDoBot.get(e.id); // exceção de bot vira exceção do cargo dele; a de pessoa não sai daqui
      if (!id) { pessoas++; continue; }
      const a = l.get(id); const permitir = BigInt(e.permitir) | BigInt(a?.permitir ?? 0);
      l.set(id, { id, tipo: OverwriteType.Role, nome: guild.roles.cache.get(id)?.name ?? null, permitir: String(permitir), negar: String((BigInt(e.negar) | BigInt(a?.negar ?? 0)) & ~permitir) });
    }
    c.excecoes = [...l.values()];
  }
  const ids = new Set([...copia.cargos, ...copia.canais].map((x) => x.id)); const conhece = (id) => ids.has(id); const config = {};
  for (const l of ctx.db.all('SELECT modulo, valor FROM config WHERE guild = ?', guild.id)) if (l.modulo !== 'arquivo') config[l.modulo] = podar(Object.fromEntries(Object.entries(JSON.parse(l.valor)).filter(([k]) => !PROIBIDAS.test(k))), conhece);
  const regras = eu.permissions.has(P.ManageGuild) ? await guild.autoModerationRules?.fetch().catch(() => null) : null;
  copia.formato = 'bot-replica';
  copia.replica = {
    meuBot: ctx.client.user.id, origem: guild.id, icone: guild.icon ?? null, config,
    emojis: [...guild.emojis?.cache.values() ?? []].filter((e) => !e.managed).map((e) => ({ id: e.id, nome: e.name, animado: Boolean(e.animated) })),
    figurinhas: [...guild.stickers?.cache.values() ?? []].filter((f) => f.format !== 3).map((f) => ({ id: f.id, nome: f.name, descricao: f.description ?? '', tags: f.tags ?? '', gif: f.format === 4 })),
    automod: [...regras?.values() ?? []].map((r) => ({ nome: r.name, evento: r.eventType, gatilho: r.triggerType, ligada: r.enabled, meta: { ...r.triggerMetadata }, acoes: r.actions.map((a) => ({ tipo: a.type, canal: a.metadata.channelId ?? null, segundos: a.metadata.durationSeconds ?? null, texto: a.metadata.customMessage ?? null })), cargos: [...r.exemptRoles.keys()], canais: [...r.exemptChannels.keys()] })),
    verif: v?.ativo ? { prazo: v.prazo, acao: v.acao, everyone: Boolean(v.backup?.everyone), cargos: (v.backup?.cargos ?? []).filter(conhece), canais: (v.backup?.canais ?? []).filter(conhece) } : null,
  };
  return { copia: andarTextos(copia, limparTexto), pessoas };
}

// O arquivo pode ter vindo de qualquer um: só entram campos conhecidos, com tipo e tamanho certos.
function validarReplica(o, destino) {
  const falha = (m) => { throw new Error(`Arquivo inválido: ${m}.`); };
  if (!o || typeof o !== 'object' || !['bot-replica', 'bot-backup'].includes(o.formato)) falha('não foi exportado por este bot');
  const c = validarCopia({ ...o, formato: 'bot-backup', membros: {} });
  for (const x of c.canais) x.excecoes = x.excecoes.filter((e) => e.tipo === OverwriteType.Role);
  for (const [cat, l] of Map.groupBy(c.canais.filter((x) => x.pai), (x) => x.pai)) if (l.length > 50) falha(`a categoria "${c.canais.find((x) => x.id === cat).nome}" tem mais de 50 canais`);
  const r = o.replica && typeof o.replica === 'object' ? o.replica : {}; const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
  const vetor = (x, n) => (Array.isArray(x) ? x.slice(0, n) : []); const id = (x) => typeof x === 'string' && /^\d{17,20}$/.test(x);
  const texto = (x, n) => (typeof x === 'string' ? limparTexto(x).slice(0, n) : ''); const int = (x, a, b) => (Number.isInteger(x) && x >= a && x <= b ? x : null); const textos = (x, n, t) => vetor(x, n).filter((y) => typeof y === 'string' && y && y.length <= t);
  const automod = vetor(r.automod, 10).map(obj).filter((a) => a.nome && [1, 2].includes(a.evento) && [1, 3, 4, 5, 6].includes(a.gatilho)).map((a) => {
    const m = obj(a.meta); const palavra = [1, 6].includes(a.gatilho); const meta = {};
    if (palavra) { meta.keywordFilter = textos(m.keywordFilter, 1000, 60); meta.regexPatterns = textos(m.regexPatterns, 10, 260); }
    if (palavra || a.gatilho === 4) meta.allowList = textos(m.allowList, a.gatilho === 4 ? 1000 : 100, 60);
    if (a.gatilho === 4) meta.presets = vetor(m.presets, 3).filter((x) => [1, 2, 3].includes(x));
    if (a.gatilho === 5) { meta.mentionTotalLimit = int(m.mentionTotalLimit, 1, 50) ?? 20; meta.mentionRaidProtectionEnabled = m.mentionRaidProtectionEnabled === true; }
    return { nome: texto(a.nome, 100), evento: a.evento, gatilho: a.gatilho, ligada: a.ligada === true, meta, cargos: vetor(a.cargos, 20).filter(id), canais: vetor(a.canais, 50).filter(id),
      acoes: vetor(a.acoes, 5).map(obj).filter((x) => [1, 2, 3, 4].includes(x.tipo)).map((x) => ({ tipo: x.tipo, canal: id(x.canal) ? x.canal : null, segundos: int(x.segundos, 1, 2419200), texto: texto(x.texto, 150) || null })) };
  });
  const config = {};
  for (const [mod, val] of Object.entries(obj(r.config))) if (/^[a-z0-9_-]{1,40}$/i.test(mod) && mod !== 'arquivo' && JSON.stringify(val).length < 300_000) config[mod] = andarTextos(Object.fromEntries(Object.entries(obj(val)).filter(([k]) => !PROIBIDAS.test(k) && k !== '__proto__')), limparTexto);
  const v = obj(r.verif);
  c.membrosCompleto = false;
  c.replica = {
    meuBot: id(r.meuBot) ? r.meuBot : null, origem: c.guild.id, icone: /^(a_)?[0-9a-f]{32}$/.test(r.icone) ? r.icone : null, config, automod,
    emojis: vetor(r.emojis, 500).map(obj).filter((e) => id(e.id) && /^\w{2,32}$/.test(e.nome)).map((e) => ({ id: e.id, nome: e.nome, animado: e.animado === true })),
    figurinhas: vetor(r.figurinhas, 60).map(obj).filter((f) => id(f.id) && typeof f.nome === 'string' && f.nome.length >= 2 && f.nome.length <= 30).map((f) => ({ id: f.id, nome: f.nome, descricao: texto(f.descricao, 100), tags: texto(f.tags, 200) || '⭐', gif: f.gif === true })),
    verif: r.verif ? { prazo: int(v.prazo, 1, 720) ?? 48, acao: ['expulsar', 'lembrar', 'nada'].includes(v.acao) ? v.acao : 'lembrar', everyone: v.everyone === true, cargos: vetor(v.cargos, 250).filter(id), canais: vetor(v.canais, 500).filter(id) } : null,
  };
  if (!c.replica.verif) c.verif = null;
  return isolar(c, destino, true);
}

// Configuração vinda do arquivo: cada valor passa pelo mesmo tipo e limite do /config.
function limparConfig(ctx, guild, mod, bruto, mapa, manter) {
  const novo = {}; const hoje = ctx.cfg(guild.id, mod.nome); const padrao = mod.padrao ?? {};
  const alvo = (x, cache) => { const y = typeof x === 'string' ? mapa.get(x) : null; return y && y !== guild.id && cache.has(y) ? y : null; };
  const canais = guild.channels.cache; const cargos = guild.roles.cache; const extra = mod.validarCfg?.(bruto) ?? {};
  for (const [k, v] of Object.entries(bruto)) {
    if (PROIBIDAS.test(k) || !Object.hasOwn(padrao, k)) continue;
    const c = mod.campos?.find((x) => x.chave === k); let r;
    const um = (cache) => { if (manter && hoje[k] && cache.has(hoje[k])) return; const y = alvo(v, cache); if (y) r = y; };
    const lista = (n, t) => Array.isArray(v) && v.length <= n && v.every((x) => typeof x === 'string' && x.length <= t);
    if (Object.hasOwn(extra, k)) r = extra[k];
    else if (c?.tipo === 'canal' || (!c && typeof v === 'string' && canais.has(mapa.get(v)))) um(canais);
    else if (c?.tipo === 'cargo' || (!c && typeof v === 'string' && cargos.has(mapa.get(v)))) um(cargos);
    else if (['canais', 'cargos'].includes(c?.tipo)) { if (lista(500, 20)) { const cache = c.tipo === 'canais' ? canais : cargos; r = [...new Set([...(manter ? hoje[k] ?? [] : []), ...v.map((x) => alvo(x, cache)).filter(Boolean)])]; } }
    else if (c?.tipo === 'numero') { if (Number.isFinite(v) && v >= c.min && v <= c.max) r = v; }
    else if (c?.tipo === 'opcao') { if (c.opcoes.some(([x]) => x === v)) r = v; }
    else if (c?.tipo === 'texto') { if (typeof v === 'string' && v.length <= (c.max ?? 4000) && !c.validar?.(v)) r = v; }
    else if (c?.tipo === 'lista' || (!c && Array.isArray(padrao[k]))) { if (lista(500, 1000)) r = podar(v, () => false); }
    else if (typeof v === 'boolean' && [true, false, null].includes(padrao[k])) r = v;
    if (r !== undefined) novo[k] = r;
  }
  return novo;
}
function aplicarConfig(ctx, guild, copia, mapa, manter) {
  let n = 0;
  for (const [nome, bruto] of Object.entries(copia.replica?.config ?? {})) {
    const mod = ctx.modulos.get(nome); if (!mod || nome === 'arquivo') continue;
    const novo = limparConfig(ctx, guild, mod, bruto, mapa, manter); if (Object.keys(novo).length) { ctx.salvarCfg(guild.id, nome, novo); n++; }
  }
  return n;
}

async function montarVerificacao(ctx, guild, copia, mapa) {
  const v = copia.verif; const x = copia.replica?.verif;
  if (!v?.ativo || !x || ctx.verif(guild.id)) return null;
  const id = (k) => (v[k] ? mapa.get(v[k]) : null); const todos = guild.roles.everyone;
  const voz = guild.channels.cache.get(id('vozId')); const texto = guild.channels.cache.get(id('textoId')); const cargo = guild.roles.cache.get(id('verificadoId'));
  const falta = !voz || !texto || !cargo ? 'faltou um canal ou cargo' : voz.type !== C.GuildVoice || !voz.nsfw ? 'o canal de voz não ficou +18' : !cargo.editable ? 'o cargo verificado está acima do meu'
    : cargo.permissions.any(BITS_PERIGO) ? 'o cargo verificado tem permissões de administração' : !cargo.permissions.has(P.ViewChannel) ? 'o cargo verificado não vê os canais' : todos.permissions.has(P.ViewChannel) ? '@everyone ainda vê os canais'
      : !voz.permissionsFor(todos)?.has([P.ViewChannel, P.Connect]) || !texto.permissionsFor(todos)?.has(P.ViewChannel) ? '@everyone não alcança os canais de verificação' : !guild.members.me.permissions.has([P.ManageRoles, P.MoveMembers]) ? 'faltam "Gerenciar cargos" e "Mover membros" no meu cargo' : null;
  if (falta) return `A verificação +18 ficou **desligada**: ${falta}. Rode \`/verificacao configurar\`.`;
  const varios = (l, cache) => l.map((y) => mapa.get(y)).filter((y) => cache.has(y));
  const limitado = guild.roles.cache.has(id('limitadoId')) ? id('limitadoId') : undefined;
  const estado = { criadoEm: ctx.agora(), prazo: x.prazo, acao: x.acao, lembrados: [], backup: { everyone: x.everyone, cargos: varios(x.cargos, guild.roles.cache), canais: varios(x.canais, guild.channels.cache) }, verificadoId: cargo.id, vozId: voz.id, textoId: texto.id, ...(limitado ? { limitadoId: limitado } : {}), ...(guild.roles.cache.has(id('botsId')) ? { botsId: id('botsId') } : {}), ativo: true };
  await texto.send(boasVindas(ctx, estado));
  ctx.salvarVerif(guild.id, estado);
  return null;
}

async function baixarImagem(url, max) {
  const r = await fetch(url, { signal: AbortSignal.timeout(20_000), redirect: 'error' });
  if (!r.ok) throw new Error('a imagem não existe mais na origem');
  if (Number(r.headers.get('content-length') ?? 0) > max || !/^image\//.test(r.headers.get('content-type') ?? '')) throw new Error('imagem grande demais ou inválida');
  const b = Buffer.from(await r.arrayBuffer()); if (b.length > max) throw new Error('imagem grande demais'); return b;
}
async function montarExtras(ctx, guild, copia, mapa, op, motivo, dizer) {
  const x = copia.replica; const avisos = []; const feitos = [];
  const tentar = async (nome, fn) => { try { await fn(); return 1; } catch (e) { avisos.push(`${nome}: ${e.message}`); return 0; } };
  // As URLs são montadas aqui, só com IDs conferidos: o arquivo nunca escolhe um endereço.
  if (op.icone && x.icone) await tentar('Ícone', async () => { await guild.edit({ icon: await baixarImagem(`https://cdn.discordapp.com/icons/${x.origem}/${x.icone}.png?size=512`, 8e6), reason: motivo }); });
  const eu = guild.members.me; const nivel = Math.min(guild.premiumTier ?? 0, 3);
  if ((op.emojis && x.emojis.length) || (op.figurinhas && x.figurinhas.length)) {
    if (!eu.permissions.has(P.CreateGuildExpressions) && !eu.permissions.has(P.ManageGuildExpressions)) avisos.push('Não criei emojis e figurinhas: falta "Criar expressões" no meu cargo.');
    else {
      const cota = [50, 100, 150, 250][nivel]; let n = 0; let sobrou = 0;
      if (op.emojis) for (const e of x.emojis) {
        const atuais = [...guild.emojis.cache.values()]; if (atuais.some((y) => y.name === e.nome)) continue;
        if (atuais.filter((y) => Boolean(y.animated) === e.animado).length >= cota) { sobrou++; continue; }
        n += await tentar(`Emoji ${e.nome}`, async () => guild.emojis.create({ name: e.nome, attachment: await baixarImagem(`https://cdn.discordapp.com/emojis/${e.id}.${e.animado ? 'gif' : 'png'}`, 262144), reason: motivo })); if (n % 10 === 0) await dizer(`Emojis… ${n}`);
      }
      if (n) feitos.push(`${n} emojis`); if (sobrou) avisos.push(`${sobrou} emojis não couberam (limite de ${cota}).`);
      let f = 0; const cotaF = [5, 15, 30, 60][nivel];
      if (op.figurinhas) for (const s of x.figurinhas) {
        if (guild.stickers.cache.some((y) => y.name === s.nome)) continue; if (guild.stickers.cache.size >= cotaF) { avisos.push(`Nem todas as figurinhas couberam (limite de ${cotaF}).`); break; }
        f += await tentar(`Figurinha ${s.nome}`, async () => guild.stickers.create({ name: s.nome, description: s.descricao, tags: s.tags, reason: motivo, file: new AttachmentBuilder(await baixarImagem(s.gif ? `https://media.discordapp.net/stickers/${s.id}.gif` : `https://cdn.discordapp.com/stickers/${s.id}.png`, 524288), { name: s.gif ? 'f.gif' : 'f.png' }) }));
      }
      if (f) feitos.push(`${f} figurinhas`);
    }
  }
  if (op.automod && x.automod.length) {
    const atuais = eu.permissions.has(P.ManageGuild) ? await guild.autoModerationRules.fetch().catch(() => null) : null;
    if (!atuais) avisos.push('Não criei as regras do AutoMod: falta "Gerenciar servidor" no meu cargo.');
    else { let n = 0; for (const r of x.automod) {
      if (atuais.some((y) => y.name === r.nome)) continue;
      const actions = r.acoes.map((a) => ({ type: a.tipo, metadata: a.tipo === 2 ? { channel: mapa.get(a.canal) } : a.tipo === 3 ? { durationSeconds: a.segundos ?? 60 } : a.tipo === 1 && a.texto ? { customMessage: a.texto } : {} })).filter((a) => a.type !== 2 || guild.channels.cache.has(a.metadata.channel));
      if (!actions.length) { avisos.push(`AutoMod "${r.nome}": sem ação que dê para copiar.`); continue; }
      n += await tentar(`AutoMod "${r.nome}"`, () => guild.autoModerationRules.create({ name: r.nome, eventType: r.evento, triggerType: r.gatilho, triggerMetadata: r.meta, actions, enabled: r.ligada, exemptRoles: r.cargos.map((y) => mapa.get(y)).filter((y) => guild.roles.cache.has(y)), exemptChannels: r.canais.map((y) => mapa.get(y)).filter((y) => guild.channels.cache.has(y)), reason: motivo }));
    } if (n) feitos.push(`${n} regras do AutoMod`); }
  }
  return { avisos, feitos };
}

// Bots que faltam: um bot não consegue adicionar outro, então o dono recebe o link e as exceções ficam guardadas até ele entrar.
async function anotarBots(ctx, guild, copia, mapa) {
  const l = [];
  for (const r of copia.cargos.filter((x) => x.bot && x.bot !== copia.replica.meuBot && x.bot !== ctx.client.user.id).slice(0, 50)) {
    if (guild.roles.cache.some((x) => x.tags?.botId === r.bot) || guild.members.cache.has(r.bot)) continue;
    const u = await ctx.client.users.fetch(r.bot).catch(() => null);
    if (!u?.bot) { l.push(`• ${r.nome}: não confirmei que \`${r.bot}\` é um bot, então não dou link.`); continue; }
    const exc = copia.canais.map((c) => [mapa.get(c.id), c.excecoes.find((e) => e.id === r.id)]).filter(([c, e]) => c && e).map(([canal, e]) => ({ canal, permitir: e.permitir, negar: e.negar }));
    ctx.db.run('INSERT INTO backup_bots VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET excecoes = excluded.excecoes, expira = excluded.expira', guild.id, r.bot, JSON.stringify(exc), ctx.agora() + EXPIRA_BOT);
    const perigo = nomesPerigo(r.permissoes);
    l.push(`• [${u.username}](https://discord.com/oauth2/authorize?client_id=${r.bot}&permissions=${r.permissoes}&scope=bot+applications.commands) · ${exc.length} canais com regra própria${perigo.length ? ` · 🚨 pede ${perigo.join(', ')}` : ''}`);
  }
  return l;
}
const aplicandoBots = new Set();
async function botChegou(ctx, guild, botId) {
  const k = `${guild.id}:${botId}`; if (aplicandoBots.has(k)) return;
  const l = ctx.db.get('SELECT excecoes FROM backup_bots WHERE guild = ? AND bot = ? AND expira > ?', guild.id, botId, ctx.agora()); if (!l) return;
  const cargo = guild.roles.cache.find((r) => r.tags?.botId === botId); if (!cargo) return; // o cargo chega em outro evento
  aplicandoBots.add(k);
  try {
    let n = 0; const erros = [];
    for (const e of JSON.parse(l.excecoes)) {
      const c = guild.channels.cache.get(criarResolvedor(ctx, guild)(e.canal, guild.channels.cache)); if (!c) continue;
      for (const o of planejarExcecoes(ctx, guild, c, [{ id: cargo.id, tipo: OverwriteType.Role, permitir: BigInt(e.permitir), negar: BigInt(e.negar) }], { substituir: false }).ops) try { await aplicarExcecao(guild, o, 'Réplica: regras do bot que acabou de entrar'); n++; } catch (x) { erros.push(`${c.name}: ${x.message}`); }
    }
    ctx.db.run('DELETE FROM backup_bots WHERE guild = ? AND bot = ?', guild.id, botId);
    await ctx.log(guild, 'Bot da réplica entrou', `<@${botId}> recebeu as regras que tinha no servidor de origem: ${n} mudanças.${erros.length ? `\n⚠️ ${cortar(erros.join('; '), 1500)}` : ''}`, erros.length ? 'aviso' : 'ok');
  } finally { aplicandoBots.delete(k); }
}

// O que "Substituir tudo" apaga. Quarentena fica: apagá-la soltaria quem está nela.
function listaApagar(ctx, guild) {
  const g = ctx.cfg(guild.id, 'geral'); const eu = guild.members.me; const obrig = [guild.rulesChannelId, guild.publicUpdatesChannelId, guild.safetyAlertsChannelId, g.canalQuarentena];
  return { canais: canaisDe(guild).filter((c) => !obrig.includes(c.id)), cargos: [...guild.roles.cache.values()].filter((r) => r.id !== guild.id && !r.managed && r.editable && r.id !== g.cargoQuarentena && !eu.roles.cache.has(r.id)) };
}
const montagem = (ctx, gid) => ctx.db.get('SELECT * FROM backup_montagem WHERE guild = ?', gid);

/** Executa ou continua a montagem gravada no banco. Quem chama segura ctx.comTrava. Devolve { texto, bots, erros }. */
async function montar(ctx, guild, dizer = async () => {}) {
  const l = montagem(ctx, guild.id); if (!l) throw new Error('Não há montagem para continuar.');
  const op = JSON.parse(l.op); const copia = abrirCopia(ctx, guild.id, l.copia); const motivo = 'Réplica de servidor'; const avisos = new Set();
  ctx.db.run("UPDATE backup_montagem SET estado = 'rodando', tentativas = tentativas + 1 WHERE guild = ?", guild.id);
  const velhos = JSON.parse(l.apagar);
  // Bot sendo desligado: as falhas são da conexão. O estado fica "rodando" e a montagem continua sozinha ao religar.
  const seguir = () => { if (parando.has(ctx) || !ctx.client.token) throw new Error('o bot foi desligado no meio da montagem; continuo ao religar'); };
  if (op.substituir && !l.apagou) {
    await dizer('Apagando o que existia…');
    if (ctx.verif(guild.id)) ctx.salvarVerif(guild.id, null);
    for (const id of velhos) {
      seguir();
      const x = guild.channels.cache.get(id) ?? guild.roles.cache.get(id);
      if (x && id !== l.canal) await x.delete(motivo).catch((e) => avisos.add(`Não apaguei "${x.name}": ${e.message}`));
    }
    seguir(); ctx.db.run('UPDATE backup_montagem SET apagou = 1 WHERE guild = ?', guild.id);
  }
  const conf = { replica: true, ajustar: op.ajustar || op.substituir, admin: op.admin, nome: op.nome, membros: false, autor: op.autor, fora: op.substituir && l.canal ? [l.canal] : [] };
  const r = await restaurar(ctx, guild, copia, conf, dizer); if (r.erros.length) seguir(); r.avisos.forEach((a) => avisos.add(a)); const erros = [...r.erros];
  const etapa = async (nome, fn) => { await dizer(nome); try { return await fn(); } catch (e) { erros.push(`${nome} ${e.message}`); return null; } };
  const mods = op.config ? await etapa('Configurações do bot…', () => aplicarConfig(ctx, guild, copia, r.mapa, !op.substituir)) : 0;
  if (op.substituir) await etapa('Limpando referências…', () => { // configurações que ainda citam o que foi apagado
    const foi = new Set(velhos.filter((id) => !guild.channels.cache.has(id) && !guild.roles.cache.has(id)));
    for (const c of ctx.db.all('SELECT modulo, valor FROM config WHERE guild = ?', guild.id)) { const v = JSON.parse(c.valor); const cita = (x) => (typeof x === 'string' ? foi.has(x) : false); ctx.salvarCfg(guild.id, c.modulo, Object.fromEntries(Object.entries(v).map(([k, x]) => [k, cita(x) ? null : Array.isArray(x) ? x.filter((y) => !cita(y)) : x]))); }
  });
  // Verificação só com a estrutura inteira no lugar; se faltou algo, a próxima tentativa liga.
  if (conf.ajustar && !erros.length) { const a = await etapa('Verificação +18…', () => montarVerificacao(ctx, guild, copia, r.mapa)); if (a) avisos.add(a); }
  else if (copia.verif?.ativo && !ctx.verif(guild.id)) avisos.add(conf.ajustar ? 'A verificação +18 só é ligada quando a montagem terminar sem falhas. Toque em Continuar.' : 'Não montei a verificação +18, porque "Ajustar o que já existe" estava desligado. Rode `/verificacao configurar`.');
  const ex = await etapa('Extras…', () => montarExtras(ctx, guild, copia, r.mapa, op, motivo, dizer)); ex?.avisos.forEach((a) => avisos.add(a));
  const bots = await etapa('Bots…', () => anotarBots(ctx, guild, copia, r.mapa)) ?? [];
  if (erros.length) seguir();
  if (erros.length) ctx.db.run("UPDATE backup_montagem SET estado = 'parcial' WHERE guild = ?", guild.id);
  else {
    ctx.db.run('UPDATE backup_copias SET protegido = 0 WHERE guild = ? AND id = ?', guild.id, l.copia);
    sujos.delete(guild.id); await salvarCopia(ctx, guild, { origem: 'manual', nome: 'depois de montar a réplica' }).catch((e) => avisos.add(`Backup do resultado: ${e.message}`));
  }
  const texto = [`Criados: ${r.feitos.cargos} cargos e ${r.feitos.canais} canais. Ajustados: ${r.feitos.corrigidos}.${mods ? ` Configurações de ${mods} partes do bot.` : ''}${ex?.feitos.length ? ` Também: ${ex.feitos.join(', ')}.` : ''}`,
    ...[...avisos].map((a) => `⚠️ ${a}`), ...(erros.length ? ['', `**${erros.length} falhas** (toque em Continuar para tentar só o que faltou):`, ...erros.slice(0, 15).map((e) => `• ${cortar(e, 180)}`)] : [])].join('\n');
  return { texto, bots, erros, canal: op.substituir && !erros.length ? l.canal : null };
}
function telaResultado(ctx, r) {
  const embeds = [ctx.embed(r.erros.length ? 'Montagem incompleta' : 'Servidor montado', cortar(r.texto, 2800), r.erros.length ? 'aviso' : 'ok')];
  let t = 'Eu não consigo adicionar outros bots. Adicione só os que você conhece; as regras de canal de cada um entram sozinhas quando ele chegar (até 30 dias).\n'; let n = 0;
  for (const b of r.bots) { if (t.length + b.length > 2600) break; t += `\n${b}`; n++; }
  if (n) embeds.push(ctx.embed('Bots que faltam', t + (n < r.bots.length ? `\n… e mais ${r.bots.length - n} no arquivo.` : '')));
  const longo = n < r.bots.length || r.texto.length > 2800;
  return { content: '', embeds, components: r.erros.length ? [linha(botao('bk:rcont', 'Continuar', ButtonStyle.Primary))] : [], ...(longo ? { files: [new AttachmentBuilder(Buffer.from(`${r.texto}\n\n${r.bots.join('\n')}`), { name: 'relatorio.txt' })] } : {}) };
}
const montando = new Set();
function conduzir(ctx, guild, i) {
  const p = ctx.comTrava(guild.id, 'montagem do servidor', async () => {
    const r = await montar(ctx, guild, async (t) => { if (i) await i.editReply({ content: `Montando: ${t}`, embeds: [], components: [] }).catch(() => {}); });
    await ctx.log(guild, r.erros.length ? 'Réplica incompleta' : 'Réplica montada', r.texto, r.erros.length ? 'aviso' : 'ok');
    const chegou = i ? await i.editReply(telaResultado(ctx, r)).then(() => true, () => false) : false;
    let dm = false;
    // O canal da conversa é o último a sair, e só depois de o relatório chegar por DM.
    if (r.canal || !chegou) dm = await ctx.dm(guild.ownerId, guild, telaResultado(ctx, { ...r, erros: [] , texto: `**${guild.name}**\n${r.texto}` }));
    if (r.canal && dm) await guild.channels.cache.get(r.canal)?.delete('Réplica de servidor').catch(() => {});
    if (!r.erros.length) ctx.db.run('DELETE FROM backup_montagem WHERE guild = ?', guild.id);
    return r;
  });
  montando.add(p); const fim = () => montando.delete(p); p.then(fim, fim);
  return p;
}

// ---------- telas da réplica ----------
const telaReplicar = (ctx, guild) => {
  const m = montagem(ctx, guild.id);
  return { content: '', embeds: [ctx.embed('Replicar servidor', ['**Exportar servidor:** recebo tudo num arquivo: cargos, canais, permissões (inclusive as dos bots), AutoMod e as configurações deste bot.', '**Montar aqui:** envie o arquivo de outro servidor que tenha este bot e eu monto tudo.', '', 'O arquivo não leva mensagens, membros, punições, convites nem links de webhook. Só o dono do servidor usa os botões.'].join('\n'))],
    components: [linha(botao('bk:rx', 'Exportar servidor', ButtonStyle.Success), botao('bk:rm', 'Montar aqui a partir de um arquivo', ButtonStyle.Primary), ...(m && m.estado !== 'rodando' ? [botao('bk:rcont', 'Continuar montagem parada')] : []))] };
};
async function respostaExportar(ctx, guild) {
  const { copia, pessoas } = await exportar(ctx, guild); let dados = Buffer.from(JSON.stringify(copia)); let nome = `servidor-${guild.id}.json`;
  if (dados.length > TAMANHO_MAX) { dados = gzipSync(dados); nome += '.gz'; } if (dados.length > TAMANHO_MAX) throw new Error('O arquivo passou de 8 MB.');
  const bots = copia.cargos.filter((r) => r.bot && r.bot !== copia.replica.meuBot).length;
  return { content: '', embeds: [ctx.embed('Servidor exportado', [`${copia.cargos.filter((r) => !r.gerenciado).length} cargos, ${copia.canais.length} canais, permissões de ${bots} outros bots, ${copia.replica.automod.length} regras do AutoMod.`, '', 'No outro servidor: adicione este bot, use `/replicar` e toque em **Montar aqui**.', 'O arquivo mostra nomes de canais e cargos privados: mande só para quem pode ver isso.', 'Emojis, figurinhas e ícone vêm do Discord na hora de montar: não apague os daqui antes.', ...(pessoas ? [`⚠️ ${pessoas} permissões dadas a pessoas específicas ficaram de fora.`] : [])].join('\n'), 'ok')], components: [], files: [new AttachmentBuilder(dados, { name: nome })] };
}
const modalArquivo = () => new ModalBuilder().setCustomId('bk:rarq').setTitle('Montar servidor').addLabelComponents(new LabelBuilder().setLabel('Arquivo exportado').setDescription('O .json ou .json.gz que o bot gerou no outro servidor').setFileUploadComponent(new FileUploadBuilder().setCustomId('f').setMinValues(1).setMaxValues(1).setRequired(true)));
async function receberArquivo(ctx, i, anexo) {
  if (!anexo) throw new Error('Nenhum arquivo chegou.');
  if (montagem(ctx, i.guildId)?.estado === 'rodando' && ctx.ocupado(i.guildId)) throw new Error('Já há uma montagem em andamento.');
  const copia = validarReplica(abrirJson(await baixarAnexo(anexo)), i.guildId);
  await garantirMembros(i.guild);
  const id = gravarCopia(ctx, i.guildId, copia, { origem: 'importado', autor: i.user.id, nome: cortar(`réplica de ${copia.guild.nome}`, 60) }); rodizio(ctx, i.guildId);
  const vazio = canaisDe(i.guild).length <= 10 && i.guild.roles.cache.filter((r) => !r.managed).size <= 6;
  return telaMontar(ctx, i.guild, nova({ autor: i.user.id, guild: i.guildId, copia: id, op: { substituir: false, ajustar: vazio, config: true, automod: true, admin: false, nome: false, icone: false, emojis: false, figurinhas: false, autor: i.user.tag } }));
}
function telaMontar(ctx, guild, sid, aviso) {
  const s = sessoes.get(sid); const { op } = s; const copia = abrirCopia(ctx, guild.id, s.copia); const x = copia.replica; const l = []; const eu = guild.members.me.permissions;
  const falta = [[P.ManageRoles, 'Gerenciar cargos'], [P.ManageChannels, 'Gerenciar canais']].filter(([b]) => !eu.has(b)).map(([, n]) => n);
  if (aviso) l.push(aviso, ''); l.push(`📥 Cópia de **${cortar(copia.guild.nome, 100)}**`);
  const p = comparar(ctx, guild, copia, { replica: true, ajustar: op.ajustar || op.substituir, admin: op.admin, nome: op.nome }); const normais = copia.cargos.filter((r) => !r.gerenciado).length - 1;
  if (op.substituir) {
    const a = listaApagar(ctx, guild);
    l.push('', `🗑️ **APAGA, SEM VOLTA: ${a.canais.length} canais (com todas as mensagens) e ${a.cargos.length} cargos daqui.**`, 'Ficam: cargos de bots ou acima do meu, quarentena e canais obrigatórios da Comunidade. Os membros perdem os cargos.', `➕ Depois cria ${normais} cargos e ${copia.canais.length} canais.`);
    if (ctx.verif(guild.id)) l.push('⚠️ A verificação +18 daqui será apagada. Quem já se verificou terá de refazer, se a cópia tiver verificação.');
  } else {
    l.push('', `➕ **Cria:** ${p.cargos.faltam.length} cargos e ${p.canais.faltam.length} canais. O que já existe com o mesmo nome, tipo e categoria é aproveitado.`);
    if (p.cargos.faltam.length) l.push(`Cargos: ${cortar(listar(p.cargos.faltam, (y) => y.r.nome), 400)}`); if (p.canais.faltam.length) l.push(`Canais: ${cortar(listar(p.canais.faltam, (y) => y.nome), 400)}`);
    l.push(op.ajustar ? `✏️ **Ajusta:** ${p.cargos.diferentes.length} cargos (inclusive @everyone), ${p.canais.diferentes.length} canais e ${Object.keys(p.servidor).length} opções do servidor.` : '✏️ Não mexe no que já existe.');
  }
  if (copia.verif?.ativo && (op.ajustar || op.substituir) && (!ctx.verif(guild.id) || op.substituir)) l.push('🔞 **Liga a verificação +18: quem já está aqui também terá de se verificar.**');
  const perigosos = copia.cargos.filter((r) => !r.gerenciado && r.id !== copia.guild.id).map((r) => ({ nome: r.nome, perms: nomesPerigo(BigInt(r.permissoes) & (op.admin ? ~0n : ~P.Administrator)) })).filter((r) => r.perms.length); const admins = copia.cargos.filter((r) => !r.gerenciado && r.id !== copia.guild.id && (BigInt(r.permissoes) & P.Administrator));
  if (perigosos.length) l.push('', `🚨 **Cargos com poder na cópia:** ${cortar(listar(perigosos, (r) => `${r.nome} (${r.perms.join(', ')})`), 600)}`);
  if (admins.length && !op.admin) l.push(`🔒 Virão **sem Administrador**: ${cortar(listar(admins, (r) => r.nome), 300)}`);
  const bots = copia.cargos.filter((r) => r.bot && r.bot !== x.meuBot && !guild.roles.cache.some((q) => q.tags?.botId === r.bot));
  if (bots.length) l.push(`🤖 ${bots.length} bots da cópia não estão aqui. No fim dou o link de cada um.`);
  if (op.config && Object.keys(x.config).length) l.push('⚙️ Traz as configurações e textos deste bot. Confira depois no `/config` e no `/antinuke`.');
  if (!guild.features?.includes('COMMUNITY') && copia.canais.some((c) => SUBSTITUTO[c.tipo] !== undefined)) l.push('⚠️ A Comunidade está desligada aqui: anúncios, palco e fórum podem virar canais comuns.');
  for (const a of p.avisos) l.push(`⚠️ ${a}`);
  if (falta.length) l.push('', `⛔ Falta no meu cargo: **${falta.join(', ')}**.`); else l.push('', 'Só monte arquivos de quem você confia. Se cair no meio, eu continuo sozinho.');
  const alt = (k, nome, perigo) => botao(`bk:rop:${sid}:${k}`, `${nome}: ${op[k] ? 'sim' : 'não'}`, op[k] ? (perigo ? ButtonStyle.Danger : ButtonStyle.Primary) : ButtonStyle.Secondary);
  return { content: '', embeds: [ctx.embed('Montar servidor (nada foi alterado)', l.join('\n'), op.substituir ? 'grave' : 'aviso')], components: [
    linha(botao(`bk:rop:${sid}:substituir`, op.substituir ? 'Modo: Substituir tudo' : 'Modo: Completar', op.substituir ? ButtonStyle.Danger : ButtonStyle.Primary), ...(op.substituir ? [] : [alt('ajustar', 'Ajustar o que já existe')]), alt('config', 'Configurações do bot'), ...(admins.length ? [alt('admin', 'Conceder Administrador', true)] : [])),
    linha(alt('automod', 'AutoMod'), alt('nome', 'Nome'), ...(x.icone ? [alt('icone', 'Ícone')] : []), ...(x.emojis.length ? [alt('emojis', 'Emojis')] : []), ...(x.figurinhas.length ? [alt('figurinhas', 'Figurinhas')] : [])),
    linha(botao(`bk:rvai:${sid}`, op.substituir ? 'Apagar tudo e montar' : 'Montar', op.substituir ? ButtonStyle.Danger : ButtonStyle.Success, falta.length > 0), botao(`bk:rnao:${sid}`, 'Cancelar'))] };
}
const modalDigitar = (id, titulo, rotulo, dica) => new ModalBuilder().setCustomId(id).setTitle(titulo).addComponents(linha(new TextInputBuilder().setCustomId('v').setLabel(rotulo).setStyle(TextInputStyle.Short).setPlaceholder(cortar(dica, 100)).setMaxLength(100).setRequired(true)));

async function componenteReplica(i, ctx, acao, sid, k) {
  soDono(i);
  // O painel pode estar publicado num canal: estas respostas são sempre só para o dono.
  if (acao === 'rx') { await i.deferReply({ flags: 64 }); return i.editReply(await respostaExportar(ctx, i.guild)); }
  if (acao === 'rm') return i.showModal(modalArquivo());
  if (acao === 'rarq') { await i.deferReply({ flags: 64 }); return i.editReply(await receberArquivo(ctx, i, i.fields.getUploadedFiles('f')?.first())); }
  if (acao === 'rcont') { await i.deferReply({ flags: 64 }); return conduzir(ctx, i.guild, i); }
  const s = sessoes.get(sid);
  if (!s || s.autor !== i.user.id || s.guild !== i.guildId) return i.update({ content: 'Essa tela expirou. Envie o arquivo de novo.', embeds: [], components: [] });
  s.ate = Date.now() + 30 * MIN; const { op } = s;
  if (acao === 'rnao') { sessoes.delete(sid); return i.update({ content: 'Cancelado. Nada foi alterado.', embeds: [], components: [] }); }
  if (acao === 'rop') {
    if (k === 'admin' && !op.admin) return i.showModal(modalDigitar(`bk:radm:${sid}`, 'Conceder Administrador', 'Digite ADMINISTRADOR para confirmar', 'ADMINISTRADOR'));
    if (['substituir', 'ajustar', 'config', 'automod', 'nome', 'icone', 'emojis', 'figurinhas', 'admin'].includes(k)) op[k] = !op[k];
    return i.update(telaMontar(ctx, i.guild, sid));
  }
  if (acao === 'radm') { op.admin = i.fields.getTextInputValue('v').trim() === 'ADMINISTRADOR'; return i.update(telaMontar(ctx, i.guild, sid, op.admin ? null : '⚠️ Texto diferente: continuo sem conceder Administrador.')); }
  if (acao === 'rvai' && op.substituir) return i.showModal(modalDigitar(`bk:rnome:${sid}`, 'Apagar tudo e montar', 'Digite o nome deste servidor', i.guild.name));
  if (!(acao === 'rvai' || (acao === 'rnome' && op.substituir))) return;
  if (acao === 'rnome' && i.fields.getTextInputValue('v').trim() !== i.guild.name.trim()) return i.update(telaMontar(ctx, i.guild, sid, '⚠️ O nome não confere. Nada foi apagado.'));
  if (ctx.ocupado(i.guildId)) return i.update(telaMontar(ctx, i.guild, sid, '⚠️ Já há uma operação em andamento.'));
  sessoes.delete(sid);
  await i.update({ content: 'Guardando um backup antes de começar…', embeds: [], components: [] });
  // Sem backup não há montagem: um erro aqui interrompe antes de qualquer mudança.
  const b = await salvarCopia(ctx, i.guild, { origem: 'seguranca', autor: i.user.id, nome: 'antes de montar réplica' }); if (op.substituir) ctx.db.run('UPDATE backup_copias SET protegido = 2 WHERE id = ?', b.id);
  const a = op.substituir ? listaApagar(ctx, i.guild) : { canais: [], cargos: [] }; const apagar = [...a.canais, ...a.cargos].map((x) => x.id);
  const aqui = i.channel?.isThread?.() ? i.channel.parentId : i.channelId;
  ctx.db.run("INSERT INTO backup_montagem VALUES (?, ?, ?, ?, 0, ?, 'rodando', 0) ON CONFLICT DO UPDATE SET copia = excluded.copia, op = excluded.op, apagar = excluded.apagar, apagou = 0, canal = excluded.canal, estado = 'rodando', tentativas = 0",
    i.guildId, s.copia, JSON.stringify(op), JSON.stringify(apagar), apagar.includes(aqui) ? aqui : null);
  ctx.db.run('UPDATE backup_copias SET protegido = 2 WHERE guild = ? AND id = ?', i.guildId, s.copia); // o rodízio não pode levar o arquivo no meio
  return conduzir(ctx, i.guild, i);
}

// ---------- automático ----------
const sujos = new Map();
const marcar = (ctx, guild) => {
  if (!guild) return;
  const t = ctx.agora(); const s = sujos.get(guild.id);
  if (s) s.ultimo = t; else sujos.set(guild.id, { primeiro: t, ultimo: t });
};
async function varrer(ctx) {
  for (const guild of ctx.client.guilds.cache.values()) {
    const g = ctx.cfg(guild.id, 'backup');
    // Durante um ataque nada é salvo, para o estado destruído não entrar no rodízio.
    if (!g.automatico || guild.available === false || ctx.ocupado(guild.id) || ctx.antinuke?.emSurto(guild.id) || ctx.fechado?.(guild.id)) continue; // fechado: os canais estão escondidos de propósito
    const t = ctx.agora(); const s = sujos.get(guild.id);
    try {
      if (g.aposMudanca && s && (t - s.ultimo >= 10 * MIN || t - s.primeiro >= HORA)) { sujos.delete(guild.id); await salvarCopia(ctx, guild, { origem: 'mudanca' }); }
      const u = ctx.db.get('SELECT em FROM backup_diario WHERE guild = ?', guild.id)?.em ?? 0;
      if (t - u >= DIA) {
        await salvarCopia(ctx, guild, { origem: 'diario' });
        ctx.db.run('INSERT INTO backup_diario VALUES (?, ?) ON CONFLICT DO UPDATE SET em = excluded.em', guild.id, t);
      }
    } catch (e) { console.error(`[${guild.name}] backup automático:`, e.message); }
  }
}

const opCopia = (s) => s.addIntegerOption((o) => o.setName('copia').setDescription('Qual backup').setRequired(true).setAutocomplete(true));
module.exports = {
  nome: 'backup', titulo: 'Backup da estrutura', prefixo: 'bk',
  descricao: 'Guarda cargos, canais e permissões. O dono restaura com /backup.',
  padrao: { automatico: true, aposMudanca: true, manter: 7, manterMudancas: 8, membros: true },
  campos: [
    { chave: 'automatico', nome: 'Backup automático', tipo: 'bool', dica: 'Uma vez por dia, só se algo mudou.' },
    { chave: 'aposMudanca', nome: 'Também após mudanças', tipo: 'bool', dica: '10 minutos depois da última mudança em canais ou cargos.' },
    { chave: 'manter', nome: 'Backups diários guardados', tipo: 'numero', min: 3, max: 60 },
    { chave: 'manterMudancas', nome: 'Backups após mudança guardados', tipo: 'numero', min: 3, max: 60 },
    { chave: 'membros', nome: 'Guardar cargos dos membros', tipo: 'bool', dica: 'Permite devolver os cargos se eles forem apagados.' },
  ],
  esquema: `CREATE TABLE IF NOT EXISTS backup_copias (id INTEGER PRIMARY KEY AUTOINCREMENT, guild TEXT, criado_em INTEGER, origem TEXT, autor TEXT, nome TEXT, protegido INTEGER DEFAULT 0,
    hash TEXT, hash_membros TEXT, canais INTEGER, cargos INTEGER, pessoas INTEGER, dados BLOB);
    CREATE INDEX IF NOT EXISTS backup_copias_guild ON backup_copias (guild, criado_em);
    CREATE TABLE IF NOT EXISTS backup_mapa (guild TEXT, antigo TEXT, novo TEXT, tipo TEXT, pendente INTEGER, PRIMARY KEY (guild, antigo));
    CREATE TABLE IF NOT EXISTS backup_diario (guild TEXT PRIMARY KEY, em INTEGER);
    CREATE TABLE IF NOT EXISTS backup_montagem (guild TEXT PRIMARY KEY, copia INTEGER, op TEXT, apagar TEXT, apagou INTEGER, canal TEXT, estado TEXT, tentativas INTEGER);
    CREATE TABLE IF NOT EXISTS backup_bots (guild TEXT, bot TEXT, excecoes TEXT, expira INTEGER, PRIMARY KEY (guild, bot));`,
  comandos: [{
    dados: new SlashCommandBuilder().setName('backup').setDescription('Guarda e restaura canais, cargos e permissões')
      .addSubcommand((s) => s.setName('criar').setDescription('Cria um backup agora').addStringOption((o) => o.setName('nome').setDescription('Nome para lembrar depois').setMaxLength(60)))
      .addSubcommand((s) => s.setName('listar').setDescription('Mostra os backups guardados'))
      .addSubcommand((s) => opCopia(s.setName('baixar').setDescription('Baixa o arquivo (só o dono)')))
      .addSubcommand((s) => opCopia(s.setName('restaurar').setDescription('Compara com o servidor atual e restaura (só o dono)')))
      .addSubcommand((s) => s.setName('importar').setDescription('Usa um arquivo de backup, até de outro servidor (só o dono)').addAttachmentOption((o) => o.setName('arquivo').setDescription('Arquivo .json ou .json.gz').setRequired(true)))
      .addSubcommand((s) => opCopia(s.setName('apagar').setDescription('Apaga um backup (só o dono)'))),
    permissao: 'admin',
    async autocompletar(i, ctx) {
      if (!i.memberPermissions?.has(P.Administrator)) return i.respond([]);
      return i.respond(listarCopias(ctx, i.guildId).filter((l) => `${l.id} ${l.nome ?? ''}`.toLowerCase().includes(String(i.options.getFocused()).toLowerCase())).slice(0, 25)
        .map((l) => ({ value: l.id, name: cortar(`#${l.id} ${l.nome ?? ORIGENS[l.origem]} · ${new Date(l.criado_em).toISOString().slice(0, 10)} · ${l.canais} canais`, 100) })));
    },
    async executar(i, ctx) {
      const sub = i.options.getSubcommand();
      if (sub === 'listar') return i.editReply(telaLista(ctx, i.guildId));
      if (sub === 'criar') { aberto(ctx, i); const r = await salvarCopia(ctx, i.guild, { autor: i.user.id, nome: i.options.getString('nome') }); return i.editReply(telaLista(ctx, i.guildId, `✅ Backup #${r.id} criado.`)); }
      soDono(i);
      if (sub === 'importar') {
        const a = i.options.getAttachment('arquivo');
        const id = gravarCopia(ctx, i.guildId, isolar(lerArquivo(await baixarAnexo(a)), i.guildId), { origem: 'importado', autor: i.user.id, nome: cortar(a.name, 60) });
        rodizio(ctx, i.guildId);
        return i.editReply(await abrirRestauracao(ctx, i, id));
      }
      const id = i.options.getInteger('copia');
      if (sub === 'baixar') return i.editReply(arquivo(ctx, i.guild, id));
      return i.editReply(await (sub === 'apagar' ? apagar(ctx, i, id) : abrirRestauracao(ctx, i, id)));
    },
  }, {
    dados: new SlashCommandBuilder().setName('replicar').setDescription('Copia este servidor para outro, ou monta aqui a cópia de outro (só o dono)')
      .addSubcommand((s) => s.setName('painel').setDescription('Botões para exportar e montar').addBooleanOption((o) => o.setName('publicar').setDescription('Deixar o painel neste canal (só o dono consegue usar)')))
      .addSubcommand((s) => s.setName('exportar').setDescription('Gera o arquivo deste servidor'))
      .addSubcommand((s) => s.setName('montar').setDescription('Monta aqui a partir de um arquivo').addAttachmentOption((o) => o.setName('arquivo').setDescription('O .json ou .json.gz exportado').setRequired(true))),
    permissao: 'dono',
    async executar(i, ctx) {
      const sub = i.options.getSubcommand();
      if (sub === 'exportar') return i.editReply(await respostaExportar(ctx, i.guild));
      if (sub === 'montar') return i.editReply(await receberArquivo(ctx, i, i.options.getAttachment('arquivo')));
      if (!i.options.getBoolean('publicar')) return i.editReply(telaReplicar(ctx, i.guild));
      await i.channel.send(telaReplicar(ctx, i.guild)); return i.editReply('Painel publicado.');
    },
  }],
  async componente(i, ctx) {
    if (!i.memberPermissions?.has(P.Administrator)) return i.reply({ content: 'Só administradores.', flags: 64 });
    const [, acao, a, b] = i.customId.split(':');
    if (['rx', 'rm', 'rarq', 'rcont', 'rnao', 'rop', 'radm', 'rvai', 'rnome'].includes(acao)) return componenteReplica(i, ctx, acao, a, b);
    if (['rest', 'baixar', 'prot', 'apagar', 'apagar2', 'op', 'vai'].includes(acao)) soDono(i);
    if (acao === 'lista') return i.update(telaLista(ctx, i.guildId));
    if (acao === 'ver') { const l = obter(ctx, i.guildId, i.values[0]); return i.update(l ? telaCopia(ctx, l) : telaLista(ctx, i.guildId, 'Esse backup não existe mais.')); }
    if (acao === 'criar') { aberto(ctx, i); await i.deferUpdate(); const r = await salvarCopia(ctx, i.guild, { autor: i.user.id }); return i.editReply(telaLista(ctx, i.guildId, `✅ Backup #${r.id} criado.`)); }
    if (acao === 'baixar') { await i.deferReply({ flags: 64 }); return i.editReply(arquivo(ctx, i.guild, a)); }
    if (acao === 'prot') { ctx.db.run('UPDATE backup_copias SET protegido = CASE WHEN protegido > 0 THEN 0 ELSE 2 END WHERE guild = ? AND id = ?', i.guildId, Number(a)); const l = obter(ctx, i.guildId, a); return i.update(l ? telaCopia(ctx, l) : telaLista(ctx, i.guildId)); }
    if (acao === 'apagar') return i.update(await apagar(ctx, i, a));
    if (acao === 'apagar2') {
      ctx.db.run('DELETE FROM backup_copias WHERE guild = ? AND id = ?', i.guildId, Number(a));
      await i.update(telaLista(ctx, i.guildId, `Backup #${a} apagado.`));
      return ctx.log(i.guild, 'Backup apagado', `#${a}, por <@${i.user.id}>`, 'aviso');
    }
    if (acao === 'rest') { await i.deferUpdate(); return i.editReply(await abrirRestauracao(ctx, i, a)); }
    const s = sessoes.get(a);
    if (!s || s.autor !== i.user.id || s.guild !== i.guildId) return i.update(telaLista(ctx, i.guildId, 'Essa tela expirou. Escolha o backup de novo.'));
    s.ate = Date.now() + 30 * MIN;
    if (acao === 'op') { if (['membros', 'admin', 'apagar'].includes(b)) s.op[b] = !s.op[b]; return i.update(telaRestaurar(ctx, i.guild, a)); }
    if (acao === 'vai') {
      if (ctx.ocupado(i.guildId)) return i.update(telaRestaurar(ctx, i.guild, a, '⚠️ Já há uma operação em andamento.'));
      aberto(ctx, i); sessoes.delete(a);
      await i.update({ content: 'Restaurando… Pode demorar alguns minutos.', embeds: [], components: [] });
      return ctx.comTrava(i.guildId, 'restauração de backup', async () => {
        const copia = abrirCopia(ctx, i.guildId, s.copia);
        await salvarCopia(ctx, i.guild, { origem: 'seguranca', autor: i.user.id, nome: `antes de restaurar #${s.copia}` });
        const r = await restaurar(ctx, i.guild, copia, { ...s.op, autor: i.user.tag }, (t) => i.editReply({ content: `Restaurando: ${t}` }).catch(() => {}));
        const cor = r.erros.length ? 'aviso' : 'ok';
        await ctx.log(i.guild, `Backup #${s.copia} restaurado`, `Por <@${i.user.id}>\n${relatorio(r)}`, cor);
        // A resposta vale 15 minutos e o canal pode ter sumido; o registro acima fica de qualquer jeito.
        return i.editReply({ content: '', embeds: [ctx.embed('Restauração concluída', relatorio(r), cor)], components: r.erros.length ? [linha(botao(`bk:rest:${s.copia}`, 'Continuar do que faltou', ButtonStyle.Primary))] : [] }).catch(() => {});
      });
    }
  },
  eventos: Object.fromEntries([...['channelCreate', 'channelDelete', 'roleCreate', 'roleDelete'].map((e) => [e, (ctx, x) => (e.startsWith('channel') && x.guild && ctx.client.ehSala?.(x) ? null : marcar(ctx, x.guild))]),
    ...['channelUpdate', 'roleUpdate'].map((e) => [e, (ctx, a, b) => { if (!ctx.ehContador?.(b.id) && !(b.type === C.GuildVoice && ctx.client.ehSala?.(b))) marcar(ctx, b.guild); }]), ['guildUpdate', (ctx, a, b) => marcar(ctx, b)], ['guildDelete', (ctx, g) => { sujos.delete(g.id); }],
    ['guildMemberAdd', (ctx, m) => (m.user.bot ? botChegou(ctx, m.guild, m.id) : null)],
    ['roleCreate', (ctx, r) => { marcar(ctx, r.guild); return r.tags?.botId ? botChegou(ctx, r.guild, r.tags.botId) : null; }]]),
  tarefas: [{ cada: MIN, fn: varrer }],
  aoLigar(ctx) {
    ctx.db.run('DELETE FROM backup_bots WHERE expira < ?', ctx.agora());
    for (const g of ctx.client.guilds.cache.values()) {
      marcar(ctx, g); // pega o que mudou com o bot desligado
      // Montagem interrompida por queda: continua sozinha, no máximo 3 vezes. Não espera, para não segurar os outros módulos.
      const m = montagem(ctx, g.id);
      if (m?.estado === 'rodando') { if (m.tentativas < 3) conduzir(ctx, g).catch((e) => console.error(`[${g.name}] réplica:`, e.message)); else ctx.db.run("UPDATE backup_montagem SET estado = 'parcial' WHERE guild = ?", g.id); }
    }
  },
  async aoDesligar(ctx) { parando.add(ctx); await Promise.allSettled([...montando]); },
  aoInstalar: 'guarda a estrutura todo dia e após mudanças, e cria o primeiro backup agora.',
  async instalar(guild, ctx) {
    ctx.salvarCfg(guild.id, 'backup', { automatico: true, aposMudanca: true });
    const r = await salvarCopia(ctx, guild, { origem: 'manual', nome: 'instalação' });
    return `Backup #${r.id} criado; os próximos são automáticos.`;
  },
  preparar(ctx) {
    ctx.excecoes = { posso, possoEmCanal, ler: lerExcecoes, planejar: (...a) => planejarExcecoes(ctx, ...a), aplicar: aplicarExcecao, intocaveis: (g) => intocaveis(ctx, g), descreverCanal, dadosCanal, criarCanal, canaisDe, porPosicao, PERIGOSAS, BITS_PERIGO, nomesPerigo };
    ctx.backup = {
      salvar: (guild, o) => salvarCopia(ctx, guild, o), abrir: (gid, id) => abrirCopia(ctx, gid, id),
      comparar: (guild, copia, op) => comparar(ctx, guild, copia, op), restaurar: (guild, copia, op, pr) => restaurar(ctx, guild, copia, op, pr), relatorio,
      ultimaAntes: (gid, t) => ctx.db.get("SELECT id, criado_em FROM backup_copias WHERE guild = ? AND criado_em < ? AND origem NOT IN ('importado', 'seguranca') ORDER BY id DESC LIMIT 1", gid, t) ?? null,
      proteger: (gid, id) => ctx.db.run('UPDATE backup_copias SET protegido = MAX(protegido, 1) WHERE guild = ? AND id = ?', gid, id),
      idAtual: (guild, id, cache) => criarResolvedor(ctx, guild)(id, cache), garantirMembros,
    };
  },
  exportar, validarReplica, telaMontar, modalArquivo, limparConfig, conduzir, montarExtras,
  capturar, validarCopia, lerArquivo, comparar, restaurar, planejarExcecoes, salvarCopia, reordenar, varrer, sessoes, sujos,
};
