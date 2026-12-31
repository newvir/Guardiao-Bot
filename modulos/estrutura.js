// /estrutura: copiar permissões, clonar categoria, modelos, criação em lote e auditoria. Tudo com prévia e desfazer.
const { randomBytes } = require('node:crypto');
const {
  SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, ChannelSelectMenuBuilder, RoleSelectMenuBuilder,
  ModalBuilder, TextInputBuilder, TextInputStyle, ChannelType: C, OverwriteType, PermissionFlagsBits: P,
} = require('discord.js');
const { MIN, cortar, lerDuracao, quando } = require('../nucleo/util');
const { simples } = require('../nucleo/nomes');

const LIMITE_OPS = 500;
const VOZ = [C.GuildVoice, C.GuildStageVoice];
const TIPOS_CANAL = [C.GuildCategory, C.GuildText, C.GuildVoice, C.GuildAnnouncement, C.GuildStageVoice, C.GuildForum, C.GuildMedia];
const NOME_TIPO = { [C.GuildCategory]: 'categoria', [C.GuildText]: 'texto', [C.GuildVoice]: 'voz', [C.GuildAnnouncement]: 'anúncios', [C.GuildStageVoice]: 'palco', [C.GuildForum]: 'fórum' };
const linha = (...c) => new ActionRowBuilder().addComponents(...c);
const botao = (id, rotulo, estilo = ButtonStyle.Secondary, off = false) => new ButtonBuilder().setCustomId(`es:${id}`).setLabel(rotulo).setStyle(estilo).setDisabled(off);
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// ---------- operações: { t:'exc'|'cargo'|'nsfw'|'apagarCanal'|'apagarCargo' } ----------
async function aplicarOp(ctx, guild, o, motivo) {
  if (o.t === 'exc') return ctx.excecoes.aplicar(guild, o, motivo);
  if (o.t === 'volta') { const x = reverter(ctx, guild, o.de); return x ? ctx.excecoes.aplicar(guild, x, motivo) : null; }
  if (o.t === 'nsfw') { const c = guild.channels.cache.get(o.canal); if (!c) throw new Error('o canal não existe mais'); return c.edit({ nsfw: o.valor, reason: motivo }); }
  if (o.t === 'cargo') { const r = guild.roles.cache.get(o.id); if (!r) throw new Error('o cargo não existe mais'); return r.setPermissions(o.permissoes ?? (r.permissions.bitfield & ~o.tirar) | o.dar, motivo); }
  if (o.t === 'apagarCanal') {
    const c = guild.channels.cache.get(o.id); if (!c) return null;
    if (c.lastMessageId || c.threads?.cache?.size) throw new Error(`"${c.name}" já tem mensagens e foi mantido`);
    if (c.type === C.GuildCategory && [...guild.channels.cache.values()].some((x) => x.parentId === c.id)) throw new Error(`a categoria "${c.name}" ainda tem canais e foi mantida`);
    return c.delete(motivo);
  }
  if (o.t === 'apagarCargo') {
    const r = guild.roles.cache.get(o.id); if (!r) return null;
    if (r.members?.size) throw new Error(`o cargo "${r.name}" já tem membros e foi mantido`);
    return r.delete(motivo);
  }
  throw new Error('operação desconhecida');
}
// Desfaz só o que a mudança fez e ainda está como ela deixou: o que alguém mexeu depois (acesso, tranca) fica. null: nada a voltar.
function reverter(ctx, guild, o) {
  const c = guild.channels.cache.get(o.canal); if (!c || (o.tipo === OverwriteType.Role && !guild.roles.cache.has(o.alvo))) return null; const zero = { permitir: 0n, negar: 0n }; const a = ctx.excecoes.ler(c).find((x) => x.id === o.alvo) ?? zero; const antes = o.antes ?? zero;
  const meu = ((o.permitir ^ antes.permitir) | (o.negar ^ antes.negar)) & ~((a.permitir ^ o.permitir) | (a.negar ^ o.negar)); if (!meu) return null; let permitir = (a.permitir & ~meu) | (antes.permitir & meu); const negar = (a.negar & ~meu) | (antes.negar & meu);
  if (o.alvo === guild.id && (permitir & ~a.permitir & P.ViewChannel) && ctx.naoReabrir(c)) permitir &= ~P.ViewChannel;
  return { t: 'exc', canal: o.canal, alvo: o.alvo, tipo: o.tipo, permitir, negar, apagar: !o.antes && !(permitir | negar), antes: a };
}
// O contrário de cada operação, com base no que existia antes.
function inverso(guild, o) {
  if (o.t === 'exc') return { t: 'volta', canal: o.canal, de: { canal: o.canal, alvo: o.alvo, tipo: o.tipo, permitir: o.permitir, negar: o.negar, antes: o.antes } };
  if (o.t === 'nsfw') return { ...o, valor: !o.valor };
  // Relativo: desfazer não pode apagar mudanças feitas depois no mesmo cargo.
  if (o.t === 'cargo') { const a = guild.roles.cache.get(o.id)?.permissions.bitfield ?? 0n; return { t: 'cargo', id: o.id, dar: a & ~o.permissoes, tirar: o.permissoes & ~a }; }
  return null;
}
const serializar = (l) => JSON.stringify(l, (k, v) => (typeof v === 'bigint' ? `${v}n` : v));
const desserializar = (t) => JSON.parse(t, (k, v) => (typeof v === 'string' && /^\d+n$/.test(v) ? BigInt(v.slice(0, -1)) : v));
function guardar(ctx, gid, nome, ops) {
  if (!ops.length) return;
  ctx.db.run('INSERT INTO estrutura_desfazer (guild, nome, criado_em, ops) VALUES (?, ?, ?, ?)', gid, cortar(nome, 200), ctx.agora(), serializar(ops));
  ctx.db.run('DELETE FROM estrutura_desfazer WHERE guild = ? AND id NOT IN (SELECT id FROM estrutura_desfazer WHERE guild = ? ORDER BY id DESC LIMIT 15)', gid, gid);
}
async function aplicarTudo(ctx, guild, nome, ops, motivo) {
  const desfazer = []; const erros = []; let feitos = 0;
  try {
    for (const o of ops) {
      try { const v = inverso(guild, o); await aplicarOp(ctx, guild, o, motivo); if (v) desfazer.unshift(v); feitos++; }
      catch (e) { erros.push(`${o.canal ? `<#${o.canal}>` : o.id ? `<@&${o.id}>` : ''} ${e.message}`.trim()); if (erros.length >= 40) { erros.push('Parei por excesso de erros.'); break; } }
    }
  } finally { guardar(ctx, guild.id, nome, desfazer); }
  return { feitos, erros };
}

// ---------- planos (só calculam) ----------
function expandir(ctx, guild, ids, avisos) {
  const set = new Set(); const v = ctx.verif(guild.id);
  for (const id of ids) { const c = guild.channels.cache.get(id); if (!c) continue; set.add(id); if (c.type === C.GuildCategory) for (const f of ctx.excecoes.canaisDe(guild)) if (f.parentId === id) set.add(f.id); }
  const canais = [...set].filter((id) => ![v?.vozId, v?.textoId, ctx.cfg(guild.id, 'geral').canalQuarentena].includes(id));
  if (canais.length < set.size) avisos.add('Pulei os canais da verificação e da quarentena.');
  return canais.map((id) => guild.channels.cache.get(id));
}
function planoExcecoes(ctx, guild, excecoes, destinos, substituir, fora = null) {
  const avisos = new Set(); const ops = [];
  const canais = expandir(ctx, guild, destinos, avisos).filter((c) => c.id !== fora);
  if (!canais.length) throw new Error('Escolha pelo menos um canal de destino.');
  for (const c of canais) { const p = ctx.excecoes.planejar(guild, c, excecoes, { substituir }); ops.push(...p.ops); p.avisos.forEach((a) => avisos.add(a)); }
  return { ops, avisos: [...avisos], canais: canais.length };
}
function planoCargo(ctx, guild, autor, origemId, destinosIds, comExcecoes) {
  const origem = guild.roles.cache.get(origemId); const avisos = new Set(); const ops = []; const pode = ctx.excecoes.posso(guild);
  const v = ctx.verif(guild.id); const q = ctx.cfg(guild.id, 'geral').cargoQuarentena; const meus = guild.members.me.roles.cache;
  if (!origem) throw new Error('Escolha o cargo de origem.');
  const destinos = destinosIds.filter((id) => id !== origemId).map((id) => guild.roles.cache.get(id)).filter(Boolean);
  if (!destinos.length) throw new Error('Escolha pelo menos um cargo de destino diferente da origem.');
  const validos = destinos.filter((r) => {
    const motivo = r.id === guild.id ? 'é o @everyone' : r.id === q ? 'é o cargo da quarentena' : [v?.verificadoId, v?.limitadoId, v?.botsId].includes(r.id) ? 'é da verificação' : r.managed ? 'pertence a um bot ou integração' : meus.has(r.id) ? 'é meu' : !r.editable ? 'está acima do meu cargo'
      : autor.id !== guild.ownerId && r.comparePositionTo(autor.roles.highest) >= 0 ? 'está acima do seu cargo' : null;
    if (motivo) avisos.add(`Pulei <@&${r.id}>: ${motivo}.`);
    return !motivo;
  });
  for (const r of validos) {
    const atual = r.permissions.bitfield; const quer = origem.permissions.bitfield;
    let novo = (atual & ~pode) | (quer & pode);
    if (quer & ~pode & ~atual) avisos.add('Algumas permissões não foram copiadas porque o meu cargo não as tem.');
    if (v && (novo & ~atual & P.ViewChannel)) { novo &= ~P.ViewChannel; avisos.add('Não copiei "Ver canais": o cargo furaria a verificação +18.'); }
    const perigo = ctx.excecoes.nomesPerigo(novo & ~atual);
    if (perigo.length) avisos.add(`🚨 <@&${r.id}> passa a ter: ${perigo.join(', ')}.`);
    if (novo !== atual) ops.push({ t: 'cargo', id: r.id, permissoes: novo, antes: atual });
  }
  if (comExcecoes && validos.length) for (const c of ctx.excecoes.canaisDe(guild)) {
    if ([v?.vozId, v?.textoId].includes(c.id)) continue;
    const o = ctx.excecoes.ler(c).find((x) => x.id === origemId);
    if (!o) continue;
    const p = ctx.excecoes.planejar(guild, c, validos.map((r) => ({ ...o, id: r.id, tipo: OverwriteType.Role })), { substituir: false });
    ops.push(...p.ops); p.avisos.forEach((a) => avisos.add(a));
  }
  return { ops, avisos: [...avisos] };
}
const vagas = (ctx, guild) => 500 - ctx.excecoes.canaisDe(guild).length;
function planoClone(ctx, guild, id) {
  const cat = guild.channels.cache.get(id); const avisos = new Set(); const v = ctx.verif(guild.id);
  if (cat?.type !== C.GuildCategory) throw new Error('Escolha uma categoria.');
  const filhos = ctx.excecoes.canaisDe(guild).filter((c) => c.parentId === id).sort(ctx.excecoes.porPosicao);
  const canais = filhos.filter((c) => ![v?.vozId, v?.textoId].includes(c.id));
  if (canais.length < filhos.length) avisos.add('Pulei os canais da verificação.');
  if (canais.length + 1 > vagas(ctx, guild)) throw new Error(`Não cabe: o servidor tem ${500 - vagas(ctx, guild)} canais e o limite é 500.`);
  for (const c of [cat, ...canais]) ctx.excecoes.planejar(guild, null, ctx.excecoes.ler(c), { nsfw: c.nsfw }).avisos.forEach((a) => avisos.add(a));
  return { cat, canais, avisos: [...avisos] };
}

// ---------- criação em lote ----------
const CORES = { vermelho: 0xed4245, laranja: 0xe67e22, amarelo: 0xfee75c, verde: 0x57f287, azul: 0x3498db, roxo: 0x9b59b6, rosa: 0xeb459e, preto: 0x010101, branco: 0xffffff, cinza: 0x95a5a6, dourado: 0xf1c40f };
const FORMATO = ['```', '@ Membro #3498db', '@ Staff | cor: vermelho | separado', '[Geral]', '# avisos | escrever: Staff', '# bate-papo | lento: 5s | tópico: Fale de tudo', '🔊 Sala 1 | limite: 10', '[Clube] | ver: Membro, Staff', '# fotos | +18', '🔊 Reunião | ver: Staff', '```',
  '`[Nome]` categoria · `#` texto · `🔊` voz · `📢` anúncios · `💬` fórum · `🎭` palco · `@` cargo · `[]` volta para fora de categorias · `//` comentário',
  'Depois de `|`: `ver: cargos` (só eles veem) · `escrever: cargos` (só eles escrevem, ou falam na voz; aceita `ninguém`) · `+18` · `lento: 10s` · `tópico: …` · `limite: 10` · cargo: `cor: azul`, `separado`, `mencionável`',
  'Canal sem `ver`/`escrever` herda o acesso da categoria. O que já existe com o mesmo nome é reaproveitado, sem mudanças.'].join('\n');
const lerCor = (t) => { const h = /^#([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(t); return h ? parseInt(h[1].length === 3 ? [...h[1]].map((x) => x + x).join('') : h[1], 16) : CORES[normalizarOpcao(t)] ?? null; };
const PREFIXOS = [['🔊', C.GuildVoice], ['🔈', C.GuildVoice], ['📢', C.GuildAnnouncement], ['💬', C.GuildForum], ['🎭', C.GuildStageVoice], ['#', C.GuildText]];
const nomeDeCanal = (tipo, n) => (VOZ.includes(tipo) || tipo === C.GuildCategory ? n : n.toLowerCase().replace(/\s+/g, '-'));
const chaveNome = (s) => s.normalize('NFC').trim().toLowerCase();
// Um canal que o bot enfeitou ("💬・geral") ainda é o "geral": sem isso, um modelo criaria outro.
const mesmoNome = (atual, k, texto = false) => chaveNome(atual) === k || chaveNome(simples(atual, texto)) === k;

/** Devolve { itens, erros:[{linha, texto, erro}], avisos }. Itens: cargo, categoria ou canal, na ordem de criação. */
function interpretar(ctx, guild, texto) {
  const erros = []; const avisos = []; const itens = []; const eu = guild.members.me; const comunidade = guild.features?.includes('COMMUNITY');
  const linhas = texto.split('\n').map((t, n) => ({ n: n + 1, t: t.trim() })).filter((l) => l.t && !l.t.startsWith('//'));
  const falha = (l, erro) => { erros.push({ linha: l.n, texto: cortar(l.t, 60), erro }); };
  const nomesNovos = new Set(linhas.filter((l) => l.t.startsWith('@')).map((l) => chaveNome(l.t.slice(1).split('|')[0].trim().replace(/\s+#[0-9a-f]+$/i, ''))));
  const acharCargo = (nome) => {
    const k = chaveNome(nome.replace(/^@/, '')); const l = [...guild.roles.cache.values()].filter((r) => r.id !== guild.id && mesmoNome(r.name, k));
    if (l.length > 1) throw new Error(`há ${l.length} cargos chamados "${nome}"; renomeie um deles`);
    if (l.length) return { id: l[0].id, nome: l[0].name };
    if (nomesNovos.has(k)) return { novo: k, nome };
    throw new Error(`o cargo "${nome}" não existe nem está na lista`);
  };
  const lerCargos = (v) => { const l = v.split(',').map((x) => x.trim()).filter(Boolean); if (!l.length) throw new Error('faltou dizer os cargos'); return l.map(acharCargo); };
  const opcoes = (partes, cargo) => {
    const o = {};
    for (const p of partes) {
      const m = /^([^:]+?)\s*(?::\s*(.*))?$/s.exec(p.trim()); if (!p.trim()) continue;
      const k = normalizarOpcao(m[1]); const v = m[2]?.trim() ?? '';
      if (cargo) { if (k === 'separado') o.separado = true; else if (k === 'mencionavel') o.mencionavel = true; else if (k === 'cor') { o.cor = lerCor(v); if (o.cor === null) throw new Error(`cor inválida: ${v}`); } else throw new Error(`opção de cargo desconhecida: "${cortar(p.trim(), 30)}"`); continue; }
      if (k === 'ver') { if (chaveNome(v) !== 'todos') o.ver = lerCargos(v); else o.verTodos = true; }
      else if (k === 'escrever') o.escrever = ['ninguem', 'ninguém'].includes(chaveNome(v)) ? [] : chaveNome(v) === 'todos' ? null : lerCargos(v);
      else if (k === '+18' || k === '18+') o.nsfw = true;
      else if (k === 'lento') { const s = /^(\d+)\s*s?$/.exec(v); const n = s ? Number(s[1]) : (lerDuracao(v) ?? NaN) / 1000; if (!(n >= 0 && n <= 21600)) throw new Error('modo lento vai de 0s a 6h'); o.slow = n; }
      else if (k === 'topico') { if (v.length > 1024) throw new Error('o tópico passa de 1024 letras'); o.topico = v; }
      else if (k === 'limite') { const n = Number(v); if (!Number.isInteger(n) || n < 0 || n > 99) throw new Error('o limite vai de 0 a 99'); o.limite = n; }
      else throw new Error(`opção desconhecida: "${cortar(p.trim(), 30)}"`);
    }
    return o;
  };
  const existentes = ctx.excecoes.canaisDe(guild); const vistos = new Set(); let cat = null; let catRuim = false;
  const cats = new Map(); const quantos = (c) => cats.get(c) ?? 0;
  for (const l of linhas) {
    try {
      // "|" dentro de tópico não é suportado; a barra sempre separa opções.
      const [cabeca, ...partes] = l.t.split('|'); const ini = cabeca.trim();
      if (ini.startsWith('@')) {
        let nome = ini.slice(1).trim(); let cor = 0; const m = /\s+(\S+)$/.exec(nome);
        if (m) {
          const h = lerCor(m[1]);
          if (m[1].startsWith('#') && h === null) throw new Error(`cor inválida: ${m[1]}`);
          if (m[1].startsWith('#')) { cor = h; nome = nome.slice(0, m.index).trim(); }
        }
        if (!nome || nome.length > 100) throw new Error('o nome do cargo precisa ter de 1 a 100 letras');
        const o = opcoes(partes, true); const k = chaveNome(nome);
        if (['everyone', 'here'].includes(k)) throw new Error('esse nome é reservado');
        if (vistos.has(`@${k}`)) throw new Error('cargo repetido na lista'); vistos.add(`@${k}`);
        if ([...guild.roles.cache.values()].some((r) => mesmoNome(r.name, k))) { avisos.push(`O cargo "${nome}" já existe e será reaproveitado.`); continue; }
        itens.push({ que: 'cargo', nome, cor, chave: k, ...o }); continue;
      }
      if (ini.startsWith('[')) {
        catRuim = true; const m = /^\[(.*)\]$/.exec(ini); if (!m) throw new Error('feche a categoria com ]');
        const nome = m[1].trim(); if (!nome) { cat = null; catRuim = false; continue; }
        if (nome.length > 100) throw new Error('o nome passa de 100 letras');
        const o = opcoes(partes, false); if (o.nsfw || o.slow || o.topico || o.limite !== undefined) throw new Error('categoria só aceita "ver" e "escrever"');
        const k = `[${chaveNome(nome)}`; if (vistos.has(k)) throw new Error('categoria repetida na lista'); vistos.add(k);
        const ja = existentes.find((c) => c.type === C.GuildCategory && mesmoNome(c.name, chaveNome(nome)));
        cat = { que: 'categoria', nome, tipo: C.GuildCategory, id: ja?.id, ...o }; catRuim = false;
        if (ja) { cats.set(cat, existentes.filter((c) => c.parentId === ja.id).length); avisos.push(`A categoria "${nome}" já existe e será usada como está.`); if (o.ver || o.escrever) avisos.push(`O acesso escrito em "[${nome}]" vale só para os canais novos.`); } else itens.push(cat);
        continue;
      }
      const pre = PREFIXOS.find(([p]) => ini.startsWith(p)) ?? (/^voz\s*:/i.test(ini) ? [/^voz\s*:/i.exec(ini)[0], C.GuildVoice] : null);
      if (!pre) throw new Error('comece com [Categoria], #, 🔊, 📢, 💬, 🎭 ou @');
      const tipo = pre[1]; const nome = nomeDeCanal(tipo, ini.slice(pre[0].length).replace(/^\ufe0f/, '').trim());
      if (!nome || nome.length > 100) throw new Error('o nome precisa ter de 1 a 100 letras');
      if (!comunidade && [C.GuildAnnouncement, C.GuildForum, C.GuildStageVoice].includes(tipo)) throw new Error(`canal de ${NOME_TIPO[tipo]} exige o modo Comunidade ligado`);
      const o = opcoes(partes, false); if (o.limite !== undefined && !VOZ.includes(tipo)) throw new Error('"limite" é só para voz'); if (o.topico && VOZ.includes(tipo)) throw new Error('canal de voz não tem tópico');
      if (catRuim) throw new Error('a categoria deste canal tem erro');
      const k = `${cat?.nome ?? ''}/${tipo}/${chaveNome(nome)}`; if (vistos.has(k)) throw new Error('canal repetido nessa categoria'); vistos.add(k);
      if (existentes.some((c) => c.type === tipo && mesmoNome(c.name, chaveNome(nome), !VOZ.includes(tipo)) && (c.parentId ?? null) === (cat ? cat.id ?? 0 : null))) { avisos.push(`"${nome}" já existe e não será mexido.`); continue; }
      if (cat) { cats.set(cat, quantos(cat) + 1); if (quantos(cat) > 50) throw new Error('a categoria passa de 50 canais'); }
      itens.push({ que: 'canal', nome, tipo, cat, ...o });
    } catch (e) { falha(l, e.message); }
  }
  const nCargos = itens.filter((x) => x.que === 'cargo').length; const nCanais = itens.length - nCargos;
  if (nCanais > vagas(ctx, guild)) erros.push({ linha: 0, erro: `são ${nCanais} canais novos e só cabem ${Math.max(0, vagas(ctx, guild))} (limite de 500)` });
  if (guild.roles.cache.size + nCargos > 250) erros.push({ linha: 0, erro: `são ${nCargos} cargos novos e só cabem ${Math.max(0, 250 - guild.roles.cache.size)} (limite de 250)` });
  if (nCargos && !eu.permissions.has(P.ManageRoles)) erros.push({ linha: 0, erro: 'falta "Gerenciar cargos" no meu cargo' });
  if (nCanais && !eu.permissions.has(P.ManageChannels)) erros.push({ linha: 0, erro: 'falta "Gerenciar canais" no meu cargo' });
  if (itens.some((x) => x.ver || x.escrever) && !eu.permissions.has(P.ManageRoles)) erros.push({ linha: 0, erro: 'para usar "ver" e "escrever" preciso de "Gerenciar cargos"' });
  return { itens, erros, avisos };
}
const normalizarOpcao = (s) => s.trim().toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');

// Traduz "ver" e "escrever" para exceções. O que o canal não diz vem da categoria, uma regra de cada vez:
// "escrever" sozinho num canal não pode abrir uma categoria fechada.
function acesso(guild, x, cargosNovos, daCategoria = []) {
  const verProprio = Boolean(x.ver || x.verTodos); const ver = verProprio ? x.ver : x.cat?.ver;
  const escreverProprio = x.escrever !== undefined; const escrever = escreverProprio ? x.escrever : x.cat?.escrever;
  const voz = VOZ.includes(x.tipo); const mapa = new Map(); const id = (r) => r.id ?? cargosNovos.get(r.novo);
  if (!verProprio && !x.cat?.ver) for (const o of daCategoria) mapa.set(o.id, { ...o });
  // "permitir" ganha de "negar" dentro da mesma lista; regra nova ganha da herdada.
  const por = (alvo, permitir, negar) => { const a = mapa.get(alvo) ?? { id: alvo, tipo: OverwriteType.Role, permitir: 0n, negar: 0n }; mapa.set(alvo, { ...a, permitir: (a.permitir & ~negar) | permitir, negar: (a.negar & ~permitir) | negar }); };
  // Dentro de uma categoria, repete as permissões dela até as de voz: o Discord recusa mudar o que ela tira do próprio bot.
  const largo = voz || x.tipo === C.GuildCategory || Boolean(x.cat && !verProprio && !escreverProprio);
  const FALAR = P.SendMessages | P.SendMessagesInThreads | P.CreatePublicThreads | P.CreatePrivateThreads | (largo ? P.Speak | P.Stream : 0n);
  const VER = P.ViewChannel | P.ReadMessageHistory | (largo ? P.Connect : 0n);
  if (x.escrever === null && mapa.has(guild.id)) mapa.get(guild.id).negar &= ~FALAR; // "escrever: todos" numa categoria só de leitura
  if (ver) { por(guild.id, 0n, P.ViewChannel); for (const r of ver) por(id(r), VER, 0n); }
  if (escrever) { por(guild.id, 0n, FALAR); for (const r of escrever) por(id(r), FALAR | (escreverProprio || !x.ver ? VER : 0n), 0n); }
  return [...mapa.values()];
}
async function criarLote(ctx, guild, itens, motivo, andamento = () => {}) {
  const criados = []; const erros = []; const avisos = new Set(); const cargos = new Map(); const falhou = new Set(); let n = 0; const adiados = new Set(); let limite = null; // adiados: o Discord pausou a criação, ou dependem de algo que ele pausou
  // Cargo que já apareceu com o mesmo nome (inclusive de uma tentativa anterior) é aproveitado.
  for (const r of guild.roles.cache.values()) cargos.set(chaveNome(simples(r.name)), r.id);
  for (const r of guild.roles.cache.values()) cargos.set(chaveNome(r.name), r.id);
  try {
    for (const x of [...itens].sort((a, b) => (b.que === 'cargo') - (a.que === 'cargo'))) {
      try {
        if (limite && limite.tipos.has(x.que === 'cargo')) { adiados.add(x); continue; } // não insiste: cada recusa conta contra o bot
        if (x.que === 'cargo') { const r = await guild.roles.create({ name: x.nome, permissions: [], colors: { primaryColor: x.cor }, hoist: Boolean(x.separado), mentionable: Boolean(x.mencionavel), reason: motivo }); cargos.set(x.chave, r.id); criados.push({ t: 'apagarCargo', id: r.id }); }
        else {
          if (x.cat && adiados.has(x.cat)) { adiados.add(x); continue; }
          if (x.cat && falhou.has(x.cat)) throw new Error('a categoria não foi criada');
          const regras = [...(x.ver ?? []), ...(x.escrever ?? []), ...(x.cat?.ver ?? []), ...(x.cat?.escrever ?? [])];
          if (limite && regras.some((r) => !r.id && !cargos.has(r.novo))) { adiados.add(x); continue; }
          if (regras.some((r) => !r.id && !cargos.has(r.novo))) throw new Error('um cargo citado não foi criado'); // nunca cria aberto o que deveria ser fechado
          const pai = x.cat ? guild.channels.cache.get(x.cat.id) : null;
          const desejado = acesso(guild, x, cargos, pai ? ctx.excecoes.ler(pai) : []);
          const plano = ctx.excecoes.planejar(guild, null, desejado, { nsfw: x.nsfw }); plano.avisos.forEach((a) => avisos.add(a));
          if (desejado.some((o) => o.id === guild.id && (o.negar & P.ViewChannel)) && !plano.final.some((o) => o.id === guild.id && (o.negar & P.ViewChannel))) throw new Error('não consigo fechar o canal: falta "Ver canais" no meu cargo');
          const d = { nome: x.nome, tipo: x.tipo, nsfw: Boolean(x.nsfw), slow: x.slow ?? 0, topico: x.topico, limite: x.limite };
          const { canal, aviso } = await ctx.excecoes.criarCanal(guild, ctx.excecoes.dadosCanal(guild, d, { pai: x.cat?.id, final: plano.final, motivo }));
          if (aviso) avisos.add(aviso); if (x.que === 'categoria') x.id = canal.id;
          criados.push({ t: 'apagarCanal', id: canal.id });
        }
        if (++n % 10 === 0) await andamento(`Criando… ${n} de ${itens.length}`);
      } catch (e) { if (e.name === 'LimiteDiscord') { limite ??= { tipos: new Set(), texto: e.message }; limite.tipos.add(x.que === 'cargo'); adiados.add(x); continue; } if (x.que === 'categoria') falhou.add(x); erros.push(`${x.nome}: ${e.message}`); if (erros.length >= 40) { erros.push('Parei por excesso de erros.'); break; } }
    }
  } finally { guardar(ctx, guild.id, `Criação em lote (${criados.length} itens)`, criados.reverse()); }
  if (limite) erros.push(`${limite.texto}. Faltou criar ${adiados.size} de ${itens.length} itens`);
  return { feitos: criados.length, ids: criados.map((x) => x.id), adiados: adiados.size, erros, avisos: [...avisos] };
}
async function clonar(ctx, guild, plano, nome, motivo) {
  const criados = []; const erros = []; const avisos = new Set(plano.avisos);
  const fazer = async (c, extra) => {
    const { final } = ctx.excecoes.planejar(guild, null, ctx.excecoes.ler(c), { nsfw: c.nsfw });
    const r = await ctx.excecoes.criarCanal(guild, ctx.excecoes.dadosCanal(guild, ctx.excecoes.descreverCanal(c), { final, motivo, ...extra }));
    if (r.aviso) avisos.add(r.aviso); criados.push({ t: 'apagarCanal', id: r.canal.id }); return r.canal;
  };
  try {
    const cat = await fazer(plano.cat, { nome });
    for (const c of plano.canais) await fazer(c, { pai: cat.id }).catch((e) => erros.push(`${c.name}: ${e.message}`));
  } finally { guardar(ctx, guild.id, `Clonar categoria: ${nome}`, criados.reverse()); }
  return { feitos: criados.length, erros, avisos: [...avisos] };
}

// ---------- auditoria ----------
async function auditar(ctx, guild) {
  const g = ctx.cfg(guild.id, 'estrutura'); const v = ctx.verif(guild.id); const achados = []; const correcoes = []; const X = ctx.excecoes; const pode = X.posso(guild);
  const todos = guild.roles.everyone; const cargos = [...guild.roles.cache.values()]; const canais = X.canaisDe(guild);
  const add = (nivel, titulo, itens, porque) => { if (itens.length) achados.push({ nivel, texto: `${nivel} **${titulo} (${itens.length}):** ${cortar(itens.slice(0, 12).join(', ') + (itens.length > 12 ? '…' : ''), 420)}\n-# ${porque}` }); };
  const completo = await ctx.backup.garantirMembros(guild);
  const doTodos = todos.permissions.bitfield;
  const ruins = doTodos & X.BITS_PERIGO;
  if (ruins) { add('🔴', '@everyone com permissão perigosa', X.nomesPerigo(ruins), 'Qualquer pessoa que entrar pode usar.'); if (ruins & pode) correcoes.push({ id: 'todos', rotulo: 'Tirar permissões perigosas de @everyone', dica: X.nomesPerigo(ruins & pode).join(', '), ops: [{ t: 'cargo', id: guild.id, permissoes: doTodos & ~(ruins & pode) }] }); }
  if (doTodos & P.UseExternalApps) {
    add('🟠', '"Usar apps externos" ligado em @everyone', ['@everyone'], 'Apps instalados na conta da pessoa podem postar aqui sem estar no servidor. É muito usado para spam.');
    // Junta com a correção anterior se as duas forem escolhidas: ver aplicação em "corrigir".
    if (pode & P.UseExternalApps) correcoes.push({ id: 'apps', rotulo: 'Desligar "Usar apps externos" em @everyone', dica: 'As respostas desses apps ficam só para quem usou', ops: [{ t: 'cargo', id: guild.id, permissoes: doTodos & ~P.UseExternalApps }] });
  }
  add('🟠', 'Cargos com poder', cargos.filter((r) => r.id !== guild.id && !r.managed && (r.permissions.bitfield & X.BITS_PERIGO)).sort((a, b) => X.porPosicao(b, a)).map((r) => `<@&${r.id}> (${r.permissions.has(P.Administrator) ? 'Administrador' : X.nomesPerigo(r.permissions.bitfield).join(', ')}${completo ? `; ${r.members.size} pessoas` : ''})`), 'Confira se cada um precisa mesmo disso. Administrador ignora todas as permissões dos canais.');
  add('🟠', 'Bots com Administrador', [...guild.members.cache.values()].filter((m) => m.user.bot && m.id !== guild.members.me.id && m.permissions.has(P.Administrator)).map((m) => `<@${m.id}>`), 'Se o bot for invadido, o servidor cai junto. Dê só o que ele usa.');
  const abertos = canais.map((c) => [c, X.ler(c).find((o) => o.id === guild.id)?.permitir ?? 0n]).map(([c, b]) => [c, b & X.BITS_PERIGO & ~P.Administrator]).filter(([, b]) => b);
  add('🔴', 'Canais em que @everyone tem poder', abertos.map(([c, b]) => `<#${c.id}> (${X.nomesPerigo(b).join(', ')})`), 'A exceção do canal vale para todo mundo.');
  const opsAbertos = abertos.flatMap(([c, b]) => { const o = X.ler(c).find((x) => x.id === guild.id); const tirar = b & X.possoEmCanal(guild); return tirar ? [{ t: 'exc', canal: c.id, alvo: guild.id, tipo: OverwriteType.Role, permitir: o.permitir & ~tirar, negar: o.negar, antes: o }] : []; });
  if (opsAbertos.length) correcoes.push({ id: 'canais', rotulo: 'Tirar poder de @everyone nos canais', dica: plural(opsAbertos.length, 'canal', 'canais'), ops: opsAbertos });
  const tem = (nome, lista) => { const n = nome.toLowerCase(); return lista.some((p) => { const k = p.toLowerCase(); return /^[\p{L}\p{N}]+$/u.test(k) ? new RegExp(`(?<![\\p{L}\\p{N}])${k}(?![\\p{L}\\p{N}])`, 'u').test(n) : n.includes(k); }); };
  const visivel = (c) => todos.permissionsIn(c).has(P.ViewChannel);
  add('🟠', 'Canais de staff que todos veem', canais.filter((c) => c.type !== C.GuildCategory && visivel(c) && tem(c.name, g.palavrasStaff)).map((c) => `<#${c.id}>`), 'O nome sugere canal interno. Feche em `/permissoes` com "Canal só para estes cargos".');
  const semMarca = canais.filter((c) => c.type !== C.GuildCategory && !c.nsfw && ![v?.vozId, v?.textoId].includes(c.id) && tem(c.name, g.palavras18));
  add('🔴', 'Canais que parecem +18 sem a marca', semMarca.map((c) => `<#${c.id}>`), 'O Discord exige a marca de restrição de idade em conteúdo adulto.');
  if (semMarca.length && guild.members.me.permissions.has(P.ManageChannels)) correcoes.push({ id: '18', rotulo: 'Marcar como +18', dica: cortar(semMarca.map((c) => c.name).join(', '), 100), ops: semMarca.map((c) => ({ t: 'nsfw', canal: c.id, valor: true })) });
  if (completo) add('⚪', 'Cargos sem ninguém', cargos.filter((r) => r.id !== guild.id && !r.managed && !r.members.size && ![v?.verificadoId, v?.limitadoId, v?.botsId, ctx.cfg(guild.id, 'geral').cargoQuarentena].includes(r.id)).map((r) => `<@&${r.id}>`), 'Podem ser antigos. Apague à mão se não usar mais.');
  add('⚪', 'Cargos com nome repetido', [...Map.groupBy(cargos.filter((r) => !r.managed), (r) => chaveNome(r.name)).values()].filter((l) => l.length > 1).map((l) => `${l[0].name} ×${l.length}`), 'Confunde na hora de dar permissão.');
  if (guild.members.me.permissions.has(P.ManageWebhooks)) {
    const w = await guild.fetchWebhooks().catch(() => null);
    if (w?.size) add('🟠', 'Webhooks', [...w.values()].map((x) => `${cortar(x.name ?? '?', 30)} em <#${x.channelId}>${x.owner ? ` (de <@${x.owner.id}>)` : ''}`), 'Quem tem o link posta sem entrar no servidor. Apague os que não reconhecer em Integrações.');
  } else achados.push({ nivel: '⚪', texto: '⚪ Não conferi webhooks: falta "Gerenciar webhooks" no meu cargo.' });
  if (!completo) achados.push({ nivel: '⚪', texto: '⚪ Não consegui carregar todos os membros: pulei os cargos sem ninguém.' });
  const ordem = ['🔴', '🟠', '⚪'];
  return { achados: achados.sort((a, b) => ordem.indexOf(a.nivel) - ordem.indexOf(b.nivel)), correcoes };
}
// Duas correções no mesmo cargo viram uma: cada uma só tira bits, então basta a interseção.
function juntar(correcoes) {
  const cargos = new Map(); const resto = [];
  for (const o of correcoes.flatMap((c) => c.ops)) if (o.t === 'cargo') cargos.set(o.id, { ...o, permissoes: (cargos.get(o.id)?.permissoes ?? o.permissoes) & o.permissoes }); else resto.push(o);
  return [...cargos.values(), ...resto];
}

// ---------- telas ----------
const sessoes = new Map();
const chave = (i) => `${i.guildId}:${i.user.id}`;
function sessao(i) {
  const t = Date.now();
  if (sessoes.size > 200) for (const [k, s] of sessoes) if (s.ate < t) sessoes.delete(k);
  let s = sessoes.get(chave(i));
  if (!s || s.ate < t) { s = {}; sessoes.set(chave(i), s); }
  s.ate = t + 60 * MIN; return s;
}
const ACOES = {
  canal: ['📋 Copiar permissões de um canal', 'De um canal ou categoria para vários'], cargo: ['👥 Copiar permissões de um cargo', 'Permissões gerais e, se quiser, as dos canais'],
  clone: ['🗂️ Clonar categoria', 'Com todos os canais e permissões'], modelos: ['📐 Modelos de permissão', 'Salvar uma vez e aplicar quando quiser'],
  lote: ['📝 Criar em lote', 'Cole uma lista e crio canais e cargos'], auditoria: ['🔎 Auditoria', 'Riscos e bagunças, com correção'],
};
const tela = (ctx, titulo, texto, linhas, cor = 'info') => ({ content: '', embeds: [ctx.embed(titulo, texto, cor)], components: linhas });
const com = (aviso, t) => (aviso ? `${aviso}\n\n${t}` : t);
const menuCanal = (id, dica, max, valor, tipos = TIPOS_CANAL) => { const m = new ChannelSelectMenuBuilder().setCustomId(`es:${id}`).setPlaceholder(dica).setChannelTypes(tipos).setMinValues(0).setMaxValues(max); const l = [valor ?? []].flat(); if (l.length) m.setDefaultChannels(l); return linha(m); };
const menuCargo = (id, dica, max, valor) => { const m = new RoleSelectMenuBuilder().setCustomId(`es:${id}`).setPlaceholder(dica).setMinValues(0).setMaxValues(max); const l = [valor ?? []].flat(); if (l.length) m.setDefaultRoles(l); return linha(m); };
const modelosDe = (ctx, gid) => ctx.db.all('SELECT id, nome, excecoes FROM estrutura_modelos WHERE guild = ? ORDER BY nome LIMIT 25', gid);

function inicio(ctx, i, aviso) {
  const u = ctx.db.get('SELECT nome, criado_em FROM estrutura_desfazer WHERE guild = ? ORDER BY id DESC LIMIT 1', i.guildId);
  return tela(ctx, 'Canais e cargos em lote', com(aviso, `Escolha o que fazer. Nada muda antes de você ver a prévia e confirmar.${u ? `\n\n**Última mudança:** ${u.nome}, ${quando(u.criado_em, 'R')}` : ''}`), [
    linha(new StringSelectMenuBuilder().setCustomId('es:acao').setPlaceholder('O que fazer?').addOptions(Object.entries(ACOES).map(([value, [label, description]]) => ({ value, label, description })))),
    linha(botao('desfazer', 'Desfazer última', ButtonStyle.Danger, !u))]);
}
const rodape = (previa, off, ...mais) => linha(botao('previa', previa, ButtonStyle.Success, off), ...mais, botao('inicio', 'Início'));
const alternar = (s, k, rotulo) => botao(`alt:${k}`, `${rotulo}: ${s[k] ? 'sim' : 'não'}`, s[k] ? ButtonStyle.Primary : ButtonStyle.Secondary);
function telaAcao(ctx, i, s, aviso) {
  if (s.acao === 'canal') return tela(ctx, ACOES.canal[0], com(aviso, 'Escolha de onde copiar e para onde. Categoria no destino inclui os canais dela.\n**Deixar igual** também tira as exceções que o destino tem a mais.'), [
    menuCanal('v:origem', '1. Copiar de', 1, s.origem), menuCanal('v:destinos', '2. Para (até 25)', 25, s.destinos), rodape('Ver prévia', !s.origem || !s.destinos?.length, alternar(s, 'igual', 'Deixar igual'))]);
  if (s.acao === 'cargo') return tela(ctx, ACOES.cargo[0], com(aviso, 'O destino fica com as mesmas permissões gerais da origem.\nCom **exceções por canal**, também copia o que o cargo pode em cada canal.'), [
    menuCargo('v:cargoDe', '1. Copiar de', 1, s.cargoDe), menuCargo('v:cargosPara', '2. Para (até 15)', 15, s.cargosPara), rodape('Ver prévia', !s.cargoDe || !s.cargosPara?.length, alternar(s, 'excecoes', 'Exceções por canal'))]);
  if (s.acao === 'clone') return tela(ctx, ACOES.clone[0], com(aviso, 'Cria uma cópia da categoria com os canais, tópicos, modo lento, +18, limites e permissões. Mensagens não são copiadas.'), [
    menuCanal('v:categoria', 'Qual categoria', 1, s.categoria, [C.GuildCategory]), rodape('Dar nome e ver prévia', !s.categoria)]);
  if (s.acao === 'modelos') {
    const l = modelosDe(ctx, i.guildId); if (!l.some((m) => String(m.id) === s.modelo)) s.modelo = null;
    return tela(ctx, ACOES.modelos[0], com(aviso, `**Aplicar:** escolha o modelo e os canais.\n**Salvar:** escolha um canal que já está do jeito certo e toque em Salvar.\n\n${l.map((m) => `• **${m.nome}** (${plural(JSON.parse(m.excecoes).length, 'regra', 'regras')})`).join('\n') || 'Nenhum modelo salvo ainda.'}`), [
      ...(l.length ? [linha(new StringSelectMenuBuilder().setCustomId('es:v:modelo').setPlaceholder('Modelo').addOptions(l.map((m) => ({ value: String(m.id), label: m.nome, default: String(m.id) === s.modelo })))), menuCanal('v:destinos', 'Aplicar em (até 25)', 25, s.destinos)] : []),
      menuCanal('v:origem', 'Salvar um modelo a partir de', 1, s.origem), rodape('Ver prévia', !s.modelo || !s.destinos?.length, botao('salvarModelo', 'Salvar', ButtonStyle.Primary, !s.origem), botao('apagarModelo', 'Apagar modelo', ButtonStyle.Danger, !s.modelo), alternar(s, 'igual', 'Deixar igual'))]);
  }
  if (s.acao === 'lote') return tela(ctx, ACOES.lote[0], com(aviso, FORMATO), [linha(botao('colar', s.texto ? 'Editar a lista' : 'Colar a lista', ButtonStyle.Success), botao('inicio', 'Início'))]);
  return inicio(ctx, i, aviso);
}
const bitsTexto = (ctx, op) => {
  const nomes = require('../nucleo/permissoes-painel').NOMES; const l = []; let outras = 0;
  const p = (op.permitir ^ (op.antes?.permitir ?? 0n)) | (op.negar ^ (op.antes?.negar ?? 0n));
  for (const [k, bit] of Object.entries(P)) if ((p & bit) && !['ManageEmojisAndStickers'].includes(k)) { const n = nomes[k] ?? ctx.excecoes.PERIGOSAS[k]; if (!n) outras++; else l.push(`${op.permitir & bit ? '✅' : op.negar & bit ? '❌' : '➖'} ${n}`); }
  return cortar(l.concat(outras ? `mais ${outras}` : []).join(', '), 200);
};
function textoOp(ctx, guild, o) {
  if (o.t === 'volta') { const x = reverter(ctx, guild, o.de); return x ? textoOp(ctx, guild, x) : `<#${o.canal}>: já está diferente, fica como está`; }
  if (o.t === 'nsfw') return `<#${o.canal}>: ${o.valor ? 'marcar' : 'desmarcar'} +18`;
  if (o.t === 'cargo') { const a = guild.roles.cache.get(o.id)?.permissions.bitfield ?? 0n; const novo = o.permissoes ?? (a & ~o.tirar) | o.dar; const n = (x) => Object.entries(P).filter(([k, b]) => (x & b) && k !== 'ManageEmojisAndStickers').length; return `${o.id === guild.id ? '@everyone' : `<@&${o.id}>`}: ganha ${n(novo & ~a)} e perde ${n(a & ~novo)} permissões gerais`; }
  if (o.t === 'apagarCanal') return `apagar <#${o.id}>`; if (o.t === 'apagarCargo') return `apagar <@&${o.id}>`;
  const quem = o.alvo === guild.id ? '@everyone' : o.alvo === guild.members.me.id ? 'eu (bot)' : o.tipo === OverwriteType.Member ? `<@${o.alvo}>` : `<@&${o.alvo}>`;
  return `<#${o.canal}> · ${quem}: ${o.apagar ? 'tirar a exceção' : bitsTexto(ctx, o)}`;
}
// Guarda o plano na sessão com um código: um botão de prévia antiga não aplica um plano novo.
function telaPrevia(ctx, s, titulo, texto, plano, rotulo = 'Aplicar', perigo = false) {
  s.plano = { ...plano, cod: randomBytes(4).toString('hex'), titulo };
  return tela(ctx, `Prévia: ${titulo}`, texto, [linha(botao(`vai:${s.plano.cod}`, rotulo, perigo ? ButtonStyle.Danger : ButtonStyle.Success), botao('voltar', 'Voltar'))], perigo ? 'grave' : 'aviso');
}
function previaOps(ctx, i, s, titulo, p, refazer) {
  if (!p.ops.length) return telaAcao(ctx, i, s, `Já está tudo assim. Nada a mudar.${p.avisos?.length ? `\n${p.avisos.map((a) => `⚠️ ${a}`).join('\n')}` : ''}`);
  if (p.ops.length > LIMITE_OPS) return telaAcao(ctx, i, s, `⚠️ São ${p.ops.length} mudanças, e o limite é ${LIMITE_OPS} por vez. Escolha menos itens.`);
  const l = p.ops.slice(0, 20).map((o) => textoOp(ctx, i.guild, o)); if (p.ops.length > 20) l.push(`… e mais ${p.ops.length - 20}`);
  return telaPrevia(ctx, s, titulo, [`**${plural(p.ops.length, 'mudança', 'mudanças')}**`, ...(p.avisos ?? []).map((a) => (a.startsWith('🚨') ? a : `⚠️ ${a}`)), '', ...l].join('\n'), { tipo: 'ops', refazer });
}
function previaLote(ctx, i, s, texto) {
  s.texto = texto; const r = interpretar(ctx, i.guild, texto); const l = [];
  const quem = (x) => [x.ver && `só ${x.ver.map((c) => c.nome).join(', ')}`, x.escrever && `escreve: ${x.escrever.map((c) => c.nome).join(', ') || 'ninguém'}`, x.nsfw && '+18', x.slow && `lento ${x.slow}s`].filter(Boolean).join(' · ');
  if (r.erros.length) l.push(`**${plural(r.erros.length, 'erro', 'erros')}, nada será criado até corrigir:**`, ...r.erros.slice(0, 15).map((e) => `❌ ${e.linha ? `Linha ${e.linha} \`${e.texto.replaceAll('`', "'")}\`: ` : ''}${e.erro}`), '');
  l.push(...r.avisos.slice(0, 10).map((a) => `⚠️ ${a}`));
  if (r.itens.length) l.push(`**${plural(r.itens.length, 'item', 'itens')} a criar:**`, ...r.itens.slice(0, 40).map((x) => `${x.que === 'cargo' ? '👤' : x.que === 'categoria' ? '🗂️' : x.cat ? '⠀⠀•' : '•'} ${x.nome}${x.que === 'canal' && x.tipo !== C.GuildText ? ` (${NOME_TIPO[x.tipo]})` : ''}${quem(x) ? ` · ${quem(x)}` : ''}`), ...(r.itens.length > 40 ? [`… e mais ${r.itens.length - 40}`] : []));
  const ok = !r.erros.length && r.itens.length;
  if (!ok) { s.plano = null; return tela(ctx, 'Criar em lote', l.join('\n') || 'A lista está vazia ou tudo já existe.', [linha(botao('colar', 'Editar a lista', ButtonStyle.Success), botao('voltar', 'Ver o formato'), botao('inicio', 'Início'))], r.erros.length ? 'grave' : 'aviso'); }
  const t = telaPrevia(ctx, s, 'Criar em lote', l.join('\n'), { tipo: 'lote' }, `Criar ${r.itens.length}`);
  t.components[0].addComponents(botao('colar', 'Editar a lista')); return t;
}
async function telaAuditoria(ctx, i, s, aviso) {
  const a = await auditar(ctx, i.guild); s.correcoes = a.correcoes.slice(0, 25);
  let texto = ''; let cabem = 0;
  for (const x of a.achados) { if (texto.length + x.texto.length > 3700) break; texto += `${x.texto}\n`; cabem++; }
  if (cabem < a.achados.length) texto += `\n… e mais ${a.achados.length - cabem} pontos.`;
  return tela(ctx, 'Auditoria do servidor', com(aviso, texto || '✅ Nada preocupante.'), [
    ...(s.correcoes.length ? [linha(new StringSelectMenuBuilder().setCustomId('es:corrigir').setPlaceholder('Corrigir (tem prévia e dá para desfazer)').setMinValues(1).setMaxValues(s.correcoes.length).addOptions(s.correcoes.map((c, n) => ({ value: String(n), label: cortar(c.rotulo, 100), description: cortar(c.dica, 100) }))))] : []),
    linha(botao('auditoria', 'Verificar de novo'), botao('inicio', 'Início'))], a.achados.some((x) => x.nivel === '🔴') ? 'grave' : 'info');
}
const excecoesDoModelo = (ctx, guild, m) => JSON.parse(m.excecoes).map((e) => {
  // Cargo apagado e recriado à mão: aproveita pelo nome.
  const id = e.tipo === OverwriteType.Role && e.id !== guild.id && !guild.roles.cache.has(e.id) ? [...guild.roles.cache.values()].find((r) => r.name === e.nome)?.id ?? e.id : e.id;
  return { id, tipo: e.tipo, permitir: BigInt(e.permitir), negar: BigInt(e.negar) };
});
const planoDaTela = (ctx, i, s) => {
  if (s.acao === 'cargo') return planoCargo(ctx, i.guild, i.member, s.cargoDe, s.cargosPara ?? [], s.excecoes);
  if (s.acao === 'canal') { const o = i.guild.channels.cache.get(s.origem); if (!o) throw new Error('Escolha o canal de origem.'); return planoExcecoes(ctx, i.guild, ctx.excecoes.ler(o), s.destinos ?? [], s.igual, o.id); }
  const m = ctx.db.get('SELECT nome, excecoes FROM estrutura_modelos WHERE guild = ? AND id = ?', i.guildId, Number(s.modelo) || 0); if (!m) throw new Error('Escolha um modelo.');
  return planoExcecoes(ctx, i.guild, excecoesDoModelo(ctx, i.guild, m), s.destinos ?? [], s.igual);
};
const modal = (id, titulo, rotulo, estilo, max, valor, dica) => { const t = new TextInputBuilder().setCustomId('v').setLabel(rotulo).setStyle(estilo).setMaxLength(max).setRequired(true); if (valor) t.setValue(cortar(valor, max)); if (dica) t.setPlaceholder(dica); return new ModalBuilder().setCustomId(`es:${id}`).setTitle(titulo).addComponents(linha(t)); };
const resultado = (r) => `${r.erros.length ? '⚠️' : '✅'} ${plural(r.feitos, 'item feito', 'itens feitos')}.${(r.avisos ?? []).map((a) => `\n⚠️ ${a}`).join('')}${r.erros.length ? `\n**Falhou (${r.erros.length}):**\n${r.erros.slice(0, 10).map((e) => `• ${cortar(e, 180)}`).join('\n')}` : ''}`;

async function aplicar(i, ctx, s, cod) {
  const p = s.plano;
  if (!p || p.cod !== cod) return i.update(telaAcao(ctx, i, s, 'Essa prévia expirou. Faça de novo.'));
  if (ctx.ocupado(i.guildId)) return i.reply({ content: 'Já há uma operação em andamento. Tente daqui a pouco.', flags: 64 });
  if (ctx.fechado?.(i.guildId)) return i.reply({ content: 'O servidor está fechado. Use `/servidor reabrir` antes.', flags: 64 });
  s.plano = null; const motivo = cortar(`Estrutura: ${i.user.tag}`, 400);
  await i.update({ content: 'Trabalhando…', embeds: [], components: [] });
  return ctx.comTrava(i.guildId, p.titulo, async () => {
    let r;
    if (p.tipo === 'ops') {
      const plano = p.refazer(); // recalcula: algo pode ter mudado desde a prévia
      if (plano.ops.length > LIMITE_OPS) throw new Error('O servidor mudou e agora passa do limite por vez. Faça a prévia de novo.');
      r = { ...await aplicarTudo(ctx, i.guild, p.titulo, plano.ops, motivo), avisos: plano.avisos };
    } else if (p.tipo === 'clone') r = await clonar(ctx, i.guild, planoClone(ctx, i.guild, p.categoria), p.nome, motivo);
    else if (p.tipo === 'lote') {
      const l = interpretar(ctx, i.guild, s.texto); if (l.erros.length) throw new Error('Algo mudou desde a prévia. Abra a lista e confira os erros.');
      r = await criarLote(ctx, i.guild, l.itens, motivo, (t) => i.editReply({ content: t }).catch(() => {})); if (!r.erros.length) s.texto = null;
    } else if (p.tipo === 'desfazer') {
      const u = ctx.db.get('SELECT id, nome, ops FROM estrutura_desfazer WHERE guild = ? AND id = ?', i.guildId, p.id); if (!u) throw new Error('Isso já foi desfeito.');
      const erros = []; const sobrou = []; let feitos = 0;
      const v = ctx.verif(i.guildId);
      for (const o of desserializar(u.ops)) { try {
        // Se a verificação +18 foi ligada depois, desfazer não pode reabrir o servidor.
        if (v && o.t === 'exc' && o.alvo === i.guildId) o.permitir &= ~P.ViewChannel;
        if (v && o.t === 'cargo' && o.id !== v.verificadoId) o.dar &= ~P.ViewChannel;
        await aplicarOp(ctx, i.guild, o, `Desfeito por ${i.user.tag}`); feitos++; } catch (e) { erros.push(e.message); if (!/não existe mais|foi mantid/.test(e.message)) sobrou.push(o); } }
      // Só fica na pilha o que falhou e ainda pode dar certo.
      if (sobrou.length) ctx.db.run('UPDATE estrutura_desfazer SET ops = ? WHERE id = ?', serializar(sobrou), u.id); else ctx.db.run('DELETE FROM estrutura_desfazer WHERE id = ?', u.id);
      r = { feitos, erros };
    }
    await ctx.log(i.guild, p.titulo, `Por <@${i.user.id}>\n${resultado(r)}`, r.erros.length ? 'aviso' : 'ok');
    return i.editReply(inicio(ctx, i, resultado(r))).catch(() => {});
  });
}

module.exports = {
  nome: 'estrutura', titulo: 'Canais e cargos em lote', prefixo: 'es',
  descricao: 'Copia permissões, clona categorias, cria em lote e procura riscos. Use /estrutura.',
  padrao: { palavras18: ['+18', '18+', '🔞', 'nsfw', 'hentai', 'porn', 'porno', 'adulto', 'nudes'], palavrasStaff: ['staff', 'admin', 'adm', 'adms', 'mod', 'mods', 'moderação', 'equipe', 'logs', 'registros'] },
  campos: [
    { chave: 'palavras18', nome: 'Nomes que sugerem canal +18', tipo: 'lista', dica: 'A auditoria avisa se o canal não tiver a marca de idade.' },
    { chave: 'palavrasStaff', nome: 'Nomes que sugerem canal da staff', tipo: 'lista', dica: 'A auditoria avisa se todos puderem ver.' },
  ],
  esquema: `CREATE TABLE IF NOT EXISTS estrutura_modelos (id INTEGER PRIMARY KEY AUTOINCREMENT, guild TEXT, nome TEXT, excecoes TEXT, UNIQUE (guild, nome));
    CREATE TABLE IF NOT EXISTS estrutura_desfazer (id INTEGER PRIMARY KEY AUTOINCREMENT, guild TEXT, nome TEXT, criado_em INTEGER, ops TEXT);`,
  comandos: [{ dados: new SlashCommandBuilder().setName('estrutura').setDescription('Copiar permissões, clonar categoria, criar em lote, modelos e auditoria'), permissao: 'admin', async executar(i, ctx) {
    sessoes.delete(chave(i)); await ctx.backup.garantirMembros(i.guild); // exceções de pessoas e cargos vazios dependem da lista completa
    return i.editReply(inicio(ctx, i));
  } }],
  async componente(i, ctx) {
    if (!i.memberPermissions?.has(P.Administrator)) return i.reply({ content: 'Só administradores.', flags: 64 });
    const [, acao, a] = i.customId.split(':'); const s = sessao(i); const mostrar = (aviso) => i.update(telaAcao(ctx, i, s, aviso));
    if (acao === 'inicio') return i.update(inicio(ctx, i));
    if (acao === 'voltar') { s.plano = null; if (s.acao === 'auditoria') { await i.deferUpdate(); return i.editReply(await telaAuditoria(ctx, i, s)); } return mostrar(); }
    if (acao === 'acao' || acao === 'auditoria') {
      const nova = acao === 'auditoria' ? 'auditoria' : i.values[0];
      if (nova !== s.acao) Object.assign(s, { acao: nova, origem: null, destinos: null, plano: null, igual: true, excecoes: true });
      if (nova === 'auditoria') { await i.deferUpdate(); return i.editReply(await telaAuditoria(ctx, i, s)); }
      return mostrar();
    }
    if (acao === 'v') { const lista = ['destinos', 'cargosPara'].includes(a); if (lista || ['origem', 'cargoDe', 'categoria', 'modelo'].includes(a)) s[a] = lista ? i.values : i.values[0] ?? null; return mostrar(); }
    if (acao === 'alt') { if (['igual', 'excecoes'].includes(a)) s[a] = !s[a]; return mostrar(); }
    if (acao === 'colar') return i.showModal(modal('lista', 'Criar em lote', 'Uma linha por item', TextInputStyle.Paragraph, 4000, s.texto, '[Geral]\n# bate-papo\n🔊 Sala 1'));
    if (acao === 'lista') { s.acao = 'lote'; return i.update(previaLote(ctx, i, s, i.fields.getTextInputValue('v'))); }
    if (acao === 'salvarModelo') return s.origem ? i.showModal(modal('nomeModelo', 'Salvar modelo', 'Nome do modelo', TextInputStyle.Short, 60)) : mostrar('Escolha o canal de origem.');
    if (acao === 'nomeModelo') {
      const nome = i.fields.getTextInputValue('v').trim(); const c = i.guild.channels.cache.get(s.origem);
      if (!nome || !c) return mostrar('⚠️ Escolha o canal e dê um nome.');
      const fora = ctx.excecoes.intocaveis(i.guild); const l = ctx.excecoes.ler(c).filter((o) => !fora.has(o.id)).map((o) => ({ id: o.id, tipo: o.tipo, nome: i.guild.roles.cache.get(o.id)?.name ?? null, permitir: o.permitir.toString(), negar: o.negar.toString() }));
      const ja = ctx.db.get('SELECT 1 AS x FROM estrutura_modelos WHERE guild = ? AND nome = ?', i.guildId, nome);
      if (!ja && modelosDe(ctx, i.guildId).length >= 25) return mostrar('⚠️ O limite é de 25 modelos. Apague um antes.');
      ctx.db.run('INSERT INTO estrutura_modelos (guild, nome, excecoes) VALUES (?, ?, ?) ON CONFLICT (guild, nome) DO UPDATE SET excecoes = excluded.excecoes', i.guildId, nome, JSON.stringify(l));
      return mostrar(`✅ Modelo **${nome}** ${ja ? 'atualizado' : 'salvo'}${l.length ? '' : ' (o canal não tinha exceções, então ele limpa as do destino)'}.`);
    }
    if (acao === 'apagarModelo') { const m = modelosDe(ctx, i.guildId).find((x) => String(x.id) === s.modelo); return m ? i.update(tela(ctx, 'Apagar modelo?', `**${m.nome}** será apagado. Os canais em que ele foi usado não mudam.`, [linha(botao(`apagarModelo2:${m.id}`, 'Apagar', ButtonStyle.Danger), botao('voltar', 'Voltar'))], 'aviso')) : mostrar(); }
    if (acao === 'apagarModelo2') { ctx.db.run('DELETE FROM estrutura_modelos WHERE guild = ? AND id = ?', i.guildId, Number(a) || 0); return mostrar('Modelo apagado.'); }
    if (acao === 'corrigir') {
      // Refaz a auditoria ao aplicar e só usa as correções escolhidas, pelo rótulo.
      const rotulos = new Set(i.values.map((v) => s.correcoes?.[Number(v)]?.rotulo).filter(Boolean)); await i.deferUpdate();
      const escolher = async () => ({ ops: juntar((await auditar(ctx, i.guild)).correcoes.filter((c) => rotulos.has(c.rotulo))), avisos: [] });
      const plano = await escolher(); if (!plano.ops.length) return i.editReply(await telaAuditoria(ctx, i, s, 'Nada a corrigir.'));
      // As operações só tiram bits do estado atual; ao aplicar, recalcula a partir do que existir na hora.
      const atualizar = () => ({ avisos: [], ops: plano.ops.map((o) => {
        if (o.t === 'cargo') { const r = i.guild.roles.cache.get(o.id); return { ...o, permissoes: r.permissions.bitfield & ~(plano.base.get(o.id) & ~o.permissoes) }; }
        return o;
      }) });
      plano.base = new Map(plano.ops.filter((o) => o.t === 'cargo').map((o) => [o.id, i.guild.roles.cache.get(o.id).permissions.bitfield]));
      return i.editReply(previaOps(ctx, i, s, 'Correções da auditoria', plano, atualizar));
    }
    if (acao === 'previa') {
      if (s.acao === 'clone') return s.categoria ? i.showModal(modal('nomeClone', 'Clonar categoria', 'Nome da nova categoria', TextInputStyle.Short, 100, `${cortar(i.guild.channels.cache.get(s.categoria)?.name ?? '', 90)} (cópia)`)) : mostrar('Escolha uma categoria.');
      try { return await i.update(previaOps(ctx, i, s, ACOES[s.acao]?.[0].replace(/^\S+ /, '') ?? 'Mudanças', planoDaTela(ctx, i, s), () => planoDaTela(ctx, i, s))); } catch (e) { if (i.replied) throw e; return mostrar(`⚠️ ${e.message}`); }
    }
    if (acao === 'nomeClone') {
      const nome = i.fields.getTextInputValue('v').trim();
      try {
        const p = planoClone(ctx, i.guild, s.categoria); if (!nome) throw new Error('Dê um nome.');
        return await i.update(telaPrevia(ctx, s, 'Clonar categoria', [`Nova categoria **${nome}**, igual a ${p.cat.name}, com ${plural(p.canais.length, 'canal', 'canais')}:`, ...p.canais.slice(0, 50).map((c) => `• ${c.name}${NOME_TIPO[c.type] && c.type !== C.GuildText ? ` (${NOME_TIPO[c.type]})` : ''}`), ...p.avisos.map((x) => `⚠️ ${x}`)].join('\n'), { tipo: 'clone', categoria: s.categoria, nome }, 'Criar'));
      } catch (e) { if (i.replied) throw e; return mostrar(`⚠️ ${e.message}`); }
    }
    if (acao === 'desfazer') {
      const u = ctx.db.get('SELECT id, nome, criado_em, ops FROM estrutura_desfazer WHERE guild = ? ORDER BY id DESC LIMIT 1', i.guildId); if (!u) return i.update(inicio(ctx, i, 'Não há nada para desfazer.'));
      const ops = desserializar(u.ops); const apaga = ops.some((o) => o.t.startsWith('apagar'));
      return i.update(telaPrevia(ctx, s, `Desfazer: ${u.nome}`, [`Feito em ${quando(u.criado_em)}. São ${plural(ops.length, 'mudança', 'mudanças')}.`, ...(apaga ? ['Canais que já têm mensagens e cargos que já têm membros são mantidos.'] : []), '', ...ops.slice(0, 20).map((o) => textoOp(ctx, i.guild, o)), ...(ops.length > 20 ? [`… e mais ${ops.length - 20}`] : [])].join('\n'), { tipo: 'desfazer', id: u.id }, 'Desfazer', apaga));
    }
    if (acao === 'vai') return aplicar(i, ctx, s, a);
    return mostrar();
  },
  preparar(ctx) {
    ctx.lote = { interpretar: (guild, texto) => interpretar(ctx, guild, texto), criar: (guild, itens, motivo, andamento) => criarLote(ctx, guild, itens, motivo, andamento) };
    // Depois de restaurar um backup, modelos e a pilha de desfazer apontam para os IDs novos.
    ctx.bus.on('idsTrocados', ({ guild, mapa }) => {
      const trocar = (t) => t.replace(/\d{17,20}(?=")/g, (n) => mapa.get(n) ?? n);
      for (const [tab, col] of [['estrutura_modelos', 'excecoes'], ['estrutura_desfazer', 'ops']]) for (const l of ctx.db.all(`SELECT id, ${col} AS v FROM ${tab} WHERE guild = ?`, guild.id)) if (trocar(l.v) !== l.v) ctx.db.run(`UPDATE ${tab} SET ${col} = ? WHERE id = ?`, trocar(l.v), l.id);
    });
  },
  interpretar, acesso, criarLote, clonar, planoCargo, planoExcecoes, planoClone, auditar, juntar, aplicarTudo, reverter, aplicarOp, textoOp, expandir, serializar, desserializar, sessoes,
};
