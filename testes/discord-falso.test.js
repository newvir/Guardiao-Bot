// O simulador precisa recusar o que o Discord recusa; senão os outros testes não provam nada.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { montar } = require('./discord-falso');
const { PermissionFlagsBits: P, EmbedBuilder } = require('discord.js');

let m; let guild; let geral;
before(async () => { m = await montar({ guild: { permissoesBot: ['ViewChannel', 'SendMessages', 'ReadMessageHistory', 'ManageRoles', 'ManageChannels', 'ManageMessages', 'BanMembers', 'KickMembers', 'ModerateMembers', 'CreateInstantInvite', 'Connect'], permissoesEveryone: ['ViewChannel', 'SendMessages', 'UseApplicationCommands'] } }); guild = m.bot.client.guilds.cache.get(m.g.id); geral = guild.channels.cache.get(m.geral.id); });
after(() => m.fechar());
const recusa = (p, code) => assert.rejects(p, (e) => { assert.equal(e.code, code, e.message); return true; });

test('permissões e hierarquia', async () => {
  const { d, g, ana, admin, dono, voz } = m;
  await recusa(geral.permissionOverwrites.edit(guild.id, { MentionEveryone: false }), 50013); // o bot não tem
  await recusa(geral.send({ embeds: [new EmbedBuilder().setTitle('x')] }), 50013); // sem Inserir links
  await recusa(guild.members.ban(dono.id), 50013);
  await recusa(guild.roles.create({ name: 'x', permissions: [P.Administrator] }), 50013);
  d.criarCargo(g, { nome: 'alto', posicao: 50 }); await recusa(guild.channels.create({ name: 'f', type: 15 }), 50035); // fórum sem Comunidade
  await d.como(admin, 'PUT', `/channels/${voz.id}/permissions/${g.id}`, { type: 0, deny: String(P.Connect) }); await d.como(admin, 'PUT', `/channels/${voz.id}/permissions/${d.cargoBot.id}`, { type: 0, deny: String(P.Connect) });
  await recusa(guild.channels.cache.get(voz.id).setName('outro'), 50001); // sem Conectar não gerencia voz
  await recusa(guild.members.fetch(ana.id).then((x) => x.disableCommunicationUntil(Date.now() + 29 * 864e5)), 50035);
  await d.como(admin, 'PUT', `/channels/${geral.id}/permissions/${d.cargoBot.id}`, { type: 0, deny: String(P.ViewChannel) });
  await recusa(geral.send('oi'), 50001); await d.como(admin, 'DELETE', `/channels/${geral.id}/permissions/${d.cargoBot.id}`);
});
test('objetos inexistentes', async () => {
  await recusa(guild.bans.remove(m.ana.id), 10026); await recusa(geral.messages.fetch('123456789012345678'), 10008);
  await recusa(m.bot.client.channels.fetch('123456789012345678'), 10003); await recusa(guild.members.fetch(m.d.criarUsuario({}).id), 10007);
});
test('DM fechada e sem servidor em comum', async () => {
  const fechada = m.pessoa('fechada', { dmFechada: true }); const fora = m.d.criarUsuario({ nome: 'fora' });
  await recusa(m.bot.client.users.send(fechada.id, 'oi'), 50007); await recusa(m.bot.client.users.send(fora.id, 'oi'), 50278);
});
test('limites de mensagem, limpeza e convite', async () => {
  await recusa(geral.send('x'.repeat(2001)), 50035); await recusa(geral.send(''), 50006);
  await recusa(geral.createInvite({ maxAge: 604801 }), 50035); await recusa(geral.createInvite({ maxUses: 101 }), 50035);
  const a = await geral.send('a'); await recusa(m.bot.client.rest.post(`/channels/${geral.id}/messages/bulk-delete`, { body: { messages: [a.id] } }), 50016);
  const b = await geral.send('b'); m.d.avancar(15 * 864e5); await recusa(geral.bulkDelete([a.id, b.id]), 50034);
});
test('interação só pode ser confirmada uma vez, e o token vence em 15 minutos', async () => {
  let i; m.bot.client.prependOnceListener('interactionCreate', (x) => { i = x; });
  await m.d.usarComando(m.admin, geral, 'config');
  i.deferred = i.replied = false; await recusa(i.reply('de novo'), 40060);
  i.deferred = true; m.d.avancar(16 * 60_000); await recusa(i.editReply('tarde'), 50027);
});
test('intents desligadas no portal derrubam o login', async () => { await assert.rejects(montar({ servidor: { intentsNegadas: 2 } }), /disallowed intents/i); });
