const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { Collection, PermissionsBitField, PermissionFlagsBits: P } = require('discord.js');
const { abrirBanco } = require('../nucleo/banco');
const { criarContexto } = require('../nucleo/contexto');
const geral = require('../modulos/geral');
const as = require('../modulos/antispam');
const T = as._teste;

let seq = 1000;
const novoId = () => String(++seq);
const col = (l) => new Collection(l.map((x) => [x.id, x]));
const espera = () => new Promise((r) => { setTimeout(r, 15); });

function mundo(cfg = {}, { semPerm = [], canais = 8 } = {}) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'as-'));
  const db = abrirBanco(path.join(pasta, 'x.db')); db.exec(as.esquema);
  let relogio = 1_800_000_000_000;
  const w = { db, dms: [], logs: [], kicks: [], bans: [], timeouts: [], apagadas: [], leves: [], convitesLidos: 0, consultas: 0, avancar: (ms) => { relogio += ms; } };
  const client = { user: { id: 'BOT' }, users: { fetch: async () => { throw new Error('x'); } }, guilds: { cache: new Collection() }, options: { intents: { has: () => true } },
    fetchInvite: async (c) => { w.consultas++; if (c === 'morto') throw Object.assign(new Error('Unknown'), { code: 10006 }); return { guild: { id: c === 'nosso2' ? 'G' : 'OUTRO' } }; } };
  const ctx = criarContexto({ client, db, pasta, modulos: new Map([['geral', geral], ['antispam', as]]), agora: () => relogio });
  const guild = { id: 'G', name: 'Servidor', ownerId: 'DONO', client, vanityURLCode: 'vaidade', channels: { cache: new Collection() }, roles: { cache: new Collection() },
    invites: { fetch: async () => { w.convitesLidos++; return new Collection([['nosso', {}]]); } },
    bans: { create: async (id, o) => { w.bans.push([id, o]); guild.members.cache.delete(id); }, remove: async () => {} } };
  client.guilds.cache.set('G', guild);
  const todas = new PermissionsBitField(PermissionsBitField.All).remove(P.Administrator).remove(semPerm);
  const cargo = (id, perms = [], extra = {}) => {
    const r = { id, guild, permissions: new PermissionsBitField(perms), mentionable: false, editable: true, tags: null, async setPermissions(p) { if (r.quebra) throw new Error('Missing Permissions'); r.permissions = new PermissionsBitField(p); }, async setMentionable(v) { r.mentionable = v; }, ...extra };
    guild.roles.cache.set(id, r); return r;
  };
  cargo('G');
  const membro = (id, { perms = [], cargos = [], manageable = true, bot = false } = {}) => {
    const user = { id, bot, tag: id, send: async (p) => { if (w.dmFechada) throw new Error('fechada'); w.dms.push([id, p]); return { id: novoId() }; } };
    const m = { id, guild, user, manageable, permissions: new PermissionsBitField(perms), roles: { cache: col(cargos.map((c) => ({ id: c }))), highest: { comparePositionTo: () => 0 } },
      kick: async () => { await w.antesDoKick?.(); w.kicks.push(id); guild.members.cache.delete(id); }, timeout: async (ms) => { w.timeouts.push([id, ms]); } };
    guild.members.cache.set(id, m); return m;
  };
  guild.members = { cache: new Collection(), fetch: async (id) => { const m = guild.members.cache.get(id); if (!m) throw new Error('Unknown Member'); return m; } };
  guild.members.me = Object.assign(membro('BOT', { bot: true }), { permissions: todas });
  const canal = (id, extra = {}) => {
    const c = { id, name: id, guild, type: 0, isTextBased: () => true, permissionsFor: () => new PermissionsBitField(todas), createInvite: async () => ({ url: 'https://discord.gg/volta' }),
      send: async (p) => { const l = id === 'LOG' ? w.logs : w.leves; l.push(p); return { id: novoId(), delete: async () => {} }; },
      messages: { delete: async (m) => { if (c.trancado) throw Object.assign(new Error('Missing Permissions'), { code: 50013 }); if (c.sumiu) throw Object.assign(new Error('Unknown'), { code: 10008 }); w.apagadas.push(m); } },
      bulkDelete: async (l) => { if (c.trancado) throw Object.assign(new Error('Missing Permissions'), { code: 50013 }); w.apagadas.push(...l); }, permissionOverwrites: { cache: new Collection() }, ...extra };
    guild.channels.cache.set(id, c); return c;
  };
  canal('LOG'); for (let i = 1; i <= canais; i++) canal(`c${i}`);
  ctx.salvarCfg('G', 'geral', { canalLogs: 'LOG' }); ctx.salvarCfg('G', 'antispam', cfg);
  const msg = (autor, canalId, content = '', o = {}) => {
    const m = guild.members.cache.get(autor);
    return { id: novoId(), guild, guildId: 'G', channelId: canalId, channel: guild.channels.cache.get(canalId), content, system: false, author: m?.user ?? { id: autor, bot: false }, member: m ?? null, webhookId: null, applicationId: null,
      attachments: col((o.anexos ?? []).map((a) => ({ id: novoId(), contentType: 'image/png', name: novoId(), ...a }))), stickers: new Collection(), embeds: [], components: [], messageSnapshots: new Collection(),
      mentions: { everyone: false, users: col((o.usuarios ?? []).map((id) => ({ id, bot: false }))), roles: col((o.cargos ?? []).map((id) => ({ id }))), repliedUser: null }, createdTimestamp: relogio, editedTimestamp: null, ...o.extra };
  };
  const enviar = async (...a) => { const m = msg(...a); await as.eventos.messageCreate(ctx, m); return m; };
  const textoLogs = () => w.logs.map((p) => p.embeds.map((e) => `${e.data.title}\n${e.data.description}`).join('\n')).join('\n---\n');
  return Object.assign(w, { ctx, guild, cargo, membro, canal, msg, enviar, textoLogs, cfg: (c) => ctx.salvarCfg('G', 'antispam', c), fim: () => db.fechar() });
}
const caso = (nome, cfg, fn, op) => test(nome, async () => { const w = mundo(cfg, op); try { await fn(w); } finally { await espera(); w.fim(); } });
const GOLPE = 'Ganhei 500 dólares nesse site, corre que acaba hoje';
const FOTO = { size: 123456, width: 1080, height: 720 };
const canaisDe = async (w, n, f, passo = 1000) => { for (let i = 1; i <= n; i++) { await w.enviar('U', `c${i}`, ...f(i)); w.avancar(passo); } };

caso('golpe: 3 canais não pune, no 4º expulsa com convite e apaga tudo', {}, async (w) => {
  w.membro('U');
  await canaisDe(w, 3, () => [GOLPE]);
  assert.equal(w.kicks.length, 0); assert.equal(w.apagadas.length, 0);
  await w.enviar('U', 'c4', GOLPE);
  assert.deepEqual(w.kicks, ['U']); assert.equal(new Set(w.apagadas).size, 4);
  const dm = w.dms[0][1].embeds[0].data.description;
  assert.match(dm, /discord\.gg\/volta/); assert.match(dm, /Troque a senha/); assert.match(dm, /não é culpa sua/); assert.match(dm, /1 uso e vale 7 dias/);
});
caso('golpe: rajada simultânea gera uma só punição e apaga as atrasadas', {}, async (w) => {
  w.membro('U'); let soltar; w.antesDoKick = () => new Promise((r) => { soltar = r; });
  const l = Array.from({ length: 6 }, (_, i) => w.enviar('U', `c${i + 1}`, '', { anexos: [FOTO] }));
  await espera();
  await w.enviar('U', 'c7', '', { anexos: [FOTO] });
  soltar(); await Promise.all(l);
  await w.enviar('U', 'c8', '', { anexos: [FOTO] }); // chega depois da expulsão
  assert.equal(w.kicks.length, 1); assert.equal(w.dms.length, 1); assert.equal(new Set(w.apagadas).size, 8);
});
caso('golpe: fotos em outra ordem, com outros nomes e com bytes alterados', {}, async (w) => {
  w.membro('U'); const b = { size: 99000, width: 800, height: 600 };
  await w.enviar('U', 'c1', '', { anexos: [FOTO, b] }); await w.enviar('U', 'c2', '', { anexos: [b, FOTO] });
  await w.enviar('U', 'c3', '', { anexos: [{ ...FOTO, size: 123460 }, { ...b, size: 99007 }] }); await w.enviar('U', 'c4', '', { anexos: [FOTO, b] });
  assert.equal(w.kicks.length, 1);
});
for (const [nome, f] of Object.entries({
  'sufixo aleatório': (i) => [`${GOLPE} x${i}k9f${i}z`],
  'caracteres invisíveis e acentos': (i) => [GOLPE.split('').join(i % 2 ? '\u200b' : '')],
  'letras cirílicas': (i) => [i % 2 ? GOLPE : GOLPE.replaceAll('a', 'а').replaceAll('o', 'о')],
  'mesmo domínio, caminhos diferentes': (i) => [`veja https://premio-estranho.xyz/${i}`],
  'mesmo convite': (i) => [i % 2 ? 'entra https://discord.gg/abc123' : 'https://discord.com/invite/abc123 vem'],
  'letras separadas': () => ['g a n h e   n i t r o   g r a t i s'],
})) caso(`golpe pega evasão: ${nome}`, {}, async (w) => { w.membro('U'); await canaisDe(w, 4, f); assert.equal(w.kicks.length, 1); });
caso('golpe pega encaminhadas e threads', {}, async (w) => {
  w.membro('U'); for (let i = 1; i <= 4; i++) w.canal(`t${i}`, { parentId: 'c1' });
  for (let i = 1; i <= 4; i++) await w.enviar('U', `t${i}`, '', { extra: { messageSnapshots: new Collection([['1', { content: GOLPE, attachments: new Collection() }]]) } });
  assert.equal(w.kicks.length, 1);
});
caso('golpe pega mensagem editada', {}, async (w) => {
  w.membro('U'); await canaisDe(w, 3, () => [GOLPE]);
  const m = await w.enviar('U', 'c4', 'mensagem inocente qualquer aqui');
  await as.eventos.messageUpdate(w.ctx, { partial: false, content: m.content, attachments: m.attachments }, { ...m, content: GOLPE, editedTimestamp: w.ctx.agora() });
  assert.equal(w.kicks.length, 1);
});
for (const [nome, f, passo] of [
  ['oi', () => ['oi']], ['kkk', (i) => ['k'.repeat(10 + i)]], ['bom dia', () => ['Bom dia pessoal, tudo bem com vocês?']], ['emoji', () => ['😂😂😂😂']], ['gif', () => ['https://tenor.com/view/gato-123']],
  ['textos diferentes', (i) => [['Alguém sabe configurar o microfone?', 'O campeonato de sábado foi adiado', 'Terminei o desenho que prometi ontem', 'Qual placa de vídeo compensa comprar'][i - 1]]],
  ['fotos diferentes', (i) => ['', { anexos: [{ size: 50000 * i, width: 1080, height: 2400 }] }]],
  ['vídeos diferentes do YouTube', (i) => [`https://www.youtube.com/watch?v=video${i}`]],
  ['jogo diferente em cada canal', (i) => [`procuro dupla para ${['valorant', 'minecraft', 'fortnite', 'dota'][i - 1]}`]],
  ['mesma coisa devagar', () => [GOLPE], 30_000],
]) caso(`golpe ignora: ${nome}`, {}, async (w) => { w.membro('U'); await canaisDe(w, 4, f, passo); assert.equal(w.kicks.length, 0); assert.equal(w.apagadas.length, 0); });
caso('golpe: mesmo canal e canal isento não contam; o isento é limpo', { canaisIsentos: ['c4'] }, async (w) => {
  w.membro('U'); for (const c of ['c1', 'c1', 'c2', 'c3', 'c4']) await w.enviar('U', c, GOLPE);
  assert.equal(w.kicks.length, 0);
  await w.enviar('U', 'c5', GOLPE); assert.equal(w.kicks.length, 1); assert.equal(new Set(w.apagadas).size, 6);
});
caso('golpe: mensagens entregues juntas após reconexão usam a hora real', {}, async (w) => {
  w.membro('U'); const t = w.ctx.agora();
  for (let i = 1; i <= 4; i++) await w.enviar('U', `c${i}`, GOLPE, { extra: { createdTimestamp: t - (5 - i) * 60_000 } });
  assert.equal(w.kicks.length, 0);
});
caso('golpe: bots, staff e cargos isentos nunca são punidos', { cargosIsentos: ['ISENTO'] }, async (w) => {
  w.membro('U', { perms: [P.ModerateMembers] }); await canaisDe(w, 5, () => ['', { anexos: [FOTO] }]);
  w.membro('U', { bot: true }); await canaisDe(w, 5, () => [GOLPE]);
  w.membro('U', { cargos: ['ISENTO'] }); await canaisDe(w, 5, () => [GOLPE]);
  assert.equal(w.kicks.length, 0); assert.equal(w.apagadas.length, 0); assert.match(w.textoLogs(), /equipe postou/);
});
caso('reincidência: sem convite, depois ban se configurado; passado o prazo volta o convite', {}, async (w) => {
  const golpe = async () => { const m = w.membro('U'); as.eventos.guildMemberAdd(w.ctx, m); await canaisDe(w, 4, () => [GOLPE]); };
  await golpe(); await golpe();
  assert.equal(w.kicks.length, 2); assert.doesNotMatch(w.dms[1][1].embeds[0].data.description, /discord\.gg/);
  w.cfg({ reincidencia: 'ban' }); await golpe(); assert.equal(w.bans.length, 1);
  w.avancar(8 * 86400_000); await golpe(); assert.match(w.dms.at(-1)[1].embeds[0].data.description, /discord\.gg/);
});
caso('golpe: sem permissão de expulsar, silencia e alerta', {}, async (w) => {
  w.membro('U'); await canaisDe(w, 4, () => [GOLPE]);
  assert.equal(w.timeouts.length, 1); assert.equal(w.apagadas.length, 4); assert.match(w.textoLogs(), /KickMembers/);
}, { semPerm: [P.KickMembers] });
caso('golpe: cargo acima do bot alerta; canal trancado e mensagem já apagada não quebram', {}, async (w) => {
  w.membro('U', { manageable: false }); w.guild.channels.cache.get('c1').trancado = true; w.guild.channels.cache.get('c2').sumiu = true;
  await canaisDe(w, 4, () => [GOLPE]);
  assert.equal(w.kicks.length, 0); assert.match(w.textoLogs(), /Ajam agora/); assert.match(w.textoLogs(), /Falhou em <#c1>/); assert.doesNotMatch(w.textoLogs(), /Falhou em <#c2>/);
});
caso('golpe: DM fechada deixa o convite no registro', {}, async (w) => { w.dmFechada = true; w.membro('U'); await canaisDe(w, 4, () => [GOLPE]); assert.equal(w.kicks.length, 1); assert.match(w.textoLogs(), /o convite é https/); });
caso('golpe em modo avisar só alerta uma vez', { golpe: 'avisar' }, async (w) => { w.membro('U'); await canaisDe(w, 6, () => [GOLPE]); assert.equal(w.kicks.length + w.apagadas.length, 0); assert.equal(w.textoLogs().match(/Possível conta invadida/g).length, 1); });

caso('everyone: apaga de membro comum, com e sem permissão; não pega e-mail, código e staff', {}, async (w) => {
  w.membro('U'); await w.enviar('U', 'c1', 'olha @everyone'); assert.equal(w.apagadas.length, 1); assert.equal(w.leves.length, 1);
  await w.enviar('U', 'c1', 'fulano@here.com e `@everyone` no código'); assert.equal(w.apagadas.length, 1);
  const m = w.msg('U', 'c1', 'oi @here'); m.mentions.everyone = true; await as.eventos.messageCreate(w.ctx, m); assert.equal(w.apagadas.length, 2); assert.match(w.textoLogs(), /marcacoes auditar/);
  w.membro('S', { perms: [P.KickMembers] }); await w.enviar('S', 'c1', '@everyone'); assert.equal(w.apagadas.length, 2);
});
caso('everyone da staff além do limite só registra; em agir apaga sem punir', {}, async (w) => {
  w.membro('S', { perms: [P.KickMembers] }); const ev = async () => { const m = w.msg('S', 'c1', '@everyone'); m.mentions.everyone = true; await as.eventos.messageCreate(w.ctx, m); };
  for (let i = 0; i < 3; i++) await ev(); assert.equal(w.logs.length, 0);
  await ev(); assert.match(w.textoLogs(), /4 vezes/); assert.equal(w.apagadas.length, 0);
  w.cfg({ everyoneStaff: 'agir' }); await ev(); assert.equal(w.apagadas.length, 1); assert.equal(w.timeouts.length, 0);
});
caso('marcações: excesso por mensagem e por minuto; resposta e bots não contam', { mencoes: 'agir', mencoesMax: 3, escalada: 'aviso=0, timeout=0, kick=0, ban=0' }, async (w) => {
  w.membro('U'); await w.enviar('U', 'c1', 'x', { usuarios: ['1', '2', '3'] }); assert.equal(w.apagadas.length, 0);
  await w.enviar('U', 'c1', 'x', { usuarios: ['1', '2', '3', '4'] }); assert.equal(w.apagadas.length, 1);
  await w.enviar('U', 'c1', 'y', { usuarios: ['1', '2'] }); await w.enviar('U', 'c1', 'z', { usuarios: ['1', '2'] }); assert.equal(w.apagadas.length, 4);
  w.avancar(120_000); const m = w.msg('U', 'c1', 'r', { usuarios: ['1', '2', '3', '9'] }); m.mentions.repliedUser = { id: '9' }; await as.eventos.messageCreate(w.ctx, m); assert.equal(w.apagadas.length, 4);
});
caso('cargo protegido: só liberados marcam', { cargosProtegidos: ['ADM'], cargosPodemMarcar: ['OK'] }, async (w) => {
  w.membro('U'); w.membro('V', { cargos: ['OK'] }); await w.enviar('V', 'c1', 'oi', { cargos: ['ADM'] }); assert.equal(w.apagadas.length, 0);
  await w.enviar('U', 'c1', 'oi', { cargos: ['OUTRO'] }); assert.equal(w.apagadas.length, 0); await w.enviar('U', 'c1', 'oi', { cargos: ['ADM'] }); assert.equal(w.apagadas.length, 1);
});
caso('marcação fantasma: registra se apagada ou editada logo; não se demorou ou se foi o bot', { escalada: 'aviso=0,timeout=0,kick=0,ban=0' }, async (w) => {
  w.membro('U'); const some = (m) => as.eventos.messageDelete(w.ctx, { id: m.id, guildId: 'G', partial: true });
  await some(await w.enviar('U', 'c1', '<@5>', { usuarios: ['5'] })); assert.match(w.textoLogs(), /<@5>/);
  const e = await w.enviar('U', 'c1', '<@6>', { usuarios: ['6'] }); await as.eventos.messageUpdate(w.ctx, { partial: true }, { ...e, content: 'nada', mentions: { users: new Collection(), roles: new Collection() }, editedTimestamp: w.ctx.agora() }); assert.match(w.textoLogs(), /editada/);
  const n = w.logs.length; const m = await w.enviar('U', 'c1', '<@7>', { usuarios: ['7'] }); w.avancar(61_000); await some(m);
  await some(await w.enviar('U', 'c1', '@everyone <@8>', { usuarios: ['8'] })); assert.equal(w.logs.length, n);
});

caso('flood: apaga a rajada uma vez e pontua uma vez', { flood: 'agir' }, async (w) => {
  w.membro('U'); for (let i = 0; i < 6; i++) await w.enviar('U', 'c1', `frase numero ${i}`); assert.equal(w.apagadas.length, 0);
  await w.enviar('U', 'c1', 'mais uma frase'); assert.equal(new Set(w.apagadas).size, 7); assert.equal(w.apagadas.length, 7);
  await w.enviar('U', 'c1', 'conversa normal'); assert.equal(w.apagadas.length, 7);
  assert.equal(w.db.get('SELECT SUM(pontos) AS n FROM antispam_pontos').n, 2);
});
caso('repetição no mesmo canal, e modo avisar não apaga', { flood: 'agir' }, async (w) => {
  w.membro('U'); for (let i = 0; i < 4; i++) { await w.enviar('U', 'c1', 'compra aí'); w.avancar(5000); } assert.equal(w.apagadas.length, 4);
  w.cfg({ flood: 'avisar' }); for (let i = 0; i < 9; i++) await w.enviar('U', 'c2', 'compra aí'); assert.equal(w.apagadas.length, 4); assert.match(w.textoLogs(), /só avisar/);
});
caso('escalada: aviso, timeout, kick e ban, com validade', { palavras: ['proibida'], escalada: 'aviso=1,timeout=2,kick=3,ban=4,duracao=5m,validade=1h' }, async (w) => {
  w.membro('U'); const falar = async () => { await w.enviar('U', 'c1', 'proibida'); w.avancar(11_000); };
  await falar(); assert.equal(w.dms.length, 1); assert.equal(w.timeouts.length, 0);
  await falar(); assert.equal(w.timeouts[0][1], 300_000); await falar(); assert.equal(w.kicks.length, 1);
  w.membro('U'); await falar(); assert.equal(w.bans.length, 1);
  w.avancar(3_600_000); w.membro('U'); await falar(); assert.equal(w.bans.length, 1); assert.equal(w.kicks.length, 1);
});
caso('uma mensagem que quebra várias regras pune uma vez só', { palavras: ['proibida'], linksGolpe: 'agir' }, async (w) => {
  w.membro('U'); await w.enviar('U', 'c1', '@everyone proibida https://dlscord.com/nitro');
  assert.equal(w.apagadas.length, 1); assert.equal(w.db.get('SELECT SUM(pontos) AS n FROM antispam_pontos').n, 4); assert.equal(w.timeouts.length, 1); assert.equal(w.dms.length, 1);
});

caso('convites: próprio, vaidade, permitido e expirado passam; de fora cai; sem consulta repetida', { convites: 'agir', convitesPermitidos: ['https://discord.gg/amigo'], escalada: 'aviso=0,timeout=0,kick=0,ban=0' }, async (w) => {
  w.membro('U'); for (const c of ['nosso', 'vaidade', 'amigo', 'morto', 'nosso2']) await w.enviar('U', 'c1', `entra discord.gg/${c}`); assert.equal(w.apagadas.length, 0);
  as.eventos.inviteCreate(w.ctx, { code: 'novo', guild: w.guild }); w.avancar(20_000); await w.enviar('U', 'c1', 'discord.gg/novo'); assert.equal(w.apagadas.length, 0);
  const n = w.consultas; for (const t of ['discord.gg/fora', 'https://discord . gg / fora', 'discord.com/invite/fora', 'discord\u200b.gg/fora']) { w.avancar(40_000); await w.enviar('U', 'c1', t); }
  assert.equal(w.apagadas.length, 4); assert.equal(w.consultas, n + 1); assert.equal(w.convitesLidos, 1);
});
caso('links: bloquear lista e permitir só lista', { links: 'bloquear', linksLista: ['https://ruim.com/', '*.pior.net'], escalada: 'aviso=0,timeout=0,kick=0,ban=0' }, async (w) => {
  w.membro('U'); for (const t of ['https://a.ruim.com/x', 'vai em pior.net agora']) await w.enviar('U', 'c1', t); assert.equal(w.apagadas.length, 2);
  await w.enviar('U', 'c2', 'https://naoruim.com e o node.js'); assert.equal(w.apagadas.length, 2);
  w.cfg({ links: 'permitir', linksLista: ['youtube.com'] }); await w.enviar('U', 'c3', 'https://www.youtube.com/a e discord.com e arquivo.txt'); assert.equal(w.apagadas.length, 2);
  await w.enviar('U', 'c3', 'https://qualquer.com'); assert.equal(w.apagadas.length, 3);
});
test('links de golpe: imitações e disfarces', () => {
  const g = (t) => T.linkGolpe(t, T.acharLinks(t));
  for (const t of ['https://dlscord.com/x', 'https://discrod.gift', 'https://discord-nitro.xyz', 'https://steamcommunlty.com/tradeoffer', 'https://stearncommunity.com', 'https://discord.com.premio.ru/a', 'https://discord.com@golpe.ru/a', 'https://steam-gift50.ru', 'https://discоrd.com', 'dlscord.gift', 'https://grabify.link/ABC', '[discord.com](http://outro.com)', '[https://meubanco.com](https://roubo.xyz)', 'https://free-discord.vercel.app']) assert.ok(g(t), t);
  for (const t of ['https://discord.com/channels/1/2/3', 'https://cdn.discordapp.com/a.png', 'https://store.steampowered.com/app/1', 'https://steamdb.info', 'https://steamgifts.com', 'https://discord.js.org', 'https://discordjs.guide', 'https://discord.gg/abc', 'https://discard.com', 'https://pt.wikipedia.org/wiki/Discord_(software)', '[clique aqui](https://site.com)', '[youtube.com](https://youtu.be/x)', '[Node.js](https://nodejs.org)', '[discord.com](https://discord.gg/x)', 'https://upstream.com/free', 'https://github.com/discord/discord-api-docs', 'eu acho que sim.talvez amanhã']) assert.equal(g(t), null, t);
});
test('palavras: variações pegam e inocentes passam', () => {
  const p = (t, l) => T.palavraProibida(t, l); const l = ['porra', 'cu', 'puta', 'caro', 'nazi*', 'vai embora'];
  for (const t of ['PORRA!', 'p0rra!', 'porraaaa', 'p.o.r.r.a', 'p o r r a', 'pórrä', 'po\u200brra', 'cu', 'puuuta', 'putas', 'p-u-t-a', 'nazista', 'vai   embora daqui', 'ｐｕｔａ', 'рuta']) assert.ok(p(t, l), t);
  for (const t of ['reputação', 'computador', 'cuidado', 'escuro', 'carro', 'disputa', 'oi, tudo bem?', 'vai logo embora', 'disputas', 'c u']) assert.equal(p(t, l), false, t);
  assert.equal(p('Ana L. chegou', ['anal']), false); assert.equal(p('qualquer', []), false); assert.equal(p('a', ['.*', '(', '']), false);
});
test('estilo, opções em texto e desempenho com texto hostil', () => {
  assert.ok(T.estilo('ISSO AQUI É UM GRITO MUITO ALTO', T.LIMITES)); assert.equal(T.estilo('KKKKKKK', T.LIMITES), null); assert.ok(T.estilo('😀'.repeat(16), T.LIMITES)); assert.equal(T.estilo('😀'.repeat(5), T.LIMITES), null);
  assert.equal(T.lerOpcoes('kick=0, duracao=1h', T.ESCALADA).duracao, 3_600_000); assert.throws(() => T.lerOpcoes('aviso=9', T.ESCALADA)); assert.throws(() => T.lerOpcoes('xis=9', T.LIMITES));
  for (const c of as.campos.filter((x) => x.validar)) assert.equal(c.validar(as.padrao[c.chave]), null);
  const t0 = performance.now();
  for (const t of ['a.'.repeat(2000), '-'.repeat(4000), 'discord '.repeat(500), '[a]('.repeat(1000), 'p '.repeat(2000), `discord${' '.repeat(3900)}x`, 'ha'.repeat(2000), '<@'.repeat(2000)]) { const l = T.acharLinks(t); T.linkGolpe(t, l); T.acharConvites(t); T.assinarTexto(t); T.estilo(t, T.LIMITES); T.temEveryone(t); T.palavraProibida(t, Array.from({ length: 500 }, (_, i) => `palavra${i}p`)); }
  assert.ok(performance.now() - t0 < 1500, `demorou ${performance.now() - t0} ms`);
});

const app = (w, uid, dono = { 1: uid }) => ({ extra: { webhookId: 'APP', applicationId: 'APP', author: { id: 'APP', bot: true }, member: null, interactionMetadata: { user: w.guild.members.cache.get(uid)?.user ?? { id: uid }, authorizingIntegrationOwners: dono } } });
caso('app externo: flood cai em quem usou; app do servidor é ignorado', { externos: 'agir' }, async (w) => {
  w.membro('U'); w.membro('V'); for (let i = 0; i < 6; i++) await w.enviar('V', 'c1', `r ${i}`, app(w, 'V', { 0: 'G', 1: 'V' })); assert.equal(w.apagadas.length, 0);
  for (let i = 0; i < 4; i++) await w.enviar('U', 'c1', `r ${i}`, app(w, 'U')); assert.equal(w.apagadas.length, 4); assert.equal(w.db.get('SELECT usuario FROM antispam_pontos').usuario, 'U');
});
caso('app externo em modo avisar não apaga nem pune, nem pela regra do golpe', {}, async (w) => { w.membro('U'); for (let i = 1; i <= 5; i++) await w.enviar('U', `c${i}`, GOLPE, app(w, 'U')); assert.equal(w.apagadas.length + w.kicks.length, 0); assert.match(w.textoLogs(), /app/); });
caso('webhook: flood alerta uma vez; webhook de bot passa', {}, async (w) => {
  const wh = (applicationId) => ({ extra: { webhookId: applicationId ? 'W2' : 'W1', applicationId, author: { id: 'W', bot: true, username: 'Intruso' }, member: null } });
  for (let i = 0; i < 15; i++) { await w.enviar('W', 'c1', `a${i}`, wh('BOTX')); } assert.equal(w.logs.length, 0);
  for (let i = 0; i < 15; i++) { await w.enviar('W', 'c1', `a${i}`, wh(null)); } assert.equal(w.logs.length, 1); assert.equal(w.apagadas.length, 0);
  w.cfg({ externos: 'agir' }); await w.enviar('W', 'c1', 'x', wh(null)); assert.ok(w.apagadas.length >= 10);
});
caso('várias contas com o mesmo texto: alerta; em agir liga o pânico', { distribuido: 'agir' }, async (w) => {
  let ligado = 0; w.ctx.panico = { ligar: async () => { ligado++; return { ok: true, falhas: [] }; } };
  for (let i = 0; i < 8; i++) { w.membro(`M${i}`); await w.enviar(`M${i}`, 'c1', 'bom dia pessoal'); } assert.equal(ligado, 0);
  for (let i = 0; i < 8; i++) await w.enviar(`M${i}`, 'c1', GOLPE); assert.equal(ligado, 1); assert.match(w.textoLogs(), /5 contas/); assert.equal(w.kicks.length, 0);
});
caso('sem MessageContent: avisa uma vez e não pune ninguém', {}, async (w) => { w.membro('U'); for (let i = 0; i < 45; i++) { await w.enviar('U', `c${(i % 8) + 1}`, ''); w.avancar(3000); } assert.equal(w.textoLogs().match(/Message Content Intent/g).length, 1); assert.equal(w.kicks.length + w.apagadas.length, 0); });
caso('prévia de link não reprocessa; parcial que falha é ignorada; DM é ignorada', { palavras: ['proibida'] }, async (w) => {
  w.membro('U'); const m = w.msg('U', 'c1', 'proibida'); await as.eventos.messageUpdate(w.ctx, { partial: true }, m); assert.equal(w.apagadas.length, 0);
  await as.eventos.messageUpdate(w.ctx, { partial: true }, { guildId: 'G', guild: w.guild, partial: true, fetch: async () => { throw new Error('x'); } });
  await as.eventos.messageUpdate(w.ctx, { partial: false, content: 'a', attachments: m.attachments }, { ...m, editedTimestamp: 5 }); assert.equal(w.apagadas.length, 1);
  await as.eventos.messageCreate(w.ctx, { guild: null, content: 'x' });
});
caso('memória expira', {}, async (w) => {
  for (let i = 0; i < 50; i++) { w.membro(`M${i}`); await w.enviar(`M${i}`, 'c1', `assunto bem diferente numero ${i}`, { usuarios: ['5'] }); }
  assert.equal(T.estadoGuild(w.ctx, 'G').usuarios.size, 50); w.avancar(2 * 3_600_000); as.tarefas[0].fn(w.ctx);
  const g = T.estadoGuild(w.ctx, 'G'); assert.equal(g.usuarios.size + g.conteudos.size + g.mencoes.size + T.estado(w.ctx).vez.size + T.estado(w.ctx).punidas.size, 0);
});

const falsoI = (w, extra) => { const r = { telas: [] }; return Object.assign(r, { guild: w.guild, guildId: 'G', user: { id: 'ADM' }, memberPermissions: new PermissionsBitField(P.Administrator), update: async (p) => { r.telas.push(p); }, editReply: async (p) => { r.telas.push(p); }, reply: async (p) => { r.telas.push(p); }, ...extra }); };
caso('auditoria: prévia, correção, desfazer e hierarquia', {}, async (w) => {
  w.guild.roles.cache.get('G').permissions = new PermissionsBitField([P.MentionEveryone, P.UseExternalApps, P.SendMessages]);
  const comum = w.cargo('COMUM', [P.MentionEveryone, P.AttachFiles], { mentionable: true }); const staff = w.cargo('STAFF', [P.MentionEveryone, P.KickMembers]); w.cargo('ALTO', [P.MentionEveryone], { editable: false });
  const ow = { id: 'COMUM', allow: new PermissionsBitField(P.MentionEveryone), deny: new PermissionsBitField() }; const c1 = w.guild.channels.cache.get('c1'); c1.permissionOverwrites.cache.set('COMUM', ow);
  c1.permissionOverwrites.edit = async (id, o) => { ow.allow = new PermissionsBitField(o.MentionEveryone ? P.MentionEveryone : 0n); };
  const i = falsoI(w, { options: { getSubcommand: () => 'auditar' } }); await as.comandos[1].executar(i, w.ctx);
  const tela = i.telas[0]; assert.match(tela.embeds[0].data.description, /5 mudanças/); assert.match(tela.embeds[0].data.description, /ALTO/); assert.ok(comum.mentionable);
  const id = tela.components[1].components[0].data.custom_id;
  const neg = falsoI(w, { customId: id, memberPermissions: new PermissionsBitField() }); await as.componente(neg, w.ctx); assert.ok(comum.mentionable);
  await as.componente(falsoI(w, { customId: 'as:aud:ok:emx:velho' }), w.ctx); assert.ok(comum.mentionable);
  await as.componente(falsoI(w, { customId: id }), w.ctx);
  assert.ok(!comum.permissions.has(P.MentionEveryone)); assert.ok(comum.permissions.has(P.AttachFiles)); assert.ok(!comum.mentionable); assert.ok(staff.permissions.has(P.MentionEveryone)); assert.equal(ow.allow.bitfield, 0n);
  assert.ok(!w.guild.roles.cache.get('G').permissions.has(P.UseExternalApps)); assert.equal(T.auditar(w.ctx, w.guild, 'emx').itens.length, 0);
  const c = T.ultimaCorrecao(w.ctx, 'G'); comum.quebra = true; await as.componente(falsoI(w, { customId: `as:desf:${c.id}` }), w.ctx);
  assert.equal(JSON.parse(T.ultimaCorrecao(w.ctx, 'G').mudancas).length, 1); comum.quebra = false; await as.componente(falsoI(w, { customId: `as:desf:${c.id}` }), w.ctx);
  assert.ok(comum.permissions.has(P.MentionEveryone)); assert.ok(comum.mentionable); assert.ok(ow.allow.has(P.MentionEveryone)); assert.equal(T.ultimaCorrecao(w.ctx, 'G'), undefined);
});
caso('auditoria: não tenta mudar permissão que o bot não tem', {}, async (w) => { w.cargo('COMUM', [P.MentionEveryone]); const r = T.auditar(w.ctx, w.guild, 'e'); assert.equal(r.itens.length, 0); assert.equal(r.avisos.length, 1); }, { semPerm: [P.MentionEveryone] });
caso('comandos status e testar, e instalar', { palavras: ['proibida'] }, async (w) => {
  const r = async (sub, t) => { const i = falsoI(w, { options: { getSubcommand: () => sub, getString: () => t } }); await as.comandos[0].executar(i, w.ctx); return i.telas[0].embeds[0].data.description; };
  assert.match(await r('status'), /4\+ canais/); assert.match(await r('testar', '@everyone proibida https://dlscord.com'), /@everyone[^]*golpe[^]*proibida/); assert.match(await r('testar', 'bom dia'), /Nenhuma regra/);
  assert.ok(as.instalar(w.guild, w.ctx).length); assert.equal(as.campos.length, 25);
});
test('o bot inteiro carrega com o módulo', async () => {
  const { criarBot } = require('../index'); const b = criarBot({ pasta: fs.mkdtempSync(path.join(os.tmpdir(), 'as-')), tarefas: false });
  assert.ok(b.mods.comandos.has('antispam')); for (const c of as.comandos) c.dados.toJSON(); await b.parar();
});
