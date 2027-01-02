const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Collection, PermissionsBitField, PermissionFlagsBits: P, ChannelType, SnowflakeUtil, AuditLogEvent: A } = require('discord.js');
const { criarBot } = require('../index.js');
const M = require('../modulos/moderacao');
const R = require('../modulos/registros');
const { HORA, DIA } = require('../nucleo/util');

const bits = (...p) => new PermissionsBitField(p.map((x) => P[x]));
const TUDO = Object.keys(P).filter((x) => x !== 'Administrator');
let seq = 0; let agora; let bot; let ctx; let g; let pasta; let chamadas;
const idEm = (ms) => String(SnowflakeUtil.generate({ timestamp: ms, increment: BigInt(seq++ % 4000) }));
const ID = { eu: '100000000000000001', dono: '100000000000000002', mod: '100000000000000003', alvo: '100000000000000004', leigo: '100000000000000005', outro: '100000000000000006', guild: '200000000000000001', staff: '300000000000000001', falante: '300000000000000002' };

function cargo(id, perms, posicao) { const r = { id, name: `c${id.slice(-1)}`, permissions: perms, position: posicao, managed: false, editable: true, toString: () => `<@&${id}>`, comparePositionTo: (o) => posicao - o.position }; g.roles.cache.set(id, r); return r; }
function membro(id, perms, cargos = [], posicao = 1) {
  const user = { id, tag: `u${id.slice(-1)}`, username: `u${id.slice(-1)}`, bot: id === ID.eu, createdTimestamp: 0, dms: [], async send(p) { user.dms.push(p); return { id: idEm(agora) }; } };
  const roles = new Collection([[ID.guild, g.roles.cache.get(ID.guild)], ...cargos.map((c) => [c, g.roles.cache.get(c)])]);
  const m = { id, user, guild: g, permissions: perms, manageable: true, joinedTimestamp: 1, communicationDisabledUntilTimestamp: null,
    roles: { cache: roles, highest: { position: posicao, comparePositionTo: (o) => posicao - o.position } },
    async timeout(ms) { m.communicationDisabledUntilTimestamp = ms ? agora + ms : null; chamadas.push(['timeout', id, ms]); }, async kick() { chamadas.push(['kick', id]); g.members.cache.delete(id); } };
  g.members.cache.set(id, m); bot.client.users.cache.set(id, user); return m;
}
function canal(id, { type = ChannelType.GuildText, ows = [], parentId = null, base } = {}) {
  const cache = new Collection(ows.map((o) => [o.id, { ...o, allow: o.allow ?? bits(), deny: o.deny ?? bits() }]));
  const msgs = new Collection();
  const c = { id, type, name: `n${id}`, guild: g, parentId, enviadas: [], msgs, buscas: 0, toString: () => `<#${id}>`, isTextBased: () => type !== ChannelType.GuildForum, permissionsFor: (x) => base?.(x) ?? x.permissions,
    get lastMessageId() { return [...msgs.keys()].sort((a, b) => (BigInt(a) < BigInt(b) ? 1 : -1))[0] ?? null; },
    async send(p) { const m = { id: idEm(agora), channelId: id, p }; c.enviadas.push(m); return m; },
    async bulkDelete(ids) { ids.forEach((x) => msgs.delete(x)); chamadas.push(['bulk', id, ids.length]); },
    messages: {
      async fetch({ limit, before }) { c.buscas++; return new Collection([...msgs].filter(([k]) => !before || BigInt(k) < BigInt(before)).sort((a, b) => (BigInt(a[0]) < BigInt(b[0]) ? 1 : -1)).slice(0, limit)); },
      async edit(mid, p) { Object.assign(c.enviadas.find((m) => m.id === mid).p, p); }, async delete(x) { msgs.delete(x); chamadas.push(['apagou', x]); },
    },
    permissionOverwrites: { cache,
      async edit(oid, op, { type: t }) { const o = cache.get(oid) ?? { id: oid, type: t, allow: bits(), deny: bits() }; const al = new PermissionsBitField(o.allow); const de = new PermissionsBitField(o.deny); for (const [p, v] of Object.entries(op)) { al.remove(P[p]); de.remove(P[p]); if (v === true) al.add(P[p]); if (v === false) de.add(P[p]); } cache.set(oid, { ...o, allow: al, deny: de }); },
      async delete(oid) { cache.delete(oid); } } };
  g.channels.cache.set(id, c); return c;
}
function msg(c, autorId, content, haMs = 1000, extra = {}) { const id = idEm(agora - haMs); const m = { id, channel: c, channelId: c.id, guild: g, guildId: g.id, author: bot.client.users.cache.get(autorId), content, createdTimestamp: agora - haMs, pinned: false, partial: false, attachments: new Collection(), ...extra }; c.msgs.set(id, m); return m; }
function inter(quem, ops = {}, extra = {}) {
  const m = g.members.cache.get(quem); const get = (n) => ops[n] ?? null;
  const i = { user: m.user, member: m, guild: g, guildId: g.id, memberPermissions: m.permissions, channel: g.channels.cache.get('logs'), respostas: [], modais: [], ...extra,
    options: { getSubcommand: () => ops.sub, getString: get, getInteger: get, getBoolean: get, getRole: get, getChannel: get, getUser: (n) => (ops[n] ? { id: ops[n] } : null), getMember: (n) => g.members.cache.get(ops[n]) ?? null },
    async editReply(p) { i.respostas.push(p); return p; }, async reply(p) { i.respostas.push(p); }, async update(p) { i.respostas.push(p); }, async deferReply() { i.adiada = true; }, async showModal(x) { i.modais.push(x.toJSON()); } };
  return i;
}
const comando = (nome) => bot.mods.comandos.get(nome);
const rodar = async (nome, quem, ops, extra) => { const i = inter(quem, ops, extra); await comando(nome).executar(i, ctx); return i; };
const clicar = async (customId, quem, campos) => { const i = inter(quem, {}, { customId, fields: { getTextInputValue: (n) => campos?.[n] } }); await bot.mods.prefixos.get(customId.split(':')[0]).componente(i, ctx); return i; };
const texto = (p) => JSON.stringify(p?.embeds ? { ...p, embeds: p.embeds.map((e) => e.toJSON?.() ?? e), components: p.components?.map((x) => x.toJSON?.() ?? x) } : p);
const ids = (p) => p.components.flatMap((l) => l.toJSON().components.map((c) => c.custom_id));
const casos = (tipo) => ctx.db.all('SELECT * FROM casos WHERE tipo = ? ORDER BY numero', tipo);
const respiro = () => new Promise((r) => { setTimeout(r, 15); });
const avisar = async (n) => { for (let k = 0; k < n; k++) { await ctx.punir(g, ID.alvo, 'aviso', g.members.cache.get(ID.mod), { motivo: `a${k}` }); await respiro(); } };

beforeEach(() => {
  agora = Date.now(); chamadas = []; pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'mod-')); R.espera.ms = 0;
  bot = criarBot({ pasta, agora: () => agora, tarefas: false }); ctx = bot.ctx;
  g = { id: ID.guild, name: 'Teste', ownerId: ID.dono, available: true, memberCount: 5, features: [], roles: { cache: new Collection() }, channels: { cache: new Collection(), fetch: async () => null }, members: { cache: new Collection(), fetch: async (id) => { const m = g.members.cache.get(id); if (!m) throw Object.assign(new Error('Unknown Member'), { code: 10007 }); return m; } }, bans: { lista: new Set(), async create(id) { chamadas.push(['ban', id]); g.bans.lista.add(id); g.members.cache.delete(id); }, async remove(id) { if (!g.bans.lista.delete(id)) throw new Error('Unknown Ban'); }, async fetch(id) { if (!g.bans.lista.has(id)) throw new Error('Unknown Ban'); return {}; } } };
  cargo(ID.guild, bits('ViewChannel', 'SendMessages'), 0); cargo(ID.staff, bits('ModerateMembers'), 5); cargo(ID.falante, bits('SendMessages'), 2);
  bot.client.guilds.cache.set(g.id, g);
  const eu = membro(ID.eu, bits(...TUDO), [], 99); g.members.me = eu; bot.client.user = eu.user;
  membro(ID.dono, bits('Administrator'), [], 50); membro(ID.mod, bits('ModerateMembers', 'KickMembers', 'BanMembers', 'ManageMessages', 'ManageChannels', 'ViewAuditLog', 'ViewChannel', 'ManageGuild'), [ID.staff], 5);
  membro(ID.alvo, bits('SendMessages')); membro(ID.leigo, bits('SendMessages')); membro(ID.outro, bits('SendMessages'));
  canal('logs'); canal('alertas'); ctx.salvarCfg(g.id, 'geral', { canalLogs: 'logs', canalAlertas: 'alertas' });
});
afterEach(async () => { await R.descarregarTudo(); bot.db.fechar(); fs.rmSync(pasta, { recursive: true, force: true }); });

test('comandos e configuração dentro dos limites do Discord', () => {
  for (const m of [M, R]) {
    assert.ok(m.campos.length <= 25);
    for (const c of m.campos) assert.ok(c.chave in m.padrao && c.nome.length <= 45 && (c.dica ?? '').length <= 100, c.chave);
    for (const c of m.comandos) c.dados.toJSON();
  }
});
test('punir: exige motivo, permissão do moderador e registra', async () => {
  await assert.rejects(rodar('punir', ID.mod, { sub: 'avisar', usuario: ID.alvo, motivo: '  ' }), /motivo/);
  await assert.rejects(rodar('punir', ID.mod, { sub: 'silenciar', usuario: ID.alvo, motivo: 'x', duracao: 'abc' }), /Duração/);
  const i = await rodar('punir', ID.mod, { sub: 'silenciar', usuario: ID.alvo, motivo: 'spam', duracao: '2h' });
  assert.match(i.respostas[0].content, /Caso \*\*#1/); assert.deepEqual(chamadas[0], ['timeout', ID.alvo, 2 * HORA]);
  // Cargo só de staff avisa, mas não bane, salvo se a configuração liberar.
  ctx.salvarCfg(g.id, 'geral', { cargosStaff: [ID.falante] }); g.members.cache.get(ID.leigo).roles.cache.set(ID.falante, {});
  await rodar('punir', ID.leigo, { sub: 'avisar', usuario: ID.outro, motivo: 'x' }).catch((e) => assert.match(e.message, /cargo/));
  await assert.rejects(rodar('punir', ID.leigo, { sub: 'banir', usuario: '100000000000000099', motivo: 'x' }), /Banir membros/);
  ctx.salvarCfg(g.id, 'moderacao', { liberarStaff: true });
  await rodar('punir', ID.leigo, { sub: 'banir', usuario: '100000000000000099', motivo: 'x' });
  assert.equal(casos('ban').length, 1);
});
test('menor de idade: confirma, explica e o ban sai sozinho em 1 ano', async () => {
  ctx.salvarCfg(g.id, 'moderacao', { menorTexto: 'Falamos de vinhos.' });
  const i = await rodar('punir', ID.mod, { sub: 'menor-de-idade', usuario: ID.alvo });
  assert.equal(chamadas.length, 0); assert.match(texto(i.respostas[0]), /Não peça documento/);
  const ok = ids(i.respostas[0])[0]; const { user } = g.members.cache.get(ID.alvo);
  const intruso = await clicar(ok, ID.dono); assert.match(intruso.respostas[0].content, /expirada/);
  await clicar(ok, ID.mod);
  assert.deepEqual(chamadas[0], ['ban', ID.alvo]);
  const dm = texto(user.dms[0]); for (const x of [/maiores de 18/, /não é uma punição/, /vinhos/, /<t:\d+:D>/, /Foi engano/]) assert.match(dm, x);
  await clicar(ok, ID.mod); assert.equal(casos('ban').length, 1);
  agora += 365 * DIA + 1000; await ctx.varrerTemporarias(); assert.equal(g.bans.lista.size, 0);
});
test('degraus: valida, aplica uma vez, repete o último e ignora anulados e antigos', async () => {
  assert.throws(() => M.lerDegraus('3 = dançar')); assert.throws(() => M.lerDegraus('3 = expulsar 1h')); assert.throws(() => M.lerDegraus('3 = expulsar\n3 = banir')); assert.deepEqual(M.lerDegraus(null), []);
  ctx.salvarCfg(g.id, 'moderacao', { avisosAtivo: true, degraus: '2 = silenciar 1h\n4 = quarentena' });
  await avisar(1); assert.equal(casos('timeout').length, 0);
  await rodar('perdoar', ID.mod, { sub: 'caso', numero: 1, motivo: 'erro' });
  await avisar(1); assert.equal(casos('timeout').length, 0);
  await avisar(1); assert.equal(casos('timeout').length, 1); assert.equal(casos('timeout')[0].autor, ID.eu);
  const ultimo = casos('aviso').at(-1).numero;
  ctx.bus.emit('punicao', { guild: g, usuarioId: ID.alvo, tipo: 'aviso', caso: ultimo, autorId: ID.mod }); await respiro();
  assert.equal(casos('timeout').length, 1);
  agora += 31 * DIA; await avisar(1); assert.equal(casos('timeout').length, 1);
});
test('degraus: não encurta silêncio permanente e avisa quando o alvo é da equipe', async () => {
  ctx.salvarCfg(g.id, 'moderacao', { avisosAtivo: true, degraus: '1 = silenciar 1h' });
  await ctx.punir(g, ID.alvo, 'timeout', g.members.cache.get(ID.mod), { motivo: 'x' }); await avisar(1);
  assert.equal(casos('timeout').length, 1);
  await ctx.punir(g, ID.mod, 'aviso', g.members.cache.get(ID.dono), { motivo: 'x' }); await respiro();
  assert.match(texto(g.channels.cache.get('alertas').enviadas.at(-1).p), /não apliquei/);
});
test('histórico paginado, notas e casos', async () => {
  for (let n = 0; n < 10; n++) ctx.criarCaso(g.id, { usuario: '100000000000000077', autor: ID.mod, tipo: 'aviso', motivo: `m${n}` });
  await rodar('nota', ID.mod, { sub: 'adicionar', usuario: '100000000000000077', texto: 'segredo' });
  const i = await rodar('historico', ID.mod, { usuario: '100000000000000077' });
  assert.match(texto(i.respostas[0]), /Página 1 de 2/); assert.match(texto(i.respostas[0]), /Notas \(1\)/);
  assert.match(texto((await clicar(ids(i.respostas[0])[1], ID.mod)).respostas[0]), /m0/);
  assert.match(texto((await clicar(ids(i.respostas[0])[2], ID.mod)).respostas[0]), /segredo/);
  await assert.rejects(clicar(ids(i.respostas[0])[2], ID.leigo), /equipe/);
  await rodar('caso', ID.mod, { sub: 'editar', numero: 3, motivo: 'novo' }); assert.equal(casos('aviso')[2].motivo, 'novo');
  ctx.criarCaso(g.id, { usuario: ID.mod, autor: ID.dono, tipo: 'aviso', motivo: 'x' });
  await assert.rejects(rodar('caso', ID.mod, { sub: 'anular', numero: 11, motivo: 'x' }), /seu/);
  await assert.rejects(rodar('perdoar', ID.mod, { sub: 'banimento', id: '100000000000000088', motivo: 'x' }), /não está banida/);
});
test('limpar: filtros, fixadas, 14 dias e todos os canais', async () => {
  const c = canal('c1'); for (let n = 0; n < 150; n++) msg(c, ID.leigo, `oi ${n}`, 1000 + n);
  msg(c, ID.alvo, 'veja https://x.y', 500); const fix = msg(c, ID.alvo, 'fixa', 400, { pinned: true }); const velha = msg(c, ID.alvo, 'velha', 15 * DIA);
  let i = await rodar('limpar', ID.mod, { sub: 'canal', canal: c, quantidade: 500, usuario: ID.alvo });
  assert.match(i.respostas[0].content, /1 mensagem apagada/); assert.match(i.respostas[0].content, /14 dias/); assert.ok(c.msgs.has(fix.id) && c.msgs.has(velha.id));
  i = await rodar('limpar', ID.mod, { sub: 'canal', canal: c, quantidade: 120 });
  assert.deepEqual(chamadas.filter((x) => x[0] === 'bulk').map((x) => x[2]), [1, 100, 20]);
  await assert.rejects(rodar('limpar', ID.mod, { sub: 'canal', canal: g.channels.cache.get('logs'), quantidade: 5 }), /administradores/);
  const c2 = canal('c2'); const parado = canal('c3'); msg(c2, ID.outro, 'a'); msg(parado, ID.outro, 'b', 3 * DIA); msg(c, ID.outro, 'c');
  i = await rodar('limpar', ID.mod, { sub: 'usuario', usuario: ID.outro });
  assert.match(i.respostas[0].content, /2 mensagens/); assert.equal(parado.buscas, 0);
});
test('trancar: restaura exatamente e respeita verificação e equipe', async () => {
  const ows = [{ id: ID.guild, type: 0, allow: bits('AddReactions'), deny: bits('AttachFiles') }, { id: ID.falante, type: 0, allow: bits('SendMessages', 'ViewChannel') }];
  const c = canal('c1', { ows, parentId: 'cat' }); const novo = canal('c2', { parentId: 'cat' }); canal('vt', { parentId: 'cat' });
  ctx.salvarVerif(g.id, { textoId: 'vt', vozId: 'vv' });
  const foto = (x) => [...x.permissionOverwrites.cache.values()].map((o) => `${o.id}:${o.allow.bitfield}:${o.deny.bitfield}`).sort();
  const antes = [foto(c), foto(novo)];
  const i = await rodar('trancar', ID.mod, { sub: 'categoria', categoria: { id: 'cat', name: 'cat', permissionsFor: (m) => m.permissions }, motivo: 'raid' });
  assert.match(i.respostas[0].content, /2 canais trancados/); assert.match(i.respostas[0].content, /1 pulados/);
  const o = c.permissionOverwrites.cache; assert.ok(o.get(ID.guild).deny.has(P.SendMessages)); assert.ok(!o.get(ID.falante).allow.has(P.SendMessages)); assert.ok(o.get(ID.eu).allow.has(P.SendMessages));
  await rodar('trancar', ID.mod, { sub: 'canal', canal: c, motivo: 'de novo' });
  await rodar('destrancar', ID.mod, { sub: 'servidor' });
  assert.deepEqual([foto(c), foto(novo)], antes); assert.equal(ctx.db.all('SELECT * FROM moderacao_trancas').length, 0);
  await assert.rejects(rodar('trancar', ID.leigo, { sub: 'canal', canal: c, motivo: 'x' }), /equipe/);
  const s = await rodar('trancar', ID.mod, { sub: 'servidor', motivo: 'raid' }); assert.deepEqual(foto(c), antes[0]);
  await clicar(ids(s.respostas[0])[0], ID.mod); assert.ok(estaNegado(c)); assert.ok(!estaNegado(g.channels.cache.get('logs')));
});
const estaNegado = (c) => Boolean(c.permissionOverwrites.cache.get(ID.guild)?.deny.has(P.SendMessages));
test('trancar: falha no meio desfaz tudo', async () => {
  const c = canal('c1'); const { edit } = c.permissionOverwrites;
  c.permissionOverwrites.edit = async (id, ...r) => { if (id === ID.guild && r[0].SendMessages === false) throw new Error('sem acesso'); return edit(id, ...r); };
  const i = await rodar('trancar', ID.mod, { sub: 'canal', canal: c, motivo: 'x' });
  assert.match(i.respostas[0].content, /sem acesso/); assert.equal(c.permissionOverwrites.cache.size, 0); assert.equal(ctx.db.all('SELECT * FROM moderacao_trancas').length, 0);
});
async function denunciar(quem, m, motivo = 'ofensa') {
  const i = await rodar('Denunciar mensagem', quem, {}, { targetMessage: m });
  return clicar(i.modais[0].custom_id, quem, { motivo });
}
test('denúncias: junta repetidas, decide e não expõe quem denunciou', async () => {
  const c = canal('c1'); const m = msg(c, ID.alvo, 'xingamento'); const { user } = g.members.cache.get(ID.alvo); const alertas = g.channels.cache.get('alertas');
  await denunciar(ID.leigo, m); await denunciar(ID.outro, m, 'também vi');
  assert.match((await denunciar(ID.outro, m)).respostas[0], /já denunciou/);
  assert.equal(alertas.enviadas.length, 1); const p = alertas.enviadas[0].p; assert.match(texto(p), /Denúncias: 2/); assert.match(texto(p), /xingamento/);
  const [assumir, apagar, aviso] = ids(p); assert.equal(ids(p).length, 5);
  await assert.rejects(clicar(assumir, ID.leigo), /equipe/);
  await clicar(assumir, ID.mod); await clicar(apagar, ID.mod); assert.ok(!c.msgs.has(m.id)); assert.match(texto(alertas.enviadas[0].p), /Mensagem apagada por/);
  const modal = (await clicar(aviso, ID.mod)).modais[0]; await clicar(modal.custom_id, ID.mod, { motivo: 'respeite os outros' });
  assert.equal(casos('aviso').length, 1); assert.match(texto(alertas.enviadas[0].p), /Resolvida/); assert.equal(ids(alertas.enviadas[0].p).length, 0);
  const dm = texto(user.dms[0]); for (const x of [ID.leigo, ID.outro, 'ofensa', 'enúncia']) assert.ok(!dm.includes(x));
  assert.equal(g.members.cache.get(ID.leigo).user.dms.length, 1);
  await assert.rejects(clicar(modal.custom_id, ID.mod, { motivo: 'de novo' }), /encerrada/);
  assert.match((await denunciar(ID.leigo, m)).respostas[0], /já analisou/);
});
test('denúncias: alvo da equipe não decide nem vê o denunciante; há limite', async () => {
  const c = canal('c1'); await denunciar(ID.leigo, msg(c, ID.mod, 'abuso')); const p = g.channels.cache.get('alertas').enviadas[0].p;
  assert.ok(!texto(p).includes(ID.leigo)); await assert.rejects(clicar(ids(p).at(-1), ID.mod), /denunciada/);
  for (let n = 0; n < 4; n++) await denunciar(ID.leigo, msg(c, ID.alvo, `${n}`));
  await assert.rejects(denunciar(ID.leigo, msg(c, ID.alvo, 'mais')), /muitas/);
  ctx.salvarCfg(g.id, 'geral', { canalLogs: null, canalAlertas: null });
  await assert.rejects(denunciar(ID.outro, msg(c, ID.alvo, 'y')), /Não consegui entregar/); assert.equal(ctx.db.get('SELECT COUNT(*) AS n FROM moderacao_denuncias').n, 5);
});
test('equipe: resumo e um só alerta por excesso', async () => {
  ctx.salvarCfg(g.id, 'moderacao', { equipeQtd: 2 }); const mod = g.members.cache.get(ID.mod);
  for (const id of [ID.alvo, ID.leigo, ID.outro]) { await ctx.punir(g, id, 'kick', mod, { motivo: 'x' }); await respiro(); }
  assert.equal(g.channels.cache.get('alertas').enviadas.length, 1);
  assert.match(texto((await rodar('equipe', ID.mod, { sub: 'resumo' })).respostas[0]), /Expulsão 3/);
});

const entrada = (action, executorId, targetId, extra = {}) => ({ id: idEm(agora), action, executorId, targetId, executor: bot.client.users.cache.get(executorId), target: null, reason: null, changes: [], extra: null, guild: g, ...extra });
const auditar = (e) => R.eventos.guildAuditLogEntryCreate(ctx, e, g);
const logs = async () => { await R.descarregarTudo(); return g.channels.cache.get('logs').enviadas.map((m) => texto(m.p)).join('\n'); };
test('registros: ação na mão vira caso com o autor certo; a do bot não duplica', async () => {
  await auditar(entrada(A.MemberBanAdd, ID.mod, ID.alvo, { reason: 'golpe' })); await auditar(entrada(A.MemberBanAdd, ID.eu, ID.outro));
  assert.equal(casos('ban').length, 1); assert.equal(casos('ban')[0].autor, ID.mod); assert.equal(casos('ban')[0].origem, 'discord');
  await ctx.punir(g, ID.leigo, 'timeout', g.members.cache.get(ID.mod), { motivo: 'x' });
  await auditar(entrada(A.MemberUpdate, ID.mod, ID.leigo, { changes: [{ key: 'communication_disabled_until', old: new Date(agora).toISOString() }] }));
  assert.equal(casos('liberar').length, 1); assert.equal(ctx.db.all('SELECT * FROM temporarias').length, 0);
  assert.match(await logs(), /Banimento fora do bot/);
});
test('registros: cargos, saída, mensagens e canais de log', async () => {
  await auditar(entrada(A.MemberRoleUpdate, ID.mod, ID.alvo, { changes: [{ key: '$add', new: [{ id: ID.staff, name: 'Staff' }] }] }));
  await auditar(entrada(A.RoleUpdate, ID.mod, ID.staff, { changes: [{ key: 'permissions', old: '0', new: String(P.BanMembers) }] }));
  await auditar(entrada(A.MemberKick, ID.mod, ID.alvo)); await R.eventos.guildMemberRemove(ctx, g.members.cache.get(ID.alvo));
  await auditar(entrada(A.MemberKick, ID.eu, ID.outro)); await R.eventos.guildMemberRemove(ctx, g.members.cache.get(ID.outro));
  const c = canal('c1'); await R.eventos.messageDelete(ctx, msg(c, ID.leigo, 'sumiu')); await R.eventos.messageDelete(ctx, msg(g.channels.cache.get('logs'), ID.leigo, 'no log'));
  ctx.mensagemArquivada = (_, id) => ({ autor_id: ID.leigo, conteudo: `arquivo ${id}` });
  await R.eventos.messageDelete(ctx, { id: idEm(agora), partial: true, author: null, content: null, channel: c, channelId: 'c1', guild: g, guildId: g.id });
  const nova = msg(c, ID.leigo, 'depois', 1000, { editedTimestamp: agora }); await R.eventos.messageUpdate(ctx, { ...nova, content: 'antes!' }, nova); await R.eventos.messageUpdate(ctx, nova, nova);
  await R.eventos.messageDeleteBulk(ctx, new Collection([[nova.id, nova]]), c);
  const l = await logs();
  for (const x of [/Cargo dado: Staff/, /\+BanMembers/, /Saiu por expulsão/, /sumiu/, /arquivo \d+/, /antes!/, /em massa/]) assert.match(l, x);
  assert.ok(!l.includes('no log')); assert.equal(l.match(/Mensagem editada/g).length, 1); assert.ok(!l.includes(`Saiu por expulsão","color":16705372,"description":"<@${ID.outro}`));
  for (const m of g.channels.cache.get('logs').enviadas) assert.deepEqual(m.p.allowedMentions.parse, []);
  assert.equal(g.channels.cache.get('logs').enviadas.flatMap((m) => m.p.files ?? []).length, 1);
});
test('auditoria: filtros, páginas, permissão, retenção e importação', async () => {
  for (let n = 0; n < 10; n++) await auditar(entrada(A.ChannelCreate, ID.mod, `40000000000000000${n}`, { target: { name: `canal${n}` } }));
  await ctx.punir(g, ID.alvo, 'aviso', g.members.cache.get(ID.mod), { motivo: 'caso do bot' }); await auditar(entrada(A.MemberKick, ID.dono, ID.outro));
  let i = await rodar('auditoria', ID.mod, { tipo: 'canais', moderador: ID.mod }); assert.match(texto(i.respostas[0]), /1 de 2 · 10 registros/);
  const prox = ids(i.respostas[0])[1]; assert.ok(prox.length <= 100); assert.match(texto((await clicar(prox, ID.mod)).respostas[0]), /2 de 2/);
  i = await rodar('auditoria', ID.mod, { tipo: 'punicoes' }); assert.match(texto(i.respostas[0]), /2 registros/); assert.match(texto(i.respostas[0]), /Aviso \(caso #1\)/);
  await assert.rejects(rodar('auditoria', ID.leigo, {}), /auditoria/); await assert.rejects(clicar(prox, ID.leigo), /auditoria/);
  agora += HORA; const e = entrada(A.RoleCreate, ID.mod, ID.staff); const pedidos = [];
  g.fetchAuditLogs = async (o) => { pedidos.push(o); return { entries: new Collection([[e.id, e]]) }; };
  assert.equal(await R.importar(ctx, g), 1); assert.ok(pedidos[0].after); assert.equal(await R.importar(ctx, g), 0);
  agora += 366 * DIA; R.tarefas[0].fn(ctx); assert.equal(ctx.db.get('SELECT COUNT(*) AS n FROM registros_auditoria').n, 0);
});
test('registros: enxurrada é agrupada', async () => {
  for (let n = 0; n < 45; n++) R.eventos.guildMemberAdd(ctx, g.members.cache.get(ID.leigo));
  await logs(); assert.equal(g.channels.cache.get('logs').enviadas.length, 5);
});
