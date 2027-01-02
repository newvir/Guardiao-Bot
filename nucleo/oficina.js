// Desenha as imagens noutra linha de trabalho. No processo principal, um cartão pararia o bot inteiro por até meio segundo: mensagens, anti-spam e botões esperariam.
const { Worker, isMainThread, parentPort } = require('node:worker_threads');

const FAZ = { perfil: (d) => require('./perfil-imagem').desenharPerfil(d), cartao: (d) => require('./cartao').desenharCartao(d), ranking: (d) => require('./ranking-imagem').desenharRanking(d), emoji: (d) => require('./emoji-imagem').encolher(d), painel: (d) => require('./painel-imagem').desenharPainel(d) };
// Buffer vira Uint8Array ao passar de uma linha para a outra.
const comBuffers = (x) => (x instanceof Uint8Array ? Buffer.from(x.buffer, x.byteOffset, x.byteLength) : Array.isArray(x) ? x.map(comBuffers) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, comBuffers(v)])) : x);

if (!isMainThread) {
  parentPort.on('message', ({ id, tipo, dados }) => {
    try { parentPort.postMessage({ id, png: FAZ[tipo](comBuffers(dados)) }); } catch (e) { parentPort.postMessage({ id, erro: e.message }); }
  });
} else {
  const MAX_FILA = 60; let w = null; let n = 0; let falhas = 0; let ocioso = null; const fila = []; let atual = null; // um pedido por vez na linha: o prazo conta só o tempo de desenhar, não o de espera
  const soltar = () => { const v = w; w = null; clearTimeout(ocioso); if (v) v.terminate().catch(() => {}); };
  // A linha caiu ou travou: abre outra e tenta o mesmo pedido mais uma vez. Se cair de novo com ele, o problema é o pedido.
  const cair = (de) => { if (de === w) soltar(); else de.terminate().catch(() => {}); if (atual?.w !== de) return; const p = atual; atual = null; clearTimeout(p.t); falhas++; if (++p.quedas > 1) p.nao(new Error('não consegui desenhar a imagem')); else fila.unshift(p); andar(); };
  function ligar() {
    const novo = new Worker(__filename); w = novo; novo.unref();
    novo.on('message', ({ id, png, erro }) => { const p = atual; if (p?.id !== id) return; atual = null; clearTimeout(p.t); falhas = 0; if (erro) p.nao(new Error(erro)); else p.sim(comBuffers(png)); andar(); });
    novo.on('error', () => cair(novo)); novo.on('exit', () => cair(novo));
  }
  function andar() {
    if (atual) return; const p = fila.shift(); clearTimeout(ocioso); if (!p) { w?.unref(); ocioso = setTimeout(soltar, 5 * 60_000).unref(); return; } // parada há 5 minutos: devolve a memória
    if (falhas >= 3) { try { p.sim(FAZ[p.tipo](p.dados)); } catch (e) { p.nao(e); } setImmediate(andar); return; } // este computador não abre linhas: desenha aqui mesmo
    try { if (!w) ligar(); atual = p; p.w = w; p.id = ++n; w.ref(); p.t = setTimeout(() => cair(p.w), 15_000).unref(); w.postMessage({ id: p.id, tipo: p.tipo, dados: p.dados }); } catch { falhas++; atual = null; clearTimeout(p.t); fila.unshift(p); setImmediate(andar); }
  }
  /** desenhar('perfil' | 'cartao' | 'ranking', dados) -> Promise<Buffer PNG> */
  const desenhar = (tipo, dados) => new Promise((sim, nao) => {
    if (fila.length >= MAX_FILA) { nao(new Error('Muita gente pediu imagens ao mesmo tempo. Tente de novo em alguns segundos.')); return; }
    fila.push({ tipo, dados, sim, nao, quedas: 0 }); andar();
  });
  module.exports = { desenhar, soltar, trabalhando: () => Boolean(atual || fila.length) };
}
