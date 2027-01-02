// Lê o modelo escrito pela pessoa (JSON, ou TXT no formato do "Criar em lote") e devolve o texto do lote, as mensagens e os poderes. Erro sempre diz onde está.
const { cortar } = require('./util');
const TIPOS = { texto: '#', voz: '🔊', call: '🔊', anuncio: '📢', anuncios: '📢', forum: '💬', palco: '🎭' }; const PODERES = ['nenhum', 'moderador'];
const limpo = (s) => String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase(); const erro = (onde, t) => { throw new Error(`**${onde}:** ${t}`); };
const DE = { raiz: ['nome', 'descricao', 'cargos', 'categorias', 'canais'], cargo: ['nome', 'cor', 'separado', 'mencionavel', 'poder'], categoria: ['nome', 'ver', 'escrever', 'canais'], canal: ['nome', 'tipo', 'topico', 'lento', 'limite', 'mais18', 'ver', 'escrever', 'mensagem'] };
function objeto(x, tipo, onde) { if (!x || typeof x !== 'object' || Array.isArray(x)) erro(onde, 'precisa ser um bloco entre { }.'); const r = {}; for (const [k, v] of Object.entries(x)) { const q = limpo(k).replace(/^\+?18\+?$/, 'mais18'); if (q.startsWith('_')) continue; /* comentário de quem escreve */ if (!DE[tipo].includes(q)) erro(onde, `não conheço "${cortar(k, 30)}". Aqui cabem: ${DE[tipo].join(', ')}.`); r[q] = v; } return r; }
const lista = (x, onde) => (x == null ? [] : Array.isArray(x) ? x : erro(onde, 'precisa ser uma lista entre [ ].'));
// "|" e quebra de linha separam as opções no lote: num nome, mudariam o sentido do resto.
function texto(x, onde, { max = 100, linhas = false } = {}) { if (typeof x !== 'string' && typeof x !== 'number') erro(onde, 'precisa ser um texto entre aspas.'); const t = String(x).trim(); if (!t) erro(onde, 'está vazio.'); if (t.length > max) erro(onde, `passa de ${max} letras.`); if (!linhas && /[|\n\r]/.test(t)) erro(onde, 'não pode ter "|" nem quebra de linha.'); return t; }
const numero = (x, onde, max) => { const n = Number(x); if (!Number.isInteger(n) || n < 0 || n > max) erro(onde, `precisa ser um número de 0 a ${max}.`); return n; }; const sim = (x) => x === true || ['sim', 'true', '1'].includes(limpo(x ?? ''));
const acesso = (k, x, onde) => { if (x == null) return null; const l = [x].flat().map((y) => texto(y, onde)); if (!l.length) erro(onde, 'a lista está vazia. Use "todos" ou o nome dos cargos.'); if (l.some((y) => y.includes(',')) && Array.isArray(x)) erro(onde, 'nome de cargo não pode ter vírgula.'); if (l.length === 1 && limpo(l[0]) === 'ninguem') return k === 'ver' ? erro(onde, '"ninguem" só serve em "escrever".') : 'escrever: ninguém'; return `${k}: ${l.join(', ')}`; };

/** Posição do primeiro erro. O Node nem sempre diz onde foi, e quem escreve à mão precisa da linha. */
function ondeErra(t) {
  let o = 0; const pular = () => { while (/\s/.test(t[o] ?? '')) o++; }; const para = () => { throw new RangeError('aqui'); }; const str = () => { if (t[o] !== '"') para(); const de = o++; while (t[o] !== '"') { if (o >= t.length || t[o] === '\n') { o = de; para(); } o += t[o] === '\\' ? 2 : 1; } o++; };
  const valor = (fundo) => {
    pular(); if (fundo > 50) para(); if (t[o] === '{' || t[o] === '[') { const fecha = t[o] === '{' ? '}' : ']'; o++; pular(); if (t[o] === fecha) { o++; return; } for (;;) { pular(); if (fecha === '}') { str(); pular(); if (t[o] !== ':') para(); o++; } valor(fundo + 1); pular(); if (t[o] === fecha) { o++; return; } if (t[o] !== ',') para(); o++; pular(); if (t[o] === fecha) para(); } }
    if (t[o] === '"') { str(); return; } const m = /^(?:true|false|null|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(t.slice(o, o + 40)); if (!m) para(); o += m[0].length;
  }; try { valor(0); pular(); } catch (e) { if (!(e instanceof RangeError)) throw e; } return Math.min(o, t.length);
}
function lerJson(t) {
  try { return JSON.parse(t); } catch { const l = t.slice(0, ondeErra(t)).split('\n'); let n = l.length; const todas = t.split('\n'); if (!l.at(-1).trim() && n > 1 && !/,\s*$/.test(todas[n - 2])) n--; /* faltou vírgula: o erro está no fim da linha de cima */ throw new Error(`O JSON tem um erro de escrita na linha ${n}: \`${cortar((todas[n - 1] ?? '').trim().replaceAll('`', ''), 60) || ' '}\`. Quase sempre é vírgula sobrando ou faltando, ou aspas que não fecharam.`); }
}
function deJson(bruto, nomePadrao) {
  const o = objeto(lerJson(bruto), 'raiz', 'Modelo'); const l = []; const mensagens = []; const poderes = []; const nomes = new Set();
  lista(o.cargos, 'cargos').forEach((x, k) => { const c = objeto(typeof x === 'string' ? { nome: x } : x, 'cargo', `cargo ${k + 1}`); const nome = texto(c.nome ?? '', `cargo ${k + 1}, nome`); if (/,/.test(nome) || /\s#\S+$/.test(nome)) erro(`cargo "${nome}"`, 'o nome não pode ter vírgula nem terminar com #.'); const cor = c.cor == null ? '' : String(c.cor).trim().replace(/^#?/, '#'); if (cor && !/^#[0-9a-f]{6}$/i.test(cor)) erro(`cargo "${nome}"`, 'a cor precisa ser como #FF8800.'); const poder = c.poder == null ? 'nenhum' : limpo(c.poder); if (!PODERES.includes(poder)) erro(`cargo "${nome}"`, 'em "poder" só aceito "nenhum" ou "moderador". Administrador você dá à mão, para um arquivo de outra pessoa nunca fazer isso.'); nomes.add(nome); if (poder === 'moderador') poderes.push(nome); l.push([`@ ${nome}${cor ? ` ${cor}` : ''}`, sim(c.separado) && 'separado', sim(c.mencionavel) && 'mencionável'].filter(Boolean).join(' | ')); });
  const canal = (x, onde, cat) => {
    const c = objeto(typeof x === 'string' ? { nome: x } : x, 'canal', onde); const nome = texto(c.nome ?? '', `${onde}, nome`); const q = `canal "${nome}"`; const tipo = TIPOS[c.tipo == null ? 'texto' : limpo(c.tipo)]; if (!tipo) erro(q, `em "tipo" uso: ${Object.keys(TIPOS).filter((y) => !['call', 'anuncios'].includes(y)).join(', ')}.`); const voz = ['🔊', '🎭'].includes(tipo); if (c.topico != null && voz) erro(q, 'canal de voz não tem tópico.'); if (c.limite != null && !voz) erro(q, '"limite" é só para voz.');
    if (c.mensagem != null) { if (!['#', '📢'].includes(tipo)) erro(q, '"mensagem" só vale em canal de texto ou de anúncio.'); mensagens.push({ cat, canal: nome, texto: texto(c.mensagem, `${q}, mensagem`, { max: 3500, linhas: true }) }); }
    l.push([`${tipo} ${nome}`, acesso('ver', c.ver, `${q}, ver`), acesso('escrever', c.escrever, `${q}, escrever`), c.topico != null && `tópico: ${texto(c.topico, `${q}, tópico`, { max: 1000 })}`, c.lento != null && `lento: ${numero(c.lento, `${q}, lento`, 21600)}s`, c.limite != null && `limite: ${numero(c.limite, `${q}, limite`, 99)}`, sim(c.mais18) && '+18'].filter(Boolean).join(' | '));
  };
  lista(o.canais, 'canais').forEach((x, k) => canal(x, `canal ${k + 1}`, null)); lista(o.categorias, 'categorias').forEach((x, k) => { const c = objeto(typeof x === 'string' ? { nome: x } : x, 'categoria', `categoria ${k + 1}`); const nome = texto(c.nome ?? '', `categoria ${k + 1}, nome`); l.push([`[${nome}]`, acesso('ver', c.ver, `categoria "${nome}", ver`), acesso('escrever', c.escrever, `categoria "${nome}", escrever`)].filter(Boolean).join(' | ')); lista(c.canais, `categoria "${nome}", canais`).forEach((y, j) => canal(y, `categoria "${nome}", canal ${j + 1}`, nome)); });
  if (!l.length) throw new Error('O modelo está vazio: coloque "cargos", "categorias" ou "canais".'); return { nome: o.nome == null ? nomePadrao : texto(o.nome, 'nome', { max: 60 }), descricao: o.descricao == null ? '' : texto(o.descricao, 'descricao', { max: 300, linhas: true }), texto: l.join('\n'), mensagens, poderes };
}
function deTexto(bruto, nomePadrao) { const l = bruto.split(/\r?\n/); const m = /^\s*nome\s*:\s*(.+)$/i.exec(l[0] ?? ''); const t = (m ? l.slice(1) : l).join('\n').trim(); if (!t) throw new Error('O arquivo está vazio.'); return { nome: cortar(m ? m[1].trim() : nomePadrao, 60), descricao: '', texto: t, mensagens: [], poderes: [] }; }
/** nome: do arquivo. Decide pelo conteúdo: um JSON salvo como .txt também serve. */
function ler(dados, nome) { const t = dados.toString('utf8').replace(/^\ufeff/, ''); if (t.includes('\u0000')) throw new Error('O arquivo de texto está num formato que não leio. Salve como UTF-8.'); const padrao = cortar(nome.split('/').pop().replace(/\.[a-z]+$/i, '').replace(/[_-]+/g, ' ').trim(), 60) || 'Meu modelo'; const r = /^\s*[{[]\s*["{}\n\r]/.test(t) || /\.json$/i.test(nome) ? deJson(t, padrao) : deTexto(t, padrao); if (r.texto.split('\n').length > 560) throw new Error('O modelo passa de 560 itens. O Discord aceita 500 canais.'); return r; }

const EXEMPLO = {
  nome: 'Exemplo: amigos', descricao: 'Troque os nomes, apague o que não quiser e envie de volta.',
  cargos: [{ nome: 'Moderador', cor: '#E74C3C', separado: true, poder: 'moderador' }, { nome: 'VIP', cor: '#F1C40F', separado: true }, { nome: 'Jogador', cor: '#3498DB', mencionavel: true }],
  categorias: [
    { nome: '📌 Início', canais: [{ nome: 'regras', escrever: ['Moderador'], mensagem: '**Regras**\n1. Respeite todo mundo.\n2. Nada de spam.\n3. Divirta-se.' }, { nome: 'avisos', escrever: ['Moderador'], topico: 'Novidades do servidor' }] },
    { nome: '💬 Conversa', canais: ['geral', { nome: 'mídias', topico: 'Fotos, vídeos e prints' }, { nome: 'memes', lento: 10 }, 'comandos'] },
    { nome: '⭐ VIP', ver: ['VIP', 'Moderador'], canais: ['sala-vip', { nome: 'Call VIP', tipo: 'voz' }] },
    { nome: '🔊 Calls', canais: [{ nome: 'Conversa', tipo: 'voz' }, { nome: 'Dupla', tipo: 'voz', limite: 2 }, { nome: 'Música', tipo: 'voz' }] },
  ],
};
const GUIA = `COMO MONTAR O SEU MODELO

O ZIP pode ter:
  modelo.json   o que criar (obrigatório; também aceito modelo.txt)
  emojis/       imagens PNG, JPG, GIF ou WebP. O nome do arquivo vira o nome do emoji.
  icone.png     ícone do servidor (opcional)

Edite o modelo.json no Bloco de Notas, compacte tudo de novo e envie em /meu-modelo enviar.
Também dá para enviar só o modelo.json.

O QUE CABE EM CADA PARTE
  cargos       nome, cor (#FF8800), separado (true ou false), mencionavel, poder ("moderador")
  categorias   nome, ver, escrever, canais
  canais       nome, tipo, topico, lento (segundos), limite (pessoas na call), mais18, ver, escrever, mensagem

  tipo       texto, voz, anuncio, forum, palco (os três últimos pedem o modo Comunidade)
  ver        quem enxerga. Exemplo: ["VIP", "Moderador"]. Sem isso, todos veem.
  escrever   quem escreve. "ninguem" deixa o canal só de leitura.
  mensagem   texto que o bot publica no canal. Use \\n para pular linha, e :nome: para pôr um emoji do ZIP.

Canal simples pode ser só o nome: "geral"

CUIDADOS
  Texto sempre entre aspas. Vírgula entre os itens, e nenhuma depois do último.
  Administrador não entra pelo arquivo: dê à mão.

EM TXT, UMA COISA POR LINHA
  nome: Meu servidor
  @ Moderador #E74C3C | separado
  [💬 Conversa]
  # geral | tópico: Papo livre
  🔊 Sala 1 | limite: 5
  [🔒 Equipe] | ver: Moderador
  # equipe
`;
module.exports = { ler, EXEMPLO, GUIA };
