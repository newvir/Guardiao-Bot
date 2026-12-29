const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { MIN, HORA, DIA, dormir, usar, limpo } = require('./apoio-e2e');
const { textoDe } = require('./discord-falso');
const { lerQuando } = require('../nucleo/horario');
const { emojiPng } = require('../nucleo/emojis');
const { lerPng } = require('../nucleo/cartao');
const P = require('../nucleo/perfil-imagem');

const mod = (m, n) => m.bot.mods.mapa.get(n);
const preparar = async (m) => { await m.instalar(); m.cfg('antispam', { flood: 'desligado', golpe: 'desligado', distribuido: 'desligado' }); mod(m, 'automacao').espera.fixo = 40; mod(m, 'comunidade').espera.votos = 30; };
const doBot = (m, c) => m.d.msgsDe(c.id, (x) => x.author.id === m.d.bot.id);
const dims = (a) => [a.width, a.height];

test('horários escritos', () => {
  const tz = 'America/Sao_Paulo'; const ag = Date.parse('2026-12-25T15:20:00Z'); const ok = (t, iso) => assert.equal(lerQuando(tz, t, ag), iso && Date.parse(iso), t);
  ok('2h', '2026-12-25T17:20:00Z'); ok('em 30m', '2026-12-25T15:50:00Z'); ok('18:30', '2026-12-25T21:30:00Z'); ok('às 20h', '2026-12-25T23:00:00Z'); ok('às 9h', '2026-12-26T12:00:00Z'); ok('amanhã 9h', '2026-12-26T12:00:00Z'); ok('amanhã às 9h30', '2026-12-26T12:30:00Z');
  ok('25/12 10:00', '2027-12-25T13:00:00Z'); ok('01/01', '2027-01-01T12:00:00Z'); for (const t of ['31/02', '25/13', 'hoje 9h', '25:00', 'xis', '', null, '25/12/2020 10:00']) ok(t, null);
});

describe('imagem do perfil', () => {
  test('todo tema, com e sem dados, no tamanho certo; emoji vira figura', () => {
    for (const k of Object.keys(P.TEMAS)) { const im = lerPng(P.desenharPerfil({ nome: 'Ana', usuario: 'ana', visual: { tema: k } })); assert.deepEqual([im.l, im.a], [1000, 600]); }
    const longo = 'W'.repeat(80); P.desenharPerfil({ nome: longo, usuario: longo, frase: `${longo} ${longo} ${longo}`, visual: { tema: 'nada', moldura: '__proto__', cor: 'zz' }, cargos: Array(9).fill({ nome: longo, cor: [1, 2, 3], icone: Buffer.from('lixo') }), insignias: Array(20).fill(emojiPng('👑')), nivel: { n: 999999, atual: 5e9, proximo: 1e10 }, quadros: Array(9).fill({ titulo: longo, valor: longo, extra: longo }), dias: Array(14).fill(0) });
    for (const [l, k] of [[P.MOLDURAS, 'moldura'], [P.FOTOS, 'foto'], [P.EFEITOS, 'efeito'], [P.PAINEIS, 'painel'], [P.CENAS, 'cena'], [P.MASCOTES, 'mascote']]) for (const x of Object.keys(l)) { assert.ok(Object.keys(l).length <= 25, k); const { l: larg, a: alt } = lerPng(P.desenharPerfil({ nome: 'A', usuario: 'a', visual: { [k]: x } })); if (x.startsWith('arte-')) assert.ok(larg > 1000 && alt > 600, x); else assert.deepEqual([larg, alt], [1000, k === 'mascote' && x !== 'nenhuma' ? 850 : 600], x); }
    for (const k of Object.keys(P.ICONES)) assert.equal(lerPng(P.iconeArte(k)).l, 96, k); for (const k of ['__proto__', '../index', '', null]) assert.equal(P.iconeArte(k), null);
    for (const x of Object.values(P.PRONTAS)) assert.deepEqual(P.limparVisual(x.visual), { ...P.limparVisual({}), ...x.visual }, x.nome);
    for (const e of ['👑', '🛡️', '❤️', '🇧🇷', '👍🏽', '1️⃣', '👨‍👩‍👧']) assert.equal(lerPng(emojiPng(e)).l, 48, e); for (const e of ['a', '', '👑👑', null, '<:x:1>']) assert.equal(emojiPng(e), null);
  });
  test('ver, editar, frase barrada, fundo, equipe limpa', usar({}, async (m) => {
    await preparar(m); const { d, g, ana, admin, geral } = m; const mo = m.mod; m.cfg('antispam', { palavras: ['banana'] }); const azul = await d.como(admin, 'POST', `/guilds/${g.id}/roles`, { name: 'Azul', permissions: '0' }); await d.darCargoComo(admin, g, ana, azul); m.cfg('perfil', { liberdade: 'tudo' });
    let r = await d.usarComando(ana, geral, 'perfil ver'); assert.ok(!r.efemera); assert.equal(r.mensagem.attachments.length, 1);
    d.avancar(10_000); r = await d.usarComando(ana, geral, 'perfil editar'); assert.ok(r.efemera); const antes = r.mensagem.attachments[0].id;
    await d.escolher(ana, r, 'pf:aba', 'cores'); await d.escolher(ana, r, 'pf:v:tema', 'aurora'); await d.escolher(ana, r, 'pf:v:cor', 'ff8cc8'); await d.escolher(ana, r, 'pf:v:cena', 'mar'); await d.escolher(ana, r, 'pf:v:tema', 'aurora'); assert.match(r.texto, /cobre o fundo do tema/); await d.escolher(ana, r, 'pf:aba', 'moldura'); await d.escolher(ana, r, 'pf:v:mascote', 'gato'); await d.escolher(ana, r, 'pf:v:moldura', 'arte-ossos'); await d.escolher(ana, r, 'pf:v:moldura', 'neon'); await d.escolher(ana, r, 'pf:aba', 'conteudo'); await d.escolher(ana, r, 'pf:cargos', [azul.id]); await d.escolher(ana, r, 'pf:partes', ['nivel']); assert.equal(r.mensagem.attachments.length, 1); assert.notEqual(r.mensagem.attachments[0].id, antes);
    await d.enviarModal(ana, await d.clicar(ana, r, 'pf:frase'), { v: 'gosto de banana' }); assert.match(r.texto, /Não posso usar/); await d.enviarModal(ana, await d.clicar(ana, r, 'pf:frase'), { v: 'oi gente' });
    const l = () => m.bot.db.get('SELECT * FROM perfil_pessoas WHERE usuario = ?', ana.id); const v = JSON.parse(l().visual); assert.deepEqual([v.cena, v.mascote], ['mar', 'gato']); assert.deepEqual([v.tema, v.cor, v.moldura, l().frase, JSON.parse(l().cargos)], ['aurora', 'ff8cc8', 'neon', 'oi gente', [azul.id]]); assert.ok(JSON.parse(l().ocultos).includes('msgs'));
    d.avancar(10_000); const png = P.desenharPerfil({ nome: 'x', usuario: 'x' }); assert.match((await d.usarComando(ana, geral, 'perfil fundo', { imagem: { nome: 'f.png', dados: png, tipo: 'image/png' } })).texto, /desligada/);
    m.cfg('perfil', { fundoProprio: true }); d.avancar(10_000); assert.match((await d.usarComando(ana, geral, 'perfil fundo', { imagem: { nome: 'f.png', dados: png, tipo: 'image/png' } })).texto, /Imagem salva/); const arq = require('node:path').join(m.ctx.pasta, `perfil-${g.id}-${ana.id}.png`); assert.ok(require('node:fs').existsSync(arq));
    assert.match((await d.usarComando(ana, geral, 'perfil limpar', { pessoa: ana })).texto, /Só a equipe/); await d.usarComando(mo, geral, 'perfil limpar', { pessoa: ana }); assert.equal(l().frase, null); assert.ok(!require('node:fs').existsSync(arq));
    d.avancar(10_000); assert.equal((await d.usarComando(mo, geral, 'Ver perfil', {}, { alvo: ana })).mensagem.attachments.length, 1); await d.clicar(ana, r, 'pf:zerar'); assert.equal(l(), undefined); limpo(m);
  }));
  test('predefinições: dono cria, trava, libera; painel velho não fura a trava', usar({}, async (m) => {
    await preparar(m); const { d, g, admin, ana, geral } = m; const V = () => JSON.parse(m.bot.db.get('SELECT visual FROM perfil_pessoas WHERE usuario = ?', ana.id)?.visual ?? 'null'); const editar = async (u) => { d.avancar(10_000); return d.usarComando(u, geral, 'perfil editar'); }; const abas = (r) => { try { return d.achar(r, 'pf:aba').options.map((o) => o.value); } catch { return []; } };
    let r = await editar(ana); assert.deepEqual(abas(r), ['prontos', 'conteudo'], 'membro comum começa só com predefinições'); await d.escolher(ana, r, 'pf:pre:bot', 'neon'); assert.deepEqual(V(), { pre: 'neon' });
    const a = await editar(admin); assert.equal(abas(a).length, 5); await d.escolher(admin, a, 'pf:aba', 'cores'); await d.enviarModal(admin, await d.clicar(admin, a, 'pf:codigos'), { cor1: '#112233', cor2: 'zzz' }); assert.match(a.texto, /não é um código/); await d.enviarModal(admin, await d.clicar(admin, a, 'pf:codigos'), { cor1: '#112233', cor2: '445566', cor: '#ABCDEF' });
    assert.match((await d.usarComando(admin, geral, 'predefinicao salvar', { nome: 'Oficial' })).texto, /criada/); await d.usarComando(admin, geral, 'predefinicao salvar', { nome: 'oficial' }); const pres = m.bot.db.all('SELECT * FROM perfil_predefinicoes'); assert.equal(pres.length, 1); assert.deepEqual(['cor1', 'cor2', 'cor'].map((k) => JSON.parse(pres[0].visual)[k]), ['112233', '445566', 'abcdef']);
    m.cfg('perfil', { liberdade: 'tudo' }); r = await editar(ana); assert.equal(abas(r).length, 5); await d.escolher(ana, r, 'pf:aba', 'efeito'); await d.escolher(ana, r, 'pf:v:efeito', 'neve'); assert.equal(V().efeito, 'neve'); assert.equal(V().moldura, 'neon', 'mudar uma coisa perdeu o resto da predefinição');
    const velho = structuredClone(r.mensagem); await d.usarComando(admin, geral, 'predefinicao regras', { membros: 'padrao', padrao: 's1' }); const f = await d.forjar(ana, velho, { type: 3, custom_id: 'pf:v:efeito' }, { valores: ['chuva'] }); assert.match(f.texto, /não deixa mudar/); await d.forjar(ana, velho, { type: 3, custom_id: 'pf:pre' }, { valores: ['fogo'] }); assert.equal(V().efeito, 'neve', 'furou a trava');
    r = await editar(ana); assert.deepEqual(abas(r), []); assert.ok(d.achar(r, 'pf:partes')); await d.usarComando(admin, geral, 'predefinicao regras', { membros: 'prontos', so_do_servidor: true }); r = await editar(ana); assert.deepEqual(d.achar(r, 'pf:pre').options.map((o) => o.label), ['oficial']);
    assert.deepEqual((await d.autocompletar(admin, geral, 'predefinicao apagar', { nome: 'ofi' }, 'nome')).map((x) => x.value), ['s1']); await d.usarComando(admin, geral, 'predefinicao apagar', { nome: 's1' }); assert.equal((await editar(ana)).mensagem.attachments.length, 1); assert.match((await d.usarComando(ana, geral, 'predefinicao lista', {}, { forcar: true })).texto, /Só administradores/); void g; limpo(m);
  }));
  test('insígnia: emoji, imagem, modos, troca e remoção; só administrador', usar({}, async (m) => { m.cfg('geral', { imagens: false });
    await preparar(m); const { d, g, admin, ana, geral } = m; const vip = (await d.como(admin, 'POST', `/guilds/${g.id}/roles`, { name: 'VIP', permissions: '0' }));
    let r = await d.usarComando(admin, geral, 'insignia definir', { cargo: vip.id, emoji: '👑', nome: 'Realeza' }); assert.match(r.texto, /etiqueta e insígnia/); assert.equal(r.mensagem.attachments.length, 1);
    await d.usarComando(admin, geral, 'insignia definir', { cargo: vip.id, mostrar: 'insignia' }); const l = () => m.bot.db.get('SELECT * FROM perfil_insignias WHERE cargo = ?', vip.id); assert.deepEqual([l().modo, l().nome, l().origem], ['insignia', 'Realeza', '👑'], 'mudar uma coisa não pode apagar as outras');
    await d.usarComando(admin, geral, 'insignia definir', { cargo: vip.id, imagem: { nome: 'i.png', dados: emojiPng('🎨'), tipo: 'image/png' } }); assert.equal(l().origem, '🖼️'); await d.darCargoComo(admin, g, ana, vip); assert.equal((await d.usarComando(ana, geral, 'perfil ver')).mensagem.attachments.length, 1);
    assert.deepEqual((await d.autocompletar(admin, geral, 'insignia definir', { arte: 'cavei' }, 'arte')).map((x) => x.value), ['caveira']); await d.usarComando(admin, geral, 'insignia definir', { cargo: vip.id, arte: 'caveira' }); assert.equal(l().origem, '🎨'); assert.match((await d.usarComando(admin, geral, 'insignia definir', { cargo: vip.id, arte: 'nada' })).texto, /Escolha uma arte/);
    assert.match((await d.usarComando(admin, geral, 'insignia definir', { cargo: vip.id, emoji: 'abc' })).texto, /Não reconheci/); assert.match((await d.usarComando(admin, geral, 'insignia lista')).texto, /Realeza/); assert.match((await d.usarComando(ana, geral, 'insignia lista', {}, { forcar: true })).texto, /Só administradores/); await d.usarComando(admin, geral, 'insignia remover', { cargo: vip.id }); assert.equal(l(), undefined); limpo(m);
  }));
});

test('avatar, info e ping', usar({}, async (m) => {
  await preparar(m); m.cfg('geral', { imagens: false }); const { d, ana, admin, geral, cargoMod } = m; assert.match((await d.usarComando(ana, geral, 'info pessoa', { pessoa: admin })).texto, /Administrador/); assert.match((await d.usarComando(ana, geral, 'info servidor')).texto, /Membros/); assert.match((await d.usarComando(ana, geral, 'info cargo', { cargo: cargoMod })).texto, /Banir/); assert.ok((await d.usarComando(ana, geral, 'avatar')).mensagem.embeds[0].image.url); assert.match((await d.usarComando(ana, geral, 'ping')).texto, /Resposta/); limpo(m);
}));

describe('anúncios', () => {
  test('prévia, publicar com imagem, link e cargo; editar sem marcar de novo', usar({}, async (m) => {
    await preparar(m); const { d, g, admin, ana, geral, cargoMod } = m; const c = m.canais[0]; const img = emojiPng('🎉');
    const x = await d.usarComando(admin, geral, 'anuncio criar', { canal: c, cor: 'rosa', marcar: cargoMod, link: 'exemplo.com/regras', botao: 'Ler', imagem: { nome: 'a.png', dados: img, tipo: 'image/png' } }); const r = await d.enviarModal(admin, x, { titulo: 'Festa', texto: 'Hoje tem' }); assert.match(r.texto, /Prévia/); assert.equal(doBot(m, c).length, 0); assert.equal(r.mensagem.mention_roles?.length ?? 0, 0);
    await d.enviarModal(admin, await d.clicar(admin, r, 'cm:ed'), { texto: 'Hoje tem festa' }); await d.clicar(admin, r, 'cm:ok'); assert.match(r.texto, /publicado/); const [p] = doBot(m, c); assert.equal(p.embeds[0].description, 'Hoje tem festa'); assert.equal(p.embeds[0].color, 0xeb459e); assert.deepEqual(p.mention_roles, [cargoMod.id]); assert.equal(p.attachments.length, 1); assert.match(JSON.stringify(p.components), /https:\/\/exemplo\.com\/regras/);
    const e = await d.enviarModal(admin, await d.usarComando(admin, geral, 'anuncio editar', { numero: 1 }), { titulo: 'Festa!', texto: 'Mudou' }); await d.clicar(admin, e, 'cm:ok'); assert.equal(doBot(m, c)[0].embeds[0].title, 'Festa!'); assert.equal(doBot(m, c)[0].attachments.length, 1);
    assert.match((await d.usarComando(ana, geral, 'anuncio lista', {}, { forcar: true })).texto, /Só administradores/); assert.match((await d.usarComando(admin, geral, 'anuncio criar', { link: 'nada' })).texto, /não é válido/); void g; limpo(m);
  }));
  test('agendado sai uma vez, sobrevive a reinício; cancelar e canal apagado', usar({}, async (m) => {
    await preparar(m); const { d, admin, geral } = m; const c = m.canais[0]; const criar = async (quando, canal = c) => d.clicar(admin, await d.enviarModal(admin, await d.usarComando(admin, geral, 'anuncio criar', { canal, quando }), { titulo: '', texto: `para ${quando}` }), 'cm:ok'); const soltar = async () => { await mod(m, 'comunidade').soltarAnuncios(m.ctx); await d.quieto(); };
    await criar('2h'); await criar('3h'); await criar('2h', m.canais[1]); assert.match((await d.usarComando(admin, geral, 'anuncio criar', { quando: 'ontem' })).texto, /Não entendi/); await d.usarComando(admin, geral, 'anuncio cancelar', { numero: 2 }); await d.apagarCanalComo(admin, m.canais[1]); await m.reiniciar(); await soltar(); assert.equal(doBot(m, c).length, 0);
    d.avancar(4 * HORA); await soltar(); await soltar(); assert.deepEqual(doBot(m, c).map((x) => x.embeds[0].description), ['para 2h']); assert.ok((await m.alertas()).some((t) => /Anúncio agendado não saiu/.test(t)));
  }));
});

test('sugestões: enviar, votar, trocar voto, responder, limites e anônima', usar({}, async (m) => {
  await preparar(m); const { d, admin, ana, geral } = m; const mo = m.mod; const c = m.canais[0]; m.cfg('antispam', { palavras: ['banana'] }); assert.match((await d.usarComando(ana, geral, 'sugestao enviar')).texto, /ainda não têm canal/); m.cfg('comunidade', { canalSugestoes: c.id });
  const enviar = async (t) => d.enviarModal(ana, await d.usarComando(ana, geral, 'sugestao enviar'), { texto: t }); assert.match((await enviar('quero banana no chat')).texto, /Não posso publicar/); assert.match((await enviar('Criar um canal de música')).texto, /nº 1 publicada/); const p = () => doBot(m, c)[0];
  assert.match((await d.clicar(ana, p(), 'cm:vt:1')).texto, /própria/); const leo = m.pessoa('leo'); await d.clicar(leo, p(), 'cm:vt:1'); await d.clicar(leo, p(), 'cm:vt:-1'); await d.clicar(mo, p(), 'cm:vt:1'); await dormir(80); await d.quieto(); assert.match(textoDe(p()), /👍 1 · 👎 1 \(50%/);
  assert.match((await d.clicar(ana, p(), 'cm:rs')).texto, /Só a equipe/); assert.match((await d.forjar(ana, p(), { type: 3, custom_id: 'cm:rm:1' }, { valores: ['aprovada'] })).texto, /Só a equipe/);
  await d.enviarModal(mo, await d.escolher(mo, await d.clicar(mo, p(), 'cm:rs'), 'cm:rm', 'aprovada'), { resposta: 'Boa!' }); assert.match(textoDe(p()), /Aprovada[\s\S]*Boa!/); assert.match(JSON.stringify(d.caixaDeEntrada(ana)), /Aprovada/); assert.match((await d.forjar(leo, p(), { type: 2, custom_id: 'cm:vt:1:1' })).texto, /já acabou/);
  assert.match((await d.usarComando(ana, geral, 'sugestao lista', { ver: 'aprovada' })).texto, /música/); m.cfg('comunidade', { sugestaoAnonima: true }); await enviar('Outra ideia boa aqui'); assert.ok(!textoDe(doBot(m, c)[1]).includes(ana.id)); await enviar('Mais uma ideia legal'); assert.match((await d.usarComando(ana, geral, 'sugestao enviar')).texto, /3 sugestões/);
  assert.match((await d.usarComando(ana, geral, 'sugestao painel')).texto, /Só administradores/); await d.usarComando(admin, geral, 'sugestao painel'); assert.ok((await d.clicar(leo, doBot(m, geral).at(-1), 'cm:sn')).modal); limpo(m);
}));

test('destaques: conta sem o autor, não duplica, não vaza canal privado, some com a original', usar({ antes: (d, g) => ({ secreto: d.criarCanal(g, { nome: 'secreto', overwrites: [{ id: g.id, type: 0, deny: ['ViewChannel'] }] }) }) }, async (m) => {
  await preparar(m); const { d, admin, dono, ana, geral } = m; const mural = m.canais[0]; const leo = m.pessoa('leo'); await d.usarComando(admin, geral, 'destaques configurar', { canal: mural, quantidade: 2 });
  const msg = await d.enviarMensagem(ana, m.canais[1], 'frase histórica'); await d.reagir(ana, msg, '⭐'); await d.reagir(leo, msg, '⭐'); assert.equal(doBot(m, mural).length, 0, 'contou o próprio autor'); await d.reagir(m.mod, msg, '⭐'); await d.reagir(admin, msg, '⭐'); await d.quieto(); const l = doBot(m, mural); assert.equal(l.length, 1); assert.match(textoDe(l[0]), /\*\*3\*\*[\s\S]*frase histórica/);
  const s = await d.enviarMensagem(admin, m.secreto, 'segredo'); await d.reagir(dono, s, '⭐'); const outro = m.pessoa('adm2', { cargos: [...m.g.roles.values()].filter((r) => r.name === 'Admin') }); await d.reagir(outro, s, '⭐'); await d.quieto(); assert.equal(doBot(m, mural).length, 1, 'vazou canal privado');
  await d.apagarMensagemComo(admin, msg); await d.quieto(); assert.equal(doBot(m, mural).length, 0); assert.match((await d.usarComando(admin, geral, 'destaques configurar', { canal: mural, emoji: 'oi' })).texto, /emoji/); await d.usarComando(admin, geral, 'destaques desligar'); assert.equal(m.cfg('comunidade').canalDestaques, null); limpo(m);
}));

test('lembretes: privado sem copiar para a equipe, no canal, repetir e apagar', usar({}, async (m) => {
  await preparar(m); const { d, ana, geral } = m; const soltar = async () => { await mod(m, 'comunidade').soltarLembretes(m.ctx); await d.quieto(); }; const caixa = () => (JSON.stringify(d.caixaDeEntrada(ana)).match(/remédio/g) ?? []).length; const dms = m.bot.db.get('SELECT COUNT(*) AS n FROM atendimento_mensagens').n;
  await d.usarComando(ana, geral, 'lembrete criar', { quando: '1h', texto: 'tomar remédio', repetir: 'dia' }); await d.usarComando(ana, m.canais[0], 'lembrete criar', { quando: '2h', texto: 'reunião', neste_canal: true }); await soltar(); assert.equal(caixa(), 0);
  d.avancar(HORA + MIN); await soltar(); await soltar(); assert.equal(caixa(), 1); d.avancar(HORA); await soltar(); assert.equal(doBot(m, m.canais[0]).length, 1); assert.deepEqual(doBot(m, m.canais[0])[0].mentions.map((u) => u.id), [ana.id]); d.avancar(3 * DIA); await soltar(); assert.equal(caixa(), 2, 'atraso de 3 dias vira um aviso só');
  assert.equal(m.bot.db.get('SELECT COUNT(*) AS n FROM atendimento_mensagens').n, dms, 'lembrete particular foi para a equipe'); assert.match((await d.usarComando(m.mod, geral, 'lembrete apagar', { numero: 1 })).texto, /Não achei/); assert.match((await d.usarComando(ana, geral, 'lembrete apagar', { numero: 1 })).texto, /apagado/); limpo(m);
}));

test('respostas automáticas: palavra inteira, acento, modos, canal e pausa', usar({}, async (m) => {
  await preparar(m); const { d, admin, ana, geral } = m; const [a, b] = m.canais; const n = (c) => doBot(m, c).length; await d.usarComando(admin, geral, 'resposta-automatica criar', { quando: 'qual o IP', responder: 'Oi {nome}!\\nO IP é 1.2.3.4 @everyone' }); await d.usarComando(admin, geral, 'resposta-automatica criar', { quando: 'regras', responder: 'Leia', modo: 'igual', canal: b });
  await d.enviarMensagem(ana, a, 'gente, quál o ip?'); await d.quieto(); assert.equal(n(a), 1); assert.match(doBot(m, a)[0].content, /Oi ana!\nO IP/); assert.equal(doBot(m, a)[0].mention_everyone, false); await d.enviarMensagem(ana, a, 'qual o ip'); await d.quieto(); assert.equal(n(a), 1); d.avancar(20_000); await d.enviarMensagem(ana, a, 'qual o ipad bom'); await d.enviarMensagem(ana, a, 'regras'); await d.quieto(); assert.equal(n(a), 1);
  await d.enviarMensagem(ana, b, 'Regras!'); await d.quieto(); assert.equal(n(b), 1); assert.match((await d.usarComando(admin, geral, 'resposta-automatica criar', { quando: 'Qual o ip', responder: 'x' })).texto, /Já existe/); await d.usarComando(admin, geral, 'resposta-automatica apagar', { numero: 1 }); d.avancar(20_000); await d.enviarMensagem(ana, a, 'qual o ip'); await d.quieto(); assert.equal(n(a), 1); limpo(m);
}));

test('aviso fixo volta para o fim uma vez por rajada, e remover para', usar({}, async (m) => {
  await preparar(m); const { d, admin, ana, geral } = m; const c = m.canais[0]; await d.usarComando(admin, geral, 'fixar-aviso criar', { texto: 'Leia\\nas regras', canal: c }); assert.equal(doBot(m, c).length, 1); for (let k = 0; k < 5; k++) await d.enviarMensagem(ana, c, `oi ${k}`, { esperar: false }); await dormir(200); await d.quieto(); assert.equal(doBot(m, c).length, 1); assert.equal(d.msgsDe(c.id).at(-1).author.id, d.bot.id); const id = doBot(m, c)[0].id; await dormir(150); assert.equal(doBot(m, c)[0].id, id, 'o próprio aviso o fez se repetir');
  await m.reiniciar(); mod(m, 'automacao').espera.fixo = 40; await d.enviarMensagem(ana, c, 'de novo'); await dormir(200); await d.quieto(); assert.equal(doBot(m, c).length, 1); await d.usarComando(admin, geral, 'fixar-aviso remover', { canal: c }); assert.equal(doBot(m, c).length, 0); await d.enviarMensagem(ana, c, 'fim'); await dormir(150); assert.equal(doBot(m, c).length, 0); limpo(m);
}));

test('aviso de impulso: uma vez só, e desligar', usar({}, async (m) => {
  await preparar(m); const { d, g, admin, ana, geral } = m; const c = m.canais[1]; await d.usarComando(admin, geral, 'aviso-impulso', { canal: c, texto: 'Valeu {pessoa}!' }); const impulsionar = async (u) => { const v = g.members.get(u.id); v.premium_since = d.iso(); v.roles.push(m.cargoMod.id); d.emitir('GUILD_MEMBER_UPDATE', { guild_id: g.id, ...d.membro(g, u.id) }, { guild: g }); await d.quieto(); };
  await impulsionar(ana); await d.usarComando(admin, geral, 'apelido mudar', { usuario: ana, apelido: 'Impulso' }); await d.quieto(); assert.deepEqual(doBot(m, c).map((x) => x.content), [`Valeu <@${ana.id}>!`]); assert.match((await d.usarComando(admin, geral, 'aviso-impulso')).texto, /Agradeço os impulsos/); assert.match((await d.usarComando(admin, geral, 'aviso-impulso', { desligar: true })).texto, /desligado/); await impulsionar(m.pessoa('leo')); assert.equal(doBot(m, c).length, 1); limpo(m);
}));

test('apelidos e banidos', usar({}, async (m) => {
  await preparar(m); const { d, g, admin, ana, geral } = m; const mo = m.mod; const nick = (u) => g.members.get(u.id).nick; assert.match((await d.usarComando(mo, geral, 'apelido mudar', { usuario: ana, apelido: 'x' })).texto, /Gerenciar apelidos/); await d.usarComando(admin, geral, 'apelido mudar', { usuario: ana, apelido: 'Aninha' }); assert.equal(nick(ana), 'Aninha'); await d.usarComando(admin, geral, 'apelido limpar', { usuario: ana }); assert.equal(nick(ana), null);
  const feio = m.pessoa('carlos', { apelido: '𝓒𝓪𝓻𝓵𝓸𝓼' }); const cir = m.pessoa('pedro99', { apelido: '꧁༺☬༻꧂' }); const ok = m.pessoa('joao', { apelido: 'João 🎮 da Silva' }); const r = await d.usarComando(admin, geral, 'apelido corrigir-todos'); assert.match(r.texto, /Corrigir 2 nomes/); assert.equal(nick(feio), '𝓒𝓪𝓻𝓵𝓸𝓼'); await d.clicar(admin, r, 'mo:ok'); assert.deepEqual([nick(feio), nick(cir), nick(ok)], ['Carlos', 'pedro99', 'João 🎮 da Silva']);
  for (let k = 0; k < 12; k++) await d.usarComando(admin, geral, 'punir banir', { usuario: m.pessoa(`mau${k}`), motivo: k === 3 ? 'golpe do pix' : 'spam' }); let b = await d.usarComando(mo, geral, 'banidos'); assert.match(b.texto, /Banidos \(12\)[\s\S]*1 de 2/); await d.clicar(mo, b, '▶'); assert.match(b.texto, /2 de 2/); b = await d.usarComando(mo, geral, 'banidos', { buscar: 'pix' }); assert.match(b.texto, /mau3/); const alvo = d.achar(b, 'mo:bs').options[0].value;
  await d.enviarModal(mo, await d.escolher(mo, b, 'mo:bs', alvo), { motivo: 'pediu desculpas' }); assert.ok(!g.bans.has(alvo)); assert.match(b.texto, /desbanido/); assert.match((await d.forjar(ana, b.mensagem, { type: 3, custom_id: 'mo:bs:x' }, { valores: [alvo] })).texto, /Só a equipe/); limpo(m);
}));
void dims;
