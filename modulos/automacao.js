// Agradecimento de impulso; respostas automáticas; aviso que fica sempre no fim do canal.
const { cartaoDe } = require('../nucleo/cartao');
const { SlashCommandBuilder, AttachmentBuilder, ChannelType: C, PermissionFlagsBits: P, escapeMarkdown } = require('discord.js');
const { MIN, cortar } = require('../nucleo/util');

const DE_TEXTO = [C.GuildText, C.GuildAnnouncement]; const semPing = { allowedMentions: { parse: [] } };
const possoEscrever = (canal) => canal?.permissionsFor(canal.guild.members.me)?.has([P.ViewChannel, P.SendMessages, P.EmbedLinks]);
const quebras = (t) => t.replaceAll('\\n', '\n').trim();
const escapar = (s) => s.replace(/([\\*_~`|>#[\]()<@])/g, '\\$1');

// ---------- respostas automáticas ----------
const MODOS = { contem: 'tem a palavra ou frase', igual: 'é exatamente isso', comeca: 'começa com isso' };
const cacheResp = new Map(); const ultimaResp = new Map();
// Sem normalizar(), que troca "!" por "i" e números por letras: aqui "regras!" tem de ser "regras".
const chave = (t) => String(t).normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f\u200b-\u200f\ufeff]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const regrasDe = (ctx, gid) => { if (!cacheResp.has(gid)) cacheResp.set(gid, ctx.db.all('SELECT * FROM automacao_respostas WHERE guild = ? ORDER BY LENGTH(gatilho) DESC', gid).map((r) => ({ ...r, k: chave(r.gatilho) }))); return cacheResp.get(gid); };
const bate = (r, t) => (r.modo === 'igual' ? t === r.k : r.modo === 'comeca' ? t === r.k || t.startsWith(`${r.k} `) : ` ${t} `.includes(` ${r.k} `));
async function responder(ctx, m) {
  const regras = regrasDe(ctx, m.guild.id); if (!regras.length || !m.content || m.content.length > 1500) return; const t = chave(m.content); if (!t) return;
  const r = regras.find((x) => (!x.canal || x.canal === m.channelId || x.canal === m.channel.parentId) && bate(x, t)); if (!r) return;
  const k = `${r.id}:${m.channelId}`; const agora = ctx.agora(); if ((ultimaResp.get(k) ?? 0) > agora) return; ultimaResp.delete(k); ultimaResp.set(k, agora + 15_000); if (ultimaResp.size > 2000) ultimaResp.delete(ultimaResp.keys().next().value);
  if (!m.channel.permissionsFor(m.guild.members.me)?.has([P.ViewChannel, m.channel.isThread() ? P.SendMessagesInThreads : P.SendMessages])) return;
  const texto = cortar(r.resposta.replace(/\{(pessoa|nome|servidor)\}/g, (_, x) => ({ pessoa: `<@${m.author.id}>`, nome: escapar(m.member?.displayName ?? m.author.displayName), servidor: escapar(m.guild.name) })[x]), 2000);
  await m.reply({ content: texto, allowedMentions: { parse: [], users: [m.author.id], repliedUser: true }, failIfNotExists: false }).catch((e) => { if (![50035, 10008].includes(e.code)) throw e; }); // já apagada pelo anti-spam
}
async function comandoResposta(i, ctx) {
  const sub = i.options.getSubcommand(); const l = ctx.db.all('SELECT * FROM automacao_respostas WHERE guild = ? ORDER BY id', i.guildId);
  if (sub === 'lista') return i.editReply({ ...semPing, embeds: [ctx.embed('Respostas automáticas', cortar(l.map((r) => `**${r.id}.** "${escapeMarkdown(cortar(r.gatilho, 60))}" (${MODOS[r.modo]})${r.canal ? ` em <#${r.canal}>` : ''}\n↳ ${escapeMarkdown(cortar(r.resposta.replace(/\s+/g, ' '), 90))}`).join('\n'), 3900) || 'Nenhuma ainda. Crie com `/resposta-automatica criar`.')] });
  if (sub === 'apagar') { const n = ctx.db.run('DELETE FROM automacao_respostas WHERE guild = ? AND id = ?', i.guildId, i.options.getInteger('numero')).changes; cacheResp.delete(i.guildId); return i.editReply(n ? '✅ Resposta apagada.' : 'Não achei esse número. Veja em `/resposta-automatica lista`.'); }
  if (sub === 'editar') {
    const r = l.find((x) => x.id === i.options.getInteger('numero')); if (!r) return i.editReply('Não achei esse número. Veja em `/resposta-automatica lista`.'); const o = (k) => i.options.getString(k); const novo = { gatilho: o('quando')?.trim() ?? r.gatilho, resposta: o('responder') ? quebras(o('responder')) : r.resposta, modo: o('modo') ?? r.modo, canal: i.options.getBoolean('todos_os_canais') ? null : i.options.getChannel('canal')?.id ?? r.canal };
    if (chave(novo.gatilho).length < 2) throw new Error('Use pelo menos 2 letras ou números em `quando`.'); if (!novo.resposta) throw new Error('Escreva a resposta.'); if (['gatilho', 'resposta', 'modo', 'canal'].every((k) => novo[k] === r[k])) return i.editReply('Nada mudou. Escolha pelo menos uma opção.'); if (l.some((x) => x.id !== r.id && chave(x.gatilho) === chave(novo.gatilho) && x.modo === novo.modo && x.canal === novo.canal)) throw new Error('Já existe outra resposta igual para isso.');
    ctx.db.run('UPDATE automacao_respostas SET gatilho = ?, resposta = ?, modo = ?, canal = ? WHERE id = ?', novo.gatilho, novo.resposta, novo.modo, novo.canal, r.id); cacheResp.delete(i.guildId); await ctx.log(i.guild, 'Resposta automática mudada', `**Nº ${r.id}:** "${escapar(cortar(novo.gatilho, 200))}"\n**Por:** <@${i.user.id}>`); return i.editReply({ content: `✅ Resposta nº ${r.id} mudada: quando a mensagem ${MODOS[novo.modo]}${novo.canal ? `, em <#${novo.canal}>` : ''}.`, ...semPing });
  }
  if (l.length >= 50) throw new Error('O limite é de 50 respostas. Apague alguma antes.'); const gatilho = i.options.getString('quando').trim(); const k = chave(gatilho); if (k.length < 2) throw new Error('Use pelo menos 2 letras ou números em `quando`.');
  const resposta = quebras(i.options.getString('responder')); if (!resposta) throw new Error('Escreva a resposta.'); const modo = i.options.getString('modo') ?? 'contem'; const canal = i.options.getChannel('canal')?.id ?? null; if (l.some((r) => chave(r.gatilho) === k && r.modo === modo && r.canal === canal)) throw new Error('Já existe uma resposta igual para isso. Apague a outra antes.');
  const id = ctx.db.run('INSERT INTO automacao_respostas (guild, gatilho, resposta, modo, canal, autor) VALUES (?, ?, ?, ?, ?, ?)', i.guildId, gatilho, resposta, modo, canal, i.user.id).lastInsertRowid; cacheResp.delete(i.guildId);
  await ctx.log(i.guild, 'Resposta automática criada', `**Nº ${id}:** "${escapar(cortar(gatilho, 200))}"\n**Por:** <@${i.user.id}>`); return i.editReply({ content: `✅ Resposta nº ${id} criada: quando a mensagem ${MODOS[modo]}${canal ? `, em <#${canal}>` : ''}. No mesmo canal, ela se repete no máximo a cada 15 segundos.`, ...semPing });
}

// ---------- aviso fixo no fim do canal ----------
const espera = { fixo: 4000 }; const cacheFixo = new Map(); const pendentes = new Map(); const rodando = new Set();
const fixosDe = (ctx, gid) => { if (!cacheFixo.has(gid)) cacheFixo.set(gid, new Map(ctx.db.all('SELECT * FROM automacao_fixos WHERE guild = ?', gid).map((x) => [x.canal, x]))); return cacheFixo.get(gid); };
async function repor(ctx, canal) {
  const f = fixosDe(ctx, canal.guild.id).get(canal.id); if (!f || rodando.has(canal.id) || !possoEscrever(canal)) return; rodando.add(canal.id);
  try {
    const nova = await canal.send({ embeds: [ctx.embed(f.titulo || '📌 Aviso', f.texto)], ...semPing, flags: 4096 }); // sem som
    const velha = f.mensagem; f.mensagem = nova.id; const n = ctx.db.run('UPDATE automacao_fixos SET mensagem = ? WHERE canal = ?', nova.id, canal.id).changes; if (velha) await canal.messages.delete(velha).catch((e) => { if (e.code !== 10008) throw e; }); if (!n) await canal.messages.delete(nova.id).catch(() => {}); // removido enquanto enviava
  } finally { rodando.delete(canal.id); }
}
// Espera a conversa parar um pouco, mas nunca mais que 20 segundos.
function agendarFixo(ctx, canal) { const p = pendentes.get(canal.id); const agora = Date.now(); if (p) { if (agora - p.desde > 20_000 - espera.fixo) return; clearTimeout(p.t); } pendentes.set(canal.id, { desde: p?.desde ?? agora, t: setTimeout(() => { pendentes.delete(canal.id); if (!ctx.desligado) repor(ctx, canal).catch((e) => console.error(`[${canal.guild.name}] aviso fixo: ${e.message}`)); }, espera.fixo).unref() }); }
async function comandoFixo(i, ctx) {
  const sub = i.options.getSubcommand(); const fixos = fixosDe(ctx, i.guildId); if (sub === 'lista') return i.editReply({ ...semPing, embeds: [ctx.embed('Avisos fixos', [...fixos.values()].map((f) => `<#${f.canal}> · ${escapeMarkdown(cortar(f.texto.replace(/\s+/g, ' '), 120))}`).join('\n') || 'Nenhum ainda. Crie com `/fixar-aviso criar`.')] });
  const canal = i.options.getChannel('canal') ?? i.channel; const atual = fixos.get(canal.id);
  if (sub === 'remover') { if (!atual) return i.editReply(`${canal} não tem aviso fixo.`); clearTimeout(pendentes.get(canal.id)?.t); pendentes.delete(canal.id); ctx.db.run('DELETE FROM automacao_fixos WHERE canal = ?', canal.id); fixos.delete(canal.id); if (atual.mensagem) await canal.messages.delete(atual.mensagem).catch((e) => { if (e.code !== 10008) throw e; }); return i.editReply(`✅ Aviso fixo removido de ${canal}.`); }
  if (!DE_TEXTO.includes(canal.type)) throw new Error('Escolha um canal de texto.'); if (!possoEscrever(canal)) throw new Error(`Não consigo escrever em ${canal}.`); if (!atual && fixos.size >= 20) throw new Error('O limite é de 20 avisos fixos.'); const texto = quebras(i.options.getString('texto')); if (!texto) throw new Error('Escreva o texto.');
  ctx.db.run('INSERT OR REPLACE INTO automacao_fixos VALUES (?, ?, ?, ?, ?)', canal.id, i.guildId, i.options.getString('titulo'), texto, atual?.mensagem ?? null); cacheFixo.delete(i.guildId); await repor(ctx, canal);
  return i.editReply(`✅ Aviso fixo em ${canal}. Ele volta para o fim quando alguém escreve.`);
}

// ---------- impulsos ----------
// O Discord avisa a mudança junto com o cargo de impulsionador, às vezes depois da data: vale o impulso feito agora há pouco, uma vez só.
const impulsos = new Set(); const umaVezImpulso = (m) => { const k = `${m.guild.id}:${m.id}:${m.premiumSinceTimestamp}`; if (impulsos.has(k)) return false; impulsos.add(k); if (impulsos.size > 1000) impulsos.delete(impulsos.values().next().value); return true; };
async function comandoImpulso(i, ctx) {
  const texto = i.options.getString('texto'); const atual = i.guild.channels.cache.get(ctx.cfg(i.guildId, 'automacao').canalImpulso); if (i.options.getBoolean('desligar')) { ctx.salvarCfg(i.guildId, 'automacao', { canalImpulso: null }); return i.editReply('✅ Aviso de impulso desligado.'); }
  const canal = i.options.getChannel('canal') ?? (texto ? atual ?? i.channel : null); if (!canal) return i.editReply(atual ? `Agradeço os impulsos em ${atual}. Para parar, use a opção \`desligar\`.` : 'O aviso de impulso está desligado. Para ligar, escolha um `canal`.');
  if (!possoEscrever(canal)) throw new Error(`Não consigo escrever em ${canal}.`); ctx.salvarCfg(i.guildId, 'automacao', { canalImpulso: canal.id, ...(texto ? { textoImpulso: quebras(texto) } : {}) }); return i.editReply(`✅ Vou agradecer cada novo impulso em ${canal}.`);
}

const cmd = (nome, desc) => new SlashCommandBuilder().setName(nome).setDescription(desc);
const oNumero = (o) => o.setName('numero').setDescription('Número que aparece na lista').setRequired(true).setMinValue(1); const oCanal = (desc) => (o) => o.setName('canal').setDescription(desc).addChannelTypes(...DE_TEXTO);
module.exports = {
  nome: 'automacao', titulo: 'Avisos automáticos', prefixo: 'au', descricao: 'Impulsos, respostas automáticas e avisos fixos.',
  padrao: { canalImpulso: null, textoImpulso: '💜 {pessoa} impulsionou o servidor! Muito obrigado.' },
  campos: [{ chave: 'canalImpulso', nome: 'Canal que agradece impulsos', tipo: 'canal' }, { chave: 'textoImpulso', nome: 'Texto do impulso', tipo: 'texto', max: 500, dica: 'Use {pessoa} e {servidor}.' }],
  esquema: `
CREATE TABLE IF NOT EXISTS automacao_respostas (id INTEGER PRIMARY KEY AUTOINCREMENT, guild TEXT, gatilho TEXT, resposta TEXT, modo TEXT, canal TEXT, autor TEXT);
CREATE TABLE IF NOT EXISTS automacao_fixos (canal TEXT PRIMARY KEY, guild TEXT, titulo TEXT, texto TEXT, mensagem TEXT);`,
  comandos: [
    { dados: cmd('aviso-impulso', 'Agradece quem impulsiona o servidor').addChannelOption(oCanal('Onde agradecer')).addStringOption((o) => o.setName('texto').setDescription('Pode usar {pessoa}, {servidor} e \\n para pular linha').setMaxLength(500)).addBooleanOption((o) => o.setName('desligar').setDescription('Para de agradecer')), permissao: 'admin', executar: comandoImpulso },
    { dados: cmd('resposta-automatica', 'O bot responde sozinho a certas palavras').addSubcommand((s) => s.setName('criar').setDescription('Cria uma resposta').addStringOption((o) => o.setName('quando').setDescription('Palavra ou frase, como: qual o ip').setRequired(true).setMaxLength(100)).addStringOption((o) => o.setName('responder').setDescription('A resposta. Pode usar {pessoa}, {nome}, {servidor} e \\n para pular linha').setRequired(true).setMaxLength(1800)).addStringOption((o) => o.setName('modo').setDescription('Sem escolher: tem a palavra').addChoices(...Object.entries(MODOS).map(([value, n]) => ({ value, name: `A mensagem ${n}` })))).addChannelOption((o) => o.setName('canal').setDescription('Só neste canal ou categoria').addChannelTypes(...DE_TEXTO, C.GuildCategory)))
      .addSubcommand((s) => s.setName('editar').setDescription('Muda uma resposta. O que ficar vazio não muda').addIntegerOption(oNumero).addStringOption((o) => o.setName('quando').setDescription('Nova palavra ou frase').setMaxLength(100)).addStringOption((o) => o.setName('responder').setDescription('Nova resposta. Use \\n para pular linha').setMaxLength(1800)).addStringOption((o) => o.setName('modo').setDescription('Quando responder').addChoices(...Object.entries(MODOS).map(([value, n]) => ({ value, name: `A mensagem ${n}` })))).addChannelOption(oCanal('Responder só neste canal')).addBooleanOption((o) => o.setName('todos_os_canais').setDescription('Voltar a responder em todos os canais')))
      .addSubcommand((s) => s.setName('lista').setDescription('Mostra as respostas')).addSubcommand((s) => s.setName('apagar').setDescription('Apaga uma resposta').addIntegerOption(oNumero)), permissao: 'admin', executar: comandoResposta },
    { dados: cmd('fixar-aviso', 'Mantém um aviso sempre no fim do canal').addSubcommand((s) => s.setName('criar').setDescription('Cria ou troca o aviso').addStringOption((o) => o.setName('texto').setDescription('O aviso. Use \\n para pular linha').setRequired(true).setMaxLength(2000)).addStringOption((o) => o.setName('titulo').setDescription('Sem escolher: 📌 Aviso').setMaxLength(100)).addChannelOption(oCanal('Sem escolher: este canal'))).addSubcommand((s) => s.setName('remover').setDescription('Tira o aviso').addChannelOption(oCanal('Sem escolher: este canal'))).addSubcommand((s) => s.setName('lista').setDescription('Mostra os avisos fixos')), permissao: 'admin', executar: comandoFixo },
  ],
  eventos: {
    async messageCreate(ctx, m) {
      if (!m.guild || m.system) return; const f = fixosDe(ctx, m.guild.id).get(m.channelId); if (f && m.id !== f.mensagem && !(rodando.has(m.channelId) && m.author.id === ctx.client.user.id)) agendarFixo(ctx, m.channel);
      if (!m.author.bot && !m.webhookId) await responder(ctx, m);
    },
    async guildMemberUpdate(ctx, a, d) { if (!d.premiumSinceTimestamp || ctx.agora() - d.premiumSinceTimestamp > 10 * MIN || !umaVezImpulso(d)) return; void a; const c = ctx.cfg(d.guild.id, 'automacao'); const canal = d.guild.channels.cache.get(c.canalImpulso); if (possoEscrever(canal)) { const png = ctx.cfg(d.guild.id, 'geral').imagens && canal.permissionsFor(d.guild.members.me).has(P.AttachFiles) ? await cartaoDe(d, { titulo: 'Obrigado pelo impulso!', linha: d.guild.premiumSubscriptionCount > 1 ? `${d.guild.premiumSubscriptionCount} impulsos no servidor` : 'Primeiro impulso do servidor', cor: [0xeb, 0x6e, 0xf5], fundo: null }).catch((e) => { console.error(`[${d.guild.name}] cartão de impulso: ${e.message}`); return null; }) : null; await canal.send({ files: png ? [new AttachmentBuilder(png, { name: 'impulso.png', description: 'Cartão de agradecimento' })] : [], content: cortar((c.textoImpulso || '💜 {pessoa} impulsionou o servidor!').replaceAll('{pessoa}', `<@${d.id}>`).replaceAll('{servidor}', escapar(d.guild.name)), 2000), allowedMentions: { users: [d.id] } }); } },
    channelDelete(ctx, c) { if (c.guild) { cacheFixo.delete(c.guild.id); clearTimeout(pendentes.get(c.id)?.t); pendentes.delete(c.id); } },
    guildDelete(ctx, g) { cacheFixo.delete(g.id); cacheResp.delete(g.id); },
  },
  preparar(ctx) {
    for (const m of [cacheResp, ultimaResp, cacheFixo, pendentes]) m.clear(); rodando.clear();
    ctx.bus.on('idsTrocados', ({ guild, mapa }) => { const c = ctx.cfg(guild.id, 'automacao'); if (mapa.has(c.canalImpulso)) ctx.salvarCfg(guild.id, 'automacao', { canalImpulso: mapa.get(c.canalImpulso) }); for (const [de, para] of mapa) { ctx.db.run(`UPDATE automacao_respostas SET canal = ? WHERE guild = ? AND canal = ?`, para, guild.id, de); ctx.db.run('UPDATE OR REPLACE automacao_fixos SET canal = ?, mensagem = NULL WHERE guild = ? AND canal = ? AND ? <> ?', para, guild.id, de, de, para); } cacheFixo.delete(guild.id); cacheResp.delete(guild.id); });
  },
  aoDesligar() { for (const p of pendentes.values()) clearTimeout(p.t); pendentes.clear(); },
  espera, chave,
};
