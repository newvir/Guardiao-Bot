// Entrada: contas suspeitas, desafio de quarentena, raids e modo pânico.
const {
  SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle, EmbedBuilder,
  AttachmentBuilder, ChannelType, OverwriteType, AuditLogEvent, UserFlags, PermissionFlagsBits: P,
} = require('discord.js');
const { MIN, HORA, DIA, cortar, textoDuracao, quando, normalizar } = require('../nucleo/util');

const MAX_BANIDOS = 1000; const MAX_LIMPEZA = 1000; const MUITOS = 10; const MAX_EXCECOES = 190; // cabe no modal do /config
const JANELA_SERIE = 10 * MIN; const RAID_DURA = 10 * MIN;
const linha = (...c) => new ActionRowBuilder().addComponents(...c);
const botao = (id, rotulo, estilo = ButtonStyle.Secondary, travado = false) => new ButtonBuilder().setCustomId(id).setLabel(rotulo).setStyle(estilo).setDisabled(travado);
const limpo = (s) => cortar(String(s ?? '').replace(/[`\n]/g, ' '), 60);
const ids = (lista) => new Set((lista ?? []).map((x) => /\d{17,20}/.exec(x)?.[0]).filter(Boolean));

// ---- filas em memória: uma operação de cada vez por chave ----
const filas = new Map();
function naFila(chave, fn) {
  const p = (filas.get(chave) ?? Promise.resolve()).catch(() => {}).then(fn);
  filas.set(chave, p);
  const fim = () => { if (filas.get(chave) === p) filas.delete(chave); };
  p.then(fim, fim);
  return p;
}
async function emParalelo(itens, n, fn) {
  const resto = [...itens];
  await Promise.all(Array.from({ length: Math.min(n, resto.length) }, async () => { while (resto.length) await fn(resto.shift()); }));
}

// ---- comparação de nomes ----
const chaveNome = (s) => normalizar(s).replace(/[^\p{L}\p{N}]/gu, '').slice(0, 40);
// Nome sem o número do fim: "ana_01" e "ana_02" têm a mesma raiz. Não usa normalizar(), que troca números por letras.
const raizNome = (s) => { const r = String(s ?? '').normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '').replace(/\p{N}+$/u, '').slice(0, 40); return r.length >= 4 ? r : null; };
function distancia(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let ant = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const at = [i]; let menor = i;
    for (let j = 1; j <= b.length; j++) { at[j] = Math.min(ant[j] + 1, at[j - 1] + 1, ant[j - 1] + (a[i - 1] !== b[j - 1])); menor = Math.min(menor, at[j]); }
    if (menor > max) return max + 1;
    ant = at;
  }
  return ant[b.length];
}
// 0 = diferente, 1 = parecido, 2 = igual. Nomes curtos coincidem por acaso, então são ignorados.
function comparar(a, b) {
  const [x, y] = [chaveNome(a), chaveNome(b)];
  const menor = Math.min(x.length, y.length);
  if (menor < 5) return 0;
  if (x === y) return menor >= 8 ? 2 : 1;
  if (menor >= 7 && (x.startsWith(y) || y.startsWith(x))) return 1;
  const [r, s] = [raizNome(a), raizNome(b)];
  if (r && r === s && r.length >= 6) return 1;
  const max = menor < 6 ? 0 : menor < 8 ? 1 : 2;
  return max && distancia(x, y, max) <= max ? 1 : 0;
}

// ---- análise ----
// Conta de propaganda costuma usar o próprio nome como link. NFKC desfaz letras enfeitadas. Ponto é comum em nome de usuário, então lá só vale endereço completo ou .com; em final curto (ana.me), só com barra.
const LINK = /https?:\/\/|\bt\.me\/|\bwww\.|\bdiscord(?:app)?\.(?:gg|com)\b|(?:^|[^a-z0-9.-])[a-z0-9-]{2,}(?:\.[a-z0-9-]+)*\.(?:(?:com|net|org|xyz|link|site|online|shop|store|click|club)(?:\.br)?(?![\p{L}\p{N}-])|[a-z]{2,10}\/\S)/iu; const LINK_USUARIO = /^(?:www\.|(?:tinder|telegram|onlyfans|privacy|instagram|tiktok|discord|whatsapp)\.(?:com|gg|me))|[a-z0-9_]\.(?:com|net)(?:\.br)?$/i;
const linkNoNome = (user, apelido) => { const n = (s) => String(s ?? '').normalize('NFKC').replace(/[\u200b-\u200f\u2060\ufeff]/g, ''); return [apelido, user.globalName].find((x) => x && LINK.test(n(x))) ?? (LINK_USUARIO.test(n(user.username)) ? user.username : null); };
const nomesDe = (user, apelido) => [...new Set([user.username, user.globalName, apelido].filter(Boolean))];
function analisar(ctx, guildId, user, { apelido, entrouEm = ctx.agora() } = {}) {
  const cfg = ctx.cfg(guildId, 'entrada'); const sinais = [];
  const add = (pontos, texto, tipo = 'fraco') => sinais.push({ pontos, texto, tipo });
  const nomes = nomesDe(user, apelido);
  if (ids(cfg.idsProibidos).has(user.id)) add(100, 'ID na lista negra', 'lista');
  const termo = cfg.termosProibidos.find((t) => { const k = chaveNome(t); return k.length >= 3 && nomes.some((n) => chaveNome(n).includes(k)); });
  if (termo) add(100, `Nome contém termo da lista negra: "${limpo(termo)}"`, 'lista');

  const idade = Math.max(0, entrouEm - user.createdTimestamp);
  if (idade < cfg.idadeMinimaDias * DIA) add(idade < DIA ? 35 : 25, `Conta tinha só ${textoDuracao(idade)} ao entrar (mínimo: ${cfg.idadeMinimaDias} dias)`);
  if (!user.avatar) add(10, 'Sem avatar');
  const link = linkNoNome(user, apelido); if (link) add(40, `Nome com link: "${limpo(cortar(link, 60)).replaceAll('.', '․')}"`, 'forte'); // o ponto trocado não vira link clicável no alerta

  const bans = ctx.db.all('SELECT * FROM entrada_banidos WHERE guild = ? AND em >= ? AND usuario <> ? ORDER BY em DESC LIMIT ?', guildId, ctx.agora() - cfg.memoriaBansDias * DIA, user.id, MAX_BANIDOS);
  let nome = null; let foto = null;
  for (const b of bans) {
    if (!foto && user.avatar && b.avatar === user.avatar) foto = b;
    if (nome?.nivel === 2) continue;
    for (const x of JSON.parse(b.nomes)) for (const y of nomes) { const nivel = comparar(x, y); if (nivel > (nome?.nivel ?? 0)) nome = { nivel, b, x }; }
  }
  if (nome) add(nome.nivel === 2 ? 40 : 30, `Nome ${nome.nivel === 2 ? 'igual ao' : 'parecido com o'} de um banido: "${limpo(nome.x)}" (\`${nome.b.usuario}\`)`, 'forte');
  if (foto) add(45, `Mesmo avatar de um banido (\`${foto.usuario}\`)`, 'forte');
  const ultimo = bans.find((b) => b.em <= entrouEm); const parecido = foto ?? nome?.b;
  if (ultimo && entrouEm - ultimo.em <= cfg.janelaBanMin * MIN) add(10, `Entrou ${textoDuracao(entrouEm - ultimo.em)} depois de um banimento`);
  if (parecido && user.createdTimestamp > parecido.em) add(15, 'Conta criada depois do ban da pessoa parecida');
  else if (!parecido && ultimo && user.createdTimestamp > ultimo.em) add(10, 'Conta criada depois do último ban');

  const raiz = raizNome(user.username);
  if (raiz) {
    const { n } = ctx.db.get('SELECT COUNT(*) AS n FROM entrada_entradas WHERE guild = ? AND em BETWEEN ? AND ? AND raiz = ? AND usuario <> ?', guildId, entrouEm - JANELA_SERIE, entrouEm + JANELA_SERIE, raiz, user.id);
    if (n >= 2) add(25, `Nome em série: ${n + 1} contas "${limpo(raiz)}…" entraram quase juntas`, 'forte');
  }
  // Punir exige lista negra, ou um sinal forte acompanhado de outro. Conta nova sem foto nunca basta.
  const naLista = sinais.some((s) => s.tipo === 'lista');
  return { pontos: sinais.reduce((t, s) => t + s.pontos, 0), sinais, naLista, podePunir: naLista || (sinais.length >= 2 && sinais.some((s) => s.tipo === 'forte')), excecao: ids(cfg.excecoes).has(user.id) };
}
function decidir(cfg, a) {
  if (a.excecao || !a.sinais.length) return 'nada';
  const acao = a.pontos >= Math.max(cfg.limiteAlto, cfg.limiteMedio) ? cfg.acaoAlta : a.pontos >= cfg.limiteMedio ? cfg.acaoMedia : 'nada';
  return ['quarentena', 'kick'].includes(acao) && !a.podePunir ? 'avisar' : acao;
}
const textoAnalise = (user, a) => [
  `**Usuário:** <@${user.id}> \`${limpo(user.username)}\` (\`${user.id}\`)`, `**Conta criada:** ${quando(user.createdTimestamp, 'R')}`, `**Suspeita:** ${a.pontos} pontos`,
  ...(a.sinais.length ? a.sinais.map((s) => `• ${s.texto} (+${s.pontos})`) : ['• Nenhum sinal suspeito']), '', '*São indícios, não prova. O Discord não informa IP nem aparelho aos bots.*'].join('\n');
const botoesDecisao = (id, travado = false) => linha(
  botao(`en:d:lib:${id}`, 'Liberar', ButtonStyle.Success, travado), botao(`en:d:qua:${id}`, 'Quarentena', ButtonStyle.Primary, travado),
  botao(`en:d:kick:${id}`, 'Expulsar', ButtonStyle.Secondary, travado), botao(`en:d:ban:${id}`, 'Banir', ButtonStyle.Danger, travado));

// ---- quarentena automática e desafio ----
const quarentenaNossa = (ctx, guildId, id) => {
  const q = ctx.db.get('SELECT * FROM entrada_quarentenas WHERE guild = ? AND usuario = ?', guildId, id);
  if (!q || !ctx.emQuarentena(guildId, id)) return null;
  // Um caso de quarentena mais novo significa que a staff ou outro módulo assumiu: aí não é mais nossa.
  const c = ctx.db.get("SELECT MAX(numero) AS n FROM casos WHERE guild = ? AND usuario = ? AND tipo = 'quarentena'", guildId, id);
  return c?.n === q.caso ? q : null;
};
const esquecerQuarentena = (ctx, guildId, id) => ctx.db.run('DELETE FROM entrada_quarentenas WHERE guild = ? AND usuario = ?', guildId, id);
const quarentenar = (ctx, guild, id, motivo, { silencioso = false, desafio = true } = {}) => naFila(`q:${guild.id}`, async () => {
  if (ctx.emQuarentena(guild.id, id)) return { ok: true, ja: true };
  const canal = ctx.cfg(guild.id, 'entrada').desafio && desafio && guild.channels.cache.get(ctx.cfg(guild.id, 'geral').canalQuarentena);
  const r = await ctx.punir(guild, id, 'quarentena', null, { motivo, origem: 'entrada', silencioso, mensagem: canal ? `Para ser liberado, resolva o desafio em <#${canal.id}>.` : 'A equipe vai analisar sua entrada.' });
  if (r.ok) ctx.db.run('INSERT INTO entrada_quarentenas (guild, usuario, caso, desafio) VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET caso = excluded.caso, desafio = excluded.desafio, tentativas = 0, resposta = NULL', guild.id, id, r.caso, desafio ? 1 : 0);
  return r;
});
const soltar = (ctx, guild, id, autor, motivo) => naFila(`q:${guild.id}`, async () => {
  if (!quarentenaNossa(ctx, guild.id, id)) return { ok: false, erro: 'a quarentena não foi colocada por esta proteção' };
  const r = await ctx.retirar(guild, id, 'quarentena', autor, motivo);
  if (r.ok) esquecerQuarentena(ctx, guild.id, id);
  return r;
});
const garantirDesafio = (ctx, guild) => naFila(`q:${guild.id}`, async () => {
  const cargo = await ctx.garantirQuarentena(guild);
  const g = ctx.cfg(guild.id, 'geral'); const eu = guild.members.me;
  const acesso = { ViewChannel: true, ReadMessageHistory: true, SendMessages: false };
  let canal = guild.channels.cache.get(g.canalQuarentena);
  if (!canal) {
    const tenho = (l) => l.filter((p) => eu.permissions.has(p));
    canal = await guild.channels.create({ name: 'quarentena', type: ChannelType.GuildText, reason: 'Desafio de entrada', permissionOverwrites: [
      { id: guild.id, deny: [P.ViewChannel] }, { id: cargo.id, allow: tenho([P.ViewChannel, P.ReadMessageHistory]), deny: tenho([P.SendMessages, P.AddReactions, P.CreatePublicThreads, P.CreatePrivateThreads]) },
      { id: eu.id, allow: tenho([P.ViewChannel, P.SendMessages, P.EmbedLinks, P.ReadMessageHistory]) },
      ...g.cargosStaff.filter((id) => guild.roles.cache.has(id)).map((id) => ({ id, allow: tenho([P.ViewChannel, P.ReadMessageHistory]) })),
    ] });
    ctx.salvarCfg(guild.id, 'geral', { canalQuarentena: canal.id });
    // O núcleo esconde canais novos do cargo Quarentena, e o evento pode chegar antes de o ID ser salvo.
    await canal.permissionOverwrites.edit(cargo.id, acesso, { type: OverwriteType.Role, reason: 'Desafio de entrada' });
  } else if (!canal.permissionOverwrites.cache.get(cargo.id)?.allow.has(P.ViewChannel)) await canal.permissionOverwrites.edit(cargo.id, acesso, { type: OverwriteType.Role, reason: 'Desafio de entrada' });
  if (!ctx.cfg(guild.id, 'entrada').painelDesafio?.startsWith(`${canal.id}:`)) {
    const msg = await canal.send({ embeds: [ctx.embed('Sua entrada está em análise', 'Se você foi parado pela proteção automática, clique no botão e resolva uma conta simples para ser liberado.\n\nSe foi a equipe que colocou você aqui, aguarde a decisão dela.')], components: [linha(botao('en:des', 'Resolver desafio', ButtonStyle.Success))] });
    ctx.salvarCfg(guild.id, 'entrada', { painelDesafio: `${canal.id}:${msg.id}` });
  }
  return canal;
});
const proximaTentativa = new Map(); // servidor -> hora de tentar criar o canal de novo
async function conferirDesafio(ctx, guild) {
  if (!ctx.cfg(guild.id, 'entrada').desafio || (proximaTentativa.get(guild.id) ?? 0) > ctx.agora()) return;
  const canalId = ctx.cfg(guild.id, 'geral').canalQuarentena;
  if (guild.channels.cache.has(canalId) && ctx.cfg(guild.id, 'entrada').painelDesafio?.startsWith(`${canalId}:`)) return;
  try { await garantirDesafio(ctx, guild); proximaTentativa.delete(guild.id); } catch (e) {
    proximaTentativa.set(guild.id, ctx.agora() + 30 * MIN);
    await ctx.log(guild, 'Desafio de entrada sem canal', `Não consegui preparar o canal: ${e.message}. Tento de novo em 30 minutos.`, 'aviso');
  }
}
function impedimentoDesafio(ctx, guildId, user) {
  const userId = user.id;
  const cfg = ctx.cfg(guildId, 'entrada');
  if (!cfg.desafio) return { erro: 'O desafio está desligado. Aguarde a equipe.' };
  if (!ctx.emQuarentena(guildId, userId)) return { erro: 'Você não está em quarentena.' };
  const q = quarentenaNossa(ctx, guildId, userId);
  if (!q?.desafio || analisar(ctx, guildId, user).naLista) return { erro: 'Sua liberação depende da equipe. Aguarde.' };
  if (q.tentativas >= cfg.desafioTentativas) return { erro: 'Suas tentativas acabaram. Aguarde a equipe.' };
  if (ctx.panico.ativo(guildId) || raidAtiva(ctx, guildId)) return { erro: 'O servidor está em alerta agora. Tente de novo mais tarde.' };
  return { q, cfg };
}
async function desafio(i, ctx, resposta) {
  const { erro, q, cfg } = impedimentoDesafio(ctx, i.guildId, i.user);
  if (erro) return i.reply({ content: erro, flags: 64 });
  if (!resposta) {
    const [a, b] = [0, 0].map(() => 2 + Math.floor(Math.random() * 18));
    ctx.db.run('UPDATE entrada_quarentenas SET resposta = ? WHERE guild = ? AND usuario = ?', a + b, i.guildId, i.user.id);
    return i.showModal(new ModalBuilder().setCustomId('en:res').setTitle('Desafio de entrada').addComponents(linha(new TextInputBuilder().setCustomId('v').setLabel(`Quanto é ${a} + ${b}?`).setStyle(TextInputStyle.Short).setMaxLength(5))));
  }
  if (q.resposta == null) return i.reply({ content: 'Esse desafio expirou. Clique no botão de novo.', flags: 64 });
  const certo = i.fields.getTextInputValue('v').trim() === String(q.resposta);
  // Gasta o desafio antes de qualquer espera: dois envios ao mesmo tempo não valem duas vezes.
  ctx.db.run('UPDATE entrada_quarentenas SET resposta = NULL, tentativas = tentativas + ? WHERE guild = ? AND usuario = ?', certo ? 0 : 1, i.guildId, i.user.id);
  await i.deferReply({ flags: 64 });
  if (certo) {
    const r = await soltar(ctx, i.guild, i.user.id, null, 'Resolveu o desafio de entrada');
    return i.editReply(r.ok ? 'Certo! Você foi liberado.' : 'Resposta certa, mas não consegui liberar você. A equipe vai precisar ajudar.');
  }
  const restam = cfg.desafioTentativas - q.tentativas - 1;
  if (restam <= 0) await ctx.alertar(i.guild, 'Desafio de entrada falhou', `<@${i.user.id}> (\`${i.user.id}\`) errou ${cfg.desafioTentativas} vezes e continua em quarentena.`, 'aviso', { components: [botoesDecisao(i.user.id)] });
  return i.editReply(restam > 0 ? `Resposta errada. Restam ${restam} tentativa(s).` : 'Suas tentativas acabaram. Aguarde a equipe.');
}

// ---- raid ----
const lerRaid = (ctx, guildId) => ctx.db.get('SELECT * FROM entrada_raids WHERE guild = ?', guildId);
const raidAtiva = (ctx, guildId) => (lerRaid(ctx, guildId)?.ate ?? 0) > ctx.agora();
const contar = (ctx, guildId, desde) => ctx.db.get('SELECT COUNT(*) AS n FROM entrada_entradas WHERE guild = ? AND em >= ?', guildId, desde).n;
// Síncrona de propósito: entradas simultâneas não abrem duas raids.
function avaliarRaid(ctx, guildId, cfg) {
  const agora = ctx.agora(); const r = lerRaid(ctx, guildId);
  if (!cfg.raidAtivo || (r?.ignorar_ate ?? 0) > agora) return { ativa: false };
  const ativa = (r?.ate ?? 0) > agora; const desde = agora - cfg.raidSegundos * 1000; const n = contar(ctx, guildId, desde);
  if (n < cfg.raidQtd) return { ativa };
  ctx.db.run('INSERT INTO entrada_raids (guild, inicio, ate) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET inicio = CASE WHEN ? THEN inicio ELSE excluded.inicio END, ate = excluded.ate', guildId, desde, agora + RAID_DURA, ativa ? 1 : 0);
  return { ativa: true, nova: !ativa, n, desde };
}
async function iniciarRaid(ctx, guild, cfg, { n, desde }) {
  ctx.bus.emit('ataque', { guild, ataque: 'raid', sinais: [`${n} contas em ${cfg.raidSegundos} s`] });
  const feito = { avisar: 'Nada foi alterado.', quarentena: 'Quem entrou agora e quem entrar nos próximos minutos vai para a quarentena.', panico: 'Estou ligando o modo pânico.' }[cfg.raidAcao];
  await ctx.alertar(guild, '🚨 Possível raid', `**${n} contas** entraram em ${cfg.raidSegundos} s.\n${feito}\n\nPara tratar todos de uma vez: \`/limpar-raid\`.`, 'grave', { components: [linha(
    ...(cfg.raidAcao === 'panico' ? [] : [botao('en:pan:on', 'Ligar modo pânico', ButtonStyle.Danger)]), botao('en:raid:ok', 'É legítimo (ignorar por 1 h)'))] });
  if (cfg.raidAcao === 'panico') await ctx.panico.ligar(guild, `Raid: ${n} entradas em ${cfg.raidSegundos} s`, null);
  if (cfg.raidAcao === 'quarentena') {
    const fora = ids(cfg.excecoes); let falhas = 0;
    for (const { usuario } of ctx.db.all('SELECT usuario FROM entrada_entradas WHERE guild = ? AND em >= ? AND saiu = 0 LIMIT 1000', guild.id, desde)) {
      if (fora.has(usuario)) continue;
      if (!raidAtiva(ctx, guild.id)) break; // a staff marcou como legítimo
      if (!(await quarentenar(ctx, guild, usuario, 'Entrou durante uma possível raid', { silencioso: true })).ok) falhas++;
    }
    if (falhas) await ctx.log(guild, 'Raid', `${falhas} conta(s) não foram para a quarentena: saíram antes ou me falta permissão.`, 'aviso');
  }
}
// Entradas espalhadas por horas. Só alerta, no máximo uma vez por janela.
async function avaliarQuieta(ctx, guild, cfg) {
  if (!cfg.raidAtivo || !cfg.quietaQtd) return;
  const agora = ctx.agora(); const desde = agora - cfg.quietaHoras * HORA; const r = lerRaid(ctx, guild.id);
  if ((r?.quieta_em ?? 0) > desde || (r?.ignorar_ate ?? 0) > agora || (r?.ate ?? 0) > agora) return;
  const { n } = ctx.db.get('SELECT COUNT(*) AS n FROM entrada_entradas WHERE guild = ? AND em >= ? AND em - criada < ?', guild.id, desde, cfg.idadeMinimaDias * DIA);
  const s = ctx.db.get('SELECT raiz, COUNT(*) AS n FROM entrada_entradas WHERE guild = ? AND em >= ? AND raiz IS NOT NULL GROUP BY raiz ORDER BY n DESC LIMIT 1', guild.id, desde);
  const serie = s && s.n >= Math.max(4, Math.ceil(cfg.quietaQtd / 3));
  if (n < cfg.quietaQtd && !serie) return;
  ctx.db.run('INSERT INTO entrada_raids (guild, quieta_em) VALUES (?, ?) ON CONFLICT DO UPDATE SET quieta_em = excluded.quieta_em', guild.id, agora);
  ctx.bus.emit('ataque', { guild, ataque: 'lenta', sinais: [`${n} contas novas em ${cfg.quietaHoras} h`] });
  await ctx.alertar(guild, 'Entradas incomuns', [`Nas últimas ${cfg.quietaHoras} h:`, `• **${n}** contas novas entraram`, ...(serie ? [`• **${s.n}** têm nome parecido com "${limpo(s.raiz)}"`] : []), '', 'Pode ser uma raid lenta. Nada foi alterado.'].join('\n'), 'aviso', { components: [linha(botao('en:pan:on', 'Ligar modo pânico', ButtonStyle.Danger), botao('en:raid:ok', 'É legítimo (ignorar por 1 h)'))] });
}

// ---- modo pânico ----
// Cada mudança é gravada no banco antes de ser feita. O estado (ligando, ligado, desligando) permite continuar depois de reiniciar.
const BLOQUEIO = ['SendMessages', 'SendMessagesInThreads', 'CreatePublicThreads', 'CreatePrivateThreads'];
const COM_SLOWMODE = [ChannelType.GuildText, ChannelType.GuildVoice, ChannelType.GuildStageVoice, ChannelType.GuildForum, ChannelType.GuildMedia];
const lerPanico = (ctx, guildId) => ctx.db.get('SELECT * FROM entrada_panico WHERE guild = ?', guildId);
const itensPanico = (ctx, guildId) => ctx.db.all('SELECT * FROM entrada_panico_itens WHERE guild = ?', guildId).map((x) => ({ ...x, antes: JSON.parse(x.antes), depois: JSON.parse(x.depois) }));
const valor = (canal, p) => { const o = canal.permissionOverwrites.cache.get(canal.guild.id); return o?.allow.has(P[p]) ? true : o?.deny.has(P[p]) ? false : null; };
const recusado = (e) => e.status >= 400 && e.status < 500 && e.status !== 429;

function canaisDoPanico(ctx, guild, modo) {
  const g = ctx.cfg(guild.id, 'geral'); const v = ctx.verif(guild.id);
  const fora = new Set([g.canalQuarentena, g.canalLogs, g.canalAlertas, v?.textoId, v?.vozId].filter(Boolean));
  const tipos = modo === 'bloquear' ? [...COM_SLOWMODE, ChannelType.GuildAnnouncement] : COM_SLOWMODE;
  return [...guild.channels.cache.values()].filter((c) => tipos.includes(c.type) && !fora.has(c.id) && !(g.categoriaStaff && c.parentId === g.categoriaStaff) && valor(c, 'SendMessages') !== false);
}
async function aplicarPanico(ctx, guild) {
  const cfg = ctx.cfg(guild.id, 'entrada'); const eu = guild.members.me; const falhas = [];
  const salvos = new Map(itensPanico(ctx, guild.id).map((x) => [`${x.tipo}:${x.alvo}`, x]));
  const mudar = async (tipo, alvo, nome, antes, depois, fn) => {
    if (lerPanico(ctx, guild.id)?.estado !== 'ligando') return;
    ctx.db.run('INSERT INTO entrada_panico_itens VALUES (?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET antes = excluded.antes, depois = excluded.depois', guild.id, tipo, alvo, JSON.stringify(antes), JSON.stringify(depois));
    try { await fn(); } catch (e) {
      falhas.push(`${nome}: ${e.message}`);
      // Recusa clara: nada mudou. Em queda de rede não dá para saber, então o registro fica.
      if (recusado(e) && !salvos.has(`${tipo}:${alvo}`)) ctx.db.run('DELETE FROM entrada_panico_itens WHERE guild = ? AND tipo = ? AND alvo = ?', guild.id, tipo, alvo);
    }
  };
  // Se o valor atual já é o nosso, o "antes" verdadeiro é o que estava salvo.
  const original = (tipo, alvo, atual) => { const s = salvos.get(`${tipo}:${alvo}`); return s && s.depois === atual ? s.antes : atual; };
  const razao = 'Modo pânico';
  if (cfg.panicoConvites || cfg.panicoVerificacao) {
    if (!eu.permissions.has(P.ManageGuild)) falhas.push('convites e nível de verificação: falta Gerenciar servidor');
    else {
      if (cfg.panicoConvites && !guild.features.includes('INVITES_DISABLED')) await mudar('convites', '', 'convites', false, true, () => guild.disableInvites(true));
      if (cfg.panicoVerificacao && guild.verificationLevel < 3) await mudar('nivel', '', 'nível de verificação', guild.verificationLevel, 3, () => guild.setVerificationLevel(3, razao));
    }
  }
  const modo = cfg.panicoCanais;
  if (modo === 'nada') return { falhas };
  const precisa = modo === 'bloquear' ? 'ManageRoles' : 'ManageChannels';
  if (!eu.permissions.has(P[precisa])) { falhas.push(`canais: falta ${modo === 'bloquear' ? 'Gerenciar cargos' : 'Gerenciar canais'}`); return { falhas }; }
  if (ctx.ocupado(guild.id)) return { falhas, pendente: true };
  await ctx.comTrava(guild.id, 'modo pânico', () => emParalelo(canaisDoPanico(ctx, guild, modo), 5, async (c) => {
    if (modo === 'slowmode') {
      const atual = c.rateLimitPerUser ?? 0;
      if (atual < cfg.panicoSlowmode) await mudar('slowmode', c.id, `#${c.name}`, original('slowmode', c.id, atual), cfg.panicoSlowmode, () => c.setRateLimitPerUser(cfg.panicoSlowmode, razao));
      return;
    }
    const s = salvos.get(`perm:${c.id}`);
    const perms = BLOQUEIO.filter((p) => eu.permissions.has(P[p]) && valor(c, p) !== false);
    if (!perms.length) return;
    const antes = { existia: s ? s.antes.existia : c.permissionOverwrites.cache.has(guild.id), perms: { ...s?.antes.perms, ...Object.fromEntries(perms.map((p) => [p, valor(c, p)])) } };
    await mudar('perm', c.id, `#${c.name}`, antes, null, () => c.permissionOverwrites.edit(guild.id, Object.fromEntries(perms.map((p) => [p, false])), { type: OverwriteType.Role, reason: razao }));
  }));
  return { falhas };
}
// Só desfaz o que ainda está como o pânico deixou; mudança feita pela staff no meio é respeitada.
async function restaurarItem(guild, x) {
  const razao = 'Fim do modo pânico';
  if (x.tipo === 'convites') return guild.features.includes('INVITES_DISABLED') ? guild.disableInvites(false) : null;
  if (x.tipo === 'nivel') return guild.verificationLevel === x.depois ? guild.setVerificationLevel(x.antes, razao) : null;
  let c = guild.channels.cache.get(x.alvo);
  if (!c) return null;
  const nosso = () => (x.tipo === 'slowmode' ? c.rateLimitPerUser === x.depois : Object.keys(x.antes.perms).every((p) => valor(c, p) === false));
  if (!nosso()) { // o cache pode estar atrasado; confirma com o Discord antes de descartar
    c = await guild.channels.fetch(x.alvo, { force: true }).catch((e) => { if (e.code === 10003) return null; throw e; });
    if (!c) return null;
  }
  if (x.tipo === 'slowmode') return nosso() ? c.setRateLimitPerUser(x.antes, razao) : null;
  const voltar = Object.fromEntries(Object.entries(x.antes.perms).filter(([p]) => valor(c, p) === false));
  if (!Object.keys(voltar).length) return null;
  const o = c.permissionOverwrites.cache.get(guild.id);
  const nossos = Object.keys(voltar).reduce((t, p) => t | P[p], 0n);
  if (!x.antes.existia && o.allow.bitfield === 0n && (o.deny.bitfield & ~nossos) === 0n) return c.permissionOverwrites.delete(guild.id, razao);
  return c.permissionOverwrites.edit(guild.id, voltar, { type: OverwriteType.Role, reason: razao });
}
async function restaurarPanico(ctx, guild) {
  const falhas = []; const itens = itensPanico(ctx, guild.id); const doCanal = (x) => ['slowmode', 'perm'].includes(x.tipo);
  const voltar = async (x) => {
    if (lerPanico(ctx, guild.id)?.estado !== 'desligando') return;
    try { await restaurarItem(guild, x); ctx.db.run('DELETE FROM entrada_panico_itens WHERE guild = ? AND tipo = ? AND alvo = ?', guild.id, x.tipo, x.alvo); }
    catch (e) { falhas.push(`${doCanal(x) ? `<#${x.alvo}>` : x.tipo}: ${e.message}`); }
  };
  for (const x of itens.filter((y) => !doCanal(y))) await voltar(x);
  const canais = itens.filter(doCanal);
  if (canais.length && ctx.ocupado(guild.id)) return { falhas, pendente: true };
  if (canais.length) await ctx.comTrava(guild.id, 'fim do modo pânico', () => emParalelo(canais, 5, voltar));
  return { falhas };
}
const resumoFalhas = (f) => (f.length ? `\n\n⚠️ ${f.slice(0, 8).join('\n⚠️ ')}${f.length > 8 ? `\n…e mais ${f.length - 8}` : ''}` : '');
const botaoDesligar = () => [linha(botao('en:pan:off', 'Desligar modo pânico', ButtonStyle.Success))];
const processarPanico = (ctx, guild) => naFila(`p:${guild.id}`, async () => {
  const p = lerPanico(ctx, guild.id);
  if (!p || p.estado === 'ligado') return { falhas: [] };
  const r = await (p.estado === 'ligando' ? aplicarPanico : restaurarPanico)(ctx, guild);
  if (lerPanico(ctx, guild.id)?.estado !== p.estado) return r; // mudaram de ideia no meio; a próxima da fila resolve
  if (r.pendente) { ctx.db.run('UPDATE entrada_panico SET proxima = ? WHERE guild = ?', ctx.agora() + MIN, guild.id); return r; }
  if (p.estado === 'ligando') {
    ctx.db.run("UPDATE entrada_panico SET estado = 'ligado' WHERE guild = ?", guild.id);
    await ctx.alertar(guild, '🔒 Modo pânico ligado', `**Motivo:** ${p.motivo}\n**Por:** ${p.autor ? `<@${p.autor}>` : 'automático'}\n**Mudanças:** ${itensPanico(ctx, guild.id).length}\n**Desliga:** ${p.desliga_em ? quando(p.desliga_em, 'R') : 'só manualmente'}${resumoFalhas(r.falhas)}`, 'grave', { components: botaoDesligar() });
  } else if (r.falhas.length) {
    const t = p.tentativas + 1; // espera cada vez mais: insistir em erro de permissão pode bloquear o bot no Discord
    ctx.db.run('UPDATE entrada_panico SET tentativas = ?, proxima = ? WHERE guild = ?', t, ctx.agora() + Math.min(2 ** t, 60) * MIN, guild.id);
    if (t === 1) await ctx.alertar(guild, 'Modo pânico: falta restaurar', `Vou continuar tentando sozinho.${resumoFalhas(r.falhas)}`, 'aviso');
  } else {
    ctx.db.run('DELETE FROM entrada_panico WHERE guild = ?', guild.id);
    await ctx.log(guild, '🔓 Modo pânico desligado', 'Tudo voltou ao que era antes.', 'ok');
  }
  return r;
});
const venceu = new Set(); // pânico que terminou pelo prazo, e não pela equipe
function criarPanico(ctx) {
  return {
    ativo: (guildId) => ['ligando', 'ligado'].includes(lerPanico(ctx, guildId)?.estado),
    async ligar(guild, motivo, autor) {
      if (ctx.panico.ativo(guild.id)) return { ok: true, ja: true, falhas: [] }; venceu.delete(guild.id);
      const m = ctx.cfg(guild.id, 'entrada').panicoMinutos; const agora = ctx.agora();
      ctx.db.run(`INSERT INTO entrada_panico (guild, estado, ligado_em, desliga_em, autor, motivo) VALUES (?, 'ligando', ?, ?, ?, ?)
        ON CONFLICT DO UPDATE SET estado = 'ligando', ligado_em = excluded.ligado_em, desliga_em = excluded.desliga_em, autor = excluded.autor, motivo = excluded.motivo, tentativas = 0, proxima = 0`,
      guild.id, agora, m ? agora + m * MIN : null, autor?.id ?? null, cortar(motivo || 'Sem motivo informado', 500));
      const r = await processarPanico(ctx, guild);
      const mudancas = itensPanico(ctx, guild.id).length;
      return { ok: mudancas > 0 || !r.falhas.length, mudancas, ...r };
    },
    async desligar(guild, autor) {
      if (autor) venceu.delete(guild.id); if (!lerPanico(ctx, guild.id)) return { ok: true, ja: true, falhas: [] };
      ctx.db.run("UPDATE entrada_panico SET estado = 'desligando', tentativas = 0, proxima = 0 WHERE guild = ?", guild.id);
      await ctx.log(guild, 'Desligando o modo pânico', `**Por:** ${autor ? `<@${autor.id}>` : 'automático'}`);
      const r = await processarPanico(ctx, guild);
      return { ok: !lerPanico(ctx, guild.id), ...r };
    },
  };
}
const ocupadoTxt = 'Outra operação está em andamento no servidor. Termino os canais assim que ela acabar.';
const respostaPanico = (r, ligando) => cortar(ligando
  ? (r.ja ? 'O modo pânico já está ligado.' : r.pendente ? `Modo pânico ligando. ${ocupadoTxt}` : `${r.ok ? `Modo pânico ligado: ${r.mudancas} mudança(s).` : 'Não consegui mudar nada.'}${resumoFalhas(r.falhas)}`)
  : (r.ja ? 'O modo pânico não está ligado.' : r.pendente ? `Desligando. ${ocupadoTxt}` : r.ok ? 'Modo pânico desligado. Tudo voltou ao que era.' : `Ainda falta restaurar uma parte. Vou continuar tentando.${resumoFalhas(r.falhas)}`), 1900);

// ---- /limpar-raid ----
const PERM_ACAO = { kick: ['KickMembers', 'Expulsar membros'], ban: ['BanMembers', 'Banir membros'], quarentena: ['ModerateMembers', 'Castigar membros'], liberar: ['ModerateMembers', 'Castigar membros'] };
const VERBO = { kick: 'Expulsar', ban: 'Banir', quarentena: 'Colocar em quarentena', liberar: 'Tirar da quarentena' };
const limpezas = new Map(); const limpando = new Set();
function alvosLimpeza(ctx, guild, autorId, { minutos, acao, idadeMax }) {
  const desde = ctx.agora() - minutos * MIN; const fora = ids(ctx.cfg(guild.id, 'entrada').excecoes);
  const vistos = new Map(ctx.db.all('SELECT * FROM entrada_entradas WHERE guild = ? AND em >= ? ORDER BY em', guild.id, desde).map((e) => [e.usuario, e]));
  // Entradas com o bot desligado não estão no banco, mas podem estar no cache.
  for (const m of guild.members.cache.values()) if (m.joinedTimestamp >= desde && !m.user.bot && !vistos.has(m.id)) vistos.set(m.id, { usuario: m.id, nome: m.user.username, criada: m.user.createdTimestamp, em: m.joinedTimestamp, saiu: 0 });
  return [...vistos.values()].filter((e) => {
    const m = guild.members.cache.get(e.usuario);
    if (e.usuario === autorId || e.usuario === guild.ownerId || (m && (m.user.bot || ctx.ehStaff(m)))) return false;
    if (idadeMax && ctx.agora() - e.criada > idadeMax * DIA) return false;
    if (acao === 'liberar') return Boolean(quarentenaNossa(ctx, guild.id, e.usuario));
    return !fora.has(e.usuario) && (acao === 'ban' || !e.saiu) && !(acao === 'quarentena' && ctx.emQuarentena(guild.id, e.usuario));
  });
}
async function executarLimpeza(i, ctx, { alvos, acao }) {
  const { guild } = i; const silencioso = alvos.length > MUITOS; const falhas = new Map(); let feitos = 0; let pulados = 0; let n = 0;
  if (limpando.has(guild.id)) return i.editReply('Já há uma limpeza em andamento.');
  limpando.add(guild.id);
  try {
    for (const id of alvos) {
      if (n && n % 20 === 0) await i.editReply(`Trabalhando… ${n}/${alvos.length}`).catch(() => {});
      n++;
      const m = guild.members.cache.get(id) ?? await guild.members.fetch(id).catch(() => null);
      if (m ? m.user.bot || ctx.ehStaff(m) : ['kick', 'quarentena'].includes(acao)) { pulados++; continue; }
      const r = acao === 'liberar' ? await soltar(ctx, guild, id, i.member, 'Liberado após a raid')
        : await naFila(`q:${guild.id}`, () => ctx.punir(guild, id, acao, i.member, { motivo: 'Limpeza de raid', origem: 'limpeza de raid', silencioso }));
      // Anota como nossa, para o Liberar desta mesma limpeza conseguir soltar. A quarentena que a equipe der depois continua fora.
      if (r.ok && acao === 'quarentena') ctx.db.run('INSERT INTO entrada_quarentenas (guild, usuario, caso, desafio) VALUES (?, ?, ?, 0) ON CONFLICT DO UPDATE SET caso = excluded.caso, desafio = 0, tentativas = 0, resposta = NULL', guild.id, id, r.caso);
      if (r.ok) feitos++; else falhas.set(r.erro, (falhas.get(r.erro) ?? 0) + 1);
    }
  } finally { limpando.delete(guild.id); }
  const texto = cortar(`${VERBO[acao]}: **${feitos}** feito(s), ${pulados} pulado(s) (saíram ou são da equipe).${resumoFalhas([...falhas].map(([e, q]) => `${q}× ${e}`))}`, 1900);
  await ctx.log(guild, 'Limpeza de raid concluída', `**Por:** <@${i.user.id}>\n${texto}`, 'ok');
  return i.editReply(texto).catch(() => {}); // a interação vence em 15 minutos; o registro acima fica
}

// ---- entrada de alguém ----
async function avisarBot(ctx, m) {
  if (!ctx.cfg(m.guild.id, 'entrada').avisarBots) return;
  const verificado = (m.user.flags ?? await m.user.fetchFlags?.().catch(() => null))?.has(UserFlags.VerifiedBot) ?? false;
  let quem = null;
  if (m.guild.members.me.permissions.has(P.ViewAuditLog)) for (let t = 0; t < 2 && !quem; t++) {
    if (t) await new Promise((ok) => { setTimeout(ok, 2000).unref(); }); // o registro de auditoria às vezes atrasa
    const l = await m.guild.fetchAuditLogs({ type: AuditLogEvent.BotAdd, limit: 5 }).catch(() => null);
    quem = l?.entries.find((e) => (e.targetId ?? e.target?.id) === m.id)?.executorId ?? null;
  }
  await ctx.alertar(m.guild, 'Bot adicionado', [`**Bot:** <@${m.id}> \`${limpo(m.user.username)}\` (\`${m.id}\`)`, `**Verificado pelo Discord:** ${verificado ? 'sim' : 'não'}`,
    `**Adicionado por:** ${quem ? `<@${quem}>` : 'não consegui descobrir'}`, ...(m.permissions?.has(P.Administrator) ? ['⚠️ Tem permissão de **Administrador**.'] : [])].join('\n'), verificado ? 'info' : 'aviso');
}
async function aoEntrar(ctx, m) {
  const { guild, user } = m;
  if (user.bot) return avisarBot(ctx, m);
  const cfg = ctx.cfg(guild.id, 'entrada'); const agora = ctx.agora();
  ctx.db.run('INSERT INTO entrada_entradas VALUES (?, ?, ?, ?, ?, ?, 0) ON CONFLICT DO UPDATE SET nome = excluded.nome, raiz = excluded.raiz, em = excluded.em, saiu = 0', guild.id, m.id, user.username, raizNome(user.username), user.createdTimestamp, agora);
  if (ids(cfg.excecoes).has(m.id)) return;
  const raid = avaliarRaid(ctx, guild.id, cfg);
  const tarefas = [];
  if (raid.nova) tarefas.push(iniciarRaid(ctx, guild, cfg, raid));
  else if (raid.n && cfg.raidAcao === 'panico' && venceu.has(guild.id) && !ctx.panico.ativo(guild.id)) tarefas.push(ctx.panico.ligar(guild, 'A raid continuou depois do prazo', null));
  else if (!raid.ativa) tarefas.push(avaliarQuieta(ctx, guild, cfg));
  if (raid.ativa && cfg.raidAcao === 'quarentena') { if (!raid.nova) tarefas.push(quarentenar(ctx, guild, m.id, 'Entrou durante uma possível raid', { silencioso: true })); }
  else if (cfg.ativo && !ctx.emQuarentena(guild.id, m.id)) tarefas.push(tratarSuspeito(ctx, m, cfg, agora, raid.ativa));
  await Promise.all(tarefas);
}
async function tratarSuspeito(ctx, m, cfg, agora, emRaid) {
  const { guild, user } = m; const a = analisar(ctx, guild.id, user, { apelido: m.nickname, entrouEm: agora });
  let acao = decidir(cfg, a); let feito = 'Nada foi alterado. A decisão é da equipe.';
  if (acao === 'nada') return;
  // Quem voltou pelo convite do kick não pode ser expulso em círculo.
  if (acao === 'kick' && !a.naLista && ctx.db.get("SELECT 1 AS x FROM casos WHERE guild = ? AND usuario = ? AND tipo = 'kick' AND origem = 'entrada' AND criado_em > ?", guild.id, m.id, agora - 8 * DIA)) acao = 'quarentena';
  const motivo = 'Entrada considerada suspeita pela proteção automática';
  if (acao !== 'avisar') {
    const r = acao === 'quarentena' ? await quarentenar(ctx, guild, m.id, motivo, { silencioso: emRaid, desafio: !a.naLista })
      : await ctx.punir(guild, m.id, 'kick', null, { motivo, origem: 'entrada', convite: !a.naLista && !emRaid, silencioso: emRaid, mensagem: a.naLista ? undefined : 'Se foi engano, você pode voltar pelo convite abaixo. A equipe já foi avisada.' });
    feito = r.ok ? `**Ação automática:** ${acao === 'kick' ? 'expulsão' : 'quarentena'}` : `⚠️ Não consegui aplicar ${acao}: ${r.erro}`;
  }
  if (!emRaid) await ctx.alertar(guild, 'Entrada suspeita', `${textoAnalise(user, a)}\n\n${feito}`, a.pontos >= cfg.limiteAlto ? 'grave' : 'aviso', { components: [botoesDecisao(m.id)] });
}

// ---- decisões da staff ----
const decididas = new Set(); // mensagens já decididas ou em decisão
const DECISAO = { lib: ['ModerateMembers', 'Castigar membros', 'liberado'], qua: ['ModerateMembers', 'Castigar membros', 'em quarentena'], kick: ['KickMembers', 'Expulsar membros', 'expulso'], ban: ['BanMembers', 'Banir membros', 'banido'] };
async function decidirBotao(i, ctx, acao, id) {
  const [perm, nomePerm, feito] = DECISAO[acao]; const { guild } = i;
  if (!i.memberPermissions.has(P[perm])) return i.reply({ content: `Você precisa da permissão ${nomePerm}.`, flags: 64 });
  if (decididas.has(i.message.id)) return i.reply({ content: 'Alguém já decidiu este caso.', flags: 64 });
  decididas.add(i.message.id);
  if (decididas.size > 1000) decididas.delete(decididas.values().next().value);
  let r;
  try {
    await i.deferUpdate();
    if (acao === 'lib') {
      r = ctx.emQuarentena(guild.id, id) ? await soltar(ctx, guild, id, i.member, 'Entrada liberada pela equipe') : { ok: true };
      if (r.ok) { const cfg = ctx.cfg(guild.id, 'entrada'); if (!ids(cfg.excecoes).has(id)) ctx.salvarCfg(guild.id, 'entrada', { excecoes: [...cfg.excecoes, id].slice(-MAX_EXCECOES) }); }
    } else if (acao === 'qua' && ctx.emQuarentena(guild.id, id)) {
      esquecerQuarentena(ctx, guild.id, id); // a staff confirmou: o desafio não solta mais
      r = { ok: true };
    } else r = await naFila(`q:${guild.id}`, () => ctx.punir(guild, id, { qua: 'quarentena', kick: 'kick', ban: 'ban' }[acao], i.member, { motivo: 'Entrada suspeita, decisão da equipe' }));
  } catch (e) { decididas.delete(i.message.id); throw e; }
  if (!r.ok) { decididas.delete(i.message.id); return i.followUp({ content: `Não consegui: ${r.erro}.`, flags: 64 }); }
  if (acao === 'lib') await ctx.log(guild, 'Entrada liberada', `<@${id}> (\`${id}\`) entrou na lista de exceções.\n**Por:** <@${i.user.id}>`, 'ok');
  const e = i.message.embeds[0] ? EmbedBuilder.from(i.message.embeds[0]) : ctx.embed('Entrada suspeita', '');
  return i.editReply({ embeds: [e.addFields({ name: 'Decisão', value: `${feito} por <@${i.user.id}>` }).setColor(ctx.CORES.ok)], components: [botoesDecisao(id, true)] });
}

const ACOES = [['nada', 'Não fazer nada'], ['avisar', 'Avisar a staff'], ['quarentena', 'Quarentena'], ['kick', 'Expulsar com convite de volta']];
const num = (chave, nome, min, max, unidade, dica) => ({ chave, nome, tipo: 'numero', min, max, unidade, dica });
async function verificarPendencias(ctx) {
  const agora = ctx.agora();
  for (const p of ctx.db.all('SELECT * FROM entrada_panico')) {
    const guild = ctx.client.guilds.cache.get(p.guild);
    if (!guild?.available) continue;
    try {
      if (p.estado !== 'desligando' && p.desliga_em && p.desliga_em <= agora) { venceu.add(guild.id); await ctx.panico.desligar(guild, null); }
      else if (p.estado !== 'ligado' && p.proxima <= agora) await processarPanico(ctx, guild);
    } catch (e) { console.error(`[${guild.name}] pânico:`, e.message); }
  }
  for (const r of ctx.db.all('SELECT * FROM entrada_raids WHERE ate > 0 AND ate <= ?', agora)) {
    ctx.db.run('UPDATE entrada_raids SET ate = 0 WHERE guild = ?', r.guild);
    const guild = ctx.client.guilds.cache.get(r.guild);
    if (guild) await ctx.log(guild, 'Raid encerrada', `${contar(ctx, r.guild, r.inicio)} contas entraram desde ${quando(r.inicio)}. Para tratar todas: \`/limpar-raid\`.`);
  }
  for (const guild of ctx.client.guilds.cache.values()) if (guild.available) await conferirDesafio(ctx, guild);
}

module.exports = {
  nome: 'entrada', titulo: 'Entrada e raids', prefixo: 'en', descricao: 'Contas suspeitas, desafio de entrada, raids e modo pânico.',
  padrao: {
    ativo: false, idadeMinimaDias: 7, limiteMedio: 40, acaoMedia: 'avisar', limiteAlto: 70, acaoAlta: 'quarentena', janelaBanMin: 60, memoriaBansDias: 90,
    excecoes: [], idsProibidos: [], termosProibidos: [], avisarBots: true, desafio: false, desafioTentativas: 3,
    raidAtivo: false, raidQtd: 10, raidSegundos: 30, raidAcao: 'avisar', quietaQtd: 15, quietaHoras: 6,
    panicoMinutos: 30, panicoConvites: true, panicoVerificacao: true, panicoCanais: 'slowmode', panicoSlowmode: 30, painelDesafio: null,
  },
  campos: [
    { chave: 'ativo', nome: 'Analisar quem entra', tipo: 'bool' },
    num('idadeMinimaDias', 'Conta nova: menos de', 0, 365, 'dias', 'Conta nova sozinha só gera aviso, nunca punição'),
    num('limiteMedio', 'Suspeita média a partir de', 10, 200, 'pontos'),
    { chave: 'acaoMedia', nome: 'Ação na suspeita média', tipo: 'opcao', opcoes: ACOES },
    num('limiteAlto', 'Suspeita alta a partir de', 10, 200, 'pontos'),
    { chave: 'acaoAlta', nome: 'Ação na suspeita alta', tipo: 'opcao', opcoes: ACOES, dica: 'Só pune com um sinal forte mais outro, ou lista negra' },
    num('janelaBanMin', 'Entrada logo após um ban', 1, 1440, 'min'),
    num('memoriaBansDias', 'Comparar com banidos dos últimos', 1, 365, 'dias'),
    { chave: 'excecoes', nome: 'Exceções (IDs)', tipo: 'lista', dica: 'Nunca são tratados como suspeitos' },
    { chave: 'idsProibidos', nome: 'Lista negra de IDs', tipo: 'lista', dica: 'Vão direto para a suspeita alta' },
    { chave: 'termosProibidos', nome: 'Lista negra de nomes', tipo: 'lista', dica: 'Trechos de nome com 3 letras ou mais' },
    { chave: 'avisarBots', nome: 'Avisar quando um bot entrar', tipo: 'bool' },
    { chave: 'desafio', nome: 'Desafio na quarentena', tipo: 'bool', dica: 'Conta simples que libera quem foi parado pela proteção automática' },
    num('desafioTentativas', 'Tentativas no desafio', 1, 10),
    { chave: 'raidAtivo', nome: 'Detectar raids', tipo: 'bool' },
    num('raidQtd', 'Raid: número de entradas', 3, 500),
    num('raidSegundos', 'Raid: em quantos segundos', 5, 600, 's'),
    { chave: 'raidAcao', nome: 'Raid: o que fazer', tipo: 'opcao', opcoes: [['avisar', 'Só avisar'], ['quarentena', 'Quarentena em quem entrar'], ['panico', 'Ligar o modo pânico']] },
    num('quietaQtd', 'Raid lenta: contas novas', 0, 500, 'contas', '0 desliga. Só gera aviso'),
    num('quietaHoras', 'Raid lenta: em quantas horas', 1, 72, 'h'),
    num('panicoMinutos', 'Pânico: desligar após', 0, 1440, 'min', '0 = só manualmente'),
    { chave: 'panicoConvites', nome: 'Pânico: pausar convites', tipo: 'bool' },
    { chave: 'panicoVerificacao', nome: 'Pânico: subir nível de verificação', tipo: 'bool' },
    { chave: 'panicoCanais', nome: 'Pânico: nos canais', tipo: 'opcao', opcoes: [['slowmode', 'Modo lento'], ['bloquear', 'Bloquear mensagens de @everyone'], ['nada', 'Não mexer']] },
    num('panicoSlowmode', 'Pânico: modo lento', 5, 21600, 's'),
  ],
  esquema: `
CREATE TABLE IF NOT EXISTS entrada_banidos (guild TEXT, usuario TEXT, nomes TEXT NOT NULL, avatar TEXT, em INTEGER, PRIMARY KEY (guild, usuario));
CREATE INDEX IF NOT EXISTS entrada_banidos_em ON entrada_banidos (guild, em);
CREATE TABLE IF NOT EXISTS entrada_entradas (guild TEXT, usuario TEXT, nome TEXT, raiz TEXT, criada INTEGER, em INTEGER, saiu INTEGER DEFAULT 0, PRIMARY KEY (guild, usuario));
CREATE INDEX IF NOT EXISTS entrada_entradas_em ON entrada_entradas (guild, em);
CREATE TABLE IF NOT EXISTS entrada_quarentenas (guild TEXT, usuario TEXT, caso INTEGER, desafio INTEGER, tentativas INTEGER DEFAULT 0, resposta INTEGER, PRIMARY KEY (guild, usuario));
CREATE TABLE IF NOT EXISTS entrada_raids (guild TEXT PRIMARY KEY, inicio INTEGER DEFAULT 0, ate INTEGER DEFAULT 0, ignorar_ate INTEGER DEFAULT 0, quieta_em INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS entrada_panico (guild TEXT PRIMARY KEY, estado TEXT, ligado_em INTEGER, desliga_em INTEGER, autor TEXT, motivo TEXT, tentativas INTEGER DEFAULT 0, proxima INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS entrada_panico_itens (guild TEXT, tipo TEXT, alvo TEXT, antes TEXT, depois TEXT, PRIMARY KEY (guild, tipo, alvo));`,
  comandos: [
    { dados: new SlashCommandBuilder().setName('suspeito').setDescription('Mostra os sinais de conta falsa ou alternativa de alguém').addUserOption((o) => o.setName('membro').setDescription('Quem analisar').setRequired(true)), permissao: 'staff',
      executar(i, ctx) {
        const user = i.options.getUser('membro'); const m = i.options.getMember('membro');
        if (user.bot) return i.editReply('Bots não entram nessa análise.');
        const a = analisar(ctx, i.guildId, user, { apelido: m?.nickname, entrouEm: m?.joinedTimestamp ?? ctx.agora() });
        const casos = ctx.db.get('SELECT COUNT(*) AS n FROM casos WHERE guild = ? AND usuario = ? AND anulado = 0', i.guildId, user.id).n;
        const extra = [`**Entrou:** ${m?.joinedTimestamp ? quando(m.joinedTimestamp, 'R') : 'não está no servidor'}`, `**Quarentena:** ${ctx.emQuarentena(i.guildId, user.id) ? 'sim' : 'não'}`, `**Casos registrados:** ${casos}`, ...(a.excecao ? ['✅ Está na lista de exceções.'] : [])];
        return i.editReply({ embeds: [ctx.embed('Análise de conta', `${textoAnalise(user, a)}\n\n${extra.join('\n')}`, a.pontos >= ctx.cfg(i.guildId, 'entrada').limiteMedio ? 'aviso' : 'info')], components: [botoesDecisao(user.id)] });
      } },
    { dados: new SlashCommandBuilder().setName('panico').setDescription('Fecha o servidor durante um ataque e depois restaura tudo')
      .addSubcommand((s) => s.setName('ligar').setDescription('Pausa convites e limita os canais').addStringOption((o) => o.setName('motivo').setDescription('Motivo').setMaxLength(300)))
      .addSubcommand((s) => s.setName('desligar').setDescription('Restaura tudo o que o modo pânico mudou'))
      .addSubcommand((s) => s.setName('status').setDescription('Mostra a situação atual')), permissao: 'staff',
    async executar(i, ctx) {
      const sub = i.options.getSubcommand();
      if (sub === 'ligar') return i.editReply(respostaPanico(await ctx.panico.ligar(i.guild, i.options.getString('motivo') ?? 'Ligado pela equipe', i.member), true));
      if (sub === 'desligar') return i.editReply(respostaPanico(await ctx.panico.desligar(i.guild, i.member), false));
      const p = lerPanico(ctx, i.guildId);
      if (!p) return i.editReply(`Modo pânico desligado.${raidAtiva(ctx, i.guildId) ? ' ⚠️ Há uma possível raid em andamento.' : ''}`);
      return i.editReply({ embeds: [ctx.embed('Modo pânico', [`**Situação:** ${{ ligando: 'ligando', ligado: 'ligado', desligando: 'restaurando' }[p.estado]}`, `**Motivo:** ${p.motivo}`, `**Por:** ${p.autor ? `<@${p.autor}>` : 'automático'}`,
        `**Desde:** ${quando(p.ligado_em)}`, `**Desliga:** ${p.desliga_em ? quando(p.desliga_em, 'R') : 'só manualmente'}`, `**Mudanças a restaurar:** ${itensPanico(ctx, i.guildId).length}`].join('\n'), 'aviso')], components: botaoDesligar() });
    } },
    { dados: new SlashCommandBuilder().setName('limpar-raid').setDescription('Trata de uma vez quem entrou nos últimos minutos (pede confirmação)')
      .addIntegerOption((o) => o.setName('minutos').setDescription('Quem entrou há até quantos minutos').setRequired(true).setMinValue(1).setMaxValue(7 * 1440))
      .addStringOption((o) => o.setName('acao').setDescription('O que fazer').setRequired(true).addChoices({ name: 'Expulsar', value: 'kick' }, { name: 'Quarentena', value: 'quarentena' }, { name: 'Banir', value: 'ban' }, { name: 'Liberar da quarentena automática', value: 'liberar' }))
      .addIntegerOption((o) => o.setName('conta_ate_dias').setDescription('Só contas criadas há até quantos dias').setMinValue(1).setMaxValue(3650)), permissao: 'staff',
    executar(i, ctx) {
      const acao = i.options.getString('acao'); const minutos = i.options.getInteger('minutos');
      const [perm, nomePerm] = PERM_ACAO[acao];
      if (!i.memberPermissions.has(P[perm])) return i.editReply(`Você precisa da permissão ${nomePerm}.`);
      const todos = alvosLimpeza(ctx, i.guild, i.user.id, { minutos, acao, idadeMax: i.options.getInteger('conta_ate_dias') });
      if (!todos.length) return i.editReply('Ninguém se encaixa nesse período.');
      const alvos = todos.slice(0, MAX_LIMPEZA); const id = Math.random().toString(36).slice(2, 12); const sairam = alvos.filter((e) => e.saiu).length;
      for (const [k, v] of limpezas) if (v.ate < ctx.agora() || limpezas.size >= 50) limpezas.delete(k);
      limpezas.set(id, { alvos: alvos.map((e) => e.usuario), acao, autor: i.user.id, guild: i.guildId, ate: ctx.agora() + 5 * MIN });
      const texto = [`**${VERBO[acao]} ${alvos.length} conta(s)** que entraram nos últimos ${minutos} min.`, ...(todos.length > alvos.length ? [`Há mais ${todos.length - alvos.length}; repita o comando depois.`] : []), ...(sairam ? [`${sairam} já saíram e também serão banidas.`] : []),
        'A equipe é pulada.', ...(alvos.length > MUITOS && acao !== 'liberar' ? ['Ninguém recebe DM, por serem muitos.'] : []), '', ...alvos.slice(0, 20).map((e) => `• <@${e.usuario}> \`${limpo(e.nome)}\` · conta de ${quando(e.criada, 'R')}`), ...(alvos.length > 20 ? ['Lista completa no arquivo.'] : [])];
      const arquivo = alvos.length > 20 ? [new AttachmentBuilder(Buffer.from(alvos.map((e) => `${e.usuario}\t${limpo(e.nome)}\t${new Date(e.em).toISOString()}`).join('\n')), { name: 'entradas.txt' })] : [];
      return i.editReply({ embeds: [ctx.embed('Limpar raid (nada foi feito ainda)', texto.join('\n'), 'aviso')], files: arquivo, components: [linha(botao(`en:limpar:${id}`, `${VERBO[acao]} ${alvos.length}`, acao === 'liberar' ? ButtonStyle.Success : ButtonStyle.Danger), botao(`en:cancelar:${id}`, 'Cancelar'))] });
    } },
  ],
  async componente(i, ctx) {
    const [, tipo, a, b] = i.customId.split(':');
    if (tipo === 'des' || tipo === 'res') return desafio(i, ctx, tipo === 'res');
    if (!ctx.ehStaff(i.member)) return i.reply({ content: 'Só a equipe pode usar isso.', flags: 64 });
    if (tipo === 'd' && DECISAO[a]) return decidirBotao(i, ctx, a, b);
    if (tipo === 'cancelar') { limpezas.delete(a); return i.update({ content: 'Cancelado.', embeds: [], components: [], files: [], attachments: [] }); }
    if (tipo === 'limpar') {
      const p = limpezas.get(a); limpezas.delete(a);
      const valido = p && p.autor === i.user.id && p.guild === i.guildId && p.ate >= ctx.agora() && i.memberPermissions.has(P[PERM_ACAO[p.acao][0]]);
      await i.update({ content: valido ? 'Trabalhando…' : 'Confirmação expirada. Use o comando de novo.', embeds: [], components: [], attachments: [] });
      return valido ? executarLimpeza(i, ctx, p) : null;
    }
    if (!i.memberPermissions.has(P.ModerateMembers)) return i.reply({ content: 'Você precisa da permissão Castigar membros.', flags: 64 });
    await i.deferReply({ flags: 64 });
    if (tipo === 'pan') return i.editReply(respostaPanico(a === 'on' ? await ctx.panico.ligar(i.guild, 'Ligado pelo botão do alerta', i.member) : await ctx.panico.desligar(i.guild, i.member), a === 'on'));
    if (tipo === 'raid') {
      ctx.db.run('INSERT INTO entrada_raids (guild, ignorar_ate) VALUES (?, ?) ON CONFLICT DO UPDATE SET ate = 0, ignorar_ate = excluded.ignorar_ate', i.guildId, ctx.agora() + HORA);
      await ctx.log(i.guild, 'Alerta de raid ignorado por 1 hora', `**Por:** <@${i.user.id}>`);
      return i.editReply(`Vou ignorar ondas de entrada por 1 hora. Para soltar quem foi parado, use \`/limpar-raid\` com **Liberar**.${ctx.panico.ativo(i.guildId) ? ' O modo pânico continua ligado; desligue com `/panico desligar`.' : ''}`);
    }
  },
  eventos: {
    guildMemberAdd: aoEntrar,
    guildMemberRemove(ctx, m) { ctx.db.run('UPDATE entrada_entradas SET saiu = 1 WHERE guild = ? AND usuario = ?', m.guild.id, m.id); },
    guildBanAdd(ctx, ban) {
      const { guild, user } = ban;
      if (user.bot) return;
      const nomes = nomesDe(user, guild.members.cache.get(user.id)?.nickname);
      ctx.db.run('DELETE FROM entrada_entradas WHERE guild = ? AND usuario = ?', guild.id, user.id);
      ctx.db.run('INSERT INTO entrada_banidos VALUES (?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET nomes = excluded.nomes, avatar = excluded.avatar, em = excluded.em', guild.id, user.id, JSON.stringify(nomes), user.avatar ?? null, ctx.agora());
      ctx.db.run('DELETE FROM entrada_banidos WHERE guild = ? AND em < (SELECT em FROM entrada_banidos WHERE guild = ? ORDER BY em DESC LIMIT 1 OFFSET ?)', guild.id, guild.id, MAX_BANIDOS - 1);
    },
    // Perdoado (ou softban): deixa de servir de comparação.
    guildBanRemove(ctx, ban) { ctx.db.run('DELETE FROM entrada_banidos WHERE guild = ? AND usuario = ?', ban.guild.id, ban.user.id); },
  },
  tarefas: [
    { cada: MIN, fn: verificarPendencias },
    { cada: HORA, fn(ctx) {
      ctx.db.run('DELETE FROM entrada_entradas WHERE em < ?', ctx.agora() - 7 * DIA);
      ctx.db.run('DELETE FROM entrada_banidos WHERE em < ?', ctx.agora() - 365 * DIA);
      ctx.db.run('DELETE FROM entrada_quarentenas WHERE NOT EXISTS (SELECT 1 FROM quarentenas q WHERE q.guild = entrada_quarentenas.guild AND q.usuario = entrada_quarentenas.usuario)');
    } },
  ],
  aoInstalar: 'avisa sobre contas suspeitas e raids; quarentena só quando a suspeita é alta.',
  async instalar(guild, ctx) {
    const cfg = ctx.salvarCfg(guild.id, 'entrada', { ativo: true, raidAtivo: true });
    return ['Análise de entradas e detecção de raids ligadas', ...(cfg.desafio ? [`Desafio de entrada em ${await garantirDesafio(ctx, guild)}`] : [])];
  },
  preparar(ctx) {
    ctx.panico = criarPanico(ctx);
    ctx.bus.on('idsTrocados', ({ guild, mapa }) => {
      for (const l of ctx.db.all("SELECT alvo FROM entrada_panico_itens WHERE guild = ? AND alvo <> ''", guild.id)) if (mapa.has(l.alvo)) ctx.db.run('UPDATE OR REPLACE entrada_panico_itens SET alvo = ? WHERE guild = ? AND alvo = ?', mapa.get(l.alvo), guild.id, l.alvo);
      // O canal voltou, mas a mensagem com o botão do desafio não: esquecer faz publicar outra.
      const p = ctx.cfg(guild.id, 'entrada').painelDesafio;
      if (p && [...mapa].some(([a, b]) => a !== b && p.startsWith(`${b}:`))) ctx.salvarCfg(guild.id, 'entrada', { painelDesafio: null });
    });
  },
  // Sem esperar: restaurar muitos canais demora e atrasaria os outros módulos.
  aoLigar(ctx) { verificarPendencias(ctx).catch((e) => console.error('[entrada]', e)); },
  _teste: { analisar, decidir, comparar, linkNoNome, distancia, raizNome, verificarPendencias, garantirDesafio, quarentenaNossa },
};
