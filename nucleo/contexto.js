// O "ctx" é o que cada módulo recebe. Tudo que pune, avisa ou registra passa por aqui.
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { PermissionFlagsBits: P, EmbedBuilder, ChannelType, OverwriteType } = require('discord.js');
const { DIA, cortar, explicar, textoDuracao, quando } = require('./util');

const TIMEOUT_MAX = 28 * DIA - 60_000; // limite do Discord; punições maiores são renovadas
const CORES = { info: 0x5865f2, ok: 0x57f287, aviso: 0xfee75c, grave: 0xed4245 };
const PERM_TIPO = { timeout: 'ModerateMembers', kick: 'KickMembers', ban: 'BanMembers', softban: 'BanMembers', quarentena: 'ManageRoles' };
const NOME_TIPO = { aviso: 'Aviso', nota: 'Nota', timeout: 'Silenciamento', kick: 'Expulsão', ban: 'Banimento', softban: 'Expulsão com limpeza', quarentena: 'Quarentena', desban: 'Desbanimento', liberar: 'Punição retirada' };

function criarContexto({ client, db, pasta, modulos, agora = Date.now }) {
  const bus = new EventEmitter();
  bus.setMaxListeners(60); // cada módulo escuta uma vez; o aviso padrão do Node é com 10
  bus.on('error', console.error);
  const travas = new Map();
  const ctx = { client, db, pasta, bus, agora, CORES, NOME_TIPO, modulos };

  // ---- configuração (padrões do módulo + o que foi salvo) ----
  const cacheCfg = new Map();
  ctx.cfg = (guildId, modulo) => {
    const k = `${guildId}:${modulo}`;
    if (!cacheCfg.has(k)) {
      const l = db.get('SELECT valor FROM config WHERE guild = ? AND modulo = ?', guildId, modulo);
      cacheCfg.set(k, { ...structuredClone(modulos.get(modulo)?.padrao ?? {}), ...(l ? JSON.parse(l.valor) : {}) });
    }
    return cacheCfg.get(k);
  };
  ctx.salvarCfg = (guildId, modulo, mudancas) => {
    const l = db.get('SELECT valor FROM config WHERE guild = ? AND modulo = ?', guildId, modulo);
    const novo = { ...(l ? JSON.parse(l.valor) : {}), ...mudancas };
    db.run('INSERT INTO config VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET valor = excluded.valor', guildId, modulo, JSON.stringify(novo));
    cacheCfg.delete(`${guildId}:${modulo}`);
    bus.emit('cfgSalva', { guildId, modulo });
    return ctx.cfg(guildId, modulo);
  };

  // ---- estado da verificação +18 (arquivos JSON da v1/v2, mantidos por compatibilidade) ----
  const estados = new Map();
  const arqVerif = (id) => path.join(pasta, `${id}.json`);
  const gravar = (f, dado) => { fs.writeFileSync(`${f}.tmp`, JSON.stringify(dado, null, 2)); fs.renameSync(`${f}.tmp`, f); };
  ctx.verif = (id) => {
    if (!estados.has(id)) estados.set(id, fs.existsSync(arqVerif(id)) ? JSON.parse(fs.readFileSync(arqVerif(id), 'utf8')) : null);
    return estados.get(id);
  };
  ctx.salvarVerif = (id, estado) => { estados.set(id, estado); if (estado) gravar(arqVerif(id), estado); else fs.rmSync(arqVerif(id), { force: true }); };
  ctx.historicoPermissoes = (id) => {
    const f = path.join(pasta, `${id}.permissoes.json`);
    return { ler: () => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : []), salvar: (l) => gravar(f, l) };
  };

  // ---- trava: uma operação grande por servidor de cada vez ----
  ctx.ocupado = (id) => travas.has(id);
  ctx.travar = (id, nome) => { if (travas.has(id)) throw new Error(`Já há uma operação em andamento: ${travas.get(id)}.`); travas.set(id, nome); };
  ctx.destravar = (id) => travas.delete(id);
  ctx.comTrava = async (id, nome, fn) => {
    ctx.travar(id, nome);
    try { return await fn(); } finally { ctx.destravar(id); }
  };

  // ---- pessoas ----
  ctx.ehStaff = (membro) => {
    if (!membro) return false;
    if (membro.id === membro.guild.ownerId || membro.permissions.any([P.Administrator, P.ManageGuild, P.ModerateMembers, P.BanMembers, P.KickMembers])) return true;
    return ctx.cfg(membro.guild.id, 'geral').cargosStaff.some((id) => membro.roles.cache.has(id));
  };
  // Um cargo sem nenhuma permissão do Discord ainda pode dar poder: por estar na lista da staff ou por abrir um canal privado da equipe.
  client.cargoDaEquipe = (cargo) => {
    const { guild } = cargo; const g = ctx.cfg(guild.id, 'geral'); if (g.cargosStaff.includes(cargo.id)) return 'esse cargo é da equipe do bot';
    return guild.channels.cache.some((c) => (c.id === g.categoriaStaff || (g.categoriaStaff && c.parentId === g.categoriaStaff) || [g.canalLogs, g.canalAlertas].includes(c.id)) && c.permissionOverwrites?.cache.get(cargo.id)?.allow.has(P.ViewChannel)) ? 'esse cargo abre canais da equipe' : null;
  };
  // Devolve o motivo de não poder punir, ou null.
  ctx.protegido = (guild, membro, autor) => {
    if (!membro) return null;
    if (membro.id === client.user.id) return 'não posso punir a mim mesmo';
    if (membro.id === guild.ownerId) return 'é o dono do servidor';
    if (autor && autor.id === membro.id) return 'você não pode punir a si mesmo';
    if (autor && autor.id !== guild.ownerId && autor.roles && membro.roles.highest.comparePositionTo(autor.roles.highest) >= 0) return 'o cargo dessa pessoa é igual ou maior que o seu';
    if (!autor && (membro.user.bot || ctx.ehStaff(membro))) return 'é da equipe ou é um bot';
    if (!membro.manageable) return 'o cargo dessa pessoa está acima do meu';
    return null;
  };

  // ---- mensagens ----
  ctx.embed = (titulo, texto, cor = 'info') => new EmbedBuilder().setTitle(cortar(titulo, 256)).setColor(CORES[cor] ?? cor).setDescription(cortar(texto || '\u200b', 4000)).setTimestamp(agora());
  const enviarEm = async (guild, canalId, payload) => {
    const canal = canalId && guild.channels.cache.get(canalId);
    if (!canal?.isTextBased() || ctx.desligado) return null; // tarefas atrasadas de um bot já desligado
    return canal.send({ allowedMentions: { parse: [] }, ...payload }).catch((e) => { console.error(`[${guild.name}] log falhou: ${e.message}`); return null; });
  };
  // Registro comum. Nunca lança erro.
  ctx.log = (guild, titulo, texto, cor = 'info', extra = {}) => enviarEm(guild, ctx.cfg(guild.id, 'geral').canalLogs, { embeds: [ctx.embed(titulo, texto, cor)], ...extra });
  // Algo que a staff precisa ver ou decidir (aceita components). Cai no canal de logs se não houver canal de alertas.
  ctx.alertar = async (guild, titulo, texto, cor = 'aviso', extra = {}) => {
    const g = ctx.cfg(guild.id, 'geral');
    const ping = g.cargoAlerta ? { content: `<@&${g.cargoAlerta}>`, allowedMentions: { roles: [g.cargoAlerta] } } : {};
    const payload = { ...ping, embeds: [ctx.embed(titulo, texto, cor)], ...extra };
    // Canal de alertas apagado ou fechado para o bot: o aviso não pode se perder.
    return await enviarEm(guild, g.canalAlertas, payload) ?? enviarEm(guild, g.canalLogs, payload);
  };
  // DM. Devolve true se chegou. O módulo de atendimento escuta "dm" para guardar o que o bot enviou.
  ctx.dm = async (usuario, guild, payload) => {
    try {
      const u = typeof usuario === 'string' ? await client.users.fetch(usuario) : usuario;
      if (u.bot) return false;
      const msg = await u.send(payload);
      bus.emit('dm', { guild, usuarioId: u.id, mensagem: msg });
      return true;
    } catch (e) { bus.emit('dm-falhou', { guild, usuarioId: usuario.id ?? usuario, erro: e.message, codigo: e.code }); return false; }
  };
  ctx.convite = async (guild, { usos = 1, dias = 7, motivo } = {}) => {
    const eu = guild.members.me;
    const v = ctx.verif(guild.id);
    const serve = (c) => c && [ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildVoice].includes(c.type) && c.permissionsFor(eu)?.has([P.ViewChannel, P.CreateInstantInvite]);
    const canal = [guild.channels.cache.get(v?.textoId), guild.rulesChannel, guild.systemChannel, ...guild.channels.cache.values()].find(serve);
    if (!canal) return null;
    const inv = await canal.createInvite({ maxUses: usos, maxAge: Math.min(dias, 7) * 86400, unique: true, reason: motivo }).catch(() => null);
    return inv?.url ?? null;
  };

  // ---- punições e casos ----
  ctx.criarCaso = (guildId, { usuario, autor, tipo, motivo, origem = 'manual', expiraEm = null }) => db.transacao(() => {
    const { n } = db.get('SELECT COALESCE(MAX(numero), 0) + 1 AS n FROM casos WHERE guild = ?', guildId);
    db.run('INSERT INTO casos (guild, numero, usuario, autor, tipo, motivo, origem, criado_em, expira_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      guildId, n, usuario, autor, tipo, cortar(motivo, 1000), origem, agora(), expiraEm);
    return n;
  });

  const textoDM = (guild, tipo, motivo, duracao, o, convite) => {
    const linhas = [`**Motivo:** ${cortar(motivo, 1000)}`];
    if (['timeout', 'ban'].includes(tipo)) linhas.push(`**Duração:** ${textoDuracao(duracao)}`);
    if (o.mensagem) linhas.push('', cortar(o.mensagem, 2000));
    if (convite) linhas.push('', `**Convite para voltar** (1 uso, vale 7 dias): ${convite}`);
    const at = ctx.cfg(guild.id, 'atendimento');
    if (at.ativo) {
      if (['ban', 'kick', 'softban'].includes(tipo)) { if (at.conviteApelacao) linhas.push('', `Para contestar, entre em ${at.conviteApelacao} e me mande uma mensagem aqui.`); }
      else linhas.push('', 'Para contestar, responda aqui. A equipe vai receber sua mensagem.');
    }
    return { embeds: [ctx.embed(`${NOME_TIPO[tipo]} em ${guild.name}`, linhas.join('\n'), tipo === 'aviso' ? 'aviso' : 'grave')] };
  };

  /**
   * Pune e registra. tipo: aviso | timeout | kick | ban | softban | quarentena
   * usuarioId: string. autor: GuildMember (manual) ou null (automático; nunca pune staff nem bots).
   * o: { motivo, duracao(ms|null), origem, mensagem(texto extra na DM), convite:true (kick/softban), apagarSegundos(ban/softban, até 604800), silencioso }
   * Devolve { ok, caso, dm, erro }. Não lança erro.
   */
  // Só "não é membro" conta como ausência. Falha de rede tem de parar a punição, senão a hierarquia seria ignorada.
  const buscarMembro = (guild, id) => guild.members.fetch(id).catch((e) => { if ([10007, 10013].includes(e.code)) return null; throw e; });
  ctx.buscarMembro = buscarMembro; // null só para quem saiu mesmo. Queda de rede vira erro: não pode passar por "saiu do servidor"
  // Com a verificação ligada, desfazer algo antigo não pode devolver "Ver canal" a @everyone. Anota o canal, para voltar a abrir se a verificação for removida.
  ctx.naoReabrir = (canal) => { const v = ctx.verif(canal.guild.id); if (!v || [v.textoId, v.vozId].includes(canal.id)) return false; if (v.backup?.canais && !v.backup.canais.includes(canal.id)) { v.backup.canais.push(canal.id); ctx.salvarVerif(canal.guild.id, v); } return true; };
  ctx.punir = async (guild, usuarioId, tipo, autor, o = {}) => {
    const motivo = o.motivo || 'Sem motivo informado';
    const eu = guild.members.me;
    let convite = null;
    try {
      const perm = PERM_TIPO[tipo];
      if (tipo !== 'aviso' && !perm) return { ok: false, erro: `tipo desconhecido: ${tipo}` };
      if (perm && !eu.permissions.has(P[perm])) return { ok: false, erro: `falta a permissão ${perm} no meu cargo` };
      const membro = guild.members.cache.get(usuarioId) ?? await buscarMembro(guild, usuarioId);
      if (!membro && !['ban', 'softban'].includes(tipo)) return { ok: false, erro: 'essa pessoa não está no servidor' };
      const problema = ctx.protegido(guild, membro, autor);
      if (problema) return { ok: false, erro: problema };
      if (tipo === 'timeout' && membro.permissions.has(P.Administrator)) return { ok: false, erro: 'o Discord não deixa silenciar administradores' };
      if (tipo === 'softban' && await guild.bans.fetch({ user: usuarioId, force: true }).then(() => true, (e) => { if (e.code === 10026) return false; throw e; })) return { ok: false, erro: 'essa pessoa já está banida, e a limpeza tiraria o banimento. Para apagar as mensagens, use /limpar usuario' };
      let duracao = o.duracao ?? null;
      if (tipo === 'timeout' && !autor) { // automática nunca encurta um silenciamento maior
        const t = db.get("SELECT expira_em FROM temporarias WHERE guild = ? AND usuario = ? AND tipo = 'timeout'", guild.id, usuarioId);
        if (t && (t.expira_em == null || (duracao && t.expira_em > agora() + duracao))) duracao = t.expira_em == null ? null : t.expira_em - agora();
      }
      const expiraEm = ['timeout', 'ban'].includes(tipo) && duracao ? agora() + duracao : null;
      const autorId = autor?.id ?? client.user.id;
      convite = o.convite && ['kick', 'softban'].includes(tipo) ? await ctx.convite(guild, { motivo: `Retorno de ${usuarioId}` }) : null;
      // A DM vai antes: depois da saída, o bot pode não ter mais servidor em comum com a pessoa.
      const dm = o.silencioso || !membro ? false : await ctx.dm(membro.user, guild, textoDM(guild, tipo, motivo, duracao, o, convite));
      const razao = cortar(`${autor ? `${autor.user.tag}: ` : ''}${motivo}`, 480);
      const apagar = Math.min(o.apagarSegundos ?? (tipo === 'softban' ? 86400 : 0), 604800);
      if (tipo === 'timeout') await membro.timeout(Math.min(duracao ?? TIMEOUT_MAX, TIMEOUT_MAX), razao);
      if (tipo === 'kick') await membro.kick(razao);
      if (tipo === 'ban' || tipo === 'softban') await guild.bans.create(usuarioId, { reason: razao, deleteMessageSeconds: apagar });
      if (tipo === 'softban') await guild.bans.remove(usuarioId, 'Softban: só para limpar as mensagens');
      const abertos = tipo === 'quarentena' ? await colocarEmQuarentena(guild, membro, razao) : [];
      const furos = tipo === 'quarentena' ? [...new Set([...ctx.furosQuarentena(guild.id), ...abertos])] : [];
      const aviso = furos.length ? `A quarentena não esconde ${furos.length} canais, porque não consigo mudar as permissões deles: ${cortar(furos.map((id) => `<#${id}>`).join(' '), 500)}` : null;
      const caso = ctx.criarCaso(guild.id, { usuario: usuarioId, autor: autorId, tipo, motivo, origem: o.origem, expiraEm });
      if (['timeout', 'ban'].includes(tipo)) {
        // Timeout longo ou permanente fica aqui para ser renovado; ban com prazo, para ser retirado.
        if (expiraEm || tipo === 'timeout') db.run('INSERT INTO temporarias VALUES (?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET expira_em = excluded.expira_em, caso = excluded.caso', guild.id, usuarioId, tipo, expiraEm, caso);
        else db.run('DELETE FROM temporarias WHERE guild = ? AND usuario = ? AND tipo = ?', guild.id, usuarioId, tipo);
      }
      await ctx.log(guild, `Caso #${caso} · ${NOME_TIPO[tipo]}`, [
        `**Usuário:** <@${usuarioId}> (\`${usuarioId}\`)`, `**Por:** ${autor ? `<@${autorId}>` : `automático (${o.origem ?? 'bot'})`}`,
        `**Motivo:** ${motivo}`, ...(expiraEm ? [`**Até:** ${quando(expiraEm)}`] : []),
        `**DM:** ${o.silencioso ? 'não enviada' : dm ? 'entregue' : 'não chegou'}${convite ? ' · com convite' : ''}`, ...(aviso ? [`⚠️ ${aviso}`] : [])].join('\n'), tipo === 'aviso' ? 'aviso' : 'grave');
      bus.emit('punicao', { guild, usuarioId, tipo, caso, motivo, autorId, origem: o.origem ?? 'manual' });
      return { ok: true, caso, dm, convite, aviso };
    } catch (e) {
      if (convite) await guild.invites.delete(convite.split('/').pop(), 'A expulsão falhou').catch(() => {});
      console.error(`[${guild.name}] punir ${tipo}:`, e.message); return { ok: false, erro: explicar(e) }; }
  };

  // Desfaz ban, timeout ou quarentena. Devolve { ok, erro, caso }.
  ctx.retirar = async (guild, usuarioId, tipo, autor, motivo = 'Punição retirada') => {
    let aviso = null;
    try {
      if (tipo === 'ban') await guild.bans.remove(usuarioId, cortar(motivo, 480));
      else {
        const membro = await buscarMembro(guild, usuarioId);
        if (tipo === 'timeout' && membro) await membro.timeout(null, cortar(motivo, 480));
        if (tipo === 'quarentena') {
          const presos = await tirarDaQuarentena(guild, usuarioId, membro, motivo);
          ctx.reiniciarPrazo?.(guild, usuarioId); // preso, não tinha como se verificar
          if (presos.length) aviso = `Não consegui devolver a permissão pessoal em ${presos.length} canais. Confira à mão: ${cortar(presos.map((id) => `<#${id}>`).join(' '), 500)}`;
        }
      }
      db.run('DELETE FROM temporarias WHERE guild = ? AND usuario = ? AND tipo = ?', guild.id, usuarioId, tipo);
      const caso = ctx.criarCaso(guild.id, { usuario: usuarioId, autor: autor?.id ?? client.user.id, tipo: tipo === 'ban' ? 'desban' : 'liberar', motivo });
      await ctx.log(guild, `Caso #${caso} · ${tipo === 'ban' ? NOME_TIPO.desban : `${NOME_TIPO[tipo]} retirada`}`, `**Usuário:** <@${usuarioId}> (\`${usuarioId}\`)\n**Por:** ${autor ? `<@${autor.id}>` : 'automático'}\n**Motivo:** ${motivo}${aviso ? `\n⚠️ ${aviso}` : ''}`, 'ok');
      return { ok: true, caso, aviso };
    } catch (e) { return { ok: false, erro: explicar(e) }; }
  };

  // ---- quarentena: guarda os cargos e deixa só o cargo que esconde todos os canais ----
  ctx.emQuarentena = (guildId, usuarioId) => Boolean(db.get('SELECT 1 AS x FROM quarentenas WHERE guild = ? AND usuario = ?', guildId, usuarioId));
  // O bot só pode negar o que ele mesmo tem; pedir uma a mais faria o Discord recusar tudo.
  const esconder = (guild) => Object.fromEntries(['ViewChannel', 'SendMessages', 'Connect'].filter((p) => guild.members.me.permissions.has(P[p])).map((p) => [p, false]));
  const furosQ = new Map();
  ctx.furosQuarentena = (guildId) => furosQ.get(guildId) ?? [];
  // Uma criação por servidor de cada vez: sem isso, uma raid criaria vários cargos Quarentena.
  const criandoQ = new Map();
  ctx.garantirQuarentena = (guild) => {
    if (!criandoQ.has(guild.id)) criandoQ.set(guild.id, garantirQ(guild).finally(() => criandoQ.delete(guild.id)));
    return criandoQ.get(guild.id);
  };
  const garantirQ = async (guild) => {
    const g = ctx.cfg(guild.id, 'geral');
    let cargo = guild.roles.cache.get(g.cargoQuarentena);
    if (!cargo) {
      cargo = await guild.roles.create({ name: 'Quarentena', permissions: [], reason: 'Quarentena do bot' });
      ctx.salvarCfg(guild.id, 'geral', { cargoQuarentena: cargo.id });
    }
    const furos = []; const eu = guild.members.me; const mudar = esconder(guild);
    for (const c of guild.channels.cache.values()) {
      if (!c.permissionOverwrites || c.id === g.canalQuarentena || c.permissionOverwrites.cache.get(cargo.id)?.deny.has(P.ViewChannel)) continue;
      let ok = false;
      // Sem acesso, nem tenta: numa raid, centenas de recusas fariam o Discord bloquear o bot.
      if (mudar.ViewChannel === false && c.permissionsFor(eu)?.has([P.ViewChannel, P.ManageRoles, ...([ChannelType.GuildVoice, ChannelType.GuildStageVoice].includes(c.type) ? [P.Connect] : [])])) ok = await c.permissionOverwrites.edit(cargo.id, mudar, { type: OverwriteType.Role, reason: 'Quarentena do bot' }).then(() => true, (e) => { console.error(`[${guild.name}] quarentena em ${c.name}: ${e.message}`); return false; });
      if (!ok && c.permissionsFor(guild.roles.everyone)?.has(P.ViewChannel)) furos.push(c.id);
    }
    furosQ.set(guild.id, furos);
    return cargo;
  };
  ctx.quarentenaEmCanalNovo = async (canal) => {
    const g = ctx.cfg(canal.guild.id, 'geral');
    if (g.cargoQuarentena && canal.permissionOverwrites && canal.id !== g.canalQuarentena && canal.guild.roles.cache.has(g.cargoQuarentena)) {
      await canal.permissionOverwrites.edit(g.cargoQuarentena, esconder(canal.guild), { type: OverwriteType.Role });
    }
  };
  // Permissão pessoal, ou de um cargo que o bot não tira (impulsionador), vence o bloqueio do cargo Quarentena.
  // Fecha esses canais para a pessoa, guarda como estavam e devolve os que não deu para fechar.
  async function fecharPessoais(guild, membro, ficam, razao) {
    const falhas = []; const g = ctx.cfg(guild.id, 'geral');
    for (const c of guild.channels.cache.values()) {
      if (!c.permissionOverwrites || c.id === g.canalQuarentena) continue;
      const cache = c.permissionOverwrites.cache; const o = cache.get(membro.id);
      if (!o?.allow.has(P.ViewChannel) && (o?.deny.has(P.ViewChannel) || !ficam.some((r) => cache.get(r.id)?.allow.has(P.ViewChannel)))) continue;
      const salvo = db.run('INSERT INTO quarentena_canais VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING', guild.id, membro.id, c.id, o ? 1 : 0, o?.allow.has(P.ViewChannel) ? 1 : 0).changes;
      try { await c.permissionOverwrites.edit(membro.id, { ViewChannel: false }, { type: OverwriteType.Member, reason: razao }); } catch (e) {
        console.error(`[${guild.name}] quarentena de ${membro.id} em ${c.name}: ${e.message}`); falhas.push(c.id);
        if (salvo) db.run('DELETE FROM quarentena_canais WHERE guild = ? AND usuario = ? AND canal = ?', guild.id, membro.id, c.id);
      }
    }
    return falhas;
  }
  async function abrirPessoais(guild, usuarioId, motivo) {
    const falhas = []; const razao = cortar(motivo, 480);
    for (const l of db.all('SELECT * FROM quarentena_canais WHERE guild = ? AND usuario = ?', guild.id, usuarioId)) {
      const c = guild.channels.cache.get(l.canal); const o = c?.permissionOverwrites?.cache.get(usuarioId);
      try {
        // Se a equipe já mudou essa permissão à mão, fica como ela deixou.
        if (o?.deny.has(P.ViewChannel)) {
          if (!l.existia && o.allow.bitfield === 0n && o.deny.bitfield === P.ViewChannel) await c.permissionOverwrites.delete(usuarioId, razao);
          else await c.permissionOverwrites.edit(usuarioId, { ViewChannel: l.antes ? true : null }, { type: OverwriteType.Member, reason: razao });
        }
      } catch (e) { console.error(`[${guild.name}] fim da quarentena em ${c.name}: ${e.message}`); falhas.push(l.canal); }
    }
    db.run('DELETE FROM quarentena_canais WHERE guild = ? AND usuario = ?', guild.id, usuarioId);
    return falhas;
  }
  // O backup recriou canais: a permissão guardada acompanha o ID novo.
  bus.on('idsTrocados', ({ guild, mapa }) => { for (const { canal } of db.all('SELECT DISTINCT canal FROM quarentena_canais WHERE guild = ?', guild.id)) if (mapa.has(canal) && mapa.get(canal) !== canal) db.run('UPDATE OR REPLACE quarentena_canais SET canal = ? WHERE guild = ? AND canal = ?', mapa.get(canal), guild.id, canal); });
  async function colocarEmQuarentena(guild, membro, razao) {
    const cargo = await ctx.garantirQuarentena(guild);
    if (!cargo.editable) throw new Error('o cargo Quarentena está acima do meu');
    const tirar = membro.roles.cache.filter((r) => r.id !== guild.id && r.id !== cargo.id && !r.managed && r.editable);
    const ficam = membro.roles.cache.filter((r) => r.id !== guild.id && r.id !== cargo.id && !tirar.has(r.id));
    const nova = db.run('INSERT INTO quarentenas VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING', guild.id, membro.id, JSON.stringify([...tirar.keys()]), agora());
    try { await membro.roles.set([cargo.id, ...ficam.keys()], razao); } catch (e) {
      // Só apaga o que esta chamada criou, para não perder os cargos já guardados.
      if (nova.changes) db.run('DELETE FROM quarentenas WHERE guild = ? AND usuario = ?', guild.id, membro.id);
      throw e;
    }
    // Perder a permissão de ver o canal não tira ninguém da chamada em que já está.
    if (membro.voice?.channelId) await membro.voice.disconnect(razao).catch(() => {});
    return fecharPessoais(guild, membro, ficam, razao);
  }
  async function tirarDaQuarentena(guild, usuarioId, membro, motivo) {
    const l = db.get('SELECT cargos FROM quarentenas WHERE guild = ? AND usuario = ?', guild.id, usuarioId);
    if (!l) throw new Error('essa pessoa não está em quarentena');
    if (membro) {
      const q = ctx.cfg(guild.id, 'geral').cargoQuarentena;
      const voltar = JSON.parse(l.cargos).filter((id) => guild.roles.cache.get(id)?.editable);
      await membro.roles.set([...new Set([...membro.roles.cache.keys()].filter((id) => id !== q && id !== guild.id).concat(voltar))], motivo);
    }
    db.run('DELETE FROM quarentenas WHERE guild = ? AND usuario = ?', guild.id, usuarioId);
    return abrirPessoais(guild, usuarioId, motivo);
  }
  // Quem sai e volta não escapa da quarentena.
  ctx.aoEntrar = async (membro) => {
    if (!ctx.emQuarentena(membro.guild.id, membro.id)) return;
    const cargo = await ctx.garantirQuarentena(membro.guild);
    await membro.roles.set([cargo.id], 'Voltou ainda em quarentena');
    await fecharPessoais(membro.guild, membro, membro.roles.cache.filter((r) => r.managed), 'Voltou ainda em quarentena');
  };

  // Roda a cada minuto: tira bans vencidos e renova timeouts longos.
  const conferidos = new Map(); // quem está fora da memória é buscado no máximo a cada 12 h
  ctx.varrerTemporarias = async () => {
    for (const t of db.all('SELECT * FROM temporarias')) {
      const guild = client.guilds.cache.get(t.guild);
      if (!guild?.available) continue;
      const venceu = t.expira_em != null && t.expira_em <= agora();
      if (t.tipo === 'ban') {
        if (!venceu) continue;
        const r = await ctx.retirar(guild, t.usuario, 'ban', null, `Fim do prazo do caso #${t.caso}`); if (r.ok) bus.emit('banVencido', { guild, id: t.usuario, caso: t.caso });
        if (!r.ok && /unknown ban/i.test(r.erro)) db.run('DELETE FROM temporarias WHERE guild = ? AND usuario = ? AND tipo = ?', t.guild, t.usuario, 'ban');
        continue;
      }
      if (venceu) { db.run('DELETE FROM temporarias WHERE guild = ? AND usuario = ? AND tipo = ?', t.guild, t.usuario, 'timeout'); continue; }
      let membro = guild.members.cache.get(t.usuario);
      const k = `${t.guild}:${t.usuario}`;
      if (!membro && (t.expira_em == null || t.expira_em - agora() > DIA) && agora() - (conferidos.get(k) ?? -Infinity) > DIA / 2) {
        if (conferidos.size > 5000) conferidos.clear();
        conferidos.set(k, agora());
        membro = await guild.members.fetch(t.usuario).catch(() => null);
      }
      // Sem castigo nenhum: alguém o retirou pelo próprio Discord. Não devolver. (O 1º minuto espera o evento de atualização chegar.)
      const caso = db.get('SELECT criado_em FROM casos WHERE guild = ? AND numero = ?', t.guild, t.caso);
      if (membro && membro.communicationDisabledUntilTimestamp == null && agora() - (caso?.criado_em ?? 0) > 60_000) { db.run('DELETE FROM temporarias WHERE guild = ? AND usuario = ? AND tipo = ?', t.guild, t.usuario, 'timeout'); continue; }
      const fim = membro?.communicationDisabledUntilTimestamp ?? 0;
      const falta = t.expira_em == null ? TIMEOUT_MAX : Math.min(t.expira_em - agora(), TIMEOUT_MAX);
      // Renova quando faltar menos de 1 dia do limite do Discord e a punição for maior que isso.
      if (membro && fim - agora() < DIA && falta > fim - agora() + 60_000) await membro.timeout(falta, `Renovação do caso #${t.caso}`).catch((e) => console.error(e.message));
    }
  };
  return ctx;
}
module.exports = { criarContexto, CORES, NOME_TIPO };
