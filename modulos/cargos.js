// Cargos no dia a dia: dar e tirar (com prazo), cargo automático ao entrar e menus em que cada um escolhe os seus.
const { SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, RoleSelectMenuBuilder, UserSelectMenuBuilder, PermissionFlagsBits: P } = require('discord.js'); const { randomBytes } = require('node:crypto');
const { MIN, DIA, cortar, lerDuracao, textoDuracao, quando } = require('../nucleo/util');
const { problemaCargoSimples } = require('../nucleo/verificacao-regras');

const linha = (...c) => new ActionRowBuilder().addComponents(...c);
const semPing = { allowedMentions: { parse: [] } };
const espera = { ms: 3000 }; // dá tempo de a quarentena aparecer
const MAX_MENUS = 25;
const PODER = ['Administrator', 'ManageGuild', 'ManageRoles', 'ManageChannels', 'ManageMessages', 'ManageWebhooks', 'KickMembers', 'BanMembers', 'ModerateMembers', 'MoveMembers', 'MentionEveryone'];

// Para o que qualquer um recebe (menu e automático): nada com poder nem que fure a verificação.
const problemaLivre = (ctx, guild, r, autor) => (r.id === ctx.cfg(guild.id, 'geral').cargoQuarentena ? 'esse cargo é da quarentena' : problemaCargoSimples(r, guild, ctx.verif(guild.id), autor ?? { id: guild.ownerId }));
// Para /cargo: a equipe pode dar cargos com poder, desde que quem dá também tenha esse poder.
function problemaEquipe(ctx, guild, r, autor, dar) {
  const v = ctx.verif(guild.id);
  if (r.id === guild.id || r.managed) return 'o Discord não deixa dar nem tirar esse cargo';
  if (r.id === ctx.cfg(guild.id, 'geral').cargoQuarentena) return 'use `/punir quarentena` ou `/perdoar quarentena`';
  if (v && [v.verificadoId, v.limitadoId, v.botsId].includes(r.id)) return 'esse cargo pertence à verificação +18';
  if (!r.editable) return 'esse cargo está acima do meu';
  if (autor.id !== guild.ownerId && r.comparePositionTo(autor.roles.highest) >= 0) return 'esse cargo é igual ou maior que o seu';
  if (!dar) return null;
  if (!autor.permissions.has(P.Administrator) && autor.id !== guild.ownerId && PODER.some((p) => r.permissions.has(P[p], false) && !autor.permissions.has(P[p]))) return 'esse cargo tem poderes que você não tem';
  if (v && r.permissions.has(P.ViewChannel, false)) return 'esse cargo tem "Ver canais" e furaria a verificação';
  return null;
}

// ---- /cargo ----
async function comandoCargo(i, ctx) {
  const { guild } = i; const sub = i.options.getSubcommand();
  if (!ctx.ehStaff(i.member) || !i.memberPermissions.has(P.ManageRoles)) throw new Error('Você precisa da permissão **Gerenciar cargos** para isso.');
  if (sub === 'temporarios') {
    const l = ctx.db.all('SELECT * FROM cargos_temporarios WHERE guild = ? ORDER BY expira_em LIMIT 40', guild.id);
    return i.editReply({ embeds: [ctx.embed('Cargos com prazo', l.map((x) => `<@&${x.cargo}> de <@${x.usuario}> sai ${quando(x.expira_em, 'R')}`).join('\n') || 'Nenhum agora. Crie com `/cargo dar` e a opção `duracao`.')], ...semPing });
  }
  if (sub === 'varios') return comecarVarios(i, ctx);
  const dar = sub === 'dar'; const u = i.options.getUser('usuario'); const r = guild.roles.cache.get(i.options.getRole('cargo').id);
  const m = await guild.members.fetch(u.id).catch(() => null); if (!m) throw new Error('Essa pessoa não está no servidor.');
  const problema = problemaEquipe(ctx, guild, r, i.member, dar)
    ?? (ctx.emQuarentena(guild.id, m.id) ? 'essa pessoa está em quarentena' : null)
    ?? (i.user.id !== guild.ownerId && m.id !== i.user.id && m.roles.highest.comparePositionTo(i.member.roles.highest) >= 0 ? 'o cargo dessa pessoa é igual ou maior que o seu' : null);
  if (problema) throw new Error(`Não foi possível: ${problema}.`);
  const txt = i.options.getString('duracao'); const ms = txt ? lerDuracao(txt) : null;
  if (txt && !ms) throw new Error('Duração inválida. Exemplos: `2h`, `7d`, `1d12h`, `1mes`.');
  if (ms && ms < MIN) throw new Error('O prazo mínimo é de 1 minuto.');
  const motivo = i.options.getString('motivo')?.trim(); const tinha = m.roles.cache.has(r.id);
  if (!dar && !tinha) return i.editReply({ content: `<@${m.id}> não tem ${r}.`, ...semPing });
  const razao = cortar(`${i.user.tag}: ${motivo || (dar ? 'cargo dado' : 'cargo retirado')}`, 480);
  if (dar && !tinha) await m.roles.add(r, razao);
  if (!dar) await m.roles.remove(r, razao);
  if (dar && ms) ctx.db.run('INSERT OR REPLACE INTO cargos_temporarios VALUES (?, ?, ?, ?, ?)', guild.id, m.id, r.id, ctx.agora() + ms, i.user.id);
  else ctx.db.run('DELETE FROM cargos_temporarios WHERE guild = ? AND usuario = ? AND cargo = ?', guild.id, m.id, r.id); // sem prazo vira permanente
  const prazo = dar && ms ? ` por ${textoDuracao(ms)} (sai ${quando(ctx.agora() + ms, 'R')})` : '';
  await ctx.log(guild, dar ? 'Cargo dado' : 'Cargo retirado', `**Pessoa:** <@${m.id}> (\`${m.id}\`)\n**Cargo:** ${r}${prazo}\n**Por:** <@${i.user.id}>${motivo ? `\n**Motivo:** ${motivo}` : ''}`);
  return i.editReply({ content: dar ? `✅ <@${m.id}> ${tinha ? 'já tinha' : 'recebeu'} ${r}${prazo || (tinha ? ', agora sem prazo' : '')}.` : `✅ Tirei ${r} de <@${m.id}>.`, ...semPing });
}
// ---- várias pessoas de uma vez ----
const varios = new Map();
async function alvosVarios(ctx, guild, autor, s) {
  if (!await ctx.backup.garantirMembros(guild)) throw new Error('Não consegui carregar os membros. Tente de novo em um minuto.'); const r = guild.roles.cache.get(s.cargo); if (!r) throw new Error('O cargo não existe mais.'); const p = problemaEquipe(ctx, guild, r, autor, s.dar); if (p) throw new Error(`Não foi possível: ${p}.`);
  const base = s.pessoas ? s.pessoas.map((id) => guild.members.cache.get(id)).filter(Boolean) : [...guild.members.cache.values()].filter((m) => !m.user.bot && (!s.com || m.roles.cache.has(s.com))); const dono = autor.id === guild.ownerId; const vao = []; let ja = 0; let fora = 0;
  for (const m of base) if (m.roles.cache.has(r.id) === s.dar) ja++; else if (ctx.emQuarentena(guild.id, m.id) || (!dono && m.id !== autor.id && (m.id === guild.ownerId || m.roles.highest.comparePositionTo(autor.roles.highest) >= 0))) fora++; else vao.push(m); return { r, vao, ja, fora };
}
const telaPessoas = (id, s) => ({ content: `Quem ${s.dar ? 'recebe' : 'perde'} <@&${s.cargo}>? Escolha até 25 pessoas.`, embeds: [], ...semPing, components: [linha(new UserSelectMenuBuilder().setCustomId(`cg:vp:${id}`).setPlaceholder('Pessoas').setMinValues(1).setMaxValues(25))] });
async function telaVarios(ctx, i, id, s) {
  const { r, vao, ja, fora } = await alvosVarios(ctx, i.guild, i.member, s); s.n = vao.length; const poder = s.dar && PODER.some((p) => r.permissions.has(P[p], false));
  return { content: `**${s.dar ? 'Dar' : 'Tirar'}** ${r} ${s.dar ? 'para' : 'de'} **${vao.length} ${vao.length === 1 ? 'pessoa' : 'pessoas'}**${vao.length && vao.length <= 25 ? `: ${vao.map((m) => `${m}`).join(' ')}` : ''}.${ja ? `\n${ja} já ${s.dar ? 'têm' : 'não têm'} o cargo.` : ''}${fora ? `\n${fora} ficam de fora: em quarentena, ou com cargo igual ou maior que o seu.` : ''}${poder ? '\n🚨 **Esse cargo dá poder de moderação.** Confira a lista.' : ''}${vao.length > 200 ? '\nVai demorar alguns minutos.' : ''}`, embeds: [], ...semPing, components: [linha(new ButtonBuilder().setCustomId(`cg:vv:${id}`).setLabel(s.dar ? 'Dar' : 'Tirar').setStyle(s.dar ? ButtonStyle.Success : ButtonStyle.Danger).setDisabled(!vao.length), new ButtonBuilder().setCustomId(`cg:vx:${id}`).setLabel('Cancelar').setStyle(ButtonStyle.Secondary))] };
}
async function comecarVarios(i, ctx) {
  const com = i.options.getRole('com_cargo')?.id ?? null; const todos = i.options.getBoolean('todos') ?? false; const s = { autor: i.user.id, guild: i.guildId, cargo: i.options.getRole('cargo').id, dar: i.options.getString('acao') === 'dar', com: com === i.guildId ? null : com, pessoas: com || todos ? null : [] }; const id = randomBytes(5).toString('hex'); varios.set(id, s); setTimeout(() => varios.delete(id), 14 * MIN).unref();
  const r = i.guild.roles.cache.get(s.cargo); const p = problemaEquipe(ctx, i.guild, r, i.member, s.dar); if (p) throw new Error(`Não foi possível: ${p}.`); return i.editReply(s.pessoas ? telaPessoas(id, s) : await telaVarios(ctx, i, id, s));
}
async function componenteVarios(i, ctx, acao, id) {
  const s = varios.get(id); if (s && s.autor !== i.user.id) return i.reply({ content: 'Só quem usou o comando.', flags: 64 }); if (!s || s.guild !== i.guildId) return i.update({ content: 'Esta tela expirou. Use `/cargo varios` de novo.', components: [] }); if (!ctx.ehStaff(i.member) || !i.memberPermissions.has(P.ManageRoles)) return i.reply({ content: 'Você precisa da permissão **Gerenciar cargos**.', flags: 64 });
  if (acao === 'vx') { varios.delete(id); return i.update({ content: 'Cancelado. Nada mudou.', components: [] }); } if (acao === 'vp') { s.pessoas = i.values; await i.deferUpdate(); return i.editReply(await telaVarios(ctx, i, id, s)); }
  varios.delete(id); await i.update({ content: 'Trabalhando…', components: [], ...semPing }); const { r, vao } = await alvosVarios(ctx, i.guild, i.member, s); let n = 0; let falhou = 0;
  if (vao.length > s.n) return i.editReply('Entrou mais gente na lista desde a prévia. Use `/cargo varios` de novo.');
  for (const [k, m] of vao.entries()) { if (k % 20 === 19) await i.editReply(`Trabalhando… ${k + 1} de ${vao.length}`).catch(() => {}); if (ctx.emQuarentena(i.guildId, m.id)) { falhou++; continue; } await (s.dar ? m.roles.add(r, `Em lote: ${i.user.tag}`) : m.roles.remove(r, `Em lote: ${i.user.tag}`)).then(() => { n++; }, () => { falhou++; }); }
  await ctx.log(i.guild, s.dar ? 'Cargo dado a várias pessoas' : 'Cargo tirado de várias pessoas', `**Cargo:** ${r}\n**Pessoas:** ${n}\n**Por:** <@${i.user.id}>`); return i.editReply({ content: `✅ ${n} ${n === 1 ? 'pessoa' : 'pessoas'} ${s.dar ? 'com' : 'sem'} ${r}.${falhou ? ` ⚠️ Falhei com ${falhou}.` : ''}`, ...semPing }).catch(() => {});
}
async function vencerCargos(ctx) {
  for (const x of ctx.db.all('SELECT * FROM cargos_temporarios WHERE expira_em <= ?', ctx.agora())) {
    const guild = ctx.client.guilds.cache.get(x.guild); if (!guild?.available) continue;
    const fim = () => ctx.db.run('DELETE FROM cargos_temporarios WHERE guild = ? AND usuario = ? AND cargo = ?', x.guild, x.usuario, x.cargo);
    // Em quarentena, o cargo está guardado e voltaria depois do prazo.
    const q = ctx.db.get('SELECT cargos FROM quarentenas WHERE guild = ? AND usuario = ?', x.guild, x.usuario);
    if (q) ctx.db.run('UPDATE quarentenas SET cargos = ? WHERE guild = ? AND usuario = ?', JSON.stringify(JSON.parse(q.cargos).filter((id) => id !== x.cargo)), x.guild, x.usuario);
    try {
      const m = await guild.members.fetch(x.usuario).catch((e) => { if ([10007, 10013].includes(e.code)) return null; throw e; });
      if (m?.roles.cache.has(x.cargo) && guild.roles.cache.has(x.cargo)) {
        await m.roles.remove(x.cargo, 'Fim do prazo do cargo');
        await ctx.log(guild, 'Cargo com prazo retirado', `**Pessoa:** <@${x.usuario}>\n**Cargo:** <@&${x.cargo}>`);
      }
      fim();
    } catch (e) {
      console.error(`[${guild.name}] cargo com prazo: ${e.message}`);
      if (ctx.agora() - x.expira_em > DIA) { fim(); await ctx.alertar(guild, 'Cargo com prazo não retirado', `Tentei por 1 dia tirar <@&${x.cargo}> de <@${x.usuario}> e não consegui: ${e.message}. Tire à mão.`); }
    }
  }
}

// ---- cargo automático ----
const avisados = new Set();
async function darAutomaticos(ctx, m) {
  const { guild } = m; const chave = m.user.bot ? 'autoBots' : 'autoPessoas'; if (!ctx.cfg(guild.id, 'cargos')[chave].length) return;
  await require('../nucleo/medidas').pausa(espera.ms);
  const atual = guild.members.cache.get(m.id);
  // pending = ainda não aceitou as regras do servidor. Dar um cargo antes pularia essa etapa.
  if (ctx.desligado || !atual || atual.pending || ctx.emQuarentena(guild.id, m.id)) return;
  const dar = [];
  for (const id of ctx.cfg(guild.id, 'cargos')[chave]) {
    const r = guild.roles.cache.get(id); if (atual.roles.cache.has(id)) continue; const p = r ? problemaLivre(ctx, guild, r) : 'o cargo não existe mais';
    if (!p) { dar.push(id); continue; }
    if (!avisados.has(`${guild.id}:${id}`)) { avisados.add(`${guild.id}:${id}`); await ctx.alertar(guild, 'Cargo automático não entregue', `${r ?? `\`${id}\``}: ${p}. Troque em \`/cargo-automatico\`.`); }
  }
  if (dar.length) await atual.roles.add(dar, 'Cargo automático ao entrar');
}
async function comandoAutomatico(i, ctx) {
  const sub = i.options.getSubcommand(); const cfg = ctx.cfg(i.guildId, 'cargos'); const ver = (l) => l.map((id) => `<@&${id}>`).join(' ') || 'nenhum';
  if (sub === 'lista') return i.editReply({ embeds: [ctx.embed('Cargos ao entrar', `**Pessoas:** ${ver(cfg.autoPessoas)}\n**Bots:** ${ver(cfg.autoBots)}\n\nQuem cai na quarentena só recebe quando for liberado. Se o servidor tem regras para aceitar, a pessoa recebe depois de aceitar.`)] });
  const r = i.guild.roles.cache.get(i.options.getRole('cargo').id);
  if (sub === 'remover') {
    if (![...cfg.autoPessoas, ...cfg.autoBots].includes(r.id)) return i.editReply({ content: `${r} não é automático.`, ...semPing });
    ctx.salvarCfg(i.guildId, 'cargos', { autoPessoas: cfg.autoPessoas.filter((x) => x !== r.id), autoBots: cfg.autoBots.filter((x) => x !== r.id) });
    return i.editReply({ content: `✅ ${r} não é mais automático. Quem já tem continua com ele.`, ...semPing });
  }
  const p = problemaLivre(ctx, i.guild, r, i.member); if (p) throw new Error(`Não dá para usar esse cargo: ${p}.`);
  const chave = i.options.getString('para') === 'bots' ? 'autoBots' : 'autoPessoas';
  if (cfg[chave].includes(r.id)) return i.editReply({ content: `${r} já é automático.`, ...semPing });
  if (cfg[chave].length >= 10) throw new Error('O limite é de 10 cargos automáticos.');
  ctx.salvarCfg(i.guildId, 'cargos', { [chave]: [...cfg[chave], r.id] }); avisados.delete(`${i.guildId}:${r.id}`);
  await ctx.log(i.guild, 'Cargo automático criado', `${r} para ${chave === 'autoBots' ? 'bots' : 'pessoas'}\n**Por:** <@${i.user.id}>`);
  return i.editReply({ content: `✅ Quem entrar a partir de agora recebe ${r}${chave === 'autoBots' ? ' (só bots)' : ''}. Quem já está no servidor não muda.`, ...semPing });
}

// ---- menus de cargos ----
const lerMenu = (ctx, gid, id) => { const l = ctx.db.get('SELECT * FROM cargos_menus WHERE guild = ? AND id = ?', gid, Number(id) || 0); return l && { ...l, cargos: JSON.parse(l.cargos) }; };
const exigirMenu = (ctx, gid, id) => { const m = lerMenu(ctx, gid, id); if (!m) throw new Error('Não achei esse menu. Veja os números em `/menu-cargos lista`.'); return m; };
const telaMenu = (ctx, menu) => ({ ...semPing, embeds: [ctx.embed(menu.titulo, `${menu.texto ? `${menu.texto}\n\n` : ''}${menu.cargos.map((id) => `<@&${id}>`).join('\n')}\n\n-# ${menu.um ? 'Dá para ter um destes por vez.' : 'Escolha quantos quiser. Para tirar um, abra e desmarque.'}`)], components: [linha(new ButtonBuilder().setCustomId(`cg:abrir:${menu.id}`).setLabel('Escolher cargos').setStyle(ButtonStyle.Primary))] });
function telaEscolha(ctx, m, menu, aviso) {
  const cargos = menu.cargos.map((id) => m.guild.roles.cache.get(id)).filter((r) => r && !problemaLivre(ctx, m.guild, r));
  if (!cargos.length) return { content: 'Nenhum cargo deste menu está disponível agora. Avise a equipe.', embeds: [], components: [] };
  // No de um só, a pessoa pode já ter dois, dados pela equipe: marca só o primeiro, senão o Discord recusa.
  const tem = cargos.filter((r) => m.roles.cache.has(r.id)).map((r) => r.id).slice(0, menu.um ? 1 : 25);
  return { ...semPing, content: aviso ?? `**${menu.titulo}**\nMarque o que quer e desmarque o que não quer mais.`, embeds: [], components: [linha(new StringSelectMenuBuilder().setCustomId(`cg:pegar:${menu.id}`).setPlaceholder('Seus cargos').setMinValues(0).setMaxValues(menu.um ? 1 : cargos.length)
    .addOptions(cargos.map((r) => ({ value: r.id, label: cortar(r.name, 100), default: tem.includes(r.id) }))))] };
}
async function publicarMenu(ctx, guild, menu, canalId) {
  const canal = guild.channels.cache.get(menu.canal); const payload = telaMenu(ctx, menu);
  if (menu.mensagem && canal) { const ok = await canal.messages.edit(menu.mensagem, payload).then(() => true, (e) => { if (e.code === 10008) return false; throw e; }); if (ok) return canal; }
  const destino = canal ?? guild.channels.cache.get(canalId); if (!destino) throw new Error('O canal do menu foi apagado. Use o comando no canal em que ele deve aparecer.');
  if (!destino.permissionsFor(guild.members.me)?.has([P.ViewChannel, P.SendMessages, P.EmbedLinks])) throw new Error(`Não consigo escrever em ${destino}.`);
  const msg = await destino.send(payload); ctx.db.run('UPDATE cargos_menus SET canal = ?, mensagem = ? WHERE id = ?', destino.id, msg.id, menu.id); return destino;
}
const seletor = (menu) => { const s = new RoleSelectMenuBuilder().setCustomId(`cg:cargos:${menu.id}`).setPlaceholder('Escolha os cargos do menu').setMinValues(1).setMaxValues(25); if (menu.cargos.length) s.setDefaultRoles(menu.cargos.slice(0, 25)); return linha(s); };
async function comandoMenu(i, ctx) {
  const sub = i.options.getSubcommand(); const { guild } = i;
  if (sub === 'lista') {
    const l = ctx.db.all("SELECT * FROM cargos_menus WHERE guild = ? AND cargos <> '[]' ORDER BY id", guild.id);
    return i.editReply({ embeds: [ctx.embed('Menus de cargos', l.map((x) => `**${x.id}.** ${x.titulo} · <#${x.canal}> · ${JSON.parse(x.cargos).length} cargos`).join('\n') || 'Nenhum ainda. Crie com `/menu-cargos criar`.')] });
  }
  if (sub === 'apagar') {
    const m = exigirMenu(ctx, guild.id, i.options.getInteger('numero')); const canal = guild.channels.cache.get(m.canal);
    if (canal && m.mensagem) await canal.messages.delete(m.mensagem).catch((e) => { if (e.code !== 10008) throw e; });
    ctx.db.run('DELETE FROM cargos_menus WHERE id = ?', m.id); return i.editReply(`✅ Menu **${m.titulo}** apagado. Quem pegou os cargos continua com eles.`);
  }
  let menu;
  if (sub === 'editar') {
    const id = exigirMenu(ctx, guild.id, i.options.getInteger('numero')).id; const o = { titulo: i.options.getString('titulo')?.trim(), texto: i.options.getString('texto'), um: i.options.getBoolean('um_so') };
    for (const [k, v] of Object.entries(o)) if (v != null && v !== '') ctx.db.run(`UPDATE cargos_menus SET ${k} = ? WHERE id = ?`, typeof v === 'boolean' ? Number(v) : v, id);
    menu = lerMenu(ctx, guild.id, id); menu.cargos = menu.cargos.filter((x) => guild.roles.cache.has(x));
    if (Object.values(o).some((v) => v != null && v !== '') && menu.cargos.length) await publicarMenu(ctx, guild, menu, i.channelId);
  } else {
    ctx.db.run("DELETE FROM cargos_menus WHERE guild = ? AND cargos = '[]' AND criado_em < ?", guild.id, ctx.agora() - 30 * MIN); // começados e abandonados
    if (ctx.db.get('SELECT COUNT(*) AS n FROM cargos_menus WHERE guild = ?', guild.id).n >= MAX_MENUS) throw new Error(`O limite é de ${MAX_MENUS} menus. Apague algum antes.`);
    const titulo = i.options.getString('titulo').trim(); if (!titulo) throw new Error('Escreva o título.');
    const { lastInsertRowid: id } = ctx.db.run("INSERT INTO cargos_menus (guild, canal, titulo, texto, cargos, um, criado_em) VALUES (?, ?, ?, ?, '[]', ?, ?)", guild.id, i.channelId, titulo, i.options.getString('texto') ?? null, i.options.getBoolean('um_so') ? 1 : 0, ctx.agora());
    menu = lerMenu(ctx, guild.id, Number(id));
  }
  return i.editReply({ content: sub === 'editar' ? `**${menu.titulo}**: marque os cargos que devem ficar no menu.` : 'Agora escolha os cargos, até 25. O menu é publicado neste canal assim que você confirmar.', components: [seletor(menu)] });
}
async function componenteCargos(i, ctx) {
  const [, acao, id] = i.customId.split(':'); const { guild } = i; if (['vp', 'vv', 'vx'].includes(acao)) return componenteVarios(i, ctx, acao, id);
  if (acao === 'cargos') {
    if (!i.memberPermissions.has(P.Administrator)) return i.reply({ content: 'Só administradores.', flags: 64 });
    await i.deferUpdate(); const menu = lerMenu(ctx, guild.id, id); if (!menu) return i.editReply({ content: 'Esse menu não existe mais.', components: [] });
    const cargos = i.values.map((x) => guild.roles.cache.get(x)).filter(Boolean); const ruins = cargos.map((r) => [r, problemaLivre(ctx, guild, r, i.member)]).filter(([, p]) => p);
    if (ruins.length || !cargos.length) return i.editReply({ ...semPing, content: cortar(`⚠️ Nada foi publicado. Tire estes cargos e tente de novo:\n${ruins.map(([r, p]) => `${r}: ${p}`).join('\n')}`, 1900), components: [seletor({ ...menu, cargos: cargos.map((r) => r.id) })] });
    menu.cargos = cargos.sort((a, b) => b.comparePositionTo(a)).map((r) => r.id);
    const canal = await publicarMenu(ctx, guild, menu, i.channelId); // só guarda depois de publicar
    ctx.db.run('UPDATE cargos_menus SET cargos = ? WHERE id = ?', JSON.stringify(menu.cargos), menu.id);
    await ctx.log(guild, 'Menu de cargos publicado', `**${menu.titulo}** em ${canal}, com ${menu.cargos.length} cargos\n**Por:** <@${i.user.id}>`);
    return i.editReply({ content: `✅ Menu nº ${menu.id} publicado em ${canal}.`, components: [] });
  }
  if (!['abrir', 'pegar'].includes(acao)) return undefined;
  if (acao === 'abrir') await i.deferReply({ flags: 64 }); else await i.deferUpdate();
  const menu = lerMenu(ctx, guild.id, id); if (!menu) return i.editReply({ content: 'Esse menu não existe mais.', components: [] });
  if (ctx.emQuarentena(guild.id, i.user.id)) return i.editReply({ content: 'Você está em quarentena. Aguarde a equipe.', components: [] });
  if (acao === 'abrir') return i.editReply(telaEscolha(ctx, i.member, menu));
  const livres = menu.cargos.filter((x) => { const r = guild.roles.cache.get(x); return r && !problemaLivre(ctx, guild, r); }); const quer = i.values.filter((x) => livres.includes(x)).slice(0, menu.um ? 1 : 25);
  const m = await guild.members.fetch({ user: i.user.id, force: true }); const dar = quer.filter((x) => !m.roles.cache.has(x)); const tirar = livres.filter((x) => m.roles.cache.has(x) && !quer.includes(x));
  if (tirar.length) await m.roles.remove(tirar, `Menu de cargos nº ${menu.id}`);
  if (dar.length) await m.roles.add(dar, `Menu de cargos nº ${menu.id}`);
  const nomes = (l) => l.map((x) => `<@&${x}>`).join(' ');
  return i.editReply({ ...semPing, content: cortar([dar.length && `✅ Você recebeu ${nomes(dar)}`, tirar.length && `➖ Saiu ${nomes(tirar)}`].filter(Boolean).join('\n') || 'Nada mudou.', 1900), components: [] });
}

const cmd = (nome, desc) => new SlashCommandBuilder().setName(nome).setDescription(desc);
const oNumero = (o) => o.setName('numero').setDescription('Número do menu').setRequired(true).setMinValue(1).setAutocomplete(true);
const oCargo = (o) => o.setName('cargo').setDescription('Cargo').setRequired(true);
const oUsuario = (o) => o.setName('usuario').setDescription('Pessoa').setRequired(true);
const oMotivo = (o) => o.setName('motivo').setDescription('Motivo').setMaxLength(400);
module.exports = {
  nome: 'cargos', titulo: 'Cargos', prefixo: 'cg', descricao: 'Cargos com prazo, cargo automático ao entrar e menus de cargos.',
  padrao: { autoPessoas: [], autoBots: [] },
  campos: [
    { chave: 'autoPessoas', nome: 'Cargos ao entrar', tipo: 'cargos', dica: 'Quem entra recebe. Cargos com poder de moderação são ignorados.' },
    { chave: 'autoBots', nome: 'Cargos de bots ao entrar', tipo: 'cargos' },
  ],
  esquema: `
CREATE TABLE IF NOT EXISTS cargos_temporarios (guild TEXT, usuario TEXT, cargo TEXT, expira_em INTEGER, autor TEXT, PRIMARY KEY (guild, usuario, cargo));
CREATE TABLE IF NOT EXISTS cargos_menus (id INTEGER PRIMARY KEY AUTOINCREMENT, guild TEXT, canal TEXT, mensagem TEXT, titulo TEXT, texto TEXT, cargos TEXT, um INTEGER DEFAULT 0, criado_em INTEGER);`,
  comandos: [
    { dados: cmd('cargo', 'Dá ou tira um cargo de alguém, com prazo se quiser')
      .addSubcommand((s) => s.setName('dar').setDescription('Dá um cargo').addUserOption(oUsuario).addRoleOption(oCargo).addStringOption((o) => o.setName('duracao').setDescription('Sai sozinho depois. Ex.: 2h, 7d, 1mes. Vazio = sem prazo').setMaxLength(20)).addStringOption(oMotivo))
      .addSubcommand((s) => s.setName('tirar').setDescription('Tira um cargo').addUserOption(oUsuario).addRoleOption(oCargo).addStringOption(oMotivo))
      .addSubcommand((s) => s.setName('varios').setDescription('Dá ou tira um cargo de várias pessoas, com prévia').addRoleOption((o) => o.setName('cargo').setDescription('Qual cargo').setRequired(true)).addStringOption((o) => o.setName('acao').setDescription('Dar ou tirar').setRequired(true).addChoices({ name: 'Dar', value: 'dar' }, { name: 'Tirar', value: 'tirar' })).addRoleOption((o) => o.setName('com_cargo').setDescription('Todos que têm este cargo (vazio: escolher as pessoas)')).addBooleanOption((o) => o.setName('todos').setDescription('Todos os membros')))
      .addSubcommand((s) => s.setName('temporarios').setDescription('Mostra os cargos com prazo')), permissao: 'staff', executar: comandoCargo },
    { dados: cmd('cargo-automatico', 'Cargos que todos recebem ao entrar')
      .addSubcommand((s) => s.setName('adicionar').setDescription('Passa a dar um cargo a quem entrar').addRoleOption(oCargo).addStringOption((o) => o.setName('para').setDescription('Sem escolher: pessoas').addChoices({ name: 'Pessoas', value: 'pessoas' }, { name: 'Bots', value: 'bots' })))
      .addSubcommand((s) => s.setName('remover').setDescription('Para de dar um cargo').addRoleOption(oCargo))
      .addSubcommand((s) => s.setName('lista').setDescription('Mostra os cargos automáticos')), permissao: 'admin', executar: comandoAutomatico },
    { dados: cmd('menu-cargos', 'Menus em que cada pessoa escolhe os próprios cargos')
      .addSubcommand((s) => s.setName('criar').setDescription('Publica um menu neste canal').addStringOption((o) => o.setName('titulo').setDescription('Ex.: Escolha suas cores').setRequired(true).setMaxLength(100)).addStringOption((o) => o.setName('texto').setDescription('Explicação que aparece no menu').setMaxLength(1000)).addBooleanOption((o) => o.setName('um_so').setDescription('A pessoa só pode ter um dos cargos')))
      .addSubcommand((s) => s.setName('editar').setDescription('Muda os cargos, o título ou o texto').addIntegerOption(oNumero).addStringOption((o) => o.setName('titulo').setDescription('Novo título').setMaxLength(100)).addStringOption((o) => o.setName('texto').setDescription('Nova explicação').setMaxLength(1000)).addBooleanOption((o) => o.setName('um_so').setDescription('A pessoa só pode ter um dos cargos')))
      .addSubcommand((s) => s.setName('lista').setDescription('Mostra os menus'))
      .addSubcommand((s) => s.setName('apagar').setDescription('Apaga um menu').addIntegerOption(oNumero)), permissao: 'admin', executar: comandoMenu,
    autocompletar(i, ctx) { const t = String(i.options.getFocused()).toLowerCase(); return i.respond(!i.memberPermissions?.has(P.Administrator) ? [] : ctx.db.all("SELECT id, titulo FROM cargos_menus WHERE guild = ? AND cargos <> '[]' ORDER BY id", i.guildId).map((x) => ({ name: cortar(`${x.id}. ${x.titulo}`, 100), value: x.id })).filter((x) => x.name.toLowerCase().includes(t)).slice(0, 25)); } },
  ],
  componente: componenteCargos,
  eventos: {
    guildMemberAdd: (ctx, m) => darAutomaticos(ctx, m),
    guildMemberUpdate(ctx, a, d) {
      if (a.partial) return null; const q = ctx.cfg(d.guild.id, 'geral').cargoQuarentena;
      // Tirado à mão: esquece o prazo, senão um cargo dado de novo depois sairia sozinho. A quarentena tira os cargos só por um tempo.
      if (!ctx.emQuarentena(d.guild.id, d.id)) for (const id of a.roles.cache.keys()) if (!d.roles.cache.has(id)) ctx.db.run('DELETE FROM cargos_temporarios WHERE guild = ? AND usuario = ? AND cargo = ?', d.guild.id, d.id, id);
      return (a.pending && !d.pending) || (q && a.roles.cache.has(q) && !d.roles.cache.has(q)) ? darAutomaticos(ctx, d) : null;
    },
    guildMemberRemove(ctx, m) { if (!ctx.emQuarentena(m.guild.id, m.id)) ctx.db.run('DELETE FROM cargos_temporarios WHERE guild = ? AND usuario = ?', m.guild.id, m.id); },
  },
  tarefas: [{ cada: MIN, fn: vencerCargos }],
  preparar(ctx) {
    ctx.problemaCargoLivre = (guild, r) => problemaLivre(ctx, guild, r);
    ctx.menuCargosPronto = async (guild, { canal, titulo, texto, cargos }) => {
      const bons = cargos.filter((r) => !problemaLivre(ctx, guild, r)).map((r) => r.id); if (!bons.length) throw new Error('nenhum cargo serve para o menu'); if (ctx.db.get('SELECT COUNT(*) AS n FROM cargos_menus WHERE guild = ?', guild.id).n >= MAX_MENUS) throw new Error(`o limite é de ${MAX_MENUS} menus`);
      const id = Number(ctx.db.run("INSERT INTO cargos_menus (guild, canal, titulo, texto, cargos, um, criado_em) VALUES (?, ?, ?, ?, ?, 0, ?)", guild.id, canal, titulo, texto, JSON.stringify(bons), ctx.agora()).lastInsertRowid); await publicarMenu(ctx, guild, lerMenu(ctx, guild.id, id), canal); return id;
    };
    avisados.clear();
    ctx.bus.on('idsTrocados', ({ guild, mapa }) => {
      const t = (x) => mapa.get(x) ?? x; const c = ctx.cfg(guild.id, 'cargos'); if ([...c.autoPessoas, ...c.autoBots].some((x) => mapa.has(x))) ctx.salvarCfg(guild.id, 'cargos', { autoPessoas: c.autoPessoas.map(t), autoBots: c.autoBots.map(t) });
      for (const x of ctx.db.all('SELECT DISTINCT cargo FROM cargos_temporarios WHERE guild = ?', guild.id)) if (t(x.cargo) !== x.cargo) ctx.db.run('UPDATE OR REPLACE cargos_temporarios SET cargo = ? WHERE guild = ? AND cargo = ?', t(x.cargo), guild.id, x.cargo);
      for (const x of ctx.db.all('SELECT id, canal, cargos FROM cargos_menus WHERE guild = ?', guild.id)) ctx.db.run('UPDATE cargos_menus SET canal = ?, cargos = ? WHERE id = ?', t(x.canal), JSON.stringify(JSON.parse(x.cargos).map(t)), x.id);
    });
  },
  espera, vencerCargos, problemaLivre, problemaEquipe,
};
