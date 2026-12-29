// Arquivo do servidor: guarda mensagens e movimentos no banco e exporta tudo num ZIP. Só o dono usa.
// De propósito não há "campos": o /config é aberto a administradores. Aqui a configuração é /arquivo configurar.
const fs = require('node:fs');
const path = require('node:path');
const { setImmediate: respirar } = require('node:timers/promises');
const { SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelSelectMenuBuilder, ChannelType, PermissionFlagsBits: P } = require('discord.js');
const { MIN, HORA, DIA, cortar, quando } = require('../nucleo/util');
const { criarZip } = require('../nucleo/zip');

const MB = 1024 * 1024;
const FOLGA_DISCO = 200 * MB;
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/avif': 'avif', 'image/bmp': 'bmp' }; // SVG fica fora: pode conter script
const POR_PAGINA = 300;
const _interno = {
  teto: 9 * MB, maxPartes: 10, rotacao: 8 * MB,
  fetch: (...a) => fetch(...a),
  espacoLivre: (dir) => { const s = fs.statfsSync(dir); return s.bavail * s.bsize; },
};

const linha = (...c) => new ActionRowBuilder().addComponents(...c);
const botao = (id, rotulo, estilo = ButtonStyle.Secondary) => new ButtonBuilder().setCustomId(id).setLabel(rotulo).setStyle(estilo);
const escapar = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// Texto que começa com = + - @ viraria fórmula ao abrir no Excel.
const celula = (v) => { let s = v == null ? '' : String(v); if (/^\s*[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replaceAll('"', '""')}"`; };
const linhaCsv = (l) => `${l.map(celula).join(';')}\r\n`;
const tam = (b) => (b >= 1024 * MB ? `${(b / 1024 / MB).toFixed(1)} GB` : b >= MB ? `${(b / MB).toFixed(1)} MB` : `${Math.ceil(b / 1024)} KB`);
const iso = (ms) => (ms == null ? '' : new Date(ms).toISOString());
const ehCdn = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && !x.port && !x.username && ['cdn.discordapp.com', 'media.discordapp.net'].includes(x.hostname); } catch { return false; } };
const flake = (ms) => String((BigInt(Math.max(Math.floor(ms), 1420070400000)) - 1420070400000n) << 22n);

const estados = new WeakMap();
const est = (ctx) => { if (!estados.has(ctx)) estados.set(ctx, { fila: [], nomes: new Set(), ativas: new Map(), parando: false }); return estados.get(ctx); };
const cfgDe = (ctx, g) => ctx.cfg(g, 'arquivo');
const pastaDe = (ctx, g) => path.join(ctx.pasta, 'exportacoes', g);

// ---- gravação contínua ----
function descarregar(ctx) {
  const e = est(ctx);
  if (!e.fila.length) return;
  const ops = e.fila; e.fila = [];
  const { db } = ctx;
  try {
    db.transacao(() => {
      for (const o of ops) {
        if (o.op === 'nova') inserir(db, o, null);
        else if (o.op === 'mov') db.run('INSERT INTO arquivo_movimentos (guild, usuario, nome, tipo, em, entrou_em) VALUES (?, ?, ?, ?, ?, ?)', o.guild, o.usuario, o.nome, o.tipo, o.em, o.entrou);
        else if (o.op === 'canal') db.run('INSERT INTO arquivo_canais VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET nome = excluded.nome', o.guild, o.id, o.nome);
        else if (o.op === 'apagada') db.run('UPDATE arquivo_mensagens SET apagada_em = COALESCE(apagada_em, ?) WHERE guild = ? AND id = ?', o.em, o.guild, o.id);
        else {
          const v = db.get('SELECT * FROM arquivo_mensagens WHERE guild = ? AND id = ?', o.guild, o.id);
          if (!v) continue;
          if (v.conteudo !== o.conteudo) db.run('INSERT INTO arquivo_edicoes VALUES (?, ?, ?, ?, ?, ?)', o.guild, o.id, v.autor, v.criado_em, v.conteudo, o.em);
          db.run('UPDATE arquivo_mensagens SET conteudo = ?, extra = ?, anexos = ?, editado_em = CASE WHEN conteudo <> ? THEN ? ELSE editado_em END WHERE guild = ? AND id = ?', o.conteudo, o.extra, o.anexos, o.conteudo, o.em, o.guild, o.id);
        }
      }
    });
  } catch (err) {
    console.error('[arquivo] gravação:', err.message);
    if (ops.length + e.fila.length <= 5000) e.fila = ops.concat(e.fila); else console.error(`[arquivo] ${ops.length} registros perdidos.`);
  }
}
const inserir = (db, o, exp) => db.run(`INSERT INTO arquivo_mensagens (guild, id, canal, autor, autor_nome, conteudo, extra, anexos, resposta, criado_em, editado_em, exportacao) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO ${exp == null ? 'UPDATE SET exportacao = NULL' : 'NOTHING'}`,
  o.guild, o.id, o.canal, o.autor, o.autorNome, o.conteudo, o.extra, o.anexos, o.resposta, o.criado, o.editado, exp);
function enfileirar(ctx, op) {
  const { fila } = est(ctx);
  fila.push(op);
  if (fila.length === 200 || fila.length % 1000 === 0) descarregar(ctx);
}
function canalIgnorado(ctx, canal) {
  const guildId = canal.guildId ?? canal.guild?.id; const c = cfgDe(ctx, guildId);
  const ids = [canal.id, canal.parentId, canal.parent?.parentId].filter(Boolean);
  const fora = new Set(c.canaisIgnorados);
  if (c.ignorarStaff) { const g = ctx.cfg(guildId, 'geral'); for (const x of [g.categoriaStaff, g.canalLogs, g.canalAlertas, ctx.cfg(guildId, 'atendimento')?.canal]) if (x) fora.add(x); }
  return ids.some((x) => fora.has(x));
}
const pessoaFora = (ctx, guildId, autor) => cfgDe(ctx, guildId).pessoasIgnoradas.includes(autor?.id) || (autor?.bot && !cfgDe(ctx, guildId).guardarBots);
function dadosMsg(m, guildId) {
  const extra = [...(m.embeds ?? []).map((e) => [e.title, e.description, ...(e.fields ?? []).map((f) => `${f.name}: ${f.value}`)].filter(Boolean).join('\n')), ...[...(m.messageSnapshots?.values() ?? [])].map((s) => `(encaminhada) ${s.content ?? ''}`), ...[...(m.stickers?.values() ?? [])].map((s) => `[figurinha: ${s.name}]`)].filter(Boolean).join('\n');
  return {
    guild: guildId, id: m.id, canal: m.channelId ?? m.channel.id, autor: m.author?.id ?? '', autorNome: m.author?.tag ?? m.author?.username ?? '', conteudo: m.content ?? '', extra: cortar(extra, 8000),
    anexos: JSON.stringify([...(m.attachments?.values() ?? [])].map((a) => ({ nome: cortar(a.name ?? 'arquivo', 200), url: a.url, tipo: a.contentType ?? null, tamanho: a.size ?? 0 }))),
    resposta: m.reference?.messageId ?? null, criado: m.createdTimestamp, editado: m.editedTimestamp ?? null,
  };
}
function anotarCanal(ctx, canal) {
  const { nomes } = est(ctx); const guild = canal.guildId ?? canal.guild?.id; const k = `${guild}:${canal.id}:${canal.name}`;
  if (nomes.has(k)) return;
  if (nomes.size > 5000) nomes.clear();
  nomes.add(k);
  enfileirar(ctx, { op: 'canal', guild, id: canal.id, nome: canal.name ?? canal.id });
}
// Em pedaços, para uma limpeza grande não travar o bot.
async function apagarAosPoucos(ctx, tabela, onde, ...p) {
  let total = 0;
  ctx.db.exec('PRAGMA secure_delete = ON'); // zera o conteúdo no arquivo do banco, não só solta o espaço
  for (;;) {
    const n = Number(ctx.db.run(`DELETE FROM ${tabela} WHERE rowid IN (SELECT rowid FROM ${tabela} WHERE ${onde} LIMIT 2000)`, ...p).changes);
    total += n;
    if (n < 2000) return total;
    await respirar();
  }
}

// ---- exportação ----
const PARAR = { cancelada: Symbol('cancelada'), pausada: Symbol('pausada') };
const pegarExp = (ctx, id) => ctx.db.get('SELECT * FROM arquivo_exportacoes WHERE id = ?', id);
const mudarExp = (ctx, id, d) => ctx.db.run(`UPDATE arquivo_exportacoes SET ${Object.keys(d).map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...Object.values(d), id);
const trabalhoDe = (ctx, x) => path.join(pastaDe(ctx, x.guild), `em-andamento-${x.id}`);

// Arquivo de texto gravado aos poucos.
class Saida {
  constructor(arq) { this.arq = arq; this.buf = []; this.n = 0; this.bytes = 0; }
  async abrir() { this.fh = await fs.promises.open(this.arq, 'w', 0o600); return this; }
  async w(s) { this.buf.push(s); this.n += s.length; this.bytes += Buffer.byteLength(s); if (this.n > 65_536) await this.despejar(); }
  async despejar() { const s = this.buf.join(''); this.buf = []; this.n = 0; if (s) await this.fh.writeFile(s); }
  async fechar() { try { await this.despejar(); } finally { await this.fh.close(); } }
}
// Abre um arquivo novo ao passar do limite, para cada um caber numa parte enviada por DM.
class Rotativa {
  constructor(dir, nome, ext, cabecalho = '') { Object.assign(this, { dir, nome, ext, cabecalho, k: 0, linhas: 0 }); }
  async w(s) {
    if (this.s && this.s.bytes + Buffer.byteLength(s) > _interno.rotacao) { await this.s.fechar(); this.s = null; }
    if (!this.s) { this.k += 1; this.s = await new Saida(path.join(this.dir, `${this.nome}-${String(this.k).padStart(4, '0')}.${this.ext}`)).abrir(); if (this.cabecalho) await this.s.w(this.cabecalho); }
    this.linhas += 1;
    await this.s.w(s);
  }
  async fechar() { if (!this.s && !this.k && this.cabecalho) { this.k = 1; this.s = await new Saida(path.join(this.dir, `${this.nome}-0001.${this.ext}`)).abrir(); await this.s.w(this.cabecalho); } const { s } = this; this.s = null; await s?.fechar(); }
}

function* paginas(ctx, onde, params, limite = 500) {
  let em = -1; let id = '';
  for (;;) {
    const l = ctx.db.all(`SELECT * FROM arquivo_mensagens WHERE ${onde} AND (criado_em, id) > (?, ?) ORDER BY criado_em, id LIMIT ?`, ...params, em, id, limite);
    if (l.length) yield l;
    if (l.length < limite) return;
    ({ criado_em: em, id } = l.at(-1));
  }
}

const nomeImagem = (msgId, n, a) => {
  const ext = EXT[(a.tipo ?? '').split(';')[0].trim().toLowerCase()];
  if (!ext) return null;
  const base = path.basename(a.nome.replaceAll('\\', '/')).replace(/\.[^.]*$/, '').normalize('NFKD').replace(/[^\w-]+/g, '_').slice(0, 50) || 'imagem';
  return `imagens/${String(msgId).replace(/\D/g, '')}-${n}-${base}.${ext}`;
};
async function baixar(url, destino, teto) {
  if (!ehCdn(url)) throw new Error('host não permitido');
  const r = await _interno.fetch(url, { redirect: 'error', signal: AbortSignal.timeout(60_000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  if (!/^image\//i.test(r.headers.get('content-type') ?? '')) throw new Error('não é imagem');
  if (Number(r.headers.get('content-length') ?? 0) > teto) throw new Error('passa do limite');
  const parcial = `${destino}.parcial`; let n = 0;
  const fh = await fs.promises.open(parcial, 'w', 0o600);
  try { for await (const c of r.body) { n += c.length; if (n > teto) throw new Error('passa do limite'); await fh.writeFile(c); } } catch (e) { await fh.close(); await fs.promises.rm(parcial, { force: true }); throw e; }
  await fh.close();
  await fs.promises.rename(parcial, destino);
  return n;
}
const vencido = (ctx, url) => { try { const ex = new URL(url).searchParams.get('ex'); return ex ? parseInt(ex, 16) * 1000 < ctx.agora() + MIN : false; } catch { return true; } };

const ESTILO = 'body{font:15px/1.45 system-ui,sans-serif;max-width:900px;margin:2em auto;padding:0 1em;color:#222;background:#fff}a{color:#3b48c9}table{border-collapse:collapse;width:100%}td,th{text-align:left;padding:.35em .6em;border-bottom:1px solid #ddd}article{border-top:1px solid #e5e5e5;padding:.5em 0;overflow-wrap:anywhere}article p{margin:.2em 0;white-space:pre-wrap}.apagada{background:#fdecec}small{color:#666}img{max-width:420px;max-height:320px;display:block;margin:.4em 0}@media(prefers-color-scheme:dark){body{background:#1e1f22;color:#ddd}a{color:#9aa5ff}small{color:#aaa}td,th,article{border-color:#3a3b40}.apagada{background:#3d2224}}';
const topo = (titulo) => `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src *"><title>${escapar(titulo)}</title><style>${ESTILO}</style></head><body><h1>${escapar(titulo)}</h1>\n`;
const FIM = '</body></html>';
const dataLocal = (ms) => new Date(ms).toLocaleString('pt-BR');

function checar(ctx, ctl) {
  if (est(ctx).parando || ctx.client.isReady?.() === false) throw PARAR.pausada;
  if (ctl.cancelar) throw PARAR.cancelada;
}
function conferirDisco(ctx, precisa = 0) {
  const livre = _interno.espacoLivre(ctx.pasta);
  if (livre < precisa + FOLGA_DISCO) throw new Error(`Pouco espaço em disco na máquina do bot: ${tam(livre)} livres, preciso de ${tam(precisa + FOLGA_DISCO)}.`);
  return livre;
}
// DMs deste módulo não usam ctx.dm: o atendimento copia tudo que passa por lá para o fórum da staff.
async function dmDono(ctx, x, payload) { return (await ctx.client.users.fetch(x.autor)).send(payload); }
async function progresso(ctx, x, ctl, texto, forcar = false) {
  ctl.texto = texto;
  if (!forcar && ctx.agora() - (ctl.editado ?? 0) < 15_000) return;
  ctl.editado = ctx.agora();
  const payload = { content: `📦 Exportação #${x.id}: ${texto}`, components: [linha(botao(`aq:exp-parar:${x.id}`, 'Cancelar', ButtonStyle.Danger))] };
  try {
    if (!ctl.msg) ctl.msg = pegarExp(ctx, x.id).msg_progresso;
    if (ctl.msg) await (await (await ctx.client.users.fetch(x.autor)).createDM()).messages.edit(ctl.msg, payload);
    else if (!ctl.semDM) { ctl.msg = (await dmDono(ctx, x, payload)).id; mudarExp(ctx, x.id, { msg_progresso: ctl.msg }); }
  } catch { ctl.semDM = true; } // DM fechada: o /arquivo status mostra o andamento
}

async function listarCanais(ctx, guild, x, ctl) {
  const eu = guild.members.me; const lista = [];
  const le = (c) => c.permissionsFor(eu)?.has([P.ViewChannel, P.ReadMessageHistory]);
  const antes = x.fim ? flake(x.fim + 1) : null;
  const ativos = await guild.channels.fetchActiveThreads(false).then((r) => [...r.threads.values()]).catch(() => []);
  let semAcesso = 0;
  for (const c of guild.channels.cache.values()) {
    if (c.type === ChannelType.GuildCategory || c.isThread?.() || canalIgnorado(ctx, c)) continue;
    if (!le(c)) { semAcesso += 1; continue; }
    checar(ctx, ctl);
    if (c.isTextBased?.()) lista.push([c.id, c.name]);
    if (!c.threads) continue;
    for (const t of ativos) if (t.parentId === c.id) lista.push([t.id, `${c.name} › ${t.name}`]);
    const tipos = [['public', false]]; if (c.type === ChannelType.GuildText && c.permissionsFor(eu).has(P.ManageThreads)) tipos.push(['private', true]);
    for (const [type, fetchAll] of tipos) {
      let before;
      for (;;) {
        const r = await c.threads.fetchArchived({ type, fetchAll, limit: 100, ...(before ? { before } : {}) }, false).catch(() => null);
        if (!r) break;
        const l = [...r.threads.values()];
        for (const t of l) lista.push([t.id, `${c.name} › ${t.name}`]);
        const ult = l.at(-1)?.archiveTimestamp;
        if (!r.hasMore || !ult || ult === before) break;
        before = ult;
        checar(ctx, ctl);
      }
    }
  }
  ctx.db.transacao(() => {
    for (const [id, nome] of lista) {
      ctx.db.run('INSERT INTO arquivo_exp_canais VALUES (?, ?, ?, ?, 0) ON CONFLICT DO NOTHING', x.id, id, nome, antes);
      ctx.db.run('INSERT INTO arquivo_canais VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET nome = excluded.nome', x.guild, id, nome);
    }
    mudarExp(ctx, x.id, { fase: 'historico' });
  });
  if (semAcesso) avisar(ctx, x, `${semAcesso} canal(is) que o bot não pode ler ficaram de fora do histórico.`);
}
const avisar = (ctx, x, t) => { const a = JSON.parse(pegarExp(ctx, x.id).avisos); if (a.length < 50) mudarExp(ctx, x.id, { avisos: JSON.stringify([...a, t]) }); };

async function buscarHistorico(ctx, guild, x, ctl) {
  const { db } = ctx; const total = db.get('SELECT COUNT(*) AS n FROM arquivo_exp_canais WHERE exportacao = ?', x.id).n;
  for (;;) {
    checar(ctx, ctl);
    const c = db.get('SELECT * FROM arquivo_exp_canais WHERE exportacao = ? AND feito = 0 LIMIT 1', x.id);
    if (!c) break;
    conferirDisco(ctx);
    let antes = c.antes; let erro = null;
    try {
      const canal = guild.channels.cache.get(c.canal) ?? await guild.channels.fetch(c.canal, { cache: false });
      for (;;) {
        checar(ctx, ctl);
        const l = [...(await canal.messages.fetch({ limit: 100, cache: false, ...(antes ? { before: antes } : {}) })).values()];
        checar(ctx, ctl);
        if (l.length) antes = l.reduce((a, m) => (BigInt(m.id) < BigInt(a) ? m.id : a), l[0].id);
        // As mensagens e a posição são gravadas juntas: depois de uma queda, continua daqui.
        db.transacao(() => {
          for (const m of l) if (!m.system && m.createdTimestamp >= (x.inicio ?? 0) && !pessoaFora(ctx, x.guild, m.author)) inserir(db, dadosMsg(m, x.guild), x.id);
          db.run('UPDATE arquivo_exp_canais SET antes = ? WHERE exportacao = ? AND canal = ?', antes, x.id, c.canal);
          db.run('UPDATE arquivo_exportacoes SET lidas = lidas + ? WHERE id = ?', l.length, x.id);
        });
        const feitos = db.get('SELECT COUNT(*) AS n FROM arquivo_exp_canais WHERE exportacao = ? AND feito = 1', x.id).n;
        await progresso(ctx, x, ctl, `lendo o histórico, canal ${feitos + 1} de ${total}, ${pegarExp(ctx, x.id).lidas} mensagens lidas.`);
        if (l.length < 100 || l.some((m) => m.createdTimestamp < (x.inicio ?? 0))) break;
      }
    } catch (e) {
      if (typeof e === 'symbol') throw e;
      checar(ctx, ctl); // desligando ou sem conexão: pausa em vez de pular o canal
      erro = e;
    }
    if (erro) avisar(ctx, x, `Histórico incompleto em #${c.nome}: ${cortar(erro.message, 150)}`);
    db.run('UPDATE arquivo_exp_canais SET feito = 1 WHERE exportacao = ? AND canal = ?', x.id, c.canal);
  }
  mudarExp(ctx, x.id, { fase: 'gravar' });
}

const filtro = (x) => ['guild = ? AND criado_em BETWEEN ? AND ?', [x.guild, x.inicio ?? 0, x.fim ?? 8.64e15]];

async function baixarImagens(ctx, guild, x, ctl, dir) {
  await fs.promises.mkdir(path.join(dir, 'imagens'), { recursive: true });
  const limite = x.limite_mb * MB; let usado = 0; let ok = 0; let perdidas = 0; let cheias = 0; let vistas = 0;
  const [onde, params] = filtro(x);
  for (const pag of paginas(ctx, `${onde} AND anexos <> '[]'`, params, 200)) {
    for (const m of pag) {
      let frescos = null; const anexos = JSON.parse(m.anexos);
      for (const [n, a] of anexos.entries()) {
        const nome = nomeImagem(m.id, n, a);
        if (!nome) continue;
        checar(ctx, ctl);
        vistas += 1;
        if (vistas % 50 === 0) conferirDisco(ctx);
        const destino = path.join(dir, nome);
        const ja = fs.statSync(destino, { throwIfNoEntry: false });
        if (ja) { usado += ja.size; ok += 1; continue; } // retomada
        if (usado + a.tamanho > limite) { cheias += 1; continue; }
        try {
          let { url } = a;
          if (vencido(ctx, url)) { // o link do CDN dura cerca de um dia; a mensagem traz um novo
            if (m.apagada_em) throw new Error('link vencido');
            if (!frescos) { const c = guild.channels.cache.get(m.canal) ?? await guild.channels.fetch(m.canal, { cache: false }); frescos = [...(await c.messages.fetch({ message: m.id, cache: false, force: true })).attachments.values()]; }
            url = frescos[n]?.url;
          }
          usado += await baixar(url, destino, Math.max(0, limite - usado)); ok += 1;
        } catch (e) { if (['ENOSPC', 'EDQUOT', 'EACCES'].includes(e.code)) throw e; perdidas += 1; }
        await progresso(ctx, x, ctl, `baixando imagens, ${ok} salvas (${tam(usado)}).`);
      }
    }
  }
  if (perdidas) avisar(ctx, x, `${perdidas} imagem(ns) não puderam ser baixadas (apagadas ou com link vencido).`);
  if (cheias) avisar(ctx, x, `${cheias} imagem(ns) ficaram de fora pelo limite de ${x.limite_mb} MB.`);
  return ok;
}

async function gravarTudo(ctx, guild, x, ctl, dir, imagens) {
  const { db } = ctx; const dados = path.join(dir, 'dados'); const canais = path.join(dir, 'canais');
  for (const d of [dados, canais]) { await fs.promises.rm(d, { recursive: true, force: true }); await fs.promises.mkdir(d, { recursive: true }); }
  const [onde, params] = filtro(x); const abertas = [];
  const rot = (...a) => { const r = new Rotativa(dados, ...a); abertas.push(r); return r; };
  const nomeCanal = (id) => guild.channels.cache.get(id)?.name ?? db.get('SELECT nome FROM arquivo_canais WHERE guild = ? AND canal = ?', x.guild, id)?.nome ?? id;
  let pagina = null;
  try {
    // mensagens: JSONL com tudo e páginas HTML por canal
    const jsonl = rot('mensagens', 'jsonl'); const resumo = [];
    const lista = db.all(`SELECT canal, COUNT(*) AS n FROM arquivo_mensagens WHERE ${onde} GROUP BY canal`, ...params);
    const total = lista.reduce((a, c) => a + c.n, 0);
    for (const c of lista) {
      const id = c.canal.replace(/\D/g, ''); const nome = nomeCanal(c.canal); const arq = (k) => `${id}-p${String(k).padStart(4, '0')}.html`; const nPag = Math.ceil(c.n / POR_PAGINA); let k = 0;
      for (const lote of paginas(ctx, `${onde} AND canal = ?`, [...params, c.canal], POR_PAGINA)) {
        checar(ctx, ctl);
        k += 1;
        pagina = await new Saida(path.join(canais, arq(k))).abrir();
        const nav = `<p><a href="../index.html">Início</a>${k > 1 ? ` · <a href="${arq(k - 1)}">Anterior</a>` : ''}${k < nPag ? ` · <a href="${arq(k + 1)}">Próxima</a>` : ''} · página ${k} de ${Math.max(nPag, k)}</p>\n`;
        await pagina.w(`${topo(`#${nome}`)}${nav}`);
        for (const m of lote) {
          const anexos = JSON.parse(m.anexos).map((a, n) => { const f = imagens ? nomeImagem(m.id, n, a) : null; return { nome: a.nome, tipo: a.tipo, tamanho: a.tamanho, url: a.url, arquivo: f && fs.existsSync(path.join(dir, f)) ? f : null }; });
          const versoes = m.editado_em ? db.all('SELECT conteudo, em FROM arquivo_edicoes WHERE guild = ? AND mensagem = ? ORDER BY em', x.guild, m.id) : [];
          await jsonl.w(`${JSON.stringify({ id: m.id, canal_id: m.canal, canal: nome, autor_id: m.autor, autor: m.autor_nome, criado_em: iso(m.criado_em), editado_em: iso(m.editado_em) || null, apagada_em: iso(m.apagada_em) || null, responde_a: m.resposta, conteudo: m.conteudo, extra: m.extra || undefined, anexos, versoes_anteriores: versoes.map((v) => ({ conteudo: v.conteudo, ate: iso(v.em) })) })}\n`);
          await pagina.w(`<article id="m${m.id.replace(/\D/g, '')}"${m.apagada_em ? ' class="apagada"' : ''}><b>${escapar(m.autor_nome || m.autor)}</b> <small>${escapar(dataLocal(m.criado_em))} · ${escapar(m.autor)}${m.resposta ? ' · resposta' : ''}${m.editado_em ? ' · editada' : ''}${m.apagada_em ? ` · apagada em ${escapar(dataLocal(m.apagada_em))}` : ''}</small>${m.conteudo ? `<p>${escapar(m.conteudo)}</p>` : ''}${m.extra ? `<p><small>${escapar(m.extra)}</small></p>` : ''}${versoes.map((v) => `<p><small>Antes: ${escapar(v.conteudo)}</small></p>`).join('')}${anexos.map((a) => (a.arquivo ? `<a href="../${a.arquivo}"><img src="../${a.arquivo}" alt="${escapar(a.nome)}" loading="lazy"></a>` : `<p><small>Anexo não salvo: ${escapar(a.nome)} (${tam(a.tamanho)})</small></p>`)).join('')}</article>\n`);
        }
        await pagina.w(nav + FIM); await pagina.fechar(); pagina = null;
        await progresso(ctx, x, ctl, `gravando mensagens, ${jsonl.linhas} de ${total}.`);
        await respirar();
      }
      resumo.push({ nome, n: jsonl.linhas - resumo.reduce((a, r) => a + r.n, 0), href: `canais/${arq(1)}` });
      if (resumo.length % 20 === 0) conferirDisco(ctx);
    }
    // membros atuais, de mil em mil e sem guardar em cache
    const membros = rot('membros', 'csv', `\ufeff${linhaCsv(['id', 'nome', 'apelido', 'bot', 'conta_criada', 'entrou_em', 'cargos'])}`);
    try {
      for (let after = '0'; ;) {
        checar(ctx, ctl);
        const l = [...(await guild.members.list({ limit: 1000, after, cache: false })).values()];
        for (const m of l) await membros.w(linhaCsv([m.id, m.user.tag, m.nickname, m.user.bot ? 'sim' : 'não', iso(m.user.createdTimestamp), iso(m.joinedTimestamp), [...m.roles.cache.values()].filter((r) => r.id !== guild.id).map((r) => r.name).join(', ')]));
        if (l.length < 1000) break;
        after = l.reduce((a, m) => (BigInt(m.id) > BigInt(a) ? m.id : a), '0');
      }
    } catch (e) { if (typeof e === 'symbol') throw e; checar(ctx, ctl); avisar(ctx, x, `Lista de membros incompleta: ${cortar(e.message, 150)}`); }
    const cc = rot('canais', 'csv', `\ufeff${linhaCsv(['id', 'nome', 'tipo', 'categoria', 'topico'])}`);
    for (const c of guild.channels.cache.values()) if (!c.isThread?.()) await cc.w(linhaCsv([c.id, c.name, ChannelType[c.type] ?? c.type, c.parent?.name, c.topic]));
    const cg = rot('cargos', 'csv', `\ufeff${linhaCsv(['id', 'nome', 'posicao', 'permissoes'])}`);
    for (const r of guild.roles.cache.values()) await cg.w(linhaCsv([r.id, r.name, r.position, r.permissions?.toArray().join(', ')]));
    // tabelas do banco, em páginas pelo rowid
    const tabela = async (r, nome, campoData, fn) => {
      for (let ult = 0; ;) {
        checar(ctx, ctl);
        const l = db.all(`SELECT rowid AS _r, * FROM ${nome} WHERE guild = ? AND rowid > ? ORDER BY rowid LIMIT 500`, x.guild, ult);
        for (const v of l) if (v[campoData] >= (x.inicio ?? 0) && v[campoData] <= (x.fim ?? Infinity)) await fn(r, v);
        if (l.length < 500) return;
        ult = l.at(-1)._r;
        await respirar();
      }
    };
    const mov = rot('entradas-e-saidas', 'csv', `\ufeff${linhaCsv(['quando', 'tipo', 'usuario_id', 'nome', 'tinha_entrado_em'])}`);
    await tabela(mov, 'arquivo_movimentos', 'em', (r, v) => r.w(linhaCsv([iso(v.em), v.tipo, v.usuario, v.nome, iso(v.entrou_em)])));
    const casos = rot('casos', 'csv', `\ufeff${linhaCsv(['numero', 'quando', 'tipo', 'usuario_id', 'autor_id', 'motivo', 'origem', 'expira_em', 'anulado'])}`);
    pagina = await new Saida(path.join(dir, 'casos.html')).abrir();
    await pagina.w(`${topo('Casos de moderação')}<p><a href="index.html">Início</a></p><table><tr><th>#</th><th>Quando</th><th>Tipo</th><th>Usuário</th><th>Por</th><th>Motivo</th></tr>\n`);
    await tabela(casos, 'casos', 'criado_em', async (r, v) => {
      await r.w(linhaCsv([v.numero, iso(v.criado_em), v.tipo, v.usuario, v.autor, v.motivo, v.origem, iso(v.expira_em), v.anulado ? 'sim' : 'não']));
      await pagina.w(`<tr><td>${v.numero}</td><td>${escapar(dataLocal(v.criado_em))}</td><td>${escapar(ctx.NOME_TIPO[v.tipo] ?? v.tipo)}</td><td>${escapar(v.usuario)}</td><td>${escapar(v.autor)}</td><td>${escapar(v.motivo)}</td></tr>\n`);
    });
    await pagina.w(`</table>${FIM}`); await pagina.fechar(); pagina = null;
    for (const r of abertas) await r.fechar();

    const avisos = JSON.parse(pegarExp(ctx, x.id).avisos);
    pagina = await new Saida(path.join(dir, 'index.html')).abrir();
    await pagina.w(`${topo(guild.name)}<p>Exportado em ${escapar(dataLocal(ctx.agora()))}. Período: ${x.inicio ? escapar(dataLocal(x.inicio)) : 'desde o começo'} até ${escapar(dataLocal(x.fim ?? ctx.agora()))}.</p>\n<p>${jsonl.linhas} mensagens, ${membros.linhas} membros, ${mov.linhas} entradas e saídas, <a href="casos.html">${casos.linhas} casos</a>, ${imagens} imagens. As tabelas estão na pasta <b>dados</b>.</p>\n`);
    if (avisos.length) await pagina.w(`<h2>Avisos</h2><ul>${avisos.map((a) => `<li>${escapar(a)}</li>`).join('')}</ul>\n`);
    await pagina.w('<h2>Canais</h2><table><tr><th>Canal</th><th>Mensagens</th></tr>\n');
    for (const r of resumo.sort((a, b) => a.nome.localeCompare(b.nome))) await pagina.w(`<tr><td><a href="${r.href}">#${escapar(r.nome)}</a></td><td>${r.n}</td></tr>\n`);
    await pagina.w(`</table>${FIM}`); await pagina.fechar(); pagina = null;
    return { mensagens: jsonl.linhas, membros: membros.linhas, casos: casos.linhas, imagens };
  } finally { await pagina?.fechar().catch(() => {}); for (const r of abertas) await r.fechar().catch(() => {}); }
}

async function* arquivosDe(dir, rel = '') {
  for await (const d of await fs.promises.opendir(path.join(dir, rel))) {
    const r = rel ? `${rel}/${d.name}` : d.name;
    if (d.isDirectory()) yield* arquivosDe(dir, r); else if (!d.name.endsWith('.parcial')) yield r;
  }
}
const adicionar = (zip, dir, nome) => zip.adicionar(nome, path.join(dir, nome), { comprimir: !nome.startsWith('imagens/') });
async function compactar(ctx, ctl, dir, destino) {
  let bytes = 0;
  for await (const f of arquivosDe(dir)) bytes += (await fs.promises.stat(path.join(dir, f))).size;
  conferirDisco(ctx, bytes);
  const zip = await criarZip(`${destino}.parcial`);
  try { for await (const f of arquivosDe(dir)) { checar(ctx, ctl); await adicionar(zip, dir, f); } await zip.fechar(); } catch (e) { await zip.abortar(); await fs.promises.rm(`${destino}.parcial`, { force: true }); throw e; }
  await fs.promises.rename(`${destino}.parcial`, destino);
  return zip;
}
// Cada parte é um ZIP completo; extraindo todas na mesma pasta, o site volta inteiro. Devolve null se não couber.
async function dividir(ctx, ctl, dir, destino, entradas) {
  const custo = (e) => e.comprimido + 2 * Buffer.byteLength(e.nome) + 80; const grupos = []; let soma = Infinity;
  for (const e of entradas) {
    if (custo(e) + 100 > _interno.teto) return null;
    if (soma + custo(e) + 100 > _interno.teto) { grupos.push([]); soma = 0; }
    grupos.at(-1).push(e.nome); soma += custo(e);
    if (grupos.length > _interno.maxPartes) return null;
  }
  const partes = [];
  try {
    for (const [n, g] of grupos.entries()) {
      const arq = destino.replace(/\.zip$/, `-parte${n + 1}de${grupos.length}.zip`); partes.push(arq);
      const zip = await criarZip(arq);
      try { for (const nome of g) { checar(ctx, ctl); await adicionar(zip, dir, nome); } await zip.fechar(); } catch (e) { await zip.abortar(); throw e; }
    }
    return partes;
  } catch (e) { for (const p of partes) await fs.promises.rm(p, { force: true }); throw e; }
}

async function limparExp(ctx, x) {
  await fs.promises.rm(trabalhoDe(ctx, x), { recursive: true, force: true });
  ctx.db.run('DELETE FROM arquivo_exp_canais WHERE exportacao = ?', x.id);
  await apagarAosPoucos(ctx, 'arquivo_mensagens', 'exportacao = ?', x.id); // o histórico serviu só para esta exportação
}
async function rodar(ctx, id) {
  const { ativas } = est(ctx);
  if (ativas.has(id)) return;
  let x = pegarExp(ctx, id); const guild = x && ctx.client.guilds.cache.get(x.guild);
  if (x?.estado !== 'rodando' || !guild || guild.available === false) return;
  const ctl = { cancelar: false, texto: 'começando' }; ativas.set(id, ctl);
  try {
    if (guild.ownerId !== x.autor) throw new Error('O servidor mudou de dono.');
    descarregar(ctx);
    const dir = trabalhoDe(ctx, x);
    await fs.promises.mkdir(dir, { recursive: true, mode: 0o700 });
    conferirDisco(ctx);
    if (x.historico && x.fase === 'listar') { await progresso(ctx, x, ctl, 'listando canais e tópicos.', true); await listarCanais(ctx, guild, x, ctl); }
    x = pegarExp(ctx, id);
    if (x.historico && x.fase === 'historico') await buscarHistorico(ctx, guild, x, ctl);
    const imagens = x.imagens ? await baixarImagens(ctx, guild, x, ctl, dir) : 0;
    const r = await gravarTudo(ctx, guild, x, ctl, dir, imagens);
    await progresso(ctx, x, ctl, 'compactando.', true);
    const carimbo = iso(ctx.agora()).slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
    const destino = path.join(pastaDe(ctx, x.guild), `servidor-${x.guild}-${carimbo}-${x.id}.zip`);
    const zip = await compactar(ctx, ctl, dir, destino);
    const partes = zip.tamanho() <= _interno.teto ? [destino] : await dividir(ctx, ctl, dir, destino, zip.entradas);
    const resumo = `${r.mensagens} mensagens, ${r.membros} membros, ${r.casos} casos, ${r.imagens} imagens (${tam(zip.tamanho())}).`;
    let enviado = false;
    if (partes && guild.ownerId === x.autor) {
      try {
        for (const [n, p] of partes.entries()) await dmDono(ctx, x, { content: n ? undefined : `📦 Exportação de **${guild.name}** pronta: ${resumo}\n${partes.length > 1 ? `São ${partes.length} partes: extraia todas na mesma pasta e abra o index.html.` : 'Extraia tudo e abra o index.html.'} O arquivo tem dados dos membros; guarde em lugar seguro.`, files: [{ attachment: p, name: path.basename(p) }] });
        enviado = true;
      } catch (e) { console.error('[arquivo] envio por DM:', e.message); }
    }
    for (const p of partes ?? []) if (p !== destino) await fs.promises.rm(p, { force: true });
    const texto = `${resumo} ${enviado ? 'Enviada na sua DM. ' : partes ? 'Não consegui enviar por DM. ' : 'Grande demais para enviar por DM. '}Cópia na máquina do bot: \`${path.resolve(destino)}\`${ctx.prazoExportacao?.(x.guild, enviado) ?? ''}`;
    mudarExp(ctx, id, { estado: 'pronta', resultado: texto, terminado_em: ctx.agora() });
    await limparExp(ctx, x);
    await encerrar(ctx, x, `✅ ${texto}`);
  } catch (e) {
    if (e === PARAR.pausada || est(ctx).parando) return; // segue "rodando" no banco e continua depois
    const cancelada = e === PARAR.cancelada;
    if (!cancelada) console.error(`[${guild.name}] exportação:`, e);
    mudarExp(ctx, id, { estado: cancelada ? 'cancelada' : 'erro', resultado: cancelada ? 'Cancelada.' : e.message, terminado_em: ctx.agora() });
    await limparExp(ctx, x).catch((err) => console.error('[arquivo] limpeza:', err.message));
    await encerrar(ctx, x, cancelada ? 'cancelada.' : `⚠️ falhou: ${e.message}`);
  } finally { ativas.delete(id); }
}
async function encerrar(ctx, x, texto) {
  const content = cortar(`📦 Exportação #${x.id}: ${texto}`, 1900); const msg = pegarExp(ctx, x.id)?.msg_progresso;
  try { if (msg) await (await (await ctx.client.users.fetch(x.autor)).createDM()).messages.edit(msg, { content, components: [] }); } catch { /* o /arquivo status mostra */ }
}
const iniciar = (ctx, id) => rodar(ctx, id).catch((e) => console.error('[arquivo] exportação:', e));
const retomar = (ctx) => { for (const { id } of ctx.db.all("SELECT id FROM arquivo_exportacoes WHERE estado = 'rodando'")) iniciar(ctx, id); };
async function cancelarExp(ctx, id) {
  const x = pegarExp(ctx, id); const ctl = est(ctx).ativas.get(id);
  if (x?.estado !== 'rodando') return 'Essa exportação já terminou.';
  if (ctl) { ctl.cancelar = true; return 'Cancelando…'; }
  mudarExp(ctx, id, { estado: 'cancelada', resultado: 'Cancelada.', terminado_em: ctx.agora() });
  await limparExp(ctx, x);
  return 'Exportação cancelada.';
}

// ---- telas ----
function lerData(txt, fimDoDia) {
  if (!txt) return null;
  const m = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s*$/.exec(txt); const d = m && new Date(+m[3], m[2] - 1, +m[1]);
  if (!d || d.getMonth() !== m[2] - 1 || d.getDate() !== +m[1]) throw new Error('Data inválida. Use dd/mm/aaaa.');
  return fimDoDia ? new Date(+m[3], m[2] - 1, +m[1] + 1).getTime() - 1 : d.getTime();
}
const prazo = (c) => (c.retencaoDias ? `por ${c.retencaoDias} dias` : 'por tempo indeterminado');
const textoAviso = (ctx, guild) => `📢 **Aviso de privacidade**\nAs mensagens enviadas neste servidor, com edições e exclusões, e os registros de entrada e saída passam a ser guardados pelo bot ${prazo(cfgDe(ctx, guild.id))}, para segurança e cópia de emergência. Só o dono do servidor tem acesso. Para pedir a exclusão dos seus dados, fale com <@${guild.ownerId}>.`;
const contar = (ctx, g) => ctx.db.get('SELECT COUNT(*) AS n, MIN(criado_em) AS ini FROM arquivo_mensagens WHERE guild = ? AND exportacao IS NULL', g);

async function executar(i, ctx) {
  const sub = i.options.getSubcommand(); const g = i.guildId; const c = cfgDe(ctx, g); const { db } = ctx;
  if (sub === 'ligar') {
    if (c.ativo) return i.editReply('O arquivo já está ligado. Veja `/arquivo status`.');
    return i.editReply({
      embeds: [ctx.embed('Ligar o arquivo do servidor?', [
        `A partir de agora o bot guarda, ${prazo(c)}, na máquina em que roda:`, '• mensagens novas, com autor, edições, exclusões e nomes dos anexos', '• entradas e saídas de membros', '',
        '**Você precisa avisar os membros.** Mensagens são dados pessoais (LGPD). O servidor deve informar que elas são guardadas, para quê e por quanto tempo, e apagar os dados de quem pedir (`/arquivo apagar-dados`).', '',
        `Os canais privados da staff ${c.ignorarStaff ? 'ficam de fora' : 'também entram'}. DMs não entram. Só você acessa. Ajuste em \`/arquivo configurar\`.`,
      ].join('\n'), 'aviso')],
      components: [linha(botao('aq:ligar-aviso', 'Ligar e publicar aviso', ButtonStyle.Success), botao('aq:ligar', 'Ligar (eu mesmo aviso)'), botao('aq:nao', 'Cancelar'))],
    });
  }
  if (sub === 'desligar') { descarregar(ctx); ctx.salvarCfg(g, 'arquivo', { ativo: false }); return i.editReply('Arquivo desligado. O que já foi guardado continua no banco até vencer o prazo ou você usar `/arquivo apagar-dados`.'); }
  if (sub === 'configurar') {
    const m = {}; const o = i.options;
    if (o.getInteger('guardar_por_dias') != null) m.retencaoDias = o.getInteger('guardar_por_dias');
    if (o.getInteger('limite_imagens_mb') != null) m.limiteImagensMb = o.getInteger('limite_imagens_mb');
    if (o.getBoolean('ignorar_staff') != null) m.ignorarStaff = o.getBoolean('ignorar_staff');
    if (o.getBoolean('guardar_bots') != null) m.guardarBots = o.getBoolean('guardar_bots');
    const canal = o.getChannel('alternar_canal');
    if (canal) m.canaisIgnorados = c.canaisIgnorados.includes(canal.id) ? c.canaisIgnorados.filter((x) => x !== canal.id) : [...c.canaisIgnorados, canal.id];
    const pessoa = o.getUser('alternar_pessoa');
    if (pessoa) m.pessoasIgnoradas = c.pessoasIgnoradas.includes(pessoa.id) ? c.pessoasIgnoradas.filter((x) => x !== pessoa.id) : [...c.pessoasIgnoradas, pessoa.id];
    const n = Object.keys(m).length ? ctx.salvarCfg(g, 'arquivo', m) : c;
    return i.editReply({ embeds: [ctx.embed('Arquivo · configuração', [`**Guardar:** ${prazo(n)}`, `**Canais da staff:** ${n.ignorarStaff ? 'ignorados' : 'guardados'}`, `**Mensagens de bots:** ${n.guardarBots ? 'guardadas' : 'ignoradas'}`, `**Limite de imagens na exportação:** ${n.limiteImagensMb} MB`, `**Canais ignorados:** ${cortar(n.canaisIgnorados.map((x) => `<#${x}>`).join(' '), 1200) || 'nenhum'}`, `**Pessoas ignoradas:** ${cortar(n.pessoasIgnoradas.map((x) => `<@${x}>`).join(' '), 1200) || 'nenhuma'}`].join('\n'))] });
  }
  if (sub === 'status') {
    descarregar(ctx);
    const m = contar(ctx, g); const mv = db.get('SELECT COUNT(*) AS n FROM arquivo_movimentos WHERE guild = ?', g).n;
    const exp = db.all("SELECT * FROM arquivo_exportacoes WHERE guild = ? AND estado <> 'pendente' ORDER BY id DESC LIMIT 3", g); const rodando = exp.find((x) => x.estado === 'rodando');
    const banco = db.get('PRAGMA page_count').page_count * db.get('PRAGMA page_size').page_size;
    return i.editReply({
      embeds: [ctx.embed(`Arquivo · ${c.ativo ? 'ligado' : 'desligado'}`, [`**Guardado:** ${m.n} mensagens${m.ini ? ` desde ${quando(m.ini, 'd')}` : ''}, ${mv} entradas e saídas`, `**Prazo:** ${prazo(c)}`, `**Banco do bot:** ${tam(banco)} · **disco livre:** ${tam(_interno.espacoLivre(ctx.pasta))}`, ...(exp.length ? ['', '**Exportações**', ...exp.map((x) => `#${x.id} ${quando(x.criado_em, 'd')}: ${x.estado === 'rodando' ? est(ctx).ativas.get(x.id)?.texto ?? 'esperando para continuar' : cortar(x.resultado, 600)}`)] : [])].join('\n'))],
      components: rodando ? [linha(botao(`aq:exp-parar:${rodando.id}`, 'Cancelar exportação', ButtonStyle.Danger))] : [],
    });
  }
  if (sub === 'apagar-dados') {
    const u = i.options.getUser('usuario');
    return i.editReply({
      embeds: [ctx.embed('Apagar dados guardados?', u ? `Apaga do arquivo todas as mensagens, versões editadas, entradas e saídas de <@${u.id}> e para de guardar as próximas.\n\nExportações já feitas não mudam. Casos de moderação e conversas do atendimento também não.\n\n**Não dá para desfazer.**` : 'Apaga **tudo** que o arquivo guardou deste servidor e os ZIPs de exportação que estão na máquina do bot. Casos de moderação e conversas do atendimento ficam.\n\n**Não dá para desfazer.**', 'grave')],
      components: [linha(botao(`aq:apagar:${u?.id ?? 'tudo'}`, u ? 'Apagar os dados dessa pessoa' : 'Apagar tudo', ButtonStyle.Danger), botao('aq:nao', 'Cancelar'))],
    });
  }
  // exportar
  if (db.get("SELECT 1 AS x FROM arquivo_exportacoes WHERE guild = ? AND estado = 'rodando'", g)) throw new Error('Já há uma exportação em andamento. Veja `/arquivo status`.');
  const inicio = lerData(i.options.getString('inicio'), false); const fim = lerData(i.options.getString('fim'), true);
  if (inicio && fim && inicio > fim) throw new Error('O início vem depois do fim.');
  const historico = i.options.getBoolean('historico') ?? false; const imagens = i.options.getBoolean('imagens') ?? false;
  descarregar(ctx);
  const livre = conferirDisco(ctx, imagens ? 2 * c.limiteImagensMb * MB : 0);
  const n = db.get('SELECT COUNT(*) AS n FROM arquivo_mensagens WHERE guild = ? AND criado_em BETWEEN ? AND ?', g, inicio ?? 0, fim ?? 8.64e15).n;
  db.run("DELETE FROM arquivo_exportacoes WHERE guild = ? AND estado = 'pendente'", g);
  const id = Number(db.run("INSERT INTO arquivo_exportacoes (guild, autor, estado, fase, inicio, fim, historico, imagens, limite_mb, criado_em) VALUES (?, ?, 'pendente', ?, ?, ?, ?, ?, ?, ?)", g, i.user.id, historico ? 'listar' : 'gravar', inicio, fim, historico ? 1 : 0, imagens ? 1 : 0, c.limiteImagensMb, ctx.agora()).lastInsertRowid);
  return i.editReply({
    embeds: [ctx.embed('Exportar o servidor?', [
      `**Período:** ${inicio ? quando(inicio, 'd') : 'desde o começo'} até ${fim ? quando(fim, 'd') : 'agora'}`, `**Mensagens já guardadas nesse período:** ${n}`,
      `**Histórico anterior:** ${historico ? 'sim. O bot lê canal por canal, 100 mensagens por vez; em servidor grande leva horas. Continua sozinho se o bot reiniciar.' : 'não'}`,
      `**Imagens:** ${imagens ? `sim, até ${c.limiteImagensMb} MB` : 'não'}`, `**Disco livre:** ${tam(livre)}`, '',
      'Também entram membros, canais, cargos, casos, entradas e saídas.', c.ignorarStaff ? 'Canais privados da staff ficam de fora (mude em `/arquivo configurar`).' : 'Canais da staff incluídos.',
      ...(!n && !historico ? ['', '⚠️ Não há mensagens guardadas nesse período. Use a opção `historico` para buscar as antigas.'] : []),
      '', 'O ZIP vai para a sua DM se couber em até 10 partes de 9 MB. Senão, fica na máquina do bot.',
    ].join('\n'), 'aviso')],
    components: [linha(botao(`aq:exp-ok:${id}`, 'Exportar', ButtonStyle.Success), botao('aq:nao', 'Cancelar'))],
  });
}

module.exports = {
  nome: 'arquivo', titulo: 'Arquivo do servidor', prefixo: 'aq', aceitaDM: true,
  descricao: 'Guarda mensagens, entradas e saídas e exporta tudo num ZIP. Só o dono usa.',
  padrao: { ativo: false, ignorarStaff: true, canaisIgnorados: [], pessoasIgnoradas: [], guardarBots: true, retencaoDias: 365, limiteImagensMb: 500 },
  esquema: `
CREATE TABLE IF NOT EXISTS arquivo_mensagens (guild TEXT, id TEXT, canal TEXT, autor TEXT, autor_nome TEXT, conteudo TEXT, extra TEXT, anexos TEXT, resposta TEXT, criado_em INTEGER, editado_em INTEGER, apagada_em INTEGER, exportacao INTEGER, PRIMARY KEY (guild, id));
CREATE INDEX IF NOT EXISTS arquivo_mensagens_data ON arquivo_mensagens (guild, criado_em, id);
CREATE INDEX IF NOT EXISTS arquivo_mensagens_canal ON arquivo_mensagens (guild, canal, criado_em, id);
CREATE INDEX IF NOT EXISTS arquivo_mensagens_autor ON arquivo_mensagens (guild, autor);
CREATE INDEX IF NOT EXISTS arquivo_mensagens_exp ON arquivo_mensagens (exportacao) WHERE exportacao IS NOT NULL;
CREATE TABLE IF NOT EXISTS arquivo_edicoes (guild TEXT, mensagem TEXT, autor TEXT, criado_em INTEGER, conteudo TEXT, em INTEGER);
CREATE INDEX IF NOT EXISTS arquivo_edicoes_msg ON arquivo_edicoes (guild, mensagem);
CREATE TABLE IF NOT EXISTS arquivo_movimentos (guild TEXT, usuario TEXT, nome TEXT, tipo TEXT, em INTEGER, entrou_em INTEGER);
CREATE INDEX IF NOT EXISTS arquivo_movimentos_guild ON arquivo_movimentos (guild, usuario);
CREATE TABLE IF NOT EXISTS arquivo_canais (guild TEXT, canal TEXT, nome TEXT, PRIMARY KEY (guild, canal));
CREATE TABLE IF NOT EXISTS arquivo_exportacoes (id INTEGER PRIMARY KEY, guild TEXT, autor TEXT, estado TEXT, fase TEXT, inicio INTEGER, fim INTEGER, historico INTEGER, imagens INTEGER, limite_mb INTEGER, lidas INTEGER DEFAULT 0, avisos TEXT DEFAULT '[]', resultado TEXT, msg_progresso TEXT, criado_em INTEGER, terminado_em INTEGER);
CREATE TABLE IF NOT EXISTS arquivo_exp_canais (exportacao INTEGER, canal TEXT, nome TEXT, antes TEXT, feito INTEGER, PRIMARY KEY (exportacao, canal));`,
  comandos: [{
    permissao: 'dono', executar,
    dados: new SlashCommandBuilder().setName('arquivo').setDescription('Dono: guarda e exporta mensagens, membros e registros do servidor')
      .addSubcommand((s) => s.setName('ligar').setDescription('Começa a guardar mensagens, entradas e saídas'))
      .addSubcommand((s) => s.setName('desligar').setDescription('Para de guardar (não apaga o que já existe)'))
      .addSubcommand((s) => s.setName('status').setDescription('O que está guardado e as exportações'))
      .addSubcommand((s) => s.setName('configurar').setDescription('Prazo, canais e pessoas ignorados, limite de imagens')
        .addIntegerOption((o) => o.setName('guardar_por_dias').setDescription('0 guarda para sempre').setMinValue(0).setMaxValue(3650))
        .addChannelOption((o) => o.setName('alternar_canal').setDescription('Passa a ignorar, ou volta a guardar, um canal ou categoria'))
        .addUserOption((o) => o.setName('alternar_pessoa').setDescription('Passa a ignorar, ou volta a guardar, uma pessoa'))
        .addBooleanOption((o) => o.setName('ignorar_staff').setDescription('Deixa de fora os canais privados da staff'))
        .addBooleanOption((o) => o.setName('guardar_bots').setDescription('Guarda mensagens de bots'))
        .addIntegerOption((o) => o.setName('limite_imagens_mb').setDescription('Total de imagens por exportação').setMinValue(1).setMaxValue(3000)))
      .addSubcommand((s) => s.setName('exportar').setDescription('Gera um ZIP com tudo')
        .addStringOption((o) => o.setName('inicio').setDescription('A partir de (dd/mm/aaaa)')).addStringOption((o) => o.setName('fim').setDescription('Até (dd/mm/aaaa)'))
        .addBooleanOption((o) => o.setName('historico').setDescription('Busca também as mensagens de antes do bot (demora)')).addBooleanOption((o) => o.setName('imagens').setDescription('Baixa as imagens')))
      .addSubcommand((s) => s.setName('apagar-dados').setDescription('Apaga o que foi guardado').addUserOption((o) => o.setName('usuario').setDescription('Só desta pessoa. Vazio: tudo'))),
  }],
  async componente(i, ctx) {
    const [, acao, arg] = i.customId.split(':'); const { db } = ctx;
    if (acao === 'exp-parar') { // também aparece na DM do dono
      const x = pegarExp(ctx, Number(arg));
      if (!x || ctx.client.guilds.cache.get(x.guild)?.ownerId !== i.user.id) return i.reply({ content: 'Só o dono do servidor pode cancelar.', flags: 64 });
      return i.reply({ content: await cancelarExp(ctx, x.id), flags: 64 });
    }
    if (!i.inCachedGuild()) return;
    if (i.user.id !== i.guild.ownerId) return i.reply({ content: 'Só o dono do servidor pode usar isso.', flags: 64 });
    const g = i.guildId; const pronto = (content) => ({ content, embeds: [], components: [] });
    if (acao === 'nao') return i.update(pronto('Cancelado. Nada mudou.'));
    if (acao === 'ligar') { ctx.salvarCfg(g, 'arquivo', { ativo: true }); return i.update(pronto('✅ Arquivo ligado. Não esqueça de avisar os membros. Sugestão de texto:\n\n' + textoAviso(ctx, i.guild))); }
    if (acao === 'ligar-aviso') return i.update({ content: `Escolha onde publicar. O texto será:\n\n${textoAviso(ctx, i.guild)}`, embeds: [], allowedMentions: { parse: [] }, components: [linha(new ChannelSelectMenuBuilder().setCustomId('aq:aviso-canal').setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setPlaceholder('Canal do aviso')), linha(botao('aq:nao', 'Cancelar'))] });
    if (acao === 'aviso-canal') {
      await i.deferUpdate();
      const canal = i.guild.channels.cache.get(i.values[0]);
      try { await canal.send({ content: textoAviso(ctx, i.guild), allowedMentions: { parse: [] } }); } catch (e) { return i.editReply({ content: `⚠️ Não consegui publicar em <#${i.values[0]}> (${e.message}). O arquivo continua desligado; escolha outro canal.` }); }
      ctx.salvarCfg(g, 'arquivo', { ativo: true });
      return i.editReply(pronto(`✅ Aviso publicado em ${canal} e arquivo ligado.`));
    }
    if (acao === 'exp-ok') {
      const x = pegarExp(ctx, Number(arg));
      if (x?.guild !== g || x.estado !== 'pendente') return i.update(pronto('Esse pedido não vale mais. Use `/arquivo exportar` de novo.'));
      if (db.get("SELECT 1 AS x FROM arquivo_exportacoes WHERE guild = ? AND estado = 'rodando'", g)) return i.update(pronto('Já há uma exportação em andamento.'));
      mudarExp(ctx, x.id, { estado: 'rodando', fim: Math.min(x.fim ?? Infinity, ctx.agora()) }); // fim fixo: mensagens novas não mudam a contagem no meio
      await i.update(pronto(`📦 Exportação #${x.id} começou. Acompanhe na sua DM ou em \`/arquivo status\`.`));
      iniciar(ctx, x.id);
      return;
    }
    if (acao === 'apagar') {
      if (db.get("SELECT 1 AS x FROM arquivo_exportacoes WHERE guild = ? AND estado = 'rodando'", g)) return i.update(pronto('Cancele a exportação em andamento antes de apagar.'));
      await i.update(pronto('Apagando…'));
      descarregar(ctx);
      if (arg === 'tudo') {
        const n = await apagarAosPoucos(ctx, 'arquivo_mensagens', 'guild = ?', g);
        for (const t of ['arquivo_edicoes', 'arquivo_movimentos', 'arquivo_canais', 'arquivo_exportacoes']) await apagarAosPoucos(ctx, t, 'guild = ?', g);
        est(ctx).nomes.clear();
        await fs.promises.rm(pastaDe(ctx, g), { recursive: true, force: true });
        return i.editReply(`✅ Apagado: ${n} mensagens e todo o resto do arquivo.${cfgDe(ctx, g).ativo ? ' O arquivo continua ligado e segue guardando as próximas; use `/arquivo desligar` para parar.' : ''}`);
      }
      const c = cfgDe(ctx, g);
      if (!c.pessoasIgnoradas.includes(arg)) ctx.salvarCfg(g, 'arquivo', { pessoasIgnoradas: [...c.pessoasIgnoradas, arg] });
      const n = await apagarAosPoucos(ctx, 'arquivo_mensagens', 'guild = ? AND autor = ?', g, arg);
      await apagarAosPoucos(ctx, 'arquivo_edicoes', 'guild = ? AND autor = ?', g, arg);
      await apagarAosPoucos(ctx, 'arquivo_movimentos', 'guild = ? AND usuario = ?', g, arg);
      return i.editReply(`✅ Apagado: ${n} mensagens de <@${arg}>. As próximas não serão guardadas.`);
    }
  },
  eventos: {
    messageCreate(ctx, m) {
      if (!m.guildId || m.system || !cfgDe(ctx, m.guildId).ativo || !m.channel || canalIgnorado(ctx, m.channel) || pessoaFora(ctx, m.guildId, m.author)) return;
      anotarCanal(ctx, m.channel);
      enfileirar(ctx, { op: 'nova', ...dadosMsg(m, m.guildId) });
    },
    messageUpdate(ctx, _antes, m) {
      if (!m.guildId || m.partial || m.content == null || !cfgDe(ctx, m.guildId).ativo) return;
      const d = dadosMsg(m, m.guildId);
      enfileirar(ctx, { ...d, op: 'editada', em: m.editedTimestamp ?? ctx.agora() });
    },
    messageDelete(ctx, m) { if (m.guildId && cfgDe(ctx, m.guildId).ativo) enfileirar(ctx, { op: 'apagada', guild: m.guildId, id: m.id, em: ctx.agora() }); },
    messageDeleteBulk(ctx, msgs, canal) { const g = canal.guildId ?? canal.guild?.id; if (g && cfgDe(ctx, g).ativo) for (const id of msgs.keys()) enfileirar(ctx, { op: 'apagada', guild: g, id, em: ctx.agora() }); },
    guildMemberAdd(ctx, m) { movimento(ctx, m, 'entrada'); },
    guildMemberRemove(ctx, m) { movimento(ctx, m, 'saída'); },
  },
  preparar(ctx) {
    ctx.mensagemArquivada = (guildId, id) => {
      descarregar(ctx);
      const m = ctx.db.get('SELECT autor AS autor_id, autor_nome, canal AS canal_id, conteudo, criado_em FROM arquivo_mensagens WHERE guild = ? AND id = ?', guildId, id);
      return m ? { ...m } : null;
    };
    // O núcleo não avisa os módulos ao desligar; sem isto, os últimos segundos se perderiam.
    const fechar = ctx.db.fechar;
    ctx.db.fechar = () => { est(ctx).parando = true; descarregar(ctx); fechar(); };
  },
  aoLigar: (ctx) => retomar(ctx),
  tarefas: [
    { cada: 3000, fn: (ctx) => descarregar(ctx) },
    { cada: 5 * MIN, fn: (ctx) => retomar(ctx) },
    { cada: HORA, async fn(ctx) {
      for (const { guild } of ctx.db.all("SELECT DISTINCT guild FROM config WHERE modulo = 'arquivo'")) {
        const dias = cfgDe(ctx, guild).retencaoDias;
        if (!dias) continue;
        const ate = ctx.agora() - dias * DIA;
        await apagarAosPoucos(ctx, 'arquivo_mensagens', 'guild = ? AND criado_em < ? AND exportacao IS NULL', guild, ate);
        await apagarAosPoucos(ctx, 'arquivo_edicoes', 'guild = ? AND criado_em < ?', guild, ate);
        await apagarAosPoucos(ctx, 'arquivo_movimentos', 'guild = ? AND em < ?', guild, ate);
      }
    } },
  ],
  _interno: Object.assign(_interno, { descarregar, rodar, retomar, celula, nomeImagem, baixar, ehCdn, est }),
};
function movimento(ctx, m, tipo) {
  if (!cfgDe(ctx, m.guild.id).ativo || cfgDe(ctx, m.guild.id).pessoasIgnoradas.includes(m.id)) return;
  enfileirar(ctx, { op: 'mov', guild: m.guild.id, usuario: m.id, nome: m.user?.tag ?? '', tipo, em: ctx.agora(), entrou: m.joinedTimestamp ?? null });
}
