// Estado, HTTP e gateway do Discord falso. As regras de cada rota ficam em rotas.js e as ações de usuários em acoes.js.
const http = require('node:http');
const { randomBytes } = require('node:crypto');
const { WebSocketServer } = require('ws');
const { Agent, getGlobalDispatcher, setGlobalDispatcher } = require('undici');
const { GatewayIntentBits: I } = require('discord-api-types/v10');
const R = require('./permissoes');
const { ErroApi, falha } = require('./validacao');
const { tratar } = require('./rotas');

// Pedidos ao CDN de verdade (discord.js, fetch do Node) caem no servidor falso.
class DesviaCdn extends Agent {
  constructor(base) { super(); this.base = base; }
  dispatch(o, h) { return super.dispatch(/^https:\/\/(cdn\.discordapp\.com|media\.discordapp\.net)/.test(String(o.origin)) ? { ...o, origin: this.base } : o, h); }
}

const { P } = R;
const EPOCA = 1420070400000n;
const DataReal = Date;
const copia = (o) => JSON.parse(limpo(o));
const limpo = (o) => JSON.stringify(o, (k, v) => (k[0] === '_' && k !== '_errors' ? undefined : v)); // chaves com _ são internas
const INTENT = {
  GUILD_MEMBER_ADD: I.GuildMembers, GUILD_MEMBER_UPDATE: I.GuildMembers, GUILD_MEMBER_REMOVE: I.GuildMembers,
  GUILD_BAN_ADD: I.GuildModeration, GUILD_BAN_REMOVE: I.GuildModeration, GUILD_AUDIT_LOG_ENTRY_CREATE: I.GuildModeration,
  GUILD_EMOJIS_UPDATE: I.GuildExpressions, GUILD_STICKERS_UPDATE: I.GuildExpressions, WEBHOOKS_UPDATE: I.GuildWebhooks,
  INVITE_CREATE: I.GuildInvites, INVITE_DELETE: I.GuildInvites, VOICE_STATE_UPDATE: I.GuildVoiceStates,
  AUTO_MODERATION_RULE_CREATE: I.AutoModerationConfiguration, AUTO_MODERATION_RULE_UPDATE: I.AutoModerationConfiguration, AUTO_MODERATION_RULE_DELETE: I.AutoModerationConfiguration,
  AUTO_MODERATION_ACTION_EXECUTION: I.AutoModerationExecution,
};
const DE_MENSAGEM = /^MESSAGE_(CREATE|UPDATE|DELETE)/; const DE_REACAO = /^MESSAGE_REACTION/;

class DiscordFalso {
  // intentsNegadas: simula o portal sem as intents privilegiadas. atrasoGateway: ms entre a mudança e o evento.
  constructor({ intentsNegadas = 0, atrasoGateway = 0, prazoInteracao = 3000 } = {}) {
    Object.assign(this, { intentsNegadas, atrasoGateway, prazoInteracao });
    this.usuarios = new Map(); this.guilds = new Map(); this.dms = new Map(); this.mensagens = new Map(); this.interacoes = new Map();
    this.comandos = new Map(); this.arquivos = new Map(); this.webhooks = new Map();
    this.requisicoes = []; this.naoImplementadas = []; this.eventos = []; this.falhas = []; this.avisos = [];
    this.historico = []; this.seq = 0; this.conexoes = new Set(); this.emAndamento = 0; this.ultimaAtividade = performance.now();
    this.deslocamento = 0; this.contador = 0n;
    this.bot = this.criarUsuario({ nome: 'BotTeste', bot: true, idadeConta: 400 * 864e5 });
    this.token = `${Buffer.from(this.bot.id).toString('base64url')}.${randomBytes(4).toString('hex').slice(0, 6)}.${randomBytes(20).toString('base64url')}`;
    this.aplicacao = { id: this.bot.id, name: 'BotTeste', description: '', flags: 0, bot_public: false, owner: null, bot: this.bot };
  }

  // ---- relógio: avancar() muda o Date do processo inteiro, porque o discord.js usa Date.now por dentro ----
  agora() { return DataReal.now() + this.deslocamento; }
  avancar(ms) {
    if (ms < 0) throw new Error('o relógio só anda para a frente');
    this.deslocamento += ms;
    const d = this;
    if (globalThis.Date === DataReal) {
      globalThis.Date = class Date extends DataReal {
        constructor(...a) { if (a.length) super(...a); else super(d.agora()); }
        static now() { return d.agora(); }
        static [Symbol.hasInstance](x) { return x instanceof DataReal; }
      };
    }
  }
  iso(ms = this.agora()) { return new DataReal(ms).toISOString().replace('Z', '000+00:00'); }
  id(ms = this.agora()) { return String(((BigInt(Math.floor(ms)) - EPOCA) << 22n) | (this.contador++ & 0x3fffffn)); }
  dataDoId(id) { return Number((BigInt(id) >> 22n) + EPOCA); }

  // ---- criação de estado (sem eventos; use antes de ligar o bot) ----
  criarUsuario({ nome, nomeGlobal = null, bot = false, idadeConta = 365 * 864e5, dmFechada = false, maiorDeIdade = true, avatar = null, flags = 0 } = {}) {
    const u = { id: this.id(this.agora() - idadeConta), username: nome ?? `pessoa${this.usuarios.size}`, global_name: nomeGlobal, discriminator: bot ? '0001' : '0', avatar, public_flags: flags, _dmFechada: dmFechada, _maior: maiorDeIdade, ...(bot ? { bot: true } : {}) };
    this.usuarios.set(u.id, u); return u;
  }
  criarGuild({ nome = 'Servidor de Teste', dono, comunidade = false, permissoesEveryone, permissoesBot, features = [] } = {}) {
    const id = this.id(this.agora() - 200 * 864e5);
    dono ??= this.criarUsuario({ nome: 'dono' });
    const g = {
      id, name: nome, icon: null, splash: null, discovery_splash: null, description: null, banner: null, owner_id: dono.id, afk_channel_id: null, afk_timeout: 300, verification_level: 1, default_message_notifications: 0, explicit_content_filter: 0,
      features: [...(comunidade ? ['COMMUNITY'] : []), ...features], mfa_level: 0, application_id: null, system_channel_id: null, system_channel_flags: 0, rules_channel_id: null, public_updates_channel_id: null, safety_alerts_channel_id: null, vanity_url_code: null, premium_tier: 0, premium_subscription_count: 0, preferred_locale: 'pt-BR', nsfw_level: 0, premium_progress_bar_enabled: false, incidents_data: null, stickers: [], emojis: [],
      roles: new Map(), channels: new Map(), members: new Map(), bans: new Map(), invites: new Map(), voice: new Map(), automod: new Map(), auditoria: [],
    };
    const padrao = P.ViewChannel | P.SendMessages | P.ReadMessageHistory | P.Connect | P.Speak | P.AddReactions | P.AttachFiles | P.EmbedLinks | P.CreateInstantInvite | P.CreatePublicThreads | P.CreatePrivateThreads | P.SendMessagesInThreads | P.ChangeNickname | P.UseVAD | P.Stream | P.UseApplicationCommands | P.MentionEveryone;
    this.guilds.set(id, g);
    this.criarCargo(g, { id, nome: '@everyone', permissoes: permissoesEveryone ?? padrao, posicao: 0 });
    this.porMembro(g, dono, { entrouHa: 200 * 864e5 });
    g._cargoBot = this.criarCargo(g, { nome: 'BotTeste', permissoes: permissoesBot ?? P.Administrator, posicao: 1, tags: { bot_id: this.bot.id }, managed: true });
    this.porMembro(g, this.bot, { cargos: [g._cargoBot], entrouHa: 100 * 864e5 });
    this.cargoBot ??= g._cargoBot;
    return g;
  }
  criarCargo(g, { id = this.id(), nome = 'novo cargo', permissoes = 0n, posicao, managed = false, tags, mencionavel = false, cor = 0, hoist = false } = {}) {
    const r = { id, name: nome, color: cor, colors: { primary_color: cor, secondary_color: null, tertiary_color: null }, hoist, icon: null, unicode_emoji: null, position: posicao ?? 1, permissions: String(R.bits(permissoes)), managed, mentionable: mencionavel, flags: 0, ...(tags ? { tags } : {}) };
    g.roles.set(id, r); return r;
  }
  criarCanal(g, { nome = 'geral', tipo = 0, pai = null, overwrites = [], nsfw = false, ...extra } = {}) {
    const c = { id: this.id(), guild_id: g.id, name: nome, type: tipo, position: g.channels.size, parent_id: pai?.id ?? pai, permission_overwrites: overwrites.map((o) => ({ id: o.id, type: o.type ?? (g.roles.has(o.id) ? 0 : 1), allow: String(R.bits(o.allow)), deny: String(R.bits(o.deny)) })), nsfw, flags: 0,
      ...(tipo === 4 ? {} : { rate_limit_per_user: 0, last_message_id: null }), ...(tipo === 0 || tipo === 5 ? { topic: null } : {}), ...(R.VOZ.includes(tipo) ? { bitrate: 64000, user_limit: 0, rtc_region: null } : {}), ...([15, 16].includes(tipo) ? { topic: null, available_tags: [], default_reaction_emoji: null, default_sort_order: null, default_forum_layout: 0, default_auto_archive_duration: 4320 } : {}), ...extra };
    g.channels.set(c.id, c); return c;
  }
  porMembro(g, u, { cargos = [], entrouHa = 0, apelido = null } = {}) {
    const m = { _uid: u.id, nick: apelido, avatar: null, banner: null, roles: cargos.map((c) => c.id ?? c), joined_at: this.iso(this.agora() - entrouHa), premium_since: null, deaf: false, mute: false, flags: 0, pending: false, communication_disabled_until: null };
    g.members.set(u.id, m); return m;
  }

  urlCdn(cam) { return `https://cdn.discordapp.com${cam}?ex=${Math.floor(this.agora() / 1000 + 86400).toString(16)}&is=1&hm=1&`; }

  // ---- consultas ----
  membro(g, uid) { const m = g.members.get(uid); return m && { ...m, user: this.usuarios.get(uid) }; }
  canal(id) { for (const g of this.guilds.values()) if (g.channels.has(id)) return { g, c: g.channels.get(id) }; const c = this.dms.get(id); return c ? { g: null, c } : null; }
  perms(g, uid, canal) { return canal ? R.doCanal(g, uid, canal, this.agora()) : R.doGuild(g, uid, this.agora()); }
  tem(g, uid, perm, canal) { return Boolean(this.perms(g, uid, canal) & P[perm]); }
  msgs(canalId) { if (!this.mensagens.has(canalId)) this.mensagens.set(canalId, new Map()); return this.mensagens.get(canalId); }
  msgsDe(canal, filtro = () => true) { return [...this.msgs(canal.id ?? canal).values()].filter(filtro); }
  dmDe(u) { return [...this.dms.values()].find((c) => c.recipients[0].id === (u.id ?? u)); }
  // Tudo que o bot mandou na DM da pessoa.
  caixaDeEntrada(u) { const c = this.dmDe(u); return c ? this.msgsDe(c, (m) => m.author.id === this.bot.id) : []; }
  get erros() { return this.requisicoes.filter((r) => r.status >= 400); }
  // Interações que o bot nunca respondeu (a pessoa vê "O app não respondeu").
  get semResposta() { return [...this.interacoes.values()].filter((i) => !i.tipoResposta && !i.autocompletar).map((i) => i.descricao); }

  // ---- eventos ----
  emitir(t, d, { canal, guild } = {}) {
    const ev = { t, d: copia(d), canal, guild };
    this.eventos.push(ev); if (this.eventos.length > 20000) this.eventos.splice(0, 5000);
    const mandar = () => {
      this.ultimaAtividade = performance.now();
      const pacote = { op: 0, s: ++this.seq, t, d: ev.d };
      this.historico.push({ pacote, ev }); if (this.historico.length > 1000) this.historico.shift();
      for (const cx of this.conexoes) if (cx.pronto && this.recebe(cx, ev)) cx.ws.send(JSON.stringify(pacote));
    };
    if (this.atrasoGateway) { this.emAndamento++; setTimeout(() => { this.emAndamento--; mandar(); }, this.atrasoGateway); } else mandar();
  }
  recebe(cx, { t, canal, guild }) {
    const dm = canal && !guild;
    if (INTENT[t] && !(cx.intents & INTENT[t])) return false;
    if (DE_REACAO.test(t)) { if (!(cx.intents & (dm ? I.DirectMessageReactions : I.GuildMessageReactions))) return false; } else if (DE_MENSAGEM.test(t) && !(cx.intents & (dm ? I.DirectMessages : I.GuildMessages))) return false;
    if (guild && canal && /^(MESSAGE|TYPING)/.test(t) && !this.tem(guild, this.bot.id, 'ViewChannel', canal)) return false;
    if (t === 'GUILD_AUDIT_LOG_ENTRY_CREATE' && !this.tem(guild, this.bot.id, 'ViewAuditLog')) return false;
    if (/^INVITE_/.test(t) && !this.tem(guild, this.bot.id, 'ManageChannels', canal)) return false;
    return true;
  }
  auditar(g, tipo, ator, alvo, { motivo, mudancas, opcoes } = {}) {
    // Apagar mensagem, mover e desconectar são agrupados: só a primeira entrada gera evento.
    if ([72, 26, 27].includes(tipo)) {
      const ant = g.auditoria.findLast((x) => x.action_type === tipo && x.user_id === ator && x.target_id === (alvo ?? null) && x.options.channel_id === opcoes.channel_id && this.agora() - this.dataDoId(x.id) < 300_000);
      if (ant) { ant.options.count = String(Number(ant.options.count) + Number(opcoes.count ?? 1)); return; }
    }
    const e = { id: this.id(), action_type: tipo, user_id: ator, target_id: alvo ?? null, ...(motivo ? { reason: motivo } : {}), ...(mudancas?.length ? { changes: mudancas } : {}), ...(opcoes ? { options: opcoes } : {}) };
    g.auditoria.push(e);
    this.emitir('GUILD_AUDIT_LOG_ENTRY_CREATE', { ...e, guild_id: g.id }, { guild: g });
  }
  guildCompleta(g) {
    const vis = [...g.channels.values()];
    const comVoz = new Set([this.bot.id, ...g.voice.keys()]);
    return { ...g, joined_at: g.members.get(this.bot.id).joined_at, large: g.members.size > 50, unavailable: false, member_count: g.members.size,
      roles: [...g.roles.values()], channels: vis.filter((c) => !R.THREADS.includes(c.type)), threads: vis.filter((c) => R.THREADS.includes(c.type) && !c.thread_metadata.archived && this.tem(g, this.bot.id, 'ViewChannel', c)),
      members: [...comVoz].filter((id) => g.members.has(id)).map((id) => this.membro(g, id)), voice_states: [...g.voice.values()], presences: [], stage_instances: [], guild_scheduled_events: [], soundboard_sounds: [],
      bans: undefined, invites: undefined, voice: undefined, automod: undefined, auditoria: undefined };
  }

  // ---- rede ----
  async ligar() {
    this.http = http.createServer((q, r) => this.atender(q, r));
    this.wss = new WebSocketServer({ server: this.http });
    this.wss.on('connection', (ws) => this.conectar(ws));
    await new Promise((ok) => this.http.listen(0, '127.0.0.1', ok));
    this.porta = this.http.address().port;
    this.base = `http://127.0.0.1:${this.porta}`;
    this.despachante = getGlobalDispatcher(); setGlobalDispatcher(new DesviaCdn(this.base));
    return this;
  }
  async fechar() {
    globalThis.Date = DataReal; setGlobalDispatcher(this.despachante);
    for (const c of this.conexoes) c.ws.terminate();
    this.wss.close(); this.http.closeAllConnections(); await new Promise((ok) => this.http.close(ok));
  }
  derrubarConexao(codigo = 4000) { for (const c of this.conexoes) c.ws.close(codigo); }

  conectar(ws) {
    const cx = { ws, pronto: false, intents: 0 };
    this.conexoes.add(cx); ws.on('close', () => this.conexoes.delete(cx)); ws.on('error', () => {});
    const mandar = (o) => { this.ultimaAtividade = performance.now(); ws.send(limpo(o)); };
    mandar({ op: 10, s: null, t: null, d: { heartbeat_interval: 41250 } });
    ws.on('message', (bruto) => {
      const { op, d } = JSON.parse(bruto);
      if (op === 1) return mandar({ op: 11 });
      if (op === 2) {
        if (d.token !== this.token) return ws.close(4004, 'Authentication failed.');
        if (d.intents & this.intentsNegadas) return ws.close(4014, 'Disallowed intent(s).');
        cx.intents = d.intents; cx.sessao = randomBytes(16).toString('hex'); this.sessao = cx.sessao; this.intents = d.intents;
        mandar({ op: 0, s: ++this.seq, t: 'READY', d: { v: 10, user: { ...this.bot, verified: true, mfa_enabled: true, email: null, flags: 0 }, guilds: [...this.guilds.values()].map((g) => ({ id: g.id, unavailable: true })), session_id: cx.sessao, resume_gateway_url: `ws://127.0.0.1:${this.porta}`, shard: d.shard, application: { id: this.aplicacao.id, flags: 0 } } });
        cx.pronto = true;
        for (const g of this.guilds.values()) mandar({ op: 0, s: ++this.seq, t: 'GUILD_CREATE', d: this.guildCompleta(g) });
        return undefined;
      }
      if (op === 6) {
        if (d.session_id !== this.sessao) return mandar({ op: 9, d: false });
        cx.intents = this.intents; cx.pronto = true;
        for (const { pacote, ev } of this.historico) if (pacote.s > d.seq && this.recebe(cx, ev)) mandar(pacote);
        return mandar({ op: 0, s: ++this.seq, t: 'RESUMED', d: {} });
      }
      if (op === 8) return this.pedirMembros(cx, d, mandar);
      return undefined;
    });
  }
  pedirMembros(cx, d, mandar) {
    const g = this.guilds.get(d.guild_id);
    if (!g) return;
    if (!d.user_ids && !d.query && !d.limit && !(cx.intents & I.GuildMembers)) { cx.ws.close(4014, 'Disallowed intent(s).'); return; }
    let ids = [...g.members.keys()]; let nao = [];
    if (d.user_ids) { const l = [d.user_ids].flat(); ids = l.filter((x) => g.members.has(x)).slice(0, 100); nao = l.filter((x) => !g.members.has(x)); } else if (d.query) ids = ids.filter((x) => { const u = this.usuarios.get(x); return [u.username, g.members.get(x).nick].some((n) => n?.toLowerCase().startsWith(d.query.toLowerCase())); });
    if (d.limit) ids = ids.slice(0, d.limit);
    const total = Math.max(1, Math.ceil(ids.length / 1000));
    for (let n = 0; n < total; n++) mandar({ op: 0, s: ++this.seq, t: 'GUILD_MEMBERS_CHUNK', d: { guild_id: g.id, members: ids.slice(n * 1000, (n + 1) * 1000).map((x) => this.membro(g, x)), chunk_index: n, chunk_count: total, not_found: nao, nonce: d.nonce } });
  }

  // Faz as próximas `vezes` requisições que casarem falharem. { metodo, rota: RegExp, status, code, mensagem, retryAfter }
  falharProximas(f) { this.falhas.push({ vezes: 1, status: 500, code: 0, mensagem: '500: Internal Server Error', ...f }); }

  async atender(req, res) {
    this.emAndamento++; this.ultimaAtividade = performance.now();
    const u = new URL(req.url, this.base);
    try {
      const pedacos = []; for await (const p of req) pedacos.push(p);
      const bruto = Buffer.concat(pedacos);
      if (!u.pathname.startsWith('/api')) {
        const a = /^\/(avatars|emojis)\//.test(u.pathname) || parseInt(u.searchParams.get('ex') ?? '0', 16) * 1000 > this.agora() ? this.arquivos.get(u.pathname) : null;
        res.writeHead(a ? 200 : 404, { 'content-type': a?.tipo ?? 'text/plain', 'content-length': a?.dados.length ?? 0 }); res.end(a?.dados); return;
      }
      const rota = u.pathname.replace(/^\/api(\/v\d+)?/, '');
      const reg = { metodo: req.method, rota, consulta: Object.fromEntries(u.searchParams), em: this.agora() };
      this.requisicoes.push(reg);
      const responder = (status, corpo, extra = {}) => { reg.status = status; const t = corpo === undefined || status === 204 ? '' : limpo(corpo); res.writeHead(status, { ...(t ? { 'content-type': 'application/json' } : {}), ...extra }); res.end(t); };
      try {
        let corpo; let arquivos = [];
        const ct = req.headers['content-type'] ?? '';
        if (ct.startsWith('multipart/form-data')) {
          const f = await new Response(bruto, { headers: { 'content-type': ct } }).formData();
          corpo = f.has('payload_json') ? JSON.parse(f.get('payload_json')) : Object.fromEntries([...f].filter(([, v]) => typeof v === 'string'));
          for (const [k, v] of f) if (typeof v !== 'string') arquivos.push({ n: Number(/\[(\d+)\]/.exec(k)?.[1] ?? arquivos.length), nome: v.name, tipo: v.type, dados: Buffer.from(await v.arrayBuffer()) });
        } else if (bruto.length) { try { corpo = JSON.parse(bruto); } catch { falha(400, 50109, 'The request body contains invalid JSON.'); } }
        if (this.latencia) await new Promise((ok) => setTimeout(ok, this.latencia)); // d.latencia: ms por requisição
        reg.corpo = corpo; reg.arquivos = arquivos.map((a) => a.nome);
        const f = this.falhas.find((x) => (!x.metodo || x.metodo === req.method) && x.rota.test(rota) && (!x.se || x.se(corpo)));
        if (f) {
          if (--f.vezes <= 0) this.falhas.splice(this.falhas.indexOf(f), 1);
          if (f.status === 429) { responder(429, { message: 'You are being rate limited.', retry_after: f.retryAfter ?? 0.05, global: false }, { 'retry-after': String(f.retryAfter ?? 0.05), 'x-ratelimit-scope': 'user' }); return; }
          falha(f.status, f.code, f.mensagem);
        }
        let motivo;
        if (req.headers['x-audit-log-reason']) { motivo = decodeURIComponent(req.headers['x-audit-log-reason']); reg.motivo = motivo; if ([...motivo].length > 512) falha(400, 50035, 'Invalid Form Body', { _errors: [{ code: 'BASE_TYPE_MAX_LENGTH', message: 'Audit log reason must be 512 or fewer in length.' }] }); }
        const semToken = /^\/interactions\//.test(rota) || /^\/webhooks\/\d+\/[^/]+/.test(rota) || rota === '/gateway';
        if (!semToken && req.headers.authorization !== `Bot ${this.token}`) falha(401, 0, '401: Unauthorized');
        const r = await tratar(this, { metodo: req.method, rota, q: u.searchParams, corpo: corpo ?? {}, arquivos, motivo, ator: this.bot.id });
        responder(r === undefined ? 204 : 200, r);
      } catch (e) {
        if (!(e instanceof ErroApi)) { console.error('[discord-falso] erro interno em', req.method, rota, e); reg.interno = e; }
        reg.code = e.code ?? 0; reg.mensagem = e.message; reg.detalhes = e.errors;
        responder(e.status ?? 500, { message: e.message, code: e.code ?? 0, ...(e.errors ? { errors: e.errors } : {}) });
      }
    } finally { this.emAndamento--; this.ultimaAtividade = performance.now(); }
  }
  // Espera o bot terminar: nenhuma requisição aberta e nenhum evento novo por `calma` ms.
  async quieto(calma = 40, limite = 15000) {
    const { trabalhando } = require('../../nucleo/oficina');
    const fim = performance.now() + limite; let paradas = 0; let vista = -1;
    // Conta voltas do laço de eventos, não só tempo: com a máquina ocupada, 40 ms podem passar sem o bot ter tido a vez.
    for (;;) {
      await new Promise((ok) => setTimeout(ok, 5));
      if (trabalhando()) this.ultimaAtividade = performance.now(); // imagem saindo da oficina
      if (this.emAndamento || this.ultimaAtividade !== vista) { paradas = 0; vista = this.ultimaAtividade; } else paradas++;
      if (paradas >= calma / 5 && performance.now() - this.ultimaAtividade >= calma) return;
      if (performance.now() > fim) throw new Error('o bot não parou de fazer requisições');
    }
  }
}
module.exports = { DiscordFalso, copia, limpo };
