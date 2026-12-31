// Outros bots (música, enquetes...): com a verificação ligada, quem não tem o cargo de verificado não vê canal, e bot não se verifica.
// Um cargo próprio, que nenhuma pessoa recebe, devolve a eles o que os membros já podem em cada canal.
const { ChannelType: C, PermissionFlagsBits: P, OverwriteType: T } = require('discord.js');
const NOME = 'Bots (verificação)'; const NOMES = { ViewChannel: 'ver', SendMessages: 'escrever em', Connect: 'entrar em', Speak: 'falar em' };
const ehVoz = (c) => [C.GuildVoice, C.GuildStageVoice].includes(c.type); const usadas = (c) => (ehVoz(c) ? ['ViewChannel', 'Connect', 'Speak'] : ['ViewChannel', 'SendMessages']);
const outros = (guild) => [...guild.members.cache.values()].filter((m) => m.user.bot && m.id !== guild.members.me.id);
// Alguém negou isso ao próprio bot neste canal: foi de propósito, e não se mexe.
const negado = (c, m, p) => c.permissionOverwrites.cache.some((o) => o.deny.has(P[p]) && (o.type === T.Member ? o.id === m.id : o.id !== c.guild.id && m.roles.cache.has(o.id)));

/** Para cada bot, o que ele não consegue fazer onde os membros conseguem. */
function diagnostico(ctx, guild) {
  const v = ctx.verif(guild.id); const base = guild.roles.cache.get(v?.verificadoId) ?? guild.roles.everyone; const presos = ctx.trancados?.(guild.id) ?? new Set();
  const canais = [...guild.channels.cache.values()].filter((c) => c.type !== C.GuildCategory && !c.isThread() && ![v?.textoId, v?.vozId].includes(c.id) && c.permissionsFor(base)?.has(P.ViewChannel));
  return outros(guild).map((m) => {
    const faltas = []; const x = { m, faltas, admin: m.permissions.has(P.Administrator), mudo: Boolean(m.voice.serverMute), castigo: m.isCommunicationDisabled(), preso: ctx.emQuarentena(guild.id, m.id), cheias: [] }; if (x.admin || x.preso) return x;
    for (const c of canais) { const dele = c.permissionsFor(m); const dos = c.permissionsFor(base); for (const p of usadas(c)) if (dos.has(P[p]) && !dele.has(P[p])) { faltas.push({ c, p, motivo: negado(c, m, p) ? 'negado' : presos.has(c.id) ? 'trancado' : 'falta' }); if (p === 'ViewChannel') break; } if (ehVoz(c) && c.userLimit && dele.has([P.ViewChannel, P.Connect]) && !dele.has(P.MoveMembers)) x.cheias.push(c); }
    return x;
  });
}
const consertaveis = (d) => d.filter((x) => x.faltas.some((f) => f.motivo === 'falta'));
async function garantirCargo(ctx, guild, v) {
  const r = guild.roles.cache.get(v.botsId); if (r) return r; const novo = await guild.roles.create({ name: NOME, permissions: [P.ViewChannel], reason: 'Verificação +18: acesso dos outros bots' }); v.botsId = novo.id; ctx.salvarVerif(guild.id, v); return novo;
}
async function liberar(ctx, guild, motivo) {
  const v = ctx.verif(guild.id); if (!v?.ativo) throw new Error('Sem a verificação +18, os bots já têm o mesmo acesso de todos. O que falta foi negado no canal: mude lá.'); const alvos = consertaveis(diagnostico(ctx, guild)); if (!alvos.length) return { bots: 0, canais: 0, erros: [] };
  const eu = guild.members.me; const cargo = await garantirCargo(ctx, guild, v); const base = guild.roles.cache.get(v.verificadoId); const erros = []; let n = 0; let nc = 0;
  for (const { m } of alvos) await m.roles.add(cargo, motivo).then(() => n++, (e) => erros.push(`<@${m.id}>: ${e.message}`));
  // Canal em que só o cargo de verificado foi liberado precisa liberar os bots também.
  const canais = new Map(); for (const { faltas } of alvos) for (const f of faltas) if (f.motivo === 'falta') canais.set(f.c.id, f.c);
  for (const c of canais.values()) { if (outros(guild).some((m) => usadas(c).some((p) => negado(c, m, p)))) continue; const pode = c.permissionsFor(cargo); const dos = c.permissionsFor(base); const dar = usadas(c).filter((p) => dos.has(P[p]) && !pode.has(P[p])); if (!dar.length) continue; const nao = dar.filter((p) => !c.permissionsFor(eu)?.has(P[p])); if (nao.length) { erros.push(`<#${c.id}>: eu também não tenho esse acesso lá. Nas permissões do canal, libere **Ver canal**${ehVoz(c) ? ', **Conectar** e **Falar**' : ' e **Enviar mensagens**'} para o cargo ${cargo}`); continue; } await c.permissionOverwrites.edit(cargo, Object.fromEntries(dar.map((p) => [p, true])), { reason: motivo }).then(() => nc++, (e) => erros.push(`<#${c.id}>: ${e.message}`)); }
  return { bots: n, canais: nc, erros };
}
const juntar = (l) => { const u = [...new Set(l.map((f) => f.c.id))]; return u.slice(0, 5).map((x) => `<#${x}>`).join(' ') + (u.length > 5 ? ` e mais ${u.length - 5}` : ''); };
function texto(d) {
  const ruins = d.filter((x) => x.faltas.length || x.mudo || x.castigo || x.preso); const bons = d.filter((x) => !ruins.includes(x)); const cheias = [...new Set(d.flatMap((x) => x.cheias.map((c) => c.id)))];
  const um = (x) => [`**<@${x.m.id}>**`, x.preso && '• 🚨 Está em quarentena: use `/perdoar quarentena`', x.castigo && '• 🚨 Está de castigo no Discord', x.mudo && '• 🔇 Está silenciado na call: botão direito nele > desmarque **Silenciar no servidor**', ...[['falta', '⚠️ Não consegue'], ['trancado', '🔒 Canal trancado com `/trancar`: não consegue'], ['negado', '🚫 Alguém negou isso a ele no canal: não consegue']].flatMap(([mot, frase]) => Object.keys(NOMES).map((p) => [p, x.faltas.filter((f) => f.motivo === mot && f.p === p)]).filter(([, l]) => l.length).map(([p, l]) => `• ${frase} ${NOMES[p]} ${juntar(l)}`))].filter(Boolean).join('\n');
  return [!d.length && 'Não há outros bots aqui.', ...ruins.slice(0, 10).map(um), ruins.length > 10 && `E mais ${ruins.length - 10} com problema.`, bons.length && `✅ **Permissões em ordem:** ${bons.slice(0, 20).map((x) => `<@${x.m.id}>`).join(' ')}`, cheias.length && `ℹ️ **Calls com limite de pessoas:** ${cheias.slice(0, 8).map((x) => `<#${x}>`).join(' ')}. Bot conta como pessoa: se a call lotar, ele não entra, a menos que tenha **Mover membros**.`, bons.length && '-# Se um bot com permissões em ordem falha, o problema é dele ou do serviço de música.'].filter(Boolean).join('\n\n').slice(0, 4000);
}
module.exports = { NOME, outros, diagnostico, consertaveis, garantirCargo, liberar, texto };
