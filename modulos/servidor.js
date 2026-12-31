// Modelos de servidor, canais arquivados, servidor em manutenção e cópia de cargos entre pessoas.
const { randomBytes } = require('node:crypto');
const {
  SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, ChannelSelectMenuBuilder,
  ModalBuilder, TextInputBuilder, TextInputStyle, ChannelType: C, OverwriteType, PermissionFlagsBits: P,
} = require('discord.js');
const { MIN, HORA, DIA, cortar, lerDuracao, textoDuracao, quando } = require('../nucleo/util');

const linha = (...c) => new ActionRowBuilder().addComponents(...c);
const botao = (id, rotulo, estilo = ButtonStyle.Secondary, off = false) => new ButtonBuilder().setCustomId(`sv:${id}`).setLabel(rotulo).setStyle(estilo).setDisabled(off);
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const VOZ = [C.GuildVoice, C.GuildStageVoice];

// ---------- modelos ----------
// Mesmo formato do "Criar em lote". {avisar} vira "Moderador" com equipe ou "ninguém" sem ela (administradores sempre escrevem).
const MODELOS = {
  simples: { nome: 'Simples', para: 'O básico: avisos, conversa, mídias e voz', texto: `[Informações]\n# avisos | escrever: {avisar}\n[Conversa]\n# geral\n# mídias | tópico: Fotos, vídeos e links\n# comandos | tópico: Use os comandos dos bots aqui\n[Voz]\n🔊 Sala de voz` },
  amigos: { nome: 'Amigos', para: 'Grupo pequeno para conversar, combinar rolês e jogar', texto: `[Conversa]\n# geral\n# fotos-e-vídeos\n# memes\n# músicas\n# comandos | tópico: Use os comandos dos bots aqui\n[Combinados]\n# rolês | tópico: Combine data, lugar e quem vai\n# aniversários\n# recomendações | tópico: Filmes, séries, livros e lugares\n[Voz]\n🔊 Sala principal\n🔊 Jogando\n🔊 Assistindo juntos` },
  jogos: { nome: 'Jogos', para: 'Time, clã ou comunidade de jogos', texto: `@ Jogador #3498db | separado\n[Informações]\n# regras | escrever: {avisar}\n# avisos | escrever: {avisar}\n# eventos | escrever: {avisar}\n[Comunidade]\n# geral\n# clipes-e-prints\n# memes\n# comandos | tópico: Use os comandos dos bots aqui\n[Jogos]\n# procurando-time | lento: 30s | tópico: Diga o jogo, o horário e quantas vagas\n# dicas-e-builds\n# novidades\n[Voz]\n🔊 Lobby\n🔊 Dupla | limite: 2\n🔊 Squad 1 | limite: 4\n🔊 Squad 2 | limite: 4\n🔊 Time | limite: 5` },
  estudos: { nome: 'Estudos', para: 'Turma, grupo de estudo ou concurso', texto: `@ Estudante #57f287 | separado\n[Informações]\n# avisos | escrever: {avisar}\n# calendário | escrever: {avisar} | tópico: Provas, entregas e encontros\n[Estudos]\n# dúvidas\n# materiais | tópico: Resumos, livros e links\n# exercícios\n# metas-do-dia\n[Matérias]\n# exatas\n# humanas\n# linguagens\n# ciências\n[Intervalo]\n# geral\n# mídias\n# comandos | tópico: Use os comandos dos bots aqui\n[Voz]\n🔊 Foco em silêncio\n🔊 Estudo em grupo\n🔊 Tirar dúvidas | limite: 5\n🔊 Intervalo` },
  comunidade: { nome: 'Comunidade', para: 'Servidor aberto com muita gente', texto: `@ Membro #3498db | separado\n[Comece aqui]\n# boas-vindas | escrever: {avisar}\n# regras | escrever: {avisar}\n# avisos | escrever: {avisar}\n# perguntas-frequentes | escrever: {avisar}\n[Conversa]\n# apresentações | lento: 1min\n# geral\n# mídias\n# memes\n# comandos | tópico: Use os comandos dos bots aqui\n[Participe]\n# sugestões | lento: 1min\n# eventos | escrever: {avisar}\n# divulgação | lento: 10min\n[Ajuda]\n# suporte\n[Voz]\n🔊 Geral\n🔊 Música\n🔊 Grupo pequeno | limite: 5\n🔊 Ausente` },
  criador: { nome: 'Criador de conteúdo', para: 'Canal de vídeos, lives ou artista', texto: `@ Apoiador #f1c40f | separado\n@ Seguidor #9b59b6 | separado\n[Informações]\n# regras | escrever: {avisar}\n# avisos | escrever: {avisar}\n# lives-e-vídeos | escrever: {avisar}\n# redes-sociais | escrever: {avisar}\n[Comunidade]\n# geral\n# clipes\n# fan-arts\n# comandos | tópico: Use os comandos dos bots aqui\n# ideias-de-conteúdo | lento: 1min\n[Apoiadores] | ver: Apoiador\n# conversa-exclusiva\n# bastidores\n🔊 Sala dos apoiadores\n[Voz]\n🔊 Conversa\n🔊 Jogando com o público | limite: 10` },
};
const EQUIPE = '\n[Equipe] | ver: Moderador\n# equipe-conversa\n# equipe-tarefas\n🔊 Reunião da equipe';
const textoModelo = (id, equipe) => `${equipe ? '@ Moderador #e67e22 | separado\n' : ''}${MODELOS[id].texto.replaceAll('{avisar}', equipe ? 'Moderador' : 'ninguém')}${equipe ? EQUIPE : ''}`;
const PODER_MODERADOR = P.KickMembers | P.ModerateMembers | P.ManageMessages;
const ATUAL = { manter: 'Manter o que existe', arquivar: 'Arquivar o que existe', apagar: 'Apagar o que existe' };
const contar = (t) => { const l = t.split('\n'); return { cargos: l.filter((x) => x[0] === '@').length, canais: l.filter((x) => /^[#🔊]/u.test(x)).length, categorias: l.filter((x) => x[0] === '[').length }; };
const mostrarModelo = (t) => t.split('\n').map((x) => {
  const [cab, ...op] = x.split('|').map((y) => y.trim()); const so = op.find((o) => o.startsWith('ver:')); const esc = op.find((o) => o.startsWith('escrever:')); const lim = op.find((o) => o.startsWith('limite:'));
  const extra = [so && `só ${so.slice(4).trim()}`, esc && `só ${esc.includes('ninguém') ? 'administradores escrevem' : `${esc.slice(9).trim()} escreve`}`, lim && `até ${lim.slice(7).trim()}`].filter(Boolean).join(', ');
  if (cab[0] === '@') return `Cargo: ${cab.slice(1).replace(/#\w+$/, '').trim()}`;
  return cab[0] === '[' ? `**${cab.slice(1, -1)}**${extra ? ` (${extra})` : ''}` : `⠀⠀${cab[0] === '#' ? cab.replace('# ', '#') : `${cab.replace(/^🔊\s*/u, '')} (voz)`}${extra ? ` · ${extra}` : ''}`;
}).join('\n');

const sessoes = new Map();
const nova = (dados) => { const id = randomBytes(5).toString('hex'); sessoes.set(id, dados); setTimeout(() => sessoes.delete(id), 15 * MIN).unref(); return id; };

// O que continua existindo mesmo ao começar do zero: o que o bot e o Discord precisam.
function preservados(ctx, guild) {
  const g = ctx.cfg(guild.id, 'geral'); const v = ctx.verif(guild.id); const s = new Set([guild.rulesChannelId, guild.publicUpdatesChannelId, guild.safetyAlertsChannelId, g.canalLogs, g.canalAlertas, g.canalQuarentena, g.categoriaStaff, v?.textoId, v?.vozId, fechado(ctx, guild.id)?.canal, ...ctx.cfg(guild.id, 'servidor').categoriasArquivo].filter(Boolean));
  for (const m of ctx.modulos.values()) for (const c of m.campos ?? []) { const x = ctx.cfg(guild.id, m.nome)[c.chave]; if (c.tipo === 'canal' && x) s.add(x); }
  for (const c of ctx.excecoes.canaisDe(guild)) if ((g.categoriaStaff && c.parentId === g.categoriaStaff) || ficha(ctx, guild.id, c.id)?.que === 'arquivo') s.add(c.id);
  for (const x of ctx.db.all('SELECT canal FROM salas WHERE guild = ?', guild.id)) s.add(x.canal);
  for (const id of [...s]) { const pai = guild.channels.cache.get(id)?.parentId; if (pai) s.add(pai); }
  return s;
}
const antigos = (ctx, guild) => { const p = preservados(ctx, guild); return ctx.excecoes.canaisDe(guild).filter((c) => !p.has(c.id)); };

function telaModelos(ctx, i, sid, aviso) {
  const s = sessoes.get(sid);
  const menu = linha(new StringSelectMenuBuilder().setCustomId(`sv:mod:${sid}`).setPlaceholder('Escolha um modelo').addOptions(Object.entries(MODELOS).map(([value, m]) => ({ value, label: m.nome, description: m.para, default: s.modelo === value }))));
  const com = (t) => (aviso ? `${aviso}\n\n${t}` : t);
  if (!s.modelo) return { content: '', embeds: [ctx.embed('Modelos de servidor', com('Escolha um modelo para ver os canais. Nada muda antes de você confirmar.'))], components: [menu, linha(botao(`x:${sid}`, 'Cancelar'))] };
  const t = textoModelo(s.modelo, s.equipe); const n = contar(t); const velhos = antigos(ctx, i.guild); const nv = velhos.filter((c) => c.type !== C.GuildCategory).length;
  const l = [mostrarModelo(t), '', `**Cria:** ${plural(n.categorias, 'categoria', 'categorias')}, ${plural(n.canais, 'canal', 'canais')}${n.cargos ? ` e ${plural(n.cargos, 'cargo', 'cargos')}` : ''}. O que já existe com o mesmo nome é aproveitado.`];
  if (s.equipe) l.push('O cargo **Moderador** poderá expulsar, silenciar e apagar mensagens.');
  if (s.atual === 'arquivar') l.push(`**Arquiva antes:** ${plural(nv, 'canal', 'canais')}. O histórico fica, visível só para administradores. Volta com \`/canal desarquivar\`.`);
  if (s.atual === 'apagar') l.push(`🚨 **Apaga antes ${plural(nv, 'canal', 'canais')} e todas as mensagens deles. Mensagens não voltam.** Guardo um backup só da estrutura.`);
  if (s.atual !== 'manter') l.push('Ficam como estão: cargos, canais da equipe, da verificação, os usados pelo bot e os já arquivados.');
  return { content: '', embeds: [ctx.embed(`Modelo: ${MODELOS[s.modelo].nome}`, com(l.join('\n')), s.atual === 'apagar' ? 'grave' : 'info')], components: [menu,
    linha(new StringSelectMenuBuilder().setCustomId(`sv:atual:${sid}`).addOptions(Object.entries(ATUAL).map(([value, label]) => ({ value, label, default: s.atual === value, description: { manter: 'Só acrescenta os canais do modelo', arquivar: 'Guarda o histórico, só administradores veem', apagar: 'Só o dono. As mensagens não voltam' }[value] })))),
    linha(botao(`criar:${sid}`, { manter: 'Criar', arquivar: 'Arquivar e criar', apagar: 'Apagar e criar' }[s.atual], s.atual === 'apagar' ? ButtonStyle.Danger : ButtonStyle.Success), botao(`equipe:${sid}`, `Área da equipe: ${s.equipe ? 'sim' : 'não'}`, s.equipe ? ButtonStyle.Primary : ButtonStyle.Secondary), botao(`x:${sid}`, 'Cancelar'))] };
}
async function criarModelo(ctx, i, s) {
  const { guild } = i; const t = textoModelo(s.modelo, s.equipe); const n = contar(t); const erros = []; const motivo = `Modelo ${MODELOS[s.modelo].nome}: ${i.user.tag}`;
  if (fechado(ctx, guild.id)) throw new Error('O servidor está fechado. Use /servidor reabrir antes.');
  const usado = s.atual === 'apagar' ? preservados(ctx, guild).size + 1 : ctx.excecoes.canaisDe(guild).length;
  if (usado + n.canais + n.categorias + 11 > 500) throw new Error('Não cabe: o limite do Discord é de 500 canais.');
  const dizer = (x) => i.editReply({ content: x, embeds: [], components: [] }).catch(() => {});
  let sair = null; let feitoAntes = '';
  if (s.atual !== 'manter') {
    // Sem backup não começa: é o único caminho de volta da estrutura.
    const b = await ctx.backup.salvar(guild, { origem: 'manual', autor: i.user.id, nome: `antes do modelo ${MODELOS[s.modelo].nome}` }); if (b?.id) ctx.backup.proteger(guild.id, b.id);
    const velhos = antigos(ctx, guild); const cats = velhos.filter((c) => c.type === C.GuildCategory); const canais = velhos.filter((c) => c.type !== C.GuildCategory); let k = 0;
    for (const c of canais) {
      if (++k % 5 === 0) await dizer(`${s.atual === 'apagar' ? 'Apagando' : 'Arquivando'}… ${k} de ${canais.length}`);
      if (s.atual === 'apagar' && c.id === i.channelId) { sair = c; continue; } // o canal da conversa sai por último
      try { if (s.atual === 'apagar') await c.delete(motivo); else await arquivar(ctx, c, i.user.id, motivo); } catch (e) { erros.push(`${c.name}: ${explicar(e)}`); }
    }
    for (const c of cats) if (!ctx.excecoes.canaisDe(guild).some((x) => x.parentId === c.id)) await c.delete(motivo).catch((e) => erros.push(`${c.name}: ${e.message}`));
    feitoAntes = `${plural(canais.length - erros.length - (sair ? 1 : 0), 'canal', 'canais')} ${s.atual === 'apagar' ? 'a menos' : 'no arquivo'}. `;
  }
  await dizer('Criando os canais…');
  const p = ctx.lote.interpretar(guild, t); if (p.erros.length) throw new Error(`Não criei os canais: ${p.erros.map((e) => e.erro).slice(0, 5).join('; ')}`);
  const novoMod = p.itens.some((x) => x.que === 'cargo' && x.nome === 'Moderador');
  const r = await ctx.lote.criar(guild, p.itens, motivo, dizer); erros.push(...r.erros);
  const mod = novoMod && guild.roles.cache.find((x) => x.name === 'Moderador' && x.editable);
  if (mod) {
    try { await mod.setPermissions(mod.permissions.bitfield | (PODER_MODERADOR & ctx.excecoes.posso(guild)), motivo); ctx.salvarCfg(guild.id, 'geral', { cargosStaff: [...new Set([...ctx.cfg(guild.id, 'geral').cargosStaff, mod.id])] }); } catch (e) { erros.push(`Moderador: ${e.message}`); }
  }
  const texto = [`${feitoAntes}${plural(r.feitos, 'item criado', 'itens criados')}.`, ...r.avisos.map((a) => `⚠️ ${a}`), ...(mod ? ['Dê o cargo **Moderador** a quem for da equipe.'] : []), ...(erros.length ? [`**Falhou:**\n${erros.slice(0, 10).map((e) => `• ${cortar(e, 150)}`).join('\n')}`] : []), s.atual === 'manter' ? 'Para voltar atrás: `/estrutura` > **Desfazer última**.' : 'Para voltar atrás: `/backup listar` (só a estrutura) ou `/canal desarquivar`.'].join('\n');
  const emb = ctx.embed(`Modelo ${MODELOS[s.modelo].nome} pronto`, texto, erros.length ? 'aviso' : 'ok');
  await i.editReply({ content: '', embeds: [emb], components: [] }).catch(() => {});
  await ctx.log(guild, `Modelo aplicado: ${MODELOS[s.modelo].nome}`, `**Por:** <@${i.user.id}>\n**Antes:** ${ATUAL[s.atual]}\n${texto}`, s.atual === 'apagar' ? 'grave' : 'ok');
  // Só apaga o canal da conversa se o relatório chegou por outro caminho e se há canais novos.
  if (sair && r.feitos && await i.user.send({ embeds: [emb] }).then(() => true, () => false)) {
    const pai = sair.parentId; await sair.delete(motivo).catch(() => {});
    const c = guild.channels.cache.get(pai); if (c && !preservados(ctx, guild).has(pai) && !ctx.excecoes.canaisDe(guild).some((x) => x.parentId === pai && x.id !== sair.id)) await c.delete(motivo).catch(() => {});
  } else if (sair) await i.editReply({ embeds: [emb.setDescription(cortar(`${texto}\n\nMantive este canal, porque não consegui te mandar o relatório por mensagem privada. Apague-o à mão.`, 4000))] }).catch(() => {});
}

const semAcesso = 'não tenho acesso a esse canal. Libere "Ver canal" para o meu cargo nele';
const explicar = (e) => (e.code === 50001 ? semAcesso : e.code === 50013 ? 'me falta permissão nesse canal' : e.message);
const cegos = (ctx, guild) => ctx.excecoes.canaisDe(guild).filter((c) => c.type !== C.GuildCategory && !c.permissionsFor(guild.members.me)?.has(P.ViewChannel));

// ---------- esconder e mostrar: só mexe em "Ver canal" e guarda o que mudou ----------
const ficha = (ctx, gid, canal) => ctx.db.get('SELECT * FROM servidor_ocultos WHERE guild = ? AND canal = ?', gid, canal);
const cargoEquipe = (ctx, r) => ctx.cfg(r.guild.id, 'geral').cargosStaff.includes(r.id) || r.permissions.any([P.ManageGuild, P.ManageChannels, P.ManageRoles]);
function planoEsconder(ctx, canal, veem, soQuemJaVe) {
  const { guild } = canal; const eu = guild.members.me; const cache = canal.permissionOverwrites.cache; const q = ctx.cfg(guild.id, 'geral').cargoQuarentena;
  const alvos = []; const add = (id, type, valor) => {
    const o = cache.get(id); const antes = o?.allow.has(P.ViewChannel) ? true : o?.deny.has(P.ViewChannel) ? false : null;
    if (antes !== valor) alvos.push({ id, type, valor, antes, existia: Boolean(o) });
  };
  // Com a verificação ligada, a equipe costuma enxergar os canais pelo cargo +18, e não pelo da equipe.
  const verificado = guild.roles.cache.get(ctx.verif(guild.id)?.verificadoId);
  for (const r of veem) if (r.id !== guild.id && r.id !== q && !r.permissions.has(P.Administrator) && (!soQuemJaVe || [r, verificado].some((x) => x && canal.permissionsFor(x)?.has(P.ViewChannel)))) add(r.id, OverwriteType.Role, true);
  add(guild.id, OverwriteType.Role, false);
  // "Permitir" em qualquer outro cargo ou pessoa venceria o bloqueio do @everyone.
  for (const o of cache.values()) if (o.id !== guild.id && o.id !== eu.id && !eu.roles.cache.has(o.id) && !veem.some((r) => r.id === o.id) && o.allow.has(P.ViewChannel)) add(o.id, o.type, null);
  if (alvos.length) { const meu = cache.get(eu.id); if (!meu?.allow.has(P.ViewChannel)) alvos.unshift({ id: eu.id, type: OverwriteType.Member, valor: true, antes: meu?.deny.has(P.ViewChannel) ? false : null, existia: Boolean(meu) }); }
  return alvos;
}
async function esconder(ctx, canal, que, veem, soQuemJaVe, autor, extra = {}) {
  if (ficha(ctx, canal.guild.id, canal.id)?.que === 'desfazer') await mostrar(ctx, canal);
  const alvos = planoEsconder(ctx, canal, veem, soQuemJaVe);
  if (!alvos.length && que === 'fechado') return false;
  // Grava antes: se o bot cair no meio, ainda dá para voltar.
  if (!ctx.db.run('INSERT INTO servidor_ocultos VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING', canal.guild.id, canal.id, que, JSON.stringify(alvos), extra.pai ?? null, extra.paiNome ?? null, extra.posicao ?? null, autor, ctx.agora()).changes) return false;
  let n = 0; try { for (const a of alvos) { await canal.permissionOverwrites.edit(a.id, { ViewChannel: a.valor }, { type: a.type, reason: que === 'arquivo' ? 'Canal arquivado' : 'Servidor fechado' }); n++; } } catch (e) {
    // Só o que mudou precisa voltar. Sem nada mudado, a ficha sai: senão o canal contaria como guardado sem estar.
    ctx.db.run('UPDATE servidor_ocultos SET estado = ? WHERE guild = ? AND canal = ?', JSON.stringify(alvos.slice(0, n)), canal.guild.id, canal.id); await recuar(ctx, canal, que); throw e;
  }
  return true;
}
// Volta atrás. Se nem isso der, fica anotado e a tarefa tenta de novo.
const recuar = (ctx, canal, que) => mostrar(ctx, canal).catch(() => { if (que === 'arquivo') ctx.db.run("UPDATE servidor_ocultos SET que = 'desfazer' WHERE guild = ? AND canal = ?", canal.guild.id, canal.id); });
async function mostrar(ctx, canal) {
  const l = ficha(ctx, canal.guild.id, canal.id); if (!l) return false; const razao = l.que === 'arquivo' ? 'Canal desarquivado' : 'Servidor reaberto';
  for (const a of JSON.parse(l.estado).reverse()) {
    if (a.antes === true && a.id === canal.guild.id && ctx.naoReabrir(canal)) a.antes = null;
    if (a.type === OverwriteType.Role && !canal.guild.roles.cache.has(a.id)) continue;
    const o = canal.permissionOverwrites.cache.get(a.id);
    try {
      if (!a.existia && (!o || ((o.allow.bitfield | o.deny.bitfield) & ~P.ViewChannel) === 0n)) await canal.permissionOverwrites.delete(a.id, razao).catch((e) => { if (e.code !== 10009) throw e; });
      else await canal.permissionOverwrites.edit(a.id, { ViewChannel: a.antes }, { type: a.type, reason: razao });
    // Para no primeiro erro: a regra do próprio bot é a última, e sem ela não daria para tentar de novo.
    } catch (e) { if (!(a.type === OverwriteType.Member && e.code === 10013)) throw e; }
  }
  ctx.db.run('DELETE FROM servidor_ocultos WHERE guild = ? AND canal = ?', canal.guild.id, canal.id);
  return true;
}

// ---------- arquivar canais ----------
const quemVeArquivo = (ctx, guild) => ctx.cfg(guild.id, 'servidor').cargosArquivo.map((id) => guild.roles.cache.get(id)).filter(Boolean);
async function categoriaArquivo(ctx, guild) {
  const ids = ctx.cfg(guild.id, 'servidor').categoriasArquivo.filter((id) => guild.channels.cache.has(id)); const cheia = (id) => ctx.excecoes.canaisDe(guild).filter((c) => c.parentId === id).length >= 50;
  const livre = ids.find((id) => !cheia(id)); if (livre) return guild.channels.cache.get(livre);
  const cat = await guild.channels.create({ name: ids.length ? `Arquivados ${ids.length + 1}` : 'Arquivados', type: C.GuildCategory, reason: 'Arquivo de canais', permissionOverwrites: [{ id: guild.id, deny: [P.ViewChannel] }, { id: guild.members.me.id, allow: [P.ViewChannel] }, ...quemVeArquivo(ctx, guild).map((r) => ({ id: r.id, allow: [P.ViewChannel] }))] });
  ctx.salvarCfg(guild.id, 'servidor', { categoriasArquivo: [...ids, cat.id] });
  return cat;
}
async function arquivar(ctx, canal, autor, motivo) {
  const { guild } = canal;
  if (ficha(ctx, guild.id, canal.id)?.que === 'desfazer') await mostrar(ctx, canal); if (ficha(ctx, guild.id, canal.id)) throw new Error('já está arquivado');
  const cat = await categoriaArquivo(ctx, guild); const pai = canal.parent;
  await esconder(ctx, canal, 'arquivo', quemVeArquivo(ctx, guild), false, autor, { pai: pai?.id, paiNome: pai?.name, posicao: canal.rawPosition });
  try { await canal.setParent(cat.id, { lockPermissions: false, reason: cortar(motivo || 'Canal arquivado', 400) }); } catch (e) { await recuar(ctx, canal, 'arquivo'); throw e; }
}
async function desarquivar(ctx, canal) {
  const { guild } = canal; const l = ficha(ctx, guild.id, canal.id); if (l?.que !== 'arquivo') throw new Error('não está arquivado por mim');
  const todos = ctx.excecoes.canaisDe(guild); let pai = guild.channels.cache.get(l.pai) ?? (l.pai_nome ? todos.find((c) => c.type === C.GuildCategory && c.name === l.pai_nome) : null);
  if (!pai && l.pai_nome) pai = await guild.channels.create({ name: l.pai_nome, type: C.GuildCategory, reason: 'Categoria do canal desarquivado' });
  if (pai && todos.filter((c) => c.parentId === pai.id).length >= 50) pai = null;
  // Primeiro sai da categoria, depois abre: se falhar, continua escondido.
  await canal.setParent(pai?.id ?? null, { lockPermissions: false, reason: 'Canal desarquivado' });
  await mostrar(ctx, canal);
  await canal.setPosition(Math.max(0, l.posicao ?? 0)).catch(() => {}); // a posição é só um detalhe
}
function podeArquivar(ctx, canal) {
  if (ficha(ctx, canal.guild.id, canal.id)) return 'já está arquivado';
  return preservados(ctx, canal.guild).has(canal.id) ? 'é usado pelo bot, pela equipe ou pelo Discord' : null;
}
async function arquivarVarios(ctx, i, ids, motivo) {
  if (fechado(ctx, i.guildId)) throw new Error('O servidor está fechado. Use /servidor reabrir antes.');
  const { guild } = i; const canais = new Set();
  for (const id of ids) { const c = guild.channels.cache.get(id); if (c?.type === C.GuildCategory) ctx.excecoes.canaisDe(guild).filter((x) => x.parentId === id).forEach((x) => canais.add(x)); else if (c) canais.add(c); }
  if (!canais.size) throw new Error('Nenhum canal para arquivar.');
  return ctx.comTrava(guild.id, 'arquivar canais', async () => {
    const feitos = []; const nao = [];
    for (const c of canais) { const p = podeArquivar(ctx, c); if (p) { nao.push(`${c.name}: ${p}`); continue; } try { await arquivar(ctx, c, i.user.id, motivo); feitos.push(c.id); } catch (e) { nao.push(`${c.name}: ${explicar(e)}`); } }
    if (feitos.length) await ctx.log(guild, 'Canais arquivados', `**Por:** <@${i.user.id}>\n**Canais:** ${feitos.slice(0, 20).map((x) => `<#${x}>`).join(' ')}${motivo ? `\n**Motivo:** ${motivo}` : ''}`, 'aviso');
    return i.editReply({ content: '', components: [], embeds: [ctx.embed('Arquivar canais', [feitos.length && `✅ Arquivei ${plural(feitos.length, 'canal', 'canais')}. O histórico ficou, e só administradores${quemVeArquivo(ctx, guild).length ? ' e os cargos liberados' : ''} veem.`, ...nao.slice(0, 15).map((x) => `⚠️ ${x}`), feitos.length && 'Para trazer de volta: `/canal desarquivar`.'].filter(Boolean).join('\n'), nao.length ? 'aviso' : 'ok')] });
  });
}
function telaArquivados(ctx, guild, aviso, pagina = 0) {
  const l = ctx.db.all("SELECT * FROM servidor_ocultos WHERE guild = ? AND que = 'arquivo' ORDER BY criado_em DESC", guild.id).filter((x) => guild.channels.cache.has(x.canal)); const paginas = Math.max(1, Math.ceil(l.length / 25)); const p = Math.min(Math.max(0, pagina), paginas - 1); const v = l.slice(p * 25, p * 25 + 25);
  const nome = (x) => guild.channels.cache.get(x.canal).name;
  return { content: '', embeds: [ctx.embed('Canais arquivados', `${aviso ? `${aviso}\n\n` : ''}${v.map((x) => `<#${x.canal}> · de ${x.pai_nome ?? 'fora de categoria'} · ${quando(x.criado_em, 'D')} · por <@${x.autor}>`).join('\n') || 'Nenhum canal arquivado.'}${paginas > 1 ? `\n\nPágina ${p + 1} de ${paginas}` : ''}`)],
    components: [...(v.length ? [linha(new StringSelectMenuBuilder().setCustomId('sv:des').setPlaceholder('Trazer de volta').setMinValues(1).setMaxValues(v.length).addOptions(v.map((x) => ({ value: x.canal, label: cortar(nome(x), 100), description: cortar(`Volta para ${x.pai_nome ?? 'fora de categoria'}`, 100) }))))] : []), ...(paginas > 1 ? [linha(botao(`pag:${p - 1}`, '◀', ButtonStyle.Secondary, p === 0), botao(`pag:${p + 1}`, '▶', ButtonStyle.Secondary, p === paginas - 1))] : [])] };
}

// ---------- fechar o servidor ----------
const fechado = (ctx, gid) => ctx.db.get('SELECT * FROM servidor_fechado WHERE guild = ?', gid) ?? null;
const TIPOS_FECHAR = { manutencao: { canal: 'manutenção', titulo: 'Servidor em manutenção', texto: 'Estamos arrumando a casa. Os canais voltam em breve.' }, arquivado: { canal: 'servidor-arquivado', titulo: 'Servidor arquivado', texto: 'Este servidor não está mais ativo. Obrigado a todos que participaram!' } };
const avisoFechado = (ctx, l) => ({ embeds: [ctx.embed(TIPOS_FECHAR[l.tipo].titulo, `${l.mensagem}${l.ate ? `\n\n**Previsão de volta:** ${quando(l.ate)} (${quando(l.ate, 'R')})` : ''}${l.conversa ? '\n\nEnquanto isso, podem conversar aqui.' : ''}`, 'aviso')] });
const equipe = (ctx, guild) => [...guild.roles.cache.values()].filter((r) => r.id !== guild.id && !r.managed && !r.permissions.has(P.Administrator) && cargoEquipe(ctx, r)).slice(0, 15);
async function fechar(ctx, guild, op, dizer = async () => {}) {
  let l = fechado(ctx, guild.id); const erros = []; const T = TIPOS_FECHAR[op?.tipo ?? l.tipo];
  if (!l) {
    const eu = guild.members.me; const calar = ['SendMessages', 'SendMessagesInThreads', 'CreatePublicThreads', 'CreatePrivateThreads', 'AddReactions'].filter((p) => eu.permissions.has(P[p])).map((p) => P[p]);
    const canal = await guild.channels.create({ name: T.canal, type: C.GuildText, reason: T.titulo, rateLimitPerUser: op.conversa ? 5 : 0, permissionOverwrites: [{ id: eu.id, allow: [P.ViewChannel, P.SendMessages, P.EmbedLinks] }, { id: guild.id, allow: op.conversa ? [P.ViewChannel, P.SendMessages, P.ReadMessageHistory] : [P.ViewChannel, P.ReadMessageHistory], deny: op.conversa ? [] : calar }] });
    // O aviso existe antes de o resto sumir. Quem está fora da verificação também o vê.
    ctx.db.run('INSERT INTO servidor_fechado VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', guild.id, canal.id, op.tipo, op.mensagem, op.conversa ? 1 : 0, op.ate ?? null, op.autor, ctx.agora(), null);
    l = fechado(ctx, guild.id); await canal.setPosition(0).catch(() => {});
    const m = await canal.send(avisoFechado(ctx, l)); ctx.db.run('UPDATE servidor_fechado SET aviso = ? WHERE guild = ?', m.id, guild.id);
  }
  // Canais antes das categorias: assim a cópia de permissões da categoria nunca vira o "antes" de um canal.
  const canais = ctx.excecoes.canaisDe(guild).filter((c) => c.id !== l.canal && !ficha(ctx, guild.id, c.id)).sort((a, b) => (a.type === C.GuildCategory) - (b.type === C.GuildCategory)); const veem = equipe(ctx, guild); let n = 0; let k = 0;
  for (const c of canais) { if (++k % 10 === 0) await dizer(`Escondendo… ${k} de ${canais.length}`); try { if (await esconder(ctx, c, 'fechado', veem, true, l.autor)) n++; } catch (e) { erros.push(`${c.name}: ${explicar(e)}`); } }
  for (const v of [...guild.voiceStates.cache.values()]) if (v.channelId && v.member && !v.member.user.bot && !ctx.ehStaff(v.member)) await v.disconnect(T.titulo).catch(() => {});
  return { l, n, erros };
}
async function reabrir(ctx, guild, autor, dizer = async () => {}) {
  const l = fechado(ctx, guild.id); if (!l) throw new Error('O servidor já está aberto.'); const erros = []; let n = 0; let k = 0;
  const fichas = ctx.db.all("SELECT canal FROM servidor_ocultos WHERE guild = ? AND que = 'fechado'", guild.id).map((x) => guild.channels.cache.get(x.canal)).filter(Boolean).sort((a, b) => (b.type === C.GuildCategory) - (a.type === C.GuildCategory));
  for (const c of fichas) { if (++k % 10 === 0) await dizer(`Mostrando… ${k} de ${fichas.length}`); try { await mostrar(ctx, c); n++; } catch (e) { erros.push(`${c.name}: ${explicar(e)}`); } }
  if (erros.length) return { n, erros }; // continua fechado, com o resto guardado para tentar de novo
  ctx.db.run("DELETE FROM servidor_ocultos WHERE guild = ? AND que = 'fechado'", guild.id); ctx.db.run('DELETE FROM servidor_fechado WHERE guild = ?', guild.id);
  // Ninguém conseguia se verificar com o servidor fechado: dá mais um dia antes de lembrar ou expulsar.
  const v = ctx.verif(guild.id); if (v) { v.pausaAte = ctx.agora() + DIA; ctx.salvarVerif(guild.id, v); }
  const canal = guild.channels.cache.get(l.canal);
  if (canal) { if (l.conversa) await arquivar(ctx, canal, autor ?? ctx.client.user.id, 'Conversa durante o fechamento').catch((e) => erros.push(`${canal.name}: ${e.message}`)); else await canal.delete('Servidor reaberto').catch((e) => erros.push(`${canal.name}: ${e.message}`)); }
  await ctx.log(guild, 'Servidor reaberto', `**Por:** ${autor ? `<@${autor}>` : 'automático (fim do prazo)'}\n**Canais de volta:** ${n}`, 'ok');
  return { n, erros };
}

// ---------- copiar cargos de uma pessoa para outra ----------
async function planoPessoa(ctx, guild, autor, de, para, igual, excecoes) {
  if (de.id === para.id) throw new Error('Escolha duas pessoas diferentes.');
  if (ctx.emQuarentena(guild.id, para.id)) throw new Error('Essa pessoa está em quarentena. Retire com /perdoar quarentena antes.');
  const dono = autor.id === guild.ownerId; const avisos = new Set(); const v = ctx.verif(guild.id); const q = ctx.cfg(guild.id, 'geral').cargoQuarentena;
  if (!dono && para.id !== autor.id && (para.id === guild.ownerId || para.roles.highest.comparePositionTo(autor.roles.highest) >= 0)) throw new Error('O cargo dessa pessoa é igual ou maior que o seu.');
  const barra = (r) => (r.id === q ? 'é o cargo da quarentena' : [v?.verificadoId, v?.limitadoId, v?.botsId].includes(r.id) ? 'é da verificação, e cada um precisa fazer a sua' : r.managed ? 'pertence a um bot ou integração' : !r.editable ? 'está acima do meu cargo' : !dono && r.comparePositionTo(autor.roles.highest) >= 0 ? 'é igual ou maior que o seu cargo' : null);
  const filtrar = (l, verbo) => l.filter((r) => { const b = barra(r); if (b) avisos.add(`Não ${verbo} <@&${r.id}>: ${b}.`); return !b; });
  const dar = filtrar([...de.roles.cache.values()].filter((r) => r.id !== guild.id && !para.roles.cache.has(r.id)), 'dou'); const tirar = igual ? filtrar([...para.roles.cache.values()].filter((r) => r.id !== guild.id && !de.roles.cache.has(r.id)), 'tiro') : [];
  const perigo = ctx.excecoes.nomesPerigo(dar.reduce((n, r) => n | r.permissions.bitfield, 0n) & ~para.permissions.bitfield);
  if (perigo.length) avisos.add(`🚨 <@${para.id}> passa a ter: ${perigo.join(', ')}.`);
  if (de.id === guild.ownerId) avisos.add('O dono pode tudo por ser dono, e isso não se copia. Só os cargos dele.');
  const ops = [];
  if (excecoes) for (const c of ctx.excecoes.canaisDe(guild)) {
    if ([v?.vozId, v?.textoId].includes(c.id) || ficha(ctx, guild.id, c.id)) continue;
    const o = ctx.excecoes.ler(c).find((x) => x.id === de.id); if (!o) continue;
    const p = ctx.excecoes.planejar(guild, c, [{ ...o, id: para.id, tipo: OverwriteType.Member }], { substituir: false }); ops.push(...p.ops); p.avisos.forEach((a) => avisos.add(a));
  }
  return { dar, tirar, ops, avisos: [...avisos] };
}
const guardarOps = (l) => JSON.stringify(l, (k, x) => (typeof x === 'bigint' ? `${x}n` : x)); const lerOps = (t) => JSON.parse(t, (k, x) => (typeof x === 'string' && /^\d+n$/.test(x) ? BigInt(x.slice(0, -1)) : x));
async function aplicarPessoa(ctx, guild, para, dar, tirar, ops, motivo) {
  const feito = { dar: [], tirar: [], ops: [], erros: [] };
  const tentar = async (nome, fn) => { try { await fn(); return true; } catch (e) { feito.erros.push(`${nome}: ${e.message}`); return false; } };
  for (const id of dar) if (guild.roles.cache.has(id) && await tentar(guild.roles.cache.get(id).name, () => para.roles.add(id, motivo))) feito.dar.push(id);
  for (const id of tirar) if (guild.roles.cache.has(id) && await tentar(guild.roles.cache.get(id).name, () => para.roles.remove(id, motivo))) feito.tirar.push(id);
  for (const o of ops) if (await tentar(guild.channels.cache.get(o.canal)?.name ?? 'canal', () => ctx.excecoes.aplicar(guild, o, motivo))) feito.ops.push(o);
  return feito;
}
const listaCargos = (l) => l.map((r) => `<@&${r.id ?? r}>`).join(' ') || 'nenhum';

const admin = (i) => i.memberPermissions.has(P.Administrator);
module.exports = {
  nome: 'servidor', titulo: 'Modelos, arquivo e manutenção', prefixo: 'sv',
  descricao: 'Modelos prontos, canais arquivados, servidor em manutenção e cópia de cargos entre pessoas.',
  padrao: { cargosArquivo: [], textoManutencao: TIPOS_FECHAR.manutencao.texto, textoArquivado: TIPOS_FECHAR.arquivado.texto, categoriasArquivo: [] },
  validarCfg: () => ({ categoriasArquivo: undefined }), // IDs deste servidor não servem em outro
  campos: [
    { chave: 'cargosArquivo', nome: 'Quem vê canais arquivados', tipo: 'cargos', dica: 'Além dos administradores. Vale para os próximos canais arquivados.' },
    { chave: 'textoManutencao', nome: 'Mensagem de manutenção', tipo: 'texto', max: 1500 },
    { chave: 'textoArquivado', nome: 'Mensagem de servidor arquivado', tipo: 'texto', max: 1500 },
  ],
  esquema: `
CREATE TABLE IF NOT EXISTS servidor_ocultos (guild TEXT, canal TEXT, que TEXT, estado TEXT, pai TEXT, pai_nome TEXT, posicao INTEGER, autor TEXT, criado_em INTEGER, PRIMARY KEY (guild, canal));
CREATE TABLE IF NOT EXISTS servidor_fechado (guild TEXT PRIMARY KEY, canal TEXT, tipo TEXT, mensagem TEXT, conversa INTEGER, ate INTEGER, autor TEXT, criado_em INTEGER, aviso TEXT);
CREATE TABLE IF NOT EXISTS servidor_copias (id INTEGER PRIMARY KEY, guild TEXT, usuario TEXT, dados TEXT, criado_em INTEGER);`,
  comandos: [
    { dados: new SlashCommandBuilder().setName('modelos').setDescription('Cria só canais básicos por tema. Para tudo já ligado, use /montar-servidor'), permissao: 'admin', executar: (i, ctx) => i.editReply(telaModelos(ctx, i, nova({ autor: i.user.id, guild: i.guildId, modelo: null, equipe: false, atual: 'manter' }))) },
    { dados: new SlashCommandBuilder().setName('canal').setDescription('Escolhe quem vê cada canal e arquiva sem perder o histórico')
      .addSubcommand((s) => s.setName('arquivar').setDescription('Guarda canais numa categoria que só administradores veem').addChannelOption((o) => o.setName('canal').setDescription('Canal ou categoria (vazio: escolher vários)')).addStringOption((o) => o.setName('motivo').setDescription('Motivo').setMaxLength(300)))
      .addSubcommand((s) => s.setName('desarquivar').setDescription('Devolve canais ao lugar e às permissões de antes').addChannelOption((o) => o.setName('canal').setDescription('Canal (vazio: escolher na lista)')))
      .addSubcommand((s) => s.setName('arquivados').setDescription('Lista os canais arquivados'))
      .addSubcommand((s) => s.setName('acesso').setDescription('Escolhe quais cargos veem e escrevem num canal ou categoria').addChannelOption((o) => o.setName('canal').setDescription('Canal ou categoria (vazio: escolher vários)'))), permissao: 'admin',
    async executar(i, ctx) {
      const sub = i.options.getSubcommand(); if (sub === 'acesso') return ctx.arrumar.acesso(i, i.options.getChannel('canal')); const c = sub !== 'arquivados' ? i.options.getChannel('canal') : null;
      if (sub === 'arquivar') {
        if (c) return arquivarVarios(ctx, i, [c.id], i.options.getString('motivo'));
        return i.editReply({ embeds: [ctx.embed('Arquivar canais', 'Escolha até 25 canais ou categorias. O histórico fica guardado, e só administradores veem.')], components: [linha(new ChannelSelectMenuBuilder().setCustomId('sv:arq').setPlaceholder('Canais para arquivar').setMinValues(1).setMaxValues(25))] });
      }
      if (c) { if (fechado(ctx, i.guildId)) throw new Error('O servidor está fechado. Use /servidor reabrir antes.'); await ctx.comTrava(i.guildId, 'desarquivar', () => desarquivar(ctx, i.guild.channels.cache.get(c.id))); return i.editReply(`✅ ${c} voltou ao lugar, com as permissões de antes.`); }
      return i.editReply(telaArquivados(ctx, i.guild));
    } },
    { dados: new SlashCommandBuilder().setName('servidor').setDescription('Analisa e corrige permissões, limpa, fecha para manutenção e reabre')
      .addSubcommand((s) => s.setName('analisar').setDescription('Acha permissões erradas, corrige e pergunta o que tiver dúvida')).addSubcommand((s) => s.setName('voltar').setDescription('Desfaz uma correção, mudança de acesso ou limpeza. Você escolhe qual'))
      .addSubcommand((s) => s.setName('enxugar').setDescription('Mostra o que dá para tirar e pergunta canal por canal, sem quebrar o bot'))
      .addSubcommand((s) => s.setName('limpar').setDescription('Tira um modelo montado antes, ou os canais de um servidor já feito'))
      .addSubcommand((s) => s.setName('manutencao').setDescription('Esconde os canais e mostra só um aviso').addStringOption((o) => o.setName('mensagem').setDescription('Texto do aviso').setMaxLength(1500)).addBooleanOption((o) => o.setName('conversa').setDescription('Deixar as pessoas conversarem no canal do aviso')).addStringOption((o) => o.setName('duracao').setDescription('Reabre sozinho depois: 30m, 2h, 1d')))
      .addSubcommand((s) => s.setName('arquivar').setDescription('Encerra o servidor: esconde tudo e deixa um aviso').addStringOption((o) => o.setName('mensagem').setDescription('Texto do aviso').setMaxLength(1500)).addBooleanOption((o) => o.setName('conversa').setDescription('Deixar as pessoas conversarem no canal do aviso')))
      .addSubcommand((s) => s.setName('reabrir').setDescription('Devolve os canais como estavam'))
      .addSubcommand((s) => s.setName('status').setDescription('Mostra se o servidor está fechado')), permissao: 'admin',
    async executar(i, ctx) {
      const sub = i.options.getSubcommand(); if (['analisar', 'voltar', 'limpar', 'enxugar'].includes(sub)) return ctx.arrumar[sub](i); const l = fechado(ctx, i.guildId);
      if (sub === 'status') return i.editReply(l ? { embeds: [ctx.embed(TIPOS_FECHAR[l.tipo].titulo, `**Desde:** ${quando(l.criado_em)}\n**Por:** <@${l.autor}>\n**Aviso:** <#${l.canal}>\n**Canais escondidos:** ${ctx.db.get("SELECT COUNT(*) AS n FROM servidor_ocultos WHERE guild = ? AND que = 'fechado'", i.guildId).n}${l.ate ? `\n**Reabre:** ${quando(l.ate, 'R')}` : ''}`, 'aviso')] } : 'O servidor está aberto.');
      const dizer = (x) => i.editReply(x).catch(() => {});
      if (sub === 'reabrir') {
        if (!l) throw new Error('O servidor já está aberto.');
        const r = await ctx.comTrava(i.guildId, 'reabrir o servidor', () => reabrir(ctx, i.guild, i.user.id, dizer));
        return i.editReply({ content: '', embeds: [ctx.embed(r.erros.length ? 'Reabertura incompleta' : 'Servidor reaberto', [`${plural(r.n, 'canal voltou', 'canais voltaram')} ao que eram.`, ...r.erros.slice(0, 10).map((e) => `⚠️ ${e}`), ...(r.erros.length ? ['Use `/servidor reabrir` de novo para tentar o que faltou.'] : [])].join('\n'), r.erros.length ? 'aviso' : 'ok')] }).catch(() => {});
      }
      if (l) throw new Error('O servidor já está fechado. Use /servidor reabrir antes.');
      const tipo = sub === 'arquivar' ? 'arquivado' : 'manutencao'; const cfg = ctx.cfg(i.guildId, 'servidor'); const txt = tipo === 'manutencao' ? i.options.getString('duracao') : null; const duracao = txt ? lerDuracao(txt) : null;
      if (txt && !duracao) throw new Error('Duração inválida. Use, por exemplo, 30m, 2h ou 1d.');
      const op = { tipo, mensagem: i.options.getString('mensagem') || (tipo === 'manutencao' ? cfg.textoManutencao : cfg.textoArquivado) || TIPOS_FECHAR[tipo].texto, conversa: i.options.getBoolean('conversa') ?? false, duracao, autor: i.user.id };
      const sid = nova({ autor: i.user.id, guild: i.guildId, fechar: op }); const eq = equipe(ctx, i.guild); const cg = cegos(ctx, i.guild);
      return i.editReply({ embeds: [ctx.embed(tipo === 'manutencao' ? 'Colocar em manutenção?' : 'Arquivar o servidor?', [`Todos os canais somem para os membros, e fica só um canal com este aviso${op.conversa ? ', onde podem conversar' : ''}:`, `>>> ${op.mensagem}`].join('\n'), 'aviso').addFields({ name: 'Quem continua vendo tudo', value: cortar(`Administradores${eq.length ? ` e ${listaCargos(eq)}, nos canais que já viam` : ''}`, 1000) }, { name: 'Nada é apagado', value: `As permissões atuais ficam guardadas e voltam com \`/servidor reabrir\`${duracao ? `, ou sozinhas em ${textoDuracao(duracao)}` : ''}. Quem está em chamada é desconectado.` }, ...(cg.length ? [{ name: '⚠️ Não consigo esconder', value: cortar(`${cg.map((c) => `<#${c.id}>`).join(' ')}\nNão tenho acesso a eles. Libere "Ver canal" para o meu cargo antes, ou eles continuam visíveis para quem já os vê.`, 1000) }] : []))], components: [linha(botao(`fechar:${sid}`, tipo === 'manutencao' ? 'Colocar em manutenção' : 'Arquivar servidor', ButtonStyle.Danger), botao(`x:${sid}`, 'Cancelar'))] });
    } },
    { dados: new SlashCommandBuilder().setName('copiar-cargos').setDescription('Dá a uma pessoa os mesmos cargos de outra').addUserOption((o) => o.setName('de').setDescription('Quem já tem os cargos').setRequired(true)).addUserOption((o) => o.setName('para').setDescription('Quem vai receber').setRequired(true)).addBooleanOption((o) => o.setName('deixar_igual').setDescription('Também tirar os cargos que a outra pessoa não tem (padrão: não)')).addBooleanOption((o) => o.setName('canais').setDescription('Copiar também permissões dadas à pessoa em canais (padrão: sim)')), permissao: 'admin',
    async executar(i, ctx) {
      const de = i.options.getMember('de'); const para = i.options.getMember('para'); if (!de || !para) throw new Error('As duas pessoas precisam estar no servidor.');
      const op = { igual: i.options.getBoolean('deixar_igual') ?? false, canais: i.options.getBoolean('canais') ?? true }; const p = await planoPessoa(ctx, i.guild, i.member, de, para, op.igual, op.canais);
      const nada = !p.dar.length && !p.tirar.length && !p.ops.length;
      const texto = [`**De:** ${de}\n**Para:** ${para}`, '', `**Recebe:** ${listaCargos(p.dar)}`, op.igual && `**Perde:** ${listaCargos(p.tirar)}`, p.ops.length && `**Permissões pessoais:** em ${plural(new Set(p.ops.map((o) => o.canal)).size, 'canal', 'canais')}`, ...p.avisos.map((a) => `⚠️ ${a}`), nada && '\nNão há nada para mudar.'].filter((x) => x || x === '').join('\n');
      return i.editReply({ embeds: [ctx.embed('Copiar cargos', texto, 'aviso')], components: nada ? [] : [linha(botao(`copiar:${nova({ autor: i.user.id, guild: i.guildId, copiar: { de: de.id, para: para.id, ...op, visto: guardarOps([p.dar.map((r) => r.id), p.tirar.map((r) => r.id), p.ops]) } })}`, 'Aplicar', ButtonStyle.Success), botao('x:0', 'Cancelar'))] });
    } },
  ],
  async componente(i, ctx) {
    if (!admin(i)) return i.reply({ content: 'Só administradores.', flags: 64 });
    const [, acao, id] = i.customId.split(':');
    if (acao === 'x') { sessoes.delete(id); return i.update({ content: 'Cancelado.', embeds: [], components: [] }); }
    if (acao === 'arq') { await i.update({ content: 'Arquivando…', embeds: [], components: [] }); return arquivarVarios(ctx, i, i.values, null); }
    if (acao === 'pag') return i.update(telaArquivados(ctx, i.guild, null, Number(id)));
    if (acao === 'des') {
      if (fechado(ctx, i.guildId)) return i.update(telaArquivados(ctx, i.guild, '⚠️ O servidor está fechado. Use `/servidor reabrir` antes.'));
      await i.update({ content: 'Trazendo de volta…', embeds: [], components: [] }); const ok = []; const nao = [];
      await ctx.comTrava(i.guildId, 'desarquivar', async () => { for (const x of i.values) { const c = i.guild.channels.cache.get(x); try { if (!c) throw new Error('não existe mais'); await desarquivar(ctx, c); ok.push(`<#${x}>`); } catch (e) { nao.push(`⚠️ ${c?.name ?? x}: ${e.message}`); } } });
      return i.editReply(telaArquivados(ctx, i.guild, [ok.length && `✅ De volta: ${ok.join(' ')}`, ...nao].filter(Boolean).join('\n')));
    }
    if (acao === 'cdes') {
      const l = ctx.db.get('SELECT * FROM servidor_copias WHERE guild = ? AND id = ?', i.guildId, Number(id)); if (!l) return i.update({ content: 'Isso já foi desfeito ou expirou.', embeds: [], components: [] });
      const para = await i.guild.members.fetch(l.usuario).catch(() => null); if (!para) return i.reply({ content: 'Essa pessoa saiu do servidor.', flags: 64 });
      const d = lerOps(l.dados); const dono = i.user.id === i.guild.ownerId; if (!dono && [...d.dar, ...d.tirar].some((x) => i.guild.roles.cache.get(x)?.comparePositionTo(i.member.roles.highest) >= 0)) return i.reply({ content: 'Há cargos iguais ou maiores que o seu. Peça ao dono.', flags: 64 });
      await i.update({ content: 'Desfazendo…', embeds: [], components: [] });
      const r = await aplicarPessoa(ctx, i.guild, para, d.tirar, d.dar, [...d.ops].reverse().map((o) => ({ ...o, permitir: o.antes?.permitir ?? 0n, negar: o.antes?.negar ?? 0n, apagar: !o.antes })), `Cópia de cargos desfeita por ${i.user.tag}`);
      if (!r.erros.length) ctx.db.run('DELETE FROM servidor_copias WHERE id = ?', l.id);
      return i.editReply({ content: r.erros.length ? `⚠️ Não terminei: ${r.erros.slice(0, 5).join('; ')}` : '✅ Desfeito.', allowedMentions: { parse: [] } });
    }
    const s = sessoes.get(id);
    if (!s || s.guild !== i.guildId || s.autor !== i.user.id) return i.isMessageComponent() || i.isFromMessage?.() ? i.update({ content: 'Este painel expirou ou é de outra pessoa. Use o comando de novo.', embeds: [], components: [] }) : null;
    if (acao === 'mod') { [s.modelo] = i.values; return i.update(telaModelos(ctx, i, id)); }
    if (acao === 'equipe') { s.equipe = !s.equipe; return i.update(telaModelos(ctx, i, id)); }
    if (acao === 'atual') { if (i.values[0] === 'apagar' && i.user.id !== i.guild.ownerId) return i.update(telaModelos(ctx, i, id, '⚠️ Só o dono pode apagar os canais atuais. Você pode **arquivar**.')); [s.atual] = i.values; return i.update(telaModelos(ctx, i, id)); }
    if (acao === 'criar' && s.atual === 'apagar') {
      if (i.user.id !== i.guild.ownerId) return i.reply({ content: 'Só o dono pode apagar os canais atuais.', flags: 64 });
      return i.showModal(new ModalBuilder().setCustomId(`sv:nome:${id}`).setTitle('Apagar e começar do zero').addComponents(linha(new TextInputBuilder().setCustomId('v').setLabel('Digite o nome deste servidor').setPlaceholder(cortar(i.guild.name, 100)).setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(100))));
    }
    if (acao === 'criar' || acao === 'nome') {
      if (!s.modelo) return i.update(telaModelos(ctx, i, id));
      if (acao === 'nome' && (s.atual !== 'apagar' || i.user.id !== i.guild.ownerId || i.fields.getTextInputValue('v').trim() !== i.guild.name.trim())) return i.update(telaModelos(ctx, i, id, '⚠️ O nome não confere. Nada foi apagado.'));
      sessoes.delete(id); await i.update({ content: 'Começando…', embeds: [], components: [] });
      return ctx.comTrava(i.guildId, 'modelo de servidor', () => criarModelo(ctx, i, s));
    }
    if (acao === 'fechar') {
      sessoes.delete(id); await i.update({ content: 'Fechando…', embeds: [], components: [] }); const op = { ...s.fechar, ate: s.fechar.duracao ? ctx.agora() + s.fechar.duracao : null };
      if (fechado(ctx, i.guildId)) throw new Error('O servidor já está fechado.');
      const r = await ctx.comTrava(i.guildId, 'fechar o servidor', () => fechar(ctx, i.guild, op, (x) => i.editReply(x).catch(() => {})));
      await ctx.log(i.guild, TIPOS_FECHAR[op.tipo].titulo, `**Por:** <@${i.user.id}>\n**Canais escondidos:** ${r.n}`, 'grave');
      return i.editReply({ content: '', embeds: [ctx.embed(TIPOS_FECHAR[op.tipo].titulo, [`Escondi ${plural(r.n, 'canal', 'canais')}. Os membros só veem <#${r.l.canal}>.`, ...r.erros.slice(0, 10).map((e) => `⚠️ Continua visível: ${e}`), 'Para voltar: `/servidor reabrir`.'].join('\n'), r.erros.length ? 'aviso' : 'ok')] });
    }
    if (acao === 'copiar') {
      const c = s.copiar; sessoes.delete(id); await i.update({ content: 'Copiando…', embeds: [], components: [] });
      const [de, para] = await Promise.all([c.de, c.para].map((x) => i.guild.members.fetch(x).catch(() => null))); if (!de || !para) throw new Error('Uma das pessoas saiu do servidor.');
      const p = await planoPessoa(ctx, i.guild, i.member, de, para, c.igual, c.canais);
      if (guardarOps([p.dar.map((r) => r.id), p.tirar.map((r) => r.id), p.ops]) !== c.visto) throw new Error('Os cargos mudaram desde a prévia. Use o comando de novo.');
      const r = await aplicarPessoa(ctx, i.guild, para, p.dar.map((x) => x.id), p.tirar.map((x) => x.id), p.ops, `Cargos copiados de ${de.user.tag} por ${i.user.tag}`);
      const cid = Number(ctx.db.run('INSERT INTO servidor_copias (guild, usuario, dados, criado_em) VALUES (?, ?, ?, ?)', i.guildId, para.id, guardarOps({ dar: r.dar, tirar: r.tirar, ops: r.ops }), ctx.agora()).lastInsertRowid);
      const texto = [`${para} recebeu: ${listaCargos(r.dar)}`, c.igual && `Perdeu: ${listaCargos(r.tirar)}`, r.ops.length && `Permissões pessoais copiadas em ${plural(new Set(r.ops.map((o) => o.canal)).size, 'canal', 'canais')}.`, ...r.erros.slice(0, 10).map((e) => `⚠️ ${e}`)].filter(Boolean).join('\n');
      await ctx.log(i.guild, 'Cargos copiados', `**De:** ${de}\n**Por:** <@${i.user.id}>\n${texto}`, 'aviso');
      return i.editReply({ content: '', embeds: [ctx.embed('Cargos copiados', texto, r.erros.length ? 'aviso' : 'ok')], components: [linha(botao(`cdes:${cid}`, 'Desfazer', ButtonStyle.Danger))] });
    }
  },
  eventos: {
    async channelCreate(ctx, canal) { // canal criado com o servidor fechado também nasce escondido
      const l = canal.guild && fechado(ctx, canal.guild.id); if (!l || canal.id === l.canal || ctx.ocupado(canal.guild.id) || ficha(ctx, canal.guild.id, canal.id)) return;
      await esconder(ctx, canal, 'fechado', equipe(ctx, canal.guild), true, l.autor);
    },
    async channelDelete(ctx, canal) { if (canal.guild) ctx.db.run('DELETE FROM servidor_ocultos WHERE guild = ? AND canal = ? AND que = ?', canal.guild.id, canal.id, 'fechado'); },
  },
  tarefas: [{ cada: MIN, async fn(ctx) {
    for (const l of ctx.db.all("SELECT guild, canal FROM servidor_ocultos WHERE que = 'desfazer'")) { const guild = ctx.client.guilds.cache.get(l.guild); if (!guild?.available || ctx.ocupado(l.guild)) continue; const c = guild.channels.cache.get(l.canal); if (c) await mostrar(ctx, c).catch(() => {}); else ctx.db.run('DELETE FROM servidor_ocultos WHERE guild = ? AND canal = ?', l.guild, l.canal); }
    for (const l of ctx.db.all('SELECT * FROM servidor_fechado WHERE ate IS NOT NULL AND ate <= ?', ctx.agora())) {
      const guild = ctx.client.guilds.cache.get(l.guild); if (!guild?.available || ctx.ocupado(l.guild)) continue;
      const r = await ctx.comTrava(l.guild, 'reabrir o servidor', () => reabrir(ctx, guild, null)).catch((e) => ({ erros: [e.message] }));
      if (r.erros.length && fechado(ctx, l.guild)) { ctx.db.run('UPDATE servidor_fechado SET ate = ? WHERE guild = ?', ctx.agora() + HORA, l.guild); await ctx.alertar(guild, 'Não consegui reabrir o servidor', `${r.erros.slice(0, 5).join('\n')}\n\nTento de novo em 1 hora, ou use \`/servidor reabrir\`.`, 'grave'); }
    }
    ctx.db.run('DELETE FROM servidor_copias WHERE criado_em < ?', ctx.agora() - 30 * DIA);
  } }],
  preparar(ctx) {
    ctx.fechado = (gid) => Boolean(fechado(ctx, gid)); ctx.canalArquivado = (gid, id) => ficha(ctx, gid, id)?.que === 'arquivo' || ctx.cfg(gid, 'servidor').categoriasArquivo.includes(id);
    // Guarda no arquivo os canais que não são do bot nem do Discord. Categoria que ficar vazia sai.
    ctx.canaisDoBot = (guild) => preservados(ctx, guild); ctx.arquivarCanal = (canal, autor, motivo) => arquivar(ctx, canal, autor, motivo); ctx.desarquivarCanal = (canal) => desarquivar(ctx, canal);
    ctx.arquivarAntigos = async (guild, autor, motivo, dizer, ficam = new Set()) => {
      const velhos = antigos(ctx, guild).filter((c) => !ficam.has(c.id)); const erros = []; let n = 0; const l = velhos.filter((c) => c.type !== C.GuildCategory);
      for (const [k, c] of l.entries()) { if (k % 5 === 4) await dizer(`Arquivando… ${k + 1} de ${l.length}`); try { await arquivar(ctx, c, autor, motivo); n++; } catch (e) { erros.push(`${c.name}: ${explicar(e)}`); } }
      for (const c of velhos.filter((x) => x.type === C.GuildCategory)) if (!ctx.cfg(guild.id, 'servidor').categoriasArquivo.includes(c.id) && !ctx.excecoes.canaisDe(guild).some((x) => x.parentId === c.id)) await c.delete(motivo).catch((e) => erros.push(`${c.name}: ${e.message}`));
      return { n, erros };
    };
    ctx.bus.on('idsTrocados', ({ guild, mapa }) => {
      const t = (x) => mapa.get(x) ?? x;
      for (const l of ctx.db.all('SELECT canal, estado, pai FROM servidor_ocultos WHERE guild = ?', guild.id)) ctx.db.run('UPDATE OR REPLACE servidor_ocultos SET canal = ?, estado = ?, pai = ? WHERE guild = ? AND canal = ?', t(l.canal), JSON.stringify(JSON.parse(l.estado).map((a) => ({ ...a, id: t(a.id) }))), l.pai && t(l.pai), guild.id, l.canal);
      const f = fechado(ctx, guild.id); if (f) ctx.db.run('UPDATE servidor_fechado SET canal = ? WHERE guild = ?', t(f.canal), guild.id);
      ctx.salvarCfg(guild.id, 'servidor', { categoriasArquivo: ctx.cfg(guild.id, 'servidor').categoriasArquivo.map(t) });
    });
  },
  MODELOS, textoModelo,
};
