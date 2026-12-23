// Cálculo de permissões feito à parte do discord.js, para não repetir um eventual erro dele.
const { PermissionFlagsBits: P } = require('discord-api-types/v10');
const TUDO = Object.values(P).reduce((a, b) => a | b, 0n);
const VOZ = [2, 13]; const THREADS = [10, 11, 12];
const bits = (x) => (Array.isArray(x) ? x.reduce((a, n) => a | (typeof n === 'bigint' ? n : P[n]), 0n) : BigInt(x ?? 0));

function base(g, uid) {
  if (uid === g.owner_id) return TUDO;
  const m = g.members.get(uid);
  if (!m) return 0n;
  let p = bits(g.roles.get(g.id).permissions);
  for (const r of m.roles) p |= bits(g.roles.get(r)?.permissions);
  return p & P.Administrator ? TUDO : p;
}
// agora: para saber se o castigo (timeout) ainda vale
function doGuild(g, uid, agora) {
  const p = base(g, uid);
  return p !== TUDO && Date.parse(g.members.get(uid)?.communication_disabled_until ?? 0) > agora ? p & (P.ViewChannel | P.ReadMessageHistory) : p;
}
function doCanal(g, uid, canal, agora) {
  let p = base(g, uid);
  if (p === TUDO) return p;
  const m = g.members.get(uid);
  if (!m) return 0n;
  const thread = THREADS.includes(canal.type);
  const c = thread ? g.channels.get(canal.parent_id) : canal;
  const ow = new Map((c.permission_overwrites ?? []).map((o) => [o.id, o]));
  const aplicar = (a, d) => { p = (p & ~d) | a; };
  const t = ow.get(g.id); if (t) aplicar(bits(t.allow), bits(t.deny));
  let a = 0n; let d = 0n;
  for (const r of m.roles) { const o = ow.get(r); if (o) { a |= bits(o.allow); d |= bits(o.deny); } }
  aplicar(a, d);
  const eu = ow.get(uid); if (eu) aplicar(bits(eu.allow), bits(eu.deny));
  if (Date.parse(m.communication_disabled_until ?? 0) > agora) p &= P.ViewChannel | P.ReadMessageHistory;
  if (!(p & P.ViewChannel)) return 0n;
  if (VOZ.includes(c.type) && !(p & P.Connect)) return P.ViewChannel; // negar Conectar nega o resto do canal de voz
  if (!(p & (thread ? P.SendMessagesInThreads : P.SendMessages))) p &= ~(P.MentionEveryone | P.SendTTSMessages | P.AttachFiles | P.EmbedLinks);
  if (canal.type === 12 && !canal._membros.has(uid) && !(p & P.ManageThreads)) return 0n;
  return p;
}
// > 0 se o cargo a está acima do b. Empate de posição: o mais antigo fica acima.
const comparar = (a, b) => (a.position !== b.position ? a.position - b.position : BigInt(b.id) > BigInt(a.id) ? 1 : -1);
const maisAlto = (g, uid) => [...(g.members.get(uid)?.roles ?? [])].map((r) => g.roles.get(r)).filter(Boolean).reduce((a, b) => (comparar(a, b) >= 0 ? a : b), g.roles.get(g.id));
const abaixo = (g, uid, cargo) => uid === g.owner_id || (cargo.id !== maisAlto(g, uid).id && comparar(maisAlto(g, uid), cargo) > 0);
const podeAgirSobre = (g, ator, alvo) => alvo !== g.owner_id && (ator === g.owner_id || abaixo(g, ator, maisAlto(g, alvo)));
module.exports = { P, TUDO, VOZ, THREADS, bits, base, doGuild, doCanal, comparar, maisAlto, abaixo, podeAgirSobre };
