// Troca o token e a senha do painel dentro do arquivo .env, sem mexer nas outras linhas. O valor entra, mas nunca sai daqui.
const fs = require('node:fs');
const NOMES = new Set(['DISCORD_TOKEN', 'PAINEL_SENHA', 'PRESENCAS']);

function gravarEnv(arquivo, nome, valor) {
  if (!NOMES.has(nome)) throw new Error(`Não mexo em ${nome}.`);
  if (/[\r\n\0'"`\\]/.test(valor)) throw new Error('Não use aspas, barra invertida nem quebra de linha.');
  if (nome === 'PRESENCAS' && !/^[01]$/.test(valor)) throw new Error('PRESENCAS só aceita 0 ou 1.');
  let velho = ''; try { velho = fs.readFileSync(arquivo, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const linha = `${nome}='${valor}'`; const re = new RegExp(`^\\s*(?:export\\s+)?${nome}\\s*=`); const linhas = velho.replace(/\r\n/g, '\n').replace(/\n+$/, '').split('\n'); let pos = -1; linhas.forEach((l, k) => { if (re.test(l)) pos = k; }); // repetida: a última é a que vale
  const novas = linhas.filter((l, k) => !re.test(l) || k === pos).map((l) => (re.test(l) ? linha : l)); if (pos < 0) novas.push(linha);
  // Escreve ao lado e troca de uma vez: faltar luz no meio não pode deixar o .env pela metade.
  const tmp = `${arquivo}.novo`; try { fs.rmSync(tmp, { force: true }); fs.writeFileSync(tmp, `${novas.join('\n').replace(/^\n+/, '')}\n`, { mode: 0o600, flag: 'wx' }); fs.renameSync(tmp, arquivo); } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
}
/** O número do bot fica na primeira parte do token. */
const botDoToken = (t) => { const id = Buffer.from(String(t ?? '').split('.')[0], 'base64url').toString('latin1'); return /^\d{16,20}$/.test(id) ? id : null; };
module.exports = { gravarEnv, botDoToken };
