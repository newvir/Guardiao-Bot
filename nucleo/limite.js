// Limites do Discord. Pausa curta: a biblioteca espera sozinha. Pausa longa para criar canal ou cargo (pode passar de um dia): desiste na hora e diz quando libera, em vez de ficar parado.
const ESPERA_MAX = 90_000;
class LimiteDiscord extends Error { constructor(ms) { super(`O Discord limitou o bot por enquanto. Libera em ${ms < 3600e3 ? `${Math.ceil(ms / 60e3)} min` : `cerca de ${Math.max(1, Math.ceil(ms / 3600e3 - 0.05))} h`}`); this.name = 'LimiteDiscord'; this.espera = ms; } }
const eLimite = (texto) => /O Discord limitou o bot/.test(texto);
/** ctx.limitado(guildId): quando o Discord volta a aceitar criações neste servidor, ou 0. */
function vigiar(ctx) {
  const ate = new Map(); ctx.limitado = (g) => { const n = ate.get(g) ?? 0; if (n > ctx.agora()) return n; ate.delete(g); return 0; };
  return (d) => { const ms = Math.max(d.retryAfter || 0, d.timeToReset || 0, d.sublimitTimeout || 0); if (ms > ESPERA_MAX && !d.global && /^\/guilds\/:id\/emojis/.test(d.route)) throw new LimiteDiscord(ms); /* limite só dos emojis: não pausa canais e cargos */ if (ms <= ESPERA_MAX || d.global || String(d.method).toUpperCase() !== 'POST' || !/^\/guilds\/:id\/(roles|channels)$/.test(d.route)) return false; ate.set(d.majorParameter, ctx.agora() + ms); throw new LimiteDiscord(ms); };
}
module.exports = { vigiar, eLimite, LimiteDiscord, ESPERA_MAX };
