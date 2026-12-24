// Gráficos em PNG sem dependências: um quadro de pixels, letras prontas (Inter, licença OFL) e o zlib do Node.
const zlib = require('node:zlib');
const FONTES = require('./grafico-fonte.json');
for (const f of Object.values(FONTES)) f.dados = zlib.inflateSync(Buffer.from(f.dados, 'base64'));

const FUNDO = [0x1e, 0x1f, 0x22]; const GRADE = [0x35, 0x36, 0x3b]; const CLARO = [0xf2, 0xf3, 0xf5]; const SUAVE = [0xb5, 0xba, 0xc1];
const CORES = { mensagens: [0x39, 0x87, 0xe5], voz: [0x19, 0x9e, 0x70], pessoas: [0xc9, 0x85, 0x00] };

class Quadro {
  constructor(l, a) { this.l = l; this.a = a; this.p = Buffer.alloc(l * a * 3); for (let i = 0; i < this.p.length; i += 3) { this.p[i] = FUNDO[0]; this.p[i + 1] = FUNDO[1]; this.p[i + 2] = FUNDO[2]; } }
  ponto(x, y, c, alfa = 1) { if (x < 0 || y < 0 || x >= this.l || y >= this.a || alfa <= 0) return; const i = (y * this.l + x) * 3; const f = Math.min(1, alfa); for (let k = 0; k < 3; k++) this.p[i + k] = Math.round(this.p[i + k] * (1 - f) + c[k] * f); }
  ret(x, y, l, a, c, alfa = 1) { for (let j = Math.round(y); j < Math.round(y + a); j++) for (let i = Math.round(x); i < Math.round(x + l); i++) this.ponto(i, j, c, alfa); }
  // Barra com o topo arredondado e a base reta.
  barra(x, y, l, a, c) {
    const x0 = Math.round(x); const y0 = Math.round(y); const L = Math.max(2, Math.round(l)); const A = Math.max(2, Math.round(a)); const r = Math.min(4, L / 2, A);
    for (let j = 0; j < A; j++) for (let i = 0; i < L; i++) {
      const dx = Math.max(r - i - 0.5, i + 0.5 - (L - r), 0); const dy = Math.max(r - j - 0.5, 0);
      this.ponto(x0 + i, y0 + j, c, dx && dy ? r + 0.5 - Math.hypot(dx, dy) : 1);
    }
  }
  traco(x1, y1, x2, y2, c, grossura = 3) {
    const g = grossura / 2; const d2 = (x2 - x1) ** 2 + (y2 - y1) ** 2 || 1;
    for (let y = Math.floor(Math.min(y1, y2) - g - 1); y <= Math.max(y1, y2) + g + 1; y++) for (let x = Math.floor(Math.min(x1, x2) - g - 1); x <= Math.max(x1, x2) + g + 1; x++) {
      const t = Math.max(0, Math.min(1, ((x - x1) * (x2 - x1) + (y - y1) * (y2 - y1)) / d2)); this.ponto(x, y, c, g + 0.5 - Math.hypot(x - x1 - t * (x2 - x1), y - y1 - t * (y2 - y1)));
    }
  }
  bola(x, y, r, c) { for (let j = Math.floor(y - r - 1); j <= y + r + 1; j++) for (let i = Math.floor(x - r - 1); i <= x + r + 1; i++) this.ponto(i, j, c, r + 0.5 - Math.hypot(i - x, j - y)); }
  largura(t, f = 't') { return [...t].reduce((s, c) => s + (FONTES[f].letras[c] ?? FONTES[f].letras['?'])[2], 0); }
  // alinhar: 0 começa em x, 0.5 centraliza, 1 termina em x. y é o topo da linha.
  texto(t, x, y, { fonte = 't', cor = SUAVE, alinhar = 0 } = {}) {
    const f = FONTES[fonte]; let px = x - this.largura(t, fonte) * alinhar;
    for (const ch of t) { const [o, l, av] = f.letras[ch] ?? f.letras['?']; const x0 = Math.round(px); for (let j = 0; j < f.h; j++) for (let i = 0; i < l; i++) this.ponto(x0 + i, Math.round(y) + j, cor, f.dados[o + j * l + i] / 255); px += av; }
  }
  png() {
    const bruto = Buffer.alloc((this.l * 3 + 1) * this.a); for (let y = 0; y < this.a; y++) this.p.copy(bruto, y * (this.l * 3 + 1) + 1, y * this.l * 3, (y + 1) * this.l * 3);
    const bloco = (tipo, d) => { const b = Buffer.alloc(d.length + 12); b.writeUInt32BE(d.length); b.write(tipo, 4, 'latin1'); d.copy(b, 8); b.writeUInt32BE(zlib.crc32(b.subarray(4, d.length + 8)), d.length + 8); return b; };
    const h = Buffer.alloc(13); h.writeUInt32BE(this.l); h.writeUInt32BE(this.a, 4); h[8] = 8; h[9] = 2;
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloco('IHDR', h), bloco('IDAT', zlib.deflateSync(bruto, { level: 6 })), bloco('IEND', Buffer.alloc(0))]);
  }
}

// Passo "redondo" para a grade: 1, 2, 5, 10, 20…
function escala(max) { if (!(max > 0)) return { passo: 1, topo: 1 }; const e = 10 ** Math.floor(Math.log10(max / 3)); const passo = [1, 2, 5, 10].map((k) => k * e).find((p) => max / p <= 4); return { passo, topo: Math.ceil(max / passo - 1e-9) * passo }; }
const curto = (n) => (n >= 1e6 ? `${(n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi` : n >= 1e4 ? `${(n / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : n.toLocaleString('pt-BR', { maximumFractionDigits: n < 10 ? 1 : 0 }));

/** paineis: [{ titulo, valores: number[] (null = sem dado), cor: 'mensagens'|'voz'|'pessoas', linha?: bool, inteiro?: bool }], rotulos: string[]. Um eixo por painel. Devolve Buffer PNG. */
function desenhar(paineis, rotulos) {
  const L = 1000; const AP = 262; const q = new Quadro(L, paineis.length * AP + 14);
  paineis.forEach((p, n) => {
    const y0 = n * AP + 16; const topo = y0 + 58; const base = y0 + 204; const v = p.valores; const com = v.filter((x) => x != null); const max = com.length ? Math.max(...com) : 0;
    let { passo, topo: teto } = escala(max); let piso = 0;
    if (p.inteiro !== false && passo < 1) { passo = 1; teto = Math.max(1, Math.ceil(max)); }
    if (p.linha && com.length) { const min = Math.min(...com); const f = max - min; if (min > 0 && f < max / 3) { const e = escala(Math.max(f, 3)); passo = e.passo; piso = Math.max(0, Math.floor(min / passo) * passo); teto = Math.max(piso + passo, Math.ceil(max / passo) * passo); } }
    if (!p.linha && max > 0 && (teto - max) / teto < 0.12) teto += passo; // espaço para o número em cima da maior barra
    const esq = 92; const dir = L - 24; const alt = (x) => base - ((x - piso) / (teto - piso)) * (base - topo);
    q.texto(p.titulo, 24, y0, { fonte: 'g', cor: CLARO });
    for (let g = piso; g <= teto + passo / 1e6; g += passo) { q.ret(esq, alt(g), dir - esq, 1, GRADE); q.texto(curto(g), esq - 12, alt(g) - 16, { alinhar: 1 }); }
    const faixa = (dir - esq) / Math.max(1, v.length); const cx = (i) => esq + faixa * (i + 0.5); const cor = CORES[p.cor];
    if (p.linha) {
      let ant = null; v.forEach((x, i) => { if (x == null) { ant = null; return; } if (ant != null) q.traco(cx(ant), alt(v[ant]), cx(i), alt(x), cor); else if (v[i + 1] == null) q.bola(cx(i), alt(x), 4, cor); ant = i; });
    } else v.forEach((x, i) => { if (x > 0) { const l = Math.min(24, Math.max(2, faixa - 2)); q.barra(cx(i) - l / 2, alt(x), l, base - alt(x), cor); } });
    // Só um número no gráfico: o maior dia nas barras, o último valor nas linhas.
    const alvo = p.linha ? v.findLastIndex((x) => x != null) : v.indexOf(max);
    if (alvo >= 0 && max > 0) { const t = curto(v[alvo]); const lt = q.largura(t); const x = Math.max(esq + lt / 2, Math.min(dir - lt / 2, cx(alvo))); if (p.linha) { q.bola(cx(alvo), alt(v[alvo]), 7, FUNDO); q.bola(cx(alvo), alt(v[alvo]), 5, cor); } q.texto(t, x, alt(v[alvo]) - 34, { cor: CLARO, alinhar: 0.5 }); }
    if (!com.some((x) => x > 0)) q.texto('Sem dados neste período', (esq + dir) / 2, (topo + base) / 2 - 16, { alinhar: 0.5 });
    const maior = Math.max(...rotulos.map((r) => q.largura(r)), 1) + 26; const cada = Math.max(1, Math.ceil(maior / faixa));
    rotulos.forEach((r, i) => { if (i % cada) return; const lt = q.largura(r); q.texto(r, Math.max(lt / 2 + 4, Math.min(L - lt / 2 - 4, cx(i))), base + 8, { alinhar: 0.5 }); });
  });
  return q.png();
}
module.exports = { Quadro, FONTES, desenhar, escala, curto };
