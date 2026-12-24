// Cada pessoa cadastra dia e mês. No dia, o bot dá os parabéns no canal e, se quiser, um cargo por 24 horas.
const { SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle, AttachmentBuilder, PermissionFlagsBits: P, escapeMarkdown } = require('discord.js');
const { MIN, DIA, cortar } = require('../nucleo/util');
const { problemaCargoSimples } = require('../nucleo/verificacao-regras');
const { local, data, diaDe } = require('../nucleo/contagem');
const K = require('../nucleo/cartao');
const { lerFundo } = require('./boasvindas');

const linha = (...c) => new ActionRowBuilder().addComponents(...c);
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const texto = (dia, mes) => `${dia === 1 ? '1º' : dia} de ${MESES[mes - 1]}`;
const agoraEm = (ctx, gid) => local(ctx.cfg(gid, 'estatisticas').fuso, ctx.agora()); // o fuso é o das Estatísticas, para o bot todo virar o dia junto
const bissexto = (a) => new Date(Date.UTC(a, 1, 29)).getUTCMonth() === 1;
// Dia (número) em que a data cai naquele ano. 29 de fevereiro vira 28 nos anos comuns.
const noAno = (a, dia, mes) => diaDe(a, mes - 1, dia === 29 && mes === 2 && !bissexto(a) ? 28 : dia);
const proximo = (hoje, l) => { const { a } = data(hoje); const x = noAno(a, l.dia, l.mes); return x >= hoje ? x : noAno(a + 1, l.dia, l.mes); };
function lerData(t) { const m = /^\s*(\d{1,2})\s*[/.\- ]\s*(\d{1,2})\s*$/.exec(t ?? ''); if (!m) throw new Error('Escreva o dia e o mês, como 25/08.'); return conferir(Number(m[1]), Number(m[2])); }
function conferir(dia, mes) { if (!(mes >= 1 && mes <= 12) || dia < 1 || dia > new Date(Date.UTC(2024, mes, 0)).getUTCDate()) throw new Error('Essa data não existe.'); return { dia, mes }; }

// A própria pessoa corrige à vontade no primeiro dia; depois, só de 6 em 6 meses. Sem isso, daria para fazer aniversário toda semana.
function salvar(ctx, gid, uid, { dia, mes }, equipe) {
  const l = ctx.db.get('SELECT * FROM aniversarios_datas WHERE guild = ? AND usuario = ?', gid, uid); const t = ctx.agora();
  if (l && !equipe && t - l.criado_em > DIA && t - l.criado_em < 180 * DIA) throw new Error('Você já cadastrou uma data. Para mudar de novo, peça a um administrador.');
  ctx.db.run('INSERT INTO aniversarios_datas (guild, usuario, dia, mes, criado_em, avisado) VALUES (?, ?, ?, ?, ?, 0) ON CONFLICT DO UPDATE SET dia = excluded.dia, mes = excluded.mes, criado_em = excluded.criado_em', gid, uid, dia, mes, l && t - l.criado_em <= DIA ? l.criado_em : t);
}
const apagar = (ctx, gid, uid) => { // apaga a data, mas guarda quando foi, para não servir de atalho para trocar
  const l = ctx.db.get('SELECT criado_em FROM aniversarios_datas WHERE guild = ? AND usuario = ? AND dia > 0', gid, uid); if (!l) return false; ctx.db.run('UPDATE aniversarios_datas SET dia = 0, mes = 0 WHERE guild = ? AND usuario = ?', gid, uid); return true; };
const faltam = (n) => (n === 0 ? 'é hoje' : n === 1 ? 'é amanhã' : `faltam ${n} dias`);
const pronto = (ctx, gid, d) => `Anotado: **${texto(d.dia, d.mes)}**, ${faltam(proximo(agoraEm(ctx, gid).dia, d) - agoraEm(ctx, gid).dia)}.${ctx.cfg(gid, 'aniversarios').canal ? '' : '\n-# A equipe ainda não escolheu o canal dos parabéns.'}\n-# Errou? Dá para corrigir hoje. Para apagar, use \`/aniversario remover\`.`;

const barradoCargo = (ctx, guild, cargo) => problemaCargoSimples(cargo, guild, ctx.verif(guild.id), { id: guild.ownerId });
const avisados = new Set();
async function festejar(ctx, guild) {
  const c = ctx.cfg(guild.id, 'aniversarios'); const { dia: hoje, hora } = agoraEm(ctx, guild.id);
  // Tira o cargo de ontem mesmo que a parte tenha sido desligada.
  for (const x of ctx.db.all('SELECT * FROM aniversarios_cargos WHERE guild = ? AND dia < ?', guild.id, hoje)) { const m = await guild.members.fetch(x.usuario).catch(() => null); const ok = !m?.roles.cache.has(x.cargo) || await m.roles.remove(x.cargo, 'Fim do aniversário').then(() => true, () => false); if (ok || hoje - x.dia > 7) ctx.db.run('DELETE FROM aniversarios_cargos WHERE guild = ? AND usuario = ?', guild.id, x.usuario); }
  if (!c.ativo || hora < c.hora || ctx.fechado?.(guild.id)) return; const canal = guild.channels.cache.get(c.canal); if (!canal?.isTextBased()) return;
  const { a, m: mes0, d } = data(hoje); const vale = [[d, mes0 + 1], ...(d === 28 && mes0 === 1 && !bissexto(a) ? [[29, 2]] : [])]; const lista = [];
  for (const [dia, mes] of vale) for (const l of ctx.db.all('SELECT usuario FROM aniversarios_datas WHERE guild = ? AND dia = ? AND mes = ? AND avisado <> ?', guild.id, dia, mes, hoje)) {
    ctx.db.run('UPDATE aniversarios_datas SET avisado = ? WHERE guild = ? AND usuario = ?', hoje, guild.id, l.usuario); const m = await guild.members.fetch(l.usuario).catch(() => null); if (m && !ctx.emQuarentena(guild.id, m.id)) lista.push(m); }
  if (!lista.length) return; const cargo = guild.roles.cache.get(c.cargo); const p = cargo && barradoCargo(ctx, guild, cargo);
  if (p && !avisados.has(`${guild.id}:${cargo.id}`)) { avisados.add(`${guild.id}:${cargo.id}`); await ctx.alertar(guild, 'Cargo de aniversário não entregue', `${cargo}: ${p}. Escolha outro no \`/config\` > **Aniversários**.`); }
  if (cargo && !p) for (const m of lista) if (!m.roles.cache.has(cargo.id) && await m.roles.add(cargo, 'Aniversário').then(() => true, () => false)) ctx.db.run('INSERT OR REPLACE INTO aniversarios_cargos VALUES (?, ?, ?, ?)', guild.id, m.id, cargo.id, hoje);
  for (let k = 0; k < lista.length; k += 20) {
    const g = lista.slice(k, k + 20); const quem = g.map((m) => `<@${m.id}>`).join(', ').replace(/, ([^,]+)$/, ' e $1'); const files = [];
    if (c.imagem && g.length <= 4) for (const m of g) files.push(new AttachmentBuilder(await K.cartaoDe(m, { titulo: 'Feliz aniversário!', linha: texto(d, mes0 + 1), cor: [0xe0, 0x9f, 0x3e], fundo: lerFundo(ctx, guild.id) }), { name: `aniversario-${files.length + 1}.png`, description: 'Cartão de aniversário' }));
    await canal.send({ content: cortar((c.texto || '{pessoa}').replaceAll('{pessoa}', quem).replaceAll('{servidor}', escapeMarkdown(guild.name)), 2000), files, allowedMentions: { users: g.map((m) => m.id) } }).catch((e) => console.error(`[${guild.name}] aniversário: ${e.message}`));
  }
}

module.exports = {
  nome: 'aniversarios', titulo: 'Aniversários', prefixo: 'nv', descricao: 'Cada pessoa cadastra a data, e o bot dá os parabéns no dia.',
  padrao: { ativo: false, canal: null, hora: 9, texto: 'Hoje é dia de festa! Parabéns, {pessoa}!', imagem: true, cargo: null },
  campos: [
    { chave: 'ativo', nome: 'Aniversários', tipo: 'bool', dica: 'Desligado, o comando some e ninguém recebe parabéns. As datas ficam guardadas.' },
    { chave: 'canal', nome: 'Canal dos parabéns', tipo: 'canal' }, { chave: 'hora', nome: 'Hora dos parabéns', tipo: 'numero', min: 0, max: 23, unidade: 'h', dica: 'No fuso escolhido em Estatísticas.' },
    { chave: 'texto', nome: 'Mensagem', tipo: 'texto', max: 1500, dica: 'Use {pessoa} e {servidor}.', validar: (t) => (t && !t.includes('{pessoa}') ? 'A mensagem precisa ter {pessoa}.' : null) },
    { chave: 'imagem', nome: 'Enviar cartão com a foto', tipo: 'bool', dica: 'Usa o mesmo fundo das boas-vindas.' }, { chave: 'cargo', nome: 'Cargo do dia', tipo: 'cargo', dica: 'A pessoa fica com ele até o dia acabar.' },
  ],
  esquema: `CREATE TABLE IF NOT EXISTS aniversarios_datas (guild TEXT, usuario TEXT, dia INTEGER, mes INTEGER, criado_em INTEGER, avisado INTEGER DEFAULT 0, PRIMARY KEY (guild, usuario));
CREATE TABLE IF NOT EXISTS aniversarios_cargos (guild TEXT, usuario TEXT, cargo TEXT, dia INTEGER, PRIMARY KEY (guild, usuario));`,
  comandos: [{ dados: new SlashCommandBuilder().setName('aniversario').setDescription('Cadastra e mostra aniversários')
    .addSubcommand((s) => s.setName('cadastrar').setDescription('Cadastra o seu dia. O ano não é pedido').addIntegerOption((o) => o.setName('dia').setDescription('Dia').setRequired(true).setMinValue(1).setMaxValue(31)).addIntegerOption((o) => o.setName('mes').setDescription('Mês').setRequired(true).addChoices(...MESES.map((name, k) => ({ name, value: k + 1 })))).addUserOption((o) => o.setName('pessoa').setDescription('Só administradores: cadastrar ou corrigir a data de alguém')))
    .addSubcommand((s) => s.setName('lista').setDescription('Mostra os próximos aniversários')).addSubcommand((s) => s.setName('remover').setDescription('Apaga a sua data').addUserOption((o) => o.setName('pessoa').setDescription('Só administradores: apagar a data de alguém')))
    .addSubcommand((s) => s.setName('painel').setDescription('Administradores: publica aqui um botão para todos se cadastrarem')), permissao: 'todos',
  async executar(i, ctx) {
    const s = i.options.getSubcommand(); const adm = i.memberPermissions.has(P.Administrator); const outra = s === 'lista' ? null : i.options.getUser('pessoa'); if (outra && outra.id !== i.user.id && !adm) return i.editReply('Só administradores mexem na data de outra pessoa.'); const u = outra ?? i.user; if (u.bot) return i.editReply('Bots não fazem aniversário.'); const g = i.guildId;
    if (s === 'cadastrar') { const d = conferir(i.options.getInteger('dia'), i.options.getInteger('mes')); salvar(ctx, g, u.id, d, adm); return i.editReply({ content: u.id === i.user.id ? pronto(ctx, g, d) : `Anotei **${texto(d.dia, d.mes)}** para <@${u.id}>.`, allowedMentions: { parse: [] } }); }
    if (s === 'remover') return i.editReply(apagar(ctx, g, u.id) ? 'Data apagada.' : 'Não havia data cadastrada.');
    if (s === 'painel') { if (!adm) return i.editReply('Só administradores.'); if (!i.channel?.permissionsFor(i.guild.members.me)?.has([P.ViewChannel, P.SendMessages, P.EmbedLinks])) return i.editReply('Não consigo escrever neste canal.'); await i.channel.send({ embeds: [ctx.embed('Aniversários', 'Clique no botão, diga o dia e o mês, e eu dou os parabéns quando chegar.\nO ano não é pedido, e sua idade não aparece.')], components: [linha(new ButtonBuilder().setCustomId('nv:abrir').setLabel('Cadastrar meu aniversário').setStyle(ButtonStyle.Primary))] }); return i.editReply('Publicado.'); }
    const hoje = agoraEm(ctx, g).dia; const todas = ctx.db.all('SELECT usuario, dia, mes FROM aniversarios_datas WHERE guild = ? AND dia > 0', g).map((l) => ({ ...l, em: proximo(hoje, l) })).sort((a, b) => a.em - b.em); const l = todas.slice(0, 60); await i.guild.members.fetch({ user: l.map((x) => x.usuario), time: 8000 }).catch(() => {}); // quem saiu não aparece
    const t = l.filter((x) => i.guild.members.cache.has(x.usuario)).slice(0, 20).map((x) => `**${texto(x.dia, x.mes)}** · ${cortar(escapeMarkdown(i.guild.members.cache.get(x.usuario).displayName), 60)} (${faltam(x.em - hoje)})`); return i.editReply({ embeds: [ctx.embed('Próximos aniversários', t.join('\n') || 'Ninguém cadastrou ainda. Comece com `/aniversario cadastrar`.')] });
  } }],
  async componente(i, ctx) {
    if (!ctx.cfg(i.guildId, 'aniversarios').ativo) return i.reply({ content: 'Os aniversários estão desligados neste servidor.', flags: 64 });
    if (i.customId === 'nv:abrir') return i.showModal(new ModalBuilder().setCustomId('nv:salvar').setTitle('Meu aniversário').addComponents(linha(new TextInputBuilder().setCustomId('d').setLabel('Dia e mês').setPlaceholder('25/08').setStyle(TextInputStyle.Short).setMinLength(3).setMaxLength(7))));
    if (i.customId === 'nv:salvar') { const d = lerData(i.fields.getTextInputValue('d')); salvar(ctx, i.guildId, i.user.id, d, false); return i.reply({ content: pronto(ctx, i.guildId, d), flags: 64 }); }
  },
  tarefas: [{ cada: MIN, async fn(ctx) { for (const g of ctx.client.guilds.cache.values()) if (g.available) await festejar(ctx, g).catch((e) => console.error(`[${g.name}] aniversários:`, e)); } }],
  preparar(ctx) { avisados.clear(); ctx.bus.on('idsTrocados', ({ guild, mapa }) => { const c = ctx.cfg(guild.id, 'aniversarios'); const t = (x) => mapa.get(x) ?? x; if (mapa.has(c.canal) || mapa.has(c.cargo)) ctx.salvarCfg(guild.id, 'aniversarios', { canal: t(c.canal), cargo: t(c.cargo) }); for (const [a, b] of mapa) ctx.db.run('UPDATE aniversarios_cargos SET cargo = ? WHERE guild = ? AND cargo = ?', b, guild.id, a); }); },
  proximo, lerData, texto,
};
