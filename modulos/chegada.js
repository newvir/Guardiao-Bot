// Recebe quem chega num servidor com verificação: marca a pessoa no canal de verificação com o passo a passo e, depois que ela se verifica, dá as boas-vindas e convida para a triagem.
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, AttachmentBuilder, PermissionFlagsBits: P } = require('discord.js');
const { cortar } = require('../nucleo/util'); const K = require('../nucleo/cartao'); const { espera } = require('./boasvindas');

const linha = (...c) => new ActionRowBuilder().addComponents(...c); const pausa = (ms) => new Promise((ok) => { setTimeout(ok, ms).unref(); });
const conf = (ctx, g) => ctx.cfg(g, 'chegada'); const linhaDe = (ctx, g, u) => ctx.db.get('SELECT * FROM chegada_membros WHERE guild = ? AND usuario = ?', g, u);
const guardar = (ctx, g, u, canal, msg, fase) => ctx.db.run('INSERT OR REPLACE INTO chegada_membros VALUES (?, ?, ?, ?, ?)', g, u, canal ?? null, msg ?? null, fase);
const mensagemDe = (guild, l) => (l?.msg ? guild.channels.cache.get(l.canal)?.messages : null);
const apagar = async (guild, l) => { await mensagemDe(guild, l)?.delete(l.msg).catch(() => {}); };
const verificado = (v, m) => m.roles.cache.has(v.verificadoId); const parado = (ctx, g) => ctx.desligado || ctx.fechado?.(g) || ctx.panico?.ativo(g);
const escreve = (canal, m) => Boolean(canal?.isTextBased() && canal.permissionsFor(m)?.has(P.ViewChannel) && canal.permissionsFor(m.guild.members.me)?.has([P.ViewChannel, P.SendMessages]));

async function receber(ctx, m) {
  const { guild } = m; const v = ctx.verif(guild.id); const c = conf(ctx, guild.id); if (m.user.bot || !v?.ativo || !c.ativo || parado(ctx, guild.id) || ctx.muitasEntradas(`${guild.id}:chegada`)) return; // numa invasão, o texto fixo do canal basta
  await pausa(espera.ms); const canal = guild.channels.cache.get(v.textoId); if (parado(ctx, guild.id) || !guild.members.cache.has(m.id) || verificado(v, m) || ctx.emQuarentena(guild.id, m.id) || !escreve(canal, m)) return;
  let files = []; if (c.imagem && canal.permissionsFor(guild.members.me).has(P.AttachFiles)) { const png = await K.cartaoDe(m, { titulo: 'Que bom ter você aqui!', linha: 'Falta só um passo', cor: [0x58, 0x65, 0xf2], fundo: require('./boasvindas').lerFundo(ctx, guild.id) }).catch((e) => { console.error(`[${guild.name}] cartão de chegada: ${e.message}`); return null; }); if (png) files = [new AttachmentBuilder(png, { name: 'chegada.png', description: 'Cartão de chegada' })]; }
  const msg = await canal.send({ content: ctx.preencher(c.texto || PADRAO, m), files, allowedMentions: { users: [m.id] }, components: [linha(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Entrar na call e liberar').setURL(`https://discord.com/channels/${guild.id}/${v.vozId}`), new ButtonBuilder().setCustomId('cd:ajuda').setStyle(ButtonStyle.Secondary).setLabel('Como funciona?'))] }).catch((e) => { console.error(`[${guild.name}] chegada: ${e.message}`); return null; }); if (!msg) return;
  if (!guild.members.cache.has(m.id) || verificado(v, guild.members.cache.get(m.id))) { await msg.delete().catch(() => {}); return; } guardar(ctx, guild.id, m.id, canal.id, msg.id, 'espera'); // já se verificou enquanto eu desenhava
}
async function liberado(ctx, m) {
  const { guild } = m; const v = ctx.verif(guild.id); const l = linhaDe(ctx, guild.id, m.id); if (l?.fase === 'espera') await apagar(guild, l); if (l?.fase === 'feito' || parado(ctx, guild.id)) return;
  const b = ctx.cfg(guild.id, 'boasvindas'); const novo = m.joinedTimestamp > v.criadoEm; if (!novo && b.quando !== 'verificar') return; // quem já era do servidor quando a verificação foi ligada não é recém-chegado
  guardar(ctx, guild.id, m.id, null, null, 'feito'); const c = conf(ctx, guild.id); const bt = c.ativo ? ctx.botaoTriagem(m) : null; const texto = c.ativo ? `✅ Verificação concluída, o servidor está liberado para você.${bt ? '\nQuer que o pessoal te conheça melhor? Faça a triagem: leva um minuto, e só você vê o formulário.' : ''}` : ''; const components = bt ? [linha(bt)] : [];
  const canal = b.canalEntrada === v.textoId ? null : guild.channels.cache.get(b.canalEntrada); let msg = null; // o canal de verificação some para quem se verifica
  if (b.ativo && canal?.isTextBased()) msg = jaSaudou(ctx, m, b, v) ? (texto ? await avisar(ctx, canal, m, texto, components) : null) : await ctx.darBoasVindas(m, { extra: { texto, components }, semDM: b.quando !== 'verificar' });
  else if (texto) { await pausa(espera.ms); if (parado(ctx, guild.id) || !guild.members.cache.has(m.id)) return; const outro = guild.systemChannel; if (escreve(outro, m)) msg = await avisar(ctx, outro, m, texto, components); else await ctx.dm(m.user, guild, `✅ Verificação concluída em **${guild.name}**. O servidor está liberado para você.${bt ? ' Quando puder, use `/triagem` lá dentro: leva um minuto.' : ''}`); }
  if (msg && components.length && !ctx.desligado) guardar(ctx, guild.id, m.id, msg.channelId, msg.id, 'feito');
}
// O canal de boas-vindas já era visível antes da verificação: a saudação saiu na entrada.
const jaSaudou = (ctx, m, b, v) => { const canal = m.guild.channels.cache.get(b.canalEntrada); if (b.quando === 'verificar') return false; const o = canal.permissionOverwrites?.cache; const todos = canal.permissionsFor(m.guild.roles.everyone)?.has(P.ViewChannel); return Boolean(todos && !o?.get(v.verificadoId)?.deny.has(P.ViewChannel)); };
const avisar = (ctx, canal, m, texto, components) => canal.send({ content: cortar(`<@${m.id}> ${texto}`, 2000), components, allowedMentions: { users: [m.id] } }).catch((e) => { console.error(`[${m.guild.name}] chegada: ${e.message}`); return null; });
const PADRAO = 'Olá, {pessoa}! Que bom ter você no **{servidor}**. 💙\nAqui é só para maiores de 18, então falta um passo: toque no botão e entre na call. **Não precisa falar nada.** Você ganha o acesso na hora e sai da call automaticamente.';

module.exports = {
  nome: 'chegada', titulo: 'Chegada', prefixo: 'cd', descricao: 'Recebe quem chega, ajuda na verificação e convida para a triagem.', comandos: [],
  padrao: { ativo: true, imagem: true, texto: null },
  campos: [
    { chave: 'ativo', nome: 'Receber quem chega', tipo: 'bool', dica: 'Marca a pessoa no canal de verificação. Depois que ela se verifica, avisa que deu certo e convida para a triagem.' },
    { chave: 'imagem', nome: 'Cartão na chegada', tipo: 'bool', dica: 'Imagem com a foto da pessoa.' },
    { chave: 'texto', nome: 'Texto da chegada', tipo: 'texto', max: 1000, dica: 'Vazio: usa o padrão. Aceita {pessoa}, {nome}, {servidor} e {membros}.' },
  ],
  esquema: 'CREATE TABLE IF NOT EXISTS chegada_membros (guild TEXT, usuario TEXT, canal TEXT, msg TEXT, fase TEXT, PRIMARY KEY (guild, usuario)) WITHOUT ROWID;',
  componente(i, ctx) {
    const v = ctx.verif(i.guildId); if (!v?.ativo) return i.reply({ content: 'A verificação não está ligada.', flags: 64 });
    return i.reply({ flags: 64, content: [`**1.** Toque em **Entrar na call e liberar**, ou entre em <#${v.vozId}>.`, '**2.** Se o Discord perguntar sua idade, responda na tela dele. **A equipe nunca pede documento nem foto.**', '**3.** Pronto! O bot libera o servidor e tira você da call. Seu microfone não é usado.', '', '**Não deu certo?**', '• Saia de outra call antes de entrar nesta.', '• No iPhone, talvez seja preciso liberar conteúdo +18 nas configurações do Discord pelo computador ou navegador.', `• Continua travado? ${ctx.cfg(i.guildId, 'atendimento').ativo ? 'Mande uma mensagem privada para mim, e a equipe responde.' : 'Chame alguém da equipe no privado.'}`].join('\n') });
  },
  eventos: {
    guildMemberAdd: receber,
    async guildMemberUpdate(ctx, a, d) {
      const v = ctx.verif(d.guild.id); if (!v?.ativo || d.user.bot) return; if (v.limitadoId && d.roles.cache.has(v.limitadoId)) { const l = linhaDe(ctx, d.guild.id, d.id); if (l?.fase === 'espera') { ctx.db.run('DELETE FROM chegada_membros WHERE guild = ? AND usuario = ?', d.guild.id, d.id); await apagar(d.guild, l); } }
      if (a.partial || verificado(v, a) || !verificado(v, d)) return; await liberado(ctx, d);
    },
    async guildMemberRemove(ctx, m) { const l = linhaDe(ctx, m.guild.id, m.id); if (!l) return; ctx.db.run('DELETE FROM chegada_membros WHERE guild = ? AND usuario = ?', m.guild.id, m.id); if (l.fase === 'espera') await apagar(m.guild, l); },
  },
  preparar(ctx) { ctx.bus.on('triagemFeita', ({ guild, id }) => { const l = linhaDe(ctx, guild.id, id); if (l?.fase === 'feito' && l.msg) { guardar(ctx, guild.id, id, null, null, 'feito'); mensagemDe(guild, l)?.edit(l.msg, { components: [] }).catch(() => {}); } }); },
  async aoLigar(ctx) { // quem se verificou ou saiu com o bot desligado
    for (const l of ctx.db.all("SELECT * FROM chegada_membros WHERE fase = 'espera'")) { const g = ctx.client.guilds.cache.get(l.guild); const v = g && ctx.verif(g.id); if (!g || g.available === false) continue; const m = await g.members.fetch(l.usuario).catch((e) => (e.code === 10007 ? null : undefined)); if (m === undefined || (m && v?.ativo && !verificado(v, m))) continue; ctx.db.run('DELETE FROM chegada_membros WHERE guild = ? AND usuario = ?', l.guild, l.usuario); await apagar(g, l); }
  },
  PADRAO,
};
