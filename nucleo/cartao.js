// Cartão de boas-vindas e aniversário em PNG, sem dependências.
const zlib = require('node:zlib');
const { Quadro, FONTES } = require('./grafico');
const { simples } = require('./nomes');
const L = 1000; const A = 340;
let pronta = false;
function carregarFontes() { if (pronta) return; pronta = true; for (const [k, f] of Object.entries(require('./cartao-fonte.json'))) FONTES[k] = { ...f, dados: zlib.inflateSync(Buffer.from(f.dados, 'base64')) }; }

const CANAIS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
/** Lê um PNG comum (sem entrelaçado, até 8 bits por canal). Devolve { l, a, p: RGBA } ou lança erro. */
function lerPng(b) {
  if (b.length < 57 || b.readUInt32BE(0) !== 0x89504e47) throw new Error('não é PNG');
  const l = b.readUInt32BE(16); const a = b.readUInt32BE(20); const bits = b[24]; const tipo = b[25]; const n = CANAIS[tipo];
  if (!n || b[28] || bits > 8 || (bits < 8 && ![0, 3].includes(tipo)) || !l || !a || l * a > 16e6) throw new Error('PNG de um tipo que não leio');
  let paleta; let transp; const partes = [];
  for (let o = 8; o + 12 <= b.length;) { const t = b.readUInt32BE(o); const nome = b.toString('latin1', o + 4, o + 8); const d = b.subarray(o + 8, o + 8 + t); if (nome === 'PLTE') paleta = d; if (nome === 'tRNS') transp = d; if (nome === 'IDAT') partes.push(d); if (nome === 'IEND') break; o += t + 12; }
  const passo = Math.ceil((l * n * bits) / 8); const bpp = Math.max(1, (n * bits) >> 3); const z = zlib.inflateSync(Buffer.concat(partes), { maxOutputLength: (passo + 1) * a }); if (z.length < (passo + 1) * a || (tipo === 3 && !paleta)) throw new Error('PNG incompleto');
  const p = Buffer.alloc(l * a * 4); let ant = Buffer.alloc(passo);
  for (let y = 0; y < a; y++) {
    const f = z[y * (passo + 1)]; const s = z.subarray(y * (passo + 1) + 1, (y + 1) * (passo + 1));
    for (let i = 0; i < passo; i++) {
      const e = i >= bpp ? s[i - bpp] : 0; const c = ant[i]; const d = i >= bpp ? ant[i - bpp] : 0; let q = 0;
      if (f === 1) q = e; else if (f === 2) q = c; else if (f === 3) q = (e + c) >> 1; else if (f === 4) { const r = e + c - d; const pe = Math.abs(r - e); const pc = Math.abs(r - c); const pd = Math.abs(r - d); q = pe <= pc && pe <= pd ? e : pc <= pd ? c : d; }
      s[i] = (s[i] + q) & 255;
    }
    ant = s;
    for (let x = 0; x < l; x++) {
      const o = (y * l + x) * 4; const v = (k) => (bits === 8 ? s[x * n + k] : (s[(x * bits) >> 3] >> (8 - bits - ((x * bits) & 7))) & ((1 << bits) - 1));
      if (tipo === 3) { const k = v(0); p[o] = paleta[k * 3]; p[o + 1] = paleta[k * 3 + 1]; p[o + 2] = paleta[k * 3 + 2]; p[o + 3] = transp?.[k] ?? 255; } else if (n <= 2) { const g = bits === 8 ? v(0) : (v(0) * 255) / ((1 << bits) - 1); p[o] = g; p[o + 1] = g; p[o + 2] = g; p[o + 3] = n === 2 ? v(1) : 255; } else { p[o] = v(0); p[o + 1] = v(1); p[o + 2] = v(2); p[o + 3] = n === 4 ? v(3) : 255; }
    }
  }
  return { l, a, p };
}
// Cor média da área que um pixel do destino cobre (ou a mistura dos vizinhos, quando amplia).
function amostra(im, x, y, esc) {
  const x0 = Math.max(0, Math.floor(x)); const y0 = Math.max(0, Math.floor(y));
  if (esc > 1) { const x1 = Math.min(im.l, Math.max(x0 + 1, Math.floor(x + esc))); const y1 = Math.min(im.a, Math.max(y0 + 1, Math.floor(y + esc))); const s = [0, 0, 0, 0]; let n = 0; for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { const o = (j * im.l + i) * 4; const al = im.p[o + 3]; s[0] += im.p[o] * al; s[1] += im.p[o + 1] * al; s[2] += im.p[o + 2] * al; s[3] += al; n++; } return s[3] ? [s[0] / s[3], s[1] / s[3], s[2] / s[3], s[3] / n / 255] : [0, 0, 0, 0]; }
  const fx = Math.min(1, Math.max(0, x - x0)); const fy = Math.min(1, Math.max(0, y - y0)); const q = (i, j, k) => im.p[(Math.min(im.a - 1, j) * im.l + Math.min(im.l - 1, i)) * 4 + k];
  return [0, 1, 2, 3].map((k) => { const v = (q(x0, y0, k) * (1 - fx) + q(x0 + 1, y0, k) * fx) * (1 - fy) + (q(x0, y0 + 1, k) * (1 - fx) + q(x0 + 1, y0 + 1, k) * fx) * fy; return k === 3 ? v / 255 : v; });
}
function cobrir(q, im) { const esc = Math.min(im.l / q.l, im.a / q.a); const ox = (im.l - q.l * esc) / 2; const oy = (im.a - q.a * esc) / 2; for (let y = 0; y < q.a; y++) for (let x = 0; x < q.l; x++) { const c = amostra(im, ox + x * esc, oy + y * esc, esc); q.ponto(x, y, c, c[3]); } }
// Ajusta uma imagem enviada para o tamanho do cartão.
const prepararImagem = (b, l, a) => { const q = new Quadro(l, a); cobrir(q, lerPng(b)); return q.png(); };
const prepararFundo = (b) => prepararImagem(b, L, A);

const temLetras = (t) => /[\p{L}\p{N}]/u.test(t);
// Letras enfeitadas viram letras comuns. O que a fonte não tem sai; se não sobrar nada, usa o nome de usuário.
function nomeLegivel(nome, usuario) { carregarFontes(); const f = (t) => [...simples(t).normalize('NFC')].filter((c) => FONTES.nome.letras[c]).join('').replace(/\s+/g, ' ').trim(); const a = f(nome ?? ''); if (temLetras(a) && [...a].length * 2 >= [...(nome ?? '').replace(/\p{Extended_Pictographic}|\ufe0f|\u200d/gu, '').trim()].length) return a; const b = [...(usuario ?? '')].filter((c) => FONTES.nome.letras[c]).join(''); return b || a || 'Membro'; }
const caber = (q, t, fonte, max) => { let s = t; while (q.largura(s, fonte) > max && s.length > 1) s = `${s.replace(/…$/, '').slice(0, -1).trimEnd()}…`; return s; };

/** { titulo, nome, linha, cor: [r,g,b], avatar: Buffer|null, fundo: Buffer|null } -> PNG de 1000 x 340 */
function desenharCartao({ titulo, nome, linha, cor, avatar, fundo }) {
  carregarFontes(); const q = new Quadro(L, A); let comFundo = false;
  if (fundo) { try { cobrir(q, lerPng(fundo)); q.ret(0, 0, L, A, [12, 12, 15], 0.58); comFundo = true; } catch { /* arquivo estragado: segue sem fundo */ } }
  if (!comFundo) for (let y = 0; y < A; y++) for (let x = 0; x < L; x++) q.ponto(x, y, cor, 0.2 * Math.max(0, 1 - Math.hypot(x - 180, y - A / 2) / 560));
  const cx = 180; const cy = A / 2; const r = 104; q.bola(cx, cy, r + 9, cor); q.bola(cx, cy, r, [0x2b, 0x2d, 0x31]);
  let foto = null; try { foto = avatar && lerPng(avatar); } catch { /* sem foto: vai a inicial */ }
  if (foto) { const esc = Math.min(foto.l, foto.a) / (2 * r); for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++) for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) { const borda = r + 0.5 - Math.hypot(x - cx, y - cy); if (borda <= 0) continue; const c = amostra(foto, (x - cx + r) * esc, (y - cy + r) * esc, esc); q.ponto(x, y, c, c[3] * Math.min(1, borda)); } } else q.texto([...nome][0].toUpperCase(), cx, cy - FONTES.nome.h / 2, { fonte: 'nome', cor: [242, 243, 245], alinhar: 0.5 });
  const x = 336; const max = L - x - 36; const fn = q.largura(nome, 'nome') <= max ? 'nome' : 'menor'; const alto = FONTES.linha.h * 2 + FONTES[fn].h + 12; let y = (A - alto) / 2;
  q.texto(caber(q, titulo, 'linha', max), x, y, { fonte: 'linha', cor: [205, 208, 214] }); y += FONTES.linha.h + 4;
  q.texto(caber(q, nome, fn, max), x - 3, y, { fonte: fn, cor: [255, 255, 255] }); y += FONTES[fn].h + 8;
  q.texto(caber(q, linha, 'linha', max), x, y, { fonte: 'linha', cor: [205, 208, 214] }); return q.png();
}
async function baixar(url) { const r = await fetch(url, { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); const b = Buffer.from(await r.arrayBuffer()); if (b.length > 25e6) throw new Error('arquivo grande demais'); return b; }
// Fotos guardadas para não baixar de novo a cada imagem. O endereço muda quando a pessoa troca a foto.
const fotosProntas = new Map(); const fotosVindo = new Map();
async function fotoDe(url) {
  if (!url) return null; if (fotosProntas.has(url)) { const b = fotosProntas.get(url); fotosProntas.delete(url); fotosProntas.set(url, b); return b; }
  if (!fotosVindo.has(url)) fotosVindo.set(url, Promise.race([baixar(url).catch(() => null), new Promise((ok) => { setTimeout(ok, 3500, null).unref(); })]).then((b) => { if (b) { fotosProntas.set(url, b); if (fotosProntas.size > 300) fotosProntas.delete(fotosProntas.keys().next().value); } return b; }).finally(() => fotosVindo.delete(url)));
  return fotosVindo.get(url); // lenta demais: a imagem sai com a inicial do nome
}
/** Cartão de um membro, com a foto dele. Nunca lança por causa da foto. */
async function cartaoDe(membro, o) { const avatar = await baixar(membro.displayAvatarURL({ extension: 'png', forceStatic: true, size: 256 })).catch(() => null); return require('./oficina').desenhar('cartao', { ...o, avatar, nome: nomeLegivel(membro.displayName, membro.user.username) }); }
module.exports = { desenharCartao, cartaoDe, prepararFundo, prepararImagem, amostra, caber, lerPng, nomeLegivel, baixar, fotoDe, L, A };
