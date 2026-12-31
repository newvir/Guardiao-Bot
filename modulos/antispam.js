// Anti-spam: golpe em vários canais, marcações, flood, links, convites, palavras e apps externos.
const { domainToUnicode } = require('node:url');
const {
  SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, ChannelType, PermissionFlagsBits: P, GatewayIntentBits, MessageFlags,
} = require('discord.js');
const { MIN, HORA, DIA, cortar, lerDuracao, textoDuracao, quando, normalizar } = require('../nucleo/util');

const NOME = 'antispam';
const MODOS = [['desligado', 'Desligado'], ['avisar', 'Só avisar a equipe'], ['agir', 'Agir']];
const STAFF_PERMS = [P.Administrator, P.ManageGuild, P.ModerateMembers, P.BanMembers, P.KickMembers];
const REGRAS = {
  everyone: ['@everyone/@here sem permissão', 2], protegidos: ['cargo protegido marcado', 2], mencoes: ['excesso de marcações', 2], flood: ['flood', 2],
  estilo: ['maiúsculas ou emojis em excesso', 1], convites: ['convite de outro servidor', 2], links: ['link não permitido', 1], linksGolpe: ['link suspeito de golpe', 4],
  palavras: ['palavra proibida', 1], externos: ['flood por app externo', 3],
};

// ---------- opções em texto ("chave=valor, chave=valor") ----------
const ESCALADA = { aviso: 2, timeout: 4, kick: 8, ban: 12, duracao: 10 * MIN, validade: DIA };
const LIMITES = { flood: 7, janela: 8, repeticao: 4, anexos: 12, emojis: 15, caps: 70, usuarios: 5, everyonestaff: 3, fantasma: 60, externos: 4, webhook: 10 };
// Um cache por conjunto de padrões: com os dois textos vazios, os pontos e os limites teriam a mesma chave.
const memoTextos = new Map();
function lerOpcoes(txt, padrao) {
  if (!memoTextos.has(padrao)) memoTextos.set(padrao, new Map());
  const memoTexto = memoTextos.get(padrao);
  if (memoTexto.has(txt)) return memoTexto.get(txt);
  const r = { ...padrao };
  for (const parte of String(txt ?? '').split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean)) {
    const [, k, v] = /^(\w+)\s*[=:]\s*(\w+)$/.exec(parte.toLowerCase()) ?? [];
    if (!k || !Object.hasOwn(padrao, k)) throw new Error(`Não entendi "${cortar(parte, 40)}". Use: ${Object.keys(padrao).join(', ')}.`);
    const n = ['duracao', 'validade'].includes(k) ? lerDuracao(v) : /^\d{1,4}$/.test(v) ? Number(v) : null;
    if (n == null) throw new Error(`Valor inválido em "${cortar(parte, 40)}".`);
    r[k] = n;
  }
  if ('ban' in r) {
    const n = [r.aviso, r.timeout, r.kick, r.ban].filter(Boolean);
    if (n.some((x, i) => i && x <= n[i - 1])) throw new Error('Os pontos precisam crescer: aviso, timeout, kick, ban (0 desliga a etapa).');
    if (r.duracao > 28 * DIA || r.validade > 90 * DIA) throw new Error('Máximo: duracao 28d, validade 90d.');
  }
  if (memoTexto.size > 200) memoTexto.clear();
  memoTexto.set(txt, r);
  return r;
}
const validar = (padrao) => (t) => { try { lerOpcoes(t, padrao); return null; } catch (e) { return e.message; } };
const opcoes = (txt, padrao) => { try { return lerOpcoes(txt, padrao); } catch { return padrao; } };
const TXT_ESCALADA = 'aviso=2, timeout=4, kick=8, ban=12, duracao=10m, validade=1d';
const TXT_LIMITES = Object.entries(LIMITES).map(([k, v]) => `${k}=${v}`).join(', ');

// ---------- links ----------
const COMUNS = new Set('youtube.com youtu.be imgur.com twitter.com x.com fxtwitter.com vxtwitter.com instagram.com tiktok.com twitch.tv spotify.com github.com gitlab.com wikipedia.org google.com goo.gl discord.com discord.gg discordapp.com discordapp.net reddit.com steampowered.com steamcommunity.com facebook.com pinterest.com roblox.com medal.tv soundcloud.com amazon.com amazon.com.br whatsapp.com telegram.org t.me bit.ly tinyurl.com linktr.ee microsoft.com apple.com epicgames.com globo.com uol.com.br'.split(' '));
const GIFS = new Set(['tenor.com', 'giphy.com', 'klipy.com']);
const HOSPEDAGENS = new Set('github.io vercel.app netlify.app pages.dev workers.dev blogspot.com herokuapp.com web.app firebaseapp.com weebly.com wixsite.com wordpress.com itch.io carrd.co glitch.me repl.co replit.app onrender.com js.org'.split(' '));
const DISCORD = new Set('discord.com discord.gg discordapp.com discordapp.net discord.new discord.gift discord.gifts discord.media discord.dev discord.co discordstatus.com discordmerch.com discordactivities.com discordsays.com discord.design discord.store discord.tools'.split(' '));
const STEAM = new Set('steampowered.com steamcommunity.com steamstatic.com steamgames.com steam-chat.com steamusercontent.com steamcontent.com steamserver.net s.team valvesoftware.com steamdeck.com'.split(' '));
const INOCENTES = new Set('steamdb.info steamgifts.com steamtrades.com steamgriddb.com steamcharts.com steamspy.com steamladder.com steamid.io discord.me discord.id discord.bio discord.bots.gg discords.com discordbotlist.com discordlookup.com discordtemplates.me discordservers.com discordjs.guide discordjs.dev discord.js.org discordresources.com discadia.com'.split(' '));
const RASTREADORES = new Set('grabify.link iplogger.org iplogger.com iplogger.ru 2no.co yip.su blasze.com ps3cfw.com'.split(' '));
const FAMILIAS = { 'youtu.be': 'youtube.com', 'x.com': 'twitter.com', 'goo.gl': 'google.com', 't.me': 'telegram.org' };
const PALAVRAS_SEGURAS = new Set('discard discards discords discorde discordo discorda discordar discordia'.split(' '));

function registravel(host) {
  const p = host.replace(/\.$/, '').split('.');
  let n = p.length > 2 && p.at(-1).length === 2 && /^(com|net|org|gov|edu|co|ac|gob)$/.test(p.at(-2)) ? 3 : 2;
  if (HOSPEDAGENS.has(p.slice(-n).join('.'))) n++;
  return p.slice(-n).join('.');
}
const familia = (reg) => (DISCORD.has(reg) ? 'discord' : STEAM.has(reg) ? 'steam' : FAMILIAS[reg] ?? reg);
function acharLinks(texto) {
  const r = [];
  if (!texto.includes('.')) return r;
  for (let [bruto] of texto.matchAll(/https?:\/\/[^\s<>"`]+/gi)) {
    // O ")" final é do markdown, a não ser que o próprio link tenha aberto um.
    bruto = bruto.replace(/[\]*_|~,.!?;:']+$/, '');
    if (bruto.includes(')') && !bruto.includes('(')) bruto = bruto.slice(0, bruto.indexOf(')'));
    try {
      const u = new URL(bruto);
      const host = u.hostname.replace(/^www\./, '').replace(/\.$/, '');
      if (host.includes('.')) r.push({ host, reg: registravel(host), url: u });
    } catch { /* não é link de verdade */ }
    if (r.length >= 50) break;
  }
  return r;
}
const hostsSoltos = (texto) => (texto.includes('.') ? [...texto.matchAll(/(?<![\w@.-])(?:[\p{L}\p{N}-]{1,63}\.){1,5}[a-z]{2,12}(?![\w-])/giu)].slice(0, 50).map((m) => m[0].toLowerCase().replace(/^www\./, '')) : []);
const naLista = (host, lista) => lista.some((d) => host === d || host.endsWith(`.${d}`));
const memoLista = new WeakMap();
const dominios = (lista) => {
  if (!memoLista.has(lista)) memoLista.set(lista, lista.map((x) => x.toLowerCase().trim().replace(/^https?:\/\//, '').replace(/^(www|\*)\./, '').replace(/[/?#:].*$/, '')).filter(Boolean));
  return memoLista.get(lista);
};

// Distância de edição com troca de letras vizinhas; para assim que passar do limite.
function distancia(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let ant2 = []; let ant = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const at = [i]; let menor = i;
    for (let j = 1; j <= b.length; j++) {
      at[j] = Math.min(ant[j] + 1, at[j - 1] + 1, ant[j - 1] + (a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) at[j] = Math.min(at[j], ant2[j - 2] + 1);
      menor = Math.min(menor, at[j]);
    }
    if (menor > max) return max + 1;
    ant2 = ant; ant = at;
  }
  return ant[b.length];
}
function avaliarHost(host) {
  const uni = (domainToUnicode(host) || host).toLowerCase();
  const reg = registravel(uni);
  if (DISCORD.has(reg) || STEAM.has(reg) || INOCENTES.has(reg)) return null;
  if (RASTREADORES.has(reg)) return `rastreador de IP (${reg})`;
  if (/(?:^|[.-])(?:discord\.(?:com|gg)|discordapp\.com|steamcommunity\.com|steampowered\.com)[.-]/.test(uni)) return `imita um site oficial (${cortar(uni, 60)})`;
  const r = normalizar(reg.split('.')[0]).replace(/-/g, '');
  if (PALAVRAS_SEGURAS.has(r)) return null;
  const imita = [['discord', 1], ['discordapp', 1], ['steamcommunity', 3], ['steampowered', 2]].some(([m, n]) => distancia(r, m, n) <= n)
    || (/d[il]sc[co]?[or]{2}d|steam/.test(r) && /nitro|gift|free|promo|airdrop|giveaway|claim|reward|bonus|gratis|presente/.test(r));
  return imita ? `imita Discord ou Steam (${cortar(uni, 60)})` : null;
}
function linkGolpe(texto, links) {
  for (const l of links) {
    if (l.url.username.includes('.')) return `endereço disfarçado: leva a ${l.host}`;
    const m = avaliarHost(l.host);
    if (m) return m;
  }
  for (const h of hostsSoltos(texto)) { const m = avaliarHost(h); if (m) return m; }
  if (texto.includes('](')) {
    for (const [, rotulo, alvo] of texto.matchAll(/\[([^\]\n]{1,300})\]\(\s*<?(https?:\/\/[^\s)>]+)/gi)) {
      const m = /^[\s*_~|<]*(https?:\/\/)?(?:www\.)?((?:[a-z0-9-]+\.)+[a-z]{2,})(?=[/?#:]|[\s*_~|>]*$)/i.exec(rotulo);
      if (!m) continue;
      const mostra = registravel(m[2].toLowerCase());
      const real = acharLinks(alvo)[0]?.reg;
      if (real && familia(mostra) !== familia(real) && (m[1] || COMUNS.has(mostra) || DISCORD.has(mostra) || STEAM.has(mostra))) return `texto mostra ${cortar(mostra, 40)}, mas leva a ${cortar(real, 40)}`;
    }
  }
  return null;
}

// ---------- convites ----------
const limparInvisiveis = (t) => t.normalize('NFKC').replace(/[\u00ad\u200b-\u200f\u2060-\u2064\ufeff]/g, '');
function acharConvites(texto) {
  const t = limparInvisiveis(texto).replace(/%2f/gi, '/').replace(/\\/g, '/');
  if (!/disc|dsc/i.test(t)) return [];
  const ponto = '\\s*(?:\\.|,|\\(dot\\)|\\[dot\\]|\\(ponto\\))\\s*';
  const re = new RegExp(`discord(?:app)?${ponto}com\\s*/+\\s*invite\\s*/+\\s*([\\w-]{2,})|discord${ponto}gg\\s*/+\\s*(?:invite\\s*/+\\s*)?([\\w-]{2,})|(?<![\\w.])(dsc\\.gg/+[\\w-]{2,})`, 'gi');
  return [...new Set([...t.matchAll(re)].map((m) => m[1] ?? m[2] ?? m[3].toLowerCase().replace(/\/+/, '/')))].slice(0, 5);
}
async function donoDoConvite(ctx, guild, codigo) {
  const g = estadoGuild(ctx, guild.id);
  if (codigo === guild.vanityURLCode) return guild.id;
  if (g.convites.has(codigo)) return g.convites.get(codigo);
  // Uma leitura a cada 30 min cobre os convites do próprio servidor; o evento inviteCreate cobre os novos.
  if (umaVez(ctx, `inv:${guild.id}`, 30 * MIN) && guild.members.me?.permissions.has(P.ManageGuild)) {
    g.lendoConvites = guild.invites.fetch().then((l) => { for (const c of l.keys()) guardar(g.convites, c, guild.id, 1000); }, () => {});
  }
  await g.lendoConvites;
  if (g.convites.has(codigo)) return g.convites.get(codigo);
  if (codigo.includes('/')) return 'desconhecido';
  const janela = Math.floor(ctx.agora() / MIN);
  if (g.consultas?.janela !== janela) g.consultas = { janela, n: 0 };
  if (++g.consultas.n > 10) return 'desconhecido';
  const dono = await ctx.client.fetchInvite(codigo).then((i) => i.guild?.id ?? 'grupo', (e) => (e.code === 10006 ? 'invalido' : null));
  if (dono) guardar(g.convites, codigo, dono, 1000);
  return dono ?? 'desconhecido';
}
async function conviteDeFora(ctx, guild, texto, cfg) {
  const codigos = acharConvites(texto);
  if (!codigos.length) return null;
  const ok = new Set(cfg.convitesPermitidos.map((x) => x.trim().replace(/\/+$/, '').split('/').at(-1)));
  for (const c of codigos) {
    if (ok.has(c) || ok.has(c.split('/').at(-1))) continue;
    const dono = await donoDoConvite(ctx, guild, c);
    if (dono !== guild.id && dono !== 'invalido' && !ok.has(dono)) return `convite de outro servidor (${cortar(c, 40)})`;
  }
  return null;
}

// ---------- palavras proibidas ----------
const memoPalavras = new WeakMap();
// Só letras e sem repetição: descarta quase todas as palavras com um includes() antes de rodar a regex.
const esqueleto = (t) => t.replace(/[^\p{L}\p{N}]+/gu, '').replace(/(.)\1+/gu, '$1');
function regexPalavras(lista) {
  if (memoPalavras.has(lista)) return memoPalavras.get(lista);
  const regras = [];
  for (const item of lista) {
    const prefixo = item.trim().endsWith('*');
    const partes = (normalizar(item).match(/[\p{L}\p{N}]+/gu) ?? []);
    const total = partes.join('').length;
    if (total < 2) continue;
    const juntas = [];
    // "carro" não pode cair em "caro": r, s e l dobrados mudam a palavra, então só 1 ou 3+ contam como a mesma letra.
    const letras = (p) => [...p.matchAll(/(.)\1*/gu)].map(([s, c]) => (s.length > 1 ? `${c}{2,}` : /[rsl]/.test(c) ? `(?:${c}{3,}|${c})` : `${c}+`));
    const fim = prefixo ? '' : `${total >= 4 ? '(?:s+)?' : ''}(?![\\p{L}\\p{N}])`;
    juntas.push(partes.map((p) => letras(p).join('[^\\p{L}\\p{N}\\s]{0,3}')).join('[^\\p{L}\\p{N}]+') + fim);
    // Letras separadas: só vale se TODAS estiverem separadas, senão "Ana L." viraria outra palavra.
    if (total >= 3) juntas.push([...partes.join('')].map((c) => `${c}+`).join('[^\\p{L}\\p{N}\\n]{1,3}') + fim);
    let re; // compilada só quando a palavra pode estar no texto: 500 de uma vez travariam o bot
    regras.push({ base: esqueleto(partes.join('')), testa: (t) => (re ??= new RegExp(`(?<![\\p{L}\\p{N}])(?:${juntas.join('|')})`, 'u')).test(t) });
  }
  memoPalavras.set(lista, regras);
  return regras;
}
function palavraProibida(texto, lista) {
  if (!lista.length || !texto) return false;
  const regras = regexPalavras(lista);
  // "!" e "$" só são letras disfarçadas quando vem outra letra depois ("p!ada"), não no fim da frase.
  const leet = normalizar(limparInvisiveis(texto).replace(/[!$@](?![\p{L}\p{N}])/gu, ' '));
  const simples = normalizar(limparInvisiveis(texto).replace(/[!$@]/g, ' '));
  return [...new Set([leet, simples])].some((t) => { const e = esqueleto(t); return regras.some((x) => e.includes(x.base) && x.testa(t)); });
}

// ---------- "mesma coisa": o que identifica uma mensagem ----------
const VAZIAS = new Set('oi ola opa eae iae salve bom boa dia tarde noite pessoal galera gente povo turma tudo bem td blz beleza obrigado obrigada valeu vlw sim nao ok gg f lol alguem quer jogar joga bora vamos call on off hello hi hey guys everyone good morning night thanks e a o de do da no na um uma pra para com que vcs voces todos'.split(' '));
const riso = /^(?:k+|(?:h[aeiu]+)+h?|(?:rs)+|(?:ks)+|lo+l|a+|e+)$/;
const semVogal = /^[bcdfghjklmnpqrstvwxz]{5,}$/;
const aleatoria = (p) => /^\d+$/.test(p) || (p.length >= 4 && /\d/.test(p) && /[a-z]/.test(p)) || /[bcdfghjklmnpqrstvwxz]{5,}/.test(p) || semVogal.test(p);
function relevante(palavras) {
  const uteis = new Set(palavras.filter((p) => !VAZIAS.has(p) && !riso.test(p)));
  const junto = [...uteis].join('');
  if (/[\u0e00-\u0e7f\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(junto)) return new Set(junto).size >= 8;
  return uteis.size >= 3 && junto.length >= 12;
}
function assinarTexto(texto) {
  const cru = limparInvisiveis(texto).normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g, '')
    .replace(/https?:\/\/\S+/g, ' ').replace(/<a?:\w+:\d+>|<[@#][!&]?\d+>/g, ' ');
  let p = (cru.match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 400);
  if (p.length >= 10 && p.filter((x) => x.length === 1).length >= p.length * 0.7) {
    const junto = normalizar(p.join(''));
    return new Set(junto).size >= 6 ? { chave: junto, palavras: new Set() } : null;
  }
  const firmes = p.filter((x) => !aleatoria(x)).map(normalizar);
  p = firmes.length >= 4 && relevante(firmes) ? firmes : p.map(normalizar);
  return relevante(p) ? { chave: p.join(''), palavras: new Set(p) } : null;
}
function chaveLinks(links, cfg) {
  const urls = new Set(); const doms = new Set();
  const livres = cfg.links === 'permitir' ? dominios(cfg.linksLista) : [];
  for (const { host, reg, url } of links) {
    if (GIFS.has(reg)) continue;
    const convite = /^(?:discord\.gg|discord(?:app)?\.com\/invite)\/([\w-]+)/i.exec(host + url.pathname);
    urls.add(convite ? `discord.gg/${convite[1]}` : `${host}${url.pathname.replace(/\/$/, '')}${url.searchParams.get('v') ?? ''}`);
    if (!COMUNS.has(reg) && !DISCORD.has(reg) && !naLista(host, livres)) doms.add(reg);
  }
  return { urls, doms };
}
const anexosDe = (msg) => [msg, ...(msg.messageSnapshots?.values() ?? [])].flatMap((m) => [...(m.attachments?.values() ?? [])]);
// O nome do arquivo não entra: quem aplica o golpe troca. Nada é baixado.
function assinarAnexos(anexos) {
  return anexos.filter((a) => a.size > 0 && (a.width || a.size > 200)).map((a) => {
    const forma = `${a.width ?? 0}x${a.height ?? 0}:${(a.contentType ?? '').split(';')[0]}`;
    return { forma, tamanho: a.size, chave: `${a.size}:${forma}` };
  }).sort((a, b) => a.forma.localeCompare(b.forma) || a.tamanho - b.tamanho);
}
const cruza = (a, b) => { for (const x of a) if (b.has(x)) return true; return false; };
function parecidas(a, b) {
  if (a.texto && b.texto) {
    if (a.texto.chave === b.texto.chave) return true;
    const [m, n] = a.texto.palavras.size < b.texto.palavras.size ? [a.texto.palavras, b.texto.palavras] : [b.texto.palavras, a.texto.palavras];
    if (m.size >= 8 && m.size >= n.size * 0.85) { let c = 0; for (const p of m) if (n.has(p)) c++; if (c >= n.size * 0.85) return true; }
  }
  if (cruza(a.urls, b.urls) || cruza(a.doms, b.doms)) return true;
  if (a.anexos.length && b.anexos.length) {
    if (a.anexos.some((x) => b.anexos.some((y) => x.chave === y.chave))) return true;
    // Mesma imagem alterada por alguns bytes para enganar a comparação exata.
    return a.anexos.length === b.anexos.length && a.anexos.every((x, i) => { const y = b.anexos[i]; return x.forma === y.forma && !x.forma.startsWith('0x0') && x.tamanho > 5000 && Math.abs(x.tamanho - y.tamanho) <= x.tamanho * 0.01; });
  }
  return false;
}

// ---------- memória (sempre com limite) ----------
const ESTADOS = new WeakMap();
const estado = (ctx) => { if (!ESTADOS.has(ctx)) ESTADOS.set(ctx, { guilds: new Map(), surtos: new Map(), punindo: new Map(), punidas: new Map(), apagadas: new Map(), vez: new Map() }); return ESTADOS.get(ctx); };
function guardar(mapa, k, v, max) { mapa.delete(k); mapa.set(k, v); if (mapa.size > max) mapa.delete(mapa.keys().next().value); return v; }
function estadoGuild(ctx, id) {
  const e = estado(ctx);
  if (!e.guilds.has(id)) e.guilds.set(id, { usuarios: new Map(), conteudos: new Map(), mencoes: new Map(), webhooks: new Map(), convites: new Map(), staff: new Map(), vazias: 0, lendoConvites: null });
  return e.guilds.get(id);
}
// true só na primeira vez dentro do prazo.
function umaVez(ctx, k, ms) {
  const { vez } = estado(ctx); const t = ctx.agora();
  if ((vez.get(k) ?? 0) > t) return false;
  guardar(vez, k, t + ms, 5000);
  return true;
}
const RETER = 10 * MIN;
function limparMemoria(ctx) {
  const e = estado(ctx); const t = ctx.agora();
  for (const [k, v] of e.vez) if (v <= t) e.vez.delete(k);
  for (const [k, v] of e.surtos) if (!v.pendente && v.ate <= t) e.surtos.delete(k);
  for (const m of [e.punidas, e.apagadas]) for (const [k, v] of m) { if (v > t - RETER) break; m.delete(k); }
  for (const g of e.guilds.values()) {
    for (const [k, l] of g.usuarios) { const v = l.filter((x) => x.visto > t - RETER); if (v.length) g.usuarios.set(k, v); else g.usuarios.delete(k); }
    for (const [k, v] of g.conteudos) if (v.visto <= t - 2 * MIN) g.conteudos.delete(k);
    for (const [k, v] of g.mencoes) if (v.visto <= t - HORA) g.mencoes.delete(k);
    for (const [k, v] of g.webhooks) if (v.at(-1).visto <= t - 2 * MIN) g.webhooks.delete(k);
    for (const [k, v] of g.staff) if (v.at(-1) <= t - HORA) g.staff.delete(k);
  }
}

// ---------- apagar ----------
async function apagar(ctx, guild, itens) {
  const { apagadas } = estado(ctx);
  const porCanal = new Map();
  for (const { canal, id } of itens) { if (!porCanal.has(canal)) porCanal.set(canal, new Set()); porCanal.get(canal).add(id); guardar(apagadas, id, ctx.agora(), 5000); }
  let n = 0; const falhas = new Set();
  await Promise.all([...porCanal].map(async ([canalId, ids]) => {
    const canal = guild.channels.cache.get(canalId);
    if (!canal) { falhas.add(canalId); return; }
    const lista = [...ids];
    try {
      if (lista.length > 1 && canal.bulkDelete) for (let i = 0; i < lista.length; i += 100) await canal.bulkDelete(lista.slice(i, i + 100));
      else for (const id of lista) await canal.messages.delete(id);
      n += lista.length;
    } catch (e) { if (e.code === 10008) n += lista.length; else falhas.add(canalId); }
  }));
  for (const c of falhas) if (umaVez(ctx, `del:${c}`, 10 * MIN)) await ctx.alertar(guild, 'Não consegui apagar spam', `Falhou em <#${c}>. Confira se tenho "Ver canal", "Ver histórico" e "Gerenciar mensagens" lá.`);
  return { n, falhas };
}

// ---------- regra 1: a mesma coisa em vários canais ----------
const textoGolpe = (fim, porLink = false) => [
  `${porLink ? 'Sua conta enviou um link com cara de golpe.' : 'Sua conta enviou a mesma mensagem em vários canais em pouco tempo.'} Isso quase sempre significa que **sua conta foi invadida** e está sendo usada para espalhar golpes. Provavelmente não é culpa sua.`, '',
  '**Para recuperar a conta:**', '1. Troque a senha agora. Isso encerra as sessões abertas, inclusive a de quem invadiu.',
  '2. Ative a verificação em duas etapas (2FA) em Configurações > Minha conta.', '3. Em Configurações > Aplicativos autorizados, remova tudo o que você não reconhece.',
  '4. Passe um antivírus se você baixou algum programa ou "jogo para testar".',
  ...(fim ? ['', fim] : [])].join('\n');
const FIM_CONVITE = 'Depois disso, você pode voltar. O convite enviado aqui é de 1 uso e vale 7 dias.';
const FIM_REPETIU = 'Como isso já aconteceu há pouco tempo, desta vez não há convite.';
const reincidente = (ctx, guildId, uid, cfg) => cfg.reincidenciaDias > 0 && Boolean(ctx.db.get('SELECT 1 AS x FROM antispam_golpes WHERE guild = ? AND usuario = ? AND quando > ?', guildId, uid, ctx.agora() - cfg.reincidenciaDias * DIA));
async function expulsarPorGolpe(ctx, guild, uid, cfg, motivo, porLink) {
  const repetiu = reincidente(ctx, guild.id, uid, cfg);
  const tipo = repetiu && cfg.reincidencia === 'ban' ? 'ban' : 'kick';
  const convite = !repetiu && guild.members.me.permissions.has(P.CreateInstantInvite);
  const mensagem = textoGolpe(repetiu ? FIM_REPETIU : convite ? FIM_CONVITE : 'Depois disso, você pode voltar.', porLink);
  const r = await ctx.punir(guild, uid, tipo, null, { motivo: `${motivo}${repetiu ? ' (de novo)' : ''}`, origem: NOME, convite, mensagem, apagarSegundos: tipo === 'ban' ? 3600 : 0 });
  if (r.ok) ctx.db.run('INSERT INTO antispam_golpes VALUES (?, ?, ?)', guild.id, uid, ctx.agora());
  return { ...r, tipo, repetiu };
}
async function agirGolpe(ctx, guild, uid, cfg, grupo, canais) {
  const e = estado(ctx); const k = `${guild.id}:${uid}`;
  ctx.bus.emit('ataque', { guild, ataque: 'golpe', quem: uid, sinais: [`Mesma mensagem em ${canais} canais`] });
  const surto = { pendente: true, amostras: grupo.slice(-10), ate: Infinity };
  guardar(e.surtos, k, surto, 5000); // síncrono: as próximas mensagens já encontram a trava
  for (const m of grupo) guardar(e.punidas, m.id, ctx.agora(), 5000);
  let r; let limpeza;
  try {
    [limpeza, r] = await Promise.all([apagar(ctx, guild, grupo), expulsarPorGolpe(ctx, guild, uid, cfg, `Mesma mensagem em ${canais} canais em menos de ${cfg.golpeJanela} s (provável conta invadida)`)]);
    if (!r.ok && !/não está no servidor/.test(r.erro)) {
      const t = await ctx.punir(guild, uid, 'timeout', null, { motivo: 'Mesma mensagem em vários canais (provável conta invadida)', origem: NOME, duracao: HORA, mensagem: textoGolpe() });
      if (umaVez(ctx, `falha:${k}`, 5 * MIN)) await ctx.alertar(guild, 'Golpe detectado, mas não consegui expulsar', `**Usuário:** <@${uid}> (\`${uid}\`)\n**Erro:** ${r.erro}\n${t.ok ? 'Silenciei por 1 hora. Decidam o que fazer.' : `Também não consegui silenciar (${t.erro}). **Ajam agora.**`}`, 'grave');
    }
  } finally { surto.pendente = false; surto.ate = ctx.agora() + (r?.ok ? 2 * MIN : 30_000); }
  await ctx.log(guild, 'Limpeza de golpe', [`**Usuário:** <@${uid}> (\`${uid}\`)`, `**Apagadas:** ${limpeza.n} de ${grupo.length} mensagens em ${canais} canais`,
    ...(r.ok && r.tipo === 'kick' && !r.repetiu && !r.convite ? ['⚠️ Não consegui criar o convite de volta.'] : []),
    ...(r.convite && !r.dm ? [`⚠️ A DM não chegou. Se falar com a pessoa por outro lugar, o convite é ${r.convite}`] : [])].join('\n'), 'aviso');
}

// ---------- pontos ----------
async function pontuar(ctx, guild, uid, violacoes, msg, cfg) {
  const e = estado(ctx); const k = `${guild.id}:${uid}`; const esc = opcoes(cfg.escalada, ESCALADA);
  const novas = violacoes.filter((v) => umaVez(ctx, `pts:${k}:${v.regra}`, 10_000)); // uma rajada conta uma vez
  if (!novas.length) return;
  const pior = novas.reduce((a, b) => (REGRAS[b.regra][1] > REGRAS[a.regra][1] ? b : a));
  const motivo = [...new Set(novas.map((v) => v.motivo))].join('; ');
  const desde = ctx.agora() - esc.validade;
  const antes = ctx.db.get('SELECT COALESCE(SUM(pontos), 0) AS n FROM antispam_pontos WHERE guild = ? AND usuario = ? AND quando > ?', guild.id, uid, desde).n;
  const total = antes + REGRAS[pior.regra][1];
  ctx.db.run('INSERT INTO antispam_pontos VALUES (?, ?, ?, ?, ?)', guild.id, uid, REGRAS[pior.regra][1], cortar(motivo, 200), ctx.agora());
  const nivel = ['ban', 'kick', 'timeout', 'aviso'].find((t) => esc[t] && total >= esc[t]);
  const punir = nivel && (nivel !== 'aviso' || antes < esc.aviso);
  if (!['kick', 'ban'].includes(nivel) && umaVez(ctx, `leve:${k}`, 10_000)) {
    const canal = msg.channel;
    Promise.resolve(canal?.send?.({ content: `<@${uid}> mensagem removida: ${cortar(motivo, 200)}.`, allowedMentions: { users: [uid] } }))
      .then((m) => m && setTimeout(() => { guardar(e.apagadas, m.id, ctx.agora(), 5000); m.delete().catch(() => {}); }, 8000).unref()).catch(() => {});
  }
  if (!punir || e.punindo.has(k) || e.surtos.get(k)?.pendente) return;
  e.punindo.set(k, nivel);
  try {
    // Link de golpe costuma vir de conta invadida: mesma mensagem e mesmo convite da regra principal.
    const r = nivel === 'kick' && pior.regra === 'linksGolpe' ? await expulsarPorGolpe(ctx, guild, uid, cfg, motivo, true)
      : await ctx.punir(guild, uid, nivel, null, { motivo: `${motivo} (${total} pontos)`, origem: NOME, duracao: nivel === 'timeout' ? esc.duracao : null, mensagem: nivel === 'timeout' && pior.regra === 'linksGolpe' ? textoGolpe('', true) : null });
    if (!r.ok && !/não está no servidor/.test(r.erro) && umaVez(ctx, `falha:${k}`, 5 * MIN)) await ctx.alertar(guild, 'Não consegui punir por spam', `**Usuário:** <@${uid}> (\`${uid}\`)\n**Ação:** ${ctx.NOME_TIPO[nivel]}\n**Motivo:** ${motivo}\n**Erro:** ${r.erro}`, 'grave');
  } finally { e.punindo.delete(k); }
}

// ---------- análise de uma mensagem ----------
const semCodigo = (t) => (t.includes('`') ? t.replace(/```[^]*?```|`[^`\n]*`/g, ' ') : t);
const temEveryone = (t) => t.includes('@') && /(?<![\w.])@(?:everyone|here)(?![\w]|\.\w)/.test(semCodigo(t));
const EMOJI = /<a?:\w+:\d+>|\p{RI}\p{RI}|\p{Extended_Pictographic}/gu;
function estilo(texto, lim) {
  const emojis = texto.match(EMOJI)?.length ?? 0;
  if (lim.emojis && emojis > lim.emojis) return `${emojis} emojis na mesma mensagem`;
  const letras = texto.replace(/https?:\/\/\S+|<[^>\s]+>/g, '').match(/\p{L}/gu) ?? [];
  if (!lim.caps || letras.length < 20) return null;
  const maius = letras.filter((c) => c !== c.toLowerCase()).length;
  return maius * 100 >= letras.length * lim.caps ? 'texto quase todo em maiúsculas' : null;
}
// Regras que dependem só do texto. Usada nas mensagens e no /antispam testar.
async function analisarTexto(ctx, guild, texto, cfg, { todas = false } = {}) {
  const r = []; const liga = (m) => todas || m !== 'desligado';
  const add = (regra, motivo, modo = 'agir') => motivo && r.push({ regra, motivo, modo });
  const links = acharLinks(texto);
  if (liga(cfg.linksGolpe)) add('linksGolpe', linkGolpe(texto, links), cfg.linksGolpe);
  if (cfg.links !== 'livre') {
    const lista = dominios(cfg.linksLista);
    const ruim = cfg.links === 'permitir' ? links.find((l) => !DISCORD.has(l.reg) && !naLista(l.host, lista))?.host
      : [...links.map((l) => l.host), ...hostsSoltos(texto)].find((h) => naLista(h, lista));
    add('links', ruim && `link não permitido (${cortar(ruim, 60)})`);
  }
  add('palavras', palavraProibida(texto, cfg.palavras) && 'palavra proibida');
  if (liga(cfg.estilo)) add('estilo', estilo(texto, opcoes(cfg.limites, LIMITES)), cfg.estilo);
  if (liga(cfg.convites)) add('convites', await conviteDeFora(ctx, guild, texto, cfg), cfg.convites);
  return r;
}
function textoDe(msg, externo) {
  const partes = [msg.content ?? '', msg.poll?.question?.text ?? ''];
  for (const s of msg.messageSnapshots?.values() ?? []) partes.push(s.content ?? '');
  if (externo) {
    for (const e of msg.embeds ?? []) partes.push(e.title ?? '', e.description ?? '', e.url ?? '', ...(e.fields ?? []).map((f) => `${f.name} ${f.value}`));
    const descer = (c, n) => { if (n > 4) return; if (c.content) partes.push(c.content); if (c.url) partes.push(c.url); for (const f of c.components ?? []) descer(f, n + 1); };
    for (const c of msg.components ?? []) descer(c, 0);
  }
  return cortar(partes.filter(Boolean).join('\n'), 8000);
}
// Quem é o responsável. App instalado só na conta da pessoa age em nome dela.
function responsavel(ctx, msg) {
  const meta = msg.interactionMetadata;
  if (meta) {
    const d = meta.authorizingIntegrationOwners;
    if (msg.applicationId === ctx.client.user.id || !meta.user || meta.user.bot || !d?.[1] || (d[0] && d[0] !== '0')) return null;
    return { user: meta.user, externo: true };
  }
  if (!msg.author || msg.author.bot || msg.webhookId) return null;
  return { user: msg.author, externo: false };
}
const canalIsento = (msg, cfg) => cfg.canaisIsentos.length > 0 && [msg.channelId, msg.channel?.parentId, msg.channel?.parent?.parentId].some((id) => id && cfg.canaisIsentos.includes(id));
const alvosDe = (msg, uid) => ({
  usuarios: [...(msg.mentions?.users?.values() ?? [])].filter((u) => u.id !== uid && !u.bot && u.id !== msg.mentions.repliedUser?.id).map((u) => u.id),
  cargos: [...(msg.mentions?.roles?.keys() ?? [])],
});

function tratarWebhook(ctx, msg, cfg) {
  // Com aplicação = webhook de bot; "seguir canal" também é legítimo.
  if (cfg.externos === 'desligado' || msg.applicationId || msg.flags?.has?.(MessageFlags.IsCrosspost)) return;
  const { guild } = msg; const g = estadoGuild(ctx, guild.id); const lim = opcoes(cfg.limites, LIMITES);
  const t = msg.createdTimestamp ?? ctx.agora();
  const l = (g.webhooks.get(msg.webhookId) ?? []).filter((x) => t - x.t <= 10_000).concat({ id: msg.id, canal: msg.channelId, t, visto: ctx.agora() }).slice(-100);
  guardar(g.webhooks, msg.webhookId, l, 200);
  const flood = lim.webhook > 0 && l.length >= lim.webhook;
  if (!flood && !msg.mentions?.everyone) return;
  const agir = cfg.externos === 'agir';
  if (umaVez(ctx, `wh:${msg.webhookId}`, 5 * MIN)) {
    ctx.alertar(guild, flood ? 'Flood por webhook' : 'Webhook marcou @everyone', `**Webhook:** ${cortar(msg.author?.username ?? '?', 80)} (\`${msg.webhookId}\`)\n**Canal:** <#${msg.channelId}>\nSe ninguém reconhece, apague em Configurações do servidor > Integrações > Webhooks.${agir && flood ? '\nEstou apagando as mensagens.' : ''}`, 'grave');
  }
  if (agir && flood) { g.webhooks.set(msg.webhookId, l.map((x) => ({ ...x, feita: true }))); return apagar(ctx, guild, l.filter((x) => !x.feita)); }
}

async function limiteStaff(ctx, msg, membro, cfg) {
  if (!msg.mentions?.everyone || cfg.everyoneStaff === 'desligado' || membro.id === msg.guild.ownerId) return;
  const lim = opcoes(cfg.limites, LIMITES).everyonestaff; const g = estadoGuild(ctx, msg.guild.id); const t = ctx.agora();
  const usos = [...(g.staff.get(membro.id) ?? []).filter((x) => x > t - HORA), t].slice(-50);
  guardar(g.staff, membro.id, usos, 500);
  if (usos.length <= lim) return;
  const agir = cfg.everyoneStaff === 'agir';
  if (agir) await apagar(ctx, msg.guild, [{ canal: msg.channelId, id: msg.id }]);
  await ctx.alertar(msg.guild, 'Muitos @everyone da equipe', `<@${membro.id}> usou @everyone/@here ${usos.length} vezes em 1 hora (limite: ${lim}) em <#${msg.channelId}>.${agir ? ' Apaguei a última.' : ''}`);
}

function distribuido(ctx, guild, uid, item, cfg) {
  if (cfg.distribuido === 'desligado' || item.isento) return;
  const g = estadoGuild(ctx, guild.id); const lim = opcoes(cfg.limites, LIMITES).usuarios;
  if (!lim) return;
  for (const c of [item.texto && `t:${item.texto.chave.slice(0, 200)}`, ...[...item.urls].slice(0, 5).map((u) => `u:${u.slice(0, 200)}`), ...item.anexos.slice(0, 10).map((a) => `a:${a.chave}`)].filter(Boolean)) {
    const v = g.conteudos.get(c) ?? { quem: new Map() };
    v.visto = ctx.agora(); guardar(v.quem, uid, item.t, 100); guardar(g.conteudos, c, v, 2000);
    const quem = [...v.quem].filter(([, t]) => Math.abs(item.t - t) <= MIN).map(([id]) => id);
    if (quem.length < lim || !umaVez(ctx, `dist:${guild.id}`, 10 * MIN)) continue;
    ctx.bus.emit('ataque', { guild, ataque: 'spam', sinais: [`${quem.length} contas postaram o mesmo`] });
    return (async () => {
      let extra = '';
      if (cfg.distribuido === 'agir') {
        try { 
          const p = await ctx.panico?.ligar(guild, 'Spam igual vindo de várias contas', null);
          extra = !p ? '\nO modo pânico não está disponível.' : p.ok === false ? `\nNão consegui ligar o modo pânico: confira minhas permissões.` : p.ja ? '\nO modo pânico já estava ligado.' : '\nLiguei o modo pânico.';
        } catch (e) { extra = `\nNão consegui ligar o modo pânico: ${e.message}`; }
      }
      await ctx.alertar(guild, 'Várias contas postando a mesma coisa', `${quem.length} contas em menos de 1 minuto: ${quem.slice(0, 15).map((id) => `<@${id}>`).join(' ')}\n**Último canal:** <#${item.canal}>${extra}`, 'grave');
    })();
  }
}

// Janelas por usuário. Mensagens já usadas em uma punição não contam de novo.
function regrasDeJanela(cfg, lista, item, externo) {
  const lim = opcoes(cfg.limites, LIMITES); const r = [];
  const livres = lista.filter((x) => !x.gasta && !x.isento);
  const em = (ms, f) => livres.filter((x) => Math.abs(item.t - x.t) <= ms && f(x));
  const add = (regra, modo, motivo, itens) => { r.push({ regra, modo, motivo, itens }); };
  if (externo && lim.externos) {
    const l = em(15_000, (x) => x.externo);
    if (l.length >= lim.externos) add('externos', cfg.externos, `${l.length} mensagens de apps externos em 15 s`, l);
  }
  if (cfg.mencoes !== 'desligado') {
    const l = em(MIN, (x) => x.mencoes);
    const n = l.reduce((a, x) => a + x.mencoes, 0);
    if (item.mencoes > cfg.mencoesMax) add('mencoes', cfg.mencoes, `${item.mencoes} marcações na mesma mensagem`, [item]);
    else if (item.mencoes && n > cfg.mencoesMax * 2) add('mencoes', cfg.mencoes, `${n} marcações em 1 minuto`, l);
  }
  if (cfg.flood !== 'desligado' && !externo) {
    const aqui = (x) => x.canal === item.canal;
    const rapidas = em(lim.janela * 1000, aqui); const iguais = item.rep ? em(30_000, (x) => aqui(x) && x.rep === item.rep) : [];
    const comAnexo = item.nAnexos ? em(30_000, (x) => x.nAnexos) : [];
    if (lim.flood && rapidas.length >= lim.flood) add('flood', cfg.flood, `${rapidas.length} mensagens em ${lim.janela} s`, rapidas);
    else if (lim.repeticao && iguais.length >= lim.repeticao) add('flood', cfg.flood, `mesma mensagem ${iguais.length} vezes seguidas`, iguais);
    else if (lim.anexos && comAnexo.reduce((a, x) => a + x.nAnexos, 0) >= lim.anexos) add('flood', cfg.flood, 'muitos anexos em sequência', comAnexo);
  }
  return r;
}

async function tratar(ctx, msg, edicao = false) {
  const { guild } = msg;
  if (!guild || msg.system) return;
  const cfg = ctx.cfg(guild.id, NOME);
  if (msg.webhookId && !msg.interactionMetadata) return edicao ? undefined : tratarWebhook(ctx, msg, cfg);
  const quem = responsavel(ctx, msg);
  if (!quem || (quem.externo && cfg.externos === 'desligado')) return;
  const { externo } = quem; const uid = quem.user.id;
  const e = estado(ctx); const k = `${guild.id}:${uid}`; const g = estadoGuild(ctx, guild.id);
  const membro = (externo ? guild.members.cache.get(uid) : msg.member) ?? await guild.members.fetch(uid).catch(() => null);

  const texto = textoDe(msg, externo); const anexos = anexosDe(msg);
  if (!edicao && !externo) {
    const nada = !texto && !anexos.length && !msg.stickers?.size && !msg.embeds?.length && !msg.components?.length && !msg.messageSnapshots?.size && !msg.poll;
    g.vazias = nada ? g.vazias + 1 : 0;
    if (g.vazias === 20 && umaVez(ctx, `vazias:${guild.id}`, DIA)) await ctx.alertar(guild, 'Não consigo ler as mensagens', 'As últimas 20 mensagens chegaram vazias. Ative **Message Content Intent** na aba Bot do portal do Discord e reinicie o bot. Sem isso, o anti-spam quase não funciona.', 'grave');
  }
  const staff = membro ? ctx.ehStaff(membro) : false;
  if (staff && !edicao && !externo) await limiteStaff(ctx, msg, membro, cfg);
  if (membro && cfg.cargosIsentos.some((id) => membro.roles.cache.has(id))) return;

  const links = acharLinks(texto); const alvos = alvosDe(msg, uid);
  const { urls, doms } = chaveLinks(links, cfg); const visto = ctx.agora();
  const item = {
    id: msg.id, canal: msg.channelId, visto, t: (edicao ? msg.editedTimestamp : msg.createdTimestamp) ?? visto, externo, isento: canalIsento(msg, cfg),
    texto: assinarTexto(texto), urls, doms, anexos: assinarAnexos(anexos), nAnexos: anexos.length, mencoes: alvos.usuarios.length + alvos.cargos.length, gasta: e.punidas.has(msg.id),
  };
  item.rep = normalizar(texto).replace(/\s+/g, '').slice(0, 200) || item.anexos[0]?.chave || null;
  // Se foi expulso com convite e ainda há mensagens do golpe chegando, elas somem sem nova punição.
  const surto = e.surtos.get(k);
  if (surto && (surto.pendente || surto.ate > visto) && (surto.amostras.some((a) => parecidas(a, item)) || (surto.pendente && (anexos.length || links.length)))) {
    guardar(e.punidas, msg.id, visto, 5000);
    return apagar(ctx, guild, [item]);
  }
  const lista = (g.usuarios.get(uid) ?? []).filter((x) => x.id !== msg.id && x.visto > visto - RETER).concat(item).slice(-60);
  guardar(g.usuarios, uid, lista, 5000);

  if (cfg.golpe !== 'desligado' && !item.isento) {
    const iguais = lista.filter((x) => x === item || parecidas(x, item));
    const canais = new Set(iguais.filter((x) => !x.isento && Math.abs(item.t - x.t) <= cfg.golpeJanela * 1000).map((x) => x.canal)).size;
    if (canais >= cfg.golpeCanais) {
      const soAvisar = cfg.golpe === 'avisar' || staff || (externo && cfg.externos === 'avisar');
      if (!soAvisar) return agirGolpe(ctx, guild, uid, cfg, iguais, canais);
      if ((!staff || item.anexos.length || urls.size) && umaVez(ctx, `golpe:${k}`, 5 * MIN)) await ctx.alertar(guild, staff ? 'Alguém da equipe postou a mesma coisa em vários canais' : 'Possível conta invadida', `**Usuário:** <@${uid}> (\`${uid}\`)\n**Canais:** ${canais} em menos de ${cfg.golpeJanela} s\n${staff ? 'Não puno a equipe. Se não foi a pessoa, a conta pode ter sido invadida: tire os cargos dela.' : 'Nada foi feito (regra em "só avisar").'}`, 'grave');
    }
  }
  if (staff) return;
  if (!edicao) await distribuido(ctx, guild, uid, item, cfg);
  if (item.isento) return;

  const podeMarcar = membro && cfg.cargosPodemMarcar.some((id) => membro.roles.cache.has(id));
  const viol = [];
  if (!podeMarcar) {
    if (cfg.everyone !== 'desligado' && (msg.mentions?.everyone || temEveryone(msg.content ?? ''))) {
      viol.push({ regra: 'everyone', modo: cfg.everyone, motivo: 'só a equipe pode usar @everyone/@here' });
      if (msg.mentions?.everyone && umaVez(ctx, `perm:${guild.id}`, 6 * HORA)) await ctx.alertar(guild, 'Membro comum consegue marcar @everyone', `<@${uid}> marcou todo mundo em <#${msg.channelId}>. Use \`/marcacoes auditar\` para corrigir as permissões.`);
    }
    if (alvos.cargos.some((id) => cfg.cargosProtegidos.includes(id))) viol.push({ regra: 'protegidos', modo: 'agir', motivo: 'esse cargo não pode ser marcado por todos' });
  }
  if (!edicao) {
    viol.push(...regrasDeJanela(cfg, lista, item, externo));
    const segs = opcoes(cfg.limites, LIMITES).fantasma;
    if (segs && (alvos.usuarios.length || alvos.cargos.length || msg.mentions?.everyone)) guardar(g.mencoes, msg.id, { uid, canal: msg.channelId, visto, ate: visto + segs * 1000, alvos: [...alvos.usuarios.map((x) => `<@${x}>`), ...alvos.cargos.map((x) => `<@&${x}>`), ...(msg.mentions.everyone ? ['@everyone/@here'] : [])] }, 500);
  }
  // Marca antes de qualquer espera, para a próxima mensagem não contar as mesmas de novo.
  for (const v of viol) for (const x of v.itens ?? []) if (v.modo === 'agir') x.gasta = true;
  viol.push(...await analisarTexto(ctx, guild, texto, cfg));
  if (externo && cfg.externos === 'avisar') for (const v of viol) v.modo = 'avisar';
  if (!viol.length || e.punidas.has(msg.id) || e.surtos.get(k)?.pendente) return;

  for (const v of viol.filter((x) => x.modo === 'avisar')) {
    if (!umaVez(ctx, `av:${k}:${v.regra}`, MIN)) continue;
    const corpo = `**Usuário:** <@${uid}> (\`${uid}\`)${externo ? ' por app externo' : ''}\n**Canal:** <#${msg.channelId}>\n**Motivo:** ${v.motivo}\n[Ver mensagem](https://discord.com/channels/${guild.id}/${msg.channelId}/${msg.id})\nNada foi feito (regra em "só avisar").`;
    await (['linksGolpe', 'externos'].includes(v.regra) ? ctx.alertar : ctx.log)(guild, `Anti-spam: ${REGRAS[v.regra][0]}`, corpo, 'aviso');
  }
  const agir = viol.filter((v) => v.modo === 'agir');
  if (!agir.length || e.punidas.has(msg.id)) return;
  const itens = [...new Map([item, ...agir.flatMap((v) => v.itens ?? [])].map((x) => [x.id, x])).values()];
  for (const x of itens) { x.gasta = true; guardar(e.punidas, x.id, visto, 5000); }
  await Promise.all([apagar(ctx, guild, itens), pontuar(ctx, guild, uid, agir, msg, cfg)]);
}

async function pingFantasma(ctx, guild, id, como) {
  const g = estadoGuild(ctx, guild.id); const m = g.mencoes.get(id);
  if (!m) return;
  g.mencoes.delete(id);
  if (m.ate < ctx.agora() || estado(ctx).apagadas.has(id)) return;
  await ctx.log(guild, 'Marcação fantasma', `<@${m.uid}> marcou ${cortar(m.alvos.join(' '), 800)} em <#${m.canal}> e a mensagem foi ${como} logo depois.`, 'aviso');
}

// ---------- auditoria de marcações ----------
const CORRECOES = { e: 'Tirar "Mencionar @everyone" de quem não é staff', m: 'Deixar os cargos não mencionáveis', x: 'Desligar "Usar apps externos" no @everyone' };
const NOME_PERM = { MentionEveryone: 'Mencionar @everyone', UseExternalApps: 'Usar apps externos' };
function auditar(ctx, guild, quais) {
  const cfg = ctx.cfg(guild.id, NOME); const g = ctx.cfg(guild.id, 'geral'); const eu = guild.members.me;
  const itens = []; const avisos = [];
  const livre = (r) => r.permissions.any(STAFF_PERMS) || g.cargosStaff.includes(r.id) || cfg.cargosPodemMarcar.includes(r.id);
  // O Discord só deixa o bot mudar permissões que ele mesmo tem.
  const falta = ['MentionEveryone', 'UseExternalApps'].filter((p) => quais.includes(p === 'MentionEveryone' ? 'e' : 'x') && !eu.permissions.has(P[p]));
  for (const p of falta) avisos.push(`Preciso ter "${NOME_PERM[p]}" no meu cargo para mudar essa permissão.`);
  if (!eu.permissions.has(P.ManageRoles)) return { itens, avisos: ['Preciso de "Gerenciar cargos".'] };
  const perms = [...(quais.includes('e') ? ['MentionEveryone'] : []), ...(quais.includes('x') ? ['UseExternalApps'] : [])].filter((p) => !falta.includes(p));
  for (const r of guild.roles.cache.values()) {
    if (r.tags?.botId) continue;
    const quer = [];
    if (perms.includes('MentionEveryone') && r.permissions.has(P.MentionEveryone, false) && !livre(r)) quer.push({ t: 'cargo', id: r.id, perm: 'MentionEveryone' });
    if (perms.includes('UseExternalApps') && r.id === guild.id && r.permissions.has(P.UseExternalApps, false)) quer.push({ t: 'cargo', id: r.id, perm: 'UseExternalApps' });
    if (quais.includes('m') && r.id !== guild.id && r.mentionable) quer.push({ t: 'mencionavel', id: r.id });
    if (!quer.length) continue;
    if (r.editable) itens.push(...quer); else avisos.push(`<@&${r.id}> está acima do meu cargo ou é gerenciado pelo Discord.`);
  }
  // Uma liberação no canal vence o cargo, então também precisa sair.
  for (const c of guild.channels.cache.values()) {
    for (const o of c.permissionOverwrites?.cache?.values() ?? []) {
      const r = guild.roles.cache.get(o.id);
      if (!r || r.tags?.botId) continue;
      for (const perm of perms) {
        if (!o.allow.has(P[perm], false) || (perm === 'MentionEveryone' ? livre(r) : r.id !== guild.id)) continue;
        const pc = c.permissionsFor(eu);
        if (pc?.has([P.ViewChannel, P.ManageRoles, P[perm]])) itens.push({ t: 'canal', id: c.id, alvo: r.id, perm });
        else avisos.push(`Não consigo mudar as permissões de <#${c.id}>.`);
      }
    }
  }
  return { itens, avisos: [...new Set(avisos)] };
}
const marca = (itens) => { let h = 7; for (const c of JSON.stringify(itens)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h.toString(36); };
const nomeCargo = (guild, id) => (id === guild.id ? '@everyone' : `<@&${id}>`);
const descrever = (guild, x) => (x.t === 'mencionavel' ? `${nomeCargo(guild, x.id)}: deixa de ser mencionável` : x.t === 'cargo' ? `${nomeCargo(guild, x.id)}: perde "${NOME_PERM[x.perm]}"` : `<#${x.id}>: ${nomeCargo(guild, x.alvo)} volta ao neutro em "${NOME_PERM[x.perm]}"`);
const linha = (...c) => new ActionRowBuilder().addComponents(...c);
const botao = (id, rotulo, estilo = ButtonStyle.Secondary) => new ButtonBuilder().setCustomId(id).setLabel(rotulo).setStyle(estilo);
const listar = (l, max = 25) => l.slice(0, max).map((x) => `• ${x}`).join('\n') + (l.length > max ? `\n… e mais ${l.length - max}` : '');
function telaAuditoria(ctx, guild, quais, aviso) {
  const { itens, avisos } = auditar(ctx, guild, quais);
  const corpo = [aviso, itens.length ? `**${itens.length} mudanças** (nada foi alterado ainda):\n${listar(itens.map((x) => descrever(guild, x)))}` : '✅ Nada para corrigir nas opções marcadas.', avisos.length ? `**Atenção**\n${listar(avisos, 10)}` : ''].filter(Boolean).join('\n\n');
  return {
    content: '', embeds: [ctx.embed('Auditoria de marcações', corpo, itens.length ? 'aviso' : 'ok')],
    components: [linha(new StringSelectMenuBuilder().setCustomId('as:aud:sel').setMinValues(1).setMaxValues(3).addOptions(Object.entries(CORRECOES).map(([value, label]) => ({ value, label, default: quais.includes(value) })))),
      linha(botao(`as:aud:ok:${quais}:${marca(itens)}`, 'Corrigir', ButtonStyle.Danger).setDisabled(!itens.length), botao('as:aud:nao', 'Cancelar'))],
  };
}
// volta = true devolve o que a correção tirou. Só mexe no bit registrado, e só se ele ainda estiver como o bot deixou.
async function mudar(guild, x, volta) {
  const reason = volta ? 'Desfazer correção de marcações' : 'Correção de marcações';
  if (x.t === 'canal') {
    const c = guild.channels.cache.get(x.id);
    const o = c?.permissionOverwrites.cache.get(x.alvo);
    if (!c || !guild.roles.cache.has(x.alvo) || (volta && (o?.allow.has(P[x.perm]) || o?.deny.has(P[x.perm])))) return;
    await c.permissionOverwrites.edit(x.alvo, { [x.perm]: volta ? true : null }, { reason });
    return;
  }
  const r = guild.roles.cache.get(x.id);
  if (!r) return;
  if (x.t === 'mencionavel') { if (r.mentionable !== volta) await r.setMentionable(volta, reason); return; }
  await r.setPermissions(volta ? r.permissions.add(P[x.perm]) : r.permissions.remove(P[x.perm]), reason);
}
async function corrigir(ctx, guild, itens, autorId) {
  const { lastInsertRowid: id } = ctx.db.run('INSERT INTO antispam_correcoes (guild, autor, quando, mudancas) VALUES (?, ?, ?, ?)', guild.id, autorId, ctx.agora(), '[]');
  const feitas = []; const erros = [];
  for (const x of itens) {
    try { await mudar(guild, x, false); feitas.push(x); ctx.db.run('UPDATE antispam_correcoes SET mudancas = ? WHERE id = ?', JSON.stringify(feitas), id); } catch (e) { erros.push(`${descrever(guild, x)}: ${e.message}`); }
  }
  if (!feitas.length) ctx.db.run('DELETE FROM antispam_correcoes WHERE id = ?', id);
  return { feitas, erros };
}
const ultimaCorrecao = (ctx, guildId) => ctx.db.get('SELECT * FROM antispam_correcoes WHERE guild = ? AND desfeita = 0 ORDER BY id DESC LIMIT 1', guildId);
async function desfazer(ctx, guild, c) {
  const sobra = []; const erros = []; let n = 0;
  for (const x of JSON.parse(c.mudancas)) { try { await mudar(guild, x, true); n++; } catch (e) { sobra.push(x); erros.push(e.message); } }
  ctx.db.run('UPDATE antispam_correcoes SET mudancas = ?, desfeita = ? WHERE id = ?', JSON.stringify(sobra.length ? sobra : JSON.parse(c.mudancas)), sobra.length ? 0 : 1, c.id);
  return { n, erros };
}

const PERMS_BOT = { ViewChannel: 'Ver canais', ReadMessageHistory: 'Ver histórico', ManageMessages: 'Gerenciar mensagens', KickMembers: 'Expulsar membros', BanMembers: 'Banir membros', ModerateMembers: 'Aplicar castigo', CreateInstantInvite: 'Criar convite', ManageGuild: 'Gerenciar servidor (reconhecer os convites daqui)', ManageRoles: 'Gerenciar cargos (/marcacoes)' };
const faltando = (guild) => Object.entries(PERMS_BOT).filter(([p]) => !guild.members.me.permissions.has(P[p])).map(([, n]) => n);
const nomeModo = (v) => MODOS.find(([k]) => k === v)?.[1] ?? v;

function status(ctx, guild) {
  const c = ctx.cfg(guild.id, NOME); const esc = opcoes(c.escalada, ESCALADA); const t = ctx.agora();
  const n = ctx.db.get('SELECT COUNT(*) AS n FROM antispam_golpes WHERE guild = ? AND quando > ?', guild.id, t - 30 * DIA).n;
  const top = ctx.db.all('SELECT usuario, SUM(pontos) AS n FROM antispam_pontos WHERE guild = ? AND quando > ? GROUP BY usuario ORDER BY n DESC LIMIT 5', guild.id, t - esc.validade);
  const linksNome = { livre: 'Livre', bloquear: 'Bloquear a lista', permitir: 'Só a lista' }[c.links];
  const falta = faltando(guild);
  const semLeitura = !ctx.client.options?.intents?.has?.(GatewayIntentBits.MessageContent) || estadoGuild(ctx, guild.id).vazias >= 20;
  return ctx.embed('Anti-spam', [
    `**Mesma coisa em ${c.golpeCanais}+ canais em ${c.golpeJanela} s:** ${nomeModo(c.golpe)}`,
    `**Reincidência em ${c.reincidenciaDias} dias:** ${c.reincidencia === 'ban' ? 'banir' : 'expulsar sem convite'}`,
    ...[['everyone', '@everyone de não-staff'], ['everyoneStaff', '@everyone demais da staff'], ['mencoes', 'Excesso de marcações'], ['flood', 'Flood e repetição'], ['estilo', 'Maiúsculas e emojis'], ['convites', 'Convites de fora'], ['linksGolpe', 'Links de golpe'], ['externos', 'Apps externos e webhooks'], ['distribuido', 'Várias contas iguais']].map(([k, nome]) => `**${nome}:** ${nomeModo(c[k])}`),
    `**Links:** ${linksNome} · **Palavras proibidas:** ${c.palavras.length} · **Cargos protegidos:** ${c.cargosProtegidos.length}`,
    `**Pontos:** aviso ${esc.aviso}, silenciar ${esc.timeout} (${textoDuracao(esc.duracao)}), expulsar ${esc.kick}, banir ${esc.ban}. Valem por ${textoDuracao(esc.validade)}.`,
    `**Golpes barrados em 30 dias:** ${n}`, ...(top.length ? [`**Com pontos agora:** ${top.map((x) => `<@${x.usuario}> (${x.n})`).join(', ')}`] : []),
    ...(falta.length ? ['', `⚠️ **Faltam permissões:** ${falta.join(', ')}`] : []),
    ...(semLeitura ? ['', '⚠️ **Não estou lendo o conteúdo das mensagens.** Ative Message Content Intent no portal do Discord.'] : [])].join('\n'), falta.length || semLeitura ? 'aviso' : 'ok');
}
async function testar(ctx, guild, texto) {
  const cfg = ctx.cfg(guild.id, NOME);
  const r = await analisarTexto(ctx, guild, texto, cfg, { todas: true });
  if (temEveryone(texto)) r.unshift({ regra: 'everyone', motivo: '@everyone/@here de quem não é da equipe', modo: cfg.everyone });
  const { urls, doms } = chaveLinks(acharLinks(texto), cfg);
  const conta = assinarTexto(texto) || urls.size || doms.size;
  return ctx.embed('Teste do anti-spam', [`> ${cortar(texto.replace(/\s+/g, ' '), 500)}`, '',
    ...(r.length ? r.map((v) => `• **${REGRAS[v.regra][0]}:** ${v.motivo} → ${nomeModo(v.modo)} (${REGRAS[v.regra][1]} pontos)`) : ['✅ Nenhuma regra de texto pega isso.']), '',
    conta ? `Repetida em ${cfg.golpeCanais} canais em ${cfg.golpeJanela} s, conta como golpe (${nomeModo(cfg.golpe).toLowerCase()}).` : 'Curta ou comum demais para contar como golpe em vários canais.',
    '*Flood, marcações e anexos dependem do momento e não aparecem aqui.*'].join('\n'), r.length ? 'aviso' : 'ok');
}

const bool3 = (chave, nome, dica) => ({ chave, nome, tipo: 'opcao', opcoes: MODOS, dica });
module.exports = {
  nome: NOME, titulo: 'Anti-spam', prefixo: 'as',
  descricao: 'Barra contas invadidas, marcações em massa, flood, links e convites.',
  padrao: {
    golpe: 'agir', golpeCanais: 4, golpeJanela: 60, reincidencia: 'kick', reincidenciaDias: 7, everyone: 'agir', everyoneStaff: 'avisar', mencoes: 'avisar', mencoesMax: 8,
    cargosProtegidos: [], cargosPodemMarcar: [], flood: 'avisar', estilo: 'desligado', convites: 'avisar', convitesPermitidos: [], links: 'livre', linksLista: [], linksGolpe: 'avisar',
    palavras: [], externos: 'avisar', distribuido: 'avisar', escalada: TXT_ESCALADA, limites: TXT_LIMITES, canaisIsentos: [], cargosIsentos: [],
  },
  campos: [
    bool3('golpe', 'Mesma coisa em vários canais', 'Agir: apaga tudo, expulsa e manda convite para voltar.'),
    { chave: 'golpeCanais', nome: 'Em quantos canais (golpe)', tipo: 'numero', min: 2, max: 20, unidade: 'canais', dica: '4 = age no quarto canal. Threads contam.' },
    { chave: 'golpeJanela', nome: 'Em quanto tempo (golpe)', tipo: 'numero', min: 10, max: 600, unidade: 's' },
    { chave: 'reincidencia', nome: 'Se o golpe se repetir', tipo: 'opcao', opcoes: [['kick', 'Expulsar sem convite'], ['ban', 'Banir']] },
    { chave: 'reincidenciaDias', nome: 'Prazo da reincidência', tipo: 'numero', min: 0, max: 365, unidade: 'dias', dica: '0 trata toda vez como a primeira.' },
    bool3('everyone', '@everyone/@here de quem não é staff'),
    bool3('everyoneStaff', '@everyone demais da staff', 'Agir só apaga a mensagem; a staff nunca é punida. Limite por hora em "Limites finos".'),
    bool3('mencoes', 'Excesso de marcações'),
    { chave: 'mencoesMax', nome: 'Marcações por mensagem', tipo: 'numero', min: 1, max: 50, dica: 'Por minuto, o limite é o dobro.' },
    { chave: 'cargosProtegidos', nome: 'Cargos que não podem ser marcados', tipo: 'cargos', dica: 'A mensagem de quem não tem um cargo liberado é apagada.' },
    { chave: 'cargosPodemMarcar', nome: 'Cargos liberados para marcar', tipo: 'cargos', dica: 'Podem marcar os protegidos e, se tiverem a permissão, @everyone.' },
    bool3('flood', 'Flood, repetição e anexos em rajada'),
    bool3('estilo', 'Maiúsculas e emojis em excesso'),
    bool3('convites', 'Convites de outros servidores'),
    { chave: 'convitesPermitidos', nome: 'Convites permitidos', tipo: 'lista', dica: 'Código, link do convite ou ID do servidor.' },
    { chave: 'links', nome: 'Links', tipo: 'opcao', opcoes: [['livre', 'Livre'], ['bloquear', 'Bloquear os da lista'], ['permitir', 'Permitir só os da lista']] },
    { chave: 'linksLista', nome: 'Lista de sites', tipo: 'lista', dica: 'Um site por linha, vale para subdomínios. No "só os da lista", inclua tenor.com para GIFs.' },
    bool3('linksGolpe', 'Links de golpe', 'Imitações de Discord e Steam, rastreadores de IP e texto que esconde outro site.'),
    { chave: 'palavras', nome: 'Palavras proibidas', tipo: 'lista', dica: 'Pega variações. Termine com * para pegar tudo que começa assim.' },
    bool3('externos', 'Apps externos e webhooks', 'Spam por app instalado na conta da pessoa e flood de webhook.'),
    bool3('distribuido', 'Várias contas com a mesma mensagem', 'Agir liga o modo pânico.'),
    { chave: 'escalada', nome: 'Pontos para cada punição', tipo: 'texto', max: 200, dica: TXT_ESCALADA, validar: validar(ESCALADA) },
    { chave: 'limites', nome: 'Limites finos', tipo: 'texto', max: 300, dica: 'chave=valor; 0 desliga. "fantasma" são segundos; "caps" é %.', validar: validar(LIMITES) },
    { chave: 'canaisIsentos', nome: 'Canais sem anti-spam', tipo: 'canais', canalTipos: [ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum, ChannelType.GuildMedia, ChannelType.GuildVoice, ChannelType.GuildCategory] },
    { chave: 'cargosIsentos', nome: 'Cargos sem anti-spam', tipo: 'cargos', dica: 'A staff já é isenta.' },
  ],
  esquema: `
CREATE TABLE IF NOT EXISTS antispam_golpes (guild TEXT, usuario TEXT, quando INTEGER);
CREATE INDEX IF NOT EXISTS antispam_golpes_i ON antispam_golpes (guild, usuario, quando);
CREATE TABLE IF NOT EXISTS antispam_pontos (guild TEXT, usuario TEXT, pontos INTEGER, motivo TEXT, quando INTEGER);
CREATE INDEX IF NOT EXISTS antispam_pontos_i ON antispam_pontos (guild, usuario, quando);
CREATE TABLE IF NOT EXISTS antispam_correcoes (id INTEGER PRIMARY KEY, guild TEXT, autor TEXT, quando INTEGER, mudancas TEXT, desfeita INTEGER DEFAULT 0);`,
  comandos: [
    {
      dados: new SlashCommandBuilder().setName('antispam').setDescription('Situação e teste do anti-spam')
        .addSubcommand((s) => s.setName('status').setDescription('Mostra as regras ligadas e o que falta'))
        .addSubcommand((s) => s.setName('testar').setDescription('Mostra quais regras pegariam um texto').addStringOption((o) => o.setName('texto').setDescription('Texto para testar').setRequired(true).setMaxLength(2000))),
      permissao: 'staff',
      async executar(i, ctx) { return i.editReply({ embeds: [i.options.getSubcommand() === 'status' ? status(ctx, i.guild) : await testar(ctx, i.guild, i.options.getString('texto'))] }); },
    },
    {
      dados: new SlashCommandBuilder().setName('marcacoes').setDescription('Audita e corrige quem pode marcar todo mundo')
        .addSubcommand((s) => s.setName('auditar').setDescription('Mostra os problemas e corrige com um clique'))
        .addSubcommand((s) => s.setName('desfazer').setDescription('Desfaz a última correção')),
      permissao: 'admin',
      executar(i, ctx) {
        if (i.options.getSubcommand() === 'auditar') return i.editReply(telaAuditoria(ctx, i.guild, 'emx'));
        const c = ultimaCorrecao(ctx, i.guildId);
        if (!c) return i.editReply('Não há correção para desfazer.');
        const itens = JSON.parse(c.mudancas);
        return i.editReply({ embeds: [ctx.embed('Desfazer correção', `Feita por <@${c.autor}> em ${quando(c.quando)}. Vou voltar ${itens.length} mudanças:\n${listar(itens.map((x) => descrever(i.guild, x)))}`, 'aviso')], components: [linha(botao(`as:desf:${c.id}`, 'Desfazer', ButtonStyle.Danger), botao('as:aud:nao', 'Cancelar'))] });
      },
    },
  ],
  async componente(i, ctx) {
    if (!i.memberPermissions?.has(P.Administrator)) return i.reply({ content: 'Só administradores.', flags: 64 });
    const [, acao, a, quais, hash] = i.customId.split(':');
    if (acao === 'aud' && a === 'nao') return i.update({ content: 'Cancelado.', embeds: [], components: [] });
    if (acao === 'aud' && a === 'sel') return i.update(telaAuditoria(ctx, i.guild, i.values.join('')));
    if (acao === 'aud' && a === 'ok') {
      const { itens } = auditar(ctx, i.guild, quais);
      if (marca(itens) !== hash) return i.update(telaAuditoria(ctx, i.guild, quais, '⚠️ Algo mudou desde a prévia. Confira de novo.'));
      await i.update({ content: 'Corrigindo…', embeds: [], components: [] });
      const r = await ctx.comTrava(i.guildId, 'correção de marcações', () => corrigir(ctx, i.guild, itens, i.user.id));
      await ctx.log(i.guild, 'Marcações corrigidas', `Por <@${i.user.id}>:\n${listar(r.feitas.map((x) => descrever(i.guild, x)))}`, 'ok');
      return i.editReply({ content: '', embeds: [ctx.embed('Correção de marcações', [`✅ ${r.feitas.length} mudanças feitas. Para voltar atrás: \`/marcacoes desfazer\`.`, ...(r.erros.length ? [`⚠️ Falharam:\n${listar(r.erros, 10)}`] : [])].join('\n\n'), r.erros.length ? 'aviso' : 'ok')], components: [] });
    }
    if (acao === 'desf') {
      const c = ultimaCorrecao(ctx, i.guildId);
      if (!c || String(c.id) !== a) return i.update({ content: 'Essa correção já foi desfeita ou não é mais a última.', embeds: [], components: [] });
      await i.update({ content: 'Desfazendo…', embeds: [], components: [] });
      const r = await ctx.comTrava(i.guildId, 'desfazer marcações', () => desfazer(ctx, i.guild, c));
      await ctx.log(i.guild, 'Correção de marcações desfeita', `Por <@${i.user.id}>: ${r.n} mudanças.`, 'aviso');
      return i.editReply({ content: `✅ ${r.n} mudanças desfeitas.${r.erros.length ? `\n⚠️ ${r.erros.length} falharam (${cortar([...new Set(r.erros)].join('; '), 500)}). Tente de novo.` : ''}`, embeds: [], components: [] });
    }
  },
  eventos: {
    messageCreate: (ctx, msg) => tratar(ctx, msg),
    async messageUpdate(ctx, antiga, nova) {
      if (!nova.guild && !nova.guildId) return;
      if (nova.partial) nova = await nova.fetch().catch(() => null);
      if (!nova?.guild) return;
      const m = estadoGuild(ctx, nova.guild.id).mencoes.get(nova.id);
      if (m && !nova.mentions?.everyone && !nova.mentions?.users?.size && !nova.mentions?.roles?.size) await pingFantasma(ctx, nova.guild, nova.id, 'editada');
      // O Discord também dispara este evento só para carregar a prévia do link. Resposta de app chega primeiro como "pensando…".
      const externa = Boolean(nova.interactionMetadata);
      if (!externa && (!nova.editedTimestamp || (!antiga.partial && antiga.content === nova.content && antiga.attachments?.size === nova.attachments?.size))) return;
      return tratar(ctx, nova, true);
    },
    messageDelete: (ctx, msg) => { const guild = msg.guild ?? ctx.client.guilds.cache.get(msg.guildId); return guild ? pingFantasma(ctx, guild, msg.id, 'apagada') : undefined; },
    inviteCreate: (ctx, inv) => { if (inv.guild) guardar(estadoGuild(ctx, inv.guild.id).convites, inv.code, inv.guild.id, 1000); },
    // Voltou pelo convite: começa do zero, para um novo golpe ser tratado como reincidência.
    guildMemberAdd: (ctx, m) => { const e = estado(ctx); if (!e.surtos.get(`${m.guild.id}:${m.id}`)?.pendente) e.surtos.delete(`${m.guild.id}:${m.id}`); e.guilds.get(m.guild.id)?.usuarios.delete(m.id); },
    guildDelete: (ctx, g) => { if (g.available !== false) estado(ctx).guilds.delete(g.id); },
  },
  tarefas: [
    { cada: MIN, fn: limparMemoria },
    { cada: 6 * HORA, fn: (ctx) => { ctx.db.run('DELETE FROM antispam_pontos WHERE quando < ?', ctx.agora() - 90 * DIA); ctx.db.run('DELETE FROM antispam_golpes WHERE quando < ?', ctx.agora() - 366 * DIA); } },
  ],
  aoInstalar: 'expulsa conta invadida que posta a mesma coisa em 4 canais (com convite para voltar) e apaga @everyone de quem não é staff. O resto começa só avisando.',
  instalar(guild, ctx) {
    const r = ['Anti-spam ligado. Veja as regras em `/antispam status`.'];
    const falta = faltando(guild);
    if (falta.length) r.push(`Anti-spam: ainda faltam permissões para mim: ${falta.join(', ')}.`);
    const { itens } = auditar(ctx, guild, 'emx');
    if (itens.length) r.push(`Achei ${itens.length} permissões de marcação arriscadas. Revise com \`/marcacoes auditar\`.`);
    return r;
  },
  // O bot publica textos de membros (sugestões, frases do perfil): sem isto, seria um atalho para furar as regras.
  preparar(ctx) {
    ctx.corrigirMarcacoes = async (guild, autor) => { const { itens } = auditar(ctx, guild, 'e'); return itens.length ? (await corrigir(ctx, guild, itens, autor)).feitas.length : 0; };
    ctx.textoBarrado = async (guild, membro, texto) => {
      if (!membro || ctx.ehStaff(membro)) return null; const cfg = ctx.cfg(guild.id, NOME); if (cfg.cargosIsentos.some((id) => membro.roles.cache.has(id))) return null;
      if (temEveryone(texto)) return 'marca todo mundo'; return (await analisarTexto(ctx, guild, texto, cfg)).find((v) => v.modo === 'agir' || v.regra === 'linksGolpe')?.motivo ?? null;
    };
  },
  _teste: { conhecido: (l) => COMUNS.has(l.reg) || DISCORD.has(l.reg) || STEAM.has(l.reg) || INOCENTES.has(l.reg) || GIFS.has(l.reg), textoDe, anexosDe, apagar, tratar, estado, estadoGuild, limparMemoria, acharLinks, linkGolpe, avaliarHost, acharConvites, palavraProibida, assinarTexto, parecidas, estilo, temEveryone, lerOpcoes, ESCALADA, LIMITES, auditar, corrigir, desfazer, ultimaCorrecao, marca, textoGolpe },
};
