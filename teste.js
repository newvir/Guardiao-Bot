// Simula um servidor em memória: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { Collection, PermissionsBitField, PermissionFlagsBits: P } = require('discord.js');
const L = require('./logica');

const bits = (...p) => new PermissionsBitField(p);
function servidor({ falharEveryone = false, nsfwFunciona = true } = {}) {
  let n = 100;
  const roles = new Collection(); const channels = new Collection();
  const cargo = (id, perms, extra = {}) => {
    const r = { id, name: id, permissions: bits(...perms), editable: true, ...extra,
      async setPermissions(p) { if (id === 'g' && falharEveryone) throw new Error('recusado'); r.permissions = new PermissionsBitField(p); },
      async delete() { roles.delete(id); } };
    roles.set(id, r); return r;
  };
  const canal = (id, ows = [], extra = {}) => {
    const cache = new Collection(ows.map((o) => [o.id, { id: o.id, type: 0, allow: bits(...(o.allow ?? [])), deny: bits(...(o.deny ?? [])) }]));
    const c = { id, name: id, nsfw: false, ...extra, permissionOverwrites: { cache, async edit(alvo, v) {
      const o = cache.get(alvo); if (v.ViewChannel) o.allow.add(P.ViewChannel); else o.allow.remove(P.ViewChannel); } },
      async send() {}, async delete() { channels.delete(id); } };
    channels.set(id, c); return c;
  };
  const everyone = cargo('g', [P.ViewChannel, P.SendMessages]);
  const bot = cargo('bot', [P.ViewChannel, P.SendMessages, P.EmbedLinks, P.Connect, P.ManageRoles, P.ManageChannels, P.MoveMembers, P.KickMembers], { tags: { botId: '1' } });
  cargo('vip', [P.ViewChannel, P.Connect]); cargo('cor', []);
  canal('publico', [{ id: 'g', allow: [P.ViewChannel] }]);
  canal('staff', [{ id: 'g', deny: [P.ViewChannel] }]);
  const me = { id: 'eu', user: { bot: true }, roles: { cache: new Collection([['g', everyone], ['bot', bot]]) } };
  return { id: 'g', ownerId: 'dono', features: [], nsfwLevel: 0,
    members: { me, cache: new Collection([['eu', me]]) },
    roles: { everyone, cache: roles, create: async (o) => cargo(String(n++), o.permissions) },
    channels: { cache: channels, create: async (o) => canal(String(n++), o.permissionOverwrites, { nsfw: Boolean(o.nsfw && nsfwFunciona) }) } };
}
const op = { prazo: 48, acao: 'expulsar', limitado: true };
const ve = (g, id) => g.roles.cache.get(id).permissions.has(P.ViewChannel);
const aberto = (g) => g.channels.cache.get('publico').permissionOverwrites.cache.get('g').allow.has(P.ViewChannel);

test('bloqueia e depois restaura tudo', async () => {
  const g = servidor(); let salvo;
  const e = await L.configurar(g, op, (x) => { salvo = x; });
  assert.deepEqual([ve(g, 'g'), ve(g, 'vip'), aberto(g), ve(g, e.verificadoId), ve(g, e.limitadoId)], [false, false, false, true, false]);
  assert.ok(g.roles.everyone.permissions.has(P.SendMessages));
  assert.deepEqual(await L.remover(g, e, false, (x) => { salvo = x; }), []);
  assert.deepEqual([ve(g, 'g'), ve(g, 'vip'), aberto(g), g.roles.cache.size, g.channels.cache.size, salvo], [true, true, true, 4, 2, null]);
  assert.equal(ve(g, 'cor'), false);
});
for (const [nome, opc] of [['Discord recusa o bloqueio', { falharEveryone: true }], ['canal não fica +18', { nsfwFunciona: false }]]) {
  test(`desfaz se ${nome}`, async () => {
    const g = servidor(opc);
    await assert.rejects(L.configurar(g, op, () => {}), /Desfiz tudo/);
    assert.deepEqual([ve(g, 'g'), ve(g, 'vip'), aberto(g), g.roles.cache.size, g.channels.cache.size], [true, true, true, 4, 2]);
  });
}
test('voz: só verifica quem entra direto em canal +18', async () => {
  const e = { ativo: true, vozId: 'v', verificadoId: 'ok', limitadoId: 'lim' };
  const rodar = async (origem, nsfw = true, falha = false) => {
    const cache = new Set(['lim']); let saiu = false;
    const roles = { cache, add: async (r) => { if (falha) throw new Error('x'); cache.add(r); }, remove: async (r) => cache.delete(r) };
    const depois = { channelId: 'v', channel: { nsfw }, member: { user: { bot: false }, roles }, disconnect: async () => { saiu = true; } };
    const r = await L.aoMudarVoz({ channelId: origem }, depois, e).catch(() => 'erro');
    return [r, cache.has('ok'), cache.has('lim'), saiu];
  };
  assert.deepEqual(await rodar(null), ['verificado', true, false, true]);
  assert.deepEqual(await rodar('outro'), ['veio-de-outro-canal', false, true, true]);
  assert.deepEqual(await rodar(null, false), ['canal-sem-marca-18', false, true, true]);
  assert.deepEqual(await rodar(null, true, true), ['erro', false, true, true]);
  assert.equal((await rodar('v'))[0], 'ignorado');
});
test('prazo: poupa antigos, verificados, limitados, staff, dono e bots', () => {
  const agora = 100 * L.HORA; const criadoEm = 10 * L.HORA;
  const m = (id, joined, cargos = [], perms = [], bot = false) => [id, { id, joinedTimestamp: joined * L.HORA, user: { bot }, roles: { cache: new Set(cargos) }, permissions: bits(...perms) }];
  const g = { ownerId: 'dono', members: { cache: new Collection([
    m('vencido', 20), m('recente', 90), m('antigo', 5), m('ok', 20, ['v']), m('lim', 20, ['l']),
    m('staff', 20, [], [P.KickMembers]), m('dono', 20), m('bot', 20, [], [], true)]) } };
  const e = { ativo: true, criadoEm, prazo: 48, acao: 'expulsar', verificadoId: 'v', limitadoId: 'l' };
  assert.deepEqual(L.vencidos(g, e, agora).map((x) => x.id), ['vencido']);
  assert.equal(L.vencidos(g, { ...e, acao: 'nada' }, agora).length, 0);
});
test('comandos são aceitos pelo discord.js', () => assert.equal(require('./index').comandos.length, 6));
