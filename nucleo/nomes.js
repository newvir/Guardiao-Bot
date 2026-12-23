// Enfeites de nomes de canais, categorias e cargos: estilos, letras, emojis automáticos, limpeza e largura estimada.
const EMOJI = /(?:\p{Regional_Indicator}{2}|[0-9#*]\ufe0f?\u20e3|\p{Extended_Pictographic}(?:\ufe0f|[\u{1f3fb}-\u{1f3ff}])*(?:\u200d\p{Extended_Pictographic}(?:\ufe0f|[\u{1f3fb}-\u{1f3ff}])*)*|[\ufe0e\ufe0f\u200d\u{1f3fb}-\u{1f3ff}\u{e0020}-\u{e007f}])/gu;
const BASE = [...'abcdefghijklmnopqrstuvwxyz'];
const MINI = [...'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡxʏᴢ'];
const NEGRITO = (c) => { const n = c.charCodeAt(0); if (n >= 97 && n <= 122) return String.fromCodePoint(0x1d5ee + n - 97); if (n >= 65 && n <= 90) return String.fromCodePoint(0x1d5d4 + n - 65); if (n >= 48 && n <= 57) return String.fromCodePoint(0x1d7ec + n - 48); return c; };
const semAcento = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const LETRAS = {
  normal: { nome: 'normal', fn: (s) => s }, maiuscula: { nome: 'MAIÚSCULAS', fn: (s) => s.toUpperCase() },
  mini: { nome: 'ᴍɪɴɪ', fn: (s) => [...semAcento(s).toLowerCase()].map((c) => MINI[BASE.indexOf(c)] ?? c).join('') }, negrito: { nome: '𝗻𝗲𝗴𝗿𝗶𝘁𝗼', fn: (s) => [...semAcento(s)].map(NEGRITO).join('') },
};
const DE_MINI = new Map([...MINI.map((c, i) => [c, BASE[i]]), ['ғ', 'f'], ['s', 's'], ['ꞯ', 'q']]);
// {e} = emoji, {n} = nome. A árvore escolhe o canto conforme a posição na categoria.
const ESTILOS = {
  canal: {
    ponto: ['💬・geral', '{e}・{n}'], barra: ['💬┃geral', '{e}┃{n}'], fina: ['💬│geral', '{e}│{n}'], pontilhada: ['💬┊geral', '{e}┊{n}'], canto: ['「💬」geral', '「{e}」{n}'], arvore: ['╭・💬・geral', '{a}・{e}・{n}'],
    arvore2: ['╭・geral', '{a}・{n}'], so_ponto: ['・geral', '・{n}'], so_barra: ['┃geral', '┃{n}'], estrela: ['✦・geral', '✦・{n}'], seta: ['➜・geral', '➜・{n}'],
  },
  categoria: {
    linhas: ['─── GERAL ───', '─── {n} ───'], grossas: ['━━ GERAL ━━', '━━ {n} ━━'], duplas: ['═══ GERAL ═══', '═══ {n} ═══'], moldura: ['╭── GERAL ──╮', '╭── {n} ──╮'], canto: ['「 GERAL 」', '「 {n} 」'], bloco: ['【 GERAL 】', '【 {n} 】'],
    estrela: ['✦ GERAL ✦', '✦ {n} ✦'], losango: ['◆ GERAL', '◆ {n}'], emoji: ['💬 GERAL', '{e} {n}'], emojis: ['💬 ── GERAL ── 💬', '{e} ── {n} ── {e}'], iguais: ['💬 | === GERAL === | 💬', '{e} | === {n} === | {e}'],
  },
  cargo: {
    colchete: ['[Membro]', '[{n}]'], canto: ['「Membro」', '「{n}」'], bloco: ['【Membro】', '【{n}】'], ponto: ['・Membro', '・{n}'], barra: ['┃ Membro', '┃ {n}'], estrela: ['✦ Membro', '✦ {n}'], estrelas: ['✦ Membro ✦', '✦ {n} ✦'], losango: ['◆ Membro', '◆ {n}'], emoji: ['👥 Membro', '{e} {n}'], emoji_ponto: ['👥・Membro', '{e}・{n}'], divisoria: ['─── Membro ───', '─── {n} ───'],
  },
};
// Só emojis que já nascem coloridos: os que dependem de um seletor extra saem mais estreitos e desalinham a lista.
const DICIONARIO = [
  ['📜', 'regra regras rules leis'], ['📢', 'aviso avisos anuncio anuncios announcements news novidades noticias comunicado comunicados'], ['👋', 'boas-vindas bem-vindo welcome entrada chegada apresentacao apresentacoes'], ['🔞', '+18 18+ nsfw adulto'], ['✅', 'verificacao verificar verificado verify'],
  ['🎫', 'suporte support ticket tickets atendimento ajuda help'], ['❓', 'duvida duvidas pergunta perguntas perguntas-frequentes faq'], ['💡', 'sugestao sugestoes suggestions ideia ideias'], ['🐛', 'bug bugs bug-reports erros'], ['🤖', 'bot bots comando comandos commands comandos-de-bot'], ['🎉', 'evento eventos events festa sorteio sorteios giveaway'], ['📅', 'calendario agenda schedule reuniao reunioes'],
  ['💬', 'geral general chat conversa conversas papo bate-papo lounge main comunidade community'], ['😂', 'meme memes humor zoeira'], ['📷', 'foto fotos photo photos imagem imagens fotos-e-videos print prints mural'], ['🎬', 'video videos filme filmes clipe clipes clipes-e-prints midia midias media cinema assistindo'], ['🎵', 'musica musicas music som playlist'], ['🎨', 'arte artes art fan-arts desenho desenhos design'], ['🎮', 'jogo jogos game games gaming jogando gamer'], ['🔍', 'procurando-time procurando lfg busca'], ['🏆', 'ranking campeonato torneio conquistas competitivo'], ['📚', 'estudo estudos study material materiais biblioteca livros resources recursos materias'], ['📝', 'exercicio exercicios tarefas tarefa anotacoes redacao equipe-tarefas'], ['🎯', 'meta metas metas-do-dia foco objetivo objetivos'], ['🧮', 'exatas matematica fisica'], ['🌎', 'humanas geografia mundo internacional'], ['🧪', 'ciencias quimica biologia'], ['🔤', 'linguagens idiomas ingles portugues'],
  ['🔗', 'link links redes-sociais redes parceria parcerias parceiros'], ['📣', 'divulgacao divulgar propaganda promocao'], ['🔴', 'live lives lives-e-videos stream ao-vivo'], ['🐾', 'pet pets bichinhos animais'], ['🍔', 'comida receitas food culinaria'], ['🍻', 'bar boteco'], ['💰', 'economia loja vendas compras dinheiro'], ['🎂', 'aniversario aniversarios'], ['🚗', 'role roles viagem viagens'], ['🌟', 'recomendacoes destaque destaques starboard'], ['🔧', 'configuracao config dev programacao codigo dicas dicas-e-builds'], ['📰', 'atualizacoes updates patch'], ['🔒', 'privado private segredo exclusiva conversa-exclusiva staff equipe admin adm mod mods moderacao moderador equipe-conversa'], ['📋', 'log logs registro registros auditoria mod-logs bot-registros'], ['🚨', 'alerta alertas bot-alertas denuncia denuncias'], ['📦', 'arquivado arquivados arquivo'], ['💤', 'afk ausente intervalo descanso'], ['🔊', 'voz voice sala call'], ['👑', 'dono owner lider rei'], ['💎', 'vip booster boosters premium apoiador apoiadores'], ['👥', 'membro membros member members seguidor squad time dupla grupo amigos'], ['🎭', 'cargo cargos roles'], ['📌', 'informacoes info informacao importante comece-aqui'], ['🎓', 'estudante estudantes aluno alunos professor'],
];
const MAPA = new Map(DICIONARIO.flatMap(([e, t]) => t.split(' ').map((p) => [p, e])));
const chave = (s) => semAcento(s).toLowerCase().trim().replace(/\s+/g, '-');
function emojiPara(nome, tipo, voz) {
  const k = chave(nome); if (MAPA.has(k)) return MAPA.get(k);
  for (const p of k.split(/[-_/]+/)) if (p.length > 2 && MAPA.has(p)) return MAPA.get(p);
  return tipo === 'cargo' ? '🔹' : tipo === 'categoria' ? '📁' : voz ? '🔊' : '💬';
}

// ---------- limpar ----------
const ENFEITE = 'ʚɞ୨୧ᥫ᭡꧁꧂༺༻';
const paraLetras = (s) => [...s].map((c) => { const n = c.codePointAt(0); return n >= 0x1d400 && n <= 0x1d7ff ? c.normalize('NFKC') : DE_MINI.get(c) ?? c; }).join('');
const temEstilo = (s) => paraLetras(s) !== s;
function aparar(s) {
  let t = [...s].filter((c) => !ENFEITE.includes(c)).join('').replace(/^[^\p{L}\p{N}+(]+/u, '').replace(/[^\p{L}\p{N}+)!?#%.]+$/u, '');
  if (t.includes('(') !== t.includes(')')) t = t.replace(/^\(|\)$/g, '');
  return t.trim();
}
/** Nome sem emoji, símbolo nem letra estilizada. Vazio quando o nome era só enfeite. */
function simples(nome, texto = false) {
  const t = aparar(paraLetras(nome).replace(EMOJI, ' ').replace(/[^\p{L}\p{M}\p{N}\p{ASCII}\u2019ªº]+/gu, ' ').replace(/\s+/g, ' '));
  return texto ? t.replace(/\s+/g, '-').replace(/-{2,}/g, '-') : t;
}
function semEmoji(nome, texto = false) {
  if (!nome.match(EMOJI)) return nome;
  // O separador que vinha colado no emoji sai junto.
  const t = nome.replace(/「\s*|\s*」/g, (x) => (/「[^」]*\p{Extended_Pictographic}[^」]*」/u.test(nome) ? '' : x)).replace(new RegExp(`^(\\s*)${EMOJI.source}[\\s・┃│｜|┊┆⋆✦·:-]*`, 'u'), '$1').replace(new RegExp(`[\\s・┃│｜|┊┆⋆·:-]*${EMOJI.source}\\s*$`, 'u'), '').replace(EMOJI, '').replace(/\[\s*\]|\(\s*\)|【\s*】/g, '').replace(/([・┃│┊])(?:\s*[・┃│┊])+/g, '$1').replace(/\s+/g, ' ').trim();
  return texto ? t.replace(/\s+/g, '-') : t;
}

// ---------- montar ----------
/** alvo: { nome, tipo:'canal'|'categoria'|'cargo', texto(canal de texto), voz, lugar:'╭'|'├'|'╰' } ; o: { estilo, emoji:'auto'|'nenhum'|texto, lado:'inicio'|'fim'|'dois', letra, antes, depois } */
function montar(alvo, o) {
  if (o.estilo === 'sem_emoji') return semEmoji(alvo.nome, alvo.texto);
  const puro = simples(alvo.nome, alvo.texto); if (!puro || o.estilo === 'limpar') return puro;
  const n = alvo.texto && o.letra === 'maiuscula' ? puro : LETRAS[o.letra ?? 'normal'].fn(puro);
  const e = o.emoji === 'nenhum' ? '' : o.emoji && o.emoji !== 'auto' ? o.emoji : emojiPara(puro, alvo.tipo, alvo.voz);
  let m = o.estilo === 'proprio' ? `${o.antes ?? ''}{n}${o.depois ?? ''}` : ESTILOS[alvo.tipo][o.estilo][1];
  const padraoTemEmoji = m.includes('{e}');
  if (!e) m = m.replace(/「\{e\}」|【\{e\}】/g, '').replace(/\{e\}\s*[・┃│┊|]?\s*|\s*[|]?\s*\{e\}/g, '');
  else if (padraoTemEmoji && (m.match(/\{e\}/g).length === 1) && o.lado !== 'inicio') { // "💬・geral" vira "geral・💬"
    const par = /^(.*?)(\{e\}|「\{e\}」)([・┃│┊\s]*)\{n\}$/u.exec(m); if (par) m = o.lado === 'fim' ? `${par[1]}{n}${par[3]}${par[2]}` : `${par[1]}${par[2]}${par[3]}{n}${par[3]}${par[2]}`;
  } else if (!padraoTemEmoji && o.emoji && o.emoji !== 'auto' && o.estilo !== 'proprio') m = `${o.lado === 'fim' ? '' : `{e}${alvo.texto ? '' : ' '}`}${m}${o.lado === 'inicio' ? '' : `${alvo.texto ? '' : ' '}{e}`}`;
  const r = m.replaceAll('{e}', e).replaceAll('{a}', alvo.lugar ?? '・').replace('{n}', () => n).replace(/^・・/, '・').trim();
  return alvo.texto ? r.replace(/\s+/g, '-') : r;
}

// ---------- como fica na tela ----------
// Largura em "letras médias". Os limites são estimativas para a barra lateral padrão do PC e um celular comum.
const LARGURA = { canal: { pc: 22, celular: 28 }, categoria: { pc: 24, celular: 30 }, cargo: { pc: 24, celular: 28 } };
function largura(s, tipo) {
  let n = 0; for (const c of s.replace(EMOJI, '\u0001')) n += c === '\u0001' ? 2.2 : /[\u2e80-\u9fff\uff00-\uff60\u3000-\u30ff]/.test(c) ? 1.8 : /[─━═╭╮╰╯├]/.test(c) ? 1.2 : /[ilIj.,:;'|│┃┊ ]/.test(c) ? 0.55 : /[mwMW]/.test(c) ? 1.5 : /[A-Z]/.test(c) ? 1.2 : 1;
  return tipo === 'categoria' ? n * 0.95 : n;
}
const corta = (s, tipo) => { const n = largura(s, tipo); return { pc: n > LARGURA[tipo].pc, celular: n > LARGURA[tipo].celular }; };
const COMUNS = /[\p{ASCII}\u00a0-\u024f\u0300-\u036f\u2010-\u2027\u2190-\u21ff\u2500-\u25ff\u2600-\u27bf\u3000-\u30ff\u{1d5d4}-\u{1d7ff}ᴀ-ᴢꜰꜱʀʏʙɢʜɪʟɴǫ]/u;
const raros = (s) => [...new Set([...s.replace(EMOJI, '')].filter((c) => !COMUNS.test(c)))];
module.exports = { ESTILOS, LETRAS, simples, semEmoji, montar, corta, raros, emojiPara, temEstilo, EMOJI };
