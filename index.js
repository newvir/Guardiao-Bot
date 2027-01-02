// Antes de qualquer outro arquivo do bot: termina ou desfaz uma troca de versão ou de banco pedida pelo painel.
const troca = require.main === module ? require('./nucleo/partida').partida(__dirname) : null;
const fs = require('node:fs');
const path = require('node:path');
const { Client, Events, GatewayIntentBits: I, Partials, PermissionFlagsBits: P, InteractionContextType, ApplicationIntegrationType } = require('discord.js');
const { abrirBanco } = require('./nucleo/banco');
const { criarContexto } = require('./nucleo/contexto');
const { MIN, explicar } = require('./nucleo/util');
const { criarCategorias } = require('./nucleo/categorias');

const INTENTS = [I.Guilds, I.GuildMembers, I.GuildModeration, I.GuildVoiceStates, I.GuildMessages, I.MessageContent, I.DirectMessages, I.GuildInvites, I.GuildWebhooks, I.AutoModerationExecution, I.GuildMessageReactions, I.GuildExpressions];
// Como cada evento aparece na aba Gargalos do painel.
const NOME_EVENTO = { messageCreate: 'mensagem nova', messageUpdate: 'mensagem editada', messageDelete: 'mensagem apagada', messageDeleteBulk: 'mensagens apagadas', guildMemberAdd: 'entrada', guildMemberRemove: 'saída', guildMemberUpdate: 'membro mudou', voiceStateUpdate: 'movimento em call', guildAuditLogEntryCreate: 'auditoria', messageReactionAdd: 'reação', messageReactionRemove: 'reação tirada', channelCreate: 'canal criado', channelUpdate: 'canal mudou', channelDelete: 'canal apagado', roleCreate: 'cargo criado', roleUpdate: 'cargo mudou', roleDelete: 'cargo apagado', guildBanAdd: 'banimento', guildBanRemove: 'banimento tirado', inviteCreate: 'convite criado', inviteDelete: 'convite apagado', presenceUpdate: 'presença' };

function carregarModulos(pasta = path.join(__dirname, 'modulos')) {
  const lista = fs.readdirSync(pasta).filter((f) => f.endsWith('.js')).sort((a, b) => (b === 'geral.js') - (a === 'geral.js') || a.localeCompare(b)).map((f) => require(path.join(pasta, f)));
  const mapa = new Map(); const prefixos = new Map(); const comandos = new Map(); const aliases = {};
  for (const m of lista) {
    if (mapa.has(m.nome)) throw new Error(`Módulo repetido: ${m.nome}`);
    mapa.set(m.nome, m);
    if (m.prefixo) { if (prefixos.has(m.prefixo)) throw new Error(`Prefixo repetido: ${m.prefixo}`); prefixos.set(m.prefixo, m); }
    Object.assign(aliases, m.aliases);
    for (const c of m.comandos ?? []) {
      c.dados.setContexts(InteractionContextType.Guild).setIntegrationTypes(ApplicationIntegrationType.GuildInstall);
      c.dados.setDefaultMemberPermissions({ admin: P.Administrator, dono: P.Administrator, staff: P.ModerateMembers, todos: null }[c.permissao]);
      if (comandos.has(c.dados.name)) throw new Error(`Comando repetido: ${c.dados.name}`);
      comandos.set(c.dados.name, c);
    }
  }
  return { mapa, prefixos, comandos, aliases };
}

function criarBot({ pasta = path.join(__dirname, 'dados'), opcoesCliente = {}, agora = Date.now, tarefas = true, presencas = process.env.PRESENCAS === '1' } = {}) {
  fs.mkdirSync(pasta, { recursive: true });
  const mods = carregarModulos(); let pausa = () => false;
  const client = new Client({ intents: presencas ? [...INTENTS, I.GuildPresences] : INTENTS, partials: [Partials.Reaction, Partials.Channel, Partials.Message, Partials.GuildMember, Partials.User], allowedMentions: { parse: [] }, ...opcoesCliente, rest: { ...opcoesCliente.rest, rejectOnRateLimit: (d) => pausa(d) } });
  client.setMaxListeners(60); // cada módulo escuta uma vez; o aviso padrão do Node é com 10
  const db = abrirBanco(path.join(pasta, 'bot.db'));
  const ctx = criarContexto({ client, db, pasta, modulos: mods.mapa, agora });
  pausa = require('./nucleo/limite').vigiar(ctx); require('./nucleo/medidas').criarMedidas(ctx); const { medir } = ctx.medidas;
  criarCategorias(ctx, mods.comandos); require('./nucleo/travas').criarTravas(ctx);
  require('./nucleo/em-imagem').criarEmImagem(ctx);
  const timers = [];
  const seguro = (nome, fn) => async (...a) => { try { return await fn(...a); } catch (e) { console.error(`[${nome}]`, e); return undefined; } };
  for (const m of mods.mapa.values()) { if (m.esquema) db.exec(m.esquema); m.preparar?.(ctx); }
  for (const m of mods.mapa.values()) for (const [ev, fn] of Object.entries(m.eventos ?? {})) client.on(ev, seguro(`${m.nome}.${ev}`, (...a) => (ctx.travas.barra(ev, a) ? undefined : medir('evento', `${m.titulo}: ${NOME_EVENTO[ev] ?? ev}`, () => fn(ctx, ...a)))));
  client.on(Events.GuildMemberAdd, seguro('quarentena', (m) => (ctx.travas.de(m.guild.id) ? undefined : ctx.aoEntrar(m))));
  client.on(Events.ChannelCreate, seguro('quarentena', (c) => c.guild && ctx.quarentenaEmCanalNovo(c)));
  client.on(Events.Error, (e) => console.error('[cliente]', e.message));

  const permitido = (i, nivel) => {
    if (nivel === 'todos') return true;
    if (nivel === 'dono') return i.user.id === i.guild.ownerId;
    if (nivel === 'admin') return i.memberPermissions.has(P.Administrator);
    return ctx.ehStaff(i.member);
  };
  ctx.podeUsar = permitido;
  client.on(Events.InteractionCreate, async (i) => {
    try {
      if (i.guildId && ctx.travas.de(i.guildId)) return await (i.isAutocomplete() ? i.respond([]) : i.reply({ content: ctx.travas.texto(i.guildId), flags: 64 }));
      if (i.isAutocomplete()) { const c = mods.comandos.get(i.commandName); return await c?.autocompletar?.(i, ctx); }
      if (i.isCommand()) {
        if (!i.inCachedGuild()) return;
        const c = mods.comandos.get(i.commandName);
        if (!c) return;
        if (!permitido(i, c.permissao)) return await i.reply({ content: { dono: 'Só o dono do servidor pode usar isso.', admin: 'Só administradores.', staff: 'Só a equipe pode usar isso.' }[c.permissao], flags: 64 });
        // O Discord pode demorar a esconder um comando desligado há pouco.
        if (!ctx.comandoLigado(i.guildId, i.commandName)) return await i.reply({ content: 'Esta parte do bot está desligada aqui. Um administrador liga em `/modulos`.', flags: 64 });
        if (!c.semDefer) await i.deferReply(c.publico ? {} : { flags: 64 });
        return await medir('comando', `/${i.commandName}`, () => c.executar(i, ctx), i.guild.name);
      }
      if (i.isMessageComponent() || i.isModalSubmit()) {
        const [p] = i.customId.split(':');
        if (mods.aliases[p]) i.customId = i.customId.replace(p, mods.aliases[p]);
        const m = mods.prefixos.get(i.customId.split(':')[0]);
        if (!m || (!i.inCachedGuild() && !m.aceitaDM)) return;
        return await medir('botao', `${m.titulo}: ${i.customId.split(':')[1] ?? ''}`, () => m.componente(i, ctx), i.guild?.name);
      }
    } catch (e) {
      console.error('[interação]', e);
      const content = `⚠️ ${explicar(e)}`.slice(0, 1900);
      if (i.isAutocomplete()) return;
      if (i.deferred || i.replied) await i.editReply({ content, embeds: [], components: [] }).catch(() => {});
      else await i.reply({ content, flags: 64 }).catch(() => {});
    }
  });
  client.once(Events.ClientReady, async () => {
    console.log(`Conectado como ${client.user.tag}`);
    await ctx.registrarComandos();
    for (const m of mods.mapa.values()) if (m.aoLigar) await seguro(`${m.nome}.aoLigar`, m.aoLigar)(ctx);
    if (tarefas) for (const t of [{ cada: MIN, fn: () => ctx.varrerTemporarias() }, ...[...mods.mapa.values()].flatMap((m) => (m.tarefas ?? []).map((t) => ({ ...t, modulo: m.nome })))]) {
      let rodando = false;
      timers.push(setInterval(async () => { if (rodando) return; rodando = true; await seguro('tarefa', (x) => medir('tarefa', ctx.modulos.get(t.modulo)?.titulo ?? 'Punições com prazo', () => t.fn(x)))(ctx.travas.paraTarefa(t.modulo ?? 'moderacao')); rodando = false; }, t.cada));
    }
    client.emit('botPronto');
  });
  return { client, ctx, db, mods, async parar() { timers.forEach(clearInterval); for (const m of mods.mapa.values()) if (m.aoDesligar) await Promise.race([seguro(`${m.nome}.aoDesligar`, m.aoDesligar)(ctx), new Promise((r) => { setTimeout(r, 5000).unref(); })]); ctx.desligado = true; await client.destroy(); db.fechar(); } };
}

if (require.main === module) {
  const env = path.join(__dirname, '.env'); const deFora = new Set(Object.keys(process.env)); // o que já vem do sistema vale mais que o .env
  if (fs.existsSync(env)) process.loadEnvFile(env);
  const comPainel = process.env.PAINEL === '1';
  if (!process.env.DISCORD_TOKEN && !comPainel) { console.error('Preencha DISCORD_TOKEN no arquivo .env'); process.exit(1); }
  process.on('unhandledRejection', (e) => console.error('[não tratado]', e));
  const bot = criarBot(); let painel = null; let aberto = Promise.resolve(false); const encerrar = (codigo, como, texto) => Promise.resolve(painel?.fechar(como, texto)).catch(() => {}).then(() => bot.parar()).finally(() => process.exit(codigo));
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { troca.adiar(); encerrar(0); }); process.on('uncaughtExceptionMonitor', (e) => { try { painel?.caiu(e); } catch { /* já está caindo */ } });
  // A troca só vale com o bot no ar e, se houver painel, com ele aberto: sem o painel, ninguém teria como consertar.
  troca.aoEstourar(() => { if (!bot.client.isReady()) troca.adiar(); encerrar(1, 'conexao', 'Não ficou pronto em 5 minutos.'); });
  bot.client.once(Events.ClientReady, async () => { if (!troca.pendente()) return; if (comPainel && !await aberto) { console.error('[partida] o painel não abriu'); encerrar(1); return; } troca.confirmar(); painel?.trocou(); });
  if (comPainel) {
    // O painel é um extra: se não abrir, o bot continua.
    try { painel = require('./nucleo/painel').criarPainel(bot.ctx, { senha: process.env.PAINEL_SENHA, porta: Number(process.env.PAINEL_PORTA) || 3210, endereco: process.env.PAINEL_ENDERECO || null, segredos: [process.env.DISCORD_TOKEN], env, deFora, raiz: __dirname, trocando: () => troca.pendente(), sair: () => { troca.adiar(); encerrar(1); } }); aberto = painel.ouvir().then((p) => { console.log(`Painel em http://127.0.0.1:${p}`); return true; }, (e) => { console.error(`[painel] não abriu: ${e.message}`); return false; }); } catch (e) { console.error(`[painel] não abriu: ${e.message}`); }
  }
  bot.client.login(process.env.DISCORD_TOKEN).catch(async (e) => {
    const semToken = e.code === 'TokenInvalid' || /invalid token/i.test(e.message);
    console.error(/disallowed intents/i.test(e.message) ? `Ative "Server Members Intent" e "Message Content Intent"${process.env.PRESENCAS === '1' ? ' e "Presence Intent" (ou apague PRESENCAS=1 do .env)' : ''} na aba Bot do portal do Discord.` : semToken ? 'O Discord recusou o DISCORD_TOKEN. Gere outro no portal e coloque no .env ou na aba "Token e senha" do painel.' : `Não consegui conectar: ${e.message}`);
    // Token errado se conserta pelo painel, então ele fica aberto. No resto, sair faz o sistema tentar de novo.
    const culpaNossa = /disallowed intents/i.test(e.message); if (!culpaNossa) troca.adiar(); // internet fora não quer dizer que a versão nova é ruim
    if (!semToken || !await aberto) encerrar(1, 'conexao', e.message);
  });
}
module.exports = { criarBot, carregarModulos, INTENTS };
