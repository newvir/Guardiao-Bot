// Anti-nuke, backup, réplica, /estrutura e verificação por voz, com o bot de verdade contra o Discord falso.
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { gunzipSync } = require('node:zlib');
const { textoDe, componentes, BOT_PERMS } = require('./discord-falso');
const R = require('./discord-falso/permissoes');
const { MIN, HORA, DIA, dormir, usar, limpo, defeitos, vezes, foto, golpe } = require('./apoio-e2e');

const { P } = R;
const canalDe = (g, nome) => [...g.channels.values()].find((c) => c.name === nome);
const cargoDe = (g, nome) => [...g.roles.values()].find((r) => r.name === nome);
const configurar = async (m, op = {}, u = m.admin, onde = m.geral) => m.d.clicar(u, await m.d.usarComando(u, onde, 'verificacao configurar', op), 'Aplicar');
// O que cada cargo, sozinho, pode em cada canal. Nomes no lugar de IDs, para comparar servidores.
function efetivo(d, g, { sem = [] } = {}) {
  const r = {}; const nome = (c) => `${c.parent_id ? `${g.channels.get(c.parent_id).name}/` : ''}${c.name}`;
  for (const cargo of g.roles.values()) for (const c of g.channels.values()) {
    if (sem.includes(cargo.name) || R.THREADS.includes(c.type)) continue;
    g.members.set('fantasma', { roles: cargo.id === g.id ? [] : [cargo.id] }); const p = R.doCanal(g, 'fantasma', c, 0); g.members.delete('fantasma');
    r[`${cargo.id === g.id ? '@everyone' : cargo.name} em ${nome(c)}`] = String(p);
  }
  return r;
}

describe('anti-nuke', () => {
  const invadido = async (m, n = 4) => { for (const c of m.canais.slice(0, n)) { try { await m.d.apagarCanalComo(m.admin, c, { esperar: false }); } catch (e) { return e.code; } await dormir(15); } await m.d.quieto(150); return null; };
  test('admin invadido perde os cargos; não decide sobre si; dono restaura e devolve', usar({}, async (m) => {
    const { d, g, dono, admin, ana, geral, canais, cargoAdmin } = m; await m.instalar(); const outro = m.pessoa('admin2', { cargos: [cargoAdmin] }); d.avancar(MIN);
    await d.enviarMensagem(ana, canais[0], 'oi'); const nomes = [...g.channels.values()].map((c) => c.name).sort();
    assert.ok([50001, 50013, null].includes(await invadido(m, 5))); await d.quieto(150);
    assert.deepEqual(g.members.get(admin.id).roles, []); assert.ok(g.members.has(admin.id)); const al = (await m.lerCanal('canalAlertas')).filter((x) => /Ataque contido/.test(textoDe(x))); assert.equal(al.length, 1); assert.ok(d.caixaDeEntrada(dono).some((x) => /Ataque contido/.test(textoDe(x))));
    // o causador, mesmo que alguém devolva Administrador a ele, é recusado
    const b = componentes(al[0]).find((c) => c.custom_id?.startsWith('an:restaurar')); g.members.get(admin.id).roles = [cargoAdmin.id]; assert.match((await d.forjar(admin, { ...al[0], channel_id: geral.id }, b)).texto, /suas próprias ações/); g.members.get(admin.id).roles = [];
    assert.match((await d.forjar(ana, { ...al[0], channel_id: geral.id }, b)).texto, /Só administradores/); assert.match((await d.clicar(outro, al[0], 'Devolver cargos (dono)')).texto, /Só o dono/);
    const pr = await d.clicar(dono, al[0], 'Restaurar o que foi apagado'); assert.match(pr.texto, /c1/); const fim = await d.clicar(dono, pr, 'an:restaurar2'); assert.match(fim.texto, /concluída/); assert.doesNotMatch(fim.texto, /falhas/);
    assert.deepEqual([...g.channels.values()].map((c) => c.name).sort(), nomes); await d.clicar(dono, al[0], 'Devolver cargos (dono)'); assert.deepEqual(g.members.get(admin.id).roles, [cargoAdmin.id]);
    assert.equal(m.casos(admin).length, 0); limpo(m);
  }));
  test('dono e cargo acima do bot: só alerta, explicando', usar({}, async (m) => {
    const { d, g, dono, admin, canais, cargoAdmin } = m; await m.instalar(); d.avancar(MIN); for (const c of canais.slice(0, 3)) await d.apagarCanalComo(dono, c, { esperar: false }); await d.quieto(150); assert.match((await m.alertas()).join('\n'), /conta do \*\*dono\*\*/);
    cargoAdmin.position = 30; d.emitir('GUILD_ROLE_UPDATE', { guild_id: g.id, role: cargoAdmin }, { guild: g }); await d.quieto(); for (const c of canais.slice(3, 6)) await d.apagarCanalComo(admin, c, { esperar: false }); await d.quieto(150);
    assert.deepEqual(g.members.get(admin.id).roles, [cargoAdmin.id]); assert.match((await m.alertas()).join('\n'), /acima do meu cargo/); limpo(m);
  }));
  test('bot malicioso é contido; abaixo do limite nada acontece', usar({}, async (m) => {
    const { d, g, dono, admin, canais, cargoAdmin } = m; await m.instalar(); d.avancar(MIN); const mau = await d.adicionarBot(dono, g, { nome: 'Mau', permissoes: ['Administrator'] });
    for (const c of canais.slice(0, 2)) await d.apagarCanalComo(admin, c); assert.deepEqual(g.members.get(admin.id).roles, [cargoAdmin.id]);
    for (const c of canais.slice(2, 5)) await d.apagarCanalComo(mau, c, { esperar: false }); await d.quieto(150);
    assert.ok(!d.tem(g, mau.id, 'ManageChannels')); await assert.rejects(d.apagarCanalComo(mau, canais[5]), 'ainda consegue apagar'); assert.match((await m.alertas()).join('\n'), /Ataque contido[^]*expulsei/); limpo(m, { api: [50013] }); // a recusa ao tirar Administrador é o que o teste provoca
  }));
  test('operações do próprio bot não disparam', usar({}, async (m) => {
    const { d, g, admin, dono, geral } = m; await m.instalar(); const r = await d.usarComando(dono, geral, 'antinuke'); for (const k of ['pessoas', 'resto']) await d.escolher(dono, r, `an:modo:${k}`, 'agir');
    for (const c of m.canais) await d.enviarMensagem(m.ana, c, `papo sobre ${c.name}`); await d.usarComando(admin, geral, 'limpar usuario', { usuario: m.ana }); await d.clicar(admin, await d.usarComando(admin, geral, 'trancar servidor', { motivo: 'x' }), 'Trancar tudo'); await d.usarComando(admin, geral, 'destrancar servidor'); await d.usarComando(admin, geral, 'panico ligar'); await d.usarComando(admin, geral, 'panico desligar');
    await configurar(m); await d.clicar(admin, await d.usarComando(admin, geral, 'verificacao remover'), 'Remover'); assert.equal(vezes(await m.alertas(), /surto #/), 0); assert.equal(m.bot.db.all('SELECT * FROM antinuke_surtos').length, 0); assert.ok(g.members.get(admin.id).roles.length); limpo(m);
  }));
});

describe('/backup', () => {
  test('depois de destruir e restaurar, tudo do bot funciona com os IDs novos', usar({ guild: { comunidade: true } }, async (m) => {
    const { d, g, dono, admin, mod, ana, geral, cargoMod } = m; await m.instalar(); const c0 = await d.usarComando(admin, geral, 'config'); await d.escolher(admin, c0, 'cfg:campo:geral', 'cargosStaff'); await d.escolher(admin, c0, 'cfg:valor:geral:cargosStaff', cargoMod);
    await configurar(m, { acesso_limitado: true }); const e0 = structuredClone(m.ctx.verif(g.id)); const vip = d.canal((await d.criarCanalComo(admin, g, { name: 'vip', type: 0 })).id).c; const cargo = await d.como(admin, 'POST', `/guilds/${g.id}/roles`, { name: 'VIP', permissions: '0' }); await d.darCargoComo(dono, g, ana, cargo);
    const preso = m.pessoa('preso'); await d.darCargoComo(dono, g, preso, cargo); await d.usarComando(admin, geral, 'punir quarentena', { usuario: preso, motivo: 'x' }); await d.usarComando(admin, geral, 'trancar canal', { canal: vip, motivo: 'x' });
    m.cfg('antinuke', { exclusoes: 'desligado' }); await d.usarComando(admin, geral, 'backup criar', { nome: 'bom' }); const antes = efetivo(d, g); d.avancar(MIN);
    const at = m.cfg('atendimento').canal; const alvos = [e0.vozId, e0.textoId, vip.id, at, m.cfg('geral').canalLogs, m.cfg('geral').canalAlertas, m.cfg('geral').categoriaStaff]; for (const id of alvos) await d.apagarCanalComo(dono, id, { esperar: false }); for (const x of [cargo, cargoMod, e0.verificadoId, e0.limitadoId]) await d.apagarCargoComo(dono, g, x, { esperar: false }); await d.quieto(100);
    const id = m.bot.db.get("SELECT id FROM backup_copias WHERE nome = 'bom'").id; const r = await d.usarComando(dono, geral, 'backup restaurar', { copia: id }); assert.match(r.texto, /a recriar/); const f = await d.clicar(dono, r, 'Restaurar'); assert.match(f.texto, /concluída/); assert.doesNotMatch(f.texto, /falhas/, f.texto);
    assert.deepEqual(efetivo(d, g), antes); const e = m.ctx.verif(g.id); for (const k of ['vozId', 'textoId']) { assert.notEqual(e[k], e0[k]); assert.ok(g.channels.has(e[k]), k); } for (const k of ['verificadoId', 'limitadoId']) assert.ok(g.roles.has(e[k]), k);
    // configuração, atendimento, verificação, tranca e quarentena
    const gg = m.cfg('geral'); for (const k of ['canalLogs', 'canalAlertas', 'categoriaStaff']) assert.ok(g.channels.has(gg[k]), k); assert.ok(gg.cargosStaff.every((x) => g.roles.has(x))); assert.ok(g.channels.has(m.cfg('atendimento').canal), 'atendimento aponta para canal apagado');
    const c = await d.usarComando(admin, geral, 'config'); assert.ok(!c.falhou); const nForuns = [...g.channels.values()].filter((x) => x.type === 15).length; await d.enviarDM(ana, 'socorro'); assert.equal([...g.channels.values()].filter((x) => x.type === 15).length, nForuns, 'criou outro fórum'); assert.ok([...g.channels.values()].some((x) => x.type === 11 && x.parent_id === m.cfg('atendimento').canal));
    assert.ok(g.members.get(ana.id).roles.includes(cargoDe(g, 'VIP').id)); await d.entrarVoz(g, ana, e.vozId); assert.ok(g.members.get(ana.id).roles.includes(e.verificadoId)); assert.ok(m.ve(ana, geral));
    assert.match((await d.usarComando(admin, geral, 'destrancar canal', { canal: canalDe(g, 'vip') })).texto, /🔓 1 canal com as permissões de antes/); assert.ok(d.tem(g, ana.id, 'SendMessages', canalDe(g, 'vip')) || !m.ve(ana, canalDe(g, 'vip'))); await d.usarComando(admin, geral, 'perdoar quarentena', { usuario: preso, motivo: 'ok' }); assert.deepEqual(g.members.get(preso.id).roles, [cargoDe(g, 'VIP').id]);
    assert.match((await d.usarComando(admin, geral, 'verificacao remover').then((x) => d.clicar(admin, x, 'Remover'))).texto, /removida/); assert.ok(mod); limpo(m);
  }));
});

describe('/replicar', () => {
  // A: completo. B: outro servidor do mesmo dono, no mesmo bot.
  const op = (cheio, permissoesBot = BOT_PERMS) => ({ guild: { comunidade: true }, antes: (d, g) => {
    const dono = d.usuarios.get(g.owner_id); const b = d.criarGuild({ nome: 'Destino', dono, comunidade: true, permissoesBot }); b._cargoBot.position = 20; const bGeral = d.criarCanal(b, { nome: 'geral' });
    if (cheio) { const v = d.criarCargo(b, { nome: 'Velho', permissoes: ['ViewChannel'] }); d.criarCanal(b, { nome: 'antigo', overwrites: [{ id: v.id, allow: ['ViewChannel'] }] }); d.criarCargo(b, { nome: 'VIP', permissoes: ['ViewChannel'], cor: 5 }); }
    const vip = d.criarCargo(g, { nome: 'VIP', permissoes: ['AddReactions'], posicao: 2, cor: 0xff0000 }); const musica = d.criarUsuario({ nome: 'Musica', bot: true }); const cm = d.criarCargo(g, { nome: 'Musica', permissoes: ['Connect', 'Speak', 'ViewChannel'], posicao: 4, managed: true, tags: { bot_id: musica.id } }); d.porMembro(g, musica, { cargos: [cm] });
    const cat = d.criarCanal(g, { nome: 'Clube', tipo: 4, overwrites: [{ id: g.id, deny: ['ViewChannel'] }, { id: vip.id, allow: ['ViewChannel', 'Connect'] }] });
    d.criarCanal(g, { nome: 'papo', pai: cat, overwrites: [{ id: g.id, deny: ['ViewChannel'] }, { id: vip.id, allow: ['ViewChannel'], deny: ['AttachFiles'] }], topic: 'veja discord.gg/segredo1', nsfw: true, rate_limit_per_user: 10 });
    d.criarCanal(g, { nome: 'Som', tipo: 2, pai: cat, overwrites: [{ id: cm.id, allow: ['Connect', 'Speak'] }, { id: g.id, deny: ['Connect'] }] }); d.criarCanal(g, { nome: 'ideias', tipo: 15, available_tags: [{ id: d.id(), name: 'Boa', moderated: false, emoji_id: null, emoji_name: null }] });
    return { b, bGeral, musica, cm, dono };
  } });
  const exportar = async (m) => { const { d, dono, geral, ana } = m; const r = await d.usarComando(dono, geral, 'replicar exportar'); assert.match(r.texto, /Servidor exportado/); const a = r.mensagem.attachments[0]; let dados = Buffer.from(await (await fetch(a.url)).arrayBuffer()); if (dados[0] === 0x1f) dados = gunzipSync(dados); assert.ok(ana); return { nome: a.filename, dados, json: JSON.parse(dados) }; };
  const prepararA = async (m) => { const { d, admin, geral, ana, dono } = m; await m.instalar(); const c = await d.usarComando(admin, geral, 'config'); await d.escolher(admin, c, 'cfg:campo:geral', 'cargosStaff'); await d.escolher(admin, c, 'cfg:valor:geral:cargosStaff', m.cargoMod); await configurar(m, { acesso_limitado: true, prazo: 72 }); await d.usarComando(admin, geral, 'punir avisar', { usuario: ana, motivo: 'motivo-secreto' }); await d.usarComando(admin, geral, 'nota adicionar', { usuario: ana, texto: 'nota-secreta' }); await d.como(dono, 'POST', `/channels/${geral.id}/invites`, { max_age: 0 }); m.cfg('atendimento', { conviteApelacao: 'https://discord.gg/segredo2' }); m.cfg('entrada', { idsProibidos: [ana.id], excecoes: [ana.id] }); };
  const montarEm = async (m, arq, botoes = []) => { const { d, dono, bGeral } = m; const r = await d.enviarModal(dono, await d.clicar(dono, await d.usarComando(dono, bGeral, 'replicar painel'), 'Montar aqui a partir de um arquivo'), { f: { nome: arq.nome, dados: arq.dados } }); assert.match(r.texto, /nada foi alterado/, r.texto); for (const b of botoes) { const x = await d.clicar(dono, r, `bk:rop:${/bk:rvai:(\w+)/.exec(JSON.stringify(r.mensagem.components))[1]}:${b}`); if (x.modal) await d.enviarModal(dono, x, { v: 'ADMINISTRADOR' }); } return r; };
  const conferirB = async (m, { sobras = [], sem = ['Admin'] } = {}) => {
    const { d, g, b } = m; const A = efetivo(d, g, { sem: ['Musica', 'BotTeste', ...sem] }); const B = efetivo(d, b); const dif = Object.keys(A).filter((k) => A[k] !== B[k]).map((k) => `${k}: ${B[k] === undefined ? 'NÃO EXISTE' : `falta ${Object.keys(P).filter((p) => (BigInt(A[k]) & ~BigInt(B[k])) & P[p])}; sobra ${Object.keys(P).filter((p) => (BigInt(B[k]) & ~BigInt(A[k])) & P[p])}`}`);
    assert.deepEqual(dif, []); const nomes = (x) => [...x.channels.values()].filter((c) => !R.THREADS.includes(c.type)).map((c) => `${c.type}:${c.name}:${c.nsfw}:${c.rate_limit_per_user ?? 0}`).sort(); assert.deepEqual(nomes(b).filter((x) => !sobras.some((s) => x.includes(s))), nomes(g));
    // verificação de ponta a ponta em B
    const e = m.ctx.verif(b.id); assert.ok(e?.ativo, 'verificação não ligou'); assert.equal(e.prazo, 72); const u = d.criarUsuario({ nome: 'novato' }); await d.entrarMembro(b, u); const vis = () => [...b.channels.values()].filter((c) => d.tem(b, u.id, 'ViewChannel', c)).map((c) => c.id).sort(); assert.deepEqual(vis(), [e.vozId, e.textoId].sort()); await d.entrarVoz(b, u, e.vozId); assert.ok(b.members.get(u.id).roles.includes(e.verificadoId)); assert.ok(d.tem(b, u.id, 'ViewChannel', canalDe(b, 'geral'))); assert.ok(!d.tem(b, u.id, 'ViewChannel', canalDe(b, 'papo')));
    const cfg = m.ctx.cfg(b.id, 'geral'); assert.equal(b.channels.get(cfg.canalLogs)?.name, 'bot-registros'); assert.deepEqual(cfg.cargosStaff.map((x) => b.roles.get(x)?.name), ['Moderador']);
  };
  test('o arquivo não leva convites, pessoas, casos nem token', usar(op(false), async (m) => {
    const { d, g, ana, admin, mod, dono, geral } = m; await prepararA(m); const { dados, json } = await exportar(m); const t = dados.toString();
    for (const x of [ana.id, admin.id, mod.id, dono.id]) assert.ok(!t.includes(x), 'ID de pessoa no arquivo'); assert.doesNotMatch(t, /segredo|secret[ao]|discord\.gg|token/i); assert.ok(!t.includes(d.token)); for (const i of g.invites.keys()) assert.ok(!t.includes(i)); assert.equal(Object.keys(json.membros ?? {}).length, 0);
    assert.match((await d.usarComando(admin, geral, 'replicar exportar', {}, { forcar: true })).texto, /Só o dono/); limpo(m);
  }));
  test('B vazio, modo Completar: igual a A, e o bot ausente recebe as exceções ao entrar', usar(op(false), async (m) => {
    const { d, b, dono, musica } = m; await prepararA(m); const arq = await exportar(m); const r = await montarEm(m, arq); assert.match(r.texto, /sem Administrador/); const f = await d.clicar(dono, r, 'Montar'); assert.match(f.texto, /Servidor montado/, f.texto); assert.match(f.texto, /Musica/); await conferirB(m);
    const cm = d.criarCargo(b, { nome: 'Musica', permissoes: ['Connect', 'Speak', 'ViewChannel'], managed: true, tags: { bot_id: musica.id } }); d.emitir('GUILD_ROLE_CREATE', { guild_id: b.id, role: cm }, { guild: b }); d.porMembro(b, musica, { cargos: [cm] }); d.auditar(b, 28, dono.id, musica.id); d.emitir('GUILD_MEMBER_ADD', { guild_id: b.id, ...d.membro(b, musica.id) }, { guild: b }); await d.quieto(100);
    const o = canalDe(b, 'Som').permission_overwrites.find((x) => x.id === cm.id); assert.ok(o && BigInt(o.allow) & P.Speak, 'exceção do bot não voltou'); assert.equal(vezes(await m.alertas(b), /surto #/), 0); limpo(m);
  }));
  test('B com conteúdo, Completar: aproveita, não apaga; nada de A muda', usar(op(true), async (m) => {
    const { d, g, b, dono } = m; await prepararA(m); const fa = foto(g); const arq = await exportar(m); const r = await montarEm(m, arq); if (/Ajustar o que já existe: não/.test(r.texto)) await d.clicar(dono, r, 'Ajustar o que já existe: não');
    const f = await d.clicar(dono, r, 'Montar'); assert.match(f.texto, /Servidor montado/, f.texto); assert.ok(canalDe(b, 'antigo')); assert.equal([...b.roles.values()].filter((x) => x.name === 'VIP').length, 1); await conferirB(m, { sobras: ['antigo'] }); assert.equal(foto(g), fa); limpo(m);
  }));
  test('B com conteúdo, Substituir: apaga só com o nome digitado e fica igual', usar(op(true, ['Administrator']), async (m) => {
    const { d, b, dono } = m; await prepararA(m); const arq = await exportar(m); const r = await montarEm(m, arq, ['admin', 'substituir']); const n = b.channels.size; await d.enviarModal(dono, await d.clicar(dono, r, 'Apagar tudo e montar'), { v: 'errado' }); assert.equal(b.channels.size, n);
    await d.enviarModal(dono, await d.clicar(dono, r, 'Apagar tudo e montar'), { v: 'Destino' }); await d.quieto(150); assert.ok(d.caixaDeEntrada(dono).some((x) => /Servidor montado/.test(textoDe(x))), d.caixaDeEntrada(dono).map(textoDe).join('\n')); assert.ok(!canalDe(b, 'antigo')); assert.ok(!cargoDe(b, 'Velho')); await conferirB(m, { sem: [] }); limpo(m);
  }));
  for (const [modo, ms] of [['Completar', 300], ['Substituir', 60], ['Substituir', 500]]) test(`bot desligado no meio (${modo}, ${ms} ms): continua sozinho ao religar`, usar(op(modo === 'Substituir', ['Administrator']), async (m) => {
    const { d, b, dono } = m; await prepararA(m); const arq = await exportar(m); const r = await montarEm(m, arq, modo === 'Substituir' ? ['admin', 'substituir'] : ['admin']);
    const confirma = modo === 'Substituir' ? await d.clicar(dono, r, 'Apagar tudo e montar') : null; d.latencia = 25;
    if (confirma) await d.enviarModal(dono, confirma, { v: 'Destino' }, { esperar: false }); else await d.clicar(dono, r, 'Montar', { esperar: false });
    for (let i = 0; i < 400 && !m.bot.db.get('SELECT 1 AS x FROM backup_montagem WHERE guild = ?', b.id); i++) await dormir(5); await dormir(ms); assert.equal(m.bot.db.get('SELECT estado FROM backup_montagem WHERE guild = ?', b.id)?.estado, 'rodando', 'a montagem já tinha acabado'); await m.bot.parar(); d.latencia = 0; await m.ligarBot(); m.bot.mods.mapa.get('registros').espera.ms = 60;
    for (let i = 0; i < 100 && m.bot.db.get('SELECT 1 AS x FROM backup_montagem WHERE guild = ?', b.id); i++) await dormir(100); assert.equal(m.bot.db.get('SELECT estado FROM backup_montagem WHERE guild = ?', b.id), undefined); await d.quieto(150); assert.ok(!canalDe(b, 'antigo')); await conferirB(m, { sem: [] }); assert.equal(new Set([...b.channels.values()].map((c) => `${c.parent_id}/${c.name}`)).size, b.channels.size, 'canal duplicado');
  }));
  test('arquivo corrompido ou malicioso é recusado ou limpo', usar(op(false), async (m) => {
    const { d, b, dono, bGeral } = m; await prepararA(m); const arq = await exportar(m); const tentar = (dados, nome = 'x.json') => d.usarComando(dono, bGeral, 'replicar montar', { arquivo: { nome, dados: Buffer.from(dados) } }); const antes = [foto(b), b.roles.size];
    for (const ruim of ['', '{', '[]', 'null', '{"formato":"bot-replica"}', arq.dados.subarray(0, 500), JSON.stringify({ ...arq.json, cargos: [{ id: '1' }] }), JSON.stringify({ ...arq.json, canais: Array(501).fill(arq.json.canais[0]) }), Buffer.from('1f8b0800', 'hex')]) { const r = await tentar(ruim); assert.match(r.texto, /⚠️/, `aceitou ${String(ruim).slice(0, 40)}`); }
    const j = structuredClone(arq.json); j.cargos.find((c) => c.id === j.guild.id).permissoes = String(P.Administrator | P.ViewChannel); j.replica.config = { ...j.replica.config, atendimento: { ativo: true, conviteApelacao: 'https://discord.gg/mal', canal: bGeral.id }, antinuke: { confianca: ['123456789012345678'], exclusoes: 'desligado' }, __proto__: { x: 1 } }; j.replica.icone = '../../x'; j.canais[0].nome = '@everyone';
    const r = await tentar(JSON.stringify(j)); assert.match(r.texto, /nada foi alterado/); assert.deepEqual([foto(b), b.roles.size], antes); await d.clicar(dono, r, 'Montar'); await d.quieto(100); assert.ok(!(BigInt(b.roles.get(b.id).permissions) & P.Administrator), '@everyone virou admin'); assert.deepEqual(m.ctx.cfg(b.id, 'antinuke').confianca, []); assert.ok(!/mal/.test(m.ctx.cfg(b.id, 'atendimento').conviteApelacao ?? '')); assert.notEqual(m.ctx.cfg(b.id, 'atendimento').canal, bGeral.id); assert.deepEqual(defeitos(m), []);
  }));
});

describe('verificação por voz', () => {
  test('arrastado não vale, recebe orientação e depois consegue sozinho', usar({}, async (m) => {
    const { d, g, ana, mod, admin, geral, voz } = m; await m.instalar(); await configurar(m, { acesso_limitado: true }); const e = m.ctx.verif(g.id); const vip = d.criarCargo(g, { nome: 'v', permissoes: ['ViewChannel', 'Connect', 'MoveMembers'] }); g.members.get(ana.id).roles = [vip.id]; g.members.get(mod.id).roles.push(vip.id);
    await assert.rejects(d.moverVoz(admin, g, ana, e.vozId), (x) => x.code === 40032); await d.entrarVoz(g, ana, voz); g.members.get(ana.id).roles = [];
    await d.moverVoz(admin, g, ana, e.vozId); assert.deepEqual(g.members.get(ana.id).roles, []); assert.equal(d.canalDeVoz(g, ana), null); assert.equal(d.caixaDeEntrada(ana).filter((x) => /por conta própria/.test(textoDe(x))).length, 1);
    await d.entrarVoz(g, ana, e.vozId); assert.ok(g.members.get(ana.id).roles.includes(e.verificadoId)); assert.ok(m.ve(ana, geral)); limpo(m);
  }));
  test('quarentena tira da chamada em curso e não deixa verificar', usar({}, async (m) => {
    const { d, g, ana, admin, geral, voz } = m; await m.instalar(); await configurar(m); const e = m.ctx.verif(g.id); await d.entrarVoz(g, ana, e.vozId); await d.entrarVoz(g, ana, voz);
    await d.usarComando(admin, geral, 'punir quarentena', { usuario: ana, motivo: 'x' }); assert.equal(d.canalDeVoz(g, ana), null, 'continuou na chamada'); await assert.rejects(d.entrarVoz(g, ana, e.vozId), /sem acesso/); assert.ok(!g.members.get(ana.id).roles.includes(e.verificadoId)); limpo(m);
  }));
});

describe('núcleo', () => {
  test('alerta cai nos registros se o canal de alertas sumiu', usar({}, async (m) => {
    const { d, g, dono } = m; await m.instalar(); m.cfg('antinuke', { exclusoes: 'desligado' }); await d.apagarCanalComo(dono, m.cfg('geral').canalAlertas); await m.ctx.alertar(m.gd(), 'Perdido?', 'x'); assert.match((await m.logs()).join(), /Perdido\?/); assert.ok(g);
  }));
  test('/permissoes e as operações grandes se enxergam', usar({}, async (m) => {
    const { d, g, admin, geral, canais, cargoMod } = m; const prev = async () => { const r = await d.usarComando(admin, geral, 'permissoes'); await d.escolher(admin, r, 'pp:cargos', cargoMod); await d.escolher(admin, r, 'pp:canais', canais); await d.escolher(admin, r, 'pp:acao', 'excl_canal'); await d.clicar(admin, r, 'pp:previa'); return r; };
    const r = await prev(); let solta; const trava = m.ctx.comTrava(g.id, 'teste', () => new Promise((ok) => { solta = ok; })); assert.match((await d.clicar(admin, r, 'pp:aplicar')).texto, /em andamento/); solta(); await trava;
    const r2 = await prev(); const p = d.clicar(admin, r2, 'pp:aplicar', { esperar: false }); for (let i = 0; i < 100 && !m.ctx.ocupado(g.id); i++) await dormir(1); assert.ok(m.ctx.ocupado(g.id)); await assert.rejects(m.ctx.comTrava(g.id, 'outra', async () => {}), /andamento/); await p; await d.quieto(); assert.ok(!m.ctx.ocupado(g.id));
  }));
  test('"Só o dono muda configurações"', usar({}, async (m) => {
    const { d, dono, admin, geral } = m; const a = await d.usarComando(admin, geral, 'config'); assert.match((await d.escolher(admin, a, 'cfg:campo:geral', 'soDono')).texto, /Só o dono do servidor liga/); assert.equal(m.cfg('geral').soDono, false);
    const o = await d.usarComando(dono, geral, 'config'); await d.escolher(dono, o, 'cfg:campo:geral', 'soDono'); assert.equal(m.cfg('geral').soDono, true); for (const c of ['config', 'instalar']) assert.match((await d.usarComando(admin, geral, c)).texto, /dono do servidor deixou/); assert.match((await d.escolher(admin, a, 'cfg:mod', 'antispam')).texto, /dono do servidor deixou/); assert.ok(!(await d.usarComando(dono, geral, 'config')).texto.includes('🔒 O dono')); assert.match((await d.usarComando(admin, geral, 'ajuda')).texto, /Ajuda/); limpo(m);
  }));
  test('quarentena sem Conectar ainda esconde; canal sem acesso é avisado', usar({ guild: { permissoesBot: BOT_PERMS & ~P.Connect }, antes: (d, g) => ({ secreto: d.criarCanal(g, { nome: 'secreto', overwrites: [{ id: g._cargoBot.id, deny: ['ManageRoles'] }] }) }) }, async (m) => {
    const { d, g, admin, ana, geral, secreto } = m; g.roles.get(g.id).permissions = String(BigInt(g.roles.get(g.id).permissions) & ~P.Connect); await m.reiniciar(); const t = await m.instalar(); assert.match(t, /Falta no meu cargo:\*\* Conectar/); assert.match(t, /não consigo esconder/); const r = await d.usarComando(admin, geral, 'punir quarentena', { usuario: ana, motivo: 'x' }); assert.ok(!m.ve(ana, geral)); assert.match(r.texto, new RegExp(`não esconde[^]*${secreto.id}`));
  }));
  test('/estrutura: cria em lote, clona, audita e desfaz', usar({ guild: { comunidade: true } }, async (m) => {
    const { d, g, admin, geral } = m; const f0 = foto(g); const r = await d.usarComando(admin, geral, 'estrutura'); await d.escolher(admin, r, 'es:acao', 'lote'); const pv = await d.enviarModal(admin, await d.clicar(admin, r, 'es:colar'), { v: '@ Membro #3498db\n[Clube] | ver: Membro\n# papo | lento: 5s\n🔊 Sala 9 | limite: 4\n💬 forum-x' }); assert.match(pv.texto, /5 itens a criar/); assert.match((await d.clicar(admin, r, 'es:vai')).texto, /5 itens feitos/); assert.ok(!m.ve(m.ana, canalDe(g, 'papo')));
    await d.escolher(admin, r, 'es:acao', 'clone'); await d.escolher(admin, r, 'es:v:categoria', canalDe(g, 'Clube')); await d.enviarModal(admin, await d.clicar(admin, r, 'es:previa'), { v: 'Clube 2' }); assert.match((await d.clicar(admin, r, 'es:vai')).texto, /4 itens feitos/); await d.escolher(admin, r, 'es:acao', 'auditoria'); await d.clicar(admin, r, 'es:inicio');
    for (let i = 0; i < 2; i++) { await d.clicar(admin, r, 'es:desfazer'); assert.match((await d.clicar(admin, r, 'es:vai')).texto, /✅/); } assert.equal(foto(g), f0); limpo(m);
  }));
});
void HORA; void DIA; void golpe;
