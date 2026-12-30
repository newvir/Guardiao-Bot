// /perfil (cartão com imagem), /insignia, /avatar, /info e /ping.
const fs = require('node:fs'); const path = require('node:path');
const {
  SlashCommandBuilder, ContextMenuCommandBuilder, ApplicationCommandType, ActionRowBuilder, ButtonBuilder, ButtonStyle: B, StringSelectMenuBuilder, ModalBuilder, TextInputBuilder, TextInputStyle,
  AttachmentBuilder, ChannelType: C, PermissionFlagsBits: P, escapeMarkdown,
} = require('discord.js');
const { MIN, HORA, DIA, cortar, textoDuracao, quando } = require('../nucleo/util');
const { local, data } = require('../nucleo/contagem');
const { desenhar } = require('../nucleo/oficina');
const I = require('../nucleo/perfil-imagem'); const K = require('../nucleo/cartao'); const { emojiPng } = require('../nucleo/emojis');

const linha = (...c) => new ActionRowBuilder().addComponents(...c);
const botao = (id, rotulo, estilo = B.Secondary, off = false) => new ButtonBuilder().setCustomId(`pf:${id}`).setLabel(rotulo).setStyle(estilo).setDisabled(off);
const semPing = { allowedMentions: { parse: [] } }; const num = (n) => n.toLocaleString('pt-BR');
const COR = { '6ea0ff': 'Azul', '64e1f0': 'Ciano', '6ee68c': 'Verde', ffdc5a: 'Amarelo', ffa550: 'Laranja', ff6969: 'Vermelho', ff8cc8: 'Rosa', be8cff: 'Roxo', f0f2f8: 'Branco' };
const LIBERDADE = { padrao: 'Travado: todos usam o visual do servidor', prontos: 'Só predefinições: cada um escolhe uma', tudo: 'Liberado: cada um muda tudo' };
const PARTES = { nivel: 'Nível', msgs: 'Mensagens', voz: 'Tempo em call', casa: 'Tempo no servidor', niver: 'Aniversário', cargos: 'Cargos', insignias: 'Insígnias', atividade: 'Gráfico de atividade' };
const MESES = ['jan.', 'fev.', 'mar.', 'abr.', 'maio', 'jun.', 'jul.', 'ago.', 'set.', 'out.', 'nov.', 'dez.'];
const MAX_INSIGNIAS = 50;

// ---------- dados ----------
const ler = (ctx, gid, uid) => { const l = ctx.db.get('SELECT * FROM perfil_pessoas WHERE guild = ? AND usuario = ?', gid, uid); return { visual: l?.visual ? JSON.parse(l.visual) : null, frase: l?.frase ?? null, cargos: l?.cargos ? JSON.parse(l.cargos) : null, ocultos: l?.ocultos ? JSON.parse(l.ocultos) : [] }; };
function salvar(ctx, gid, uid, mud) { const p = { ...ler(ctx, gid, uid), ...mud }; ctx.db.run('INSERT OR REPLACE INTO perfil_pessoas VALUES (?, ?, ?, ?, ?, ?)', gid, uid, p.visual ? JSON.stringify(p.visual) : null, p.frase, p.cargos ? JSON.stringify(p.cargos) : null, JSON.stringify(p.ocultos)); return p; }
// Predefinições: as que vêm com o bot têm ID em texto; as do servidor, "s" + número.
const doServidor = (ctx, gid) => ctx.db.all('SELECT id, nome, visual, fundo IS NOT NULL AS temFundo FROM perfil_predefinicoes WHERE guild = ? ORDER BY id', gid).map((x) => ({ id: `s${x.id}`, nome: x.nome, visual: JSON.parse(x.visual), temFundo: Boolean(x.temFundo) }));
const predefinicoes = (ctx, gid) => [...doServidor(ctx, gid), ...(ctx.cfg(gid, 'perfil').soDoServidor && doServidor(ctx, gid).length ? [] : Object.entries(I.PRONTAS).map(([id, x]) => ({ id, ...x })))];
const fundoDaPre = (ctx, gid, id) => { const x = /^s(\d+)$/.exec(id ?? '') && ctx.db.get('SELECT fundo FROM perfil_predefinicoes WHERE guild = ? AND id = ?', gid, Number(id.slice(1))); return x?.fundo ? Buffer.from(x.fundo) : null; };
const ehAdmin = (m) => m.permissions.has(P.Administrator); const liberdade = (ctx, m) => (ehAdmin(m) ? 'tudo' : ctx.cfg(m.guild.id, 'perfil').liberdade);
/** O visual que vale para a pessoa agora: { visual, pre, fundo }. O que ela montou fica guardado, mesmo com o servidor travado. */
function visualDe(ctx, m) {
  const gid = m.guild.id; const nivel = liberdade(ctx, m); const meu = ler(ctx, gid, m.id).visual; const lista = predefinicoes(ctx, gid); const achar = (id) => lista.find((x) => x.id === id);
  const padrao = achar(ctx.cfg(gid, 'perfil').padrao) ?? lista[0]; const pre = nivel === 'padrao' ? padrao : meu?.pre ? achar(meu.pre) ?? padrao : nivel === 'tudo' && meu ? null : padrao;
  return pre ? { visual: I.limparVisual(pre.visual), pre: pre.id, fundo: fundoDaPre(ctx, gid, pre.id) } : { visual: I.limparVisual(meu), pre: null, fundo: null };
}
const podeFundo = (ctx, m) => liberdade(ctx, m) === 'tudo' && (ehAdmin(m) || ctx.cfg(m.guild.id, 'perfil').fundoProprio);
const arqFundo = (ctx, gid, uid) => path.join(ctx.pasta, `perfil-${gid}-${uid}.png`);
const tirarFundo = (ctx, gid, uid) => fs.rmSync(arqFundo(ctx, gid, uid), { force: true });
const tempoCurto = (ms) => { const h = Math.floor(ms / HORA); return h ? `${num(h)} h` : `${Math.floor(ms / MIN)} min`; };
// Pontos: 1 por mensagem e 1 a cada 2 minutos em call. O nível n começa em 25 x n².
const nivelDe = (msgs, voz) => { const p = msgs + Math.floor(voz / (2 * MIN)); const n = Math.floor(Math.sqrt(p / 25)); return { n, atual: p - 25 * n * n, proximo: 25 * (2 * n + 1) }; };
const casa = (ms) => (ms >= 365 * DIA ? `${Math.floor(ms / (365 * DIA))} ${ms >= 730 * DIA ? 'anos' : 'ano'}` : ms >= 30 * DIA ? `${Math.floor(ms / (30 * DIA))} ${ms >= 60 * DIA ? 'meses' : 'mês'}` : `${Math.max(0, Math.floor(ms / DIA))} dias`);

const cacheIcones = new Map(); const fotos = new Map();
const guardarEm = (mapa, k, v, max) => { mapa.delete(k); mapa.set(k, v); if (mapa.size > max) mapa.delete(mapa.keys().next().value); return v; };
async function baixarCom(mapa, url, max) { if (!url) return null; if (mapa.has(url)) return mapa.get(url); const b = await K.baixar(url).catch(() => null); return b ? guardarEm(mapa, url, b, max) : null; }
const insigniasDe = (ctx, gid) => new Map(ctx.db.all('SELECT * FROM perfil_insignias WHERE guild = ?', gid).map((x) => [x.cargo, { ...x, png: Buffer.from(x.png) }]));
const meusCargos = (ctx, m) => { const q = ctx.cfg(m.guild.id, 'geral').cargoQuarentena; return [...m.roles.cache.values()].filter((r) => r.id !== m.guild.id && r.id !== q).sort((a, b) => b.comparePositionTo(a)); };

async function montarCartao(ctx, m) {
  const { guild } = m; const p = ler(ctx, guild.id, m.id); const est = visualDe(ctx, m); const ve = (k) => !p.ocultos.includes(k); const n = ctx.numerosDe?.(guild, m.id) ?? null; const agora = ctx.agora(); const quadros = [];
  if (n && ve('msgs')) quadros.push({ titulo: 'Mensagens', valor: num(n.msgs), extra: n.posMsgs ? `${n.posMsgs}º lugar` : 'fora do ranking' });
  if (n && ve('voz')) quadros.push({ titulo: 'Em call', valor: tempoCurto(n.voz), extra: n.posVoz ? `${n.posVoz}º lugar` : 'fora do ranking' });
  if (ve('casa') && m.joinedTimestamp) { const d = data(local(ctx.cfg(guild.id, 'estatisticas').fuso, m.joinedTimestamp).dia); quadros.push({ titulo: 'No servidor', valor: casa(agora - m.joinedTimestamp), extra: `${MESES[d.m]} de ${d.a}` }); }
  const a = ve('niver') && ctx.cfg(guild.id, 'aniversarios').ativo ? ctx.db.get('SELECT dia, mes FROM aniversarios_datas WHERE guild = ? AND usuario = ? AND dia > 0', guild.id, m.id) : null; if (a) quadros.push({ titulo: 'Aniversário', valor: `${a.dia === 1 ? '1º' : a.dia} de ${MESES[a.mes - 1]}` });
  const todos = meusCargos(ctx, m); const ins = insigniasDe(ctx, guild.id); const escolhidos = p.cargos ? p.cargos.map((id) => todos.find((r) => r.id === id)).filter(Boolean) : todos.filter((r) => !r.managed && ins.get(r.id)?.modo !== 'insignia').slice(0, 4); const cargos = [];
  if (ve('cargos')) for (const r of escolhidos.slice(0, 4)) { const i = ins.get(r.id); const cor = r.color || 0x99aab5; cargos.push({ nome: i?.nome || r.name, cor: [cor >> 16, (cor >> 8) & 255, cor & 255], icone: i ? (i.modo === 'insignia' ? null : i.png) : (r.unicodeEmoji ? emojiPng(r.unicodeEmoji) : await baixarCom(cacheIcones, r.iconURL?.({ extension: 'png', size: 64 }), 100)) }); }
  const avatar = await baixarCom(fotos, m.displayAvatarURL({ extension: 'png', forceStatic: true, size: 256 }), 60); let { fundo } = est; if (!fundo && !est.pre && podeFundo(ctx, m)) { try { fundo = fs.readFileSync(arqFundo(ctx, guild.id, m.id)); } catch { /* sem fundo próprio */ } }
  return desenhar('perfil', { nome: K.nomeLegivel(m.displayName, m.user.username), usuario: m.user.username, frase: p.frase, visual: est.visual, avatar, fundo, cargos, insignias: ve('insignias') ? todos.map((r) => ins.get(r.id)).filter((x) => x && x.modo !== 'etiqueta').map((x) => x.png) : [], nivel: n && ve('nivel') ? nivelDe(n.msgs, n.voz) : null, quadros, dias: n && ve('atividade') ? n.dias : null });
}
const anexo = (png, m) => new AttachmentBuilder(png, { name: 'perfil.png', description: `Cartão de perfil de ${cortar(m.displayName, 60)}` });

// ---------- editar ----------
const ABAS = { prontos: ['Predefinições', 'Visuais prontos, em um toque'], cores: ['Cenário e cores', 'Fundo desenhado, tema e detalhes'], moldura: ['Moldura, foto e mascote', 'Borda do cartão e quem aparece nele'], efeito: ['Efeitos e painel', 'Neve, corações, neon e outros'], conteudo: ['Frase, cargos e o que aparece', 'Escolha o que mostrar'] };
const abasDe = (nivel) => (nivel === 'tudo' ? Object.keys(ABAS) : nivel === 'prontos' ? ['prontos', 'conteudo'] : ['conteudo']);
async function telaEditar(ctx, m, aba, aviso) {
  const gid = m.guild.id; const nivel = liberdade(ctx, m); const abas = abasDe(nivel); const at = abas.includes(aba) ? aba : abas[0]; const p = ler(ctx, gid, m.id); const { visual: v, pre } = visualDe(ctx, m);
  const menu = (id, dica, ops, min = 1, max = 1) => linha(new StringSelectMenuBuilder().setCustomId(`pf:${id}`).setPlaceholder(dica).setMinValues(min).setMaxValues(Math.min(max, ops.length)).addOptions(ops)); const opcoes = (l, atual, prefixo) => Object.entries(l).map(([value, x]) => ({ value, label: cortar(`${prefixo}: ${x.nome ?? x}`, 100), default: value === atual }));
  const comp = abas.length > 1 ? [menu('aba', 'O que mudar', abas.map((k) => ({ value: k, label: ABAS[k][0], description: ABAS[k][1], default: k === at })))] : [];
  if (at === 'prontos') for (const [id, dica, sv] of [['pre', 'Deste servidor', true], ['pre:bot', 'Prontas do bot', false]]) { const l = predefinicoes(ctx, gid).filter((x) => /^s\d+$/.test(x.id) === sv); if (l.length) comp.push(menu(id, dica, l.slice(0, 25).map((x) => ({ value: x.id, label: cortar(x.nome, 100), default: x.id === pre })))); }
  if (at === 'cores') comp.push(menu('v:cena', 'Cenário desenhado', opcoes(I.CENAS, v.cena, 'Cenário')), menu('v:tema', 'Tema de cores', opcoes(I.TEMAS, v.cor1 || v.cor2 ? null : v.tema, 'Tema')), menu('v:cor', 'Cor dos detalhes', [{ value: 'tema', label: 'Detalhes: cor do tema', default: !v.cor }, ...opcoes(COR, v.cor, 'Detalhes')]), linha(botao('codigos', 'Usar cores por código', B.Primary)));
  if (at === 'moldura') comp.push(menu('v:moldura', 'Moldura', opcoes(I.MOLDURAS, v.moldura, 'Moldura')), menu('v:foto', 'Foto', opcoes(I.FOTOS, v.foto, 'Foto')), menu('v:mascote', 'Mascote', opcoes(I.MASCOTES, v.mascote, 'Mascote')));
  if (at === 'efeito') comp.push(menu('v:efeito', 'Efeito', opcoes(I.EFEITOS, v.efeito, 'Efeito')), menu('v:painel', 'Painel', opcoes(I.PAINEIS, v.painel, 'Painel')));
  if (at === 'conteudo') {
    const cargos = meusCargos(ctx, m).filter((r) => !r.managed).slice(0, 25); const marcados = p.cargos?.filter((id) => cargos.some((r) => r.id === id)) ?? []; if (cargos.length) comp.push(menu('cargos', 'Cargos em destaque (até 4)', cargos.map((r) => ({ value: r.id, label: cortar(r.name, 100), default: marcados.includes(r.id) })), 0, 4));
    comp.push(menu('partes', 'O que aparece', Object.entries(PARTES).map(([value, label]) => ({ value, label, default: !p.ocultos.includes(value) })), 0, 8), linha(botao('frase', p.frase ? 'Mudar frase' : 'Escrever frase', B.Primary), botao('semfundo', 'Tirar minha imagem', B.Secondary, !fs.existsSync(arqFundo(ctx, gid, m.id))), botao('zerar', 'Voltar ao padrão', B.Danger)));
  }
  const dica = nivel === 'padrao' ? 'O visual deste servidor é igual para todos. Você escolhe a frase, os cargos e o que aparece.' : nivel === 'prontos' ? 'Neste servidor, você escolhe entre as predefinições.' : podeFundo(ctx, m) ? 'Para usar uma imagem sua no fundo: `/perfil fundo`.' : 'Imagem própria no fundo está desligada neste servidor.';
  return { content: `${aviso ? `${aviso}\n` : ''}**Seu perfil.** Tudo vale na hora.\n-# ${dica}`, ...semPing, files: [anexo(await montarCartao(ctx, m), m)], attachments: [], components: comp };
}
const ritmo = new Map();
const esperar = (ctx, i) => { const t = ctx.agora(); const k = `${i.guildId}:${i.user.id}`; if ((ritmo.get(k) ?? 0) > t) throw new Error('Calma! Espere alguns segundos e tente de novo.'); guardarEm(ritmo, k, t + 4000, 2000); };
async function receberImagem(a, limite) { // o Discord converte JPG, WEBP e GIF para PNG no endereço de prévia
  if (!a.contentType?.startsWith('image/')) throw new Error('Envie uma imagem.'); if (a.size > 10e6) throw new Error('Use uma imagem de até 10 MB.'); let q = ''; if (a.width && a.height) { const e = Math.min(1, Math.max(limite[0] / a.width, limite[1] / a.height)); q = `&width=${Math.ceil(a.width * e)}&height=${Math.ceil(a.height * e)}`; }
  for (const u of [`${a.proxyURL}${a.proxyURL.includes('?') ? '&' : '?'}format=png${q}`, a.url]) { try { const b = await K.baixar(u); K.lerPng(b); return b; } catch { /* tenta o próximo endereço */ } } throw new Error('Não consegui abrir essa imagem. Salve como PNG e envie de novo.');
}
async function comandoPerfil(i, ctx) {
  const sub = i.options.getSubcommand(); const publico = sub === 'ver'; await i.deferReply(publico ? {} : { flags: 64 });
  if (sub === 'limpar') {
    if (!ctx.ehStaff(i.member)) throw new Error('Só a equipe pode usar isso.'); const u = i.options.getUser('pessoa'); salvar(ctx, i.guildId, u.id, { frase: null }); tirarFundo(ctx, i.guildId, u.id);
    await ctx.log(i.guild, 'Perfil limpo pela equipe', `**Pessoa:** <@${u.id}>\n**Por:** <@${i.user.id}>\nTirei a frase e a imagem de fundo.`); return i.editReply({ content: `✅ Tirei a frase e a imagem de fundo do perfil de <@${u.id}>.`, ...semPing });
  }
  esperar(ctx, i); const eu = i.member;
  if (sub === 'editar') return i.editReply(await telaEditar(ctx, eu));
  if (sub === 'fundo') {
    if (!podeFundo(ctx, eu)) throw new Error('Imagem própria no fundo está desligada neste servidor. Um administrador libera em `/predefinicao regras`.'); if (ctx.emQuarentena(i.guildId, i.user.id)) throw new Error('Você está em quarentena.');
    fs.writeFileSync(arqFundo(ctx, i.guildId, i.user.id), I.prepararFundoPerfil(await receberImagem(i.options.getAttachment('imagem'), [I.L, I.A]))); const { pre } = visualDe(ctx, eu); if (pre) salvar(ctx, i.guildId, eu.id, { visual: visualDe(ctx, eu).visual }); // a imagem da predefinição venceria a dela
    return i.editReply(await telaEditar(ctx, eu, null, '✅ Imagem salva.'));
  }
  const u = i.options.getUser('pessoa') ?? i.user; if (u.bot) throw new Error('Bots não têm perfil.'); const m = u.id === i.user.id ? eu : await i.guild.members.fetch(u.id).catch(() => null); if (!m) throw new Error('Essa pessoa não está no servidor.');
  return i.editReply({ files: [anexo(await montarCartao(ctx, m), m)], ...semPing });
}
async function componente(i, ctx) {
  const [, acao] = i.customId.split(':'); const gid = i.guildId; const uid = i.user.id;
  if (acao === 'frase') { const t = new TextInputBuilder().setCustomId('v').setLabel('Sua frase (vazio tira)').setStyle(TextInputStyle.Short).setMaxLength(120).setRequired(false).setPlaceholder('Emojis não aparecem na imagem'); const f = ler(ctx, gid, uid).frase; if (f) t.setValue(f); return i.showModal(new ModalBuilder().setCustomId('pf:salvar').setTitle('Frase do perfil').addComponents(linha(t))); }
  if (acao === 'codigos') { const { visual: v } = visualDe(ctx, i.member); const c = (id, rotulo, atual) => { const t = new TextInputBuilder().setCustomId(id).setLabel(rotulo).setStyle(TextInputStyle.Short).setMaxLength(7).setRequired(false).setPlaceholder('#5865f2 · vazio usa a do tema'); if (atual) t.setValue(`#${atual}`); return linha(t); }; return i.showModal(new ModalBuilder().setCustomId('pf:hex').setTitle('Cores por código').addComponents(c('cor1', 'Fundo, canto de cima', v.cor1), c('cor2', 'Fundo, canto de baixo', v.cor2), c('cor', 'Detalhes', v.cor))); }
  await i.deferUpdate(); let aviso = null; const nivel = liberdade(ctx, i.member); let aba = { frase: 'conteudo', salvar: 'conteudo', cargos: 'conteudo', partes: 'conteudo', semfundo: 'conteudo', zerar: null, pre: 'prontos', hex: 'cores' }[acao] ?? null;
  // O painel pode ter ficado aberto de antes de o dono travar: confere aqui, e não só ao desenhar.
  const mudar = (x) => { if (nivel !== 'tudo') { aviso = '🔒 Este servidor não deixa mudar isso.'; return; } salvar(ctx, gid, uid, { visual: I.limparVisual({ ...visualDe(ctx, i.member).visual, ...x }) }); };
  if (acao === 'aba') [aba] = i.values;
  if (acao === 'pre') { if (nivel === 'padrao') aviso = '🔒 Este servidor não deixa mudar isso.'; else if (predefinicoes(ctx, gid).some((x) => x.id === i.values[0])) { salvar(ctx, gid, uid, { visual: { pre: i.values[0] } }); if (fs.existsSync(arqFundo(ctx, gid, uid))) aviso = 'Sua imagem ficou guardada. Ela volta quando você mudar qualquer coisa no visual.'; } }
  if (acao === 'v') { const [k, x] = [i.customId.split(':')[2], i.values[0]]; aba = { tema: 'cores', cor: 'cores', cena: 'cores', mascote: 'moldura', moldura: 'moldura', foto: 'moldura', efeito: 'efeito', painel: 'efeito' }[k]; if (aba) mudar(k === 'tema' ? { tema: x, cor1: null, cor2: null } : { [k]: x === 'tema' ? null : x });
    if (!aviso && k === 'cena' && x !== 'nenhuma' && podeFundo(ctx, i.member) && fs.existsSync(arqFundo(ctx, gid, uid))) aviso = '⚠️ Sua imagem está na frente do cenário. Para ver o cenário, use **Tirar minha imagem** na parte da frase.'; else if (!aviso && k === 'tema' && visualDe(ctx, i.member).visual.cena !== 'nenhuma') aviso = '⚠️ O cenário desenhado cobre o fundo do tema. Para ver o tema, escolha **Cenário: Nenhum**.'; }
  if (acao === 'hex') { const x = {}; for (const k of ['cor1', 'cor2', 'cor']) { const t = i.fields.getTextInputValue(k).trim().replace(/^#/, ''); if (t && !I.deHex(t)) aviso = `⚠️ "${cortar(t, 10)}" não é um código de cor. Use algo como \`#5865f2\`.`; x[k] = t || null; } if (!aviso) mudar(x); }
  if (acao === 'salvar') { const v = i.fields.getTextInputValue('v').trim(); const p = v && await ctx.textoBarrado?.(i.guild, i.member, v); if (p) aviso = `⚠️ Não posso usar essa frase: ${p}.`; else if (v && !I.legivel(v)) aviso = '⚠️ Não sei desenhar essas letras. Use letras comuns.'; else salvar(ctx, gid, uid, { frase: v || null }); }
  if (acao === 'cargos') salvar(ctx, gid, uid, { cargos: i.values.length ? i.values.filter((id) => i.member.roles.cache.has(id)).slice(0, 4) : null });
  if (acao === 'partes') salvar(ctx, gid, uid, { ocultos: Object.keys(PARTES).filter((k) => !i.values.includes(k)) });
  if (acao === 'semfundo') tirarFundo(ctx, gid, uid);
  if (acao === 'zerar') { tirarFundo(ctx, gid, uid); ctx.db.run('DELETE FROM perfil_pessoas WHERE guild = ? AND usuario = ?', gid, uid); }
  return i.editReply(await telaEditar(ctx, i.member, aba, aviso));
}

// ---------- insígnias ----------
async function comandoInsignia(i, ctx) {
  const sub = i.options.getSubcommand(); const gid = i.guildId; const MODO = { ambos: 'etiqueta e insígnia', etiqueta: 'só etiqueta', insignia: 'só insígnia' };
  if (sub === 'lista') { const l = [...insigniasDe(ctx, gid).values()]; return i.editReply(await ctx.emImagem(i, { ...semPing, embeds: [ctx.embed('Insígnias do servidor', l.map((x) => `${x.origem} <@&${x.cargo}>${x.nome ? ` · "${escapeMarkdown(x.nome)}"` : ''} · ${MODO[x.modo]}`).join('\n') || 'Nenhuma ainda. Crie com `/insignia definir`.')] }, { icone: 'estrela' })); }
  const r = i.guild.roles.cache.get(i.options.getRole('cargo').id);
  if (sub === 'remover') return i.editReply({ content: ctx.db.run('DELETE FROM perfil_insignias WHERE guild = ? AND cargo = ?', gid, r.id).changes ? `✅ ${r} não tem mais insígnia.` : `${r} não tinha insígnia.`, ...semPing });
  if (r.id === gid) throw new Error('@everyone não pode ter insígnia.'); const atual = ctx.db.get('SELECT * FROM perfil_insignias WHERE guild = ? AND cargo = ?', gid, r.id); const img = i.options.getAttachment('imagem'); const e = i.options.getString('emoji')?.trim();
  if (!atual && ctx.db.get('SELECT COUNT(*) AS n FROM perfil_insignias WHERE guild = ?', gid).n >= MAX_INSIGNIAS) throw new Error(`O limite é de ${MAX_INSIGNIAS} insígnias.`); let png = null; let origem; const pronta = i.options.getString('arte');
  if (pronta) { png = I.iconeArte(pronta); origem = '🎨'; if (!png) throw new Error('Escolha uma arte da lista.'); } else if (img) { png = await receberImagem(img, [128, 128]); origem = '🖼️'; } else if (e) {
    const m = /^<a?:\w+:(\d+)>$/.exec(e); if (m) { png = await K.baixar(`https://cdn.discordapp.com/emojis/${m[1]}.png?size=96`).catch(() => null); origem = i.guild.emojis.cache.has(m[1]) ? e : '🖼️'; if (!png) throw new Error('Não consegui baixar esse emoji. Envie a imagem dele em `imagem`.'); } else { png = emojiPng(e); origem = e; if (!png) throw new Error('Não reconheci esse emoji. Mande um só, ou use `imagem`.'); }
  } else if (atual) { png = Buffer.from(atual.png); origem = atual.origem; } else throw new Error('Escolha uma `arte`, um `emoji` ou envie uma `imagem`.');
  const lida = K.lerPng(png); if (lida.l > 512 || lida.a > 512) throw new Error('Essa imagem é grande demais para uma insígnia. Use até 512 x 512.'); if (png.length > 1e6) throw new Error('Use uma imagem de até 1 MB.');
  const nome = i.options.getString('nome')?.trim() || atual?.nome || null; const modo = i.options.getString('mostrar') ?? atual?.modo ?? 'ambos';
  ctx.db.run('INSERT OR REPLACE INTO perfil_insignias VALUES (?, ?, ?, ?, ?, ?)', gid, r.id, png, origem, nome, modo); await ctx.log(i.guild, 'Insígnia definida', `${r}: ${origem}\n**Por:** <@${i.user.id}>`);
  const q = await desenhar('perfil', { nome: K.nomeLegivel(i.member.displayName, i.user.username), usuario: i.user.username, frase: 'Exemplo de como fica no perfil.', avatar: await baixarCom(fotos, i.member.displayAvatarURL({ extension: 'png', forceStatic: true, size: 256 }), 60), cargos: modo === 'insignia' ? [] : [{ nome: nome || r.name, cor: [153, 170, 181], icone: png }], insignias: modo === 'etiqueta' ? [] : [png], quadros: [] });
  return i.editReply({ content: `✅ Quem tem ${r} agora mostra isso no \`/perfil\`: ${MODO[modo]}.`, files: [new AttachmentBuilder(q, { name: 'exemplo.png' })], ...semPing });
}

// ---------- predefinições do servidor ----------
async function comandoPredefinicao(i, ctx) {
  const sub = i.options.getSubcommand(); const gid = i.guildId; const cfg = ctx.cfg(gid, 'perfil'); const meus = doServidor(ctx, gid);
  if (sub === 'lista' || (sub === 'regras' && !i.options.data[0].options?.length)) { const todas = predefinicoes(ctx, gid); const pd = todas.find((x) => x.id === cfg.padrao) ?? todas[0]; return i.editReply({ embeds: [ctx.embed('Predefinições de perfil', `**Deste servidor:** ${meus.map((x) => escapeMarkdown(x.nome) + (x.temFundo ? ' 🖼️' : '')).join(', ') || 'nenhuma'}\n**Do bot:** ${Object.values(I.PRONTAS).map((x) => x.nome).join(', ')}${cfg.soDoServidor && meus.length ? ' (escondidas)' : ''}\n\n**Visual padrão:** ${escapeMarkdown(pd.nome)}\n**Membros:** ${LIBERDADE[cfg.liberdade]}\n**Imagem própria:** ${cfg.fundoProprio ? 'liberada' : 'desligada'}`)] }); }
  if (sub === 'regras') {
    const x = { liberdade: i.options.getString('membros'), padrao: i.options.getString('padrao'), fundoProprio: i.options.getBoolean('imagem_propria'), soDoServidor: i.options.getBoolean('so_do_servidor') }; const m = Object.fromEntries(Object.entries(x).filter(([, v]) => v != null));
    if (m.padrao && ![...meus.map((y) => y.id), ...Object.keys(I.PRONTAS)].includes(m.padrao)) throw new Error('Escolha uma predefinição da lista.'); if (m.soDoServidor && !meus.length) throw new Error('Crie uma predefinição do servidor antes, com `/predefinicao salvar`.'); const n = ctx.salvarCfg(gid, 'perfil', m);
    await ctx.log(i.guild, 'Regras do perfil mudadas', `**Membros:** ${LIBERDADE[n.liberdade]}\n**Por:** <@${i.user.id}>`); return i.editReply(`✅ Salvo. **Membros:** ${LIBERDADE[n.liberdade]}.${n.liberdade !== 'tudo' && n.fundoProprio ? '\n-# A imagem própria só vale com tudo liberado.' : ''}\n-# O que cada pessoa montou fica guardado e volta se você liberar.`);
  }
  if (sub === 'apagar') { const x = meus.find((y) => y.id === i.options.getString('nome')); if (!x) throw new Error('Escolha uma predefinição deste servidor na lista.'); ctx.db.run('DELETE FROM perfil_predefinicoes WHERE guild = ? AND id = ?', gid, Number(x.id.slice(1))); return i.editReply(`✅ Predefinição **${escapeMarkdown(x.nome)}** apagada. Quem usava volta ao visual padrão.`); }
  const nome = i.options.getString('nome').trim(); if (!nome) throw new Error('Escreva o nome.'); const igual = meus.find((x) => x.nome.toLowerCase() === nome.toLowerCase()); if (!igual && meus.length >= 14) throw new Error('O limite é de 14 predefinições do servidor. Apague alguma antes.');
  const est = visualDe(ctx, i.member); let { fundo } = est; if (!fundo && !est.pre) { try { fundo = fs.readFileSync(arqFundo(ctx, gid, i.user.id)); } catch { /* sem imagem */ } }
  if (igual) ctx.db.run('UPDATE perfil_predefinicoes SET nome = ?, visual = ?, fundo = ? WHERE id = ?', nome, JSON.stringify(est.visual), fundo, Number(igual.id.slice(1))); else ctx.db.run('INSERT INTO perfil_predefinicoes (guild, nome, visual, fundo) VALUES (?, ?, ?, ?)', gid, nome, JSON.stringify(est.visual), fundo);
  return i.editReply({ content: `✅ Predefinição **${escapeMarkdown(nome)}** ${igual ? 'atualizada' : 'criada'} com o visual do seu perfil${fundo ? ', com a imagem de fundo' : ''}. Para virar o padrão: \`/predefinicao regras\`.`, files: [anexo(await montarCartao(ctx, i.member), i.member)], ...semPing });
}

// ---------- avatar, info e ping ----------
async function comandoAvatar(i, ctx) {
  const u = await ctx.client.users.fetch((i.options.getUser('pessoa') ?? i.user).id, { force: true }); const m = i.guild.members.cache.get(u.id); const geral = u.displayAvatarURL({ size: 1024 }); const aqui = m?.avatar ? m.displayAvatarURL({ size: 1024 }) : null; const banner = u.bannerURL?.({ size: 1024 });
  const link = (rotulo, url) => new ButtonBuilder().setStyle(B.Link).setLabel(rotulo).setURL(url); return i.editReply({ embeds: [ctx.embed(`Foto de ${m?.displayName ?? u.displayName}`, aqui ? 'Esta é a foto que ela usa neste servidor.' : '').setImage(aqui ?? geral)], components: [linha(link('Abrir foto', geral), ...(aqui ? [link('Foto deste servidor', aqui)] : []), ...(banner ? [link('Abrir banner', banner)] : []))] });
}
const NOMES_PODER = { Administrator: 'Administrador', ManageGuild: 'Gerenciar servidor', ManageRoles: 'Gerenciar cargos', ManageChannels: 'Gerenciar canais', BanMembers: 'Banir', KickMembers: 'Expulsar', ModerateMembers: 'Aplicar castigo', ManageMessages: 'Gerenciar mensagens', MentionEveryone: 'Marcar @everyone' };
const poderes = (p) => (p.has(P.Administrator) ? 'Administrador (tudo)' : Object.entries(NOMES_PODER).filter(([k]) => p.has(P[k])).map(([, n]) => n).join(', ') || 'Nenhum especial');
async function comandoInfo(i, ctx) {
  const sub = i.options.getSubcommand(); const { guild } = i; const campo = (name, value, inline = true) => ({ name, value: cortar(String(value), 1024), inline });
  if (sub === 'pessoa') {
    const u = i.options.getUser('pessoa') ?? i.user; const m = await guild.members.fetch(u.id).catch(() => null); const cargos = m ? meusCargos(ctx, m) : [];
    const e = ctx.embed(m?.displayName ?? u.displayName, `<@${u.id}> · \`${u.username}\`${u.bot ? ' · bot' : ''}`).setThumbnail((m ?? u).displayAvatarURL({ size: 256 })).addFields(campo('ID', `\`${u.id}\``), campo('Conta criada', `${quando(u.createdTimestamp, 'D')} (${quando(u.createdTimestamp, 'R')})`));
    if (m) e.addFields(campo('Entrou aqui', m.joinedTimestamp ? `${quando(m.joinedTimestamp, 'D')} (${quando(m.joinedTimestamp, 'R')})` : '—'), ...(m.premiumSinceTimestamp ? [campo('Impulsiona desde', quando(m.premiumSinceTimestamp, 'D'))] : []), campo('Poderes', m.id === guild.ownerId ? 'Dono do servidor' : poderes(m.permissions), false), campo(`Cargos (${cargos.length})`, cargos.slice(0, 30).map((r) => `${r}`).join(' ') || 'Nenhum', false)); else e.addFields(campo('Neste servidor', 'Não está'));
    return i.editReply(await ctx.emImagem(i, { embeds: [e], ...semPing }));
  }
  if (sub === 'cargo') {
    const r = guild.roles.cache.get(i.options.getRole('cargo').id); return i.editReply(await ctx.emImagem(i, { ...semPing, embeds: [ctx.embed(r.name, `${r}`, r.color || 'info').addFields(campo('ID', `\`${r.id}\``), campo('Cor', r.color ? r.hexColor : 'sem cor'), campo('Criado', quando(r.createdTimestamp, 'D')), campo('Pessoas que conheço', num(r.id === guild.id ? guild.memberCount : r.members.size)), campo('Separado na lista', r.hoist ? 'sim' : 'não'), campo('Pode ser marcado', r.mentionable ? 'por todos' : 'só pela equipe'), campo('Poderes', poderes(r.permissions), false))] }, { icone: 'escudo' }));
  }
  const t = (...x) => guild.channels.cache.filter((c) => x.includes(c.type)).size; const e = ctx.embed(guild.name, guild.description ?? '').addFields(campo('ID', `\`${guild.id}\``), campo('Dono', `<@${guild.ownerId}>`), campo('Criado', `${quando(guild.createdTimestamp, 'D')} (${quando(guild.createdTimestamp, 'R')})`), campo('Membros', num(guild.memberCount)), campo('Canais', `${t(C.GuildText, C.GuildAnnouncement, C.GuildForum, C.GuildMedia)} de texto, ${t(C.GuildVoice, C.GuildStageVoice)} de voz`), campo('Cargos', guild.roles.cache.size - 1), campo('Emojis', guild.emojis.cache.size), campo('Impulsos', `${guild.premiumSubscriptionCount ?? 0} (nível ${guild.premiumTier ?? 0})`));
  if (guild.icon) e.setThumbnail(guild.iconURL({ size: 256 })); return i.editReply(await ctx.emImagem(i, { embeds: [e], ...semPing }, { icone: 'coroa' }));
}
async function comandoPing(i, ctx) {
  const t = Date.now(); await i.editReply('Medindo…'); const ida = Date.now() - t; const ws = Math.round(ctx.client.ws.ping); const nota = ida < 300 ? '🟢 Tudo certo' : ida < 900 ? '🟡 Um pouco lento' : '🔴 Lento';
  return i.editReply({ content: '', embeds: [ctx.embed(nota, `**Resposta:** ${ida} ms\n**Ligação com o Discord:** ${ws >= 0 ? `${ws} ms` : 'medindo'}\n**No ar há:** ${textoDuracao(Math.round(process.uptime()) * 1000)}`)] });
}

const cmd = (nome, desc) => new SlashCommandBuilder().setName(nome).setDescription(desc);
const oPessoa = (desc, obr = false) => (o) => o.setName('pessoa').setDescription(desc).setRequired(obr);
const oCargo = (o) => o.setName('cargo').setDescription('Cargo').setRequired(true);
module.exports = {
  nome: 'perfil', titulo: 'Perfil', prefixo: 'pf', descricao: 'Cartão de perfil com imagem, predefinições e insígnias por cargo.',
  padrao: { liberdade: 'prontos', padrao: 'noite', fundoProprio: false, soDoServidor: false },
  campos: [{ chave: 'liberdade', nome: 'O que os membros mudam no perfil', tipo: 'opcao', opcoes: Object.entries(LIBERDADE), dica: 'Frase, cargos e o que aparece são sempre da pessoa.' }, { chave: 'fundoProprio', nome: 'Imagem própria no fundo', tipo: 'bool', dica: 'Só com tudo liberado. A equipe tira com /perfil limpar.' }, { chave: 'soDoServidor', nome: 'Só predefinições deste servidor', tipo: 'bool', dica: 'Esconde as que vêm com o bot.' }],
  esquema: `
CREATE TABLE IF NOT EXISTS perfil_pessoas (guild TEXT, usuario TEXT, visual TEXT, frase TEXT, cargos TEXT, ocultos TEXT, PRIMARY KEY (guild, usuario));
CREATE TABLE IF NOT EXISTS perfil_predefinicoes (id INTEGER PRIMARY KEY AUTOINCREMENT, guild TEXT, nome TEXT, visual TEXT NOT NULL, fundo BLOB);
CREATE TABLE IF NOT EXISTS perfil_insignias (guild TEXT, cargo TEXT, png BLOB NOT NULL, origem TEXT, nome TEXT, modo TEXT, PRIMARY KEY (guild, cargo));`,
  comandos: [
    { dados: cmd('perfil', 'Seu cartão com foto, nível, cargos e atividade')
      .addSubcommand((s) => s.setName('ver').setDescription('Mostra o cartão').addUserOption(oPessoa('Sem escolher: você'))).addSubcommand((s) => s.setName('editar').setDescription('Muda cores, moldura, efeitos, frase e o que aparece'))
      .addSubcommand((s) => s.setName('fundo').setDescription('Usa uma imagem sua no fundo').addAttachmentOption((o) => o.setName('imagem').setDescription('O ideal é 1000 x 600').setRequired(true))).addSubcommand((s) => s.setName('limpar').setDescription('Equipe: tira a frase e a imagem do perfil de alguém').addUserOption(oPessoa('De quem', true))), permissao: 'todos', semDefer: true, executar: comandoPerfil },
    { dados: cmd('insignia', 'Emoji ou imagem de um cargo no cartão de perfil')
      .addSubcommand((s) => s.setName('definir').setDescription('Cria ou muda a insígnia de um cargo').addRoleOption(oCargo).addStringOption((o) => o.setName('emoji').setDescription('Um emoji comum ou do servidor').setMaxLength(80)).addStringOption((o) => o.setName('arte').setDescription('Desenho pronto do bot, como coroa, morango ou caveira').setAutocomplete(true)).addAttachmentOption((o) => o.setName('imagem').setDescription('Ou uma imagem sua, de preferência quadrada')).addStringOption((o) => o.setName('nome').setDescription('Texto da etiqueta. Sem escolher: o nome do cargo').setMaxLength(30)).addStringOption((o) => o.setName('mostrar').setDescription('Sem escolher: os dois').addChoices({ name: 'Os dois', value: 'ambos' }, { name: 'Só etiqueta com nome', value: 'etiqueta' }, { name: 'Só insígnia redonda', value: 'insignia' })))
      .addSubcommand((s) => s.setName('remover').setDescription('Tira a insígnia de um cargo').addRoleOption(oCargo)).addSubcommand((s) => s.setName('lista').setDescription('Mostra as insígnias')), permissao: 'admin', executar: comandoInsignia,
    autocompletar(i) { const t = String(i.options.getFocused()).toLowerCase(); return i.respond(Object.entries(I.ICONES).filter(([k, n]) => k.includes(t) || n.toLowerCase().includes(t)).slice(0, 25).map(([value, name]) => ({ name, value }))); } },
    { dados: cmd('predefinicao', 'Visuais prontos do perfil e o que os membros podem mudar')
      .addSubcommand((s) => s.setName('salvar').setDescription('Transforma o visual do seu perfil em predefinição').addStringOption((o) => o.setName('nome').setDescription('Se já existir, atualiza').setRequired(true).setMaxLength(40)))
      .addSubcommand((s) => s.setName('regras').setDescription('Trava ou libera a personalização, e escolhe o visual padrão').addStringOption((o) => o.setName('membros').setDescription('O que os membros podem mudar').addChoices(...Object.entries(LIBERDADE).map(([value, name]) => ({ name, value })))).addStringOption((o) => o.setName('padrao').setDescription('Visual de quem não escolheu').setAutocomplete(true)).addBooleanOption((o) => o.setName('imagem_propria').setDescription('Deixar cada um enviar uma imagem de fundo')).addBooleanOption((o) => o.setName('so_do_servidor').setDescription('Esconder as predefinições que vêm com o bot')))
      .addSubcommand((s) => s.setName('lista').setDescription('Mostra as predefinições e as regras')).addSubcommand((s) => s.setName('apagar').setDescription('Apaga uma predefinição do servidor').addStringOption((o) => o.setName('nome').setDescription('Escolha na lista').setRequired(true).setAutocomplete(true))), permissao: 'admin', executar: comandoPredefinicao,
    autocompletar(i, ctx) { const t = String(i.options.getFocused()).toLowerCase(); const l = [...doServidor(ctx, i.guildId), ...(i.options.getSubcommand() === 'regras' ? Object.entries(I.PRONTAS).map(([id, x]) => ({ id, nome: x.nome })) : [])]; return i.respond(l.filter((x) => x.nome.toLowerCase().includes(t)).slice(0, 25).map((x) => ({ name: cortar(x.nome, 100), value: x.id }))); } },
    { dados: cmd('avatar', 'Mostra a foto de alguém em tamanho grande').addUserOption(oPessoa('Sem escolher: você')), permissao: 'todos', executar: comandoAvatar },
    { dados: cmd('info', 'Dados de uma pessoa, do servidor ou de um cargo').addSubcommand((s) => s.setName('pessoa').setDescription('Conta, entrada, cargos e poderes').addUserOption(oPessoa('Sem escolher: você'))).addSubcommand((s) => s.setName('servidor').setDescription('Membros, canais, dono e impulsos')).addSubcommand((s) => s.setName('cargo').setDescription('Cor, pessoas e poderes de um cargo').addRoleOption(oCargo)), permissao: 'todos', executar: comandoInfo },
    { dados: cmd('ping', 'Mostra se o bot está rápido'), permissao: 'todos', executar: comandoPing },
    { dados: new ContextMenuCommandBuilder().setName('Ver perfil').setType(ApplicationCommandType.User), permissao: 'todos', async executar(i, ctx) { esperar(ctx, i); if (i.targetUser.bot) throw new Error('Bots não têm perfil.'); const m = await i.guild.members.fetch(i.targetUser.id).catch(() => null); if (!m) throw new Error('Essa pessoa não está no servidor.'); return i.editReply({ files: [anexo(await montarCartao(ctx, m), m)] }); } },
  ],
  componente,
  eventos: { roleDelete(ctx, r) { cacheIcones.clear(); void r; } }, // a insígnia fica: se o backup recriar o cargo, ela volta
  preparar(ctx) {
    // Liga um desenho pronto a um cargo, sem mexer em insígnia que o dono já definiu. true: o cargo tem insígnia.
    ctx.insigniaPronta = (gid, cargo, arte) => { if (ctx.db.get('SELECT 1 AS x FROM perfil_insignias WHERE guild = ? AND cargo = ?', gid, cargo)) return true; const png = I.iconeArte(arte); if (!png || ctx.db.get('SELECT COUNT(*) AS n FROM perfil_insignias WHERE guild = ?', gid).n >= MAX_INSIGNIAS) return false; ctx.db.run('INSERT INTO perfil_insignias VALUES (?, ?, ?, ?, ?, ?)', gid, cargo, png, '🎨', null, 'ambos'); return true; };
    ritmo.clear(); ctx.bus.on('idsTrocados', ({ guild, mapa }) => { for (const { cargo } of ctx.db.all('SELECT cargo FROM perfil_insignias WHERE guild = ?', guild.id)) if (mapa.has(cargo) && mapa.get(cargo) !== cargo) ctx.db.run('UPDATE OR REPLACE perfil_insignias SET cargo = ? WHERE guild = ? AND cargo = ?', mapa.get(cargo), guild.id, cargo); for (const l of ctx.db.all('SELECT usuario, cargos FROM perfil_pessoas WHERE guild = ? AND cargos IS NOT NULL', guild.id)) ctx.db.run('UPDATE perfil_pessoas SET cargos = ? WHERE guild = ? AND usuario = ?', JSON.stringify(JSON.parse(l.cargos).map((x) => mapa.get(x) ?? x)), guild.id, l.usuario); });
  },
  montarCartao, nivelDe,
};
