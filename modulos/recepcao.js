// Quem entra na call de verificação ouve um áudio de boas-vindas. Num certo segundo, o bot marca a pessoa no chat da call para a triagem. No fim, todos saem, o bot também.
const fs = require('node:fs'); const path = require('node:path');
const { SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, AttachmentBuilder, ChannelType, PermissionFlagsBits: P } = require('discord.js');
const { MIN } = require('../nucleo/util'); const { local, data } = require('../nucleo/contagem');
const A = require('../nucleo/audio'); const T = require('../nucleo/triagem'); const K = require('../nucleo/cartao'); const R = require('../nucleo/verificacao-regras');

const linha = (...c) => new ActionRowBuilder().addComponents(...c); const botao = (id, rotulo, estilo = ButtonStyle.Secondary) => new ButtonBuilder().setCustomId(`rc:${id}`).setLabel(rotulo).setStyle(estilo);
const PRONTOS = { call: ['Foco em call', 20], conversa: ['Foco em conversa no chat', 20] };
const tempos = { junto: 1500, atraso: 4, preenchendo: 90_000, passo: 500 }; // junto: espera antes de tocar, para quem entrou não perder o começo. atraso: segundos em que ainda dá para pegar o áudio já começado
const seg = (n) => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, '0')}`;
const pasta = (ctx) => path.join(ctx.pasta, 'recepcao'); const proprio = (ctx, gid) => path.join(pasta(ctx), `${gid}.ogg`);
const conf = (ctx, gid) => ctx.cfg(gid, 'recepcao');
const prontos = new Map(); const lerPronto = (n) => { if (!prontos.has(n)) prontos.set(n, fs.readFileSync(path.join(__dirname, '..', 'nucleo', 'sons', `${n}.ogg`))); return prontos.get(n); };
// O áudio em uso. O próprio some se alguém apagar o arquivo: volta para o pronto.
function audioDe(ctx, gid) {
  const c = conf(ctx, gid); if (c.audio === 'proprio') { try { const ogg = fs.readFileSync(proprio(ctx, gid)); const dur = A.pacotesDe(ogg).pacotes.length * 0.02; return { ogg, dur, nome: 'Áudio do servidor', momento: Math.min(c.momento ?? dur * 0.2, Math.max(0, dur - 1)) }; } catch { /* usa o pronto */ } }
  const n = PRONTOS[c.audio] ? c.audio : 'call'; const ogg = lerPronto(`${n}${c.triagem ? '-triagem' : ''}`); return { ogg, dur: A.pacotesDe(ogg).pacotes.length * 0.02, nome: PRONTOS[n][0], momento: PRONTOS[n][1] };
}
// A call é a da verificação +18, quando existe. Senão, a que o /recepcao criou.
const canalDe = (ctx, guild) => { const e = ctx.verif(guild.id); return guild.channels.cache.get(e?.ativo ? e.vozId : conf(ctx, guild.id).canal) ?? null; };
const ligada = (ctx, guild) => conf(ctx, guild.id).ativo && Boolean(canalDe(ctx, guild));

// ---------- a call ----------
const salas = new Map(); // servidor -> { canal, gente: Map(id -> { rodada, tocou, msg, abriu }), voz, rodada, ... }
const semTempo = (f, ms) => { const t = setTimeout(f, ms); t.unref?.(); return t; };
const apagarMsg = (p) => { const m = p?.msg; if (p) p.msg = null; m?.delete().catch(() => {}); };
// Quem ganha o cargo +18 deixa de ver o canal de verificação. Este acesso temporário mantém a call e o chat dela abertos até o fim.
const abrirPara = (canal, m) => canal.permissionOverwrites.edit(m.id, { ViewChannel: true, Connect: true }, { type: 1, reason: 'Recepção: ouvindo as boas-vindas' });
const fecharPara = (canal, id) => { if (canal.permissionOverwrites.cache.has(id)) return canal.permissionOverwrites.delete(id, 'Recepção: terminou').catch(() => {}); return null; };

async function chegou(ctx, m) {
  const { guild } = m; const canal = canalDe(ctx, guild); await abrirPara(canal, m); if (guild.voiceStates.cache.get(m.id)?.channelId !== canal.id) { await fecharPara(canal, m.id); return; } let s = salas.get(guild.id);
  if (!s) { s = { canal, gente: new Map(), voz: null, som: null, t: null }; salas.set(guild.id, s); s.gente.set(m.id, { ouve: false }); comecar(ctx, guild, s); return; }
  const p = { ouve: Boolean(s.som && s.som.segundos() < tempos.atraso) }; s.gente.set(m.id, p); // entre a conexão e o começo do áudio ninguém "ouve" ainda: a rodada marca todos
  if (s.som && !p.ouve && conf(ctx, guild.id).triagem) semTempo(() => { if (s.gente.get(m.id) === p) chamar(ctx, guild, s, m.id, p); }, tempos.junto); // chegou no meio: já responde enquanto espera o áudio recomeçar
}
async function comecar(ctx, guild, s) {
  try { s.voz = await ctx.voz.entrar(s.canal, () => encerrar(ctx, guild, s)); if (salas.get(guild.id) !== s) { s.voz.sair(); return; } s.t = semTempo(() => rodada(ctx, guild, s), tempos.junto); } catch (e) {
    console.error(`[${guild.name}] recepção: ${e.message}`); await encerrar(ctx, guild, s);
    if (!avisados.has(guild.id)) { avisados.add(guild.id); await ctx.alertar(guild, 'Áudio de boas-vindas não tocou', `${e.message}\nAs pessoas continuam sendo verificadas, mas saem da call na hora. Confira se eu tenho **Conectar** e **Falar** em ${s.canal}.`); }
  }
}
const avisados = new Set();
function rodada(ctx, guild, s) {
  if (salas.get(guild.id) !== s) return; if (!s.gente.size) { encerrar(ctx, guild, s); return; }
  let a; try { a = audioDe(ctx, guild.id); } catch (e) { console.error(`[${guild.name}] recepção: ${e.message}`); encerrar(ctx, guild, s); return; }
  for (const p of s.gente.values()) p.ouve = true; avisados.delete(guild.id); s.som = s.voz.tocar(a.ogg, () => fim(ctx, guild, s)); clearInterval(s.rel);
  if (conf(ctx, guild.id).triagem) { s.rel = setInterval(() => { if (!s.som || s.som.segundos() < a.momento) return; clearInterval(s.rel); for (const [id, p] of s.gente) if (p.ouve) chamar(ctx, guild, s, id, p); }, tempos.passo); s.rel.unref?.(); }
}
async function chamar(ctx, guild, s, id, p) {
  if (p.msg || p.chamou || fichaDe(ctx, guild.id, id)) return; p.chamou = true;
  try { const msg = await s.canal.send({ content: `<@${id}>, falta só a sua triagem. São perguntas rápidas, e só você vê o que preencher.`, components: [linha(botao(`abrir:${id}`, 'Responder', ButtonStyle.Success))], allowedMentions: { users: [id] } }); if (s.gente.get(id) !== p) await msg.delete().catch(() => {}); else p.msg = msg; } catch (e) { console.error(`[${guild.name}] triagem: ${e.message}`); }
}
// Acabou o áudio: sai quem ouviu inteiro. Quem chegou no meio ouve do começo. Quem está preenchendo ganha um tempo, porque sair da call fecharia o formulário.
async function fim(ctx, guild, s) {
  if (salas.get(guild.id) !== s) return; clearInterval(s.rel); s.som = null; const agora = Date.now(); const saem = []; let espera = 0;
  for (const [id, p] of s.gente) if (p.ouve) { const falta = p.abriu ? p.abriu + tempos.preenchendo - agora : 0; if (falta > 0) espera = Math.max(espera, falta); else saem.push(id); }
  await Promise.all(saem.map((id) => tirar(guild, s, id))); if (salas.get(guild.id) !== s) return;
  if ([...s.gente.values()].some((p) => !p.ouve)) { for (const p of s.gente.values()) if (p.ouve) p.abriu = 0; rodada(ctx, guild, s); return; }
  if (espera) { clearTimeout(s.t); s.t = semTempo(() => fim(ctx, guild, s), Math.min(espera, 3000)); return; } await encerrar(ctx, guild, s);
}
async function tirar(guild, s, id) { const p = s.gente.get(id); s.gente.delete(id); apagarMsg(p); const v = guild.voiceStates.cache.get(id); if (v?.channelId === s.canal.id) await v.disconnect('Fim das boas-vindas').catch(() => {}); await fecharPara(s.canal, id); }
async function encerrar(ctx, guild, s) {
  if (salas.get(guild.id) === s) salas.delete(guild.id); clearInterval(s.rel); clearTimeout(s.t); s.som = null; s.voz?.sair(); await Promise.all([...s.gente.keys()].map((id) => tirar(guild, s, id)));
}
async function saiu(ctx, guild, id) { const s = salas.get(guild.id); const p = s?.gente.get(id); if (!p) return; s.gente.delete(id); apagarMsg(p); await fecharPara(s.canal, id); if (!s.gente.size && salas.get(guild.id) === s) await encerrar(ctx, guild, s); }

// ---------- a triagem ----------
const fichaDe = (ctx, gid, uid) => { const l = ctx.db.get('SELECT * FROM recepcao_fichas WHERE guild = ? AND usuario = ?', gid, uid); return l ?? null; };
const menorDe = (ctx, gid, uid) => Boolean(ctx.db.get('SELECT 1 AS x FROM recepcao_revisar WHERE guild = ? AND usuario = ?', gid, uid));
const criando = new Map();
async function cargoPara(ctx, guild, campo, nome) {
  const l = ctx.db.get('SELECT cargo FROM recepcao_cargos WHERE guild = ? AND campo = ? AND nome = ?', guild.id, campo, nome); if (l && guild.roles.cache.has(l.cargo)) return guild.roles.cache.get(l.cargo); const k = `${guild.id}:${campo}:${nome}`;
  if (!criando.has(k)) criando.set(k, (async () => {
    const serve = (r) => !R.problemaCargoSimples(r, guild, ctx.verif(guild.id), { id: guild.ownerId }) && r.permissions.bitfield === 0n; const r = guild.roles.cache.find((x) => x.name.toLowerCase() === nome.toLowerCase() && serve(x)) ?? await guild.roles.create({ name: nome, permissions: [], reason: 'Resposta da triagem' });
    ctx.db.run('INSERT OR REPLACE INTO recepcao_cargos VALUES (?, ?, ?, ?)', guild.id, campo, nome, r.id); return r;
  })().finally(() => criando.delete(k))); return criando.get(k);
}
async function acertarCargos(ctx, m, r) {
  const quer = r ? T.cargosDe(r) : {}; const meus = ctx.db.all('SELECT campo, cargo FROM recepcao_cargos WHERE guild = ?', m.guild.id); const novos = new Set();
  if (r && conf(ctx, m.guild.id).cargos) for (const [campo, nome] of Object.entries(quer)) if (nome) novos.add((await cargoPara(ctx, m.guild, campo, nome)).id);
  const tira = meus.map((x) => x.cargo).filter((id) => m.roles.cache.has(id) && !novos.has(id)); if (tira.length) await m.roles.remove([...new Set(tira)], 'Triagem'); const poe = [...novos].filter((id) => !m.roles.cache.has(id)); if (poe.length) await m.roles.add(poe, 'Triagem');
}
function abrir(i, ctx) {
  const c = conf(ctx, i.guildId); const nao = (content) => i.reply({ content, flags: 64 }); if (!c.triagem) return nao('A triagem não está ligada neste servidor.');
  if (ctx.emQuarentena(i.guildId, i.user.id)) return nao('Você está em quarentena. Aguarde a equipe.'); if (menorDe(ctx, i.guildId, i.user.id)) return nao('A equipe vai conversar com você antes de seguir.');
  const m = T.modal(c, fichaDe(ctx, i.guildId, i.user.id)); if (!m) return nao('A equipe ainda não escolheu as perguntas da triagem.'); const p = salas.get(i.guildId)?.gente.get(i.user.id); if (p) p.abriu = Date.now(); return i.showModal(m);
}
async function enviar(i, ctx) {
  await i.deferReply({ flags: 64 }); const { guild } = i; const c = conf(ctx, guild.id); if (!c.triagem) return i.editReply('A triagem foi desligada.'); if (ctx.emQuarentena(guild.id, i.user.id) || menorDe(ctx, guild.id, i.user.id)) return i.editReply('Aguarde a equipe.');
  const campo = (k) => { const f = i.fields.fields.get(k); return f ? f.value ?? f.values?.[0] ?? null : null; }; const x = data(local(ctx.cfg(guild.id, 'estatisticas').fuso, ctx.agora()).dia);
  let r; try { r = T.ler(c, campo, { a: x.a, m: x.m + 1, d: x.d }); } catch (e) { return i.editReply({ content: `⚠️ ${e.message}`, components: [linha(botao(`abrir:${i.user.id}`, 'Tentar de novo', ButtonStyle.Success))] }); }
  const p = salas.get(guild.id)?.gente.get(i.user.id); if (p) { p.abriu = 0; apagarMsg(p); }
  if (r.menor) {
    ctx.db.run('INSERT OR REPLACE INTO recepcao_revisar VALUES (?, ?, ?)', guild.id, i.user.id, ctx.agora()); ctx.db.run('DELETE FROM recepcao_fichas WHERE guild = ? AND usuario = ?', guild.id, i.user.id); const e = ctx.verif(guild.id);
    const tirou = e?.verificadoId && i.member.roles.cache.has(e.verificadoId) ? await i.member.roles.remove(e.verificadoId, 'Triagem: declarou menos de 18 anos').then(() => true, () => false) : false; await acertarCargos(ctx, i.member, null).catch(() => {});
    await ctx.alertar(guild, 'Triagem: menos de 18 anos', `<@${i.user.id}> (\`${i.user.id}\`) respondeu ter menos de 18 anos. Não guardei a idade.\n${tirou ? 'Tirei o cargo +18 verificado.' : 'Não mexi nos cargos.'}\n\n**Foi engano?** Toque no botão abaixo, depois de conversar com a pessoa.\n**É isso mesmo?** Use \`/punir menor-de-idade\`.`, 'grave', { components: [linha(botao(`engano:${i.user.id}`, 'Foi engano: liberar', ButtonStyle.Success))] });
    await i.editReply('Este servidor é só para maiores de 18 anos. A equipe foi avisada e vai conversar com você.'); const s = salas.get(guild.id); if (s?.gente.has(i.user.id)) { await tirar(guild, s, i.user.id); if (!s.gente.size) await encerrar(ctx, guild, s); } return undefined;
  }
  ctx.db.run('INSERT OR REPLACE INTO recepcao_fichas (guild, usuario, genero, idade, status, dm, regiao, em) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', guild.id, i.user.id, r.genero, r.idade, r.status, r.dm, r.regiao, ctx.agora()); ctx.bus.emit('triagemFeita', { guild, id: i.user.id }); const avisos = [];
  if (r.nasc && ctx.cadastrarAniversario) try { ctx.cadastrarAniversario(guild, i.user.id, r.nasc); } catch (e) { avisos.push(`Aniversário: ${e.message}`); }
  try { await acertarCargos(ctx, i.member, r); } catch (e) { avisos.push('Não consegui entregar todos os cargos. A equipe foi avisada.'); await ctx.alertar(guild, 'Triagem: cargos não entregues', `<@${i.user.id}>: ${e.message}. Meu cargo precisa de **Gerenciar cargos** e ficar acima dos cargos da triagem.`); }
  const canal = guild.channels.cache.get(c.canalFichas); if (canal?.isTextBased()) await canal.send({ embeds: [ctx.embed(`Triagem de ${i.member.displayName}`, `<@${i.user.id}>\n${T.resumo(r) || 'Não respondeu nenhuma pergunta opcional.'}`, 'ok').setThumbnail(i.user.displayAvatarURL({ size: 128 }))], allowedMentions: { parse: [] } }).catch((e) => console.error(`[${guild.name}] fichas: ${e.message}`));
  return i.editReply({ content: ['✅ **Triagem pronta. Obrigado!**', T.resumo(r), r.nasc ? '**Aniversário:** anotado, sem o ano' : '', ...avisos.map((t) => `⚠️ ${t}`), '-# Para mudar, use `/triagem` de novo.'].filter(Boolean).join('\n'), components: [linha(botao('apagar', 'Apagar minhas respostas', ButtonStyle.Danger))], allowedMentions: { parse: [] } });
}

// ---------- configuração ----------
async function trocarTexto(ctx, guild) { // a mensagem do canal de verificação dizia que a pessoa sai da call na hora
  const e = ctx.verif(guild.id); const canal = e?.ativo && guild.channels.cache.get(e.textoId); if (!canal) return; const l = await canal.messages.fetch({ limit: 50 }).catch(() => null);
  const m = l?.find((x) => x.author.id === guild.client.user.id && x.embeds[0]?.title === 'Bem-vindo! Confirme sua idade'); if (m) await m.edit({ embeds: R.mensagemBoasVindas(e, ligada(ctx, guild)).embeds }).catch(() => {});
}
async function prepararCanal(ctx, guild) {
  const eu = guild.members.me; const falta = [['Connect', 'Conectar'], ['Speak', 'Falar'], ['MoveMembers', 'Mover membros'], ['SendMessages', 'Enviar mensagens'], ['ReadMessageHistory', 'Ver histórico de mensagens'], ['ManageChannels', 'Gerenciar canais'], ['ManageRoles', 'Gerenciar cargos']].filter(([p]) => !eu.permissions.has(P[p])).map(([, n]) => n); if (falta.length) throw new Error(`Dê estas permissões ao meu cargo: ${falta.join(', ')}.`);
  let canal = canalDe(ctx, guild); let criou = false; const fechado = [P.Speak, P.Stream, P.SendMessages, P.ReadMessageHistory, P.UseSoundboard].filter((p) => eu.permissions.has(p)); // o Discord recusa mexer em permissão que eu não tenho
  if (!canal) {
    canal = await guild.channels.create({ name: '👋 Recepção', type: ChannelType.GuildVoice, reason: 'Recepção com áudio', permissionOverwrites: [{ id: guild.id, allow: [P.ViewChannel, P.Connect], deny: fechado }, { id: eu.id, allow: [P.ViewChannel, P.Connect, P.Speak, P.SendMessages, P.ReadMessageHistory, P.MoveMembers] }] }); criou = true; ctx.salvarCfg(guild.id, 'recepcao', { canal: canal.id });
  } else { // o histórico do chat some para os membros; administradores continuam vendo
    await canal.permissionOverwrites.edit(eu.id, { ViewChannel: true, Connect: true, Speak: true, SendMessages: true, ReadMessageHistory: true, MoveMembers: true }, { reason: 'Recepção com áudio' }); await canal.permissionOverwrites.edit(guild.id, { ReadMessageHistory: false, SendMessages: false, Speak: false }, { reason: 'Recepção com áudio' });
  } return { canal, criou };
}
function situacao(ctx, guild) {
  const c = conf(ctx, guild.id); const a = audioDe(ctx, guild.id); const canal = canalDe(ctx, guild); const n = ctx.db.get('SELECT COUNT(*) AS n FROM recepcao_fichas WHERE guild = ?', guild.id).n;
  return ctx.embed('Recepção com áudio', [`**Situação:** ${ligada(ctx, guild) ? '✅ ligada' : '❌ desligada. Use `/recepcao ligar`.'}`, `**Call:** ${canal ?? 'ainda não existe'}`, `**Áudio:** ${a.nome} (${seg(a.dur)})`, `**Triagem:** ${c.triagem ? `aos ${seg(a.momento)} do áudio` : 'desligada'}`,
    ...(c.triagem ? [`**Perguntas:** ${Object.entries(T.CAMPOS).filter(([k]) => c[k] !== 'desligado').map(([k, v]) => `${v}${c[k] === 'opcional' ? ' (opcional)' : ''}`).join(' · ') || 'nenhuma'}`, `**Respostas guardadas:** ${n}`] : []), '', 'Perguntas, opções e cargos: `/config` > **Recepção**.'].join('\n'), ligada(ctx, guild) ? 'ok' : 'info');
}
async function ligar(ctx, i, extra) { const { canal, criou } = await prepararCanal(ctx, i.guild); ctx.salvarCfg(i.guildId, 'recepcao', { ...extra, ativo: true }); await trocarTexto(ctx, i.guild); return { canal, criou }; }
const mostrar = (ctx, i, content) => { const a = audioDe(ctx, i.guildId); return i.editReply({ content, embeds: [situacao(ctx, i.guild)], files: [new AttachmentBuilder(a.ogg, { name: 'boas-vindas.ogg', description: 'Áudio que toca na call' })] }); };

async function liberar(ctx, i, id) {
  if (id === i.user.id) return 'Outra pessoa da equipe precisa liberar você.'; const n = ctx.db.run('DELETE FROM recepcao_revisar WHERE guild = ? AND usuario = ?', i.guildId, id).changes; if (!n) return `<@${id}> não está esperando a equipe.`;
  ctx.reiniciarPrazo?.(i.guild, id); await ctx.log(i.guild, 'Triagem liberada', `**Pessoa:** <@${id}>\n**Por:** <@${i.user.id}>`); return `✅ <@${id}> pode entrar na call de verificação e fazer a triagem de novo.`;
}
async function comando(i, ctx) {
  const sub = i.options.getSubcommand(); const gid = i.guildId; const c = conf(ctx, gid); const tri = i.options.getBoolean('triagem');
  if (sub === 'ligar') {
    const audio = i.options.getString('audio'); if (audio === 'proprio' && !fs.existsSync(proprio(ctx, gid))) return i.editReply('Ainda não há áudio do servidor. Envie com `/recepcao audio`.');
    const { canal, criou } = await ligar(ctx, i, { ...(audio ? { audio } : {}), ...(tri == null ? {} : { triagem: tri }) }); const verif = ctx.verif(gid)?.ativo;
    return mostrar(ctx, i, `✅ Recepção ligada em ${canal}. ${criou ? 'Criei essa call agora. ' : ''}${verif ? 'Quem entrar ganha o cargo +18 na hora e ouve o áudio.' : 'Ela só recebe as pessoas. **Para confirmar a idade pelo Discord**, use também `/verificacao configurar`: ele cria a verificação +18, e o áudio passa a tocar nela.'}`);
  }
  if (sub === 'audio') {
    const f = i.options.getAttachment('arquivo'); const em = i.options.getInteger('triagem_aos'); if (f.size > 25e6) return i.editReply('O arquivo pode ter até 25 MB.'); if (/^(image|text)\//.test(f.contentType ?? '')) return i.editReply('Isso não é um áudio. Envie em mp3, ogg, wav ou webm.');
    const b = await K.baixar(f.url).catch(() => null); if (!b) return i.editReply('Não consegui baixar o arquivo. Tente de novo.'); const r = await A.preparar(b); if (em != null && em >= r.segundos) return i.editReply(`O áudio tem ${seg(r.segundos)}. Escolha um segundo antes do fim para a triagem.`);
    fs.mkdirSync(pasta(ctx), { recursive: true }); const alvo = proprio(ctx, gid); fs.writeFileSync(`${alvo}.novo`, r.ogg); fs.renameSync(`${alvo}.novo`, alvo); const triagem = tri ?? (em != null ? true : c.triagem);
    await ligar(ctx, i, { audio: 'proprio', momento: em, triagem }); return mostrar(ctx, i, `✅ Áudio trocado. ${triagem ? em == null ? `Você não disse o segundo da triagem: vou marcar a pessoa aos ${seg(r.segundos * 0.2)} (20% do áudio).` : `Vou marcar a pessoa para a triagem aos ${seg(em)}.` : 'Sem triagem.'} O próximo que entrar já ouve este.`);
  }
  if (sub === 'ver') return mostrar(ctx, i, '');
  if (sub === 'desligar') { ctx.salvarCfg(gid, 'recepcao', { ativo: false }); const s = salas.get(gid); if (s) await encerrar(ctx, i.guild, s); await trocarTexto(ctx, i.guild); return i.editReply(`✅ Recepção desligada.${ctx.verif(gid)?.ativo ? ' A verificação volta a tirar a pessoa da call assim que entrega o cargo.' : ' A call continua no servidor: apague se não for usar.'} O \`/triagem\` ${c.triagem ? 'continua funcionando' : 'está desligado'}.`); }
  const alvo = i.options.getUser('pessoa');
  if (sub === 'liberar') return i.editReply({ content: await liberar(ctx, i, alvo.id), allowedMentions: { parse: [] } });
  const x = fichaDe(ctx, gid, alvo.id); return i.editReply({ content: x ? `**Triagem de <@${alvo.id}>** · <t:${Math.floor(x.em / 1000)}:D>\n${T.resumo(x) || 'Não respondeu as perguntas opcionais.'}` : `<@${alvo.id}> ${menorDe(ctx, gid, alvo.id) ? 'respondeu ter menos de 18 anos e espera a equipe.' : 'ainda não fez a triagem.'}`, allowedMentions: { parse: [] } });
}

const cmd = (n, d) => new SlashCommandBuilder().setName(n).setDescription(d); const oPessoa = (o) => o.setName('pessoa').setDescription('Quem').setRequired(true); const oTriagem = (o) => o.setName('triagem').setDescription('Marcar a pessoa para responder a triagem durante o áudio');
const situ = (chave, padrao) => ({ chave, nome: `Perguntar: ${T.CAMPOS[chave]}`, tipo: 'opcao', opcoes: T.SITUACOES, dica: padrao });
module.exports = {
  nome: 'recepcao', titulo: 'Recepção', prefixo: 'rc', descricao: 'Áudio de boas-vindas na call de verificação, com triagem.',
  padrao: { ativo: false, canal: null, audio: 'call', momento: null, triagem: true, cargos: true, maiores: true, canalFichas: null, genero: 'obrigatorio', idade: 'obrigatorio', status: 'opcional', dm: 'obrigatorio', nascimento: 'opcional', regiao: 'opcional',
    generos: ['Mulher', 'Homem', 'Mulher trans', 'Homem trans', 'Não binário', 'Prefiro não dizer'], relacoes: ['Solteiro(a)', 'Namorando', 'Casado(a)', 'Relacionamento aberto', 'Enrolado(a)', 'Prefiro não dizer'], dms: ['Aberta', 'Fechada', 'Pergunte antes'], regioes: ['Norte', 'Nordeste', 'Centro-Oeste', 'Sudeste', 'Sul', 'Fora do Brasil', 'Prefiro não dizer'] },
  campos: [
    { chave: 'triagem', nome: 'Triagem', tipo: 'bool', dica: 'Marca a pessoa durante o áudio e libera o /triagem.' }, { chave: 'cargos', nome: 'Dar cargos pelas respostas', tipo: 'bool', dica: 'Crio cada cargo na primeira vez que alguém escolhe a resposta.' },
    { chave: 'canalFichas', nome: 'Canal das fichas', tipo: 'canal', dica: 'Cada triagem vira uma ficha aqui. Use um canal só da equipe. Vazio: não publica.' }, { chave: 'maiores', nome: 'Só maiores de 18', tipo: 'bool', dica: 'Quem responder menos de 18 perde o cargo +18, e a equipe é avisada.' },
    situ('genero'), situ('idade'), situ('status'), situ('dm'), situ('nascimento', 'Vai para os aniversários, sem o ano. Opcional: divide o campo com a idade.'), situ('regiao'),
    { chave: 'generos', nome: 'Opções de gênero', tipo: 'lista', dica: 'Uma por linha, até 25.' }, { chave: 'relacoes', nome: 'Opções de status', tipo: 'lista', dica: 'Uma por linha, até 25.' }, { chave: 'dms', nome: 'Opções de DM', tipo: 'lista', dica: 'Uma por linha, até 25.' }, { chave: 'regioes', nome: 'Opções de região', tipo: 'lista', dica: 'Uma por linha, até 25.' },
  ],
  esquema: `CREATE TABLE IF NOT EXISTS recepcao_fichas (guild TEXT, usuario TEXT, genero TEXT, idade INTEGER, status TEXT, dm TEXT, regiao TEXT, em INTEGER, PRIMARY KEY (guild, usuario)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS recepcao_cargos (guild TEXT, campo TEXT, nome TEXT, cargo TEXT, PRIMARY KEY (guild, campo, nome)) WITHOUT ROWID; CREATE TABLE IF NOT EXISTS recepcao_revisar (guild TEXT, usuario TEXT, em INTEGER, PRIMARY KEY (guild, usuario)) WITHOUT ROWID;`,
  comandos: [
    { dados: cmd('recepcao', 'Áudio de boas-vindas na call de verificação')
      .addSubcommand((s) => s.setName('ligar').setDescription('Liga com um áudio pronto. Cria a call se ela não existir').addStringOption((o) => o.setName('audio').setDescription('Qual áudio tocar').addChoices(...Object.entries(PRONTOS).map(([value, [name]]) => ({ name, value })), { name: 'O que o servidor enviou', value: 'proprio' })).addBooleanOption(oTriagem))
      .addSubcommand((s) => s.setName('audio').setDescription('Envia o áudio do seu servidor').addAttachmentOption((o) => o.setName('arquivo').setDescription('mp3, ogg, wav ou webm, até 5 minutos').setRequired(true)).addIntegerOption((o) => o.setName('triagem_aos').setDescription('Segundo em que a pessoa é marcada para a triagem (padrão: 20% do áudio)').setMinValue(0).setMaxValue(A.MAX_SEG)).addBooleanOption(oTriagem))
      .addSubcommand((s) => s.setName('ver').setDescription('Mostra a situação e o áudio em uso')).addSubcommand((s) => s.setName('desligar').setDescription('Para de tocar o áudio'))
      .addSubcommand((s) => s.setName('ficha').setDescription('Vê as respostas de alguém').addUserOption(oPessoa)).addSubcommand((s) => s.setName('liberar').setDescription('Deixa refazer a triagem quem respondeu ter menos de 18 por engano').addUserOption(oPessoa)), permissao: 'admin', executar: comando },
    { dados: cmd('triagem', 'Responde ou muda a sua triagem'), permissao: 'todos', semDefer: true, executar: abrir },
  ],
  async componente(i, ctx) {
    const [, acao, dono] = i.customId.split(':'); if (acao === 'enviar') return enviar(i, ctx);
    if (acao === 'engano') { if (!ctx.ehStaff(i.member)) return i.reply({ content: 'Só a equipe pode liberar.', flags: 64 }); const t = await liberar(ctx, i, dono); await i.reply({ content: t, allowedMentions: { parse: [] }, ...(t.startsWith('✅') ? {} : { flags: 64 }) }); if (dono !== i.user.id) await i.message.edit({ components: [] }).catch(() => {}); return undefined; }
    if (acao === 'abrir') return dono === i.user.id ? abrir(i, ctx) : i.reply({ content: 'Este botão é de outra pessoa. Para a sua, use `/triagem`.', flags: 64 });
    if (acao === 'apagar') { await i.deferUpdate(); ctx.db.run('DELETE FROM recepcao_fichas WHERE guild = ? AND usuario = ?', i.guildId, i.user.id); await acertarCargos(ctx, i.member, null); return i.editReply({ content: '✅ Apaguei suas respostas e tirei os cargos da triagem. O aniversário, se você cadastrou, sai com `/aniversario remover`.', components: [] }); } return undefined;
  },
  preparar(ctx) {
    if (!ctx.db.all('PRAGMA table_info(recepcao_fichas)').some((x) => x.name === 'regiao')) ctx.db.exec('ALTER TABLE recepcao_fichas ADD COLUMN regiao TEXT'); // banco da primeira versão
    ctx.voz ??= require('../nucleo/voz'); salas.clear(); avisados.clear(); criando.clear();
    // Botão da triagem para a mensagem de chegada. null: não há o que perguntar, já respondeu, ou o áudio da call já cuida disso.
    ctx.botaoTriagem = (m) => { const c = conf(ctx, m.guild.id); return !c.triagem || ligada(ctx, m.guild) || fichaDe(ctx, m.guild.id, m.id) || menorDe(ctx, m.guild.id, m.id) || !T.modal(c, null) ? null : botao(`abrir:${m.id}`, 'Fazer a triagem', ButtonStyle.Success); };
    // A verificação chama antes de dar o cargo. true: a pessoa fica na call, e quem tira é a recepção.
    ctx.receber = async (m) => { if (!ligada(ctx, m.guild) || ctx.desligado) return false; try { await chegou(ctx, m); return true; } catch (e) { console.error(`[${m.guild.name}] recepção: ${e.message}`); return false; } }; ctx.triagemEmRevisao = (gid, uid) => menorDe(ctx, gid, uid);
    // Cumpriu o prazo do banimento por idade: volta podendo se verificar.
    ctx.bus.on('banVencido', ({ guild, id, caso }) => { if (ctx.db.get("SELECT 1 AS x FROM casos WHERE guild = ? AND numero = ? AND (origem = 'menor de idade' OR motivo = 'Servidor só para maiores de 18 anos')", guild.id, caso)) ctx.db.run('DELETE FROM recepcao_revisar WHERE guild = ? AND usuario = ?', guild.id, id); });
    ctx.bus.on('idsTrocados', ({ guild, mapa }) => { const c = conf(ctx, guild.id); ctx.salvarCfg(guild.id, 'recepcao', { canal: mapa.get(c.canal) ?? c.canal, canalFichas: mapa.get(c.canalFichas) ?? c.canalFichas }); for (const [de, para] of mapa) ctx.db.run('UPDATE recepcao_cargos SET cargo = ? WHERE guild = ? AND cargo = ?', para, guild.id, de); });
  },
  async aoLigar(ctx) { // sobras de um desligamento no meio de um áudio
    for (const g of ctx.client.guilds.cache.values()) { const canal = canalDe(ctx, g); if (!canal || !conf(ctx, g.id).ativo) continue; for (const o of [...canal.permissionOverwrites.cache.values()]) if (o.type === 1 && o.id !== g.members.me.id && o.allow.has(P.Connect)) await fecharPara(canal, o.id); if (!ctx.verif(g.id)?.ativo) for (const m of canal.members.values()) await m.voice.disconnect().catch(() => {}); }
  },
  aoDesligar() { for (const s of salas.values()) { clearInterval(s.rel); clearTimeout(s.t); s.voz?.sair(); } salas.clear(); },
  eventos: {
    async voiceStateUpdate(ctx, a, d) {
      const { guild } = d; if (d.channelId === a.channelId) return; const canal = canalDe(ctx, guild); const s = salas.get(guild.id);
      if (s && a.channelId === s.canal.id && d.id !== guild.client.user.id) await saiu(ctx, guild, d.id);
      // Na call da verificação, quem chama é ela, depois de conferir a entrada.
      if (!canal || d.channelId !== canal.id || ctx.verif(guild.id)?.ativo || !ligada(ctx, guild) || !d.member || d.member.user.bot || ctx.emQuarentena(guild.id, d.id)) return; if (!await ctx.receber(d.member)) await d.disconnect('Recepção').catch(() => {});
    },
    guildMemberRemove(ctx, m) { ctx.db.run('DELETE FROM recepcao_fichas WHERE guild = ? AND usuario = ?', m.guild.id, m.id); },
    async channelDelete(ctx, c) { const s = c.guild && salas.get(c.guild.id); if (s?.canal.id === c.id) { salas.delete(c.guild.id); clearInterval(s.rel); clearTimeout(s.t); s.voz?.sair(); } },
  },
  tempos, salas, audioDe, acertarCargos,
};
