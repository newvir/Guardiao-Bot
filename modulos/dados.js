// Os dados de cada pessoa: baixar uma cópia ou apagar, pelos botões do /privacidade. O que protege o servidor (punições, notas, segurança) não sai por aqui.
const fs = require('node:fs'); const path = require('node:path'); const { ActionRowBuilder, ButtonBuilder, ButtonStyle: B, AttachmentBuilder } = require('discord.js'); const { HORA } = require('../nucleo/util');
const linha = (...c) => new ActionRowBuilder().addComponents(...c); const botao = (id, rotulo, estilo = B.Secondary) => new ButtonBuilder().setCustomId(`dd:${id}`).setLabel(rotulo).setStyle(estilo);

// sql: o que mostra e conta. some: comando que apaga (parâmetros: servidor, pessoa), quando é só apagar.
const COM_VOTO = '(SELECT id FROM comunidade_sugestoes WHERE guild = ?)';
const PARTES = [
  { nome: 'Números de mensagens e de call', sql: 'SELECT dia, canal, msgs FROM estatisticas_dados WHERE guild = ? AND usuario = ?', chave: 'estatisticas' },
  { nome: 'Aniversário', sql: 'SELECT dia, mes FROM aniversarios_datas WHERE guild = ? AND usuario = ? AND dia > 0', some: 'UPDATE aniversarios_datas SET dia = 0, mes = 0 WHERE guild = ? AND usuario = ?' }, // guarda quando mexeu, para apagar não servir de atalho para trocar; e não usa o /aniversario remover, que escreveria a data no registro
  { nome: 'Respostas da triagem', sql: 'SELECT genero, idade, status, dm, regiao FROM recepcao_fichas WHERE guild = ? AND usuario = ?', some: 'DELETE FROM recepcao_fichas WHERE guild = ? AND usuario = ?' },
  { nome: 'Cartão de perfil e imagem de fundo', sql: 'SELECT visual, frase, cargos, ocultos FROM perfil_pessoas WHERE guild = ? AND usuario = ?', some: 'DELETE FROM perfil_pessoas WHERE guild = ? AND usuario = ?' },
  { nome: 'Lembretes', sql: 'SELECT texto, em, repete FROM comunidade_lembretes WHERE guild = ? AND usuario = ?', some: 'DELETE FROM comunidade_lembretes WHERE guild = ? AND usuario = ?' },
  { nome: 'Presença em eventos passados', sql: `SELECT titulo, em FROM eventos WHERE guild = ? AND estado NOT IN ('marcado', 'lembrado', 'rolando') AND (vao || talvez) LIKE '%"' || ? || '"%'`, chave: 'eventos' },
  { nome: 'Participação em sorteios encerrados', sql: "SELECT s.premio, s.em FROM sorteios s JOIN sorteios_gente p ON p.sorteio = s.id WHERE s.guild = ? AND p.usuario = ? AND s.estado <> 'aberto'", some: "DELETE FROM sorteios_gente WHERE sorteio IN (SELECT id FROM sorteios WHERE guild = ? AND estado <> 'aberto') AND usuario = ?" },
  { nome: 'Votos em sugestões', sql: `SELECT sugestao, voto FROM comunidade_votos WHERE sugestao IN ${COM_VOTO} AND usuario = ?`, some: `DELETE FROM comunidade_votos WHERE sugestao IN ${COM_VOTO} AND usuario = ?` },
  { nome: 'Bumps no ranking', sql: 'SELECT em FROM bump_feitos WHERE guild = ? AND usuario = ?', some: 'UPDATE bump_feitos SET usuario = NULL WHERE guild = ? AND usuario = ?' },
  { nome: 'Respostas de formulários', sql: 'SELECT respostas, estado, em FROM formularios_respostas WHERE guild = ? AND usuario = ?' },
  { nome: 'Momentos do potinho do casal', sql: 'SELECT texto, em FROM casal_momentos WHERE guild = ? AND usuario = ?', some: 'DELETE FROM casal_momentos WHERE guild = ? AND usuario = ?' },
  { nome: 'Respostas às perguntas do casal', sql: 'SELECT texto, em FROM casal_respostas WHERE guild = ? AND usuario = ?', some: 'DELETE FROM casal_respostas WHERE guild = ? AND usuario = ?' },
  { nome: 'Seu nome nos itens das listas do casal', sql: 'SELECT texto, em FROM casal_itens WHERE guild = ? AND usuario = ?', some: 'UPDATE casal_itens SET usuario = NULL WHERE guild = ? AND usuario = ?' },
  { nome: 'Conversas encerradas com a equipe', sql: "SELECT m.direcao, m.conteudo, m.criado_em FROM atendimento_mensagens m WHERE m.guild = ? AND m.usuario = ? AND m.direcao <> 'nota'", chave: 'conversa' },
];
const SO_COPIA = [{ nome: 'Punições', sql: 'SELECT numero, tipo, motivo, criado_em FROM casos WHERE guild = ? AND usuario = ?' }, { nome: 'Sugestões', sql: 'SELECT id, texto, estado, em FROM comunidade_sugestoes WHERE guild = ? AND autor = ?' }];
const fundo = (ctx, g, u) => path.join(ctx.pasta, `perfil-${g}-${u}.png`);
// Conversa aberta ou de apelação é assunto em andamento da equipe: só sai depois de encerrada.
const conversaLivre = (ctx, g, u) => { const c = ctx.db.get('SELECT estado, apelacao FROM atendimento_conversas WHERE guild = ? AND usuario = ?', g, u); return !c || (c.estado === 'fechado' && !c.apelacao); };
function achar(ctx, g, u) { ctx.gravarContagem?.(); return PARTES.map((p) => ({ ...p, linhas: p.chave === 'conversa' && !conversaLivre(ctx, g, u) ? [] : ctx.db.all(p.sql, g, u) })).filter((p) => p.linhas.length || (p.nome.startsWith('Cartão') && fs.existsSync(fundo(ctx, g, u)))); }

function tela(ctx, i) {
  const l = achar(ctx, i.guildId, i.user.id); const sug = ctx.db.get('SELECT COUNT(*) AS n FROM comunidade_sugestoes WHERE guild = ? AND autor = ? AND anonima = 0', i.guildId, i.user.id).n; const arq = ctx.db.get('SELECT 1 AS x FROM arquivo_mensagens WHERE guild = ? AND autor = ? LIMIT 1', i.guildId, i.user.id);
  return { content: '', embeds: [ctx.embed('Apagar meus dados', `Neste servidor, isto **some e não volta**:\n${[...l.map((p) => `• ${p.nome}`), sug && '• Seu nome nas sugestões que mandou (o texto delas fica)'].filter(Boolean).join('\n') || '• Não achei nada seu para apagar.'}\n\nVocê também sai das estatísticas, senão a contagem começaria de novo. Os cargos que ganhou pela triagem saem junto.\n\n**Fica guardado:** punições, notas da equipe e registros de segurança${conversaLivre(ctx, i.guildId, i.user.id) ? '' : ', e a sua conversa aberta com a equipe'}. As mensagens que você escreveu no Discord também ficam: essas você apaga lá.${arq ? `\n\n📁 O dono deste servidor também guarda uma cópia das mensagens. Para apagar essa cópia, peça a <@${i.guild.ownerId}>.` : ''}`, 'aviso')], components: [linha(botao('sim', 'Apagar tudo isso', B.Danger).setDisabled(!l.length && !sug), botao('nao', 'Cancelar'))], allowedMentions: { parse: [] } };
}
async function apagar(ctx, guild, membro) {
  const g = guild.id; const u = membro.id; const mapa = ctx.modulos; const livre = conversaLivre(ctx, g, u); const sugestoes = ctx.db.all('SELECT id FROM comunidade_sugestoes WHERE guild = ? AND autor = ? AND anonima = 0', g, u);
  const falhas = []; const tentar = async (nome, fn) => { try { await fn(); } catch (e) { console.error(`[${guild.name}] apagar dados: ${nome}: ${e.message}`); falhas.push(nome); } };
  await tentar('formulários', () => mapa.get('formularios').esquecer(ctx, guild, u)); ctx.sairDaContagem(guild, u);
  ctx.db.transacao(() => {
    for (const e of ctx.db.all(`SELECT id, vao, talvez FROM eventos WHERE guild = ? AND estado NOT IN ('marcado', 'lembrado', 'rolando') AND (vao || talvez) LIKE '%"' || ? || '"%'`, g, u)) ctx.db.run('UPDATE eventos SET vao = ?, talvez = ? WHERE id = ?', ...[e.vao, e.talvez].map((x) => JSON.stringify(JSON.parse(x).filter((y) => y !== u))), e.id);
    for (const p of PARTES) if (p.some) ctx.db.run(p.some, g, u); ctx.db.run('DELETE FROM imagens_texto WHERE guild = ? AND usuario = ?', g, u); ctx.db.run("UPDATE comunidade_sugestoes SET anonima = 1, autor = '' WHERE guild = ? AND autor = ?", g, u); if (livre) { ctx.db.run('DELETE FROM atendimento_mensagens WHERE guild = ? AND usuario = ?', g, u); ctx.db.run('DELETE FROM atendimento_conversas WHERE guild = ? AND usuario = ?', g, u); }
  });
  await tentar('imagem do perfil', () => fs.rmSync(fundo(ctx, g, u), { force: true })); await tentar('cargos da triagem', () => mapa.get('recepcao').acertarCargos(ctx, membro, null)); for (const s of sugestoes.slice(0, 50)) await tentar('sugestões', () => mapa.get('comunidade').atualizarSug(ctx, guild, s.id)); return [...new Set(falhas)];
}
const usou = new Map();
async function componente(i, ctx) {
  const acao = i.customId.split(':')[1]; const g = i.guildId; const u = i.user.id;
  if (acao === 'copia') {
    const k = `${g}:${u}`; if ((usou.get(k) ?? 0) > ctx.agora()) return i.reply({ content: 'Você já baixou há pouco. Tente de novo daqui a 1 hora.', flags: 64 }); usou.set(k, ctx.agora() + HORA); if (usou.size > 1000) usou.delete(usou.keys().next().value);
    const abrir = (l) => l.map((x) => Object.fromEntries(Object.entries(x).map(([c, v]) => { if (typeof v === 'string' && /^[[{]/.test(v)) { try { return [c, JSON.parse(v)]; } catch { /* é texto mesmo */ } } return [c, v]; }))); const d = { servidor: i.guild.name, pessoa: i.user.tag, id: u, gerado_em: new Date(ctx.agora()).toISOString(), ...Object.fromEntries([...achar(ctx, g, u), ...SO_COPIA.map((p) => ({ ...p, linhas: ctx.db.all(p.sql, g, u) })).filter((p) => p.linhas.length)].map((p) => [p.nome, abrir(p.linhas)])) };
    let t = JSON.stringify(d, null, 1); if (t.length > 8e6) { d['Números de mensagens e de call'] = 'São muitas linhas. Veja o total em /stats membro.'; t = JSON.stringify(d, null, 1).slice(0, 8e6); } return i.reply({ content: 'Aqui está tudo que guardo sobre você neste servidor, menos as notas internas e os registros de segurança.', files: [new AttachmentBuilder(Buffer.from(t), { name: 'meus-dados.json' })], flags: 64 });
  }
  if (acao === 'ver') return i.update(tela(ctx, i)); if (acao === 'nao') return i.update({ content: 'Nada foi apagado.', embeds: [], components: [] }); if (acao !== 'sim') return undefined;
  await i.update({ content: 'Apagando…', embeds: [], components: [] }); const f = await apagar(ctx, i.guild, i.member); await ctx.log(i.guild, 'Dados apagados a pedido', `<@${u}> apagou os próprios dados pelo \`/privacidade\`. Punições, notas e registros de segurança continuam.`);
  return i.editReply(f.length ? `⚠️ Apaguei, mas não consegui terminar: ${f.join(', ')}. Avise a equipe.` : '✅ Seus dados foram apagados. Para voltar às estatísticas, use `/privacidade`.');
}
module.exports = { nome: 'dados', titulo: 'Dados pessoais', prefixo: 'dd', descricao: 'Cada pessoa baixa ou apaga os próprios dados.', padrao: {}, campos: [], comandos: [], componente, preparar() { usou.clear(); }, PARTES, botoes: () => [botao('copia', 'Baixar meus dados'), botao('ver', 'Apagar meus dados', B.Danger)] };
