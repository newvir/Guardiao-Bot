// Desenha uma resposta de texto (título, descrição, campos e gráficos) como painel. Quem prepara os textos é em-imagem.js.
const { FONTES, curto, escala } = require('./grafico');
const { lerPng, amostra, caber, nomeLegivel } = require('./cartao');
const { _: D, TEMAS, CENAS, iconeArte, legivel } = require('./perfil-imagem');
const { emojiPng } = require('./emojis');

const L = 900; const MARGEM = 52; const UTIL = L - 2 * MARGEM; const VAO = 16; const LINHA = 40; const MAX_ALTO = 2600;
const BRANCO = [255, 255, 255]; const SUAVE = [206, 209, 220]; const FRACO = [160, 164, 180]; const PRETO = [8, 8, 14];
const CORES = { mensagens: [92, 164, 255], voz: [74, 214, 160], pessoas: [255, 186, 74] };
const RE_EMOJI = /\p{RGI_Emoji}/gv;

/** "a **b** 🥇" -> [{ t, forte } | { emoji }] por palavra, já sem o que a fonte não desenha. */
function palavras(linha) {
  const r = []; let solto = true; linha.split('**').forEach((parte, k) => {
    // cola: palavra grudada na anterior, como a vírgula depois de um negrito
    let ult = 0; const texto = (s) => { if (!s) return; const cola = !solto && !/^\s/.test(s); legivel(s).split(' ').filter(Boolean).forEach((w, n) => r.push({ t: w, forte: k % 2 === 1, cola: cola && n === 0 })); solto = /\s$/.test(s); };
    for (const m of parte.matchAll(RE_EMOJI)) { texto(parte.slice(ult, m.index)); const b = emojiPng(m[0]); if (b) r.push({ emoji: b }); solto = true; ult = m.index + m[0].length; } texto(parte.slice(ult));
  }); return r;
}
const larguraDe = (q, p) => (p.emoji ? 34 : q.largura(p.t, 't'));
function quebrar(q, ps, max, limite = 30) {
  const ls = [[]]; let x = 0; const esp = q.largura(' ', 't') || 8;
  for (const p of ps) { const l = larguraDe(q, p); if (p.cola && x) x -= esp; if (x && x + l > max) { ls.push([]); x = 0; } ls.at(-1).push(l > max ? { ...p, t: caber(q, p.t, 't', max) } : p); x += Math.min(l, max) + esp; }
  return ls.slice(0, limite);
}
function escrever(q, ps, x, y, { centro = false, largura = 0, cor = SUAVE } = {}) {
  const esp = q.largura(' ', 't') || 8; const total = ps.reduce((s, p) => s + larguraDe(q, p) + esp, -esp); let px = centro ? x + (largura - total) / 2 : x;
  for (const [k, p] of ps.entries()) { if (p.cola && k) px -= esp; if (p.emoji) D.figura(q, p.emoji, px + 16, y + FONTES.t.h / 2 + 1, 30); else q.texto(p.t, px, y, { cor: p.forte ? BRANCO : cor }); px += larguraDe(q, p) + esp; }
}
// "Hoje: **12**" vira nome à esquerda e valor à direita. O resto é texto corrido.
function medirLinhas(q, linhas, max, curta = false) {
  const r = []; let faltou = false; for (const bruta of linhas) {
    const pequena = bruta.startsWith('-# '); const linha = pequena ? bruta.slice(3) : bruta; const m = /^([^*:]{2,40}): \*\*([^*]+)\*\*$/.exec(linha) ?? /^(.+) · \*\*([^*]+)\*\*$/.exec(linha) ?? (/^(\p{RGI_Emoji}|\*\*\d+\.)/v.test(linha) ? /^(.+?) · ([^·*]+)$/.exec(linha) : null) ?? /^([^*:·]{2,30}): ([^·]{1,24})$/.exec(linha);
    if (m && !pequena) { const a = palavras(m[1]); const b = palavras(`**${m[2]}**`); const esp = q.largura(' ', 't') || 8; const mede = (ps) => ps.reduce((s, p) => s + larguraDe(q, p) + esp, -esp); const lb = mede(b); if (a.length && b.length) {
      if (mede(a) + lb + 16 > max) { faltou = true; const u = a.at(-1); const sobra = max - lb - 16 - (mede(a) - larguraDe(q, u)); if (curta && u.t && sobra >= 40) u.t = caber(q, u.t, 't', sobra); }
      if (mede(a) + lb + 16 <= max) { r.push({ a, b, lb }); continue; } } }
    for (const l of quebrar(q, palavras(linha), max)) if (l.length) r.push({ t: l, pequena });
  }
  // Não coube lado a lado: tira o ano e a palavra que o título do quadro já diz, no quadro todo para ficar igual.
  if (faltou && !curta) return medirLinhas(q, linhas.map((l) => l.replace(/(\d\d\/\d\d)\/\d{4}/, '$1').replace(/ mensage(m|ns)(\*\*)?$/, '$2')), max, true); return r;
}
const emHoras = (n) => { const m = Math.round(n * 60); return m < 60 ? `${m} min` : `${curto(Math.floor(m / 60))} h${m % 60 && m < 6000 ? ` ${m % 60} min` : ''}`; };
function grafico(q, g, x, y, l, a) {
  const cor = CORES[g.cor] ?? CORES.pessoas; const v = g.valores.map((n) => (Number.isFinite(n) ? Math.max(0, n) : null)); const com = v.filter((n) => n != null); const max = Math.max(0, ...com); const voz = g.cor === 'voz';
  // O título já diz "horas": na escala vai só o número.
  let { passo: degrau, topo: teto } = escala(max); let piso = 0; const min = com.length ? Math.min(...com) : 0; const faixa = max - min;
  if (g.linha && min > 0 && faixa < max / 3) { degrau = escala(Math.max(faixa, 3)).passo; piso = Math.max(0, Math.floor(min / degrau) * degrau); teto = Math.max(piso + degrau, Math.ceil(max / degrau) * degrau); }
  const marcas = []; for (let n = piso; n <= teto + degrau / 1e6; n += degrau) marcas.push(n); const eixo = Math.max(...marcas.map((n) => q.largura(curto(n), 't'))) + 14; const x0 = x + eixo; const util = l - eixo;
  const base = y + a - 46; const topo = y + 94; const passo = util / Math.max(1, v.length); const px = (k) => x0 + (k + 0.5) * passo; const py = (n) => base - ((n - piso) / (teto - piso)) * (base - topo); const mostra = voz ? emHoras : curto;
  const total = com.reduce((s, n) => s + n, 0); const lado = max > 0 && !g.linha ? `total ${mostra(total)}${/por dia/.test(g.titulo) && com.length > 1 ? ` · média ${mostra(voz ? total / com.length : Math.round(total / com.length))}` : ''}` : '';
  q.texto(caber(q, legivel(g.titulo), 't', l - q.largura(lado, 't') - 20), x, y + 8, { cor: SUAVE }); if (lado) q.texto(lado, x + l, y + 8, { cor, alinhar: 1 });
  for (const n of marcas) { q.ret(x0, py(n), util, 1, BRANCO, 0.14); q.texto(curto(n), x0 - 12, py(n) - 17, { cor: FRACO, alinhar: 1 }); }
  if (!(max > 0)) q.texto('Sem dados neste período', x0 + util / 2, (topo + base) / 2 - 16, { cor: FRACO, alinhar: 0.5 });
  else if (g.linha) { let ant = null; v.forEach((n, k) => { if (n == null) return; if (ant != null) q.traco(px(ant), py(v[ant]), px(k), py(n), cor, 4); ant = k; }); if (v.length <= 40) v.forEach((n, k) => { if (n != null) q.bola(px(k), py(n), 5, BRANCO); }); }
  else v.forEach((n, k) => { if (!(n > 0)) return; const h = Math.max(4, base - py(n)); const lg = Math.max(2, Math.min(46, passo * 0.72)); D.caixa(q, px(k) - lg / 2, base - h, lg, h, Math.min(8, lg / 2, h / 2), cor, n === max ? 1 : 0.62); });
  // Número em cima: em todas, se couber. Senão nas mais altas de cada trecho, para o número nunca parecer da barra vizinha.
  const ocupado = []; const cabe = (k) => { const t = curto(v[k]); const lt = q.largura(t, 't'); const c = Math.min(Math.max(px(k), x0 + lt / 2), x + l - lt / 2); const [e, d] = [c - lt / 2 - 6, c + lt / 2 + 6]; const perto = v.filter((n, m) => n != null && Math.abs(px(m) - c) < lt / 2 + passo * 0.36); if (ocupado.some(([p, u]) => e < u && d > p) || Math.max(...perto) > v[k]) return; ocupado.push([e, d]); q.texto(t, c, py(v[k]) - 36, { cor: v[k] === max ? BRANCO : SUAVE, alinhar: 0.5 }); };
  if (max > 0) for (const k of v.map((n, m) => m).sort((p, u) => v[u] - v[p])) if (v[k] > 0) cabe(k);
  const rot = (g.rotulos ?? []).map((t) => legivel(t)); const maior = Math.max(1, ...rot.map((t) => q.largura(t, 't'))); const cada = Math.max(1, Math.ceil((maior + 22) / passo)); rot.forEach((t, k) => { if (k % cada === 0) q.texto(t, Math.min(Math.max(px(k), x0 + q.largura(t, 't') / 2), x + l - q.largura(t, 't') / 2), base + 8, { cor: FRACO, alinhar: 0.5 }); });
}
/** d: { titulo, linhas: [string], foto: Buffer|null, icone, campos: [{ nome, linhas, meia }], graficos: [{ titulo, valores, rotulos, linha, cor }], cena } */
function desenharPainel(d) {
  nomeLegivel('a', 'a'); const med = new D.Tela(1, 1); const cor = [255, 204, 92]; const comFoto = Boolean(d.foto); const tx = comFoto ? 216 : MARGEM; const lt = L - tx - MARGEM;
  const [ini, ...fim] = d.titulo.split(' · '); const resto = fim.join(' · '); const titulo = palavras(ini).filter((p) => p.t).map((p) => p.t).join(' ') || 'Guardião'; const cab = medirLinhas(med, resto ? [`**${resto}**`, ...d.linhas] : d.linhas, lt); const altoCab = Math.max(comFoto ? 190 : 0, 78 + cab.length * LINHA + 14);
  // Campos lado a lado formam pares da mesma altura.
  const campos = d.campos.map((c) => { const l = c.meia ? (UTIL - VAO) / 2 : UTIL; const linhas = medirLinhas(med, c.linhas, l - 44); return { ...c, l, linhas, a: (c.nome ? 50 : 14) + linhas.length * LINHA + 18 }; }).filter((c) => c.linhas.length);
  const filas = []; for (const c of campos) { const u = filas.at(-1); if (c.meia && u?.length === 1 && u[0].meia) u.push(c); else filas.push([c]); } for (const f of filas) if (f.length === 1 && f[0].meia) { f[0].l = UTIL; }
  const altoFilas = filas.reduce((s, f) => s + Math.max(...f.map((c) => c.a)) + VAO, 0); const ga = 330; const H = Math.ceil(24 + 24 + altoCab + altoFilas + d.graficos.length * (ga + VAO) + 34); if (H > MAX_ALTO) throw new Error('é coisa demais para uma imagem');
  const q = new D.Tela(L, H); if (d.cena !== 'nenhuma' && Object.hasOwn(CENAS, d.cena ?? '')) D.cobrirRapido(lerPng(D.lerArte(`cena-${d.cena}`)), L, H).copy(q.p); else D.fundoDe('painel:noite', TEMAS.noite, L, H).copy(q.p);
  D.caixa(q, 24, 24, L - 48, H - 48, 32, PRETO, 0.8);
  if (comFoto) { let im = null; try { im = lerPng(d.foto); } catch { /* sem foto */ } const [cx, cy, r] = [128, 128, 70]; q.bola(cx, cy, r + 6, cor); q.bola(cx, cy, r, [58, 60, 74]); if (im) { const e = Math.min(im.l, im.a) / (2 * r); for (let y = -r - 1; y <= r; y++) for (let x = -r - 1; x <= r; x++) { const b = r + 0.5 - Math.hypot(x + 0.5, y + 0.5); if (b <= 0) continue; const c = amostra(im, Math.max(0, (x + r) * e), Math.max(0, (y + r) * e), e); q.ponto(cx + x, cy + y, c, c[3] * Math.min(1, b)); } } else q.texto(([...titulo][0] ?? '?').toUpperCase(), cx, cy - FONTES.menor.h / 2, { fonte: 'menor', cor: BRANCO, alinhar: 0.5 }); }
  let x0 = tx; if (d.icone && !comFoto) { const b = iconeArte(d.icone); if (b) { D.figura(q, b, tx + 28, 80, 56); x0 += 70; } } q.texto(caber(q, titulo, 'menor', L - x0 - MARGEM), x0, 48, { fonte: 'menor', cor: BRANCO });
  cab.forEach((l, k) => { const yl = 114 + k * LINHA; if (l.a) { escrever(q, l.a, tx, yl); escrever(q, l.b, L - MARGEM - l.lb, yl); } else escrever(q, l.t, tx, yl, { cor: l.pequena ? FRACO : SUAVE }); }); let y = 48 + altoCab;
  for (const f of filas) {
    const a = Math.max(...f.map((c) => c.a)); let x = MARGEM;
    for (const c of f) { D.caixa(q, x, y, c.l, a, 20, BRANCO, 0.08); let ly = y + 14; if (c.nome) { q.texto(caber(q, legivel(c.nome), 't', c.l - 44), x + 22, y + 12, { cor }); ly = y + 50; } for (const l of c.linhas) { if (l.a) { escrever(q, l.a, x + 22, ly); escrever(q, l.b, x + c.l - 22 - l.lb, ly); } else escrever(q, l.t, x + 22, ly, { cor: l.pequena ? FRACO : SUAVE }); ly += LINHA; } x += c.l + VAO; }
    y += a + VAO;
  }
  for (const g of d.graficos) { D.caixa(q, MARGEM, y, UTIL, ga, 20, BRANCO, 0.08); grafico(q, g, MARGEM + 22, y, UTIL - 44, ga); y += ga + VAO; }
  return q.png();
}
module.exports = { desenharPainel };
