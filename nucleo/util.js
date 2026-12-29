const MIN = 60_000; const HORA = 60 * MIN; const DIA = 24 * HORA;
const cortar = (s, n) => { const t = String(s ?? ''); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
// "30s", "10m", "2h", "7d", "2sem", "1mes", "1a" e combinações como "1d12h" -> ms. Devolve null se inválido.
const UNIDADES = [[/^s(eg(undos?)?)?$/, 1000], [/^m(in(utos?)?)?$/, MIN], [/^h(oras?)?$/, HORA], [/^d(ias?)?$/, DIA], [/^sem(anas?)?$/, 7 * DIA], [/^m[eê]s(es)?$/, 30 * DIA], [/^a(nos?)?$/, 365 * DIA]];
function lerDuracao(txt) {
  const t = String(txt ?? '').normalize('NFC').toLowerCase().trim();
  if (!/^(\d{1,4}\s*[a-zê]+\s*(e\s+)?)+$/.test(t) || /\se$/.test(t)) return null;
  let total = 0;
  for (const [, n, u] of t.matchAll(/(\d{1,4})\s*([a-zê]+)/g)) { const x = UNIDADES.find(([re]) => re.test(u)); if (!x) return null; total += Number(n) * x[1]; }
  return total || null;
}
function textoDuracao(ms) {
  if (ms == null) return 'permanente';
  // Mostra até duas unidades ("1 hora e 30 minutos"): arredondar para uma só dizia "2 horas" num castigo de 90 minutos.
  const U = [[365 * DIA, 'ano', 'anos'], [DIA, 'dia', 'dias'], [HORA, 'hora', 'horas'], [MIN, 'minuto', 'minutos'], [1000, 's', 's']];
  const nome = (n, [, um, varios]) => `${n} ${n === 1 ? um : varios}`;
  for (let k = 0; k < U.length - 1; k++) {
    const menor = U[k + 1][0]; const t = Math.round(ms / menor) * menor; // pode subir de unidade: 59 min 59,9 s é 1 hora
    if (t < U[k][0]) continue;
    const resto = Math.round((t % U[k][0]) / menor);
    return nome(Math.floor(t / U[k][0]), U[k]) + (resto ? ` e ${nome(resto, U[k + 1])}` : '');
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
