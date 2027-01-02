// Prepara imagens para virar emoji: reconhece o tipo pelo conteúdo, encolhe PNG sem cortar e mantendo a transparência, e limpa nomes de arquivo.
const zlib = require('node:zlib'); const { lerPng } = require('./cartao');
const MAX = 262_144; const LADO = 128;

function png(l, a, p) {
  const linhas = Buffer.alloc((l * 4 + 1) * a); for (let y = 0; y < a; y++) p.copy(linhas, y * (l * 4 + 1) + 1, y * l * 4, (y + 1) * l * 4);
  const parte = (nome, d) => { const x = Buffer.alloc(12 + d.length); x.writeUInt32BE(d.length, 0); x.write(nome, 4, 'latin1'); d.copy(x, 8); x.writeUInt32BE(zlib.crc32(x.subarray(4, 8 + d.length)), 8 + d.length); return x; };
  const h = Buffer.alloc(13); h.writeUInt32BE(l, 0); h.writeUInt32BE(a, 4); h[8] = 8; h[9] = 6; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), parte('IHDR', h), parte('IDAT', zlib.deflateSync(linhas, { level: 9 })), parte('IEND', Buffer.alloc(0))]);
}
/** Média de cada bloco, pesada pela opacidade: sem isso, a borda transparente escurece. */
function encolher({ png: b }) {
  const im = lerPng(b); const esc = Math.max(1, im.l / LADO, im.a / LADO); const l = Math.max(1, Math.round(im.l / esc)); const a = Math.max(1, Math.round(im.a / esc)); const p = Buffer.alloc(l * a * 4);
  for (let y = 0; y < a; y++) for (let x = 0; x < l; x++) {
    const x0 = Math.floor((x * im.l) / l); const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * im.l) / l)); const y0 = Math.floor((y * im.a) / a); const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * im.a) / a)); let r = 0; let g = 0; let z = 0; let o = 0;
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { const k = (j * im.l + i) * 4; const t = im.p[k + 3]; r += im.p[k] * t; g += im.p[k + 1] * t; z += im.p[k + 2] * t; o += t; }
    const k = (y * l + x) * 4; if (o) { p[k] = Math.round(r / o); p[k + 1] = Math.round(g / o); p[k + 2] = Math.round(z / o); p[k + 3] = Math.round(o / ((x1 - x0) * (y1 - y0))); }
  }
  return png(l, a, p);
}
function tipoDe(b) {
  if (b.length < 12) return null; const t = (de, ate) => b.toString('latin1', de, ate); if (b.readUInt32BE(0) === 0x89504e47) return { mime: 'image/png', ext: 'png', animado: false }; if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg', animado: false };
  if (/^GIF8[79]a/.test(t(0, 6))) { let n = 0; for (let k = b.indexOf(Buffer.from([0x21, 0xf9, 4])); k >= 0 && n < 2; k = b.indexOf(Buffer.from([0x21, 0xf9, 4]), k + 8)) n++; return { mime: 'image/gif', ext: 'gif', animado: n > 1 }; }
  if (t(0, 4) === 'RIFF' && t(8, 12) === 'WEBP') return { mime: 'image/webp', ext: 'webp', animado: b.subarray(0, 64).includes('ANIM') }; return null;
}
/** "714972-Olhinho (1)_128x128.png" → "Olhinho". Números soltos no começo são o código do site de onde a imagem veio. */
function limparNome(arquivo) {
  const base = arquivo.split('/').pop().replace(/\.[a-z0-9]{2,5}$/i, ''); let n = base.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[\s_-]*\d{2,4}x\d{2,4}\s*$/i, '').replace(/\s*\(\d+\)\s*$/, '').replace(/[^A-Za-z0-9_]+/g, '_'); const sem = n.replace(/^(?!(?:19|20)\d\d_)\d{3,}_+/, ''); if (/[A-Za-z]/.test(sem)) n = sem;
  n = n.replace(/_{2,}/g, '_').replace(/^_+|_+$/g, '').slice(0, 32).replace(/_+$/, ''); if (!/[A-Za-z]/.test(n)) n = `emoji_${n}`.replace(/_+$/, '').slice(0, 32); return n.length < 2 ? `${n}_1` : n;
}
function semRepetir(n, usados) { let x = n; for (let k = 2; usados.has(x.toLowerCase()); k++) x = `${n.slice(0, 31 - String(k).length)}_${k}`; usados.add(x.toLowerCase()); return x; }
/** Devolve { dados, mime, ext, animado } ou lança com o motivo. */
async function preparar(b) {
  const t = tipoDe(b); if (!t) throw new Error('não é PNG, JPG, GIF nem WebP'); let dados = b;
  if (t.ext === 'png' && (b.length > MAX || b.readUInt32BE(16) > LADO || b.readUInt32BE(20) > LADO)) { const apng = b.subarray(0, 200).includes('acTL'); try { dados = await require('./oficina').desenhar('emoji', { png: b }); } catch (e) { if (b.length > MAX) throw new Error(/tipo que não leio/.test(e.message) ? 'é grande demais para eu encolher' : 'está estragado'); } if (apng && b.length <= MAX) dados = b; }
  if (dados.length > MAX) throw new Error(`passa de 256 KB, e só sei encolher PNG`); return { dados, ...t };
}
const EXT = /\.(png|jpe?g|gif|webp)$/i; const comoUri = (e) => `data:${e.mime};base64,${Buffer.from(e.dados).toString('base64')}`;
/** Lê anexos (ZIP ou imagem solta) e devolve os emojis prontos e o que ficou de fora. */
async function lerPacotes(arquivos, { max = 250 } = {}) {
  const { lerZip } = require('./zip'); const prontos = []; const fora = []; const usados = new Set(); let soma = 0;
  for (const a of arquivos) {
    let l; if (a.dados.length > 4 && a.dados.readUInt32LE(0) === 0x04034b50) { const z = await lerZip(a.dados, { quer: (n) => EXT.test(n) }); l = z.arquivos; fora.push(...z.grandes.map((n) => `${n.split('/').pop()}: grande demais`)); } else l = [a];
    for (const x of l) { const nome = x.nome.split('/').pop(); if (prontos.length >= max) { fora.push(`${nome}: passou do limite de ${max}`); continue; } try { const e = await preparar(x.dados); if ((soma += e.dados.length) > 30e6) throw new Error('o pacote ficou pesado demais, envie em partes'); prontos.push({ ...e, nome: semRepetir(limparNome(x.nome), usados), arquivo: nome }); } catch (e) { fora.push(`${nome}: ${e.message}`); } }
  }
  return { prontos, fora };
}
module.exports = { encolher, tipoDe, limparNome, semRepetir, preparar, lerPacotes, comoUri, MAX, EXT };
