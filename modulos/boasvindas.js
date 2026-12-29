// Mensagem com imagem para quem entra e para quem sai. Tudo se ajusta no painel do /boas-vindas.
const fs = require('node:fs');
const path = require('node:path');
const { SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelSelectMenuBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, AttachmentBuilder, ChannelType: C, PermissionFlagsBits: P } = require('discord.js');
const { MIN, cortar } = require('../nucleo/util');
const K = require('../nucleo/cartao');

const linha = (...c) => new ActionRowBuilder().addComponents(...c);
const botao = (id, rotulo, estilo = ButtonStyle.Secondary, off = false) => new ButtonBuilder().setCustomId(`bv:${id}`).setLabel(rotulo).setStyle(estilo).setDisabled(off);
const num = (n) => n.toLocaleString('pt-BR'); const COR = { entrada: [0x57, 0xb8, 0x7b], saida: [0x9a, 0x9d, 0xa6] };
const TEXTOS = { textoEntrada: 'Texto de entrada', textoSaida: 'Texto de saída', textoDM: 'Mensagem privada' };
const AJUDA = '`{pessoa}` marca quem entrou · `{nome}` só o nome · `{servidor}` · `{membros}` total de membros';
const espera = { ms: 3000 }; // dá tempo de a quarentena ou o banimento aparecerem
const fundo = (ctx, gid) => path.join(ctx.pasta, `fundo-${gid}.png`);
const lerFundo = (ctx, gid) => { try { return fs.readFileSync(fundo(ctx, gid)); } catch { return null; } };
const pausa = (ms) => new Promise((ok) => { setTimeout(ok, ms).unref(); });
const escapar = (s) => s.replace(/([\\*_~`|>#[\]()<@])/g, '\\$1');
const preencher = (t, m) => cortar(t.replace(/\{(pessoa|nome|servidor|membros)\}/g, (_, k) => ({ pessoa: `<@${m.id}>`, nome: escapar(m.displayName), servidor: escapar(m.guild.name), membros: num(m.guild.memberCount) })[k]), 2000);

async function montar(ctx, m, tipo, extra) {
  const c = ctx.cfg(m.guild.id, 'boasvindas'); const ent = tipo === 'entrada'; const files = [];
  if (c.imagem) { const b = await K.cartaoDe(m, { titulo: ent ? 'Boas-vindas!' : 'Até mais!', linha: ent ? `Membro nº ${num(m.guild.memberCount)}` : `Agora somos ${num(m.guild.memberCount)}`, cor: COR[tipo], fundo: lerFundo(ctx, m.guild.id) }); files.push(new AttachmentBuilder(b, { name: `${tipo}.png`, description: ent ? 'Cartão de boas-vindas' : 'Cartão de despedida' })); }
  const content = preencher(c[ent ? 'textoEntrada' : 'textoSaida'] || (files.length ? '' : ent ? '{pessoa} chegou!' : '**{nome}** saiu.'), m); return { content: extra?.texto ? cortar(`${content || `<@${m.id}>`}\n${extra.texto}`, 2000) : content, files, ...(extra?.components?.length ? { components: extra.components } : {}), allowedMentions: ent ? { users: [m.id] } : { parse: [] } };
}
// Numa invasão, dezenas de boas-vindas só ajudariam a encher o chat.
const ritmo = new Map();
function muitos(ctx, gid) { const t = ctx.agora(); const l = (ritmo.get(gid) ?? []).filter((x) => t - x < 30_000); l.push(t); ritmo.set(gid, l); return l.length > 6; }
// extra: { texto, components } que entra na mesma mensagem. semCanal: só a mensagem privada. Devolve a mensagem publicada.
async function anunciar(ctx, m, tipo, { extra, semCanal = false, semDM = false } = {}) {
  const { guild } = m; const c = ctx.cfg(guild.id, 'boasvindas'); if (!c.ativo || m.user.bot || ctx.fechado?.(guild.id) || ctx.panico?.ativo(guild.id)) return;
  const canal = semCanal ? null : guild.channels.cache.get(tipo === 'entrada' ? c.canalEntrada : c.canalSaida); if ((!canal?.isTextBased() && !(tipo === 'entrada' && c.textoDM)) || muitos(ctx, `${guild.id}:${tipo}`)) return;
  await pausa(espera.ms); if (ctx.desligado) return;
  if (tipo === 'entrada' && (!guild.members.cache.has(m.id) || ctx.emQuarentena(guild.id, m.id))) return;
  if (tipo === 'saida' && (guild.members.cache.has(m.id) || ctx.db.get("SELECT 1 AS x FROM casos WHERE guild = ? AND usuario = ? AND tipo IN ('ban', 'kick', 'softban') AND criado_em > ?", guild.id, m.id, ctx.agora() - 2 * MIN) || guild.bans.cache.has(m.id))) return; // despedida de quem foi punido vira piada ou propaganda
  const msg = canal?.isTextBased() ? await canal.send(await montar(ctx, m, tipo, extra)).catch((e) => console.error(`[${guild.name}] boas-vindas: ${e.message}`)) : null;
  if (tipo === 'entrada' && c.textoDM && !semDM) await ctx.dm(m.user, guild, { content: preencher(c.textoDM, m), allowedMentions: { parse: [] } });
  return msg ?? null;
}
// Quem ainda não se verificou não vê o canal: marcar ali seria falar sozinho. A mensagem espera a verificação (modulos/chegada.js).
const enxerga = (ctx, m) => { const c = ctx.cfg(m.guild.id, 'boasvindas'); const canal = m.guild.channels.cache.get(c.canalEntrada); return !ctx.verif(m.guild.id)?.ativo || (c.quando !== 'verificar' && Boolean(canal?.permissionsFor(m)?.has(P.ViewChannel))); };

function tela(ctx, i, aviso) {
  const c = ctx.cfg(i.guildId, 'boasvindas'); const canal = (id) => (id && i.guild.channels.cache.has(id) ? `<#${id}>` : 'nenhum, não envio'); const tem = fs.existsSync(fundo(ctx, i.guildId)); const v = Boolean(ctx.verif(i.guildId)?.ativo);
  const menu = (id, texto, atual) => { const m = new ChannelSelectMenuBuilder().setCustomId(`bv:${id}`).setPlaceholder(texto).setMinValues(0).setMaxValues(1).setChannelTypes(C.GuildText, C.GuildAnnouncement); if (atual && i.guild.channels.cache.has(atual)) m.setDefaultChannels(atual); return linha(m); };
  return { content: '', files: [], attachments: [], embeds: [ctx.embed('Boas-vindas', `${aviso ? `${aviso}\n\n` : ''}**Entrada em:** ${canal(c.canalEntrada)}\n>>> ${c.textoEntrada || '(sem texto)'}`).addFields(
    { name: `Saída em: ${c.canalSaida ? '' : 'nenhum, não envio'}`.trim(), value: `${c.canalSaida ? `${canal(c.canalSaida)}\n` : ''}>>> ${cortar(c.textoSaida || '(sem texto)', 900)}` }, { name: 'Mensagem privada', value: c.textoDM ? `>>> ${cortar(c.textoDM, 900)}` : 'desligada' },
    { name: 'Imagem', value: c.imagem ? (tem ? 'ligada, com o seu fundo' : 'ligada, com o fundo padrão. Para usar o seu, envie em `/boas-vindas fundo`') : 'desligada', inline: true }, { name: 'Quando dar as boas-vindas', value: v ? (c.quando === 'verificar' ? 'depois da verificação +18' : 'assim que a pessoa puder ver o canal') : 'assim que a pessoa entra', inline: true }, { name: 'Nos textos', value: AJUDA })],
  components: [menu('entrada', 'Canal de entrada', c.canalEntrada), menu('saida', 'Canal de saída', c.canalSaida), linha(...Object.entries(TEXTOS).map(([k, n]) => botao(`txt:${k}`, n))),
    linha(botao('img', `Imagem: ${c.imagem ? 'ligada' : 'desligada'}`), botao('fundo', 'Tirar meu fundo', ButtonStyle.Secondary, !tem), botao('quando', c.quando === 'verificar' ? 'Avisar ao entrar' : 'Avisar só após verificar', ButtonStyle.Secondary, c.quando !== 'verificar' && !v)), linha(botao('ver:entrada', 'Ver como fica a entrada', ButtonStyle.Primary), botao('ver:saida', 'Ver como fica a saída', ButtonStyle.Primary))] };
}
// O Discord converte JPG, WEBP e GIF para PNG quando se pede pelo endereço de prévia.
async function receberFundo(ctx, i, a) {
  if (!a.contentType?.startsWith('image/')) throw new Error('Envie uma imagem.'); if (a.size > 10e6) throw new Error('Use uma imagem de até 10 MB.');
  let q = ''; if (a.width && a.height) { const e = Math.min(1, Math.max(K.L / a.width, K.A / a.height)); q = `&width=${Math.ceil(a.width * e)}&height=${Math.ceil(a.height * e)}`; } const previa = `${a.proxyURL}${a.proxyURL.includes('?') ? '&' : '?'}format=png${q}`;
  let png = null; for (const u of [previa, a.url]) { try { png = K.prepararFundo(await K.baixar(u)); break; } catch { /* tenta o próximo endereço */ } }
  if (!png) throw new Error('Não consegui abrir essa imagem. Salve como PNG e envie de novo.'); fs.writeFileSync(fundo(ctx, i.guildId), png);
}

module.exports = {
  nome: 'boasvindas', titulo: 'Boas-vindas', prefixo: 'bv', descricao: 'Mensagem com imagem para quem entra e quem sai.',
  padrao: { ativo: true, canalEntrada: null, canalSaida: null, textoEntrada: 'Olá, {pessoa}! Que bom ter você no **{servidor}**. Leia as regras e aproveite.', textoSaida: '**{nome}** saiu do servidor.', textoDM: null, imagem: true, quando: 'entrar' },
  comandos: [{ dados: new SlashCommandBuilder().setName('boas-vindas').setDescription('Painel das mensagens de entrada e saída').addAttachmentOption((o) => o.setName('fundo').setDescription('Imagem de fundo do cartão. O ideal é 1000 x 340')), permissao: 'admin',
    async executar(i, ctx) { const a = i.options.getAttachment('fundo'); if (a) { await receberFundo(ctx, i, a); ctx.salvarCfg(i.guildId, 'boasvindas', { imagem: true }); } return i.editReply(tela(ctx, i, a ? '✅ Fundo salvo. Veja como ficou nos botões azuis.' : null)); } }],
  async componente(i, ctx) {
    if (!i.memberPermissions.has(P.Administrator)) return i.reply({ content: 'Só administradores.', flags: 64 });
    const [, acao, a] = i.customId.split(':'); const c = ctx.cfg(i.guildId, 'boasvindas'); const salvar = (x) => { ctx.salvarCfg(i.guildId, 'boasvindas', x); return i.update(tela(ctx, i, '✅ Salvo.')); };
    if (acao === 'entrada' || acao === 'saida') { const canal = i.guild.channels.cache.get(i.values[0]); if (canal && !canal.permissionsFor(i.guild.members.me)?.has([P.ViewChannel, P.SendMessages, P.AttachFiles])) return i.update(tela(ctx, i, `⚠️ Não consigo escrever em ${canal}. Me dê acesso a ele e escolha de novo.`)); return salvar({ [acao === 'entrada' ? 'canalEntrada' : 'canalSaida']: canal?.id ?? null }); }
    if (acao === 'txt') { const t = new TextInputBuilder().setCustomId('v').setLabel(cortar(`${TEXTOS[a]} (vazio desliga)`, 45)).setStyle(TextInputStyle.Paragraph).setMaxLength(1500).setRequired(false).setPlaceholder('Use {pessoa}, {nome}, {servidor} e {membros}'); if (c[a]) t.setValue(c[a]); return i.showModal(new ModalBuilder().setCustomId(`bv:salvar:${a}`).setTitle(TEXTOS[a]).addComponents(linha(t))); }
    if (acao === 'salvar') return TEXTOS[a] ? salvar({ [a]: i.fields.getTextInputValue('v').trim() || null }) : null;
    if (acao === 'img') return salvar({ imagem: !c.imagem }); if (acao === 'quando') return salvar({ quando: c.quando === 'verificar' ? 'entrar' : 'verificar' });
    if (acao === 'fundo') { fs.rmSync(fundo(ctx, i.guildId), { force: true }); return i.update(tela(ctx, i, '✅ Voltei ao fundo padrão.')); }
    if (acao === 'ver') { await i.deferReply({ flags: 64 }); const p = await montar(ctx, i.member, a === 'saida' ? 'saida' : 'entrada'); return i.editReply({ ...p, content: p.content || undefined, allowedMentions: { parse: [] } }); }
  },
  eventos: {
    guildMemberAdd: (ctx, m) => (enxerga(ctx, m) ? anunciar(ctx, m, 'entrada') : ctx.cfg(m.guild.id, 'boasvindas').quando === 'verificar' ? null : anunciar(ctx, m, 'entrada', { semCanal: true })),
    guildMemberRemove: (ctx, m) => (m.partial ? null : anunciar(ctx, m, 'saida')),
  },
  preparar(ctx) { ritmo.clear(); ctx.darBoasVindas = (m, op) => anunciar(ctx, m, 'entrada', op); ctx.preencher = preencher; ctx.muitasEntradas = (chave) => muitos(ctx, chave); ctx.bus.on('idsTrocados', ({ guild, mapa }) => { const c = ctx.cfg(guild.id, 'boasvindas'); const t = (x) => mapa.get(x) ?? x; if (mapa.has(c.canalEntrada) || mapa.has(c.canalSaida)) ctx.salvarCfg(guild.id, 'boasvindas', { canalEntrada: t(c.canalEntrada), canalSaida: t(c.canalSaida) }); }); },
  espera, lerFundo,
};
