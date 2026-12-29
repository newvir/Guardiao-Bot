// Estatísticas: contagem, rankings, telas, contadores, cargos por atividade e importação.
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const N = require('../nucleo/contagem'); const G = require('../nucleo/grafico'); const { tempo } = require('../modulos/estatisticas');
const { MIN, HORA, DIA, usar, limpo, dormir } = require('./apoio-e2e');
const ligarCargos = (m) => { m.ctx.ligarCategoria(m.g.id, 'cargos', true); return m.ctx.sincronizarComandos(m.gd()); };

const dia = (a, m, d) => N.diaDe(a, m - 1, d);
test('períodos no fuso do servidor', () => {
  const q = dia(2026, 12, 23); const p = (n) => { const x = N.periodo(n, q); return [x.de, x.ate]; };
  assert.deepEqual(p('hoje'), [q, q]); assert.deepEqual(p('ontem'), [q - 1, q - 1]); assert.deepEqual(p('semana'), [dia(2026, 12, 21), q]); assert.deepEqual(p('mes'), [dia(2026, 12, 1), q]); assert.deepEqual(p('ano'), [dia(2026, 1, 1), q]); assert.deepEqual(p('sempre'), [0, q]);
  assert.equal(N.local('America/Sao_Paulo', Date.UTC(2026, 11, 24, 2, 59)).dia, q); assert.deepEqual(N.local('America/Sao_Paulo', Date.UTC(2026, 11, 24, 3)), { dia: q + 1, hora: 0 }); assert.equal(N.local('Europe/Lisbon', Date.UTC(2026, 6, 1, 23, 30)).hora, 0);
  const f = (t, d) => { const x = N.fechado(t, d); return [x.de, x.ate]; }; assert.deepEqual(f('mes', dia(2027, 1, 1)), [dia(2026, 12, 1), dia(2026, 12, 31)]); assert.deepEqual(f('ano', dia(2027, 1, 1)), [dia(2026, 1, 1), dia(2026, 12, 31)]); assert.deepEqual(f('semana', dia(2026, 12, 28)), [dia(2026, 12, 21), dia(2026, 12, 27)]);
});
test('emojis, tempo e gráfico', () => {
  assert.deepEqual(N.emojisDe('oi 😂😂 <:gato:123456789012345678> 👨‍👩‍👧 1 # 🇧🇷'), ['😂', '<:gato:123456789012345678>', '👨‍👩‍👧', '🇧🇷']); assert.equal(tempo(0), '0 min'); assert.equal(tempo(90 * MIN), '1 h 30 min');
  for (const v of [[], [0], [1], [0, 0.2], [5, null, 9], Array(36).fill(123456), [1e7]]) for (const l of [true, false]) { const b = G.desenhar([{ titulo: 'Ação ✨', valores: v, cor: 'voz', linha: l, inteiro: false }], v.map(String)); assert.equal(b.subarray(1, 4).toString(), 'PNG'); }
  for (const x of [0.3, 1, 3, 7, 12, 99, 1001, 54321]) { const e = G.escala(x); assert.ok(e.topo >= x && e.topo / e.passo <= 5, x); }
});

const contagem = (m) => m.bot.mods.mapa.get('estatisticas').contagem();
const somar = (m, u, canal, dias, v) => { const c = contagem(m); const { dia: h, hora } = c.agoraEm(m.g.id); c.somar('dados', [m.g.id, h - dias, canal.id, u.id], v); const { video, tela, ...r } = v; c.somar('horas', [m.g.id, h - dias, hora], r); c.gravar(); c.limparCache(); };
const passar = async (m, ms) => { for (let t = 0; t < ms; t += 5 * MIN) { m.d.avancar(Math.min(5 * MIN, ms - t)); for (const g of m.bot.client.guilds.cache.values()) contagem(m).acertarVoz(g); } contagem(m).gravar(); contagem(m).limparCache(); };
const linhaDe = (m, u) => m.bot.db.get('SELECT SUM(msgs) AS msgs, SUM(ativo) AS ativo, SUM(mudo) AS mudo, SUM(surdo) AS surdo, SUM(sozinho) AS sozinho, SUM(afk) AS afk, SUM(tela) AS tela FROM estatisticas_dados WHERE guild = ? AND usuario = ?', m.g.id, u.id);
const mudar = async (m, u, x) => { const v = m.g.voice.get(u.id); Object.assign(v, x); m.d.emitir('VOICE_STATE_UPDATE', { ...v, member: m.d.membro(m.g, u.id) }, { guild: m.g }); await m.d.quieto(); };
const perto = (a, b) => assert.ok(Math.abs(a - b) < 5000, `${a} ≠ ${b}`);

describe('contagem', () => {
  test('mensagens: bots, tópicos, espera, canal ignorado e emojis', usar({}, async (m) => { m.cfg('geral', { imagens: false }); // aqui a conferência é do texto
    const { d, g, ana, mod, admin, geral, canais } = m; for (let k = 0; k < 3; k++) await d.enviarMensagem(ana, geral, `oi ${k} 😂😂`); const x = await d.enviarMensagem(mod, canais[0], 'opa'); await d.reagir(ana, x, '👍');
    const t = await d.criarThreadComo(ana, geral, { nome: 'papo' }); await d.enviarMensagem(ana, g.channels.get(t.id) ?? t, 'no tópico'); m.cfg('estatisticas', { canaisIgnorados: [canais[1].id] }); await d.enviarMensagem(ana, canais[1], 'ignorada'); m.cfg('estatisticas', { esperaMsg: 60 }); await d.enviarMensagem(admin, geral, 'um'); await d.enviarMensagem(admin, geral, 'dois rápido');
    contagem(m).gravar(); assert.equal(linhaDe(m, ana).msgs, 4); assert.equal(linhaDe(m, admin).msgs, 1); const e = Object.fromEntries(m.bot.db.all('SELECT emoji, msgs, reacoes FROM estatisticas_emojis').map((l) => [l.emoji, [l.msgs, l.reacoes]])); assert.deepEqual(e['😂'], [3, 0]); assert.deepEqual(e['👍'], [0, 1]);
    const r = await d.usarComando(ana, geral, 'ranking', { tipo: 'msgs', periodo: 'hoje' }); assert.match(r.texto, /🥇 \*\*ana\*\* · 4 mensagens/); assert.match(r.texto, /Sua posição: \*\*1º\*\*/); assert.ok(!r.efemera); limpo(m);
  }));
  test('call: sozinho, junto, mudo, surdo, AFK, tela, virada do dia e queda', usar({ antes: (d, g) => { const afk = d.criarCanal(g, { nome: 'AFK', tipo: 2 }); g.afk_channel_id = afk.id; return { afk }; } }, async (m) => {
    const { d, g, ana, mod, voz, afk } = m; await d.entrarVoz(g, ana, voz); await passar(m, 30 * MIN); perto(linhaDe(m, ana).sozinho, 30 * MIN); await d.entrarVoz(g, mod, voz); await passar(m, HORA); perto(linhaDe(m, ana).ativo, HORA); perto(linhaDe(m, mod).ativo, HORA);
    await mudar(m, ana, { self_mute: true, self_stream: true }); await passar(m, 20 * MIN); await mudar(m, ana, { self_deaf: true, self_stream: false }); await passar(m, 10 * MIN); const l = linhaDe(m, ana); perto(l.mudo, 20 * MIN); perto(l.tela, 20 * MIN); perto(l.surdo, 10 * MIN);
    await d.sairVoz(g, mod); await d.entrarVoz(g, mod, afk); await passar(m, 15 * MIN); perto(linhaDe(m, mod).afk, 15 * MIN); const antes = linhaDe(m, ana).sozinho; d.avancar(5 * HORA); contagem(m).acertarVoz(m.gd()); contagem(m).gravar(); perto(linhaDe(m, ana).sozinho - antes, 10 * MIN); // buraco sem notícias: só 10 min
    await passar(m, 25 * HORA); assert.ok(m.bot.db.get('SELECT COUNT(DISTINCT dia) AS n FROM estatisticas_dados WHERE usuario = ?', ana.id).n >= 2); const tot = m.bot.db.get('SELECT SUM(ativo+mudo+surdo+sozinho+afk) AS a FROM estatisticas_dados').a; assert.equal(tot, m.bot.db.get('SELECT SUM(ativo+mudo+surdo+sozinho+afk) AS a FROM estatisticas_horas').a); assert.ok(m.bot.db.get('SELECT MAX(ativo+mudo+surdo+sozinho) AS x FROM estatisticas_horas').x <= 3 * HORA);
    contagem(m).limparCache(); const antesR = contagem(m).ranking(m.gd(), N.periodo('sempre', contagem(m).agoraEm(g.id).dia), 'voz', 'usuario').find((x) => x.id === ana.id).v; m.cfg('estatisticas', { contaSozinho: false }); const dep = contagem(m).ranking(m.gd(), N.periodo('sempre', contagem(m).agoraEm(g.id).dia), 'voz', 'usuario').find((x) => x.id === ana.id).v; perto(antesR - dep, linhaDe(m, ana).sozinho);
    await m.reiniciar(); await passar(m, 10 * MIN); assert.ok(linhaDe(m, ana).sozinho > antes); limpo(m);
  }));
  test('compactar mantém o total; dias antigos viram mês', usar({}, async (m) => {
    const { ana, geral } = m; for (const k of [1, 100, 500, 510, 900]) somar(m, ana, geral, k, { msgs: 10, ativo: HORA }); const c = contagem(m); const n = () => m.bot.db.get('SELECT SUM(msgs) AS s, COUNT(*) AS n FROM estatisticas_dados'); const a = n(); c.compactar(m.g.id); c.compactar(m.g.id); assert.equal(n().s, a.s); assert.ok(m.bot.db.all('SELECT dia FROM estatisticas_dados').filter((x) => x.dia < c.agoraEm(m.g.id).dia - 431).every((x) => N.data(x.dia).d === 1)); assert.equal(n().s, 50); limpo(m);
  }));
});

describe('telas', () => {
  test('todas as telas, menus, páginas e donos', usar({ antes: (d, g, p) => ({ gente: Array.from({ length: 23 }, (_, k) => p(`gente${String(k).padStart(2, '0')}`)), secreto: d.criarCanal(g, { nome: 'secreto', overwrites: [{ id: g.id, deny: ['ViewChannel'] }] }) }) }, async (m) => { m.cfg('geral', { imagens: false }); // aqui a conferência é do texto
    const { d, g, ana, mod, admin, geral, voz, gente, secreto } = m; gente.forEach((u, k) => { somar(m, u, geral, k % 20, { msgs: 100 - k }); somar(m, u, voz, k % 5, { ativo: (k + 1) * HORA, mudo: MIN }); }); somar(m, ana, geral, 0, { msgs: 5 }); somar(m, admin, secreto, 0, { msgs: 9999 });
    const r = await d.usarComando(ana, geral, 'ranking'); assert.match(r.texto, /Últimos 7 dias/); assert.doesNotMatch(r.texto, new RegExp(secreto.id));
    const nav = async (id, v) => { const x = await d.escolher(ana, r, id, v); assert.ok(!x.falhou, id + v); return x.texto; };
    for (const t of ['msgs', 'voz', 'canais', 'canaisvoz', 'emojis', 'convites', 'jogos', 'geral', 'msgs']) await nav('st:rt', t); for (const p of Object.keys(N.PERIODOS)) await nav('st:rp', p);
    assert.match(r.texto, /Todos os tempos/); let t = await d.clicar(ana, r, '▶'); assert.match(t.texto, /\*\*11\.\*\*/); t = await d.clicar(ana, r, 'Onde estou'); assert.match(t.texto, /ana.* · 5 mensagens/); assert.match((await nav('st:rt', 'canais')), new RegExp(geral.id)); assert.doesNotMatch(r.texto, new RegExp(secreto.id));
    assert.match((await d.clicar(mod, r, 'st:rt').catch(() => d.forjar(mod, r.mensagem, { type: 3, custom_id: r.mensagem.components[0].components[0].custom_id, values: ['voz'] }))).texto, /de quem usou/);
    const s = await d.usarComando(ana, geral, 'stats membro', { pessoa: gente[3] }); assert.match(s.texto, /Mensagens: 97/); assert.equal(s.mensagem.attachments.length, 1); for (const p of Object.keys(N.PERIODOS)) { const x = await d.escolher(ana, s, 'st:um', p); assert.ok(!x.falhou); assert.equal(s.mensagem.attachments.length, 1, 'gráfico acumulou'); }
    const c = await d.usarComando(ana, geral, 'stats canal', { canal: voz }); assert.match(c.texto, /Quem mais fica em call|gente22/); const q = await d.usarComando(ana, geral, 'stats canal'); assert.match(q.texto, /Quem mais escreve|gente00/);
    const v = await d.usarComando(ana, geral, 'stats servidor'); for (const x of ['horas', 'semana', 'dias', 'membros', 'status', 'emojis', 'geral']) { const y = await d.escolher(ana, v, 'st:sv', x); assert.ok(!y.falhou, x); assert.ok(v.mensagem.attachments.length <= 1); } for (const p of Object.keys(N.PERIODOS)) for (const vis of ['dias', 'membros', 'geral']) { await d.escolher(ana, v, 'st:sv', vis); assert.ok(!(await d.escolher(ana, v, 'st:sp', p)).falhou, p); }
    assert.match((await d.usarComando(ana, geral, 'stats membro', { pessoa: d.bot })).texto, /Bots não/); limpo(m);
  }));
  test('entradas, saídas, dias mais e menos ativos e convites', usar({}, async (m) => { m.cfg('geral', { imagens: false }); // aqui a conferência é do texto
    const { d, g, ana, geral } = m; const nova = d.criarUsuario({ nome: 'nova' }); await d.entrarMembro(g, nova); const outra = d.criarUsuario({ nome: 'outra' }); await d.entrarMembro(g, outra); await d.sairMembro(g, outra); somar(m, ana, geral, 3, { msgs: 70 }); somar(m, ana, geral, 2, { msgs: 7 });
    assert.match((await d.usarComando(ana, geral, 'stats servidor', { ver: 'membros', periodo: 'hoje' })).texto, /Entraram \*\*2\*\*, saíram \*\*1\*\*. Saldo: \*\*\+1\*\*/); const t = (await d.usarComando(ana, geral, 'stats servidor', { ver: 'dias', periodo: 'd7' })).texto; assert.match(t, /Mais mensagens[\s\S]*\*\*70\*\*[\s\S]*Menos mensagens[\s\S]*\*\*0\*\*/); limpo(m);
  }));
  test('convites: soma usos, inclusive de convite de um uso que some', usar({}, async (m) => { m.cfg('geral', { imagens: false }); // aqui a conferência é do texto
    const { d, g, ana, mod, geral } = m; const inv = (u, o) => d.como(u, 'POST', `/channels/${geral.id}/invites`, { max_age: 0, unique: true, ...o }); const a = await inv(ana, { max_uses: 0 }); const b = await inv(mod, { max_uses: 1 }); await d.quieto(); await m.reiniciar();
    for (const [k, c] of [a, a, b].entries()) await d.entrarMembro(g, d.criarUsuario({ nome: `n${k}` }), { convite: c.code }); await m.rodarTarefas(); const t = (await d.usarComando(ana, geral, 'ranking', { tipo: 'convites', periodo: 'hoje' })).texto; assert.match(t, /ana\*\* · 2 pessoas/); assert.match(t, /mod\*\* · 1 pessoa/); limpo(m);
  }));
  test('privacidade apaga e para de contar; volta quando quiser', usar({}, async (m) => {
    const { d, ana, mod, geral } = m; await d.enviarMensagem(ana, geral, 'a'); await d.enviarMensagem(mod, geral, 'b'); const r = await d.usarComando(ana, geral, 'privacidade'); assert.ok(r.efemera); await d.clicar(ana, r, 'st:pv'); await d.enviarMensagem(ana, geral, 'c'); contagem(m).gravar(); assert.equal(linhaDe(m, ana).msgs, null);
    assert.doesNotMatch((await d.usarComando(mod, geral, 'ranking', { tipo: 'msgs' })).texto, /ana/); assert.match((await d.usarComando(mod, geral, 'stats membro', { pessoa: ana })).texto, /pediu para não/); await m.reiniciar(); await d.enviarMensagem(ana, geral, 'd'); contagem(m).gravar(); assert.equal(linhaDe(m, ana).msgs, null);
    const s = await d.usarComando(ana, geral, 'privacidade'); await d.clicar(ana, s, 'st:pv'); await d.enviarMensagem(ana, geral, 'e'); contagem(m).gravar(); assert.equal(linhaDe(m, ana).msgs, 1); limpo(m);
  }));
});

describe('ferramentas', () => {
  test('contadores: criar, atualizar, erros e remover', usar({}, async (m) => {
    const { d, g, admin, ana, geral } = m; const criar = (texto, o) => d.usarComando(admin, geral, 'contador criar', { texto, ...o }); const r = await criar('Membros: {membros} · Hoje: {msgs_hoje}'); assert.match(r.texto, /Contador criado/); const c = [...g.channels.values()].find((x) => x.name.startsWith('Membros:')); assert.ok(c); assert.ok(!d.tem(g, ana.id, 'Connect', c));
    await d.enviarMensagem(ana, geral, 'x'); await m.rodarTarefas(); assert.match(g.channels.get(c.id).name, /Hoje: 1$/); assert.match((await criar('sem nada')).texto, /Falta o número/); assert.match((await criar('{xyz}')).texto, /Não conheço/); assert.match((await criar('{meta}')).texto, /meta/); assert.match((await criar('{online}')).texto, /Presence/);
    await criar('{membros}/{meta} {faltam} {bots} {pessoas} {na_call} {call_semana} {impulsos} {canais} {cargos}', { meta: 100 }); await criar('Top {top_msgs} {top_call}'); await criar('{data} {hora} {dia_semana} {msgs_total} {call_total} {cargo}', { cargo: m.cargoMod }); assert.doesNotMatch([...g.channels.values()].map((x) => x.name).join(), /undefined|NaN|\{/); assert.ok([...g.channels.values()].some((x) => /ana/.test(x.name)));
    await d.usarComando(admin, geral, 'contador lista'); await d.usarComando(admin, geral, 'contador remover', { canal: c }); assert.ok(!g.channels.has(c.id)); limpo(m);
  }));
  test('cargo por atividade: dá, tira, respeita quem já tinha, inativos e cargo perigoso', usar({ antes: (d, g) => ({ ativo: d.criarCargo(g, { nome: 'Ativo' }), parado: d.criarCargo(g, { nome: 'Parado' }), topo: d.criarCargo(g, { nome: 'Topo' }) }) }, async (m) => {
    const { d, g, admin, ana, mod, dono, geral, voz, ativo, parado, topo } = m; const tem = (u, c) => g.members.get(u.id).roles.includes(c.id); g.members.get(dono.id).roles.push(ativo.id); await m.reiniciar(); await ligarCargos(m); somar(m, ana, geral, 1, { msgs: 50 }); somar(m, mod, voz, 1, { ativo: 3 * HORA });
    assert.match((await d.usarComando(admin, geral, 'cargo-atividade criar', { cargo: m.cargoMod, mensagens: 1 })).texto, /Não dá/); assert.match((await d.usarComando(admin, geral, 'cargo-atividade criar', { cargo: ativo })).texto, /pelo menos um/);
    const r = await d.usarComando(admin, geral, 'cargo-atividade criar', { cargo: ativo, mensagens: 50, horas: 3, juntar: 'ou' }); assert.match(r.texto, /2 pessoas agora/); assert.ok(tem(ana, ativo) && tem(mod, ativo)); await d.usarComando(admin, geral, 'cargo-atividade criar', { cargo: topo, top: 1 }); assert.ok(tem(ana, topo) && !tem(mod, topo));
    assert.match((await d.usarComando(admin, geral, 'cargo-atividade criar', { cargo: parado, mensagens: 1, dias: 10, inativos: true })).texto, /começa a valer/); d.avancar(9 * DIA); await m.rodarTarefas(); assert.ok(!tem(ana, ativo) && !tem(mod, ativo) && tem(dono, ativo), 'só tira de quem recebeu do bot'); assert.ok(!tem(ana, parado)); d.avancar(3 * DIA); await m.rodarTarefas(); assert.ok(tem(ana, parado) && tem(mod, parado));
    await d.usarComando(admin, geral, 'cargo-atividade lista'); await d.usarComando(admin, geral, 'cargo-atividade remover', { numero: 3, 'tirar-cargo': true }); assert.ok(!tem(ana, parado)); limpo(m);
  }));
  test('níveis: cria cargos, sobe trocando, acumula, conta dias no servidor e recusa lista errada', usar({}, async (m) => { m.cfg('geral', { imagens: false }); // aqui a conferência é do texto
    await ligarCargos(m); const { d, g, admin, ana, mod, geral, voz } = m; const cargo = (n) => [...g.roles.values()].find((r) => r.name === n); const tem = (u, n) => g.members.get(u.id).roles.includes(cargo(n)?.id); somar(m, ana, voz, 1, { ativo: 12 * HORA }); somar(m, mod, voz, 1, { ativo: 60 * HORA });
    const cmd = (niveis, o) => d.usarComando(admin, geral, 'cargo-atividade niveis', { niveis, ...o }); for (const x of ['Novato 10h', '10h', '10h A, 10h B', '1h X, 2h x', '0h Z']) { const n = g.roles.size; assert.match((await cmd(x)).texto, /⚠️/, x); assert.equal(g.roles.size, n); }
    assert.match((await cmd('50h Viciado, 10h Novato, 200 h = Lenda da Call')).texto, /Criei 3 cargos/); assert.ok(tem(ana, 'Novato') && !tem(ana, 'Viciado') && tem(mod, 'Viciado') && !tem(mod, 'Novato')); assert.equal(cargo('Lenda da Call').permissions, '0'); assert.ok(cargo('Lenda da Call').position >= cargo('Novato').position);
    somar(m, ana, voz, 0, { ativo: 40 * HORA }); await m.rodarTarefas(); assert.ok(tem(ana, 'Viciado') && !tem(ana, 'Novato')); await cmd('5 msgs Fala, 10 msgs Fala Muito', { contar: 'msgs', acumular: true }); somar(m, ana, geral, 0, { msgs: 11 }); await m.rodarTarefas(); assert.ok(tem(ana, 'Fala') && tem(ana, 'Fala Muito'));
    await cmd('7 dias Semana, 365 dias Veterano', { contar: 'servidor' }); assert.ok(tem(ana, 'Semana') && !tem(ana, 'Veterano')); assert.match((await d.usarComando(admin, geral, 'cargo-atividade lista')).texto, /quem chegou a 365 dias no servidor/); assert.match((await cmd('9h Novato')).texto, /já tem uma regra/); limpo(m);
  }));
  test('níveis prontos: cria os 12, troca de nível, põe insígnia, não repete e desfaz em grupo', usar({}, async (m) => {
    await ligarCargos(m); const { d, g, admin, ana, geral, voz } = m; const { PRONTOS } = require('../nucleo/niveis-prontos'); const { ICONES } = require('../nucleo/perfil-imagem'); const cargo = (n) => [...g.roles.values()].find((r) => r.name === n); const tem = (n) => g.members.get(ana.id).roles.includes(cargo(n)?.id);
    for (const e of Object.values(PRONTOS)) { const x = [...e.msgs, ...e.voz]; assert.equal(x.length, 12); assert.equal(new Set(x.map((q) => q.nome)).size, 12); for (const q of x) assert.ok(ICONES[q.arte] && q.min && q.cor, q.nome); }
    somar(m, ana, geral, 1, { msgs: 600 }); somar(m, ana, voz, 1, { ativo: 6 * HORA }); const n = g.roles.size; const r = await d.usarComando(admin, geral, 'cargo-atividade pronto', { estilo: 'plantao' }); assert.match(r.texto, /Criei 12 cargos/); assert.equal(g.roles.size, n + 12); assert.ok(tem('Rabisco') && !tem('Papo de Café') && tem('Fone Ligado')); assert.equal(cargo('Nunca Dorme').permissions, '0'); assert.equal(m.bot.db.get('SELECT COUNT(*) AS n FROM perfil_insignias').n, 12);
    assert.match((await d.usarComando(admin, geral, 'cargo-atividade pronto', { estilo: 'plantao', contar: 'voz' })).texto, /já tem uma regra/); assert.equal(g.roles.size, n + 12); somar(m, ana, voz, 0, { ativo: 30 * HORA }); await m.rodarTarefas(); assert.ok(tem('Luz Acesa') && !tem('Fone Ligado') && tem('Rabisco'));
    const { id } = m.bot.db.get('SELECT id FROM estatisticas_cargos WHERE cargo = ?', cargo('Luz Acesa').id); assert.match((await d.usarComando(admin, geral, 'cargo-atividade remover', { numero: id, grupo: true, 'tirar-cargo': true })).texto, /6 regras apagadas/); assert.ok(!tem('Luz Acesa') && tem('Rabisco')); assert.equal(m.bot.db.get('SELECT COUNT(*) AS n FROM estatisticas_cargos').n, 6);
    await d.usarComando(admin, geral, 'cargo-atividade pronto', { estilo: 'fofo', contar: 'msgs', acumular: true }); assert.ok(tem('Florzinha') && tem('Moranguinho')); limpo(m);
  }));
  test('ranking automático, painel vivo, inativos, exportar e zerar', usar({}, async (m) => {
    const { d, g, dono, admin, ana, geral, canais } = m; for (let k = 0; k < 400; k += 5) somar(m, ana, geral, k, { msgs: 3 }); m.cfg('estatisticas', { canalPosts: canais[0].id, horaPost: 0, postDiario: true }); await d.usarComando(admin, geral, 'estatisticas painel', { canal: canais[1], periodo: 'sempre' }); const painel = () => d.msgsDe(canais[1])[0];
    for (let k = 0; k < 40; k++) { d.avancar(DIA); somar(m, ana, geral, 1, { msgs: 1 }); await m.rodarTarefas(); } const p = d.msgsDe(canais[0]).map((x) => x.embeds[0].title); const n = (t) => p.filter((x) => x === t).length; assert.ok(n('Ranking do dia') >= 39); assert.ok(n('Ranking da semana') >= 5 && n('Ranking da semana') <= 7); assert.ok([1, 2].includes(n('Ranking do mês')), `${n('Ranking do mês')}`);
    const antes = JSON.stringify(painel().embeds); assert.match(antes, /280 mensagens/); await d.enviarMensagem(ana, geral, 'nova'); await m.rodarTarefas(); assert.match(JSON.stringify(painel().embeds), /281 mensagens/); const total = p.length; await m.rodarTarefas(); assert.equal(d.msgsDe(canais[0]).length, total, 'publicou de novo');
    const i = await d.usarComando(admin, geral, 'estatisticas inativos', { dias: 7 }); assert.match(i.texto, /nada registrado/); assert.doesNotMatch(i.texto, /\*\*ana\*\*/); const e = await d.usarComando(admin, geral, 'estatisticas exportar', { periodo: 'sempre' }); assert.match(e.mensagem.attachments[0].filename, /csv/);
    assert.match((await d.usarComando(admin, geral, 'estatisticas zerar')).texto, /Só o dono/); await d.clicar(dono, await d.usarComando(dono, geral, 'estatisticas zerar', { pessoa: admin }), 'Apagar'); assert.ok(linhaDe(m, ana).msgs); await d.clicar(dono, await d.usarComando(dono, geral, 'estatisticas zerar'), 'Apagar'); assert.equal(linhaDe(m, ana).msgs, null); limpo(m);
  }));
  test('importar mensagens antigas sem contar duas vezes, mesmo reiniciando', usar({ antes: (d, g, p) => ({}) }, async (m) => {
    const { d, admin, ana, geral, canais } = m; await m.bot.parar(); for (let k = 0; k < 230; k++) await d.enviarMensagem(ana, k % 3 ? geral : canais[0], `m${k}`, { esperar: false }); m.bot = null; const fs = require('node:fs'); fs.rmSync(`${m.pasta}/bot.db`); await dormir(20); d.avancar(5000); await m.ligarBot(); m.bot.mods.mapa.get('registros').espera.ms = 60; await d.enviarMensagem(ana, geral, 'ao vivo'); contagem(m).gravar(); assert.equal(linhaDe(m, ana).msgs, 1);
    assert.match((await d.usarComando(admin, geral, 'estatisticas importar')).texto, /Vou ler/); await dormir(250); await m.reiniciar(); const fim = () => m.bot.db.get('SELECT COUNT(*) AS n FROM estatisticas_importar WHERE feito = 0').n; for (let k = 0; k < 80 && fim(); k++) await dormir(100); assert.equal(fim(), 0); assert.equal(linhaDe(m, ana).msgs, 231); assert.match((await d.usarComando(admin, geral, 'estatisticas importar')).texto, /já contadas/); assert.equal(linhaDe(m, ana).msgs, 231); limpo(m);
  }));
  test('jogos e pessoas online com a opção ligada', async () => {
    process.env.PRESENCAS = '1'; try { await usar({}, async (m) => {
      m.cfg('geral', { imagens: false }); const { d, g, ana, mod, geral } = m; const estar = (u, status, jogo) => d.emitir('PRESENCE_UPDATE', { user: { id: u.id }, guild_id: g.id, status, activities: jogo ? [{ id: 'x', name: jogo, type: 0, created_at: 1 }] : [], client_status: {} }, { guild: g }); estar(ana, 'online', 'Minecraft'); estar(mod, 'dnd'); await d.quieto(); for (let k = 0; k < 3; k++) { await m.rodarTarefas(); d.avancar(5 * MIN); }
      assert.match((await d.usarComando(ana, geral, 'ranking', { tipo: 'jogos', periodo: 'hoje' })).texto, /Minecraft\*\* · 1\d min · 1 pessoa/); assert.match((await d.usarComando(ana, geral, 'stats servidor', { ver: 'status' })).texto, /1 online, 0 ausentes, 1 ocupados[\s\S]*\*\*2\*\*/); limpo(m);
    })(); } finally { delete process.env.PRESENCAS; }
  });
});
