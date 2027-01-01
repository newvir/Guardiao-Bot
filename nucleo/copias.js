// Cópia do banco inteiro num arquivo só, com os arquivos da verificação dentro. Roda em outra linha de execução: o bot continua respondendo enquanto copia.
const fs = require('node:fs'); const path = require('node:path'); const { Worker, isMainThread, workerData, parentPort } = require('node:worker_threads');
const NOME = /^bot-(?:(auto|antes)-)?\d{4}(?:-\d{2}){5}\.db$/; const GUARDA = { manual: 5, auto: 7, antes: 3 }; const tipoDe = (n) => NOME.exec(n)?.[1] ?? 'manual';
const tamanho = (f) => { try { return fs.statSync(f).size; } catch { return 0; } };

if (!isMainThread && workerData?.copias) {
  const { DatabaseSync } = require('node:sqlite'); const { JSONS } = require('./partida'); const { fazer, pasta, destino, arquivo } = workerData.copias;
  const conferir = (f) => { const s = new DatabaseSync(f, { readOnly: true }); try { const r = Object.values(s.prepare('PRAGMA quick_check(1)').get())[0]; if (r !== 'ok') throw new Error(`o arquivo está estragado: ${r}`); for (const t of ['config', 'casos']) if (!s.prepare("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = ?").get(t)) throw new Error('não é um banco deste bot'); } finally { s.close(); } };
  if (fazer === 'copiar') {
    const s = new DatabaseSync(path.join(pasta, 'bot.db')); try { s.exec('PRAGMA busy_timeout = 10000'); s.prepare('VACUUM INTO ?').run(destino); } finally { s.close(); } fs.chmodSync(destino, 0o600);
    const c = new DatabaseSync(destino); try { c.exec('CREATE TABLE copia_arquivos (nome TEXT PRIMARY KEY, dados TEXT)'); const p = c.prepare('INSERT INTO copia_arquivos VALUES (?, ?)'); for (const n of fs.readdirSync(pasta).filter((x) => JSONS.test(x))) p.run(n, fs.readFileSync(path.join(pasta, n), 'utf8')); } finally { c.close(); }
  }
  conferir(fazer === 'copiar' ? destino : arquivo); parentPort.postMessage('ok');
}
const noWorker = (d, prazo = 10 * 60_000) => new Promise((ok, erro) => { const w = new Worker(__filename, { workerData: { copias: d }, env: {}, execArgv: ['--disable-warning=ExperimentalWarning'] }); const t = setTimeout(() => { w.terminate(); erro(new Error('demorou demais')); }, prazo); w.once('message', () => { clearTimeout(t); ok(); }); w.once('error', (e) => { clearTimeout(t); erro(e); }); w.once('exit', () => { clearTimeout(t); erro(new Error('parou antes de terminar')); }); });

function criarCopias(ctx) {
  const pasta = path.join(ctx.pasta, 'copias'); let fazendo = null; const meio = path.join(pasta, 'fazendo.tmp'); const tirar = (f) => { for (const x of ['', '-journal', '-wal', '-shm']) fs.rmSync(f + x, { force: true }); };
  const listar = () => { try { return fs.readdirSync(pasta).filter((f) => NOME.test(f)).map((f) => { const s = fs.statSync(path.join(pasta, f)); return { nome: f, tipo: tipoDe(f), b: s.size, em: s.mtimeMs }; }).sort((a, b) => b.em - a.em || b.nome.localeCompare(a.nome)); } catch { return []; } };
  const espaco = () => { const b = tamanho(path.join(ctx.pasta, 'bot.db')) + tamanho(path.join(ctx.pasta, 'bot.db-wal')); try { const d = fs.statfsSync(ctx.pasta); return d.bavail * d.bsize > b * 2 + 50e6; } catch { return true; } };
  async function copiar(tipo) {
    if (!espaco()) throw Object.assign(new Error('Pouco espaço em disco para uma cópia.'), { status: 507, recusa: true }); fs.mkdirSync(pasta, { recursive: true, mode: 0o700 }); ctx.gravarContagem?.();
    const nome = `bot-${tipo === 'manual' ? '' : `${tipo}-`}${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}.db`; const final = path.join(pasta, nome); if (fs.existsSync(final)) throw Object.assign(new Error('Acabei de fazer uma cópia.'), { status: 409, recusa: true }); tirar(meio);
    // Só ganha o nome de cópia depois de conferida: um arquivo pela metade nunca aparece na lista.
    try { await noWorker({ fazer: 'copiar', pasta: ctx.pasta, destino: meio }); fs.renameSync(meio, final); } catch (e) { tirar(meio); throw e; } for (const x of listar().filter((y) => y.tipo === tipo).slice(GUARDA[tipo])) fs.rmSync(path.join(pasta, x.nome), { force: true }); return nome;
  }
  tirar(meio); // sobra de uma cópia cortada por um reinício
  return {
    pasta, listar, ocupado: () => Boolean(fazendo), caminho: (n) => { const f = path.join(pasta, n); return NOME.test(n) && fs.existsSync(f) ? f : null; }, conferir: (f) => noWorker({ fazer: 'conferir', arquivo: f }),
    fazer(tipo = 'manual') { if (fazendo && tipo === 'antes') return fazendo.catch(() => {}).then(() => this.fazer(tipo)); if (fazendo) return Promise.reject(Object.assign(new Error('Já há uma cópia sendo feita. Espere terminar.'), { status: 409, recusa: true })); fazendo = copiar(tipo).finally(() => { fazendo = null; }); return fazendo; },
    apagar(n) { const l = listar(); if (!l.some((x) => x.nome === n)) throw Object.assign(new Error('Cópia não encontrada.'), { status: 404, recusa: true }); if (l.length === 1) throw Object.assign(new Error('É a única cópia. Faça outra antes de apagar esta.'), { status: 409, recusa: true }); fs.rmSync(path.join(pasta, n), { force: true }); },
  };
}
module.exports = { criarCopias, NOME };
