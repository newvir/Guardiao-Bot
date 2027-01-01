// Quanto tempo cada parte do bot leva: comandos, botões, eventos, tarefas, banco e pedidos ao Discord. Fica só na memória e zera ao reiniciar.
const { AsyncLocalStorage } = require('node:async_hooks'); const contexto = new AsyncLocalStorage();
/** Espera de propósito (a auditoria chega depois, a quarentena precisa aparecer): não conta como demora de quem chamou. */
const pausa = (ms) => new Promise((ok) => { const s = contexto.getStore(); const t = performance.now(); setTimeout(() => { if (s) s.parado += performance.now() - t; ok(); }, ms).unref(); });
const AUSENTE = new Set([10007, 10013, 10026]); // "não está no servidor", "não existe" e "não está banido" são respostas, não falhas
const LENTO = { comando: 3000, botao: 3000, evento: 3000, tarefa: 15_000, banco: 50, discord: 5000 }; const MAX = 600;
// Sem IDs nem chaves: senão cada canal viraria uma linha, e a chave do webhook apareceria no painel.
const rotaDe = (metodo, caminho) => `${metodo} ${String(caminho).split('?')[0].replace(/(webhooks|interactions)\/\d+\/[\w-]+/, '$1/:id/:chave').replace(/reactions\/[^/]+/, 'reactions/:emoji').replace(/invites\/[^/]+/, 'invites/:convite').replace(/\d{16,20}/g, ':id')}`;

function criarMedidas(ctx) {
  const mapa = new Map(); const lentos = []; let limites = { n: 0, ultimo: 0, rota: null, espera: 0 };
  function somar(tipo, nome, ms, falhou = false, onde = null) {
    const k = `${tipo}:${nome}`; let x = mapa.get(k); if (!x) { if (mapa.size >= MAX) return; x = { tipo, nome, n: 0, total: 0, pior: 0, falhas: 0, ultima: 0 }; mapa.set(k, x); }
    x.n++; x.total += ms; if (ms > x.pior) x.pior = ms; if (falhou) x.falhas++; x.ultima = Date.now();
    if (ms >= LENTO[tipo]) { lentos.push({ em: x.ultima, tipo, nome, ms: Math.round(ms), onde }); if (lentos.length > 60) lentos.shift(); }
  }
  async function medir(tipo, nome, fn, onde) { const t = performance.now(); const s = { parado: 0 }; let falhou = true; try { const r = await contexto.run(s, fn); falhou = false; return r; } catch (e) { if (tipo === 'discord' && AUSENTE.has(e?.code)) falhou = false; throw e; } finally { somar(tipo, nome, Math.max(0, performance.now() - t - s.parado), falhou, onde); } }
  ctx.db.aoMedir((q, ms) => somar('banco', q.replace(/\s+/g, ' ').trim().slice(0, 160), ms));
  const { rest } = ctx.client; const pedir = rest.request; rest.request = function pedirMedido(o) { return medir('discord', rotaDe(o.method, o.fullRoute), () => pedir.call(rest, o)); };
  rest.on('rateLimited', (d) => { limites = { n: limites.n + 1, ultimo: Date.now(), rota: rotaDe(d.method, d.route), espera: Math.max(d.retryAfter || 0, d.timeToReset || 0) }; });
  ctx.medidas = { medir, lista: () => [...mapa.values()].map((x) => ({ ...x, total: Math.round(x.total), media: Math.round((x.total / x.n) * 100) / 100, pior: Math.round(x.pior * 10) / 10 })), lentos: () => [...lentos].reverse(), limites: () => limites };
}
module.exports = { criarMedidas, rotaDe, pausa };
