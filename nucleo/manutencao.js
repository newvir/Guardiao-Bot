// O que antes exigia o terminal da VPS: atualizar, copiar e restaurar o banco, ver quedas e registros antigos, espaço, avisos no privado do responsável.
// Cada ação é fixa: nada que venha do navegador vira comando, caminho ou nome de arquivo sem passar por uma lista.
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const { MIN, HORA, DIA, cortar } = require('./util'); const { criarCopias } = require('./copias'); const { criarAtualizar, disponivel } = require('./atualizar'); const { gravar, ler } = require('./partida');
const MB = 1048576; const falha = (m, status = 409) => Object.assign(new Error(m), { status, recusa: true }); const LIMITE_LOG = 2 * MB;
const gb = (b) => (b >= 1024 * MB ? `${(b / 1024 / MB).toFixed(1)} GB` : `${Math.round(b / MB)} MB`).replace('.', ',');

/** Registros em disco: sobrevivem à queda, que é quando mais fazem falta. Recebe o texto já sem segredos. */
function criarGravador(pasta) {
  const novo = path.join(pasta, 'registros.log'); const velho = path.join(pasta, 'registros.1.log'); let fila = []; let n = (() => { try { return fs.statSync(novo).size; } catch { return 0; } })();
  const abrir = (f) => { try { return fs.readFileSync(f, 'utf8').split('\n').flatMap((l) => { try { const x = JSON.parse(l); return x?.texto != null ? [x] : []; } catch { return []; } }); } catch { return []; } };
  const soltar = () => { if (!fila.length) return; const t = Buffer.from(`${fila.map((x) => JSON.stringify(x)).join('\n')}\n`); fila = []; try { if (n + t.length > LIMITE_LOG && n) { fs.renameSync(novo, velho); n = 0; } fs.appendFileSync(novo, t, { mode: 0o600 }); n += t.length; } catch { /* disco cheio: o registro não pode derrubar o bot */ } };
  const t = setInterval(soltar, 2000); t.unref();
  return { por: (x) => { fila.push(x); if (fila.length > 500) soltar(); }, soltar, fim: (k) => [...abrir(velho), ...abrir(novo)].slice(-k), tudo: () => { soltar(); return [...abrir(velho), ...abrir(novo)]; }, fechar() { clearInterval(t); soltar(); } };
}
/** Cada vez que o bot ligou e como desligou. Num arquivo à parte, porque o banco pode voltar no tempo. */
function criarVidas(pasta, agora = Date.now) {
  const f = path.join(pasta, 'vidas.json'); const l = (() => { const x = ler(f); return Array.isArray(x) ? x.slice(-40) : []; })(); const salvar = () => { try { gravar(f, l); } catch { /* idem */ } }; const ant = l.at(-1);
  if (ant && !ant.fim) { ant.fim = ant.visto; ant.como = agora() - os.uptime() * 1000 > ant.visto ? 'maquina' : 'queda'; }
  const eu = { ligou: agora(), visto: agora() }; l.push(eu); salvar();
  return { lista: () => l.map((x) => ({ ...x })).reverse(), bater() { eu.visto = agora(); salvar(); }, acabar(como, texto = '') { if (eu.fim) return; eu.fim = agora(); eu.visto = eu.fim; eu.como = como; if (texto) eu.texto = cortar(texto, 1500); const a = l.at(-2); if (como === 'conexao' && a?.como === 'conexao') { eu.ligou = a.ligou; eu.vezes = (a.vezes ?? 1) + 1; l.splice(-2, 1); } salvar(); } };
}

function criarManutencao(ctx, { raiz = null, sair = null, anotar, conferirSenha, podeReiniciar, tapar, sessoes, gravarOpcao, deFora = new Set(), erros, avisoReinicio = '/var/run/reboot-required', trocando = () => false }) {
  ctx.db.exec('CREATE TABLE IF NOT EXISTS painel_opcoes (chave TEXT PRIMARY KEY, valor TEXT) WITHOUT ROWID');
  const op = (k, padrao = null) => { const v = ctx.db.get('SELECT valor FROM painel_opcoes WHERE chave = ?', k); return v ? JSON.parse(v.valor) : padrao; }; const por = (k, v) => ctx.db.run('INSERT OR REPLACE INTO painel_opcoes VALUES (?, ?)', k, JSON.stringify(v));
  const { client, pasta } = ctx; const copias = criarCopias(ctx); const versao = criarAtualizar({ raiz, pasta }); const vidas = criarVidas(pasta); const arqFim = path.join(pasta, 'partida-fim.json'); let eu = null; versao.atual().then((x) => { eu = x; }, () => {});
  const disco = () => { try { const d = fs.statfsSync(pasta); return { total: d.blocks * d.bsize, livre: d.bavail * d.bsize }; } catch { return null; } };
  const maquina = () => ({ ligada: Math.round(os.uptime()), livre: disponivel(), reinicio: fs.existsSync(avisoReinicio), versao: eu && { sha: eu.sha.slice(0, 7), em: eu.em, texto: eu.texto } });

  // ---- uma tarefa longa por vez, com o passo atual para a tela acompanhar ----
  let tarefa = null;
  function comecar(nome, fn) {
    if (tarefa?.estado === 'rodando') throw falha(`Espere terminar: ${tarefa.nome.toLowerCase()}.`); const t = { nome, estado: 'rodando', passo: 'Começando', em: Date.now() }; tarefa = t;
    Promise.resolve().then(() => fn((p) => { t.passo = p; })).then((r) => { t.estado = 'pronto'; t.passo = r ?? 'Pronto'; }, (e) => { t.estado = 'erro'; t.passo = tapar(cortar(e.message, 700)); console[e.recusa ? 'warn' : 'error'](`[painel] ${nome}: ${e.message}`); }); return { ...t };
  }
  async function precisaReiniciar() { if (trocando()) throw falha('Ainda estou terminando a última troca. Tente em um minuto.'); if (!client.isReady()) throw falha('Espere o bot conectar ao Discord antes.', 503); if (!await podeReiniciar()) throw falha('Só dá para fazer daqui quando o systemd religa o bot sozinho (Restart=always).'); }
  const religar = (motivo) => { vidas.acabar('painel', motivo); setTimeout(sair, 600); };
  async function atualizar(b) {
    conferirSenha(b.senha); await precisaReiniciar(); const alvo = String(b.alvo ?? '');
    return comecar('Atualizar o bot', async (passo) => { const x = await versao.preparar(alvo, passo); try { passo('Copiando o banco'); await copias.fazer('antes'); versao.pedir(x); } catch (e) { await versao.limpar(); throw e; } anotar('Atualizou o bot', `${x.anterior.slice(0, 7)} → ${x.alvo.slice(0, 7)}`); religar('Atualização'); return 'Trocando de versão e reiniciando'; });
  }
  async function restaurar(nome, b) {
    if (String(b.confirma ?? '').trim().toUpperCase() !== 'VOLTAR') throw falha('Escreva VOLTAR para confirmar. Nada mudou.', 400); conferirSenha(b.senha); const f = copias.caminho(nome); if (!f) throw falha('Cópia não encontrada.', 404); await precisaReiniciar();
    return comecar('Voltar uma cópia', async (passo) => {
      const novo = path.join(pasta, 'restaurar.db'); const tmp = `${novo}.novo`; for (const x of [path.join(pasta, 'antes'), novo, `${novo}-wal`, `${novo}-shm`, tmp]) fs.rmSync(x, { recursive: true, force: true }); const d = disco(); if (d && d.livre < fs.statSync(f).size * 2 + 50 * MB) throw falha('Pouco espaço em disco.');
      try { passo('Conferindo a cópia'); await copias.conferir(f).catch((e) => { throw falha(`Essa cópia está estragada e não serve (${e.message}).`); }); await fs.promises.copyFile(f, tmp); fs.chmodSync(tmp, 0o600); passo('Guardando como está agora'); await copias.fazer('antes'); fs.renameSync(tmp, novo); } catch (e) { fs.rmSync(tmp, { force: true }); throw e; } // separa a escolhida antes: guardar o estado atual pode apagar a mais velha da lista
      gravar(path.join(pasta, 'partida.json'), { tipo: 'banco', fase: 'aplicar', copia: nome, em: Date.now() }); religar('Voltou uma cópia do banco'); return 'Trocando o banco e reiniciando';
    });
  }

  // ---- o que pede atenção: aparece no Início e, se a pessoa quiser, vai para o privado dela ----
  function alertas() {
    const l = []; const d = disco(); const m = maquina(); const c = copias.listar(); const por1 = (id, texto, aba, chave = id, grave = false) => l.push({ id, texto, aba, chave, grave });
    if (trocando()) por1('troca', 'Terminando a última troca. Espere o bot conectar antes de mexer.', 'geral');
    if (!client.isReady()) por1('fora', 'O bot está desconectado do Discord. Se você trocou o token no portal, coloque o novo.', 'segredos', 'fora', true);
    if (d && (d.livre < 500 * MB || d.livre / d.total < 0.1)) por1('disco', `O espaço está acabando: restam ${gb(d.livre)}. Se acabar, o bot para de salvar.`, 'espaco', 'disco', true); if (m.livre < 80 * MB) por1('memoria', `Pouca memória livre na máquina: ${gb(m.livre)}.`, 'geral', 'memoria', true);
    const ce = op('copiaErro'); if (ce) por1('copia', `A cópia automática falhou: ${ce}`, 'backups', 'copia', true); else if (!c.length) por1('copia', 'Ainda não há nenhuma cópia do banco.', 'backups'); else if (Date.now() - c[0].em > 3 * DIA) por1('copia', `A última cópia do banco tem ${Math.floor((Date.now() - c[0].em) / DIA)} dias.`, 'backups');
    const q = vidas.lista().slice(1).find((x) => ['queda', 'erro'].includes(x.como) && Date.now() - x.fim < DIA); if (q) por1('queda', `O bot caiu e voltou em ${new Date(q.fim).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' })}.`, 'quedas', `queda:${q.fim}`);
    const v = versao.ultima(); if (v?.ha) por1('versao', `Há uma versão nova, com ${v.mudancas.length} ${v.mudancas.length === 1 ? 'mudança' : 'mudanças'}.`, 'atualizar', `versao:${v.alvo}`); if (m.reinicio) por1('reinicio', 'O Ubuntu pede para reiniciar a máquina, por causa de uma atualização de segurança. Na VPS: reboot', 'geral'); const n = erros.filter((e) => e.em > Date.now() - DIA).length; if (n >= 10) por1('erros', `${n} erros nas últimas 24 horas.`, 'registros', 'erros'); return l;
  }
  const mandar = async (id, texto) => { const u = await client.users.fetch(id); await u.send({ embeds: [ctx.embed('Painel do bot', texto, 'aviso')], allowedMentions: { parse: [] } }); };
  async function avisar() {
    const a = op('avisar'); if (!a?.ligado || !client.isReady()) return; const ja = op('avisados', {}); const t = Date.now(); const UMA_VEZ = new Set(['queda', 'versao']);
    const novos = alertas().filter((x) => !['fora', 'troca'].includes(x.id) && (x.id !== 'queda' || t - (ja.quedas ?? -Infinity) > 6 * HORA) && (ja[x.chave] === undefined || (!UMA_VEZ.has(x.id) && t - ja[x.chave] > DIA))); if (!novos.length) return; for (const x of novos) { ja[x.chave] = t; if (x.id === 'queda') ja.quedas = t; } por('avisados', Object.fromEntries(Object.entries(ja).sort((x, y) => y[1] - x[1]).slice(0, 30))); // marca antes de mandar: se falhar, não tenta de novo sem parar
    await mandar(a.id, novos.map((x) => `• ${x.texto}`).join('\n')).catch((e) => console.warn(`[painel] não consegui avisar o responsável: ${e.message}`));
  }

  let vigiando = false; let tentou = 0; let procurou = 0;
  async function vigiar() {
    if (vigiando) return; vigiando = true;
    try {
      const t = Date.now(); const u = copias.listar().find((x) => x.tipo === 'auto')?.em ?? 0; const hora = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: 'America/Sao_Paulo' }).format(t));
      if (op('copiaDiaria', true) && tarefa?.estado !== 'rodando' && !copias.ocupado() && !trocando() && t - tentou > HORA && ((hora === 4 && t - u > 2 * HORA) || t - u > 26 * HORA)) { tentou = t; await copias.fazer('auto').then(() => por('copiaErro', null), (e) => { por('copiaErro', cortar(tapar(e.message), 200)); console.error(`[painel] cópia automática: ${e.message}`); }); }
      if (raiz && t - procurou > DIA && tarefa?.estado !== 'rodando') { procurou = t; await versao.procurar().catch((e) => { if (fs.existsSync(path.join(raiz, '.git'))) console.warn(`[painel] não consegui procurar versão nova: ${e.message}`); }); } await avisar();
    } catch (e) { console.error('[painel] vigia:', e); } finally { vigiando = false; }
  }
  const relogios = [setInterval(vigiar, 10 * MIN), setInterval(() => vidas.bater(), MIN), setTimeout(vigiar, 2 * MIN)]; relogios.forEach((x) => x.unref());

  async function pesar(f) { const s = await fs.promises.lstat(f).catch(() => null); if (!s) return 0; if (!s.isDirectory()) return s.size; let n = 0; for (const x of await fs.promises.readdir(f).catch(() => [])) n += await pesar(path.join(f, x)); return n; }
  async function espaco() {
    const nomes = await fs.promises.readdir(pasta); const P = (...x) => Promise.all(x.map((y) => pesar(path.join(pasta, y)))).then((l) => l.reduce((a, b) => a + b, 0)); const g = [];
    const de = (re) => nomes.filter((n) => re.test(n)); g.push({ nome: 'Banco de dados', b: await P(...de(/^bot\.db/)) }, { nome: 'Cópias do banco', b: await P('copias'), aba: 'backups' }, { nome: 'Exportações do /arquivo', b: await P('exportacoes') }, { nome: 'Imagens e áudios dos servidores', b: await P('recepcao', ...de(/^(perfil|fundo)-.*\.png$/), ...de(/^anuncio-/)) }, { nome: 'Registros', b: await P(...de(/^registros/)) }); if (raiz) g.push({ nome: 'Programa e bibliotecas', b: (await pesar(raiz)) - (await pesar(pasta)) });
    return { disco: disco(), grupos: g.filter((x) => x.b > 0).sort((a, b) => b.b - a.b) };
  }
  async function limpar() { const r = await ctx.modulos.get('limpeza').varrer(ctx); const s = [r.geral, ...[...r.porServidor.values()].flatMap((x) => Object.values(x))].reduce((a, x) => ({ n: a.n + x.n, bytes: a.bytes + x.bytes }), { n: 0, bytes: 0 }); anotar('Limpou arquivos antigos', '', `${s.n} arquivos, ${gb(s.bytes)}`); return { ...s, ...(await espaco()) }; }

  // ---- opções: cada uma tem a sua regra; o .env nunca abre como texto ----
  async function opcoes() { const a = op('avisar') ?? { ligado: false, id: null }; let sugestao = null; if (!a.id && client.isReady()) { const x = await client.application.fetch().catch(() => null); sugestao = x?.owner?.ownerId ?? x?.owner?.id ?? null; } return { presencas: process.env.PRESENCAS === '1', presencasFora: deFora.has('PRESENCAS'), copiaDiaria: op('copiaDiaria', true), avisar: { ligado: Boolean(a.ligado), id: a.id, nome: a.id ? client.users.cache.get(a.id)?.tag ?? null : null }, sugestao, aparelhos: sessoes.size }; }
  async function presencas(b) {
    const v = b.ligar === true; if (v) { if (!client.isReady()) throw falha('Espere o bot conectar ao Discord antes.', 503); const { flags = 0 } = await client.rest.get('/applications/@me'); if (!(flags & ((1 << 12) | (1 << 13)))) throw falha('Antes, ligue "Presence Intent" no portal do Discord, aba Bot, e salve. Sem isso, o bot não conseguiria mais conectar. Nada mudou.'); }
    gravarOpcao('PRESENCAS', v ? '1' : '0'); anotar(v ? 'Ligou jogos e presença' : 'Desligou jogos e presença'); return { ok: true, reinicia: await podeReiniciar() };
  }
  async function avisos(b) {
    if (b.ligar !== true) { por('avisar', { ...op('avisar'), ligado: false }); anotar('Desligou os avisos no privado'); return opcoes(); } const id = String(b.id ?? '').trim(); if (!/^\d{17,20}$/.test(id)) throw falha('O ID tem de 17 a 20 números. No Discord: Configurações > Avançado > Modo desenvolvedor, depois toque no seu perfil e em Copiar ID.', 400); if (!client.isReady()) throw falha('Espere o bot conectar ao Discord antes.', 503);
    await mandar(id, 'Pronto! Vou te avisar por aqui quando algo no bot precisar de você.').catch(() => { throw falha('Não consegui te mandar mensagem. Você precisa estar em um servidor com o bot e aceitar mensagens privadas de lá.'); }); por('avisar', { ligado: true, id }); por('avisados', {}); anotar('Ligou os avisos no privado', id); return opcoes();
  }
  /** Como terminou a última troca de versão ou de banco. Anota uma vez só. */
  function fimDaTroca() { const x = ler(arqFim); if (!x) return null; if (op('fimVisto') !== x.em) { por('fimVisto', x.em); anotar(x.tipo === 'versao' ? (x.ok ? 'Versão nova no ar' : 'A versão nova falhou e voltei') : x.ok ? 'Banco restaurado' : 'A cópia falhou e voltei', x.para ? String(x.para).slice(0, 40) : '', tapar(x.motivo ?? '')); versao.atual().then((y) => { eu = y; }, () => {}); } return Date.now() - x.em < DIA && op('fimFechado') !== x.em ? { ...x, motivo: tapar(x.motivo ?? '') } : null; }

  const COPIA = '(bot-(?:(?:auto|antes)-)?[\\d-]+\\.db)';
  const ROTAS = [
    ['GET', /^\/api\/tarefa$/, () => tarefa ?? { estado: 'nada' }], ['GET', /^\/api\/quedas$/, () => vidas.lista()], ['GET', /^\/api\/espaco$/, () => espaco()], ['POST', /^\/api\/espaco\/limpar$/, () => limpar()],
    ['GET', /^\/api\/versao$/, async () => ({ atual: await versao.atual(), ultima: versao.ultima(), reinicia: await podeReiniciar() })], ['POST', /^\/api\/versao\/procurar$/, async () => { const u = await versao.procurar(); procurou = Date.now(); return { atual: u.atual, ultima: u, reinicia: await podeReiniciar() }; }], ['POST', /^\/api\/versao\/atualizar$/, (_, b) => atualizar(b)],
    ['GET', /^\/api\/copias$/, () => copias.listar()], ['POST', /^\/api\/copias$/, async () => { const n = await copias.fazer('manual'); anotar('Copiou o banco', n); return copias.listar(); }], ['POST', new RegExp(`^/api/copias/${COPIA}/apagar$`), ([n], b) => { conferirSenha(b.senha); copias.apagar(n); anotar('Apagou uma cópia do banco', n); return copias.listar(); }], ['POST', new RegExp(`^/api/copias/${COPIA}/restaurar$`), ([n], b) => restaurar(n, b)],
    ['GET', new RegExp(`^/api/copias/${COPIA}$`), ([n]) => { const f = copias.caminho(n); if (!f) throw falha('Cópia não encontrada.', 404); anotar('Baixou uma cópia do banco', n); return { _baixar: n, _tipo: 'application/octet-stream', _arquivo: f }; }],
    ['GET', /^\/api\/opcoes$/, () => opcoes()], ['POST', /^\/api\/opcoes\/presencas$/, (_, b) => presencas(b)], ['POST', /^\/api\/opcoes\/avisar$/, (_, b) => avisos(b)], ['POST', /^\/api\/opcoes\/copia-diaria$/, (_, b) => { por('copiaDiaria', b.ligar === true); if (b.ligar !== true) por('copiaErro', null); anotar(b.ligar === true ? 'Ligou a cópia diária' : 'Desligou a cópia diária'); return opcoes(); }],
    ['POST', /^\/api\/sessoes\/sair$/, (_, b, s) => { let n = 0; for (const k of sessoes.keys()) if (k !== s) { sessoes.delete(k); n++; } anotar('Desconectou os outros aparelhos', String(n)); return { n }; }], ['POST', /^\/api\/fim\/fechar$/, () => { por('fimFechado', ler(arqFim)?.em ?? 0); return { ok: true }; }],
  ];
  return { ROTAS, alertas, maquina, disco, fimDaTroca, vigiar, vidas, copias, versao, ocupado: () => tarefa?.estado === 'rodando' || copias.ocupado(), fechar(como, texto) { relogios.forEach((x) => clearInterval(x)); vidas.acabar(como, texto); } };
}
module.exports = { criarManutencao, criarGravador, criarVidas };
