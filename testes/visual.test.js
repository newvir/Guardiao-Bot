// Aparência de nomes e gerador de tags: regras puras e o bot de verdade contra o Discord falso.
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const N = require('../nucleo/nomes'); const T = require('../nucleo/tags');
const { MIN, usar, limpo } = require('./apoio-e2e');

test('limpar entende os enfeites comuns', () => {
  for (const [a, b] of [['🤣 | memes-que-te-levarão-para', 'memes-que-te-levarão-para'], ['------- [🛎️] Bar -------', 'Bar'], ['🎯 | ====== MAIN ====== | 🎯', 'MAIN'], ['📫・staff-news', 'staff-news'], ['[Member]', 'Member'], ['╭・💬・geral', 'geral'], ['⋆ ɪɴꜰᴏ ⋆', 'info'], ['𝗔𝘃𝗶𝘀𝗼𝘀', 'Avisos'], ['c++', 'c++'], ['Adulto +18', 'Adulto +18'], ['sala-2', 'sala-2'], ['🏳️‍🌈 | orgulho', 'orgulho'], ['✧ ✧', '']]) assert.equal(N.simples(a), b, a);
  for (const [a, b] of [['🎫・support', 'support'], ['╭・💬・geral', '╭・geral'], ['[Member]', '[Member]'], ['「🔊」Sala 1', 'Sala 1'], ['geral・💬', 'geral']]) assert.equal(N.semEmoji(a), b, a);
});
test('todo estilo é reversível e nenhum deixa marcador', () => {
  for (const [tipo, m] of Object.entries(N.ESTILOS)) for (const estilo of Object.keys(m)) for (const letra of Object.keys(N.LETRAS)) for (const lado of ['inicio', 'fim', 'dois']) for (const emoji of ['auto', 'nenhum', '🎈']) {
    const x = { nome: tipo === 'canal' ? 'sala-dois' : 'Sala Dois', tipo, texto: tipo === 'canal', lugar: '╰' }; const r = N.montar(x, { estilo, emoji, lado, letra }); assert.doesNotMatch(r, /[{}]|undefined/); assert.equal(N.simples(r, x.texto).toLowerCase(), x.nome.toLowerCase(), r); if (emoji === 'nenhum') assert.doesNotMatch(r, /\p{Emoji_Presentation}/u); assert.equal(N.montar({ ...x, nome: r }, { estilo, emoji: 'nenhum', lado, letra }).toLowerCase(), N.montar(x, { estilo, emoji: 'nenhum', lado, letra }).toLowerCase(), 'acumulou');
  }
});
test('tags: lógica do dono', () => {
  const b = (w, o) => T.buscar(w, o); const x = b('xibiu'); assert.equal(x.lista[0].s, 'ⅺbiu'); assert.ok(x.total > 60); assert.ok(x.cabem < x.total, 'por padrão mostra também as que não cabem');
  for (const w of ['xibiu', 'vikings', 'GUARDIÃO', 'filmesxiii', 'aaaa', 'kgkg', '1112', 'ção', 'paralelepipedos', 'x']) for (const lim of [2, 4, 7]) {
    const r = b(w, { lim }); assert.equal(new Set(r.lista.map((y) => y.s)).size, r.lista.length); let passou = false; for (const y of r.lista) { assert.equal([...y.s].length, y.len); assert.ok(y.sc >= 0 && y.sc <= 100); if (y.len > lim) passou = true; else assert.ok(!passou, 'as que cabem vêm antes'); } assert.ok(r.cabem, w); }
  assert.ok(b('xibiu', { fit: true }).lista.every((y) => y.len <= 4)); assert.ok(!b('XIBIU', { ci: false }).lista.some((y) => y.s.includes('ⅺ'))); assert.ok(b('XIBIU').lista.some((y) => y.s.includes('ⅺ')));
  assert.ok(!b('cool').lista.some((y) => y.s.includes('🆒'))); assert.ok(b('cool', { em: true }).lista.some((y) => y.s === '🆒')); assert.ok(!b('xibiu', { bloq: new Set(['ⅺ']) }).lista.some((y) => y.s.includes('ⅺ')));
  assert.ok(b('taverna', { cut: false }).lista.every((y) => !y.notas)); assert.equal(b('Guardiao').lista[0].s, 'Guar'); assert.equal(b('fenix').lista[0].s, 'fenⅸ'); assert.ok(!b('vikings').lista.some((y) => y.s.includes('␝'))); assert.ok(b('vikings', { df: true }).lista.some((y) => y.s.includes('␝'))); assert.ok(b('taverna').lista[0].notas.length); for (const e of T.TODOS) assert.ok(e.c && e.l, JSON.stringify(e));
  for (const w of ['abcdefghijklmn', 'iiiiiiiiiiiiiiiiiiiiiiii', 'mmmmmmmmmmmmmm', 'paralelepipedosxixixixi']) { const t0 = performance.now(); b(w, { em: true }); assert.ok(performance.now() - t0 < 1500, `${w}: ${performance.now() - t0} ms`); }
});

describe('no Discord', () => {
  const canal = (g, nome) => [...g.channels.values()].find((c) => c.name === nome);
  test('enfeitar, trocar de estilo, limite de 2 trocas, desfazer e originais', usar({ antes: (d, g) => { const cat = d.criarCanal(g, { nome: 'Conversa', tipo: 4 }); return { cat, x: d.criarCanal(g, { nome: 'memes', pai: cat.id }), y: d.criarCanal(g, { nome: 'fotos', pai: cat.id }), z: d.criarCanal(g, { nome: 'Sala', tipo: 2, pai: cat.id }) }; } }, async (m) => {
    const { d, g, admin, ana, geral, cat, x, y, z } = m; await m.instalar(); const nome = (c) => g.channels.get(c.id).name;
    const r = await d.usarComando(admin, geral, 'decorar'); await d.escolher(admin, r, 'vi:alvo', 'dentro'); await d.escolher(admin, r, 'vi:ids', cat); const pv = await d.escolher(admin, r, 'vi:estilo', 'arvore'); assert.match(pv.texto, /memes {2}→ {2}\*\*╭・😂・memes/); assert.equal(nome(x), 'memes', 'mudou na prévia');
    await d.clicar(admin, r, 'vi:vai'); assert.deepEqual([x, y, z].map(nome), ['╭・😂・memes', '├・📷・fotos', '╰・🔊・Sala']);
    await d.escolher(admin, r, 'vi:estilo', 'barra'); await d.clicar(admin, r, 'vi:vai'); assert.deepEqual([x, y, z].map(nome), ['😂┃memes', '📷┃fotos', '🔊┃Sala']);
    const t = await d.escolher(admin, r, 'vi:estilo', 'limpar'); assert.match(t.texto, /2 vezes em 10 minutos/); assert.equal(nome(x), '😂┃memes');
    d.avancar(11 * MIN); await d.clicar(admin, r, 'vi:des'); assert.deepEqual([x, y, z].map(nome), ['╭・😂・memes', '├・📷・fotos', '╰・🔊・Sala']); await d.clicar(admin, r, 'vi:orig'); assert.deepEqual([x, y, z].map(nome), ['memes', 'fotos', 'Sala']);
    assert.deepEqual(d.avisos.filter((a) => /renome/i.test(JSON.stringify(a))), []);
    assert.match((await d.forjar(ana, { ...r.mensagem, channel_id: geral.id }, { type: 2, custom_id: r.mensagem.components.at(-1).components[0].custom_id })).texto, /Só administradores/); limpo(m);
  }));
  test('categoria e cargo; pula bots e cargos altos; próprio enfeite e emoji único', usar({}, async (m) => {
    const { d, g, admin, dono, geral, cargoMod, cargoAdmin } = m; await m.instalar(); const outro = d.criarCargo(g, { nome: '🔥 Amigos 🔥', posicao: 1 }); d.emitir('GUILD_ROLE_CREATE', { guild_id: g.id, role: outro }, { guild: g }); await d.quieto();
    const r = await d.usarComando(admin, geral, 'decorar'); await d.escolher(admin, r, 'vi:alvo', 'cargos'); const p = await d.escolher(admin, r, 'vi:estilo', 'colchete'); assert.match(p.texto, /Pulei/); await d.clicar(admin, r, 'vi:vai');
    assert.equal(outro.name ?? g.roles.get(outro.id).name, '[Amigos]'); assert.equal(g.roles.get(cargoMod.id).name, '[Moderador]'); assert.equal(g.roles.get(cargoAdmin.id).name, 'Admin'); assert.ok([...g.roles.values()].some((x) => x.name === 'Quarentena'));
    await d.escolher(admin, r, 'vi:alvo', 'categorias'); await d.escolher(admin, r, 'vi:estilo', 'proprio'); await d.enviarModal(admin, await d.clicar(admin, r, 'vi:proprio'), { antes: '╭─ ', depois: ' ─╮' }); await d.clicar(admin, r, 'vi:vai'); assert.ok(canal(g, '╭─ Staff ─╮'));
    await d.escolher(admin, r, 'vi:alvo', 'canais'); await d.escolher(admin, r, 'vi:estilo', 'ponto'); const ruim = await d.enviarModal(admin, await d.clicar(admin, r, 'vi:emoji'), { v: '<:x:123>' }); assert.match(ruim.texto, /não funcionam em nomes/); await d.enviarModal(admin, await d.clicar(admin, r, 'vi:emoji'), { v: '🌙' }); await d.clicar(admin, r, 'vi:lado'); await d.clicar(admin, r, 'vi:vai'); assert.ok(canal(g, 'geral・🌙')); assert.ok(m.cfg('geral').canalLogs); assert.ok(canal(g, 'bot-registros・🌙'));
    assert.match((await d.usarComando(admin, geral, 'instalar')).texto, /nada foi alterado/); assert.ok(dono); limpo(m);
  }));
  test('modelo reconhece canais enfeitados e não duplica', usar({}, async (m) => {
    const { d, g, admin, geral } = m; await m.instalar(); const modelo = async () => { const r = await d.usarComando(admin, geral, 'modelos'); await d.escolher(admin, r, 'sv:mod', 'jogos'); return d.clicar(admin, r, 'sv:criar'); }; await modelo(); const n = [g.channels.size, g.roles.size];
    const r = await d.usarComando(admin, geral, 'decorar'); for (const [a, e] of [['canais', 'ponto'], ['categorias', 'moldura'], ['cargos', 'estrela']]) { await d.escolher(admin, r, 'vi:alvo', a); await d.escolher(admin, r, 'vi:estilo', e); await d.clicar(admin, r, 'vi:vai'); }
    assert.ok(canal(g, '🔍・procurando-time')); await modelo(); assert.deepEqual([g.channels.size, g.roles.size], n); limpo(m);
  }));
  test('/tag: qualquer membro, opções na mensagem, copiar, baixar e bloquear', usar({}, async (m) => {
    const { d, ana, admin, geral } = m; const { componentes } = require('./discord-falso'); for (const texto of ['@everyone', 'Taverna do Dragao', 'ação', 'paralelepipedos', '1']) { const r = await d.usarComando(ana, geral, 'tag', { texto }); assert.match(r.texto, /Encurtador/); assert.ok(r.efemera); } assert.match((await d.usarComando(ana, geral, 'tag', { texto: '``' })).texto, /Escreva uma palavra/);
    const r = await d.usarComando(ana, geral, 'tag', { texto: 'xibiu' }); assert.match(r.texto, /ⅺbiu/); assert.match((await d.escolher(ana, r, 'vi:tcop', '0')).texto, /^ⅺbiu$/);
    await d.clicar(ana, r, '▶'); const p2 = await d.clicar(ana, r, '▶'); assert.match(p2.texto, /Página 3 de/); const txt = await d.clicar(ana, r, 'Baixar todas'); assert.equal(txt.mensagem.attachments[0].filename, 'tags.txt');
    const f = await d.escolher(ana, r, 'vi:top', ['ci', 'lk', 'fit']); assert.doesNotMatch(f.texto, /❌/); assert.match(f.texto, /Página 1 de/); const g = await d.escolher(ana, r, 'vi:tlim', '3'); assert.match(g.texto, /em 3/);
    await d.escolher(ana, r, 'vi:tlim', '4'); const b = await d.escolher(ana, r, 'vi:tblo', 'ⅺ'); assert.match(b.texto, /Bloqueei/); assert.doesNotMatch(b.texto.replace(/Bloqueei.*/, ''), /ⅺ/); assert.match((await d.usarComando(admin, geral, 'tag', { texto: 'xibiu' })).texto, /ⅺbiu/, 'o bloqueio é por pessoa');
    assert.match((await d.clicar(ana, r, 'vi:tlib')).texto, /ⅺbiu/); assert.match((await d.enviarModal(ana, await d.clicar(ana, r, 'Trocar palavra'), { v: 'ninja' })).texto, /ninja/); assert.match((await d.forjar(admin, { ...r.mensagem, channel_id: geral.id }, componentes(r.mensagem).find((c) => c.label === '▶'))).texto, /de outra pessoa/); limpo(m);
  }));
});
