// Sobe o Discord falso e o bot de verdade ligado nele.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DiscordFalso, ErroUsuario, textoDe, componentes } = require('./acoes');
const { P } = require('./permissoes');

// As mesmas que o /instalar pede (NECESSARIAS em modulos/geral.js): se faltar alguma lá, os testes quebram aqui.
const BOT_PERMS = ['ViewChannel', 'SendMessages', 'EmbedLinks', 'AttachFiles', 'ReadMessageHistory', 'AddReactions', 'MentionEveryone', 'ManageRoles', 'ManageChannels', 'ManageGuild', 'ManageMessages', 'ManageThreads', 'ManageWebhooks', 'ViewAuditLog', 'CreatePublicThreads', 'CreatePrivateThreads', 'SendMessagesInThreads', 'CreateInstantInvite', 'KickMembers', 'BanMembers', 'ModerateMembers', 'Connect', 'Speak', 'MoveMembers', 'MuteMembers', 'ManageNicknames', 'UseExternalApps', 'CreateGuildExpressions', 'ManageGuildExpressions'].reduce((a, n) => a | P[n], 0n);

// Só alguns módulos: copia o projeto para uma pasta temporária. Útil enquanto outro módulo está quebrado.
function projeto(lista) {
  const raiz = path.join(__dirname, '../..');
  if (!lista?.length) return raiz;
  const t = fs.mkdtempSync(path.join(os.tmpdir(), 'bot-proj-'));
  fs.cpSync(path.join(raiz, 'nucleo'), path.join(t, 'nucleo'), { recursive: true }); fs.copyFileSync(path.join(raiz, 'index.js'), path.join(t, 'index.js'));
  fs.mkdirSync(path.join(t, 'modulos')); for (const m of lista) fs.copyFileSync(path.join(raiz, 'modulos', `${m}.js`), path.join(t, 'modulos', `${m}.js`));
  fs.symlinkSync(path.join(raiz, 'node_modules'), path.join(t, 'node_modules'));
  process.on('exit', () => fs.rmSync(t, { recursive: true, force: true }));
  return t;
}
const raizProjeto = projeto(process.env.MODULOS?.split(','));

/**
 * guild: opções de criarGuild. antes(d, g): monta canais e cargos antes de o bot ligar.
 * Devolve { d, g, bot, ctx, dono, admin, mod, ana, geral, voz, cargoMod, rodarTarefas, reiniciar, fechar }.
 * O bot é criado com permissões comuns, sem Administrador; passe guild.permissoesBot para mudar.
 */
async function montar({ servidor = {}, guild = {}, antes, pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'bot-e2e-')), tarefas = false, silencio = true } = {}) {
  const d = await new DiscordFalso(servidor).ligar();
  const g = d.criarGuild({ permissoesBot: BOT_PERMS, ...guild });
  const dono = d.usuarios.get(g.owner_id);
  const cargoMod = d.criarCargo(g, { nome: 'Moderador', permissoes: ['KickMembers', 'BanMembers', 'ModerateMembers', 'ManageMessages'], posicao: 2 });
  const cargoAdmin = d.criarCargo(g, { nome: 'Admin', permissoes: ['Administrator'], posicao: 3 });
  d.cargoBot.position = 10;
  const pessoa = (nome, op = {}) => { const u = d.criarUsuario({ nome, ...op }); d.porMembro(g, u, { entrouHa: 30 * 864e5, ...op }); return u; };
  const admin = pessoa('admin', { cargos: [cargoAdmin] }); const mod = pessoa('mod', { cargos: [cargoMod] }); const ana = pessoa('ana');
  const geral = d.criarCanal(g, { nome: 'geral' }); const voz = d.criarCanal(g, { nome: 'Sala', tipo: 2 });
  const extra = (await antes?.(d, g, pessoa)) ?? {};
  const { criarBot } = require(raizProjeto);
  const saida = []; const originais = { log: console.log, error: console.error };
  if (silencio) for (const k of ['log', 'error']) console[k] = (...a) => saida.push({ k, a });
  const m = { d, g, dono, admin, mod, ana, geral, voz, cargoMod, cargoAdmin, pessoa, pasta, saida, ...extra };
  m.ligarBot = async () => {
    m.bot = criarBot({ pasta, tarefas, agora: () => d.agora(), opcoesCliente: { rest: { api: `${d.base}/api`, globalRequestsPerSecond: 1e9, retries: 1 } } });
    m.ctx = m.bot.ctx;
    const pronto = new Promise((ok) => m.bot.client.once('botPronto', ok));
    await m.bot.client.login(d.token); await pronto; await d.quieto();
  };
  // Executa as tarefas periódicas uma vez (os relógios reais ficam desligados).
  m.rodarTarefas = async () => { await m.ctx.varrerTemporarias(); for (const x of m.bot.mods.mapa.values()) for (const t of x.tarefas ?? []) await t.fn(m.ctx.travas?.paraTarefa(x.nome) ?? m.ctx); await d.quieto(); };
  m.reiniciar = async () => { await m.bot.parar(); await m.ligarBot(); };
  // Erros que o bot escreveu no console: exceções não tratadas em eventos e interações.
  m.errosDoBot = () => saida.filter((x) => x.k === 'error').map((x) => x.a.map((y) => y?.stack ?? String(y)).join(' '));
  m.fechar = async () => { await m.bot?.parar().catch(() => {}); await d.fechar(); Object.assign(console, originais); fs.rmSync(pasta, { recursive: true, force: true }); };
  try { await m.ligarBot(); } catch (e) { await m.fechar(); throw e; }
  return m;
}
module.exports = { montar, DiscordFalso, ErroUsuario, textoDe, componentes, BOT_PERMS };
