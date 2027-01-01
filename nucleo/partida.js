// Roda antes de tudo, na primeira linha do index.js: termina a troca de versão ou de banco que o painel deixou pedida e, se o bot não subir, desfaz.
// Só usa o que vem com o Node e lê o banco daqui mesmo: uma versão quebrada não pode levar junto quem conserta.
const fs = require('node:fs'); const path = require('node:path'); const { execFileSync } = require('node:child_process');
const JSONS = /^\d{17,20}(\.permissoes)?\.json$/; // a verificação de cada servidor mora em arquivos ao lado do banco
const PRAZO = 5 * 60_000; const DIA = 86_400_000;

const ler = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
/** Escreve ao lado e troca de uma vez: faltar luz no meio não deixa o arquivo pela metade. */
function gravar(f, x) { const tmp = `${f}.novo`; const fd = fs.openSync(tmp, 'w', 0o600); try { fs.writeFileSync(fd, JSON.stringify(x)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); } fs.renameSync(tmp, f); }
const git = (raiz, ...a) => execFileSync('git', ['-C', raiz, '-c', 'core.hooksPath=/dev/null', ...a], { timeout: 120_000, stdio: 'pipe', env: { ...process.env, GIT_TERMINAL_PROMPT: '0', DISCORD_TOKEN: '', PAINEL_SENHA: '' } }).toString().trim();
const mover = (de, para) => { if (!fs.existsSync(de)) return false; fs.rmSync(para, { recursive: true, force: true }); fs.renameSync(de, para); return true; };

function partida(raiz, pasta = path.join(raiz, 'dados'), { sair = (c) => process.exit(c), log = (t) => console.log(`[partida] ${t}`) } = {}) {
  const arq = path.join(pasta, 'partida.json'); const arqFim = path.join(pasta, 'partida-fim.json'); let p = ler(arq); let relogio = null; let estourou = () => sair(1);
  const nova = path.join(pasta, 'nova'); const mods = path.join(raiz, 'node_modules'); const modsVelhos = path.join(pasta, 'modulos-antigos'); const antes = path.join(pasta, 'antes'); const banco = path.join(pasta, 'bot.db');
  const fase = (f) => { p = { ...p, fase: f }; gravar(arq, p); };
  const fim = (ok, motivo = '') => { const x = { tipo: p.tipo, ok, motivo, de: p.anterior ?? null, para: p.alvo ?? p.copia ?? null, em: Date.now() }; fs.rmSync(arq, { force: true }); p = null; clearTimeout(relogio); try { gravar(arqFim, x); } catch (e) { log(`não anotei o resultado: ${e.message}`); } }; // primeiro tira o pedido: disco cheio não pode prender o bot num laço

  const TROCA = {
    versao: {
      aplicar() {
        fase('aplicando'); git(raiz, 'checkout', '--', 'package-lock.json'); git(raiz, 'merge', '--ff-only', p.alvo);
        if (p.modulos) { if (!fs.existsSync(path.join(nova, 'node_modules'))) throw new Error('as bibliotecas novas sumiram'); mover(mods, modsVelhos); fs.renameSync(path.join(nova, 'node_modules'), mods); }
      },
      desfazer() { fs.rmSync(path.join(raiz, '.git', 'index.lock'), { force: true }); git(raiz, 'reset', '--hard', p.anterior);
        for (const x of git(raiz, 'diff', '--name-only', '--diff-filter=A', '-z', p.anterior, p.alvo).split('\0').filter(Boolean)) fs.rmSync(path.join(raiz, x), { force: true }); // se parou no meio do merge, os arquivos novos sobram, e um módulo solto seria carregado
        if (p.modulos && fs.existsSync(modsVelhos)) mover(modsVelhos, mods); },
      limpar() { fs.rmSync(nova, { recursive: true, force: true }); fs.rmSync(modsVelhos, { recursive: true, force: true }); try { git(raiz, 'worktree', 'prune'); } catch { /* só arrumação */ } },
    },
    banco: {
      // O -wal velho ao lado do banco novo desfaria a restauração calado: os dois saem juntos.
      aplicar() {
        const novo = path.join(pasta, 'restaurar.db'); if (!fs.existsSync(novo)) throw new Error('a cópia escolhida sumiu'); fs.mkdirSync(antes, { recursive: true, mode: 0o700 }); fase('aplicando');
        const { DatabaseSync } = require('node:sqlite'); const s = new DatabaseSync(novo); let arquivos = null;
        try { if (s.prepare("SELECT 1 AS x FROM sqlite_master WHERE name = 'copia_arquivos'").get()) { arquivos = s.prepare('SELECT nome, dados FROM copia_arquivos').all().filter((x) => JSONS.test(x.nome)); s.exec('DROP TABLE copia_arquivos'); } if (s.prepare("SELECT 1 AS x FROM sqlite_master WHERE name = 'comandos_servidor'").get()) s.exec('DELETE FROM comandos_servidor'); /* a lista no Discord pode ser outra: registra de novo */ } finally { s.close(); }
        if (fs.existsSync(banco)) { const v = new DatabaseSync(banco); try { v.exec('PRAGMA wal_checkpoint(TRUNCATE)'); } catch { /* segue: o -wal vai junto */ } finally { v.close(); } }
        for (const x of ['bot.db-wal', 'bot.db']) mover(path.join(pasta, x), path.join(antes, x)); fs.rmSync(`${banco}-shm`, { force: true });
        if (arquivos) { for (const n of fs.readdirSync(pasta).filter((x) => JSONS.test(x))) mover(path.join(pasta, n), path.join(antes, n)); fs.writeFileSync(path.join(antes, 'com-arquivos'), ''); for (const x of arquivos) fs.writeFileSync(path.join(pasta, x.nome), x.dados, { mode: 0o600 }); }
        // Os prazos da verificação também voltam no tempo. Um dia de pausa: ninguém é expulso por um prazo que já tinha mudado.
        for (const n of fs.readdirSync(pasta).filter((x) => /^\d{17,20}\.json$/.test(x))) { const f = path.join(pasta, n); const v = ler(f); if (v && typeof v === 'object' && !Array.isArray(v)) gravar(f, { ...v, pausaAte: Math.max(v.pausaAte ?? 0, Date.now() + DIA) }); }
        fs.renameSync(novo, banco);
      },
      desfazer() {
        if (fs.existsSync(path.join(antes, 'bot.db'))) { for (const x of ['', '-wal', '-shm']) fs.rmSync(`${banco}${x}`, { force: true }); mover(path.join(antes, 'bot.db-wal'), `${banco}-wal`); mover(path.join(antes, 'bot.db'), banco); }
        if (fs.existsSync(path.join(antes, 'com-arquivos'))) for (const n of fs.readdirSync(pasta).filter((x) => JSONS.test(x))) fs.rmSync(path.join(pasta, n), { force: true });
        fs.rmSync(path.join(antes, 'com-arquivos'), { force: true }); // daqui em diante só devolve: se parar e repetir, não apaga o que já voltou
        if (fs.existsSync(antes)) for (const n of fs.readdirSync(antes).filter((x) => JSONS.test(x))) mover(path.join(antes, n), path.join(pasta, n));
      },
      limpar() { for (const x of [antes, path.join(pasta, 'restaurar.db'), path.join(pasta, 'restaurar.db-wal'), path.join(pasta, 'restaurar.db-shm')]) fs.rmSync(x, { recursive: true, force: true }); },
    },
  };
  function desfazer(motivo) {
    const t = TROCA[p.tipo]; log(`não deu certo (${motivo}). Voltando ao que estava.`);
    // Se nem desfazer der certo, para de tentar: ficar reiniciando para sempre seria pior.
    try { t.desfazer(); t.limpar(); fim(false, motivo); } catch (e) { fim(false, `${motivo}. Também não consegui desfazer: ${String(e.stderr || e.message).slice(0, 300)}`); }
  }

  if (p && TROCA[p.tipo]) {
    const era = p.tipo; let sai = false;
    if (p.fase === 'aplicar') { log(era === 'versao' ? 'colocando a versão nova' : 'colocando a cópia do banco'); try { TROCA[era].aplicar(); fase('provar'); } catch (e) { desfazer(String(e.stderr || e.message).trim().slice(0, 300)); } sai = era === 'versao'; } // este index.js já é o velho: recomeça para carregar tudo da mesma versão
    else if (p.fase === 'aplicando') { desfazer('a troca parou no meio'); sai = era === 'versao'; } else if (p.fase === 'provando') { desfazer(era === 'versao' ? 'a versão nova não conseguiu ligar' : 'o bot não ligou com essa cópia'); sai = era === 'versao'; }
    if (sai) { sair(1); return { confirmar() {}, adiar() {}, aoEstourar() {}, pendente: () => false }; }
    if (p?.fase === 'provar') { try { fase('provando'); } catch (e) { log(`não anotei a prova: ${e.message}`); } relogio = setTimeout(() => { log('o bot não ficou pronto em 5 minutos'); estourou(); }, PRAZO); relogio.unref(); }
  } else if (p) fs.rmSync(arq, { force: true });
  return {
    /** O bot ligou: a troca valeu. */
    confirmar() { if (p?.fase !== 'provando') return null; const t = p.tipo; fim(true); try { TROCA[t].limpar(); } catch (e) { log(`sobraram arquivos da troca: ${e.message}`); } log(t === 'versao' ? 'versão nova no ar' : 'banco restaurado'); return ler(arqFim); },
    /** Desligou por outro motivo (internet fora, pedido da pessoa): a próxima partida prova de novo. */
    adiar() { if (p?.fase === 'provando') { const n = (p.adiadas ?? 0) + 1; if (n > 30) return; p.adiadas = n; fase('provar'); } clearTimeout(relogio); },
    aoEstourar(fn) { estourou = fn; },
    pendente: () => Boolean(p),
  };
}
module.exports = { partida, gravar, ler, JSONS };
