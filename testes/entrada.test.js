const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { Collection, PermissionsBitField, PermissionFlagsBits: P, ChannelType } = require('discord.js');
const { abrirBanco } = require('../nucleo/banco');
const { criarContexto } = require('../nucleo/contexto');
const E = require('../modulos/entrada'); const geral = require('../modulos/geral');

const DIA = 86400_000; const MIN = 60_000; const G = '100000000000000000'; const EU = '100000000000000001'; const DONO = '100000000000000002'; const ADM = '100000000000000003';
const tudo = Object.keys(P).filter((p) => p !== 'Administrator').map((p) => P[p]);
const erroApi = (status, code, msg = 'recusado') => Object.assign(new Error(msg), { status, code });
const uid = (n) => String(200000000000000000n + BigInt(n));

function mundo({ pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'entrada-')), base } = {}) {
  const w = base ?? { t: 1_800_000_000_000, pasta, kicks: [], bans: [], enviados: [], dms: [], edicoes: 0, seq: 900 };
  const client = { user: { id: EU }, guilds: { cache: new Collection() }, users: { fetch: async (id) => ({ id, send: async () => ({}) }) } };
  const db = abrirBanco(path.join(w.pasta, 'bot.db'));
  const modulos = new Map([['geral', geral], ['entrada', E]]);
  const ctx = criarContexto({ client, db, pasta: w.pasta, modulos, agora: () => w.t });
  db.exec(E.esquema); geral.preparar(ctx); E.preparar(ctx);
  if (!base) w.guild = servidor(w);
  client.guilds.cache.set(G, w.guild);
  return Object.assign(w, { ctx, db, client });
}
function sobrescritas(canal, iniciais = []) {
  const cache = new Collection();
  const por = (id, allow, deny) => cache.set(id, { id, allow: new PermissionsBitField(allow), deny: new PermissionsBitField(deny) });
  for (const o of iniciais) por(o.id, o.allow ?? 0n, o.deny ?? 0n);
  return { cache, async edit(id, op) {
    await canal.antesDeMudar?.();
    let a = cache.get(id)?.allow.bitfield ?? 0n; let d = cache.get(id)?.deny.bitfield ?? 0n;
    for (const [p, v] of Object.entries(op)) { a &= ~P[p]; d &= ~P[p]; if (v === true) a |= P[p]; if (v === false) d |= P[p]; }
    por(id, a, d); return canal;
  }, async delete(id) { await canal.antesDeMudar?.(); cache.delete(id); return canal; } };
}
function servidor(w) {
  const guild = { id: G, name: 'Teste', ownerId: DONO, available: true, features: ['COMMUNITY'], verificationLevel: 1, auditoria: [] };
  guild.disableInvites = async (x = true) => { guild.features = guild.features.filter((f) => f !== 'INVITES_DISABLED'); if (x) guild.features.push('INVITES_DISABLED'); };
  guild.setVerificationLevel = async (n) => { guild.verificationLevel = n; };
  guild.roles = { cache: new Collection(), create: async (o) => { const r = { id: String(300000000000000000n + BigInt(w.seq++)), editable: true, ...o }; guild.roles.cache.set(r.id, r); w.cargosCriados = (w.cargosCriados ?? 0) + 1; return r; } };
  guild.canal = (id, o = {}) => {
    const c = { id, name: id, guild, type: ChannelType.GuildText, rateLimitPerUser: 0, parentId: null, isTextBased: () => true, permissionsFor: () => new PermissionsBitField(tudo), createInvite: async () => ({ url: 'https://discord.gg/x' }), ...o };
    c.permissionOverwrites = sobrescritas(c, o.regras);
    c.setRateLimitPerUser = async (n) => { await c.antesDeMudar?.(); w.edicoes++; c.rateLimitPerUser = n; return c; };
    c.send = async (p) => { const m = { id: `msg${w.seq++}`, canal: id, ...p }; w.enviados.push(m); return m; };
    guild.channels.cache.set(id, c); return c;
  };
  guild.channels = { cache: new Collection(), create: async (o) => guild.canal(`novo${w.seq++}`, { ...o, regras: o.permissionOverwrites?.map((x) => ({ id: x.id, allow: PermissionsBitField.resolve(x.allow ?? []), deny: PermissionsBitField.resolve(x.deny ?? []) })) }),
    fetch: async (id) => { w.buscas = (w.buscas ?? 0) + 1; const c = guild.channels.cache.get(id); if (!c) throw erroApi(404, 10003); return c.real ?? c; } };
  guild.members = { cache: new Collection(), fetch: async (id) => { const m = guild.members.cache.get(id); if (!m) throw erroApi(404, 10007); return m; } };
  guild.bans = { create: async (id) => { w.bans.push(id); }, remove: async () => {} };
  guild.fetchAuditLogs = async () => ({ entries: guild.auditoria });
  guild.canal('logs'); guild.canal('alertas');
  guild.members.me = pessoa(w, guild, EU, 'eu', { perms: tudo, bot: true });
  pessoa(w, guild, ADM, 'adm', { perms: [P.Administrator] });
  return guild;
}
function pessoa(w, guild, id, nome, { perms = [], bot = false, idade = 400 * DIA, avatar = 'foto', globalName = null, dentro = true } = {}) {
  const user = { id, username: nome, globalName, avatar, bot, tag: nome, createdTimestamp: w.t - idade, send: async (p) => { w.dms.push([id, p]); return {}; }, flags: { has: () => false } };
  const m = { id, user, guild, nickname: null, joinedTimestamp: w.t, manageable: true, permissions: new PermissionsBitField(perms) };
  const cargos = new Collection();
  m.roles = { cache: cargos, highest: { comparePositionTo: () => (id === ADM ? 1 : -1) }, set: async (l) => { cargos.clear(); for (const x of l) cargos.set(x, guild.roles.cache.get(x) ?? { id: x }); } };
  m.kick = async () => { w.kicks.push(id); guild.members.cache.delete(id); };
  if (dentro) guild.members.cache.set(id, m);
  return m;
}
const preparado = (cfg = {}, o) => { const w = mundo(o); w.ctx.salvarCfg(G, 'geral', { canalLogs: 'logs', canalAlertas: 'alertas' }); w.ctx.salvarCfg(G, 'entrada', { ativo: true, raidAtivo: true, avisarBots: true, ...cfg }); return w; };
const entrar = (w, n, nome, o) => { const m = pessoa(w, w.guild, uid(n), nome, o); return E.eventos.guildMemberAdd(w.ctx, m).then(() => m); };
const banir = (w, n, nome, o) => E.eventos.guildBanAdd(w.ctx, { guild: w.guild, user: pessoa(w, w.guild, uid(n), nome, { dentro: false, ...o }).user });
const alertas = (w, titulo) => w.enviados.filter((m) => m.canal === 'alertas' && (!titulo || m.embeds[0].data.title.includes(titulo)));
const ids = (msg) => msg.components.flatMap((l) => l.components.map((c) => c.data.custom_id));
function inter(w, membro, customId, extra = {}) {
  const i = { customId, guild: w.guild, guildId: G, user: membro.user, member: membro, memberPermissions: membro.permissions, message: { id: 'm1', embeds: [] }, saida: [], ...extra };
  for (const f of ['reply', 'editReply', 'update', 'followUp', 'showModal', 'deferReply', 'deferUpdate']) i[f] = async (p) => { i.saida.push([f, p]); };
  i.ultimo = () => { const p = i.saida.at(-1)[1]; return typeof p === 'string' ? p : p?.content; };
  return i;
}
const clicar = async (w, membro, id, extra) => { const i = inter(w, membro, id, extra); await E.componente(i, w.ctx); return i; };
const opcoes = (o) => ({ options: { getSubcommand: () => o.sub, getString: (k) => o[k] ?? null, getInteger: (k) => o[k] ?? null, getUser: (k) => o[k]?.user, getMember: (k) => o[k] } });
const comando = async (w, nome, o) => { const i = inter(w, w.guild.members.cache.get(ADM), null, opcoes(o)); await E.comandos.find((c) => c.dados.name === nome).executar(i, w.ctx); return i; };

test('comparação de nomes ignora curtos e pega disfarces', () => {
  const { comparar, raizNome } = E._teste;
  assert.equal(comparar('ana', 'ana'), 0);
  assert.equal(comparar('gabriel', 'Gabriel'), 1);
  assert.equal(comparar('destruidor99', 'DESTRUIDOR_99'), 2);
  assert.equal(comparar('destruidor', 'd3strուidor'.replace('ու', 'u')), 2);
  assert.equal(comparar('destruidor', 'dеstru1dоr'), 2); // letras cirílicas e número
  assert.equal(comparar('destruidor', 'destruidorx'), 1);
  assert.equal(comparar('pedrohenrique1', 'pedrohenrique2024'), 1);
  assert.equal(comparar('marcos silva', 'joana prado'), 0);
  assert.equal(raizNome('raider_001'), 'raider'); assert.equal(raizNome('ab12'), null);
});

test('sinais fracos somados nunca punem, mesmo com limites baixos', async () => {
  const w = preparado({ limiteMedio: 10, limiteAlto: 10, acaoMedia: 'kick', acaoAlta: 'kick' });
  banir(w, 1, 'fulano de tal'); w.t += MIN;
  await entrar(w, 2, 'zebra', { idade: 1000, avatar: null });
  assert.deepEqual(w.kicks, []); assert.equal(w.db.all('SELECT * FROM casos').length, 0);
  const [a] = alertas(w); assert.match(a.embeds[0].data.description, /Sem avatar/); assert.match(a.embeds[0].data.description, /depois de um banimento/); assert.match(a.embeds[0].data.description, /não informa IP/);
  assert.deepEqual(ids(a), ['lib', 'qua', 'kick', 'ban'].map((x) => `en:d:${x}:${uid(2)}`));
});

test('conta comum entra sem alerta; exceção é ignorada; módulo desligado não age', async () => {
  const w = preparado({ termosProibidos: ['golpe'], excecoes: [`${uid(3)} amigo`] });
  await entrar(w, 2, 'pessoa'); await entrar(w, 3, 'golpe');
  w.ctx.salvarCfg(G, 'entrada', { ativo: false }); await entrar(w, 4, 'golpe');
  assert.equal(alertas(w).length, 0);
});

test('alt com avatar e nome de banido vai para quarentena; staff libera e vira exceção', async () => {
  const w = preparado(); banir(w, 1, 'destruidor', { avatar: 'abc' }); w.t += DIA;
  const m = await entrar(w, 2, 'destruidor_', { avatar: 'abc', idade: 1000 });
  assert.ok(w.ctx.emQuarentena(G, m.id)); assert.equal(w.dms.length, 1);
  assert.match(alertas(w)[0].embeds[0].data.description, /quarentena/);
  const adm = w.guild.members.cache.get(ADM); const comum = pessoa(w, w.guild, uid(9), 'comum'); const mod = pessoa(w, w.guild, uid(10), 'mod', { perms: [P.KickMembers] });
  assert.match((await clicar(w, comum, `en:d:ban:${m.id}`)).ultimo(), /equipe/);
  assert.match((await clicar(w, mod, `en:d:ban:${m.id}`)).ultimo(), /Banir membros/);
  const [x, y] = await Promise.all([clicar(w, adm, `en:d:lib:${m.id}`), clicar(w, adm, `en:d:ban:${m.id}`)]);
  assert.match(y.ultimo(), /já decidiu/); assert.deepEqual(w.bans, []);
  assert.ok(x.saida.at(-1)[1].components[0].components.every((b) => b.data.disabled));
  assert.ok(!w.ctx.emQuarentena(G, m.id)); assert.deepEqual(w.ctx.cfg(G, 'entrada').excecoes, [m.id]);
});

test('decisão que falha destrava o botão', async () => {
  const w = preparado(); const adm = w.guild.members.cache.get(ADM); const m = pessoa(w, w.guild, uid(2), 'alguem'); m.manageable = false;
  const msg = { message: { id: 'falha', embeds: [] } };
  assert.match((await clicar(w, adm, `en:d:kick:${m.id}`, msg)).ultimo(), /acima do meu/);
  m.manageable = true; await clicar(w, adm, `en:d:kick:${m.id}`, msg); assert.deepEqual(w.kicks, [m.id]);
});

test('ban de quem já saiu funciona pelo alerta; expulsão explica o erro', async () => {
  const w = preparado(); const adm = w.guild.members.cache.get(ADM);
  assert.match((await clicar(w, adm, `en:d:kick:${uid(2)}`, { message: { id: 'z', embeds: [] } })).ultimo(), /não está no servidor/);
  await clicar(w, adm, `en:d:ban:${uid(2)}`, { message: { id: 'z', embeds: [] } }); assert.deepEqual(w.bans, [uid(2)]);
});

test('kick automático manda convite e não repete em círculo; lista negra sem convite', async () => {
  const w = preparado({ acaoAlta: 'kick' }); banir(w, 1, 'destruidor', { avatar: 'abc' });
  const o = { avatar: 'abc', idade: 1000 };
  await entrar(w, 2, 'destruidor', o); assert.deepEqual(w.kicks, [uid(2)]); assert.match(JSON.stringify(w.dms[0]), /discord\.gg/);
  await entrar(w, 2, 'destruidor', o); assert.equal(w.kicks.length, 1); assert.ok(w.ctx.emQuarentena(G, uid(2)));
  w.ctx.salvarCfg(G, 'entrada', { idsProibidos: [uid(5)] }); await entrar(w, 5, 'outra pessoa');
  assert.equal(w.kicks.at(-1), uid(5)); assert.doesNotMatch(JSON.stringify(w.dms.at(-1)), /discord\.gg/);
});

test('membro que sai no meio não quebra; desban apaga a comparação; memória de bans é limitada', async () => {
  const w = preparado(); banir(w, 1, 'destruidor', { avatar: 'abc' });
  const m = pessoa(w, w.guild, uid(2), 'destruidor', { avatar: 'abc', idade: 1, dentro: false });
  await E.eventos.guildMemberAdd(w.ctx, m); assert.match(alertas(w)[0].embeds[0].data.description, /não está no servidor/);
  E.eventos.guildBanRemove(w.ctx, { guild: w.guild, user: { id: uid(1) } }); assert.equal(w.db.get('SELECT COUNT(*) AS n FROM entrada_banidos').n, 0);
  for (let n = 0; n < 1100; n++) { w.t++; banir(w, 1000 + n, `banido ${n}`); }
  assert.equal(w.db.get('SELECT COUNT(*) AS n FROM entrada_banidos').n, 1000);
});

test('bot adicionado avisa quem adicionou e não entra na análise', async () => {
  const w = preparado(); w.guild.auditoria = [{ targetId: uid(7), executorId: ADM }];
  await entrar(w, 7, 'robo', { bot: true, idade: 1, avatar: null });
  assert.equal(alertas(w).length, 1); assert.match(alertas(w, 'Bot adicionado')[0].embeds[0].data.description, new RegExp(ADM));
  assert.equal(w.db.all('SELECT * FROM entrada_entradas').length, 0);
});

const responder = (w, m, v) => clicar(w, m, 'en:res', { fields: { getTextInputValue: () => String(v) } });
const resposta = (w, m) => w.db.get('SELECT resposta AS r FROM entrada_quarentenas WHERE usuario = ?', m.id)?.r;
async function emDesafio(cfg) {
  const w = preparado({ desafio: true, ...cfg }); await E._teste.verificarPendencias(w.ctx);
  banir(w, 1, 'destruidor', { avatar: 'abc' }); w.t += MIN;
  return { w, m: await entrar(w, 2, 'destruidor', { avatar: 'abc', idade: 1 }) };
}
test('desafio: canal visível só à quarentena, acerto libera uma vez', async () => {
  const { w, m } = await emDesafio(); const g = w.ctx.cfg(G, 'geral'); const canal = w.guild.channels.cache.get(g.canalQuarentena);
  assert.ok(canal.permissionOverwrites.cache.get(G).deny.has(P.ViewChannel)); assert.ok(canal.permissionOverwrites.cache.get(g.cargoQuarentena).allow.has(P.ViewChannel));
  assert.match(JSON.stringify(w.dms), new RegExp(canal.id));
  await E._teste.verificarPendencias(w.ctx); assert.equal(w.enviados.filter((x) => x.canal === canal.id).length, 1);
  assert.match((await responder(w, m, 5)).ultimo(), /expirou/);
  assert.equal((await clicar(w, m, 'en:des')).saida[0][0], 'showModal');
  const r = resposta(w, m); const [a, b] = await Promise.all([responder(w, m, r), responder(w, m, r)]);
  assert.match(a.ultimo(), /Certo/); assert.match(b.ultimo(), /expirou|não está/); assert.ok(!w.ctx.emQuarentena(G, m.id));
});
test('desafio: tentativas acabam e a staff é avisada', async () => {
  const { w, m } = await emDesafio({ desafioTentativas: 2 });
  for (let n = 0; n < 2; n++) { await clicar(w, m, 'en:des'); await responder(w, m, -1); }
  assert.equal(alertas(w, 'Desafio').length, 1); assert.match((await clicar(w, m, 'en:des')).ultimo(), /acabaram/); assert.ok(w.ctx.emQuarentena(G, m.id));
});
test('desafio nunca solta quarentena da staff ou de outro módulo, nem durante pânico', async () => {
  const { w, m } = await emDesafio(); const adm = w.guild.members.cache.get(ADM);
  await w.ctx.panico.ligar(w.guild, 'x', null); assert.match((await clicar(w, m, 'en:des')).ultimo(), /alerta/); await w.ctx.panico.desligar(w.guild, null);
  await clicar(w, m, 'en:des'); const r = resposta(w, m);
  await w.ctx.punir(w.guild, m.id, 'quarentena', null, { motivo: 'spam', origem: 'spam' });
  assert.match((await responder(w, m, r)).ultimo(), /equipe/); assert.ok(w.ctx.emQuarentena(G, m.id));
  const o = pessoa(w, w.guild, uid(8), 'outro'); await w.ctx.punir(w.guild, o.id, 'quarentena', adm, { motivo: 'manual' });
  assert.match((await clicar(w, o, 'en:des')).ultimo(), /equipe/);
});

test('raid: uma só, quarentena de quem entrou e dos próximos, sem DM; ignorar para', async () => {
  const w = preparado({ raidQtd: 5, raidAcao: 'quarentena', quietaQtd: 0 });
  await Promise.all(Array.from({ length: 8 }, (_, n) => entrar(w, 20 + n, `pessoa${'abcdefgh'[n]}`)));
  await new Promise((r) => { setTimeout(r, 20); });
  assert.equal(alertas(w, 'raid').length, 1); assert.equal(w.db.all('SELECT * FROM quarentenas').length, 8); assert.equal(w.dms.length, 0); assert.equal(w.cargosCriados, 1);
  w.t += 5 * MIN; await entrar(w, 40, 'atrasado'); assert.ok(w.ctx.emQuarentena(G, uid(40)));
  await clicar(w, w.guild.members.cache.get(ADM), 'en:raid:ok');
  for (let n = 0; n < 6; n++) await entrar(w, 50 + n, `gente${'abcdef'[n]}`);
  assert.equal(alertas(w, 'raid').length, 1); assert.ok(!w.ctx.emQuarentena(G, uid(55)));
  const i = await comando(w, 'limpar-raid', { minutos: 30, acao: 'liberar' }); const id = ids(i.saida.at(-1)[1])[0];
  await clicar(w, w.guild.members.cache.get(ADM), id); assert.equal(w.db.all('SELECT * FROM quarentenas').length, 0);
});
test('raid lenta só alerta uma vez por janela', async () => {
  const w = preparado({ ativo: false, quietaQtd: 5 });
  for (let n = 0; n < 9; n++) { w.t += 20 * MIN; await entrar(w, 20 + n, `nova${'abcdefghi'[n]}zz`, { idade: DIA }); }
  assert.equal(alertas(w, 'incomuns').length, 1); assert.equal(w.db.all('SELECT * FROM casos').length, 0);
});
test('raid com ação pânico liga o modo e a raid encerra sozinha', async () => {
  const w = preparado({ raidQtd: 3, raidAcao: 'panico', quietaQtd: 0 }); for (let n = 0; n < 3; n++) await entrar(w, 20 + n, `pessoa${'abc'[n]}`);
  assert.ok(w.ctx.panico.ativo(G)); assert.ok(w.guild.features.includes('INVITES_DISABLED'));
  w.t += 11 * MIN; await E._teste.verificarPendencias(w.ctx); assert.ok(w.enviados.some((m) => m.embeds[0].data.title === 'Raid encerrada'));
});

const foto = (w) => JSON.stringify([w.guild.features.toSorted(), w.guild.verificationLevel, [...w.guild.channels.cache.values()].map((c) => [c.id, c.rateLimitPerUser, [...c.permissionOverwrites.cache.values()].map((o) => [o.id, String(o.allow.bitfield), String(o.deny.bitfield)])])]);
function comCanais(cfg) {
  const w = preparado(cfg); const g = w.guild;
  g.canal('a'); g.canal('b', { rateLimitPerUser: 5, regras: [{ id: G, allow: P.SendMessages, deny: P.ViewChannel }] }); g.canal('c', { rateLimitPerUser: 600 });
  g.canal('avisos', { regras: [{ id: G, deny: P.SendMessages }] }); g.canal('texto'); g.canal('voz', { type: ChannelType.GuildVoice }); g.canal('d', { regras: [{ id: G }] });
  w.ctx.salvarVerif(G, { ativo: true, textoId: 'texto', vozId: 'voz' });
  return w;
}
for (const modo of ['slowmode', 'bloquear']) test(`pânico ${modo}: liga, é idempotente e restaura exatamente`, async () => {
  const w = comCanais({ panicoCanais: modo }); const antes = foto(w); const verif = () => foto({ guild: { ...w.guild, channels: { cache: w.guild.channels.cache.filter((c) => ['texto', 'voz', 'logs', 'alertas', 'avisos'].includes(c.id)) }, features: [], verificationLevel: 0 } }); const v = verif();
  const [r, r2] = await Promise.all([w.ctx.panico.ligar(w.guild, 'x', null), w.ctx.panico.ligar(w.guild, 'x', null)]);
  assert.ok(r.ok); assert.deepEqual(r.falhas, []); assert.ok(r2.ja); assert.equal(w.guild.verificationLevel, 3); assert.notEqual(foto(w), antes); assert.equal(verif(), v);
  if (modo === 'slowmode') assert.equal(w.guild.channels.cache.get('c').rateLimitPerUser, 600);
  assert.ok((await w.ctx.panico.desligar(w.guild, null)).ok); assert.equal(foto(w), antes); assert.ok(!w.ctx.panico.ativo(G));
  assert.ok((await w.ctx.panico.desligar(w.guild, null)).ja); assert.equal(w.db.all('SELECT * FROM entrada_panico_itens').length, 0);
});
test('pânico: convites já pausados antes continuam pausados', async () => {
  const w = comCanais(); w.guild.features.push('INVITES_DISABLED'); await w.ctx.panico.ligar(w.guild, 'x', null); await w.ctx.panico.desligar(w.guild, null);
  assert.ok(w.guild.features.includes('INVITES_DISABLED'));
});
test('pânico: queda no meio de ligar é concluída e desfeita após reiniciar', async () => {
  const w = comCanais({ panicoCanais: 'bloquear' }); const antes = foto(w);
  await w.ctx.panico.ligar(w.guild, 'x', null);
  // simula a queda: um canal registrado mas não mudado, outro nem registrado
  w.guild.channels.cache.get('a').permissionOverwrites.cache.delete(G);
  w.db.run("DELETE FROM entrada_panico_itens WHERE alvo = 'd'"); w.guild.channels.cache.get('d').permissionOverwrites = sobrescritas(w.guild.channels.cache.get('d'), [{ id: G }]);
  w.db.run("UPDATE entrada_panico SET estado = 'ligando'"); w.db.fechar();
  mundo({ base: w }); await E._teste.verificarPendencias(w.ctx);
  assert.ok(w.guild.channels.cache.get('a').permissionOverwrites.cache.get(G).deny.has(P.SendMessages)); assert.ok(w.guild.channels.cache.get('d').permissionOverwrites.cache.get(G).deny.has(P.SendMessages));
  w.t += 31 * MIN; await E._teste.verificarPendencias(w.ctx); assert.equal(foto(w), antes); assert.ok(!w.ctx.panico.ativo(G));
});
test('pânico: falha parcial ao restaurar guarda o que falta e tenta de novo com espera', async () => {
  const w = comCanais(); const antes = foto(w); await w.ctx.panico.ligar(w.guild, 'x', null);
  const a = w.guild.channels.cache.get('a'); a.antesDeMudar = () => { throw erroApi(403, 50013); };
  const r = await w.ctx.panico.desligar(w.guild, null); assert.ok(!r.ok); assert.equal(w.db.all('SELECT * FROM entrada_panico_itens').length, 1); assert.equal(alertas(w, 'falta restaurar').length, 1);
  a.antesDeMudar = null; await E._teste.verificarPendencias(w.ctx); assert.equal(a.rateLimitPerUser, 30);
  w.t += 3 * MIN; await E._teste.verificarPendencias(w.ctx); assert.equal(foto(w), antes);
});
test('pânico: religar antes de terminar de restaurar não perde o valor original', async () => {
  const w = comCanais(); const antes = foto(w); await w.ctx.panico.ligar(w.guild, 'x', null);
  const b = w.guild.channels.cache.get('b'); b.antesDeMudar = () => { throw erroApi(500); }; await w.ctx.panico.desligar(w.guild, null); b.antesDeMudar = null;
  w.ctx.salvarCfg(G, 'entrada', { panicoSlowmode: 60 }); await w.ctx.panico.ligar(w.guild, 'de novo', null); assert.equal(b.rateLimitPerUser, 60);
  await w.ctx.panico.desligar(w.guild, null); assert.equal(foto(w), antes);
});
test('pânico: desligar durante ligar interrompe e restaura; mudança da staff é respeitada', async () => {
  const w = comCanais(); for (let n = 0; n < 100; n++) w.guild.canal(`x${n}`, { antesDeMudar: () => new Promise((r) => { setImmediate(r); }) }); const antes = foto(w);
  const p = w.ctx.panico.ligar(w.guild, 'x', null); await new Promise((r) => { setImmediate(r); }); await w.ctx.panico.desligar(w.guild, null); await p;
  assert.equal(foto(w), antes); assert.ok(w.edicoes < 100);
  await w.ctx.panico.ligar(w.guild, 'x', null); w.guild.channels.cache.get('a').rateLimitPerUser = 10; w.guild.channels.cache.delete('c'); w.guild.channels.cache.delete('x1');
  assert.ok((await w.ctx.panico.desligar(w.guild, null)).ok); assert.equal(w.guild.channels.cache.get('a').rateLimitPerUser, 10);
});
test('pânico: servidor ocupado adia só os canais; sem permissão explica', async () => {
  const w = comCanais(); let soltarTrava; const t = w.ctx.comTrava(G, 'outra', () => new Promise((r) => { soltarTrava = r; }));
  const r = await w.ctx.panico.ligar(w.guild, 'x', null); assert.ok(r.pendente); assert.ok(w.guild.features.includes('INVITES_DISABLED')); assert.equal(w.edicoes, 0);
  soltarTrava(); await t; w.t += MIN; await E._teste.verificarPendencias(w.ctx); assert.ok(w.edicoes > 0); assert.equal(w.db.get('SELECT estado FROM entrada_panico').estado, 'ligado');
  await w.ctx.panico.desligar(w.guild, null); w.guild.members.me.permissions = new PermissionsBitField([]);
  const r2 = await w.ctx.panico.ligar(w.guild, 'x', null); assert.ok(!r2.ok); assert.equal(r2.falhas.length, 2);
});

test('/limpar-raid conta, pula staff e exceções, silencia em massa e só vale para quem pediu', async () => {
  const w = preparado({ raidAtivo: false, ativo: false, excecoes: [uid(21)] }); const adm = w.guild.members.cache.get(ADM); w.t += DIA;
  for (let n = 0; n < 15; n++) await entrar(w, 20 + n, `pessoa${n}`);
  await entrar(w, 60, 'moderador', { perms: [P.KickMembers] });
  E.eventos.guildMemberRemove(w.ctx, w.guild.members.cache.get(uid(22))); w.guild.members.cache.delete(uid(22));
  let i = await comando(w, 'limpar-raid', { minutos: 10, acao: 'kick' }); const msg = i.saida.at(-1)[1];
  assert.match(msg.embeds[0].data.description, /Expulsar 13 conta/); assert.deepEqual(w.kicks, []);
  const [ok] = ids(msg); const outro = pessoa(w, w.guild, uid(70), 'outro', { perms: [P.Administrator] });
  w.guild.members.cache.delete(uid(23)); // saiu entre a prévia e a confirmação
  assert.match((await clicar(w, outro, ok)).ultimo(), /expirada/); assert.match((await clicar(w, adm, ok)).ultimo(), /expirada/);
  i = await comando(w, 'limpar-raid', { minutos: 10, acao: 'kick' }); const r = await clicar(w, adm, ids(i.saida.at(-1)[1])[0]);
  assert.equal(w.kicks.length, 12); assert.equal(w.dms.length, 0); assert.match(r.ultimo(), /\*\*12\*\*/); assert.ok(!w.kicks.includes(uid(60)) && !w.kicks.includes(uid(21)));
});

test('/suspeito, /panico status e botões do pânico respondem', async () => {
  const w = comCanais(); const m = await entrar(w, 2, 'depoisbanido'); w.t += MIN; banir(w, 1, 'depoisbanido');
  assert.match((await comando(w, 'suspeito', { membro: m })).saida[0][1].embeds[0].data.description, /igual ao/);
  assert.match((await comando(w, 'panico', { sub: 'status' })).ultimo(), /desligado/);
  assert.match((await comando(w, 'panico', { sub: 'ligar' })).ultimo(), /ligado: \d/);
  assert.ok((await comando(w, 'panico', { sub: 'status' })).saida[0][1].embeds);
  assert.match((await clicar(w, w.guild.members.cache.get(ADM), 'en:pan:off')).ultimo(), /Tudo voltou/);
});

test('/instalar liga as proteções e a definição é válida', async () => {
  const w = mundo(); await E.instalar(w.guild, w.ctx); assert.ok(w.ctx.cfg(G, 'entrada').ativo); assert.ok(E.campos.length <= 25);
  for (const c of E.campos) { assert.ok(c.chave in E.padrao, c.chave); assert.ok(!c.dica || c.dica.length <= 100); }
  for (const c of E.comandos) c.dados.toJSON();
  const { criarBot } = require('../index.js'); const b = criarBot({ pasta: fs.mkdtempSync(path.join(os.tmpdir(), 'bot-')), tarefas: false });
  assert.ok(b.mods.mapa.has('entrada')); assert.equal(typeof b.ctx.panico.ligar, 'function'); await b.parar();
});

test('link no nome: conta nova de propaganda vai para a quarentena; conta antiga só gera aviso; nome comum passa', async () => {
  const { linkNoNome, analisar } = E._teste; const q = (username, globalName, apelido) => Boolean(linkNoNome({ username, globalName }, apelido));
  for (const x of ['tinder.com/@ccatscratchh', 'entre em discord.gg/abc', 'https://x.io', 'www.site', 'ganhe t.me/abc', 'onlyfans.com/ana', 'loja.com.br', 'ｔｉｎｄｅｒ.ｃｏｍ', 'tin\u200bder.com', 'bit.ly/3abc']) assert.ok(q('ana', x), x);
  for (const x of ['tinder.comccatscratchh_70377', 'loja.com']) assert.ok(q(x, null), x); assert.ok(q('ana', 'Ana', 'site.net'));
  for (const x of ['Ana', 'maria.gomes', 'Sr. Silva', 'ana.me', 'J.P.', 'node.js', 'pedro...net', 'Ana/Bia', 'a.b.c', '24/7', 'Dr.Comédia', 'joao.comeu', 'nome.legal', 'v1.2/beta', '<3 . <3', 'eu.sou.top']) assert.ok(!q(x, x), x);
  const w = preparado({}); await entrar(w, 2, 'tinder.comccatscratchh_70377', { idade: 212_000, avatar: null, globalName: 'tinder.com/@ccatscratchh' }); const a = analisar(w.ctx, G, w.guild.members.cache.get(uid(2)).user); assert.ok(a.pontos >= 70 && a.podePunir); assert.ok(w.ctx.emQuarentena(G, uid(2)));
  await entrar(w, 3, 'streamer', { globalName: 'meucanal.com' }); assert.ok(!w.ctx.emQuarentena(G, uid(3))); assert.match(alertas(w).at(-1).embeds[0].data.description, /Nome com link: "meucanal․com"/);
});
