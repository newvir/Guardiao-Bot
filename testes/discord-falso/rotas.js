// Rotas REST. Cada uma confere as permissões de `ator` (o bot, ou um usuário quando vem de acoes.js).
const R = require('./permissoes');
const { falha, Erros, texto, inteiro, ID, validarMensagem, validarModal, validarEscolhas, validarComandos } = require('./validacao');

const { P, THREADS, VOZ } = R;
const DIA = 864e5;
const semAcesso = () => falha(403, 50001, 'Missing Access');
const semPerm = () => falha(403, 50013, 'Missing Permissions');
const invalido = (campo, code, msg) => { new Erros().add(campo, code, msg).lancar(); };
const desconhecido = { Channel: 10003, Guild: 10004, Invite: 10006, Member: 10007, Message: 10008, Overwrite: 10009, Role: 10011, User: 10013, Emoji: 10014, Webhook: 10015, Ban: 10026, Interaction: 10062, 'Application Command': 10063, 'Auto Moderation Rule': 10066 };
const sumiu = (oque) => falha(404, desconhecido[oque], `Unknown ${oque}`);
const mudou = (antes, depois, chaves) => chaves.filter((k) => JSON.stringify(antes[k] ?? null) !== JSON.stringify(depois[k] ?? null)).map((k) => ({ key: k, ...(antes[k] != null ? { old_value: antes[k] } : {}), ...(depois[k] != null ? { new_value: depois[k] } : {}) }));

const rotas = [];
const r = (metodo, molde, fn) => rotas.push({ metodo, re: new RegExp(`^${molde.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`), fn });

// ---- ajudantes ----
const guild = (d, id, ator) => { const g = d.guilds.get(id); if (!g) sumiu('Guild'); if (!g.members.has(ator)) semAcesso(); return g; };
const exige = (d, g, ator, perm, canal) => { if (!d.tem(g, ator, perm, canal)) semPerm(); };
// Canal que o ator enxerga. Em voz, sem Conectar também não há acesso.
function canalDe(d, id, ator, ...perms) {
  const x = d.canal(id);
  if (!x) sumiu('Channel');
  if (!x.g) { if (ator !== d.bot.id && x.c.recipients[0].id !== ator) semAcesso(); return x; }
  const p = d.perms(x.g, ator, x.c);
  if (!(p & P.ViewChannel) || (VOZ.includes(x.c.type) && !(p & P.Connect))) semAcesso();
  for (const n of perms) if (!(p & P[n])) semPerm();
  return x;
}
const visivel = (c) => ({ ...c, permission_overwrites: c.permission_overwrites });
const ev = (d, g, t, c, extra) => d.emitir(t, { ...c, ...extra }, { guild: g, canal: c });
const guildSimples = (d, g) => ({ ...d.guildCompleta(g), channels: undefined, threads: undefined, members: undefined, voice_states: undefined, presences: undefined, joined_at: undefined });
const atualizarMembro = (d, g, uid) => d.emitir('GUILD_MEMBER_UPDATE', { guild_id: g.id, ...d.membro(g, uid) }, { guild: g });

function conferirOverwrites(d, g, ator, lista, canal, antes = []) {
  const e = new Erros();
  if (!Array.isArray(lista)) invalido('permission_overwrites', 'LIST_TYPE_CONVERT', 'Only iterables may be used in a ListType');
  const meu = R.base(g, ator); const adm = Boolean(meu & P.Administrator);
  const livre = adm || (canal && (canal.permission_overwrites ?? []).some((o) => (o.id === ator || g.members.get(ator).roles.includes(o.id)) && R.bits(o.allow) & P.ManageRoles));
  const saida = lista.map((o, i) => {
    if (!ID.test(o.id ?? '')) e.add(`permission_overwrites.${i}.id`, 'NUMBER_TYPE_COERCE', `Value "${o.id}" is not snowflake.`);
    if (![0, 1].includes(o.type)) e.add(`permission_overwrites.${i}.type`, 'BASE_TYPE_REQUIRED', 'This field is required');
    if (o.type === 0 && !g.roles.has(o.id)) e.add(`permission_overwrites.${i}`, 'INVALID_ROLE', 'Invalid role');
    return { id: o.id, type: o.type, allow: String(R.bits(o.allow)), deny: String(R.bits(o.deny)) };
  });
  e.lancar();
  for (const o of saida) {
    const a = antes.find((x) => x.id === o.id);
    const mexe = (R.bits(o.allow) ^ R.bits(a?.allow)) | (R.bits(o.deny) ^ R.bits(a?.deny));
    if (!livre && mexe & ~meu) semPerm();
    if (!adm && mexe & P.ManageRoles) semPerm();
  }
  return saida;
}
const NOMEADO = [0, 5, 15, 16];
const nomeCanal = (n, tipo) => (NOMEADO.includes(tipo) ? n.trim().toLowerCase().replace(/\s+/g, '-') : n);
function validarCanal(c, tipo, parcial) {
  const e = new Erros();
  texto(e, 'name', c.name, { min: 1, max: 100, obrigatorio: !parcial }); texto(e, 'topic', c.topic, { max: [15, 16].includes(tipo) ? 4096 : 1024 });
  inteiro(e, 'rate_limit_per_user', c.rate_limit_per_user, 0, 21600); inteiro(e, 'user_limit', c.user_limit, 0, tipo === 13 ? 10000 : 99); inteiro(e, 'bitrate', c.bitrate, 8000, tipo === 13 ? 64000 : 96000);
  inteiro(e, 'default_thread_rate_limit_per_user', c.default_thread_rate_limit_per_user, 0, 21600);
  for (const k of ['default_auto_archive_duration', 'auto_archive_duration']) if (c[k] != null && ![60, 1440, 4320, 10080].includes(c[k])) e.add(k, 'BASE_TYPE_CHOICES', 'Value must be one of (60, 1440, 4320, 10080).');
  if (c.available_tags?.length > 20) e.add('available_tags', 'BASE_TYPE_MAX_LENGTH', 'Must be 20 or fewer in length.');
  c.available_tags?.forEach((t, i) => texto(e, `available_tags.${i}.name`, t.name, { min: 1, max: 20, obrigatorio: true }));
  e.lancar();
}

// ---- mensagens ----
function anexos(d, canalId, p, arquivos, antigos = []) {
  const limite = 10 * 1024 * 1024;
  if (arquivos.some((a) => a.dados.length > limite)) falha(413, 40005, 'Request entity too large');
  const novos = arquivos.map((a) => {
    const meta = p.attachments?.find((x) => String(x.id) === String(a.n));
    const id = d.id(); const nome = (meta?.filename ?? a.nome).replace(/[^\w.-]/g, '_'); const cam = `/attachments/${canalId}/${id}/${nome}`;
    d.arquivos.set(cam, { dados: a.dados, tipo: a.tipo || 'application/octet-stream' });
    return { id, filename: nome, size: a.dados.length, url: d.urlCdn(cam), proxy_url: d.urlCdn(cam).replace('cdn.discordapp.com', 'media.discordapp.net'), content_type: a.tipo || undefined, ...(meta?.description ? { description: meta.description } : {}), ...(a.largura ? { width: a.largura, height: a.altura } : {}) };
  });
  const ficam = p.attachments ? antigos.filter((a) => p.attachments.some((x) => String(x.id) === a.id)) : antigos;
  return [...ficam, ...novos];
}
const embedsProntos = (embeds, anexados, d) => embeds.map((e) => {
  const x = { type: 'rich', ...structuredClone(e) };
  for (const k of ['image', 'thumbnail']) if (x[k]?.url?.startsWith('attachment://')) { const a = anexados.find((y) => y.filename === x[k].url.slice(13)); if (!a) invalido(`embeds.0.${k}.url`, 'ATTACHMENT_NOT_FOUND', 'Attachment not found'); x[k] = { url: a.url }; }
  if (x.timestamp) x.timestamp = d.iso(Date.parse(x.timestamp));
  return x;
});
// Quem de fato é marcado (e recebe notificação), respeitando allowed_mentions e as permissões do autor.
function mencoes(d, g, canal, autor, conteudo, am, livre = false) {
  const achar = (re) => [...new Set([...String(conteudo ?? '').matchAll(re)].map((m) => m[1]))];
  const pode = (k, id) => !am || am.parse?.includes(k) || Boolean(am[k]?.includes(id));
  const todos = !g || livre || d.tem(g, autor, 'MentionEveryone', canal);
  return {
    users: achar(/<@!?(\d{17,20})>/g).filter((id) => d.usuarios.has(id) && pode('users', id)),
    roles: g ? achar(/<@&(\d{17,20})>/g).filter((id) => g.roles.has(id) && pode('roles', id) && (todos || g.roles.get(id).mentionable)) : [],
    everyone: Boolean(g) && todos && pode('everyone') && /@(everyone|here)\b/.test(conteudo ?? ''),
  };
}
function criarMensagem(d, { g, c, autor, p, arquivos = [], extra = {}, efemera = false, guardar = true, livre = false }) {
  const anexados = anexos(d, c.id, p, arquivos);
  const men = mencoes(d, g, c, autor.id, p.content, p.allowed_mentions, livre);
  const m = {
    id: d.id(), channel_id: c.id, type: 0, author: autor, content: (p.content ?? '').trim(), timestamp: d.iso(), edited_timestamp: null, tts: Boolean(p.tts), pinned: false,
    mention_everyone: men.everyone, mentions: men.users.map((id) => d.usuarios.get(id)), mention_roles: men.roles, attachments: anexados,
    embeds: embedsProntos(p.embeds ?? [], anexados, d), components: numerar(p.components ?? []), flags: (p.flags ?? 0) & (4 | 64 | 128 | 4096 | 32768), ...extra, _pingou: men,
  };
  if (p.sticker_ids?.length) m.sticker_items = p.sticker_ids.map((id) => ({ id, name: 'figurinha', format_type: 1 }));
  if (efemera) m.flags |= 64;
  if (guardar && !efemera) {
    d.msgs(c.id).set(m.id, m); c.last_message_id = m.id;
    if (THREADS.includes(c.type)) { c.message_count++; c.total_message_sent++; }
    anunciar(d, g, c, m, 'MESSAGE_CREATE');
  }
  return m;
}
const numerar = (l) => { let n = 0; const f = (x) => { const y = { id: ++n, ...x }; if (x.components) y.components = x.components.map(f); if (x.accessory) y.accessory = f(x.accessory); return y; }; return structuredClone(l).map(f); };
function anunciar(d, g, c, m, t) {
  const mem = g && !m.webhook_id && g.members.has(m.author.id) ? { member: { ...g.members.get(m.author.id) } } : {};
  d.emitir(t, { ...m, channel_type: c.type, ...(g ? { guild_id: g.id } : {}), ...mem }, { guild: g, canal: c });
}
function podeEscrever(d, x, ator, p, arquivos) {
  const { g, c } = x;
  if (!g) {
    const u = d.usuarios.get(ator === d.bot.id ? c.recipients[0].id : d.bot.id);
    if (![...d.guilds.values()].some((s) => s.members.has(c.recipients[0].id) && s.members.has(d.bot.id))) falha(403, 50278, 'Cannot send messages to this user due to having no mutual guilds');
    if (u._dmFechada || u.bot && ator === d.bot.id) falha(403, 50007, 'Cannot send messages to this user');
    return;
  }
  if ([15, 16].includes(c.type)) falha(400, 40058, 'Cannot send a message in a forum channel');
  if (c.type === 4) falha(400, 50008, 'Cannot send messages in a non-text channel');
  const thread = THREADS.includes(c.type);
  const q = d.perms(g, ator, c);
  if (!(q & (thread ? P.SendMessagesInThreads : P.SendMessages))) semPerm();
  if (p.embeds?.length && !(q & P.EmbedLinks)) semPerm();
  if (arquivos.length && !(q & P.AttachFiles)) semPerm();
  if (thread && c.thread_metadata.archived) { if (c.thread_metadata.locked && !(q & P.ManageThreads)) falha(400, 160005, 'Thread is locked'); c.thread_metadata.archived = false; ev(d, g, 'THREAD_UPDATE', c); } else if (thread && c.thread_metadata.locked && !(q & P.ManageThreads)) falha(400, 160005, 'Thread is locked');
}
function referencia(d, x, ator, p) {
  const ref = p.message_reference;
  if (!ref) return {};
  const deOnde = ref.channel_id && ref.channel_id !== x.c.id ? canalDe(d, ref.channel_id, ator) : x;
  const alvo = d.msgs(deOnde.c.id).get(ref.message_id);
  if (ref.type === 1) { if (!alvo) sumiu('Message'); return { message_reference: { ...ref }, flags: 16384, message_snapshots: [{ message: { type: 0, content: alvo.content, embeds: alvo.embeds, attachments: alvo.attachments, timestamp: alvo.timestamp, edited_timestamp: null, flags: 0, mentions: [], mention_roles: [], components: [] } }] }; }
  if (x.g && !d.tem(x.g, ator, 'ReadMessageHistory', x.c)) falha(400, 160002, 'Cannot reply without permission to read message history');
  if (!alvo) { if (ref.fail_if_not_exists === false) return {}; invalido('message_reference', 'MESSAGE_REFERENCE_UNKNOWN_MESSAGE', 'Unknown message'); }
  return { type: 19, message_reference: { type: 0, channel_id: x.c.id, message_id: alvo.id, ...(x.g ? { guild_id: x.g.id } : {}) }, referenced_message: { ...alvo, referenced_message: undefined } };
}
function editar(d, m, p, arquivos, g, c, ator) {
  validarMensagem(p, { edicao: true, arquivos, atual: m });
  if (p.content !== undefined) { m.content = p.content ?? ''; const men = mencoes(d, g, c, ator, m.content, p.allowed_mentions); m.mentions = men.users.map((id) => d.usuarios.get(id)); m.mention_roles = men.roles; }
  if (p.attachments !== undefined || arquivos.length) m.attachments = anexos(d, c.id, p, arquivos, m.attachments);
  if (p.embeds !== undefined) m.embeds = embedsProntos(p.embeds ?? [], m.attachments, d);
  if (p.components !== undefined) m.components = numerar(p.components ?? []);
  if (p.flags !== undefined) m.flags = (m.flags & ~4) | (p.flags & (4 | 32768));
  m.edited_timestamp = d.iso();
}
function apagarMensagem(d, x, id, ator, motivo) {
  const m = d.msgs(x.c.id).get(id);
  if (!m) sumiu('Message');
  if (m.author.id !== ator) { if (!x.g) falha(403, 50003, 'Cannot execute action on a DM channel'); exige(d, x.g, ator, 'ManageMessages', x.c); }
  d.msgs(x.c.id).delete(id);
  d.emitir('MESSAGE_DELETE', { id, channel_id: x.c.id, ...(x.g ? { guild_id: x.g.id } : {}) }, { guild: x.g, canal: x.c });
  // O Discord não registra na auditoria quem apaga a própria mensagem nem o que bots apagam uma a uma.
  if (x.g && m.author.id !== ator && ator !== d.bot.id) d.auditar(x.g, 72, ator, m.author.id, { motivo, opcoes: { channel_id: x.c.id, count: '1' } });
}

r('GET', '/gateway', (d) => ({ url: `ws://127.0.0.1:${d.porta}` }));
r('GET', '/gateway/bot', (d) => ({ url: `ws://127.0.0.1:${d.porta}`, shards: 1, session_start_limit: { total: 1000, remaining: 999, reset_after: 14400000, max_concurrency: 1 } }));
r('GET', '/applications/@me', (d) => d.aplicacao);
r('GET', '/oauth2/applications/@me', (d) => d.aplicacao);
r('GET', '/users/@me', (d) => d.bot);
r('GET', '/users/@me/guilds', (d) => [...d.guilds.values()].filter((g) => g.members.has(d.bot.id)).map((g) => ({ id: g.id, name: g.name, icon: g.icon, owner: false, permissions: String(R.base(g, d.bot.id)), features: g.features })));
r('DELETE', '/users/@me/guilds/:g', (d, x) => { const g = guild(d, x.g, x.ator); g.members.delete(x.ator); d.emitir('GUILD_DELETE', { id: g.id }, { guild: g }); });
r('GET', '/users/:u', (d, x) => d.usuarios.get(x.u) ?? sumiu('User'));
r('POST', '/users/@me/channels', (d, x) => {
  const u = d.usuarios.get(x.corpo.recipient_id);
  if (!u) invalido('recipient_id', 'INVALID_USER', 'Invalid user'); if (u.id === d.bot.id) falha(400, 50033, 'Invalid Recipient(s)');
  let c = d.dmDe(u);
  if (!c) { c = { id: d.id(), type: 1, recipients: [u], last_message_id: null, flags: 0 }; d.dms.set(c.id, c); }
  return c;
});

// ---- mensagens ----
// Ler a mensagem de novo renova o link dos anexos, que vence em 24 h.
const renovar = (d, m) => { for (const a of m.attachments) { const cam = new URL(a.url).pathname; a.url = d.urlCdn(cam); } return m; };
r('GET', '/channels/:c/messages', (d, x) => {
  const { g, c } = canalDe(d, x.c, x.ator);
  const lim = Number(x.q.get('limit') ?? 50);
  if (!Number.isInteger(lim) || lim < 1 || lim > 100) invalido('limit', 'NUMBER_TYPE_MAX', 'int value should be less than or equal to 100.');
  if (g && !d.tem(g, x.ator, 'ReadMessageHistory', c)) return [];
  let l = [...d.msgs(c.id).values()].map((m) => renovar(d, m)).sort((a, b) => (BigInt(b.id) > BigInt(a.id) ? 1 : -1));
  const [antes, depois, volta] = ['before', 'after', 'around'].map((k) => x.q.get(k));
  if (antes) l = l.filter((m) => BigInt(m.id) < BigInt(antes));
  if (depois) return l.filter((m) => BigInt(m.id) > BigInt(depois)).slice(-lim);
  if (volta) { const i = l.findIndex((m) => BigInt(m.id) <= BigInt(volta)); return l.slice(Math.max(0, i - (lim >> 1)), i + (lim >> 1) + 1); }
  return l.slice(0, lim);
});
r('POST', '/channels/:c/messages/bulk-delete', (d, x) => {
  const { g, c } = canalDe(d, x.c, x.ator);
  if (!g) falha(403, 50003, 'Cannot execute action on a DM channel');
  exige(d, g, x.ator, 'ManageMessages', c);
  const ids = x.corpo.messages ?? [];
  if (ids.length < 2 || ids.length > 100) falha(400, 50016, 'Provided too few or too many messages to delete. Must provide at least 2 and fewer than 100 messages to delete.');
  if (new Set(ids).size !== ids.length) invalido('messages', 'SET_TYPE_ALREADY_CONTAINS_VALUE', 'The set already contains this value');
  if (ids.some((i) => d.agora() - d.dataDoId(i) > 14 * DIA)) falha(400, 50034, 'You can only bulk delete messages that are under 14 days old.');
  const achadas = ids.filter((i) => d.msgs(c.id).delete(i));
  if (achadas.length) { d.emitir('MESSAGE_DELETE_BULK', { ids: achadas, channel_id: c.id, guild_id: g.id }, { guild: g, canal: c }); d.auditar(g, 73, x.ator, c.id, { motivo: x.motivo, opcoes: { count: String(achadas.length) } }); }
});
r('POST', '/channels/:c/messages', (d, x) => {
  const k = canalDe(d, x.c, x.ator);
  podeEscrever(d, k, x.ator, x.corpo, x.arquivos);
  validarMensagem(x.corpo, { arquivos: x.arquivos });
  if ((x.corpo.flags ?? 0) & 64) invalido('flags', 'MESSAGE_FLAGS_INVALID', 'EPHEMERAL only on interactions');
  return criarMensagem(d, { ...k, autor: d.usuarios.get(x.ator), p: x.corpo, arquivos: x.arquivos, extra: { ...referencia(d, k, x.ator, x.corpo), ...(x.corpo.nonce ? { nonce: x.corpo.nonce } : {}) } });
});
r('GET', '/channels/:c/messages/pins', (d, x) => { const { c } = canalDe(d, x.c, x.ator); return { items: d.msgsDe(c, (m) => m.pinned).map((m) => ({ pinned_at: m.timestamp, message: m })), has_more: false }; });
r('GET', '/channels/:c/pins', (d, x) => { const { c } = canalDe(d, x.c, x.ator); return d.msgsDe(c, (m) => m.pinned); });
for (const rota of ['/channels/:c/messages/pins/:m', '/channels/:c/pins/:m']) for (const metodo of ['PUT', 'DELETE']) r(metodo, rota, (d, x) => {
  const { g, c } = canalDe(d, x.c, x.ator); if (g) exige(d, g, x.ator, 'PinMessages', c);
  const m = d.msgs(c.id).get(x.m) ?? sumiu('Message'); m.pinned = metodo === 'PUT';
  if (g) d.auditar(g, m.pinned ? 74 : 75, x.ator, m.author.id, { motivo: x.motivo, opcoes: { channel_id: c.id, message_id: m.id } });
  d.emitir('CHANNEL_PINS_UPDATE', { guild_id: g?.id, channel_id: c.id, last_pin_timestamp: d.iso() }, { guild: g, canal: c }); anunciar(d, g, c, m, 'MESSAGE_UPDATE');
});
r('GET', '/channels/:c/messages/:m', (d, x) => { const { g, c } = canalDe(d, x.c, x.ator); if (g && !d.tem(g, x.ator, 'ReadMessageHistory', c)) semAcesso(); return renovar(d, d.msgs(c.id).get(x.m) ?? sumiu('Message')); });
r('PATCH', '/channels/:c/messages/:m', (d, x) => {
  const { g, c } = canalDe(d, x.c, x.ator); const m = d.msgs(c.id).get(x.m) ?? sumiu('Message');
  if (m.author.id !== x.ator) falha(403, 50005, 'Cannot edit a message authored by another user');
  if (THREADS.includes(c.type) && c.thread_metadata.archived) falha(400, 50083, 'Thread is archived');
  editar(d, m, x.corpo, x.arquivos, g, c, x.ator); anunciar(d, g, c, m, 'MESSAGE_UPDATE'); return m;
});
r('DELETE', '/channels/:c/messages/:m', (d, x) => apagarMensagem(d, canalDe(d, x.c, x.ator), x.m, x.ator, x.motivo));
const reagir = (soma) => (d, x) => {
  const { g, c } = canalDe(d, x.c, x.ator); const m = d.msgs(c.id).get(x.m) ?? sumiu('Message');
  const quem = !x.u || x.u === '@me' ? x.ator : x.u; const nome = decodeURIComponent(x.e); const [n, id] = nome.split(':');
  if (quem !== x.ator) exige(d, g, x.ator, 'ManageMessages', c);
  const lista = m._reacoes ??= new Map(); const set = lista.get(nome) ?? new Set();
  if (soma && g) { exige(d, g, x.ator, 'ReadMessageHistory', c); if (!set.size) exige(d, g, x.ator, 'AddReactions', c); }
  if (soma) set.add(quem); else set.delete(quem);
  lista.set(nome, set);
  d.emitir(soma ? 'MESSAGE_REACTION_ADD' : 'MESSAGE_REACTION_REMOVE', { user_id: quem, channel_id: c.id, message_id: m.id, ...(g ? { guild_id: g.id, member: d.membro(g, quem) } : {}), emoji: { name: n, id: id ?? null }, burst: false, type: 0 }, { guild: g, canal: c });
};
r('PUT', '/channels/:c/messages/:m/reactions/:e/:u', reagir(true)); r('DELETE', '/channels/:c/messages/:m/reactions/:e/:u', reagir(false));
r('GET', '/channels/:c/messages/:m/reactions/:e', (d, x) => { const { c } = canalDe(d, x.c, x.ator); return [...((d.msgs(c.id).get(x.m) ?? sumiu('Message'))._reacoes?.get(decodeURIComponent(x.e)) ?? [])].map((u) => d.usuarios.get(u)); });
r('DELETE', '/channels/:c/messages/:m/reactions', (d, x) => { const { g, c } = canalDe(d, x.c, x.ator, 'ManageMessages'); (d.msgs(c.id).get(x.m) ?? sumiu('Message'))._reacoes = new Map(); d.emitir('MESSAGE_REACTION_REMOVE_ALL', { channel_id: c.id, message_id: x.m, guild_id: g.id }, { guild: g, canal: c }); });
r('POST', '/channels/:c/typing', (d, x) => { canalDe(d, x.c, x.ator); });

// ---- canais ----
r('GET', '/channels/:c', (d, x) => visivel(canalDe(d, x.c, x.ator).c));
r('PATCH', '/channels/:c', (d, x) => {
  const { g, c } = canalDe(d, x.c, x.ator); const p = x.corpo;
  if (!g) falha(403, 50003, 'Cannot execute action on a DM channel');
  validarCanal(p, c.type, true);
  if (THREADS.includes(c.type)) return editarThread(d, x, g, c, p);
  exige(d, g, x.ator, 'ManageChannels', c);
  if (p.permission_overwrites) { exige(d, g, x.ator, 'ManageRoles', c); p.permission_overwrites = conferirOverwrites(d, g, x.ator, p.permission_overwrites, c, c.permission_overwrites); }
  if (p.type !== undefined && p.type !== c.type && !([0, 5].includes(p.type) && [0, 5].includes(c.type) && g.features.includes('COMMUNITY'))) invalido('type', 'CHANNEL_TYPE_INVALID', 'Invalid channel type');
  if (p.parent_id) conferirPai(g, p.parent_id, c);
  if ((p.name !== undefined && nomeCanal(p.name, c.type) !== c.name) || (p.topic !== undefined && p.topic !== c.topic)) {
    c._trocas = [...(c._trocas ?? []).filter((t) => d.agora() - t < 600_000), d.agora()];
    if (c._trocas.length > 2) d.avisos.push(`#${c.name}: nome/tópico mudou mais de 2 vezes em 10 minutos; o Discord faria esperar.`);
  }
  const antes = structuredClone(c); const { permission_overwrites: ow, available_tags: tags, ...resto } = p;
  if (tags) c.available_tags = tags.map((t) => ({ moderated: false, emoji_id: null, emoji_name: null, ...t, id: t.id && c.available_tags.some((y) => y.id === t.id) ? t.id : d.id() }));
  for (const [k, v] of Object.entries(resto)) if (v !== undefined && k !== 'lock_permissions') c[k] = k === 'name' ? nomeCanal(v, c.type) : v;
  if (ow) c.permission_overwrites = ow;
  const mud = mudou(antes, c, Object.keys(resto).concat(tags ? ['available_tags'] : []));
  if (!mud.length && JSON.stringify(antes.permission_overwrites) === JSON.stringify(c.permission_overwrites)) return c;
  ev(d, g, 'CHANNEL_UPDATE', c);
  if (mud.length) d.auditar(g, 11, x.ator, c.id, { motivo: x.motivo, mudancas: mud });
  if (ow) for (const id of new Set([...antes.permission_overwrites, ...ow].map((o) => o.id))) auditarOw(d, g, x, c, antes.permission_overwrites.find((o) => o.id === id), ow.find((o) => o.id === id));
  return c;
});
function auditarOw(d, g, x, c, a, b) {
  if (JSON.stringify(a) === JSON.stringify(b)) return;
  const o = b ?? a;
  d.auditar(g, !a ? 13 : b ? 14 : 15, x.ator, c.id, { motivo: x.motivo, mudancas: mudou(a ?? {}, b ?? {}, a && b ? ['allow', 'deny'] : ['id', 'type', 'allow', 'deny']), opcoes: { id: o.id, type: String(o.type), ...(o.type === 0 ? { role_name: g.roles.get(o.id)?.name } : {}) } });
}
function conferirPai(g, id, c) {
  const pai = g.channels.get(id);
  if (!pai || pai.type !== 4) invalido('parent_id', 'CHANNEL_PARENT_INVALID_TYPE', 'Not a category');
  if ([...g.channels.values()].filter((y) => y.parent_id === id && y !== c).length >= 50) invalido('parent_id', 'CHANNEL_PARENT_MAX_CHANNELS', 'Maximum number of channels in category reached (50)');
}
r('DELETE', '/channels/:c', (d, x) => {
  const { g, c } = canalDe(d, x.c, x.ator);
  if (!g) return c;
  const thread = THREADS.includes(c.type);
  exige(d, g, x.ator, thread ? 'ManageThreads' : 'ManageChannels', c);
  if (g.features.includes('COMMUNITY') && [g.rules_channel_id, g.public_updates_channel_id].includes(c.id)) falha(400, 50074, 'Cannot delete a channel required for Community guilds');
  for (const [uid, v] of g.voice) if (v.channel_id === c.id) mudarVoz(d, g, uid, null);
  g.channels.delete(c.id); d.mensagens.delete(c.id);
  for (const o of [...g.channels.values()]) if (o.parent_id === c.id) { if (THREADS.includes(o.type)) { g.channels.delete(o.id); d.mensagens.delete(o.id); } else { o.parent_id = null; ev(d, g, 'CHANNEL_UPDATE', o); } }
  for (const [k, i] of g.invites) if (i.channel_id === c.id) g.invites.delete(k);
  for (const [k, w] of d.webhooks) if (w.channel_id === c.id) d.webhooks.delete(k);
  if (thread) d.emitir('THREAD_DELETE', { id: c.id, guild_id: g.id, parent_id: c.parent_id, type: c.type }, { guild: g });
  else d.emitir('CHANNEL_DELETE', c, { guild: g });
  d.auditar(g, thread ? 112 : 12, x.ator, c.id, { motivo: x.motivo, mudancas: mudou(c, {}, ['name', 'type', 'permission_overwrites', 'nsfw', 'rate_limit_per_user', 'flags']) });
  return c;
});
r('PUT', '/channels/:c/permissions/:o', (d, x) => {
  const { g, c } = canalDe(d, x.c, x.ator, 'ManageRoles');
  if (!g || THREADS.includes(c.type)) falha(403, 50024, 'Cannot execute action on this channel type');
  const antes = c.permission_overwrites.find((o) => o.id === x.o);
  if (x.corpo.type === 1 && !d.usuarios.has(x.o)) sumiu('User');
  const [novo] = conferirOverwrites(d, g, x.ator, [{ ...x.corpo, id: x.o }], c, c.permission_overwrites);
  if (JSON.stringify(antes) === JSON.stringify(novo)) return;
  c.permission_overwrites = [...c.permission_overwrites.filter((o) => o.id !== x.o), novo];
  ev(d, g, 'CHANNEL_UPDATE', c); auditarOw(d, g, x, c, antes, novo);
});
r('DELETE', '/channels/:c/permissions/:o', (d, x) => {
  const { g, c } = canalDe(d, x.c, x.ator, 'ManageRoles');
  const antes = c.permission_overwrites.find((o) => o.id === x.o);
  if (!antes) sumiu('Overwrite');
  conferirOverwrites(d, g, x.ator, [{ id: x.o, type: antes.type }], c, c.permission_overwrites);
  c.permission_overwrites = c.permission_overwrites.filter((o) => o !== antes);
  ev(d, g, 'CHANNEL_UPDATE', c); auditarOw(d, g, x, c, antes);
});
r('GET', '/guilds/:g/channels', (d, x) => [...guild(d, x.g, x.ator).channels.values()].filter((c) => !THREADS.includes(c.type)));
r('POST', '/guilds/:g/channels', (d, x) => {
  const g = guild(d, x.g, x.ator); const p = x.corpo; const tipo = p.type ?? 0;
  const pai = p.parent_id ? g.channels.get(p.parent_id) : null;
  exige(d, g, x.ator, 'ManageChannels'); if (pai) exige(d, g, x.ator, 'ManageChannels', pai);
  validarCanal(p, tipo, false);
  if (![0, 2, 4, 5, 13, 15, 16].includes(tipo)) invalido('type', 'BASE_TYPE_CHOICES', 'Invalid channel type.');
  if ([5, 13, 15, 16].includes(tipo) && !g.features.includes('COMMUNITY')) invalido('type', 'BASE_TYPE_CHOICES', 'Value must be one of {0, 2, 4, 6, 14}.');
  if (p.parent_id) { if (tipo === 4) invalido('parent_id', 'CHANNEL_PARENT_INVALID', 'Categories cannot have subcategories'); conferirPai(g, p.parent_id); }
  if ([...g.channels.values()].filter((c) => !THREADS.includes(c.type)).length >= 500) falha(400, 30013, 'Maximum number of guild channels reached (500)');
  const ow = p.permission_overwrites ? conferirOverwrites(d, g, x.ator, p.permission_overwrites) : structuredClone(pai?.permission_overwrites ?? []);
  // Visto no Discord de verdade: dentro de uma categoria, o que difere dela só pode mexer em permissões que quem cria tem na própria categoria.
  if (pai && p.permission_overwrites && !(R.base(g, x.ator) & P.Administrator)) { const la = pai.permission_overwrites ?? []; for (const id of new Set([...ow, ...la].map((o) => o.id))) { const [n, v] = [ow, la].map((l) => l.find((o) => o.id === id)); const mexe = (R.bits(n?.allow) ^ R.bits(v?.allow)) | (R.bits(n?.deny) ^ R.bits(v?.deny)); for (const [nome, bit] of Object.entries(P)) if (mexe & bit && !d.tem(g, x.ator, nome, pai)) semPerm(); } }
  const { permission_overwrites: _, type: _t, name, parent_id: _p, position, available_tags: tags, ...resto } = p;
  const c = d.criarCanal(g, { nome: nomeCanal(name, tipo), tipo, pai: p.parent_id ?? null, ...Object.fromEntries(Object.entries(resto).filter(([, v]) => v != null)) });
  c.permission_overwrites = ow; if (position != null) c.position = position; if (tags) c.available_tags = tags.map((t) => ({ moderated: false, emoji_id: null, emoji_name: null, ...t, id: d.id() }));
  ev(d, g, 'CHANNEL_CREATE', c);
  d.auditar(g, 10, x.ator, c.id, { motivo: x.motivo, mudancas: mudou({}, c, ['name', 'type', 'permission_overwrites', 'nsfw']) });
  return c;
});
r('PATCH', '/guilds/:g/channels', (d, x) => {
  const g = guild(d, x.g, x.ator); exige(d, g, x.ator, 'ManageChannels');
  if (!Array.isArray(x.corpo)) invalido('_errors', 'LIST_TYPE_CONVERT', 'Only iterables may be used in a ListType');
  if (x.corpo.filter((p) => p.parent_id !== undefined && p.parent_id !== g.channels.get(p.id)?.parent_id).length > 1) falha(400, 40009, 'Only one channel can have a parent_id modified at a time');
  for (const p of x.corpo) {
    const c = g.channels.get(p.id) ?? sumiu('Channel'); const antes = JSON.stringify(c);
    if (p.position != null) c.position = p.position; if (p.parent_id !== undefined) { if (p.parent_id) conferirPai(g, p.parent_id, c); c.parent_id = p.parent_id; if (p.lock_permissions && p.parent_id) c.permission_overwrites = structuredClone(g.channels.get(p.parent_id).permission_overwrites); }
    if (JSON.stringify(c) !== antes) ev(d, g, 'CHANNEL_UPDATE', c);
  }
});

// ---- threads ----
function criarThread(d, g, pai, dono, { nome, tipo, id = d.id(), arquivo = pai.default_auto_archive_duration ?? 4320, tags = [], slow = 0, convidavel }) {
  const c = { id, guild_id: g.id, parent_id: pai.id, owner_id: dono, name: nome, type: tipo, last_message_id: null, message_count: 0, total_message_sent: 0, member_count: 1, rate_limit_per_user: slow, flags: 0, applied_tags: tags, thread_metadata: { archived: false, archive_timestamp: d.iso(), auto_archive_duration: arquivo, locked: false, create_timestamp: d.iso(), ...(tipo === 12 ? { invitable: convidavel ?? true } : {}) }, _membros: new Set([dono]) };
  g.channels.set(id, c); return c;
}
const anunciarThread = (d, g, c, ator, motivo) => {
  if (d.tem(g, d.bot.id, 'ViewChannel', c)) d.emitir('THREAD_CREATE', { ...c, newly_created: true }, { guild: g, canal: c });
  d.auditar(g, 110, ator, c.id, { motivo, mudancas: mudou({}, c, ['name', 'type']) });
};
const novaThread = (d, x) => {
  const { g, c } = canalDe(d, x.c, x.ator); const p = x.corpo; const forum = [15, 16].includes(c.type);
  const e = new Erros(); texto(e, 'name', p.name, { min: 1, max: 100, obrigatorio: true }); e.lancar(); validarCanal(p, 11, true);
  if (!g || (!forum && ![0, 5].includes(c.type))) falha(400, 50024, 'Cannot execute action on this channel type');
  if (forum) {
    exige(d, g, x.ator, 'SendMessages', c);
    if (!p.message) invalido('message', 'BASE_TYPE_REQUIRED', 'This field is required');
    if (c.flags & 16 && !p.applied_tags?.length) falha(400, 40067, 'A tag is required to create a forum post in this channel');
    if (p.applied_tags?.length > 5) invalido('applied_tags', 'BASE_TYPE_MAX_LENGTH', 'Must be 5 or fewer in length.');
    if (p.applied_tags?.some((t) => !c.available_tags.some((y) => y.id === t))) falha(404, 10087, 'Unknown Tag');
    if (p.message.embeds?.length) exige(d, g, x.ator, 'EmbedLinks', c); if (x.arquivos.length) exige(d, g, x.ator, 'AttachFiles', c);
    validarMensagem(p.message, { arquivos: x.arquivos });
    const id = d.id(); const t = criarThread(d, g, c, x.ator, { nome: p.name, tipo: 11, id, arquivo: p.auto_archive_duration ?? undefined, tags: p.applied_tags ?? [] });
    anunciarThread(d, g, t, x.ator, x.motivo);
    const m = criarMensagem(d, { g, c: t, autor: d.usuarios.get(x.ator), p: p.message, arquivos: x.arquivos, guardar: false });
    m.id = id; m.position = 0; d.msgs(t.id).set(id, m); t.last_message_id = id; anunciar(d, g, t, m, 'MESSAGE_CREATE');
    return { ...t, message: m };
  }
  const deMsg = x.m && (d.msgs(c.id).get(x.m) ?? sumiu('Message'));
  const tipo = deMsg ? (c.type === 5 ? 10 : 11) : p.type ?? 12;
  exige(d, g, x.ator, tipo === 12 ? 'CreatePrivateThreads' : 'CreatePublicThreads', c);
  if (deMsg && g.channels.has(x.m)) falha(400, 160004, 'A thread has already been created for this message');
  const t = criarThread(d, g, c, x.ator, { nome: p.name, tipo, id: x.m, arquivo: p.auto_archive_duration ?? undefined, slow: p.rate_limit_per_user ?? 0, convidavel: p.invitable });
  if (deMsg) deMsg.flags |= 32;
  anunciarThread(d, g, t, x.ator, x.motivo);
  if (deMsg) anunciar(d, g, c, deMsg, 'MESSAGE_UPDATE');
  return t;
};
r('POST', '/channels/:c/threads', novaThread); r('POST', '/channels/:c/messages/:m/threads', novaThread);
function editarThread(d, x, g, c, p) {
  const soAbrir = Object.keys(p).filter((k) => p[k] !== undefined).every((k) => k === 'archived') && p.archived === false && !c.thread_metadata.locked;
  const dono = c.owner_id === x.ator && !('locked' in p && p.locked !== undefined) && !c.thread_metadata.locked && p.rate_limit_per_user === undefined;
  if (soAbrir) exige(d, g, x.ator, 'SendMessagesInThreads', c); else if (!dono) exige(d, g, x.ator, 'ManageThreads', c);
  if (c.thread_metadata.archived && p.archived !== false && Object.keys(p).some((k) => !['archived', 'locked'].includes(k) && p[k] !== undefined)) falha(400, 50083, 'Thread is archived');
  if (p.applied_tags?.some((t) => !g.channels.get(c.parent_id).available_tags?.some((y) => y.id === t))) falha(404, 10087, 'Unknown Tag');
  const antes = structuredClone(c); const md = c.thread_metadata;
  for (const k of ['archived', 'locked', 'auto_archive_duration', 'invitable']) if (p[k] !== undefined) { if (k === 'archived' && md.archived !== p[k]) md.archive_timestamp = d.iso(); md[k] = p[k]; }
  for (const k of ['name', 'rate_limit_per_user', 'applied_tags', 'flags']) if (p[k] !== undefined) c[k] = p[k];
  const mud = [...mudou(antes, c, ['name', 'rate_limit_per_user', 'applied_tags']), ...mudou(antes.thread_metadata, md, ['archived', 'locked', 'auto_archive_duration'])];
  if (mud.length) { ev(d, g, 'THREAD_UPDATE', c); d.auditar(g, 111, x.ator, c.id, { motivo: x.motivo, mudancas: mud }); }
  return c;
}
r('GET', '/guilds/:g/threads/active', (d, x) => { const g = guild(d, x.g, x.ator); const threads = [...g.channels.values()].filter((c) => THREADS.includes(c.type) && !c.thread_metadata.archived && d.tem(g, x.ator, 'ViewChannel', c)); return { threads, members: threads.filter((t) => t._membros.has(x.ator)).map((t) => ({ id: t.id, user_id: x.ator, join_timestamp: d.iso(), flags: 0 })) }; });
r('GET', '/channels/:c/threads/archived/:tipo', (d, x) => {
  const { g, c } = canalDe(d, x.c, x.ator, 'ReadMessageHistory', ...(x.tipo === 'private' ? ['ManageThreads'] : [])); const antes = x.q.get('before'); const lim = Number(x.q.get('limit') ?? 50);
  const l = [...g.channels.values()].filter((t) => t.parent_id === c.id && THREADS.includes(t.type) && t.thread_metadata.archived && (x.tipo === 'private') === (t.type === 12) && (!antes || Date.parse(t.thread_metadata.archive_timestamp) < Date.parse(antes))).sort((a, b) => Date.parse(b.thread_metadata.archive_timestamp) - Date.parse(a.thread_metadata.archive_timestamp));
  return { threads: l.slice(0, lim), members: [], has_more: l.length > lim };
});
r('GET', '/channels/:c/thread-members', (d, x) => [...canalDe(d, x.c, x.ator).c._membros].map((u) => ({ id: x.c, user_id: u, join_timestamp: d.iso(), flags: 0 })));
const membroThread = (soma) => (d, x) => {
  const { g, c } = canalDe(d, x.c, x.ator); const u = x.u === '@me' ? x.ator : x.u;
  if (soma && u !== x.ator) { exige(d, g, x.ator, 'SendMessagesInThreads', c); if (!d.tem(g, u, 'ViewChannel', g.channels.get(c.parent_id))) semAcesso(); } if (!soma && u !== x.ator && c.owner_id !== x.ator) exige(d, g, x.ator, 'ManageThreads', c);
  if (c.thread_metadata.archived) falha(400, 50083, 'Thread is archived');
  if (soma) c._membros.add(u); else c._membros.delete(u); c.member_count = c._membros.size;
  d.emitir('THREAD_MEMBERS_UPDATE', { id: c.id, guild_id: g.id, member_count: c.member_count, ...(soma ? { added_members: [{ id: c.id, user_id: u, join_timestamp: d.iso(), flags: 0, member: d.membro(g, u) }] } : { removed_member_ids: [u] }) }, { guild: g });
};
r('PUT', '/channels/:c/thread-members/:u', membroThread(true)); r('DELETE', '/channels/:c/thread-members/:u', membroThread(false));

// ---- servidor e cargos ----
r('GET', '/guilds/:g', (d, x) => { const g = guild(d, x.g, x.ator); return { ...guildSimples(d, g), approximate_member_count: g.members.size, approximate_presence_count: 1 }; });
r('PATCH', '/guilds/:g', (d, x) => {
  const g = guild(d, x.g, x.ator); exige(d, g, x.ator, 'ManageGuild');
  const e = new Erros(); texto(e, 'name', x.corpo.name, { min: 2, max: 100 }); inteiro(e, 'verification_level', x.corpo.verification_level, 0, 4); inteiro(e, 'explicit_content_filter', x.corpo.explicit_content_filter, 0, 2); inteiro(e, 'default_message_notifications', x.corpo.default_message_notifications, 0, 1); e.lancar();
  if (x.corpo.features && x.corpo.features.includes('COMMUNITY') !== g.features.includes('COMMUNITY')) exige(d, g, x.ator, 'Administrator');
  const antes = { ...g }; for (const [k, v] of Object.entries(x.corpo)) if (v !== undefined) g[k] = v;
  const mud = mudou(antes, g, Object.keys(x.corpo)); if (mud.length) { d.emitir('GUILD_UPDATE', guildSimples(d, g), { guild: g }); d.auditar(g, 1, x.ator, g.id, { motivo: x.motivo, mudancas: mud }); }
  return guildSimples(d, g);
});
r('PUT', '/guilds/:g/incident-actions', (d, x) => {
  const g = guild(d, x.g, x.ator); exige(d, g, x.ator, 'ManageGuild');
  for (const k of ['invites_disabled_until', 'dms_disabled_until']) if (x.corpo[k] && Date.parse(x.corpo[k]) > d.agora() + DIA + 1000) invalido(k, 'GUILD_INCIDENTS_ACTION_TOO_LONG', 'Must be at most 24 hours in the future');
  g.incidents_data = { ...(g.incidents_data ?? { invites_disabled_until: null, dms_disabled_until: null, dm_spam_detected_at: null, raid_detected_at: null }), ...x.corpo }; d.emitir('GUILD_UPDATE', guildSimples(d, g), { guild: g }); return g.incidents_data;
});
r('GET', '/guilds/:g/roles', (d, x) => [...guild(d, x.g, x.ator).roles.values()]);
r('GET', '/guilds/:g/roles/member-counts', (d, x) => { const g = guild(d, x.g, x.ator); return Object.fromEntries([...g.roles.keys()].filter((id) => id !== g.id).map((id) => [id, [...g.members.values()].filter((m) => m.roles.includes(id)).length])); });
r('GET', '/guilds/:g/roles/:r', (d, x) => guild(d, x.g, x.ator).roles.get(x.r) ?? sumiu('Role'));
const permsDeCargo = (d, g, ator, novas, antigas = 0n) => { if ((R.bits(novas) ^ antigas) & ~R.base(g, ator)) semPerm(); };
const validarCargo = (g, p) => { const e = new Erros(); texto(e, 'name', p.name, { max: 100 }); inteiro(e, 'color', p.color, 0, 0xffffff); for (const k of ['primary_color', 'secondary_color', 'tertiary_color']) inteiro(e, `colors.${k}`, p.colors?.[k], 0, 0xffffff); e.lancar(); if (p.icon || p.unicode_emoji) if (!g.features.includes('ROLE_ICONS')) falha(403, 50101, 'This server needs more boosts to perform this action'); if (p.colors?.secondary_color != null && !g.features.includes('ENHANCED_ROLE_COLORS')) falha(403, 50101, 'This server needs more boosts to perform this action'); };
r('POST', '/guilds/:g/roles', (d, x) => {
  const g = guild(d, x.g, x.ator); const p = x.corpo; exige(d, g, x.ator, 'ManageRoles'); validarCargo(g, p);
  const perms = p.permissions ?? g.roles.get(g.id).permissions; if (p.permissions != null) permsDeCargo(d, g, x.ator, perms);
  if (g.roles.size >= 250) falha(400, 30005, 'Maximum number of guild roles reached (250)');
  const c = d.criarCargo(g, { nome: p.name ?? 'new role', permissoes: perms, cor: p.colors?.primary_color ?? p.color ?? 0, hoist: p.hoist ?? false, mencionavel: p.mentionable ?? false, posicao: 1 });
  d.emitir('GUILD_ROLE_CREATE', { guild_id: g.id, role: c }, { guild: g }); d.auditar(g, 30, x.ator, c.id, { motivo: x.motivo, mudancas: mudou({}, c, ['name', 'permissions', 'color', 'hoist', 'mentionable']) }); return c;
});
r('PATCH', '/guilds/:g/roles', (d, x) => {
  const g = guild(d, x.g, x.ator); exige(d, g, x.ator, 'ManageRoles'); const topo = R.maisAlto(g, x.ator).position;
  for (const p of x.corpo) { const c = g.roles.get(p.id) ?? sumiu('Role'); if (p.position !== c.position && (!R.abaixo(g, x.ator, c) || (x.ator !== g.owner_id && p.position >= topo))) semPerm(); }
  for (const p of x.corpo) { const c = g.roles.get(p.id); if (c.position !== p.position) { c.position = p.position; d.emitir('GUILD_ROLE_UPDATE', { guild_id: g.id, role: c }, { guild: g }); } }
  return [...g.roles.values()];
});
r('PATCH', '/guilds/:g/roles/:r', (d, x) => {
  const g = guild(d, x.g, x.ator); const c = g.roles.get(x.r) ?? sumiu('Role'); const p = x.corpo;
  exige(d, g, x.ator, 'ManageRoles'); if (c.id !== g.id && !R.abaixo(g, x.ator, c)) semPerm(); validarCargo(g, p);
  if (p.permissions != null) permsDeCargo(d, g, x.ator, p.permissions, R.bits(c.permissions));
  const antes = structuredClone(c); for (const k of ['name', 'permissions', 'hoist', 'mentionable', 'colors', 'icon', 'unicode_emoji']) if (p[k] !== undefined) c[k] = k === 'permissions' ? String(R.bits(p[k])) : p[k];
  if (p.color != null) { c.color = p.color; c.colors.primary_color = p.color; } else if (p.colors) c.color = p.colors.primary_color;
  const mud = mudou(antes, c, ['name', 'permissions', 'hoist', 'mentionable', 'color']);
  if (mud.length) { d.emitir('GUILD_ROLE_UPDATE', { guild_id: g.id, role: c }, { guild: g }); d.auditar(g, 31, x.ator, c.id, { motivo: x.motivo, mudancas: mud }); } return c;
});
r('DELETE', '/guilds/:g/roles/:r', (d, x) => {
  const g = guild(d, x.g, x.ator); const c = g.roles.get(x.r) ?? sumiu('Role');
  exige(d, g, x.ator, 'ManageRoles'); if (!R.abaixo(g, x.ator, c)) semPerm(); if (c.managed || c.id === g.id) falha(400, 50028, 'Invalid Role');
  g.roles.delete(c.id); for (const m of g.members.values()) m.roles = m.roles.filter((i) => i !== c.id);
  for (const k of g.channels.values()) if (k.permission_overwrites) k.permission_overwrites = k.permission_overwrites.filter((o) => o.id !== c.id);
  d.emitir('GUILD_ROLE_DELETE', { guild_id: g.id, role_id: c.id }, { guild: g }); d.auditar(g, 32, x.ator, c.id, { motivo: x.motivo, mudancas: mudou(c, {}, ['name', 'permissions', 'color', 'hoist', 'mentionable']) });
});

// ---- membros ----
const alvoMembro = (d, x) => { const g = guild(d, x.g, x.ator); const uid = x.u === '@me' ? x.ator : x.u; return { g, uid, m: g.members.get(uid) ?? sumiu('Member') }; };
r('GET', '/guilds/:g/members', (d, x) => { const g = guild(d, x.g, x.ator); if (!(d.intents & 2)) semAcesso(); const l = Number(x.q.get('limit') ?? 1); if (l < 1 || l > 1000) invalido('limit', 'NUMBER_TYPE_MAX', 'int value should be less than or equal to 1000.'); const dep = BigInt(x.q.get('after') ?? 0); return [...g.members.keys()].filter((i) => BigInt(i) > dep).sort((a, b) => (BigInt(a) > BigInt(b) ? 1 : -1)).slice(0, l).map((i) => d.membro(g, i)); });
r('GET', '/guilds/:g/members/search', (d, x) => { const g = guild(d, x.g, x.ator); const q = x.q.get('query').toLowerCase(); return [...g.members.keys()].filter((i) => d.usuarios.get(i).username.toLowerCase().startsWith(q) || g.members.get(i).nick?.toLowerCase().startsWith(q)).slice(0, Number(x.q.get('limit') ?? 1)).map((i) => d.membro(g, i)); });
r('GET', '/guilds/:g/members/:u', (d, x) => { const { g, uid } = alvoMembro(d, x); return d.membro(g, uid); });
r('PATCH', '/guilds/:g/members/:u', (d, x) => {
  const { g, uid, m } = alvoMembro(d, x); const p = x.corpo; const eu = uid === x.ator; const antes = structuredClone(m); const acima = !eu && !R.podeAgirSobre(g, x.ator, uid);
  if (p.nick !== undefined) { if (!(eu && d.tem(g, x.ator, 'ChangeNickname'))) { exige(d, g, x.ator, 'ManageNicknames'); if (acima || uid === g.owner_id && !eu) semPerm(); } const e = new Erros(); texto(e, 'nick', p.nick, { max: 32 }); e.lancar(); }
  if (p.roles !== undefined) {
    exige(d, g, x.ator, 'ManageRoles'); if (!Array.isArray(p.roles)) invalido('roles', 'LIST_TYPE_CONVERT', 'Only iterables may be used in a ListType');
    p.roles = [...new Set(p.roles)].filter((i) => i !== g.id);
    for (const i of p.roles) if (!g.roles.has(i)) invalido('roles.0', 'INVALID_ROLE', `Unknown role ${i}`);
    for (const i of new Set([...p.roles, ...m.roles])) if (p.roles.includes(i) !== m.roles.includes(i)) { const c = g.roles.get(i); if (c.managed || !R.abaixo(g, x.ator, c)) semPerm(); }
  }
  if (p.communication_disabled_until !== undefined) {
    exige(d, g, x.ator, 'ModerateMembers'); if (eu || acima || uid === g.owner_id || (p.communication_disabled_until && R.base(g, uid) & P.Administrator)) semPerm();
    if (p.communication_disabled_until && !(Date.parse(p.communication_disabled_until) <= d.agora() + 28 * DIA + 2000)) invalido('communication_disabled_until', 'GUILD_COMMUNICATION_DISABLED_TOO_LONG', 'Cannot time out a member for longer than 28 days.');
  }
  const v = g.voice.get(uid);
  if (['channel_id', 'mute', 'deaf'].some((k) => p[k] !== undefined) && !v) falha(400, 40032, 'Target user is not connected to voice.');
  if (p.mute !== undefined) exige(d, g, x.ator, 'MuteMembers'); if (p.deaf !== undefined) exige(d, g, x.ator, 'DeafenMembers');
  if (p.channel_id !== undefined) { exige(d, g, x.ator, 'MoveMembers', g.channels.get(v.channel_id)); if (p.channel_id) { const c = g.channels.get(p.channel_id); if (!c || !VOZ.includes(c.type)) invalido('channel_id', 'CHANNEL_NOT_VOICE', 'Invalid voice channel'); exige(d, g, x.ator, 'Connect', c); exige(d, g, x.ator, 'MoveMembers', c); } }
  for (const k of ['nick', 'roles', 'mute', 'deaf', 'flags']) if (p[k] !== undefined) m[k] = k === 'nick' ? p[k] || null : p[k];
  if (p.communication_disabled_until !== undefined) m.communication_disabled_until = p.communication_disabled_until ? d.iso(Date.parse(p.communication_disabled_until)) : null;
  const mud = mudou(antes, m, ['nick', 'mute', 'deaf', 'communication_disabled_until']);
  if (mud.length || JSON.stringify(antes.roles) !== JSON.stringify(m.roles)) atualizarMembro(d, g, uid);
  if (mud.length) d.auditar(g, 24, x.ator, uid, { motivo: x.motivo, mudancas: mud });
  auditarCargos(d, g, x, uid, antes.roles, m.roles);
  if (p.channel_id !== undefined && p.channel_id !== v.channel_id) { mudarVoz(d, g, uid, p.channel_id); d.auditar(g, p.channel_id ? 26 : 27, x.ator, null, { motivo: x.motivo, opcoes: { count: '1', ...(p.channel_id ? { channel_id: p.channel_id } : {}) } }); } else if (p.mute !== undefined || p.deaf !== undefined) mudarVoz(d, g, uid, v.channel_id);
  return d.membro(g, uid);
});
function auditarCargos(d, g, x, uid, antes, depois) {
  const f = (l) => l.map((i) => ({ id: i, name: g.roles.get(i)?.name }));
  const mais = depois.filter((i) => !antes.includes(i)); const menos = antes.filter((i) => !depois.includes(i));
  const mudancas = [...(mais.length ? [{ key: '$add', new_value: f(mais) }] : []), ...(menos.length ? [{ key: '$remove', new_value: f(menos) }] : [])];
  if (mudancas.length) d.auditar(g, 25, x.ator, uid, { motivo: x.motivo, mudancas });
}
const cargoDeMembro = (soma) => (d, x) => {
  const { g, uid, m } = alvoMembro(d, x); const c = g.roles.get(x.r) ?? sumiu('Role'); exige(d, g, x.ator, 'ManageRoles'); if (c.managed || c.id === g.id || !R.abaixo(g, x.ator, c)) semPerm();
  if (m.roles.includes(c.id) === soma) return;
  const antes = m.roles; m.roles = soma ? [...antes, c.id] : antes.filter((i) => i !== c.id); atualizarMembro(d, g, uid); auditarCargos(d, g, x, uid, antes, m.roles);
};
r('PUT', '/guilds/:g/members/:u/roles/:r', cargoDeMembro(true)); r('DELETE', '/guilds/:g/members/:u/roles/:r', cargoDeMembro(false));
function remover(d, g, uid) {
  if (g.voice.has(uid)) mudarVoz(d, g, uid, null);
  g.members.delete(uid); d.emitir('GUILD_MEMBER_REMOVE', { guild_id: g.id, user: d.usuarios.get(uid) }, { guild: g });
}
r('DELETE', '/guilds/:g/members/:u', (d, x) => { const { g, uid } = alvoMembro(d, x); exige(d, g, x.ator, 'KickMembers'); if (!R.podeAgirSobre(g, x.ator, uid)) semPerm(); remover(d, g, uid); d.auditar(g, 20, x.ator, uid, { motivo: x.motivo }); });
function mudarVoz(d, g, uid, canalId, extra = {}) {
  const m = g.members.get(uid); const ant = g.voice.get(uid);
  const v = { guild_id: g.id, user_id: uid, session_id: ant?.session_id ?? d.id(), deaf: m.deaf, mute: m.mute, self_deaf: false, self_mute: false, self_video: false, suppress: false, request_to_speak_timestamp: null, ...ant, ...extra, channel_id: canalId };
  v.deaf = m.deaf; v.mute = m.mute; if (canalId) g.voice.set(uid, v); else g.voice.delete(uid);
  d.emitir('VOICE_STATE_UPDATE', { ...v, member: d.membro(g, uid) }, { guild: g });
}

// ---- banimentos ----
const banObj = (d, g, u) => ({ reason: g.bans.get(u), user: d.usuarios.get(u) });
r('GET', '/guilds/:g/bans', (d, x) => { const g = guild(d, x.g, x.ator); if (!d.tem(g, x.ator, 'BanMembers') && !d.tem(g, x.ator, 'ViewAuditLog')) semPerm(); let l = [...g.bans.keys()].sort((a, b) => (BigInt(a) > BigInt(b) ? 1 : -1)); const lim = Number(x.q.get('limit') ?? 1000); const [ant, dep] = [x.q.get('before'), x.q.get('after')]; if (ant) l = l.filter((i) => BigInt(i) < BigInt(ant)).slice(-lim); else if (dep) l = l.filter((i) => BigInt(i) > BigInt(dep)); return l.slice(0, lim).map((u) => banObj(d, g, u)); });
r('GET', '/guilds/:g/bans/:u', (d, x) => { const g = guild(d, x.g, x.ator); if (!d.tem(g, x.ator, 'BanMembers') && !d.tem(g, x.ator, 'ViewAuditLog')) semPerm(); if (!g.bans.has(x.u)) sumiu('Ban'); return banObj(d, g, x.u); });
function banir(d, g, uid, x, segundos = 0) {
  if (!d.usuarios.has(uid)) sumiu('User');
  if (uid === g.owner_id || (g.members.has(uid) && !R.podeAgirSobre(g, x.ator, uid))) semPerm();
  if (g.bans.has(uid)) return;
  g.bans.set(uid, x.motivo ?? null);
  d.emitir('GUILD_BAN_ADD', { guild_id: g.id, user: d.usuarios.get(uid) }, { guild: g });
  if (g.members.has(uid)) remover(d, g, uid);
  d.auditar(g, 22, x.ator, uid, { motivo: x.motivo });
  if (segundos) for (const c of g.channels.values()) { const ids = d.msgsDe(c, (m) => m.author.id === uid && !m.webhook_id && d.agora() - d.dataDoId(m.id) < segundos * 1000).map((m) => m.id); if (ids.length) { ids.forEach((i) => d.msgs(c.id).delete(i)); d.emitir('MESSAGE_DELETE_BULK', { ids, channel_id: c.id, guild_id: g.id }, { guild: g, canal: c }); } }
}
const segundosBan = (v) => { const e = new Erros(); inteiro(e, 'delete_message_seconds', v, 0, 604800); e.lancar(); return v ?? 0; };
r('PUT', '/guilds/:g/bans/:u', (d, x) => { const g = guild(d, x.g, x.ator); exige(d, g, x.ator, 'BanMembers'); banir(d, g, x.u, x, segundosBan(x.corpo.delete_message_seconds)); });
r('DELETE', '/guilds/:g/bans/:u', (d, x) => { const g = guild(d, x.g, x.ator); exige(d, g, x.ator, 'BanMembers'); if (!g.bans.delete(x.u)) sumiu('Ban'); d.emitir('GUILD_BAN_REMOVE', { guild_id: g.id, user: d.usuarios.get(x.u) }, { guild: g }); d.auditar(g, 23, x.ator, x.u, { motivo: x.motivo }); });
r('POST', '/guilds/:g/bulk-ban', (d, x) => {
  const g = guild(d, x.g, x.ator); exige(d, g, x.ator, 'BanMembers'); exige(d, g, x.ator, 'ManageGuild'); const ids = x.corpo.user_ids ?? []; if (ids.length < 1 || ids.length > 200) invalido('user_ids', 'BASE_TYPE_BAD_LENGTH', 'Must be between 1 and 200 in length.');
  const ok = []; const nao = []; for (const u of ids) { try { banir(d, g, u, x, segundosBan(x.corpo.delete_message_seconds)); ok.push(u); } catch { nao.push(u); } } if (!ok.length) falha(400, 500000, 'Failed to ban users'); return { banned_users: ok, failed_users: nao };
});

// ---- convites, auditoria, automod, webhooks ----
const conviteObj = (d, i) => ({ ...i, expires_at: i.max_age ? d.iso(Date.parse(i.created_at) + i.max_age * 1000) : null });
const limparConvites = (d, g) => { for (const [k, i] of g.invites) if (i.max_age && Date.parse(i.created_at) + i.max_age * 1000 <= d.agora()) g.invites.delete(k); };
r('POST', '/channels/:c/invites', (d, x) => {
  const { g, c } = canalDe(d, x.c, x.ator, 'CreateInstantInvite'); const p = x.corpo; const e = new Erros(); inteiro(e, 'max_age', p.max_age, 0, 604800); inteiro(e, 'max_uses', p.max_uses, 0, 100); e.lancar();
  limparConvites(d, g); if (g.invites.size >= 1000) falha(400, 30016, 'Maximum number of invites reached (1000)');
  const code = Math.random().toString(36).slice(2, 10).padEnd(8, 'x');
  const i = { type: 0, code, guild_id: g.id, channel_id: c.id, guild: { id: g.id, name: g.name, icon: null, splash: null, banner: null, description: null, features: g.features, verification_level: g.verification_level, vanity_url_code: null, nsfw_level: 0, premium_subscription_count: 0 }, channel: { id: c.id, name: c.name, type: c.type }, inviter: d.usuarios.get(x.ator), uses: 0, max_uses: p.max_uses ?? 0, max_age: p.max_age ?? 86400, temporary: p.temporary ?? false, created_at: d.iso() };
  g.invites.set(code, i); d.emitir('INVITE_CREATE', { ...conviteObj(d, i), guild: undefined, channel: undefined }, { guild: g, canal: c }); d.auditar(g, 40, x.ator, null, { motivo: x.motivo, mudancas: mudou({}, i, ['code', 'channel_id', 'max_uses', 'max_age']) }); return conviteObj(d, i);
});
r('GET', '/channels/:c/invites', (d, x) => { const { g, c } = canalDe(d, x.c, x.ator, 'ManageChannels'); limparConvites(d, g); return [...g.invites.values()].filter((i) => i.channel_id === c.id).map((i) => conviteObj(d, i)); });
r('GET', '/guilds/:g/invites', (d, x) => { const g = guild(d, x.g, x.ator); if (!d.tem(g, x.ator, 'ManageGuild') && !d.tem(g, x.ator, 'ViewAuditLog')) semPerm(); limparConvites(d, g); return [...g.invites.values()].map((i) => conviteObj(d, i)); });
const acharConvite = (d, code) => { for (const g of d.guilds.values()) { limparConvites(d, g); if (g.invites.has(code)) return { g, i: g.invites.get(code) }; } return sumiu('Invite'); };
r('GET', '/invites/:code', (d, x) => conviteObj(d, acharConvite(d, x.code).i));
r('DELETE', '/invites/:code', (d, x) => { const { g, i } = acharConvite(d, x.code); if (!d.tem(g, x.ator, 'ManageGuild') && !d.tem(g, x.ator, 'ManageChannels', g.channels.get(i.channel_id))) semPerm(); g.invites.delete(i.code); d.emitir('INVITE_DELETE', { guild_id: g.id, channel_id: i.channel_id, code: i.code }, { guild: g, canal: g.channels.get(i.channel_id) }); d.auditar(g, 42, x.ator, null, { motivo: x.motivo, mudancas: mudou(i, {}, ['code', 'channel_id', 'uses']) }); return conviteObj(d, i); });
r('GET', '/guilds/:g/vanity-url', (d, x) => { const g = guild(d, x.g, x.ator); exige(d, g, x.ator, 'ManageGuild'); if (!g.features.includes('VANITY_URL')) semAcesso(); return { code: g.vanity_url_code, uses: 0 }; });
r('GET', '/guilds/:g/audit-logs', (d, x) => {
  const g = guild(d, x.g, x.ator); exige(d, g, x.ator, 'ViewAuditLog'); const lim = Number(x.q.get('limit') ?? 50); if (lim < 1 || lim > 100) invalido('limit', 'NUMBER_TYPE_MAX', 'int value should be less than or equal to 100.');
  const [quem, tipo, ant, dep] = ['user_id', 'action_type', 'before', 'after'].map((k) => x.q.get(k));
  const l = g.auditoria.filter((e) => (!quem || e.user_id === quem) && (!tipo || e.action_type === Number(tipo)) && (!ant || BigInt(e.id) < BigInt(ant)) && (!dep || BigInt(e.id) > BigInt(dep))).reverse().slice(0, lim);
  return { audit_log_entries: l, users: [...new Set(l.flatMap((e) => [e.user_id, e.target_id]))].map((i) => d.usuarios.get(i)).filter(Boolean), integrations: [], webhooks: [], guild_scheduled_events: [], threads: [], application_commands: [], auto_moderation_rules: [] };
});
const LIMITE_AM = { 1: 6, 3: 1, 4: 1, 5: 1, 6: 1 };
function validarRegra(g, p, atual) {
  const e = new Erros(); texto(e, 'name', p.name, { min: 1, max: 100, obrigatorio: !atual }); const t = p.trigger_metadata ?? {};
  if (!atual) { if (!LIMITE_AM[p.trigger_type]) e.add('trigger_type', 'BASE_TYPE_CHOICES', 'Invalid trigger type'); if (p.event_type !== 1 && p.event_type !== 2) e.add('event_type', 'BASE_TYPE_REQUIRED', 'This field is required'); if (!p.actions?.length) e.add('actions', 'BASE_TYPE_REQUIRED', 'This field is required'); }
  if (t.keyword_filter?.length > 1000) e.add('trigger_metadata.keyword_filter', 'BASE_TYPE_MAX_LENGTH', 'Must be 1000 or fewer in length.'); t.keyword_filter?.forEach((k, i) => texto(e, `trigger_metadata.keyword_filter.${i}`, k, { min: 1, max: 60 }));
  if (t.regex_patterns?.length > 10) e.add('trigger_metadata.regex_patterns', 'BASE_TYPE_MAX_LENGTH', 'Must be 10 or fewer in length.'); t.regex_patterns?.forEach((k, i) => texto(e, `trigger_metadata.regex_patterns.${i}`, k, { min: 1, max: 260 }));
  inteiro(e, 'trigger_metadata.mention_total_limit', t.mention_total_limit, 0, 50); if (p.exempt_roles?.length > 20) e.add('exempt_roles', 'BASE_TYPE_MAX_LENGTH', 'Must be 20 or fewer in length.'); if (p.exempt_channels?.length > 50) e.add('exempt_channels', 'BASE_TYPE_MAX_LENGTH', 'Must be 50 or fewer in length.');
  p.actions?.forEach((a, i) => { texto(e, `actions.${i}.metadata.custom_message`, a.metadata?.custom_message, { max: 150 }); inteiro(e, `actions.${i}.metadata.duration_seconds`, a.metadata?.duration_seconds, 0, 2419200); if (a.type === 3 && ![1, 5].includes(p.trigger_type ?? atual?.trigger_type)) e.add(`actions.${i}`, 'AUTO_MODERATION_INVALID_ACTION_TYPE', 'TIMEOUT only for KEYWORD and MENTION_SPAM'); if (a.type === 2 && !g.channels.has(a.metadata?.channel_id)) e.add(`actions.${i}.metadata.channel_id`, 'BASE_TYPE_REQUIRED', 'Unknown channel'); }); e.lancar();
}
const am = (metodo, rota, fn) => r(metodo, rota, (d, x) => { const g = guild(d, x.g, x.ator); exige(d, g, x.ator, 'ManageGuild'); if (x.corpo?.actions?.some((a) => a.type === 3)) exige(d, g, x.ator, 'ModerateMembers'); return fn(d, x, g, x.regra && (g.automod.get(x.regra) ?? sumiu('Auto Moderation Rule'))); });
am('GET', '/guilds/:g/auto-moderation/rules', (d, x, g) => [...g.automod.values()]);
am('GET', '/guilds/:g/auto-moderation/rules/:regra', (d, x, g, a) => a);
am('POST', '/guilds/:g/auto-moderation/rules', (d, x, g) => { const p = x.corpo; validarRegra(g, p); if ([...g.automod.values()].filter((a) => a.trigger_type === p.trigger_type).length >= LIMITE_AM[p.trigger_type]) invalido('trigger_type', 'AUTO_MODERATION_MAX_RULES_OF_TYPE_EXCEEDED', 'Maximum number of rules of this type'); const a = { trigger_metadata: {}, exempt_roles: [], exempt_channels: [], enabled: false, ...p, id: d.id(), guild_id: g.id, creator_id: x.ator }; g.automod.set(a.id, a); d.emitir('AUTO_MODERATION_RULE_CREATE', a, { guild: g }); d.auditar(g, 140, x.ator, a.id, { motivo: x.motivo }); return a; });
am('PATCH', '/guilds/:g/auto-moderation/rules/:regra', (d, x, g, a) => { validarRegra(g, x.corpo, a); Object.assign(a, x.corpo); d.emitir('AUTO_MODERATION_RULE_UPDATE', a, { guild: g }); d.auditar(g, 141, x.ator, a.id, { motivo: x.motivo }); return a; });
am('DELETE', '/guilds/:g/auto-moderation/rules/:regra', (d, x, g, a) => { g.automod.delete(a.id); d.emitir('AUTO_MODERATION_RULE_DELETE', a, { guild: g }); d.auditar(g, 142, x.ator, a.id, { motivo: x.motivo }); });

r('GET', '/guilds/:g/webhooks', (d, x) => { const g = guild(d, x.g, x.ator); exige(d, g, x.ator, 'ManageWebhooks'); return [...d.webhooks.values()].filter((w) => w.guild_id === g.id); });
r('GET', '/channels/:c/webhooks', (d, x) => { const { c } = canalDe(d, x.c, x.ator, 'ManageWebhooks'); return [...d.webhooks.values()].filter((w) => w.channel_id === c.id); });
const nomeWh = (p, obr) => { const e = new Erros(); texto(e, 'name', p.name, { min: 1, max: 80, obrigatorio: obr }); if (/discord|clyde/i.test(p.name ?? '')) e.add('name', 'USERNAME_INVALID_CONTAINS', 'Username cannot contain "discord"'); e.lancar(); };
r('POST', '/channels/:c/webhooks', (d, x) => { const { g, c } = canalDe(d, x.c, x.ator, 'ManageWebhooks'); nomeWh(x.corpo, true); if ([...d.webhooks.values()].filter((w) => w.channel_id === c.id).length >= 15) falha(400, 30007, 'Maximum number of webhooks reached (15)'); const w = { id: d.id(), type: 1, guild_id: g.id, channel_id: c.id, name: x.corpo.name, avatar: null, token: `tok${d.id()}`, application_id: x.ator === d.bot.id ? d.bot.id : null, user: d.usuarios.get(x.ator) }; d.webhooks.set(w.id, w); d.emitir('WEBHOOKS_UPDATE', { guild_id: g.id, channel_id: c.id }, { guild: g }); d.auditar(g, 50, x.ator, w.id, { motivo: x.motivo, mudancas: mudou({}, w, ['name', 'type', 'channel_id']) }); return w; });
const wh = (d, x, comToken) => { const w = d.webhooks.get(x.w) ?? sumiu('Webhook'); if (comToken) { if (w.token !== x.t) falha(401, 50027, 'Invalid Webhook Token'); } else exige(d, d.guilds.get(w.guild_id), x.ator, 'ManageWebhooks'); return w; };
const apagarWh = (d, x, w) => { const g = d.guilds.get(w.guild_id); d.webhooks.delete(w.id); d.emitir('WEBHOOKS_UPDATE', { guild_id: g.id, channel_id: w.channel_id }, { guild: g }); if (x.ator) d.auditar(g, 52, x.ator, w.id, { motivo: x.motivo, mudancas: mudou(w, {}, ['name', 'type', 'channel_id']) }); };
r('GET', '/webhooks/:w', (d, x) => wh(d, x)); r('DELETE', '/webhooks/:w', (d, x) => apagarWh(d, x, wh(d, x)));
r('PATCH', '/webhooks/:w', (d, x) => { const w = wh(d, x); nomeWh(x.corpo, false); const g = d.guilds.get(w.guild_id); const antes = { ...w }; Object.assign(w, x.corpo); d.emitir('WEBHOOKS_UPDATE', { guild_id: g.id, channel_id: w.channel_id }, { guild: g }); d.auditar(g, 51, x.ator, w.id, { motivo: x.motivo, mudancas: mudou(antes, w, Object.keys(x.corpo)) }); return w; });

// ---- interações ----
const interacao = (d, x, prazo) => { const i = d.interacoes.get(x.t); if (!i) sumiu('Webhook'); if (performance.now() - i.inicio > (prazo ?? Infinity) || d.agora() - i.criada > 900_000) prazo ? sumiu('Interaction') : falha(401, 50027, 'Invalid Webhook Token'); return i; };
const metaInteracao = (i) => ({ interaction_metadata: { id: i.id, type: i.tipo, user: i.usuario, authorizing_integration_owners: {} }, ...(i.comando ? { interaction: { id: i.id, type: 2, name: i.comando, user: i.usuario } } : {}) });
const nova = (d, i, p, arquivos, extra) => { const m = criarMensagem(d, { g: i.g, c: i.c, autor: d.bot, p, arquivos, efemera: Boolean((p.flags ?? 0) & 64), livre: false, extra: { webhook_id: d.bot.id, application_id: d.bot.id, ...metaInteracao(i), ...extra } }); m._dono = i.usuario.id; m._interacao = i; return m; };
r('POST', '/interactions/:id/:t/callback', (d, x) => {
  const i = d.interacoes.get(x.t); if (!i || i.id !== x.id) sumiu('Interaction');
  if (i.tipoResposta) falha(400, 40060, 'Interaction has already been acknowledged.');
  interacao(d, x, d.prazoInteracao); const { type } = x.corpo; const p = x.corpo.data ?? {};
  const pode = { 2: [4, 5, 9], 3: [4, 5, 6, 7, 9], 4: [8], 5: i.msg ? [4, 5, 6, 7] : [4, 5] }[i.tipo];
  if (!pode.includes(type)) invalido('type', 'BASE_TYPE_CHOICES', `Value must be one of {${pode.join(', ')}}.`);
  if (type === 4) { validarMensagem(p, { arquivos: x.arquivos }); i.original = nova(d, i, p, x.arquivos); }
  if (type === 5) i.original = nova(d, i, { flags: ((p.flags ?? 0) & 64) | 128 }, []);
  if (type === 6) i.original = i.msg;
  if (type === 7) { if (!i.msg._apagada && !(i.msg.flags & 64) && !d.msgs(i.c.id).has(i.msg.id)) sumiu('Message'); editar(d, i.msg, p, x.arquivos, i.g, i.c, d.bot.id); i.original = i.msg; if (!(i.msg.flags & 64)) anunciar(d, i.g, i.c, i.msg, 'MESSAGE_UPDATE'); }
  if (type === 8) { validarEscolhas(p.choices); i.escolhas = p.choices; }
  if (type === 9) { validarModal(p); i.modal = structuredClone(p); }
  i.tipoResposta = type; i.pensando = type === 5;
  if (x.q.get('with_response') === 'true') return { interaction: { id: i.id, type: i.tipo, response_message_id: i.original?.id, response_message_loading: type === 5, response_message_ephemeral: Boolean(i.original?.flags & 64) }, resource: { type, ...(i.original ? { message: i.original } : {}) } };
  return undefined;
});
const msgDaInteracao = (d, i, id) => { const m = id === '@original' ? i.original : [i.original, ...i.seguintes].find((y) => y?.id === id); if (!m || m._apagada || (!(m.flags & 64) && !d.msgs(i.c.id).has(m.id))) sumiu(i.tipoResposta ? 'Message' : 'Webhook'); return m; };
const editarResposta = (d, i, m, x) => { if (m === i.original && i.pensando) { validarMensagem(x.corpo, { arquivos: x.arquivos }); m.flags &= ~128; i.pensando = false; } editar(d, m, x.corpo, x.arquivos, i.g, i.c, d.bot.id); if (!(m.flags & 64)) anunciar(d, i.g, i.c, m, 'MESSAGE_UPDATE'); return m; };
r('POST', '/webhooks/:w/:t', (d, x) => {
  if (x.w === d.bot.id) {
    const i = interacao(d, x); if (!i.tipoResposta) sumiu('Webhook');
    validarMensagem(x.corpo, { arquivos: x.arquivos });
    if (i.pensando) { const { flags, ...p } = x.corpo; return editarResposta(d, i, i.original, { ...x, corpo: { ...p, flags: (flags ?? 0) & ~64 } }); }
    const m = nova(d, i, x.corpo, x.arquivos); i.seguintes.push(m); return m;
  }
  const w = wh(d, x, true); const g = d.guilds.get(w.guild_id); let c = g.channels.get(x.q.get('thread_id') ?? w.channel_id) ?? sumiu('Channel');
  validarMensagem(x.corpo, { arquivos: x.arquivos }); const e = new Erros(); texto(e, 'username', x.corpo.username, { min: 1, max: 80 }); if (/discord|clyde/i.test(x.corpo.username ?? '')) e.add('username', 'USERNAME_INVALID_CONTAINS', 'Username cannot contain "discord"'); e.lancar();
  if ([15, 16].includes(c.type)) { if (!x.corpo.thread_name) falha(400, 220001, 'Webhooks posted to forum channels must have a thread_name or thread_id'); c = criarThread(d, g, c, w.id, { nome: x.corpo.thread_name, tipo: 11 }); anunciarThread(d, g, c, w.id); }
  const m = criarMensagem(d, { g, c, autor: { id: w.id, username: x.corpo.username ?? w.name, avatar: null, discriminator: '0000', bot: true, global_name: null, public_flags: 0 }, p: x.corpo, arquivos: x.arquivos, livre: true, extra: { webhook_id: w.id } }); return x.q.get('wait') === 'true' ? m : undefined;
});
r('GET', '/webhooks/:w/:t', (d, x) => wh(d, x, true)); r('DELETE', '/webhooks/:w/:t', (d, x) => apagarWh(d, { ...x, ator: null }, wh(d, x, true)));
const alvoWh = (d, x) => { if (x.w === d.bot.id) { const i = interacao(d, x); return { i, m: msgDaInteracao(d, i, x.m) }; } const w = wh(d, x, true); const g = d.guilds.get(w.guild_id); const c = g.channels.get(x.q.get('thread_id') ?? w.channel_id); const m = d.msgs(c.id).get(x.m); if (m?.webhook_id !== w.id) sumiu('Message'); return { g, c, m }; };
r('GET', '/webhooks/:w/:t/messages/:m', (d, x) => alvoWh(d, x).m);
r('PATCH', '/webhooks/:w/:t/messages/:m', (d, x) => { const { i, g, c, m } = alvoWh(d, x); if (i) return editarResposta(d, i, m, x); editar(d, m, x.corpo, x.arquivos, g, c, x.w); anunciar(d, g, c, m, 'MESSAGE_UPDATE'); return m; });
r('DELETE', '/webhooks/:w/:t/messages/:m', (d, x) => { const a = alvoWh(d, x); const g = a.i?.g ?? a.g; const c = a.i?.c ?? a.c; a.m._apagada = true; if (d.msgs(c.id).delete(a.m.id)) d.emitir('MESSAGE_DELETE', { id: a.m.id, channel_id: c.id, ...(g ? { guild_id: g.id } : {}) }, { guild: g, canal: c }); });

// ---- comandos ----
for (const base of ['/applications/:app/commands', '/applications/:app/guilds/:g/commands']) {
  const mapa = (d, x) => { if (x.app !== d.bot.id) falha(403, 20012, 'You are not authorized to perform this action on this application'); if (x.g) guild(d, x.g, x.ator); const k = x.g ?? 'global'; if (!d.comandos.has(k)) d.comandos.set(k, new Map()); return d.comandos.get(k); };
  const criar = (d, x, c, ant) => ({ dm_permission: true, nsfw: false, default_member_permissions: null, options: [], contexts: null, integration_types: [0], description: '', ...c, type: c.type ?? 1, id: ant?.id ?? d.id(), application_id: d.bot.id, version: d.id(), ...(x.g ? { guild_id: x.g } : {}) });
  r('GET', base, (d, x) => [...mapa(d, x).values()]);
  r('PUT', base, (d, x) => { const m = mapa(d, x); validarComandos(x.corpo); const ant = [...m.values()]; m.clear(); for (const c of x.corpo) { const n = criar(d, x, c, ant.find((a) => a.name === c.name && a.type === (c.type ?? 1))); m.set(n.id, n); } return [...m.values()]; });
  r('POST', base, (d, x) => { const m = mapa(d, x); const ant = [...m.values()].find((a) => a.name === x.corpo.name && a.type === (x.corpo.type ?? 1)); validarComandos([...[...m.values()].filter((a) => a !== ant), x.corpo]); const n = criar(d, x, x.corpo, ant); m.set(n.id, n); return n; });
  r('GET', `${base}/:cmd`, (d, x) => mapa(d, x).get(x.cmd) ?? sumiu('Application Command'));
  r('PATCH', `${base}/:cmd`, (d, x) => { const m = mapa(d, x); const a = m.get(x.cmd) ?? sumiu('Application Command'); const n = { ...a, ...x.corpo }; validarComandos([n]); m.set(n.id, n); return n; });
  r('DELETE', `${base}/:cmd`, (d, x) => { if (!mapa(d, x).delete(x.cmd)) sumiu('Application Command'); });
}

// ---- partes pequenas, usadas em backup ----
r('GET', '/guilds/:g/emojis', (d, x) => guild(d, x.g, x.ator).emojis);
r('POST', '/guilds/:g/emojis', (d, x) => { const g = guild(d, x.g, x.ator); if (!d.tem(g, x.ator, 'CreateGuildExpressions') && !d.tem(g, x.ator, 'ManageGuildExpressions')) semPerm(); if (!/^\w{2,32}$/.test(x.corpo.name ?? '')) invalido('name', 'STRING_TYPE_REGEX', 'String value did not match validation regex.'); if (!/^data:image\/(png|jpeg|gif|webp);base64,/.test(x.corpo.image ?? '')) invalido('image', 'BINARY_TYPE_MAX_SIZE', 'Invalid image data'); if (g.emojis.filter((y) => y.animated === /^data:image\/gif/.test(x.corpo.image)).length >= 50) falha(400, 30008, 'Maximum number of emojis reached (50)'); const e = { id: d.id(), name: x.corpo.name, roles: x.corpo.roles ?? [], require_colons: true, managed: false, animated: /^data:image\/gif/.test(x.corpo.image), available: true, user: d.usuarios.get(x.ator) }; g.emojis.push(e); d.arquivos.set(`/emojis/${e.id}.${e.animated ? 'gif' : 'png'}`, { dados: Buffer.from(x.corpo.image.split(',')[1], 'base64'), tipo: 'image/png' }); d.emitir('GUILD_EMOJIS_UPDATE', { guild_id: g.id, emojis: g.emojis }, { guild: g }); d.auditar(g, 60, x.ator, e.id, { motivo: x.motivo }); return e; });
r('PATCH', '/guilds/:g/emojis/:e', (d, x) => { const g = guild(d, x.g, x.ator); exige(d, g, x.ator, 'ManageGuildExpressions'); const e = g.emojis.find((y) => y.id === x.e) ?? sumiu('Emoji'); if (!/^\w{2,32}$/.test(x.corpo.name ?? '')) invalido('name', 'STRING_TYPE_REGEX', 'String value did not match validation regex.'); e.name = x.corpo.name; d.emitir('GUILD_EMOJIS_UPDATE', { guild_id: g.id, emojis: g.emojis }, { guild: g }); return e; });
r('DELETE', '/guilds/:g/emojis/:e', (d, x) => { const g = guild(d, x.g, x.ator); exige(d, g, x.ator, 'ManageGuildExpressions'); const n = g.emojis.findIndex((e) => e.id === x.e); if (n < 0) sumiu('Emoji'); const [e] = g.emojis.splice(n, 1); d.emitir('GUILD_EMOJIS_UPDATE', { guild_id: g.id, emojis: g.emojis }, { guild: g }); d.auditar(g, 62, x.ator, e.id, { motivo: x.motivo, mudancas: mudou(e, {}, ['name']) }); });
r('GET', '/guilds/:g/stickers', (d, x) => guild(d, x.g, x.ator).stickers);
r('GET', '/guilds/:g/integrations', (d, x) => { const g = guild(d, x.g, x.ator); exige(d, g, x.ator, 'ManageGuild'); return []; });
r('GET', '/guilds/:g/scheduled-events', (d, x) => { guild(d, x.g, x.ator); return []; });
r('GET', '/guilds/:g/welcome-screen', (d, x) => { guild(d, x.g, x.ator); falha(404, 10069, 'Unknown Guild Welcome Screen'); });
r('GET', '/guilds/:g/onboarding', (d, x) => ({ guild_id: guild(d, x.g, x.ator).id, prompts: [], default_channel_ids: [], enabled: false, mode: 0 }));

async function tratar(d, x) {
  let caminhoExiste = false;
  for (const { metodo, re, fn } of rotas) {
    const m = re.exec(x.rota);
    if (!m) continue;
    caminhoExiste = true;
    if (metodo === x.metodo) return fn(d, { ...x, ...Object.fromEntries(Object.entries(m.groups ?? {}).map(([k, v]) => [k, k === 'e' ? v : decodeURIComponent(v)])) });
  }
  d.naoImplementadas.push(`${x.metodo} ${x.rota}`);
  return falha(caminhoExiste ? 405 : 404, 0, `[discord-falso] rota não simulada: ${x.metodo} ${x.rota}`);
}
module.exports = { tratar, criarMensagem, mudarVoz, remover, atualizarMembro, podeEscrever, canalDe, guildSimples, limparConvites, anunciar };
