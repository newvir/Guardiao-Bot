// Categorias de comandos, boas-vindas, aniversários e o cartão em PNG.
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const K = require('../nucleo/cartao'); const { Quadro } = require('../nucleo/grafico'); const A = require('../modulos/aniversarios'); const { diaDe } = require('../nucleo/contagem');
const { MIN, HORA, DIA, usar, limpo, dormir } = require('./apoio-e2e');

const png = (l = 40, a = 30) => { const q = new Quadro(l, a); q.ret(0, 0, l, a, [200, 30, 60]); return q.png(); };
test('PNG: lê todos os filtros e tipos; recusa lixo', () => {
  const crc = (t, d) => { const b = Buffer.alloc(d.length + 12); b.writeUInt32BE(d.length); b.write(t, 4, 'latin1'); d.copy(b, 8); return b; };
  for (const [tipo, n] of [[0, 1], [2, 3], [4, 2], [6, 4]]) {
    const l = 7; const a = 5; const px = Buffer.from(Array.from({ length: l * a * n }, (_, k) => (k * 37) % 256)); const bruto = Buffer.alloc((l * n + 1) * a);
    for (let y = 0; y < a; y++) { bruto[y * (l * n + 1)] = y; for (let i = 0; i < l * n; i++) { const v = (yy, ii) => (yy < 0 || ii < 0 ? 0 : px[yy * l * n + ii]); const e = v(y, i - n); const c = v(y - 1, i); const d = i < n ? 0 : v(y - 1, i - n); const p = e + c - d; const pa = [e, c, d].map((q) => Math.abs(p - q)); const pred = [0, e, c, (e + c) >> 1, pa[0] <= pa[1] && pa[0] <= pa[2] ? e : pa[1] <= pa[2] ? c : d][y]; bruto[y * (l * n + 1) + 1 + i] = (px[y * l * n + i] - pred) & 255; } }
    const h = Buffer.alloc(13); h.writeUInt32BE(l); h.writeUInt32BE(a, 4); h[8] = 8; h[9] = tipo; const r = K.lerPng(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), crc('IHDR', h), crc('IDAT', zlib.deflateSync(bruto)), crc('IEND', Buffer.alloc(0))]));
    for (let k = 0; k < l * a; k++) assert.equal(r.p[k * 4], px[k * n]);
  }
  for (const x of [Buffer.from('nada'), Buffer.alloc(100), png().subarray(0, 60)]) assert.throws(() => K.lerPng(x)); assert.equal(K.lerPng(K.desenharCartao({ titulo: 'x', nome: 'y', linha: 'z', cor: [1, 2, 3], avatar: Buffer.from('ruim'), fundo: Buffer.from('ruim') })).l, 1000);
});
test('nome no cartão', () => { for (const [n, u, r] of [['Rafa 🔥', 'rafa', 'Rafa'], ['𝓡𝓪𝓯𝓪', 'x', 'Rafa'], ['たろう', 'taro_1', 'taro_1'], ['João', 'j', 'João'], ['', 'ana', 'ana'], ['✨✨', 'bia', 'bia']]) assert.equal(K.nomeLegivel(n, u), r); });
test('datas de aniversário', () => {
  assert.deepEqual(A.lerData('25/08'), { dia: 25, mes: 8 }); for (const x of ['31/02', '30/2', '0/1', '1/13', 'abc', '']) assert.throws(() => A.lerData(x)); assert.deepEqual(A.lerData('29-2'), { dia: 29, mes: 2 });
  assert.equal(A.proximo(diaDe(2026, 11, 23), { dia: 1, mes: 1 }), diaDe(2027, 0, 1)); assert.equal(A.proximo(diaDe(2027, 0, 5), { dia: 29, mes: 2 }), diaDe(2027, 1, 28)); assert.equal(A.proximo(diaDe(2028, 0, 5), { dia: 29, mes: 2 }), diaDe(2028, 1, 29));
});

describe('categorias', () => {
  test('esconder tira do Discord, ligar devolve, reiniciar não registra de novo', usar({}, async (m) => {
    const { d, g, admin, ana, mod, geral } = m; const lista = () => [...d.comandos.get(g.id).values()].map((c) => c.name); assert.deepEqual([...d.comandos.get('global').values()].map((c) => c.name).sort(), ['ajuda', 'config', 'instalar', 'modulos', 'privacidade']); assert.ok(lista().includes('ranking') && lista().includes('cargo-atividade') && lista().includes('aniversario') && lista().includes('boas-vindas'));
    m.cfg('aniversarios', { ativo: false }); m.cfg('boasvindas', { ativo: false }); await dormir(1700); await d.quieto(); assert.ok(!lista().includes('aniversario'));
    const r = await d.usarComando(admin, geral, 'modulos'); const e = await d.escolher(admin, r, 'cfg:cats', ['estatisticas', 'cargos', 'aniversarios', 'boasvindas', 'moderacao']); assert.match(e.texto, /➡️ \*\*Aniversários/); assert.ok(lista().includes('cargo-atividade') && lista().includes('aniversario') && lista().includes('boas-vindas') && !lista().includes('decorar') && !lista().includes('antinuke'));
    await d.clicar(admin, r, 'cfg:preset:dia'); assert.ok(lista().includes('antinuke') && lista().includes('aniversario') && !lista().includes('backup')); await d.clicar(admin, r, 'cfg:preset:tudo'); assert.ok(lista().includes('backup')); const n = () => d.requisicoes.filter((x) => x.metodo === 'PUT' && x.rota.includes(`/guilds/${g.id}/commands`)).length; const a = n(); await m.reiniciar(); assert.equal(n(), a);
    m.cfg('estatisticas', { ativo: false }); await dormir(1700); await d.quieto(); assert.ok(!lista().includes('ranking') && !lista().includes('cargo-atividade'), '/config também muda a lista'); m.cfg('geral', { escondidas: ['visual'] }); assert.match((await d.usarComando(ana, geral, 'tag', { texto: 'oi' })).texto, /desligada aqui/);
    const aj = await d.usarComando(ana, geral, 'ajuda'); assert.match(aj.texto, /<\/aniversario cadastrar:\d+>/); assert.doesNotMatch(aj.texto, /punir|modulos/); assert.match((await d.forjar(ana, r.mensagem, { type: 3, custom_id: 'cfg:cats', values: [] })).texto, /Só administradores/); void mod; limpo(m);
  }));
});

const ligar = (m, id) => { m.ctx.ligarCategoria(m.g.id, id, true); return m.ctx.sincronizarComandos(m.gd()); };
describe('boas-vindas', () => {
  test('painel, entrada, saída, DM, fundo, banido e invasão', usar({}, async (m) => {
    const { d, g, admin, ana, geral, canais } = m; m.bot.mods.mapa.get('boasvindas').espera.ms = 60; await ligar(m, 'boasvindas'); const r = await d.usarComando(admin, geral, 'boas-vindas'); await d.escolher(admin, r, 'bv:entrada', canais[0]); await d.escolher(admin, r, 'bv:saida', canais[1]);
    await d.enviarModal(admin, await d.clicar(admin, r, 'bv:txt:textoDM'), { v: 'Oi {nome}, leia as regras.' }); await d.enviarModal(admin, await d.clicar(admin, r, 'bv:txt:textoEntrada'), { v: 'Chegou {pessoa} no {servidor}, já somos {membros}' });
    for (const x of ['bv:ver:entrada', 'bv:ver:saida']) { const v = await d.clicar(admin, r, x); assert.ok(v.efemera); assert.equal(v.mensagem.attachments.length, 1); }
    const nova = d.criarUsuario({ nome: 'nova_pessoa' }); await d.entrarMembro(g, nova); await dormir(400); await d.quieto(); const e = d.msgsDe(canais[0]); assert.equal(e.length, 1); assert.match(e[0].content, new RegExp(`Chegou <@${nova.id}> no Servidor de Teste, já somos \\d+`)); assert.equal(e[0].attachments[0].filename, 'entrada.png'); assert.match(JSON.stringify(d.caixaDeEntrada(nova)), /nova.*pessoa, leia/);
    await d.sairMembro(g, nova); await dormir(400); await d.quieto(); assert.equal(d.msgsDe(canais[1]).length, 1); const ruim = d.criarUsuario({ nome: 'ruim' }); await d.entrarMembro(g, ruim); await dormir(300); await m.ctx.punir(m.gd(), ruim.id, 'ban', m.gd().members.cache.get(admin.id), { motivo: 'x' }); await dormir(400); await d.quieto(); assert.equal(d.msgsDe(canais[1]).length, 1, 'despediu de banido');
    d.avancar(MIN); const antes = d.msgsDe(canais[0]).length; for (let k = 0; k < 15; k++) await d.entrarMembro(g, d.criarUsuario({ nome: `r${k}` }), { esperar: false }); await dormir(900); await d.quieto(); assert.ok(d.msgsDe(canais[0]).length - antes <= 6);
    await d.clicar(admin, r, 'bv:img'); d.avancar(MIN); await d.entrarMembro(g, d.criarUsuario({ nome: 'semfoto' })); await dormir(300); await d.quieto(); assert.equal(d.msgsDe(canais[0]).at(-1).attachments.length, 0); assert.match((await d.forjar(ana, r.mensagem, { type: 2, custom_id: 'bv:img' })).texto, /Só administradores/); limpo(m);
  }));
});
describe('aniversários', () => {
  test('cadastro, botão, parabéns uma vez, cargo por um dia, desligar', usar({ antes: (d, g) => ({ festa: d.criarCargo(g, { nome: 'Aniversariante' }) }) }, async (m) => {
    const { d, g, admin, ana, mod, geral, canais, festa } = m; m.cfg('geral', { imagens: false }); m.cfg('aniversarios', { ativo: false }); await m.ctx.sincronizarComandos(m.gd()); await assert.rejects(d.usarComando(ana, geral, 'aniversario lista')); await ligar(m, 'aniversarios'); m.cfg('aniversarios', { canal: canais[0].id, cargo: festa.id, hora: 0 });
    const alvo = new Date(d.agora() - 3 * HORA + 3 * DIA); const dia = alvo.getUTCDate(); const mes = alvo.getUTCMonth() + 1; assert.match((await d.usarComando(ana, geral, 'aniversario cadastrar', { dia, mes })).texto, /faltam 3 dias/); assert.match((await d.usarComando(ana, geral, 'aniversario cadastrar', { dia: 31, mes: 2 })).texto, /não existe/);
    await d.usarComando(admin, geral, 'aniversario painel'); const p = d.msgsDe(geral).at(-1); await d.enviarModal(mod, await d.clicar(mod, p, 'nv:abrir'), { d: `${dia}/${mes}` }); assert.match((await d.usarComando(ana, geral, 'aniversario lista')).texto, /· ana \(|· mod \(/); assert.match((await d.usarComando(ana, geral, 'aniversario remover', { pessoa: mod })).texto, /Só administradores/);
    const tem = (u) => g.members.get(u.id).roles.includes(festa.id); await m.rodarTarefas(); assert.equal(d.msgsDe(canais[0]).length, 0); d.avancar(3 * DIA); await m.rodarTarefas(); await m.rodarTarefas(); const l = d.msgsDe(canais[0]); assert.equal(l.length, 1); assert.match(l[0].content, new RegExp(`<@${ana.id}> e <@${mod.id}>|<@${mod.id}> e <@${ana.id}>`)); assert.equal(l[0].attachments.length, 2); assert.ok(tem(ana) && tem(mod));
    const outra = new Date(d.agora() + 40 * DIA); assert.match((await d.usarComando(ana, geral, 'aniversario cadastrar', { dia: outra.getUTCDate(), mes: outra.getUTCMonth() + 1 })).texto, /já recebeu parabéns/); await d.usarComando(ana, geral, 'aniversario remover'); assert.match((await d.usarComando(ana, geral, 'aniversario cadastrar', { dia: outra.getUTCDate(), mes: outra.getUTCMonth() + 1 })).texto, /já recebeu parabéns/); await m.reiniciar(); m.ctx.ligarCategoria(g.id, 'aniversarios', false); d.avancar(DIA); await m.rodarTarefas(); assert.ok(!tem(ana) && !tem(mod)); assert.equal(d.msgsDe(canais[0]).length, 1); limpo(m);
  }));
  test('trocar a data: 24 horas livres, prazo, sem ganhar parabéns duas vezes, avisos da equipe', usar({}, async (m) => {
    const { d, admin, ana, mod, geral, canais } = m; const [festa, avisos] = canais; m.cfg('aniversarios', { hora: 0 }); assert.match((await d.usarComando(ana, geral, 'aniversario canais', { avisos: geral })).texto, /Só administradores/); assert.match((await d.usarComando(admin, geral, 'aniversario canais', { parabens: festa, avisos })).texto, /Salvo/);
    const em = (n) => { const x = new Date(d.agora() - 3 * HORA + n * DIA); return { dia: x.getUTCDate(), mes: x.getUTCMonth() + 1 }; }; const cad = async (u, x, o) => (await d.usarComando(u, geral, 'aniversario cadastrar', { ...x, ...o })).texto; const doAviso = async () => { await d.quieto(); return d.msgsDe(avisos).map((x) => x.embeds[0].title); };
    await cad(ana, em(60)); await cad(ana, em(60)); assert.deepEqual(await doAviso(), ['Aniversário cadastrado'], 'repetir a mesma data não avisa'); assert.match(await cad(ana, em(0)), /é hoje/); assert.match(d.msgsDe(avisos).at(-1).embeds[0].description, /Antes:[^]*Agora:/); await m.rodarTarefas(); assert.equal(d.msgsDe(festa).length, 1);
    d.avancar(20 * HORA); assert.match(await cad(ana, em(1)), /já recebeu parabéns/); await d.usarComando(ana, geral, 'aniversario remover'); assert.match(await cad(ana, em(1)), /já recebeu parabéns/); assert.deepEqual((await doAviso()).slice(-1), ['Aniversário apagado']);
    await cad(mod, em(100)); d.avancar(2 * DIA); assert.match(await cad(mod, em(5)), /já cadastrou uma data/); assert.match(await cad(admin, em(50), { pessoa: mod }), /Anotei/); assert.match(d.msgsDe(avisos).at(-1).embeds[0].description, new RegExp(`Por:.*${admin.id}`)); m.cfg('aniversarios', { prazoTroca: 7 }); d.avancar(8 * DIA); assert.match(await cad(mod, em(30)), /Anotado/); assert.equal(d.msgsDe(festa).length, 1); limpo(m);
  }));
});
