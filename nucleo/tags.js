// Encurtador de tags. Lógica do dono do bot: listar todas as combinações, da mais parecida à mais diferente.
// tags-dados.json traz os símbolos (EX exatos, LK parecidos, EM emojis, DF quase ilegíveis) e "parecido": quanto cada desenho lembra as letras (0 a 100).
const D = require('./tags-dados.json');
const { performance } = require('node:perf_hooks');

const ler = (l, t) => l.map((x) => { const i = x.indexOf('='); return { c: x.slice(0, i), l: x.slice(i + 1), t }; });
const TODOS = [...ler(D.EX, 0), ...ler(D.LK, 1), ...ler(D.EM, 2), ...ler(D.DF, 3)];
const SIMBOLOS = new Set(TODOS.map((e) => e.c));
const PADRAO = { ci: true, lk: true, rp: true, cut: true, fit: false, em: false, df: false, lim: 4 };
const MAX = 2000; const LETRAS_MAX = 24;

const usaveis = (o) => TODOS.filter((e) => !o.bloq?.has(e.c) && (e.t !== 1 || o.lk) && (e.t !== 2 || o.em) && (e.t !== 3 || o.df));
const baixo = (s) => s.toLowerCase();
function resolver(palavra, o, uso, max) {
  const ch = [...palavra]; const n = ch.length; const melhor = Array.from({ length: n + 1 }, () => []); melhor[n] = [{ len: 0, pen: 0, rep: 0, s: '', de: null }];
  for (let i = n - 1; i >= 0; i--) {
    const cand = []; const add = (k, c, src, pen, rep = 0) => { for (const r of melhor[i + k]) cand.push({ len: r.len + 1, pen: r.pen + pen, rep: r.rep + rep, s: c + r.s, c, src, de: r }); };
    add(1, ch[i], ch[i], 0);
    for (const e of uso) {
      if (i + e.l.length > n) continue; const src = ch.slice(i, i + e.l.length).join('');
      if (src === e.l) add(e.l.length, e.c, src, e.t * 3); else if (o.ci && baixo(src) === baixo(e.l)) add(e.l.length, e.c, src, e.t * 3 + 1);
    }
    // Símbolo de letra repetida (ⅱ, ꜳ) no lugar de uma letra só.
    const igual = (x) => baixo(x ?? '') === baixo(ch[i]);
    if (o.rp && !igual(ch[i - 1]) && !igual(ch[i + 1])) for (const e of uso) if ([...e.l].every((x) => (o.ci ? igual(x) : x === ch[i]))) add(1, e.c, ch[i], e.t * 3 + (e.l[0] === ch[i] ? 0 : 1), 1);
    cand.sort((a, b) => a.len - b.len || a.rep - b.rep || a.pen - b.pen); const vistos = new Set(); const l = [];
    for (const r of cand) { if (vistos.has(r.s)) continue; vistos.add(r.s); l.push(r); if (l.length >= max) break; }
    melhor[i] = l;
  }
  return melhor[0];
}
const partes = (r) => { const l = []; for (let x = r; x.de; x = x.de) l.push({ c: x.c, src: x.src }); return l; };
// Fora do plano básico (🙲, 🜇) o símbolo falta em muitos celulares e pode contar como 2. Maiúscula no lugar de minúscula também perde um pouco.
const LETRAS_DE = new Map(); for (const e of TODOS) { if (!LETRAS_DE.has(e.c)) LETRAS_DE.set(e.c, new Set()); LETRAS_DE.get(e.c).add(e.l); }
const raro = (c) => c.length > 1;
const parecido = (c, src) => (c === src ? 100 : Math.max(0, (D.parecido[c]?.[src] ?? 40) - (raro(c) ? 15 : 0) - (LETRAS_DE.get(c)?.has(src) ? 0 : 6)));
function nota(r) { let n = 0; let g = 0; for (const p of partes(r)) { const k = p.src.length; n += k; g += k * parecido(p.c, p.src); } return Math.max(0, Math.round(g / n) - 15 * r.rep); }
// Menor tamanho possível, sem montar as combinações: evita testar palavras que não têm como caber.
function menor(ch, o, uso) {
  const n = ch.length; const m = new Array(n + 1).fill(0);
  for (let i = n - 1; i >= 0; i--) { m[i] = m[i + 1] + 1; for (const e of uso) { const k = e.l.length; if (i + k <= n && m[i + k] + 1 < m[i]) { const s = ch.slice(i, i + k).join(''); if (s === e.l || (o.ci && baixo(s) === baixo(e.l))) m[i] = m[i + k] + 1; } } }
  return m[0];
}
// [de, para, perda]: trocas por som ou por aparência.
const TROCAS = [['rn', 'm', 10], ['vv', 'w', 8], ['cl', 'd', 18], ['ss', 's', 8], ['rr', 'r', 10], ['ll', 'l', 8], ['nn', 'n', 8], ['tt', 't', 8], ['ee', 'e', 10], ['oo', 'o', 10], ['qu', 'k', 15], ['ck', 'k', 10], ['ch', 'x', 12], ['ph', 'f', 10], ['sc', 'c', 14], ['lh', 'l', 20], ['nh', 'ñ', 14]];
function* edicoes(w) {
  const ch = [...w];
  for (let i = 1; i < ch.length; i++) { const l = baixo(ch[i]); const custo = l === baixo(ch[i - 1]) ? 10 : /[aeiouáàâãéêíóôõú]/.test(l) ? 22 : l === 'h' ? 18 : 32; yield [ch.filter((_, k) => k !== i).join(''), custo + (i === ch.length - 1 ? 6 : 0), `sem ${ch[i]}`]; }
  for (const [a, b, c] of TROCAS) { const i = baixo(w).indexOf(a); if (i >= 0) yield [w.slice(0, i) + b + w.slice(i + a.length), c, `${a} vira ${b}`]; }
}
// Só quando a palavra inteira não cabe: usa o mínimo de mudanças. Para no prazo, porque o bot atende todos no mesmo processo.
function aproximar(palavra, o, uso, prazo) {
  let nivel = [[palavra, 0, []]]; const vistos = new Set([palavra]); const achados = new Map(); const op = { ...o, rp: false };
  for (let d = 0; d < 3 && !achados.size; d++) {
    const prox = [];
    for (const [w, custo, notas] of nivel) for (const [v, c, n] of edicoes(w)) {
      if (vistos.has(v)) continue; vistos.add(v); if (performance.now() > prazo) return achados;
      const item = [v, custo + c, [...notas, n]]; prox.push(item); if (menor([...v], op, uso) > o.lim) continue;
      for (const r of resolver(v, op, uso, 6)) { if (r.len > o.lim) continue; const sc = Math.round((nota(r) * 100) / (100 + item[1])); if (!(achados.get(r.s)?.sc >= sc)) achados.set(r.s, { ...r, sc, notas: item[2] }); }
    }
    nivel = prox;
  }
  return achados;
}
// Nome longo demais para poucas mudanças: o maior começo que cabe e a versão com menos vogais.
function encurtar(palavra, o, uso) {
  const ch = [...palavra]; const op = { ...o, rp: false }; const saida = [];
  const tentar = (v, nota1) => { if (menor([...v], op, uso) > o.lim) return false; for (const r of resolver(v, op, uso, 6)) if (r.len <= o.lim) saida.push({ ...r, sc: Math.round(nota(r) * Math.max(0.3, [...v].length / ch.length)), notas: [nota1] }); return true; };
  if (ch.length > o.lim) { const v = ch.slice(0, o.lim).join(''); saida.push({ s: v, len: o.lim, pen: 0, rep: 0, sc: Math.round((100 * o.lim) / ch.length), notas: [`só o começo: ${v}`], de: null }); } // sem símbolo nenhum
  for (let k = ch.length - 1; k > 1; k--) { const v = ch.slice(0, k).join(''); if (tentar(v, `só o começo: ${v}`)) break; }
  let l = [...ch]; for (let i = l.length - 1; i > 0; i--) if (/[aeiouáàâãéêíóôõú]/i.test(l[i])) { l = l.filter((_, k) => k !== i); if (tentar(l.join(''), `sem algumas vogais: ${l.join('')}`)) break; }
  return saida;
}
const cache = new Map();
/** { lista:[{ s, len, sc, trocas:[{c,src}], notas? }], total, cabem, cheio } . Primeiro as que cabem; em cada grupo, da mais parecida à mais diferente. */
function buscar(bruto, opcoes = {}) {
  const o = { ...PADRAO, ...opcoes }; const palavra = [...bruto.normalize('NFC').replace(/\s/g, '')].slice(0, LETRAS_MAX).join('');
  const k = JSON.stringify([palavra, o.ci, o.lk, o.rp, o.cut, o.fit, o.em, o.df, o.lim, [...(o.bloq ?? [])].sort()]); if (cache.has(k)) return cache.get(k);
  const uso = usaveis(o); const achadas = palavra ? resolver(palavra, o, uso, MAX) : []; const cheio = achadas.length >= MAX; const lista = achadas.map((r) => ({ ...r, sc: nota(r) }));
  // Também tenta encurtar quando a palavra só coube à força, com símbolos que mal lembram as letras.
  const melhorQueCabe = lista.reduce((m, r) => (r.len <= o.lim ? Math.max(m, r.sc) : m), -1);
  if (o.cut && palavra && melhorQueCabe < 60) {
    let extra = [...palavra].length <= 14 ? [...aproximar(palavra, o, uso, performance.now() + 250).values()].sort((a, b) => b.sc - a.sc).slice(0, 60) : [];
    if (!extra.length || melhorQueCabe >= 0 || Math.max(...extra.map((r) => r.sc)) < 60) extra = [...extra, ...encurtar(palavra, o, uso)]; const ja = new Set(lista.map((r) => r.s)); for (const r of extra) if (!ja.has(r.s) && r.sc > melhorQueCabe) { ja.add(r.s); lista.push(r); }
  }
  const fora = (r) => (r.len > o.lim ? r.len : 0); lista.sort((a, b) => fora(a) - fora(b) || b.sc - a.sc || a.rep - b.rep || a.pen - b.pen);
  const final = (o.fit ? lista.filter((r) => r.len <= o.lim) : lista).map((r) => ({ s: r.s, len: r.len, sc: r.sc, notas: r.notas, trocas: (r.de ? partes(r) : []).filter((p) => p.c !== p.src) }));
  const res = { palavra, lista: final, total: lista.length, cabem: lista.filter((r) => r.len <= o.lim).length, cheio }; cache.set(k, res); if (cache.size > 30) cache.delete(cache.keys().next().value);
  return res;
}
module.exports = { raro, buscar, TODOS, SIMBOLOS, PADRAO, LETRAS_MAX };
