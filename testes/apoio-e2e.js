// Ferramentas comuns dos testes de ponta a ponta com todos os módulos.
const assert = require('node:assert/strict');
const { montar, textoDe } = require('./discord-falso');

const MIN = 60_000; const HORA = 60 * MIN; const DIA = 24 * HORA;
const dormir = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
const usar = (op, fn) => async () => {
  const m = await montar({ ...op, antes: (d, g, pessoa) => ({ canais: [1, 2, 3, 4, 5, 6].map((n) => d.criarCanal(g, { nome: `c${n}` })), ...op.antes?.(d, g, pessoa) }) });
  m.bot.mods.mapa.get('registros').espera.ms = 60;
  m.gd = () => m.bot.client.guilds.cache.get(m.g.id);
  m.cfg = (mod, x) => (x ? m.ctx.salvarCfg(m.g.id, mod, x) : m.ctx.cfg(m.g.id, mod));
  m.instalar = async () => (await m.d.clicar(m.admin, await m.d.usarComando(m.admin, m.geral, 'instalar'), 'Instalar')).texto;
  m.lerCanal = async (chave, g = m.g) => { await m.d.quieto(); await dormir(90); await m.bot.mods.mapa.get('registros').descarregarTudo(); await m.d.quieto(); const id = m.ctx.cfg(g.id, 'geral')[chave]; return id ? m.d.msgsDe(id) : []; };
  m.logs = async (g) => (await m.lerCanal('canalLogs', g)).map(textoDe); m.alertas = async (g) => (await m.lerCanal('canalAlertas', g)).map(textoDe);
  m.casos = (u, g = m.g) => m.bot.db.all('SELECT * FROM casos WHERE guild = ? AND usuario = ? ORDER BY numero', g.id, u.id);
  m.ve = (u, c, p = 'ViewChannel') => m.d.tem(m.g, u.id, p, m.g.channels.get(c.id ?? c));
  try { await fn(m); } finally { await m.fechar(); }
};
// GET 10007/10026 é só o bot perguntando se a pessoa é membro ou está banida.
// "[interação] Error:" simples é recusa explicada ao usuário; TypeError e DiscordAPIError são defeito.
const defeitos = (m) => m.errosDoBot().filter((x) => !/^\[interação\] Error: /.test(x));
function limpo(m, { api = [] } = {}) {
  assert.deepEqual(m.d.erros.filter((e) => !api.includes(e.code) && !(e.metodo === 'GET' && [10007, 10026].includes(e.code))).map((e) => [e.metodo, e.rota, e.code, e.mensagem, JSON.stringify(e.detalhes), JSON.stringify(e.corpo)?.slice(0, 600)]), []);
  assert.deepEqual(defeitos(m).filter((x) => !api.length || !/DiscordAPIError|falhou|punir/.test(x)), []);
  assert.deepEqual(m.d.semResposta, []); assert.deepEqual(m.d.naoImplementadas, []);
}
const vezes = (l, re) => l.filter((x) => re.test(x)).length;
const foto = (g) => JSON.stringify([[...g.channels.values()].filter((c) => c.permission_overwrites).map((c) => [c.id, c.name, c.rate_limit_per_user, [...c.permission_overwrites].filter((o) => o.allow !== '0' || o.deny !== '0').sort((a, b) => (a.id > b.id ? 1 : -1))]), g.features, g.verification_level]);
const FOTO_GOLPE = Buffer.alloc(5000, 7);
const golpe = async (m, u, canais, { dados = FOTO_GOLPE, esperar = true } = {}) => { for (const [n, c] of canais.entries()) { try { await m.d.enviarMensagem(u, c, '', { anexos: [{ nome: `foto${n}.png`, dados, largura: 800, altura: 600 }], esperar: false }); } catch (e) { if (!/não está no servidor|Missing Permissions/.test(e.message)) throw e; } await dormir(5); } if (esperar) await m.d.quieto(120); };
const restantes = (m, u, canais) => canais.flatMap((c) => m.d.msgsDe(c, (x) => x.author.id === u.id));
module.exports = { MIN, HORA, DIA, dormir, usar, defeitos, limpo, vezes, foto, golpe, restantes };
