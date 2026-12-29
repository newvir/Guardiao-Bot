// Cartão do /perfil em PNG: foto, frase, nível, números e atividade. Sem dependências.
const fs = require('node:fs'); const path = require('node:path');
const { Quadro, FONTES, curto } = require('./grafico');
const { lerPng, prepararImagem, amostra, nomeLegivel, caber } = require('./cartao');
const L = 1000; const A = 600;
// a, b: cores do fundo, de um canto ao outro. d: cor dos detalhes. f1, f2: brilhos.
const TEMAS = {
  noite: { nome: 'Noite', a: [24, 27, 58], b: [62, 45, 112], d: [138, 148, 255], f1: [96, 92, 220], f2: [190, 84, 170] },
  aurora: { nome: 'Aurora', a: [10, 44, 62], b: [24, 104, 96], d: [94, 234, 190], f1: [46, 196, 160], f2: [70, 110, 220] },
  poente: { nome: 'Pôr do sol', a: [74, 28, 68], b: [188, 82, 58], d: [255, 190, 110], f1: [255, 140, 80], f2: [226, 70, 120] },
  cereja: { nome: 'Cereja', a: [58, 16, 40], b: [150, 40, 84], d: [255, 150, 186], f1: [240, 84, 134], f2: [140, 60, 190] },
  oceano: { nome: 'Oceano', a: [8, 32, 74], b: [20, 98, 160], d: [120, 208, 255], f1: [50, 150, 230], f2: [60, 220, 220] },
  floresta: { nome: 'Floresta', a: [16, 42, 30], b: [52, 100, 56], d: [178, 232, 120], f1: [110, 180, 70], f2: [40, 140, 110] },
  ouro: { nome: 'Ouro', a: [40, 30, 14], b: [122, 86, 26], d: [255, 214, 102], f1: [220, 160, 50], f2: [190, 90, 40] },
  algodao: { nome: 'Algodão-doce', a: [255, 208, 228], b: [208, 214, 255], d: [232, 84, 146], f1: [255, 240, 248], f2: [255, 176, 212] },
  cripta: { nome: 'Cripta', a: [9, 6, 10], b: [46, 5, 12], d: [222, 34, 46], f1: [110, 8, 18], f2: [40, 26, 34] },
  grafite: { nome: 'Grafite', a: [24, 25, 29], b: [58, 61, 70], d: [222, 226, 234], f1: [110, 116, 132], f2: [70, 74, 88] },
};
const MOLDURAS = { nenhuma: 'Sem moldura', linha: 'Linha', dupla: 'Linha dupla', neon: 'Neon', cantos: 'Cantos', pontos: 'Pontilhada', fita: 'Degradê', renda: 'Renda com laços', sangue: 'Sangue escorrendo', espinhos: 'Espinhos',
  'arte-ossos': 'Ossos', 'arte-ossos-corda': 'Ossos com corda', 'arte-cabos': 'Fone e controle', 'arte-cabos-no': 'Cabos enrolados', 'arte-coroa': 'Coroa dourada', 'arte-coroa-fina': 'Coroa fina', 'arte-rosas': 'Rosas e espinhos', 'arte-rosas-secas': 'Rosas secas', 'arte-aco': 'Aço escuro', 'arte-aco-rebites': 'Aço com rebites', 'arte-lacos': 'Laços grandes', 'arte-renda': 'Renda e fitas' };
// Desenhos no traço da mascote, em nucleo/artes. Cena: o fundo inteiro. Mascote: aparece por cima do cartão.
const CENAS = { nenhuma: 'Nenhum', ceu: 'Céu de doces', nuvens: 'Nuvens de algodão', cripta: 'Cripta', 'cripta-velas': 'Cripta com velas', guarita: 'Guarita à noite', 'guarita-luz': 'Guarita com luminária', jardim: 'Jardim de cerejeiras', 'jardim-noite': 'Cerejeiras ao anoitecer', beco: 'Beco neon', 'beco-luzes': 'Beco iluminado', mar: 'Fundo do mar', 'mar-capacete': 'Mergulhador', forja: 'Forja', 'forja-brasas': 'Forja com brasas', telhados: 'Telhados', 'telhados-gato': 'Telhados mais claros' };
const MASCOTES = { nenhuma: 'Nenhuma', espiando: 'Espiando', fofa: 'Moletom e gato malhado', gato: 'Moletom e gato rosa', sombria: 'Com lampião' };
const ICONES = { coroa: 'Coroa', escudo: 'Escudo', martelo: 'Martelo de juiz', fone: 'Fone', paleta: 'Paleta', controle: 'Controle', gema: 'Gema', medalha: 'Medalha', cafe: 'Café', laco: 'Laço', morango: 'Morango', cupcake: 'Cupcake', estrela: 'Estrela', coracao: 'Coração', patinha: 'Patinha', flor: 'Flor', xicara: 'Xícara', lua: 'Lua', caveira: 'Caveira', olho: 'Olho', aranha: 'Aranha', vela: 'Vela', caixao: 'Caixão', pena: 'Pena', armadilha: 'Armadilha', morcego: 'Morcego', pote: 'Pote com tentáculo' };
const lerArte = (nome) => fs.readFileSync(path.join(__dirname, 'artes', `${nome}.png`));
const iconeArte = (k) => (Object.hasOwn(ICONES, k ?? '') ? lerArte(`icone-${k}`) : null);
const FOTOS = { redonda: 'Redonda', quadrada: 'Quadrada', dupla: 'Anel duplo', brilho: 'Anel com brilho', limpa: 'Sem anel', laco: 'Florzinha com laço', garras: 'Espinhos' };
const EFEITOS = { nenhum: 'Nenhum', estrelas: 'Estrelas', neve: 'Neve', bolhas: 'Bolhas', coracoes: 'Corações', petalas: 'Pétalas', chuva: 'Chuva', confete: 'Confete', raios: 'Raios de luz', brasas: 'Brasas', grade: 'Grade retrô', lacos: 'Laços e corações', olhos: 'Olhos no escuro' };
const PAINEIS = { escuro: 'Escuro', claro: 'Claro', vidro: 'Vidro claro', forte: 'Bem escuro', nenhum: 'Sem painel' };
const BASE = { cena: 'nenhuma', mascote: 'nenhuma', tema: 'noite', cor: null, cor1: null, cor2: null, moldura: 'nenhuma', foto: 'redonda', efeito: 'estrelas', painel: 'escuro' };
const arte = (nome, visual) => ({ nome, visual: { efeito: 'nenhum', painel: 'forte', ...visual } });
const PRONTAS = {
  plantao: arte('Plantão', { cena: 'guarita', tema: 'grafite', cor: 'ecc945', moldura: 'arte-aco', mascote: 'espiando' }),
  fofo: arte('Fofura', { cena: 'ceu', tema: 'algodao', moldura: 'arte-renda', painel: 'claro' }),
  abraco: arte('Abraço forçado', { cena: 'nuvens', tema: 'algodao', moldura: 'dupla', painel: 'claro', mascote: 'fofa' }),
  grotesco: arte('Catacumba', { cena: 'cripta', tema: 'cripta', cor: 'e8433f', moldura: 'arte-ossos' }),
  vigilia: arte('Vigília sombria', { cena: 'cripta-velas', tema: 'cripta', cor: 'd9b26a', moldura: 'nenhuma', mascote: 'sombria' }),
  roseira: arte('Roseira', { cena: 'jardim-noite', tema: 'cereja', cor: 'e39ad8', moldura: 'arte-rosas' }),
  realeza: arte('Realeza', { tema: 'ouro', cor1: '2b0a12', cor2: '6e1626', cor: 'f0c14b', efeito: 'confete', moldura: 'arte-coroa', foto: 'quadrada' }),
  arcade: arte('Arcade', { cena: 'beco-luzes', tema: 'grafite', cor: 'ffd84a', moldura: 'arte-cabos', foto: 'quadrada' }),
  telhados: arte('Telhados', { cena: 'telhados-gato', tema: 'noite', cor: 'e58bf0', moldura: 'linha', mascote: 'espiando' }),
  fiacao: arte('Fiação', { cena: 'telhados', tema: 'grafite', cor: 'ffd84a', moldura: 'arte-cabos-no' }),
  neon: arte('Beco neon', { cena: 'beco', tema: 'grafite', cor: 'ff5fd0', moldura: 'neon', foto: 'brilho' }),
  sakura: arte('Cerejeiras', { cena: 'jardim', tema: 'cereja', cor: 'ffc2d6', moldura: 'cantos', painel: 'forte' }),
  oceano: arte('Abismo', { cena: 'mar-capacete', tema: 'oceano', cor: 'ff9b6a', efeito: 'bolhas', moldura: 'linha' }),
  fogo: arte('Forja', { cena: 'forja', tema: 'poente', cor: 'ffab45', efeito: 'nenhum', moldura: 'arte-aco-rebites' }),
  noite: { nome: 'Noite estrelada', visual: { tema: 'noite' } }, nevasca: { nome: 'Nevasca', visual: { tema: 'oceano', efeito: 'neve', moldura: 'linha', painel: 'vidro' } }, romance: { nome: 'Romance', visual: { tema: 'cereja', efeito: 'coracoes', moldura: 'dupla', foto: 'dupla' } },
  tempestade: { nome: 'Tempestade', visual: { tema: 'grafite', cor: '9cc4ff', efeito: 'chuva', moldura: 'linha', foto: 'quadrada', painel: 'forte' } }, heroi: { nome: 'Herói', visual: { tema: 'aurora', efeito: 'raios', moldura: 'fita', foto: 'quadrada' } },
  equilibrio: { nome: 'Equilíbrio', visual: { tema: 'grafite', cor: '7fd1c4', cor1: '1b2a33', cor2: '35545a', efeito: 'nenhum', moldura: 'linha' } }, limpo: { nome: 'Minimalista', visual: { tema: 'grafite', efeito: 'nenhum', foto: 'limpa', painel: 'nenhum' } },
};
const deHex = (h) => (/^[0-9a-f]{6}$/i.test(h ?? '') ? [0, 2, 4].map((k) => parseInt(h.slice(k, k + 2), 16)) : null);
// Só valores conhecidos: predefinições podem vir de versões antigas.
function limparVisual(v) { const r = { ...BASE }; for (const [k, l] of [['tema', TEMAS], ['moldura', MOLDURAS], ['foto', FOTOS], ['efeito', EFEITOS], ['painel', PAINEIS], ['cena', CENAS], ['mascote', MASCOTES]]) if (Object.hasOwn(l, v?.[k] ?? '')) r[k] = v[k]; for (const k of ['cor', 'cor1', 'cor2']) if (deHex(v?.[k])) r[k] = v[k].toLowerCase(); return r; }
const BRANCO = [255, 255, 255]; const PRETO = [10, 10, 16];
const mistura = (a, b, t) => a.map((x, k) => x + (b[k] - x) * t);

// Retângulo de cantos redondos, com borda suave.
function caixa(q, x, y, l, a, r, cor, alfa = 1) {
  for (let j = Math.floor(y); j < y + a; j++) for (let i = Math.floor(x); i < x + l; i++) {
    const dx = Math.max(x + r - i - 0.5, i + 0.5 - (x + l - r), 0); const dy = Math.max(y + r - j - 0.5, j + 0.5 - (y + a - r), 0);
    q.ponto(i, j, cor, alfa * (dx && dy ? Math.max(0, Math.min(1, r + 0.5 - Math.hypot(dx, dy))) : 1));
  }
}
// Tela com origem deslocada: o conteúdo usa sempre as medidas de 1000 x 600, mesmo num cartão maior.
class Tela extends Quadro { constructor(l, a) { super(l, a); this.ox = 0; this.oy = 0; } ponto(x, y, c, alfa) { super.ponto(x + this.ox, y + this.oy, c, alfa); } }
// Estica uma imagem até cobrir l x a, sem deformar, e devolve só as cores (RGB). Rápida: não passa pixel por pixel em ponto().
function cobrirRapido(im, l, a) {
  const e = Math.min(im.l / l, im.a / a); const dx = (im.l - l * e) / 2; const dy = (im.a - a * e) / 2; const r = Buffer.allocUnsafe(l * a * 3); let o = 0;
  for (let y = 0; y < a; y++) { const v = Math.min(im.a - 1, Math.max(0, dy + (y + 0.5) * e - 0.5)); const y0 = v | 0; const fy = v - y0; const y1 = Math.min(im.a - 1, y0 + 1); for (let x = 0; x < l; x++) { const u = Math.min(im.l - 1, Math.max(0, dx + (x + 0.5) * e - 0.5)); const x0 = u | 0; const fx = u - x0; const x1 = Math.min(im.l - 1, x0 + 1); const [p, q, s, t] = [(y0 * im.l + x0) * 4, (y0 * im.l + x1) * 4, (y1 * im.l + x0) * 4, (y1 * im.l + x1) * 4]; for (let k = 0; k < 3; k++) r[o++] = (im.p[p + k] * (1 - fx) + im.p[q + k] * fx) * (1 - fy) + (im.p[s + k] * (1 - fx) + im.p[t + k] * fx) * fy; } }
  return r;
}
const lidas = new Map(); // desenhos já abertos: poucos, porque cada um ocupa uns 3 MB
const comCache = (k, fn, max = 8) => { if (!lidas.has(k)) { lidas.set(k, fn()); if (lidas.size > max) lidas.delete(lidas.keys().next().value); } else { const v = lidas.get(k); lidas.delete(k); lidas.set(k, v); } return lidas.get(k); };
// Moldura desenhada: só o meio dos lados estica, para os cantos não deformarem.
const esticar = (n, orig, novo) => { const c = Math.round(orig * 0.42); const m = orig - 2 * c; const extra = novo - orig; return n < c ? n : n >= c + extra + m ? n - extra : c + Math.floor(((n - c) * m) / (extra + m)); };
function molduraArte(q, nome) {
  const im = comCache(`m:${nome}`, () => lerPng(lerArte(`moldura-${nome}`))); const xs = Array.from({ length: q.l }, (_, x) => esticar(x, im.l, q.l) * 4);
  for (let y = 0, i = 0; y < q.a; y++) { const o0 = esticar(y, im.a, q.a) * im.l * 4; for (let x = 0; x < q.l; x++, i += 3) { const o = o0 + xs[x]; const f = im.p[o + 3] / 255; if (f) for (let k = 0; k < 3; k++) q.p[i + k] = q.p[i + k] * (1 - f) + im.p[o + k] * f; } }
}
const LARGAS = new Set(['lacos', 'renda', 'cabos', 'cabos-no']); // enfeite de canto grande: pede mais margem para não cobrir o texto
const ALTO = 250; // espaço da mascote acima do cartão
// x: centro. topo e altura em medidas do conteúdo. ate: não desenha abaixo desta linha (fica atrás do painel).
function mascote(q, nome, x, topo, altura, ate = Infinity) { const im = comCache(`p:${nome}`, () => lerPng(lerArte(`mascote-${nome}`))); const e = im.a / altura; const l = im.l / e; for (let j = 0; j < altura && topo + j < ate; j++) for (let i = 0; i < l; i++) { const c = amostra(im, i * e, j * e, e); if (c[3]) q.ponto(Math.round(x - l / 2) + i, topo + j, c, c[3]); } }
const fundos = new Map(); // o mesmo fundo é igual para todos: desenha uma vez
function fundoDe(nome, t, l, a) {
  const chave = `${nome}:${l}x${a}`;
  if (fundos.has(chave)) return fundos.get(chave);
  const q = new Tela(l, a); const brilhos = [[850, 60, 430, t.f1, 0.55], [90, 590, 460, t.f2, 0.42], [560, 330, 300, t.f1, 0.14]];
  for (let y = 0; y < a; y++) for (let x = 0; x < l; x++) {
    let c = mistura(t.a, t.b, (x / l) * 0.6 + (y / a) * 0.4);
    for (const [bx, by, r, cor, f] of brilhos) { const d = Math.hypot(x - bx, y - by) / r; if (d < 1) { const s = 1 - d * d; c = mistura(c, cor, f * s * s); } }
    const i = (y * l + x) * 3; q.p[i] = c[0]; q.p[i + 1] = c[1]; q.p[i + 2] = c[2];
  }
  fundos.set(chave, q.p); if (fundos.size > 10) fundos.delete(fundos.keys().next().value); return q.p;
}
// ---------- efeitos e molduras ----------
const dentro = (q, x0, y0, x1, y1, fn) => { for (let y = Math.max(-q.oy, Math.floor(y0)); y <= Math.min(q.a - 1 - q.oy, Math.ceil(y1)); y++) for (let x = Math.max(-q.ox, Math.floor(x0)); x <= Math.min(q.l - 1 - q.ox, Math.ceil(x1)); x++) fn(x, y); };
const suave = (v) => Math.max(0, Math.min(1, v));
function forma(q, x, y, r, cor, alfa, dist) { dentro(q, x - r * 1.6, y - r * 1.6, x + r * 1.6, y + r * 1.6, (i, j) => q.ponto(i, j, cor, alfa * suave(0.5 - dist(i - x, j - y)))); }
function efeito(q, nome, cor) {
  let s = 11; const sorte = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; const vezes = (n, fn) => { for (let k = 0; k < n; k++) fn(sorte() * q.l, sorte() * q.a, k); };
  const claro = mistura(cor, BRANCO, 0.6);
  if (nome === 'estrelas') { vezes(60, (x, y) => { const r = 0.7 + sorte() * 1.8; forma(q, x, y, r + 1, BRANCO, 0.55, (i, j) => Math.hypot(i, j) - r); }); vezes(9, (x, y) => { const r = 7 + sorte() * 8; forma(q, x, y, r, claro, 0.8, (i, j) => (Math.sqrt(Math.abs(i)) + Math.sqrt(Math.abs(j)) - Math.sqrt(r)) * 1.6); }); }
  if (nome === 'neve') vezes(150, (x, y) => { const r = 1.5 + sorte() * 5; const f = 0.25 + sorte() * 0.5; dentro(q, x - r - 1, y - r - 1, x + r + 1, y + r + 1, (i, j) => q.ponto(i, j, BRANCO, f * suave((r - Math.hypot(i - x, j - y)) / (r * 0.6)))); });
  if (nome === 'bolhas') vezes(38, (x, y) => { const r = 7 + sorte() * 34; dentro(q, x - r - 2, y - r - 2, x + r + 2, y + r + 2, (i, j) => { const d = Math.hypot(i - x, j - y); q.ponto(i, j, claro, 0.1 * suave(r - d) + 0.42 * suave(1.7 - Math.abs(d - r))); }); q.bola(x - r * 0.38, y - r * 0.38, Math.max(1, r * 0.1), claro); });
  if (nome === 'coracoes') vezes(34, (x, y) => { const r = 8 + sorte() * 17; const f = 0.25 + sorte() * 0.4; forma(q, x, y, r, cor, f, (i, j) => { const e = 1.55 * r; const a = Math.abs(i) / e; const b = 0.55 - j / e; const h = (a + b > 1 ? Math.hypot(a - 0.25, b - 0.75) - Math.SQRT2 / 4 : Math.min(Math.hypot(a, b - 1), Math.hypot(a - Math.max(a + b, 0) / 2, b - Math.max(a + b, 0) / 2)) * Math.sign(a - b)); return h * e; }); });
  if (nome === 'lacos') { vezes(26, (x, y) => { const e = 10 + sorte() * 16; coracao(q, x, y, e, mistura(cor, BRANCO, 0.25 + sorte() * 0.4), 0.55); }); vezes(15, (x, y) => laco(q, x, y, 15 + sorte() * 13, mistura(cor, BRANCO, 0.18), 0.8)); vezes(34, (x, y) => q.bola(x, y, 2 + sorte() * 3, BRANCO)); }
  if (nome === 'olhos') vezes(19, (x, y) => { const w = 18 + sorte() * 24; const h = w * (0.34 + sorte() * 0.2); const g = (sorte() - 0.5) * 0.9; const [a, b] = [Math.cos(g), Math.sin(g)]; dentro(q, x - w * 1.5, y - w * 1.5, x + w * 1.5, y + w * 1.5, (i, j) => {
    const u = ((i - x) * a + (j - y) * b) / w; const v = (-(i - x) * b + (j - y) * a) / h; const f = 1 - u * u; const d = f > 0 ? (f - Math.abs(v)) * h : -9; q.ponto(i, j, cor, 0.3 * suave(1.25 - Math.hypot(u * 0.9, v * 0.6))); if (d <= 0) return;
    const iris = Math.hypot(u * w, v * h) / (h * 0.92); const fenda = Math.abs(u * w) / (h * 0.17 * Math.sqrt(Math.max(0.05, 1 - Math.min(1, v * v)))); const c = fenda < 1 ? [6, 2, 4] : iris < 1 ? mistura([255, 206, 70], cor, iris * iris) : [92, 20, 26]; q.ponto(i, j, c, 0.92 * suave(d)); }); });
  if (nome === 'petalas') vezes(52, (x, y) => { const r = 8 + sorte() * 12; const g = sorte() * 6.28; const [c, d] = [Math.cos(g), Math.sin(g)]; forma(q, x, y, r, claro, 0.35 + sorte() * 0.4, (i, j) => { const u = (i * c + j * d) / r; const v = (-i * d + j * c) / (r * 0.52); return (Math.hypot(u, v * (1 + 0.45 * u)) - 1) * r * 0.5 + 0.5; }); });
  if (nome === 'chuva') vezes(150, (x, y) => { const t = 14 + sorte() * 38; q.traco(x, y, x - t * 0.28, y + t, mistura(cor, BRANCO, 0.2), 0.6 + sorte() * 0.7); });
  if (nome === 'confete') vezes(120, (x, y, k) => { const c = [cor, [255, 120, 140], [120, 210, 255], [150, 240, 150], [255, 225, 120]][k % 5]; const g = sorte() * 3.14; const [a, b] = [Math.cos(g), Math.sin(g)]; const w = 3 + sorte() * 5; const h = 2 + sorte() * 2.5; forma(q, x, y, 8, c, 0.75, (i, j) => Math.max(Math.abs(i * a + j * b) - w, Math.abs(-i * b + j * a) - h)); });
  if (nome === 'raios') { const [cx, cy] = [150, 154]; for (let y = 0; y < q.a; y++) for (let x = 0; x < q.l; x++) { const d = Math.hypot(x - cx, y - cy); q.ponto(x, y, cor, 0.24 * suave(1.1 - d / 1050) * suave(0.5 + Math.sin(Math.atan2(y - cy, x - cx) * 14) * 2.5)); } }
  if (nome === 'brasas') { for (let y = 380; y < q.a; y++) for (let x = 0; x < q.l; x++) q.ponto(x, y, cor, 0.3 * ((y - 380) / 220) ** 2); vezes(95, (x, y0) => { const y = q.a - (y0 / q.a) ** 1.7 * q.a; const r = 1.2 + sorte() * 3.6; const f = 0.35 + sorte() * 0.55; dentro(q, x - r * 3, y - r * 3, x + r * 3, y + r * 3, (i, j) => { const d = Math.hypot(i - x, j - y); q.ponto(i, j, d < r ? claro : cor, f * (d < r ? 1 : 0.4 * suave(1 - d / (r * 3)))); }); }); }
  if (nome === 'grade') { const h = 330; for (let y = h; y < q.a; y++) { const z = (y - h) / (q.a - h); for (let x = 0; x < q.l; x++) { const u = (x - q.l / 2) / (0.12 + z * 1.05) / 90; const v = 3.2 / (z + 0.055); const lu = Math.abs(u - Math.round(u)) * 90 * (0.12 + z * 1.05); const lv = Math.abs(v - Math.round(v)) * ((q.a - h) * (z + 0.055) ** 2) / 3.2; q.ponto(x, y, cor, (0.12 + 0.6 * z) * Math.max(suave(1.6 - lu), suave(1.6 - lv))); } } q.ret(0, h, q.l, 2, cor, 0.7); }
}
function coracao(q, x, y, e, cor, alfa) { dentro(q, x - e, y - e, x + e, y + e, (i, j) => { const a = Math.abs(i - x) / e; const b = 0.55 - (j - y) / e; const h = (a + b > 1 ? Math.hypot(a - 0.25, b - 0.75) - Math.SQRT2 / 4 : Math.min(Math.hypot(a, b - 1), Math.hypot(a - Math.max(a + b, 0) / 2, b - Math.max(a + b, 0) / 2)) * Math.sign(a - b)); q.ponto(i, j, cor, alfa * suave(0.5 - h * e)); }); }
// Laço de fita: duas asas, duas pontas e o nó.
function laco(q, x, y, r, cor, alfa = 1) {
  const escura = mistura(cor, [90, 10, 50], 0.28); const luz = mistura(cor, BRANCO, 0.45);
  dentro(q, x - r * 1.3, y - r, x + r * 1.3, y + r * 1.2, (i, j) => {
    const u = Math.abs(i - x) / r; const v = (j - y) / r; const ponta = v > 0 && v < 1.05 && Math.abs(u - v * 0.52) < 0.1 + v * 0.17 && v < 1.0 - Math.abs(u - v * 0.52) * -0.5; if (ponta) q.ponto(i, j, escura, alfa);
    const y0 = v + 0.06; const redonda = (1 - Math.hypot((u - 0.74) / 0.46, y0 / 0.5)) * 0.46 * r; const cone = u < 0.74 ? (0.13 + 0.5 * u - Math.abs(y0)) * r : -9; const d = Math.max(redonda, cone);
    if (d > -0.5) q.ponto(i, j, Math.abs(y0) < 0.05 + u * 0.04 && u < 0.66 ? escura : Math.hypot((u - 0.78) / 0.2, (y0 + 0.24) / 0.11) < 1 ? luz : cor, alfa * suave(d + 0.5));
  });
  dentro(q, x - r * 0.32, y - r * 0.38, x + r * 0.32, y + r * 0.32, (i, j) => q.ponto(i, j, luz, alfa * suave((0.25 - Math.hypot((i - x) / r, ((j - y) / r + 0.04) * 0.85)) * r)));
}
// Distância até a borda de um retângulo de cantos redondos: negativa dentro.
const borda = (q, x, y, m, r) => { const dx = Math.abs(x - q.l / 2) - (q.l / 2 - m - r); const dy = Math.abs(y - q.a / 2) - (q.a / 2 - m - r); return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r; };
function moldura(q, nome, t) {
  if (nome === 'nenhuma') return; const risco = (m, r, g, cor, alfa = 1) => dentro(q, 0, 0, q.l, q.a, (x, y) => { if (x > 60 && x < q.l - 60 && y > 60 && y < q.a - 60) return; q.ponto(x, y, typeof cor === 'function' ? cor(x, y) : cor, alfa * suave(g / 2 + 0.5 - Math.abs(borda(q, x + 0.5, y + 0.5, m, r)))); });
  if (nome === 'linha') risco(12, 36, 4, t.d); if (nome === 'dupla') { risco(8, 40, 5, t.d); risco(19, 34, 2, t.d, 0.8); }
  if (nome === 'renda') {
    const bolinhas = (r, cor) => { const passo = 34; const nx = Math.round((q.l - 32) / passo); const ny = Math.round((q.a - 32) / passo); for (let k = 0; k <= nx; k++) for (const y of [14, q.a - 14]) q.bola(16 + (k * (q.l - 32)) / nx, y, r, cor); for (let k = 0; k <= ny; k++) for (const x of [14, q.l - 14]) q.bola(x, 16 + (k * (q.a - 32)) / ny, r, cor); };
    dentro(q, 0, 0, q.l, q.a, (x, y) => { if (Math.min(x, y, q.l - 1 - x, q.a - 1 - y) < 13) q.ponto(x, y, BRANCO); }); bolinhas(20, BRANCO); bolinhas(5, mistura(t.d, BRANCO, 0.35)); for (const [x, y] of [[50, 40], [q.l - 50, 40], [50, q.a - 52], [q.l - 50, q.a - 52]]) laco(q, x, y, 36, t.d);
  }
  if (nome === 'sangue') {
    let s = 5; const sorte = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; const escuro = mistura(t.d, [40, 0, 4], 0.55); const [gotas, base] = [[], []];
    for (let x = -10; x < q.l + 20;) { const w = 9 + sorte() * 17; const c = x + w; const livre = c < 48 || (c > 246 && c < 268) || c > q.l - 50; gotas.push([c, w, livre ? 50 + sorte() * 190 : 8 + sorte() * 22]); x += w * 1.75; }
    for (let x = 0; x < q.l; x++) base[x] = 13 + 6 * Math.sin(x / 37) + 4 * Math.sin(x / 13 + 1);
    dentro(q, 0, 0, q.l, 290, (x, y) => { let d = base[x] - y; for (const [c, w, h] of gotas) { if (Math.abs(x - c) > w * 1.6) continue; const f = base[x] + h; const larg = y < f ? w * (0.42 + 0.5 * suave(1 - (y - base[x]) / 26) + 0.22 * suave((y - f + w * 1.5) / (w * 1.5))) : 0; d = Math.max(d, y < f ? larg - Math.abs(x - c) : -9, w * 0.66 - Math.hypot(x - c, y - f)); } if (d > -0.5) q.ponto(x, y, mistura(escuro, t.d, suave(d / 7)), suave(d + 0.5)); });
    for (const [c, w, h] of gotas) if (h > 24) q.bola(c - w * 0.22, 15 + h - w * 0.1, w * 0.14, mistura(t.d, BRANCO, 0.65));
    for (let k = 0; k < 46; k++) { const [x, y] = [sorte() * q.l, q.a - sorte() ** 2 * 26]; q.bola(x, y, 1.5 + sorte() * 9, mistura(escuro, t.d, sorte() * 0.7)); }
  }
  if (nome === 'espinhos') { const galho = (x, y, k) => 13 + 5 * Math.sin((x + y) / 31 + k); const marrom = mistura(t.d, [18, 12, 14], 0.62); const lados = [[q.l, (p, k) => [p, k]], [q.l, (p, k) => [p, q.a - k]], [q.a, (p, k) => [k, p]], [q.a, (p, k) => [q.l - k, p]]]; lados.forEach(([n, em], l) => { let ant = null; for (let p = -10; p <= n + 10; p += 8) { const a = em(p, galho(p, 0, l)); if (ant) q.traco(...ant, ...a, marrom, 8); ant = a; } for (let p = 14, k = 0; p < n; p += 38, k++) { const g = galho(p, 0, l); for (let z = 0; z < 5; z++) q.traco(...em(p + z * 1.6, g), ...em(p + (k % 2 ? 13 : -9), g + (k % 3 ? 21 : -12)), z < 3 ? marrom : t.d, 2.4 - z * 0.3); } }); }
  if (nome === 'neon') { dentro(q, 0, 0, q.l, q.a, (x, y) => { if (x > 60 && x < q.l - 60 && y > 60 && y < q.a - 60) return; const d = Math.abs(borda(q, x + 0.5, y + 0.5, 14, 34)); q.ponto(x, y, t.d, 0.75 * Math.exp(-d / 6)); }); risco(14, 34, 3, mistura(t.d, BRANCO, 0.75)); }
  if (nome === 'fita') risco(8, 40, 12, (x, y) => mistura(t.d, t.f2, suave((x / q.l + y / q.a) / 2 + 0.25 * Math.sin((x - y) / 90))));
  if (nome === 'pontos') { const passo = 24; const pt = (x, y) => q.bola(x, y, 4.2, t.d); for (let x = 26; x <= q.l - 26; x += (q.l - 52) / Math.round((q.l - 52) / passo)) { pt(x, 13); pt(x, q.a - 13); } for (let y = 26 + passo; y <= q.a - 26 - passo / 2; y += (q.a - 52) / Math.round((q.a - 52) / passo)) { pt(13, y); pt(q.l - 13, y); } }
  if (nome === 'cantos') for (const [sx, sy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const X = (v) => (sx ? q.l - v : v); const Y = (v) => (sy ? q.a - v : v); q.traco(X(12), Y(14), X(120), Y(14), t.d, 5); q.traco(X(14), Y(12), X(14), Y(120), t.d, 5); q.traco(X(23), Y(23), X(80), Y(23), t.d, 2); q.traco(X(23), Y(23), X(23), Y(80), t.d, 2); q.bola(X(120), Y(14), 5, t.d); q.bola(X(14), Y(120), 5, t.d); }
}
// Desenha uma imagem centralizada, sem deformar. Devolve false se não der para ler.
function figura(q, png, cx, cy, lado) {
  let im; try { im = lerPng(png); } catch { return false; } const esc = Math.max(im.l, im.a) / lado; const l = im.l / esc; const a = im.a / esc; const x0 = cx - l / 2; const y0 = cy - a / 2;
  for (let y = 0; y < Math.ceil(a); y++) for (let x = 0; x < Math.ceil(l); x++) { const c = amostra(im, x * esc, y * esc, esc); q.ponto(Math.round(x0) + x, Math.round(y0) + y, c, c[3]); } return true;
}
const quebrar = (q, t, fonte, max, linhas) => {
  const r = ['']; for (const p of t.split(/\s+/)) { const tenta = r.at(-1) ? `${r.at(-1)} ${p}` : p; if (q.largura(tenta, fonte) <= max || !r.at(-1)) r[r.length - 1] = tenta; else r.push(p); }
  const x = r.slice(0, linhas); if (r.length > linhas) x[linhas - 1] += '…'; return x.map((l) => caber(q, l, fonte, max));
};
// Só o que a fonte sabe desenhar; emoji e outros alfabetos saem.
const legivel = (t) => [...String(t ?? '').normalize('NFC')].filter((c) => FONTES.t.letras[c]).join('').replace(/\s+/g, ' ').trim();

/**
 * d: { nome, usuario, frase, visual, avatar, fundo, cargos: [{ nome, cor, icone }], insignias: [Buffer PNG] (até 7), nivel: { n, atual, proximo } | null,
 *      quadros: [{ titulo, valor, extra }] (até 4), dias: number[] | null }
 */
function desenharPerfil(d) {
  nomeLegivel('a', 'a'); // carrega as letras grandes
  const v = limparVisual(d.visual); const [c1, c2] = [deHex(v.cor1), deHex(v.cor2)]; const t = { ...TEMAS[v.tema] };
  if (c1 || c2) { t.a = c1 ?? t.a; t.b = c2 ?? t.b; t.f1 = mistura(t.b, BRANCO, 0.25); t.f2 = mistura(t.a, t.b, 0.5); } if (v.cor) { t.d = deHex(v.cor); if (c1 || c2) t.f1 = mistura(t.b, t.d, 0.35); } const desenhada = v.moldura.startsWith('arte-') ? v.moldura.slice(5) : null; const temMascote = v.mascote !== 'nenhuma'; const [mx, my] = !desenhada ? [0, 0] : LARGAS.has(desenhada) ? [180, 112] : /^(coroa|ossos)/.test(desenhada) ? [125, 92] : [100, 60];
  const [W, H] = [L + 2 * mx, A + 2 * my + (temMascote ? ALTO : 0)]; const q = new Tela(W, H); let proprio = false;
  if (d.fundo) { try { cobrirRapido(lerPng(d.fundo), W, H).copy(q.p); proprio = true; } catch { /* estragado: usa a cena ou o tema */ } }
  if (!proprio && v.cena !== 'nenhuma') { comCache(`c:${v.cena}:${W}x${H}`, () => cobrirRapido(lerPng(lerArte(`cena-${v.cena}`)), W, H)).copy(q.p); proprio = true; }
  if (!proprio) fundoDe(`${v.tema}:${v.cor1}:${v.cor2}:${v.cor}`, t, W, H).copy(q.p);
  efeito(q, v.efeito, t.d); q.ox = mx; q.oy = my + (temMascote ? ALTO : 0);
  if (temMascote && v.mascote !== 'espiando') mascote(q, v.mascote, 610, -238, 268, 28); // de pé, atrás do cartão
  const clara = v.painel === 'claro'; const TINTA = clara ? mistura(t.d, [48, 22, 44], 0.82) : BRANCO; const SUAVE = clara ? mistura(t.d, [92, 66, 92], 0.72) : [206, 209, 220]; const CAIXA = clara ? t.d : BRANCO; const DET = clara ? mistura(t.d, [70, 10, 50], 0.22) : t.d;
  if (clara) caixa(q, 28, 28, L - 56, A - 56, 30, mistura(t.a, BRANCO, 0.82), 0.86); else if (v.painel === 'vidro') caixa(q, 28, 28, L - 56, A - 56, 30, mistura(t.a, BRANCO, 0.32), proprio ? 0.55 : 0.34); else if (v.painel !== 'nenhum') caixa(q, 28, 28, L - 56, A - 56, 30, PRETO, (v.painel === 'forte' ? 0.64 : 0.42) + (proprio ? 0.16 : 0)); else caixa(q, -q.ox, -q.oy, W, H, 0, PRETO, proprio ? 0.5 : 0.2);
  if (desenhada) molduraArte(q, desenhada); else { const [ox, oy] = [q.ox, q.oy]; q.ox = 0; q.oy = 0; moldura(q, v.moldura, t); q.ox = ox; q.oy = oy; }
  if (v.mascote === 'espiando') mascote(q, 'espiando', 590, -206, 262); // as mãos seguram a borda

  const cx = 150; const cy = 154; const r = 88;
  const quadrada = v.foto === 'quadrada'; const cr = 26;
  if (v.foto === 'brilho') dentro(q, cx - r - 34, cy - r - 34, cx + r + 34, cy + r + 34, (x, y) => q.ponto(x, y, t.d, 0.75 * suave(1 - (Math.hypot(x - cx, y - cy) - r - 4) / 28) ** 2));
  if (quadrada) { caixa(q, cx - r - 6, cy - r - 6, 2 * r + 12, 2 * r + 12, cr + 6, t.d); caixa(q, cx - r - 2, cy - r - 2, 2 * r + 4, 2 * r + 4, cr + 2, PRETO); caixa(q, cx - r, cy - r, 2 * r, 2 * r, cr, [48, 50, 60]); } else {
    if (v.foto === 'laco') { for (let k = 0; k < 18; k++) { const g = (k / 18) * Math.PI * 2; q.bola(cx + Math.cos(g) * (r + 5), cy + Math.sin(g) * (r + 5), 17, BRANCO); } }
    if (v.foto === 'garras') for (let k = 0; k < 26; k++) { const g = (k / 26) * Math.PI * 2; const g2 = g + 0.13; const f = k % 2 ? 31 : 21; for (let z = -5; z <= 5; z++) q.traco(cx + Math.cos(g + z * 0.017) * (r + 5), cy + Math.sin(g + z * 0.017) * (r + 5), cx + Math.cos(g2) * (r + f), cy + Math.sin(g2) * (r + f), mistura(t.d, [30, 6, 10], 0.35), 1.6); }
    if (v.foto === 'dupla') { q.bola(cx, cy, r + 15, t.d); q.bola(cx, cy, r + 12, PRETO); } if (v.foto !== 'limpa') { q.bola(cx, cy, r + 9, t.d); q.bola(cx, cy, r + 4, v.foto === 'laco' ? BRANCO : PRETO); } q.bola(cx, cy, r, [48, 50, 60]);
  }
  let foto = null; try { foto = d.avatar && lerPng(d.avatar); } catch { /* vai a inicial */ }
  if (foto) { const esc = Math.min(foto.l, foto.a) / (2 * r); for (let y = cy - r - 1; y <= cy + r + 1; y++) for (let x = cx - r - 1; x <= cx + r + 1; x++) { const b = quadrada ? 0.5 + r - (Math.hypot(Math.max(Math.abs(x + 0.5 - cx) - r + cr, 0), Math.max(Math.abs(y + 0.5 - cy) - r + cr, 0)) + r - cr) : r + 0.5 - Math.hypot(x - cx, y - cy); if (b <= 0) continue; const c = amostra(foto, (x - cx + r) * esc, (y - cy + r) * esc, esc); q.ponto(x, y, c, c[3] * Math.min(1, b)); } }
  else q.texto([...d.nome][0].toUpperCase(), cx, cy - FONTES.nome.h / 2, { fonte: 'nome', cor: BRANCO, alinhar: 0.5 });

  if (v.foto === 'laco') laco(q, cx + 62, cy - 70, 38, t.d);
  const x0 = 276; const dir = L - 60; const temNivel = Boolean(d.nivel); const maxNome = (temNivel ? 792 : dir) - x0;
  const nome = caber(q, d.nome, 'menor', maxNome); q.texto(nome, x0 - 2, 52, { fonte: 'menor', cor: TINTA });
  const arroba = caber(q, `@${legivel(d.usuario)}`, 't', maxNome); q.texto(arroba, x0, 112, { cor: DET });
  let ix = x0 + q.largura(arroba) + 36; // insígnias logo depois do @
  for (const im of (d.insignias ?? []).slice(0, 7)) { if (ix + 20 > x0 + maxNome) break; q.bola(ix, 129, 20, t.d); q.bola(ix, 129, 17.5, clara ? BRANCO : PRETO); if (!figura(q, im, ix, 129, 26)) q.bola(ix, 129, 6, t.d); ix += 46; }
  if (temNivel) { caixa(q, 806, 58, 134, 92, 20, t.d, 0.2); q.texto('NÍVEL', 873, 62, { cor: DET, alinhar: 0.5 }); q.texto(String(d.nivel.n), 873, 89, { fonte: 'menor', cor: TINTA, alinhar: 0.5 }); }
  const frase = legivel(d.frase); if (frase) quebrar(q, frase, 't', dir - x0, 2).forEach((l, k) => q.texto(l, x0, 156 + k * 32, { cor: clara ? SUAVE : [226, 228, 236] }));
  let px = x0; const yc = frase ? 226 : 170;
  for (const c of (d.cargos ?? []).slice(0, 4)) {
    const n = caber(q, legivel(c.nome) || 'Cargo', 't', 220); const lg = q.largura(n) + (c.icone ? 54 : 46); if (px + lg > dir) break;
    caixa(q, px, yc, lg, 38, 19, CAIXA, 0.13); if (!c.icone || !figura(q, c.icone, px + 23, yc + 19, 26)) q.bola(px + 20, yc + 19, 6, c.cor); q.texto(n, px + (c.icone ? 41 : 33), yc + 2, { cor: TINTA }); px += lg + 10;
  }

  let y = 286;
  if (temNivel) {
    const { atual, proximo } = d.nivel; const f = Math.max(0, Math.min(1, atual / proximo)); const lg = dir - 60;
    caixa(q, 60, y, lg, 16, 8, CAIXA, 0.16); if (f > 0) caixa(q, 60, y, Math.max(16, lg * f), 16, 8, t.d);
    q.texto('Próximo nível', 60, y + 18, { cor: SUAVE }); q.texto(`${curto(atual)} de ${curto(proximo)} pontos`, dir, y + 18, { cor: SUAVE, alinhar: 1 }); y = 346;
  }
  const qs = (d.quadros ?? []).slice(0, 4); const esp = 14; const lq = (dir - 60 - esp * (qs.length - 1)) / Math.max(1, qs.length); const dias = d.dias?.some((v) => v > 0) ? d.dias : null; const aq = dias ? 104 : 136;
  if (!dias) y += temNivel ? 26 : 50;
  qs.forEach((b, k) => { const x = 60 + k * (lq + esp); const dy = dias ? 0 : 14; caixa(q, x, y, lq, aq, 18, CAIXA, clara ? 0.13 : 0.1); q.texto(caber(q, b.titulo, 't', lq - 32), x + 18, y + 5 + dy, { cor: SUAVE }); q.texto(caber(q, b.valor, 'g', lq - 32), x + 18, y + 33 + dy, { fonte: 'g', cor: TINTA }); if (b.extra) q.texto(caber(q, b.extra, 't', lq - 32), x + 18, y + 68 + dy, { cor: DET }); });
  if (dias) {
    const y1 = y + aq + 14; const base = A - 50; const topo = y1 + 4; const rot = 170; q.texto('Atividade', 60, y1 + 2, { cor: SUAVE }); q.texto(`${dias.length} dias`, 60, y1 + 32, { cor: DET });
    const max = Math.max(...dias); const passo = (dir - 60 - rot) / dias.length;
    dias.forEach((v, k) => { const x = 60 + rot + k * passo + 3; const h = v > 0 ? Math.max(8, ((base - topo) * v) / max) : 5; caixa(q, x, base - h, passo - 6, h, Math.min(6, h / 2), v > 0 ? t.d : CAIXA, v > 0 ? 0.55 + (0.45 * v) / max : 0.18); });
  }
  return q.png();
}
const prepararFundoPerfil = (b) => prepararImagem(b, L, A);
module.exports = { desenharPerfil, prepararFundoPerfil, limparVisual, deHex, TEMAS, MOLDURAS, FOTOS, EFEITOS, PAINEIS, CENAS, MASCOTES, ICONES, iconeArte, PRONTAS, legivel, L, A,
  _: { Tela, caixa, cobrirRapido, comCache, lerArte, figura, mascote, fundoDe } }; // peças usadas também por ranking-imagem.js
