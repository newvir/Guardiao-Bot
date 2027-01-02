// Todos os módulos juntos, com o bot de verdade contra o Discord falso.
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { textoDe, componentes, BOT_PERMS } = require('./discord-falso');
const { P } = require('./discord-falso/permissoes');

const { MIN, HORA, DIA, dormir, usar, defeitos, limpo, vezes, foto, golpe, restantes } = require('./apoio-e2e');

describe('varredura', () => {
  test('todo comando e subcomando responde; todo botão nega quem não pode', usar({ guild: { comunidade: true } }, async (m) => {
    const { d, g, admin, dono, mod, ana, geral, canais } = m;
    await m.instalar();
    const feitos = new Set(); const vistos = []; const p = (n) => m.pessoa(n);
    const cmd = async (u, nome, op = {}, extra = {}) => {
      const r = await d.usarComando(u, extra.em ?? geral, nome, op, extra); feitos.add(nome);
      assert.ok(!r.falhou, `/${nome} ficou sem resposta`); assert.ok(r.modal || r.texto || r.mensagem?.attachments.length, `/${nome} respondeu vazio`);
      if (!extra.recusa) assert.doesNotMatch(r.texto, /^⚠️/, `/${nome}: ${r.texto}`); else assert.match(r.texto, extra.recusa);
      if (r.mensagem) vistos.push(structuredClone({ ...r.mensagem, _interacao: undefined }));
      return r;
    };
    await cmd(admin, 'config'); await cmd(mod, 'ajuda'); await cmd(admin, 'modulos'); await cmd(admin, 'instalar'); await cmd(admin, 'permissoes');
    await cmd(admin, 'painel-simples', { cargo_x: d.criarCargo(g, { nome: 'x' }), cargo_y: d.criarCargo(g, { nome: 'y' }) }, { recusa: /./ });
    // chamadas
    await cmd(admin, 'chamadas criar', { nome: 'Xadrez', tipo: 'chat' }); { const r = d.criarCargo(g, { nome: 'Dama', posicao: 1 }); await cmd(admin, 'chamadas adicionar', { cargo: r, tipo: 'jogo', vagas: 1 }); await cmd(admin, 'chamadas remover', { cargo: r }); } const praca = await d.como(admin, 'POST', `/guilds/${g.id}/channels`, { name: 'praca', type: 0 }); await d.quieto(); await cmd(admin, 'chamadas painel', { canal: g.channels.get(praca.id) }); await cmd(mod, 'chamadas ver'); await cmd(mod, 'chamadas bloquear', { pessoa: p('chato'), dias: 1 });
    await cmd(ana, 'chamar', { tag: [...g.roles.values()].find((x) => x.name === 'Xadrez').id });
    // moderação
    const alvos = Object.fromEntries(['avisar', 'silenciar', 'expulsar', 'banir', 'softban', 'quarentena'].map((s) => [s, p(`alvo-${s}`)]));
    for (const [s, u] of Object.entries(alvos)) assert.match((await cmd(admin, `punir ${s}`, { usuario: u, motivo: 'teste' })).texto, /Caso/);
    const menor = await cmd(admin, 'punir menor-de-idade', { usuario: p('menor') }); await d.clicar(admin, menor, 'Banir com prazo');
    await cmd(admin, 'perdoar banimento', { id: alvos.banir.id, motivo: 'ok' }); await cmd(admin, 'perdoar silenciamento', { usuario: alvos.silenciar, motivo: 'ok' }); await cmd(admin, 'perdoar quarentena', { usuario: alvos.quarentena, motivo: 'ok' }); await cmd(admin, 'caso anular', { numero: 1, motivo: 'ok' });
    await cmd(mod, 'historico', { usuario: alvos.banir }); await cmd(admin, 'caso ver', { numero: 2 }); await cmd(admin, 'caso editar', { numero: 2, motivo: 'novo' }); await cmd(admin, 'caso anular', { numero: 2, motivo: 'erro' });
    await cmd(mod, 'nota adicionar', { usuario: ana, texto: 'nota' }); await cmd(mod, 'nota listar', { usuario: ana }); await cmd(mod, 'nota apagar', { numero: 1 });
    for (const t of ['um', 'dois']) await d.enviarMensagem(ana, canais[0], t);
    await cmd(admin, 'limpar canal', { quantidade: 5, canal: canais[0] }); assert.equal(d.msgsDe(canais[0]).length, 0); await d.enviarMensagem(ana, canais[1], 'tchau pessoal'); await cmd(admin, 'limpar usuario', { usuario: ana }); assert.equal(d.msgsDe(canais[1]).length, 0);
    const cat = d.canal((await d.criarCanalComo(admin, g, { name: 'Cat', type: 4 })).id).c; await d.criarCanalComo(admin, g, { name: 'filho', type: 0, parent_id: cat.id });
    await cmd(admin, 'trancar canal', { motivo: 'x', canal: canais[2] }); await cmd(admin, 'destrancar canal', { canal: canais[2] }); await cmd(admin, 'trancar categoria', { categoria: cat, motivo: 'x' }); await cmd(admin, 'destrancar categoria', { categoria: cat });
    await d.clicar(admin, await cmd(admin, 'trancar servidor', { motivo: 'x' }), 'Trancar tudo'); await cmd(admin, 'destrancar servidor');
    await cmd(admin, 'equipe resumo');
    await cmd(mod, 'limpar painel'); await cmd(mod, 'Punir', {}, { alvo: ana }); await cmd(mod, 'Ver histórico', {}, { alvo: ana }); await cmd(mod, 'Apagar daqui para baixo', {}, { alvo: await d.enviarMensagem(ana, canais[4], 'daqui') });
    const nick = p('nick', { apelido: '𝓑𝓲𝓪' }); await cmd(admin, 'apelido mudar', { usuario: ana, apelido: 'Aninha' }); await cmd(admin, 'apelido limpar', { usuario: ana }); await cmd(admin, 'apelido corrigir-todos'); await cmd(admin, 'apelido corrigir', { usuario: nick }); await d.usarComando(admin, geral, 'punir banir', { usuario: p('banido'), motivo: 'x' }); await cmd(mod, 'banidos');
    await cmd(admin, 'lento', { tempo: '10s', canal: canais[4] }); const sala = d.canal((await d.criarCanalComo(admin, g, { name: 'Outra', type: 2 })).id).c; const falante = p('falante'); await d.entrarVoz(g, falante, m.voz);
    await cmd(admin, 'voz mover', { usuario: falante, para: sala }); await cmd(admin, 'voz mover-todos', { de: sala, para: m.voz }); await cmd(admin, 'voz mutar', { usuario: falante }); await cmd(admin, 'voz desmutar', { usuario: falante }); await cmd(admin, 'voz desconectar', { usuario: falante });
    const cor = d.canal(geral.id).g.roles.get((await d.como(admin, 'POST', `/guilds/${g.id}/roles`, { name: 'Cor', permissions: '0' })).id); await cmd(admin, 'cargo dar', { usuario: ana, cargo: cor, duracao: '1h' }); await cmd(admin, 'cargo temporarios'); await cmd(admin, 'cargo tirar', { usuario: ana, cargo: cor });
    await cmd(admin, 'cargo-automatico adicionar', { cargo: cor }); await cmd(admin, 'cargo-automatico lista'); await cmd(admin, 'cargo-automatico remover', { cargo: cor });
    await d.escolher(admin, await cmd(admin, 'menu-cargos criar', { titulo: 'Cores' }), 'cg:cargos', [cor.id]); await cmd(admin, 'menu-cargos lista'); await cmd(admin, 'menu-cargos editar', { numero: 1 }); await cmd(admin, 'menu-cargos apagar', { numero: 1 });
    const ruim = await d.enviarMensagem(p('ruim'), canais[3], 'xingamento feio'); await d.enviarModal(ana, await cmd(ana, 'Denunciar mensagem', {}, { alvo: ruim }), { motivo: 'ofensa' }); await d.enviarModal(ana, await cmd(ana, 'Denunciar usuário', {}, { alvo: ruim.author }), { motivo: 'ofensa' });
    // anti-spam e entrada
    await cmd(mod, 'antispam status'); await cmd(mod, 'antispam testar', { texto: 'veja https://dlscord-nitro.com @everyone' });
    await d.clicar(admin, await cmd(admin, 'marcacoes auditar'), 'Corrigir'); await d.clicar(admin, await cmd(admin, 'marcacoes desfazer'), 'Desfazer');
    await cmd(mod, 'suspeito', { membro: ana }); await cmd(mod, 'panico ligar'); await cmd(mod, 'panico status'); await cmd(mod, 'panico desligar');
    await d.entrarMembro(g, d.criarUsuario({ nome: 'recem', idadeConta: DIA })); await cmd(admin, 'limpar-raid', { minutos: 5, acao: 'kick' });
    // atendimento, registros, arquivo
    await cmd(mod, 'atendimento abrir', { usuario: ana, mensagem: 'oi' }); await cmd(mod, 'atendimento lista'); await cmd(mod, 'atendimento transcricao', { usuario: ana, formato: 'html' }); await cmd(mod, 'atendimento bloquear', { usuario: ana, motivo: 'chega', duracao: '1h' }); await cmd(mod, 'atendimento desbloquear', { usuario: ana }); await cmd(mod, 'atendimento fechar', { usuario: ana });
    await cmd(dono, 'atendimento ligar-apelacao', { servidor: 'nada' }, { recusa: /Não achei/ }); await cmd(dono, 'atendimento desligar-apelacao'); assert.deepEqual(await d.autocompletar(dono, geral, 'atendimento ligar-apelacao', { servidor: '' }, 'servidor'), []);
    await cmd(admin, 'auditoria', { periodo: '30d' });
    await cmd(admin, 'bumps configurar'); await cmd(admin, 'bumps ranking'); await cmd(ana, 'bumps proximo'); await cmd(ana, 'bumps avisar-me'); await cmd(admin, 'bumps importar', { canal: canais[2] }); await cmd(mod, 'ataques ver'); await cmd(mod, 'ataques testar', { texto: 'oi' }); await cmd(mod, 'ataques historico'); await cmd(admin, 'ataques regra-criar', { nome: 'x', trechos: 'trecho proibido', acao: 'avisar' }); await cmd(admin, 'ataques regra-lista'); await cmd(ana, 'minhas-tags'); await cmd(mod, 'punidos'); await cmd(admin, 'trancar canal', { motivo: 'x', canal: canais[2], duracao: '1h' }); await cmd(mod, 'trancar lista'); await cmd(admin, 'destrancar canal', { canal: canais[2] }); await cmd(admin, 'atendimento painel'); await cmd(ana, 'falar-com-equipe'); await cmd(admin, 'cargo varios', { cargo: cor, acao: 'dar' });
    await cmd(admin, 'meu-modelo exemplo'); await cmd(admin, 'meu-modelo usar'); await cmd(admin, 'meu-modelo enviar', { arquivo: { nome: 'm.json', dados: Buffer.from('{"canais":["x"]}') } });
    const ponto = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'); await d.clicar(dono, await cmd(dono, 'emoji enviar', { arquivo: { nome: 'ponto.png', dados: ponto } }), 'ej:criar'); await d.quieto();
    await cmd(dono, 'emoji lista'); await cmd(dono, 'emoji baixar'); await cmd(dono, 'emoji renomear', { emoji: 'ponto', nome: 'ponta' }); await cmd(dono, 'emoji trocar', { emoji: 'ponta', imagem: { nome: 'b.png', dados: ponto } }); await cmd(dono, 'emoji apagar');
    await cmd(admin, 'casal pessoas', { uma: admin, outra: m.mod }); await cmd(admin, 'casal painel', { qual: 'lista' }); await cmd(admin, 'casal montar'); await cmd(admin, 'casal musica', {}).catch(() => {});
    await cmd(admin, 'automacao criar', { pronta: 'votar' }); await cmd(admin, 'automacao lista'); await cmd(admin, 'automacao editar', { numero: 1 }); await cmd(admin, 'formulario criar', { nome: 'Equipe' }); await cmd(admin, 'formulario lista'); await cmd(admin, 'formulario editar', { numero: 1 }); await cmd(admin, 'formulario respostas', { numero: 1 }); await cmd(ana, 'privacidade');
    await cmd(admin, 'sala configurar'); await cmd(ana, 'sala ajustar', {}, { recusa: /Entre na sua sala/ }); await cmd(admin, 'sala desligar'); await cmd(mod, 'evento criar', { titulo: 'Noite', quando: '3h' }); await cmd(ana, 'evento lista'); await cmd(mod, 'evento cancelar', { numero: 1 });
    await cmd(mod, 'sorteio criar', { premio: 'Nitro', duracao: '1h' }); await cmd(mod, 'sorteio lista'); await cmd(mod, 'sorteio refazer', { numero: 1 }, { recusa: /não terminou/ }); await cmd(mod, 'sorteio sortear-ja', { numero: 1 }); await cmd(mod, 'sorteio cancelar', { numero: 1 }, { recusa: /já acabou/ });
    await cmd(dono, 'arquivo ligar'); await cmd(dono, 'arquivo status'); await cmd(dono, 'arquivo configurar', { guardar_por_dias: 30, alternar_canal: canais[5], alternar_pessoa: ana }); await cmd(dono, 'arquivo exportar'); await cmd(dono, 'arquivo apagar-dados'); await cmd(dono, 'arquivo desligar');
    // verificação por último: ela esconde os canais
    await cmd(admin, 'verificacao status', {}, { recusa: /não está configurada/ });
    await d.clicar(admin, await cmd(admin, 'verificacao configurar', { acesso_limitado: true }), 'Aplicar'); await cmd(admin, 'verificacao status'); await cmd(admin, 'verificacao bots'); await cmd(admin, 'verificacao aprovar', { pessoa: p('sem-microfone'), motivo: 'vi pela câmera' }); await cmd(admin, 'verificacao canal-livre', { canal: canais[4], liberar: true }); await cmd(admin, 'verificacao reverificar', { membro: ana }); await d.clicar(admin, await cmd(admin, 'verificacao remover'), 'Remover');

    const todos = [...m.bot.mods.mapa.values()].filter((x) => !['estrutura', 'backup', 'antinuke', 'servidor', 'visual', 'estatisticas', 'boasvindas', 'aniversarios', 'comunidade', 'automacao', 'perfil', 'montagem', 'recepcao'].includes(x.nome)).flatMap((x) => x.comandos.flatMap((c) => { const j = c.dados.toJSON(); const s = j.options?.filter((o) => o.type === 1) ?? []; return s.length ? s.map((o) => `${j.name} ${o.name}`) : [j.name]; }));
    assert.deepEqual(todos.filter((x) => !feitos.has(x)), [], 'comandos não testados');
    limpo(m);

    // Quem não é da equipe clica em tudo que apareceu, inclusive nos canais da staff.
    for (const c of g.channels.values()) for (const x of d.msgsDe(c, (y) => y.author.id === d.bot.id && y.components.length)) if (x.channel_id) vistos.push(x);
    const estado = () => foto(g) + JSON.stringify([[...g.members].map(([id, x]) => [id, x.roles, x.communication_disabled_until]), [...g.bans], m.bot.db.all('SELECT * FROM config'), m.bot.db.all('SELECT COUNT(*) AS n FROM casos')]);
    let n = 0; const ja = new Set();
    for (const x of vistos) for (const c of componentes(x).filter((y) => y.custom_id && y.type !== 1)) {
      const k = c.custom_id.replace(/\d{17,20}|:[a-z0-9]{10,}/g, '#'); if (ja.has(k) || /^(vf:cargo|limitado|en:des|ch:|ev:|so:|at:falar|st:pv|dd:)/.test(k)) continue; ja.add(k); n++;
      const antes = estado(); const r = await d.forjar(ana, { ...x, channel_id: geral.id }, c);
      assert.ok(r.tipo, `${c.custom_id} não respondeu`); if (c.custom_id !== 'cfg:ajuda') { assert.equal(r.modal, null, `${c.custom_id} abriu modal para quem não pode`); assert.match(r.texto, /Só |permissão|expirad|equipe|^Cancelado|de quem usou/, `${c.custom_id}: ${r.texto}`); }
      assert.equal(estado(), antes, `${c.custom_id} mudou algo`);
    }
    assert.ok(n > 40, `só ${n} componentes`); assert.deepEqual(defeitos(m), []);
  }));
  test('/instalar sem Comunidade explica que o atendimento não é fórum', usar({}, async (m) => {
    const t = await m.instalar(); const c = m.g.channels.get(m.cfg('atendimento').canal);
    assert.equal(c.type, 0); assert.match(t, /Comunidade/); assert.match(t, /fórum/i);
    assert.doesNotMatch(await m.instalar(), /⚠️.*Comunidade.*⚠️/s);
  }));
});

describe('golpe em vários canais', () => {
  test('5 canais: um kick, DM antes, convite certo, tudo apagado; volta e repete sem convite', usar({}, async (m) => {
    const { d, g, ana, canais } = m; await m.instalar(); await golpe(m, ana, canais.slice(0, 5));
    assert.deepEqual(m.casos(ana).map((c) => c.tipo), ['kick']); assert.ok(!g.members.has(ana.id)); assert.deepEqual(restantes(m, ana, canais), []);
    assert.equal(d.requisicoes.filter((r) => r.metodo === 'DELETE' && r.rota.endsWith(`/members/${ana.id}`)).length, 1);
    const iDM = d.eventos.findIndex((e) => e.t === 'MESSAGE_CREATE' && !e.guild); const iSai = d.eventos.findIndex((e) => e.t === 'GUILD_MEMBER_REMOVE'); assert.ok(iDM >= 0 && iDM < iSai, 'a DM saiu depois');
    const dm = d.caixaDeEntrada(ana).map(textoDe).join('\n'); assert.match(dm, /invadida/); const code = /discord\.gg\/(\w+)/.exec(dm)[1]; const inv = g.invites.get(code);
    assert.deepEqual([inv.max_uses, inv.max_age], [1, 604800]);
    d.avancar(HORA); await d.entrarMembro(g, ana, { convite: code }); assert.equal(g.invites.size, 0);
    await golpe(m, ana, canais.slice(0, 5)); assert.deepEqual(m.casos(ana).map((c) => c.tipo), ['kick', 'kick']); assert.equal(g.invites.size, 0); assert.match(textoDe(d.caixaDeEntrada(ana).at(-1)), /não há convite/);
    const logs = await m.logs(); assert.equal(vezes(logs, /Caso #\d+ · Expulsão/), 2); assert.equal(vezes(logs, /fora do bot/), 0); limpo(m);
  }));
  test('3 canais não punem; staff não é punida e a equipe é avisada', usar({}, async (m) => {
    const { g, ana, mod, canais } = m; await m.instalar();
    await golpe(m, ana, canais.slice(0, 3)); assert.ok(g.members.has(ana.id)); assert.equal(restantes(m, ana, canais).length, 3);
    await golpe(m, mod, canais); assert.ok(g.members.has(mod.id)); assert.equal(m.casos(mod).length, 0); assert.equal(restantes(m, mod, canais).length, 6); assert.equal(vezes(await m.alertas(), /Alguém da equipe postou/), 1); limpo(m);
  }));
  test('kick recusado: convite cancelado, pessoa silenciada e equipe avisada', usar({}, async (m) => {
    const { d, g, ana, canais } = m; await m.instalar(); d.falharProximas({ metodo: 'DELETE', rota: /\/members\/\d+$/, status: 403, code: 50013, mensagem: 'Missing Permissions', vezes: 9 });
    await golpe(m, ana, canais.slice(0, 5)); assert.ok(g.members.has(ana.id)); assert.equal(g.invites.size, 0, 'convite sobrou'); assert.ok(g.members.get(ana.id).communication_disabled_until); assert.equal(vezes(await m.alertas(), /não consegui expulsar/), 1); assert.deepEqual(restantes(m, ana, canais), []);
  }));
  test('gateway atrasado e mensagens ao mesmo tempo ainda dão um kick só', usar({ servidor: { atrasoGateway: 25 } }, async (m) => {
    const { d, ana, canais } = m; await m.instalar(); await Promise.all(canais.map((c) => d.enviarMensagem(ana, c, 'Ganhe nitro grátis agora mesmo aqui https://golpe-legal.com/x', { esperar: false }))); await d.quieto(200);
    assert.equal(m.casos(ana).length, 1); assert.deepEqual(restantes(m, ana, canais), []);
  }));
});

describe('marcações e pontos', () => {
  test('@everyone de membro é apagado e escala de aviso até expulsão; staff passa', usar({}, async (m) => {
    const { d, g, ana, mod, geral } = m; await m.instalar();
    for (let n = 0; n < 5 && g.members.has(ana.id); n++) { d.avancar(11 * MIN); await d.enviarMensagem(ana, geral, `@everyone olha ${n}`); await d.quieto(60); }
    assert.deepEqual(m.casos(ana).filter((c) => c.origem === 'antispam').map((c) => c.tipo), ['aviso', 'timeout', 'timeout', 'kick']); assert.deepEqual(restantes(m, ana, [geral]), []);
    const x = await d.enviarMensagem(mod, geral, '@everyone aviso da equipe'); assert.ok(d.msgsDe(geral).includes(x)); assert.equal(m.casos(mod).length, 0); assert.equal(vezes(await m.alertas(), /consegue marcar @everyone/), 1); limpo(m);
  }));
  test('editar a mensagem para incluir @everyone ou palavra proibida também é pego', usar({}, async (m) => {
    const { d, ana, geral } = m; await m.instalar(); m.cfg('antispam', { palavras: ['palavrão'] });
    for (const t of ['@everyone', 'seu p4lavrão']) { const x = await d.enviarMensagem(ana, geral, 'bom dia'); d.avancar(20_000); await d.editarMensagem(ana, x, t); assert.ok(!d.msgsDe(geral).some((y) => y.id === x.id), t); }
    limpo(m);
  }));
});

describe('menor de idade', () => {
  test('ban de 1 ano com DM antes; sai sozinho mesmo com o bot reiniciado', usar({}, async (m) => {
    const { d, g, admin, ana, geral } = m; await m.instalar();
    const r = await d.usarComando(admin, geral, 'punir menor-de-idade', { usuario: ana }); assert.match(r.texto, /Não peça documento/); await d.clicar(admin, r, 'Banir com prazo');
    assert.ok(g.bans.has(ana.id)); assert.match(textoDe(d.caixaDeEntrada(ana)[0]), /maiores de 18[\s\S]*retirado automaticamente/); assert.ok(d.eventos.findIndex((e) => e.t === 'MESSAGE_CREATE' && !e.guild) < d.eventos.findIndex((e) => e.t === 'GUILD_BAN_ADD'));
    d.avancar(200 * DIA); await m.rodarTarefas(); await m.reiniciar(); assert.ok(g.bans.has(ana.id)); d.avancar(164 * DIA); await m.rodarTarefas(); assert.ok(g.bans.has(ana.id)); d.avancar(1.1 * DIA); await m.rodarTarefas(); assert.ok(!g.bans.has(ana.id));
    await d.entrarMembro(g, ana); assert.ok(g.members.has(ana.id)); assert.deepEqual(m.casos(ana).map((c) => c.tipo), ['ban', 'desban']); limpo(m);
  }));
});

describe('atendimento', () => {
  const topicoDe = (m, u) => m.g.channels.get(m.bot.db.get('SELECT topico FROM atendimento_conversas WHERE guild = ? AND usuario = ?', m.g.id, u.id)?.topico);
  for (const comunidade of [true, false]) test(`conversa completa ${comunidade ? 'em fórum' : 'sem Comunidade, em canal de texto'}`, usar({ guild: { comunidade } }, async (m) => {
    const { d, g, ana, mod, admin } = m; await m.instalar(); await d.usarComando(admin, m.geral, 'config').then(async (r) => { await d.escolher(admin, r, 'cfg:campo:geral', 'cargosStaff'); await d.escolher(admin, r, 'cfg:valor:geral:cargosStaff', m.cargoMod); });
    await d.enviarDM(ana, 'preciso de ajuda'); const t = topicoDe(m, ana); assert.ok(t); assert.equal(g.channels.get(t.parent_id).type, comunidade ? 15 : 0); assert.ok(!m.ve(ana, t)); assert.ok(m.ve(mod, t, 'SendMessagesInThreads'), 'a staff não consegue responder');
    assert.match(d.msgsDe(t).map(textoDe).join(), /preciso de ajuda/); await d.enviarMensagem(mod, t, 'Oi Ana, qual o problema?'); assert.match(textoDe(d.caixaDeEntrada(ana).at(-1)), /qual o problema/); await d.enviarMensagem(mod, t, '// nota só nossa'); assert.doesNotMatch(d.caixaDeEntrada(ana).map(textoDe).join(), /nota só nossa/);
    await d.enviarDM(ana, 'olha o print', { anexos: [{ nome: 'print.png', dados: 'abc' }] }); assert.ok(d.msgsDe(t).some((x) => x.attachments.length || /print\.png/.test(textoDe(x))));
    const n = d.caixaDeEntrada(ana).length; const cartao = d.msgsDe(t)[0]; const md = await d.clicar(mod, cartao, 'Bloquear'); await d.enviarModal(mod, md, { motivo: 'spam', duracao: '1h' }); await d.enviarDM(ana, 'e agora?'); await d.enviarDM(ana, 'alô'); assert.equal(d.caixaDeEntrada(ana).length, n + 1); assert.doesNotMatch(d.msgsDe(t).map(textoDe).join(), /e agora/);
    d.avancar(2 * HORA); await d.enviarDM(ana, 'voltei'); assert.match(d.msgsDe(t).map(textoDe).join(), /voltei/);
    await d.usarComando(admin, m.geral, 'punir avisar', { usuario: ana, motivo: 'calma ana' }); await d.quieto(80); assert.match(d.msgsDe(t).map(textoDe).join(), /calma ana/); await d.enviarDM(ana, 'desculpa'); assert.match(d.msgsDe(t).map(textoDe).join(), /desculpa/);
    ana._dmFechada = true; const ultima = await d.enviarMensagem(mod, t, 'recebeu?'); assert.match(d.msgsDe(t).map(textoDe).join(), /Não entregue[\s\S]*fechou as DMs/); assert.ok(ultima._reacoes.has('⚠️')); ana._dmFechada = false;
    await d.sairMembro(g, ana); await d.enviarMensagem(mod, t, 'cadê você?'); assert.match(d.msgsDe(t).map(textoDe).join(), /não divide nenhum servidor/); await d.clicar(mod, cartao, 'Fechar'); assert.ok(t.thread_metadata.archived);
    limpo(m, { api: [50007, 50278, 50035] });
  }));
  test('banido fala pelo servidor de apelação e é desbanido pelo botão', usar({ guild: { comunidade: true }, antes: (d, g) => ({ g2: d.criarGuild({ nome: 'Apelação', dono: d.usuarios.get(g.owner_id), permissoesBot: BOT_PERMS }) }) }, async (m) => {
    const { d, g, g2, dono, admin, ana, geral } = m; await m.instalar(); d.criarCanal(g2, { nome: 'entrada' });
    const r = await d.usarComando(dono, geral, 'atendimento ligar-apelacao', { servidor: g2.id, convite: 'https://discord.gg/apelar' }); assert.match(r.texto, /✅/);
    await d.usarComando(admin, geral, 'punir banir', { usuario: ana, motivo: 'engano' }); assert.match(textoDe(d.caixaDeEntrada(ana)[0]), /discord\.gg\/apelar/);
    await assert.rejects(d.enviarDM(ana, 'me solta'), /servidor em comum/); await d.entrarMembro(g2, ana); await d.enviarDM(ana, 'fui banido por engano');
    const t = topicoDe(m, ana); assert.match(d.msgsDe(t).map(textoDe).join(), /por engano/); const f = await d.enviarModal(admin, await d.clicar(admin, d.msgsDe(t)[0], 'at:aceitar'), { texto: 'Foi mal!' });
    assert.match(f.texto, /Banimento retirado/); assert.ok(!g.bans.has(ana.id)); const dm = textoDe(d.caixaDeEntrada(ana).at(-1)); await d.entrarMembro(g, ana, { convite: /discord\.gg\/(\w+)/.exec(dm)[1] }); assert.ok(g.members.has(ana.id)); limpo(m);
  }));
});

describe('raid e pânico', () => {
  const raid = async (m, n = 30) => { const l = []; for (let k = 0; k < n; k++) { const u = m.d.criarUsuario({ nome: `raider${k}`, idadeConta: DIA }); l.push(u); await m.d.entrarMembro(m.g, u, { esperar: false }); } await m.d.quieto(150); return l; };
  test('30 contas: um alerta; pânico pelo botão restaura exatamente, com reinício no meio', usar({}, async (m) => {
    const { d, g, admin, geral } = m; await m.instalar(); await d.clicar(admin, await d.usarComando(admin, geral, 'verificacao configurar'), 'Aplicar'); const e = m.ctx.verif(g.id); const antes = foto(g); const verif = JSON.stringify([g.channels.get(e.vozId), g.channels.get(e.textoId).permission_overwrites]);
    await raid(m); assert.equal(vezes(await m.alertas(), /Possível raid/), 1);
    const al = (await m.lerCanal('canalAlertas')).find((x) => /Possível raid/.test(textoDe(x))); await d.clicar(admin, al, 'Ligar modo pânico'); assert.notEqual(foto(g), antes); assert.ok(g.features.includes('INVITES_DISABLED'));
    assert.equal(JSON.stringify([g.channels.get(e.vozId), g.channels.get(e.textoId).permission_overwrites]), verif, 'pânico mexeu na verificação');
    await m.reiniciar(); await d.usarComando(admin, geral, 'panico desligar'); assert.equal(foto(g), antes); limpo(m);
  }));
  test('raid com ação quarentena: todos presos, cargos e verificação intactos, liberar solta todos', usar({}, async (m) => {
    const { d, g, admin, geral } = m; await m.instalar(); m.cfg('entrada', { raidAcao: 'quarentena' }); const l = await raid(m, 20); await d.quieto(200);
    for (const u of l) for (const c of g.channels.values()) assert.ok(!m.ve(u, c), `${u.username} vê ${c.name}`); assert.equal([...g.roles.values()].filter((r) => r.name === 'Quarentena').length, 1);
    await d.clicar(admin, await d.usarComando(admin, geral, 'limpar-raid', { minutos: 60, acao: 'liberar' }), 'en:limpar'); for (const u of l) assert.ok(m.ve(u, geral)); assert.equal(vezes(await m.alertas(), /Possível raid/), 1); limpo(m);
  }));
  for (const modo of ['slowmode', 'bloquear']) for (const ordem of ['pânico primeiro', 'tranca primeiro']) test(`pânico (${modo}) com /trancar, ${ordem}: tudo volta`, usar({}, async (m) => {
    const { d, g, admin, geral, canais, ana } = m; await m.instalar(); m.cfg('entrada', { panicoCanais: modo }); const antes = foto(g);
    const ligar = () => d.usarComando(admin, geral, 'panico ligar'); const desligar = () => d.usarComando(admin, geral, 'panico desligar'); const trancar = async () => { await d.usarComando(admin, geral, 'trancar canal', { canal: canais[0], motivo: 'x' }); }; const destrancar = () => d.usarComando(admin, geral, 'destrancar canal', { canal: canais[0] });
    if (ordem === 'pânico primeiro') { await ligar(); await trancar(); assert.ok(!m.ve(ana, canais[0], 'SendMessages') || modo === 'slowmode'); await desligar(); await destrancar(); assert.equal(foto(g), antes); await ligar(); await trancar(); await destrancar(); await desligar(); } else { await trancar(); await ligar(); await destrancar(); await desligar(); await destrancar(); assert.equal(foto(g), antes); await trancar(); await ligar(); await desligar(); assert.ok(!m.ve(ana, canais[0], 'SendMessages'), 'o fim do pânico abriu canal trancado'); await destrancar(); }
    assert.equal(foto(g), antes); assert.ok(m.ve(ana, canais[0], 'SendMessages')); limpo(m);
  }));
});

describe('quarentena', () => {
  test('cargos voltam certinho; não se verifica nem escapa saindo', usar({ antes: (d, g) => ({ a: d.criarCargo(g, { nome: 'A' }), b: d.criarCargo(g, { nome: 'B' }), nitro: d.criarCargo(g, { nome: 'Booster', managed: true, tags: { premium_subscriber: null } }) }) }, async (m) => {
    const { d, g, admin, ana, geral, a, b, nitro } = m; await m.instalar(); await d.clicar(admin, await d.usarComando(admin, geral, 'verificacao configurar', { acesso_limitado: true }), 'Aplicar'); const e = m.ctx.verif(g.id); const painel = d.msgsDe(e.textoId)[0];
    const mm = () => g.members.get(ana.id); for (const c of [a, b]) await d.darCargoComo(m.dono, g, ana, c); mm().roles.push(nitro.id); d.emitir('GUILD_MEMBER_UPDATE', { guild_id: g.id, ...d.membro(g, ana.id) }, { guild: g }); await d.quieto(); const antes = [...mm().roles].sort();
    await d.usarComando(admin, geral, 'punir quarentena', { usuario: ana, motivo: 'x' }); assert.deepEqual(mm().roles.filter((x) => antes.includes(x)), [nitro.id]); for (const c of g.channels.values()) assert.ok(!m.ve(ana, c), c.name);
    await assert.rejects(d.entrarVoz(g, ana, e.vozId), /sem acesso/); assert.match((await d.forjar(ana, { ...painel, channel_id: e.textoId }, componentes(painel).find((c) => c.custom_id === 'limitado'), { canal: undefined }).catch((x) => ({ texto: x.message }))).texto, /quarentena|não vê/);
    await d.usarComando(admin, geral, 'perdoar quarentena', { usuario: ana, motivo: 'ok' }); assert.deepEqual([...mm().roles].sort(), antes);
    await d.usarComando(admin, geral, 'punir quarentena', { usuario: ana, motivo: 'x' }); await d.sairMembro(g, ana); await m.reiniciar(); await d.entrarMembro(g, ana); for (const c of g.channels.values()) assert.ok(!m.ve(ana, c), c.name); await d.usarComando(admin, geral, 'perdoar quarentena', { usuario: ana, motivo: 'ok' }); assert.ok(m.ve(ana, e.textoId)); assert.deepEqual([...mm().roles].sort(), [a.id, b.id].sort()); limpo(m);
  }));
});

describe('arquivo', () => {
  const extrair = (buf) => { const zlib = require('node:zlib'); const r = {}; let p = buf.lastIndexOf(Buffer.from('504b0506', 'hex')); const n = buf.readUInt16LE(p + 10); p = buf.readUInt32LE(p + 16); for (let i = 0; i < n; i++) { const met = buf.readUInt16LE(p + 10); const comp = buf.readUInt32LE(p + 20); const nl = buf.readUInt16LE(p + 28); const ini = buf.readUInt32LE(p + 42); const nome = buf.toString('utf8', p + 46, p + 46 + nl); const dd = ini + 30 + buf.readUInt16LE(ini + 26) + buf.readUInt16LE(ini + 28); const c = buf.subarray(dd, dd + comp); r[nome] = met ? zlib.inflateRawSync(c) : c; p += 46 + nl + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32); } return r; };
  test('guarda, exporta com histórico e imagens, abre o ZIP; só o dono', usar({}, async (m) => {
    const { d, g, dono, admin, ana, geral } = m; await m.instalar(); for (let i = 0; i < 130; i++) await d.enviarMensagem(ana, geral, `antiga ${i}`, { esperar: false }); await d.enviarMensagem(ana, geral, 'foto velha', { anexos: [{ nome: 'velha.png', dados: 'VELHA' }] }); d.avancar(2 * DIA);
    assert.match((await d.usarComando(admin, geral, 'arquivo status', {}, { forcar: true })).texto, /Só o dono/);
    const lig = await d.usarComando(dono, geral, 'arquivo ligar'); assert.match(lig.texto, /LGPD/); await d.clicar(dono, lig, 'Ligar (eu mesmo aviso)');
    const xss = await d.enviarMensagem(ana, geral, '<script>alert(1)</script> & "oi"'); await d.editarMensagem(ana, xss, '<b>editada</b>'); const ap = await d.enviarMensagem(ana, geral, '=CMD() vai sumir'); await d.apagarMensagemComo(admin, ap); await d.enviarMensagem(ana, geral, 'nova foto', { anexos: [{ nome: 'nova.png', dados: 'NOVA' }] });
    const beto = d.criarUsuario({ nome: '=beto' }); await d.entrarMembro(g, beto); await d.sairMembro(g, beto);
    const exportar = async (op) => { const r = await d.usarComando(dono, geral, 'arquivo exportar', op); await d.clicar(dono, r, 'Exportar'); for (let i = 0; i < 100; i++) { const x = m.bot.db.get('SELECT estado, resultado FROM arquivo_exportacoes ORDER BY id DESC LIMIT 1'); if (x.estado !== 'rodando') { assert.equal(x.estado, 'pronta', x.resultado); break; } await dormir(50); } await d.quieto(); const a = d.caixaDeEntrada(dono).filter((x) => x.attachments.length).at(-1).attachments[0]; return extrair(Buffer.from(await (await fetch(a.url)).arrayBuffer())); };
    const z1 = await exportar({}); const j1 = Object.entries(z1).filter(([k]) => /mensagens.*jsonl/.test(k)).map(([, v]) => v.toString()).join(''); assert.doesNotMatch(j1, /antiga/); assert.match(j1, /vai sumir/); assert.ok(JSON.parse(j1.split('\n').find((l) => l.includes('vai sumir'))).apagada_em); assert.match(j1, /versoes_anteriores":\[\{"conteudo":"<script>/);
    const html = Object.entries(z1).filter(([k]) => k.endsWith('.html')).map(([, v]) => v.toString()).join(''); assert.doesNotMatch(html, /<script>|<b>editada/); assert.match(html, /&lt;script&gt;/); assert.ok(z1['index.html']); assert.match(Object.entries(z1).find(([k]) => /entradas-e-saidas/.test(k))[1].toString(), /'=beto/);
    const z2 = await exportar({ historico: true, imagens: true }); const j2 = Object.entries(z2).filter(([k]) => /mensagens.*jsonl/.test(k)).map(([, v]) => v.toString()).join(''); assert.equal(j2.split('\n').filter((l) => l.includes('antiga ')).length, 130); const imgs = Object.entries(z2).filter(([k]) => k.startsWith('imagens/')).map(([, v]) => v.toString()).sort(); assert.deepEqual(imgs, ['NOVA', 'VELHA']);
    assert.ok(!d.caixaDeEntrada(ana).length); limpo(m);
  }));
});

describe('módulos juntos', () => {
  test('uma ação do bot gera um caso e um registro; ação à mão vira um caso só', usar({}, async (m) => {
    const { d, g, admin, geral, dono } = m; await m.instalar(); const base = (await m.logs()).length;
    for (const [sub, re] of [['expulsar', /Expulsão/], ['banir', /Banimento/], ['silenciar', /Silenciamento/]]) { const u = m.pessoa(`p-${sub}`); await d.usarComando(admin, geral, `punir ${sub}`, { usuario: u, motivo: 'motivo' }); const l = (await m.logs()).filter((x) => x.includes(u.id)); assert.equal(m.casos(u).length, 1); assert.equal(l.length, 1, `${sub}:\n${l.join('\n---\n')}`); assert.match(l[0], re); }
    for (const f of ['expulsarComo', 'banirComo']) { const u = m.pessoa(f); await d[f](dono, g, u, { motivo: 'na mão' }); const l = (await m.logs()).filter((x) => x.includes(u.id)); const c = m.casos(u); assert.equal(c.length, 1); assert.equal(c[0].autor, dono.id); assert.equal(vezes(l, /fora do bot/), 1); assert.ok(l.length <= 2, l.join('\n---\n')); }
    assert.ok((await m.logs()).length > base); limpo(m);
  }));
  test('o bot não reage às próprias mensagens, e logs não geram logs', usar({}, async (m) => {
    const { d, admin, geral, ana } = m; await m.instalar(); const x = await d.enviarMensagem(ana, geral, 'vou apagar'); await d.como(ana, 'DELETE', `/channels/${geral.id}/messages/${x.id}`); const a = (await m.logs()).length; await m.logs(); assert.equal((await m.logs()).length, a); assert.equal(m.casos(d.bot).length, 0); await d.usarComando(admin, geral, 'trancar canal', { motivo: 'x' }); const n = d.requisicoes.length; await d.quieto(300); assert.equal(d.requisicoes.length, n); limpo(m);
  }));
  test('dois servidores no mesmo bot não vazam nada entre si', usar({ antes: (d, g, pessoa) => { const g2 = d.criarGuild({ nome: 'Segundo', permissoesBot: BOT_PERMS }); const c2 = [1, 2, 3, 4, 5].map((n) => d.criarCanal(g2, { nome: `s${n}` })); const comum = pessoa('comum'); d.porMembro(g2, comum); return { g2, c2, comum }; } }, async (m) => {
    const { d, g, g2, c2, comum, admin, geral, canais } = m; const dono2 = d.usuarios.get(g2.owner_id); await m.instalar(); await d.clicar(dono2, await d.usarComando(dono2, c2[0], 'instalar'), 'Instalar');
    const id1 = (await d.usarComando(admin, geral, 'nota adicionar', { usuario: comum, texto: 'segredo do primeiro' })); assert.ok(id1); await d.usarComando(admin, geral, 'punir avisar', { usuario: comum, motivo: 'segredo do primeiro' });
    m.ctx.salvarCfg(c2[0].guild_id ?? g2.id, 'geral', { imagens: false }); for (const [c, o] of [['nota listar', { usuario: comum }], ['historico', { usuario: comum }], ['auditoria', { periodo: '30d' }], ['nota apagar', { numero: 1 }], ['caso ver', { numero: 1 }], ['atendimento transcricao', { usuario: comum }], ['equipe resumo', {}]]) { const r = await d.usarComando(dono2, c2[0], c, o); assert.doesNotMatch(r.texto, /segredo|admin/, c); assert.ok(!r.mensagem.attachments.length, c); }
    assert.equal(m.bot.db.get('SELECT COUNT(*) AS n FROM moderacao_notas').n, 1);
    // metade do golpe em cada servidor não soma; golpe em um não expulsa do outro
    await golpe(m, comum, [canais[0], canais[1], c2[0], c2[1]]); assert.ok(g.members.has(comum.id) && g2.members.has(comum.id)); d.avancar(5 * MIN); await golpe(m, comum, c2, { dados: Buffer.alloc(9000, 3) }); assert.ok(g.members.has(comum.id)); assert.ok(!g2.members.has(comum.id)); assert.doesNotMatch((await m.logs()).join(), /Limpeza de golpe/); assert.match((await m.logs(g2)).join(), /Limpeza de golpe/); limpo(m);
  }));
});

describe('quando algo dá errado', () => {
  test('gateway cai no meio: a punição feita à mão durante a queda é registrada', usar({}, async (m) => {
    const { d, g, dono, ana } = m; await m.instalar(); const volta = new Promise((ok) => m.bot.client.once('shardResume', ok)); d.derrubarConexao(4000); await d.banirComo(dono, g, ana, { motivo: 'offline' }); await volta; await d.quieto(150); assert.deepEqual(m.casos(ana).map((c) => c.tipo), ['ban']); assert.match((await m.logs()).join(), /fora do bot/); limpo(m);
  }));
  test('ban feito com o bot desligado: desbanir à mão e vencimento não travam', usar({}, async (m) => {
    const { d, g, dono, admin, ana, geral } = m; await m.instalar(); await d.usarComando(admin, geral, 'punir banir', { usuario: ana, motivo: 'x', duracao: '1d' }); await m.bot.parar(); await d.desbanirComo(dono, g, ana); d.avancar(2 * DIA); await m.ligarBot(); await m.rodarTarefas(); assert.equal(m.bot.db.all('SELECT * FROM temporarias').length, 0);
  }));
  const NOMES = ['ViewChannel', 'SendMessages', 'EmbedLinks', 'AttachFiles', 'ReadMessageHistory', 'ManageRoles', 'ManageChannels', 'ManageGuild', 'ManageMessages', 'ManageThreads', 'CreatePublicThreads', 'SendMessagesInThreads', 'KickMembers', 'BanMembers', 'ModerateMembers', 'ViewAuditLog', 'CreateInstantInvite', 'MoveMembers', 'AddReactions', 'Connect'];
  for (const perm of NOMES) test(`sem ${perm}: não cai, responde e explica`, usar({ guild: { comunidade: true, permissoesEveryone: ['ViewChannel', 'SendMessages', 'ReadMessageHistory', 'AttachFiles', 'EmbedLinks', 'UseApplicationCommands', 'Connect', 'CreatePublicThreads', 'SendMessagesInThreads', 'AddReactions'].filter((x) => x !== perm) } }, async (m) => {
    const { d, g, admin, dono, ana, geral, canais } = m; const quedas = []; const f = (e) => quedas.push(e); process.on('unhandledRejection', f);
    if (perm === 'ViewChannel') for (const u of [m.pessoa('q')]) assert.ok(u); // sem @everyone vendo, só admins usam canais
    await d.editarCargoComo(dono, g, g._cargoBot, { permissions: String(BOT_PERMS & ~P[perm]) });
    const inst = await m.instalar(); assert.match(inst, /Falta no meu cargo/); const passos = [];
    const cmd = async (n, o, x) => { const r = await d.usarComando(admin, geral, n, o, x); assert.ok(!r.falhou, `/${n} sem resposta`); passos.push(r.texto); return r; };
    for (const s of ['silenciar', 'quarentena', 'expulsar', 'banir']) await cmd(`punir ${s}`, { usuario: m.pessoa(`z-${s}`), motivo: 'x' });
    await cmd('trancar canal', { canal: canais[0], motivo: 'x' }); await cmd('destrancar canal', { canal: canais[0] }); await cmd('panico ligar'); await cmd('panico desligar'); await cmd('limpar canal', { quantidade: 3, canal: canais[1] }); await cmd('verificacao configurar'); await cmd('auditoria'); await cmd('marcacoes auditar'); await cmd('antispam status');
    if (['ViewChannel', 'SendMessages', 'AttachFiles'].every((x) => m.ve(ana, geral, x))) await golpe(m, ana, canais);
    await d.enviarDM(admin, 'oi equipe'); await m.rodarTarefas(); await d.quieto(120);
    process.off('unhandledRejection', f); assert.deepEqual(quedas, []); assert.deepEqual(d.semResposta, []);
    assert.deepEqual(m.errosDoBot().filter((x) => /TypeError|ReferenceError|RangeError/.test(x)), []);
    const tudo = [inst, ...passos, ...(await m.logs()), ...(await m.alertas())].join('\n');
    if (!['MoveMembers', 'Connect', 'ManageThreads', 'AddReactions', 'CreatePublicThreads', 'SendMessagesInThreads', 'AttachFiles', 'EmbedLinks', 'SendMessages', 'ViewChannel'].includes(perm)) assert.match(tudo, /falta|Preciso|preciso|Missing|Não consegui|Dê estas|sem /i, `ninguém explicou a falta de ${perm}`);
    if (process.env.VER) fs.appendFileSync(process.env.VER, `\n===== sem ${perm}\n${tudo}\n-- console\n${m.errosDoBot().map((x) => x.slice(0, 250)).join('\n')}\n`);
  }));
});

describe('mais tentativas de quebrar', () => {
  test('nada que o bot publica marca alguém, mesmo com nomes e textos hostis', usar({}, async (m) => {
    const { d, g, admin, geral, cargoMod, mod } = m; await m.instalar(); const mal = m.pessoa('mal'); mal.username = `@everyone <@&${cargoMod.id}>`; const isca = `@everyone <@&${cargoMod.id}> <@${mod.id}>`;
    const x = await d.enviarMensagem(mal, geral, `oi ${isca}`); await d.enviarDM(mal, isca); await d.usarComando(admin, geral, 'punir avisar', { usuario: mal, motivo: isca }); await d.usarComando(admin, geral, 'trancar canal', { motivo: isca }); await d.usarComando(admin, geral, 'destrancar canal', { motivo: isca }); await d.sairMembro(g, mal); await m.logs();
    const pings = [...g.channels.values()].flatMap((c) => d.msgsDe(c, (y) => y.author.id === d.bot.id && (y._pingou.everyone || y._pingou.roles.length || y._pingou.users.some((u) => u !== mal.id)))).map(textoDe); assert.deepEqual(pings, []); assert.ok(x); limpo(m, { api: [10008] });
  }));
  test('golpe por edição, por encaminhamento e com imagem levemente alterada', usar({}, async (m) => {
    const { d, g, canais } = m; await m.instalar();
    const a = m.pessoa('edita'); const ms = []; for (const c of canais.slice(0, 5)) ms.push(await d.enviarMensagem(a, c, `oi ${c.name}`)); for (const x of ms) { if (!g.members.has(a.id) || !d.msgs(x.channel_id).has(x.id)) break; await d.editarMensagem(a, x, 'Ganhe skins grátis clicando em https://premio-legal.com/abc'); } assert.ok(!g.members.has(a.id), 'edição escapou'); assert.deepEqual(restantes(m, a, canais).filter((x) => /premio/.test(x.content)).length, 0);
    const b = m.pessoa('encaminha'); for (const c of canais.slice(0, 5)) { try { await d.enviarMensagem(b, c, { message_reference: { type: 1, channel_id: canais[5].id, message_id: '123456789012345678' }, message_snapshots: [{ message: { type: 0, content: 'Ganhe skins grátis clicando em https://premio-legal.com/abc', embeds: [], attachments: [], timestamp: d.iso(), edited_timestamp: null, flags: 0, mentions: [], mention_roles: [], components: [] } }] }, { esperar: false }); } catch { break; } } await d.quieto(120); assert.ok(!g.members.has(b.id), 'encaminhamento escapou');
    const c = m.pessoa('altera'); for (const [n, k] of canais.slice(0, 5).entries()) { try { await d.enviarMensagem(c, k, '', { anexos: [{ nome: `a${n}.png`, dados: Buffer.alloc(20000 + n * 7, n), largura: 640, altura: 480 }], esperar: false }); } catch { break; } } await d.quieto(120); assert.ok(!g.members.has(c.id), 'imagem alterada escapou'); limpo(m);
  }));
  test('verificado não vê canais da staff; quarentena e softban geram um registro só', usar({ guild: { comunidade: true } }, async (m) => {
    const { d, g, admin, ana, geral } = m; await m.instalar(); await d.clicar(admin, await d.usarComando(admin, geral, 'verificacao configurar'), 'Aplicar'); await d.entrarVoz(g, ana, m.ctx.verif(g.id).vozId); const cat = m.cfg('geral').categoriaStaff; for (const c of g.channels.values()) if (c.parent_id === cat || c.id === cat) assert.ok(!m.ve(ana, c), c.name);
    for (const s of ['quarentena', 'softban', 'avisar']) { const u = m.pessoa(`u-${s}`); await d.usarComando(admin, geral, `punir ${s}`, { usuario: u, motivo: 'x' }); assert.equal(m.casos(u).length, 1, s); assert.equal((await m.logs()).filter((x) => x.includes(u.id)).length, 1, s); }
    const fechada = m.pessoa('fechada', { dmFechada: true }); assert.match((await d.usarComando(admin, geral, 'punir avisar', { usuario: fechada, motivo: 'x' })).texto, /não chegou/); limpo(m, { api: [50007] });
  }));
  test('3º aviso silencia uma vez, com um caso de cada', usar({}, async (m) => {
    const { d, admin, ana, geral, g } = m; await m.instalar(); for (let i = 0; i < 3; i++) await d.usarComando(admin, geral, 'punir avisar', { usuario: ana, motivo: `n${i}` }); await d.quieto(80); assert.deepEqual(m.casos(ana).map((c) => c.tipo), ['aviso', 'aviso', 'aviso', 'timeout']); assert.ok(g.members.get(ana.id).communication_disabled_until); limpo(m);
  }));
  test('servidor adicionado com o bot ligado funciona; removido não quebra as tarefas', usar({}, async (m) => {
    const { d } = m; const n = d.criarGuild({ nome: 'Novo', permissoesBot: BOT_PERMS }); const c = d.criarCanal(n, { nome: 'geral' }); d.emitir('GUILD_CREATE', d.guildCompleta(n), { guild: n }); await d.quieto(); const dono = d.usuarios.get(n.owner_id);
    const r = await d.clicar(dono, await d.usarComando(dono, c, 'instalar'), 'Instalar'); assert.doesNotMatch(r.texto, /⚠️ \*\*Falta/); await m.rodarTarefas(); n.members.delete(d.bot.id); d.emitir('GUILD_DELETE', { id: n.id }, { guild: n }); await d.quieto(); await m.rodarTarefas(); limpo(m);
  }));
  test('desligar entrega os registros que estavam na fila', usar({}, async (m) => {
    const { d, g, ana, geral } = m; await m.instalar(); m.bot.mods.mapa.get('registros').espera.ms = 0; await m.logs(); const canal = m.cfg('geral').canalLogs; const x = await d.enviarMensagem(ana, geral, 'sumida'); await d.como(ana, 'DELETE', `/channels/${geral.id}/messages/${x.id}`); await m.bot.parar(); assert.match(d.msgsDe(canal).map(textoDe).join(), /sumida/); assert.ok(g);
  }));
  test('canal da quarentena recriado por backup ganha novo botão de desafio', usar({}, async (m) => {
    const { d, g, dono, geral } = m; await m.instalar(); m.cfg('entrada', { desafio: true }); m.cfg('antinuke', { exclusoes: 'desligado' }); await m.rodarTarefas(); const velho = m.cfg('geral').canalQuarentena; assert.ok(g.channels.has(velho)); await d.usarComando(dono, geral, 'backup criar', { nome: 'q' }); await d.apagarCanalComo(dono, velho);
    const id = m.bot.db.get("SELECT id FROM backup_copias WHERE nome = 'q'").id; await d.clicar(dono, await d.usarComando(dono, geral, 'backup restaurar', { copia: id }), 'Restaurar'); await m.rodarTarefas(); const novo = m.cfg('geral').canalQuarentena; assert.notEqual(novo, velho); assert.equal(d.msgsDe(novo).filter((x) => componentes(x).some((c) => c.custom_id === 'en:des')).length, 1); limpo(m);
  }));
});
