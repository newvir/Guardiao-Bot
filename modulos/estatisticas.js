// /ranking, /stats, /contador, /cargo-atividade, /estatisticas e /privacidade. A conta em si fica em nucleo/contagem.js.
const zlib = require('node:zlib');
const { PRONTOS: NIVEIS_PRONTOS } = require('../nucleo/niveis-prontos');
const { createHash } = require('node:crypto');
const {
  SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, AttachmentBuilder, SnowflakeUtil,
  ChannelType: C, PermissionFlagsBits: P, OverwriteType, GatewayIntentBits, escapeMarkdown,
} = require('discord.js');
const { MIN, HORA, DIA, cortar, explicar, quando } = require('../nucleo/util');
const { problemaCargoSimples } = require('../nucleo/verificacao-regras');
const N = require('../nucleo/contagem');
const { desenhar } = require('../nucleo/grafico');
const oficina = require('../nucleo/oficina'); const { fotoDe, cartaoDe } = require('../nucleo/cartao'); const { CENAS } = require('../nucleo/perfil-imagem');

const linha = (...c) => new ActionRowBuilder().addComponents(...c);
const botao = (id, rotulo, estilo = ButtonStyle.Secondary, off = false) => new ButtonBuilder().setCustomId(`st:${id}`).setLabel(rotulo).setStyle(estilo).setDisabled(off);
const plural = (n, um, varios) => `${num(n)} ${n === 1 ? um : varios}`;
const num = (n) => n.toLocaleString('pt-BR');
const pausa = (ms) => new Promise((ok) => { setTimeout(ok, ms).unref(); });
const VOZ = [C.GuildVoice, C.GuildStageVoice]; const TEXTO = [C.GuildText, C.GuildAnnouncement, C.GuildVoice, C.GuildStageVoice];
const tempo = (ms) => { const m = Math.floor(ms / MIN); if (!m) return ms > 0 ? 'menos de 1 min' : '0 min'; const h = Math.floor(m / 60); return h ? `${num(h)} h${m % 60 && h < 100 ? ` ${m % 60} min` : ''}` : `${m} min`; };
const TIPOS = { geral: 'Resumo', msgs: 'Mensagens', voz: 'Tempo em call', canais: 'Canais com mais mensagens', canaisvoz: 'Canais com mais call', emojis: 'Emojis', convites: 'Convites', jogos: 'Jogos' };
const VISTAS = { geral: 'Mensagens e call', horas: 'Horários do dia', semana: 'Dias da semana', dias: 'Dias mais e menos ativos', membros: 'Entradas e saídas', status: 'Pessoas online', emojis: 'Emojis' };
const temPresencas = (ctx) => ctx.client.options.intents.has(GatewayIntentBits.GuildPresences);
const SEM_PRESENCAS = 'Isto precisa de uma permissão extra, que vem desligada. Quem cuida do bot liga **Presence Intent** no portal do Discord, escreve `PRESENCAS=1` no arquivo `.env` e reinicia o bot.';
let conta; let parando = false;

// Só mostra canais que a pessoa vê. Nas publicações automáticas, os que o membro comum vê.
const veMembro = (membro) => (id) => Boolean(membro.guild.channels.cache.get(id)?.permissionsFor(membro)?.has(P.ViewChannel));
const vePublico = (ctx, guild) => { const r = guild.roles.cache.get(ctx.verif(guild.id)?.verificadoId) ?? guild.roles.everyone; return (id) => Boolean(guild.channels.cache.get(id)?.permissionsFor(r)?.has(P.ViewChannel)); };

async function nomes(guild, ids) {
  const faltam = [...new Set(ids)].filter((id) => !guild.members.cache.has(id)); if (faltam.length) await guild.members.fetch({ user: faltam.slice(0, 100), time: 8000 }).catch(() => {});
  const m = new Map(); const limpar = (s) => cortar(escapeMarkdown(s.replace(/\s+/g, ' '), { maskedLink: true, heading: true, bulletedList: true, numberedList: true }), 60);
  for (const id of ids) { const x = guild.members.cache.get(id); const u = x?.user ?? guild.client.users.cache.get(id) ?? await guild.client.users.fetch(id).catch(() => null); m.set(id, x ? limpar(x.displayName) : u ? `${limpar(u.displayName)} (saiu)` : 'conta apagada'); }
  return m;
}
const mostrarEmoji = (ctx, e) => { const m = /^<a?:(\w+):(\d+)>$/.exec(e); return !m || ctx.client.emojis.cache.has(m[2]) ? e : `:${m[1]}:`; };
const lugar = (n) => ['🥇', '🥈', '🥉'][n] ?? `**${n + 1}.**`;

// Lista completa de um tipo: [{ id, v }] em ordem.
function buscar(ctx, guild, tipo, per, ve) {
  if (tipo === 'msgs' || tipo === 'voz') return conta.ranking(guild, per, tipo, 'usuario');
  if (tipo === 'canais') return conta.ranking(guild, per, 'msgs', 'canal').filter((l) => ve(l.id));
  if (tipo === 'canaisvoz') return conta.ranking(guild, per, 'voz', 'canal').filter((l) => ve(l.id));
  conta.gravar();
  if (tipo === 'emojis') return ctx.db.all('SELECT emoji AS id, SUM(msgs + reacoes) AS v, SUM(msgs) AS m, SUM(reacoes) AS r FROM estatisticas_emojis WHERE guild = ? AND dia BETWEEN ? AND ? GROUP BY emoji ORDER BY v DESC, emoji LIMIT 500', guild.id, per.de, per.ate);
  if (tipo === 'convites') return ctx.db.all('SELECT usuario AS id, SUM(n) AS v FROM estatisticas_convites WHERE guild = ? AND dia BETWEEN ? AND ? GROUP BY usuario ORDER BY v DESC, usuario LIMIT 500', guild.id, per.de, per.ate);
  return ctx.db.all('SELECT jogo AS id, SUM(ms) AS v, COUNT(DISTINCT usuario) AS n FROM estatisticas_jogos WHERE guild = ? AND dia BETWEEN ? AND ? GROUP BY jogo HAVING v >= 60000 ORDER BY v DESC, jogo LIMIT 500', guild.id, per.de, per.ate);
}
async function linhasDe(ctx, guild, tipo, l, inicio = 0) {
  const pessoas = ['msgs', 'voz', 'convites'].includes(tipo) ? await nomes(guild, l.map((x) => x.id)) : null;
  return l.map((x, k) => {
    const quem = pessoas ? `**${pessoas.get(x.id)}**` : tipo.startsWith('canais') ? `<#${x.id}>` : tipo === 'emojis' ? mostrarEmoji(ctx, x.id) : `**${cortar(escapeMarkdown(x.id), 60)}**`;
    const q = tipo === 'msgs' || tipo === 'canais' ? plural(x.v, 'mensagem', 'mensagens') : tipo.endsWith('voz') ? tempo(x.v) : tipo === 'convites' ? plural(x.v, 'pessoa', 'pessoas') : tipo === 'jogos' ? `${tempo(x.v)} · ${plural(x.n, 'pessoa', 'pessoas')}` : `${plural(x.v, 'uso', 'usos')} (${plural(x.r, 'reação', 'reações')})`;
    return `${lugar(inicio + k)} ${quem} · ${q}`;
  });
}
const desde = (ctx, gid) => ctx.db.get('SELECT desde FROM estatisticas_inicio WHERE guild = ?', gid)?.desde;
const rodape = (ctx, guild) => { const d = desde(ctx, guild.id); return d ? `\n-# Contando desde ${quando(d, 'd')}.` : ''; };

// ---- ranking em imagem ----
const IMG = { msgs: ['Mensagens', 'pena', (v) => num(v)], voz: ['Tempo em call', 'fone', tempo], convites: ['Convites', 'estrela', (v) => num(v)] };
const prontas = new Map(); // a mesma imagem pedida de novo, ou por várias pessoas juntas, é desenhada uma vez só
async function itensImagem(guild, tipo, l, inicio, eu) {
  await nomes(guild, l.map((x) => x.id)); // carrega quem falta
  return Promise.all(l.map(async (x, k) => { const m = guild.members.cache.get(x.id); const u = m?.user ?? guild.client.users.cache.get(x.id); return { pos: inicio + k + 1, nome: m?.displayName ?? u?.displayName ?? 'Conta apagada', usuario: u?.username ?? 'membro', valor: IMG[tipo][2](x.v), v: x.v, eu: x.id === eu, foto: await fotoDe((m ?? u)?.displayAvatarURL({ extension: 'png', forceStatic: true, size: 128 })) }; }));
}
/** partes: [{ tipo, lista, inicio, titulo? }]. Devolve { arquivo, marca } ou null: sem imagem, quem chama mostra o texto de sempre. */
async function imagemRanking(ctx, guild, { titulo, sub, partes, eu, primeira = true }) {
  const c = ctx.cfg(guild.id, 'estatisticas'); if (!c.imagemRanking || !ctx.cfg(guild.id, 'geral').imagens || !partes.some((p) => p.lista.length)) return null;
  try {
    const d = { titulo, sub, cena: c.cenaRanking, tema: 'noite', mascote: primeira, partes: await Promise.all(partes.map(async (p) => ({ titulo: p.titulo ?? IMG[p.tipo][0], icone: IMG[p.tipo][1], podio: p.inicio === 0, itens: await itensImagem(guild, p.tipo, p.lista, p.inicio, eu), maior: p.maior ?? p.lista[0]?.v ?? 0 }))) };
    const h = createHash('sha1'); h.update(JSON.stringify(d, (k, v) => (k === 'foto' ? undefined : v))); for (const p of d.partes) for (const x of p.itens) h.update(x.foto ?? '-'); const marca = h.digest('hex');
    if (!prontas.has(marca)) { const p = oficina.desenhar('ranking', d); prontas.set(marca, p); p.catch(() => prontas.delete(marca)); if (prontas.size > 12) prontas.delete(prontas.keys().next().value); }
    const alt = d.partes.map((p) => `${p.titulo}: ${p.itens.map((x) => `${x.pos}º ${x.nome}, ${x.valor}`).join('; ') || 'ninguém ainda'}`).join('. '); return { marca, arquivo: new AttachmentBuilder(await prontas.get(marca), { name: 'ranking.png', description: cortar(alt, 1000) }) };
  } catch (e) { console.error(`[${guild.name}] imagem do ranking: ${e.message}`); return null; }
}
async function resumo(ctx, guild, per, ve, titulo, tam = 5, eu = null, soTexto = false) {
  const partes = [['msgs', 'Mensagens', tam], ['voz', 'Tempo em call', tam], ['canais', 'Onde mais se escreve', 3], ['canaisvoz', 'Onde mais se fica em call', 3]]; const t = conta.soma(guild, per);
  const e = ctx.embed(titulo, `**${plural(t.msgs, 'mensagem', 'mensagens')}** e **${tempo(t.voz)}** em call, de ${plural(t.pessoas, 'pessoa', 'pessoas')}.`);
  const im = soTexto ? null : await imagemRanking(ctx, guild, { titulo: titulo.split(' · ')[0], sub: `${titulo.includes(' · ') ? `${per.titulo} · ` : ''}${plural(t.msgs, 'mensagem', 'mensagens')} · ${tempo(t.voz)} em call`, eu, partes: ['msgs', 'voz'].map((tipo) => ({ tipo, inicio: 0, lista: buscar(ctx, guild, tipo, per, ve).slice(0, 5) })) }); if (im) e.setImage('attachment://ranking.png');
  for (const [tipo, nome, q] of partes) { if (im && IMG[tipo]) continue; const l = await linhasDe(ctx, guild, tipo, buscar(ctx, guild, tipo, per, ve).slice(0, q)); e.addFields({ name: nome, value: cortar(l.join('\n') || 'Ninguém ainda.', 1024) }); }
  return { embed: e, vazio: !t.msgs && !t.voz, files: im ? [im.arquivo] : [], marca: im?.marca };
}
const menuPeriodo = (id, atual) => linha(new StringSelectMenuBuilder().setCustomId(`st:${id}`).addOptions(Object.entries(N.PERIODOS).map(([value, label]) => ({ value, label, default: value === atual }))));
const menuDe = (id, opcoes, atual) => linha(new StringSelectMenuBuilder().setCustomId(`st:${id}`).addOptions(Object.entries(opcoes).map(([value, label]) => ({ value, label, default: value === atual }))));

// Pessoas ganham o pódio; canais, emojis e jogos usam o painel comum. O texto é sempre montado, para o botão "Ver em texto".
async function rankingPronto(ctx, i, ...a) {
  const texto = await telaRanking(ctx, i, a, true); const c = ctx.cfg(i.guildId, 'estatisticas'); if (!c.imagemRanking) return texto; const tipo = a[1];
  return ctx.emImagem(i, texto, { icone: { canais: 'pena', canaisvoz: 'fone', emojis: 'estrela', jogos: 'controle' }[tipo] ?? 'coroa', ...(tipo === 'geral' || IMG[tipo] ? { imagem: async () => { const r = await telaRanking(ctx, i, a, false); return r.files.length ? r : null; } } : {}) });
}
// Números crus dos gráficos, para o painel desenhar do jeito dele.
const crus = new WeakMap(); const comImagem = (ctx, i, p) => ctx.emImagem(i, p, { graficos: (p.files ?? []).flatMap((f) => crus.get(f) ?? []), icone: 'medalha' });
async function telaRanking(ctx, i, [dono, tipo, nomePer, pagina = 0], soTexto) {
  const { guild } = i; const per = N.periodo(nomePer, conta.agoraEm(guild.id).dia); const ve = veMembro(i.member); const base = `${dono}:${tipo}:${nomePer}`;
  const menus = [menuDe(`rt:${base}`, TIPOS, tipo), menuPeriodo(`rp:${base}`, nomePer)];
  if (tipo === 'geral') { const r = await resumo(ctx, guild, per, ve, `Ranking · ${per.titulo}`, 5, i.user.id, soTexto); r.embed.data.description += rodape(ctx, guild); return { content: '', embeds: [r.embed], components: menus, files: r.files, attachments: [] }; }
  const falta = tipo === 'jogos' && !temPresencas(ctx); const l = falta ? [] : buscar(ctx, guild, tipo, per, ve); const pags = Math.max(1, Math.ceil(l.length / 10)); const p = Math.min(Math.max(0, pagina), pags - 1);
  const txt = falta ? SEM_PRESENCAS : (await linhasDe(ctx, guild, tipo, l.slice(p * 10, p * 10 + 10), p * 10)).join('\n') || 'Nada contado neste período.';
  const eu = ['msgs', 'voz', 'convites'].includes(tipo) ? l.findIndex((x) => x.id === i.user.id) : -1;
  const minha = eu >= 0 ? `\n\nSua posição: **${eu + 1}º** de ${num(l.length)}.` : '';
  const fatia = l.slice(p * 10, p * 10 + 10); const im = IMG[tipo] && !soTexto ? await imagemRanking(ctx, guild, { titulo: IMG[tipo][0], sub: `${per.titulo} · ${plural(l.length, 'pessoa', 'pessoas')}`, eu: i.user.id, primeira: p === 0, partes: [{ tipo, inicio: p * 10, lista: fatia, maior: l[0]?.v, titulo: p ? `${p * 10 + 1}º ao ${p * 10 + fatia.length}º` : 'Pódio' }] }) : null;
  const emb = ctx.embed(`${TIPOS[tipo]} · ${per.titulo}`, `${im ? '' : txt}${im ? minha.trim() : minha}${rodape(ctx, guild)}`.trim()); if (im) emb.setImage('attachment://ranking.png');
  return { content: '', embeds: [emb], files: im ? [im.arquivo] : [], attachments: [],
    components: [...menus, linha(botao(`rg:${base}:${p - 1}:a`, '◀', ButtonStyle.Secondary, p === 0), botao(`rn:${base}`, `Página ${p + 1} de ${pags}`, ButtonStyle.Secondary, true), botao(`rg:${base}:${p + 1}:d`, '▶', ButtonStyle.Secondary, p >= pags - 1), ...(eu >= 0 ? [botao(`rg:${base}:${Math.floor(eu / 10)}:m`, 'Onde estou', ButtonStyle.Primary, Math.floor(eu / 10) === p)] : []))] };
}

const png = (paineis, rotulos) => { const a = new AttachmentBuilder(desenhar(paineis, rotulos), { name: 'grafico.png', description: `Gráfico: ${paineis.map((p) => p.titulo).join(' e ')}` }); crus.set(a, paineis.map((p) => ({ ...p, rotulos }))); return a; };
const doisPaineis = (s, por) => [{ titulo: `Mensagens por ${por}`, valores: s.msgs, cor: 'mensagens' }, { titulo: `Horas em call por ${por}`, valores: s.voz, cor: 'voz', inteiro: false }];
const paraGrafico = (nome, hoje) => (['hoje', 'ontem'].includes(nome) ? N.periodo('d7', hoje) : N.periodo(nome, hoje)); // um dia só viraria uma barra
const CURTOS = ['hoje', 'd7', 'd30', 'sempre'];
const quadro = (guild, hoje, filtro) => { const v = CURTOS.map((n) => [n, conta.soma(guild, N.periodo(n, hoje), filtro)]); return [{ name: 'Mensagens', value: v.map(([n, x]) => `${N.PERIODOS[n]}: **${num(x.msgs)}**`).join('\n'), inline: true }, { name: 'Tempo em call', value: v.map(([n, x]) => `${N.PERIODOS[n]}: **${tempo(x.voz)}**`).join('\n'), inline: true }]; };

async function telaMembro(ctx, i, dono, uid, nomePer) {
  const { guild } = i; const hoje = conta.agoraEm(guild.id).dia; const per = N.periodo(nomePer, hoje); const ve = veMembro(i.member); const comp = [menuPeriodo(`um:${dono}:${uid}`, nomePer)];
  if (conta.ehPrivado(guild.id, uid)) return { content: 'Essa pessoa pediu para não aparecer nas estatísticas.', embeds: [], components: [], files: [], attachments: [] };
  const nome = (await nomes(guild, [uid])).get(uid); const pos = (t) => { const l = conta.ranking(guild, per, t, 'usuario'); const k = l.findIndex((x) => x.id === uid); return k < 0 ? 'fora do ranking' : `**${k + 1}º** de ${num(l.length)}`; };
  const t = conta.soma(guild, per, { usuario: uid }); const s = conta.serie(guild, paraGrafico(nomePer, hoje), { usuario: uid });
  const top = async (tipo) => (await linhasDe(ctx, guild, tipo, conta.ranking(guild, per, tipo === 'canais' ? 'msgs' : 'voz', 'canal', { usuario: uid }).filter((l) => ve(l.id)).slice(0, 3))).join('\n') || '—';
  const conv = ctx.db.get('SELECT COALESCE(SUM(n), 0) AS n FROM estatisticas_convites WHERE guild = ? AND usuario = ? AND dia BETWEEN ? AND ?', guild.id, uid, per.de, per.ate).n;
  const jogos = temPresencas(ctx) ? ctx.db.all('SELECT jogo, SUM(ms) AS v FROM estatisticas_jogos WHERE guild = ? AND usuario = ? AND dia BETWEEN ? AND ? GROUP BY jogo ORDER BY v DESC LIMIT 3', guild.id, uid, per.de, per.ate) : [];
  const como = [['Falando ou ouvindo', t.ativo], ['Microfone fechado', t.mudo], ['Som desligado', t.surdo], ['Sozinho na sala', t.sozinho], ['Canal AFK', t.afk], ['Com câmera', t.video], ['Transmitindo a tela', t.tela]].filter(([, v]) => v > 0).map(([n, v]) => `${n}: ${tempo(v)}`).join('\n');
  const e = ctx.embed(`Estatísticas de ${nome}`, `**${per.titulo}**\nMensagens: ${num(t.msgs)} · ${pos('msgs')}\nCall: ${tempo(t.voz)} · ${pos('voz')}${conv ? `\nConvidou: ${plural(conv, 'pessoa', 'pessoas')}` : ''}${rodape(ctx, guild)}`)
    .addFields(...quadro(guild, hoje, { usuario: uid }), { name: `Como ficou em call · ${per.titulo}`, value: como || '—' }, { name: 'Onde mais escreve', value: await top('canais'), inline: true }, { name: 'Onde mais fala', value: await top('canaisvoz'), inline: true }, ...(jogos.length ? [{ name: 'Mais jogou', value: jogos.map((j) => `**${cortar(escapeMarkdown(j.jogo), 60)}** · ${tempo(j.v)}`).join('\n') }] : [])).setImage('attachment://grafico.png');
  const m = guild.members.cache.get(uid); if (m) e.setThumbnail(m.displayAvatarURL({ size: 128 }));
  return { content: '', embeds: [e], components: comp, files: [png(doisPaineis(s, s.por), s.rotulos)], attachments: [] };
}
async function telaCanal(ctx, i, dono, cid, nomePer) {
  const { guild } = i; const hoje = conta.agoraEm(guild.id).dia; const per = N.periodo(nomePer, hoje);
  if (!veMembro(i.member)(cid)) return { content: 'Esse canal não existe mais ou você não tem acesso a ele.', embeds: [], components: [], files: [], attachments: [] };
  const t = conta.soma(guild, per, { canal: cid }); const s = conta.serie(guild, paraGrafico(nomePer, hoje), { canal: cid }); const canal = guild.channels.cache.get(cid);
  const pos = (m) => { const l = conta.ranking(guild, per, m, 'canal').filter((x) => guild.channels.cache.has(x.id)); const k = l.findIndex((x) => x.id === cid); return k < 0 ? '' : ` · ${k + 1}º do servidor`; };
  const top = async (m) => (await linhasDe(ctx, guild, m, conta.ranking(guild, per, m, 'usuario', { canal: cid }).slice(0, 5))).join('\n'); const tm = await top('msgs'); const tv = await top('voz'); const ehVoz = VOZ.includes(canal.type) || t.voz > 0;
  const paineis = doisPaineis(s, s.por).filter((x, k) => (k ? ehVoz : !VOZ.includes(canal.type) || t.msgs > 0));
  const e = ctx.embed(`Estatísticas de ${canal.name}`, `${canal}\n**${per.titulo}**\nMensagens: ${num(t.msgs)}${pos('msgs')}${ehVoz ? `\nCall: ${tempo(t.voz)}${pos('voz')}` : ''}\n${plural(t.pessoas, 'pessoa participou', 'pessoas participaram')}${rodape(ctx, guild)}`)
    .addFields(...quadro(guild, hoje, { canal: cid }).slice(0, ehVoz ? 2 : 1), ...(tm ? [{ name: 'Quem mais escreve', value: cortar(tm, 1024) }] : []), ...(tv ? [{ name: 'Quem mais fica em call', value: cortar(tv, 1024) }] : [])).setImage('attachment://grafico.png');
  return { content: '', embeds: [e], components: [menuPeriodo(`ca:${dono}:${cid}`, nomePer)], files: [png(paineis, s.rotulos)], attachments: [] };
}
async function telaServidor(ctx, i, dono, vista, nomePer) {
  const { guild } = i; const hoje = conta.agoraEm(guild.id).dia; const per = N.periodo(nomePer, hoje); const gp = paraGrafico(nomePer, hoje); const comp = [menuDe(`sv:${dono}:${vista}:${nomePer}`, VISTAS, vista), menuPeriodo(`sp:${dono}:${vista}:${nomePer}`, nomePer)];
  const titulo = `${guild.name} · ${VISTAS[vista]}`; let e; let img = null; const pd = (dia) => { const x = N.data(dia); return `${String(x.d).padStart(2, '0')}/${String(x.m + 1).padStart(2, '0')}`; };
  if (vista === 'geral') {
    const t = conta.soma(guild, per); const s = conta.serie(guild, gp); const m = ctx.db.get('SELECT COALESCE(SUM(entrou), 0) AS e, COALESCE(SUM(saiu), 0) AS s FROM estatisticas_membros WHERE guild = ? AND dia BETWEEN ? AND ?', guild.id, per.de, per.ate);
    e = ctx.embed(titulo, `**${per.titulo}**\n${plural(t.msgs, 'mensagem', 'mensagens')} · ${tempo(t.voz)} em call · ${plural(t.pessoas, 'pessoa ativa', 'pessoas ativas')}\nEntraram ${num(m.e)}, saíram ${num(m.s)}. Hoje são **${num(guild.memberCount)}** membros.${rodape(ctx, guild)}`).addFields(...quadro(guild, hoje)); img = png(doisPaineis(s, s.por), s.rotulos);
  } else if (vista === 'horas' || vista === 'semana') {
    const h = conta.horarios(guild, per)[vista === 'horas' ? 'horas' : 'semana']; const rot = vista === 'horas' ? h.msgs.map((_, k) => `${k}h`) : ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']; const max = (v) => { const k = v.indexOf(Math.max(...v)); return v[k] > 0 ? rot[k] : '—'; };
    e = ctx.embed(titulo, `**${per.titulo}**\nMais mensagens: **${max(h.msgs)}** · mais call: **${max(h.voz)}**\n-# Horário de ${module.exports.campos.find((c) => c.chave === 'fuso').opcoes.find(([k]) => k === ctx.cfg(guild.id, 'estatisticas').fuso)[1]}.`); img = png(doisPaineis(h, vista === 'horas' ? 'hora do dia' : 'dia da semana'), rot);
  } else if (vista === 'dias') {
    const ini = desde(ctx, guild.id); const antigo = ctx.db.get('SELECT MIN(dia) AS d FROM estatisticas_dados WHERE guild = ?', guild.id).d ?? hoje; const de = Math.max(per.de, Math.min(antigo, ini ? conta.agoraEm(guild.id, ini).dia : hoje), hoje - N.DETALHE + 31); const ate = Math.min(per.ate, hoje - 1); // hoje ainda não acabou
    const l = conta.porDia(guild, { de, ate }); const nome = (x) => `${['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'][(x.dia + 3) % 7]}, ${pd(x.dia)}/${N.data(x.dia).a}`; const lista = (k, sinal, f) => [...l].sort((x, y) => sinal * (x[k] - y[k]) || y.dia - x.dia).slice(0, 5).map((x) => `${nome(x)} · **${f(x[k])}**`).join('\n') || '—';
    const med = (k) => (l.length ? l.reduce((q, x) => q + x[k], 0) / l.length : 0);
    e = ctx.embed(titulo, `**${per.titulo}**, só dias completos.\nMédia por dia: **${num(Math.round(med('msgs')))}** mensagens e **${tempo(med('voz'))}** em call.${rodape(ctx, guild)}`).addFields({ name: 'Mais mensagens', value: lista('msgs', -1, num), inline: true }, { name: 'Mais call', value: lista('voz', -1, tempo), inline: true }, { name: '\u200b', value: '\u200b' }, { name: 'Menos mensagens', value: lista('msgs', 1, num), inline: true }, { name: 'Menos call', value: lista('voz', 1, tempo), inline: true });
  } else if (vista === 'membros') {
    const l = new Map(ctx.db.all('SELECT * FROM estatisticas_membros WHERE guild = ? AND dia BETWEEN ? AND ?', guild.id, gp.de, gp.ate).map((x) => [x.dia, x])); const de = Math.max(gp.de, Math.min(...l.keys(), gp.ate)); const mensal = gp.ate - de > 62; const g = new Map();
    for (let d = de; d <= gp.ate; d++) { const x = N.data(d); const k = mensal ? `${String(x.m + 1).padStart(2, '0')}/${String(x.a).slice(2)}` : pd(d); const v = g.get(k) ?? { total: null, entrou: 0, saiu: 0 }; const y = l.get(d); if (y) { v.total = y.total; v.entrou += y.entrou; v.saiu += y.saiu; } g.set(k, v); }
    const v = [...g.values()].slice(-36); const rot = [...g.keys()].slice(-36); const no = [...l.values()].filter((x) => x.dia >= per.de && x.dia <= per.ate); const soma = (k) => no.reduce((q, x) => q + x[k], 0); const en = soma('entrou'); const sa = soma('saiu'); const por = mensal ? 'mês' : 'dia'; const melhor = [...no].sort((x, y) => y.entrou - x.entrou)[0];
    e = ctx.embed(titulo, `**${per.titulo}**\nEntraram **${num(en)}**, saíram **${num(sa)}**. Saldo: **${en - sa > 0 ? '+' : ''}${num(en - sa)}**.${melhor?.entrou ? `\nDia com mais entradas: **${pd(melhor.dia)}**, com ${num(melhor.entrou)}.` : ''}\nHoje são **${num(guild.memberCount)}** membros.${rodape(ctx, guild)}`);
    img = png([{ titulo: `Entraram por ${por}`, valores: v.map((x) => x.entrou), cor: 'pessoas' }, { titulo: `Saíram por ${por}`, valores: v.map((x) => x.saiu), cor: 'pessoas' }, { titulo: 'Total de membros', valores: v.map((x) => x.total), cor: 'pessoas', linha: true }], rot);
  } else if (vista === 'status') {
    if (!temPresencas(ctx)) e = ctx.embed(titulo, SEM_PRESENCAS); else {
      const l = new Map(ctx.db.all('SELECT * FROM estatisticas_status WHERE guild = ? AND dia BETWEEN ? AND ?', guild.id, gp.de, gp.ate).map((x) => [x.dia, x])); const de = Math.max(gp.de, Math.min(...l.keys(), gp.ate)); const dias = []; const passo = Math.max(1, Math.ceil((gp.ate - de + 1) / 120)); for (let d = de; d <= gp.ate; d += passo) dias.push(d); const n = { online: 0, idle: 0, dnd: 0 }; for (const p of guild.presences.cache.values()) if (p.status in n && !ctx.client.users.cache.get(p.userId)?.bot) n[p.status]++;
      e = ctx.embed(titulo, `Agora: ${num(n.online)} online, ${num(n.idle)} ausentes, ${num(n.dnd)} ocupados.\nPico em **${gp.titulo.toLowerCase()}**: **${num(Math.max(0, ...[...l.values()].map((x) => x.pico)))}** ao mesmo tempo.`); img = png([{ titulo: 'Média de pessoas online por dia', valores: dias.map((d) => { const x = l.get(d); return x ? Math.round((x.online + x.ausente + x.ocupado) / x.amostras) : null; }), cor: 'pessoas', linha: true }], dias.map(pd));
    }
  } else e = ctx.embed(titulo, `**${per.titulo}**\n${(await linhasDe(ctx, guild, 'emojis', buscar(ctx, guild, 'emojis', per).slice(0, 20))).join('\n') || 'Nada contado neste período.'}`);
  if (img) e.setImage('attachment://grafico.png');
  return { content: '', embeds: [e], components: comp, files: img ? [img] : [], attachments: [] };
}

// ---- contadores em canais ----
const RE_VAR = /\{(\w+)\}/g;
const VARS = {
  membros: 'Total de membros', pessoas: 'Membros sem contar bots', bots: 'Total de bots', cargo: 'Pessoas com o cargo escolhido', online: 'Pessoas online', na_call: 'Pessoas em call agora', meta: 'Meta de membros', faltam: 'Quantos faltam para a meta',
  msgs_hoje: 'Mensagens de hoje', msgs_semana: 'Mensagens da semana', msgs_mes: 'Mensagens do mês', msgs_total: 'Mensagens de todos os tempos', call_hoje: 'Horas em call hoje', call_semana: 'Horas em call na semana', call_mes: 'Horas em call no mês', call_total: 'Horas em call de todos os tempos',
  top_msgs: 'Quem mais escreveu na semana', top_call: 'Quem mais ficou em call na semana', impulsos: 'Impulsos do servidor', canais: 'Total de canais', cargos: 'Total de cargos', data: 'Data de hoje', hora: 'Hora aproximada', dia_semana: 'Dia da semana',
};
const PRONTOS = ['Membros: {membros}', 'Na call agora: {na_call}', 'Mensagens hoje: {msgs_hoje}', 'Call na semana: {call_semana}', 'Top da semana: {top_msgs}', 'Rei da call: {top_call}', 'Meta: {membros} de {meta}', 'Impulsos: {impulsos}', '{dia_semana}, {data}', 'Online: {online}'];
const cheios = new Set(); // servidores com todos os membros já na memória
async function todosMembros(guild) { if (cheios.has(guild.id) && guild.members.cache.size >= guild.memberCount * 0.98) return true; const ok = await guild.members.fetch().then(() => true, () => false); if (ok) cheios.add(guild.id); return ok; }
async function textoContador(ctx, guild, c) {
  const usa = new Set([...c.texto.matchAll(RE_VAR)].map((m) => m[1])); const { dia, hora } = conta.agoraEm(guild.id); const v = {}; const x = N.data(dia); const p2 = (n) => String(n).padStart(2, '0'); const horasDe = (n) => `${num(Math.floor(conta.soma(guild, N.periodo(n, dia)).voz / HORA))} h`;
  if (['pessoas', 'bots', 'cargo'].some((k) => usa.has(k)) && !await todosMembros(guild)) return null;
  for (const k of usa) {
    if (k === 'membros') v[k] = num(guild.memberCount); else if (k === 'bots' || k === 'pessoas') { const b = guild.members.cache.filter((m) => m.user.bot).size; v[k] = num(k === 'bots' ? b : guild.memberCount - b); } else if (k === 'cargo') v[k] = num(guild.roles.cache.get(c.cargo)?.members.size ?? 0);
    else if (k === 'online') v[k] = num(guild.presences.cache.filter((p) => ['online', 'idle', 'dnd'].includes(p.status) && !ctx.client.users.cache.get(p.userId)?.bot).size); else if (k === 'na_call') v[k] = num(guild.voiceStates.cache.filter((s) => s.channelId && s.channelId !== guild.afkChannelId && !s.member?.user.bot).size);
    else if (k === 'meta') v[k] = num(c.meta ?? 0); else if (k === 'faltam') v[k] = num(Math.max(0, (c.meta ?? 0) - guild.memberCount));
    else if (k.startsWith('msgs_')) v[k] = num(conta.soma(guild, N.periodo({ msgs_hoje: 'hoje', msgs_semana: 'semana', msgs_mes: 'mes', msgs_total: 'sempre' }[k], dia)).msgs); else if (k.startsWith('call_')) v[k] = horasDe({ call_hoje: 'hoje', call_semana: 'semana', call_mes: 'mes', call_total: 'sempre' }[k]);
    else if (k === 'top_msgs' || k === 'top_call') { const l = conta.ranking(guild, N.periodo('semana', dia), k === 'top_msgs' ? 'msgs' : 'voz', 'usuario')[0]; v[k] = l ? (await membroOuNada(ctx, guild, l.id))?.displayName ?? '—' : '—'; }
    else if (k === 'impulsos') v[k] = num(guild.premiumSubscriptionCount ?? 0); else if (k === 'canais') v[k] = num(guild.channels.cache.filter((q) => q.type !== C.GuildCategory && !q.isThread()).size); else if (k === 'cargos') v[k] = num(guild.roles.cache.size - 1);
    else if (k === 'data') v[k] = `${p2(x.d)}/${p2(x.m + 1)}`; else if (k === 'hora') v[k] = `${p2(hora)}h`; else if (k === 'dia_semana') v[k] = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'][(dia + 3) % 7];
  }
  return cortar(c.texto.replace(RE_VAR, (_, k) => v[k]), 100).trim();
}
async function atualizarContadores(ctx) {
  for (const c of ctx.db.all('SELECT * FROM estatisticas_contadores')) {
    const guild = ctx.client.guilds.cache.get(c.guild); if (!guild?.available || ctx.ocupado(guild.id)) continue;
    const canal = guild.channels.cache.get(c.canal); if (!canal) { ctx.db.run('DELETE FROM estatisticas_contadores WHERE canal = ?', c.canal); continue; }
    if (!canal.manageable) continue; const t = await textoContador(ctx, guild, c); if (t && t !== canal.name) await canal.setName(t, 'Contador').catch((e) => console.error(`[${guild.name}] contador: ${e.message}`));
  }
}

// ---- cargos por atividade ----
const UNID = { voz: (n) => `${num(n)} h em call`, msgs: (n) => plural(n, 'mensagem', 'mensagens'), servidor: (n) => `${plural(n, 'dia', 'dias')} no servidor` };
const textoRegra = (r) => {
  if (r.nivel) return `quem chegou a ${UNID[r.nivel](r.min)}${r.nivel === 'servidor' ? '' : r.dias ? ` nos últimos ${plural(r.dias, 'dia', 'dias')}` : ' desde sempre'}`;
  const per = r.dias ? `nos últimos ${plural(r.dias, 'dia', 'dias')}` : 'desde sempre'; const m = [...(r.msgs ? [plural(r.msgs, 'mensagem', 'mensagens')] : []), ...(r.horas ? [`${num(r.horas)} h em call`] : [])].join(r.juntar === 'ou' ? ' ou ' : ' e ');
  if (r.top) return `os ${r.top} primeiros em ${r.topDe === 'voz' ? 'tempo em call' : 'mensagens'} ${per}${m ? `, com pelo menos ${m}` : ''}`;
  return r.inverso ? `quem **não** chegou a ${m} ${per}` : `quem fez ${m} ${per}`;
};
// Cada nível é uma regra do mesmo grupo. Sem acumular, vale até a pessoa chegar ao próximo.
async function merecemNivel(ctx, guild, r) {
  const teto = r.acumular ? Infinity : Math.min(Infinity, ...ctx.db.all('SELECT regra FROM estatisticas_cargos WHERE guild = ?', guild.id).map((x) => JSON.parse(x.regra)).filter((x) => x.grupo === r.grupo && x.min > r.min).map((x) => x.min)); const serve = (v) => v >= r.min && v < teto;
  if (r.nivel === 'servidor') { if (!await todosMembros(guild)) return null; return new Set([...guild.members.cache.values()].filter((m) => !m.user.bot && m.joinedTimestamp && serve((ctx.agora() - m.joinedTimestamp) / DIA)).map((m) => m.id)); }
  const hoje = conta.agoraEm(guild.id).dia; return new Set(conta.ranking(guild, { de: r.dias ? hoje - r.dias + 1 : 0, ate: hoje }, r.nivel, 'usuario').filter((l) => serve(r.nivel === 'voz' ? l.v / HORA : l.v)).map((l) => l.id));
}
// "10h Novato, 50h @Viciado" -> [{ min, cargo?, nome }]
function lerNiveis(txt, guild) {
  const l = txt.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean).map((x) => {
    const m = /^(\d+(?:\.\d+)?)\s*(?:h|hrs?|horas?|msgs?|mensagens|mensagem|d|dias?)?(?:\s*[=:>-]+\s*|\s+)(.+)$/i.exec(x); if (!m || !(Number(m[1]) > 0)) throw new Error(`Não entendi \`${cortar(x, 60)}\`. Escreva o número e o cargo, como: 10h Novato, 50h Viciado`);
    const id = /^<@&(\d+)>$/.exec(m[2])?.[1]; const nome = m[2].replace(/^@/, '').trim(); const cargo = id ? guild.roles.cache.get(id) : guild.roles.cache.find((c) => c.name.toLowerCase() === nome.toLowerCase()); if (id && !cargo) throw new Error('Um desses cargos não existe mais.'); if (nome.length > 100) throw new Error('O nome do cargo pode ter até 100 letras.'); return { min: Number(m[1]), cargo, nome };
  }).sort((a, b) => a.min - b.min);
  if (!l.length) throw new Error('Escreva pelo menos um nível, como: 10h Novato'); if (l.length > 15) throw new Error('São no máximo 15 níveis.'); if (new Set(l.map((x) => x.min)).size < l.length || new Set(l.map((x) => x.cargo?.id ?? x.nome.toLowerCase())).size < l.length) throw new Error('Há número ou cargo repetido na lista.'); return l;
}
// Devolve o texto do problema, ou null. Confere tudo antes de criar qualquer coisa.
function cargoRuim(ctx, i, lista, regras) {
  const { guild } = i;
  for (const x of lista) if (x.cargo) { const p = x.cargo.id === ctx.cfg(guild.id, 'geral').cargoQuarentena ? 'esse cargo é da quarentena' : problemaCargoSimples(x.cargo, guild, ctx.verif(guild.id), i.member) ?? (regras.some((q) => q.cargo === x.cargo.id) ? 'esse cargo já tem uma regra' : null); if (p) return `Não dá para usar ${x.cargo}: ${p}. Nada foi criado.`; }
  return null;
}
async function criarNiveis(ctx, i, lista, { nivel, dias, acumular }) {
  const { guild } = i; const criados = []; for (const x of [...lista].reverse()) if (!x.cargo) { x.cargo = await guild.roles.create({ name: x.nome, permissions: [], ...(x.cor ? { colors: { primaryColor: x.cor } } : {}), reason: `Nível de atividade criado por ${i.user.tag}` }); criados.push(x.cargo); } // do maior para o menor: cada cargo novo nasce embaixo
  const grupo = `${i.id}${nivel}`; const ids = ctx.db.transacao(() => lista.map((x) => { const regra = JSON.stringify({ nivel, min: x.min, dias, acumular, grupo }); return { id: Number(ctx.db.run('INSERT INTO estatisticas_cargos (guild, cargo, regra, autor) VALUES (?, ?, ?, ?)', guild.id, x.cargo.id, regra, i.user.id).lastInsertRowid), cargo: x.cargo.id, regra }; }));
  let n = 0; for (const x of ids) n += (await aplicarRegra(ctx, guild, x)).deu.length; return { criados, n };
}
async function merecem(ctx, guild, r) {
  if (r.nivel) return merecemNivel(ctx, guild, r);
  const hoje = conta.agoraEm(guild.id).dia; const per = { de: r.dias ? hoje - r.dias + 1 : 0, ate: hoje }; const ms = new Map(conta.ranking(guild, per, 'msgs', 'usuario').map((l) => [l.id, l.v])); const vz = new Map(conta.ranking(guild, per, 'voz', 'usuario').map((l) => [l.id, l.v]));
  const bate = (id) => { const t = [...(r.msgs ? [(ms.get(id) ?? 0) >= r.msgs] : []), ...(r.horas ? [(vz.get(id) ?? 0) >= r.horas * HORA] : [])]; return !t.length || (r.juntar === 'ou' ? t.some(Boolean) : t.every(Boolean)); };
  if (r.inverso) {
    const janela = ctx.agora() - r.dias * DIA; if ((desde(ctx, guild.id) ?? Infinity) > janela) return null; // ainda não contei a janela inteira: todo mundo pareceria parado
    if (!await todosMembros(guild)) return null;
    return new Set([...guild.members.cache.values()].filter((m) => !m.user.bot && m.joinedTimestamp && m.joinedTimestamp < janela && !conta.ehPrivado(guild.id, m.id) && !bate(m.id)).map((m) => m.id));
  }
  if (r.top) { const l = [...(r.topDe === 'voz' ? vz : ms).keys()].filter((id) => guild.members.cache.has(id) && bate(id)); return new Set(l.slice(0, r.top)); }
  return new Set([...new Set([...ms.keys(), ...vz.keys()])].filter(bate));
}
const avisados = new Set();
// Quem saiu continua nos números. Sem esta memória, cada regra perguntaria por ele ao Discord a cada 15 minutos, para sempre.
const fora24 = new Map(); const membroOuNada = async (ctx, guild, id) => { const k = `${guild.id}:${id}`; if ((fora24.get(k) ?? 0) > ctx.agora()) return null; const m = guild.members.cache.get(id) ?? await guild.members.fetch(id).catch((e) => { if ([10007, 10013].includes(e.code)) { fora24.set(k, ctx.agora() + DIA); if (fora24.size > 5000) fora24.delete(fora24.keys().next().value); } return null; }); return m; };
async function aplicarRegra(ctx, guild, x) {
  const r = JSON.parse(x.regra); const cargo = guild.roles.cache.get(x.cargo); if (!cargo?.editable) return { deu: [], tirou: 0, erro: cargo ? 'o cargo está acima do meu' : 'o cargo foi apagado' };
  // O cargo pode ter ganhado poder depois que a regra foi criada: confere a cada entrega.
  const perigo = problemaCargoSimples(cargo, guild, ctx.verif(guild.id), { id: guild.ownerId });
  if (perigo) { if (!avisados.has(x.id)) { avisados.add(x.id); await ctx.alertar(guild, 'Cargo por atividade parado', `${cargo}: ${perigo}. Parei de entregar. Tire as permissões do cargo ou apague a regra ${x.id} em \`/cargo-atividade remover\`.`); } return { deu: [], tirou: 0 }; }
  avisados.delete(x.id);
  if (r.top) { const l = conta.ranking(guild, { de: r.dias ? conta.agoraEm(guild.id).dia - r.dias + 1 : 0, ate: conta.agoraEm(guild.id).dia }, r.topDe === 'voz' ? 'voz' : 'msgs', 'usuario'); await guild.members.fetch({ user: l.slice(0, 100).map((q) => q.id) }).catch(() => {}); }
  const ok = await merecem(ctx, guild, r); if (!ok) return { deu: [], tirou: 0, espera: true };
  const fora = ctx.cfg(guild.id, 'estatisticas').cargosIgnorados; const deu = []; let tirou = 0; let vezes = 0; const LIMITE = 40; // por passada, para não travar o limite de pedidos do Discord
  const ganhos = new Set(ctx.db.all('SELECT usuario FROM estatisticas_ganhos WHERE regra = ?', x.id).map((l) => l.usuario));
  for (const id of ok) {
    if (vezes >= LIMITE) break; if (ganhos.has(id) && guild.members.cache.get(id)?.roles.cache.has(cargo.id)) continue;
    const m = await membroOuNada(ctx, guild, id); if (!m || m.user.bot || m.roles.cache.has(cargo.id) || ctx.emQuarentena(guild.id, id) || (fora.length && m.roles.cache.hasAny(...fora))) continue;
    vezes++; if (await m.roles.add(cargo, 'Cargo por atividade').then(() => true, () => false)) { ctx.db.run('INSERT OR IGNORE INTO estatisticas_ganhos VALUES (?, ?)', x.id, id); deu.push(id); }
  }
  // Só tira de quem recebeu do bot. Quem ganhou o cargo de um administrador fica com ele.
  if (!r.permanente) for (const id of ganhos) {
    if (ok.has(id)) continue; if (vezes >= LIMITE) break; let m = guild.members.cache.get(id); if (!m) try { m = await ctx.buscarMembro(guild, id); } catch { continue; }
    if (m?.roles.cache.has(cargo.id)) { vezes++; if (!await m.roles.remove(cargo, 'Deixou de atingir a atividade').then(() => true, () => false)) continue; tirou++; } ctx.db.run('DELETE FROM estatisticas_ganhos WHERE regra = ? AND usuario = ?', x.id, id);
  }
  const canal = guild.channels.cache.get(ctx.cfg(guild.id, 'estatisticas').canalCargos);
  // Pouca gente subindo: cada um ganha o seu cartão. Muita: só o texto, para não encher o canal.
  const cartoes = []; if (deu.length <= 3 && canal?.isTextBased() && !r.inverso && ctx.cfg(guild.id, 'geral').imagens && canal.permissionsFor(guild.members.me)?.has(P.AttachFiles)) for (const id of deu) { const m = guild.members.cache.get(id); const cor = cargo.colors?.primaryColor || cargo.color || 0xffcc5c; const png = m && await cartaoDe(m, { titulo: 'Novo nível!', linha: cargo.name, cor: [cor >> 16, (cor >> 8) & 255, cor & 255], fundo: null }).catch((e) => { console.error(`[${guild.name}] cartão de nível: ${e.message}`); return null; }); if (png) cartoes.push(new AttachmentBuilder(png, { name: `nivel-${id}.png`, description: `${m.displayName} ganhou o cargo ${cargo.name}` })); }
  if (deu.length && canal?.isTextBased() && !r.inverso) await canal.send({ files: cartoes, embeds: [ctx.embed('Cargo por atividade', `${cortar(deu.map((id) => `<@${id}>`).join(' '), 3000)}\nganhou ${cargo}`.replace('\nganhou', deu.length > 1 ? '\nganharam' : '\nganhou'), 'ok')], allowedMentions: { parse: [] } }).catch(() => {});
  return { deu, tirou, total: ok.size };
}

// ---- publicações automáticas e painéis ----
const POSTS = [['dia', 'postDiario'], ['semana', 'postSemanal'], ['mes', 'postMensal'], ['ano', 'postAnual']];
async function publicar(ctx, guild) {
  const c = ctx.cfg(guild.id, 'estatisticas'); const canal = guild.channels.cache.get(c.canalPosts); if (!c.ativo || !canal?.isTextBased() || ctx.fechado?.(guild.id)) return;
  const { dia, hora } = conta.agoraEm(guild.id); if (hora < c.horaPost) return;
  for (const [tipo, chave] of POSTS) {
    if (!c[chave]) continue; const per = N.fechado(tipo, dia); if (dia - per.ate > 2) continue; // atrasado demais: espera o próximo
    if ((ctx.db.get('SELECT ate FROM estatisticas_posts WHERE guild = ? AND tipo = ?', guild.id, tipo)?.ate ?? 0) >= per.ate) continue;
    ctx.db.run('INSERT INTO estatisticas_posts VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET ate = excluded.ate', guild.id, tipo, per.ate);
    const r = await resumo(ctx, guild, per, vePublico(ctx, guild), per.titulo, 10); if (!r.vazio) await canal.send({ embeds: [r.embed], files: r.files, allowedMentions: { parse: [] } }).catch((e) => console.error(`[${guild.name}] ranking: ${e.message}`));
  }
}
async function telaPainel(ctx, guild, nomePer) { const per = N.periodo(nomePer, conta.agoraEm(guild.id).dia); const r = await resumo(ctx, guild, per, vePublico(ctx, guild), `Ranking · ${per.titulo}`, 10); r.embed.data.description += '\n-# Atualiza sozinho a cada 10 minutos.'; return r; }
async function atualizarPaineis(ctx) {
  for (const p of ctx.db.all('SELECT * FROM estatisticas_paineis')) {
    const guild = ctx.client.guilds.cache.get(p.guild); if (!guild?.available) continue; const canal = guild.channels.cache.get(p.canal); if (!canal) { ctx.db.run('DELETE FROM estatisticas_paineis WHERE mensagem = ?', p.mensagem); continue; }
    const r = await telaPainel(ctx, guild, p.periodo); const e = r.embed; const { timestamp, ...resto } = e.data; const h = createHash('sha1').update(JSON.stringify([resto, r.marca])).digest('hex'); if (h === p.ultimo) continue;
    try { await canal.messages.edit(p.mensagem, { embeds: [e], files: r.files, attachments: [] }); ctx.db.run('UPDATE estatisticas_paineis SET ultimo = ? WHERE mensagem = ?', h, p.mensagem); } catch (x) { if (x.code === 10008) ctx.db.run('DELETE FROM estatisticas_paineis WHERE mensagem = ?', p.mensagem); else console.error(`[${guild.name}] painel: ${x.message}`); }
  }
}

// ---- convites: compara os usos antes e depois, sem consultar o Discord a cada entrada ----
const convites = new Map(); const chegou = new Set();
const lerConvites = async (guild) => (guild.members.me?.permissions.has(P.ManageGuild) ? guild.invites.fetch().then((l) => new Map([...l.values()].map((v) => [v.code, { usos: v.uses ?? 0, max: v.maxUses ?? 0, quem: v.inviterId, fim: v.expiresTimestamp }])), () => null) : null);
async function acertarConvites(ctx, guild) {
  const novo = await lerConvites(guild); if (!novo) return; const antes = convites.get(guild.id); convites.set(guild.id, novo); if (!antes) return; const { dia } = conta.agoraEm(guild.id);
  const dar = (quem, n) => { if (n > 0 && quem && quem !== ctx.client.user.id && !conta.ehPrivado(guild.id, quem)) conta.somar('convites', [guild.id, dia, quem], { n }); };
  for (const [k, v] of novo) dar(v.quem, v.usos - (antes.get(k)?.usos ?? 0));
  // Convite que sumiu faltando um uso, sem ter vencido: o último uso o apagou.
  for (const [k, v] of antes) if (!novo.has(k) && v.max - v.usos === 1 && !(v.fim && v.fim <= ctx.agora())) dar(v.quem, 1);
}

// ---- contar mensagens antigas ----
let importando = null;
async function importar(ctx) {
  if (importando === ctx) return; importando = ctx;
  try {
    for (;;) {
      if (parando || ctx.desligado) return;
      const x = ctx.db.all('SELECT * FROM estatisticas_importar WHERE feito = 0').find((l) => ctx.client.guilds.cache.get(l.guild)?.available); if (!x) return;
      const guild = ctx.client.guilds.cache.get(x.guild); const canal = guild.channels.cache.get(x.canal); const fim = (erro = null) => ctx.db.run('UPDATE estatisticas_importar SET feito = 1, erro = ? WHERE guild = ? AND canal = ?', erro, x.guild, x.canal);
      if (!canal) fim('canal apagado'); else {
        let l; try { l = await canal.messages.fetch({ limit: 100, before: x.antes, cache: false }); } catch (e) { if (parando || ctx.desligado) return; if (e.status >= 400 && e.status < 500) { fim(explicar(e)); continue; } await pausa(10_000); continue; }
        if (parando || ctx.desligado) return;
        // Apagaram a contagem no meio da leitura: esta página não vale mais.
        if (ctx.db.get('SELECT antes FROM estatisticas_importar WHERE guild = ? AND canal = ?', x.guild, x.canal)?.antes !== x.antes) continue;
        const lote = N.novoLote(); const c = ctx.cfg(guild.id, 'estatisticas'); let n = 0; for (const m of l.values()) if (m.createdTimestamp < x.limite && conta.valida(m) && conta.contarMensagem(lote, m, guild.members.cache.get(m.author.id), c)) n++;
        ctx.db.transacao(() => { N.gravarLote(ctx.db, lote); ctx.db.run('UPDATE estatisticas_importar SET antes = ?, lidas = lidas + ?, feito = ? WHERE guild = ? AND canal = ?', l.size ? l.reduce((a, m) => (BigInt(m.id) < BigInt(a) ? m.id : a), x.antes) : x.antes, n, l.size < 100 ? 1 : 0, x.guild, x.canal); });
      }
      if (!ctx.db.get('SELECT 1 AS x FROM estatisticas_importar WHERE guild = ? AND feito = 0', x.guild)) { conta.limparCache(); conta.compactar(x.guild); await ctx.log(guild, 'Mensagens antigas contadas', andamento(ctx, x.guild), 'ok'); }
      await pausa(200);
    }
  } catch (e) { console.error('[importar mensagens]', e); } finally { if (importando === ctx) importando = null; }
}
function andamento(ctx, gid) {
  const t = ctx.db.get('SELECT COUNT(*) AS n, COALESCE(SUM(feito), 0) AS f, COALESCE(SUM(lidas), 0) AS l FROM estatisticas_importar WHERE guild = ?', gid); if (!t.n) return null; const er = ctx.db.all('SELECT canal, erro FROM estatisticas_importar WHERE guild = ? AND erro IS NOT NULL', gid);
  return `${t.f} de ${plural(t.n, 'canal', 'canais')} · **${plural(t.l, 'mensagem contada', 'mensagens contadas')}**.${er.length ? `\nNão consegui ler: ${cortar(er.map((e) => `<#${e.canal}> (${e.erro})`).join(', '), 1000)}.` : ''}`;
}

const csv = (s) => { const t = String(s ?? ''); return `"${(/^[=+\-@\t]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"`; }; // aspas simples: o Excel não executa como fórmula
function exportar(ctx, guild, per) {
  conta.soma(guild, per); const s = ['\ufeffDia;Canal;ID do canal;Pessoa;ID da pessoa;Mensagens;Minutos em call;Microfone fechado;Som desligado;AFK;Sozinho;Câmera;Tela\r\n']; const m = (ms) => Math.round(ms / MIN); let n = 0;
  for (const l of ctx.db.iterar('SELECT * FROM estatisticas_dados WHERE guild = ? AND dia BETWEEN ? AND ? ORDER BY dia', guild.id, per.de, per.ate)) { const x = N.data(l.dia); n++; s.push(`${String(x.d).padStart(2, '0')}/${String(x.m + 1).padStart(2, '0')}/${x.a};${csv(guild.channels.cache.get(l.canal)?.name ?? 'apagado')};${csv(`\u200b${l.canal}`)};${csv(guild.members.cache.get(l.usuario)?.displayName ?? ctx.client.users.cache.get(l.usuario)?.username ?? '')};${csv(`\u200b${l.usuario}`)};${[l.msgs, m(l.ativo + l.mudo + l.surdo + l.afk + l.sozinho), m(l.mudo), m(l.surdo), m(l.afk), m(l.sozinho), m(l.video), m(l.tela)].join(';')}\r\n`); }
  return { n, dados: Buffer.from(s.join('')) };
}

const comPeriodo = (o) => o.setName('periodo').setDescription('Período. Sem escolher: últimos 7 dias').addChoices(...Object.entries(N.PERIODOS).map(([value, name]) => ({ name, value })));
const optPer = (i, padrao = 'd7') => i.options.getString('periodo') ?? padrao;
const cmd = (nome, desc) => new SlashCommandBuilder().setName(nome).setDescription(desc);
const ativo = (ctx, gid) => { if (!ctx.cfg(gid, 'estatisticas').ativo) throw new Error('As estatísticas estão desligadas. Um administrador liga no /config.'); };

module.exports = {
  nome: 'estatisticas', titulo: 'Estatísticas', prefixo: 'st', descricao: 'Rankings de mensagens e de tempo em call, gráficos, contadores e cargos por atividade.',
  padrao: { ativo: true, fuso: 'America/Sao_Paulo', contaMudo: true, contaSurdo: true, contaSozinho: true, contaAfk: false, esperaMsg: 0, imagemRanking: true, cenaRanking: 'telhados-gato', canaisIgnorados: [], cargosIgnorados: [], canalPosts: null, horaPost: 9, postDiario: false, postSemanal: true, postMensal: true, postAnual: true, canalCargos: null, cargosAtivos: null },
  campos: [
    { chave: 'ativo', nome: 'Contar estatísticas', tipo: 'bool', dica: 'Guarda só números, nunca o texto das mensagens.' },
    { chave: 'fuso', nome: 'Fuso horário', tipo: 'opcao', dica: 'Decide quando começa o dia.', opcoes: [['America/Sao_Paulo', 'Brasília'], ['America/Manaus', 'Manaus'], ['America/Rio_Branco', 'Rio Branco'], ['America/Noronha', 'Fernando de Noronha'], ['Europe/Lisbon', 'Lisboa'], ['Atlantic/Azores', 'Açores'], ['Africa/Luanda', 'Luanda'], ['Africa/Maputo', 'Maputo'], ['America/New_York', 'Nova York'], ['UTC', 'UTC']] },
    { chave: 'contaMudo', nome: 'Contar call com microfone fechado', tipo: 'bool', dica: 'Vale também para o tempo já registrado.' },
    { chave: 'contaSurdo', nome: 'Contar call com som desligado', tipo: 'bool' },
    { chave: 'contaSozinho', nome: 'Contar call sozinho', tipo: 'bool', dica: 'Desligue para ninguém subir no ranking parado numa sala vazia.' },
    { chave: 'contaAfk', nome: 'Contar o canal AFK', tipo: 'bool' },
    { chave: 'esperaMsg', nome: 'Espera entre mensagens contadas', tipo: 'numero', min: 0, max: 300, unidade: 's', dica: 'Mensagens mais rápidas que isso não contam. 0 conta todas.' },
    { chave: 'canaisIgnorados', nome: 'Canais fora da conta', tipo: 'canais', canalTipos: [...TEXTO, C.GuildForum, C.GuildCategory], dica: 'Uma categoria vale por todos os canais dela.' },
    { chave: 'cargosIgnorados', nome: 'Cargos fora da conta', tipo: 'cargos' },
    { chave: 'imagemRanking', nome: 'Ranking em imagem', tipo: 'bool', dica: 'Pódio com a foto das pessoas. Desligado, volta a ser só texto.' }, { chave: 'cenaRanking', nome: 'Fundo do ranking', tipo: 'opcao', opcoes: Object.entries(CENAS) },
    { chave: 'canalPosts', nome: 'Canal do ranking automático', tipo: 'canal' },
    { chave: 'horaPost', nome: 'Hora de publicar', tipo: 'numero', min: 0, max: 23, unidade: 'h' },
    { chave: 'postDiario', nome: 'Publicar todo dia', tipo: 'bool' }, { chave: 'postSemanal', nome: 'Publicar toda segunda', tipo: 'bool' }, { chave: 'postMensal', nome: 'Publicar todo dia 1º', tipo: 'bool' }, { chave: 'postAnual', nome: 'Publicar todo 1º de janeiro', tipo: 'bool' },
    { chave: 'canalCargos', nome: 'Canal que avisa cargos ganhos', tipo: 'canal' },
  ],
  esquema: N.ESQUEMA,
  comandos: [
    { dados: cmd('ranking', 'Quem mais escreve e fica em call, e os canais mais usados').addStringOption((o) => o.setName('tipo').setDescription('O que ver. Sem escolher: resumo').addChoices(...Object.entries(TIPOS).map(([value, name]) => ({ name, value })))).addStringOption(comPeriodo), permissao: 'todos', publico: true,
      async executar(i, ctx) { ativo(ctx, i.guildId); return i.editReply(await rankingPronto(ctx, i, i.user.id, i.options.getString('tipo') ?? 'geral', optPer(i))); } },
    { dados: cmd('stats', 'Números e gráficos de uma pessoa, de um canal ou do servidor')
      .addSubcommand((s) => s.setName('membro').setDescription('Mensagens, tempo em call e posição de alguém').addUserOption((o) => o.setName('pessoa').setDescription('Sem escolher: você')).addStringOption(comPeriodo))
      .addSubcommand((s) => s.setName('canal').setDescription('Movimento de um canal e quem mais usa').addChannelOption((o) => o.setName('canal').setDescription('Sem escolher: este canal').addChannelTypes(...TEXTO, C.GuildForum)).addStringOption(comPeriodo))
      .addSubcommand((s) => s.setName('servidor').setDescription('Movimento do servidor, horários e membros').addStringOption((o) => o.setName('ver').setDescription('O que mostrar').addChoices(...Object.entries(VISTAS).map(([value, name]) => ({ name, value })))).addStringOption(comPeriodo)), permissao: 'todos', publico: true,
      async executar(i, ctx) {
        ativo(ctx, i.guildId); const s = i.options.getSubcommand(); const p = optPer(i, 'd30');
        if (s === 'servidor') return i.editReply(await comImagem(ctx, i, await telaServidor(ctx, i, i.user.id, i.options.getString('ver') ?? 'geral', p)));
        if (s === 'canal') return i.editReply(await comImagem(ctx, i, await telaCanal(ctx, i, i.user.id, (i.options.getChannel('canal') ?? (i.channel.isThread() ? i.channel.parent : i.channel)).id, p)));
        const u = i.options.getUser('pessoa') ?? i.user; if (u.bot) return i.editReply('Bots não entram na conta.'); return i.editReply(await comImagem(ctx, i, await telaMembro(ctx, i, i.user.id, u.id, p)));
      } },
    { dados: cmd('privacidade', 'Mostra o que o bot guarda sobre você e deixa baixar ou apagar'), permissao: 'todos',
      executar: (i, ctx) => i.editReply(telaPrivacidade(ctx, i)) },
    { dados: cmd('contador', 'Canais que mostram números no nome')
      .addSubcommand((s) => s.setName('criar').setDescription('Cria um canal contador').addStringOption((o) => o.setName('texto').setDescription('Escolha um pronto ou escreva o seu, como: Membros: {membros}').setRequired(true).setMaxLength(100).setAutocomplete(true)).addRoleOption((o) => o.setName('cargo').setDescription('Para usar {cargo}')).addIntegerOption((o) => o.setName('meta').setDescription('Para usar {meta} e {faltam}').setMinValue(1).setMaxValue(10_000_000)))
      .addSubcommand((s) => s.setName('lista').setDescription('Mostra os contadores e tudo que dá para escrever neles'))
      .addSubcommand((s) => s.setName('remover').setDescription('Apaga um contador e o canal dele').addChannelOption((o) => o.setName('canal').setDescription('O contador').setRequired(true).addChannelTypes(C.GuildVoice))), permissao: 'admin',
      async autocompletar(i) { const t = i.options.getFocused(); const l = PRONTOS.filter((x) => x.toLowerCase().includes(t.toLowerCase())); return i.respond([...(t && !l.includes(t) ? [t.slice(0, 100)] : []), ...l].slice(0, 25).map((x) => ({ name: x, value: x }))); },
      async executar(i, ctx) {
        const s = i.options.getSubcommand(); const { guild } = i;
        if (s === 'lista') { const l = ctx.db.all('SELECT * FROM estatisticas_contadores WHERE guild = ?', guild.id); return i.editReply({ embeds: [ctx.embed('Contadores', `${l.map((c) => `<#${c.canal}> · \`${c.texto}\``).join('\n') || 'Nenhum ainda.'}\n\n**Dá para juntar vários no mesmo nome**\n${Object.entries(VARS).map(([k, v]) => `\`{${k}}\` ${v}`).join('\n')}\n\n-# O nome atualiza a cada 10 minutos, o limite do Discord.`)] }); }
        if (s === 'remover') { const c = i.options.getChannel('canal'); if (!ctx.db.get('SELECT 1 AS x FROM estatisticas_contadores WHERE canal = ? AND guild = ?', c.id, guild.id)) return i.editReply('Esse canal não é um contador.'); await guild.channels.delete(c.id, `Contador removido por ${i.user.tag}`); ctx.db.run('DELETE FROM estatisticas_contadores WHERE canal = ?', c.id); return i.editReply('Contador apagado.'); }
        const texto = i.options.getString('texto').trim(); const usa = [...texto.matchAll(RE_VAR)].map((m) => m[1]); const cargo = i.options.getRole('cargo'); const meta = i.options.getInteger('meta'); const errada = usa.find((k) => !VARS[k]);
        if (!usa.length) return i.editReply('Falta o número. Escreva algo como `Membros: {membros}`. Veja todos em `/contador lista`.'); if (errada) return i.editReply(`Não conheço \`{${errada}}\`. Veja todos em \`/contador lista\`.`);
        if (usa.includes('cargo') && !cargo) return i.editReply('Escolha também o `cargo`.'); if (usa.some((k) => ['meta', 'faltam'].includes(k)) && !meta) return i.editReply('Preencha também a `meta`.'); if (usa.includes('online') && !temPresencas(ctx)) return i.editReply(SEM_PRESENCAS);
        if (ctx.db.get('SELECT COUNT(*) AS n FROM estatisticas_contadores WHERE guild = ?', guild.id).n >= 20) return i.editReply('O limite é de 20 contadores.');
        const c = { texto, cargo: cargo?.id ?? null, meta: meta ?? null }; const nome = await textoContador(ctx, guild, c); if (!nome) return i.editReply('Não consegui ler a lista de membros. Tente de novo.');
        const eu = guild.members.me; const canal = await guild.channels.create({ name: nome, type: C.GuildVoice, position: 0, reason: `Contador criado por ${i.user.tag}`, permissionOverwrites: [{ id: guild.id, type: OverwriteType.Role, deny: [P.Connect] }, { id: eu.id, type: OverwriteType.Member, allow: [P.ViewChannel, P.Connect, P.ManageChannels] }] });
        ctx.db.run('INSERT INTO estatisticas_contadores VALUES (?, ?, ?, ?, ?)', canal.id, guild.id, texto, c.cargo, c.meta); return i.editReply(`Contador criado: ${canal}. Ninguém consegue entrar nele, e você pode arrastar para onde quiser. Atualiza a cada 10 minutos.`);
      } },
    { dados: cmd('cargo-atividade', 'Dá e tira um cargo conforme a atividade')
      .addSubcommand((s) => s.setName('criar').setDescription('Cria uma regra').addRoleOption((o) => o.setName('cargo').setDescription('Cargo que a pessoa ganha').setRequired(true)).addIntegerOption((o) => o.setName('mensagens').setDescription('Mínimo de mensagens').setMinValue(1).setMaxValue(10_000_000)).addNumberOption((o) => o.setName('horas').setDescription('Mínimo de horas em call').setMinValue(0.1).setMaxValue(100_000))
        .addIntegerOption((o) => o.setName('dias').setDescription('Nos últimos quantos dias. Sem escolher: 7. Use 0 para desde sempre').setMinValue(0).setMaxValue(365)).addStringOption((o) => o.setName('juntar').setDescription('Se usar mensagens e horas. Sem escolher: precisa das duas').addChoices({ name: 'precisa das duas', value: 'e' }, { name: 'basta uma', value: 'ou' }))
        .addIntegerOption((o) => o.setName('top').setDescription('Só para os primeiros do ranking').setMinValue(1).setMaxValue(100)).addStringOption((o) => o.setName('top-de').setDescription('Ranking usado no top').addChoices({ name: 'mensagens', value: 'msgs' }, { name: 'tempo em call', value: 'voz' }))
        .addBooleanOption((o) => o.setName('inativos').setDescription('Ao contrário: dá o cargo a quem NÃO atingiu')).addBooleanOption((o) => o.setName('permanente').setDescription('Quem ganhar fica com o cargo para sempre')))
      .addSubcommand((s) => s.setName('niveis').setDescription('Vários cargos em sequência, como 10h Novato, 50h Viciado').addStringOption((o) => o.setName('niveis').setDescription('Número e cargo, separados por vírgula. Cargo que não existe é criado').setRequired(true).setMaxLength(1500))
        .addStringOption((o) => o.setName('contar').setDescription('O que conta. Sem escolher: horas em call').addChoices({ name: 'horas em call', value: 'voz' }, { name: 'mensagens', value: 'msgs' }, { name: 'dias no servidor', value: 'servidor' })).addIntegerOption((o) => o.setName('dias').setDescription('Só os últimos tantos dias. Sem escolher: desde sempre').setMinValue(1).setMaxValue(365)).addBooleanOption((o) => o.setName('acumular').setDescription('Ficar também com os cargos dos níveis anteriores. Sem escolher: só o maior')))
      .addSubcommand((s) => s.setName('pronto').setDescription('Cria cargos de nível prontos, com cor e insígnia').addStringOption((o) => o.setName('estilo').setDescription('Nomes e desenhos dos cargos').setRequired(true).addChoices(...Object.entries(NIVEIS_PRONTOS).map(([value, x]) => ({ name: x.nome, value }))))
        .addStringOption((o) => o.setName('contar').setDescription('Sem escolher: os dois').addChoices({ name: 'mensagens e tempo em call', value: 'ambos' }, { name: 'só mensagens', value: 'msgs' }, { name: 'só tempo em call', value: 'voz' })).addBooleanOption((o) => o.setName('acumular').setDescription('Ficar também com os cargos dos níveis anteriores. Sem escolher: só o maior')))
      .addSubcommand((s) => s.setName('lista').setDescription('Mostra as regras')).addSubcommand((s) => s.setName('remover').setDescription('Apaga uma regra').addIntegerOption((o) => o.setName('numero').setDescription('Número que aparece na lista').setRequired(true)).addBooleanOption((o) => o.setName('tirar-cargo').setDescription('Tira também o cargo de quem recebeu do bot')).addBooleanOption((o) => o.setName('grupo').setDescription('Apaga também os outros níveis criados junto com esse'))), permissao: 'admin',
      async executar(i, ctx) {
        const s = i.options.getSubcommand(); const { guild } = i; const l = ctx.db.all('SELECT * FROM estatisticas_cargos WHERE guild = ? ORDER BY id', guild.id);
        if (s === 'lista') return i.editReply(await ctx.emImagem(i, { embeds: [ctx.embed('Cargos por atividade', l.map((x) => { const r = JSON.parse(x.regra); return `**${x.id}.** <@&${x.cargo}> para ${textoRegra(r)}${r.permanente ? ' (permanente)' : ''} · ${plural(ctx.db.get('SELECT COUNT(*) AS n FROM estatisticas_ganhos WHERE regra = ?', x.id).n, 'pessoa recebeu', 'pessoas receberam')}`; }).join('\n') || 'Nenhuma regra ainda. Para 12 cargos prontos, use `/cargo-atividade pronto`.')] }, { icone: 'medalha' }));
        if (s === 'remover') {
          const x = l.find((q) => q.id === i.options.getInteger('numero')); if (!x) return i.editReply('Não achei essa regra. Veja o número em `/cargo-atividade lista`.'); let n = 0; let falhou = 0;
          const { grupo } = JSON.parse(x.regra); const fora = i.options.getBoolean('grupo') && grupo ? l.filter((q) => JSON.parse(q.regra).grupo === grupo) : [x];
          if (i.options.getBoolean('tirar-cargo')) for (const q of fora) for (const { usuario } of ctx.db.all('SELECT usuario FROM estatisticas_ganhos WHERE regra = ?', q.id)) { const m = await guild.members.fetch(usuario).catch(() => null); if (m?.roles.cache.has(q.cargo)) { if (await m.roles.remove(q.cargo, 'Regra apagada').then(() => true, () => false)) n++; else falhou++; } }
          ctx.db.transacao(() => { for (const q of fora) { ctx.db.run('DELETE FROM estatisticas_ganhos WHERE regra = ?', q.id); ctx.db.run('DELETE FROM estatisticas_cargos WHERE id = ?', q.id); } }); return i.editReply(`${fora.length > 1 ? `${fora.length} regras apagadas.` : 'Regra apagada.'}${n ? ` Tirei o cargo de ${plural(n, 'pessoa', 'pessoas')}.` : ''}${falhou ? ` Não consegui tirar de ${falhou}.` : ''}`);
        }
        ativo(ctx, guild.id);
        if (s === 'pronto') {
          const e = NIVEIS_PRONTOS[i.options.getString('estilo')]; const contar = i.options.getString('contar') ?? 'ambos'; const acumular = Boolean(i.options.getBoolean('acumular')); const tipos = contar === 'ambos' ? ['msgs', 'voz'] : [contar];
          const grupos = tipos.map((t) => [t, e[t].map((x) => ({ ...x, cargo: guild.roles.cache.find((c) => c.name.toLowerCase() === x.nome.toLowerCase()) }))]); const todos = grupos.flatMap(([, x]) => x);
          if (l.length + todos.length > 40) return i.editReply('O limite é de 40 regras. Apague alguma antes.'); const p = cargoRuim(ctx, i, todos, l); if (p) return i.editReply({ content: p, allowedMentions: { parse: [] } });
          let novos = 0; let n = 0; for (const [nivel, x] of grupos) { const r = await criarNiveis(ctx, i, x, { nivel, dias: 0, acumular }); novos += r.criados.length; n += r.n; } const semInsignia = todos.filter((x) => ctx.insigniaPronta?.(guild.id, x.cargo.id, x.arte) !== true).length;
          const parte = ([t, x]) => `**${t === 'voz' ? 'Por tempo em call' : 'Por mensagens'}**\n${x.map((q) => `${q.cargo} · ${UNID[t](q.min)}`).join('\n')}`; const texto = grupos.map(parte).join('\n\n'); await ctx.log(guild, 'Níveis de atividade criados', `${texto}\n**Por:** <@${i.user.id}>`);
          return i.editReply({ embeds: [ctx.embed(`Níveis criados: ${e.nome}`, `${texto}\n\n${acumular ? 'Quem sobe de nível fica com os cargos anteriores.' : 'Quem sobe de nível troca o cargo anterior pelo novo.'}${tipos.length > 1 ? ' Mensagens e call contam separado: dá para ter um cargo de cada.' : ''}\nCriei ${plural(novos, 'cargo', 'cargos')}, sem nenhuma permissão.${semInsignia < todos.length ? ' Cada um já tem insígnia no `/perfil`.' : ''}\n${n ? `Já entreguei ${plural(n, 'cargo', 'cargos')}.` : 'Ninguém chegou ao primeiro nível ainda.'} Confiro de novo a cada 15 minutos.\n-# Para desfazer: \`/cargo-atividade remover\` com \`grupo\`.`, 'ok')] });
        }
        if (s === 'niveis') {
          const lista = lerNiveis(i.options.getString('niveis'), guild); const nivel = i.options.getString('contar') ?? 'voz'; const dias = nivel === 'servidor' ? 0 : i.options.getInteger('dias') ?? 0; const acumular = Boolean(i.options.getBoolean('acumular'));
          if (l.length + lista.length > 40) return i.editReply('O limite é de 40 regras. Apague alguma antes.');
          const p = cargoRuim(ctx, i, lista, l); if (p) return i.editReply({ content: p, allowedMentions: { parse: [] } });
          const { criados, n } = await criarNiveis(ctx, i, lista, { nivel, dias, acumular }); const texto = lista.map((x) => `${x.cargo} · ${UNID[nivel](x.min)}`).join('\n'); await ctx.log(guild, 'Níveis de atividade criados', `${texto}\n**Por:** <@${i.user.id}>`);
          return i.editReply({ content: '', embeds: [ctx.embed('Níveis criados', `${texto}\n\n${acumular ? 'Quem sobe de nível fica com os cargos anteriores.' : 'Quem sobe de nível troca o cargo anterior pelo novo.'}${dias ? ` Conta só os últimos ${plural(dias, 'dia', 'dias')}, então dá para cair de nível.` : ''}${criados.length ? `\nCriei ${plural(criados.length, 'cargo', 'cargos')}. Mude a cor e a ordem nas configurações do servidor.` : ''}\nDei cargos a ${plural(n, 'pessoa', 'pessoas')} agora. Confiro de novo a cada 15 minutos.`, 'ok')] });
        }
        const cargo = i.options.getRole('cargo'); const o = i.options; const r = { msgs: o.getInteger('mensagens'), horas: o.getNumber('horas'), dias: o.getInteger('dias') ?? 7, juntar: o.getString('juntar') ?? 'e', top: o.getInteger('top'), topDe: o.getString('top-de') ?? 'msgs', inverso: Boolean(o.getBoolean('inativos')), permanente: Boolean(o.getBoolean('permanente')) };
        const p = cargo.id === ctx.cfg(guild.id, 'geral').cargoQuarentena ? 'esse cargo é da quarentena' : problemaCargoSimples(cargo, guild, ctx.verif(guild.id), i.member); if (p) return i.editReply(`Não dá: ${p}.`);
        if (!r.msgs && !r.horas && !r.top) return i.editReply('Diga pelo menos um: `mensagens`, `horas` ou `top`.'); if (r.inverso && (r.top || !r.dias)) return i.editReply('Para inativos, use `mensagens` ou `horas`, e pelo menos 1 em `dias`.');
        if (l.length >= 40) return i.editReply('O limite é de 40 regras.'); if (l.some((x) => x.cargo === cargo.id)) return i.editReply('Esse cargo já tem uma regra. Apague a outra antes.');
        const id = Number(ctx.db.run('INSERT INTO estatisticas_cargos (guild, cargo, regra, autor) VALUES (?, ?, ?, ?)', guild.id, cargo.id, JSON.stringify(r), i.user.id).lastInsertRowid); const f = await aplicarRegra(ctx, guild, { id, cargo: cargo.id, regra: JSON.stringify(r) });
        await ctx.log(guild, 'Cargo por atividade criado', `${cargo} para ${textoRegra(r)}\n**Por:** <@${i.user.id}>`);
        return i.editReply({ content: `Regra criada: ${cargo} para ${textoRegra(r)}.\n${f.espera ? `Ela começa a valer quando eu tiver ${plural(r.dias, 'dia', 'dias')} de contagem. Antes disso, todo mundo pareceria parado.` : `Dei a ${plural(f.deu.length, 'pessoa', 'pessoas')} agora${f.total > f.deu.length && f.deu.length >= 40 ? ', e o resto recebe aos poucos' : ''}. Confiro de novo a cada 15 minutos.`}`, allowedMentions: { parse: [] } });
      } },
    { dados: cmd('estatisticas', 'Ferramentas das estatísticas')
      .addSubcommand((s) => s.setName('importar').setDescription('Conta as mensagens antigas do servidor, ou mostra o andamento'))
      .addSubcommand((s) => s.setName('painel').setDescription('Publica um ranking que se atualiza sozinho').addStringOption((o) => comPeriodo(o)).addChannelOption((o) => o.setName('canal').setDescription('Sem escolher: este canal').addChannelTypes(C.GuildText, C.GuildAnnouncement)))
      .addSubcommand((s) => s.setName('inativos').setDescription('Mostra quem não escreveu nem entrou em call').addIntegerOption((o) => o.setName('dias').setDescription('Há quantos dias. Sem escolher: 30').setMinValue(1).setMaxValue(365)))
      .addSubcommand((s) => s.setName('exportar').setDescription('Baixa os números em planilha').addStringOption(comPeriodo))
      .addSubcommand((s) => s.setName('zerar').setDescription('Dono: apaga a contagem de alguém ou do servidor').addUserOption((o) => o.setName('pessoa').setDescription('Sem escolher: apaga tudo'))), permissao: 'admin',
      async executar(i, ctx) {
        const s = i.options.getSubcommand(); const { guild } = i;
        if (s === 'zerar') { if (i.user.id !== guild.ownerId) return i.editReply('Só o dono do servidor pode usar isso.'); const u = i.options.getUser('pessoa'); return i.editReply({ embeds: [ctx.embed(u ? `Apagar os números de ${escapeMarkdown(u.username)}?` : 'Apagar todas as estatísticas?', `${u ? 'Mensagens, tempo em call, jogos e convites dessa pessoa voltam a zero.' : 'Todos os rankings e gráficos deste servidor voltam a zero.'} **Não dá para desfazer.**`, 'grave')], components: [linha(botao(`zs:${i.user.id}:${u?.id ?? 'tudo'}`, 'Apagar', ButtonStyle.Danger), botao(`zn:${i.user.id}`, 'Cancelar'))] }); }
        if (s === 'exportar') { const per = N.periodo(optPer(i, 'd30'), conta.agoraEm(guild.id).dia); await todosMembros(guild); const r = exportar(ctx, guild, per); if (!r.n) return i.editReply('Nada contado neste período.'); const gz = r.dados.length > 8e6; const dados = gz ? zlib.gzipSync(r.dados) : r.dados; if (dados.length > 9.5e6) return i.editReply('O arquivo passou do limite do Discord. Escolha um período menor.'); return i.editReply({ content: `${per.titulo}: ${plural(r.n, 'linha', 'linhas')}. Abre no Excel e no Google Planilhas.`, files: [new AttachmentBuilder(dados, { name: `estatisticas.csv${gz ? '.gz' : ''}` })] }); }
        ativo(ctx, guild.id);
        if (s === 'inativos') {
          const dias = i.options.getInteger('dias') ?? 30; if (!await todosMembros(guild)) return i.editReply('Não consegui ler a lista de membros. Tente de novo.'); const hoje = conta.agoraEm(guild.id).dia; conta.soma(guild, { de: hoje, ate: hoje });
          const ult = new Map(ctx.db.all('SELECT usuario, MAX(dia) AS d FROM estatisticas_dados WHERE guild = ? GROUP BY usuario', guild.id).map((x) => [x.usuario, x.d])); const fora = [...guild.members.cache.values()].filter((m) => !m.user.bot && !conta.ehPrivado(guild.id, m.id) && m.joinedTimestamp < ctx.agora() - dias * DIA && !(ult.get(m.id) > hoje - dias)).sort((a, b) => (ult.get(a.id) ?? 0) - (ult.get(b.id) ?? 0) || a.joinedTimestamp - b.joinedTimestamp);
          const dt = (d) => { const x = N.data(d); return `${String(x.d).padStart(2, '0')}/${String(x.m + 1).padStart(2, '0')}/${x.a}`; }; const quandoFoi = (m) => (ult.has(m.id) ? `última vez em ${dt(ult.get(m.id))}` : 'nada registrado'); const pouco = desde(ctx, guild.id) > ctx.agora() - dias * DIA;
          if (!fora.length) return i.editReply(`Ninguém está parado há ${plural(dias, 'dia', 'dias')}.`); const nm = await nomes(guild, fora.slice(0, 25).map((m) => m.id));
          return i.editReply({ embeds: [ctx.embed(`Parados há ${plural(dias, 'dia', 'dias')}: ${num(fora.length)}`, `${pouco ? `⚠️ Só conto desde ${quando(desde(ctx, guild.id), 'd')}. Quem apareceu antes disso também entra na lista.\n\n` : ''}${fora.slice(0, 25).map((m) => `**${nm.get(m.id)}** · ${quandoFoi(m)}`).join('\n')}${fora.length > 25 ? '\n\nA lista completa está no arquivo.' : ''}\n\n-# Para marcar essas pessoas com um cargo, use \`/cargo-atividade criar\` com \`inativos\`.`)], files: fora.length > 25 ? [new AttachmentBuilder(Buffer.from(`\ufeffPessoa;Usuário;ID;Entrou em;Última atividade\r\n${fora.map((m) => [csv(m.displayName), csv(m.user.username), csv(`\u200b${m.id}`), dt(Math.floor(m.joinedTimestamp / DIA)), ult.has(m.id) ? dt(ult.get(m.id)) : ''].join(';')).join('\r\n')}`), { name: 'inativos.csv' })] : [] });
        }
        if (s === 'painel') {
          const canal = i.options.getChannel('canal') ?? i.channel; if (!canal.isTextBased() || canal.isThread() || !canal.permissionsFor(guild.members.me)?.has([P.ViewChannel, P.SendMessages, P.EmbedLinks])) return i.editReply('Não consigo publicar nesse canal.'); if (ctx.db.get('SELECT COUNT(*) AS n FROM estatisticas_paineis WHERE guild = ?', guild.id).n >= 10) return i.editReply('O limite é de 10 painéis. Apague a mensagem de um antigo.');
          const p = optPer(i); const r = await telaPainel(ctx, guild, p); const m = await canal.send({ embeds: [r.embed], files: r.files, allowedMentions: { parse: [] } }); ctx.db.run('INSERT INTO estatisticas_paineis VALUES (?, ?, ?, ?, ?)', m.id, guild.id, canal.id, p, ''); return i.editReply(`Painel publicado em ${canal}. Para tirar, apague a mensagem.`);
        }
        const and = andamento(ctx, guild.id); const falta = ctx.db.get('SELECT 1 AS x FROM estatisticas_importar WHERE guild = ? AND feito = 0', guild.id);
        if (and) { if (falta) importar(ctx); return i.editReply({ embeds: [ctx.embed(falta ? 'Contando mensagens antigas' : 'Mensagens antigas já contadas', `${and}${falta ? '\n\nUse o comando de novo para ver o andamento.' : ''}`)] }); }
        const limite = desde(ctx, guild.id); const eu = guild.members.me; const l = [...guild.channels.cache.values()].filter((c) => TEXTO.includes(c.type) && c.permissionsFor(eu)?.has([P.ViewChannel, P.ReadMessageHistory, ...(VOZ.includes(c.type) ? [P.Connect] : [])]));
        if (!l.length) return i.editReply('Não vejo nenhum canal com histórico para ler.'); const antes = String(SnowflakeUtil.generate({ timestamp: limite }));
        ctx.db.transacao(() => { for (const c of l) ctx.db.run('INSERT INTO estatisticas_importar (guild, canal, antes, limite) VALUES (?, ?, ?, ?)', guild.id, c.id, antes, limite); }); importar(ctx);
        return i.editReply({ embeds: [ctx.embed('Contando mensagens antigas', `Vou ler ${plural(l.length, 'canal', 'canais')}, do mais novo ao mais antigo, até ${quando(limite, 'd')}, que é quando comecei a contar sozinho. Em servidor grande, isso leva horas. Se o bot reiniciar, ele continua de onde parou.\n\n**Tempo em call antigo não dá para recuperar:** o Discord não guarda isso. Mensagens dentro de tópicos antigos também ficam de fora.\n\nUse \`/estatisticas importar\` de novo para ver o andamento.`)] });
      } },
  ],
  async componente(i, ctx) {
    const [, acao, dono, a, b, c] = i.customId.split(':'); const v = i.values?.[0];
    if (acao === 'pv') { conta.privar(i.guildId, i.user.id, dono === 's'); if (dono === 's') conta.acertarVoz(i.guild); return i.update(telaPrivacidade(ctx, i)); }
    if (i.user.id !== dono) return i.reply({ content: 'Este menu é de quem usou o comando. Use `/ranking` ou `/stats` para abrir o seu.', flags: 64 });
    if (acao === 'zn') return i.update({ content: 'Nada foi apagado.', embeds: [], components: [] });
    if (acao === 'zs') { if (i.user.id !== i.guild.ownerId) return i.reply({ content: 'Só o dono do servidor pode usar isso.', flags: 64 }); conta.acertarVoz(i.guild); if (a === 'tudo') { conta.zerar(i.guildId); conta.acertarVoz(i.guild); } else conta.esquecer(i.guildId, a); await ctx.log(i.guild, 'Estatísticas apagadas', `${a === 'tudo' ? 'Todas' : `<@${a}>`}\n**Por:** <@${i.user.id}>`, 'aviso'); return i.update({ content: 'Pronto, apagado.', embeds: [], components: [] }); }
    ativo(ctx, i.guildId); await i.deferUpdate();
    if (acao === 'rt') return i.editReply(await rankingPronto(ctx, i, dono, v, b)); if (acao === 'rp') return i.editReply(await rankingPronto(ctx, i, dono, a, v)); if (acao === 'rg') return i.editReply(await rankingPronto(ctx, i, dono, a, b, Number(c)));
    if (acao === 'um') return i.editReply(await comImagem(ctx, i, await telaMembro(ctx, i, dono, a, v))); if (acao === 'ca') return i.editReply(await comImagem(ctx, i, await telaCanal(ctx, i, dono, a, v)));
    if (acao === 'sv') return i.editReply(await comImagem(ctx, i, await telaServidor(ctx, i, dono, v, b))); if (acao === 'sp') return i.editReply(await comImagem(ctx, i, await telaServidor(ctx, i, dono, a, v)));
  },
  eventos: {
    messageCreate: (ctx, m) => conta.mensagem(m),
    messageReactionAdd(ctx, r, u) { const g = r.message.guild; if (g && !u.bot && u.id !== ctx.client.user.id && !conta.ehPrivado(g.id, u.id)) conta.reacao(g, r.emoji); },
    voiceStateUpdate: (ctx, a, d) => conta.acertarVoz(d.guild),
    guildMemberAdd(ctx, m) { fora24.delete(`${m.guild.id}:${m.id}`); mudouMembro(ctx, m.guild, 'entrou'); if (!m.user.bot) chegou.add(m.guild.id); },
    guildMemberRemove: (ctx, m) => mudouMembro(ctx, m.guild, 'saiu'),
    guildCreate: (ctx, g) => iniciar(ctx, g), guildDelete(ctx, g) { conta.esquecerGuild(g.id); cheios.delete(g.id); convites.delete(g.id); },
    channelDelete(ctx, c) { ctx.db.run('DELETE FROM estatisticas_contadores WHERE canal = ?', c.id); conta.limparCache(); },
  },
  tarefas: [
    { cada: MIN, async fn(ctx) { for (const g of ctx.client.guilds.cache.values()) if (ctx.cfg(g.id, 'estatisticas').ativo && !desde(ctx, g.id)) iniciar(ctx, g); for (const g of ctx.client.guilds.cache.values()) conta.acertarVoz(g); conta.gravar(); for (const g of ctx.client.guilds.cache.values()) if (g.available) await publicar(ctx, g); } },
    { cada: 5 * MIN, async fn(ctx) { if (temPresencas(ctx)) conta.amostrarPresencas(); for (const id of [...chegou]) { chegou.delete(id); const g = ctx.client.guilds.cache.get(id); if (g?.available && ctx.cfg(id, 'estatisticas').ativo) await acertarConvites(ctx, g); } } },
    { cada: 10 * MIN, async fn(ctx) { for (const g of ctx.client.guilds.cache.values()) if (g.available) mudouMembro(ctx, g); await atualizarContadores(ctx); await atualizarPaineis(ctx); } },
    { cada: 15 * MIN, async fn(ctx) { for (const x of ctx.db.all('SELECT * FROM estatisticas_cargos')) { const g = ctx.client.guilds.cache.get(x.guild); if (!g?.available || !ctx.categoriaLigada(g.id, 'cargos') || ctx.ocupado(g.id) || ctx.fechado?.(g.id)) continue; const r = await aplicarRegra(ctx, g, x); if (r.erro) console.error(`[${g.name}] cargo por atividade ${x.id}: ${r.erro}`); } } },
    { cada: DIA / 2, fn(ctx) { for (const g of ctx.client.guilds.cache.values()) conta.compactar(g.id); } },
  ],
  aoInstalar: 'conta mensagens e tempo em call para o `/ranking` e o `/stats`. Guarda só números, e cada pessoa pode sair com `/privacidade`.',
  preparar(ctx) {
    ctx.painelRanking = async (guild, canal) => { const p = 'd7'; const r = await telaPainel(ctx, guild, p); const m = await canal.send({ embeds: [r.embed], files: r.files, allowedMentions: { parse: [] } }); ctx.db.run('INSERT INTO estatisticas_paineis VALUES (?, ?, ?, ?, ?)', m.id, guild.id, canal.id, p, ''); };
    // Para o /montar-servidor. Já existe alguma regra: não mexe.
    ctx.niveisProntos = async (i, estilo, completar = false) => { // completar: a vez anterior parou no meio, então só preenche o tipo que ficou sem regra
      const { guild } = i; const e = NIVEIS_PRONTOS[estilo]; if (!completar && ctx.db.get('SELECT 1 AS x FROM estatisticas_cargos WHERE guild = ?', guild.id)) return false;
      const grupos = ['msgs', 'voz'].filter((t) => !completar || !ctx.db.get('SELECT 1 AS x FROM estatisticas_cargos WHERE guild = ? AND json_extract(regra, \'$.nivel\') = ?', guild.id, t)).map((t) => [t, e[t].map((x) => ({ ...x, cargo: guild.roles.cache.find((c) => c.name.toLowerCase() === x.nome.toLowerCase()) }))]); const p = cargoRuim(ctx, i, grupos.flatMap(([, x]) => x), []); if (p) throw new Error(p);
      for (const [nivel, x] of grupos) { await criarNiveis(ctx, i, x, { nivel, dias: 0, acumular: false }); for (const q of x) ctx.insigniaPronta?.(guild.id, q.cargo.id, q.arte); } return true;
    };
    ctx.gravarContagem = () => conta.gravar(); ctx.sairDaContagem = (guild, uid) => { conta.privar(guild.id, uid, true); conta.acertarVoz(guild); };
    conta = criar(ctx); parando = false; importando = null; fora24.clear(); convites.clear(); chegou.clear(); cheios.clear();
    // Números de uma pessoa para o cartão do /perfil. null: desligado ou a pessoa pediu para sair.
    ctx.numerosDe = (guild, uid, dias = 14) => {
      if (!ctx.cfg(guild.id, 'estatisticas').ativo || conta.ehPrivado(guild.id, uid)) return null; const { dia: hoje } = conta.agoraEm(guild.id); const sempre = N.periodo('sempre', hoje); // o ranking já traz o total de cada um: não precisa somar de novo
      const em = (m) => { const l = conta.ranking(guild, sempre, m, 'usuario'); const k = l.findIndex((x) => x.id === uid); return { v: l[k]?.v ?? 0, pos: k + 1 }; }; const [a, b] = [em('msgs'), em('voz')]; const s = conta.serie(guild, { de: hoje - dias + 1, ate: hoje }, { usuario: uid });
      return { msgs: a.v, voz: b.v, posMsgs: a.pos, posVoz: b.pos, dias: s.msgs.map((m, k) => m + s.voz[k] * 30) }; // 1 hora em call pesa como 30 mensagens
    };
    ctx.ehContador = (id) => Boolean(ctx.db.get('SELECT 1 AS x FROM estatisticas_contadores WHERE canal = ?', id));
    ctx.bus.on('idsTrocados', ({ guild, mapa }) => {
      conta.gravar(); for (const [de, para] of mapa) { for (const t of ['dados', 'contadores', 'paineis']) ctx.db.run(`UPDATE OR IGNORE estatisticas_${t} SET canal = ? WHERE guild = ? AND canal = ?`, para, guild.id, de); for (const t of ['cargos', 'contadores']) ctx.db.run(`UPDATE estatisticas_${t} SET cargo = ? WHERE guild = ? AND cargo = ?`, para, guild.id, de); }
      const c = ctx.cfg(guild.id, 'estatisticas'); const t = (x) => mapa.get(x) ?? x; ctx.salvarCfg(guild.id, 'estatisticas', { canaisIgnorados: c.canaisIgnorados.map(t), cargosIgnorados: c.cargosIgnorados.map(t), canalPosts: t(c.canalPosts), canalCargos: t(c.canalCargos) }); conta.limparCache();
    });
  },
  async aoLigar(ctx) { for (const g of ctx.client.guilds.cache.values()) await iniciar(ctx, g); importar(ctx); },
  aoDesligar(ctx) { parando = true; for (const g of ctx.client.guilds.cache.values()) conta.acertarVoz(g); conta.gravar(); },
  VARS, tempo, contagem: () => conta,
};
const criar = N.criarContagem;
function telaPrivacidade(ctx, i) {
  const fora = conta.ehPrivado(i.guildId, i.user.id); const ligada = ctx.cfg(i.guildId, 'estatisticas').ativo; const dados = linha(...ctx.modulos.get('dados').botoes());
  if (!ligada) return { content: '', embeds: [ctx.embed('Sua privacidade', 'Este servidor não conta mensagens nem tempo em call.\n\nVocê pode baixar ou apagar o resto que guardo sobre você, como aniversário, perfil e triagem.')], components: [dados] };
  return { content: '', embeds: [ctx.embed('Sua privacidade', fora ? 'Você está **fora** das estatísticas deste servidor. Nada seu é contado nem aparece no ranking.' : 'Você **entra** nas estatísticas deste servidor.\n\n**O que guardo:** quantas mensagens você manda e quanto tempo fica em call, por dia e por canal. O texto das mensagens não entra aqui.\n\nSe sair, seus números são apagados e **não voltam**.\n\nOs outros botões baixam ou apagam tudo o que guardo sobre você aqui.')], components: [linha(fora ? botao('pv:n', 'Voltar a participar', ButtonStyle.Success) : botao('pv:s', 'Sair e apagar meus números')), dados] };
}
function mudouMembro(ctx, guild, coluna) {
  if (!ctx.cfg(guild.id, 'estatisticas').ativo) return; const { dia } = conta.agoraEm(guild.id);
  ctx.db.run(`INSERT INTO estatisticas_membros (guild, dia, total${coluna ? `, ${coluna}` : ''}) VALUES (?, ?, ?${coluna ? ', 1' : ''}) ON CONFLICT DO UPDATE SET total = excluded.total${coluna ? `, ${coluna} = ${coluna} + 1` : ''}`, guild.id, dia, guild.memberCount);
}
async function iniciar(ctx, guild) {
  if (!ctx.cfg(guild.id, 'estatisticas').ativo) return; ctx.db.run('INSERT OR IGNORE INTO estatisticas_inicio VALUES (?, ?)', guild.id, ctx.agora()); if (!guild.available) return;
  mudouMembro(ctx, guild); conta.acertarVoz(guild); const l = await lerConvites(guild); if (l && !convites.has(guild.id)) convites.set(guild.id, l);
}
