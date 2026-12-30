// Os 12 comandos de dezembro: aprovar à mão, punidos, tranca com prazo, falar com a equipe, cargo em lote, salas, eventos, sorteios...
const { test, describe } = require('node:test'); const assert = require('node:assert/strict'); const { textoDe } = require('./discord-falso'); const { usar, limpo, dormir, HORA, DIA, MIN } = require('./apoio-e2e'); const { PermissionFlagsBits: P } = require('discord.js');
const calma = async (m, ms = 40) => { await m.d.quieto(); await dormir(ms); await m.d.quieto(); };
const fazCanal = async (m, nome, op = {}) => { const x = await m.d.como(m.admin, 'POST', `/guilds/${m.g.id}/channels`, { name: nome, type: 0, permission_overwrites: [], ...op }); await calma(m, 20); return m.g.channels.get(x.id); };
const fazCargo = async (m, nome, p = 0n) => { const x = await m.d.como(m.admin, 'POST', `/guilds/${m.g.id}/roles`, { name: nome, permissions: String(p) }); await calma(m, 20); return m.g.roles.get(x.id); };
const dar = async (m, u, ...ids) => { m.g.members.get(u.id).roles = ids; await m.gd().members.fetch({ user: u.id, force: true }); };
const verificacao = async (m, op = {}) => { const { d, admin, geral } = m; await d.clicar(admin, await d.usarComando(admin, geral, 'verificacao configurar', op), 'Aplicar'); await calma(m); return m.ctx.verif(m.g.id); };
const tarefas = async (m) => { await m.rodarTarefas(); await calma(m); };
const tem = (m, u, r) => m.g.members.get(u.id).roles.includes(r.id ?? r);
const ultima = (m, c, re) => m.d.msgsDe(c).filter((x) => re.test(textoDe(x))).at(-1);

describe('verificação', () => {
  test('aprovar à mão: só administrador, com motivo registrado; recusa quem não deve passar', usar({}, async (m) => {
    const { d, g, admin, mod, ana, geral } = m; await m.instalar(); const v = await verificacao(m, { acesso_limitado: true }); await dar(m, ana, v.limitadoId); await dar(m, mod, m.cargoMod.id, v.verificadoId); const op = { pessoa: ana, motivo: 'vi na câmera' };
    assert.match((await d.usarComando(mod, geral, 'verificacao aprovar', op, { forcar: true })).texto, /Só administradores/); assert.ok(!tem(m, ana, v.verificadoId));
    assert.match((await d.usarComando(admin, geral, 'verificacao aprovar', { pessoa: admin, motivo: 'eu' })).texto, /Outra pessoa/);
    const menor = m.pessoa('menor'); m.bot.db.run('INSERT OR REPLACE INTO recepcao_revisar VALUES (?, ?, ?)', g.id, menor.id, m.ctx.agora()); assert.match((await d.usarComando(admin, geral, 'verificacao aprovar', { pessoa: menor, motivo: 'x' })).texto, /menos de 18/); assert.ok(!tem(m, menor, v.verificadoId));
    const preso = m.pessoa('preso'); await d.usarComando(admin, geral, 'punir quarentena', { usuario: preso, motivo: 'x' }); assert.match((await d.usarComando(admin, geral, 'verificacao aprovar', { pessoa: preso, motivo: 'x' })).texto, /quarentena/);
    assert.match((await d.usarComando(admin, geral, 'verificacao aprovar', op)).texto, /aprovado/); await calma(m); assert.ok(tem(m, ana, v.verificadoId) && !tem(m, ana, v.limitadoId)); assert.match((await m.logs()).join(), /aprovada à mão[^]*vi na câmera/); assert.match((await d.usarComando(mod, geral, 'verificacao status')).texto, /vi na câmera/); assert.match((await d.usarComando(admin, geral, 'verificacao aprovar', op)).texto, /já está/);
    assert.match((await d.usarComando(mod, geral, 'verificacao reverificar', { membro: ana })).texto, /de novo/); assert.ok(!tem(m, ana, v.verificadoId)); await dar(m, admin, ...g.members.get(admin.id).roles, v.verificadoId); assert.match((await d.usarComando(mod, geral, 'verificacao reverificar', { membro: admin })).texto, /igual ou maior/); assert.ok(tem(m, admin, v.verificadoId));
    for (const s of ['configurar', 'remover']) assert.match((await d.usarComando(mod, geral, `verificacao ${s}`, {}, { forcar: true })).texto, /Só administradores/); limpo(m);
  }));
});

describe('moderação', () => {
  test('/punidos mostra os três tipos, inclusive o silenciamento feito na mão, e some quem cumpriu', usar({}, async (m) => {
    const { d, admin, mod, geral, g } = m; await m.instalar(); const [a, b, c, n] = ['a', 'b', 'c', 'n'].map((x) => m.pessoa(x)); await d.usarComando(admin, geral, 'punir silenciar', { usuario: a, motivo: 'spam', duracao: '1h' }); await d.usarComando(admin, geral, 'punir banir', { usuario: b, motivo: 'golpe', duracao: '2d' }); await d.usarComando(admin, geral, 'punir quarentena', { usuario: c, motivo: 'olhar' }); await m.gd().members.fetch(n.id); await d.como(admin, 'PATCH', `/guilds/${g.id}/members/${n.id}`, { communication_disabled_until: new Date(m.ctx.agora() + HORA).toISOString() }); await calma(m);
    const r = (await d.usarComando(mod, geral, 'punidos')).texto; assert.match(r, /agora: 4/); for (const u of [a, b, c, n]) assert.ok(r.includes(u.id)); assert.match(r, /golpe/); d.avancar(3 * DIA); await tarefas(m); assert.match((await d.usarComando(mod, geral, 'punidos')).texto, /agora: 1/);
    for (let k = 0; k < 14; k++) await d.usarComando(admin, geral, 'punir quarentena', { usuario: m.pessoa(`q${k}`), motivo: 'x' }); const t = await d.usarComando(mod, geral, 'punidos'); assert.match(t.texto, /1 de 2/); assert.match((await d.clicar(mod, t, '▶')).texto, /2 de 2/); limpo(m);
  }));
  test('/trancar com prazo reabre sozinho depois de reiniciar; lista e troca de prazo', usar({}, async (m) => {
    const { d, admin, mod, geral, canais, ana } = m; await m.instalar(); const [a, b] = canais; assert.match((await d.usarComando(admin, geral, 'trancar canal', { canal: a, motivo: 'briga', duracao: '30m' })).texto, /Reabre sozinho/); await d.usarComando(admin, geral, 'trancar canal', { canal: b, motivo: 'aviso' }); const pode = (c) => m.ve(ana, c, 'SendMessages'); assert.ok(!pode(a) && !pode(b));
    const l = (await d.usarComando(mod, geral, 'trancar lista')).texto; assert.match(l, /trancados: 2/); assert.match(l, /briga/); assert.match(l, /sem prazo/); await d.usarComando(admin, geral, 'trancar canal', { canal: a, motivo: 'briga', duracao: '2h' }); d.avancar(HORA); await tarefas(m); assert.ok(!pode(a), 'usou o prazo velho'); await m.reiniciar(); d.avancar(2 * HORA); await tarefas(m); assert.ok(pode(a), 'não reabriu'); assert.ok(!pode(b)); assert.match((await m.logs()).join(), /Fim do prazo/);
    assert.match((await d.usarComando(admin, geral, 'trancar canal', { canal: a, motivo: 'x', duracao: 'banana' })).texto, /[Dd]uração/); assert.ok(pode(a)); await d.usarComando(admin, geral, 'destrancar canal', { canal: b });
    await d.clicar(admin, await d.usarComando(admin, geral, 'trancar servidor', { motivo: 'x', duracao: '10m' }), 'Trancar tudo'); await calma(m); assert.ok(!pode(a)); d.avancar(11 * MIN); await tarefas(m); assert.ok(pode(a) && pode(b)); limpo(m);
  }));
  test('banco antigo, sem a coluna do prazo, é atualizado ao ligar', usar({}, async (m) => {
    const { d, admin, geral, canais, ana } = m; m.bot.db.exec('ALTER TABLE moderacao_trancas DROP COLUMN ate'); await m.reiniciar(); await d.usarComando(admin, geral, 'trancar canal', { canal: canais[0], motivo: 'x', duracao: '10m' }); assert.ok(!m.ve(ana, canais[0], 'SendMessages')); d.avancar(HORA); await tarefas(m); assert.ok(m.ve(ana, canais[0], 'SendMessages')); limpo(m);
  }));
});

describe('cargo em várias pessoas', () => {
  test('escolhidas, com um cargo e todos; pula quarentena e quem está acima; confere o poder do autor', usar({}, async (m) => {
    const { d, g, admin, mod, dono, ana, geral } = m; await m.instalar(); const r = await fazCargo(m, 'Evento'); const base = await fazCargo(m, 'Base'); const [a, b, q] = ['a', 'b', 'q'].map((x) => m.pessoa(x)); for (const u of [a, b, q]) await dar(m, u, base.id); await d.usarComando(admin, geral, 'punir quarentena', { usuario: q, motivo: 'x' });
    const t = await d.usarComando(admin, geral, 'cargo varios', { cargo: r, acao: 'dar' }); const p = await d.escolher(admin, t, 'cg:vp', [ana.id, dono.id, q.id]); assert.match(p.texto, /1 pessoa/); assert.match(p.texto, /2 ficam de fora/); await d.clicar(admin, p, 'Dar'); await calma(m); assert.ok(tem(m, ana, r) && !tem(m, dono, r) && !tem(m, q, r));
    await d.clicar(admin, await d.usarComando(admin, geral, 'cargo varios', { cargo: r, acao: 'dar', com_cargo: base }), 'Dar'); await calma(m); assert.ok(tem(m, a, r) && tem(m, b, r) && !tem(m, q, r)); await d.clicar(admin, await d.usarComando(admin, geral, 'cargo varios', { cargo: r, acao: 'tirar', todos: true }), 'Tirar'); await calma(m); assert.ok(![a, b, ana].some((u) => tem(m, u, r))); assert.match((await m.logs()).join(), /várias pessoas/);
    const alto = g._cargoBot; assert.match((await d.usarComando(admin, geral, 'cargo varios', { cargo: alto, acao: 'dar' })).texto, /Não foi possível/); const outra = await d.usarComando(admin, geral, 'cargo varios', { cargo: r, acao: 'dar', com_cargo: base }); await d.clicar(mod, outra, 'Dar').catch(() => {}); await calma(m); assert.ok(!tem(m, a, r)); limpo(m);
  }));
});

describe('falar com a equipe', () => {
  test('pelo comando e pelo botão; avisa se o privado está fechado; recusa desligado', usar({ guild: { comunidade: true } }, async (m) => {
    const { d, g, admin, ana, mod, geral } = m; await m.instalar(); m.cfg('geral', { cargosStaff: [m.cargoMod.id] }); await d.clicar(admin, await d.usarComando(admin, geral, 'instalar'), 'Instalar'); await calma(m); const topico = (u) => g.channels.get(m.bot.db.get('SELECT topico FROM atendimento_conversas WHERE guild = ? AND usuario = ?', g.id, u.id)?.topico);
    const r = await d.enviarModal(ana, await d.usarComando(ana, geral, 'falar-com-equipe'), { texto: 'estão me ameaçando' }); assert.match(r.texto, /recebeu/); await calma(m); const t = topico(ana); assert.match(d.msgsDe(t).map(textoDe).join(), /me ameaçando/); await d.enviarMensagem(admin, t, 'estamos vendo'); assert.match(textoDe(d.caixaDeEntrada(ana).at(-1)), /estamos vendo/); await d.enviarDM(ana, 'obrigada'); assert.match(d.msgsDe(t).map(textoDe).join(), /obrigada/);
    const c = await fazCanal(m, 'suporte'); assert.match((await d.usarComando(mod, c, 'atendimento painel', {}, { forcar: true })).texto, /administradores/); await d.usarComando(admin, c, 'atendimento painel'); const beto = m.pessoa('beto'); beto._dmFechada = true; const x = await d.enviarModal(beto, await d.clicar(beto, ultima(m, c, /Precisa da equipe/), 'Falar com a equipe'), { texto: 'oi' }); assert.match(x.texto, /privado está fechado/); await calma(m); assert.match(d.msgsDe(topico(beto)).map(textoDe).join(), /oi/);
    m.cfg('atendimento', { ativo: false }); assert.match((await d.enviarModal(ana, await d.usarComando(ana, geral, 'falar-com-equipe'), { texto: 'x' })).texto, /não está ligado/); limpo(m, { api: [50007, 50278] });
  }));
});

describe('salas temporárias', () => {
  const montarSala = async (m) => { const { d, g, admin, geral } = m; m.bot.mods.mapa.get('salas').espera.ms = 0; await d.usarComando(admin, geral, 'sala configurar'); await calma(m); return g.channels.get(m.cfg('salas').canal); };
  const dela = (m, u) => m.g.channels.get(m.bot.db.get('SELECT canal FROM salas WHERE dono = ?', u.id)?.canal);
  test('cria, tranca, libera, tira, passa adiante e some; membro comum não muda a sala dos outros', usar({}, async (m) => {
    const { d, g, ana, geral, mod } = m; await m.instalar(); const porta = await montarSala(m); const beto = m.pessoa('beto'); const caio = m.pessoa('caio'); await d.entrarVoz(g, ana, porta); await calma(m, 80); const s = dela(m, ana); assert.ok(s, 'não criou'); assert.equal(m.gd().members.cache.get(ana.id).voice.channelId, s.id); const pn = ultima(m, s, /Sua sala/); assert.ok(pn);
    assert.match((await d.clicar(caio, pn, 'Trancar')).texto, /Só/); await d.clicar(ana, pn, 'Trancar'); await calma(m); assert.ok(!m.ve(beto, s, 'Connect')); assert.ok(m.ve(ana, s, 'Connect')); await d.escolher(ana, ultima(m, s, /Sua sala/), 'sa:entra', [beto.id]); await calma(m); assert.ok(m.ve(beto, s, 'Connect')); await d.entrarVoz(g, beto, s); await calma(m);
    await d.enviarModal(ana, await d.clicar(ana, pn, 'Mudar nome'), { v: 'cantinho' }); await calma(m); assert.equal(s.name, 'cantinho'); await d.enviarModal(ana, await d.clicar(ana, pn, 'Limite de pessoas'), { v: '5' }); await calma(m); assert.equal(s.user_limit, 5); await d.escolher(ana, pn, 'sa:sai', [beto.id]); await calma(m, 60); assert.ok(!m.ve(beto, s, 'Connect')); assert.ok(!m.gd().members.cache.get(beto.id).voice.channelId, 'não saiu da call');
    await d.clicar(ana, ultima(m, s, /Sua sala/), 'Abrir'); await calma(m); await d.entrarVoz(g, caio, s); await calma(m); await d.sairVoz(g, ana); await calma(m); assert.equal(dela(m, caio)?.id, s.id); assert.match((await d.usarComando(ana, geral, 'sala ajustar')).texto, /Entre na sua sala/); assert.match((await d.usarComando(caio, geral, 'sala ajustar')).texto, /Quem manda/); await d.sairVoz(g, caio); await calma(m, 60); assert.ok(!g.channels.has(s.id), 'não sumiu'); assert.equal(m.bot.db.all('SELECT * FROM salas').length, 0); assert.ok(g.channels.has(porta.id)); assert.ok(mod); limpo(m);
  }));
  test('a sala herda a verificação, não entra no backup e some depois de reiniciar vazia', usar({}, async (m) => {
    const { d, g, admin, ana, geral } = m; await m.instalar(); const porta = await montarSala(m); const v = await verificacao(m); const dentro = m.pessoa('dentro'); await dar(m, dentro, v.verificadoId); assert.ok(!m.ve(ana, porta)); await d.entrarVoz(g, dentro, porta); await calma(m, 80); const s = dela(m, dentro); assert.ok(s); assert.ok(!m.ve(ana, s), 'não verificado vê a sala'); await d.clicar(dentro, ultima(m, s, /Sua sala/), 'Trancar'); await calma(m); const outro = m.pessoa('outro'); await dar(m, outro, v.verificadoId); assert.ok(m.ve(outro, s) && !m.ve(outro, s, 'Connect'));
    await d.usarComando(admin, geral, 'backup criar', { nome: 'x' }); const { capturar } = require('../modulos/backup'); if (capturar) assert.ok(!JSON.stringify(capturar(m.gd())).includes(s.id)); await m.bot.parar(); await d.sairVoz(g, dentro); await m.ligarBot(); await calma(m, 80); assert.ok(!g.channels.has(s.id), 'sala vazia sobrou'); limpo(m);
  }));
  test('quarentena, pânico, desligado e limite de salas não abrem sala', usar({}, async (m) => {
    const { d, g, ana, admin, geral } = m; await m.instalar(); const porta = await montarSala(m); m.cfg('salas', { maximo: 1 }); await d.entrarVoz(g, ana, porta); await calma(m, 60); const b = m.pessoa('b'); await d.entrarVoz(g, b, porta); await calma(m, 60); assert.ok(!dela(m, b)); assert.ok(!m.gd().members.cache.get(b.id).voice.channelId); m.cfg('salas', { maximo: 20 }); await d.usarComando(admin, geral, 'panico ligar'); await d.entrarVoz(g, b, porta).catch(() => {}); await calma(m, 60); assert.ok(!dela(m, b)); await d.usarComando(admin, geral, 'panico desligar'); await d.usarComando(admin, geral, 'sala desligar'); await d.entrarVoz(g, b, porta); await calma(m, 60); assert.ok(!dela(m, b)); limpo(m);
  }));
});

describe('servidor montado', () => {
  for (const versao of ['completa', 'light']) test(`estilo Interação ${versao}: a call de criar salas já funciona, e eventos e sorteios já têm cargo`, usar({ guild: { comunidade: true } }, async (m) => {
    const { d, g, admin, geral } = m; m.bot.mods.mapa.get('salas').espera.ms = 0; const r = await d.usarComando(admin, geral, 'montar-servidor criar', versao === 'light' ? { versao } : {}); await d.escolher(admin, r, 'mt:estilo', 'interacao'); await d.clicar(admin, r, 'Montar tudo'); await calma(m, 100); const porta = g.channels.get(m.cfg('salas').canal); assert.match(porta?.name ?? '', /Criar sala/);
    const u = m.pessoa('u'); const v = m.ctx.verif(g.id)?.verificadoId; if (v) await dar(m, u, v); await d.entrarVoz(g, u, porta); await calma(m, 100); const id = m.bot.db.get('SELECT canal FROM salas WHERE dono = ?', u.id)?.canal; assert.ok(id, 'não abriu'); await d.usarComando(admin, geral, 'servidor analisar'); await d.sairVoz(g, u); await calma(m, 60); assert.ok(!g.channels.has(id));
    if (versao === 'completa') for (const x of ['eventos', 'sorteios']) assert.ok(g.roles.has(m.cfg(x).cargo), x); limpo(m);
  }));
});

describe('eventos', () => {
  test('presença, vagas, lembrete, início e fim, uma vez cada, mesmo reiniciando', usar({}, async (m) => {
    const { d, g, mod, ana, geral, voz } = m; await m.instalar(); const c = await fazCanal(m, 'agenda'); const avisa = await fazCargo(m, 'Eventos'); m.cfg('eventos', { cargo: avisa.id }); const b = m.pessoa('b'); const e3 = m.pessoa('c3'); assert.match((await d.usarComando(ana, geral, 'evento criar', { titulo: 'x', quando: '3h' })).texto, /Só a equipe/);
    assert.match((await d.usarComando(mod, geral, 'evento criar', { titulo: 'Noite de Gartic', quando: '3h', canal: c, vagas: 2, local: voz, avisar: true })).texto, /marcado/); await calma(m); const x = ultima(m, c, /Gartic/); const bot0 = structuredClone(x.components[0].components[0]); assert.deepEqual(x._pingou.roles, [avisa.id]); assert.ok(!g.roles.get(avisa.id).mentionable); await d.clicar(ana, x, 'Vou'); await d.clicar(b, x, 'Vou'); assert.match(textoDe(ultima(m, c, /Quando/)), /2\/2/); assert.match((await d.forjar(e3, x, bot0)).texto, /Lotou/); await d.clicar(b, x, 'Talvez'); assert.match(textoDe(ultima(m, c, /Quando/)), /1\/2[^]*Talvez \(1\)/);
    const avisos = () => d.msgsDe(c).filter((y) => y._pingou.users.includes(ana.id)).length; d.avancar(2 * HORA + 50 * MIN); await tarefas(m); await tarefas(m); assert.equal(avisos(), 1); await m.reiniciar(); await tarefas(m); assert.equal(avisos(), 1); d.avancar(11 * MIN); await tarefas(m); await tarefas(m); assert.equal(avisos(), 2); d.avancar(3 * HORA); await tarefas(m); assert.equal(avisos(), 2); assert.match(textoDe(ultima(m, c, /Quando/)), /Já aconteceu/); assert.match((await d.forjar(ana, x, bot0)).texto, /acabou/);
    await d.usarComando(mod, geral, 'evento criar', { titulo: 'Outro', quando: '5h', canal: c }); await calma(m); await d.clicar(ana, ultima(m, c, /Outro/), 'Vou'); await d.usarComando(mod, geral, 'evento cancelar', { numero: 2 }); await calma(m); assert.equal(avisos(), 3); d.avancar(6 * HORA); await tarefas(m); assert.equal(avisos(), 3); limpo(m);
  }));
});

describe('sorteios', () => {
  test('participa e sai, exige cargo, sorteia no prazo, refaz sem repetir; quem saiu não ganha', usar({}, async (m) => {
    const { d, g, mod, ana, geral } = m; await m.instalar(); const c = await fazCanal(m, 'sorteios'); const r = await fazCargo(m, 'Sub'); const b = m.pessoa('b'); const e3 = m.pessoa('c3'); for (const u of [ana, b, e3]) await dar(m, u, r.id); const fora = m.pessoa('fora'); await d.usarComando(mod, geral, 'sorteio criar', { premio: 'Nitro', duracao: '1h', cargo: r, canal: c }); await calma(m); const x = ultima(m, c, /Nitro/);
    assert.match((await d.clicar(fora, x, 'Participar')).texto, /é só para quem tem/); for (const u of [ana, b, e3]) await d.clicar(u, x, 'Participar'); assert.equal(m.bot.db.all('SELECT * FROM sorteios_gente').length, 3); await d.sairMembro(g, e3); await m.reiniciar(); d.avancar(61 * MIN); await tarefas(m); await tarefas(m); const s = () => JSON.parse(m.bot.db.get('SELECT saiu FROM sorteios').saiu); assert.equal(s().length, 1); assert.ok([ana.id, b.id].includes(s()[0])); assert.equal(d.msgsDe(c).filter((y) => /Parabéns/.test(textoDe(y))).length, 1);
    const quem = s()[0] === ana.id ? ana : b; assert.match((await d.usarComando(mod, geral, 'sorteio refazer', { numero: 1, no_lugar_de: quem })).texto, /Saiu/); assert.equal(new Set(s()).size, 2); assert.match((await d.usarComando(mod, geral, 'sorteio refazer', { numero: 1 })).texto, /Não sobrou/); limpo(m);
  }));
});

describe('o resto', () => {
  test('editar resposta automática muda só o que foi pedido e recusa repetida', usar({}, async (m) => {
    const { d, admin, ana, geral } = m; await m.instalar(); await d.usarComando(admin, geral, 'resposta-automatica criar', { quando: 'ip', responder: 'velho' }); await d.usarComando(admin, geral, 'resposta-automatica criar', { quando: 'regras', responder: 'leia' }); const id = m.bot.db.get("SELECT id FROM automacao_respostas WHERE gatilho = 'ip'").id;
    assert.match((await d.usarComando(admin, geral, 'resposta-automatica editar', { numero: id, responder: 'novo endereço' })).texto, /mudada/); await d.enviarMensagem(ana, geral, 'ip'); await calma(m); assert.ok(ultima(m, geral, /novo endereço/)); assert.match((await d.usarComando(admin, geral, 'resposta-automatica editar', { numero: id, quando: 'regras' })).texto, /Já existe/); assert.match((await d.usarComando(admin, geral, 'resposta-automatica editar', { numero: id })).texto, /Nada mudou/); assert.match((await d.usarComando(admin, geral, 'resposta-automatica editar', { numero: 999 })).texto, /Não achei/); limpo(m);
  }));
  test('/servidor voltar deixa escolher uma mudança antiga sem mexer na mais nova', usar({}, async (m) => {
    const { d, admin, geral, ana } = m; const x = await fazCargo(m, 'X'); const a = await fazCanal(m, 'um'); const b = await fazCanal(m, 'dois'); for (const c of [a, b]) { const r = await d.usarComando(admin, geral, 'canal acesso', { canal: c }); await d.escolher(admin, r, 'ar:vc', [x.id]); await d.clicar(admin, r, 'Aplicar'); await calma(m); } assert.ok(!m.ve(ana, a) && !m.ve(ana, b));
    const h = m.bot.db.all('SELECT id FROM arrumar_historico ORDER BY id'); const r = await d.usarComando(admin, geral, 'servidor voltar'); await d.clicar(admin, await d.escolher(admin, r, 'ar:qual', String(h[0].id)), 'Voltar'); await calma(m); assert.ok(m.ve(ana, a), 'não voltou a antiga'); assert.ok(!m.ve(ana, b), 'mexeu na nova'); limpo(m);
  }));
  test('/minhas-tags liga e desliga uma tag', usar({}, async (m) => {
    const { d, g, admin, ana, geral } = m; await d.usarComando(admin, geral, 'chamadas criar', { nome: 'Xadrez', tipo: 'jogo' }); await calma(m); const r = [...g.roles.values()].find((x) => x.name === 'Xadrez'); const t = await d.usarComando(ana, geral, 'minhas-tags'); const menu = t.mensagem.components.flatMap((x) => x.components).find((x) => x.options?.some((o) => o.value === r.id || o.label.includes('Xadrez'))); assert.ok(menu, t.texto); await d.escolher(ana, t, menu.custom_id, [menu.options.find((o) => o.label.includes('Xadrez')).value]); await calma(m); assert.ok(tem(m, ana, r)); limpo(m);
  }));
});
