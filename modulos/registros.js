// Registros permanentes: eventos em canais e auditoria guardada no banco.
const { SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, AttachmentBuilder, AuditLogEvent: A, PermissionFlagsBits: P, PermissionsBitField, SnowflakeUtil } = require('discord.js');
const { MIN, HORA, DIA, cortar, lerDuracao, textoDuracao, quando } = require('../nucleo/util');
const { Quadro } = require('../nucleo/grafico'); const { lerPng, amostra, baixar } = require('../nucleo/cartao');

const TIPOS = { entradas: 'Entradas e saídas', apagadas: 'Mensagens apagadas', editadas: 'Mensagens editadas', massa: 'Apagadas em massa', membros: 'Cargos e apelidos', perfis: 'Foto e nome de perfil', estrutura: 'Canais, cargos e servidor', voz: 'Voz', convites: 'Convites', manuais: 'Moderação feita na mão' };
const POR_PAGINA = 8;
const espera = { ms: 2500 }; // a auditoria chega logo depois (ou antes) do evento

// acao -> [nome, grupo do /auditoria, tipo de registro ou null (só no banco)]
const ACOES = {
  [A.MemberKick]: ['Expulsão', 'punicoes', 'manuais'], [A.MemberBanAdd]: ['Banimento', 'punicoes', 'manuais'], [A.MemberBanRemove]: ['Desbanimento', 'punicoes', 'manuais'], [A.MemberPrune]: ['Remoção de inativos', 'punicoes', 'manuais'],
  [A.MemberUpdate]: ['Membro alterado', 'membros', 'membros'], [A.MemberRoleUpdate]: ['Cargos do membro alterados', 'membros', 'membros'], [A.BotAdd]: ['Bot adicionado', 'servidor', 'estrutura'],
  [A.MemberMove]: ['Movido de canal de voz', 'membros', 'voz'], [A.MemberDisconnect]: ['Desconectado da voz', 'membros', 'voz'],
  [A.ChannelCreate]: ['Canal criado', 'canais', 'estrutura'], [A.ChannelUpdate]: ['Canal alterado', 'canais', 'estrutura'], [A.ChannelDelete]: ['Canal apagado', 'canais', 'estrutura'],
  [A.ChannelOverwriteCreate]: ['Permissão de canal criada', 'canais', 'estrutura'], [A.ChannelOverwriteUpdate]: ['Permissão de canal alterada', 'canais', 'estrutura'], [A.ChannelOverwriteDelete]: ['Permissão de canal removida', 'canais', 'estrutura'],
  [A.ThreadCreate]: ['Tópico criado', 'canais', null], [A.ThreadUpdate]: ['Tópico alterado', 'canais', null], [A.ThreadDelete]: ['Tópico apagado', 'canais', 'estrutura'],
  [A.RoleCreate]: ['Cargo criado', 'cargos', 'estrutura'], [A.RoleUpdate]: ['Cargo alterado', 'cargos', 'estrutura'], [A.RoleDelete]: ['Cargo apagado', 'cargos', 'estrutura'],
  [A.InviteCreate]: ['Convite criado', 'convites', 'convites'], [A.InviteUpdate]: ['Convite alterado', 'convites', 'convites'], [A.InviteDelete]: ['Convite apagado', 'convites', 'convites'],
  [A.MessageDelete]: ['Mensagem de outra pessoa apagada', 'mensagens', null], [A.MessageBulkDelete]: ['Mensagens apagadas em massa', 'mensagens', null], [A.MessagePin]: ['Mensagem fixada', 'mensagens', null], [A.MessageUnpin]: ['Mensagem desafixada', 'mensagens', null],
  [A.GuildUpdate]: ['Servidor alterado', 'servidor', 'estrutura'], [A.WebhookCreate]: ['Webhook criado', 'servidor', 'estrutura'], [A.WebhookUpdate]: ['Webhook alterado', 'servidor', 'estrutura'], [A.WebhookDelete]: ['Webhook apagado', 'servidor', 'estrutura'],
  [A.IntegrationCreate]: ['Integração adicionada', 'servidor', 'estrutura'], [A.IntegrationUpdate]: ['Integração alterada', 'servidor', 'estrutura'], [A.IntegrationDelete]: ['Integração removida', 'servidor', 'estrutura'],
  [A.EmojiCreate]: ['Emoji criado', 'servidor', 'estrutura'], [A.EmojiUpdate]: ['Emoji alterado', 'servidor', 'estrutura'], [A.EmojiDelete]: ['Emoji apagado', 'servidor', 'estrutura'],
  [A.AutoModerationRuleCreate]: ['Regra do AutoMod criada', 'servidor', 'estrutura'], [A.AutoModerationRuleUpdate]: ['Regra do AutoMod alterada', 'servidor', 'estrutura'], [A.AutoModerationRuleDelete]: ['Regra do AutoMod apagada', 'servidor', 'estrutura'],
  [A.AutoModerationBlockMessage]: ['AutoMod bloqueou mensagem', 'mensagens', null], [A.AutoModerationFlagToChannel]: ['AutoMod sinalizou mensagem', 'mensagens', null], [A.AutoModerationUserCommunicationDisabled]: ['AutoMod silenciou', 'punicoes', 'manuais'],
};
const GRUPOS = { punicoes: 'Punições', membros: 'Membros (cargos, apelidos, voz)', canais: 'Canais', cargos: 'Cargos', mensagens: 'Mensagens', convites: 'Convites', servidor: 'Servidor, bots e webhooks' };
const DO_AUTOMOD = [A.AutoModerationBlockMessage, A.AutoModerationFlagToChannel, A.AutoModerationUserCommunicationDisabled];
const CHAVES = { nick: 'Apelido', name: 'Nome', topic: 'Tópico', nsfw: '+18', rate_limit_per_user: 'Modo lento (s)', bitrate: 'Bitrate', user_limit: 'Limite de pessoas', color: 'Cor', hoist: 'Separado na lista', mentionable: 'Pode ser marcado', code: 'Código', max_uses: 'Usos', max_age: 'Validade (s)', mute: 'Mudo na voz', deaf: 'Surdo na voz', owner_id: 'Dono', vanity_url_code: 'Link próprio', verification_level: 'Nível de verificação' };

// ---- envio agrupado: uma invasão gera centenas de eventos e o Discord limita as mensagens por canal ----
const filas = new Map();
const canalDoLog = (ctx, guild, tipo) => { const c = ctx.cfg(guild.id, 'registros'); return c[`${tipo}Canal`] ?? ctx.cfg(guild.id, 'geral').canalLogs; };
function publicar(ctx, guild, tipo, titulo, texto, cor = 'info', arquivo, imagem) {
  if (!ctx.cfg(guild.id, 'registros')[tipo]) return;
  const id = canalDoLog(ctx, guild, tipo);
  if (!id || !guild.channels.cache.has(id)) return;
  if (!filas.has(id)) filas.set(id, { ctx, guild, itens: [], perdidos: 0, enviando: false });
  const f = filas.get(id);
  if (f.itens.length >= 300) { f.perdidos++; return; }
  const embed = ctx.embed(titulo, texto, cor); if (imagem) embed.setImage(`attachment://${imagem}`);
  f.itens.push({ embed, tam: Math.min(titulo.length, 256) + Math.min(String(texto).length, 4000), arquivos: [arquivo ?? []].flat() });
  f.timer ??= setTimeout(() => descarregar(id), 1500).unref();
}
async function descarregar(id) {
  const f = filas.get(id);
  if (!f || f.enviando) return;
  f.enviando = true; clearTimeout(f.timer);
  while (f.itens.length || f.perdidos) {
    const embeds = []; const files = []; let tam = 0;
    // Limite do Discord: 10 embeds e 6000 caracteres por mensagem.
    while (f.itens.length && embeds.length < 10 && (!embeds.length || (tam + f.itens[0].tam < 5500 && files.length + f.itens[0].arquivos.length <= 10))) { const x = f.itens.shift(); embeds.push(x.embed); tam += x.tam; files.push(...x.arquivos); }
    const content = !f.itens.length && f.perdidos ? `⚠️ Mais ${f.perdidos} registros não couberam aqui.` : undefined;
    if (content) f.perdidos = 0;
    await f.guild.channels.cache.get(id)?.send({ ...(content ? { content } : {}), embeds, files, allowedMentions: { parse: [] } }).catch((e) => console.error(`[${f.guild.name}] registro falhou: ${e.message}`));
  }
  filas.delete(id);
}
const descarregarTudo = async () => { for (const id of [...filas.keys()]) await descarregar(id); };

// ---- mensagens ----
function ignorarCanal(ctx, guild, canal) {
  const c = ctx.cfg(guild.id, 'registros'); const g = ctx.cfg(guild.id, 'geral');
  const ids = [canal?.id, canal?.parentId, canal?.parent?.parentId].filter(Boolean);
  if (ids.some((id) => c.ignorados.includes(id))) return true;
  return [g.canalLogs, g.canalAlertas, ...Object.keys(TIPOS).map((t) => c[`${t}Canal`])].includes(canal?.id);
}
const arquivada = async (ctx, guildId, id) => { try { return await ctx.mensagemArquivada?.(guildId, id) ?? null; } catch { return null; } };
const textoAnexos = (m) => [...(m.attachments?.values() ?? [])].slice(0, 10).map((a) => `📎 ${a.name} · ${a.contentType ?? 'tipo desconhecido'} · ${Math.ceil((a.size ?? 0) / 1024)} KB`);
// O Discord apaga o arquivo pouco depois da mensagem: baixa na hora, com tampa de spoiler. O limite por minuto segura uma invasão cheia de fotos.
const copias = new Map(); const MAX_IMG = 8e6;
async function copiarImagens(ctx, guild, m) {
  if (!ctx.cfg(guild.id, 'registros').imagens) return []; const l = [...(m.attachments?.values() ?? [])].filter((a) => a.contentType?.startsWith('image/') && a.size <= MAX_IMG).slice(0, 4); if (!l.length) return [];
  const minuto = Math.floor(ctx.agora() / MIN); const c = copias.get(guild.id); const n = c?.minuto === minuto ? c.n : 0; if (n + l.length > 20) return []; copias.set(guild.id, { minuto, n: n + l.length });
  const r = await Promise.all(l.map(async (a, k) => { for (const u of [a.proxyURL, a.url]) { const b = u && await baixar(u).catch(() => null); if (b?.length) return new AttachmentBuilder(b, { name: `SPOILER_${m.id}-${k + 1}.${/\.(\w{2,5})$/.exec(a.name ?? '')?.[1] ?? 'png'}` }); } return null; }));
  return r.filter(Boolean);
}
// Foto antiga e nova lado a lado.
async function fotoAntesDepois(antes, depois) {
  const url = (u) => u.displayAvatarURL({ extension: 'png', forceStatic: true, size: 256 }); const [a, b] = await Promise.all([antes, depois].map((u) => baixar(url(u)).then(lerPng).catch(() => null))); if (!b) return null;
  const q = new Quadro(620, 280); const por = (im, x0) => { if (!im) { q.texto('sem cópia', x0 + 128, 128, { alinhar: 0.5 }); return; } for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const c = amostra(im, x * im.l / 256, y * im.a / 256, im.l / 256); q.ponto(x0 + x, 12 + y, c, c[3]); } };
  por(a, 12); por(b, 352); q.traco(284, 140, 336, 140, [242, 243, 245], 5); q.traco(320, 124, 336, 140, [242, 243, 245], 5); q.traco(320, 156, 336, 140, [242, 243, 245], 5); return q.png();
}
const ultimoPerfil = new Map();
async function aoMudarPerfil(ctx, antes, depois) {
  if (antes.partial || depois.bot) return; const foto = antes.avatar !== depois.avatar; const nomes = [['Nome de usuário', antes.username, depois.username], ['Nome exibido', antes.globalName, depois.globalName]].filter(([, a, b]) => a !== b); if (!foto && !nomes.length) return;
  const onde = ctx.client.guilds.cache.filter((g) => g.members.cache.has(depois.id) && ctx.cfg(g.id, 'registros').perfis && canalDoLog(ctx, g, 'perfis')); if (!onde.size) return;
  // Trocar a foto sem parar não pode encher o canal nem gastar o processador.
  const t = ctx.agora(); const u = (ultimoPerfil.get(depois.id) ?? []).filter((x) => t - x < 10 * MIN); if (u.length >= 5) return; ultimoPerfil.delete(depois.id); ultimoPerfil.set(depois.id, [...u, t]); if (ultimoPerfil.size > 2000) ultimoPerfil.delete(ultimoPerfil.keys().next().value);
  const png = foto ? await fotoAntesDepois(antes, depois).catch(() => null) : null; const nome = `foto-${depois.id}-${t}.png`;
  const texto = [`**Pessoa:** <@${depois.id}> (\`${depois.id}\`)`, ...nomes.map(([k, a, b]) => `**${k}:** ${semLink(a ?? '—')} → ${semLink(b ?? '—')}`), ...(foto ? [depois.avatar ? (png ? '**Foto:** antes e depois' : `**Foto:** [nova](${depois.displayAvatarURL({ size: 512 })})`) : '**Foto:** removida'] : [])].join('\n');
  for (const g of onde.values()) publicar(ctx, g, 'perfis', foto && nomes.length ? 'Foto e nome mudados' : foto ? 'Foto de perfil mudada' : 'Nome mudado', texto, 'info', png ? new AttachmentBuilder(png, { name: nome }) : null, png ? nome : null);
}
const dormir = () => new Promise((r) => { setTimeout(r, espera.ms).unref?.(); });

async function aoApagar(ctx, m) {
  const guild = m.guild ?? ctx.client.guilds.cache.get(m.guildId);
  if (!guild || !ctx.cfg(guild.id, 'registros').apagadas || ignorarCanal(ctx, guild, m.channel) || m.author?.bot || m.webhookId) return;
  const a = m.partial ? await arquivada(ctx, guild.id, m.id) : null;
  const autor = m.author?.id ?? a?.autor_id; const conteudo = m.partial ? a?.conteudo : m.content;
  if (a?.autor_id && ctx.client.users.cache.get(a.autor_id)?.bot) return;
  const imagens = await copiarImagens(ctx, guild, m); if (espera.ms) await dormir();
  const quem = autor && recente(ctx, `apagou:${m.channelId}:${autor}`);
  const enviada = m.createdTimestamp || SnowflakeUtil.timestampFrom(m.id);
  publicar(ctx, guild, 'apagadas', 'Mensagem apagada', [`**Autor:** ${autor ? `<@${autor}> (\`${autor}\`)` : 'desconhecido'}`, `**Canal:** <#${m.channelId}> · enviada ${quando(enviada)}`, ...(quem ? [`**Apagada por:** <@${quem.autor}>`] : []),
    '', cortar(conteudo, 3000) || (m.partial && !a ? '*Conteúdo desconhecido: a mensagem é de antes de eu ligar ou saiu da memória.*' : '*Sem texto.*'), ...textoAnexos(m)].join('\n'), 'grave', imagens);
}
async function aoEditar(ctx, antes, depois) {
  const { guild } = depois;
  if (!guild || depois.partial || !ctx.cfg(guild.id, 'registros').editadas || depois.author?.bot || depois.webhookId || ignorarCanal(ctx, guild, depois.channel)) return;
  // Prévia de link também dispara este evento, sem data de edição nova.
  if (!depois.editedTimestamp || ctx.agora() - depois.editedTimestamp > MIN) return;
  let velho = antes.partial ? null : antes.content;
  if (antes.partial) { const a = await arquivada(ctx, guild.id, depois.id); if (a && a.conteudo !== depois.content) velho = a.conteudo; }
  if (velho === depois.content) return;
  publicar(ctx, guild, 'editadas', 'Mensagem editada', `**Autor:** <@${depois.author.id}> (\`${depois.author.id}\`)\n**Canal:** <#${depois.channelId}> · [abrir](https://discord.com/channels/${guild.id}/${depois.channelId}/${depois.id})\n\n**Antes:**\n${velho == null ? '*desconhecido*' : cortar(velho, 1700) || '*sem texto*'}\n\n**Depois:**\n${cortar(depois.content, 1700) || '*sem texto*'}`, 'aviso');
}
async function aoApagarMuitas(ctx, msgs, canal) {
  const { guild } = canal;
  if (!guild || !ctx.cfg(guild.id, 'registros').massa || ignorarCanal(ctx, guild, canal)) return;
  const linhas = [];
  for (const m of [...msgs.values()].sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1))) {
    const a = m.partial ? await arquivada(ctx, guild.id, m.id) : null;
    const data = new Date(SnowflakeUtil.timestampFrom(m.id)).toISOString().slice(0, 19).replace('T', ' ');
    linhas.push(`[${data} UTC] ${m.author?.tag ?? ''} (${m.author?.id ?? a?.autor_id ?? 'autor desconhecido'}) #${m.id}\n${(m.partial ? a?.conteudo ?? '[conteúdo desconhecido]' : m.content) || '[sem texto]'}${textoAnexos(m).map((x) => `\n${x}`).join('')}`);
  }
  publicar(ctx, guild, 'massa', 'Mensagens apagadas em massa', `**Canal:** ${canal}\n**Quantidade:** ${msgs.size}\nO conteúdo que eu ainda tinha está no arquivo.`, 'grave',
    new AttachmentBuilder(Buffer.from(`Canal: #${canal.name} (${canal.id})\n\n${linhas.join('\n\n')}`.slice(0, 4_000_000), 'utf8'), { name: `apagadas-${canal.id}-${ctx.agora()}.txt` }));
}

// ---- auditoria ----
// Quem fez o quê nos últimos segundos, para completar os eventos que não dizem o autor.
const recentes = new Map();
function lembrar(ctx, chave, dado) {
  if (recentes.size > 2000) for (const k of [...recentes.keys()].slice(0, 1000)) recentes.delete(k);
  recentes.delete(chave); recentes.set(chave, { ...dado, em: ctx.agora() });
}
function recente(ctx, chave) { const r = recentes.get(chave); return r && ctx.agora() - r.em < 15_000 ? r : null; }

const nomesPerms = (bits) => new PermissionsBitField(BigInt(bits)).toArray();
const curto = (v) => (v === true ? 'sim' : v === false ? 'não' : v == null || v === '' ? '—' : cortar(typeof v === 'object' ? '(…)' : v, 100));
function detalhar(e) {
  const l = [];
  for (const { key, old, new: novo } of e.changes ?? []) {
    if (key === '$add') l.push(`Cargo dado: ${novo.map((r) => `${r.name} (<@&${r.id}>)`).join(', ')}`);
    else if (key === '$remove') l.push(`Cargo tirado: ${novo.map((r) => `${r.name} (<@&${r.id}>)`).join(', ')}`);
    else if (['permissions', 'allow', 'deny'].includes(key)) {
      const a = nomesPerms(old ?? 0); const b = nomesPerms(novo ?? 0); const nome = { permissions: 'Permissões', allow: 'Permitir', deny: 'Negar' }[key];
      const dif = [...b.filter((x) => !a.includes(x)).map((x) => `+${x}`), ...a.filter((x) => !b.includes(x)).map((x) => `−${x}`)];
      if (dif.length) l.push(`${nome}: ${dif.join(', ')}`);
    } else if (key === 'communication_disabled_until') l.push(novo ? `Silenciado até ${quando(Date.parse(novo))}` : 'Silenciamento retirado');
    else if (key === 'permission_overwrites') l.push('Permissões do canal definidas');
    else if (!['id', 'type', 'flags', 'guild_id', 'channel_id', 'inviter_id', 'uses', 'temporary'].includes(key)) l.push(`${CHAVES[key] ?? key}: ${semLink(curto(old))} → ${semLink(curto(novo))}`);
  }
  if ([A.ChannelOverwriteCreate, A.ChannelOverwriteUpdate, A.ChannelOverwriteDelete].includes(e.action) && e.extra?.id) l.unshift(`Para: ${e.guild?.roles?.cache.has(e.extra.id) || e.extra.name ? `<@&${e.extra.id}>${e.extra.name ? ` (${e.extra.name})` : ''}` : `<@${e.extra.id}>`}`);
  if (e.extra?.count) l.push(`Quantidade: ${e.extra.count}`);
  if (e.extra?.autoModerationRuleName) l.push(`Regra: ${e.extra.autoModerationRuleName}`);
  if (e.extra?.removed) l.push(`Removidos: ${e.extra.removed}`);
  return cortar(l.join('\n'), 1500);
}
// Apelido e nome são escritos por membros: "[clique](site)" viraria um link disfarçado no canal da equipe.
const semLink = (t) => String(t).replace(/([\\[\]()*_~`|<>])/g, '\\$1');
const ehCanal = (acao) => [A.ChannelCreate, A.ChannelUpdate, A.ChannelDelete, A.ChannelOverwriteCreate, A.ChannelOverwriteUpdate, A.ChannelOverwriteDelete, A.ThreadCreate, A.ThreadUpdate, A.ThreadDelete, A.MessageBulkDelete].includes(acao);
const ehCargo = (acao) => [A.RoleCreate, A.RoleUpdate, A.RoleDelete].includes(acao);
const ehPessoa = (acao) => [A.MemberKick, A.MemberBanAdd, A.MemberBanRemove, A.MemberUpdate, A.MemberRoleUpdate, A.BotAdd, A.MessageDelete, A.MessagePin, A.MessageUnpin, ...DO_AUTOMOD].includes(acao);
const mencao = (acao, id) => (!id ? '' : ehCanal(acao) ? `<#${id}>` : ehCargo(acao) ? `<@&${id}>` : ehPessoa(acao) ? `<@${id}>` : `\`${id}\``);

const mudancaTimeout = (e) => e.action === A.MemberUpdate && e.changes?.find((c) => c.key === 'communication_disabled_until');
function guardar(ctx, guild, e) {
  const c = ctx.cfg(guild.id, 'registros');
  if (!c.auditoria) return false;
  const [nome, grupo] = ACOES[e.action] ?? [`Ação ${e.action}`, 'servidor'];
  const t = mudancaTimeout(e);
  const meu = e.executorId === ctx.client.user.id;
  // As punições do bot já estão em "casos", com o moderador de verdade; /auditoria junta as duas tabelas.
  if (meu && (t || [A.MemberKick, A.MemberBanAdd, A.MemberBanRemove].includes(e.action))) return false;
  const alvoNome = e.target?.name ?? e.target?.username ?? null;
  return ctx.db.run('INSERT INTO registros_auditoria VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING', guild.id, e.id, SnowflakeUtil.timestampFrom(e.id),
    DO_AUTOMOD.includes(e.action) ? null : e.executorId ?? null, e.targetId ?? null, alvoNome, e.action, t ? 'punicoes' : grupo, t ? (t.new ? 'Silenciamento' : 'Silenciamento retirado') : nome, e.reason ? cortar(e.reason, 500) : null, detalhar(e) || null).changes > 0;
}

async function aoAuditar(ctx, e, guild) {
  const eu = ctx.client.user.id;
  if ([A.MemberKick, A.MemberBanAdd].includes(e.action)) lembrar(ctx, `saiu:${guild.id}:${e.targetId}`, { autor: e.executorId, tipo: e.action === A.MemberKick ? 'Expulsão' : 'Banimento' });
  if (e.action === A.MessageDelete) lembrar(ctx, `apagou:${e.extra?.channel?.id}:${e.targetId}`, { autor: e.executorId });
  guardar(ctx, guild, e);
  if (e.executorId === eu) return; // o bot já registra o que ele mesmo faz
  const t = mudancaTimeout(e);
  const quemFez = e.executor?.bot != null ? e.executor : e.executorId && await ctx.client.users.fetch(e.executorId).catch(() => null);
  const humano = Boolean(e.executorId) && !DO_AUTOMOD.includes(e.action) && !quemFez?.bot;
  const [nome, , tipoLog] = ACOES[e.action] ?? [];
  const fim = t?.new ? Date.parse(t.new) : null;
  const tipoCaso = { [A.MemberKick]: 'kick', [A.MemberBanAdd]: 'ban', [A.MemberBanRemove]: 'desban' }[e.action] ?? (t ? (t.new ? 'timeout' : 'liberar') : null);
  if (tipoCaso && e.targetId) {
    // Sem isto, o núcleo renovaria um silenciamento que um humano acabou de tirar ou trocar.
    if (t) ctx.db.run("DELETE FROM temporarias WHERE guild = ? AND usuario = ? AND tipo = 'timeout'", guild.id, e.targetId);
    if (['ban', 'desban'].includes(tipoCaso)) ctx.db.run("DELETE FROM temporarias WHERE guild = ? AND usuario = ? AND tipo = 'ban'", guild.id, e.targetId);
    const motivo = e.reason || 'Sem motivo informado';
    const caso = humano && ctx.cfg(guild.id, 'registros').casosManuais ? ctx.criarCaso(guild.id, { usuario: e.targetId, autor: e.executorId, tipo: tipoCaso, motivo, origem: 'discord', expiraEm: fim }) : null;
    publicar(ctx, guild, 'manuais', `${caso ? `Caso #${caso} · ` : ''}${ctx.NOME_TIPO[tipoCaso]} fora do bot`, [`**Usuário:** <@${e.targetId}> (\`${e.targetId}\`)`, `**Por:** ${e.executorId ? `<@${e.executorId}>${humano ? '' : ' (outro bot)'}` : 'desconhecido'}`, `**Motivo:** ${motivo}`, ...(fim ? [`**Até:** ${quando(fim)}`] : [])].join('\n'), ['desban', 'liberar'].includes(tipoCaso) ? 'ok' : 'grave');
    if (caso) await ctx.vigiarEquipe?.(guild, e.executorId);
    return;
  }
  if (!nome || !tipoLog) return;
  const texto = [`**Por:** ${e.executorId && !DO_AUTOMOD.includes(e.action) ? `<@${e.executorId}>` : 'Discord'}`, ...(e.targetId ? [`**Alvo:** ${mencao(e.action, e.targetId)}${e.target?.name ? ` (${e.target.name})` : ''}`] : []), ...(e.reason ? [`**Motivo:** ${e.reason}`] : []), detalhar(e)].filter(Boolean).join('\n');
  publicar(ctx, guild, tipoLog, nome, texto, /apagad|removid/.test(nome) ? 'grave' : /criad|adicionad/.test(nome) ? 'ok' : 'info');
}

// Traz do Discord o que aconteceu com o bot desligado (ou, na primeira vez, o que ainda existe).
async function importar(ctx, guild, maxPaginas = 10) {
  if (!ctx.cfg(guild.id, 'registros').auditoria || !guild.members.me?.permissions.has(P.ViewAuditLog)) return 0;
  const ultimo = ctx.db.get('SELECT id FROM registros_auditoria WHERE guild = ? AND quando < ? ORDER BY quando DESC, id DESC LIMIT 1', guild.id, ctx.client.readyTimestamp ?? ctx.agora())?.id; // o que chegou ao vivo não conta: esconderia o buraco
  let n = 0; let cursor = ultimo;
  for (let p = 0; p < maxPaginas; p++) {
    const r = await guild.fetchAuditLogs({ limit: 100, ...(ultimo ? { after: cursor } : cursor ? { before: cursor } : {}) });
    const lote = [...r.entries.values()].sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
    if (!lote.length) break;
    ctx.db.transacao(() => { for (const e of lote) if (guardar(ctx, guild, e)) { n++;
      // Baniram ou desbaniram à mão com o bot desligado: o prazo antigo do bot não vale mais.
      if ([A.MemberBanAdd, A.MemberBanRemove].includes(e.action) && e.executorId !== guild.client.user.id) ctx.db.run("DELETE FROM temporarias WHERE guild = ? AND usuario = ? AND tipo = 'ban' AND (SELECT criado_em FROM casos WHERE guild = temporarias.guild AND numero = temporarias.caso) < ?", guild.id, e.targetId, e.createdTimestamp); } });
    cursor = ultimo ? lote.at(-1).id : lote[0].id;
    if (lote.length < 100) break;
  }
  return n;
}

// ---- /auditoria ----
const paraFiltro = (f) => [f.grupo || '-', f.mod || '-', f.alvo || '-', f.min.toString(36)].join(':');
function telaAuditoria(ctx, guildId, f, pagina) {
  const p = [guildId, ctx.agora() - f.min * MIN, f.mod || null, f.alvo || null, f.grupo || null];
  // Casos vindos do Discord já estão na auditoria.
  const base = `FROM (
    SELECT quando, autor, alvo, alvo_nome, acao, grupo, nome, motivo, detalhes FROM registros_auditoria WHERE guild = ?1 AND quando >= ?2
    UNION ALL SELECT criado_em, autor, usuario, NULL, 0, 'punicoes', 'caso ' || numero || ' ' || tipo, motivo, NULL FROM casos WHERE guild = ?1 AND criado_em >= ?2 AND origem <> 'discord')
    WHERE (?3 IS NULL OR autor = ?3) AND (?4 IS NULL OR alvo = ?4) AND (?5 IS NULL OR grupo = ?5)`;
  const { n } = ctx.db.get(`SELECT COUNT(*) AS n ${base}`, ...p);
  const total = Math.max(1, Math.ceil(n / POR_PAGINA)); const pg = Math.min(Math.max(pagina, 0), total - 1);
  const itens = ctx.db.all(`SELECT * ${base} ORDER BY quando DESC LIMIT ?6 OFFSET ?7`, ...p, POR_PAGINA, pg * POR_PAGINA);
  const texto = itens.map((x) => {
    const m = /^caso (\d+) (\w+)$/.exec(x.nome); const nome = m && !x.acao ? `${ctx.NOME_TIPO[m[2]] ?? m[2]} (caso #${m[1]})` : x.nome;
    const alvo = x.alvo ? ` · ${x.acao ? mencao(x.acao, x.alvo) : `<@${x.alvo}>`}${x.alvo_nome ? ` (${x.alvo_nome})` : ''}` : '';
    return `${quando(x.quando)} **${nome}**\n${x.autor ? `<@${x.autor}>` : 'Discord'}${alvo}${x.motivo ? `\n*${cortar(x.motivo, 150).replaceAll('\n', ' ')}*` : ''}${x.detalhes ? `\n${cortar(x.detalhes, 180).replaceAll('\n', ' · ')}` : ''}`;
  }).join('\n\n');
  const filtros = [f.mod && `por <@${f.mod}>`, f.alvo && `alvo \`${f.alvo}\``, f.grupo && GRUPOS[f.grupo], `últimos ${textoDuracao(f.min * MIN)}`].filter(Boolean).join(' · ');
  const bt = (q, r) => new ButtonBuilder().setCustomId(`rg:a:${q}:${paraFiltro(f)}`).setLabel(r).setStyle(ButtonStyle.Secondary);
  return { embeds: [ctx.embed('Auditoria', `${filtros}\nPágina ${pg + 1} de ${total} · ${n} registros\n\n${texto || 'Nada encontrado.'}`)], allowedMentions: { parse: [] },
    components: total > 1 ? [new ActionRowBuilder().addComponents(bt(pg - 1, '◀').setDisabled(pg <= 0), bt(pg + 1, '▶').setDisabled(pg >= total - 1))] : [] };
}
function podeAuditar(i, ctx) {
  if (!ctx.ehStaff(i.member) || !i.member.permissions.has(P.ViewAuditLog)) throw new Error('Você precisa ser da equipe e ter a permissão **Ver registro de auditoria**.');
}

const LIGADOS = Object.fromEntries(Object.keys(TIPOS).flatMap((t) => [[t, t !== 'voz'], [`${t}Canal`, null]]));
module.exports = {
  nome: 'registros', titulo: 'Registros', prefixo: 'rg', descricao: 'Guarda o que acontece no servidor. Cada tipo pode ter um canal próprio; vazio usa o canal de registros.',
  padrao: { ...LIGADOS, imagens: true, ignorados: [], casosManuais: true, auditoria: true, retencaoDias: 365 },
  campos: [
    ...Object.entries(TIPOS).map(([chave, nome]) => ({ chave, nome, tipo: 'bool' })),
    ...Object.entries(TIPOS).map(([t, nome]) => ({ chave: `${t}Canal`, nome: `Canal: ${nome}`, tipo: 'canal' })),
    { chave: 'ignorados', nome: 'Canais ignorados', tipo: 'canais', canalTipos: [0, 2, 4, 5, 13, 15, 16], dica: 'Mensagens daqui não são registradas. Aceita categorias.' },
    { chave: 'imagens', nome: 'Copiar imagens apagadas', tipo: 'bool', dica: 'Vão com tampa de spoiler. Até 8 MB cada.' },
    { chave: 'casosManuais', nome: 'Punição feita na mão vira caso', tipo: 'bool' },
    { chave: 'auditoria', nome: 'Guardar auditoria no banco', tipo: 'bool' },
    { chave: 'retencaoDias', nome: 'Guardar auditoria por', tipo: 'numero', min: 0, max: 3650, unidade: 'dias', dica: 'O Discord só guarda 45 dias. 0 = para sempre.' },
  ],
  esquema: `
CREATE TABLE IF NOT EXISTS registros_auditoria (guild TEXT, id TEXT, quando INTEGER, autor TEXT, alvo TEXT, alvo_nome TEXT, acao INTEGER, grupo TEXT, nome TEXT, motivo TEXT, detalhes TEXT, PRIMARY KEY (guild, id));
CREATE INDEX IF NOT EXISTS registros_auditoria_quando ON registros_auditoria (guild, quando);`,
  comandos: [{ dados: new SlashCommandBuilder().setName('auditoria').setDescription('Quem fez o quê no servidor, além dos 45 dias do Discord')
    .addUserOption((o) => o.setName('moderador').setDescription('Quem fez'))
    .addUserOption((o) => o.setName('alvo').setDescription('Pessoa que sofreu a ação'))
    .addStringOption((o) => o.setName('alvo_id').setDescription('ID de um canal ou cargo, mesmo apagado').setMaxLength(20))
    .addStringOption((o) => o.setName('tipo').setDescription('Tipo de ação').addChoices(...Object.entries(GRUPOS).map(([value, name]) => ({ name, value }))))
    .addStringOption((o) => o.setName('periodo').setDescription('Padrão: 7d. Ex.: 24h, 90d, 1a').setMaxLength(10)),
  permissao: 'staff', executar(i, ctx) {
    podeAuditar(i, ctx);
    const txt = i.options.getString('periodo'); const ms = txt ? lerDuracao(txt) : 7 * DIA;
    if (!ms) throw new Error('Período inválido. Exemplos: `24h`, `7d`, `1a`.');
    const alvoId = i.options.getString('alvo_id')?.trim();
    if (alvoId && !/^\d{17,20}$/.test(alvoId)) throw new Error('O ID tem de 17 a 20 números.');
    return i.editReply(telaAuditoria(ctx, i.guildId, { mod: i.options.getUser('moderador')?.id, alvo: i.options.getUser('alvo')?.id ?? alvoId, grupo: i.options.getString('tipo'), min: Math.ceil(ms / MIN) }, 0));
  } }],
  async componente(i, ctx) {
    const [, acao, pg, grupo, mod, alvo, min] = i.customId.split(':');
    if (acao !== 'a') return undefined;
    podeAuditar(i, ctx);
    const v = (x) => (x === '-' ? null : x);
    return i.update(telaAuditoria(ctx, i.guildId, { grupo: v(grupo), mod: v(mod), alvo: v(alvo), min: parseInt(min, 36) || 1 }, Number(pg) || 0));
  },
  eventos: {
    messageDelete: aoApagar,
    messageUpdate: aoEditar,
    userUpdate: aoMudarPerfil,
    messageDeleteBulk: aoApagarMuitas,
    guildAuditLogEntryCreate: aoAuditar,
    guildMemberAdd(ctx, m) {
      const idade = ctx.agora() - m.user.createdTimestamp;
      publicar(ctx, m.guild, 'entradas', m.user.bot ? 'Bot entrou' : 'Entrou', `<@${m.id}> · ${m.user.tag} (\`${m.id}\`)\n**Conta criada:** ${quando(m.user.createdTimestamp)} (${textoDuracao(idade)})\n**Membros:** ${m.guild.memberCount}`, 'ok');
    },
    async guildMemberRemove(ctx, m) {
      if (m.id === ctx.client.user.id || !ctx.cfg(m.guild.id, 'registros').entradas) return;
      const cargos = [...(m.roles?.cache.values() ?? [])].filter((r) => r.id !== m.guild.id).map((r) => `<@&${r.id}>`);
      if (espera.ms) await dormir();
      const r = recente(ctx, `saiu:${m.guild.id}:${m.id}`);
      if (r?.autor === ctx.client.user.id) return; // o caso já foi registrado
      publicar(ctx, m.guild, 'entradas', r ? `Saiu por ${r.tipo.toLowerCase()}` : 'Saiu', [`<@${m.id}> · ${m.user?.tag ?? ''} (\`${m.id}\`)`, ...(r?.autor ? [`**Por:** <@${r.autor}>`] : []), ...(m.joinedTimestamp ? [`**Tinha entrado:** ${quando(m.joinedTimestamp)}`] : []), ...(cargos.length ? [`**Cargos:** ${cortar(cargos.join(' '), 900)}`] : [])].join('\n'), 'aviso');
    },
    voiceStateUpdate(ctx, a, d) {
      if (a.channelId === d.channelId || d.member?.user.bot) return;
      const [t, x] = !a.channelId ? ['Entrou na voz', `<#${d.channelId}>`] : !d.channelId ? ['Saiu da voz', `<#${a.channelId}>`] : ['Mudou de canal de voz', `<#${a.channelId}> → <#${d.channelId}>`];
      publicar(ctx, d.guild, 'voz', t, `<@${d.id}> · ${x}`);
    },
  },
  tarefas: [{ cada: 6 * HORA, fn(ctx) {
    for (const g of ctx.client.guilds.cache.values()) {
      const { retencaoDias: dias } = ctx.cfg(g.id, 'registros');
      if (dias) ctx.db.run('DELETE FROM registros_auditoria WHERE guild = ? AND quando < ?', g.id, ctx.agora() - dias * DIA);
    }
  } }],
  aoInstalar: 'entradas e saídas, mensagens apagadas (com as imagens) e editadas, foto e nome de perfil, cargos, canais, convites e ações manuais, no canal de registros; auditoria guardada por 1 ano.',
  async instalar(guild, ctx) {
    if (!guild.members.me.permissions.has(P.ViewAuditLog)) throw new Error('falta ao meu cargo a permissão Ver registro de auditoria. Sem ela só registro mensagens, entradas e voz');
    const n = await importar(ctx, guild);
    return `Registros ligados${n ? ` (${n} ações antigas importadas)` : ''}`;
  },
  preparar(ctx) { ctx.canalDoLog = (guild, tipo) => canalDoLog(ctx, guild, tipo); },
  async aoDesligar() { while (filas.size) { await descarregarTudo(); await new Promise((r) => { setTimeout(r, 20); }); } },
  async aoLigar(ctx) { for (const g of ctx.client.guilds.cache.values()) await importar(ctx, g).catch((e) => console.error(`[${g.name}] auditoria: ${e.message}`)); },
  espera, descarregarTudo, importar,
};
