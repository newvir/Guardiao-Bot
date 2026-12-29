// Uma vez por dia, apaga do disco o que ninguém usa mais e devolve o espaço do banco. Mensagens do Discord e cópias de segurança não passam por aqui.
const fs = require('node:fs'); const path = require('node:path');
const { HORA, DIA } = require('../nucleo/util');

const conf = (ctx, g) => ctx.cfg(g, 'limpeza'); const listar = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }); } catch { return []; } };
const idadeDe = (f) => { try { return Date.now() - fs.statSync(f).mtimeMs; } catch { return 0; } }; // pelo relógio do computador, o mesmo que datou o arquivo
const tam = (n) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${(n / 1e6).toFixed(1).replace('.', ',')} MB`);
const pesoDe = (f) => { try { const s = fs.statSync(f); return s.isDirectory() ? listar(f).reduce((t, x) => t + pesoDe(path.join(f, x.name)), 0) : s.size; } catch { return 0; } };
const apagar = (f, soma) => { const n = pesoDe(f); try { fs.rmSync(f, { recursive: true, force: true }); soma.n++; soma.bytes += n; } catch (e) { console.error(`[limpeza] ${path.basename(f)}: ${e.message}`); } }; // no Windows, um arquivo aberto não sai agora: fica para amanhã

// Há quantos dias a pessoa (ou o servidor inteiro, com usuario = '') sumiu. Conta desde a primeira vez que a limpeza notou.
function sumiuHa(ctx, guild, usuario, sumiu) {
  if (!sumiu) { ctx.db.run('DELETE FROM limpeza_ausentes WHERE guild = ? AND usuario = ?', guild, usuario); return 0; }
  ctx.db.run('INSERT OR IGNORE INTO limpeza_ausentes VALUES (?, ?, ?)', guild, usuario, ctx.agora()); return ctx.agora() - ctx.db.get('SELECT desde FROM limpeza_ausentes WHERE guild = ? AND usuario = ?', guild, usuario).desde;
}
async function quemSaiu(guild, ids) { // null: não deu para saber, então não apaga nada
  const fora = new Set(); for (let k = 0; k < ids.length; k += 100) { const l = ids.slice(k, k + 100); const m = await guild.members.fetch({ user: l }).catch(() => null); if (!m) return null; for (const id of l) if (!m.has(id)) fora.add(id); } return fora;
}

async function varrer(ctx) {
  const { pasta, client, db } = ctx; const porServidor = new Map(); const soma = (g) => { if (!porServidor.has(g)) porServidor.set(g, { exportacoes: { n: 0, bytes: 0 }, fundos: { n: 0, bytes: 0 }, sobras: { n: 0, bytes: 0 } }); return porServidor.get(g); };
  const raiz = listar(pasta).filter((x) => x.isFile()).map((x) => x.name); const perfis = new Map(); for (const nome of raiz) { const m = /^perfil-(\d+)-(\d+)\.png$/.exec(nome); if (m) (perfis.get(m[1]) ?? perfis.set(m[1], []).get(m[1])).push(m[2]); }
  const exp = path.join(pasta, 'exportacoes'); const audios = path.join(pasta, 'recepcao'); const donos = new Set([...perfis.keys(), ...raiz.map((n) => /^fundo-(\d+)\.png$/.exec(n)?.[1]).filter(Boolean), ...listar(exp).map((x) => x.name).filter((n) => /^\d+$/.test(n)), ...listar(audios).map((x) => /^(\d+)\.ogg$/.exec(x.name)?.[1]).filter(Boolean)]);
  for (const g of donos) {
    const c = conf(ctx, g); const guild = client.guilds.cache.get(g); if (!c.ativo) continue; const s = soma(g);
    // Servidor fora do ar no Discord continua na lista: aqui só entra o que tirou o bot.
    if (!guild) { if (sumiuHa(ctx, g, '', true) >= c.diasFundos * DIA) { for (const u of perfis.get(g) ?? []) apagar(path.join(pasta, `perfil-${g}-${u}.png`), s.fundos); for (const f of [path.join(pasta, `fundo-${g}.png`), path.join(audios, `${g}.ogg`)]) if (fs.existsSync(f)) apagar(f, s.fundos); if (fs.existsSync(path.join(exp, g))) apagar(path.join(exp, g), s.exportacoes); db.run('DELETE FROM limpeza_ausentes WHERE guild = ?', g); } continue; }
    sumiuHa(ctx, g, '', false); if (guild.available === false) continue;
    const ids = perfis.get(g) ?? []; const fora = ids.length ? await quemSaiu(guild, ids) : null; if (fora) for (const u of ids) if (sumiuHa(ctx, g, u, fora.has(u)) >= c.diasFundos * DIA) { apagar(path.join(pasta, `perfil-${g}-${u}.png`), s.fundos); sumiuHa(ctx, g, u, false); }
    const inicio = db.get('SELECT valor FROM limpeza_estado WHERE chave = ?', 'inicio').valor;
    for (const x of listar(path.join(exp, g))) {
      const f = path.join(exp, g, x.name); const and = /^em-andamento-(\d+)$/.exec(x.name); if (and) { if (db.get('SELECT estado FROM arquivo_exportacoes WHERE id = ?', Number(and[1]))?.estado !== 'rodando' && idadeDe(f) > DIA) apagar(f, s.sobras); continue; }
      if (x.name.endsWith('.parcial')) { if (idadeDe(f) > DIA) apagar(f, s.sobras); continue; } const m = /-(\d+)\.zip$/.exec(x.name); if (!m) continue;
      const l = db.get('SELECT resultado FROM arquivo_exportacoes WHERE id = ? AND guild = ?', Number(m[1]), g); const dias = prazo(c, /Enviada na sua DM/.test(l?.resultado ?? '')); // exportações de antes desta versão não avisavam do prazo: contam a partir da atualização
      if (idadeDe(f) >= dias * DIA && ctx.agora() - inicio >= dias * DIA) apagar(f, s.exportacoes);
    }
  }
  const geral = { n: 0, bytes: 0 }; for (const n of raiz) { const f = path.join(pasta, n); const a = /^anuncio-(\d+)$/.exec(n); if (idadeDe(f) > DIA && (n.endsWith('.tmp') || (a && !db.get('SELECT 1 AS x FROM comunidade_anuncios WHERE id = ?', Number(a[1]))))) apagar(f, geral); } for (const x of listar(audios)) if (x.name.endsWith('.novo') && idadeDe(path.join(audios, x.name)) > DIA) apagar(path.join(audios, x.name), geral);
  for (const [g, s] of porServidor) { const guild = client.guilds.cache.get(g); const t = [['exportação antiga', 'exportações antigas', s.exportacoes], ['fundo de perfil de quem saiu', 'fundos de perfil de quem saiu', s.fundos], ['sobra de exportação', 'sobras de exportação', s.sobras]].filter(([, , x]) => x.n).map(([um, varios, x]) => `• ${x.n} ${x.n === 1 ? um : varios} (${tam(x.bytes)})`); if (t.length && guild) await ctx.log(guild, 'Limpeza automática', `Apaguei da máquina do bot:\n${t.join('\n')}\n\nPrazos: \`/config\` > **Limpeza**.`); }
  return { porServidor, geral };
}
const prazo = (c, enviada) => (enviada ? c.diasExportacao : Math.max(30, c.diasExportacao)); // sem a cópia na DM, este é o único arquivo do dono

// Apagar linhas não diminui o arquivo do banco. Só refaz quando vale a pena, porque o bot espera enquanto isso.
function compactar(ctx) {
  const n = (p) => Object.values(ctx.db.get(`PRAGMA ${p}`))[0]; const total = n('page_count') * n('page_size'); const livre = n('freelist_count') * n('page_size'); if (livre < limites.livre || livre < total * 0.3) return 0;
  try { const d = fs.statfsSync(ctx.pasta); if (d.bavail * d.bsize < total * 2.2) return 0; ctx.db.exec('VACUUM'); ctx.db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); return total - n('page_count') * n('page_size'); } catch (e) { console.error(`[limpeza] banco: ${e.message}`); return 0; }
}
const limites = { livre: 20e6 };

async function diaria(ctx) {
  const ultima = ctx.db.get('SELECT valor FROM limpeza_estado WHERE chave = ?', 'ultima')?.valor ?? 0; if (ctx.agora() - ultima < DIA) return; ctx.db.run('INSERT OR REPLACE INTO limpeza_estado VALUES (?, ?)', 'ultima', ctx.agora());
  await varrer(ctx); const n = compactar(ctx); if (n) console.log(`Banco compactado: ${tam(n)} a menos.`);
}

module.exports = {
  nome: 'limpeza', titulo: 'Limpeza', prefixo: 'lz', descricao: 'Apaga da máquina do bot os arquivos que ninguém usa mais.',
  padrao: { ativo: true, diasExportacao: 7, diasFundos: 30 },
  campos: [
    { chave: 'ativo', nome: 'Limpeza automática', tipo: 'bool', dica: 'Uma vez por dia. Não mexe em mensagens nem nos backups.' },
    { chave: 'diasExportacao', nome: 'Dias guardando exportações', tipo: 'numero', min: 1, max: 365, dica: 'ZIPs do /arquivo exportar. Os que não couberam na DM ficam pelo menos 30 dias.' },
    { chave: 'diasFundos', nome: 'Dias guardando o fundo de quem saiu', tipo: 'numero', min: 1, max: 365, dica: 'Se a pessoa voltar antes, nada é apagado.' },
  ],
  esquema: 'CREATE TABLE IF NOT EXISTS limpeza_ausentes (guild TEXT, usuario TEXT, desde INTEGER, PRIMARY KEY (guild, usuario)) WITHOUT ROWID; CREATE TABLE IF NOT EXISTS limpeza_estado (chave TEXT PRIMARY KEY, valor INTEGER) WITHOUT ROWID;',
  comandos: [],
  preparar(ctx) {
    ctx.db.run('INSERT OR IGNORE INTO limpeza_estado VALUES (?, ?)', 'inicio', ctx.agora());
    ctx.prazoExportacao = (g, enviada) => { const c = conf(ctx, g); return c.ativo ? `\nEssa cópia é apagada sozinha em ${prazo(c, enviada)} dias.${enviada ? '' : ' **Guarde em outro lugar antes disso.**'}` : ''; };
  },
  tarefas: [{ cada: HORA, fn: diaria }],
  varrer, compactar, diaria, limites,
};
