// /montar-servidor: cria categorias, canais e cargos, e já liga cada parte do bot no canal certo. Só preenche o que está vazio.
const { SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle: B, StringSelectMenuBuilder, ChannelSelectMenuBuilder, RoleSelectMenuBuilder, ChannelType: C, PermissionFlagsBits: P } = require('discord.js');
const { randomBytes } = require('node:crypto');
const { MIN, DIA, cortar, explicar } = require('../nucleo/util');
const { simples } = require('../nucleo/nomes');
const { TODOS_CARGOS, CARGOS_EQUIPE, cargosDe, ESTILOS, regrasDe, CONHECE, CONHECE_CATEGORIA, CONHECE_CARGO, planta } = require('../nucleo/planta-servidor');
const { PRONTOS: NIVEIS } = require('../nucleo/niveis-prontos');
const { eLimite } = require('../nucleo/limite'); const V18 = require('../nucleo/verificacao-regras');

const linha = (...c) => new ActionRowBuilder().addComponents(...c); const botao = (id, rotulo, estilo = B.Secondary) => new ButtonBuilder().setCustomId(`mt:${id}`).setLabel(rotulo).setStyle(estilo);
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const soma = (l) => l.reduce((a, p) => a | P[p], 0n);
const PODER = { mod: soma(['KickMembers', 'ModerateMembers', 'ManageMessages', 'ManageNicknames', 'ManageThreads', 'MoveMembers', 'MuteMembers', 'ViewAuditLog']), ajudante: soma(['ModerateMembers']),
  gerente: soma(['ManageChannels', 'ManageMessages', 'ManageNicknames', 'ManageThreads', 'ManageGuildExpressions', 'CreateGuildExpressions', 'ManageEvents', 'CreateEvents', 'KickMembers', 'BanMembers', 'ModerateMembers', 'MoveMembers', 'MuteMembers', 'DeafenMembers', 'ViewAuditLog']), 'mod-call': soma(['ModerateMembers', 'MoveMembers', 'MuteMembers']), anfitriao: soma(['CreateEvents']),
  semAdmin: soma(['ManageGuild', 'ManageChannels', 'ManageRoles', 'ManageMessages', 'ManageNicknames', 'ManageThreads', 'ManageWebhooks', 'KickMembers', 'BanMembers', 'ModerateMembers', 'MoveMembers', 'MuteMembers', 'ViewAuditLog', 'MentionEveryone']) };
const sessoes = new Map(); const manterViva = (id, d) => { clearTimeout(d.t); d.t = setTimeout(() => sessoes.delete(id), 14 * MIN).unref(); };
const nova = (d) => { const id = randomBytes(5).toString('hex'); sessoes.set(id, d); manterViva(id, d); return id; };
const chave = (s, texto) => simples(s, texto).normalize('NFC').trim().toLowerCase();
const enxergo = (c) => Boolean(c.permissionsFor(c.guild.members.me)?.has(c.type === C.GuildVoice ? [P.ViewChannel, P.Connect] : P.ViewChannel));
// Com a verificação ligada, @everyone não vê quase nada: "todos" passa a ser quem se verificou. Sem isso, a montagem não reconheceria os canais e criaria outros.
const contextos = new WeakMap(); const membros = (g) => { const v = contextos.get(g.client)?.verif(g.id); return (v?.ativo && g.roles.cache.get(v.verificadoId)) || g.roles.everyone; };
const publico = (c) => [c.guild.roles.everyone, membros(c.guild)].some((r) => c.permissionsFor(r)?.has(P.ViewChannel));
const nomeCanal = (c, emojis) => (emojis && c.emoji ? `${c.emoji}・${c.nome}` : c.nome);

// ---------- reconhecer o que já existe ----------
const limpo = (t, texto) => chave(t, texto).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
// 3: nome igual. 2: outro nome comum. 1: contém o nome (a pessoa deve conferir). 0: nada a ver.
function parecido(nome, certo, outros) {
  const n = limpo(nome, true); const alvo = limpo(certo); if (!n) return 0; if (n === alvo) return 3; const l = outros.split(' '); if (l.includes(n)) return 2;
  return [alvo, ...l].some((x) => x.length >= 4 && `-${n}-`.includes(`-${x}-`)) ? 1 : 0;
}
const TEXTO = [C.GuildText, C.GuildAnnouncement]; const TRAVADOS = new Set(['reg-geral', 'alertas', 'admin', 'mod']); // sem estes, o resto não funciona
const forte = (r) => r.permissions.any([P.Administrator, P.ManageGuild, P.KickMembers, P.BanMembers, P.ModerateMembers]);

/**
 * Compara a planta com o servidor. Em cada canal e cargo: existe (o que será usado), como ('escolha', 'ligado', 3, 2 ou 1) e nao (a pessoa dispensou).
 * Um canal que todos veem nunca é aproveitado como canal da equipe. s.mapa e s.cargos guardam o que a pessoa escolheu: um ID, 'novo' ou 'nao'.
 */
function planejar(ctx, guild, s) {
  // O que o bot não enxerga não entra na conta: tentar usar daria erro no meio do caminho.
  const todos = ctx.excecoes.canaisDe(guild).filter((c) => !ctx.canalArquivado?.(guild.id, c.id)); const canais = todos.filter((c) => enxergo(c)); const doBot = ctx.canaisDoBot(guild); const mapa = s.mapa ?? {}; const quais = s.cargos ?? {}; const desenho = planta(s.estilo, s.light);
  const livres = [...guild.roles.cache.values()].filter((r) => r.id !== guild.id && !r.managed && r.id !== ctx.cfg(guild.id, 'geral').cargoQuarentena).sort((a, b) => b.comparePositionTo(a)); const cargosUsados = new Set(Object.values(quais));
  const lista = cargosDe(s.estilo, s.light); const deOutro = (c, r) => lista.some((o) => o.id !== c.id && limpo(o.nome) === limpo(r.name));
  const serveCargo = (c, r) => !deOutro(c, r) && (CARGOS_EQUIPE.includes(c.id) ? forte(r) || limpo(r.name) === limpo(c.nome) : !ctx.problemaCargoLivre(guild, r));
  const cargos = lista.map((c) => {
    if (quais[c.id] === 'nao') return { ...c, nao: true }; if (quais[c.id] === 'novo') return { ...c, nome: livres.some((r) => chave(r.name) === chave(c.nome)) ? `${c.nome} (novo)` : c.nome };
    if (quais[c.id]) { const r = guild.roles.cache.get(quais[c.id]); return r ? { ...c, existe: r, como: 'escolha' } : c; }
    let melhor = null; for (const r of livres) { if (cargosUsados.has(r.id) || !serveCargo(c, r)) continue; const n = parecido(r.name, c.nome, CONHECE_CARGO[c.id]); if (n >= 2 && n > (melhor?.n ?? 0)) melhor = { r, n }; }
    if (!melhor && c.id === 'admin') { const r = livres.find((x) => !cargosUsados.has(x.id) && x.permissions.has(P.Administrator, false) && !/dono|propriet|owner|bot/.test(limpo(x.name))); if (r) melhor = { r, n: 1 }; }
    if (!melhor) return c; cargosUsados.add(melhor.r.id); return { ...c, existe: melhor.r, como: melhor.n };
  });
  // Junta todas as combinações possíveis e fica primeiro com as mais certas, para "logs-mensagens" não ir parar no registro geral.
  const usados = new Set(Object.values(mapa)); const pares = []; const achado = new Map();
  for (const cat of desenho) for (const c of cat.canais) {
    if (mapa[c.id]) continue; const ligado = c.liga?.map(([m, k]) => canais.find((x) => x.id === ctx.cfg(guild.id, m)[k])); if (ligado?.length && ligado.every(Boolean)) { achado.set(c.id, { canal: ligado[0], como: 'ligado' }); usados.add(ligado[0].id); continue; }
    for (const x of canais) { if (!(c.voz ? x.type === C.GuildVoice : TEXTO.includes(x.type)) || publico(x) === (cat.tipo === 'privada')) continue; const n = parecido(x.name, c.nome, CONHECE[c.id]?.[1] ?? ''); if (n) pares.push({ c, x, n, junto: x.parent && parecido(x.parent.name, cat.nome, CONHECE_CATEGORIA[cat.id] ?? '') ? 1 : 0 }); }
  }
  for (const p of pares.sort((a, b) => b.n - a.n || b.junto - a.junto || a.x.rawPosition - b.x.rawPosition)) if (!achado.has(p.c.id) && !usados.has(p.x.id)) { achado.set(p.c.id, { canal: p.x, como: p.n }); usados.add(p.x.id); }
  const catsUsadas = new Set();
  const cats = desenho.map((cat) => {
    const privada = cat.tipo === 'privada'; const opcoes = canais.filter((c) => c.type === C.GuildCategory && !catsUsadas.has(c.id)).map((c) => ({ c, n: parecido(c.name, cat.nome, CONHECE_CATEGORIA[cat.id] ?? '') })).filter((x) => x.n >= 2).sort((a, b) => b.n - a.n); const serve = opcoes.find((x) => publico(x.c) !== privada)?.c; if (serve) catsUsadas.add(serve.id);
    // Já existe uma categoria "Equipe" aberta a todos: cria outra, com nome diferente, em vez de pôr conversa privada nela.
    const nome = serve ? serve.name : `${s.emojis ? `${cat.emoji} ` : ''}${cat.nome}${opcoes.some((x) => x.n === 3) ? (privada ? ' (privada)' : ' 2') : ''}`;
    return { ...cat, nome, existe: serve, canais: cat.canais.map((c) => {
      const m = mapa[c.id]; if (m === 'nao') return { ...c, nao: true }; if (m === 'novo') return c; if (m) { const x = guild.channels.cache.get(m); return x ? { ...c, existe: x, como: 'escolha' } : c; }
      const a = achado.get(c.id); return a ? { ...c, existe: a.canal, como: a.como } : c;
    }) };
  });
  // Os canais que não têm uma função na planta: sugere onde ficam. Dentro de uma categoria da própria pessoa, ficam onde estão.
  const emUso = new Set(cats.flatMap((c) => c.canais).map((c) => c.existe?.id).filter(Boolean)); const outros = canais.filter((c) => c.type !== C.GuildCategory && !emUso.has(c.id) && !doBot.has(c.id) && c.parentId !== undefined && !c.isThread?.()).map((c) => {
    const pai = c.parent; const jaNa = cats.find((x) => x.existe && x.existe.id === pai?.id); let id = 'fica'; const voz = [C.GuildVoice, C.GuildStageVoice].includes(c.type);
    if (!pai && s.atual !== 'arquivar') id = !publico(c) ? (/log|registro/.test(limpo(c.name)) ? 'registros' : /adm|dono|diretor/.test(limpo(c.name)) ? 'administracao' : 'equipe') : voz ? 'voz' : (cats.find((x) => x.tipo === 'aberta' && x.id !== 'voz' && x.id !== 'comunidade' && parecido(c.name, x.nome, CONHECE_CATEGORIA[x.id] ?? ''))?.id ?? 'comunidade');
    const escolhido = s.lugar?.[c.id]; const ate = escolhido ?? id; return { canal: c, para: ate === jaNa?.id ? 'fica' : ate, escolhido: Boolean(escolhido) };
  });
  // Canal com função conhecida, mas fora da categoria certa.
  const mover = s.organizar === false ? [] : [...cats.flatMap((cat) => cat.canais.filter((c) => c.existe && c.como !== 'ligado' && c.existe.parentId !== cat.existe?.id).map((c) => ({ canal: c.existe, para: cat.id }))), ...outros.filter((o) => o.para !== 'fica').map((o) => ({ canal: o.canal, para: o.para }))].filter((m, k, l) => l.findIndex((x) => x.canal.id === m.canal.id) === k);
  const criar = cats.flatMap((c) => c.canais).filter((c) => !c.existe && !c.nao); const usaCat = (c) => c.canais.some((x) => !x.existe && !x.nao) || mover.some((m) => m.para === c.id);
  return { cegos: todos.filter((c) => !enxergo(c)), cargos, cats, outros, mover, usaCat, novos: criar.length, categorias: cats.filter((c) => !c.existe && usaCat(c)).length, cargosNovos: cargos.filter((c) => !c.existe && !c.nao).length };
}
// Mesmo formato do "Criar em lote", que já cuida de permissões, limites e do desfazer.
function textoLote(plano, emojis) {
  const nomes = Object.fromEntries(plano.cargos.filter((c) => !c.nao).map((c) => [c.id, c.existe?.name ?? c.nome])); const l = plano.cargos.filter((c) => !c.existe && !c.nao).map((c) => `@ ${c.nome} #${c.cor}${c.separado ? ' | separado' : ''}`); const escrevem = [nomes.mod, nomes.gerente, nomes.admin].filter(Boolean).join(', ');
  for (const cat of plano.cats) {
    const novos = cat.canais.filter((c) => !c.existe && !c.nao); if (!plano.usaCat(cat)) continue;
    l.push(`[${cat.nome}]${cat.ver ? ` | ver: ${cat.ver.map((x) => nomes[x]).filter(Boolean).join(', ')}` : ''}${cat.leitura ? ' | escrever: ninguém' : cat.tipo === 'leitura' ? ` | escrever: ${escrevem}` : ''}`);
    for (const c of novos) l.push([`${c.voz ? '🔊' : '#'} ${nomeCanal(c, emojis)}`, c.leitura && `escrever: ${escrevem}`, c.topico && `tópico: ${c.topico}`, c.lento && `lento: ${c.lento}s`, c.limite && `limite: ${c.limite}`].filter(Boolean).join(' | '));
  }
  return l.join('\n');
}

function tela(ctx, i, sid, aviso) {
  const s = sessoes.get(sid); const p = planejar(ctx, i.guild, s); const usa = p.cargos.filter((c) => c.existe);
  const canais = p.cats.map((c) => `**${c.nome}**${c.tipo === 'privada' ? ` 🔒 só ${c.ver.map((x) => p.cargos.find((q) => q.id === x)).filter((q) => q && !q.nao).map((q) => q.existe?.name ?? q.nome).join(', ')}` : c.tipo === 'leitura' ? ' · só a equipe escreve' : ''}\n${c.canais.filter((x) => !x.nao).map((x) => (x.existe ? `♻️ <#${x.existe.id}>` : x.voz ? `${x.nome} (voz)` : `#${x.nome}`)).join(' · ')}`).join('\n');
  const t = [aviso, canais, `**Cargos:** ${p.cargos.filter((c) => !c.nao).map((c) => (c.existe ? `♻️ ${c.existe}` : c.nome)).join(' · ')}${s.niveis === 'nenhum' ? '' : ` · 12 de nível (${NIVEIS[s.niveis].nome})`}${p.cargos[0].existe || p.cargos[0].nao || !i.guild.members.me.permissions.has(P.Administrator) ? '' : '\n-# O cargo Administrador nasce com poder total. Ninguém recebe sozinho: você escolhe a quem dar.'}`, `**Cria:** ${plural(p.categorias, 'categoria', 'categorias')}, ${plural(p.novos, 'canal', 'canais')} e ${plural(p.cargosNovos, 'cargo', 'cargos')}. ♻️ já existe e será usado.${p.mover.length ? `\n**Muda de categoria:** ${plural(p.mover.length, 'canal', 'canais')}, com as mesmas permissões.` : ''}`,
    p.cats.some((c) => c.canais.some((x) => x.como === 1)) && '❓ Reconheci alguns canais só por parte do nome. Toque em **Conferir** antes de montar.',
    p.cegos.length && `⚠️ **Não enxergo ${plural(p.cegos.length, 'canal', 'canais')}:** ${cortar(p.cegos.map((c) => `<#${c.id}>`).join(' '), 500)}\nPara eu aproveitar, libere "Ver canal" para o meu cargo neles (na categoria basta) e abra este comando de novo. Senão, crio outros.`,
    ESTILOS[s.estilo].interacao && '📣 **Tags:** cada um escolhe as suas em #cargos. Ninguém consegue marcá-las à mão: só o `/chamar`, com tempo de espera.',
    s.light ? '**Light:** só o necessário para rodar. As boas-vindas saem no #geral, e todos os registros vão para um canal só. Aniversários, sugestões, destaques, ranking automático e atendimento ficam para quando você quiser: é só ligar ou rodar a versão completa.\n**Já tem canais demais?** Isto não tira os que o bot usa. Para reduzir, use `/servidor enxugar`.' : '**Já deixa funcionando:** boas-vindas, regras, denúncias, aniversários, sugestões, destaques, ranking, cargo ao entrar, menu de cargos, registros separados, anti-spam, anti-nuke, quarentena e atendimento.',
    'Também liga no servidor o filtro de mídia do Discord, a verificação média e as notificações só por menção, e tira o @everyone de quem não é da equipe.',
    ctx.verif(i.guildId)?.ativo ? '✅ A verificação +18 já está ligada e continua igual.' : s.verificar ? '🔞 **Verificação +18: sim.** Todos, **inclusive quem já está aqui**, só veem os canais depois de entrar na call de verificação. Quem chegar é marcado e recebe o passo a passo.' : '🔞 **Verificação +18: não.** Servidor adulto? Mude no botão abaixo.',
    s.atual === 'arquivar' ? '**Canais antigos sem função aqui:** vão para o arquivo, com o histórico. Voltam com `/canal desarquivar`.' : 'Nada é apagado, e o que você já configurou não muda.',
    usa.some((c) => CARGOS_EQUIPE.includes(c.id)) && `⚠️ Quem já tem ${usa.filter((c) => CARGOS_EQUIPE.includes(c.id)).map((c) => `${c.existe}`).join(', ')} passa a ser da equipe para o bot. Confira antes.`].filter(Boolean).join('\n\n');
  const menu = (id, ops) => linha(new StringSelectMenuBuilder().setCustomId(`mt:${id}:${sid}`).addOptions(ops));
  return { content: '', allowedMentions: { parse: [] }, embeds: [ctx.embed(`Montar o servidor${s.light ? ' · versão light' : ''} (nada foi alterado)`, t, 'aviso')], components: [
    menu('estilo', Object.entries(ESTILOS).map(([value, e]) => ({ value, label: `Estilo: ${e.nome}`, description: e.para, default: value === s.estilo }))),
    menu('niveis', [...Object.entries(NIVEIS).map(([value, e]) => ({ value, label: `Cargos de nível: ${e.nome}`, default: value === s.niveis })), { value: 'nenhum', label: 'Cargos de nível: nenhum', default: s.niveis === 'nenhum' }]),
    linha(botao(`light:${sid}`, `Versão: ${s.light ? 'light' : 'completa'}`, s.light ? B.Primary : B.Secondary), botao(`conf:${sid}`, 'Conferir canais e cargos', B.Primary), botao(`org:${sid}`, `Organizar os outros (${p.outros.length})`), ...(ctx.verif(i.guildId) ? [] : [botao(`verif:${sid}`, `Verificação +18: ${s.verificar ? 'sim' : 'não'}`, s.verificar ? B.Primary : B.Secondary)])),
    linha(botao(`montar:${sid}`, 'Montar tudo', B.Success), botao(`emojis:${sid}`, `Emojis nos nomes: ${s.emojis ? 'sim' : 'não'}`, s.emojis ? B.Primary : B.Secondary), botao(`atual:${sid}`, `Canais antigos: ${s.atual === 'manter' ? 'manter' : 'arquivar'}`, s.atual === 'manter' ? B.Secondary : B.Primary), botao(`x:${sid}`, 'Cancelar'))] };
}
// ---------- telas de conferir ----------
const COMO = { escolha: 'você escolheu', ligado: 'já configurado no bot', 3: 'achei pelo nome', 2: 'achei pelo nome', 1: '❓ parecido, confira' };
const situacao = (x, marca) => (x.nao ? '🚫 não usar' : x.existe ? `♻️ ${marca} · ${COMO[x.como]}` : '➕ criar novo');
const buscar = (p, id) => p.cats.flatMap((c) => c.canais.map((x) => ({ ...x, cat: c }))).find((x) => x.id === id);
function telaConferir(ctx, i, sid, aviso) {
  const s = sessoes.get(sid); const p = planejar(ctx, i.guild, s); const g = s.grupo ?? 'inicio'; const grupos = [...p.cats.map((c) => ({ id: c.id, nome: `${c.emoji} ${c.nome.replace(/^\S+ (?=[A-ZÀ-Ý])/, '')}` })), { id: 'cargos', nome: '🎭 Cargos' }]; const cat = p.cats.find((c) => c.id === g);
  const itens = cat ? cat.canais.map((x) => ({ id: x.id, nome: x.nome, faz: CONHECE[x.id][0], sit: situacao(x, `<#${x.existe?.id}>`), item: x })) : p.cargos.map((x) => ({ id: x.id, nome: x.nome, faz: x.para, sit: situacao(x, `${x.existe}`), item: x }));
  const t = `${aviso ? `${aviso}\n\n` : ''}Veja se acertei. Para trocar, escolha o item no segundo menu.\n\n${itens.map((x) => `**${x.nome}** · ${x.faz}\n${x.sit}`).join('\n\n')}`;
  return { content: '', allowedMentions: { parse: [] }, embeds: [ctx.embed(`Conferir: ${cat ? cat.nome : 'Cargos'}`, t, 'aviso')], components: [
    linha(new StringSelectMenuBuilder().setCustomId(`mt:grupo:${sid}`).addOptions(grupos.map((x) => ({ value: x.id, label: cortar(x.nome, 100), default: x.id === g || (!cat && x.id === 'cargos') })))),
    linha(new StringSelectMenuBuilder().setCustomId(`mt:item:${sid}`).setPlaceholder('Trocar…').addOptions(itens.map((x) => ({ value: x.id, label: x.nome, description: cortar(`${x.item.nao ? 'Não usar' : x.item.existe ? `Usa: ${x.item.existe.name}` : 'Vou criar'} · ${x.faz}`, 100) })))), linha(botao(`volta:${sid}`, 'Voltar para a prévia', B.Success))] };
}
function telaItem(ctx, i, sid, id, aviso) {
  const s = sessoes.get(sid); const p = planejar(ctx, i.guild, s); const cargo = p.cargos.find((c) => c.id === id); const x = cargo ?? buscar(p, id); const privada = x.cat?.tipo === 'privada'; const tem = x.existe?.id;
  const seletor = cargo ? new RoleSelectMenuBuilder().setPlaceholder('Já tenho este cargo: escolher') : new ChannelSelectMenuBuilder().setPlaceholder('Já tenho este canal: escolher').setChannelTypes(...(x.voz ? [C.GuildVoice] : TEXTO)); seletor.setCustomId(`mt:usar:${sid}:${id}`); if (tem) { if (cargo) seletor.setDefaultRoles(tem); else seletor.setDefaultChannels(tem); }
  const t = [aviso, `**O que faz:** ${cargo ? cargo.para : CONHECE[id][0]}`, `**Agora:** ${situacao(x, cargo ? `${x.existe}` : `<#${tem}>`)}`, privada && '🔒 Só a equipe pode ver este canal. Se escolher um que todos veem, eu recuso.', cargo && CARGOS_EQUIPE.includes(id) && '⚠️ Quem tiver este cargo passa a ser da equipe para o bot.'].filter(Boolean).join('\n\n');
  return { content: '', allowedMentions: { parse: [] }, embeds: [ctx.embed(`${cargo ? 'Cargo' : 'Canal'}: ${x.nome}`, t, 'aviso')], components: [linha(seletor), linha(botao(`novo:${sid}:${id}`, 'Criar um novo'), ...(TRAVADOS.has(id) ? [] : [botao(`nao:${sid}:${id}`, 'Não quero este')]), ...((cargo ? s.cargos : s.mapa)[id] ? [botao(`auto:${sid}:${id}`, 'Deixar o bot achar')] : []), botao(`conf:${sid}`, 'Voltar', B.Success))] };
}
// Canal que todos veem não vira canal da equipe, e cargo com poder não vira cargo de qualquer um.
function problemaEscolha(ctx, guild, p, id, valor) {
  const c = TODOS_CARGOS.find((x) => x.id === id);
  if (c) { const r = guild.roles.cache.get(valor); if (!r || r.id === guild.id || r.managed) return 'Esse cargo não serve: é do Discord ou de um bot.'; if (Object.entries(p.cargos).some(([, x]) => x.id !== id && x.como === 'escolha' && x.existe?.id === valor)) return 'Você já usou esse cargo em outro item.'; if (CARGOS_EQUIPE.includes(id)) return null; const x = ctx.problemaCargoLivre(guild, r); return x ? `${r} não serve: ${x}. Qualquer pessoa receberia esse cargo.` : null; }
  const x = buscar(p, id); const canal = guild.channels.cache.get(valor); if (!canal || ctx.canalArquivado?.(guild.id, canal.id)) return 'Esse canal não está disponível.'; if (!enxergo(canal)) return `Não enxergo ${canal}. Libere "Ver canal" para o meu cargo nele.`; if (x.cat.tipo === 'privada' && publico(canal)) return `Todos conseguem ver ${canal}. Escolha um canal privado ou deixe eu criar.`; if (x.cat.tipo !== 'privada' && !publico(canal)) return `Os membros não conseguem ver ${canal}. Escolha outro ou deixe eu criar.`; return null;
}
const POR_PAGINA = 20;
function telaOutros(ctx, i, sid, aviso) {
  const s = sessoes.get(sid); const p = planejar(ctx, i.guild, s); const total = Math.max(1, Math.ceil(p.outros.length / POR_PAGINA)); s.pg = Math.min(Math.max(0, s.pg ?? 0), total - 1); const l = p.outros.slice(s.pg * POR_PAGINA, (s.pg + 1) * POR_PAGINA); const nome = (o) => (o.para === 'fica' ? `fica em ${o.canal.parent ? `**${o.canal.parent.name}**` : 'nenhuma categoria'}` : `vai para **${p.cats.find((c) => c.id === o.para)?.nome}**`); const alvo = l.find((o) => o.canal.id === s.alvo);
  const t = !p.outros.length ? 'Todos os seus canais já têm uma função na prévia.' : `${s.atual === 'arquivar' ? '⚠️ **Canais antigos: arquivar** está ligado. Os que **ficam** vão para o arquivo; os que mudam de categoria, não.\n\n' : ''}Estes canais não têm uma função na planta. Sugiro um lugar pelo nome e por quem consegue ver.\n\n${l.map((o) => `${o.canal.id === s.alvo ? '▸ ' : ''}<#${o.canal.id}> ${publico(o.canal) ? '' : '🔒 '}→ ${nome(o)}`).join('\n')}`;
  const comp = []; if (l.length) comp.push(linha(new StringSelectMenuBuilder().setCustomId(`mt:alvo:${sid}`).setPlaceholder('Mudar o lugar de um canal…').addOptions(l.map((o) => ({ value: o.canal.id, label: cortar(o.canal.name, 100), default: o.canal.id === s.alvo })))));
  if (alvo) comp.push(linha(new StringSelectMenuBuilder().setCustomId(`mt:lugar:${sid}`).setPlaceholder(cortar(`Para onde vai ${alvo.canal.name}?`, 150)).addOptions([{ value: 'fica', label: 'Deixar onde está', default: alvo.para === 'fica' }, ...p.cats.map((c) => ({ value: c.id, label: cortar(c.nome, 100), description: c.tipo === 'privada' ? 'Só a equipe vai ver' : undefined, default: alvo.para === c.id }))])));
  comp.push(linha(...(total > 1 ? [botao(`pg:${sid}:-1`, '◀').setDisabled(!s.pg), botao(`pg:${sid}:1`, '▶').setDisabled(s.pg >= total - 1)] : []), botao(`mover:${sid}`, `Mudar canais de categoria: ${s.organizar === false ? 'não' : 'sim'}`, s.organizar === false ? B.Secondary : B.Primary), botao(`volta:${sid}`, 'Voltar para a prévia', B.Success)));
  return { content: '', allowedMentions: { parse: [] }, embeds: [ctx.embed(`Organizar os outros canais${total > 1 ? ` · ${s.pg + 1} de ${total}` : ''}`, `${aviso ? `${aviso}\n\n` : ''}${t}`, 'aviso')], components: comp };
}
const barrado = (i, ctx) => (!i.memberPermissions.has(P.Administrator) ? 'Só administradores.' : ctx.cfg(i.guildId, 'geral').soDono && i.user.id !== i.guild.ownerId ? 'Neste servidor, só o dono muda as configurações.' : null);

// O que a pessoa respondeu da outra vez, para rodar de novo sem repetir o trabalho nem criar o que ela dispensou. Canal ou cargo apagado sai da lista.
function lembradas(ctx, guild) {
  const u = ctx.cfg(guild.id, 'montagem').ultimo; if (!u) return { mapa: {}, cargos: {} }; const so = (o, onde) => Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => v === 'nao' || onde.has(v)));
  return { estilo: ESTILOS[u.estilo] ? u.estilo : 'comunidade', light: Boolean(u.light), emojis: u.emojis !== false, niveis: NIVEIS[u.niveis] ? u.niveis : 'nenhum', mapa: so(u.mapa, guild.channels.cache), cargos: so(u.cargos, guild.roles.cache) };
}
// ---------- quando o Discord pausa a criação ----------
// O que falta fica no banco. "antes": IDs que já existiam, para saber o que foi o bot que criou. "passos": painéis já publicados, para não repetir.
const pendenteDe = (ctx, gid) => { const l = ctx.db.get('SELECT * FROM montagem_pendente WHERE guild = ?', gid); return l && { ...l, dados: JSON.parse(l.dados) }; };
const guardarPendente = (ctx, gid, estado, ate, dados) => ctx.db.run('INSERT OR REPLACE INTO montagem_pendente (guild, estado, ate, avisos, dados) VALUES (?, ?, ?, 0, ?)', gid, estado, ate, JSON.stringify(dados));
const quando = (ms) => `<t:${Math.ceil(ms / 1000)}:F> (<t:${Math.ceil(ms / 1000)}:R>)`;
// Um lugar que só a equipe vê. Sem nenhum, manda no privado de quem começou.
async function avisarAdmins(ctx, guild, d, titulo, texto, comBotao) {
  const g = ctx.cfg(guild.id, 'geral'); const eu = guild.members.me; const adm = [...guild.channels.cache.values()].filter((c) => c.type === C.GuildText && limpo(c.name) === 'comandos-admin').map((c) => c.id); const payload = { embeds: [ctx.embed(titulo, texto, 'aviso')], components: comBotao ? [linha(botao('seguir', 'Continuar a montagem', B.Success))] : [] };
  for (const id of [d.s.mapa?.['adm-comandos'], ...adm, g.canalAlertas, g.canalLogs, d.onde]) { const c = guild.channels.cache.get(id); if (!c?.isTextBased() || publico(c) || !c.permissionsFor(eu)?.has([P.ViewChannel, P.SendMessages, P.EmbedLinks])) continue; if (await c.send({ ...payload, content: `<@${d.autor}>`, allowedMentions: { users: [d.autor] } }).catch(() => null)) return true; }
  const u = await ctx.client.users.fetch(d.autor).catch(() => null); return u ? ctx.dm(u, guild, { embeds: payload.embeds }) : false; // no privado o botão não saberia de qual servidor se trata
}
// Aponta cada item da planta para o que o bot criou na primeira parte.
function reencontrar(guild, s, antes) {
  const mapa = { ...s.mapa }; const cargos = { ...s.cargos }; const meu = (x, l) => !l.includes(x.id);
  for (const c of cargosDe(s.estilo, s.light)) { if (cargos[c.id] && cargos[c.id] !== 'novo') continue; const r = guild.roles.cache.find((x) => meu(x, antes.cargos) && !x.managed && [c.nome, `${c.nome} (novo)`].includes(x.name)); if (r) cargos[c.id] = r.id; }
  for (const cat of planta(s.estilo, s.light)) for (const c of cat.canais) { if (mapa[c.id] && mapa[c.id] !== 'novo') continue; const n = nomeCanal(c, s.emojis).normalize('NFC'); const x = guild.channels.cache.find((y) => meu(y, antes.canais) && (c.voz ? y.type === C.GuildVoice : TEXTO.includes(y.type)) && y.name.normalize('NFC') === (c.voz ? n : n.toLowerCase()) && publico(y) === (cat.tipo !== 'privada')); if (x) mapa[c.id] = x.id; }
  const so = (o, onde) => Object.fromEntries(Object.entries(o).filter(([, v]) => v === 'nao' || v === 'novo' || onde.has(v))); return { mapa: so(mapa, guild.channels.cache), cargos: so(cargos, guild.roles.cache) };
}
async function continuar(ctx, i) {
  const { guild } = i; const p = pendenteDe(ctx, guild.id); if (!p) return i.editReply('Não há montagem pela metade neste servidor. Para começar, use `/montar-servidor criar`.');
  if (ctx.ocupado(guild.id)) return i.editReply('Já há uma operação em andamento neste servidor. Espere terminar.'); if (p.ate > ctx.agora()) return i.editReply(`⏳ O Discord ainda não liberou. Dá para continuar em ${quando(p.ate)}. Eu aviso a administração na hora.`);
  const { s, antes } = p.dados; await i.editReply('Continuando de onde parou…'); return ctx.comTrava(guild.id, 'montar o servidor', () => montar(ctx, i, { ...s, ...reencontrar(guild, s, antes), atual: 'manter', pendente: p.dados }));
}
async function lembrar(ctx) {
  for (const l of ctx.db.all("SELECT guild FROM montagem_pendente WHERE estado = 'espera' AND ate <= ?", ctx.agora())) {
    const guild = ctx.client.guilds.cache.get(l.guild); const p = pendenteDe(ctx, l.guild); if (ctx.agora() - p.ate > 30 * DIA) { ctx.db.run('DELETE FROM montagem_pendente WHERE guild = ?', l.guild); continue; }
    if (!guild || guild.available === false || p.avisos >= 2 || (p.avisos === 1 && ctx.agora() < p.ate + DIA)) continue; ctx.db.run('UPDATE montagem_pendente SET avisos = avisos + 1 WHERE guild = ?', l.guild); // na hora, e mais uma vez no dia seguinte
    await avisarAdmins(ctx, guild, p.dados, 'Já dá para continuar a montagem', `${p.dados.reinicio ? 'O bot foi desligado no meio da montagem do servidor.' : 'O Discord liberou o bot para criar o que faltou.'}\n\nToque em **Continuar** ou use \`/montar-servidor continuar\`. Vale para qualquer administrador${ctx.cfg(guild.id, 'geral').soDono ? ', mas neste servidor só o dono muda configurações' : ''}. O que já está pronto não se repete.`, true);
  }
}
const UMA_VEZ = new Set(['Regras', 'Menu de cargos', 'Aniversários', 'Sugestões', 'Ranking', 'Cargos de nível', 'Cargo ao entrar', 'Tags de conversa', 'Tags de jogos', 'Painel das chamadas']);

async function montar(ctx, i, s) {
  const primeira = !s.pendente; try { return await montarTudo(ctx, i, s); } catch (e) { if (primeira) ctx.db.run('DELETE FROM montagem_pendente WHERE guild = ?', i.guildId); else guardarPendente(ctx, i.guildId, 'espera', ctx.agora(), s.pendente); throw e; }
}
async function montarTudo(ctx, i, s) {
  const { guild } = i; const eu = guild.members.me; const motivo = `Montar servidor: ${i.user.tag}`; const feito = []; const erros = []; const dizer = (x) => i.editReply({ content: x, embeds: [], components: [] }).catch(() => {});
  const falta = [['ManageChannels', 'Gerenciar canais'], ['ManageRoles', 'Gerenciar cargos'], ['ViewChannel', 'Ver canais'], ['SendMessages', 'Enviar mensagens'], ['EmbedLinks', 'Inserir links']].filter(([p]) => !eu.permissions.has(P[p])).map(([, n]) => n); if (falta.length) throw new Error(`Falta no meu cargo: ${falta.join(', ')}.`);
  if (ctx.fechado?.(guild.id)) throw new Error('O servidor está fechado. Use `/servidor reabrir` antes.');
  const dados = s.pendente ?? { autor: i.user.id, onde: i.channelId, s: { estilo: s.estilo, light: Boolean(s.light), niveis: s.niveis, emojis: s.emojis, mapa: s.mapa, cargos: s.cargos, lugar: s.lugar, organizar: s.organizar, verificar: Boolean(s.verificar) }, antes: { canais: [...guild.channels.cache.keys()], cargos: [...guild.roles.cache.keys()] }, passos: [] };
  // O /servidor limpar só chama de "criado pelo bot" o que está anotado aqui.
  const anotar = (ids) => { for (const id of ids) ctx.db.run('INSERT OR IGNORE INTO montagem_criados VALUES (?, ?, ?, ?)', guild.id, id, s.estilo, ctx.agora()); };
  const meuCanal = (c) => !dados.antes.canais.includes(c.id); const meuCargo = (r) => !dados.antes.cargos.includes(r.id); dados.reinicio = false; guardarPendente(ctx, guild.id, 'rodando', 0, dados);
  const tentar = async (nome, fn) => { if (UMA_VEZ.has(nome) && dados.passos.includes(nome)) return; try { const r = await fn(); if (UMA_VEZ.has(nome)) { dados.passos.push(nome); guardarPendente(ctx, guild.id, 'rodando', 0, dados); } if (r) feito.push(...[r].flat()); } catch (e) { erros.push(`${nome}: ${explicar(e)}`); } };
  const espera = (d) => { if (d.majorParameter === guild.id && d.timeToReset > 5000 && d.timeToReset <= 90_000) dizer(`O Discord pediu uma pausa de ${Math.ceil(d.timeToReset / 1000)} segundos. Continuo sozinho.`); }; ctx.client.rest.on('rateLimited', espera); try { return await fazer(); } finally { ctx.client.rest.off('rateLimited', espera); }
  async function fazer() {
  if (!s.pendente) await dizer('Guardando um backup da estrutura atual…');
  if (!s.pendente) try { const b = await ctx.backup.salvar(guild, { origem: 'manual', autor: i.user.id, nome: 'antes de montar o servidor' }); if (b?.id) ctx.backup.proteger(guild.id, b.id); } catch (e) { if (s.atual === 'arquivar') throw new Error(`Não consegui guardar o backup, então não mexi em nada: ${e.message}`); erros.push(`Backup: ${e.message}`); }
  const plano = planejar(ctx, guild, s); const ficam = new Set([...plano.cats.flatMap((c) => [c.existe?.id, ...c.canais.map((x) => x.existe?.id)]), ...plano.mover.map((m) => m.canal.id)].filter(Boolean));
  if (s.atual === 'arquivar') await tentar('Arquivar', async () => { const r = await ctx.arquivarAntigos(guild, i.user.id, motivo, dizer, ficam); erros.push(...r.erros.slice(0, 5)); return `${plural(r.n, 'canal antigo arquivado', 'canais antigos arquivados')}`; });
  const texto = textoLote(plano, s.emojis);
  if (texto) { await dizer('Criando cargos e canais…'); const p = ctx.lote.interpretar(guild, texto); if (p.erros.length) throw new Error(`Não criei os canais: ${p.erros.map((e) => e.erro).slice(0, 4).join('; ')}`); const r = await ctx.lote.criar(guild, p.itens, motivo, dizer); erros.push(...r.erros); anotar(r.ids); if (r.feitos) feito.push(`${plural(r.feitos, 'item criado', 'itens criados')}`); if (r.adiados && ctx.limitado(guild.id)) return pausar(r.adiados, r.feitos); }
  // Reencontra o que foi criado. Só preenche opção vazia: quem já escolheu um canal não perde a escolha.
  const cargo = Object.fromEntries(plano.cargos.filter((c) => !c.nao).map((c) => [c.id, c.existe ?? guild.roles.cache.find((r) => !r.managed && r.name === c.nome)])); const canal = {}; const novos = new Set();
  for (const cat of plano.cats) { const pai = cat.existe ?? guild.channels.cache.find((c) => c.type === C.GuildCategory && c.name === cat.nome); if (pai) ctx.db.run('INSERT OR REPLACE INTO montagem_categorias VALUES (?, ?, ?)', guild.id, pai.id, cat.tipo); canal[`[${cat.id}`] = pai;
    for (const c of cat.canais) { if (c.nao) continue; const n = nomeCanal(c, s.emojis); const x = c.existe ?? guild.channels.cache.find((y) => y.parentId === pai?.id && y.name.normalize('NFC') === (c.voz ? n : n.toLowerCase()).normalize('NFC')); if (!x) continue; canal[c.id] = x; if (!c.existe || meuCanal(x)) novos.add(c.id); } }
  await tentar('Poderes dos cargos', async () => {
    const posso = ctx.excecoes.posso(guild); const dar = { admin: eu.permissions.has(P.Administrator) ? P.Administrator : PODER.semAdmin & posso, mod: PODER.mod & posso, ajudante: PODER.ajudante & posso, gerente: PODER.gerente & posso, 'mod-call': PODER['mod-call'] & posso, anfitriao: PODER.anfitriao & posso };
    for (const c of plano.cargos) if (dar[c.id] && !c.nao && cargo[c.id] && (!c.existe || (meuCargo(c.existe) && !c.existe.permissions.bitfield))) await cargo[c.id].setPermissions(dar[c.id], motivo);
    const g = ctx.cfg(guild.id, 'geral'); const equipe = CARGOS_EQUIPE.map((x) => cargo[x]?.id).filter(Boolean); ctx.salvarCfg(guild.id, 'geral', { cargosStaff: [...new Set([...g.cargosStaff, ...equipe])], ...(!guild.channels.cache.has(g.categoriaStaff) && canal['[equipe'] ? { categoriaStaff: canal['[equipe'].id } : {}) });
    return null;
  });
  // O que a pessoa escolheu nesta tela vale mais que a configuração antiga. "ligados": canais que passaram a ter função agora, e por isso ganham o painel.
  const ligados = new Set(novos);
  for (const cat of plano.cats) for (const c of cat.canais) { const quis = Boolean(s.mapa[c.id]); if (c.nao) { for (const [m, k] of c.liga ?? []) if (ctx.cfg(guild.id, m)[k]) ctx.salvarCfg(guild.id, m, { [k]: null }); continue; } if (c.id === 'cargos' && c.como === 'escolha') ligados.add('cargos'); for (const [m, k] of c.liga ?? []) { const antes = ctx.cfg(guild.id, m)[k]; if (canal[c.id] && antes !== canal[c.id].id && (quis || !guild.channels.cache.has(antes))) { ctx.salvarCfg(guild.id, m, { [k]: canal[c.id].id, ...(k === 'vozCanal' ? { voz: true } : {}) }); ligados.add(c.id); } } }
  await tentar('Acesso do bot', async () => { const pede = [P.ViewChannel, P.SendMessages, P.EmbedLinks]; for (const cat of plano.cats) for (const c of cat.canais) if (c.existe && !c.voz && c.liga && !c.existe.permissionsFor(eu)?.has(pede)) await c.existe.permissionOverwrites.edit(eu.id, { ViewChannel: true, SendMessages: true, EmbedLinks: true }, { type: 1, reason: motivo }).catch(() => erros.push(`Não consigo escrever em ${c.existe}. Libere "Ver canal" e "Enviar mensagens" para o meu cargo`)); });
  if (plano.mover.length) await tentar('Organizar', async () => {
    await dizer('Colocando cada canal na categoria certa…'); let n = 0;
    for (const m of plano.mover) { const pai = canal[`[${m.para}`]; const x = guild.channels.cache.get(m.canal.id); if (!pai || !x || x.parentId === pai.id) continue; const fechar = publico(x) && !publico(pai); await x.setParent(pai.id, { lockPermissions: fechar, reason: motivo }).then(() => n++, (e) => erros.push(`${x.name}: ${explicar(e)}`)); } // vai para a área da equipe: fecha. Nos outros casos, as permissões não mudam
    return n ? `${plural(n, 'canal mudou', 'canais mudaram')} de categoria` : null;
  });
  await dizer('Ligando as proteções…');
  await tentar('Quarentena', async () => { await ctx.garantirQuarentena(guild); const f = ctx.furosQuarentena(guild.id); if (f.length) erros.push(`Quarentena: não consigo esconder ${f.length} canais`); });
  await tentar('Canais da equipe', async () => { await ctx.garantirStaff(guild); });
  for (const m of ctx.modulos.values()) if (m.instalar && !(s.light && m.nome === 'atendimento')) await tentar(m.titulo, async () => { await m.instalar(guild, ctx); });
  feito.push(`Proteções, denúncias${s.light ? '' : ', atendimento'} e registros ligados`);
  await tentar('Marcações', async () => { const n = await ctx.corrigirMarcacoes(guild, i.user.id); return n ? `${plural(n, 'permissão de @everyone corrigida', 'permissões de @everyone corrigidas')}` : null; });
  await tentar('Cargo ao entrar', async () => {
    const c = ctx.cfg(guild.id, 'cargos'); const mud = {}; for (const [k, r] of [['autoPessoas', cargo.membro], ['autoBots', cargo.bots]]) if (r && !c[k].length) { const p = ctx.problemaCargoLivre(guild, r); if (p) erros.push(`${r.name}: ${p}`); else mud[k] = [r.id]; } if (!Object.keys(mud).length) return null; ctx.salvarCfg(guild.id, 'cargos', mud);
    if (mud.autoPessoas && guild.memberCount <= 200 && !ctx.verif(guild.id)?.ativo) { await dizer('Dando o cargo Membro a quem já está aqui…'); const l = [...(await guild.members.fetch({ time: 20_000 })).values()].filter((m) => !m.user.bot && !m.pending && !m.roles.cache.has(cargo.membro.id) && !ctx.emQuarentena(guild.id, m.id)); let n = 0; for (const m of l) if (await m.roles.add(cargo.membro, motivo).then(() => true, () => false)) n++; return `Cargo ao entrar ligado, e ${plural(n, 'pessoa recebeu', 'pessoas receberam')} **Membro**`; }
    return 'Cargo ao entrar ligado para quem chegar a partir de agora';
  });
  await dizer('Publicando regras, painéis e menu de cargos…'); let nRegras = null;
  if (novos.has('regras')) await tentar('Regras', async () => { nRegras = await ctx.anuncioDoBot(guild, { canal: canal.regras.id, titulo: 'Regras do servidor', texto: regrasDe(s.estilo, s.verificar || ctx.verif(guild.id)?.ativo), cor: 'azul', autor: i.user.id }); });
  if (ligados.has('cargos') && plano.cargos.some((c) => c.menu && cargo[c.id])) await tentar('Menu de cargos', async () => { await ctx.menuCargosPronto(guild, { canal: canal.cargos.id, titulo: 'Quer ser avisado de quê?', texto: 'Escolha o que você quer receber.', cargos: plano.cargos.filter((c) => c.menu).map((c) => cargo[c.id]).filter(Boolean) }); });
  const tags = plano.cargos.filter((c) => c.tag && !c.nao && cargo[c.id]); if (tags.length) {
    // Tag que a pessoa tirou com /chamadas remover não volta: só entram as que nasceram agora ou, na primeira vez, todas.
    for (const c of tags) if (ligados.has('chamar-gente') || !c.existe || meuCargo(c.existe)) await tentar(`Tag ${c.nome}`, async () => { ctx.chamadas.registrar(guild, [{ cargo: cargo[c.id], tipo: c.tag, vagas: c.vagas, noite: c.noite }]); });
    const emMenu = new Set(ctx.db.all('SELECT cargos FROM cargos_menus WHERE guild = ?', guild.id).flatMap((x) => JSON.parse(x.cargos)));
    for (const [nome, titulo, texto, l] of [['Tags de conversa', 'Quem pode te chamar?', 'Escolha para que você topa ser chamado. Para sair, é só desmarcar.', tags.filter((c) => c.tag !== 'jogo')], ['Tags de jogos', 'O que você joga?', 'Você é marcado quando alguém chamar para o jogo.', tags.filter((c) => c.tag === 'jogo')]]) if (canal.cargos && l.length && !l.some((c) => emMenu.has(cargo[c.id].id))) await tentar(nome, async () => { await ctx.menuCargosPronto(guild, { canal: canal.cargos.id, titulo, texto, cargos: l.map((c) => cargo[c.id]) }); });
    if (ligados.has('chamar-gente')) await tentar('Painel das chamadas', async () => { const c = ctx.cfg(guild.id, 'chamar'); ctx.salvarCfg(guild.id, 'chamar', { ativo: true, cargosAnfitriao: [...new Set([...c.cargosAnfitriao, ...(cargo.anfitriao ? [cargo.anfitriao.id] : [])])] }); await ctx.chamadas.painel(canal['chamar-gente']); return `${tags.length} tags e o \`/chamar\` ligados`; });
  }
  for (const [m, id] of [['eventos', 'eventos'], ['sorteios', 'sorteios']]) if (cargo[id] && !guild.roles.cache.has(ctx.cfg(guild.id, m).cargo)) ctx.salvarCfg(guild.id, m, { cargo: cargo[id].id });
  if (ligados.has('aniversarios')) await tentar('Aniversários', async () => { await ctx.painelAniversarios(canal.aniversarios); });
  if (ligados.has('sugestoes')) await tentar('Sugestões', async () => { await ctx.painelSugestoes(canal.sugestoes); });
  if (ligados.has('niveis')) await tentar('Ranking', async () => { await ctx.painelRanking(guild, canal.niveis); });
  if (s.niveis !== 'nenhum') await tentar('Cargos de nível', async () => { const antes = new Set(guild.roles.cache.keys()); const r = await ctx.niveisProntos(i, s.niveis, Boolean(s.pendente)).finally(() => anotar([...guild.roles.cache.keys()].filter((id) => !antes.has(id)))); return r ? `12 cargos de nível: ${NIVEIS[s.niveis].nome}` : null; });
  // Por último: só depois de tudo criado os canais podem se fechar para quem não se verificou.
  if (s.verificar && !ctx.verif(guild.id)) await tentar('Verificação +18', async () => { await dizer('Ligando a verificação +18…'); await guild.members.fetch({ time: 20_000 }).catch(() => {}); const e = await V18.configurar(guild, { prazo: 48, acao: 'lembrar', limitado: false }, (x) => ctx.salvarVerif(guild.id, x)); return `Verificação +18 ligada: quem chegar é recebido em <#${e.textoId}>`; });
  if (eu.permissions.has(P.ManageGuild)) await tentar('Opções do servidor', async () => {
    const m = {}; if (guild.verificationLevel < 2) m.verificationLevel = 2; if (guild.explicitContentFilter < 2) m.explicitContentFilter = 2; if (guild.defaultMessageNotifications !== 1) m.defaultMessageNotifications = 1; if (!guild.afkChannelId && canal.ausente) { m.afkChannel = canal.ausente.id; m.afkTimeout = 900; } if (!Object.keys(m).length) return null; await guild.edit({ ...m, reason: motivo }); return 'Opções de segurança do servidor ajustadas';
  });
  ctx.salvarCfg(guild.id, 'montagem', { ultimo: { estilo: s.estilo, light: Boolean(s.light), niveis: s.niveis, emojis: s.emojis, mapa: dados.s.mapa, cargos: dados.s.cargos } });
  const semPoder = cargo.admin && meuCargo(cargo.admin) && !eu.permissions.has(P.Administrator);
  const depois = [semPoder && 'O cargo **Administrador** nasceu sem a permissão Administrador, porque eu não a tenho. Dê a ele à mão, senão ele não usa `/config`.', `Dê a quem for da equipe: ${['gerente', 'mod', 'mod-call', 'ajudante'].filter((x) => cargo[x]).map((x) => `**${cargo[x].name}**`).join(', ')}.`, cargo.anfitriao && `Escolha 2 ou 3 pessoas animadas para **${cargo.anfitriao.name}**: elas puxam conversa e esperam menos no \`/chamar\`.`, ligados.has('chamar-gente') && 'Faltou um jogo? Crie a tag com `/chamadas criar`.', nRegras && `Leia as regras em ${canal.regras} e mude com \`/anuncio editar numero:${nRegras}\`.`, 'Deixe o meu cargo acima dos cargos da equipe, senão o anti-nuke não funciona.', 'Canal novo criado dentro de uma categoria já nasce com as permissões dela.', 'Personalize a mensagem de entrada em `/boas-vindas`.'].filter(Boolean);
  const falta = ctx.limitado(guild.id); if (falta) { guardarPendente(ctx, guild.id, 'espera', falta, dados); for (let k = erros.length - 1; k >= 0; k--) if (eLimite(erros[k])) erros.splice(k, 1); erros.unshift(`**Trabalho limitado pelo Discord.** Falta pouca coisa: dá para continuar em ${quando(falta)}, com \`/montar-servidor continuar\`. Eu aviso a administração`); } else ctx.db.run('DELETE FROM montagem_pendente WHERE guild = ?', guild.id);
  if (novos.has('adm-comandos') && !dados.passos.includes('proximos')) { dados.passos.push('proximos'); if (falta) guardarPendente(ctx, guild.id, 'espera', falta, dados); } else novos.delete('adm-comandos');
  if (novos.has('adm-comandos')) await canal['adm-comandos'].send({ embeds: [ctx.embed('Próximos passos', depois.map((x, k) => `**${k + 1}.** ${x}`).join('\n'))], allowedMentions: { parse: [] } }).catch(() => {});
  const rel = ctx.embed(erros.length ? 'Servidor montado, com avisos' : 'Servidor montado', cortar([...feito.map((x) => `✅ ${x}`), ...erros.slice(0, 10).map((x) => `⚠️ ${cortar(x, 200)}`), '', '**Agora:**', ...depois.map((x) => `• ${x}`), '', ...(s.light ? ['-# Para reduzir os canais que já existiam: `/servidor enxugar`.'] : []), '-# Para tirar o que foi criado: `/servidor limpar`. Para voltar canais ao lugar de antes, use o backup em `/backup listar`.'].join('\n'), 4000), erros.length ? 'aviso' : 'ok');
  await i.editReply({ content: '', embeds: [rel], components: [] }).catch(() => avisarAdmins(ctx, guild, dados, rel.data.title, rel.data.description, false)); /* a resposta expira em 15 minutos */ await ctx.log(guild, 'Servidor montado', `**Estilo:** ${ESTILOS[s.estilo].nome}${s.light ? ' (light)' : ''}\n**Por:** <@${i.user.id}>\n${feito.map((x) => `✅ ${x}`).join('\n')}${erros.length ? `\n${erros.slice(0, 15).map((x) => `⚠️ ${cortar(x, 200)}`).join('\n')}` : ''}`, erros.length ? 'aviso' : 'ok');
  }
  // Faltam canais ou cargos da planta. Não liga o resto agora: com metade dos canais, cada parte do bot criaria os seus, repetidos.
  async function pausar(faltam, fez) {
    const ate = ctx.limitado(guild.id); guardarPendente(ctx, guild.id, 'espera', ate, dados); const outros = erros.filter((x) => !eLimite(x));
    const t = `O Discord pausou a criação de canais e cargos neste servidor. É um limite dele, e não do bot.\n\n**Criei agora:** ${plural(fez, 'item', 'itens')}\n**Faltam:** ${plural(faltam, 'item', 'itens')}, e depois ligar as proteções, os painéis e os registros\n**Libera em:** ${quando(ate)}\n\nNa hora, eu aviso a administração. Para seguir, use \`/montar-servidor continuar\`: vale para qualquer administrador, e nada se repete. Para deixar como está, \`/montar-servidor desistir\`. **Não apague o que já foi criado.**${outros.length ? `\n\n${outros.slice(0, 5).map((x) => `⚠️ ${cortar(x, 200)}`).join('\n')}` : ''}`;
    await i.editReply({ content: '', embeds: [ctx.embed('Trabalho limitado pelo Discord', t, 'aviso')], components: [] }).catch(() => {}); await avisarAdmins(ctx, guild, dados, 'Trabalho limitado pelo Discord', t, false);
  }
}

// Canal criado ou movido para uma categoria montada. O aplicativo já copia as permissões; bots e o "arrastar" nem sempre, e aí um canal da equipe nasceria aberto.
async function conferirCanal(ctx, canal) {
  if (!canal.guild || !canal.parentId || !canal.permissionOverwrites || ctx.ocupado(canal.guild.id) || ctx.fechado?.(canal.guild.id)) return; const l = ctx.db.get('SELECT tipo FROM montagem_categorias WHERE guild = ? AND categoria = ?', canal.guild.id, canal.parentId); const pai = canal.parent; if (!l || !pai) return;
  const vazou = l.tipo === 'privada' && !publico(pai) && publico(canal); const semNada = canal.permissionOverwrites.cache.size === 0 && pai.permissionOverwrites.cache.size > 0; if (!vazou && !semNada) return;
  await canal.lockPermissions(); if (vazou) await ctx.alertar(canal.guild, 'Canal da equipe estava aberto', `${canal} foi posto em **${pai.name}**, mas todos conseguiam ver. Copiei as permissões da categoria.`);
}

module.exports = {
  nome: 'montagem', titulo: 'Montar servidor', prefixo: 'mt', descricao: 'Cria o servidor completo e liga cada parte do bot no canal certo.', padrao: { ultimo: null }, campos: [],
  validarCfg: () => ({ ultimo: undefined }), // IDs deste servidor não servem em outro
  esquema: 'CREATE TABLE IF NOT EXISTS montagem_criados (guild TEXT, id TEXT, estilo TEXT, em INTEGER, PRIMARY KEY (guild, id)) WITHOUT ROWID; CREATE TABLE IF NOT EXISTS montagem_categorias (guild TEXT, categoria TEXT, tipo TEXT, PRIMARY KEY (guild, categoria)); CREATE TABLE IF NOT EXISTS montagem_pendente (guild TEXT PRIMARY KEY, estado TEXT, ate INTEGER, avisos INTEGER, dados TEXT);',
  comandos: [{ dados: new SlashCommandBuilder().setName('montar-servidor').setDescription('Cria o servidor completo: canais, cargos, registros e tudo do bot já ligado')
    .addSubcommand((x) => x.setName('criar').setDescription('Mostra uma prévia e monta o servidor').addStringOption((o) => o.setName('versao').setDescription('Completa ou só o necessário').addChoices({ name: 'completa', value: 'completa' }, { name: 'light', value: 'light' }))).addSubcommand((x) => x.setName('continuar').setDescription('Termina uma montagem que o Discord limitou no meio')).addSubcommand((x) => x.setName('desistir').setDescription('Esquece o que faltou montar. O que já foi criado fica')), permissao: 'admin',
    executar(i, ctx) { const nao = barrado(i, ctx); const sub = i.options.getSubcommand(); if (!nao && sub === 'desistir') { if (ctx.ocupado(i.guildId)) return i.editReply('A montagem está em andamento. Espere terminar.'); return i.editReply(ctx.db.run('DELETE FROM montagem_pendente WHERE guild = ?', i.guildId).changes ? '✅ Esqueci o que faltava. Os canais e cargos já criados continuam. Para tirar, use `/estrutura` > **Desfazer última**.' : 'Não há montagem pela metade neste servidor.'); }
      if (!nao && (sub === 'continuar' || pendenteDe(ctx, i.guildId))) return continuar(ctx, i); return i.editReply(nao ?? tela(ctx, i, nova({ autor: i.user.id, guild: i.guildId, estilo: 'comunidade', niveis: 'plantao', emojis: true, atual: 'manter', lugar: {}, organizar: true, ...lembradas(ctx, i.guild), ...({ light: { light: true, niveis: 'nenhum' }, completa: { light: false } })[i.options.getString('versao')] }))); } }],
  async componente(i, ctx) {
    const [, acao, sid] = i.customId.split(':'); const nao = barrado(i, ctx); if (nao) return i.reply({ content: nao, flags: 64 });
    if (acao === 'seguir') { await i.deferReply({ flags: 64 }); if (!pendenteDe(ctx, i.guildId)) await i.message.edit({ components: [] }).catch(() => {}); return continuar(ctx, i); }
    const s = sessoes.get(sid); if (!s || s.autor !== i.user.id || s.guild !== i.guildId) return i.update({ content: 'Esta tela expirou. Use `/montar-servidor criar` de novo.', embeds: [], components: [] });
    if (acao === 'x') { sessoes.delete(sid); return i.update({ content: 'Cancelado. Nada foi alterado.', embeds: [], components: [] }); }
    manterViva(sid, s); const id = i.customId.split(':')[3]; const eCargo = TODOS_CARGOS.some((c) => c.id === id); const conhecido = eCargo || Object.hasOwn(CONHECE, id ?? ''); const onde = eCargo ? s.cargos : s.mapa;
    if (acao === 'conf') return i.update(telaConferir(ctx, i, sid)); if (acao === 'grupo') { [s.grupo] = i.values; return i.update(telaConferir(ctx, i, sid)); } if (acao === 'item') { const p = planejar(ctx, i.guild, s); const [q] = i.values; return i.update(p.cats.some((c) => c.canais.some((x) => x.id === q)) || p.cargos.some((x) => x.id === q) ? telaItem(ctx, i, sid, q) : telaConferir(ctx, i, sid)); }
    if (['usar', 'novo', 'nao', 'auto'].includes(acao)) {
      if (!conhecido || (acao === 'nao' && TRAVADOS.has(id))) return i.update(telaConferir(ctx, i, sid)); if (acao === 'usar') { const p = problemaEscolha(ctx, i.guild, planejar(ctx, i.guild, s), id, i.values[0]); if (p) return i.update(telaItem(ctx, i, sid, id, `⚠️ ${p}`)); } if (acao === 'auto') delete onde[id]; else onde[id] = acao === 'usar' ? i.values[0] : acao; return i.update(telaConferir(ctx, i, sid, '✅ Anotado.'));
    }
    if (acao === 'org') { s.alvo = null; return i.update(telaOutros(ctx, i, sid)); } if (acao === 'alvo') { [s.alvo] = i.values; return i.update(telaOutros(ctx, i, sid)); } if (acao === 'pg') { s.pg = (s.pg ?? 0) + (id === '1' ? 1 : -1); s.alvo = null; return i.update(telaOutros(ctx, i, sid)); } if (acao === 'mover') { s.organizar = !s.organizar; return i.update(telaOutros(ctx, i, sid)); }
    if (acao === 'lugar') { if (s.alvo) s.lugar[s.alvo] = i.values[0]; return i.update(telaOutros(ctx, i, sid, '✅ Anotado.')); }
    if (acao === 'estilo' && ESTILOS[i.values[0]]) { s.estilo = i.values[0]; const quer = Boolean(ESTILOS[s.estilo].interacao) && !ctx.verif(i.guildId); if (quer !== Boolean(s.autoVerif)) { s.autoVerif = quer; s.verificar = quer; } } if (acao === 'niveis' && (NIVEIS[i.values[0]] || i.values[0] === 'nenhum')) [s.niveis] = i.values; if (acao === 'emojis') s.emojis = !s.emojis; if (acao === 'light') { s.light = !s.light; s.niveis = s.light ? 'nenhum' : 'plantao'; s.grupo = 'inicio'; } if (acao === 'verif') s.verificar = !s.verificar; if (acao === 'atual') s.atual = s.atual === 'manter' ? 'arquivar' : 'manter';
    if (acao !== 'montar') return i.update(tela(ctx, i, sid));
    if (ctx.ocupado(i.guildId)) throw new Error('Já há uma operação em andamento neste servidor. Espere terminar.');
    clearTimeout(s.t); sessoes.delete(sid); await i.update({ content: 'Começando…', embeds: [], components: [] }); return ctx.comTrava(i.guildId, 'montar o servidor', () => montar(ctx, i, s));
  },
  eventos: { channelCreate: conferirCanal, channelUpdate: (ctx, a, d) => (a.parentId !== d.parentId ? conferirCanal(ctx, d) : null), channelDelete(ctx, c) { if (c.guild) ctx.db.run('DELETE FROM montagem_categorias WHERE guild = ? AND categoria = ?', c.guild.id, c.id); } },
  tarefas: [{ cada: MIN, fn: lembrar }],
  // Desligou no meio: a administração é avisada e pode continuar.
  aoLigar(ctx) { for (const l of ctx.db.all("SELECT guild FROM montagem_pendente WHERE estado = 'rodando'")) { const p = pendenteDe(ctx, l.guild); guardarPendente(ctx, l.guild, 'espera', ctx.agora(), { ...p.dados, reinicio: true }); } },
  preparar(ctx) { contextos.set(ctx.client, ctx); ctx.bus.on('idsTrocados', ({ guild, mapa }) => { const q = pendenteDe(ctx, guild.id); if (q) ctx.db.run('UPDATE montagem_pendente SET dados = ? WHERE guild = ?', JSON.stringify(q.dados).replace(/\d{17,20}(?=")/g, (n) => mapa.get(n) ?? n), guild.id); const u = ctx.cfg(guild.id, 'montagem').ultimo; if (u) ctx.salvarCfg(guild.id, 'montagem', { ultimo: JSON.parse(JSON.stringify(u).replace(/\d{17,20}(?=")/g, (n) => mapa.get(n) ?? n)) }); for (const [de, para] of mapa) ctx.db.run('UPDATE OR REPLACE montagem_criados SET id = ? WHERE guild = ? AND id = ?', para, guild.id, de); for (const [de, para] of mapa) ctx.db.run('UPDATE OR REPLACE montagem_categorias SET categoria = ? WHERE guild = ? AND categoria = ?', para, guild.id, de); }); },
  _teste: { planejar, textoLote }, planejar, publico, membros, parecido, limpo, forte, nomeCanal,
};
