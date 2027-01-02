const fs = require('node:fs');
const path = require('node:path');
const { Client, Events, GatewayIntentBits: I, Partials, PermissionFlagsBits: P, InteractionContextType, ApplicationIntegrationType } = require('discord.js');
const { abrirBanco } = require('./nucleo/banco');
const { criarContexto } = require('./nucleo/contexto');
const { MIN, explicar } = require('./nucleo/util');
const { criarCategorias } = require('./nucleo/categorias');

const INTENTS = [I.Guilds, I.GuildMembers, I.GuildModeration, I.GuildVoiceStates, I.GuildMessages, I.MessageContent, I.DirectMessages, I.GuildInvites, I.GuildWebhooks, I.AutoModerationExecution, I.GuildMessageReactions];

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
  const db = abrirBanco(path.join(pasta, 'bot.db'));
  const ctx = criarContexto({ client, db, pasta, modulos: mods.mapa, agora });
  pausa = require('./nucleo/limite').vigiar(ctx);
  criarCategorias(ctx, mods.comandos);
  require('./nucleo/em-imagem').criarEmImagem(ctx);
  const timers = [];
  const seguro = (nome, fn) => async (...a) => { try { return await fn(...a); } catch (e) { console.error(`[${nome}]`, e); return undefined; } };
  for (const m of mods.mapa.values()) { if (m.esquema) db.exec(m.esquema); m.preparar?.(ctx); }
  for (const m of mods.mapa.values()) for (const [ev, fn] of Object.entries(m.eventos ?? {})) client.on(ev, seguro(`${m.nome}.${ev}`, (...a) => fn(ctx, ...a)));
  client.on(Events.GuildMemberAdd, seguro('quarentena', (m) => ctx.aoEntrar(m)));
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
      if (i.isAutocomplete()) { const c = mods.comandos.get(i.commandName); return await c?.autocompletar?.(i, ctx); }
      if (i.isCommand()) {
        if (!i.inCachedGuild()) return;
        const c = mods.comandos.get(i.commandName);
        if (!c) return;
        if (!permitido(i, c.permissao)) return await i.reply({ content: { dono: 'Só o dono do servidor pode usar isso.', admin: 'Só administradores.', staff: 'Só a equipe pode usar isso.' }[c.permissao], flags: 64 });
        // O Discord pode demorar a esconder um comando desligado há pouco.
        if (!ctx.comandoLigado(i.guildId, i.commandName)) return await i.reply({ content: 'Esta parte do bot está desligada aqui. Um administrador liga em `/modulos`.', flags: 64 });
        if (!c.semDefer) await i.deferReply(c.publico ? {} : { flags: 64 });
        return await c.executar(i, ctx);
      }
      if (i.isMessageComponent() || i.isModalSubmit()) {
        const [p] = i.customId.split(':');
        if (mods.aliases[p]) i.customId = i.customId.replace(p, mods.aliases[p]);
        const m = mods.prefixos.get(i.customId.split(':')[0]);
        if (!m || (!i.inCachedGuild() && !m.aceitaDM)) return;
        return await m.componente(i, ctx);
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
    if (tarefas) for (const t of [{ cada: MIN, fn: () => ctx.varrerTemporarias() }, ...[...mods.mapa.values()].flatMap((m) => m.tarefas ?? [])]) {
      let rodando = false;
      timers.push(setInterval(async () => { if (rodando) return; rodando = true; await seguro('tarefa', t.fn)(ctx); rodando = false; }, t.cada));
    }
    client.emit('botPronto');
  });
  return { client, ctx, db, mods, async parar() { timers.forEach(clearInterval); for (const m of mods.mapa.values()) if (m.aoDesligar) await Promise.race([seguro(`${m.nome}.aoDesligar`, m.aoDesligar)(ctx), new Promise((r) => { setTimeout(r, 5000).unref(); })]); ctx.desligado = true; await client.destroy(); db.fechar(); } };
}

if (require.main === module) {
  if (fs.existsSync(path.join(__dirname, '.env'))) process.loadEnvFile(path.join(__dirname, '.env'));
  if (!process.env.DISCORD_TOKEN) { console.error('Preencha DISCORD_TOKEN no arquivo .env'); process.exit(1); }
  process.on('unhandledRejection', (e) => console.error('[não tratado]', e));
  const bot = criarBot();
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => bot.parar().finally(() => process.exit(0)));
  bot.client.login(process.env.DISCORD_TOKEN).catch((e) => {
    console.error(/disallowed intents/i.test(e.message) ? `Ative "Server Members Intent" e "Message Content Intent"${process.env.PRESENCAS === '1' ? ' e "Presence Intent" (ou apague PRESENCAS=1 do .env)' : ''} na aba Bot do portal do Discord.` : `Não consegui conectar: ${e.message}`);
    process.exit(1);
  });
}
module.exports = { criarBot, carregarModulos, INTENTS };
