// Configuração comum, painel /config, /instalar e /ajuda.
const {
  SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, ChannelSelectMenuBuilder,
  RoleSelectMenuBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, ChannelType, PermissionFlagsBits: P,
} = require('discord.js');
const { AVULSOS } = require('../nucleo/categorias');
const { cortar, explicar } = require('../nucleo/util');

// Tudo que alguma parte do bot usa. /instalar diz o que falta, para nada falhar calado.
const NECESSARIAS = {
  ViewChannel: 'Ver canais', SendMessages: 'Enviar mensagens', EmbedLinks: 'Inserir links', AttachFiles: 'Anexar arquivos', ReadMessageHistory: 'Ver histórico de mensagens', AddReactions: 'Adicionar reações', MentionEveryone: 'Mencionar @everyone e cargos',
  ManageRoles: 'Gerenciar cargos', ManageChannels: 'Gerenciar canais', ManageGuild: 'Gerenciar servidor', ManageMessages: 'Gerenciar mensagens', ManageThreads: 'Gerenciar tópicos', ManageWebhooks: 'Gerenciar webhooks', ViewAuditLog: 'Ver registro de auditoria',
  CreatePublicThreads: 'Criar tópicos públicos', CreatePrivateThreads: 'Criar tópicos privados', SendMessagesInThreads: 'Enviar mensagens em tópicos', CreateInstantInvite: 'Criar convite',
  KickMembers: 'Expulsar membros', BanMembers: 'Banir membros', ModerateMembers: 'Aplicar castigo a membros', Connect: 'Conectar', Speak: 'Falar', MoveMembers: 'Mover membros', MuteMembers: 'Silenciar membros na voz', ManageNicknames: 'Gerenciar apelidos', UseExternalApps: 'Usar apps externos', CreateGuildExpressions: 'Criar expressões', ManageGuildExpressions: 'Gerenciar expressões',
};

const linha = (...c) => new ActionRowBuilder().addComponents(...c);
const botao = (id, rotulo, estilo = ButtonStyle.Secondary) => new ButtonBuilder().setCustomId(id).setLabel(rotulo).setStyle(estilo);

function mostrar(campo, v) {
  if (campo.tipo === 'bool') return v ? '✅ ligado' : '❌ desligado';
  if (v == null || v === '' || (Array.isArray(v) && !v.length)) return '—';
  if (campo.tipo === 'canal') return `<#${v}>`;
  if (campo.tipo === 'canais') return v.map((x) => `<#${x}>`).join(' ');
  if (campo.tipo === 'cargo') return `<@&${v}>`;
  if (campo.tipo === 'cargos') return v.map((x) => `<@&${x}>`).join(' ');
  if (campo.tipo === 'opcao') return campo.opcoes.find(([k]) => k === v)?.[1] ?? v;
  if (campo.tipo === 'lista') return cortar(v.join(', '), 120);
  return `${v}${campo.unidade ? ` ${campo.unidade}` : ''}`;
}
const comCampos = (ctx) => [...ctx.modulos.values()].filter((m) => m.campos?.length);

function tela(ctx, guildId, nome, chave, aviso) {
  const mods = comCampos(ctx);
  const mod = mods.find((m) => m.nome === nome) ?? mods[0];
  const cfg = ctx.cfg(guildId, mod.nome);
  const campo = mod.campos.find((c) => c.chave === chave);
  const linhas = [
    linha(new StringSelectMenuBuilder().setCustomId('cfg:mod').addOptions(mods.map((m) => ({ value: m.nome, label: m.titulo, description: cortar(m.descricao, 100), default: m === mod })))),
    linha(new StringSelectMenuBuilder().setCustomId(`cfg:campo:${mod.nome}`).setPlaceholder('Escolha o que mudar').addOptions(mod.campos.map((c) => ({ value: c.chave, label: cortar(c.nome, 100), description: c.dica ? cortar(c.dica, 100) : undefined, default: c === campo })))),
  ];
  const id = `cfg:valor:${mod.nome}:${campo?.chave}`;
  if (campo?.tipo === 'opcao') linhas.push(linha(new StringSelectMenuBuilder().setCustomId(id).addOptions(campo.opcoes.map(([value, label]) => ({ value: String(value), label, default: cfg[campo.chave] === value })))));
  if (['canal', 'canais'].includes(campo?.tipo)) linhas.push(linha(new ChannelSelectMenuBuilder().setCustomId(id).setMinValues(0).setMaxValues(campo.tipo === 'canal' ? 1 : 25).setChannelTypes(campo.canalTipos ?? [ChannelType.GuildText, ChannelType.GuildAnnouncement]).setPlaceholder('Escolha (vazio limpa)')));
  if (['cargo', 'cargos'].includes(campo?.tipo)) linhas.push(linha(new RoleSelectMenuBuilder().setCustomId(id).setMinValues(0).setMaxValues(campo.tipo === 'cargo' ? 1 : 25).setPlaceholder('Escolha (vazio limpa)')));
  const corpo = mod.campos.map((c) => `${c === campo ? '▸ ' : ''}**${c.nome}:** ${mostrar(c, cfg[c.chave])}`).join('\n');
  return { content: '', embeds: [ctx.embed(`Configuração · ${mod.titulo}`, `${aviso ? `${aviso}\n\n` : ''}${mod.descricao}\n\n${corpo}${campo?.dica ? `\n\n*${campo.dica}*` : ''}`)], components: linhas };
}

// Mostra só o que está ligado neste servidor e que a pessoa pode usar. Os nomes são clicáveis.
function telaAjuda(ctx, i, id) {
  const cats = ctx.categorias.map((c) => ({ ...c, lista: c.comandos.filter((x) => ctx.podeUsar(i, x.permissao)) })).filter((c) => c.lista.length && ctx.categoriaLigada(i.guildId, c.id));
  const reais = cats.filter((x) => x.id !== 'geral'); if (!cats.length) return { content: 'Nenhum comando está ligado para você neste servidor.', embeds: [], components: [] };
  const link = (nome) => { const n = ctx.idComando(i.guildId, nome.split(' ')[0]); return n ? `</${nome}:${n}>` : `**/${nome}**`; }; const subsDe = (d) => d.options?.filter((o) => o.type <= 2) ?? [];
  // Alguns subcomandos são de poucos, embora o comando seja de mais gente. A descrição começa dizendo de quem.
  const deQuem = (o) => !/^Administradores:/.test(o.description) || i.memberPermissions.has(P.Administrator); const paraMim = (o) => deQuem(o) && (!/^Dono:/.test(o.description) || i.user.id === i.guild.ownerId) && (!/^Equipe:/.test(o.description) || ctx.ehStaff(i.member)); const doNome = new Map(reais.flatMap((x) => x.lista).map((x) => [x.dados.name, x.dados.toJSON()]));
  const avulsos = AVULSOS.flatMap((nome) => { const [base, sub] = nome.split(' '); const d = doNome.get(base); if (!d) return []; const x = sub ? subsDe(d).find((o) => o.name === sub) : d; return x && paraMim(x) ? [`${link(nome)} ${x.description}`] : []; });
  const telas = [...(avulsos.length ? [{ id: 'inicio', nome: 'Comece aqui', descricao: 'Funcionam na hora, sem configurar nada antes.' }] : []), ...cats]; const c = telas.find((x) => x.id === id) ?? telas[0];
  const texto = c.id === 'inicio' ? avulsos.join('\n') : c.lista.map((x) => {
    const d = x.dados.toJSON(); if (d.type && d.type !== 1) return `**${d.name}**: segure a ${d.type === 3 ? 'mensagem' : 'pessoa'} (no computador, botão direito) > **Apps**`;
    const subs = subsDe(d).filter(paraMim); return subs.length ? subs.map((o) => `${link(`${d.name} ${o.name}`)} ${o.description}`).join('\n') : `${link(d.name)} ${d.description}`;
  }).join('\n');
  const fim = i.memberPermissions.has(P.Administrator) ? '\n\n-# Comandos demais? Escolha o que aparece em `/modulos`.' : '';
  return { content: '', embeds: [ctx.embed(`Ajuda · ${c.nome}`, `${c.descricao}\nToque em um comando para usar.\n\n${texto}${fim}`)], components: [linha(new StringSelectMenuBuilder().setCustomId('cfg:ajuda').addOptions(telas.map((x) => ({ value: x.id, label: x.nome, description: cortar(x.descricao, 100), default: x.id === c.id }))))] };
}

function telaModulos(ctx, gid, aviso) {
  const cats = ctx.categorias.filter((c) => c.id !== 'geral'); const on = (c) => ctx.categoriaLigada(gid, c.id); const l = (c) => `${on(c) ? '✅' : '❌'} **${c.nome}** · ${c.descricao}`;
  const n = ctx.categorias.filter((c) => on(c)).reduce((s, c) => s + c.comandos.length, 0);
  return { content: '', embeds: [ctx.embed('O que aparece neste servidor', `${aviso ? `${aviso}\n\n` : ''}**Liga e desliga de verdade**\n${cats.filter((c) => c.liga).map(l).join('\n')}\n\n**Só mostra ou esconde os comandos**\n${cats.filter((c) => !c.liga).map(l).join('\n')}\n\nEsconder a proteção **não** a desliga: ela continua trabalhando. Para mudar o que ela faz, use \`/config\`.\n\n-# ${n} comandos à mostra. Membros comuns veem só os deles.`)],
    components: [linha(new StringSelectMenuBuilder().setCustomId('cfg:cats').setPlaceholder('Marque o que quer usar').setMinValues(0).setMaxValues(cats.length).addOptions(cats.map((c) => ({ value: c.id, label: c.nome, description: cortar(c.descricao, 100), default: on(c) })))), linha(botao('cfg:preset:dia', 'Só o dia a dia'), botao('cfg:preset:tudo', 'Mostrar todos os comandos'))] };
}

// Sem isto, uma conta de administrador invadida desligaria as proteções sem deixar rastro. Trocar o próprio canal de registros avisa também no antigo.
async function registrarMudanca(ctx, i, mod, campo, antes, agora) {
  if (JSON.stringify(antes ?? null) === JSON.stringify(agora ?? null)) return; const ver = (v) => cortar(mostrar(campo, v), 900);
  const titulo = 'Configuração mudada'; const texto = `**${mod.titulo} › ${campo.nome}**\n**Antes:** ${ver(antes)}\n**Agora:** ${ver(agora)}\n**Por:** <@${i.user.id}>`; await ctx.log(i.guild, titulo, texto, 'aviso');
  const velho = mod.nome === 'geral' && campo.chave === 'canalLogs' ? i.guild.channels.cache.get(antes) : null; if (velho?.isTextBased()) await velho.send({ embeds: [ctx.embed(titulo, texto, 'aviso')], allowedMentions: { parse: [] } }).catch(() => {});
}

// Mantém os canais privados visíveis só para os cargos da staff atuais.
async function acessoStaff(ctx, guild, antes, agora) {
  const cat = ctx.cfg(guild.id, 'geral').categoriaStaff;
  if (!cat) return;
  for (const c of guild.channels.cache.filter((x) => (x.id === cat || x.parentId === cat) && x.permissionOverwrites).values()) {
    for (const id of agora) if (guild.roles.cache.has(id) && id !== guild.id && !antes.includes(id)) await c.permissionOverwrites.edit(id, { ViewChannel: true, ReadMessageHistory: true }).catch((e) => console.error(e.message));
    for (const id of antes) if (!agora.includes(id) && c.permissionOverwrites.cache.has(id)) await c.permissionOverwrites.delete(id).catch((e) => console.error(e.message));
  }
}

function lerTexto(campo, txt) {
  if (campo.tipo === 'numero') {
    const n = Number(txt.replace(',', '.'));
    if (txt.trim() === '' || !Number.isFinite(n) || n < campo.min || n > campo.max) throw new Error(`Use um número entre ${campo.min} e ${campo.max}.`);
    return campo.decimal ? n : Math.round(n);
  }
  if (campo.tipo === 'lista') return [...new Set(txt.split('\n').map((x) => x.trim()).filter(Boolean))].slice(0, 500);
  if (campo.validar) { const erro = campo.validar(txt.trim()); if (txt.trim() && erro) throw new Error(erro); }
  return txt.trim() || null;
}

const barrado = (i, ctx) => (ctx.cfg(i.guildId, 'geral').soDono && i.user.id !== i.guild.ownerId ? '🔒 O dono do servidor deixou as configurações só para ele. Peça a ele para mudar.' : null);

module.exports = {
  NECESSARIAS,
  nome: 'geral', titulo: 'Geral', prefixo: 'cfg',
  descricao: 'Canais e cargos usados por todas as partes do bot.',
  padrao: { canalLogs: null, canalAlertas: null, cargoAlerta: null, cargosStaff: [], cargoQuarentena: null, canalQuarentena: null, categoriaStaff: null, soDono: false, imagens: true, escondidas: [] },
  esquema: 'CREATE TABLE IF NOT EXISTS imagens_texto (guild TEXT, usuario TEXT, PRIMARY KEY (guild, usuario));', // quem prefere ler em texto
  campos: [
    { chave: 'canalLogs', nome: 'Canal de registros', tipo: 'canal' },
    { chave: 'canalAlertas', nome: 'Canal de alertas', tipo: 'canal', dica: 'Onde a staff decide casos suspeitos. Vazio usa o de registros.' },
    { chave: 'cargoAlerta', nome: 'Cargo marcado nos alertas', tipo: 'cargo' },
    { chave: 'cargosStaff', nome: 'Cargos da staff', tipo: 'cargos', dica: 'Nunca são punidos automaticamente e podem usar os botões. Para os comandos aparecerem, o cargo também precisa de Castigar membros.' },
    { chave: 'imagens', nome: 'Respostas em imagem', tipo: 'bool', dica: 'Desligado, tudo volta a ser texto para o servidor inteiro. Ligado, cada pessoa ainda pode trocar no botão da resposta.' },
    { chave: 'soDono', nome: 'Só o dono muda configurações', tipo: 'bool', dica: 'Vale para /config, /modulos e /instalar. Só o dono liga e desliga.' },
  ],
  comandos: [
    { dados: new SlashCommandBuilder().setName('config').setDescription('Painel com todas as opções do bot'), permissao: 'admin', executar: (i, ctx) => i.editReply(barrado(i, ctx) ?? tela(ctx, i.guildId)) },
    {
      dados: new SlashCommandBuilder().setName('instalar').setDescription('Cria os canais da staff e liga as proteções recomendadas'), permissao: 'admin',
      executar: (i, ctx) => i.editReply(barrado(i, ctx) ?? {
        embeds: [ctx.embed('Instalação (nada foi alterado)', ['Vou criar o que ainda não existir:', '• Categoria privada **Staff** com canais de registros e alertas', '• Cargo **Quarentena**, que esconde todos os canais',
          ...[...ctx.modulos.values()].filter((m) => m.aoInstalar).map((m) => `• **${m.titulo}:** ${m.aoInstalar}`), '', 'Depois ajuste tudo no `/config`.'].join('\n'), 'aviso')],
        components: [linha(botao('cfg:instalar', 'Instalar', ButtonStyle.Success), botao('cfg:cancelar', 'Cancelar'))],
      }),
    },
    {
      dados: new SlashCommandBuilder().setName('ajuda').setDescription('Mostra os comandos por assunto, prontos para tocar'), permissao: 'todos',
      executar: (i, ctx) => i.editReply(telaAjuda(ctx, i)),
    },
    { dados: new SlashCommandBuilder().setName('modulos').setDescription('Liga, desliga e esconde partes do bot'), permissao: 'admin', executar: (i, ctx) => i.editReply(barrado(i, ctx) ?? telaModulos(ctx, i.guildId)) },
  ],
  async componente(i, ctx) {
    if (i.customId.startsWith('cfg:ver:')) return ctx.trocarImagem(i);
    if (i.customId === 'cfg:ajuda') return i.update(telaAjuda(ctx, i, i.values[0]));
    if (!i.memberPermissions.has(P.Administrator)) return i.reply({ content: 'Só administradores.', flags: 64 });
    const nao = barrado(i, ctx); if (nao) return i.reply({ content: nao, flags: 64 });
    const [, acao, nomeMod, chave] = i.customId.split(':');
    if (acao === 'cancelar') return i.update({ content: 'Cancelado.', embeds: [], components: [] });
    if (acao === 'cats' || acao === 'preset') {
      const cats = ctx.categorias.filter((c) => c.id !== 'geral'); const antes = new Map(cats.map((c) => [c.id, ctx.categoriaLigada(i.guildId, c.id)]));
      const quer = (c) => (acao === 'cats' ? i.values.includes(c.id) : c.liga ? antes.get(c.id) : nomeMod === 'tudo' || c.diario); // os botões prontos só mexem no que aparece
      await i.deferUpdate(); for (const c of cats) if (quer(c) !== antes.get(c.id)) ctx.ligarCategoria(i.guildId, c.id, quer(c));
      const erro = await ctx.sincronizarComandos(i.guild); const dicas = cats.filter((c) => c.dica && !antes.get(c.id) && quer(c)).map((c) => `➡️ ${c.dica}`); const parou = cats.filter((c) => c.liga && antes.get(c.id) && !quer(c)).map((c) => c.nome);
      const mudou = cats.filter((c) => quer(c) !== antes.get(c.id)); if (mudou.length) await ctx.log(i.guild, 'Partes do bot alteradas', `${mudou.map((c) => `${quer(c) ? '✅' : '❌'} ${c.nome}`).join('\n')}\n**Por:** <@${i.user.id}>`);
      return i.editReply(telaModulos(ctx, i.guildId, [erro ? `⚠️ Salvei, mas o Discord não atualizou a lista: ${erro}` : '✅ Salvo. Se a lista não mudar, aperte **Ctrl+R**.', ...(parou.length ? [`Parou de funcionar: ${parou.join(', ')}. O que já estava guardado continua guardado.`] : []), ...dicas].join('\n')));
    }
    if (acao === 'instalar') {
      await i.update({ content: 'Instalando…', embeds: [], components: [] });
      return ctx.comTrava(i.guildId, 'instalação', async () => {
        const feitos = []; const erros = [];
        const tentar = async (nome, fn) => { try { const r = await fn(); if (r) feitos.push(...[r].flat()); } catch (e) { erros.push(`${nome}: ${explicar(e)}`); } };
        await tentar('Canais da staff', () => ctx.garantirStaff(i.guild));
        await tentar('Quarentena', async () => { const r = await ctx.garantirQuarentena(i.guild); const f = ctx.furosQuarentena(i.guildId); if (f.length) erros.push(`Quarentena: não consigo esconder ${f.length} canais: ${cortar(f.map((x) => `<#${x}>`).join(' '), 400)}`); return `Cargo ${r}`; });
        for (const m of ctx.modulos.values()) if (m.instalar) await tentar(m.titulo, () => m.instalar(i.guild, ctx));
        const falta = Object.keys(NECESSARIAS).filter((p) => !i.guild.members.me.permissions.has(P[p])).map((p) => NECESSARIAS[p]);
        if (falta.length) erros.unshift(`**Falta no meu cargo:** ${falta.join(', ')}. Dê essas permissões e use \`/instalar\` de novo.`);
        return i.editReply({ embeds: [ctx.embed('Instalação', [...feitos.map((x) => `✅ ${x}`), ...erros.map((x) => `⚠️ ${x}`)].join('\n') || 'Tudo já existia.', erros.length ? 'aviso' : 'ok')], content: '' });
      });
    }
    if (acao === 'mod') return i.update(tela(ctx, i.guildId, i.values[0]));
    const mod = ctx.modulos.get(nomeMod);
    if (acao === 'campo') {
      const campo = mod.campos.find((c) => c.chave === i.values[0]);
      const atual = ctx.cfg(i.guildId, mod.nome)[campo.chave];
      if (campo.chave === 'soDono' && mod.nome === 'geral' && i.user.id !== i.guild.ownerId) return i.update(tela(ctx, i.guildId, mod.nome, null, '⚠️ Só o dono do servidor liga ou desliga essa opção.'));
      if (campo.tipo === 'bool') { ctx.salvarCfg(i.guildId, mod.nome, { [campo.chave]: !atual }); await registrarMudanca(ctx, i, mod, campo, atual, !atual); return i.update(tela(ctx, i.guildId, mod.nome, null, `✅ ${campo.nome}: ${mostrar(campo, !atual)}`)); }
      if (['numero', 'texto', 'lista'].includes(campo.tipo)) {
        const inp = new TextInputBuilder().setCustomId('v').setLabel(cortar(campo.nome, 45)).setRequired(false).setStyle(campo.tipo === 'numero' ? TextInputStyle.Short : TextInputStyle.Paragraph).setMaxLength(campo.tipo === 'numero' ? 20 : Math.min(campo.max ?? 4000, 4000));
        const texto = Array.isArray(atual) ? atual.join('\n') : String(atual ?? '');
        if (texto.length > 4000) return i.update(tela(ctx, i.guildId, mod.nome, null, `⚠️ ${campo.nome} tem itens demais para editar aqui (o Discord aceita 4000 letras). Nada foi mudado.`));
        if (texto) inp.setValue(texto.slice(0, campo.tipo === 'numero' ? 20 : Math.min(campo.max ?? 4000, 4000)));
        if (campo.dica || campo.tipo === 'lista') inp.setPlaceholder(cortar(campo.tipo === 'lista' ? 'Um por linha' : campo.dica, 100));
        return i.showModal(new ModalBuilder().setCustomId(`cfg:modal:${mod.nome}:${campo.chave}`).setTitle(cortar(mod.titulo, 45)).addComponents(linha(inp)));
      }
      return i.update(tela(ctx, i.guildId, mod.nome, campo.chave));
    }
    const campo = mod.campos.find((c) => c.chave === chave);
    let v;
    if (acao === 'modal') {
      try { v = lerTexto(campo, i.fields.getTextInputValue('v')); } catch (e) { return i.update(tela(ctx, i.guildId, mod.nome, null, `⚠️ ${campo.nome}: ${e.message}`)); }
    } else if (campo.tipo === 'opcao') v = campo.opcoes.find(([k]) => String(k) === i.values[0])[0];
    else {
      const ids = i.values.filter((x) => x !== i.guildId); // o menu de cargos também mostra @everyone, que faria de todos a staff
      v = ['canal', 'cargo'].includes(campo.tipo) ? ids[0] ?? null : ids;
    }
    const antes = ctx.cfg(i.guildId, mod.nome)[campo.chave];
    ctx.salvarCfg(i.guildId, mod.nome, { [campo.chave]: v });
    await registrarMudanca(ctx, i, mod, campo, antes, v);
    await i.update(tela(ctx, i.guildId, mod.nome, campo.chave, `✅ ${campo.nome} salvo.`));
    if (mod.nome === 'geral' && campo.chave === 'cargosStaff') await acessoStaff(ctx, i.guild, antes, v);
  },
  // Cria a categoria privada e os canais básicos.
  preparar(ctx) {
    ctx.garantirCanalStaff = async (guild, chave, nome, { modulo = 'geral', type = ChannelType.GuildText, ...extra } = {}) => {
      const existente = guild.channels.cache.get(ctx.cfg(guild.id, modulo)[chave]);
      if (existente) return existente;
      const g = ctx.cfg(guild.id, 'geral');
      const eu = guild.members.me;
      let cat = guild.channels.cache.get(g.categoriaStaff);
      const acesso = [
        { id: guild.id, deny: [P.ViewChannel] },
        { id: eu.id, allow: [P.ViewChannel, P.SendMessages, P.EmbedLinks, P.AttachFiles, P.ReadMessageHistory, P.CreatePublicThreads, P.SendMessagesInThreads, P.ManageThreads, P.AddReactions].filter((p) => eu.permissions.has(p)) },
        ...g.cargosStaff.filter((id) => guild.roles.cache.has(id)).map((id) => ({ id, allow: [P.ViewChannel, P.ReadMessageHistory].filter((p) => eu.permissions.has(p)) })),
      ];
      if (!cat) {
        cat = await guild.channels.create({ name: 'Staff', type: ChannelType.GuildCategory, permissionOverwrites: acesso, reason: 'Instalação do bot' });
        ctx.salvarCfg(guild.id, 'geral', { categoriaStaff: cat.id });
      }
      const canal = await guild.channels.create({ name: nome, type, parent: cat.id, permissionOverwrites: acesso, reason: 'Instalação do bot', ...extra });
      ctx.salvarCfg(guild.id, modulo, { [chave]: canal.id });
      return canal;
    };
    ctx.garantirStaff = async (guild) => [`${await ctx.garantirCanalStaff(guild, 'canalLogs', 'bot-registros')}`, `${await ctx.garantirCanalStaff(guild, 'canalAlertas', 'bot-alertas')}`];
  },
};
