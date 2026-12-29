// Datas escritas por pessoas: "2h", "18:30", "amanhã 9h", "25/12 18:30", "25/12/2027". No fuso do servidor.
const { MIN, DIA, lerDuracao } = require('./util');
const { deslocamento, local, data, diaDe } = require('./contagem');
const paraMs = (tz, dia, h, mi) => { const l = dia * DIA + (h * 60 + mi) * MIN; const t = l - deslocamento(tz, l); return l - deslocamento(tz, t); };
/** Devolve o horário em ms, ou null se não entendeu ou se já passou. */
function lerQuando(tz, txt, agora) {
  const cru = String(txt ?? '').normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ').replace(/^(em|daqui a|daqui) /, ''); const t = cru.replace(/(^| )[àa]s /g, '$1');
  const dur = cru === t ? lerDuracao(t) : null; if (dur) return agora + dur; // "9h" é daqui a 9 horas; "às 9h" é o horário
  const m = /^(?:(hoje|amanh[ãa])|(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?)?\s*(?:(\d{1,2})(?::(\d{2})|h(\d{2})?))?$/.exec(t); if (!t || !m) return null;
  const [, palavra, d, mes, ano, h, m1, m2] = m; const hora = h == null ? 9 : Number(h); const min = Number(m1 ?? m2 ?? 0); if (hora > 23 || min > 59) return null;
  const hoje = local(tz, agora).dia; let dia = hoje;
  if (palavra?.startsWith('amanh')) dia = hoje + 1;
  if (d) {
    const existe = (a) => { const x = data(diaDe(a, mes - 1, Number(d))); return x.d === Number(d) && x.m === mes - 1; }; const a = Number(ano ?? data(hoje).a); if (!existe(a)) return null;
    dia = diaDe(a, mes - 1, Number(d)); if (!ano && paraMs(tz, dia, hora, min) <= agora) { if (!existe(a + 1)) return null; dia = diaDe(a + 1, mes - 1, Number(d)); }
  }
  let r = paraMs(tz, dia, hora, min); if (!palavra && !d && r <= agora) r = paraMs(tz, dia + 1, hora, min); // "9h", já passou das 9: é amanhã
  return r > agora ? r : null;
}
module.exports = { lerQuando, paraMs };
