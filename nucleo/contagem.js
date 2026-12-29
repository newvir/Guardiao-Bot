// Contagem de mensagens e de tempo em call: junta na memória, grava a cada minuto e responde às consultas. Guarda só números, nunca o texto.
const { MIN, HORA, DIA } = require('./util');

const ESTADOS = ['ativo', 'mudo', 'surdo', 'afk', 'sozinho']; // um só por vez, para a soma dar o tempo total
const COLUNAS = ['msgs', ...ESTADOS, 'video', 'tela'];
const DETALHE = 400; // dias guardados um a um; antes disso, vira um total por mês
const ESQUEMA = `
CREATE TABLE IF NOT EXISTS estatisticas_dados (guild TEXT, dia INTEGER, canal TEXT, usuario TEXT, ${COLUNAS.map((c) => `${c} INTEGER DEFAULT 0`).join(', ')}, PRIMARY KEY (guild, dia, canal, usuario)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS estatisticas_dados_usuario ON estatisticas_dados (guild, usuario, dia);
CREATE TABLE IF NOT EXISTS estatisticas_horas (guild TEXT, dia INTEGER, hora INTEGER, ${['msgs', ...ESTADOS].map((c) => `${c} INTEGER DEFAULT 0`).join(', ')}, PRIMARY KEY (guild, dia, hora)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS estatisticas_emojis (guild TEXT, dia INTEGER, emoji TEXT, msgs INTEGER DEFAULT 0, reacoes INTEGER DEFAULT 0, PRIMARY KEY (guild, dia, emoji)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS estatisticas_convites (guild TEXT, dia INTEGER, usuario TEXT, n INTEGER DEFAULT 0, PRIMARY KEY (guild, dia, usuario)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS estatisticas_jogos (guild TEXT, dia INTEGER, jogo TEXT, usuario TEXT, ms INTEGER DEFAULT 0, PRIMARY KEY (guild, dia, jogo, usuario)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS estatisticas_status (guild TEXT, dia INTEGER, amostras INTEGER DEFAULT 0, online INTEGER DEFAULT 0, ausente INTEGER DEFAULT 0, ocupado INTEGER DEFAULT 0, pico INTEGER DEFAULT 0, PRIMARY KEY (guild, dia)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS estatisticas_membros (guild TEXT, dia INTEGER, total INTEGER, entrou INTEGER DEFAULT 0, saiu INTEGER DEFAULT 0, PRIMARY KEY (guild, dia)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS estatisticas_privados (guild TEXT, usuario TEXT, PRIMARY KEY (guild, usuario));
CREATE TABLE IF NOT EXISTS estatisticas_inicio (guild TEXT PRIMARY KEY, desde INTEGER);
CREATE TABLE IF NOT EXISTS estatisticas_importar (guild TEXT, canal TEXT, antes TEXT, limite INTEGER, feito INTEGER DEFAULT 0, lidas INTEGER DEFAULT 0, erro TEXT, PRIMARY KEY (guild, canal));
CREATE TABLE IF NOT EXISTS estatisticas_contadores (canal TEXT PRIMARY KEY, guild TEXT, texto TEXT, cargo TEXT, meta INTEGER);
CREATE TABLE IF NOT EXISTS estatisticas_cargos (id INTEGER PRIMARY KEY, guild TEXT, cargo TEXT, regra TEXT NOT NULL, autor TEXT);
CREATE TABLE IF NOT EXISTS estatisticas_ganhos (regra INTEGER, usuario TEXT, PRIMARY KEY (regra, usuario));
CREATE TABLE IF NOT EXISTS estatisticas_paineis (mensagem TEXT PRIMARY KEY, guild TEXT, canal TEXT, periodo TEXT, ultimo TEXT);
CREATE TABLE IF NOT EXISTS estatisticas_posts (guild TEXT, tipo TEXT, ate INTEGER, PRIMARY KEY (guild, tipo));
CREATE TABLE IF NOT EXISTS estatisticas_totais (guild TEXT, canal TEXT, usuario TEXT, ${COLUNAS.map((c) => `${c} INTEGER DEFAULT 0`).join(', ')}, PRIMARY KEY (guild, canal, usuario)) WITHOUT ROWID;`;
// O total de "sempre" fica somado por canal e pessoa. O próprio banco mantém a soma a cada gravação, então ela nunca atrasa nem depende de quem escreve.
const GATILHOS = ['mais', 'muda', 'menos'];
const SQL_GATILHOS = `
CREATE TRIGGER IF NOT EXISTS estatisticas_t_mais AFTER INSERT ON estatisticas_dados BEGIN INSERT INTO estatisticas_totais VALUES (NEW.guild, NEW.canal, NEW.usuario, ${COLUNAS.map((c) => `NEW.${c}`).join(', ')}) ON CONFLICT DO UPDATE SET ${COLUNAS.map((c) => `${c} = ${c} + excluded.${c}`).join(', ')}; END;
CREATE TRIGGER IF NOT EXISTS estatisticas_t_muda AFTER UPDATE ON estatisticas_dados BEGIN UPDATE estatisticas_totais SET ${COLUNAS.map((c) => `${c} = ${c} + NEW.${c} - OLD.${c}`).join(', ')} WHERE guild = NEW.guild AND canal = NEW.canal AND usuario = NEW.usuario; END;
CREATE TRIGGER IF NOT EXISTS estatisticas_t_menos AFTER DELETE ON estatisticas_dados BEGIN UPDATE estatisticas_totais SET ${COLUNAS.map((c) => `${c} = ${c} - OLD.${c}`).join(', ')} WHERE guild = OLD.guild AND canal = OLD.canal AND usuario = OLD.usuario; DELETE FROM estatisticas_totais WHERE guild = OLD.guild AND canal = OLD.canal AND usuario = OLD.usuario AND ${COLUNAS.map((c) => `${c} = 0`).join(' AND ')}; END;`;
// Banco de versão anterior: soma uma vez o que já existe. Os gatilhos são criados junto, para nada entrar no meio.
function prepararTotais(db) {
  if (db.get("SELECT 1 AS x FROM sqlite_master WHERE type = 'trigger' AND name = 'estatisticas_t_menos'")) return;
  db.transacao(() => { db.exec('DELETE FROM estatisticas_totais'); db.exec(`INSERT INTO estatisticas_totais SELECT guild, canal, usuario, ${COLUNAS.map((c) => `SUM(${c})`).join(', ')} FROM estatisticas_dados GROUP BY guild, canal, usuario`); db.exec(SQL_GATILHOS); });
}

// ---- dias no fuso do servidor: "dia" é o número de dias desde 1970 na hora local ----
const fusos = new Map(); const formatos = new Map();
function deslocamento(tz, ms) {
  const k = `${tz}:${Math.floor(ms / (15 * MIN))}`;
  if (!fusos.has(k)) {
    if (!formatos.has(tz)) formatos.set(tz, new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }));
    const p = Object.fromEntries(formatos.get(tz).formatToParts(new Date(ms)).map((x) => [x.type, Number(x.value)]));
    if (fusos.size > 500) fusos.clear();
    fusos.set(k, Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(ms / MIN) * MIN);
  }
  return fusos.get(k);
}
const local = (tz, ms) => { const l = ms + deslocamento(tz, ms); return { dia: Math.floor(l / DIA), hora: Math.floor((l % DIA) / HORA) }; };
const data = (dia) => { const d = new Date(dia * DIA); return { a: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate() }; };
const diaDe = (a, m, d) => Date.UTC(a, m, d) / DIA;
const semanaDe = (dia) => dia - ((dia + 3) % 7); // segunda-feira

const PERIODOS = { hoje: 'Hoje', ontem: 'Ontem', semana: 'Esta semana', mes: 'Este mês', ano: 'Este ano', d7: 'Últimos 7 dias', d30: 'Últimos 30 dias', d365: 'Últimos 365 dias', sempre: 'Todos os tempos' };
function periodo(nome, hoje) {
  const { a, m } = data(hoje);
  const de = { hoje, ontem: hoje - 1, semana: semanaDe(hoje), mes: diaDe(a, m, 1), ano: diaDe(a, 0, 1), d7: hoje - 6, d30: hoje - 29, d365: hoje - 364, sempre: 0 }[nome];
  return { nome, titulo: PERIODOS[nome], de, ate: nome === 'ontem' ? hoje - 1 : hoje };
}
// Último período que já terminou, para as publicações automáticas.
function fechado(tipo, hoje) {
  const { a, m } = data(hoje);
  if (tipo === 'dia') return { de: hoje - 1, ate: hoje - 1, titulo: 'Ranking do dia' };
  if (tipo === 'semana') return { de: semanaDe(hoje) - 7, ate: semanaDe(hoje) - 1, titulo: 'Ranking da semana' };
  if (tipo === 'mes') return { de: diaDe(a, m - 1, 1), ate: diaDe(a, m, 1) - 1, titulo: 'Ranking do mês' };
  return { de: diaDe(a - 1, 0, 1), ate: diaDe(a, 0, 1) - 1, titulo: `Ranking de ${a - 1}` };
}

// ---- lote: somas em memória, gravadas juntas ----
const novoLote = () => ({ dados: new Map(), horas: new Map(), emojis: new Map(), convites: new Map(), jogos: new Map() });
const TABELAS = { dados: [['guild', 'dia', 'canal', 'usuario'], COLUNAS], horas: [['guild', 'dia', 'hora'], ['msgs', ...ESTADOS]], emojis: [['guild', 'dia', 'emoji'], ['msgs', 'reacoes']], convites: [['guild', 'dia', 'usuario'], ['n']], jogos: [['guild', 'dia', 'jogo', 'usuario'], ['ms']] };
function somar(lote, tabela, chave, valores) {
  const k = chave.join('\n'); let l = lote[tabela].get(k); if (!l) lote[tabela].set(k, l = { chave, v: {} });
  for (const [c, n] of Object.entries(valores)) l.v[c] = (l.v[c] ?? 0) + n;
}
function gravarLote(db, lote) {
  for (const [t, [ch, col]] of Object.entries(TABELAS)) {
    const q = `INSERT INTO estatisticas_${t} (${[...ch, ...col].join(', ')}) VALUES (${[...ch, ...col].map(() => '?').join(', ')}) ON CONFLICT DO UPDATE SET ${col.map((c) => `${c} = ${c} + excluded.${c}`).join(', ')}`;
    for (const { chave, v } of lote[t].values()) db.run(q, ...chave, ...col.map((c) => Math.round(v[c] ?? 0)));
  }
}
const vazio = (lote) => Object.values(lote).every((m) => !m.size);

const RE_EMOJI = /<a?:\w{2,32}:\d{17,20}>|\p{RGI_Emoji}/gv;
const emojisDe = (t) => [...new Set((t ?? '').match(RE_EMOJI) ?? [])].slice(0, 20); // cada um conta uma vez por mensagem

function criarContagem(ctx) {
  const { db } = ctx; prepararTotais(db); let lote = novoLote(); const privados = new Set(); const vozes = new Map(); const ultimas = new Map(); const cache = new Map();
  for (const l of db.all('SELECT guild, usuario FROM estatisticas_privados')) privados.add(`${l.guild}:${l.usuario}`);
  const cfg = (gid) => ctx.cfg(gid, 'estatisticas');
  const agoraEm = (gid, ms = ctx.agora()) => local(cfg(gid).fuso, ms);
  const gravar = () => { if (vazio(lote)) return; const l = lote; lote = novoLote(); try { db.transacao(() => gravarLote(db, l)); } catch (e) { for (const t of Object.keys(l)) for (const x of l[t].values()) somar(lote, t, x.chave, x.v); throw e; } };

  // Fora da conta: canal (ou a categoria dele), cargo ignorado e quem pediu para sair.
  const canalFora = (canal, c) => c.canaisIgnorados.includes(canal.id) || c.canaisIgnorados.includes(canal.parentId);
  const pessoaFora = (gid, uid, membro, c) => privados.has(`${gid}:${uid}`) || Boolean(c.cargosIgnorados.length && membro?.roles.cache.hasAny(...c.cargosIgnorados));
  const principal = (canal) => (canal?.isThread?.() ? canal.parent : canal); // tópico conta para o canal dele

  function contarMensagem(l, m, membro, c) {
    const canal = principal(m.channel); if (!canal || canalFora(canal, c) || pessoaFora(m.guildId ?? canal.guild.id, m.author.id, membro, c)) return false;
    const gid = canal.guild.id; const { dia, hora } = local(c.fuso, m.createdTimestamp);
    somar(l, 'dados', [gid, dia, canal.id, m.author.id], { msgs: 1 }); somar(l, 'horas', [gid, dia, hora], { msgs: 1 });
    for (const e of emojisDe(m.content)) somar(l, 'emojis', [gid, dia, e], { msgs: 1 });
    return true;
  }
  const valida = (m) => !m.author?.bot && !m.webhookId && !m.system;
  function mensagem(m) {
    if (!m.guild || !valida(m)) return; const c = cfg(m.guildId); if (!c.ativo) return;
    if (c.esperaMsg) { const k = `${m.guildId}:${m.author.id}`; const t = ctx.agora(); if (t - (ultimas.get(k) ?? -Infinity) < c.esperaMsg * 1000) return; if (ultimas.size > 20_000) ultimas.clear(); ultimas.set(k, t); }
    contarMensagem(lote, m, m.member, c);
  }
  function reacao(guild, emoji) { if (!cfg(guild.id).ativo) return; somar(lote, 'emojis', [guild.id, agoraEm(guild.id).dia, emoji.id ? `<${emoji.animated ? 'a' : ''}:${emoji.name}:${emoji.id}>` : emoji.name], { reacoes: 1 }); }

  // ---- call: a cada mudança, credita o tempo desde a última foto e tira outra ----
  function acertarVoz(guild) {
    const t = ctx.agora(); const c = cfg(guild.id); const antes = vozes.get(guild.id);
    if (antes) { // buraco maior que 10 min: o computador dormiu ou a conexão caiu, e não dá para saber quem ficou
      let de = Math.max(antes.em, t - 10 * MIN);
      while (de < t) {
        const { dia, hora } = local(c.fuso, de); const ate = Math.min(t, (Math.floor((de + deslocamento(c.fuso, de)) / HORA) + 1) * HORA - deslocamento(c.fuso, de)); const ms = ate - de;
        for (const p of antes.lista) {
          if (privados.has(`${guild.id}:${p.uid}`)) continue;
          somar(lote, 'dados', [guild.id, dia, p.canal, p.uid], { [p.estado]: ms, ...(p.video ? { video: ms } : {}), ...(p.tela ? { tela: ms } : {}) }); somar(lote, 'horas', [guild.id, dia, hora], { [p.estado]: ms });
        }
        de = ate;
      }
    }
    if (!c.ativo || guild.available === false) { vozes.delete(guild.id); return; }
    const pessoas = [...guild.voiceStates.cache.values()].filter((v) => v.channelId && !(v.member?.user ?? ctx.client.users.cache.get(v.id))?.bot);
    const por = new Map(); for (const v of pessoas) por.set(v.channelId, (por.get(v.channelId) ?? 0) + 1);
    const lista = [];
    for (const v of pessoas) {
      const canal = guild.channels.cache.get(v.channelId); if (!canal || canalFora(canal, c) || pessoaFora(guild.id, v.id, v.member, c)) continue;
      const estado = v.channelId === guild.afkChannelId ? 'afk' : por.get(v.channelId) === 1 ? 'sozinho' : v.deaf ? 'surdo' : v.mute ? 'mudo' : 'ativo';
      lista.push({ uid: v.id, canal: canal.id, estado, video: Boolean(v.selfVideo), tela: Boolean(v.streaming) });
    }
    if (lista.length) vozes.set(guild.id, { em: t, lista }); else vozes.delete(guild.id);
  }
  const emDia = (guild) => { acertarVoz(guild); gravar(); }; // antes de qualquer consulta

  // ---- consultas ----
  const vozSql = (c) => `(ativo${[['contaMudo', 'mudo'], ['contaSurdo', 'surdo'], ['contaSozinho', 'sozinho'], ['contaAfk', 'afk']].filter(([k]) => c[k]).map(([, v]) => ` + ${v}`).join('')})`;
  const ignorados = (guild, c) => JSON.stringify([...guild.channels.cache.values()].filter((x) => canalFora(x, c)).map((x) => x.id));
  // Desde o começo até hoje: usa os totais prontos. Outros períodos: soma os dias.
  const fonte = (guild, de, ate) => (de <= 0 && ate >= agoraEm(guild.id).dia ? ['estatisticas_totais WHERE guild = ?', [guild.id]] : ['estatisticas_dados WHERE guild = ? AND dia BETWEEN ? AND ?', [guild.id, de, ate]]);
  /** Lista ordenada [{ id, v }]. por: 'usuario' | 'canal'. medida: 'msgs' | 'voz'. */
  function ranking(guild, { de, ate }, medida, por, { canal, usuario } = {}) {
    const c = cfg(guild.id); const k = JSON.stringify([guild.id, de, ate, medida, por, canal, usuario, vozSql(c), c.canaisIgnorados]); const g = cache.get(k);
    if (g && ctx.agora() - g.em < g.vale && g.em <= ctx.agora()) return g.l;
    emDia(guild); const t0 = performance.now(); const [tab, val] = fonte(guild, de, ate);
    // Mensagens e call saem da mesma leitura: quem pede uma quase sempre pede a outra.
    const todos = db.all(`SELECT ${por} AS id, SUM(msgs) AS m, SUM(${vozSql(c)}) AS z FROM ${tab} AND canal NOT IN (SELECT value FROM json_each(?))${canal ? ' AND canal = ?' : ''}${usuario ? ' AND usuario = ?' : ''} GROUP BY ${por} ORDER BY ${por}`, ...val, ignorados(guild, c), ...(canal ? [canal] : []), ...(usuario ? [usuario] : []));
    const lista = (q) => todos.filter((x) => x[q] > 0).map((x) => ({ id: x.id, v: x[q] })).sort((x, y) => y.v - x.v); const ms = performance.now() - t0; const vale = ms > 40 ? 60_000 : 20_000; // um ano inteiro num servidor grande: no máximo 1 minuto de atraso
    if (cache.size > 300) cache.clear(); const l = {}; for (const [md, q] of [['msgs', 'm'], ['voz', 'z']]) { l[md] = lista(q); cache.set(JSON.stringify([guild.id, de, ate, md, por, canal, usuario, vozSql(c), c.canaisIgnorados]), { em: ctx.agora(), l: l[md], vale }); }
    return l[medida === 'msgs' ? 'msgs' : 'voz'];
  }
  function soma(guild, { de, ate }, { canal, usuario } = {}) {
    const c = cfg(guild.id); const k = JSON.stringify(['soma', guild.id, de, ate, canal, usuario, vozSql(c), c.canaisIgnorados]); const g = cache.get(k); if (g && ctx.agora() - g.em < g.vale && g.em <= ctx.agora()) return { ...g.l }; emDia(guild); const t0 = performance.now(); const [tab, val] = fonte(guild, de, ate);
    const r = db.get(`SELECT ${COLUNAS.map((x) => `COALESCE(SUM(${x}), 0) AS ${x}`).join(', ')}, COALESCE(SUM(${vozSql(c)}), 0) AS voz, COUNT(DISTINCT usuario) AS pessoas FROM ${tab} AND canal NOT IN (SELECT value FROM json_each(?))${canal ? ' AND canal = ?' : ''}${usuario ? ' AND usuario = ?' : ''}`, ...val, ignorados(guild, c), ...(canal ? [canal] : []), ...(usuario ? [usuario] : []));
    const ms = performance.now() - t0; if (ms > 40) cache.set(k, { em: ctx.agora(), l: { ...r }, vale: 60_000 }); return r; // rápida: sempre fresca
  }
  // Pontos do gráfico: por dia até 2 meses, por mês acima disso.
  function serie(guild, { de, ate }, { canal, usuario } = {}) {
    const c = cfg(guild.id); emDia(guild); const filtro = `${canal ? ' AND canal = ?' : ''}${usuario ? ' AND usuario = ?' : ''}`; const extra = [...(canal ? [canal] : []), ...(usuario ? [usuario] : [])];
    if (!de) de = db.get('SELECT MIN(dia) AS d FROM estatisticas_dados WHERE guild = ?', guild.id).d ?? ate;
    const mensal = ate - de > 62; const p2 = (n) => String(n).padStart(2, '0');
    const chave = (dia) => { const x = data(dia); return mensal ? `${p2(x.m + 1)}/${String(x.a).slice(2)}` : `${p2(x.d)}/${p2(x.m + 1)}`; };
    const pontos = new Map(); for (let d = de; d <= ate; d++) pontos.set(chave(d), [0, 0]);
    for (const l of db.all(`SELECT dia, SUM(msgs) AS m, SUM(${vozSql(c)}) AS v FROM estatisticas_dados WHERE guild = ? AND dia BETWEEN ? AND ? AND canal NOT IN (SELECT value FROM json_each(?))${filtro} GROUP BY dia`, guild.id, de, ate, ignorados(guild, c), ...extra)) { const p = pontos.get(chave(l.dia)); if (p) { p[0] += l.m; p[1] += l.v; } }
    const tudo = [...pontos].slice(-36); return { por: mensal ? 'mês' : 'dia', rotulos: tudo.map((x) => x[0]), msgs: tudo.map((x) => x[1][0]), voz: tudo.map((x) => x[1][1] / HORA) };
  }
  // Cada dia do período, inclusive os sem nada.
  function porDia(guild, { de, ate }) {
    const c = cfg(guild.id); emDia(guild); const m = new Map(db.all(`SELECT dia, SUM(msgs) AS msgs, SUM(${vozSql(c)}) AS voz FROM estatisticas_dados WHERE guild = ? AND dia BETWEEN ? AND ? AND canal NOT IN (SELECT value FROM json_each(?)) GROUP BY dia`, guild.id, de, ate, ignorados(guild, c)).map((l) => [l.dia, l]));
    return Array.from({ length: Math.max(0, ate - de + 1) }, (_, k) => m.get(de + k) ?? { dia: de + k, msgs: 0, voz: 0 });
  }
  // Soma por hora do dia (24) e por dia da semana (7, a partir de segunda).
  function horarios(guild, { de, ate }) {
    const c = cfg(guild.id); emDia(guild); const h = { msgs: Array(24).fill(0), voz: Array(24).fill(0) }; const s = { msgs: Array(7).fill(0), voz: Array(7).fill(0) };
    const limite = agoraEm(guild.id).dia - DETALHE; // totais mensais antigos não dizem o dia da semana
    for (const l of db.all(`SELECT dia, hora, msgs, ${vozSql(c)} AS v FROM estatisticas_horas WHERE guild = ? AND dia BETWEEN ? AND ?`, guild.id, de, ate)) { h.msgs[l.hora] += l.msgs; h.voz[l.hora] += l.v / HORA; if (l.dia >= limite) { const w = (l.dia + 3) % 7; s.msgs[w] += l.msgs; s.voz[w] += l.v / HORA; } }
    return { horas: h, semana: s };
  }

  // ---- presenças (só com a opção ligada no .env): uma amostra a cada passada ----
  let ultimaAmostra = null;
  function amostrarPresencas() {
    const t = ctx.agora(); const ms = ultimaAmostra == null ? 5 * MIN : Math.min(t - ultimaAmostra, 10 * MIN); ultimaAmostra = t;
    for (const guild of ctx.client.guilds.cache.values()) {
      const c = cfg(guild.id); if (!c.ativo || guild.available === false) continue; const n = { online: 0, idle: 0, dnd: 0 }; const { dia } = agoraEm(guild.id);
      for (const p of guild.presences.cache.values()) {
        const u = ctx.client.users.cache.get(p.userId); if (u?.bot) continue; if (p.status in n) n[p.status]++;
        if (pessoaFora(guild.id, p.userId, guild.members.cache.get(p.userId), c)) continue;
        for (const j of new Set(p.activities.filter((a) => a.type === 0 && a.name).map((a) => a.name.replace(/\s+/g, ' ').slice(0, 80)))) somar(lote, 'jogos', [guild.id, dia, j, p.userId], { ms });
      }
      const total = n.online + n.idle + n.dnd;
      db.run('INSERT INTO estatisticas_status VALUES (?, ?, 1, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET amostras = amostras + 1, online = online + excluded.online, ausente = ausente + excluded.ausente, ocupado = ocupado + excluded.ocupado, pico = MAX(pico, excluded.pico)', guild.id, dia, n.online, n.idle, n.dnd, total);
    }
  }

  function esquecer(gid, uid) { gravar(); for (const t of ['dados', 'jogos', 'convites']) db.run(`DELETE FROM estatisticas_${t} WHERE guild = ? AND usuario = ?`, gid, uid); cache.clear(); }
  function privar(gid, uid, sim) {
    if (!sim) { privados.delete(`${gid}:${uid}`); db.run('DELETE FROM estatisticas_privados WHERE guild = ? AND usuario = ?', gid, uid); return; }
    privados.add(`${gid}:${uid}`); db.run('INSERT OR IGNORE INTO estatisticas_privados VALUES (?, ?)', gid, uid); esquecer(gid, uid);
  }
  function zerar(gid) {
    vozes.delete(gid); gravar();
    // Sem os gatilhos: apagar centenas de milhares de linhas uma a uma, corrigindo o total em cada, pararia o bot por segundos.
    db.transacao(() => { for (const t of GATILHOS) db.exec(`DROP TRIGGER IF EXISTS estatisticas_t_${t}`); for (const t of ['dados', 'totais']) db.run(`DELETE FROM estatisticas_${t} WHERE guild = ?`, gid); db.exec(SQL_GATILHOS); });
    for (const t of ['horas', 'emojis', 'convites', 'jogos', 'status', 'membros', 'importar', 'posts']) db.run(`DELETE FROM estatisticas_${t} WHERE guild = ?`, gid);
    db.run('INSERT INTO estatisticas_inicio VALUES (?, ?) ON CONFLICT DO UPDATE SET desde = excluded.desde', gid, ctx.agora()); cache.clear();
  }
  // Dias muito antigos viram um total por mês: o banco para de crescer sem perder o "todos os tempos".
  function compactar(gid) {
    gravar(); const limite = agoraEm(gid).dia - DETALHE; const { a, m } = data(limite); const corte = diaDe(a, m, 1);
    for (const [t, [ch, col]] of Object.entries(TABELAS)) {
      const dias = db.all(`SELECT DISTINCT dia FROM estatisticas_${t} WHERE guild = ? AND dia < ?`, gid, corte).map((l) => l.dia).filter((d) => data(d).d !== 1);
      for (const dia of dias) db.transacao(() => {
        const x = data(dia); const resto = ch.slice(2);
        db.run(`INSERT INTO estatisticas_${t} (${[...ch, ...col].join(', ')}) SELECT guild, ?, ${[...resto, ...col].join(', ')} FROM estatisticas_${t} WHERE guild = ? AND dia = ? ON CONFLICT DO UPDATE SET ${col.map((c) => `${c} = ${c} + excluded.${c}`).join(', ')}`, diaDe(x.a, x.m, 1), gid, dia);
        db.run(`DELETE FROM estatisticas_${t} WHERE guild = ? AND dia = ?`, gid, dia);
      });
    }
  }
  return { agoraEm, mensagem, reacao, acertarVoz, gravar, ranking, soma, serie, porDia, horarios, amostrarPresencas, esquecer, privar, zerar, compactar, contarMensagem, valida, somar: (t, k, v) => somar(lote, t, k, v), ehPrivado: (g, u) => privados.has(`${g}:${u}`), limparCache: () => cache.clear(), esquecerGuild: (gid) => vozes.delete(gid) };
}
module.exports = { criarContagem, ESQUEMA, DETALHE, COLUNAS, ESTADOS, PERIODOS, periodo, fechado, local, deslocamento, data, diaDe, novoLote, gravarLote, emojisDe };
