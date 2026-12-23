const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { Collection, ChannelType, PermissionsBitField, PermissionFlagsBits: P } = require('discord.js');
const { criarBot } = require('../index.js');

let seq = 0;
const EPOCA = 1420070400000n;
const novoId = (ms = Date.now()) => String(((BigInt(ms) - EPOCA) << 22n) + BigInt(++seq));
const espera = () => new Promise((r) => { setTimeout(r, 25); });
const erro = (code, m = `erro ${code}`) => Object.assign(new Error(m), { code });
const json = (p) => ({ ...p, embeds: (p.embeds ?? []).map((e) => e.toJSON?.() ?? e) });

function canalMsgs(base) {
  const c = { enviadas: [], ...base };
  c.toString = () => `<#${c.id}>`; c.isTextBased = () => c.type !== ChannelType.GuildForum; c.isThread ??= () => false;
  c.send = async (p) => { if (c.apagado) throw erro(10003); const m = { id: novoId(), ...json(typeof p === 'string' ? { content: p } : p) }; c.enviadas.push(m); return m; };
  c.messages = { edit: async (id, p) => { const m = c.enviadas.find((x) => x.id === id); if (!m) throw erro(10008); Object.assign(m, json(p)); return m; }, delete: async (id) => { c.enviadas = c.enviadas.filter((x) => x.id !== id); } };
  return c;
}
function criarServidor(bot, { nome = 'Teste', dono, semForum = false } = {}) {
  const g = { id: novoId(), name: nome, ownerId: dono, available: true, features: semForum ? [] : ['COMMUNITY'], iconURL: () => null, bansSet: new Set(), convites: 0 };
  const todos = { id: g.id, name: '@everyone', permissions: new PermissionsBitField(), toString: () => '@everyone' };
  g.roles = { cache: new Collection([[g.id, todos]]), everyone: todos };
  const mc = new Collection();
  g.membro = (u, perms = []) => {
    const m = { id: u.id, user: u, guild: g, displayName: u.username, nickname: null, joinedTimestamp: Date.now(), roles: { cache: new Collection([[g.id, todos]]), highest: { comparePositionTo: () => -1 } }, permissions: new PermissionsBitField(perms), manageable: true, toString: () => `<@${u.id}>`, kick: async () => { mc.delete(u.id); }, timeout: async () => {} };
    mc.set(u.id, m); return m;
  };
  g.members = { cache: mc, fetch: async (o) => { const m = mc.get(o.user ?? o); if (!m) throw erro(10007); return m; }, list: async ({ after }) => new Collection([...mc].filter(([id]) => BigInt(id) > BigInt(after))) };
  Object.defineProperty(g.members, 'me', { get: () => mc.get(bot.client.user.id) });
  g.bans = { create: async (id) => { g.bansSet.add(id); mc.delete(id); }, remove: async (id) => { if (!g.bansSet.delete(id)) throw erro(10026, 'Unknown Ban'); }, fetch: async ({ user }) => { if (!g.bansSet.has(user)) throw erro(10026); return { user }; } };
  const cc = new Collection();
  g.canal = (o) => {
    const c = canalMsgs({ id: novoId(), guild: g, guildId: g.id, type: ChannelType.GuildText, publico: true, availableTags: [], ...o });
    c.permissionsFor = (x) => new PermissionsBitField(x.id === g.id ? (c.publico ? [P.ViewChannel] : []) : PermissionsBitField.All);
    c.permissionOverwrites = { cache: new Collection(), edit: async () => {} };
    c.createInvite = async (x) => { g.convites += 1; g.ultimoConvite = x; return { url: `https://discord.gg/c${g.convites}` }; };
    c.setAvailableTags = async (t) => { c.availableTags = t.map((y) => ({ id: novoId(), ...y })); return c; };
    c.threads = {
      fetchArchived: async () => ({ threads: new Collection(), hasMore: false }),
      create: async ({ name, message, appliedTags, type }) => {
        const t = canalMsgs({ id: novoId(), name, guild: g, guildId: g.id, parent: c, parentId: c.id, type: type ?? 11, appliedTags: appliedTags ?? [], archived: false, isThread: () => true });
        t.setArchived = async (v) => { t.archived = v; }; t.edit = async (d) => Object.assign(t, d);
        if (message) t.enviadas.push({ id: t.id, ...json(message) });
        cc.set(t.id, t); return t;
      },
    };
    cc.set(c.id, c); return c;
  };
  g.channels = {
    cache: cc, fetch: async (id) => { if (!cc.has(id)) throw erro(10003); return cc.get(id); }, fetchActiveThreads: async () => ({ threads: new Collection() }),
    create: async (o) => { if (semForum && o.type === ChannelType.GuildForum) throw new Error('sem fórum'); return g.canal({ ...o, publico: false, availableTags: (o.availableTags ?? []).map((t) => ({ id: novoId(), ...t })) }); },
  };
  g.topicos = () => [...cc.values()].filter((c) => c.isThread());
  g.membro(bot.client.user, [P.Administrator]);
  bot.client.guilds.cache.set(g.id, g);
  return g;
}
function preparar(t, agora) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'at-'));
  const bot = criarBot({ pasta, tarefas: false, ...(agora ? { agora } : {}) });
  bot.client.user = { id: novoId(), bot: true, username: 'bot', tag: 'bot' };
  const us = new Map([[bot.client.user.id, bot.client.user]]);
  bot.client.users.fetch = async (id) => { if (!us.has(id)) throw erro(10013); return us.get(id); };
  bot.client.isReady = () => true;
  bot.pessoa = (nome) => {
    const u = canalMsgs({ id: novoId(), username: nome, tag: nome, bot: false, createdTimestamp: 1.6e12, displayAvatarURL: () => 'https://cdn.discordapp.com/a.png' });
    const send = u.send; u.send = async (p) => { if (u.falha) throw erro(u.falha); return send(p); };
    u.createDM = async () => u; u.toString = () => `<@${u.id}>`; us.set(u.id, u); return u;
  };
  bot.ev = (n, ...a) => Promise.all([...bot.mods.mapa.values()].filter((m) => ['atendimento', 'arquivo'].includes(m.nome)).map((m) => m.eventos?.[n]?.(bot.ctx, ...a)));
  bot.dm = async (u, content, o = {}) => { const m = { id: novoId(), author: u, content, guildId: null, attachments: new Collection(), reacoes: [], respostas: [], react: async (e) => m.reacoes.push(e), reply: async (p) => { m.respostas.push(typeof p === 'string' ? { content: p } : p); }, ...o }; await bot.ev('messageCreate', m); await espera(); return m; };
  bot.staffDiz = async (g, topico, membro, content, o = {}) => { const m = { id: novoId(), type: 0, author: membro.user, member: membro, guild: g, guildId: g.id, channel: topico, channelId: topico.id, content, attachments: new Collection(), reacoes: [], respostas: [], react: async (e) => m.reacoes.push(e), reply: async (p) => m.respostas.push(p), ...o }; await bot.ev('messageCreate', m); await espera(); return m; };
  t.after(async () => { await espera(); try { await bot.parar(); } catch { /* já parado */ } fs.rmSync(pasta, { recursive: true, force: true }); });
  bot.pasta = pasta;
  return bot;
}
function inter(g, membro, customId, o = {}) {
  const r = { customId, guild: g, guildId: g?.id ?? null, user: membro.user ?? membro, member: membro, memberPermissions: membro.permissions, inCachedGuild: () => Boolean(g), inGuild: () => Boolean(g), saidas: [], ...o };
  for (const k of ['reply', 'editReply', 'update', 'showModal', 'deferReply', 'deferUpdate']) r[k] = async (p) => { if (p && !k.startsWith('defer')) r.saidas.push(typeof p === 'string' ? { content: p } : p); };
  if (o.campos) r.fields = { getTextInputValue: (n) => o.campos[n] ?? '' };
  const op = o.opcoes ?? {}; const get = (n) => op[n] ?? null;
  r.options = { getSubcommand: () => o.sub, getString: get, getUser: get, getBoolean: get, getInteger: get, getChannel: get };
  r.texto = () => JSON.stringify(r.saidas.map((s) => ({ c: s.content, e: s.embeds?.map((e) => e.toJSON?.() ?? e) })));
  return r;
}
const textos = (c) => c.enviadas.map((m) => `${m.content ?? ''} ${(m.embeds ?? []).map((e) => `${e.author?.name ?? ''} ${e.title ?? ''} ${e.description ?? ''} ${JSON.stringify(e.fields ?? '')}`).join(' ')}`).join('\n');
const linhas = (r) => (r.saidas.at(-1).components ?? []).flatMap((l) => l.toJSON().components);
async function cenario(t, o) {
  const bot = preparar(t, o?.agora); const dono = bot.pessoa('dono'); const g = criarServidor(bot, { dono: dono.id, ...o }); const mDono = g.membro(dono, [P.Administrator]);
  const at = bot.mods.mapa.get('atendimento'); const aq = bot.mods.mapa.get('arquivo');
  await at.instalar(g, bot.ctx);
  return { bot, dono, g, mDono, at, aq, ana: bot.pessoa('ana'), ctx: bot.ctx, db: bot.db };
}

test('DM abre tópico, mantém ordem, edita e apaga', async (t) => {
  const { bot, g, ana, mDono, at, ctx } = await cenario(t); g.membro(ana);
  const [a, b] = await Promise.all([bot.dm(ana, 'primeira'), bot.dm(ana, 'segunda', { attachments: new Collection([['1', { name: 'x.png', url: 'https://cdn.discordapp.com/x.png', size: 10 }], ['2', { name: 'grande.zip', url: 'https://cdn.discordapp.com/g.zip', size: 5e7 }]]) })]);
  assert.equal(g.topicos().length, 1);
  const tp = g.topicos()[0]; const tx = textos(tp);
  assert.ok(tx.indexOf('primeira') < tx.indexOf('segunda')); assert.match(tx, /grande\.zip/);
  assert.equal(tp.enviadas.find((m) => m.files).files.length, 1);
  assert.deepEqual([a.reacoes, b.reacoes], [['✅'], ['✅']]);
  assert.match(textos(tp), /recebemos sua mensagem/); // o que o bot mandou também aparece
  assert.equal(tp.parent.availableTags.find((x) => x.id === tp.appliedTags[0]).name, 'Aberto');
  await bot.ev('messageUpdate', {}, { ...a, content: 'corrigida' }); assert.match(textos(tp), /corrigida.*Antes da edição.*primeira/);
  await bot.ev('messageDelete', { id: b.id, guildId: null }); assert.match(textos(tp), /Apagada pela pessoa segunda/);
  // resposta, nota, edição e exclusão
  const r = await bot.staffDiz(g, tp, mDono, 'olá ana'); assert.deepEqual(r.reacoes, ['✅']); assert.match(textos(ana), /Equipe · Teste.*olá ana/); assert.doesNotMatch(textos(ana), /dono/);
  await bot.staffDiz(g, tp, mDono, '// segredo'); assert.doesNotMatch(textos(ana), /segredo/);
  await bot.ev('messageUpdate', {}, { ...r, content: 'olá Ana!' }); assert.match(textos(ana), /olá Ana!/);
  await bot.ev('messageDelete', r); assert.doesNotMatch(textos(ana), /olá Ana!/);
  const intruso = g.membro(bot.pessoa('zé')); const z = await bot.staffDiz(g, tp, intruso, 'oi'); assert.match(z.respostas[0].content, /Só a equipe/);
  for (const [cod, re] of [[50007, /fechou as DMs/], [50278, /servidor em comum|nenhum servidor/]]) { ana.falha = cod; const f = await bot.staffDiz(g, tp, mDono, 'x'); assert.deepEqual(f.reacoes, ['⚠️']); assert.match(f.respostas[0].content, re); }
  ana.falha = null;
  const html = at._interno.transcricao(ctx, g, ana.id, 'html').attachment.toString(); assert.match(html, /segredo/);
  // fechar e reabrir
  const fi = inter(g, mDono, `at:fechar:${ana.id}`); await at.componente(fi, ctx); assert.equal(tp.archived, true); assert.match(textos(ana), /encerrou/);
  await bot.dm(ana, 'voltei'); assert.equal(tp.archived, false); assert.equal(g.topicos().length, 1); assert.match(textos(tp), /voltei/);
  // tópico apagado é recriado com o fim da conversa
  g.channels.cache.delete(tp.id); await bot.dm(ana, 'cadê'); assert.equal(g.topicos().length, 1); assert.match(textos(g.topicos()[0]), /voltei[\s\S]*cadê/);
});

test('sem fórum cai para canal de texto; canal público é recusado', async (t) => {
  const { bot, g, ana, ctx, db } = await cenario(t, { semForum: true }); g.membro(ana);
  await bot.dm(ana, 'oi'); assert.equal(g.topicos()[0].parent.type, ChannelType.GuildText); assert.match(textos(g.topicos()[0]), /Situação/);
  const beto = bot.pessoa('beto'); g.membro(beto);
  ctx.salvarCfg(g.id, 'atendimento', { canal: g.canal({ name: 'geral' }).id });
  const m = await bot.dm(beto, 'privado'); assert.equal(g.topicos().length, 1); assert.match(m.respostas[0].content, /Guardei/);
  assert.equal(db.get('SELECT COUNT(*) n FROM atendimento_mensagens WHERE usuario = ? AND postada = 0', beto.id).n, 1);
});

test('bloqueio avisa uma vez, expira; limite por minuto', async (t) => {
  let agora = Date.now(); const { bot, g, ana, at, ctx, mDono } = await cenario(t, { agora: () => agora }); g.membro(ana);
  await bot.dm(ana, 'oi');
  await at.componente(inter(g, mDono, `at:bloquear-ok:${ana.id}`, { campos: { motivo: 'spam', duracao: '1h' } }), ctx);
  const a = await bot.dm(ana, 'nao1'); const b = await bot.dm(ana, 'nao2');
  assert.match(a.respostas[0].content, /não recebe.*spam/s); assert.equal(b.respostas.length, 0); assert.doesNotMatch(textos(g.topicos()[0]), /nao1|nao2/);
  agora += 3_600_001; await bot.dm(ana, 'liberada'); assert.match(textos(g.topicos()[0]), /liberada/);
  agora += 60_001; const l = []; for (let k = 0; k < 13; k++) l.push(await bot.dm(ana, `f${k}`));
  assert.equal(l.filter((m) => m.reacoes.length).length, 10); assert.equal(l.flatMap((m) => m.respostas).length, 1);
  await assert.rejects(at.componente(inter(g, mDono, `at:bloquear-ok:${ana.id}`, { campos: { duracao: 'xx' } }), ctx), /Duração/);
});

test('punição abre tópico; lembrete fica no banco; apelação desbane com convite', async (t) => {
  const { bot, g, ana, at, ctx, mDono } = await cenario(t); g.membro(ana); g.canal({ name: 'geral' });
  await ctx.dm(ana, g, 'lembrete X'); await espera(); assert.equal(g.topicos().length, 0);
  assert.equal((await ctx.punir(g, ana.id, 'ban', mDono, { motivo: 'golpe' })).ok, true); await espera();
  const tp = g.topicos()[0]; assert.match(textos(tp), /\*\*banido\*\*[\s\S]*lembrete X[\s\S]*golpe/);
  const mod = g.membro(bot.pessoa('mod'), [P.ModerateMembers]);
  const n = inter(g, mod, `at:aceitar-ok:${ana.id}`, { campos: {} }); await at.componente(n, ctx); assert.match(n.texto(), /Banir membros/); assert.ok(g.bansSet.has(ana.id));
  const ze = g.membro(bot.pessoa('zé')); const n2 = inter(g, ze, `at:fechar:${ana.id}`); await at.componente(n2, ctx); assert.match(n2.texto(), /Só a equipe/);
  const ok = inter(g, mDono, `at:aceitar-ok:${ana.id}`, { campos: { texto: 'bem-vinda' } }); await at.componente(ok, ctx);
  assert.equal(g.bansSet.size, 0); assert.equal(g.ultimoConvite.maxUses, 1); assert.match(textos(ana), /bem-vinda[\s\S]*discord\.gg\/c1/); assert.match(ok.texto(), /Banimento retirado/);
});

test('servidor de apelação: exige prova e leva a DM ao servidor certo', async (t) => {
  const { bot, g, ana, at, ctx, mDono, dono } = await cenario(t); const outro = bot.pessoa('outro');
  const ap = criarServidor(bot, { nome: 'Apelação', dono: outro.id }); const cmd = at.comandos[0];
  const ligar = (m = mDono, conv = null) => cmd.executar(inter(g, m, '', { sub: 'ligar-apelacao', opcoes: { servidor: ap.id, convite: conv } }), ctx);
  await assert.rejects(ligar(), /Não achei/);
  ap.membro(dono); await assert.rejects(ligar(), /Não achei/); // membro comum lá
  await assert.rejects(ligar(g.membro(bot.pessoa('adm'), [P.Administrator])), /Só o dono/);
  ap.membro(dono, [P.Administrator]); await assert.rejects(ligar(mDono, 'http://mal.com/x'), /Convite inválido/);
  await ligar(mDono, 'discord.gg/abc'); assert.equal(ctx.cfg(g.id, 'atendimento').conviteApelacao, 'https://discord.gg/abc');
  g.bansSet.add(ana.id); ap.membro(ana);
  await bot.dm(ana, 'quero voltar'); const tp = g.topicos()[0]; assert.match(textos(tp), /quero voltar/);
  assert.ok(tp.appliedTags.map((id) => tp.parent.availableTags.find((x) => x.id === id).name).includes('Apelação'));
  assert.equal(at._interno.lerConvite('discord.gg/abc@everyone'), null);
});

test('vários servidores: pergunta quando é ambíguo e valida a escolha', async (t) => {
  const { bot, g, ana, at, ctx } = await cenario(t); g.membro(ana); const g2 = criarServidor(bot, { nome: 'Dois', dono: bot.pessoa('d2').id }); g2.membro(ana); await at.instalar(g2, ctx);
  const g3 = criarServidor(bot, { nome: 'Alheio', dono: bot.pessoa('d3').id }); await at.instalar(g3, ctx);
  const m = await bot.dm(ana, 'oi'); assert.match(m.respostas[0].content, /qual servidor/); assert.equal(m.respostas[0].components[0].toJSON().components[0].options.length, 2);
  await bot.dm(ana, 'mais'); const mal = inter(null, ana, 'at:srv', { values: [g3.id] }); await at.componente(mal, ctx); assert.match(mal.texto(), /não está mais/);
  await at.componente(inter(null, ana, 'at:srv', { values: [g2.id] }), ctx); await espera();
  assert.match(textos(g2.topicos()[0]), /oi[\s\S]*mais/); assert.equal(g.topicos().length + g3.topicos().length, 0);
  // punição recente decide sozinha
  const bia = bot.pessoa('bia'); g.membro(bia); g2.membro(bia); ctx.criarCaso(g.id, { usuario: bia.id, autor: 'x', tipo: 'aviso', motivo: 'm' });
  await bot.dm(bia, 'contesto'); assert.match(textos(g.topicos()[0]), /contesto/);
});

// ---- arquivo ----
const msgServidor = (g, canal, u, content, o = {}) => ({ id: novoId(o.createdTimestamp), guildId: g.id, guild: g, channel: canal, channelId: canal.id, author: u, content, createdTimestamp: Date.now(), attachments: new Collection(), embeds: [], ...o });
const extrair = (zip, dir) => { execFileSync('unzip', ['-t', zip]); execFileSync('unzip', ['-qo', zip, '-d', dir]); };
async function ligarArquivo({ aq, g, mDono, ctx }) { const i = inter(g, mDono, 'aq:ligar'); await aq.componente(i, ctx); return i; }
async function exportar({ aq, g, mDono, ctx, db }, opcoes = {}) {
  const i = inter(g, mDono, '', { sub: 'exportar', opcoes }); await aq.comandos[0].executar(i, ctx);
  const id = linhas(i)[0].custom_id; await aq.componente(inter(g, mDono, id), ctx);
  const n = Number(id.split(':')[2]); for (let k = 0; k < 200 && aq._interno.est(ctx).ativas.has(n); k++) await espera();
  return db.get('SELECT * FROM arquivo_exportacoes WHERE id = ?', n);
}

test('arquivo: só dono, desligado por padrão, guarda edições e exclusões', async (t) => {
  const c = await cenario(t); const { bot, g, ana, aq, ctx, db, mDono } = c; const geral = g.canal({ name: 'geral' }); g.membro(ana);
  assert.equal(aq.instalar, undefined); assert.equal(aq.campos, undefined); assert.equal(aq.comandos[0].permissao, 'dono');
  const m = msgServidor(g, geral, ana, 'antes'); await bot.ev('messageCreate', m); assert.equal(ctx.mensagemArquivada(g.id, m.id), null);
  const adm = g.membro(bot.pessoa('adm'), [P.Administrator]); const neg = inter(g, adm, 'aq:ligar'); await aq.componente(neg, ctx); assert.match(neg.texto(), /Só o dono/); assert.equal(ctx.cfg(g.id, 'arquivo').ativo, false);
  const pub = inter(g, mDono, 'aq:aviso-canal', { values: [geral.id] }); await aq.componente(pub, ctx); assert.match(textos(geral), /Aviso de privacidade/); assert.equal(ctx.cfg(g.id, 'arquivo').ativo, true);
  await bot.ev('messageCreate', m); assert.equal(ctx.mensagemArquivada(g.id, m.id).conteudo, 'antes'); assert.equal(ctx.mensagemArquivada(g.id, m.id).autor_id, ana.id);
  await bot.ev('messageUpdate', {}, { ...m, content: 'depois' }); await bot.ev('messageDelete', m);
  assert.equal(ctx.mensagemArquivada(g.id, m.id).conteudo, 'depois'); assert.ok(db.get('SELECT apagada_em a FROM arquivo_mensagens').a); assert.equal(db.get('SELECT conteudo c FROM arquivo_edicoes').c, 'antes');
  const staff = g.canal({ name: 'log', parentId: ctx.cfg(g.id, 'geral').categoriaStaff }); const s = msgServidor(g, staff, ana, 's'); await bot.ev('messageCreate', s); assert.equal(ctx.mensagemArquivada(g.id, s.id), null);
  await bot.ev('messageCreate', { ...m, id: novoId(), guildId: null, reply: async () => {}, react: async () => {} }); assert.equal(db.get('SELECT COUNT(*) n FROM arquivo_mensagens').n, 1); // DM não entra
  await bot.ev('guildMemberAdd', g.members.cache.get(ana.id)); aq._interno.descarregar(ctx);
  await aq.componente(inter(g, mDono, `aq:apagar:${ana.id}`), ctx);
  assert.equal(db.get('SELECT (SELECT COUNT(*) FROM arquivo_mensagens) + (SELECT COUNT(*) FROM arquivo_edicoes) + (SELECT COUNT(*) FROM arquivo_movimentos) n').n, 0);
  await bot.ev('messageCreate', { ...m, id: novoId() }); aq._interno.descarregar(ctx); assert.equal(db.get('SELECT COUNT(*) n FROM arquivo_mensagens').n, 0);
  const st = inter(g, mDono, '', { sub: 'status' }); await aq.comandos[0].executar(st, ctx); assert.match(st.texto(), /ligado/);
});

test('arquivo: exporta ZIP válido com escape, CSV seguro e imagens só do CDN', async (t) => {
  const c = await cenario(t); const { bot, g, ana, dono, aq, ctx, mDono } = c; const geral = g.canal({ name: 'ge<b>ral' }); g.membro(ana).nickname = '=cmd|1'; await ligarArquivo(c);
  const pedidos = []; const orig = aq._interno.fetch; t.after(() => { aq._interno.fetch = orig; });
  aq._interno.fetch = async (url, o) => { pedidos.push(url); assert.equal(o.redirect, 'error'); return new Response(Buffer.from('PNG!'), { headers: { 'content-type': 'image/png' } }); };
  const att = (name, url) => new Collection([['1', { name, url, size: 4, contentType: 'image/png' }]]);
  await bot.ev('messageCreate', msgServidor(g, geral, ana, '<script>alert(1)</script>', { attachments: att('../../e"vil.png', 'https://cdn.discordapp.com/a/1.png') }));
  await bot.ev('messageCreate', msgServidor(g, geral, ana, 'ruim', { attachments: att('z.png', 'https://cdn.discordapp.com.mal.com/1.png') }));
  for (let k = 0; k < 650; k++) await bot.ev('messageCreate', msgServidor(g, geral, ana, `m${k}`));
  await ctx.criarCaso(g.id, { usuario: ana.id, autor: 'x', tipo: 'aviso', motivo: '+soma()' });
  const x = await exportar(c, { imagens: true }); assert.equal(x.estado, 'pronta', x.resultado);
  assert.deepEqual(pedidos, ['https://cdn.discordapp.com/a/1.png']);
  const env = dono.enviadas.find((m) => m.files); const dir = path.join(bot.pasta, 'x'); extrair(env.files[0].attachment, dir);
  const paginas = fs.readdirSync(path.join(dir, 'canais')); assert.equal(paginas.length, 3);
  const html = fs.readFileSync(path.join(dir, 'canais', paginas[0]), 'utf8'); assert.doesNotMatch(html, /<script>|<b>ral/); assert.match(html, /&lt;script&gt;/); assert.match(html, /src="\.\.\/imagens\/[\w-]+\.png"/); assert.match(html, /Próxima/);
  assert.equal(fs.readdirSync(path.join(dir, 'imagens')).length, 1);
  const jl = fs.readFileSync(path.join(dir, 'dados/mensagens-0001.jsonl'), 'utf8').trim().split('\n').map(JSON.parse); assert.equal(jl.length, 652);
  assert.match(fs.readFileSync(path.join(dir, 'dados/membros-0001.csv'), 'utf8'), /"'=cmd\|1"/); assert.match(fs.readFileSync(path.join(dir, 'dados/casos-0001.csv'), 'utf8'), /"'\+soma/);
  // a DM com o arquivo não pode ir para o fórum da staff
  assert.equal(g.topicos().length, 0); assert.ok(!fs.readdirSync(path.join(bot.pasta, 'exportacoes', g.id)).some((f) => f.startsWith('em-andamento')));
  // em partes
  const { teto } = aq._interno; t.after(() => { aq._interno.teto = teto; }); aq._interno.teto = 12_000; dono.enviadas = [];
  const y = await exportar(c); assert.equal(y.estado, 'pronta', y.resultado); assert.match(y.resultado, /Grande demais|Enviada/);
  aq._interno.teto = 40_000; for (let k = 0; k < 6; k++) { const c2 = g.canal({ name: `c${k}` }); for (let j = 0; j < 20; j++) await bot.ev('messageCreate', msgServidor(g, c2, ana, require('node:crypto').randomBytes(300).toString('base64'))); }
  aq._interno.rotacao = 20_000; t.after(() => { aq._interno.rotacao = 8 * 1024 * 1024; });
  const guardadas = []; const send = dono.send; dono.send = async (p) => { for (const f of p.files ?? []) { const d = path.join(bot.pasta, `p${guardadas.length}.zip`); assert.ok(fs.statSync(f.attachment).size <= 40_000); fs.copyFileSync(f.attachment, d); guardadas.push(d); } return send(p); };
  const z = await exportar(c); assert.match(z.resultado, /Enviada/); assert.ok(guardadas.length > 1); const junto = path.join(bot.pasta, 'junto'); guardadas.forEach((p) => extrair(p, junto)); assert.ok(fs.existsSync(path.join(junto, 'index.html')));
  await aq.componente(inter(g, mDono, 'aq:apagar:tudo'), ctx); assert.ok(!fs.existsSync(path.join(bot.pasta, 'exportacoes', g.id)));
});

test('arquivo: histórico pagina, cancela, retoma depois de queda e não fica no banco', async (t) => {
  const c = await cenario(t); const { bot, g, ana, dono, aq, ctx, db, mDono } = c; const geral = g.canal({ name: 'geral' });
  const antigas = Array.from({ length: 250 }, (_, k) => msgServidor(g, geral, ana, `h${k}`, { createdTimestamp: Date.now() - (250 - k) * 60_000 })).reverse();
  let chamadas = 0; let naSegunda = () => {}; const pedidos = [];
  geral.messages.fetch = async ({ before, limit }) => { chamadas += 1; pedidos.push(before); if (chamadas === 2) await naSegunda(); return new Collection(antigas.filter((m) => !before || BigInt(m.id) < BigInt(before)).slice(0, limit).map((m) => [m.id, m])); };
  naSegunda = () => { bot.client.isReady = () => false; }; // caiu no meio da segunda página
  let x = await exportar(c, { historico: true }); assert.equal(x.estado, 'rodando'); assert.equal(x.lidas, 100);
  bot.client.isReady = () => true; naSegunda = () => {}; const pos = pedidos[1];
  await aq._interno.rodar(ctx, x.id); x = db.get('SELECT * FROM arquivo_exportacoes WHERE id = ?', x.id);
  assert.equal(x.estado, 'pronta', x.resultado); assert.equal(x.lidas, 250); assert.equal(pedidos[2], pos); assert.match(x.resultado, /250 mensagens/);
  assert.equal(db.get('SELECT COUNT(*) n FROM arquivo_mensagens').n, 0); extrair(dono.enviadas.find((m) => m.files).files[0].attachment, path.join(bot.pasta, 'h'));
  // cancelar pela DM; outra pessoa não consegue
  chamadas = 0; let id; naSegunda = async () => { id = db.get("SELECT id FROM arquivo_exportacoes WHERE estado = 'rodando'").id; const n = inter(null, ana, `aq:exp-parar:${id}`); await aq.componente(n, ctx); assert.match(n.texto(), /Só o dono/); await aq.componente(inter(null, dono, `aq:exp-parar:${id}`), ctx); };
  x = await exportar(c, { historico: true }); assert.equal(x.estado, 'cancelada'); assert.equal(db.get('SELECT COUNT(*) n FROM arquivo_mensagens').n, 0);
  // disco cheio e data errada
  const livre = aq._interno.espacoLivre; t.after(() => { aq._interno.espacoLivre = livre; }); aq._interno.espacoLivre = () => 1000;
  await assert.rejects(exportar(c), /Pouco espaço/); aq._interno.espacoLivre = livre; await assert.rejects(exportar(c, { inicio: '31/02/2026' }), /Data inválida/);
  // desligar grava o que estava na memória
  ctx.salvarCfg(g.id, 'arquivo', { ativo: true }); await bot.ev('messageCreate', msgServidor(g, geral, ana, 'última')); db.fechar();
  const { DatabaseSync } = require('node:sqlite'); const s = new DatabaseSync(path.join(bot.pasta, 'bot.db')); assert.equal(s.prepare('SELECT conteudo c FROM arquivo_mensagens').get().c, 'última'); s.close(); assert.ok(mDono);
});
