// Painel de controle no navegador, só para o responsável pelo bot. Atende apenas dentro da própria máquina (127.0.0.1): de fora, chega-se por túnel SSH ou por um proxy com HTTPS.
const http = require('node:http'); const { pipeline } = require('node:stream'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const { createHash, randomBytes, timingSafeEqual } = require('node:crypto'); const { execFile } = require('node:child_process'); const { monitorEventLoopDelay } = require('node:perf_hooks');
const { PermissionFlagsBits: P, REST } = require('discord.js'); const { MIN, HORA, cortar } = require('./util'); const { NECESSARIAS } = require('../modulos/geral'); const { gravarEnv, botDoToken } = require('./segredos'); const { testarTudo, conferirServidor } = require('./checagem'); const { criarManutencao, criarGravador } = require('./manutencao'); const { convites, usosDe } = require('./convites');

const WEB = path.join(__dirname, '..', 'web'); const ARQUIVOS = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/estilo.css': ['estilo.css', 'text/css'] };
const SESSAO = 12 * HORA; const PARADA = 2 * HORA; const ERRADAS = 5; const CASTIGO = 15 * MIN; const MIN_SENHA = 16; const PASSO = 10_000; const PONTOS = 360; const MAX_CORPO = 64 * 1024;
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' https://cdn.discordapp.com; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'";
const TIPOS = { info: ['info', 'Aviso'], erro: ['aviso', 'Instabilidade'], ok: ['ok', 'Resolvido'] }; const sha = (s) => createHash('sha256').update(String(s)).digest(); const dormir = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
class Recusa extends Error { constructor(status, msg) { super(msg); this.status = status; } } const ehRecusa = (e) => e instanceof Recusa || e?.recusa === true; const nao = (status, msg) => { throw new Recusa(status, msg); };
const senhaRuim = (s) => (!s ? 'Falta PAINEL_SENHA no arquivo .env.' : s.length < MIN_SENHA ? `PAINEL_SENHA precisa de pelo menos ${MIN_SENHA} caracteres.` : new Set(s).size < 8 ? 'PAINEL_SENHA é repetitiva demais.' : null);

/** op: { senha, porta, endereco (https público, opcional), sair: função que encerra o processo, env: caminho do .env, deFora: nomes que vêm do sistema e não do .env } */
function criarPainel(ctx, { senha, porta = 3210, endereco = null, sair = null, segredos = [], env = null, deFora = new Set(), raiz = null, reinicia = null, avisoReinicio, trocando } = {}) {
  const ruim = senhaRuim(senha); if (ruim) throw new Error(`${ruim} Gere uma com: openssl rand -base64 24`); let publico = null; if (endereco) { publico = new URL(endereco); if (publico.protocol !== 'https:') throw new Error('PAINEL_ENDERECO precisa começar com https://. Sem isso, a senha passaria aberta pela internet.'); }
  ctx.db.exec(`CREATE TABLE IF NOT EXISTS painel_anuncios (id INTEGER PRIMARY KEY AUTOINCREMENT, titulo TEXT, texto TEXT, tipo TEXT, em INTEGER, destinos TEXT, estado TEXT, resolvido INTEGER); CREATE TABLE IF NOT EXISTS painel_acoes (id INTEGER PRIMARY KEY AUTOINCREMENT, em INTEGER, acao TEXT, alvo TEXT, detalhe TEXT);`);
  ctx.db.run("UPDATE painel_anuncios SET estado = 'interrompido' WHERE estado = 'enviando'");
  const { client } = ctx; let certa = sha(senha); const sessoes = new Map(); let erradas = []; let erradasDentro = []; const inicio = Date.now(); const anotar = (acao, alvo = '', detalhe = '') => { ctx.db.run('INSERT INTO painel_acoes (em, acao, alvo, detalhe) VALUES (?, ?, ?, ?)', ctx.agora(), acao, alvo, cortar(detalhe, 500)); ctx.db.run('DELETE FROM painel_acoes WHERE id <= (SELECT MAX(id) FROM painel_acoes) - 1000'); };

  // ---- medidas: uma a cada 10 s, a última hora ----
  const serie = []; let cpu = process.cpuUsage(); let quando = performance.now(); const atraso = monitorEventLoopDelay({ resolution: 20 }); atraso.enable();
  const tamanho = (f) => { try { return fs.statSync(f).size; } catch { return 0; } };
  function medir() { const u = process.cpuUsage(cpu); const t = performance.now(); const ms = t - quando; cpu = process.cpuUsage(); quando = t; const x = { t: Date.now(), cpu: ms > 0 ? Math.round(((u.user + u.system) / 1000 / ms) * 1000) / 10 : 0, ram: process.memoryUsage.rss(), atraso: Math.max(0, Math.round((atraso.max / 1e6 - 20) * 10) / 10) || 0, ping: client.ws.ping }; atraso.reset(); serie.push(x); if (serie.length > PONTOS) serie.shift(); }
  const relogio = setInterval(medir, PASSO); relogio.unref(); medir();

  // ---- registros: os últimos 1000 e, à parte, os últimos 200 erros. Sem segredos. ----
  const gravador = criarGravador(ctx.pasta); const registros = gravador.fim(1000); const erros = registros.filter((x) => x.nivel === 'erro').slice(-200); const ocultos = new Set([senha, ...segredos]); const tapar = (s) => [...ocultos].filter((x) => x?.length > 5).reduce((a, x) => a.replaceAll(x, '[oculto]'), s).replace(/[MNO][\w-]{23,27}\.[\w-]{6}\.[\w-]{27,}/g, '[token]').replace(/(webhooks\/\d+\/)[\w-]+/g, '$1[oculto]');
  const originais = {}; const capturas = {};
  for (const [metodo, nivel] of [['log', 'info'], ['info', 'info'], ['warn', 'aviso'], ['error', 'erro']]) {
    originais[metodo] = console[metodo]; capturas[metodo] = (...a) => { try { const x = { em: Date.now(), nivel, texto: cortar(tapar(a.map((y) => y?.stack ?? (typeof y === 'object' ? JSON.stringify(y) : String(y))).join(' ')), 3000) }; registros.push(x); gravador.por(x); if (registros.length > 1000) registros.shift(); if (nivel === 'erro') { erros.push(x); if (erros.length > 200) erros.shift(); } } catch { /* o registro não pode criar outro erro */ } originais[metodo].apply(console, a); }; console[metodo] = capturas[metodo];
  }

  // ---- dados ----
  const conta = (q, ...p) => ctx.db.get(q, ...p).n; const icone = (g) => g.iconURL({ size: 64, extension: 'png', forceStatic: true });
  const falta = (g) => Object.keys(NECESSARIAS).filter((p) => !g.members.me?.permissions.has(P[p])).map((p) => NECESSARIAS[p]); const ultimo = (gid) => ctx.db.get('SELECT MAX(criado_em) AS em, COUNT(*) AS n, COALESCE(SUM(LENGTH(dados)), 0) AS b FROM backup_copias WHERE guild = ?', gid);
  const canalAviso = (g) => { const c = ctx.cfg(g.id, 'geral'); return [c.canalAlertas, c.canalLogs].map((id) => g.channels.cache.get(id)).find((x) => x?.isTextBased() && x.permissionsFor(g.members.me)?.has([P.ViewChannel, P.SendMessages, P.EmbedLinks])) ?? null; };
  const resumo = (g) => { const b = ultimo(g.id); const t = ctx.travas.de(g.id); return { id: g.id, nome: g.name, icone: icone(g), membros: g.memberCount, dono: g.ownerId, donoNome: client.users.cache.get(g.ownerId)?.tag ?? null, entrou: g.joinedTimestamp, disponivel: g.available, travado: t && { motivo: t.motivo, em: t.em }, backup: b.em, backups: b.n, recebe: Boolean(canalAviso(g)) }; };
  const achar = (id) => client.guilds.cache.get(id) ?? nao(404, 'O bot não está mais nesse servidor.');
  function estado() {
    const m = process.memoryUsage(); let disco = casa.disco(); const maq = casa.maquina(); const gs = [...client.guilds.cache.values()];
    return { bot: client.user && { nome: client.user.tag, id: client.user.id, foto: client.user.displayAvatarURL({ size: 64, extension: 'png' }) }, conectado: client.isReady(), ligado: inicio, node: process.version, sistema: `${os.type()} ${os.release()}`, nucleos: os.cpus().length, carga: os.loadavg()[0], ping: client.ws.ping, memoria: { processo: m.rss, heap: m.heapUsed, livre: maq.livre, total: os.totalmem() }, disco, banco: tamanho(path.join(ctx.pasta, 'bot.db')) + tamanho(path.join(ctx.pasta, 'bot.db-wal')), backups: ctx.db.get('SELECT COUNT(*) AS n, COALESCE(SUM(LENGTH(dados)), 0) AS b FROM backup_copias'), servidores: gs.length, membros: gs.reduce((n, g) => n + (g.memberCount ?? 0), 0), travados: gs.filter((g) => ctx.travas.de(g.id)).length, erros: erros.filter((e) => e.em > Date.now() - 24 * HORA).length, serie, reinicia: Boolean(process.env.INVOCATION_ID && sair), maquina: maq, alertas: casa.alertas(), fim: casa.fimDaTroca() };
  }
  const detalhe = (g) => ({ ...resumo(g), canais: g.channels.cache.size, cargos: g.roles.cache.size, falta: falta(g), usos: g.members.me ? usosDe(g.members.me.permissions) : [], partes: (ctx.categorias ?? []).filter((c) => c.id !== 'geral').map((c) => ({ nome: c.nome, ligada: ctx.categoriaLigada(g.id, c.id) })), casos: conta('SELECT COUNT(*) AS n FROM casos WHERE guild = ?', g.id), copias: ctx.db.all('SELECT id, criado_em AS em, origem, nome, canais, cargos, pessoas, protegido, LENGTH(dados) AS b FROM backup_copias WHERE guild = ? ORDER BY id DESC LIMIT 100', g.id) });
  const lerAnuncio = (l) => ({ ...l, destinos: JSON.parse(l.destinos) });

  // ---- anúncios: um de cada vez, com calma ----
  let enviando = false; const corpo = (a) => ({ embeds: [ctx.embed(`${TIPOS[a.tipo][1]}: ${a.titulo}`, `${a.texto}\n\n-# Mensagem do responsável pelo bot.`, TIPOS[a.tipo][0])], allowedMentions: { parse: [] } });
  async function enviar(id, dono) {
    try {
      const a = lerAnuncio(ctx.db.get('SELECT * FROM painel_anuncios WHERE id = ?', id)); const salvar = () => ctx.db.run('UPDATE painel_anuncios SET destinos = ? WHERE id = ?', JSON.stringify(a.destinos), id);
      for (const d of a.destinos) { if (ctx.desligado) return; const g = client.guilds.cache.get(d.id); const c = g && canalAviso(g); let m = null; if (c) m = await c.send(corpo(a)).catch(() => null); if (m) Object.assign(d, { ok: 'canal', canal: m.channelId, msg: m.id }); else d.ok = g && dono && await ctx.dm(g.ownerId, g, corpo(a)) ? 'dono' : false; salvar(); await dormir(300); }
      ctx.db.run("UPDATE painel_anuncios SET estado = 'enviado' WHERE id = ?", id);
    } catch (e) { console.error('[painel] anúncio:', e); if (!ctx.desligado) ctx.db.run("UPDATE painel_anuncios SET estado = 'interrompido' WHERE id = ?", id); } finally { enviando = false; }
  }
  async function resolver(id, texto) {
    const a = lerAnuncio(ctx.db.get('SELECT * FROM painel_anuncios WHERE id = ?', id) ?? nao(404, 'Anúncio não encontrado.')); if (a.estado === 'enviando') nao(409, 'Espere o envio terminar.'); if (a.resolvido) nao(409, 'Já foi marcado como resolvido.'); let n = 0; ctx.db.run('UPDATE painel_anuncios SET resolvido = ? WHERE id = ?', ctx.agora(), id);
    for (const d of a.destinos.filter((x) => x.msg)) { const r = await client.guilds.cache.get(d.id)?.channels.cache.get(d.canal)?.messages.edit(d.msg, corpo({ ...a, tipo: 'ok', texto: `${texto || 'Tudo voltou ao normal.'}\n\n**O que tinha acontecido:** ${a.texto}` })).catch(() => null); if (r) n++; await dormir(300); } return n;
  }
  const podeReiniciar = () => (reinicia ? Promise.resolve(reinicia()) : new Promise((ok) => { let u = null; try { u = /([\w@.-]+\.service)/.exec(fs.readFileSync('/proc/self/cgroup', 'utf8'))?.[1]; } catch { /* não é Linux */ } if (!process.env.INVOCATION_ID || !sair || !u) return ok(false); execFile('systemctl', ['show', '-p', 'Restart', '--value', u], { timeout: 4000 }, (e, s) => ok(!e && ['always', 'on-failure'].includes(String(s).trim()))); }));

  // ---- gargalos ----
  function desempenho() {
    const l = ctx.medidas.lista(); const lim = ctx.medidas.limites(); const dicas = []; const med = serie.slice(1); const cpuM = med.reduce((n, x) => n + x.cpu, 0) / (med.length || 1); const pior = Math.max(0, ...med.map((x) => x.atraso)); const s = (ms) => (ms >= 1000 ? `${(ms / 1000).toFixed(1).replace('.', ',')} s` : `${Math.round(ms)} ms`);
    if (cpuM > 60) dicas.push(`O bot usou em média ${Math.round(cpuM)}% de um núcleo na última hora. Perto de 100% ele começa a atrasar.`); if (pior > 250) dicas.push(`O bot chegou a parar por ${s(pior)} na última hora. Enquanto para, não responde ninguém.`); if (lim.n && Date.now() - lim.ultimo < HORA) dicas.push(`O Discord mandou o bot esperar ${lim.n} vezes desde que ligou. A última foi em ${lim.rota}, por ${s(lim.espera)}. É normal ao criar muitos canais ou cargos.`);
    const banco = l.filter((x) => x.tipo === 'banco' && x.pior >= 50).sort((a, b) => b.pior - a.pior)[0]; if (banco) dicas.push(`Uma consulta ao banco levou ${s(banco.pior)}. O bot para enquanto ela roda.`);
    const lento = l.filter((x) => x.tipo === 'comando' && x.n >= 3 && x.media >= 3000).sort((a, b) => b.media - a.media)[0]; if (lento) dicas.push(`${lento.nome} leva em média ${s(lento.media)}.`); const falha = l.filter((x) => ['comando', 'botao', 'evento', 'tarefa'].includes(x.tipo) && x.falhas).sort((a, b) => b.falhas - a.falhas)[0]; if (falha) dicas.push(`${falha.nome} falhou ${falha.falhas} de ${falha.n} vezes.`);
    return { desde: inicio, dicas, lentos: ctx.medidas.lentos(), grupos: Object.fromEntries(['comando', 'botao', 'evento', 'tarefa', 'banco', 'discord'].map((t) => [t, l.filter((x) => x.tipo === t).sort((a, b) => b.total - a.total).slice(0, 15)])) };
  }
  let testando = null; let teste = null; const testar = async () => { testando ??= testarTudo(ctx, { falta }).then((r) => { r.itens.forEach((x) => { x.texto = tapar(x.texto); }); teste = r; const ruins = r.itens.filter((x) => x.estado !== 'ok').length; anotar('Testou tudo', '', ruins ? `${ruins} para olhar` : 'tudo certo'); return r; }).finally(() => { testando = null; }); return testando; };
  async function testarEnvio(g) {
    const c = canalAviso(g); const r = [{ nome: 'Servidor', ...conferirServidor(ctx, g, falta) }]; if (!c) return [...r, { nome: 'Mensagem', estado: 'aviso', texto: 'Não há canal de alertas ou de registros onde eu possa escrever.' }];
    try { const m = await c.send({ embeds: [ctx.embed('Teste do painel', 'Esta mensagem some sozinha.', 'info')], allowedMentions: { parse: [] } }); await m.edit({ embeds: [ctx.embed('Teste do painel', 'Editei. Agora vou apagar.', 'ok')] }); await m.delete(); r.push({ nome: 'Mensagem', estado: 'ok', texto: `Enviei, editei e apaguei em #${c.name}.` }); } catch (e) { r.push({ nome: 'Mensagem', estado: 'erro', texto: cortar(e.message, 200) }); } anotar('Testou o servidor', g.name); return r;
  }

  // ---- segredos: entram, mas não saem. Trocar pede a senha de novo, porque uma aba esquecida aberta não pode bastar. ----
  function conferirSenha(v) { const t = Date.now(); erradasDentro = erradasDentro.filter((x) => t - x < CASTIGO); if (erradasDentro.length >= ERRADAS) nao(429, 'Muitas tentativas. Espere 15 minutos.'); if (!timingSafeEqual(sha(v ?? ''), certa)) { erradasDentro.push(t); anotar('Senha errada no painel'); nao(403, 'A senha atual não confere.'); } }
  function gravar(nome, valor) {
    if (!env) nao(409, 'Não sei onde fica o arquivo .env.'); if (deFora.has(nome)) nao(409, `${nome} vem da configuração do sistema, não do .env. Troque lá.`); try { gravarEnv(env, nome, valor); } catch (e) { nao(e.code ? 500 : 400, e.code ? `Não consegui gravar o .env (${e.code}). A pasta do bot precisa pertencer ao usuário que roda o bot.` : e.message); }
  }
  async function trocarToken(b) {
    conferirSenha(b.senha); const v = String(b.valor ?? '').trim().replace(/^Bot\s+/i, ''); if (!/^[\w-]{18,}\.[\w-]{5,}\.[\w-]{20,}$/.test(v)) nao(400, 'Isso não parece um token de bot. Ele fica no portal do Discord, aba Bot, em Reset Token. O Client Secret é outra coisa, e este bot não usa.'); ocultos.add(v);
    const { api, version } = client.rest.options; let eu; try { eu = await new REST({ api, version, retries: 1, timeout: 10_000 }).setToken(v).get('/users/@me'); } catch (e) { nao(e.status === 401 ? 400 : 502, e.status === 401 ? 'O Discord recusou esse token. Nada mudou.' : 'O Discord não respondeu. Nada mudou.'); }
    const atual = client.user?.id ?? botDoToken(segredos[0]); if (atual && eu.id !== atual) nao(400, `Esse token é de outro bot (${eu.username}). Nada mudou.`); gravar('DISCORD_TOKEN', v); anotar('Trocou o token do bot'); return { ok: true, reinicia: await podeReiniciar() };
  }
  function trocarSenha(b, s) {
    conferirSenha(b.senha); const v = String(b.valor ?? ''); if (v !== v.trim()) nao(400, 'A senha não pode começar nem terminar com espaço.'); const r = senhaRuim(v); if (r) nao(400, r.replace('PAINEL_SENHA', 'A senha')); ocultos.add(v); gravar('PAINEL_SENHA', v); certa = sha(v); for (const k of sessoes.keys()) if (k !== s) sessoes.delete(k); anotar('Trocou a senha do painel'); return { ok: true };
  }

  const casa = criarManutencao(ctx, { raiz, sair, anotar, conferirSenha, podeReiniciar, tapar, sessoes, gravarOpcao: gravar, deFora, erros, avisoReinicio, trocando });

  // ---- rotas: [método, endereço, o que faz]. Todas exigem sessão. ----
  const texto = (v, nome, max, obrigatorio = true) => { const s = String(v ?? '').trim(); if (obrigatorio && !s) nao(400, `Preencha: ${nome}.`); if (s.length > max) nao(400, `${nome}: no máximo ${max} caracteres.`); return s; };
  const ROTAS = [
    ['GET', /^\/api\/estado$/, () => estado()], ['GET', /^\/api\/erros$/, () => [...erros].reverse()], ['GET', /^\/api\/registros$/, () => [...registros].reverse()], ['GET', /^\/api\/registros\/baixar$/, () => ({ _baixar: 'registros.txt', _tipo: 'text/plain; charset=utf-8', _dados: Buffer.from(gravador.tudo().map((x) => `${new Date(x.em).toISOString()} ${x.nivel} ${x.texto}`).join('\n')) })],
    ['GET', /^\/api\/desempenho$/, () => desempenho()], ['GET', /^\/api\/testar$/, () => ({ ...(teste ?? { itens: [] }), rodando: Boolean(testando) })], ['POST', /^\/api\/testar$/, () => testar()], ['POST', /^\/api\/servidores\/(\d{17,20})\/testar$/, ([id]) => testarEnvio(achar(id))],
    ['GET', /^\/api\/segredos$/, () => ({ token: Boolean(segredos[0]), presencas: process.env.PRESENCAS === '1', podeTroca: Boolean(env) })], ['POST', /^\/api\/segredos\/token$/, (_, b) => trocarToken(b)], ['POST', /^\/api\/segredos\/senha$/, (_, b, s) => trocarSenha(b, s)],
    ['GET', /^\/api\/acoes$/, () => ctx.db.all('SELECT * FROM painel_acoes ORDER BY id DESC LIMIT 200')],
    ['GET', /^\/api\/servidores$/, () => ({ lista: [...client.guilds.cache.values()].map(resumo).sort((a, b) => b.membros - a.membros), bloqueados: ctx.travas.bloqueados() })], ['GET', /^\/api\/servidores\/(\d{17,20})$/, ([id]) => detalhe(achar(id))],
    ['POST', /^\/api\/servidores\/(\d{17,20})\/travar$/, ([id], b) => { const g = achar(id); const m = texto(b.motivo, 'Motivo', 300); ctx.travas.travar(id, m); anotar('Travou o servidor', g.name, m); return resumo(g); }],
    ['POST', /^\/api\/servidores\/(\d{17,20})\/destravar$/, ([id]) => { const g = achar(id); ctx.travas.destravar(id); anotar('Destravou o servidor', g.name); return resumo(g); }],
    ['POST', /^\/api\/servidores\/(\d{17,20})\/remover$/, async ([id], b) => { const g = achar(id); if (String(b.nome ?? '').trim() !== g.name.trim()) nao(400, 'O nome não confere. Nada foi feito.'); const m = texto(b.motivo, 'Motivo', 500, false); const { name } = g; if (m) await ctx.dm(g.ownerId, g, { embeds: [ctx.embed(`Saí de ${name}`, `${m}\n\n-# Mensagem do responsável pelo bot.`, 'aviso')] }); if (b.bloquear) ctx.travas.bloquear(id, name); try { await g.leave(); } catch (e) { if (b.bloquear) ctx.travas.desbloquear(id); throw e; } anotar(b.bloquear ? 'Removeu e bloqueou o servidor' : 'Removeu o bot do servidor', name, m); return { ok: true }; }],
    ['POST', /^\/api\/bloqueios\/(\d{17,20})\/tirar$/, ([id]) => { const n = ctx.travas.bloqueados().find((x) => x.guild === id)?.nome ?? id; ctx.travas.desbloquear(id); anotar('Tirou o bloqueio', n); return { ok: true }; }],
    ['POST', /^\/api\/servidores\/(\d{17,20})\/backup$/, async ([id]) => { const g = achar(id); const r = await ctx.backup.salvar(g, { origem: 'manual', autor: client.user.id, nome: 'pelo painel' }); anotar('Criou um backup', g.name, `#${r?.id ?? '?'}`); return detalhe(g); }],
    ['GET', /^\/api\/servidores\/(\d{17,20})\/backups\/(\d+)$/, ([id, n]) => { if (!ctx.db.get('SELECT 1 AS x FROM backup_copias WHERE guild = ? AND id = ?', id, Number(n))) nao(404, 'Backup não encontrado.'); const c = ctx.backup.abrir(id, n); anotar('Baixou um backup', client.guilds.cache.get(id)?.name ?? id, `#${n}`); return { _baixar: `backup-${id}-${n}.json`, _tipo: 'application/json', _dados: Buffer.from(JSON.stringify(c, (k, v) => (typeof v === 'bigint' ? String(v) : v), 1)) }; }],
    ['GET', /^\/api\/anuncios$/, () => ctx.db.all('SELECT * FROM painel_anuncios ORDER BY id DESC LIMIT 30').map(lerAnuncio)],
    ['POST', /^\/api\/anuncios$/, (_, b) => { const titulo = texto(b.titulo, 'Título', 150); const t = texto(b.texto, 'Texto', 2000); if (!Object.hasOwn(TIPOS, b.tipo)) nao(400, 'Tipo inválido.'); if (!Array.isArray(b.servidores) || !b.servidores.length) nao(400, 'Escolha pelo menos um servidor.'); const l = [...new Set(b.servidores.map(String))].map((id) => client.guilds.cache.get(id)).filter(Boolean); if (!l.length) nao(400, 'O bot não está em nenhum desses servidores.'); if (enviando) nao(409, 'Já há um anúncio sendo enviado. Espere terminar.'); enviando = true; const { lastInsertRowid } = ctx.db.run('INSERT INTO painel_anuncios (titulo, texto, tipo, em, destinos, estado) VALUES (?, ?, ?, ?, ?, ?)', titulo, t, b.tipo, ctx.agora(), JSON.stringify(l.map((g) => ({ id: g.id, nome: g.name }))), 'enviando'); anotar('Enviou um anúncio', `${l.length} servidores`, titulo); enviar(Number(lastInsertRowid), Boolean(b.dono)); return { id: Number(lastInsertRowid) }; }],
    ['POST', /^\/api\/anuncios\/(\d+)\/resolver$/, async ([id], b) => { const n = await resolver(Number(id), texto(b.texto, 'Texto', 1000, false)); anotar('Marcou anúncio como resolvido', `#${id}`); return { editados: n }; }],
    ['POST', /^\/api\/reiniciar$/, async () => { if (!await podeReiniciar()) nao(409, 'Só dá para reiniciar daqui quando o systemd religa o bot sozinho (Restart=always). Use: systemctl restart guardiao'); if (casa.ocupado()) nao(409, 'Espere terminar o que está sendo feito em Ajustes ou Cópias.'); anotar('Reiniciou o bot'); casa.vidas.acabar('painel'); setTimeout(sair, 400); return { ok: true }; }],
    ['POST', /^\/api\/sair$/, (_, b, s) => { sessoes.delete(s); return { _cookie: '', ok: true }; }], ...casa.ROTAS,
    ['GET', /^\/api\/convites$/, async () => { const a = client.application; if (!a?.id) throw Object.assign(new Error('Espere o bot conectar ao Discord.'), { status: 503, recusa: true }); if (a.botPublic == null) await a.fetch().catch(() => {}); return { publico: a.botPublic ?? null, usos: convites(a.id) }; }],
  ];

  // ---- porta de entrada ----
  let hosts = new Set(); let origens = new Set(); const aceitar = (p) => { const l = [`127.0.0.1:${p}`, `localhost:${p}`]; hosts = new Set([...l, publico?.host].filter(Boolean)); origens = new Set([...l.map((x) => `http://${x}`), publico?.origin].filter(Boolean)); };
  const cookie = (req) => /(?:^|;\s*)painel=([\w-]{43})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1]; const cabecalho = (v, req) => `painel=${v}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${v ? SESSAO / 1000 : 0}${publico && req.headers.host === publico.host ? '; Secure' : ''}`;
  function sessaoDe(req) { const c = cookie(req); if (!c) return null; const k = sha(c).toString('hex'); const s = sessoes.get(k); const t = Date.now(); if (!s) return null; if (t - s.em > SESSAO || t - s.visto > PARADA) { sessoes.delete(k); return null; } s.visto = t; return k; }
  const lerCorpo = (req) => new Promise((ok, erro) => { const l = []; let n = 0; req.on('data', (d) => { n += d.length; if (n > MAX_CORPO) { erro(new Recusa(413, 'Pedido grande demais.')); req.destroy(); } else l.push(d); }); req.on('end', () => { try { const x = JSON.parse(Buffer.concat(l).toString() || '{}'); if (!x || typeof x !== 'object' || Array.isArray(x)) throw new Error(); ok(x); } catch { erro(new Recusa(400, 'Pedido inválido.')); } }); req.on('error', erro); });
  async function entrar(b) {
    const t = Date.now(); erradas = erradas.filter((x) => t - x < CASTIGO); if (erradas.length >= ERRADAS) nao(429, 'Muitas tentativas. Espere 15 minutos.'); if (!timingSafeEqual(sha(b.senha ?? ''), certa)) { erradas.push(t); anotar('Senha errada no painel'); await dormir(400); nao(401, 'Senha errada.'); }
    erradas = []; const c = randomBytes(32).toString('base64url'); if (sessoes.size >= 10) sessoes.delete(sessoes.keys().next().value); sessoes.set(sha(c).toString('hex'), { em: t, visto: t }); anotar('Entrou no painel'); return { _cookie: c, ok: true };
  }
  async function atender(req, res) {
    const base = { 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store', 'Cross-Origin-Resource-Policy': 'same-origin' }; const json = (status, x, extra = {}) => { res.writeHead(status, { ...base, ...extra, 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(x)); };
    try {
      // Um site qualquer aberto no mesmo navegador não pode falar com o painel: nem trocando o DNS, nem enviando formulário.
      if (!hosts.has(req.headers.host)) nao(421, 'Endereço não reconhecido.'); const { pathname } = new URL(req.url, 'http://x'); const pagina = Object.hasOwn(ARQUIVOS, pathname) && ARQUIVOS[pathname];
      if (pagina) { if (req.method !== 'GET') nao(405, 'Método inválido.'); res.writeHead(200, { ...base, 'Content-Type': `${pagina[1]}; charset=utf-8` }); return res.end(fs.readFileSync(path.join(WEB, pagina[0]))); }
      if (!pathname.startsWith('/api/')) nao(404, 'Não encontrado.'); if (!['GET', 'POST'].includes(req.method)) nao(405, 'Método inválido.'); if (req.headers.origin && !origens.has(req.headers.origin)) nao(403, 'Origem não permitida.'); if (req.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(req.headers['sec-fetch-site'])) nao(403, 'Origem não permitida.');
      if (req.method === 'POST' && !/^application\/json\b/.test(req.headers['content-type'] ?? '')) nao(415, 'Pedido inválido.'); const b = req.method === 'POST' ? await lerCorpo(req) : {};
      if (pathname === '/api/entrar' && req.method === 'POST') { const r = await entrar(b); return json(200, { ok: true }, { 'Set-Cookie': cabecalho(r._cookie, req) }); } const s = sessaoDe(req); if (!s) nao(401, 'Entre com a senha.');
      for (const [m, re, fn] of ROTAS) {
        const x = m === req.method && re.exec(pathname); if (!x) continue; if (!client.isReady() && !/^\/api\/(estado|erros|sair|acoes|registros|desempenho|testar|segredos|reiniciar|copias|tarefa|quedas|espaco|versao|opcoes|sessoes|fim)(\/|$)/.test(pathname)) nao(503, 'O bot não está conectado ao Discord agora.'); const r = await fn(x.slice(1), b, s);
        if (r?._baixar) { res.writeHead(200, { ...base, 'Content-Type': r._tipo, 'Content-Disposition': `attachment; filename="${r._baixar}"` }); return r._arquivo ? pipeline(fs.createReadStream(r._arquivo), res, () => {}) : res.end(r._dados); } return json(200, r, r && '_cookie' in r ? { 'Set-Cookie': cabecalho('', req) } : {});
      }
      nao(404, 'Não encontrado.');
    } catch (e) { if (!ehRecusa(e)) console.error('[painel]', e); if (!res.headersSent) json(ehRecusa(e) ? e.status ?? 400 : 500, { erro: ehRecusa(e) ? tapar(e.message) : `Não deu certo: ${cortar(tapar(e.message), 200)}` }); }
  }
  const servidor = http.createServer(atender); servidor.headersTimeout = 10_000; servidor.requestTimeout = 30_000; servidor.maxConnections = 50;
  return {
    erros, registros, manutencao: casa, caiu(e) { const t = tapar(String(e?.stack ?? e)); registros.push({ em: Date.now(), nivel: 'erro', texto: t }); gravador.por({ em: Date.now(), nivel: 'erro', texto: t }); gravador.soltar(); casa.vidas.acabar('erro', t); }, trocou: () => casa.fimDaTroca(), ouvir: () => new Promise((ok, erro) => { servidor.once('error', erro); servidor.listen(porta, '127.0.0.1', () => { servidor.off('error', erro); servidor.on('error', (e) => console.error('[painel]', e.message)); const p = servidor.address().port; aceitar(p); ok(p); }); }),
    async fechar(como = 'normal', texto = '') { clearInterval(relogio); casa.fechar(como, tapar(texto)); atraso.disable(); for (const k of Object.keys(capturas)) if (console[k] === capturas[k]) console[k] = originais[k]; gravador.fechar(); servidor.closeAllConnections(); await new Promise((ok) => { servidor.close(ok); }); },
  };
}
module.exports = { criarPainel, senhaRuim };
