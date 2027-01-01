// Atualiza o bot a partir do repositório de onde ele veio. A versão nova é montada e testada ao lado; a troca de verdade acontece na próxima partida (partida.js).
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const { execFile } = require('node:child_process'); const { gravar } = require('./partida');
const MB = 1048576; const SHA = /^[0-9a-f]{40}$/; const falha = (m, status = 409) => Object.assign(new Error(m), { status, recusa: true });
const ambiente = () => ({ PATH: `${path.dirname(process.execPath)}${path.delimiter}${process.env.PATH ?? ''}`, HOME: os.homedir(), LANG: 'C.UTF-8', GIT_TERMINAL_PROMPT: '0', GIT_SSH_COMMAND: 'ssh -oBatchMode=yes', ...Object.fromEntries(['HTTPS_PROXY', 'NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE', 'GIT_SSL_CAINFO'].filter((k) => process.env[k]).map((k) => [k, process.env[k]])) }); // sem token nem senha
const rodar = (cmd, args, op = {}) => new Promise((ok, erro) => { execFile(cmd, args, { timeout: 60_000, maxBuffer: 4 * MB, env: ambiente(), ...op }, (e, s, err) => { if (!e) return ok(String(s).trim()); const t = String(err || s || e.message).trim(); erro(falha(/dubious ownership|insufficient permission|Permission denied/i.test(t) ? 'A pasta do bot tem arquivos de outro usuário. Rode uma vez na VPS: chown -R guardiao: /home/guardiao/bot' : e.killed ? 'Demorou demais e parei.' : t.split('\n').slice(-6).join('\n').slice(0, 600), 502)); }); });
const disponivel = () => { try { return Number(/MemAvailable:\s+(\d+)/.exec(fs.readFileSync('/proc/meminfo', 'utf8'))[1]) * 1024; } catch { return os.freemem(); } };

function criarAtualizar({ raiz, pasta }) {
  const git = (...a) => rodar('git', ['-C', raiz, '-c', 'core.hooksPath=/dev/null', ...a]); const nova = path.join(pasta, 'nova'); let ultima = null;
  const temGit = () => Boolean(raiz) && fs.existsSync(path.join(raiz, '.git'));
  const atual = async () => { if (!temGit()) return null; const [sha, texto, em] = (await git('log', '-1', '--format=%H%x1f%s%x1f%ct')).split('\x1f'); return { sha, texto, em: Number(em) * 1000 }; };
  async function procurar() {
    if (!temGit()) throw falha('Esta cópia do bot não veio do GitHub com "git clone", então não sei de onde atualizar.'); await git('fetch', '--quiet', '--no-tags'); const alvo = await git('rev-parse', '@{upstream}').catch(() => { throw falha('Não sei de qual lugar do GitHub atualizar. Na VPS: git branch --set-upstream-to=origin/main'); });
    const a = await atual(); const mudancas = (await git('log', '--no-merges', '-50', '--format=%H%x1f%s%x1f%ct', `HEAD..${alvo}`)).split('\n').filter(Boolean).map((l) => { const [sha, texto, em] = l.split('\x1f'); return { sha, texto, em: Number(em) * 1000 }; });
    const anda = await git('merge-base', '--is-ancestor', 'HEAD', alvo).then(() => true, () => false); ultima = { em: Date.now(), atual: a, alvo, ha: alvo !== a.sha && !(await git('merge-base', '--is-ancestor', alvo, 'HEAD').then(() => true, () => false)), mudancas, anda }; return ultima;
  }
  const limpar = async () => { fs.rmSync(nova, { recursive: true, force: true }); fs.rmSync(path.join(pasta, 'teste-versao'), { recursive: true, force: true }); await git('worktree', 'prune').catch(() => {}); };
  /** Monta e testa. Não mexe no que está rodando: se falhar aqui, nada mudou. */
  async function preparar(alvo, passo) {
    if (!SHA.test(alvo ?? '')) throw falha('Procure a versão nova antes.', 400); passo('Conferindo a pasta do bot'); const u = await procurar(); if (u.alvo !== alvo) throw falha('Saiu uma versão ainda mais nova. Veja o que mudou e confirme de novo.'); if (!u.ha) throw falha('Você já está na versão mais nova.'); if (!u.anda) throw falha('O histórico do GitHub foi refeito e não dá para só avançar. Isso se resolve na VPS.');
    const sujos = (await git('status', '--porcelain', '--untracked-files=no')).split('\n').map((l) => l.trim().split(/\s+/).slice(1).join(' ')).filter((x) => x && x !== 'package-lock.json'); if (sujos.length) throw falha(`Há arquivos mudados à mão na VPS, e a atualização passaria por cima: ${sujos.slice(0, 5).join(', ')}.`);
    const soltos = (await git('diff', '--name-only', '--diff-filter=A', '-z', 'HEAD', alvo)).split('\0').filter((x) => x && fs.existsSync(path.join(raiz, x))); if (soltos.length) throw falha(`Estes arquivos já existem na VPS e a versão nova também traz: ${soltos.slice(0, 5).join(', ')}.`);
    const modulos = (await git('diff', '--name-only', 'HEAD', alvo, '--', 'package.json', 'package-lock.json')) !== ''; const ram = disponivel(); if (ram < (modulos ? 220 : 130) * MB) throw falha(`Pouca memória livre agora (${Math.round(ram / MB)} MB). Tente daqui a pouco ou reinicie o bot antes.`); const d = fs.statfsSync(pasta); if (d.bavail * d.bsize < 400 * MB) throw falha('Preciso de pelo menos 400 MB livres no disco.');
    try {
      await limpar(); fs.rmSync(path.join(pasta, 'modulos-antigos'), { recursive: true, force: true }); passo('Baixando a versão nova'); await git('worktree', 'add', '--detach', '--force', nova, alvo); const mods = path.join(nova, 'node_modules');
      if (modulos) { passo('Instalando as bibliotecas novas'); const npm = path.join(path.dirname(process.execPath), 'npm'); await rodar(fs.existsSync(npm) ? npm : 'npm', ['ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: nova, timeout: 8 * 60_000, env: { ...ambiente(), NODE_OPTIONS: '--max-old-space-size=300' } }); fs.mkdirSync(mods, { recursive: true }); } else fs.symlinkSync(path.join(raiz, 'node_modules'), mods, 'dir');
      passo('Testando se a versão nova abre'); const t = path.join(pasta, 'teste-versao'); fs.mkdirSync(t, { recursive: true }); await rodar(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(__dirname, 'conferir-versao.js'), nova, t], { cwd: nova }).catch((e) => { throw falha(`A versão nova não abriu, então não troquei nada.\n${e.message}`); }); fs.rmSync(t, { recursive: true, force: true }); return { tipo: 'versao', fase: 'aplicar', anterior: u.atual.sha, alvo, modulos, em: Date.now() };
    } catch (e) { await limpar(); throw e; }
  }
  return { atual, procurar, preparar, limpar, ultima: () => ultima, pedir: (x) => gravar(path.join(pasta, 'partida.json'), x) };
}
module.exports = { criarAtualizar, disponivel };
