// Troca entre imagem e texto. A resposta em texto é sempre montada primeiro; a imagem é desenhada a partir dela, e um botão mostra a outra.
const { createHash, randomBytes } = require('node:crypto');
const { ActionRowBuilder, AttachmentBuilder, EmbedBuilder } = require('discord.js');
const { MIN, HORA, DIA, cortar } = require('./util');
const oficina = require('./oficina'); const { fotoDe } = require('./cartao');

const relativo = (ms) => { const f = ms > 0; const x = Math.abs(ms); const [n, u, us] = x < HORA ? [Math.max(1, Math.round(x / MIN)), 'minuto', 'minutos'] : x < DIA ? [Math.round(x / HORA), 'hora', 'horas'] : x < 45 * DIA ? [Math.round(x / DIA), 'dia', 'dias'] : x < 540 * DIA ? [Math.round(x / (30.4 * DIA)), 'mês', 'meses'] : [Math.round(x / (365.25 * DIA)), 'ano', 'anos']; const t = `${n} ${n === 1 ? u : us}`; return f ? `em ${t}` : `há ${t}`; };
const FORMATO = { d: { day: '2-digit', month: '2-digit', year: 'numeric' }, D: { day: 'numeric', month: 'long', year: 'numeric' }, t: { hour: '2-digit', minute: '2-digit' }, f: { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' } };

function criarEmImagem(ctx) {
  const guardadas = new Map(); const prontas = new Map();
  // Na imagem não há menção nem horário que se ajusta sozinho: vira nome e data escritos.
  function legenda(guild, t) {
    const fuso = ctx.cfg(guild.id, 'estatisticas').fuso ?? 'America/Sao_Paulo'; const u = guild.client.users.cache;
    return String(t ?? '').replace(/<@&(\d+)>/g, (_, id) => `@${guild.roles.cache.get(id)?.name ?? 'cargo apagado'}`).replace(/<@!?(\d+)>/g, (_, id) => `@${guild.members.cache.get(id)?.displayName ?? u.get(id)?.displayName ?? 'pessoa'}`).replace(/<#(\d+)>/g, (_, id) => `#${guild.channels.cache.get(id)?.name ?? 'canal apagado'}`)
      .replace(/<t:(\d+)(?::(\w))?>/g, (_, s, f) => (f === 'R' ? relativo(Number(s) * 1000 - ctx.agora()) : new Intl.DateTimeFormat('pt-BR', { timeZone: fuso, ...(FORMATO[f] ?? FORMATO.f) }).format(new Date(Number(s) * 1000)))).replace(/<\/([^:>]+):\d+>/g, '/$1').replace(/<a?:(\w+):\d+>/g, ':$1:').replace(/\[([^\]]+)\]\([^)\s]+\)/g, '$1').replace(/`/g, '').replace(/\\([\\*_~|>#[\]()<@.\-+`])/g, '$1').replace(/^>+ ?/gm, '');
  }
  async function desenhar(guild, texto, { graficos = [], foto, icone } = {}) {
    const e = texto.embeds[0].data ?? texto.embeds[0]; const linhas = (t) => legenda(guild, t).split('\n').map((l) => l.trim()).filter((l) => l && l !== '\u200b');
    const d = { titulo: legenda(guild, e.title), linhas: linhas(e.description), icone, foto: await fotoDe(foto ?? e.thumbnail?.url?.replace(/\.(webp|gif|jpe?g)(?=\?|$)/, '.png')), cena: ctx.cfg(guild.id, 'estatisticas').cenaRanking, graficos, campos: (e.fields ?? []).map((c) => ({ nome: legenda(guild, c.name).replace('\u200b', ''), linhas: linhas(c.value), meia: Boolean(c.inline) })) };
    const marca = createHash('sha1').update(JSON.stringify({ ...d, foto: foto ?? e.thumbnail?.url ?? null })).digest('hex'); if (!prontas.has(marca)) { const p = oficina.desenhar('painel', d); prontas.set(marca, p); p.catch(() => prontas.delete(marca)); if (prontas.size > 12) prontas.delete(prontas.keys().next().value); }
    const alt = [d.titulo, ...d.linhas, ...d.campos.flatMap((c) => [c.nome, ...c.linhas])].filter(Boolean).join('. ').replaceAll('**', '').replaceAll('-# ', ''); const arq = new AttachmentBuilder(await prontas.get(marca), { name: 'painel.png', description: cortar(alt, 1000) });
    return { ...texto, content: '', embeds: [new EmbedBuilder().setColor(e.color ?? 0x5865f2).setImage('attachment://painel.png')], files: [arq], attachments: [] };
  }
  const comBotao = (p, id, para) => {
    const linhas = (p.components ?? []).map((l) => (l.toJSON ? l.toJSON() : structuredClone(l))); const b = { type: 2, style: 2, custom_id: `cfg:ver:${id}:${para}`, label: para === 'texto' ? 'Ver em texto' : 'Ver em imagem' };
    const u = linhas.at(-1); if (u?.components[0]?.type === 2 && u.components.length < 5) u.components.push(b); else if (linhas.length < 5) linhas.push({ type: 1, components: [b] }); return { ...p, components: linhas.map((l) => ActionRowBuilder.from(l)) };
  };
  const prefere = (gid, uid) => Boolean(ctx.db.get('SELECT 1 AS x FROM imagens_texto WHERE guild = ? AND usuario = ?', gid, uid));
  /**
   * Devolve a resposta pronta para editReply, no jeito que a pessoa prefere. texto: a resposta de sempre, com um embed. op.imagem: função que devolve outra versão em imagem (ou null).
   * op.graficos, op.foto (endereço) e op.icone completam o desenho automático.
   */
  ctx.emImagem = async (i, texto, op = {}) => {
    const { guild } = i; if (!ctx.cfg(guild.id, 'geral').imagens || !texto.embeds?.length) return texto;
    const g = { dono: i.user.id, guild: guild.id, texto, op, ate: ctx.agora() + 14 * MIN }; const id = randomBytes(5).toString('hex'); for (const [k, v] of guardadas) if (v.ate < ctx.agora()) guardadas.delete(k); guardadas.set(id, g); while (guardadas.size > 200) guardadas.delete(guardadas.keys().next().value);
    return montar(guild, id, g, prefere(guild.id, i.user.id) ? 'texto' : 'imagem');
  };
  async function montar(guild, id, g, como) {
    if (como === 'texto') return comBotao({ attachments: [], files: [], ...g.texto }, id, 'imagem');
    try { const r = g.op.imagem ? await g.op.imagem() : await desenhar(guild, g.texto, g.op); if (r) return comBotao(r, id, 'texto'); } catch (e) { console.error(`[${guild.name}] resposta em imagem: ${e.message}`); }
    return { attachments: [], files: [], ...g.texto }; // não deu para desenhar: vai o texto
  }
  // Quem troca uma vez continua assim nos próximos comandos, até trocar de novo.
  ctx.trocarImagem = async (i) => {
    const [, , id, para] = i.customId.split(':'); const g = guardadas.get(id); if (!g || g.ate < ctx.agora()) return i.reply({ content: 'Esta resposta é antiga. Use o comando de novo.', flags: 64 }); if (g.dono !== i.user.id) return i.reply({ content: 'Este botão é de quem usou o comando.', flags: 64 });
    if (para === 'texto') ctx.db.run('INSERT OR IGNORE INTO imagens_texto VALUES (?, ?)', g.guild, i.user.id); else ctx.db.run('DELETE FROM imagens_texto WHERE guild = ? AND usuario = ?', g.guild, i.user.id); await i.deferUpdate(); return i.editReply(await montar(i.guild, id, g, para));
  };
  ctx.emTexto = (gid, uid) => !ctx.cfg(gid, 'geral').imagens || prefere(gid, uid);
}
module.exports = { criarEmImagem };
