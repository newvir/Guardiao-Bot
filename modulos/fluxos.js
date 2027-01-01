// /automacao: "quando X acontecer, faça Y", montada por menus. O estado fica no banco, então o painel continua valendo depois de um reinício.
const { SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle: B, StringSelectMenuBuilder, ChannelSelectMenuBuilder, RoleSelectMenuBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, ChannelType: C, PermissionFlagsBits: P, escapeMarkdown } = require('discord.js');
const { MIN, HORA, DIA, cortar, quando, explicar } = require('../nucleo/util'); const { local } = require('../nucleo/contagem'); const { chave } = require('./automacao'); const { problemaLivre } = require('./cargos');

const linha = (...c) => new ActionRowBuilder().addComponents(...c); const semPing = { allowedMentions: { parse: [] } }; const botao = (id, rotulo, estilo = B.Secondary) => new ButtonBuilder().setCustomId(`fx:${id}`).setLabel(rotulo).setStyle(estilo);
const campo = (id, rotulo, { max, valor, dica, curto = true, obrigatorio = true }) => { const t = new TextInputBuilder().setCustomId(id).setLabel(rotulo).setStyle(curto ? TextInputStyle.Short : TextInputStyle.Paragraph).setMaxLength(max).setRequired(obrigatorio); if (valor) t.setValue(valor); if (dica) t.setPlaceholder(dica); return linha(t); };
const DE_TEXTO = [C.GuildText, C.GuildAnnouncement]; const DE_VOZ = [C.GuildVoice, C.GuildStageVoice]; const MAX = 30; const MAX_ACOES = 5; const POR_MINUTO = 30; const DMS_POR_MINUTO = 10;
const DIAS = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'];

// pede: o que falta perguntar. onde: tipos de canal que servem de filtro. pessoa/msg: o que as ações podem usar.
const GATILHOS = {
  entrar: { nome: 'Alguém entrar no servidor', pessoa: true }, sair: { nome: 'Alguém sair do servidor' },
  mensagem: { nome: 'Alguém mandar mensagem', pessoa: true, msg: true, pede: 'palavras', onde: DE_TEXTO }, reacao: { nome: 'Alguém reagir com um emoji', pessoa: true, pede: 'emoji', onde: DE_TEXTO },
  cargo_mais: { nome: 'Alguém ganhar um cargo', pessoa: true, pede: 'cargo' }, cargo_menos: { nome: 'Alguém perder um cargo', pessoa: true, pede: 'cargo' },
  call_entra: { nome: 'Alguém entrar em uma call', pessoa: true, onde: DE_VOZ }, call_sai: { nome: 'Alguém sair de uma call', pessoa: true, onde: DE_VOZ }, horario: { nome: 'Chegar um horário', pede: 'horario' },
};
const ACOES = {
  canal: { nome: 'Mandar mensagem em um canal', texto: true, canal: true }, dm: { nome: 'Mandar mensagem no privado da pessoa', texto: true, pessoa: true }, responder: { nome: 'Responder a mensagem', texto: true, msg: true },
  reagir: { nome: 'Reagir à mensagem', emoji: true, msg: true }, topico: { nome: 'Abrir um tópico na mensagem', texto: true, max: 90, msg: true }, apagar: { nome: 'Apagar a mensagem', msg: true },
  dar: { nome: 'Dar um cargo', cargo: true, pessoa: true }, tirar: { nome: 'Tirar um cargo', cargo: true, pessoa: true }, equipe: { nome: 'Avisar a equipe', texto: true },
};
const PRONTAS = {
  dm: { nome: 'Boas-vindas no privado', gatilho: 'entrar', acoes: [{ tipo: 'dm', texto: 'Oi, {nome}! Que bom ter você em **{servidor}**. Leia as regras e aproveite.' }] },
  votar: { nome: 'Votação automática', intervalo: 0, gatilho: 'mensagem', acoes: [{ tipo: 'reagir', emoji: '👍' }, { tipo: 'reagir', emoji: '👎' }], falta: 'Escolha o canal em que isso vale: vazio, vale para o servidor inteiro.' },
  cargo: { nome: 'Aviso de cargo novo', gatilho: 'cargo_mais', acoes: [{ tipo: 'canal', texto: '{pessoa} agora faz parte de um grupo novo por aqui!' }] },
  diaria: { nome: 'Mensagem todo dia', gatilho: 'horario', param: '12:00|0123456', acoes: [{ tipo: 'canal', texto: 'Bom dia, pessoal! Como vocês estão?' }] },
};

// ---- banco ----
const cache = new Map(); const abrir = (l) => l && { ...l, canais: JSON.parse(l.canais), acoes: JSON.parse(l.acoes) };
const ler = (ctx, gid, id) => abrir(ctx.db.get('SELECT * FROM fluxos WHERE id = ? AND guild = ?', Number(id) || 0, gid));
const todas = (ctx, gid) => ctx.db.all("SELECT * FROM fluxos WHERE guild = ? AND estado <> 'rascunho' ORDER BY id", gid).map(abrir);
const ligadas = (ctx, gid, gatilho) => { if (!cache.has(gid)) cache.set(gid, ctx.db.all("SELECT * FROM fluxos WHERE guild = ? AND estado = 'ligada' ORDER BY id", gid).map(abrir)); return cache.get(gid).filter((f) => f.gatilho === gatilho); };
function salvar(ctx, f, m) { Object.assign(f, m); ctx.db.run('UPDATE fluxos SET nome = ?, gatilho = ?, param = ?, canais = ?, cargo = ?, acoes = ?, intervalo = ?, estado = ? WHERE id = ?', f.nome, f.gatilho, f.param, JSON.stringify(f.canais), f.cargo, JSON.stringify(f.acoes), f.intervalo, f.estado, f.id); cache.delete(f.guild); return f; }
// A primeira coisa que falta em alguma ação: o painel pergunta uma de cada vez. Um menu não abre a janela direto, porque quem a fecha não consegue escolher a mesma opção de novo.
const falta = (f) => { for (const [k, a] of f.acoes.entries()) for (const q of ['texto', 'emoji', 'canal', 'cargo']) if (ACOES[a.tipo][q] && !a[q]) return { k, q }; return null; };

// ---- o que impede de funcionar ----
const posso = (canal, ...ps) => canal?.permissionsFor(canal.guild.members.me)?.has([P.ViewChannel, ...ps]);
function problemas(ctx, guild, f) {
  const g = GATILHOS[f.gatilho]; if (!g) return ['Escolha quando ela acontece.']; const l = [];
  if (g.pede && g.pede !== 'palavras' && !f.param) l.push({ emoji: 'Diga qual é o emoji.', cargo: 'Escolha qual é o cargo.', horario: 'Diga o horário.' }[g.pede]);
  if (g.pede === 'cargo' && f.param && !guild.roles.cache.has(f.param)) l.push('O cargo que eu observava não existe mais.'); if (f.canais.length && !f.canais.some((id) => guild.channels.cache.has(id))) l.push('O canal escolhido não existe mais.'); if (f.cargo && !guild.roles.cache.has(f.cargo)) l.push('O cargo exigido não existe mais.');
  if (!f.acoes.length) l.push('Escolha o que o bot faz.');
  f.acoes.forEach((a, k) => {
    const A = ACOES[a.tipo]; const n = `Ação ${k + 1}`; const canais = f.canais.map((id) => guild.channels.cache.get(id)).filter(Boolean);
    if ((A.pessoa && !g.pessoa) || (A.msg && !g.msg)) l.push(`${n} (${A.nome.toLowerCase()}) não combina com esse começo.`);
    if (A.texto && !a.texto) l.push(`${n}: escreva o texto.`); if (A.emoji && !a.emoji) l.push(`${n}: escolha o emoji.`);
    if (A.canal) { const c = guild.channels.cache.get(a.canal); if (!a.canal) l.push(`${n}: escolha o canal da mensagem.`); else if (!c) l.push(`${n}: o canal não existe mais.`); else if (!posso(c, P.SendMessages)) l.push(`${n}: não consigo escrever em ${c}.`); }
    if (A.cargo) { const r = guild.roles.cache.get(a.cargo); if (!a.cargo) l.push(`${n}: escolha o cargo.`); else if (!r) l.push(`${n}: o cargo não existe mais.`); else { const p = problemaLivre(ctx, guild, r); if (p) l.push(`${n}: ${p}.`); else if (!guild.members.me.permissions.has(P.ManageRoles)) l.push(`${n}: falta a permissão **Gerenciar cargos**.`); } }
    if (A.msg) { const p = { reagir: [P.AddReactions, 'Adicionar reações'], apagar: [P.ManageMessages, 'Gerenciar mensagens'], topico: [P.CreatePublicThreads, 'Criar tópicos públicos'], responder: [P.SendMessages, 'Enviar mensagens'] }[a.tipo]; const ruim = canais.find((c) => !posso(c, p[0])); if (ruim || (!canais.length && !guild.members.me.permissions.has(p[0]))) l.push(`${n}: falta a permissão **${p[1]}**${ruim ? ` em ${ruim}` : ''}.`); }
  });
  return l;
}

// ---- textos ----
const emTexto = (f, guild) => {
  const g = GATILHOS[f.gatilho]; if (!g) return 'ainda não escolhido'; const lugar = f.canais.length ? ` em ${f.canais.map((c) => `<#${c}>`).join(', ')}` : '';
  if (f.gatilho === 'mensagem') return `alguém mandar mensagem${f.param ? ` com ${f.param.split('\n').map((x) => `"${escapeMarkdown(x)}"`).join(' ou ')}` : ''}${lugar || ' em qualquer canal'}`; if (f.gatilho === 'reacao') return `alguém reagir com ${f.param ?? '…'}${lugar}`; if (g.pede === 'cargo') return `alguém ${f.gatilho === 'cargo_mais' ? 'ganhar' : 'perder'} ${f.param ? guild.roles.cache.get(f.param) ?? 'um cargo apagado' : 'um cargo'}`;
  if (f.gatilho === 'horario') { if (!f.param) return 'chegar um horário'; const [h, d] = f.param.split('|'); return `der ${h} ${d.length === 7 ? 'todo dia' : `de ${[...d].map((x) => DIAS[x]).join(', ')}`}`; } return `${g.nome.toLowerCase()}${lugar}`;
};
const acaoTexto = (a, guild) => { const A = ACOES[a.tipo]; const extra = A.canal ? ` ${a.canal ? `<#${a.canal}>` : '…'}` : A.cargo ? ` ${a.cargo ? guild.roles.cache.get(a.cargo) ?? 'apagado' : '…'}` : a.emoji ? ` ${a.emoji}` : ''; return `${{ canal: 'mandar em', dm: 'mandar no privado', responder: 'responder', reagir: 'reagir com', topico: 'abrir o tópico', apagar: 'apagar a mensagem', dar: 'dar', tirar: 'tirar', equipe: 'avisar a equipe' }[a.tipo]}${extra}${a.texto ? `: ${escapeMarkdown(cortar(a.texto.replace(/\s+/g, ' '), 120))}` : ''}`; };
const DE_TEMPO = [[0, 'Sem espera'], [MIN, '1 minuto'], [10 * MIN, '10 minutos'], [HORA, '1 hora'], [DIA, '1 dia']]; const tempoNome = (ms) => DE_TEMPO.find(([v]) => v === ms)?.[1].toLowerCase() ?? 'sem espera';

function painel(ctx, guild, f, aviso) {
  const g = GATILHOS[f.gatilho]; const p = problemas(ctx, guild, f); const vazio = falta(f); const linhas = []; const on = f.estado === 'ligada';
  const PEDE = { palavras: 'Escolher as palavras', emoji: 'Escolher o emoji', horario: 'Escolher o horário' }; const detalhe = ['texto', 'emoji'].includes(vazio?.q) ? botao(`escrever:${f.id}`, vazio.q === 'emoji' ? `Emoji da ação ${vazio.k + 1}` : `Texto da ação ${vazio.k + 1}`, B.Primary) : PEDE[g?.pede] ? botao(`param:${f.id}`, PEDE[g.pede], f.param ? B.Secondary : B.Primary) : null;
  linhas.push(linha(new StringSelectMenuBuilder().setCustomId(`fx:quando:${f.id}`).setPlaceholder('Quando acontecer…').addOptions(Object.entries(GATILHOS).map(([value, x]) => ({ value, label: x.nome, default: value === f.gatilho })))));
  if (vazio?.q === 'canal') linhas.push(linha(new ChannelSelectMenuBuilder().setCustomId(`fx:acanal:${f.id}`).setPlaceholder(`Ação ${vazio.k + 1}: em qual canal mandar?`).setChannelTypes(...DE_TEXTO)));
  else if (vazio?.q === 'cargo') linhas.push(linha(new RoleSelectMenuBuilder().setCustomId(`fx:acargo:${f.id}`).setPlaceholder(`Ação ${vazio.k + 1}: qual cargo?`)));
  else {
    if (g?.onde) { const s = new ChannelSelectMenuBuilder().setCustomId(`fx:onde:${f.id}`).setPlaceholder('Só nestes canais (vazio: todos)').setChannelTypes(...g.onde).setMinValues(0).setMaxValues(10); const vivos = f.canais.filter((c) => guild.channels.cache.has(c)); if (vivos.length) s.setDefaultChannels(...vivos); linhas.push(linha(s)); }
    if (g?.pede === 'cargo') { const s = new RoleSelectMenuBuilder().setCustomId(`fx:pcargo:${f.id}`).setPlaceholder('Qual cargo devo observar?'); if (guild.roles.cache.has(f.param)) s.setDefaultRoles(f.param); linhas.push(linha(s)); } else if (g?.pessoa && f.gatilho !== 'entrar') { const s = new RoleSelectMenuBuilder().setCustomId(`fx:quem:${f.id}`).setPlaceholder('Só para quem tem este cargo (opcional)').setMinValues(0).setMaxValues(1); if (guild.roles.cache.has(f.cargo)) s.setDefaultRoles(f.cargo); linhas.push(linha(s)); }
  }
  if (g && !vazio && f.acoes.length < MAX_ACOES) linhas.push(linha(new StringSelectMenuBuilder().setCustomId(`fx:faca:${f.id}`).setPlaceholder(f.acoes.length ? 'Fazer mais uma coisa…' : 'O que o bot faz?').addOptions(Object.entries(ACOES).filter(([, x]) => (!x.pessoa || g.pessoa) && (!x.msg || g.msg)).map(([value, x]) => ({ value, label: x.nome })))));
  linhas.push(linha(botao(`liga:${f.id}`, on ? 'Pausar' : 'Ligar', on ? B.Secondary : B.Success).setDisabled(!on && p.length > 0), ...(detalhe ? [detalhe] : []), botao(`menos:${f.id}`, 'Tirar última ação').setDisabled(!f.acoes.length), botao(`ajuste:${f.id}`, 'Nome e espera'), botao(`apagar:${f.id}`, 'Apagar', B.Danger)));
  const t = [aviso, `**Situação:** ${on ? '✅ ligada' : f.estado === 'rascunho' ? 'rascunho, ainda não funciona' : '⏸️ pausada'}`, `**Quando** ${emTexto(f, guild)}${f.cargo ? `, e a pessoa tiver ${guild.roles.cache.get(f.cargo) ?? 'um cargo apagado'}` : ''}`, `**O bot vai:**\n${f.acoes.map((a, n) => `${n + 1}. ${acaoTexto(a, guild)}`).join('\n') || '…'}`, g?.pessoa ? `**Espera para repetir com a mesma pessoa:** ${tempoNome(f.intervalo)}` : null, p.length ? (f.estado === 'rascunho' ? `**Falta:**\n${p.map((x) => `• ${x}`).join('\n')}` : p.map((x) => `⚠️ ${x}`).join('\n')) : null, '-# Nos textos: {pessoa} marca, {nome} só escreve, {servidor} e {canal}.'].filter(Boolean).join('\n\n');
  return { content: '', ...semPing, embeds: [ctx.embed(`Automação nº ${f.id} · ${f.nome}`, t, p.length ? 'aviso' : on ? 'ok' : 'info')], components: linhas };
}

// ---- execução ----
const vistos = new Map(); const ritmo = new Map(); const meus = new Map(); const avisados = new Map();
const podar = (m, n) => { while (m.size > n) m.delete(m.keys().next().value); };
function passar(ctx, k, max) { const t = ctx.agora(); const r = ritmo.get(k); if (!r || t - r.t >= MIN) { ritmo.delete(k); ritmo.set(k, { t, n: 1 }); podar(ritmo, 2000); return true; } return ++r.n <= max; }
const limpo = (s) => String(s).replace(/([\\*_~`|>#[\]()<@])/g, '\\$1'); const preencher = (texto, d) => cortar(texto.replace(/\{(pessoa|nome|servidor|canal)\}/g, (_, x) => ({ pessoa: d.user ? `<@${d.user.id}>` : 'alguém', nome: d.user ? limpo(d.membro?.displayName ?? d.user.displayName ?? d.user.username) : 'alguém', servidor: limpo(d.guild.name), canal: d.canal ? `<#${d.canal.id}>` : 'aqui' })[x]), 2000);
// Um cargo que a própria automação deu ou tirou não dispara outra: senão duas regras opostas rodariam para sempre.
const anotar = (d, r) => { meus.set(`${d.guild.id}:${d.user.id}:${r}`, Date.now() + 30_000); podar(meus, 2000); }; const fuiEu = (g, u, r) => (meus.get(`${g}:${u}:${r}`) ?? 0) > Date.now();
const FAZER = {
  canal: (ctx, a, d) => d.guild.channels.cache.get(a.canal)?.send({ content: preencher(a.texto, d), allowedMentions: { users: d.user ? [d.user.id] : [] } }),
  dm: async (ctx, a, d, f) => { if (passar(ctx, `dm:${f.id}`, DMS_POR_MINUTO)) await ctx.dm(d.user, d.guild, { content: preencher(a.texto, d), ...semPing }); }, // quem fechou o privado não é defeito
  responder: (ctx, a, d) => d.msg.reply({ content: preencher(a.texto, d), allowedMentions: { users: [d.user.id], repliedUser: true }, failIfNotExists: false }), reagir: (ctx, a, d) => d.msg.react(a.emoji),
  topico: (ctx, a, d) => (d.msg.hasThread || d.msg.channel.isThread() ? null : d.msg.startThread({ name: cortar(preencher(a.texto, { ...d, user: null }), 100), autoArchiveDuration: 1440 })), apagar: (ctx, a, d) => (ctx.ehStaff(d.membro) ? null : d.msg.delete()),
  dar: (ctx, a, d) => mudarCargo(ctx, a, d, true), tirar: (ctx, a, d) => mudarCargo(ctx, a, d, false), equipe: (ctx, a, d) => ctx.alertar(d.guild, 'Aviso de automação', preencher(a.texto, d), 'info'),
};
async function mudarCargo(ctx, a, d, dar) {
  const r = d.guild.roles.cache.get(a.cargo); if (!r) throw new Error('o cargo não existe mais'); const p = problemaLivre(ctx, d.guild, r); if (p) throw new Error(p); if (d.membro.roles.cache.has(r.id) === dar) return;
  anotar(d, r.id); await d.membro.roles[dar ? 'add' : 'remove'](r, 'Automação');
}
async function rodar(ctx, f, d) {
  const { guild, user } = d; const { id: gid } = guild; if (ctx.fechado?.(gid) || ctx.panico?.ativo(gid)) return; if (user && (user.bot || (d.membro && ctx.emQuarentena(gid, user.id)))) return; if (f.cargo && !d.membro?.roles.cache.has(f.cargo)) return;
  if (user && f.intervalo) { const k = `${f.id}:${user.id}`; const t = ctx.agora(); if ((vistos.get(k) ?? 0) > t) return; vistos.delete(k); vistos.set(k, t + f.intervalo); podar(vistos, 20_000); }
  if (!passar(ctx, f.id, POR_MINUTO)) return; // num raid, melhor pular do que travar o bot
  const erros = [];
  for (const a of [...f.acoes].sort((x, y) => (x.tipo === 'apagar') - (y.tipo === 'apagar'))) { try { await FAZER[a.tipo](ctx, a, d, f); } catch (e) { if (![10008, 10007, 50035, 90001].includes(e.code)) erros.push(`${ACOES[a.tipo].nome}: ${explicar(e)}`); } } // 100xx: a mensagem ou a pessoa já saiu; 90001: a pessoa bloqueou o bot
  ctx.db.run('UPDATE fluxos SET vezes = vezes + 1, ultima = ? WHERE id = ?', ctx.agora(), f.id);
  if (erros.length && (avisados.get(f.id) ?? 0) < ctx.agora()) { avisados.set(f.id, ctx.agora() + 6 * HORA); await ctx.alertar(guild, 'Uma automação não funcionou inteira', `**Nº ${f.id} · ${escapeMarkdown(f.nome)}**\n${erros.map((x) => `• ${x}`).join('\n')}\n\nVeja em \`/automacao editar numero:${f.id}\`.`); }
}
const disparar = async (ctx, gid, gatilho, serve, dados) => { for (const f of ligadas(ctx, gid, gatilho)) if (serve(f)) await rodar(ctx, f, dados); };
const noCanal = (f, c) => !f.canais.length || f.canais.includes(c.id) || (c.isThread?.() && f.canais.includes(c.parentId));
const temPalavra = (f, texto) => { if (!f.param) return true; const t = ` ${chave(texto)} `; return f.param.split('\n').some((x) => t.includes(` ${chave(x)} `)); };
const mesmoEmoji = (a, e) => { const id = /:(\d{16,20})>$/.exec(a ?? '')?.[1]; const n = (s) => String(s).replace(/\ufe0f/g, ''); return id ? id === e.id : !e.id && n(a) === n(e.name); };

// O Discord só conta o cargo que mudou se o bot já conhecia a pessoa: depois de um reinício, ele não conhece quem está quieto.
const tentei = new Map();
async function conhecer(ctx, guild) { if (!guild?.available || !['cargo_mais', 'cargo_menos'].some((x) => ligadas(ctx, guild.id, x).length) || guild.members.cache.size >= guild.memberCount || (tentei.get(guild.id) ?? 0) > ctx.agora()) return; tentei.set(guild.id, ctx.agora() + HORA); await guild.members.fetch().catch((e) => console.error(`[${guild.name}] automação: não li os membros: ${e.message}`)); }
async function relogio(ctx) {
  for (const g of ctx.client.guilds.cache.values()) await conhecer(ctx, g);
  for (const l of ctx.db.all("SELECT * FROM fluxos WHERE estado = 'ligada' AND gatilho = 'horario'")) {
    const f = abrir(l); const guild = ctx.client.guilds.cache.get(f.guild); if (!guild?.available || !f.param) continue; const { fuso } = ctx.cfg(f.guild, 'estatisticas'); const t = ctx.agora(); const [h, dias] = f.param.split('|'); const [hh, mm] = h.split(':').map(Number);
    const agora = local(fuso, t); const passou = (agora.hora - hh) * 60 + Math.floor((t % HORA) / MIN) - mm; if (passou < 0 || passou > 10 || !dias.includes(String((agora.dia + 3) % 7))) continue; // até 10 minutos depois: um reinício na hora certa não perde o dia
    if (ctx.db.run('UPDATE fluxos SET dia = ? WHERE id = ? AND COALESCE(dia, -1) <> ?', agora.dia, f.id, agora.dia).changes) await rodar(ctx, f, { guild });
  }
  ctx.db.run("DELETE FROM fluxos WHERE estado = 'rascunho' AND em < ?", ctx.agora() - DIA);
}

// ---- telas ----
const lerHorario = (txt, dias) => {
  const m = /^(\d{1,2})(?:[:h](\d{2})?)?$/.exec(txt.trim().toLowerCase()); if (!m || +m[1] > 23 || +(m[2] ?? 0) > 59) throw new Error('Não entendi o horário. Use, por exemplo, `18:30`.'); const t = dias.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g, '').trim(); const curtos = ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'];
  const l = !t || /^tod/.test(t) ? [0, 1, 2, 3, 4, 5, 6] : t.split(/[\s,;]+|\be\b/).filter(Boolean).map((x) => curtos.findIndex((c) => x.startsWith(c))); if (!l.length || l.includes(-1)) throw new Error('Não entendi os dias. Use, por exemplo, `todos` ou `seg, qua, sex`.'); return `${m[1].padStart(2, '0')}:${(m[2] ?? '0').padStart(2, '0')}|${[...new Set(l)].sort().join('')}`;
};
const pergunta = (f, pede) => { const m = new ModalBuilder().setCustomId(`fx:p${pede}:${f.id}`); if (pede === 'palavras') return m.setTitle('Quais mensagens?').addComponents(campo('v', 'Palavras ou frases, uma por linha', { max: 500, curto: false, obrigatorio: false, valor: f.param, dica: 'Vazio: qualquer mensagem' })); if (pede === 'emoji') return m.setTitle('Qual emoji?').addComponents(campo('v', 'Cole o emoji', { max: 80, valor: f.param })); const [h, d] = (f.param ?? '|').split('|'); return m.setTitle('Que horas?').addComponents(campo('v', 'Horário', { max: 5, valor: h, dica: '18:30' }), campo('dias', 'Dias', { max: 60, obrigatorio: false, valor: d && d.length < 7 ? [...d].map((x) => DIAS[x].slice(0, 3)).join(', ') : 'todos', dica: 'todos, ou: seg, qua, sex' })); };
const lerEmoji = (guild, t) => { const v = t.trim(); const m = /^<a?:\w+:(\d{16,20})>$/.exec(v); if (m) { if (!guild.client.emojis.cache.has(m[1])) throw new Error('Não tenho acesso a esse emoji. Use um deste servidor.'); return v; } if (!/^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[0-9#*]\ufe0f?\u20e3)[\p{Emoji}\u200d\ufe0f\u20e3]*$/u.test(v)) throw new Error('Cole só um emoji, como 👍.'); return v; };
async function componente(i, ctx) {
  const [, acao, id, extra] = i.customId.split(':'); if (!i.memberPermissions.has(P.Administrator)) return i.reply({ content: 'Só administradores mexem nas automações.', flags: 64 });
  const f = ler(ctx, i.guildId, id); if (!f) return i.reply({ content: 'Essa automação não existe mais.', flags: 64 }); const { guild } = i;
  if (acao === 'param') return i.showModal(pergunta(f, GATILHOS[f.gatilho].pede));
  if (acao === 'ajuste') return i.showModal(new ModalBuilder().setCustomId(`fx:ajustou:${f.id}`).setTitle('Nome e espera').addComponents(campo('nome', 'Nome', { max: 60, valor: f.nome }), campo('min', 'Minutos para repetir com a mesma pessoa', { max: 4, valor: String(f.intervalo / MIN), dica: '0, 1, 10, 60 ou 1440' })));
  if (acao === 'escrever') { const x = falta(f); if (!x || !['texto', 'emoji'].includes(x.q)) return i.update(painel(ctx, guild, f)); const { tipo } = f.acoes[x.k]; const A = ACOES[tipo]; return i.showModal(new ModalBuilder().setCustomId(`fx:escreveu:${f.id}:${x.k}`).setTitle(cortar(A.nome, 45)).addComponents(A.emoji ? campo('v', 'Cole o emoji', { max: 80 }) : campo('v', tipo === 'topico' ? 'Nome do tópico' : 'O que escrever?', { max: A.max ?? 1500, curto: Boolean(A.max), dica: 'Pode usar {pessoa}, {nome}, {servidor} e {canal}' }))); }
  await i.deferUpdate(); const v = i.isModalSubmit() ? i.fields.getTextInputValue(acao === 'ajustou' ? 'nome' : 'v').trim() : null; let aviso = null;
  try {
    if (acao === 'ppalavras') { const l = v.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 15); if (l.some((x) => chave(x).length < 2)) throw new Error('Cada palavra precisa de pelo menos 2 letras ou números.'); salvar(ctx, f, { param: l.join('\n') || null }); }
    else if (acao === 'pemoji') salvar(ctx, f, { param: lerEmoji(guild, v) }); else if (acao === 'phorario') { salvar(ctx, f, { param: lerHorario(v, i.fields.getTextInputValue('dias')) }); ctx.db.run('UPDATE fluxos SET dia = NULL WHERE id = ?', f.id); }
    else if (acao === 'pcargo') salvar(ctx, f, { param: i.values[0] }); else if (acao === 'onde') salvar(ctx, f, { canais: [...i.values] }); else if (acao === 'quem') salvar(ctx, f, { cargo: i.values[0] ?? null });
    else if (acao === 'quando') { const novo = i.values[0]; if (novo !== f.gatilho) salvar(ctx, f, { gatilho: novo, param: null, canais: [], cargo: null }); }
    else if (acao === 'faca') { if (f.acoes.length >= MAX_ACOES) throw new Error(`O limite é de ${MAX_ACOES} ações.`); salvar(ctx, f, { acoes: [...f.acoes, { tipo: i.values[0] }] }); }
    else if (acao === 'escreveu') { const a = f.acoes[extra]; if (!a) throw new Error('Essa ação não existe mais.'); if (!v) throw new Error('Escreva o texto.'); const l = [...f.acoes]; l[extra] = { ...a, ...(ACOES[a.tipo].emoji ? { emoji: lerEmoji(guild, v) } : { texto: v }) }; salvar(ctx, f, { acoes: l }); }
    else if (acao === 'acanal' || acao === 'acargo') { const x = falta(f); const q = acao === 'acanal' ? 'canal' : 'cargo'; if (x?.q === q) { const { k } = x; const l = [...f.acoes]; if (q === 'cargo') { const p = problemaLivre(ctx, guild, guild.roles.cache.get(i.values[0]), i.member); if (p) throw new Error(`Não posso usar esse cargo: ${p}.`); } l[k] = { ...l[k], [q]: i.values[0] }; salvar(ctx, f, { acoes: l }); } }
    else if (acao === 'menos') salvar(ctx, f, { acoes: f.acoes.slice(0, -1) });
    else if (acao === 'ajustou') { const n = Number(i.fields.getTextInputValue('min')); const ms = n * MIN; if (!DE_TEMPO.some(([x]) => x === ms)) throw new Error('Use 0, 1, 10, 60 ou 1440 minutos.'); salvar(ctx, f, { nome: v || f.nome, intervalo: ms }); }
    else if (acao === 'liga') { const on = f.estado === 'ligada'; const p = problemas(ctx, guild, f); if (!on && p.length) throw new Error(p[0]); salvar(ctx, f, { estado: on ? 'pausada' : 'ligada' }); avisados.delete(f.id); await conhecer(ctx, guild); await ctx.log(guild, on ? 'Automação pausada' : 'Automação ligada', `**Nº ${f.id}:** ${escapeMarkdown(f.nome)}\n**Quando** ${emTexto(f, guild)}\n${f.acoes.map((a) => `• ${acaoTexto(a, guild)}`).join('\n')}\n**Por:** <@${i.user.id}>`); }
    else if (acao === 'apagar') return await i.editReply({ content: `Apagar a automação **${escapeMarkdown(f.nome)}**?`, embeds: [], components: [linha(botao(`apagou:${f.id}`, 'Apagar', B.Danger), botao(`volta:${f.id}`, 'Voltar'))] });
    else if (acao === 'apagou') { ctx.db.run('DELETE FROM fluxos WHERE id = ?', f.id); cache.delete(guild.id); if (f.estado !== 'rascunho') await ctx.log(guild, 'Automação apagada', `**Nº ${f.id}:** ${escapeMarkdown(f.nome)}\n**Por:** <@${i.user.id}>`); return await i.editReply({ content: '✅ Automação apagada.', embeds: [], components: [] }); }
  } catch (e) { if (e.code) throw e; aviso = `⚠️ ${e.message}`; }
  if (f.estado === 'ligada' && problemas(ctx, guild, f).length) { salvar(ctx, f, { estado: 'pausada' }); aviso ??= '⏸️ Pausei a automação até você terminar.'; }
  return i.editReply(painel(ctx, guild, f, aviso));
}
async function comando(i, ctx) {
  const sub = i.options.getSubcommand(); const { guild } = i;
  if (sub === 'lista') { const l = todas(ctx, guild.id); return i.editReply({ ...semPing, embeds: [ctx.embed('Automações', cortar(l.map((f) => { const p = problemas(ctx, guild, f); return `${f.estado === 'ligada' ? (p.length ? '⚠️' : '✅') : '⏸️'} **${f.id}.** ${escapeMarkdown(f.nome)}\n↳ Quando ${emTexto(f, guild)}\n-# ${f.vezes ? `rodou ${f.vezes}x, a última ${quando(f.ultima, 'R')}` : 'ainda não rodou'}${p.length ? ` · ${p[0]}` : ''}`; }).join('\n'), 3900) || 'Nenhuma ainda. Crie com `/automacao criar`.')] }); }
  if (sub === 'editar') { const f = ler(ctx, guild.id, i.options.getInteger('numero')); if (!f) throw new Error('Não achei esse número. Veja em `/automacao lista`.'); return i.editReply(painel(ctx, guild, f)); }
  if (ctx.db.get('SELECT COUNT(*) AS n FROM fluxos WHERE guild = ?', guild.id).n >= MAX) throw new Error(`O limite é de ${MAX} automações. Apague alguma antes.`); const m = PRONTAS[i.options.getString('pronta')]; const nome = i.options.getString('nome')?.trim() || m?.nome || 'Nova automação';
  const id = Number(ctx.db.run("INSERT INTO fluxos (guild, nome, gatilho, param, canais, acoes, intervalo, estado, autor, em, vezes) VALUES (?, ?, ?, ?, '[]', ?, ?, 'rascunho', ?, ?, 0)", guild.id, nome, m?.gatilho ?? null, m?.param ?? null, JSON.stringify(m?.acoes ?? []), m?.intervalo ?? MIN, i.user.id, ctx.agora()).lastInsertRowid);
  return i.editReply(painel(ctx, guild, ler(ctx, guild.id, id), m?.falta ? `💡 ${m.falta}` : m ? null : 'Comece pelo primeiro menu: quando isso deve acontecer?'));
}

const oNumero = (o) => o.setName('numero').setDescription('Número que aparece na lista').setRequired(true).setMinValue(1);
module.exports = {
  nome: 'fluxos', titulo: 'Automações', prefixo: 'fx', descricao: 'Quando algo acontecer, o bot faz o que você escolheu.', padrao: {}, campos: [],
  esquema: 'CREATE TABLE IF NOT EXISTS fluxos (id INTEGER PRIMARY KEY AUTOINCREMENT, guild TEXT, nome TEXT, gatilho TEXT, param TEXT, canais TEXT, cargo TEXT, acoes TEXT, intervalo INTEGER, estado TEXT, autor TEXT, em INTEGER, vezes INTEGER, ultima INTEGER, dia INTEGER);',
  comandos: [{ dados: new SlashCommandBuilder().setName('automacao').setDescription('Monta regras: quando algo acontecer, o bot faz o que você escolher').addSubcommand((s) => s.setName('criar').setDescription('Abre o painel para montar uma automação').addStringOption((o) => o.setName('pronta').setDescription('Começar de um exemplo, para só ajustar').addChoices(...Object.entries(PRONTAS).map(([value, x]) => ({ value, name: x.nome })))).addStringOption((o) => o.setName('nome').setDescription('Para você reconhecer na lista').setMaxLength(60)))
    .addSubcommand((s) => s.setName('lista').setDescription('Mostra as automações e se estão funcionando')).addSubcommand((s) => s.setName('editar').setDescription('Muda, pausa, liga ou apaga uma automação').addIntegerOption(oNumero)), permissao: 'admin', executar: comando }],
  componente,
  eventos: {
    messageCreate: (ctx, m) => (!m.guild || m.system || m.author.bot || m.webhookId ? undefined : disparar(ctx, m.guild.id, 'mensagem', (f) => noCanal(f, m.channel) && temPalavra(f, m.content), { guild: m.guild, user: m.author, membro: m.member, canal: m.channel, msg: m })),
    async messageReactionAdd(ctx, r, u) { const g = r.message.guild ?? ctx.client.guilds.cache.get(r.message.guildId); if (!g || u.bot || !ligadas(ctx, g.id, 'reacao').length) return; const canal = r.message.channel; if (!ligadas(ctx, g.id, 'reacao').some((f) => mesmoEmoji(f.param, r.emoji) && noCanal(f, canal))) return; const membro = await ctx.buscarMembro(g, u.id); if (membro) await disparar(ctx, g.id, 'reacao', (f) => mesmoEmoji(f.param, r.emoji) && noCanal(f, canal), { guild: g, user: membro.user, membro, canal }); },
    guildMemberAdd: (ctx, m) => disparar(ctx, m.guild.id, 'entrar', () => true, { guild: m.guild, user: m.user, membro: m }), guildMemberRemove: (ctx, m) => disparar(ctx, m.guild.id, 'sair', () => true, { guild: m.guild, user: m.user }),
    async guildMemberUpdate(ctx, a, d) {
      if (a.partial) return; // sem o antes, tudo pareceria novo
      for (const [gat, x, y] of [['cargo_mais', d, a], ['cargo_menos', a, d]]) for (const f of ligadas(ctx, d.guild.id, gat)) if (x.roles.cache.has(f.param) && !y.roles.cache.has(f.param) && !fuiEu(d.guild.id, d.id, f.param)) await rodar(ctx, f, { guild: d.guild, user: d.user, membro: d });
    },
    async voiceStateUpdate(ctx, a, d) { if (a.channelId === d.channelId) return; const membro = d.member ?? a.member; if (!membro) return; const base = { guild: d.guild, user: membro.user, membro }; if (a.channel) await disparar(ctx, d.guild.id, 'call_sai', (f) => noCanal(f, a.channel), { ...base, canal: a.channel }); if (d.channel) await disparar(ctx, d.guild.id, 'call_entra', (f) => noCanal(f, d.channel), { ...base, canal: d.channel }); },
    guildDelete(ctx, g) { cache.delete(g.id); },
  },
  aoLigar: async (ctx) => { for (const g of ctx.client.guilds.cache.values()) await conhecer(ctx, g); },
  tarefas: [{ cada: MIN, fn: relogio }],
  preparar(ctx) {
    for (const m of [cache, vistos, ritmo, meus, avisados, tentei]) m.clear();
    ctx.bus.on('idsTrocados', ({ guild, mapa }) => { const t = (x) => mapa.get(x) ?? x; for (const l of ctx.db.all('SELECT * FROM fluxos WHERE guild = ?', guild.id)) { const f = abrir(l); salvar(ctx, f, { param: t(f.param), cargo: t(f.cargo), canais: f.canais.map(t), acoes: f.acoes.map((a) => ({ ...a, ...(a.canal ? { canal: t(a.canal) } : {}), ...(a.cargo ? { cargo: t(a.cargo) } : {}) })) }); } });
  },
  _teste: { lerHorario, mesmoEmoji, GATILHOS, ACOES },
};
