// Bot de verdade contra o Discord falso: /config, /instalar, /ajuda, verificação +18, /permissoes e as punições do núcleo.
const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { montar, textoDe, componentes } = require('./discord-falso');
const { P } = require('./discord-falso/permissoes');

const HORA = 3600_000; const DIA = 24 * HORA;
const usar = (op, fn) => async () => { const m = await montar(op); try { await fn(m); } finally { await m.fechar(); } };
// Nada pode ter dado erro na API, no console do bot, nem ficado sem resposta.
function limpo(m, { erros = 0 } = {}) {
  assert.equal(m.d.erros.length, erros, JSON.stringify(m.d.erros, null, 1));
  if (!erros) assert.deepEqual(m.errosDoBot(), []);
  assert.deepEqual(m.d.semResposta, []); assert.deepEqual(m.d.naoImplementadas, []); assert.deepEqual(m.d.avisos, []);
}
const ve = (m, u, c, p = 'ViewChannel') => m.d.tem(m.g, u.id, p, m.g.channels.get(c.id ?? c));

describe('configuração', () => {
  test('/config percorre todos os módulos e campos sem erro', usar({}, async (m) => {
    const { d, admin, geral } = m;
    const r = await d.usarComando(admin, geral, 'config');
    assert.ok(r.efemera);
    for (const mod of componentes(r.mensagem).find((c) => c.custom_id === 'cfg:mod').options) {
      const t = await d.escolher(admin, r, 'cfg:mod', mod.value);
      assert.equal(t.tipo, 7);
      for (const campo of m.bot.mods.mapa.get(mod.value).campos) {
        const e = await d.escolher(admin, r, `cfg:campo:${mod.value}`, campo.chave);
        if (['numero', 'texto', 'lista'].includes(campo.tipo)) { assert.equal(e.tipo, 9, `${mod.value}.${campo.chave}`); const s = await d.enviarModal(admin, e); assert.match(s.texto, /salvo|⚠️/); } else if (campo.tipo === 'opcao') {
          const s = await d.escolher(admin, r, `cfg:valor:${mod.value}:${campo.chave}`, String(campo.opcoes.at(-1)[0])); assert.match(s.texto, /salvo/);
        } else if (campo.tipo !== 'bool') {
          const s = await d.escolher(admin, r, `cfg:valor:${mod.value}:${campo.chave}`, []); assert.match(s.texto, /salvo/);
        } else { assert.match(e.texto, /✅|❌/); await d.escolher(admin, r, `cfg:campo:${mod.value}`, campo.chave); }
      }
    }
    limpo(m);
  }));
  test('/config salva canal e cargos, e sobrevive a reinício', usar({}, async (m) => {
    const { d, g, admin, geral, cargoMod } = m;
    const r = await d.usarComando(admin, geral, 'config');
    await d.escolher(admin, r, 'cfg:campo:geral', 'canalLogs'); await d.escolher(admin, r, 'cfg:valor:geral:canalLogs', geral);
    await d.escolher(admin, r, 'cfg:campo:geral', 'cargosStaff'); await d.escolher(admin, r, 'cfg:valor:geral:cargosStaff', cargoMod);
    await m.reiniciar();
    assert.equal(m.ctx.cfg(g.id, 'geral').canalLogs, geral.id); assert.deepEqual(m.ctx.cfg(g.id, 'geral').cargosStaff, [cargoMod.id]);
    limpo(m);
  }));
  test('@everyone não pode virar cargo da staff', usar({}, async (m) => {
    const { d, g, admin, ana, geral, cargoMod } = m;
    const r = await d.usarComando(admin, geral, 'config');
    await d.escolher(admin, r, 'cfg:campo:geral', 'cargosStaff'); await d.escolher(admin, r, 'cfg:valor:geral:cargosStaff', [g.id, cargoMod.id]);
    assert.ok(!m.ctx.ehStaff(await m.bot.client.guilds.cache.get(g.id).members.fetch(ana.id)));
    limpo(m);
  }));
  test('quem não é admin não usa /config, nem forçando, nem clicando em botão alheio', usar({}, async (m) => {
    const { d, ana, geral } = m;
    await assert.rejects(d.usarComando(ana, geral, 'config'), /não aparece/);
    assert.match((await d.usarComando(ana, geral, 'config', {}, { forcar: true })).texto, /Só administradores/);
    limpo(m);
  }));
  test('/ajuda lista os comandos para a staff', usar({}, async (m) => {
    const r = await m.d.usarComando(m.mod, m.geral, 'ajuda'); await m.d.escolher(m.mod, r, 'cfg:ajuda', 'moderacao');
    assert.match(r.texto, /<\/punir avisar:\d+>/);
    limpo(m);
  }));
  test('cada comando registrado aparece em /ajuda', usar({}, async (m) => {
    const r = await m.d.usarComando(m.dono, m.geral, 'ajuda');
    let tudo = r.texto;
    for (const o of componentes(r.mensagem).find((c) => c.custom_id === 'cfg:ajuda')?.options ?? []) tudo += (await m.d.escolher(m.dono, r, 'cfg:ajuda', o.value)).texto;
    for (const c of [...m.d.comandos.get('global').values(), ...m.d.comandos.get(m.g.id).values()]) assert.ok(tudo.includes(c.name), `faltou ${c.name}`);
    limpo(m);
  }));
});

describe('/instalar', () => {
  test('cria canais privados e a quarentena; repetir não duplica e abre para a staff nova', usar({ guild: { comunidade: true } }, async (m) => {
    const { d, g, admin, ana, mod, geral, cargoMod } = m;
    const instalar = async () => { const r = await d.usarComando(admin, geral, 'instalar'); assert.match(r.texto, /nada foi alterado/); return d.clicar(admin, r, 'Instalar'); };
    const r = await instalar();
    assert.doesNotMatch(r.texto, /⚠️/);
    const cfg = () => m.ctx.cfg(g.id, 'geral');
    for (const k of ['canalLogs', 'canalAlertas']) { assert.ok(g.channels.has(cfg()[k])); assert.ok(!ve(m, ana, cfg()[k])); assert.ok(!ve(m, mod, cfg()[k])); assert.ok(ve(m, d.bot, cfg()[k], 'SendMessages')); }
    const q = g.roles.get(cfg().cargoQuarentena);
    for (const c of g.channels.values()) if (c.permission_overwrites) assert.ok(c.permission_overwrites.some((o) => o.id === q.id), `${c.name} sem quarentena`);
    const n = [g.channels.size, g.roles.size];
    const c = await d.usarComando(admin, geral, 'config');
    await d.escolher(admin, c, 'cfg:campo:geral', 'cargosStaff'); await d.escolher(admin, c, 'cfg:valor:geral:cargosStaff', cargoMod);
    await instalar();
    assert.deepEqual([g.channels.size, g.roles.size], n);
    assert.ok(ve(m, mod, cfg().canalAlertas)); assert.ok(!ve(m, ana, cfg().canalAlertas));
    await d.escolher(admin, c, 'cfg:valor:geral:cargosStaff', []); assert.ok(!ve(m, mod, cfg().canalAlertas), 'cargo tirado da staff ainda vê');
    limpo(m);
  }));
  test('canal novo já nasce fechado para a quarentena', usar({}, async (m) => {
    const { d, g, admin, ana, geral } = m;
    await d.clicar(admin, await d.usarComando(admin, geral, 'instalar'), 'Instalar');
    const guild = m.bot.client.guilds.cache.get(g.id);
    assert.ok((await m.ctx.punir(guild, ana.id, 'quarentena', null, { motivo: 'teste' })).ok);
    const novo = await d.criarCanalComo(admin, g, { name: 'novo', type: 0 });
    for (const c of g.channels.values()) assert.ok(!ve(m, ana, c), `quarentena vê ${c.name}`);
    await d.sairMembro(g, ana); await d.entrarMembro(g, ana);
    assert.ok(!ve(m, ana, novo), 'sair e voltar escapou da quarentena');
    assert.ok((await m.ctx.retirar(guild, ana.id, 'quarentena', null)).ok); assert.ok(ve(m, ana, novo));
  }));
});

describe('verificação +18', () => {
  const configurar = async (m, op = {}) => { const r = await m.d.usarComando(m.admin, m.geral, 'verificacao configurar', op); assert.match(r.texto, /nada foi alterado/); const f = await m.d.clicar(m.admin, r, 'Aplicar'); assert.match(f.texto, /Pronto/); return m.ctx.verif(m.g.id); };
  test('fluxo inteiro: bloqueia, verifica por voz, limitado, reverifica e remove', usar({ antes: (d, g) => ({ aberto: d.criarCanal(g, { nome: 'aberto', overwrites: [{ id: g.id, allow: ['ViewChannel'] }] }), livre: d.criarCanal(g, { nome: 'livre' }), adulto: d.criarCanal(g, { nome: 'adulto', nsfw: true }), cargoAntigo: d.criarCargo(g, { nome: 'Antigo', permissoes: ['ViewChannel'], posicao: 1 }) }) }, async (m) => {
    const { d, g, admin, ana, geral, aberto, livre, adulto } = m;
    const permsAntes = JSON.stringify([[...g.roles.values()].map((r) => [r.id, r.permissions]), [...g.channels.values()].map((c) => [c.id, c.permission_overwrites])]);
    const e = await configurar(m, { acesso_limitado: true });
    const texto = g.channels.get(e.textoId);
    for (const c of [geral, aberto, livre]) assert.ok(!ve(m, ana, c), `ana ainda vê ${c.name}`);
    assert.ok(ve(m, ana, texto)); assert.ok(!ve(m, ana, texto, 'SendMessages')); assert.ok(!ve(m, ana, texto, 'CreatePublicThreads'));
    await assert.rejects(d.enviarMensagem(ana, texto, 'oi'), /Missing Permissions/);

    // acesso limitado
    assert.match((await d.usarComando(admin, geral, 'verificacao canal-livre', { canal: adulto, liberar: true })).texto, /\+18/);
    await d.usarComando(admin, geral, 'verificacao canal-livre', { canal: livre, liberar: true });
    const [painel] = d.msgsDe(texto);
    assert.match((await d.clicar(ana, painel, 'limitado')).texto, /liberado/);
    assert.ok(ve(m, ana, livre)); assert.ok(!ve(m, ana, geral)); assert.ok(!ve(m, ana, adulto));

    // menor não entra; quem entra direto é verificado e desconectado
    const menor = m.pessoa('menor', { maiorDeIdade: false });
    await assert.rejects(d.entrarVoz(g, menor, e.vozId), /idade/);
    await d.entrarVoz(g, ana, e.vozId);
    assert.ok(g.members.get(ana.id).roles.includes(e.verificadoId)); assert.ok(!g.members.get(ana.id).roles.includes(e.limitadoId));
    assert.equal(d.canalDeVoz(g, ana), null); assert.ok(ve(m, ana, geral)); assert.ok(ve(m, ana, adulto)); assert.ok(!ve(m, ana, texto));
    assert.match((await d.usarComando(admin, geral, 'verificacao status')).texto, /ativa[\s\S]*Verificados: \*\*1/);

    // refazer
    await d.usarComando(admin, geral, 'verificacao reverificar', { membro: ana });
    assert.ok(!ve(m, ana, geral));

    // remover restaura tudo
    const r = await d.clicar(admin, await d.usarComando(admin, geral, 'verificacao canal-livre', { canal: livre, liberar: false }).then(() => d.usarComando(admin, geral, 'verificacao remover')), 'Remover');
    assert.match(r.texto, /removida/); assert.ok(!g.channels.has(e.vozId)); assert.ok(!g.roles.has(e.verificadoId)); assert.ok(ve(m, ana, geral));
    const norm = (s) => JSON.stringify(JSON.parse(s).map((l) => l.map(([id, v]) => [id, Array.isArray(v) ? v.filter((o) => o.allow !== '0' || o.deny !== '0') : v])));
    assert.equal(norm(JSON.stringify([[...g.roles.values()].map((x) => [x.id, x.permissions]), [...g.channels.values()].map((c) => [c.id, c.permission_overwrites])])), norm(permsAntes));
    limpo(m);
  }));
  test('ser arrastado de outra chamada não verifica', usar({}, async (m) => {
    const { d, g, admin, ana, voz } = m; const e = await configurar(m);
    g.members.get(ana.id).roles.push(e.verificadoId); await d.entrarVoz(g, ana, voz); g.members.get(ana.id).roles = [];
    await d.moverVoz(admin, g, ana, e.vozId);
    assert.ok(!g.members.get(ana.id).roles.includes(e.verificadoId)); assert.equal(d.canalDeVoz(g, ana), null);
    assert.match(textoDe(d.caixaDeEntrada(ana)[0]), /por conta própria/); limpo(m);
  }));
  test('canal sem a marca +18 não verifica e avisa a staff', usar({}, async (m) => {
    const { d, g, admin, ana, geral } = m; const e = await configurar(m); m.ctx.salvarCfg(g.id, 'geral', { canalLogs: geral.id });
    await d.como(admin, 'PATCH', `/channels/${e.vozId}`, { nsfw: false });
    await d.entrarVoz(g, ana, e.vozId);
    assert.ok(!g.members.get(ana.id).roles.length); assert.match(d.msgsDe(geral).map(textoDe).join(), /perdeu a marca/); limpo(m);
  }));
  test('cargo acima do bot: a pessoa não entra e a staff é avisada', usar({}, async (m) => {
    const { d, g, ana, geral } = m; const e = await configurar(m); m.ctx.salvarCfg(g.id, 'geral', { canalLogs: geral.id });
    await d.como(m.dono, 'PATCH', `/guilds/${g.id}/roles`, [{ id: e.verificadoId, position: 20 }]);
    await d.entrarVoz(g, ana, e.vozId);
    assert.equal(d.canalDeVoz(g, ana), null);
    assert.match(d.msgsDe(geral).map(textoDe).join(), /não consegui|falhou/i);
  }));
  test('falta de permissão no meio desfaz tudo', usar({}, async (m) => {
    const { d, g, admin, geral, ana } = m; const antes = [g.channels.size, g.roles.size];
    const r = await d.usarComando(admin, geral, 'verificacao configurar');
    d.falharProximas({ metodo: 'PATCH', rota: new RegExp(`/roles/${g.id}$`), status: 403, code: 50013, mensagem: 'Missing Permissions' });
    assert.match((await d.clicar(admin, r, 'Aplicar')).texto, /Desfiz tudo/);
    assert.deepEqual([g.channels.size, g.roles.size], antes); assert.ok(ve(m, ana, geral)); assert.equal(m.ctx.verif(g.id), null);
  }));
  test('bot sem permissões diz quais faltam', usar({ guild: { permissoesBot: ['ViewChannel', 'SendMessages'] } }, async (m) => {
    assert.match((await m.d.usarComando(m.admin, m.geral, 'verificacao configurar')).texto, /Gerenciar cargos/); limpo(m);
  }));
  test('prazo: expulsa com convite só quem entrou depois e não se verificou', usar({}, async (m) => {
    const { d, g, ana } = m; await configurar(m, { prazo: 24, acao: 'expulsar' });
    d.avancar(1000); const beto = d.criarUsuario({ nome: 'beto' }); await d.entrarMembro(g, beto);
    d.avancar(23 * HORA); await m.rodarTarefas(); assert.ok(g.members.has(beto.id));
    d.avancar(2 * HORA); await m.rodarTarefas();
    assert.ok(!g.members.has(beto.id)); assert.ok(g.members.has(ana.id));
    const dm = textoDe(d.caixaDeEntrada(beto)[0]); const [, code] = /discord\.gg\/(\w+)/.exec(dm);
    await d.entrarMembro(g, beto, { convite: code }); assert.ok(!g.invites.has(code)); limpo(m);
  }));
  test('prazo: lembra uma vez só, mesmo com DM fechada ou reinício', usar({}, async (m) => {
    const { d, g } = m; await configurar(m, { prazo: 1, acao: 'lembrar' }); d.avancar(1000);
    const a = d.criarUsuario({ nome: 'a' }); const b = d.criarUsuario({ nome: 'b', dmFechada: true }); await d.entrarMembro(g, a); await d.entrarMembro(g, b);
    d.avancar(2 * HORA); await m.rodarTarefas(); await m.reiniciar(); await m.rodarTarefas();
    assert.equal(d.caixaDeEntrada(a).filter((x) => /confirmar sua idade/.test(textoDe(x))).length, 1); limpo(m, { erros: 1 });
  }));
  test('/painel-simples entrega e troca cargo; recusa cargo perigoso', usar({ antes: (d, g) => ({ x: d.criarCargo(g, { nome: 'X' }), y: d.criarCargo(g, { nome: 'Y' }) }) }, async (m) => {
    const { d, g, admin, ana, geral, x, y, cargoMod } = m;
    assert.match((await d.usarComando(admin, geral, 'painel-simples', { cargo_x: x, cargo_y: cargoMod })).texto, /moderação/);
    await d.usarComando(admin, geral, 'painel-simples', { cargo_x: x, cargo_y: y });
    const msg = d.msgsDe(geral).at(-1);
    await d.clicar(ana, msg, 'X'); assert.deepEqual(g.members.get(ana.id).roles, [x.id]);
    await d.clicar(ana, msg, 'Y'); assert.deepEqual(g.members.get(ana.id).roles, [y.id]);
    await d.editarCargoComo(admin, g, x, { permissions: String(P.BanMembers) });
    assert.match((await d.clicar(ana, msg, 'X')).texto, /moderação/); limpo(m);
  }));
});

describe('/permissoes', () => {
  const antes = (d, g) => { const cat = d.criarCanal(g, { nome: 'Categoria', tipo: 4 }); return { cat, c1: d.criarCanal(g, { nome: 'c1', pai: cat }), c2: d.criarCanal(g, { nome: 'c2', tipo: 2, pai: cat }), vip: d.criarCargo(g, { nome: 'VIP' }) }; };
  const preparar = async (m, acao, cargos, canais) => { const { d, admin, geral } = m; const r = await d.usarComando(admin, geral, 'permissoes'); await d.escolher(admin, r, 'pp:cargos', cargos); await d.escolher(admin, r, 'pp:canais', canais); await d.escolher(admin, r, 'pp:acao', acao); return r; };
  const foto = (g) => JSON.stringify([...g.channels.values()].map((c) => [c.id, [...c.permission_overwrites].filter((o) => o.allow !== '0' || o.deny !== '0').sort((a, b) => (a.id > b.id ? 1 : -1))]));
  test('histórico só para um cargo, na categoria inteira, com prévia e desfazer', usar({ antes }, async (m) => {
    const { d, g, admin, ana, c1, vip, cat } = m; const v = m.pessoa('v', { cargos: [vip] }); const f = foto(g);
    const r = await preparar(m, 'excl_historico', vip, cat);
    assert.match((await d.clicar(admin, r, 'pp:previa')).texto, /Prévia: 6 mudanças em 3 canais/); assert.equal(foto(g), f, 'a prévia mudou algo');
    assert.match((await d.clicar(admin, r, 'pp:aplicar')).texto, /6 mudanças aplicadas/);
    assert.ok(ve(m, v, c1, 'ReadMessageHistory')); assert.ok(!ve(m, ana, c1, 'ReadMessageHistory'));
    assert.match((await d.clicar(admin, r, 'pp:desfazer')).texto, /Desfeito/); assert.equal(foto(g), f); limpo(m);
  }));
  test('toda ação aplica e desfaz sem o bot perder o acesso', usar({ antes }, async (m) => {
    const { d, g, admin, vip, cat, c1, c2 } = m; const { ACOES } = require('../nucleo/permissoes-painel'); const f = foto(g);
    for (const [acao, a] of Object.entries(ACOES)) {
      const r = await preparar(m, acao, vip, cat);
      if (!a.cargos) await d.escolher(admin, r, 'pp:perms', ['ViewChannel', 'Connect', 'SendMessages']);
      if (!a.todos) await d.clicar(admin, r, 'pp:todos');
      await d.clicar(admin, r, 'pp:previa');
      if (acao !== 'limpar') { assert.match((await d.clicar(admin, r, 'pp:aplicar')).texto, /aplicadas/, acao); assert.ok(ve(m, d.bot, c1) && ve(m, d.bot, c2, 'Connect'), `${acao}: bot perdeu acesso`); assert.match((await d.clicar(admin, r, 'pp:desfazer')).texto, /Desfeito/, acao); }
      assert.equal(foto(g), f, acao);
    }
    limpo(m);
  }));
  test('desfazer que falhou no meio pode ser repetido', usar({ antes }, async (m) => {
    const { d, g, admin, vip, cat, c1 } = m; const f = foto(g);
    const r = await preparar(m, 'excl_canal', vip, cat); await d.clicar(admin, r, 'pp:previa'); await d.clicar(admin, r, 'pp:aplicar');
    d.falharProximas({ metodo: 'DELETE', rota: new RegExp(`/channels/${c1.id}/permissions/${vip.id}`), status: 403, code: 50013, mensagem: 'Missing Permissions' });
    assert.match((await d.clicar(admin, r, 'pp:desfazer')).texto, /falhou/);
    assert.match((await d.clicar(admin, r, 'pp:desfazer')).texto, /Desfeito/); assert.equal(foto(g), f);
  }));
  test('permissão que o bot não tem é recusada na prévia', usar({ antes, guild: { permissoesBot: ['ViewChannel', 'ManageRoles', 'ManageChannels', 'SendMessages'], permissoesEveryone: ['ViewChannel', 'UseApplicationCommands'] } }, async (m) => {
    const r = await preparar(m, 'excl_historico', m.vip, m.c1);
    assert.match((await m.d.clicar(m.admin, r, 'pp:previa')).texto, /Ver histórico/); limpo(m);
  }));
});

describe('punições do núcleo', () => {
  let m; let guild;
  beforeEach(async () => { m = await montar({ antes: (d, g) => ({ logs: d.criarCanal(g, { nome: 'logs' }) }) }); guild = m.bot.client.guilds.cache.get(m.g.id); m.ctx.salvarCfg(m.g.id, 'geral', { canalLogs: m.logs.id }); });
  const fim = (fn) => async () => { try { await fn(); } finally { await m.fechar(); } };
  test('cada tipo pune, avisa por DM antes e registra', fim(async () => {
    const { d, g, logs } = m;
    for (const tipo of ['aviso', 'timeout', 'kick', 'softban', 'ban', 'quarentena']) {
      const u = m.pessoa(`alvo-${tipo}`); const r = await m.ctx.punir(guild, u.id, tipo, null, { motivo: 'motivo x', duracao: HORA, convite: true }); await d.quieto();
      assert.ok(r.ok, `${tipo}: ${r.erro}`); assert.match(d.caixaDeEntrada(u).map(textoDe).join(), /motivo x/, tipo); assert.match(textoDe(d.msgsDe(logs).at(-1)), /Caso #/);
      assert.equal(g.members.has(u.id), !['kick', 'softban', 'ban'].includes(tipo)); assert.equal(g.bans.has(u.id), tipo === 'ban');
    }
    m.d.requisicoes = m.d.requisicoes.filter((e) => !(e.metodo === 'GET' && /\/bans\/\d+$/.test(e.rota))); // o softban pergunta antes se a pessoa já está banida
    limpo(m);
  }));
  test('automático nunca pune staff, bots nem o dono', fim(async () => {
    const b = await m.d.adicionarBot(m.dono, m.g); for (const u of [m.mod, m.admin, m.dono, b, m.d.bot]) assert.equal((await m.ctx.punir(guild, u.id, 'kick', null, {})).ok, false);
  }));
  test('ban com prazo é retirado; ban retirado à mão não trava a fila', fim(async () => {
    const { d, g, ana, dono } = m; const z = m.pessoa('z');
    for (const u of [ana, z]) await m.ctx.punir(guild, u.id, 'ban', null, { duracao: 365 * DIA });
    await d.desbanirComo(dono, g, z); d.avancar(364 * DIA); await m.rodarTarefas(); assert.ok(g.bans.has(ana.id));
    d.avancar(2 * DIA); await m.rodarTarefas(); assert.ok(!g.bans.has(ana.id)); assert.equal(m.bot.db.all('SELECT * FROM temporarias').length, 0);
  }));
  const ate = (u) => { const v = m.g.members.get(u.id).communication_disabled_until; return v ? Date.parse(v) : 0; };
  test('silenciamento de 60 dias é renovado mesmo depois de reiniciar', fim(async () => {
    const { d, ana } = m; const fimPrazo = d.agora() + 60 * DIA;
    assert.ok((await m.ctx.punir(guild, ana.id, 'timeout', null, { duracao: 60 * DIA })).ok); await m.reiniciar();
    d.avancar(27.5 * DIA); await m.rodarTarefas(); assert.ok(ate(ana) > d.agora() + 20 * DIA, 'não renovou');
    d.avancar(27.5 * DIA); await m.rodarTarefas(); assert.ok(Math.abs(ate(ana) - fimPrazo) < 5 * 60_000, 'passou do prazo');
    d.avancar(6 * DIA); await m.rodarTarefas(); assert.ok(ate(ana) < d.agora());
  }));
  test('silenciamento retirado pelo próprio Discord não volta', fim(async () => {
    const { d, g, ana, admin } = m; await m.ctx.punir(guild, ana.id, 'timeout', null, { duracao: 3 * HORA });
    await d.como(admin, 'PATCH', `/guilds/${g.id}/members/${ana.id}`, { communication_disabled_until: null });
    d.avancar(120_000); await m.rodarTarefas(); assert.equal(ate(ana), 0);
  }));
  test('queda do gateway: o que aconteceu enquanto isso é processado na volta', fim(async () => {
    const { d, g, admin, geral, ana } = m; await m.ctx.punir(guild, ana.id, 'quarentena', null, {}); await d.sairMembro(g, ana);
    const voltou = new Promise((ok) => m.bot.client.once('shardResume', ok)); d.derrubarConexao(4000);
    await d.entrarMembro(g, ana); await voltou; await d.quieto(100);
    assert.ok(!ve(m, ana, geral), 'a entrada durante a queda foi perdida');
    assert.ok(!(await d.usarComando(admin, geral, 'config')).falhou);
  }));
});
