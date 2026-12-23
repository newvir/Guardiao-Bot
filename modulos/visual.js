// /decorar (enfeita ou limpa nomes de canais, categorias e cargos) e /tag (gerador de tags).
const { randomBytes } = require('node:crypto');
const {
  SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, ChannelSelectMenuBuilder, RoleSelectMenuBuilder,
  ModalBuilder, TextInputBuilder, TextInputStyle, ChannelType: C, PermissionFlagsBits: P,
} = require('discord.js');
const { MIN, cortar } = require('../nucleo/util');
const N = require('../nucleo/nomes');
const Tags = require('../nucleo/tags');

const linha = (...c) => new ActionRowBuilder().addComponents(...c);
const botao = (id, rotulo, estilo = ButtonStyle.Secondary, off = false) => new ButtonBuilder().setCustomId(`vi:${id}`).setLabel(rotulo).setStyle(estilo).setDisabled(off);
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const VOZ = [C.GuildVoice, C.GuildStageVoice];
const ALVOS = { canais: ['Todos os canais', 'canal'], categorias: ['Todas as categorias', 'categoria'], cargos: ['Todos os cargos', 'cargo'], esc_canais: ['Escolher canais', 'canal'], esc_categorias: ['Escolher categorias', 'categoria'], dentro: ['Canais de certas categorias', 'canal'], esc_cargos: ['Escolher cargos', 'cargo'] };
const LADOS = { inicio: 'começo', fim: 'fim', dois: 'os dois lados' };
const JANELA = 10 * MIN + 5000; // o Discord só aceita 2 trocas de nome por canal a cada 10 minutos

const sessoes = new Map();
const nova = (d) => { const id = randomBytes(5).toString('hex'); sessoes.set(id, d); setTimeout(() => sessoes.delete(id), 20 * MIN).unref(); return id; };
const achar = (guild, id, tipo) => (tipo === 'cargo' ? guild.roles.cache.get(id) : guild.channels.cache.get(id));
const espera = (ctx, gid, id) => { const l = ctx.db.all('SELECT em FROM visual_trocas WHERE guild = ? AND alvo = ? AND em > ? ORDER BY em DESC LIMIT 2', gid, id, ctx.agora() - JANELA); return l.length < 2 ? 0 : l[1].em + JANELA - ctx.agora(); };

function escolhidos(ctx, i, s) {
  const { guild } = i; const tipo = ALVOS[s.alvo][1]; const avisos = [];
  if (tipo === 'cargo') {
    const q = ctx.cfg(guild.id, 'geral').cargoQuarentena; const dono = i.user.id === guild.ownerId; let fora = 0;
    const l = [...guild.roles.cache.values()].filter((r) => r.id !== guild.id && (s.alvo === 'cargos' || s.ids.includes(r.id))).sort((a, b) => b.comparePositionTo(a)).filter((r) => { const pode = !r.managed && r.editable && r.id !== q && (dono || r.comparePositionTo(i.member.roles.highest) < 0); if (!pode) fora++; return pode; });
    if (fora) avisos.push(`Pulei ${plural(fora, 'cargo', 'cargos')}: de bots, da quarentena ou acima do meu ou do seu.`);
    return { tipo, avisos, itens: l.map((r) => ({ id: r.id, nome: r.name, tipo })) };
  }
  const canais = ctx.excecoes.canaisDe(guild).sort(ctx.excecoes.porPosicao); const ehCat = (c) => c.type === C.GuildCategory;
  const l = canais.filter((c) => (tipo === 'categoria' ? ehCat(c) && (s.alvo === 'categorias' || s.ids.includes(c.id)) : !ehCat(c) && (s.alvo === 'canais' || (s.alvo === 'dentro' ? s.ids.includes(c.parentId) : s.ids.includes(c.id)))));
  // Na tela, os canais de voz ficam sempre depois dos de texto da mesma categoria.
  const grupos = new Map(); for (const c of l) { const k = c.parentId ?? ''; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(c); } const lugar = new Map();
  for (const g of grupos.values()) { g.sort((a, b) => VOZ.includes(a.type) - VOZ.includes(b.type)); g.forEach((c, k) => lugar.set(c.id, g.length === 1 ? '・' : k === 0 ? '╭' : k === g.length - 1 ? '╰' : '├')); }
  const cats = canais.filter(ehCat).map((c) => c.id); const ordem = (c) => (c.parentId ? cats.indexOf(c.parentId) + 1 : 0);
  if (tipo === 'canal') l.sort((a, b) => ordem(a) - ordem(b) || VOZ.includes(a.type) - VOZ.includes(b.type));
  return { tipo, avisos, itens: l.map((c) => ({ id: c.id, nome: c.name, tipo, texto: tipo === 'canal' && !VOZ.includes(c.type), voz: VOZ.includes(c.type), lugar: lugar.get(c.id) })) };
}
function plano(ctx, i, s) {
  const e = escolhidos(ctx, i, s); const mudar = []; const avisos = [...e.avisos]; const vazios = []; const longos = []; const pc = []; const cel = []; const raros = new Set(); const esperar = [];
  for (const x of e.itens) {
    const novo = N.montar(x, s); if (!novo) { vazios.push(x.nome); continue; } if (novo === x.nome) continue;
    if (novo.length > 100) { longos.push(x.nome); continue; } if (x.tipo !== 'cargo' && espera(ctx, i.guildId, x.id)) { esperar.push(x); continue; }
    mudar.push({ ...x, novo }); const c = N.corta(novo, x.tipo); if (c.pc) pc.push(novo); if (c.celular) cel.push(novo); N.raros(novo).forEach((r) => raros.add(r));
  }
  if (vazios.length) avisos.push(`Mantive ${plural(vazios.length, 'nome', 'nomes')} feitos só de símbolos: ${vazios.slice(0, 3).join(', ')}.`);
  if (longos.length) avisos.push(`${plural(longos.length, 'nome passaria', 'nomes passariam')} de 100 letras.`);
  if (esperar.length) avisos.push(`${plural(esperar.length, 'canal já trocou', 'canais já trocaram')} de nome 2 vezes em 10 minutos, o limite do Discord. Espere ${Math.ceil(Math.max(...esperar.map((x) => espera(ctx, i.guildId, x.id))) / MIN)} min.`);
  return { ...e, mudar, avisos, pc, cel, raros: [...raros] };
}

function tela(ctx, i, sid, aviso) {
  const s = sessoes.get(sid); const topo = aviso ? `${aviso}\n\n` : ''; const linhas = [];
  linhas.push(linha(new StringSelectMenuBuilder().setCustomId(`vi:alvo:${sid}`).setPlaceholder('1. O que mudar').addOptions(Object.entries(ALVOS).map(([value, [label]]) => ({ value, label, default: s.alvo === value })))));
  const fim = (...b) => linha(...b, botao(`des:${sid}`, 'Desfazer última', ButtonStyle.Danger), botao(`orig:${sid}`, 'Nomes originais'));
  if (!s.alvo) return { content: '', embeds: [ctx.embed('Enfeitar nomes', `${topo}Escolha o que mudar. Você vê o antes e depois, e nada muda até clicar em **Aplicar**.\n\nTrocar de estilo substitui o enfeite anterior; não acumula.`)], components: [...linhas, fim()] };
  const tipo = ALVOS[s.alvo][1]; const precisa = /^esc_|dentro/.test(s.alvo);
  if (precisa) {
    const m = tipo === 'cargo' ? new RoleSelectMenuBuilder() : new ChannelSelectMenuBuilder().setChannelTypes(s.alvo === 'esc_canais' ? [C.GuildText, C.GuildVoice, C.GuildAnnouncement, C.GuildForum, C.GuildStageVoice, C.GuildMedia] : [C.GuildCategory]);
    m.setCustomId(`vi:ids:${sid}`).setPlaceholder(tipo === 'cargo' ? 'Quais cargos' : s.alvo === 'esc_canais' ? 'Quais canais' : 'Quais categorias').setMinValues(0).setMaxValues(25);
    const v = s.ids.filter((x) => achar(i.guild, x, tipo === 'cargo' ? 'cargo' : 'canal')); if (v.length) { if (tipo === 'cargo') m.setDefaultRoles(v); else m.setDefaultChannels(v); } linhas.push(linha(m));
  }
  const estilos = [...Object.entries(N.ESTILOS[tipo]).map(([value, [label]]) => ({ value, label })), { value: 'proprio', label: 'Meu próprio enfeite', description: 'Você digita o que vai antes e depois' }, { value: 'sem_emoji', label: 'Tirar só os emojis' }, { value: 'limpar', label: 'Tirar tudo e deixar simples', description: 'Sem emoji, símbolo ou letra diferente' }];
  linhas.push(linha(new StringSelectMenuBuilder().setCustomId(`vi:estilo:${sid}`).setPlaceholder('2. Estilo').addOptions(estilos.map((x) => ({ ...x, default: s.estilo === x.value })))));
  if (!s.estilo || (precisa && !s.ids.length)) return { content: '', embeds: [ctx.embed('Enfeitar nomes', `${topo}${!s.estilo ? 'Escolha um estilo.' : 'Escolha os itens no menu.'}`)], components: [...linhas, fim()] };
  const p = plano(ctx, i, s); const limpar = ['limpar', 'sem_emoji'].includes(s.estilo); const temE = s.estilo !== 'proprio' && !limpar && N.ESTILOS[tipo][s.estilo][1].includes('{e}');
  if (!limpar) linhas.push(linha(botao(`emoji:${sid}`, `Emoji: ${s.emoji === 'auto' ? (temE ? 'automático' : 'nenhum') : s.emoji === 'nenhum' ? 'nenhum' : s.emoji}`), botao(`lado:${sid}`, `Lado: ${LADOS[s.lado]}`, ButtonStyle.Secondary, s.estilo === 'proprio'), botao(`letra:${sid}`, `Letra: ${N.LETRAS[s.letra].nome}`), ...(s.estilo === 'proprio' ? [botao(`proprio:${sid}`, 'Editar enfeite')] : [])));
  linhas.push(fim(botao(`vai:${sid}`, p.mudar.length ? `Aplicar em ${p.mudar.length}` : 'Aplicar', ButtonStyle.Success, !p.mudar.length)));
  const av = [...p.avisos]; const amostra = (l) => l.slice(0, 2).map((x) => `\`${x}\``).join(', ');
  if (p.pc.length) av.push(`${plural(p.pc.length, 'nome pode', 'nomes podem')} aparecer cortado no **PC**: ${amostra(p.pc)}.`); if (p.cel.length) av.push(`${plural(p.cel.length, 'nome pode', 'nomes podem')} aparecer cortado no **celular**: ${amostra(p.cel)}.`);
  if (p.raros.length) av.push(`Estes símbolos podem virar quadradinho em alguns celulares: ${p.raros.slice(0, 8).join(' ')}`);
  if (['mini', 'negrito'].includes(s.letra) && !limpar) av.push('Letra diferente perde os acentos, não aparece na busca por nome e atrapalha quem usa leitor de tela.');
  if (s.letra === 'maiuscula' && !limpar && p.itens.some((x) => x.texto)) av.push('Canais de texto são sempre em minúsculas no Discord.');
  const ex = p.mudar.slice(0, 15).map((x) => `${x.nome}  →  **${x.novo.replace(/([*_~`|\\])/g, '\\$1')}**`); if (p.mudar.length > 15) ex.push(`… e mais ${p.mudar.length - 15}`);
  const bom = !av.length && p.mudar.length ? '\n\n✅ Deve caber bem no PC e no celular.' : '';
  return { content: '', embeds: [ctx.embed('Prévia (nada foi alterado)', `${topo}${ex.join('\n') || 'Nada para mudar: já está assim.'}${bom}${av.length ? `\n\n${av.map((x) => `⚠️ ${x}`).join('\n')}` : ''}`)], components: linhas };
}

// Devolve { feitos, erros }. Guarda o nome original e a lista para desfazer.
async function renomear(ctx, guild, lista, motivo, dizer, desfazendo = false) {
  const feitos = []; const erros = []; let k = 0;
  for (const x of lista) {
    if (++k % 10 === 0) await dizer(`Renomeando… ${k} de ${lista.length}`);
    const alvo = achar(guild, x.id, x.tipo); if (!alvo || alvo.name === x.novo) continue; const antes = alvo.name;
    const falta = x.tipo === 'cargo' ? 0 : espera(ctx, guild.id, x.id); if (falta > 0) { erros.push(`${antes}: espere ${Math.ceil(falta / MIN)} min (limite do Discord)`); continue; }
    try {
      if (x.tipo !== 'cargo') ctx.db.run('INSERT INTO visual_trocas VALUES (?, ?, ?)', guild.id, x.id, ctx.agora());
      // Se alguém já trocou o nome à mão, o Discord segura o pedido por minutos. O bot não fica preso esperando.
      let t; const r = await Promise.race([alvo.setName(x.novo, motivo).then(() => 'ok'), new Promise((ok) => { t = setTimeout(ok, 15_000, 'tarde'); })]); clearTimeout(t);
      feitos.push({ id: x.id, tipo: x.tipo, antes, novo: x.novo });
      if (!desfazendo) {
        const o = ctx.db.get('SELECT nome, ultimo FROM visual_originais WHERE guild = ? AND alvo = ?', guild.id, x.id);
        // Nome trocado à mão desde a última vez: o original passa a ser o que a pessoa escolheu.
        ctx.db.run('INSERT OR REPLACE INTO visual_originais VALUES (?, ?, ?, ?, ?)', guild.id, x.id, x.tipo, o && o.ultimo === antes ? o.nome : antes, alvo.name === x.novo || r === 'tarde' ? x.novo : alvo.name);
      }
      if (r === 'tarde') erros.push(`${antes}: o Discord pediu para esperar; deve mudar sozinho em até 10 min`);
    } catch (e) { erros.push(`${antes}: ${e.code === 50013 || e.code === 50001 ? 'me falta permissão' : e.message}`); }
  }
  return { feitos, erros };
}
const guardar = (ctx, gid, l) => { if (!l.length) return; ctx.db.run('INSERT INTO visual_desfazer (guild, itens, criado_em) VALUES (?, ?, ?)', gid, JSON.stringify(l), ctx.agora()); ctx.db.run('DELETE FROM visual_desfazer WHERE guild = ? AND id NOT IN (SELECT id FROM visual_desfazer WHERE guild = ? ORDER BY id DESC LIMIT 10)', gid, gid); };
const resumo = (r, verbo) => `${r.erros.length ? '⚠️' : '✅'} ${plural(r.feitos.length, `nome ${verbo}`, `nomes ${verbo}s`)}.${r.erros.length ? `\n${r.erros.slice(0, 8).map((x) => `• ${cortar(x, 150)}`).join('\n')}${r.erros.length > 8 ? `\n… e mais ${r.erros.length - 8}` : ''}` : ''}`;

const campo = (id, rotulo, valor, dica, max = 30) => { const t = new TextInputBuilder().setCustomId(id).setLabel(rotulo).setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(max).setPlaceholder(dica); if (valor) t.setValue(valor); return linha(t); };
const doServidor = /<a?:\w+:\d+>|^:\w+:$/;

// ---------- /tag ----------
const POR_PAGINA = 10;
const OPCOES_TAG = { ci: ['Ignorar maiúsculas', 'Trata A e a como a mesma letra'], lk: ['Aceitar parecidos', 'Usa símbolos que só lembram as letras'], rp: ['Pode repetir letra', 'Ex.: ⅱ no lugar de i'], cut: ['Pode tirar ou trocar letra', 'Só quando a palavra inteira não cabe'], fit: ['Só as que cabem', 'Esconde as maiores que o limite'], em: ['Emojis', 'O Discord recusa emojis na tag'], df: ['Símbolos quase ilegíveis', 'Ex.: ␆ = ACK, com letras minúsculas'] };
const bloqueados = (ctx, uid) => new Set(ctx.db.all('SELECT simbolo FROM visual_bloqueados WHERE usuario = ?', uid).map((x) => x.simbolo));
const procurar = (ctx, s) => Tags.buscar(s.texto, { ...s.op, bloq: bloqueados(ctx, s.autor) });
function telaTag(ctx, sid, aviso) {
  const s = sessoes.get(sid); const r = procurar(ctx, s); const bl = bloqueados(ctx, s.autor); const lim = s.op.lim; const paginas = Math.max(1, Math.ceil(r.lista.length / POR_PAGINA)); s.pagina = Math.min(Math.max(0, s.pagina), paginas - 1);
  const v = r.lista.slice(s.pagina * POR_PAGINA, (s.pagina + 1) * POR_PAGINA);
  const l = v.map((x) => `${x.len <= lim ? '✅' : '❌'} \`${x.s}\` · **${x.len}** de ${lim} · ${x.sc}% parecido${x.s.length > x.len ? ` · pode contar como ${x.s.length} e faltar em celulares` : ''}${x.trocas.length ? `\n-# ${x.trocas.map((p) => `${p.c} = ${p.src}`).join('  ')}${x.notas ? ` · mudança: ${x.notas.join(', ')}` : ''}` : x.notas ? `\n-# mudança: ${x.notas.join(', ')}` : ''}`);
  const topo = `**${r.palavra}** · ${r.cheio ? 'as 2000 combinações mais curtas (há mais)' : plural(r.total, 'combinação', 'combinações')} · ${r.cabem ? `${r.cabem} ${r.cabem === 1 ? 'cabe' : 'cabem'}` : 'nenhuma cabe'} em ${lim}`;
  const linhas = [
    linha(new StringSelectMenuBuilder().setCustomId(`vi:top:${sid}`).setPlaceholder('Opções').setMinValues(0).setMaxValues(7).addOptions(Object.entries(OPCOES_TAG).map(([value, [label, description]]) => ({ value, label, description, default: Boolean(s.op[value]) })))),
    linha(new StringSelectMenuBuilder().setCustomId(`vi:tlim:${sid}`).addOptions([2, 3, 4, 5, 6, 7, 8, 10, 12].map((n) => ({ value: String(n), label: `Tamanho: até ${n} caracteres`, description: n === 4 ? 'O limite da tag do Discord' : undefined, default: n === lim })))),
  ];
  if (v.length) linhas.push(linha(new StringSelectMenuBuilder().setCustomId(`vi:tcop:${sid}`).setPlaceholder('Pegar uma para copiar').addOptions(v.map((x, k) => ({ value: String(s.pagina * POR_PAGINA + k), label: cortar(x.s, 100), description: `${x.len} de ${lim} · ${x.sc}%` })))));
  const usados = [...new Map(v.flatMap((x) => x.trocas).map((p) => [p.c, p])).values()].slice(0, 25);
  if (usados.length) linhas.push(linha(new StringSelectMenuBuilder().setCustomId(`vi:tblo:${sid}`).setPlaceholder('O Discord recusou um símbolo? Bloqueie aqui').addOptions(usados.map((p) => ({ value: p.c, label: `${p.c} = ${p.src}` })))));
  linhas.push(linha(botao(`tant:${sid}`, '◀', ButtonStyle.Secondary, s.pagina === 0), botao(`tpro:${sid}`, '▶', ButtonStyle.Secondary, s.pagina >= paginas - 1), botao(`ttxt:${sid}`, 'Baixar todas', ButtonStyle.Secondary, !r.lista.length), botao(`tpal:${sid}`, 'Trocar palavra', ButtonStyle.Primary), botao(`tlib:${sid}`, `Liberar bloqueados (${bl.size})`, ButtonStyle.Secondary, !bl.size)));
  return { content: '', allowedMentions: { parse: [] }, embeds: [ctx.embed('Encurtador de tag', `${aviso ? `${aviso}\n\n` : ''}${topo}\n\n${l.join('\n') || 'Nada encontrado com essas opções.'}\n\nPágina ${s.pagina + 1} de ${paginas}\n-# O Discord não publica a lista de símbolos aceitos. Teste em Configurações do servidor > Tag do servidor (exige 3 impulsos).`).setTimestamp(null)], components: linhas };
}
const limparPalavra = (t) => t.replace(/[`<>@\\*_~|]/g, '').replace(/\s/g, '');
async function componenteTag(i, ctx, acao, sid, s) {
  if (acao === 'top') { for (const k of Object.keys(OPCOES_TAG)) s.op[k] = i.values.includes(k); s.pagina = 0; }
  else if (acao === 'tlim') { s.op.lim = Number(i.values[0]); s.pagina = 0; }
  else if (acao === 'tant') s.pagina--; else if (acao === 'tpro') s.pagina++;
  else if (acao === 'tcop') { const x = procurar(ctx, s).lista[Number(i.values[0])]; return i.reply({ content: x?.s ?? 'Essa opção mudou. Escolha de novo.', flags: 64, allowedMentions: { parse: [] } }); } // sozinha na mensagem: no celular é só segurar e copiar
  else if (acao === 'ttxt') { const r = procurar(ctx, s); return i.reply({ content: `${plural(r.lista.length, 'combinação', 'combinações')} de **${r.palavra}**:`, files: [{ name: 'tags.txt', attachment: Buffer.from(r.lista.map((x) => x.s).join('\r\n'), 'utf8') }], flags: 64, allowedMentions: { parse: [] } }); }
  else if (acao === 'tblo') { if (Tags.SIMBOLOS.has(i.values[0])) ctx.db.run('INSERT OR IGNORE INTO visual_bloqueados VALUES (?, ?)', i.user.id, i.values[0]); s.pagina = 0; return i.update(telaTag(ctx, sid, `Bloqueei \`${i.values[0]}\` para você. Ele não aparece mais nas suas buscas.`)); }
  else if (acao === 'tlib') ctx.db.run('DELETE FROM visual_bloqueados WHERE usuario = ?', i.user.id);
  else if (acao === 'tpal') return i.showModal(new ModalBuilder().setCustomId(`vi:tnov:${sid}`).setTitle('Trocar palavra').addComponents(linha(new TextInputBuilder().setCustomId('v').setLabel('Palavra').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(Tags.LETRAS_MAX))));
  else if (acao === 'tnov') { const t = limparPalavra(i.fields.getTextInputValue('v')); if (!t) return i.update(telaTag(ctx, sid, '⚠️ Escreva uma palavra com letras ou números.')); s.texto = t; s.pagina = 0; }
  return i.update(telaTag(ctx, sid));
}

module.exports = {
  nome: 'visual', titulo: 'Aparência e tags', prefixo: 'vi', descricao: 'Enfeita ou limpa nomes de canais, categorias e cargos, e gera tags com caracteres que juntam letras.',
  esquema: `
CREATE TABLE IF NOT EXISTS visual_trocas (guild TEXT, alvo TEXT, em INTEGER);
CREATE INDEX IF NOT EXISTS visual_trocas_alvo ON visual_trocas (guild, alvo, em);
CREATE TABLE IF NOT EXISTS visual_originais (guild TEXT, alvo TEXT, tipo TEXT, nome TEXT, ultimo TEXT, PRIMARY KEY (guild, alvo));
CREATE TABLE IF NOT EXISTS visual_bloqueados (usuario TEXT, simbolo TEXT, PRIMARY KEY (usuario, simbolo));
CREATE TABLE IF NOT EXISTS visual_desfazer (id INTEGER PRIMARY KEY, guild TEXT, itens TEXT, criado_em INTEGER);`,
  comandos: [
    { dados: new SlashCommandBuilder().setName('decorar').setDescription('Põe ou tira emojis, símbolos e letras diferentes dos nomes de canais, categorias e cargos'), permissao: 'admin', executar: (i, ctx) => i.editReply(tela(ctx, i, nova({ autor: i.user.id, guild: i.guildId, alvo: null, ids: [], estilo: null, emoji: 'auto', lado: 'inicio', letra: 'normal', antes: '', depois: '' }))) },
    { dados: new SlashCommandBuilder().setName('tag').setDescription('Mostra todas as formas de encurtar uma palavra com caracteres que juntam letras').addStringOption((o) => o.setName('texto').setDescription('Ex.: xibiu').setRequired(true).setMaxLength(Tags.LETRAS_MAX)).addIntegerOption((o) => o.setName('limite').setDescription('Tamanho máximo (padrão: 4, o da tag do Discord)').setMinValue(2).setMaxValue(12)), permissao: 'todos',
      executar(i, ctx) { const texto = limparPalavra(i.options.getString('texto')); if (!texto) throw new Error('Escreva uma palavra com letras ou números.'); const lim = i.options.getInteger('limite') ?? 4; return i.editReply(telaTag(ctx, nova({ autor: i.user.id, guild: i.guildId, tag: true, texto, pagina: 0, op: { ...Tags.PADRAO, lim: [9, 11].includes(lim) ? lim + 1 : lim } }))); } },
  ],
  async componente(i, ctx) {
    const [, acao, sid] = i.customId.split(':'); const s = sessoes.get(sid);
    if (/^t[a-z]{2,3}$/.test(acao)) { // /tag é para todos; cada painel só atende quem o abriu
      if (!s?.tag || s.autor !== i.user.id) return i.reply({ content: 'Este painel expirou ou é de outra pessoa. Use /tag.', flags: 64 });
      return componenteTag(i, ctx, acao, sid, s);
    }
    if (!i.memberPermissions.has(P.Administrator)) return i.reply({ content: 'Só administradores.', flags: 64 });
    if (!s || s.autor !== i.user.id || s.guild !== i.guildId) return i.update({ content: 'Este painel expirou ou é de outra pessoa. Use /decorar de novo.', embeds: [], components: [] });
    const dizer = (x) => i.editReply({ content: x, embeds: [], components: [] }).catch(() => {});
    if (acao === 'alvo') { const t = s.alvo && ALVOS[s.alvo][1]; [s.alvo] = i.values; s.ids = []; if (t !== ALVOS[s.alvo][1]) { s.estilo = null; s.letra = 'normal'; } }
    else if (acao === 'ids') s.ids = i.values;
    else if (acao === 'estilo') { [s.estilo] = i.values; if (s.estilo === 'proprio' && !s.antes && !s.depois) s.antes = '✦ '; }
    else if (acao === 'lado') s.lado = { inicio: 'fim', fim: 'dois', dois: 'inicio' }[s.lado];
    else if (acao === 'letra') { const k = Object.keys(N.LETRAS); s.letra = k[(k.indexOf(s.letra) + 1) % k.length]; }
    else if (acao === 'emoji') return i.showModal(new ModalBuilder().setCustomId(`vi:memoji:${sid}`).setTitle('Emoji').addComponents(campo('v', 'Um emoji para todos', ['auto', 'nenhum'].includes(s.emoji) ? '' : s.emoji, 'Vazio = automático. Digite "nenhum" para não usar', 16)));
    else if (acao === 'proprio') return i.showModal(new ModalBuilder().setCustomId(`vi:mproprio:${sid}`).setTitle('Meu próprio enfeite').addComponents(campo('antes', 'Antes do nome', s.antes, 'Ex.: ✦ ・ ou ╭─'), campo('depois', 'Depois do nome', s.depois, 'Ex.: ─╮ ou vazio')));
    else if (acao === 'memoji') {
      const v = i.fields.getTextInputValue('v').trim(); if (doServidor.test(v)) return i.update(tela(ctx, i, sid, '⚠️ Emojis próprios do servidor não funcionam em nomes. Use um emoji comum, do teclado.'));
      s.emoji = !v ? 'auto' : v.toLowerCase() === 'nenhum' ? 'nenhum' : v.replace(/[\s{}]/g, '') || 'auto'; if (s.estilo === 'proprio' && !['auto', 'nenhum'].includes(s.emoji)) { s.antes = `${s.emoji}${s.antes.replace(N.EMOJI, '')}`; }
    } else if (acao === 'mproprio') {
      const [a, d] = ['antes', 'depois'].map((k) => i.fields.getTextInputValue(k).replace(/[{}\n@#:]/g, '')); if (!a.trim() && !d.trim()) return i.update(tela(ctx, i, sid, '⚠️ Digite algo antes ou depois do nome.')); s.antes = a; s.depois = d;
    } else if (acao === 'vai') {
      if (!s.alvo || !s.estilo) return i.update(tela(ctx, i, sid)); const p = plano(ctx, i, s); if (!p.mudar.length) return i.update(tela(ctx, i, sid));
      await i.update({ content: 'Renomeando…', embeds: [], components: [] });
      const r = await ctx.comTrava(i.guildId, 'renomear', () => renomear(ctx, i.guild, p.mudar, `Aparência: ${i.user.tag}`, dizer)); guardar(ctx, i.guildId, r.feitos);
      if (r.feitos.length) await ctx.log(i.guild, 'Nomes enfeitados', `**Por:** <@${i.user.id}>\n${resumo(r, 'alterado')}`);
      return i.editReply(tela(ctx, i, sid, `${resumo(r, 'alterado')}${p.tipo === 'cargo' ? '' : '\nO Discord só deixa trocar o nome de cada canal **2 vezes a cada 10 minutos**. Desfazer conta como uma troca.'}`));
    } else if (acao === 'des' || acao === 'orig') {
      let l; let id = null; const dono = i.user.id === i.guild.ownerId;
      if (acao === 'des') { const u = ctx.db.get('SELECT * FROM visual_desfazer WHERE guild = ? ORDER BY id DESC LIMIT 1', i.guildId); if (!u) return i.update(tela(ctx, i, sid, 'Não há nada para desfazer.')); id = u.id; l = JSON.parse(u.itens).map((x) => ({ id: x.id, tipo: x.tipo, novo: x.antes, era: x.novo })); }
      else l = ctx.db.all('SELECT * FROM visual_originais WHERE guild = ?', i.guildId).map((x) => ({ id: x.alvo, tipo: x.tipo, novo: x.nome, era: x.ultimo }));
      // Só volta o que ainda está com o nome que o bot deu.
      l = l.filter((x) => { const a = achar(i.guild, x.id, x.tipo); return a && a.name === x.era && a.name !== x.novo && (x.tipo !== 'cargo' || (a.editable && (dono || a.comparePositionTo(i.member.roles.highest) < 0))); });
      if (!l.length) { if (id) ctx.db.run('DELETE FROM visual_desfazer WHERE id = ?', id); return i.update(tela(ctx, i, sid, acao === 'des' ? 'Não havia mais nada daquela mudança para desfazer.' : 'Tudo já está com o nome original.')); }
      await i.update({ content: 'Voltando os nomes…', embeds: [], components: [] });
      const r = await ctx.comTrava(i.guildId, 'renomear', () => renomear(ctx, i.guild, l, `Aparência desfeita: ${i.user.tag}`, dizer, true));
      for (const x of r.feitos) ctx.db.run('UPDATE visual_originais SET ultimo = ? WHERE guild = ? AND alvo = ?', x.novo, i.guildId, x.id);
      if (id) { const ok = new Set(r.feitos.map((x) => x.id)); const resto = l.filter((x) => !ok.has(x.id)).map((x) => ({ id: x.id, tipo: x.tipo, antes: x.novo, novo: x.era })); if (resto.length) ctx.db.run('UPDATE visual_desfazer SET itens = ? WHERE id = ?', JSON.stringify(resto), id); else ctx.db.run('DELETE FROM visual_desfazer WHERE id = ?', id); }
      return i.editReply(tela(ctx, i, sid, resumo(r, 'restaurado')));
    }
    return i.update(tela(ctx, i, sid));
  },
  tarefas: [{ cada: 30 * MIN, fn(ctx) {
    ctx.db.run('DELETE FROM visual_trocas WHERE em < ?', ctx.agora() - JANELA);
    for (const x of ctx.db.all('SELECT guild, alvo, tipo FROM visual_originais')) { const g = ctx.client.guilds.cache.get(x.guild); if (g?.available && !achar(g, x.alvo, x.tipo)) ctx.db.run('DELETE FROM visual_originais WHERE guild = ? AND alvo = ?', x.guild, x.alvo); }
  } }],
  preparar(ctx) {
    ctx.bus.on('idsTrocados', ({ guild, mapa }) => {
      for (const x of ctx.db.all('SELECT alvo FROM visual_originais WHERE guild = ?', guild.id)) if (mapa.has(x.alvo) && mapa.get(x.alvo) !== x.alvo) ctx.db.run('UPDATE OR REPLACE visual_originais SET alvo = ? WHERE guild = ? AND alvo = ?', mapa.get(x.alvo), guild.id, x.alvo);
      for (const x of ctx.db.all('SELECT id, itens FROM visual_desfazer WHERE guild = ?', guild.id)) ctx.db.run('UPDATE visual_desfazer SET itens = ? WHERE id = ?', JSON.stringify(JSON.parse(x.itens).map((y) => ({ ...y, id: mapa.get(y.id) ?? y.id }))), x.id);
    });
  },
};
