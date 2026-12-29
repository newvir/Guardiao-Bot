const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { MIN, HORA, DIA, dormir, usar, limpo } = require('./apoio-e2e');
const { lerDuracao } = require('../nucleo/util');

const de = (m, u, c) => m.d.msgsDe(c.id, (x) => x.author.id === u.id).length;
const encher = async (m, u, c, n, t = 'fala') => { for (let k = 0; k < n; k++) await m.d.enviarMensagem(u, c, `${t} ${k}`, { esperar: false }); await m.d.quieto(); };
const semSpam = (m) => m.cfg('antispam', { flood: 'desligado', golpe: 'desligado', distribuido: 'desligado' });
const preparar = async (m) => { await m.instalar(); semSpam(m); m.bot.mods.mapa.get('cargos').espera.ms = 40; };

test('durações combinadas, segundos e meses', () => {
  for (const [t, v] of [['30s', 30_000], ['1d12h', 36 * HORA], ['1 dia e 3 horas', 27 * HORA], ['1mes', 30 * DIA], ['1mês', 30 * DIA], ['10m', 10 * MIN], ['2sem', 14 * DIA], ['1a', 365 * DIA]]) assert.equal(lerDuracao(t), v, t);
  for (const t of ['', null, '5', 'h', '0m', '2w', '1h e', '1h x', '-1h', '1.5h']) assert.equal(lerDuracao(t), null, String(t));
});

describe('limpar', () => {
  test('canal: a mesma quantidade em cada um dos canais escolhidos', usar({}, async (m) => {
    await preparar(m); const [a, b, c] = m.canais; for (const x of [a, b, c]) await encher(m, m.ana, x, 8);
    const r = await m.d.usarComando(m.mod, m.geral, 'limpar canal', { quantidade: 5, canal: a, canal2: b, canal3: a });
    assert.match(r.texto, /10 mensagens apagadas em 2 canais/); assert.deepEqual([a, b, c].map((x) => de(m, m.ana, x)), [3, 3, 8]);
    assert.match((await m.d.usarComando(m.mod, c, 'limpar canal', { quantidade: 2 })).texto, /2 mensagens apagadas em/); assert.equal(de(m, m.ana, c), 6); limpo(m);
  }));
  test('usuario: as últimas X somando os canais, só dele; ou só num canal', usar({}, async (m) => {
    await preparar(m); const [a, b, c] = m.canais; const leo = m.pessoa('leo');
    await encher(m, m.ana, a, 4); await encher(m, leo, b, 3); await encher(m, m.ana, b, 4); await encher(m, m.ana, c, 2);
    const r = await m.d.usarComando(m.mod, m.geral, 'limpar usuario', { usuario: m.ana, quantidade: 5 });
    assert.match(r.texto, /5 mensagens apagadas/); assert.deepEqual([a, b, c].map((x) => de(m, m.ana, x)), [4, 1, 0], 'não apagou as mais recentes'); assert.equal(de(m, leo, b), 3);
    assert.match((await m.d.usarComando(m.mod, m.geral, 'limpar usuario', { usuario: m.ana, quantidade: 50, canal: b })).texto, /1 mensagem apagada[\s\S]*Só achei 1/); assert.deepEqual([a, b].map((x) => de(m, m.ana, x)), [4, 0]); limpo(m);
  }));
  test('painel: categoria, pessoa, ajustes, contagem, confirmar uma vez só', usar({ antes: (d, g) => { const cat = d.criarCanal(g, { nome: 'cat', tipo: 4 }); return { cat, x1: d.criarCanal(g, { nome: 'x1', pai: cat.id }), x2: d.criarCanal(g, { nome: 'x2', pai: cat.id }) }; } }, async (m) => {
    await preparar(m); const { d, mod, ana, geral, x1, x2, cat } = m; const leo = m.pessoa('leo'); await encher(m, ana, x1, 6, 'promo'); await encher(m, leo, x1, 2, 'promo'); await encher(m, ana, x2, 3, 'promo'); await encher(m, ana, x2, 2, 'outra');
    const r = await d.usarComando(mod, geral, 'limpar painel'); assert.ok(r.efemera);
    await d.escolher(mod, r, 'mo:l:canais', [cat.id]); await d.escolher(mod, r, 'mo:l:pessoas', [ana.id]);
    await d.enviarModal(mod, await d.clicar(mod, r, 'mo:l:ajustes'), { quantidade: '900' }); assert.match(r.texto, /1 a 500/);
    await d.enviarModal(mod, await d.clicar(mod, r, 'mo:l:ajustes'), { quantidade: '4', texto: 'promo', periodo: '1h' }); assert.match(r.texto, /4 em cada canal/);
    await d.clicar(mod, r, 'mo:l:procurar'); assert.match(r.texto, /Apagar 7 mensagens/); assert.equal(de(m, ana, x1), 6, 'apagou antes de confirmar');
    await d.clicar(mod, r, 'mo:l:voltar'); await d.escolher(mod, r, 'mo:l:filtros', ['noTotal']); await d.clicar(mod, r, 'mo:l:procurar'); assert.match(r.texto, /Apagar 4 mensagens/);
    const botao = d.achar(r, 'mo:l:apagar'); const msg = structuredClone(r.mensagem); await d.clicar(mod, r, 'mo:l:apagar'); assert.match(r.texto, /4 mensagens apagadas/); assert.deepEqual([de(m, ana, x1), de(m, ana, x2), de(m, leo, x1)], [5, 2, 2]);
    await d.forjar(mod, msg, botao); assert.equal(de(m, ana, x1), 5, 'o segundo clique apagou de novo'); limpo(m);
  }));
  test('daqui para baixo; quem não modera não usa; canal de registro protegido', usar({}, async (m) => {
    await preparar(m); const [a, b] = m.canais; await encher(m, m.ana, a, 10); const alvo = m.d.msgsDe(a.id, (x) => x.content === 'fala 6')[0];
    const r = await m.d.usarComando(m.mod, a, 'Apagar daqui para baixo', {}, { alvo }); assert.match(r.texto, /Apagar 4 mensagens/); await m.d.clicar(m.mod, r, 'mo:l:apagar'); assert.equal(de(m, m.ana, a), 6);
    assert.match((await m.d.usarComando(m.ana, a, 'limpar painel', {}, { forcar: true })).texto, /Só a equipe/); m.cfg('registros', { vozCanal: b.id }); await encher(m, m.ana, b, 1);
    const p = await m.d.usarComando(m.mod, m.geral, 'limpar painel'); await m.d.escolher(m.mod, p, 'mo:l:canais', [b.id]); await m.d.clicar(m.mod, p, 'mo:l:procurar'); assert.match(p.texto, /Só administradores/); assert.equal(de(m, m.ana, b), 1); limpo(m);
  }));
});

test('punir e histórico pelo botão direito', usar({}, async (m) => {
  await preparar(m); const { d, mod, ana, geral } = m; const r = await d.usarComando(mod, geral, 'Punir', {}, { alvo: ana });
  const s = await d.enviarModal(mod, await d.clicar(mod, r, 'mo:pu:timeout'), { motivo: 'gritou', duracao: '1h30m' }); assert.match(s.texto, /1 hora e 30 minutos/); assert.equal(m.casos(ana)[0].tipo, 'timeout');
  assert.match((await d.enviarModal(mod, await d.clicar(mod, r, 'mo:pu:aviso'), { motivo: 'de novo' })).texto, /Aviso/); assert.equal(m.casos(ana).length, 2);
  assert.match((await d.usarComando(mod, geral, 'Ver histórico', {}, { alvo: ana })).texto, /gritou/);
  assert.match((await d.enviarModal(mod, await d.clicar(mod, await d.usarComando(mod, geral, 'Punir', {}, { alvo: m.admin }), 'mo:pu:kick'), { motivo: 'x' })).texto, /igual ou maior/);
  assert.match((await d.forjar(ana, r.mensagem, { type: 2, custom_id: `mo:pu:ban:${m.admin.id}` })).texto, /Só a equipe/); limpo(m);
}));

test('lento: liga, soma unidades, desliga e recusa', usar({}, async (m) => {
  await preparar(m); const { d, g, admin, mod, geral } = m; const c = m.canais[0]; const v = () => g.channels.get(c.id).rate_limit_per_user ?? 0;
  assert.match((await d.usarComando(admin, geral, 'lento', { tempo: '1m30s', canal: c })).texto, /1 minuto e 30 s/); assert.equal(v(), 90);
  assert.match((await d.usarComando(admin, geral, 'lento', { tempo: '7h', canal: c })).texto, /inválido/); assert.match((await d.usarComando(mod, geral, 'lento', { tempo: '5s', canal: c })).texto, /Gerenciar canais/); assert.equal(v(), 90);
  await d.usarComando(admin, geral, 'lento', { tempo: '0', canal: c }); assert.equal(v(), 0); limpo(m);
}));

test('voz: mover, mover todos, mutar, desconectar e hierarquia', usar({ antes: (d, g) => ({ outra: d.criarCanal(g, { nome: 'Outra', tipo: 2 }) }) }, async (m) => {
  await preparar(m); const { d, g, admin, mod, ana, geral, voz, outra } = m; const leo = m.pessoa('leo'); for (const u of [ana, leo]) await d.entrarVoz(g, u, voz);
  assert.match((await d.usarComando(mod, geral, 'voz desconectar', { usuario: ana })).texto, /Mover membros/);
  await d.usarComando(admin, geral, 'voz mover', { usuario: ana, para: outra }); assert.equal(d.canalDeVoz(g, ana), outra.id); await d.usarComando(admin, geral, 'voz mover', { usuario: ana, para: voz });
  assert.match((await d.usarComando(admin, geral, 'voz mover-todos', { de: voz, para: outra })).texto, /2 pessoas movidas/); assert.equal(d.canalDeVoz(g, leo), outra.id);
  await d.usarComando(admin, geral, 'voz mutar', { usuario: ana, motivo: 'eco' }); assert.equal(g.members.get(ana.id).mute, true); await d.usarComando(admin, geral, 'voz desmutar', { usuario: ana }); assert.equal(g.members.get(ana.id).mute, false);
  await d.usarComando(admin, geral, 'voz desconectar', { usuario: ana }); assert.equal(d.canalDeVoz(g, ana), null); assert.match((await d.usarComando(admin, geral, 'voz mutar', { usuario: ana })).texto, /não está em nenhuma/);
  await d.entrarVoz(g, m.dono, voz); assert.match((await d.usarComando(admin, geral, 'voz desconectar', { usuario: m.dono })).texto, /igual ou maior/); limpo(m);
}));

const tem = (m, u, r) => m.g.members.get(u.id).roles.includes(r.id);
const cargos = (d, g) => ({ azul: d.criarCargo(g, { nome: 'Azul', posicao: 1 }), rosa: d.criarCargo(g, { nome: 'Rosa', posicao: 1 }), chefe: d.criarCargo(g, { nome: 'Chefe', permissoes: ['BanMembers'], posicao: 1 }), gestor: d.criarCargo(g, { nome: 'Gestor', permissoes: ['ManageRoles', 'ModerateMembers'], posicao: 5 }) });
describe('cargos', () => {
  test('dar com prazo sai sozinho, inclusive durante a quarentena; sem prazo fica', usar({ antes: cargos }, async (m) => {
    await preparar(m); const { d, admin, mod, ana, geral, azul, rosa, chefe } = m; const vencer = async () => { await m.bot.mods.mapa.get('cargos').vencerCargos(m.ctx); await d.quieto(); };
    assert.match((await d.usarComando(admin, geral, 'cargo dar', { usuario: ana, cargo: azul, duracao: '1d12h' })).texto, /1 dia e 12 horas/); await d.usarComando(admin, geral, 'cargo dar', { usuario: ana, cargo: rosa }); assert.match((await d.usarComando(admin, geral, 'cargo temporarios')).texto, new RegExp(azul.id));
    d.avancar(35 * HORA); await vencer(); assert.ok(tem(m, ana, azul)); d.avancar(2 * HORA); await vencer(); assert.ok(!tem(m, ana, azul) && tem(m, ana, rosa));
    await d.usarComando(admin, geral, 'cargo dar', { usuario: ana, cargo: azul, duracao: '1h' }); await d.usarComando(admin, geral, 'punir quarentena', { usuario: ana, motivo: 'x' }); assert.match((await d.usarComando(admin, geral, 'cargo dar', { usuario: ana, cargo: azul })).texto, /quarentena/);
    d.avancar(2 * HORA); await vencer(); await d.usarComando(admin, geral, 'perdoar quarentena', { usuario: ana, motivo: 'ok' }); assert.ok(!tem(m, ana, azul) && tem(m, ana, rosa), 'o cargo vencido voltou da quarentena');
    // Tirado à mão e dado de novo sem prazo: não pode sair.
    await d.usarComando(admin, geral, 'cargo dar', { usuario: ana, cargo: azul, duracao: '1h' }); await d.usarComando(admin, geral, 'cargo tirar', { usuario: ana, cargo: azul }); await d.usarComando(admin, geral, 'cargo dar', { usuario: ana, cargo: azul }); d.avancar(2 * HORA); await vencer(); assert.ok(tem(m, ana, azul));
    assert.match((await d.usarComando(mod, geral, 'cargo dar', { usuario: ana, cargo: rosa })).texto, /Gerenciar cargos/); const gil = m.pessoa('gil', { cargos: [m.gestor] }); await m.gd().members.fetch({ user: gil.id, force: true });
    assert.match((await d.usarComando(gil, geral, 'cargo dar', { usuario: ana, cargo: chefe })).texto, /poderes que você não tem/); assert.match((await d.usarComando(gil, geral, 'cargo dar', { usuario: ana, cargo: m.gestor })).texto, /igual ou maior/); assert.ok(!tem(m, ana, chefe)); limpo(m);
  }));
  test('automático: pessoa e bot; quarentena espera; cargo com poder recusado', usar({ antes: cargos }, async (m) => {
    await preparar(m); const { d, g, dono, admin, geral, azul, rosa, chefe } = m;
    await d.usarComando(admin, geral, 'cargo-automatico adicionar', { cargo: azul }); await d.usarComando(admin, geral, 'cargo-automatico adicionar', { cargo: rosa, para: 'bots' }); assert.match((await d.usarComando(admin, geral, 'cargo-automatico adicionar', { cargo: chefe })).texto, /moderação/);
    const nova = d.criarUsuario({ nome: 'nova' }); await d.entrarMembro(g, nova); const robo = await d.adicionarBot(dono, g, { nome: 'Robo' }); await dormir(150); await d.quieto(); assert.ok(tem(m, nova, azul) && !tem(m, nova, rosa)); assert.ok(tem(m, robo, rosa) && !tem(m, robo, azul));
    const ruim = d.criarUsuario({ nome: 'ruim' }); await d.entrarMembro(g, ruim); await m.ctx.punir(m.gd(), ruim.id, 'quarentena', null, { motivo: 'x' }); await dormir(150); await d.quieto(); assert.ok(!tem(m, ruim, azul), 'cargo na quarentena');
    await d.usarComando(admin, geral, 'perdoar quarentena', { usuario: ruim, motivo: 'ok' }); await dormir(150); await d.quieto(); assert.ok(tem(m, ruim, azul), 'liberado sem cargo');
    await d.usarComando(admin, geral, 'cargo-automatico remover', { cargo: azul }); assert.match((await d.usarComando(admin, geral, 'cargo-automatico lista')).texto, /Pessoas:\*\* nenhum/); limpo(m);
  }));
  test('menu: publicar, escolher, desmarcar, um só, editar e apagar', usar({ antes: cargos }, async (m) => {
    await preparar(m); const { d, admin, ana, geral, azul, rosa, chefe } = m; const c = m.canais[0]; const pub = () => d.msgsDe(c.id, (x) => x.embeds?.[0]?.title === 'Cores');
    const r = await d.usarComando(admin, c, 'menu-cargos criar', { titulo: 'Cores' }); await d.escolher(admin, r, 'cg:cargos', [azul.id, chefe.id]); assert.match(r.texto, /Nada foi publicado/); assert.equal(pub().length, 0);
    await d.escolher(admin, r, 'cg:cargos', [azul.id, rosa.id]); assert.equal(pub().length, 1); const p = () => pub()[0];
    let e = await d.clicar(ana, p(), 'cg:abrir'); assert.ok(e.efemera); await d.escolher(ana, e, 'cg:pegar', [azul.id, rosa.id]); assert.ok(tem(m, ana, azul) && tem(m, ana, rosa));
    e = await d.clicar(ana, p(), 'cg:abrir'); assert.equal(d.achar(e, 'cg:pegar').options.filter((o) => o.default).length, 2); await d.escolher(ana, e, 'cg:pegar', [rosa.id]); assert.ok(!tem(m, ana, azul) && tem(m, ana, rosa));
    await d.usarComando(admin, geral, 'menu-cargos editar', { numero: 1, um_so: true }); e = await d.clicar(ana, p(), 'cg:abrir'); await d.escolher(ana, e, 'cg:pegar', [azul.id]); assert.ok(tem(m, ana, azul) && !tem(m, ana, rosa)); assert.equal(pub().length, 1);
    assert.match((await d.forjar(ana, p(), { type: 6, custom_id: 'cg:cargos:1' }, { valores: [azul.id] })).texto, /Só administradores/);
    await d.forjar(ana, p(), { type: 3, custom_id: 'cg:pegar:1' }, { valores: [chefe.id] }); assert.ok(!tem(m, ana, chefe), 'pegou cargo fora do menu');
    assert.deepEqual((await d.autocompletar(admin, geral, 'menu-cargos apagar', { numero: 'cor' }, 'numero')).map((x) => x.value), [1]); await d.usarComando(admin, geral, 'menu-cargos apagar', { numero: 1 }); assert.equal(pub().length, 0); limpo(m);
  }));
});
