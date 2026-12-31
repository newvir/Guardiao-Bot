// Servidores travados e bloqueados pelo responsável do bot. Travado: o bot fica no servidor, mas não responde nem reage. Bloqueado: sai e não volta.
const { DIA, cortar } = require('./util');
const PASSA = new Set(['guildDelete', 'guildCreate', 'guildAvailable', 'guildUnavailable']);
// Estas tarefas só devolvem o que o bot mudou (tirar punição no prazo, reabrir canal) ou limpam a memória. Parar deixaria gente presa.
const SEGUEM = new Set(['antinuke', 'antispam', 'arquivo', 'atendimento', 'backup', 'cargos', 'entrada', 'limpeza', 'moderacao', 'registros', 'servidor']);
const guildDe = (args) => { for (const x of args) { if (!x || typeof x !== 'object') continue; const id = x.guild?.id ?? x.guildId ?? x.message?.guildId ?? (x.constructor?.name === 'Guild' ? x.id : null) ?? x.first?.()?.guildId; if (id) return id; } return null; };

function criarTravas(ctx) {
  ctx.db.exec(`CREATE TABLE IF NOT EXISTS painel_travas (guild TEXT PRIMARY KEY, motivo TEXT, em INTEGER) WITHOUT ROWID; CREATE TABLE IF NOT EXISTS painel_bloqueios (guild TEXT PRIMARY KEY, nome TEXT, em INTEGER) WITHOUT ROWID;`);
  const travas = new Map(ctx.db.all('SELECT * FROM painel_travas').map((x) => [x.guild, x])); const { client } = ctx;
  // Para as outras tarefas, o servidor travado é como se não existisse.
  const abertos = { get cache() { return travas.size ? client.guilds.cache.filter((g) => !travas.has(g.id)) : client.guilds.cache; } };
  const guildas = Object.create(client.guilds, { cache: { get: () => abertos.cache } }); const clienteSem = Object.create(client, { guilds: { value: guildas } }); const semTravados = Object.create(ctx, { client: { value: clienteSem } });
  ctx.travas = {
    de: (gid) => travas.get(gid) ?? null,
    barra: (evento, args) => travas.size > 0 && !PASSA.has(evento) && travas.has(guildDe(args)),
    paraTarefa: (modulo) => (travas.size && !SEGUEM.has(modulo) ? semTravados : ctx),
    travar(gid, motivo) { const x = { guild: gid, motivo: cortar(motivo, 300), em: ctx.agora() }; ctx.db.run('INSERT OR REPLACE INTO painel_travas VALUES (?, ?, ?)', gid, x.motivo, x.em); travas.set(gid, x); },
    destravar(gid) {
      ctx.db.run('DELETE FROM painel_travas WHERE guild = ?', gid); travas.delete(gid);
      const v = ctx.verif(gid); if (v) { v.pausaAte = Math.max(v.pausaAte ?? 0, ctx.agora() + DIA); ctx.salvarVerif(gid, v); } // ninguém pôde se verificar: não expulsa todos de uma vez
    },
    bloqueados: () => ctx.db.all('SELECT * FROM painel_bloqueios ORDER BY em DESC'), bloqueado: (gid) => Boolean(ctx.db.get('SELECT 1 AS x FROM painel_bloqueios WHERE guild = ?', gid)),
    bloquear: (gid, nome) => ctx.db.run('INSERT OR REPLACE INTO painel_bloqueios VALUES (?, ?, ?)', gid, nome, ctx.agora()), desbloquear: (gid) => ctx.db.run('DELETE FROM painel_bloqueios WHERE guild = ?', gid),
    texto: (gid) => `O bot está pausado neste servidor pelo responsável por ele.${travas.get(gid)?.motivo ? `\n**Motivo:** ${travas.get(gid).motivo}` : ''}`,
  };
  const expulsar = async (g) => { if (!ctx.travas.bloqueado(g.id)) return; console.log(`[painel] saí de ${g.name}: está bloqueado`); await g.leave().catch((e) => console.error(`[painel] não consegui sair de ${g.id}: ${e.message}`)); };
  client.on('guildCreate', expulsar); client.on('botPronto', () => { for (const g of client.guilds.cache.values()) expulsar(g); }); // A trava fica mesmo se o bot sair: tirar e adicionar de novo não pode servir para escapar dela.
}
module.exports = { criarTravas, guildDe };
