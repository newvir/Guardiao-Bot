const MIN = 60_000; const HORA = 60 * MIN; const DIA = 24 * HORA;
const cortar = (s, n) => { const t = String(s ?? ''); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
// "10m", "2h", "7d", "2sem", "1a" -> ms. Devolve null se inválido.
function lerDuracao(txt) {
  const m = /^\s*(\d{1,4})\s*(min|m|h|d|sem|a)\s*$/i.exec(txt ?? '');
  if (!m || !Number(m[1])) return null;
  return Number(m[1]) * { m: MIN, min: MIN, h: HORA, d: DIA, sem: 7 * DIA, a: 365 * DIA }[m[2].toLowerCase()];
}
function textoDuracao(ms) {
  if (ms == null) return 'permanente';
  for (const [v, um, varios] of [[365 * DIA, 'ano', 'anos'], [DIA, 'dia', 'dias'], [HORA, 'hora', 'horas'], [MIN, 'minuto', 'minutos']]) {
    if (ms >= v) { const n = Math.round(ms / v); return `${n} ${n === 1 ? um : varios}`; }
  }
  return `${Math.max(1, Math.round(ms / 1000))} s`;
}
const quando = (ms, estilo = 'f') => `<t:${Math.floor(ms / 1000)}:${estilo}>`;
// Tira acentos, letras parecidas de outros alfabetos, leet e símbolos, para comparar nomes e palavras.
const PARECIDAS = { а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', х: 'x', у: 'y', і: 'i', ѕ: 's', 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' };
const normalizar = (s) => [...String(s ?? '').normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f\u200b-\u200f\u2060\ufeff]/g, '')]
  .map((c) => PARECIDAS[c] ?? c).join('');
// O Discord responde em inglês; estes dois são os que a equipe consegue resolver.
const explicar = (e) => ({ 50013: 'o Discord recusou por falta de permissão (confira meu cargo e a posição dele)', 50001: 'não tenho acesso a esse canal' })[e?.code] ?? e?.message ?? String(e);
module.exports = { explicar, MIN, HORA, DIA, cortar, lerDuracao, textoDuracao, quando, normalizar };
