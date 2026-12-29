// Ranking em imagem: pódio com foto para os três primeiros e lista com barra para os outros.
const { FONTES } = require('./grafico');
const { lerPng, amostra, caber, nomeLegivel } = require('./cartao');
const { _: D, TEMAS, CENAS, iconeArte, legivel } = require('./perfil-imagem');

const L = 900; const BRANCO = [255, 255, 255]; const SUAVE = [206, 209, 220]; const PRETO = [8, 8, 14];
const MEDALHA = [[255, 204, 64], [206, 214, 226], [222, 146, 88]]; const ALTO_PODIO = 326; const ALTO_LINHA = 70;

function foto(q, png, nome, cx, cy, r, anel, grosso) {
  q.bola(cx, cy, r + grosso, anel); q.bola(cx, cy, r + 2, PRETO); q.bola(cx, cy, r, [58, 60, 74]);
  let im = null; try { im = png && lerPng(png); } catch { /* vai a inicial */ }
  if (im) { const e = Math.min(im.l, im.a) / (2 * r); const [mx, my] = [(im.l - 2 * r * e) / 2, (im.a - 2 * r * e) / 2]; for (let y = -r - 1; y <= r; y++) for (let x = -r - 1; x <= r; x++) { const b = r + 0.5 - Math.hypot(x + 0.5, y + 0.5); if (b <= 0) continue; const c = amostra(im, mx + Math.max(0, (x + r) * e), my + Math.max(0, (y + r) * e), e); q.ponto(cx + x, cy + y, c, c[3] * Math.min(1, b)); } } else { const f = r > 40 ? 'menor' : 'g'; q.texto(([...nome][0] ?? '?').toUpperCase(), cx, cy - FONTES[f].h / 2, { fonte: f, cor: BRANCO, alinhar: 0.5 }); }
}
function podio(q, itens, y, cor) {
  const lugares = [[450, 118, 76], [168, 146, 58], [732, 146, 58]];
  itens.slice(0, 3).forEach((p, k) => {
    const [cx, dy, r] = lugares[k]; const cy = y + dy; const m = MEDALHA[k]; const base = cy + r;
    D.caixa(q, cx - 128, cy - 8, 256, y + ALTO_PODIO - 20 - cy + 8, 26, p.eu ? cor : BRANCO, p.eu ? 0.22 : 0.09); foto(q, p.foto, p.nome, cx, cy, r, m, 7);
    if (k === 0) D.figura(q, iconeArte('coroa'), cx, cy - r - 20, 78);
    q.bola(cx, base + 3, 21, PRETO); q.bola(cx, base + 3, 18, m); q.texto(String(k + 1), cx, base + 3 - FONTES.t.h / 2 - 1, { cor: [30, 24, 20], alinhar: 0.5 });
    q.texto(caber(q, p.nome, 't', 236), cx, base + 28, { cor: BRANCO, alinhar: 0.5 }); q.texto(caber(q, p.valor, 'g', 240), cx, base + 60, { fonte: 'g', cor: m, alinhar: 0.5 });
  });
}
function lista(q, itens, y, cor, maior, semMedalha) {
  itens.forEach((p, k) => {
    const y0 = y + k * ALTO_LINHA; const lg = L - 104; D.caixa(q, 52, y0, lg, ALTO_LINHA - 10, 18, BRANCO, 0.08); const f = maior > 0 ? Math.min(1, p.v / maior) : 0; if (f > 0) D.caixa(q, 52, y0, Math.max(60, lg * f), ALTO_LINHA - 10, 18, cor, p.eu ? 0.42 : 0.2);
    const cy = y0 + (ALTO_LINHA - 10) / 2; q.texto(String(p.pos), 92, cy - FONTES.g.h / 2, { fonte: 'g', cor: semMedalha ? cor : p.pos <= 3 ? MEDALHA[p.pos - 1] : SUAVE, alinhar: 0.5 }); foto(q, p.foto, p.nome, 154, cy, 23, p.eu ? cor : [120, 124, 140], 3);
    const val = p.valor; q.texto(val, L - 74, cy - FONTES.g.h / 2, { fonte: 'g', cor: BRANCO, alinhar: 1 }); q.texto(caber(q, p.nome, 't', L - 74 - q.largura(val, 'g') - 24 - 194), 194, cy - FONTES.t.h / 2, { cor: BRANCO });
  });
}
/**
 * d: { titulo, sub, cena, tema, mascote: bool, partes: [{ titulo, icone, podio: bool, itens: [{ pos, nome, usuario, valor, v, foto: Buffer|null, eu }], maior }] }
 */
function desenharRanking(d) {
  nomeLegivel('a', 'a'); const t = Object.hasOwn(TEMAS, d.tema ?? '') ? TEMAS[d.tema] : TEMAS.noite; const cor = d.cor ?? [255, 204, 92]; const topo = d.mascote ? 176 : 0;
  const partes = d.partes.map((p) => { const itens = p.itens.map((x) => ({ ...x, nome: nomeLegivel(x.nome, x.usuario) })); const cima = p.podio ? itens.slice(0, 3) : []; return { ...p, cima, baixo: itens.slice(cima.length), alto: 58 + (cima.length ? ALTO_PODIO : 0) + (itens.length - cima.length) * ALTO_LINHA + (itens.length ? 0 : 56) }; });
  const H = topo + 156 + partes.reduce((s, p) => s + p.alto + 14, 0) + 34; const q = new D.Tela(L, H);
  if (d.cena !== 'nenhuma' && Object.hasOwn(CENAS, d.cena ?? '')) D.comCache(`r:${d.cena}:${H}`, () => D.cobrirRapido(lerPng(D.lerArte(`cena-${d.cena}`)), L, H)).copy(q.p); else D.fundoDe(`ranking:${d.tema}`, t, L, H).copy(q.p);
  q.oy = topo; D.caixa(q, 24, 24, L - 48, H - topo - 48, 32, PRETO, 0.78); if (d.mascote) D.mascote(q, 'espiando', L / 2, -152, 204);
  const cx = L / 2; q.texto(caber(q, legivel(d.titulo), 'menor', L - 120), cx, 48, { fonte: 'menor', cor: BRANCO, alinhar: 0.5 }); q.texto(caber(q, legivel(d.sub), 't', L - 110), cx, 108, { cor: SUAVE, alinhar: 0.5 });
  let y = 156;
  for (const p of partes) {
    const lt = q.largura(p.titulo, 'g'); const x0 = cx - (lt + 50) / 2; if (p.icone) D.figura(q, iconeArte(p.icone), x0 + 18, y + 22, 40); q.texto(p.titulo, x0 + 50, y + 2, { fonte: 'g', cor }); let y1 = y + 58;
    if (!p.itens.length) q.texto('Ninguém ainda. Que tal ser o primeiro?', cx, y1, { cor: SUAVE, alinhar: 0.5 }); if (p.cima.length) { podio(q, p.cima, y1, cor); y1 += ALTO_PODIO; } lista(q, p.baixo, y1, cor, p.maior, p.semMedalha); y += p.alto + 14;
  }
  return q.png();
}
module.exports = { desenharRanking };
