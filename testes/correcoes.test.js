// Defeitos já corrigidos: cada teste falha na versão em que o defeito existia.
const test = require('node:test');
const assert = require('node:assert/strict');
const { usar, limpo } = require('./apoio-e2e');
const { lerDuracao, textoDuracao, MIN, HORA, DIA } = require('../nucleo/util');
const { lerOpcoes, ESCALADA, LIMITES } = require('../modulos/antispam')._teste;

test('duração mostrada é a duração real', () => {
  for (const [t, certo] of [['90m', '1 hora e 30 minutos'], ['36h', '1 dia e 12 horas'], ['600d', '1 ano e 235 dias'], ['45m', '45 minutos'], ['1h', '1 hora'], ['7d', '7 dias'], ['1a', '1 ano']]) assert.equal(textoDuracao(lerDuracao(t)), certo);
  assert.equal(textoDuracao(90 * MIN - 6), '1 hora e 30 minutos'); assert.equal(textoDuracao(HORA - 1), '1 hora'); assert.equal(textoDuracao(365 * DIA - 1), '1 ano');
  assert.equal(textoDuracao(MIN - 1), '1 minuto'); assert.equal(textoDuracao(61_000), '1 minuto e 1 s'); assert.equal(textoDuracao(5000), '5 s'); assert.equal(textoDuracao(0), '1 s'); assert.equal(textoDuracao(null), 'permanente');
});

test('pontos e limites vazios não se misturam', () => {
  for (const t of [null, '']) { assert.deepEqual(lerOpcoes(t, LIMITES), LIMITES); assert.deepEqual(lerOpcoes(t, ESCALADA), ESCALADA); assert.deepEqual(lerOpcoes(t, LIMITES), LIMITES); }
});

test('com os dois textos apagados no /config, o flood ainda é punido', usar({}, async (m) => {
  await m.instalar(); m.cfg('antispam', { flood: 'agir', escalada: null, limites: null });
  for (let n = 0; n < 12; n++) await m.d.enviarMensagem(m.ana, m.canais[0], `assunto ${n} ${'abcdefghijkl'[n]}`, { esperar: false });
  await m.d.quieto(200);
  assert.ok(m.casos(m.ana).some((c) => c.origem === 'antispam'), 'ninguém foi punido'); limpo(m);
}));

test('quarentena fecha canais com permissão pessoal ou de impulsionador, e perdoar devolve', usar({}, async (m) => {
  await m.instalar(); const { d, g, ana, admin, geral } = m; const [pessoal, impulso, negado, comum] = m.canais; const guild = m.gd();
  const booster = d.criarCargo(g, { nome: 'Booster', permissoes: [], managed: true, posicao: 1 }); g.members.get(ana.id).roles.push(booster.id);
  await d.quieto(); await guild.roles.fetch(undefined, { force: true }); await guild.members.fetch({ user: ana.id, force: true });
  const ow = (c, id, x, type) => guild.channels.cache.get(c.id).permissionOverwrites.edit(id, x, { type });
  await ow(pessoal, ana.id, { ViewChannel: true, SendMessages: true }, 1); await ow(impulso, booster.id, { ViewChannel: true }, 0); await ow(negado, ana.id, { ViewChannel: false }, 1); await d.quieto();
  const fotografar = () => JSON.stringify([pessoal, impulso, negado, comum].map((c) => g.channels.get(c.id).permission_overwrites.filter((o) => o.id === ana.id).map((o) => [o.allow, o.deny])));
  const antes = fotografar(); assert.ok(m.ve(ana, pessoal) && m.ve(ana, impulso));

  await d.usarComando(admin, geral, 'punir quarentena', { usuario: ana, motivo: 'x' }); await d.quieto();
  for (const c of m.canais) assert.ok(!m.ve(ana, c), `ainda vê ${c.name}`);
  // Repetir não pode trocar o "antes" guardado pelo estado já fechado.
  await d.usarComando(admin, geral, 'punir quarentena', { usuario: ana, motivo: 'de novo' }); await d.quieto();
  await d.usarComando(admin, geral, 'perdoar quarentena', { usuario: ana, motivo: 'ok' }); await d.quieto();
  assert.equal(fotografar(), antes, 'as permissões pessoais não voltaram como eram');
  assert.ok(m.ve(ana, pessoal) && m.ve(ana, impulso) && !m.ve(ana, negado)); assert.equal(m.bot.db.get('SELECT COUNT(*) AS n FROM quarentena_canais').n, 0); limpo(m);
}));

test('moderador não limpa canal de registro separado por tipo; administrador limpa', usar({}, async (m) => {
  await m.instalar(); const [reg, outro] = m.canais; m.cfg('registros', { apagadasCanal: reg.id });
  for (const c of [reg, outro]) await m.d.enviarMensagem(m.ana, c, 'oi'); await m.d.quieto();
  const limpar = async (u, c) => (await m.d.usarComando(u, m.geral, 'limpar canal', { quantidade: 5, canal: c })).texto;
  assert.match(await limpar(m.mod, reg), /Só administradores/); assert.equal(m.d.msgsDe(reg.id, (x) => x.author.id === m.ana.id).length, 1);
  assert.match(await limpar(m.mod, outro), /1 mensagem apagada/);
  await m.d.usarComando(m.mod, m.geral, 'limpar usuario', { usuario: m.ana }); assert.equal(m.d.msgsDe(reg.id, (x) => x.author.id === m.ana.id).length, 1);
  assert.match(await limpar(m.admin, reg), /1 mensagem apagada/); limpo(m);
}));
