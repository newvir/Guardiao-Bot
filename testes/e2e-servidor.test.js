// Modelos, canais arquivados, manutenção e cópia de cargos, com o bot de verdade contra o Discord falso.
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { textoDe, componentes } = require('./discord-falso');
const { MIN, HORA, DIA, usar, limpo, foto } = require('./apoio-e2e');
const { MODELOS } = require('../modulos/servidor');

const canalDe = (g, nome) => [...g.channels.values()].find((c) => c.name === nome);
const cargoDe = (g, nome) => [...g.roles.values()].find((r) => r.name === nome);
const abrirModelo = async (m, id, { equipe, atual, u = m.admin } = {}) => {
  const r = await m.d.usarComando(u, m.geral, 'modelos'); await m.d.escolher(u, r, 'sv:mod', id);
  if (equipe) await m.d.clicar(u, r, 'sv:equipe'); if (atual) await m.d.escolher(u, r, 'sv:atual', atual); return r;
};
const estado = (g) => JSON.stringify([...g.channels.values()].map((c) => [c.name, c.parent_id ?? null, [...c.permission_overwrites ?? []].filter((o) => o.allow !== '0' || o.deny !== '0').map((o) => [o.id, o.allow, o.deny]).sort()]).sort());

describe('modelos', () => {
  for (const id of Object.keys(MODELOS)) for (const equipe of [false, true]) test(`${id}${equipe ? ' com equipe' : ''}: cria tudo, sem emoji, e repetir não duplica`, usar({}, async (m) => {
    const { d, g, admin, ana } = m; await m.instalar(); const antes = new Set(g.channels.keys());
    const r = await abrirModelo(m, id, { equipe }); assert.match(r.texto, /\*\*Cria:\*\*/); assert.doesNotMatch(r.texto, /🔊|\{/u);
    if (!equipe) assert.doesNotMatch(r.texto, /Moderador|[Ee]quipe-/);
    const f = await d.clicar(admin, r, 'sv:criar'); assert.match(f.texto, /pronto/); assert.doesNotMatch(f.texto, /Falhou/);
    const novos = [...g.channels.values()].filter((c) => !antes.has(c.id)); assert.ok(novos.length >= 6);
    for (const c of novos) { assert.doesNotMatch(c.name, /\p{Extended_Pictographic}/u); if (/equipe|Equipe/.test(c.name) || c.name === 'Apoiadores' || g.channels.get(c.parent_id)?.name === 'Apoiadores') assert.ok(!m.ve(ana, c), c.name); else assert.ok(m.ve(ana, c), c.name); }
    if (canalDe(g, 'avisos')) assert.ok(!m.ve(ana, canalDe(g, 'avisos'), 'SendMessages')); assert.equal(Boolean(canalDe(g, 'equipe-conversa')), equipe); assert.ok(m.ve(ana, canalDe(g, 'comandos'), 'SendMessages'), 'falta o canal de comandos');
    if (equipe) { const c = cargoDe(g, 'Moderador'); assert.ok(c); }
    const n = g.channels.size; await d.clicar(admin, await abrirModelo(m, id, { equipe }), 'sv:criar'); assert.equal(g.channels.size, n); limpo(m);
  }));
  test('arquivar o atual guarda o histórico e desarquivar devolve', usar({}, async (m) => {
    const { d, g, admin, ana, geral, canais } = m; await m.instalar(); await d.enviarMensagem(ana, canais[0], 'lembrança'); const logs = m.cfg('geral').canalLogs;
    const f = await d.clicar(admin, await abrirModelo(m, 'simples', { atual: 'arquivar' }), 'Arquivar e criar'); assert.match(f.texto, /pronto/);
    assert.ok(!m.ve(ana, canais[0])); assert.ok(m.ve(admin, canais[0])); assert.equal(d.msgsDe(canais[0]).length, 1); assert.equal(g.channels.get(g.channels.get(canais[0].id).parent_id).name, 'Arquivados'); assert.notEqual(g.channels.get(g.channels.get(logs).parent_id).name, 'Arquivados');
    assert.equal([...g.channels.values()].filter((c) => c.name === 'geral').length, 2); await d.usarComando(admin, geral, 'canal desarquivar', { canal: canais[0] }); assert.ok(m.ve(ana, canais[0])); limpo(m);
  }));
  test('apagar: só o dono, com o nome certo; preserva equipe e verificação', usar({}, async (m) => {
    const { d, g, admin, dono, geral, canais, ana } = m; await m.instalar(); await d.clicar(admin, await d.usarComando(admin, geral, 'verificacao configurar'), 'Aplicar'); const e = m.ctx.verif(g.id); const n = g.channels.size;
    const ra = await abrirModelo(m, 'jogos', { atual: 'apagar' }); assert.match(ra.texto, /Só o dono/); assert.ok(!componentes(ra.mensagem).some((c) => c.label === 'Apagar e criar'));
    const r = await abrirModelo(m, 'jogos', { atual: 'apagar', u: dono }); assert.match(r.texto, /Mensagens não voltam/); const errado = await d.enviarModal(dono, await d.clicar(dono, r, 'Apagar e criar'), { v: 'outro' }); assert.match(errado.texto, /não confere/); assert.equal(g.channels.size, n);
    await d.enviarModal(dono, await d.clicar(dono, r, 'Apagar e criar'), { v: g.name }); await d.quieto(150);
    for (const c of [...canais, geral]) assert.ok(!g.channels.has(c.id), c.name); for (const id of [e.vozId, e.textoId, m.cfg('geral').canalLogs, m.cfg('atendimento').canal]) assert.ok(g.channels.has(id));
    assert.ok(canalDe(g, 'procurando-time')); assert.ok(!m.ve(ana, canalDe(g, 'procurando-time')), 'furou a verificação'); assert.match(d.caixaDeEntrada(dono).map(textoDe).join(), /Jogos pronto/); assert.ok(m.bot.db.get("SELECT 1 AS x FROM backup_copias WHERE nome LIKE 'antes do modelo%'")); limpo(m);
  }));
});

describe('arquivar canais', () => {
  test('ida e volta idêntica, categoria inteira, cargo liberado e canais intocáveis', usar({ antes: (d, g) => { const cat = d.criarCanal(g, { nome: 'Antiga', tipo: 4 }); const vip = d.criarCargo(g, { nome: 'VIP' }); return { cat, vip, x: d.criarCanal(g, { nome: 'x', pai: cat.id, overwrites: [{ id: vip.id, allow: ['ViewChannel', 'SendMessages'] }, { id: d.bot.id, type: 1, tipo: 1, allow: ['ViewChannel'] }, { id: g.id, deny: ['ViewChannel'] }] }), y: d.criarCanal(g, { nome: 'y', pai: cat.id }) }; } }, async (m) => {
    const { d, g, admin, ana, mod, geral, cat, vip, x, y, dono } = m; await m.instalar(); await d.darCargoComo(dono, g, ana, vip); m.cfg('servidor', { cargosArquivo: [m.cargoMod.id] });
    const antes = JSON.stringify([x, y].map((c) => [c.parent_id, [...g.channels.get(c.id).permission_overwrites].map((o) => [o.id, o.allow, o.deny]).sort()])); assert.ok(m.ve(ana, x));
    const r = await d.usarComando(admin, geral, 'canal arquivar', { canal: cat, motivo: 'velhos' }); assert.match(r.texto, /Arquivei 2 canais/); for (const c of [x, y]) { assert.ok(!m.ve(ana, c)); assert.ok(m.ve(mod, c)); assert.ok(m.ve(admin, c)); }
    assert.match((await d.usarComando(admin, geral, 'canal arquivar', { canal: x })).texto, /já está arquivado/); assert.match((await d.usarComando(admin, geral, 'canal arquivar', { canal: g.channels.get(m.cfg('geral').canalLogs) })).texto, /usado pelo bot/);
    await m.reiniciar(); const l = await d.usarComando(admin, geral, 'canal arquivados'); await d.escolher(admin, l, 'sv:des', [x.id, y.id]);
    assert.equal(JSON.stringify([x, y].map((c) => [g.channels.get(c.id).parent_id, [...g.channels.get(c.id).permission_overwrites].map((o) => [o.id, o.allow, o.deny]).sort()])), antes); limpo(m);
  }));
});

describe('servidor fechado', () => {
  for (const verif of [false, true]) test(`manutenção${verif ? ' com verificação +18' : ''}: só o aviso; reabrir devolve tudo, com reinício no meio`, usar({ antes: (d, g) => { const vip = d.criarCargo(g, { nome: 'VIP' }); return { vip, priv: d.criarCanal(g, { nome: 'priv', overwrites: [{ id: g.id, deny: ['ViewChannel'] }, { id: d.bot.id, type: 1, tipo: 1, allow: ['ViewChannel'] }, { id: vip.id, allow: ['ViewChannel'] }] }) }; } }, async (m) => {
    const { d, g, admin, ana, mod, geral, canais, vip, priv, dono, voz } = m; await m.instalar(); await d.darCargoComo(dono, g, ana, vip); m.cfg('geral', { cargosStaff: [m.cargoMod.id] });
    if (verif) { await d.clicar(admin, await d.usarComando(admin, geral, 'verificacao configurar', { prazo: 1, acao: 'expulsar' }), 'Aplicar'); await d.darCargoComo(dono, g, ana, g.roles.get(m.ctx.verif(g.id).verificadoId)); await d.darCargoComo(dono, g, mod, g.roles.get(m.ctx.verif(g.id).verificadoId)); }
    const antes = estado(g); await d.entrarVoz(g, ana, voz); const r = await d.usarComando(admin, geral, 'servidor manutencao', { mensagem: 'Já voltamos', duracao: '2h' }); assert.equal(estado(g), antes, 'mudou antes de confirmar');
    const f = await d.clicar(admin, r, 'Colocar em manutenção'); assert.match(f.texto, /Escondi/); assert.doesNotMatch(f.texto, /Continua visível/); const av = canalDe(g, 'manutenção');
    for (const c of g.channels.values()) assert.equal(m.ve(ana, c), c.id === av.id, `ana e ${c.name}`); assert.ok(m.ve(mod, canais[0])); assert.ok(!m.ve(mod, priv), 'equipe viu canal que não via'); assert.ok(m.ve(admin, geral)); assert.ok(!m.ve(ana, av, 'SendMessages')); assert.match(textoDe(d.msgsDe(av)[0]), /Já voltamos/); assert.ok(!g.voice_states?.has?.(ana.id));
    const novo = await d.criarCanalComo(admin, g, { name: 'nasceu', type: 0 }); await d.quieto(60); assert.ok(!m.ve(ana, g.channels.get(novo.id))); await d.como(admin, 'DELETE', `/channels/${novo.id}`);
    const rec = d.criarUsuario({ nome: 'recem' }); await d.entrarMembro(g, rec); assert.ok(m.ve(rec, av)); await m.reiniciar(); d.avancar(HORA * 1.5); await m.rodarTarefas(); assert.ok(m.ctx.fechado(g.id)); assert.ok(g.members.has(rec.id));
    assert.match((await d.usarComando(admin, geral, 'canal arquivar', { canal: canais[0] })).texto, /fechado/); assert.match((await d.usarComando(dono, geral, 'replicar exportar')).texto, /fechado/);
    d.avancar(HORA); await m.rodarTarefas(); assert.ok(!m.ctx.fechado(g.id)); assert.ok(!canalDe(g, 'manutenção')); assert.equal(estado(g), antes);
    await m.rodarTarefas(); assert.ok(g.members.has(rec.id), 'expulsou quem não pôde se verificar'); if (verif) { d.avancar(26 * HORA); await m.rodarTarefas(); assert.ok(!g.members.has(rec.id)); } limpo(m);
  }));
  test('arquivado com conversa: o canal vira histórico ao reabrir; falha parcial continua depois', usar({}, async (m) => {
    const { d, g, admin, ana, geral, canais } = m; await m.instalar(); const antes = estado(g); await d.clicar(admin, await d.usarComando(admin, geral, 'servidor arquivar', { conversa: true }), 'Arquivar servidor'); const av = canalDe(g, 'servidor-arquivado'); await d.enviarMensagem(ana, av, 'saudades'); assert.match((await d.usarComando(admin, geral, 'servidor status')).texto, /arquivado/); assert.match((await d.usarComando(admin, geral, 'servidor manutencao')).texto, /já está fechado/);
    d.falharProximas({ metodo: 'PUT|DELETE', rota: new RegExp(`channels/${canais[2].id}/permissions`), status: 500, code: 0, mensagem: 'x', vezes: 9 }); d.falharProximas({ metodo: 'DELETE', rota: new RegExp(`channels/${canais[2].id}/permissions`), status: 403, code: 50013, mensagem: 'Missing Permissions', vezes: 1 }); d.falharProximas({ metodo: 'PUT', rota: new RegExp(`channels/${canais[2].id}/permissions`), status: 403, code: 50013, mensagem: 'Missing Permissions', vezes: 1 });
    const r = await d.usarComando(admin, geral, 'servidor reabrir'); if (/incompleta/.test(r.texto)) { assert.ok(m.ctx.fechado(g.id)); assert.match((await d.usarComando(admin, geral, 'servidor reabrir')).texto, /reaberto/); }
    assert.ok(!m.ctx.fechado(g.id)); assert.ok(!m.ve(ana, av)); assert.equal(g.channels.get(g.channels.get(av.id).parent_id).name, 'Arquivados'); for (const c of [av, g.channels.get(g.channels.get(av.id).parent_id)]) g.channels.delete(c.id); assert.equal(estado(g), antes);
  }));
});

describe('canal que o bot não vê', () => {
  test('a prévia e o resultado avisam que ele continua visível', usar({ antes: (d, g) => ({ secreto: d.criarCanal(g, { nome: 'secreto', overwrites: [{ id: g.id, deny: ['ViewChannel'] }] }) }) }, async (m) => {
    const { d, admin, geral, g } = m; await m.instalar(); const r = await d.usarComando(admin, geral, 'servidor manutencao'); assert.match(JSON.stringify(r.mensagem.embeds), /Não consigo esconder/);
    await d.clicar(admin, r, 'Colocar em manutenção'); assert.match((await d.usarComando(admin, geral, 'servidor reabrir')).texto, /reaberto/); assert.ok(!m.ctx.fechado(g.id));
  }));
});

describe('copiar cargos', () => {
  test('promove, copia permissões pessoais, desfaz e respeita limites', usar({ antes: (d, g, p) => { const c = [1, 2, 3].map((n) => d.criarCargo(g, { nome: `C${n}`, posicao: 1 })); return { c, rui: p('rui', { cargos: c.slice(0, 2) }), bel: p('bel', { cargos: [c[2]] }) }; } }, async (m) => {
    const { d, g, admin, dono, mod, ana, geral, canais, c, rui, bel, cargoAdmin } = m; await m.instalar(); const cargos = (u) => [...g.members.get(u.id).roles].sort();
    await d.como(dono, 'PUT', `/channels/${canais[0].id}/permissions/${rui.id}`, { type: 1, allow: String(1n << 13n), deny: '0' }); await d.quieto(40);
    const r = await d.usarComando(admin, geral, 'copiar-cargos', { de: rui, para: bel }); assert.deepEqual(cargos(bel), [c[2].id]); const f = await d.clicar(admin, r, 'Aplicar'); assert.deepEqual(cargos(bel), c.map((x) => x.id).sort()); assert.ok(m.ve(bel, canais[0], 'ManageMessages'));
    assert.match((await d.forjar(m.pessoa('intruso'), { ...f.mensagem, channel_id: geral.id }, componentes(f.mensagem).find((c) => c.custom_id))).texto, /Só administradores/);
    await d.clicar(admin, f, 'Desfazer'); assert.deepEqual(cargos(bel), [c[2].id]); assert.ok(!m.ve(bel, canais[0], 'ManageMessages')); assert.ok(m.ve(rui, canais[0], 'ManageMessages'));
    await d.clicar(admin, await d.usarComando(admin, geral, 'copiar-cargos', { de: rui, para: bel, deixar_igual: true }), 'Aplicar'); assert.deepEqual(cargos(bel), c.slice(0, 2).map((x) => x.id).sort());
    const p = m.pessoa('outroadmin', { cargos: [cargoAdmin] }); await d.quieto(); const x = await d.usarComando(admin, geral, 'copiar-cargos', { de: p, para: ana }); assert.match(x.texto, /igual ou maior que o seu cargo/); assert.match(x.texto, /nada para mudar/); assert.match((await d.usarComando(admin, geral, 'copiar-cargos', { de: ana, para: p, deixar_igual: true })).texto, /igual ou maior/);
    const y = await d.usarComando(dono, geral, 'copiar-cargos', { de: p, para: ana }); assert.match(y.texto, /🚨.*Administrador/); await d.clicar(dono, y, 'Aplicar'); assert.deepEqual(cargos(ana), [cargoAdmin.id]);
    await d.clicar(admin, await d.usarComando(admin, geral, 'verificacao configurar'), 'Aplicar'); const vf = g.roles.get(m.ctx.verif(g.id).verificadoId); await d.darCargoComo(dono, g, rui, vf); assert.match((await d.usarComando(dono, geral, 'copiar-cargos', { de: rui, para: mod })).texto, /cada um precisa fazer a sua/);
  }));
});
