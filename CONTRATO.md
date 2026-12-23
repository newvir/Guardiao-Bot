# Contrato dos módulos (leia index.js, nucleo/contexto.js, nucleo/util.js e modulos/geral.js antes)

Cada arquivo em modulos/ exporta:
{ nome, titulo, descricao, prefixo ('xx', único, customIds são 'xx:...', máx. 100 caracteres),
  padrao: {config padrão}, campos: [até 25 campos do /config; tipos: bool numero(min,max,unidade) opcao(opcoes:[[valor,nome]]) texto(max,validar) lista canal canais cargo cargos; dica opcional],
  esquema: 'CREATE TABLE IF NOT EXISTS ...' (prefixe as tabelas com o nome do módulo),
  comandos: [{ dados: SlashCommandBuilder|ContextMenuCommandBuilder, permissao: 'todos'|'staff'|'admin'|'dono', publico?: bool, semDefer?: bool (p/ modal), executar(i, ctx), autocompletar? }],
  componente(i, ctx)  // botões, menus e modais do prefixo. CONFIRA A PERMISSÃO AQUI: o núcleo não confere em componentes. aceitaDM: true se usar em DM.
  eventos: { nomeDoEventoDoDiscordjs(ctx, ...args) }, tarefas: [{cada: ms, fn(ctx)}],
  aoInstalar: 'texto do que /instalar liga', async instalar(guild, ctx) -> string|string[], preparar(ctx) (síncrono), aoLigar(ctx), aoDesligar(ctx) (até 5 s, ainda conectado: esvazie filas) }

O núcleo já faz deferReply (efêmero, salvo publico) antes de executar: use i.editReply. Erros lançados viram mensagem para o usuário.
Punir SEMPRE por ctx.punir / ctx.retirar; DM por ctx.dm; registro por ctx.log; decisão da staff por ctx.alertar; hora por ctx.agora(); banco por ctx.db (síncrono, node:sqlite; não passe undefined nem boolean).
ctx.punir com autor null nunca atinge staff nem bots. ctx.garantirCanalStaff(guild, chaveCfg, nome, {modulo, type, ...}) cria canal privado da staff.
ctx.bus (EventEmitter): 'punicao' {guild, usuarioId, tipo, caso, motivo, autorId, origem}, 'dm' {guild, usuarioId, mensagem}, 'dm-falhou', 'idsTrocados' {guild, mapa: Map antigo->novo} (backup recriou canais ou cargos: troque os IDs guardados em tabelas suas).
Comunicação entre módulos só por ctx.bus, ctx.cfg(guild, 'outro') com ?. , ou funções que você publica em ctx no preparar().
Sem dependências novas. CommonJS, Node >= 22.13, discord.js 14.28. Textos em português do Brasil, claros e curtos. Código compacto, comentários só onde o motivo não é óbvio.
Eventos podem trazer objetos parciais (partials ligados). Ignore bots, webhooks do próprio bot e DMs onde não couber. Toda memória por servidor/usuário precisa de limite ou limpeza.
Servidor pode ter milhares de membros e centenas de canais: não faça fetch em massa por evento.
