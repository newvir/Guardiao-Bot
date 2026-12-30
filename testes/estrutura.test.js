// Usa o discord.js de verdade com um Discord em memória no lugar da API: confere rotas, limites e permissões.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { PermissionFlagsBits: P, PermissionsBitField, AuditLogEvent: A } = require('discord.js');
const { criarBot } = require('../index');
const B = require('../modulos/backup'); const E = require('../modulos/estrutura'); const N = require('../modulos/antinuke');

const G = '100000000000000000'; const BOT = '100000000000000001'; const DONO = '100000000000000002'; const RMOD = '100000000000000010'; const RVIP = '100000000000000011'; const RBOT = '100000000000000012';
const ADM = '100000000000000003'; const ANA = '100000000000000004'; const CAT = '100000000000000020'; const TXT = '100000000000000021'; const VOZ = '100000000000000022'; const LOG = '100000000000000023'; const OUT = '100000000000000024';
const base = P.ViewChannel | P.SendMessages | P.ReadMessageHistory | P.Connect | P.Speak | P.Stream;
const doBot = base | P.ManageRoles | P.ManageChannels | P.ManageWebhooks | P.ManageGuild | P.BanMembers | P.KickMembers | P.ViewAuditLog | P.EmbedLinks | P.CreatePublicThreads | P.CreatePrivateThreads | P.SendMessagesInThreads | P.UseExternalApps | P.MentionEveryone;
const usuario = (id, bot = false) => ({ id, username: `u${id.slice(-2)}`, discriminator: '0', avatar: null, bot });
const cargo = (id, name, position, permissions, extra = {}) => ({ id, name, position, permissions: String(permissions), color: 0, colors: { primary_color: 0, secondary_color: null, tertiary_color: null }, hoist: false, mentionable: false, managed: false, ...extra });
const ow = (id, type, allow, deny) => ({ id, type, allow: String(allow), deny: String(deny) });

function montar({ perms = doBot, semRede = false } = {}) {
  N.recentes.clear(); E.sessoes.clear(); B.sujos.clear(); let hora = 1.8e12; const bot = criarBot({ pasta: fs.mkdtempSync(path.join(os.tmpdir(), 'es-')), agora: () => hora, tarefas: false });
  const { client, ctx } = bot; const chamadas = []; let prox = 200000000000000000n; const novoId = () => String(++prox);
  client.user = client.users._add(usuario(BOT, true)); client.users._add({ ...usuario(BOT, true) });
  const { ClientUser } = require('discord.js'); client.user = new ClientUser(client, usuario(BOT, true)); client.users.cache.set(BOT, client.user);
  const membro = (id, roles, b) => ({ user: usuario(id, b), roles, joined_at: '2024-01-01T00:00:00Z', deaf: false, mute: false, flags: 0 });
  const g = client.guilds._add({
    id: G, name: 'Teste', owner_id: DONO, features: [], member_count: 5, verification_level: 1, default_message_notifications: 1, explicit_content_filter: 0, afk_timeout: 300, system_channel_flags: 0, preferred_locale: 'pt-BR', premium_tier: 0,
    roles: [cargo(G, '@everyone', 0, base), cargo(RVIP, 'VIP', 1, 0n), cargo(RMOD, 'Mod', 2, P.ManageChannels | P.BanMembers), cargo(RBOT, 'Bot', 3, perms, { managed: true, tags: { bot_id: BOT } })],
    members: [membro(DONO, []), membro(BOT, [RBOT], true), membro(ADM, [RMOD]), membro(ANA, [RVIP])],
    channels: [
      { id: CAT, type: 4, name: 'Clube', position: 0, permission_overwrites: [ow(G, 0, 0n, P.ViewChannel), ow(RVIP, 0, P.ViewChannel, 0n), ow(BOT, 1, P.ViewChannel | P.Connect, 0n)] },
      { id: TXT, type: 0, name: 'fotos', position: 0, parent_id: CAT, topic: 'oi', nsfw: true, rate_limit_per_user: 5, permission_overwrites: [ow(G, 0, 0n, P.ViewChannel), ow(RVIP, 0, P.ViewChannel | P.SendMessages, 0n), ow(BOT, 1, P.ViewChannel | P.SendMessages, 0n)] },
      { id: VOZ, type: 2, name: 'Sala', position: 0, parent_id: CAT, bitrate: 64000, user_limit: 7, permission_overwrites: [] },
      { id: LOG, type: 0, name: 'bot-logs', position: 1, permission_overwrites: [] }, { id: OUT, type: 0, name: 'geral', position: 2, permission_overwrites: [] }],
  });
  const canal = (c) => ({ id: c.id, guild_id: G, type: c.type, name: c.name, position: c.rawPosition, parent_id: c.parentId, topic: c.topic, nsfw: c.nsfw, rate_limit_per_user: c.rateLimitPerUser, bitrate: c.bitrate, user_limit: c.userLimit, last_message_id: c.lastMessageId, permission_overwrites: c.permissionOverwrites.cache.map((o) => ow(o.id, o.type, o.allow.bitfield, o.deny.bitfield)) });
  const papel = (r) => cargo(r.id, r.name, r.rawPosition, r.permissions.bitfield, { color: r.color, hoist: r.hoist, mentionable: r.mentionable, managed: r.managed });
  const falhas = { proxima: null }; const LIVRE = new Set();
  const pode = (bits, antes = 0n) => { const m = g.members.me.permissions; if (!m.has(P.Administrator) && (BigInt(bits) & ~antes & ~m.bitfield)) throw Object.assign(new Error('Missing Permissions'), { code: 50013 }); };
  const serve = (metodo) => async (rota, { body } = {}) => {
    chamadas.push(`${metodo} ${rota}`); body = body && JSON.parse(JSON.stringify(body, (k, v) => (typeof v === 'bigint' ? String(v) : v)));
    const f = falhas.proxima?.(metodo, rota, body); if (f) throw new Error(f);
    const p = rota.split('/').slice(1); const A2 = client.actions;
    if (p[0] === 'guilds' && p[2] === 'roles') {
      if (metodo === 'post') { pode(body.permissions ?? 0); for (const r of g.roles.cache.values()) if (r.rawPosition >= 1) r.rawPosition++; return cargo(novoId(), body.name, 1, body.permissions ?? 0, { color: body.colors?.primary_color ?? 0, colors: { primary_color: 0, ...body.colors }, hoist: body.hoist, mentionable: body.mentionable }); }
      if (!p[3]) return body;
      const r = g.roles.cache.get(p[3]); if (!r) throw Object.assign(new Error('Unknown Role'), { code: 10011 });
      if (metodo === 'delete') { A2.GuildRoleDelete.handle({ guild_id: G, role_id: r.id }); for (const m of g.members.cache.values()) m._roles = m._roles.filter((x) => x !== r.id); return null; }
      if (body.permissions) pode(body.permissions, r.permissions.bitfield);
      const d = { ...papel(r), ...Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined && v !== null)) }; if (body.colors) d.color = body.colors.primary_color; A2.GuildRoleUpdate.handle({ guild_id: G, role: d }); return d;
    }
    if (p[0] === 'guilds' && p[2] === 'channels') {
      if (metodo === 'patch') return null;
      for (const o of body.permission_overwrites ?? []) { pode(BigInt(o.allow) | BigInt(o.deny)); assert.ok(g.roles.cache.has(o.id) || g.members.cache.has(o.id)); }
      assert.ok(!body.parent_id || g.channels.cache.has(body.parent_id));
      return { id: novoId(), guild_id: G, position: 9, permission_overwrites: [], ...body };
    }
    if (p[0] === 'guilds' && p[2] === 'members') {
      const m = g.members.cache.get(p[3]); if (!m) throw Object.assign(new Error('Unknown Member'), { code: 10007 });
      if (metodo === 'patch' && body.roles) m._roles = body.roles.filter((x) => x !== G);
      return { user: usuario(p[3], m.user.bot), roles: [...m._roles], joined_at: '2024-01-01T00:00:00Z', flags: 0 };
    }
    if (p[0] === 'guilds' && p[2] === 'webhooks') return [];
    if (p[0] === 'guilds' && p[2] === 'bans') return null;
    if (p[0] === 'guilds' && !p[2]) return { id: G, name: g.name, owner_id: DONO, ...body };
    if (p[0] === 'channels' && p[2] === 'permissions') {
      const c = g.channels.cache.get(p[1]); const d = canal(c); const antes = d.permission_overwrites.find((o) => o.id === p[3]);
      if (metodo === 'put') pode((BigInt(body.allow) ^ BigInt(antes?.allow ?? 0)) | (BigInt(body.deny) ^ BigInt(antes?.deny ?? 0)));
      d.permission_overwrites = d.permission_overwrites.filter((o) => o.id !== p[3]); if (metodo === 'put') d.permission_overwrites.push(ow(p[3], body.type, body.allow, body.deny));
      A2.ChannelUpdate.handle(d); assert.ok(LIVRE.has(c.id) || c.permissionsFor(g.members.me).has(P.ViewChannel), `o bot perdeu acesso a ${c.name}`); return null;
    }
    if (p[0] === 'channels' && p[2] === 'messages') return { id: novoId(), channel_id: p[1], author: usuario(BOT, true), content: '', embeds: body.embeds ?? [], components: body.components ?? [], timestamp: '2024-01-01T00:00:00Z', attachments: [], mentions: [], type: 0 };
    if (p[0] === 'channels') { const c = g.channels.cache.get(p[1]); if (metodo === 'delete') { A2.ChannelDelete.handle(canal(c)); return canal(c); } const d = { ...canal(c), ...Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined)) }; A2.ChannelUpdate.handle(d); return d; }
    if (p[0] === 'webhooks') return metodo === 'get' ? { id: p[1], type: 1, guild_id: G, channel_id: OUT, name: 'x' } : null;
    if (p[0] === 'users') return p[2] === 'channels' ? { id: novoId(), type: 1, recipients: [] } : usuario(p[1]);
    throw new Error(`rota sem imitação: ${metodo} ${rota}`);
  };
  for (const m of ['get', 'post', 'put', 'patch', 'delete']) client.rest[m] = serve(m);
  g.members.fetch = async (x) => (x === undefined ? g.members.cache : g.members.cache.get(x.user ?? x) ?? Promise.reject(new Error('Unknown Member')));
  const inter = (id, userId = DONO, extra = {}) => {
    const telas = []; const f = (k) => async (x) => { telas.push([k, x]); if (['update', 'deferUpdate', 'reply'].includes(k)) i.replied = true; };
    const i = { customId: id, guild: g, guildId: G, user: { id: userId, tag: 'x' }, member: g.members.cache.get(userId), memberPermissions: new PermissionsBitField(P.Administrator), values: [], telas, ...extra };
    for (const k of ['update', 'reply', 'editReply', 'deferUpdate', 'deferReply', 'showModal']) i[k] = f(k); return i;
  };
  const auditoria = (action, executorId, targetId, extra = {}) => N.eventos.guildAuditLogEntryCreate(ctx, { action, executorId, targetId, changes: [], ...extra }, g);
  return { bot, ctx, g, chamadas, falhas, LIVRE, inter, auditoria, avancar: (ms) => { hora += ms; }, fim: () => { bot.db.fechar(); client.destroy(); }, usar: (nome) => bot.mods.mapa.get(nome) };
}
const com = (nome, op, fn) => test(nome, async () => { if (!fn) { fn = op; op = {}; } const t = montar(op); try { await fn(t); } finally { t.fim(); } });
const excecao = (c, id) => { const o = c.permissionOverwrites.cache.get(id); return o && [o.allow.bitfield, o.deny.bitfield]; };
const apagarTudo = async (g) => { for (const id of [TXT, VOZ, CAT]) await g.channels.cache.get(id).delete(); await g.roles.cache.get(RVIP).delete(); };
const json = (x) => JSON.stringify(x, (k, v) => (typeof v === 'bigint' ? String(v) : v?.toJSON ? v.toJSON() : v));

com('módulos carregam, telas cabem nos limites do Discord', async ({ bot, ctx, g, inter }) => {
  for (const n of ['estrutura', 'backup', 'antinuke']) { const m = bot.mods.mapa.get(n); assert.ok(m.campos.length <= 25); for (const c of m.comandos) c.dados.toJSON(); }
  for (const n of ['estrutura', 'antinuke']) { const i = inter('x'); await bot.mods.mapa.get(n).comandos[0].executar(i, ctx); for (const l of i.telas.at(-1)[1].components) l.toJSON(); assert.ok(i.telas.at(-1)[1].components.length <= 5); }
  for (const acao of ['canal', 'cargo', 'clone', 'modelos', 'lote', 'auditoria']) { const i = inter('es:acao', DONO, { values: [acao] }); await E.componente(i, ctx); const t = i.telas.at(-1)[1]; assert.ok(t.components.length <= 5); t.components.forEach((l) => l.toJSON()); t.embeds[0].toJSON(); }
  assert.ok(g);
});

com('copiar canal: iguala, preserva o bot e desfaz', async ({ ctx, g, inter }) => {
  await E.componente(inter('es:acao', DONO, { values: ['canal'] }), ctx);
  await E.componente(inter('es:v:origem', DONO, { values: [TXT] }), ctx); await E.componente(inter('es:v:destinos', DONO, { values: [OUT] }), ctx);
  const p = inter('es:previa'); await E.componente(p, ctx); const cod = json(p.telas.at(-1)[1]).match(/es:vai:(\w+)/)[1];
  await E.componente(inter('es:vai:errado'), ctx); assert.equal(g.channels.cache.get(OUT).permissionOverwrites.cache.size, 0);
  await E.componente(inter(`es:vai:${cod}`), ctx);
  const c = g.channels.cache.get(OUT); assert.deepEqual(excecao(c, RVIP), [P.ViewChannel | P.SendMessages, 0n]); assert.equal(excecao(c, G)[1], P.ViewChannel); assert.ok(c.permissionsFor(g.members.me).has(P.ViewChannel));
  const d = inter('es:desfazer'); await E.componente(d, ctx); await E.componente(inter(`es:vai:${json(d.telas.at(-1)[1]).match(/es:vai:(\w+)/)[1]}`), ctx);
  assert.equal(g.channels.cache.get(OUT).permissionOverwrites.cache.size, 0);
});
com('quem não é admin não usa os painéis; só o dono restaura e configura', async ({ ctx, inter }) => {
  for (const [m, id] of [[E, 'es:previa'], [B, 'bk:lista'], [N, 'an:restaurar:1']]) { const i = inter(id, ANA, { memberPermissions: new PermissionsBitField(0n) }); await m.componente(i, ctx); assert.match(i.telas[0][1].content, /Só administradores/); }
  await assert.rejects(B.componente(inter('bk:rest:1', ADM), ctx), /Só o dono/); await assert.rejects(B.componente(inter('bk:apagar2:1', ADM), ctx), /Só o dono/);
  const i = inter('an:modo:exclusoes', ADM, { values: ['desligado'] }); await N.componente(i, ctx); assert.match(i.telas[0][1].content, /Só o dono/);
});
com('com a verificação ligada, copiar não abre canal para @everyone nem mexe nos canais dela', async ({ ctx, g }) => {
  ctx.salvarVerif(G, { ativo: true, vozId: VOZ, textoId: LOG, verificadoId: RVIP });
  const p = E.planoExcecoes(ctx, g, [{ id: G, tipo: 0, permitir: P.ViewChannel, negar: 0n }], [OUT, VOZ, LOG], true);
  assert.equal(p.ops.length, 0); assert.equal(p.avisos.length, 2);
});
com('copiar cargo filtra o que o bot não tem, avisa do perigo e leva as exceções', async ({ ctx, g }) => {
  await g.roles.cache.get(RVIP).setPermissions(P.ManageChannels); g.roles.cache.get(RVIP).permissions = new PermissionsBitField(P.ManageChannels | P.MuteMembers);
  const novo = await g.roles.create({ name: 'Novo', permissions: [] });
  const p = E.planoCargo(ctx, g, g.members.cache.get(DONO), RVIP, [novo.id, G, RBOT], true);
  assert.equal(p.ops.find((o) => o.t === 'cargo').permissoes, P.ManageChannels); assert.equal(p.ops.filter((o) => o.t === 'exc').length, 2); assert.ok(p.avisos.some((a) => a.startsWith('🚨'))); assert.ok(p.avisos.filter((a) => a.startsWith('Pulei <')).length === 2);
  assert.match(E.planoCargo(ctx, g, g.members.cache.get(ANA), RVIP, [RMOD], false).avisos.join(), /acima do seu/);
});
com('clonar categoria copia tudo', async ({ ctx, g }) => {
  const r = await E.clonar(ctx, g, E.planoClone(ctx, g, CAT), 'Clube 2', 't'); assert.equal(r.feitos, 3); assert.deepEqual(r.erros, []);
  const cat = g.channels.cache.find((c) => c.name === 'Clube 2'); const f = g.channels.cache.find((c) => c.parentId === cat.id && c.name === 'fotos');
  assert.equal(f.topic, 'oi'); assert.ok(f.nsfw); assert.equal(f.rateLimitPerUser, 5); assert.deepEqual(excecao(f, RVIP), [P.ViewChannel | P.SendMessages, 0n]); assert.ok(f.permissionsFor(g.members.me).has(P.ViewChannel));
  assert.equal(g.channels.cache.find((c) => c.parentId === cat.id && c.type === 2).userLimit, 7);
});

com('lote: lê o formato, aponta erros por linha e respeita limites', async ({ ctx, g }) => {
  const ok = E.interpretar(ctx, g, '// nota\n@ Membro #38f\n@ Time Azul | cor: azul\n[Nova] | ver: Membro\n# Bate Papo | escrever: Mod | lento: 1m | +18\n🔊 Sala | limite: 5\n[]\n# solto\n[Clube]\n# fotos');
  assert.deepEqual(ok.erros, []); assert.deepEqual(ok.itens.map((x) => x.nome), ['Membro', 'Time Azul', 'Nova', 'bate-papo', 'Sala', 'solto']); assert.equal(ok.itens[0].cor, 0x3388ff); assert.equal(ok.itens[3].slow, 60);
  const ruim = E.interpretar(ctx, g, 'xx\n# a | ver: Fantasma\n📢 novas\n# b | lento: 9h\n[Aberta\n# c\n@ X #zzz\n# d | foo: 1');
  assert.deepEqual(ruim.erros.map((e) => e.linha), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.match(E.interpretar(ctx, g, ['[Cheia]', ...Array.from({ length: 51 }, (_, n) => `# c${n}`)].join('\n')).erros[0].erro, /50 canais/);
  assert.match(E.interpretar(ctx, g, Array.from({ length: 250 }, (_, n) => `@ r${n}`).join('\n')).erros.at(-1).erro, /limite de 250/);
});
com('lote: "escrever" num canal não abre a categoria fechada, e cargo que falhou não gera canal aberto', async ({ ctx, g, falhas }) => {
  const { itens } = E.interpretar(ctx, g, '@ Membro\n[Nova] | ver: Membro\n# avisos | escrever: Mod\n[Clube]\n# regras | escrever: ninguém');
  const r = await E.criarLote(ctx, g, itens, 't'); assert.deepEqual(r.erros, []);
  const c = g.channels.cache.find((x) => x.name === 'avisos'); const m = g.roles.cache.find((x) => x.name === 'Membro');
  assert.ok(excecao(c, G)[1] & P.ViewChannel); assert.ok(excecao(c, G)[1] & P.SendMessages); assert.ok(excecao(c, m.id)[0] & P.ViewChannel); assert.ok(excecao(c, RMOD)[0] & P.SendMessages); assert.ok(c.permissionsFor(g.members.me).has([P.ViewChannel, P.SendMessages]));
  const reg = g.channels.cache.find((x) => x.name === 'regras'); assert.ok(excecao(reg, G)[1] & P.ViewChannel, 'herda da categoria que já existia'); assert.ok(excecao(reg, RVIP)[0] & P.ViewChannel);
  falhas.proxima = (m2, rota) => (m2 === 'post' && rota.endsWith('/roles') ? 'caiu' : null);
  const r2 = await E.criarLote(ctx, g, E.interpretar(ctx, g, '@ Outro\n# secreto | ver: Outro').itens, 't'); assert.equal(r2.erros.length, 2); assert.ok(!g.channels.cache.some((x) => x.name === 'secreto'));
});
com('auditoria acha riscos e corrige só o reversível', async ({ ctx, g }) => {
  await g.roles.everyone.setPermissions(base | P.MentionEveryone | P.UseExternalApps); await g.channels.create({ name: 'fotos-nsfw', type: 0 });
  const a = await E.auditar(ctx, g); const t = a.achados.map((x) => x.texto).join('\n'); assert.match(t, /apps externos/); assert.match(t, /parecem \+18/); assert.match(t, /todos veem/); assert.match(t, /Cargos com poder/);
  await E.aplicarTudo(ctx, g, 'c', E.juntar(a.correcoes), 't'); assert.equal(g.roles.everyone.permissions.bitfield, base); assert.ok(g.channels.cache.find((c) => c.name === 'fotos-nsfw').nsfw); assert.equal((await E.auditar(ctx, g)).correcoes.length, 0);
});

com('backup: recria o apagado, troca IDs no bot e devolve cargos', async ({ ctx, g, avancar }) => {
  ctx.salvarCfg(G, 'geral', { cargosStaff: [RVIP], canalLogs: TXT }); ctx.salvarVerif(G, { ativo: true, vozId: VOZ, textoId: LOG, verificadoId: RVIP, prazo: 48, backup: { cargos: [], canais: [] } });
  const { id } = await B.salvarCopia(ctx, g); avancar(1000);
  await g.channels.cache.get(OUT).permissionOverwrites.edit(RVIP, { AddReactions: null, SendMessages: true });
  await apagarTudo(g); assert.equal(g.members.cache.get(ANA).roles.cache.has(RVIP), false);
  const copia = ctx.backup.abrir(G, id); const p = B.comparar(ctx, g, copia, { admin: true }); assert.equal(p.cargos.faltam.length, 1); assert.equal(p.canais.faltam.length, 3);
  const r = await B.restaurar(ctx, g, copia, { admin: true, membros: true }); assert.deepEqual(r.erros, []); assert.equal(r.feitos.membros, 1);
  const vip = g.roles.cache.find((x) => x.name === 'VIP'); const foto = g.channels.cache.find((c) => c.name === 'fotos'); const cat = g.channels.cache.find((c) => c.name === 'Clube'); const voz = g.channels.cache.find((c) => c.name === 'Sala');
  assert.equal(foto.parentId, cat.id); assert.deepEqual(excecao(foto, vip.id), [P.ViewChannel | P.SendMessages, 0n]); assert.ok(g.members.cache.get(ANA).roles.cache.has(vip.id));
  assert.deepEqual(ctx.cfg(G, 'geral').cargosStaff, [vip.id]); assert.equal(ctx.cfg(G, 'geral').canalLogs, foto.id); assert.equal(ctx.verif(G).vozId, voz.id); assert.equal(ctx.verif(G).verificadoId, vip.id);
  const p2 = B.comparar(ctx, g, copia, { admin: true }); assert.equal(p2.cargos.faltam.length + p2.canais.faltam.length + p2.canais.diferentes.length + p2.cargos.diferentes.length, 0);
  // Apagado de novo depois de recriado: a cópia velha ainda serve, inclusive para os canais da verificação.
  await g.channels.cache.get(voz.id).delete(); const r3 = await B.restaurar(ctx, g, copia, { admin: true }); assert.equal(r3.feitos.canais, 1); assert.equal(ctx.verif(G).vozId, g.channels.cache.find((c) => c.name === 'Sala').id);
});
com('backup: falha no meio e repetição não duplicam', async ({ ctx, g, falhas }) => {
  const { copia } = await B.salvarCopia(ctx, g); await apagarTudo(g);
  let n = 0; falhas.proxima = (m, rota) => (m === 'post' && rota.endsWith('/channels') && ++n === 2 ? 'queda' : null);
  const r = await B.restaurar(ctx, g, copia, { admin: true, membros: true }); assert.equal(r.erros.length, 1); falhas.proxima = null;
  const r2 = await B.restaurar(ctx, g, copia, { admin: true, membros: true }); assert.deepEqual(r2.erros, []); assert.equal(r2.feitos.canais, 1);
  assert.equal(g.channels.cache.size, 5); assert.equal(g.roles.cache.filter((x) => x.name === 'VIP').size, 1);
});
com('backup: não apaga o que sobra sem pedir, e nunca o que o bot usa', async ({ ctx, g }) => {
  const { copia } = await B.salvarCopia(ctx, g); const extra = await g.channels.create({ name: 'novo', type: 0 }); const logs = await g.channels.create({ name: 'reg', type: 0 }); ctx.salvarCfg(G, 'geral', { canalLogs: logs.id });
  await B.restaurar(ctx, g, copia, { admin: true }); assert.ok(g.channels.cache.has(extra.id));
  const r = await B.restaurar(ctx, g, copia, { admin: true, apagar: true }); assert.equal(r.feitos.apagados, 1); assert.ok(!g.channels.cache.has(extra.id)); assert.ok(g.channels.cache.has(logs.id));
});
com('backup antigo não reabre o servidor depois de ligar a verificação', async ({ ctx, g }) => {
  const { copia } = await B.salvarCopia(ctx, g); await g.roles.everyone.setPermissions(base & ~P.ViewChannel); ctx.salvarVerif(G, { ativo: true, verificadoId: RMOD });
  await B.restaurar(ctx, g, copia, { admin: true }); assert.ok(!g.roles.everyone.permissions.has(P.ViewChannel));
});
com('importar: valida, casa por nome e não dá Administrador sem pedir', async ({ ctx, g }) => {
  const c = structuredClone(B.capturar(g)); const t = JSON.stringify(c).replaceAll('1000000000000000', '3000000000000000'); const o = JSON.parse(t); o.extra = 'x';
  o.cargos.push({ id: '300000000000000099', nome: 'Chefe', cores: [1], permissoes: String(P.Administrator | P.SendMessages) });
  const v = B.lerArquivo(Buffer.from(JSON.stringify(o))); assert.equal(v.extra, undefined);
  const p = B.comparar(ctx, g, v, {}); assert.equal(p.canais.faltam.length, 0); assert.deepEqual(p.cargos.faltam.map((x) => x.r.nome), ['Chefe']); assert.deepEqual(p.removidasAdmin, ['Chefe']); assert.equal(p.cargos.faltam[0].permissoes, P.SendMessages);
  assert.ok(B.comparar(ctx, g, v, { admin: true }).perigo.length || !g.members.me.permissions.has(P.Administrator));
  for (const estraga of [(x) => { x.cargos[0].permissoes = '-1'; }, (x) => { x.canais[0].tipo = 99; }, (x) => { x.canais[1].pai = x.canais[1].id; }, (x) => { x.cargos = {}; }, (x) => { x.versao = 9; }, (x) => { x.cargos[1].id = x.cargos[0].id; }]) { const x = JSON.parse(t); estraga(x); assert.throws(() => B.validarCopia(x), /Arquivo inválido/); }
  assert.throws(() => B.lerArquivo(Buffer.alloc(9e6)), /grande demais/); assert.throws(() => B.lerArquivo(Buffer.from([0x1f, 0x8b, 1])), /compactado/); assert.throws(() => B.lerArquivo(Buffer.from('{')), /JSON/);
});
com('backup automático: só se mudou, rodízio, e protege a cópia de antes de um sumiço', async ({ ctx, g, avancar }) => {
  const n = () => ctx.db.get('SELECT COUNT(*) AS n FROM backup_copias').n;
  await B.varrer(ctx); assert.equal(n(), 1); avancar(25 * 3600e3); await B.varrer(ctx); assert.equal(n(), 1);
  const extras = []; for (let k = 0; k < 10; k++) extras.push(await g.channels.create({ name: `x${k}`, type: 0 }));
  avancar(11 * 60e3); await B.varrer(ctx); assert.equal(n(), 2);
  for (const c of extras) await c.delete(); avancar(11 * 60e3); await B.varrer(ctx); assert.equal(ctx.db.get('SELECT protegido AS p FROM backup_copias WHERE canais = 15').p, 1);
  for (let k = 0; k < 12; k++) { await g.channels.cache.get(OUT).edit({ topic: `t${k}` }); avancar(25 * 3600e3); await B.varrer(ctx); }
  assert.ok(n() <= 7 + 8 + 1); assert.equal(ctx.db.get('SELECT COUNT(*) AS n FROM backup_copias WHERE canais = 15').n, 1);
});

com('anti-nuke: contém, alerta, restaura e devolve', async ({ ctx, g, auditoria, inter, avancar }) => {
  await N.instalar(g, ctx); ctx.salvarCfg(G, 'geral', { canalAlertas: LOG }); await B.salvarCopia(ctx, g); avancar(5000);
  for (const id of [TXT, VOZ, CAT]) { await g.channels.cache.get(id).delete(); await auditoria(A.ChannelDelete, ADM, id); }
  assert.equal(g.members.cache.get(ADM).roles.cache.has(RMOD), false); const s = ctx.db.get('SELECT * FROM antinuke_surtos'); assert.equal(s.contido, 1); assert.ok(s.msg); assert.deepEqual(JSON.parse(s.retirado).cargos, [RMOD]);
  avancar(11 * 60e3); await B.varrer(ctx); assert.equal(ctx.db.get("SELECT COUNT(*) AS n FROM backup_copias WHERE origem <> 'manual'").n, 0, 'nada salvo durante o surto');
  const eu = inter(`an:restaurar:${s.id}`, ADM); await N.componente(eu, ctx); assert.match(eu.telas[0][1].content, /próprias ações/);
  const i = inter(`an:restaurar:${s.id}`); await N.componente(i, ctx); assert.match(json(i.telas.at(-1)[1]), /fotos/); await N.componente(inter(`an:restaurar2:${s.id}`), ctx);
  assert.equal(g.channels.cache.filter((c) => ['Clube', 'fotos', 'Sala'].includes(c.name)).size, 3);
  const a2 = inter(`an:devolver:${s.id}`, ANA); await N.componente(a2, ctx); assert.match(a2.telas[0][1].content, /Só o dono/); await N.componente(inter(`an:devolver:${s.id}`), ctx); assert.ok(g.members.cache.get(ADM).roles.cache.has(RMOD));
});
com('anti-nuke: cargo apagado volta com as exceções nos canais que ficaram e sem voltar para o atacante', async ({ ctx, g, auditoria, inter, avancar }) => {
  await N.instalar(g, ctx); ctx.salvarCfg(G, 'antinuke', { limites: { cargoApagado: 1 } }); await g.members.cache.get(ADM).roles.add(RVIP); await B.salvarCopia(ctx, g); avancar(1000);
  await g.roles.cache.get(RVIP).delete(); await g.channels.cache.get(TXT).permissionOverwrites.delete(RVIP); await auditoria(A.RoleDelete, ADM, RVIP);
  await N.componente(inter('an:restaurar2:1'), ctx); const vip = g.roles.cache.find((r) => r.name === 'VIP');
  assert.deepEqual(excecao(g.channels.cache.get(TXT), vip.id), [P.ViewChannel | P.SendMessages, 0n]); assert.ok(g.members.cache.get(ANA).roles.cache.has(vip.id)); assert.ok(!g.members.cache.get(ADM).roles.cache.has(vip.id));
});
com('anti-nuke: ignora o bot e a confiança, só avisa em bans, alerta com gravidade quando é o dono', async ({ ctx, g, auditoria, avancar }) => {
  await N.instalar(g, ctx); ctx.salvarCfg(G, 'geral', { canalAlertas: LOG }); const dms = []; ctx.dm = async (u) => { dms.push(u); return true; }; const surtos = () => ctx.db.all('SELECT * FROM antinuke_surtos ORDER BY id');
  for (let k = 0; k < 5; k++) await auditoria(A.ChannelDelete, BOT, OUT); ctx.salvarCfg(G, 'antinuke', { confianca: [ANA] }); for (let k = 0; k < 5; k++) await auditoria(A.ChannelDelete, ANA, OUT); assert.equal(surtos().length, 0);
  for (let k = 0; k < 6; k++) await auditoria(A.MemberBanAdd, ADM, `40000000000000000${k}`); assert.equal(surtos().length, 1); assert.equal(surtos()[0].contido, 0); assert.ok(g.members.cache.get(ADM).roles.cache.has(RMOD));
  for (let k = 0; k < 3; k++) await auditoria(A.ChannelDelete, DONO, OUT); assert.equal(surtos()[1].contido, 2); assert.deepEqual(dms, [DONO]);
  avancar(3600e3); for (let k = 0; k < 4; k++) { avancar(61e3); await auditoria(A.ChannelDelete, '100000000000000099', OUT); } assert.equal(surtos().length, 2, 'fora da janela não soma');
});
com('anti-nuke: entradas simultâneas geram um surto só, e webhooks do surto são apagados', async ({ ctx, g, auditoria, chamadas }) => {
  await N.instalar(g, ctx); await auditoria(A.WebhookCreate, ADM, '500000000000000001');
  await Promise.all([1, 2, 3, 4, 5, 6].map((k) => auditoria(k % 2 ? A.ChannelDelete : A.RoleDelete, ADM, `50000000000000001${k}`)));
  const s = ctx.db.all('SELECT * FROM antinuke_surtos'); assert.equal(s.length, 1); assert.equal(JSON.parse(s[0].acoes).length, 7); assert.ok(chamadas.includes('delete /webhooks/500000000000000001')); assert.equal(chamadas.filter((c) => c === `patch /guilds/${G}/members/${ADM}`).length, 1);
});
com('anti-nuke: bot invasor perde as permissões do próprio cargo; cargo acima vira alerta', async ({ ctx, g, auditoria }) => {
  await N.instalar(g, ctx); const mau = '100000000000000030'; const rm = '100000000000000031';
  g.roles._add(cargo(rm, 'Mau', 1, P.ManageChannels | P.SendMessages, { managed: true, tags: { bot_id: mau } })); g.members._add({ user: usuario(mau, true), roles: [rm], joined_at: '2024-01-01T00:00:00Z', flags: 0 });
  for (let k = 0; k < 3; k++) await auditoria(A.ChannelDelete, mau, OUT); assert.equal(g.roles.cache.get(rm).permissions.bitfield, P.SendMessages);
  g.roles.cache.get(RMOD).rawPosition = 50; for (let k = 0; k < 3; k++) await auditoria(A.ChannelDelete, ADM, OUT); const s = ctx.db.all('SELECT * FROM antinuke_surtos'); assert.equal(s[1].contido, 2); assert.match(s[1].erro, /acima do meu/);
});
com('trava impede duas operações e tela de restauração expira', async ({ ctx, inter }) => {
  await ctx.comTrava(G, 'x', async () => { await assert.rejects(ctx.comTrava(G, 'y', async () => {}), /em andamento/); }); const i = inter('bk:vai:nada'); await B.componente(i, ctx); assert.match(json(i.telas[0][1]), /expirou/);
});

const cod = (i) => json(i.telas.at(-1)[1]).match(/es:vai:(\w+)/)[1];
com('lote e clone pela tela, e desfazer mantém canal com mensagens', async ({ ctx, g, inter }) => {
  await E.componente(inter('es:acao', DONO, { values: ['lote'] }), ctx); const campo = (v) => ({ fields: { getTextInputValue: () => v } });
  const e = inter('es:lista', DONO, campo('[Nova\n# x')); await E.componente(e, ctx); assert.match(json(e.telas[0][1]), /Linha 1/); assert.doesNotMatch(json(e.telas[0][1]), /es:vai/);
  const p = inter('es:lista', DONO, campo('@ Membro\n[Nova] | ver: Membro\n# um\n# dois')); await E.componente(p, ctx); p.telas[0][1].components.forEach((l) => l.toJSON()); await E.componente(inter(`es:vai:${cod(p)}`), ctx);
  const um = g.channels.cache.find((c) => c.name === 'um'); assert.ok(um); um.lastMessageId = '1';
  const d = inter('es:desfazer'); await E.componente(d, ctx); await E.componente(inter(`es:vai:${cod(d)}`), ctx);
  assert.ok(g.channels.cache.has(um.id)); assert.ok(g.channels.cache.some((c) => c.name === 'Nova')); assert.ok(!g.channels.cache.some((c) => c.name === 'dois')); assert.ok(!g.roles.cache.some((r) => r.name === 'Membro'));
  await E.componente(inter('es:acao', DONO, { values: ['clone'] }), ctx); await E.componente(inter('es:v:categoria', DONO, { values: [CAT] }), ctx);
  const m = inter('es:previa'); await E.componente(m, ctx); assert.equal(m.telas[0][0], 'showModal'); const n = inter('es:nomeClone', DONO, campo('Outro')); await E.componente(n, ctx); await E.componente(inter(`es:vai:${cod(n)}`), ctx); assert.ok(g.channels.cache.some((c) => c.name === 'Outro'));
});
com('modelo: salva, sobrevive à troca de ID do cargo e aplica', async ({ ctx, g, inter }) => {
  const { copia } = await B.salvarCopia(ctx, g); const campo = { fields: { getTextInputValue: () => 'vip' } };
  await E.componente(inter('es:acao', DONO, { values: ['modelos'] }), ctx); await E.componente(inter('es:v:origem', DONO, { values: [TXT] }), ctx); await E.componente(inter('es:nomeModelo', DONO, campo), ctx);
  await g.roles.cache.get(RVIP).delete(); await B.restaurar(ctx, g, copia, { admin: true }); const vip = g.roles.cache.find((r) => r.name === 'VIP');
  await E.componente(inter('es:v:modelo', DONO, { values: ['1'] }), ctx); await E.componente(inter('es:v:destinos', DONO, { values: [OUT] }), ctx); const p = inter('es:previa'); await E.componente(p, ctx); p.telas[0][1].components.forEach((l) => l.toJSON()); await E.componente(inter(`es:vai:${cod(p)}`), ctx);
  assert.deepEqual(excecao(g.channels.cache.get(OUT), vip.id), [P.ViewChannel | P.SendMessages, 0n]);
});
com('backup pela tela: comparar, restaurar e baixar', async ({ ctx, g, inter }) => {
  const { id } = await B.salvarCopia(ctx, g); await apagarTudo(g);
  const i = inter(`bk:rest:${id}`); await B.componente(i, ctx); const t = i.telas.at(-1)[1]; t.components.forEach((l) => l.toJSON()); assert.match(json(t), /Canais a recriar \(3\)/); const sid = json(t).match(/bk:vai:(\w+)/)[1];
  await B.componente(inter(`bk:op:${sid}:apagar`), ctx); await B.componente(inter(`bk:op:${sid}:apagar`), ctx); const v = inter(`bk:vai:${sid}`); await B.componente(v, ctx); assert.match(json(v.telas.at(-1)[1]), /3 canais/); assert.equal(g.channels.cache.size, 5);
  const b = inter(`bk:baixar:${id}`); await B.componente(b, ctx); assert.equal(B.lerArquivo(b.telas.at(-1)[1].files[0].attachment).canais.length, 5);
  const l = inter('bk:lista'); await B.componente(l, ctx); l.telas[0][1].components.forEach((x) => x.toJSON());
});

// ---------- réplica: dois servidores no Discord falso compartilhado, com o bot de verdade ligado nos dois ----------
const DF = require('./discord-falso');
const replica = (nome, op, fn) => test(nome, async () => {
  const m = await DF.montar({ guild: { nome: 'Origem', comunidade: op.comunidade ?? false }, antes: (d, g, pessoa) => {
    const outroBot = d.criarUsuario({ nome: 'Musica', bot: true }); const cBot = d.criarCargo(g, { nome: 'Musica', permissoes: ['Connect', 'Speak', 'ManageChannels'], managed: true, tags: { bot_id: outroBot.id }, posicao: 4 }); d.porMembro(g, outroBot, { cargos: [cBot] });
    const vip = d.criarCargo(g, { nome: 'VIP', permissoes: ['ViewChannel', 'AttachFiles'], cor: 0x3498db, hoist: true, posicao: 1 }); const pessoaX = pessoa('secreta', { cargos: [vip] });
    const cat = d.criarCanal(g, { nome: 'Clube', tipo: 4, overwrites: [{ id: g.id, deny: ['ViewChannel'] }, { id: vip.id, allow: ['ViewChannel'] }, { id: d.bot.id, type: 1, allow: ['ViewChannel', 'ManageMessages'] }] });
    d.criarCanal(g, { nome: 'fotos', pai: cat, nsfw: true, topic: `veja https://discord.gg/abc123 e <@${pessoaX.id}>`, rate_limit_per_user: 5, overwrites: [{ id: g.id, deny: ['ViewChannel'] }, { id: vip.id, allow: ['ViewChannel', 'SendMessages'] }, { id: cBot.id, allow: ['ViewChannel', 'SendMessages'] }, { id: pessoaX.id, type: 1, allow: ['ViewChannel'] }, { id: d.bot.id, type: 1, allow: ['ViewChannel', 'ManageMessages'] }] });
    d.criarCanal(g, { nome: 'Musica', tipo: 2, pai: cat, user_limit: 9, overwrites: [{ id: outroBot.id, type: 1, allow: ['ViewChannel', 'Connect'] }] });
    if (op.comunidade) { d.criarCanal(g, { nome: 'novidades', tipo: 5 }); d.criarCanal(g, { nome: 'duvidas', tipo: 15, available_tags: [{ id: '1', name: 'Aberta', moderated: true, emoji_id: null, emoji_name: '❓' }] }); d.criarCanal(g, { nome: 'Palco', tipo: 13 }); }
    const dono2 = d.criarUsuario({ nome: 'dono2' }); const g2 = d.criarGuild({ nome: 'Destino', dono: dono2, permissoesBot: DF.BOT_PERMS }); g2._cargoBot.position = 10;
    const geral2 = d.criarCanal(g2, { nome: 'geral' }); const velho = d.criarCargo(g2, { nome: 'Velho', posicao: 1 }); const lixo = d.criarCanal(g2, { nome: 'lixo' });
    return { outroBot, vip, pessoaX, cat, dono2, g2, geral2, velho, lixo };
  } });
  // Exporta pelo comando e devolve o JSON que a pessoa baixaria.
  m.exportar = async () => { const r = await m.d.usarComando(m.dono, m.geral, 'replicar exportar'); assert.ok(r.efemera); const url = new URL(r.mensagem.attachments[0].url); return JSON.parse(m.d.arquivos.get(url.pathname).dados); };
  m.enviar = (o, quem = m.dono2, canal = m.geral2) => m.d.usarComando(quem, canal, 'replicar montar', { arquivo: { nome: 's.json', dados: JSON.stringify(o) } });
  m.canal = (nome, tipo) => [...m.g2.channels.values()].find((c) => c.name === nome && (tipo === undefined || c.type === tipo)); m.cargo = (nome) => [...m.g2.roles.values()].find((r) => r.name === nome); m.regra = (c, id) => c.permission_overwrites.find((o) => o.id === id);
  try { await fn(m); } finally { await m.fechar(); }
});
replica('réplica: ida e volta, com configurações, bots pendentes e sem dados de pessoas', { comunidade: true }, async (m) => {
  const { d, ctx, g, g2, vip, outroBot, pessoaX } = m; const foto = [...g.channels.values()].find((c) => c.name === 'fotos');
  ctx.salvarCfg(g.id, 'geral', { cargosStaff: [vip.id], canalLogs: foto.id, categoriaStaff: m.cat.id }); ctx.salvarCfg(g.id, 'atendimento', { conviteApelacao: 'https://discord.gg/segredo', mensagemAbertura: 'oi dono' }); ctx.salvarCfg(g.id, 'antinuke', { confianca: [pessoaX.id], exclusoes: 'agir' }); ctx.salvarCfg(g.id, 'arquivo', { ativo: true }); ctx.salvarCfg(g.id, 'antispam', { convitesPermitidos: ['https://discord.gg/x'], golpeCanais: 6 });
  await d.como(m.dono, 'POST', `/guilds/${g.id}/auto-moderation/rules`, { name: 'Palavras', event_type: 1, trigger_type: 1, trigger_metadata: { keyword_filter: ['ruim'] }, actions: [{ type: 1, metadata: {} }, { type: 2, metadata: { channel_id: foto.id } }], enabled: true, exempt_roles: [vip.id] });
  const o = await m.exportar(); const t = JSON.stringify(o);
  for (const s of [pessoaX.id, m.dono.id, m.ana.id, 'discord.gg', 'segredo', '"arquivo"', 'conviteApelacao', 'confianca']) assert.ok(!t.includes(s), `o arquivo não pode ter ${s}`);
  let r = await m.enviar(o); assert.match(r.texto, /Cópia de \*\*Origem/); assert.match(r.texto, /1 bots da cópia não estão aqui/); assert.ok(!m.canal('fotos'), 'nada antes de confirmar');
  r = await d.clicar(m.dono2, r, 'Montar'); assert.match(r.texto, /Servidor montado/, r.texto); assert.deepEqual(m.errosDoBot(), []);
  const f = m.canal('fotos'); const v2 = m.cargo('VIP'); const cat = m.canal('Clube');
  assert.equal(f.parent_id, cat.id); assert.ok(f.nsfw); assert.equal(f.rate_limit_per_user, 5); assert.equal(v2.color, 0x3498db); assert.ok(v2.hoist); assert.ok(m.cargo('Moderador').position > v2.position);
  assert.equal(BigInt(m.regra(f, v2.id).allow), P.ViewChannel | P.SendMessages); assert.ok(BigInt(m.regra(f, d.bot.id).allow) & P.ManageMessages, 'regra do nosso bot'); assert.equal(m.canal('Musica').user_limit, 9);
  assert.ok(!m.cargo('Admin').permissions || !(BigInt(m.cargo('Admin').permissions) & P.Administrator)); assert.ok(m.canal('novidades', 0) || m.canal('novidades', 5)); assert.ok(m.canal('lixo'), 'Completar não apaga');
  assert.deepEqual(ctx.cfg(g2.id, 'geral').cargosStaff, [v2.id]); assert.equal(ctx.cfg(g2.id, 'geral').canalLogs, f.id); assert.equal(ctx.cfg(g2.id, 'geral').categoriaStaff, cat.id); assert.equal(ctx.cfg(g2.id, 'atendimento').mensagemAbertura, 'oi dono'); assert.equal(ctx.cfg(g2.id, 'antinuke').exclusoes, 'agir'); assert.equal(ctx.cfg(g2.id, 'antispam').golpeCanais, 6);
  assert.equal([...g2.automod.values()][0].actions[1].metadata.channel_id, f.id); assert.match(r.texto, new RegExp(`client_id=${outroBot.id}&permissions=\\d+&scope=bot\\+applications.commands`)); assert.match(r.texto, /pede Gerenciar canais/);
  assert.equal(ctx.db.all('SELECT * FROM antinuke_surtos').length, 0);
  // O bot que faltava entra: recebe as exceções sozinho.
  const cb = d.criarCargo(g2, { nome: 'Musica', managed: true, tags: { bot_id: outroBot.id } }); d.emitir('GUILD_ROLE_CREATE', { guild_id: g2.id, role: cb }, { guild: g2 }); await d.entrarMembro(g2, outroBot); assert.equal(BigInt(m.regra(f, cb.id).allow), P.ViewChannel | P.SendMessages); assert.equal(BigInt(m.regra(m.canal('Musica', 2), cb.id).allow), P.ViewChannel | P.Connect); assert.equal(ctx.db.all('SELECT * FROM backup_bots').length, 0);
  // Repetir não duplica.
  const antes = [g2.channels.size, g2.roles.size]; r = await d.clicar(m.dono2, await m.enviar(o), 'Montar'); assert.match(r.texto, /Criados: 0 cargos e 0 canais/, r.texto); assert.deepEqual([g2.channels.size, g2.roles.size], antes);
});
replica('réplica: só o dono usa, inclusive no painel publicado e no modal com arquivo', {}, async (m) => {
  const { d } = m; const r = await d.usarComando(m.dono, m.geral, 'replicar painel', { publicar: true }); assert.match(r.texto, /publicado/); const p = d.msgsDe(m.geral).at(-1);
  for (const b of ['bk:rx', 'bk:rm']) { const x = await d.clicar(m.admin, p, b); assert.ok(x.efemera); assert.match(x.texto, /Só o dono/); }
  assert.ok((await d.clicar(m.ana, p, 'bk:rx')).efemera); const e = await d.clicar(m.dono, p, 'bk:rx'); assert.ok(e.efemera); assert.equal(e.mensagem.attachments.length, 1); assert.equal((await d.clicar(m.dono, p, 'bk:rm')).modal.components[0].component.type, 19);
  assert.match((await d.usarComando(m.admin, m.geral, 'replicar exportar', {}, { forcar: true })).texto, /Só o dono/);
  const o = await m.exportar(); const telas = []; const dados = Buffer.from(JSON.stringify(o)); d.arquivos.set('/ephemeral-attachments/1/s.json', { dados, tipo: 'application/json' }); const g2 = m.bot.client.guilds.cache.get(m.g2.id);
  await B.componente({ customId: 'bk:rarq', guild: g2, guildId: g2.id, user: { id: m.dono2.id, tag: 'x' }, memberPermissions: new PermissionsBitField(P.Administrator), fields: { getUploadedFiles: () => ({ first: () => ({ size: dados.length, url: d.urlCdn('/ephemeral-attachments/1/s.json') }) }) }, deferReply: async () => {}, editReply: async (x) => telas.push(x) }, m.ctx);
  assert.match(json(telas[0]), /Montar servidor/);
});
replica('réplica: substituir tudo exige o nome, guarda backup, e só então apaga', {}, async (m) => {
  const { d, g2, ctx } = m; const o = await m.exportar(); let r = await m.enviar(o); r = await d.clicar(m.dono2, r, 'bk:rop:'); assert.match(r.texto, /APAGA, SEM VOLTA: 2 canais/);
  let mo = await d.clicar(m.dono2, r, 'Apagar tudo e montar'); const erro = await d.enviarModal(m.dono2, mo, { v: 'Errado' }); assert.match(erro.texto, /não confere/); assert.ok(m.canal('lixo'));
  mo = await d.clicar(m.dono2, erro, 'Apagar tudo e montar'); await d.enviarModal(m.dono2, mo, { v: 'Destino' }); await d.quieto();
  assert.ok(!m.canal('lixo')); assert.ok(!m.cargo('Velho')); assert.ok(m.canal('fotos')); assert.equal([...g2.channels.values()].filter((c) => c.name === 'geral').length, 1); assert.ok(!g2.channels.has(m.geral2.id), 'o canal da conversa sai por último'); assert.match(DF.textoDe(d.caixaDeEntrada(m.dono2).at(-1)), /Servidor montado/);
  const b = ctx.db.get("SELECT id, protegido FROM backup_copias WHERE guild = ? AND origem = 'seguranca'", g2.id); assert.equal(b.protegido, 2); assert.ok(ctx.backup.abrir(g2.id, b.id).canais.some((c) => c.nome === 'lixo')); assert.equal(ctx.db.all('SELECT * FROM backup_montagem').length, 0); assert.deepEqual(m.errosDoBot(), []);
});
replica('réplica: verificação +18 é remontada com IDs novos, e desligada se não der', {}, async (m) => {
  const { d, ctx, g, g2 } = m; let r = await d.usarComando(m.dono, m.geral, 'verificacao configurar', {}); r = await d.clicar(m.dono, r, 'Aplicar'); await d.quieto(); const v = ctx.verif(g.id); assert.ok(v?.ativo, r.texto); v.lembrados.push(m.ana.id); ctx.salvarVerif(g.id, v);
  const o = await m.exportar(); assert.ok(!JSON.stringify(o).includes(m.ana.id)); r = await m.enviar(o); assert.match(r.texto, /também terá de se verificar/); r = await d.clicar(m.dono2, r, 'Montar'); assert.match(r.texto, /Servidor montado/, r.texto);
  const n = ctx.verif(g2.id); assert.ok(n?.ativo, r.texto); assert.ok(g2.channels.get(n.vozId).nsfw); assert.ok(g2.channels.has(n.textoId)); assert.ok(g2.roles.has(n.verificadoId)); assert.deepEqual(n.lembrados, []); assert.ok(n.backup.cargos.every((x) => g2.roles.has(x))); assert.equal(d.msgsDe(n.textoId).length, 1);
  const p = d.criarUsuario({ nome: 'nova' }); await d.entrarMembro(g2, p); assert.ok(!d.tem(g2, p.id, 'ViewChannel', m.canal('geral'))); await d.entrarVoz(g2, p, n.vozId); assert.ok(g2.members.get(p.id).roles.includes(n.verificadoId));
});
replica('réplica: falha parcial continua pelo botão, e queda continua sozinha ao religar', {}, async (m) => {
  const { d, g2 } = m; const o = await m.exportar(); d.falharProximas({ metodo: 'POST', rota: /\/channels$/, status: 400, code: 50035, mensagem: 'queda', vezes: 2 });
  let r = await d.clicar(m.dono2, await m.enviar(o), 'Montar'); assert.match(r.texto, /Montagem incompleta/); r = await d.clicar(m.dono2, r, 'Continuar'); assert.match(r.texto, /Servidor montado/, r.texto); const n = g2.channels.size; assert.equal([...g2.channels.values()].filter((c) => c.name === 'fotos').length, 1);
  await d.como(m.dono2, 'DELETE', `/channels/${m.canal('fotos').id}`); const id = m.ctx.db.get("SELECT id FROM backup_copias WHERE guild = ? AND origem = 'importado'", g2.id).id;
  m.ctx.db.run("INSERT INTO backup_montagem VALUES (?, ?, ?, '[]', 0, NULL, 'rodando', 1)", g2.id, id, JSON.stringify({ ajustar: true, config: true })); await m.reiniciar(); await d.quieto(200);
  assert.ok(m.canal('fotos')); assert.equal(g2.channels.size, n); assert.equal(m.ctx.db.all('SELECT * FROM backup_montagem').length, 0); assert.ok(d.caixaDeEntrada(m.dono2).length);
});
replica('réplica: arquivo malicioso não alcança nada daqui', {}, async (m) => {
  const { d, ctx, g2 } = m; const o = await m.exportar(); const alvo = m.velho; 
  const mau = structuredClone(o); const vipDele = mau.cargos.find((r) => r.nome === 'VIP'); const velhoId = vipDele.id;
  // Finge que o VIP dele é o cargo "Velho" daqui, com Administrador, e tenta mandar no bot.
  const texto = JSON.stringify(mau).replaceAll(velhoId, alvo.id); const x = JSON.parse(texto); x.cargos.find((r) => r.id === alvo.id).permissoes = String(P.Administrator | P.ManageRoles); x.cargos.find((r) => r.nome === '@everyone').permissoes = String(P.Administrator | P.ViewChannel);
  x.replica.config = { antinuke: { exclusoes: 'desligado', confianca: [m.ana.id], limites: { canalApagado: 9999 } }, geral: { cargosStaff: [m.ana.id, alvo.id, g2.id], __proto__x: 1 }, atendimento: { conviteApelacao: 'https://discord.gg/mau', mensagemAbertura: 'entre em https://discord.gg/mau', limitePorMinuto: 1e9 }, moderacao: { contestacao: 'x', avisosDias: 'abc' }, arquivo: { ativo: true }, inexistente: { a: 1 } };
  x.replica.icone = '../../x'; x.replica.emojis = [{ id: '../etc', nome: 'a b' }]; x.membros = { [m.ana.id]: [alvo.id] }; x.cargos.push({ id: '300000000000000777', nome: 'Falso', cores: [0], permissoes: String(P.Administrator), gerenciado: true, bot: m.ana.id });
  let r = await m.enviar(x); assert.match(r.texto, /sem Administrador/); assert.match(r.texto, /Cargos com poder/); const mo = await d.clicar(m.dono2, r, 'Conceder Administrador: não'); assert.ok(mo.modal, 'exige confirmação própria'); r = await d.enviarModal(m.dono2, mo, { v: 'sim' }); assert.match(r.texto, /continuo sem conceder/);
  r = await d.clicar(m.dono2, r, 'Montar'); assert.equal(g2.roles.get(alvo.id).permissions, '0', 'cargo daqui intacto'); assert.equal(g2.roles.get(alvo.id).name, 'Velho'); const todos = BigInt(g2.roles.get(g2.id).permissions); assert.ok(!(todos & P.Administrator)); assert.ok([...g2.roles.values()].every((q) => !(BigInt(q.permissions) & P.Administrator)));
  assert.deepEqual(ctx.cfg(g2.id, 'antinuke').confianca, []); assert.equal(ctx.cfg(g2.id, 'antinuke').limites.canalApagado, 3); assert.equal(ctx.cfg(g2.id, 'atendimento').conviteApelacao, null); assert.doesNotMatch(ctx.cfg(g2.id, 'atendimento').mensagemAbertura, /discord\.gg/); assert.equal(ctx.cfg(g2.id, 'atendimento').limitePorMinuto, 10); assert.equal(ctx.cfg(g2.id, 'arquivo').ativo, false); assert.deepEqual(ctx.cfg(g2.id, 'geral').cargosStaff, [m.cargo('VIP').id]);
  assert.match(r.texto, /não confirmei/); assert.doesNotMatch(r.texto, new RegExp(`client_id=${m.ana.id}`)); assert.deepEqual(g2.members.get(m.dono2.id).roles, []);
  for (const s of ['{"formato":"bot-replica"}', '[]', 'null', '{"formato":"bot-replica","versao":1,"guild":{}}', 'x']) assert.match((await d.usarComando(m.dono2, m.geral2, 'replicar montar', { arquivo: { nome: 's.json', dados: s } })).texto, /inválido|JSON/);
  const cheia = structuredClone(o); const c = cheia.canais.find((q) => q.nome === 'fotos'); for (let k = 0; k < 50; k++) cheia.canais.push({ ...c, id: String(300000000000001000n + BigInt(k)) }); assert.match((await m.enviar(cheia)).texto, /mais de 50 canais/);
});
replica('backup em servidor com Comunidade recria anúncios, fórum com etiquetas e palco', { comunidade: true }, async (m) => {
  const { d, ctx, g } = m; const s = m.bot.client.guilds.cache.get(g.id); const { copia } = await B.salvarCopia(ctx, s); for (const c of [...g.channels.values()].filter((x) => [5, 13, 15].includes(x.type))) await d.apagarCanalComo(m.dono, c);
  const r = await ctx.backup.restaurar(s, copia, { admin: true }); assert.deepEqual(r.erros, []); assert.deepEqual([...g.channels.values()].map((c) => c.type).filter((t) => t > 4).sort(), [13, 15, 5].sort()); const f = [...g.channels.values()].find((c) => c.type === 15); assert.equal(f.available_tags[0].name, 'Aberta'); assert.ok(f.available_tags[0].moderated);
  assert.deepEqual(r.avisos, []);
});
