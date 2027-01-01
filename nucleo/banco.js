// SQLite embutido no Node. IDs do Discord são sempre TEXT e datas são milissegundos (INTEGER).
const { DatabaseSync } = require('node:sqlite');

const ESQUEMA = `
CREATE TABLE IF NOT EXISTS config (guild TEXT, modulo TEXT, valor TEXT NOT NULL, PRIMARY KEY (guild, modulo));
CREATE TABLE IF NOT EXISTS casos (
  guild TEXT, numero INTEGER, usuario TEXT, autor TEXT, tipo TEXT, motivo TEXT, origem TEXT,
  criado_em INTEGER, expira_em INTEGER, anulado INTEGER DEFAULT 0, PRIMARY KEY (guild, numero));
CREATE INDEX IF NOT EXISTS casos_usuario ON casos (guild, usuario, criado_em);
CREATE TABLE IF NOT EXISTS temporarias (guild TEXT, usuario TEXT, tipo TEXT, expira_em INTEGER, caso INTEGER, PRIMARY KEY (guild, usuario, tipo));
CREATE TABLE IF NOT EXISTS comandos_servidor (guild TEXT PRIMARY KEY, resumo TEXT, ids TEXT);
CREATE TABLE IF NOT EXISTS quarentenas (guild TEXT, usuario TEXT, cargos TEXT NOT NULL, criado_em INTEGER, PRIMARY KEY (guild, usuario));
CREATE TABLE IF NOT EXISTS quarentena_canais (guild TEXT, usuario TEXT, canal TEXT, existia INTEGER, antes INTEGER, PRIMARY KEY (guild, usuario, canal));
`;

function abrirBanco(arquivo) {
  const sql = new DatabaseSync(arquivo);
  // NORMAL: com WAL, não espera o disco a cada gravação. Faltando luz, podem sumir os últimos segundos, mas o banco não estraga.
  sql.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;');
  sql.exec(ESQUEMA);
  const cache = new Map();
  const prep = (q) => { if (!cache.has(q)) cache.set(q, sql.prepare(q)); return cache.get(q); };
  let medida = null; const cron = (q, fn) => { if (!medida) return fn(); const t = performance.now(); try { return fn(); } finally { medida(q, performance.now() - t); } };
  return {
    sql, aoMedir: (fn) => { medida = fn; },
    exec: (q) => sql.exec(q),
    run: (q, ...p) => cron(q, () => prep(q).run(...p)),
    get: (q, ...p) => cron(q, () => prep(q).get(...p)),
    all: (q, ...p) => cron(q, () => prep(q).all(...p)),
    iterar: (q, ...p) => sql.prepare(q).iterate(...p), // para tabelas grandes, sem carregar tudo
    transacao(fn) { sql.exec('BEGIN'); try { const r = fn(); sql.exec('COMMIT'); return r; } catch (e) { sql.exec('ROLLBACK'); throw e; } },
    fechar: () => { cache.clear(); sql.close(); },
  };
}
module.exports = { abrirBanco };
